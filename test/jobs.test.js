import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DurableBulkJobs } from '../lib/jobs.js'

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'asc-jobs-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('durable jobs distinguish per-session completion, warnings and failure without skipping later targets', async t => {
  const dir = await scratch(t)
  const calls = []
  const jobs = new DurableBulkJobs(dir, async (sessionId, selectedIds, workspaceId, alreadyDeleted) => {
    calls.push({ sessionId, selectedIds, workspaceId, alreadyDeleted: [...alreadyDeleted] })
    if (sessionId === 'bad') throw Object.assign(new Error('still active'), { code: 'SESSION_ACTIVE' })
    return { sessionId, removed: { files: sessionId === 'warn' ? 0 : 1 }, skipped: sessionId === 'warn' ? [{ id: 'x', code: 'ITEM_CHANGED' }] : [], warnings: [], pendingRestart: false }
  })
  t.after(() => jobs.close())
  const job = await jobs.create({ workspaceId: 'ws', title: 'three', targets: [
    { sessionId: 'one', title: 'One', selectedIds: ['a', 'a'] },
    { sessionId: 'bad', title: 'Bad', selectedIds: [] },
    { sessionId: 'warn', title: 'Warn', selectedIds: ['b'] },
  ] })
  assert.ok(['queued', 'running'].includes(job.status))
  assert.equal(job.targets[0].selectedCount, 1)
  await jobs.whenIdle()
  const final = jobs.get(job.id)
  assert.equal(final.status, 'failed')
  assert.deepEqual(final.targets.map(target => target.status), ['completed', 'failed', 'completed'])
  assert.equal(final.targets[1].error.code, 'SESSION_ACTIVE')
  assert.equal(final.summary.completed, 2)
  assert.equal(final.summary.failed, 1)
  assert.equal(final.summary.sessionsWithWarnings, 1)
  // The shared attachments remain eligible for the last successful target:
  // later calls receive only sessions that actually completed earlier.
  assert.deepEqual(calls.map(call => call.sessionId), ['one', 'bad', 'warn'])
  assert.deepEqual(calls[0].alreadyDeleted, [])
  assert.deepEqual(calls[2].alreadyDeleted, ['one'])
})

test('an interrupted processing manifest is reloaded and retried after a fresh manager starts', async t => {
  const dir = await scratch(t)
  const first = new DurableBulkJobs(dir, async () => { throw new Error('first process stopped') })
  const job = await first.create({ workspaceId: 'ws', title: 'resume', targets: [{ sessionId: 's1', title: 'One', selectedIds: ['opaque'] }] })
  first.close()
  // Model the exact on-disk state left when the Host exits mid-target.
  const file = join(dir, 'jobs', `${job.id}.json`)
  const manifest = JSON.parse(await readFile(file, 'utf8'))
  manifest.status = 'running'
  manifest.targets[0].status = 'processing'
  await writeFile(file, JSON.stringify(manifest), 'utf8')
  const calls = []
  const second = new DurableBulkJobs(dir, async (sessionId, selectedIds, workspaceId, alreadyDeleted) => {
    calls.push({ sessionId, selectedIds, workspaceId, alreadyDeleted: [...alreadyDeleted] })
    return { sessionId, alreadyDeleted: false, removed: { files: 2 }, skipped: [], warnings: [], reconciliation: { search: 'reconciled', projection: 'verified' } }
  })
  t.after(() => second.close())
  await second.init()
  await second.whenIdle()
  const finished = second.get(job.id)
  assert.equal(finished.status, 'completed')
  assert.equal(finished.targets[0].status, 'completed')
  assert.equal(finished.targets[0].result.removed.files, 2)
  assert.deepEqual(calls, [{ sessionId: 's1', selectedIds: ['opaque'], workspaceId: 'ws', alreadyDeleted: [] }])
})

test('provider-managed search reconciliation is informational and does not mark cleanup incomplete', async t => {
  const dir = await scratch(t)
  const jobs = new DurableBulkJobs(dir, async sessionId => ({ sessionId, alreadyDeleted: false, removed: { files: 1 }, skipped: [], warnings: [], reconciliation: { search: 'automatic', projection: 'verified' } }))
  t.after(() => jobs.close())
  const job = await jobs.create({ workspaceId: 'ws', targets: [{ sessionId: 's1', title: 'One', selectedIds: [] }] })
  await jobs.whenIdle()
  const final = jobs.get(job.id)
  assert.equal(final.status, 'completed')
  assert.equal(final.summary.pendingReconciliation, undefined)
  assert.equal(final.targets[0].result.reconciliation.search, 'automatic')
  assert.deepEqual(final.targets[0].result.warnings, [])
})

