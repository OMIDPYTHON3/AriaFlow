import { useEffect, useMemo, useState } from 'react'
import {
  Download,
  FileJson,
  FileUp,
  Link2,
  ListPlus,
  ShieldAlert,
} from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button, Field, Input, SegmentedControl, Textarea } from '../ui/primitives'
import { useAria2 } from '../../context/Aria2Context'
import { useSettings } from '../../context/SettingsContext'
import { useToast } from '../../context/ToastContext'
import { getAllUris, getDownloadName } from '../../lib/downloads'
import { buildAddOptions } from '../../lib/options'
import { splitLines, validateDownloadUri } from '../../lib/format'
import { errorMessage } from '../../lib/aria2'
import { downloadTextFile } from '../../lib/browserFiles'

interface ExportDownloadsDialogProps {
  open: boolean
  onClose: () => void
}

export function ExportDownloadsDialog({ open, onClose }: ExportDownloadsDialogProps) {
  const { active, waiting, stopped } = useAria2()
  const { toast } = useToast()
  const [includeHistory, setIncludeHistory] = useState(false)
  const [format, setFormat] = useState<'json' | 'urls'>('json')

  useEffect(() => {
    if (open) setIncludeHistory(false)
  }, [open])

  const source = includeHistory ? [...active, ...waiting, ...stopped] : [...active, ...waiting]
  const entries = source
    .map((download) => ({
      name: getDownloadName(download),
      uris: getAllUris(download),
      status: download.status,
      dir: download.dir,
    }))
    .filter((entry) => entry.uris.length > 0)
  const skipped = source.length - entries.length

  const exportList = () => {
    const date = new Date().toISOString().slice(0, 10)
    if (format === 'urls') {
      const urls = [...new Set(entries.flatMap((entry) => entry.uris))]
      downloadTextFile(`ariaflow-urls-${date}.txt`, `${urls.join('\n')}\n`, 'text/plain')
    } else {
      downloadTextFile(
        `ariaflow-downloads-${date}.json`,
        JSON.stringify(
          {
            app: 'AriaFlow',
            kind: 'download-list',
            version: 1,
            exportedAt: new Date().toISOString(),
            downloads: entries,
          },
          null,
          2,
        ),
        'application/json',
      )
    }
    toast({
      title: 'Download list exported',
      description: `${entries.length} download${entries.length === 1 ? '' : 's'} written to your browser's downloads.`,
      tone: 'success',
    })
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export download list"
      description="Create a portable list of source URLs from your aria2 session."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={Download}
            onClick={exportList}
            disabled={entries.length === 0}
          >
            Export {entries.length > 0 ? `${entries.length} item${entries.length === 1 ? '' : 's'}` : ''}
          </Button>
        </>
      }
    >
      <div className="transfer-dialog">
        <Field label="Format">
          <SegmentedControl
            label="Export format"
            value={format}
            onChange={setFormat}
            options={[
              { value: 'json', label: 'JSON', icon: FileJson },
              { value: 'urls', label: 'URL list', icon: Link2 },
            ]}
          />
        </Field>
        <div className="transfer-summary">
          <div className="transfer-summary__stat">
            <strong>{entries.length}</strong>
            <span>exportable downloads</span>
          </div>
          <div className="transfer-summary__stat">
            <strong>{new Set(entries.flatMap((entry) => entry.uris)).size}</strong>
            <span>unique source URLs</span>
          </div>
        </div>
        <label className="toggle-row toggle-row--boxed">
          <span className="toggle-row__text">
            <span className="toggle-row__label">Include history</span>
            <span className="toggle-row__description">
              Add completed, failed, and removed results that still have source URLs.
            </span>
          </span>
          <span className="toggle">
            <input
              type="checkbox"
              role="switch"
              checked={includeHistory}
              onChange={(event) => setIncludeHistory(event.target.checked)}
            />
            <span className="toggle__track" aria-hidden="true">
              <span className="toggle__thumb" />
            </span>
          </span>
        </label>
        {skipped > 0 && (
          <p className="transfer-note">
            {skipped} item{skipped === 1 ? '' : 's'} will be skipped because aria2 has no source URL
            for them (for example, torrents added from a local file).
          </p>
        )}
        <div className="inline-notice inline-notice--subtle">
          <ShieldAlert className="icon" aria-hidden="true" />
          <p>
            Source URLs may contain access tokens or signed query parameters. Review the exported
            file before sharing it. RPC credentials are never included.
          </p>
        </div>
      </div>
    </Modal>
  )
}

interface ImportEntry {
  name: string
  uris: string[]
}

function parseImportText(text: string): { entries: ImportEntry[]; invalid: number } {
  const trimmed = text.trim()
  if (!trimmed) return { entries: [], invalid: 0 }
  const rawEntries: Array<{ name?: string; uris: string[] }> = []
  const looksJson = trimmed.startsWith('{') || trimmed.startsWith('[')
  if (looksJson) {
    const parsed = JSON.parse(trimmed) as unknown
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { downloads?: unknown }).downloads)
        ? ((parsed as { downloads: unknown[] }).downloads)
        : []
    if (list.length === 0) throw new Error('This JSON file contains no download entries.')
    for (const item of list) {
      if (typeof item === 'string') {
        rawEntries.push({ uris: [item] })
      } else if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>
        const rawUris = record.uris ?? record.url ?? record.uri
        const uris = Array.isArray(rawUris)
          ? rawUris.filter((value): value is string => typeof value === 'string')
          : typeof rawUris === 'string'
            ? [rawUris]
            : []
        const name = typeof record.name === 'string' ? record.name : undefined
        rawEntries.push({ name, uris })
      } else {
        rawEntries.push({ uris: [] })
      }
    }
  } else {
    for (const line of splitLines(text)) {
      if (line.startsWith('#')) continue
      rawEntries.push({ uris: [line] })
    }
  }

  let invalid = 0
  const entries: ImportEntry[] = []
  for (const raw of rawEntries.slice(0, 500)) {
    const uris = [...new Set(raw.uris.map((uri) => uri.trim()))].filter(
      (uri) => validateDownloadUri(uri).valid,
    )
    if (uris.length === 0) {
      invalid += 1
      continue
    }
    entries.push({
      name: raw.name || uris[0],
      uris,
    })
  }
  if (rawEntries.length > 500) invalid += rawEntries.length - 500
  return { entries, invalid }
}

