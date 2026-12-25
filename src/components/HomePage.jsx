import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookmarkPlus,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudOff,
  Compass,
  ExternalLink,
  EyeOff,
  FileText,
  FolderOpen,
  Globe,
  Inbox,
  Layers,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  MessageSquarePlus,
  Newspaper,
  Plane,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tag,
  Ticket,
  User,
  Wand2,
  X
} from 'lucide-react';
import { db } from '../clientDb.js';
import { ALL_ATLAS_COUNTRIES, WORLD_ATLAS_GEO, iso2ToFlagEmoji } from '../utils/countryMatcher.js';
import { formatAppDate } from '../utils/dateFormatter.js';
import {
  ATTENTION_PREFS_EVENT,
  SNOOZE_PRESETS,
  addSuggestedPlaceToTrip,
  computeClientAttentionItems,
  createDraftTripFromAiPlan,
  ignoreAttentionItem,
  markTripCompletedFromInbox,
  partitionAttentionItems,
  readAttentionDismissals,
  restoreAllAttentionItems,
  restoreAttentionItem,
  saveAnswerToTripNote,
  saveSuggestedPlaceToLibrary,
  snoozeAttentionItem,
  syncAttentionDismissalsFromServer
} from '../utils/homeActionService.js';
import {
  formatSingleTemp,
  formatTempRange,
  getWeatherPrefs,
  readCachedTripWeather
} from '../utils/weatherCache.js';
import AnimatedCoverSlideshow from './common/AnimatedCoverSlideshow.jsx';
import { safeParseNotes } from './trip/tripViewUtils.js';
import {
  TRAVEL_ONLY_REFUSAL_MESSAGE,
  classifyTravelGuardrail,
  detectNearMeIntent,
  rewriteNearMeQueryWithCity
} from '../utils/travelGuardrail.js';
import { trackAiTierCall, trackApiCall } from '../utils/apiTracker.js';

const RECENT_SEARCHES_KEY = 'tb_home_recent_searches';

function getTimeGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function normalizePhotoUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return `/${trimmed}`;
}

function readRecentSearches() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((s) => typeof s === 'string' && s.trim()).slice(0, 5) : [];
  } catch {
    return [];
  }
}

function pushRecentSearch(query) {
  const clean = String(query || '').trim();
  if (clean.length < 2) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch (_) {}
  return next;
}

function guessClientIntentLabel(q) {
  const text = String(q || '').trim();
  if (/\b(news|headlines|advisory|strike|protest|closure|earthquake|typhoon|wildfire|safety|happening)\b/i.test(text)) {
    return { mode: 'destination_news', icon: '📰', label: `Get travel news & summary for "${text}"` };
  }
  if (/\b(plan|build|create|itinerary|weekend|day\s+trip|\d+[- ]?days?)\b/i.test(text)) {
    return { mode: 'trip_plan', icon: '✈️', label: `Build an actionable trip plan for "${text}"` };
  }
  return { mode: 'auto', icon: '✨', label: `Ask Travel AI about "${text}"` };
}

function buildTripDayOptions(trip) {
  if (!trip) return [];
  const len = Math.max(1, Number(trip.length) || 1);
  const startIso = trip.start_date && /^\d{4}-\d{2}-\d{2}/.test(trip.start_date) ? trip.start_date.slice(0, 10) : null;
  const opts = [];
  for (let i = 0; i < len; i++) {
    if (startIso) {
      const m = startIso.match(/^(\d{4})-(\d{2})-(\d{2})/);
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + i));
      const iso = d.toISOString().slice(0, 10);
      opts.push({ key: iso, label: `Day ${i + 1} (${formatAppDate(iso)})` });
    } else {
      opts.push({ key: `Day ${i + 1}`, label: `Day ${i + 1}` });
    }
  }
  return opts;
}

const EMPTY_HOME_DEXIE_DATA = Object.freeze({
  trips: [],
  locations: [],
  places: [],
  collections: [],
  itineraries: [],
  reservations: [],
  tripNotes: [],
  tags: [],
  entityTags: []
});

