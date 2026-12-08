import { describe, expect, it, vi } from 'vitest'
import {
  Aria2Client,
  Aria2Error,
  deriveWebSocketUrl,
  normalizeRpcUrl,
} from '../src/lib/aria2'

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response
}

describe('Aria2Client configuration and errors', () => {
  it('normalizes RPC URLs and derives the WebSocket endpoint', () => {
    expect(normalizeRpcUrl('127.0.0.1:6800')).toBe('http://127.0.0.1:6800/jsonrpc')
    expect(normalizeRpcUrl('http://host:6800/')).toBe('http://host:6800/jsonrpc')
    expect(normalizeRpcUrl('https://host/custom/rpc')).toBe('https://host/custom/rpc')
    expect(deriveWebSocketUrl('https://host:6800/jsonrpc')).toBe('wss://host:6800/jsonrpc')
    expect(() => normalizeRpcUrl('ws://host')).toThrow(Aria2Error)
  })

  it('sanitizes the secret from RPC error messages', async () => {
    const secret = 'unit-test-secret'
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        jsonrpc: '2.0',
        id: '1',
        error: { code: 1, message: `Unauthorized token:${secret}` },
      }),
    )
    const client = new Aria2Client(
      { url: 'http://127.0.0.1:6800/jsonrpc', secret },
      fetchImpl as unknown as typeof fetch,
    )
    let caught: unknown
    try {
      await client.getVersion()
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Aria2Error)
    expect((caught as Aria2Error).kind).toBe('auth')
    expect((caught as Error).message).not.toContain(secret)
  })

  it('sanitizes secrets in HTTP error responses', async () => {
    const secret = 'http-error-secret'
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        { error: { code: 1, message: `Bad token:${secret}` } },
        400,
      ),
    )
    const client = new Aria2Client(
      { url: 'http://127.0.0.1:6800/jsonrpc', secret },
      fetchImpl as unknown as typeof fetch,
    )
    let caught: unknown
    try {
      await client.getVersion()
    } catch (error) {
      caught = error
    }
    expect((caught as Error).message).not.toContain(secret)
  })

  it('reports unreachable daemons without exposing request details', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const client = new Aria2Client(
      { url: 'http://127.0.0.1:6800/jsonrpc', secret: 'hidden' },
      fetchImpl as unknown as typeof fetch,
    )
    await expect(client.getVersion()).rejects.toMatchObject({ kind: 'network', retryable: true })
  })

  it('sends Basic auth only when HTTP credentials are configured', async () => {
    let capturedHeaders: Record<string, string> = {}
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      capturedHeaders = init.headers as Record<string, string>
      return jsonResponse({ result: { version: '1.37.0', enabledFeatures: [] } })
    })
    const client = new Aria2Client(
      {
        url: 'http://127.0.0.1:6800/jsonrpc',
        httpUser: 'proxy-user',
        httpPassword: 'proxy-pass',
      },
      fetchImpl as unknown as typeof fetch,
    )
    await client.getVersion()
    expect(capturedHeaders.Authorization).toMatch(/^Basic /)
    expect(atob(capturedHeaders.Authorization.slice(6))).toBe('proxy-user:proxy-pass')
  })

  it('puts the secret inside each multicall entry, not at the top level', async () => {
    let body: { params: unknown[] } | undefined
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body)) as { params: unknown[] }
      return jsonResponse({ result: [['gid-1'], { faultCode: 1, faultString: 'failed' }] })
    })
    const client = new Aria2Client(
      { url: 'http://127.0.0.1:6800/jsonrpc', secret: 'multicall-secret' },
      fetchImpl as unknown as typeof fetch,
    )
    const results = await client.multicall([
      { method: 'aria2.addUri', params: [['https://example.com/file'], {}] },
    ])
    expect(body?.params).toHaveLength(1)
    const rawCalls = body?.params[0] as Array<{ params: unknown[] }>
    expect(rawCalls[0].params[0]).toBe('token:multicall-secret')
    expect(results[0]).toEqual({ ok: true, value: 'gid-1' })
    expect(results[1].ok).toBe(false)
  })
})
