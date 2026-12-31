import React, { useEffect } from 'react';
import { X, Sparkles, MapPin, ArrowUpDown, Trash2, Cloud, Navigation, Users, ShieldCheck, MessageSquarePlus, Share2, Mail, Smartphone, Camera, Compass, Home, Globe, Sun, Layers, Search, CheckSquare, Zap, Printer, DollarSign, Bell, FileText } from 'lucide-react';
import { APP_VERSION } from '../version.js';

const FEATURES = [
  {
    icon: <Search size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Relevance-First Search Ranking Across Locations, Collections & ⌘K Search',
    badge: 'v8.3.1',
    badgeColor: '#7c3aed',
    desc: 'Rebuilt search ranking with a zero-dependency relevance engine featuring accent/diacritic folding (Zurich → Zürich), multi-word matching, bounded 1-edit typo forgiveness on primary names, field-weighted scoring (exact & prefix names outrank notes/indirect hits), tag search in Locations, O(L+P) indexed lookups, subtle match-reason hint pills (e.g., "Matched place: Senso-ji", "Includes Kyoto"), System Collection indirect demotion, OSM Nominatim importance ranking, Quick Actions prioritized first in Home Search & ⌘K (with "Open Locations" renamed to match "Open Collections" and "Open Trips"), and rank-before-slice accuracy (e.g., "in" always ranks India #1) across dropdowns and Trip pickers—while preserving idle sort orders 100% unchanged.'
  },
  {
    icon: <Mail size={22} style={{ color: '#10b981' }} />,
    title: 'Fixed Trip Details & Expense Settlement Emailing + Light/Dark Email Layout',
    badge: 'v8.3.1',
    badgeColor: '#059669',
    desc: 'Resolved the HTTP 400 payload mismatch in "Print or Email Trip Details" and the sibling Expense Settlement email flow by aligning canonical snake_case payloads (with backward-compatible camelCase backend fallback), rendering clean empty states for checked sections with 0 entries (such as Notes), formatting reservation JSON details cleanly, resolving collaborator emails when left blank on settlement emails, escaping all user-supplied HTML, rebuilding all email headers and cards with full native Dark Mode CSS (@media prefers-color-scheme: dark + Outlook [data-ogsc]) and off-white light-mode fallbacks (zero CSS gradients or bare #ffffff backgrounds so Apple Mail, Zoho Mail, Gmail, and Outlook stay razor-sharp in both light and dark modes), and upgrading outgoing email CTAs to audience-aware links ("Download TravelBuff" → https://travelbuff.app plus privacy-safe public instance & live shared itinerary links on Trip Details/Settlement emails, and "Open My TravelBuff" deep links + footer download link on account/internal emails).'
  },
  {
    icon: <Printer size={22} style={{ color: '#06b6d4' }} />,
    title: 'Legible PDF / Print Table Spacing, Dark-Mode Contrast Parity & Home "Today\'s Trip" Clarity',
    badge: 'v8.3.1',
    badgeColor: '#0891b2',
    desc: 'Replaced stale legacy @media print column widths so "Print Selected" PDFs render crisp, well-proportioned tables across all 5 Trip Reservations columns (generous Details and right-aligned Cost), the 8-column Member Spend & Split Balance Breakdown (dedicated compact layout with tabular figures and accessible net balance colors), the 4-column Who Owes Whom Settlements table, and the 6-column Trip Expenses table with repeating headers and wrapping category/split pills. Also fixed Dark-Mode print legibility across all semantic accent tokens, pace pills, budget progress bar, and settlement badges, eliminated macOS PDF emoji stretch artifacts, kept day/section headers and the spend pie chart intact across page breaks, eliminated blank trailing PDF pages, and updated Home Page to display "Today\'s Trip" whenever a trip falling on today\'s date differs from your user-selected Active Trip.'
  },
  {
    icon: <Share2 size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Public Read-Only Shareable Trip Links (Privacy-Hardened)',
    badge: 'v8.3.0',
    badgeColor: '#7c3aed',
    desc: 'Generate a revocable, unauthenticated read-only link (#/share/<token>) from any owned trip\'s Share modal to share itineraries with family and friends without creating accounts. Strict server-side allowlist sanitization strips private expenses, booking confirmation numbers, ticket PDFs, GPS tracks, home addresses, and traveler contacts—with optional owner toggles for sanitized bookings, trip notes, and expiration dates, plus full Backup & Restore support.'
  },
  {
    icon: <Printer size={22} style={{ color: '#06b6d4' }} />,
    title: 'Editorial Print / PDF Itinerary Dossier & Offline SVG QR Code',
    badge: 'v8.3.0',
    badgeColor: '#0891b2',
    desc: 'Rebuilt printable itineraries across both Trip Plans and Public Shared Views into a magazine-grade light-paper dossier with a dedicated print masthead, an offline zero-dependency vector QR code linking back to active public itineraries, automatically expanded stop details and collapsed checklists, crisp full-width bookings tables, and clean multi-page pagination.'
  },
  {
    icon: <DollarSign size={22} style={{ color: '#10b981' }} />,
    title: '1-Click Live Exchange Rates & Trip Mode Day Transactions',
    badge: 'v8.3.0',
    badgeColor: '#059669',
    desc: 'Refresh live exchange rates in one click (zero API keys via Frankfurter/ECB with automatic 160+ currency fallback) strictly on active editable International trips with covered currencies—automatically hiding refresh controls once a trip is Completed or past its End Date while permanently displaying the last fetched rate and exact date/time fetched. Plus, Trip Mode\'s Tickets & Budget tab now shows an offline-first Day\'s Transactions list with day switcher, converted base totals, receipt preview, and 2-tap delete to prevent duplicate entries.'
  },
  {
    icon: <Zap size={22} style={{ color: '#f59e0b' }} />,
    title: 'Instant-First Fast-Boot Architecture & Zero-External Startup',
    badge: 'v8.3.0',
    badgeColor: '#d97706',
    desc: 'Self-hosted variable Inter & Outfit WOFF2 fonts pre-cached locally, removed all external Google Fonts and CDN Leaflet startup calls, added build-time Brotli/Gzip asset pre-compression with immutable caching, instant HTML shell paint, synchronous session hydration, Option 2A Cache-First Service Worker boot (< 5 ms) with a calm "Update ready · Reload" pill, deferred post-paint sync/network checks, and per-user Home instant snapshots.'
  },
  {
    icon: <Bell size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Full-View Notifications Modal & Clear Trip Note Validation Errors',
    badge: 'v8.3.0',
    badgeColor: '#7c3aed',
    desc: 'Removed single-line text truncation across the 🔔 Bell Popover and Home Needs Attention inbox so every notification reads completely on desktop and mobile, and added a full-view "View all" native modal with category filters and Snoozed & Ignored restore. Also fixed silent save failures in Planning Mode and Trip Mode trip notes with clear, accessible inline validation messages and visible disabled button styles.'
  },
  {
    icon: <Search size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Global ⌘K / Ctrl+K Command Palette (Planning Mode)',
    badge: 'v8.2.0',
    badgeColor: '#7c3aed',
    desc: 'Press ⌘K (or Ctrl+K) or tap the compact top-bar Search pill from any Planning Mode page — Trips, World Atlas, Locations, Collections, or Settings — to jump instantly across Trips, Locations, Places, Reservations, Notes, Saved Guides, World Atlas Countries, Quick Actions (Switch to Trip Mode, Log Expense, Toggle Light/Dark Theme, Import), or hand off a Travel AI / Destination News query directly to Home. Pressing ⌘K on Home focuses the centerpiece bar directly.'
  },
  {
    icon: <CheckSquare size={22} style={{ color: '#10b981' }} />,
    title: 'Always-on-Top Offline Checklists & Date-Aware Trip Notes',
    badge: 'v8.2.0',
    badgeColor: '#059669',
    desc: 'Interactive markdown checklists (- [ ] / - [x]) stay pinned at the top of Trip Notes, Trip Overview, and offline Trip Mode with live progress bars, 44px touch checkboxes, All / Remaining filters, Reset, inline "+ Add item", and 5 starter templates that smartly merge deduplicated items into your existing checklist by default (with an optional toggle for separate lists like Pre-Trip Tasks, Kids\' Bag, or Souvenirs). Plus, link any Trip Note to a specific day—or let TravelBuff auto-detect day/date mentions—so relevant reminders appear automatically in a collapsible "Notes for Today" card on Trip Mode\'s Today tab offline.'
  },
  {
    icon: <Navigation size={22} style={{ color: '#06b6d4' }} />,
    title: 'OwnTracks Auto-Check-In Hints (Trips, Library Day Trips & 🔔 Notifications)',
    badge: 'v8.2.0',
    badgeColor: '#0891b2',
    desc: 'When OwnTracks detects a 15+ minute stay within 150m of an unvisited planned stop or saved Library Place (supporting both multi-ping tracks and battery-friendly Significant-Changes stationary gaps with velocity and departure-speed drive-by filtering, excluding saved Home/Work addresses), TravelBuff surfaces a calm 1-tap "Mark Visited ✓" suggestion in Trip Mode\'s Today tab and in your global 🔔 Bell & Home Needs Attention inbox (7-day lookback, refreshed instantly after Recorder pulls)—with unified Snooze, Ignore, and Restore that immediately lights up your World Atlas and Passport Stamps.'
  },
  {
    icon: <Zap size={22} style={{ color: '#f59e0b' }} />,
    title: 'Route-Level Code Splitting & Cold-Start Offline Trip Mode Pre-Cache',
    badge: 'v8.2.0',
    badgeColor: '#d97706',
    desc: 'Split the monolithic 2.8 MB bundle into lean lazy-loaded route chunks, decoupled the 646 KB airports directory and 345 KB atlas geometry from initial startup (reducing initial JS boot by >80%), added calm route loading skeletons and smart offline fallback recovery, and introduced a build-time precache manifest so Trip Mode stays 100% offline-ready from first install.'
  },
  {
    icon: <Smartphone size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Redesigned 3-Tab Mobile Trip Mode & Thumb-Friendly Actions',
    badge: 'v8.1.0',
    badgeColor: '#7c3aed',
    desc: 'Rebuilt offline-first Trip Mode with a compact Trip Masthead and a 3-pill segmented bar (Today, Tickets & Budget, Notes) so Today opens directly to your v8.0 Hero Day Header, cached weather, clean unnumbered stops, and 44×44px thumb-friendly Navigate & Visited actions. Tickets & Budget pins today\'s offline vouchers above collapsible All Reservations and Group Split drawers, and Notes now supports category filters and inline editing.'
  },
  {
    icon: <MapPin size={22} style={{ color: '#06b6d4' }} />,
    title: 'Streamlined Location & Folder Sub-Tabs, + Add to Trip & Read-First Notes',
    badge: 'v8.1.0',
    badgeColor: '#0891b2',
    desc: 'Opened Locations and Folders now prioritize Places / Sub-Locations above the fold via clean sub-tabs (Places or Sub-Locations | Notes & Photos | History) with a mobile Map toggle, an anchored + Add to Trip popover on every place card (with duplicate-stop protection showing which day a place is already scheduled on), clickable Visit History trip links, Light Alabaster contrast fixes, and read-first Notes that show full text up to 5 lines and reveal a "More" toggle + inline Edit button only when longer.'
  },
  {
    icon: <Layers size={22} style={{ color: '#10b981' }} />,
    title: 'Collapsible Settings, Scheduled OwnTracks Recorder Pulls & Smoother UX',
    badge: 'v8.1.0',
    badgeColor: '#059669',
    desc: 'Tucked secondary integration and system settings inside native collapsible drawers with live status pills that auto-expand on Settings Search, added a configurable OwnTracks Recorder Auto-Pull Cadence (defaulting to Every 1 day with Off, 1h, 6h, 12h, 3d, and 7d options plus live last-sync status), eliminated Trips page bottom-scroll flicker, added a dynamic "What\'s New" header shortcut, and replaced hover dismissal in AI Import dropdowns with reliable click-outside, Escape, and keyboard navigation.'
  },
  {
    icon: <ShieldCheck size={22} style={{ color: '#10b981' }} />,
    title: 'Seamless WebSocket Sync Stability, Modern Google Routes & Keyless Live GPS Map',
    badge: 'v8.0.1',
    badgeColor: '#059669',
    desc: 'Eliminated recurring 5-minute WebSocket idle disconnects and false "Server not connected" flashes with dual-layer server/client heartbeats, fast silent backoff reconnection inside an 8-second grace period, revision-gated resyncs, and clean logout teardown. Migrated Google Maps street routing from deprecated DirectionsService to google.maps.routes.Route.computeRoutes() with in-memory path caching and graceful OSRM fallback, and switched the World Atlas Live GPS Map to keyless OpenStreetMap tiles to resolve CARTO "API KEY REQUIRED" map watermarks.'
  },
  {
    icon: <Home size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Home Command Center, Actionable AI Concierge & Needs Attention Inbox',
    badge: 'v8.0.0',
    badgeColor: '#7c3aed',
    desc: 'A calm new Home Page (#/home) greets you with a full-width personal header, a Google/ChatGPT-style centerpiece search bar (⌘K + ↑/↓ keyboard navigation across Trips, Locations, Places, Bookings, Notes, Countries, Tags & Quick Commands for Trips, Collections, Locations, Atlas, Notifications, Account, Settings, Feedback & Online Docs), an actionable Hybrid 3-Stage Travel + Destination News AI concierge powered by 15-Day Pre-Decided Auto AI Routing (Balanced, Ultra-Fast, Fast & Capable, and Max Quality with minimal thinking & smart failover, 4-Layer Place Grounding with opt-in Gemini Maps Grounding, "Near Me" live location awareness, Inline Mini-Trip Builder with 1-click Create Trip & Open, per-place + Save Place / + Add to Trip, hybrid AI summary + live Google News RSS headlines, and Save to Trip Notes), Active Trip Spotlight with contextual reminders, a Needs Attention Action Inbox (Home card + global 🔔 navbar bell with 1-click Mark Completed, Remind Later snooze presets, Ignore, and Snoozed & Ignored restore), instant hover sync tooltips, dual-context Open-Meteo weather, and a streamlined 5-tab top & mobile nav bar.'
  },
  {
    icon: <Globe size={22} style={{ color: '#10b981' }} />,
    title: 'Interactive World Atlas, Dual Map Styles & Verifiable Passport Stamps',
    badge: 'v8.0.0',
    badgeColor: '#059669',
    desc: 'Explore your global footprint on a self-hosted Natural Earth 110m interactive Vector Atlas (#/atlas) featuring an edge-to-edge tightened world viewBox, instant Obsidian | Editorial map style toggle (with dot-matrix sea & crisp borders), a collapsible permanent 350px Explorer / Continents / Country Inspector right panel, automatic country matching across Locations, Trips, and optional OwnTracks GPS logs, 1-click manual country stamping & Quick-Stamp Checklist, Vector ↔ Live GPS Map toggle, PNG export, Travel DNA, Corners of the Earth, and 20 verifiable Passport Stamps.'
  },
  {
    icon: <Layers size={22} style={{ color: '#06b6d4' }} />,
    title: 'Refined Hierarchical Itinerary & Planning Workspace + Route Optimizer',
    badge: 'v8.0.0',
    badgeColor: '#0891b2',
    desc: 'Redesigned itineraries across both Specific Trip Plans (clean journal reading with zero stop numbers and category-icon Co-Pilot Map pins) and the 3-Column Planning Workspace (matching bold "DAY # · Stay Location" + Date hero headers, preserved 1-2-3 chronological pin numbers, anchored ⚙ Setup popovers, and collapsible Map/Places Bank rails). Includes automatic 5-tier Day Pace badges and free 1-click "✨ Optimize Order" route reordering with Undo.'
  },
  {
    icon: <Sun size={22} style={{ color: '#f59e0b' }} />,
    title: 'Zero-Key Open-Meteo Weather (Planning + Offline Trip Mode) & Animated Covers',
    badge: 'v8.0.0',
    badgeColor: '#d97706',
    desc: 'Automatic live 14-day forecasts, 5-year seasonal "Typical" averages for trips further out, and historical weather via Open-Meteo (°C/°F toggle in Settings) — cached locally for offline Trip Mode. Location Folders, auto-cover Collections, and auto-cover Trips cards now glide between photos with GPU-composited 900ms crossfades, subtle Ken Burns drift, pre-decoded zero-flash transitions, and reduced-motion support.'
  },
  {
    icon: <Compass size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Unified Left Filter Sidebar, Photo-Led Galleries & Cinematic Detail Cover Heroes',
    badge: 'v7.10.0',
    badgeColor: '#7c3aed',
    desc: 'A major visual refresh across Trips, Locations, and Collections: filter effortlessly from a sticky Left Filter Sidebar with built-in searchable filter dropdowns (collapsible drawer on mobile) without stretching cards on widescreen monitors, browse cleaner photo-led Collections and Trips cards with 1-click Cover Pickers, highlight your active journey in the Trips Spotlight Card, and open any Trip, Location, Folder, or Collection into a scroll-away Cinematic Cover Hero Banner.'
  },
  {
    icon: <Camera size={22} style={{ color: '#06b6d4' }} />,
    title: 'Trip Immich Photo Albums & Location Association',
    badge: 'v7.10.0',
    badgeColor: '#0891b2',
    desc: 'Link your self-hosted Immich photo albums or shared album links directly to any trip plan. Automatically associates photos and visit dates with all visited destinations in one click, preserving multiple historical albums per location with intelligent deduplication.'
  },
  {
    icon: <ArrowUpDown size={22} style={{ color: '#f59e0b' }} />,
    title: 'Hybrid Trip Overview & Split-Screen Itinerary Workspace',
    badge: 'v7.10.0',
    badgeColor: '#d97706',
    desc: 'Redesigned the Specific Trip Plan into a clutter-free 6-tab workspace featuring an Executive Bento Overview (Budget Progress Ring, Next Booking, GPS summary, an always-expanded "Planned vs. Left to Plan" Trip Readiness Checklist that evolves into Post-Trip Wrap-Up, and 1-click Trip Mode), a dynamic Day-by-Day Active Trip Spotlight Card with 1-click day/tab deep-links and automatic Today\'s Schedule switching, a 60/40 Split-Screen Itinerary with synchronized Co-Pilot Map, inline stop reordering & notes, editable Trip Notes, and a clean "···" header overflow menu.'
  },
  {
    icon: <Navigation size={22} style={{ color: '#06b6d4' }} />,
    title: 'Inline Trip Plan Map & GPS Route Tracking',
    badge: 'v7.10.0',
    badgeColor: '#0891b2',
    desc: 'Explore your trip on an interactive embedded map directly within your Trip Plan view with a dedicated "Map" Jump To button. Toggle OwnTracks GPS trail overlays with precision dual telemetry metrics comparing Planned Route Distance vs. Actual GPS Traveled (capped to 2 decimal places).'
  },
  {
    icon: <MapPin size={22} style={{ color: '#10b981' }} />,
    title: 'Planning Workspace Map Fix & Smart GPS Feedback',
    badge: 'v7.10.0',
    badgeColor: '#059669',
    desc: 'Resolved place pin rendering in the 3-column Planning Workspace so all scheduled itinerary places reliably display on the map. Added smart GPS feedback when coordinates are missing or recorded off-route (>50 km), featuring a clean "GPS Trail Off-Route." status and proximity-aware auto-framing.'
  },
  {
    icon: <Sparkles size={22} style={{ color: '#8b5cf6' }} />,
    title: 'My Travel Footprint Shortcut & Date/Time Formats',
    badge: 'v7.10.0',
    badgeColor: '#7c3aed',
    desc: 'Jump directly to your global lifetime travel footprint from Settings -> OwnTracks. Customize your preferred app-wide Date Display Format (ISO, European, US, or Long) and Time clock (12h or 24h) with full offline support and timestamp telemetry.'
  },
  {
    icon: <Sparkles size={22} style={{ color: '#8b5cf6' }} />,
    title: 'AI Prompt-Based Trip Discovery & 2-Phase Itinerary Builder',
    badge: 'v7.9.0',
    badgeColor: '#7c3aed',
    desc: 'Write a natural-language prompt inside Plan New Trip -> AI Assisted to discover destinations and places automatically. Review and customize suggested stops in an interactive checklist, populate your Locations library first (with graceful fallback when a place cannot be enriched from Wiki/geocoder), and build your day-by-day route.'
  },
  {
    icon: <Share2 size={22} style={{ color: '#10b981' }} />,
    title: 'Live Collaborative Trip Sharing with Local Users',
    badge: 'v7.9.0',
    badgeColor: '#059669',
    desc: 'Share any trip with other users on the same TravelBuff instance with View-Only or Co-Editor permissions, real-time WebSocket sync, isolated library read-through so collaborators\' personal Locations stay clean, accurate Trip Owner expense attribution, and 1-click trip cloning.'
  },
  {
    icon: <Mail size={22} style={{ color: '#38bdf8' }} />,
    title: 'Native SMTP Email Notifications & Self-Service Password Reset',
    badge: 'v7.9.0',
    badgeColor: '#0284c7',
    desc: 'Configure SMTP in Admin Settings to enable HTML itinerary emails alongside Print, "Who Owes Whom" expense settlement emails, trip share invitations, automated upcoming trip countdown reminders, admin password reset emails, and self-service 6-digit login recovery.'
  },
  {
    icon: <MessageSquarePlus size={22} style={{ color: '#f59e0b' }} />,
    title: 'Direct In-App Feedback & Bug Reporting',
    badge: 'v7.9.0',
    badgeColor: '#d97706',
    desc: 'Submit bug reports, feature requests, and general feedback directly to the TravelBuff team from the user profile menu or Settings — protected by Ed25519 cryptographic signatures, Proof-of-Work verification, and multi-tier rate limiting.'
  },
  {
    icon: <Smartphone size={22} style={{ color: '#10b981' }} />,
    title: 'Full-Page Mobile Trip Scrolling',
    badge: 'v7.9.0',
    badgeColor: '#059669',
    desc: 'On mobile viewports, the top trip summary and navigation bar now scrolls naturally with the page instead of staying pinned, freeing up vertical screen space for your daily itinerary, map, and expense ledger.'
  },
  {
    icon: <ShieldCheck size={22} style={{ color: '#10b981' }} />,
    title: 'Security Patch & Dependency Hardening',
    badge: 'v7.8.3',
    badgeColor: '#059669',
    desc: 'Updated core dependencies to patch known vulnerabilities, upgrading Vite to v7.3.7 to resolve dev-server file exposure advisories and overriding follow-redirects to v1.16.1 to address header leak risks.'
  },
  {
    icon: <Users size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Focused Trip Member Expense Splitting',
    badge: 'v7.8.2',
    badgeColor: '#7c3aed',
    desc: 'Configuring expense splits now displays only the active members on your trip rather than your entire saved contacts directory. Adding trip travelers remains cleanly accessible via the "+" button in the trip header.'
  },
  {
    icon: <MapPin size={22} style={{ color: '#10b981' }} />,
    title: 'Google Maps Resilience & Seamless OpenStreetMap Fallback',
    badge: 'v7.8.1',
    badgeColor: '#059669',
    desc: 'Fixed an issue where disabling Google Maps in Settings could be overridden when opening trips. Also introduced automatic, silent fallback to OpenStreetMap/Leaflet whenever Google Cloud billing or authentication issues occur, eliminating blocking pop-ups.'
  },
  {
    icon: <Sparkles size={22} style={{ color: '#8b5cf6' }} />,
    title: 'Account Profiles, Immich Face Link & Trip Owner Management',
    badge: 'v7.8.0',
    badgeColor: '#7c3aed',
    desc: 'Set personal Display Names and link your user account directly to a recognized face profile in Immich. The Account Owner is added by default to all trips as a traveler with their photo avatar, but can be removed for companion-only trips. Split ledger and Who Owes Whom tables now clearly attribute expenses to the Account Owner.'
  },
  {
    icon: <Sparkles size={22} style={{ color: '#10b981' }} />,
    title: 'Expense Splitting, On-Behalf Payments & Pairwise Settlement',
    badge: 'v7.8.0',
    badgeColor: '#059669',
    desc: 'Split shared expenses across Main Members, log 100% reimbursable expenses paid on behalf of a specific companion (or vice versa), and view bilateral pairwise settlements where non-active members paying for others are accurately settled without false cross-member debts.'
  },
  {
    icon: <Navigation size={22} style={{ color: '#38bdf8' }} />,
    title: 'Full-Page Trip Workspace, Sticky Jump-Bar & Focus Mode',
    badge: 'v7.8.0',
    badgeColor: '#0284c7',
    desc: 'Specific Trip Plans now open in a spacious full-page workspace below the top header with a top-right close button, a sticky section jump-bar, 1-section Focus Mode toggle, collapsible "+ Log Expense" forms, and modal-safe Escape key handling.'
  },
  {
    icon: <Cloud size={22} style={{ color: '#38bdf8' }} />,
    title: '3-Section CSV Export & Trip Data Mobility',
    badge: 'v7.8.0',
    badgeColor: '#0284c7',
    desc: 'Restructured CSV exports into three clean sections: Summary & Member Breakdown, Final Settlement Summary, and Detailed Ledger. Full trips can also be exported and imported across TravelBuff instances as portable JSON packages.'
  },
  {
    icon: <Sparkles size={22} style={{ color: '#10b981' }} />,
    title: 'Journey & Print Fixes',
    badge: 'v7.7.4',
    badgeColor: '#059669',
    desc: 'Fixed an issue preventing edits to the Outbound/Return Journey configuration from saving in the chronological itinerary view. Also fixed a rendering glitch that caused the mobile navigation bar to appear in print previews.'
  }
];

