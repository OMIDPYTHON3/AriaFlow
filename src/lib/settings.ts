import type {
  AppSettings,
  ConnectionSettings,
  DownloadDefaults,
  Preferences,
} from '../types/settings'

const SETTINGS_KEY = 'ariaflow.settings.v1'
const SESSION_SECRET_KEY = 'ariaflow.connection.secret.session'
const PERSISTENT_SECRET_KEY = 'ariaflow.connection.secret.persistent'
const SESSION_HTTP_PASSWORD_KEY = 'ariaflow.connection.http-password.session'
const PERSISTENT_HTTP_PASSWORD_KEY = 'ariaflow.connection.http-password.persistent'

export const DEFAULT_CONNECTION: ConnectionSettings = {
  rpcUrl: 'http://127.0.0.1:6800/jsonrpc',
  wsUrl: '',
  secret: '',
  httpUser: '',
  httpPassword: '',
  rememberSecret: false,
  useWebSocket: true,
  requestTimeoutMs: 15_000,
}

export const DEFAULT_DOWNLOAD_DEFAULTS: DownloadDefaults = {
  dir: '',
  split: 0,
  maxConnections: 0,
  maxDownloadLimit: '',
  maxUploadLimit: '',
  maxTries: 0,
  retryWait: 0,
  timeout: 0,
  connectTimeout: 0,
  userAgent: '',
  referer: '',
  headers: '',
  cookie: '',
  httpUser: '',
  httpPassword: '',
  seedRatio: '',
  seedTime: '',
  btMaxPeers: 0,
  checksum: '',
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'dark',
  compactRows: false,
  confirmRemovals: true,
  autoClipboard: false,
  showSpeedGraph: true,
  reduceMotion: false,
  defaultHistoryFilter: 'all',
}

export const DEFAULT_SETTINGS: AppSettings = {
  version: 1,
  connection: DEFAULT_CONNECTION,
  defaults: DEFAULT_DOWNLOAD_DEFAULTS,
  preferences: DEFAULT_PREFERENCES,
}

