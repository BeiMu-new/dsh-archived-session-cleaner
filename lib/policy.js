/**
 * Snapshot retention policy. Settings live in the cleaner's private directory,
 * never in the user's Cordis composition. A snapshot is an optional safety net:
 * refusing to capture a sensitive or oversized file never blocks cleanup.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomBytes } from 'node:crypto'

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
  return {
    snapshotsEnabled: typeof source.snapshotsEnabled === 'boolean' ? source.snapshotsEnabled : fallback.snapshotsEnabled,
    maxFileMiB: integer(source.maxFileMiB, fallback.maxFileMiB, 1, 1024),
    maxSessionMiB: integer(source.maxSessionMiB, fallback.maxSessionMiB, 1, 8192),
    expiryDays: integer(source.expiryDays, fallback.expiryDays, 1, 3650),
    secureStorage: typeof source.secureStorage === 'boolean' ? source.secureStorage : fallback.secureStorage,
    excludePatterns: patterns,
  }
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
    this.value = { ...DEFAULT_POLICY, excludePatterns: [...DEFAULT_EXCLUDES] }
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
    return { ...this.value, excludePatterns: [...this.value.excludePatterns] }
  }

  async update(patch) {
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('snapshot settings must be an object')
    const task = this.chain.catch(() => {}).then(async () => {
      const current = await this.get()
      const candidate = sanitizePolicy({ ...current, ...patch }, current)
      if (candidate.maxSessionMiB < candidate.maxFileMiB) candidate.maxSessionMiB = candidate.maxFileMiB
      this.value = candidate
      await mkdir(dirname(this.file), { recursive: true })
      const temp = `${this.file}.${process.pid}.${Date.now()}.tmp`
      await writeFile(temp, JSON.stringify(candidate, null, 2) + '\n', 'utf8')
      await rename(temp, this.file)
      return { ...candidate, excludePatterns: [...candidate.excludePatterns] }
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
      const raw = record?.kind === 'grant' && record.payload !== null && typeof record.payload === 'object' ? record.payload.key : undefined
      const key = typeof raw === 'string' ? Buffer.from(raw, 'base64') : undefined
      if (key?.length !== 32) return undefined
      this.cached = key
      return key
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: snapshot credential unavailable: ${String(error)}`)
      return undefined
    }
  }
}
