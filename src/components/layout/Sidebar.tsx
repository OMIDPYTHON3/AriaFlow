import { NavLink } from 'react-router-dom'
import {
  ArrowDownToLine,
  Clock3,
  LayoutDashboard,
  ListOrdered,
  Moon,
  Settings,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useAria2 } from '../../context/Aria2Context'
import { useSettings } from '../../context/SettingsContext'
import { rpcHostLabel } from '../../lib/aria2'
import { formatSpeed, toNumber } from '../../lib/format'
import { cn } from '../../lib/cn'

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/downloads', label: 'Downloads', icon: ArrowDownToLine },
  { to: '/queue', label: 'Queue', icon: ListOrdered },
  { to: '/history', label: 'History', icon: Clock3 },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const

export function Sidebar() {
  const { active, waiting, stopped, connection, wsConnected, globalStat } = useAria2()
  const { settings, updatePreferences, resolvedTheme } = useSettings()
  const connected = connection.status === 'connected'
  const activeCount = active.length
  const waitingCount = waiting.length
  const historyCount = stopped.length
  const counts: Record<string, number> = {
    '/downloads': activeCount,
    '/queue': waitingCount,
    '/history': historyCount,
  }

  return (
    <aside className="sidebar">
      <NavLink to="/" className="brand" aria-label="AriaFlow home">
        <span className="brand__mark">
          <ArrowDownToLine className="icon" aria-hidden="true" />
        </span>
        <span className="brand__text">
          <span className="brand__name">AriaFlow</span>
          <span className="brand__tagline">Download manager</span>
        </span>
      </NavLink>

      <nav className="sidebar__nav" aria-label="Primary navigation">
        <span className="sidebar__section-label">Workspace</span>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const count = counts[item.to]
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              className={({ isActive }) => cn('nav-item', isActive && 'is-active')}
            >
              <Icon className="icon" aria-hidden="true" />
              <span>{item.label}</span>
              {typeof count === 'number' && count > 0 && (
                <span className="nav-item__count">{count > 99 ? '99+' : count}</span>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="sidebar__footer">
        <div className="connection-card">
          <div className="connection-card__top">
            <span
              className={cn(
                'status-dot',
                connected ? 'status-dot--online' : 'status-dot--offline',
                connected && 'status-dot--pulse',
              )}
              aria-hidden="true"
            />
            <span className="connection-card__status">
              {connected ? (wsConnected ? 'Live connection' : 'Polling connection') : connection.status === 'connecting' ? 'Connecting…' : 'aria2 offline'}
            </span>
            {connected ? (
              <Wifi className="connection-card__icon icon" aria-hidden="true" />
            ) : (
              <WifiOff className="connection-card__icon icon" aria-hidden="true" />
            )}
          </div>
          <p className="connection-card__host" title="aria2 RPC host">
            {rpcHostLabel(settings.connection.rpcUrl)}
          </p>
          <div className="connection-card__meta">
            <span>↓ {formatSpeed(toNumber(globalStat.downloadSpeed))}</span>
            <span>{connection.version ? `aria2 ${connection.version.version}` : 'Not connected'}</span>
          </div>
        </div>
        <button
          type="button"
          className="theme-toggle"
          onClick={() =>
            updatePreferences({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })
          }
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {resolvedTheme === 'dark' ? <Sun className="icon" /> : <Moon className="icon" />}
          <span>{resolvedTheme === 'dark' ? 'Light appearance' : 'Dark appearance'}</span>
        </button>
      </div>
    </aside>
  )
}
