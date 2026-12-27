/**
 * Snapshot retention policy. Settings live in the cleaner's private directory,
 * never in the user's Cordis composition. A snapshot is an optional safety net:
 * refusing to capture a sensitive or oversized file never blocks cleanup.
 */
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { atomicWriteJson } from './atomic.js'

export const DEFAULT_EXCLUDES = [
  '.env', '.env.*', '*.pem', '*.key', '*.p12', '*.pfx', '*.kdbx',
  'id_rsa', 'id_rsa.*', 'id_ed25519*', '.ssh', '.aws', '.gnupg', '.kube',
  '.npmrc', '.pypirc', '.netrc', '.git-credentials', 'credentials.json', 'secrets.*',
]

export const DEFAULT_POLICY = Object.freeze({
  snapshotsEnabled: true,
  maxFileMiB: 32,
  maxSessionMiB: 256,
  expiryDays: 30,
  secureStorage: false,
  excludePatterns: DEFAULT_EXCLUDES,
  jobRetentionDays: 7,
  workspaceRetentionDays: {},
})

function integer(value, fallback, min, max) {
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback
}

/** Validate and canonicalize a setting patch; unknown fields are discarded. */
export function sanitizePolicy(value, fallback = DEFAULT_POLICY) {
  const source = value !== null && typeof value === 'object' ? value : {}
  const patterns = Array.isArray(source.excludePatterns)
    ? [...new Set(source.excludePatterns.filter(item => typeof item === 'string').map(item => item.trim()).filter(item => item.length > 0 && item.length <= 120))].slice(0, 100)
    : fallback.excludePatterns
  const retentionSource = source.workspaceRetentionDays !== null && typeof source.workspaceRetentionDays === 'object' && !Array.isArray(source.workspaceRetentionDays)
    ? source.workspaceRetentionDays
    : fallback.workspaceRetentionDays ?? {}
  const workspaceRetentionDays = {}
  for (const [id, days] of Object.entries(retentionSource).slice(0, 200)) {
    if (typeof id === 'string' && id.length > 0 && id.length <= 200 && Number.isInteger(days) && days >= 1 && days <= 3650) workspaceRetentionDays[id] = days
  }
  return {
    snapshotsEnabled: typeof source.snapshotsEnabled === 'boolean' ? source.snapshotsEnabled : fallback.snapshotsEnabled,
    maxFileMiB: integer(source.maxFileMiB, fallback.maxFileMiB, 1, 1024),
    maxSessionMiB: integer(source.maxSessionMiB, fallback.maxSessionMiB, 1, 8192),
    expiryDays: integer(source.expiryDays, fallback.expiryDays, 1, 3650),
    secureStorage: typeof source.secureStorage === 'boolean' ? source.secureStorage : fallback.secureStorage,
    excludePatterns: patterns,
    jobRetentionDays: integer(source.jobRetentionDays, fallback.jobRetentionDays ?? 7, 1, 3650),
    workspaceRetentionDays,
  }
}

/** Effective snapshot retention for a session belonging to a Workspace. */
export function expiryDaysFor(policy, workspaceId) {
  const override = typeof workspaceId === 'string' ? policy.workspaceRetentionDays?.[workspaceId] : undefined
  return Number.isInteger(override) && override >= 1 ? override : policy.expiryDays
}

function patternRegex(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
  return new RegExp(`^${escaped}$`, 'i')
}

/** Basename patterns plus directory-segment patterns (for example `.ssh` or `.env`). */
export function isSensitivePath(path, patterns = DEFAULT_EXCLUDES) {
  const normalized = String(path).replace(/\\/g, '/')
  const parts = normalized.split('/').filter(Boolean)
  const base = parts.at(-1) ?? ''
  return patterns.some(pattern => {
    const regex = patternRegex(pattern)
    return regex.test(base) || (!pattern.includes('/') && parts.some(part => regex.test(part)))
  })
}

/** Small atomic JSON settings store. */
export class SnapshotSettings {
  constructor(file, logger) {
    this.file = file
    this.logger = logger
    this.value = { ...DEFAULT_POLICY, excludePatterns: [...DEFAULT_EXCLUDES], workspaceRetentionDays: {} }
    this.loaded = false
    this.chain = Promise.resolve()
  }

