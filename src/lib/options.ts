import type { Aria2Options } from '../types/aria2'
import type { DownloadDefaults } from '../types/settings'
import { bytesPerSecondFromLimit, splitLines } from './format'

export interface AddOptionOverrides {
  dir?: string
  out?: string
  split?: number
  maxConnections?: number
  maxDownloadLimit?: string
  maxUploadLimit?: string
  maxTries?: number
  retryWait?: number
  timeout?: number
  connectTimeout?: number
  headerLines?: string
  cookie?: string
  userAgent?: string
  referer?: string
  httpUser?: string
  httpPassword?: string
  checksum?: string
  selectFile?: string
  pause?: boolean
  seedRatio?: string
  seedTime?: string
  btMaxPeers?: number
}

export function parseHeaderLines(value: string): string[] {
  const headers: string[] = []
  for (const line of splitLines(value)) {
    const colon = line.indexOf(':')
    if (colon <= 0) throw new Error(`Invalid header "${line}". Use Name: value.`)
    const name = line.slice(0, colon).trim()
    const headerValue = line.slice(colon + 1).trim()
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(name)) {
      throw new Error(`Invalid header name "${name}".`)
    }
    if (/[\r\n]/.test(headerValue)) throw new Error('Header values cannot contain line breaks.')
    headers.push(`${name}: ${headerValue}`)
  }
  return headers
}

function optionNumber(value: number | undefined): string | undefined {
  return value && value > 0 ? String(Math.floor(value)) : undefined
}

function limitOption(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined
  const bytes = bytesPerSecondFromLimit(value)
  return bytes > 0 ? String(bytes) : undefined
}

function assign(options: Aria2Options, key: string, value: string | undefined): void {
  if (value !== undefined && value !== '') options[key] = value
}

export function buildAddOptions(
  defaults: DownloadDefaults,
  overrides: AddOptionOverrides = {},
): Aria2Options {
  const options: Aria2Options = {}
  const merged = {
    dir: overrides.dir ?? defaults.dir,
    split: overrides.split ?? defaults.split,
    maxConnections: overrides.maxConnections ?? defaults.maxConnections,
    maxDownloadLimit: overrides.maxDownloadLimit ?? defaults.maxDownloadLimit,
    maxUploadLimit: overrides.maxUploadLimit ?? defaults.maxUploadLimit,
    maxTries: overrides.maxTries ?? defaults.maxTries,
    retryWait: overrides.retryWait ?? defaults.retryWait,
    timeout: overrides.timeout ?? defaults.timeout,
    connectTimeout: overrides.connectTimeout ?? defaults.connectTimeout,
    userAgent: overrides.userAgent ?? defaults.userAgent,
    referer: overrides.referer ?? defaults.referer,
    headerLines: overrides.headerLines ?? defaults.headers,
    cookie: overrides.cookie ?? defaults.cookie,
    httpUser: overrides.httpUser ?? defaults.httpUser,
    httpPassword: overrides.httpPassword ?? defaults.httpPassword,
    checksum: overrides.checksum ?? defaults.checksum,
    seedRatio: overrides.seedRatio ?? defaults.seedRatio,
    seedTime: overrides.seedTime ?? defaults.seedTime,
    btMaxPeers: overrides.btMaxPeers ?? defaults.btMaxPeers,
  }

  assign(options, 'dir', merged.dir.trim() || undefined)
  assign(options, 'split', optionNumber(merged.split))
  assign(options, 'max-connection-per-server', optionNumber(merged.maxConnections))
  assign(options, 'max-download-limit', limitOption(merged.maxDownloadLimit))
  assign(options, 'max-upload-limit', limitOption(merged.maxUploadLimit))
  assign(options, 'max-tries', optionNumber(merged.maxTries))
  assign(options, 'retry-wait', optionNumber(merged.retryWait))
  assign(options, 'timeout', optionNumber(merged.timeout))
  assign(options, 'connect-timeout', optionNumber(merged.connectTimeout))
  assign(options, 'user-agent', merged.userAgent.trim() || undefined)
  assign(options, 'referer', merged.referer.trim() || undefined)
  assign(options, 'http-user', merged.httpUser.trim() || undefined)
  assign(options, 'http-passwd', merged.httpPassword || undefined)
  assign(options, 'checksum', merged.checksum.trim() || undefined)
  assign(options, 'seed-ratio', merged.seedRatio.trim() || undefined)
  assign(options, 'seed-time', merged.seedTime.trim() || undefined)
  assign(options, 'bt-max-peers', optionNumber(merged.btMaxPeers))
  assign(options, 'out', overrides.out?.trim() || undefined)
  assign(options, 'select-file', overrides.selectFile?.trim() || undefined)
  if (overrides.pause) options.pause = 'true'

  const headers = parseHeaderLines(merged.headerLines)
  if (merged.cookie.trim() && !headers.some((header) => /^cookie:/i.test(header))) {
    if (/[\r\n]/.test(merged.cookie)) throw new Error('Cookie values cannot contain line breaks.')
    headers.push(`Cookie: ${merged.cookie.trim()}`)
  }
  if (headers.length > 0) options.header = headers

  return options
}

export const PER_DOWNLOAD_EDITABLE_OPTIONS = [
  'max-download-limit',
  'max-upload-limit',
  'max-connection-per-server',
  'split',
  'max-tries',
  'retry-wait',
  'timeout',
  'connect-timeout',
  'bt-max-peers',
  'seed-ratio',
  'seed-time',
] as const

export type PerDownloadEditableOption = (typeof PER_DOWNLOAD_EDITABLE_OPTIONS)[number]

export function pickEditableOptions(options: Partial<Record<PerDownloadEditableOption, string>>): Aria2Options {
  const result: Aria2Options = {}
  for (const key of PER_DOWNLOAD_EDITABLE_OPTIONS) {
    const value = options[key]
    if (value !== undefined && value.trim() !== '') result[key] = value.trim()
  }
  return result
}

export const SAFE_RETRY_OPTIONS = new Set([
  'dir',
  'out',
  'split',
  'max-connection-per-server',
  'max-download-limit',
  'max-upload-limit',
  'max-tries',
  'retry-wait',
  'timeout',
  'connect-timeout',
  'header',
  'user-agent',
  'referer',
  'http-user',
  'http-passwd',
  'checksum',
  'seed-ratio',
  'seed-time',
  'bt-max-peers',
  'select-file',
])

export function pickSafeRetryOptions(options: Aria2Options): Aria2Options {
  const result: Aria2Options = {}
  for (const [key, value] of Object.entries(options)) {
    if (!SAFE_RETRY_OPTIONS.has(key)) continue
    if (key === 'select-file') continue
    if (key === 'http-passwd' && !value) continue
    result[key] = value
  }
  return result
}

export const SAFE_GLOBAL_OPTIONS = new Set([
  'max-overall-download-limit',
  'max-overall-upload-limit',
  'max-concurrent-downloads',
])

export function pickSafeGlobalOptions(options: Aria2Options): Aria2Options {
  return Object.fromEntries(
    Object.entries(options).filter(([key]) => SAFE_GLOBAL_OPTIONS.has(key)),
  )
}

export function isSensitiveOption(key: string): boolean {
  return /passwd|password|secret|token|authorization|cookie/i.test(key)
}

export function maskOptionValue(key: string, value: string): string {
  if (isSensitiveOption(key)) return value ? '••••••••' : ''
  if (key === 'header') {
    return value.replace(
      /^(authorization|cookie|proxy-authorization)\s*:\s*.*$/gim,
      '$1: ••••••••',
    )
  }
  return value
}
