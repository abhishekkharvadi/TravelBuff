import { db, generateUUID, queueSyncAction } from '../clientDb.js';
import { safeParseNotes } from '../components/trip/tripViewUtils.js';

function addDaysIso(isoDate, delta) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  return d.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso, toIso) {
  const a = String(fromIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const b = String(toIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!a || !b) return null;
  const t1 = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const t2 = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((t2 - t1) / 86400000);
}

async function bestEffortGeocode(query, token) {
  if (!query || !token) return null;
  try {
    const res = await fetch(`/api/import/geocode?query=${encodeURIComponent(query)}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const first = Array.isArray(data) ? data[0] : data;
    if (first && first.lat != null && first.lon != null) {
      const lat = parseFloat(first.lat);
      const lon = parseFloat(first.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon };
      }
    }
  } catch (_) {}
  return null;
}

async function bestEffortPhotoLookup(query, lat, lon, token) {
  if (!query || !token) return { url: null, description: '' };
  try {
    const res = await fetch('/api/import/search-photo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ query, latitude: lat ?? null, longitude: lon ?? null })
    });
    if (!res.ok) return { url: null, description: '' };
    const data = await res.json();
    return {
      url: data?.fileUrl || data?.imageUrl || null,
      description: data?.description || ''
    };
  } catch (_) {}
  return { url: null, description: '' };
}

/**
 * Finds or creates a Location in the user's personal library (deduplicated case-insensitively by name).
 */
async function ensureLocationRecord({ name, state = '', country = '', latitude = null, longitude = null, description = '', token, locationsList }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return null;

  const existing = (locationsList || []).find(
    (l) =>
      Number(l.is_folder) !== 1 &&
      Number(l.is_archived) !== 1 &&
      Number(l.is_shared_external) !== 1 &&
      String(l.name || '').trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (existing) return existing;

  let lat = latitude != null && Number.isFinite(Number(latitude)) ? Number(latitude) : null;
  let lon = longitude != null && Number.isFinite(Number(longitude)) ? Number(longitude) : null;

  if (lat === null || lon === null) {
    const geo = await bestEffortGeocode([cleanName, state, country].filter(Boolean).join(', '), token);
    if (geo) {
      lat = geo.lat;
      lon = geo.lon;
    }
  }

  const photoInfo = await bestEffortPhotoLookup(cleanName, lat, lon, token);
  const newLocId = generateUUID();
  const newLocation = {
    id: newLocId,
    name: cleanName,
    state: String(state || '').trim(),
    country: String(country || '').trim(),
    latitude: lat,
    longitude: lon,
    notes: description || photoInfo.description || '',
    visited: 0,
    local_file_data: photoInfo.url || null,
    is_folder: 0,
    parent_id: null,
    is_archived: 0,
    photo_sync_status: photoInfo.url ? 'completed' : 'failed',
    created_at: new Date().toISOString()
  };

  await queueSyncAction('locations', 'insert', newLocation);
  if (photoInfo.url) {
    await queueSyncAction('entity_photos', 'insert', {
      id: generateUUID(),
      entity_id: newLocId,
      file_path: photoInfo.url,
      is_featured: 1,
      created_at: new Date().toISOString()
    });
  }
  locationsList.push(newLocation);
  return newLocation;
}

/**
 * Saves an AI-suggested place into the user's Locations + Places library (reusing existing records).
 */
export async function saveSuggestedPlaceToLibrary({ suggestion, token }) {
  if (!suggestion || !suggestion.name) {
    throw new Error('Suggested place is missing a name.');
  }

  const allLocations = await db.locations.toArray();
  const allPlaces = await db.places.toArray();

  const placeName = String(suggestion.name).trim();
  const locName = String(suggestion.location || suggestion.city || suggestion.country || placeName).trim();

  const parentLoc = await ensureLocationRecord({
    name: locName,
    state: suggestion.state || '',
    country: suggestion.country || '',
    latitude: suggestion.latitude,
    longitude: suggestion.longitude,
    description: '',
    token,
    locationsList: allLocations
  });

  if (!parentLoc) {
    throw new Error('Could not resolve parent location for this place.');
  }

  // If suggestion itself IS just a city/destination and matches the parent location name, return location directly
  const existingPlace = allPlaces.find(
    (p) =>
      String(p.location_id) === String(parentLoc.id) &&
      Number(p.is_archived) !== 1 &&
      String(p.name || '').trim().toLowerCase() === placeName.toLowerCase()
  );

  if (existingPlace) {
    return { location: parentLoc, place: existingPlace, alreadyExisted: true };
  }

  let lat = suggestion.latitude != null && Number.isFinite(Number(suggestion.latitude)) ? Number(suggestion.latitude) : null;
  let lon = suggestion.longitude != null && Number.isFinite(Number(suggestion.longitude)) ? Number(suggestion.longitude) : null;

  if (lat === null || lon === null) {
    const geo = await bestEffortGeocode(`${placeName}, ${locName}${suggestion.country ? `, ${suggestion.country}` : ''}`, token);
    if (geo) {
      lat = geo.lat;
      lon = geo.lon;
    }
  }

  const photoInfo = await bestEffortPhotoLookup(`${placeName} ${locName}`, lat, lon, token);
  const newPlaceId = generateUUID();
  const newPlace = {
    id: newPlaceId,
    location_id: parentLoc.id,
    name: placeName,
    category: suggestion.category || 'Attraction',
    address: suggestion.address || [locName, suggestion.country].filter(Boolean).join(', '),
    latitude: lat,
    longitude: lon,
    visited: 0,
    notes: suggestion.reason || suggestion.description || photoInfo.description || '',
    local_file_data: photoInfo.url || null,
    is_archived: 0,
    photo_sync_status: photoInfo.url ? 'completed' : 'failed',
    created_at: new Date().toISOString()
  };

  await queueSyncAction('places', 'insert', newPlace);
  if (photoInfo.url) {
    await queueSyncAction('entity_photos', 'insert', {
      id: generateUUID(),
      entity_id: newPlaceId,
      file_path: photoInfo.url,
      is_featured: 1,
      created_at: new Date().toISOString()
    });
  }

  return { location: parentLoc, place: newPlace, alreadyExisted: false };
}

/**
 * Saves an AI-suggested place (if not already saved) and adds it as a stop on a specific Trip day.
 * Prevents inserting duplicate itinerary entries when the place is already scheduled in that trip.
 */
export async function addSuggestedPlaceToTrip({ suggestion, tripId, dateKey, token }) {
  const { location, place } = await saveSuggestedPlaceToLibrary({ suggestion, token });
  const existingItems = await db.itinerary_items.where('trip_id').equals(tripId).toArray();
  const existingMatch = existingItems.find((it) => String(it.place_id) === String(place.id));
  if (existingMatch) {
    return { location, place, itineraryItem: existingMatch, alreadyInTrip: true };
  }

  const dayItems = existingItems.filter((it) => String(it.date) === String(dateKey));
  const maxOrder = dayItems.reduce((acc, it) => Math.max(acc, Number(it.sequence_order) || 0), 0);

  const newItem = {
    id: generateUUID(),
    trip_id: tripId,
    date: dateKey,
    place_id: place.id,
    location_id: location.id,
    sequence_order: maxOrder + 1,
    notes: suggestion.reason || '',
    created_at: new Date().toISOString()
  };

  await queueSyncAction('itinerary_items', 'insert', newItem);
  return { location, place, itineraryItem: newItem, alreadyInTrip: false };
}

/**
 * Full 2-phase draft Trip Builder directly from Home Search AI's structured tripDraft.
 * Creates/reuses Locations & Places (best-effort geocode + photo), builds the Trip with dayLocations,
 * and schedules every checked stop across Days 1..N.
 */
export async function createDraftTripFromAiPlan({
  tripDraft,
  tripName,
  startDate = '',
  lengthDays,
  checkedStopKeys = null,
  token,
  onProgress = null
}) {
  if (!tripDraft) throw new Error('Trip draft is missing.');

  const allLocations = await db.locations.toArray();
  const allPlaces = await db.places.toArray();

  const resolvedLength = Math.min(
    21,
    Math.max(1, parseInt(lengthDays, 10) || parseInt(tripDraft.lengthDays, 10) || tripDraft.days?.length || 3)
  );
  const cleanStart = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : null;
  const cleanEnd = cleanStart ? addDaysIso(cleanStart, resolvedLength - 1) : null;
  const finalTripName = String(tripName || tripDraft.name || 'Planned Trip').trim();

  // Phase 1: Resolve all unique Locations referenced in tripDraft.locations and days
  const locMapByLower = new Map();
  const rawLocs = Array.isArray(tripDraft.locations) ? tripDraft.locations : [];
  for (let i = 0; i < rawLocs.length; i++) {
    const l = rawLocs[i];
    if (!l?.name) continue;
    onProgress?.(`Resolving destination "${l.name}" (${i + 1}/${rawLocs.length})...`);
    const savedLoc = await ensureLocationRecord({
      name: l.name,
      state: l.state || '',
      country: l.country || '',
      latitude: l.latitude,
      longitude: l.longitude,
      description: l.description || '',
      token,
      locationsList: allLocations
    });
    if (savedLoc) {
      locMapByLower.set(savedLoc.name.toLowerCase(), savedLoc);
    }
  }

  // Ensure any locationName mentioned on a day also exists
  const daysArr = Array.isArray(tripDraft.days) ? tripDraft.days.slice(0, resolvedLength) : [];
  for (const d of daysArr) {
    const ln = String(d.locationName || '').trim();
    if (ln && !locMapByLower.has(ln.toLowerCase())) {
      onProgress?.(`Resolving destination "${ln}"...`);
      const savedLoc = await ensureLocationRecord({
        name: ln,
        country: d.stops?.[0]?.country || '',
        token,
        locationsList: allLocations
      });
      if (savedLoc) locMapByLower.set(savedLoc.name.toLowerCase(), savedLoc);
    }
  }

  // Phase 2: Create the Trip record with dayLocations & locationIds
  const tripId = generateUUID();
  const dayLocations = {};
  const locationIdSet = new Set();

  for (let dIdx = 0; dIdx < resolvedLength; dIdx++) {
    const dayObj = daysArr[dIdx];
    const dateKey = cleanStart ? addDaysIso(cleanStart, dIdx) : `Day ${dIdx + 1}`;
    const locName = String(dayObj?.locationName || rawLocs[0]?.name || '').trim();
    const locRec = locName ? locMapByLower.get(locName.toLowerCase()) : null;
    if (locRec) {
      dayLocations[dateKey] = locRec.id;
      locationIdSet.add(locRec.id);
    }
  }

  const tripNotesObj = {
    description: tripDraft.summary || '',
    dayLocations,
    locationIds: Array.from(locationIdSet),
    hotels: {}
  };

  const newTripRecord = {
    id: tripId,
    name: finalTripName,
    start_date: cleanStart,
    end_date: cleanEnd,
    length: resolvedLength,
    visited: 0,
    notes: JSON.stringify(tripNotesObj),
    created_at: new Date().toISOString()
  };

  onProgress?.(`Creating trip "${finalTripName}"...`);
  await queueSyncAction('trips', 'insert', newTripRecord);

  // Phase 3: Save checked Places and build ordered itinerary_items
  let createdStopsCount = 0;
  for (let dIdx = 0; dIdx < daysArr.length; dIdx++) {
    const dayObj = daysArr[dIdx];
    const dateKey = cleanStart ? addDaysIso(cleanStart, dIdx) : `Day ${dIdx + 1}`;
    const stops = Array.isArray(dayObj.stops) ? dayObj.stops : [];
    let seq = 1;

    for (let sIdx = 0; sIdx < stops.length; sIdx++) {
      const stopKey = `d${dIdx}_s${sIdx}`;
      if (checkedStopKeys && checkedStopKeys[stopKey] === false) continue;

      const stop = stops[sIdx];
      if (!stop?.name) continue;
      onProgress?.(`Adding Day ${dIdx + 1} stop: ${stop.name}...`);

      const parentLocName = String(stop.location || dayObj.locationName || rawLocs[0]?.name || '').trim();
      let parentLoc = parentLocName ? locMapByLower.get(parentLocName.toLowerCase()) : null;
      if (!parentLoc && parentLocName) {
        parentLoc = await ensureLocationRecord({
          name: parentLocName,
          country: stop.country || '',
          latitude: stop.latitude,
          longitude: stop.longitude,
          token,
          locationsList: allLocations
        });
        if (parentLoc) locMapByLower.set(parentLoc.name.toLowerCase(), parentLoc);
      }

      // Deduplicate place within parent location
      let targetPlace = allPlaces.find(
        (p) =>
          parentLoc &&
          String(p.location_id) === String(parentLoc.id) &&
          Number(p.is_archived) !== 1 &&
          String(p.name || '').trim().toLowerCase() === stop.name.toLowerCase()
      );

      if (!targetPlace && parentLoc) {
        let pLat = stop.latitude != null && Number.isFinite(Number(stop.latitude)) ? Number(stop.latitude) : null;
        let pLon = stop.longitude != null && Number.isFinite(Number(stop.longitude)) ? Number(stop.longitude) : null;
        if (pLat === null || pLon === null) {
          const geo = await bestEffortGeocode(`${stop.name}, ${parentLoc.name}`, token);
          if (geo) {
            pLat = geo.lat;
            pLon = geo.lon;
          }
        }
        const photoInfo = await bestEffortPhotoLookup(`${stop.name} ${parentLoc.name}`, pLat, pLon, token);
        const newPlaceId = generateUUID();
        targetPlace = {
          id: newPlaceId,
          location_id: parentLoc.id,
          name: stop.name,
          category: stop.category || 'Attraction',
          address: [parentLoc.name, stop.country || parentLoc.country].filter(Boolean).join(', '),
          latitude: pLat,
          longitude: pLon,
          visited: 0,
          notes: stop.reason || photoInfo.description || '',
          local_file_data: photoInfo.url || null,
          is_archived: 0,
          photo_sync_status: photoInfo.url ? 'completed' : 'failed',
          created_at: new Date().toISOString()
        };
        await queueSyncAction('places', 'insert', targetPlace);
        if (photoInfo.url) {
          await queueSyncAction('entity_photos', 'insert', {
            id: generateUUID(),
            entity_id: newPlaceId,
            file_path: photoInfo.url,
            is_featured: 1,
            created_at: new Date().toISOString()
          });
        }
        allPlaces.push(targetPlace);
      }

      const itemRec = {
        id: generateUUID(),
        trip_id: tripId,
        date: dateKey,
        place_id: targetPlace ? targetPlace.id : null,
        location_id: parentLoc ? parentLoc.id : null,
        custom_name: targetPlace ? null : stop.name,
        custom_category: targetPlace ? null : (stop.category || 'Attraction'),
        sequence_order: seq++,
        notes: stop.reason || '',
        created_at: new Date().toISOString()
      };
      await queueSyncAction('itinerary_items', 'insert', itemRec);
      createdStopsCount++;
    }
  }

  return {
    tripId,
    tripName: finalTripName,
    createdLocationsCount: locMapByLower.size,
    createdStopsCount
  };
}

/**
 * Saves an AI travel briefing, packing checklist, or destination news summary directly into Trip Notes.
 */
export async function saveAnswerToTripNote({ tripId, title, content, category = 'AI Briefing' }) {
  if (!tripId || !content) throw new Error('Trip and note content are required.');
  const now = new Date().toISOString();
  const noteRecord = {
    id: generateUUID(),
    trip_id: tripId,
    title: String(title || 'TravelBuff AI Note').slice(0, 120),
    content: String(content),
    category,
    created_at: now,
    updated_at: now
  };
  await queueSyncAction('trip_notes', 'insert', noteRecord);
  return noteRecord;
}

/**
 * 1-click "Mark Completed" from Needs Attention Inbox:
 * Sets visited = 1, automatically clears notes.isActive = false, and cascades visited = 1 to trip stops/locations.
 */
export async function markTripCompletedFromInbox(tripId) {
  const trip = await db.trips.get(tripId);
  if (!trip) return false;

  const notesObj = safeParseNotes(trip.notes);
  const nextNotes = notesObj.isActive ? { ...notesObj, isActive: false } : notesObj;
  const updatedTrip = {
    ...trip,
    visited: 1,
    notes: JSON.stringify(nextNotes)
  };
  await queueSyncAction('trips', 'update', updatedTrip);

  try {
    const tripItins = await db.itinerary_items.where('trip_id').equals(tripId).toArray();
    const placeIds = [...new Set(tripItins.map((i) => i.place_id).filter(Boolean))];
    if (placeIds.length > 0) {
      const allPlaces = await db.places.toArray();
      const allLocs = await db.locations.toArray();
      const tripPlaces = allPlaces.filter((p) => placeIds.includes(p.id));
      const locIds = [...new Set(tripPlaces.map((p) => p.location_id).filter(Boolean))];
      for (const pl of tripPlaces) {
        if (pl.visited !== 1) {
          await queueSyncAction('places', 'update', { ...pl, visited: 1 });
        }
      }
      for (const loc of allLocs.filter((l) => locIds.includes(l.id))) {
        if (loc.visited !== 1) {
          await queueSyncAction('locations', 'update', { ...loc, visited: 1 });
        }
      }
    }
  } catch (_) {}

  return true;
}

/**
 * 1-click "Mark Visited" from Needs Attention Inbox / Global Bell (OwnTracks Auto-Check-In):
 * Marks the place visited = 1 and cascades visited = 1 to its parent location so World Atlas updates immediately.
 */
export async function markPlaceVisitedFromInbox(placeId, locationId = null) {
  if (!placeId) return false;
  let place = await db.places.get(placeId);
  if (!place) {
    const allPlaces = await db.places.toArray();
    place = allPlaces.find((p) => String(p.id) === String(placeId));
  }
  if (place && Number(place.visited) !== 1) {
    await queueSyncAction('places', 'update', { ...place, visited: 1 });
  }
  const targetLocId = place?.location_id || locationId;
  if (targetLocId) {
    let parentLoc = await db.locations.get(targetLocId);
    if (!parentLoc) {
      const allLocs = await db.locations.toArray();
      parentLoc = allLocs.find((l) => String(l.id) === String(targetLocId));
    }
    if (parentLoc && Number(parentLoc.visited) !== 1) {
      await queueSyncAction('locations', 'update', { ...parentLoc, visited: 1 });
    }
  }
  return true;
}

/**
 * Deterministic client-side "Needs Attention" task generator from live Dexie tables.
 * Powers both the global Top Navbar Bell Popover and Home Page Needs Attention card reactively.
 */
export function computeClientAttentionItems({
  trips = [],
  itineraries = [],
  reservations = [],
  places = [],
  ownTracksCheckinItems = [],
  pendingAiImportsCount = 0,
  pendingGuidesCount = 0
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const stopsByTrip = new Map();
  const resByTrip = new Map();
  const visitedPlaceIds = new Set();

  for (const p of places || []) {
    if (p && Number(p.visited) === 1 && p.id != null) {
      visitedPlaceIds.add(String(p.id));
    }
  }

  for (const it of itineraries || []) {
    const k = String(it.trip_id || '');
    if (k) stopsByTrip.set(k, (stopsByTrip.get(k) || 0) + 1);
  }
  for (const r of reservations || []) {
    const k = String(r.trip_id || '');
    if (k) resByTrip.set(k, (resByTrip.get(k) || 0) + 1);
  }

  const items = [];

  // OwnTracks Auto-Check-In hints (automatically cleared as soon as the place is marked visited in Dexie)
  for (const otItem of Array.isArray(ownTracksCheckinItems) ? ownTracksCheckinItems : []) {
    if (!otItem || !otItem.id || !otItem.placeId) continue;
    if (visitedPlaceIds.has(String(otItem.placeId))) continue;
    items.push({
      ...otItem,
      priority: 1,
      tone: 'emerald',
      kind: 'owntracks_checkin',
      actionLabel: otItem.actionLabel || 'Mark Visited'
    });
  }
  for (const t of trips || []) {
    if (!t || t.visited === 1) continue;
    const tNotes = safeParseNotes(t.notes);
    const tLen = Math.max(1, Number(t.length) || 1);
    const tStops = stopsByTrip.get(String(t.id)) || 0;
    const tRes = resByTrip.get(String(t.id)) || 0;
    const startIso = t.start_date ? String(t.start_date).slice(0, 10) : null;
    const endIso = t.end_date
      ? String(t.end_date).slice(0, 10)
      : startIso
      ? addDaysIso(startIso, tLen - 1)
      : null;

    if (endIso && endIso < todayIso) {
      const daysOver = Math.abs(diffDaysIso(todayIso, endIso) || 0);
      items.push({
        id: `overdue_${t.id}`,
        priority: 1,
        tone: 'amber',
        kind: 'overdue_trip',
        tripId: t.id,
        title: `${t.name} ended ${daysOver === 1 ? 'yesterday' : `${daysOver} days ago`}`,
        subtitle: 'Mark completed to update your World Atlas & clear active status',
        actionLabel: 'Mark Completed',
        targetTab: 'overview'
      });
      continue;
    }

    const daysToStart = startIso ? diffDaysIso(todayIso, startIso) : null;
    const hasDayLoc =
      Object.values(tNotes.dayLocations || {}).some(Boolean) ||
      (Array.isArray(tNotes.locationIds) && tNotes.locationIds.length > 0);
    const hasHotels = Object.values(tNotes.hotels || {}).some(Boolean);
    const gaps = [];
    if (!startIso) gaps.push('missing dates');
    if (!hasDayLoc) gaps.push('no destination');
    if (tStops === 0) gaps.push('0 stops');
    else if (tLen > 1 && !hasHotels) gaps.push('no stays');
    if (tRes === 0 && daysToStart !== null && daysToStart >= 0 && daysToStart <= 30) gaps.push('0 bookings');

    if (gaps.length > 0) {
      items.push({
        id: `gaps_${t.id}`,
        priority: daysToStart !== null && daysToStart <= 14 ? 2 : 3,
        tone: 'violet',
        kind: 'incomplete_trip',
        tripId: t.id,
        title: `${t.name} · ${gaps.slice(0, 2).join(' & ')}`,
        subtitle: daysToStart !== null && daysToStart >= 0 ? `Starts in ${daysToStart} days` : 'Draft trip plan',
        actionLabel: tStops === 0 || !hasDayLoc ? 'Plan' : 'Open',
        targetTab: !startIso ? 'overview' : tStops === 0 || !hasDayLoc ? 'itinerary' : 'reservations'
      });
    }
  }

  const pendingTotal = (Number(pendingAiImportsCount) || 0) + (Number(pendingGuidesCount) || 0);
  if (pendingTotal > 0) {
    items.push({
      id: 'pending_ai_imports',
      priority: 2,
      tone: 'blue',
      kind: 'ai_review',
      title: `${pendingTotal} imported ${pendingTotal === 1 ? 'item' : 'items'} ready to review`,
      subtitle: 'Approve extracted locations and places into your library',
      actionLabel: 'Review'
    });
  }

  return items.sort((a, b) => a.priority - b.priority).slice(0, 24);
}

export const ATTENTION_PREFS_EVENT = 'tb_attention_prefs_changed';

export const SNOOZE_PRESETS = Object.freeze([
  { id: '1d', label: 'Tomorrow', days: 1 },
  { id: '3d', label: '3 days', days: 3 },
  { id: '7d', label: '1 week', days: 7 }
]);

function resolveAttentionStorageKey(userId = null) {
  let uid = userId;
  if (!uid && typeof window !== 'undefined') {
    try { uid = localStorage.getItem('tb_userId'); } catch (_) {}
  }
  return `tb_attention_prefs_${uid || 'default'}`;
}

export function normalizeAttentionDismissals(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { obj = {}; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(obj)) {
    if (!key || !val || typeof val !== 'object') continue;
    if (val.status !== 'snoozed' && val.status !== 'ignored') continue;
    clean[String(key)] = {
      status: val.status,
      until: val.status === 'snoozed' && val.until ? String(val.until) : null,
      updatedAt: val.updatedAt ? String(val.updatedAt) : new Date().toISOString()
    };
  }
  return clean;
}

export function readAttentionDismissals(userId = null) {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(resolveAttentionStorageKey(userId));
    return normalizeAttentionDismissals(raw);
  } catch {
    return {};
  }
}

export function writeAttentionDismissals(userId, map, { broadcast = true } = {}) {
  const clean = normalizeAttentionDismissals(map);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(resolveAttentionStorageKey(userId), JSON.stringify(clean));
    } catch (_) {}
    if (broadcast) {
      try {
        window.dispatchEvent(new CustomEvent(ATTENTION_PREFS_EVENT, { detail: { userId, map: clean } }));
      } catch (_) {}
    }
  }
  return clean;
}

export function syncAttentionDismissalsFromServer(userId, rawServerValue) {
  if (rawServerValue === undefined || rawServerValue === null) {
    return readAttentionDismissals(userId);
  }
  const normalized = normalizeAttentionDismissals(rawServerValue);
  const current = readAttentionDismissals(userId);
  const changed = JSON.stringify(current) !== JSON.stringify(normalized);
  if (changed) {
    return writeAttentionDismissals(userId, normalized, { broadcast: true });
  }
  return current;
}

async function persistAttentionDismissalsToServer(map, token) {
  if (!token || typeof fetch === 'undefined') return;
  try {
    await fetch('/api/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ dismissed_notifications: JSON.stringify(map) })
    });
  } catch (_) {}
}

/**
 * Splits computed Needs Attention items into active visible items vs. currently snoozed/ignored items.
 * - Expired snoozes (`until <= nowMs`) automatically reappear in `activeItems`.
 * - Resolved tasks (no longer in `rawItems`) naturally disappear from both lists.
 */
export function partitionAttentionItems(
  rawItems = [],
  dismissalMap = {},
  nowMs = Date.now(),
  { limit = 8 } = {}
) {
  const map = normalizeAttentionDismissals(dismissalMap);
  const activeItems = [];
  const hiddenItems = [];

  for (const item of Array.isArray(rawItems) ? rawItems : []) {
    if (!item || !item.id) continue;
    const entry = map[item.id];
    if (entry && entry.status === 'ignored') {
      hiddenItems.push({ ...item, dismissalStatus: 'ignored', snoozedUntil: null });
      continue;
    }
    if (entry && entry.status === 'snoozed' && entry.until) {
      const untilMs = new Date(entry.until).getTime();
      if (Number.isFinite(untilMs) && untilMs > nowMs) {
        hiddenItems.push({ ...item, dismissalStatus: 'snoozed', snoozedUntil: entry.until });
        continue;
      }
    }
    activeItems.push(item);
  }

  const sliced = Number.isFinite(limit) ? activeItems.slice(0, Math.max(0, limit)) : activeItems;

  return {
    activeItems: sliced,
    allActiveItems: activeItems,
    totalActiveCount: activeItems.length,
    hiddenItems
  };
}

export function snoozeAttentionItem(itemId, days = 1, { userId = null, token = null } = {}) {
  if (!itemId) return readAttentionDismissals(userId);
  const safeDays = Math.max(1, Number(days) || 1);
  const untilIso = new Date(Date.now() + safeDays * 86400000).toISOString();
  const next = {
    ...readAttentionDismissals(userId),
    [String(itemId)]: {
      status: 'snoozed',
      until: untilIso,
      updatedAt: new Date().toISOString()
    }
  };
  const saved = writeAttentionDismissals(userId, next, { broadcast: true });
  persistAttentionDismissalsToServer(saved, token);
  return saved;
}

export function ignoreAttentionItem(itemId, { userId = null, token = null } = {}) {
  if (!itemId) return readAttentionDismissals(userId);
  const next = {
    ...readAttentionDismissals(userId),
    [String(itemId)]: {
      status: 'ignored',
      until: null,
      updatedAt: new Date().toISOString()
    }
  };
  const saved = writeAttentionDismissals(userId, next, { broadcast: true });
  persistAttentionDismissalsToServer(saved, token);
  return saved;
}

export function restoreAttentionItem(itemId, { userId = null, token = null } = {}) {
  if (!itemId) return readAttentionDismissals(userId);
  const next = { ...readAttentionDismissals(userId) };
  delete next[String(itemId)];
  const saved = writeAttentionDismissals(userId, next, { broadcast: true });
  persistAttentionDismissalsToServer(saved, token);
  return saved;
}

export function restoreAllAttentionItems({ userId = null, token = null } = {}) {
  const saved = writeAttentionDismissals(userId, {}, { broadcast: true });
  persistAttentionDismissalsToServer(saved, token);
  return saved;
}
