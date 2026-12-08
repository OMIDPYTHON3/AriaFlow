import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock3,
  Gauge,
  ListOrdered,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react'
import { useAria2 } from '../context/Aria2Context'
import { useUi } from '../context/UiContext'
import { useSettings } from '../context/SettingsContext'
import { Badge, Button, EmptyState, ProgressBar } from '../components/ui/primitives'
import { SpeedChart } from '../components/ui/SpeedChart'
import { DownloadRow } from '../components/downloads/DownloadRow'
import {
  STATUS_LABELS,
  STATUS_TONES,
  getDownloadMetrics,
  getDownloadName,
} from '../lib/downloads'
import {
  formatBytes,
  formatSpeed,
  optionFirst,
  relativeTime,
  toNumber,
} from '../lib/format'
import { rpcHostLabel } from '../lib/aria2'

export function DashboardPage() {
  const {
    active,
    waiting,
    stopped,
    connection,
    globalStat,
    globalOptions,
    speedHistory,
    lastUpdated,
    refresh,
    pauseAll,
    resumeAll,
    setGlobalOptions,
  } = useAria2()
  const { openAddDialog } = useUi()
  const { settings } = useSettings()
  const connected = connection.status === 'connected'
  const downloadSpeed = toNumber(globalStat.downloadSpeed)
  const uploadSpeed = toNumber(globalStat.uploadSpeed)
  const peakSpeed = Math.max(0, ...speedHistory.map((sample) => sample.download))
  const pausedCount = waiting.filter((download) => download.status === 'paused').length
  const limit = toNumber(optionFirst(globalOptions['max-overall-download-limit']))
  const concurrency = toNumber(optionFirst(globalOptions['max-concurrent-downloads']))
  const recent = stopped.slice(0, 5)
  const queuePreview = waiting.slice(0, 5)

  const changeConcurrency = (delta: number) => {
    const next = Math.max(1, Math.min(64, (concurrency || 5) + delta))
    void setGlobalOptions({ 'max-concurrent-downloads': String(next) })
  }

  return (
    <div className="dashboard page">
      <section className="page-intro">
        <div>
          <div className="page-intro__eyebrow">
            <span className={`status-dot ${connected ? 'status-dot--online' : 'status-dot--offline'}`} />
            {connected ? 'aria2 connected' : connection.status === 'connecting' ? 'Connecting to aria2' : 'aria2 unavailable'}
          </div>
          <h2>Your download command center</h2>
          <p>
            {connected
              ? `Live from ${rpcHostLabel(settings.connection.rpcUrl)} · ${
                  lastUpdated ? `updated ${relativeTime(lastUpdated)}` : 'loading'
                }`
              : connection.error ?? 'Connect to aria2 in Settings to manage downloads.'}
          </p>
        </div>
        <div className="page-intro__actions">
          <Button
            variant="secondary"
            icon={RefreshCw}
            onClick={() => void refresh({ includeStopped: true })}
          >
            Refresh
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => openAddDialog()}>
            Add download
          </Button>
        </div>
      </section>

      <section className="stats-grid" aria-label="Download statistics">
        <article className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__icon stat-card__icon--accent">
              <Activity className="icon" aria-hidden="true" />
            </span>
            <span className="stat-card__label">Active</span>
          </div>
          <strong className="stat-card__value">{active.length}</strong>
          <span className="stat-card__meta">
            {waiting.length} queued · {pausedCount} paused
          </span>
        </article>
        <article className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__icon stat-card__icon--success">
              <ArrowDown className="icon" aria-hidden="true" />
            </span>
            <span className="stat-card__label">Download speed</span>
          </div>
          <strong className="stat-card__value">{formatSpeed(downloadSpeed)}</strong>
          <span className="stat-card__meta">
            {limit > 0 ? `Limit ${formatBytes(limit)}/s` : 'No global limit'}
            {peakSpeed > 0 ? ` · peak ${formatSpeed(peakSpeed)}` : ''}
          </span>
        </article>
        <article className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__icon stat-card__icon--violet">
              <ArrowUp className="icon" aria-hidden="true" />
            </span>
            <span className="stat-card__label">Upload speed</span>
          </div>
          <strong className="stat-card__value">{formatSpeed(uploadSpeed)}</strong>
          <span className="stat-card__meta">Seeding and torrent upload</span>
        </article>
        <article className="stat-card">
          <div className="stat-card__top">
            <span className="stat-card__icon stat-card__icon--amber">
              <Clock3 className="icon" aria-hidden="true" />
            </span>
            <span className="stat-card__label">History</span>
          </div>
          <strong className="stat-card__value">{stopped.length}</strong>
          <span className="stat-card__meta">Completed, failed, or removed</span>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="panel panel--bandwidth">
          <header className="panel__header">
            <div>
              <h3>Bandwidth</h3>
              <p>Real-time transfer speed reported by aria2</p>
            </div>
            <Badge tone={connected ? 'success' : 'neutral'} dot pulse={connected}>
              {connected ? 'Live' : 'Offline'}
            </Badge>
          </header>
          {settings.preferences.showSpeedGraph ? (
            <SpeedChart samples={speedHistory} />
          ) : (
            <div className="panel__empty-copy">
              The bandwidth graph is hidden. Enable it in Settings → Appearance.
            </div>
          )}
        </article>

        <article className="panel panel--control">
          <header className="panel__header">
            <div>
              <h3>Runtime controls</h3>
              <p>Changes apply to this aria2 daemon</p>
            </div>
            <Gauge className="panel__header-icon icon" aria-hidden="true" />
          </header>
          <div className="control-stack">
            <div className="control-row">
              <div className="control-row__copy">
                <span>Simultaneous downloads</span>
                <small>aria2 max-concurrent-downloads</small>
              </div>
              <div className="stepper">
                <button
                  type="button"
                  aria-label="Decrease simultaneous downloads"
                  onClick={() => changeConcurrency(-1)}
                  disabled={!connected}
                >
                  −
                </button>
                <span>{concurrency || '–'}</span>
                <button
                  type="button"
                  aria-label="Increase simultaneous downloads"
                  onClick={() => changeConcurrency(1)}
                  disabled={!connected}
                >
                  +
                </button>
              </div>
            </div>
            <div className="control-row">
              <div className="control-row__copy">
                <span>Connection</span>
                <small>{rpcHostLabel(settings.connection.rpcUrl)}</small>
              </div>
              <Badge tone={connected ? 'success' : 'danger'} dot>
                {connected ? 'Online' : 'Offline'}
              </Badge>
            </div>
            <div className="control-actions">
              <Button
                variant="secondary"
                size="sm"
                icon={Pause}
                onClick={() => void pauseAll()}
                disabled={!connected}
              >
                Pause all
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={Play}
                onClick={() => void resumeAll()}
                disabled={!connected}
              >
                Resume all
              </Button>
            </div>
            <div className="control-note">
              {connection.version ? (
                <>
                  <Wifi className="icon" aria-hidden="true" />
                  aria2 {connection.version.version} · {connection.latencyMs} ms RPC latency
                </>
              ) : (
                <>
                  <WifiOff className="icon" aria-hidden="true" />
                  Not connected to an aria2 daemon
                </>
              )}
            </div>
          </div>
        </article>
      </section>

      <section className="panel">
        <header className="panel__header">
          <div>
            <h3>Active downloads</h3>
            <p>{active.length > 0 ? `${active.length} transferring right now` : 'Nothing is transferring right now'}</p>
          </div>
          <Link to="/downloads" className="text-link">
            View all
          </Link>
        </header>
        {active.length > 0 ? (
          <div className="download-list">
            {active.slice(0, 5).map((download) => (
              <DownloadRow key={download.gid} download={download} compact />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={ArrowDown}
            title="No active downloads"
            description="Add a link, torrent, or Metalink and aria2 will start fetching it."
            action={
              <Button variant="primary" size="sm" icon={Plus} onClick={() => openAddDialog()}>
                Add download
              </Button>
            }
            compact
          />
        )}
      </section>

      <section className="dashboard-bottom-grid">
        <article className="panel">
          <header className="panel__header">
            <div>
              <h3>Up next</h3>
              <p>Queue order is priority in aria2</p>
            </div>
            <Link to="/queue" className="text-link">
              Manage queue
            </Link>
          </header>
          {queuePreview.length > 0 ? (
            <ol className="queue-preview">
              {queuePreview.map((download, index) => {
                const metrics = getDownloadMetrics(download)
                return (
                  <li key={download.gid}>
                    <span className="queue-preview__position">{index + 1}</span>
                    <Link to={`/downloads/${download.gid}`} className="queue-preview__body">
                      <span className="queue-preview__name">{getDownloadName(download)}</span>
                      <ProgressBar value={metrics.progress} size="sm" tone="muted" />
                    </Link>
                    <Badge tone={STATUS_TONES[download.status]}>{STATUS_LABELS[download.status]}</Badge>
                  </li>
                )
              })}
            </ol>
          ) : (
            <EmptyState
              icon={ListOrdered}
              title="Queue is empty"
              description="Waiting and paused downloads appear here in aria2 order."
              compact
            />
          )}
        </article>

        <article className="panel">
          <header className="panel__header">
            <div>
              <h3>Recent results</h3>
              <p>Latest entries from aria2 history</p>
            </div>
            <Link to="/history" className="text-link">
              Open history
            </Link>
          </header>
          {recent.length > 0 ? (
            <ul className="activity-list">
              {recent.map((download) => {
                const metrics = getDownloadMetrics(download)
                return (
                  <li key={download.gid}>
                    <span className={`activity-list__icon activity-list__icon--${download.status}`}>
                      {download.status === 'complete' ? (
                        <CheckCircle2 className="icon" aria-hidden="true" />
                      ) : download.status === 'error' ? (
                        <Zap className="icon" aria-hidden="true" />
                      ) : (
                        <Clock3 className="icon" aria-hidden="true" />
                      )}
                    </span>
                    <Link to={`/downloads/${download.gid}`} className="activity-list__body">
                      <span className="activity-list__name">{getDownloadName(download)}</span>
                      <span className="activity-list__meta">
                        {STATUS_LABELS[download.status]} · {formatBytes(metrics.completed)}
                        {metrics.total > 0 ? ` of ${formatBytes(metrics.total)}` : ''}
                      </span>
                    </Link>
                    <Badge tone={STATUS_TONES[download.status]}>{STATUS_LABELS[download.status]}</Badge>
                  </li>
                )
              })}
            </ul>
          ) : (
            <EmptyState
              icon={Clock3}
              title="No results yet"
              description="Completed and failed downloads will appear here."
              compact
            />
          )}
        </article>
      </section>
    </div>
  )
}