test('failed targets can be retried explicitly while completed results stay untouched', async t => {
  const dir = await scratch(t)
  let attempts = 0
  const jobs = new DurableBulkJobs(dir, async (sessionId, selectedIds, workspaceId, alreadyDeleted, options) => {
    if (sessionId === 'bad' && attempts++ === 0) throw Object.assign(new Error('writer still open'), { code: 'SESSION_LIVE' })
    if (sessionId === 'bad') assert.ok(options.operationKey.endsWith(':bad'))
    return { sessionId, removed: { files: sessionId === 'good' ? 1 : 0, tasks: sessionId === 'bad' ? 1 : 0 }, skipped: [], warnings: [] }
  })
  t.after(() => jobs.close())
  const job = await jobs.create({ workspaceId: 'ws', targets: [
    { sessionId: 'good', title: 'Good', selectedIds: ['a'] },
    { sessionId: 'bad', title: 'Bad', selectedIds: ['b'] },
  ] })
  await jobs.whenIdle()
  const failed = jobs.get(job.id)
  assert.equal(failed.status, 'failed')
  assert.equal(failed.targets[1].error.code, 'SESSION_LIVE')
  assert.equal(failed.targets[1].attempts, 1)
  await jobs.retry(job.id)
  await jobs.whenIdle()
  const retried = jobs.get(job.id)
  assert.equal(retried.status, 'completed')
  assert.equal(retried.targets[0].result.removed.files, 1)
  assert.equal(retried.targets[1].result.removed.tasks, 1)
  assert.equal(retried.targets[1].attempts, 2)
  assert.equal(attempts, 2)
})

test('cancelling marks pending targets cancelled, keeps completed ones, and blocks new jobs while sealed', async t => {
  const dir = await scratch(t)
  let release
  const gate = new Promise(resolve => { release = resolve })
  const started = []
  const jobs = new DurableBulkJobs(dir, async sessionId => {
    started.push(sessionId)
    if (sessionId === 'one') await gate
    return { sessionId, removed: {}, skipped: [], warnings: [] }
  })
  t.after(() => jobs.close())
  const job = await jobs.create({ workspaceId: 'ws', targets: [
    { sessionId: 'one', title: 'One', selectedIds: [] },
    { sessionId: 'two', title: 'Two', selectedIds: [] },
    { sessionId: 'three', title: 'Three', selectedIds: [] },
  ] })
  while (started.length === 0) await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal(jobs.sealForSelfRemoval(), false)
  const cancelling = await jobs.cancel(job.id)
  assert.equal(cancelling.targets[1].status, 'cancelled')
  assert.equal(cancelling.targets[2].status, 'cancelled')
  release()
  await jobs.whenIdle()
  const final = jobs.get(job.id)
  assert.equal(final.status, 'cancelled')
  assert.deepEqual(final.targets.map(target => target.status), ['completed', 'cancelled', 'cancelled'])
  assert.deepEqual(started, ['one'])
  assert.equal(jobs.sealForSelfRemoval(), true)
  await assert.rejects(jobs.create({ workspaceId: 'ws', targets: [] }), error => error.code === 'SELF_REMOVAL_PENDING')
  jobs.unseal()
})

test('finished job history honours configurable retention', async t => {
  const dir = await scratch(t)
  let clock = 1_000_000
  const first = new DurableBulkJobs(dir, async sessionId => ({ sessionId, removed: {}, skipped: [], warnings: [] }), undefined, { now: () => clock, retentionDays: 3 })
  const job = await first.create({ workspaceId: 'ws', targets: [{ sessionId: 'one', title: 'One', selectedIds: [] }] })
  await first.whenIdle()
  first.close()
  clock += 4 * 86400000
  const second = new DurableBulkJobs(dir, async () => { throw new Error('not used') }, undefined, { now: () => clock, retentionDays: 3 })
  t.after(() => second.close())
  await second.init()
  assert.equal(second.get(job.id), undefined)
})
