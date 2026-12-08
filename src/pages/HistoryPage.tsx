import { useDeferredValue, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Clock3,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import { useAria2 } from '../context/Aria2Context'
import { useSettings } from '../context/SettingsContext'
import { Button, EmptyState, IconButton, Input } from '../components/ui/primitives'
import { DownloadRow } from '../components/downloads/DownloadRow'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { canRetry, matchesSearch, sortDownloads, type DownloadSort } from '../lib/downloads'
import { Select } from '../components/ui/primitives'

type HistoryFilter = 'all' | 'complete' | 'error' | 'removed'

interface ConfirmState {
  title: string
  description: string
  confirmLabel: string
  onConfirm: () => void | Promise<void>
}

export function HistoryPage() {
  const { stopped, refresh, removeResults, purgeResults, retryDownload } = useAria2()
  const { settings } = useSettings()
  const [filter, setFilter] = useState<HistoryFilter>(
    settings.preferences.defaultHistoryFilter,
  )
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [sort, setSort] = useState<DownloadSort>('default')
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [confirm, setConfirm] = useState<ConfirmState>()

  const counts = useMemo(
    () => ({
      all: stopped.length,
      complete: stopped.filter((download) => download.status === 'complete').length,
      error: stopped.filter((download) => download.status === 'error').length,
      removed: stopped.filter((download) => download.status === 'removed').length,
    }),
    [stopped],
  )

  const filtered = useMemo(
    () =>
      sortDownloads(
        stopped.filter(
          (download) =>
            (filter === 'all' || download.status === filter) &&
            matchesSearch(download, deferredSearch),
        ),
        sort,
      ),
    [deferredSearch, filter, sort, stopped],
  )

  const selectedDownloads = stopped.filter((download) => selected.has(download.gid))
  const selectedErrors = selectedDownloads.filter(canRetry)
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((download) => selected.has(download.gid))

  const toggleAllVisible = () => {
    setSelected((current) => {
      const next = new Set(current)
      if (allVisibleSelected) {
        for (const download of filtered) next.delete(download.gid)
      } else {
        for (const download of filtered) next.add(download.gid)
      }
      return next
    })
  }

  const requestClearSelected = () => {
    if (selected.size === 0) return
    setConfirm({
      title: `Clear ${selected.size} history entr${selected.size === 1 ? 'y' : 'ies'}?`,
      description:
        'These results will be removed from aria2 history. Downloaded files already on disk are not deleted.',
      confirmLabel: 'Clear results',
      onConfirm: async () => {
        await removeResults([...selected])
        setSelected(new Set())
      },
    })
  }

  const requestPurge = () => {
    setConfirm({
      title: 'Clear all download history?',
      description:
        'Every completed, failed, and removed result is cleared from aria2. Files on disk are not touched.',
      confirmLabel: 'Clear history',
      onConfirm: async () => {
        await purgeResults()
        setSelected(new Set())
      },
    })
  }

  const retrySelected = async () => {
    for (const download of selectedErrors) {
      await retryDownload(download.gid)
    }
    setSelected(new Set())
  }

  return (
    <div className="history-page page">
      <section className="page-intro">
        <div>
          <h2>Completed & failed transfers</h2>
          <p>aria2's result list, with retry and cleanup tools. Files on disk are never deleted here.</p>
        </div>
        <div className="page-intro__actions">
          <Button
            variant="secondary"
            icon={RefreshCw}
            onClick={() => void refresh({ includeStopped: true })}
          >
            Refresh
          </Button>
          <Button variant="danger" icon={Trash2} onClick={requestPurge} disabled={stopped.length === 0}>
            Clear history
          </Button>
        </div>
      </section>

      <section className="history-stats">
        <button
          type="button"
          className={`history-stat${filter === 'all' ? ' is-active' : ''}`}
          onClick={() => setFilter('all')}
        >
          <span className="history-stat__icon"><Clock3 className="icon" aria-hidden="true" /></span>
          <span><strong>{counts.all}</strong> All results</span>
        </button>
        <button
          type="button"
          className={`history-stat${filter === 'complete' ? ' is-active' : ''}`}
          onClick={() => setFilter('complete')}
        >
          <span className="history-stat__icon history-stat__icon--success"><CheckCircle2 className="icon" aria-hidden="true" /></span>
          <span><strong>{counts.complete}</strong> Completed</span>
        </button>
        <button
          type="button"
          className={`history-stat${filter === 'error' ? ' is-active' : ''}`}
          onClick={() => setFilter('error')}
        >
          <span className="history-stat__icon history-stat__icon--danger"><XCircle className="icon" aria-hidden="true" /></span>
          <span><strong>{counts.error}</strong> Failed</span>
        </button>
        <button
          type="button"
          className={`history-stat${filter === 'removed' ? ' is-active' : ''}`}
          onClick={() => setFilter('removed')}
        >
          <span className="history-stat__icon"><X className="icon" aria-hidden="true" /></span>
          <span><strong>{counts.removed}</strong> Removed</span>
        </button>
      </section>

      <section className="downloads-panel">
        <div className="downloads-toolbar downloads-toolbar--history">
          <div className="filter-chips" role="group" aria-label="Filter history">
            {(['all', 'complete', 'error', 'removed'] as HistoryFilter[]).map((item) => (
              <button
                key={item}
                type="button"
                className={`filter-chip${filter === item ? ' is-active' : ''}`}
                aria-pressed={filter === item}
                onClick={() => setFilter(item)}
              >
                {item === 'all' ? 'All' : item === 'error' ? 'Failed' : item[0].toUpperCase() + item.slice(1)}
                {counts[item] > 0 && <span className="filter-chip__count">{counts[item]}</span>}
              </button>
            ))}
          </div>
          <div className="downloads-tools">
            <div className="search-box">
              <Search className="icon" aria-hidden="true" />
              <Input
                aria-label="Search history"
                placeholder="Search history…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button type="button" className="search-box__clear" aria-label="Clear search" onClick={() => setSearch('')}>
                  <X className="icon" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="sort-control">
              <Select
                aria-label="Sort history"
                value={sort}
                onChange={(event) => setSort(event.target.value as DownloadSort)}
              >
                <option value="default">aria2 order</option>
                <option value="name">Name</option>
                <option value="size">Size</option>
                <option value="status">Status</option>
              </Select>
            </div>
          </div>
        </div>

        <div className="list-toolbar">
          <label className="checkbox list-toolbar__select-all">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleAllVisible}
              aria-label="Select all visible history entries"
            />
            <span className="checkbox__box" aria-hidden="true" />
            <span>{selected.size > 0 ? `${selected.size} selected` : `${filtered.length} entries`}</span>
          </label>
          <span className="list-toolbar__hint">
            aria2 keeps a bounded result list; older entries may be dropped by its configuration.
          </span>
        </div>

        {filtered.length > 0 ? (
          <div className="download-list download-list--page">
            {filtered.map((download) => (
              <DownloadRow
                key={download.gid}
                download={download}
                selected={selected.has(download.gid)}
                onSelectionChange={(checked) =>
                  setSelected((current) => {
                    const next = new Set(current)
                    if (checked) next.add(download.gid)
                    else next.delete(download.gid)
                    return next
                  })
                }
                showPath
              />
            ))}
          </div>
        ) : stopped.length === 0 ? (
          <EmptyState
            icon={Clock3}
            title="No download history"
            description="Completed, failed, and removed transfers will appear here."
          />
        ) : (
          <EmptyState
            icon={Search}
            title="No matching history entries"
            description="Try a different filter or search term."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setFilter('all')
                  setSearch('')
                }}
              >
                Clear filters
              </Button>
            }
          />
        )}
      </section>

      {selected.size > 0 && (
        <div className="bulk-bar" role="region" aria-label="History bulk actions">
          <div className="bulk-bar__count"><strong>{selected.size}</strong> selected</div>
          <div className="bulk-bar__actions">
            {selectedErrors.length > 0 && (
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void retrySelected()}>
                Retry failed
              </Button>
            )}
            <Button size="sm" variant="danger" icon={Trash2} onClick={requestClearSelected}>
              Clear results
            </Button>
            <IconButton label="Clear selection" icon={X} size="sm" onClick={() => setSelected(new Set())} />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        description={confirm?.description ?? ''}
        confirmLabel={confirm?.confirmLabel}
        onClose={() => setConfirm(undefined)}
        onConfirm={() => {
          const action = confirm?.onConfirm
          setConfirm(undefined)
          void action?.()
        }}
      />
    </div>
  )
}
