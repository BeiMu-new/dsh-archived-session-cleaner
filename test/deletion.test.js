import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { ArchivedSessionDeletion } from '../index.js'
import { ArtifactLedger } from '../lib/ledger.js'
import { createInventoryHost } from '../lib/inventory.js'

test('deletion accounting removes each selected artifact once and retries as already deleted', async t => {
  const root = await mkdtemp(join(tmpdir(), 'asc-delete-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const workspace = join(root, 'workspace')
  const profile = join(home, 'profiles', 'desktop')
  await mkdir(workspace, { recursive: true })
  await mkdir(profile, { recursive: true })
  await writeFile(join(profile, 'package.json'), JSON.stringify({ dependencies: {}, dsh: { profile: { bundles: [] } } }))
  const oldHome = process.env.DSH_HOME
  const oldProfile = process.env.DSH_PROFILE_DIR
  process.env.DSH_HOME = home
  process.env.DSH_PROFILE_DIR = profile
  t.after(() => {
    if (oldHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = oldHome
    if (oldProfile === undefined) delete process.env.DSH_PROFILE_DIR; else process.env.DSH_PROFILE_DIR = oldProfile
  })
  const artifact = join(workspace, 'generated.txt')
  await writeFile(artifact, 'generated')
  const hex = 'b'.repeat(64)
  const attachmentId = `sha256:${hex}`
  const attachmentDir = join(home, 'attachments', 'v1', 'files', 'bb', hex)
  const attachmentObject = join(home, 'attachments', 'v1', 'file-objects', 'bb', hex)
  await mkdir(attachmentDir, { recursive: true })
  await mkdir(attachmentObject, { recursive: true })
  await writeFile(join(attachmentDir, 'payload.bin'), 'attachment bytes')
  await writeFile(join(attachmentObject, 'payload.bin'), 'attachment bytes')
  const rows = [
    { type: 'session' },
    { type: 'session/title', data: { title: 'Disposable cleanup target' } },
    { type: 'tool/call', data: { callId: 'c1', name: 'write', arguments: JSON.stringify({ file_path: artifact }) } },
    { type: 'tool/result', data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: 'Created file' }] } } },
    { type: 'user/message', data: { content: [{ type: 'file', attachment: { attachmentId, bytes: 16, name: 'payload.bin' } }] } },
  ]
  const logDir = join(home, 'logs', 'session-s1')
  const log = join(logDir, 'session.v4.jsonl.zstd')
  await mkdir(logDir, { recursive: true })
  await writeFile(log, zstdCompressSync(Buffer.from(rows.map(row => JSON.stringify(row)).join('\n') + '\n')))
  const snapshot = { header: { id: 's1' }, location: { kind: 'jsonl', path: log } }
  const archived = ['s1']
  const detached = []
  const tasks = [{ id: 'task-1', title: 'Disposable task', status: 'armed', involvedSessionIds: ['s1'], updatedAt: 1 }]
  const deletedTasks = []
  const ws = {
    id: 'ws', path: workspace, title: 'Disposable Workspace', sessionIds: ['s1'],
    detachSession: async id => { detached.push(id); ws.sessionIds = ws.sessionIds.filter(value => value !== id) },
  }
  const table = new Map()
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    workspaceRegistry: { archivedSessionIds: archived, list: () => [ws], unarchiveSession: async id => { const at = archived.indexOf(id); if (at >= 0) archived.splice(at, 1) } },
    sessionPersistence: {
      list: async () => existsSync(log) ? [snapshot] : [],
      stat: async id => id === 's1' && existsSync(log) ? snapshot : undefined,
      config: { root: join(home, 'logs') },
    },
    on() {},
    async waterfall() { return [] },
    get(name) {
      if (name === 'agents') return { get() { return undefined } }
      if (name === 'sessions') return new Map()
      if (name === 'schedule') return { catalog: async () => tasks, edit: async request => { deletedTasks.push(request.id); tasks.splice(0); return { deleted: true } } }
      if (name === 'storageDomain') return { get: () => ({ table: () => ({ delete: async id => table.delete(id), get: async id => table.get(id) }) }) }
      return undefined
    },
  }
  const ledger = new ArtifactLedger(home)
  const host = await createInventoryHost(ctx, ledger)
  const deletion = new ArchivedSessionDeletion(ctx, ledger, Promise.resolve(host))
  t.after(() => { deletion.dispose(); host.close() })
  const built = await host.build('s1')
  const select = [...built.plan.values()].filter(entry => ['file-delete', 'task', 'attachment'].includes(entry.kind)).map(entry => entry.item.id)
  assert.equal(select.length, 3)
  const result = await deletion.delete('s1', select)
  assert.equal(result.removed.files, 1)
  assert.equal(result.removed.tasks, 1)
  assert.equal(result.removed.attachments, 1)
  assert.equal(result.removed.children, 0)
  assert.deepEqual(result.skipped, [])
  assert.deepEqual(result.warnings, [])
  assert.equal(result.reconciliation.projection, 'verified')
  assert.equal(result.reconciliation.search, 'not-present')
  assert.deepEqual(deletedTasks, ['task-1'])
  assert.deepEqual(detached, ['s1'])
  assert.deepEqual(archived, [])
  await assert.rejects(access(artifact))
  await assert.rejects(access(logDir))
  await assert.rejects(access(attachmentDir))
  await assert.rejects(access(attachmentObject))
  assert.equal((await ledger.read('s1')).artifacts && Object.keys((await ledger.read('s1')).artifacts).length, 0)
  const again = await deletion.delete('s1', select)
  assert.equal(again.alreadyDeleted, true)
  assert.equal(again.removed.files, 0)
})

test('self-removal finishes uninstalling the cleaner and erases only its own private root', async t => {
  const root = await mkdtemp(join(tmpdir(), 'asc-self-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const ownDir = join(root, 'installed-cleaner')
  const unrelated = join(root, 'unrelated-plugin', 'keep.txt')
  await mkdir(ownDir, { recursive: true })
  await mkdir(join(root, 'unrelated-plugin'), { recursive: true })
  await writeFile(join(ownDir, 'package.json'), '{}')
  await writeFile(unrelated, 'must survive')
  const ledger = new ArtifactLedger(home)
  await ledger.update('other', async document => { document.artifacts.x = { path: unrelated, state: 'modified' }; return true })
  const removedBundles = []
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    workspaceRegistry: { archivedSessionIds: [], list: () => [] },
    sessionPersistence: { stat: async () => undefined, list: async () => [] },
    on() {},
    get(name) {
      if (name === 'pluginManager') return { removeBundle: async name => { removedBundles.push(name); return { application: 'applied' } } }
      return undefined
    },
  }
  const deletion = new ArchivedSessionDeletion(ctx, ledger, Promise.resolve({ build: async () => { throw new Error('not used') } }))
  t.after(() => deletion.dispose())
  await mkdir(ledger.root, { recursive: true })
  await writeFile(deletion.markerPath(), JSON.stringify({ name: 'dsh-archived-session-cleaner', removeDir: ownDir }))
  const result = await deletion.finalizeSelfRemoval({ name: 'dsh-archived-session-cleaner', removeDir: ownDir })
  assert.equal(result, true)
  assert.deepEqual(removedBundles, ['dsh-archived-session-cleaner'])
  await assert.rejects(access(ownDir))
  await assert.rejects(access(ledger.root))
  // The cleaner's own private data is discarded; another plugin's files are never part of that tree.
  assert.equal(await readFile(unrelated, 'utf8'), 'must survive')
})
