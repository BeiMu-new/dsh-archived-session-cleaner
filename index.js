/**
 * Permanently delete archived DSH sessions.
 *
 * The Host half owns the destructive operation. The browser never receives a
 * filesystem path: it submits a Session id, the Host verifies that the Session
 * is archived and idle, then removes the Session's own stored artifacts and
 * bookkeeping through the services that own them.
 *
 * @module dsh-archived-session-cleaner
 */

import { readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { ArtifactLedger } from './lib/ledger.js'
import {
  ArtifactTracker, createInventoryHost, InventoryError, removeFileChecked,
  restoreOriginal, removeAttachmentChecked,
} from './lib/inventory.js'
import { SnapshotSettings, SnapshotKeyProvider, expiryDaysFor } from './lib/policy.js'
import { DurableBulkJobs } from './lib/jobs.js'
import { OperationJournal } from './lib/checkpoints.js'
import { atomicWriteJson } from './lib/atomic.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'archived-session-cleaner'

/** Services required before the destructive route may be exposed. */
export const inject = ['webServer', 'workspaceRegistry', 'sessionPersistence', 'agents']

/** Exact same-origin endpoint called by the Client half. */
export const DELETE_ROUTE = '/archived-session-cleaner/delete'
export const INVENTORY_ROUTE = '/archived-session-cleaner/inventory'
export const ARCHIVED_ROUTE = '/archived-session-cleaner/archived'
export const BULK_INVENTORY_ROUTE = '/archived-session-cleaner/bulk-inventory'
export const BULK_DELETE_ROUTE = '/archived-session-cleaner/delete-bulk'
export const JOBS_START_ROUTE = '/archived-session-cleaner/jobs-start'
export const JOBS_STATUS_ROUTE = '/archived-session-cleaner/jobs-status'
export const JOBS_LIST_ROUTE = '/archived-session-cleaner/jobs-list'
export const JOBS_CONTROL_ROUTE = '/archived-session-cleaner/jobs-control'
export const INDEX_STATUS_ROUTE = '/archived-session-cleaner/index-status'
export const INDEX_CONTROL_ROUTE = '/archived-session-cleaner/index-control'
export const SETTINGS_ROUTE = '/archived-session-cleaner/settings'
export const MAINTENANCE_ROUTE = '/archived-session-cleaner/maintenance'
export const MAINTENANCE_ACTION_ROUTE = '/archived-session-cleaner/maintenance-action'

const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_SESSION_ID_LENGTH = 512

/** An expected request or business failure with its HTTP status and stable code. */
class DeleteError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'DeleteError'
    this.status = status
    this.code = code
  }
}

function sendJson(response, status, payload, extraHeaders = {}) {
  if (response.writableEnded) return
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    ...extraHeaders,
  })
  response.end(JSON.stringify(payload))
}

function fail(response, status, code, message, extraHeaders) {
  sendJson(response, status, { ok: false, error: { code, message } }, extraHeaders)
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const contentType = request.headers['content-type']
  if (typeof contentType !== 'string' || !contentType.toLowerCase().startsWith('application/json')) {
    throw new DeleteError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Expected an application/json request body.')
  }
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > maxBytes) {
      throw new DeleteError(413, 'BODY_TOO_LARGE', 'The request body is too large.')
    }
    chunks.push(bytes)
  }
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new DeleteError(400, 'INVALID_JSON', 'The request body is not valid JSON.')
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new DeleteError(400, 'INVALID_REQUEST', 'The request body must be a JSON object.')
  }
  return value
}

function parseSessionId(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_SESSION_ID_LENGTH) {
    throw new DeleteError(400, 'INVALID_SESSION_ID', 'sessionId must be a non-empty string.')
  }
  return value
}

function normalizeSelections(value, allowedIds) {
  if (value === undefined) return {}
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new DeleteError(400, 'INVALID_SELECTION', 'selections must map session identifiers to selected item IDs.')
  const result = {}
  let total = 0
  for (const [sessionId, ids] of Object.entries(value)) {
    if (!allowedIds.has(sessionId) || !Array.isArray(ids)) throw new DeleteError(400, 'INVALID_SELECTION', 'selections contains an unknown session or a non-array value.')
    if (!ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 128)) throw new DeleteError(400, 'INVALID_SELECTION', 'Selected item identifiers must be short strings.')
    result[sessionId] = [...new Set(ids)].slice(0, 20000)
    total += result[sessionId].length
    if (total > 100000) throw new DeleteError(413, 'SELECTION_TOO_LARGE', 'The combined optional-item selection is too large.')
  }
  return result
}

/** Whether `child` is a strict descendant of `root`. */
function isStrictDescendant(root, child) {
  const relationship = relative(root, child)
  return relationship !== ''
    && relationship !== '..'
    && !relationship.startsWith(`..${sep}`)
    && !isAbsolute(relationship)
}

/**
 * AgentRegistry returns an owned AgentHandle whose `dispose()` stops the
 * Agent, drains and closes its Session data, and detaches both registries.
 * DSH's Web Session controller keeps only the `.agent` field and leaves the
 * handle otherwise unreachable, so an archived Session that is still resident
 * in memory cannot otherwise be evicted before its files are deleted.
 *
 * Capture the handles as they are issued, using the same public AgentRegistry
 * entry points the controller calls, and release our reference on disposal.
 * This is an integration shim for DSH 0.3's missing "close Agent" Host API;
 * the wrapped methods restore when this bundle unloads.
 */
class AgentHandleTracker {
  constructor(ctx) {
    this.ctx = ctx
    this.handles = new Map()
    this.restores = []
  }

  install() {
    const agents = this.ctx.get('agents')
    if (agents === undefined) {
      this.ctx.logger.warn('archived-session-cleaner: agents service unavailable; live sessions cannot be auto-closed')
      return
    }
    for (const method of ['create', 'resume', 'createFromData']) {
      this.wrap(agents, method)
    }
    // Agent disposal detaches its Session right after draining the handle.
    // Drop the captured capability once that exact Session lifecycle is over.
    this.ctx.on('session/disposed', (session) => {
      const handle = this.handles.get(session.id)
      if (handle?.agent?.session === session) this.handles.delete(session.id)
    })
    // DSH 0.4's permanent-deletion lifecycle announces the complete deletion
    // set before taking write reservations. Release every Agent handle this
    // instance owns for those Sessions so the official deletion can proceed.
    this.ctx.on('workspace/session-stop', async ({ sessionIds }) => {
      if (!Array.isArray(sessionIds)) return
      for (const sessionId of sessionIds) {
        try { await this.dispose(sessionId) }
        catch (error) { this.ctx.logger.warn(`archived-session-cleaner: releasing session "${sessionId}" for stop failed: ${errorText(error)}`) }
      }
    })
  }

