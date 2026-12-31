import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, queueSyncAction, generateUUID } from '../clientDb.js';
import { loadGoogleMaps } from '../utils/googleMapsLoader.js';
import { 
  AlertCircle, Calendar, Check, Plus, DollarSign, Image as ImageIcon, 
  MapPin, RefreshCw, Sparkles, Navigation, X, ShieldAlert,
  Utensils, FileText, Star, Compass, Coffee, Trash2, Edit, Download,
  ChevronDown, Ticket, Wallet
} from 'lucide-react';
import {
  evaluateFxRefreshEligibility,
  formatFxFetchedTimestamp
} from '../utils/fxEligibility.js';
import { validateTripNoteInput } from '../utils/noteValidation.js';
import ExpandableNotes from './common/ExpandableNotes.jsx';
import ChecklistRenderer, { ChecklistTemplatePicker } from './common/ChecklistRenderer.jsx';
import { hasChecklistItems, sortNotesChecklistsFirst } from '../utils/checklistUtils.js';
import {
  buildNoteDateOptions,
  doesNoteMatchDay,
  formatNoteDateBadge,
  resolveNoteMatchedDays
} from '../utils/noteDateUtils.js';
import { performSync } from '../sync.js';
import { getDayColor } from '../utils/dayColors.js';
import JourneyTransitBanner from './JourneyTransitBanner.jsx';
import { getFeaturedPhotoUrl } from '../utils/photoResolver.js';
import MapView from './MapView.jsx';
import { formatAppDate, onDateFormatChange } from '../utils/dateFormatter.js';
import {
  ATTENTION_PREFS_EVENT,
  ignoreAttentionItem,
  readAttentionDismissals
} from '../utils/homeActionService.js';
import {
  formatCachedAgeShort,
  formatTempRange,
  getWeatherPrefs,
  loadPointWeather,
  loadTripWeather
} from '../utils/weatherCache.js';

const formatDuration = (mins) => {
  if (!mins || isNaN(mins) || mins <= 0) return '';
  const numMins = Math.round(Number(mins));
  if (numMins < 60) return `${numMins} mins`;
  const hours = Math.floor(numMins / 60);
  const remainingMins = numMins % 60;
  if (remainingMins === 0) return `${hours} hr${hours > 1 ? 's' : ''}`;
  return `${hours} hr${hours > 1 ? 's' : ''} ${remainingMins} min${remainingMins > 1 ? 's' : ''}`;
};

const STANDARD_CURRENCIES = [
  'USD', 'EUR', 'INR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'SGD', 'AED', 'THB', 'CNY', 'MXN', 'BRL', 'NZD'
];

const safeParseNotes = (val) => {
  if (!val) return {};
  if (typeof val === 'object' && val !== null) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (e) {
        // Fallback to description
      }
    }
    return { description: val };
  }
  return {};
};