export default function HomePage({
  token,
  userId,
  userDisplayName,
  syncStatus,
  onNavigateTab,
  onOpenTrip,
  onOpenTripTab,
  onOpenLocation,
  onOpenCollection,
  onOpenAtlasCountry,
  onOpenTripMode,
  onOpenImport,
  onOpenAiReview,
  onOpenAccount,
  onOpenFeedback,
  onOpenNotifications,
  onLaunchTripWizardWithPrompt,
  onLaunchNewTrip
}) {
  const [summary, setSummary] = useState(null);
  const [summaryRefreshTick, setSummaryRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [offlineFallback, setOfflineFallback] = useState(false);

  // Immich On-This-Day memory (async, non-blocking)
  const [immichMemories, setImmichMemories] = useState([]);
  const [immichThumbBlobUrl, setImmichThumbBlobUrl] = useState(null);

  // Centerpiece Search & Travel-Guarded AI state
  const searchInputRef = useRef(null);
  const searchWrapRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [recentSearches, setRecentSearches] = useState(() => readRecentSearches());

  const [aiResponse, setAiResponse] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiElapsedSec, setAiElapsedSec] = useState(0);
  const [aiError, setAiError] = useState('');
  const [aiErrorMeta, setAiErrorMeta] = useState(null);
  const [locationPromptCity, setLocationPromptCity] = useState('');
  const [locatingBrowserGps, setLocatingBrowserGps] = useState(false);
  const [locationPromptNote, setLocationPromptNote] = useState('');
  const [showChangeCityInput, setShowChangeCityInput] = useState(false);
  const lastAiRequestRef = useRef({ query: '', mode: 'auto' });
  const aiAbortRef = useRef(null);

  // Actionable Inline Mini-Trip Builder state
  const [draftTripName, setDraftTripName] = useState('');
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftLengthDays, setDraftLengthDays] = useState(3);
  const [draftCheckedStops, setDraftCheckedStops] = useState({});
  const [creatingDraftTrip, setCreatingDraftTrip] = useState(false);
  const [draftProgressMsg, setDraftProgressMsg] = useState('');

  // Actionable Place / Note states
  const [savingPlaceMap, setSavingPlaceMap] = useState({});
  const [savedPlaceMap, setSavedPlaceMap] = useState({});
  const [addToTripOpenIdx, setAddToTripOpenIdx] = useState(null);
  const [addToTripTargetId, setAddToTripTargetId] = useState('');
  const [addToTripDayKey, setAddToTripDayKey] = useState('');
  const [addToTripFeedback, setAddToTripFeedback] = useState({});
  const [notePickerOpen, setNotePickerOpen] = useState(false);
  const [noteTargetTripId, setNoteTargetTripId] = useState('');
  const [noteSavedMsg, setNoteSavedMsg] = useState('');
  const [actionBanner, setActionBanner] = useState('');
  const [completingTripId, setCompletingTripId] = useState(null);
  const [attentionDismissals, setAttentionDismissals] = useState(() => readAttentionDismissals(userId));
  const [homeSnoozeOpenId, setHomeSnoozeOpenId] = useState(null);
  const [homeShowHidden, setHomeShowHidden] = useState(false);

  // On-demand AI Curated Picks (only when user clicks "AI Picks")
  const [aiCuratedPicks, setAiCuratedPicks] = useState(null);
  const [aiCuratedLoading, setAiCuratedLoading] = useState(false);

  // Live weather & notification dismissal preference listeners
  const [weatherPrefs, setWeatherPrefs] = useState(() => getWeatherPrefs());

  useEffect(() => {
    const onPrefsChanged = (e) => {
      setWeatherPrefs(e.detail || getWeatherPrefs());
    };
    const onAttentionPrefsChanged = (e) => {
      setAttentionDismissals(e?.detail?.map || readAttentionDismissals(userId));
    };
    setAttentionDismissals(readAttentionDismissals(userId));
    window.addEventListener('tb_weather_prefs_changed', onPrefsChanged);
    window.addEventListener(ATTENTION_PREFS_EVENT, onAttentionPrefsChanged);
    return () => {
      window.removeEventListener('tb_weather_prefs_changed', onPrefsChanged);
      window.removeEventListener(ATTENTION_PREFS_EVENT, onAttentionPrefsChanged);
    };
  }, [userId]);

  // Consolidated single Dexie live subscription prevents 9 back-to-back renders during initial sync/hydration
  const homeDexieData = useLiveQuery(
    async () => ({
      trips: await db.trips.toArray(),
      locations: await db.locations.toArray(),
      places: await db.places.toArray(),
      collections: await db.collections.toArray(),
      itineraries: await db.itinerary_items.toArray(),
      reservations: await db.reservations.toArray(),
      tripNotes: db.trip_notes ? await db.trip_notes.toArray() : [],
      tags: await db.tags.toArray(),
      entityTags: await db.entity_tags.toArray()
    }),
    [],
    EMPTY_HOME_DEXIE_DATA
  );
  const {
    trips: dexieTrips,
    locations: dexieLocations,
    places: dexiePlaces,
    collections: dexieCollections,
    itineraries: dexieItineraries,
    reservations: dexieReservations,
    tripNotes: dexieTripNotes,
    tags: dexieTags,
    entityTags: dexieEntityTags
  } = homeDexieData;

  // Close search dropdown on outside click
  useEffect(() => {
    const onDocDown = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchFocused(false);
        setHighlightedIdx(-1);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  // Cmd+K / Ctrl+K focuses centerpiece search input on Home
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchFocused(true);
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchFocused(false);
        setHighlightedIdx(-1);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hasLoadedSummaryRef = useRef(false);
  const wasOfflineRef = useRef(false);

  // Track genuine offline -> online recovery without cancelling/re-fetching on routine synced <-> syncing pulses
  useEffect(() => {
    const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (browserOffline || syncStatus === 'offline') {
      wasOfflineRef.current = true;
      // Only switch into OfflineFallback if the browser is truly offline or we have no loaded summary yet
      if (browserOffline || !hasLoadedSummaryRef.current) {
        setOfflineFallback(true);
        setLoading(false);
      }
      return;
    }
    if (syncStatus === 'synced' && wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setOfflineFallback(false);
      setSummaryRefreshTick((t) => t + 1);
    }
  }, [syncStatus]);

  // Fetch /api/home/summary once on mount (and on explicit refresh/reconnection)
  useEffect(() => {
    let cancelled = false;
    const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!token || browserOffline) {
      wasOfflineRef.current = true;
      if (!hasLoadedSummaryRef.current || browserOffline) {
        setOfflineFallback(true);
        setLoading(false);
      }
      return;
    }

    if (!hasLoadedSummaryRef.current) {
      setLoading(true);
    }
    setOfflineFallback(false);

    fetch('/api/home/summary', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        hasLoadedSummaryRef.current = true;
        wasOfflineRef.current = false;
        setSummary(data);
        if (data?.dismissedNotifications) {
          setAttentionDismissals(syncAttentionDismissalsFromServer(userId, data.dismissedNotifications));
        }
        setLoading(false);

        // Fetch Immich On-This-Day memories asynchronously ONLY if Immich is configured
        if (data?.immichConfigured) {
          fetch('/api/immich/memories', {
            headers: { Authorization: `Bearer ${token}` }
          })
            .then((r) => (r.ok ? r.json() : { configured: false, memories: [] }))
            .then((memData) => {
              if (!cancelled && Array.isArray(memData?.memories) && memData.memories.length > 0) {
                setImmichMemories(memData.memories);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) {
          wasOfflineRef.current = true;
          if (!hasLoadedSummaryRef.current) {
            setOfflineFallback(true);
          }
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, summaryRefreshTick]);

  // Authenticated thumbnail fetch for lead Immich memory
  const leadImmichMemory = immichMemories[0] || null;
  useEffect(() => {
    let objectUrl = null;
    let cancelled = false;
    if (!leadImmichMemory?.thumbUrl || !token) {
      setImmichThumbBlobUrl(null);
      return;
    }
    fetch(leadImmichMemory.thumbUrl, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (cancelled || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setImmichThumbBlobUrl(objectUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [leadImmichMemory?.thumbUrl, token]);

  // Active / upcoming trips for "+ Add to Trip" and "Save to Trip Notes"
  const assignableTrips = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return [...dexieTrips]
      .filter((t) => t && t.visited !== 1)
      .sort((a, b) => {
        const aAct = safeParseNotes(a.notes).isActive ? 1 : 0;
        const bAct = safeParseNotes(b.notes).isActive ? 1 : 0;
        if (aAct !== bAct) return bAct - aAct;
        const aDate = a.start_date || '9999-99-99';
        const bDate = b.start_date || '9999-99-99';
        if (aDate >= todayIso && bDate < todayIso) return -1;
        if (bDate >= todayIso && aDate < todayIso) return 1;
        return aDate.localeCompare(bDate);
      });
  }, [dexieTrips]);

  // Sync Inline Mini-Trip Builder fields whenever a new AI tripDraft arrives
  useEffect(() => {
    const draft = aiResponse?.tripDraft;
    if (!draft) return;
    setDraftTripName(draft.name || 'Planned Trip');
    setDraftStartDate('');
    setDraftLengthDays(draft.lengthDays || draft.days?.length || 3);
    const checks = {};
    (draft.days || []).forEach((d, dIdx) => {
      (d.stops || []).forEach((_, sIdx) => {
        checks[`d${dIdx}_s${sIdx}`] = true;
      });
    });
    setDraftCheckedStops(checks);
    setDraftProgressMsg('');
  }, [aiResponse?.tripDraft]);

  // Compute offline Dexie fallback spotlight trip (respects Pinned Active Trip first!)
  const offlineSpotlight = useMemo(() => {
    if (!dexieTrips.length) return null;
    const todayIso = new Date().toISOString().slice(0, 10);
    const pinnedActive = dexieTrips.find((t) => t.visited !== 1 && Boolean(safeParseNotes(t.notes).isActive));
    const dateActive = dexieTrips.find(
      (t) => t.visited !== 1 && t.start_date && t.start_date <= todayIso && (t.end_date || t.start_date) >= todayIso
    );
    const upcoming = dexieTrips
      .filter((t) => t.visited !== 1 && t.start_date && t.start_date > todayIso)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
    const picked = pinnedActive || dateActive || upcoming || dexieTrips[0];
    if (!picked) return null;

    const cachedWx = readCachedTripWeather(picked.id);
    const targetDate = pinnedActive || dateActive ? todayIso : picked.start_date ? picked.start_date.slice(0, 10) : todayIso;
    const dayWx = cachedWx?.days?.[targetDate] || Object.values(cachedWx?.days || {})[0] || null;

    return {
      id: picked.id,
      name: picked.name,
      start_date: picked.start_date,
      end_date: picked.end_date,
      length: picked.length || 1,
      status: pinnedActive || dateActive ? 'active' : upcoming ? 'upcoming' : 'draft',
      cachedWeather: dayWx
    };
  }, [dexieTrips]);

  // Reactive Needs Attention items (merges live Dexie trip tasks + server pending AI imports, partitioned by snooze/ignore)
  const { activeItems: attentionItems, hiddenItems: hiddenAttentionItems } = useMemo(() => {
    const computed = computeClientAttentionItems({
      trips: dexieTrips,
      itineraries: dexieItineraries,
      reservations: dexieReservations,
      pendingAiImportsCount: summary?.quickInbox?.pendingAiImportsCount || 0,
      pendingGuidesCount: summary?.quickInbox?.pendingGuidesCount || 0
    });
    const rawList = computed.length > 0 ? computed : (Array.isArray(summary?.attentionItems) ? summary.attentionItems : []);
    return partitionAttentionItems(rawList, attentionDismissals);
  }, [dexieTrips, dexieItineraries, dexieReservations, summary, attentionDismissals]);

  const aiConfigured = Boolean(summary?.aiConfigured);
  const weatherEnabled = weatherPrefs.enabled && (summary ? summary.weatherEnabled !== false : true);
  const tempUnit = weatherPrefs.unit || summary?.tempUnit || 'C';
  const greetingName = summary?.userDisplayName || userDisplayName || 'Traveler';
  const spotlight = summary?.spotlightTrip || null;
  const spotlightHasLocation = Boolean(spotlight?.destinationNames?.length > 0);
  const spotlightPhotos = useMemo(
    () => (spotlight?.coverPhotos || []).map(normalizePhotoUrl).filter(Boolean),
    [spotlight?.coverPhotos]
  );

  // Quick Commands (100% functional without AI!)
  const quickCommands = useMemo(
    () => [
      {
        id: 'cmd-trips',
        label: 'Open Trips',
        meta: 'All planned, active & past journeys',
        keywords: 'trips trip journeys itineraries travel plans view trips open trips',
        icon: 'plane',
        showOnEmpty: true,
        run: () => onNavigateTab?.('trips')
      },
      {
        id: 'cmd-new-trip',
        label: 'Plan a New Trip',
        meta: 'Open Trip Creator',
        keywords: 'new trip create plan itinerary start trip',
        icon: 'plane',
        showOnEmpty: true,
        run: () => (onLaunchNewTrip ? onLaunchNewTrip() : onNavigateTab?.('trips'))
      },
      {
        id: 'cmd-atlas',
        label: 'Open World Atlas & Passport',
        meta: '195 UN countries & stamps',
        keywords: 'world atlas map countries passport stamps visited',
        icon: 'globe',
        showOnEmpty: true,
        run: () => onNavigateTab?.('atlas')
      },
      {
        id: 'cmd-locations',
        label: 'Browse Locations Library',
        meta: 'Folders, destinations & places',
        keywords: 'locations location library places destinations add location open locations',
        icon: 'mappin',
        showOnEmpty: true,
        run: () => onNavigateTab?.('locations')
      },
      {
        id: 'cmd-collections',
        label: 'Open Collections',
        meta: 'Curated place lists & guides',
        keywords: 'collections collection curated lists folders guides open collections',
        icon: 'layers',
        showOnEmpty: true,
        run: () => onNavigateTab?.('collections')
      },
      {
        id: 'cmd-trip-mode',
        label: 'Launch Offline Trip Mode',
        meta: 'On-the-go itinerary & offline docs',
        keywords: 'trip mode offline active travel companion',
        icon: 'compass',
        showOnEmpty: false,
        run: () => onOpenTripMode?.()
      },
      {
        id: 'cmd-import',
        label: 'Import Travel Guide / URL',
        meta: 'Extract places from blogs or notes',
        keywords: 'import url markdown guide document scrape',
        icon: 'wand',
        showOnEmpty: false,
        run: () => onOpenImport?.('url')
      },
      {
        id: 'cmd-notifications',
        label: 'Open Notifications & Inbox',
        meta:
          attentionItems.length > 0
            ? `${attentionItems.length} pending item${attentionItems.length === 1 ? '' : 's'}`
            : 'All caught up · Alerts & pending tasks',
        keywords: 'notifications notification inbox bell alerts reminders needs attention pending tasks',
        icon: 'bell',
        showOnEmpty: false,
        run: () => onOpenNotifications?.()
      },
      {
        id: 'cmd-account',
        label: 'Account Details & Profile',
        meta: 'Display name, email, notifications & password',
        keywords: 'account details profile username email password security user notifications reminders',
        icon: 'user',
        showOnEmpty: false,
        run: () => (onOpenAccount ? onOpenAccount() : onNavigateTab?.('settings'))
      },
      {
        id: 'cmd-settings',
        label: 'Open Settings & Integrations',
        meta: 'Configuration, AI, Immich, OwnTracks, Backup',
        keywords: 'settings configuration config preferences account details backup restore weather ai immich owntracks api keys integrations',
        icon: 'settings',
        showOnEmpty: true,
        run: () => onNavigateTab?.('settings')
      },
      {
        id: 'cmd-feedback',
        label: 'Send Feedback',
        meta: 'Report a bug or suggest a feature',
        keywords: 'feedback bug report issue suggestion feature request contact support',
        icon: 'feedback',
        showOnEmpty: false,
        run: () => onOpenFeedback?.()
      },
      {
        id: 'cmd-docs',
        label: 'TravelBuff Documentation',
        meta: 'travelbuff.app/#docs ↗',
        keywords: 'documentation docs help guide manual faq wiki support reference travelbuff',
        icon: 'book',
        showOnEmpty: false,
        run: () => {
          window.open('https://travelbuff.app/#docs', '_blank', 'noopener,noreferrer');
        }
      }
    ],
    [onLaunchNewTrip, onNavigateTab, onOpenTripMode, onOpenImport, onOpenAccount, onOpenFeedback, onOpenNotifications, attentionItems.length]
  );

  // Expanded Instant Local Search (Trips, Locations, Places, Collections, Countries, Reservations, Notes, Tags, Commands)
  const localSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const tripNameById = new Map(dexieTrips.map((t) => [String(t.id), t.name]));
    const locNameById = new Map(dexieLocations.map((l) => [String(l.id), l.name]));

    const trips = dexieTrips
      .filter((t) => String(t.name || '').toLowerCase().includes(q))
      .slice(0, 4);

    const locations = dexieLocations
      .filter(
        (l) =>
          !l.is_archived &&
          (String(l.name || '').toLowerCase().includes(q) ||
            String(l.country || '').toLowerCase().includes(q) ||
            String(l.state || '').toLowerCase().includes(q))
      )
      .slice(0, 5);

    const places = dexiePlaces
      .filter(
        (p) =>
          !p.is_archived &&
          (String(p.name || '').toLowerCase().includes(q) ||
            String(p.category || '').toLowerCase().includes(q) ||
            String(p.notes || '').toLowerCase().includes(q))
      )
      .slice(0, 5)
      .map((p) => ({ ...p, parentName: locNameById.get(String(p.location_id)) || '' }));

    const collections = dexieCollections
      .filter((c) => String(c.name || '').toLowerCase().includes(q))
      .slice(0, 3);

    // Countries (World Atlas deep-link)
    const countries = ALL_ATLAS_COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.iso2.toLowerCase() === q
    ).slice(0, 3);

    // Reservations (airlines, hotels, PNRs, confirmation numbers)
    const reservations = dexieReservations
      .filter((r) => {
        const hay = `${r.title || ''} ${r.type || ''} ${typeof r.details === 'string' ? r.details : JSON.stringify(r.details || '')}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 3)
      .map((r) => ({ ...r, tripName: tripNameById.get(String(r.trip_id)) || 'Trip' }));

    // Trip Notes
    const notes = dexieTripNotes
      .filter((n) => `${n.title || ''} ${n.content || ''} ${n.category || ''}`.toLowerCase().includes(q))
      .slice(0, 3)
      .map((n) => ({ ...n, tripName: tripNameById.get(String(n.trip_id)) || 'Trip' }));

    // Tags matching query -> surface tagged locations/places
    const cleanTagQ = q.replace(/^#/, '');
    const matchingTagIds = new Set(
      dexieTags.filter((t) => String(t.name || '').toLowerCase().includes(cleanTagQ)).map((t) => String(t.id))
    );
    const taggedMatches = [];
    if (matchingTagIds.size > 0) {
      const seenTagged = new Set();
      for (const et of dexieEntityTags) {
        if (!matchingTagIds.has(String(et.tag_id))) continue;
        const eid = String(et.entity_id);
        if (seenTagged.has(eid)) continue;
        const tagObj = dexieTags.find((t) => String(t.id) === String(et.tag_id));
        const loc = dexieLocations.find((l) => String(l.id) === eid && !l.is_archived);
        if (loc) {
          seenTagged.add(eid);
          taggedMatches.push({ id: loc.id, name: loc.name, entityType: 'location', locationId: loc.id, isFolder: loc.is_folder === 1, tagName: tagObj?.name || '' });
        } else {
          const pl = dexiePlaces.find((p) => String(p.id) === eid && !p.is_archived);
          if (pl) {
            seenTagged.add(eid);
            taggedMatches.push({ id: pl.id, name: pl.name, entityType: 'place', locationId: pl.location_id, isFolder: false, tagName: tagObj?.name || '' });
          }
        }
        if (taggedMatches.length >= 3) break;
      }
    }

    // Matching Quick Commands (supports both direct substring and multi-word token matching)
    const queryTokens = q.split(/\s+/).filter(Boolean);
    const commands = quickCommands
      .filter((cmd) => {
        const haystack = `${cmd.label} ${cmd.meta || ''} ${cmd.keywords || ''}`.toLowerCase();
        if (haystack.includes(q)) return true;
        return queryTokens.length > 1 && queryTokens.every((tok) => haystack.includes(tok));
      })
      .slice(0, 5);

    const total =
      trips.length +
      locations.length +
      places.length +
      collections.length +
      countries.length +
      reservations.length +
      notes.length +
      taggedMatches.length +
      commands.length;

    return { trips, locations, places, collections, countries, reservations, notes, taggedMatches, commands, total };
  }, [
    searchQuery,
    dexieTrips,
    dexieLocations,
    dexiePlaces,
    dexieCollections,
    dexieReservations,
    dexieTripNotes,
    dexieTags,
    dexieEntityTags,
    quickCommands
  ]);

  // Elapsed seconds ticker while an AI query is in-flight + abort cleanup on unmount
  useEffect(() => {
    if (!aiLoading) {
      setAiElapsedSec(0);
      return;
    }
    setAiElapsedSec(0);
    const interval = setInterval(() => {
      setAiElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [aiLoading]);

  useEffect(() => {
    return () => {
      if (aiAbortRef.current) {
        try { aiAbortRef.current.abort('unmount'); } catch (_) {}
        aiAbortRef.current = null;
      }
    };
  }, []);

  const handleCancelAi = () => {
    if (aiAbortRef.current) {
      try { aiAbortRef.current.abort('user_cancel'); } catch (_) {}
      aiAbortRef.current = null;
    }
    setAiLoading(false);
    setAiElapsedSec(0);
  };

  // Silently read browser geolocation ONLY when permission was already granted (never shows an unsolicited prompt)
  const trySilentBrowserGeolocation = async () => {
    try {
      if (typeof window === 'undefined' || !window.isSecureContext || !navigator.geolocation || !navigator.permissions?.query) {
        return null;
      }
      const perm = await navigator.permissions.query({ name: 'geolocation' });
      if (perm?.state !== 'granted') return null;
      return await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
          () => resolve(null),
          { enableHighAccuracy: false, timeout: 3000, maximumAge: 5 * 60 * 1000 }
        );
      });
    } catch {
      return null;
    }
  };

  const handleAskAi = async (overrideQuery = null, mode = 'auto', options = {}) => {
    const q = (overrideQuery !== null ? overrideQuery : searchQuery).trim();
    if (!q || !aiConfigured || !token) return;
    // Abort any prior in-flight AI request before launching a new one
    if (aiAbortRef.current) {
      try { aiAbortRef.current.abort('superseded'); } catch (_) {}
      aiAbortRef.current = null;
    }
    setRecentSearches(pushRecentSearch(q));
    lastAiRequestRef.current = { query: q, mode };
    setAiError('');
    setAiErrorMeta(null);
    setNoteSavedMsg('');
    setNotePickerOpen(false);
    setAddToTripOpenIdx(null);
    setActionBanner('');
    setLocationPromptCity('');
    setLocationPromptNote('');
    setShowChangeCityInput(false);
    setSearchFocused(false);
    setHighlightedIdx(-1);

    // Stage 1 client-side instant guardrail: reject obvious technical/self-hosting/Wi-Fi password/off-topic queries in 0ms (0 network calls, 0 tokens)
    if (mode !== 'curated_picks') {
      const localGuard = classifyTravelGuardrail(q);
      if (localGuard.decision === 'block') {
        setAiLoading(false);
        setAiResponse({
          rejected: true,
          reason: localGuard.reason || 'travel_only',
          gatekeeper: 'local_client',
          intent: 'rejected',
          answer: localGuard.message || TRAVEL_ONLY_REFUSAL_MESSAGE,
          highlights: [],
          suggestions: [],
          newsItems: [],
          query: q
        });
        return;
      }
    }

    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    const clientTimer = setTimeout(() => {
      try { ctrl.abort('client_timeout'); } catch (_) {}
    }, 45000);

    setAiLoading(true);
    setAiResponse(null);
    try {
      let resolvedClientLocation = options?.clientLocation || null;
      if (!resolvedClientLocation && mode !== 'curated_picks' && detectNearMeIntent(q).requiresCurrentLocation) {
        resolvedClientLocation = await trySilentBrowserGeolocation();
        if (ctrl.signal.aborted) return;
      }

      const payload = { query: q, mode };
      if (resolvedClientLocation) {
        payload.clientLocation = resolvedClientLocation;
      }
      const gmapsEnabled = localStorage.getItem('google_maps_enabled') !== 'false';
      const gmapsKey = gmapsEnabled ? (localStorage.getItem('google_maps_api_key') || '').trim() : '';
      if (gmapsKey) {
        payload.googleMapsApiKey = gmapsKey;
      }

      const res = await fetch('/api/ai/home-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      if (ctrl.signal.aborted) return;
      const data = await res.json();
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setAiError(data?.error || 'Could not reach AI assistant.');
        setAiErrorMeta({
          modelMode: data?.modelMode || null,
          triedModels: Array.isArray(data?.triedModels) ? data.triedModels : [],
          modelDeprecated: Boolean(data?.modelDeprecated),
          suggestedModel: data?.suggestedModel || null
        });
      } else {
        if (data?.fastGuardrailUsed) {
          trackAiTierCall('lite');
        }
        if (
          data?.gatekeeper !== 'local_rules' &&
          data?.gatekeeper !== 'fast_model' &&
          data?.gatekeeper !== 'location_required'
        ) {
          trackAiTierCall(data?.tierUsed || 'flash');
        }
        if (data?.googlePlacesApiCalled) {
          trackApiCall('Google Maps Places');
        }
        if (data?.groundingUsed === 'gemini_maps') {
          trackApiCall('Gemini Maps Grounding');
        }
        setAiResponse({ ...data, query: q });
      }
    } catch (err) {
      if (ctrl.signal.aborted) {
        if (ctrl.signal.reason === 'client_timeout') {
          setAiError('The AI request timed out after 45s. Please retry or switch Auto to "Ultra-Fast (Lite Everywhere)" in Settings → Integrations & AI.');
          setAiErrorMeta(null);
        }
        // User cancel or superseded request: dismiss cleanly without showing an error
      } else {
        setAiError(err?.message || 'Network error while contacting AI.');
        setAiErrorMeta(null);
      }
    } finally {
      clearTimeout(clientTimer);
      if (aiAbortRef.current === ctrl) {
        aiAbortRef.current = null;
        setAiLoading(false);
      }
    }
  };

  const handleUseBrowserLocation = () => {
    setLocationPromptNote('');
    if (typeof window === 'undefined' || !window.isSecureContext || !navigator.geolocation) {
      setLocationPromptNote('Browser GPS requires HTTPS or localhost — pick a saved city or type your city below.');
      return;
    }
    setLocatingBrowserGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingBrowserGps(false);
        const origQuery = aiResponse?.query || searchQuery;
        const origMode = aiResponse?.intent || 'discover_place';
        handleAskAi(origQuery, origMode, {
          clientLocation: { lat: pos.coords.latitude, lon: pos.coords.longitude }
        });
      },
      (err) => {
        setLocatingBrowserGps(false);
        setLocationPromptNote(
          err?.code === 1
            ? 'Location access was declined — pick a saved city or type your city below instead.'
            : 'Could not determine your GPS coordinates — type your city below instead.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleApplyLocationCity = (cityName) => {
    const cleanCity = String(cityName || '').trim();
    if (!cleanCity) return;
    const origQuery = aiResponse?.query || searchQuery;
    const origMode = aiResponse?.intent || 'auto';
    const rewritten = rewriteNearMeQueryWithCity(origQuery, cleanCity, origMode);
    setSearchQuery(rewritten);
    handleAskAi(rewritten, origMode === 'rejected' ? 'auto' : origMode);
  };

  // Build flat keyboard-navigable dropdown entries (supports ↑ / ↓ / Enter seamlessly!)
  const dropdownNavItems = useMemo(() => {
    const items = [];
    const q = searchQuery.trim();

    if (!q) {
      recentSearches.forEach((rec, i) => {
        items.push({
          key: `recent-${i}`,
          group: 'Recent Searches',
          icon: 'clock',
          main: rec,
          meta: 'Search again',
          onSelect: () => {
            setSearchQuery(rec);
            setSearchFocused(true);
            setHighlightedIdx(0);
          }
        });
      });
      quickCommands
        .filter((cmd) => cmd.showOnEmpty)
        .forEach((cmd) => {
          items.push({
            key: cmd.id,
            group: 'Quick Commands',
            icon: cmd.icon,
            main: cmd.label,
            meta: cmd.meta,
            onSelect: () => {
              setSearchFocused(false);
              cmd.run();
            }
          });
        });
      return items;
    }

    if (localSearchResults) {
      localSearchResults.trips.forEach((t) => {
        items.push({
          key: `trip-${t.id}`,
          group: 'Trips',
          icon: 'plane',
          main: t.name,
          meta: t.start_date ? formatAppDate(t.start_date) : `${t.length || 1}d`,
          onSelect: () => {
            setRecentSearches(pushRecentSearch(t.name));
            setSearchQuery('');
            setSearchFocused(false);
            onOpenTrip?.(t.id);
          }
        });
      });

      localSearchResults.locations.forEach((l) => {
        items.push({
          key: `loc-${l.id}`,
          group: 'Locations & Folders',
          icon: l.is_folder === 1 ? 'folder' : 'mappin',
          main: l.name,
          meta: [l.state, l.country].filter(Boolean).join(', ') || (l.is_folder === 1 ? 'Folder' : 'Location'),
          onSelect: () => {
            setRecentSearches(pushRecentSearch(l.name));
            setSearchQuery('');
            setSearchFocused(false);
            onOpenLocation?.(l.id, l.is_folder === 1);
          }
        });
      });

      localSearchResults.places.forEach((p) => {
        items.push({
          key: `place-${p.id}`,
          group: 'Places of Visit',
          icon: 'compass',
          main: p.name,
          meta: [p.category, p.parentName].filter(Boolean).join(' · '),
          onSelect: () => {
            setRecentSearches(pushRecentSearch(p.name));
            setSearchQuery('');
            setSearchFocused(false);
            if (p.location_id) onOpenLocation?.(p.location_id, false);
          }
        });
      });

      localSearchResults.reservations.forEach((r) => {
        items.push({
          key: `res-${r.id}`,
          group: 'Reservations & Bookings',
          icon: 'ticket',
          main: r.title || r.type || 'Booking',
          meta: `${r.tripName} · Reservations`,
          onSelect: () => {
            setRecentSearches(pushRecentSearch(q));
            setSearchQuery('');
            setSearchFocused(false);
            if (onOpenTripTab) onOpenTripTab(r.trip_id, 'reservations');
            else onOpenTrip?.(r.trip_id);
          }
        });
      });

      localSearchResults.notes.forEach((n) => {
        items.push({
          key: `note-${n.id}`,
          group: 'Trip Notes',
          icon: 'filetext',
          main: n.title || n.category || 'Trip Note',
          meta: `${n.tripName} · Notes`,
          onSelect: () => {
            setRecentSearches(pushRecentSearch(q));
            setSearchQuery('');
            setSearchFocused(false);
            if (onOpenTripTab) onOpenTripTab(n.trip_id, 'media');
            else onOpenTrip?.(n.trip_id);
          }
        });
      });

      localSearchResults.collections.forEach((c) => {
        items.push({
          key: `col-${c.id}`,
          group: 'Collections',
          icon: 'globe',
          main: c.name,
          meta: 'Collection',
          onSelect: () => {
            setRecentSearches(pushRecentSearch(c.name));
            setSearchQuery('');
            setSearchFocused(false);
            onOpenCollection?.(c);
          }
        });
      });

      localSearchResults.countries.forEach((c) => {
        items.push({
          key: `country-${c.iso2}`,
          group: 'World Atlas Countries',
          icon: 'flag',
          flag: iso2ToFlagEmoji(c.iso2),
          main: c.name,
          meta: `${c.continent} · Open in Atlas`,
          onSelect: () => {
            setRecentSearches(pushRecentSearch(c.name));
            setSearchQuery('');
            setSearchFocused(false);
            if (onOpenAtlasCountry) onOpenAtlasCountry(c.iso2);
            else onNavigateTab?.('atlas');
          }
        });
      });

      localSearchResults.taggedMatches.forEach((tm) => {
        items.push({
          key: `tag-${tm.entityType}-${tm.id}`,
          group: 'Tagged Items',
          icon: 'tag',
          main: tm.name,
          meta: `#${tm.tagName}`,
          onSelect: () => {
            setSearchQuery('');
            setSearchFocused(false);
            if (tm.locationId) onOpenLocation?.(tm.locationId, tm.isFolder);
          }
        });
      });

      localSearchResults.commands.forEach((cmd) => {
        items.push({
          key: `qcmd-${cmd.id}`,
          group: 'Commands',
          icon: cmd.icon,
          main: cmd.label,
          meta: cmd.meta,
          onSelect: () => {
            setSearchQuery('');
            setSearchFocused(false);
            cmd.run();
          }
        });
      });
    }

    // Add Smart Travel AI Action Row at the bottom when AI is configured
    if (aiConfigured) {
      const intentMeta = guessClientIntentLabel(q);
      items.push({
        key: 'ai-ask-row',
        group: localSearchResults?.total > 0 ? 'Travel AI' : 'Travel AI Concierge',
        icon: 'sparkles',
        isAiRow: true,
        main: intentMeta.label,
        meta: 'Enter ↵',
        onSelect: () => handleAskAi(q, intentMeta.mode)
      });
    }

    return items;
  }, [
    searchQuery,
    recentSearches,
    quickCommands,
    localSearchResults,
    aiConfigured,
    onOpenTrip,
    onOpenTripTab,
    onOpenLocation,
    onOpenCollection,
    onOpenAtlasCountry,
    onNavigateTab
  ]);

  // Reset highlight index when list shrinks
  useEffect(() => {
    setHighlightedIdx((prev) => {
      if (dropdownNavItems.length === 0) return -1;
      if (prev >= dropdownNavItems.length) return 0;
      return prev;
    });
  }, [dropdownNavItems.length]);

  // Auto-scroll active keyboard item into view
  useEffect(() => {
    if (highlightedIdx < 0) return;
    const el = document.getElementById(`tb-search-opt-${highlightedIdx}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIdx]);

  // STRICT SINGLE-CARD RULE: never show local dropdown while AI is loading, showing a response, or showing an error
  const showSearchDropdown = Boolean(searchFocused && !aiLoading && !aiResponse && !aiError && (dropdownNavItems.length > 0 || searchQuery.trim()));

  // Grouped view of dropdownNavItems while preserving exact flat index for ↑ / ↓ navigation
  const groupedDropdown = useMemo(() => {
    const groups = [];
    let current = null;
    dropdownNavItems.forEach((item, flatIndex) => {
      if (!current || current.title !== item.group) {
        current = { title: item.group, items: [] };
        groups.push(current);
      }
      current.items.push({ ...item, flatIndex });
    });
    return groups;
  }, [dropdownNavItems]);

  const handleSearchKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (!showSearchDropdown) {
        if (!aiLoading && !aiResponse && !aiError) {
          setSearchFocused(true);
          if (dropdownNavItems.length > 0) setHighlightedIdx(0);
        }
        return;
      }
      e.preventDefault();
      if (dropdownNavItems.length === 0) return;
      setHighlightedIdx((prev) => (prev + 1) % dropdownNavItems.length);
    } else if (e.key === 'ArrowUp') {
      if (!showSearchDropdown || dropdownNavItems.length === 0) return;
      e.preventDefault();
      setHighlightedIdx((prev) => (prev <= 0 ? dropdownNavItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (showSearchDropdown && highlightedIdx >= 0 && dropdownNavItems[highlightedIdx]) {
        e.preventDefault();
        dropdownNavItems[highlightedIdx].onSelect();
      } else if (searchQuery.trim() && aiConfigured && (!localSearchResults || localSearchResults.total === 0)) {
        e.preventDefault();
        const intentMeta = guessClientIntentLabel(searchQuery);
        handleAskAi(searchQuery, intentMeta.mode);
      }
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
      setHighlightedIdx(-1);
    }
  };

  // Action Handlers for AI Cards
  const handleSavePlace = async (sug, keyId) => {
    if (savingPlaceMap[keyId] || savedPlaceMap[keyId]) return;
    setSavingPlaceMap((p) => ({ ...p, [keyId]: true }));
    try {
      const res = await saveSuggestedPlaceToLibrary({ suggestion: sug, token });
      setSavedPlaceMap((p) => ({
        ...p,
        [keyId]: { locationId: res.location.id, placeId: res.place.id, alreadyExisted: res.alreadyExisted }
      }));
    } catch (err) {
      setActionBanner(err.message || 'Could not save place.');
    } finally {
      setSavingPlaceMap((p) => ({ ...p, [keyId]: false }));
    }
  };

  const resolveSuggestionExistingPlaceId = (sug, keyId) => {
    const saved = savedPlaceMap[keyId];
    if (saved?.placeId) return String(saved.placeId);
    const sugName = String(sug?.name || '').trim().toLowerCase();
    if (!sugName) return null;
    const match = (dexiePlaces || []).find(
      (p) => Number(p?.is_archived) !== 1 && String(p?.name || '').trim().toLowerCase() === sugName
    );
    return match?.id ? String(match.id) : null;
  };

  const getTripsContainingPlace = (placeId) => {
    const tripIds = new Set();
    if (!placeId) return tripIds;
    const pid = String(placeId);
    for (const it of dexieItineraries || []) {
      if (it && String(it.place_id) === pid) {
        tripIds.add(String(it.trip_id));
      }
    }
    return tripIds;
  };

  const handleOpenAddToTrip = (idx, sug, keyId) => {
    if (addToTripOpenIdx === idx) {
      setAddToTripOpenIdx(null);
      return;
    }
    const existingPid = resolveSuggestionExistingPlaceId(sug, keyId);
    const alreadyTrips = getTripsContainingPlace(existingPid);
    const defaultTrip = assignableTrips.find((t) => !alreadyTrips.has(String(t.id))) || assignableTrips[0] || null;
    setAddToTripOpenIdx(idx);
    setAddToTripTargetId(defaultTrip?.id || '');
    const dayOpts = buildTripDayOptions(defaultTrip);
    setAddToTripDayKey(dayOpts[0]?.key || 'Day 1');
  };

  const handleConfirmAddToTrip = async (sug, idx, keyId) => {
    if (!addToTripTargetId || !addToTripDayKey) return;
    setSavingPlaceMap((p) => ({ ...p, [keyId]: true }));
    try {
      const res = await addSuggestedPlaceToTrip({
        suggestion: sug,
        tripId: addToTripTargetId,
        dateKey: addToTripDayKey,
        token
      });
      setSavedPlaceMap((p) => ({ ...p, [keyId]: { locationId: res.location.id, placeId: res.place.id } }));
      const tName = assignableTrips.find((t) => String(t.id) === String(addToTripTargetId))?.name || 'Trip';
      setAddToTripFeedback((p) => ({
        ...p,
        [keyId]: res.alreadyInTrip ? `Already in ${tName}` : `Added to ${tName}`
      }));
      setAddToTripOpenIdx(null);
    } catch (err) {
      setActionBanner(err.message || 'Could not add place to trip.');
    } finally {
      setSavingPlaceMap((p) => ({ ...p, [keyId]: false }));
    }
  };

  const handleCreateDraftTrip = async () => {
    if (!aiResponse?.tripDraft || creatingDraftTrip) return;
    setCreatingDraftTrip(true);
    setDraftProgressMsg('Setting up destinations and stops...');
    try {
      const result = await createDraftTripFromAiPlan({
        tripDraft: aiResponse.tripDraft,
        tripName: draftTripName,
        startDate: draftStartDate,
        lengthDays: draftLengthDays,
        checkedStopKeys: draftCheckedStops,
        token,
        onProgress: (msg) => setDraftProgressMsg(msg)
      });
      setDraftProgressMsg(`Created "${result.tripName}" (${result.createdStopsCount} stops)! Opening...`);
      setSummaryRefreshTick((t) => t + 1);
      setTimeout(() => {
        setAiResponse(null);
        setSearchQuery('');
        setCreatingDraftTrip(false);
        onOpenTrip?.(result.tripId);
      }, 450);
    } catch (err) {
      setDraftProgressMsg('');
      setActionBanner(err.message || 'Failed to create draft trip.');
      setCreatingDraftTrip(false);
    }
  };

  const handleSaveNoteToTrip = async () => {
    const targetTripId = noteTargetTripId || assignableTrips[0]?.id;
    if (!targetTripId || !aiResponse) return;
    const lines = [aiResponse.answer];
    if (Array.isArray(aiResponse.highlights) && aiResponse.highlights.length > 0) {
      lines.push('', ...aiResponse.highlights.map((h) => `- ${h}`));
    }
    if (Array.isArray(aiResponse.newsItems) && aiResponse.newsItems.length > 0) {
      lines.push('', '### Latest Headlines');
      aiResponse.newsItems.forEach((n) => {
        lines.push(`- [${n.title}](${n.link}) (${n.source}${n.formattedDate ? `, ${n.formattedDate}` : ''})`);
      });
    }
    try {
      await saveAnswerToTripNote({
        tripId: targetTripId,
        title: aiResponse.intent === 'destination_news'
          ? `News Brief: ${aiResponse.placeQuery || aiResponse.query}`
          : aiResponse.query || 'TravelBuff AI Note',
        content: lines.join('\n'),
        category: aiResponse.intent === 'destination_news' ? 'Travel Advisory' : 'AI Concierge'
      });
      const tName = assignableTrips.find((t) => String(t.id) === String(targetTripId))?.name || 'Trip';
      setNoteSavedMsg(`Saved to "${tName}" notes`);
      setNotePickerOpen(false);
    } catch (err) {
      setActionBanner(err.message || 'Could not save note.');
    }
  };

  const handleMarkCompletedAction = async (tripId) => {
    if (!tripId || completingTripId) return;
    setCompletingTripId(tripId);
    try {
      await markTripCompletedFromInbox(tripId);
      setSummaryRefreshTick((t) => t + 1);
    } finally {
      setCompletingTripId(null);
    }
  };

  const handleLoadAiCuratedPicks = async () => {
    if (!aiConfigured || !token || aiCuratedLoading) return;
    setAiCuratedLoading(true);
    try {
      const res = await fetch('/api/ai/home-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: '', mode: 'curated_picks' })
      });
      const data = await res.json();
      if (res.ok) {
        trackAiTierCall(data?.tierUsed || 'flash');
        if (Array.isArray(data?.suggestions) && data.suggestions.length > 0) {
          setAiCuratedPicks({ answer: data.answer, items: data.suggestions });
        }
      }
    } catch (_) {} finally {
      setAiCuratedLoading(false);
    }
  };

  const renderDropdownIcon = (item) => {
    if (item.icon === 'flag') return <span className="tb-search-row-flag" aria-hidden="true">{item.flag}</span>;
    if (item.icon === 'plane') return <Plane size={15} className="tb-search-row-icon" />;
    if (item.icon === 'folder') return <FolderOpen size={15} className="tb-search-row-icon" />;
    if (item.icon === 'mappin') return <MapPin size={15} className="tb-search-row-icon" />;
    if (item.icon === 'compass') return <Compass size={15} className="tb-search-row-icon" />;
    if (item.icon === 'ticket') return <Ticket size={15} className="tb-search-row-icon" />;
    if (item.icon === 'filetext') return <FileText size={15} className="tb-search-row-icon" />;
    if (item.icon === 'globe') return <Globe size={15} className="tb-search-row-icon" />;
    if (item.icon === 'tag') return <Tag size={15} className="tb-search-row-icon" />;
    if (item.icon === 'clock') return <Clock size={15} className="tb-search-row-icon" />;
    if (item.icon === 'wand') return <Wand2 size={15} className="tb-search-row-icon" />;
    if (item.icon === 'layers') return <Layers size={15} className="tb-search-row-icon" />;
    if (item.icon === 'bell') return <Bell size={15} className="tb-search-row-icon" />;
    if (item.icon === 'user') return <User size={15} className="tb-search-row-icon" />;
    if (item.icon === 'feedback') return <MessageSquarePlus size={15} className="tb-search-row-icon" />;
    if (item.icon === 'book') return <BookOpen size={15} className="tb-search-row-icon" />;
    if (item.icon === 'settings') return <Settings size={15} className="tb-search-row-icon" />;
    if (item.icon === 'sparkles') return <Sparkles size={15} className="tb-search-row-icon is-accent" />;
    return <Search size={15} className="tb-search-row-icon" />;
  };

  // Hero whisper copy
  const heroWhisperParts = [];
  if (spotlight) {
    if (spotlight.status === 'active') {
      heroWhisperParts.push(
        spotlight.currentDayNum
          ? `Active Trip: Day ${spotlight.currentDayNum} of ${spotlight.name}`
          : `Active Trip: ${spotlight.name}`
      );
    } else if (spotlight.status === 'upcoming' && spotlight.daysUntil !== null) {
      heroWhisperParts.push(
        `${spotlight.name} starts in ${spotlight.daysUntil} ${spotlight.daysUntil === 1 ? 'day' : 'days'} · ${spotlight.readinessPct}% ready`
      );
    } else if (spotlight.status === 'draft') {
      heroWhisperParts.push(`Draft trip in progress: ${spotlight.name}`);
    }
  } else if (summary?.miniAtlas) {
    heroWhisperParts.push(`${summary.miniAtlas.visitedUnCount} of ${summary.miniAtlas.totalUnCount} countries explored`);
  }

  const ambientTempVal = summary?.ambientWeather?.currentTempC ?? summary?.ambientWeather?.tempMaxC;
  const ambientWxText =
    weatherEnabled && summary?.ambientWeather && summary?.ambientLocation && ambientTempVal != null
      ? `📍 ${summary.ambientLocation.label} · ${formatSingleTemp(ambientTempVal, tempUnit)} ${summary.ambientWeather.icon}`
      : null;

  // Offline Fallback View
  if (offlineFallback) {
    return (
      <div className="tb-home-page">
        <section className="tb-home-hero">
          <h1 className="tb-home-greeting">
            {getTimeGreeting()}, {greetingName}
          </h1>
          <p className="tb-home-whisper">
            <CloudOff size={15} aria-hidden="true" />
            <span>Working offline · Your active journey and cached details are ready in Trip Mode.</span>
          </p>
        </section>

        <div className="tb-home-offline-grid">
          {offlineSpotlight ? (
            <article className="tb-bento-card tb-spotlight-card">
              <div className="tb-bento-eyebrow">
                <Plane size={14} aria-hidden="true" />
                <span>{offlineSpotlight.status === 'active' ? 'Active Trip (Offline Ready)' : 'Cached Upcoming Trip'}</span>
              </div>
              <h2 className="tb-spotlight-title">{offlineSpotlight.name}</h2>
              <p className="tb-spotlight-meta">
                {offlineSpotlight.start_date ? formatAppDate(offlineSpotlight.start_date) : 'Dates flexible'} · {offlineSpotlight.length}{' '}
                {offlineSpotlight.length === 1 ? 'day' : 'days'}
                {weatherEnabled && offlineSpotlight.cachedWeather && (
                  <span className="tb-weather-inline-chip">
                    {offlineSpotlight.cachedWeather.icon} {formatTempRange(offlineSpotlight.cachedWeather, tempUnit)}
                  </span>
                )}
              </p>
              <div className="tb-spotlight-actions">
                <button type="button" className="btn btn-primary" onClick={onOpenTripMode}>
                  <Compass size={16} aria-hidden="true" /> Open Trip Mode
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onOpenTrip && onOpenTrip(offlineSpotlight.id)}
                >
                  View Cached Itinerary
                </button>
              </div>
            </article>
          ) : (
            <article className="tb-bento-card tb-offline-card">
              <CloudOff size={32} style={{ color: 'var(--accent-primary)', marginBottom: '10px' }} aria-hidden="true" />
              <h2>Server Not Connected</h2>
              <p style={{ color: 'var(--text-secondary)', maxWidth: '460px', margin: '6px auto 16px' }}>
                Home insights and Atlas sync require a connection to your TravelBuff server. Switch to Trip Mode anytime to access your cached trips offline.
              </p>
              <button type="button" className="btn btn-primary" style={{ width: 'auto' }} onClick={onOpenTripMode}>
                <Compass size={16} aria-hidden="true" /> Open Trip Mode
              </button>
            </article>
          )}
        </div>
      </div>
    );
  }

  const countryStatuses = summary?.miniAtlas?.countryStatuses || {};
  const throwback = summary?.throwback || null;
  const activePhotoForSpotlight = spotlightPhotos[0] || normalizePhotoUrl(spotlight?.coverPhoto);
  const selectedTripForAdd = assignableTrips.find((t) => String(t.id) === String(addToTripTargetId)) || assignableTrips[0] || null;
  const addDayOptions = buildTripDayOptions(selectedTripForAdd);
  const checkedStopsTotal = Object.values(draftCheckedStops).filter(Boolean).length;

  return (
    <div className="tb-home-page">
      {/* Full-Width Centered Hero Greeting */}
      <section className="tb-home-hero" aria-label="Welcome">
        <h1 className="tb-home-greeting">
          {getTimeGreeting()}, {greetingName}
        </h1>
        <p className="tb-home-whisper">
          {heroWhisperParts.length > 0 && <span>{heroWhisperParts.join(' · ')}</span>}
          {heroWhisperParts.length > 0 && ambientWxText && <span className="tb-whisper-dot" aria-hidden="true">·</span>}
          {ambientWxText && <span className="tb-whisper-weather">{ambientWxText}</span>}
        </p>

        {/* Google / ChatGPT-Style Centerpiece Search Bar (Single Unified Surface Below!) */}
        <div className="tb-home-search-wrap" ref={searchWrapRef}>
          <form
            className={`tb-home-search-bar ${searchFocused ? 'is-focused' : ''}`}
            onSubmit={(e) => {
              e.preventDefault();
              if (showSearchDropdown && highlightedIdx >= 0 && dropdownNavItems[highlightedIdx]) {
                dropdownNavItems[highlightedIdx].onSelect();
              } else if (aiConfigured && searchQuery.trim()) {
                const intentMeta = guessClientIntentLabel(searchQuery);
                handleAskAi(searchQuery, intentMeta.mode);
              }
            }}
          >
            <Search size={19} className="tb-home-search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              role="combobox"
              aria-expanded={showSearchDropdown}
              aria-controls="tb-home-search-listbox"
              aria-activedescendant={highlightedIdx >= 0 ? `tb-search-opt-${highlightedIdx}` : undefined}
              aria-autocomplete="list"
              className="tb-home-search-input"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onKeyDown={handleSearchKeyDown}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
                setHighlightedIdx(-1);
                if (aiResponse) setAiResponse(null);
                if (aiError) setAiError('');
                if (actionBanner) setActionBanner('');
              }}
              placeholder={
                aiConfigured
                  ? 'Search trips, places, bookings — or plan a trip / check destination news...'
                  : 'Search trips, locations, places, bookings, notes, and countries...'
              }
              aria-label="Search TravelBuff"
            />
            {searchQuery && (
              <button
                type="button"
                className="tb-home-search-clear"
                onClick={() => {
                  handleCancelAi();
                  setSearchQuery('');
                  setAiResponse(null);
                  setAiError('');
                  setAiErrorMeta(null);
                  setActionBanner('');
                  setHighlightedIdx(-1);
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
            {aiConfigured && searchQuery.trim() ? (
              <button
                type="button"
                className="tb-home-search-ai-btn"
                disabled={aiLoading}
                onClick={() => {
                  const intentMeta = guessClientIntentLabel(searchQuery);
                  handleAskAi(searchQuery, intentMeta.mode);
                }}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>{aiLoading ? 'Thinking...' : 'Ask AI'}</span>
              </button>
            ) : (
              <kbd className="tb-home-search-kbd" aria-hidden="true">⌘K</kbd>
            )}
          </form>

          {/* AI Prompt Chips — Rendered ONLY when AI is configured & idle; guards against trips without a location! */}
          {aiConfigured && !searchQuery && !aiResponse && !aiLoading && (
            <div className="tb-home-ai-chips">
              <button
                type="button"
                className="tb-ai-chip"
                onClick={() => {
                  setSearchQuery('Plan a 4-day trip to ');
                  setSearchFocused(true);
                  searchInputRef.current?.focus();
                }}
              >
                <Plane size={13} aria-hidden="true" />
                <span>Plan a 4-day trip</span>
              </button>

              {spotlight && spotlightHasLocation ? (
                <button
                  type="button"
                  className="tb-ai-chip"
                  onClick={() => {
                    const dest = spotlight.destinationNames.join(', ');
                    const q = `Best local food spots and hidden gems in ${dest}`;
                    setSearchQuery(q);
                    handleAskAi(q, 'discover_place');
                  }}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>Hidden gems in {spotlight.destinationNames[0]}</span>
                </button>
              ) : spotlight && !spotlightHasLocation ? (
                <button
                  type="button"
                  className="tb-ai-chip"
                  onClick={() => (onOpenTripTab ? onOpenTripTab(spotlight.id, 'itinerary') : onOpenTrip?.(spotlight.id))}
                >
                  <MapPin size={13} aria-hidden="true" />
                  <span>Assign destination to {spotlight.name}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="tb-ai-chip"
                  onClick={() => {
                    const q = 'Suggest a 4-day culture and food getaway based on my library';
                    setSearchQuery(q);
                    handleAskAi(q, 'trip_plan');
                  }}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>Suggest my next trip</span>
                </button>
              )}

              <button
                type="button"
                className="tb-ai-chip"
                onClick={() => {
                  if (spotlightHasLocation) {
                    const dest = spotlight.destinationNames[0];
                    const q = `Latest travel news and advisories for ${dest}`;
                    setSearchQuery(q);
                    handleAskAi(q, 'destination_news');
                  } else {
                    setSearchQuery('Latest travel news for ');
                    setSearchFocused(true);
                    searchInputRef.current?.focus();
                  }
                }}
              >
                <Newspaper size={13} aria-hidden="true" />
                <span>{spotlightHasLocation ? `${spotlight.destinationNames[0]} travel news` : 'Place travel news'}</span>
              </button>

              {spotlight && spotlightHasLocation ? (
                <button
                  type="button"
                  className="tb-ai-chip"
                  onClick={() => {
                    const dest = spotlight.destinationNames.join(', ');
                    const q = `What should I pack for ${dest}?`;
                    setSearchQuery(q);
                    handleAskAi(q, 'travel_qa');
                  }}
                >
                  <Sun size={13} aria-hidden="true" />
                  <span>Packing tips</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="tb-ai-chip"
                  onClick={() => onOpenImport && onOpenImport('url')}
                >
                  <Compass size={13} aria-hidden="true" />
                  <span>Import from URL</span>
                </button>
              )}
            </div>
          )}

          {/* SINGLE UNIFIED SURFACE 1: Instant Local Search / Quick Commands Dropdown (Strictly hidden during AI state!) */}
          {showSearchDropdown && (
            <div
              id="tb-home-search-listbox"
              className="tb-home-search-results"
              role="listbox"
              aria-label="Search results and commands"
            >
              {groupedDropdown.length > 0 ? (
                <>
                  {groupedDropdown.map((grp) => (
                    <div key={grp.title} className="tb-search-group">
                      <div className="tb-search-group-title">{grp.title}</div>
                      {grp.items.map((item) => {
                        const isActive = item.flatIndex === highlightedIdx;
                        return (
                          <button
                            key={item.key}
                            id={`tb-search-opt-${item.flatIndex}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            className={`tb-search-row ${isActive ? 'is-highlighted' : ''} ${item.isAiRow ? 'is-ai-action' : ''}`}
                            onMouseEnter={() => setHighlightedIdx(item.flatIndex)}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => item.onSelect()}
                          >
                            {renderDropdownIcon(item)}
                            <span className="tb-search-row-main">{item.main}</span>
                            <span className="tb-search-row-meta">{item.meta}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  {searchQuery.trim() && localSearchResults && localSearchResults.total === 0 && !aiConfigured && (
                    <div className="tb-search-empty">
                      <span>No matches for &ldquo;{searchQuery}&rdquo; in your library.</span>
                      <button
                        type="button"
                        className="tb-search-inline-link"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onNavigateTab && onNavigateTab('settings')}
                      >
                        <Settings size={13} /> Configure an AI provider in Settings to plan trips &amp; discover places
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="tb-search-empty">
                  <span>No matches for &ldquo;{searchQuery}&rdquo; in your library.</span>
                  <button
                    type="button"
                    className="tb-search-inline-link"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onNavigateTab && onNavigateTab('settings')}
                  >
                    <Settings size={13} /> Configure an AI provider in Settings to discover new places
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SINGLE UNIFIED SURFACE 2: Actionable Travel-Guarded AI Concierge Card */}
          {(aiLoading || aiResponse || aiError) && (
            <div className={`tb-home-ai-card ${aiResponse?.rejected ? 'is-rejected' : ''}`}>
              <div className="tb-home-ai-card-header">
                <span className="tb-home-ai-card-title">
                  {aiResponse?.intent === 'destination_news' ? (
                    <Newspaper size={14} aria-hidden="true" />
                  ) : aiResponse?.intent === 'trip_plan' ? (
                    <Plane size={14} aria-hidden="true" />
                  ) : (
                    <Sparkles size={14} aria-hidden="true" />
                  )}
                  {aiResponse?.rejected
                    ? 'Travel-Only Assistant'
                    : aiResponse?.intent === 'destination_news'
                    ? 'Destination News & Travel Brief'
                    : aiResponse?.intent === 'trip_plan' && aiResponse?.tripDraft
                    ? 'AI Trip Plan Builder'
                    : 'TravelBuff AI Concierge'}
                </span>
                <button
                  type="button"
                  className="tb-icon-ghost-btn"
                  onClick={() => {
                    handleCancelAi();
                    setAiResponse(null);
                    setAiError('');
                    setAiErrorMeta(null);
                    setActionBanner('');
                  }}
                  aria-label="Close AI response"
                >
                  <X size={15} />
                </button>
              </div>

              {actionBanner && <div className="tb-home-ai-inline-alert">{actionBanner}</div>}

              {aiLoading ? (
                <div className="tb-home-ai-loading" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
                    <Sparkles size={15} className="sync-spinner" aria-hidden="true" />
                    <span>
                      {aiElapsedSec >= 8
                        ? `Still working — waiting for AI response... (${aiElapsedSec}s)`
                        : guessClientIntentLabel(searchQuery).mode === 'destination_news'
                        ? `Fetching latest destination news & travel impact...${aiElapsedSec >= 3 ? ` (${aiElapsedSec}s)` : ''}`
                        : guessClientIntentLabel(searchQuery).mode === 'trip_plan'
                        ? `Drafting your day-by-day itinerary...${aiElapsedSec >= 3 ? ` (${aiElapsedSec}s)` : ''}`
                        : `Gathering tailored travel insights...${aiElapsedSec >= 3 ? ` (${aiElapsedSec}s)` : ''}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    id="tb-home-ai-cancel-btn"
                    className="tb-ai-chip"
                    onClick={handleCancelAi}
                    aria-label="Cancel AI request"
                    style={{ flexShrink: 0 }}
                  >
                    <X size={12} aria-hidden="true" /> Cancel
                  </button>
                </div>
              ) : aiError ? (
                <div className="tb-home-ai-error-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <p className="tb-home-ai-text" style={{ color: 'var(--error)', margin: 0 }}>{aiError}</p>
                  <div className="tb-home-ai-recovery-chips">
                    {lastAiRequestRef.current?.query && (
                      <button
                        type="button"
                        id="tb-home-ai-retry-btn"
                        className="tb-ai-chip"
                        onClick={() => handleAskAi(lastAiRequestRef.current.query, lastAiRequestRef.current.mode)}
                      >
                        <RefreshCw size={12} aria-hidden="true" /> Retry
                      </button>
                    )}
                    {onNavigateTab && (
                      <button
                        type="button"
                        id="tb-home-ai-settings-btn"
                        className="tb-ai-chip"
                        onClick={() => onNavigateTab('settings')}
                      >
                        <Settings size={12} aria-hidden="true" /> Open AI Settings
                      </button>
                    )}
                  </div>
                </div>
              ) : aiResponse?.rejected ? (
                <div className="tb-home-ai-rejected-body">
                  <p className="tb-home-ai-text">{aiResponse.answer}</p>
                  <div className="tb-home-ai-recovery-chips">
                    <button
                      type="button"
                      className="tb-ai-chip"
                      onClick={() => {
                        const q = 'Plan a 3-day cultural trip to Kyoto';
                        setSearchQuery(q);
                        handleAskAi(q, 'trip_plan');
                      }}
                    >
                      <Plane size={12} /> Try: Plan a 3-day trip to Kyoto
                    </button>
                    <button
                      type="button"
                      className="tb-ai-chip"
                      onClick={() => {
                        const q = 'Latest travel news for Japan';
                        setSearchQuery(q);
                        handleAskAi(q, 'destination_news');
                      }}
                    >
                      <Newspaper size={12} /> Try: Latest travel news for Japan
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Transparent Location Grounding Pill (when answered from Browser GPS or fresh OwnTracks) */}
                  {aiResponse?.resolvedLocation?.label && (
                    <div
                      id="tb-home-resolved-location-pill"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                        padding: '6px 10px',
                        marginBottom: '10px',
                        borderRadius: '8px',
                        background: 'rgba(16, 185, 129, 0.1)',
                        border: '1px solid rgba(16, 185, 129, 0.28)',
                        fontSize: '0.76rem',
                        color: 'var(--text-secondary)'
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <MapPin size={13} style={{ color: 'var(--success, #10b981)', flexShrink: 0 }} aria-hidden="true" />
                        <span>
                          Using your location: <strong style={{ color: 'var(--text-primary)' }}>{aiResponse.resolvedLocation.label}</strong>
                          {' · '}
                          {aiResponse.resolvedLocation.source === 'owntracks' ? 'OwnTracks GPS' : 'Browser GPS'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowChangeCityInput((v) => !v)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          color: 'var(--accent-primary-hover)',
                          fontWeight: 600,
                          cursor: 'pointer',
                          fontSize: '0.74rem',
                          textDecoration: 'underline'
                        }}
                      >
                        {showChangeCityInput ? 'Hide' : 'Change city'}
                      </button>
                    </div>
                  )}

                  {showChangeCityInput && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleApplyLocationCity(locationPromptCity);
                      }}
                      style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}
                    >
                      <input
                        id="tb-home-change-city-input"
                        type="text"
                        className="form-control"
                        value={locationPromptCity}
                        onChange={(e) => setLocationPromptCity(e.target.value)}
                        placeholder="Enter another city or neighborhood..."
                        style={{ fontSize: '0.82rem', padding: '6px 10px', height: '34px' }}
                      />
                      <button type="submit" className="btn btn-primary" style={{ width: 'auto', padding: '0 14px', height: '34px', fontSize: '0.8rem' }}>
                        Search
                      </button>
                    </form>
                  )}

                  <p className="tb-home-ai-text">{aiResponse?.answer}</p>

                  {/* Interactive Location Prompt Card (zero-hallucination flow for "near me" or missing destination) */}
                  {aiResponse?.needsLocation && (
                    <div
                      id="tb-home-location-prompt"
                      style={{
                        marginTop: '12px',
                        padding: '12px',
                        borderRadius: '10px',
                        background: 'var(--bg-app)',
                        border: '1px solid var(--border-glass)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        {aiResponse.needsLocationReason === 'near_me' && (
                          <button
                            type="button"
                            id="tb-home-use-gps-btn"
                            className="btn btn-primary"
                            disabled={locatingBrowserGps}
                            onClick={handleUseBrowserLocation}
                            style={{ width: 'auto', padding: '7px 13px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                          >
                            <LocateFixed size={14} className={locatingBrowserGps ? 'sync-spinner' : ''} aria-hidden="true" />
                            <span>{locatingBrowserGps ? 'Locating...' : 'Use My Current Location'}</span>
                          </button>
                        )}
                        {Array.isArray(aiResponse.locationOptions) && aiResponse.locationOptions.map((opt) => (
                          <button
                            key={`${opt.source}-${opt.city}`}
                            type="button"
                            className="tb-ai-chip"
                            onClick={() => handleApplyLocationCity(opt.city)}
                          >
                            <MapPin size={12} aria-hidden="true" /> Near {opt.label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleApplyLocationCity(locationPromptCity);
                        }}
                        style={{ display: 'flex', gap: '8px', alignItems: 'center' }}
                      >
                        <input
                          id="tb-home-location-city-input"
                          type="text"
                          className="form-control"
                          value={locationPromptCity}
                          onChange={(e) => setLocationPromptCity(e.target.value)}
                          placeholder="Or type a city or neighborhood (e.g. Chennai, Kyoto)..."
                          style={{ fontSize: '0.83rem', padding: '7px 11px', height: '36px' }}
                        />
                        <button
                          type="submit"
                          id="tb-home-location-city-submit"
                          className="btn btn-secondary"
                          disabled={!locationPromptCity.trim()}
                          style={{ width: 'auto', padding: '0 14px', height: '36px', fontSize: '0.82rem', flexShrink: 0 }}
                        >
                          Search
                        </button>
                      </form>

                      {locationPromptNote && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--warning, #f59e0b)' }}>
                          {locationPromptNote}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Structured Bullet Highlights (Q&A / News / Discovery) */}
                  {Array.isArray(aiResponse?.highlights) && aiResponse.highlights.length > 0 && (
                    <ul className="tb-home-ai-highlights">
                      {aiResponse.highlights.map((hl, idx) => (
                        <li key={idx}>{hl}</li>
                      ))}
                    </ul>
                  )}

                  {/* HYBRID DESTINATION NEWS HEADLINES (Google News RSS) */}
                  {aiResponse?.intent === 'destination_news' && (
                    <div className="tb-home-news-block">
                      <div className="tb-home-news-head">
                        <span>Latest Headlines · Google News</span>
                        {!aiResponse.liveNewsAvailable && (
                          <span className="tb-soft-pill">Live feed unavailable — general destination context</span>
                        )}
                      </div>
                      {Array.isArray(aiResponse.newsItems) && aiResponse.newsItems.length > 0 && (
                        <div className="tb-home-news-list">
                          {aiResponse.newsItems.map((item, idx) => (
                            <a
                              key={`${item.link}-${idx}`}
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tb-home-news-item"
                            >
                              <div className="tb-home-news-item-main">
                                <strong>{item.title}</strong>
                                <span>
                                  {item.source}
                                  {item.formattedDate ? ` · ${item.formattedDate}` : ''}
                                </span>
                              </div>
                              <ExternalLink size={13} className="tb-home-news-ext" aria-hidden="true" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* COMPLETE INLINE MINI-TRIP BUILDER (when intent === 'trip_plan' & tripDraft present) */}
                  {aiResponse?.tripDraft && (
                    <div className="tb-home-trip-builder">
                      <div className="tb-home-trip-builder-fields">
                        <label className="tb-builder-field">
                          <span>Trip Name</span>
                          <input
                            type="text"
                            className="form-control"
                            value={draftTripName}
                            onChange={(e) => setDraftTripName(e.target.value)}
                            disabled={creatingDraftTrip}
                          />
                        </label>
                        <label className="tb-builder-field tb-builder-field--date">
                          <span>Start Date (Optional)</span>
                          <input
                            type="date"
                            className="form-control"
                            value={draftStartDate}
                            onChange={(e) => setDraftStartDate(e.target.value)}
                            disabled={creatingDraftTrip}
                          />
                        </label>
                        <label className="tb-builder-field tb-builder-field--days">
                          <span>Days</span>
                          <input
                            type="number"
                            min={1}
                            max={21}
                            className="form-control"
                            value={draftLengthDays}
                            onChange={(e) => setDraftLengthDays(Math.min(21, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                            disabled={creatingDraftTrip}
                          />
                        </label>
                      </div>

                      <div className="tb-home-trip-days">
                        {(aiResponse.tripDraft.days || []).slice(0, draftLengthDays).map((dayObj, dIdx) => (
                          <div key={dIdx} className="tb-home-trip-day">
                            <div className="tb-home-trip-day-head">
                              <span className="tb-home-trip-day-num">Day {dayObj.day || dIdx + 1}</span>
                              {dayObj.locationName && <strong>{dayObj.locationName}</strong>}
                              {dayObj.title && <span className="tb-home-trip-day-title">· {dayObj.title}</span>}
                            </div>
                            <div className="tb-home-trip-stops">
                              {(dayObj.stops || []).map((st, sIdx) => {
                                const stopKey = `d${dIdx}_s${sIdx}`;
                                const isChecked = draftCheckedStops[stopKey] !== false;
                                return (
                                  <label key={stopKey} className={`tb-home-trip-stop ${!isChecked ? 'is-unchecked' : ''}`}>
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      disabled={creatingDraftTrip}
                                      onChange={(e) =>
                                        setDraftCheckedStops((prev) => ({ ...prev, [stopKey]: e.target.checked }))
                                      }
                                    />
                                    <span className="tb-home-trip-stop-name">{st.name}</span>
                                    {st.category && <span className="tb-soft-pill">{st.category}</span>}
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>

                      {draftProgressMsg && <div className="tb-home-builder-progress">{draftProgressMsg}</div>}

                      <div className="tb-home-trip-builder-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ width: 'auto' }}
                          disabled={creatingDraftTrip || !draftTripName.trim() || checkedStopsTotal === 0}
                          onClick={handleCreateDraftTrip}
                        >
                          <Plane size={15} aria-hidden="true" />
                          <span>
                            {creatingDraftTrip
                              ? 'Building Trip...'
                              : `Create Trip & Open (${checkedStopsTotal} stops)`}
                          </span>
                        </button>
                        {onLaunchTripWizardWithPrompt && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ width: 'auto' }}
                            disabled={creatingDraftTrip}
                            onClick={() =>
                              onLaunchTripWizardWithPrompt({
                                prompt: aiResponse.query,
                                name: draftTripName,
                                lengthDays: draftLengthDays,
                                startDate: draftStartDate
                              })
                            }
                          >
                            <Wand2 size={14} aria-hidden="true" />
                            <span>Customize in Full Trip Wizard</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ACTIONABLE PLACE SUGGESTIONS (+ Save Place / + Add to Trip / Map Preview) */}
                  {!aiResponse?.tripDraft && (() => {
                    const validSuggestions = Array.isArray(aiResponse?.suggestions)
                      ? aiResponse.suggestions
                          .filter((s) => s && typeof s === 'object')
                          .map((s) => ({
                            ...s,
                            name: String(s.name || s.title || s.place || s.placeName || '').trim(),
                            address: String(s.address || '').trim(),
                            location: String(s.location || s.city || '').trim(),
                            country: String(s.country || '').trim(),
                            category: String(s.category || '').trim(),
                            reason: String(s.reason || s.description || s.summary || '').trim()
                          }))
                          .filter((s) => Boolean(s.name))
                      : [];
                    if (validSuggestions.length === 0) return null;
                    const formatReviewCount = (n) => {
                      if (n == null || !Number.isFinite(Number(n))) return '';
                      const num = Number(n);
                      if (num >= 1000) return `${(num / 1000).toFixed(num >= 10000 ? 0 : 1)}k`;
                      return String(num);
                    };
                    return (
                    <>
                    <div className="tb-home-ai-suggestions">
                      {validSuggestions.map((sug, idx) => {
                        const keyId = `sug_${idx}_${sug.name}`;
                        const isSaving = Boolean(savingPlaceMap[keyId]);
                        const savedInfo = savedPlaceMap[keyId];
                        const addedMsg = addToTripFeedback[keyId];
                        const specificQueryParts = [
                          sug.name,
                          sug.address || sug.location,
                          sug.address && sug.country && sug.address.toLowerCase().includes(sug.country.toLowerCase()) ? '' : sug.country
                        ].filter(Boolean);
                        const mapQuery = encodeURIComponent(specificQueryParts.join(', '));
                        // Strict pinpoint Map link priority:
                        // 1. Official Google Maps uri / place_id (Google Places or 2-step Gemini Maps) or verified OSM coordinate URL
                        // 2. Verified map-provider coordinates (NEVER unverified LLM-guessed lat/lng!)
                        // 3. Specific Venue + Parent Hotel/Address query (avoids vague "Bay View, Chennai")
                        const hasVerifiedCoords =
                          sug.verified === true &&
                          sug.latitude != null &&
                          sug.longitude != null &&
                          Number.isFinite(Number(sug.latitude)) &&
                          Number.isFinite(Number(sug.longitude));
                        const mapHref =
                          sug.mapsUrl ||
                          (hasVerifiedCoords
                            ? `https://www.google.com/maps/search/?api=1&query=${Number(sug.latitude)},${Number(sug.longitude)}`
                            : `https://www.google.com/maps/search/?api=1&query=${mapQuery}`);
                        const verifyTitle =
                          sug.verificationSource === 'google_places'
                            ? 'Verified live via Google Places'
                            : sug.verificationSource === 'gemini_maps'
                              ? 'Verified via Gemini Google Maps grounding'
                              : sug.verificationSource === 'osm'
                                ? 'Verified on OpenStreetMap'
                                : 'Not matched in live map data — verify before saving';

                        return (
                          <div key={keyId} className="tb-home-ai-sug-item is-actionable">
                            <div className="tb-home-ai-sug-main">
                              <div>
                                <strong>{sug.name}</strong>
                                {(sug.location || sug.country) && (
                                  <span className="tb-home-ai-sug-loc">
                                    {' · '}
                                    {[sug.location, sug.country].filter(Boolean).join(', ')}
                                  </span>
                                )}
                                {sug.category && (
                                  <span className="tb-soft-pill" style={{ marginLeft: '6px' }}>{sug.category}</span>
                                )}
                                {sug.rating != null && (
                                  <span
                                    className="tb-soft-pill"
                                    style={{
                                      marginLeft: '6px',
                                      background: 'rgba(245, 158, 11, 0.14)',
                                      color: '#fbbf24',
                                      border: '1px solid rgba(245, 158, 11, 0.3)'
                                    }}
                                    title="Google Maps rating"
                                  >
                                    ★ {Number(sug.rating).toFixed(1)}
                                    {sug.userRatingsTotal ? ` (${formatReviewCount(sug.userRatingsTotal)})` : ''}
                                  </span>
                                )}
                                {sug.verified === true && (
                                  <span
                                    className="tb-soft-pill tb-verify-pill is-verified"
                                    title={verifyTitle}
                                    style={{
                                      marginLeft: '6px',
                                      background: 'rgba(16, 185, 129, 0.14)',
                                      color: 'var(--success, #10b981)',
                                      border: '1px solid rgba(16, 185, 129, 0.32)'
                                    }}
                                  >
                                    ✓ Verified
                                  </span>
                                )}
                                {sug.verified === false && (
                                  <span
                                    className="tb-soft-pill tb-verify-pill is-unverified"
                                    title={verifyTitle}
                                    style={{
                                      marginLeft: '6px',
                                      background: 'rgba(245, 158, 11, 0.1)',
                                      color: 'var(--text-muted)',
                                      border: '1px solid rgba(245, 158, 11, 0.28)'
                                    }}
                                  >
                                    AI Suggestion · Verify
                                  </span>
                                )}
                                {sug.reason && <p>{sug.reason}</p>}
                              </div>

                              <div className="tb-home-sug-actions">
                                {savedInfo ? (
                                  <button
                                    type="button"
                                    className="tb-sug-btn is-saved"
                                    onClick={() => onOpenLocation?.(savedInfo.locationId, false)}
                                  >
                                    <Check size={12} /> Saved · Open
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="tb-sug-btn"
                                    disabled={isSaving}
                                    onClick={() => handleSavePlace(sug, keyId)}
                                  >
                                    <Plus size={12} /> {isSaving ? 'Saving...' : 'Save Place'}
                                  </button>
                                )}

                                {assignableTrips.length > 0 && (
                                  <button
                                    type="button"
                                    className={`tb-sug-btn ${addToTripOpenIdx === idx ? 'is-active' : ''}`}
                                    disabled={isSaving}
                                    onClick={() => handleOpenAddToTrip(idx, sug, keyId)}
                                  >
                                    <Calendar size={12} /> {addedMsg || 'Add to Trip ▾'}
                                  </button>
                                )}

                                <a
                                  href={mapHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="tb-sug-btn tb-sug-btn--ghost"
                                  title="Preview on Google Maps"
                                >
                                  <MapPin size={12} /> Map
                                </a>
                              </div>
                            </div>

                            {addToTripOpenIdx === idx && assignableTrips.length > 0 && (() => {
                              const existingPid = resolveSuggestionExistingPlaceId(sug, keyId);
                              const alreadyTrips = getTripsContainingPlace(existingPid);
                              const currentTargetId = addToTripTargetId || assignableTrips[0]?.id || '';
                              const targetAlreadyAdded = alreadyTrips.has(String(currentTargetId));
                              return (
                                <div className="tb-home-add-trip-picker">
                                  <select
                                    className="form-control"
                                    value={currentTargetId}
                                    onChange={(e) => {
                                      const nextId = e.target.value;
                                      setAddToTripTargetId(nextId);
                                      const tObj = assignableTrips.find((t) => String(t.id) === String(nextId));
                                      const dOpts = buildTripDayOptions(tObj);
                                      setAddToTripDayKey(dOpts[0]?.key || 'Day 1');
                                    }}
                                  >
                                    {assignableTrips.map((t) => {
                                      const isIn = alreadyTrips.has(String(t.id));
                                      return (
                                        <option key={t.id} value={t.id}>
                                          {isIn ? `✓ ${t.name} (Already added)` : t.name}
                                        </option>
                                      );
                                    })}
                                  </select>
                                  <select
                                    className="form-control"
                                    value={addToTripDayKey}
                                    disabled={targetAlreadyAdded}
                                    onChange={(e) => setAddToTripDayKey(e.target.value)}
                                  >
                                    {addDayOptions.map((d) => (
                                      <option key={d.key} value={d.key}>{d.label}</option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="btn btn-primary"
                                    style={{ width: 'auto', height: '32px', padding: '0 12px', fontSize: '0.76rem' }}
                                    disabled={isSaving || targetAlreadyAdded}
                                    onClick={() => handleConfirmAddToTrip(sug, idx, keyId)}
                                  >
                                    {targetAlreadyAdded ? 'Already in Trip' : 'Add Stop'}
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>

                    {(aiResponse?.groundingUsed === 'google_places' ||
                      (aiResponse?.groundingUsed === 'gemini_maps' && Array.isArray(aiResponse?.groundingSources) && aiResponse.groundingSources.length > 0)) ? (
                      <div
                        id="tb-home-grounding-bar"
                        style={{
                          marginTop: '10px',
                          paddingTop: '8px',
                          borderTop: '1px solid var(--border-glass)',
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '6px',
                          fontSize: '0.74rem',
                          color: 'var(--text-muted)'
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {aiResponse.groundingUsed === 'google_places'
                            ? '✓ Verified via Google Places'
                            : '✓ Grounded with Google Maps:'}
                        </span>
                        {aiResponse.groundingUsed === 'gemini_maps' &&
                          aiResponse.groundingSources.slice(0, 6).map((src, sIdx) => (
                            <a
                              key={`${src.uri}-${sIdx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tb-soft-pill"
                              style={{
                                textDecoration: 'none',
                                color: 'var(--accent-primary-hover)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <span>{src.title}</span>
                              <ExternalLink size={10} aria-hidden="true" />
                            </a>
                          ))}
                      </div>
                    ) : aiResponse?.groundingUsed === 'osm_verify' && validSuggestions.every((s) => s.verified === false) ? (
                      <div
                        id="tb-home-unverified-tip"
                        style={{
                          marginTop: '10px',
                          paddingTop: '8px',
                          borderTop: '1px solid var(--border-glass)',
                          fontSize: '0.74rem',
                          color: 'var(--text-muted)',
                          lineHeight: 1.45
                        }}
                      >
                        {aiResponse.groundingFallbackReason === 'gemini_maps_requires_paid_tier'
                          ? 'Tip: Gemini Maps Grounding requires a Gemini Paid Tier key. Add a Google Maps API key in Settings → Integrations & AI for live-verified venues, ratings, and exact pins.'
                          : 'Tip: Add a Google Maps API key in Settings → Integrations & AI for live-verified venues, ratings, and exact pins.'}
                      </div>
                    ) : null}
                    </>
                    );
                  })()}

                  {/* Save Q&A / News Briefing to Trip Notes */}
                  {!aiResponse?.tripDraft && !aiResponse?.needsLocation && assignableTrips.length > 0 && (
                    <div className="tb-home-ai-footer-bar">
                      {noteSavedMsg ? (
                        <span className="tb-home-note-saved">
                          <Check size={13} /> {noteSavedMsg}
                        </span>
                      ) : !notePickerOpen ? (
                        <button
                          type="button"
                          className="tb-sug-btn"
                          onClick={() => {
                            setNoteTargetTripId(assignableTrips[0]?.id || '');
                            setNotePickerOpen(true);
                          }}
                        >
                          <BookmarkPlus size={13} /> Save to Trip Notes
                        </button>
                      ) : (
                        <div className="tb-home-add-trip-picker" style={{ marginTop: 0 }}>
                          <select
                            className="form-control"
                            value={noteTargetTripId || assignableTrips[0]?.id || ''}
                            onChange={(e) => setNoteTargetTripId(e.target.value)}
                          >
                            {assignableTrips.map((t) => (
                              <option key={t.id} value={t.id}>{t.name}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ width: 'auto', height: '32px', padding: '0 12px', fontSize: '0.76rem' }}
                            onClick={handleSaveNoteToTrip}
                          >
                            Save Note
                          </button>
                          <button
                            type="button"
                            className="tb-icon-ghost-btn"
                            onClick={() => setNotePickerOpen(false)}
                            aria-label="Cancel save note"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Asymmetric 2-Column Bento Grid (60% / 40%) */}
      <div className="tb-home-bento">
        {/* LEFT COLUMN (60%) */}
        <div className="tb-home-col-main">
          {/* Card 1: Active / Upcoming Trip Spotlight */}
          <article className="tb-bento-card tb-spotlight-card">
            {loading && !summary ? (
              <div className="tb-skeleton-block" style={{ height: '340px' }} />
            ) : spotlight ? (
              <div className="tb-spotlight-inner">
                {activePhotoForSpotlight && (
                  <div className="tb-spotlight-cover">
                    {spotlightPhotos.length > 1 && !spotlight.coverIsCustom ? (
                      <AnimatedCoverSlideshow
                        entityId={`home-spotlight-${spotlight.id}`}
                        images={spotlightPhotos}
                        fallbackSrc={null}
                        controlsPosition="bottom-right"
                        alt={spotlight.name}
                      />
                    ) : (
                      <img src={activePhotoForSpotlight} alt={spotlight.name} loading="eager" />
                    )}
                    <div className="tb-spotlight-cover-scrim" />
                  </div>
                )}
                <div className="tb-spotlight-body">
                  <div className="tb-spotlight-top">
                    <span className={`tb-status-pill is-${spotlight.status}`}>
                      {spotlight.status === 'active'
                        ? spotlight.currentDayNum
                          ? `ACTIVE TRIP · DAY ${spotlight.currentDayNum} OF ${spotlight.length}`
                          : 'ACTIVE TRIP'
                        : spotlight.status === 'upcoming' && spotlight.daysUntil !== null
                        ? `IN ${spotlight.daysUntil} ${spotlight.daysUntil === 1 ? 'DAY' : 'DAYS'}`
                        : spotlight.status === 'completed'
                        ? 'RECENT JOURNEY'
                        : 'DRAFT TRIP'}
                    </span>

                    {/* Actionable Destination Weather (auto-deduplicated if already in destination city) */}
                    {weatherEnabled && summary?.destinationWeather && !summary?.weatherDeduplicated && (
                      <span
                        className="tb-weather-pill"
                        title={`${summary.destinationWeather.label}${
                          summary.destinationWeather.kind === 'typical' ? ' (5-yr seasonal typical)' : ''
                        }${
                          summary.destinationWeather.precipProbPct != null
                            ? ` · ${summary.destinationWeather.precipProbPct}% rain`
                            : ''
                        }`}
                      >
                        <span>{summary.destinationWeather.icon}</span>
                        <strong>{formatTempRange(summary.destinationWeather, tempUnit)}</strong>
                        {summary.destinationWeather.kind === 'typical' && <small>Typical</small>}
                      </span>
                    )}
                  </div>

                  <h2 className="tb-spotlight-title">{spotlight.name}</h2>

                  <div className="tb-spotlight-meta">
                    <span>
                      <Calendar size={14} aria-hidden="true" />
                      {spotlight.start_date ? formatAppDate(spotlight.start_date) : 'Dates not set'}
                      {' · '}
                      {spotlight.length} {spotlight.length === 1 ? 'day' : 'days'}
                    </span>
                    {spotlight.destinationNames?.length > 0 && (
                      <span>
                        <MapPin size={14} aria-hidden="true" />
                        {spotlight.destinationNames.join(' · ')}
                      </span>
                    )}
                  </div>

                  <div className="tb-spotlight-stats">
                    <div className="tb-spotlight-stat">
                      <strong>{spotlight.stopsCount}</strong>
                      <span>Stops</span>
                    </div>
                    <div className="tb-spotlight-stat">
                      <strong>{spotlight.reservationsCount}</strong>
                      <span>Bookings</span>
                    </div>
                    <div className="tb-spotlight-stat">
                      <strong>{spotlight.readinessPct}%</strong>
                      <span>Ready</span>
                    </div>
                    <div className="tb-spotlight-progress-wrap">
                      <div className="tb-progress-track">
                        <div className="tb-progress-fill" style={{ width: `${spotlight.readinessPct}%` }} />
                      </div>
                    </div>
                  </div>

                  {/* Contextual Inline Pending Item Callout for Spotlight Trip */}
                  {Array.isArray(spotlight.pendingIssues) && spotlight.pendingIssues.length > 0 && (
                    <button
                      type="button"
                      className="tb-spotlight-pending-callout"
                      onClick={() => {
                        const issue = spotlight.pendingIssues[0];
                        if (onOpenTripTab) onOpenTripTab(spotlight.id, issue.targetTab || 'itinerary');
                        else onOpenTrip?.(spotlight.id);
                      }}
                    >
                      <span className="tb-spotlight-pending-left">
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>{spotlight.pendingIssues[0].label}</span>
                      </span>
                      <span className="tb-spotlight-pending-cta">
                        {spotlight.pendingIssues[0].cta} →
                      </span>
                    </button>
                  )}

                  <div className="tb-spotlight-actions">
                    {spotlight.status === 'active' ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary tb-btn-emerald"
                          style={{ width: 'auto' }}
                          onClick={onOpenTripMode}
                        >
                          <span>Open Trip Mode</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ width: 'auto' }}
                          onClick={() => onOpenTrip && onOpenTrip(spotlight.id)}
                        >
                          <span>View Itinerary</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ width: 'auto' }}
                          onClick={() => onOpenTrip && onOpenTrip(spotlight.id)}
                        >
                          <span>Open Itinerary</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ width: 'auto' }}
                          onClick={onOpenTripMode}
                        >
                          <MapIcon size={15} aria-hidden="true" />
                          <span>Trip Mode</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="tb-spotlight-empty">
                <Plane size={28} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                <div>
                  <h2>Plan Your Next Journey</h2>
                  <p>Build day-by-day hierarchical itineraries with maps, weather, and offline Trip Mode.</p>
                </div>
                <div className="tb-spotlight-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ width: 'auto' }}
                    onClick={() => (onLaunchNewTrip ? onLaunchNewTrip() : onNavigateTab?.('trips'))}
                  >
                    Create a Trip <ArrowRight size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: 'auto' }}
                    onClick={() => onOpenImport && onOpenImport('url')}
                  >
                    Import Guide / URL
                  </button>
                </div>
              </div>
            )}
          </article>

          {/* Card 2: Curated For You (Tier 1 Travel DNA Bucket-List + Optional On-Demand AI Picks) */}
          <article className="tb-bento-card">
            <div className="tb-bento-header">
              <div>
                <h3 className="tb-bento-title">Curated For You</h3>
                <p className="tb-bento-subtitle">
                  {aiCuratedPicks
                    ? aiCuratedPicks.answer
                    : summary?.miniAtlas?.travelDna?.archetype
                    ? `Matched to your ${summary.miniAtlas.travelDna.archetype} profile`
                    : 'Unvisited gems waiting in your library'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {aiConfigured && (
                  <button
                    type="button"
                    className={`tb-subtle-action-pill ${aiCuratedPicks ? 'is-active' : ''}`}
                    disabled={aiCuratedLoading}
                    onClick={() => (aiCuratedPicks ? setAiCuratedPicks(null) : handleLoadAiCuratedPicks())}
                  >
                    <Sparkles size={13} aria-hidden="true" />
                    <span>{aiCuratedLoading ? 'Curating...' : aiCuratedPicks ? 'Library Picks' : 'AI Picks'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="tb-link-btn"
                  onClick={() => onNavigateTab && onNavigateTab('locations')}
                >
                  Explore Library →
                </button>
              </div>
            </div>

            {aiCuratedPicks ? (
              <div className="tb-curated-grid">
                {aiCuratedPicks.items.map((item, idx) => {
                  const pickKey = `curated_ai_${idx}_${item.name}`;
                  const isSaving = Boolean(savingPlaceMap[pickKey]);
                  const savedInfo = savedPlaceMap[pickKey];
                  return (
                    <div key={pickKey} className="tb-curated-item tb-curated-item--ai">
                      <div className="tb-curated-item-body">
                        <div className="tb-curated-item-top">
                          <strong>{item.name}</strong>
                          <span className="tb-soft-pill">{item.country || item.category}</span>
                        </div>
                        <p>{item.reason}</p>
                        <div className="tb-curated-ai-foot">
                          {item.bestSeason && <span className="tb-curated-meta">Best: {item.bestSeason}</span>}
                          {savedInfo ? (
                            <button
                              type="button"
                              className="tb-sug-btn is-saved"
                              onClick={() => onOpenLocation?.(savedInfo.locationId, false)}
                            >
                              <Check size={11} /> Saved
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="tb-sug-btn"
                              disabled={isSaving}
                              onClick={() => handleSavePlace(item, pickKey)}
                            >
                              <Plus size={11} /> {isSaving ? 'Saving...' : 'Save'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : summary?.curatedPicks?.length > 0 ? (
              <div className="tb-curated-grid">
                {summary.curatedPicks.map((pick) => {
                  const thumb = normalizePhotoUrl(pick.photo);
                  return (
                    <button
                      key={`${pick.entityType}-${pick.id}`}
                      type="button"
                      className="tb-curated-item"
                      onClick={() => pick.locationId && onOpenLocation && onOpenLocation(pick.locationId, false)}
                    >
                      <div className="tb-curated-thumb">
                        {thumb ? (
                          <img src={thumb} alt={pick.title} loading="lazy" />
                        ) : (
                          <span className="tb-curated-flag" aria-hidden="true">{pick.flag}</span>
                        )}
                      </div>
                      <div className="tb-curated-item-body">
                        <strong>{pick.title}</strong>
                        <span className="tb-curated-meta">{pick.subtitle}</span>
                        <span className="tb-curated-reason">{pick.reason}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="tb-bento-empty-inline">
                <span>Save unvisited locations or places of visit to see tailored bucket-list picks here.</span>
                <button type="button" className="tb-link-btn" onClick={() => onNavigateTab && onNavigateTab('locations')}>
                  Add Destinations →
                </button>
              </div>
            )}
          </article>
        </div>

        {/* RIGHT COLUMN (40%) */}
        <div className="tb-home-col-side">
          {/* Card 3: Needs Attention — Deterministic Trip Action Inbox */}
          <article className="tb-bento-card tb-attention-card">
            <div className="tb-bento-header" style={{ marginBottom: attentionItems.length > 0 ? '12px' : '4px' }}>
              <div className="tb-attention-title-wrap">
                <h3 className="tb-bento-title">Needs Attention</h3>
                {attentionItems.length > 0 && (
                  <span className="tb-attention-count-pill">{attentionItems.length}</span>
                )}
              </div>
              {attentionItems.length === 0 && (
                <span className="tb-attention-all-clear">
                  <CheckCircle2 size={14} aria-hidden="true" /> All clear
                </span>
              )}
            </div>

            {attentionItems.length > 0 ? (
              <div className="tb-attention-list">
                {attentionItems.slice(0, 4).map((item) => {
                  const snoozeOpen = homeSnoozeOpenId === item.id;
                  return (
                    <div key={item.id} className="tb-attention-item-wrap">
                      <div className="tb-attention-row">
                        <span className={`tb-attention-dot is-${item.tone || 'violet'}`} aria-hidden="true" />
                        <div className="tb-attention-body">
                          <strong>{item.title}</strong>
                          {item.subtitle && <span>{item.subtitle}</span>}
                        </div>
                        <div className="tb-attention-actions">
                          {item.kind === 'overdue_trip' ? (
                            <button
                              type="button"
                              className="tb-attention-cta is-emerald"
                              disabled={completingTripId === item.tripId}
                              onClick={() => handleMarkCompletedAction(item.tripId)}
                            >
                              <Check size={12} aria-hidden="true" />
                              <span>{completingTripId === item.tripId ? 'Saving...' : 'Mark Completed'}</span>
                            </button>
                          ) : item.kind === 'ai_review' ? (
                            <button
                              type="button"
                              className="tb-attention-cta"
                              onClick={() => onOpenAiReview?.()}
                            >
                              <span>{item.actionLabel || 'Review'} →</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="tb-attention-cta"
                              onClick={() => {
                                if (onOpenTripTab && item.tripId) onOpenTripTab(item.tripId, item.targetTab || 'itinerary');
                                else if (item.tripId) onOpenTrip?.(item.tripId);
                              }}
                            >
                              <span>{item.actionLabel || 'Open'} →</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={`tb-attention-icon-btn ${snoozeOpen ? 'is-active' : ''}`}
                            title="Remind later"
                            aria-label={`Remind later: ${item.title}`}
                            aria-expanded={snoozeOpen}
                            onClick={() => setHomeSnoozeOpenId(snoozeOpen ? null : item.id)}
                          >
                            <Clock size={13} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="tb-attention-icon-btn"
                            title="Ignore"
                            aria-label={`Ignore: ${item.title}`}
                            onClick={() => {
                              setHomeSnoozeOpenId(null);
                              ignoreAttentionItem(item.id, { userId, token });
                            }}
                          >
                            <EyeOff size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      {snoozeOpen && (
                        <div className="tb-attention-snooze-bar" role="group" aria-label="Remind later options">
                          <span className="tb-attention-snooze-label">Remind in:</span>
                          {SNOOZE_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              className="tb-attention-snooze-chip"
                              onClick={() => {
                                setHomeSnoozeOpenId(null);
                                snoozeAttentionItem(item.id, preset.days, { userId, token });
                              }}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="tb-bento-subtitle" style={{ marginTop: '4px' }}>
                No overdue trips, missing stays, or pending imports. You&rsquo;re all set!
              </p>
            )}

            {hiddenAttentionItems.length > 0 && (
              <div className="tb-attention-hidden-section">
                <div className="tb-attention-hidden-head">
                  <button
                    type="button"
                    className="tb-attention-hidden-toggle"
                    aria-expanded={homeShowHidden}
                    onClick={() => setHomeShowHidden((prev) => !prev)}
                  >
                    <ChevronDown size={13} className={homeShowHidden ? 'is-rotated' : ''} aria-hidden="true" />
                    <span>Snoozed &amp; Ignored ({hiddenAttentionItems.length})</span>
                  </button>
                  {homeShowHidden && hiddenAttentionItems.length > 1 && (
                    <button
                      type="button"
                      className="tb-attention-restore-all"
                      onClick={() => {
                        restoreAllAttentionItems({ userId, token });
                        setHomeShowHidden(false);
                      }}
                    >
                      Restore all
                    </button>
                  )}
                </div>
                {homeShowHidden && (
                  <div className="tb-attention-hidden-list">
                    {hiddenAttentionItems.map((item) => (
                      <div key={item.id} className="tb-attention-hidden-row">
                        <div className="tb-attention-body">
                          <strong>{item.title}</strong>
                          <span>
                            {item.dismissalStatus === 'snoozed' && item.snoozedUntil
                              ? `Snoozed until ${formatAppDate(item.snoozedUntil.slice(0, 10))}`
                              : 'Ignored'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="tb-attention-restore-btn"
                          onClick={() => restoreAttentionItem(item.id, { userId, token })}
                        >
                          <RotateCcw size={11} aria-hidden="true" />
                          <span>Restore</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </article>

          {/* Card 4: My Travel Atlas Mini Vector SVG Preview */}
          <article className="tb-bento-card tb-mini-atlas-card">
            <div className="tb-bento-header">
              <div>
                <h3 className="tb-bento-title">My Travel Atlas</h3>
                <p className="tb-bento-subtitle">
                  {summary?.miniAtlas
                    ? `${summary.miniAtlas.visitedUnCount} / ${summary.miniAtlas.totalUnCount} countries · ${summary.miniAtlas.worldPct}% of the world`
                    : 'Track every country you explore'}
                </p>
              </div>
              <button
                type="button"
                className="tb-link-btn"
                onClick={() => onNavigateTab && onNavigateTab('atlas')}
              >
                Open Atlas →
              </button>
            </div>

            <div
              className="tb-mini-atlas-map-wrap"
              role="button"
              tabIndex={0}
              onClick={() => onNavigateTab && onNavigateTab('atlas')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigateTab && onNavigateTab('atlas');
                }
              }}
              aria-label="Open Interactive World Atlas"
            >
              <svg viewBox="24 14 952 456" className="tb-mini-atlas-svg" aria-hidden="true">
                {WORLD_ATLAS_GEO.countries.map((c) => {
                  const st = countryStatuses[c.iso2] || 'unexplored';
                  return (
                    <path
                      key={c.iso2}
                      d={c.svgPath}
                      className={`tb-atlas-country is-${st}`}
                    />
                  );
                })}
              </svg>
            </div>

            <div className="tb-mini-atlas-kpis">
              <div>
                <strong>{summary?.miniAtlas?.continentsVisitedCount ?? 0}/6</strong>
                <span>Continents</span>
              </div>
              <div>
                <strong>{summary?.miniAtlas?.plannedCount ?? 0}</strong>
                <span>Planned</span>
              </div>
              <div>
                <strong>
                  {summary?.miniAtlas?.unlockedStampsCount ?? 0}/{summary?.miniAtlas?.totalStampsCount ?? 20}
                </strong>
                <span>Stamps</span>
              </div>
            </div>
          </article>

          {/* Card 5: On This Day (Immich Memory) OR Local Library Throwback */}
          <article className="tb-bento-card tb-memory-card">
            {leadImmichMemory ? (
              <>
                <div className="tb-bento-header" style={{ marginBottom: '10px' }}>
                  <div>
                    <h3 className="tb-bento-title">On This Day · Immich</h3>
                    <p className="tb-bento-subtitle">{leadImmichMemory.title}</p>
                  </div>
                  <span className="tb-soft-pill">{leadImmichMemory.assetCount} photos</span>
                </div>
                <div className="tb-memory-visual">
                  {immichThumbBlobUrl ? (
                    <img src={immichThumbBlobUrl} alt={leadImmichMemory.title} loading="lazy" />
                  ) : (
                    <div className="tb-skeleton-block" style={{ height: '100%' }} />
                  )}
                  <div className="tb-memory-caption">
                    <strong>{leadImmichMemory.title}</strong>
                    <span>{leadImmichMemory.subtitle}</span>
                  </div>
                </div>
              </>
            ) : throwback ? (
              <>
                <div className="tb-bento-header" style={{ marginBottom: '10px' }}>
                  <div>
                    <h3 className="tb-bento-title">{throwback.badge}</h3>
                    <p className="tb-bento-subtitle">{throwback.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    className="tb-link-btn"
                    onClick={() => {
                      if (throwback.entityType === 'trip' && onOpenTrip) {
                        onOpenTrip(throwback.entityId);
                      } else if (throwback.entityType === 'location' && onOpenLocation) {
                        onOpenLocation(throwback.entityId, false);
                      }
                    }}
                  >
                    Revisit →
                  </button>
                </div>
                <div
                  className="tb-memory-visual is-clickable"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (throwback.entityType === 'trip' && onOpenTrip) {
                      onOpenTrip(throwback.entityId);
                    } else if (throwback.entityType === 'location' && onOpenLocation) {
                      onOpenLocation(throwback.entityId, false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (throwback.entityType === 'trip' && onOpenTrip) onOpenTrip(throwback.entityId);
                      else if (throwback.entityType === 'location' && onOpenLocation) onOpenLocation(throwback.entityId, false);
                    }
                  }}
                >
                  {normalizePhotoUrl(throwback.photo) ? (
                    <img src={normalizePhotoUrl(throwback.photo)} alt={throwback.title} loading="lazy" />
                  ) : (
                    <div className="tb-memory-fallback-bg">
                      <Globe size={34} aria-hidden="true" />
                    </div>
                  )}
                  <div className="tb-memory-caption">
                    <strong>{throwback.title}</strong>
                    <span>{throwback.subtitle}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="tb-bento-header" style={{ marginBottom: '10px' }}>
                  <div>
                    <h3 className="tb-bento-title">Recent Saves</h3>
                    <p className="tb-bento-subtitle">Jump right back into planning</p>
                  </div>
                </div>
                {summary?.recentItems?.length > 0 ? (
                  <div className="tb-recent-list">
                    {summary.recentItems.map((item) => (
                      <button
                        key={`${item.type}-${item.id}`}
                        type="button"
                        className="tb-recent-row"
                        onClick={() => {
                          if (item.type === 'trip' && onOpenTrip) onOpenTrip(item.id);
                          else if (item.type === 'location' && onOpenLocation) onOpenLocation(item.id, false);
                        }}
                      >
                        {item.type === 'trip' ? <Plane size={14} /> : <MapPin size={14} />}
                        <span className="tb-recent-title">{item.title}</span>
                        <span className="tb-recent-sub">{item.subtitle}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="tb-bento-empty-inline">
                    <span>Mark trips or destinations visited to unlock memories and passport stamps.</span>
                  </div>
                )}
              </>
            )}
          </article>
        </div>
      </div>

      {/* Slim Footer Strip: Library Summary */}
      {summary?.quickInbox && (
        <section className="tb-home-inbox-strip" aria-label="Library summary">
          <div className="tb-inbox-left">
            <Inbox size={15} aria-hidden="true" />
            <span className="tb-inbox-label">Your Library</span>
            {summary.quickInbox.pendingAiImportsCount > 0 && (
              <button type="button" className="tb-inbox-pill is-highlight" onClick={onOpenAiReview}>
                ✨ {summary.quickInbox.pendingAiImportsCount} Pending AI Review
              </button>
            )}
            {summary.quickInbox.pendingGuidesCount > 0 && (
              <button
                type="button"
                className="tb-inbox-pill"
                onClick={() => onNavigateTab && onNavigateTab('settings')}
              >
                📖 {summary.quickInbox.pendingGuidesCount} Saved Guides
              </button>
            )}
            {summary.quickInbox.pendingAiImportsCount === 0 && summary.quickInbox.pendingGuidesCount === 0 && (
              <span className="tb-inbox-quiet">All imports reviewed</span>
            )}
          </div>
          <div className="tb-inbox-stats">
            <button type="button" onClick={() => onNavigateTab && onNavigateTab('trips')}>
              <strong>{summary.quickInbox.totalTrips}</strong> Trips
            </button>
            <button type="button" onClick={() => onNavigateTab && onNavigateTab('locations')}>
              <strong>{summary.quickInbox.totalLocations}</strong> Locations
            </button>
            <button type="button" onClick={() => onNavigateTab && onNavigateTab('locations')}>
              <strong>{summary.quickInbox.totalPlaces}</strong> Places
            </button>
            <button type="button" onClick={() => onNavigateTab && onNavigateTab('collections')}>
              <strong>{summary.quickInbox.totalCollections}</strong> Collections
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