function WhatsNewModal({ isOpen, onClose, onNavigateTab }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="tb-whatsnew-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`What's New in TravelBuff ${APP_VERSION}`}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      <div className="tb-whatsnew-card">
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 4px 12px rgba(124, 58, 237, 0.3)'
            }}>
              <Sparkles size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)' }}>What's New in TravelBuff</h3>
                <span style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '12px',
                  background: 'rgba(124, 58, 237, 0.2)',
                  color: 'var(--accent-primary-hover)',
                  border: '1px solid rgba(124, 58, 237, 0.4)'
                }}>
                  {APP_VERSION}
                </span>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Discover the latest features, performance improvements, and workflow updates.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            title="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Feature List */}
        <div
          className="tb-whatsnew-list"
          style={{
            flexGrow: 1,
            overflowY: 'auto',
            paddingRight: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            overscrollBehavior: 'contain'
          }}
        >
          {FEATURES.map((f, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                gap: '14px',
                padding: '14px 16px',
                borderRadius: '12px',
                background: 'var(--bg-app)',
                border: '1px solid var(--border-glass)'
              }}
            >
              <div style={{ flexShrink: 0, marginTop: '2px' }}>
                {f.icon}
              </div>
              <div style={{ flexGrow: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)' }}>{f.title}</span>
                  <span style={{
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: `${f.badgeColor}25`,
                    color: f.badgeColor,
                    border: `1px solid ${f.badgeColor}40`
                  }}>
                    {f.badge}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {f.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: '20px',
          paddingTop: '16px',
          borderTop: '1px solid var(--border-glass)',
          flexShrink: 0
        }}>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Offline-first & self-hosted
          </span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onClose}
            style={{ padding: '8px 24px', fontWeight: 600, borderRadius: '8px' }}
          >
            Got it, let's explore!
          </button>
        </div>
      </div>
    </div>
  );
}

export default React.memo(WhatsNewModal);
