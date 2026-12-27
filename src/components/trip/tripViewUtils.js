/**
 * Shared pure utilities for the Specific Trip Plan workspace & Trips Dashboard
 * (Cover photo resolution, Overview Bento Dashboard, Split-Screen Itinerary, Reservations, Budget, Map, Media & Notes).
 */

import { formatPhotoUrl, getFeaturedPhotoUrl } from '../../utils/photoResolver.js';
import { evaluateAutoGroupRules, getDescendantLocationIds } from '../../utils/collectionRules.js';

export const safeParseNotes = (val) => {
  if (!val) return {};
  if (typeof val === 'object' && !Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return {};
};

export const safeParseDetails = (details) => {
  if (!details) return {};
  if (typeof details === 'object' && !Array.isArray(details)) return details;
  if (typeof details === 'string') {
    const trimmed = details.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
      return { notes: String(parsed) };
    } catch (_) {
      // Plain text fallback for legacy/non-JSON reservation details
      return { notes: trimmed };
    }
  }
  return {};
};

export const getScalarDayLocationId = (dayLocationsObj, dateKey) => {
  if (!dayLocationsObj || typeof dayLocationsObj !== 'object') return '';
  const raw = dayLocationsObj[dateKey];
  if (Array.isArray(raw)) {
    return raw.length > 0 && raw[0] != null ? String(raw[0]) : '';
  }
  return raw != null ? String(raw) : '';
};

export const formatDuration = (mins) => {
  if (!mins || mins <= 0) return '';
  const rounded = Math.round(mins);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

export const matchItineraryItemToDay = (item, day) => {
  if (!item || !day) return false;
  if (item.date === day.date || item.date === day.label) return true;
  if (typeof item.date === 'string' && item.date.startsWith('Day ') && day.dayNumber != null) {
    const parsedDay = parseInt(item.date.replace('Day ', ''), 10);
    if (!Number.isNaN(parsedDay) && parsedDay === day.dayNumber) return true;
  }
  return false;
};

/**
 * Resolves a scheduled itinerary item to a Place object (from library or home addresses),
 * or synthesizes a place object for custom stops (custom_name / custom_lat / custom_lng)
 * so custom stops are never dropped.
 */
export const resolveItineraryItemPlace = (item, combinedPlaces = []) => {
  if (!item) return null;
  if (item.place_id != null && String(item.place_id).trim() !== '') {
    const found = combinedPlaces.find(p => String(p.id) === String(item.place_id));
    if (found) return found;
  }
  if (item.custom_name) {
    const lat = item.custom_lat != null && item.custom_lat !== '' && !Number.isNaN(Number(item.custom_lat))
      ? parseFloat(item.custom_lat)
      : null;
    const lng = item.custom_lng != null && item.custom_lng !== '' && !Number.isNaN(Number(item.custom_lng))
      ? parseFloat(item.custom_lng)
      : null;
    return {
      id: item.place_id || `custom_${item.id}`,
      name: item.custom_name,
      category: item.custom_category || 'Custom Stop',
      latitude: lat,
      longitude: lng,
      notes: '',
      is_custom: true
    };
  }
  return null;
};

/**
 * Builds the ordered chronological elements for a single day, including hotel/stay endpoints
 * and sightseeing stops with sequential 1-based chronological numbering.
 */
export const buildDayElements = ({
  date,
  items = [],
  combinedPlaces = [],
  selectedTrip,
  locations = [],
  isFirstDay = false,
  isLastDay = false,
  prevDay = null,
  nextDay = null
}) => {
  const notesObj = safeParseNotes(selectedTrip?.notes);
  const hotelsObj = notesObj.hotels || {};
  const dayEndpoints = notesObj.dayEndpoints || {};
  const dayStayBehaviors = notesObj.dayStayBehaviors || {};

  const driveToStayFirst = dayEndpoints[date]?.driveToStayFirst ?? false;
  const stayBehavior = dayStayBehaviors[date] || 'stay_night';

  const hotelPlaceId = hotelsObj[date];
  const hotelPlace = hotelPlaceId
    ? combinedPlaces.find(p => String(p.id) === String(hotelPlaceId))
    : null;

  const prevHotelId = prevDay ? (hotelsObj[prevDay.date] || null) : null;
  const prevHotelPlace = prevHotelId
    ? combinedPlaces.find(p => String(p.id) === String(prevHotelId))
    : null;
  const prevLocId = prevDay ? (getScalarDayLocationId(notesObj.dayLocations, prevDay.date) || null) : null;
  const curLocId = getScalarDayLocationId(notesObj.dayLocations, date) || null;

  const isLocationOrStayChanged = Boolean(prevDay) && (
    (curLocId && prevLocId && String(curLocId) !== String(prevLocId)) ||
    (hotelPlaceId && prevHotelId && String(hotelPlaceId) !== String(prevHotelId)) ||
    (!prevHotelId && Boolean(hotelPlaceId) && Boolean(prevLocId || curLocId))
  );

  const elems = [];

  // 1. Depart Stay / Check-in
  if (isFirstDay) {
    if (hotelPlace && Boolean(driveToStayFirst)) {
      elems.push({
        place: hotelPlace,
        isFixedEndpoint: true,
        endpointType: 'stay_origin',
        mapPointId: `stay_origin_${hotelPlace.id}_${date}`,
        label: `Check-in / Bag Drop: ${hotelPlace.name}`
      });
    }
  } else if (isLocationOrStayChanged) {
    if (prevHotelPlace) {
      elems.push({
        place: prevHotelPlace,
        isFixedEndpoint: true,
        endpointType: 'stay_origin',
        mapPointId: `stay_origin_${prevHotelPlace.id}_${date}`,
        label: `Depart: ${prevHotelPlace.name}`
      });
    }
    if (hotelPlace && Boolean(driveToStayFirst)) {
      elems.push({
        place: hotelPlace,
        isFixedEndpoint: true,
        endpointType: 'stay_checkin',
        mapPointId: `stay_origin_${hotelPlace.id}_${date}`,
        label: `Check-in / Bag Drop: ${hotelPlace.name}`
      });
    }
  } else if (hotelPlace && (stayBehavior === 'stay_night' || stayBehavior === 'checkout')) {
    const firstItemIsHotel = items.length > 0 && String(items[0].place_id) === String(hotelPlace.id);
    if (!firstItemIsHotel) {
      elems.push({
        place: hotelPlace,
        isFixedEndpoint: true,
        endpointType: 'stay_origin',
        mapPointId: `stay_origin_${hotelPlace.id}_${date}`,
        label: stayBehavior === 'checkout' ? `Checkout: ${hotelPlace.name}` : `Depart Stay: ${hotelPlace.name}`
      });
    }
  }

  // 2. Sightseeing Stops (chronological 1-based sequence)
  let seqNum = 1;
  items.forEach((item, rawItemIndex) => {
    const stopPlace = resolveItineraryItemPlace(item, combinedPlaces);
    if (stopPlace) {
      elems.push({
        place: stopPlace,
        itemObj: item,
        rawItemIndex,
        stopSequenceNumber: seqNum,
        mapPointId: `${stopPlace.id}_${item.id}_${date}`,
        isHotel: false
      });
      seqNum += 1;
    }
  });

  // 3. Closing Endpoints (Stay overnight / Next stay for intermediate days)
  if (!isLastDay && hotelPlace && (stayBehavior === 'stay_night' || stayBehavior === 'late_checkin')) {
    const lastItem = items[items.length - 1];
    const lastItemIsHotel = lastItem && String(lastItem.place_id) === String(hotelPlace.id);
    if (!lastItemIsHotel) {
      elems.push({
        place: hotelPlace,
        isFixedEndpoint: true,
        endpointType: 'stay_return',
        mapPointId: `stay_return_${hotelPlace.id}_${date}`,
        label: stayBehavior === 'late_checkin' ? `Late Check-in: ${hotelPlace.name}` : `Return to Stay: ${hotelPlace.name}`
      });
    }
  } else if (stayBehavior === 'checkout' && !isLastDay && nextDay) {
    const nextHotelId = hotelsObj[nextDay.date];
    const nextHotelPlace = nextHotelId
      ? combinedPlaces.find(p => String(p.id) === String(nextHotelId))
      : null;
    const nextLocId = getScalarDayLocationId(notesObj.dayLocations, nextDay.date) || null;
    const nextLocObj = nextLocId
      ? (locations || []).find(l => String(l.id) === String(nextLocId))
      : null;

    if (nextHotelPlace) {
      elems.push({
        place: nextHotelPlace,
        isFixedEndpoint: true,
        endpointType: 'next_stay',
        mapPointId: `next_stay_${nextHotelPlace.id}_${date}`,
        label: `Next Stay: ${nextHotelPlace.name}`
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
        mapPointId: `next_loc_${nextLocObj.id}_${date}`,
        label: `Next Location: ${nextLocObj.name}`
      });
    }
  }

  return elems;
};

/**
 * Computes per-leg distances/durations and daily totals from dayElements.
 */
export const computeDayRouteStats = ({
  dayElements = [],
  date,
  distances = {},
  segmentTransport = {},
  getHaversine
}) => {
  const dayDistancesList = [];
  for (let i = 1; i < dayElements.length; i++) {
    const p1 = dayElements[i - 1].place;
    const p2 = dayElements[i].place;
    if (p1 && p2) {
      const segKey = `${date}_${p1.id}_${p2.id}`;
      const segConfig = segmentTransport[segKey] || {};
      const mode = segConfig.mode || 'drive';

      if (p1.latitude === p2.latitude && p1.longitude === p2.longitude) {
        dayDistancesList.push({ distance: 0, duration: 0, mode });
        continue;
      }

      if (mode === 'flight') {
        const hav = Math.round(getHaversine(p1, p2) * 10) / 10;
        const customDur = segConfig.durationMinutes
          ? parseInt(segConfig.durationMinutes, 10)
          : Math.round((hav / 800) * 60) + 60;
        dayDistancesList.push({ distance: hav, duration: customDur, mode: 'flight', notes: segConfig.notes });
      } else if (mode === 'train' || mode === 'ferry') {
        const hav = Math.round(getHaversine(p1, p2) * 10) / 10;
        const customDur = segConfig.durationMinutes
          ? parseInt(segConfig.durationMinutes, 10)
          : Math.round((hav / (mode === 'train' ? 100 : 30)) * 60);
        dayDistancesList.push({ distance: hav, duration: customDur, mode, notes: segConfig.notes });
      } else {
        const key = `${p1.id}-${p2.id}`;
        let distObj = distances[key];
        if (distObj === undefined) {
          const hav = getHaversine(p1, p2);
          distObj = { distance: hav, duration: Math.round((hav / 40) * 60), mode };
        } else if (typeof distObj === 'object') {
          distObj = { ...distObj, mode };
        } else {
          distObj = { distance: distObj, duration: 0, mode };
        }
        if (segConfig.durationMinutes) {
          distObj = { ...distObj, duration: parseInt(segConfig.durationMinutes, 10), notes: segConfig.notes };
        }
        dayDistancesList.push(distObj);
      }
    } else {
      dayDistancesList.push({ distance: 0, duration: 0, mode: 'drive' });
    }
  }

  let dist = 0;
  let dur = 0;
  dayDistancesList.forEach(item => {
    if (typeof item === 'object' && item !== null) {
      dist += item.distance || 0;
      dur += item.duration || 0;
    } else if (typeof item === 'number') {
      dist += item;
    }
  });

  return {
    dayDistancesList,
    dayTotalDistance: Math.round(dist * 10) / 10,
    dayTotalDuration: dur
  };
};

/**
 * Computes total planned route distance (in km) across all trip days or a single selected day,
 * matching ItineraryDay leg calculations (including stay origin & return legs).
 */
export const computeTripPlannedDistanceKm = ({
  trip,
  itineraryDays = [],
  itineraries = [],
  combinedPlaces = [],
  locations = [],
  distances = {},
  getHaversine,
  selectedDayDate = null
}) => {
  if (!trip || !Array.isArray(itineraryDays) || itineraryDays.length === 0) return 0;
  const notesObj = safeParseNotes(trip.notes);
  const segmentTransport = notesObj.segmentTransport || {};
  const tripItins = (itineraries || []).filter(i => String(i.trip_id) === String(trip.id));

  let totalKm = 0;
  itineraryDays.forEach((day, dIdx) => {
    if (selectedDayDate && day.date !== selectedDayDate) return;
    const dayItems = tripItins
      .filter(i => matchItineraryItemToDay(i, day))
      .sort((a, b) => (a.sequence_order || 0) - (b.sequence_order || 0));

    const elems = buildDayElements({
      date: day.date,
      items: dayItems,
      combinedPlaces,
      selectedTrip: trip,
      locations,
      isFirstDay: dIdx === 0,
      isLastDay: dIdx === itineraryDays.length - 1,
      prevDay: itineraryDays[dIdx - 1] || null,
      nextDay: itineraryDays[dIdx + 1] || null
    });

    const { dayTotalDistance } = computeDayRouteStats({
      dayElements: elems,
      date: day.date,
      distances,
      segmentTransport,
      getHaversine
    });
    totalKm += dayTotalDistance;
  });

  return Math.round(totalKm * 10) / 10;
};

export const getReservationTypeMeta = (type) => {
  const t = String(type || '').toLowerCase();
  if (t === 'air' || t === 'flight') {
    return { icon: '✈️', group: 'transport', label: 'Flight', accent: '#3b82f6' };
  }
  if (t === 'train') {
    return { icon: '🚆', group: 'transport', label: 'Train', accent: '#06b6d4' };
  }
  if (t === 'bus') {
    return { icon: '🚌', group: 'transport', label: 'Bus', accent: '#14b8a6' };
  }
  if (t === 'ferry') {
    return { icon: '⛴️', group: 'transport', label: 'Ferry', accent: '#0ea5e9' };
  }
  if (t === 'car' || t === 'taxi' || t === 'rental') {
    return { icon: '🚗', group: 'transport', label: 'Car / Taxi', accent: '#6366f1' };
  }
  if (t === 'stay' || t === 'hotel' || t === 'lodging' || t === 'airbnb') {
    return { icon: '🏨', group: 'stay', label: 'Stay', accent: '#8b5cf6' };
  }
  return { icon: '🎟️', group: 'activity', label: type ? (type.charAt(0).toUpperCase() + type.slice(1)) : 'Activity', accent: '#10b981' };
};

export const getNextReservation = (tripReservations = []) => {
  if (!Array.isArray(tripReservations) || tripReservations.length === 0) return null;
  const todayIso = new Date().toISOString().split('T')[0];
  const enriched = tripReservations.map(r => {
    const details = safeParseDetails(r.details);
    return {
      ...r,
      parsedDetails: details,
      parsedDate: details.date || ''
    };
  });

  const pending = enriched.filter(r => r.completed !== 1);
  const pool = pending.length > 0 ? pending : enriched;

  const upcomingWithDate = pool
    .filter(r => r.parsedDate && r.parsedDate >= todayIso)
    .sort((a, b) => a.parsedDate.localeCompare(b.parsedDate));
  if (upcomingWithDate.length > 0) return upcomingWithDate[0];

  const anyWithDate = pool
    .filter(r => r.parsedDate)
    .sort((a, b) => a.parsedDate.localeCompare(b.parsedDate));
  if (anyWithDate.length > 0) return anyWithDate[0];

  return pool[0];
};

// Curated atmospheric travel cover gradients (all dark-anchored for >= 4.5:1 white text legibility)
const TRIP_COVER_GRADIENTS = [
  'linear-gradient(135deg var(--in-oklab), #1e1b4b 0%, #312e81 45%, #0f766e 100%)',
  'linear-gradient(135deg var(--in-oklab), #0c4a6e 0%, #155e75 50%, #1e3a8a 100%)',
  'linear-gradient(135deg var(--in-oklab), #3b0764 0%, #6d28d9 52%, #0e7490 100%)',
  'linear-gradient(135deg var(--in-oklab), #064e3b 0%, #0f766e 50%, #1d4ed8 100%)',
  'linear-gradient(135deg var(--in-oklab), #431407 0%, #9a3412 48%, #312e81 100%)',
  'linear-gradient(135deg var(--in-oklab), #1f2937 0%, #4c1d95 52%, #0f766e 100%)'
];

export const getTripCoverFallbackGradient = (trip) => {
  const seed = String(trip?.id || trip?.name || 'travelbuff');
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash) + seed.charCodeAt(i);
    hash |= 0;
  }
  return TRIP_COVER_GRADIENTS[Math.abs(hash) % TRIP_COVER_GRADIENTS.length];
};

