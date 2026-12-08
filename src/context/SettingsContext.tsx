import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  AppSettings,
  ConnectionSettings,
  DownloadDefaults,
  Preferences,
} from '../types/settings'
import {
  DEFAULT_SETTINGS,
  loadSettings,
  mergeImportedSettings,
  resetSettings,
  saveSettings,
} from '../lib/settings'

interface SettingsContextValue {
  settings: AppSettings
  resolvedTheme: 'dark' | 'light'
  updateConnection: (patch: Partial<ConnectionSettings>) => void
  updateDefaults: (patch: Partial<DownloadDefaults>) => void
  updatePreferences: (patch: Partial<Preferences>) => void
  importSettings: (value: unknown) => void
  resetAllSettings: () => void
}

const SettingsContext = createContext<SettingsContextValue | null>(null)


export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark',
  )

  const resolvedTheme = settings.preferences.theme === 'system'
    ? systemTheme
    : settings.preferences.theme

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const listener = (event: MediaQueryListEvent) => setSystemTheme(event.matches ? 'light' : 'dark')
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.style.colorScheme = resolvedTheme
    const meta = document.querySelector('meta[name="theme-color"]')
    meta?.setAttribute('content', resolvedTheme === 'dark' ? '#0b0d11' : '#f4f6fa')
  }, [resolvedTheme])

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(settings.preferences.reduceMotion)
  }, [settings.preferences.reduceMotion])

  const updateConnection = useCallback((patch: Partial<ConnectionSettings>) => {
    setSettings((current) => ({
      ...current,
      connection: { ...current.connection, ...patch },
    }))
  }, [])

  const updateDefaults = useCallback((patch: Partial<DownloadDefaults>) => {
    setSettings((current) => ({
      ...current,
      defaults: { ...current.defaults, ...patch },
    }))
  }, [])

  const updatePreferences = useCallback((patch: Partial<Preferences>) => {
    setSettings((current) => ({
      ...current,
      preferences: { ...current.preferences, ...patch },
    }))
  }, [])

  const importSettings = useCallback((value: unknown) => {
    setSettings((current) => mergeImportedSettings(current, value))
  }, [])

  const resetAllSettings = useCallback(() => {
    setSettings(resetSettings())
  }, [])

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      resolvedTheme,
      updateConnection,
      updateDefaults,
      updatePreferences,
      importSettings,
      resetAllSettings,
    }),
    [
      settings,
      resolvedTheme,
      updateConnection,
      updateDefaults,
      updatePreferences,
      importSettings,
      resetAllSettings,
    ],
  )

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings must be used inside SettingsProvider')
  return context
}

export { DEFAULT_SETTINGS }