  wrap(agents, method) {
    let original
    try {
      original = agents[method]
    } catch {
      return
    }
    if (typeof original !== 'function') return
    const tracker = this
    const wrapped = async function trackedAgentHandle(...args) {
      const handle = await original.apply(this, args)
      tracker.remember(handle)
      return handle
    }

    // Prefer an own override on the live service instance. If this Cordis
    // service facade does not accept one, wrap the class method it inherits.
    try {
      const ownBefore = Object.getOwnPropertyDescriptor(agents, method)
      agents[method] = wrapped
      if (Object.getOwnPropertyDescriptor(agents, method)?.value === wrapped) {
        this.restores.push(() => {
          try {
            if (Object.getOwnPropertyDescriptor(agents, method)?.value !== wrapped) return
            if (ownBefore !== undefined) Object.defineProperty(agents, method, ownBefore)
            else delete agents[method]
          } catch (error) {
            this.ctx.logger.warn(`archived-session-cleaner: could not restore agents.${method}: ${errorText(error)}`)
          }
        })
        return
      }
    } catch {
      // Fall through to the prototype method installed for this service class.
    }

    let prototype = Object.getPrototypeOf(agents)
    while (prototype !== null && !Object.prototype.hasOwnProperty.call(prototype, method)) {
      prototype = Object.getPrototypeOf(prototype)
    }
    if (prototype === null) return
    const descriptor = Object.getOwnPropertyDescriptor(prototype, method)
    if (descriptor === undefined || typeof descriptor.value !== 'function') return
    try {
      Object.defineProperty(prototype, method, { ...descriptor, value: wrapped })
      this.restores.push(() => {
        try {
          if (Object.getOwnPropertyDescriptor(prototype, method)?.value === wrapped) {
            Object.defineProperty(prototype, method, descriptor)
          }
        } catch (error) {
          this.ctx.logger.warn(`archived-session-cleaner: could not restore prototype agents.${method}: ${errorText(error)}`)
        }
      })
    } catch (error) {
      this.ctx.logger.warn(`archived-session-cleaner: could not observe agents.${method}: ${errorText(error)}`)
    }
  }

  remember(handle) {
    if (handle === null || typeof handle !== 'object') return
    const id = handle.agent?.id
    if (typeof id !== 'string' || typeof handle.dispose !== 'function') return
    this.handles.set(id, handle)
  }

  /**
   * Dispose the exact live Agent handle captured for a Session.
   * @returns whether this bundle held a handle for that Session.
   */
  async dispose(sessionId) {
    const handle = this.handles.get(sessionId)
    if (handle === undefined) return false
    try {
      await handle.dispose()
      return true
    } finally {
      if (this.handles.get(sessionId) === handle) this.handles.delete(sessionId)
    }
  }

  uninstall() {
    for (const restore of this.restores.splice(0).reverse()) restore()
    this.handles.clear()
  }
}

/**
 * The operation behind both the route and any future caller. It serializes
 * concurrent requests for one Session so a double click cannot remove files
 * underneath a second cleanup pass.
 */
/**
 * Review-first deletion: revalidate every client selection against a fresh
 * host inventory, remove only those verified entries, then retire the
 * Session's own record. A partial artifact failure leaves the Session record
 * in place so the preview can be reopened and the remaining work retried.
 */
export class ArchivedSessionDeletion {
  constructor(ctx, ledger, hostPromise) {
    this.ctx = ctx
    this.ledger = ledger
    this.hostPromise = hostPromise
    this.inflight = new Map()
    this.handles = new AgentHandleTracker(ctx)
    this.handles.install()
    this.journal = new OperationJournal(ledger.root, ctx.logger)
    this.pendingMaintenance = new Map()
    this.jobs = undefined
  }

  dispose() { this.handles.uninstall() }

  delete(sessionId, selectedIds, workspaceId, coSelected, options = {}) {
    const existing = this.inflight.get(sessionId)
    if (existing !== undefined) return existing
    const task = this.run(sessionId, selectedIds, workspaceId, coSelected, options.operationKey ?? `single:${sessionId}`).finally(() => { this.inflight.delete(sessionId) })
    this.inflight.set(sessionId, task)
    return task
  }

  /** Sequential aggregate operation: one session's failure never rolls back or skips another. */
  async deleteMany(sessionIds, selections) {
    const ids = [...new Set((Array.isArray(sessionIds) ? sessionIds : []).filter(id => typeof id === 'string' && id.length > 0 && id.length <= 512))]
    if (ids.length === 0) throw new DeleteError(400, 'INVALID_SELECTION', 'Select at least one archived session.')
    if (ids.length > 500) throw new DeleteError(400, 'TOO_MANY_SESSIONS', 'A bulk operation may include at most 500 sessions.')
    const results = []
    const summary = { total: ids.length, succeeded: 0, alreadyDeleted: 0, failed: 0, sessionsWithWarnings: 0, pendingRestart: 0 }
    for (const sessionId of ids) {
      try {
        const selected = selections !== null && typeof selections === 'object' && Object.hasOwn(selections, sessionId) && Array.isArray(selections[sessionId]) ? selections[sessionId].slice(0, 20000) : []
        const result = await this.delete(sessionId, selected)
        results.push({ ok: true, ...result })
        if (result.alreadyDeleted === true) { summary.succeeded += 1; summary.alreadyDeleted += 1 } else { summary.succeeded += 1 }
        if ((result.skipped?.length ?? 0) > 0 || (result.warnings?.length ?? 0) > 0) summary.sessionsWithWarnings += 1
        if (result.pendingRestart === true) summary.pendingRestart += 1
      } catch (error) {
        summary.failed += 1
        const code = error instanceof DeleteError || error instanceof InventoryError ? error.code : 'INTERNAL_ERROR'
        const message = error instanceof Error ? error.message : String(error)
        if (!(error instanceof DeleteError) && !(error instanceof InventoryError)) this.ctx.logger.error(`archived-session-cleaner: bulk deletion failed for "${sessionId}": ${errorText(error)}`)
        results.push({ sessionId, ok: false, error: { code, message } })
      }
    }
    return { results, summary }
  }

  async prepare(sessionId, allowUnarchived, knownSnapshot) {
    const ctx = this.ctx
    const registry = ctx.workspaceRegistry
    const persistence = ctx.sessionPersistence
    const archived = registry.archivedSessionIds.includes(sessionId)
    let snapshot = knownSnapshot ?? await persistence.stat(sessionId)
    if (!archived && !allowUnarchived) {
      if (snapshot === undefined && ctx.get('sessions')?.get(sessionId) === undefined && ctx.get('agents')?.get(sessionId) === undefined) {
        return { sessionId, alreadyGone: true }
      }
      throw new DeleteError(409, 'NOT_ARCHIVED', 'Only archived sessions can be deleted. Archive this session first.')
    }
    snapshot ??= await persistence.stat(sessionId)
    if (snapshot === undefined) return { sessionId, alreadyGone: true }
    if (snapshot.header?.id !== sessionId) throw new Error(`persistence returned a snapshot for unexpected session id "${String(snapshot.header?.id)}"`)
    if (typeof registry.deleteSession !== 'function' || persistence.capabilities?.().delete !== true) {
      throw new DeleteError(409, 'UNSUPPORTED_STORAGE', 'This session storage does not support DSH official permanent deletion.')
    }
    return { sessionId, snapshot }
  }

