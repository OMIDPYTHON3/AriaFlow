# AriaFlow

A professional, local-first download manager for [aria2](https://aria2.github.io/), built with React, TypeScript, and Vite. AriaFlow talks directly to the aria2 JSON-RPC API over HTTP and WebSocket, so you can manage an existing aria2 daemon without a Docker container or an extra backend.

## Screenshots

![AriaFlow overview with live bandwidth and queue controls](docs/screenshots/overview.png)

![AriaFlow downloads list with filters, search, and bulk actions](docs/screenshots/downloads.png)

## Features

- **Real aria2 integration** using the documented JSON-RPC API. No mock data or placeholder controls.
- **Live updates** over WebSocket, with automatic HTTP polling fallback and exponential reconnect handling.
- **Complete download control**: add HTTP/HTTPS/FTP/SFTP/magnet links, torrents, and Metalink files; pause, resume, force start, retry, remove, and clear results.
- **Multiple URLs per task** as mirrors, or add each URL as a separate task.
- **Queue management** with aria2 queue positions, move to top/up/down/bottom, global concurrency, and pause/resume all.
- **Scheduling** that adds a task paused and starts it at the chosen time while AriaFlow is open. Overdue tasks start when the app is reopened.
- **Batch actions** for selected downloads and history entries.
- **Import/export download lists** as AriaFlow JSON, foreign JSON URL lists, or plain URL text.
- **Real-time telemetry**: overall and per-download speed, upload speed, progress, ETA, connections, seeders, and a live bandwidth graph.
- **Advanced options** for connections, split, speed limits, retries, timeouts, headers, cookies, user agent, referer, HTTP auth, checksum, and BitTorrent seeding.
- **Torrent tooling**: file list and selection, peers, active servers, announce URLs, and BitTorrent metadata.
- **Details view** with files, peers, trackers/servers, live options, masked request headers, and per-download controls.
- **Professional UI**: dark theme by default, light theme, responsive layout, keyboard-friendly dialogs, and reduced-motion support.
- **Secrets stay out of the main settings record**: RPC secrets and HTTP passwords live in session storage unless you explicitly choose to remember them.

## Requirements

- Node.js 20+ (for development and build)
- aria2 1.36+ with JSON-RPC enabled
- A modern browser with `fetch`, `WebSocket`, and ES2022 support

## Quick start

### 1. Start aria2

```bash
aria2c \
  --enable-rpc \
  --rpc-listen-all=false \
  --rpc-listen-port=6800 \
  --rpc-secret=YOUR_SECRET \
  --rpc-allow-origin-all=true
```

`--rpc-allow-origin-all=true` is required when the AriaFlow page and aria2 are on different origins. `--rpc-listen-all=false` keeps the RPC on localhost. See [docs/ARIA2_SETUP.md](docs/ARIA2_SETUP.md) for a persistent configuration and remote-access safety notes.

### 2. Run AriaFlow

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. AriaFlow defaults to `http://127.0.0.1:6800/jsonrpc`.

### 3. Connect

Open **Settings → Connection**, enter:

- **RPC URL** - for example `http://127.0.0.1:6800/jsonrpc`
- **Secret token** - the value of `--rpc-secret`
- Optional HTTP Basic authentication if aria2 is behind a reverse proxy
- Optional WebSocket URL if you do not use the derived `ws://…/jsonrpc` endpoint

Use **Test connection**, then **Save connection**. The top bar and sidebar show the live connection state.

## Production build

```bash
npm run build
npm run preview
```

Deploy the `dist/` directory to any static host. AriaFlow uses hash-based routing (`/#/downloads`), so refreshing any in-app page does not require server rewrite rules or SPA fallback configuration.

Legacy path URLs from older builds (`/downloads`, `/settings`) are redirected to their hash equivalents at startup. That redirect can only run when the host serves `index.html` for the path; a server that returns a hard 404 before reaching the app still needs a fallback for those old bookmarks.

AriaFlow is a static frontend. The browser must be able to reach the aria2 RPC endpoint, and aria2 must allow the origin. There is no server-side component to proxy requests for you.

## Usage

### Adding downloads

Use **Add download** in the top bar. The dialog supports:

- HTTP, HTTPS, FTP, SFTP, and magnet URIs
- Multiple URLs as mirrors of one task, or separate tasks
- `.torrent` files with per-file selection
- Metalink files when the connected aria2 build reports Metalink support
- A destination directory on the aria2 host
- A custom output name for single tasks
- Optional scheduled start
- Advanced connection, HTTP, retry, timeout, and BitTorrent options

Aria2 writes files on its own host. A browser cannot browse or write to that filesystem, so directory fields are paths interpreted by aria2.

### Queue and scheduling

The **Queue** screen shows active, waiting, and paused tasks. aria2 has no separate numeric priority field: queue position is priority. AriaFlow uses `aria2.changePosition` to reorder items.

Scheduled tasks are added paused and stored in this browser. AriaFlow unpauses them when they are due. Because there is no background service, a schedule only starts on time while AriaFlow is open; an overdue task starts the next time you open it.

### Import and export

- **Export** creates a JSON list or a plain URL list from active, waiting, and optionally historical aria2 entries that still have source URLs.
- **Import** accepts AriaFlow JSON, another JSON list with `url`/`uri`/`uris`, or plain text URLs. Imported options are intentionally limited: only URLs and a chosen destination directory are used, so a download list cannot inject aria2 options such as `on-download-complete`.

### File selection

Torrent file selection is available when adding a `.torrent` and for paused torrents in the download details view. aria2 may reject runtime `select-file` changes; AriaFlow shows the daemon's actual error if it does.

### History

History is aria2's `tellStopped` result list. Clearing a result does not delete downloaded files. The number of retained results depends on aria2's own `max-download-result` and session configuration.

## Configuration

All settings are managed in the app:

| Section | What it controls |
| --- | --- |
| Connection | RPC URL, WebSocket, secret, HTTP Basic auth, timeout, remember-secret |
| Appearance | Theme, compact rows, motion, graph visibility, confirmations, clipboard detection, history filter |
| Download defaults | Destination, split, connections, speed limits, retries, timeouts, HTTP identity, BitTorrent defaults |
| Bandwidth | Runtime global download/upload limits and max concurrent downloads |
| Advanced | aria2 runtime facts, session save, app settings import/export, stored secrets, reset |

Connection and preference settings are stored in `localStorage`. RPC secrets and HTTP passwords use `sessionStorage` by default. Enabling **Remember secrets on this device** stores them in `localStorage` in plain text, which is only appropriate on a trusted device.

## Security notes

- Never expose aria2's RPC port directly to the internet. Bind it to localhost or a trusted network, use a strong secret, and put remote access behind TLS and authentication.
- AriaFlow masks passwords and sensitive headers in the UI. It never includes RPC secrets in exported settings or download lists.
- Any script running in the same origin, or anyone with access to the browser profile, can use stored connection settings. Treat the browser as the trust boundary.
- If you enter credentials into a shared machine, use session-only storage and clear secrets from **Settings → Advanced** when finished.
- Clipboard detection only reads the clipboard after the browser has already granted permission. Detected links are suggested, never added automatically.

## Troubleshooting

**"Cannot reach aria2"**
- Confirm aria2 is running and the RPC URL includes the correct port and path.
- Check that `rpc-allow-origin-all=true` is set when using a browser from another origin.
- If AriaFlow is served over HTTPS, it cannot call a plain HTTP RPC endpoint due to mixed-content blocking. Use HTTPS for both or serve AriaFlow locally.

**"aria2 rejected the secret token"**
- Compare the token with `--rpc-secret`. Tokens are case-sensitive.
- If a reverse proxy adds HTTP Basic auth, set those fields separately.

**WebSocket is not live**
AriaFlow falls back to polling automatically. Check the WebSocket URL, reverse-proxy upgrade headers, and whether the daemon permits WebSocket connections.

**The queue does not move**
aria2 only accepts `changePosition` for queued or paused downloads. Active transfers are already running.

**A scheduled download did not start**
Scheduled starts require AriaFlow to be open. Reopen the app and overdue tasks will start. aria2 must still know the paused GID.

## Development

```bash
npm run dev       # Vite dev server
npm run build     # TypeScript project build + production bundle
npm test          # unit, RPC integration, and UI integration tests
npm run preview   # preview dist/
```

The integration suites automatically use a locally installed `aria2c` and skip if it is not available. They start an isolated daemon with a temporary download directory, exercise the RPC client, and render the full UI against the daemon.

### Architecture

```text
src/
  components/
    downloads/    Add dialog, download row, import/export dialogs
    layout/       App shell, sidebar, top bar, mobile nav, banners
    ui/           Buttons, fields, modal, menus, chart, toasts
  context/
    Aria2Context      RPC client lifecycle, polling/WebSocket, download actions
    ScheduleContext   Browser-persisted scheduled starts
    SettingsContext   Preferences, secrets, theme
    ToastContext      Notifications
    UiContext         Add dialog and clipboard suggestions
  lib/
    aria2.ts      Typed JSON-RPC client and error mapping
    bencode.ts    Torrent metadata parser for file selection
    downloads.ts  Download metrics, names, filtering, sorting
    format.ts     Byte, speed, duration, and URL helpers
    options.ts    Safe aria2 option construction and masking
    settings.ts   Persistence with secret isolation
  pages/          Overview, Downloads, Details, Queue, History, Settings
  types/          aria2 and app settings contracts
```

AriaFlow has no application backend: `Aria2Client` is the boundary between the React app and the aria2 daemon.

## License

No license has been declared for this repository. All rights reserved by the repository owner unless a license is added.
