/**
 * Read-only transcript mining for already archived Sessions.
 *
 * DSH's file tools state whether a write created or updated a file, and
 * apply_patch reports A/M/D status per file. Those recorded outcomes are
 * evidence about what happened in the past; timestamps alone are not used to
 * guess ownership for this fallback. The live tracker in ledger.js supplies
 * stronger observations for future Sessions and for shell commands.
 */
import { readFile } from 'node:fs/promises'
import { zstdDecompressSync } from 'node:zlib'
import { pathKey, normalizePath } from './ledger.js'

const ZSTD_MAGIC = 0xFD2FB528

/** Decode DSH's concatenated, independently compressed JSONL frames. */
export async function decodeSessionText(file) {
  const buffer = await readFile(file)
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== ZSTD_MAGIC) return buffer.toString('utf8')
  const chunks = []
  let offset = 0
  while (offset < buffer.length) {
    if (buffer.length - offset < 4 || buffer.readUInt32LE(offset) !== ZSTD_MAGIC) break
    const start = offset
    offset += 4
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    const contentFlag = descriptor >>> 6
    const single = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentBytes = contentFlag === 0 ? (single ? 1 : 0) : 1 << contentFlag
    offset += (single ? 0 : 1) + dictionaryBytes + contentBytes
    for (;;) {
      if (buffer.length - offset < 3) throw new Error('Incomplete Zstandard block header in Session log.')
      const header = buffer.readUIntLE(offset, 3)
      offset += 3
      const type = (header >>> 1) & 0x03
      if (type === 3) throw new Error('Invalid Zstandard block in Session log.')
      const size = header >>> 3
      offset += type === 1 ? 1 : size
      if ((header & 1) !== 0) break
    }
    if (checksum) offset += 4
    if (offset > buffer.length) throw new Error('Incomplete Zstandard frame in Session log.')
    chunks.push(zstdDecompressSync(buffer.subarray(start, offset)))
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Extract every attachment digest mentioned in a durable log, one compressed
 * frame at a time. This is used only for the background sharing index: it
 * keeps memory bounded by a frame rather than expanding whole multi-hundred-
 * megabyte logs, and yields between batches so the Host stays responsive.
 */
export async function collectAttachmentDigests(file) {
  const buffer = await readFile(file)
  const found = new Set()
  const capture = (text) => {
    const matches = text.match(/sha256:([a-f0-9]{64})/g) ?? []
    for (const match of matches) found.add(match.slice(7))
  }
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== ZSTD_MAGIC) {
    capture(buffer.toString('utf8'))
    return [...found]
  }
  let offset = 0
  let processed = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4 || buffer.readUInt32LE(offset) !== ZSTD_MAGIC) break
    offset += 4
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    const contentFlag = descriptor >>> 6
    const single = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentBytes = contentFlag === 0 ? (single ? 1 : 0) : 1 << contentFlag
    offset += (single ? 0 : 1) + dictionaryBytes + contentBytes
    for (;;) {
      if (buffer.length - offset < 3) throw new Error('Incomplete Zstandard block header in Session log.')
      const header = buffer.readUIntLE(offset, 3)
      offset += 3
      const type = (header >>> 1) & 0x03
      if (type === 3) throw new Error('Invalid Zstandard block in Session log.')
      const size = header >>> 3
      offset += type === 1 ? 1 : size
      if ((header & 1) !== 0) break
    }
    if (checksum) offset += 4
    if (offset > buffer.length) throw new Error('Incomplete Zstandard frame in Session log.')
    capture(zstdDecompressSync(buffer.subarray(start, offset)).toString('utf8'))
    processed += 1
    if (processed % 24 === 0) await new Promise(resolve => setImmediate(resolve))
  }
  return [...found]
}

/**
 * Prefer DSH's own replay-validated exact read, with a raw-log fallback for a
 * Host build in which the optional query service is absent.
 */
