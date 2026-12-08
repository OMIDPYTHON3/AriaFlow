import type {
  Aria2Options,
  DownloadStatus,
  FileInfo,
  GlobalStat,
  PeerInfo,
  RpcConfig,
  ServerInfo,
  VersionInfo,
} from '../types/aria2'

export type Aria2ErrorKind =
  | 'network'
  | 'timeout'
  | 'http'
  | 'auth'
  | 'rpc'
  | 'parse'
  | 'config'

export class Aria2Error extends Error {
  readonly kind: Aria2ErrorKind
  readonly code?: number
  readonly retryable: boolean

  constructor(
    message: string,
    options: { kind: Aria2ErrorKind; code?: number; retryable?: boolean },
  ) {
    super(message)
    this.name = 'Aria2Error'
    this.kind = options.kind
    this.code = options.code
    this.retryable = options.retryable ?? (options.kind === 'network' || options.kind === 'timeout')
  }
}

interface JsonRpcError {
  code: number
  message: string
}

interface JsonRpcResponse<T> {
  jsonrpc?: string
  id?: string | number
  result?: T
  error?: JsonRpcError
}

export interface MulticallCall {
  method: string
  params?: unknown[]
}

export type MulticallResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; error: Aria2Error }

const RPC_ERROR_MESSAGES: Record<string, string> = {
  '-32700': 'aria2 could not parse the request.',
  '-32600': 'aria2 rejected the request as invalid.',
  '-32601': 'This aria2 build does not support that operation.',
  '-32602': 'aria2 rejected the request parameters.',
  '-32603': 'aria2 encountered an internal error.',
  '-32000': 'aria2 rejected the request.',
}

function sanitize(value: string, secret?: string): string {
  let result = value
  if (secret) result = result.split(secret).join('••••••••')
  return result.replace(/token:[^\s,)"']+/gi, 'token:••••••••')
}

function displayEndpoint(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.search) parsed.search = '?redacted'
    return parsed.toString().replace(/\/$/, '')
  } catch {
    return 'the configured aria2 RPC endpoint'
  }
}

function basicAuthHeader(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `Basic ${btoa(binary)}`
}

export function normalizeRpcUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) throw new Aria2Error('Enter an aria2 RPC URL.', { kind: 'config' })
  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
  let url: URL
  try {
    url = new URL(withProtocol)
  } catch {
    throw new Aria2Error('The RPC URL is not valid.', { kind: 'config' })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Aria2Error('The RPC URL must use HTTP or HTTPS.', { kind: 'config' })
  }
  if (!url.pathname || url.pathname === '/') url.pathname = '/jsonrpc'
  url.hash = ''
  url.username = ''
  url.password = ''
  return url.toString().replace(/\/$/, '')
}

export function deriveWebSocketUrl(rpcUrl: string): string {
  try {
    const url = new URL(normalizeRpcUrl(rpcUrl))
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    return url.toString().replace(/\/$/, '')
  } catch {
    return ''
  }
}

export function rpcHostLabel(rpcUrl: string): string {
  try {
    const url = new URL(normalizeRpcUrl(rpcUrl))
    return url.host
  } catch {
    return 'aria2 RPC'
  }
}

export class Aria2Client {
  private readonly url: string
  private readonly wsUrl: string
  private readonly secret?: string
  private readonly httpUser?: string
  private readonly httpPassword?: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private nextId = 1

