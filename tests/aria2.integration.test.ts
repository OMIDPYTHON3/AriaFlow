// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Aria2Client, Aria2Error } from '../src/lib/aria2'

const ARIA2C = '/usr/bin/aria2c'
const aria2Available = existsSync(ARIA2C)

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function bencode(value: unknown): Buffer {
  if (typeof value === 'number') return Buffer.from(`i${value}e`)
  if (typeof value === 'string') return Buffer.concat([Buffer.from(String(Buffer.byteLength(value))), Buffer.from(':'), Buffer.from(value)])
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(`${value.length}:`), value])
  if (Array.isArray(value)) return Buffer.concat([Buffer.from('l'), ...value.map(bencode), Buffer.from('e')])
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
    return Buffer.concat([
      Buffer.from('d'),
      ...entries.flatMap(([key, item]) => [bencode(key), bencode(item)]),
      Buffer.from('e'),
    ])
  }
  throw new Error('Unsupported bencode value')
}

describe.skipIf(!aria2Available)('Aria2Client against a real aria2 daemon', () => {
  const secret = 'integration-test-secret'
  const badSecret = 'wrong-integration-secret'
  let daemon: ChildProcess | undefined
  let server: Server | undefined
  let client: Aria2Client
  let baseUrl = ''
  let downloadDir = ''
  let port = 0
  const createdGids = new Set<string>()

  beforeAll(async () => {
    downloadDir = mkdtempSync(join(tmpdir(), 'ariaflow-aria2-'))
    port = 18000 + Math.floor(Math.random() * 1000)
    const fileData = Buffer.alloc(256 * 1024, 0x61)
    const slowChunks = 80

    server = createServer((request, response) => {
      if (request.url?.startsWith('/slow.bin')) {
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(16 * 1024 * slowChunks),
          'Accept-Ranges': 'none',
        })
        let sent = 0
        const timer = setInterval(() => {
          if (sent >= slowChunks) {
            clearInterval(timer)
            response.end()
            return
          }
          response.write(Buffer.alloc(16 * 1024, 0x62))
          sent += 1
        }, 80)
        request.on('close', () => clearInterval(timer))
        return
      }
      const body = fileData
      const range = request.headers.range
      if (range) {
        const match = /bytes=(\d+)-(\d*)/.exec(range)
        const start = Number(match?.[1] ?? 0)
        const end = match?.[2] ? Number(match[2]) : body.length - 1
        response.writeHead(206, {
          'Content-Type': 'application/octet-stream',
          'Content-Range': `bytes ${start}-${end}/${body.length}`,
          'Content-Length': String(end - start + 1),
          'Accept-Ranges': 'bytes',
        })
        response.end(body.subarray(start, end + 1))
        return
      }
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(body.length),
        'Accept-Ranges': 'bytes',
      })
      response.end(body)
    })
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No test server address')
    baseUrl = `http://127.0.0.1:${address.port}`

    daemon = spawn(
      ARIA2C,
      [
        '--enable-rpc',
        '--rpc-listen-all=false',
        `--rpc-listen-port=${port}`,
        `--rpc-secret=${secret}`,
        '--rpc-allow-origin-all=true',
        `--dir=${downloadDir}`,
        '--max-concurrent-downloads=2',
        '--no-conf',
        '--quiet',
        '--disable-ipv6=true',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    )
    daemon.stderr?.on('data', () => {
      // aria2 diagnostics are intentionally not printed: they can include request details.
    })

    client = new Aria2Client({
      url: `http://127.0.0.1:${port}/jsonrpc`,
      secret,
      timeoutMs: 5000,
    })

    const deadline = Date.now() + 12_000
    while (Date.now() < deadline) {
      try {
        await client.getVersion()
        break
      } catch {
        await sleep(150)
      }
    }
  }, 20_000)

  afterAll(async () => {
    try {
      if (daemon && !daemon.killed) {
        for (const gid of createdGids) {
          try {
            await client.remove(gid)
          } catch {
            // Already finished or removed.
          }
          try {
            try { await client.removeDownloadResult(gid) } catch { /* removal is asynchronous */ }
          } catch {
            // Nothing to clear.
          }
        }
      }
      await client?.purgeDownloadResult()
    } catch {
      // Daemon may already be shutting down.
    }
    daemon?.kill('SIGTERM')
    await new Promise<void>((resolve) => server?.close(() => resolve()))
    if (downloadDir) rmSync(downloadDir, { recursive: true, force: true })
  })

  it('connects, authenticates, and reports version and global state', async () => {
    const version = await client.getVersion()
    expect(version.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(Array.isArray(version.enabledFeatures)).toBe(true)
    const stat = await client.getGlobalStat()
    expect(stat).toHaveProperty('downloadSpeed')
    const options = await client.getGlobalOption()
    expect(options).toHaveProperty('dir')
  })

  it('rejects a wrong secret without leaking it', async () => {
    const badClient = new Aria2Client({
      url: `http://127.0.0.1:${port}/jsonrpc`,
      secret: badSecret,
      timeoutMs: 5000,
    })
    let caught: unknown
    try {
      await badClient.getVersion()
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Aria2Error)
    expect((caught as Error).message).not.toContain(badSecret)
  })

  it('changes safe global options', async () => {
    const original = await client.getGlobalOption()
    await client.changeGlobalOption({ 'max-overall-download-limit': '1048576' })
    const updated = await client.getGlobalOption()
    expect(updated['max-overall-download-limit']).toBe('1048576')
    await client.changeGlobalOption({
      'max-overall-download-limit': String(original['max-overall-download-limit'] ?? '0'),
    })
  })

  it('adds, pauses, resumes, and removes a download', async () => {
    const gid = await client.addUri([`${baseUrl}/slow.bin`], {
      dir: downloadDir,
      'max-download-limit': '64K',
    })
    createdGids.add(gid)
    let status
    const deadline = Date.now() + 8000
    while (Date.now() < deadline) {
      status = await client.tellStatus(gid)
      if (status.status === 'active') break
      await sleep(100)
    }
    expect(status?.status).toBe('active')
    await client.pause(gid)
    await sleep(250)
    const paused = await client.tellStatus(gid)
    expect(['paused', 'waiting']).toContain(paused.status)
    await client.changeOption(gid, { 'max-download-limit': '128K' })
    const options = await client.getOption(gid)
    expect(options['max-download-limit']).toBe('131072')
    await client.unpause(gid)
    await sleep(200)
    await client.remove(gid)
    createdGids.delete(gid)
    await client.removeDownloadResult(gid)
  })

  it('lists and reorders the waiting queue', async () => {
    const gidA = await client.addUri([`${baseUrl}/file.bin?queue=a`], { dir: downloadDir, pause: 'true' })
    const gidB = await client.addUri([`${baseUrl}/file.bin?queue=b`], { dir: downloadDir, pause: 'true' })
    createdGids.add(gidA)
    createdGids.add(gidB)
    const waiting = await client.tellWaiting(0, 100)
    const ids = waiting.map((item) => item.gid)
    expect(ids).toContain(gidA)
    expect(ids).toContain(gidB)
    await client.changePosition(gidB, 0, 'POS_SET')
    const reordered = await client.tellWaiting(0, 100)
    expect(reordered[0].gid).toBe(gidB)
    await client.remove(gidA)
    await client.remove(gidB)
    createdGids.delete(gidA)
    createdGids.delete(gidB)
  })

  it('adds multiple URI tasks through system.multicall', async () => {
    const results = await client.multicall([
      {
        method: 'aria2.addUri',
        params: [[`${baseUrl}/file.bin?multi=1`], { dir: downloadDir, pause: 'true' }],
      },
      {
        method: 'aria2.addUri',
        params: [[`${baseUrl}/file.bin?multi=2`], { dir: downloadDir, pause: 'true' }],
      },
    ])
    expect(results).toHaveLength(2)
    for (const result of results) {
      expect(result.ok).toBe(true)
      if (result.ok && typeof result.value === 'string') createdGids.add(result.value)
    }
    const ids = results.flatMap((result) => (result.ok && typeof result.value === 'string' ? [result.value] : []))
    for (const gid of ids) {
      await client.remove(gid)
      createdGids.delete(gid)
      try { await client.removeDownloadResult(gid) } catch { /* removal is asynchronous */ }
    }
  })

  it('force-starts a paused download through a multicall', async () => {
    const gid = await client.addUri([`${baseUrl}/file.bin?force=1`], {
      dir: downloadDir,
      pause: 'true',
    })
    createdGids.add(gid)
    const results = await client.multicall([
      { method: 'aria2.unpause', params: [gid] },
      { method: 'aria2.changePosition', params: [gid, 0, 'POS_SET'] },
    ])
    expect(results[0].ok).toBe(true)
    expect(results[1].ok).toBe(true)
    await client.remove(gid)
    createdGids.delete(gid)
  })

  it('normalizes successful and failed system.multicall entries', async () => {
    const results = await client.multicall([
      { method: 'aria2.tellStatus', params: ['0000000000000000'] },
      { method: 'aria2.getVersion' },
    ])
    expect(results).toHaveLength(2)
    expect(results[0].ok).toBe(false)
    expect(results[1].ok).toBe(true)
    if (!results[0].ok) expect(results[0].error.message).not.toContain(secret)
    if (results[1].ok) expect((results[1].value as { version: string }).version).toMatch(/^\d+\./)
  })

  it('accepts a torrent and exposes files', async () => {
    const torrentData = Buffer.alloc(32 * 1024, 0x63)
    const pieceHash = createHash('sha1').update(torrentData).digest()
    const torrent = bencode({
      announce: `${baseUrl}/announce`,
      info: {
        name: 'integration-torrent.bin',
        length: torrentData.length,
        'piece length': 32768,
        pieces: pieceHash,
      },
      'url-list': Buffer.from(`${baseUrl}/file.bin`),
    })
    const gid = await client.addTorrent(torrent.toString('base64'), [], {
      dir: downloadDir,
      pause: 'true',
    })
    createdGids.add(gid)
    const status = await client.tellStatus(gid)
    expect(status.bittorrent).toBeDefined()
    expect(status.files.length).toBeGreaterThan(0)
    const peers = await client.getPeers(gid)
    expect(typeof peers).toBe('object')
    await client.changeOption(gid, { 'select-file': '1' })
    const changed = await client.getOption(gid)
    expect(changed['select-file']).toBe('1')
    await client.remove(gid)
    createdGids.delete(gid)
    // aria2 finalizes removals asynchronously; afterAll purges results.
  })

  it('accepts Metalink when aria2 reports support', async () => {
    const version = await client.getVersion()
    if (!version.enabledFeatures.some((feature) => feature.toLowerCase() === 'metalink')) {
      return
    }
    const metalink = `<?xml version="1.0" encoding="UTF-8"?>
<metalink xmlns="urn:ietf:params:xml:ns:metalink">
  <file name="metalink-integration.bin">
    <size>262144</size>
    <url priority="1">${baseUrl}/file.bin</url>
  </file>
</metalink>`
    const gids = await client.addMetalink(Buffer.from(metalink).toString('base64'), {
      dir: downloadDir,
      pause: 'true',
    })
    expect(gids.length).toBeGreaterThan(0)
    const gid = gids[0]
    createdGids.add(gid)
    const status = await client.tellStatus(gid)
    expect(status.gid).toBe(gid)
    await client.remove(gid)
    createdGids.delete(gid)
    // aria2 finalizes removals asynchronously; afterAll purges results.
  })

  it('opens the aria2 WebSocket endpoint and receives a notification', async () => {
    const socket = new WebSocket(client.webSocketEndpoint)
    const messages: string[] = []
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('WebSocket open timed out')), 5000)
        socket.onopen = () => {
          clearTimeout(timer)
          resolve()
        }
        socket.onerror = () => {
          clearTimeout(timer)
          reject(new Error('WebSocket failed to open'))
        }
      })
      socket.onmessage = (event) => messages.push(String(event.data))
      const gid = await client.addUri([`${baseUrl}/file.bin?ws=1`], { dir: downloadDir })
      createdGids.add(gid)
      const deadline = Date.now() + 5000
      while (messages.length === 0 && Date.now() < deadline) await sleep(100)
      expect(messages.length).toBeGreaterThan(0)
      expect(messages.join('')).toContain('aria2.')
      await client.remove(gid)
      createdGids.delete(gid)
      try { await client.removeDownloadResult(gid) } catch { /* removal is asynchronous */ }
    } finally {
      socket.close()
    }
  }, 15_000)
})
