<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./public/logo-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./public/logo-light.png" />
  <img alt="TravelBuff" src="./public/logo-dark.png" width="320" />
</picture>

### Self-Hosted, Offline-First Personal Travel Operating System

Organize destinations, map your global footprint, plan multi-day itineraries, split multi-currency budgets, and travel completely offline — with zero mandatory third-party API keys.

[![Version](https://img.shields.io/badge/version-v8.3.0-7c3aed?style=flat-square)](./CHANGELOG.md)
[![Docker Pulls](https://img.shields.io/docker/pulls/abhishekkharvadi/travelbuff?style=flat-square&logo=docker&logoColor=white)](https://hub.docker.com/r/abhishekkharvadi/travelbuff)
[![Docker Image Size](https://img.shields.io/docker/image-size/abhishekkharvadi/travelbuff/latest?style=flat-square&logo=docker&logoColor=white)](https://hub.docker.com/r/abhishekkharvadi/travelbuff)
[![Architectures](https://img.shields.io/badge/arch-amd64%20%7C%20arm64-2563eb?style=flat-square)](https://hub.docker.com/r/abhishekkharvadi/travelbuff)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.13.0-10b981?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Website](https://img.shields.io/badge/website-travelbuff.app-06b6d4?style=flat-square)](https://travelbuff.app)

[Website](https://travelbuff.app) · [Online Docs](https://travelbuff.app/#docs) · [Full Documentation](./documentation.md) · [Docker Hub](https://hub.docker.com/r/abhishekkharvadi/travelbuff) · [Changelog](./CHANGELOG.md)

<br />

<img src="./public/hero-home.png" alt="TravelBuff Home Command Center" width="100%" />

</div>

---

## Why TravelBuff?

Most travel planners break the moment you board a flight, enter a subway, or roam without mobile data — and lock your personal history inside proprietary clouds. **TravelBuff** is built from the ground up for self-hosters and frequent travelers:

- **Instant-First, Offline-First Architecture**: Active trips, itineraries, cached Open-Meteo weather, offline reservation vouchers, interactive packing checklists, expenses, and notes are stored locally in IndexedDB (`Dexie.js`). Self-hosted variable `Inter`/`Outfit` fonts, build-time Brotli/Gzip pre-compression, Option 2A Cache-First HTML Shell (`< 5 ms` load with `"Update ready · Reload"` detection), and pre-cached `HomePage` + `TripMode` chunks eliminate external startup CDN calls and keep Trip Mode offline-ready from first install. Changes apply instantaneously and sync automatically across devices over resilient WebSockets (`/api/ws`) once back online.
- **Zero Mandatory API Keys**: Ships out of the box with bundled keyless **OpenStreetMap / Leaflet** maps, a self-hosted **Natural Earth 110m** interactive vector World Atlas, zero-key **Open-Meteo** weather forecasts, and zero-key **Live FX** rates (Frankfurter/ECB + 160+ currency fallback).
- **Single-File SQLite Storage**: Powered by Node.js's built-in `node:sqlite` driver (`Node.js >= 22.13.0`) with zero native C++ build dependencies — easy to run, back up, and migrate.
- **Self-Hosted Ecosystem Native**: Integrates cleanly with **Immich**, **OwnTracks** (Push Webhook & Recorder Pull), **Ollama** / local LLMs, and **native SMTP** email delivery.

---

## Core Features

### 🏠 Home Command Center & Global `⌘K` Command Palette
- **Universal Command Palette (`⌘K` / `Ctrl+K`)**: Accessible across Planning Mode (`Home`, `Atlas`, `Trips`, `Locations`, `Collections`, `Settings`) to jump across Trips, Locations, Places, Bookings, Trip Notes & Checklists, Collections, Saved Guides, 195+ World Atlas countries, and Quick Actions (`Switch to Trip Mode`, `Log Expense`, `Toggle Theme`, `Import`).
- **Needs Attention Action Inbox & Full-View Modal**: Unified Home card, global `🔔` navbar bell (unwrapped full-width rows on desktop and mobile), and full-view **`View all`** Notifications modal with category filters (`All`, `Check-Ins`, `Overdue Trips`, `Trip Gaps`, `Imports`) tracking overdue trips, incomplete itinerary readiness, pending AI imports, and OwnTracks check-in hints — with synced **Snooze**, **Ignore**, and **Restore** controls.
- **Dual-Context Weather**: Displays current-location weather (privacy-first from OwnTracks or your default home address) alongside auto-deduplicated destination forecasts via zero-key **Open-Meteo**.

### 🌍 Interactive World Atlas & Verifiable Passport
- **Self-Hosted Natural Earth 110m Vector Map**: Switch instantly between **Obsidian** and **Editorial** map styles with a collapsible Explorer / Continents / Country Inspector right panel and clickable microstate pins.
- **4-State Country Tracking**: Automatically maps **Visited**, **Lived**, **Planned**, and **Transit** countries from your Locations, Trips, optional OwnTracks GPS trails, and manual **Quick-Stamp Checklist** overrides.
- **Milestones & Exports**: Track UN Continent Progress (6 inhabited continents / 195 countries), **Travel DNA**, **Corners of the Earth** cardinal extremes, **20 Verifiable Passport Stamps**, Vector ↔ Live GPS Leaflet map toggle, and Retina **PNG Snapshot** export.

### 🗺️ Locations, Folders & Smart Collections
- **Hierarchical Destination Library**: Organize spots inside nested folders (e.g., *Europe → Italy → Rome*) with drag-and-drop organization, global multi-factor duplicate detection, custom tags, categories, and automatic scenic Wikipedia/Wikimedia cover fetching.
- **Editorial `4:3` Glass Cards & Smooth Animated Covers**: Unified photo-led galleries with GPU-composited crossfade slideshows, sticky left filter sidebars, 3-tab detail views (`Places` / `Sub-Locations`, `Notes & Photos`, `History`), read-first expandable notes, and 1-click duplicate-safe **`+ Add to Trip`**.
- **Manual & Rule-Based Auto-Group Collections**: Build curated lists manually or dynamically combine Tag, Location, and Category rules (`OR`, `AND`, and Advanced Groups) with custom cover pickers.

### ✈️ Trip Planning, Route Optimization & Collaboration
- **Hybrid 6-Tab Trip Workspace**: Scroll-away Cinematic Cover Hero over `Overview` (Executive Bento Dashboard + *Planned vs. Left to Plan* Readiness Checklist), `Itinerary` (60/40 Split-Screen with synchronized Co-Pilot Map), `Reservations`, `Budget & Split`, `Map` (Planned vs. Actual GPS telemetry), and `Media & Notes`.
- **3-Column Planning Workspace**: Drag places and folders straight onto daily timelines with chronological `1, 2, 3` map pins, automatic 5-tier **Day Pace** badges (`Open` → `Packed`), free 1-click **`✨ Optimize Order`** route optimization with Undo, and **Automatic Date Propagation** when shifting or shortening trips.
- **Live Collaborative & Public Read-Only Trip Sharing**: Share trips with other users on your TravelBuff instance (`View-Only` or `Co-Editor`) with real-time WebSocket updates, isolated personal libraries, and 1-click trip cloning — or generate revocable, privacy-sanitized **Public Read-Only Links (`#/share/<token>`)** (no account required; strict server-side allowlist stripping expenses, splits, confirmation numbers, PDFs, GPS tracks, and home addresses, with opt-in weather/notes/bookings toggles and expiry presets).
- **Editorial Print / PDF Itinerary Dossiers & Portable Backups**: Print magazine-grade light-paper PDF dossiers across both Trip Plans and Public Views featuring an offline inline SVG QR code (`SCAN FOR LIVE VIEW`), auto-expanded stop details and checklists, repeating-header bookings tables, and portable `.json` trip export/import.

### 📱 3-Pill Offline Mobile Trip Mode (PWA)
- **Built for the Road**: Installable iOS and Android Progressive Web App with a clean 3-tab mobile layout — **`Today`** (Hero Day Header, cached offline weather, unnumbered stops, thumb-friendly `Navigate` & `✓ Visited` buttons, 2 km Nearby Food finder, Trail Map), **`Tickets & Budget`** (pinned offline vouchers, budget bar, offline-first **`Day's Transactions`** list with day switcher & receipt preview, live/historical Exchange Rates, collapsible group splits, quick expense logging), and **`Notes`** (with clear inline validation).
- **Always-on-Top Offline Checklists**: Standard markdown task lists (`- [ ]` / `- [x]`) render as interactive checklists with live progress bars, `All` / `Remaining` filters, inline `+ Add item`, and 5 starter packing templates that smartly merge deduplicated items.
- **Date-Aware Trip Notes**: Pin notes to specific trip days — or let TravelBuff auto-detect day/date references — so relevant reminders surface automatically on `Today` completely offline.

### 💰 Multi-Currency Budgets & Pairwise Expense Splitting
- **160+ Official ISO Currencies & 1-Click Live FX**: Searchable currency combobox with pinned major currencies, zero-key **1-Click Live Exchange Rate Refresh** on active editable International trips (Frankfurter/ECB + 160+ currency fallback, automatically locked once Completed or past End Date while preserving last fetched rates & exact timestamps), manual in-place overrides, planned vs. actual tracking, and receipt uploads.
- **Group Splits & "Who Owes Whom"**: Support equal N-way splits, personal expenses, and 100% on-behalf reimbursements with bilateral pairwise debt netting and structured **3-section CSV exports**.

### 🤖 Optional Travel AI Concierge & Smart Guide Importer
- **Bring Your Own Provider**: Supports **Gemini**, **OpenAI**, **Claude**, **Ollama (Self-Hosted)**, **DeepSeek**, **Groq**, **OpenRouter**, or custom OpenAI-compatible endpoints (completely optional — every core feature works without AI).
- **15-Day Pre-Decided Auto AI Routing**: Choose between *Balanced*, *Ultra-Fast*, *Fast & Capable*, and *Max Quality* profiles with automatic minimal thinking, cross-tier failover, a 3-stage travel guardrail funnel, 4-layer place grounding (`Google Places` / opt-in `Gemini Maps Grounding` / `OSM Nominatim`), Inline Mini-Trip Builder, and Hybrid Destination News (AI summary + live Google News RSS).
- **Web & Document Guide Ingestion**: Extract structured locations and itineraries from travel blogs, web pages, PDFs, Word `.docx` files, and images via `parse5`, **Playwright**, **Jina Reader**, **Firecrawl**, `pdf-parse`/`pdf2md`, `mammoth`, and **Tesseract.js** OCR.

### 📸 Self-Hosted Integrations & Multi-User Administration
- **Immich**: Link photo albums to trips and destinations (preserving multi-album visit history), display recognized face avatars for travelers, and browse *"On This Day"* memories on Home.
- **OwnTracks GPS Tracking**: Supports Direct Webhook (Push) and **OwnTracks Recorder** (Pull with configurable server-side **Auto-Pull Cadence** from `1h` to `7d`), Planned vs. Actual trip GPS trail overlays, Global Travel Footprint, and **1-Tap Auto-Check-In Hints** (`≥ 15 min` within `150m` of planned stops or saved Library Places, excluding Home/Work addresses).
- **Optional Google Maps**: Enable Maps JS, Routes API (`Route.computeRoutes()`), Places, and Geocoding with automatic silent fallback to OpenStreetMap/Leaflet.
- **Native SMTP & Admin Controls**: Zero-dependency SMTP client for HTML itinerary emails, settlement emails, share invitations, countdown reminders, and self-service 6-digit password recovery — plus full multi-user management and chunked JSON **Backup & Restore**.

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <img src="./public/hero-atlas.png" alt="Interactive World Atlas & Passport" />
      <p align="center"><em>Interactive World Atlas (Editorial Mode) & Passport Progress</em></p>
    </td>
    <td width="50%">
      <img src="./public/hero-planner.png" alt="3-Column Trip Planning Workspace" />
      <p align="center"><em>3-Column Planning Workspace with Synchronized Map & Day Pace</em></p>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="./public/feature-library.png" alt="Locations & Regions Gallery" />
      <p align="center"><em>Locations & Regions — 4:3 Editorial Glass Cards & Sticky Left Filter Sidebar</em></p>
    </td>
  </tr>
</table>

---

## Quick Start

### Option 1: Docker Compose (Recommended)

Create a `docker-compose.yml` file:

```yaml
services:
  travelbuff:
    image: abhishekkharvadi/travelbuff:latest
    container_name: travelbuff
    restart: unless-stopped
    ports:
      - "5000:5000"
    environment:
      - PORT=5000
      - DATABASE_DIR=/data
      - UPLOADS_DIR=/data/uploads
      # Optional: auto-generated and persisted in SQLite if omitted
      # - JWT_SECRET=change_this_to_a_long_random_secret
      # Optional: set to true to disable anonymous telemetry
      # - DISABLE_TELEMETRY=false
    volumes:
      - travelbuff_data:/data
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 15s

volumes:
  travelbuff_data:
```

Start the container:

```bash
docker compose up -d
```

Open **`http://localhost:5000`** in your browser. The **first user account registered** is automatically granted **Admin** privileges.

### Option 2: Docker CLI

```bash
docker run -d \
  --name travelbuff \
  --restart unless-stopped \
  -p 5000:5000 \
  -e PORT=5000 \
  -e DATABASE_DIR=/data \
  -e UPLOADS_DIR=/data/uploads \
  -v travelbuff_data:/data \
  abhishekkharvadi/travelbuff:latest
```

### Option 3: Local / Bare Metal (Node.js)

Requires **Node.js `>= 22.13.0`** (Node 22 LTS or Node 24 LTS recommended for built-in `node:sqlite`).

```bash
git clone https://github.com/abhishekkharvadi/TravelBuff.git
cd TravelBuff
npm install
cp .env.example .env
```

Edit `.env` as needed, then run:

- **Development mode** (Vite UI on `:3000` + API on `:3001`):
  ```bash
  npm run dev
  ```
- **Production build & start** (serves built SPA + API on `:3000`, or pass your `.env` with `node --env-file=.env server.js`):
  ```bash
  npm run build
  npm start
  ```

---

## Configuration

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` (`5000` in Docker) | HTTP & WebSocket server port. |
| `JWT_SECRET` | *Auto-generated* | **Optional.** If omitted, TravelBuff generates a secure 64-character secret and persists it in SQLite (`app_config`) so sessions survive restarts and updates. |
| `DATABASE_DIR` | `./data` (`/data` in Docker) | Directory where the SQLite database (`travelbuff.db`) is stored. |
| `UPLOADS_DIR` | `./data/uploads` (`/data/uploads` in Docker) | Directory for uploaded cover photos, receipts, and reservation documents. |
| `DISABLE_TELEMETRY` | `false` | Set to `true` to disable anonymous instance telemetry completely (also toggleable under **Settings → System**). |

<details>
<summary><strong>Advanced / Optional Environment Variables</strong></summary>

| Variable | Default | Description |
| :--- | :--- | :--- |
| `CHROMIUM_PATH` | *Auto-detected* | Custom Chromium executable path for Playwright web-guide scraping (auto-detects `/usr/bin/chromium` and `/usr/bin/chromium-browser`). |
| `WS_HEARTBEAT_INTERVAL_MS` | `30000` | Server WebSocket ping/pong keep-alive interval in milliseconds. |
| `GOOGLE_MAPS_API_KEY` | *(unset)* | Optional server-side fallback key; normally configured per-user inside **Settings → Integrations & AI**. |

</details>

### Volumes & Data Persistence

| Container Path | Purpose |
| :--- | :--- |
| `/data` | Persists `travelbuff.db` (SQLite database) and `/data/uploads` (photos, receipts, vouchers). |

> [!TIP]
> Mounting a single volume to `/data` (or a host bind mount like `./data:/data`) persists both your database and uploaded media automatically when `UPLOADS_DIR=/data/uploads`. If you prefer storing media on a separate disk or NAS share, you can mount a second volume at `/data/uploads`.

---

## Reverse Proxy & WebSocket Support

TravelBuff uses WebSockets (`/api/ws`) for real-time cross-device sync. Ensure your reverse proxy forwards WebSocket upgrade headers and allows larger request bodies for media uploads and JSON backups.

<details>
<summary><strong>Nginx Example</strong></summary>

```nginx
server {
    listen 80;
    server_name travel.yourdomain.com;

    client_max_body_size 500M;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

</details>

<details>
<summary><strong>Caddy Example</strong></summary>

```caddyfile
travel.yourdomain.com {
    reverse_proxy 127.0.0.1:5000
}
```

*(Caddy automatically handles HTTPS and WebSocket upgrades.)*

</details>

---

## Mobile App (PWA) Setup

TravelBuff works as a standalone offline-capable mobile app without an app store:

- **iOS (Safari)**: Open your TravelBuff URL → tap **Share** → **Add to Home Screen**.
- **Android (Chrome)**: Open your TravelBuff URL → tap the **⋮ menu** → **Install App** / **Add to Home Screen**.

Before a flight or offline trip, open your active journey in **Trip Mode** once while online so your itinerary, vouchers, checklists, notes, and Open-Meteo weather cache locally.

---

## Backup, Restore & Upgrading

- **In-App JSON Backup & Restore**: Go to **Settings → Backup & Restore** to download a single JSON archive of your locations, places, collections, trips, public trip share links, expenses, notes (including checklists & `note_date` pins), World Atlas stamps, notification preferences, OwnTracks auto-pull/check-in settings, and uploaded media. *(Private API keys for AI, Immich, and Google Maps are intentionally excluded from backup files for security.)*
- **Volume Backups**: Back up the `/data` volume directly to capture `travelbuff.db` and all uploaded attachments in one snapshot.
- **Upgrading Docker**:
  ```bash
  docker compose pull && docker compose up -d
  ```
  SQLite schema migrations run automatically on startup, and user sessions remain logged in.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 7 (Brotli/Gzip pre-compression), Self-hosted `Inter`/`Outfit` WOFF2 Fonts, Lucide Icons, Bundled Leaflet (OpenStreetMap), Natural Earth 110m Vector Atlas |
| **Offline & Sync** | Dexie.js (IndexedDB), Option 2A Cache-First PWA Service Worker (`precache-manifest.json` for `HomePage` + `TripMode`), WebSockets (`ws`) |
| **Backend** | Node.js `>= 22.13.0` (ESM), Express 4, Built-in `node:sqlite`, JWT & `bcryptjs`, Multer |
| **Ingestion & OCR** | `parse5`, Playwright, Jina Reader, Firecrawl, `pdf-parse`, `pdf2md`, `mammoth`, Tesseract.js |

---

## Privacy, Telemetry & Documentation

- **Documentation**: Browse the hosted guide at **[travelbuff.app/#docs](https://travelbuff.app/#docs)** or read [documentation.md](./documentation.md) directly in this repository.
- **Privacy & Telemetry**: TravelBuff collects minimal, anonymous, cryptographic instance telemetry by default to help understand version adoption — **zero personal data, IP addresses, or travel details are ever collected**. Opt out anytime via `DISABLE_TELEMETRY=true` or **Settings → System → Telemetry**. Read the full [Privacy Policy](https://travelbuff.app/#privacy).
- **Feedback & Bug Reports**: Submit bug reports or feature requests directly inside the app (**Profile Menu → Send Feedback**) or via GitHub Issues.
