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
  const officialDeletes = []
  const tasks = [{ id: 'task-1', title: 'Disposable task', status: 'armed', involvedSessionIds: ['s1'], updatedAt: 1 }]
  const deletedTasks = []
  const ws = {
    id: 'ws', defaultEnvironmentId: 'env-ws', title: 'Disposable Workspace', sessionIds: ['s1'],
    detachSession: async id => { detached.push(id); ws.sessionIds = ws.sessionIds.filter(value => value !== id) },
  }
  const table = new Map()
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    workspaceRegistry: {
      archivedSessionIds: archived, list: () => [ws],
      environments: { get: id => id === 'env-ws' ? { id, resources: [{ kind: 'dir', path: workspace }] } : undefined },
      async deleteSession(id) {
        officialDeletes.push(id)
        await rm(logDir, { recursive: true, force: true })
        await ws.detachSession(id)
        const at = archived.indexOf(id); if (at >= 0) archived.splice(at, 1)
        return [id]
      },
    },
    sessionPersistence: {
      list: async () => existsSync(log) ? [snapshot] : [],
      stat: async id => id === 's1' && existsSync(log) ? snapshot : undefined,
      capabilities: () => ({ delete: true }),
    },
    on() {},
    async waterfall() { return [] },
    get(name) {
      if (name === 'agents') return { get() { return undefined } }
      if (name === 'sessions') return new Map()
      if (name === 'schedule') return { catalog: async () => tasks, edit: async request => { deletedTasks.push(request.id); tasks.splice(0); return { deleted: true } } }
      if (name === 'storageDomain') return { get: () => ({ table: () => ({ delete: async id => table.delete(id), get: async id => table.get(id) }) }) }
      if (name === 'sessionSearch') return { capabilities: () => ({ enabled: true, indexedFields: ['content'], maxLimit: 20 }) }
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
  assert.equal(result.reconciliation.search, 'automatic')
  assert.deepEqual(officialDeletes, ['s1'])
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
  const profile = join(root, 'profile')
  const unrelated = join(root, 'unrelated-plugin', 'keep.txt')
  await mkdir(ownDir, { recursive: true })
  await mkdir(join(root, 'unrelated-plugin'), { recursive: true })
  await writeFile(join(ownDir, 'package.json'), '{}')
  await mkdir(profile, { recursive: true })
  await writeFile(join(profile, 'package.json'), JSON.stringify({ dependencies: { 'dsh-archived-session-cleaner': '1.4.0' } }))
  const oldProfile = process.env.DSH_PROFILE_DIR
  process.env.DSH_PROFILE_DIR = profile
  t.after(() => { if (oldProfile === undefined) delete process.env.DSH_PROFILE_DIR; else process.env.DSH_PROFILE_DIR = oldProfile })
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
  await mkdir(join(ledger.root, 'jobs'), { recursive: true })
  await writeFile(deletion.markerPath(), JSON.stringify({ name: 'dsh-archived-session-cleaner', removeDir: ownDir }))
  let drained = false
  deletion.jobs = { sealForSelfRemoval: () => drained, unseal() {} }
  assert.equal(await deletion.finalizeSelfRemoval({ name: 'dsh-archived-session-cleaner', removeDir: ownDir }), false)
  assert.equal(removedBundles.length, 0)
  assert.equal(existsSync(join(ledger.root, 'jobs')), true, 'private job data survives while outstanding work needs it')
  drained = true
  const result = await deletion.finalizeSelfRemoval({ name: 'dsh-archived-session-cleaner', removeDir: ownDir })
  assert.equal(result, true)
  assert.deepEqual(removedBundles, ['dsh-archived-session-cleaner'])
  await assert.rejects(access(ownDir))
  await assert.rejects(access(ledger.root))
  // The cleaner's own private data is discarded; another plugin's files are never part of that tree.
  assert.equal(await readFile(unrelated, 'utf8'), 'must survive')
})

