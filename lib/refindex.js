/**
 * Background attachment-reference index.
 *
 * Sharing checks used to decompress every other Session on each preview (and
 * again on confirmation). Real DSH corpora can contain hundreds of megabytes
 * of compressed logs, so request latency must never depend on that scan.
 * This index grows in the background, is reused while a log's size/mtime are
 * unchanged, and yields between frames/logs. A preview that asks before a log
 * is indexed treats its attachments as unverified (kept), never as exclusive.
 */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { collectAttachmentDigests } from './mine.js'

export class AttachmentReferenceIndex {
  constructor(file, logger) {
    this.file = file
    this.logger = logger
    this.entries = {}
    this.loaded = false
    this.closed = false
    this.loading = undefined
    this.persistChain = Promise.resolve()
    this.scheduled = new Set()
    this.background = undefined
  }

  async load() {
    if (this.loaded) return
    if (this.loading !== undefined) return this.loading
    this.loading = (async () => {
      try {
        const value = JSON.parse(await readFile(this.file, 'utf8'))
        if (value?.version === 1 && value.entries !== null && typeof value.entries === 'object') this.entries = value.entries
      } catch (error) {
        if (error?.code !== 'ENOENT') this.logger?.warn?.(`archived-session-cleaner: attachment reference cache unavailable: ${String(error)}`)
      }
      this.loaded = true
    })()
    try { await this.loading } finally { this.loading = undefined }
  }

  persist() {
    const snapshot = JSON.stringify({ version: 1, updatedAt: Date.now(), entries: this.entries })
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

  async lookup(snapshot) {
    await this.load()
    const id = snapshot?.header?.id
    const disk = await this.diskIdentity(snapshot)
    if (typeof id !== 'string' || disk === undefined) return null
    const entry = this.entries[id]
    if (entry !== undefined && entry.path === disk.path && entry.size === disk.size && entry.mtimeMs === disk.mtimeMs && Array.isArray(entry.ids)) {
      return new Set(entry.ids)
    }
    // Never block a request on a missing/stale entry. Start one low-priority
    // background refresh; this result remains unverified until it lands.
    this.schedule(id, disk)
    return null
  }

  schedule(id, disk) {
    if (this.closed || this.scheduled.has(id)) return
    this.scheduled.add(id)
    this.background = (this.background ?? Promise.resolve()).catch(() => {}).then(async () => {
      try {
        if (this.closed) return
        const ids = await collectAttachmentDigests(disk.path)
        if (this.closed) return
        this.entries[id] = { ...disk, ids }
        await this.persist()
      } catch (error) {
        this.logger?.warn?.(`archived-session-cleaner: attachment reference indexing skipped ${id}: ${String(error)}`)
      } finally { this.scheduled.delete(id) }
    })
  }

  /** Warm all current logs once after plugin activation, small logs first. Never awaited by a route. */
  start(ctx) {
    if (this.closed) return
    this.background = (async () => {
      await this.load()
      const snapshots = await ctx.sessionPersistence.list()
      const present = new Set(snapshots.map(snapshot => snapshot?.header?.id).filter(id => typeof id === 'string'))
      for (const id of Object.keys(this.entries)) if (!present.has(id)) delete this.entries[id]
      const candidates = []
      for (const snapshot of snapshots) {
        const id = snapshot?.header?.id
        const disk = await this.diskIdentity(snapshot)
        if (typeof id !== 'string' || disk === undefined) continue
        const entry = this.entries[id]
        if (entry?.path === disk.path && entry.size === disk.size && entry.mtimeMs === disk.mtimeMs && Array.isArray(entry.ids)) continue
        candidates.push({ id, disk })
      }
      candidates.sort((a, b) => a.disk.size - b.disk.size)
      let dirty = 0
      for (const item of candidates) {
        if (this.closed) break
        try {
          const ids = await collectAttachmentDigests(item.disk.path)
          if (this.closed) break
          this.entries[item.id] = { ...item.disk, ids }
          // Entries for deleted logs were pruned above; persist additions in
          // small batches so a long warm-up still becomes reusable promptly.
          dirty += 1
          if (dirty >= 8) { await this.persist(); dirty = 0 }
          await new Promise(resolve => setImmediate(resolve))
        } catch (error) {
          this.logger?.warn?.(`archived-session-cleaner: attachment reference indexing skipped ${item.id}: ${String(error)}`)
        }
      }
      if (dirty > 0) await this.persist()
      else if (candidates.length === 0) await this.persist()
    })().catch(error => this.logger?.warn?.(`archived-session-cleaner: attachment reference prewarm stopped: ${String(error)}`))
  }

  async whenIdle() { await this.load(); if (this.background !== undefined) await this.background; await this.persistChain }
  close() { this.closed = true }
}
