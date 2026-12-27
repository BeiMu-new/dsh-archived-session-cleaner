/**
 * Build a reviewable inventory from evidence, and expose the immutable plan
 * that the destructive route revalidates. No browser-supplied path is ever
 * trusted: IDs from the client are matched against a freshly built plan.
 */
import { access, readdir, readFile, rm, stat } from 'node:fs/promises'
import { basename, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import {
  fingerprint, sameFingerprint, fingerprintTag, pathKey, normalizePath,
  isStrictDescendant, isSameOrDescendant, shortId, ArtifactLedger, digest,
} from './ledger.js'
import { analyzeTranscript, readLogicalSession, hexFromAttachmentId } from './mine.js'
import { AttachmentReferenceIndex } from './refindex.js'
import { atomicWriteFile } from './atomic.js'

const MAX_ID = 512

export class InventoryError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'InventoryError'
    this.status = status
    this.code = code
    this.details = details
  }
}

function slash(path) { return path.split(sep).join('/') }
function bytesLabel(size) {
  if (typeof size !== 'number') return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(size < 10240 ? 1 : 0)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function shellToolName(name) {
  return typeof name === 'string' && /(^|[:_-])(bash|pwsh|powershell|shell|terminal)([:_-]|$)/i.test(name)
}

/**
 * Best-effort metadata snapshot of a workspace subtree. It never follows a
 * symbolic link or dir/symlink/junction, never reads file contents, and gives
 * up safely on large trees or a time budget. Directory digests let removal
 * prove that no child appeared or changed after the observation.
 */
export async function scanWorkspaceTree(root, { maxEntries = 12000, budgetMs = 1800 } = {}) {
  const entries = new Map()
  const deadline = Date.now() + budgetMs
  let count = 0
  let overflow = false
  async function walk(absolute, relative) {
    let children
    try { children = await readdir(absolute, { withFileTypes: true }) } catch { return { digest: digest('unreadable'), ignored: 1 } }
    const local = []
    let ignored = 0
    for (const child of children) {
      if (overflow) break
      count += 1
      if (count > maxEntries || Date.now() > deadline) { overflow = true; break }
      if (child.name === '.git') { ignored += 1; local.push(`${child.name}:ignored`); continue }
      const rel = relative === '' ? child.name : `${relative}/${child.name}`
      const abs = join(absolute, child.name)
      let fp
      try { fp = await fingerprint(abs) } catch { continue }
      if (fp === null) continue
      // Node reports junctions as symbolic links; do not descend into any of them.
      if (child.isSymbolicLink() || fp.type === 'link') { local.push(`${child.name}:${fingerprintTag(fp)}`); entries.set(rel, fp); continue }
      if (fp.type === 'directory') {
        const nested = await walk(abs, rel)
        fp.treeDigest = nested.digest
        fp.ignoredDescendants = nested.ignored
        ignored += nested.ignored
        entries.set(rel, fp)
        local.push(`${child.name}/:${nested.digest}`)
      } else if (fp.type === 'file') { entries.set(rel, fp); local.push(`${child.name}:${fingerprintTag(fp)}`) }
    }
    return { digest: digest(local.sort().join('\n')), ignored }
  }
  const walked = await walk(resolve(root), '')
  if (overflow) return null
  return { entries, digest: walked.digest, ignored: walked.ignored }
}

/** Evidence ledger plus native tool-intent observers. */
export class ArtifactTracker {
  constructor(ctx, ledger) {
    this.ctx = ctx
    this.ledger = ledger
    this.actors = new WeakMap()
    this.refreshTimers = new Map()
    this.pendingShell = new Map()
    this.disposed = false
  }

  install() {
    const ctx = this.ctx
    ctx.on('tools/pre-execute', async (exec, next) => {
      try {
        if (exec?.agent?.session !== undefined && exec.host === undefined) this.actors.set(exec, exec.agent.session.id)
        else if (exec?.agent?.session !== undefined) this.actors.set(exec, exec.agent.session.id)
        const sessionId = this.actors.get(exec) ?? exec?.agent?.session?.id
        if (typeof sessionId === 'string' && shellToolName(exec?.name)) await this.beginShell(exec, sessionId)
      } catch { /* observation must never affect dispatch */ }
      return next()
    }, { prepend: true })
    for (const [event, op] of [['fs/write-intent', 'write'], ['fs/edit-intent', 'edit'], ['fs/delete-intent', 'delete']]) {
      ctx.on(event, async (target, actor, next) => {
        let intent
        try { intent = await next() } catch (error) { throw error }
        try {
          const sessionId = this.actors.get(actor) ?? actor?.agent?.session?.id
          const path = sessionId === undefined ? undefined : ctx.get('fs')?.processPath?.(target)
          if (typeof path === 'string') await this.ledger.recordIntent(sessionId, path, op)
      } catch (error) {
        ctx.logger?.warn?.(`archived-session-cleaner: file observation failed: ${String(error)}`)
      }
        return intent
      }, { prepend: true })
    }
    ctx.on('session/event', (session, event) => {
      try {
        if (event.type === 'workspace/changes') {
          setTimeout(() => { void this.captureSummary(session.id, event.seq) }, 0)
        } else if (event.type === 'tool/result' || event.type === 'turn/end') {
          this.scheduleRefresh(session.id)
        }
        if (event.type === 'tool/result') void this.finishShell(session.id, event)
      } catch (error) {
        ctx.logger?.warn?.(`archived-session-cleaner: Session observation failed: ${String(error)}`)
      }
    })
  }

  async beginShell(exec, sessionId) {
    const workspaces = this.ctx.workspaceRegistry?.list?.() ?? []
    const ownerWorkspace = workspaces.find(root => Array.isArray(root.sessionIds) && root.sessionIds.includes(sessionId))
    const allRoots = workspaces.flatMap(workspace => workspaceDirectories(this.ctx.workspaceRegistry, workspace).map(path => ({ path, workspace })))
    const ownerRoots = ownerWorkspace === undefined ? [] : workspaceDirectories(this.ctx.workspaceRegistry, ownerWorkspace)
    const args = exec?.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
    const suggested = normalizePath(args.workdir ?? args.cwd ?? exec?.host?.cwd)
    let root
    if (suggested !== undefined && allRoots.some(item => isSameOrDescendant(item.path, suggested))) root = suggested
    else root = ownerRoots[0]
    if (typeof root !== 'string') return
    const scanned = await scanWorkspaceTree(root)
    if (scanned === null) return
    const list = this.pendingShell.get(sessionId) ?? []
    list.push({ callId: exec?.callId, root: resolve(root), before: scanned.entries, startedAt: Date.now() })
    this.pendingShell.set(sessionId, list)
  }

  async finishShell(sessionId, event) {
    const list = this.pendingShell.get(sessionId)
    if (!Array.isArray(list) || list.length === 0) return
    const callId = event?.callId ?? event?.data?.callId ?? event?.payload?.callId
    let index = typeof callId === 'string' ? list.findIndex(item => item.callId === callId) : -1
    if (index < 0) index = 0
    const [pending] = list.splice(index, 1)
    if (list.length === 0) this.pendingShell.delete(sessionId)
    const after = await scanWorkspaceTree(pending.root)
    if (after === null) return
    await this.ledger.recordShellObservation(sessionId, pending.root, pending.before, after.entries)
  }

  scheduleRefresh(sessionId) {
    if (this.disposed || this.refreshTimers.has(sessionId)) return
    const timer = setTimeout(() => {
      this.refreshTimers.delete(sessionId)
      void this.ledger.refresh(sessionId)
    }, 45)
    timer.unref?.()
    this.refreshTimers.set(sessionId, timer)
  }

  async captureSummary(sessionId, seq) {
    const service = this.ctx.get('workspaceChanges')
    if (service === undefined) return
    const summary = service.summary(sessionId, seq)
    if (summary === undefined) return
    const diffs = []
    for (let index = 0; index < summary.files.length; index += 1) {
      try {
        const abort = new AbortController()
        const timer = setTimeout(() => abort.abort(), 3000)
        try { diffs[index] = await service.diff(sessionId, seq, index, abort.signal) } finally { clearTimeout(timer) }
      } catch { diffs[index] = undefined }
    }
    await this.ledger.recordWorkspaceSummary(sessionId, summary, diffs)
  }

  async flushPending(ids) {
    for (const timer of this.refreshTimers.values()) clearTimeout(timer)
    this.refreshTimers.clear()
    for (const id of ids) await this.ledger.refresh(id)
  }

  dispose() {
    this.disposed = true
    this.pendingShell.clear()
    for (const timer of this.refreshTimers.values()) clearTimeout(timer)
    this.refreshTimers.clear()
  }
}

function criticalPath(path, roots, home, profileDir, installDir) {
  const key = pathKey(path)
  if (roots.some(root => key === pathKey(root.path))) return 'workspace-root'
  if (key === pathKey(home) || key === pathKey(homedir())) return 'protected-root'
  if (key === resolve(key, '..') || /^[a-z]:\\?$/i.test(path) || path === sep) return 'protected-root'
  if (isSameOrDescendant(profileDir, path) || isSameOrDescendant(installDir, path)) return 'protected-root'
  if (isSameOrDescendant(home, path)) return 'dsh-home'
  return undefined
}

async function readOwnManifest() {
  try { return JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) } catch { return {} }
}