  constructor(config: RpcConfig, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)) {
    this.url = normalizeRpcUrl(config.url)
    this.wsUrl = config.wsUrl || deriveWebSocketUrl(this.url)
    this.secret = config.secret?.trim() || undefined
    this.httpUser = config.httpUser?.trim() || undefined
    this.httpPassword = config.httpPassword || undefined
    this.timeoutMs = config.timeoutMs ?? 15_000
    this.fetchImpl = fetchImpl
  }

  get endpoint(): string {
    return this.url
  }

  get webSocketEndpoint(): string {
    return this.wsUrl
  }

  private async request<T>(method: string, params: unknown[] = [], injectToken = true): Promise<T> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    const rpcParams = injectToken && this.secret ? [`token:${this.secret}`, ...params] : params
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.httpUser) {
      headers.Authorization = basicAuthHeader(this.httpUser, this.httpPassword ?? '')
    }

    let response: Response
    try {
      response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `ariaflow-${this.nextId++}`,
          method,
          params: rpcParams,
        }),
        signal: controller.signal,
        cache: 'no-store',
      })
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Aria2Error('aria2 did not respond in time.', {
          kind: 'timeout',
          retryable: true,
        })
      }
      throw new Aria2Error(
        `Cannot reach aria2 at ${displayEndpoint(this.url)}. Check that aria2 is running, the RPC URL is correct, and CORS is allowed.`,
        { kind: 'network', retryable: true },
      )
    } finally {
      clearTimeout(timeout)
    }

    if (!response.ok) {
      let rpcDetail = ''
      let rpcCode: number | undefined
      try {
        const errorPayload = (await response.json()) as JsonRpcResponse<unknown>
        if (errorPayload.error) {
          rpcCode = errorPayload.error.code
          const rawMessage = errorPayload.error.message || ''
          if (/unauthor/i.test(rawMessage)) {
            rpcDetail = 'aria2 rejected the RPC credentials. Check the secret token or HTTP authentication.'
          } else {
            rpcDetail =
              RPC_ERROR_MESSAGES[String(rpcCode)] ||
              sanitize(rawMessage, this.secret) ||
              ''
          }
        }
      } catch {
        // The HTTP error body was not JSON-RPC.
      }
      if (response.status === 401 || response.status === 403 || /credentials/i.test(rpcDetail)) {
        throw new Aria2Error(
          rpcDetail || 'aria2 rejected the RPC credentials. Check the secret token or HTTP authentication.',
          { kind: 'auth', code: rpcCode },
        )
      }
      if (response.status === 404) {
        throw new Aria2Error(
          'The RPC endpoint was not found. Check the RPC URL path (usually /jsonrpc).',
          { kind: 'http' },
        )
      }
      throw new Aria2Error(
        rpcDetail || `aria2 RPC returned HTTP ${response.status}.`,
        {
          kind: 'http',
          code: rpcCode,
          retryable: response.status >= 500,
        },
      )
    }

    let payload: JsonRpcResponse<T>
    try {
      payload = (await response.json()) as JsonRpcResponse<T>
    } catch {
      throw new Aria2Error('aria2 returned an unreadable RPC response.', {
        kind: 'parse',
      })
    }

    if (payload.error) {
      const code = payload.error.code
      const rawMessage = payload.error.message || ''
      const unauthorized = /unauthor/i.test(rawMessage)
      const message = unauthorized
        ? 'aria2 rejected the secret token. Check it in Connection settings.'
        : RPC_ERROR_MESSAGES[String(code)] ||
          sanitize(rawMessage, this.secret) ||
          'aria2 rejected the request.'
      throw new Aria2Error(message, {
        kind: unauthorized ? 'auth' : 'rpc',
        code,
      })
    }

    if (payload.result === undefined) {
      throw new Aria2Error('aria2 returned an empty RPC response.', { kind: 'parse' })
    }
    return payload.result
  }

  async getVersion(): Promise<VersionInfo> {
    return this.request<VersionInfo>('aria2.getVersion')
  }

  async getGlobalStat(): Promise<GlobalStat> {
    return this.request<GlobalStat>('aria2.getGlobalStat')
  }

  async getGlobalOption(): Promise<Aria2Options> {
    return this.request<Aria2Options>('aria2.getGlobalOption')
  }

  async changeGlobalOption(options: Aria2Options): Promise<void> {
    await this.request<string>('aria2.changeGlobalOption', [options])
  }

  async tellActive(keys?: string[]): Promise<DownloadStatus[]> {
    return this.request<DownloadStatus[]>(
      'aria2.tellActive',
      keys && keys.length > 0 ? [keys] : [],
    )
  }

  async tellWaiting(offset = 0, num = 1000, keys?: string[]): Promise<DownloadStatus[]> {
    return this.request<DownloadStatus[]>('aria2.tellWaiting', [
      Math.max(0, offset),
      Math.max(0, num),
      ...(keys && keys.length > 0 ? [keys] : []),
    ])
  }

  async tellStopped(offset = 0, num = 1000, keys?: string[]): Promise<DownloadStatus[]> {
    return this.request<DownloadStatus[]>('aria2.tellStopped', [
      Math.max(0, offset),
      Math.max(0, num),
      ...(keys && keys.length > 0 ? [keys] : []),
    ])
  }

  async tellStatus(gid: string, keys?: string[]): Promise<DownloadStatus> {
    return this.request<DownloadStatus>(
      'aria2.tellStatus',
      keys && keys.length > 0 ? [gid, keys] : [gid],
    )
  }

  async getFiles(gid: string): Promise<FileInfo[]> {
    return this.request<FileInfo[]>('aria2.getFiles', [gid])
  }

  async getPeers(gid: string): Promise<Record<string, PeerInfo>> {
    return this.request<Record<string, PeerInfo>>('aria2.getPeers', [gid])
  }

  async getServers(gid: string): Promise<ServerInfo[]> {
    return this.request<ServerInfo[]>('aria2.getServers', [gid])
  }

  async getUris(gid: string): Promise<Array<{ uri: string; status: string }>> {
    return this.request<Array<{ uri: string; status: string }>>('aria2.getUris', [gid])
  }

  async getOption(gid: string): Promise<Aria2Options> {
    return this.request<Aria2Options>('aria2.getOption', [gid])
  }

  async changeOption(gid: string, options: Aria2Options): Promise<void> {
    await this.request<string>('aria2.changeOption', [gid, options])
  }

  async addUri(
    uris: string[],
    options: Aria2Options = {},
    position?: number,
  ): Promise<string> {
    const params: unknown[] = [uris]
    if (Object.keys(options).length > 0 || position !== undefined) params.push(options)
    if (position !== undefined) params.push(position)
    return this.request<string>('aria2.addUri', params)
  }

  async addTorrent(
    base64: string,
    uris: string[] = [],
    options: Aria2Options = {},
    position?: number,
  ): Promise<string> {
    const params: unknown[] = [base64, uris]
    if (Object.keys(options).length > 0 || position !== undefined) params.push(options)
    if (position !== undefined) params.push(position)
    return this.request<string>('aria2.addTorrent', params)
  }

  async addMetalink(
    base64: string,
    options: Aria2Options = {},
    position?: number,
  ): Promise<string[]> {
    const params: unknown[] = [base64]
    if (Object.keys(options).length > 0 || position !== undefined) params.push(options)
    if (position !== undefined) params.push(position)
    const result = await this.request<string[] | string>('aria2.addMetalink', params)
    return Array.isArray(result) ? result : [result]
  }

  async pause(gid: string): Promise<string> {
    return this.request<string>('aria2.pause', [gid])
  }

  async forcePause(gid: string): Promise<string> {
    return this.request<string>('aria2.forcePause', [gid])
  }

  async pauseAll(): Promise<void> {
    await this.request<string>('aria2.pauseAll')
  }

  async unpause(gid: string): Promise<string> {
    return this.request<string>('aria2.unpause', [gid])
  }

  async unpauseAll(): Promise<void> {
    await this.request<string>('aria2.unpauseAll')
  }

  async remove(gid: string): Promise<string> {
    return this.request<string>('aria2.remove', [gid])
  }

  async forceRemove(gid: string): Promise<string> {
    return this.request<string>('aria2.forceRemove', [gid])
  }

  async removeDownloadResult(gid: string): Promise<void> {
    await this.request<string>('aria2.removeDownloadResult', [gid])
  }

  async purgeDownloadResult(): Promise<void> {
    await this.request<string>('aria2.purgeDownloadResult')
  }

  async changePosition(gid: string, position: number, how: 'POS_SET' | 'POS_CUR' | 'POS_END'): Promise<number> {
    return this.request<number>('aria2.changePosition', [gid, position, how])
  }

  async saveSession(): Promise<void> {
    await this.request<string>('aria2.saveSession')
  }

  async listMethods(): Promise<string[]> {
    return this.request<string[]>('system.listMethods')
  }

  async listNotifications(): Promise<string[]> {
    return this.request<string[]>('system.listNotifications')
  }

  async multicall(calls: MulticallCall[]): Promise<Array<MulticallResult>> {
    if (calls.length === 0) return []
    const token = this.secret ? [`token:${this.secret}`] : []
    const raw = calls.map((call) => ({
      methodName: call.method,
      params: [...token, ...(call.params ?? [])],
    }))
    const results = await this.request<unknown[]>('system.multicall', [raw], false)
    return results.map((entry) => {
      if (Array.isArray(entry)) {
        return { ok: true, value: entry[0] }
      }
      if (entry && typeof entry === 'object') {
        const fault = entry as { faultCode?: number; faultString?: string; code?: number; message?: string }
        return {
          ok: false,
          error: new Aria2Error(
            sanitize(fault.faultString || fault.message || 'aria2 rejected the operation.', this.secret),
            { kind: 'rpc', code: fault.faultCode ?? fault.code },
          ),
        }
      }
      return { ok: true, value: entry }
    })
  }
}

export function isAria2Error(error: unknown): error is Aria2Error {
  return error instanceof Aria2Error
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}
