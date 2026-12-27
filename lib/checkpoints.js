/**
 * Per-operation durable checkpoints. A job manifest records which session is
 * running; this journal records what inside that session already completed.
 * Every transition is atomically replaced before the next destructive step.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteJson } from './atomic.js'

function digest(value) {
  return createHash('sha256').update(String(value)).digest('hex')
}

export class OperationJournal {
  constructor(root, logger, now = () => Date.now()) {
    this.dir = join(root, 'operations')
    this.logger = logger
    this.now = now
  }

  fileFor(operationKey) { return join(this.dir, digest(operationKey) + '.json') }

  newRecord(operationKey, sessionId) {
    const stamp = this.now()
    return {
      version: 1, operationKey, sessionId, createdAt: stamp, updatedAt: stamp,
      items: {}, removed: { files: 0, folders: 0, restores: 0, children: 0, tasks: 0, attachments: 0, plugins: 0 },
      skipped: [], warnings: [], retired: null, result: null,
    }
  }

  async load(operationKey, sessionId) {
    try {
      const value = JSON.parse(await readFile(this.fileFor(operationKey), 'utf8'))
      if (value?.version === 1 && value.operationKey === operationKey && value.sessionId === sessionId
        && value.items !== null && typeof value.items === 'object' && value.removed !== null && typeof value.removed === 'object') return value
    } catch (error) {
      if (error?.code !== 'ENOENT') this.logger?.warn?.(`archived-session-cleaner: could not read operation checkpoint: ${String(error)}`)
    }
    return this.newRecord(operationKey, sessionId)
  }

  async save(record) {
    record.updatedAt = this.now()
    await mkdir(this.dir, { recursive: true })
    await atomicWriteJson(this.fileFor(record.operationKey), record)
  }

  async pruneExpired(days = 7, now = this.now()) {
    const cutoff = now - Math.max(1, days) * 86400000
    let names = []
    try { names = await readdir(this.dir) } catch { return 0 }
    let removed = 0
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      const file = join(this.dir, name)
      try {
        const record = JSON.parse(await readFile(file, 'utf8'))
        if (typeof record?.updatedAt === 'number' && record.updatedAt < cutoff) { await rm(file, { force: true }); removed += 1 }
      } catch { /* an unreadable checkpoint is left for diagnosis */ }
    }
    return removed
  }
}
