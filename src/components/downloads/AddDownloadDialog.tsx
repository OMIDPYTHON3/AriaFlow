import { useEffect, useMemo, useState } from 'react'
import {
  Boxes,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardPaste,
  FileArchive,
  FileUp,
  Link2,
  Plus,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button, Field, Input, SegmentedControl, Textarea } from '../ui/primitives'
import { useUi } from '../../context/UiContext'
import { useAria2 } from '../../context/Aria2Context'
import { useSettings } from '../../context/SettingsContext'
import { useSchedule } from '../../context/ScheduleContext'
import { useToast } from '../../context/ToastContext'
import {
  buildAddOptions,
  type AddOptionOverrides,
} from '../../lib/options'
import { parseTorrent, type ParsedTorrent } from '../../lib/bencode'
import { arrayBufferToBase64, fileToBase64 } from '../../lib/files'
import {
  basename,
  formatBytes,
  splitLines,
  validateDownloadUri,
} from '../../lib/format'
import { errorMessage } from '../../lib/aria2'
import { cn } from '../../lib/cn'
import type { DownloadDefaults } from '../../types/settings'

type AddMode = 'url' | 'torrent' | 'metalink'
type UrlStrategy = 'mirror' | 'separate'

interface AdvancedFields {
  split: string
  maxConnections: string
  maxDownloadLimit: string
  maxUploadLimit: string
  maxTries: string
  retryWait: string
  timeout: string
  connectTimeout: string
  headers: string
  cookie: string
  userAgent: string
  referer: string
  httpUser: string
  httpPassword: string
  checksum: string
  seedRatio: string
  seedTime: string
  btMaxPeers: string
}

interface TorrentFile {
  name: string
  base64: string
  parsed: ParsedTorrent
}

interface MetalinkFile {
  name: string
  size: number
  base64: string
}

function numberText(value: number): string {
  return value > 0 ? String(value) : ''
}

