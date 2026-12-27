/**
 * Resumable, append-only attachment-reference index.
 *
 * A v2 entry stores the exact compressed-frame boundary already consumed.
 * Appending to an active DSH log therefore costs only the new tail. A partial
 * trailing frame is never trusted: lookup keeps attachments protected until a
 * complete scan reaches EOF. Work runs cooperatively on the Host loop, yields
 * every 24 frames, and can be paused at a frame boundary.
 */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { scanAttachmentFrames } from './mine.js'

export class AttachmentReferenceIndex {
  constructor(file, logger) {
    this.file = file
    this.logger = logger
    this.entries = {}
    this.loaded = false
    this.loading = undefined
    this.closed = false
    this.closedHard = false
    this.paused = false
    this.persistChain = Promise.resolve()
    this.queue = new Map()
    this.pumpPromise = undefined
    this.status = { state: 'idle', total: 0, completed: 0, incomplete: 0, paused: 0, processedBytes: 0, totalBytes: 0, current: null, updatedAt: Date.now() }
  }

  async load() {
    if (this.loaded) return
    if (this.loading !== undefined) return this.loading
    this.loading = (async () => {
      try {
        const value = JSON.parse(await readFile(this.file, 'utf8'))
        if ((value?.version === 1 || value?.version === 2) && value.entries !== null && typeof value.entries === 'object') this.entries = value.entries
      } catch (error) {
        if (error?.code !== 'ENOENT') this.logger?.warn?.(`archived-session-cleaner: attachment reference cache unavailable: ${String(error)}`)
      }
      this.loaded = true
    })()
    try { await this.loading } finally { this.loading = undefined }
  }

  persist() {
    const snapshot = JSON.stringify({ version: 2, updatedAt: Date.now(), entries: this.entries })
    this.persistChain = this.persistChain.catch(() => {}).then(async () => {
      if (this.closed && this.closedHard === true) return
      try {
        await mkdir(dirname(this.file), { recursive: true })
        const temp = `${this.file}.${process.pid}.${Date.now()}.tmp`
        await writeFile(temp, snapshot, 'utf8')
        await rename(temp, this.file)
      } catch (error) {
        this.logger?.warn?.(`archived-session-cleaner: could not persist attachment reference cache: ${String(error)}`)
      }
    })
    return this.persistChain
  }

  async diskIdentity(snapshot) {
    const location = snapshot?.location
    if (location?.kind !== 'jsonl' || typeof location.path !== 'string') return undefined
    try {
      const info = await stat(location.path)
      return { path: location.path, size: info.size, mtimeMs: Math.trunc(info.mtimeMs) }
    } catch { return undefined }
  }

  isCurrent(entry, disk) {
    return entry?.version === 2 && entry.path === disk.path && entry.complete === true
      && entry.offset === disk.size && entry.size === disk.size && Array.isArray(entry.ids)
  }

  async lookup(snapshot) {
    await this.load()
    const id = snapshot?.header?.id
    const disk = await this.diskIdentity(snapshot)
    if (typeof id !== 'string' || disk === undefined) return null
    const entry = this.entries[id]
    if (this.isCurrent(entry, disk)) return new Set(entry.ids)
    this.request(id, disk)
    return null
  }

  request(id, disk) {
    if (this.closed) return
    this.queue.set(id, disk)
    this.status.total = Math.max(this.status.total, this.status.completed + this.queue.size + this.status.incomplete)
    this.kick()
  }

  /** Enqueue a low-priority check for every current persisted log. */
  async start(ctx) {
    if (this.closed) return
    try {
      await this.load()
      const snapshots = await ctx.sessionPersistence.list()
      const present = new Set(snapshots.map(snapshot => snapshot?.header?.id).filter(id => typeof id === 'string'))
      let pruned = false
      for (const id of Object.keys(this.entries)) if (!present.has(id)) { delete this.entries[id]; pruned = true }
      const candidates = []
      for (const snapshot of snapshots) {
        const id = snapshot?.header?.id
        const disk = await this.diskIdentity(snapshot)
        if (typeof id !== 'string' || disk === undefined || this.isCurrent(this.entries[id], disk)) continue
        candidates.push({ id, disk })
      }
      candidates.sort((a, b) => a.disk.size - b.disk.size)
      this.status = { state: candidates.length === 0 ? 'idle' : 'scanning', total: candidates.length, completed: 0, incomplete: 0, paused: 0, processedBytes: 0, totalBytes: candidates.reduce((sum, item) => sum + item.disk.size, 0), current: null, updatedAt: Date.now() }
      for (const { id, disk } of candidates) if (!this.queue.has(id)) this.queue.set(id, disk)
      if (pruned) await this.persist()
      this.kick()
    } catch (error) { this.logger?.warn?.(`archived-session-cleaner: attachment reference prewarm stopped: ${String(error)}`) }
  }

