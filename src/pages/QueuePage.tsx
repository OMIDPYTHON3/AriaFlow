import { Link } from 'react-router-dom'
import {
  ArrowUp,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Clock3,
  ListOrdered,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { useAria2 } from '../context/Aria2Context'
import { useSchedule } from '../context/ScheduleContext'
import { useUi } from '../context/UiContext'
import { Badge, Button, EmptyState, IconButton, ProgressBar } from '../components/ui/primitives'
import { DownloadRow } from '../components/downloads/DownloadRow'
import {
  STATUS_LABELS,
  STATUS_TONES,
  getDownloadMetrics,
  getDownloadName,
} from '../lib/downloads'
import { formatBytes, formatSpeed, optionFirst, relativeTime, toNumber } from '../lib/format'

export function QueuePage() {
  const {
    active,
    waiting,
    connection,
    globalOptions,
    setGlobalOptions,
    pauseAll,
    resumeAll,
    reorderDownload,
    forceStartDownloads,
    resumeDownloads,
  } = useAria2()
  const { openAddDialog } = useUi()
  const { tasks, startScheduledNow, cancelSchedule } = useSchedule()
  const concurrency = toNumber(optionFirst(globalOptions['max-concurrent-downloads']))
  const downloadLimit = toNumber(optionFirst(globalOptions['max-overall-download-limit']))
  const paused = waiting.filter((download) => download.status === 'paused')
  const scheduledByGid = new Map(tasks.map((task) => [task.gid, task]))
  const connected = connection.status === 'connected'

  const changeConcurrency = (delta: number) => {
    const next = Math.max(1, Math.min(64, (concurrency || 5) + delta))
    void setGlobalOptions({ 'max-concurrent-downloads': String(next) })
  }

  return (
    <div className="queue-page page">
      <section className="page-intro">
        <div>
          <h2>Queue & concurrency</h2>
          <p>aria2 uses queue position as priority. Move items to change what starts next.</p>
        </div>
        <div className="page-intro__actions">
          <Button variant="secondary" icon={Pause} onClick={() => void pauseAll()} disabled={!connected}>
            Pause all
          </Button>
          <Button variant="secondary" icon={Play} onClick={() => void resumeAll()} disabled={!connected}>
            Resume all
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => openAddDialog()}>
            Add download
          </Button>
        </div>
      </section>

      <section className="queue-controls">
        <article className="queue-control-card">
          <span className="queue-control-card__icon">
            <ListOrdered className="icon" aria-hidden="true" />
          </span>
          <div className="queue-control-card__copy">
            <span>Simultaneous downloads</span>
            <small>How many aria2 transfers run at once</small>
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
        </article>
        <article className="queue-control-card">
          <span className="queue-control-card__icon queue-control-card__icon--violet">
            <Clock3 className="icon" aria-hidden="true" />
          </span>
          <div className="queue-control-card__copy">
            <span>Global speed limit</span>
            <small>{downloadLimit > 0 ? `${formatBytes(downloadLimit)}/s` : 'Unlimited'}</small>
          </div>
          <Badge tone={downloadLimit > 0 ? 'warning' : 'neutral'}>
            {downloadLimit > 0 ? 'Limited' : 'No limit'}
          </Badge>
        </article>
        <article className="queue-control-card">
          <span className="queue-control-card__icon queue-control-card__icon--success">
            <ArrowUp className="icon" aria-hidden="true" />
          </span>
          <div className="queue-control-card__copy">
            <span>Queue snapshot</span>
            <small>
              {active.length} active · {waiting.length} waiting · {paused.length} paused
            </small>
          </div>
          <Badge tone={connected ? 'success' : 'danger'} dot>
            {connected ? 'Live' : 'Offline'}
          </Badge>
        </article>
      </section>

      <section className="queue-layout">
        <article className="panel queue-panel">
          <header className="panel__header">
            <div>
              <h3>Waiting queue</h3>
              <p>Top of this list starts next when a slot opens</p>
            </div>
            <Badge tone="neutral">{waiting.length} items</Badge>
          </header>
          {waiting.length === 0 ? (
            <EmptyState
              icon={ListOrdered}
              title="The queue is clear"
              description="New downloads are added here when all active slots are full."
              compact
            />
          ) : (
            <ol className="queue-list">
              {waiting.map((download, index) => {
                const metrics = getDownloadMetrics(download)
                const schedule = scheduledByGid.get(download.gid)
                return (
                  <li className="queue-item" key={download.gid}>
                    <span className="queue-item__position">{index + 1}</span>
                    <div className="queue-item__body">
                      <div className="queue-item__title">
                        <Link to={`/downloads/${download.gid}`}>{getDownloadName(download)}</Link>
                        <Badge tone={STATUS_TONES[download.status]} dot>
                          {STATUS_LABELS[download.status]}
                        </Badge>
                        {schedule && (
                          <Badge tone="warning">
                            <CalendarClock className="icon" aria-hidden="true" />
                            {relativeTime(schedule.at)}
                          </Badge>
                        )}
                      </div>
                      <ProgressBar value={metrics.progress} size="sm" tone="muted" />
                      <div className="queue-item__meta">
                        <span>
                          {formatBytes(metrics.completed)}
                          {metrics.total > 0 ? ` / ${formatBytes(metrics.total)}` : ''}
                        </span>
                        <span>{metrics.progress.toFixed(0)}%</span>
                        {download.status === 'paused' && <span>Paused by you or by schedule</span>}
                      </div>
                    </div>
                    <div className="queue-item__reorder">
                      <IconButton
                        label="Move to top"
                        icon={ChevronsUp}
                        size="sm"
                        disabled={index === 0}
                        onClick={() => void reorderDownload(download.gid, 'top')}
                      />
                      <IconButton
                        label="Move up"
                        icon={ChevronUp}
                        size="sm"
                        disabled={index === 0}
                        onClick={() => void reorderDownload(download.gid, 'up')}
                      />
                      <IconButton
                        label="Move down"
                        icon={ChevronDown}
                        size="sm"
                        disabled={index === waiting.length - 1}
                        onClick={() => void reorderDownload(download.gid, 'down')}
                      />
                      <IconButton
                        label="Move to bottom"
                        icon={ChevronsDown}
                        size="sm"
                        disabled={index === waiting.length - 1}
                        onClick={() => void reorderDownload(download.gid, 'bottom')}
                      />
                    </div>
                    <div className="queue-item__actions">
                      {download.status === 'paused' && (
                        <IconButton
                          label="Resume"
                          icon={Play}
                          size="sm"
                          onClick={() => void resumeDownloads([download.gid])}
                        />
                      )}
                      <IconButton
                        label="Force start"
                        icon={ArrowUp}
                        size="sm"
                        onClick={() => void forceStartDownloads([download.gid])}
                      />
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </article>

        <div className="queue-side">
          <article className="panel">
            <header className="panel__header">
              <div>
                <h3>Active now</h3>
                <p>{active.length} transferring</p>
              </div>
              <Badge tone={active.length > 0 ? 'active' : 'neutral'} dot pulse={active.length > 0}>
                {active.length > 0 ? formatSpeed(active.reduce((sum, item) => sum + toNumber(item.downloadSpeed), 0)) : 'Idle'}
              </Badge>
            </header>
            {active.length > 0 ? (
              <div className="download-list queue-active-list">
                {active.map((download) => (
                  <DownloadRow key={download.gid} download={download} compact />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Play}
                title="No active transfers"
                description="aria2 is idle. Queued downloads will start as slots free up."
                compact
              />
            )}
          </article>

          <article className="panel">
            <header className="panel__header">
              <div>
                <h3>Scheduled</h3>
                <p>Starts while AriaFlow is open</p>
              </div>
              <CalendarClock className="panel__header-icon icon" aria-hidden="true" />
            </header>
            {tasks.length > 0 ? (
              <ul className="schedule-list">
                {tasks.map((task) => (
                  <li key={task.gid} className="schedule-item">
                    <span className="schedule-item__icon">
                      <CalendarClock className="icon" aria-hidden="true" />
                    </span>
                    <div className="schedule-item__body">
                      <strong>{task.name}</strong>
                      <span>{new Date(task.at).toLocaleString()} · {relativeTime(task.at)}</span>
                      {task.error && <em>{task.error}</em>}
                    </div>
                    <div className="schedule-item__actions">
                      <IconButton
                        label="Start now"
                        icon={Play}
                        size="sm"
                        onClick={() => void startScheduledNow(task.gid)}
                      />
                      <IconButton
                        label="Cancel schedule"
                        icon={X}
                        size="sm"
                        onClick={() => cancelSchedule(task.gid)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={CalendarClock}
                title="Nothing scheduled"
                description="Set a start time in the Add download dialog to plan a transfer."
                compact
              />
            )}
            {tasks.length > 0 && (
              <p className="panel__footnote">
                Cancelling a schedule leaves its download paused. Scheduled starts require this app
                to be open at the due time; overdue tasks start when you return.
              </p>
            )}
          </article>

          <article className="panel panel--muted">
            <div className="queue-tip">
              <Trash2 className="icon" aria-hidden="true" />
              <div>
                <h3>Managing the queue</h3>
                <p>
                  Reordering calls aria2's <code>changePosition</code> directly. Removing downloads
                  and clearing results lives in Downloads and History.
                </p>
                <Link to="/downloads" className="text-link">
                  Open downloads
                </Link>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  )
}
