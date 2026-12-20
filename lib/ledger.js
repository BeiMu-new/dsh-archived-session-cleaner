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
import { createHash } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, copyFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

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
  constructor(home, logger) {
    this.home = resolve(home)
    this.root = join(this.home, 'archived-session-cleaner')
    this.ledgerDir = join(this.root, 'ledger')
    this.snapshotDir = join(this.root, 'snapshots')
    this.logger = logger
    this.cache = new Map()
    this.queues = new Map()
  }

  fileFor(sessionId) { return join(this.ledgerDir, digest(sessionId) + '.json') }
  snapshotDirFor(sessionId) { return join(this.snapshotDir, digest(sessionId).slice(0, 24)) }
  snapshotFile(sessionId, path) { return join(this.snapshotDirFor(sessionId), digest(pathKey(path)).slice(0, 32) + '.before') }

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
            if (before.type === 'file' && before.size <= MAX_SNAPSHOT_BYTES && (ledger.snapshotBytes ?? 0) + before.size <= MAX_SNAPSHOT_TOTAL) {
              try {
                const target = this.snapshotFile(sessionId, path)
                await mkdir(dirname(target), { recursive: true })
                await copyFile(path, target)
                entry.snapshotBytes = before.size
                ledger.snapshotBytes = (ledger.snapshotBytes ?? 0) + before.size
              } catch (error) {
                this.logger?.warn?.(`archived-session-cleaner: original-version capture skipped for ${path}: ${String(error)}`)
              }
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

  /** Remove every private snapshot and ledger belonging to a deleted Session. */
  async purge(sessionId) {
    await (this.queues.get(sessionId) ?? Promise.resolve()).catch(() => {})
    this.cache.delete(sessionId)
    await Promise.all([
      rm(this.fileFor(sessionId), { force: true }),
      rm(this.snapshotDirFor(sessionId), { recursive: true, force: true }),
    ])
  }

  async purgeAll() { await rm(this.root, { recursive: true, force: true }) }
}
