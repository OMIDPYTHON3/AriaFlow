const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

export function toNumber(value: string | number | undefined | null): number {
  if (value === undefined || value === null || value === '') return 0
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function optionFirst(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    BYTE_UNITS.length - 1,
  )
  const value = bytes / 1024 ** exponent
  const precision = exponent === 0 ? 0 : value >= 100 ? 0 : decimals
  return `${value.toFixed(precision)} ${BYTE_UNITS[exponent]}`
}

export function formatSpeed(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`
}

export function formatPercent(completed: number, total: number): number {
  if (total <= 0) return 0
  return clamp((completed / total) * 100, 0, 100)
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '--'
  const seconds = Math.floor(totalSeconds)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m`
  const days = Math.floor(hours / 24)
  return `${days}d ${hours % 24}h`
}

export function formatEta(remainingBytes: number, bytesPerSecond: number): string {
  if (remainingBytes <= 0) return 'Done'
  if (bytesPerSecond <= 0) return '--'
  return formatDuration(remainingBytes / bytesPerSecond)
}

export function formatDate(
  value: string | number | Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '--'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...options,
  }).format(date)
}

export function relativeTime(value: string | number | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  const deltaSeconds = Math.round((date.getTime() - Date.now()) / 1000)
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  const ranges: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
    ['second', 1],
  ]
  for (const [unit, seconds] of ranges) {
    if (Math.abs(deltaSeconds) >= seconds || unit === 'second') {
      return formatter.format(Math.round(deltaSeconds / seconds), unit)
    }
  }
  return 'now'
}

export function basename(path: string): string {
  if (!path) return ''
  const normalized = path.replace(/[\\/]+$/, '')
  const parts = normalized.split(/[\\/]/)
  return parts[parts.length - 1] || normalized
}

export function dirname(path: string): string {
  if (!path) return ''
  const normalized = path.replace(/[\\/]+$/, '')
  const index = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'))
  return index > 0 ? normalized.slice(0, index) : ''
}

export function truncateMiddle(value: string, maxLength = 56): string {
  if (value.length <= maxLength) return value
  const side = Math.floor((maxLength - 1) / 2)
  return `${value.slice(0, side)}…${value.slice(-side)}`
}

export function hostnameFromUrl(value: string): string {
  try {
    return new URL(value).hostname
  } catch {
    return value
  }
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`
}

export function extensionOf(path: string): string {
  const name = basename(path)
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export const DOWNLOAD_URI_SCHEMES = [
  'http:',
  'https:',
  'ftp:',
  'sftp:',
  'magnet:',
] as const

export function validateDownloadUri(value: string): { valid: boolean; reason?: string } {
  const trimmed = value.trim()
  if (!trimmed) return { valid: false, reason: 'URL is empty' }
  try {
    const url = new URL(trimmed)
    if (!DOWNLOAD_URI_SCHEMES.includes(url.protocol as (typeof DOWNLOAD_URI_SCHEMES)[number])) {
      return {
        valid: false,
        reason: `Unsupported protocol. Use HTTP, HTTPS, FTP, SFTP, or a magnet link.`,
      }
    }
    if (url.protocol !== 'magnet:' && !url.hostname) {
      return { valid: false, reason: 'URL is missing a host' }
    }
    return { valid: true }
  } catch {
    return { valid: false, reason: 'Enter a valid URL' }
  }
}

export function splitLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export function bytesPerSecondFromLimit(value: string): number {
  const trimmed = value.trim().toUpperCase()
  if (!trimmed || trimmed === '0') return 0
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(B|K|KB|M|MB|G|GB|T|TB)?(?:\/S)?$/)
  if (!match) return 0
  const amount = Number(match[1])
  const unit = match[2] ?? 'B'
  const multipliers: Record<string, number> = {
    B: 1,
    K: 1024,
    KB: 1024,
    M: 1024 ** 2,
    MB: 1024 ** 2,
    G: 1024 ** 3,
    GB: 1024 ** 3,
    T: 1024 ** 4,
    TB: 1024 ** 4,
  }
  return Math.round(amount * (multipliers[unit] ?? 1))
}

export function formatLimitForInput(value: string | number | undefined): string {
  const bytes = toNumber(value)
  if (!bytes) return ''
  const mb = bytes / 1024 ** 2
  return Number.isInteger(mb) ? String(mb) : mb.toFixed(1)
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  )
}