/** Resolve every registered directory of a Workspace's default environment. */
export function workspaceDirectories(registry, workspace) {
  if (workspace === null || typeof workspace !== 'object') return []
  const environments = registry?.environments
  const id = workspace.defaultEnvironmentId
  if (environments !== undefined && typeof id === 'string') {
    let environment
    try { environment = typeof environments.get === 'function' ? environments.get(id) : undefined } catch { environment = undefined }
    if (environment === undefined && typeof environments.require === 'function') {
      try { environment = environments.require(id) } catch { environment = undefined }
    }
    if (Array.isArray(environment?.resources)) {
      return [...new Set(environment.resources.filter(resource => resource?.kind === 'dir' && typeof resource.path === 'string' && resource.path.length > 0).map(resource => resolve(resource.path)))]
    }
  }
  return []
}

export function mainWorkspaceDirectory(registry, workspace) {
  const environments = registry?.environments
  const id = workspace?.defaultEnvironmentId
  if (environments !== undefined && typeof id === 'string' && typeof environments.mainDirectory === 'function') {
    try { return environments.mainDirectory(id) } catch { /* fall through to the resource list */ }
  }
  return workspaceDirectories(registry, workspace)[0]
}

export async function createInventoryHost(ctx, ledger) {
  const home = resolve(process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  const profileDir = resolve(process.env.DSH_PROFILE_DIR ?? join(home, 'profiles', 'desktop'))
  const installDir = resolve(process.env.DSH_INSTALL_DIR ?? join(home, 'install'))
  const attachmentRoot = join(home, 'attachments', 'v1')
  const selfName = (await readOwnManifest()).name ?? 'dsh-archived-session-cleaner'
  const referenceIndex = new AttachmentReferenceIndex(join(ledger.root, 'attachment-references.json'), ctx.logger)

  async function registeredRoots() {
    return ctx.workspaceRegistry.list().flatMap(workspace => {
      const directories = workspaceDirectories(ctx.workspaceRegistry, workspace)
      return directories.map((path, index) => ({
        path,
        title: workspace.title ?? basename(directories[0]),
        id: workspace.id,
        main: index === 0,
      }))
    })
  }

  async function profileBundles() {
    try {
      const pkg = JSON.parse(await readFile(join(profileDir, 'package.json'), 'utf8'))
      const bundles = new Set(pkg?.dsh?.profile?.bundles ?? [])
      const rows = []
      for (const [name, source] of Object.entries(pkg?.dependencies ?? {})) {
        if (!bundles.has(name) && !String(source).startsWith('link:') && !String(source).startsWith('file:')) continue
        if (!bundles.has(name)) continue
        const text = String(source)
        let localDir
        if (text.startsWith('link:')) localDir = normalizePath(text.slice(5))
        else if (text.startsWith('file:')) localDir = normalizePath(text.slice(5))
        rows.push({ name, source: text, localDir })
      }
      return rows
    } catch (error) {
      ctx.logger?.warn?.(`archived-session-cleaner: could not inspect profile bundles: ${String(error)}`)
      return []
    }
  }

  function relatedChildren(rootId, snapshots) {
    const found = new Set([rootId])
    let changed = true
    while (changed) {
      changed = false
      for (const snapshot of snapshots) {
        const id = snapshot.header?.id
        if (id === undefined || found.has(id)) continue
        if (found.has(snapshot.header?.parentSession)) { found.add(id); changed = true }
      }
    }
    found.delete(rootId)
    return [...found]
  }

  async function build(sessionId, locale = 'en', options = {}) {
    const L = (en, zh) => locale === 'zh' ? zh : en
    const coSelected = options?.coSelected instanceof Set ? options.coSelected : new Set()
    const registry = ctx.workspaceRegistry
    const persistence = ctx.sessionPersistence
    const archived = registry.archivedSessionIds.includes(sessionId)
    const snapshot = await persistence.stat(sessionId)
    if (!archived) throw new InventoryError(409, 'NOT_ARCHIVED', 'Only archived sessions can be reviewed for deletion. Archive this session first.')
    if (snapshot === undefined) throw new InventoryError(404, 'SESSION_MISSING', 'The archived session log could not be found.')

    let allSnapshots = []
    try { allSnapshots = await persistence.list() } catch (error) { ctx.logger?.warn?.(`archived-session-cleaner: could not enumerate sessions: ${String(error)}`) }
    if (!allSnapshots.some(s => s.header?.id === sessionId)) allSnapshots.push(snapshot)
    const childIds = relatedChildren(sessionId, allSnapshots)
    const relatedIds = [sessionId, ...childIds]
    const relatedSet = new Set(relatedIds)
    await trackerFlush(relatedIds)

    const roots = await registeredRoots()
    const artifacts = new Map()
    const attachments = new Map()
    const attachmentRefs = new Map()
    const installs = []
    const titles = new Map()
    const originBySession = new Map()
    let unreadable = 0
    for (const id of relatedIds) {
      const record = allSnapshots.find(s => s.header?.id === id)
      if (id !== sessionId) originBySession.set(id, { origin: record?.header?.origin, parentSession: record?.header?.parentSession })
      let logical
      try { logical = await readLogicalSession(ctx, persistence, id) } catch (error) {
        unreadable += 1
        ctx.logger?.warn?.(`archived-session-cleaner: could not inspect transcript for ${id}: ${String(error)}`)
      }
      if (logical === undefined) continue
      const mined = analyzeTranscript(logical)
      if (mined.title) titles.set(id, mined.title)
      installs.push(...mined.pluginInstalls)
      for (const entry of mined.artifacts.values()) {
        if (!artifacts.has(pathKey(entry.path))) artifacts.set(pathKey(entry.path), { ...entry, sourceSession: id })
      }
      for (const attachment of mined.attachments.values()) {
        const refs = attachmentRefs.get(attachment.attachmentId) ?? new Set()
        refs.add(id)
        attachmentRefs.set(attachment.attachmentId, refs)
        if (id !== sessionId || !attachments.has(attachment.attachmentId)) attachments.set(attachment.attachmentId, attachment)
      }
      let saved
      try { saved = await ledger.read(id) } catch { saved = { artifacts: {} } }
      for (const entry of Object.values(saved.artifacts ?? {})) {
        const key = pathKey(entry.path)
        const prior = artifacts.get(key)
        if (prior === undefined || (prior.state !== 'created' && entry.state === 'created') || entry.lastAt > prior.lastAt) {
          const merged = { ...entry }
          if (prior?.state === 'created' || entry.state === 'created') merged.state = 'created'
          artifacts.set(key, { ...merged, sourceSession: id })
        }
      }
    }
    if (unreadable > 0) {
      // Still show what is known; the warning tells the user discovery was incomplete.
    }

    // Work out which installed profile bundles were installed or authored by these Sessions.
    const bundles = await profileBundles()
    const pluginCandidates = []
    for (const bundle of bundles) {
      let version
      if (bundle.localDir !== undefined) {
        try { version = JSON.parse(await readFile(join(bundle.localDir, 'package.json'), 'utf8')).version } catch { /* not a readable local bundle */ }
      }
      const installedEvidence = installs.some(item => {
        const candidates = [item.target, item.requested]
        return candidates.some(value => value === bundle.name || (bundle.localDir !== undefined && normalizePath(value) !== undefined && pathKey(normalizePath(value)) === pathKey(bundle.localDir)))
      })
      const authored = bundle.localDir !== undefined && [...artifacts.values()].some(entry => entry.state === 'created' && isStrictDescendant(bundle.localDir, entry.path))
      if (!installedEvidence && !authored) continue
      const canRemoveDir = bundle.localDir !== undefined && isStrictDescendant(bundle.localDir, join(bundle.localDir, 'package.json'))
        && criticalPath(bundle.localDir, roots, home, profileDir, installDir) === undefined
      pluginCandidates.push({ id: shortId(['plugin', bundle.name]), name: bundle.name, title: bundle.name, version, localDir: bundle.localDir, removeDir: canRemoveDir ? bundle.localDir : undefined, self: bundle.name === selfName, reason: authored ? 'created' : 'installed' })
    }
    const pluginDirs = pluginCandidates.map(p => p.localDir).filter(Boolean)
    for (const key of [...artifacts.keys()]) {
      if (pluginDirs.some(dir => isStrictDescendant(dir, artifacts.get(key).path))) artifacts.delete(key)
    }

    const groups = []
    const plan = new Map()
    const createdItems = []
    const outsideItems = []
    const uncertainItems = []
    const modifiedItems = []
    let protectedCount = 0
    const fileItems = []
    for (const entry of artifacts.values()) {
      const current = await fingerprint(entry.path)
      if (current?.type === 'directory' && entry.state === 'created' && entry.origin === 'shell-observe') {
        const root = roots.filter(r => isSameOrDescendant(r.path, entry.path)).sort((a, b) => b.path.length - a.path.length)[0]
        const unsafe = criticalPath(entry.path, roots, home, profileDir, installDir)
        const scanned = unsafe === undefined ? await scanWorkspaceTree(entry.path) : null
        const containsIgnored = scanned !== null && ((entry.ignoredDescendants ?? 0) > 0 || scanned.ignored > 0)
        const unchanged = scanned !== null && !containsIgnored && typeof entry.treeDigest === 'string' && scanned.digest === entry.treeDigest
          && entry.after != null && sameFingerprint(current, entry.after) && entry.pending !== true && entry.contested !== true
        const display = root === undefined ? entry.path : slash(relative(root.path, entry.path))
        const base = { path: entry.path, title: basename(entry.path), displayPath: display, size: current.size, directory: true, treeDigest: scanned?.digest,
          subtitle: `${root?.title ?? L('Outside DSH workspaces', 'DSH 工作区之外')} · ${L('generated folder', '生成的文件夹')}` }
        if (unsafe !== undefined) {
          uncertainItems.push({ ...base, action: 'none', disabled: true, defaultSelected: false, badge: L('protected', '受保护'), reason: L('This is a protected DSH or workspace location.', '这是受保护的 DSH 或工作区位置。') })
          protectedCount += 1
        } else if (containsIgnored) {
          uncertainItems.push({ ...base, action: 'none', disabled: true, defaultSelected: false, badge: L('protected', '受保护'), reason: L('This folder contains skipped repository metadata or an unreadable subtree. Recursive removal is not offered.', '此文件夹含有被跳过的仓库元数据或无法读取的子树，因此不提供递归移除。') })
          protectedCount += 1
        } else if (!unchanged) {
          // A directory whose descendant manifest changed cannot be removed
          // recursively: new or modified contents would be destroyed unseen.
          uncertainItems.push({ ...base, action: 'none', disabled: true, defaultSelected: false, badge: L('changed later', '之后又被更改'), reason: L('Contents changed after the shell command was observed, so recursive removal is not offered.', 'Shell 命令被观察后，文件夹内容又发生了变化，因此不提供递归移除。') })
          protectedCount += 1
        } else {
          createdItems.push({ ...base, action: 'delete', defaultSelected: false, badge: L('generated folder', '生成的文件夹'), reason: L('A new directory observed after a shell command. Check it to remove the whole folder; its complete observed contents are verified first.', '执行 Shell 命令后观察到的新文件夹。勾选后会移除整个文件夹；操作前会再次核对此前观察到的完整内容。') })
        }
        continue
      }
      if (current?.type === 'directory' || current?.type === 'other') {
        uncertainItems.push({ action: 'none', title: basename(entry.path), subtitle: L('Not a regular file', '不是普通文件'), path: entry.path, displayPath: entry.path, size: current.size, badge: L('protected', '受保护'), reason: L('Only files and symbolic links can be removed.', '只能移除普通文件或符号链接。'), defaultSelected: false, disabled: true })
        protectedCount += 1
        continue
      }
      const root = roots.filter(r => isSameOrDescendant(r.path, entry.path)).sort((a, b) => b.path.length - a.path.length)[0]
      const unsafe = criticalPath(entry.path, roots, home, profileDir, installDir)
      const snapshotFile = ledger.snapshotFile(entry.sourceSession, entry.path)
      let snapshotExists = false
      const snapshotFormat = entry.snapshotFormat === 'encrypted' ? 'encrypted' : 'plaintext'
      try { await access(snapshotFormat === 'encrypted' ? ledger.encryptedSnapshotFile(entry.sourceSession, entry.path) : snapshotFile); snapshotExists = true } catch { /* no captured original */ }
      const display = root === undefined ? entry.path : slash(relative(root.path, entry.path))
      const base = {
        path: entry.path, title: basename(entry.path), displayPath: display, size: current?.size ?? entry.before?.size,
        subtitle: root === undefined ? `${L('Outside DSH workspaces', 'DSH 工作区之外')} · ${bytesLabel(current?.size ?? entry.before?.size)}` : `${root.title} · ${bytesLabel(current?.size ?? entry.before?.size)}`,
      }
      if (entry.state === 'created') {
        if (current === null) continue
        if (unsafe !== undefined) {
          uncertainItems.push({ ...base, action: 'none', disabled: true, defaultSelected: false, badge: L('protected', '受保护'), reason: L('This is a protected DSH or workspace location.', '这是受保护的 DSH 或工作区位置。') })
          protectedCount += 1
          continue
        }
        let confidence = 'inferred'
        if (entry.origin === 'fs-intent' || entry.evidence?.includes('workspace-changes')) confidence = 'tracked'
        let later = false
        if (entry.after !== null && entry.after !== undefined) later = !sameFingerprint(current, entry.after)
        else if (entry.origin === 'transcript' && current.mtimeMs > (entry.lastAt ?? 0) + 5000) later = true
        if (entry.pending === true || entry.contested === true) later = true
        if (later) {
          uncertainItems.push({ ...base, action: 'delete', defaultSelected: false, badge: L('changed later', '之后又被更改'), reason: L('Changed after this conversation last wrote it. Review before removing.', '此对话最后一次写入后，文件又发生了变化。请先核对再决定是否移除。') })
        } else if (root === undefined) {
          outsideItems.push({ ...base, action: 'delete', defaultSelected: false, badge: confidence === 'tracked' ? L('tracked', '已跟踪') : L('from history', '来自历史记录'), reason: L('Located outside every registered DSH workspace.', '位于所有已注册的 DSH 工作区之外。') })
        } else {
          createdItems.push({ ...base, action: 'delete', defaultSelected: true, badge: confidence === 'tracked' ? L('created', '新建') : L('from history', '来自历史记录'), reason: L('New file recorded as created by this conversation.', '记录显示此对话新建了该文件。') })
        }
        continue
      }
      if (entry.state === 'modified') {
        if (current === null && !(entry.lastOp === 'delete' && entry.pending !== true)) {
          modifiedItems.push({ ...base, action: 'none', disabled: true, defaultSelected: false, badge: L('removed', '已移除'), reason: L('Removed during this conversation; no original copy was captured.', '原有文件在此对话期间被移除，且未捕获原始副本。') })
          protectedCount += 1
          continue
        }
        let canRestore = snapshotExists && entry.pending !== true && entry.contested !== true && unsafe === undefined
        if (canRestore) {
          if (entry.lastOp === 'delete') canRestore = current === null
          else canRestore = current?.type === 'file' && (entry.after == null ? false : sameFingerprint(current, entry.after))
        }
        if (canRestore) {
          modifiedItems.push({ ...base, action: 'restore', disabled: false, defaultSelected: false, badge: L('original captured', '已保存原版'), reason: L('Existing file changed by this conversation. Leave unchecked to keep it, or check to restore the captured pre-conversation version.', '此对话修改了原有文件。保持未勾选会保留当前文件；勾选则会恢复已捕获的对话前版本。') })
        } else {
          let reason = 'Existing file changed by this conversation. It is kept unchanged.'
          if (snapshotExists && current !== null && entry.after != null && !sameFingerprint(current, entry.after)) reason += ' Changed again later, so restore is unavailable.'
          else if (!snapshotExists) reason += ' No pre-conversation copy was captured.'
          modifiedItems.push({ ...base, action: 'none', disabled: true, defaultSelected: false, badge: snapshotExists ? L('changed later', '之后又被更改') : L('kept', '已保留'), reason: locale === 'zh' ? (snapshotExists ? '此对话修改了原有文件。当前文件会保持原样；由于之后又发生变化，无法安全恢复。' : '此对话修改了原有文件。当前文件会保持原样；未捕获对话前的原始副本。') : reason })
          protectedCount += 1
        }
        continue
      }
      if (entry.state === 'unknown') {
        if (current === null) continue
        if (unsafe !== undefined) {
          uncertainItems.push({ ...base, action: 'none', disabled: true, defaultSelected: false, badge: L('protected', '受保护'), reason: L('This is a protected DSH or workspace location.', '这是受保护的 DSH 或工作区位置。') })
          protectedCount += 1
        } else {
          uncertainItems.push({ ...base, action: 'delete', defaultSelected: false, badge: L('review needed', '需要核对'), reason: L('A file changed in a Git workspace, but its earlier state could not be determined. It might have existed before this conversation.', 'Git 工作区中的文件发生了变化，但无法确定其先前状态。它可能在此对话之前就已存在。') })
        }
      }
    }

    const addFileItems = async (items, kind) => {
      for (const item of items) {
        const current = await fingerprint(item.path)
        if (!item.disabled && current === null && item.action === 'delete') continue
        const id = shortId(['artifact', kind, pathKey(item.path), item.action, fingerprintTag(current)])
        item.id = id
        if (item.disabled) continue
        const artifact = artifacts.get(pathKey(item.path))
        plan.set(id, { kind: kind === 'restore' ? 'restore' : item.directory === true ? 'dir-delete' : 'file-delete', path: item.path, fingerprint: current, treeDigest: item.treeDigest, snapshotFormat: artifact?.snapshotFormat, sourceSession: artifact?.sourceSession ?? sessionId, before: artifact?.before, item })
      }
    }
    await addFileItems(createdItems, 'delete')
    await addFileItems(outsideItems, 'delete')
    await addFileItems(uncertainItems, 'delete')
    await addFileItems(modifiedItems, 'restore')

    // Group descriptions are display text. The Client may substitute its own localization by group id.
    if (createdItems.length > 0) groups.push({ id: 'created', kind: 'delete', title: L('Created files', '新建的文件'), description: L('New files recorded inside your registered DSH workspaces. These are selected for removal; uncheck anything you want to keep.', '在已注册的 DSH 工作区内记录到的新文件。这些项目已预选为移除；请取消勾选您想保留的内容。'), items: createdItems })
    if (outsideItems.length > 0) groups.push({ id: 'outside', kind: 'delete', title: L('Files outside DSH workspaces', 'DSH 工作区之外的文件'), description: L('Recorded paths outside registered DSH workspaces. Nothing here is selected automatically.', '记录显示位于已注册 DSH 工作区之外的路径。这里不会自动选中任何项目。'), items: outsideItems })
    if (uncertainItems.length > 0) groups.push({ id: 'uncertain', kind: 'delete', title: L('Review needed', '需要核对'), description: L('Changed later, ambiguous, or protected items. Review these carefully before selecting them.', '之后又被更改、来源不明确或受保护的项目。请仔细核对后再决定是否选择。'), items: uncertainItems })
    if (modifiedItems.length > 0) groups.push({ id: 'modified', kind: 'restore', title: L('Existing files modified by this conversation', '此对话修改过的原有文件'), description: L('These files existed before the conversation. They stay as they are unless you select a checked restore option. Where available, restore uses the original version captured before the first change.', '这些文件在对话开始前就已存在。除非您勾选恢复选项，否则它们会保持不变。若已保存原始版本，恢复会还原首次修改前捕获的内容。'), items: modifiedItems })

    const childItems = []
    for (const id of childIds) {
      let title = titles.get(id)
      if (!title) {
        try { title = (await ctx.get('sessionQuery')?.readTitle(id))?.title } catch { /* optional */ }
      }
      const origin = originBySession.get(id)?.origin ?? 'child'
      const itemId = shortId(['child', id])
        const item = { id: itemId, action: 'delete', title: title || L('Untitled related session', '未命名的相关会话'), subtitle: `${L(origin === 'subagent' ? 'subagent' : origin, origin === 'subagent' ? '子代理' : origin === 'rewind' ? '回溯副本' : origin === 'side' ? '侧支会话' : '子会话')} · ${id}`, badge: origin === 'subagent' ? L('subagent', '子代理') : L(origin, '子会话'), reason: L('DSH deletes this descendant together with its archived root.', 'DSH 会随已归档的根会话一起删除此派生会话。'), defaultSelected: true, disabled: false }
      childItems.push(item)
      if (!item.disabled) plan.set(itemId, { kind: 'child', sessionId: id, item, origin })
    }
    if (childItems.length > 0) groups.push({ id: 'children', kind: 'delete', title: L('Subagents and child conversations', '子代理与子会话'), description: L('Sessions created from this conversation. Subagent sessions are selected; forks and other descendants are left for you to choose.', '由此对话创建的会话。子代理会话已预选；分叉和其他派生会话由您决定是否勾选。'), items: childItems })

    const taskItems = []
    try {
      const entries = await ctx.get('schedule')?.catalog?.()
      for (const entry of entries ?? []) {
        if (!Array.isArray(entry.involvedSessionIds) || !entry.involvedSessionIds.some(id => relatedSet.has(id))) continue
        const active = entry.executionActive === true
        const itemId = shortId(['task', entry.id, entry.updatedAt ?? '', entry.status ?? '', active ? 'active' : 'idle'])
        const item = { id: itemId, action: 'delete', title: entry.title || entry.id, subtitle: `${entry.status ?? L('task', '任务')} · ${entry.id}`, badge: active ? L('running', '执行中') : L('task', '定时任务'), reason: L('A scheduled task involving this conversation. Deleting it cancels future deliveries and removes its task history.', '涉及此对话的定时任务。删除它会取消后续投递，并移除任务的历史记录。'), defaultSelected: !active, disabled: active }
        taskItems.push(item)
        if (!active) plan.set(itemId, { kind: 'task', taskId: entry.id, item })
      }
    } catch (error) {
      ctx.logger?.warn?.(`archived-session-cleaner: could not inspect scheduled tasks: ${String(error)}`)
    }
    if (taskItems.length > 0) groups.push({ id: 'tasks', kind: 'delete', title: L('Scheduled tasks', '定时任务'), description: L('Tasks involving this conversation. A task that is executing right now cannot be removed.', '涉及此对话的定时任务。正在执行的任务目前无法移除。'), items: taskItems })

    const attachmentItems = []
    let attachmentScanFailed = false
    let attachmentIndexPending = 0
    const targetAttachmentIds = [...attachments.keys()]
    if (targetAttachmentIds.length > 0) {
      for (const other of allSnapshots) {
        const otherId = other.header?.id
        if (otherId === undefined || relatedSet.has(otherId)) continue
        const indexed = await referenceIndex.lookup(other)
        if (indexed === null) { attachmentIndexPending += 1; continue }
        for (const id of targetAttachmentIds) {
          const hex = hexFromAttachmentId(id)
          if (hex !== undefined && indexed.has(hex)) {
            const refs = attachmentRefs.get(id) ?? new Set()
            refs.add(otherId)
            attachmentRefs.set(id, refs)
          }
        }
      }
    }
    for (const attachment of attachments.values()) {
      const refs = [...(attachmentRefs.get(attachment.attachmentId) ?? new Set([sessionId]))]
      const refsOutside = refs.filter(id => !relatedSet.has(id) && !coSelected.has(id))
      const shared = refsOutside.length > 0
      const unavailable = attachmentScanFailed || attachmentIndexPending > 0
      const hex = hexFromAttachmentId(attachment.attachmentId)
      const itemId = shortId(['attachment', attachment.attachmentId])
      const item = {
        id: itemId, action: 'delete', title: attachment.names?.[0] || `${L('Attachment', '附件')} ${attachment.hex.slice(0, 12)}`,
        subtitle: `${attachment.kind === 'image' ? L('Image', '图片') : L('File', '文件')} · ${bytesLabel(attachment.bytes)} · ${attachment.hex.slice(0, 12)}…`,
        badge: shared ? L('shared', '共享') : unavailable ? L('checking', '检查中') : L('attachment', '附件'),
        reason: shared ? L('Also referenced by another surviving conversation, so the shared copy is protected.', '其他仍保留的对话也引用了此附件，因此共享副本受保护。') : unavailable ? L('Attachment sharing verification is still being prepared, so this attachment is kept for now. Reopen the dialog after indexing finishes.', '附件共享检查仍在后台准备，因此暂时保留此附件。待索引完成后再打开对话框即可重新核对。') : L('Stored by DSH for this conversation. It is removed only if no surviving conversation references it.', 'DSH 为此对话保存的附件。只有没有其他保留的对话引用它时才会移除。'),
        defaultSelected: !(shared || unavailable || hex === undefined), disabled: shared || unavailable || hex === undefined,
      }
      attachmentItems.push(item)
      if (!item.disabled) plan.set(itemId, { kind: 'attachment', attachment, refs, item })
    }
    if (attachmentItems.length > 0) groups.push({ id: 'attachments', kind: 'delete', title: L('Attachments', '附件'), description: L('Uploaded or generated attachment data stored by DSH. Exclusively used attachments are selected; shared copies are kept. Original workspace files are handled separately.', 'DSH 保存的上传或生成的附件数据。仅由此会话使用的附件已预选；共享副本会保留。工作区中的原始文件另行处理。'), items: attachmentItems })

    const pluginItems = []
    for (const plugin of pluginCandidates) {
      pluginItems.push({ id: plugin.id, action: 'uninstall', title: plugin.title, subtitle: [plugin.version, plugin.self ? L('This cleaner', '此清理器') : '', plugin.localDir ? slash(plugin.localDir) : ''].filter(Boolean).join(' · '), badge: plugin.self ? L('this cleaner', '此清理器') : L('plugin', '插件'), reason: plugin.self ? L('Not selected automatically. If checked, the cleaner finishes removing itself after DSH restarts.', '不会自动选中。若勾选，此清理器会在 DSH 重启后完成自身的移除。') : L('Not selected automatically. Check only if you also want this plugin uninstalled and its source removed.', '不会自动选中。只有确实要卸载此插件并移除其源码时，才请勾选。'), defaultSelected: false, disabled: false, ...(plugin.self ? { self: true } : {}) })
      plan.set(plugin.id, { kind: 'plugin', plugin, item: pluginItems.at(-1) })
    }
    if (pluginItems.length > 0) groups.push({ id: 'plugins', kind: 'delete', title: L('Plugins created or installed by this conversation', '此对话创建或安装的插件'), description: L('Never selected automatically. Check an individual plugin only if you want it removed too; leaving it unchecked keeps the plugin installed.', '绝不会自动选中。只有确实要一并移除某个插件时才请单独勾选；不勾选会保留该插件。'), items: pluginItems })

    const warnings = []
    if (unreadable > 0) warnings.push({ code: 'INVENTORY_INCOMPLETE' })
    if (attachmentIndexPending > 0) warnings.push({ code: 'ATTACHMENT_INDEX_PENDING' })
    const deleteCount = groups.reduce((sum, group) => sum + group.items.filter(item => item.action === 'delete' && !item.disabled).length, 0)
    const restoreCount = groups.reduce((sum, group) => sum + group.items.filter(item => item.action === 'restore' && !item.disabled).length, 0)
    const view = {
      sessionId, title: titles.get(sessionId) || titles.get(childIds[0]) || '', generatedAt: Date.now(),
      summary: { deleteCount, restoreCount, protectedCount },
      groups,
      warnings,
    }
    return { view, plan, relatedIds, relatedSet, attachmentsRoot: attachmentRoot, pluginCandidates }
  }

  /** Fast catalog for the bulk picker: projection-cache titles only, never log replay or artifact mining. */
  function requireWorkspace(workspaceId) {
    if (typeof workspaceId !== 'string' || workspaceId.length === 0 || workspaceId.length > MAX_ID) {
      throw new InventoryError(400, 'WORKSPACE_REQUIRED', 'A workspace must be chosen before listing or cleaning its archived sessions.')
    }
    const workspace = ctx.workspaceRegistry.list().find(candidate => candidate.id === workspaceId)
    if (workspace === undefined) throw new InventoryError(404, 'WORKSPACE_NOT_FOUND', 'That workspace is no longer registered.')
    return workspace
  }

  async function listArchived(locale = 'en', workspaceId) {
    const L = (en, zh) => locale === 'zh' ? zh : en
    const workspace = requireWorkspace(workspaceId)
    const own = new Set(workspace.sessionIds ?? [])
    const orderedIds = [...ctx.workspaceRegistry.archivedSessionIds].reverse().filter(id => own.has(id))
    const workspacePath = mainWorkspaceDirectory(ctx.workspaceRegistry, workspace)
    const workspaceLabel = workspace.title ?? workspacePath ?? workspace.id
    const workspaceKey = workspace.id
    const cacheRoot = join(home, 'storages', 'session_projcache', 'sessions')
    const sessions = await Promise.all(orderedIds.map(async (sessionId, index) => {
      let title = ''
      let updatedAt
      try {
        const file = join(cacheRoot, `${sessionId}.json`)
        const [text, info] = await Promise.all([readFile(file, 'utf8'), stat(file)])
        const record = JSON.parse(text)
        const value = record?.record?.rows?.title?.val
        title = typeof value === 'string' ? value : typeof value?.title === 'string' ? value.title : ''
        updatedAt = Math.trunc(info.mtimeMs)
      } catch { /* missing derived cache is normal; use fallback label */ }
      let hasTracked = false
      let hasWarnings = false
      try {
        const saved = await ledger.read(sessionId)
        const entries = Object.values(saved.artifacts ?? {})
        hasTracked = entries.some(entry => entry.state === 'created' || entry.state === 'modified' || entry.state === 'unknown')
        hasWarnings = entries.some(entry => entry.contested === true || entry.pending === true || entry.snapshotExpired === true)
        updatedAt = Math.max(updatedAt ?? 0, saved.updatedAt ?? 0)
      } catch { /* a missing private ledger is not a warning */ }
      return { sessionId, title: title || L('Untitled archived session', '未命名的已归档会话'), workspace: workspaceLabel, workspaceId: workspaceKey, updatedAt: updatedAt ?? 0, hasTracked, hasWarnings, order: index }
    }))
    // Filters are backed by the same real plan used for review, not just the
    // plugin's private observation ledger. A small worker pool bounds the
    // incremental log/metadata inspection; failures keep the ledger signal.
    let cursor = 0
    const inspect = async () => {
      for (;;) {
        const index = cursor
        cursor += 1
        if (index >= sessions.length) return
        const session = sessions[index]
        try {
          const built = await build(session.sessionId, locale)
          const items = built.view.groups.flatMap(group => group.items)
          session.removableCount = built.view.summary.deleteCount + built.view.summary.restoreCount
          session.reviewCount = built.view.summary.protectedCount + (built.view.warnings?.length ?? 0)
          session.hasTracked = session.removableCount > 0
          session.hasWarnings = session.reviewCount > 0
          session.summaryState = 'exact'
        } catch {
          session.removableCount = null
          session.reviewCount = null
          session.summaryState = 'ledger'
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, sessions.length) }, () => inspect()))
    return { workspace: { id: workspace.id, title: workspaceLabel, path: workspacePath, directories: workspaceDirectories(ctx.workspaceRegistry, workspace) }, allArchived: ctx.workspaceRegistry.archivedSessionIds.length, sessions: sessions.map(({ order, ...session }) => session), total: sessions.length }
  }

  /**
   * Aggregate view for a deliberate bulk selection. Each item gets a
   * session-qualified display ID; the original opaque ID stays on originalId
   * for the per-session delete request.
   */
  async function buildBulk(sessionIds, locale = 'en', workspaceId) {
    const L = (en, zh) => locale === 'zh' ? zh : en
    const ids = [...new Set((Array.isArray(sessionIds) ? sessionIds : []).filter(id => typeof id === 'string' && id.length > 0 && id.length <= 512))]
    if (ids.length === 0) throw new InventoryError(400, 'INVALID_SELECTION', 'Select at least one archived session.')
    if (ids.length > 500) throw new InventoryError(400, 'TOO_MANY_SESSIONS', 'A bulk operation may include at most 500 sessions.')
    const workspace = requireWorkspace(workspaceId)
    const own = new Set(workspace.sessionIds ?? [])
    const archived = new Set(ctx.workspaceRegistry.archivedSessionIds)
    const skippedSessions = []
    for (const sessionId of ids) if (!own.has(sessionId) || !archived.has(sessionId)) {
      throw new InventoryError(403, 'WORKSPACE_SCOPE', 'One or more selected sessions do not belong to this workspace as an archived session. Reopen the list and choose again.')
    }
    let wanted = new Set(ids)
    let built = []
    // If a session cannot be inspected, it survives. Rebuild successful
    // sessions with only one another in coSelected so a shared attachment is
    // never treated as exclusive while a skipped reference still exists.
    for (let pass = 0; pass < 2; pass += 1) {
      built = []
      for (const sessionId of [...wanted]) {
        try { built.push({ sessionId, ...(await build(sessionId, locale, { coSelected: wanted })) }) }
        catch (error) {
          const code = error instanceof InventoryError ? error.code : 'INVENTORY_FAILED'
          const message = error instanceof Error ? error.message : String(error)
          if (pass === 0) skippedSessions.push({ sessionId, code, message })
        }
      }
      const next = new Set(built.map(item => item.sessionId))
      if (next.size === wanted.size) break
      wanted = next
    }
    const groups = new Map()
    const sessions = []
    const warnings = []
    const merged = new Map()
    for (const sessionId of ids) {
      const record = built.find(item => item.sessionId === sessionId)
      if (record === undefined) continue
      const title = record.view.title || L('Untitled archived session', '未命名的已归档会话')
      sessions.push({ sessionId, title })
      for (const warning of record.view.warnings ?? []) warnings.push({ sessionId, code: warning.code })
      for (const group of record.view.groups) for (const item of group.items) {
        const plan = record.plan.get(item.id)
        let resource
        if (['created', 'outside', 'uncertain', 'modified'].includes(group.id)) {
          resource = `file:${pathKey(plan?.path ?? item.path)}`
        } else if (group.id === 'children') resource = `child:${plan?.sessionId ?? item.id}`
        else if (group.id === 'tasks') resource = `task:${plan?.taskId ?? item.id}`
        else if (group.id === 'attachments') resource = `attachment:${plan?.attachment?.attachmentId ?? item.id}`
        else if (group.id === 'plugins') resource = `plugin:${plan?.plugin?.name ?? item.id}`
        else resource = `other:${sessionId}:${item.id}`
        if (!merged.has(resource)) merged.set(resource, { groupId: group.id, group, candidates: [] })
        merged.get(resource).candidates.push({ sessionId, sessionTitle: record.view.title || '', originalId: item.id, item, plan })
      }
    }
    const pathActions = new Map()
    for (const bucket of merged.values()) for (const candidate of bucket.candidates) {
      if (typeof candidate.item.path !== 'string') continue
      const key = pathKey(candidate.item.path)
      if (!pathActions.has(key)) pathActions.set(key, new Set())
      pathActions.get(key).add(candidate.item.action)
    }
    let protectedCount = 0
    let sharedCount = 0
    const restoreConflictPaths = new Set()
    for (const [resource, bucket] of merged) {
      if (!groups.has(bucket.groupId)) groups.set(bucket.groupId, { ...bucket.group, items: [] })
      const first = bucket.candidates[0]
      let mergedItem
      const owners = bucket.candidates.map(c => ({ sessionId: c.sessionId, originalId: c.originalId }))
      if (bucket.groupId === 'modified' && bucket.candidates.length > 1) {
        for (const candidate of bucket.candidates) if (typeof candidate.item.path === 'string') restoreConflictPaths.add(pathKey(candidate.item.path))
        mergedItem = {
          ...first.item, id: `bulk-${shortId(['bulk', resource])}`, originalId: first.originalId, sessionId: first.sessionId,
          sessionTitle: first.sessionTitle, sessionIds: [...new Set(owners.map(o => o.sessionId))], sessionCount: owners.length, owners: [], shared: true,
          disabled: true, defaultSelected: false, badge: L('restore conflict', '恢复冲突'),
          reason: L('Different selected sessions offer different original versions of this file. Bulk restore is not offered; use single-session review to choose one.', '不同的所选会话保存了该文件的不同原版。批量清理不提供恢复；请在单会话复核中自行选择。'),
          subtitle: `${owners.length} ${L('selected sessions have conflicting originals', '个所选会话保存的原版互相冲突')}`,
        }
        warnings.push({ code: 'RESTORE_CONFLICT', sessionIds: mergedItem.sessionIds })
        protectedCount += 1
      } else {
        // Shared tasks, attachments, children, files and plugins are assigned to
        // every participating target. Whichever target first succeeds removes
        // and counts the resource; a later target sees it already gone. If the
        // first target fails before reaching it, another owner still handles it.
        const ownerSet = owners
        const pathConflict = typeof first.item.path === 'string' && (pathActions.get(pathKey(first.item.path))?.size ?? 0) > 1
        const restoreConflict = bucket.candidates.some(c => typeof c.item.path === 'string' && restoreConflictPaths.has(pathKey(c.item.path)))
        if (pathConflict || restoreConflict) {
          if (typeof first.item.path === 'string') restoreConflictPaths.add(pathKey(first.item.path))
          mergedItem = {
            ...first.item, id: `bulk-${shortId(['bulk', resource])}`, originalId: first.originalId, sessionId: first.sessionId, sessionTitle: first.sessionTitle,
            sessionIds: [...new Set(owners.map(o => o.sessionId))], sessionCount: owners.length, owners: [], shared: bucket.candidates.length > 1,
            disabled: true, defaultSelected: false, badge: L('action conflict', '操作冲突'),
            reason: L('Selected sessions disagree about removing or restoring this path. Neither action is offered in bulk; review the sessions individually.', '所选会话对这个路径的移除或恢复意见不一致。批量清理不会执行任何操作；请分别复核这些会话。'),
            subtitle: `${L('conflicting file actions across selected sessions', '所选会话对该文件的操作互相冲突')}`,
          }
          warnings.push({ code: 'RESTORE_CONFLICT', sessionIds: mergedItem.sessionIds })
          protectedCount += 1
        } else {
          const disabled = bucket.candidates.some(c => c.item.disabled === true)
          const shared = bucket.candidates.length > 1
          if (shared) sharedCount += 1
          mergedItem = {
            ...first.item,
            id: shared ? `bulk-${shortId(['bulk', resource])}` : `${first.sessionId}|${first.originalId}`,
            originalId: first.originalId, sessionId: first.sessionId, sessionTitle: first.sessionTitle,
            sessionIds: [...new Set(owners.map(o => o.sessionId))], sessionCount: owners.length,
            owners: disabled ? [] : ownerSet, shared,
            defaultSelected: !disabled && bucket.candidates.every(c => c.item.defaultSelected === true),
            ...(shared ? { subtitle: `${owners.length} ${L('selected sessions', '个所选会话')} · ${first.item.subtitle}`, reason: `${first.item.reason} ${L('Combined across the selected sessions; removed only once.', '已在所选会话间合并，只会移除一次。')}` } : {}),
          }
        }
      }
      groups.get(bucket.groupId).items.push(mergedItem)
    }
    const orderedGroups = ['created', 'outside', 'uncertain', 'modified', 'children', 'tasks', 'attachments', 'plugins'].map(id => groups.get(id)).filter(Boolean)
    const deleteCount = orderedGroups.reduce((sum, group) => sum + group.items.filter(item => item.action === 'delete' && !item.disabled).length, 0)
    const restoreCount = orderedGroups.reduce((sum, group) => sum + group.items.filter(item => item.action === 'restore' && !item.disabled).length, 0)
    if (wanted.size === 0 && skippedSessions.length > 0) {
      return { sessionId: '__bulk__', bulk: true, workspaceId: workspace.id, workspaceTitle: workspace.title ?? mainWorkspaceDirectory(ctx.workspaceRegistry, workspace) ?? workspace.id, title: L('0 archived sessions', '0 个已归档会话'), generatedAt: Date.now(), sessions: [], skippedSessions, summary: { deleteCount: 0, restoreCount: 0, protectedCount: 0, sessionCount: 0, skippedCount: skippedSessions.length, sharedCount: 0 }, groups: [], warnings }
    }
    return {
      sessionId: '__bulk__', bulk: true, workspaceId: workspace.id, workspaceTitle: workspace.title ?? mainWorkspaceDirectory(ctx.workspaceRegistry, workspace) ?? workspace.id,
      title: L(`${sessions.length} archived sessions`, `${sessions.length} 个已归档会话`), generatedAt: Date.now(),
      sessions, skippedSessions, summary: { deleteCount, restoreCount, protectedCount, sessionCount: sessions.length, skippedCount: skippedSessions.length, sharedCount }, groups: orderedGroups, warnings,
    }
  }

  let tracker
  async function trackerFlush(ids) {
    // The tracker is attached by index.js after construction. Keeping this
    // indirection lets build() await any debounced fingerprint refresh.
    if (tracker !== undefined) await tracker.flushPending(ids)
  }

  return {
    build,
    buildBulk,
    listArchived,
    selfName,
    home,
    attachmentRoot,
    ledger,
    attachTracker(value) { tracker = value },
    referenceIndex,
    startReferenceIndex() { void referenceIndex.start(ctx) },
    close() { referenceIndex.close() },
  }
}

