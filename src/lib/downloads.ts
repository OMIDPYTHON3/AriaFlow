import type { DownloadKind, DownloadState, DownloadStatus } from '../types/aria2'
import {
  basename,
  formatPercent,
  toNumber,
} from './format'

export const ACTIVE_STATES: DownloadState[] = ['active']
export const QUEUED_STATES: DownloadState[] = ['waiting', 'paused']
export const FINISHED_STATES: DownloadState[] = ['complete', 'error', 'removed']

export const STATUS_LABELS: Record<DownloadState, string> = {
  active: 'Downloading',
  waiting: 'Queued',
  paused: 'Paused',
  error: 'Failed',
  complete: 'Complete',
  removed: 'Removed',
}

export type StatusTone = 'active' | 'queued' | 'paused' | 'error' | 'complete' | 'removed'

export const STATUS_TONES: Record<DownloadState, StatusTone> = {
  active: 'active',
  waiting: 'queued',
  paused: 'paused',
  error: 'error',
  complete: 'complete',
  removed: 'removed',
}

export interface DownloadMetrics {
  total: number
  completed: number
  upload: number
  downloadSpeed: number
  uploadSpeed: number
  progress: number
  remaining: number
  eta: string
  connections: number
}

export function getDownloadMetrics(download: DownloadStatus): DownloadMetrics {
  const total = toNumber(download.totalLength)
  const completed = toNumber(download.completedLength)
  const downloadSpeed = toNumber(download.downloadSpeed)
  const remaining = Math.max(total - completed, 0)
  return {
    total,
    completed,
    upload: toNumber(download.uploadLength),
    downloadSpeed,
    uploadSpeed: toNumber(download.uploadSpeed),
    progress: total > 0 ? formatPercent(completed, total) : download.status === 'complete' ? 100 : 0,
    remaining,
    eta:
      download.status === 'complete'
        ? 'Done'
        : downloadSpeed > 0
          ? formatEtaValue(remaining, downloadSpeed)
          : '--',
    connections: toNumber(download.connections),
  }
}

function formatEtaValue(remaining: number, speed: number): string {
  if (remaining <= 0) return 'Done'
  if (speed <= 0) return '--'
  const seconds = Math.floor(remaining / speed)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m`
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

export function getDownloadName(download: DownloadStatus): string {
  if (download.bittorrent?.name) return download.bittorrent.name
  const firstPath = download.files?.[0]?.path
  if (firstPath) {
    const name = basename(firstPath)
    if (name && !name.startsWith('[')) return name
    if (name.startsWith('[METADATA]')) {
      return download.infoHash ? `Magnet · ${download.infoHash.slice(0, 8)}` : 'Magnet metadata'
    }
    return name || download.gid
  }
  if (download.infoHash) return `Torrent · ${download.infoHash.slice(0, 8)}`
  return `Download ${download.gid.slice(0, 8)}`
}

export function getDownloadPath(download: DownloadStatus): string {
  const first = download.files?.[0]?.path
  if (first) return first
  return download.dir || ''
}

export function getAllUris(download: DownloadStatus): string[] {
  const uris = new Set<string>()
  for (const file of download.files ?? []) {
    for (const uri of file.uris ?? []) {
      if (uri.uri) uris.add(uri.uri)
    }
  }
  return [...uris]
}

export function getDownloadKind(download: DownloadStatus): DownloadKind {
  if (download.bittorrent || download.infoHash) return 'torrent'
  const uris = getAllUris(download)
  if (uris.some((uri) => uri.startsWith('magnet:'))) return 'magnet'
  if (uris.some((uri) => uri.startsWith('ftp:') || uri.startsWith('sftp:'))) return 'ftp'
  if (uris.some((uri) => uri.startsWith('http:') || uri.startsWith('https:'))) return 'http'
  return 'unknown'
}

export function isTorrent(download: DownloadStatus): boolean {
  return Boolean(download.bittorrent || download.infoHash || download.numSeeders !== undefined)
}

export function getSelectedFiles(download: DownloadStatus) {
  return (download.files ?? []).filter((file) => file.selected === 'true')
}

export function getFileCount(download: DownloadStatus): number {
  return download.files?.length ?? 0
}

export function getTotalSpeed(downloads: DownloadStatus[]): number {
  return downloads.reduce((sum, download) => sum + toNumber(download.downloadSpeed), 0)
}

export function findDownload(
  groups: DownloadStatus[][],
  gid: string,
): DownloadStatus | undefined {
  for (const group of groups) {
    const match = group.find((download) => download.gid === gid)
    if (match) return match
  }
  return undefined
}

export type DownloadFilter =
  | 'all'
  | 'active'
  | 'waiting'
  | 'paused'
  | 'error'
  | 'complete'
  | 'removed'
  | 'torrent'

export function matchesFilter(download: DownloadStatus, filter: DownloadFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'torrent') return isTorrent(download)
  return download.status === filter
}

export type DownloadSort = 'default' | 'name' | 'progress' | 'speed' | 'size' | 'status'

export function sortDownloads(
  downloads: DownloadStatus[],
  sort: DownloadSort,
): DownloadStatus[] {
  const items = [...downloads]
  switch (sort) {
    case 'name':
      return items.sort((a, b) => getDownloadName(a).localeCompare(getDownloadName(b)))
    case 'progress':
      return items.sort(
        (a, b) => getDownloadMetrics(b).progress - getDownloadMetrics(a).progress,
      )
    case 'speed':
      return items.sort(
        (a, b) =>
          getDownloadMetrics(b).downloadSpeed - getDownloadMetrics(a).downloadSpeed,
      )
    case 'size':
      return items.sort((a, b) => getDownloadMetrics(b).total - getDownloadMetrics(a).total)
    case 'status':
      return items.sort((a, b) => a.status.localeCompare(b.status))
    default:
      return items
  }
}

export function matchesSearch(download: DownloadStatus, query: string): boolean {
  if (!query.trim()) return true
  const haystack = [
    getDownloadName(download),
    download.gid,
    download.infoHash ?? '',
    download.dir,
    ...getAllUris(download),
    ...(download.files ?? []).map((file) => file.path),
  ]
    .join(' ')
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(term))
}

export function getErrorLabel(download: DownloadStatus): string | undefined {
  if (download.status !== 'error') return undefined
  if (download.errorMessage) return download.errorMessage
  if (download.errorCode) return `aria2 error code ${download.errorCode}`
  return 'Download failed'
}

export function canRetry(download: DownloadStatus): boolean {
  return download.status === 'error' && getAllUris(download).length > 0
}