  /** Call DSH's official deletion lifecycle and translate its refusals to actionable UI codes. */
  async officialDelete(sessionId) {
    const ctx = this.ctx
    try {
      const ids = await ctx.workspaceRegistry.deleteSession(sessionId)
      if (!Array.isArray(ids)) throw new Error('workspaceRegistry.deleteSession returned no deletion set')
      return [...new Set(ids)]
    } catch (error) {
      const name = error?.name ?? ''
      const message = error instanceof Error ? error.message : String(error)
      const cause = error?.cause
      if (name.includes('UnknownSession')) return []
      if (name.includes('DeleteUnsupported')) {
        throw new DeleteError(409, 'UNSUPPORTED_STORAGE', 'This session storage does not support DSH official permanent deletion.')
      }
      if (name.includes('DeleteOrigin')) {
        throw new DeleteError(409, 'RELATED_SESSION_LIVE', 'DSH can delete this related session only together with its archived root. Select the archived root instead.')
      }
      if (name.includes('ReleaseTimeout')) {
        throw new DeleteError(409, 'SESSION_RELEASE_TIMEOUT', 'DSH could not release this session’s live handles in time. Stop its active work, then retry.')
      }
      if (name.includes('SessionAlreadyOwnedError') || ['EBUSY', 'EPERM', 'EACCES'].includes(cause?.code)
        || /already owned|write lock|still open|writer/i.test(message)) {
        throw new DeleteError(409, 'SESSION_LIVE', 'This session is still held by a live writer or another process. Stop its active work, then retry.')
      }
      if (name.includes('DeleteFailed')) {
        ctx.logger.error(`archived-session-cleaner: official deletion did not finish for "${sessionId}": ${errorText(error)}`)
        throw new DeleteError(500, 'SESSION_DELETE_FAILED', 'DSH could not finish removing the session files. Keep the app open and retry to finish; completed steps are checkpointed.')
      }
      ctx.logger.error(`archived-session-cleaner: official deletion failed for "${sessionId}": ${errorText(error)}`)
      throw new DeleteError(500, 'SESSION_DELETE_FAILED', 'DSH could not delete this session. Nothing is reported as removed until the official lifecycle confirms it; try again.')
    }
  }

  async clearProjectionCache(sessionId) {
    const domain = this.ctx.get('storageDomain')?.get('session_projcache')
    if (domain === undefined) return true
    try { await domain.table('sessions').delete(sessionId); return true } catch (error) {
      this.ctx.logger.warn?.(`archived-session-cleaner: projection cache cleanup deferred for "${sessionId}": ${errorText(error)}`)
      return false
    }
  }

  maintenancePath() { return join(this.ledger.root, 'maintenance.json') }

  async markProjectionPending(sessionIds) {
    const stamp = Date.now()
    for (const id of sessionIds) this.pendingMaintenance.set(id, stamp)
    try {
      const records = Object.fromEntries(this.pendingMaintenance)
      await atomicWriteJson(this.maintenancePath(), { version: 1, projection: records })
    } catch (error) { this.ctx.logger.warn?.(`archived-session-cleaner: could not persist projection maintenance: ${String(error)}`) }
  }

  /** Retry derived projection-cache cleanup after the durable source was officially removed. */
  async retryMaintenance() {
    if (this.pendingMaintenance.size === 0) {
      try {
        const stored = JSON.parse(await readFile(this.maintenancePath(), 'utf8'))
        if (stored?.version === 1 && stored.projection !== null && typeof stored.projection === 'object') {
          for (const [id, at] of Object.entries(stored.projection).slice(0, 10000)) if (typeof id === 'string' && typeof at === 'number') this.pendingMaintenance.set(id, at)
        }
      } catch (error) { if (error?.code !== 'ENOENT') this.ctx.logger.warn?.(`archived-session-cleaner: could not read maintenance queue: ${String(error)}`) }
    }
    if (this.pendingMaintenance.size === 0) return { pending: 0 }
    let cleared = 0
    for (const id of [...this.pendingMaintenance.keys()].slice(0, 500)) {
      if (!(await this.clearProjectionCache(id))) continue
      this.pendingMaintenance.delete(id)
      cleared += 1
    }
    try { await atomicWriteJson(this.maintenancePath(), { version: 1, projection: Object.fromEntries(this.pendingMaintenance) }) } catch { /* retried on the next pass */ }
    return { pending: this.pendingMaintenance.size, cleared }
  }

  /**
   * DSH 0.4's sessionSearch provider owns a disposable index and reconciles it
   * from persistence revisions automatically. There is no supported
   * per-session eviction call, so cleanup reports the provider's availability
   * as information rather than probing the retired sessionQuery engine or
   * labelling eventual search-index convergence as failed artifact cleanup.
   */
  async verifyDerived(ids) {
    const sessionIds = Array.isArray(ids) ? ids : [ids]
    let projection = 'not-present'
    const table = this.ctx.get('storageDomain')?.get('session_projcache')?.table?.('sessions')
    if (table !== undefined) {
      if (typeof table.get === 'function') {
        projection = 'verified'
        for (const id of sessionIds) {
          try { if ((await table.get(id)) != null) { projection = 'pending'; break } } catch { projection = 'unverified'; break }
        }
      } else projection = 'unverified'
    }
    let search = 'not-present'
    const provider = this.ctx.get('sessionSearch')
    if (provider !== undefined) {
      try { search = provider.capabilities?.().enabled === true ? 'automatic' : 'disabled' } catch { search = 'unverified' }
    }
    return { projection, search, checkedAt: Date.now() }
  }

  async deleteTask(taskId) {
    const service = this.ctx.get('schedule')
    if (service === undefined || typeof service.edit !== 'function') return { removed: false, code: 'SCHEDULE_UNAVAILABLE' }
    try {
      const result = await service.edit({ id: taskId, action: 'delete' })
      return { removed: result?.deleted === true, alreadyMissing: result?.code === 'schedule_not_found', code: result?.code }
    } catch (error) {
      this.ctx.logger.warn?.(`archived-session-cleaner: task cleanup failed for ${taskId}: ${errorText(error)}`)
      return { removed: false, code: 'TASK_CLEANUP_FAILED' }
    }
  }