export async function removeFileChecked(entry, snapshotRoot, sessionId, ledger) {
  const current = await fingerprint(entry.path)
  if (current === null) return { removed: true, missing: true }
  if (entry.fingerprint !== null && !sameFingerprint(current, entry.fingerprint)) return { removed: false, code: 'ITEM_CHANGED' }
  if (entry.kind === 'dir-delete' || current.type === 'directory') {
    if (current.type !== 'directory' || typeof entry.treeDigest !== 'string') return { removed: false, code: 'UNSUPPORTED_FILE_TYPE' }
    const checked = await scanWorkspaceTree(entry.path)
    if (checked === null || checked.digest !== entry.treeDigest) return { removed: false, code: 'DIRECTORY_CHANGED' }
    await rm(entry.path, { recursive: true, force: false })
    return { removed: true, directory: true }
  }
  if (current.type !== 'file' && current.type !== 'link') return { removed: false, code: 'UNSUPPORTED_FILE_TYPE' }
  await rm(entry.path, { force: true })
  return { removed: true }
}

export async function restoreOriginal(entry, ledger) {
  const current = await fingerprint(entry.path)
  let original
  try { original = await ledger.readSnapshot(entry.sourceSession, entry.path, entry.snapshotFormat ?? 'plaintext') } catch { return { removed: false, code: 'SNAPSHOT_MISSING' } }
  if (current !== null && current.type !== 'file') return { removed: false, code: 'UNSUPPORTED_FILE_TYPE' }
  const expected = entry.fingerprint === null ? current === null : current !== null && sameFingerprint(current, entry.fingerprint)
  if (!expected) {
    // A checkpoint may have been written just after the atomic replacement
    // but before the journal recorded success. Matching original bytes make
    // that already-completed restore safely idempotent.
    try {
      if (current?.type === 'file' && Buffer.compare(await readFile(entry.path), original) === 0) return { removed: true, alreadyRestored: true }
    } catch { /* report the original mismatch below */ }
    return { removed: false, code: 'ITEM_CHANGED' }
  }
  const before = entry.before
  const options = {}
  if (typeof before?.mode === 'number') options.mode = before.mode & 0o777
  if (typeof before?.mtimeMs === 'number') {
    options.mtimeMs = before.mtimeMs
    if (typeof before.atimeMs === 'number') options.atimeMs = before.atimeMs
  }
  await atomicWriteFile(entry.path, original, options)
  return { removed: true }
}

export async function removeAttachmentChecked(attachment, attachmentRoot) {
  const hex = hexFromAttachmentId(attachment.attachmentId)
  if (hex === undefined) return { removed: false, code: 'INVALID_ATTACHMENT' }
  const removed = []
  const targets = []
  if (attachment.kind === 'image') targets.push(join(attachmentRoot, 'objects', hex.slice(0, 2), hex))
  else {
    targets.push(join(attachmentRoot, 'files', hex.slice(0, 2), hex))
    targets.push(join(attachmentRoot, 'file-objects', hex.slice(0, 2), hex))
  }
  for (const target of targets) {
    if (!isStrictDescendant(attachmentRoot, target)) return { removed: false, code: 'INVALID_ATTACHMENT' }
    try {
      let present = true
      try { await access(target) } catch (error) { if (error?.code === 'ENOENT') present = false; else throw error }
      if (!present) continue
      await rm(target, { recursive: true, force: true })
      removed.push(target)
    } catch (error) {
      return { removed: false, code: 'ATTACHMENT_CLEANUP_FAILED', error }
    }
  }
  return { removed: true, missing: removed.length === 0 }
}