interface ImportDownloadsDialogProps {
  open: boolean
  onClose: () => void
}

export function ImportDownloadsDialog({ open, onClose }: ImportDownloadsDialogProps) {
  const { addUriBatch } = useAria2()
  const { settings } = useSettings()
  const { toast } = useToast()
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string>()
  const [directory, setDirectory] = useState(settings.defaults.dir)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!open) return
    setText('')
    setFileName(undefined)
    setDirectory(settings.defaults.dir)
    setError(undefined)
    setImporting(false)
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const parsed = useMemo(() => {
    if (!text.trim()) return { entries: [] as ImportEntry[], invalid: 0, error: undefined }
    try {
      return { ...parseImportText(text), error: undefined }
    } catch (parseError) {
      return { entries: [] as ImportEntry[], invalid: 0, error: errorMessage(parseError) }
    }
  }, [text])

  const readFile = async (file: File) => {
    setError(undefined)
    try {
      setText(await file.text())
      setFileName(file.name)
    } catch (fileError) {
      setError(errorMessage(fileError))
    }
  }

  const runImport = async () => {
    setError(undefined)
    if (parsed.entries.length === 0) {
      setError('There are no valid download URLs to import.')
      return
    }
    setImporting(true)
    try {
      const tasks = parsed.entries.map((entry) => ({
        uris: entry.uris,
        options: buildAddOptions(settings.defaults, { dir: directory.trim() }),
      }))
      const { gids, errors } = await addUriBatch(tasks)
      if (gids.length > 0) {
        toast({
          title: `Imported ${gids.length} download${gids.length === 1 ? '' : 's'}`,
          description: errors.length > 0 ? `${errors.length} item${errors.length === 1 ? '' : 's'} failed: ${errors[0]}` : undefined,
          tone: errors.length > 0 ? 'warning' : 'success',
        })
      }
      if (gids.length === 0) {
        setError(errors[0] ?? 'aria2 did not accept any downloads.')
      } else {
        onClose()
      }
    } catch (importError) {
      setError(errorMessage(importError))
    } finally {
      setImporting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import download list"
      description="Add URLs from an AriaFlow JSON export, another JSON list, or a plain text file."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={importing}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={ListPlus}
            loading={importing}
            disabled={parsed.entries.length === 0}
            onClick={() => void runImport()}
          >
            Import {parsed.entries.length > 0 ? `${parsed.entries.length} item${parsed.entries.length === 1 ? '' : 's'}` : ''}
          </Button>
        </>
      }
    >
      <div className="transfer-dialog">
        <label className="file-drop file-drop--compact">
          <FileUp className="file-drop__icon icon" aria-hidden="true" />
          <div>
            <p className="file-drop__title">{fileName ?? 'Choose a JSON or text file'}</p>
            <p className="file-drop__hint">You can also paste a list below.</p>
          </div>
          <span className="button button--secondary button--sm">Choose file</span>
          <input
            type="file"
            accept=".json,.txt,application/json,text/plain"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void readFile(file)
              event.target.value = ''
            }}
          />
        </label>

        <Field
          label="Or paste URLs / JSON"
          htmlFor="import-text"
          hint="One URL per line, or an AriaFlow JSON export."
        >
          <Textarea
            id="import-text"
            rows={6}
            placeholder={'https://example.com/file.zip\nmagnet:?xt=urn:btih:…'}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>

        <Field
          label="Download directory"
          htmlFor="import-dir"
          hint="A path on the aria2 host. Leave empty to use aria2's configured directory."
          optional
        >
          <Input
            id="import-dir"
            placeholder="/downloads"
            value={directory}
            onChange={(event) => setDirectory(event.target.value)}
          />
        </Field>

        {(parsed.entries.length > 0 || parsed.invalid > 0) && (
          <div className="import-preview">
            <div className="import-preview__summary">
              <strong>{parsed.entries.length}</strong> ready
              {parsed.invalid > 0 && (
                <>
                  {' '}· <span>{parsed.invalid} skipped</span>
                </>
              )}
            </div>
            <ul>
              {parsed.entries.slice(0, 5).map((entry, index) => (
                <li key={`${entry.uris[0]}-${index}`}>
                  <Link2 className="icon" aria-hidden="true" />
                  <span title={entry.uris[0]}>{entry.uris[0]}</span>
                  {entry.uris.length > 1 && <em>{entry.uris.length} mirrors</em>}
                </li>
              ))}
            </ul>
            {parsed.entries.length > 5 && <p>and {parsed.entries.length - 5} more…</p>}
          </div>
        )}

        {(error || parsed.error) && (
          <div className="form-error" role="alert">
            {error || parsed.error}
          </div>
        )}
      </div>
    </Modal>
  )
}