export default function TripMode({ token, userId = null }) {
  // Consolidate live queries to eliminate PWA rendering flicker on sync updates
  const syncData = useLiveQuery(async () => {
    return {
      trips: await db.trips.toArray(),
      places: await db.places.toArray(),
      itineraries: await db.itinerary_items.toArray(),
      expenses: await db.expenses.toArray(),
      rates: await db.trip_currency_rates.toArray(),
      locations: await db.locations.toArray(),
      reservations: await db.reservations.toArray(),
      tripNotes: await db.trip_notes.toArray(),
      people: await (db.people ? db.people.toArray() : Promise.resolve([])),
      userAddresses: await (db.user_addresses ? db.user_addresses.toArray() : Promise.resolve([])),
      photos: await (db.entity_photos ? db.entity_photos.toArray() : Promise.resolve([]))
    };
  }) || { trips: [], places: [], itineraries: [], expenses: [], rates: [], locations: [], reservations: [], tripNotes: [], people: [], userAddresses: [], photos: [] };

  const { trips, places: rawPlaces = [], itineraries, expenses, rates, locations: rawLocations = [], reservations, tripNotes, people = [], userAddresses = [], photos = [] } = syncData;

  const locations = rawLocations.filter(l => Number(l.is_archived) !== 1);
  const places = rawPlaces.filter(p => Number(p.is_archived) !== 1);

  const combinedPlaces = useMemo(() => {
    const homePlaces = (userAddresses || []).map(addr => ({
      id: `home_${addr.id}`,
      address_id: addr.id,
      is_home: true,
      name: `🏠 ${addr.label}`,
      category: 'Home Address',
      latitude: (addr.latitude !== null && addr.latitude !== undefined && addr.latitude !== '' && !isNaN(Number(addr.latitude))) ? parseFloat(addr.latitude) : null,
      longitude: (addr.longitude !== null && addr.longitude !== undefined && addr.longitude !== '' && !isNaN(Number(addr.longitude))) ? parseFloat(addr.longitude) : null,
      address: addr.address || ''
    }));

    // Fallback stops for deleted/archived places to protect completed/active trips
    const fallbackStops = (itineraries || [])
      .filter(it => it.custom_name && !places.some(p => p.id === it.place_id))
      .map(it => ({
        id: it.place_id || it.id,
        name: it.custom_name,
        category: it.custom_category || 'Place',
        latitude: it.custom_lat,
        longitude: it.custom_lng,
        notes: it.notes || ''
      }));

    return [...places, ...homePlaces, ...fallbackStops];
  }, [places, userAddresses, itineraries]);

  // Local State
  const [activeTrip, setActiveTrip] = useState(null);
  const [isAutoSelected, setIsAutoSelected] = useState(false);
  const [forceUpdate, setForceUpdate] = useState(0);
  const [currentDayStr, setCurrentDayStr] = useState('');
  const [activePdfUrl, setActivePdfUrl] = useState(null);
  
  const [, setDateFormatTick] = useState(0);
  useEffect(() => {
    return onDateFormatChange(() => setDateFormatTick(t => t + 1));
  }, []);

  // Default user settings currency
  const [userBaseCurrency, setUserBaseCurrency] = useState(localStorage.getItem('base_currency') || 'USD');

  // Quick Expense Modal
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState(userBaseCurrency);
  const [expCategory, setExpCategory] = useState('Snacks');
  const [expNotes, setExpNotes] = useState('');
  const [expFile, setExpFile] = useState(null);
  const [expIsSplit, setExpIsSplit] = useState(false);
  const [expPaidBy, setExpPaidBy] = useState('self');
  const [expForMember, setExpForMember] = useState(null);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState(null);

  // Live FX refresh & network status in Trip Mode (v8.3.0 — C3)
  const [tmFxLoading, setTmFxLoading] = useState(false);
  const [tmFxStatusMsg, setTmFxStatusMsg] = useState('');
  const [isBrowserOnline, setIsBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );

  useEffect(() => {
    const onOnline = () => setIsBrowserOnline(true);
    const onOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const fetchSettingsCurrency = async () => {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.config && data.config.base_currency) {
            setUserBaseCurrency(data.config.base_currency);
            setExpCurrency(data.config.base_currency);
            localStorage.setItem('base_currency', data.config.base_currency);
          }
        }
      } catch (e) {
        console.warn('Failed to load user currency settings:', e);
      }
    };
    fetchSettingsCurrency();
  }, [token]);
  
  // Quick Nearby Food Finder States
  const [showFoodModal, setShowFoodModal] = useState(false);
  const [foodSearchLoading, setFoodSearchLoading] = useState(false);
  const [foodCategoryFilter, setFoodCategoryFilter] = useState('all');
  const [foodSearchProvider, setFoodSearchProvider] = useState('');
  const [foodSearchError, setFoodSearchError] = useState('');
  const [nearbyRestaurants, setNearbyRestaurants] = useState([]);
  const [userCoords, setUserCoords] = useState(null);

  // Trip Notes States
  const [showTripNoteModal, setShowTripNoteModal] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState('General');
  const [noteDate, setNoteDate] = useState('');
  const [noteFieldErrors, setNoteFieldErrors] = useState({});
  const [noteFormError, setNoteFormError] = useState('');
  const [isSavingTripNote, setIsSavingTripNote] = useState(false);
  const addNoteTitleRef = useRef(null);
  const addNoteContentRef = useRef(null);
  const [noteCategoryFilter, setNoteCategoryFilter] = useState('All');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editNoteTitle, setEditNoteTitle] = useState('');
  const [editNoteCategory, setEditNoteCategory] = useState('General');
  const [editNoteContent, setEditNoteContent] = useState('');
  const [editNoteDate, setEditNoteDate] = useState('');
  const [editNoteFieldErrors, setEditNoteFieldErrors] = useState({});
  const [editNoteFormError, setEditNoteFormError] = useState('');
  const [isSavingEditNote, setIsSavingEditNote] = useState(false);
  const editNoteTitleRef = useRef(null);
  const editNoteContentRef = useRef(null);
  const [todayNotesExpanded, setTodayNotesExpanded] = useState(true);

  // 3-Pill Sub-Navigation State (v8.1.0)
  const [activeTripModeTab, setActiveTripModeTab] = useState('today');
  const tabButtonRefs = useRef({});
  
  // OwnTracks distance, trail & auto-check-in candidates (v8.2.0)
  const [ownTracksLoading, setOwnTracksLoading] = useState(false);
  const [ownTracksDistance, setOwnTracksDistance] = useState(null);
  const [distanceByDay, setDistanceByDay] = useState({});
  const [showDayTrailModal, setShowDayTrailModal] = useState(false);
  const [dayTrailPoints, setDayTrailPoints] = useState([]);
  const [loadingDayTrail, setLoadingDayTrail] = useState(false);
  const [checkinCandidates, setCheckinCandidates] = useState([]);
  const [dismissedCheckinTick, setDismissedCheckinTick] = useState(0);
  const [markingCheckinId, setMarkingCheckinId] = useState(null);
  const [attentionDismissals, setAttentionDismissals] = useState(() => readAttentionDismissals(userId));
  const lastCheckinWsPollRef = useRef(0);

  useEffect(() => {
    setAttentionDismissals(readAttentionDismissals(userId));
    const onPrefsChanged = (e) => {
      const next = e?.detail?.map || readAttentionDismissals(userId);
      setAttentionDismissals(next);
    };
    window.addEventListener(ATTENTION_PREFS_EVENT, onPrefsChanged);
    return () => window.removeEventListener(ATTENTION_PREFS_EVENT, onPrefsChanged);
  }, [userId]);
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Route Segment Distances Cache & Fetcher
  const [distances, setDistances] = useState({});
  const pendingOSRMFetches = useRef(new Set());

  const getHaversine = (p1, p2) => {
    if (!p1 || !p2 || !p1.latitude || !p1.longitude || !p2.latitude || !p2.longitude) return 0;
    const R = 6371; // km
    const dLat = (p2.latitude - p1.latitude) * Math.PI / 180;
    const dLon = (p2.longitude - p1.longitude) * Math.PI / 180;
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(p1.latitude * Math.PI / 180) * Math.cos(p2.latitude * Math.PI / 180) * 
      Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return Math.round(R * c * 10) / 10;
  };

  const fetchOSRMDistance = async (p1, p2) => {
    if (!p1 || !p2 || !p1.latitude || !p1.longitude || !p2.latitude || !p2.longitude) return;
    const key = `${p1.id}-${p2.id}`;
    if (distances[key]) return distances[key];
    if (pendingOSRMFetches.current.has(key)) return;
    pendingOSRMFetches.current.add(key);

    try {
      const apiKey = localStorage.getItem('google_maps_api_key');
      const googleMapsEnabled = localStorage.getItem('google_maps_enabled') !== 'false';

      // 1. Try Google Maps RouteMatrix computeRouteMatrix (v2 REST API)
      if (apiKey && googleMapsEnabled) {
        try {
          const routeRes = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,distanceMeters,status'
            },
            body: JSON.stringify({
              origins: [{ waypoint: { location: { latLng: { latitude: parseFloat(p1.latitude), longitude: parseFloat(p1.longitude) } } } }],
              destinations: [{ waypoint: { location: { latLng: { latitude: parseFloat(p2.latitude), longitude: parseFloat(p2.longitude) } } } }],
              travelMode: 'DRIVE'
            })
          });

          if (routeRes.ok) {
            const matrixData = await routeRes.json();
            const elem = Array.isArray(matrixData) ? matrixData[0] : matrixData;
            if (elem && elem.distanceMeters) {
              const distKm = Math.round((elem.distanceMeters / 1000) * 10) / 10;
              const durSecs = parseInt((elem.duration || '0').replace('s', ''), 10) || 0;
              const durationMins = Math.round(durSecs / 60);
              const valObj = { distance: distKm, duration: durationMins };
              setDistances(prev => ({ ...prev, [key]: valObj }));
              return valObj;
            }
          }
        } catch (e) {
          console.warn('Google RouteMatrix computeRouteMatrix failed, falling back to OSRM:', e);
        }
      }

      // 2. Try OSRM Routing API for driving distance & travel duration
      const url = `https://router.project-osrm.org/route/v1/driving/${p2.longitude},${p2.latitude};${p1.longitude},${p1.latitude}?overview=false`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.routes && data.routes[0]) {
          const distKm = Math.round((data.routes[0].distance / 1000) * 10) / 10;
          const durationMins = Math.round(data.routes[0].duration / 60);
          const valObj = { distance: distKm, duration: durationMins };
          setDistances(prev => ({ ...prev, [key]: valObj }));
          return valObj;
        }
      }
    } catch (e) {
      console.warn('OSRM routing fetch failed, using haversine fallback:', e);
    }

    // 3. Fallback to Haversine straight-line distance calculation
    const distKm = getHaversine(p1, p2);
    const valObj = { distance: distKm, duration: Math.round(distKm * 2) };
    setDistances(prev => ({ ...prev, [key]: valObj }));
    return valObj;
  };

  // Auto-select nearest ongoing trip on load
  useEffect(() => {
    if (trips.length > 0) {
      const today = new Date().toISOString().split('T')[0];
      
      // 1. If an active trip is already selected, keep it updated with latest fields from trips
      if (activeTrip) {
        const currentMatched = trips.find(t => String(t.id) === String(activeTrip.id));
        if (currentMatched) {
          setActiveTrip(currentMatched);
          return;
        }
      }

      // 2. Check trips table for explicit active trip marked synced in DB
      const dbActiveTrip = trips.find(t => {
        const notesObj = safeParseNotes(t.notes);
        return notesObj.isActive === true;
      });
      
      if (dbActiveTrip) {
        setActiveTrip(dbActiveTrip);
        setIsAutoSelected(false);
      } else {
        // 3. Filter out past trips, only allow ongoing and upcoming
        const ongoingAndUpcoming = trips.filter(t => {
          const start = t.start_date || '';
          const end = t.end_date || '';
          const isOngoing = start && end && today >= start && today <= end;
          const isUpcoming = start && start > today;
          return isOngoing || isUpcoming;
        });

        if (ongoingAndUpcoming.length > 0) {
          // Sort them by priority: ongoing first (latest start date first if multiple), then upcoming (soonest start date first)
          const sorted = [...ongoingAndUpcoming].sort((a, b) => {
            const aStart = a.start_date || '';
            const aEnd = a.end_date || '';
            const bStart = b.start_date || '';
            const bEnd = b.end_date || '';
            
            const aIsOngoing = aStart && aEnd && today >= aStart && today <= aEnd;
            const bIsOngoing = bStart && bEnd && today >= bStart && today <= bEnd;
            
            if (aIsOngoing && !bIsOngoing) return -1;
            if (!aIsOngoing && bIsOngoing) return 1;
            if (aIsOngoing && bIsOngoing) {
              return bStart.localeCompare(aStart);
            }
            // Both are upcoming
            return aStart.localeCompare(bStart);
          });
          
          setActiveTrip(sorted[0]);
          setIsAutoSelected(true);
        } else {
          setActiveTrip(null);
          setIsAutoSelected(false);
        }
      }
    } else {
      setActiveTrip(null);
      setIsAutoSelected(false);
    }
    
    // Set local date string only if not already initialized
    setCurrentDayStr(prev => prev || new Date().toISOString().split('T')[0]);
  }, [trips, forceUpdate]);

  useEffect(() => {
    const handleActiveTripChange = () => {
      setForceUpdate(prev => prev + 1);
    };
    window.addEventListener('active_trip_changed', handleActiveTripChange);
    window.addEventListener('storage', handleActiveTripChange);
    return () => {
      window.removeEventListener('active_trip_changed', handleActiveTripChange);
      window.removeEventListener('storage', handleActiveTripChange);
    };
  }, []);

  // Pull OwnTracks distance data
  const handlePullOwnTracks = async () => {
    if (!activeTrip) return;
    setOwnTracksLoading(true);
    setOwnTracksDistance(null);

    try {
      // Must first trigger sync to push any offline changes to server
      await performSync(token);

      const res = await fetch(`/api/trips/${activeTrip.id}/owntracks-distance`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setOwnTracksDistance(data.totalKm);
        setDistanceByDay(data.distanceByDay);
      }
      // Refresh OwnTracks auto-check-in candidates right after pulling latest GPS pings
      const activeIsSharedWithMe = Boolean(activeTrip.shared_permission && activeTrip.shared_permission !== 'owner');
      if (!activeIsSharedWithMe && /^\d{4}-\d{2}-\d{2}$/.test(displayDayStr || '')) {
        try {
          const tzOffset = new Date().getTimezoneOffset();
          const cRes = await fetch(
            `/api/owntracks/checkin-candidates/${activeTrip.id}?date=${encodeURIComponent(displayDayStr)}&tzOffsetMinutes=${tzOffset}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (cRes.ok) {
            const cData = await cRes.json();
            setCheckinCandidates(Array.isArray(cData?.candidates) ? cData.candidates : []);
          }
        } catch (_) {}
      }
      window.dispatchEvent(
        new CustomEvent('owntracks_logs_updated', {
          detail: { force: true, source: 'tripmode_pull' }
        })
      );
    } catch (err) {
      console.error('OwnTracks fetch error:', err);
    } finally {
      setOwnTracksLoading(false);
    }
  };

  const handleViewDayTrail = async () => {
    if (!activeTrip) return;
    setShowDayTrailModal(true);
    setLoadingDayTrail(true);
    try {
      const res = await fetch(`/api/trips/${activeTrip.id}/gps-tracks?date=${displayDayStr}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.points) {
        setDayTrailPoints(data.points);
      }
    } catch (err) {
      console.error('Failed to load day GPS trail:', err);
    } finally {
      setLoadingDayTrail(false);
    }
  };

  const handlePinActiveTrip = async (tripId) => {
    for (const t of trips) {
      const notesObj = safeParseNotes(t.notes);

      const shouldBeActive = t.id.toString() === tripId.toString();
      if (notesObj.isActive !== shouldBeActive) {
        const updatedNotes = { ...notesObj, isActive: shouldBeActive };
        const updatedTrip = {
          ...t,
          notes: JSON.stringify(updatedNotes)
        };
        await queueSyncAction('trips', 'update', updatedTrip);
      }
    }
  };

  const handleQuickExpenseSubmit = async (e) => {
    e.preventDefault();
    if (!expAmount || !activeTrip) return;

    let receiptUrl = null;
    
    // If online, upload image immediately, else save as Base64 in local DB or upload later
    if (expFile && navigator.onLine) {
      const formData = new FormData();
      formData.append('file', expFile);
      try {
        const uploadRes = await fetch('/api/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData
        });
        if (uploadRes.ok) {
          const data = await uploadRes.json();
          receiptUrl = data.fileUrl;
        }
      } catch (err) {
        console.error('Receipt upload failed:', err);
      }
    }

    const newExpense = {
      id: generateUUID(),
      trip_id: activeTrip.id,
      date: displayDayStr || currentDayStr,
      amount: parseFloat(expAmount),
      currency: expCurrency,
      category: expCategory,
      notes: expNotes || 'Quick log',
      receipt_path: receiptUrl,
      is_planned: 0, // Actual
      is_split: expIsSplit ? 1 : 0,
      paid_by: expPaidBy || 'self',
      for_member: expIsSplit ? null : (expForMember && String(expForMember) !== String(expPaidBy || 'self') ? String(expForMember) : null),
      created_at: new Date().toISOString()
    };

    await queueSyncAction('expenses', 'insert', newExpense);

    // Reset Form
    setExpAmount('');
    setExpNotes('');
    setExpFile(null);
    setExpIsSplit(false);
    setExpPaidBy('self');
    setExpForMember(null);
    setShowExpenseModal(false);
    showToast('Expense logged');
  };

  const handleDeleteTripModeExpense = async (expenseId) => {
    if (isReadOnlyTrip || !expenseId) return;
    await queueSyncAction('expenses', 'delete', { id: expenseId });
    setConfirmDeleteExpenseId(null);
    showToast('Expense removed');
  };

  const handleRefreshTripModeFxRates = async (tripObj, baseCur, coveredSymbols) => {
    if (!tripObj || isReadOnlyTrip || !Array.isArray(coveredSymbols) || coveredSymbols.length === 0) return;
    if (!isBrowserOnline) {
      setTmFxStatusMsg('Offline — connect to internet to refresh rates.');
      return;
    }

    setTmFxLoading(true);
    setTmFxStatusMsg('');
    try {
      const qs = new URLSearchParams({
        base: baseCur,
        symbols: coveredSymbols.join(',')
      });
      const res = await fetch(`/api/fx/rates?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json().catch(() => ({}));
      const rateMap = data?.ratesToBase || data?.rates;
      if (!res.ok || !rateMap || typeof rateMap !== 'object') {
        throw new Error(data?.error || 'Live exchange rate service is temporarily unavailable.');
      }

      const fetchedAt = data.fetchedAt || new Date().toISOString();
      const sourceLabel = data.source || 'Live FX';
      const tripRates = rates.filter((r) => String(r.trip_id) === String(tripObj.id));
      const existingNotes = safeParseNotes(tripObj.notes);
      const prevFxMeta = existingNotes.fxMeta && typeof existingNotes.fxMeta === 'object' ? existingNotes.fxMeta : {};
      const nextByCur = {
        ...(prevFxMeta.byCurrency && typeof prevFxMeta.byCurrency === 'object' ? prevFxMeta.byCurrency : {})
      };

      let updatedCount = 0;
      for (const [curCode, rateVal] of Object.entries(rateMap)) {
        const normCur = String(curCode || '').trim().toUpperCase();
        const parsedRate = Number(rateVal);
        if (!normCur || !Number.isFinite(parsedRate) || parsedRate <= 0) continue;

        const existingRow = tripRates.find((r) => String(r.currency || '').toUpperCase() === normCur);
        if (existingRow) {
          await queueSyncAction('trip_currency_rates', 'update', {
            ...existingRow,
            currency: normCur,
            rate: parsedRate
          });
        } else {
          await queueSyncAction('trip_currency_rates', 'insert', {
            id: generateUUID(),
            trip_id: tripObj.id,
            currency: normCur,
            rate: parsedRate
          });
        }
        nextByCur[normCur] = {
          rate: parsedRate,
          fetchedAt,
          rateDate: data.dateByCurrency?.[normCur] || data.date || null,
          source: data.sourceByCurrency?.[normCur] || sourceLabel,
          isManual: false
        };
        updatedCount += 1;
      }

      if (updatedCount > 0) {
        const updatedTrip = {
          ...tripObj,
          notes: JSON.stringify({
            ...existingNotes,
            fxMeta: {
              ...prevFxMeta,
              baseCurrency: data.base || baseCur,
              lastFetchedAt: fetchedAt,
              rateDate: data.date || null,
              source: sourceLabel,
              byCurrency: nextByCur
            }
          })
        };
        await queueSyncAction('trips', 'update', updatedTrip);
        setActiveTrip(updatedTrip);
        const formattedStamp = formatFxFetchedTimestamp(fetchedAt);
        setTmFxStatusMsg(`Updated ${updatedCount} ${updatedCount === 1 ? 'rate' : 'rates'} · ${formattedStamp}`);
        showToast('Exchange rates updated');
      }
    } catch (err) {
      setTmFxStatusMsg(err?.message || 'Unable to refresh live rates right now.');
    } finally {
      setTmFxLoading(false);
    }
  };

  const handleAddTripNote = async (e) => {
    e.preventDefault();
    const validation = validateTripNoteInput({
      title: noteTitle,
      content: noteContent,
      hasTrip: Boolean(activeTrip),
      isReadOnly: isReadOnlyTrip
    });
    if (!validation.valid) {
      setNoteFieldErrors(validation.fieldErrors || {});
      setNoteFormError(validation.formError || '');
      if (validation.fieldErrors?.title) {
        addNoteTitleRef.current?.focus();
      } else if (validation.fieldErrors?.content) {
        addNoteContentRef.current?.focus();
      }
      return;
    }

    setNoteFieldErrors({});
    setNoteFormError('');
    setIsSavingTripNote(true);
    try {
      const newNote = {
        id: generateUUID(),
        trip_id: activeTrip.id,
        title: validation.normalizedTitle,
        content: validation.normalizedContent,
        category: noteCategory,
        note_date: noteDate ? String(noteDate).trim() : null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      await queueSyncAction('trip_notes', 'insert', newNote);
      setNoteTitle('');
      setNoteContent('');
      setNoteCategory('General');
      setNoteDate('');
      setShowTripNoteModal(false);
      showToast('Trip note saved');
    } catch (err) {
      setNoteFormError(err?.message || 'Unable to save this trip note right now. Please try again.');
    } finally {
      setIsSavingTripNote(false);
    }
  };

  const handleDeleteTripNote = async (id) => {
    if (isReadOnlyTrip) return;
    await queueSyncAction('trip_notes', 'delete', { id });
    if (editingNoteId === id) {
      setEditingNoteId(null);
      setEditNoteFieldErrors({});
      setEditNoteFormError('');
    }
    showToast('Trip note removed');
  };

  const handleStartEditTripNote = (note) => {
    if (isReadOnlyTrip) return;
    setEditingNoteId(note.id);
    setEditNoteTitle(note.title || '');
    setEditNoteCategory(note.category || 'General');
    setEditNoteContent(note.content || '');
    setEditNoteDate(note.note_date || '');
    setEditNoteFieldErrors({});
    setEditNoteFormError('');
  };

  const handleSaveEditTripNote = async (note) => {
    const validation = validateTripNoteInput({
      title: editNoteTitle,
      content: editNoteContent,
      hasTrip: Boolean(activeTrip || currentTrip),
      isReadOnly: isReadOnlyTrip
    });
    if (!validation.valid) {
      setEditNoteFieldErrors(validation.fieldErrors || {});
      setEditNoteFormError(validation.formError || '');
      if (validation.fieldErrors?.title) {
        editNoteTitleRef.current?.focus();
      } else if (validation.fieldErrors?.content) {
        editNoteContentRef.current?.focus();
      }
      return;
    }

    setEditNoteFieldErrors({});
    setEditNoteFormError('');
    setIsSavingEditNote(true);
    try {
      const updatedNote = {
        ...note,
        title: validation.normalizedTitle,
        category: editNoteCategory || 'General',
        content: validation.normalizedContent,
        note_date: editNoteDate ? String(editNoteDate).trim() : null,
        updated_at: new Date().toISOString()
      };
      await queueSyncAction('trip_notes', 'update', updatedNote);
      setEditingNoteId(null);
      showToast('Trip note updated');
    } catch (err) {
      setEditNoteFormError(err?.message || 'Unable to update this trip note right now. Please try again.');
    } finally {
      setIsSavingEditNote(false);
    }
  };

  const handleQuickCreateChecklist = async ({ title, content, category = 'Packing' }) => {
    if (isReadOnlyTrip || !currentTrip || !content) return;
    const newNote = {
      id: generateUUID(),
      trip_id: currentTrip.id,
      title: (title || 'Packing Checklist').trim(),
      content,
      category: category || 'Packing',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    await queueSyncAction('trip_notes', 'insert', newNote);
    showToast(`Checklist "${newNote.title}" created`);
  };

  const handleAppendToChecklist = async (targetNote, { content, addedCount, skippedCount, templateTitle }) => {
    if (isReadOnlyTrip || !targetNote) return;
    const label = targetNote.title || 'Packing Checklist';
    if (!addedCount) {
      showToast(`All items from "${templateTitle || 'template'}" already in "${label}"`);
      return;
    }
    const updatedNote = {
      ...targetNote,
      content,
      updated_at: new Date().toISOString()
    };
    await queueSyncAction('trip_notes', 'update', updatedNote);
    showToast(
      `Added ${addedCount} item${addedCount === 1 ? '' : 's'} to "${label}"${skippedCount > 0 ? ` (${skippedCount} skipped)` : ''}`
    );
  };

  const handleQuickUpdateNoteContent = async (note, nextContent) => {
    if (isReadOnlyTrip || !note) return;
    const updatedNote = {
      ...note,
      content: nextContent,
      updated_at: new Date().toISOString()
    };
    await queueSyncAction('trip_notes', 'update', updatedNote);
  };

  const handleFindNearbyFood = async (categoryFilter = 'all') => {
    if (!activeTrip) return;
    setFoodSearchLoading(true);
    setShowFoodModal(true);
    setFoodSearchProvider('');
    setFoodSearchError('');

    try {
      let lat = null;
      let lon = null;

      if (navigator.geolocation) {
        try {
          const geoPromise = new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 1500, maximumAge: 60000 });
          });
          const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(null), 1500));
          const pos = await Promise.race([geoPromise, timeoutPromise]);
          if (pos && pos.coords) {
            lat = pos.coords.latitude;
            lon = pos.coords.longitude;
            setUserCoords({ lat, lon });
          }
        } catch (e) {
          console.warn('Geolocation unavailable or timed out:', e);
        }
      }

      const activeTripItinIds = itineraries.filter(i => i.trip_id === activeTrip.id).map(i => i.place_id);
      const activeTripPlaces = places.filter(p => activeTripItinIds.includes(p.id));

      if ((!lat || !lon) && activeTripPlaces && activeTripPlaces.length > 0) {
        const validPlace = activeTripPlaces.find(p => p.latitude && p.longitude);
        if (validPlace) {
          lat = parseFloat(validPlace.latitude);
          lon = parseFloat(validPlace.longitude);
          setUserCoords({ lat, lon });
        }
      }

      if (!lat || !lon) {
        setNearbyRestaurants([]);
        setFoodSearchError('No current location or trip coordinates found. Please enable GPS.');
        return;
      }

    // Helper for category photo fallback
    const getPhotoForCategory = (cat, typeName = '') => {
      const t = (cat + ' ' + typeName).toLowerCase();
      if (t.includes('cafe') || t.includes('coffee')) {
        return 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=200&h=150&q=80';
      }
      if (t.includes('pizza') || t.includes('fast_food') || t.includes('burger')) {
        return 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=200&h=150&q=80';
      }
      if (t.includes('veg') || t.includes('salad')) {
        return 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=200&h=150&q=80';
      }
      return 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=200&h=150&q=80';
    };

      let queryKeyword = 'restaurant';
      let amenityType = 'restaurant|cafe|fast_food|food_court';
      if (categoryFilter === 'cafe') {
        queryKeyword = 'cafe';
        amenityType = 'cafe';
      } else if (categoryFilter === 'lunch') {
        queryKeyword = 'lunch';
        amenityType = 'restaurant|fast_food|food_court';
      } else if (categoryFilter === 'dinner') {
        queryKeyword = 'dinner';
        amenityType = 'restaurant|pub';
      } else if (categoryFilter === 'fast_food') {
        queryKeyword = 'fast food';
        amenityType = 'fast_food';
      } else if (categoryFilter === 'veg') {
        queryKeyword = 'vegetarian';
        amenityType = 'restaurant|cafe';
      }

      const apiKey = localStorage.getItem('google_maps_api_key');
      const googleMapsEnabled = localStorage.getItem('google_maps_enabled') !== 'false';

      let results = [];
      let providerUsed = '';
      let googleErrorLogged = '';

      // 1. Try Google Places API (New v1 REST Endpoint) if Key is present
      if (apiKey && googleMapsEnabled) {
        try {
          const googleController = new AbortController();
          const googleTimer = setTimeout(() => googleController.abort(), 4000);

          const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
            method: 'POST',
            signal: googleController.signal,
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': 'places.id,places.displayName,places.rating,places.formattedAddress,places.location,places.types,places.photos'
            },
            body: JSON.stringify({
              includedTypes: ['restaurant', 'cafe', 'bar'],
              maxResultCount: 20,
              locationRestriction: {
                circle: {
                  center: { latitude: lat, longitude: lon },
                  radius: 2000.0
                }
              }
            })
          });
          clearTimeout(googleTimer);

          if (res.ok) {
            const data = await res.json();
            if (data.places && Array.isArray(data.places) && data.places.length > 0) {
              results = data.places.map(p => {
                const rLat = p.location?.latitude || lat;
                const rLon = p.location?.longitude || lon;
                const distKm = getHaversine({ latitude: lat, longitude: lon }, { latitude: rLat, longitude: rLon });
                let photoUrl = getPhotoForCategory(categoryFilter, p.types?.join(' '));
                if (p.photos && p.photos[0] && p.photos[0].name) {
                  photoUrl = `https://places.googleapis.com/v1/${p.photos[0].name}/media?key=${apiKey}&maxHeightPx=200&maxWidthPx=300`;
                }
                return {
                  id: p.id || generateUUID(),
                  name: p.displayName?.text || 'Restaurant',
                  rating: p.rating || 4.3,
                  address: p.formattedAddress || '',
                  lat: rLat,
                  lon: rLon,
                  distanceMeters: Math.round(distKm * 1000),
                  isBookmarked: places.some(pl => pl.name && pl.name.toLowerCase().includes((p.displayName?.text || '').toLowerCase())),
                  types: p.types || [],
                  photoUrl: photoUrl
                };
              });
              providerUsed = 'Google Places (API v1)';
            }
          } else {
            const errText = await res.text().catch(() => '');
            googleErrorLogged = `Google Places API returned status ${res.status}: ${errText.substring(0, 80)}`;
          }
        } catch (err) {
          googleErrorLogged = `Google Places API fetch error: ${err.message}`;
        }
      } else if (googleMapsEnabled && !apiKey) {
        googleErrorLogged = 'Google Maps is enabled in Settings, but no Google Maps API Key was configured.';
      }

      // 2. High-Speed Bounded Nominatim Search around (lat, lon) within 2km box
      if (!results || results.length === 0) {
        try {
          const delta = 0.02; // ~2km box
          const minLon = lon - delta;
          const maxLon = lon + delta;
          const minLat = lat - delta;
          const maxLat = lat + delta;

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(queryKeyword)}&viewbox=${minLon},${maxLat},${maxLon},${minLat}&bounded=1&limit=40`;
          const osmRes = await fetch(nomUrl, { signal: controller.signal });
          clearTimeout(timer);

          if (osmRes.ok) {
            const data = await osmRes.json();
            if (Array.isArray(data) && data.length > 0) {
              results = data.map(item => {
                const rLat = parseFloat(item.lat);
                const rLon = parseFloat(item.lon);
                const distKm = getHaversine({ latitude: lat, longitude: lon }, { latitude: rLat, longitude: rLon });
                const name = item.display_name.split(',')[0];
                return {
                  id: item.place_id || generateUUID(),
                  name: name,
                  rating: 4.3,
                  address: item.display_name,
                  lat: rLat,
                  lon: rLon,
                  distanceMeters: Math.round(distKm * 1000),
                  isBookmarked: places.some(p => p.name && p.name.toLowerCase().includes(name.toLowerCase())),
                  types: [item.type || item.class || 'restaurant'],
                  photoUrl: getPhotoForCategory(categoryFilter, item.type || item.class || '')
                };
              });
              providerUsed = 'OpenStreetMap (Nominatim)';
            }
          }
        } catch (e) {
          console.warn('Nominatim search warning:', e);
        }
      }

      // 3. Overpass API Node Search fallback
      if (!results || results.length === 0) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 6000);
          const opQuery = `[out:json][timeout:5];node["amenity"~"${amenityType}"](around:2000,${lat},${lon});out 35;`;
          const opUrl = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(opQuery)}`;
          const opRes = await fetch(opUrl, { signal: controller.signal });
          clearTimeout(timer);

          if (opRes.ok) {
            const opData = await opRes.json();
            if (opData && Array.isArray(opData.elements) && opData.elements.length > 0) {
              results = opData.elements
                .filter(el => el.tags && (el.tags.name || el.tags['name:en']))
                .map(el => {
                  const rLat = el.lat;
                  const rLon = el.lon;
                  const distKm = getHaversine({ latitude: lat, longitude: lon }, { latitude: rLat, longitude: rLon });
                  const name = el.tags.name || el.tags['name:en'] || 'Nearby Spot';
                  const address = [el.tags['addr:street'], el.tags['addr:city']].filter(Boolean).join(', ') || 'Nearby Spot';
                  return {
                    id: `osm-${el.id}`,
                    name: name,
                    rating: 4.2,
                    address: address,
                    lat: rLat,
                    lon: rLon,
                    distanceMeters: Math.round(distKm * 1000),
                    isBookmarked: places.some(p => p.name && p.name.toLowerCase().includes(name.toLowerCase())),
                    types: [el.tags.amenity || 'restaurant'],
                    photoUrl: getPhotoForCategory(categoryFilter, el.tags.amenity || '')
                  };
                });
              providerUsed = 'OpenStreetMap (Overpass)';
            }
          }
        } catch (e) {
          console.warn('Overpass API query warning:', e);
        }
      }

      // Filter STRICTLY within 2km (2000 meters) and sort by distance
      const filteredWithin2Km = (results || [])
        .filter(r => r.distanceMeters <= 2000)
        .sort((a, b) => a.distanceMeters - b.distanceMeters);

      setFoodSearchProvider(providerUsed || 'OpenStreetMap');
      if (googleMapsEnabled && providerUsed !== 'Google Places (API v1)') {
        setFoodSearchError(googleErrorLogged || 'Google Places API request returned no results or was denied. Reverted to OpenStreetMap.');
      } else {
        setFoodSearchError('');
      }

      setNearbyRestaurants(filteredWithin2Km.slice(0, 20));
    } catch (err) {
      console.error('Failed to find food:', err);
    } finally {
      setFoodSearchLoading(false);
    }
  };

  // Date list helper
  const getItineraryDays = (trip) => {
    if (!trip) return [];
    const len = trip.length || 1;
    const days = [];
    for (let i = 1; i <= len; i++) {
      let dateStr = `Day ${i}`;
      let actualDate = '';
      let formattedActualDate = '';
      if (trip.start_date && trip.start_date !== 'null' && !isNaN(Date.parse(trip.start_date))) {
        const startDateObj = new Date(trip.start_date);
        startDateObj.setDate(startDateObj.getDate() + (i - 1));
        actualDate = startDateObj.toISOString().split('T')[0];
        formattedActualDate = formatAppDate(actualDate);
        dateStr = `Day ${i} (${formattedActualDate})`;
      }
      days.push({
        dayNumber: i,
        label: dateStr,
        date: actualDate || `Day ${i}`,
        formattedDate: formattedActualDate
      });
    }
    return days;
  };

  const formatStartDate = (date) => {
    if (!date || date === 'null' || date === 'undefined') return 'No Date Set';
    return formatAppDate(date);
  };

  const currentTrip = useMemo(() => {
    if (activeTrip) {
      const found = trips.find(t => String(t.id) === String(activeTrip.id));
      if (found) return found;
    }
    if (trips.length === 0) return null;
    const today = new Date().toISOString().split('T')[0];
    const dbActiveTrip = trips.find(t => {
      const notesObj = safeParseNotes(t.notes);
      return notesObj.isActive === true;
    });
    if (dbActiveTrip) return dbActiveTrip;
    const ongoingAndUpcoming = trips.filter(t => {
      const start = t.start_date || '';
      const end = t.end_date || '';
      const isOngoing = start && end && today >= start && today <= end;
      const isUpcoming = start && start > today;
      return isOngoing || isUpcoming;
    });
    if (ongoingAndUpcoming.length > 0) {
      const sorted = [...ongoingAndUpcoming].sort((a, b) => {
        const aStart = a.start_date || '';
        const aEnd = a.end_date || '';
        const bStart = b.start_date || '';
        const bEnd = b.end_date || '';
        const aIsOngoing = aStart && aEnd && today >= aStart && today <= aEnd;
        const bIsOngoing = bStart && bEnd && today >= bStart && today <= bEnd;
        if (aIsOngoing && !bIsOngoing) return -1;
        if (!aIsOngoing && bIsOngoing) return 1;
        if (aIsOngoing && bIsOngoing) return bStart.localeCompare(aStart);
        return aStart.localeCompare(bStart);
      });
      return sorted[0];
    }
    return trips[0] || null;
  }, [activeTrip, trips]);

  const itineraryDays = getItineraryDays(currentTrip);

  // Determine active date showing in UI
  const displayDayStr = itineraryDays.map(d => d.date).includes(currentDayStr) ? currentDayStr : (itineraryDays[0]?.date || '');
  const activeDayObj = itineraryDays.find(d => d.date === displayDayStr);

  // Active day stops matching date, label, or Day N
  const activeDayStops = useMemo(() => {
    if (!currentTrip) return [];
    return itineraries.filter(i => {
      if (String(i.trip_id) !== String(currentTrip.id)) return false;
      if (i.date === displayDayStr) return true;
      if (activeDayObj && i.date === activeDayObj.label) return true;
      if (activeDayObj && typeof i.date === 'string' && i.date.startsWith('Day ') && activeDayObj.dayNumber === parseInt(i.date.replace('Day ', ''), 10)) return true;
      return false;
    }).sort((a, b) => (a.sequence_order || 0) - (b.sequence_order || 0));
  }, [itineraries, currentTrip, displayDayStr, activeDayObj]);

  const sortedActivePlaces = useMemo(() => {
    if (!currentTrip) return [];
    const activePlaces = places.filter(p => p.is_folder !== 1);
    return [...activePlaces].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [places, currentTrip]);

  const findUserAddress = (addrId) => {
    if (!addrId || !Array.isArray(userAddresses)) return null;
    const strId = String(addrId).trim();
    return userAddresses.find(a => 
      String(a.id) === strId || 
      `home_${a.id}` === strId || 
      (a.label && a.label.toLowerCase() === strId.toLowerCase()) || 
      (a.address && a.address.toLowerCase() === strId.toLowerCase())
    ) || null;
  };

  const activeDayIndex = useMemo(() => {
    if (!itineraryDays || itineraryDays.length === 0) return 0;
    const idx = itineraryDays.findIndex(d => 
      d.date === displayDayStr || 
      d.label === displayDayStr || 
      (typeof displayDayStr === 'string' && displayDayStr.startsWith('Day ') && d.dayNumber === parseInt(displayDayStr.replace('Day ', ''), 10))
    );
    return idx !== -1 ? idx : 0;
  }, [itineraryDays, displayDayStr]);

  const currentDayColor = activeDayIndex !== -1 ? getDayColor(activeDayIndex) : 'var(--accent-primary)';
  const isFirstDay = activeDayIndex === 0;
  const isLastDay = activeDayIndex === itineraryDays.length - 1;

  const notesObj = safeParseNotes(currentTrip?.notes);
  const hotelsObj = notesObj.hotels || {};
  const dayEndpoints = notesObj.dayEndpoints || {};
  const dayStayBehaviors = notesObj.dayStayBehaviors || {};
  const segmentTransport = notesObj.segmentTransport || {};
  const rawDayLocations = notesObj.dayLocations || {};
  const dayLocations = {};
  Object.keys(rawDayLocations).forEach(k => {
    const v = rawDayLocations[k];
    dayLocations[k] = Array.isArray(v) ? (v[0] ? String(v[0]) : '') : (v ? String(v) : '');
  });

  const dayEndpointConfig = dayEndpoints[displayDayStr] || (activeDayObj ? dayEndpoints[activeDayObj.label] : null) || (activeDayObj ? dayEndpoints[`Day ${activeDayObj.dayNumber}`] : null) || {};
  const startFromHome = dayEndpointConfig.startFromHome ?? (isFirstDay && Boolean(currentTrip?.start_address_id));
  const lastDayGoHome = dayEndpointConfig.lastDayGoHome ?? (isLastDay && Boolean(currentTrip?.stop_address_id));
  const driveToStayFirst = dayEndpointConfig.driveToStayFirst ?? false;
  const stayBehavior = dayStayBehaviors[displayDayStr] || (activeDayObj ? dayStayBehaviors[activeDayObj.label] : null) || (activeDayObj ? dayStayBehaviors[`Day ${activeDayObj.dayNumber}`] : null) || 'stay_night';

  const hotelPlaceId = hotelsObj[displayDayStr] || (activeDayObj ? hotelsObj[activeDayObj.label] : null) || (activeDayObj ? hotelsObj[`Day ${activeDayObj.dayNumber}`] : null);
  const hotelPlace = hotelPlaceId ? combinedPlaces.find(p => String(p.id) === String(hotelPlaceId)) : null;
  const startAddrObj = (isFirstDay && currentTrip?.start_address_id && startFromHome) ? findUserAddress(currentTrip.start_address_id) : null;
  const stopAddrObj = (isLastDay && currentTrip?.stop_address_id && lastDayGoHome) ? findUserAddress(currentTrip.stop_address_id) : null;

  const assignedDayLocId = dayLocations[displayDayStr] || (activeDayObj ? dayLocations[activeDayObj.label] : null) || (activeDayObj ? dayLocations[`Day ${activeDayObj.dayNumber}`] : null) || '';
  const assignedDayLocObj = (locations || []).find(l => String(l.id) === String(assignedDayLocId)) || null;
  const assignedDayLocName = assignedDayLocObj?.name || '';

  // Offline-first Open-Meteo Weather for Trip Mode active day
  const [weatherPrefs, setWeatherPrefs] = useState(() => getWeatherPrefs());
  const [tripWeatherState, setTripWeatherState] = useState({ days: {}, fromCache: false, isStale: false, cachedAt: null });
  const [pointFallbackWx, setPointFallbackWx] = useState(null);
  const [showWeatherDetails, setShowWeatherDetails] = useState(false);

  useEffect(() => {
    const onWxPrefs = (e) => setWeatherPrefs(e.detail || getWeatherPrefs());
    window.addEventListener('tb_weather_prefs_changed', onWxPrefs);
    return () => window.removeEventListener('tb_weather_prefs_changed', onWxPrefs);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!currentTrip?.id || !weatherPrefs.enabled) {
      setTripWeatherState({ days: {}, fromCache: false, isStale: false, cachedAt: null });
      return;
    }
    loadTripWeather(currentTrip.id, token).then((res) => {
      if (!cancelled && res) {
        setTripWeatherState({
          days: res.enabled ? (res.days || {}) : {},
          fromCache: Boolean(res.fromCache),
          isStale: Boolean(res.isStale),
          cachedAt: res.cachedAt || null
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrip?.id, currentTrip?.start_date, currentTrip?.notes, token, weatherPrefs.enabled]);

  const activeDayWeatherFromTrip = tripWeatherState.days?.[displayDayStr] || null;

  useEffect(() => {
    let cancelled = false;
    setShowWeatherDetails(false);
    if (!weatherPrefs.enabled || activeDayWeatherFromTrip) {
      setPointFallbackWx(null);
      return;
    }
    const coordSource =
      (assignedDayLocObj?.latitude != null && assignedDayLocObj?.longitude != null && assignedDayLocObj) ||
      (hotelPlace?.latitude != null && hotelPlace?.longitude != null && hotelPlace) ||
      null;
    if (!coordSource) {
      setPointFallbackWx(null);
      return;
    }
    loadPointWeather(coordSource.latitude, coordSource.longitude, token).then((res) => {
      if (!cancelled && res?.enabled && res.weather) {
        setPointFallbackWx({
          weather: res.weather,
          isStale: Boolean(res.isStale),
          cachedAt: res.cachedAt || null
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [displayDayStr, activeDayWeatherFromTrip, assignedDayLocObj?.latitude, assignedDayLocObj?.longitude, hotelPlace?.latitude, hotelPlace?.longitude, token, weatherPrefs.enabled]);

  const activeTripModeWeather = weatherPrefs.enabled
    ? (activeDayWeatherFromTrip || pointFallbackWx?.weather || null)
    : null;
  const activeWeatherIsStale = activeDayWeatherFromTrip ? tripWeatherState.isStale : Boolean(pointFallbackWx?.isStale);
  const activeWeatherCachedAt = activeDayWeatherFromTrip ? tripWeatherState.cachedAt : (pointFallbackWx?.cachedAt || null);

  // Inter-day location & stay transition detection for Trip Mode
  const prevDay = activeDayIndex > 0 ? itineraryDays[activeDayIndex - 1] : null;
  const nextDay = activeDayIndex < itineraryDays.length - 1 ? itineraryDays[activeDayIndex + 1] : null;

  const prevHotelId = prevDay ? (hotelsObj[prevDay.date] || (prevDay.label ? hotelsObj[prevDay.label] : null) || hotelsObj[`Day ${prevDay.dayNumber}`] || null) : null;
  const prevHotelPlace = prevHotelId ? combinedPlaces.find(p => String(p.id) === String(prevHotelId)) : null;
  const prevLocId = prevDay ? (dayLocations[prevDay.date] || (prevDay.label ? dayLocations[prevDay.label] : null) || dayLocations[`Day ${prevDay.dayNumber}`] || null) : null;
  const curLocId = assignedDayLocId;

  const isLocationOrStayChanged = Boolean(prevDay) && (
    (curLocId && prevLocId && String(curLocId) !== String(prevLocId)) ||
    (hotelPlaceId && prevHotelId && String(hotelPlaceId) !== String(prevHotelId)) ||
    (!prevHotelId && Boolean(hotelPlaceId) && Boolean(prevLocId || curLocId))
  );

  // Assemble complete day elements in chronological flow
  const dayElements = useMemo(() => {
    const elems = [];

    // 1. Depart Stay / Check-in
    if (isFirstDay) {
      if (hotelPlace && Boolean(driveToStayFirst)) {
        elems.push({
          place: hotelPlace,
          isFixedEndpoint: true,
          endpointType: 'stay_origin',
          label: `🏨 Check-in / Bag Drop: ${hotelPlace.name}`
        });
      }
    } else if (isLocationOrStayChanged) {
      // Transition Day: Depart from previous hotel/stay if available
      if (prevHotelPlace) {
        elems.push({
          place: prevHotelPlace,
          isFixedEndpoint: true,
          endpointType: 'stay_origin',
          label: `🏨 Depart: ${prevHotelPlace.name}`
        });
      }
      // If Transit to Stay First is checked, drop bags / check-in at new hotel first
      if (hotelPlace && Boolean(driveToStayFirst)) {
        elems.push({
          place: hotelPlace,
          isFixedEndpoint: true,
          endpointType: 'stay_checkin',
          label: `🏨 Check-in / Bag Drop: ${hotelPlace.name}`
        });
      }
    } else if (hotelPlace && (stayBehavior === 'stay_night' || stayBehavior === 'checkout')) {
      // Regular Day (same hotel/location)
      const firstItemIsHotel = activeDayStops.length > 0 && String(activeDayStops[0].place_id) === String(hotelPlace.id);
      if (!firstItemIsHotel) {
        elems.push({
          place: hotelPlace,
          isFixedEndpoint: true,
          endpointType: 'stay_origin',
          label: stayBehavior === 'checkout' ? `🏨 Checkout: ${hotelPlace.name}` : `🏨 Stay: ${hotelPlace.name}`
        });
      }
    }

    // 2. Sightseeing Stops
    activeDayStops.forEach(item => {
      const stopPlace = combinedPlaces.find(p => String(p.id) === String(item.place_id)) || {
        id: item.place_id || item.id,
        name: item.notes || 'Scheduled Stop',
        category: 'Sightseeing'
      };
      elems.push({ place: stopPlace, itemObj: item, isHotel: false });
    });

    // 3. Closing Endpoints (Stay overnight / Next stay for intermediate days)
    if (!isLastDay && hotelPlace && (stayBehavior === 'stay_night' || stayBehavior === 'late_checkin')) {
      const lastItem = activeDayStops[activeDayStops.length - 1];
      const lastItemIsHotel = lastItem && String(lastItem.place_id) === String(hotelPlace.id);
      if (!lastItemIsHotel) {
        elems.push({
          place: hotelPlace,
          isFixedEndpoint: true,
          endpointType: 'stay_return',
          label: stayBehavior === 'late_checkin' ? `🏨 Late Check-in: ${hotelPlace.name}` : `🏨 Stay: ${hotelPlace.name}`
        });
      }
    } else if (stayBehavior === 'checkout' && !isLastDay && nextDay) {
      const nextHotelId = hotelsObj[nextDay.date] || (nextDay.label ? hotelsObj[nextDay.label] : null) || hotelsObj[`Day ${nextDay.dayNumber}`];
      const nextHotelPlace = nextHotelId ? combinedPlaces.find(p => String(p.id) === String(nextHotelId)) : null;
      const nextLocId = dayLocations[nextDay.date] || (nextDay.label ? dayLocations[nextDay.label] : null) || dayLocations[`Day ${nextDay.dayNumber}`];
      const nextLocObj = nextLocId ? (locations || []).find(l => String(l.id) === String(nextLocId)) : null;

      if (nextHotelPlace) {
        elems.push({
          place: nextHotelPlace,
          isFixedEndpoint: true,
          endpointType: 'next_stay',
          label: `🏨 Next Stay: ${nextHotelPlace.name}`
        });
      } else if (nextLocObj) {
        elems.push({
          place: {
            ...nextLocObj,
            id: `next_loc_${nextLocObj.id}`,
            name: nextLocObj.name,
            category: 'Location',
            is_location: true
          },
          isFixedEndpoint: true,
          endpointType: 'next_location',
          label: `📍 Next Location: ${nextLocObj.name}`
        });
      }
    }

    return elems;
  }, [isFirstDay, isLastDay, isLocationOrStayChanged, prevHotelPlace, driveToStayFirst, hotelPlace, stayBehavior, activeDayStops, combinedPlaces, nextDay, hotelsObj, dayLocations, locations]);

  // Compute segment distances across dayElements
  const distancesList = useMemo(() => {
    const list = [];
    for (let i = 1; i < dayElements.length; i++) {
      const p1 = dayElements[i - 1].place;
      const p2 = dayElements[i].place;
      if (p1 && p2) {
        const segKey = `${displayDayStr}_${p1.id}_${p2.id}`;
        const segConfig = segmentTransport[segKey] || {};
        const mode = segConfig.mode || 'drive';

        if (p1.latitude === p2.latitude && p1.longitude === p2.longitude) {
          list.push({ distance: 0, duration: 0, mode });
          continue;
        }

        if (mode === 'flight') {
          const hav = Math.round(getHaversine(p1, p2) * 10) / 10;
          const customDur = segConfig.durationMinutes ? parseInt(segConfig.durationMinutes, 10) : Math.round(hav / 800 * 60) + 60;
          list.push({ distance: hav, duration: customDur, mode: 'flight', notes: segConfig.notes });
        } else if (mode === 'train' || mode === 'ferry') {
          const hav = Math.round(getHaversine(p1, p2) * 10) / 10;
          const customDur = segConfig.durationMinutes ? parseInt(segConfig.durationMinutes, 10) : Math.round(hav / (mode === 'train' ? 100 : 30) * 60);
          list.push({ distance: hav, duration: customDur, mode, notes: segConfig.notes });
        } else {
          const key = `${p1.id}-${p2.id}`;
          let distObj = distances[key];
          if (distObj === undefined) {
            fetchOSRMDistance(p1, p2);
            const hav = getHaversine(p1, p2);
            distObj = { distance: hav, duration: Math.round(hav / 40 * 60), mode };
          } else if (typeof distObj === 'object') {
            distObj = { ...distObj, mode };
          } else {
            distObj = { distance: distObj, duration: 0, mode };
          }
          if (segConfig.durationMinutes) {
            distObj = { ...distObj, duration: parseInt(segConfig.durationMinutes, 10), notes: segConfig.notes };
          }
          list.push(distObj);
        }
      } else {
        list.push({ distance: 0, duration: 0, mode: 'drive' });
      }
    }
    return list;
  }, [dayElements, distances, segmentTransport, displayDayStr]);

  // Persist uncalculated distances to local database
  useEffect(() => {
    if (!currentTrip || activeDayStops.length < 2 || combinedPlaces.length === 0) return;

    const runRecalculate = async () => {
      for (let idx = 1; idx < activeDayStops.length; idx++) {
        const currentItem = activeDayStops[idx];
        const prevItem = activeDayStops[idx - 1];
        const p1 = combinedPlaces.find(p => p.id === prevItem.place_id);
        const p2 = combinedPlaces.find(p => p.id === currentItem.place_id);
        if (p1 && p2) {
          let expectedDistance = 0;
          let expectedDuration = 0;

          const key = `${p1.id}-${p2.id}`;
          if (distances[key] !== undefined) {
            const distObj = distances[key];
            if (typeof distObj === 'object') {
              expectedDistance = parseFloat(distObj.distance) || 0;
              expectedDuration = parseFloat(distObj.duration) || 0;
            } else {
              expectedDistance = parseFloat(distObj) || 0;
              expectedDuration = 0;
            }
          } else {
            fetchOSRMDistance(p1, p2);
            continue;
          }

          const needsRecalculate = currentItem.distance_from_prev === null || 
                                   currentItem.distance_from_prev === undefined ||
                                   currentItem.distance_from_prev === -1;
          
          if (!needsRecalculate) continue;

          await queueSyncAction('itinerary_items', 'update', {
            ...currentItem,
            distance_from_prev: expectedDistance,
            duration_from_prev: expectedDuration
          });
        }
      }
    };

    runRecalculate();
  }, [currentTrip, activeDayStops, combinedPlaces, distances]);

  const isCurrentlyActive = currentTrip && (() => {
    const notesObj = safeParseNotes(currentTrip.notes);
    return notesObj.isActive === true;
  })();

  const isReadOnlyTrip = Boolean(currentTrip && currentTrip.shared_permission === 'view');

  // Fetch OwnTracks auto-check-in candidates on day load (owner trips, online-only, zero overhead if unconfigured)
  const isSharedWithMeTrip = Boolean(currentTrip?.shared_permission && currentTrip.shared_permission !== 'owner');

  useEffect(() => {
    let cancelled = false;
    const isIsoDay = /^\d{4}-\d{2}-\d{2}$/.test(displayDayStr || '');
    if (!token || !currentTrip?.id || isSharedWithMeTrip || !isIsoDay) {
      setCheckinCandidates([]);
      return undefined;
    }

    const fetchCandidates = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const tzOffset = new Date().getTimezoneOffset();
        const res = await fetch(
          `/api/owntracks/checkin-candidates/${currentTrip.id}?date=${encodeURIComponent(displayDayStr)}&tzOffsetMinutes=${tzOffset}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          setCheckinCandidates(Array.isArray(data?.candidates) ? data.candidates : []);
        }
      } catch (_) {
        // Offline or network error: fail silently without disrupting Trip Mode
      }
    };

    fetchCandidates();

    const onOnline = () => {
      fetchCandidates();
    };
    const onOwnTracksUpdate = (e) => {
      const force = Boolean(e?.detail?.force);
      const now = Date.now();
      if (!force && now - lastCheckinWsPollRef.current < 120000) return;
      lastCheckinWsPollRef.current = now;
      fetchCandidates();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('owntracks_ping_received', onOwnTracksUpdate);
    window.addEventListener('owntracks_logs_updated', onOwnTracksUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('owntracks_ping_received', onOwnTracksUpdate);
      window.removeEventListener('owntracks_logs_updated', onOwnTracksUpdate);
    };
  }, [currentTrip?.id, isSharedWithMeTrip, displayDayStr, token]);

  const visibleCheckinCandidates = useMemo(() => {
    if (!currentTrip?.id || !displayDayStr || checkinCandidates.length === 0) return [];
    const nowMs = Date.now();
    return checkinCandidates.filter((cand) => {
      const attentionId = `ot_checkin_${currentTrip.id}_${cand.placeId}_${displayDayStr}`;
      const dismissal = attentionDismissals?.[attentionId];
      if (dismissal?.status === 'ignored') return false;
      if (dismissal?.status === 'snoozed' && dismissal.until) {
        const untilMs = new Date(dismissal.until).getTime();
        if (Number.isFinite(untilMs) && untilMs > nowMs) return false;
      }
      const localPlace = places.find((p) => String(p.id) === String(cand.placeId));
      if (localPlace && Number(localPlace.visited) === 1) return false;
      return true;
    });
  }, [checkinCandidates, currentTrip?.id, displayDayStr, places, dismissedCheckinTick, attentionDismissals]);

  const leadCheckinCandidate = visibleCheckinCandidates[0] || null;

  const handleConfirmCheckinCandidate = async (cand) => {
    if (!cand || isReadOnlyTrip || markingCheckinId) return;
    setMarkingCheckinId(cand.placeId);
    try {
      const targetPlace = places.find((p) => String(p.id) === String(cand.placeId));
      if (targetPlace) {
        await queueSyncAction('places', 'update', { ...targetPlace, visited: 1 });
        const parentLoc = locations.find((l) => String(l.id) === String(targetPlace.location_id));
        if (parentLoc && Number(parentLoc.visited) !== 1) {
          await queueSyncAction('locations', 'update', { ...parentLoc, visited: 1 });
        }
      }
      setCheckinCandidates((prev) => prev.filter((c) => String(c.placeId) !== String(cand.placeId)));
      showToast(`Marked "${cand.placeName}" visited ✓`);
    } finally {
      setMarkingCheckinId(null);
    }
  };

  const handleDismissCheckinCandidate = (cand) => {
    if (!cand || !currentTrip?.id || !displayDayStr) return;
    const attentionId = `ot_checkin_${currentTrip.id}_${cand.placeId}_${displayDayStr}`;
    ignoreAttentionItem(attentionId, { userId, token });
    setDismissedCheckinTick((t) => t + 1);
  };

  const getMemberName = (memberId) => {
    if (!memberId || memberId === 'self') {
      if (currentTrip && currentTrip.shared_permission) {
        return currentTrip.owner_display_name || currentTrip.owner_username || 'Trip Owner';
      }
      return 'Me (You)';
    }
    const matched = people.find(p => String(p.id) === String(memberId));
    return matched ? matched.name : 'Companion';
  };

  const tripSplitConfig = useMemo(() => {
    if (!currentTrip) {
      return {
        compIds: [],
        tripPeople: [],
        mainMemberIds: ['self'],
        splitCount: 1,
        isSplitConfigured: false
      };
    }
    let compIds = [];
    try {
      compIds = typeof currentTrip.companions === 'string' ? JSON.parse(currentTrip.companions) : (currentTrip.companions || []);
    } catch (e) {
      compIds = [];
    }
    if (!Array.isArray(compIds)) compIds = [];
    const tripPeople = people.filter(p => compIds.some(cid => String(cid) === String(p.id)));
    const parsedNotes = safeParseNotes(currentTrip.notes);

    let mainMemberIds;
    if (Array.isArray(parsedNotes.splitMainMembers) && parsedNotes.splitMainMembers.length > 0) {
      const validSaved = parsedNotes.splitMainMembers
        .map(id => String(id))
        .filter(id => id === 'self' || compIds.some(cid => String(cid) === id));
      if (
        validSaved.length === 1 &&
        validSaved[0] === 'self' &&
        compIds.length > 0 &&
        !parsedNotes.splitMainMembersCustomized
      ) {
        mainMemberIds = ['self', ...compIds.map(id => String(id))];
      } else {
        mainMemberIds = validSaved.includes('self') ? validSaved : ['self', ...validSaved];
      }
    } else {
      mainMemberIds = ['self', ...compIds.map(id => String(id))];
    }
    mainMemberIds = Array.from(new Set(mainMemberIds));
    if (mainMemberIds.length === 0) mainMemberIds = ['self'];

    const defaultCount = Math.max(1, mainMemberIds.length);
    const parsedSplitCount = parseInt(parsedNotes.splitCount, 10);
    const splitCount = (!isNaN(parsedSplitCount) && parsedSplitCount >= 1)
      ? ((parsedSplitCount === 1 && mainMemberIds.length > 1 && !parsedNotes.splitMainMembersCustomized) ? defaultCount : parsedSplitCount)
      : defaultCount;

    const isSplitConfigured =
      compIds.length > 0 ||
      splitCount > 1 ||
      mainMemberIds.length > 1 ||
      Boolean(parsedNotes.splitCount) ||
      Boolean(parsedNotes.splitMainMembers);

    return {
      compIds,
      tripPeople,
      mainMemberIds,
      splitCount,
      isSplitConfigured
    };
  }, [currentTrip, people]);

  const expenseSplitSummary = useMemo(() => {
    const splitCount = Math.max(1, tripSplitConfig.splitCount);
    const mainIds = tripSplitConfig.mainMemberIds;
    const tripExps = currentTrip ? expenses.filter(e => String(e.trip_id) === String(currentTrip.id)) : [];
    const tripRates = currentTrip ? rates.filter(r => String(r.trip_id) === String(currentTrip.id)) : [];
    let baseCur = userBaseCurrency || 'USD';
    if (currentTrip?.notes) {
      const parsed = safeParseNotes(currentTrip.notes);
      if (parsed.baseCurrency) baseCur = parsed.baseCurrency;
    }

    const participantSet = new Set(['self', ...mainIds.map(id => String(id))]);
    tripSplitConfig.tripPeople.forEach(p => participantSet.add(String(p.id)));
    tripExps.forEach(exp => {
      if (exp.paid_by) participantSet.add(String(exp.paid_by));
      if (exp.for_member) participantSet.add(String(exp.for_member));
    });

    const participantIds = Array.from(participantSet);
    const paidAllByMember = {};
    const paidSplitByMember = {};
    const paidPersonalByMember = {};
    const paidOnBehalfByMember = {};
    const owedDirectByMember = {};
    participantIds.forEach(id => {
      paidAllByMember[id] = 0;
      paidSplitByMember[id] = 0;
      paidPersonalByMember[id] = 0;
      paidOnBehalfByMember[id] = 0;
      owedDirectByMember[id] = 0;
    });

    let totalAllExpenses = 0;
    let totalSplitExpenses = 0;
    let totalPersonalExpenses = 0;
    let hasBehalfExpenses = false;

    tripExps.forEach(exp => {
      let converted = parseFloat(exp.amount) || 0;
      if (exp.currency && exp.currency !== baseCur) {
        const matchedRate = tripRates.find(r => r.currency === exp.currency);
        if (matchedRate && matchedRate.rate) {
          converted = converted * matchedRate.rate;
        }
      }
      const rawPayer = exp.paid_by ? String(exp.paid_by) : 'self';
      const payer = participantSet.has(rawPayer) ? rawPayer : 'self';
      paidAllByMember[payer] = (paidAllByMember[payer] || 0) + converted;
      totalAllExpenses += converted;

      if (Number(exp.is_split) === 1) {
        totalSplitExpenses += converted;
        paidSplitByMember[payer] = (paidSplitByMember[payer] || 0) + converted;
      } else {
        totalPersonalExpenses += converted;
        const rawFor = exp.for_member ? String(exp.for_member) : null;
        const beneficiary = (rawFor && participantSet.has(rawFor)) ? rawFor : payer;
        if (beneficiary !== payer) {
          hasBehalfExpenses = true;
          paidOnBehalfByMember[payer] = (paidOnBehalfByMember[payer] || 0) + converted;
          owedDirectByMember[beneficiary] = (owedDirectByMember[beneficiary] || 0) + converted;
        } else {
          paidPersonalByMember[payer] = (paidPersonalByMember[payer] || 0) + converted;
        }
      }
    });

    const perMemberShare = totalSplitExpenses / splitCount;
    const isSelfMain = mainIds.some(mid => String(mid) === 'self');
    const mySplitShare = isSelfMain ? perMemberShare : 0;
    const myPersonalSpend = (paidPersonalByMember['self'] || 0) + (owedDirectByMember['self'] || 0);
    const myTotalTripSpend = mySplitShare + myPersonalSpend;
    const myOutOfPocketPaid = paidAllByMember['self'] || 0;
    const myNetBalance =
      ((paidSplitByMember['self'] || 0) - mySplitShare) +
      (paidOnBehalfByMember['self'] || 0) -
      (owedDirectByMember['self'] || 0);

    const allParticipants = participantIds.map(id => {
      const isMain = mainIds.some(mid => String(mid) === String(id));
      const paidSplit = paidSplitByMember[id] || 0;
      const paidOnBehalfOfOthers = paidOnBehalfByMember[id] || 0;
      const paidPersonalOwn = paidPersonalByMember[id] || 0;
      const paidPersonal = paidPersonalOwn + paidOnBehalfOfOthers;
      const paidTotal = paidAllByMember[id] || 0;
      const owedDirectToOthers = owedDirectByMember[id] || 0;
      const personalSpend = paidPersonalOwn + owedDirectToOthers;
      const owedShare = isMain ? perMemberShare : 0;
      const actualTripCost = owedShare + personalSpend;
      const netBalance = (paidSplit - owedShare) + paidOnBehalfOfOthers - owedDirectToOthers;
      return {
        id,
        name: getMemberName(id),
        isMain,
        paidSplit,
        paidPersonal,
        paidOnBehalfOfOthers,
        owedDirectToOthers,
        paidTotal,
        personalSpend,
        owedShare,
        actualTripCost,
        netBalance
      };
    });

    // Exclude non-paying non-main members from the Member Spend & Split Balance Breakdown
    const participants = allParticipants.filter(
      p => p.isMain || p.paidTotal > 0.009 || p.actualTripCost > 0.009 || Math.abs(p.netBalance) > 0.009
    );

    // ==========================================
    // Compute Bilateral Pairwise Settlements ("Who owes whom")
    // ==========================================
    // 1. Direct On-Behalf (Personal) Debts:
    //    When Payer P pays for Beneficiary B (B != P): B directly owes P 100% of the expense.
    // 2. Shared Split Pool Debts:
    //    When Payer P pays for a split expense: each Main Member M (M != P) owes P their share (amount / divisor).
    // 3. Bilateral Netting:
    //    For each pair of individuals (A, B): net their mutual debts against each other so at most one transfer occurs between A and B.

    const pairwiseDebts = {};
    participantIds.forEach(id1 => {
      pairwiseDebts[id1] = {};
      participantIds.forEach(id2 => {
        pairwiseDebts[id1][id2] = 0;
      });
    });

    // 1. Add Direct On-Behalf (Personal) Debts & Shared Split Pool Debts
    tripExps.forEach(exp => {
      let converted = parseFloat(exp.amount) || 0;
      if (exp.currency && exp.currency !== baseCur) {
        const matchedRate = tripRates.find(r => r.currency === exp.currency);
        if (matchedRate && matchedRate.rate) {
          converted = converted * matchedRate.rate;
        }
      }
      const rawPayer = exp.paid_by ? String(exp.paid_by) : 'self';
      const payer = participantSet.has(rawPayer) ? rawPayer : 'self';

      if (Number(exp.is_split) === 1) {
        const share = splitCount > 0 ? (converted / splitCount) : 0;
        mainIds.forEach(mId => {
          if (String(mId) !== String(payer)) {
            const debtorId = String(mId);
            const creditorId = String(payer);
            if (!pairwiseDebts[debtorId]) pairwiseDebts[debtorId] = {};
            pairwiseDebts[debtorId][creditorId] = (pairwiseDebts[debtorId][creditorId] || 0) + share;
          }
        });
      } else {
        const rawFor = exp.for_member ? String(exp.for_member) : null;
        const beneficiary = (rawFor && participantSet.has(rawFor)) ? rawFor : payer;
        if (beneficiary !== payer) {
          const debtorId = String(beneficiary);
          const creditorId = String(payer);
          if (!pairwiseDebts[debtorId]) pairwiseDebts[debtorId] = {};
          pairwiseDebts[debtorId][creditorId] = (pairwiseDebts[debtorId][creditorId] || 0) + converted;
        }
      }
    });

    // 2. Bilateral Netting for each pair
    const settlements = [];
    for (let i = 0; i < participantIds.length; i++) {
      for (let j = i + 1; j < participantIds.length; j++) {
        const idA = participantIds[i];
        const idB = participantIds[j];

        const grossAOwesB = (pairwiseDebts[idA] && pairwiseDebts[idA][idB]) || 0;
        const grossBOwesA = (pairwiseDebts[idB] && pairwiseDebts[idB][idA]) || 0;
        const netDiff = grossAOwesB - grossBOwesA;

        if (Math.abs(netDiff) > 0.009) {
          const debtorId = netDiff > 0 ? idA : idB;
          const creditorId = netDiff > 0 ? idB : idA;
          const transferAmt = Math.abs(netDiff);
          const debtorName = getMemberName(debtorId);
          const creditorName = getMemberName(creditorId);

          let directDebtorOwesCreditor = 0;
          let directCreditorOwesDebtor = 0;
          let grossSplitDebtorOwesCreditor = 0;
          let grossSplitCreditorOwesDebtor = 0;

          const debtorIsMain = mainIds.some(mid => String(mid) === String(debtorId));
          const creditorIsMain = mainIds.some(mid => String(mid) === String(creditorId));

          tripExps.forEach(exp => {
            let converted = parseFloat(exp.amount) || 0;
            if (exp.currency && exp.currency !== baseCur) {
              const matchedRate = tripRates.find(r => r.currency === exp.currency);
              if (matchedRate && matchedRate.rate) {
                converted = converted * matchedRate.rate;
              }
            }
            const rawPayer = exp.paid_by ? String(exp.paid_by) : 'self';
            const payer = participantSet.has(rawPayer) ? rawPayer : 'self';

            if (Number(exp.is_split) === 1) {
              const share = splitCount > 0 ? (converted / splitCount) : 0;
              if (String(payer) === String(creditorId) && debtorIsMain) {
                grossSplitDebtorOwesCreditor += share;
              }
              if (String(payer) === String(debtorId) && creditorIsMain) {
                grossSplitCreditorOwesDebtor += share;
              }
            } else {
              const rawFor = exp.for_member ? String(exp.for_member) : null;
              const beneficiary = (rawFor && participantSet.has(rawFor)) ? rawFor : payer;
              if (String(payer) === String(creditorId) && String(beneficiary) === String(debtorId)) {
                directDebtorOwesCreditor += converted;
              }
              if (String(payer) === String(debtorId) && String(beneficiary) === String(creditorId)) {
                directCreditorOwesDebtor += converted;
              }
            }
          });

          const noteParts = [];
          if (directDebtorOwesCreditor > 0.005) {
            noteParts.push(`${creditorName} paid for ${debtorName}: +${directDebtorOwesCreditor.toFixed(2)} ${baseCur}`);
          }
          if (grossSplitDebtorOwesCreditor > 0.005) {
            noteParts.push(`${debtorName}'s split share of ${creditorName}'s spend: +${grossSplitDebtorOwesCreditor.toFixed(2)} ${baseCur}`);
          }
          if (directCreditorOwesDebtor > 0.005) {
            noteParts.push(`less ${debtorName} paid for ${creditorName}: −${directCreditorOwesDebtor.toFixed(2)} ${baseCur}`);
          }
          if (grossSplitCreditorOwesDebtor > 0.005) {
            noteParts.push(`less ${creditorName}'s split share of ${debtorName}'s spend: −${grossSplitCreditorOwesDebtor.toFixed(2)} ${baseCur}`);
          }

          settlements.push({
            fromId: debtorId,
            fromName: debtorName,
            toId: creditorId,
            toName: creditorName,
            amount: Math.round(transferAmt * 100) / 100,
            grossDebtorOwesCreditor: grossAOwesB,
            grossCreditorOwesDebtor: grossBOwesA,
            directDebtorOwesCreditor,
            directCreditorOwesDebtor,
            breakdownNote: noteParts.length > 0 ? noteParts.join(' • ') : `${debtorName} owes ${creditorName} ${transferAmt.toFixed(2)} ${baseCur}`
          });
        }
      }
    }
    settlements.sort((a, b) => b.amount - a.amount);

    return {
      baseCur,
      totalAllExpenses,
      totalSplitExpenses,
      totalPersonalExpenses,
      hasBehalfExpenses,
      perMemberShare,
      mySplitShare,
      myPersonalSpend,
      myTotalTripSpend,
      myOutOfPocketPaid,
      myNetBalance,
      participants,
      settlements
    };
  }, [currentTrip, expenses, rates, userBaseCurrency, tripSplitConfig, people]);

  const getExpenseWhoOwesText = (exp, convAmt, baseCur) => {
    const isSplit = Number(exp.is_split) === 1;
    const payerId = exp.paid_by ? String(exp.paid_by) : 'self';
    const payerName = getMemberName(payerId);
    const splitCount = Math.max(1, tripSplitConfig.splitCount);
    const perShare = isSplit ? (convAmt / splitCount) : convAmt;

    if (!isSplit) {
      const forId = exp.for_member ? String(exp.for_member) : null;
      if (forId && forId !== payerId) {
        const beneficiaryName = getMemberName(forId);
        return `${beneficiaryName} owes ${payerName} ${convAmt.toFixed(2)} ${baseCur} (100% — paid on behalf)`;
      }
      return `Personal (${payerName} only — no split)`;
    }
    const otherMainMembers = tripSplitConfig.mainMemberIds.filter(mid => String(mid) !== payerId);
    if (otherMainMembers.length === 0) {
      return `Split (${splitCount}-way: ${perShare.toFixed(2)} ${baseCur}/share)`;
    }
    const otherNames = otherMainMembers.map(mid => getMemberName(mid));
    if (otherNames.length === 1) {
      return `${otherNames[0]} owes ${payerName} ${perShare.toFixed(2)} ${baseCur}`;
    }
    return `${otherNames.join(', ')} each owe ${payerName} ${perShare.toFixed(2)} ${baseCur}`;
  };

  const handleExportExpensesCsv = () => {
    if (!currentTrip) return;
    const tripExps = expenses.filter(e => String(e.trip_id) === String(currentTrip.id));
    const tripRates = rates.filter(r => String(r.trip_id) === String(currentTrip.id));
    const baseCur = expenseSplitSummary.baseCur;

    const escapeCsvCell = (val) => {
      if (val === null || val === undefined) return '""';
      let str = String(val);
      if (/^[=+\-@]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    const mainMembers = tripSplitConfig.mainMemberIds.map(id => ({
      id,
      name: getMemberName(id)
    }));
    const splitCount = Math.max(1, tripSplitConfig.splitCount);
    const isSelfMain = tripSplitConfig.mainMemberIds.some(mid => String(mid) === 'self');

    const rows = [];
    const headerRow = [
      'Date',
      'Category',
      'Notes / Description',
      'Original Amount',
      'Currency',
      `Exchange Rate (to ${baseCur})`,
      `Converted Amount (${baseCur})`,
      'Paid By',
      'Split / For Whom',
      'Split Count',
      `Per-Share Amount (${baseCur})`,
      `My Trip Cost (Me) (${baseCur})`,
      'Who Owes Payer (This Expense)',
      ...mainMembers.map(m => `${m.name} Share (${baseCur})`)
    ];
    rows.push(headerRow.map(escapeCsvCell).join(','));

    tripExps.forEach(exp => {
      const origAmt = parseFloat(exp.amount) || 0;
      let rate = 1;
      if (exp.currency && exp.currency !== baseCur) {
        const matchedRate = tripRates.find(r => r.currency === exp.currency);
        if (matchedRate && matchedRate.rate) rate = parseFloat(matchedRate.rate) || 1;
      }
      const convAmt = origAmt * rate;
      const isSplit = Number(exp.is_split) === 1;
      const payerId = exp.paid_by ? String(exp.paid_by) : 'self';
      const payerName = getMemberName(payerId);
      const forId = (!isSplit && exp.for_member && String(exp.for_member) !== payerId) ? String(exp.for_member) : null;
      const beneficiaryId = isSplit ? null : (forId || payerId);
      const perShare = isSplit ? (convAmt / splitCount) : convAmt;
      const myShare = isSplit ? (isSelfMain ? perShare : 0) : (beneficiaryId === 'self' ? convAmt : 0);
      const whoOwesText = getExpenseWhoOwesText(exp, convAmt, baseCur);
      const splitOrForLabel = isSplit
        ? `Split (${splitCount}-way)`
        : (forId ? `Paid for ${getMemberName(forId)} (100%)` : `Personal (${payerName})`);

      const memberShareCols = mainMembers.map(m => {
        if (isSplit) {
          return perShare.toFixed(2);
        }
        return String(m.id) === String(beneficiaryId) ? convAmt.toFixed(2) : '0.00';
      });

      const row = [
        exp.date || '',
        exp.category || '',
        exp.notes || '',
        origAmt.toFixed(2),
        exp.currency || baseCur,
        rate.toFixed(4),
        convAmt.toFixed(2),
        payerName,
        splitOrForLabel,
        isSplit ? String(splitCount) : '1',
        perShare.toFixed(2),
        myShare.toFixed(2),
        whoOwesText,
        ...memberShareCols
      ];
      rows.push(row.map(escapeCsvCell).join(','));
    });

    rows.push('');
    rows.push([escapeCsvCell('=== WHO OWES WHOM (FINAL SETTLEMENT SUMMARY) ===')].join(','));
    if (expenseSplitSummary.settlements.length === 0) {
      rows.push([escapeCsvCell('Status'), escapeCsvCell('All settled — no one owes anything')].join(','));
    } else {
      rows.push([
        escapeCsvCell('Who Owes (Debtor)'),
        escapeCsvCell('Owes To (Creditor)'),
        escapeCsvCell(`Amount Owed (${baseCur})`),
        escapeCsvCell('Plain-English Summary'),
        escapeCsvCell('Calculation Breakdown')
      ].join(','));
      expenseSplitSummary.settlements.forEach(s => {
        rows.push([
          escapeCsvCell(s.fromName),
          escapeCsvCell(s.toName),
          escapeCsvCell(s.amount.toFixed(2)),
          escapeCsvCell(`${s.fromName} owes ${s.toName} ${s.amount.toFixed(2)} ${baseCur}`),
          escapeCsvCell(s.breakdownNote || '')
        ].join(','));
      });
    }

    rows.push('');
    rows.push([escapeCsvCell('--- MY PERSONAL BUDGET TRACKER SUMMARY (ME) ---')].join(','));
    rows.push([escapeCsvCell('Metric'), escapeCsvCell(`Value (${baseCur})`)].join(','));
    rows.push([escapeCsvCell('My Total Trip Spend (My Split Share + My Personal Expenses)'), escapeCsvCell(expenseSplitSummary.myTotalTripSpend.toFixed(2))].join(','));
    rows.push([escapeCsvCell('My Split Share'), escapeCsvCell(expenseSplitSummary.mySplitShare.toFixed(2))].join(','));
    rows.push([escapeCsvCell('My Personal (Unsplit) Spend'), escapeCsvCell(expenseSplitSummary.myPersonalSpend.toFixed(2))].join(','));
    rows.push([escapeCsvCell('Total Out-of-Pocket Paid by Me'), escapeCsvCell(expenseSplitSummary.myOutOfPocketPaid.toFixed(2))].join(','));
    rows.push([
      escapeCsvCell('My Net Settlement Position'),
      escapeCsvCell(
        expenseSplitSummary.myNetBalance > 0.01
          ? `Others owe me +${expenseSplitSummary.myNetBalance.toFixed(2)} ${baseCur}`
          : expenseSplitSummary.myNetBalance < -0.01
            ? `I owe others ${Math.abs(expenseSplitSummary.myNetBalance).toFixed(2)} ${baseCur}`
            : `Settled (0.00 ${baseCur})`
      )
    ].join(','));

    rows.push('');
    rows.push([escapeCsvCell('--- GROUP TRIP TOTALS & SPLIT POOL SUMMARY ---')].join(','));
    rows.push([escapeCsvCell('Metric'), escapeCsvCell(`Value (${baseCur})`)].join(','));
    rows.push([escapeCsvCell('Group Total Trip Spend (All Travelers)'), escapeCsvCell(expenseSplitSummary.totalAllExpenses.toFixed(2))].join(','));
    rows.push([escapeCsvCell('Total Split Pool Expenses'), escapeCsvCell(expenseSplitSummary.totalSplitExpenses.toFixed(2))].join(','));
    rows.push([escapeCsvCell('Total Personal (Unsplit) Expenses'), escapeCsvCell(expenseSplitSummary.totalPersonalExpenses.toFixed(2))].join(','));
    rows.push([escapeCsvCell('Configured Split Count'), escapeCsvCell(String(splitCount))].join(','));
    rows.push([escapeCsvCell('Per-Share Split Amount'), escapeCsvCell(expenseSplitSummary.perMemberShare.toFixed(2))].join(','));

    rows.push('');
    rows.push([escapeCsvCell('--- MEMBER-BY-MEMBER BALANCE BREAKDOWN (MAIN & ACTIVE PAYERS) ---')].join(','));
    rows.push([
      escapeCsvCell('Member'),
      escapeCsvCell('Role'),
      escapeCsvCell(`Total Paid (All) (${baseCur})`),
      escapeCsvCell(`Paid Into Split Pool (${baseCur})`),
      escapeCsvCell(`Fair Split Share (${baseCur})`),
      escapeCsvCell(`Personal (Unsplit) Spend (${baseCur})`),
      escapeCsvCell(`Actual Total Trip Cost (${baseCur})`),
      escapeCsvCell(`Net Split Balance (${baseCur})`),
      escapeCsvCell('Status')
    ].join(','));
    expenseSplitSummary.participants.forEach(p => {
      const statusText = p.netBalance > 0.01
        ? `Is owed +${p.netBalance.toFixed(2)} ${baseCur}`
        : p.netBalance < -0.01
          ? `Owes ${Math.abs(p.netBalance).toFixed(2)} ${baseCur}`
          : 'Settled';
      rows.push([
        escapeCsvCell(p.name),
        escapeCsvCell(p.isMain ? 'Main Split Member' : 'Active Companion'),
        escapeCsvCell(p.paidTotal.toFixed(2)),
        escapeCsvCell(p.paidSplit.toFixed(2)),
        escapeCsvCell(p.owedShare.toFixed(2)),
        escapeCsvCell(p.personalSpend.toFixed(2)),
        escapeCsvCell(p.actualTripCost.toFixed(2)),
        escapeCsvCell((p.netBalance >= 0 ? '+' : '') + p.netBalance.toFixed(2)),
        escapeCsvCell(statusText)
      ].join(','));
    });

    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (currentTrip.name || 'trip').toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    a.href = url;
    a.download = `travelbuff-expenses-${safeName}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Derived trip-level counts & metrics for 3-pill tabs (v8.1.0)
  const allTripReservations = useMemo(() => {
    if (!currentTrip) return [];
    return reservations
      .filter(r => String(r.trip_id) === String(currentTrip.id))
      .sort((a, b) => {
        const da = (() => { try { return (typeof a.details === 'string' ? JSON.parse(a.details) : a.details)?.date || ''; } catch { return ''; } })();
        const dbDate = (() => { try { return (typeof b.details === 'string' ? JSON.parse(b.details) : b.details)?.date || ''; } catch { return ''; } })();
        return da.localeCompare(dbDate);
      });
  }, [reservations, currentTrip]);

  const activeDayReservations = useMemo(() => {
    return allTripReservations.filter(r => {
      try {
        const details = typeof r.details === 'string' ? JSON.parse(r.details) : r.details;
        return details && details.date === displayDayStr;
      } catch (_) {
        return false;
      }
    });
  }, [allTripReservations, displayDayStr]);

  const currentTripNotesList = useMemo(() => {
    if (!currentTrip) return [];
    const scoped = tripNotes.filter(n => String(n.trip_id) === String(currentTrip.id));
    return sortNotesChecklistsFirst(scoped);
  }, [tripNotes, currentTrip]);

  const existingTripChecklists = useMemo(() => {
    return currentTripNotesList.filter(n => hasChecklistItems(n.content));
  }, [currentTripNotesList]);

  // Date-aware Trip Notes matching the active Trip Mode day (100% offline-first)
  const todayMatchedNotes = useMemo(() => {
    if (!currentTrip || !displayDayStr || currentTripNotesList.length === 0) return [];
    const results = [];
    for (const note of currentTripNotesList) {
      const matchInfo = doesNoteMatchDay(note, displayDayStr, itineraryDays);
      if (matchInfo.matches) {
        results.push({ note, source: matchInfo.source });
      }
    }
    return results;
  }, [currentTrip, displayDayStr, currentTripNotesList, itineraryDays]);

  useEffect(() => {
    setTodayNotesExpanded(todayMatchedNotes.length <= 2);
  }, [displayDayStr, todayMatchedNotes.length]);

  const noteDateSelectOptions = useMemo(
    () => buildNoteDateOptions(itineraryDays),
    [itineraryDays]
  );

  const todayPlannedKm = useMemo(() => {
    const sum = (distancesList || []).reduce((acc, d) => {
      const val = typeof d === 'object' ? parseFloat(d?.distance) : parseFloat(d);
      return acc + (Number.isFinite(val) ? val : 0);
    }, 0);
    return Math.round(sum * 10) / 10;
  }, [distancesList]);

  const todayRegularStopsCount = useMemo(
    () => dayElements.filter(el => !el.isFixedEndpoint).length,
    [dayElements]
  );

  const tripModeTabs = [
    { id: 'today', label: 'Today' },
    { id: 'tickets_budget', label: 'Tickets & Budget', count: activeDayReservations.length > 0 ? activeDayReservations.length : null },
    { id: 'notes', label: 'Notes', count: currentTripNotesList.length > 0 ? currentTripNotesList.length : null }
  ];

  const handleTripModeTabKeyDown = (e, idx) => {
    const total = tripModeTabs.length;
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % total;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + total) % total;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = total - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const nextTab = tripModeTabs[nextIdx];
      setActiveTripModeTab(nextTab.id);
      const btn = tabButtonRefs.current[nextTab.id];
      if (btn) btn.focus();
    }
  };

  const getStopCategoryIcon = (category, isHome) => {
    if (isHome) return '🏠';
    const c = (category || '').toLowerCase();
    if (c.includes('cafe') || c.includes('coffee')) return '☕';
    if (c.includes('restaurant') || c.includes('food') || c.includes('dining') || c.includes('market')) return '🍽️';
    if (c.includes('hotel') || c.includes('stay') || c.includes('resort') || c.includes('lodging')) return '🏨';
    if (c.includes('temple') || c.includes('shrine') || c.includes('church') || c.includes('mosque')) return '⛩️';
    if (c.includes('beach') || c.includes('nature') || c.includes('park') || c.includes('lake') || c.includes('mountain')) return '🌿';
    if (c.includes('museum') || c.includes('monument') || c.includes('fort') || c.includes('palace') || c.includes('castle')) return '🏛️';
    if (c.includes('shop')) return '🛍️';
    if (c.includes('airport') || c.includes('station') || c.includes('transit')) return '🚉';
    return '📍';
  };

  const formattedHeroDayNum = activeDayObj?.dayNumber
    ? `DAY ${String(activeDayObj.dayNumber).padStart(2, '0')}`
    : (activeDayObj ? activeDayObj.label.split(' (')[0] : displayDayStr);

  const todayGpsDistance = distanceByDay[displayDayStr] !== undefined
    ? `${distanceByDay[displayDayStr]} km`
    : (ownTracksDistance !== null ? `${ownTracksDistance} km` : null);

  return (
    <div className="tb-tm-shell">

      {/* Auto-selected banner */}
      {currentTrip && isAutoSelected && !isCurrentlyActive && (
        <div style={{
          background: 'rgba(139, 92, 246, 0.14)',
          border: '1px solid rgba(139, 92, 246, 0.3)',
          borderRadius: 'var(--radius-md)',
          padding: '10px 14px',
          marginBottom: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px'
        }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Showing <strong>{currentTrip.name}</strong> based on current date.
          </span>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: 'auto', padding: '5px 11px', fontSize: '0.75rem', minHeight: '30px' }}
            onClick={() => handlePinActiveTrip(currentTrip.id)}
          >
            Pin active
          </button>
        </div>
      )}

      {currentTrip ? (
        <div>
          {/* Compact Trip Masthead (v8.1.0) */}
          <header className="tb-tm-masthead">
            <div className="tb-tm-masthead-top">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h2 className="tb-tm-trip-title">{currentTrip.name}</h2>
                  {currentTrip.shared_permission && (
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: currentTrip.shared_permission === 'edit' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(56, 189, 248, 0.16)',
                        color: currentTrip.shared_permission === 'edit' ? '#4ade80' : '#38bdf8',
                        border: `1px solid ${currentTrip.shared_permission === 'edit' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(56, 189, 248, 0.4)'}`
                      }}
                    >
                      {currentTrip.shared_permission === 'edit' ? '✏️ Co-Editor' : '👁️ View-Only'} • {currentTrip.owner_display_name || currentTrip.owner_username || 'Shared'}
                    </span>
                  )}
                </div>

                <div className="tb-tm-masthead-meta">
                  <span>{formatStartDate(currentTrip.start_date)} ({currentTrip.length || 1} {currentTrip.length === 1 ? 'day' : 'days'})</span>
                  {(() => {
                    let compIds = [];
                    try {
                      compIds = typeof currentTrip.companions === 'string' ? JSON.parse(currentTrip.companions) : (currentTrip.companions || []);
                    } catch (_) {
                      compIds = [];
                    }
                    if (!Array.isArray(compIds) || compIds.length === 0) return null;
                    const matched = people.filter(p => compIds.includes(p.id));
                    if (matched.length === 0) return null;
                    return (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                        <span>·</span>
                        {matched.slice(0, 3).map(p => (
                          <span key={p.id} style={{ background: 'rgba(139, 92, 246, 0.14)', color: 'var(--accent-primary-hover)', padding: '1px 7px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 600 }}>
                            {p.name}
                          </span>
                        ))}
                        {matched.length > 3 && (
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>+{matched.length - 3}</span>
                        )}
                      </span>
                    );
                  })()}
                </div>
              </div>

              <button
                type="button"
                className={`tb-tm-gps-pill${todayGpsDistance ? '' : ' is-idle'}`}
                onClick={todayGpsDistance ? handleViewDayTrail : handlePullOwnTracks}
                disabled={ownTracksLoading}
                title={todayGpsDistance ? 'View today GPS breadcrumb trail' : 'Pull latest OwnTracks GPS distance'}
              >
                {ownTracksLoading
                  ? <RefreshCw size={12} className="sync-spinner" aria-hidden="true" />
                  : <Navigation size={12} aria-hidden="true" />}
                <span>{todayGpsDistance ? `GPS · ${todayGpsDistance}` : 'GPS'}</span>
              </button>
            </div>
          </header>

          {/* 3-Pill Accessible Segmented Sub-Navigation */}
          <div className="tb-tm-tabs" role="tablist" aria-label="Trip Mode sections">
            {tripModeTabs.map((tab, idx) => {
              const isActive = activeTripModeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tb-tm-tab-${tab.id}`}
                  ref={(el) => { tabButtonRefs.current[tab.id] = el; }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  className="tb-tm-tab"
                  onClick={() => setActiveTripModeTab(tab.id)}
                  onKeyDown={(e) => handleTripModeTabKeyDown(e, idx)}
                >
                  <span>{tab.label}</span>
                  {tab.count !== null && (
                    <span className="tb-tm-tab-count">{tab.count}</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* ==============================================================
              TAB 1: TODAY (Default Active Tab)
             ============================================================== */}
          {activeTripModeTab === 'today' && (
            <div role="tabpanel" aria-labelledby="tb-tm-tab-today">
              {/* Two-Tier Hero Day Header (matching v8.0.0 visual language) */}
              <div
                className="tb-tm-hero-day"
                style={{ '--tb-day-accent': currentDayColor || 'var(--accent-primary)' }}
              >
                <div className="tb-tm-hero-day-row1">
                  <h3 className="tb-tm-hero-day-title">
                    <span className="tb-tm-day-num">{formattedHeroDayNum}</span>
                    {assignedDayLocName && (
                      <>
                        <span className="tb-tm-day-dot" aria-hidden="true">·</span>
                        <span>{assignedDayLocName}</span>
                      </>
                    )}
                  </h3>
                  {itineraryDays.length > 1 ? (
                    <select
                      aria-label="Select itinerary day"
                      value={displayDayStr}
                      onChange={(e) => setCurrentDayStr(e.target.value)}
                      className="tb-tm-day-select"
                    >
                      {itineraryDays.map(day => (
                        <option key={day.date} value={day.date}>{day.label}</option>
                      ))}
                    </select>
                  ) : (
                    <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                      {formatAppDate(displayDayStr)}
                    </span>
                  )}
                </div>

                {/* Row 2: Quiet Metadata Whisper (Stay · Weather · Stops · Planned km) */}
                <div className="tb-tm-hero-day-row2">
                  {hotelPlace && (
                    <span className="tb-tm-whisper-item" title={`Stay: ${hotelPlace.name}`}>
                      🏨 {hotelPlace.name}
                    </span>
                  )}
                  {activeTripModeWeather && (
                    <button
                      type="button"
                      className="tb-tripmode-wx-chip"
                      onClick={() => setShowWeatherDetails((prev) => !prev)}
                      aria-expanded={showWeatherDetails}
                      title={`${activeTripModeWeather.label}${activeWeatherIsStale ? ' (Offline cached)' : ''}`}
                    >
                      <span>{activeTripModeWeather.icon}</span>
                      <strong>{formatTempRange(activeTripModeWeather, weatherPrefs.unit)}</strong>
                      {activeTripModeWeather.precipProbPct != null && activeTripModeWeather.precipProbPct >= 20 && (
                        <span className="tb-hier-rain">💧{activeTripModeWeather.precipProbPct}%</span>
                      )}
                      {activeTripModeWeather.kind === 'typical' && <small>Typical</small>}
                      {activeWeatherIsStale && activeWeatherCachedAt && (
                        <small className="tb-wx-cached-tag">Cached {formatCachedAgeShort(activeWeatherCachedAt)}</small>
                      )}
                    </button>
                  )}
                  <span>
                    {todayRegularStopsCount} {todayRegularStopsCount === 1 ? 'stop' : 'stops'}
                    {todayPlannedKm > 0 ? ` · ${todayPlannedKm} km` : ''}
                  </span>
                </div>
              </div>

              {/* Expandable Weather Breakdown Card */}
              {activeTripModeWeather && showWeatherDetails && (
                <div className="tb-tripmode-wx-card" role="region" aria-label="Today's weather breakdown" style={{ marginBottom: '14px' }}>
                  <div className="tb-wx-pop-head">
                    <strong>
                      {activeTripModeWeather.icon} {activeTripModeWeather.label}
                      {assignedDayLocName ? ` · ${assignedDayLocName}` : ''}
                    </strong>
                    <button
                      type="button"
                      className="tb-icon-ghost-btn"
                      onClick={() => setShowWeatherDetails(false)}
                      aria-label="Close weather details"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="tb-wx-pop-grid">
                    <span>Range: <b>{formatTempRange(activeTripModeWeather, weatherPrefs.unit)}</b></span>
                    {activeTripModeWeather.precipProbPct != null && (
                      <span>Rain: <b>{activeTripModeWeather.precipProbPct}%</b></span>
                    )}
                    {activeTripModeWeather.windKmh != null && (
                      <span>Wind: <b>{activeTripModeWeather.windKmh} km/h</b></span>
                    )}
                    {activeTripModeWeather.uvIndex != null && (
                      <span>UV: <b>{activeTripModeWeather.uvIndex}</b></span>
                    )}
                    {activeTripModeWeather.sunrise && <span>Sunrise: <b>{activeTripModeWeather.sunrise}</b></span>}
                    {activeTripModeWeather.sunset && <span>Sunset: <b>{activeTripModeWeather.sunset}</b></span>}
                  </div>
                  <small className="tb-wx-pop-source">
                    {activeWeatherIsStale && activeWeatherCachedAt
                      ? `Offline cached snapshot (${formatCachedAgeShort(activeWeatherCachedAt)}) · Open-Meteo`
                      : activeTripModeWeather.kind === 'typical'
                      ? '5-year historical seasonal typical · Open-Meteo'
                      : 'Live forecast · Open-Meteo'}
                  </small>
                </div>
              )}

              {/* Outbound Transit Card for Day 1 */}
              {isFirstDay && currentTrip && (
                <div style={{ marginBottom: '14px' }}>
                  <JourneyTransitBanner
                    trip={currentTrip}
                    type="outbound"
                    title="Day 1 Outbound Journey"
                    userAddresses={userAddresses}
                    firstDayDate={activeDayObj?.date || displayDayStr}
                    firstDayStayName={hotelPlace ? hotelPlace.name : 'Destination Stay'}
                    readOnly={isReadOnlyTrip}
                    onUpdateTrip={async (updatedTrip) => {
                      await db.trips.update(updatedTrip.id, updatedTrip);
                      await queueSyncAction('trips', 'update', updatedTrip);
                      setActiveTrip(updatedTrip);
                    }}
                  />
                </div>
              )}

              {/* OwnTracks Auto-Check-In Suggestion Pill (v8.2.0 — at most 1 calm hint at a time) */}
              {leadCheckinCandidate && !isReadOnlyTrip && (
                <div className="tb-tm-checkin-banner" role="status" aria-live="polite">
                  <div className="tb-tm-checkin-info">
                    <span className="tb-tm-checkin-pin" aria-hidden="true">
                      <MapPin size={16} />
                    </span>
                    <div className="tb-tm-checkin-copy">
                      <div className="tb-tm-checkin-title">
                        Spent ~{leadCheckinCandidate.dwellMinutes} min near <strong>{leadCheckinCandidate.placeName}</strong>
                        {visibleCheckinCandidates.length > 1 && (
                          <span className="tb-tm-checkin-more">1 of {visibleCheckinCandidates.length}</span>
                        )}
                      </div>
                      <div className="tb-tm-checkin-sub">
                        OwnTracks GPS dwell · Updates World Atlas &amp; Passport
                      </div>
                    </div>
                  </div>
                  <div className="tb-tm-checkin-actions">
                    <button
                      type="button"
                      className="tb-tm-checkin-confirm"
                      disabled={markingCheckinId === leadCheckinCandidate.placeId}
                      onClick={() => handleConfirmCheckinCandidate(leadCheckinCandidate)}
                    >
                      <Check size={14} aria-hidden="true" />
                      <span>{markingCheckinId === leadCheckinCandidate.placeId ? 'Saving...' : 'Mark Visited'}</span>
                    </button>
                    <button
                      type="button"
                      className="tb-tm-checkin-dismiss"
                      onClick={() => handleDismissCheckinCandidate(leadCheckinCandidate)}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {/* Date-Aware Notes Highlight for Today (100% Offline-First) */}
              {todayMatchedNotes.length > 0 && (
                <details
                  className="tb-tm-today-notes-card"
                  open={todayNotesExpanded}
                  onToggle={(e) => setTodayNotesExpanded(e.currentTarget.open)}
                >
                  <summary className="tb-tm-today-notes-summary">
                    <span className="tb-tm-today-notes-heading">
                      <span aria-hidden="true">📌</span>
                      <strong>Notes for Today</strong>
                      <span className="tb-tm-today-notes-count">{todayMatchedNotes.length}</span>
                    </span>
                    <ChevronDown size={15} className="tb-tm-today-notes-chevron" aria-hidden="true" />
                  </summary>
                  <div className="tb-tm-today-notes-body">
                    {todayMatchedNotes.map(({ note, source }) => (
                      <div key={note.id} className="tb-tm-today-note-item">
                        <div className="tb-tm-today-note-head">
                          <strong className="tb-tm-today-note-title">{note.title || 'Trip Note'}</strong>
                          <div className="tb-note-card-badges">
                            <span className="tb-tm-today-note-cat">{note.category || 'General'}</span>
                            <span className={`tb-note-date-badge ${source === 'explicit' ? 'is-explicit' : 'is-auto'}`}>
                              {source === 'explicit' ? '📅 Pinned' : '✨ Auto'}
                            </span>
                          </div>
                        </div>
                        {hasChecklistItems(note.content) ? (
                          <ChecklistRenderer
                            note={note}
                            content={note.content}
                            readOnly={isReadOnlyTrip}
                            compact
                            onChangeContent={(nextContent) => handleQuickUpdateNoteContent(note, nextContent)}
                          />
                        ) : (
                          <ExpandableNotes
                            value={note.content}
                            maxLines={4}
                            surface="inline"
                            ariaContext={note.title || 'today trip note'}
                          />
                        )}
                      </div>
                    ))}
                    <div className="tb-tm-today-notes-footer">
                      <button
                        type="button"
                        className="tb-tm-today-notes-jump"
                        onClick={() => setActiveTripModeTab('notes')}
                      >
                        View all in Notes →
                      </button>
                    </div>
                  </div>
                </details>
              )}

              {/* Clean Unnumbered Chronological Stops */}
              {dayElements.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '36px 20px', border: '1px dashed var(--border-glass)', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}>
                  <MapPin size={24} style={{ marginBottom: '8px', color: 'var(--text-muted)' }} aria-hidden="true" />
                  <p style={{ fontSize: '0.85rem', margin: 0 }}>No stops logged for this date.</p>
                </div>
              ) : (
                <div className="tb-tm-stops-list">
                  {dayElements.map((el, idx) => {
                    const place = el.place;
                    const dist = distancesList[idx - 1];
                    const isHomePlace = el.endpointType?.includes('home') || place?.is_home === true;
                    const isVisited = place && place.visited === 1;

                    const isAppleDevice = typeof window !== 'undefined' &&
                      (/iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) ||
                       (navigator.userAgent.includes('Mac') && 'ontouchend' in document));
                    const navPref = localStorage.getItem('navigation_provider') || 'google';
                    const actualProvider = isAppleDevice ? navPref : 'google';

                    const handleNavigate = () => {
                      if (!place) return;
                      const query = (place.latitude && place.longitude)
                        ? `${place.latitude},${place.longitude}`
                        : (place.address || place.name);
                      let url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
                      if (actualProvider === 'apple') {
                        url = `maps://?q=${encodeURIComponent(place.name)}`;
                        if (place.latitude && place.longitude) {
                          url += `&ll=${place.latitude},${place.longitude}`;
                        }
                      }
                      window.open(url, '_blank');
                    };

                    const handleToggleVisited = async () => {
                      if (!place || isReadOnlyTrip || isHomePlace) return;
                      const nextVisited = isVisited ? 0 : 1;
                      await queueSyncAction('places', 'update', { ...place, visited: nextVisited });
                      if (nextVisited === 1) {
                        const parentLoc = locations.find(l => l.id === place.location_id);
                        if (parentLoc && parentLoc.visited !== 1) {
                          await queueSyncAction('locations', 'update', { ...parentLoc, visited: 1 });
                        }
                      }
                    };

                    return (
                      <div key={`${place?.id || 'elem'}-${idx}`}>
                        {idx > 0 && dist !== undefined && (() => {
                          const isUsingGmaps = typeof window !== 'undefined' &&
                            localStorage.getItem('google_maps_api_key') &&
                            localStorage.getItem('google_maps_enabled') !== 'false';
                          const distVal = typeof dist === 'object' ? dist.distance : dist;
                          const durVal = typeof dist === 'object' ? dist.duration : 0;
                          const mode = typeof dist === 'object' ? (dist.mode || 'drive') : 'drive';
                          const modeIcon = mode === 'walk' ? '🚶' : (mode === 'flight' ? '✈️' : (mode === 'train' ? '🚆' : (mode === 'ferry' ? '⛴️' : '🚗')));

                          return (
                            <div className="tb-tm-transit-connector">
                              <span aria-hidden="true">{modeIcon}</span>
                              <img
                                src={isUsingGmaps ? '/gmaps.png' : '/osm.png'}
                                style={{ width: 12, height: 12, objectFit: 'contain' }}
                                alt=""
                                aria-hidden="true"
                                title={isUsingGmaps ? 'Route calculated via Google Maps' : 'Route calculated via OpenStreetMap (OSRM)'}
                              />
                              <span>
                                {distVal} km{durVal > 0 ? ` (${formatDuration(durVal)})` : ''}
                              </span>
                            </div>
                          );
                        })()}

                        {el.isFixedEndpoint ? (
                          <div style={{
                            background: isHomePlace ? 'var(--endpoint-bg, rgba(74, 222, 128, 0.08))' : 'rgba(139, 92, 246, 0.08)',
                            border: isHomePlace ? '1px solid var(--endpoint-border, rgba(74, 222, 128, 0.35))' : `1px solid ${currentDayColor}`,
                            padding: '10px 12px',
                            borderRadius: 'var(--radius-md)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            color: isHomePlace ? 'var(--endpoint-color, #15803d)' : 'var(--accent-secondary)',
                            fontWeight: 600,
                            fontSize: '0.84rem'
                          }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                              {(() => {
                                const endpointPhotoUrl = (!isHomePlace && place?.id) ? getFeaturedPhotoUrl(place.id, photos, locations, places) : null;
                                if (!endpointPhotoUrl) return null;
                                return (
                                  <img
                                    src={endpointPhotoUrl}
                                    alt={place?.name || ''}
                                    style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--border-glass)' }}
                                    loading="lazy"
                                  />
                                );
                              })()}
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{el.label}</span>
                            </span>
                            {place && (
                              <button
                                type="button"
                                className="tb-tm-touch-btn is-nav"
                                onClick={handleNavigate}
                                title={`Navigate using ${actualProvider === 'apple' ? 'Apple Maps' : 'Google Maps'}`}
                                aria-label={`Navigate to ${place.name || 'endpoint'}`}
                              >
                                <Navigation size={16} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        ) : (
                          (() => {
                            const stopPhotoUrl = (!isHomePlace && place?.id) ? getFeaturedPhotoUrl(place.id, photos, locations, places) : null;
                            const stopNotesText = place?.notes || el.itemObj?.notes || '';
                            return (
                              <div className={`tb-tm-stop-card${isVisited ? ' is-visited' : ''}${isHomePlace ? ' is-home' : ''}`}>
                                <div className="tb-tm-stop-main">
                                  {stopPhotoUrl ? (
                                    <img
                                      src={stopPhotoUrl}
                                      alt={place?.name || ''}
                                      className="tb-tm-stop-thumb"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <span className="tb-tm-stop-icon-badge" aria-hidden="true">
                                      {getStopCategoryIcon(place?.category, isHomePlace)}
                                    </span>
                                  )}

                                  <div className="tb-tm-stop-info">
                                    <h4 className="tb-tm-stop-name">
                                      {place ? place.name : 'Unknown Stop'}
                                    </h4>
                                    {place?.category && (
                                      <span className="tb-tm-stop-cat" style={isHomePlace ? { color: 'var(--endpoint-color)' } : undefined}>
                                        {place.category}
                                      </span>
                                    )}
                                    <ExpandableNotes
                                      value={stopNotesText}
                                      maxLines={5}
                                      hideWhenEmpty
                                      surface="inline"
                                      ariaContext={place?.name || 'stop notes'}
                                    />
                                  </div>

                                  <div className="tb-tm-stop-actions">
                                    {place && (
                                      <button
                                        type="button"
                                        className="tb-tm-touch-btn is-nav"
                                        onClick={handleNavigate}
                                        title={`Navigate using ${actualProvider === 'apple' ? 'Apple Maps' : 'Google Maps'}`}
                                        aria-label={`Navigate to ${place.name}`}
                                      >
                                        <Navigation size={16} aria-hidden="true" />
                                      </button>
                                    )}
                                    {place && !isHomePlace && !isReadOnlyTrip && (
                                      <button
                                        type="button"
                                        className={`tb-tm-touch-btn${isVisited ? ' is-visited-done' : ''}`}
                                        onClick={handleToggleVisited}
                                        aria-pressed={Boolean(isVisited)}
                                        aria-label={isVisited ? `Visited ${place.name} (tap to unmark)` : `Mark ${place.name} visited`}
                                        title={isVisited ? 'Visited (tap to undo)' : 'Mark Visited'}
                                      >
                                        <Check size={17} aria-hidden="true" />
                                      </button>
                                    )}
                                    {place && isVisited && isReadOnlyTrip && (
                                      <span className="tb-tm-touch-btn is-visited-done" aria-label={`Visited ${place.name}`}>
                                        <Check size={17} aria-hidden="true" />
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })()
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Return Transit Card for Last Day */}
              {isLastDay && currentTrip && (
                <div style={{ marginTop: '14px' }}>
                  <JourneyTransitBanner
                    trip={currentTrip}
                    type="return"
                    title={currentTrip.length > 1 ? `Day ${currentTrip.length} Return Journey` : 'Return Journey'}
                    userAddresses={userAddresses}
                    lastDayDate={activeDayObj?.date || displayDayStr}
                    lastDayStayName={hotelPlace ? hotelPlace.name : 'Destination Stay'}
                    readOnly={isReadOnlyTrip}
                    onUpdateTrip={async (updatedTrip) => {
                      await db.trips.update(updatedTrip.id, updatedTrip);
                      await queueSyncAction('trips', 'update', updatedTrip);
                      setActiveTrip(updatedTrip);
                    }}
                  />
                </div>
              )}

              {/* Compact Utility Row below Today's Stops */}
              <div className="tb-tm-utility-row">
                <button
                  type="button"
                  className="tb-tm-utility-btn is-food"
                  onClick={() => handleFindNearbyFood('all')}
                >
                  <Utensils size={14} aria-hidden="true" />
                  <span>Nearby Food</span>
                </button>
                <button
                  type="button"
                  className="tb-tm-utility-btn is-trail"
                  onClick={handleViewDayTrail}
                >
                  <MapPin size={14} aria-hidden="true" />
                  <span>Trail Map</span>
                </button>
                <button
                  type="button"
                  className="tb-tm-utility-btn"
                  onClick={handlePullOwnTracks}
                  disabled={ownTracksLoading}
                >
                  {ownTracksLoading
                    ? <RefreshCw size={14} className="sync-spinner" aria-hidden="true" />
                    : <Navigation size={14} aria-hidden="true" />}
                  <span>Pull GPS</span>
                </button>
              </div>
            </div>
          )}

          {/* ==============================================================
              TAB 2: TICKETS & BUDGET
             ============================================================== */}
          {activeTripModeTab === 'tickets_budget' && (
            <div role="tabpanel" aria-labelledby="tb-tm-tab-tickets_budget">
              {/* Today's Reservations Pinned at Top */}
              <div className="tb-tm-panel-card">
                <h3 className="tb-tm-section-heading">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                    <Ticket size={16} style={{ color: 'var(--accent-secondary)' }} aria-hidden="true" />
                    Today's Reservations
                  </span>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                    {formatAppDate(displayDayStr)}
                  </span>
                </h3>

                {activeDayReservations.length === 0 ? (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
                    No bookings scheduled for {formatAppDate(displayDayStr)}.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {activeDayReservations.map(res => {
                      const details = (() => { try { return typeof res.details === 'string' ? JSON.parse(res.details) : (res.details || {}); } catch { return {}; } })();
                      return (
                        <div key={res.id} style={{ padding: '12px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-glass)', borderRadius: '10px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent-secondary)', textTransform: 'uppercase' }}>
                              {res.type}
                            </span>
                            {res.file_path && (
                              <button
                                type="button"
                                className="btn btn-primary"
                                onClick={() => setActivePdfUrl(res.file_path)}
                                style={{ width: 'auto', padding: '4px 10px', fontSize: '0.74rem', minHeight: '30px' }}
                              >
                                View Ticket
                              </button>
                            )}
                          </div>
                          <b style={{ display: 'block', fontSize: '0.92rem', margin: '4px 0', color: 'var(--text-primary)' }}>{res.title}</b>
                          {details.confirmation && (
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                              Conf #: <strong>{details.confirmation}</strong>
                            </div>
                          )}
                          {details.notes && (
                            <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>{details.notes}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Collapsible All Trip Reservations */}
              {allTripReservations.length > 0 && (
                <details
                  className="tb-tm-disclosure"
                  open={activeDayReservations.length === 0}
                >
                  <summary>
                    <span>All Trip Reservations ({allTripReservations.length})</span>
                    <ChevronDown size={15} aria-hidden="true" />
                  </summary>
                  <div className="tb-tm-disclosure-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {allTripReservations.map(res => {
                      const details = (() => { try { return typeof res.details === 'string' ? JSON.parse(res.details) : (res.details || {}); } catch { return {}; } })();
                      return (
                        <div key={res.id} style={{ padding: '10px 12px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-glass)', borderRadius: '8px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--accent-secondary)', textTransform: 'uppercase' }}>
                              {res.type}{details.date ? ` · ${formatAppDate(details.date)}` : ''}
                            </span>
                            {res.file_path && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setActivePdfUrl(res.file_path)}
                                style={{ width: 'auto', padding: '3px 9px', fontSize: '0.7rem', minHeight: '28px' }}
                              >
                                View Ticket
                              </button>
                            )}
                          </div>
                          <b style={{ display: 'block', fontSize: '0.86rem', marginTop: '3px', color: 'var(--text-primary)' }}>{res.title}</b>
                          {details.confirmation && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              Conf #: <strong>{details.confirmation}</strong>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}

              {/* Budget Progress & Group Split */}
              {(() => {
                const tripExps = expenses.filter(e => String(e.trip_id) === String(currentTrip.id));
                const tripRates = rates.filter(r => String(r.trip_id) === String(currentTrip.id));
                const baseCur = expenseSplitSummary.baseCur;
                const mySpent = expenseSplitSummary.myTotalTripSpend;
                const groupTotal = expenseSplitSummary.totalAllExpenses;
                const showSplitDetails = tripSplitConfig.isSplitConfigured || expenseSplitSummary.totalSplitExpenses > 0 || Math.abs(groupTotal - mySpent) > 0.01;

                const tmFxEligibility = evaluateFxRefreshEligibility({
                  trip: currentTrip,
                  baseCurrency: baseCur,
                  savedCurrencies: tripRates.map((r) => r.currency),
                  expenseCurrencies: tripExps.map((e) => e.currency),
                  isReadOnlyTrip
                });

                // C5: Active Day's Transactions (100% offline-first from Dexie)
                const activeDayNumLabel = activeDayObj ? `Day ${activeDayObj.dayNumber}` : '';
                const dayExpenses = tripExps
                  .map((exp, originalIndex) => ({ exp, originalIndex }))
                  .filter(({ exp }) => {
                    if (!displayDayStr) return false;
                    const expDateStr = String(exp.date || '').trim();
                    if (expDateStr === displayDayStr) return true;
                    if (activeDayObj?.label && expDateStr === activeDayObj.label) return true;
                    if (activeDayNumLabel && expDateStr === activeDayNumLabel) return true;
                    return false;
                  })
                  .sort((a, b) => {
                    const ta = a.exp.created_at ? Date.parse(a.exp.created_at) : 0;
                    const tb = b.exp.created_at ? Date.parse(b.exp.created_at) : 0;
                    if (ta !== tb) return tb - ta;
                    return b.originalIndex - a.originalIndex;
                  })
                  .map(({ exp }) => {
                    const origAmt = parseFloat(exp.amount) || 0;
                    const cur = exp.currency || baseCur;
                    let rateVal = 1;
                    if (cur !== baseCur) {
                      const rateRow = tripRates.find((r) => String(r.currency || '').toUpperCase() === String(cur).toUpperCase());
                      if (rateRow && Number(rateRow.rate) > 0) {
                        rateVal = Number(rateRow.rate);
                      }
                    }
                    const convertedBase = origAmt * rateVal;
                    return { exp, origAmt, cur, convertedBase, isForeign: cur !== baseCur };
                  });

                const daySubtotalBase = dayExpenses.reduce((sum, item) => sum + item.convertedBase, 0);

                let plannedBudget = 0;
                if (currentTrip.notes) {
                  const parsed = safeParseNotes(currentTrip.notes);
                  if (parsed.plannedBudget) plannedBudget = parseFloat(parsed.plannedBudget) || 0;
                }
                const pct = plannedBudget > 0 ? (mySpent / plannedBudget) * 100 : 0;

                return (
                  <>
                    <div className="tb-tm-panel-card">
                      <h3 className="tb-tm-section-heading">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                          <Wallet size={16} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                          Trip Budget
                        </span>
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                          {tripExps.length} {tripExps.length === 1 ? 'expense' : 'expenses'}
                        </span>
                      </h3>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                        <span style={{ fontSize: '0.85rem' }} title="Your personal trip spend = Your Split Share + Your Personal (Unsplit) Expenses">
                          My Spend: <strong style={{ fontSize: '1.1rem', color: 'var(--accent-primary-hover)' }}>{mySpent.toFixed(2)} {baseCur}</strong>
                        </span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          Limit: <strong>{plannedBudget > 0 ? `${plannedBudget.toFixed(2)} ${baseCur}` : 'None'}</strong>
                        </span>
                      </div>

                      {plannedBudget > 0 && (
                        <div className="budget-progress-container" style={{ height: '8px', marginBottom: '12px' }}>
                          <div
                            className={`budget-progress-bar ${mySpent > plannedBudget ? 'over' : ''}`}
                            style={{ width: `${Math.min(pct, 100)}%` }}
                          />
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                        {tripExps.length > 0 && (
                          <button
                            type="button"
                            onClick={handleExportExpensesCsv}
                            className="btn btn-secondary"
                            style={{ width: 'auto', padding: '7px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '5px', minHeight: '38px' }}
                            title="Export Expenses & Who Owes Whom CSV"
                          >
                            <Download size={14} aria-hidden="true" /> CSV Export
                          </button>
                        )}
                        {!isReadOnlyTrip && (
                          <button
                            type="button"
                            onClick={() => setShowExpenseModal(true)}
                            className="btn btn-primary"
                            style={{ width: 'auto', padding: '7px 14px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '5px', minHeight: '38px', flex: 1, justifyContent: 'center' }}
                          >
                            <DollarSign size={14} aria-hidden="true" /> Log Expense
                          </button>
                        )}
                      </div>
                    </div>

                    {/* C5: Active Day's Transactions (100% Offline-First, prevents duplicates) */}
                    <div className="tb-tm-panel-card tb-tm-txn-card">
                      <div className="tb-tm-txn-head">
                        <div className="tb-tm-txn-title-group">
                          <h3 style={{ margin: 0, fontSize: '0.94rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <DollarSign size={15} style={{ color: 'var(--accent-secondary)' }} aria-hidden="true" />
                            <span>Day&apos;s Transactions</span>
                          </h3>
                          <span className="tb-tm-txn-subtotal">
                            {dayExpenses.length} {dayExpenses.length === 1 ? 'item' : 'items'}
                            {dayExpenses.length > 0 ? ` · ${daySubtotalBase.toFixed(2)} ${baseCur}` : ''}
                          </span>
                        </div>

                        {itineraryDays.length > 1 && (
                          <select
                            className="form-control tb-tm-txn-day-select"
                            value={displayDayStr}
                            onChange={(e) => {
                              setCurrentDayStr(e.target.value);
                              setConfirmDeleteExpenseId(null);
                            }}
                            aria-label="Filter day's transactions by trip day"
                          >
                            {itineraryDays.map((d) => (
                              <option key={d.date} value={d.date}>
                                Day {d.dayNumber} · {formatAppDate(d.date)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {dayExpenses.length === 0 ? (
                        <div className="tb-tm-txn-empty">
                          <span>No expenses logged for {formatAppDate(displayDayStr) || 'this day'} yet.</span>
                        </div>
                      ) : (
                        <div className="tb-tm-txn-list">
                          {dayExpenses.map(({ exp, origAmt, cur, convertedBase, isForeign }) => {
                            const isSplit = Number(exp.is_split) === 1;
                            const payerId = exp.paid_by ? String(exp.paid_by) : 'self';
                            const payerName = getMemberName(payerId);
                            const forId = (!isSplit && exp.for_member && String(exp.for_member) !== payerId) ? String(exp.for_member) : null;
                            const splitCue = isSplit
                              ? `Split ${tripSplitConfig.splitCount}-way · Paid by ${payerName}`
                              : forId
                                ? `For ${getMemberName(forId)} · Paid by ${payerName}`
                                : `Personal · ${payerName}`;
                            const isConfirmingDel = confirmDeleteExpenseId === exp.id;

                            return (
                              <div key={exp.id} className="tb-tm-txn-row">
                                <div className="tb-tm-txn-main">
                                  <div className="tb-tm-txn-topline">
                                    <span className="tb-tm-txn-cat">{exp.category || 'Expense'}</span>
                                    <strong className="tb-tm-txn-notes">{exp.notes || 'Quick log'}</strong>
                                  </div>
                                  <div className="tb-tm-txn-meta">
                                    <span>{splitCue}</span>
                                    {exp.receipt_path && (
                                      <button
                                        type="button"
                                        className="tb-tm-txn-receipt-btn"
                                        onClick={() => setActivePdfUrl(exp.receipt_path)}
                                      >
                                        <FileText size={11} aria-hidden="true" /> Receipt
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="tb-tm-txn-right">
                                  <div className="tb-tm-txn-amounts">
                                    <strong>{origAmt.toFixed(2)} {cur}</strong>
                                    {isForeign && (
                                      <span className="tb-tm-txn-conv">≈ {convertedBase.toFixed(2)} {baseCur}</span>
                                    )}
                                  </div>

                                  {!isReadOnlyTrip && (
                                    isConfirmingDel ? (
                                      <div className="tb-tm-txn-confirm">
                                        <button
                                          type="button"
                                          className="tb-tm-txn-confirm-del"
                                          onClick={() => handleDeleteTripModeExpense(exp.id)}
                                        >
                                          Delete
                                        </button>
                                        <button
                                          type="button"
                                          className="tb-tm-txn-confirm-cancel"
                                          onClick={() => setConfirmDeleteExpenseId(null)}
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        className="tb-tm-txn-del-btn"
                                        onClick={() => setConfirmDeleteExpenseId(exp.id)}
                                        aria-label={`Delete ${exp.notes || exp.category} expense`}
                                        title="Delete expense"
                                      >
                                        <Trash2 size={14} aria-hidden="true" />
                                      </button>
                                    )
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* C3: International Exchange Rates Strip (Offline-readable + Live Refresh only when eligible) */}
                    {tmFxEligibility.isInternational && (tripRates.length > 0 || tmFxEligibility.canShowLiveRefresh) && (
                      <details className="tb-tm-disclosure" open={tripRates.length <= 3}>
                        <summary>
                          <span>
                            💱 Exchange Rates ({baseCur})
                            {tmFxEligibility.isFrozenHistorical ? ' · Historical' : ''}
                          </span>
                          <ChevronDown size={15} aria-hidden="true" />
                        </summary>
                        <div className="tb-tm-disclosure-body">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                            <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                              {tmFxEligibility.formattedLastFetchedAt
                                ? `Last fetched: ${tmFxEligibility.formattedLastFetchedAt}${tmFxEligibility.fxMeta?.source ? ` · ${tmFxEligibility.fxMeta.source}` : ''}`
                                : (tmFxEligibility.isFrozenHistorical ? 'Trip ended · Saved rates shown' : 'Saved conversion rates')}
                            </span>
                            {tmFxEligibility.canShowLiveRefresh && (
                              <button
                                type="button"
                                className="btn btn-secondary tb-fx-fetch-btn"
                                onClick={() => handleRefreshTripModeFxRates(currentTrip, baseCur, tmFxEligibility.coveredCurrencies)}
                                disabled={tmFxLoading || !isBrowserOnline}
                                title={!isBrowserOnline ? 'Requires internet connection' : 'Refresh live exchange rates'}
                              >
                                <RefreshCw size={12} className={tmFxLoading ? 'spin' : ''} aria-hidden="true" />
                                <span>{tmFxLoading ? 'Refreshing...' : (!isBrowserOnline ? 'Offline' : 'Refresh Live Rates')}</span>
                              </button>
                            )}
                          </div>

                          {tripRates.length > 0 && (
                            <div className="tb-fx-chips">
                              {tripRates.map((r) => {
                                const curCode = String(r.currency || '').toUpperCase();
                                const curMeta = tmFxEligibility.metaByCurrency[curCode];
                                const stamp = curMeta?.fetchedAt ? formatFxFetchedTimestamp(curMeta.fetchedAt) : '';
                                return (
                                  <div key={r.id} className="tb-fx-chip is-static">
                                    <span className="tb-fx-chip-rate">1 {curCode} = {r.rate} {baseCur}</span>
                                    <span className="tb-fx-chip-meta">
                                      {stamp ? `Fetched ${stamp}` : (curMeta?.isManual ? 'Manual' : 'Saved')}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {tmFxStatusMsg && (
                            <p className="tb-fx-status-msg" role="status">{tmFxStatusMsg}</p>
                          )}
                        </div>
                      </details>
                    )}

                    {showSplitDetails && (
                      <details className="tb-tm-disclosure">
                        <summary>
                          <span>
                            Group Split & Who Owes Whom
                            {expenseSplitSummary.settlements.length > 0 ? ` (${expenseSplitSummary.settlements.length})` : ' (Settled)'}
                          </span>
                          <ChevronDown size={15} aria-hidden="true" />
                        </summary>
                        <div className="tb-tm-disclosure-body" style={{ fontSize: '0.78rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            <span>Paid by Me: <b style={{ color: 'var(--text-primary)' }}>{expenseSplitSummary.myOutOfPocketPaid.toFixed(2)} {baseCur}</b></span>
                            <span>Group Total: <b style={{ color: 'var(--text-primary)' }}>{groupTotal.toFixed(2)} {baseCur}</b></span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', color: 'var(--text-secondary)', marginBottom: '10px' }}>
                            <span>🤝 Split Pool: <b style={{ color: 'var(--accent-purple-text)' }}>{expenseSplitSummary.totalSplitExpenses.toFixed(2)} {baseCur}</b></span>
                            <span>Per Share (÷{tripSplitConfig.splitCount}): <b style={{ color: 'var(--success)' }}>{expenseSplitSummary.perMemberShare.toFixed(2)} {baseCur}</b></span>
                          </div>

                          {expenseSplitSummary.settlements.length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              {expenseSplitSummary.settlements.map((s, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    background: 'rgba(16, 185, 129, 0.14)',
                                    border: '1px solid rgba(16, 185, 129, 0.35)',
                                    color: 'var(--accent-emerald-text)',
                                    padding: '4px 10px',
                                    borderRadius: '999px',
                                    fontSize: '0.74rem',
                                    fontWeight: 600
                                  }}
                                  title={s.breakdownNote}
                                >
                                  💸 <strong>{s.fromName}</strong> owes <strong>{s.toName}</strong>: <strong>{s.amount.toFixed(2)} {baseCur}</strong>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              ✅ All split expenses are settled — no one owes anything.
                            </div>
                          )}
                        </div>
                      </details>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* ==============================================================
              TAB 3: NOTES (With Category Filters + Inline Edit)
             ============================================================== */}
          {activeTripModeTab === 'notes' && (
            <div role="tabpanel" aria-labelledby="tb-tm-tab-notes">
              <div className="tb-tm-panel-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FileText size={16} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                    Trip Notes & Journal
                  </h3>
                  {!isReadOnlyTrip && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <ChecklistTemplatePicker
                        buttonLabel="Checklist"
                        compact
                        existingChecklists={existingTripChecklists}
                        onCreateFromTemplate={handleQuickCreateChecklist}
                        onAppendToChecklist={handleAppendToChecklist}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ width: 'auto', padding: '5px 12px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '4px', minHeight: '34px' }}
                        onClick={() => setShowTripNoteModal(true)}
                      >
                        <Plus size={13} aria-hidden="true" /> Add Note
                      </button>
                    </div>
                  )}
                </div>

                {/* Category Filter Chips */}
                {(() => {
                  const categories = ['All', ...Array.from(new Set(currentTripNotesList.map(n => n.category || 'General')))];
                  const filteredNotes = noteCategoryFilter === 'All'
                    ? currentTripNotesList
                    : currentTripNotesList.filter(n => (n.category || 'General') === noteCategoryFilter);

                  return (
                    <>
                      {categories.length > 2 && (
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
                          {categories.map(cat => {
                            const active = noteCategoryFilter === cat;
                            return (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => setNoteCategoryFilter(cat)}
                                style={{
                                  padding: '4px 10px',
                                  borderRadius: '999px',
                                  fontSize: '0.74rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  border: active ? '1px solid var(--accent-primary)' : '1px solid var(--border-glass)',
                                  background: active ? 'var(--accent-primary)' : 'var(--bg-surface-elevated)',
                                  color: active ? '#ffffff' : 'var(--text-secondary)'
                                }}
                              >
                                {cat}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {filteredNotes.length === 0 ? (
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontStyle: 'italic', margin: 0 }}>
                          {currentTripNotesList.length === 0
                            ? 'No notes logged yet. Tap "+ Add Note" to save flight numbers, hotel details, or daily reflections!'
                            : `No notes in "${noteCategoryFilter}".`}
                        </p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                          {filteredNotes.map(note => {
                            const isEditingThis = editingNoteId === note.id;
                            return (
                              <div key={note.id} style={{ background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '12px 14px' }}>
                                {isEditingThis ? (
                                  <form
                                    noValidate
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      handleSaveEditTripNote(note);
                                    }}
                                    style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
                                  >
                                    {editNoteFormError && (
                                      <div className="tb-form-error-banner" role="alert">
                                        <AlertCircle size={14} role="img" aria-label="Error" />
                                        <span>{editNoteFormError}</span>
                                      </div>
                                    )}
                                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                      <div style={{ flex: 2, minWidth: '140px' }}>
                                        <input
                                          ref={editNoteTitleRef}
                                          type="text"
                                          className={`form-control${editNoteFieldErrors.title ? ' tb-input-invalid' : ''}`}
                                          value={editNoteTitle}
                                          aria-invalid={editNoteFieldErrors.title ? 'true' : 'false'}
                                          aria-describedby={editNoteFieldErrors.title ? `tb-tm-edit-title-err-${note.id}` : undefined}
                                          onChange={(e) => {
                                            setEditNoteTitle(e.target.value);
                                            if (editNoteFieldErrors.title) {
                                              setEditNoteFieldErrors((prev) => ({ ...prev, title: undefined }));
                                            }
                                          }}
                                          placeholder="Note title (optional)"
                                          aria-label="Edit note title"
                                          style={{ fontSize: '0.84rem' }}
                                        />
                                        {editNoteFieldErrors.title && (
                                          <p id={`tb-tm-edit-title-err-${note.id}`} className="tb-field-error" role="alert">
                                            <AlertCircle size={13} role="img" aria-label="Error" />
                                            <span>{editNoteFieldErrors.title}</span>
                                          </p>
                                        )}
                                      </div>
                                      <select
                                        className="form-control"
                                        value={editNoteCategory}
                                        onChange={(e) => setEditNoteCategory(e.target.value)}
                                        aria-label="Edit note category"
                                        style={{ flex: 1, minWidth: '110px', fontSize: '0.8rem' }}
                                      >
                                        <option value="General">General</option>
                                        <option value="Flight">Flight</option>
                                        <option value="Hotel">Hotel</option>
                                        <option value="Packing">Packing</option>
                                        <option value="Journal">Journal</option>
                                      </select>
                                    </div>
                                    {noteDateSelectOptions.length > 2 && (
                                      <select
                                        className="form-control"
                                        value={editNoteDate}
                                        onChange={(e) => setEditNoteDate(e.target.value)}
                                        aria-label="Edit note linked day"
                                        style={{ fontSize: '0.78rem' }}
                                      >
                                        {noteDateSelectOptions.map((opt) => (
                                          <option key={opt.value || 'auto'} value={opt.value}>
                                            {opt.label}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    <div>
                                      <textarea
                                        ref={editNoteContentRef}
                                        className={`form-control${editNoteFieldErrors.content ? ' tb-input-invalid' : ''}`}
                                        rows="4"
                                        value={editNoteContent}
                                        aria-invalid={editNoteFieldErrors.content ? 'true' : 'false'}
                                        aria-describedby={editNoteFieldErrors.content ? `tb-tm-edit-content-err-${note.id}` : undefined}
                                        onChange={(e) => {
                                          setEditNoteContent(e.target.value);
                                          if (editNoteFieldErrors.content) {
                                            setEditNoteFieldErrors((prev) => ({ ...prev, content: undefined }));
                                          }
                                          if (editNoteFormError) setEditNoteFormError('');
                                        }}
                                        onKeyDown={(e) => {
                                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                            e.preventDefault();
                                            handleSaveEditTripNote(note);
                                          }
                                        }}
                                        aria-label="Edit note content"
                                        style={{ fontSize: '0.84rem', resize: 'vertical' }}
                                      />
                                      {editNoteFieldErrors.content && (
                                        <p id={`tb-tm-edit-content-err-${note.id}`} className="tb-field-error" role="alert">
                                          <AlertCircle size={13} role="img" aria-label="Error" />
                                          <span>{editNoteFieldErrors.content}</span>
                                        </p>
                                      )}
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                                      <button
                                        type="button"
                                        className="btn btn-secondary"
                                        style={{ width: 'auto', padding: '5px 12px', fontSize: '0.76rem' }}
                                        onClick={() => {
                                          setEditingNoteId(null);
                                          setEditNoteFieldErrors({});
                                          setEditNoteFormError('');
                                        }}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="submit"
                                        className="btn btn-primary"
                                        style={{ width: 'auto', padding: '5px 12px', fontSize: '0.76rem' }}
                                        disabled={isSavingEditNote}
                                      >
                                        {isSavingEditNote ? 'Saving...' : 'Save'}
                                      </button>
                                    </div>
                                  </form>
                                ) : (
                                  <>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                      <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                                        {note.title || 'Trip Note'}
                                      </span>
                                      {!isReadOnlyTrip && (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                          <button
                                            type="button"
                                            className="photo-action-btn"
                                            onClick={() => handleStartEditTripNote(note)}
                                            title="Edit Note"
                                            aria-label={`Edit note ${note.title || 'Trip Note'}`}
                                            style={{ minWidth: '30px', minHeight: '30px' }}
                                          >
                                            <Edit size={13} aria-hidden="true" />
                                          </button>
                                          <button
                                            type="button"
                                            className="photo-action-btn"
                                            onClick={() => handleDeleteTripNote(note.id)}
                                            title="Delete Note"
                                            aria-label={`Delete note ${note.title || 'Trip Note'}`}
                                            style={{ minWidth: '30px', minHeight: '30px' }}
                                          >
                                            <Trash2 size={13} aria-hidden="true" />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                    <div className="tb-note-card-badges" style={{ marginBottom: '4px' }}>
                                      <span style={{ fontSize: '0.68rem', backgroundColor: 'rgba(139, 92, 246, 0.14)', color: 'var(--accent-primary-hover)', padding: '2px 7px', borderRadius: '999px', textTransform: 'uppercase', fontWeight: 600 }}>
                                        {note.category || 'General'}
                                      </span>
                                      {(() => {
                                        const badge = formatNoteDateBadge(resolveNoteMatchedDays(note, itineraryDays));
                                        if (!badge) return null;
                                        return (
                                          <span
                                            className={`tb-note-date-badge ${badge.source === 'explicit' ? 'is-explicit' : 'is-auto'}`}
                                            title={badge.source === 'explicit' ? 'Pinned to this trip day (shown on Today tab)' : 'Auto-detected from note text (shown on Today tab)'}
                                          >
                                            {badge.source === 'explicit' ? '📅' : '✨'} {badge.label}
                                          </span>
                                        );
                                      })()}
                                    </div>
                                    {hasChecklistItems(note.content) ? (
                                      <ChecklistRenderer
                                        note={note}
                                        content={note.content}
                                        readOnly={isReadOnlyTrip}
                                        compact
                                        onChangeContent={(nextContent) => handleQuickUpdateNoteContent(note, nextContent)}
                                      />
                                    ) : (
                                      <ExpandableNotes
                                        value={note.content}
                                        maxLines={5}
                                        surface="inline"
                                        ariaContext={note.title || 'trip note'}
                                      />
                                    )}
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="empty-state">
          <Calendar size={48} className="empty-state-icon" />
          <h3>No Active Trips</h3>
          <p>Please switch back to Planning Mode and create a trip to unlock Trip Mode features.</p>
        </div>
      )}

      {/* Safe-Area Floating Action Button (Quick Expense Logger) */}
      {currentTrip && !isReadOnlyTrip && (
        <button
          type="button"
          className="tb-tm-fab"
          onClick={() => setShowExpenseModal(true)}
          aria-label="Log quick expense"
          title="Log Expense"
        >
          <DollarSign size={24} aria-hidden="true" />
        </button>
      )}

      {/* Quick Expense Modal dialog overlay */}
      {showExpenseModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.8)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000,
          padding: '20px'
        }}>
          <div className="login-card" style={{ maxWidth: '420px', width: '100%', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h3>Quick Expense</h3>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setShowExpenseModal(false)} />
            </div>

            <form onSubmit={handleQuickExpenseSubmit}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <div className="form-group" style={{ flex: 2 }}>
                  <label>Amount</label>
                  <input
                    type="number"
                    step="any"
                    required
                    className="form-control"
                    placeholder="0.00"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                  />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Currency</label>
                  <select className="form-control" value={expCurrency} onChange={(e) => setExpCurrency(e.target.value)}>
                    {STANDARD_CURRENCIES.concat(rates.filter(r => currentTrip && String(r.trip_id) === String(currentTrip.id)).map(r => r.currency))
                      .filter((cur, idx, self) => self.indexOf(cur) === idx)
                      .map(cur => (
                        <option key={cur} value={cur}>{cur}</option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Category</label>
                <select className="form-control" value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                  <option value="Food">🍽️ Food / Dining</option>
                  <option value="Snacks">☕ Snacks / Cafe</option>
                  <option value="Lunch">🍲 Lunch</option>
                  <option value="Dinner">🍽️ Dinner</option>
                  <option value="Transportation">🚕 Transport / Taxi</option>
                  <option value="Fuel">⛽ Fuel</option>
                  <option value="Hotel">🏨 Hotel / Stay</option>
                  <option value="Entertainment">🎟️ Ticket / Entry</option>
                  <option value="Other">💼 Other</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Paid By</label>
                  <select
                    className="form-control"
                    value={expPaidBy}
                    onChange={(e) => {
                      const nextPayer = e.target.value;
                      setExpPaidBy(nextPayer);
                      if (expForMember && String(expForMember) === String(nextPayer)) {
                        setExpForMember(null);
                      }
                    }}
                  >
                    <option value="self">👤 {getMemberName('self')}</option>
                    {tripSplitConfig.tripPeople.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Split / For Whom?</label>
                  <select
                    className="form-control"
                    value={expIsSplit ? 'split' : (expForMember && String(expForMember) !== String(expPaidBy || 'self') ? `for:${expForMember}` : 'self_payer')}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'split') {
                        setExpIsSplit(true);
                        setExpForMember(null);
                      } else if (val.startsWith('for:')) {
                        setExpIsSplit(false);
                        setExpForMember(val.replace('for:', ''));
                      } else {
                        setExpIsSplit(false);
                        setExpForMember(null);
                      }
                    }}
                  >
                    <option value="split">🤝 Split ({tripSplitConfig.splitCount}-way)</option>
                    <option value="self_payer">👤 Personal — For {getMemberName(expPaidBy)}</option>
                    {[
                      { id: 'self', name: getMemberName('self') },
                      ...tripSplitConfig.tripPeople.map(p => ({ id: String(p.id), name: p.name }))
                    ]
                      .filter(m => String(m.id) !== String(expPaidBy || 'self'))
                      .map(m => (
                        <option key={m.id} value={`for:${m.id}`}>
                          💸 Paid for {m.name} (100%)
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Notes / Tag</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. coffee, bus ticket..."
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Add Receipt Photo (Optional)</label>
                <input
                  type="file"
                  id="quick-exp-file"
                  className="form-control"
                  onChange={(e) => setExpFile(e.target.files[0])}
                />
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '24px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowExpenseModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Log Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Nearby Food Finder Modal */}
      {showFoodModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 10000,
          padding: '20px'
        }}>
          <div className="login-card" style={{ maxWidth: '560px', width: '100%', padding: '24px', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Utensils size={20} style={{ color: '#f59e0b' }} /> Nearby Food (Within 2 km)
                </h3>
                {foodSearchProvider && (
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px', display: 'block' }}>
                    Data Source: <strong style={{ color: foodSearchProvider === 'Google Places' ? '#4ade80' : 'var(--accent-primary)' }}>{foodSearchProvider}</strong>
                  </span>
                )}
              </div>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setShowFoodModal(false)} />
            </div>

            {/* Error Warning Banner */}
            {foodSearchError && (
              <div style={{
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                padding: '8px 12px',
                borderRadius: '6px',
                fontSize: '0.75rem',
                color: '#f59e0b',
                marginBottom: '12px'
              }}>
                ⚠️ {foodSearchError}
              </div>
            )}



            {/* Results Container */}
            <div style={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {foodSearchLoading ? (
                <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <RefreshCw size={24} className="sync-spinner" style={{ marginBottom: '8px' }} />
                  <p style={{ margin: 0, fontSize: '0.85rem' }}>Searching food spots within 2 km...</p>
                </div>
              ) : nearbyRestaurants.length === 0 ? (
                <div style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <Compass size={32} style={{ marginBottom: '8px' }} />
                  <p style={{ margin: 0, fontSize: '0.85rem' }}>No restaurants found within 2 km of your current location. Try switching category filters or enabling GPS.</p>
                </div>
              ) : (
                nearbyRestaurants.map(r => (
                  <div key={r.id} style={{ background: 'var(--bg-app)', border: '1px solid var(--border-glass)', borderRadius: '8px', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {/* Place Photo Thumbnail */}
                    {r.photoUrl && (
                      <img 
                        src={r.photoUrl} 
                        alt={r.name} 
                        style={{ width: '64px', height: '64px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--border-glass)' }} 
                        onError={(e) => { e.target.style.display = 'none'; }}
                      />
                    )}
                    
                    <div style={{ flexGrow: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 'bold', fontSize: '0.88rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                        {r.isBookmarked && (
                          <span style={{ backgroundColor: 'rgba(74, 222, 128, 0.2)', color: '#4ade80', fontSize: '0.62rem', padding: '1px 5px', borderRadius: '4px', fontWeight: 'bold' }}>
                            ★ Saved
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '10px', fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        <span style={{ color: 'var(--accent-secondary)', fontWeight: 600 }}>
                          📍 {r.distanceMeters < 1000 ? `${r.distanceMeters}m away` : `${(r.distanceMeters / 1000).toFixed(1)} km away`}
                        </span>
                        <span>⭐ {r.rating}</span>
                      </div>
                      {r.address && <p style={{ fontSize: '0.71rem', color: 'var(--text-muted)', margin: '3px 0 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.address}</p>}
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '0.75rem', width: 'auto' }}
                        onClick={() => {
                          const query = (r.lat && r.lon) ? `${r.lat},${r.lon}` : r.name;
                          window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, '_blank');
                        }}
                      >
                        🗺️ Maps
                      </button>
                      {!isReadOnlyTrip && (
                        <button
                          className="btn btn-primary"
                          style={{ padding: '6px 10px', fontSize: '0.75rem', width: 'auto' }}
                          onClick={async () => {
                            const newPlaceId = generateUUID();
                            const newPlace = {
                              id: newPlaceId,
                              location_id: locations[0]?.id || '',
                              name: r.name,
                              category: 'restaurant',
                              latitude: r.lat,
                              longitude: r.lon,
                              address: r.address,
                              visited: 0
                            };
                            await queueSyncAction('places', 'insert', newPlace);
                            await queueSyncAction('itinerary_items', 'insert', {
                              id: generateUUID(),
                              trip_id: currentTrip.id,
                              date: displayDayStr || currentDayStr || 'Day 1',
                              place_id: newPlaceId,
                              sequence_order: (itineraries.filter(i => String(i.trip_id) === String(currentTrip.id)).length + 1)
                            });
                            alert(`Added "${r.name}" to today's itinerary!`);
                          }}
                        >
                          + Add Stop
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Trip Note Modal Dialog */}
      {showTripNoteModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.8)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 10000,
          padding: '20px'
        }}>
          <div className="login-card" style={{ maxWidth: '440px', width: '100%', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={18} style={{ color: 'var(--accent-primary)' }} /> Add Trip Note
              </h3>
              <X
                size={20}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setShowTripNoteModal(false);
                  setNoteFieldErrors({});
                  setNoteFormError('');
                }}
              />
            </div>

            <form noValidate onSubmit={handleAddTripNote} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {noteFormError && (
                <div className="tb-form-error-banner" role="alert">
                  <AlertCircle size={15} role="img" aria-label="Error" />
                  <span>{noteFormError}</span>
                </div>
              )}

              <div className="form-group">
                <label htmlFor="tb-tm-note-title" style={{ fontSize: '0.8rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                  Title <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(optional — defaults to &ldquo;Trip Note&rdquo;)</span>
                </label>
                <input
                  ref={addNoteTitleRef}
                  id="tb-tm-note-title"
                  type="text"
                  className={`form-control${noteFieldErrors.title ? ' tb-input-invalid' : ''}`}
                  placeholder="e.g. Flight Info, Hotel Check-in..."
                  value={noteTitle}
                  aria-invalid={noteFieldErrors.title ? 'true' : 'false'}
                  aria-describedby={noteFieldErrors.title ? 'tb-tm-note-title-error' : undefined}
                  onChange={(e) => {
                    setNoteTitle(e.target.value);
                    if (noteFieldErrors.title) {
                      setNoteFieldErrors((prev) => ({ ...prev, title: undefined }));
                    }
                  }}
                  autoFocus
                />
                {noteFieldErrors.title && (
                  <p id="tb-tm-note-title-error" className="tb-field-error" role="alert">
                    <AlertCircle size={13} role="img" aria-label="Error" />
                    <span>{noteFieldErrors.title}</span>
                  </p>
                )}
              </div>

              <div className="form-group">
                <label style={{ fontSize: '0.8rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Category</label>
                <select
                  className="form-control"
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value)}
                >
                  <option value="General">📝 General Note</option>
                  <option value="Flight">✈️ Flight / Transit</option>
                  <option value="Hotel">🏨 Hotel / Lodging</option>
                  <option value="Packing">🎒 Packing List</option>
                  <option value="Journal">📖 Travel Journal</option>
                </select>
              </div>

              {noteDateSelectOptions.length > 2 && (
                <div className="form-group">
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                    Day / Date <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(highlights on Today)</span>
                  </label>
                  <select
                    className="form-control"
                    value={noteDate}
                    onChange={(e) => setNoteDate(e.target.value)}
                    aria-label="Link note to a trip day or auto-detect"
                  >
                    {noteDateSelectOptions.map((opt) => (
                      <option key={opt.value || 'auto'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="form-group">
                <label htmlFor="tb-tm-note-content" style={{ fontSize: '0.8rem', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Note Details *</label>
                <textarea
                  ref={addNoteContentRef}
                  id="tb-tm-note-content"
                  className={`form-control${noteFieldErrors.content ? ' tb-input-invalid' : ''}`}
                  rows="4"
                  placeholder="Write notes, hotel instructions, or travel journal reflections..."
                  value={noteContent}
                  aria-invalid={noteFieldErrors.content ? 'true' : 'false'}
                  aria-describedby={noteFieldErrors.content ? 'tb-tm-note-content-error' : undefined}
                  onChange={(e) => {
                    setNoteContent(e.target.value);
                    if (noteFieldErrors.content) {
                      setNoteFieldErrors((prev) => ({ ...prev, content: undefined }));
                    }
                    if (noteFormError) setNoteFormError('');
                  }}
                />
                {noteFieldErrors.content && (
                  <p id="tb-tm-note-content-error" className="tb-field-error" role="alert">
                    <AlertCircle size={13} role="img" aria-label="Error" />
                    <span>{noteFieldErrors.content}</span>
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowTripNoteModal(false);
                    setNoteFieldErrors({});
                    setNoteFormError('');
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingTripNote}>
                  {isSavingTripNote ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activePdfUrl && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'var(--bg-app)', zIndex: 2000
        }}>
          <button 
            onClick={() => setActivePdfUrl(null)} 
            style={{ 
              position: 'absolute', 
              top: '16px', 
              right: '16px', 
              width: '36px', 
              height: '36px', 
              borderRadius: '50%', 
              background: 'rgba(0, 0, 0, 0.5)', 
              color: '#fff', 
              border: '1px solid rgba(255, 255, 255, 0.2)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              cursor: 'pointer',
              zIndex: 2010,
              fontSize: '18px',
              fontWeight: 'bold',
              backdropFilter: 'blur(4px)'
            }}
            title="Close"
          >
            ✕
          </button>
          <iframe 
            src={activePdfUrl} 
            style={{ width: '100%', height: '100%', border: 'none' }} 
            title="PDF Document Viewer"
          />
        </div>
      )}

      {/* OwnTracks Day Trail Modal */}
      {showDayTrailModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          zIndex: 2000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px'
        }}>
          <div style={{
            background: 'var(--bg-surface-elevated, #1a1a24)',
            border: '1px solid var(--border-glass)',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '850px',
            height: '80vh',
            maxHeight: '700px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 24px 48px rgba(0,0,0,0.5)'
          }}>
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-glass)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'var(--bg-surface)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <MapPin size={20} style={{ color: 'var(--accent-primary)' }} />
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                    GPS Trail: {displayDayStr}
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {loadingDayTrail ? 'Loading coordinates...' : `${dayTrailPoints.length} points recorded`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDayTrailModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
              {loadingDayTrail ? (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
                  <RefreshCw size={20} className="sync-spinner" />
                  <span>Loading GPS coordinates for today...</span>
                </div>
              ) : dayTrailPoints.length === 0 ? (
                <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '30px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <MapPin size={36} style={{ color: 'var(--text-muted)', marginBottom: '10px' }} />
                  <strong style={{ color: 'var(--text-primary)', marginBottom: '4px' }}>No GPS coordinates recorded for this day</strong>
                  <p style={{ fontSize: '0.82rem', maxWidth: '420px', margin: 0 }}>
                    Coordinates sent from your OwnTracks app during this trip day will automatically be mapped here.
                  </p>
                </div>
              ) : (
                <div style={{ width: '100%', height: '100%' }}>
                  <MapView gpsTrackPoints={dayTrailPoints} />
                </div>
              )}
            </div>

            <div style={{
              padding: '10px 20px',
              borderTop: '1px solid var(--border-glass)',
              background: 'var(--bg-surface)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {distanceByDay[displayDayStr] !== undefined ? `Distance logged: ${distanceByDay[displayDayStr]} km` : ''}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowDayTrailModal(false)}
                style={{ fontSize: '0.8rem', padding: '4px 14px' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(15, 23, 42, 0.95)',
          color: '#ffffff',
          padding: '10px 20px',
          borderRadius: '24px',
          boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5), 0 0 15px rgba(99, 102, 241, 0.3)',
          border: '1px solid rgba(99, 102, 241, 0.4)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '0.88rem',
          fontWeight: 600,
          backdropFilter: 'blur(10px)',
          animation: 'slideUpFade 0.25s ease-out'
        }}>
          <span>✅</span>
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
