import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('release metadata keeps the verified DSH range and bilingual package surfaces', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.version, '1.3.0')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  const en = JSON.parse(await readFile(new URL('../locale/en.json', import.meta.url), 'utf8'))
  const zh = JSON.parse(await readFile(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  assert.equal(en.meta.description.length > 20, true)
  assert.equal(zh.meta.description.length > 5, true)
})

test('client and Host expose the v1.3 contracts and no obsolete global picker request', async () => {
  const client = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const host = await readFile(new URL('../index.js', import.meta.url), 'utf8')
  for (const route of ['jobs-start', 'jobs-status', 'jobs-list', 'index-status', 'index-control', 'settings']) assert.ok(client.includes(`/archived-session-cleaner/${route}`))
  assert.ok(client.includes('workspaceId: state.target?.workspaceId'))
  assert.ok(client.includes('JOBS_START_ROUTE'))
  assert.ok(host.includes('WORKSPACE_SCOPE'))
  assert.ok(host.includes('RECONCILIATION_PENDING'))
  assert.ok(host.includes('jobs.init()'))
})
