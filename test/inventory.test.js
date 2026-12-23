import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { createInventoryHost } from '../lib/inventory.js'
import { ArtifactLedger } from '../lib/ledger.js'

async function fixture(t, { transcripts = {}, archived = [], workspaces = [], schedule = [] } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'asc-inventory-'))
  const home = join(root, 'home')
  const profile = join(home, 'profiles', 'desktop')
  await mkdir(join(home, 'logs'), { recursive: true })
  await mkdir(profile, { recursive: true })
  await writeFile(join(profile, 'package.json'), JSON.stringify({ dependencies: {}, dsh: { profile: { bundles: [] } } }))
  const oldHome = process.env.DSH_HOME
  const oldProfile = process.env.DSH_PROFILE_DIR
  process.env.DSH_HOME = home
  process.env.DSH_PROFILE_DIR = profile
  t.after(async () => {
    if (oldHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = oldHome
    if (oldProfile === undefined) delete process.env.DSH_PROFILE_DIR; else process.env.DSH_PROFILE_DIR = oldProfile
    await rm(root, { recursive: true, force: true })
  })
  const snapshots = new Map()
  for (const [id, rows] of Object.entries(transcripts)) {
    const file = join(home, 'logs', `session-${id}.v4.jsonl.zstd`)
    const body = rows.map(row => JSON.stringify(row)).join('\n') + '\n'
    const compressed = zstdCompressSync(Buffer.from(body))
    // Concatenated independently compressed frames, as DSH appends them.
    await writeFile(file, id.endsWith('b') ? Buffer.concat([compressed.subarray(0, 0), zstdCompressSync(Buffer.from(JSON.stringify(rows[0]) + '\n')), zstdCompressSync(Buffer.from(rows.slice(1).map(row => JSON.stringify(row)).join('\n') + '\n'))]) : compressed)
    snapshots.set(id, { header: { id }, location: { kind: 'jsonl', path: file } })
  }
  const ledger = new ArtifactLedger(home)
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    workspaceRegistry: { archivedSessionIds: archived, list: () => workspaces },
    sessionPersistence: { list: async () => [...snapshots.values()], stat: async id => snapshots.get(id) },
    get(name) {
      if (name === 'schedule') return { catalog: async () => schedule }
      return undefined
    },
  }
  const host = await createInventoryHost(ctx, ledger)
  return { root, home, ctx, ledger, host, snapshots }
}

const writeTurn = (id, path, attachment, title = id) => [
  { type: 'session' },
  { type: 'session/title', data: { title } },
  { type: 'tool/call', data: { callId: `c-${id}`, name: 'write', arguments: JSON.stringify({ file_path: path }) } },
  { type: 'tool/result', data: { message: { toolCallId: `c-${id}`, content: [{ type: 'text', text: 'Created file' }] } } },
  { type: 'user/message', data: { content: [{ type: 'file', attachment }] } },
]

