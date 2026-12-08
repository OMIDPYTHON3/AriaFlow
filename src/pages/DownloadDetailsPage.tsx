import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Boxes,
  Check,
  Copy,
  Download,
  FileDown,
  Files,
  Folder,
  Globe2,
  Info,
  Link2,
  Network,
  Pause,
  Play,
  RadioTower,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  Wifi,
} from 'lucide-react'
import { useAria2 } from '../context/Aria2Context'
import { useToast } from '../context/ToastContext'
import { ActionMenu, type MenuItem } from '../components/ui/ActionMenu'
import { Badge, Button, EmptyState, Field, IconButton, Input, ProgressBar } from '../components/ui/primitives'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { StatusBadge } from '../components/downloads/DownloadRow'
import { SpeedChart } from '../components/ui/SpeedChart'
import {
  FINISHED_STATES,
  getAllUris,
  getDownloadMetrics,
  getDownloadName,
  getDownloadPath,
  isTorrent,
} from '../lib/downloads'
import {
  basename,
  formatBytes,
  formatDate,
  formatLimitForInput,
  formatSpeed,
  toNumber,
} from '../lib/format'
import { errorMessage } from '../lib/aria2'
import { copyText } from '../lib/clipboard'
import { maskOptionValue } from '../lib/options'
import type { Aria2Options, SpeedSample } from '../types/aria2'
import { cn } from '../lib/cn'

type DetailTab = 'overview' | 'files' | 'peers' | 'trackers' | 'options'

interface OptionDraft {
  split: string
  maxConnections: string
  maxDownloadLimit: string
  maxUploadLimit: string
  maxTries: string
  retryWait: string
  timeout: string
  connectTimeout: string
  btMaxPeers: string
  seedRatio: string
  seedTime: string
}