  async removePluginNow(plugin) {
    const manager = this.ctx.get('pluginManager')
    if (manager === undefined || typeof manager.removeBundle !== 'function') return { removed: false, code: 'PLUGIN_MANAGER_UNAVAILABLE' }
    const profileFile = join(resolve(process.env.DSH_PROFILE_DIR ?? join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'profiles', 'desktop')), 'package.json')
    let presentBefore = true
    try {
      const profile = JSON.parse(await readFile(profileFile, 'utf8'))
      presentBefore = Object.hasOwn(profile?.dependencies ?? {}, plugin.name)
    } catch { /* let the official plugin manager make the decision */ }
    if (!presentBefore) {
      if (plugin.removeDir !== undefined && isStrictDescendant(plugin.removeDir, join(plugin.removeDir, 'package.json'))) {
        await rm(plugin.removeDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }).catch(() => {})
      }
      return { removed: true, alreadyMissing: true }
    }
    try {
      const result = await manager.removeBundle(plugin.name)
      if (result?.application !== 'applied' && result?.application !== 'restart-required') {
        this.ctx.logger.warn?.(`archived-session-cleaner: could not remove plugin ${plugin.name}: ${JSON.stringify(result?.error ?? result)}`)
        return { removed: false, code: 'PLUGIN_CLEANUP_FAILED' }
      }
      if (plugin.removeDir !== undefined && isStrictDescendant(plugin.removeDir, join(plugin.removeDir, 'package.json'))) {
        await rm(plugin.removeDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 })
      }
      return { removed: true, pendingRestart: result.application === 'restart-required' }
    } catch (error) {
      this.ctx.logger.warn?.(`archived-session-cleaner: plugin removal failed for ${plugin.name}: ${errorText(error)}`)
      return { removed: false, code: 'PLUGIN_CLEANUP_FAILED' }
    }
  }

  markerPath() { return join(this.ledger.root, 'pending-self-removal.json') }

  /** The current plugin cannot reliably unload and erase itself before its HTTP reply. Stage that last step. */
  async stageSelfRemoval(plugin) {
    await atomicWriteJson(this.markerPath(), { name: plugin.name, removeDir: plugin.removeDir, requestedAt: Date.now() })
    const timer = setTimeout(() => { void this.finalizeSelfRemoval(plugin) }, 1500)
    timer.unref?.()
  }

  async finalizeSelfRemoval(plugin) {
    // Never erase manifests, ledgers or snapshots still needed by a running or
    // queued cleanup. Seal new job admission, remove the bundle, and only then
    // erase the private root once outstanding work has drained.
    if (this.jobs !== undefined && !this.jobs.sealForSelfRemoval()) return false
    const result = await this.removePluginNow(plugin)
    if (result.removed) {
      try { await rm(this.markerPath(), { force: true }) } catch { /* the root is removed below when possible */ }
      try { await this.ledger.purgeAll() } catch { /* late file release is harmless; registration is already removed */ }
      return true
    }
    this.jobs?.unseal()
    return false
  }

  async retryPendingSelfRemoval() {
    try {
      const pending = JSON.parse(await readFile(this.markerPath(), 'utf8'))
      if (typeof pending?.name === 'string') await this.finalizeSelfRemoval(pending)
    } catch (error) { if (error?.code !== 'ENOENT') this.ctx.logger.warn?.(`archived-session-cleaner: pending self-removal could not resume: ${errorText(error)}`) }
  }

  async resumePendingSelfRemoval() {
    try {
      const pending = JSON.parse(await readFile(this.markerPath(), 'utf8'))
      if (typeof pending?.name !== 'string') return
      const timer = setTimeout(() => { void this.finalizeSelfRemoval(pending) }, 1200)
      timer.unref?.()
    } catch (error) {
      if (error?.code !== 'ENOENT') this.ctx.logger.warn?.(`archived-session-cleaner: pending self-removal could not be read: ${errorText(error)}`)
    }
  }

  /**
   * Drop archive/workspace references whose durable Session is already gone.
   * This repairs rows left behind by an interrupted external cleanup or an
   * older deletion failure. It never removes Session data: only a missing
   * Session (no stored log and no live Agent) has its stale UI bookkeeping
   * detached, through the registry's own methods. Failures are contained so
   * an observation can never prevent the plugin or Host from starting.
   */
  async reconcileMissingArchives() {
    try {
      const registry = this.ctx.workspaceRegistry
      const persistence = this.ctx.sessionPersistence
      // Snapshot the ids before detaching anything from the registry.
      for (const sessionId of [...registry.archivedSessionIds]) {
        try {
          const stored = await persistence.stat(sessionId)
          const live = this.ctx.get('sessions')?.get(sessionId) !== undefined
            || this.ctx.get('agents')?.get(sessionId) !== undefined
          if (stored !== undefined || live) continue
          for (const workspace of registry.list()) await workspace.detachSession(sessionId)
          if (registry.archivedSessionIds.includes(sessionId)) await registry.unarchiveSession(sessionId)
          this.ctx.logger?.info?.(`archived-session-cleaner: removed stale archive reference for missing session "${sessionId}"`)
        } catch (error) {
          this.ctx.logger?.warn?.(`archived-session-cleaner: could not reconcile archive candidate "${sessionId}": ${errorText(error)}`)
        }
      }
    } catch (error) {
      this.ctx.logger?.warn?.(`archived-session-cleaner: archive reconciliation skipped: ${errorText(error)}`)
    }
  }

  async recordCheckpoint(checkpoint, id, kind, status, extra = {}) {
    checkpoint.items[id] = { kind, status, at: Date.now(), ...extra }
    checkpoint.skipped = checkpoint.skipped.filter(item => item.id !== id)
    if (status === 'failed') checkpoint.skipped.push({ id, code: extra.code ?? 'ARTIFACT_CLEANUP_FAILED' })
    await this.journal.save(checkpoint)
  }

  /**
   * Finish DSH's officially announced deletion. Counts and ledger cleanup are
   * checkpointed around the external operation so a crash before or after the
   * official call neither loses accounting nor erases a surviving Session.
   */
  async settleOfficialDeletion(sessionId, checkpoint, returnedIds) {
    const persistence = this.ctx.sessionPersistence
    let gone = Array.isArray(returnedIds) && returnedIds.length > 0 ? [...new Set(returnedIds)] : undefined
    if (checkpoint.retired?.deletedIds !== undefined) gone = checkpoint.retired.deletedIds
    if (gone === undefined) {
      gone = []
      for (const id of checkpoint.retired?.planned ?? [sessionId]) {
        if (id === sessionId || await persistence.stat(id) === undefined) gone.push(id)
      }
    }
    if (!gone.includes(sessionId)) {
      // The official call did not confirm root removal; leave the checkpoint
      // pending and let its error (or the next retry) decide the outcome.
      throw new DeleteError(500, 'SESSION_DELETE_FAILED', 'DSH has not confirmed removal of the archived root. Retry to finish.')
    }
    const alreadyCounted = checkpoint.retired?.status === 'done' && checkpoint.retired?.childrenCounted === true
    checkpoint.retired = { ...checkpoint.retired, status: 'done', deletedIds: gone, childrenCounted: true, doneAt: Date.now() }
    if (!alreadyCounted) checkpoint.removed.children += Math.max(0, gone.length - 1)
    await this.journal.save(checkpoint)
    for (const id of gone) {
      try { await this.ledger.purge(id) } catch (error) { this.ctx.logger.warn?.(`archived-session-cleaner: private ledger cleanup deferred for "${id}": ${String(error)}`) }
    }
    let projectionFailed = false
    for (const id of gone) if (!(await this.clearProjectionCache(id))) projectionFailed = true
    const reconciliation = await this.verifyDerived(gone)
    if (projectionFailed || ['pending', 'unverified'].includes(reconciliation.projection)) await this.markProjectionPending(gone)
    checkpoint.reconciliation = reconciliation
    await this.journal.save(checkpoint)
    return reconciliation
  }

  async completeCheckpoint(sessionId, checkpoint) {
    const skipped = checkpoint.skipped.slice(0, 200)
    const result = {
      sessionId, alreadyDeleted: false, removed: { ...checkpoint.removed }, skipped,
      warnings: [...new Set(skipped.map(item => item.code))], pendingRestart: checkpoint.pendingRestart === true,
      reconciliation: checkpoint.reconciliation ?? await this.verifyDerived(sessionId),
    }
    checkpoint.result = result
    await this.journal.save(checkpoint)
    return structuredClone(result)
  }

  async run(sessionId, selectedIds, workspaceId, coSelected, operationKey = `single:${sessionId}`) {
    const ctx = this.ctx
    const registry = ctx.workspaceRegistry
    const persistence = ctx.sessionPersistence
    const checkpoint = await this.journal.load(operationKey, sessionId)
    if (checkpoint.result !== null && checkpoint.result !== undefined) {
      if (String(operationKey).startsWith('single:')) {
        return {
          sessionId, alreadyDeleted: true,
          removed: { files: 0, folders: 0, restores: 0, children: 0, tasks: 0, attachments: 0, plugins: 0 },
          skipped: [], warnings: [], pendingRestart: false, reconciliation: checkpoint.result.reconciliation,
        }
      }
      return structuredClone(checkpoint.result)
    }
    const archived = registry.archivedSessionIds.includes(sessionId)
    if (workspaceId !== undefined) {
      const workspace = registry.list().find(candidate => candidate.id === workspaceId)
      if (workspace === undefined || !Array.isArray(workspace.sessionIds) || !workspace.sessionIds.includes(sessionId) || !archived) {
        throw new DeleteError(403, 'WORKSPACE_SCOPE', 'This session no longer belongs to the workspace that started the cleanup job.')
      }
    }
    const initial = await persistence.stat(sessionId)
    const live = ctx.get('sessions')?.get(sessionId) !== undefined || ctx.get('agents')?.get(sessionId) !== undefined
    if (!archived) {
      if (initial === undefined && !live) {
        if (checkpoint.retired !== null && checkpoint.retired !== undefined) {
          await this.settleOfficialDeletion(sessionId, checkpoint)
          return await this.completeCheckpoint(sessionId, checkpoint)
        }
        return { sessionId, alreadyDeleted: true, removed: { files: 0, folders: 0, restores: 0, children: 0, tasks: 0, attachments: 0, plugins: 0 }, skipped: [], warnings: [], pendingRestart: false }
      }
      throw new DeleteError(409, 'NOT_ARCHIVED', 'Only archived sessions can be deleted. Archive this session first.')
    }
    if (initial === undefined && checkpoint.retired !== null) {
      await this.settleOfficialDeletion(sessionId, checkpoint)
      return await this.completeCheckpoint(sessionId, checkpoint)
    }

    const host = await this.hostPromise
    const built = await host.build(sessionId, 'en', { coSelected: coSelected instanceof Set ? coSelected : new Set() })
    const ids = [...new Set((Array.isArray(selectedIds) ? selectedIds : []).filter(id => typeof id === 'string' && id.length <= 128))].slice(0, 20000)
    const chosen = []
    let unmatched = 0
    for (const id of ids) {
      const entry = built.plan.get(id)
      if (entry !== undefined && entry.item.disabled !== true) chosen.push(entry)
      else unmatched += 1
    }
    if (unmatched > 0 && workspaceId === undefined) checkpoint.warnings = [...new Set([...(checkpoint.warnings ?? []), 'SELECTION_OUTDATED'])]
    const descendantIds = built.relatedIds.filter(id => id !== sessionId)
    const chosenChildren = new Set(chosen.filter(entry => entry.kind === 'child').map(entry => entry.sessionId))
    const unselected = descendantIds.filter(id => !chosenChildren.has(id))
    if (unselected.length > 0) {
      throw new DeleteError(409, 'DESCENDANTS_NOT_SELECTED', 'DSH permanently deletes an archived session together with all of its child conversations. Select every related conversation in the review, or keep this archived parent.')
    }
    const rootPrepared = await this.prepare(sessionId, false, initial)
    if (rootPrepared.alreadyGone === true) {
      if (checkpoint.retired !== null) { await this.settleOfficialDeletion(sessionId, checkpoint); return await this.completeCheckpoint(sessionId, checkpoint) }
      return { sessionId, alreadyDeleted: true, removed: { ...checkpoint.removed }, skipped: [], warnings: [], pendingRestart: false }
    }
    await this.journal.save(checkpoint)
    const accepted = new Set(descendantIds)
    const skipped = checkpoint.skipped

    const runItem = async (entry, kind, field, operation) => {
      const id = entry.item.id
      const existing = checkpoint.items[id]
      if (existing?.status === 'done') return
      const resuming = existing?.status === 'pending'
      await this.recordCheckpoint(checkpoint, id, kind, 'pending')
      let result
      try { result = await operation() } catch (error) {
        const code = error instanceof DeleteError ? error.code : kind === 'restore' ? 'RESTORE_FAILED' : 'ARTIFACT_CLEANUP_FAILED'
        await this.recordCheckpoint(checkpoint, id, kind, 'failed', { code })
        if (error instanceof DeleteError) throw error
        ctx.logger.error(`archived-session-cleaner: selected ${kind} operation failed: ${errorText(error)}`)
        return
      }
      if (result.removed === true) {
        // A shared copy removed by an earlier selected target is already
        // counted there. Missing after our own pending intent is crash recovery.
        const counted = result.missing !== true || resuming
        if (counted && typeof field === 'string') checkpoint.removed[field] += 1
        if (result.pendingRestart === true) checkpoint.pendingRestart = true
        await this.recordCheckpoint(checkpoint, id, kind, 'done', { counted: Boolean(counted) })
      } else {
        const code = result.code ?? 'ARTIFACT_CLEANUP_FAILED'
        await this.recordCheckpoint(checkpoint, id, kind, 'failed', { code })
      }
    }

    for (const entry of chosen.filter(value => value.kind === 'task')) {
      await runItem(entry, 'task', 'tasks', async () => {
        const result = await this.deleteTask(entry.taskId)
        if (result.removed || result.alreadyMissing) return { removed: true, missing: result.alreadyMissing === true }
        return result
      })
    }

    for (const entry of chosen.filter(value => value.kind === 'file-delete' || value.kind === 'dir-delete' || value.kind === 'restore')) {
      const field = entry.kind === 'dir-delete' ? 'folders' : entry.kind === 'restore' ? 'restores' : 'files'
      await runItem(entry, entry.kind, field, async () => {
        if (entry.kind === 'restore') return restoreOriginal(entry, this.ledger)
        return removeFileChecked(entry, this.ledger.root, sessionId, this.ledger)
      })
    }

    for (const entry of chosen.filter(value => value.kind === 'attachment')) {
      const survivors = entry.refs.filter(id => id !== sessionId && !accepted.has(id))
      if (survivors.length > 0) {
        await this.recordCheckpoint(checkpoint, entry.item.id, 'attachment', 'failed', { code: 'ATTACHMENT_SHARED' })
        continue
      }
      await runItem(entry, 'attachment', 'attachments', () => removeAttachmentChecked(entry.attachment, built.attachmentsRoot))
    }

    let reconciliation
    if (checkpoint.retired?.status === 'done') {
      reconciliation = await this.settleOfficialDeletion(sessionId, checkpoint)
    } else {
      // DSH 0.4 always retires the complete descendant set. The selected
      // children were verified above; the registry now releases live holders,
      // takes reservations, deletes descendants first and updates its records.
      checkpoint.retired = checkpoint.retired ?? { status: 'pending', planned: [sessionId, ...descendantIds], startedAt: Date.now() }
      await this.journal.save(checkpoint)
      let returned
      try { returned = await this.officialDelete(sessionId) } catch (error) {
        // A crash after the official call can leave its announcement unseen.
        // If persistence now confirms the root is gone, settle from that fact.
        if (error instanceof DeleteError && await persistence.stat(sessionId) === undefined && !registry.archivedSessionIds.includes(sessionId)) {
          returned = undefined
        } else throw error
      }
      reconciliation = await this.settleOfficialDeletion(sessionId, checkpoint, returned)
    }
    void reconciliation

    for (const entry of chosen.filter(value => value.kind === 'plugin')) {
      const existing = checkpoint.items[entry.item.id]
      if (existing?.status === 'done') continue
      if (entry.plugin.self === true) {
        await this.stageSelfRemoval(entry.plugin)
        checkpoint.pendingRestart = true
        await this.recordCheckpoint(checkpoint, entry.item.id, 'plugin', 'done', { counted: false, pendingRestart: true })
        continue
      }
      await runItem(entry, 'plugin', 'plugins', () => this.removePluginNow(entry.plugin))
    }

    ctx.logger.info(`archived-session-cleaner: deleted archived session "${sessionId}" with ${JSON.stringify(checkpoint.removed)} item(s)`)
    return await this.completeCheckpoint(sessionId, checkpoint)
  }
}