/**
 * Collects deduplicated candidate cover photos from the trip's destinations,
 * daily assigned locations, and scheduled itinerary stops.
 */
export const collectTripCandidatePhotos = ({
  trip,
  itineraries = [],
  locations = [],
  places = [],
  photos = []
}) => {
  if (!trip) return [];
  const notesObj = safeParseNotes(trip.notes);
  const candidates = [];
  const seenUrls = new Set();

  const pushCandidate = (rawUrl, label, source) => {
    const url = formatPhotoUrl(rawUrl);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    candidates.push({ url, label: label || 'Trip Photo', source });
  };

  // Collect all referenced location IDs (locationIds + dayLocations)
  const locIds = [];
  if (Array.isArray(notesObj.locationIds)) {
    notesObj.locationIds.forEach(id => {
      if (id != null && !locIds.includes(String(id))) locIds.push(String(id));
    });
  }
  if (notesObj.dayLocations && typeof notesObj.dayLocations === 'object') {
    Object.keys(notesObj.dayLocations).forEach(dateKey => {
      const scalarId = getScalarDayLocationId(notesObj.dayLocations, dateKey);
      if (scalarId && !locIds.includes(scalarId)) locIds.push(scalarId);
    });
  }

  // 1. Photos from assigned trip destinations
  locIds.forEach(locId => {
    const locObj = (locations || []).find(l => String(l.id) === locId);
    const featured = getFeaturedPhotoUrl(locId, photos, locations, places);
    if (featured) {
      pushCandidate(featured, locObj?.name || 'Destination', 'destination');
    }
    (photos || [])
      .filter(p => String(p.entity_id) === locId && p.file_path)
      .forEach(p => pushCandidate(p.file_path, locObj?.name || 'Destination', 'destination'));
  });

  // 2. Photos from scheduled itinerary stops (and their parent locations)
  const tripItins = (itineraries || [])
    .filter(i => String(i.trip_id) === String(trip.id))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.sequence_order || 0) - (b.sequence_order || 0));

  tripItins.forEach(item => {
    if (!item.place_id) return;
    const placeId = String(item.place_id);
    const placeObj = (places || []).find(p => String(p.id) === placeId);
    const featured = getFeaturedPhotoUrl(placeId, photos, locations, places);
    if (featured) {
      pushCandidate(featured, placeObj?.name || 'Scheduled Stop', 'place');
    }
    if (placeObj?.location_id) {
      const parentLoc = (locations || []).find(l => String(l.id) === String(placeObj.location_id));
      const parentPhoto = getFeaturedPhotoUrl(placeObj.location_id, photos, locations, places);
      if (parentPhoto) {
        pushCandidate(parentPhoto, parentLoc?.name || 'Destination', 'destination');
      }
    }
  });

  // 3. Photos from assigned hotels
  if (notesObj.hotels && typeof notesObj.hotels === 'object') {
    Object.values(notesObj.hotels).forEach(hotelId => {
      if (!hotelId) return;
      const hotelObj = (places || []).find(p => String(p.id) === String(hotelId));
      const hotelPhoto = getFeaturedPhotoUrl(hotelId, photos, locations, places);
      if (hotelPhoto) {
        pushCandidate(hotelPhoto, hotelObj?.name || 'Stay', 'place');
      }
    });
  }

  return candidates.slice(0, 12);
};

