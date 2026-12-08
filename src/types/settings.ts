export type ThemeMode = 'dark' | 'light' | 'system'

export interface ConnectionSettings {
  rpcUrl: string
  wsUrl: string
  secret: string
  httpUser: string
  httpPassword: string
  rememberSecret: boolean
  useWebSocket: boolean
  requestTimeoutMs: number
}

export interface DownloadDefaults {
  dir: string
  split: number
  maxConnections: number
  maxDownloadLimit: string
  maxUploadLimit: string
  maxTries: number
  retryWait: number
  timeout: number
  connectTimeout: number
  userAgent: string
  referer: string
  headers: string
  cookie: string
  httpUser: string
  httpPassword: string
  seedRatio: string
  seedTime: string
  btMaxPeers: number
  checksum: string
}

export interface Preferences {
  theme: ThemeMode
  compactRows: boolean
  confirmRemovals: boolean
  autoClipboard: boolean
  showSpeedGraph: boolean
  reduceMotion: boolean
  defaultHistoryFilter: 'all' | 'complete' | 'error' | 'removed'
}

export interface AppSettings {
  version: 1
  connection: ConnectionSettings
  defaults: DownloadDefaults
  preferences: Preferences
}

export interface ScheduledTask {
  gid: string
  at: string
  name: string
  createdAt: string
  status: 'scheduled' | 'starting' | 'error'
  error?: string
}

export interface ToastMessage {
  id: string
  title: string
  description?: string
  tone: 'default' | 'success' | 'error' | 'warning'
  action?: {
    label: string
    onClick: () => void
  }
}
