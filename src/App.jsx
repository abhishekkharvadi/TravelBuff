import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense, lazy } from 'react';
import { Cloud, CloudLightning, RefreshCw, LogOut, MapPin, ClipboardList, Settings, Compass, Moon, Edit, Map, Sparkles, User, X, Archive, MessageSquarePlus, Home, Globe, ArrowLeft, Bell, Check, CheckCircle2, Clock, EyeOff, RotateCcw, ChevronDown, Search } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './clientDb.js';
import ReauthModal from './components/ReauthModal.jsx';
import Login from './components/Login.jsx';
import OnboardingChecklist from './components/OnboardingChecklist.jsx';
import ChunkErrorBoundary, { RouteSkeleton } from './components/common/ChunkErrorBoundary.jsx';
import { immichImportQueue } from './services/immichImportQueue.js';

// Route & modal dynamic loaders (v8.2.0 code-splitting with hover/focus prefetch)
const loadHomePage = () => import('./components/HomePage.jsx');
const loadAtlasView = () => import('./components/AtlasView.jsx');
const loadLocations = () => import('./components/Locations.jsx');
const loadCollections = () => import('./components/Collections.jsx');
const loadTripPlanning = () => import('./components/TripPlanning.jsx');
const loadSettingsTab = () => import('./components/Settings.jsx');
const loadTripMode = () => import('./components/TripMode.jsx');
const loadArchivedItems = () => import('./components/ArchivedItems.jsx');
const loadAiImportModal = () => import('./components/AiImportModal.jsx');
const loadAiReviewQueue = () => import('./components/AiReviewQueue.jsx');
const loadAccountModal = () => import('./components/AccountModal.jsx');
const loadFeedbackModal = () => import('./components/FeedbackModal.jsx');
const loadOnboardingTour = () => import('./components/OnboardingTour.jsx');
const loadImmichImportProgressModal = () => import('./components/ImmichImportProgressModal.jsx');
const loadWhatsNewModal = () => import('./components/WhatsNewModal.jsx');
const loadPublicTripView = () => import('./components/trip/PublicTripView.jsx');
const loadNotificationsModal = () => import('./components/common/NotificationsModal.jsx');

const HomePage = lazy(loadHomePage);
const AtlasView = lazy(loadAtlasView);
const Locations = lazy(loadLocations);
const Collections = lazy(loadCollections);
const TripPlanning = lazy(loadTripPlanning);
const SettingsTab = lazy(loadSettingsTab);
const TripMode = lazy(loadTripMode);
const ArchivedItems = lazy(loadArchivedItems);
const AiImportModal = lazy(loadAiImportModal);
const AiReviewQueue = lazy(loadAiReviewQueue);
const AccountModal = lazy(loadAccountModal);
const FeedbackModal = lazy(loadFeedbackModal);
const OnboardingTour = lazy(loadOnboardingTour);
const ImmichImportProgressModal = lazy(loadImmichImportProgressModal);
const WhatsNewModal = lazy(loadWhatsNewModal);
const PublicTripView = lazy(loadPublicTripView);
const NotificationsModal = lazy(loadNotificationsModal);
import { initSyncManager, registerSyncStatusListener, disconnectWebSocket, performSync } from './sync.js';
import { populateLocalDb, clearLocalDb } from './clientDb.js';
import { reconcileMissingFolderCovers } from './utils/photoReconciler.js';
import { APP_VERSION } from './version.js';
import { parseRoute, buildHash, navigateToHash, slugify, getDefaultLandingTab } from './router.js';
import { setWeatherPrefs } from './utils/weatherCache.js';
import { formatAppDate } from './utils/dateFormatter.js';
import {
  ATTENTION_PREFS_EVENT,
  SNOOZE_PRESETS,
  computeClientAttentionItems,
  ignoreAttentionItem,
  markPlaceVisitedFromInbox,
  markTripCompletedFromInbox,
  partitionAttentionItems,
  readAttentionDismissals,
  restoreAllAttentionItems,
  restoreAttentionItem,
  snoozeAttentionItem,
  syncAttentionDismissalsFromServer
} from './utils/homeActionService.js';

const loadCommandPalette = () => import('./components/common/CommandPalette.jsx');
const CommandPalette = lazy(loadCommandPalette);

const isMacOs = () => {
  if (typeof navigator === 'undefined') return true;
  const plat = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(plat);
};

const checkAiSettingsConfigured = (raw) => {
  if (!raw) return false;
  try {
    const ai = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!ai || typeof ai !== 'object') return false;
    const provider = String(ai.provider || '').toLowerCase();
    const hasKey = Boolean(ai.apiKey && String(ai.apiKey).trim());
    const hasEndpoint = Boolean(ai.endpointUrl && String(ai.endpointUrl).trim());
    if (provider.includes('ollama') || provider.includes('local') || provider.includes('custom')) {
      return hasEndpoint || hasKey;
    }
    return hasKey;
  } catch {
    return false;
  }
};

const isSignificantUpdate = (lastSeen, current) => {
  if (!current) return false;
  const currParts = current.replace('v', '').split('.').map(Number);
  
  // Do not show banner for patch versions
  if (currParts.length >= 3 && currParts[2] > 0) {
    return false;
  }

  if (!lastSeen) return true;
  const lastParts = lastSeen.replace('v', '').split('.').map(Number);
  
  if (lastParts.length < 2 || currParts.length < 2 || isNaN(lastParts[0]) || isNaN(currParts[0])) {
    return lastSeen !== current;
  }
  
  const [lastMajor, lastMinor] = lastParts;
  const [currMajor, currMinor] = currParts;
  
  return (currMajor !== lastMajor) || (currMinor !== lastMinor);
};

const EMPTY_NAV_ATTENTION_DATA = Object.freeze({
  trips: [],
  itineraries: [],
  reservations: [],
  places: []
});

// Synchronous local/session auth read (eliminates the initial blank/spinner frame on boot
// and keeps untrusted-device tab sessions alive across offline refreshes until tab close)
function readSavedSession() {
  try {
    const trustedToken = localStorage.getItem('tb_token');
    const sessionToken = sessionStorage.getItem('tb_session_token');
    const savedToken = trustedToken || sessionToken;
    const isTrusted = Boolean(trustedToken);
    const savedUsername = isTrusted
      ? localStorage.getItem('tb_username')
      : (sessionStorage.getItem('tb_session_username') || localStorage.getItem('tb_username'));
    const savedUserId = isTrusted
      ? localStorage.getItem('tb_userId')
      : (sessionStorage.getItem('tb_session_userId') || localStorage.getItem('tb_userId'));
    if (!savedToken || !savedUsername || !savedUserId) return null;
    const readField = (localKey, sessionKey) =>
      isTrusted
        ? localStorage.getItem(localKey)
        : (sessionStorage.getItem(sessionKey) || localStorage.getItem(localKey));
    return {
      token: savedToken,
      username: savedUsername,
      userId: savedUserId,
      isAdmin: readField('tb_isAdmin', 'tb_session_isAdmin') === '1' ? 1 : 0,
      profilePicture: readField('tb_profilePicture', 'tb_session_profilePicture') || null,
      displayName: readField('tb_displayName', 'tb_session_displayName') || null,
      immichPersonId: readField('tb_immichPersonId', 'tb_session_immichPersonId') || null,
      immichPersonName: readField('tb_immichPersonName', 'tb_session_immichPersonName') || null,
      email: readField('tb_email', 'tb_session_email') || '',
      emailNotificationsEnabled: 1,
      tripReminderDays: 3,
      smtpEnabled: false,
      owntracksKey: readField('tb_owntracksKey', 'tb_session_owntracksKey') || null
    };
  } catch (_) {
    return null;
  }
}

// Schedule non-blocking background work strictly after first paint
function schedulePostPaint(fn) {
  let cancelled = false;
  let rafId = null;
  let idleId = null;
  let timerId = null;
  const run = () => {
    if (!cancelled) fn();
  };
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(run, { timeout: 180 });
      } else {
        timerId = setTimeout(run, 30);
      }
    });
  } else {
    timerId = setTimeout(run, 30);
  }
  return () => {
    cancelled = true;
    if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
    }
    if (idleId !== null && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleId);
    }
    if (timerId !== null) clearTimeout(timerId);
  };
}

