# aria2 setup for AriaFlow

AriaFlow connects to an existing aria2 daemon. This guide covers a safe local setup, a persistent service, and the CORS details a browser needs.

## 1. Install aria2

```bash
# Debian / Ubuntu
sudo apt update && sudo apt install aria2

# Fedora
sudo dnf install aria2

# macOS
brew install aria2
```

Verify the build:

```bash
aria2c --version
```

AriaFlow needs JSON-RPC, HTTP, and WebSocket support. BitTorrent, Metalink, and SFTP are optional aria2 build features; AriaFlow checks the daemon's reported capabilities where it matters.

## 2. Minimal foreground setup

```bash
mkdir -p ~/Downloads/aria2
aria2c \
  --enable-rpc \
  --rpc-listen-all=false \
  --rpc-listen-port=6800 \
  --rpc-secret="$(openssl rand -hex 32)" \
  --rpc-allow-origin-all=true \
  --dir="$HOME/Downloads/aria2"
```

Copy the generated secret into **Settings → Connection** in AriaFlow. If you want a known token, replace the command substitution with your own long random value. Do not reuse a password.

Key options:

| Option | Purpose |
| --- | --- |
| `--enable-rpc` | Starts the JSON-RPC/WebSocket listener |
| `--rpc-listen-all=false` | Listens on loopback only (safer) |
| `--rpc-listen-port=6800` | RPC port; AriaFlow defaults to this |
| `--rpc-secret=…` | Required token for every RPC method |
| `--rpc-allow-origin-all=true` | Allows browser cross-origin calls |
| `--dir=…` | Default output directory on the aria2 host |

## 3. Persistent configuration

Create `~/.config/aria2/aria2.conf`:

```conf
enable-rpc=true
rpc-listen-all=false
rpc-listen-port=6800
rpc-secret=REPLACE_WITH_A_LONG_RANDOM_SECRET
rpc-allow-origin-all=true

dir=/home/your-user/Downloads/aria2
continue=true
max-concurrent-downloads=5
max-connection-per-server=8
split=8
min-split-size=1M
file-allocation=falloc

save-session=/home/your-user/.config/aria2/aria2.session
save-session-interval=30
input-file=/home/your-user/.config/aria2/aria2.session
force-save=true
max-download-result=500
```

A template is available at [aria2.conf.example](aria2.conf.example).

Create the session files:

```bash
mkdir -p ~/.config/aria2
touch ~/.config/aria2/aria2.session
aria2c --conf-path="$HOME/.config/aria2/aria2.conf"
```

## 4. Run as a user service

Create `~/.config/systemd/user/aria2.service`:

```ini
[Unit]
Description=aria2 download daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/aria2c --conf-path=%h/.config/aria2/aria2.conf
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now aria2
systemctl --user status aria2
```

Use a system service instead if aria2 should run without your login session.

## 5. Why CORS matters

A browser treats `http://127.0.0.1:5173` (the Vite app) and `http://127.0.0.1:6800` (aria2) as different origins even though both are localhost. The browser will block the RPC response unless aria2 allows the origin. `--rpc-allow-origin-all=true` makes aria2 return permissive CORS headers.

AriaFlow sends JSON-RPC POST requests. If a reverse proxy sits in front of aria2, it must forward `POST`, `OPTIONS`, the `Content-Type` header, and any `Authorization` header you configure. For WebSockets it must also forward the HTTP Upgrade headers.

If AriaFlow is served over HTTPS, a plain `http://` RPC URL will be blocked as mixed content. Use HTTPS/WSS for both sides, or run AriaFlow locally over HTTP.

## 6. Remote access

Do not publish port 6800 directly. If you need RPC access from another device:

1. Keep aria2 bound to a private interface or localhost.
2. Put a TLS reverse proxy in front of it.
3. Require authentication at the proxy (in addition to aria2's secret).
4. Restrict the allowed origins or network with firewall rules.
5. Enter the proxy URL and HTTP Basic credentials in AriaFlow's connection settings.

Minimal nginx location:

```nginx
location /aria2/ {
    auth_basic "aria2";
    auth_basic_user_file /etc/nginx/.htpasswd;
    proxy_pass http://127.0.0.1:6800/jsonrpc;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
}
```

Then use `https://your-host/aria2/` as the RPC URL. Use the `wss://your-host/aria2/` WebSocket URL if the proxy preserves upgrades; otherwise AriaFlow falls back to polling.

## 7. Session and history behavior

aria2's `max-download-result` bounds how many completed, failed, and removed results remain available. AriaFlow's History page shows what aria2 retains. If you clear results in AriaFlow, downloaded files remain on disk.

Saving a session (`aria2.saveSession()` from AriaFlow's Settings or the Queue menu) writes the current session file. Scheduled downloads are added paused, so they can survive a daemon restart if the session is saved and restored.

## 8. Verifying the RPC endpoint

```bash
curl -s http://127.0.0.1:6800/jsonrpc \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":"check","method":"aria2.getVersion","params":["token:YOUR_SECRET"]}'
```

A successful response contains the aria2 version and enabled features. If this works from the shell but not from the browser, the problem is almost always CORS, mixed content, or an HTTPS/HTTP mismatch.
