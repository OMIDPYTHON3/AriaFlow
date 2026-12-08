import { useDeferredValue, useMemo, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUpDown,
  Download,
  Gauge,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useAria2 } from '../context/Aria2Context'
import { useUi } from '../context/UiContext'
import { useSettings } from '../context/SettingsContext'
import { Button, EmptyState, IconButton, Input, Select } from '../components/ui/primitives'
import { ActionMenu, type MenuItem } from '../components/ui/ActionMenu'
import { DownloadRow } from '../components/downloads/DownloadRow'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import {
  ExportDownloadsDialog,
  ImportDownloadsDialog,
} from '../components/downloads/TransferDialogs'
import {
  isTorrent,
  matchesFilter,
  matchesSearch,
  sortDownloads,
  type DownloadFilter,
  type DownloadSort,
} from '../lib/downloads'

interface ConfirmState {
  title: string
  description: string
  confirmLabel: string
  onConfirm: () => void | Promise<void>
}

const FILTERS: Array<{ value: DownloadFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'waiting', label: 'Queued' },
  { value: 'paused', label: 'Paused' },
  { value: 'complete', label: 'Complete' },
  { value: 'error', label: 'Failed' },
  { value: 'torrent', label: 'Torrents' },
]

export function DownloadsPage() {
  const {
    active,
    waiting,
    stopped,
    isLoading,
    refresh,
    pauseDownloads,
    resumeDownloads,
    forceStartDownloads,
    removeDownloads,
    pauseAll,
    resumeAll,
    purgeResults,
    saveSession,
  } = useAria2()
  const { openAddDialog } = useUi()
  const { settings } = useSettings()
  const [filter, setFilter] = useState<DownloadFilter>('all')
  const [sort, setSort] = useState<DownloadSort>('default')
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [exportOpen, setExportOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmState>()

  const allItems = useMemo(() => [...active, ...waiting, ...stopped], [active, waiting, stopped])
  const filtered = useMemo(
    () =>
      sortDownloads(
        allItems.filter(
          (download) =>
            matchesFilter(download, filter) && matchesSearch(download, deferredSearch),
        ),
        sort,
      ),
    [allItems, deferredSearch, filter, sort],
  )
  const selectedDownloads = allItems.filter((download) => selected.has(download.gid))
  const selectedActive = selectedDownloads.filter((download) => download.status === 'active')
  const selectedPaused = selectedDownloads.filter((download) => download.status === 'paused')
  const selectedStartable = selectedDownloads.filter(
    (download) => download.status === 'waiting' || download.status === 'paused',
  )
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((download) => selected.has(download.gid))

  const counts = useMemo<Record<DownloadFilter, number>>(
    () => ({
      all: allItems.length,
      active: active.length,
      waiting: waiting.filter((download) => download.status === 'waiting').length,
      paused: waiting.filter((download) => download.status === 'paused').length,
      error: stopped.filter((download) => download.status === 'error').length,
      complete: stopped.filter((download) => download.status === 'complete').length,
      removed: stopped.filter((download) => download.status === 'removed').length,
      torrent: allItems.filter(isTorrent).length,
    }),
    [active, allItems, stopped, waiting],
  )

  const clearFilters = () => {
    setFilter('all')
    setSearch('')
    setSort('default')
  }

  const toggleSelected = (gid: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(gid)
      else next.delete(gid)
      return next
    })
  }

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

  const requestBulkRemove = () => {
    if (selected.size === 0) return
    const perform = async () => {
      await removeDownloads([...selected])
      setSelected(new Set())
    }
    if (!settings.preferences.confirmRemovals) {
      void perform()
      return
    }
    setConfirm({
      title: `Remove ${selected.size} download${selected.size === 1 ? '' : 's'}?`,
      description:
        'Active transfers will stop. Finished results will be cleared from aria2 history. Files already written to disk are not deleted.',
      confirmLabel: 'Remove downloads',
      onConfirm: perform,
    })
  }

  const menuItems: MenuItem[] = [
    { label: 'Pause all', icon: Pause, onSelect: () => void pauseAll() },
    { label: 'Resume all', icon: Play, onSelect: () => void resumeAll() },
    { label: 'Save aria2 session', icon: Save, onSelect: () => void saveSession(), separatorBefore: true },
    {
      label: 'Purge finished results',
      icon: Trash2,
      tone: 'danger',
      separatorBefore: true,
      onSelect: () =>
        setConfirm({
          title: 'Purge all finished results?',
          description:
            'Completed, failed, and removed entries are cleared from aria2 history. Files on disk are not touched.',
          confirmLabel: 'Purge results',
          onConfirm: purgeResults,
        }),
    },
  ]

  return (
    <div className="downloads-page page">
      <section className="page-intro">
        <div>
          <h2>Every transfer, in one place</h2>
          <p>Monitor progress, tune connections, and manage aria2's queue and history.</p>
        </div>
        <div className="page-intro__actions">
          <Button variant="secondary" icon={Upload} onClick={() => setImportOpen(true)}>
            Import
          </Button>
          <Button variant="secondary" icon={Download} onClick={() => setExportOpen(true)}>
            Export
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => openAddDialog()}>
            Add download
          </Button>
        </div>
      </section>

      <section className="downloads-panel">
        <div className="downloads-toolbar">
          <div className="filter-chips" role="group" aria-label="Filter downloads">
            {FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`filter-chip${filter === item.value ? ' is-active' : ''}`}
                aria-pressed={filter === item.value}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
                {counts[item.value] > 0 && (
                  <span className="filter-chip__count">{counts[item.value]}</span>
                )}
              </button>
            ))}
          </div>
          <div className="downloads-tools">
            <div className="search-box">
              <Search className="icon" aria-hidden="true" />
              <Input
                aria-label="Search downloads"
                placeholder="Search name, URL, GID…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="search-box__clear"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                >
                  <X className="icon" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="sort-control">
              <ArrowUpDown className="icon" aria-hidden="true" />
              <Select
                aria-label="Sort downloads"
                value={sort}
                onChange={(event) => setSort(event.target.value as DownloadSort)}
              >
                <option value="default">Queue order</option>
                <option value="name">Name</option>
                <option value="progress">Progress</option>
                <option value="speed">Speed</option>
                <option value="size">Size</option>
                <option value="status">Status</option>
              </Select>
            </div>
            <IconButton
              label="Refresh downloads"
              icon={RefreshCw}
              onClick={() => void refresh({ includeStopped: true })}
            />
            <ActionMenu items={menuItems} label="Download list actions" />
          </div>
        </div>

        <div className="list-toolbar">
          <label className="checkbox list-toolbar__select-all">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleAllVisible}
              aria-label="Select all visible downloads"
            />
            <span className="checkbox__box" aria-hidden="true">
              <CheckIcon />
            </span>
            <span>
              {selected.size > 0
                ? `${selected.size} selected`
                : `${filtered.length} item${filtered.length === 1 ? '' : 's'}`}
            </span>
          </label>
          <span className="list-toolbar__hint">
            {filter === 'all' ? 'Active, queue, and history' : FILTERS.find((item) => item.value === filter)?.label}
            {search ? ` matching “${search}”` : ''}
          </span>
        </div>

        {isLoading && allItems.length === 0 ? (
          <div className="download-skeletons" aria-label="Loading downloads">
            {[0, 1, 2, 3].map((index) => (
              <div className="download-skeleton" key={index}>
                <span className="skeleton skeleton--icon" />
                <span className="download-skeleton__body">
                  <span className="skeleton skeleton--title" />
                  <span className="skeleton skeleton--bar" />
                </span>
              </div>
            ))}
          </div>
        ) : filtered.length > 0 ? (
          <div className="download-list download-list--page">
            {filtered.map((download) => (
              <DownloadRow
                key={download.gid}
                download={download}
                selected={selected.has(download.gid)}
                onSelectionChange={(checked) => toggleSelected(download.gid, checked)}
                showPath
              />
            ))}
          </div>
        ) : allItems.length === 0 ? (
          <EmptyState
            icon={ArrowDownToLine}
            title="No downloads yet"
            description="Send aria2 a link, torrent, or Metalink to start your first download."
            action={
              <Button variant="primary" icon={Plus} onClick={() => openAddDialog()}>
                Add download
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Search}
            title="No matching downloads"
            description="Try another search term or clear the current filters."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        )}
      </section>

      {selected.size > 0 && (
        <div className="bulk-bar" role="region" aria-label="Bulk actions">
          <div className="bulk-bar__count">
            <strong>{selected.size}</strong> selected
          </div>
          <div className="bulk-bar__actions">
            {selectedActive.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                icon={Pause}
                onClick={() => void pauseDownloads(selectedActive.map((download) => download.gid))}
              >
                Pause
              </Button>
            )}
            {selectedPaused.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                icon={Play}
                onClick={() => void resumeDownloads(selectedPaused.map((download) => download.gid))}
              >
                Resume
              </Button>
            )}
            {selectedStartable.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                icon={Gauge}
                onClick={() =>
                  void forceStartDownloads(selectedStartable.map((download) => download.gid))
                }
              >
                Force start
              </Button>
            )}
            <Button size="sm" variant="danger" icon={Trash2} onClick={requestBulkRemove}>
              Remove
            </Button>
            <IconButton
              label="Clear selection"
              icon={X}
              size="sm"
              onClick={() => setSelected(new Set())}
            />
          </div>
        </div>
      )}

      <ExportDownloadsDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <ImportDownloadsDialog open={importOpen} onClose={() => setImportOpen(false)} />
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

function CheckIcon() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2 6.2 4.7 9 10 3.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
