import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  CheckCircle2,
  Eye,
  FileDown,
  FileUp,
  Gauge,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  PlugZap,
  RefreshCw,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
  TriangleAlert,
  Wrench,
  XCircle,
} from 'lucide-react'
import { useAria2 } from '../context/Aria2Context'
import { useSettings } from '../context/SettingsContext'
import { useToast } from '../context/ToastContext'
import {
  Badge,
  Button,
  Field,
  Input,
  SegmentedControl,
  Select,
  Textarea,
  Toggle,
} from '../components/ui/primitives'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { deriveWebSocketUrl, rpcHostLabel } from '../lib/aria2'
import {
  DEFAULT_DOWNLOAD_DEFAULTS,
  clearStoredSecrets,
  exportableSettings,
} from '../lib/settings'
import { downloadTextFile } from '../lib/browserFiles'
import {
  formatSpeed,
  optionFirst,
  toNumber,
} from '../lib/format'
import type { ConnectionSettings } from '../types/settings'
import { cn } from '../lib/cn'

type SettingsTab = 'connection' | 'appearance' | 'downloads' | 'bandwidth' | 'advanced'

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof PlugZap }> = [
  { id: 'connection', label: 'Connection', icon: PlugZap },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'downloads', label: 'Download defaults', icon: ArrowDownToLine },
  { id: 'bandwidth', label: 'Bandwidth', icon: Gauge },
  { id: 'advanced', label: 'Advanced', icon: Wrench },
]

interface ConfirmState {
  title: string
  description: string
  confirmLabel: string
  tone?: 'danger' | 'primary'
  onConfirm: () => void
}

