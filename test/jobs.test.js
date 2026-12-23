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

test('pending derived-index reconciliation marks a completed job with warnings', async t => {
  const dir = await scratch(t)
  const jobs = new DurableBulkJobs(dir, async sessionId => ({ sessionId, alreadyDeleted: false, removed: {}, skipped: [], warnings: ['RECONCILIATION_PENDING'], reconciliation: { search: 'pending', projection: 'verified' } }))
  t.after(() => jobs.close())
  const job = await jobs.create({ workspaceId: 'ws', targets: [{ sessionId: 's1', title: 'One', selectedIds: [] }] })
  await jobs.whenIdle()
  const final = jobs.get(job.id)
  assert.equal(final.status, 'completed_with_warnings')
  assert.equal(final.summary.pendingReconciliation, 1)
})
