/**
 * Durable, sequential cleanup jobs. The manifest records queue and per-target
 * outcomes; operation checkpoints inside the cleaner record finer progress.
 * Closing the dialog or restarting DSH never loses the queue.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteJson } from './atomic.js'

const TERMINAL = new Set(['completed', 'completed_with_warnings', 'failed', 'cancelled'])
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function clone(value) { return structuredClone(value) }

function publicResult(result) {
  if (result === null || typeof result !== 'object') return null
  return {
    alreadyDeleted: result.alreadyDeleted === true,
    removed: result.removed ?? {},
    skipped: Array.isArray(result.skipped) ? result.skipped.slice(0, 200) : [],
    warnings: Array.isArray(result.warnings) ? result.warnings.slice(0, 50) : [],
    pendingRestart: result.pendingRestart === true,
    reconciliation: result.reconciliation ?? null,
  }
}

export class DurableBulkJobs {
  constructor(root, runTarget, logger, options = {}) {
    this.dir = join(root, 'jobs')
    this.root = root
    this.runTarget = runTarget
    this.logger = logger
    if (typeof options === 'function') options = { now: options }
    this.now = typeof options.now === 'function' ? options.now : () => Date.now()
    this.retentionDays = Number.isInteger(options.retentionDays) ? options.retentionDays : 7
    this.onIdle = typeof options.onIdle === 'function' ? options.onIdle : undefined
    this.jobs = new Map()
    this.queues = new Map()
    this.started = false
    this.pumping = false
    this.closed = false
    this.sealed = false
  }

  async init() {
    if (this.started) return
    this.started = true
    await mkdir(this.dir, { recursive: true })
    let names = []
    try { names = await readdir(this.dir) } catch { names = [] }
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      try {
        const job = JSON.parse(await readFile(join(this.dir, name), 'utf8'))
        if (job?.version !== 1 || !JOB_ID.test(job.id) || job.id + '.json' !== name || !Array.isArray(job.targets)) continue
        if (TERMINAL.has(job.status) && job.updatedAt < this.now() - this.retentionDays * 86400000) {
          await rm(join(this.dir, name), { force: true })
          this.jobs.delete(job.id)
          continue
        }
        // Interrupted work resumes from the durable target and operation journal.
        if (job.status === 'running') job.status = 'queued'
        for (const target of job.targets) if (target.status === 'processing') target.status = 'queued'
        this.jobs.set(job.id, job)
      } catch (error) { this.logger?.warn?.(`archived-session-cleaner: unreadable job manifest ${name}: ${String(error)}`) }
    }
    this.kick()
  }

  view(job) {
    const result = clone(job)
    result.targets = result.targets.map(target => ({
      sessionId: target.sessionId, title: target.title, status: target.status,
      selectedCount: target.selectedCount ?? (target.selectedIds?.length ?? 0),
      attempts: target.attempts ?? 0,
      startedAt: target.startedAt ?? null, finishedAt: target.finishedAt ?? null,
      result: publicResult(target.result), error: target.error ?? null,
    }))
    delete result.selectedIds
    return result
  }

  async create({ workspaceId, workspaceTitle, title, targets, locale }) {
    await this.init()
    if (this.sealed) {
      const error = new Error('The cleaner is waiting to remove itself after outstanding work finishes.')
      error.code = 'SELF_REMOVAL_PENDING'
      throw error
    }
    const id = randomUUID()
    const stamp = this.now()
    const job = {
      version: 1, id, workspaceId, workspaceTitle: workspaceTitle ?? '', title: title ?? '', locale: locale === 'zh' ? 'zh' : 'en',
      createdAt: stamp, updatedAt: stamp, status: 'queued', cancelRequested: false,
      targets: targets.map(target => ({
        sessionId: target.sessionId, title: target.title ?? '', selectedIds: [...new Set(target.selectedIds ?? [])],
        selectedCount: [...new Set(target.selectedIds ?? [])].length, status: 'queued', attempts: 0,
      })),
      summary: { total: targets.length, completed: 0, failed: 0, cancelled: 0 },
      error: null,
    }
    // Persist before publishing into the live map. A pump already processing
    // an earlier job can otherwise start this one and write "running" before
    // this initial "queued" write lands, leaving a stale manifest on disk.
    await mkdir(this.dir, { recursive: true })
    await atomicWriteJson(join(this.dir, `${id}.json`), job)
    this.jobs.set(id, job)
    this.kick()
    return this.view(job)
  }

  get(id) {
    if (typeof id !== 'string' || !JOB_ID.test(id)) return undefined
    const job = this.jobs.get(id)
    return job === undefined ? undefined : this.view(job)
  }

  list() {
    return [...this.jobs.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 100).map(job => this.view(job))
  }

  setRetentionDays(days) {
    this.retentionDays = Number.isInteger(days) && days >= 1 && days <= 3650 ? days : 7
  }

  /** Apply the currently configured history window to already loaded terminal jobs. */
  async pruneHistory() {
    const cutoff = this.now() - this.retentionDays * 86400000
    for (const job of [...this.jobs.values()]) {
      if (!TERMINAL.has(job.status) || !(job.updatedAt < cutoff)) continue
      await (this.queues.get(job.id) ?? Promise.resolve()).catch(() => {})
      this.jobs.delete(job.id)
      this.queues.delete(job.id)
      await rm(join(this.dir, `${job.id}.json`), { force: true }).catch(() => {})
    }
  }

  update(id, mutate) {
    const previous = this.queues.get(id) ?? Promise.resolve()
    const task = previous.catch(() => {}).then(async () => {
      const job = this.jobs.get(id)
      if (job === undefined) return
      await mutate(job)
      job.updatedAt = this.now()
      await this.save(id)
    })
    this.queues.set(id, task.catch(() => {}))
    return task
  }

  async save(id) {
    const job = this.jobs.get(id)
    if (job === undefined) return
    await atomicWriteJson(join(this.dir, `${id}.json`), job)
  }

  async summary(job) {
    const counts = { completed: 0, failed: 0, cancelled: 0, alreadyDeleted: 0, sessionsWithWarnings: 0, pendingRestart: 0 }
    for (const target of job.targets) {
      if (target.status === 'completed') {
        counts.completed += 1
        if (target.result?.alreadyDeleted) counts.alreadyDeleted += 1
        if ((target.result?.skipped?.length ?? 0) > 0 || (target.result?.warnings?.length ?? 0) > 0) counts.sessionsWithWarnings += 1
        if (target.result?.pendingRestart) counts.pendingRestart += 1
      } else if (target.status === 'failed') counts.failed += 1
      else if (target.status === 'cancelled') counts.cancelled += 1
    }
    return { total: job.targets.length, ...counts }
  }

  /** Requeue failed targets, preserving all completed results and selections. */
  async retry(id, targetIds) {
    await this.init()
    const job = this.jobs.get(id)
    if (job === undefined) return undefined
    const filter = Array.isArray(targetIds) ? new Set(targetIds) : undefined
    let changed = false
    await this.update(id, current => {
      if (!TERMINAL.has(current.status)) return
      for (const target of current.targets) {
        if (target.status !== 'failed' || (filter !== undefined && !filter.has(target.sessionId))) continue
        target.status = 'queued'
        target.error = null
        target.result = undefined
        target.finishedAt = undefined
        changed = true
      }
      if (changed) { current.status = 'queued'; current.cancelRequested = false; current.error = null }
    })
    if (changed) this.kick()
    return this.view(job)
  }

  /** Cancel every target that has not started; a processing target finishes its current operation. */
  async cancel(id) {
    await this.init()
    const job = this.jobs.get(id)
    if (job === undefined) return undefined
    await this.update(id, current => {
      if (TERMINAL.has(current.status)) return
      current.cancelRequested = true
      for (const target of current.targets) {
        if (target.status === 'queued') {
          target.status = 'cancelled'
          target.finishedAt = this.now()
        }
      }
    })
    const updated = this.jobs.get(id)
    if (updated !== undefined && updated.status === 'queued' && updated.targets.every(t => t.status === 'cancelled')) {
      await this.update(id, current => {
        current.status = 'cancelled'
        current.summary = { total: current.targets.length, completed: 0, failed: 0, cancelled: current.targets.length }
      })
    }
    return this.view(this.jobs.get(id))
  }

  /** True only when no job is running and no target awaits or holds a destructive step. */
  hasOutstandingWork() {
    return this.pumping || [...this.jobs.values()].some(job => !TERMINAL.has(job.status)
      || job.targets.some(target => target.status === 'processing' || target.status === 'queued'))
  }

  outstandingCount() {
    return [...this.jobs.values()].filter(job => !TERMINAL.has(job.status)
      || job.targets.some(target => target.status === 'processing' || target.status === 'queued')).length
  }

  sealForSelfRemoval() {
    if (this.hasOutstandingWork()) return false
    this.sealed = true
    return true
  }

  unseal() { this.sealed = false }

  kick() {
    if (this.closed || this.pumping) return
    this.pumping = true
    setImmediate(() => {
      void this.pump().catch(error => this.logger?.error?.(`archived-session-cleaner: job worker stopped: ${String(error)}`)).finally(() => {
        this.pumping = false
        if (!this.closed && [...this.jobs.values()].some(job => !TERMINAL.has(job.status))) this.kick()
        else if (!this.closed) {
          try { void Promise.resolve(this.onIdle?.()).catch(() => {}) } catch { /* advisory wake-up */ }
        }
      })
    })
  }

  async pump() {
    for (;;) {
      if (this.closed) return
      const next = [...this.jobs.values()].filter(job => !TERMINAL.has(job.status)).sort((a, b) => a.createdAt - b.createdAt)[0]
      if (next === undefined) return
      await this.runJob(next.id)
    }
  }

  async runJob(id) {
    const opening = this.jobs.get(id)
    if (opening === undefined || opening.cancelRequested && opening.targets.every(t => t.status === 'cancelled')) {
      if (opening !== undefined) await this.update(id, job => { job.status = 'cancelled'; job.summary = { total: job.targets.length, completed: 0, failed: 0, cancelled: job.targets.length } })
      return
    }
    await this.update(id, job => { job.status = 'running'; job.error = null })
    const job = this.jobs.get(id)
    if (job === undefined) return
    const alreadyDeleted = new Set(job.targets.filter(target => target.status === 'completed').map(target => target.sessionId))
    for (const target of job.targets) {
      if (this.closed) return
      if (target.status !== 'queued') continue
      const currentJob = this.jobs.get(id)
      if (currentJob.cancelRequested) {
        await this.update(id, current => {
          const item = current.targets.find(candidate => candidate.sessionId === target.sessionId)
          if (item?.status === 'queued') { item.status = 'cancelled'; item.finishedAt = this.now() }
        })
        continue
      }
      const stamp = this.now()
      await this.update(id, current => {
        const item = current.targets.find(candidate => candidate.sessionId === target.sessionId)
        if (item !== undefined) {
          item.status = 'processing'; item.error = null; delete item.result; item.startedAt = stamp; item.finishedAt = undefined
          item.attempts = (item.attempts ?? 0) + 1
        }
      })
      try {
        const result = await this.runTarget(target.sessionId, target.selectedIds ?? [], job.workspaceId, alreadyDeleted, { operationKey: `${id}:${target.sessionId}` })
        alreadyDeleted.add(target.sessionId)
        await this.update(id, current => {
          const item = current.targets.find(candidate => candidate.sessionId === target.sessionId)
          if (item !== undefined) { item.status = 'completed'; item.result = publicResult(result); item.finishedAt = this.now(); delete item.error }
        })
      } catch (error) {
        const code = typeof error?.code === 'string' ? error.code : 'INTERNAL_ERROR'
        const message = error instanceof Error ? error.message : String(error)
        await this.update(id, current => {
          const item = current.targets.find(candidate => candidate.sessionId === target.sessionId)
          if (item !== undefined) { item.status = 'failed'; item.error = { code, message }; item.finishedAt = this.now(); delete item.result }
        })
        if (code === 'INTERNAL_ERROR') this.logger?.error?.(`archived-session-cleaner: job ${id} failed for ${target.sessionId}: ${String(error?.stack ?? error)}`)
      }
    }
    const finished = this.jobs.get(id)
    if (finished === undefined) return
    const result = await this.summary(finished)
    await this.update(id, current => {
      current.summary = result
      if (result.failed > 0) current.status = 'failed'
      else if (result.cancelled > 0) current.status = 'cancelled'
      else current.status = result.sessionsWithWarnings > 0 ? 'completed_with_warnings' : 'completed'
    })
  }

  /** Wait for the current queue (tests and orderly self-removal). */
  async whenIdle() {
    await this.init()
    while (this.hasOutstandingWork()) {
      // Also covers a manifest inserted between a finishing pump's final scan
      // and its finally block clearing the pumping flag.
      this.kick()
      await new Promise(resolve => setTimeout(resolve, 5))
    }
  }

  close() { this.closed = true }
}
