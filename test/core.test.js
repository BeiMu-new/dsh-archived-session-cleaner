import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, appendFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { SnapshotSettings, DEFAULT_POLICY, isSensitivePath, sanitizePolicy } from '../lib/policy.js'
import { ArtifactLedger, fingerprint } from '../lib/ledger.js'
import { scanWorkspaceTree, removeFileChecked, restoreOriginal } from '../lib/inventory.js'
import { scanAttachmentFrames } from '../lib/mine.js'
import { AttachmentReferenceIndex } from '../lib/refindex.js'

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'asc-core-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('policy validation and sensitive-path exclusion', async t => {
  const dir = await scratch(t)
  const settings = new SnapshotSettings(join(dir, 'settings.json'))
  const saved = await settings.update({ maxFileMiB: 4, maxSessionMiB: 8, expiryDays: 9, excludePatterns: ['*.secret', '.env'], secureStorage: true })
  assert.equal(saved.maxFileMiB, 4)
  assert.equal((await new SnapshotSettings(join(dir, 'settings.json')).get()).expiryDays, 9)
  assert.equal(isSensitivePath('/home/me/project/.env', DEFAULT_POLICY.excludePatterns), true)
  assert.equal(isSensitivePath('/home/me/.ssh/id_ed25519', DEFAULT_POLICY.excludePatterns), true)
  assert.equal(isSensitivePath('/home/me/project/readme.md', DEFAULT_POLICY.excludePatterns), false)
  assert.equal(sanitizePolicy({ maxFileMiB: -1, expiryDays: 0 }).expiryDays, DEFAULT_POLICY.expiryDays)
})

test('encrypted snapshots restore only a matching file and exclusions never capture', async t => {
  const dir = await scratch(t)
  const home = join(dir, 'home')
  const workspace = join(dir, 'workspace')
  await mkdir(workspace, { recursive: true })
  const settings = new SnapshotSettings(join(home, 'asc', 'settings.json'))
  await settings.update({ secureStorage: true, maxFileMiB: 1, maxSessionMiB: 2 })
  const keyProvider = { ensureKey: async () => Buffer.alloc(32, 7) }
  const ledger = new ArtifactLedger(home, undefined, { settings, keyProvider })
  const target = join(workspace, 'report.md')
  await writeFile(target, 'original contents')
  await ledger.recordIntent('s1', target, 'edit')
  const saved = Object.values((await ledger.read('s1')).artifacts)[0]
  assert.equal(saved.snapshotFormat, 'encrypted')
  assert.equal(saved.snapshotBytes, 17)
  assert.equal((await stat(ledger.encryptedSnapshotFile('s1', target))).isFile(), true)
  await assert.rejects(stat(ledger.snapshotFile('s1', target)))
  await writeFile(target, 'new contents')
  await ledger.refresh('s1')
  const after = await fingerprint(target)
  const result = await restoreOriginal({ sourceSession: 's1', path: target, fingerprint: after, snapshotFormat: 'encrypted' }, ledger)
  assert.equal(result.removed, true)
  assert.equal(await readFile(target, 'utf8'), 'original contents')
  const secret = join(workspace, '.env')
  await writeFile(secret, 'TOKEN=do-not-copy')
  await ledger.recordIntent('s1', secret, 'edit')
  const secretEntry = Object.values((await ledger.read('s1')).artifacts).find(value => value.path === secret)
  assert.equal(secretEntry.snapshotBytes, undefined)
})

test('abandoned snapshots expire while the observation ledger remains', async t => {
  const dir = await scratch(t)
  const home = join(dir, 'home')
  const settings = new SnapshotSettings(join(home, 'asc', 'settings.json'))
  await settings.update({ expiryDays: 3 })
  const ledger = new ArtifactLedger(home, undefined, { settings })
  const target = join(dir, 'old.txt')
  await writeFile(target, 'old original')
  await ledger.recordIntent('s1', target, 'edit')
  assert.ok((await ledger.read('s1')).snapshotBytes > 0)
  await ledger.pruneExpired(Date.now() + 4 * 86400000)
  const after = await ledger.read('s1')
  assert.equal(after.snapshotBytes, 0)
  assert.equal(Object.values(after.artifacts)[0].snapshotExpired, true)
  await assert.rejects(stat(ledger.snapshotFile('s1', target)))
  assert.equal((await ledger.read('s1')).artifacts[Object.keys(after.artifacts)[0]].path, target)
})

