# Changelog - TravelBuff

All notable changes to TravelBuff will be documented in this file.

## [v8.3.1] - 2026-12-31

### 🛠️ Bug Fixes — Relevance-First Search, Trip Emailing & PDF Print Table Layouts
- **Relevance-First Search Ranking Across Locations, Collections, Global `⌘K` / Home Search & Pickers (`src/utils/searchRanking.js`, `Locations.jsx`, `Collections.jsx`, `useUniversalSearch.js`, `SearchableSelect.jsx`, `TripPlanning.jsx`, `TripsDashboardView.jsx`)**:
  - Built a shared, zero-dependency pure JS ranking module (`src/utils/searchRanking.js`) with Unicode NFD diacritic/accent folding (`Zurich` → `Zürich`), separator-aware multi-word tokenization (`kyoto temple`), bounded 1-edit Damerau-Levenshtein typo forgiveness on primary names (`len >= 4`), field-weighted scoring (`name` > `state/country` > `tags` > `places` > `notes` > `ancestor/children`), and OSM Nominatim autocomplete ranking combining primary-name match with OSM `importance`.
  - **Locations (`Locations.jsx`)**: Replaced `O(L × P)` nested loops with `useMemo` pre-indexed `Map` lookups (`locationById`, `locationsByParentId`, `placesByLocationId`), added tag matching to Locations search, ranked OSM Nominatim location/place autocomplete results, preserved `date-desc` when idle, switched automatically to Relevance ordering while typing (with manual sort override), and added subtle indirect match-reason hint pills (`Matched place: …`, `Tag: …`, `Includes …`, `Matched in notes`).
  - **Collections (`Collections.jsx`)**: Ranked sidebar collection searches by relevance with `0.5×` demotion on indirect-only System Collection hits (so direct user collections like `Japan 2026` outrank `Visited Places`, while searching `"Visited"` keeps `Visited Places` #1), preserved `default` order when idle, added indirect match-reason pills, and ranked manual location/place tree picker & auto-rule composer search results.
  - **Global `⌘K` Command Palette & Home Search (`useUniversalSearch.js`, `HomePage.jsx`, `CommandPalette.jsx`)**: Ranked every category (`Trips`, `Locations`, `Places`, `Collections`, `Countries`, `Reservations`, `Notes`, `Saved Guides`, `Tagged Items`, `Commands`) *before* slicing so exact/prefix matches (e.g., `"in"` → `India` #1) are never dropped by raw IndexedDB UUID or array order; prioritized matching **Quick Actions** at the top of search results so typing `"Locations"` or `"Collections"` immediately surfaces **`Open Locations`** / **`Open Collections`** first; renamed `"Browse Locations Library"` → **`"Open Locations"`** for consistency with `"Open Trips"` and `"Open Collections"`.
  - **Dropdowns & Trip Pickers (`SearchableSelect.jsx`, `TripPlanning.jsx`, `TripsDashboardView.jsx`)**: Applied relevance ranking across reusable & inline `SearchableSelect` menus, Trip Wizard location/collection pickers, Workspace Add Locations / Places Bank search, Travelers modal search, New Folder/Place Nominatim autocomplete, and Trips Dashboard search.
- **Fixed "Print or Email Trip Details" HTTP 400 & Expense Settlement Email Flow (`src/utils/tripEmailHtml.js`, `utils/tripEmailPayload.js`, `TripPlanning.jsx`, `server.js`, `emailService.js`)**:
  - Fixed `POST /api/trips/:id/email-summary` failing with HTTP `400` (`"Recipient email(s) and selected trip sections are required."`) by sending canonical `snake_case` (`to_emails`, `date_range`, `sections_html`) from `TripPlanning.jsx` and adding backward-compatible `camelCase` fallback normalization on the backend.
  - Fixed the sibling `POST /api/trips/:id/email-settlement` flow (`to_emails`, `currency`, `total_spent`, `member_balances`, `settlements[].from/to/amount/note`) and added server-side collaborator email lookup when recipients are left blank as prompted in the UI.
  - Fixed email edge cases: added client-side validation when zero sections are selected or recipient email syntax is invalid, emitted clean empty-state cards for checked sections with 0 items (such as Notes), parsed reservation JSON `details` cleanly instead of outputting raw JSON, escaped all user-supplied HTML, and rebuilt `wrapEmailLayout()` + all email templates into a 2-layer cross-client **Light & Dark Editorial table layout** (complete `@media (prefers-color-scheme: dark)` + Outlook `[data-ogsc]`/`[data-ogsb]` rules, off-white `#fafbfc`/`#f3f6fa` surfaces with zero bare `#ffffff` backgrounds, explicit ink colors on every element, and zero CSS `linear-gradient(...)` behind text) so Apple Mail, Zoho Mail, Gmail, and Outlook stay razor-sharp in both light and dark inbox modes.
  - Upgraded outgoing email CTAs to **Option A (Audience-Aware CTA + Originating Instance Link)**: Trip Details and Expense Settlement emails now feature **`Download TravelBuff`** (`https://travelbuff.app`) as their primary button, quietly include originating instance attribution (`Sent from <host> · Open instance ↗`) and an active **View Live Interactive Itinerary ↗** (`#/share/<token>`) link only when `Public Instance URL` is a routable public domain (suppressing `localhost` and private LAN IPs), while internal account emails (*Shared Trip*, *Credentials*, *Password Reset*, *Upcoming Trip Reminders*, *SMTP Test*) use **`Open My TravelBuff`** (with trip deep-links) and a footer **`Download TravelBuff`** link.
- **Fixed Unreadable PDF / Print Table Spacing, Dark-Mode Print Contrast & Pagination in "Print Selected" (`src/App.css`, `TripReservationsTab.jsx`, `TripPlanning.jsx`)**:
  - Replaced legacy `@media print` 4-column `.reservations-table` widths with balanced 5-column widths (`Type 13%`, `Title 22%`, `Date 12%`, `Details 39%`, right-aligned `Cost 14%` with `tabular-nums`, repeating `thead`, and clean wrapping).
  - Gave the 8-column **Member Spend & Split Balance Breakdown** table a dedicated `.split-breakdown-table` class with compact `@media print` typography, concise print headers, `tabular-nums`, accessible emerald/crimson net balance contrast, and balanced widths across all 8 columns (`100%` total) instead of inheriting 6-column `.expenses-table` widths.
  - Gave the 4-column **Who Owes Whom** table a dedicated `.settlement-transfers-table` print layout (`18% / 18% / 18% / 46%`), audited the 6-column **Trip Expenses** `.expenses-table` print widths (`15% / 23% / 15% / 14% / 20% / 13%`) with self-contained wrapping category & `.tb-exp-split-pill` split/paid-for buttons (preventing `"Entertainment"` or long `"Paid for ..."` pills from overflowing into neighboring columns), and removed outer-card `break-inside: avoid` from `.expense-split-summary-card` for clean multi-page pagination.
  - **Full Dark-Mode Print Parity & Pagination Hygiene**: Overrode all semantic dark-mode accent CSS variables (`--accent-purple-text`, `--accent-emerald-*`, `--accent-amber-text`, `--accent-red-text`, `--accent-secondary`, `--endpoint-*`), day pace pills (`.tb-pace-pill`), rain percentages, reservation/category pills, note date badges, and the budget progress track inside `@media print` so PDFs exported while Dark Mode is active render in crisp high-contrast ink on white paper; hid decorative emoji prefixes (`🤝`/`💸`/`👤`) on printed split headings & pills to eliminate macOS Chromium PDF vertical stretch smudges; kept day headers, section headers, and the spend pie chart + legend intact across page breaks, and removed `.container.container-full-trip` print bottom padding to eliminate blank trailing PDF pages.
- **Fixed Home Page `"Today's Trip"` vs User-Selected `"Active Trip"` (`src/utils/activeTripUtils.js`, `utils/homeService.js`, `HomePage.jsx`, `TripPlanning.jsx`, `TripMode.jsx`, `App.jsx`)**:
  - Preserved the user's explicitly starred **Active Trip** (`notes.isActive === true`) untouched across Trips Dashboard, Trip Mode, and Home — never filtering, re-sorting, or automatically overwriting the user's Active Trip when opening Trip Mode for another trip.
  - Updated the Home Page spotlight hero whisper, status badge, offline card, and ambient weather options to display **`Today's Trip`** (`Today's Trip: Day X of …` / `TODAY'S TRIP · DAY X OF N`) whenever a trip falling on today's date differs from the user's starred Active Trip (or none is starred), reserving **`Active Trip`** strictly for the user-selected Active Trip. Also fixed `currentDayNum` so past-dated pinned Active Trips do not display a stale `Day N of N` label.

## [v8.3.0] - 2026-12-30

### 🚀 Public Trip Sharing, Editorial PDF Export, Live FX, Instant-First Boot & UX Fixes
- **Public Read-Only Shareable Trip Links — Privacy-Hardened (`trip_public_links`, `utils/publicTripSanitizer.js`, `PublicTripView.jsx`, `TripPlanning.jsx`, `router.js`, `server.js`, `db.js`)**:
  - Added owner-managed public link CRUD (`GET/POST/PATCH/DELETE /api/trips/:tripId/public-link`) inside the trip Share modal with 1-click **Generate Public Link**, **Copy Link**, **Open Preview**, **Regenerate** (invalidates previous token), **Revoke**, optional expiration presets (`Never`, `7 days`, `30 days`, `90 days`), and opt-in toggles for sanitized Bookings and Trip Notes.
  - Added rate-limited unauthenticated `GET /api/public/trips/:token` backed by a strict server-side allowlist sanitizer (`utils/publicTripSanitizer.js`) that strips all expenses, exchange rates, split details, reservation confirmation codes, PDF/ticket attachments, OwnTracks GPS logs, `user_addresses`, companion contact info, and user credentials—returning uniform `404` for invalid, revoked, or expired tokens.
  - Built standalone lazy-loaded `#/share/:token` **`PublicTripView.jsx`** (keyless OpenStreetMap Leaflet route map, day filters, collapsible hierarchical itinerary, optional bookings summary & read-only notes/checklists, theme toggle, and Print / PDF) and integrated `trip_public_links` into Backup Export, Restore (with user remapping & collision-safe tokens), Trip deletion, and Admin User deletion.
- **Editorial Print / PDF Itinerary Dossier (`TripPrintMasthead.jsx`, `utils/qrCodeSvg.js`, `TripItineraryHierarchyView.jsx`, `TripReservationsTab.jsx`, `ChecklistRenderer.jsx`, `App.css`)**:
  - Added a dedicated print-only `<TripPrintMasthead />` featuring an offline, zero-dependency vector SVG QR code (`src/utils/qrCodeSvg.js`) pointing to active public share links, trip stats strip, destinations, and travelers.
  - Upgraded `@media print` with light-paper tokens overriding Dark Obsidian, automatic print expansion of collapsed days, stop details (addresses, descriptions, trip stop notes), and collapsed checklists, crisp full-width bookings tables (`thead { display: table-header-group; }`), and clean `break-inside: avoid` pagination across both Specific Trip Plans and `PublicTripView`.
- **1-Click Live Currency Exchange Rate Refresh with Strict Historical Guardrails (`utils/fxService.js`, `src/utils/fxEligibility.js`, `server.js`, `TripPlanning.jsx`, `TripMode.jsx`)**:
  - Added zero-API-key `GET /api/fx/rates` (Frankfurter/ECB primary + automatic Open ExchangeRate-API 160+ currency fallback, 12-hour in-memory cache, inverted to `1 FOREIGN = rate BASE`).
  - Enforced strict visibility rules via `evaluateFxRefreshEligibility()`: **`↻ Fetch Live Rates`** appears **ONLY** on editable **International** trips where `baseCurrency` and at least one saved/expense/selected currency are covered by v8.3.0, and is automatically hidden once a trip is marked **Completed** (`visited === 1`) or past its **End Date**, while permanently displaying the last fetched rate number and exact fetch date & time (`trips.notes.fxMeta`). Fixed `handleAddRate` to upsert rates in place instead of inserting duplicates.
- **Instant-First Fast-Boot Architecture (Option 2A) & Zero-External Startup (`public/fonts/`, `index.html`, `public/sw.js`, `vite.config.js`, `server.js`, `App.jsx`, `HomePage.jsx`, `MapView.jsx`, `main.jsx`)**:
  - Self-hosted OFL variable WOFF2 fonts (`Inter` + `Outfit`) in `public/fonts/`, pre-cached on SW install and served with `immutable` headers; removed all `fonts.googleapis.com`, `fonts.gstatic.com`, and `unpkg.com` Leaflet calls from `index.html` and `sw.js`, moving Leaflet JS/CSS to on-demand bundled imports in `MapView.jsx`.
  - Added zero-dependency build-time Brotli (`.br`) and Gzip (`.gz`) pre-compression in `vite.config.js` with `Accept-Encoding` static middleware and `immutable` caching on `/assets/*`, plus expanded `dist/precache-manifest.json` to precache both `HomePage` and `TripMode`.
  - Added inline theme bootstrap + HTML App-Shell skeleton in `index.html`, synchronous session hydration in `App.jsx` (removing the blank startup spinner), **Option 2A Instant Cache-First HTML Shell** (`< 5 ms` boot + background revalidation posting `TB_APP_UPDATE_READY` → `"Update ready · Reload"` pill), post-paint deferral of WebSocket/auth/OwnTracks/Immich checks, and per-user stale-while-revalidate Home snapshots (`tb_home_summary_v1_${userId}`) with `5s` timeout.
  - Added the strict **Startup & Loading Performance Guardrail** to `GEMINI.md` preventing future regressions to Home Page or Trip Mode load times.
- **Trip Mode Day Transactions List in `Tickets & Budget` (100% Offline-First, `TripMode.jsx`)**:
  - Added a **`Day's Transactions`** card directly inside `TripMode → Tickets & Budget` showing the viewed day's logged expenses newest-first with day subtotal, inline day switcher, original + converted base amounts, split/payer cues, 1-tap receipt preview, and offline-safe 2-tap Delete to make recent entries visible and prevent duplicate logs. Fixed `handleQuickExpenseSubmit` to stamp `displayDayStr || currentDayStr` and `created_at`.
- **Bug Fix 1 — Un-Trimmed Full-View Notifications & `"View All"` Modal (`NotificationsModal.jsx`, `homeActionService.js`, `App.jsx`, `HomePage.jsx`, `App.css`)**:
  - Removed single-line ellipsis truncation on notification titles and subtitles in the navbar `🔔` Bell Popover and Home `Needs Attention` card by switching to unwrapped full-width stacked rows and fixing mobile popover viewport margins (`<= 640px`).
  - Added a lazy-loaded native modal `<dialog closedby="any">` **`NotificationsModal.jsx`** opened via **`View all`** showing every active notification (no 4/8-item cap) with category filters (`All`, `Check-Ins`, `Overdue Trips`, `Trip Gaps`, `Imports`), inline Snooze/Ignore, and `Snoozed & Ignored` restore.
- **Bug Fix 2 — Clear Inline Validation Errors When Adding/Editing Trip Notes (`src/utils/noteValidation.js`, `TripPlanning.jsx`, `TripMode.jsx`, `App.css`)**:
  - Removed deceptive `disabled={!noteContent.trim()}` blocking on Save/Update buttons across Planning Mode and Trip Mode note forms (both modal and inline edit), keeping Title optional (defaulting to `"Trip Note"`).
  - Added trim-aware validation (`validateTripNoteInput()`), accessible inline error banners & field errors (`aria-invalid="false"` by default, flipping to `"true"` + conditional `aria-describedby` + error icon when invalid, auto-focusing the invalid input), `try/catch` save error handling, and global `.btn:disabled` styling in `src/App.css`.

## [v8.2.0] - 2026-12-26

### ⚡ Power Navigation, Offline Checklists, Date-Aware Notes, Smart Check-Ins & Performance
- **Planning-Mode Global `⌘K` / `Ctrl+K` Command Palette (`CommandPalette.jsx`, `useUniversalSearch.js`, `countryIndex.js`, `App.jsx`, `HomePage.jsx`)**:
  - Extracted universal search into the shared `useUniversalSearch` hook backed by a lightweight `12 KB` `countryIndex.js` (avoiding pulling `345 KB` `worldAtlasGeo.json` into the entry shell) so Home's centerpiece bar and the Command Palette stay 100% consistent.
  - Added a lazy-loaded native modal `<dialog closedby="any">` **Command Palette** (with Safari backdrop-dismiss fallback, overscroll containment, ARIA combobox `↑`/`↓`/`Enter`/`Esc` keyboard navigation, and a compact top-bar `🔍 ⌘K` / `Ctrl K` trigger in Planning Mode — intentionally omitted inside Trip Mode to keep the on-the-road header clean).
  - Centralized `⌘K` / `Ctrl+K` handling in `App.jsx`: focuses Home's centerpiece input directly when on online Home, and opens `CommandPalette` across Trips, Atlas, Locations, Collections, Settings, and offline Home with Trips, Locations, Places, Bookings, Trip Notes/Checklists, Collections, lazily fetched Saved Guides, World Atlas Countries, Quick Actions (`Switch to Trip Mode`, `Log Expense`, `Toggle Light/Dark Theme`, `Import`, `Notifications`, `Account`, `Settings`), and StrictMode-safe 1-click **Travel AI / Destination News** handoff to Home.
- **Always-on-Top Offline Packing & Pre-Trip Checklists (`checklistUtils.js`, `ChecklistRenderer.jsx`, `TripMediaNotesTab.jsx`, `TripOverviewTab.jsx`, `TripPlanning.jsx`, `TripMode.jsx`)**:
  - Automatically renders any `trip_notes.content` containing standard markdown tasks (`- [ ]` / `- [x]` / `* [X]`) as an interactive checklist pinned above regular text notes across Planning `Media & Notes`, `Trip Overview`, and offline `TripMode → Notes` (preserving surrounding prose, indentation, and line endings).
  - Features live `<progress>` completion bars, rapid-tap optimistic state protection, `44px` mobile touch targets in Trip Mode, `All` / `Remaining (N)` filter toggle (`>= 6` items), `Reset` all, inline **`+ Add checklist item`**, `isReadOnlyTrip` protection, compact **`Trip Overview`** progress previews (`✓ 8/12 packed · 67%`), and a **`+ Packing Checklist`** starter template picker (*International Flight Essentials*, *Road Trip Kit*, *Beach & Warm Weather*, *Cold Weather & Hiking*, *Blank Checklist*) that defaults to appending deduplicated items into your existing checklist (with a subtle *"Create as a separate checklist"* toggle for Pre-Trip Tasks, Kids' Bag, or Souvenirs).
- **Date-Aware Trip Notes — Offline `Today` Highlights (`noteDateUtils.js`, `db.js`, `clientDb.js`, `server.js`, `tripViewUtils.js`, `TripPlanning.jsx`, `TripMediaNotesTab.jsx`, `TripMode.jsx`)**:
  - Added backward-compatible `trip_notes.note_date` (Dexie `v14`, Trip Clone/Import preservation, and Automatic Date Propagation when shifting or shortening a trip).
  - Added a **`Day / Date`** selector to Add/Edit Trip Note forms (`Auto-detect from note text (Default)`, concrete trip days, or `General (Don't pin to Today)`) alongside subtle `📅 Day N · Date` / `✨ Auto · Day N` badges on note cards.
  - Zero-dependency auto-detection (`noteDateUtils.js`) recognizes day markers (`Day 3`, `Day 2-3`, `D3`), ISO dates, and natural calendar dates strictly constrained to the trip's actual dates while skipping general packing lists unless explicitly pinned — surfacing matching notes in a collapsible **"📌 Notes for Today"** card on Trip Mode's `Today` tab 100% offline.
- **OwnTracks Auto-Check-In Hints in Trip Mode & Global Notifications (`owntracksCheckin.js`, `homeActionService.js`, `server.js`, `db.js`, `App.jsx`, `HomePage.jsx`, `TripMode.jsx`, `Settings.jsx`)**:
  - Added pure dwell detection (`utils/owntracksCheckin.js`) handling both contiguous multi-ping stays and battery-friendly **Significant-Changes stationary gaps** (protected by `<= 100m` accuracy filtering, `<= 15 km/h` velocity guardrail, `45 km/h` departure travel-time subtraction against drive-bys, a `6h` gap cap, `+4h` cross-midnight lookahead, and live same-day trailing checks), backed by a non-breaking `idx_gps_logs_user_ts` index in `db.js`.
  - Added `GET /api/owntracks/checkin-candidates/:tripId` (Trip Mode `Today` itinerary stops) and `GET /api/owntracks/checkin-notifications` (7-day local lookback with `<1ms` fast-path exit across owned active/ongoing trips **and** unvisited saved **Library Places** for spontaneous day trips, automatically excluding saved Home/Work `user_addresses` within `150m` and configurable via `Settings → Integrations & AI → OwnTracks`).
  - Surfaces 1-tap **`✓ Mark Visited`** hints in Trip Mode's `Today` tab and in the global **`🔔` Bell Popover & Home Needs Attention Inbox** with shared cross-surface Snooze (`Tomorrow` / `3 days` / `1 week`), Ignore, and Restore persisted in SQLite `dismissed_notifications`, plus instant refresh (bypassing the 2-minute live-ping throttle) immediately after manual or scheduled **OwnTracks Recorder** pulls—feeding directly into **World Atlas** and **Passport Stamps**.
- **`React.lazy()` Route Code-Splitting, Asset Trimming & Cold-Start Offline `TripMode` Pre-Cache (`App.jsx`, `ChunkErrorBoundary.jsx`, `AirportPicker.jsx`, `vite.config.js`, `public/sw.js`, `server.js`)**:
  - Converted top-level routes and heavy modals to `React.lazy()` with hover/focus prefetching, a calm `<RouteSkeleton />`, and a resilient `<ChunkErrorBoundary />` (distinguishing offline uncached views with a 1-click **Open Trip Mode** CTA from online post-upgrade chunk reloads guarded against loops).
  - Dynamically loaded the `646 KB` `airports.json` dataset on `AirportPicker` focus and split `react-vendor`, `dexie-vendor`, `leaflet-vendor`, `icons-vendor`, `atlas-geo`, and `airports-data` chunks — slashing initial JS boot by >80%.
  - Added a Vite build plugin emitting `dist/precache-manifest.json` (served with `Cache-Control: no-cache, no-store, must-revalidate`) and updated `public/sw.js` (`travelbuff-v8.2.0`) to pre-cache entry + `TripMode` chunks on install so offline flights work cold-start without prior visits, while also fixing the pre-existing `sw.js` `includes('ws')` substring match bug.

## [v8.1.0] - 2026-12-22

### ✨ Visual Clutter Reduction & UX Polish
- **Mobile `TripMode` 3-Pill Overhaul (100% Offline-First)**:
  - Replaced the cramped `480px` vertical scroll wall with a responsive layout (`max-width: 680px`, safe-area bottom clearance) led by a compact Trip Masthead (title, shared role badge, dates, companions, and clickable GPS distance pill) and an accessible 3-pill segmented tab bar (**`Today`**, **`Tickets & Budget`**, **`Notes`**).
  - **`Today`** opens straight into the v8.0.0 Two-Tier Hero Day Header (`DAY # · Stay Location`, day selector, stay whisper, offline-cached Open-Meteo weather chip, stop count & planned km), clean **unnumbered** chronological stops (eliminating legacy alphabetical index badges), `44×44px` thumb-friendly `Navigate` and `✓ Visited` toggle buttons, read-first 5-line stop notes, and a compact `Nearby Food · Trail Map · Pull GPS` utility bar.
  - **`Tickets & Budget`** pins Today's Reservations with 1-tap offline `View Ticket` above collapsible **All Trip Reservations** and **Group Split & Who Owes Whom** drawers alongside the Budget Progress Bar, `CSV Export`, and `+ Log Expense`.
  - **`Notes`** adds category filter chips, read-first 5-line note previews, and full offline **inline Edit Note** (`Save` / `Cancel`) while preserving read-only locks on View-Only shared trips.
- **Opened Location & Folder Sub-Tabs, `+ Add to Trip`, Read-First Notes & Light Alabaster Fixes (`Locations.jsx`)**:
  - Re-prioritized both **Opened Locations** (`Places (N)` | `Notes & Photos (N)` | `History (N)`) and **Opened Folders** (`Sub-Locations (N)` | `Notes & Photos (N)` | `History (N)`) beside the sticky map so Places to Visit and Sub-Locations appear immediately above the fold, with a dedicated mobile **`Map`** toggle pill (`<= 768px`).
  - Added an anchored **`+ Add to Trip`** popover (`PlaceAddToTripPopover.jsx`, switching to a bottom sheet on mobile) on every Place card to append spots directly to any editable trip and day, with duplicate-stop protection across both Locations and Home AI suggestions (flagging already-added trips with their scheduled day, smartly defaulting to the next available trip, and preventing duplicate inserts).
  - Replaced always-open notes `<textarea>` fields with the shared read-first **`ExpandableNotes`** component (showing full prose for `≤ 5` lines, revealing **`More` / `Show less`** only when rendered height exceeds 5 lines, plus an inline **`Edit`** button with `Save` / `Cancel` and stray `"null"` filtering) across Location Notes, Folder Notes, Place cards, and Trip Mode.
  - Upgraded Visit History entries to clickable `#/trips/<slug>` links and eliminated hardcoded dark hex surfaces (`#1c1b22`, `#1a1a24`) for crisp **Light Alabaster** theme parity.
- **Settings Progressive Disclosure, Scheduled OwnTracks Recorder Pulls & Dynamic Version Copy (`Settings.jsx`, `server.js`, `db.js`)**:
  - Wrapped secondary/advanced integration and system configs (`Immich Alternative URL`, `Custom AI Endpoint / Firecrawl`, `Google Maps`, `OwnTracks`, `SMTP`, `Telemetry`, `External API Usage Logs`, and `Database Maintenance`) inside native `<details class="tb-settings-disclosure">` drawers with live status pills (`Configured`, `Connected`, `Not configured`, `Protected`).
  - Added a server-side **OwnTracks Recorder Auto-Pull Scheduler** with a configurable **Auto-Pull Cadence** in Settings (`Off (Manual only)`, `Every 1 hour`, `Every 6 hours`, `Every 12 hours`, `Every 1 day (Default)`, `Every 3 days`, `Every 7 days`), incremental deduplicated `sinceLast` pulls, 1-hour error backoff, live WebSocket notifications, and an inline last-sync / next-pull status bar (persisted in `user_configs` and automatically included in Backup & Restore).
  - Updated `jumpToSection()` so jumping via Settings Search automatically opens any collapsed `<details>` drawer, and added a dynamic `What's New in ${APP_VERSION}` button in the Settings header.
- **Trips Scroll Stability & AI Import Dropdown Ergonomics (`App.css`, `AnimatedCoverSlideshow.jsx`, `AiImportModal.jsx`)**:
  - Eliminated Trips page bottom-scroll flickering by replacing `body { overflow-x: hidden }` with `overflow-x: clip` (removing the unintended secondary `body` scroll container around sticky elements), removing card hover-lift vertical hit-box oscillation (`translateY(-4px)`), clearing competing `translateZ(0)` GPU backdrop roots on `.trip-poster-top`/`.trip-poster-bottom`, stabilizing sticky heights with `svh`, and buffering slideshow `IntersectionObserver` boundaries (`rootMargin: '40px 0px'`).
  - Refactored `FilterableSelect` to replace twitchy `onMouseLeave` dismissal with a real button trigger, scoped `pointerdown` outside-click dismissal, `Escape` close + focus return, and `ArrowDown` / `ArrowUp` / `Enter` keyboard selection.

## [v8.0.1] - 2026-12-19

### 🛠️ Bug Fixes & Stability Improvements
- **Resilient WebSocket Keep-Alive & Seamless Reconnection**:
  - Added dual-layer WebSocket keep-alive heartbeats (`server.js` 30-second RFC 6455 `ping`/`pong` with automatic zombie-socket cleanup + visible-tab client `PING`/`PONG` liveness probes in `src/sync.js`) to prevent recurring ~5-minute reverse-proxy and NAT idle disconnects.
  - Replaced the jarring immediate `"Offline"` flash and 5-second reconnect wait with fast jittered exponential backoff (~500 ms) inside an 8-second offline grace period while keeping genuine browser offline (`navigator.onLine === false`) and HTTP sync failure detection instantaneous.
  - Added lightweight in-memory per-user sync revisions (`SYNC_STATE` / `SYNC_REQUIRED`) so no-op silent reconnects skip redundant full IndexedDB and attachment re-downloads, fixed logout WebSocket teardown (`disconnectWebSocket`), guarded `initSyncManager` against duplicate global listeners, and prevented `AtlasView` from needlessly re-fetching on routine `synced ↔ syncing` transitions.
- **Google Maps `Route.computeRoutes()` Migration**:
  - Replaced the deprecated `google.maps.DirectionsService` call in `MapView.jsx` with the modern Google Maps JavaScript Routes library (`importLibrary('routes')` → `Route.computeRoutes()` with minimal `fields: ['path']`), bounded in-memory route path caching, and graceful OSRM road-geometry → geodesic straight-line fallback when the Routes API is unavailable (with zero impact when Google Maps is disabled or unconfigured).
  - Updated Google Maps setup guidance and the 6-month API Usage log in `Settings.jsx` to reflect the unified **Routes API** while preserving historical `Google Maps Directions` counts.
- **World Atlas Live GPS Map Keyless OpenStreetMap Tiles**:
  - Replaced gated CARTO basemap tiles (`basemaps.cartocdn.com`, which began displaying `"API KEY REQUIRED"` watermarks) in `AtlasView.jsx` with keyless standard OpenStreetMap tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`), automatically supporting both Light and Dark themes via existing CSS styling.

## [v8.0.0] - 2026-12-10

### 🚀 Major Features & Enhancements
- **Pillar 1 — Home Page Command Center (`#/home`) & Streamlined Navigation Shell**:
  - **Full-Width Personal Greeting & Dual-Context Weather**: Displays a time-of-day display greeting with an ambient subtitle whisper (active/upcoming trip readiness + Current Location weather resolved privacy-first from OwnTracks or default `user_addresses`, zero browser GPS popups) and actionable Destination weather inside the Upcoming Trip Spotlight (automatically deduplicated within ~50 km when already at your destination).
  - **Centerpiece Universal Search Bar (`⌘K` + `↑`/`↓` Keyboard Nav), Expanded Quick Commands & Actionable Travel AI**: Unified single-card search surface with full ARIA combobox keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`), Recent Searches, expanded **Quick Commands** (instant shortcuts to Trips, Collections, Locations, World Atlas, Notifications & Inbox with live pending count, Account Details, Settings & Configuration, Send Feedback, and Online Documentation at `https://travelbuff.app/#docs`, working fully without AI), and instant local library search across Trips, Locations/Folders, Places of Visit, Reservations/Bookings, Trip Notes, Collections, Tags, and all 195+ World Atlas Countries. When an AI provider is configured, enables intent-aware actionable workflows (`POST /api/ai/home-assist`) with an in-flight **Cancel** button: an **Inline Mini-Trip Builder** (editable trip title, optional start date, duration, per-stop checkboxes, 1-click `Create Trip & Open`, plus `Customize in Full Trip Wizard` handoff), per-place `+ Save Place` / `+ Add to Trip ▾` / `Map` actions, `Save to Trip Notes`, **"Near Me" Live Location Grounding** (uses already-granted Browser GPS or fresh OwnTracks GPS `≤ 24h`, or prompts cleanly via a zero-token Location Card instead of guessing upcoming trips), and **Hybrid Destination News** combining an AI Travel-Impact Summary with live, clickable Google News RSS headlines (3s timeout, 30m cache, graceful offline fallback).
  - **Hybrid 3-Stage Travel Guardrail Funnel, 15-Day Pre-Decided Auto AI Routing & 4-Layer Place Grounding**: Blocks technical/self-hosting/container-debugging/Wi-Fi-password/coding/off-topic/prompt-injection queries locally at `0ms` / `$0` while permitting travel-tech exceptions (eSIM, airport/hotel Wi-Fi, adapters), screens only ambiguous queries on the Lite tier, and powers `Settings → Integrations & AI` with 4 Auto Routing profiles (**Balanced** using `Lite` for Q&A/Discovery/News/Imports and `Flash` for Trip Creation, **Ultra-Fast (Lite Everywhere)**, **Fast & Capable (Flash Everywhere)**, and **Max Quality**). Pre-decides active models per tier across Gemini, OpenAI, Claude, and Ollama and persists them in SQLite for **15 days** with universal self-learning minimal thinking (`MINIMAL → LOW` fallback, top-level `think: false` on Ollama), zero-cost retired-model skipping, 10-minute cooldowns, exact per-model failover diagnostics, and `Manual` mode deprecation warnings. Place recommendations enforce low factual temperature, generic placeholder filtering, closed-world **Google Places** curation when configured, opt-in **Gemini Native Google Maps Grounding** (default OFF for Free Tier speed; logged under `Gemini Maps Grounding`), and strict **OSM Nominatim** POI verification (`✓ Verified` vs. `AI Suggestion · Verify`).
  - **Active Trip Spotlight, Needs Attention Action Inbox (with Snooze & Ignore) & Instant Sync Tooltip**: Prioritizes Pinned Active Trips (`notes.isActive === true`) first (automatically clearing the Active mark when a trip is marked Completed), surfaces inline contextual pending warnings on the Spotlight card, and adds a deterministic **Needs Attention** Action Inbox across both the Home Bento Card and the global top-navbar `🔔` Bell Popover — featuring 1-click `✓ Mark Completed` for overdue trips, **Remind Later** snooze presets (`Tomorrow`, `3 days`, `1 week`), **Ignore**, and a collapsible **`Snoozed & Ignored`** restore section (`Restore` / `Restore all`) persisted in SQLite (`user_configs.dismissed_notifications`), synced live across devices, and preserved automatically in Backup & Restore. Replaced the delayed native `title` attribute on the green Sync dot with an instant CSS `:hover` / `:focus-visible` tooltip.
  - **Streamlined Top Bar & 5-Tab Mobile Bottom Nav**: Unified desktop header (`Home · Atlas · Trips · Locations · Collections` + instant-hover Sync dot + `🔔` Bell + single `Trip Mode` pill + `Import ▾` + Avatar) and 5-tab mobile bottom nav (`Home`, `Atlas`, `Trips`, `Locations`, `Profile`), plus configurable **Default Landing Page** in Settings.
- **Pillar 2 — Interactive World Atlas & Verifiable Passport (`#/atlas`)**:
  - **Self-Hosted Natural Earth 110m Vector World Map (`worldAtlasGeo.json`) + Dual Map Styles & Permanent Right Panel**: Tightened default World `viewBox` (`[24, 14, 952, 456]`) eliminating wide empty margins, instant `Obsidian` | `Editorial` visual style switcher (seamless midnight ocean + hairline borders vs. SVG dot-matrix sea + luminous silver borders), and a collapsible permanent `350px` right **Explorer | Continents | Country Inspector** companion panel (zero map squishing or layout jump when clicking any country). Zero runtime external map dependencies, ISO-3166-1 alpha-2 alias normalizer (`countryMatcher.js`) with ray-cast point-in-polygon fallback and clickable microstate pins across all 195 UN countries + territories.
  - **4-State Tracking, Manual Country Stamping & Quick-Stamp Checklist**: Combines Locations, Trips, optional OwnTracks GPS, and manual `user_visited_countries` stamps (`Visited`, `Lived`, `Planned`, `Transit`) with a Country Detail Slide-Over Drawer, bulk Quick-Stamp Checklist modal, Year filter, `Vector Atlas ↔ Live GPS Map` Leaflet toggle (with inline `Pull Latest OwnTracks`), and client-side Retina PNG export.
  - **Continent Progress, Travel DNA, Corners of the Earth & 20 Passport Stamps**: Tracks UN progress across all 6 inhabited continents, dynamic Traveler Archetype & category DNA bars, cardinal visited extremes (+ OwnTracks altitude/longest day records), and 20 verifiable Passport Stamps with click-to-inspect progress dialogs.
  - **Backup & Restore Support**: Added `user_visited_countries` to full Backup Export, Metadata/Legacy Restore (with idempotent upsert), and Admin User cascade deletion.
- **Pillar 3 — Refined Hierarchical Itinerary Redesign & Offline Trip Mode Weather**:
  - **Two-Tier Hero Day Headers**: Matching bold hero display font for **`DAY # · Stay Location`** + prominent right-aligned **`Date`** on Row 1, paired with a single quiet metadata whisper on Row 2 (`🏨 Stay · ☀ Weather · 5-Tier Day Pace · stops · km`), removing cluttered Morning/Afternoon classification.
  - **Specific Trip Plan (`TripItineraryHierarchyView.jsx`)**: Renders a calm, unnumbered hierarchical tree (zero stop numbers on rows and category-icon Co-Pilot Map markers via `MapView` `hidePinNumbers`) with hairline tree rails, whisper-quiet transit connectors, smooth in-place stop expansion synced with the sticky map, booked day reservation strips, and clean `@media print` expansion.
  - **3-Column Planning Workspace (`WorkspaceItineraryColumn.jsx`)**: Adopts the matching Two-Tier Hero Day Header while preserving **`1, 2, 3` chronological pin numbers** (fixing the legacy alphabetical index mismatch), replacing permanent 110px per-day dropdown walls with an anchored **`⚙ Setup`** popover, adding collapsible desktop Map & Places Bank rails, and maintaining 100% parity with Flights & Transit, Reset + Undo Reset, folder/place drag-and-drop onto expanded or collapsed days, and segment transport editing.
  - **Automatic 5-Tier Day Pace & Free 1-Click `✨ Optimize Order`**: Computes `Open`, `Relaxed`, `Balanced`, `Busy`, and `Packed` pace pills with hover breakdowns, and adds nearest-neighbor + 2-opt route reordering (preserving anchored stays) with instant 1-click **Undo**.
  - **Zero-API-Key Open-Meteo Weather (Planning + Offline Trip Mode)**: Live 14-day forecasts, 5-year historical seasonal `Typical` averages (`> 14 days`), and past recorded weather with `°C`/`°F` and enable/disable toggles in Settings — cached locally via `weatherCache.js` and surfaced directly inside **Trip Mode**'s Today Day Header with full offline resilience.
- **Locations, Collections & Trips — Smooth Animated Covers, Folder-Scoped Search & Dev Stability**:
  - Replaced abrupt cover swaps with a shared GPU-composited `AnimatedCoverSlideshow` (900ms crossfade + subtle Ken Burns drift `scale 1.0 → 1.05`) across **Location Folders**, **auto-cover Collections**, and **auto-cover Trips Poster & Spotlight cards** (keeping user-pinned custom covers static), featuring `img.decode()` zero-flash preloading, deterministic staggered card timing, hover/off-screen/background-tab pausing, accessible pause control, and `@media (prefers-reduced-motion)` support.
  - Scoped inline search inside opened Location folders strictly to that folder's sub-locations so results never bleed in from unrelated regions.
  - Resolved the `nodemon` / `minimatch@11` dev-server crash (`brace-expansion` override to `^5.0.12` + backend-scoped `nodemon.json`).

## [v7.10.0] - 2026-11-11

### 🚀 Major Features & Enhancements
- **Photo-Led Trips Dashboard, Sticky Left Filter Sidebar & Cinematic Trip Cover Heroes**:
  - **Sticky Left Filter Sidebar (`256px`, collapsible below `1024px`)**: Houses theme-safe Search (matching trip names, notes, and destinations — resolving the Light-theme white-on-white input contrast bug), Status pills with live counts (`All Trips`, `Planned`, `Completed`, `Shared`), dynamic Year chips, Scope filters (`Domestic`, `International`), plus `Travel Footprint` and `Import Trip` shortcuts.
  - **Dynamic Active Trip Spotlight Card (Interactive Day Timeline & Auto Phase Switching)**: Upgraded the top Spotlight Card into a live, offline-first **Interactive Day-by-Day Timeline Strip** (`8` cells visible on desktop, `4` on mobile with smooth horizontal snap-scrolling for longer journeys) showing per-day destinations, stop counts vs. dashed amber `Open` days, and overnight stay/flight icons — paired with a clickable logistics bar (`Bookings`, `Stays`, `Budget`, `Notes`) that deep-links directly into the target tab or exact itinerary day. Automatically switches to **Today's Schedule** (numbered stops, tonight's hotel, remaining budget) while a trip is ongoing and **Post-Trip Wrap-Up** (final spend, stops recorded, album/completion prompt) once the trip's end date passes.
  - **Overview Trip Readiness & Planning Checklist (`Planned ✓` vs. `Left to Plan ○`)**: Added an always-expanded two-column Readiness Checklist inside each Specific Trip Plan's **Overview** tab directly beneath the 3 KPI cards, dynamically tracking all 6 journey milestones (unplanned days, overnight stays — auto-skipped on 1-day trips, bookings & transit, budget limit/overage, trip notes, and post-trip wrap-up items like Immich albums, split settlement & completion) with 1-click jump/action buttons and a semantic `<progress>` indicator.
  - **Automatic Date Propagation When Editing Trip Dates / Duration**: Editing a trip's Start Date or Length in `Edit Details` now automatically remaps all date-keyed trip data offline-first (`itinerary_items.date`, daily base locations, overnight hotel assignments, stay behaviors, day endpoints, and inter-stop `segmentTransport` keys), optionally shifts in-range reservation and expense dates via a pre-checked toggle (leaving earlier pre-trip purchases untouched), safely moves trimmed-day stops onto the new final day when shortening a trip (zero data loss), and immediately refreshes Overview KPIs, Readiness Checklist, Itinerary At-a-Glance, and OwnTracks GPS telemetry without timezone off-by-one drift.
  - **Tall Full-Bleed `3:4` Poster Trip Cards**: Replaces dull text boxes with responsive full-bleed photography poster cards (`repeat(auto-fill, minmax(235px, 1fr))` inside a `1600px` widescreen shell), frosted status/shared badges, quiet top-right `★` active pin toggles, perceptual `in oklab` dark bottom scrims for crisp white contrast across Light & Dark themes, and automatic destination/stop cover resolution with curated gradient fallbacks.
  - **Scroll-Away Cinematic Cover Hero & Custom Cover Picker**: Specific Trip Plans now open with an editorial full-width cover hero banner (`~200px` desktop / `~160px` mobile) that scrolls away cleanly while pinning only the slim `46px` 6-tab bar beneath the navbar, expanding the Split-Screen Itinerary & Map workspace up to `1680px` while keeping reading tabs cleanly bounded at `1440px`. Includes a **`Change Cover`** modal (pick from trip destination/stop photos, upload via `/api/upload` with offline Data URL fallback, paste URL, adjust `Top / Center / Bottom` focal crop, or `Reset to Auto` — stored in `trips.notes` with zero DB migration) and a 3-photo **Destination Highlights** strip inside the Overview Trip Hub.
- **Unified Left Filter Sidebar on Locations & Photo-Led Collection Cards**:
  - **Locations Sticky Left Filter Sidebar (`256px`, collapsible `<= 1024px`)**: Moved root Locations Search, Visited Status pills with live counts (`All`, `Visited`, `Not Visited`), searchable dropdown filters (**Country**, **State / Region**, **Tag** with color dots, case-deduplicated **Place Category**, **Source Website** — powered by an accessible viewport-aware `SearchableSelect` component with inline clear `×` and keyboard navigation), **Date Added**, **Sort By**, full Reset (now also clearing `Source`), and sidebar Tools (`Archived Items`, `Import from Immich`) into the shared widescreen left sidebar (`1600px` shell), and streamlined gallery card footers by removing the redundant `📍 State, Country` row.
  - **Photo-Led Collections with Cover Picker & Left Filter Sidebar**: Moved Collections Search (matching names and member locations/places), Type pills with live counts (`All Collections`, `Manual Selection`, `Auto-Group`, `System`), and Sort (`Default`, `Name A–Z`, `Most Items`) into the matching sticky left sidebar, upgraded every Collection card with a `180px` cover image (matching Locations cards) and a cleaner places-only footer, and added 1-click custom cover selection/upload/URL (`collections.cover_image`, included in Backup & Restore exports alongside custom Trip covers).
  - **Cinematic Cover Hero Banners on Opened Locations, Folders & Collections**: Opening any Specific Location, Folder, or Collection now displays the same scroll-away editorial Cover Hero Banner used on Specific Trip Plans — complete with featured/member cover photography (or deterministic `in oklab` gradient fallback), clickable folder breadcrumb pills, frosted action controls, and a **`Change Cover`** modal (pick from saved location/place photos, upload, paste URL, or auto-fetch cover photo for Locations & Folders).
- **Trip Immich Photo Albums & Multi-Album Location Association**:
  - **Dedicated `📷 Immich Photo Albums` Section (`#trip-section-albums`)**: Manage photo memories directly within the specific trip plan with direct shortcut navigation in the sticky Jump-To menu (`📷 Albums`).
  - **Flexible Source Modes**: Link self-hosted albums directly from your connected Immich server (with photo counts, date ranges, and thumbnail previews) or paste public shared album URLs.
  - **Automatic Destination Discovery & Association**: Automatically detects all destinations visited throughout the journey (Places Bank, base locations, and scheduled stops) and associates the album with all or selected destinations in one click.
  - **Non-Destructive Multi-Album Preservation & Deduplication**: Preserves historical albums already linked to a destination, safely appending the new album without duplicating records or deleting previous visits.
  - **Safe Unlinking**: Unlinking an album from a trip allows choosing whether to retain or cleanly detach destination visit entries.
- **Hybrid Trip Overview & Tabbed Split-Screen Itinerary Workspace**:
  - **Compact Sticky Header & Native Popover Overflow Menu (`···`)**: Replaced the congested 13-button top bar and 7-pill Jump-To bar with a clean single-row trip header (`Map Workspace`, 1-click `Trip Mode`, `Share`, and a viewport-aware `···` overflow menu for `Edit Details`, `Link Album`, `Print / Email`, `Export`, `Pin Active`, `Mark Completed`, and `Delete`).
  - **Accessible 6-Tab Workspace (`Overview`, `Itinerary`, `Reservations`, `Budget & Split`, `Map`, `Media & Notes`)**: Single-row horizontally scrollable tablist with keyboard navigation, browser Find-in-Page (`hidden="until-found"` + `beforematch`) tab auto-reveal, and full `@media print` preservation so **Print Selected** continues printing all chosen sections and days regardless of the active tab.
  - **Tab 1 — Executive Bento Overview**: Features a semantic `<progress>` **Budget Progress Ring** with top spending categories and live Who Owes Whom status, an **Upcoming Booking** card with quick ticket preview, a **Route & GPS Summary** card, **Itinerary At-a-Glance** with 1-click jump to any day, and a **Trip Hub** (Immich Albums, Quick Notes, and 1-click **Start Trip Mode**).
  - **Tab 2 — 60/40 Split-Screen Itinerary & Synchronized Co-Pilot Map**: Pairs decluttered chronological stop cards (single vertical rail, 1-based daily stop numbering, slim inline transit connectors, collapsible Day 1 / Final Day transit banners, clamped library summaries) on the left with a sticky synchronized **Co-Pilot Map** on the right supporting **2-way stop ↔ map marker highlighting** (and a clean `List | Map` toggle below `1024px`).
  - **Inline Itinerary & Note Editing**: Added inline stop reordering (`↑`/`↓`), move-to-day picker, quick `+ Add Stop` drawer, inline trip-specific stop notes (`itinerary_items.notes`), Reservation category filters + Date/Cost columns + responsive mobile cards, and an **Edit Note** action on Trip Notes.
- **Smart GPS Trail Off-Route Proximity Detection & Telemetry Formatting**:
  - **Proximity-Aware Viewport & Off-Route Guidance**: Intelligently evaluates distance between scheduled itinerary places and recorded GPS breadcrumbs. Nearby trails ($\le 50\text{ km}$) automatically fit both in view, while distant logs ($> 50\text{ km}$) keep the trip route in focus and surface a clean `"GPS Trail Off-Route."` status badge.
  - **Streamlined GPS Interface**: Eliminated redundant and fragile floating camera focus options ("Fit Both", "Focus" toolbar, "Hide Pins", "Hide GPS Trails") in favor of automatic intelligent framing and a single `Show GPS Trail` / `Hide GPS Trail` toggle.
  - **Precision Telemetry Formatting**: Formatted **Actual GPS Traveled** distance metrics to maximum 2 decimal places (`.toFixed(2)`), eliminating unwieldy floating-point numbers.
- **Inline Trip Plan Map & Dual Telemetry Route Tracking**:
  - **Embedded Trip Map Section (`#trip-section-map`)**: Placed between Reservations and Immich Photo Albums, complete with a dedicated **`🗺️ Map`** button in the floating *"Jump to"* navigation bar.
  - **Dual Distance Telemetry Cards**: Prominently displays **🚗 Planned Route Distance** (calculated from scheduled daily transit legs) alongside **📍 Actual GPS Traveled** (derived from OwnTracks logs), with a real-time variance calculation.
  - **Layer Toggles**: One-click toggles for `🚗 Planned Routes`, `📍 Place Pins`, and `🛰️ OwnTracks GPS Trail`, automatically utilizing Google Maps when configured or Leaflet OpenStreetMap.
  - **Day-by-Day Route Filtering**: Filter the inline map to specific days (`Day 1`, `Day 2`, etc.) or view all trip days simultaneously.
- **Empty GPS Trail Guidance & Notice Ribbon**:
  - **Active User Guidance**: When toggling GPS trails for trips or days lacking coordinate data, TravelBuff displays an inline dismissible notice banner (*"ℹ️ No GPS logs found for these dates. Ensure OwnTracks was running or sync with your Recorder"*) and toast alert, eliminating silent empty states.
- **Planning Workspace Map Bug Resolution**:
  - **Restored Scheduled Itinerary Pins**: Eliminated the restrictive `filterLocIds` check on scheduled itinerary stops in `mapPoints` and resolved string vs. numeric ID equality mismatches, ensuring all scheduled stops reliably appear on the 3-column workspace map regardless of active folder filters in Column 3.
- **Settings Shortcut to "My Travel Footprint" & In-Modal OwnTracks Pull**:
  - Added a direct **`🌍 My Travel Footprint`** launcher directly inside `Settings -> Integrations & AI -> OwnTracks GPS Tracking` (in both Webhook and Recorder modes) for instant global travel history access.
  - Added 1-click **`Pull Latest`** OwnTracks Recorder sync directly inside the **My Travel Footprint** modal (working from both **Trip Planner** and **Settings**), defaulting to smart incremental syncing since your latest tracked timestamp (or last 30 days on first sync) with a compact history range selector (`Since Last`, `Last 7d`, `Last 30d`, `Last 90d`, `All history`), transactional deduplicated batch inserts in `POST /api/owntracks/recorder/sync`, inline sync outcome/offline banners, and a clean **`Refresh`** trigger for Webhook-mode accounts.
- **Customizable App-Wide Date & Time Display Formats**:
  - **Flexible Date & Time Selectors (`Settings -> General Configurations`)**: Added customizable Date Display Formats (`YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `D MMM YYYY`, `MMM D, YYYY`) and Time Formats (`24h` vs. `12h`) stored in `user_configs` and cached in `localStorage` for seamless offline usage in Trip Mode.
  - **Enhanced Timestamp Telemetry**: Updated the Travel Footprint modal to format both date and time for **Earliest Tracked** and **Latest Tracked** logs, complete with an active format indicator badge.
- **OwnTracks Production Graduation & Custom Webhook Base URL**:
  - **Graduated from Alpha**: Removed all "Alpha" monickers, promoting OwnTracks integration to a stable, production-ready feature.
  - **Custom Base URL Setting (`user_configs.owntracks_base_url`)**: Added an optional configuration to lock in a static public hostname (e.g. `https://travel.example.com`), ensuring that webhook target URLs remain constant across container reboots, LAN IP changes, and reverse proxy/tunnel migrations. Seamlessly falls back to `window.location.origin` when unset.
  - **Interactive Setup Guide Modal `(i)`**: Added an in-app setup walkthrough next to the Webhook Target URL with tabbed, step-by-step instructions for iOS and Android, detailing HTTP connection mode, URL token authentication, and instant live listener verification.
- **Trip Map Actual GPS Trail Overlay (Planned vs. Actual Routes)**:
  - **GPS Trail Polyline Layer**: Overlay actual traveled breadcrumb paths directly on the Trip Planning map and Trip Mode companion alongside planned itinerary stops.
  - **Day-by-Day Filtering**: Filter GPS trails by specific trip days (`All Days`, `Day 1`, `Day 2`, etc.) with automatic noise rejection for points where accuracy > 100m.
  - **Trip Mode Trail Viewer**: Added a dedicated **"Trail Map"** button inside Trip Mode to inspect today's traveled route directly on the mobile companion.
- **OwnTracks Recorder Trip Date Pulling**:
  - **Date-Range Auto & Manual Sync (`GET /api/trips/:tripId/gps-tracks`)**: When configured in OwnTracks Recorder pull mode, TravelBuff automatically queries self-hosted `ot-recorder` instances for the trip's start and end date range, ingesting and deduplicating coordinates into `gps_logs`.
- **Recent GPS Logs & Path Inspector (Settings)**:
  - **Interactive GPS Diagnostics**: Added **"View Recent Logs & Path"** in Settings with an interactive map, coordinate inspector popup with accuracy radius circles, and a utility to purge test logs.
- **Global Travel Footprint Map (Trips Dashboard)**:
  - **"My Travel Footprint" (`/api/owntracks/footprint`)**: Explore lifetime worldwide travel breadcrumbs across all recorded journeys with aggregate statistics: total tracked distance in kilometers, active travel days, and coordinate counts.

### 🐛 Bug Fixes & Refinements
- **Built-in `node:sqlite` Migration & Dependency Security Hardening (`sqlite3`, `tar`, `ws`, `cross-spawn`, `minimatch`)**:
  - Migrated `db.js` from the native `sqlite3` addon to Node.js's built-in `node:sqlite` driver (`Database ?? DatabaseSync` for Node 22/24/26+ compatibility, with full parameter/row normalization, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`), removing `sqlite3`, `node-gyp`, `prebuild-install`, and `tar` completely from `package.json` and `package-lock.json` (requiring Node.js `>=22.13.0` and eliminating C++ source rebuilds in Docker while staying 100% compatible with existing `travelbuff.db` files).
  - Updated `ws` to `^8.23.0` and pinned `overrides` for `minimatch` (`^11.0.8`) and `cross-spawn` (`^7.1.0`), achieving **0 OSV security advisories**.
- **Prevented Country Flags, Coats of Arms & Maps as Location Cover Images + Fixed Wikimedia `HTTP 429` & Cover Refresh Reliability**:
  - Added a dedicated Wikimedia photo quality filter (`utils/wikiPhotoFilter.js`) integrated across all Wikipedia/Wikimedia Commons lookup stages in `server.js` (`resolvePhotoAndDescription`), prioritizing real Wikipedia article photographs (`prop=images`) and landscape scenic Wikimedia Commons photography over flags, coats of arms, seals, locator maps, icons, and `.svg` renders — while silently falling back to an official flag/emblem (`flag-*`) **only as a last resort** when zero scenic alternates exist across all providers.
  - Fixed Wikimedia `HTTP 429` download failures by using a compliant descriptive `User-Agent` on image downloads, requesting Wikimedia's edge-cached standard `960px` thumbnail bucket (with `500px`/original fallback), adding `Retry-After`-aware `429`/`503` backoff, and attempting up to 3 ranked scenic candidates.
  - Fixed `"Fetch Cover Image"` in `Locations.jsx` not visually updating existing covers by un-featuring previous `entity_photos` rows on fetch, sorting `featuredPhotoMap` newest-first, and adding toast feedback for fetch outcomes.
  - Added a non-destructive background startup refresh (`refreshExistingFlagLocationCovers`, with `allowFlagFallback: false`) that detects previously auto-downloaded Wikipedia flat vector/flag PNGs (`wiki-*.png`, `< 45 KB` & `< 0.18 bytes/pixel` — leaving real PNG photos and user uploads untouched) and upgrades them to scenic travel photography when available.
  - Updated Folder cards (`Locations.jsx` `FolderCover` & Opened Folder Hero) to prioritize child city/location photos ahead of legacy auto-fetched `wiki-*.png` / last-resort `flag-*` covers, and updated Collection auto-covers (`collectionCoverUtils.js`) to prioritize concrete city & place photography ahead of country folder covers.
- **Fixed Traveler & Companion Avatars on Active Trip Spotlight, Trips Grid & Specific Trip Header**:
  - Created a shared `TravelerAvatar` / `TravelerAvatarStack` component (`src/components/trip/TravelerAvatar.jsx`) with an ordered image fallback chain (`Immich person thumbnail -> uploaded profile picture -> deterministic colored initial badge`), eliminating blank solid purple circles whenever Immich thumbnails fail or are offline.
  - Fixed the wrong `localStorage` fallback key (`'token'` → `'tb_token'`) in `TripsDashboardView.jsx` and `TripHeader.jsx`, deduplicated the Account Owner against companions sharing the same `immich_person_id`, displayed the actual trip owner's photo/name on shared trips, removed `loading="lazy"` on tiny visible avatars, and added portrait-safe `object-position: center 20%` framing with Light-theme ring contrast.
- **Unified `4:3` Editorial Glass Poster Cards (Desktop & Mobile, Light & Dark) & Mobile Icon-Style Buttons Across Locations, Collections & Trips**:
  - Unified **Locations**, **Collections**, and **Trips** gallery cards — **plus inner cards inside Opened Folders and Opened Collections** (`.editorial-card-grid`, `2` per row beside detail maps, `1` on mobile, with an expandable `Places ▸` drawer on Opened Collection cards) — into matching full-bleed `4:3` photo cards with a slim **`92px` progressive gradient frosted glass dock** (feathered `mask-image` blur + vertical gradient allowing vivid photo colors to bleed smoothly upward in both warm alabaster Light Mode and obsidian Dark Mode), removed redundant card description blocks on Locations & Collections, moved Location tags and source URL chips inline to the right side of the card footer for 100% symmetrical row alignment, replaced bulky top-right `Move / Folder / Visited / Not Visited` pill rows with **Option 1 Quiet Icon Chips** (tiny emerald `✓` / amber `◐` circle + icon-only `Move`/`Cover` circle top-right and subtle inline `📂` icon beside folder titles), centered empty-collection emblems, preserved cyan dashed folder borders, upgraded the Light Mode accent to crisp Indigo-Violet (`#6d4aff`), and fixed navbar `Import` button text contrast.
  - Converted bulky written action buttons on mobile (`<= 768px`) into compact, accessible `40px` (`44px` on coarse touch pointers) icon-style buttons with `aria-label` and tooltips across gallery headers, mobile filter bars, the Active Trip Spotlight card, and opened Location, Folder, Collection, and Trip Cover Heroes (while keeping full written text labels on desktop).
- **Fixed Collection Auto-Group Rules, Rule Composer UX & Client Sync**:
  - **Rule Evaluation Engine (`src/utils/collectionRules.js`)**: Added automatic ancestor tag inheritance (tags assigned to Folders and Locations now propagate to child Locations and Places of Visit, fixing `0 places` results on tag-based collections and `Tag AND Category` rules), normalized case-insensitive category matching across sentence, advanced, and legacy rules, fixed `Category is not` excluding folders and retaining mixed locations, eliminated false-positive cross-place Location matches in `AND` mode with categories, ignored empty groups under `ADVANCED` `AND` outer joins, and guarded JSON parsing against `"null"` strings or double-stringified values.
  - **Rule Composer & Detail View (`Collections.jsx`)**: Replaced the clipped absolute popover with an inline non-clipped multi-select checklist offering 1-click **`+ Add Rule (N)`**, included uncommitted drafts in live count previews and automatically committed them on Save (blocking saves with zero rules instead of silently storing `clauses: []`), populated Category options dynamically from actual `places` + custom place categories with case-insensitive deduplication and usage counts (plus usage-annotated Tag and Location pickers), preserved rules when switching between `OR` / `AND` / `Advanced Groups`, fixed active mode contrast, and upgraded the Collection Detail banner to display the active rule summary or an actionable warning when no rules are configured.
  - **Collections & Tag Sync (`clientDb.js`, `server.js`)**: Added `/api/collections` hydration and stale `entity_tags` reconciliation to `populateLocalDb()`, and guarded `POST/PUT /api/collections` against double-stringifying already-serialized rule fields.
- **Fixed Empty Places Bank (Collections, Folders, Legacy Trips & Empty State)**: Replaced broken `col.place_ids` lookups across Trip Wizard, AI Planner, and Places Bank with real collection evaluation (`manual_location_ids` and Auto-Group `rules`), added fallback hydration from `dayLocations`, scheduled `itinerary_items`, and assigned `hotels` (recovering legacy trips whose old `locationIds` were removed), expanded Folder selections recursively into their child locations and places, normalized string/numeric ID matching, and added an actionable empty state with 1-click `+ Add Existing Locations` / `+ Create New` buttons.
- **Fixed Itinerary Day Reservation Pills & Deletion**: Day reservation chips now correctly render `r.title` (instead of falling back to `r.type`), guard `JSON.parse(r.details)` safely, persist Associated Date (`details.date`) when adding/editing reservations, and pass the full reservation object to `handleDeleteReservation(r)` so deletion cleanly removes both the reservation and linked expense.
- **Unified Planned Route Distance Telemetry**: Aligned `totalPlannedRouteDistanceKm` with daily itinerary leg calculations (including stay origin and return legs), eliminating `0 km` discrepancies on single-stop days.
- **Chronological Stop Numbering & Custom Stop Support**: Replaced alphabetical library indices on itinerary stop badges and map markers with true 1-based chronological daily numbering (`1, 2, 3...`), normalized string/numeric `place_id` comparisons, restored legacy `'Day N'` date matching, and ensured custom stops (`custom_name`, `custom_lat`, `custom_lng`) render reliably.
- **Eliminated Duplicate Timeline Borders & Empty Table Headers**: Removed the overlapping `.timeline::before` double border and misaligned dots, and replaced empty Reservations table headers with a clean empty-state card.
- **Resolved Runtime `setMapCameraMode` ReferenceError**: Removed obsolete effect hook calling undefined camera state updater during GPS trail loading in `TripPlanning.jsx`.
- **Removed Obsolete "Hide Routes" Toggle**: Cleaned up outdated route toggle to avoid UI ambiguity and simplify map layer interactions.

## [v7.9.0] - 2026-11-06

### 🚀 Major Features & Enhancements
- **AI Prompt-Based Trip Discovery & 2-Phase Itinerary Builder (`Plan New Trip -> AI Assisted`)**:
  - **Step 2 Mode Switcher**: Added a dedicated choice in `Plan New Trip -> AI Assisted -> Next` between **✨ Write a Prompt (AI Discovery)** and **📍 Select Saved Locations Manually**.
  - **Context-Aware AI Discovery (`/api/ai/plan-from-prompt`)**: Sends the user's natural-language prompt together with Step 1 trip parameters (Trip Name, Length in Days, Start/End Dates, Travel Mode, Max Daily Drive Hours, Companion Count, and Home Start/Stop Addresses) to the configured AI provider.
  - **Interactive Confirmation Checklist**: Displays proposed Locations and Places of Visit with day assignments, categories, and editable checkboxes before touching the database.
  - **Strict 2-Phase Execution & Graceful Enrichment Fallback**:
    1. **Phase 1 (Populate Locations App First)**: Resolves or creates all confirmed Locations (`db.locations`) and Places (`db.places`) first. If a place or location does not exist or cannot be enriched from Wikipedia/geocoder, TravelBuff still creates the Location/Place record with its name and category while leaving unverifiable enrichment fields empty (`latitude: null, longitude: null, local_file_data: null, notes: '', photo_sync_status: 'failed', geocode_status: 'failed'`).
    2. **Phase 2 (Build Trip & Itinerary)**: Only after Phase 1 completes, creates the trip record and populates `itinerary_items` referencing the newly created `place_id`s and `location_id`s.
- **Live Collaborative Trip Sharing with Local Users**:
  - **Role-Based Trip Sharing (`trip_shares`)**: Share any trip with other local users on the same TravelBuff instance with **👁️ View-Only (`'view'`)** or **✏️ Co-Editor (`'edit'`)** permissions (`GET/POST/PUT/DELETE /api/trips/:id/shares`).
  - **Scoped Library Read-Through (`is_shared_external`)**: Automatically grants collaborators read-through access to the trip's referenced `locations`, `places`, `entity_photos`, and `people` while flagging non-owned records with `is_shared_external: 1` so they never pollute the collaborator's personal `Locations`, `Collections`, or `ArchivedItems` views.
  - **Accurate Trip Owner Attribution (`'self'`)**: Resolves `'self'` in expense split ledgers and traveler lists to `owner_display_name || owner_username` when viewed by collaborators, while preserving `Me (You)` for the owner.
  - **Real-Time WebSocket Broadcasts & Clone to Own Trips**: Broadcasts live updates across all collaborators (`notifyTripCollaborators`) and allows collaborators to clone a shared trip (`POST /api/trips/:id/clone`) into their own independent library.
- **Native SMTP Settings & 6 Email Notification Integrations (`emailService.js`)**:
  - **Zero-Dependency Native SMTP Client**: Built a native Node.js `net` + `tls` SMTP client supporting STARTTLS (587), Implicit TLS (465), Plain (25), and `AUTH LOGIN` / `AUTH PLAIN` without external npm dependencies.
  - **Admin SMTP Configuration & Test Email**: Added **📧 Email & SMTP Settings** in Admin Settings (`Settings.jsx`) with a 1-click **📨 Send Test Email** button (`POST /api/admin/smtp/test`).
  - **6 Integrated Email Workflows**:
    1. **Trip Share Invitation Email**: Optional instant email notification when sharing a trip with a local user.
    2. **Send Trip Details by Email (Alongside Print)**: Added **📧 Email Trip Summary** inside the `Print / Export Trip Summary` modal (`POST /api/trips/:id/email-summary`) respecting the user's selected print checkboxes.
    3. **Expense Split & Settlement Summary Email**: Added **📧 Email Settlement** inside the `Who Owes Whom` section (`POST /api/trips/:id/email-settlement`).
    4. **Admin Password Reset Notification**: Added a *"Send new password to user via email"* checkbox when an Admin resets a user's password.
    5. **Self-Service "Forgot Password" (6-Digit Recovery Code)**: Added a `"Forgot password?"` flow on `Login.jsx` (`POST /api/auth/forgot-password` & `POST /api/auth/reset-password`) when SMTP is enabled.
    6. **Automated Upcoming Trip Countdown Reminders**: Added a background scheduler (`initTripReminderScheduler`) that sends an upcoming trip digest `N` days (`1`, `3`, or `7` days, configurable per user) before `start_date`.
- **Direct In-App Feedback (`admin.travelbuff.app`)**:
  - **Feedback Modal (`FeedbackModal.jsx`)**: Submit Bug Reports (`bug`), Feature Requests (`feature`), or General Feedback (`other`) with category-specific fields, optional diagnostic metadata, optional contact email, and live quota status.
  - **Accessible Entry Points**: Located in the User Profile dropdown menu (with a temporary 3-day `NEW` highlight badge upon installing v7.9.0) and in `Settings -> Help & Guided Onboarding`.
  - **Multi-Layer Anti-Abuse Protection (`feedbackService.js`)**: Protected by Ed25519 cryptographic instance signing, automatic telemetry public-key registration handshake, per-submission SHA-256 Proof-of-Work (`0000` prefix), local SQLite rate limits (2-minute cooldown, 5/hour, 15/24h), 24-hour SHA-256 content deduplication, and an 8 KB payload cap.
- **AI Prompt-Based Trip Discovery Enhancements**:
  - **Pre-filled Default Prompt**: Automatically carries Step 1 trip context into Step 2 with an explicit `[Location: ...]` placeholder tag.
  - **2-Layer Safeguards**: Client pre-flight destination validation and structured AI `needs_more_info` clarification handling with inline prompt insertion helpers.
  - **Robust Schema & Data Handling**: Sanitized place creation queries to ignore unsupported columns (`rating`, `geocode_status`), preserved local `/uploads/...` covers, and scoped Specific Trip `✨ AI Plan` strictly to trip-selected items.
- **View-Only Collaboration Lockdown**:
  - Completely hides edit, add, and configuration controls (expenses, split configs, reservations, notes, places, transit editing, trip deletion) when viewing shared trips in View-Only (`view`) mode.
- **Trip Leave & Collaborator Removal Email Alerts**:
  - Automatically dispatches email notifications to both the departing collaborator and the trip owner when a collaborator leaves a trip or has their access removed.
- **User Administration Enhancements**:
  - Added inline action dialogs (Reset Password, Edit Email, Delete User) beneath user rows and introduced an inline `+ Create Account` form in Admin Settings.

### 🐛 Bug Fixes & Cleanup
- **Light Theme Modal Contrast & Readability**:
  - Added base and light-theme rules for `.modal-content` in `src/App.css` ensuring high-contrast surfaces and clear text legibility across all dialogs.
  - Enhanced **Import Trip** and **Import Document** modals with padded body wrappers, theme-safe badges, and high-contrast alert colors.
- **Docker Multi-Platform Container Runtime Packaging**:
  - Updated `TravelBuff-Docker/Dockerfile` Stage 2 to `COPY core/*.js ./`, resolving `ERR_MODULE_NOT_FOUND` errors for newly modularized backend services (`feedbackService.js`, `emailService.js`).
- **Dependency Security Vulnerability Remediation**:
  - Added overrides and dependency bumps in `package.json` for `body-parser` (1.20.9), `follow-redirects` (1.16.2), `minimatch` (11.0.5), `multer` (2.5.0), `qs` (6.17.1), and `undici` (6.29.1), achieving 0 vulnerabilities on `npm audit` / `osv-scanner`.
- **Form Component Warnings**:
  - Fixed React `<select>` non-scalar value warning in `TripPlanning.jsx` by ensuring `dayLocations` values are normalized as scalar strings.
- **Mobile Specific Trip Full-Page Scroll Fix**:
  - Updated `.trip-sticky-top-bar` in `src/App.css` under `@media (max-width: 768px)` to `position: static !important; top: auto !important; box-shadow: none !important;` so the top trip summary and jump bar scroll naturally with the page on mobile screens instead of occupying fixed vertical space.
  - Updated `scrollElementInTripOverlay` in `src/components/TripPlanning.jsx` to only subtract `stickyBar.offsetHeight` when `getComputedStyle(stickyBar).position === 'sticky'`.
- **Documentation Consolidation**:
  - Removed duplicate `Docs.md` file and standardized project guidelines on `documentation.md`.

## [v7.8.3] - 2026-10-22

### 🛡️ Security Hardening & Dependency Updates
- **Vite Upgrade (v7.3.6 → v7.3.7)**:
  - Upgraded `vite` to `v7.3.7` under `devDependencies` to remediate development server security advisories:
    - `GHSA-587h-7wmj-h5pm` (High): Development server arbitrary file read / directory traversal bypass.
    - `GHSA-698v-4r3x-3vcv` (Medium): Endpoint validation bypass.
    - `GHSA-9jrq-w75r-8gcw` (Low): Content type parsing vulnerability.
    - `GHSA-r825-w8mm-5pxw` (Medium): Sensitive file leak via crafted dev server request.
    - `GHSA-rq7h-c2jc-7f22` (Medium): Path sanitization flaw.
- **Transitive Dependency Override (follow-redirects v1.16.0 → v1.16.1)**:
  - Added `"follow-redirects": "^1.16.1"` into `package.json` overrides to remediate URL redirection vulnerabilities:
    - `GHSA-8r9p-f939-6h3c` (High): Authorization header leak across cross-origin redirects.
    - `GHSA-q3jh-wrc6-jgq8` (High): Sensitive cookie/header leak on redirect.
- **Audit Verification**:
  - Validated with `npm run audit` (`osv-scanner scan source -L package-lock.json`), clearing all 7 fixable vulnerabilities across dev and runtime dependencies.

## [v7.8.2] - 2026-10-22

### 🚀 Enhancements & Usability
- **Focused Trip Member Expense Splitting**:
  - **Scoped Split Configuration Modal**: Clicking **👥 Configure Split** in Trip Expenses or the Budget Tracker now opens a dedicated modal that strictly displays active trip participants (`Account Owner` and trip companions from `selectedTrip.companions`), hiding the entire saved members database, Immich API tabs, and quick-add forms.
  - **Direct Role Toggles**: Added 1-click **💰 Main Split Member** vs **👥 Family / No Split** toggles and split share divisor settings (`÷ N main members`) directly on active trip members.
  - **Trip Companions Empty State**: Added an empty state with a direct shortcut to add companions when a trip currently has only the Account Owner.
- **Dedicated Trip Traveler Assembly**:
  - Clicking the **`+`** button in the trip header's traveler avatars list opens the dedicated **Manage Trip Travelers** view to add or remove members from saved contacts, query the Immich server API, or quick-add new companions.
  - Added seamless 1-click navigation links (`+ Add / Manage Trip Travelers` and `🤝 Configure Expense Split →`) between both views.

## [v7.8.1] - 2026-10-22

### 🐛 Bug Fixes & Resilience
- **Google Maps Integration & Settings Preference Lock**:
  - Fixed an issue in `MapView` where disabling the "Google Maps Integration" toggle in Settings was overwritten back to enabled upon opening any trip plan or location view.
  - User preference for `google_maps_enabled` is now strictly preserved.
- **Graceful OpenStreetMap & Leaflet Fallback**:
  - Implemented an automatic auth-failure handler for the Google Maps JavaScript API (`BillingNotEnabledMapError`, invalid API key, unlinked GCP billing, or blocked quotas).
  - When an auth failure is detected, TravelBuff clears broken map overlays and instantly switches to OpenStreetMap and Leaflet without blocking modal alerts.
  - Places autocomplete and geocoding fall back to OpenStreetMap / Nominatim immediately.
  - Added a non-intrusive dismissible notification banner explaining the billing/auth status and indicating fallback to OpenStreetMap.
- **Settings & GCP Documentation Guidance**:
  - Added direct links and clear guidance in Settings regarding Google Cloud Platform's requirement to link an active Billing Account to activate Maps APIs (even within the \$200/month free tier).

## [v7.8.0] - 2026-10-19

### 🚀 Major Features & Enhancements
- **Account Profiles & Immich Face Association**:
  - **Personal Account Details**: Added `display_name`, `immich_person_id`, and `immich_person_name` to user accounts with instant self-service management in both the User Profile modal and Settings (`#section-profile`).
  - **Immich Recognized Face Linking**: Link user accounts directly to a recognized face profile on self-hosted Immich servers, syncing avatar face thumbnails across the application.
  - **Full Backup & Restore Compatibility**: Backups (`/api/backup/export` and `/api/backup/restore`) now automatically export and restore user profile metadata without compromising password hashes.
- **Trip Owner Inclusion & Traveler Management**:
  - **Default Trip Participation**: The Account Owner is added by default to all trips as a traveler, displayed with their photo thumbnail avatar in the header travelers bar.
  - **Companion-Only Trip Support**: Users can toggle off Account Owner participation in **Manage Travelers (`👥`)** for trips where the account owner is not traveling (e.g. organizing trips for parents, friends, or clients), cleanly adjusting the split divisor and main member pool.
- **Trip Expense Splitting & Pairwise Bilateral Settlement**:
  - **Per-Expense Split & Payer Tracking**: Added `is_split` (Split vs. Personal) and `paid_by` (`Me (You)` or any trip traveler) to trip expenses across both `TripPlanning` and offline `TripMode`.
  - **Family & Main Split Member Support**: In **Manage Travelers (`👥`)**, users can designate which trip travelers are **💰 Main Split Members** and customize the **Split Across (`N` Shares)** count so families can tag spouses/children on a trip while splitting shared expenses only among main family heads.
  - **100% Reimbursable On-Behalf Expenses (`Paid for...`)**: Users can log personal expenses paid for a specific companion (or vice versa). Direct debts are attributed strictly to the beneficiary, without affecting uninvolved companions.
  - **Bilateral Pairwise Debt Settlement Engine**: Replaced greedy single-pool settlement with pairwise bilateral netting. For example, when a companion pays for a personal expense on behalf of the trip organizer, the settlement table cleanly reflects that the organizer owes the companion, without creating false debts from other split members.
  - **Clear Account Owner Identification**: Resolved confusion in the "Split / For Whom" table column and dropdowns when "Paid for Me" was selected, clearly attributing expenses to the Account Owner (`💸 Paid for [Display Name] (Me)`).
  - **Zero Impact on Existing Trips**: Existing trips remain untouched until travelers or split settings are configured; users can add new people inline and retroactively toggle split status on any expense with 1 click.
  - **Live Settlement & Net Balance Summary**: Added the **🤝 Expense Split & Settlement Summary** card displaying Total Trip Spend, Split Pool, Per-Share Amount (`÷ N`), Personal Spend, per-member net balances (`Gets back` / `Owes` / `Settled`), and bilateral settlement suggestions (`💸 X pays Y`).
  - **Structured 3-Section CSV Export (`📥 Export CSV`)**: Restructured offline-capable UTF-8 BOM CSV exports into three clean, organized sections: (1) Summary & Member Balance Breakdown, (2) Final Settlement Summary ("Who Owes Whom"), and (3) Full Detailed Expense Ledger.
  - **Print View & Trip Export/Import Support**: Updated Print Options and `@media print` styles to include `Paid By` & `Split` columns, the Expense Split & Settlement Summary card, and Trip Notes, and updated `.json` Trip Export/Import to preserve companions, main split members, and expense payer mappings across instances.
- **Specific Trip Plan Navigation & Dialog Usability**:
  - **Sticky Header & Section Jump-Bar**: Pinned the trip header and a quick-jump pill bar (`💰 Budget` • `📅 Itinerary` • `🎟️ Reservations` • `🧾 Expenses & Split` • `📝 Notes` + `Collapse/Expand All Sections`) to the top of the Specific Trip view.
  - **Collapsible Sections & Itinerary Days**: Added collapse/expand toggles to all 5 major sections and individual itinerary days (`Day 1..N` jump chips + `Expand/Collapse All Days`), with automatic print expansion.
  - **Modal-Safe Escape Key Handling**: Pressing `Escape` while submodals (such as "Manage Travelers & Expense Split" or "Log Expense") are open closes the active modal rather than exiting the trip plan back to the trips list.

## [v7.7.4] - 2026-10-03

### 🐞 Bug Fixes
- **Trip Plan UI**:
  - Fixed an issue where edits to the "Day 1 Outbound Journey" configuration made directly from the chronological itinerary view in the Trips section would fail to save.
- **Print Preview Rendering**:
  - Fixed an issue where the mobile bottom navigation bar would incorrectly overlay the print preview if the print dialog was opened on a narrow window while the "Budget Spend Tracker" section was hidden.
  - Improved print layout filename. Printing the itinerary will now use "Travelbuff - [Trip Name] - [Date of Travel]" as the default filename.
- **App Update Notification**:
  - Fixed a logic bug where the "What's New" update banner would incorrectly trigger for patch releases. The banner will now correctly only automatically show for major and minor version updates.


## [v7.7.3] - 2026-10-03

### 🐞 Bug Fixes
- **Routing State Conflicts**:
  - Fixed an asynchronous state overwrite bug where clicking an imported Location card required two clicks to open if a legacy Location with an identical name (and thus an identical URL slug) existed in the library. 
- **Google Maps Marker Events**:
  - Replaced deprecated `addListener` with `addEventListener('gmp-click')` for modern `AdvancedMarkerElement` integrations, clearing a developer console warning.

## [v7.7.2] - 2026-10-02

### 🐞 Bug Fixes
- **Trip Sync Reliability**:
  - Fixed a critical `ReferenceError` in the local database sync loop that caused background synchronization to crash when attempting to download imported trip reservations, which subsequently prevented itinerary items from populating in the UI.
- **Map View Stability**:
  - Removed conflicting inline styling parameters from Google Maps `AdvancedMarkerElement` instantiation, relying purely on the native `colorScheme` for dark mode toggling to prevent API console crashes.

## [v7.7.1] - 2026-10-02

### 🐞 Bug Fixes
- **Trip Import Location Mapping**:
  - Fixed an issue where trips imported with new or missing locations would silently fail to map day locations, accommodations, and segment transports within the trip's notes.
  - Hardened string-type conversion on ID map lookups to prevent SQLite dynamic typing mismatches.
  - Ensuring the complete itinerary and required locations render accurately upon import.

## [v7.7.0] - 2026-10-02

### 🚀 Major Features & Enhancements
- **Single Trip Export & Import Across Instances**:
  - **Self-Contained Trip Bundles**: Export any specific trip plan into a portable `.json` package containing the complete itinerary days, stops, sequence orders, notes, budget & currency rates, reservations (with attached booking files), expenses (with receipts), and referenced Locations and Places (with coordinates, addresses, notes, tags, and cover photos).
  - **Top Plan Toolbar Export Button**: Dedicated 1-click **Export Trip (.json)** download button on the top toolbar of every trip plan view.
  - **Smart Import & Resolution**:
    - **Missing Locations & Places**: Automatically created in the destination user's account with full GPS coordinates, addresses, categories, and cover photos intact.
    - **Existing Locations & Places**: Intelligently matched and linked by name to eliminate redundant duplicate location records while preserving full itinerary integrity.
    - **Safe ID Remapping**: All primary and foreign keys are assigned new UUIDs to prevent ID collision.
    - **Media Extraction**: Attached booking PDFs, receipts, and photos are safely extracted to `data/uploads/` on the importing instance.
  - **Interactive Import Modal & Error Guidance**:
    - Instant pre-validation with detail previews (days, stops, places, locations, media count).
    - In-modal progress indicator during processing.
    - Post-import summary breakdown with direct **"Open Trip Plan"** action button.
    - Actionable error banners with guidance if files are invalid or storage is unreachable.

## [v7.5.1] - 2026-09-20

### 🚀 Enhancements
- **Photo Thumbnails in Chronological Daily Itinerary & Trip Mode**:
  - Added rich photo thumbnails for places and destination locations across the Chronological Daily Itinerary and Trip Mode timeline.
  - Sourced automatically via cascade priority (explicitly featured photo, local file data, entity photo, or child spot fallback).
  - Preserves compact drag-and-drop handles and full offline capabilities in PWA mode.

## [v7.4.2] - 2026-09-06

### 🚀 Enhancements & 🐛 Bug Fixes
- **Places Bank Retention & Multi-Visit Support**:
  - Places are retained in the Places Bank even after being scheduled on an itinerary day, allowing places to be scheduled across multiple days/visits.
  - Added a visual `✓ Added` / `✓ Added (Nx)` badge on scheduled places in the bank for quick visual confirmation.
- **Reliable Stop Reordering (Buttons & Drag-and-Drop)**:
  - Fixed Up/Down button reordering with contiguous sequence re-indexing across local Dexie and server SQLite databases.
  - Added full intra-day and cross-day Drag-and-Drop with visual drop insertion target indicators on stops and day drop zones.
- **Delete Ghost Resurrections Fixed**:
  - Eliminated sync race conditions where locally deleted stops were re-inserted by stale background server sync fetches.
- **Server-Side "What's New" Persistence**:
  - Added `last_seen_version` column to `user_configs` in the SQLite database and sync endpoints, ensuring "What's New" modal dismissals persist across multiple browsers and devices.
- **Hotel Checkout Day End-Stop Routing**:
  - When a day is marked with "Checkout from hotel", the closing endpoint and route calculations now navigate to the next day's hotel (1st preference) or next day's assigned location (2nd preference).

## [v7.4.1] - 2026-09-04

### 🐛 Bug Fixes
- **Locations View Crash**: Fixed `ReferenceError: Sparkles is not defined` runtime exception on the Locations home screen by importing `Sparkles` from `lucide-react` in `src/components/Locations.jsx`.

## [v7.4.0] - 2026-09-03

### 🚀 Major Features & Enhancements
- **Global Duplicate Prevention for Folders & Locations**:
  - **Comprehensive Multi-Level Detection**: Live duplicate search that inspects the entire database across all folders (`is_folder: 1`) and locations (`is_folder: 0`), regardless of hierarchical parent path.
  - **Multi-Factor Matching**: Evaluates exact and normalized names, state/country pairings, and GPS coordinates within 150 meters.
  - **Inline Warning Banner**: Displays an informative banner in the Create Location / Folder modal with parent path breadcrumbs and a 1-click **"View Existing Folder/Location"** jump button.
  - **Duplicate Guard**: Adds confirmation safeguard preventing accidental duplicate creations.
- **Collection Multi-Select & Bulk Deletion**:
  - **Multi-Select Mode**: Added a "Select" / "Done Selecting" toggle in the Collections header.
  - **Interactive Checkboxes & Counter**: Select multiple collection cards with card-click selection and real-time counter.
  - **Floating Bulk Action Bar**: Pinned bottom action bar featuring "Select All", "Deselect All", selection count, and bulk "Delete (N)" action.
  - **Safe Deletion**: Confirms bulk deletion while explicitly preserving underlying locations and places of visit in the database.
- **Re-organized Hybrid 6-Tab Settings Page with Global Search**:
  - **6 Distinct Category Tabs**:
    1. ⚙️ **General & Preferences**: Base Currency, Default Travel Speed, Default Country, Home Airport, Default Navigation App, and Saved Home Addresses.
    2. 🔌 **Integrations & AI**: Immich Server Settings & Embedded People / Travel Companions Face Sync, AI Assistant Configuration (OpenAI, Gemini, Claude, Ollama, DeepSeek, Groq, OpenRouter), Google Maps Integration, and OwnTracks GPS Tracking.
    3. 🏷️ **Taxonomy & Tags**: Keyword Tags with color management and Custom Categories with emoji icons.
    4. 💾 **Data & Backups**: Full JSON Backup & Restore, Archived Items & Data Retention, and Saved Travel Guides & Markdowns.
    5. 👤 **Account**: My Profile & Security (Profile photo avatar upload & self-service password change) and Admin User Management (roles, admin password resets, user deletion).
    6. 🖥️ **System**: Privacy & Telemetry controls, External API Usage Logs (6-month history), Help & Guided Onboarding, and Database Maintenance.
  - **Global Live Search**: Top search bar with fuzzy matching across all tab sections and instant click-to-jump navigation with smooth scroll and glow highlight.
- **App Update Notification Banner & "What's New in v7.4.0" Modal**:
  - **Gradient Update Banner**: Persistent top notification banner alerting users when a new version is detected via `localStorage` version diffing.
  - **What's New Release Modal**: Rich modal dialog displaying structured highlights, feature descriptions, and navigation shortcuts.
  - **Global Version Visibility**: Synchronized `APP_VERSION` (`v7.4.0`) across all UI surfaces including the login screen, desktop user avatar dropdown, mobile profile drawer, and settings footer.
- **Avatar Dropdown Menu Cleanup**:
  - Removed "Archived Items" from desktop and mobile user avatar dropdowns to streamline account controls (available in Settings $\rightarrow$ Data & Backups).
  - Added direct "What's New" link and app version footer in avatar menus.

## [v7.3.0] - 2026-08-28

### 🚀 Major Features & Itinerary Enhancements
- **Timeline Endpoint Checkboxes & Daily Accommodation Management**:
  - **Day 1 Start from Home Checkbox**: Added `[x] Start from Home` toggle on Day 1. When checked, incorporates the starting home address as the origin node in the day's timeline and route navigation.
  - **Day 1 Drive to Stay First Checkbox**: Added `[x] Drive to stay first (Check-in / drop bags before sightseeing)` option on Day 1 when both a Start Home address and Stay are selected. Formats Day 1 into: Home $\rightarrow$ Stay $\rightarrow$ Place 1 $\dots \rightarrow$ Stay.
  - **Daily Stay Behavior Selectors**: Configurable per-day stay behavior options:
    - `🔄 Stay here at night` *(Default round-trip loop: departs stay in the morning, returns at night)*
    - `➡️ Checkout from Hotel` *(Morning departure only; day concludes at the last stop or moving onward to next destination)*
    - `🏁 Late check-in (sightseeing first)` *(Direct sightseeing during the day, checking in to stay in the evening)*
  - **Final Day Go Home Checkbox**: Added `[x] Last Day, Go Home` toggle on the final itinerary day to route from the last stop/stay back to the designated stop home address.
- **Itinerary Reset & Undo Management**:
  - Added a **`🗑️ Reset`** button directly in the **Itinerary Days** header in the Planning Workspace.
  - **Confirmation Dialog**: Asks the user to confirm before wiping scheduled stops, assigned day locations, stays/accommodations, and start/stop endpoints.
  - **One-Click `↺ Undo Reset`**: Captures a full snapshot of the itinerary before clearing. If reset by mistake, clicking `↺ Undo Reset` instantly restores all scheduled items, day locations, stays, and settings across IndexedDB/SQLite.
- **Light Mode UI & Active Trip Contrast**:
  - Enhanced the **⭐ Active Trip** button in the Trips catalog (`#/trips`) with dedicated high-contrast styles (`.active-trip-btn`).
  - In light mode, active trip badges now render with vibrant purple fill (`var(--accent-primary)`), crisp white text (`#ffffff`), glowing accent shadow, and pill border, preventing gray-on-gray washout against light card backgrounds.
- **Places Bank Folder & Location Management**:
  - **"Add Location" Action & Filter Dropdown**: Renamed the "Add Folder" button to **"Add Location"** in the Places Bank header. The dropdown now lists both Folders (`📁`) and Locations (`📍`) with search filtering and direct creation capability.
  - **Create Location / Folder Dialog**: Removed the forced/disabled folder checkbox. Users can now choose whether to create a regular Location (default) or check **"Create as Folder"** to group places inside.
  - **Removed Redundant Checkbox in Add Place**: Removed the disabled "Create as Folder" checkbox from the "Add Place of Visit" modal.
  - **Remove/Delete Unused Location or Folder**: The `🗑️` button remains active on any location or folder in the Places Bank as long as no places from it are scheduled on any day, and neither the location nor its hotels are assigned to any day.
  - Clicking removes the folder/location from the current trip's Places Bank filter and updates trip notes in IndexedDB/SQLite.
  - **Clean Two-Row Header**:
    - **Row 1**: `Day X` title on the left and the interactive `Day (Date) Selector` dropdown on the right.
    - **Row 2**: `📍 Location` badge and `🏨 Stay: <Hotel Name>` badge (with responsive CSS ellipsis truncation and full-name tooltip) displayed side-by-side.
- **Mobile Planning MapView & Responsive Lifecycle Fixes**:
  - **Collections Modal Sticky Header & Footer (`Collections.jsx`)**: Upgraded both *Edit Collection* and *Create Collection* dialogs with fixed maximum height (`maxHeight: 90vh`), sticky top header, independently scrollable rule/place body, and a pinned sticky action footer (Cancel / Save), ensuring buttons are always accessible on short screens and mobile devices.
  - **Day 1 Map Stay Pin Rendering**: Fixed MapView marker loop to ensure Day 1 evening accommodation stay pins render on the map, suppressing duplicate pins only when a morning stay origin was already placed at the exact same location on Day 2+.
  - **ResizeObserver & `isVisible` Propagation (`MapView.jsx`)**: Attached a dynamic `ResizeObserver` and `isVisible` signal to automatically trigger `map.invalidateSize()` (Leaflet) and `google.maps.event.trigger(map, 'resize')` (Google Maps) whenever the map container transitions from `0x0` hidden state (`display: none`) to visible on mobile devices.
  - **Auto FitBounds on Tab Toggle**: Re-evaluates viewport boundaries (`map.fitBounds`) with mobile-optimized padding when switching to the "Map" pane in Planning Workspace, ensuring all scheduled pins and routes display centered without grey tiles or offset views.
  - **Mobile Map Container Height Optimization (`TripPlanning.jsx`)**: Standardized mobile map viewport height (`calc(100vh - 190px)`, min-height `350px`) for edge-to-edge touch interactivity.
- **Offline-to-Online Bidirectional Sync Resilience & React Loop Fixes**:
  - **Itinerary Foreign Key Constraint Fix (`server.js`)**: Resolved `POST /api/sync` 500 errors caused by `SQLITE_CONSTRAINT: FOREIGN KEY constraint failed` when syncing itinerary items referencing virtual home address IDs (`home_<id>`). The server now sanitizes non-place IDs to `NULL` before database insertion while preserving custom stop metadata.
  - **React Maximum Update Depth Exceeded Loop Elimination (`TripPlanning.jsx`)**: Stabilized `getHaversine` and `fetchOSRMDistance` callback references with `useCallback` and prevented circular re-render cascades in distance calculation dependencies.
  - **SQLite Type-Coercion in Dependent Queries (`server.js`)**: Fixed SQLite query filters (`/api/itineraries/:tripId`, `/api/reservations/:tripId`, `/api/expenses/:tripId`, `/api/trips/:tripId/rates`, and `/api/trips/:tripId/notes`) using `CAST(trip_id AS TEXT) = ? OR trip_id = ?`, preventing SQLite from returning empty sets when queried with string URL parameters.
  - **Prioritized Itinerary Prefetch (`clientDb.js`)**: Reordered `populateLocalDb` to fetch and store `itinerary_items` immediately before long sequential PDF attachment downloads.
  - **Fixed `OnboardingChecklist.jsx` Reconnect Crash**: Corrected invalid table accessor (`db.markdowns` -> `db.saved_markdowns`), eliminating uncaught `TypeError: Cannot read properties of undefined (reading 'count')` that interrupted Dexie live query reactivity on server reconnect.
  - **Resilient Multi-Format `activeDayIndex` & Sightseeing Stop Placeholders (`TripMode.jsx`)**: Guaranteed that `activeDayIndex` always identifies Day 1 without falling back to `-1`, and ensured stops render placeholder items even if place catalog synchronization is momentarily pending.
- **Offline-First Resilience & IndexedDB Synchronization**:
  - **Type-Safe ID Matching**: Standardized entity ID matching across `trips`, `user_addresses`, `places`, `hotels`, and `locations` to string-safe comparisons (`String(a.id) === String(b.id)`), resolving integer-vs-string type discrepancies between SQLite and local Dexie/IndexedDB storage.
  - **Dexie Local Update Fallback**: Enhanced `queueSyncAction` in `clientDb.js` with type-coercion and `put` fallback when `db[table].update` affects 0 rows, guaranteeing immediate offline mutation persistence.
  - **Stay Selection Dropdown Retention**: Ensured currently selected hotel options are always preserved in `<select>` dropdowns regardless of location filter scope, preventing selections from resetting to `-- Unassigned --` offline.
- **Itinerary Chronology & UI Refinements**:
  - **Day 1 Route & Origin Fixes**: Suppressed redundant morning hotel departures on Day 1 (traveler starts from home or directly from the first stop, concluding at the hotel in the evening).
  - **Standardized Stay Labels**: Simplified accommodation labels to clean `🏨 Stay: <Hotel Name>` across Planning Day Cards, Chronological Daily Itinerary, and Trip Mode.
- **Multi-Modal Transport Modes & Curved Flight Arcs**:
  - Added per-segment transport mode configuration (🚗 Drive, ✈️ Flight, 🚆 Train, 🚶 Walk, ⛴️ Ferry).
  - **Arched Flight Paths**: Generates curved geodesic parabolic flight arcs on both Google Maps and Leaflet for air travel segments.
  - **Rail & Ferry Tracks**: Renders styled dashed paths for trains and ferries.
  - **Custom Transit Durations & Notes**: Allows custom duration overrides (in minutes) and optional travel notes (e.g. flight numbers, train booking references) accessible via an interactive segment settings modal.
- **Dexie & Offline Synchronization Persistence**:
  - All endpoint selections, stay behaviors, segment transport modes, custom durations, and notes persist into Dexie and sync to SQLite via `trip.notes`. No repeated recalculations upon reopening trips.

## [v7.2.2] - 2026-08-28

### 🛠️ Bug Fixes & Resiliency Improvements
- **AI Trip Planner JSON Parsing & Response Resilience**:
  - Fixed `SyntaxError: JSON.parse: unexpected character at line 1 column 1...` by reading AI endpoint responses as text before parsing and displaying friendly error diagnostics on HTTP/server failures.
  - Upgraded backend `callAiProvider` with heuristic JSON extraction (automatically extracting `[...]` or `{...}` blocks and stripping markdown fences or conversational preambles).
  - Enabled native **`responseMimeType: 'application/json'`** mode for Gemini API to enforce strict JSON structure at the model level.
  - Refined AI prompt construction in Planning Workspace by providing explicit few-shot JSON templates and removing ambiguous phrasing that prompted plain-text bullet lists.
  - Added live staged progress indicators (`📡 Connecting...`, `📍 Analyzing...`, `✨ Scheduling...`, `💾 Saving...`) to both the Places Bank AI modal and the New Trip AI wizard to provide real-time backend status transparency.
  - Surfaced clear, actionable guidance on AI high demand / 503 / 429 rate limit errors (suggesting a retry or choosing a different model in Settings -> AI Settings without hardcoded model references).
- **Workspace Infinite Render Loop Fix**:
  - Resolved `Warning: Maximum update depth exceeded` in `TripPlanning.jsx` by checking previous selection state before calling `setSelectedTrip(null)`.
- **Workspace Pin Coloring & Day-Move Transition Fix**:
  - Resolved inconsistent pin coloring in Planning Workspace (where Day 3 pins displayed green rather than purple) by adopting flexible day index matching across ISO date strings and day numbers.
  - Added explicit `color` attributes and date-scoped point IDs (`${place.id}_${item.id}_${item.date}`) to map points, ensuring moving a stop from one day to another instantly updates pin colors and route paths on both Google Maps and Leaflet.
- **Comprehensive Start, Stay, and Stop Daily Route Navigation**:
  - Connected daily navigation routing across **Start Address**, **Stay (Hotel/Accommodation)**, intermediate sightseeing stops, and **Stop Address (Home/Airport)**.
  - Automatically structures round-trip loops for intermediate days ($Stay \rightarrow Stops \rightarrow Stay$) and point-to-point journeys on Day 1 ($Start \rightarrow Stay \rightarrow Stops \rightarrow Stay$) and Final Day ($Stay \rightarrow Stops \rightarrow Stop\ Address$).
  - Fixed route disappearance when selecting Stays by integrating accommodation coordinates into daily route points and handling non-geocoded places smoothly.
- **Home Address Blank Fields & `toFixed` TypeError Fix**:
  - Fixed `TypeError: e.latitude.toFixed is not a function` when editing and saving saved home addresses without coordinates.
  - Full support for optional/blank values in `Address` and `Latitude / Longitude` fields (only `Label` is mandatory).
  - Added defensive numeric validation (`Number(addr.latitude).toFixed(4)`) to the Saved Home Addresses card in Settings.
  - Guarded `homePlaces` coordinate mapping in Planning Workspace and Trip Mode to prevent `NaN` coordinates when addresses do not have latitude/longitude set.

## [v7.2.1] - 2026-08-27

### 🛠️ Bug Fixes & Workspace Enhancements
- **Places Bank AI Trip Planner**: Added a dedicated `✨ AI Plan` assistant button directly inside the Places Bank column within the Planning Workspace. Allows users to preview and edit custom AI prompts before generating day itineraries, with automatic prioritization of >4-star rated locations and high-importance attractions when schedule capacity is limited.
- **Centralized AI Dispatcher & Authentication Resilience**: Unified all backend AI calls (`/api/ai/generate-trip`, `/api/import/extract-ai`) into a centralized `callAiProvider` helper. Sanitizes API keys, adds standard `x-goog-api-key` headers for Gemini, and surfaces exact upstream error diagnostics rather than generic 401 statuses.
- **Trip Map Pin Numbering Consistency**: Synchronized map pin numbers with the exact badge sequence numbering displayed in "Itinerary Days" and "Places Bank".
- **Interactive Day-Wise Trip Map Filtering**: Made itinerary days (Day 1, Day 2, etc.) clickable. Selecting a day isolates and zooms the Trip Map and driving route strictly to that day's scheduled stops, complete with an active day indicator badge and a single-click reset to restore all days.
- **Start Trip & End Trip Home Address Endpoints**: Added dedicated dropdown selectors in both the New Trip Wizard and Trip Metadata editor to specify Home Addresses as starting and ending points for trips.
- **Places Bank Start & Stop Address Management**: Replaced generic home address lists with dedicated Start Address and Stop Address cards featuring a minus (`−`) button to unassign them from the trip with one click.
- **Dynamic Folder Places Synchronization**: Improved live reactivity between IndexedDB collections/folders and active trips so newly created, imported, or moved places immediately appear inside their parent folders in the Places Bank without requiring a trip re-select.
- **Day-Specific Location Constraints & Stay Filtering**: Added a per-day location assignment dropdown to each day card in Itinerary Days. The AI generator strictly schedules places from the designated location for that day, and the "Stay" dropdown strictly filters to hotels and resorts belonging to that specific location.
- **Itinerary Days Category Display**: Added lowercase category tags (e.g. `(Attraction)`, `(Dining)`, `(Hotel)`) next to landmark titles in the Itinerary Days list to match Places Bank styling.
- **Pure OpenStreetMap Tile Server**: Replaced legacy CARTO basemap URLs in Leaflet fallback with the official OpenStreetMap tile server (`tile.openstreetmap.org`), completely eliminating the "API KEY REQUIRED" watermark.
- **Google Maps Persistence & Recovery**: Fixed Google Maps container remount retention and removed destructive `localStorage` lockout flags upon transient errors, ensuring Google Maps loads automatically whenever an API key is present.

## [v7.2.0] - 2026-08-21

### 🛠️ Fixes & Architectural Improvements
- **Telemetry Cryptography Architecture**: Upgraded Ed25519 signature payload construction. Migrated internal storage from `PEM` encoded strings to raw 32-byte hex seeds to guarantee strict Cloudflare Worker (`crypto.subtle`) verification compatibility.
- **Self-Healing Background Pipeline**: Implemented an auto-recovery subsystem within the telemetry client that gracefully catches desynchronized backend states (`requires_registration`) and automatically initiates a background Proof-of-Work handshake to self-correct.
- **Optimized Boot Sequence**: Removed the artificial startup delay for outbound telemetry pings. Network handshakes and `startup` events now execute completely asynchronously the millisecond the Node server boots without halting the main thread.

## [v7.1.0] - 2026-08-21

### 🔒 Privacy & Architecture Updates
- **Cryptographic Anonymous Telemetry Client**: 
  - Introduced an opt-out, 100% anonymous usage reporting system to guide open-source development priorities. 
  - Uses Ed25519 asymmetric signatures and Proof-of-Work (PoW) registration to guarantee genuine app instances without exposing personally identifiable information (PII).
  - Collects generic infrastructure metrics (Node version, OS architecture) and feature utilization buckets. No IPs, precise counts, or location strings are ever logged.
  - Added a non-intrusive First-Run Notice Banner for admin users.
  - **Opt-Out Control**: Added a "Privacy & Telemetry" toggle in the Admin Settings UI, and support for the `DISABLE_TELEMETRY=true` environment variable to completely block telemetry initialization at the container level.
- **Treunas Scale Listing Compliance**: Bumped standard version string to formal SemVer `7.1.0` to comply with listing requirements.

## [v7] - 2026-08-19

### 🚀 Features & Interactive Onboarding System (v7)
- **Interactive UI Spotlight Tour (`OnboardingTour.jsx`)**:
  - Guided 7-step onboarding tour introducing TravelBuff's offline-first architecture, Locations & Folders, Smart Collections, AI Travel Guide Importer, Trips & Itinerary Planner, Trip Mode, and Settings & Integrations.
  - **SVG Cutout Mask**: Implemented an SVG-based transparent cutout mask (`fill-rule="evenodd"`) with target-highlighted pulsing glow borders (`#8b5cf6`), eliminating backdrop occlusions and keeping spotlighted navigation buttons crisp, bright, and legible.
  - **Trip Mode Guidance**: Dedicated step explaining single-screen daily schedules, 1-click nearby food/cafe bookmarking, offline voucher viewers, and quick expense logging.
  - Responsive positioning adapting to desktop and mobile viewports with step progress indicator dots, previous/next navigation, skip controls, and celebration finish.
- **Floating "Getting Started" Checklist Widget (`OnboardingChecklist.jsx`)**:
  - Sleek collapsible glassmorphic widget floating in the bottom-right corner tracking 5 essential onboarding milestones:
    1. 📍 **Add your first Location or Folder**
    2. 📚 **Create a Collection** (filters out virtual system collections so only user-created collections count)
    3. ✨ **Import a Guide (URL or PDF)**
    4. 🗓️ **Plan a Trip & Daily Itinerary**
    5. ⚙️ **Configure Home Address or Settings**
  - **Dynamic Dexie Live Queries**: Uses `useLiveQuery` on IndexedDB (`db.locations`, `db.collections`, `db.markdowns`, `db.trips`, `db.user_addresses`) to automatically check off milestones in real time.
  - Direct 1-click action shortcuts on each task to open modals or switch to the corresponding screen.
  - Compact minimize launcher badge (`[?] Getting Started (X/5)`) and celebratory completion reward (`You're a TravelBuff Pro! 🎉`).
- **User-Scoped Onboarding Lifecycle & First-Time Registration**:
  - User-scoped completion keys (`tb_tour_completed_${userId}`, `tb_checklist_dismissed_${userId}`, `tb_checklist_collapsed_${userId}`).
  - Automatically launches the spotlight tour and checklist immediately upon new account registration.
- **Settings Guided Onboarding Controls**:
  - Added **"Help & Guided Onboarding"** card in `Settings.jsx` with **"🚀 Re-start Guided Tour"** and **"📋 Show Getting Started Checklist"** controls.
- **Version Bump**: Updated application version to `v7` across `package.json`, `src/version.js`, `src/router.js`, `public/sw.js`, and `CHANGELOG.md`.

---

## [v6] - 2026-08-18

### 🚀 Features & Organization Controls (v6)
- **Move to Folder Actions**:
  - **Quick Action on Location Cards (Option A)**: 1-click move button on location cards to relocate any location or subfolder into another folder or back to root without dragging.
  - **Location Detail Move Action (Option B)**: Dedicated "Move" pill button in the Location Detail view header with real-time breadcrumb and destination updates.
  - **Multi-Select Bulk Move & Delete (Option C)**: Multi-selection mode for locations with glowing card selections and a floating bulk action bar to move or delete multiple locations at once with safety confirmations for nested folders.
- **Unified `MoveToFolderModal`**:
  - Interactive searchable folder selector with wide search bar (`flex: 1`), 1-click clear (`✕`), and hierarchical tree breadcrumbs (e.g. `Root > Asia > Japan`).
  - Safe circular dependency prevention (guards against moving a folder into itself or its own sub-tree).
  - Quick **"🏠 Root / Top Level (No Folder)"** target.
  - Compact **"+ New Folder"** action that seamlessly opens the creation dialog with the "Folder" checkbox checked and locked (`isFolderLocked`), automatically moving the selected locations into the new folder upon save.
- **Targeted Pill Buttons & Horizontal Action Strip Toolbar**:
  - Standardized `36px` uniform height, typography, and hover transitions across all header buttons.
  - Added non-wrapping horizontal swipe action strip (`.header-actions-strip`) ensuring 100% discoverability of text labels on mobile while preventing awkward multi-line wrapping glitches.
  - **Main Locations Header**: `[Select (Pill)]`, `(Filters (Round))`, `[Add Location (Pill)]`.
  - **Within Folder Header**: Strict requested ordering `[Move (Pill)]`, `[Select (Pill)]`, `[Add Location (Pill)]`, `(Filter (Round))`, `(Delete (Round, red error styling))` on the far right.
  - **Location Detail Header**: `[✓ Visited / ○ Not Visited (Pill)]` first in line, `[Folder / Convert to Folder (Pill)]`, `[Move (Pill)]`, `(Delete (Round, red error styling))`.
- **Navigation Scroll Position Reset**:
  - Automatically resets window scroll position to the top when navigating from a scrolled list in a folder to a specific location detail view.
- **Trip Mode Offline Note Saving & Sync Resilience**:
  - Enabled 100% offline trip note creation and deletion backed by local Dexie IndexedDB (`trip_notes`) and queued synchronization (`queueSyncAction`).
  - Added `/api/trips/:tripId/notes` server endpoint and full client-server database synchronization.
  - Handled offline network errors gracefully in PWA synchronization, setting status to `'offline'` without alarming red error badges.
  - Added instant visual feedback toasts when creating or removing trip notes.
- **Mobile Floating Bulk Action Bar Elevation**:
  - Elevated `.bulk-actions-floating-bar` on mobile viewports above the bottom navigation footer (`Locations`, `Collections`, `Trips`) with safe-area insets.
- **1-Click Search Clear Buttons**: Added instant clear (`✕`) buttons on search bars across Locations, Sub-places, Add Location geocoding search, and Move to Folder destination search.
- **Modal Mutual Exclusivity & Shared Rendering**:
  - Extracted unified modal rendering (`renderModals()`) ensuring Move and Delete Folder dialogs open smoothly directly within Location Detail views.
  - Enforced mutual exclusivity so opening one modal automatically closes any other active modal dialogs.
- **Version Bump**: Updated application version to `v6` across `package.json`, `src/version.js`, `src/router.js`, `public/sw.js`, and `CHANGELOG.md`.

### 🐛 Bug Fixes (v6)
- **Mobile Import Dropdown Clipping**: Removed `overflow-x: hidden` clipping on mobile app header and elevated Import dropdown z-index to `1100`.
- **Location Detail View Crash**: Fixed `activeLocationPlaces` ReferenceError when opening specific location detail pages.
- **Modal Search Bar Proportion**: Corrected search window sizing and compact "+ New Folder" placement in the Move to Folder modal.
- **Folder Creation Checkbox Lock**: Prevented unchecking "Folder" when creating a folder through the Move flow.

---

## [v5] - 2026-08-15

### 🚀 Features & Base Currency Search (v5)
- **Dynamic 160+ ISO World Currencies**: Expanded Base Currency configurations in `Settings.jsx` from 5 static currencies to all official ISO 4217 world currencies (~160+) dynamically resolved via browser-native `Intl.supportedValuesOf('currency')` and `Intl.DisplayNames`.
- **Searchable Currency Combobox Component**: Replaced static dropdown with a custom searchable combobox (`SearchableCurrencySelect`) allowing instant search filtering by currency code (e.g. `CAD`), currency name (e.g. `Rupee`, `Euro`, `Yen`), and currency symbol (e.g. `€`, `₹`, `$`).
- **Pinned Popular Currencies**: Top 12 major world currencies (USD, EUR, GBP, INR, JPY, CAD, AUD, CHF, SGD, AED, CNY, NZD) pinned at the top for 1-click selection.
- **Theme-Aware UI**: Formatted dropdown colors using CSS root theme variables (`var(--bg-surface)`, `var(--bg-surface-elevated)`, `var(--text-primary)`, `var(--text-secondary)`, `var(--accent-primary)`), seamlessly adapting to Light Mode, Dark Mode, and custom themes.
- **Version Bump**: Updated application version to `v5` across `package.json`, `src/version.js`, `src/router.js`, and `CHANGELOG.md`.

---

## [v4] - 2026-08-12

### 🚀 Architecture & Session Resilience (v4)
- **Database-Persisted `JWT_SECRET`**: Auto-generates and persists a secure 64-character secret in `/data/travelbuff.db` (`app_config` table). User sessions, JWT tokens, and WebSockets now survive container restarts, image updates, and Docker Hub pulls without requiring re-login.
- **3-Port Environment Isolation**:
  - Local Dev (`npm run dev`): `http://localhost:3000` (Vite) / `3001` (API).
  - Local Docker Test (`test-docker-build.sh`): `http://localhost:4000`.
  - Docker Hub Production (`docker-compose.yml`): `http://localhost:5000`.
- **Express SPA Asset Guard**: Updated catch-all route `app.get('*')` in `server.js` to return HTTP `404` for missing static files (`/assets/`), preventing HTML from being returned for script modules (`NS_ERROR_CORRUPTED_CONTENT`).
- **Network-First `index.html` Service Worker Strategy**: Configured `sw.js` to load navigation requests network-first when online, ensuring fresh asset hashes on container deployments.
- **Version Bump**: Updated application version to `v4` across `package.json`, `src/version.js`, `src/router.js`, `public/sw.js`, and `CHANGELOG.md`.

---

### 🐛 Bug Fixes & Session Resilience (v3)
- **Automatic 401/403 Stale Token Invalidation**: Updated `fetchUserConfig` in `App.jsx` to automatically log out users (`handleLogout()`) when `/api/auth/me` returns `401` or `403` status codes, preventing broken logged-in states caused by mismatched JWT secrets.
- **Harmonized JWT Secret Configuration**: Aligned default `JWT_SECRET` in `docker-compose.yml` to `${JWT_SECRET:-travelbuff-super-secret-key-12345}` for seamless dev and container out-of-the-box local testing.
- **Server WebSocket Diagnostic Warnings**: Added explicit `console.warn` outputs during `server.on('upgrade')` on `/api/ws` when JWT verification fails or tokens are missing.
- **Client WebSocket Lifecycle Guard**: Enhanced `connectWebSocket` in `sync.js` to guard against duplicate socket connections and prevent duplicate `.close()` triggers.
- **PWA Service Worker Cache Upgrade (v3)**: Bumped PWA Service Worker cache version to `travelbuff-v3` to automatically purge stale browser app shell caches.
- **Version Bump**: Updated application version to `v3` across `package.json`, `src/version.js`, `public/sw.js`, and `CHANGELOG.md`.

---

### 🚀 Architecture & Major Release (v2)
- **Separate Repositories Setup**: Split TravelBuff into core application repository (`travelbuff`) and container distribution repository (`travelbuff-docker`) linked via Git Submodule.
- **Automated Security Audit & Pre-Sync Gate**: Added `npm audit --audit-level=high` prebuild checks and integrated local security gate in `sync-repos.sh` to block unvetted code from reaching GitHub.
- **3-Port Conflict-Free Dev Setup**: Dedicated Vite Dev Frontend (Port 3000), Express Dev Backend API (Port 3001), and Docker Container (Port 5000).
- **Theme-Aware SVG Teardrop Map Pins**: Upgraded Leaflet map markers to 36x42 SVG teardrop pins with drop shadows, crisp white outlines, numeric coordinate parsing, and theme-adaptive colors (Light vs Dark mode).
- **Automatic Background Geocoding & Error Warning Badge**: Background auto-geocoding for unlocated places with `⚠️ Missing location coordinates` warning indicator on place cards.
- **Version Bump**: Updated application version to `v2` across `package.json`, `src/version.js`, `src/router.js`, and `CHANGELOG.md`.

---

## [v1.3.0] - 2026-08-09

### 🚀 Features & AI Import Improvements
- **AI Location-First Extraction & Tagging**: Updated AI import extraction prompt in `AiImportModal.jsx` to resolve top-level locations first and automatically link places of visit to their corresponding parent locations.
- **Duplicate Prevention & Non-Location Filtering**: Filtered duplicate entries and non-specific location text from AI geocoding and resolution.
- **Version Bump**: Updated application version to `v1.3.0` across `package.json`, `src/version.js`, `src/router.js`, and `CHANGELOG.md`.

---

## [v1.2.9] - 2026-08-09

### 🚀 Features & Documentation Updates
- **Docker & Docker Compose Deployment Guide**: Added official Docker container deployment instructions to `documentation.md` (Section 2: Setting Up TravelBuff):
  - Documented official Docker image repository `abhishekkharvadi/travelbuff:latest`.
  - Added single-line `docker run` CLI setup with volume persistence for `/app/data` and `/app/data/uploads`.
  - Added production-ready `docker-compose.yml` sample template and Docker Compose lifecycle commands (`up`, `logs`, `down`).
- **Version Bump**: Updated application version to `v1.2.9` across `package.json`, `src/version.js`, `src/router.js`, `documentation.md`, and `CHANGELOG.md`.

---

## [v1.2.8] - 2026-08-09

### 🚀 Features & Documentation Overhaul
- **Comprehensive Documentation Rewrite**: Completely updated `documentation.md` into 12 structured, non-technical sections to accurately reflect current source code implementations across all app modules:
  - Added new **Collections** section covering Visited, Bucket List, and custom thematic grouping rules (AND/OR logic, keywords, location filters) with 5 concrete real-world examples (Wonders of the World, Restaurants in Delhi, Day Trips from Chennai, Paris Cultural Landmarks, Tokyo Coffee Trail).
  - Relocated and expanded **Importing Travel Guides & Using AI** section with options for URL scraping, document file uploads, saved guide management, 3 workspace tabs, AI button guides, and 1-click itinerary creation.
  - Rewrote **Creating Itinerary Plans & Travelers** covering the 2-step setup wizard (Manual vs AI Mode), 3-column workspace, sub-tabs (`Itinerary`, `Budget`, `Notes`), home origin distance calculations, and hotel/stay lodging anchors.
  - Expanded **Expense Tracking & Home Addresses** detailing planned vs actual spending, multi-currency conversions, custom exchange rates, category breakdowns, and receipt attachments.
  - Added new **Trip Mode (On-the-Road Companion)** section detailing today's schedule focus, 100% offline local sync, quick expense logging, nearby food finder with 1-click bookmarking, instant booking vouchers, OwnTracks GPS travel logs, and quick notes.
  - Expanded **Settings** section covering Immich integration, AI provider setup (OpenAI, Claude, Gemini, Ollama, Local AI), Google Maps key options, OwnTracks webhook, chunked backup/restore, admin user management, saved home addresses, and companion profiles.
  - Added new **Helpful Tips & Shortcuts** section covering automatic coordinate smart parsing (latitude/longitude paste auto-split trick), keyboard shortcuts, native browser history/bookmarking, and offline pre-loading.
- **Version Bump**: Updated application version to `v1.2.8` across `package.json`, `src/version.js`, `src/router.js`, `documentation.md`, and `CHANGELOG.md`.

---

## [v1.2.7] - 2026-08-08

### 🚀 Features & Bug Fixes
- **Bulk Location Controls Redesign**: Relocated the Bulk Location selector to a dedicated row with an increased, independent 320px dropdown width. Separated the Apply button into a standalone button element next to the selector to eliminate flex layout shrinking and button stretching.
- **AI Bulk Category Extraction & Normalization**: Resolved an issue where AI-extracted categories were blocked from updating table rows during bulk AI extraction. Added an automatic `normalizeCategory` parser (mapping variations like "food" or "restaurants" to standard categories like `Dining`, `"sightseeing"` to `Attraction`, `"hotels"` to `Lodging`, etc.) and case-insensitive dropdown option matching.
- **Comprehensive Documentation**: Updated `documentation.md` with detailed user guidance explaining all toolbar buttons, bulk location options, category normalizations, and AI customization controls in the AI Import & Review Data modal.

---

## [v1.2.6] - 2026-08-08

### 🚀 Features & Improvements
- **2-Tier Photo Resolution Pipeline**: Implemented a 2-tier fallback strategy for cover photos—searching Wikipedia / Wikimedia Commons first, and falling back to Google Maps Places API if no Wikipedia image exists.
- **Contextual Query Resolution**: Enhanced sub-place photo searches to automatically combine place name and parent location name for higher match accuracy.
- **UI Button Standardization**: Renamed all "Fetch Cover" buttons to "Fetch Cover Image" across Location and Place views with updated tooltips.
- **Graceful Error Handling**: Replaced HTTP 404 error responses on photo searches with clean HTTP 200 payloads to eliminate browser console XHR errors.

---

## [v1.2.5] - 2026-08-07

### 🚀 Bug Fixes & Improvements
- **Fixed Location Detail Modal Crash**: Fixed `ReferenceError: RefreshCw is not defined` crash in `src/components/Locations.jsx` by properly importing `RefreshCw` from `lucide-react`.
- **Non-Disruptive Database Migration**: Added a one-time server startup migration in `db.js` to backfill `local_file_data` cover photo links for existing locations and places from `entity_photos` without modifying or re-downloading user data.
- **Scoped Single-Entity "Fetch Cover"**: Scoped the "Fetch Cover" button strictly to single locations and places, eliminating the bulk auto-fetch loop.
- **Backup & Restore Media Coverage**: Updated `/api/backup/export` in `server.js` to bundle 100% of cover photos stored in `local_file_data` for full data portability across backups.

---

## [v1.2.1] - 2026-07-20

### 🚀 Features & Updates
- Initial stable release with full offline-first Dexie synchronization, Google Maps & OpenStreetMap support, AI Document & URL import, Immich photo album integration, and personal finance trip logging.
