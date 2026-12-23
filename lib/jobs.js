/**
 * Durable, sequential bulk-deletion jobs. The HTTP request that creates a job
 * only persists its immutable targets and returns; progress is read from the
 * manifest, so closing the dialog or restarting DSH never loses a queue.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const TERMINAL = new Set(['completed', 'completed_with_warnings', 'failed'])
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function clone(value) { return structuredClone(value) }

async function atomicReplace(temp, target) {
  for (let attempt = 0; ; attempt += 1) {
    try { return await rename(temp, target) }
    catch (error) {
      // Windows can briefly refuse a replace while an indexer opens the new
      // manifest. Retrying the same atomic rename never exposes a partial file.
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error?.code) || attempt >= 6) throw error
      await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)))
    }
  }
}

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
  constructor(root, runTarget, logger, now = () => Date.now()) {
    this.dir = join(root, 'jobs')
    this.root = root
    this.runTarget = runTarget
    this.logger = logger
    this.now = now
    this.jobs = new Map()
    this.queues = new Map()
    this.started = false
    this.pumping = false
    this.closed = false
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
        if (TERMINAL.has(job.status) && job.updatedAt < this.now() - 7 * 86400000) {
          await rm(join(this.dir, name), { force: true })
          continue
        }
        // An interrupted target is retried. Session retirement is idempotent;
        // each individual artifact operation revalidates its own fingerprint.
        if (job.status === 'running') job.status = 'queued'
        for (const target of job.targets) if (target.status === 'processing') target.status = 'queued'
        this.jobs.set(job.id, job)
      } catch (error) { this.logger?.warn?.(`archived-session-cleaner: unreadable job manifest ${name}: ${String(error)}`) }
    }
    this.kick()
  }

  view(job) {
    const result = clone(job)
    result.targets = result.targets.map(target => {
      const copy = {
        sessionId: target.sessionId, title: target.title, status: target.status,
        selectedCount: target.selectedCount ?? (target.selectedIds?.length ?? 0),
        result: publicResult(target.result), error: target.error ?? null,
      }
      return copy
    })
    delete result.selectedIds
    return result
  }

  async create({ workspaceId, workspaceTitle, title, targets, locale }) {
    await this.init()
    const id = randomUUID()
    const stamp = this.now()
    const job = {
      version: 1, id, workspaceId, workspaceTitle: workspaceTitle ?? '', title: title ?? '', locale: locale === 'zh' ? 'zh' : 'en',
      createdAt: stamp, updatedAt: stamp, status: 'queued',
      targets: targets.map(target => ({
        sessionId: target.sessionId, title: target.title ?? '', selectedIds: [...new Set(target.selectedIds ?? [])],
        selectedCount: [...new Set(target.selectedIds ?? [])].length, status: 'queued',
      })),
      summary: { total: targets.length, completed: 0, failed: 0 },
      error: null,
    }
    this.jobs.set(id, job)
    await this.save(id)
    this.kick()
    return this.view(job)
  }

  get(id) {
    if (typeof id !== 'string' || !JOB_ID.test(id)) return undefined
    const job = this.jobs.get(id)
    return job === undefined ? undefined : this.view(job)
  }

  list() {
    return [...this.jobs.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30).map(job => this.view(job))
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
    await mkdir(this.dir, { recursive: true })
    const file = join(this.dir, `${id}.json`)
    const temp = `${file}.${process.pid}.${this.now()}.tmp`
    await writeFile(temp, JSON.stringify(job), 'utf8')
    await atomicReplace(temp, file)
  }

  async summary(job) {
    const counts = { completed: 0, failed: 0, alreadyDeleted: 0, sessionsWithWarnings: 0, pendingRestart: 0, pendingReconciliation: 0 }
    for (const target of job.targets) {
      if (target.status === 'completed') {
        counts.completed += 1
        if (target.result?.alreadyDeleted) counts.alreadyDeleted += 1
        if ((target.result?.skipped?.length ?? 0) > 0 || (target.result?.warnings?.length ?? 0) > 0) counts.sessionsWithWarnings += 1
        if (target.result?.pendingRestart) counts.pendingRestart += 1
      } else if (target.status === 'failed') counts.failed += 1
      const rec = target.result?.reconciliation
      if (rec && ['pending', 'unavailable'].includes(rec.search) || rec && ['pending', 'unverified'].includes(rec.projection)) counts.pendingReconciliation += 1
    }
    return { total: job.targets.length, ...counts }
  }

  kick() {
    if (this.closed || this.pumping) return
    this.pumping = true
    setImmediate(() => { void this.pump().catch(error => this.logger?.error?.(`archived-session-cleaner: job worker stopped: ${String(error)}`)).finally(() => {
      this.pumping = false
      if (!this.closed && [...this.jobs.values()].some(job => !TERMINAL.has(job.status))) this.kick()
    }) })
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
    await this.update(id, job => { job.status = 'running'; job.error = null })
    const job = this.jobs.get(id)
    if (job === undefined) return
    const alreadyDeleted = new Set(job.targets.filter(target => target.status === 'completed').map(target => target.sessionId))
    for (const target of job.targets) {
      if (this.closed) return
      if (target.status === 'completed') continue
      await this.update(id, current => {
        const item = current.targets.find(candidate => candidate.sessionId === target.sessionId)
        if (item !== undefined) { item.status = 'processing'; item.error = null; delete item.result }
      })
      try {
        const result = await this.runTarget(target.sessionId, target.selectedIds ?? [], job.workspaceId, alreadyDeleted)
        alreadyDeleted.add(target.sessionId)
        await this.update(id, current => {
          const item = current.targets.find(candidate => candidate.sessionId === target.sessionId)
          if (item !== undefined) { item.status = 'completed'; item.result = publicResult(result); delete item.error }
        })
      } catch (error) {
        const code = typeof error?.code === 'string' ? error.code : 'INTERNAL_ERROR'
        const message = error instanceof Error ? error.message : String(error)
        await this.update(id, current => {
          const item = current.targets.find(candidate => candidate.sessionId === target.sessionId)
          if (item !== undefined) { item.status = 'failed'; item.error = { code, message }; delete item.result }
        })
        if (code === 'INTERNAL_ERROR') this.logger?.error?.(`archived-session-cleaner: job ${id} failed for ${target.sessionId}: ${String(error?.stack ?? error)}`)
      }
    }
    await this.update(id, current => {
      current.summary = { total: current.targets.length, completed: current.targets.filter(t => t.status === 'completed').length, failed: current.targets.filter(t => t.status === 'failed').length }
    })
    const finished = this.jobs.get(id)
    if (finished !== undefined) {
      const result = await this.summary(finished)
      await this.update(id, current => {
        current.summary = result
        current.status = result.failed > 0 ? 'failed' : result.sessionsWithWarnings > 0 || result.pendingReconciliation > 0 ? 'completed_with_warnings' : 'completed'
      })
    }
  }

  /** Wait for the current queue (tests and orderly self-removal). */
  async whenIdle() {
    await this.init()
    while (this.pumping || [...this.jobs.values()].some(job => !TERMINAL.has(job.status))) {
      await new Promise(resolve => setTimeout(resolve, 5))
    }
  }

  close() { this.closed = true }
}
