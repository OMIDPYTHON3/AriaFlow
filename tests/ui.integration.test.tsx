import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { App } from '../src/App'
import { SettingsProvider } from '../src/context/SettingsContext'
import { ToastProvider } from '../src/context/ToastContext'
import { Aria2Provider } from '../src/context/Aria2Context'
import { ScheduleProvider } from '../src/context/ScheduleContext'
import { UiProvider } from '../src/context/UiContext'
import { DEFAULT_SETTINGS, saveSettings } from '../src/lib/settings'
import { Aria2Client } from '../src/lib/aria2'

const ARIA2C = '/usr/bin/aria2c'
const aria2Available = existsSync(ARIA2C)

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function renderApp(initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <SettingsProvider>
        <ToastProvider>
          <Aria2Provider>
            <ScheduleProvider>
              <UiProvider>
                <App />
              </UiProvider>
            </ScheduleProvider>
          </Aria2Provider>
        </ToastProvider>
      </SettingsProvider>
    </MemoryRouter>,
  )
}

describe.skipIf(!aria2Available)('AriaFlow UI against a real aria2 daemon', () => {
  let daemon: ChildProcess | undefined
  let server: Server | undefined
  let port = 0
  let baseUrl = ''
  let downloadDir = ''
  const secret = 'ui-integration-secret'

  beforeAll(async () => {
    const nativeFetch = globalThis.fetch
    vi.stubGlobal(
      'fetch',
      ((input: RequestInfo | URL, init?: RequestInit) =>
        nativeFetch(input, { ...init, signal: undefined })) as typeof fetch,
    )
    downloadDir = mkdtempSync(join(tmpdir(), 'ariaflow-ui-'))
    port = 19000 + Math.floor(Math.random() * 1000)

    server = createServer((request, response) => {
      if (request.url?.startsWith('/slow-ui.bin')) {
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(16 * 1024 * 300),
        })
        let sent = 0
        const timer = setInterval(() => {
          if (sent >= 300) {
            clearInterval(timer)
            response.end()
            return
          }
          response.write(Buffer.alloc(16 * 1024, 0x64))
          sent += 1
        }, 80)
        request.on('close', () => clearInterval(timer))
        return
      }
      response.writeHead(404)
      response.end()
    })
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No UI test server address')
    baseUrl = `http://127.0.0.1:${address.port}`

    daemon = spawn(
      ARIA2C,
      [
        '--enable-rpc',
        '--rpc-listen-all=false',
        `--rpc-listen-port=${port}`,
        `--rpc-secret=${secret}`,
        '--rpc-allow-origin-all=true',
        `--dir=${downloadDir}`,
        '--no-conf',
        '--quiet',
        '--disable-ipv6=true',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    )
    daemon.stderr?.on('data', () => undefined)

    const client = new Aria2Client({
      url: `http://127.0.0.1:${port}/jsonrpc`,
      secret,
      timeoutMs: 3000,
    })
    const deadline = Date.now() + 12_000
    while (Date.now() < deadline) {
      try {
        await client.getVersion()
        break
      } catch {
        await sleep(150)
      }
    }

    window.localStorage.clear()
    window.sessionStorage.clear()
    saveSettings({
      ...DEFAULT_SETTINGS,
      connection: {
        ...DEFAULT_SETTINGS.connection,
        rpcUrl: `http://127.0.0.1:${port}/jsonrpc`,
        secret,
        rememberSecret: true,
        useWebSocket: false,
      },
      preferences: {
        ...DEFAULT_SETTINGS.preferences,
        confirmRemovals: false,
      },
    })
  }, 20_000)

  afterEach(() => {
    cleanup()
  })

  afterAll(async () => {
    daemon?.kill('SIGTERM')
    server?.closeAllConnections?.()
    await new Promise<void>((resolve) => server?.close(() => resolve()))
    if (downloadDir) rmSync(downloadDir, { recursive: true, force: true })
    vi.unstubAllGlobals()
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  it(
    'connects, adds a download, opens details, and pauses it',
    async () => {
      const user = userEvent.setup()
      renderApp()

      await screen.findByText(/aria2 connected/i, {}, { timeout: 12_000 })

      const topbar = document.querySelector<HTMLElement>('.topbar')
      expect(topbar).not.toBeNull()
      await user.click(within(topbar).getByRole('button', { name: /add download/i }))

      const dialog = await screen.findByRole('dialog', { name: /add download/i })
      await user.type(
        within(dialog).getByLabelText(/download URLs/i),
        `${baseUrl}/slow-ui.bin`,
      )
      await user.click(within(dialog).getByRole('button', { name: /^add download$/i }))

      await waitFor(
        () => expect(screen.queryByRole('dialog', { name: /add download/i })).not.toBeInTheDocument(),
        { timeout: 8000 },
      )

      const rowLink = await screen.findByRole(
        'link',
        { name: /slow-ui\.bin/i },
        { timeout: 12_000 },
      )
      await user.click(rowLink)

      await screen.findByRole('heading', { name: /slow-ui\.bin/i }, { timeout: 8000 })
      expect(screen.getByText(/Transfer information/i)).toBeInTheDocument()

      await user.click(await screen.findByRole('button', { name: /^pause$/i }, { timeout: 8000 }))
      await screen.findByRole('button', { name: /^resume$/i }, { timeout: 10_000 })

      await user.click(screen.getByRole('tab', { name: /files/i }))
      expect((await screen.findAllByText(/slow-ui\.bin/)).length).toBeGreaterThan(0)
    },
    35_000,
  )

  it(
    'shows a friendly empty state for a download that no longer exists',
    async () => {
      renderApp('/downloads/0000000000000000')
      expect(
        await screen.findByText(
          /this download is no longer available/i,
          {},
          { timeout: 12_000 },
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /back to downloads/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /open history/i })).toBeInTheDocument()
      expect(screen.queryByText(/GID .* is not found/i)).not.toBeInTheDocument()
    },
    25_000,
  )

  it('confirms a changed download directory with a green toast', async () => {
    const user = userEvent.setup()
    renderApp('/settings')
    await screen.findByRole('heading', { name: /configure ariaflow/i })
    await user.click(screen.getByRole('button', { name: /download defaults/i }))
    const directory = screen.getByLabelText(/download directory/i)
    await user.clear(directory)
    await user.type(directory, '/tmp/ariaflow-test-dir')
    await user.tab()
    expect(await screen.findByText(/download location updated/i)).toBeInTheDocument()
    expect(screen.getByText(/\/tmp\/ariaflow-test-dir/)).toBeInTheDocument()
  })
})
