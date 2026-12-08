import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { validateDownloadUri } from '../lib/format'
import { useSettings } from './SettingsContext'

interface UiContextValue {
  addDialogOpen: boolean
  addDialogPrefill?: string
  openAddDialog: (prefillUrl?: string) => void
  closeAddDialog: () => void
  detectedClipboardUrl: string | null
  dismissDetectedClipboardUrl: () => void
  readClipboard: (options?: { silent?: boolean }) => Promise<string | null>
}

const UiContext = createContext<UiContextValue | null>(null)

function extractDownloadUrl(text: string): string | null {
  const candidates = text
    .split(/\s+/)
    .map((part) => part.replace(/^[<("']+|[>)"',.;]+$/g, ''))
    .filter(Boolean)
  for (const candidate of candidates) {
    if (validateDownloadUri(candidate).valid) return candidate
  }
  return null
}

async function clipboardPermissionGranted(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.permissions) return false
  try {
    const permission = await navigator.permissions.query({
      name: 'clipboard-read' as PermissionName,
    })
    return permission.state === 'granted'
  } catch {
    return false
  }
}

export function UiProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings()
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [addDialogPrefill, setAddDialogPrefill] = useState<string | undefined>()
  const [detectedClipboardUrl, setDetectedClipboardUrl] = useState<string | null>(null)

  const readClipboard = useCallback(
    async (options?: { silent?: boolean }): Promise<string | null> => {
      if (!navigator.clipboard?.readText || !window.isSecureContext) return null
      if (options?.silent && !(await clipboardPermissionGranted())) return null
      try {
        const text = await navigator.clipboard.readText()
        const url = extractDownloadUrl(text)
        if (url) setDetectedClipboardUrl(url)
        return url
      } catch {
        return null
      }
    },
    [],
  )

  useEffect(() => {
    if (!settings.preferences.autoClipboard) {
      setDetectedClipboardUrl(null)
      return
    }
    let disposed = false
    const check = () => {
      if (disposed || !document.hasFocus()) return
      void readClipboard({ silent: true }).then((url) => {
        if (disposed || !url) return
        setDetectedClipboardUrl(url)
      })
    }
    const focusTimer = window.setTimeout(check, 600)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      disposed = true
      window.clearTimeout(focusTimer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [readClipboard, settings.preferences.autoClipboard])

  const openAddDialog = useCallback((prefillUrl?: string) => {
    setAddDialogPrefill(prefillUrl)
    setAddDialogOpen(true)
  }, [])

  const closeAddDialog = useCallback(() => {
    setAddDialogOpen(false)
    setAddDialogPrefill(undefined)
  }, [])

  const dismissDetectedClipboardUrl = useCallback(() => setDetectedClipboardUrl(null), [])

  const value = useMemo<UiContextValue>(
    () => ({
      addDialogOpen,
      addDialogPrefill,
      openAddDialog,
      closeAddDialog,
      detectedClipboardUrl,
      dismissDetectedClipboardUrl,
      readClipboard,
    }),
    [
      addDialogOpen,
      addDialogPrefill,
      openAddDialog,
      closeAddDialog,
      detectedClipboardUrl,
      dismissDetectedClipboardUrl,
      readClipboard,
    ],
  )

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>
}

export function useUi(): UiContextValue {
  const context = useContext(UiContext)
  if (!context) throw new Error('useUi must be used inside UiProvider')
  return context
}