function advancedFromDefaults(defaults: DownloadDefaults): AdvancedFields {
  return {
    split: numberText(defaults.split),
    maxConnections: numberText(defaults.maxConnections),
    maxDownloadLimit: defaults.maxDownloadLimit,
    maxUploadLimit: defaults.maxUploadLimit,
    maxTries: numberText(defaults.maxTries),
    retryWait: numberText(defaults.retryWait),
    timeout: numberText(defaults.timeout),
    connectTimeout: numberText(defaults.connectTimeout),
    headers: defaults.headers,
    cookie: defaults.cookie,
    userAgent: defaults.userAgent,
    referer: defaults.referer,
    httpUser: defaults.httpUser,
    httpPassword: defaults.httpPassword,
    checksum: defaults.checksum,
    seedRatio: defaults.seedRatio,
    seedTime: defaults.seedTime,
    btMaxPeers: numberText(defaults.btMaxPeers),
  }
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function scheduleLabel(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString()
}

function taskNameFromUrl(value: string): string {
  if (value.startsWith('magnet:')) return 'Magnet download'
  try {
    const url = new URL(value)
    const name = basename(url.pathname)
    return name ? decodeURIComponent(name) : url.hostname
  } catch {
    return 'Download'
  }
}

export function AddDownloadDialog() {
  const { addDialogOpen, addDialogPrefill, closeAddDialog, readClipboard } = useUi()
  const { addDownload, connection } = useAria2()
  const { settings } = useSettings()
  const { scheduleDownload } = useSchedule()
  const { toast } = useToast()

  const [mode, setMode] = useState<AddMode>('url')
  const [urls, setUrls] = useState('')
  const [strategy, setStrategy] = useState<UrlStrategy>('mirror')
  const [dir, setDir] = useState(settings.defaults.dir)
  const [out, setOut] = useState('')
  const [scheduleAt, setScheduleAt] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [advanced, setAdvanced] = useState<AdvancedFields>(() =>
    advancedFromDefaults(settings.defaults),
  )
  const [torrent, setTorrent] = useState<TorrentFile>()
  const [selectedFiles, setSelectedFiles] = useState<number[]>([])
  const [metalink, setMetalink] = useState<MetalinkFile>()
  const [dragging, setDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!addDialogOpen) return
    setMode('url')
    setUrls(addDialogPrefill ?? '')
    setStrategy('mirror')
    setDir(settings.defaults.dir)
    setOut('')
    setScheduleAt('')
    setAdvancedOpen(false)
    setAdvanced(advancedFromDefaults(settings.defaults))
    setTorrent(undefined)
    setSelectedFiles([])
    setMetalink(undefined)
    setDragging(false)
    setSubmitting(false)
    setError(undefined)
    // Only reinitialize when the dialog opens or a new prefill is supplied.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addDialogOpen, addDialogPrefill])

  const metalinkSupported = useMemo(
    () =>
      Boolean(
        connection.version?.enabledFeatures.some(
          (feature) => feature.toLowerCase() === 'metalink',
        ),
      ),
    [connection.version],
  )

  const selectedTorrentSize = useMemo(() => {
    if (!torrent) return 0
    return torrent.parsed.files
      .filter((file) => selectedFiles.includes(file.index))
      .reduce((sum, file) => sum + file.length, 0)
  }, [selectedFiles, torrent])

  const updateAdvanced = (patch: Partial<AdvancedFields>) => {
    setAdvanced((current) => ({ ...current, ...patch }))
  }

  const handleTorrentFile = async (file: File) => {
    setError(undefined)
    if (!file.name.toLowerCase().endsWith('.torrent')) {
      setError('Choose a .torrent file, or paste a magnet link in the Link tab.')
      return
    }
    try {
      const buffer = await file.arrayBuffer()
      const parsed = parseTorrent(buffer)
      setTorrent({
        name: file.name,
        base64: arrayBufferToBase64(buffer),
        parsed,
      })
      setSelectedFiles(parsed.files.map((entry) => entry.index))
    } catch (fileError) {
      setTorrent(undefined)
      setSelectedFiles([])
      setError(errorMessage(fileError))
    }
  }

  const handleMetalinkFile = async (file: File) => {
    setError(undefined)
    try {
      const base64 = await fileToBase64(file)
      setMetalink({ name: file.name, size: file.size, base64 })
    } catch (fileError) {
      setMetalink(undefined)
      setError(errorMessage(fileError))
    }
  }

  const pasteClipboard = async () => {
    const value = await readClipboard()
    if (!value) {
      toast({
        title: 'No download link found',
        description: 'The clipboard is empty, inaccessible, or does not contain a supported URL.',
        tone: 'warning',
      })
      return
    }
    setUrls((current) => (current.trim() ? `${current.trim()}\n${value}` : value))
  }

  const validate = (): string | undefined => {
    if (mode === 'url') {
      const lines = splitLines(urls)
      if (lines.length === 0) return 'Add at least one URL.'
      const invalid = lines.map(validateDownloadUri).find((result) => !result.valid)
      if (invalid) return invalid.reason
    }
    if (mode === 'torrent') {
      if (!torrent) return 'Choose a .torrent file.'
      if (selectedFiles.length === 0) return 'Select at least one file from the torrent.'
    }
    if (mode === 'metalink') {
      if (!metalinkSupported) return 'This aria2 build does not report Metalink support.'
      if (!metalink) return 'Choose a Metalink file.'
    }
    if (scheduleAt) {
      const date = new Date(scheduleAt)
      if (Number.isNaN(date.getTime())) return 'Choose a valid schedule time.'
      if (date.getTime() <= Date.now()) return 'The scheduled time must be in the future.'
    }
    return undefined
  }

  const submit = async () => {
    setError(undefined)
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    setSubmitting(true)
    try {
      const urlLines = mode === 'url' ? splitLines(urls) : []
      const selectFile =
        mode === 'torrent' && torrent && selectedFiles.length < torrent.parsed.files.length
          ? [...selectedFiles].sort((a, b) => a - b).join(',')
          : undefined
      const overrides: AddOptionOverrides = {
        dir: dir.trim(),
        out: strategy === 'mirror' ? out.trim() : '',
        split: Number(advanced.split) || 0,
        maxConnections: Number(advanced.maxConnections) || 0,
        maxDownloadLimit: advanced.maxDownloadLimit.trim(),
        maxUploadLimit: advanced.maxUploadLimit.trim(),
        maxTries: Number(advanced.maxTries) || 0,
        retryWait: Number(advanced.retryWait) || 0,
        timeout: Number(advanced.timeout) || 0,
        connectTimeout: Number(advanced.connectTimeout) || 0,
        headerLines: advanced.headers,
        cookie: advanced.cookie,
        userAgent: advanced.userAgent,
        referer: advanced.referer,
        httpUser: advanced.httpUser,
        httpPassword: advanced.httpPassword,
        checksum: advanced.checksum,
        seedRatio: advanced.seedRatio,
        seedTime: advanced.seedTime,
        btMaxPeers: Number(advanced.btMaxPeers) || 0,
        selectFile,
        pause: Boolean(scheduleAt),
      }
      const options = buildAddOptions(settings.defaults, overrides)
      const scheduledDate = scheduleAt ? new Date(scheduleAt) : undefined
      const added: Array<{ gid: string; name: string }> = []

      if (mode === 'url') {
        if (strategy === 'mirror') {
          const mirrorName = out.trim() || taskNameFromUrl(urlLines[0])
          const gids = await addDownload({ kind: 'uri', uris: urlLines, options })
          added.push(...gids.map((gid) => ({ gid, name: mirrorName })))
        } else {
          for (const url of urlLines) {
            const gids = await addDownload({ kind: 'uri', uris: [url], options })
            added.push(...gids.map((gid) => ({ gid, name: taskNameFromUrl(url) })))
          }
        }
      } else if (mode === 'torrent' && torrent) {
        const gids = await addDownload({ kind: 'torrent', base64: torrent.base64, options })
        added.push(...gids.map((gid) => ({ gid, name: torrent.parsed.name })))
      } else if (mode === 'metalink' && metalink) {
        const gids = await addDownload({ kind: 'metalink', base64: metalink.base64, options })
        added.push(...gids.map((gid) => ({ gid, name: metalink.name })))
      }

      if (scheduledDate) {
        for (const entry of added) scheduleDownload(entry.gid, scheduledDate, entry.name)
      }
      const summary =
        added.length === 1 ? added[0].name : `${added.length} downloads`
      toast({
        title: scheduledDate ? 'Download scheduled' : 'Download added',
        description: scheduledDate
          ? `${summary} starts ${scheduleLabel(scheduleAt)} while AriaFlow is open.`
          : summary,
        tone: 'success',
      })
      closeAddDialog()
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  const fileSelectionSummary = torrent
    ? `${selectedFiles.length} of ${torrent.parsed.files.length} files · ${formatBytes(selectedTorrentSize)}`
    : ''

  return (
    <Modal
      open={addDialogOpen}
      onClose={closeAddDialog}
      title="Add download"
      description="Send a link, torrent, or Metalink to aria2. Advanced options apply to this download only."
      size="xl"
      bodyClassName="add-dialog__body"
      closeOnBackdrop={!submitting}
      footer={
        <>
          <span className="add-dialog__footer-note">
            {scheduleAt ? (
              <>
                <CalendarClock className="icon" aria-hidden="true" />
                Scheduled for {scheduleLabel(scheduleAt)}
              </>
            ) : (
              'The aria2 daemon writes files to its own filesystem.'
            )}
          </span>
          <Button variant="ghost" onClick={closeAddDialog} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-download-form"
            variant="primary"
            icon={scheduleAt ? CalendarClock : Plus}
            loading={submitting}
          >
            {scheduleAt ? 'Schedule download' : 'Add download'}
          </Button>
        </>
      }
    >
      <form
        id="add-download-form"
        className="add-dialog"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div className="add-tabs" role="tablist" aria-label="Download source">
          {[
            { id: 'url' as const, label: 'Link', icon: Link2 },
            { id: 'torrent' as const, label: 'Torrent', icon: Boxes },
            { id: 'metalink' as const, label: 'Metalink', icon: FileArchive },
          ].map((tab) => {
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mode === tab.id}
                className={cn('add-tab', mode === tab.id && 'is-active')}
                onClick={() => {
                  setMode(tab.id)
                  setError(undefined)
                }}
              >
                <Icon className="icon" aria-hidden="true" />
                {tab.label}
              </button>
            )
          })}
        </div>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="add-dialog__section">
          {mode === 'url' && (
            <>
              <Field
                label="Download URLs"
                htmlFor="add-urls"
                hint="HTTP, HTTPS, FTP, SFTP, and magnet links are supported. Place one URL per line."
              >
                <Textarea
                  id="add-urls"
                  rows={5}
                  placeholder={'https://example.com/archive.zip\nmagnet:?xt=urn:btih:…'}
                  value={urls}
                  onChange={(event) => setUrls(event.target.value)}
                  autoFocus
                />
              </Field>
              <div className="add-dialog__inline-row">
                <SegmentedControl
                  label="How to handle multiple URLs"
                  value={strategy}
                  onChange={setStrategy}
                  size="sm"
                  options={[
                    { value: 'mirror', label: 'Mirrors for one task' },
                    { value: 'separate', label: 'Separate tasks' },
                  ]}
                />
                <Button size="sm" variant="ghost" icon={ClipboardPaste} onClick={() => void pasteClipboard()}>
                  Paste clipboard
                </Button>
              </div>
              <p className="add-dialog__microcopy">
                {strategy === 'mirror'
                  ? 'aria2 will try each URL as an alternate source for a single download.'
                  : 'Each URL becomes its own download in the queue.'}
              </p>
            </>
          )}

          {mode === 'torrent' && (
            <>
              <div
                className={cn('file-drop', dragging && 'is-dragging')}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragging(false)
                  const file = event.dataTransfer.files[0]
                  if (file) void handleTorrentFile(file)
                }}
              >
                <UploadCloud className="file-drop__icon icon" aria-hidden="true" />
                <div>
                  <p className="file-drop__title">Drop a .torrent file here</p>
                  <p className="file-drop__hint">or choose one from this device</p>
                </div>
                <label className="button button--secondary button--sm">
                  Choose file
                  <input
                    type="file"
                    accept=".torrent,application/x-bittorrent"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) void handleTorrentFile(file)
                      event.target.value = ''
                    }}
                  />
                </label>
              </div>

              {torrent && (
                <div className="torrent-selection">
                  <div className="torrent-selection__header">
                    <div>
                      <h3>{torrent.parsed.name}</h3>
                      <p>
                        {torrent.parsed.files.length} files · {formatBytes(torrent.parsed.totalLength)} · {fileSelectionSummary}
                      </p>
                    </div>
                    <div className="torrent-selection__bulk">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelectedFiles(torrent.parsed.files.map((file) => file.index))}
                      >
                        Select all
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSelectedFiles([])}>
                        Clear
                      </Button>
                    </div>
                  </div>
                  <div className="torrent-selection__list">
                    {torrent.parsed.files.map((file) => {
                      const checked = selectedFiles.includes(file.index)
                      return (
                        <label key={file.index} className="torrent-file">
                          <span className="checkbox">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(event) =>
                                setSelectedFiles((current) =>
                                  event.target.checked
                                    ? [...current, file.index]
                                    : current.filter((index) => index !== file.index),
                                )
                              }
                            />
                            <span className="checkbox__box" aria-hidden="true">
                              <Check className="icon" />
                            </span>
                          </span>
                          <span className="torrent-file__index">{file.index}</span>
                          <span className="torrent-file__path" title={file.path}>
                            {file.path}
                          </span>
                          <span className="torrent-file__size">{formatBytes(file.length)}</span>
                        </label>
                      )
                    })}
                  </div>
                  <p className="add-dialog__microcopy">
                    aria2 receives a <code>select-file</code> option for the files you keep checked.
                  </p>
                </div>
              )}
            </>
          )}

          {mode === 'metalink' && (
            <>
              {!metalinkSupported ? (
                <div className="inline-notice inline-notice--warning">
                  <ShieldCheck className="icon" aria-hidden="true" />
                  <div>
                    <strong>Metalink is not reported by this aria2 build</strong>
                    <p>
                      Connect to aria2 first. If its <code>enabledFeatures</code> does not include
                      Metalink, this daemon cannot accept Metalink files.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <label className="file-drop file-drop--compact">
                    <FileUp className="file-drop__icon icon" aria-hidden="true" />
                    <div>
                      <p className="file-drop__title">Choose a Metalink file</p>
                      <p className="file-drop__hint">.meta4, .metalink, or XML</p>
                    </div>
                    <span className="button button--secondary button--sm">Choose file</span>
                    <input
                      type="file"
                      accept=".meta4,.metalink,.xml,application/metalink4+xml,application/metalink+xml"
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void handleMetalinkFile(file)
                        event.target.value = ''
                      }}
                    />
                  </label>
                  {metalink && (
                    <div className="metalink-summary">
                      <FileArchive className="icon" aria-hidden="true" />
                      <div>
                        <strong>{metalink.name}</strong>
                        <span>{formatBytes(metalink.size)}</span>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Trash2}
                        onClick={() => setMetalink(undefined)}
                      >
                        Remove
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <div className="add-dialog__section add-dialog__options-grid">
          <Field
            label="Download directory"
            htmlFor="add-dir"
            hint="A path on the aria2 host. Leave empty to use aria2's configured directory."
            optional
          >
            <Input
              id="add-dir"
              placeholder="/downloads"
              value={dir}
              onChange={(event) => setDir(event.target.value)}
            />
          </Field>
          {mode === 'url' && strategy === 'mirror' && (
            <Field
              label="Output filename"
              htmlFor="add-out"
              hint="Optional. aria2 derives a name when empty."
              optional
            >
              <Input
                id="add-out"
                placeholder="archive.zip"
                value={out}
                onChange={(event) => setOut(event.target.value)}
              />
            </Field>
          )}
          <Field
            label="Start at"
            htmlFor="add-schedule"
            hint="Adds the task paused, then starts it at this time while AriaFlow is open."
            optional
          >
            <Input
              id="add-schedule"
              type="datetime-local"
              min={toLocalDateTimeInput(new Date(Date.now() + 60_000))}
              value={scheduleAt}
              onChange={(event) => setScheduleAt(event.target.value)}
            />
          </Field>
        </div>

        <div className="advanced-section">
          <button
            type="button"
            className="advanced-section__toggle"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((current) => !current)}
          >
            <span>
              <ChevronDown className={cn('icon advanced-section__chevron', advancedOpen && 'is-open')} aria-hidden="true" />
              Advanced options
            </span>
            <span className="advanced-section__hint">Connections, headers, retries, BitTorrent</span>
          </button>

          {advancedOpen && (
            <div className="advanced-section__content">
              <div className="option-section">
                <h3>Transfer</h3>
                <div className="form-grid form-grid--3">
                  <Field label="Split" htmlFor="adv-split" hint="Pieces per download." optional>
                    <Input id="adv-split" type="number" min="1" placeholder="aria2 default" value={advanced.split} onChange={(event) => updateAdvanced({ split: event.target.value })} />
                  </Field>
                  <Field label="Max connections" htmlFor="adv-connections" hint="Per server." optional>
                    <Input id="adv-connections" type="number" min="1" placeholder="aria2 default" value={advanced.maxConnections} onChange={(event) => updateAdvanced({ maxConnections: event.target.value })} />
                  </Field>
                  <Field label="Max peers" htmlFor="adv-peers" hint="BitTorrent peers." optional>
                    <Input id="adv-peers" type="number" min="1" placeholder="aria2 default" value={advanced.btMaxPeers} onChange={(event) => updateAdvanced({ btMaxPeers: event.target.value })} />
                  </Field>
                  <Field label="Download limit" htmlFor="adv-down-limit" hint="Example: 5M or 500K." optional>
                    <Input id="adv-down-limit" placeholder="Unlimited" value={advanced.maxDownloadLimit} onChange={(event) => updateAdvanced({ maxDownloadLimit: event.target.value })} />
                  </Field>
                  <Field label="Upload limit" htmlFor="adv-up-limit" hint="Example: 1M." optional>
                    <Input id="adv-up-limit" placeholder="Unlimited" value={advanced.maxUploadLimit} onChange={(event) => updateAdvanced({ maxUploadLimit: event.target.value })} />
                  </Field>
                  <Field label="Checksum" htmlFor="adv-checksum" hint="sha-256=hex or md5=hex." optional>
                    <Input id="adv-checksum" placeholder="sha-256=…" value={advanced.checksum} onChange={(event) => updateAdvanced({ checksum: event.target.value })} />
                  </Field>
                </div>
              </div>

              <div className="option-section">
                <h3>Retries & timeouts</h3>
                <div className="form-grid form-grid--4">
                  <Field label="Max tries" htmlFor="adv-tries" optional>
                    <Input id="adv-tries" type="number" min="1" placeholder="Default" value={advanced.maxTries} onChange={(event) => updateAdvanced({ maxTries: event.target.value })} />
                  </Field>
                  <Field label="Retry wait" htmlFor="adv-retry" hint="Seconds." optional>
                    <Input id="adv-retry" type="number" min="0" placeholder="Default" value={advanced.retryWait} onChange={(event) => updateAdvanced({ retryWait: event.target.value })} />
                  </Field>
                  <Field label="Timeout" htmlFor="adv-timeout" hint="Seconds." optional>
                    <Input id="adv-timeout" type="number" min="1" placeholder="Default" value={advanced.timeout} onChange={(event) => updateAdvanced({ timeout: event.target.value })} />
                  </Field>
                  <Field label="Connect timeout" htmlFor="adv-connect-timeout" hint="Seconds." optional>
                    <Input id="adv-connect-timeout" type="number" min="1" placeholder="Default" value={advanced.connectTimeout} onChange={(event) => updateAdvanced({ connectTimeout: event.target.value })} />
                  </Field>
                </div>
              </div>

              <div className="option-section">
                <h3>HTTP</h3>
                <div className="form-grid form-grid--2">
                  <Field label="Request headers" htmlFor="adv-headers" hint="One per line: Name: value" optional>
                    <Textarea id="adv-headers" rows={3} placeholder="Accept-Language: en-US" value={advanced.headers} onChange={(event) => updateAdvanced({ headers: event.target.value })} />
                  </Field>
                  <Field label="Cookie" htmlFor="adv-cookie" hint="Sent as a Cookie header." optional>
                    <Textarea id="adv-cookie" rows={3} placeholder="session=abc123" value={advanced.cookie} onChange={(event) => updateAdvanced({ cookie: event.target.value })} />
                  </Field>
                  <Field label="User agent" htmlFor="adv-ua" optional>
                    <Input id="adv-ua" placeholder="aria2 default" value={advanced.userAgent} onChange={(event) => updateAdvanced({ userAgent: event.target.value })} />
                  </Field>
                  <Field label="Referer" htmlFor="adv-referer" optional>
                    <Input id="adv-referer" type="url" placeholder="https://example.com" value={advanced.referer} onChange={(event) => updateAdvanced({ referer: event.target.value })} />
                  </Field>
                  <Field label="HTTP username" htmlFor="adv-http-user" optional>
                    <Input id="adv-http-user" autoComplete="off" value={advanced.httpUser} onChange={(event) => updateAdvanced({ httpUser: event.target.value })} />
                  </Field>
                  <Field label="HTTP password" htmlFor="adv-http-pass" optional>
                    <Input id="adv-http-pass" type="password" autoComplete="new-password" value={advanced.httpPassword} onChange={(event) => updateAdvanced({ httpPassword: event.target.value })} />
                  </Field>
                </div>
              </div>

              <div className="option-section">
                <h3>BitTorrent</h3>
                <div className="form-grid form-grid--2">
                  <Field label="Seed ratio" htmlFor="adv-seed-ratio" hint="Stop seeding after this ratio." optional>
                    <Input id="adv-seed-ratio" type="number" min="0" step="0.1" placeholder="aria2 default" value={advanced.seedRatio} onChange={(event) => updateAdvanced({ seedRatio: event.target.value })} />
                  </Field>
                  <Field label="Seed time" htmlFor="adv-seed-time" hint="Minutes." optional>
                    <Input id="adv-seed-time" type="number" min="0" placeholder="aria2 default" value={advanced.seedTime} onChange={(event) => updateAdvanced({ seedTime: event.target.value })} />
                  </Field>
                </div>
              </div>
            </div>
          )}
        </div>
      </form>
    </Modal>
  )
}
