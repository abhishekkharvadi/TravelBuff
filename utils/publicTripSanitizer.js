/**
 * Strict Privacy Allowlist Sanitizer for Public Read-Only Trip Links (TravelBuff v8.3.0).
 *
 * Pure module with zero DB/HTTP dependencies:
 * - Constructs brand-new allowlist objects (never spreads raw DB rows).
 * - Unconditionally omits user_addresses, expenses, splits, gps_logs, Immich tokens/albums,
 *   owner emails/usernames/user_ids, reservation ticket files, and booking confirmation/PNR codes.
 * - Filters private home_* itinerary stops and unsafe /api/immich/* image URLs.
 */

const PRIVATE_DETAIL_KEYS = new Set([
  'confirmation',
  'confirmationnumber',
  'confirmation_number',
  'confirmationcode',
  'confirmation_code',
  'bookingref',
  'booking_ref',
  'bookingreference',
  'booking_reference',
  'pnr',
  'recordlocator',
  'record_locator',
  'ticketnumber',
  'ticket_number',
  'reservationnumber',
  'reservation_number',
  'pin',
  'accesscode',
  'access_code',
  'doorcode',
  'door_code',
  'passcode',
  'cost',
  'price',
  'amount'
]);

// Redacts explicit booking/PNR references in freeform reservation notes
const REDACT_REF_PATTERNS = [
  /\b(?:pnr|conf(?:irmation)?|booking\s*(?:ref(?:erence)?|code|id|#)|ref(?:erence)?|record\s*locator|ticket\s*(?:no\.?|#|number)|door\s*code|access\s*code|pin)\s*(?::|#|-|\s+is)?\s*[A-Z0-9][A-Z0-9-]{3,19}\b/gi
];

const CURATED_GRADIENTS = [
  'linear-gradient(135deg, #132a4a 0%, #1d4e6b 55%, #0f172a 100%)',
  'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 55%, #0f172a 100%)',
  'linear-gradient(135deg, #064e3b 0%, #0f766e 55%, #0f172a 100%)',
  'linear-gradient(135deg, #431407 0%, #9a3412 55%, #0f172a 100%)',
  'linear-gradient(135deg, #172554 0%, #1e40af 55%, #0f172a 100%)'
];

export function safeJsonParse(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch (_) {
      return fallback;
    }
  }
  return fallback;
}

/**
 * Checks whether an image URL is safe to expose to unauthenticated public viewers.
 * Strictly blocks Immich proxy endpoints, auth tokens in query params, and unsafe schemes.
 */
export function isPublicSafeImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  // Block any authenticated/internal API proxy paths or embedded auth tokens
  if (
    lower.startsWith('/api/') ||
    lower.includes('/api/immich') ||
    lower.includes('token=') ||
    lower.includes('authorization=') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('data:')
  ) {
    return false;
  }

  // Allow local static uploaded media or standard HTTPS public URLs
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) {
    return !trimmed.includes('..');
  }
  if (lower.startsWith('https://')) {
    return true;
  }
  return false;
}

export function normalizePublicImageUrl(url) {
  if (!isPublicSafeImageUrl(url)) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('uploads/')) return `/${trimmed}`;
  return trimmed;
}

/**
 * Sanitizes a reservation row for public viewing when include_reservations === 1.
 * Strictly strips file_path, confirmation/PNR/booking code keys, and masks obvious
 * confirmation codes inside freeform notes.
 */
export function sanitizeReservationForPublic(row) {
  if (!row || typeof row !== 'object') return null;

  let rawDetails = {};
  if (typeof row.details === 'string') {
    const trimmed = row.details.trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          rawDetails = parsed;
        } else {
          rawDetails = { notes: trimmed };
        }
      } catch (_) {
        rawDetails = { notes: trimmed };
      }
    }
  } else if (row.details && typeof row.details === 'object' && !Array.isArray(row.details)) {
    rawDetails = row.details;
  }

  const date = typeof rawDetails.date === 'string' && rawDetails.date.trim()
    ? rawDetails.date.trim().slice(0, 32)
    : null;

  // Gather safe descriptive text while skipping every sensitive key
  const safeNotesParts = [];
  for (const [key, val] of Object.entries(rawDetails)) {
    const normalizedKey = key.toLowerCase().replace(/\s+/g, '');
    if (normalizedKey === 'date' || PRIVATE_DETAIL_KEYS.has(normalizedKey)) continue;
    if (typeof val === 'string' && val.trim()) {
      let cleaned = val.trim();
      for (const re of REDACT_REF_PATTERNS) {
        cleaned = cleaned.replace(re, '[Reference hidden]');
      }
      if (cleaned) safeNotesParts.push(cleaned);
    }
  }

  return {
    id: String(row.id),
    type: String(row.type || 'Booking'),
    title: String(row.title || 'Reservation'),
    date,
    summary: safeNotesParts.join(' · ') || null
  };
}

