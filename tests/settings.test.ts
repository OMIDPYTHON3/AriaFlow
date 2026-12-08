import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  exportableSettings,
  loadSettings,
  mergeImportedSettings,
  resetSettings,
  saveSettings,
} from '../src/lib/settings'

describe('settings persistence', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  it('keeps the RPC secret out of the main settings record', () => {
    saveSettings({
      ...DEFAULT_SETTINGS,
      connection: { ...DEFAULT_SETTINGS.connection, secret: 'super-secret', httpPassword: 'basic-pass' },
    })
    const rawLocal = window.localStorage.getItem('ariaflow.settings.v1') ?? ''
    expect(rawLocal).not.toContain('super-secret')
    expect(rawLocal).not.toContain('basic-pass')
    expect(window.sessionStorage.getItem('ariaflow.connection.secret.session')).toBe('super-secret')
    const loaded = loadSettings()
    expect(loaded.connection.secret).toBe('super-secret')
    expect(loaded.connection.httpPassword).toBe('basic-pass')
  })

  it('stores secrets locally only when explicitly remembered', () => {
    saveSettings({
      ...DEFAULT_SETTINGS,
      connection: {
        ...DEFAULT_SETTINGS.connection,
        secret: 'remembered',
        httpPassword: 'remembered-pass',
        rememberSecret: true,
      },
    })
    expect(window.localStorage.getItem('ariaflow.connection.secret.persistent')).toBe('remembered')
    expect(window.sessionStorage.getItem('ariaflow.connection.secret.session')).toBeNull()
    expect(loadSettings().connection.secret).toBe('remembered')
  })

  it('never exports secrets', () => {
    const exported = exportableSettings({
      ...DEFAULT_SETTINGS,
      connection: {
        ...DEFAULT_SETTINGS.connection,
        secret: 'do-not-export',
        httpPassword: 'do-not-export-either',
      },
    })
    const json = JSON.stringify(exported)
    expect(json).not.toContain('do-not-export')
    expect(json).not.toContain('do-not-export-either')
  })

  it('preserves current secrets when importing settings', () => {
    const merged = mergeImportedSettings(
      {
        ...DEFAULT_SETTINGS,
        connection: { ...DEFAULT_SETTINGS.connection, secret: 'current-secret' },
      },
      {
        connection: { rpcUrl: 'http://192.168.1.4:6800/jsonrpc', secret: 'imported-secret' },
        preferences: { theme: 'light' },
      },
    )
    expect(merged.connection.secret).toBe('current-secret')
    expect(merged.connection.rpcUrl).toBe('http://192.168.1.4:6800/jsonrpc')
    expect(merged.preferences.theme).toBe('light')
  })

  it('rejects malformed imported settings', () => {
    expect(() => mergeImportedSettings(DEFAULT_SETTINGS, 'not settings')).toThrow()
  })

  it('resets stored settings and secrets', () => {
    saveSettings({
      ...DEFAULT_SETTINGS,
      connection: { ...DEFAULT_SETTINGS.connection, secret: 'to-clear', rememberSecret: true },
    })
    const reset = resetSettings()
    expect(reset.connection.secret).toBe('')
    expect(window.localStorage.getItem('ariaflow.settings.v1')).toBeNull()
    expect(window.localStorage.getItem('ariaflow.connection.secret.persistent')).toBeNull()
  })
})