export default function App() {
  const [publicShareToken, setPublicShareToken] = useState(() => parseRoute().shareToken || null);
  const [user, setUser] = useState(readSavedSession);
  const [activeMode, setActiveMode] = useState(localStorage.getItem('tb_activeMode') || 'planning'); // 'planning' or 'trip'
  
  useEffect(() => {
    localStorage.setItem('tb_activeMode', activeMode);
  }, [activeMode]);

  const [activeTab, setActiveTab] = useState(() => parseRoute().tab || getDefaultLandingTab()); // 'home', 'atlas', 'trips', 'locations', 'collections', 'settings', 'archived'
  const [syncStatus, setSyncStatus] = useState(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'synced'
  ); // 'synced', 'syncing', 'offline', 'error'
  const [displaySyncStatus, setDisplaySyncStatus] = useState(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'synced'
  );
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [selectedCol, setSelectedCol] = useState(null);
  const [showAiImport, setShowAiImport] = useState(false);
  const [importMode, setImportMode] = useState('url'); // 'url' or 'document'
  const [importDropdownOpen, setImportDropdownOpen] = useState(false);
  const [showAiReview, setShowAiReview] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showReauthModal, setShowReauthModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resumeMarkdown, setResumeMarkdown] = useState(null);

  // Deep-link states from Home Search & Needs Attention Bell
  const [initialAtlasCountry, setInitialAtlasCountry] = useState(null);
  const [initialTripSubTab, setInitialTripSubTab] = useState(null);
  const [initialTripWizardReq, setInitialTripWizardReq] = useState(null);
  const [launchNewTripSignal, setLaunchNewTripSignal] = useState(0);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [aiConfigured, setAiConfigured] = useState(() => {
    try {
      return localStorage.getItem('tb_ai_configured') === '1';
    } catch {
      return false;
    }
  });
  const [initialHomeAiQuery, setInitialHomeAiQuery] = useState(null);
  const [attentionBellOpen, setAttentionBellOpen] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [bellCompletingId, setBellCompletingId] = useState(null);
  const [bellMarkingCheckinId, setBellMarkingCheckinId] = useState(null);
  const [bellSnoozeOpenId, setBellSnoozeOpenId] = useState(null);
  const [bellShowHidden, setBellShowHidden] = useState(false);
  const [attentionDismissals, setAttentionDismissals] = useState(() => readAttentionDismissals(user?.userId));
  const [ownTracksCheckinItems, setOwnTracksCheckinItems] = useState([]);
  const lastOwnTracksNotifFetchRef = useRef(0);
  const attentionBellRef = useRef(null);

  useEffect(() => {
    setAttentionDismissals(readAttentionDismissals(user?.userId));
    const onPrefsChanged = (e) => {
      const next = e?.detail?.map || readAttentionDismissals(user?.userId);
      setAttentionDismissals(next);
    };
    window.addEventListener(ATTENTION_PREFS_EVENT, onPrefsChanged);
    return () => window.removeEventListener(ATTENTION_PREFS_EVENT, onPrefsChanged);
  }, [user?.userId]);

  // Fetch OwnTracks auto-check-in notifications post-paint (online-only; <1ms fast-path if no recent pings)
  useEffect(() => {
    if (!user?.token) {
      setOwnTracksCheckinItems([]);
      return undefined;
    }
    let cancelled = false;
    const fetchCheckinNotifications = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const tzOffset = new Date().getTimezoneOffset();
        const res = await fetch(
          `/api/owntracks/checkin-notifications?tzOffsetMinutes=${tzOffset}`,
          { headers: { Authorization: `Bearer ${user.token}` } }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          setOwnTracksCheckinItems(Array.isArray(data?.items) ? data.items : []);
        }
      } catch (_) {
        // Offline or network issue: silently keep prior state
      }
    };

    const cancelDeferred = schedulePostPaint(() => {
      if (!cancelled) fetchCheckinNotifications();
    });

    const onOnline = () => fetchCheckinNotifications();
    const onOwnTracksUpdate = (e) => {
      const force = Boolean(e?.detail?.force);
      const now = Date.now();
      if (!force && now - lastOwnTracksNotifFetchRef.current < 120000) return;
      lastOwnTracksNotifFetchRef.current = now;
      fetchCheckinNotifications();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('owntracks_ping_received', onOwnTracksUpdate);
    window.addEventListener('owntracks_logs_updated', onOwnTracksUpdate);
    return () => {
      cancelled = true;
      cancelDeferred();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('owntracks_ping_received', onOwnTracksUpdate);
      window.removeEventListener('owntracks_logs_updated', onOwnTracksUpdate);
    };
  }, [user?.token]);

  // Consolidated live Dexie feed for global Needs Attention Bell popover (single subscription prevents back-to-back App re-renders)
  const navAttentionData = useLiveQuery(
    async () => ({
      trips: await db.trips.toArray(),
      itineraries: await db.itinerary_items.toArray(),
      reservations: await db.reservations.toArray(),
      places: await db.places.toArray()
    }),
    [],
    EMPTY_NAV_ATTENTION_DATA
  );
  const {
    activeItems: globalAttentionItems,
    allActiveItems: globalAllAttentionItems,
    totalActiveCount: globalTotalAttentionCount,
    hiddenItems: globalHiddenAttentionItems
  } = useMemo(() => {
    const raw = computeClientAttentionItems({
      trips: navAttentionData.trips,
      itineraries: navAttentionData.itineraries,
      reservations: navAttentionData.reservations,
      places: navAttentionData.places,
      ownTracksCheckinItems
    });
    return partitionAttentionItems(raw, attentionDismissals, Date.now(), { limit: 8 });
  }, [navAttentionData, ownTracksCheckinItems, attentionDismissals]);

  // Memoize accountOwner so unrelated App renders never cascade into TripPlanning/TripsDashboardView
  const tripAccountOwner = useMemo(() => {
    if (!user) return null;
    return {
      userId: user.userId,
      name: user.displayName || user.username || 'Me',
      displayName: user.displayName || '',
      username: user.username,
      immichPersonId: user.immichPersonId || null,
      immichPersonName: user.immichPersonName || null,
      profilePicture: user.profilePicture || null
    };
  }, [
    user?.userId,
    user?.displayName,
    user?.username,
    user?.immichPersonId,
    user?.immichPersonName,
    user?.profilePicture
  ]);

  useEffect(() => {
    if (!attentionBellOpen) return undefined;
    const onDocDown = (e) => {
      if (attentionBellRef.current && !attentionBellRef.current.contains(e.target)) {
        setAttentionBellOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setAttentionBellOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [attentionBellOpen]);

  // Immich background task queue state
  const [immichQueueState, setImmichQueueState] = useState(immichImportQueue.getState());
  const [showImmichProgressModal, setShowImmichProgressModal] = useState(false);

  useEffect(() => {
    const unsub = immichImportQueue.subscribe(state => {
      setImmichQueueState(state);
    });

    const cancelDeferred = schedulePostPaint(() => {
      const token = localStorage.getItem('tb_token');
      if (token && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        immichImportQueue.checkAndResumePending(token);
      }
    });

    return () => {
      cancelDeferred();
      unsub();
    };
  }, []);

  // Listen for Option 2A Service Worker background update readiness
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
    const onSwMessage = (event) => {
      if (event?.data?.type === 'TB_APP_UPDATE_READY') {
        setSwUpdateReady(true);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, []);

  // Onboarding Tour & Getting Started Checklist states
  const [showOnboardingTour, setShowOnboardingTour] = useState(false);
  const [showOnboardingChecklist, setShowOnboardingChecklist] = useState(false);

  // Telemetry Banner state
  const [showTelemetryBanner, setShowTelemetryBanner] = useState(false);

  // App Update Notification & What's New state
  const [showWhatsNewModal, setShowWhatsNewModal] = useState(false);
  const [hasUpdateNotification, setHasUpdateNotification] = useState(false);
  const [isFeedbackHighlighted, setIsFeedbackHighlighted] = useState(false);

  // Debounce visual 'syncing' pill expansion so quick (<550ms) startup/background syncs never jitter navbar width
  useEffect(() => {
    if (syncStatus !== 'syncing') {
      setDisplaySyncStatus(syncStatus);
      return undefined;
    }
    const timer = setTimeout(() => setDisplaySyncStatus('syncing'), 550);
    return () => clearTimeout(timer);
  }, [syncStatus]);

  // Signal open full-screen modals cleanly (pauses background GPU slideshows without mutating root scrollbars)
  const isAnyModalOpen = Boolean(
    showCommandPalette ||
    showNotificationsModal ||
    showWhatsNewModal ||
    showAiImport ||
    showAiReview ||
    showAccountModal ||
    showFeedbackModal ||
    showReauthModal ||
    showImmichProgressModal
  );
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    if (isAnyModalOpen) {
      document.documentElement.dataset.modalOpen = 'true';
    } else {
      delete document.documentElement.dataset.modalOpen;
    }
    window.dispatchEvent(new CustomEvent('tb_modal_open_changed', { detail: { open: isAnyModalOpen } }));
    return () => {
      delete document.documentElement.dataset.modalOpen;
    };
  }, [isAnyModalOpen]);

  useEffect(() => {
    try {
      const lastSeenVersion = localStorage.getItem('tb_last_seen_version');
      if (lastSeenVersion !== APP_VERSION && isSignificantUpdate(lastSeenVersion, APP_VERSION)) {
        setHasUpdateNotification(true);
      }
    } catch (e) {
      console.warn('Could not check update version', e);
    }

    try {
      const installKey = 'tb_v790_installed_at';
      let installedAt = localStorage.getItem(installKey);
      if (!installedAt) {
        installedAt = Date.now().toString();
        localStorage.setItem(installKey, installedAt);
      }
      const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
      const isWithinThreeDays = (Date.now() - Number(installedAt)) < threeDaysMs;
      setIsFeedbackHighlighted(isWithinThreeDays);
    } catch (e) {
      console.warn('Could not check feedback highlight duration:', e);
    }
  }, []);

  const handleCloseWhatsNew = useCallback(() => {
    setShowWhatsNewModal(false);
    setHasUpdateNotification(false);
  }, []);

  const handleOpenWhatsNew = async () => {
    setShowWhatsNewModal(true);
    try {
      localStorage.setItem('tb_last_seen_version', APP_VERSION);
    } catch (e) {}
    if (user?.token) {
      try {
        await fetch('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
          body: JSON.stringify({ last_seen_version: APP_VERSION })
        });
      } catch (err) {
        console.warn('Failed to persist last_seen_version to server:', err);
      }
    }
  };

  const handleDismissUpdateNotification = async (e) => {
    if (e) e.stopPropagation();
    setHasUpdateNotification(false);
    try {
      localStorage.setItem('tb_last_seen_version', APP_VERSION);
    } catch (e) {}
    if (user?.token) {
      try {
        await fetch('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
          body: JSON.stringify({ last_seen_version: APP_VERSION })
        });
      } catch (err) {
        console.warn('Failed to persist last_seen_version to server:', err);
      }
    }
  };

  // Auto-launch tour & checklist on user session
  useEffect(() => {
    if (user?.userId) {
      const tourKey = `tb_tour_completed_${user.userId}`;
      const dismissedKey = `tb_checklist_dismissed_${user.userId}`;
      
      const tourDone = localStorage.getItem(tourKey) === 'true';
      const checklistDismissed = localStorage.getItem(dismissedKey) === 'true';

      setShowOnboardingChecklist(!checklistDismissed);

      if (user.isAdmin === 1) {
        const telemetryDismissed = localStorage.getItem('tb_telemetry_banner_dismissed') === 'true';
        setShowTelemetryBanner(!telemetryDismissed);
      }

      if (!tourDone) {
        const timer = setTimeout(() => {
          setShowOnboardingTour(true);
        }, 700);
        return () => clearTimeout(timer);
      }
    }
  }, [user?.userId]);

  // Pull-to-refresh touch states
  const [startY, setStartY] = useState(0);
  const [currentY, setCurrentY] = useState(0);
  const [pulling, setPulling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [theme, setTheme] = useState(localStorage.getItem('tb_theme') || 'system');
  const [currentFolderId, setCurrentFolderId] = useState(null);
  const [returnToCollectionId, setReturnToCollectionId] = useState(null);

  const [selectedTripId, setSelectedTripId] = useState(null);

  const activeModeRef = useRef(activeMode);
  const activeTabRef = useRef(activeTab);
  const currentFolderIdRef = useRef(currentFolderId);
  const selectedLocationRef = useRef(selectedLocation);
  const selectedTripIdRef = useRef(selectedTripId);
  const selectedColRef = useRef(selectedCol);

  useEffect(() => {
    activeModeRef.current = activeMode;
    if (activeMode === 'trip') {
      setShowCommandPalette(false);
    }
  }, [activeMode]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    currentFolderIdRef.current = currentFolderId;
  }, [currentFolderId]);

  useEffect(() => {
    selectedLocationRef.current = selectedLocation;
  }, [selectedLocation]);

  useEffect(() => {
    selectedTripIdRef.current = selectedTripId;
  }, [selectedTripId]);

  useEffect(() => {
    selectedColRef.current = selectedCol;
  }, [selectedCol]);

  // Router Sync & Browser Back/Forward Navigation Handler
  useEffect(() => {
    const handleRouteSync = async () => {
      const route = parseRoute();
      if (route.tab && route.tab !== activeTabRef.current) {
        setActiveTab(route.tab);
      }

      if (route.tab === 'locations') {
        if (route.folderSlug) {
          try {
            const allLocs = await db.locations.toArray();
            let folder = allLocs.find(l => l.id === currentFolderIdRef.current && l.is_folder === 1 && (slugify(l.name) === route.folderSlug || l.id === route.folderSlug));
            if (!folder) folder = allLocs.find(l => l.is_folder === 1 && (slugify(l.name) === route.folderSlug || l.id === route.folderSlug));
            if (folder && folder.id !== currentFolderIdRef.current) {
              setCurrentFolderId(folder.id);
            }
          } catch (_) {}
        } else if (!route.locationSlug && currentFolderIdRef.current !== null) {
          setCurrentFolderId(null);
        }

        if (route.locationSlug) {
          try {
            const allLocs = await db.locations.toArray();
            let loc = allLocs.find(l => l.id === selectedLocationRef.current && (slugify(l.name) === route.locationSlug || l.id === route.locationSlug));
            if (!loc) loc = allLocs.find(l => slugify(l.name) === route.locationSlug || l.id === route.locationSlug);
            if (loc && loc.id !== selectedLocationRef.current) {
              setSelectedLocation(loc.id);
            }
          } catch (_) {}
        } else if (selectedLocationRef.current !== null) {
          setSelectedLocation(null);
        }
      } else if (route.tab === 'collections') {
        if (route.collectionSlug) {
          try {
            const allCols = await db.collections.toArray();
            let col = allCols.find(c => c.id === selectedColRef?.current?.id && (slugify(c.name) === route.collectionSlug || c.id === route.collectionSlug));
            if (!col) col = allCols.find(c => slugify(c.name) === route.collectionSlug || c.id === route.collectionSlug);
            if (!col) col = allCols.find(c => slugify(c.name) === route.collectionSlug || c.id === route.collectionSlug);
            if (col) {
              setSelectedCol(col);
            }
          } catch (_) {}
        } else {
          setSelectedCol(null);
        }
      } else if (route.tab === 'trips') {
        if (route.tripSlug) {
          try {
            const allTrips = await db.trips.toArray();
            let trip = allTrips.find(t => t.id === selectedTripIdRef.current && (slugify(t.name) === route.tripSlug || t.id === route.tripSlug));
            if (!trip) trip = allTrips.find(t => slugify(t.name) === route.tripSlug || t.id === route.tripSlug);
            if (trip && trip.id !== selectedTripIdRef.current) {
              setSelectedTripId(trip.id);
            }
          } catch (_) {}
        } else {
          setSelectedTripId(null);
        }
      }
    };

    handleRouteSync();
    window.addEventListener('hashchange', handleRouteSync);
    window.addEventListener('popstate', handleRouteSync);

    return () => {
      window.removeEventListener('hashchange', handleRouteSync);
      window.removeEventListener('popstate', handleRouteSync);
    };
  }, []);

  const handleTabSelect = useCallback((tab) => {
    setActiveTab(tab);
    if (tab === 'locations') {
      setSelectedLocation(null);
      setCurrentFolderId(null);
      navigateToHash(buildHash('locations'));
    } else if (tab === 'trips') {
      setSelectedTripId(null);
      navigateToHash(buildHash('trips'));
    } else {
      navigateToHash(buildHash(tab));
    }
  }, []);

  const handleFolderSelect = async (folderId) => {
    setCurrentFolderId(folderId);
    if (!folderId) {
      navigateToHash(buildHash('locations'));
      return;
    }
    try {
      const folder = await db.locations.get(folderId);
      const name = folder ? folder.name : null;
      navigateToHash(buildHash('locations', { type: 'folder', name }));
    } catch (_) {
      navigateToHash(buildHash('locations'));
    }
  };

  const handleLocationSelect = async (locOrId) => {
    const locId = typeof locOrId === 'object' && locOrId !== null ? locOrId.id : locOrId;
    setSelectedLocation(locId);
    if (!locId) {
      if (currentFolderId) {
        handleFolderSelect(currentFolderId);
      } else {
        navigateToHash(buildHash('locations'));
      }
      return;
    }
    try {
      const loc = typeof locOrId === 'object' && locOrId !== null ? locOrId : await db.locations.get(locId);
      const name = loc ? loc.name : null;
      navigateToHash(buildHash('locations', { type: 'item', name }));
    } catch (_) {
      navigateToHash(buildHash('locations'));
    }
  };

  const handleCollectionSelect = async (colOrId) => {
    if (!colOrId) {
      setSelectedCol(null);
      navigateToHash(buildHash('collections'));
      return;
    }
    const col = typeof colOrId === 'object' ? colOrId : await db.collections.get(colOrId);
    setSelectedCol(col);
    if (col && col.name) {
      navigateToHash(buildHash('collections', { name: col.name }));
    } else {
      navigateToHash(buildHash('collections'));
    }
  };

  const handleTripSelect = async (tripOrId) => {
    if (!tripOrId) {
      setSelectedTripId(null);
      navigateToHash(buildHash('trips'));
      return;
    }
    const trip = typeof tripOrId === 'object' ? tripOrId : await db.trips.get(tripOrId);
    if (trip) {
      setSelectedTripId(trip.id);
      if (trip.name) {
        navigateToHash(buildHash('trips', { name: trip.name }));
      } else {
        navigateToHash(buildHash('trips'));
      }
    } else {
      setSelectedTripId(null);
      navigateToHash(buildHash('trips'));
    }
  };

  const handleOpenTripFromHome = async (tripId) => {
    setActiveMode('planning');
    setActiveTab('trips');
    await handleTripSelect(tripId);
  };

  const handleOpenTripTabFromHome = async (tripId, subTab = 'itinerary') => {
    setInitialTripSubTab(subTab || 'itinerary');
    setActiveMode('planning');
    setActiveTab('trips');
    await handleTripSelect(tripId);
  };

  const handleOpenAtlasCountryFromHome = (iso2) => {
    setInitialAtlasCountry(iso2 || null);
    setActiveMode('planning');
    handleTabSelect('atlas');
  };

  const handleLaunchTripWizardFromHome = (wizardReq) => {
    setInitialTripWizardReq({ ...wizardReq, ts: Date.now() });
    setActiveMode('planning');
    setSelectedTripId(null);
    handleTabSelect('trips');
  };

  const handleLaunchNewTripFromHome = () => {
    setLaunchNewTripSignal((n) => n + 1);
    setActiveMode('planning');
    setSelectedTripId(null);
    handleTabSelect('trips');
  };

  const handleAskAiFromPalette = (query, mode = 'auto') => {
    setInitialHomeAiQuery({ query, mode, ts: Date.now() });
    setActiveMode('planning');
    handleTabSelect('home');
  };

  const handleLogExpenseFromPalette = () => {
    const tripsList = navAttentionData?.trips || [];
    const todayIso = new Date().toISOString().slice(0, 10);
    const activePinned = tripsList.find((t) => {
      if (!t || t.visited === 1) return false;
      try {
        const parsed = typeof t.notes === 'string' ? JSON.parse(t.notes) : t.notes;
        return parsed?.isActive === true;
      } catch {
        return false;
      }
    });
    const ongoing = tripsList.find((t) => t && t.visited !== 1 && t.start_date && t.start_date <= todayIso && (t.end_date || t.start_date) >= todayIso);
    const upcoming = tripsList
      .filter((t) => t && t.visited !== 1 && t.start_date && t.start_date > todayIso)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
    const targetTrip = activePinned || ongoing || upcoming || tripsList[0] || null;
    if (targetTrip) {
      handleOpenTripTabFromHome(targetTrip.id, 'budget');
    } else {
      handleTabSelect('trips');
    }
  };

  // Centralized global Cmd+K / Ctrl+K shortcut in Planning Mode (disabled inside Trip Mode)
  useEffect(() => {
    if (!user) return undefined;
    const onGlobalKeyDown = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
      if (activeModeRef.current === 'trip') return;
      e.preventDefault();
      if (showCommandPalette) {
        setShowCommandPalette(false);
        return;
      }
      if (
        showNotificationsModal ||
        showWhatsNewModal ||
        showAiImport ||
        showAiReview ||
        showAccountModal ||
        showFeedbackModal ||
        showReauthModal ||
        showImmichProgressModal
      ) {
        return;
      }
      if (
        activeModeRef.current === 'planning' &&
        activeTabRef.current === 'home' &&
        document.querySelector('.tb-home-search-input')
      ) {
        window.dispatchEvent(new CustomEvent('tb_focus_home_search'));
        return;
      }
      setShowCommandPalette(true);
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [
    user,
    showCommandPalette,
    showNotificationsModal,
    showWhatsNewModal,
    showAiImport,
    showAiReview,
    showAccountModal,
    showFeedbackModal,
    showReauthModal,
    showImmichProgressModal
  ]);

  const handleOpenLocationFromHome = async (locId, isFolder = false) => {
    setActiveMode('planning');
    setActiveTab('locations');
    if (isFolder) {
      setSelectedLocation(null);
      await handleFolderSelect(locId);
    } else {
      await handleLocationSelect(locId);
    }
  };

  const handleOpenCollectionFromHome = async (col) => {
    setActiveMode('planning');
    setActiveTab('collections');
    await handleCollectionSelect(col);
  };

  const handleNavigateToLocationFromCollection = async (locId, colId) => {
    setSelectedLocation(locId);
    setReturnToCollectionId(colId);
    setActiveTab('locations');
    try {
      const loc = await db.locations.get(locId);
      const name = loc ? loc.name : null;
      navigateToHash(buildHash('locations', { type: 'item', name }));
    } catch (_) {
      navigateToHash(buildHash('locations'));
    }
  };

  const handleReturnToCollection = async () => {
    const colId = returnToCollectionId;
    setReturnToCollectionId(null);
    setSelectedLocation(null);
    setActiveTab('collections');
    if (colId) {
      try {
        const col = await db.collections.get(colId);
        if (col && col.name) {
          navigateToHash(buildHash('collections', { name: col.name }));
          return;
        }
      } catch (_) {}
    }
    navigateToHash(buildHash('collections'));
  };

  useEffect(() => {
    const applyTheme = (currentTheme) => {
      if (currentTheme === 'light') {
        document.body.classList.add('light-theme');
      } else if (currentTheme === 'dark') {
        document.body.classList.remove('light-theme');
      } else {
        const isSystemLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
        if (isSystemLight) {
          document.body.classList.add('light-theme');
        } else {
          document.body.classList.remove('light-theme');
        }
      }
    };

    applyTheme(theme);
    localStorage.setItem('tb_theme', theme);

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
      const handler = (e) => {
        if (e.matches) {
          document.body.classList.add('light-theme');
        } else {
          document.body.classList.remove('light-theme');
        }
      };
      mediaQuery.addEventListener('change', handler);
      return () => mediaQuery.removeEventListener('change', handler);
    }
  }, [theme]);

  const pendingImports = useLiveQuery(
    () => db.ai_imports ? db.ai_imports.where('status').equals('pending').toArray() : Promise.resolve([]),
    [], []
  );
  const pendingCount = pendingImports?.length || 0;

  const hasReconciledRef = useRef(false);

  // One-shot startup background cover photo reconciler (never keeps permanent root useLiveQuery subscriptions)
  useEffect(() => {
    if (hasReconciledRef.current || !user?.token || syncStatus !== 'synced') return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || hasReconciledRef.current) return;
      try {
        const [locs, photos] = await Promise.all([
          db.locations ? db.locations.toArray() : Promise.resolve([]),
          db.entity_photos ? db.entity_photos.toArray() : Promise.resolve([])
        ]);
        if (!cancelled && locs.length > 0) {
          hasReconciledRef.current = true;
          reconcileMissingFolderCovers(locs, photos || [], user.token);
        }
      } catch (_) {}
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user?.token, syncStatus]);

  // Keep publicShareToken synced with URL hash navigation (e.g. clicking back/forward or opening #/share/:token)
  useEffect(() => {
    const onHash = () => {
      const next = parseRoute().shareToken || null;
      setPublicShareToken((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // 1. Preload initial landing route chunk & start background sync strictly after first paint
  const bootSyncStartedRef = useRef(false);
  useEffect(() => {
    if (publicShareToken || !user?.token) return undefined;

    // Immediately warm the landing route chunk to eliminate entry->route waterfall
    if (activeMode === 'trip') {
      loadTripMode();
    } else if (activeTab === 'home') {
      loadHomePage();
    } else if (activeTab === 'trips') {
      loadTripPlanning();
    } else if (activeTab === 'atlas') {
      loadAtlasView();
    } else if (activeTab === 'locations') {
      loadLocations();
    } else if (activeTab === 'collections') {
      loadCollections();
    }

    if (bootSyncStartedRef.current) return undefined;
    const cancelDeferred = schedulePostPaint(() => {
      if (bootSyncStartedRef.current) return;
      bootSyncStartedRef.current = true;
      initSync(user.token);
    });
    return cancelDeferred;
  }, [user?.token]);

  useEffect(() => {
    const handleAuthExpired = () => {
      console.warn('[Auth Event] Received tb_auth_expired event.');
      setShowReauthModal(true);
    };

    const handleTokenRefreshed = (e) => {
      const newToken = e.detail?.token;
      if (newToken) {
        setUser(prev => prev ? { ...prev, token: newToken } : prev);
      }
    };

    window.addEventListener('tb_auth_expired', handleAuthExpired);
    window.addEventListener('tb_token_refreshed', handleTokenRefreshed);

    return () => {
      window.removeEventListener('tb_auth_expired', handleAuthExpired);
      window.removeEventListener('tb_token_refreshed', handleTokenRefreshed);
    };
  }, []);

  const configFetchInFlightRef = useRef(false);
  const lastConfigFetchAtRef = useRef(0);

  const fetchUserConfig = async (token, { force = false } = {}) => {
    if (!token) return;
    const now = Date.now();
    if (!force && (configFetchInFlightRef.current || now - lastConfigFetchAtRef.current < 2000)) {
      return;
    }
    configFetchInFlightRef.current = true;
    lastConfigFetchAtRef.current = now;
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const refreshedToken = res.headers?.get('X-Refreshed-Token');
      if (refreshedToken) {
        localStorage.setItem('tb_token', refreshedToken);
        setUser(prev => (prev && prev.token !== refreshedToken ? { ...prev, token: refreshedToken } : prev));
      }

      if (res.status === 401 || res.status === 403) {
        console.warn('[Auth] Stale or invalid session token. Prompting for re-authentication...');
        setShowReauthModal(true);
        return;
      }

      if (res.ok) {
        const data = await res.json();
        if (data) {
          if (data.isAdmin !== undefined) {
            setUser(prev => {
              if (!prev) return prev;
              const next = {
                ...prev,
                isAdmin: data.isAdmin,
                profilePicture: data.profilePicture !== undefined ? data.profilePicture : prev.profilePicture,
                displayName: data.displayName !== undefined ? data.displayName : prev.displayName,
                immichPersonId: data.immichPersonId !== undefined ? data.immichPersonId : prev.immichPersonId,
                immichPersonName: data.immichPersonName !== undefined ? data.immichPersonName : prev.immichPersonName,
                email: data.email !== undefined ? data.email : prev.email,
                emailNotificationsEnabled: data.emailNotificationsEnabled !== undefined ? data.emailNotificationsEnabled : prev.emailNotificationsEnabled,
                tripReminderDays: data.tripReminderDays !== undefined ? data.tripReminderDays : prev.tripReminderDays,
                smtpEnabled: data.smtpEnabled !== undefined ? data.smtpEnabled : prev.smtpEnabled
              };
              const unchanged =
                next.isAdmin === prev.isAdmin &&
                next.profilePicture === prev.profilePicture &&
                next.displayName === prev.displayName &&
                next.immichPersonId === prev.immichPersonId &&
                next.immichPersonName === prev.immichPersonName &&
                next.email === prev.email &&
                next.emailNotificationsEnabled === prev.emailNotificationsEnabled &&
                next.tripReminderDays === prev.tripReminderDays &&
                next.smtpEnabled === prev.smtpEnabled;
              return unchanged ? prev : next;
            });
            const isTrustedSession = Boolean(localStorage.getItem('tb_token'));
            if (isTrustedSession) {
              localStorage.setItem('tb_isAdmin', data.isAdmin ? '1' : '0');
              if (data.profilePicture) localStorage.setItem('tb_profilePicture', data.profilePicture);
              if (data.displayName) localStorage.setItem('tb_displayName', data.displayName);
              if (data.immichPersonId) localStorage.setItem('tb_immichPersonId', data.immichPersonId);
              if (data.immichPersonName) localStorage.setItem('tb_immichPersonName', data.immichPersonName);
              if (data.email !== undefined) localStorage.setItem('tb_email', data.email || '');
            } else {
              sessionStorage.setItem('tb_session_isAdmin', data.isAdmin ? '1' : '0');
              if (data.profilePicture) sessionStorage.setItem('tb_session_profilePicture', data.profilePicture);
              if (data.displayName) sessionStorage.setItem('tb_session_displayName', data.displayName);
              if (data.immichPersonId) sessionStorage.setItem('tb_session_immichPersonId', data.immichPersonId);
              if (data.immichPersonName) sessionStorage.setItem('tb_session_immichPersonName', data.immichPersonName);
              if (data.email !== undefined) sessionStorage.setItem('tb_session_email', data.email || '');
            }
          }
          if (data.config) {
            if (data.config.default_landing_page) {
              localStorage.setItem('tb_default_landing_page', data.config.default_landing_page);
              if (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/') {
                setActiveTab((prevTab) => (prevTab === data.config.default_landing_page ? prevTab : data.config.default_landing_page));
              }
            }
            if (data.config.atlas_include_owntracks !== undefined && data.config.atlas_include_owntracks !== null) {
              localStorage.setItem('tb_atlas_include_owntracks', data.config.atlas_include_owntracks ? '1' : '0');
            }
            if (data.config.weather_enabled !== undefined || data.config.temp_unit) {
              setWeatherPrefs({
                enabled: data.config.weather_enabled !== undefined && data.config.weather_enabled !== null ? data.config.weather_enabled !== 0 : undefined,
                unit: data.config.temp_unit || undefined
              });
            }
            if (data.config.dismissed_notifications !== undefined && data.config.dismissed_notifications !== null) {
              setAttentionDismissals((prevMap) => {
                const syncedMap = syncAttentionDismissalsFromServer(data.id || user?.userId, data.config.dismissed_notifications);
                return JSON.stringify(prevMap) === JSON.stringify(syncedMap) ? prevMap : syncedMap;
              });
            }
            if (data.config.last_seen_version !== undefined && data.config.last_seen_version !== null) {
              localStorage.setItem('tb_last_seen_version', data.config.last_seen_version);
              if (data.config.last_seen_version !== APP_VERSION && isSignificantUpdate(data.config.last_seen_version, APP_VERSION)) {
                setHasUpdateNotification(true);
              } else {
                setHasUpdateNotification(false);
              }
            }
            if (data.config.ai_settings !== undefined) {
              const configured = checkAiSettingsConfigured(data.config.ai_settings);
              setAiConfigured(configured);
              try {
                localStorage.setItem('tb_ai_configured', configured ? '1' : '0');
              } catch (_) {}
              if (data.config.ai_settings) {
                try {
                  const aiOpts = JSON.parse(data.config.ai_settings);
                  if (aiOpts.activeMode && aiOpts.activeMode !== activeMode) {
                    setActiveMode(aiOpts.activeMode);
                  }
                } catch (e) {
                  console.error('Failed to parse ai_settings in App.jsx:', e);
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('Failed to fetch user config (offline or network error):', err);
    } finally {
      configFetchInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (!user?.token) return undefined;
    return schedulePostPaint(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        fetchUserConfig(user.token);
      }
    });
  }, [user?.token]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && user?.token) {
        fetchUserConfig(user.token);
      }
    };
    window.addEventListener('visibilitychange', handleVisibility);
    return () => window.removeEventListener('visibilitychange', handleVisibility);
  }, [user?.token]);

  const handleToggleMode = async (mode) => {
    setActiveMode(mode);
    if (!user?.token) return;

    try {
      const configRes = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      if (configRes.ok) {
        const configData = await configRes.json();
        const current = configData.config || {};
        
        let aiOpts = {};
        try {
          aiOpts = JSON.parse(current.ai_settings || '{}');
        } catch (e) {}
        
        aiOpts.activeMode = mode;
        
        const payload = {
          immich_url: current.immich_url || '',
          immich_key: current.immich_key || '',
          immich_alt_url: current.immich_alt_url || '',
          base_currency: current.base_currency || 'USD',
          ai_settings: JSON.stringify(aiOpts)
        };

        await fetch('/api/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${user.token}`
          },
          body: JSON.stringify(payload)
        });
      }
    } catch (err) {
      console.error('Failed to sync activeMode to backend:', err);
    }
  };

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (userMenuOpen && !e.target.closest('.user-menu-container')) {
        setUserMenuOpen(false);
      }
      if (importDropdownOpen && !e.target.closest('.import-menu-container')) {
        setImportDropdownOpen(false);
      }
      if (mobileMenuOpen && !e.target.closest('.mobile-profile-container')) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [userMenuOpen, mobileMenuOpen, importDropdownOpen]);

  const initSync = (token) => {
    const getFreshToken = () => localStorage.getItem('tb_token') || sessionStorage.getItem('tb_session_token') || token;
    registerSyncStatusListener((status) => {
      setSyncStatus(status);
      if (status === 'synced') {
        fetchUserConfig(getFreshToken());
      }
    });
    // Start background sync hooks
    initSyncManager(getFreshToken);
  };

  const handleLoginSuccess = async (data, trustDevice) => {
    if (trustDevice) {
      localStorage.setItem('tb_token', data.token);
      localStorage.setItem('tb_username', data.username);
      localStorage.setItem('tb_userId', data.userId);
      localStorage.setItem('tb_isAdmin', data.isAdmin ? '1' : '0');
      if (data.owntracksKey) {
        localStorage.setItem('tb_owntracksKey', data.owntracksKey);
      }
      if (data.profilePicture) {
        localStorage.setItem('tb_profilePicture', data.profilePicture);
      }
      if (data.displayName) localStorage.setItem('tb_displayName', data.displayName);
      if (data.immichPersonId) localStorage.setItem('tb_immichPersonId', data.immichPersonId);
      if (data.immichPersonName) localStorage.setItem('tb_immichPersonName', data.immichPersonName);
      if (data.email !== undefined) localStorage.setItem('tb_email', data.email || '');
    } else {
      // Keep session strictly tab-scoped in sessionStorage (survives offline refresh, clears on tab close)
      sessionStorage.setItem('tb_session_token', data.token);
      if (data.username) sessionStorage.setItem('tb_session_username', data.username);
      if (data.userId) sessionStorage.setItem('tb_session_userId', String(data.userId));
      sessionStorage.setItem('tb_session_isAdmin', data.isAdmin ? '1' : '0');
      if (data.owntracksKey) sessionStorage.setItem('tb_session_owntracksKey', data.owntracksKey);
      if (data.profilePicture) sessionStorage.setItem('tb_session_profilePicture', data.profilePicture);
      if (data.displayName) sessionStorage.setItem('tb_session_displayName', data.displayName);
      if (data.immichPersonId) sessionStorage.setItem('tb_session_immichPersonId', data.immichPersonId);
      if (data.immichPersonName) sessionStorage.setItem('tb_session_immichPersonName', data.immichPersonName);
      if (data.email !== undefined) sessionStorage.setItem('tb_session_email', data.email || '');
    }

    if (data.isNewUser) {
      localStorage.removeItem(`tb_tour_completed_${data.userId}`);
      localStorage.removeItem(`tb_checklist_dismissed_${data.userId}`);
      localStorage.removeItem(`tb_checklist_collapsed_${data.userId}`);
      localStorage.removeItem('tb_tour_completed');
      localStorage.removeItem('tb_checklist_dismissed');
      setShowOnboardingChecklist(true);
      setTimeout(() => setShowOnboardingTour(true), 600);
    }

    setUser(data);
    
    // Sync status manager
    initSync(data.token);

    // Initial database pull from server
    setSyncStatus('syncing');
    await populateLocalDb(data.token);
    setSyncStatus('synced');
  };

  const handleReauthSuccess = async (data) => {
    localStorage.setItem('tb_token', data.token);
    localStorage.setItem('tb_username', data.username);
    localStorage.setItem('tb_userId', data.userId);
    localStorage.setItem('tb_isAdmin', data.isAdmin ? '1' : '0');
    if (data.owntracksKey) {
      localStorage.setItem('tb_owntracksKey', data.owntracksKey);
    }
    if (data.profilePicture) {
      localStorage.setItem('tb_profilePicture', data.profilePicture);
    }
    if (data.displayName) localStorage.setItem('tb_displayName', data.displayName);
    if (data.immichPersonId) localStorage.setItem('tb_immichPersonId', data.immichPersonId);
    if (data.immichPersonName) localStorage.setItem('tb_immichPersonName', data.immichPersonName);

    setUser(data);
    setShowReauthModal(false);

    // Sync status manager
    initSync(data.token);

    // Resume database sync
    setSyncStatus('syncing');
    try {
      await populateLocalDb(data.token);
      setSyncStatus('synced');
    } catch (err) {
      console.warn('Post-reauth sync error:', err);
    }
  };

  const handleLogout = async () => {
    disconnectWebSocket();
    bootSyncStartedRef.current = false;
    localStorage.removeItem('tb_token');
    localStorage.removeItem('tb_username');
    localStorage.removeItem('tb_userId');
    localStorage.removeItem('tb_isAdmin');
    localStorage.removeItem('tb_owntracksKey');
    localStorage.removeItem('tb_profilePicture');
    localStorage.removeItem('tb_displayName');
    localStorage.removeItem('tb_immichPersonId');
    localStorage.removeItem('tb_immichPersonName');
    localStorage.removeItem('tb_email');
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith('tb_home_summary_v1_')) {
          localStorage.removeItem(key);
        }
      }
    } catch (_) {}
    sessionStorage.removeItem('tb_session_token');
    sessionStorage.removeItem('tb_session_username');
    sessionStorage.removeItem('tb_session_userId');
    sessionStorage.removeItem('tb_session_isAdmin');
    sessionStorage.removeItem('tb_session_owntracksKey');
    sessionStorage.removeItem('tb_session_profilePicture');
    sessionStorage.removeItem('tb_session_displayName');
    sessionStorage.removeItem('tb_session_immichPersonId');
    sessionStorage.removeItem('tb_session_immichPersonName');
    sessionStorage.removeItem('tb_session_email');
    
    await clearLocalDb();
    setUser(null);
    setActiveMode('planning');
    setActiveTab(getDefaultLandingTab());
  };

  const handleProfileUpdated = (updated) => {
    setUser(prev => {
      if (!prev) return prev;
      if (typeof updated === 'string') {
        localStorage.setItem('tb_profilePicture', updated);
        return { ...prev, profilePicture: updated };
      }
      if (updated && typeof updated === 'object') {
        if (updated.profilePicture) localStorage.setItem('tb_profilePicture', updated.profilePicture);
        if (updated.displayName !== undefined) localStorage.setItem('tb_displayName', updated.displayName || '');
        if (updated.immichPersonId !== undefined) localStorage.setItem('tb_immichPersonId', updated.immichPersonId || '');
        if (updated.immichPersonName !== undefined) localStorage.setItem('tb_immichPersonName', updated.immichPersonName || '');
        if (updated.email !== undefined) localStorage.setItem('tb_email', updated.email || '');
        return {
          ...prev,
          profilePicture: updated.profilePicture !== undefined ? updated.profilePicture : prev.profilePicture,
          displayName: updated.displayName !== undefined ? updated.displayName : prev.displayName,
          immichPersonId: updated.immichPersonId !== undefined ? updated.immichPersonId : prev.immichPersonId,
          immichPersonName: updated.immichPersonName !== undefined ? updated.immichPersonName : prev.immichPersonName,
          email: updated.email !== undefined ? updated.email : prev.email,
          emailNotificationsEnabled: updated.emailNotificationsEnabled !== undefined ? updated.emailNotificationsEnabled : prev.emailNotificationsEnabled,
          tripReminderDays: updated.tripReminderDays !== undefined ? updated.tripReminderDays : prev.tripReminderDays
        };
      }
      return prev;
    });
  };

  // Pull-to-refresh event handlers
  const handleTouchStart = (e) => {
    if (
      showCommandPalette ||
      showNotificationsModal ||
      showWhatsNewModal ||
      showFeedbackModal ||
      showAccountModal ||
      showReauthModal ||
      showAiImport ||
      showAiReview ||
      showImmichProgressModal ||
      e.target?.closest?.('.login-card, .modal-overlay, .modal-backdrop, dialog, [role="dialog"]')
    ) {
      return;
    }
    if (document.documentElement.scrollTop === 0) {
      setStartY(e.touches[0].clientY);
      setPulling(true);
    }
  };

  const handleTouchMove = (e) => {
    if (!pulling) return;
    const y = e.touches[0].clientY;
    const diff = y - startY;
    if (diff > 0) {
      // Limit pulling displacement
      if (diff < 120) {
        setCurrentY(diff);
      }
    } else {
      setPulling(false);
    }
  };

  const handleTouchEnd = async () => {
    if (!pulling) return;
    setPulling(false);
    if (currentY > 70 && !refreshing) {
      setRefreshing(true);
      console.log('[Pull to Refresh] Syncing database...');
      try {
        await performSync(user?.token);
        await new Promise(r => setTimeout(r, 1000));
      } catch (err) {
        console.error(err);
      } finally {
        setRefreshing(false);
      }
    }
    setCurrentY(0);
  };

  if (publicShareToken) {
    const isLightResolved =
      theme === 'light' ||
      (theme === 'system' && typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches);
    return (
      <ChunkErrorBoundary>
        <Suspense fallback={<RouteSkeleton />}>
          <PublicTripView
            shareToken={publicShareToken}
            isAuthenticated={Boolean(user)}
            onBackToApp={() => {
              const target = getDefaultLandingTab();
              setPublicShareToken(null);
              setActiveTab(target);
              navigateToHash(buildHash(target));
            }}
            resolvedIsLightTheme={isLightResolved}
            onToggleTheme={() => setTheme(isLightResolved ? 'dark' : 'light')}
          />
        </Suspense>
      </ChunkErrorBoundary>
    );
  }

  if (!user) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="app-shell" onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}>
      {/* Pull-to-refresh spinner */}
      {(currentY > 0 || refreshing) && (
        <div style={{
          position: 'fixed',
          top: `${Math.min(currentY - 40, 40)}px`,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 99999,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-glass)',
          borderRadius: '50%',
          width: '40px',
          height: '40px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
          transition: refreshing ? 'top 0.2s ease' : 'none'
        }}>
          <RefreshCw size={18} className={refreshing ? "sync-spinner" : ""} style={{ transform: `rotate(${currentY * 3}deg)`, color: 'var(--accent-primary)' }} />
        </div>
      )}
      {/* Universal Header */}
      <header className="app-header">
        <div 
          className="brand" 
          onClick={() => { setActiveMode('planning'); handleTabSelect(getDefaultLandingTab()); }}
          style={{ cursor: 'pointer' }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveMode('planning');
              handleTabSelect(getDefaultLandingTab());
            }
          }}
        >
          <img 
            src={theme === 'light' || (theme === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? '/logo-light.png' : '/logo-dark.png'} 
            alt="TravelBuff" 
            style={{ height: '32px', display: 'block', objectFit: 'contain' }}
          />
        </div>

        {/* Streamlined Top PWA Navbar (5 Primary Tabs — Planning Mode, hidden on mobile) */}
        {activeMode === 'planning' && (
          <nav className="header-nav no-print" aria-label="Primary">
            <button
              id="tour-nav-home"
              type="button"
              className={`nav-link ${activeTab === 'home' ? 'active' : ''}`}
              aria-current={activeTab === 'home' ? 'page' : undefined}
              onPointerEnter={loadHomePage}
              onFocus={loadHomePage}
              onClick={() => handleTabSelect('home')}
            >
              <Home size={18} aria-hidden="true" />
              <span>Home</span>
            </button>
            <button
              id="tour-nav-atlas"
              type="button"
              className={`nav-link ${activeTab === 'atlas' ? 'active' : ''}`}
              aria-current={activeTab === 'atlas' ? 'page' : undefined}
              onPointerEnter={loadAtlasView}
              onFocus={loadAtlasView}
              onClick={() => handleTabSelect('atlas')}
            >
              <Globe size={18} aria-hidden="true" />
              <span>Atlas</span>
            </button>
            <button
              id="tour-nav-trips"
              type="button"
              className={`nav-link ${activeTab === 'trips' ? 'active' : ''}`}
              aria-current={activeTab === 'trips' ? 'page' : undefined}
              onPointerEnter={loadTripPlanning}
              onFocus={loadTripPlanning}
              onClick={() => handleTabSelect('trips')}
            >
              <ClipboardList size={18} aria-hidden="true" />
              <span>Trips</span>
            </button>
            <button
              id="tour-nav-locations"
              type="button"
              className={`nav-link ${activeTab === 'locations' ? 'active' : ''}`}
              aria-current={activeTab === 'locations' ? 'page' : undefined}
              onPointerEnter={loadLocations}
              onFocus={loadLocations}
              onClick={() => { handleTabSelect('locations'); setSelectedLocation(null); setCurrentFolderId(null); }}
            >
              <MapPin size={18} aria-hidden="true" />
              <span>Locations</span>
            </button>
            <button
              id="tour-nav-collections"
              type="button"
              className={`nav-link ${activeTab === 'collections' ? 'active' : ''}`}
              aria-current={activeTab === 'collections' ? 'page' : undefined}
              onPointerEnter={loadCollections}
              onFocus={loadCollections}
              onClick={() => { handleTabSelect('collections'); setSelectedCol(null); }}
            >
              <Compass size={18} aria-hidden="true" />
              <span>Collections</span>
            </button>
          </nav>
        )}

        <div className="header-controls">
          {/* Planning-Mode Global Cmd+K / Ctrl+K Command Palette Trigger (hidden in Trip Mode) */}
          {activeMode === 'planning' && (
            <button
              type="button"
              className="tb-cmdk-trigger no-print"
              onPointerEnter={loadCommandPalette}
              onFocus={loadCommandPalette}
              onClick={() => {
                if (
                  activeTab === 'home' &&
                  document.querySelector('.tb-home-search-input')
                ) {
                  window.dispatchEvent(new CustomEvent('tb_focus_home_search'));
                } else {
                  setShowCommandPalette(true);
                }
              }}
              aria-label={`Search or run command (${isMacOs() ? 'Command+K' : 'Ctrl+K'})`}
              title={`Search or run command (${isMacOs() ? '⌘K' : 'Ctrl+K'})`}
            >
              <Search size={15} aria-hidden="true" />
              <span className="tb-cmdk-trigger-label">Search</span>
              <kbd className="tb-cmdk-trigger-kbd" aria-hidden="true">{isMacOs() ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
          )}

          {/* Immich Task Queue Header Indicator */}
          {immichQueueState.status !== 'idle' && (
            <div 
              onClick={() => setShowImmichProgressModal(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                height: '32px',
                padding: '0 10px',
                borderRadius: '16px',
                cursor: 'pointer',
                fontSize: '0.78rem',
                fontWeight: 600,
                background: immichQueueState.status === 'completed' ? 'rgba(74, 222, 128, 0.15)' : 'rgba(99, 102, 241, 0.15)',
                border: immichQueueState.status === 'completed' ? '1px solid rgba(74, 222, 128, 0.4)' : '1px solid rgba(99, 102, 241, 0.4)',
                color: immichQueueState.status === 'completed' ? 'var(--success)' : 'var(--accent-primary-hover)',
                backdropFilter: 'blur(8px)',
                transition: 'all 0.2s ease',
                userSelect: 'none'
              }}
              title={immichQueueState.status === 'completed' ? "Immich import finished. Click to review summary." : `Enriching Immich locations: ${immichQueueState.completed}/${immichQueueState.total}. Click to view progress.`}
            >
              {immichQueueState.status === 'completed' ? (
                <>
                  <span style={{ fontSize: '13px' }}>✨</span>
                  <span>Immich Done</span>
                </>
              ) : (
                <>
                  <RefreshCw size={13} className="sync-spinner" style={{ color: 'var(--accent-primary)' }} />
                  <span>Immich ({immichQueueState.completed}/{immichQueueState.total})</span>
                </>
              )}
            </div>
          )}

          {/* Option 2A Background Update Ready Pill */}
          {swUpdateReady && (
            <button
              type="button"
              className="tb-sw-update-pill no-print"
              onClick={() => window.location.reload()}
              title="A new version of TravelBuff is cached and ready"
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Update ready · Reload</span>
            </button>
          )}

          {/* Quiet Sync Status Indicator with Instant Hover/Focus Tooltip */}
          <div className="tb-sync-tooltip-wrap">
            <div
              className={`sync-badge ${displaySyncStatus} ${displaySyncStatus === 'synced' ? 'is-dot-only' : ''}`}
              tabIndex={0}
              aria-describedby="tb-sync-tooltip"
              aria-label={`Sync status: ${displaySyncStatus}`}
            >
              {displaySyncStatus === 'synced' && <span className="sync-status-dot" aria-hidden="true" />}
              {displaySyncStatus === 'syncing' && (
                <>
                  <RefreshCw size={13} className="sync-spinner" aria-hidden="true" />
                  <span className="sync-text">Syncing</span>
                </>
              )}
              {displaySyncStatus === 'offline' && (
                <>
                  <Cloud size={13} aria-hidden="true" />
                  <span className="sync-text">Offline</span>
                </>
              )}
              {displaySyncStatus === 'error' && (
                <>
                  <CloudLightning size={13} aria-hidden="true" />
                  <span className="sync-text">Sync Error</span>
                </>
              )}
            </div>
            <span id="tb-sync-tooltip" role="tooltip" className="tb-sync-tooltip">
              {displaySyncStatus === 'synced'
                ? 'Synced · All changes saved'
                : displaySyncStatus === 'syncing'
                ? 'Syncing changes with server...'
                : displaySyncStatus === 'offline'
                ? 'Offline · Trip Mode stays available locally'
                : 'Sync error · Retry when back online'}
            </span>
          </div>

          {/* Global Needs Attention Notification Bell Popover */}
          {activeMode === 'planning' && (
            <div className="tb-bell-wrap no-print" ref={attentionBellRef}>
              <button
                type="button"
                className={`tb-bell-btn ${attentionBellOpen ? 'is-open' : ''}`}
                onClick={() => setAttentionBellOpen((prev) => !prev)}
                aria-expanded={attentionBellOpen}
                aria-label={`Trip notifications (${globalTotalAttentionCount} pending)`}
                title="Needs Attention"
              >
                <Bell size={16} aria-hidden="true" />
                {globalTotalAttentionCount > 0 && (
                  <span className="tb-bell-badge" aria-hidden="true">
                    {globalTotalAttentionCount > 9 ? '9+' : globalTotalAttentionCount}
                  </span>
                )}
              </button>

              {attentionBellOpen && (
                <div className="tb-bell-popover" role="region" aria-label="Needs Attention inbox">
                  <div className="tb-bell-popover-head">
                    <div className="tb-attention-title-wrap">
                      <strong>Needs Attention</strong>
                      {globalTotalAttentionCount > 0 ? (
                        <span className="tb-attention-count-pill">{globalTotalAttentionCount}</span>
                      ) : (
                        <span className="tb-attention-all-clear">
                          <CheckCircle2 size={13} aria-hidden="true" /> All clear
                        </span>
                      )}
                    </div>
                    {(globalTotalAttentionCount > 0 || globalHiddenAttentionItems.length > 0) && (
                      <button
                        type="button"
                        className="tb-attention-view-all-btn"
                        onPointerEnter={loadNotificationsModal}
                        onFocus={loadNotificationsModal}
                        onClick={() => {
                          setAttentionBellOpen(false);
                          setShowNotificationsModal(true);
                        }}
                      >
                        View all
                      </button>
                    )}
                  </div>

                  {globalAttentionItems.length > 0 ? (
                    <div className="tb-bell-popover-list">
                      {globalAttentionItems.map((item) => {
                        const snoozeOpen = bellSnoozeOpenId === item.id;
                        return (
                          <div key={item.id} className="tb-attention-item-wrap">
                            <div className="tb-attention-row is-compact">
                              <div className="tb-attention-row-main">
                                <span className={`tb-attention-dot is-${item.tone || 'violet'}`} aria-hidden="true" />
                                <div className="tb-attention-body">
                                  <strong>{item.title}</strong>
                                  {item.subtitle && <span>{item.subtitle}</span>}
                                </div>
                              </div>
                              <div className="tb-attention-actions">
                                {item.kind === 'owntracks_checkin' ? (
                                  <button
                                    type="button"
                                    className="tb-attention-cta is-emerald"
                                    disabled={bellMarkingCheckinId === item.placeId}
                                    onClick={async () => {
                                      setBellMarkingCheckinId(item.placeId);
                                      try {
                                        await markPlaceVisitedFromInbox(item.placeId, item.locationId);
                                        setOwnTracksCheckinItems((prev) =>
                                          prev.filter((c) => String(c.placeId) !== String(item.placeId))
                                        );
                                      } finally {
                                        setBellMarkingCheckinId(null);
                                      }
                                    }}
                                  >
                                    <Check size={11} aria-hidden="true" />
                                    <span>{bellMarkingCheckinId === item.placeId ? '...' : 'Mark Visited'}</span>
                                  </button>
                                ) : item.kind === 'overdue_trip' ? (
                                  <button
                                    type="button"
                                    className="tb-attention-cta is-emerald"
                                    disabled={bellCompletingId === item.tripId}
                                    onClick={async () => {
                                      setBellCompletingId(item.tripId);
                                      try {
                                        await markTripCompletedFromInbox(item.tripId);
                                      } finally {
                                        setBellCompletingId(null);
                                      }
                                    }}
                                  >
                                    <Check size={11} aria-hidden="true" />
                                    <span>{bellCompletingId === item.tripId ? '...' : 'Complete'}</span>
                                  </button>
                                ) : item.kind === 'ai_review' ? (
                                  <button
                                    type="button"
                                    className="tb-attention-cta"
                                    onClick={() => {
                                      setAttentionBellOpen(false);
                                      setShowAiReview(true);
                                    }}
                                  >
                                    Review →
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="tb-attention-cta"
                                    onClick={() => {
                                      setAttentionBellOpen(false);
                                      handleOpenTripTabFromHome(item.tripId, item.targetTab || 'itinerary');
                                    }}
                                  >
                                    {item.actionLabel || 'Open'} →
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className={`tb-attention-icon-btn ${snoozeOpen ? 'is-active' : ''}`}
                                  title="Remind later"
                                  aria-label={`Remind later: ${item.title}`}
                                  aria-expanded={snoozeOpen}
                                  onClick={() => setBellSnoozeOpenId(snoozeOpen ? null : item.id)}
                                >
                                  <Clock size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="tb-attention-icon-btn"
                                  title="Ignore"
                                  aria-label={`Ignore: ${item.title}`}
                                  onClick={() => {
                                    setBellSnoozeOpenId(null);
                                    ignoreAttentionItem(item.id, { userId: user?.userId, token: user?.token });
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
                                      setBellSnoozeOpenId(null);
                                      snoozeAttentionItem(item.id, preset.days, { userId: user?.userId, token: user?.token });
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
                    <p className="tb-bell-empty">
                      No overdue trips or missing itinerary items right now.
                    </p>
                  )}

                  {globalTotalAttentionCount > globalAttentionItems.length && (
                    <button
                      type="button"
                      className="tb-attention-footer-more"
                      onPointerEnter={loadNotificationsModal}
                      onFocus={loadNotificationsModal}
                      onClick={() => {
                        setAttentionBellOpen(false);
                        setShowNotificationsModal(true);
                      }}
                    >
                      View all {globalTotalAttentionCount} notifications →
                    </button>
                  )}

                  {globalHiddenAttentionItems.length > 0 && (
                    <div className="tb-attention-hidden-section">
                      <div className="tb-attention-hidden-head">
                        <button
                          type="button"
                          className="tb-attention-hidden-toggle"
                          aria-expanded={bellShowHidden}
                          onClick={() => setBellShowHidden((prev) => !prev)}
                        >
                          <ChevronDown size={13} className={bellShowHidden ? 'is-rotated' : ''} aria-hidden="true" />
                          <span>Snoozed &amp; Ignored ({globalHiddenAttentionItems.length})</span>
                        </button>
                        {bellShowHidden && globalHiddenAttentionItems.length > 1 && (
                          <button
                            type="button"
                            className="tb-attention-restore-all"
                            onClick={() => {
                              restoreAllAttentionItems({ userId: user?.userId, token: user?.token });
                              setBellShowHidden(false);
                            }}
                          >
                            Restore all
                          </button>
                        )}
                      </div>
                      {bellShowHidden && (
                        <div className="tb-attention-hidden-list">
                          {globalHiddenAttentionItems.map((item) => (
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
                                onClick={() => restoreAttentionItem(item.id, { userId: user?.userId, token: user?.token })}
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
                </div>
              )}
            </div>
          )}

          {/* Single Trip Mode CTA Pill */}
          <button
            id="tour-nav-trip-mode"
            type="button"
            className={`tb-trip-mode-pill ${activeMode === 'trip' ? 'is-active' : ''}`}
            onPointerEnter={loadTripMode}
            onFocus={loadTripMode}
            onClick={() => handleToggleMode(activeMode === 'trip' ? 'planning' : 'trip')}
            title={activeMode === 'trip' ? 'Return to Planning Workspace' : 'Switch to Offline-First Trip Mode'}
          >
            {activeMode === 'trip' ? (
              <>
                <ArrowLeft size={15} aria-hidden="true" />
                <span className="desktop-only-text">Exit Trip Mode</span>
              </>
            ) : (
              <>
                <Map size={15} aria-hidden="true" />
                <span className="desktop-only-text">Trip Mode</span>
              </>
            )}
          </button>

          {/* AI Import Dropdown Button */}
          <div id="tour-nav-import" className="no-print import-menu-container" style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <button 
              className="mode-btn"
              onClick={() => setImportDropdownOpen(!importDropdownOpen)}
              style={{
                height: '36px',
                padding: '0 12px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                background: 'var(--accent-primary)',
                color: '#ffffff',
                border: 'none',
                borderRadius: 'var(--radius-sm)',
                fontWeight: 600,
                cursor: 'pointer'
              }}
              title="Import Content"
            >
              <Sparkles size={16} />
              <span className="desktop-only-text">Import</span>
              <span style={{ fontSize: '0.7rem' }}>▾</span>
            </button>

            {importDropdownOpen && (
              <div 
                style={{
                  position: 'absolute',
                  top: '42px',
                  right: 0,
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: 'var(--radius-sm)',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                  zIndex: 1100,
                  minWidth: '160px',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column'
                }}
              >
                <button
                  type="button"
                  style={{
                    display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px',
                    background: 'none', border: 'none', color: 'var(--text-primary)', cursor: 'pointer',
                    fontSize: '0.85rem', fontWeight: 500, textAlign: 'left'
                  }}
                  onClick={() => {
                    setImportMode('url');
                    setShowAiImport(true);
                    setImportDropdownOpen(false);
                  }}
                  onMouseEnter={(e) => e.target.style.backgroundColor = 'var(--bg-app)'}
                  onMouseLeave={(e) => e.target.style.backgroundColor = 'transparent'}
                >
                  🌐 Import Trip
                </button>
                <button
                  type="button"
                  style={{
                    display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px',
                    background: 'none', border: 'none', color: 'var(--text-primary)', cursor: 'pointer',
                    fontSize: '0.85rem', fontWeight: 500, textAlign: 'left', borderTop: '1px solid var(--border-glass)'
                  }}
                  onClick={() => {
                    setImportMode('document');
                    setShowAiImport(true);
                    setImportDropdownOpen(false);
                  }}
                  onMouseEnter={(e) => e.target.style.backgroundColor = 'var(--bg-app)'}
                  onMouseLeave={(e) => e.target.style.backgroundColor = 'transparent'}
                >
                  📄 Import Document
                </button>
              </div>
            )}
          </div>

          {/* User Profile Dropdown */}
          <div id="tour-user-menu" className="desktop-only-block user-menu-container" style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <button 
              className="no-print"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              style={{
                background: pendingCount > 0 ? 'var(--error)' : 'rgba(255,255,255,0.04)',
                border: '1px solid var(--border-glass)',
                borderRadius: '50%',
                width: '36px', height: '36px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: pendingCount > 0 ? '#fff' : 'var(--text-secondary)',
                position: 'relative'
              }}
            >
              {user.profilePicture ? (
                <img src={user.profilePicture} alt="Avatar" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
              ) : (
                <User size={16} />
              )}
              {pendingCount > 0 ? (
                <div style={{ position: 'absolute', top: '-4px', right: '-4px', width: '12px', height: '12px', background: 'red', borderRadius: '50%', border: '2px solid var(--bg-app)' }} />
              ) : isFeedbackHighlighted ? (
                <div style={{ position: 'absolute', top: '-2px', right: '-2px', width: '9px', height: '9px', background: 'var(--accent-primary)', borderRadius: '50%', border: '2px solid var(--bg-app)' }} title="New feature available in account menu" />
              ) : null}
            </button>

            {userMenuOpen && (
              <div className="user-dropdown no-print" style={{
                position: 'absolute', top: '100%', right: '0', marginTop: '8px', background: 'var(--bg-surface)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '8px 0', minWidth: '220px', zIndex: 9999, boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
              }}>
                <button onClick={() => { setShowAccountModal(true); setUserMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <User size={16} /> Account Details & Profile
                </button>
                <button onClick={() => { handleTabSelect('settings'); setUserMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Settings size={16} /> Settings
                </button>
                <button onClick={() => { handleOpenWhatsNew(); setUserMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={16} style={{ color: 'var(--accent-primary-hover)' }} /> What's New ({APP_VERSION})
                </button>
                <button
                  onClick={() => { setShowFeedbackModal(true); setUserMenuOpen(false); }}
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    background: isFeedbackHighlighted ? 'linear-gradient(90deg, rgba(139, 92, 246, 0.12), transparent)' : 'transparent',
                    border: 'none',
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <MessageSquarePlus size={16} style={{ color: 'var(--accent-primary)' }} />
                  <span>Send Feedback</span>
                  {isFeedbackHighlighted && (
                    <span style={{
                      marginLeft: 'auto',
                      fontSize: '0.62rem',
                      padding: '2px 6px',
                      borderRadius: '10px',
                      background: 'var(--accent-primary)',
                      color: '#ffffff',
                      fontWeight: 700,
                      letterSpacing: '0.5px'
                    }}>
                      NEW
                    </span>
                  )}
                </button>
                <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                <div style={{ padding: '8px 16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Theme Mode</span>
                  <div style={{ display: 'flex', gap: '4px', background: 'rgba(255,255,255,0.04)', padding: '2px', borderRadius: '4px' }}>
                    {['system', 'light', 'dark'].map(t => (
                      <button
                        key={t}
                        onClick={() => setTheme(t)}
                        style={{
                          flex: 1,
                          padding: '4px',
                          fontSize: '0.65rem',
                          background: theme === t ? 'var(--accent-primary)' : 'transparent',
                          color: theme === t ? '#000' : 'var(--text-secondary)',
                          border: 'none',
                          borderRadius: '3px',
                          cursor: 'pointer',
                          textTransform: 'capitalize'
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                <button onClick={() => { handleLogout(); setUserMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--error)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <LogOut size={16} /> Logout
                </button>
                <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                <div 
                  onClick={() => { handleOpenWhatsNew(); setUserMenuOpen(false); }}
                  style={{ padding: '6px 16px', fontSize: '0.68rem', color: 'var(--text-secondary)', textAlign: 'center', opacity: 0.8, cursor: 'pointer' }}
                  title="Click to view release notes"
                >
                  TravelBuff {APP_VERSION}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="app-container">
        {/* App Version Update Notification Banner */}
        {hasUpdateNotification && (
          <div className="no-print" style={{
            background: 'linear-gradient(90deg, rgba(124, 58, 237, 0.9), rgba(59, 130, 246, 0.9))',
            color: '#ffffff',
            padding: '10px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            boxShadow: '0 4px 15px rgba(0, 0, 0, 0.25)',
            fontSize: '0.88rem',
            fontWeight: 500
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={handleOpenWhatsNew}>
              <Sparkles size={16} style={{ color: '#fef08a' }} />
              <span>
                <strong>TravelBuff has been updated to {APP_VERSION}!</strong> <span style={{ textDecoration: 'underline', opacity: 0.95, marginLeft: '4px' }}>Click here to review all updates & changes →</span>
              </span>
            </div>
            <button
              type="button"
              onClick={handleDismissUpdateNotification}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#ffffff',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                opacity: 0.8
              }}
              title="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Connection Offline/Reconnecting Alert Banner */}
        {syncStatus === 'offline' && (
          <div className="offline-banner no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CloudLightning size={16} />
              <span>
                {activeMode === 'trip' 
                  ? 'Trip Mode is active offline. All changes are saved locally and will sync when reconnected.' 
                  : 'Server not connected. Locations & library browsing require network, but your active journey is ready in Trip Mode.'}
              </span>
            </div>
            {activeMode !== 'trip' && (
              <button 
                onClick={() => setActiveMode('trip')}
                style={{
                  background: 'var(--accent-primary, #8b5cf6)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '4px 12px',
                  fontWeight: '600',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Compass size={14} /> Open Trip Mode
              </button>
            )}
          </div>
        )}

        {/* Global Sync Error Alert */}
        {syncStatus === 'error' && (
          <div className="sync-error-banner no-print">
            <span>Sync encountered an issue. Local changes are saved and will retry automatically.</span>
            <button onClick={() => performSync(user?.token)} className="btn-retry">Retry Now</button>
          </div>
        )}

        {/* AI Processing Queue Indicator / Drawer Trigger */}
        {pendingCount > 0 && (
          <div className="ai-queue-floating-pill no-print" onClick={() => setShowAiReview(true)}>
            <Sparkles size={16} className="sparkle-pulse" />
            <span>{pendingCount} AI Import{pendingCount > 1 ? 's' : ''} Ready to Review</span>
          </div>
        )}

          {activeMode === 'planning' && showCommandPalette && (
            <Suspense fallback={null}>
              <CommandPalette
                isOpen={showCommandPalette}
                onClose={() => setShowCommandPalette(false)}
                token={user.token}
                syncStatus={syncStatus}
                aiConfigured={aiConfigured}
                attentionCount={globalTotalAttentionCount}
                resolvedIsLightTheme={
                  theme === 'light' ||
                  (theme === 'system' &&
                    typeof window !== 'undefined' &&
                    window.matchMedia &&
                    window.matchMedia('(prefers-color-scheme: light)').matches)
                }
                onNavigateTab={(tab) => {
                  setActiveMode('planning');
                  handleTabSelect(tab);
                }}
                onOpenTrip={handleOpenTripFromHome}
                onOpenTripTab={handleOpenTripTabFromHome}
                onOpenLocation={handleOpenLocationFromHome}
                onOpenCollection={handleOpenCollectionFromHome}
                onOpenAtlasCountry={handleOpenAtlasCountryFromHome}
                onToggleTripMode={() => handleToggleMode('trip')}
                onLaunchNewTrip={handleLaunchNewTripFromHome}
                onLogExpense={handleLogExpenseFromPalette}
                onOpenImport={(mode) => {
                  setImportMode(mode || 'url');
                  setShowAiImport(true);
                }}
                onOpenNotifications={() => {
                  setActiveMode('planning');
                  setAttentionBellOpen(false);
                  setShowNotificationsModal(true);
                }}
                onOpenAccount={() => setShowAccountModal(true)}
                onOpenFeedback={() => setShowFeedbackModal(true)}
                onToggleTheme={() => {
                  const isLight =
                    theme === 'light' ||
                    (theme === 'system' &&
                      typeof window !== 'undefined' &&
                      window.matchMedia &&
                      window.matchMedia('(prefers-color-scheme: light)').matches);
                  setTheme(isLight ? 'dark' : 'light');
                }}
                onOpenSavedGuide={(md) => {
                  setResumeMarkdown(md);
                  setShowAiImport(true);
                }}
                onAskAiOnHome={handleAskAiFromPalette}
              />
            </Suspense>
          )}

          {showNotificationsModal && (
            <Suspense fallback={null}>
              <NotificationsModal
                isOpen={showNotificationsModal}
                onClose={() => setShowNotificationsModal(false)}
                activeItems={globalAllAttentionItems}
                hiddenItems={globalHiddenAttentionItems}
                userId={user?.userId}
                token={user?.token}
                onMarkCheckinVisited={async (item) => {
                  await markPlaceVisitedFromInbox(item.placeId, item.locationId);
                  setOwnTracksCheckinItems((prev) =>
                    prev.filter((c) => String(c.placeId) !== String(item.placeId))
                  );
                }}
                onMarkTripCompleted={async (tripId) => {
                  await markTripCompletedFromInbox(tripId);
                }}
                onOpenTripTab={(tripId, tab) => handleOpenTripTabFromHome(tripId, tab)}
                onOpenAiReview={() => setShowAiReview(true)}
              />
            </Suspense>
          )}

          {showWhatsNewModal && (
            <Suspense fallback={null}>
              <WhatsNewModal
                isOpen={showWhatsNewModal}
                onClose={handleCloseWhatsNew}
                onNavigateTab={handleTabSelect}
              />
            </Suspense>
          )}
          {showAiImport && (
            <Suspense fallback={null}>
              <AiImportModal token={user.token} initialMode={importMode} resumeMarkdown={resumeMarkdown} onClose={() => { setShowAiImport(false); setResumeMarkdown(null); }} />
            </Suspense>
          )}
          {showAiReview && (
            <Suspense fallback={null}>
              <AiReviewQueue items={pendingImports || []} onClose={() => setShowAiReview(false)} />
            </Suspense>
          )}
          {showAccountModal && (
            <Suspense fallback={null}>
              <AccountModal
                token={user.token}
                profilePicture={user.profilePicture}
                username={user.username}
                email={user.email}
                emailNotificationsEnabled={user.emailNotificationsEnabled}
                tripReminderDays={user.tripReminderDays}
                smtpEnabled={user.smtpEnabled}
                onClose={() => setShowAccountModal(false)}
                onProfileUpdated={handleProfileUpdated}
              />
            </Suspense>
          )}
          {showFeedbackModal && (
            <Suspense fallback={null}>
              <FeedbackModal
                isOpen={showFeedbackModal}
                onClose={() => setShowFeedbackModal(false)}
                token={user.token}
                userEmail={user.email}
                activeTab={activeTab}
                syncStatus={syncStatus}
              />
            </Suspense>
          )}
          {showReauthModal && user && (
            <ReauthModal
              username={user.username}
              onReauthSuccess={handleReauthSuccess}
              onForceLogout={() => {
                setShowReauthModal(false);
                handleLogout();
              }}
            />
          )}

          {/* Telemetry Notice Banner */}
          {showTelemetryBanner && (
            <div style={{ background: 'var(--accent-primary-glow)', borderBottom: '1px solid var(--accent-primary)', padding: '12px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                <strong>🚀 Help Improve TravelBuff!</strong> We collect 100% anonymous usage stats to guide development. Zero personal data or location data is tracked. 
                <a href="https://travelbuff.app/#privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-primary-hover)', marginLeft: '6px' }}>Learn More</a>. 
                You can manage this in <button onClick={() => handleTabSelect('settings')} style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary-hover)', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>Settings</button>.
              </div>
              <button 
                onClick={() => {
                  localStorage.setItem('tb_telemetry_banner_dismissed', 'true');
                  setShowTelemetryBanner(false);
                }}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>
          )}

          {/* Main Pages Switcher (Code-Split via React.lazy + ChunkErrorBoundary + RouteSkeleton) */}
          <main style={{ flexGrow: 1 }}>
            <ChunkErrorBoundary
              resetKey={`${activeMode}:${activeTab}`}
              onOpenTripMode={() => handleToggleMode('trip')}
            >
              <Suspense fallback={<RouteSkeleton />}>
                {activeMode === 'trip' ? (
                  <TripMode token={user.token} userId={user.userId} />
                ) : (
                  <>
                    {activeTab === 'home' && (
                  <HomePage
                    token={user.token}
                    userId={user.userId}
                    userDisplayName={user.displayName || user.username}
                    syncStatus={syncStatus}
                    aiConfiguredHint={aiConfigured}
                    ownTracksCheckinItems={ownTracksCheckinItems}
                    onConsumeOwnTracksCheckin={(placeId) =>
                      setOwnTracksCheckinItems((prev) => prev.filter((c) => String(c.placeId) !== String(placeId)))
                    }
                    initialAiQuery={initialHomeAiQuery}
                    onClearInitialAiQuery={() => setInitialHomeAiQuery(null)}
                    onNavigateTab={handleTabSelect}
                    onOpenTrip={handleOpenTripFromHome}
                    onOpenTripTab={handleOpenTripTabFromHome}
                    onOpenLocation={handleOpenLocationFromHome}
                    onOpenCollection={handleOpenCollectionFromHome}
                    onOpenAtlasCountry={handleOpenAtlasCountryFromHome}
                    onOpenTripMode={() => handleToggleMode('trip')}
                    onOpenImport={(mode) => {
                      setImportMode(mode || 'url');
                      setShowAiImport(true);
                    }}
                    onOpenAiReview={() => setShowAiReview(true)}
                    onOpenAccount={() => setShowAccountModal(true)}
                    onOpenFeedback={() => setShowFeedbackModal(true)}
                    onOpenNotifications={() => {
                      setAttentionBellOpen(false);
                      setShowNotificationsModal(true);
                    }}
                    onLaunchTripWizardWithPrompt={handleLaunchTripWizardFromHome}
                    onLaunchNewTrip={handleLaunchNewTripFromHome}
                  />
                )}
                {activeTab === 'atlas' && (
                  <AtlasView
                    token={user.token}
                    syncStatus={syncStatus}
                    initialCountryIso2={initialAtlasCountry}
                    onClearInitialCountry={() => setInitialAtlasCountry(null)}
                    onOpenTripMode={() => handleToggleMode('trip')}
                    onOpenTrip={handleOpenTripFromHome}
                    onOpenLocation={handleOpenLocationFromHome}
                  />
                )}
                {activeTab === 'locations' && (
                  <Locations 
                    token={user.token} 
                    selectedLocation={selectedLocation} 
                    setSelectedLocation={handleLocationSelect} 
                    currentFolderId={currentFolderId} 
                    setCurrentFolderId={handleFolderSelect} 
                    returnToCollectionId={returnToCollectionId}
                    onReturnToCollection={handleReturnToCollection}
                    onNavigate={handleTabSelect}
                  />
                )}
                {activeTab === 'collections' && (
                  <Collections 
                    token={user.token} 
                    selectedCol={selectedCol} 
                    setSelectedCol={handleCollectionSelect} 
                    onNavigateToLocation={handleNavigateToLocationFromCollection}
                  />
                )}
                {activeTab === 'trips' && (
                  <TripPlanning 
                    token={user.token} 
                    selectedTripId={selectedTripId}
                    onSelectTrip={handleTripSelect}
                    onStartTripMode={() => handleToggleMode('trip')}
                    initialSubTab={initialTripSubTab}
                    onClearInitialSubTab={() => setInitialTripSubTab(null)}
                    initialWizardRequest={initialTripWizardReq}
                    onClearInitialWizardRequest={() => setInitialTripWizardReq(null)}
                    launchNewTripSignal={launchNewTripSignal}
                    smtpEnabled={user.smtpEnabled}
                    userEmail={user.email}
                    accountOwner={tripAccountOwner}
                  />
                )}
                {activeTab === 'archived' && (
                  <ArchivedItems 
                    token={user.token}
                    onNavigate={handleTabSelect}
                  />
                )}
                {activeTab === 'settings' && (
                  <SettingsTab 
                    token={user.token} 
                    userId={user.userId} 
                    username={user.username}
                    displayName={user.displayName}
                    immichPersonId={user.immichPersonId}
                    immichPersonName={user.immichPersonName}
                    profilePicture={user.profilePicture}
                    email={user.email}
                    emailNotificationsEnabled={user.emailNotificationsEnabled}
                    tripReminderDays={user.tripReminderDays}
                    smtpEnabled={user.smtpEnabled}
                    onProfileUpdated={handleProfileUpdated}
                    onLogout={handleLogout} 
                    onResumeMarkdown={(md) => { setResumeMarkdown(md); setShowAiImport(true); }} 
                    onRestartTour={() => setShowOnboardingTour(true)}
                    onOpenWhatsNew={handleOpenWhatsNew}
                    onOpenFeedback={() => setShowFeedbackModal(true)}
                    onShowChecklist={() => {
                      setShowOnboardingChecklist(true);
                      if (user?.userId) {
                        localStorage.removeItem(`tb_checklist_dismissed_${user.userId}`);
                        localStorage.removeItem(`tb_checklist_collapsed_${user.userId}`);
                      }
                      localStorage.removeItem('tb_checklist_dismissed');
                      localStorage.removeItem('tb_checklist_collapsed');
                    }}
                    onNavigate={handleTabSelect}
                  />
                )}
                  </>
                )}
              </Suspense>
            </ChunkErrorBoundary>
          </main>

      {/* Mobile Bottom Navigation Bar (5 crisp tabs: Home, Atlas, Trips, Locations, Profile) */}
      {activeMode === 'planning' && (
        <nav className="mobile-bottom-nav no-print" aria-label="Mobile Primary">
          <button
            type="button"
            className={`mobile-nav-link ${activeTab === 'home' ? 'active' : ''}`}
            aria-current={activeTab === 'home' ? 'page' : undefined}
            onClick={() => handleTabSelect('home')}
          >
            <Home size={19} aria-hidden="true" />
            <span>Home</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-link ${activeTab === 'atlas' ? 'active' : ''}`}
            aria-current={activeTab === 'atlas' ? 'page' : undefined}
            onClick={() => handleTabSelect('atlas')}
          >
            <Globe size={19} aria-hidden="true" />
            <span>Atlas</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-link ${activeTab === 'trips' ? 'active' : ''}`}
            aria-current={activeTab === 'trips' ? 'page' : undefined}
            onClick={() => handleTabSelect('trips')}
          >
            <ClipboardList size={19} aria-hidden="true" />
            <span>Trips</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-link ${activeTab === 'locations' ? 'active' : ''}`}
            aria-current={activeTab === 'locations' ? 'page' : undefined}
            onClick={() => { handleTabSelect('locations'); setSelectedLocation(null); handleFolderSelect(null); }}
          >
            <MapPin size={19} aria-hidden="true" />
            <span>Locations</span>
          </button>
          <div
            className="mobile-profile-container"
            style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <button
              type="button"
              className={`mobile-nav-link ${mobileMenuOpen || activeTab === 'collections' || activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              style={{ position: 'relative' }}
            >
              {user.profilePicture ? (
                <img src={user.profilePicture} alt="Avatar" style={{ width: '20px', height: '20px', borderRadius: '50%', objectFit: 'cover' }} />
              ) : (
                <User size={19} aria-hidden="true" />
              )}
              <span>Profile</span>
              {pendingCount > 0 ? (
                <div style={{ position: 'absolute', top: '4px', right: '14px', width: '8px', height: '8px', background: 'red', borderRadius: '50%' }} />
              ) : isFeedbackHighlighted ? (
                <div style={{ position: 'absolute', top: '4px', right: '14px', width: '7px', height: '7px', background: 'var(--accent-primary)', borderRadius: '50%' }} />
              ) : null}
            </button>

            {mobileMenuOpen && (
              <div className="mobile-user-dropdown" style={{
                position: 'absolute', bottom: '60px', right: '10px', background: 'var(--bg-surface)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '8px 0', minWidth: '195px', zIndex: 9999, boxShadow: '0 -10px 30px rgba(0,0,0,0.5)'
              }} onClick={(e) => e.stopPropagation()}>
                <button type="button" onClick={() => { handleTabSelect('collections'); setSelectedCol(null); setMobileMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Compass size={16} /> Collections
                </button>
                <button type="button" onClick={() => { handleTabSelect('settings'); setMobileMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Settings size={16} /> Settings
                </button>
                <button type="button" onClick={() => { handleOpenWhatsNew(); setMobileMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={16} style={{ color: 'var(--accent-primary-hover)' }} /> What's New ({APP_VERSION})
                </button>
                <button
                  type="button"
                  onClick={() => { setShowFeedbackModal(true); setMobileMenuOpen(false); }}
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    background: isFeedbackHighlighted ? 'linear-gradient(90deg, rgba(139, 92, 246, 0.12), transparent)' : 'transparent',
                    border: 'none',
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <MessageSquarePlus size={16} style={{ color: 'var(--accent-primary)' }} />
                  <span>Send Feedback</span>
                  {isFeedbackHighlighted && (
                    <span style={{
                      marginLeft: 'auto',
                      fontSize: '0.62rem',
                      padding: '2px 6px',
                      borderRadius: '10px',
                      background: 'var(--accent-primary)',
                      color: '#ffffff',
                      fontWeight: 700,
                      letterSpacing: '0.5px'
                    }}>
                      NEW
                    </span>
                  )}
                </button>
                <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                <div style={{ padding: '8px 16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Theme Mode</span>
                  <div style={{ display: 'flex', gap: '4px', background: 'rgba(255,255,255,0.04)', padding: '2px', borderRadius: '4px' }}>
                    {['system', 'light', 'dark'].map(t => (
                      <button
                        type="button"
                        key={t}
                        onClick={() => setTheme(t)}
                        style={{
                          flex: 1,
                          padding: '4px',
                          fontSize: '0.65rem',
                          background: theme === t ? 'var(--accent-primary)' : 'transparent',
                          color: theme === t ? '#000' : 'var(--text-secondary)',
                          border: 'none',
                          borderRadius: '3px',
                          cursor: 'pointer',
                          textTransform: 'capitalize'
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                <button type="button" onClick={() => { handleLogout(); setMobileMenuOpen(false); }} style={{ width: '100%', padding: '12px 16px', background: 'transparent', border: 'none', color: 'var(--error)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <LogOut size={16} /> Logout
                </button>
                <div style={{ height: '1px', background: 'var(--border-glass)', margin: '4px 0' }} />
                <div 
                  onClick={() => { handleOpenWhatsNew(); setMobileMenuOpen(false); }}
                  style={{ padding: '6px 16px', fontSize: '0.68rem', color: 'var(--text-secondary)', textAlign: 'center', opacity: 0.8, cursor: 'pointer' }}
                  title="Click to view release notes"
                >
                  TravelBuff {APP_VERSION}
                </div>
              </div>
            )}
          </div>
        </nav>
      )}

      {/* Interactive UI Spotlight Tour (lazy-loaded only when active) */}
      {showOnboardingTour && (
        <Suspense fallback={null}>
          <OnboardingTour
            isOpen={showOnboardingTour}
            userId={user?.userId}
            onClose={() => setShowOnboardingTour(false)}
            onNavigateTab={(tab) => {
              handleTabSelect(tab);
              if (tab === 'locations') {
                setSelectedLocation(null);
                setCurrentFolderId(null);
              } else if (tab === 'collections') {
                setSelectedCol(null);
              }
            }}
          />
        </Suspense>
      )}

      {/* Getting Started Progress Checklist */}
      <OnboardingChecklist
        isVisible={showOnboardingChecklist && activeMode === 'planning'}
        userId={user?.userId}
        onClose={() => {
          setShowOnboardingChecklist(false);
          if (user?.userId) {
            localStorage.setItem(`tb_checklist_dismissed_${user.userId}`, 'true');
          }
          localStorage.setItem('tb_checklist_dismissed', 'true');
        }}
        onOpenTour={() => setShowOnboardingTour(true)}
        onNavigateTab={(tab) => {
          handleTabSelect(tab);
          if (tab === 'locations') {
            setSelectedLocation(null);
            setCurrentFolderId(null);
          } else if (tab === 'collections') {
            setSelectedCol(null);
          }
        }}
        onOpenImport={(mode) => {
          setImportMode(mode || 'url');
          setShowAiImport(true);
        }}
      />

      {/* Immich Import Progress / Background Task Modal (lazy-loaded only when open) */}
      {showImmichProgressModal && (
        <Suspense fallback={null}>
          <ImmichImportProgressModal
            isOpen={showImmichProgressModal}
            onClose={() => setShowImmichProgressModal(false)}
          />
        </Suspense>
      )}
      </div>
    </div>
  );
}
