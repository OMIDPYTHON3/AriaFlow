import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowUp,
  Boxes,
  Check,
  ClipboardCopy,
  ExternalLink,
  FileDown,
  Folder,
  Link2,
  Magnet,
  Pause,
  Play,
  RotateCcw,
  Server,
  Trash2,
} from 'lucide-react'
import type { DownloadStatus } from '../../types/aria2'
import type { MenuItem } from '../ui/ActionMenu'
import { ActionMenu } from '../ui/ActionMenu'
import { Badge, IconButton, ProgressBar } from '../ui/primitives'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import {
  FINISHED_STATES,
  STATUS_LABELS,
  STATUS_TONES,
  getAllUris,
  getDownloadKind,
  getDownloadMetrics,
  getDownloadName,
  getDownloadPath,
  getErrorLabel,
  getFileCount,
  isTorrent,
} from '../../lib/downloads'
import { formatBytes, formatSpeed, truncateMiddle } from '../../lib/format'
import { useAria2 } from '../../context/Aria2Context'
import { useSettings } from '../../context/SettingsContext'
import { useToast } from '../../context/ToastContext'
import { copyText } from '../../lib/clipboard'
import { cn } from '../../lib/cn'

const KIND_ICONS = {
  http: FileDown,
  ftp: Server,
  torrent: Boxes,
  magnet: Magnet,
  metalink: Link2,
  unknown: FileDown,
} as const

export function StatusBadge({ download }: { download: DownloadStatus }) {
  return (
    <Badge
      tone={STATUS_TONES[download.status]}
      dot
      pulse={download.status === 'active'}
    >
      {STATUS_LABELS[download.status]}
    </Badge>
  )
}

interface DownloadRowProps {
  download: DownloadStatus
  selected?: boolean
  onSelectionChange?: (selected: boolean) => void
  showPath?: boolean
  compact?: boolean
}

