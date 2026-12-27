/**
 * Crash-safe private-file replacement. Data is written and fsynced in the
 * destination directory, then renamed into place. Windows can briefly refuse
 * a replace while another reader has the destination open, so the rename is
 * retried without ever exposing a partially written target.
 */
import { chmod, mkdir, open, rename, rm, stat, utimes } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

let temporarySequence = 0

export async function replaceFile(temp, target, { retries = 6 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(temp, target)
      return
    } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error?.code) || attempt >= retries) throw error
      await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)))
    }
  }
}

/**
 * Atomically replace a file, optionally retaining the destination's mode or
 * restoring supplied permission and modification-time metadata.
 */
export async function atomicWriteFile(target, data, options = {}) {
  const { encoding = 'utf8', mode, mtimeMs, atimeMs, retries = 6 } = options
  const directory = dirname(target)
  await mkdir(directory, { recursive: true })
  let fileMode = mode
  if (fileMode === undefined) {
    try { fileMode = (await stat(target)).mode & 0o777 } catch { fileMode = 0o600 }
  }
  temporarySequence += 1
  const temp = join(directory, `.${basename(target)}.${process.pid}.${Date.now()}.${temporarySequence}.tmp`)
  let handle
  try {
    handle = await open(temp, 'wx', fileMode)
    await handle.writeFile(data, typeof data === 'string' ? encoding : undefined)
    await handle.sync()
    await handle.close()
    handle = undefined
    if (process.platform !== 'win32') await chmod(temp, fileMode)
    if (typeof mtimeMs === 'number') {
      const atime = typeof atimeMs === 'number' ? atimeMs / 1000 : mtimeMs / 1000
      await utimes(temp, atime, mtimeMs / 1000)
    }
    await replaceFile(temp, target, { retries })
  } finally {
    if (handle !== undefined) await handle.close().catch(() => {})
    await rm(temp, { force: true }).catch(() => {})
  }
}

export function atomicWriteJson(target, value, { pretty = false } = {}) {
  return atomicWriteFile(target, JSON.stringify(value, null, pretty ? 2 : undefined), { encoding: 'utf8' })
}