function readJson<T>(storage: Storage | undefined, key: string): T | undefined {
  if (!storage) return undefined
  try {
    const raw = storage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : undefined
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function mergeConnection(value: unknown): ConnectionSettings {
  if (!isRecord(value)) return { ...DEFAULT_CONNECTION }
  return {
    rpcUrl: stringValue(value.rpcUrl, DEFAULT_CONNECTION.rpcUrl),
    wsUrl: stringValue(value.wsUrl, DEFAULT_CONNECTION.wsUrl),
    secret: '',
    httpUser: stringValue(value.httpUser, ''),
    httpPassword: '',
    rememberSecret: booleanValue(value.rememberSecret, false),
    useWebSocket: booleanValue(value.useWebSocket, true),
    requestTimeoutMs: Math.min(
      120_000,
      Math.max(2_000, numberValue(value.requestTimeoutMs, DEFAULT_CONNECTION.requestTimeoutMs)),
    ),
  }
}

function mergeDefaults(value: unknown): DownloadDefaults {
  if (!isRecord(value)) return { ...DEFAULT_DOWNLOAD_DEFAULTS }
  return {
    dir: stringValue(value.dir, ''),
    split: Math.max(0, numberValue(value.split, 0)),
    maxConnections: Math.max(0, numberValue(value.maxConnections, 0)),
    maxDownloadLimit: stringValue(value.maxDownloadLimit, ''),
    maxUploadLimit: stringValue(value.maxUploadLimit, ''),
    maxTries: Math.max(0, numberValue(value.maxTries, 0)),
    retryWait: Math.max(0, numberValue(value.retryWait, 0)),
    timeout: Math.max(0, numberValue(value.timeout, 0)),
    connectTimeout: Math.max(0, numberValue(value.connectTimeout, 0)),
    userAgent: stringValue(value.userAgent, ''),
    referer: stringValue(value.referer, ''),
    headers: stringValue(value.headers, ''),
    cookie: stringValue(value.cookie, ''),
    httpUser: stringValue(value.httpUser, ''),
    httpPassword: stringValue(value.httpPassword, ''),
    seedRatio: stringValue(value.seedRatio, ''),
    seedTime: stringValue(value.seedTime, ''),
    btMaxPeers: Math.max(0, numberValue(value.btMaxPeers, 0)),
    checksum: stringValue(value.checksum, ''),
  }
}

function mergePreferences(value: unknown): Preferences {
  if (!isRecord(value)) return { ...DEFAULT_PREFERENCES }
  const theme =
    value.theme === 'light' || value.theme === 'dark' || value.theme === 'system'
      ? value.theme
      : DEFAULT_PREFERENCES.theme
  const historyFilter =
    value.defaultHistoryFilter === 'complete' ||
    value.defaultHistoryFilter === 'error' ||
    value.defaultHistoryFilter === 'removed'
      ? value.defaultHistoryFilter
      : 'all'
  return {
    theme,
    compactRows: booleanValue(value.compactRows, DEFAULT_PREFERENCES.compactRows),
    confirmRemovals: booleanValue(value.confirmRemovals, DEFAULT_PREFERENCES.confirmRemovals),
    autoClipboard: booleanValue(value.autoClipboard, DEFAULT_PREFERENCES.autoClipboard),
    showSpeedGraph: booleanValue(value.showSpeedGraph, DEFAULT_PREFERENCES.showSpeedGraph),
    reduceMotion: booleanValue(value.reduceMotion, DEFAULT_PREFERENCES.reduceMotion),
    defaultHistoryFilter: historyFilter,
  }
}

function readSecret(remember: boolean): { secret: string; httpPassword: string } {
  if (typeof window === 'undefined') return { secret: '', httpPassword: '' }
  const persistent = remember
  const secret = persistent
    ? window.localStorage.getItem(PERSISTENT_SECRET_KEY)
    : window.sessionStorage.getItem(SESSION_SECRET_KEY)
  const httpPassword = persistent
    ? window.localStorage.getItem(PERSISTENT_HTTP_PASSWORD_KEY)
    : window.sessionStorage.getItem(SESSION_HTTP_PASSWORD_KEY)
  return { secret: secret ?? '', httpPassword: httpPassword ?? '' }
}

export function loadSettings(storage?: Storage): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS
  const local = storage ?? window.localStorage
  const stored = readJson<unknown>(local, SETTINGS_KEY)
  const record = isRecord(stored) ? stored : {}
  const connection = mergeConnection(record.connection)
  const secrets = readSecret(connection.rememberSecret)
  return {
    version: 1,
    connection: { ...connection, ...secrets },
    defaults: mergeDefaults(record.defaults),
    preferences: mergePreferences(record.preferences),
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return
  const sanitized: AppSettings = {
    ...settings,
    connection: {
      ...settings.connection,
      secret: '',
      httpPassword: '',
    },
  }
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized))

  const remember = settings.connection.rememberSecret
  const target = remember ? window.localStorage : window.sessionStorage
  const other = remember ? window.sessionStorage : window.localStorage
  if (settings.connection.secret) {
    target.setItem(remember ? PERSISTENT_SECRET_KEY : SESSION_SECRET_KEY, settings.connection.secret)
  } else {
    target.removeItem(remember ? PERSISTENT_SECRET_KEY : SESSION_SECRET_KEY)
  }
  if (settings.connection.httpPassword) {
    target.setItem(
      remember ? PERSISTENT_HTTP_PASSWORD_KEY : SESSION_HTTP_PASSWORD_KEY,
      settings.connection.httpPassword,
    )
  } else {
    target.removeItem(remember ? PERSISTENT_HTTP_PASSWORD_KEY : SESSION_HTTP_PASSWORD_KEY)
  }
  other.removeItem(remember ? SESSION_SECRET_KEY : PERSISTENT_SECRET_KEY)
  other.removeItem(remember ? SESSION_HTTP_PASSWORD_KEY : PERSISTENT_HTTP_PASSWORD_KEY)
}

export function clearStoredSecrets(): void {
  if (typeof window === 'undefined') return
  for (const key of [
    SESSION_SECRET_KEY,
    PERSISTENT_SECRET_KEY,
    SESSION_HTTP_PASSWORD_KEY,
    PERSISTENT_HTTP_PASSWORD_KEY,
  ]) {
    window.sessionStorage.removeItem(key)
    window.localStorage.removeItem(key)
  }
}

export function resetSettings(): AppSettings {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(SETTINGS_KEY)
    clearStoredSecrets()
  }
  return {
    ...DEFAULT_SETTINGS,
    connection: { ...DEFAULT_CONNECTION },
    defaults: { ...DEFAULT_DOWNLOAD_DEFAULTS },
    preferences: { ...DEFAULT_PREFERENCES },
  }
}

export function exportableSettings(settings: AppSettings): Record<string, unknown> {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    connection: {
      rpcUrl: settings.connection.rpcUrl,
      wsUrl: settings.connection.wsUrl,
      useWebSocket: settings.connection.useWebSocket,
      requestTimeoutMs: settings.connection.requestTimeoutMs,
    },
    defaults: { ...settings.defaults },
    preferences: { ...settings.preferences },
  }
}

export function mergeImportedSettings(
  current: AppSettings,
  imported: unknown,
): AppSettings {
  if (!isRecord(imported)) throw new Error('This is not a valid AriaFlow settings file.')
  return {
    version: 1,
    connection: {
      ...mergeConnection(imported.connection),
      secret: current.connection.secret,
      httpPassword: current.connection.httpPassword,
      rememberSecret: current.connection.rememberSecret,
    },
    defaults: mergeDefaults(imported.defaults),
    preferences: mergePreferences(imported.preferences),
  }
}