export function DownloadRow({
  download,
  selected,
  onSelectionChange,
  showPath = false,
  compact: compactProp,
}: DownloadRowProps) {
  const { pauseDownloads, resumeDownloads, forceStartDownloads, removeDownloads, removeResults, retryDownload } =
    useAria2()
  const { settings } = useSettings()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const compact = compactProp ?? settings.preferences.compactRows
  const metrics = getDownloadMetrics(download)
  const name = getDownloadName(download)
  const kind = getDownloadKind(download)
  const KindIcon = KIND_ICONS[kind]
  const uris = getAllUris(download)
  const isFinished = FINISHED_STATES.includes(download.status)
  const errorLabel = getErrorLabel(download)
  const fileCount = getFileCount(download)

  const copy = async (value: string, label: string) => {
    try {
      await copyText(value)
      toast({ title: `${label} copied`, tone: 'success' })
    } catch (error) {
      toast({
        title: `Could not copy ${label.toLowerCase()}`,
        description: error instanceof Error ? error.message : undefined,
        tone: 'error',
      })
    }
  }

  const requestRemove = () => {
    if (settings.preferences.confirmRemovals) setConfirmOpen(true)
    else void executeRemove()
  }

  const executeRemove = async () => {
    setConfirmOpen(false)
    if (isFinished) await removeResults([download.gid])
    else await removeDownloads([download.gid])
  }

  const menuItems: MenuItem[] = [
    {
      label: 'Open details',
      icon: ExternalLink,
      onSelect: () => navigate(`/downloads/${download.gid}`),
    },
    ...(download.status === 'active'
      ? [
          {
            label: 'Pause download',
            icon: Pause,
            onSelect: () => void pauseDownloads([download.gid]),
          },
        ]
      : []),
    ...(download.status === 'paused'
      ? [
          {
            label: 'Resume download',
            icon: Play,
            onSelect: () => void resumeDownloads([download.gid]),
          },
          {
            label: 'Force start',
            icon: ArrowUp,
            onSelect: () => void forceStartDownloads([download.gid]),
          },
        ]
      : []),
    ...(download.status === 'waiting'
      ? [
          {
            label: 'Force start',
            icon: ArrowUp,
            onSelect: () => void forceStartDownloads([download.gid]),
          },
        ]
      : []),
    ...(download.status === 'error'
      ? [
          {
            label: 'Retry download',
            icon: RotateCcw,
            onSelect: () => void retryDownload(download.gid),
          },
        ]
      : []),
    {
      label: 'Copy source URL',
      icon: ClipboardCopy,
      disabled: uris.length === 0,
      separatorBefore: true,
      onSelect: () => void copy(uris.join('\n'), 'Source URL'),
    },
    {
      label: 'Copy file path',
      icon: Folder,
      disabled: !getDownloadPath(download),
      onSelect: () => void copy(getDownloadPath(download), 'File path'),
    },
    {
      label: isFinished ? 'Remove from history' : 'Remove download',
      icon: Trash2,
      tone: 'danger',
      separatorBefore: true,
      onSelect: requestRemove,
    },
  ]

  return (
    <>
      <div
        className={cn(
          'download-row',
          `download-row--${download.status}`,
          compact && 'download-row--compact',
          selected && 'is-selected',
        )}
      >
        {onSelectionChange && (
          <label className="checkbox download-row__checkbox">
            <input
              type="checkbox"
              checked={Boolean(selected)}
              onChange={(event) => onSelectionChange(event.target.checked)}
              aria-label={`Select ${name}`}
            />
            <span className="checkbox__box" aria-hidden="true">
              <Check className="icon" />
            </span>
          </label>
        )}
        <Link className="download-row__main" to={`/downloads/${download.gid}`}>
          <span className={cn('download-row__kind', `download-row__kind--${kind}`)}>
            <KindIcon className="icon" aria-hidden="true" />
          </span>
          <span className="download-row__content">
            <span className="download-row__title-line">
              <span className="download-row__name">{name}</span>
              <StatusBadge download={download} />
              {isTorrent(download) && fileCount > 1 && (
                <span className="download-row__file-count">{fileCount} files</span>
              )}
            </span>
            <span className="download-row__progress-line">
              <ProgressBar
                value={metrics.progress}
                tone={
                  download.status === 'error'
                    ? 'danger'
                    : download.status === 'complete'
                      ? 'success'
                      : download.status === 'paused' || download.status === 'waiting'
                        ? 'muted'
                        : 'accent'
                }
                animated={download.status === 'active'}
                size="sm"
                label={`${name} progress`}
              />
              <span className="download-row__percent">{Math.floor(metrics.progress)}%</span>
            </span>
            <span className="download-row__meta">
              <span>
                {formatBytes(metrics.completed)}
                {metrics.total > 0 ? ` / ${formatBytes(metrics.total)}` : ''}
              </span>
              {download.status === 'active' && (
                <>
                  <span className="download-row__meta-speed">{formatSpeed(metrics.downloadSpeed)}</span>
                  <span>ETA {metrics.eta}</span>
                  <span>{metrics.connections} connections</span>
                  {download.numSeeders !== undefined && (
                    <span>{download.numSeeders} seeders</span>
                  )}
                </>
              )}
              {download.status !== 'active' && metrics.total > 0 && (
                <span>{formatBytes(metrics.total)} total</span>
              )}
              {showPath && <span className="download-row__path">{truncateMiddle(getDownloadPath(download), 70)}</span>}
            </span>
            {errorLabel && (
              <span className="download-row__error">{errorLabel}</span>
            )}
          </span>
        </Link>
        <div className="download-row__actions">
          {download.status === 'active' && (
            <IconButton
              label="Pause"
              icon={Pause}
              size="sm"
              onClick={() => void pauseDownloads([download.gid])}
            />
          )}
          {download.status === 'paused' && (
            <IconButton
              label="Resume"
              icon={Play}
              size="sm"
              onClick={() => void resumeDownloads([download.gid])}
            />
          )}
          {(download.status === 'waiting' || download.status === 'paused') && (
            <IconButton
              label="Force start"
              icon={ArrowUp}
              size="sm"
              onClick={() => void forceStartDownloads([download.gid])}
            />
          )}
          {download.status === 'error' && (
            <IconButton
              label="Retry"
              icon={RotateCcw}
              size="sm"
              onClick={() => void retryDownload(download.gid)}
            />
          )}
          {download.status === 'complete' && (
            <span className="download-row__complete" aria-label="Completed">
              <Check className="icon" aria-hidden="true" />
            </span>
          )}
          <ActionMenu items={menuItems} label={`Actions for ${name}`} />
        </div>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        title={isFinished ? 'Remove from history?' : 'Remove download?'}
        description={
          isFinished
            ? `"${name}" will be removed from aria2's result list. Downloaded files will not be deleted.`
            : `"${name}" will be stopped and removed from aria2. Partial files may remain on disk.`
        }
        confirmLabel={isFinished ? 'Remove result' : 'Remove download'}
        onConfirm={() => void executeRemove()}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  )
}
