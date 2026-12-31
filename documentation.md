# TravelBuff Documentation

Welcome to the official documentation for **TravelBuff** — your personal travel organizer, trip companion, and itinerary planner designed to work seamlessly across all your devices, even when you're offline.

---

## 1. Overview & Features

### The TravelBuff Philosophy
TravelBuff is designed for travelers who value reliability, speed, and privacy. Traditional travel planners stop working when you lose internet connection in remote locations, subways, or during flights. TravelBuff solves this with an **Offline-First** approach:
* All your travel details are saved directly on your device (in browser IndexedDB storage).
* Any changes you make show up instantly without waiting for a server connection.
* When you reconnect to the internet, your changes automatically sync with your backend account via resilient WebSockets (with 30-second keep-alive heartbeats, an 8-second silent reconnect grace period, and revision-gated sync).
* Live updates automatically sync across your phone, tablet, and computer so all your devices stay up to date.

### Core Features
* **Instant-First Fast-Boot Architecture & Offline-Ready Shell**: Self-hosted variable `Inter` and `Outfit` fonts (zero third-party CDN calls on startup), build-time Brotli/Gzip pre-compressed bundles, synchronous session restoration, Option 2A Cache-First HTML Shell (`< 5 ms` load) with background update detection (`"Update ready · Reload"` pill), post-paint network deferral, and per-user Home instant snapshots.
* **Global `⌘K` Command Palette & Home Command Center (`#/home`)**: Press **`⌘K`** / **`Ctrl+K`** (or tap the top-bar `🔍` pill) from any Planning Mode page—Trips, Atlas, Locations, Collections, or Settings—for instant categorized search across Trips, Locations, Places, Bookings, Trip Notes/Checklists, Collections, Saved Guides, Countries, Tags, and Quick Actions (`Switch to Trip Mode`, `Log Expense`, `Toggle Theme`, `Import`), or hand off Travel AI & Destination News queries directly to Home's full actionable concierge (**15-Day Pre-Decided Auto AI Routing**, Inline Mini-Trip Builder, **4-Layer Place Grounding Cascade**, **"Near Me" Live Location Grounding**, hybrid AI + Google News RSS), paired with the Active Trip Spotlight, **Needs Attention Action Inbox** (full unwrapped rows in Home Card + global `🔔` Bell Popover + full-view **`View all`** Notifications modal with category filters, OwnTracks check-in hints, Snooze & Ignore), dual-context Open-Meteo weather, Mini World Atlas, and Immich "On This Day" memories.
* **Interactive World Atlas & Passport (`#/atlas`)**: Self-hosted Natural Earth 110m vector world map with edge-to-edge tightened `viewBox`, instant `Obsidian` | `Editorial` style toggle, collapsible permanent `350px` Explorer/Continents/Country Inspector right panel, automatic tracking of Visited, Lived, Planned, and Transit countries from Locations, Trips, OwnTracks GPS, and manual country stamps (`Quick-Stamp Checklist`), plus Vector ↔ Live GPS mode, PNG export, Continent Progress, Travel DNA, Corners of the Earth, and 20 verifiable Passport Stamps.
* **Refined Hierarchical Itineraries & Route Optimization**: Collapsible Two-Tier Hero Day Headers (`DAY # · Stay Location` + `Date`), quiet metadata whispers (Stay, Open-Meteo Weather, 5-tier Day Pace, distance), unnumbered journal reading on Specific Trip Plans, chronological `1, 2, 3` pin mapping + anchored `⚙ Setup` popovers in the 3-Column Planning Workspace, and free 1-click `✨ Optimize Order` with Undo.
* **Zero-Key Open-Meteo Weather (Online & Offline Trip Mode)**: Live 14-day forecasts, 5-year seasonal typical averages, and historical weather (`°C`/`°F` toggle in Settings), cached locally so Trip Mode shows Today's forecast offline.
* **Organized Folders, 3-Tab Location Detail & Smooth Animated Covers**: Group destinations, collections, and trips with GPU-composited 900ms crossfade + subtle Ken Burns drift transitions across Location Folders, auto-cover Collections, and auto-cover Trips cards (with static user-pinned covers and reduced-motion support). Opened Locations and Folders surface `Places`/`Sub-Locations`, `Notes & Photos`, and clickable `History` tabs immediately above the fold alongside read-first 5-line notes and duplicate-safe **`+ Add to Trip`**.
* **3-Pill Offline Mobile Trip Mode, Always-on-Top Checklists, Date-Aware Notes & OwnTracks Check-Ins**: Streamlined on-the-road companion organized into `Today`, `Tickets & Budget`, and `Notes` tabs with cold-start Service Worker pre-caching, offline-cached Open-Meteo weather, unnumbered stops, `44×44px` `Navigate` and `✓ Visited` buttons, 1-tap **OwnTracks Auto-Check-In Hints** (`≥ 15 min` within `150m` → surfaced in Trip Mode and global `🔔` Notifications → lights up World Atlas), **Date-Aware Trip Notes** highlighted automatically on `Today`, pinned offline vouchers, collapsible group splits, and **Interactive Offline Packing & Pre-Trip Checklists** pinned at the top with live progress bars and smart deduplicated template merging.
* **Visited Badges & Status Tracking**: Easily see where you've been with visual "Visited", "Partial", and "Not Visited" status indicators.
* **Interactive Maps & Numbered Routes**: View your spots on interactive maps with theme-aware SVG teardrop markers and clear step-by-step numbered route pins (`#1`, `#2`, `#3`...).
* **AI Trip Importer**: Automatically convert web articles, travel guides, or documents into structured travel plans with smart location details and geocoding.
* **Photo & Travel Companion Sync**: Connect with your self-hosted Immich photo library server to easily tag travel companions with recognized face photo avatars.
* **GPS Travel Log Import & Scheduled OwnTracks Sync**: Track real-world travel mileage via OwnTracks Direct Webhook (Push) or OwnTracks Recorder (Pull) with configurable server-side **Auto-Pull Cadence** (`Off`, `1h`–`7d`, defaulting to `Every 1 day`) and automatic timestamp deduplication.
* **Dynamic Multi-Currency Expense Tracker & 1-Click Live FX**: Log expenses in any of 160+ official ISO world currencies with instant searchable currency lookup, pinned popular currencies, zero-API-key **1-Click Live Exchange Rate Refresh** on active editable International trips (preserving historical fetched rates and timestamps automatically once Completed or past End Date), manual custom exchange rate overrides, and pairwise group split settlements.
* **Public Read-Only Trip Links & Editorial Print / PDF Dossiers**: Generate revocable, privacy-sanitized `#/share/<token>` links to share itineraries without accounts, and print magazine-grade light-paper PDF dossiers with an offline inline SVG QR code, auto-expanded stop details and checklists, and crisp pagination.
* **Theme Customization**: Seamlessly toggle between Dark Mode, Light Mode, and System Theme preferences.
* **Mobile-Friendly Progressive Web App (PWA)**: Installable standalone app optimized for smartphone screens, touch gestures, and pull-to-refresh navigation.

---

## 2. Setting Up TravelBuff

