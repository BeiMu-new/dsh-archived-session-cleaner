/**
 * Private, host-side provenance ledger for conversation artifacts.
 *
 * It records only filesystem observations made while a Session is alive:
 * explicit file-tool intents, and DSH's own per-turn workspace summaries for
 * shell changes inside Git work trees. Snapshots are kept only for files that
 * already existed before the first observed modification. Electron's zstd
 * frame decoder, Node's filesystem and the existing DSH services are the only
 * dependencies; nothing here imports a Harness package.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rm, copyFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DEFAULT_POLICY, isSensitivePath } from './policy.js'

export const MAX_SNAPSHOT_BYTES = 32 * 1024 * 1024
export const MAX_SNAPSHOT_TOTAL = 256 * 1024 * 1024

export function digest(value) {
  return createHash('sha256').update(String(value)).digest('hex')
}

export function shortId(parts) {
  return 'asc-' + digest(parts.join('\u0000')).slice(0, 32)
}

export function normalizePath(value, cwd) {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0')) return undefined
  if (!isAbsolute(value) && cwd === undefined) return undefined
  try { return resolve(isAbsolute(value) ? value : resolve(cwd, value)) } catch { return undefined }
}

export function pathKey(value) {
  const resolved = resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

export function isStrictDescendant(root, child) {
  const rel = relative(resolve(root), resolve(child))
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

export function isSameOrDescendant(root, child) {
  const rel = relative(resolve(root), resolve(child))
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

export async function fingerprint(path, { follow = false } = {}) {
  try {
    const s = follow ? await (await import('node:fs/promises')).stat(path) : await lstat(path)
    return {
      type: s.isSymbolicLink() ? 'link' : s.isDirectory() ? 'directory' : s.isFile() ? 'file' : 'other',
      size: s.size,
      mtimeMs: Math.trunc(s.mtimeMs),
      ctimeMs: Math.trunc(s.ctimeMs),
      mode: s.mode,
    }
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return null
    throw error
  }
}

export function sameFingerprint(left, right) {
  return left !== null && right !== null
    && left.type === right.type && left.size === right.size && left.mtimeMs === right.mtimeMs
    && left.ctimeMs === right.ctimeMs && left.mode === right.mode
}

export function fingerprintTag(fp) {
  return fp === null ? 'absent' : `${fp.type}:${fp.size}:${fp.mtimeMs}:${fp.ctimeMs}`
}

/** Persistent files under DSH_HOME; never mixed into a Workspace. */
export class ArtifactLedger {
  constructor(home, logger, { settings, keyProvider } = {}) {
    this.home = resolve(home)
    this.root = join(this.home, 'archived-session-cleaner')
    this.ledgerDir = join(this.root, 'ledger')
    this.snapshotDir = join(this.root, 'snapshots')
    this.logger = logger
    this.settings = settings
    this.keyProvider = keyProvider
    this.cache = new Map()
    this.queues = new Map()
  }

  fileFor(sessionId) { return join(this.ledgerDir, digest(sessionId) + '.json') }
  snapshotDirFor(sessionId) { return join(this.snapshotDir, digest(sessionId).slice(0, 24)) }
  snapshotFile(sessionId, path) { return join(this.snapshotDirFor(sessionId), digest(pathKey(path)).slice(0, 32) + '.before') }
  encryptedSnapshotFile(sessionId, path) { return this.snapshotFile(sessionId, path) + '.enc' }