export async function readLogicalSession(ctx, persistence, sessionId) {
  const snapshot = await persistence.stat(sessionId)
  if (snapshot === undefined) return undefined
  const location = snapshot.location
  if (location?.kind === 'jsonl' && typeof location.path === 'string' && snapshot.header?.isSeeded !== true) {
    try {
      // Cold archives are immutable and already JSONL on disk. Decoding them
      // directly avoids a second full replay validation for every preview.
      const text = await decodeSessionText(location.path)
      const rows = text.split('\n').filter(line => line.trim() !== '').map(line => JSON.parse(line))
      return {
        header: rows.find(row => row.type === 'session') ?? snapshot.header,
        inheritedEventCount: 0,
        events: rows.filter(row => row.type !== 'session' && typeof row.type === 'string'),
      }
    } catch (error) {
      ctx.logger?.warn?.(`archived-session-cleaner: direct log read failed, trying exact observation for ${sessionId}: ${String(error)}`)
    }
  }
  const query = ctx.get('sessionQuery')
  if (query !== undefined) {
    try {
      const read = await query.readSession(sessionId)
      return {
        header: read.session ?? snapshot.header,
        inheritedEventCount: Number(read.inheritedEventCount ?? 0),
        events: read.events ?? [],
      }
    } catch (error) {
      ctx.logger?.warn?.(`archived-session-cleaner: exact read failed, using durable log only for ${sessionId}: ${String(error)}`)
    }
  }
  if (location?.kind !== 'jsonl' || typeof location.path !== 'string') return undefined
  const text = await decodeSessionText(location.path)
  const rows = text.split('\n').filter(line => line.trim() !== '').map(line => JSON.parse(line))
  return {
    header: rows.find(row => row.type === 'session') ?? snapshot.header,
    inheritedEventCount: 0,
    events: rows.filter(row => row.type !== 'session' && typeof row.type === 'string'),
  }
}

/** Decode a durable log to text for reference scanning; failures are reported to the caller as null. */
export async function decodeRawSession(snapshot) {
  try {
    if (snapshot?.location?.kind !== 'jsonl' || typeof snapshot.location.path !== 'string') return null
    return await decodeSessionText(snapshot.location.path)
  } catch { return null }
}

function textFromResult(message) {
  if (!message || typeof message !== 'object') return ''
  if (typeof message.content === 'string') return message.content
  if (!Array.isArray(message.content)) return ''
  return message.content.map(block => block?.type === 'text' && typeof block.text === 'string' ? block.text : '').join('\n')
}

function touchArtifact(map, rawPath, status, time, seq, cwd) {
  const path = normalizePath(rawPath, cwd)
  if (path === undefined) return
  const key = pathKey(path)
  const current = map.get(key)
  const at = typeof time === 'number' && time > 0 ? time : Date.now()
  if (status === 'created') {
    if (current === undefined || (current.state === 'modified' && current.lastOp === 'delete' && current.existedBefore === false)) {
      map.set(key, { path, state: 'created', existedBefore: false, origin: 'transcript', evidence: ['transcript'], firstAt: at, lastAt: at, lastOp: 'create', after: null, pending: false, confidence: 'inferred' })
    } else if (current.state === 'created') {
      current.lastAt = at
      current.lastOp = 'create'
      current.evidence = [...new Set([...(current.evidence ?? []), 'transcript'])]
    } else {
      current.lastAt = at
      current.lastOp = 'write'
    }
    return
  }
  if (status === 'modified') {
    if (current === undefined) {
      map.set(key, { path, state: 'modified', existedBefore: true, origin: 'transcript', evidence: ['transcript'], firstAt: at, lastAt: at, lastOp: 'write', after: null, pending: false, confidence: 'inferred' })
    } else {
      current.lastAt = at
      current.lastOp = 'write'
      current.evidence = [...new Set([...(current.evidence ?? []), 'transcript'])]
    }
    return
  }
  if (status === 'deleted') {
    if (current?.state === 'created') {
      // The conversation created and then removed its own artifact. It is not
      // necessary to offer a second deletion for a path already absent.
      current.lastAt = at
      current.lastOp = 'delete'
      current.after = null
      return
    }
    if (current === undefined) {
      map.set(key, { path, state: 'modified', existedBefore: true, origin: 'transcript', evidence: ['transcript'], firstAt: at, lastAt: at, lastOp: 'delete', after: null, pending: false, confidence: 'inferred' })
    } else {
      current.lastAt = at
      current.lastOp = 'delete'
      current.after = null
    }
  }
}

function collectAttachments(value, out, depth = 0) {
  if (depth > 12 || value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) collectAttachments(item, out, depth + 1)
    return
  }
  if (typeof value.attachmentId === 'string' && /^sha256:[a-f0-9]{64}$/.test(value.attachmentId)) {
    const kind = typeof value.mediaType === 'string' || value.width !== undefined || value.height !== undefined ? 'image' : 'file'
    const current = out.get(value.attachmentId) ?? { attachmentId: value.attachmentId, hex: value.attachmentId.slice(7), kind, names: [], bytes: value.bytes }
    if (typeof value.name === 'string') current.names = [...new Set([...current.names, value.name])]
    if (typeof value.bytes === 'number') current.bytes = value.bytes
    if (kind === 'image') current.kind = 'image'
    out.set(value.attachmentId, current)
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'replayState' || key === 'stream') continue
    if (child !== null && typeof child === 'object') collectAttachments(child, out, depth + 1)
  }
}

