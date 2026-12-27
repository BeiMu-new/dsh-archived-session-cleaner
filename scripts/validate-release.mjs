/**
 * Release integrity and compatibility-manifest checks that do not need a
 * running desktop app. CI runs this after the pure runtime tests.
 */
import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
assert.equal(pkg.name, 'dsh-archived-session-cleaner')
assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
assert.equal(pkg.version, '1.4.0')
assert.equal(pkg.engines?.dsh, '^0.4.0-rc.1', 'engine range must name the DSH version exercised by this release')
assert.equal(pkg.type, 'module')
assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
assert.equal(pkg.dsh?.client?.platform, 'web')
for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md',
  'lib/jobs.js', 'lib/inventory.js', 'lib/ledger.js', 'lib/atomic.js', 'lib/checkpoints.js', 'lib/mine.js', 'lib/policy.js', 'lib/refindex.js',
  'locale/en.json', 'locale/zh.json', 'scripts/validate-release.mjs']) await access(join(root, file))
assert.ok(pkg.files.includes('lib/*.js'), 'every runtime library must be packed by the wildcard')
assert.ok(pkg.files.includes('client.js') && pkg.files.includes('index.js'))
const readme = await readFile(join(root, 'README.md'), 'utf8')
assert.ok(readme.includes('1.4.0') && readme.includes('v1.3.0'))
assert.ok(!/\[REDACTED\]|npm_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,}/.test(readme), 'README must not contain credential material')
const host = await import(new URL('../index.js', import.meta.url))
for (const route of ['DELETE_ROUTE', 'INVENTORY_ROUTE', 'ARCHIVED_ROUTE', 'BULK_INVENTORY_ROUTE', 'BULK_DELETE_ROUTE',
  'JOBS_START_ROUTE', 'JOBS_STATUS_ROUTE', 'JOBS_LIST_ROUTE', 'JOBS_CONTROL_ROUTE', 'INDEX_STATUS_ROUTE', 'INDEX_CONTROL_ROUTE', 'SETTINGS_ROUTE', 'MAINTENANCE_ROUTE', 'MAINTENANCE_ACTION_ROUTE']) {
  assert.match(host[route], /^\/archived-session-cleaner\//)
}
assert.equal(host.inject.includes('webServer') && host.inject.includes('workspaceRegistry'), true)
assert.equal(typeof host.ArchivedSessionDeletion, 'function')
console.log(`release integrity OK: ${pkg.name}@${pkg.version}; DSH engine ${pkg.engines.dsh}`)