  kick() {
    if (this.closed || this.paused || this.deferred || this.pumpPromise !== undefined || this.queue.size === 0) return
    this.pumpPromise = this.pump().catch(error => {
      this.logger?.warn?.(`archived-session-cleaner: attachment reference worker stopped: ${String(error)}`)
    }).finally(() => { this.pumpPromise = undefined })
  }

  async pump() {
    while (!this.closed && !this.paused && !this.deferred && this.queue.size > 0) {
      const [id, queuedDisk] = this.queue.entries().next().value
      this.queue.delete(id)
      await this.processOne(id, queuedDisk)
      if (this.paused || this.deferred) break
    }
    this.status.current = null
    this.status.state = this.closed ? 'closed' : this.paused ? 'paused' : this.deferred ? 'deferred' : this.queue.size > 0 ? 'scanning' : 'idle'
    this.status.updatedAt = Date.now()
    await this.persist()
  }

  async processOne(id, queuedDisk) {
    this.status.state = 'scanning'
    this.status.current = id
    this.status.updatedAt = Date.now()
    try {
      const disk = await this.diskIdentity({ location: { kind: 'jsonl', path: queuedDisk.path } }) ?? queuedDisk
      let entry = this.entries[id]
      const resumable = entry?.version === 2 && entry.path === disk.path && entry.offset <= disk.size
        && (disk.size < entry.size || disk.size > entry.offset || entry.complete !== true)
      if (!resumable) entry = { version: 2, path: disk.path, size: 0, mtimeMs: 0, offset: 0, complete: false, ids: [], carry: '', mode: 'zstd' }
      const start = entry.offset
      const result = await scanAttachmentFrames(disk.path, { startOffset: start, carry: entry.carry ?? '', shouldPause: () => this.closed || this.paused || this.deferred })
      if (result.mode === 'reset' || result.offset < start) {
        // The file shrank or was replaced between observation and open.
        this.status.incomplete += 1
        this.queue.set(id, disk)
        return
      }
      const ids = [...new Set([...(entry.ids ?? []), ...result.ids])]
      this.entries[id] = {
        version: 2, path: disk.path, size: result.paused ? disk.size : Math.max(disk.size, result.offset), mtimeMs: disk.mtimeMs,
        offset: result.offset, complete: result.complete, ids, carry: result.carry ?? '', mode: result.mode,
      }
      this.status.processedBytes += result.bytesRead
      if (result.paused) {
        this.queue.set(id, disk)
        this.status.current = null
        this.status.updatedAt = Date.now()
        await this.persist()
        return
      }
      if (result.complete) {
        this.status.completed += 1
        this.status.incomplete = Math.max(0, this.status.incomplete - 1)
      } else {
        // A live writer is mid-frame. Keep verified prefix ids, but the entry
        // is not trustworthy for exclusivity. A later lookup/warmup retries.
        this.status.incomplete += 1
      }
      this.status.updatedAt = Date.now()
      if (this.status.completed % 8 === 0 || result.complete || result.offset > start) await this.persist()
    } catch (error) {
      this.logger?.warn?.(`archived-session-cleaner: attachment reference indexing skipped ${id}: ${String(error)}`)
      this.status.incomplete += 1
    }
  }

  pause() {
    if (this.closed) return this.snapshotStatus()
    this.paused = true
    this.status.state = 'paused'
    this.status.updatedAt = Date.now()
    return this.snapshotStatus()
  }

  resume() {
    if (this.closed) return this.snapshotStatus()
    this.paused = false
    this.status.state = this.deferred ? 'deferred' : this.queue.size > 0 ? 'scanning' : 'idle'
    this.status.updatedAt = Date.now()
    this.kick()
    return this.snapshotStatus()
  }

  /** Automatic cooperation: defer while destructive work or active turns need the Host. Manual pause stays independent. */
  setDeferred(value) {
    const next = value === true
    if (this.deferred === next || this.closed) return this.snapshotStatus()
    this.deferred = next
    if (next) this.status.state = this.paused ? 'paused' : 'deferred'
    else if (!this.paused) this.status.state = this.queue.size > 0 || this.pumpPromise !== undefined ? 'scanning' : 'idle'
    this.status.updatedAt = Date.now()
    this.kick()
    return this.snapshotStatus()
  }

  snapshotStatus() {
    return { ...this.status, paused: this.paused, deferred: this.deferred === true, completed: this.status.completed, pending: this.queue.size }
  }

  async whenIdle() {
    await this.load()
    while (this.pumpPromise !== undefined || (this.queue.size > 0 && !this.paused && !this.deferred && !this.closed)) {
      this.kick()
      if (this.pumpPromise !== undefined) await this.pumpPromise
      else break
    }
    await this.persistChain
  }

  close() {
    this.closed = true
    this.queue.clear()
    this.pumpPromise = undefined
  }
}
