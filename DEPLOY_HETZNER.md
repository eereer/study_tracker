# Deploying Semester OS on Hetzner VPS (`/opt/semester-os`)

Semester OS runs completely isolated on `127.0.0.1:3002` with its own container (`semester-os`) and named Docker volume (`semester_os_data:/data`), so it will not conflict with any existing app on your VPS.

## 1. Initial Server Setup

```bash
sudo mkdir -p /opt/semester-os
sudo chown "$USER":"$USER" /opt/semester-os
# Copy or clone the repo into /opt/semester-os
cd /opt/semester-os

cp .env.example .env
# Generate a strong random PASSWORD_PEPPER:
openssl rand -hex 32
# Paste it into .env for PASSWORD_PEPPER=...
```

## 2. Build & Start Container

```bash
cd /opt/semester-os
docker compose up -d --build
docker compose logs -f semester-os
```

Verify locally on the VPS:

```bash
curl -fsS http://127.0.0.1:3002/api/health
```

## 3. Caddyfile Block

Add this site block to `/etc/caddy/Caddyfile` (replace `semester.yourdomain.com` with your subdomain):

```caddyfile
semester.yourdomain.com {
	encode gzip zstd

	reverse_proxy 127.0.0.1:3002 {
		header_up X-Forwarded-Proto {scheme}
		header_up X-Real-IP {remote_host}
	}
}
```

Reload Caddy cleanly without affecting existing sites:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

## 4. Lock Public Signup (Recommended)

1. Open `https://semester.yourdomain.com` and create your personal account.
2. In `/opt/semester-os/.env`, set:
   ```env
   ALLOW_REGISTRATION=false
   ```
3. Recreate the container:
   ```bash
   cd /opt/semester-os && docker compose up -d
   ```

## 5. SQLite Backup

Back up `/data/semester-os.db` safely using SQLite's online backup or stopping briefly:

```bash
docker run --rm -v semester_os_data:/data -v "$PWD":/backup alpine \
  tar czf "/backup/semester-os-db-$(date +%F).tar.gz" -C /data .
```

## 6. Companion Extension Setup (`extension/`)

Run `npm run build:extension` locally to generate both MV3 targets:

- **Chrome / Edge / Brave:** Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `extension/dist/chrome`.
- **Firefox:** Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on...**, and select `extension/dist/firefox/manifest.json` (or package `extension/dist/firefox/` for self-distribution).
- In Semester OS -> **Settings & Sync**, generate a **Sync API Key**, paste your Server URL (`https://semester.yourdomain.com` or `http://localhost:3002`) and API Key into the extension popup, open WMU Elearning (Brightspace), and click **Sync Brightspace Now**.
