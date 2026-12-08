import { NavLink } from 'react-router-dom'
import { ArrowDownToLine, Clock3, LayoutDashboard, ListOrdered, Settings } from 'lucide-react'
import { useAria2 } from '../../context/Aria2Context'

const ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/downloads', label: 'Downloads', icon: ArrowDownToLine },
  { to: '/queue', label: 'Queue', icon: ListOrdered },
  { to: '/history', label: 'History', icon: Clock3 },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const

export function MobileNav() {
  const { active, waiting } = useAria2()
  const counts: Record<string, number> = {
    '/downloads': active.length,
    '/queue': waiting.length,
  }
  return (
    <nav className="mobile-nav" aria-label="Primary navigation">
      {ITEMS.map((item) => {
        const Icon = item.icon
        const count = counts[item.to]
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={'end' in item ? item.end : false}
            className={({ isActive }) => `mobile-nav__item${isActive ? ' is-active' : ''}`}
          >
            <span className="mobile-nav__icon-wrap">
              <Icon className="icon" aria-hidden="true" />
              {count > 0 && <span className="mobile-nav__badge">{count > 9 ? '9+' : count}</span>}
            </span>
            <span>{item.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}