  async load() {
    if (this.loaded) return this.value
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8'))
      this.value = sanitizePolicy(raw, this.value)
    } catch (error) {
      if (error?.code !== 'ENOENT') this.logger?.warn?.(`archived-session-cleaner: snapshot settings could not be read: ${String(error)}`)
    }
    this.loaded = true
    return this.value
  }

  async get() {
    await this.load()
    return { ...this.value, excludePatterns: [...this.value.excludePatterns], workspaceRetentionDays: { ...this.value.workspaceRetentionDays } }
  }

  async update(patch) {
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('snapshot settings must be an object')
    const task = this.chain.catch(() => {}).then(async () => {
      const current = await this.get()
      const candidate = sanitizePolicy({ ...current, ...patch }, current)
      if (candidate.maxSessionMiB < candidate.maxFileMiB) candidate.maxSessionMiB = candidate.maxFileMiB
      this.value = candidate
      await atomicWriteJson(this.file, candidate, { pretty: true })
      return { ...candidate, excludePatterns: [...candidate.excludePatterns], workspaceRetentionDays: { ...candidate.workspaceRetentionDays } }
    })
    this.chain = task.catch(() => {})
    return task
  }
}

/**
 * Optional snapshot-key provider backed by DSH's credentials service. The key
 * is an opaque `grant` payload, never a setting or a file in the workspace.
 */
export class SnapshotKeyProvider {
  constructor(ctx, logger) {
    this.ctx = ctx
    this.logger = logger
    this.key = 'archived-session-cleaner/snapshot-key-v1'
    this.cached = undefined
    this.cachedPrevious = undefined
  }

  async ensureKey() {
    if (this.cached !== undefined) return this.cached
    const service = this.ctx.get('credentials')
    if (service === undefined || typeof service.readRecord !== 'function' || typeof service.modifyRecord !== 'function') return undefined
    try {
      let record = await service.readRecord(this.key)
      if (record?.kind !== 'grant') {
        const generated = randomBytes(32).toString('base64')
        record = await service.modifyRecord(this.key, async current => current ?? { kind: 'grant', payload: { key: generated, purpose: 'archived-session-cleaner snapshots' } })
      }
      const payload = record?.kind === 'grant' && record.payload !== null && typeof record.payload === 'object' ? record.payload : undefined
      const raw = payload?.key
      const key = typeof raw === 'string' ? Buffer.from(raw, 'base64') : undefined
      if (key?.length !== 32) return undefined
      this.cached = key
      const previous = typeof payload?.previous === 'string' ? Buffer.from(payload.previous, 'base64') : undefined
      this.cachedPrevious = previous?.length === 32 ? previous : undefined
      return key
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: snapshot credential unavailable: ${String(error)}`)
      return undefined
    }
  }

  /** Keys that may decrypt a snapshot while a rotation is being resumed. */
  async decryptKeys() {
    const current = await this.ensureKey()
    if (current === undefined) return []
    return this.cachedPrevious === undefined ? [current] : [current, this.cachedPrevious]
  }

  /**
   * Install a new key while retaining the old one in the same credential
   * record until every encrypted snapshot has been re-encrypted.
   */
  async rotateKey() {
    const service = this.ctx.get('credentials')
    if (service === undefined || typeof service.readRecord !== 'function' || typeof service.modifyRecord !== 'function') return undefined
    await this.ensureKey()
    if (this.cached === undefined) return undefined
    // A previous rotation stopped before it could retire the old-key copy.
    // Resume that same pair instead of rotating again and losing its key.
    if (this.cachedPrevious !== undefined) return { previous: this.cachedPrevious, current: this.cached }
    const old = this.cached
    const fresh = randomBytes(32)
    const record = await service.modifyRecord(this.key, async current => {
      if (current?.kind !== 'grant' || typeof current.payload?.key !== 'string') return undefined
      return { ...current, payload: { ...current.payload, key: fresh.toString('base64'), previous: old.toString('base64'), purpose: 'archived-session-cleaner snapshots' } }
    })
    if (record?.kind !== 'grant' || record.payload?.key !== fresh.toString('base64')) return undefined
    this.cachedPrevious = old
    this.cached = fresh
    return { previous: old, current: fresh }
  }

  async finishRotation() {
    const service = this.ctx.get('credentials')
    if (service === undefined || typeof service.modifyRecord !== 'function') return false
    const current = this.cached
    if (current === undefined) return false
    const record = await service.modifyRecord(this.key, async existing => {
      if (existing?.kind !== 'grant' || existing.payload?.key !== current.toString('base64')) return undefined
      const payload = { ...existing.payload, purpose: 'archived-session-cleaner snapshots' }
      delete payload.previous
      return { ...existing, payload }
    })
    if (record?.kind !== 'grant' || record.payload?.key !== current.toString('base64') || record.payload.previous !== undefined) return false
    this.cachedPrevious = undefined
    return true
  }
}