test('zstd attachment scan consumes only new complete frames and retains a partial tail', async t => {
  const dir = await scratch(t)
  const file = join(dir, 'log.zstd')
  const hex = n => String(n).padStart(64, '0')
  const frame = n => zstdCompressSync(Buffer.from(JSON.stringify({ n, attachment: `sha256:${hex(n)}` }) + '\n'))
  const one = frame(1)
  const two = frame(2)
  const three = frame(3)
  const four = frame(4)
  await writeFile(file, Buffer.concat([one, two]))
  const first = await scanAttachmentFrames(file)
  assert.deepEqual(first.ids.sort(), [hex(2), hex(1)].sort())
  assert.equal(first.complete, true)
  assert.equal(first.offset, one.length + two.length)
  await appendFile(file, Buffer.concat([three, four.subarray(0, 5)]))
  const second = await scanAttachmentFrames(file, { startOffset: first.offset })
  assert.deepEqual(second.ids, [hex(3)])
  assert.equal(second.complete, false)
  assert.equal(second.offset, first.offset + three.length)
  await appendFile(file, four.subarray(5))
  const third = await scanAttachmentFrames(file, { startOffset: second.offset })
  assert.deepEqual(third.ids, [hex(4)])
  assert.equal(third.offset, one.length + two.length + three.length + four.length)
})

test('incremental index reuses appended frames, pauses visibly, and protects an incomplete tail', async t => {
  const dir = await scratch(t)
  const file = join(dir, 'session.zstd')
  const cache = join(dir, 'index.json')
  const hex = n => String(n).padStart(64, '0')
  const frame = n => zstdCompressSync(Buffer.from(JSON.stringify({ attachment: `sha256:${hex(n)}` })))
  const one = frame(1)
  const two = frame(2)
  const three = frame(3)
  await writeFile(file, one)
  const snapshot = { header: { id: 's1' }, location: { kind: 'jsonl', path: file } }
  const index = new AttachmentReferenceIndex(cache, undefined)
  assert.equal(await index.lookup(snapshot), null)
  await index.whenIdle()
  assert.deepEqual([...(await index.lookup(snapshot))], [hex(1)])
  const entry = index.entries.s1
  assert.equal(entry.offset, one.length)
  await appendFile(file, Buffer.concat([two, three.subarray(0, 4)]))
  index.pause()
  assert.equal(await index.lookup(snapshot), null)
  assert.ok(index.snapshotStatus().pending >= 1)
  index.resume()
  await index.whenIdle()
  assert.equal(index.entries.s1.complete, false)
  assert.equal(await index.lookup(snapshot), null)
  assert.equal(index.entries.s1.offset, one.length + two.length)
  await appendFile(file, three.subarray(4))
  assert.equal(await index.lookup(snapshot), null)
  await index.whenIdle()
  assert.deepEqual([...(await index.lookup(snapshot))].sort(), [hex(1), hex(2), hex(3)].sort())
  index.close()
})

test('generated directories require an unchanged complete digest before recursive removal', async t => {
  const dir = await scratch(t)
  const ledger = new ArtifactLedger(join(dir, 'home'))
  const before = await scanWorkspaceTree(dir)
  await mkdir(join(dir, 'out'))
  await writeFile(join(dir, 'out', 'a.txt'), 'a')
  await mkdir(join(dir, 'out', 'nested'))
  await writeFile(join(dir, 'out', 'nested', 'b.txt'), 'b')
  const after = await scanWorkspaceTree(dir)
  await ledger.recordShellObservation('s1', dir, before.entries, after.entries)
  const saved = Object.values((await ledger.read('s1')).artifacts).find(entry => entry.path === join(dir, 'out'))
  assert.equal(saved.treeDigest, after.entries.get('out').treeDigest)
  const entry = { kind: 'dir-delete', path: join(dir, 'out'), fingerprint: await fingerprint(join(dir, 'out')), treeDigest: saved.treeDigest }
  await writeFile(join(dir, 'out', 'nested', 'late.txt'), 'new')
  assert.deepEqual(await removeFileChecked(entry, ledger.root), { removed: false, code: 'DIRECTORY_CHANGED' })
  await rm(join(dir, 'out', 'nested', 'late.txt'))
  assert.equal((await removeFileChecked(entry, ledger.root)).removed, true)
  await assert.rejects(stat(join(dir, 'out')))
})