test('bulk inventory is workspace scoped and combines shared files, tasks and attachments accurately', async t => {
  const workspace = join(tmpdir(), 'asc-ws-not-created')
  const attachmentHex = 'a'.repeat(64)
  const attachment = { attachmentId: `sha256:${attachmentHex}`, bytes: 12, name: 'shared.bin' }
  const ws = { id: 'ws-1', path: workspace, title: 'Scope Workspace', sessionIds: ['s1', 's2', 'active'] }
  const other = { id: 'ws-2', path: join(tmpdir(), 'asc-ws-other'), title: 'Other Workspace', sessionIds: ['sx'] }
  const fx = await fixture(t, {
    transcripts: { s1: writeTurn('s1', 'ignored'), s2: writeTurn('s2', 'ignored'), sx: [{ type: 'session' }, { type: 'session/title', data: { title: 'Other' } }] },
    archived: ['s1', 's2', 'sx'],
    workspaces: [ws, other],
    schedule: [{ id: 'task-1', title: 'Shared reminder', status: 'armed', involvedSessionIds: ['s1', 's2'], updatedAt: 1 }],
  })
  await mkdir(workspace, { recursive: true })
  t.after(() => rm(workspace, { recursive: true, force: true }))
  const sharedFile = join(workspace, 'shared.txt')
  await writeFile(sharedFile, 'shared')
  for (const id of ['s1', 's2']) {
    const file = fx.snapshots.get(id).location.path
    const rows = writeTurn(id, sharedFile, attachment, id === 's1' ? 'First' : 'Second')
    await writeFile(file, zstdCompressSync(Buffer.from(rows.map(row => JSON.stringify(row)).join('\n') + '\n')))
  }
  const attDir = join(fx.home, 'attachments', 'v1', 'files', 'aa', attachmentHex)
  await mkdir(attDir, { recursive: true })
  for (const snapshot of fx.snapshots.values()) await fx.host.referenceIndex.lookup(snapshot)
  await fx.host.referenceIndex.whenIdle()

  const listed = await fx.host.listArchived('en', 'ws-1')
  assert.equal(listed.total, 2)
  assert.deepEqual(listed.sessions.map(session => session.sessionId), ['s2', 's1'])
  assert.equal(listed.workspace.title, 'Scope Workspace')
  await assert.rejects(fx.host.listArchived('en'), error => error.code === 'WORKSPACE_REQUIRED')

  // Without co-selection the attachment is shared with a surviving log.
  const single = await fx.host.build('s1')
  const singleAttachment = single.view.groups.find(group => group.id === 'attachments').items[0]
  assert.equal(singleAttachment.disabled, true)
  assert.equal(singleAttachment.badge, 'shared')

  const inventory = await fx.host.buildBulk(['s1', 's2'], 'en', 'ws-1')
  assert.equal(inventory.workspaceId, 'ws-1')
  assert.equal(inventory.summary.sessionCount, 2)
  assert.equal(inventory.summary.sharedCount, 3)
  const created = inventory.groups.find(group => group.id === 'created')
  assert.equal(created.items.length, 1, 'the same created file is one combined entry')
  assert.equal(created.items[0].sessionCount, 2)
  assert.deepEqual(created.items[0].owners, [{ sessionId: 's1', originalId: created.items[0].originalId }])
  const tasks = inventory.groups.find(group => group.id === 'tasks')
  assert.equal(tasks.items.length, 1)
  assert.equal(tasks.items[0].sessionCount, 2)
  assert.deepEqual(tasks.items[0].owners.map(owner => owner.sessionId).sort(), ['s1', 's2'])
  const attachments = inventory.groups.find(group => group.id === 'attachments')
  assert.equal(attachments.items.length, 1)
  assert.equal(attachments.items[0].disabled, false)
  assert.equal(attachments.items[0].defaultSelected, true)
  assert.deepEqual(attachments.items[0].owners.map(owner => owner.sessionId).sort(), ['s1', 's2'])
  await assert.rejects(fx.host.buildBulk(['s1', 'sx'], 'en', 'ws-1'), error => error.code === 'WORKSPACE_SCOPE' && error.status === 403)
  await assert.rejects(fx.host.buildBulk(['s1'], 'en', 'ws-deleted'), error => error.code === 'WORKSPACE_NOT_FOUND')
})

test('conflicting original versions disable bulk restore and emit a deduplicated warning', async t => {
  const workspace = join(tmpdir(), 'asc-ws-restore')
  await mkdir(workspace, { recursive: true })
  t.after(() => rm(workspace, { recursive: true, force: true }))
  const ws = { id: 'ws-r', path: workspace, title: 'Restore Workspace', sessionIds: ['s1', 's2'] }
  const fx = await fixture(t, {
    transcripts: { s1: [{ type: 'session' }], s2: [{ type: 'session' }] }, archived: ['s1', 's2'], workspaces: [ws],
  })
  const file = join(workspace, 'shared.md')
  await writeFile(file, 'base')
  await fx.ledger.recordIntent('s1', file, 'edit')
  await writeFile(file, 'version-one')
  await fx.ledger.refresh('s1')
  await fx.ledger.recordIntent('s2', file, 'edit')
  await writeFile(file, 'version-two')
  await fx.ledger.refresh('s2')
  const inventory = await fx.host.buildBulk(['s1', 's2'], 'en', 'ws-r')
  const modified = inventory.groups.find(group => group.id === 'modified')
  assert.equal(modified.items.length, 1)
  assert.equal(modified.items[0].disabled, true)
  assert.equal(modified.items[0].defaultSelected, false)
  assert.equal(modified.items[0].badge, 'restore conflict')
  assert.equal(inventory.warnings.filter(warning => warning.code === 'RESTORE_CONFLICT').length, 1)
  assert.equal(inventory.summary.restoreCount, 0)
  // Neither original was overwritten by inventory construction.
  assert.equal(await readFile(file, 'utf8'), 'version-two')
})
