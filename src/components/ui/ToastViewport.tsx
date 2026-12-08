import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { cn } from '../../lib/cn'

const ICONS = {
  default: Info,
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
} as const

export function ToastViewport() {
  const { toasts, dismissToast } = useToast()
  return (
    <div className="toast-viewport" aria-live="polite" aria-label="Notifications">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.tone]
        return (
          <div key={toast.id} className={cn('toast', `toast--${toast.tone}`)} role="status">
            <Icon className="toast__icon icon" aria-hidden="true" />
            <div className="toast__content">
              <p className="toast__title">{toast.title}</p>
              {toast.description && <p className="toast__description">{toast.description}</p>}
              {toast.action && (
                <button
                  type="button"
                  className="toast__action"
                  onClick={() => {
                    toast.action?.onClick()
                    dismissToast(toast.id)
                  }}
                >
                  {toast.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              className="toast__close"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(toast.id)}
            >
              <X className="icon" aria-hidden="true" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