/**
 * Resolves the primary cover image for a trip with a 3-tier zero-migration cascade:
 * 1. Explicit custom cover stored in trips.notes.coverImage
 * 2. Auto-resolved featured photo from the trip's destinations or scheduled stops
 * 3. Deterministic curated travel gradient fallback
 */
export const resolveTripCoverPhoto = ({
  trip,
  itineraries = [],
  locations = [],
  places = [],
  photos = []
}) => {
  const fallbackGradient = getTripCoverFallbackGradient(trip);
  if (!trip) {
    return { url: null, images: [], position: 'center', source: 'gradient', fallbackGradient };
  }
  const notesObj = safeParseNotes(trip.notes);
  const position = ['top', 'center', 'bottom'].includes(notesObj.coverPosition)
    ? notesObj.coverPosition
    : 'center';

  const customUrl = formatPhotoUrl(notesObj.coverImage);
  if (customUrl) {
    return { url: customUrl, images: [customUrl], position, source: 'custom', fallbackGradient };
  }

  const candidates = collectTripCandidatePhotos({ trip, itineraries, locations, places, photos });
  if (candidates.length > 0) {
    const images = candidates.map((c) => c.url).filter(Boolean).slice(0, 8);
    return { url: images[0] || null, images, position, source: 'auto', fallbackGradient };
  }

  return { url: null, images: [], position, source: 'gradient', fallbackGradient };
};

/**
 * Extracts up to 3 distinct human-readable destination names for a trip.
 */
export const getTripDestinationNames = ({
  trip,
  itineraries = [],
  locations = [],
  places = []
}) => {
  if (!trip) return [];
  const notesObj = safeParseNotes(trip.notes);
  const names = [];
  const pushName = (n) => {
    const clean = typeof n === 'string' ? n.trim() : '';
    if (clean && !names.some(existing => existing.toLowerCase() === clean.toLowerCase())) {
      names.push(clean);
    }
  };

  if (notesObj.dayLocations && typeof notesObj.dayLocations === 'object') {
    Object.keys(notesObj.dayLocations).sort().forEach(dateKey => {
      const locId = getScalarDayLocationId(notesObj.dayLocations, dateKey);
      const loc = (locations || []).find(l => String(l.id) === String(locId));
      if (loc?.name) pushName(loc.name);
    });
  }

  if (Array.isArray(notesObj.locationIds)) {
    notesObj.locationIds.forEach(locId => {
      const loc = (locations || []).find(l => String(l.id) === String(locId));
      if (loc?.name) pushName(loc.name);
    });
  }

  if (names.length === 0) {
    const tripItins = (itineraries || []).filter(i => String(i.trip_id) === String(trip.id));
    tripItins.forEach(item => {
      if (item.location_id) {
        const loc = (locations || []).find(l => String(l.id) === String(item.location_id));
        if (loc?.name) pushName(loc.name);
      } else if (item.place_id) {
        const pl = (places || []).find(p => String(p.id) === String(item.place_id));
        if (pl?.location_id) {
          const loc = (locations || []).find(l => String(l.id) === String(pl.location_id));
          if (loc?.name) pushName(loc.name);
        }
      }
    });
  }

  return names.slice(0, 3);
};

/**
 * Computes a concise countdown / status pill label for a trip.
 */
export const getTripCountdownBadge = (trip, nowDate = new Date()) => {
  if (!trip) return null;
  if (trip.visited === 1) {
    return { label: 'Completed', tone: 'emerald' };
  }
  if (!trip.start_date || trip.start_date === 'null') return null;

  const startParts = String(trip.start_date).split('-').map(Number);
  if (startParts.length !== 3 || startParts.some(Number.isNaN)) return null;

  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const start = new Date(startParts[0], startParts[1] - 1, startParts[2]);
  const lengthDays = Math.max(1, parseInt(trip.length, 10) || 1);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + lengthDays - 1);

  const msPerDay = 24 * 60 * 60 * 1000;
  const diffDays = Math.round((start.getTime() - today.getTime()) / msPerDay);

  if (diffDays === 0) {
    return { label: 'Starts today', tone: 'emerald' };
  }
  if (diffDays === 1) {
    return { label: 'Starts tomorrow', tone: 'emerald' };
  }
  if (diffDays > 1 && diffDays <= 365) {
    return { label: `In ${diffDays} days`, tone: 'emerald' };
  }
  if (today >= start && today <= end) {
    const currentDay = Math.round((today.getTime() - start.getTime()) / msPerDay) + 1;
    return { label: `Ongoing · Day ${currentDay}`, tone: 'cyan' };
  }
  return null;
};

const safeParseJsonArray = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return [];
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  return [];
};

/**
 * Expands a list of location/folder IDs to include all descendant locations of any
 * selected folders, returning canonical IDs that currently exist in `locations`.
 */
export const expandLocationIdsWithChildren = (rawIds = [], locations = []) => {
  const byStrId = new Map();
  (locations || []).forEach(l => {
    if (l && l.id != null) byStrId.set(String(l.id), l);
  });

  const result = [];
  const seen = new Set();
  const pushValid = (id) => {
    if (id == null || id === '' || id === 'null' || id === 'undefined') return;
    const matched = byStrId.get(String(id));
    if (matched && !seen.has(String(matched.id))) {
      seen.add(String(matched.id));
      result.push(matched.id);
    }
  };

  (rawIds || []).forEach(id => {
    if (id == null || id === '' || id === 'null' || id === 'undefined') return;
    const matched = byStrId.get(String(id));
    if (!matched) return;
    pushValid(matched.id);
    if (matched.is_folder === 1 || matched.is_folder === true || matched.is_folder === '1') {
      const descendants = getDescendantLocationIds(matched.id, locations);
      descendants.forEach(dId => pushValid(dId));
    }
  });

  return result;
};

/**
 * Resolves all matched location IDs and place IDs belonging to a Collection
 * (supports Auto-Group rules, Manual `loc:`/`place:` entries, System collections,
 * and legacy `place_ids` arrays).
 */
export const resolveCollectionMembersForTrip = (
  collection,
  { locations = [], places = [], tags = [], entityTags = [] } = {}
) => {
  if (!collection) return { locationIds: [], placeIds: [] };

  let matchedLocs = [];
  let matchedPlaces = [];

  if (collection.id === 'system-visited') {
    matchedPlaces = (places || []).filter(p => p.visited === 1);
    const visitedPlaceLocIds = new Set(matchedPlaces.map(p => String(p.location_id)));
    matchedLocs = (locations || []).filter(l => l.visited === 1 || visitedPlaceLocIds.has(String(l.id)));
  } else if (collection.id === 'system-not-visited') {
    matchedPlaces = (places || []).filter(p => p.visited !== 1);
    const unvisitedPlaceLocIds = new Set(matchedPlaces.map(p => String(p.location_id)));
    matchedLocs = (locations || []).filter(l => l.visited !== 1 || unvisitedPlaceLocIds.has(String(l.id)));
  } else {
    const rules = safeParseJsonArray(collection.rules);
    const manualIds = safeParseJsonArray(collection.manual_location_ids);
    const legacyPlaceIds = safeParseJsonArray(collection.place_ids);

    if (rules.length > 0 && rules[0]?.type !== 'manual') {
      const res = evaluateAutoGroupRules(rules, locations, places, tags, entityTags);
      matchedLocs = res.locations || [];
      matchedPlaces = res.places || [];
    } else {
      const locIdsRaw = manualIds
        .map(String)
        .filter(id => id.startsWith('loc:') || (!id.startsWith('loc:') && !id.startsWith('place:')))
        .map(id => id.replace(/^loc:/, ''));
      const placeIdsRaw = [
        ...manualIds.map(String).filter(id => id.startsWith('place:')).map(id => id.replace(/^place:/, '')),
        ...legacyPlaceIds.map(String)
      ];

      const expandedLocIds = new Set();
      locIdsRaw.forEach(id => {
        getDescendantLocationIds(id, locations).forEach(dId => expandedLocIds.add(String(dId)));
      });
      const placeIdSet = new Set(placeIdsRaw);

      matchedLocs = (locations || []).filter(l => expandedLocIds.has(String(l.id)));
      matchedPlaces = (places || []).filter(
        p => placeIdSet.has(String(p.id)) || (p.location_id != null && expandedLocIds.has(String(p.location_id)))
      );
    }
  }

  const rawLocIds = [
    ...matchedLocs.map(l => l.id),
    ...matchedPlaces.map(p => p.location_id).filter(Boolean)
  ];
  const locationIds = expandLocationIdsWithChildren(rawLocIds, locations);
  const placeIds = Array.from(new Set(matchedPlaces.map(p => p.id)));

  return { locationIds, placeIds };
};