function errorText(error) {
  return error instanceof Error ? (error.stack ?? error.message) : String(error)
}

/**
 * Register the authenticated deletion route. WebServer's required policy and
 * Connection's source checks admit only the live same-origin DSH page.
 * @param ctx - Host context carrying the route, registry, and persistence.
 */
export function apply(ctx) {
  const home = resolve(process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  const settingsRoot = join(home, 'archived-session-cleaner')
  const settings = new SnapshotSettings(join(settingsRoot, 'settings.json'), ctx.logger)
  const keyProvider = new SnapshotKeyProvider(ctx, ctx.logger)
  const ledger = new ArtifactLedger(home, ctx.logger, { settings, keyProvider })
  ledger.workspaceOf = sessionId => ctx.workspaceRegistry.list().find(workspace => Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId))?.id
  ledger.expiryDaysFor = (sessionId, policy) => expiryDaysFor(policy, ledger.workspaceOf(sessionId))
  const artifactTracker = new ArtifactTracker(ctx, ledger)
  artifactTracker.install()
  const hostPromise = createInventoryHost(ctx, ledger).then((host) => {
    host.attachTracker(artifactTracker)
    host.startReferenceIndex()
    void ledger.pruneExpired().catch(error => ctx.logger?.warn?.(`archived-session-cleaner: snapshot expiry skipped: ${String(error)}`))
    return host
  })
  const deletion = new ArchivedSessionDeletion(ctx, ledger, hostPromise)
  const jobs = new DurableBulkJobs(ledger.root, (sessionId, selectedIds, workspaceId, coSelected, options) => deletion.delete(sessionId, selectedIds, workspaceId, coSelected, options), ctx.logger, {
    onIdle: () => { updateIndexPolicy(); return deletion.retryPendingSelfRemoval() },
    retentionDays: 7,
  })
  deletion.jobs = jobs
  // Cooperative Host scheduling: indexing yields during cleanup jobs and
  // active agent turns, then resumes automatically when they settle. A manual
  // pause in the bulk dialog is independent and still requires explicit Resume.
  const indexBusy = () => jobs.hasOutstandingWork() || (ctx.get('agents')?.list?.() ?? []).some(agent => agent?.status === 'running')
  const updateIndexPolicy = () => { void hostPromise.then(host => host.referenceIndex.setDeferred(indexBusy())).catch(() => {}) }
  const indexPolicyTimer = setInterval(updateIndexPolicy, 1500)
  indexPolicyTimer.unref?.()
  void hostPromise.then(updateIndexPolicy).catch(() => {})
  const maintenancePass = () => {
    void ledger.pruneExpired().catch(error => ctx.logger?.warn?.(`archived-session-cleaner: snapshot expiry skipped: ${String(error)}`))
    void deletion.retryMaintenance().catch(error => ctx.logger?.warn?.(`archived-session-cleaner: derived-cache maintenance deferred: ${String(error)}`))
    void deletion.journal.pruneExpired(jobs.retentionDays).catch(() => {})
  }
  const expiryTimer = setInterval(maintenancePass, 6 * 60 * 60 * 1000)
  expiryTimer.unref?.()
  const derivedTimer = setInterval(() => {
    if (deletion.pendingMaintenance.size > 0) void deletion.retryMaintenance().catch(() => {})
  }, 2 * 60 * 1000)
  derivedTimer.unref?.()
  ctx.effect(() => () => {
    clearInterval(expiryTimer)
    clearInterval(derivedTimer)
    clearInterval(indexPolicyTimer)
    artifactTracker.dispose()
    deletion.dispose()
    jobs.close()
    void hostPromise.then(host => host.close()).catch(() => {})
  }, 'archived-session-cleaner.handles')
  void jobs.init().then(async () => {
    jobs.setRetentionDays((await settings.get()).jobRetentionDays)
    maintenancePass()
    await deletion.resumePendingSelfRemoval()
  }).catch(error => ctx.logger?.warn?.(`archived-session-cleaner: jobs could not start: ${String(error)}`))
  void hostPromise.then(() => deletion.reconcileMissingArchives()).catch(error => ctx.logger?.warn?.(`archived-session-cleaner: archive reconciliation skipped: ${String(error)}`))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: INVENTORY_ROUTE,
    auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') {
        fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' })
        return
      }
      let sessionId
      try {
        const body = await readJson(request, 16 * 1024)
        sessionId = parseSessionId(body.sessionId)
        const host = await hostPromise
        const built = await host.build(sessionId, typeof body.locale === 'string' && /^zh/i.test(body.locale) ? 'zh' : 'en')
        sendJson(response, 200, { ok: true, inventory: built.view })
      } catch (error) {
        if (error instanceof InventoryError || error instanceof DeleteError) {
          fail(response, error.status, error.code, error.message)
          return
        }
        ctx.logger.error(`archived-session-cleaner: inventory failed${sessionId === undefined ? '' : ` for "${sessionId}"`}: ${errorText(error)}`)
        fail(response, 500, 'INVENTORY_FAILED', 'Could not prepare the artifact review list. Try again.')
      }
    },
  }), 'archived-session-cleaner.inventory-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DELETE_ROUTE,
    auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') {
        fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' })
        return
      }
      let sessionId
      try {
        const body = await readJson(request)
        sessionId = parseSessionId(body.sessionId)
        if (body.selectedIds !== undefined && !Array.isArray(body.selectedIds)) {
          throw new DeleteError(400, 'INVALID_SELECTION', 'selectedIds must be an array of item identifiers.')
        }
        const result = await deletion.delete(sessionId, body.selectedIds ?? [])
        sendJson(response, 200, { ok: true, ...result })
      } catch (error) {
        if (error instanceof DeleteError || error instanceof InventoryError) {
          sendJson(response, error.status, { ok: false, error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) } })
          return
        }
        ctx.logger.error(`archived-session-cleaner: unexpected deletion failure${sessionId === undefined ? '' : ` for "${sessionId}"`}: ${errorText(error)}`)
        fail(response, 500, 'INTERNAL_ERROR', 'Could not delete this archived session. Try again.')
      }
    },
  }), 'archived-session-cleaner.route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ARCHIVED_ROUTE,
    auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request, 16 * 1024)
        const host = await hostPromise
        const listed = await host.listArchived(typeof body.locale === 'string' && /^zh/i.test(body.locale) ? 'zh' : 'en', body.workspaceId)
        sendJson(response, 200, { ok: true, ...listed })
      } catch (error) {
        if (error instanceof DeleteError || error instanceof InventoryError) { fail(response, error.status, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: could not list archives: ${errorText(error)}`)
        fail(response, 500, 'ARCHIVE_LIST_FAILED', 'Could not list archived sessions. Try again.')
      }
    },
  }), 'archived-session-cleaner.archived-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: BULK_INVENTORY_ROUTE,
    auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request)
        if (!Array.isArray(body.sessionIds)) throw new InventoryError(400, 'INVALID_SELECTION', 'sessionIds must be an array of archived session identifiers.')
        const host = await hostPromise
        const inventory = await host.buildBulk(body.sessionIds, typeof body.locale === 'string' && /^zh/i.test(body.locale) ? 'zh' : 'en', body.workspaceId)
        sendJson(response, 200, { ok: true, inventory })
      } catch (error) {
        if (error instanceof DeleteError || error instanceof InventoryError) { fail(response, error.status, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: bulk inventory failed: ${errorText(error)}`)
        fail(response, 500, 'INVENTORY_FAILED', 'Could not prepare the bulk review list. Try again.')
      }
    },
  }), 'archived-session-cleaner.bulk-inventory-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: BULK_DELETE_ROUTE,
    auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      // v1.3+ clients create a workspace-bound durable job. Keeping this old
      // buffered endpoint would bypass both the scope and uninterrupted
      // progress guarantees, so it is deliberately closed rather than served.
      fail(response, 410, 'LEGACY_BULK_DISABLED', 'Synchronous bulk deletion was retired in 1.3. Use the workspace-scoped durable jobs routes.')
      return
      try {
        const body = await readJson(request, 64 * 1024 * 1024)
        if (!Array.isArray(body.sessionIds)) throw new DeleteError(400, 'INVALID_SELECTION', 'sessionIds must be an array of archived session identifiers.')
        if (body.selections !== undefined && (body.selections === null || typeof body.selections !== 'object' || Array.isArray(body.selections))) throw new DeleteError(400, 'INVALID_SELECTION', 'selections must map session identifiers to selected item IDs.')
        const result = await deletion.deleteMany(body.sessionIds, body.selections ?? {})
        sendJson(response, 200, { ok: true, ...result })
      } catch (error) {
        if (error instanceof DeleteError || error instanceof InventoryError) { fail(response, error.status, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: bulk deletion route failed: ${errorText(error)}`)
        fail(response, 500, 'INTERNAL_ERROR', 'Could not finish the bulk deletion request. Try again.')
      }
    },
  }), 'archived-session-cleaner.bulk-delete-route')

  /** Durable job creation revalidates the canonical workspace boundary and plan before enqueueing. */
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: JOBS_START_ROUTE,
    auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request, 8 * 1024 * 1024)
        if (!Array.isArray(body.sessionIds)) throw new DeleteError(400, 'INVALID_SELECTION', 'sessionIds must be an array of archived session identifiers.')
        const host = await hostPromise
        const locale = typeof body.locale === 'string' && /^zh/i.test(body.locale) ? 'zh' : 'en'
        const inventory = await host.buildBulk(body.sessionIds, locale, body.workspaceId)
        if (inventory.sessions.length === 0) throw new DeleteError(409, 'NO_REVIEWABLE_SESSIONS', 'None of the selected sessions can be cleaned up in this workspace.')
        const allowed = new Set(inventory.sessions.map(session => session.sessionId))
        const selections = normalizeSelections(body.selections ?? {}, allowed)
        const targets = inventory.sessions.map(session => ({ sessionId: session.sessionId, title: session.title, selectedIds: selections[session.sessionId] ?? [] }))
        // DSH retires descendants with their root. Process selected ancestors
        // first so an independently archived child is already gone (and is
        // accurately reported as already deleted) instead of being refused
        // for having a live creator later in the same queue.
        try {
          const snapshots = await ctx.sessionPersistence.list()
          const parents = new Map(snapshots.map(snapshot => [snapshot.header?.id, snapshot.header?.parentSession]))
          const depth = id => {
            let level = 0
            let cursor = id
            const seen = new Set()
            while (typeof parents.get(cursor) === 'string' && !seen.has(cursor) && level < 1000) {
              seen.add(cursor); cursor = parents.get(cursor); level += 1
            }
            return level
          }
          targets.sort((left, right) => depth(left.sessionId) - depth(right.sessionId))
        } catch { /* keep archive order when persistence cannot be listed */ }
        const job = await jobs.create({ workspaceId: inventory.workspaceId, workspaceTitle: inventory.workspaceTitle, title: inventory.title, targets, locale })
        sendJson(response, 202, { ok: true, job })
      } catch (error) {
        if (error instanceof DeleteError || error instanceof InventoryError) { fail(response, error.status, error.code, error.message); return }
        if (error?.code === 'SELF_REMOVAL_PENDING') { fail(response, 409, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: could not start bulk job: ${errorText(error)}`)
        fail(response, 500, 'JOB_START_FAILED', 'Could not save the bulk cleanup job. Nothing was deleted.')
      }
    },
  }), 'archived-session-cleaner.jobs-start-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: JOBS_STATUS_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request, 16 * 1024)
        const job = jobs.get(body.jobId)
        if (job === undefined) throw new DeleteError(404, 'JOB_NOT_FOUND', 'That cleanup job is no longer available.')
        sendJson(response, 200, { ok: true, job })
      } catch (error) {
        if (error instanceof DeleteError) { fail(response, error.status, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: could not read job status: ${errorText(error)}`)
        fail(response, 500, 'JOB_STATUS_FAILED', 'Could not read cleanup progress. Try again.')
      }
    },
  }), 'archived-session-cleaner.jobs-status-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: JOBS_LIST_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        await readJson(request, 16 * 1024)
        sendJson(response, 200, { ok: true, jobs: jobs.list() })
      } catch (error) {
        if (error instanceof DeleteError) { fail(response, error.status, error.code, error.message); return }
        fail(response, 500, 'JOB_LIST_FAILED', 'Could not read cleanup jobs. Try again.')
      }
    },
  }), 'archived-session-cleaner.jobs-list-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: JOBS_CONTROL_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request, 64 * 1024)
        if (body.action !== 'retry' && body.action !== 'cancel') throw new DeleteError(400, 'INVALID_JOB_ACTION', 'Job action must be retry or cancel.')
        const job = body.action === 'retry' ? await jobs.retry(body.jobId, body.targetIds) : await jobs.cancel(body.jobId)
        if (job === undefined) throw new DeleteError(404, 'JOB_NOT_FOUND', 'That cleanup job is no longer available.')
        sendJson(response, 200, { ok: true, job })
      } catch (error) {
        if (error instanceof DeleteError) { fail(response, error.status, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: job control failed: ${errorText(error)}`)
        fail(response, 500, 'JOB_CONTROL_FAILED', 'Could not change this cleanup job.')
      }
    },
  }), 'archived-session-cleaner.jobs-control-route')

  const maintenanceView = async () => {
    const host = await hostPromise
    const pending = [...deletion.pendingMaintenance.keys()]
    if (pending.length === 0) await deletion.retryMaintenance()
    const reconciliation = await deletion.verifyDerived([...deletion.pendingMaintenance.keys()])
    return {
      jobs: jobs.list(), outstandingJobs: jobs.outstandingCount(),
      index: host.referenceIndex.snapshotStatus(),
      snapshots: await ledger.snapshotSummary(),
      reconciliation: { ...reconciliation, pendingSessions: deletion.pendingMaintenance.size },
      securityAvailable: keyProvider.cached !== undefined || ctx.get('credentials') !== undefined,
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: MAINTENANCE_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        await readJson(request, 16 * 1024)
        sendJson(response, 200, { ok: true, maintenance: await maintenanceView() })
      } catch (error) {
        ctx.logger.error(`archived-session-cleaner: maintenance view failed: ${errorText(error)}`)
        fail(response, 500, 'MAINTENANCE_FAILED', 'Could not read cleanup maintenance status.')
      }
    },
  }), 'archived-session-cleaner.maintenance-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: MAINTENANCE_ACTION_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request, 32 * 1024)
        let result
        if (body.action === 'migrate-snapshots') result = await ledger.migrateSnapshots({ rotate: false })
        else if (body.action === 'rotate-key') result = await ledger.migrateSnapshots({ rotate: true })
        else if (body.action === 'purge-snapshots') result = await ledger.purgeSnapshots(body.sessionId === undefined ? undefined : parseSessionId(body.sessionId))
        else if (body.action === 'retry-maintenance') result = await deletion.retryMaintenance()
        else if (body.action === 'expire-snapshots') {
          await ledger.pruneExpired()
          result = { expired: true }
        } else throw new DeleteError(400, 'INVALID_MAINTENANCE_ACTION', 'Unknown maintenance action.')
        if (typeof result?.failed === 'number' && result.failed > 0) {
          fail(response, 409, 'MAINTENANCE_INCOMPLETE', 'Some snapshots could not be converted. Existing copies were kept; check credential availability and retry.')
          return
        }
        sendJson(response, 200, { ok: true, result, maintenance: await maintenanceView() })
      } catch (error) {
        if (error instanceof DeleteError) { fail(response, error.status, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: maintenance action failed: ${errorText(error)}`)
        fail(response, 500, 'MAINTENANCE_ACTION_FAILED', 'Could not complete this maintenance action.')
      }
    },
  }), 'archived-session-cleaner.maintenance-action-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: INDEX_STATUS_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        await readJson(request, 16 * 1024)
        const host = await hostPromise
        sendJson(response, 200, { ok: true, status: host.referenceIndex.snapshotStatus() })
      } catch (error) {
        if (error instanceof DeleteError) { fail(response, error.status, error.code, error.message); return }
        fail(response, 500, 'INDEX_STATUS_FAILED', 'Could not read attachment indexing progress.')
      }
    },
  }), 'archived-session-cleaner.index-status-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: INDEX_CONTROL_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request, 16 * 1024)
        if (body.action !== 'pause' && body.action !== 'resume') throw new DeleteError(400, 'INVALID_INDEX_ACTION', 'Index action must be pause or resume.')
        const host = await hostPromise
        const status = body.action === 'pause' ? host.referenceIndex.pause() : host.referenceIndex.resume()
        sendJson(response, 200, { ok: true, status })
      } catch (error) {
        if (error instanceof DeleteError) { fail(response, error.status, error.code, error.message); return }
        fail(response, 500, 'INDEX_CONTROL_FAILED', 'Could not change attachment indexing state.')
      }
    },
  }), 'archived-session-cleaner.index-control-route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact', path: SETTINGS_ROUTE, auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') { fail(response, 405, 'METHOD_NOT_ALLOWED', 'Use POST for this operation.', { allow: 'POST' }); return }
      try {
        const body = await readJson(request, 64 * 1024)
        if (body.action === 'update') {
          if (body.settings === null || typeof body.settings !== 'object' || Array.isArray(body.settings)) throw new DeleteError(400, 'INVALID_SETTINGS', 'settings must be an object.')
          const saved = await settings.update(body.settings)
          jobs.setRetentionDays(saved.jobRetentionDays)
          jobs.pruneHistory().catch(() => {})
          deletion.journal.pruneExpired(saved.jobRetentionDays).catch(() => {})
          void ledger.pruneExpired().catch(error => ctx.logger?.warn?.(`archived-session-cleaner: snapshot expiry skipped: ${String(error)}`))
        } else if (body.action !== 'get') throw new DeleteError(400, 'INVALID_SETTINGS_ACTION', 'Settings action must be get or update.')
        const keyAvailable = keyProvider.cached !== undefined || ctx.get('credentials') !== undefined
        sendJson(response, 200, { ok: true, settings: await settings.get(), secureStorageAvailable: keyAvailable })
      } catch (error) {
        if (error instanceof DeleteError) { fail(response, error.status, error.code, error.message); return }
        ctx.logger.error(`archived-session-cleaner: snapshot settings failed: ${errorText(error)}`)
        fail(response, 500, 'SETTINGS_FAILED', 'Could not save snapshot settings.')
      }
    },
  }), 'archived-session-cleaner.settings-route')
}