test('workspace/session-stop releases a captured live Agent handle for DSH official deletion', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'asc-stop-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const handlers = new Map()
  const disposed = []
  const handle = { agent: { id: 'live', session: { id: 'live' } }, dispose: async () => { disposed.push('live') } }
  const agents = { create: async () => handle, get: () => undefined }
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    on(event, listener) { handlers.set(event, listener) },
    get(name) { return name === 'agents' ? agents : undefined },
  }
  const deletion = new ArchivedSessionDeletion(ctx, new ArtifactLedger(dir), Promise.resolve({}))
  t.after(() => deletion.dispose())
  assert.equal(await agents.create(), handle)
  assert.equal(typeof handlers.get('workspace/session-stop'), 'function')
  await handlers.get('workspace/session-stop')({ sessionIds: ['live'] })
  assert.deepEqual(disposed, ['live'])
})

async function officialFixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'asc-official-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const workspace = join(root, 'workspace')
  await mkdir(workspace, { recursive: true })
  await mkdir(join(home, 'profiles', 'desktop'), { recursive: true })
  await writeFile(join(home, 'profiles', 'desktop', 'package.json'), JSON.stringify({ dependencies: {}, dsh: { profile: { bundles: [] } } }))
  const previousHome = process.env.DSH_HOME
  const previousProfile = process.env.DSH_PROFILE_DIR
  process.env.DSH_HOME = home
  process.env.DSH_PROFILE_DIR = join(home, 'profiles', 'desktop')
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previousHome
    if (previousProfile === undefined) delete process.env.DSH_PROFILE_DIR; else process.env.DSH_PROFILE_DIR = previousProfile
  })
  return { root, home, workspace }
}

test('a mid-target interruption preserves removed-file accounting and resumes official retirement', async t => {
  const { home, workspace } = await officialFixture(t)
  const generated = join(workspace, 'generated.txt')
  await writeFile(generated, 'generated once')
  const logDir = join(home, 'logs', 'session-s1')
  const log = join(logDir, 'session.v4.jsonl.zstd')
  await mkdir(logDir, { recursive: true })
  const rows = [
    { type: 'session' }, { type: 'session/title', data: { title: 'Resume me' } },
    { type: 'tool/call', data: { callId: 'c1', name: 'write', arguments: JSON.stringify({ file_path: generated }) } },
    { type: 'tool/result', data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: 'Created file' }] } } },
  ]
  await writeFile(log, zstdCompressSync(Buffer.from(rows.map(row => JSON.stringify(row)).join('\n') + '\n')))
  const snapshot = { header: { id: 's1' }, location: { kind: 'jsonl', path: log } }
  const archived = ['s1']
  let officialCalls = 0
  const ws = { id: 'ws', title: 'Official', defaultEnvironmentId: 'env', sessionIds: ['s1'], detachSession: async () => {} }
  const table = new Map()
  const ctx = {
    logger: { warn() {}, info() {}, error() {} }, on() {},
    workspaceRegistry: {
      archivedSessionIds: archived, list: () => [ws],
      environments: { get: id => id === 'env' ? { id, resources: [{ kind: 'dir', path: workspace }] } : undefined },
      async deleteSession() {
        officialCalls += 1
        if (officialCalls === 1) throw Object.assign(new Error('held by a writer'), { name: 'SessionAlreadyOwnedError' })
        await rm(logDir, { recursive: true, force: true }); ws.sessionIds = []; archived.splice(0)
        return ['s1']
      },
    },
    sessionPersistence: {
      capabilities: () => ({ delete: true }),
      list: async () => existsSync(log) ? [snapshot] : [],
      stat: async id => id === 's1' && existsSync(log) ? snapshot : undefined,
    },
    get(name) {
      if (name === 'storageDomain') return { get: () => ({ table: () => ({ delete: async id => table.delete(id), get: async id => table.get(id) }) }) }
      if (name === 'sessionSearch') return { capabilities: () => ({ enabled: true }) }
      return undefined
    },
  }
  const ledger = new ArtifactLedger(home)
  const host = await createInventoryHost(ctx, ledger)
  const deletion = new ArchivedSessionDeletion(ctx, ledger, Promise.resolve(host))
  t.after(() => { deletion.dispose(); host.close() })
  const built = await host.build('s1')
  const files = [...built.plan.values()].filter(entry => entry.kind === 'file-delete').map(entry => entry.item.id)
  assert.equal(files.length, 1)
  await assert.rejects(deletion.delete('s1', files), error => error.code === 'SESSION_LIVE')
  await assert.rejects(access(generated))
  const resumed = await deletion.delete('s1', files)
  assert.equal(resumed.removed.files, 1, 'the first attempt’s completed work is retained in the operation journal')
  assert.deepEqual(resumed.skipped, [])
  assert.deepEqual(resumed.warnings, [])
  assert.equal(resumed.reconciliation.search, 'automatic')
  assert.equal(officialCalls, 2)
  await assert.rejects(access(logDir))
})