function addDaysIso(startIso, delta) {
  const m = String(startIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  return dt.toISOString().slice(0, 10);
}

function getScalarDayLocationId(dayLocationsObj, dateKey) {
  if (!dayLocationsObj || typeof dayLocationsObj !== 'object') return null;
  const val = dayLocationsObj[dateKey];
  if (!val) return null;
  if (Array.isArray(val)) return val[0] ? String(val[0]) : null;
  return String(val);
}

function pickGradientForTitle(title = '') {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = ((hash << 5) - hash + title.charCodeAt(i)) | 0;
  }
  return CURATED_GRADIENTS[Math.abs(hash) % CURATED_GRADIENTS.length];
}

function isPrivateHomeStop(item, placeObj) {
  if (!item) return false;
  const pid = item.place_id ? String(item.place_id) : '';
  if (pid.startsWith('home_')) return true;
  if (placeObj?.is_home) return true;
  const cat = String(item.custom_category || placeObj?.category || '').trim().toLowerCase();
  if (cat === 'home address' || cat === 'home') return true;
  return false;
}

function computeHaversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeSimpleDayPace(stopCount, totalKm) {
  if (stopCount === 0) return { label: 'Open', tone: 'open' };
  const score = stopCount + totalKm / 40;
  if (score <= 2.5) return { label: 'Relaxed', tone: 'relaxed' };
  if (score <= 5) return { label: 'Balanced', tone: 'balanced' };
  if (score <= 7.5) return { label: 'Busy', tone: 'busy' };
  return { label: 'Packed', tone: 'packed' };
}

/**
 * Builds the complete, strictly sanitized public trip payload.
 * Never leaks private user data, addresses, finances, GPS logs, or auth tokens.
 */
