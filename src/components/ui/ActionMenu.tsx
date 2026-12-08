import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

export interface MenuItem {
  label: string
  icon?: LucideIcon
  onSelect: () => void
  tone?: 'default' | 'danger'
  disabled?: boolean
  separatorBefore?: boolean
}

interface ActionMenuProps {
  items: MenuItem[]
  label?: string
  align?: 'start' | 'end'
  className?: string
}

export function ActionMenu({ items, label = 'Download actions', align = 'end', className }: ActionMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<CSSProperties>({})

  useEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const menuWidth = 210
    const menuHeight = Math.min(items.length * 38 + 12, 320)
    const spaceBelow = window.innerHeight - rect.bottom
    const top = spaceBelow > menuHeight ? rect.bottom + 6 : Math.max(8, rect.top - menuHeight - 6)
    const left =
      align === 'end'
        ? Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8))
        : Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8))
    setPosition({ top, left, width: menuWidth })

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || trigger.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onViewport = () => setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onViewport)
    window.addEventListener('scroll', onViewport, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onViewport)
      window.removeEventListener('scroll', onViewport, true)
    }
  }, [align, items.length, open])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={cn('icon-button icon-button--ghost icon-button--sm', className)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <MoreHorizontal className="icon" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="action-menu"
            role="menu"
            style={position}
            aria-label={label}
          >
            {items.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.label}>
                  {item.separatorBefore && <div className="action-menu__separator" role="separator" />}
                  <button
                    type="button"
                    role="menuitem"
                    className={cn(
                      'action-menu__item',
                      item.tone === 'danger' && 'action-menu__item--danger',
                    )}
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(false)
                      item.onSelect()
                    }}
                  >
                    {Icon && <Icon className="icon" aria-hidden="true" />}
                    <span>{item.label}</span>
                  </button>
                </div>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}