function optionValue(options: Aria2Options | undefined, key: string): string {
  const value = options?.[key]
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

function draftFromOptions(options: Aria2Options | undefined): OptionDraft {
  return {
    split: optionValue(options, 'split'),
    maxConnections: optionValue(options, 'max-connection-per-server'),
    maxDownloadLimit: formatLimitForInput(optionValue(options, 'max-download-limit')),
    maxUploadLimit: formatLimitForInput(optionValue(options, 'max-upload-limit')),
    maxTries: optionValue(options, 'max-tries'),
    retryWait: optionValue(options, 'retry-wait'),
    timeout: optionValue(options, 'timeout'),
    connectTimeout: optionValue(options, 'connect-timeout'),
    btMaxPeers: optionValue(options, 'bt-max-peers'),
    seedRatio: optionValue(options, 'seed-ratio'),
    seedTime: optionValue(options, 'seed-time'),
  }
}

function safeOptionText(key: string, value: string | string[]): string {
  const values = Array.isArray(value) ? value : [value]
  return values.map((item) => maskOptionValue(key, item)).join('\n')
}

export function DownloadDetailsPage() {
  const { gid } = useParams<{ gid: string }>()
  const navigate = useNavigate()
  const {
    loadDownloadDetails,
    pauseDownloads,
    resumeDownloads,
    forceStartDownloads,
    retryDownload,
    removeDownloads,
    setDownloadOptions,
  } = useAria2()
  const { toast } = useToast()
  const [details, setDetails] = useState<Awaited<ReturnType<typeof loadDownloadDetails>>>()
  const detailsRef = useRef<Awaited<ReturnType<typeof loadDownloadDetails>> | undefined>(undefined)
  const fetchingRef = useRef(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string>()
  const [tab, setTab] = useState<DetailTab>('overview')
  const [speedSamples, setSpeedSamples] = useState<SpeedSample[]>([])
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [optionDraft, setOptionDraft] = useState<OptionDraft>(() => draftFromOptions(undefined))
  const optionsInitRef = useRef<string | undefined>(undefined)
  const [selectedFiles, setSelectedFiles] = useState<number[]>([])
  const filesInitRef = useRef<string | undefined>(undefined)
  const [fileSelectionDirty, setFileSelectionDirty] = useState(false)

  const fetchDetails = useCallback(async () => {
    if (!gid || fetchingRef.current) return undefined
    fetchingRef.current = true
    try {
      const data = await loadDownloadDetails(gid)
      setDetails(data)
      detailsRef.current = data
      setLoadError(undefined)
      if (data.status.status === 'active') {
        const at = Date.now()
        setSpeedSamples((current) => {
          const last = current[current.length - 1]
          if (last && at - last.at < 700) return current
          return [
            ...current,
            {
              at,
              download: toNumber(data.status.downloadSpeed),
              upload: toNumber(data.status.uploadSpeed),
            },
          ].slice(-90)
        })
      }
      return data
    } catch (error) {
      setLoadError(errorMessage(error))
      return undefined
    } finally {
      fetchingRef.current = false
      setLoading(false)
    }
  }, [gid, loadDownloadDetails])

  useEffect(() => {
    setDetails(undefined)
    detailsRef.current = undefined
    setSpeedSamples([])
    setLoading(true)
    setLoadError(undefined)
    setTab('overview')
    setOptionDraft(draftFromOptions(undefined))
    optionsInitRef.current = undefined
    filesInitRef.current = undefined
    setSelectedFiles([])
    setFileSelectionDirty(false)
  }, [gid])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      const data = await fetchDetails()
      if (cancelled) return
      const status = data?.status.status ?? detailsRef.current?.status.status
      const delay = document.hidden
        ? 15_000
        : status === 'active'
          ? 1000
          : status === 'waiting' || status === 'paused'
            ? 3000
            : status
              ? 8000
              : 5000
      timer = setTimeout(() => void tick(), delay)
    }
    void tick()
    const onVisibility = () => {
      if (!document.hidden) {
        if (timer) clearTimeout(timer)
        void tick()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [fetchDetails])

  useEffect(() => {
    if (!details?.options || !gid || optionsInitRef.current === gid) return
    setOptionDraft(draftFromOptions(details.options))
    optionsInitRef.current = gid
  }, [details?.options, gid])

  useEffect(() => {
    if (!details || !gid || filesInitRef.current === gid) return
    setSelectedFiles(
      details.status.files
        .filter((file) => file.selected === 'true')
        .map((file) => Number(file.index)),
    )
    filesInitRef.current = gid
    setFileSelectionDirty(false)
  }, [details, gid])

  const status = details?.status
  const metrics = status ? getDownloadMetrics(status) : undefined
  const name = status ? getDownloadName(status) : 'Download details'
  const torrent = status ? isTorrent(status) : false
  const finished = status ? FINISHED_STATES.includes(status.status) : false
  const canEditFiles = torrent && status?.status === 'paused'
  const uris = status ? getAllUris(status) : []
  const files = status?.files ?? []
  const peers = Object.entries(details?.peers ?? {})
  const announceUrls = useMemo(
    () => [...new Set((status?.bittorrent?.announceList ?? []).flat())],
    [status?.bittorrent?.announceList],
  )

  const copy = async (value: string, label: string) => {
    try {
      await copyText(value)
      toast({ title: `${label} copied`, tone: 'success' })
    } catch (error) {
      toast({ title: `Could not copy ${label.toLowerCase()}`, description: errorMessage(error), tone: 'error' })
    }
  }

  const refreshDetails = async () => {
    await fetchDetails()
  }

  const quickAction = async () => {
    if (!status) return
    if (status.status === 'active') await pauseDownloads([status.gid])
    else if (status.status === 'paused') await resumeDownloads([status.gid])
    else if (status.status === 'waiting') await forceStartDownloads([status.gid])
    else if (status.status === 'error') {
      await retryDownload(status.gid)
      navigate('/downloads')
      return
    }
    await refreshDetails()
  }

  const remove = async () => {
    if (!status) return
    setConfirmRemove(false)
    await removeDownloads([status.gid])
    navigate(finished ? '/history' : '/downloads')
  }

  const applyFileSelection = async () => {
    if (!status || selectedFiles.length === 0) return
    await setDownloadOptions(status.gid, { 'select-file': selectedFiles.join(',') })
    setFileSelectionDirty(false)
    await refreshDetails()
  }

  const applyOptions = async () => {
    if (!status) return
    const options: Aria2Options = {}
    if (optionDraft.split.trim()) options.split = optionDraft.split.trim()
    if (optionDraft.maxConnections.trim()) options['max-connection-per-server'] = optionDraft.maxConnections.trim()
    if (optionDraft.maxTries.trim()) options['max-tries'] = optionDraft.maxTries.trim()
    if (optionDraft.retryWait.trim()) options['retry-wait'] = optionDraft.retryWait.trim()
    if (optionDraft.timeout.trim()) options.timeout = optionDraft.timeout.trim()
    if (optionDraft.connectTimeout.trim()) options['connect-timeout'] = optionDraft.connectTimeout.trim()
    if (optionDraft.btMaxPeers.trim()) options['bt-max-peers'] = optionDraft.btMaxPeers.trim()
    if (optionDraft.seedRatio.trim()) options['seed-ratio'] = optionDraft.seedRatio.trim()
    if (optionDraft.seedTime.trim()) options['seed-time'] = optionDraft.seedTime.trim()
    options['max-download-limit'] = String(
      Math.round((Number(optionDraft.maxDownloadLimit) || 0) * 1024 * 1024),
    )
    options['max-upload-limit'] = String(
      Math.round((Number(optionDraft.maxUploadLimit) || 0) * 1024 * 1024),
    )
    await setDownloadOptions(status.gid, options)
    await refreshDetails()
  }

  const menuItems: MenuItem[] = status
    ? [
        {
          label: 'Copy source URL',
          icon: Link2,
          disabled: uris.length === 0,
          onSelect: () => void copy(uris.join('\n'), 'Source URL'),
        },
        {
          label: 'Copy file path',
          icon: Folder,
          disabled: !getDownloadPath(status),
          onSelect: () => void copy(getDownloadPath(status), 'File path'),
        },
        {
          label: 'Copy GID',
          icon: Copy,
          onSelect: () => void copy(status.gid, 'GID'),
        },
        {
          label: finished ? 'Clear aria2 result' : 'Remove download',
          icon: Trash2,
          tone: 'danger',
          separatorBefore: true,
          onSelect: () => setConfirmRemove(true),
        },
      ]
    : []

  const readOnlyOptionGroups: Array<{ title: string; keys: string[] }> = [
    {
      title: 'Request',
      keys: ['dir', 'out', 'user-agent', 'referer', 'http-user', 'http-passwd', 'header'],
    },
    {
      title: 'Transfer',
      keys: [
        'split',
        'max-connection-per-server',
        'max-download-limit',
        'max-upload-limit',
        'max-tries',
        'retry-wait',
        'timeout',
        'connect-timeout',
      ],
    },
    { title: 'BitTorrent', keys: ['bt-max-peers', 'seed-ratio', 'seed-time', 'follow-torrent'] },
  ]

  if (loading && !details) {
    return (
      <div className="details-page page">
        <div className="details-loading">
          <span className="skeleton skeleton--title" />
          <span className="skeleton skeleton--hero" />
          <span className="skeleton skeleton--bar" />
        </div>
      </div>
    )
  }

  if (!status) {
    return (
      <div className="details-page page">
        <Link to="/downloads" className="back-link">
          <ArrowLeft className="icon" aria-hidden="true" /> Back to downloads
        </Link>
        <EmptyState
          icon={Files}
          title="This download is no longer available"
          description="It may have finished and been cleared from history, been removed, or the link is out of date. aria2 may also be unreachable right now. Your other downloads are unaffected."
          action={
            <div className="button-row">
              <Button variant="primary" onClick={() => navigate('/downloads')}>
                Back to downloads
              </Button>
              <Button variant="secondary" onClick={() => navigate('/history')}>
                Open history
              </Button>
              <Button variant="ghost" icon={RotateCcw} onClick={() => void fetchDetails()}>
                Try again
              </Button>
            </div>
          }
        />
      </div>
    )
  }

  return (
    <div className="details-page page">
      <Link to="/downloads" className="back-link">
        <ArrowLeft className="icon" aria-hidden="true" /> Back to downloads
      </Link>

      <header className="details-header">
        <div className="details-header__identity">
          <span className="details-header__icon">
            {torrent ? <Boxes className="icon" aria-hidden="true" /> : <FileDown className="icon" aria-hidden="true" />}
          </span>
          <div className="details-header__copy">
            <div className="details-header__title-line">
              <h2>{name}</h2>
              <StatusBadge download={status} />
            </div>
            <div className="details-header__meta">
              <button type="button" className="mono-copy" onClick={() => void copy(status.gid, 'GID')} title="Copy GID">
                GID {status.gid}
                <Copy className="icon" aria-hidden="true" />
              </button>
              {status.infoHash && (
                <button type="button" className="mono-copy" onClick={() => void copy(status.infoHash ?? '', 'Info hash')} title="Copy info hash">
                  {status.infoHash.slice(0, 20)}…
                  <Copy className="icon" aria-hidden="true" />
                </button>
              )}
              <span className="details-header__dir" title={status.dir}>
                <Folder className="icon" aria-hidden="true" />
                {status.dir || 'aria2 default directory'}
              </span>
            </div>
          </div>
        </div>
        <div className="details-header__actions">
          {status.status === 'active' && (
            <Button variant="secondary" icon={Pause} onClick={() => void quickAction()}>
              Pause
            </Button>
          )}
          {status.status === 'paused' && (
            <Button variant="primary" icon={Play} onClick={() => void quickAction()}>
              Resume
            </Button>
          )}
          {(status.status === 'waiting' || status.status === 'paused') && (
            <Button variant="secondary" icon={ArrowUp} onClick={() => void forceStartDownloads([status.gid]).then(refreshDetails)}>
              Force start
            </Button>
          )}
          {status.status === 'error' && (
            <Button variant="primary" icon={RotateCcw} onClick={() => void quickAction()}>
              Retry
            </Button>
          )}
          <ActionMenu items={menuItems} label={`Actions for ${name}`} />
        </div>
      </header>

      {loadError && (
        <div className="connection-banner connection-banner--inline" role="alert">
          <AlertCircle className="icon" aria-hidden="true" />
          <p>{loadError}</p>
          <Button size="sm" variant="secondary" onClick={() => void refreshDetails()}>
            Retry
          </Button>
        </div>
      )}

      {status.status === 'error' && (
        <div className="inline-notice inline-notice--danger">
          <AlertCircle className="icon" aria-hidden="true" />
          <div>
            <strong>aria2 reported an error{status.errorCode ? ` (code ${status.errorCode})` : ''}</strong>
            <p>{status.errorMessage ?? 'The download could not be completed.'}</p>
          </div>
        </div>
      )}

      <section className="detail-hero">
        <div className="detail-hero__main">
          <div className="detail-hero__progress-head">
            <div>
              <span className="detail-hero__percent">
                {metrics ? Math.floor(metrics.progress) : 0}%
              </span>
              <span className="detail-hero__progress-label">
                {formatBytes(metrics?.completed ?? 0)}
                {metrics && metrics.total > 0 ? ` of ${formatBytes(metrics.total)}` : ''}
              </span>
            </div>
            <div className="detail-hero__speeds">
              <span><Download className="icon" aria-hidden="true" /> {formatSpeed(metrics?.downloadSpeed ?? 0)}</span>
              <span><Upload className="icon" aria-hidden="true" /> {formatSpeed(metrics?.uploadSpeed ?? 0)}</span>
            </div>
          </div>
          <ProgressBar
            value={metrics?.progress ?? 0}
            size="md"
            animated={status.status === 'active'}
            tone={
              status.status === 'error'
                ? 'danger'
                : status.status === 'complete'
                  ? 'success'
                  : status.status === 'paused' || status.status === 'waiting'
                    ? 'muted'
                    : 'accent'
            }
            label={`${name} progress`}
          />
          <div className="detail-hero__stats">
            <div>
              <span>ETA</span>
              <strong>{metrics?.eta ?? '--'}</strong>
            </div>
            <div>
              <span>Connections</span>
              <strong>{metrics?.connections ?? 0}</strong>
            </div>
            <div>
              <span>Seeders</span>
              <strong>{status.numSeeders ?? '0'}</strong>
            </div>
            <div>
              <span>Files</span>
              <strong>{files.length}</strong>
            </div>
            <div>
              <span>Uploaded</span>
              <strong>{formatBytes(metrics?.upload ?? 0)}</strong>
            </div>
            <div>
              <span>Status</span>
              <strong className="detail-hero__status-text">{status.status}</strong>
            </div>
          </div>
        </div>
        <div className="detail-hero__chart">
          <SpeedChart samples={speedSamples} compact />
        </div>
      </section>

      <div className="detail-tabs" role="tablist" aria-label="Download details sections">
        {[
          { id: 'overview' as const, label: 'Overview', icon: Info },
          { id: 'files' as const, label: `Files (${files.length})`, icon: Files },
          { id: 'peers' as const, label: `Peers (${peers.length})`, icon: Users },
          { id: 'trackers' as const, label: 'Trackers', icon: RadioTower },
          { id: 'options' as const, label: 'Options', icon: SlidersHorizontal },
        ].map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={cn('detail-tab', tab === item.id && 'is-active')}
              onClick={() => setTab(item.id)}
            >
              <Icon className="icon" aria-hidden="true" />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'overview' && (
        <div className="details-grid">
          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>Transfer information</h3>
                <p>Reported directly by aria2</p>
              </div>
              <Network className="panel__header-icon icon" aria-hidden="true" />
            </header>
            <dl className="detail-list">
              <div><dt>GID</dt><dd><code>{status.gid}</code></dd></div>
              <div><dt>Status</dt><dd>{status.status}</dd></div>
              <div><dt>Directory</dt><dd className="detail-list__path">{status.dir || 'aria2 default'}</dd></div>
              <div><dt>Total length</dt><dd>{formatBytes(toNumber(status.totalLength))}</dd></div>
              <div><dt>Completed</dt><dd>{formatBytes(toNumber(status.completedLength))}</dd></div>
              <div><dt>Connections</dt><dd>{status.connections ?? '0'}</dd></div>
              {status.seeder !== undefined && <div><dt>Seeder</dt><dd>{status.seeder === 'true' ? 'Yes' : 'No'}</dd></div>}
              {status.pieceLength && <div><dt>Piece length</dt><dd>{formatBytes(toNumber(status.pieceLength))}</dd></div>}
              {status.numPieces && <div><dt>Pieces</dt><dd>{status.numPieces}</dd></div>}
              {status.verifiedLength && <div><dt>Verified</dt><dd>{formatBytes(toNumber(status.verifiedLength))}</dd></div>}
              {status.verifyIntegrityPending === 'true' && <div><dt>Integrity</dt><dd>Verification pending</dd></div>}
              {status.errorCode && <div><dt>Error code</dt><dd>{status.errorCode}</dd></div>}
            </dl>
          </section>

          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>Sources</h3>
                <p>{uris.length} URL{uris.length === 1 ? '' : 's'} across all files</p>
              </div>
              <Link2 className="panel__header-icon icon" aria-hidden="true" />
            </header>
            {uris.length > 0 ? (
              <ul className="source-list">
                {files.flatMap((file) =>
                  file.uris.map((uri, index) => (
                    <li key={`${file.index}-${index}-${uri.uri}`}>
                      <span className={cn('source-list__status', uri.status === 'used' && 'is-used')} />
                      <div>
                        <span className="source-list__uri" title={uri.uri}>{uri.uri}</span>
                        <span className="source-list__meta">File {file.index} · {uri.status}</span>
                      </div>
                      <IconButton label="Copy URL" icon={Copy} size="sm" onClick={() => void copy(uri.uri, 'URL')} />
                    </li>
                  )),
                )}
              </ul>
            ) : (
              <EmptyState
                icon={Link2}
                title="No source URLs"
                description="Torrents and Metalink downloads can be sourced from metadata rather than a URL."
                compact
              />
            )}
          </section>

          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>BitTorrent metadata</h3>
                <p>{torrent ? 'Torrent details from aria2' : 'Not a BitTorrent download'}</p>
              </div>
              <Boxes className="panel__header-icon icon" aria-hidden="true" />
            </header>
            {status.bittorrent ? (
              <dl className="detail-list">
                <div><dt>Name</dt><dd>{status.bittorrent.name ?? name}</dd></div>
                <div><dt>Mode</dt><dd>{status.bittorrent.mode ?? 'unknown'}</dd></div>
                {status.bittorrent.comment && <div><dt>Comment</dt><dd>{status.bittorrent.comment}</dd></div>}
                {status.bittorrent.creationDate && (
                  <div><dt>Created</dt><dd>{formatDate(status.bittorrent.creationDate * 1000)}</dd></div>
                )}
                <div><dt>Trackers</dt><dd>{announceUrls.length}</dd></div>
              </dl>
            ) : (
              <p className="panel__empty-copy">This download is not using the BitTorrent protocol.</p>
            )}
          </section>

          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>Related downloads</h3>
                <p>GIDs aria2 links to this task</p>
              </div>
              <Globe2 className="panel__header-icon icon" aria-hidden="true" />
            </header>
            <div className="related-links">
              {status.followedBy?.map((relatedGid) => (
                <Link key={relatedGid} to={`/downloads/${relatedGid}`} className="related-link">
                  Followed by <code>{relatedGid}</code>
                </Link>
              ))}
              {status.following && (
                <Link to={`/downloads/${status.following}`} className="related-link">
                  Following <code>{status.following}</code>
                </Link>
              )}
              {status.belongsTo && (
                <Link to={`/downloads/${status.belongsTo}`} className="related-link">
                  Belongs to <code>{status.belongsTo}</code>
                </Link>
              )}
              {!status.followedBy?.length && !status.following && !status.belongsTo && (
                <p className="panel__empty-copy">No related downloads.</p>
              )}
            </div>
          </section>
        </div>
      )}

      {tab === 'files' && (
        <section className="panel">
          <header className="panel__header">
            <div>
              <h3>Files</h3>
              <p>
                {files.length} file{files.length === 1 ? '' : 's'} · {formatBytes(
                  files.filter((file) => file.selected === 'true').reduce((sum, file) => sum + toNumber(file.length), 0),
                )} selected
              </p>
            </div>
            {canEditFiles && fileSelectionDirty && (
              <Button size="sm" variant="primary" icon={Check} onClick={() => void applyFileSelection()} disabled={selectedFiles.length === 0}>
                Apply selection
              </Button>
            )}
          </header>
          {torrent && (
            <p className="panel__footnote panel__footnote--top">
              {canEditFiles
                ? 'This torrent is paused. You can change file selection here; aria2 may refuse options it cannot change at runtime.'
                : 'File selection can be changed while a torrent is paused. New torrents can be configured before adding.'}
            </p>
          )}
          {files.length > 0 ? (
            <div className="file-table">
              {files.map((file) => {
                const completed = toNumber(file.completedLength)
                const length = toNumber(file.length)
                const progress = length > 0 ? (completed / length) * 100 : 0
                const checked = selectedFiles.includes(Number(file.index))
                return (
                  <div className="file-row" key={file.index}>
                    {canEditFiles ? (
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(event) => {
                            setFileSelectionDirty(true)
                            setSelectedFiles((current) =>
                              event.target.checked
                                ? [...current, Number(file.index)]
                                : current.filter((index) => index !== Number(file.index)),
                            )
                          }}
                          aria-label={`Select ${basename(file.path)}`}
                        />
                        <span className="checkbox__box" aria-hidden="true"><Check className="icon" /></span>
                      </label>
                    ) : (
                      <span className={cn('file-row__selected', file.selected !== 'true' && 'is-unselected')} title={file.selected === 'true' ? 'Selected' : 'Not selected'}>
                        {file.selected === 'true' ? <Check className="icon" /> : '–'}
                      </span>
                    )}
                    <span className="file-row__index">{file.index}</span>
                    <div className="file-row__body">
                      <span className="file-row__path" title={file.path}>{file.path}</span>
                      <ProgressBar value={progress} size="sm" tone="muted" />
                    </div>
                    <span className="file-row__size">{formatBytes(completed)} / {formatBytes(length)}</span>
                    <span className="file-row__percent">{progress.toFixed(0)}%</span>
                    <IconButton label="Copy file path" icon={Copy} size="sm" onClick={() => void copy(file.path, 'File path')} />
                  </div>
                )
              })}
            </div>
          ) : (
            <EmptyState icon={Files} title="No files listed" description="aria2 has not reported file details yet." compact />
          )}
        </section>
      )}

      {tab === 'peers' && (
        <section className="panel">
          <header className="panel__header">
            <div>
              <h3>Connected peers</h3>
              <p>{peers.length} peer{peers.length === 1 ? '' : 's'} from aria2.getPeers</p>
            </div>
            <Users className="panel__header-icon icon" aria-hidden="true" />
          </header>
          {peers.length > 0 ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Address</th>
                    <th>Peer ID</th>
                    <th>Download</th>
                    <th>Upload</th>
                    <th>Seeder</th>
                    <th>Choking</th>
                  </tr>
                </thead>
                <tbody>
                  {peers.map(([peerId, peer]) => (
                    <tr key={peerId}>
                      <td className="mono">{peer.ip ?? 'unknown'}:{peer.port ?? '–'}</td>
                      <td className="mono muted-cell" title={peerId}>{peerId.slice(0, 16)}…</td>
                      <td>{formatSpeed(toNumber(peer.downloadSpeed))}</td>
                      <td>{formatSpeed(toNumber(peer.uploadSpeed))}</td>
                      <td><Badge tone={peer.seeder === 'true' ? 'success' : 'neutral'}>{peer.seeder === 'true' ? 'Seed' : 'Leech'}</Badge></td>
                      <td>{peer.amChoking === 'true' ? 'We choke' : peer.peerChoking === 'true' ? 'Choked' : 'Open'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={Users}
              title={torrent ? 'No peers connected' : 'Peers are BitTorrent-only'}
              description={torrent ? 'aria2 has not established any peer connections yet.' : 'This download does not use the BitTorrent peer protocol.'}
              compact
            />
          )}
        </section>
      )}

      {tab === 'trackers' && (
        <div className="details-grid">
          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>Announce URLs</h3>
                <p>Trackers advertised by the torrent metadata</p>
              </div>
              <RadioTower className="panel__header-icon icon" aria-hidden="true" />
            </header>
            {announceUrls.length > 0 ? (
              <ul className="tracker-list">
                {announceUrls.map((url) => (
                  <li key={url}>
                    <Globe2 className="icon" aria-hidden="true" />
                    <span title={url}>{url}</span>
                    <IconButton label="Copy tracker URL" icon={Copy} size="sm" onClick={() => void copy(url, 'Tracker URL')} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={RadioTower} title="No announce URLs" description="This download has no BitTorrent tracker list, or it is not a torrent." compact />
            )}
          </section>
          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>Active servers</h3>
                <p>Connections reported by aria2.getServers</p>
              </div>
              <Wifi className="panel__header-icon icon" aria-hidden="true" />
            </header>
            {details?.servers.length ? (
              <ul className="server-list">
                {details.servers.flatMap((serverGroup) =>
                  serverGroup.servers.map((server) => (
                    <li key={`${serverGroup.index}-${server.uri}`}>
                      <span className="server-list__index">{serverGroup.index}</span>
                      <div>
                        <span className="server-list__uri" title={server.currentUri || server.uri}>{server.currentUri || server.uri}</span>
                        <span className="server-list__meta">Source: {server.uri} · {formatSpeed(toNumber(server.downloadSpeed))}</span>
                      </div>
                    </li>
                  )),
                )}
              </ul>
            ) : (
              <EmptyState icon={Wifi} title="No active servers" description="aria2 is not connected to a tracker or source server right now." compact />
            )}
          </section>
        </div>
      )}

      {tab === 'options' && (
        <div className="details-grid">
          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>Live download options</h3>
                <p>Applied with aria2.changeOption</p>
              </div>
              <SlidersHorizontal className="panel__header-icon icon" aria-hidden="true" />
            </header>
            <div className="form-grid form-grid--2">
              <Field label="Split" htmlFor="detail-split" optional>
                <Input id="detail-split" type="number" min="1" value={optionDraft.split} onChange={(event) => setOptionDraft((current) => ({ ...current, split: event.target.value }))} />
              </Field>
              <Field label="Max connections per server" htmlFor="detail-connections" optional>
                <Input id="detail-connections" type="number" min="1" value={optionDraft.maxConnections} onChange={(event) => setOptionDraft((current) => ({ ...current, maxConnections: event.target.value }))} />
              </Field>
              <Field label="Download limit (MB/s)" htmlFor="detail-down-limit" hint="0 means unlimited." optional>
                <Input id="detail-down-limit" type="number" min="0" step="0.1" value={optionDraft.maxDownloadLimit} onChange={(event) => setOptionDraft((current) => ({ ...current, maxDownloadLimit: event.target.value }))} />
              </Field>
              <Field label="Upload limit (MB/s)" htmlFor="detail-up-limit" hint="0 means unlimited." optional>
                <Input id="detail-up-limit" type="number" min="0" step="0.1" value={optionDraft.maxUploadLimit} onChange={(event) => setOptionDraft((current) => ({ ...current, maxUploadLimit: event.target.value }))} />
              </Field>
              <Field label="Max tries" htmlFor="detail-tries" optional>
                <Input id="detail-tries" type="number" min="1" value={optionDraft.maxTries} onChange={(event) => setOptionDraft((current) => ({ ...current, maxTries: event.target.value }))} />
              </Field>
              <Field label="Retry wait (seconds)" htmlFor="detail-retry" optional>
                <Input id="detail-retry" type="number" min="0" value={optionDraft.retryWait} onChange={(event) => setOptionDraft((current) => ({ ...current, retryWait: event.target.value }))} />
              </Field>
              <Field label="Timeout (seconds)" htmlFor="detail-timeout" optional>
                <Input id="detail-timeout" type="number" min="1" value={optionDraft.timeout} onChange={(event) => setOptionDraft((current) => ({ ...current, timeout: event.target.value }))} />
              </Field>
              <Field label="Connect timeout (seconds)" htmlFor="detail-connect-timeout" optional>
                <Input id="detail-connect-timeout" type="number" min="1" value={optionDraft.connectTimeout} onChange={(event) => setOptionDraft((current) => ({ ...current, connectTimeout: event.target.value }))} />
              </Field>
              <Field label="Max BitTorrent peers" htmlFor="detail-bt-peers" optional>
                <Input id="detail-bt-peers" type="number" min="1" value={optionDraft.btMaxPeers} onChange={(event) => setOptionDraft((current) => ({ ...current, btMaxPeers: event.target.value }))} />
              </Field>
              <Field label="Seed ratio" htmlFor="detail-seed-ratio" optional>
                <Input id="detail-seed-ratio" type="number" min="0" step="0.1" value={optionDraft.seedRatio} onChange={(event) => setOptionDraft((current) => ({ ...current, seedRatio: event.target.value }))} />
              </Field>
              <Field label="Seed time (minutes)" htmlFor="detail-seed-time" optional>
                <Input id="detail-seed-time" type="number" min="0" value={optionDraft.seedTime} onChange={(event) => setOptionDraft((current) => ({ ...current, seedTime: event.target.value }))} />
              </Field>
            </div>
            <div className="panel__actions">
              <Button variant="primary" onClick={() => void applyOptions()} disabled={!details?.options}>
                Apply options
              </Button>
              <Button variant="ghost" onClick={() => setOptionDraft(draftFromOptions(details?.options))}>
                Reset
              </Button>
            </div>
            <p className="panel__footnote">
              aria2 rejects options that cannot change while a download is running. Pause the task first if an update fails.
            </p>
          </section>

          <section className="panel">
            <header className="panel__header">
              <div>
                <h3>Request configuration</h3>
                <p>Sensitive values are masked</p>
              </div>
              <Folder className="panel__header-icon icon" aria-hidden="true" />
            </header>
            {details?.options ? (
              <div className="option-groups">
                {readOnlyOptionGroups.map((group) => {
                  const entries = group.keys
                    .filter((key) => details.options?.[key] !== undefined)
                    .map((key) => [key, details.options?.[key] ?? ''] as const)
                  if (entries.length === 0) return null
                  return (
                    <div className="option-group" key={group.title}>
                      <h4>{group.title}</h4>
                      <dl>
                        {entries.map(([key, value]) => (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd className={cn(key === 'header' && 'option-group__multiline')}>
                              {safeOptionText(key, value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )
                })}
              </div>
            ) : (
              <EmptyState icon={SlidersHorizontal} title="Options unavailable" description="aria2 did not return options for this download." compact />
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmRemove}
        title={finished ? 'Clear this aria2 result?' : 'Remove this download?'}
        description={
          finished
            ? `"${name}" will disappear from aria2 history. Files on disk are not deleted.`
            : `"${name}" will be stopped and removed from aria2. Partial files may remain on disk.`
        }
        confirmLabel={finished ? 'Clear result' : 'Remove download'}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