### Prerequisites Check (All Operating Systems)
Before setting up TravelBuff, ensure you have **Node.js** (version **22.13 or higher** — Node 22 LTS or Node 24 LTS recommended, required for Node's built-in `node:sqlite` driver) installed on your computer:
1. Open your terminal or Command Prompt.
2. Type `node -v` and press Enter.
3. If Node.js is installed, you will see a version number (such as `v22.14.0` or `v24.5.0`). If not, download and install Node.js from [nodejs.org](https://nodejs.org/).

---

### Step 1: Open the Project Folder
Open your command line tool and navigate to where you downloaded or extracted the TravelBuff project files:

* **macOS / Linux**:
  Open the **Terminal** app and enter:
  ```bash
  cd ~/Downloads/TravelBuff
  ```
* **Windows**:
  Open **Command Prompt** or **PowerShell** and enter:
  ```cmd
  cd C:\Users\YourUsername\Downloads\TravelBuff
  ```
  *(Replace `YourUsername` and folder path with your actual directory location)*.

---

### Step 2: Install Required Packages
Download all the application components by running the install command in your terminal:

```bash
npm install
```
This process sets up all necessary libraries automatically.

---

### Step 3: Create & Configure Environment Settings (`.env`)
TravelBuff uses a configuration file named `.env` in the main folder to manage basic application settings.

#### 1. Example Configuration Template:
Create a file named `.env` in your project folder with the following settings:

```env
# Port number where TravelBuff backend API will run (Default: 5000 in production, 3001 in dev)
PORT=5000

# Secret phrase used to secure user accounts (persisted securely in SQLite database)
JWT_SECRET=my-travelbuff-secret-key-12345

# Folder path for storing uploaded photos, receipts, and booking documents
UPLOADS_DIR=./data/uploads
```

#### 2. How to create the `.env` file on your Operating System:

* **macOS / Linux**:
  Run this command in terminal to create and edit the file:
  ```bash
  touch .env
  nano .env
  ```
  Paste the configuration template above, press `Ctrl + O` to save, and `Ctrl + X` to exit.

* **Windows**:
  - In File Explorer, right-click inside your TravelBuff folder, select **New** -> **Text Document**, and name it `.env` (make sure to remove `.txt`).
  - *Alternatively*, in PowerShell run:
    ```powershell
    New-Item .env -ItemType File
    ```
  - Open `.env` in Notepad, paste the template above, and save.

---

### Step 4: Launch TravelBuff

You can choose to run TravelBuff interactively in your terminal, continuously in the background, or inside a Docker container.

#### Option A: Run Interactively (Foreground / Development Mode)
Use this option when testing or developing locally:

```bash
npm run dev
```
This starts the Vite development server (Port 3000) and the backend API server (Port 3001). Keep your terminal window open while using TravelBuff.

#### Option B: Run in the Background (Recommended for Continuous Host Use)
Use this option if you want TravelBuff to keep running in the background even when you close your terminal:

* **Cross-Platform Option (Using PM2 - Recommended for Windows, macOS, Linux)**:
  1. Install PM2 globally:
     ```bash
     npm install -g pm2
     ```
  2. Start TravelBuff in the background:
     ```bash
     pm2 start server.js --name travelbuff
     ```
  3. Useful PM2 commands:
     - View status: `pm2 status`
     - View live logs: `pm2 logs`
     - Stop application: `pm2 stop travelbuff`

* **macOS / Linux Native Background Option**:
  Run the app in the background using `nohup`:
  ```bash
  nohup npm start > app.log 2>&1 &
  ```

#### Option C: Deploying via Docker & Docker Compose (Recommended for Self-Hosting)

If you prefer using Docker or self-hosting on home servers (Unraid, Synology, Portainer, TrueNAS, or VPS), you can deploy TravelBuff using the official Docker image `abhishekkharvadi/travelbuff:latest`.

##### 1. Quick Start via Docker CLI:
Run this command in your terminal to start TravelBuff with persistent storage:

```bash
docker run -d \
  --name travelbuff \
  -p 5000:5000 \
  -e PORT=5000 \
  -e JWT_SECRET=your-secure-jwt-secret-here \
  -v travelbuff_data:/app/data \
  -v travelbuff_uploads:/app/data/uploads \
  --restart unless-stopped \
  abhishekkharvadi/travelbuff:latest
```

##### 2. Sample `docker-compose.yml` Configuration File:
Create a file named `docker-compose.yml` in any folder on your server:

```yaml
version: '3.8'

services:
  travelbuff:
    image: abhishekkharvadi/travelbuff:latest
    container_name: travelbuff
    restart: unless-stopped
    ports:
      - "5000:5000"
    environment:
      - PORT=5000
      - JWT_SECRET=change-this-to-a-secure-secret-key
      - UPLOADS_DIR=/app/data/uploads
    volumes:
      - travelbuff_data:/app/data
      - travelbuff_uploads:/app/data/uploads

volumes:
  travelbuff_data:
  travelbuff_uploads:
```

##### 3. Docker Compose Management Commands:
* **Start Container**: `docker compose up -d`
* **View Container Logs**: `docker compose logs -f`
* **Stop Container**: `docker compose down`

---

### Step 5: Open TravelBuff in Your Web Browser
Once launched, open your web browser (Chrome, Safari, Edge, Firefox, Brave) and navigate to:

```text
http://localhost:5000
```
*(Or `http://localhost:3000` when running `npm run dev`)*.

Welcome to TravelBuff! You can now start creating your travel folders, itineraries, and trip logs.

---

## 3. Home Command Center (`#/home`)

The **Home Command Center** is TravelBuff's calm starting workspace—giving you instant search across your entire travel library, quick navigation commands, contextual trip readiness alerts, live weather, and an optional travel-focused AI concierge. You can set your preferred **Default Landing Page** (`Home`, `Atlas`, `Trips`, `Locations`, or `Collections`) anytime under **Settings → General & Preferences**.

### Greeting Hero & Dual-Context Weather
* **Personal Display Header**: Greets you by time of day alongside a quiet ambient whisper summarizing your active or nearest upcoming trip readiness.
* **Privacy-First Current Location Weather**: Displays current-location weather powered by zero-key **Open-Meteo** resolved from your fresh OwnTracks GPS or saved default Home Address—never triggering unsolicited browser GPS permission popups.
* **Auto-Deduplicated Destination Weather**: Your Active or Upcoming Trip Spotlight shows live destination weather (or 5-year seasonal `Typical` averages for trips more than 14 days away), automatically hiding redundant duplicate readings when you are already within ~50 km of your destination.

### Global `⌘K` Command Palette & Centerpiece Universal Search
* **Works Across Planning Mode**: Press **`⌘K`** (macOS) or **`Ctrl+K`** (Windows/Linux)—or click the compact **`🔍`** search trigger in the top navbar—from **anywhere in Planning Mode** (intentionally hidden inside Trip Mode so the on-the-road header stays distraction-free). While online on `#/home`, the shortcut focuses Home's centerpiece search bar directly; on Trips, World Atlas, Locations, Collections, Settings, or offline Home, it opens the native modal **Command Palette** (`↑` / `↓`, `Enter`, `Esc`, and click-outside light dismiss).
* **Instant Relevance-First Local Library & Quick Jump**: Searches across Trips, Locations & Folders, Places of Visit, Reservations/Bookings, Trip Notes & Checklists, Collections, lazily fetched Saved Guides (online), Tags, and all 195+ World Atlas Countries—even when no AI provider is configured—ranking every category by relevance *before* slicing (accent/diacritic folding like `Zurich` → `Zürich`, multi-word matching, and bounded 1-edit typo forgiveness on primary names so exact/prefix hits like `"in"` → **India** always rank first), plus Quick Actions (`Switch to Trip Mode`, `Log Expense`, `Toggle Light/Dark Theme`, `Import`, `Notifications`, `Account`, `Settings`) and 1-click **Travel AI / Destination News** handoff to Home.
* **Recent Searches, Quick Actions & Travel AI Handoff**: Surfaces Recent Searches alongside instant keyboard-navigable **Quick Actions** (`Go to Home`, `Switch to Trip Mode`, `Log Expense`, `Plan a New Trip`, `Open World Atlas`, `Open Locations`, `Open Collections`, `Import URL / Document`, `Toggle Light/Dark Theme`, `Open Notifications & Inbox`, `Account Details`, `Settings`, `Send Feedback`, and `TravelBuff Documentation`) — prioritizing matching Quick Actions first when searching for navigation commands like `"Locations"`, `"Collections"`, or `"Trips"`. When an AI provider is configured and online, choosing **`✨ Ask Travel AI … → Opens on Home`** jumps straight to Home and executes the query on the full actionable AI surface.

### Actionable Travel AI Concierge, Guardrails & Place Grounding
When an AI provider is enabled under **Settings → Integrations & AI**, the same search bar doubles as an actionable travel assistant in a single clean result card (with an in-flight **Cancel** button):
* **Hybrid 3-Stage Travel + Destination News Guardrail Funnel**:
  - **Stage 1 (Instant Local Classifier — `0ms` / `$0`)**: Rejects technical, self-hosting/container debugging, Wi-Fi password, coding, general trivia, and prompt-injection queries locally before calling any LLM, while expressly allowing travel-tech queries (eSIMs, airport/hotel Wi-Fi, voltage/power adapters).
  - **Stage 2 (Lightweight Screening)**: Only genuinely ambiguous queries are screened on your pre-decided **Lite** model before running full generation.
* **Inline Mini-Trip Builder**: Asking to plan a trip (for example, *"Plan a 6-day trip to Bhutan"*) renders an interactive itinerary card with an editable trip name, optional start date, duration, per-stop checkboxes, 1-click **`Create Trip & Open`**, and a **`Customize in Full Trip Wizard`** handoff.
* **Place Discovery & 4-Layer Place Grounding Cascade**: Recommendations include per-place **`+ Save Place`**, **`+ Add to Trip ▾`**, **`Map`**, and **`Save to Trip Notes`** actions, grounded through four layers:
  1. **Low-Temperature Factual Generation & Placeholder Filtering**: Runs at low temperature (`0.2`) and automatically strips generic placeholder names (e.g. `"Sea Food Restaurant"`).
  2. **Google Places Text Search** curation (when your Google Maps API key is configured) for live ratings and exact map pins.
  3. **Opt-In Gemini Native Google Maps Grounding** (`Settings → Integrations & AI`, off by default for Free Tier speed; enable for billing-enabled Gemini Paid Tier keys).
  4. **OpenStreetMap Nominatim** strict POI verification—clearly tagging verified venues **`✓ Verified`** and unverified picks **`AI Suggestion · Verify`**.
* **"Near Me" Live Location Grounding**: Queries containing *"near me"* or *"around me"* check already-granted Browser GPS or fresh OwnTracks GPS (`≤ 24h`) and reverse-geocode your real area. If no fresh location is available, TravelBuff renders an interactive **Location Card** at zero AI tokens so you can share your location or enter a city—never guessing from upcoming trips.
* **Hybrid Destination News**: Destination safety, weather, or travel-advisory questions combine a concise AI Travel-Impact Summary with live, clickable **Google News RSS** headlines (30-minute cache, graceful offline fallback).

### Active Trip Spotlight, Needs Attention Inbox & Bento Cards
* **Active Trip Spotlight**: Automatically surfaces your pinned **Active Trip** first (and clears the Active pin automatically once a trip is marked Completed) or your nearest upcoming planned journey, complete with inline readiness reminders and 1-click **`Open Trip Plan`** / **`Start Trip Mode`** buttons.
* **Needs Attention Action Inbox (Home Card, Global `🔔` Bell & Full-View Modal)**: Tracks overdue trips not yet marked completed, upcoming trips missing dates/destinations/stays/bookings, OwnTracks check-in suggestions, and pending AI review imports with unwrapped full-width notification cards across both desktop and mobile:
  - **`View all` Full-View Notifications Modal**: Click **`View all`** from either the navbar `🔔` Bell Popover or the Home `Needs Attention` card to open the native modal inbox displaying every active notification (no cap) with category filters (`All`, `Check-Ins`, `Overdue Trips`, `Trip Gaps`, `Imports`).
  - **`✓ Mark Completed` / `✓ Mark Visited`**: Completes overdue trips or confirms detected check-ins in one click.
  - **`Remind Later` (Clock icon)**: Snoozes any reminder for **`Tomorrow`**, **`3 days`**, or **`1 week`** so your inbox stays clean until you are ready.
  - **`Ignore` (Eye-Off icon)**: Permanently hides a specific reminder without deleting any trip data.
  - **`Snoozed & Ignored (N)` Restore Section**: Expand the collapsible footer inside the Bell Popover, Home Card, or Notifications Modal to inspect snoozed/ignored items and **`Restore`** individual items or **`Restore all`** anytime. Dismissals sync live across devices via SQLite (`dismissed_notifications`) and are preserved automatically in Backup & Restore.
* **Mini World Atlas & Memories**: Shows a live snapshot of your World Atlas progress alongside **Immich "On This Day"** travel memories—gracefully falling back to a **Local Library Throwback** card from your saved location photos when Immich is not configured.
* **Instant Sync Status Tooltip**: Hovering or focusing the top-navbar Sync indicator dot displays live WebSocket/offline connection status immediately with zero browser tooltip delay.

---

## 4. Interactive World Atlas & Passport (`#/atlas`)

The **World Atlas** visualizes your global footprint across all 195 UN countries and territories without relying on external map tile servers or third-party API keys.

### Self-Hosted Vector Map, Dual Visual Styles & Companion Panel
* **Natural Earth 110m Vector Map**: Ships self-hosted inside TravelBuff with a tightened edge-to-edge world `viewBox` and clickable microstate pins (such as Singapore, Monaco, Maldives, Vatican City, and Malta) so small countries are always easy to inspect and stamp.
* **Instant `Obsidian` | `Editorial` Style Switcher**: Toggle smoothly between **Obsidian** (seamless deep-midnight ocean with subtle hairline borders) and **Editorial** (dot-matrix sea texture with crisp luminous borders).
* **Collapsible Permanent Right Panel (`350px`)**: Switch between **Explorer** (overview & quick actions), **Continents** (regional breakdown), and **Country Inspector** (linked trips, locations, visits, and status controls) without squishing or shifting the map canvas.
* **Vector ↔ Live GPS Mode, Filters & PNG Export**: Filter your map by **Year** or **OwnTracks GPS**, switch between the Vector Atlas and the **Live GPS Leaflet Map** (powered by keyless OpenStreetMap tiles with Light/Dark theme styling and inline `Pull Latest OwnTracks`), or export a crisp Retina **PNG Snapshot** directly from your browser.

### 4-State Country Tracking & Quick-Stamp Checklist
* **Automatic Matching + Manual Overrides**: Countries are classified automatically into **Visited**, **Lived**, **Planned**, and **Transit** using your saved Locations, Trips, optional OwnTracks GPS trails (with ISO-2 alias matching and point-in-polygon fallback), plus manual country stamps stored in `user_visited_countries`.
* **1-Click Stamping & Bulk Checklist**: Click any country on the map to update its status in the Country Inspector, or open the **Quick-Stamp Checklist** modal to rapidly check off countries you've visited, lived in, or transited through. Manual stamps are automatically included in **Backup & Restore** and Admin User cascade deletion.

### Continent Progress, Travel DNA & 20 Passport Stamps
* **Continent Progress**: Tracks your visited percentage and counts across all 6 inhabited continents (195 UN countries).
* **Travel DNA & Corners of the Earth**: Highlights your dynamic Traveler Archetype, category breakdown bars, and cardinal visited extremes (northernmost, southernmost, easternmost, westernmost — plus OwnTracks altitude and longest-day records when available).
* **20 Verifiable Passport Stamps**: Earn verifiable milestone badges backed by real trip, location, and country data, with click-to-inspect progress dialogs showing exactly which destinations count toward each stamp.

---

## 5. Setting Up Locations & Folders

### Adding Locations & Folders
Organize your travel destinations with automated details and folder grouping:
* **Add a Location**: Click the **+ Add Location** button on the Locations screen.
* **Search & Auto-Fill**: Start typing your destination in the search bar and select your location from the dropdown suggestions. Location details—including name, state, country, and map coordinates—are automatically filled in for you.
* **Automated Featured Cover Photos**: Once saved, TravelBuff automatically searches for and downloads a featured cover photo for your location (from Wikipedia or Google Places API fallback).
* **Folder Option**: Check the **Create as Folder** option when adding a location, or click **Convert to Folder** on any existing location. This allows you to treat a location (such as a Country or State) as a folder containing multiple other sub-locations or cities.
* **Drag-and-Drop Organization**: Easily organize your destinations by clicking and dragging any location card and dropping it directly into a Folder card to move it into that folder.
* **Smooth Animated Cover Transitions (`AnimatedCoverSlideshow`)**: Location Folders (as well as auto-cover Collections and auto-cover Trips cards) smoothly cycle through featured destination photos using GPU-composited 900ms crossfades, subtle Ken Burns drift, and `img.decode()` preloading—while keeping user-pinned custom covers static, pausing on hover/off-screen/background tabs, and honoring `prefers-reduced-motion` and an accessible pause toggle.

---

### Global Duplicate Prevention
TravelBuff features automatic, live duplicate detection that inspects the entire database across all folders (`is_folder: 1`) and locations (`is_folder: 0`), regardless of hierarchical nesting depth:
* **Multi-Factor Matching**: Evaluates exact and normalized names, state/country pairings, and GPS coordinates within 150 meters.
* **Inline Warning Banner**: If a potential duplicate is detected, an amber warning banner appears immediately displaying the existing item's parent hierarchy breadcrumbs and a direct **"View Existing Folder/Location"** jump button.

---

### Places of Visit & Categorization
Add specific spots and landmarks (such as cafes, temples, hotels, or waterfalls) inside any location:
* **Multiple Places per Location**: Each location can store multiple individual places of visit.
* **Spot Categories**: Assign categories to your spots (e.g. `hotel`, `stay`, `resort`, `restaurant`, `cafe`, `temple`, `museum`, `waterfall`, `mountain`, `trek`, `airport`, `station`, or custom user categories).
* **Coordinates, Read-First Notes & Quick `+ Add to Trip`**: Opening any Location or Folder opens directly into a clean 3-tab detail workspace beside the sticky map (**`Places (N)`** or **`Sub-Locations (N)`** first, followed by **`Notes & Photos (N)`** and **`History (N)`**, plus a mobile **`Map`** toggle pill). Every Place card displays its own read-first notes (showing full text up to 5 lines and revealing a **`More`** toggle when longer) alongside an anchored **`+ Add to Trip`** popover to insert the stop directly into any active or upcoming trip day — with built-in duplicate-stop protection that flags trips already containing that place (with its scheduled day) and blocks accidental duplicate additions — plus inline **`Edit Details`**. Location and Folder Notes in `Notes & Photos` also use the same read-first 5-line **`More`** view with a clean **`Edit`** button (`Save` / `Cancel`), and Visit History entries link directly to `#/trips/<slug>`.
* **Missing Coordinate Warning**: If a place is saved without valid GPS coordinates, TravelBuff displays a `⚠️ Missing location coordinates` badge on the card and attempts background geocoding.
* **Photo Management & Cinematic Cover Heroes**: Opening any Location or Folder displays a full-width scroll-away **Cinematic Cover Hero Banner** (matching Specific Trip Plans) with its featured photo (or curated gradient fallback), clickable breadcrumb pills, inline name/coordinate editing, and a frosted **`Change Cover`** button to pick from saved location/place photos, upload a custom image, paste a URL, or automatically fetch a photo from Wikipedia/Google.

---

### Filtering & Sorting Locations (Sticky Left Sidebar)
On the root **Locations & Regions** view, all search, filtering, sorting, and utility controls live in a dedicated **Sticky Left Filter Sidebar** (`256px` on desktop, collapsing cleanly into a **`Filters & Search`** drawer below `1024px`) so photo cards stay crisply proportioned without stretching on widescreen displays:
* **Relevance-First Text Search (Root Global vs. Folder-Scoped)**: On the root **Locations & Regions** view, search by name, state/country, tags, child places, ancestor folder, or notes across your entire library with accent-insensitive, multi-word, typo-forgiving relevance ranking (`name` > `state/country` > `tags` > `places` > `notes`). While typing, results automatically sort by **Relevance (Best Match)** (with manual sort override available and idle `Date Added (Newest)` restored immediately when cleared) and display subtle match-reason hint pills (e.g., `Matched place: Senso-ji`, `Tag: Ramen`, `Includes Kyoto`, `Matched in notes`) for indirect hits. OSM Nominatim location/place autocomplete results are also ranked by primary-name match + OSM importance. When viewing inside an opened folder, the inline search bar stays strictly **folder-scoped** to that folder's sub-locations and places so results never bleed in from unrelated regions.
* **Visited Status Pills**: Filter by `All Locations`, `Visited`, or `Not Visited` with live counts.
* **Searchable Geography & Classification Filters**: Filter by **Country**, **State / Region** (automatically scoped to the chosen country), **Tag** (with tag color dots), **Place Category**, and **Source Website** using built-in searchable dropdowns (with instant type-to-filter, keyboard navigation, and 1-click `×` clear), plus **Date Added** (`Today`, `This Week`, `This Month`, `This Year`).
* **Sorting & Reset**: Sort by Date Added (Newest/Oldest), Name (A–Z/Z–A), Country, or State, and clear every active filter in one click via **`Clear all filters`**.
* **Sidebar Tools**: Direct shortcuts to **`Archived Items`** (when archived items exist) and **`Import from Immich`** (when Immich is configured for first-time import). Inside an open folder, TravelBuff retains a clean 2-column content + sticky map layout with the folder-scoped inline sub-location filter bar.

---

### Interactive Maps & Teardrop Pins
* **Theme-Aware Teardrop Markers**: View your locations and places rendered as 36x42 SVG teardrop pins with crisp white borders, drop shadows, and theme-adaptive colors (Light vs Dark mode).
* **Image Sources**: Location cover photos and map details are pulled automatically from OpenStreetMap and Wikipedia. If you want Google Maps place search and imagery, you can add a Google Maps API Key in Settings.

---

### Visit History & Immich Integration
Track your personal visits to locations:
* **Immich Photo Album Sync**: Connect your Immich server in Settings to link your personal photo albums directly to a location, making your travel memories easy to find.
* **Manual Visit Logs & Trip Links**: Log your visit date ranges manually (Start Date and End Date) along with custom photo album links. Adding a visit automatically updates the location status to `✓ Visited`, and trip-associated entries in the **History** tab link directly to `#/trips/<slug>`.

---

## 6. Collections

Collections allow you to create custom thematic groupings of your locations and places of visit across different trips, regions, or travel styles (such as "Wonders of the World", "Top Restaurants", or "Weekend Day Trips").

### System Collections, Cover Photos & Left Filter Sidebar
TravelBuff renders every collection as a photo-led card matching the **Locations** gallery and organizes filtering inside the shared **Sticky Left Filter Sidebar** (`256px` desktop, collapsible drawer `<= 1024px`):
* **Left Filter Sidebar (Relevance-First Search)**: Search across collection names, descriptions, and member destinations/places with automatic **Relevance (Best Match)** ordering while typing (preserving `Default (System First)` when idle, demoting indirect-only System Collection hits below exact/prefix user collections while keeping `"Visited"` ranked #1 when searched directly, and displaying subtle indirect match pills like `Includes Kyoto`). Switch Collection Type (`All Collections`, `Manual Selection`, `Auto-Group`, `System`) with live counts, and sort by `Default (System First)`, `Name (A-Z)`, or `Most Items`. Manual tree pickers and Auto-Rule composer pickers also rank search results by relevance.
* **System Collections**:
  - **Visited Places**: Automatically gathers all locations and places you have marked as visited (`✓ Visited`).
  - **Bucket List (Not Visited)**: Automatically gathers all locations and places you haven't visited yet (`○ Not Visited`).
* **Automatic & Custom Collection Cover Images & Detail Hero**:
  - Every collection (including System collections) automatically displays a cover photo resolved from its member locations and places, falling back cleanly to a curated gradient when empty — both on the gallery card and as a full-width scroll-away **Cinematic Cover Hero Banner** when you open the collection.
  - For custom collections, click **`🖼️ Cover`** on any card (or **`Change Cover`** inside the Collection Hero Banner) to pick a photo from the collection's members, upload a custom image, paste an image URL, or **`Reset to Auto`**. Custom uploaded covers are persisted in `collections.cover_image` and included in full Backup & Restore exports.

---

### Classification Methods: Manual vs. Auto-Group

When creating or editing a collection, you can choose how items are gathered:

1. **Manual Selection**: Hand-pick specific destination folders or individual places of visit using a searchable, collapsible tree list.
2. **Auto-Group Rules**: Automatically populate collections using smart sentence-based filtering criteria:
   - **Filter by Locations**: Include (`is`) or exclude (`is not`) specific cities or parent folders (recursively covering nested sub-locations and their places).
   - **Filter by Categories**: Group places of visit by category (e.g. `Beach`, `Restaurant`, `Cafe`, `Museum`, `Hotel`) with automatic case-insensitive matching across built-in, custom, and saved place categories.
   - **Filter by Tags**: Match custom tags assigned to folders, locations, or places — tags on a parent folder or location automatically propagate to child locations and places of visit.
   - **Filter by Keywords**: Search for matching words in titles, notes, categories, addresses, states, or countries.
   - **Rule Logic Modes**: Choose **Match ANY (Flat OR)** (matches if any rule passes), **Match ALL (Flat AND)** (must satisfy every rule simultaneously), or **⚡ Advanced Groups** (combine multiple condition groups with inner and outer `AND`/`OR` logic). Live item counts update as you build rules, and active selections are committed automatically when you save.

---

### Step-by-Step Practical Examples

Here is how to create popular collection setups step-by-step:

#### Example 1: "Wonders of the World" (Manual Selection)
* **Goal**: Hand-pick famous landmarks spanning different countries into one master global collection.
* **Steps**:
  1. Open the **Collections** screen and click **+ Add Collection**.
  2. Name the collection **"Wonders of the World"**.
  3. Select **Manual Selection** as your classification method.
  4. Use the search bar in the selector list to find and check your saved landmarks:
     - Check `📍 Taj Mahal` (under Agra, India)
     - Check `📍 Colosseum` (under Rome, Italy)
     - Check `📍 Machu Picchu` (under Cusco, Peru)
     - Check `📍 Great Wall of China` (under Beijing, China)
     - Check `📍 Petra` (under Ma'an, Jordan)
  5. Click **Save Collection**. You can now view all world wonders together on a single global interactive map!

#### Example 2: "Excellent Restaurants in Delhi" (Auto-Group by Location + Category)
* **Goal**: Automatically collect all dining spots saved under Delhi.
* **Steps**:
  1. Click **+ Add Collection** and name it **"Excellent Restaurants in Delhi"**.
  2. Select **Auto-Group** as the classification method.
  3. Under **Filter by Locations**, check **Delhi**.
  4. Under **Filter by Categories**, check **restaurant** and **cafe**.
  5. Set Rule Logic to **Match ALL (AND)**.
  6. Click **Save Collection**. Any existing or newly added restaurants under Delhi will automatically appear in this collection!

#### Example 3: "Places for a Day Trip from Chennai" (Auto-Group or Manual Tags)
* **Goal**: Group nearby getaway destinations around Chennai for quick weekend trips.
* **Steps**:
  1. Click **+ Add Collection** and name it **"Places for a Day Trip from Chennai"**.
  2. Select **Auto-Group**, type `"Day Trip"` in the Keyword filter (or select the `#DayTrip` tag).
  3. *Alternatively*, choose **Manual Selection** and check nearby locations such as `📁 Mahabalipuram`, `📁 Kanchipuram`, and `📁 Pondicherry`.
  4. Click **Save Collection** to view your getaway destinations and routes on the map.

#### Example 4: "Museums & Historical Landmarks in Paris" (International Example)
* **Goal**: Create a dedicated cultural collection for Paris landmarks.
* **Steps**:
  1. Click **+ Add Collection** and name it **"Paris Cultural Landmarks"**.
  2. Select **Auto-Group** and check **Paris** under Locations.
  3. Under Categories, check **museum** and **temple** (monuments/heritage).
  4. Click **Save Collection** to see an interactive culture map across Paris.

---

### Multi-Select Mode & Bulk Deletion
Manage collections in batches with the interactive selection mode:
1. Click the **"Select"** button in the Collections header.
2. Selection checkboxes will appear on each custom collection card.
3. Click cards to toggle selection (or click **"Select All"** in the floating bottom action bar).
4. Click **"Delete (N)"** to remove selected collections. A confirmation prompt confirms the batch removal while safely preserving all underlying locations and places in your database.
5. Click **"Done Selecting"** to exit multi-select mode.

#### Example 5: "Tokyo Coffee Trail" (International Example)
* **Goal**: Group specialty coffee shops across Tokyo neighborhoods (Shibuya, Shinjuku, Ginza).
* **Steps**:
  1. Click **+ Add Collection** and name it **"Tokyo Coffee Trail"**.
  2. Select **Auto-Group**, check **Tokyo** under Locations, and select **cafe** under Categories.
  3. Click **Save Collection** to explore your coffee trail map across Tokyo.

---

## 7. Importing Travel Guides & Using AI

TravelBuff lets you quickly build travel plans by automatically importing structured information from web articles, blogs, or saved document files (`.md`, `.pdf`, `.docx`, `.html`, `.txt`).

### How to Import Content (Step-by-Step Examples)

#### 1. Importing a Web Page URL
1. Click the **Import Content** button in the main header navigation bar.
2. Select **🌐 Import Web Page**.
3. Paste any travel blog or web article link (for example: `https://example.com/delhi-food-guide`).
4. Select your preferred **Web Scraper Engine**:
   - **Jina Reader**: Converts full web pages into clean, readable Markdown text.
   - **Cheerio Parser**: Fast HTML parser for lightweight web pages.
   - **Playwright**: Headless browser engine for dynamic, interactive web pages.
   - **Firecrawl**: Advanced web scraper for complex sites.
5. Choose your **Image Association Setting**: Attach photos found *above* or *below* place headings.
6. Click **Fetch Guide** to convert the article and enter the Review workspace.

#### 2. Importing a Travel Document
1. Click **Import Content** and select **📄 Import Document**.
2. Select or drag-and-drop a document file from your computer (`.md`, `.pdf`, `.docx`, `.html`, `.txt`).
3. Choose your **Document Parser Engine**:
   - **⚡ Fast Local Parser**: Converts local PDFs, Word documents, and text files.
   - **🤖 AI Document Vision Parser**: Uses AI vision to read complex visual document layouts.
4. Click **Convert Document** to launch the Review workspace.

---

### Accessing & Resuming Saved Guides
* **Automatic Storage**: As soon as a web article or document is imported, TravelBuff automatically saves the raw guide content into your local database (`Saved Travel Guides & Markdowns`).
* **Resuming Work**: Access, view, or resume curation for any imported guide at any time by going to **Settings** → **Data & Backups** → **Saved Travel Guides & Markdowns** (or clicking pending review items in the **Needs Attention** inbox).
* **Progress Auto-Save**: Your curation progress (selected locations, categories, tags, day assignments) is saved automatically so you can safely pause and resume whenever needed.

---

### The 3 Review Workspace Tabs & Their Importance

Once content is imported, TravelBuff opens a dedicated 3-tab workspace for review and curation:

1. **📄 Original Guide Tab**:
   - Displays the converted Markdown text.
   - **Interactive Selection**: Highlight any text snippet in the guide to instantly add it to your curation queue.
   - **Duplicate Detection**: Headings already present in your database display clear green badges (`✓ Already in Database`).

2. **⚙️ Review Data Tab (Curation Queue)**:
   - **Destination & Starting Settings**: Set the destination (City, State, Country) and Home Address to calculate distances and daily routes.
   - **Bulk Location Assignment**: Select a parent destination folder from the dropdown and click **Apply** to link all pending places at once.
   - **Inline Location Creation**: Click **➕ New Location** to search and create a new destination folder without leaving the import tool.
   - **Row Editing & Keyboard-Accessible Dropdowns**: Edit landmark names, day numbers, spot types, parent locations, categories, descriptions, and cover photos using filterable dropdowns with full keyboard navigation (`↑` / `↓` / `Enter` / `Esc`) and click-outside dismissal.

3. **🗺️ Places from this Guide Tab**:
   - Groups saved places neatly by assigned day numbers (**Day 1**, **Day 2**, etc.).
   - Includes a 1-click **➕ Add Itinerary** button to instantly generate a trip plan.

---

### Action Toolbar & AI Buttons Guide

Here is a guide to all toolbar and row actions available during review:

* ➕ **New Location**: Opens an inline search modal to create a new destination folder.
* 📍 **Search OSM (Batch OSM)**: Automatically searches OpenStreetMap (Nominatim) for addresses and coordinates for all unresolved rows.
* ✨ **Analyze Unresolved Rows with AI**: Sends pending rows to the AI engine (Gemini, OpenAI, Claude, or Ollama) to extract exact addresses, categories, descriptions, and day numbers based on home proximity.
* 📝 **Custom AI Prompt Console**: Toggle the prompt console to review or edit system instructions passed to the AI engine.
* 💾 **Save All Resolved**: Batch saves all resolved items into your TravelBuff database.
* **Row Buttons**:
  - `✓` **Accept & Save**: Save an individual row to your database.
  - `📍` **Search OSM**: Geocode a single row via OpenStreetMap.
  - `✨` **Analyze Row with AI**: Run AI extraction on a single row.
  - `🗑️` **Delete**: Remove an unwanted item from the queue.

---

### Exporting to a Trip Itinerary
Once your places are saved and day numbers are assigned:
1. Switch to the **Places from this Guide** tab.
2. Click **➕ Add Itinerary** at the top right.
3. TravelBuff will automatically create a new **Trip** in the **Trips** tab, populating all daily stops with numbered map route pins ready for your trip!

---

## 8. Creating Itinerary Plans & Travelers

The **Trips** tab is your central workspace for organizing multi-day travel plans, daily schedules, booking confirmations, travel companions, and expense budgets.

### Trip Planner Overview
The Trip Planner dashboard combines a **Sticky Left Filter Sidebar** with a photo-led main canvas designed for both desktop widescreens and mobile devices:
* **Sticky Left Filter Sidebar (`256px`, collapsible drawer below `1024px`)**:
  - **Search**: Instant search across trip titles, destination cities, notes, and shared owners in both Dark and Light themes.
  - **Status**: Vertical filter pills with live counts for **All Trips**, **Planned**, **Completed**, and **Shared**.
  - **Year & Scope**: Dynamic Year chips derived from your trips plus **All / Domestic / International** scope toggles.
  - **Tools**: Quick access to **Travel Footprint** (global OwnTracks history) and **Import Trip (.json)**.
* **Dynamic Active / Upcoming Trip Spotlight Card**: Highlights your pinned **Active Trip** (or nearest upcoming planned journey) at the top with destination photography, countdown badge, traveler avatars, and an offline-first **Interactive Day-by-Day Timeline Strip** (`8` days visible on desktop / `4` on mobile with smooth horizontal snap-scrolling for longer trips) + clickable **Logistics Strip** (`Bookings`, `Stays`, `Budget`, `Notes`) that deep-links directly into that specific day or tab. Automatically adapts across trip phases: switching to **Today's Schedule** (today's stops, tonight's stay, remaining budget) while ongoing and **Post-Trip Wrap-Up** after the end date, alongside direct **Open Trip Plan** + **Start Trip Mode** launchers.
* **Trip Readiness & Planning Checklist (`Overview` Tab)**: Inside any Specific Trip Plan's **Overview** tab (right below the 3 KPI cards), an always-expanded two-column **Planned ✓ vs. Left to Plan ○** checklist dynamically tracks itinerary days, overnight stays (auto-skipped for 1-day trips), bookings & transit, budget limits, trip notes, and post-trip wrap-up actions (Immich albums, group split settlement, completion) with 1-click shortcuts.
* **Smart Date & Duration Rescheduling (`··· → Edit Details`)**: Changing a trip's Start Date or Duration automatically remaps scheduled stops, daily locations, hotel stays, and custom transit segments to the new calendar dates (and safely carries stops from trimmed days onto the new final day if shortened — never deleting stops). When rescheduling a dated trip, an optional pre-checked toggle also shifts in-range reservation and expense dates by the exact day delta while leaving earlier pre-trip expenses intact, updating Overview, Itinerary, Map, GPS telemetry, and the Active Trip card immediately.
* **Tall Full-Bleed Poster Cards (`3:4`)**: Displays remaining journeys as rich vertical photography cards with frosted status/shared badges, quiet top-right `★` active pin toggles, automatic destination cover resolution (with curated gradient fallbacks when no photos exist yet), traveler avatars, dates, destinations, and stop counts.

---

### Planning a New Trip (`Plan New Trip` Wizard)

Click **+ Plan New Trip** to open the 2-step setup wizard:

#### Step 1: Basic Trip Details
- **Trip Title**: Enter a name for your journey (e.g., *"Japan Cherry Blossom Tour 2026"*).
- **Start Date & Length**: Set your starting date and the total number of days for your trip.
- **Trip Notes & Description**: Add general notes or travel goals.
- **Planned Budget & Base Currency**: Set a target spending limit and select your primary currency from 160+ world currencies.
- **Starting & Ending Address**: Select a saved home address to calculate travel routes from your home to your first stop and back.

#### Step 2: Choosing Your Planning Mode

You can choose between two creation methods:

1. **Manual Mode**:
   - Manually build your schedule step-by-step from your saved places, locations, or collections.

2. **AI Assisted Mode**:
   - **Day 1 Arrival Time**: Specify your arrival time on Day 1 (**Morning**, **Afternoon**, or **Evening**).
   - **✨ Write a Prompt (AI Discovery & 2-Phase Creation)**:
     - Pre-fills a structured text prompt containing all trip details you already entered in Step 1 (Trip Name, Duration, Start Date, Arrival Time, Domestic/International scope, Travelers, Budget, and Notes) along with a `[Location: Enter a single destination for all days ... OR day-wise locations ...]` tag.
     - Fill in the `[Location: ...]` tag with either a single destination for all days or day-wise locations. TravelBuff validates that a destination is provided before contacting the AI, and if the prompt is still too vague to identify a destination, displays an inline clarification prompt with a **+ Insert [Location] Line** helper button.
     - Review and toggle the AI-suggested Locations and Places of Visit in an interactive confirmation checklist. Confirming runs **Phase 1** (adding the locations and places to your **Locations** library first, leaving coordinates/photos empty if not found on Wikipedia/geocoder) followed by **Phase 2** (building your day-by-day trip itinerary).
   - **📍 Select Saved Locations Manually (AI Route Optimization)**:
     - Select target locations or collections from your library, and the AI will automatically group spots geographically into an optimal day-by-day itinerary tailored to your arrival time!
   - **Specific Trip `✨ AI Plan` Button**:
     - Inside the 3-column workspace for any trip, clicking **✨ AI Plan** uses only the locations and places explicitly selected for that specific trip. If no locations or places are selected yet, it prompts you to fill in the `[Location: ...]` tag and uses the 2-phase AI discovery flow with live step-by-step status updates.

---

### Live Collaborative Trip Sharing (`View-Only` vs. `Co-Editor`)
Share any trip with other users on your TravelBuff server via the **🔗 Share** button in the trip header:
* **👁️ View-Only Permission**: Collaborators can view the itinerary, map, reservations, expense split summary, and trip notes, and can export CSVs, print, or **Make a Copy to My Trips**, while all edit/add controls (such as adding expenses, reservations, notes, travelers, or configuring splits) are cleanly hidden across both Trip Planning and Trip Mode.
* **✏️ Co-Editor Permission**: Collaborators can add and edit itinerary stops, reservations, expenses, splits, and notes in real time with instant WebSocket synchronization.
* **Leaving a Shared Trip**: Collaborators can leave a shared trip at any time from the Share modal. When a collaborator leaves (or is removed), email notifications are sent to both the collaborator and the main trip owner (when SMTP is enabled).
* **Public Read-Only Shareable Trip Links (`#/share/<token>`)**: Inside the same Share modal, trip owners can generate a revocable, unauthenticated read-only link for friends or family who do not have a TravelBuff account:
  - **Privacy-Hardened Sanitization**: Strictly excludes all expenses, exchange rates, group splits, booking confirmation numbers, ticket PDFs, OwnTracks GPS tracks, saved Home/Work addresses, private Immich URLs, companion emails/photos, and owner credentials.
  - **Granular Controls**: Toggle whether *weather forecast / seasonal averages*, *Trip Notes & Checklists*, or a sanitized *Bookings Summary* (titles, types, dates only) are included, choose an optional expiration (`Never`, `7 days`, `30 days`, `90 days`), **Create Public Link**, **Copy Link**, **Open Preview**, **Regenerate** (invalidates the old URL), or **Revoke** at any time. Public link settings are preserved in Backup & Restore.

---

### Selecting Locations or Collections for Your Trip
When creating a trip, choose specific destination folders (**Locations**) or custom thematic sets (**Collections**):
* The trip planner automatically loads all places belonging to your selected locations and collections into your trip's **Places Bank**.
* This makes it easy to add spots directly into your daily schedule without searching your entire database.

---

### Domestic vs. International Trips
* **Domestic Trips**: Uses your primary home currency for simple expense logging and budget tracking.
* **International Trips**: Enables multi-currency tracking, allowing you to log expenses in foreign currencies (e.g. `EUR`, `JPY`, `CAD`, `GBP`, `AED`, `AUD`) with custom exchange rate overrides.

---

### The 3-Column Planning Workspace

When editing a trip, TravelBuff opens an interactive 3-column workspace:

* **Column 1: Places Bank (Left Column)**:
  - Displays all spots available from your selected locations and collections.
  - Features quick text and tag filters.
  - Click **+ Add** on any spot to assign it directly to a specific day in your plan.

* **Column 2: Refined Hierarchical Itinerary Schedule (Middle Column)**:
  - **Two-Tier Hero Day Headers**: Collapsible day sections display **`DAY # · Stay Location`** in bold display typography alongside a prominent right-aligned **`Date`** on Row 1, followed by a single quiet metadata whisper on Row 2 (`🏨 Stay · ☀ Open-Meteo Weather · 5-Tier Day Pace · stops · km`).
  - **Chronological `1, 2, 3` Pin Numbers & `⚙ Setup` Popover**: Stops display sequential chronological pin numbers (`1`, `2`, `3`...) matching the live route map, while per-day stay, base location, and endpoint controls live inside a clean anchored **`⚙ Setup`** drawer instead of permanent form walls.
  - **5-Tier Day Pace & Free 1-Click `✨ Optimize Order`**: Automatically computes `Open`, `Relaxed`, `Balanced`, `Busy`, and `Packed` pace badges with hover breakdowns, and lets you optimize a day's route order (nearest-neighbor + 2-opt, preserving anchored stays) with instant 1-click **Undo**.
  - **Drag & Drop Reordering**: Drag stops or folders onto expanded or collapsed days to build and reorder your chronological schedule.
  - **Automated Distances & Travel Times**: Automatically calculates driving distances (in km) and estimated travel times between consecutive stops using real-time routing engines (OSRM or Google Maps Routes API).
  - **Custom Stop Timing, Notes & Inline Bookings**: Add arrival/departure times, custom stop notes, segment transport modes, and attach flights, train tickets, rental cars, and hotel confirmation PDFs directly to specific days.

* **Column 3: Interactive Route Map & Collapsible Desktop Rails (Right Column)**:
  - Renders color-coded daily routes and synchronized sequence-numbered map markers (`#1`, `#2`, `#3`...) for intuitive route visualization.
  - Collapse either the **Places Bank** or **Route Map** rail on desktop whenever you want wider itinerary focus, and toggle navigation route lines on or off as needed.

---

### Workspace Sub-Tabs (`Itinerary`, `Budget`, `Notes`)

* **Itinerary Tab**: Manage daily stops, map markers, booking attachments, overnight hotel selections, and print formatted itineraries.
* **Budget Tab**: Monitor planned vs. actual spending, log expenses, add custom exchange rates, and view cost charts.
* **Notes Tab**: Keep general trip notes, packing lists, and important travel documents handy.

---

### Printable Trip Itineraries (Editorial Print / PDF Dossier)
* Click the **🖨️ Printer icon** in the trip workspace header (or on any Public Shared Trip page) to generate a magazine-grade, light-paper travel dossier suitable for paper binders or PDF export.
* **Editorial Masthead & Offline SVG QR Code**: Prints a clean header with trip title, dates, destinations, travelers, route stats, and—when a public share link is active—an offline, zero-dependency vector QR code (`Scan for live view`).
* **Auto-Expanded Stops, Checklists & Compact Bookings Table**: Printing automatically expands collapsed days, stop details (addresses, library notes, and trip stop notes), and collapsed checklists into crisp paper checkboxes while formatting reservations into a clean full-width table with repeating headers across pages.
* **Multi-Page Overflow Protection & Optional 1 Day Per Page Mode**: Long days flow smoothly without truncation while keeping individual stops, bookings, and notes intact (`break-inside: avoid`). Enable *"Start each day on a new page"* in Print Options for dedicated daily itinerary sheets.

---

### Special Handling: Multi-Modal Journey Start (Flights, Rail, Buses, Ferries & Road Trips)

* **2-Column Outbound & Return Banner**: Located at the top of your Itinerary Schedule, this banner lets you configure long-distance travel at the start (Day 1) and end (Last Day) of your trip without cluttering daily sightseeing stops:
  - **✈️ Flight**: Search 5,600+ world commercial airports via the instant offline **Worldwide Airport Directory** (by 3-letter IATA code, city, or airport name). Specify airline, flight number, departure/arrival times, gate/terminal info, and ground connection modes (e.g. Taxi from Home → Airport, and Airport Express Train / Car Rental from Arrival Airport → Hotel).
  - **🚆 Train / High-Speed Rail**: Specify departure/arrival railway stations, train lines/numbers, and local transit.
  - **🚌 Long-Distance Bus / Coach**: Specify origin/destination coach terminals (FlixBus, Greyhound, etc.).
  - **⛴️ Ferry / Boat**: Specify departure/arrival ferry wharves and cruise ports.
  - **🚗 Drive / Road Trip**: Direct vehicle routing between your origin address and destination.
* **Geodesic Flight Arc Mapping**: The interactive trip map automatically visualizes flights as curved geodesic flight arcs across the globe, and ground legs as turn-by-turn road routes.

---

### Special Handling: Home Addresses & Hotel Anchors

* **Home Address Handling**: Save your primary origin under **Settings** -> **Saved Home Addresses**. Starting a trip calculates exact distances and travel times from your home to your first stop or departure airport/station.
* **Hotel / Stay / Resort Anchors**: Places categorized as stays (hotels, resorts, Airbnb) can be selected as overnight lodging anchors for each day, automatically linking booking confirmations, baggage drop points, and evening returns.

---

### Specific Trip Plan Hybrid Workspace (Cover Hero, Overview & Split-Screen Itinerary)

When viewing or planning a specific trip, TravelBuff opens with a scroll-away **Cinematic Cover Hero Banner** paired with a slim `46px` sticky **6-Tab Workspace** (expanding Split-Screen Itinerary and Map up to `1680px` on widescreen monitors while keeping reading tabs comfortably centered at `1440px`), preserving full print/PDF export and offline Trip Mode support:

1. **📊 Overview (Executive Bento Dashboard)**:
   - **Budget Progress Ring**: Radial progress gauge displaying personal spend vs. planned limit, top spending categories, live **Who Owes Whom** status, and a quick `+ Log Expense` shortcut.
   - **Upcoming Booking**: Surfaces your next uncompleted reservation (or Day 1 outbound transit) with confirmation number and 1-click PDF/ticket preview.
   - **Route & GPS Tracking**: Side-by-side Planned Route Distance vs. OwnTracks Actual GPS Traveled with stop count and off-route status.
   - **Trip Readiness & Planning Checklist**: Two-column **Planned ✓ vs. Left to Plan ○** pre-trip / post-trip checklist with 1-click action shortcuts.
   - **Itinerary At-a-Glance & Trip Hub**: Preview of active/upcoming days with 1-click **Jump to Day**, compact 3-photo **Destination Highlights** strip, compact **Packing Checklist Progress Previews** (`✓ 8/12 packed · 67%`), linked Immich Photo Albums, recent Trip Notes, and a 1-click **Start Trip Mode (Offline)** launcher.
2. **📅 Itinerary (Refined Hierarchical Journal & Synchronized Co-Pilot Map)**:
   - **Day Selector Strip**: Switch effortlessly between `Day 1`, `Day 2`, ... (focused single-day view) or `All Days`, with stop counts per day, free 1-click **`✨ Optimize Order`** (+ Undo), and a quick `+ Add Stop` drawer.
   - **Collapsible Two-Tier Hero Day Headers & Unnumbered Reading View**: Each day pairs **`DAY # · Stay Location`** in bold display typography with a prominent **`Date`** and a single quiet metadata whisper (`🏨 Stay · ☀ Open-Meteo Weather · 5-Tier Day Pace · distance`). Stops render in a calm, unnumbered hierarchical journal layout with hairline tree rails, whisper-quiet transit connectors, smooth in-place stop expansion, booked reservation strips, collapsible Day 1 / Final Day transit banners, inline reorder/move/note/delete controls, and automatic `@media print` expansion.
   - **Synchronized Co-Pilot Map**: Sticky right-hand map (switches to a `List | Map` toggle below `1024px`) scoped to the active day with clean **category-icon map pins** (zero cluttered stop numbers), **2-way stop ↔ marker highlighting**, and OwnTracks GPS trail overlay.
3. **🎟️ Reservations (`#trip-section-reservations`)**: Category filter pills (`All`, `Transport`, `Stay`, `Activity`), Associated Date and Cost display, PDF/ticket viewer, completion checkmarks, and responsive card layout on narrow screens.
4. **💰 Budget & Split (`#trip-section-budget` & `#trip-section-expenses`)**: Unified budget progress bar, zero-key **1-Click Live FX Refresh** (strictly gated to active editable International trips, preserving historical rates & fetch timestamps once Completed or past End Date) + manual rate overrides, category breakdown chart, **Who Owes Whom** settlement summary (with Email Settlement), and the multi-currency expense ledger with CSV export.
5. **🗺️ Map (`#trip-section-map`)**: Full-width interactive map with dual distance telemetry cards (**Planned Route Distance** vs. **Actual GPS Traveled** + variance), day filter chips, and OwnTracks GPS trail diagnostics.
6. **📷 Media & Notes (`#trip-section-albums` & `#trip-section-notes`)**: Linked Immich Photo Albums with destination association chips, **Always-on-Top Interactive Packing & Pre-Trip Checklists** (pinned in a dedicated full-width top band with multi-column grid, live `<progress>` bars, `All` / `Remaining` filters, `Reset`, inline `+ Add checklist item`, and 5 smart starter templates that merge deduplicated items by default), and editable **Date-Aware Trip Notes** (`Day / Date` selector or zero-dependency auto-detection displaying `📅 Day N · Date` / `✨ Auto · Day N` badges that surface automatically in Trip Mode's `Today` tab, with optional Title defaulting to `"Trip Note"` and clear accessible inline validation errors) with category filtering.

#### Cinematic Cover Hero, Custom Cover Picker & `···` Overflow Menu
* **Scroll-Away Cover Hero & Slim Sticky Tabs**: Displays your trip's cover photo (automatically resolved from your trip's destinations/stops or a curated gradient fallback) behind a high-contrast dark bottom scrim with bold white trip title, frosted date/duration pill, destination summary, white-ringed traveler avatars (`+`), **`Map Workspace`**, 1-click **`Trip Mode`**, and **`Share`**. As you scroll down, the hero scrolls away smoothly while only the slim 6-tab bar stays pinned beneath the navbar.
* **Custom Cover Picker (`Change Cover`)**: Owners and Co-Editors can click **`Change Cover`** in the top-right corner of the hero (or inside the `···` menu) to pick any photo from the trip's destinations/stops, upload a custom image, paste an image URL, set the vertical focal crop (`Top`, `Center`, `Bottom`), or **`Reset to Auto`** (stored inside `trips.notes` with offline sync support; hidden for View-Only shared trips).
* **`···` Overflow Menu**: Secondary actions (`Edit Trip Details`, `Change Cover Image`, `Link Immich Album`, `Print / Email Trip Plan`, `Export Trip (.json)`, `Pin as Active Trip`, `Mark as Completed`, and `Delete Trip`) live inside a keyboard-accessible popover menu.
* **Find-in-Page, Selective Printing & Emailing**: Inactive printable tabs remain searchable via browser Find-in-Page (automatically switching tabs on match). **Print or Email Trip Details** supports both selective PDF printing (with balanced print column widths across Reservations, Who Owes Whom Settlements, 8-column Member Spend & Split Balance Breakdown, and Trip Expenses plus repeating table headers) and emailing any checked sections via SMTP (with HTML-escaped, high-contrast cards, clean empty states when a checked section has 0 entries, a **`Download TravelBuff`** button pointing to `https://travelbuff.app`, and privacy-safe public instance & active `#/share/<token>` live itinerary links when a public domain is configured in SMTP Settings). Expense Settlement emails also support leaving the recipient box blank to email all trip collaborators who have saved email addresses.

---

### Linking Immich Photo Albums to Trips & Destinations

TravelBuff lets you link your self-hosted **Immich** photo albums or public shared album links directly to any trip plan, keeping your memories and itineraries connected:
* **Dedicated `📷 Immich Photo Albums` Section**: Located inside the **`📷 Media & Notes`** tab (`#trip-section-albums`) and surfaced in the **`📊 Overview`** Trip Hub card.
* **Source Options**:
  - **Connected Immich Server**: Search and select from your personal Immich albums (`/api/immich/albums`), displaying photo counts, date ranges, and direct thumbnail previews.
  - **Shared URL / Link**: Paste any public or shared Immich album URL (e.g., `https://immich.yourdomain.com/share/XYZ`).
* **Automatic & Selective Location Association**:
  - TravelBuff automatically detects all destinations visited across the trip (from the trip's Places Bank, day-wise base locations, and scheduled stops).
  - Choose between **"Associate with all trip locations"** (default) or **"Choose specific locations"** via checkboxes.
  - TravelBuff automatically updates each chosen location's visit history and marks them as **Visited** without needing to navigate to each destination manually in your library.
* **Multi-Album Preservation & Non-Destructive Appending**:
  - If a destination already has one or more Immich albums attached from previous trips or manual entries, TravelBuff safely appends the new visit. Older albums and visit histories are strictly preserved and never overwritten.
  - Intelligent deduplication ensures that re-linking or editing an album never creates duplicate visit records on your locations.
* **Safe Unlinking**: When unlinking an album from a trip, TravelBuff prompts you to either keep the album on your locations or remove only that specific album entry while preserving all other historical visits.

---

### Exporting & Importing Trips Across Instances

TravelBuff allows you to export complete trip plans as portable `.json` files that can be shared with companions or imported into other TravelBuff installations:

* **Exporting a Trip**:
  1. Open the specific trip plan.
  2. Click **`··· → Export Trip (.json)`** in the trip header.
  3. TravelBuff downloads a comprehensive bundle containing the trip itinerary, days, stops, custom notes (including checklists and date-aware `note_date` pins), currency exchange rates, booking documents (PDFs/images), expense receipts, and all referenced **Locations** and **Places** (with coordinates, addresses, notes, tags, and cover photos).

* **Importing a Trip**:
  1. Go to the **Trips** list view.
  2. Click **Import Trip (.json)** in the left filter sidebar (or empty state).
  3. Drag and drop or browse for your exported `.json` trip bundle.
  4. Preview the trip name, dates, duration, stops, locations, and media files, then click **Import Trip**.
  5. **Smart Entity Resolution**:
     - Any Locations or Places missing from your library are automatically created with complete GPS coordinates, notes, addresses, and cover photos.
     - Existing Locations or Places matching by name are intelligently linked to prevent duplicate entries.
     - All foreign keys and IDs are assigned fresh UUIDs to prevent database collisions.
     - Media files (vouchers, tickets, receipts, photos) are extracted and saved to `data/uploads/`.
  6. Click **Open Trip Plan** to start exploring the newly imported journey immediately.

---

## 9. Expense Tracking & Home Addresses

TravelBuff includes a full multi-currency budgeting engine to help you plan, track, and manage travel costs across all your trips.

### Planned vs. Actual Expenses
- **Planned Expenses**: Target budget estimates set during pre-trip planning (e.g. estimated flight costs, hotel allocations, or daily food budgets).
- **Actual Expenses**: Real-world costs logged during or after your trip when payments are made.
- **Budget Progress Bars**: Real-time visual bars comparing your total spent against your planned target, with clear color-coded alerts if you exceed your limit.

---

### Recording Expenses & Receipt Attachments
- **Logging Costs**: Easily record expenses with details like amount, currency, category (`Lodging`, `Transportation`, `Food/Dining`, `Entertainment`, `Snacks`, `Shopping`, `Other`), date, and notes.
- **Image Receipt Attachments**: Upload or snap photos of paper receipts directly to any expense entry for record-keeping.
- **Automated Booking Sync**: Creating or editing flight, train, or hotel reservations automatically generates or updates matching expense entries.

---

### Multi-Currency Budgets, 160+ World Currencies & 1-Click Live FX
- **Base Home Currency**: Set your primary home currency in **Settings** or during trip creation using the searchable combobox supporting **160+ official ISO world currencies** with top 12 pinned popular currencies.
- **Foreign Currency Expenses**: Record expenses in whichever currency you paid with. TravelBuff automatically converts foreign costs into your base currency for total budget calculations.
- **1-Click Live Exchange Rate Refresh**: On editable **International** trips where your base currency and foreign currencies are covered, click **`↻ Fetch Live Rates`** (in Trip Planning → Budget or Trip Mode → Tickets & Budget) to fetch live market rates with zero API keys (Frankfurter/ECB primary with automatic 160+ currency fallback).
- **Historical Rate Preservation**: Once a trip is marked **Completed** or passes its **End Date**, the live refresh button is automatically hidden so historical trip totals never drift, while the last fetched rate number and exact date & time fetched remain clearly visible.
- **Manual Custom Exchange Rate Overrides**: Click any saved rate chip or open **Rates** to save an exact kiosk/card conversion override (rates update in place without creating duplicates).

---

### Expense Analytics, Splitting & Printable Reports
- **Category Breakdown Charts**: View interactive visual charts showing how your personal budget (`Me`) is distributed across categories (Lodging vs Food vs Transportation), with group totals shown alongside when different.
- **Group Expense Splitting, On-Behalf Payments (`Paid for...`) & Main Member Settlement**:
  - **Per-Expense Split / For Whom & Payer**: Choose who paid (`Me (You)` or any trip companion) and select whether the expense is `🤝 Split (N-way)`, `👤 Personal — For <Payer>`, or `💸 Paid for <Companion> (100% reimbursement)`. When you pay from your pocket for someone else's personal expense (or they pay for yours), it counts toward the beneficiary's personal spend and adds a 100% direct reimbursement obligation to the settlement calculation.
  - **Main Split Members (Family Support)**: In the **👥 Manage Travelers** modal, add new people inline and toggle which travelers are **💰 Main Split Members**. Non-paying `👥 Family / No Split` companions are automatically excluded from the **Member Spend & Split Balance Breakdown** table.
  - **Live Settlement Calculation**: The **🤝 Expense Split & Who Owes Whom Summary** card computes the Split Pool, Per-Share Amount, each active member's net balance (`Gets back` vs. `Owes`), and the minimum set of pairwise settlement transfers (`💸 X owes Y`).
- **CSV Export (Excel / Google Sheets Ready)**: Click **📥 Export CSV** in either Trip Planning or offline Trip Mode to download a UTF-8 `.csv` spreadsheet containing the full expense ledger, `Split / For Whom` and `Who Owes Payer` columns, dynamically generated per-member share columns, trip totals, member balances, and settlement transfers.
- **Printable Expense & Split Summary**: Export or print detailed expense logs and the Expense Split & Settlement Summary alongside your trip itineraries. The printable table is automatically formatted with fixed boundary constraints, hidden action buttons, multi-currency conversion wrapping, and row page-break isolation to ensure all columns fit perfectly inside standard page margins.

---

### Saved Home Addresses
- Save your primary home starting points under **Settings** -> **Saved Home Addresses**.
- The routing engine automatically uses your home address to calculate starting distances, driving times, and home-origin routes for trips.

---

## 10. Trip Mode (On-the-Road Companion)

When you are actively traveling—standing in an airport line, riding a train, or exploring a city on foot—navigating a complex desktop editor can be distracting. **Trip Mode** transforms TravelBuff into a streamlined, mobile-optimized, 3-tab travel companion designed for effortless one-handed use.

### Why Trip Mode is Essential While Traveling
- **3-Pill Focused Companion**: Eliminates desktop clutter by organizing your active trip into three thumb-friendly tabs (**`Today`**, **`Tickets & Budget`**, **`Notes`**) so today's schedule stays immediately above the fold.
- **Instant Vouchers**: Access hotel confirmation sheets and flight boarding passes in one tap, even in airplane mode.
- **On-the-Go Logging**: Quickly log cash expenses, edit notes inline offline, search for nearby food, or check GPS distance logs without leaving Trip Mode.

---

### Key Features of Trip Mode

#### 1. Compact Masthead, 3-Pill Sub-Navigation & Today's Streamlined Schedule
- Automatically detects your active trip and presents a compact **Trip Masthead** (trip name, role badge, dates, companions, and GPS distance pill) above a responsive 3-pill segmented bar (**`Today`**, **`Tickets & Budget`**, **`Notes`**) so Today's Stops are never buried beneath budget or OwnTracks walls.
- Opens **`Today`** directly into the Two-Tier **Hero Day Header** (`DAY # · Stay Location`, day selector, stay whisper, stop count/planned distance, and offline-cached **Open-Meteo Weather** chip via `weatherCache.js`).
- Displays clean **unnumbered** chronological stops with thumbnails or category icons, read-first 5-line stop notes (with a **`More`** toggle when longer), transit distances/times, and thumb-friendly **`44×44px`** **Navigate** (Google Maps or Apple Maps) and **`✓ Visited`** toggle buttons, followed by a compact **`Nearby Food` · `Trail Map` · `Pull GPS`** utility row.

#### 2. 100% Offline Mode, Instant Cache-First Shell & Local Sync
- TravelBuff's Option 2A Cache-First Service Worker (`precache-manifest.json`) automatically pre-caches self-hosted fonts, the app shell (`< 5 ms` load with background `"Update ready · Reload"` detection), and both **HomePage** and **Trip Mode** chunks on install—making zero external CDN calls on startup so Trip Mode opens cold-start offline even on first flight.
- All your trip itineraries, vouchers, locations, cached weather, checklists, and date-aware notes are saved directly on your device in IndexedDB.
- You can add expenses, check off packing items, edit notes inline, or view your schedule in remote areas, subways, or airplane mode without any internet connection or server requests; all offline changes synchronize automatically the moment your device reconnects.

#### 3. Quick Expense Logger (One-Tap Currency Logging)
- Easily log cash or card expenses on the fly (e.g. coffee, taxi fares, street food).
- Select currency, category, amount, who paid, whether it is split / personal / paid on behalf of a companion, notes, and snap a receipt photo.
- Works offline seamlessly and syncs automatically when reconnected to the internet.

#### 4. Nearby Food & Cafe Finder
- Uses your device's live GPS coordinates (or current stop coordinates) to find nearby restaurants, cafes, lunch spots, dinner venues, or vegetarian options within 2 km.
- Displays distance in meters, user ratings, addresses, and photo previews.
- **1-Click Itinerary Bookmark**: Click **+ Add Stop** (or **Bookmark**) on any nearby spot to instantly add it to your itinerary!

#### 5. Tickets & Budget Tab (Offline Vouchers, Day's Transactions, Live FX & Splits)
- Dedicated **`Tickets & Budget`** tab pins **Today's Reservations** at the top with 1-tap offline PDF/image ticket viewing above a collapsible **All Trip Reservations** drawer.
- Displays your **Trip Budget** progress bar, `CSV Export`, `+ Log Expense`, an offline-first **`Day's Transactions`** card (newest-first list of the viewed day's logged expenses with day subtotal, compact day selector, original + converted base amounts, split/payer cue, 1-tap receipt preview, and 2-tap Delete to avoid duplicate entries), an **Exchange Rates** summary for International trips (with live refresh on eligible active trips and preserved historical timestamps offline/after completion), and a collapsible **Group Split & Who Owes Whom** summary drawer (plus the safe-area floating `+ Expense` button).

#### 6. GPS Travel Log Import, Trail Map & OwnTracks Auto-Check-In Hints
- Import actual GPS travel distance logs recorded via OwnTracks during your trip and compare actual kilometers traveled each day against your planned route estimates.
- **Trail Map Viewer**: Tap **Trail Map** inside Trip Mode to inspect your actual traveled breadcrumbs and route taken for the current day directly on an interactive map.
- **OwnTracks Auto-Check-In Hints (`Trip Mode` + Global `🔔` Notifications → `World Atlas`)**: When OwnTracks logs are present, TravelBuff detects `≥ 15 minute` stays within **`150m`** of unvisited stops—supporting both multi-ping tracks and battery-friendly **Significant-Changes stationary gaps** (protected by `≤ 100m` accuracy filtering, `≤ 15 km/h` velocity check, departure travel-time subtraction against drive-bys, a `6h` gap cap, and `+4h` cross-midnight lookahead). Suggestions surface both as a calm 1-tap banner above `Today`'s stops in Trip Mode (for that trip's stops) and inside your global **`🔔` Bell Popover & Home Needs Attention Inbox** over the past **7 local days**—covering both active/ongoing trips and spontaneous day trips to unvisited **Library Places** (auto-excluding saved Home/Work `user_addresses` within `150m`, toggleable in `Settings → Integrations & AI → OwnTracks`, and refreshing instantly right after manual or scheduled Recorder pulls). Confirming **`✓ Mark Visited`** updates both the place and parent location to light up your **World Atlas** & **Passport Stamps**, while Snooze (`Tomorrow` / `3 days` / `1 week`), Ignore, and Restore sync across all surfaces.

#### 7. Date-Aware Trip Notes & Always-on-Top Offline Checklists
- Dedicated **`Notes`** tab (plus Desktop **Trip Planning → Media & Notes**) lets you add, filter by category, read plain notes cleanly with 5-line **`More`** expansion, edit inline (`Save` / `Cancel`), and delete trip reminders completely offline.
- **Always-on-Top Interactive Markdown Checklists**: Any note containing standard markdown task lines (`- [ ] Item` / `- [x] Item`) automatically pins into a dedicated full-width top band (multi-column desktop grid + 1-tap `Collapse`/`Expand` toggle) above your regular Trip Notes (which hug their natural height with 5-line `More` expansion so short notes never stretch), Trip Overview, and Trip Mode `Notes`, featuring a live completion progress bar (`8 / 12 packed · 67%`), `44px` thumb-friendly checkboxes in Trip Mode, `All` / `Remaining` filters (`≥ 6` items), `Reset` all, and inline **`+ Add checklist item`**—while preserving surrounding prose and respecting View-Only shared-trip locks.
- **Smart Starter Templates**: Click **`+ Packing Checklist`** (`+ Checklist` in Trip Mode) to start from 5 curated templates (*International Flight Essentials*, *Road Trip Kit*, *Beach & Warm Weather*, *Cold Weather & Hiking*, or *Blank Checklist*). When a trip already has a checklist, picking another template defaults to **appending deduplicated items** into your existing checklist, with a subtle **`Create as a separate checklist`** toggle whenever you want distinct lists (such as *Pre-Trip Admin Tasks*, *Kids' Bag*, *Hiking Daypack*, or *Souvenirs*).
- **Date-Aware Trip Notes (`Today` Tab Highlights) & Clear Inline Validation**: Assign an optional **`Day / Date`** to any trip note (automatically shifted if you reschedule the trip)—or leave it on **`Auto-detect from note text (Default)`** so TravelBuff detects day markers (`Day 3`, `Day 2-3`, `D3`, `3rd day`, `first day`, `last day`), ISO dates, or calendar dates matching your trip days (while keeping general packing lists out of daily stops unless explicitly pinned). Matching notes display subtle `📅` / `✨` day chips and surface automatically in a collapsible **"📌 Notes for Today"** card on Trip Mode's `Today` tab 100% offline. Adding or editing notes keeps Title optional (defaulting to `"Trip Note"`) and displays clear, accessible inline validation errors whenever required content is empty.

---

## 11. Settings & System Administration

The **Settings** page is organized into a clean, **6-tab Hybrid Layout** with an instant **Global Live Search** bar at the top:

* **Global Live Search Bar & Progressive Disclosure**: Located in the Settings header alongside a dynamic **`What's New`** release button. Secondary and advanced sections (Google Maps, OwnTracks, Immich Alternative URL, Custom AI Endpoint/Firecrawl, SMTP, Telemetry, External API Usage Logs, and Database Maintenance) sit cleanly inside collapsible `<details>` drawers with live status pills (`Configured`, `Connected`, `Not configured`, `Protected`). Clicking any search result switches directly to its tab, automatically expands any collapsed drawer, and smoothly scrolls with an active glow outline.
* **1. ⚙️ General & Preferences**: Default Landing Page (`Home`, `Atlas`, `Trips`, `Locations`, or `Collections`), Open-Meteo Weather preferences (`°C`/`°F` & enable/disable toggle), Include OwnTracks GPS in World Atlas toggle, Base Currency (160+ ISO world currencies), date/time formats, appearance themes, default travel speeds, default country context, home airport, default navigation map app (Google vs Apple Maps), and saved home origin/destination addresses.
* **2. 🔌 Integrations & AI**: Immich Photo Server (including embedded People & Companions face recognition sync), AI Assistant LLM Providers (OpenAI, Claude, Gemini, Ollama, DeepSeek, Groq, OpenRouter — with 15-day pre-decided Auto Routing & Manual override), Google Maps API key, and OwnTracks GPS real-time tracking.
* **3. 🏷️ Taxonomy & Tags**: Keyword tags with custom color badges and custom categories with emoji icons.
* **4. 💾 Data & Backups**: Full JSON backup export, chunked restore engine, media cache resync, archived items & retention options, and saved travel guides.
* **5. 👤 Account**: My Profile & Security (self-service Display Name, Immich face avatar linking, custom profile picture avatar upload, email notification preferences, password change with current password validation) and Admin User Management (`+ Create Account`, user registry, inline email management, role assignment, password resets, cascade user deletion).
* **6. 🖥️ System**: Help, Feedback & Guided Onboarding (with dynamic `What's New` version link), plus collapsible drawers for Admin SMTP Server Settings, Privacy & Telemetry opt-in controls, External API Usage Logs (past 6 months with live call count pill and CSV export), and Database Maintenance & Cache resync (collapsed by default for safety).

---

### Immich Photo Server Integration
Connect your self-hosted **Immich** photo server to automatically sync photo albums with destination folders and link travel companion photos:
* **Server Endpoint URL**: Enter your backend Immich server URL (e.g., `https://immich.yourdomain.com`).
* **Alternative URL**: Optional public URL used when opening Immich web album links directly from location cards.
* **Immich API Key**: Enter your personal Immich API key for secure photo syncing.
* **Test Connection Tool**: Click **Test Connection** to verify your API credentials and detect your Immich server version instantly.
* **Immich Recognized People Sync**: Search and import recognized face profiles from Immich to automatically create travel companions with photo avatars.

---

### AI Assistant Configuration
Power TravelBuff's smart features—including travel guide extraction, automated location assignment, and trip route generation—with your preferred AI provider:
* **AI Enable Toggle**: Easily toggle AI features on or off.
* **Supported Providers**: Choose between **OpenAI**, **Claude**, **Gemini**, **Ollama (Self-Hosted)**, **DeepSeek**, **Groq**, **OpenRouter**, or **Local AI**.
* **API Key & Custom Endpoints**: Enter cloud API keys or specify custom local endpoint URLs for self-hosted LLMs.
* **Model Selection Mode (`Auto` vs. `Manual`)**:
  - **Auto (Recommended — Smart Tiered Model Routing)**: Simply choose your provider, enter your API key, and pick one of four visual **Routing Profile** cards right inside Settings:
    - **Balanced (Recommended)** *(~1–3s Q&A · ~3–8s Trips)*: Uses your pre-decided **Latest Lite** model (minimal thinking) for Q&A, place discovery, destination news, Travel DNA picks, guide imports, and ambiguous Home guardrails (obvious non-travel/tech queries block locally at `0ms` / `$0`), and your pre-decided **Latest Flash / Mid** model (minimal thinking) for multi-day Trip Creation.
    - **Ultra-Fast (Lite Everywhere)** *(~1–2s · Lowest cost)*: Routes every query, guide import, and trip creation request directly to your pre-decided **Latest Lite** model (minimal thinking) for maximum speed and lowest API cost.
    - **Fast & Capable (Flash Everywhere)** *(~2–5s · Balanced depth)*: Uses **Latest Lite** for ambiguous guardrails and **Latest Flash / Mid** (minimal thinking) across both Q&A and multi-day trip creation.
    - **Max Quality** *(Deepest trip planning)*: Uses **Latest Lite** for ambiguous guardrails, **Latest Flash / Mid** (minimal thinking) for Q&A & imports, and **Latest Flagship / Reasoning** (capped thinking) for multi-day trip creation.
    - **15-Day Pre-Decided Model Lock-In & Self-Learning Minimal Thinking**: Queries your provider's live `/models` endpoint (or Ollama's `/api/tags`) once, pre-decides the latest active model per tier (`Gemini`: `flash-lite` / `flash` / `pro`; `OpenAI`: `nano` / `mini` / flagship; `Claude`: `haiku` / `sonnet` / `opus`·`fable`; `Ollama`: `≤3.5B` / `4–14B` / `>14B`), and persists them in SQLite for **15 days** (zero discovery calls during the 15-day window). Every 15 days, TravelBuff checks for newer models—upgrading automatically if newer models exist or keeping the exact same models running if none are found. Minimal thinking is requested universally (`thinkingLevel: 'MINIMAL'` on Gemini, `reasoning_effort: 'minimal'` on OpenAI reasoning models, extended thinking off on Claude, top-level `think: false` on Ollama) with automatic per-model self-learning fallback (`MINIMAL → LOW`) if a model rejects `minimal`.
    - **Smart Cross-Tier Failover & Zero-Cost Retired Skips**: Every query runs only the single pre-decided model when healthy. Only on timeout, `429`/`503` high demand, or `404` / `"no longer available"` retirements does Auto fail over across up to 3 healthy backup candidates (instant retired-model rejections never burn an active retry slot and immediately trigger a catalog refresh), cooling down failed models for 10 minutes, surfacing exact per-model diagnostic failure reasons if all attempts fail, and failing fast on `401` invalid API keys.
    - **4-Layer Place Grounding Cascade (Anti-Hallucination)**: Home Search place discovery runs at low factual temperature (`0.2`), respects explicit counts (`top 5` → up to `8`), drops generic placeholder names (e.g. `"Sea Food Restaurant"`), and grounds suggestions automatically: (1) closed-world **Google Places Text Search** curation with live star ratings & exact pins whenever your Google Maps API key is enabled; (2) opt-in **Gemini Native Google Maps Grounding** (`Settings → Integrations & AI → Google Maps Grounding (Optional · Paid Tier)`, off by default so Free Tier stays fast; enable for billing-enabled Gemini Paid Tier keys, includes 5,000 free queries/month, logged under `Gemini Maps Grounding`); or (3) free **OpenStreetMap Nominatim** strict POI-class verification tagging cards **`✓ Verified`** vs. **`AI Suggestion · Verify`**.
    - **Transparent Rules & Usage Tracking**: Expand **"How Auto Mode Works"** right inside **Active Model Routing** to review these rules or jump straight to **Settings → System → External API Usage Logs (Past 6 Months)** (`AI Assistant` total plus `Lite`, `Fast`, `Reasoning`, `Google Maps Places`, and `Gemini Maps Grounding` rows + CSV export).
  - **Manual (Pin Models)**: Pin an exact primary model (plus an optional **Fast / Guardrail Model** or **Disabled (Local rules only)**) with **Test & Detect Models** live verification and proactive inline deprecation/unavailability warnings (plus a 1-click **Switch to Auto** button) whenever an older or retired model is selected. Existing configurations with a previously saved model automatically remain in **Manual** mode for backward compatibility until switched to **Auto**.
* **Firecrawl API Key (Optional)**: Enable Firecrawl to automatically scrape web articles and travel blogs during guide imports.

---

### Google Maps Integration (Optional)
TravelBuff defaults to free OpenStreetMap and Leaflet maps out of the box. You can optionally enable Google Maps for alternative map displays and routing:
* **Google Maps API Key**: Enter your Google Maps API key.
* **Required APIs**: For full functionality, enable **Maps JavaScript API**, **Routes API** (replaces legacy Directions & Distance Matrix APIs), **Geocoding API**, and **Places API** in your Google Cloud Console.
* **Cost & Billing Notice**: Google provides $200 in free monthly credits (approx. 28,000 map loads). Google requires an active Billing Account attached to your Google Cloud project to activate the Maps JavaScript API. If billing is inactive, the key is unauthorized, or Google Maps is disabled, TravelBuff automatically falls back to OpenStreetMap and Leaflet with zero disruption.

---

### General Configurations & Theme Options
* **Default Landing Page**: Choose which screen opens first when launching TravelBuff (**Home**, **Atlas**, **Trips**, **Locations**, or **Collections**).
* **Open-Meteo Weather Display**: Toggle zero-key weather forecasts on or off across Home, Trip Itineraries, Planning Workspace, and offline Trip Mode, and pick your preferred temperature unit (**`°C`** or **`°F`**).
* **Base Currency (160+ ISO Currencies)**: Set your default home currency using the searchable combobox with pinned major currencies (USD, EUR, GBP, INR, JPY, CAD, AUD, CHF, SGD, AED, CNY, NZD).
* **Date Display Format**: Choose your preferred format across the app: `YYYY-MM-DD` (ISO), `DD/MM/YYYY` (European), `MM/DD/YYYY` (US), `D MMM YYYY`, or `MMM D, YYYY`. Persisted locally for offline use.
* **Time Display Format**: Toggle between `24-hour` (e.g. `14:35`) and `12-hour` (e.g. `2:35 PM`) clocks.
* **Appearance / Themes**: Choose between **Dark Mode**, **Light Mode**, or **System Theme** matching your OS preference.
* **Default Navigation Map App**: (iOS & macOS devices) Choose whether direction links open in **Google Maps** or **Apple Maps**.

---

### OwnTracks Location Tracking
TravelBuff features full production support for OwnTracks GPS tracking via either Direct Webhook (Push) or OwnTracks Recorder (Pull):
* **Custom Base URL / Public Hostname**: Optionally specify an external or static public URL (e.g. `https://travel.example.com`) to keep your webhook URL constant across container reboots, LAN IP changes, and reverse proxy or tunnel migrations. When left blank, it automatically defaults to `window.location.origin`.
* **Webhook Target URL**: Your persistent, secret webhook target link. Paste this URL into the **OwnTracks mobile app** in **HTTP** mode.
* **In-App Mobile Setup Guide `(i)`**: Click the **`(i)`** icon next to the Webhook URL for step-by-step setup guides for both Apple iOS and Android devices.
* **Live Connection Listener & Recent Logs Inspector**:
  - **Test Connection (Live Listener)**: Verifies incoming HTTP pings in real-time, flashing green upon reception.
  - **View Recent Logs & Path**: Opens an interactive map showing your latest recorded coordinates, timestamps, relative age, and circular accuracy radiuses, along with an option to purge test logs.
* **OwnTracks Recorder Pull Mode & Configurable Auto-Pull Cadence**: Pull GPS coordinates from a self-hosted `ot-recorder` instance on demand or automatically on a server-side background schedule. Configure **Auto-Pull Cadence** in `Settings -> Integrations & AI -> OwnTracks GPS Tracking` (`Off (Manual only)`, `Every 1 hour`, `Every 6 hours`, `Every 12 hours`, `Every 1 day (Default)`, `Every 3 days`, or `Every 7 days`) with incremental timestamp-deduplicated imports, live last-sync / next-pull status feedback, and automatic inclusion in Backup & Restore. When planning or viewing a trip, TravelBuff can also pull coordinates for that trip's specific date range.
* **Auto-Check-In Hints & Spontaneous Library Day-Trip Scope**: Automatically detects `≥ 15 minute` stays within `150m` of unvisited planned trip stops (surfaced in Trip Mode's `Today` tab and the global `🔔` Bell / Home Needs Attention inbox) and refreshes immediately after manual or scheduled Recorder pulls. Toggle **`Suggest check-ins for unvisited Library Places (spontaneous day trips)`** right inside the OwnTracks panel (enabled by default, 7-day lookback) to also receive check-in hints when visiting saved Places outside an active trip—automatically excluding saved Home/Work `user_addresses` within `150m`.
* **Inline Trip Plan Map & Route Tracker**:
  - Embedded between **Trip Reservations** and **Immich Photo Albums / Daily Schedule** with a dedicated **`🗺️ Map`** button in the sticky *"Jump to"* menu.
  - Features dual distance metrics: **🚗 Planned Route Distance** (from scheduled stops and routing legs) alongside **📍 Actual GPS Traveled** (from OwnTracks recorded logs, formatted to at most 2 decimal places) with variance indicators.
  - Streamlined single toggle for `🛰️ Show GPS Trail` / `Hide GPS Trail` with route paths and place pins rendered seamlessly by default.
  - **Proximity-Aware Map Viewport & Off-Route Guidance**: When GPS tracking is enabled, TravelBuff automatically checks the proximity between your planned stops and the recorded trail. If the trail is in the local region (`≤ 50 km`), it automatically zooms to show both. If the trail was recorded far away (`> 50 km`), it keeps the route in focus and displays a clean `"GPS Trail Off-Route."` status badge without disorienting camera jumps.
  - Automatically switches between Google Maps (when API key is configured) and Leaflet OpenStreetMap.
* **Smart GPS Feedback & Guidance**: When toggling GPS trails on trips or days without coordinate logs, TravelBuff renders an informative notice banner (*"ℹ️ No GPS logs found for these dates..."*). When coordinates are located far away (`> 50 km`), a clean indicator displays *"GPS Trail Off-Route."* while keeping the planned itinerary route cleanly in view.
* **Global Travel Footprint**: Accessible both from the Trips dashboard left sidebar and directly via **`🌍 My Travel Footprint`** inside `Settings -> Integrations & AI -> OwnTracks GPS Tracking`. Features lifetime worldwide trail mapping, active travel days, total distance, earliest/latest timestamp telemetry, and a built-in **`Pull Latest`** control (with `Since Last`, `Last 7d`, `Last 30d`, `Last 90d`, and `All history` backfill options for OwnTracks Recorder accounts, or instant **`Refresh`** for Webhook-mode accounts) to fetch newly logged GPS coordinates without leaving the map.

---

### Backup & Restore Engine
Protect your travel database and move your data across devices seamlessly:
* **Security Notice**: Private API keys (Immich, Google Maps, and AI keys) are strictly excluded from backup files to protect your privacy. Re-enter your keys manually after restoring a backup.
* **Download Backup (`.json`)**: Click **📥 Download Backup** to save all locations, places, trips, public trip share links (`trip_public_links`), expenses, guides, notes (including checklists and date-aware `note_date` pins), World Atlas manual country stamps (`user_visited_countries`), Needs Attention snooze/ignore preferences (`dismissed_notifications`), OwnTracks auto-pull schedule and check-in preferences, custom collection covers, profile metadata, and uploaded photos into a single backup file.
* **Chunked Restore**: Upload a saved backup JSON file. TravelBuff safely restores database records and uploaded media in background chunks with real-time progress indicators.
* **Re-Sync Pending Media**: Click **🔄 Re-Sync Pending Media** to refresh local storage and rebuild companion photo avatars if needed.

---

### External API Usage Logs (Past 6 Months)
Monitor your third-party API consumption over the past 6 months to avoid unexpected billing:
* **Tracked Services**: Google Maps JavaScript, Routes (plus historical Directions / Distance Matrix), Geocoding, Places, OSRM Routing, Wikipedia, Gemini Maps Grounding, and AI Assistant calls (overall total plus per-tier `Lite`, `Fast`, and `Reasoning` breakdown across Home Search, Trip Planning, and Guide Imports; locally blocked 0-token queries are excluded).
* **Monthly Breakdown**: View real-time request counts broken down month-by-month.
* **Export Usage Logs (`.csv`)**: Click **📥 Export API Log (.csv)** to download a full CSV report for billing analysis or audits.

---

### User Management & Administration (Admin Only)
Visible exclusively to server administrators (the first account created on your server) under **Settings -> Account -> User Administration**:
* **Create New User Accounts**: Click **+ Create Account** to register a new local user directly from the Account page (with username, display name, email address, password, optional Admin role, and 1-click email delivery of login credentials when SMTP is configured).
* **User Registry Table**: View all registered accounts, display names, email addresses, user roles (Admin vs Standard User), and registration dates.
* **Inline Email & Password Management**: Click the edit icon next to a user's email address or the key icon on any user row to open an inline panel directly below that user to update their email or reset their password (with optional email notification).
* **Permanent User Deletion**: Click the trash icon to open an inline confirmation directly below the user row and safely remove the account, automatically wiping all associated trips, places, expenses, travel guides, and uploaded files from both database and disk.

---

### Saved Home Addresses
* Save primary home, office, or secondary starting points with geocoded map coordinates.
* Used automatically by the trip planner to compute initial driving distances and travel times from home to your first stop.

---

### Custom Categories & Color Tags
* **Color Tags**: Create custom labels with a built-in HEX color picker to organize locations and places visually.
* **Custom Categories**: Define custom spot categories with custom emoji icons (`📌`, `🍜`, `🏰`).

---

### Travel Companions (People)
* Manage profiles for friends and family members traveling with you.
* Link companions to **Immich face/person IDs** or import recognized faces directly to display round photo avatars in trip headers and location albums.

---

## 12. Helpful Tips & Shortcuts

Enhance your travel planning experience with these handy tricks and shortcuts built into TravelBuff:

### 📍 Automatic Coordinate Smart Parsing (Latitude/Longitude Paste Trick)
When adding or editing a location, place of visit, or saved address, you don't need to copy and paste latitude and longitude into separate fields manually:
* Simply copy a full coordinate pair string (e.g. `28.6139° N, 77.2090° E` or `28.6139, 77.2090` from Google Maps or Apple Maps).
* Paste the string directly into the **Search Address or Coordinates** field.
* TravelBuff's smart coordinate parser will automatically split the numbers, extract the exact latitude and longitude values, and place your map pin accurately on the map!

---

### 📂 Drag-and-Drop Folder Hierarchy
* To organize nested destinations quickly, simply click and drag any location card onto any folder card.
* The destination is instantly moved into that folder, updating its hierarchy and cover photo previews.

---

### 🖨️ 1-Click Printable Trip Schedules
* Before departing, open your trip in the planner and click the **Printer icon**.
* Print out your complete schedule, day-by-day route stops, contact addresses, and booking references or save them as a clean PDF for zero-battery peace of mind.

---

### ⌨️ Keyboard Shortcuts & Modal Controls
* **Global Command Palette & Universal Search (`⌘K` / `Ctrl+K`)**: Press **`⌘K`** (macOS) or **`Ctrl+K`** (Windows/Linux)—or click the compact top-bar `🔍` trigger—from **any Planning Mode page** to open the modal Command Palette (Trips, Atlas, Locations, Collections, Settings, and offline Home) or focus Home's centerpiece universal search bar directly when already on online Home.
* **Result Navigation (`↑` / `↓` / `Enter`)**: Use the arrow keys to step cleanly through local matches, Quick Actions, Recent Searches, and the 1-click Travel AI handoff and press **`Enter`** to open.
* **Escape (`Esc`)**: Press **Esc** on your keyboard to instantly dismiss the Command Palette, search dropdowns, open dialog modals, photo viewers, location creation drawers, or prompt consoles.
* **Instant Filter**: Type in any search or filter bar to narrow down locations (automatically folder-scoped inside opened folders), places, or trip schedules instantly without waiting for page reloads.

---

### 🌐 Native Browser History & Direct Web Bookmarking
* **Browser Back & Forward Navigation**: TravelBuff integrates seamlessly with your browser's back and forward buttons (`Alt + Left Arrow` / `Cmd + [`). Navigate in and out of nested destination folders naturally without losing your context.
* **Direct Web Bookmarking**: Save links directly to specific destination folders or settings tabs in your browser bookmarks bar (`Cmd + D` / `Ctrl + D`) to jump straight back to a folder with one click.

---

### 🍽️ 1-Click Food Spot Bookmarking in Trip Mode
* When using **Trip Mode** on the road, tap **Nearby Food** in the `Today` utility strip.
* Browse nearby restaurants, cafes, or vegetarian spots within 2 km.
* Click **+ Add Stop** on any venue card, and TravelBuff will automatically add the place to your database and insert it into today's itinerary instantly!

---

### 🚚 Drag & Drop Itinerary Reordering
* Need to adjust your daily plan on the fly? Simply click and drag any stop up or down in your daily itinerary list.
* TravelBuff automatically recalculates driving distances (in km) and travel durations between all updated consecutive stops in real time.

---

### ✈️ Instant-First Boot & Cold-Start Offline Readiness for Flights & Subways
* TravelBuff's Option 2A Cache-First Service Worker automatically pre-caches self-hosted fonts, the app shell (`< 5 ms` load with background `"Update ready · Reload"` detection), and both **HomePage** and **Trip Mode** chunks on install (`precache-manifest.json`)—with zero external CDN requests on startup so Trip Mode opens cold-start offline even if you never visited it beforehand.
* Before embarking on a flight or heading into areas with poor cell reception, opening your active trip once while online ensures Today's latest Open-Meteo Weather forecast, hotel confirmation vouchers, offline checklists, and date-aware trip notes are synced and ready on your device.

---

## 13. Mobile & Progressive Web App (PWA) Setup

TravelBuff is built as an installable Progressive Web App (PWA) with complete offline resilience:

### Installing the Mobile App (PWA)

#### On iPhone & iPad (iOS Safari)
1. Open **Safari** and navigate to your TravelBuff web address (e.g. `http://your-server-ip:5000` or custom domain).
2. Tap the **Share** icon (box with an upward arrow) in the bottom toolbar.
3. Scroll down and tap **Add to Home Screen**.
4. Confirm the app name ("TravelBuff") and tap **Add** in the top-right corner.
5. TravelBuff will now launch in fullscreen standalone mode without browser URL bars!

#### On Android (Google Chrome)
1. Open **Google Chrome** and navigate to your TravelBuff web address.
2. Tap the **three-dot menu** in the top-right corner.
3. Select **Install App** or **Add to Home Screen**.
4. Follow the prompt to complete installation.

---

### Mobile Navigation & Touch Features
* **5-Tab Mobile Navigation Bar**: Fixed bottom bar allows smooth 1-tap switching between *Home*, *Atlas*, *Trips*, *Locations*, and *Profile* (with quick access to Collections, Settings, and Notifications).
* **Pull-to-Refresh**: Swipe downward from the top of the screen on mobile devices to trigger an instant server data synchronization.
* **Screen Edge Padding**: Automatic edge padding ensures navigation controls never overlap phone home bars or display notches.

---

## 14. Release Notes & Version History

### Version 8.3.1 (Current Release)
* **Relevance-First Search Ranking (`src/utils/searchRanking.js`, `Locations.jsx`, `Collections.jsx`, `useUniversalSearch.js`, `SearchableSelect.jsx`, `TripPlanning.jsx`, `TripsDashboardView.jsx`)**:
  - Introduced a zero-dependency shared ranking engine supporting accent/diacritic folding (`Zurich` → `Zürich`), multi-word tokenization (`kyoto temple`), bounded 1-edit typo forgiveness on primary names (`len >= 4`), field-weighted scoring, and OSM Nominatim importance ranking.
  - Upgraded Locations (pre-indexed `O(L + P)` Maps, tag matching, indirect match-reason hint pills, automatic Relevance sorting while typing with manual override and unchanged `date-desc` idle order), Collections (`0.5×` demotion on indirect System Collection matches while keeping direct `"Visited"` hits #1, plus ranked manual picker & auto-rule search), Global `⌘K` / Home Search (Quick Actions prioritized first on direct command matches, `"Browse Locations Library"` renamed to `"Open Locations"`, and rank-before-slice across every category so `"in"` always returns `India` #1), dropdowns, and Trip Wizard/Workspace pickers.
* **Fixed "Print or Email Trip Details" HTTP 400, Expense Settlement Emails & Cross-Client Light/Dark Email Layout (`src/utils/tripEmailHtml.js`, `utils/tripEmailPayload.js`, `TripPlanning.jsx`, `server.js`, `emailService.js`)**:
  - Fixed canonical `snake_case` payload alignment on `POST /api/trips/:id/email-summary` and `POST /api/trips/:id/email-settlement` (with backward-compatible `camelCase` backend fallback), added client validation for 0 checked sections and invalid email addresses, rendered clean empty-state cards for empty checked sections (such as Notes), formatted reservation JSON details cleanly, escaped all user-supplied HTML, rebuilt all email headers and body cards into a 2-layer Light/Dark table layout (complete `@media (prefers-color-scheme: dark)` + Outlook `[data-ogsc]`/`[data-ogsb]` rules paired with off-white `#fafbfc`/`#f3f6fa` surfaces and zero CSS gradients or bare `#ffffff` backgrounds for crisp readability in Apple Mail, Zoho Mail, Gmail, and Outlook across light and dark modes), resolved collaborator emails when recipients are left blank on settlement emails, and upgraded email CTAs to audience-aware links (`Download TravelBuff` → `https://travelbuff.app` + privacy-safe public instance & live shared itinerary links on Trip Details/Settlement emails; `Open My TravelBuff` deep links + footer download link on internal/account emails).
* **Legible PDF / Print Table Spacing, Dark-Mode Print Contrast, Pagination & Home `"Today's Trip"` Clarity (`src/App.css`, `TripReservationsTab.jsx`, `TripPlanning.jsx`, `src/utils/activeTripUtils.js`, `utils/homeService.js`, `HomePage.jsx`)**:
  - Fixed crushed/starved `@media print` table columns by updating `.reservations-table` to balanced 5-column widths (`13% / 22% / 12% / 39% / 14%`), giving the 8-column Member Spend & Split Balance Breakdown table a dedicated `.split-breakdown-table` layout with compact print headers, `tabular-nums`, and accessible net-balance colors, giving the 4-column Who Owes Whom table a dedicated `.settlement-transfers-table` layout, and auditing `.expenses-table` (6 printable columns: `15% / 23% / 15% / 14% / 20% / 13%`) with repeating headers and self-contained wrapping category & split pills.
  - Added full light-paper overrides for all Dark-Mode semantic accent tokens, day pace pills, rain indicators, note badges, and budget progress track inside `@media print`, eliminated macOS PDF emoji stretch artifacts on split pills/headings, prevented split day headers, orphaned section headers, and split spend-chart legends, and eliminated blank trailing PDF pages.
  - Kept the user's starred **Active Trip** strictly user-controlled (never changed or overwritten automatically) and updated the Home Page to display **`Today's Trip`** whenever a trip falling on today's date differs from the user-selected Active Trip.

### Version 8.3.0
* **Public Read-Only Shareable Trip Links — Privacy-Hardened (`PublicTripView.jsx`, `publicTripSanitizer.js`, `trip_public_links`)**:
  - Generate revocable `#/share/<token>` links inside any owned trip's Share modal with optional expiration presets and opt-in toggles for sanitized Bookings Summary and Trip Notes/Checklists. Server-side allowlist sanitization strips private expenses, confirmation codes, ticket attachments, GPS tracks, home addresses, and user contacts, with full Backup & Restore support.
* **Editorial Print / PDF Itinerary Dossier (`TripPrintMasthead.jsx`, `qrCodeSvg.js`)**:
  - Added a print-only editorial masthead with an offline zero-dependency SVG QR code for active public share links, light-paper print tokens overriding Dark Obsidian, auto-expanded stop details and collapsed checklists, and clean multi-page bookings tables across Trip Plans and Public Views.
* **1-Click Live Currency Exchange Rates & Trip Mode Day Transactions (`fxService.js`, `fxEligibility.js`, `TripPlanning.jsx`, `TripMode.jsx`)**:
  - Added zero-key `GET /api/fx/rates` (Frankfurter/ECB + 160+ currency fallback) strictly gated to active editable International trips with covered currencies; hides live refresh automatically once Completed or past End Date while permanently showing the last fetched rate and exact date/time fetched. Added an offline-first **`Day's Transactions`** card in Trip Mode's `Tickets & Budget` tab with day selector, subtotals, receipt preview, and 2-tap delete.
* **Instant-First Fast-Boot Architecture (Option 2A) & Zero-External Startup (`public/fonts/`, `index.html`, `sw.js`, `vite.config.js`, `server.js`, `App.jsx`, `HomePage.jsx`)**:
  - Self-hosted variable `Inter` + `Outfit` WOFF2 fonts, removed all external Google Fonts and CDN Leaflet startup calls, added build-time `.br`/`.gz` static compression + `immutable` caching, synchronous session hydration, Option 2A Cache-First HTML Shell (`< 5 ms`) with `"Update ready · Reload"` pill, post-paint network deferral, and per-user Home instant snapshots.
* **UX Bug Fixes — Full-View Notifications Modal & Trip Note Validation Errors (`NotificationsModal.jsx`, `noteValidation.js`)**:
  - Removed single-line notification text clipping in both the navbar `🔔` Bell Popover and Home Needs Attention card, added mobile viewport popover fixes and a lazy native `<dialog>` **`View all`** Notifications modal with category filters, and replaced silent trip-note save blocks with clear accessible inline validation errors and global `.btn:disabled` styling.

### Version 8.2.0
* **Planning-Mode Global `⌘K` / `Ctrl+K` Command Palette (`CommandPalette.jsx`, `useUniversalSearch.js`, `countryIndex.js`)**:
  - Added a lazy-loaded native modal `<dialog>` Command Palette reachable via **`⌘K` / `Ctrl+K`** or the compact top-bar `🔍` trigger across Planning Mode (focusing Home's centerpiece search directly when already on online Home, opening the palette on Trips, Atlas, Locations, Collections, and Settings, and omitted inside Trip Mode to keep the on-the-road header minimal).
  - Unifies instant local library search (Trips, Locations, Places, Bookings, Notes/Checklists, Collections, lazy Saved Guides, Countries, Tags), Quick Actions (`Switch to Trip Mode`, `Log Expense`, `Toggle Theme`, `Import`, `Notifications`, `Account`, `Settings`), and StrictMode-safe 1-click **Travel AI / Destination News** handoff to Home.
* **Always-on-Top Offline Checklists & Date-Aware Trip Notes (`checklistUtils.js`, `ChecklistRenderer.jsx`, `noteDateUtils.js`, `TripMediaNotesTab.jsx`, `TripOverviewTab.jsx`, `TripMode.jsx`, `db.js`, `clientDb.js`)**:
  - Automatically pins markdown task lists (`- [ ]` / `- [x]`) to the top of Trip Notes, Trip Overview, and Trip Mode with live progress bars, rapid-tap optimistic saving, `44px` mobile touch targets, `All` / `Remaining` filters, `Reset`, inline `+ Add checklist item`, and 5 starter templates that smartly merge deduplicated items into an existing checklist by default (with a subtle *"Create as a separate checklist"* toggle).
  - Added backward-compatible `trip_notes.note_date` (Dexie `v14`, Clone/Import support, and Trip Date Propagation) plus zero-dependency day/date auto-detection (`noteDateUtils.js`), surfacing matching notes offline inside a collapsible **"📌 Notes for Today"** card on Trip Mode's `Today` tab.
* **OwnTracks Auto-Check-In Hints in Trip Mode & Global Notifications (`owntracksCheckin.js`, `homeActionService.js`, `server.js`, `db.js`, `App.jsx`, `HomePage.jsx`, `TripMode.jsx`, `Settings.jsx`)**:
  - Added `GET /api/owntracks/checkin-candidates/:tripId` and `GET /api/owntracks/checkin-notifications` (7-day lookback) with contiguous + Significant-Changes stationary-gap dwell detection (`≥ 15 min` within `150m`, `≤ 100m` accuracy, `≤ 15 km/h` velocity & departure travel-time drive-by protection, owner trips + unvisited Library Places with automatic `user_addresses` Home/Work exclusion and Settings toggle). Surfaces 1-tap `Mark Visited ✓` hints in Trip Mode's `Today` tab AND in the global `🔔` Bell & Home Needs Attention inbox—refreshing instantly after manual or scheduled Recorder pulls—with unified Snooze/Ignore/Restore feeding directly into World Atlas and Passport Stamps.
* **`React.lazy()` Route Splitting, Heavy Asset Trimming & Cold-Start Offline `TripMode` Pre-Cache (`App.jsx`, `ChunkErrorBoundary.jsx`, `AirportPicker.jsx`, `vite.config.js`, `sw.js`, `server.js`)**:
  - Split routes and heavy modals into lazy chunks with hover/focus prefetch, `<RouteSkeleton />`, and `<ChunkErrorBoundary />`, decoupled `646 KB` `airports.json` and `345 KB` `worldAtlasGeo.json` from startup, emitted `dist/precache-manifest.json` (`Cache-Control: no-cache`) so `sw.js` (`travelbuff-v8.2.0`) pre-caches `TripMode` automatically on install, and fixed `sw.js`'s `includes('ws')` chunk-caching filter bug.

### Version 8.1.0
* **Mobile `TripMode` 3-Pill Overhaul (100% Offline-First)**:
  - Replaced the stacked `480px` wall with a responsive `680px` container, compact Trip Masthead (with live GPS pill), and accessible 3-pill segmented tabs (**`Today`**, **`Tickets & Budget`**, **`Notes`**).
  - Upgraded **`Today`** to open straight into the v8.0.0 Hero Day Header + cached Open-Meteo Weather, clean unnumbered chronological stops, `44×44px` thumb-friendly `Navigate` & `✓ Visited` touch buttons, 5-line expandable stop notes, and a compact utility strip (`Nearby Food`, `Trail Map`, `Pull GPS`).
  - Organized **`Tickets & Budget`** with pinned Today's Reservations (offline ticket viewer), collapsible All Trip Reservations, Budget Progress Bar, collapsible Group Split & Who Owes Whom, CSV Export, and safe-area `+ Expense` FAB; upgraded **`Notes`** with category filters and offline inline editing.
* **Opened Location & Folder Sub-Tabs, `+ Add to Trip`, Read-First Notes & Light Alabaster Fixes**:
  - Re-prioritized both Opened Locations (`Places (N)` | `Notes & Photos (N)` | `History (N)`) and Opened Folders (`Sub-Locations (N)` | `Notes & Photos (N)` | `History (N)`) beside the sticky map with a mobile **`Map`** toggle pill.
  - Added an anchored **`+ Add to Trip`** popover (bottom sheet on mobile) on Place cards with duplicate-stop protection (shared with Home AI suggestions), clickable Visit History trip links, Light Alabaster dark-box contrast fixes, and a shared read-first **`ExpandableNotes`** component (full prose up to 5 lines; **`More`** toggle + inline **`Edit`** button when longer).
* **Settings Progressive Disclosure, Scheduled OwnTracks Recorder Pulls, Trips Scroll Stability & AI Import Dropdown Ergonomics**:
  - Wrapped secondary Integrations & System settings inside native collapsible `<details>` drawers with live status pills and automatic expansion on Settings Search jump, and added a dynamic `What's New` header shortcut.
  - Added a configurable **OwnTracks Recorder Auto-Pull Cadence** (`Off`, `1h`, `6h`, `12h`, `1d` default, `3d`, `7d`) powered by a server-side incremental scheduler with live last-sync status in Settings.
  - Eliminated Trips page bottom-scroll flicker (switching `body` to `overflow-x: clip`, removing card hover-lift vertical oscillation and competing GPU backdrop layers, stabilizing sticky `svh` heights, and buffering slideshow intersections) and refactored `AiImportModal.jsx`'s `FilterableSelect` to use scoped `pointerdown` outside-click, `Escape`, and keyboard arrow navigation instead of `onMouseLeave`.

### Version 8.0.1
* **Resilient WebSocket Keep-Alive & Seamless Reconnection**:
  - Added dual-layer WebSocket heartbeats (30s server RFC 6455 `ping`/`pong` with dead-socket cleanup plus visible-tab client `PING`/`PONG` probes) so reverse proxies and NAT gateways no longer drop idle tabs every ~5 minutes.
  - Replaced immediate `"Offline"` flashes on brief socket drops with fast jittered backoff (~500 ms) inside an 8-second grace period, revision-gated reconnect syncs (skipping redundant full pulls when unchanged), clean logout socket teardown, and idempotent sync event listeners while keeping true offline and Trip Mode fallback instant.
* **Modern Google Maps Routes API Migration (`MapView.jsx`)**:
  - Migrated Google Maps driving/walking polylines from deprecated `google.maps.DirectionsService` to `google.maps.routes.Route.computeRoutes()` (`importLibrary('routes')`, `fields: ['path']`) with bounded route caching, graceful OSRM → geodesic straight-line fallback, and updated **Routes API** guidance and usage tracking in Settings.
* **World Atlas Live GPS Map Keyless Tiles**:
  - Switched the World Atlas Live GPS Leaflet basemap from gated CARTO tiles to keyless OpenStreetMap tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) with automatic Light and Dark theme styling, eliminating `"API KEY REQUIRED"` map watermarks.

### Version 8.0.0
* **Home Page Command Center (`#/home`), Actionable AI Concierge & Needs Attention Inbox**:
  - Introduced a full-width centered greeting hero, Google/ChatGPT-style centerpiece universal search bar (`⌘K` + full `↑`/`↓`/`Enter`/`Esc` keyboard navigation) with Recent Searches, Quick Commands (instant shortcuts to Trips, Collections, Locations, World Atlas, Notifications & Inbox, Account Details, Settings/Configuration, Feedback, and Online Documentation at `https://travelbuff.app/#docs`), and expanded instant local search across Trips, Locations, Places, Reservations/Bookings, Trip Notes, Collections, Tags, and all 195+ World Atlas Countries.
  - Upgraded the optional AI concierge (`POST /api/ai/home-assist`) with a single unified card state (never overlapping local search results), an **Inline Mini-Trip Builder** (editable name, optional start date, duration, per-stop checkboxes, 1-click `Create Trip & Open`, and `Customize in Full Trip Wizard` handoff), per-place `+ Save Place` / `+ Add to Trip ▾` / `Map` actions, `Save to Trip Notes`, **"Near Me" Live Location Grounding** (checks granted Browser GPS or fresh OwnTracks GPS `<= 24h` with local/Nominatim reverse-geocoding and prompts cleanly via an interactive Location Card at `0` tokens when no live location is available instead of guessing upcoming trips), and **Hybrid Destination News** combining an AI Travel-Impact Summary with live, clickable Google News RSS headlines (3s timeout, 30m cache, graceful fallback).
  - Enforced a strict **Hybrid 3-Stage Travel + Destination News Guardrail Funnel** (`utils/travelGuardrail.js`), a **15-Day Pre-Decided Self-Healing AI Model Catalog** (`utils/aiModelRouter.js`), and a **4-Layer Place Grounding Cascade**: Stage 1 runs a shared client + server local tri-state classifier (`ALLOW` / `BLOCK` / `AMBIGUOUS`) rejecting technical, self-hosting/container debugging, Wi-Fi password, coding, off-topic, and prompt-injection queries in `0ms` at zero tokens while permitting travel-tech (eSIM, airport/hotel Wi-Fi, power adapters); Stage 2 screens *only* ambiguous queries on the lightweight **Lite** tier; **Auto Model Routing** (`Settings → Integrations & AI`) offers 4 profile cards (**Balanced** using `Lite` for Q&A/Discovery/News/Imports and `Flash` for Trip Creation, **Ultra-Fast (Lite Everywhere)**, **Fast & Capable (Flash Everywhere)**, and **Max Quality**), persists pre-decided models per tier in SQLite for **15 days** across Gemini, OpenAI, Claude, and Ollama with universal self-learning minimal thinking (`MINIMAL → LOW` fallback, `think: false` on Ollama), zero-cost retired-model skipping, 10-minute cooldowns, exact per-model failover diagnostics, a Home Search **Cancel** button, and full **Manual** override with inline deprecation warnings. Place discovery enforces low factual temperature, placeholder filtering, closed-world **Google Places** curation when configured, opt-in **Gemini Native Maps Grounding** (default OFF for Free Tier speed), and strict **OSM Nominatim** POI verification (`✓ Verified` vs. `AI Suggestion · Verify`). Also refined opened-folder Location search to be strictly **folder-scoped** to that folder's sub-locations.
  - Added dual-context Open-Meteo weather (Current Location whisper + auto-deduplicated Destination forecast), Active Trip Spotlight priority (automatically clearing the Active Trip pin when a trip is marked Completed), contextual inline Spotlight reminders, a deterministic **Needs Attention** Action Inbox (Home Bento Card + global `🔔` top-navbar Bell Popover with 1-click `✓ Mark Completed`, **Remind Later** snooze presets for `Tomorrow` / `3 days` / `1 week`, **Ignore**, and a collapsible **Snoozed & Ignored** restore section persisted across devices & backups), an instant-hover Sync status tooltip, and a streamlined 5-tab top & mobile nav bar with configurable **Default Landing Page**.
* **Interactive World Atlas & Passport Stamps (`#/atlas`)**:
  - Added a self-hosted Natural Earth 110m interactive vector world map with edge-to-edge tightened `viewBox` (`[24, 14, 952, 456]`), instant `Obsidian` | `Editorial` visual style switcher (seamless midnight ocean + hairline borders vs. dot-matrix sea + luminous silver borders), a collapsible permanent `350px` right **Explorer | Continents | Country Inspector** panel, ISO-2 alias matching + coordinate ray-casting + clickable microstates, manual country stamping (`user_visited_countries`, included in Backup & Restore and Admin User cascade delete), Quick-Stamp Checklist modal, Year & OwnTracks GPS filters, Vector ↔ Live GPS Leaflet toggle, and client-side PNG snapshot export.
  - Added below-the-map **Continent Progress** (all 6 continents / 195 UN countries), **Travel DNA** archetype & category breakdown, **Corners of the Earth** extremes, and **20 Verifiable Passport Stamps** with progress dialogs.
* **Refined Hierarchical Itinerary Redesign & Offline Trip Mode Weather**:
  - Upgraded Specific Trip Plans (`TripItineraryHierarchyView.jsx`) with Two-Tier Hero Day Headers (`DAY # · Stay Location` in identical bold display font + prominent `Date`), quiet 2nd-line whispers, zero stop numbers (and category-icon Co-Pilot Map markers), in-place stop expansion, 5-tier Day Pace badges, free 1-click `✨ Optimize Order` + Undo, and `@media print` auto-expansion.
  - Upgraded the 3-Column Planning Workspace (`WorkspaceItineraryColumn.jsx`) with matching hero day headers, chronological `1, 2, 3` stop numbers matching map pins, an in-flow `⚙ Setup` drawer replacing permanent form walls, collapsible desktop Map/Bank rails, and 100% parity with all existing workspace controls.
  - Added zero-API-key **Open-Meteo Weather** (`GET /api/weather/trip/:tripId`, `GET /api/weather/point`) with `°C`/`°F` and enable/disable toggles in Settings and local offline caching (`weatherCache.js`) powering Today's Weather chip in offline **Trip Mode**.
* **Smooth Animated Cover Photo Transitions (Locations, Collections & Trips)**:
  - Replaced abrupt cover swaps with `AnimatedCoverSlideshow.jsx` (900ms GPU crossfade + subtle Ken Burns drift, `img.decode()` preloading, staggered per-card intervals, hover/off-screen/background-tab pause, WCAG pause toggle, and `prefers-reduced-motion` support) across Location Folders, auto-cover Collections, and auto-cover Trips Poster & Spotlight cards (preserving static custom user-pinned covers).

### Version 7.10.0
* **Photo-Led Trips Dashboard, Sticky Left Filter Sidebar & Cinematic Trip Cover Heroes**:
  - Added a sticky **Left Filter Sidebar** (`256px` desktop, collapsible drawer `< 1024px`) on the Trips page with theme-safe Search (name/city/notes), live-count Status filters (`All`, `Planned`, `Completed`, `Shared`), dynamic Year chips, Domestic/International scope toggles, and `Travel Footprint` / `Import Trip` shortcuts.
  - Added the **Active / Upcoming Trip Spotlight Card** (with countdown badge, traveler avatars, and 1-click `Open Trip Plan` + `Start Trip Mode`) paired with a tall `3:4` full-bleed **Poster Card Grid** featuring automatic destination photography and perceptual `in oklab` gradient fallbacks.
  - Upgraded the Specific Trip Plan header into a scroll-away **Cinematic Cover Hero Banner** above a slim `46px` sticky 6-tab bar (`1680px` widescreen Split-Screen Itinerary & Map, `1440px` bounded reading tabs), complete with a **`Change Cover`** picker (trip destination photos, image upload, direct URL, `Top / Center / Bottom` focal crop, and `Reset to Auto`) and a 3-photo **Destination Highlights** strip inside the Overview Trip Hub.
  - Extended the unified **Sticky Left Filter Sidebar** to **Locations** (with Search, Visited Status counts, searchable Country/State/Tag/Category/Source filter dropdowns, Date/Sort selectors, full Reset, cleaner card footers, and sidebar Tools) and **Collections** (with Search, Type counts, Sort, and places-only card footers), upgraded **Collection cards** with Locations-style cover images (auto-resolved member photography, curated gradient fallback, and 1-click **Cover Picker** backed up automatically via Backup & Restore), and added matching scroll-away **Cinematic Cover Hero Banners** when opening any Specific Location, Folder, or Collection.
  - **Unified `4:3` Editorial Glass Cards (Outside + Inside Folders & Collections), Uncluttered Icon Chips, Mobile Icon Buttons & Traveler Avatar Reliability**: Unified **Locations**, **Collections**, **Trips**, and inner cards inside **Opened Folders** and **Opened Collections** (complete with an expandable `Places` drawer on Collection cards) into matching full-bleed `4:3` photo cards with a slim progressive gradient frosted glass dock (feathered milk glass + dark slate ink on warm alabaster in Light Mode; smoked obsidian glass + white text in Dark Mode) and uncluttered Option 1 top-right quiet icon chips (`✓`/`◐` status dot + icon-only `Move`/`Cover` circle + inline folder title icon), converted bulky mobile action buttons (`<= 768px`) into compact accessible icon-style buttons across headers, spotlight cards, and detail heroes (keeping full text labels on desktop), upgraded traveler/companion avatars with an ordered `Immich -> profile photo -> deterministic initial` fallback chain and `tb_token` auth resolution so faces never render as blank circles, and prevented Wikipedia/Wikimedia country flags, coats of arms, maps, and SVG graphics from being used as location cover images (preferring scenic photography with compliant Wikimedia `960px` downloads, `HTTP 429` retry/multi-candidate fallback, instant featured-cover UI refresh, silent last-resort official flag fallback only when zero scenic alternates exist, non-destructive startup refresh for legacy flag PNGs, and child-city photo priority on folders and collections).
* **Trip Immich Photo Albums & Multi-Album Location Association**:
  - Link self-hosted Immich photo albums (via direct server search with photo count, date ranges, and thumbnails) or paste public shared album URLs directly to any trip plan.
  - Positioned in a dedicated **`📷 Immich Photo Albums`** section (`#trip-section-albums`) with direct sticky Jump-To bar shortcut access.
  - Automatically identifies all destinations visited across the trip (from the Places Bank, day-wise base locations, and scheduled stops) and provides 1-click association with all or selected destinations.
  - **Non-Destructive Multi-Album Preservation**: When linking an album to destinations that already have existing albums or past visit histories, TravelBuff safely appends the new visit without overwriting older records or creating duplicate entries.
  - Safe unlinking modal offering the choice to retain or clean up destination visit logs.
* **Hybrid Trip Overview & Tabbed Split-Screen Itinerary Workspace**:
  - Replaced the stacked 7-section page and Jump-To bar with a compact sticky header (`···` overflow menu + 1-click **Trip Mode** launcher) and an accessible **6-Tab Workspace**: **Overview** (Executive Bento Dashboard with Budget Progress Ring, Upcoming Booking, Route & GPS summary, Upcoming Days preview, and Trip Hub), **Itinerary** (60/40 Split-Screen pairing decluttered chronological stop cards with a sticky synchronized Co-Pilot Map supporting 2-way stop ↔ marker highlighting), **Reservations** (with category filters, Date/Cost columns, and responsive mobile cards), **Budget & Split** (unified budget tracker and split ledger), **Map** (full-width dual telemetry map), and **Media & Notes** (Immich Albums + editable Trip Notes).
  - Added inline stop reordering (`↑`/`↓`), move-to-day, quick `+ Add Stop`, inline trip-specific stop notes, and fixed day reservation pill titles/deletion, unified planned route distance calculations, chronological 1-based stop numbering, and custom stop rendering.
* **Smart GPS Trail Off-Route Proximity Detection & Formatting**:
  - **Proximity-Aware Framing**: Replaced cumbersome manual focus menus with automatic proximity detection. When recorded GPS trail points lie within `≤ 50 km` of the itinerary route, the map smoothly frames both; when recorded `> 50 km` away, it keeps the itinerary route in focus and displays a clean `"GPS Trail Off-Route."` indicator.
  - **Telemetry Precision**: Capped **Actual GPS Traveled** distance calculations to 2 decimal places (`.toFixed(2)`), eliminating unwieldy floating-point strings.
  - **UI Simplification**: Removed obsolete `"Hide Routes"` toggle and redundant camera control buttons.
* **Inline Trip Plan Map & Dual Telemetry Route Tracking**:
  - Embedded interactive map section situated between Trip Reservations and Immich Photo Albums, complete with a dedicated **`🗺️ Map`** button in the sticky Jump-To bar.
  - Side-by-side **🚗 Planned Route Distance** vs. **📍 Actual GPS Traveled** cards with dynamic delta calculations.
  - Instant layer toggles for planned paths, numbered place pins, and OwnTracks GPS trail overlays.
* **Customizable App-Wide Date & Time Display Formats**:
  - Select your preferred Date Display Format (`YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `D MMM YYYY`, `MMM D, YYYY`) and Time Format (`24h` vs. `12h`) in **Settings -> General Configurations**.
  - Persisted in user preferences with full offline caching in `localStorage` for Trip Mode and enhanced timestamp telemetry in the Travel Footprint modal.
* **OwnTracks Production Graduation & Base URL Configuration**:
  - Graduated OwnTracks tracking to full production status. Added optional static public hostname configuration (`user_configs.owntracks_base_url`) to protect webhook endpoints from LAN IP shifts or reverse-proxy changes.
  - Interactive setup walkthrough modal `(i)` with tabbed guides for iOS and Android.
* **Global Travel Footprint Map Shortcut**:
  - Direct **`🌍 My Travel Footprint`** launcher added directly inside `Settings -> Integrations & AI -> OwnTracks GPS Tracking`.
* **Planning Workspace Pin Restoration**:
  - Restored scheduled itinerary place pins on the 3-column workspace map regardless of active column folder filters, resolving string/number ID equality mismatches.
* **Built-in `node:sqlite` Backend & Dependency Security Hardening**:
  - Migrated the SQLite backend (`db.js`) from the native `sqlite3` npm package to Node.js's built-in `node:sqlite` driver (`Node.js >= 22.13.0`), completely removing `sqlite3`, `node-gyp`, `prebuild-install`, and `tar` transitive dependencies (resolving all `tar`, `ws`, `cross-spawn`, and `minimatch` security advisories with zero native C++ compilation in Docker builds) while remaining 100% compatible with existing `travelbuff.db` databases.

### Version 7.9.0
* **AI Prompt-Based Trip Discovery & 2-Phase Itinerary Builder (`Plan New Trip -> AI Assisted` & `✨ AI Plan`)**:
  - Choose between **✨ Write a Prompt (AI Discovery)** and **📍 Select Saved Locations Manually** on Step 2 of the AI Assisted trip wizard.
  - **Pre-Filled Default Prompt & `[Location: ...]` Tag**: Step 2 pre-fills a structured text prompt with all Step 1 trip parameters (duration, dates, arrival time, domestic/international scope, travelers, budget, notes) and an explicit `[Location: ...]` tag for entering either a single destination for all days or day-wise locations.
  - **2-Layer Missing Destination Safeguard**: Pre-validates prompt text before calling the AI and handles non-conversational AI clarification requests (`needs_more_info`) with an inline warning and a 1-click **+ Insert [Location] Line** helper button.
  - **Specific Trip `✨ AI Plan` Scoping & Live Progress**: Clicking **✨ AI Plan** inside a trip now includes only the locations/places selected for that trip (never dumping your entire database when none are selected) and displays live step-by-step status updates.
  - **2-Phase Execution**: Phase 1 populates confirmed destinations and places into your **Locations** library first (gracefully adding the place with empty coordinates/photo/notes if Wikipedia or geocoding cannot find it), and Phase 2 builds your trip itinerary linked to those saved places.
* **Live Collaborative Trip Sharing with Local Users**:
  - Share any trip with other users on the same TravelBuff instance with **👁️ View-Only** or **✏️ Co-Editor** permissions via the **🔗 Share** button in the trip header.
  - **Clean View-Only Experience**: Opening a shared trip with **👁️ View-Only** permission cleanly hides all edit/add buttons across Trip Planning and Trip Mode (expenses, split configuration, budget limits, currency rates, reservations, notes, travelers, and transit editors) while keeping read, print, CSV export, and 1-click **Make a Copy to My Trips** available.
  - Collaborators receive real-time WebSocket updates and automatic read-through access to the trip's locations, places, photos, and companions without polluting their personal **Locations** or **Collections** libraries (`is_shared_external: 1`).
  - Expense splits and traveler lists accurately attribute `'self'` to the Trip Owner's Display Name for collaborators.
* **Native SMTP Email Notifications & Self-Service Password Recovery**:
  - Administrators can configure SMTP settings (Host, Port, TLS mode, Auth credentials, From address) and send test emails in **Settings -> Email & SMTP Settings** using a zero-dependency native Node.js SMTP client.
  - Supports 7 email workflows: (1) Trip Share invitation emails, (2) **Trip Left / Access Removed** notification emails sent to both the collaborator who left and the main trip owner, (3) **📧 Email Trip Summary** alongside Print in the Print/Export modal, (4) **📧 Email Settlement** in the "Who Owes Whom" expense split section, (5) Admin account creation & password reset emails, (6) Self-service **"Forgot password?"** 6-digit verification code recovery on the login screen, and (7) Automated upcoming trip countdown reminders (`Off`, `1`, `3`, or `7` days before departure).
* **Direct In-App Feedback (`admin.travelbuff.app`)**:
  - Submit Bug Reports, Feature Requests, and General Feedback directly from the User Profile dropdown menu (with a temporary 3-day `NEW` highlight upon installing v7.9.0) or **Settings -> Help & Guided Onboarding**, secured with Ed25519 signatures, Proof-of-Work verification, and local rate limiting.
* **Light Theme Modal Contrast & UI Polishing**:
  - Added global `.modal-content` styling in `App.css` ensuring high-contrast surface backgrounds and clear text legibility in both light and dark themes.
  - Resolved low-contrast badge backgrounds and unpadded layouts in the **Import Trip** and **Import Document** modals.
* **Mobile Specific Trip Scroll Fix**:
  - On mobile viewports (`<= 768px`), the trip header and section jump-bar now scroll naturally with the page so your itinerary, map, and expenses have full vertical screen space.
* **Security Hardening & Docker Runtime Fix**:
  - Remediated 6 dependency security advisories via npm overrides (`body-parser`, `follow-redirects`, `minimatch`, `multer`, `qs`, `undici`), verifying 0 vulnerabilities on scanner audits.
  - Updated production Dockerfile runtime packaging to bundle all root service modules (`COPY core/*.js ./`), resolving module resolution issues in containerized deployments.

---

### Version 7.8.0
* **Personal Account Profiles & Immich Face Profile Linking**:
  - Self-service Display Name / Full Name configuration in both the User Profile modal and Settings (`#section-profile`).
  - One-click association with recognized face profiles on self-hosted Immich servers, syncing avatar face thumbnails across the application.
  - Seamless backup and restore (`/api/backup/export` and `/api/backup/restore`) preserving profile metadata.
* **Trip Owner Default & Removable Participation**:
  - The Account Owner is included by default as a traveler on all trips with their avatar thumbnail.
  - Can be cleanly removed in **Manage Travelers (`👥`)** for companion-only trips, dynamically adjusting split divisors and member pools.
* **Trip Expense Splitting, On-Behalf Payments & Pairwise Bilateral Settlement**:
  - Added per-expense **Paid By** (`Me (You)` or any trip companion) and **Split / For Whom?** (`🤝 Split (N-way)`, `👤 Personal — For <Payer>`, and `💸 Paid for <Companion> (100% reimbursement)`) controls across both Trip Planning and offline Trip Mode.
  - Added **💰 Main Split Member** vs **👥 Family / No Split** role toggles and configurable **Split Across (`N` Shares)** inside **Manage Travelers**, plus inline companion creation. Non-paying companions are automatically excluded from the **Member Spend & Split Balance Breakdown** table.
  - Built a pairwise bilateral settlement engine with direct debt netting, accurately calculating debts when companions or non-active members pay on behalf of someone, eliminating false cross-member debts.
  - Scoped the **Budget Spend Tracker (`Me`)** and **My Spend by Category** chart to the main user's actual trip cost (`My Split Share + My Personal Spend`, including expenses paid on your behalf by a companion and excluding expenses you paid strictly for someone else), while displaying `Paid by Me` (out-of-pocket) and `Group Total` alongside it.
  - Added structured 3-section CSV exports (Summary & Member Breakdown, Final Settlement Summary, Detailed Ledger) and updated Print view.
* **Full-Page Trip Workspace, Sticky Section Jump-Bar & Focus Mode**:
  - Replaced the floating Trip Details modal with a spacious **Full-Page Trip Workspace** below the top header bar, with top-right close button navigation, a sticky section jump-bar, **🎯 Focus 1 Section** mode, collapsible `+ Log Expense` forms, horizontal `Day 1..N` jump chips, and modal-safe Escape key handling.

---

### Version 5 (v5)
* **Dynamic 160+ ISO World Currencies**: Expanded Base Currency configurations in Settings and Trip Planner from static lists to all official ISO 4217 world currencies (~160+) dynamically resolved via browser-native `Intl.supportedValuesOf('currency')` and `Intl.DisplayNames`.
* **Searchable Currency Combobox Component**: Added custom searchable combobox (`SearchableCurrencySelect`) allowing instant search filtering by currency code (e.g. `CAD`), currency name (e.g. `Rupee`, `Euro`, `Yen`), and currency symbol (e.g. `€`, `₹`, `$`).
* **Pinned Popular Currencies**: Top 12 major world currencies (USD, EUR, GBP, INR, JPY, CAD, AUD, CHF, SGD, AED, CNY, NZD) pinned at the top for 1-click selection.
* **Theme-Aware UI**: Formatted dropdown colors and map pins using CSS root theme variables, seamlessly adapting to Light Mode, Dark Mode, and custom themes.
* **External API Usage Logs & CSV Export**: Added dedicated 6-month API request tracking panel with exportable CSV logs.

---

### Version 4 (v4)
* **Database-Persisted `JWT_SECRET`**: Auto-generates and persists a secure 64-character secret in `/data/travelbuff.db` (`app_config` table). User sessions, JWT tokens, and WebSockets now survive container restarts and Docker updates without requiring re-login.
* **3-Port Environment Isolation**:
  - Local Dev (`npm run dev`): `http://localhost:3000` (Vite) / `3001` (API).
  - Local Docker Test: `http://localhost:4000`.
  - Docker Hub Production (`docker-compose.yml`): `http://localhost:5000`.
* **Express SPA Asset Guard**: Updated catch-all route in `server.js` to return HTTP `404` for missing static files (`/assets/`), preventing HTML from being returned for script modules.
* **Network-First Service Worker Strategy**: Configured navigation requests network-first when online, ensuring fresh asset hashes on container deployments.

---

### Version 3 (v3)
* **Automatic 401/403 Stale Token Invalidation**: Automatically logs out users when `/api/auth/me` returns `401` or `403` status codes, preventing broken logged-in states.
* **Client WebSocket Lifecycle Guard**: Guarded against duplicate socket connections and duplicate close triggers.
* **PWA Service Worker Cache Upgrade**: Purged stale browser app shell caches on updates.

---

### Version 2 (v2)
* **Separate Repositories Setup**: Split TravelBuff into core application repository (`travelbuff`) and container distribution repository (`travelbuff-docker`) linked via Git Submodule.
* **Automated Security Audit & Pre-Sync Gate**: Added `npm audit --audit-level=high` prebuild checks.
* **Theme-Aware SVG Teardrop Map Pins**: Upgraded Leaflet map markers to 36x42 SVG teardrop pins with drop shadows, crisp white outlines, and theme-adaptive colors.
* **Automatic Background Geocoding & Error Warning Badge**: Background auto-geocoding for unlocated places with `⚠️ Missing location coordinates` warning indicator on place cards.

---

### Version 1.3.0
* **AI Location-First Extraction & Tagging**: Updated AI import extraction prompt to resolve top-level locations first and automatically link places of visit to their corresponding parent locations.
* **Duplicate Prevention & Non-Location Filtering**: Filtered duplicate entries and non-specific location text from AI geocoding and resolution.

---

### Version 1.2.9
* **Docker & Docker Compose Deployment Guide**: Added official Docker container deployment instructions.
* **Official Docker Repository**: Documented official image `abhishekkharvadi/travelbuff:latest`.
* **Production-Ready Compose Template**: Provided sample `docker-compose.yml` configuration file with persistent volume mounts (`/app/data` and `/app/data/uploads`) and lifecycle commands (`up`, `logs`, `down`).

---

### Version 1.2.8
* **Comprehensive Documentation Overhaul**: Reorganized and expanded guide documentation into structured, non-technical sections reflecting exact code behavior.
* **Collections Guide & Real-World Examples**: Detailed manual vs. auto-grouping rules with 5 concrete real-world usage examples.
* **Trip Planner Workspace**: Detailed 2-step setup wizard (Manual vs AI Assisted), 3-column workspace, sub-tabs (`Itinerary`, `Budget`, `Notes`), home distance estimates, and hotel stay anchors.
* **Expense Engine & Multi-Currency**: Documented planned vs. actual budget tracking, multi-currency conversions, custom exchange rates, category breakdown charts, and receipt attachments.
* **Trip Mode & 100% Offline Sync**: Documented mobile-optimized single-screen companion view, 100% offline local sync, quick expense logging, 2km nearby food finder with 1-click itinerary bookmarking, instant booking vouchers, and OwnTracks GPS log imports.

---

### Version 1.0.0
* Initial release of TravelBuff:
  - Offline-first storage with automatic cross-device sync.
  - Nested destination folders, tags, and visited status indicators.
  - Interactive map integration with step-by-step numbered route markers.
  - Daily trip itineraries, active trip view, booking reservations, and multi-currency budgeting.
  - Smart travel guide importer for web pages and documents.
  - Companion photo syncing, GPS log importing, and saved home locations.