/**
 * Resolves the complete set of valid location IDs that should populate a trip's
 * Places Bank by combining saved locationIds, collectionIds, dayLocations,
 * scheduled itinerary_items, assigned hotels, and recursive folder children.
 */
export const resolveTripBankLocationIds = ({
  trip,
  locations = [],
  places = [],
  collections = [],
  tags = [],
  entityTags = [],
  itineraries = []
} = {}) => {
  if (!trip) return [];
  const notesObj = safeParseNotes(trip.notes);
  const rawLocIds = [];

  // 1. Saved locationIds from trip notes
  safeParseJsonArray(notesObj.locationIds).forEach(id => rawLocIds.push(id));

  // 2. Saved collectionIds resolved through real collection rules / manual_location_ids
  const savedColIds = safeParseJsonArray(notesObj.collectionIds).map(String);
  if (savedColIds.length > 0) {
    (collections || [])
      .filter(col => savedColIds.includes(String(col.id)))
      .forEach(col => {
        const { locationIds } = resolveCollectionMembersForTrip(col, { locations, places, tags, entityTags });
        locationIds.forEach(id => rawLocIds.push(id));
      });
  }

  // 3. Assigned dayLocations
  if (notesObj.dayLocations && typeof notesObj.dayLocations === 'object') {
    Object.values(notesObj.dayLocations).forEach(val => {
      if (Array.isArray(val)) val.forEach(v => rawLocIds.push(v));
      else if (val != null) rawLocIds.push(val);
    });
  }

  // 4. Locations derived from scheduled itinerary_items (recovers trips with legacy/deleted locationIds)
  (itineraries || [])
    .filter(i => String(i.trip_id) === String(trip.id))
    .forEach(item => {
      if (item.location_id && item.location_id !== 'null' && item.location_id !== 'undefined') {
        rawLocIds.push(item.location_id);
      }
      if (item.place_id != null && String(item.place_id).trim() !== '') {
        const placeObj = (places || []).find(p => String(p.id) === String(item.place_id));
        if (placeObj?.location_id) {
          rawLocIds.push(placeObj.location_id);
        }
      }
    });

  // 5. Locations derived from assigned hotels
  if (notesObj.hotels && typeof notesObj.hotels === 'object') {
    Object.values(notesObj.hotels).forEach(hotelId => {
      const hId = Array.isArray(hotelId) ? hotelId[0] : hotelId;
      if (!hId) return;
      const hotelPlace = (places || []).find(p => String(p.id) === String(hId));
      if (hotelPlace?.location_id) {
        rawLocIds.push(hotelPlace.location_id);
      }
    });
  }

  return expandLocationIdsWithChildren(rawLocIds, locations);
};

const CURRENCY_SYMBOLS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  JPY: '¥',
  CNY: '¥',
  KRW: '₩',
  AUD: 'A$',
  CAD: 'C$',
  SGD: 'S$',
  AED: 'AED ',
  CHF: 'CHF '
};

/**
 * Formats currency values compactly for dashboard strips and readiness rows
 * (e.g. ₹86.9k, $1.2k, €850).
 */
