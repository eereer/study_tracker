# Semester OS (`study_tracker`)

A standalone, full-stack personal academic & pre-med command center built with zero-dependency **Node.js 24 + `node:sqlite`** on the backend and **React 19 + Vite 6 + custom CSS variables** on the frontend.

> **Companion Brightspace Browser Extension:** [`study_tracker_extension`](https://github.com/eereer/study_tracker_extension) (Chrome, Edge, Brave, and Firefox MV3)
>
> *Note: This project is vibecoded.*

---

## Core Features

1. **48-Hour Buffer Engine & Assignments**
   - Automatically calculates `personal_due_date = official_due_date - 48 hours` for every manual or Brightspace-synced item.
   - Displays your personal deadline prominently as the primary target, with the official deadline shown subtly underneath.
   - Non-destructive Brightspace upsert on `(user_id, uid)`: updates shifted due dates without duplicating items or overwriting completion status or notes.
2. **Self To-Do List**
   - Personal task list (`todos` table) with priority (`high` / `medium` / `low`), category (`personal`, `academics`, `pre-med`, `errands`, `health`), optional due dates, notes, dashboard quick-add widget, and one-click clear completed.
3. **80% Consistency Tracker**
   - Dashboard gauges + 6-week bar chart tracking weekly % of assignments completed on or before `personal_due_date` and weekly lecture previews completed, plotted against a visual **80% target line**.
4. **Sunday Preview Ritual**
   - Dedicated 7–10 day upcoming view with a per-item **Pre-Lecture Notes & Office Hours Questions** box, a **Preview Completed** toggle, and quick lecture topic creation.
5. **Restorative Boundary Timer & Tangent Parking Lot**
   - Countdown timer for revising completed work that **locks at `00:00`** (with audio alert and session logging) to prevent over-refining.
   - Global **Tangent Parking Lot** slide-over drawer accessible from every view to dump curiosity/research tangents and review them later.
6. **Week-10 Countdown & Pre-Med / LHC Tracker**
   - Week-10 cutoff countdown banner, **20 LHC volunteering hours** tracker (`2–3 hrs/week` pace calculation), **2+ RSO/LHC events per month** breakdown, **Career Services resume review** milestone, and an **Advising Questions Log**.

---

## Tech Stack & Isolation

- **Backend (`server/`):** Native Node 24 built-ins only (`node:http`, `node:sqlite` `DatabaseSync` in `WAL` mode with `foreign_keys = ON`, `node:crypto`, `node:fs`, `node:path`). Zero Express/Fastify dependencies.
- **Frontend (`src/`):** React 19, Vite 6, `lucide-react`, custom handcrafted CSS with light/dark theme toggle (`localStorage` key `semester-os:v1`).
- **Auth & Security:**
  - Salted `scrypt` password hashing with optional `PASSWORD_PEPPER`.
  - Opaque DB-backed session cookies (`semester_os_session`, `HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`, plus `Secure` in production).
  - CSRF header `X-Requested-With: SemesterOSApp` required on state-changing `/api/*` routes.
  - Personal **Sync API Key** (`sos_...`, stored SHA-256 hashed in SQLite) for `POST /api/sync/brightspace` via `Authorization: Bearer <api_key>`.
- **Ports & Storage:**
  - Local dev: Vite on `5174` (proxying `/api` → `http://localhost:3002`), Node API on `3002`, SQLite at `./data/semester-os.db`.
  - Production Docker: container `semester-os` bound to `127.0.0.1:3002:3002`, named volume `semester_os_data:/data`, `DB_PATH=/data/semester-os.db`.

---

## Local Development

**Requirements:** Node.js v24+ and `npm`

```bash
npm install
npm run dev
```

Open `http://localhost:5174` in your browser.

### Scripts

```bash
npm run typecheck   # Typecheck client, tests, and server
npm run test        # Run Vitest unit + integration tests
npm run build       # Build dist/, dist-server/, and extension/dist/
npm start           # Run compiled production server (node dist-server/index.js)
```

---

## Production Deployment (Hetzner VPS + Docker + Caddy + Cloudflare)

### 1. Cloudflare DNS
1. Add an **A** record for your subdomain (e.g. `semester` → your Hetzner VPS IPv4).
2. Set Proxy status to **DNS only (gray cloud)** so Caddy can issue TLS certs cleanly *(or if **Proxied / orange cloud**, set **SSL/TLS → Overview** to **Full (strict)**)*.

### 2. Server Setup (`/opt/semester-os`)
```bash
sudo mkdir -p /opt/semester-os && sudo chown "$USER":"$USER" /opt/semester-os
git clone https://github.com/eereer/study_tracker.git /opt/semester-os
cd /opt/semester-os

cp .env.example .env
openssl rand -hex 32   # copy output and set PASSWORD_PEPPER= in .env
nano .env

docker compose up -d --build
curl -fsS http://127.0.0.1:3002/api/health
```

### 3. Caddyfile Reverse Proxy
Add this block to `/etc/caddy/Caddyfile`:

```caddyfile
semester.yourdomain.com {
	encode gzip zstd

	reverse_proxy 127.0.0.1:3002 {
		header_up X-Forwarded-Proto {scheme}
		header_up X-Real-IP {remote_host}
	}
}
```

Reload Caddy:
```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

### 4. Create Account & Lock Registration
1. Visit your HTTPS domain and create your personal account.
2. Disable public signup in `/opt/semester-os/.env`:
   ```bash
   sed -i 's/ALLOW_REGISTRATION=true/ALLOW_REGISTRATION=false/' /opt/semester-os/.env
   cd /opt/semester-os && docker compose up -d
   ```

### 5. Updating Later
```bash
cd /opt/semester-os
git pull
docker compose up -d --build
```
*(Your SQLite database lives in the named volume `semester_os_data:/data`, so rebuilding preserves all data.)*

### 6. Connecting the Browser Extension
1. Install the extension from [`study_tracker_extension`](https://github.com/eereer/study_tracker_extension).
2. In Semester OS, open **Settings & Sync** → click **Generate API Key** and copy your `sos_...` key.
3. Paste your `https://...` Server URL and `sos_...` key into the extension popup, click **Save Settings**, open a logged-in Brightspace tab, and click **Sync Brightspace Now**.
