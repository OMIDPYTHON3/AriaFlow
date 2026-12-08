export type DownloadState =
  | 'active'
  | 'waiting'
  | 'paused'
  | 'error'
  | 'complete'
  | 'removed'

export interface UriInfo {
  uri: string
  status: 'used' | 'waiting'
}

export interface FileInfo {
  index: string
  path: string
  length: string
  completedLength: string
  selected: string
  uris: UriInfo[]
}

export interface BittorrentInfo {
  announceList?: string[][]
  comment?: string
  creationDate?: number
  mode?: 'single' | 'multi'
  name?: string
}

export interface DownloadStatus {
  gid: string
  status: DownloadState
  totalLength: string
  completedLength: string
  uploadLength: string
  downloadSpeed: string
  uploadSpeed: string
  connections?: string
  numSeeders?: string
  seeder?: string
  pieceLength?: string
  numPieces?: string
  bitfield?: string
  dir: string
  files: FileInfo[]
  bittorrent?: BittorrentInfo
  infoHash?: string
  errorCode?: string
  errorMessage?: string
  followedBy?: string[]
  following?: string
  belongsTo?: string
  verifiedLength?: string
  verifyIntegrityPending?: string
}

export interface GlobalStat {
  downloadSpeed: string
  uploadSpeed: string
  numActive: string
  numWaiting: string
  numStopped: string
  numStoppedTotal?: string
}

export interface VersionInfo {
  version: string
  enabledFeatures: string[]
}

export interface PeerInfo {
  amChoking?: string
  amInterested?: string
  bitfield?: string
  downloadSpeed?: string
  ip?: string
  peerChoking?: string
  peerId?: string
  seeder?: string
  uploadSpeed?: string
  port?: string
}

export interface ServerInfo {
  index: string
  servers: Array<{
    uri: string
    currentUri: string
    downloadSpeed: string
  }>
}

export type Aria2Options = Record<string, string | string[]>

export interface RpcConfig {
  url: string
  wsUrl?: string
  secret?: string
  httpUser?: string
  httpPassword?: string
  timeoutMs?: number
}

export interface SpeedSample {
  at: number
  download: number
  upload: number
}

export interface ConnectionState {
  status: 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error'
  error?: string
  version?: VersionInfo
  latencyMs?: number
  lastConnectedAt?: number
  usingWebSocket?: boolean
}

export type DownloadKind = 'http' | 'torrent' | 'metalink' | 'magnet' | 'ftp' | 'unknown'

export interface AddDownloadPayload {
  uris: string[]
  options: Aria2Options
  position?: number
}

export interface AddTorrentPayload {
  base64: string
  uris?: string[]
  options: Aria2Options
  position?: number
}

export interface AddMetalinkPayload {
  base64: string
  options: Aria2Options
  position?: number
}
