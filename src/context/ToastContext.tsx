import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { ToastMessage } from '../types/settings'

interface ToastInput {
  title: string
  description?: string
  tone?: ToastMessage['tone']
  action?: ToastMessage['action']
  durationMs?: number
}

interface ToastContextValue {
  toasts: ToastMessage[]
  toast: (input: ToastInput) => string
  dismissToast: (id: string) => void
  clearToasts: () => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `toast-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const dismissToast = useCallback((id: string) => {
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const toast = useCallback(
    (input: ToastInput) => {
      const id = makeId()
      const message: ToastMessage = {
        id,
        title: input.title,
        description: input.description,
        tone: input.tone ?? 'default',
        action: input.action,
      }
      setToasts((current) => [...current.slice(-3), message])
      const timer = setTimeout(() => dismissToast(id), input.durationMs ?? 5200)
      timers.current.set(id, timer)
      return id
    },
    [dismissToast],
  )

  const clearToasts = useCallback(() => {
    for (const timer of timers.current.values()) clearTimeout(timer)
    timers.current.clear()
    setToasts([])
  }, [])

  const value = useMemo(
    () => ({ toasts, toast, dismissToast, clearToasts }),
    [toasts, toast, dismissToast, clearToasts],
  )

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}