  /**
   * Capture a pre-change regular file if policy permits. Oversized, sensitive,
   * disabled, or unavailable-key captures are intentionally silent fallbacks:
   * cleanup must still work, but restore will not be offered for that file.
   */
  async captureSnapshot(sessionId, path, before, ledger) {
    const policy = this.settings === undefined ? DEFAULT_POLICY : await this.settings.get()
    if (!policy.snapshotsEnabled) return { captured: false, reason: 'disabled' }
    if (before?.type !== 'file' || isSensitivePath(path, policy.excludePatterns)) return { captured: false, reason: 'excluded' }
    const maxFile = policy.maxFileMiB * 1024 * 1024
    const maxSession = policy.maxSessionMiB * 1024 * 1024
    if (before.size > maxFile || (ledger.snapshotBytes ?? 0) + before.size > maxSession) return { captured: false, reason: 'size-limit' }
    try {
      if (policy.secureStorage) {
        const key = await this.keyProvider?.ensureKey?.()
        if (!Buffer.isBuffer(key) || key.length !== 32) return { captured: false, reason: 'secure-storage-unavailable' }
        const plaintext = await readFile(path)
        const iv = randomBytes(12)
        const cipher = createCipheriv('aes-256-gcm', key, iv)
        const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
        const target = this.encryptedSnapshotFile(sessionId, path)
        await mkdir(dirname(target), { recursive: true })
        const temp = `${target}.${process.pid}.tmp`
        await writeFile(temp, Buffer.concat([Buffer.from('ASC1'), iv, cipher.getAuthTag(), encrypted]))
        await rename(temp, target)
        ledger.snapshotBytes = (ledger.snapshotBytes ?? 0) + before.size
        return { captured: true, bytes: before.size, format: 'encrypted' }
      }
      const target = this.snapshotFile(sessionId, path)
      await mkdir(dirname(target), { recursive: true })
      await copyFile(path, target)
      ledger.snapshotBytes = (ledger.snapshotBytes ?? 0) + before.size
      return { captured: true, bytes: before.size, format: 'plaintext' }
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: original-version capture skipped for ${path}: ${String(error)}`)
      return { captured: false, reason: 'capture-failed' }
    }
  }

  async readSnapshot(sessionId, path, format = 'plaintext') {
    const encrypted = format === 'encrypted'
    const bytes = await readFile(encrypted ? this.encryptedSnapshotFile(sessionId, path) : this.snapshotFile(sessionId, path))
    if (!encrypted) return bytes
    if (bytes.length < 36 || bytes.subarray(0, 4).toString('ascii') !== 'ASC1') throw new Error('Unsupported encrypted snapshot')
    const key = await this.keyProvider?.ensureKey?.()
    if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('Snapshot key is unavailable')
    const iv = bytes.subarray(4, 16)
    const tag = bytes.subarray(16, 32)
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(bytes.subarray(32)), decipher.final()])
  }

  async read(sessionId) {
    if (this.cache.has(sessionId)) return structuredClone(this.cache.get(sessionId))
    try {
      const value = JSON.parse(await readFile(this.fileFor(sessionId), 'utf8'))
      if (value?.version === 1 && value.sessionId === sessionId && value.artifacts !== null && typeof value.artifacts === 'object') {
        this.cache.set(sessionId, value)
        return structuredClone(value)
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') this.logger?.warn?.(`archived-session-cleaner: could not read artifact ledger for ${sessionId}: ${String(error)}`)
    }
    return { version: 1, sessionId, createdAt: Date.now(), updatedAt: Date.now(), artifacts: {}, snapshotBytes: 0, snapshotSessions: {} }
  }

  /** Serialize all modifications for one Session and atomically replace its ledger. */
  update(sessionId, mutate) {
    const previous = this.queues.get(sessionId) ?? Promise.resolve()
    const task = previous.catch(() => {}).then(async () => {
      const ledger = await this.read(sessionId)
      const result = await mutate(ledger)
      ledger.updatedAt = Date.now()
      this.cache.set(sessionId, structuredClone(ledger))
      await mkdir(this.ledgerDir, { recursive: true })
      const file = this.fileFor(sessionId)
      const temp = `${file}.${process.pid}.${Date.now()}.tmp`
      await writeFile(temp, JSON.stringify(ledger), 'utf8')
      await rename(temp, file)
      return result
    })
    this.queues.set(sessionId, task.catch(() => {}))
    return task
  }

  /** Record a file-tool mutation BEFORE the provider actually changes the file. */
  async recordIntent(sessionId, rawPath, op) {
    const path = normalizePath(rawPath)
    if (path === undefined) return
    try {
      await this.update(sessionId, async (ledger) => {
        const key = pathKey(path)
        const before = await fingerprint(path)
        let entry = ledger.artifacts[key]
        if (entry === undefined) {
          if (before === null) {
            if (op === 'delete') return
            entry = ledger.artifacts[key] = {
              path, state: 'created', existedBefore: false, origin: 'fs-intent',
              firstAt: Date.now(), lastAt: Date.now(), after: null, pending: true,
              confidence: 'tracked', ops: [op],
            }
          } else {
            entry = ledger.artifacts[key] = {
              path, state: 'modified', existedBefore: true, origin: 'fs-intent',
              firstAt: Date.now(), lastAt: Date.now(), before, after: null, pending: true,
              confidence: 'tracked', ops: [op],
            }
            const captured = before.type === 'file'
              ? await this.captureSnapshot(sessionId, path, before, ledger)
              : { captured: false }
            if (captured.captured === true) {
              entry.snapshotBytes = captured.bytes
              entry.snapshotFormat = captured.format
            }
          }
        } else {
          if (entry.pending !== true && entry.after !== null && entry.after !== undefined && before !== null && !sameFingerprint(before, entry.after)) {
            // Someone else changed the file between two observed Session writes.
            entry.contested = true
          }
          entry.lastAt = Date.now()
          entry.pending = true
          entry.ops = [...new Set([...(entry.ops ?? []), op])].slice(-8)
          if (entry.state === 'created' && before === null && op !== 'delete' && entry.after !== null) {
            // The file previously existed in this Session and has since been removed.
            // It is still a Session-created path if the tool recreates it.
            entry.after = null
          }
        }
        entry.lastOp = op
        entry.pending = true
      })
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: could not record file-tool intent for ${path}: ${String(error)}`)
    }
  }

  /** Resolve pending post-mutation fingerprints. Called after completed tools and before preview. */
  async refresh(sessionId) {
    // Ensure earlier updates have landed before reading the in-memory state.
    await (this.queues.get(sessionId) ?? Promise.resolve()).catch(() => {})
    const cached = this.cache.get(sessionId)
    if (cached === undefined || !Object.values(cached.artifacts).some(e => e.pending === true)) return
    try {
      await this.update(sessionId, async (ledger) => {
        for (const [key, entry] of Object.entries(ledger.artifacts)) {
          if (entry.pending !== true) continue
          const after = await fingerprint(entry.path)
          if (entry.state === 'created' && after === null) {
            delete ledger.artifacts[key]
            continue
          }
          if (entry.state === 'modified') {
            if (after === null && entry.lastOp !== 'delete') {
              // Failed write/edit: no effective change.
              if (entry.snapshotBytes !== undefined) {
                ledger.snapshotBytes = Math.max(0, (ledger.snapshotBytes ?? 0) - entry.snapshotBytes)
              }
              await rm(this.snapshotFile(sessionId, entry.path), { force: true }).catch(() => {})
              delete ledger.artifacts[key]
              continue
            }
            if (sameFingerprint(after, entry.before)) {
              if (entry.snapshotBytes !== undefined) ledger.snapshotBytes = Math.max(0, (ledger.snapshotBytes ?? 0) - entry.snapshotBytes)
              await rm(this.snapshotFile(sessionId, entry.path), { force: true }).catch(() => {})
              delete ledger.artifacts[key]
              continue
            }
          }
          entry.after = after
          entry.pending = false
          entry.lastAt = Date.now()
        }
      })
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: could not finalize artifact observations for ${sessionId}: ${String(error)}`)
    }
  }

  /**
   * Fold a native DSH per-turn workspace summary into the ledger. The native
   * recorder knows Git changes made by shells and by file tools alike.
   */
  async recordWorkspaceSummary(sessionId, summary, diffs) {
    if (summary === undefined || !Array.isArray(summary.files)) return
    try {
      await this.update(sessionId, async (ledger) => {
        for (let index = 0; index < summary.files.length; index += 1) {
          const file = summary.files[index]
          const path = normalizePath(file.path, summary.cwd)
          if (path === undefined) continue
          const key = pathKey(path)
          const existing = ledger.artifacts[key]
          const diff = diffs[index]
          const beforeExisted = diff?.kind === 'text' ? diff.before : undefined
          const afterExists = diff?.kind === 'text' ? diff.after : undefined
          const current = await fingerprint(path)
          if (existing !== undefined && existing.state === 'created') {
            // Never downgrade a file first observed as new in this Session.
            existing.lastAt = Date.now()
            existing.after = current
            existing.evidence = [...new Set([...(existing.evidence ?? []), 'workspace-changes'])]
            continue
          }
          let state = existing?.state
          if (state === undefined) state = beforeExisted === false && afterExists === true ? 'created' : beforeExisted === undefined ? 'unknown' : 'modified'
          if (beforeExisted === undefined && afterExists === true && existing === undefined) {
            // Binary/oversized Git changes do not expose a before flag. Treat as uncertain, not auto-deleted.
          }
          ledger.artifacts[key] = {
            ...(existing ?? {}), path, state,
            existedBefore: beforeExisted ?? existing?.existedBefore ?? null,
            origin: existing?.origin ?? 'workspace-changes',
            evidence: [...new Set([...(existing?.evidence ?? []), 'workspace-changes'])],
            firstAt: existing?.firstAt ?? Date.now(), lastAt: Date.now(),
            after: current, pending: false,
            lastOp: afterExists === false ? 'delete' : 'write',
            confidence: 'tracked',
            ...(diff?.kind === 'text' ? {} : { uncertainReason: diff?.kind === 'binary' ? 'binary' : diff?.kind === 'oversized' ? 'oversized' : 'no-before-observation' }),
          }
        }
      })
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: could not fold workspace summary for ${sessionId}: ${String(error)}`)
    }
  }

  /**
   * Fold a before/after workspace metadata observation made around a shell
   * tool into the ledger. Existing files have no captured contents here, so
   * they are reported as modified-but-kept rather than restorable. Directory
   * observations carry a digest of every descendant entry; removal rechecks it.
   */
  async recordShellObservation(sessionId, root, before, after) {
    if (!(before instanceof Map) || !(after instanceof Map)) return
    try {
      await this.update(sessionId, async (ledger) => {
        for (const [relativePath, current] of after) {
          const key = pathKey(resolve(root, relativePath))
          const old = before.get(relativePath)
          const existing = ledger.artifacts[key]
          if (old === undefined) {
            if (existing !== undefined) {
              if (existing.state === 'created' && existing.after != null && !sameFingerprint(existing.after, current)) existing.contested = true
              continue
            }
            ledger.artifacts[key] = {
              path: resolve(root, relativePath), state: 'created', existedBefore: false,
              origin: 'shell-observe', evidence: ['shell-observation'], firstAt: Date.now(), lastAt: Date.now(),
              before: null, after: current, pending: false,
              confidence: current.type === 'directory' ? 'inferred' : 'tracked', ops: ['write'],
              ...(current.treeDigest === undefined ? {} : { treeDigest: current.treeDigest }),
              ...(current.ignoredDescendants === undefined ? {} : { ignoredDescendants: current.ignoredDescendants }),
              ...(current.type === 'directory' ? { directory: true } : {}),
            }
          } else if (existing === undefined) {
            ledger.artifacts[key] = {
              path: resolve(root, relativePath), state: 'modified', existedBefore: true,
              origin: 'shell-observe', evidence: ['shell-observation'], firstAt: Date.now(), lastAt: Date.now(),
              before: old, after: current, pending: false, confidence: 'tracked', ops: ['write'],
            }
          } else if (existing.after == null || !sameFingerprint(existing.after, current)) {
            existing.contested = true
          }
        }
        for (const [relativePath, old] of before) {
          if (after.has(relativePath)) continue
          const key = pathKey(resolve(root, relativePath))
          const existing = ledger.artifacts[key]
          if (existing === undefined && old.type === 'file') {
            ledger.artifacts[key] = {
              path: resolve(root, relativePath), state: 'modified', existedBefore: true,
              origin: 'shell-observe', evidence: ['shell-observation'], firstAt: Date.now(), lastAt: Date.now(),
              before: old, after: null, pending: false, confidence: 'tracked', ops: ['delete'], lastOp: 'delete',
            }
          }
        }
      })
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: could not fold shell observation for ${sessionId}: ${String(error)}`)
    }
  }

  /** Remove every private snapshot and ledger belonging to a deleted Session. */
  async purge(sessionId) {
    await (this.queues.get(sessionId) ?? Promise.resolve()).catch(() => {})
    this.cache.delete(sessionId)
    await Promise.all([
      rm(this.fileFor(sessionId), { force: true }),
      rm(this.snapshotDirFor(sessionId), { recursive: true, force: true }),
    ])
  }

  /**
   * Expire abandoned snapshots. Ledgers stay so the UI keeps explaining what
   * was observed; only captured copies and their accounting are removed.
   */
  async pruneExpired(now = Date.now()) {
    const policy = this.settings === undefined ? DEFAULT_POLICY : await this.settings.get()
    const cutoff = now - policy.expiryDays * 86400000
    let names = []
    try { names = await readdir(this.ledgerDir) } catch { /* no ledgers yet */ }
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      let stored
      try { stored = JSON.parse(await readFile(join(this.ledgerDir, name), 'utf8')) } catch { continue }
      if (typeof stored?.sessionId !== 'string' || !(stored.updatedAt < cutoff)) continue
      const id = stored.sessionId
      const task = (this.queues.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
        const current = await this.read(id)
        if (!(current.updatedAt < cutoff) || (current.snapshotBytes ?? 0) === 0) return
        await rm(this.snapshotDirFor(id), { recursive: true, force: true })
        current.snapshotBytes = 0
        for (const entry of Object.values(current.artifacts)) {
          if (entry.snapshotBytes !== undefined) { entry.snapshotExpired = true; delete entry.snapshotBytes }
        }
        this.cache.set(id, structuredClone(current))
        const file = this.fileFor(id)
        const temp = `${file}.${process.pid}.${Date.now()}.tmp`
        await mkdir(this.ledgerDir, { recursive: true })
        await writeFile(temp, JSON.stringify(current), 'utf8')
        await rename(temp, file)
      })
      this.queues.set(id, task.catch(() => {}))
      await task.catch(error => this.logger?.warn?.(`archived-session-cleaner: snapshot expiry failed for ${id}: ${String(error)}`))
    }
    // Remove orphan snapshot directories left by an interrupted older purge.
    let dirs = []
    try { dirs = await readdir(this.snapshotDir, { withFileTypes: true }) } catch { /* none */ }
    for (const dir of dirs) {
      if (!dir.isDirectory()) continue
      const target = join(this.snapshotDir, dir.name)
      try { const info = await lstat(target); if (info.mtimeMs < cutoff) await rm(target, { recursive: true, force: true }) } catch { /* raced with purge */ }
    }
  }

  async purgeAll() { await rm(this.root, { recursive: true, force: true }) }
}
