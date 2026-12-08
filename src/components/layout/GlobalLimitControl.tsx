import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Gauge, Infinity as InfinityIcon } from 'lucide-react'
import { useAria2 } from '../../context/Aria2Context'
import { formatBytes, formatLimitForInput, optionFirst, toNumber } from '../../lib/format'
import { cn } from '../../lib/cn'

const PRESETS_MB = [1, 5, 10, 25, 50]

export function GlobalLimitControl() {
  const { globalOptions, setGlobalOptions, connection } = useAria2()
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const limit = toNumber(optionFirst(globalOptions['max-overall-download-limit']))
  const disabled = connection.status !== 'connected'

  useEffect(() => {
    if (!open) return
    setCustom(formatLimitForInput(limit))
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [limit, open])

  const apply = (mb: number | null) => {
    const bytes = mb === null || mb <= 0 ? 0 : Math.round(mb * 1024 * 1024)
    void setGlobalOptions({ 'max-overall-download-limit': String(bytes) })
    setOpen(false)
  }

  return (
    <div className="limit-control" ref={containerRef}>
      <button
        type="button"
        className={cn('limit-control__trigger', open && 'is-open')}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Global download speed limit"
        disabled={disabled}
      >
        <Gauge className="icon" aria-hidden="true" />
        <span className="limit-control__value">{limit > 0 ? formatBytes(limit) + '/s' : 'Unlimited'}</span>
        <ChevronDown className="icon limit-control__chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="limit-popover" role="dialog" aria-label="Global download speed limit">
          <div className="limit-popover__header">
            <div>
              <p className="limit-popover__title">Download limit</p>
              <p className="limit-popover__hint">Applies to all downloads in aria2.</p>
            </div>
            <Gauge className="icon" aria-hidden="true" />
          </div>
          <div className="limit-popover__presets">
            <button
              type="button"
              className={cn('limit-preset', limit === 0 && 'is-active')}
              onClick={() => apply(null)}
            >
              <InfinityIcon className="icon" aria-hidden="true" />
              Unlimited
              {limit === 0 && <Check className="icon limit-preset__check" aria-hidden="true" />}
            </button>
            {PRESETS_MB.map((mb) => {
              const active = limit === mb * 1024 * 1024
              return (
                <button
                  key={mb}
                  type="button"
                  className={cn('limit-preset', active && 'is-active')}
                  onClick={() => apply(mb)}
                >
                  {mb} MB/s
                  {active && <Check className="icon limit-preset__check" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
          <form
            className="limit-popover__custom"
            onSubmit={(event) => {
              event.preventDefault()
              apply(Number(custom) || 0)
            }}
          >
            <label htmlFor="global-limit-custom">Custom limit</label>
            <div className="limit-popover__custom-row">
              <input
                id="global-limit-custom"
                className="input"
                type="number"
                min="0"
                step="0.1"
                placeholder="MB/s"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
              />
              <span className="limit-popover__unit">MB/s</span>
              <button type="submit" className="button button--primary button--sm">
                Apply
              </button>
            </div>
            <p className="field__hint">0 or empty means unlimited.</p>
          </form>
        </div>
      )}
    </div>
  )
}