function parseJsonObject(text) {
  if (typeof text !== 'string') return undefined
  const trimmed = text.trim()
  if (!trimmed.startsWith('{')) return undefined
  try { const value = JSON.parse(trimmed); return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined } catch { return undefined }
}

/**
 * @returns artifacts (path-keyed evidence), attachment references, successful
 * plugin install specifications, and the last recorded title.
 */
export function analyzeTranscript(logical) {
  const artifacts = new Map()
  const attachments = new Map()
  const pluginInstalls = []
  const calls = new Map()
  let cwd = logical.header?.cwd
  let title = ''
  const inherited = Number(logical.inheritedEventCount ?? 0)
  for (const event of logical.events ?? []) {
    if (typeof event?.seq === 'number' && event.seq < inherited) continue
    const time = event.time
    if (event.type === 'session/title' && typeof event.data?.title === 'string') title = event.data.title
    if (event.type === 'workspace-root/change' && typeof event.data?.cwd === 'string') cwd = event.data.cwd
    if (event.type === 'tool/call') {
      let args
      try { args = JSON.parse(event.data.arguments) } catch { args = undefined }
      calls.set(event.data.callId, { name: event.data.name, args: args !== null && typeof args === 'object' ? args : {}, cwd })
      continue
    }
    if (event.type !== 'tool/result') {
      // Attachments can occur in prompts, tool results, and native image results.
      collectAttachments(event.data, attachments)
      continue
    }
    collectAttachments(event.data, attachments)
    const callId = event.data.message?.toolCallId ?? event.data.message?.source?.callId
    const call = calls.get(callId)
    if (call === undefined) continue
    calls.delete(callId)
    if (event.data.error !== undefined || event.data.message?.isError === true) continue
    const text = textFromResult(event.data.message)
    const name = call.name
    const args = call.args
    if (name === 'write' && typeof args.file_path === 'string') {
      if (/\bCreated file\b/i.test(text)) touchArtifact(artifacts, args.file_path, 'created', time, event.seq, call.cwd)
      else if (/\bUpdated file\b/i.test(text)) touchArtifact(artifacts, args.file_path, 'modified', time, event.seq, call.cwd)
    } else if (name === 'edit' && typeof args.file_path === 'string' && !/error|failed/i.test(text)) {
      touchArtifact(artifacts, args.file_path, 'modified', time, event.seq, call.cwd)
    } else if (name === 'apply_patch' && typeof args.input === 'string') {
      let statuses = []
      for (const line of text.split('\n')) {
        const match = /^([AMD])\s+(.+)$/.exec(line.trim())
        if (match !== null) statuses.push([match[1], match[2].trim()])
      }
      if (statuses.length === 0 && /Success\./i.test(text)) {
        for (const line of args.input.split('\n')) {
          const add = /^\*\*\* Add File:\s*(.+)$/.exec(line)
          const update = /^\*\*\* Update File:\s*(.+)$/.exec(line)
          const remove = /^\*\*\* Delete File:\s*(.+)$/.exec(line)
          if (add !== null) statuses.push(['A', add[1]])
          else if (update !== null) statuses.push(['M', update[1]])
          else if (remove !== null) statuses.push(['D', remove[1]])
        }
      }
      for (const [status, file] of statuses) touchArtifact(artifacts, file, status === 'A' ? 'created' : status === 'M' ? 'modified' : 'deleted', time, event.seq, call.cwd)
    } else if (name === 'plugin_manager' && args.action === 'install_bundle' && typeof args.target === 'string') {
      const parsed = parseJsonObject(text)
      if (parsed !== undefined && parsed.application === 'applied') {
        pluginInstalls.push({ target: typeof parsed.target === 'string' ? parsed.target : args.target, requested: args.target, seq: event.seq, time })
      }
    }
  }
  return { artifacts, attachments, pluginInstalls, title }
}

/** Validate a content-addressed attachment digest before touching its store. */
export function hexFromAttachmentId(id) {
  const match = /^sha256:([a-f0-9]{64})$/.exec(String(id))
  return match?.[1]
}