export function sanitizeTripPayloadForPublic({
  trip,
  link = {},
  itineraryItems = [],
  locations = [],
  places = [],
  photos = [],
  reservations = [],
  tripNotes = [],
  weatherByDate = {}
} = {}) {
  if (!trip) return null;

  const parsedNotes = safeJsonParse(trip.notes, {});
  const lengthDays = Math.max(1, Number(trip.length) || 1);
  const startIso = trip.start_date && /^\d{4}-\d{2}-\d{2}/.test(String(trip.start_date))
    ? String(trip.start_date).slice(0, 10)
    : null;
  const endIso = trip.end_date && /^\d{4}-\d{2}-\d{2}/.test(String(trip.end_date))
    ? String(trip.end_date).slice(0, 10)
    : (startIso ? addDaysIso(startIso, lengthDays - 1) : null);

  const locById = new Map((locations || []).map((l) => [String(l.id), l]));
  const placeById = new Map((places || []).map((p) => [String(p.id), p]));

  // Map best public-safe featured photo per entity_id
  const photoByEntityId = new Map();
  for (const ph of photos || []) {
    if (!ph || !ph.entity_id) continue;
    const safeUrl = normalizePublicImageUrl(ph.file_path || ph.url);
    if (!safeUrl) continue;
    const key = String(ph.entity_id);
    if (!photoByEntityId.has(key) || Number(ph.is_featured) === 1) {
      photoByEntityId.set(key, safeUrl);
    }
  }

  // Resolve public-safe cover photo (customCover -> featured destination photo -> gradient fallback)
  let coverPhotoUrl = null;
  let coverPosition = 'center';
  if (parsedNotes.customCover) {
    if (typeof parsedNotes.customCover === 'string') {
      coverPhotoUrl = normalizePublicImageUrl(parsedNotes.customCover);
    } else if (typeof parsedNotes.customCover === 'object') {
      coverPhotoUrl = normalizePublicImageUrl(parsedNotes.customCover.url);
      if (['top', 'center', 'bottom'].includes(parsedNotes.customCover.position)) {
        coverPosition = parsedNotes.customCover.position;
      }
    }
  }

  const dayLocations = parsedNotes.dayLocations || {};
  const hotelsObj = parsedNotes.hotels || {};
  const segmentTransport = parsedNotes.segmentTransport || {};

  // Build ordered destination summary names
  const destinationNames = [];
  const seenDest = new Set();
  const addDestName = (locObj) => {
    if (!locObj || !locObj.name) return;
    const key = String(locObj.id);
    if (seenDest.has(key)) return;
    seenDest.add(key);
    destinationNames.push(locObj.country ? `${locObj.name}, ${locObj.country}` : locObj.name);
    if (!coverPhotoUrl) {
      coverPhotoUrl =
        photoByEntityId.get(key) ||
        normalizePublicImageUrl(locObj.local_file_data) ||
        null;
    }
  };

  if (Array.isArray(parsedNotes.locationIds)) {
    for (const lid of parsedNotes.locationIds) {
      addDestName(locById.get(String(lid)));
    }
  }

  // Build day schedule list
  const days = [];
  const includeWeather = Boolean(Number(link.include_weather ?? 1));
  const includeNotes = Boolean(Number(link.include_notes ?? 0));
  const includeReservations = Boolean(Number(link.include_reservations ?? 0));

  for (let i = 0; i < lengthDays; i += 1) {
    const dayNumber = i + 1;
    const dateKey = startIso ? addDaysIso(startIso, i) : `Day ${dayNumber}`;
    const dayLabel = `Day ${dayNumber}`;

    const assignedLocId =
      getScalarDayLocationId(dayLocations, dateKey) ||
      getScalarDayLocationId(dayLocations, dayLabel);
    const assignedLoc = assignedLocId ? locById.get(String(assignedLocId)) : null;
    if (assignedLoc) addDestName(assignedLoc);

    const hotelPlaceId = hotelsObj[dateKey] || hotelsObj[dayLabel] || null;
    const hotelPlace = hotelPlaceId && !String(hotelPlaceId).startsWith('home_')
      ? placeById.get(String(hotelPlaceId))
      : null;

    const rawDayItems = (itineraryItems || [])
      .filter((it) => {
        if (!it) return false;
        const d = String(it.date || '').trim();
        if (d === dateKey || d === dayLabel) return true;
        if (startIso && d.startsWith(`Day ${dayNumber} (`)) return true;
        return false;
      })
      .sort((a, b) => (Number(a.sequence_order) || 0) - (Number(b.sequence_order) || 0));

    const stops = [];
    let totalDistanceKm = 0;
    let totalDurationMins = 0;
    let prevCoord = null;

    for (const it of rawDayItems) {
      const placeObj = it.place_id ? placeById.get(String(it.place_id)) : null;
      if (isPrivateHomeStop(it, placeObj)) {
        // Strictly omit private user_addresses / home_* stops and their coordinates
        continue;
      }

      const name = String(placeObj?.name || it.custom_name || '').trim();
      if (!name) continue;

      const lat = Number(placeObj?.latitude ?? it.custom_lat);
      const lng = Number(placeObj?.longitude ?? it.custom_lng);
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);

      let distKm = Number(it.distance_from_prev);
      if (!Number.isFinite(distKm) || distKm < 0) {
        distKm = prevCoord && hasCoords ? Math.round(computeHaversineKm(prevCoord.lat, prevCoord.lng, lat, lng) * 10) / 10 : null;
      } else {
        distKm = Math.round(distKm * 10) / 10;
      }
      if (distKm && distKm > 0) totalDistanceKm += distKm;

      const durMins = Number(it.duration_from_prev);
      const safeDur = Number.isFinite(durMins) && durMins > 0 ? Math.round(durMins) : null;
      if (safeDur) totalDurationMins += safeDur;

      const placePhoto = placeObj
        ? (photoByEntityId.get(String(placeObj.id)) || normalizePublicImageUrl(placeObj.local_file_data))
        : null;
      if (!coverPhotoUrl && placePhoto) {
        coverPhotoUrl = placePhoto;
      }

      // Check segment transport label if configured between previous stop and this stop
      const prevStop = stops[stops.length - 1];
      const segKey = prevStop ? `${dateKey}_${prevStop.placeKey}_${it.place_id || it.id}` : null;
      const transportMode = segKey && segmentTransport[segKey] ? String(segmentTransport[segKey]) : null;

      stops.push({
        id: String(it.id),
        placeKey: String(it.place_id || it.id),
        name,
        category: String(placeObj?.category || it.custom_category || 'Attraction'),
        address: placeObj?.address ? String(placeObj.address) : null,
        description: placeObj?.notes ? String(placeObj.notes) : null,
        tripNote: it.notes ? String(it.notes) : null,
        latitude: hasCoords ? lat : null,
        longitude: hasCoords ? lng : null,
        distanceFromPrevKm: distKm,
        durationFromPrevMins: safeDur,
        transportMode,
        photoUrl: placePhoto
      });

      if (hasCoords) {
        prevCoord = { lat, lng };
      }
    }

    const dayWeather = includeWeather && startIso && weatherByDate?.[dateKey]
      ? {
          icon: weatherByDate[dateKey].icon || '🌤️',
          label: weatherByDate[dateKey].label || 'Mild',
          tempMinC: weatherByDate[dateKey].tempMinC ?? null,
          tempMaxC: weatherByDate[dateKey].tempMaxC ?? null,
          precipProbPct: weatherByDate[dateKey].precipProbPct ?? null,
          kind: weatherByDate[dateKey].kind || 'forecast'
        }
      : null;

    const roundedTotalKm = Math.round(totalDistanceKm * 10) / 10;
    const baseLat = Number(assignedLoc?.latitude);
    const baseLng = Number(assignedLoc?.longitude);

    days.push({
      dayNumber,
      date: dateKey,
      isDated: Boolean(startIso),
      baseLocationName: assignedLoc?.name || null,
      baseLocationCountry: assignedLoc?.country || null,
      baseLocationCoords:
        Number.isFinite(baseLat) && Number.isFinite(baseLng)
          ? { lat: baseLat, lng: baseLng }
          : null,
      stayName: hotelPlace?.name || null,
      stayCoords:
        hotelPlace && Number.isFinite(Number(hotelPlace.latitude)) && Number.isFinite(Number(hotelPlace.longitude))
          ? { lat: Number(hotelPlace.latitude), lng: Number(hotelPlace.longitude) }
          : null,
      weather: dayWeather,
      pace: computeSimpleDayPace(stops.length, roundedTotalKm),
      totalDistanceKm: roundedTotalKm,
      totalDurationMins,
      stops
    });
  }

  // Optional sanitized reservations
  const publicReservations = includeReservations
    ? (reservations || []).map(sanitizeReservationForPublic).filter(Boolean)
    : [];

  // Optional trip notes & checklists
  const publicNotes = includeNotes
    ? (tripNotes || [])
        .filter((n) => n && typeof n.content === 'string' && n.content.trim())
        .map((n) => ({
          id: String(n.id),
          title: String(n.title || 'Trip Note'),
          content: String(n.content),
          category: String(n.category || 'General'),
          note_date: n.note_date ? String(n.note_date) : null
        }))
    : [];

  const description = typeof parsedNotes.description === 'string' && parsedNotes.description.trim()
    ? parsedNotes.description.trim()
    : null;

  return {
    schemaVersion: 1,
    trip: {
      name: String(trip.name || 'Shared Trip'),
      description,
      startDate: startIso,
      endDate: endIso,
      length: lengthDays,
      destinations: destinationNames,
      coverPhoto: {
        url: coverPhotoUrl,
        position: coverPosition,
        fallbackGradient: pickGradientForTitle(String(trip.name || 'Trip'))
      }
    },
    privacy: {
      includeWeather,
      includeNotes,
      includeReservations
    },
    days,
    reservations: publicReservations,
    notes: publicNotes
  };
}