export const formatCompactAmount = (amount, currency = 'USD') => {
  const num = Number(amount) || 0;
  const code = String(currency || 'USD').toUpperCase();
  const symbol = CURRENCY_SYMBOLS[code];
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';

  let formatted = '';
  if (abs >= 1000000) {
    formatted = `${(abs / 1000000).toFixed(abs >= 10000000 ? 0 : 1).replace(/\.0$/, '')}M`;
  } else if (abs >= 10000) {
    formatted = `${(abs / 1000).toFixed(abs >= 100000 ? 0 : 1).replace(/\.0$/, '')}k`;
  } else if (abs >= 1000) {
    formatted = `${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  } else {
    formatted = Math.round(abs).toLocaleString();
  }

  if (symbol) {
    return `${sign}${symbol}${formatted}`;
  }
  return `${sign}${formatted} ${code}`;
};

export const toLocalIsoDate = (dateObj) => {
  const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const parseIsoDateParts = (raw) => {
  if (!raw || raw === 'null' || raw === 'undefined') return null;
  const match = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
};

export const addDaysToIso = (isoStr, offsetDays) => {
  const parts = parseIsoDateParts(isoStr);
  if (!parts) return '';
  const dt = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + offsetDays));
  return dt.toISOString().slice(0, 10);
};

export const diffIsoDays = (fromIso, toIso) => {
  const a = parseIsoDateParts(fromIso);
  const b = parseIsoDateParts(toIso);
  if (!a || !b) return null;
  const msA = Date.UTC(a.y, a.m - 1, a.d);
  const msB = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((msB - msA) / 86400000);
};

const formatShortMonthDay = (isoStr) => {
  const parts = parseIsoDateParts(isoStr);
  if (!parts) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parts.m - 1]} ${parts.d}`;
};

/**
 * Generates ordered itinerary day descriptors for both dated and undated trips,
 * matching TripPlanning.jsx's date/label format without local-timezone drift.
 */
export const buildTripItineraryDays = (trip, formatDateFn = null) => {
  if (!trip) return [];
  const len = Math.max(1, parseInt(trip.length, 10) || 1);
  const startParts = parseIsoDateParts(trip.start_date);
  const days = [];

  for (let i = 1; i <= len; i++) {
    let actualDate = '';
    let formattedDate = '';
    let label = `Day ${i}`;
    if (startParts) {
      actualDate = addDaysToIso(trip.start_date, i - 1);
      formattedDate = typeof formatDateFn === 'function' ? formatDateFn(actualDate) : formatShortMonthDay(actualDate);
      label = `Day ${i} (${formattedDate})`;
    }
    days.push({
      dayNumber: i,
      date: actualDate || `Day ${i}`,
      actualDate,
      formattedDate,
      shortDate: actualDate ? formatShortMonthDay(actualDate) : '',
      label
    });
  }

  return days;
};

const extractJourneyRouteSummary = (journey) => {
  if (!journey || typeof journey !== 'object') return '';
  const mode = String(journey.mode || '').toLowerCase();
  if (!mode || mode === 'drive') return '';
  const legs = Array.isArray(journey.legs) && journey.legs.length > 0
    ? journey.legs
    : (journey.originHub || journey.destinationHub ? [journey] : []);

  if (legs.length > 0) {
    const orig = legs[0]?.originHub?.code || legs[0]?.originHub?.name || '';
    const dest = legs[legs.length - 1]?.destinationHub?.code || legs[legs.length - 1]?.destinationHub?.name || '';
    if (orig && dest) {
      const cleanOrig = orig.length > 10 ? orig.slice(0, 10) : orig;
      const cleanDest = dest.length > 10 ? dest.slice(0, 10) : dest;
      return `${cleanOrig} → ${cleanDest}`;
    }
  }
  if (journey.carrier || journey.flightNumber) {
    return `${journey.carrier || ''} ${journey.flightNumber || ''}`.trim();
  }
  return mode.charAt(0).toUpperCase() + mode.slice(1);
};

const formatDayNumbersList = (nums = []) => {
  if (!nums.length) return '';
  if (nums.length === 1) return `Day ${nums[0]}`;
  if (nums.length === 2) return `Day ${nums[0]} & Day ${nums[1]}`;
  if (nums.length === 3) return `Day ${nums[0]}, Day ${nums[1]} & Day ${nums[2]}`;
  return `Day ${nums[0]}, Day ${nums[1]} & ${nums.length - 2} more`;
};

/**
 * Computes real-time, offline-first trip planning status, day-by-day timeline cells,
 * lifecycle phase ('planning' | 'ongoing' | 'wrapup' | 'completed'), and phase-aware
 * Planned vs. Left-to-Plan items for both the Active Trip Spotlight Card (Option 3)
 * and the Specific Trip Plan Overview Readiness Panel (Option 4).
 */
export const computeTripSpotlightStatus = ({
  trip,
  itineraries = [],
  reservations = [],
  expenses = [],
  rates = [],
  tripNotes = [],
  locations = [],
  places = [],
  baseCurrency = 'USD',
  actualSpentOverride = null,
  plannedBudgetOverride = null,
  expenseSplitSummary = null,
  formatDateFn = null,
  nowDate = new Date()
} = {}) => {
  if (!trip) return null;

  const notesObj = safeParseNotes(trip.notes);
  const lengthDays = Math.max(1, parseInt(trip.length, 10) || 1);
  const baseDays = buildTripItineraryDays(trip, formatDateFn);
  const todayIso = toLocalIsoDate(nowDate);
  const startIso = baseDays[0]?.actualDate || '';
  const endIso = baseDays[baseDays.length - 1]?.actualDate || '';

  // 1. Detect Lifecycle Phase
  let phase = 'planning';
  let currentDayNumber = null;
  if (Number(trip.visited) === 1) {
    phase = 'completed';
  } else if (startIso && endIso) {
    if (todayIso >= startIso && todayIso <= endIso) {
      phase = 'ongoing';
      const todayIdx = baseDays.findIndex(d => d.actualDate === todayIso);
      currentDayNumber = todayIdx >= 0 ? todayIdx + 1 : 1;
    } else if (todayIso > endIso) {
      phase = 'wrapup';
    }
  }

  // 2. Filter trip-scoped records
  const tripIdStr = String(trip.id);
  const tripItins = (itineraries || []).filter(i => String(i.trip_id) === tripIdStr);
  const tripReservations = (reservations || []).filter(r => String(r.trip_id) === tripIdStr);
  const tripExpenses = (expenses || []).filter(e => String(e.trip_id) === tripIdStr);
  const tripRates = (rates || []).filter(r => String(r.trip_id) === tripIdStr);
  const scopedNotes = (tripNotes || []).filter(n => String(n.trip_id) === tripIdStr);

  const locById = new Map((locations || []).map(l => [String(l.id), l]));
  const placeById = new Map((places || []).map(p => [String(p.id), p]));

  const outboundJourney = notesObj.outboundJourney || null;
  const returnJourney = notesObj.returnJourney || null;
  const outboundMode = String(outboundJourney?.mode || '').toLowerCase();
  const returnMode = String(returnJourney?.mode || '').toLowerCase();
  const hasExplicitOutbound = Boolean(outboundMode && outboundMode !== 'drive');
  const hasExplicitReturn = Boolean(returnMode && returnMode !== 'drive');
  const outboundSummary = extractJourneyRouteSummary(outboundJourney);

  const hotelsObj = (notesObj.hotels && typeof notesObj.hotels === 'object') ? notesObj.hotels : {};
  const dayLocationsObj = (notesObj.dayLocations && typeof notesObj.dayLocations === 'object') ? notesObj.dayLocations : {};
  const dayStayBehaviors = (notesObj.dayStayBehaviors && typeof notesObj.dayStayBehaviors === 'object') ? notesObj.dayStayBehaviors : {};

  // Single-destination fallback name if dayLocations aren't explicitly assigned
  const tripDestNames = getTripDestinationNames({ trip, itineraries: tripItins, locations, places });
  const fallbackSingleCity = tripDestNames.length === 1 ? tripDestNames[0] : '';

  // 3. Per-day timeline descriptors
  const days = baseDays.map((day) => {
    const dayItems = tripItins
      .filter(i => matchItineraryItemToDay(i, day))
      .sort((a, b) => (a.sequence_order || 0) - (b.sequence_order || 0));

    const resolvedStops = dayItems
      .map(item => resolveItineraryItemPlace(item, places))
      .filter(Boolean);

    const assignedLocId = getScalarDayLocationId(dayLocationsObj, day.date);
    let cityName = assignedLocId ? (locById.get(String(assignedLocId))?.name || '') : '';
    if (!cityName && resolvedStops.length > 0) {
      const firstLocId = resolvedStops[0]?.location_id || dayItems[0]?.location_id;
      if (firstLocId) cityName = locById.get(String(firstLocId))?.name || '';
    }
    if (!cityName && day.dayNumber === lengthDays && hasExplicitReturn) {
      cityName = 'Return';
    }
    if (!cityName && fallbackSingleCity) {
      cityName = fallbackSingleCity;
    }

    const rawHotelId = hotelsObj[day.date];
    const hotelId = Array.isArray(rawHotelId) ? rawHotelId[0] : rawHotelId;
    const hotelPlace = hotelId ? placeById.get(String(hotelId)) : null;
    const stayBehavior = dayStayBehaviors[day.date] || 'stay_night';

    const needsOvernightStay = lengthDays > 1 && day.dayNumber < lengthDays && stayBehavior !== 'checkout';
    const hasHotel = Boolean(hotelId);
    const isToday = phase === 'ongoing' && day.dayNumber === currentDayNumber;

    return {
      ...day,
      cityName,
      stopCount: dayItems.length,
      stopsPreview: resolvedStops.slice(0, 4).map(p => p.name || 'Stop'),
      hasHotel,
      hotelName: hotelPlace?.name || '',
      needsOvernightStay,
      hasReturnFlight: day.dayNumber === lengthDays && hasExplicitReturn,
      hasOutboundFlight: day.dayNumber === 1 && hasExplicitOutbound,
      isToday,
      isOpen: dayItems.length === 0
    };
  });

  const plannedDaysCount = days.filter(d => !d.isOpen).length;
  const openDays = days.filter(d => d.isOpen);
  const openDayNumbers = openDays.map(d => d.dayNumber);
  const totalStops = tripItins.length;

  // 4. Overnight Stays coverage (auto-skipped for 1-day trips)
  const overnightDays = days.filter(d => d.needsOvernightStay);
  const requiredNights = overnightDays.length;
  const staysApplicable = requiredNights > 0;
  const assignedNights = overnightDays.filter(d => d.hasHotel).length;
  const missingStayDays = overnightDays.filter(d => !d.hasHotel);
  const stayReservationsCount = tripReservations.filter(r => getReservationTypeMeta(r.type).group === 'stay').length;
  const staysComplete = !staysApplicable || missingStayDays.length === 0 || (assignedNights === 0 && stayReservationsCount >= requiredNights);

  // 5. Bookings & Transit
  const transportCount = tripReservations.filter(r => getReservationTypeMeta(r.type).group === 'transport').length;
  const activityCount = tripReservations.filter(r => getReservationTypeMeta(r.type).group === 'activity').length;
  const nextReservation = getNextReservation(tripReservations);
  const hasExplicitTransit = hasExplicitOutbound || hasExplicitReturn;
  const bookingsComplete = tripReservations.length > 0 || hasExplicitTransit;

  // 6. Budget & Expenses (using TripPlanning.jsx's exact currency conversion)
  const currency = baseCurrency || (Array.isArray(notesObj.currencies) && notesObj.currencies[0]) || 'USD';
  const plannedLimit = plannedBudgetOverride != null
    ? (Number(plannedBudgetOverride) || 0)
    : (Number(notesObj.plannedBudget) || 0);

  const actualSpent = actualSpentOverride != null
    ? (Number(actualSpentOverride) || 0)
    : tripExpenses.reduce((sum, exp) => {
        const amt = Number(exp.amount) || 0;
        const expCur = exp.currency || currency;
        if (!expCur || expCur === currency) return sum + amt;
        const rateRow = tripRates.find(r => r.currency === expCur);
        return sum + (rateRow ? amt * (Number(rateRow.rate) || 1) : amt);
      }, 0);

  const hasBudgetLimit = plannedLimit > 0;
  const budgetPct = hasBudgetLimit ? Math.round((actualSpent / plannedLimit) * 100) : 0;
  const budgetRemaining = hasBudgetLimit ? (plannedLimit - actualSpent) : 0;
  const isOverBudget = hasBudgetLimit && actualSpent > plannedLimit;

  // 7. Notes & Immich Albums
  const notesCount = scopedNotes.length;
  const albumsCount = Array.isArray(notesObj.immichAlbums) ? notesObj.immichAlbums.length : 0;
  const pendingSettlements = Array.isArray(expenseSplitSummary?.settlements) ? expenseSplitSummary.settlements : [];
  const pendingSplitTotal = pendingSettlements.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

  // 8. Date Range Label
  const dateRangeLabel = startIso
    ? (lengthDays > 1 && endIso
        ? `${formatShortMonthDay(startIso)} – ${formatShortMonthDay(endIso)}`
        : formatShortMonthDay(startIso))
    : 'Dates not set';

  // 9. Today's Agenda (Ongoing Phase)
  const todayDay = phase === 'ongoing' ? (days.find(d => d.isToday) || days[0] || null) : null;
  const today = todayDay
    ? {
        dayNumber: todayDay.dayNumber,
        totalDays: lengthDays,
        date: todayDay.date,
        shortDate: todayDay.shortDate || todayDay.formattedDate || `Day ${todayDay.dayNumber}`,
        cityName: todayDay.cityName || tripDestNames[0] || '',
        hotelName: todayDay.hotelName || '',
        stops: todayDay.stopsPreview,
        totalStops: todayDay.stopCount
      }
    : null;

  // 10. Phase-Aware Planned vs. Left-to-Plan Lists (Option 4 Overview Readiness Panel)
  const plannedItems = [];
  const todoItems = [];
  let totalChecks = 0;
  let doneCount = 0;

  if (phase === 'wrapup' || phase === 'completed') {
    // Post-Trip Wrap-Up & Completed progression
    if (totalStops > 0) {
      plannedItems.push({
        id: 'stops-visited',
        icon: '🗺️',
        text: `${totalStops} ${totalStops === 1 ? 'stop' : 'stops'} across ${lengthDays} ${lengthDays === 1 ? 'day' : 'days'}`,
        statusTag: 'Logged'
      });
    }

    // Check 1: Final Expenses
    totalChecks += 1;
    if (actualSpent > 0 || tripExpenses.length > 0) {
      doneCount += 1;
      plannedItems.push({
        id: 'final-spend',
        icon: '💰',
        text: hasBudgetLimit
          ? `Final spend ${formatCompactAmount(actualSpent, currency)} / ${formatCompactAmount(plannedLimit, currency)} (${budgetPct}%)`
          : `Final spend ${formatCompactAmount(actualSpent, currency)}`,
        statusTag: isOverBudget ? 'Over limit' : (hasBudgetLimit ? 'Under budget' : 'Logged')
      });
    } else {
      todoItems.push({
        id: 'log-final-expenses',
        icon: '💰',
        text: 'Log final trip expenses',
        actionLabel: 'Log Expense →',
        readOnlyLabel: 'View Budget →',
        targetTab: 'budget',
        quickAction: 'expense'
      });
    }

    // Check 2: Group Split Settlement (only if split settlements are pending)
    if (pendingSettlements.length > 0) {
      totalChecks += 1;
      todoItems.push({
        id: 'settle-split',
        icon: '💸',
        text: `Settle group split (${formatCompactAmount(pendingSplitTotal, currency)} pending)`,
        actionLabel: 'Settle →',
        readOnlyLabel: 'View Split →',
        targetTab: 'budget'
      });
    } else if (expenseSplitSummary && expenseSplitSummary.splitExpensesCount > 0) {
      totalChecks += 1;
      doneCount += 1;
      plannedItems.push({
        id: 'split-settled',
        icon: '💸',
        text: 'Group expenses settled',
        statusTag: 'Settled'
      });
    }

    // Check 3: Immich Photo Album
    totalChecks += 1;
    if (albumsCount > 0) {
      doneCount += 1;
      plannedItems.push({
        id: 'albums-linked',
        icon: '📸',
        text: `${albumsCount} Immich photo ${albumsCount === 1 ? 'album' : 'albums'} linked`,
        statusTag: 'Archived'
      });
    } else {
      todoItems.push({
        id: 'link-immich-album',
        icon: '📸',
        text: 'Link an Immich photo album for this trip',
        actionLabel: 'Link Album →',
        readOnlyLabel: 'View Media →',
        targetTab: 'media',
        quickAction: 'album'
      });
    }

    // Check 4: Mark Trip Completed
    totalChecks += 1;
    if (phase === 'completed') {
      doneCount += 1;
      plannedItems.push({
        id: 'trip-completed',
        icon: '✅',
        text: 'Trip marked as Completed',
        statusTag: 'Done'
      });
    } else {
      todoItems.push({
        id: 'mark-trip-completed',
        icon: '✅',
        text: 'Mark trip as Completed',
        actionLabel: 'Mark Done →',
        readOnlyLabel: 'View Trip →',
        quickAction: 'complete'
      });
    }

    if (tripReservations.length > 0) {
      plannedItems.push({
        id: 'reservations-archived',
        icon: '🎟️',
        text: `${tripReservations.length} ${tripReservations.length === 1 ? 'booking' : 'bookings'} saved`,
        statusTag: 'Saved'
      });
    }
  } else {
    // Pre-Trip Planning & Ongoing Live progression

    // Ongoing-specific Today priority
    if (phase === 'ongoing' && today) {
      if (today.totalStops > 0) {
        plannedItems.push({
          id: 'today-schedule',
          icon: '📍',
          text: `Today (Day ${today.dayNumber}): ${today.totalStops} ${today.totalStops === 1 ? 'stop' : 'stops'}${today.hotelName ? ` · ${today.hotelName}` : ''}`,
          statusTag: 'Live'
        });
      } else {
        todoItems.push({
          id: 'today-empty',
          icon: '📍',
          text: `Add stops for Today (Day ${today.dayNumber})`,
          actionLabel: `Open Day ${today.dayNumber} →`,
          readOnlyLabel: `View Day ${today.dayNumber} →`,
          targetTab: 'itinerary',
          targetDayDate: today.date
        });
      }
    }

    // Check 1: Itinerary Days
    totalChecks += 1;
    if (plannedDaysCount === lengthDays && totalStops > 0) {
      doneCount += 1;
      plannedItems.push({
        id: 'itinerary-done',
        icon: '🗓️',
        text: `All ${lengthDays} ${lengthDays === 1 ? 'day' : 'days'} scheduled (${totalStops} ${totalStops === 1 ? 'stop' : 'stops'})`,
        statusTag: '100%'
      });
    } else {
      if (plannedDaysCount > 0) {
        plannedItems.push({
          id: 'itinerary-partial',
          icon: '🗓️',
          text: `${plannedDaysCount} of ${lengthDays} days scheduled (${totalStops} ${totalStops === 1 ? 'stop' : 'stops'})`,
          statusTag: `${Math.round((plannedDaysCount / lengthDays) * 100)}%`
        });
      }
      const firstOpen = openDays[0] || days[0];
      todoItems.push({
        id: 'itinerary-open',
        icon: '🗓️',
        text: plannedDaysCount === 0
          ? `Add stops to your ${lengthDays}-day itinerary`
          : `Plan stops for ${formatDayNumbersList(openDayNumbers)}`,
        actionLabel: firstOpen ? `Open Day ${firstOpen.dayNumber} →` : 'Plan Days →',
        readOnlyLabel: 'View Itinerary →',
        targetTab: 'itinerary',
        targetDayDate: firstOpen?.date
      });
    }

    // Check 2: Overnight Stays (auto-skipped for 1-day trips)
    if (staysApplicable) {
      totalChecks += 1;
      if (staysComplete) {
        doneCount += 1;
        plannedItems.push({
          id: 'stays-done',
          icon: '🏨',
          text: assignedNights >= requiredNights
            ? `All ${requiredNights} overnight ${requiredNights === 1 ? 'stay' : 'stays'} assigned`
            : `${stayReservationsCount} stay ${stayReservationsCount === 1 ? 'booking' : 'bookings'} saved`,
          statusTag: 'Covered'
        });
      } else {
        if (assignedNights > 0) {
          plannedItems.push({
            id: 'stays-partial',
            icon: '🏨',
            text: `${assignedNights} of ${requiredNights} overnight stays assigned`,
            statusTag: `${Math.round((assignedNights / requiredNights) * 100)}%`
          });
        }
        const firstMissing = missingStayDays[0];
        const missingNums = missingStayDays.map(d => d.dayNumber);
        todoItems.push({
          id: 'stays-missing',
          icon: '🏨',
          text: missingStayDays.length === requiredNights
            ? `Assign overnight stays (${requiredNights} ${requiredNights === 1 ? 'night' : 'nights'})`
            : `Assign stay for ${formatDayNumbersList(missingNums)}${missingStayDays.length === 1 && firstMissing?.cityName ? ` (${firstMissing.cityName})` : ''}`,
          actionLabel: 'Set Stay →',
          readOnlyLabel: 'View Stays →',
          targetTab: 'itinerary',
          targetDayDate: firstMissing?.date
        });
      }
    }

    // Check 3: Bookings & Transit
    totalChecks += 1;
    if (bookingsComplete) {
      doneCount += 1;
      const parts = [];
      if (transportCount > 0) parts.push(`${transportCount} ${transportCount === 1 ? 'transit' : 'transits'}`);
      if (stayReservationsCount > 0) parts.push(`${stayReservationsCount} ${stayReservationsCount === 1 ? 'stay' : 'stays'}`);
      if (activityCount > 0) parts.push(`${activityCount} ${activityCount === 1 ? 'activity' : 'activities'}`);
      const detail = parts.length > 0
        ? `${tripReservations.length} ${tripReservations.length === 1 ? 'booking' : 'bookings'} (${parts.join(', ')})`
        : (outboundSummary ? `Transit configured: ${outboundSummary}` : 'Outbound / return transit configured');
      plannedItems.push({
        id: 'bookings-done',
        icon: '✈️',
        text: detail,
        statusTag: tripReservations.length > 0 ? 'Booked' : 'Set'
      });
      if (hasExplicitTransit && tripReservations.length === 0) {
        todoItems.push({
          id: 'bookings-attachments',
          icon: '🎟️',
          text: 'Attach flight or hotel booking confirmations',
          actionLabel: 'Add Booking →',
          readOnlyLabel: 'View Bookings →',
          targetTab: 'reservations',
          quickAction: 'reservation'
        });
      }
    } else {
      todoItems.push({
        id: 'bookings-missing',
        icon: '✈️',
        text: 'Add flight, train, or stay reservations',
        actionLabel: 'Add Booking →',
        readOnlyLabel: 'View Bookings →',
        targetTab: 'reservations',
        quickAction: 'reservation'
      });
    }

    // Check 4: Planned Budget
    totalChecks += 1;
    if (hasBudgetLimit) {
      doneCount += 1;
      plannedItems.push({
        id: 'budget-done',
        icon: '💰',
        text: `Budget: ${formatCompactAmount(actualSpent, currency)} / ${formatCompactAmount(plannedLimit, currency)} (${budgetPct}%)`,
        statusTag: isOverBudget ? 'Over limit' : (budgetPct >= 80 ? 'Near limit' : 'On track')
      });
      if (isOverBudget) {
        todoItems.push({
          id: 'budget-over',
          icon: '⚠️',
          text: `Over budget by ${formatCompactAmount(actualSpent - plannedLimit, currency)}`,
          actionLabel: 'Review →',
          readOnlyLabel: 'View Budget →',
          targetTab: 'budget'
        });
      }
    } else {
      todoItems.push({
        id: 'budget-missing',
        icon: '💰',
        text: actualSpent > 0
          ? `Set a budget limit (${formatCompactAmount(actualSpent, currency)} spent so far)`
          : 'Set a planned budget limit',
        actionLabel: 'Set Budget →',
        readOnlyLabel: 'View Budget →',
        targetTab: 'budget'
      });
    }

    // Check 5: Trip Notes / Packing Checklist
    totalChecks += 1;
    if (notesCount > 0) {
      doneCount += 1;
      plannedItems.push({
        id: 'notes-done',
        icon: '📝',
        text: `${notesCount} trip ${notesCount === 1 ? 'note' : 'notes'} saved`,
        statusTag: 'Ready'
      });
    } else {
      todoItems.push({
        id: 'notes-missing',
        icon: '📝',
        text: 'Add packing checklist or trip notes',
        actionLabel: 'Add Note →',
        readOnlyLabel: 'View Notes →',
        targetTab: 'media',
        quickAction: 'note'
      });
    }
  }

  const readinessPct = totalChecks > 0 ? Math.round((doneCount / totalChecks) * 100) : 100;

  // 11. Contextual Glass Chip for Cover Media Bottom-Left
  let mediaChip = '';
  if (phase === 'ongoing' && today) {
    mediaChip = `● Live · Day ${today.dayNumber} of ${lengthDays}`;
  } else if (phase === 'wrapup') {
    mediaChip = 'Trip Ended · Wrap-Up';
  } else if (phase === 'completed') {
    mediaChip = `✓ Completed · ${lengthDays}d`;
  } else if (outboundSummary) {
    const modeIcon = outboundMode === 'train' ? '🚆' : (outboundMode === 'ferry' ? '⛴️' : '✈️');
    mediaChip = `${modeIcon} ${outboundSummary}${startIso ? ` · ${formatShortMonthDay(startIso)}` : ''}`;
  } else if (nextReservation) {
    const meta = getReservationTypeMeta(nextReservation.type);
    const shortTitle = nextReservation.title.length > 22
      ? `${nextReservation.title.slice(0, 22).trim()}…`
      : nextReservation.title;
    mediaChip = `${meta.icon} ${shortTitle}`;
  } else if (openDayNumbers.length > 0 && plannedDaysCount > 0) {
    mediaChip = `${openDayNumbers.length} ${openDayNumbers.length === 1 ? 'day' : 'days'} still open`;
  } else if (plannedDaysCount === lengthDays && totalStops > 0) {
    mediaChip = `✓ All ${lengthDays} ${lengthDays === 1 ? 'day' : 'days'} planned`;
  } else {
    mediaChip = `${lengthDays} ${lengthDays === 1 ? 'day' : 'days'} to plan`;
  }

  // Wrap-Up Spotlight Banner Summary (for Active Trip Card during wrapup/completed)
  const wrapUpPrimaryTodo = (phase === 'wrapup' || phase === 'completed') ? (todoItems[0] || null) : null;

  return {
    phase,
    lengthDays,
    dateRangeLabel,
    days,
    today,
    mediaChip,
    itinerary: {
      plannedDays: plannedDaysCount,
      totalDays: lengthDays,
      totalStops,
      openDayNumbers,
      firstOpenDayDate: openDays[0]?.date || days[0]?.date || null,
      isDone: plannedDaysCount === lengthDays && totalStops > 0
    },
    stays: {
      assignedNights,
      requiredNights,
      missingStayDays,
      stayReservationsCount,
      isApplicable: staysApplicable,
      isDone: staysComplete
    },
    bookings: {
      totalCount: tripReservations.length,
      transportCount,
      stayCount: stayReservationsCount,
      activityCount,
      outboundSummary,
      nextReservation,
      isDone: bookingsComplete
    },
    budget: {
      plannedLimit,
      actualSpent,
      pct: budgetPct,
      remaining: budgetRemaining,
      isOver: isOverBudget,
      hasLimit: hasBudgetLimit,
      currency,
      compactSpent: formatCompactAmount(actualSpent, currency),
      compactLimit: formatCompactAmount(plannedLimit, currency),
      compactRemaining: formatCompactAmount(Math.max(0, budgetRemaining), currency)
    },
    extras: {
      notesCount,
      albumsCount
    },
    readiness: {
      doneCount,
      totalChecks,
      pct: readinessPct,
      plannedItems,
      todoItems,
      wrapUpPrimaryTodo
    }
  };
};

const normalizeOptionalIso = (raw) => {
  const parts = parseIsoDateParts(raw);
  if (!parts) return null;
  return `${String(parts.y).padStart(4, '0')}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`;
};

const isIsoInRange = (iso, startIso, endIso) => {
  const clean = normalizeOptionalIso(iso);
  if (!clean || !startIso || !endIso) return false;
  return clean >= startIso && clean <= endIso;
};

/**
 * Computes a complete, zero-data-loss patch when a trip's Start Date or Length is edited.
 * Remaps itinerary_items.date, notes.{dayLocations,hotels,dayStayBehaviors,dayEndpoints,segmentTransport},
 * and optionally shifts in-range reservations.details.date & expenses.date by the exact day delta.
 * When shortening a trip, stops on trimmed days are safely moved to the new final day (never deleted).
 */
export const buildTripDateChangePatch = ({
  oldTrip,
  newName,
  newStartDate,
  newLength,
  newStartAddressId,
  newStopAddressId,
  tripItineraries = [],
  tripReservations = [],
  tripExpenses = [],
  tripNotes = [],
  shiftBookingsAndExpenses = true,
  currentSelectedDayDate = null
} = {}) => {
  if (!oldTrip) return null;

  const oldStartIso = normalizeOptionalIso(oldTrip.start_date);
  const oldLen = Math.max(1, parseInt(oldTrip.length, 10) || 1);
  const oldEndIso = oldStartIso ? addDaysToIso(oldStartIso, oldLen - 1) : null;

  const newStartIso = normalizeOptionalIso(newStartDate);
  const safeNewLen = Math.max(1, parseInt(newLength, 10) || 1);
  const newEndIso = newStartIso ? addDaysToIso(newStartIso, safeNewLen - 1) : null;

  const deltaDays = (oldStartIso && newStartIso) ? diffIsoDays(oldStartIso, newStartIso) : null;
  const isDateChanged = oldStartIso !== newStartIso;
  const isLengthChanged = oldLen !== safeNewLen;
  const isScheduleChanged = isDateChanged || isLengthChanged;

  const oldDays = buildTripItineraryDays({ ...oldTrip, start_date: oldStartIso, length: oldLen });
  const newDays = buildTripItineraryDays({ ...oldTrip, start_date: newStartIso, length: safeNewLen });

  const dayKeyMap = new Map();
  const trimmedOldKeys = new Set();

  oldDays.forEach((day, idx) => {
    const dayTag = `Day ${day.dayNumber}`;
    if (idx < newDays.length) {
      const targetDate = newDays[idx].date;
      dayKeyMap.set(day.date, targetDate);
      dayKeyMap.set(dayTag, targetDate);
      if (day.label) dayKeyMap.set(day.label, targetDate);
    } else {
      trimmedOldKeys.add(day.date);
      trimmedOldKeys.add(dayTag);
      if (day.label) trimmedOldKeys.add(day.label);
    }
  });

  // Helper to resolve an itinerary item's old day index (-1 if not matching)
  const resolveOldDayIndex = (rawDate) => {
    if (!rawDate) return -1;
    const str = String(rawDate);
    const exactIdx = oldDays.findIndex(d => d.date === str || d.label === str);
    if (exactIdx >= 0) return exactIdx;
    const dayMatch = str.match(/^Day\s+(\d+)/i);
    if (dayMatch) {
      const num = parseInt(dayMatch[1], 10);
      if (!Number.isNaN(num) && num >= 1) return num - 1;
    }
    return -1;
  };

  // 1. Remap date-keyed maps inside trips.notes
  const existingNotes = safeParseNotes(oldTrip.notes);
  let remappedNotesMapsCount = 0;

  const remapDateObject = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    const out = {};
    let changed = false;
    for (const [k, v] of Object.entries(obj)) {
      if (dayKeyMap.has(k)) {
        const mapped = dayKeyMap.get(k);
        if (mapped !== k) changed = true;
        if (out[mapped] === undefined) out[mapped] = v;
      } else if (trimmedOldKeys.has(k)) {
        changed = true;
        // Drop map entries belonging to trimmed days beyond new length
      } else {
        out[k] = v;
      }
    }
    if (changed) remappedNotesMapsCount += 1;
    return out;
  };

  const remapSegmentTransport = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    const out = {};
    let changed = false;
    // Sort keys longest-first so 'Day 10_' matches before 'Day 1_'
    const mappedPrefixes = Array.from(dayKeyMap.entries()).sort((a, b) => b[0].length - a[0].length);
    const trimmedPrefixes = Array.from(trimmedOldKeys).sort((a, b) => b.length - a.length);

    for (const [segKey, segVal] of Object.entries(obj)) {
      let handled = false;
      for (const [oldPrefix, newPrefix] of mappedPrefixes) {
        if (segKey.startsWith(`${oldPrefix}_`)) {
          const nextKey = `${newPrefix}_${segKey.slice(oldPrefix.length + 1)}`;
          if (nextKey !== segKey) changed = true;
          if (out[nextKey] === undefined) out[nextKey] = segVal;
          handled = true;
          break;
        }
      }
      if (handled) continue;

      let wasTrimmed = false;
      for (const trimPrefix of trimmedPrefixes) {
        if (segKey.startsWith(`${trimPrefix}_`)) {
          changed = true;
          wasTrimmed = true;
          break;
        }
      }
      if (wasTrimmed) continue;

      out[segKey] = segVal;
    }
    if (changed) remappedNotesMapsCount += 1;
    return out;
  };

  const updatedNotes = isScheduleChanged
    ? {
        ...existingNotes,
        ...(existingNotes.dayLocations ? { dayLocations: remapDateObject(existingNotes.dayLocations) } : {}),
        ...(existingNotes.hotels ? { hotels: remapDateObject(existingNotes.hotels) } : {}),
        ...(existingNotes.dayStayBehaviors ? { dayStayBehaviors: remapDateObject(existingNotes.dayStayBehaviors) } : {}),
        ...(existingNotes.dayEndpoints ? { dayEndpoints: remapDateObject(existingNotes.dayEndpoints) } : {}),
        ...(existingNotes.segmentTransport ? { segmentTransport: remapSegmentTransport(existingNotes.segmentTransport) } : {})
      }
    : existingNotes;

  const updatedTrip = {
    ...oldTrip,
    name: newName !== undefined ? newName : oldTrip.name,
    start_date: newStartIso,
    end_date: newEndIso,
    length: safeNewLen,
    start_address_id: newStartAddressId !== undefined ? (newStartAddressId || null) : (oldTrip.start_address_id || null),
    stop_address_id: newStopAddressId !== undefined ? (newStopAddressId || null) : (oldTrip.stop_address_id || null),
    notes: isScheduleChanged ? JSON.stringify(updatedNotes) : oldTrip.notes
  };

  // 2. Remap itinerary_items (zero data loss: trimmed-day stops move onto new last day)
  const tripIdStr = String(oldTrip.id);
  const scopedItins = (tripItineraries || []).filter(i => String(i.trip_id) === tripIdStr);
  const updatedItineraryItems = [];
  let movedStopsCount = 0;
  let clampedStopsCount = 0;

  if (isScheduleChanged && scopedItins.length > 0) {
    const lastNewDate = newDays[newDays.length - 1].date;
    const clampedPool = [];
    let maxLastDaySeq = 0;

    scopedItins.forEach((item) => {
      const oldIdx = resolveOldDayIndex(item.date);
      if (oldIdx >= 0 && oldIdx < newDays.length) {
        const targetDate = newDays[oldIdx].date;
        if (targetDate === lastNewDate) {
          maxLastDaySeq = Math.max(maxLastDaySeq, Number(item.sequence_order) || 0);
        }
        if (item.date !== targetDate) {
          updatedItineraryItems.push({ ...item, date: targetDate });
          movedStopsCount += 1;
        }
      } else if (oldIdx >= newDays.length) {
        clampedPool.push({ item, oldIdx });
      }
    });

    clampedPool
      .sort((a, b) => a.oldIdx - b.oldIdx || (Number(a.item.sequence_order) || 0) - (Number(b.item.sequence_order) || 0))
      .forEach(({ item }) => {
        maxLastDaySeq += 1;
        updatedItineraryItems.push({
          ...item,
          date: lastNewDate,
          sequence_order: maxLastDaySeq,
          distance_from_prev: -1,
          duration_from_prev: -1
        });
        clampedStopsCount += 1;
      });
  }

  // 3. Optionally shift in-range reservations.details.date & expenses.date
  const scopedRes = (tripReservations || []).filter(r => String(r.trip_id) === tripIdStr);
  const scopedExp = (tripExpenses || []).filter(e => String(e.trip_id) === tripIdStr);
  const updatedReservations = [];
  const updatedExpenses = [];

  let inRangeReservationsCount = 0;
  let inRangeExpensesCount = 0;

  if (deltaDays !== null && deltaDays !== 0 && oldStartIso && oldEndIso) {
    scopedRes.forEach((res) => {
      const details = safeParseDetails(res.details);
      if (details.date && isIsoInRange(details.date, oldStartIso, oldEndIso)) {
        inRangeReservationsCount += 1;
        if (shiftBookingsAndExpenses) {
          const nextDate = addDaysToIso(details.date, deltaDays);
          const nextDetailsObj = { ...details, date: nextDate };
          const nextDetails = typeof res.details === 'string'
            ? JSON.stringify(nextDetailsObj)
            : nextDetailsObj;
          updatedReservations.push({ ...res, details: nextDetails });
        }
      }
    });

    scopedExp.forEach((exp) => {
      if (exp.date && isIsoInRange(exp.date, oldStartIso, oldEndIso)) {
        inRangeExpensesCount += 1;
        if (shiftBookingsAndExpenses) {
          const nextDate = addDaysToIso(exp.date, deltaDays);
          updatedExpenses.push({ ...exp, date: nextDate });
        }
      }
    });
  }

  // 3b. Propagate explicit date-pinned trip_notes (clamp trimmed days onto new final day, never touch null/'none')
  const scopedTripNotes = (tripNotes || []).filter(n => String(n.trip_id) === tripIdStr);
  const updatedTripNotes = [];

  if (isScheduleChanged && scopedTripNotes.length > 0 && newDays.length > 0) {
    const lastNewDate = newDays[newDays.length - 1].date;
    scopedTripNotes.forEach((note) => {
      const rawNoteDate = typeof note.note_date === 'string' ? note.note_date.trim() : '';
      if (!rawNoteDate || rawNoteDate.toLowerCase() === 'none') return;
      const oldIdx = resolveOldDayIndex(rawNoteDate);
      if (oldIdx >= 0) {
        const targetDate = oldIdx < newDays.length ? newDays[oldIdx].date : lastNewDate;
        if (note.note_date !== targetDate) {
          updatedTripNotes.push({ ...note, note_date: targetDate, updated_at: new Date().toISOString() });
        }
      } else if (deltaDays !== null && deltaDays !== 0 && oldStartIso && oldEndIso && isIsoInRange(rawNoteDate, oldStartIso, oldEndIso)) {
        const shiftedDate = addDaysToIso(rawNoteDate, deltaDays);
        if (note.note_date !== shiftedDate) {
          updatedTripNotes.push({ ...note, note_date: shiftedDate, updated_at: new Date().toISOString() });
        }
      }
    });
  }

  // 4. Compute remapped selected itinerary day for seamless UI focus
  let nextSelectedDayDate = newDays[0]?.date || null;
  if (currentSelectedDayDate) {
    if (dayKeyMap.has(currentSelectedDayDate)) {
      nextSelectedDayDate = dayKeyMap.get(currentSelectedDayDate);
    } else if (trimmedOldKeys.has(currentSelectedDayDate)) {
      nextSelectedDayDate = newDays[newDays.length - 1]?.date || nextSelectedDayDate;
    } else if (newDays.some(d => d.date === currentSelectedDayDate)) {
      nextSelectedDayDate = currentSelectedDayDate;
    }
  }

  return {
    updatedTrip,
    updatedItineraryItems,
    updatedReservations,
    updatedExpenses,
    updatedTripNotes,
    nextSelectedDayDate,
    summary: {
      isDateChanged,
      isLengthChanged,
      isScheduleChanged,
      deltaDays,
      movedStopsCount,
      clampedStopsCount,
      remappedNotesMapsCount,
      shiftedNotesCount: updatedTripNotes.length,
      inRangeReservationsCount,
      inRangeExpensesCount,
      inRangeTotalCount: inRangeReservationsCount + inRangeExpensesCount,
      shiftedReservationsCount: updatedReservations.length,
      shiftedExpensesCount: updatedExpenses.length
    }
  };
};

/**
 * Lightweight preview of date/duration edit impact for the inline Edit Details card.
 */
export const previewTripDateChangeImpact = ({
  oldTrip,
  newStartDate,
  newLength,
  tripItineraries = [],
  tripReservations = [],
  tripExpenses = [],
  tripNotes = []
} = {}) => {
  const patch = buildTripDateChangePatch({
    oldTrip,
    newStartDate,
    newLength,
    tripItineraries,
    tripReservations,
    tripExpenses,
    tripNotes,
    shiftBookingsAndExpenses: true
  });
  if (!patch) return null;
  return {
    ...patch.summary,
    newLength: patch.updatedTrip.length
  };
};