export function SettingsPage() {
  const {
    settings,
    updateConnection,
    updateDefaults,
    updatePreferences,
    importSettings,
    resetAllSettings,
  } = useSettings()
  const {
    connection,
    wsConnected,
    globalOptions,
    globalStat,
    setGlobalOptions,
    testConnection,
    saveSession,
    pauseAll,
    resumeAll,
  } = useAria2()
  const { toast } = useToast()
  const [tab, setTab] = useState<SettingsTab>('connection')
  const [connectionDraft, setConnectionDraft] = useState<ConnectionSettings>(
    settings.connection,
  )
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<
    { ok: true; message: string; detail: string } | { ok: false; message: string }
  >()
  const [bandwidthDraft, setBandwidthDraft] = useState({
    down: '',
    up: '',
    concurrent: '',
  })
  const [confirm, setConfirm] = useState<ConfirmState>()
  const notifiedDirRef = useRef(settings.defaults.dir)

  useEffect(() => {
    setConnectionDraft(settings.connection)
  }, [settings.connection])

  useEffect(() => {
    setBandwidthDraft({
      down: globalOptions['max-overall-download-limit']
        ? String(toNumber(optionFirst(globalOptions['max-overall-download-limit'])) / 1024 / 1024)
        : '',
      up: globalOptions['max-overall-upload-limit']
        ? String(toNumber(optionFirst(globalOptions['max-overall-upload-limit'])) / 1024 / 1024)
        : '',
      concurrent: optionFirst(globalOptions['max-concurrent-downloads']),
    })
  }, [globalOptions])

  const derivedWs = useMemo(() => {
    try {
      return deriveWebSocketUrl(connectionDraft.rpcUrl)
    } catch {
      return ''
    }
  }, [connectionDraft.rpcUrl])

  const patchConnectionDraft = (patch: Partial<ConnectionSettings>) => {
    setConnectionDraft((current) => ({ ...current, ...patch }))
    setTestResult(undefined)
  }

  const runTest = async () => {
    setTesting(true)
    setTestResult(undefined)
    try {
      const result = await testConnection(connectionDraft)
      setTestResult({
        ok: true,
        message: `Connected to aria2 ${result.version.version}`,
        detail: `${result.latencyMs} ms round trip · ${result.version.enabledFeatures.length} enabled features`,
      })
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setTesting(false)
    }
  }

  const saveConnectionSettings = () => {
    updateConnection({
      ...connectionDraft,
      rpcUrl: connectionDraft.rpcUrl.trim(),
      wsUrl: connectionDraft.wsUrl.trim(),
      httpUser: connectionDraft.httpUser.trim(),
    })
    toast({
      title: 'Connection settings saved',
      description: 'AriaFlow is reconnecting with the new configuration.',
      tone: 'success',
    })
  }

  const notifyDirectoryChange = () => {
    const value = settings.defaults.dir.trim()
    if (value === notifiedDirRef.current) return
    notifiedDirRef.current = value
    toast({
      title: 'Download location updated',
      description: value
        ? `New downloads will be saved in ${value}`
        : "New downloads will use aria2's default directory",
      tone: 'success',
    })
  }

  const applyBandwidth = () => {
    void setGlobalOptions({
      'max-overall-download-limit': String(
        Math.round((Number(bandwidthDraft.down) || 0) * 1024 * 1024),
      ),
      'max-overall-upload-limit': String(
        Math.round((Number(bandwidthDraft.up) || 0) * 1024 * 1024),
      ),
      'max-concurrent-downloads': String(
        Math.max(1, Math.min(64, Number(bandwidthDraft.concurrent) || 5)),
      ),
    })
  }

  const exportSettings = () => {
    downloadTextFile(
      'ariaflow-settings.json',
      JSON.stringify(exportableSettings(settings), null, 2),
      'application/json',
    )
    toast({ title: 'Settings exported', description: 'Secrets are never included.', tone: 'success' })
  }

  const importSettingsFile = async (file: File) => {
    try {
      importSettings(JSON.parse(await file.text()))
      toast({ title: 'Settings imported', description: 'Connection secrets were left untouched.', tone: 'success' })
    } catch (error) {
      toast({
        title: 'Could not import settings',
        description: error instanceof Error ? error.message : String(error),
        tone: 'error',
      })
    }
  }

  const clearSecrets = () => {
    clearStoredSecrets()
    updateConnection({ secret: '', httpPassword: '' })
    setConnectionDraft((current) => ({ ...current, secret: '', httpPassword: '' }))
    toast({ title: 'Stored secrets cleared', tone: 'success' })
  }

  return (
    <div className="settings-page page">
      <section className="page-intro">
        <div>
          <h2>Configure AriaFlow</h2>
          <p>Connection, appearance, download defaults, and runtime controls.</p>
        </div>
        <Badge tone={connection.status === 'connected' ? 'success' : 'danger'} dot>
          {connection.status === 'connected' ? `aria2 ${connection.version?.version ?? ''}` : 'aria2 offline'}
        </Badge>
      </section>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {TABS.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                className={cn('settings-nav__item', tab === item.id && 'is-active')}
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={() => setTab(item.id)}
              >
                <Icon className="icon" aria-hidden="true" />
                {item.label}
              </button>
            )
          })}
        </nav>

        <div className="settings-content">
          {tab === 'connection' && (
            <div className="settings-stack">
              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>aria2 RPC connection</h3>
                    <p>Point AriaFlow at your running aria2 JSON-RPC endpoint.</p>
                  </div>
                  <Badge tone={connection.status === 'connected' ? 'success' : connection.status === 'connecting' ? 'warning' : 'danger'} dot pulse={connection.status === 'connecting'}>
                    {connection.status === 'connected' ? 'Connected' : connection.status === 'connecting' ? 'Connecting' : 'Offline'}
                  </Badge>
                </header>
                <div className="settings-form-grid">
                  <Field label="RPC URL" htmlFor="setting-rpc-url" hint="Usually http://127.0.0.1:6800/jsonrpc. Include the path.">
                    <Input
                      id="setting-rpc-url"
                      placeholder="http://127.0.0.1:6800/jsonrpc"
                      value={connectionDraft.rpcUrl}
                      onChange={(event) => patchConnectionDraft({ rpcUrl: event.target.value })}
                      spellCheck={false}
                    />
                  </Field>
                  <Field label="Secret token" htmlFor="setting-secret" hint="The aria2 --rpc-secret value. Never displayed in logs or exported settings." optional>
                    <Input
                      id="setting-secret"
                      type="password"
                      autoComplete="new-password"
                      placeholder="No token configured"
                      value={connectionDraft.secret}
                      onChange={(event) => patchConnectionDraft({ secret: event.target.value })}
                    />
                  </Field>
                  {connectionDraft.useWebSocket && (
                    <Field
                      label="WebSocket URL"
                      htmlFor="setting-ws-url"
                      hint={`Leave empty to derive it: ${derivedWs || 'enter a valid RPC URL first'}`}
                      optional
                    >
                      <div className="input-with-action">
                        <Input
                          id="setting-ws-url"
                          placeholder={derivedWs || 'ws://127.0.0.1:6800/jsonrpc'}
                          value={connectionDraft.wsUrl}
                          onChange={(event) => patchConnectionDraft({ wsUrl: event.target.value })}
                          spellCheck={false}
                        />
                        <Button size="sm" variant="ghost" onClick={() => patchConnectionDraft({ wsUrl: '' })}>
                          Use derived
                        </Button>
                      </div>
                    </Field>
                  )}
                  <Field label="Request timeout (ms)" htmlFor="setting-timeout">
                    <Input
                      id="setting-timeout"
                      type="number"
                      min="2000"
                      max="120000"
                      step="1000"
                      value={connectionDraft.requestTimeoutMs}
                      onChange={(event) => patchConnectionDraft({ requestTimeoutMs: Number(event.target.value) || 15000 })}
                    />
                  </Field>
                </div>

                <div className="settings-divider" />
                <h4 className="settings-subheading">Transport authentication</h4>
                <p className="settings-help">
                  Optional HTTP Basic authentication for an aria2 RPC behind a reverse proxy. This
                  is separate from aria2's secret token.
                </p>
                <div className="settings-form-grid">
                  <Field label="HTTP username" htmlFor="setting-http-user" optional>
                    <Input
                      id="setting-http-user"
                      autoComplete="off"
                      value={connectionDraft.httpUser}
                      onChange={(event) => patchConnectionDraft({ httpUser: event.target.value })}
                    />
                  </Field>
                  <Field label="HTTP password" htmlFor="setting-http-password" optional>
                    <Input
                      id="setting-http-password"
                      type="password"
                      autoComplete="new-password"
                      value={connectionDraft.httpPassword}
                      onChange={(event) => patchConnectionDraft({ httpPassword: event.target.value })}
                    />
                  </Field>
                </div>

                <div className="settings-toggles">
                  <Toggle
                    checked={connectionDraft.useWebSocket}
                    onChange={(checked) => patchConnectionDraft({ useWebSocket: checked })}
                    label="Use WebSocket updates"
                    description="aria2 pushes download events over WebSocket. HTTP polling remains as fallback."
                  />
                  <Toggle
                    checked={connectionDraft.rememberSecret}
                    onChange={(checked) => patchConnectionDraft({ rememberSecret: checked })}
                    label="Remember secrets on this device"
                    description="Off: secrets live in session storage. On: they are saved in this browser's local storage in plain text."
                  />
                </div>

                {testResult && (
                  <div className={cn('test-result', testResult.ok ? 'test-result--success' : 'test-result--error')} role="status">
                    {testResult.ok ? <CheckCircle2 className="icon" aria-hidden="true" /> : <XCircle className="icon" aria-hidden="true" />}
                    <div>
                      <strong>{testResult.message}</strong>
                      {testResult.ok && <span>{testResult.detail}</span>}
                    </div>
                  </div>
                )}

                <div className="settings-actions">
                  <Button variant="secondary" icon={RefreshCw} loading={testing} onClick={() => void runTest()}>
                    Test connection
                  </Button>
                  <Button variant="primary" icon={Save} onClick={saveConnectionSettings}>
                    Save connection
                  </Button>
                </div>
              </section>

              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>CORS and remote access</h3>
                    <p>Browsers must be allowed to call aria2 directly.</p>
                  </div>
                  <ShieldCheck className="settings-card__icon icon" aria-hidden="true" />
                </header>
                <div className="settings-callout">
                  <TriangleAlert className="icon" aria-hidden="true" />
                  <div>
                    <strong>AriaFlow talks to aria2 directly from your browser.</strong>
                    <p>
                      aria2 must allow cross-origin requests, especially when the app and daemon are
                      on different origins. Keep the RPC bound to localhost or a trusted network and
                      use a strong secret token.
                    </p>
                  </div>
                </div>
                <pre className="code-block">{`aria2c --enable-rpc \\
  --rpc-listen-all=false \\
  --rpc-allow-origin-all=true \\
  --rpc-secret=YOUR_SECRET`}</pre>
                <p className="settings-help">
                  If you expose aria2 beyond your device, put it behind a TLS reverse proxy and add
                  HTTP authentication. Never publish the RPC port with an empty secret.
                </p>
                <div className="connection-facts">
                  <span><KeyRound className="icon" aria-hidden="true" /> Endpoint <code>{rpcHostLabel(settings.connection.rpcUrl)}</code></span>
                  <span><PlugZap className="icon" aria-hidden="true" /> WebSocket {wsConnected ? 'live' : 'not connected'}</span>
                </div>
              </section>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="settings-stack">
              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>Appearance</h3>
                    <p>Preferences are saved automatically in this browser.</p>
                  </div>
                  <Palette className="settings-card__icon icon" aria-hidden="true" />
                </header>
                <Field label="Theme">
                  <SegmentedControl
                    label="Theme"
                    value={settings.preferences.theme}
                    onChange={(theme) => updatePreferences({ theme })}
                    options={[
                      { value: 'dark', label: 'Dark', icon: Moon },
                      { value: 'light', label: 'Light', icon: Sun },
                      { value: 'system', label: 'System', icon: Monitor },
                    ]}
                  />
                </Field>
                <div className="settings-toggles">
                  <Toggle
                    checked={settings.preferences.compactRows}
                    onChange={(compactRows) => updatePreferences({ compactRows })}
                    label="Compact download rows"
                    description="Fit more transfers on screen with tighter spacing."
                  />
                  <Toggle
                    checked={settings.preferences.reduceMotion}
                    onChange={(reduceMotion) => updatePreferences({ reduceMotion })}
                    label="Reduce motion"
                    description="Disable decorative animations and progress stripes."
                  />
                  <Toggle
                    checked={settings.preferences.showSpeedGraph}
                    onChange={(showSpeedGraph) => updatePreferences({ showSpeedGraph })}
                    label="Show bandwidth graph"
                    description="Display the live speed chart on the Overview page."
                  />
                  <Toggle
                    checked={settings.preferences.confirmRemovals}
                    onChange={(confirmRemovals) => updatePreferences({ confirmRemovals })}
                    label="Confirm before removing downloads"
                    description="Ask before stopping transfers or clearing results."
                  />
                  <Toggle
                    checked={settings.preferences.autoClipboard}
                    onChange={(autoClipboard) => updatePreferences({ autoClipboard })}
                    label="Detect download links in the clipboard"
                    description="Only reads the clipboard when the browser has already granted permission. Detected links are suggested, never added automatically."
                  />
                </div>
              </section>
              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>History default</h3>
                    <p>Which filter History opens with.</p>
                  </div>
                </header>
                <Field label="Default history filter" htmlFor="setting-history-filter">
                  <Select
                    id="setting-history-filter"
                    value={settings.preferences.defaultHistoryFilter}
                    onChange={(event) =>
                      updatePreferences({
                        defaultHistoryFilter: event.target.value as typeof settings.preferences.defaultHistoryFilter,
                      })
                    }
                  >
                    <option value="all">All results</option>
                    <option value="complete">Completed</option>
                    <option value="error">Failed</option>
                    <option value="removed">Removed</option>
                  </Select>
                </Field>
              </section>
            </div>
          )}

          {tab === 'downloads' && (
            <div className="settings-stack">
              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>Download defaults</h3>
                    <p>Applied to new downloads. Empty fields defer to aria2's own configuration.</p>
                  </div>
                  <ArrowDownToLine className="settings-card__icon icon" aria-hidden="true" />
                </header>
                <div className="settings-form-grid">
                  <Field label="Download directory" htmlFor="default-dir" hint="A path on the aria2 host." optional>
                    <Input
                      id="default-dir"
                      placeholder="/downloads"
                      value={settings.defaults.dir}
                      onChange={(event) => updateDefaults({ dir: event.target.value })}
                      onBlur={notifyDirectoryChange}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur()
                      }}
                    />
                  </Field>
                  <Field label="Split" htmlFor="default-split" hint="0 uses aria2's default." optional>
                    <Input id="default-split" type="number" min="0" value={settings.defaults.split || ''} placeholder="aria2 default" onChange={(event) => updateDefaults({ split: Number(event.target.value) || 0 })} />
                  </Field>
                  <Field label="Max connections per server" htmlFor="default-connections" hint="0 uses aria2's default." optional>
                    <Input id="default-connections" type="number" min="0" value={settings.defaults.maxConnections || ''} placeholder="aria2 default" onChange={(event) => updateDefaults({ maxConnections: Number(event.target.value) || 0 })} />
                  </Field>
                  <Field label="Download limit" htmlFor="default-down-limit" hint="For example 5M or 500K." optional>
                    <Input id="default-down-limit" placeholder="Unlimited" value={settings.defaults.maxDownloadLimit} onChange={(event) => updateDefaults({ maxDownloadLimit: event.target.value })} />
                  </Field>
                  <Field label="Upload limit" htmlFor="default-up-limit" hint="For example 1M." optional>
                    <Input id="default-up-limit" placeholder="Unlimited" value={settings.defaults.maxUploadLimit} onChange={(event) => updateDefaults({ maxUploadLimit: event.target.value })} />
                  </Field>
                  <Field label="Checksum" htmlFor="default-checksum" hint="sha-256=… or md5=…" optional>
                    <Input id="default-checksum" placeholder="sha-256=…" value={settings.defaults.checksum} onChange={(event) => updateDefaults({ checksum: event.target.value })} />
                  </Field>
                </div>
              </section>

              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>Retries & timeouts</h3>
                    <p>Defaults for unreliable networks and slow origins.</p>
                  </div>
                </header>
                <div className="settings-form-grid settings-form-grid--4">
                  <Field label="Max tries" htmlFor="default-tries" optional>
                    <Input id="default-tries" type="number" min="0" value={settings.defaults.maxTries || ''} placeholder="aria2 default" onChange={(event) => updateDefaults({ maxTries: Number(event.target.value) || 0 })} />
                  </Field>
                  <Field label="Retry wait (s)" htmlFor="default-retry" optional>
                    <Input id="default-retry" type="number" min="0" value={settings.defaults.retryWait || ''} placeholder="aria2 default" onChange={(event) => updateDefaults({ retryWait: Number(event.target.value) || 0 })} />
                  </Field>
                  <Field label="Timeout (s)" htmlFor="default-timeout" optional>
                    <Input id="default-timeout" type="number" min="0" value={settings.defaults.timeout || ''} placeholder="aria2 default" onChange={(event) => updateDefaults({ timeout: Number(event.target.value) || 0 })} />
                  </Field>
                  <Field label="Connect timeout (s)" htmlFor="default-connect-timeout" optional>
                    <Input id="default-connect-timeout" type="number" min="0" value={settings.defaults.connectTimeout || ''} placeholder="aria2 default" onChange={(event) => updateDefaults({ connectTimeout: Number(event.target.value) || 0 })} />
                  </Field>
                </div>
              </section>

              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>HTTP identity</h3>
                    <p>Headers, cookies, and origin authentication for new downloads.</p>
                  </div>
                  <KeyRound className="settings-card__icon icon" aria-hidden="true" />
                </header>
                <div className="settings-form-grid">
                  <Field label="Request headers" htmlFor="default-headers" hint="One per line: Name: value" optional>
                    <Textarea id="default-headers" rows={3} placeholder="Accept-Language: en-US" value={settings.defaults.headers} onChange={(event) => updateDefaults({ headers: event.target.value })} />
                  </Field>
                  <Field label="Cookie" htmlFor="default-cookie" hint="Sent as a Cookie header." optional>
                    <Textarea id="default-cookie" rows={3} placeholder="session=abc123" value={settings.defaults.cookie} onChange={(event) => updateDefaults({ cookie: event.target.value })} />
                  </Field>
                  <Field label="User agent" htmlFor="default-ua" optional>
                    <Input id="default-ua" placeholder="aria2 default" value={settings.defaults.userAgent} onChange={(event) => updateDefaults({ userAgent: event.target.value })} />
                  </Field>
                  <Field label="Referer" htmlFor="default-referer" optional>
                    <Input id="default-referer" placeholder="https://example.com" value={settings.defaults.referer} onChange={(event) => updateDefaults({ referer: event.target.value })} />
                  </Field>
                  <Field label="HTTP username" htmlFor="default-http-user" optional>
                    <Input id="default-http-user" autoComplete="off" value={settings.defaults.httpUser} onChange={(event) => updateDefaults({ httpUser: event.target.value })} />
                  </Field>
                  <Field label="HTTP password" htmlFor="default-http-password" optional>
                    <Input id="default-http-password" type="password" autoComplete="new-password" value={settings.defaults.httpPassword} onChange={(event) => updateDefaults({ httpPassword: event.target.value })} />
                  </Field>
                </div>
                <p className="settings-help">
                  Headers, cookies, and credentials are stored in this browser's local settings so
                  they can be reused. Use a dedicated browser profile and never share exported URLs
                  carelessly.
                </p>
              </section>

              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>BitTorrent defaults</h3>
                    <p>Seeding and peer limits for torrent downloads.</p>
                  </div>
                </header>
                <div className="settings-form-grid settings-form-grid--3">
                  <Field label="Seed ratio" htmlFor="default-seed-ratio" optional>
                    <Input id="default-seed-ratio" type="number" min="0" step="0.1" placeholder="aria2 default" value={settings.defaults.seedRatio} onChange={(event) => updateDefaults({ seedRatio: event.target.value })} />
                  </Field>
                  <Field label="Seed time (minutes)" htmlFor="default-seed-time" optional>
                    <Input id="default-seed-time" type="number" min="0" placeholder="aria2 default" value={settings.defaults.seedTime} onChange={(event) => updateDefaults({ seedTime: event.target.value })} />
                  </Field>
                  <Field label="Max peers" htmlFor="default-bt-peers" optional>
                    <Input id="default-bt-peers" type="number" min="0" placeholder="aria2 default" value={settings.defaults.btMaxPeers || ''} onChange={(event) => updateDefaults({ btMaxPeers: Number(event.target.value) || 0 })} />
                  </Field>
                </div>
                <div className="settings-actions">
                  <Button variant="ghost" icon={RefreshCw} onClick={() => updateDefaults(DEFAULT_DOWNLOAD_DEFAULTS)}>
                    Reset download defaults
                  </Button>
                </div>
              </section>
            </div>
          )}

          {tab === 'bandwidth' && (
            <div className="settings-stack">
              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>Global bandwidth</h3>
                    <p>Runtime limits applied through aria2.changeGlobalOption.</p>
                  </div>
                  <Gauge className="settings-card__icon icon" aria-hidden="true" />
                </header>
                <div className="bandwidth-live">
                  <div>
                    <span>Current download</span>
                    <strong>{formatSpeed(toNumber(globalStat.downloadSpeed))}</strong>
                  </div>
                  <div>
                    <span>Current upload</span>
                    <strong>{formatSpeed(toNumber(globalStat.uploadSpeed))}</strong>
                  </div>
                  <div>
                    <span>Active / waiting</span>
                    <strong>{globalStat.numActive} / {globalStat.numWaiting}</strong>
                  </div>
                </div>
                <div className="settings-form-grid settings-form-grid--3">
                  <Field label="Max overall download (MB/s)" htmlFor="global-down" hint="0 means unlimited.">
                    <Input id="global-down" type="number" min="0" step="0.1" placeholder="Unlimited" value={bandwidthDraft.down} onChange={(event) => setBandwidthDraft((current) => ({ ...current, down: event.target.value }))} />
                  </Field>
                  <Field label="Max overall upload (MB/s)" htmlFor="global-up" hint="0 means unlimited.">
                    <Input id="global-up" type="number" min="0" step="0.1" placeholder="Unlimited" value={bandwidthDraft.up} onChange={(event) => setBandwidthDraft((current) => ({ ...current, up: event.target.value }))} />
                  </Field>
                  <Field label="Simultaneous downloads" htmlFor="global-concurrent" hint="1–64.">
                    <Input id="global-concurrent" type="number" min="1" max="64" value={bandwidthDraft.concurrent} onChange={(event) => setBandwidthDraft((current) => ({ ...current, concurrent: event.target.value }))} />
                  </Field>
                </div>
                <div className="settings-actions">
                  <Button variant="secondary" onClick={() => void pauseAll()} icon={ArrowDownToLine}>
                    Pause all
                  </Button>
                  <Button variant="secondary" onClick={() => void resumeAll()}>
                    Resume all
                  </Button>
                  <Button variant="primary" icon={Save} onClick={applyBandwidth} disabled={connection.status !== 'connected'}>
                    Apply bandwidth
                  </Button>
                </div>
                <p className="settings-help">
                  aria2 keeps these values for the running daemon. To persist them after a restart,
                  put them in your aria2 configuration file or save the aria2 session.
                </p>
              </section>
            </div>
          )}

          {tab === 'advanced' && (
            <div className="settings-stack">
              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>aria2 runtime</h3>
                    <p>Capabilities reported by the connected daemon.</p>
                  </div>
                  <Badge tone={connection.status === 'connected' ? 'success' : 'danger'} dot>
                    {connection.status === 'connected' ? 'Online' : 'Offline'}
                  </Badge>
                </header>
                <dl className="settings-facts">
                  <div><dt>Version</dt><dd>{connection.version?.version ?? 'Not connected'}</dd></div>
                  <div><dt>RPC latency</dt><dd>{connection.latencyMs ? `${connection.latencyMs} ms` : '–'}</dd></div>
                  <div><dt>WebSocket</dt><dd>{wsConnected ? 'Connected' : 'Not connected'}</dd></div>
                  <div><dt>Endpoint</dt><dd>{rpcHostLabel(settings.connection.rpcUrl)}</dd></div>
                </dl>
                <div className="feature-list">
                  {(connection.version?.enabledFeatures ?? []).map((feature) => (
                    <Badge key={feature} tone="neutral">{feature}</Badge>
                  ))}
                  {!connection.version && <span className="settings-help">Connect to aria2 to read enabled features.</span>}
                </div>
                <div className="settings-actions">
                  <Button variant="secondary" icon={Save} onClick={() => void saveSession()}>
                    Save aria2 session
                  </Button>
                  <Button variant="secondary" icon={RefreshCw} onClick={() => window.location.reload()}>
                    Reload app
                  </Button>
                </div>
              </section>

              <section className="settings-card">
                <header className="settings-card__header">
                  <div>
                    <h3>AriaFlow app data</h3>
                    <p>Import or export UI preferences and defaults. Secrets are excluded.</p>
                  </div>
                </header>
                <div className="settings-actions settings-actions--wrap">
                  <Button variant="secondary" icon={FileDown} onClick={exportSettings}>
                    Export settings
                  </Button>
                  <label className="button button--secondary button--md">
                    <FileUp className="icon" aria-hidden="true" />
                    Import settings
                    <input
                      type="file"
                      accept=".json,application/json"
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void importSettingsFile(file)
                        event.target.value = ''
                      }}
                    />
                  </label>
                  <Button
                    variant="secondary"
                    icon={Trash2}
                    onClick={() =>
                      setConfirm({
                        title: 'Clear saved connection secrets?',
                        description: 'The RPC secret and HTTP password are removed from browser storage. Other settings remain.',
                        confirmLabel: 'Clear secrets',
                        onConfirm: clearSecrets,
                      })
                    }
                  >
                    Clear stored secrets
                  </Button>
                  <Button
                    variant="danger"
                    icon={Trash2}
                    onClick={() =>
                      setConfirm({
                        title: 'Reset all AriaFlow settings?',
                        description: 'Connection, appearance, and download defaults return to their initial values. Secrets are cleared. aria2 downloads are not affected.',
                        confirmLabel: 'Reset everything',
                        tone: 'danger',
                        onConfirm: () => {
                          resetAllSettings()
                          toast({ title: 'AriaFlow settings reset', tone: 'success' })
                        },
                      })
                    }
                  >
                    Reset all settings
                  </Button>
                </div>
                <p className="settings-help">
                  Connection secrets are kept in session storage by default. If you enable
                  “Remember secrets”, they are stored in local storage in plain text, so only do
                  that on a trusted device.
                </p>
              </section>

              <section className="settings-card settings-card--quiet">
                <header className="settings-card__header">
                  <div>
                    <h3>Privacy & security</h3>
                    <p>How AriaFlow handles data.</p>
                  </div>
                  <ShieldCheck className="settings-card__icon icon" aria-hidden="true" />
                </header>
                <ul className="security-list">
                  <li><Eye className="icon" aria-hidden="true" /> No download metadata or RPC secrets are sent to a third-party analytics service.</li>
                  <li><ShieldCheck className="icon" aria-hidden="true" /> RPC credentials never appear in exported download lists or app settings.</li>
                  <li><TriangleAlert className="icon" aria-hidden="true" /> This browser is the trust boundary: anyone with access to it can use the saved connection.</li>
                </ul>
              </section>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        description={confirm?.description ?? ''}
        confirmLabel={confirm?.confirmLabel}
        tone={confirm?.tone}
        onClose={() => setConfirm(undefined)}
        onConfirm={() => {
          const action = confirm?.onConfirm
          setConfirm(undefined)
          action?.()
        }}
      />
    </div>
  )
}
