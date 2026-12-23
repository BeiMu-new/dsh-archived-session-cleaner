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

import { readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { ArtifactLedger } from './lib/ledger.js'
import {
  ArtifactTracker, createInventoryHost, InventoryError, removeFileChecked,
  restoreOriginal, removeAttachmentChecked,
} from './lib/inventory.js'
import { SnapshotSettings, SnapshotKeyProvider } from './lib/policy.js'
import { DurableBulkJobs } from './lib/jobs.js'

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
export const INDEX_STATUS_ROUTE = '/archived-session-cleaner/index-status'
export const INDEX_CONTROL_ROUTE = '/archived-session-cleaner/index-control'
export const SETTINGS_ROUTE = '/archived-session-cleaner/settings'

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
  }

  dispose() { this.handles.uninstall() }

  delete(sessionId, selectedIds, workspaceId, coSelected) {
    const existing = this.inflight.get(sessionId)
    if (existing !== undefined) return existing
    const task = this.run(sessionId, selectedIds, workspaceId, coSelected).finally(() => { this.inflight.delete(sessionId) })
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
    const live = ctx.get('sessions')?.get(sessionId)
    const liveAgent = ctx.get('agents')?.get(sessionId)
    if (live !== undefined || liveAgent !== undefined) {
      let closed = false
      try { closed = await this.handles.dispose(sessionId) } catch (error) {
        ctx.logger.error(`archived-session-cleaner: closing live session failed for "${sessionId}": ${errorText(error)}`)
        throw new DeleteError(500, 'SESSION_CLOSE_FAILED', 'Could not close the open session. Try again.')
      }
      if (!closed) {
        throw new DeleteError(409, 'SESSION_LIVE', 'This session is still open in this DSH process. Restart DSH once, then try deleting it again.')
      }
      snapshot = await persistence.stat(sessionId)
    }
    const activity = await ctx.waterfall('workspace/session-activity', { sessionId }, () => Promise.resolve([]))
    if (Array.isArray(activity) && activity.length > 0) {
      throw new DeleteError(409, 'SESSION_ACTIVE', 'This session still has running work. Wait for it to stop, then try again.')
    }
    snapshot ??= await persistence.stat(sessionId)
    if (snapshot === undefined) return { sessionId, alreadyGone: true }
    if (snapshot.header?.id !== sessionId) throw new Error(`persistence returned a snapshot for unexpected session id "${String(snapshot.header?.id)}"`)
    const location = snapshot.location
    if (location === undefined || location.kind !== 'jsonl' || typeof location.path !== 'string') {
      throw new DeleteError(409, 'UNSUPPORTED_STORAGE', 'This version of session storage does not support permanent deletion.')
    }
    const rootValue = persistence.config?.root
    if (typeof rootValue !== 'string' || rootValue.length === 0) {
      throw new DeleteError(409, 'UNSUPPORTED_STORAGE', 'This version of session storage does not support permanent deletion.')
    }
    const root = resolve(rootValue)
    const artifact = resolve(location.path)
    const sessionDirectory = dirname(artifact)
    if (!isStrictDescendant(root, sessionDirectory)) throw new Error(`refusing to delete session artifacts outside the configured session root: "${sessionDirectory}"`)
    return { sessionId, snapshot, sessionDirectory }
  }

  async retireRecord(prepared) {
    if (prepared.alreadyGone === true) return undefined
    const ctx = this.ctx
    const sessionId = prepared.sessionId
    await this.clearProjectionCache(sessionId)
    if (prepared.sessionDirectory !== undefined) {
      try {
        await rm(prepared.sessionDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 125 })
      } catch (error) {
        ctx.logger.error(`archived-session-cleaner: file cleanup failed for "${sessionId}": ${errorText(error)}`)
        throw new DeleteError(500, 'FILE_CLEANUP_FAILED', 'Could not delete the saved session files. They may be in use by another process; try again.')
      }
    }
    try {
      for (const workspace of ctx.workspaceRegistry.list()) await workspace.detachSession(sessionId)
      if (ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) await ctx.workspaceRegistry.unarchiveSession(sessionId)
    } catch (error) {
      ctx.logger.error(`archived-session-cleaner: record cleanup failed for "${sessionId}": ${errorText(error)}`)
      throw new DeleteError(500, 'RECORD_CLEANUP_FAILED', 'The saved files were deleted, but cleaning up the session list failed. Try again to finish.')
    }
    return { reconciliation: await this.verifyDerived(sessionId) }
  }

  async clearProjectionCache(sessionId) {
    const domain = this.ctx.get('storageDomain')?.get('session_projcache')
    if (domain === undefined) return
    try { await domain.table('sessions').delete(sessionId) } catch (error) {
      this.ctx.logger.error(`archived-session-cleaner: projection cleanup failed for "${sessionId}": ${errorText(error)}`)
      throw new DeleteError(500, 'CACHE_CLEANUP_FAILED', 'Could not clear the session metadata. Try again.')
    }
  }

  /**
   * Ask each derived index to reconcile after the durable source is gone.
   * DSH's SQLite search reconciles lazily before every search; calling it
   * here makes that happen immediately. Failure is reported as pending, never
   * as successful cleanup, and never triggers unsafe direct database edits.
   */
  async verifyDerived(sessionId) {
    let projection = 'not-present'
    const table = this.ctx.get('storageDomain')?.get('session_projcache')?.table?.('sessions')
    if (table !== undefined) {
      if (typeof table.get === 'function') {
        try { projection = (await table.get(sessionId)) == null ? 'verified' : 'pending' }
        catch { projection = 'unverified' }
      } else projection = 'unverified'
    }
    let search = 'not-present'
    const query = this.ctx.get('sessionQuery')
    if (query !== undefined && typeof query.searchSessions === 'function') {
      search = 'pending'
      let timer
      try {
        await Promise.race([
          query.searchSessions({ query: '', limit: 1 }),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('reconciliation timeout')), 15000); timer.unref?.() }),
        ])
        search = 'reconciled'
      } catch { search = 'pending' }
      finally { if (timer !== undefined) clearTimeout(timer) }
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
    try {
      const result = await manager.removeBundle(plugin.name)
      if (result?.application === 'failed' || result?.application === 'cancelled') {
        this.ctx.logger.warn?.(`archived-session-cleaner: could not remove plugin ${plugin.name}: ${JSON.stringify(result?.error ?? result)}`)
        return { removed: false, code: 'PLUGIN_CLEANUP_FAILED' }
      }
      if (plugin.removeDir !== undefined && isStrictDescendant(plugin.removeDir, join(plugin.removeDir, 'package.json'))) {
        await rm(plugin.removeDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 })
      }
      return { removed: true }
    } catch (error) {
      this.ctx.logger.warn?.(`archived-session-cleaner: plugin removal failed for ${plugin.name}: ${errorText(error)}`)
      return { removed: false, code: 'PLUGIN_CLEANUP_FAILED' }
    }
  }

  markerPath() { return join(this.ledger.root, 'pending-self-removal.json') }

  /** The current plugin cannot reliably unload and erase itself before its HTTP reply. Stage that last step. */
  async stageSelfRemoval(plugin) {
    await mkdir(this.ledger.root, { recursive: true })
    await writeFile(this.markerPath(), JSON.stringify({ name: plugin.name, removeDir: plugin.removeDir, requestedAt: Date.now() }), 'utf8')
    const timer = setTimeout(() => { void this.finalizeSelfRemoval(plugin) }, 1500)
    timer.unref?.()
  }

  async finalizeSelfRemoval(plugin) {
    const result = await this.removePluginNow(plugin)
    if (result.removed) {
      try { await rm(this.markerPath(), { force: true }) } catch { /* the root is removed below when possible */ }
      try { await this.ledger.purgeAll() } catch { /* late file release is harmless; registration is already removed */ }
      return true
    }
    return false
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

  async run(sessionId, selectedIds, workspaceId, coSelected) {
    const ctx = this.ctx
    const registry = ctx.workspaceRegistry
    const persistence = ctx.sessionPersistence
    const archived = registry.archivedSessionIds.includes(sessionId)
    const removed = { files: 0, folders: 0, restores: 0, children: 0, tasks: 0, attachments: 0, plugins: 0 }
    if (workspaceId !== undefined) {
      const workspace = registry.list().find(candidate => candidate.id === workspaceId)
      if (workspace === undefined || !Array.isArray(workspace.sessionIds) || !workspace.sessionIds.includes(sessionId) || !archived) {
        throw new DeleteError(403, 'WORKSPACE_SCOPE', 'This session no longer belongs to the workspace that started the cleanup job.')
      }
    }
    let initial = await persistence.stat(sessionId)
    if (!archived) {
      if (initial === undefined && ctx.get('sessions')?.get(sessionId) === undefined && ctx.get('agents')?.get(sessionId) === undefined) return { sessionId, alreadyDeleted: true, removed, skipped: [], warnings: [], pendingRestart: false }
      throw new DeleteError(409, 'NOT_ARCHIVED', 'Only archived sessions can be deleted. Archive this session first.')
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
    const warnings = []
    if (unmatched > 0 && workspaceId === undefined) warnings.push('SELECTION_OUTDATED')
    const skipped = []

    // Preflight lifecycle before changing any selected item.
    const rootPrepared = await this.prepare(sessionId, false, initial)
    if (rootPrepared.alreadyGone === true) return { sessionId, alreadyDeleted: true, removed, skipped, warnings, pendingRestart: false }
    const preparedChildren = new Map()
    for (const entry of chosen.filter(value => value.kind === 'child')) {
      try { preparedChildren.set(entry.sessionId, await this.prepare(entry.sessionId, true)) } catch (error) {
        if (error instanceof DeleteError) throw error
        throw new DeleteError(500, 'CHILD_CLEANUP_FAILED', 'Could not prepare a related child conversation for deletion.', { cause: String(error) })
      }
    }
    const selectedChildIds = new Set([...preparedChildren.keys()])

    for (const entry of chosen.filter(value => value.kind === 'task')) {
      const result = await this.deleteTask(entry.taskId)
      if (result.removed) removed.tasks += 1
      else if (!result.alreadyMissing) skipped.push({ id: entry.item.id, code: result.code ?? 'TASK_CLEANUP_FAILED' })
    }

    for (const entry of chosen.filter(value => value.kind === 'file-delete' || value.kind === 'dir-delete' || value.kind === 'restore')) {
      try {
        if (entry.kind === 'file-delete' || entry.kind === 'dir-delete') {
          const result = await removeFileChecked(entry, this.ledger.root, sessionId, this.ledger)
          if (result.removed === true && result.missing !== true) { if (entry.kind === 'dir-delete') removed.folders += 1; else removed.files += 1 }
          else if (result.removed !== true) skipped.push({ id: entry.item.id, code: result.code ?? 'FILE_CLEANUP_FAILED' })
        } else {
          const result = await restoreOriginal(entry, this.ledger)
          if (result.removed === true) removed.restores += 1
          else skipped.push({ id: entry.item.id, code: result.code ?? 'RESTORE_FAILED' })
        }
      } catch (error) {
        ctx.logger.error(`archived-session-cleaner: selected file operation failed: ${errorText(error)}`)
        throw new DeleteError(500, entry.kind === 'restore' ? 'RESTORE_FAILED' : 'ARTIFACT_CLEANUP_FAILED', entry.kind === 'restore' ? 'Could not restore an original file. It was left in place; try again.' : 'Could not remove a selected file. It was left in place; try again.')
      }
    }

    for (const entry of chosen.filter(value => value.kind === 'attachment')) {
      const survivors = entry.refs.filter(id => id !== sessionId && !selectedChildIds.has(id))
      if (survivors.length > 0) {
        skipped.push({ id: entry.item.id, code: 'ATTACHMENT_SHARED' })
        continue
      }
      try {
        const result = await removeAttachmentChecked(entry.attachment, built.attachmentsRoot)
        if (result.removed && result.missing !== true) removed.attachments += 1
        else if (result.removed && result.missing === true) { /* another selected session removed the shared copy */ }
        else skipped.push({ id: entry.item.id, code: result.code ?? 'ATTACHMENT_CLEANUP_FAILED' })
      } catch (error) {
        ctx.logger.error(`archived-session-cleaner: attachment cleanup failed: ${errorText(error)}`)
        throw new DeleteError(500, 'ATTACHMENT_CLEANUP_FAILED', 'Could not remove a selected attachment. Try again.')
      }
    }

    // Descendants first, then the archived parent. Handles were closed during preflight.
    for (const [id, prepared] of preparedChildren) {
      try {
        await this.retireRecord(prepared)
        removed.children += 1
        await this.ledger.purge(id)
      } catch (error) {
        if (error instanceof DeleteError) throw error
        throw new DeleteError(500, 'CHILD_CLEANUP_FAILED', 'Could not finish deleting a related child conversation. Try again.', { cause: String(error) })
      }
    }
    const retired = await this.retireRecord(rootPrepared)
    const reconciliation = retired?.reconciliation ?? await this.verifyDerived(sessionId)
    if (['pending', 'unverified'].includes(reconciliation.projection) || ['pending', 'unavailable'].includes(reconciliation.search)) warnings.push('RECONCILIATION_PENDING')
    await this.ledger.purge(sessionId)

    let pendingRestart = false
    for (const entry of chosen.filter(value => value.kind === 'plugin')) {
      if (entry.plugin.self === true) {
        await this.stageSelfRemoval(entry.plugin)
        pendingRestart = true
        continue
      }
      const result = await this.removePluginNow(entry.plugin)
      if (result.removed) removed.plugins += 1
      else skipped.push({ id: entry.item.id, code: result.code ?? 'PLUGIN_CLEANUP_FAILED' })
    }
    if (skipped.length > 0) warnings.push(...new Set(skipped.map(item => item.code)))
    ctx.logger.info(`archived-session-cleaner: deleted archived session "${sessionId}" with ${JSON.stringify(removed)} item(s)`)
    return { sessionId, alreadyDeleted: false, removed, skipped, warnings, pendingRestart, reconciliation }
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
  const artifactTracker = new ArtifactTracker(ctx, ledger)
  artifactTracker.install()
  const hostPromise = createInventoryHost(ctx, ledger).then((host) => {
    host.attachTracker(artifactTracker)
    host.startReferenceIndex()
    void ledger.pruneExpired().catch(error => ctx.logger?.warn?.(`archived-session-cleaner: snapshot expiry skipped: ${String(error)}`))
    return host
  })
  const deletion = new ArchivedSessionDeletion(ctx, ledger, hostPromise)
  const jobs = new DurableBulkJobs(ledger.root, (sessionId, selectedIds, workspaceId, coSelected) => deletion.delete(sessionId, selectedIds, workspaceId, coSelected), ctx.logger)
  const expiryTimer = setInterval(() => { void ledger.pruneExpired().catch(error => ctx.logger?.warn?.(`archived-session-cleaner: snapshot expiry skipped: ${String(error)}`)) }, 6 * 60 * 60 * 1000)
  expiryTimer.unref?.()
  ctx.effect(() => () => {
    clearInterval(expiryTimer)
    artifactTracker.dispose()
    deletion.dispose()
    jobs.close()
    void hostPromise.then(host => host.close()).catch(() => {})
  }, 'archived-session-cleaner.handles')
  void jobs.init().then(() => deletion.resumePendingSelfRemoval()).catch(error => ctx.logger?.warn?.(`archived-session-cleaner: jobs could not start: ${String(error)}`))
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
        const job = await jobs.create({ workspaceId: inventory.workspaceId, workspaceTitle: inventory.workspaceTitle, title: inventory.title, targets, locale })
        sendJson(response, 202, { ok: true, job })
      } catch (error) {
        if (error instanceof DeleteError || error instanceof InventoryError) { fail(response, error.status, error.code, error.message); return }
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
          await settings.update(body.settings)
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