test('DSH official deletion requires every descendant and retires the whole set once', async t => {
  const { home, workspace } = await officialFixture(t)
  const logs = new Map()
  for (const [id, extra] of [['root', {}], ['child', { origin: 'subagent', parentSession: 'root' }]]) {
    const dir = join(home, 'logs', `session-${id}`)
    const file = join(dir, 'session.v4.jsonl.zstd')
    await mkdir(dir, { recursive: true })
    const rows = [{ type: 'session', data: extra }, { type: 'session/title', data: { title: id } }]
    await writeFile(file, zstdCompressSync(Buffer.from(rows.map(row => JSON.stringify(row)).join('\n') + '\n')))
    logs.set(id, { dir, snapshot: { header: { id, ...extra }, location: { kind: 'jsonl', path: file } } })
  }
  const archived = ['root']
  const calls = []
  const ws = { id: 'ws', title: 'Family', defaultEnvironmentId: 'env', sessionIds: ['root', 'child'], detachSession: async () => {} }
  const ctx = {
    logger: { warn() {}, info() {}, error() {} }, on() {},
    workspaceRegistry: {
      archivedSessionIds: archived, list: () => [ws],
      environments: { get: id => id === 'env' ? { id, resources: [{ kind: 'dir', path: workspace }] } : undefined },
      async deleteSession(id) {
        calls.push(id)
        for (const member of ['root', 'child']) {
          await rm(logs.get(member).dir, { recursive: true, force: true })
          ws.sessionIds = ws.sessionIds.filter(value => value !== member)
        }
        archived.splice(0)
        return ['root', 'child']
      },
    },
    sessionPersistence: {
      capabilities: () => ({ delete: true }),
      list: async () => [...logs.values()].filter(item => existsSync(item.dir)).map(item => item.snapshot),
      stat: async id => logs.has(id) && existsSync(logs.get(id).dir) ? logs.get(id).snapshot : undefined,
    },
    get() { return undefined },
  }
  const ledger = new ArtifactLedger(home)
  const host = await createInventoryHost(ctx, ledger)
  const deletion = new ArchivedSessionDeletion(ctx, ledger, Promise.resolve(host))
  t.after(() => { deletion.dispose(); host.close() })
  const built = await host.build('root')
  const child = [...built.plan.values()].find(entry => entry.kind === 'child')
  assert.ok(child)
  await assert.rejects(deletion.delete('root', []), error => error.code === 'DESCENDANTS_NOT_SELECTED')
  assert.equal(calls.length, 0, 'preflight refuses before changing any selected item')
  const result = await deletion.delete('root', [child.item.id])
  assert.equal(result.removed.children, 1)
  assert.deepEqual(calls, ['root'], 'official deletion is invoked once for the whole descendant set')
  assert.equal(result.reconciliation.projection, 'not-present')
})
