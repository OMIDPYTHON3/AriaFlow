import { useLocation } from 'react-router-dom'
import { Moon, Plus, RefreshCw, Sun, Wifi, WifiOff } from 'lucide-react'
import { useAria2 } from '../../context/Aria2Context'
import { useUi } from '../../context/UiContext'
import { useSettings } from '../../context/SettingsContext'
import { Button, IconButton } from '../ui/primitives'
import { GlobalLimitControl } from './GlobalLimitControl'
import { formatSpeed, toNumber } from '../../lib/format'
import { cn } from '../../lib/cn'

function pageTitle(pathname: string): string {
  if (pathname === '/') return 'Overview'
  if (pathname.startsWith('/downloads/')) return 'Download details'
  if (pathname.startsWith('/downloads')) return 'Downloads'
  if (pathname.startsWith('/queue')) return 'Queue'
  if (pathname.startsWith('/history')) return 'History'
  if (pathname.startsWith('/settings')) return 'Settings'
  return 'AriaFlow'
}

export function Topbar() {
  const location = useLocation()
  const { openAddDialog } = useUi()
  const { resolvedTheme, updatePreferences } = useSettings()
  const { connection, globalStat, refresh, wsConnected } = useAria2()
  const title = pageTitle(location.pathname)
  const connected = connection.status === 'connected'
  const statusLabel = connected ? (wsConnected ? 'Live' : 'Polling') : connection.status === 'connecting' ? 'Connecting' : 'Offline'

  return (
    <header className="topbar">
      <div className="topbar__title">
        <span className="topbar__eyebrow">AriaFlow</span>
        <h1>{title}</h1>
      </div>
      <div className="topbar__actions">
        <div className="topbar__speed" aria-label="Current transfer speed">
          <span className="topbar__speed-item">
            <span className="topbar__speed-arrow">↓</span>
            {formatSpeed(toNumber(globalStat.downloadSpeed))}
          </span>
          <span className="topbar__speed-item topbar__speed-item--upload">
            <span className="topbar__speed-arrow">↑</span>
            {formatSpeed(toNumber(globalStat.uploadSpeed))}
          </span>
        </div>
        <GlobalLimitControl />
        <button
          type="button"
          className={cn('connection-pill', connected ? 'connection-pill--online' : 'connection-pill--offline')}
          onClick={() => void refresh()}
          aria-label={`aria2 connection: ${statusLabel}. ${connected ? 'Refresh now' : 'Retry connection'}`}
          title={connected ? 'Connection healthy · click to refresh' : connection.error ?? 'Retry connection'}
        >
          <span className={cn('status-dot', connected ? 'status-dot--online' : 'status-dot--offline', connected && 'status-dot--pulse')} aria-hidden="true" />
          <span>{statusLabel}</span>
          {connected ? (
            <Wifi className="icon" aria-hidden="true" />
          ) : (
            <WifiOff className="icon" aria-hidden="true" />
          )}
          {!connected && connection.status !== 'connecting' && (
            <RefreshCw className="icon connection-pill__retry" aria-hidden="true" />
          )}
        </button>
        <IconButton
          className="topbar__theme"
          label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          icon={resolvedTheme === 'dark' ? Sun : Moon}
          onClick={() => updatePreferences({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })}
        />
        <Button
          variant="primary"
          icon={Plus}
          onClick={() => openAddDialog()}
          className="topbar__add"
          aria-label="Add download"
        >
          <span className="topbar__add-label">Add download</span>
        </Button>
      </div>
    </header>
  )
}
