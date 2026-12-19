/**
 * TravelBuff v8.0.0 — Pillar 3 Itinerary Visual & Route Utilities
 *
 * Powers Refined Concept 1 (Hierarchical Outliner) across Specific Trip Plans
 * and the 3-Column Planning Workspace:
 * - Category icon resolution
 * - 5-tier automatic Day Pace calculation
 * - Hero Day # + Date formatting
 * - Nearest-neighbor + 2-opt day route optimizer
 */

import { resolveItineraryItemPlace } from './tripViewUtils.js';

export function getCategoryIcon(category) {
  const cat = String(category || '').toLowerCase();
  if (cat.includes('cafe') || cat.includes('coffee') || cat.includes('bakery')) return '☕';
  if (cat.includes('restaurant') || cat.includes('food') || cat.includes('culinary') || cat.includes('dining')) return '🍽️';
  if (cat.includes('bar') || cat.includes('nightlife') || cat.includes('pub')) return '🍸';
  if (cat.includes('hotel') || cat.includes('resort') || cat.includes('stay') || cat.includes('hostel') || cat.includes('lodge') || cat.includes('airbnb')) return '🏨';
  if (cat.includes('temple') || cat.includes('shrine') || cat.includes('relig') || cat.includes('church') || cat.includes('mosque')) return '⛩️';
  if (cat.includes('museum') || cat.includes('gallery') || cat.includes('square')) return '🏛️';
  if (cat.includes('monument') || cat.includes('heritage') || cat.includes('castle') || cat.includes('palace') || cat.includes('historic')) return '🏰';
  if (cat.includes('beach') || cat.includes('coast') || cat.includes('island') || cat.includes('bay')) return '🏖️';
  if (cat.includes('park') || cat.includes('garden') || cat.includes('nature') || cat.includes('forest')) return '🌿';
  if (cat.includes('trek') || cat.includes('hike') || cat.includes('trail') || cat.includes('mountain') || cat.includes('peak') || cat.includes('geolog') || cat.includes('viewpoint')) return '⛰️';
  if (cat.includes('shop') || cat.includes('market') || cat.includes('mall')) return '🛍️';
  if (cat.includes('theme park') || cat.includes('amusement')) return '🎡';
  if (cat.includes('wellness') || cat.includes('spa') || cat.includes('retreat')) return '🧘';
  if (cat.includes('train') || cat.includes('station') || cat.includes('rail')) return '🚆';
  if (cat.includes('airport') || cat.includes('flight')) return '✈️';
  if (cat.includes('ferry') || cat.includes('port') || cat.includes('harbor')) return '⛴️';
  if (cat.includes('home')) return '🏠';
  return '📍';
}

export function getTransportModeIcon(mode) {
  const m = String(mode || 'drive').toLowerCase();
  if (m === 'walk') return '🚶';
  if (m === 'train' || m === 'rail' || m === 'transit') return '🚆';
  if (m === 'flight' || m === 'fly') return '✈️';
  if (m === 'ferry' || m === 'boat') return '⛴️';
  if (m === 'bus') return '🚌';
  return '🚗';
}

/**
 * Computes 5-tier Day Pace from stop count and total transit duration (minutes).
 * Tiers: Open · Relaxed · Balanced · Busy · Packed
 */
export function computeDayPace(stopCount = 0, totalTransitMins = 0) {
  const stops = Math.max(0, Number(stopCount) || 0);
  const mins = Math.max(0, Math.round(Number(totalTransitMins) || 0));
  const hrsText = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m` : ''}`.trim() : `${mins}m`;
  const detail = `${stops} ${stops === 1 ? 'stop' : 'stops'}${mins > 0 ? ` · ~${hrsText} transit` : ''}`;

  if (stops === 0) {
    return {
      label: 'Open',
      tone: 'open',
      tooltip: 'Open day · No scheduled stops yet — free time or flexible exploration.'
    };
  }
  if (stops >= 8 || mins >= 270) {
    return {
      label: 'Packed',
      tone: 'packed',
      tooltip: `Packed pace (${detail}) · High density — consider shifting a stop or optimizing order.`
    };
  }
  if (stops >= 6 || mins >= 180) {
    return {
      label: 'Busy',
      tone: 'busy',
      tooltip: `Busy pace (${detail}) · Full schedule from morning through evening.`
    };
  }
  if (stops <= 2 && mins < 90) {
    return {
      label: 'Relaxed',
      tone: 'relaxed',
      tooltip: `Relaxed pace (${detail}) · Plenty of unhurried breathing room.`
    };
  }
  return {
    label: 'Balanced',
    tone: 'balanced',
    tooltip: `Balanced pace (${detail}) · Comfortable rhythm with room for spontaneous cafés.`
  };
}

/**
 * Formats a clean Hero Day badge ("DAY 01") and prominent date string ("Fri, 15 Nov").
 */
export function formatHeroDayMeta(dateStr, dayIndex = 0, fallbackLabel = '') {
  const dayNum = String(dayIndex + 1).padStart(2, '0');
  const dayTitle = `DAY ${dayNum}`;

  if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const formattedDate = dt.toLocaleDateString('en-US', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC'
    });
    return { dayTitle, formattedDate, dayNumber: dayIndex + 1 };
  }

  // Fallback for undated Day 1 / Day 2 trips
  const stripped = fallbackLabel ? fallbackLabel.replace(/^Day\s+\d+\s*/i, '').replace(/^\(|\)$/g, '').trim() : '';
  return { dayTitle, formattedDate: stripped || 'Date TBD', dayNumber: dayIndex + 1 };
}

function defaultHaversineKm(a, b) {
  if (!a || !b) return 0;
  const lat1 = Number(a.latitude);
  const lon1 = Number(a.longitude);
  const lat2 = Number(b.latitude);
  const lon2 = Number(b.longitude);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return 0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function computeChainDistanceKm(seq, startPoint, endPoint, distFn) {
  let total = 0;
  let prev = startPoint || null;
  for (const node of seq) {
    if (prev && node.place) total += distFn(prev, node.place);
    prev = node.place;
  }
  if (prev && endPoint) total += distFn(prev, endPoint);
  return total;
}

/**
 * Nearest-neighbor + 2-opt day stop sequence optimizer.
 * Keeps fixed start/end stays anchored and returns reordered items + saved km delta.
 */
export function optimizeDayRouteOrder({
  items = [],
  combinedPlaces = [],
  startPoint = null,
  endPoint = null,
  getHaversine = null
}) {
  if (!Array.isArray(items) || items.length < 3) {
    return { reorderedItems: items, beforeKm: 0, afterKm: 0, savedKm: 0, changed: false };
  }

  const distFn = (a, b) => {
    const val = typeof getHaversine === 'function' ? Number(getHaversine(a, b)) : defaultHaversineKm(a, b);
    return Number.isFinite(val) ? val : defaultHaversineKm(a, b);
  };

  const hasValidCoords = (p) =>
    p &&
    p.latitude !== null &&
    p.latitude !== undefined &&
    p.longitude !== null &&
    p.longitude !== undefined &&
    Number.isFinite(Number(p.latitude)) &&
    Number.isFinite(Number(p.longitude));

  const validStart = hasValidCoords(startPoint) ? startPoint : null;
  const validEnd = hasValidCoords(endPoint) ? endPoint : null;

  const geoNodes = [];
  const nonGeoItems = [];
  items.forEach((item, idx) => {
    const place = resolveItineraryItemPlace(item, combinedPlaces);
    if (hasValidCoords(place)) {
      geoNodes.push({ item, place, origIdx: idx });
    } else {
      nonGeoItems.push(item);
    }
  });

  if (geoNodes.length < 3) {
    return { reorderedItems: items, beforeKm: 0, afterKm: 0, savedKm: 0, changed: false };
  }

  const beforeKm = computeChainDistanceKm(geoNodes, validStart, validEnd, distFn);

  // Try nearest-neighbor seeded from validStart (or from each node when no fixed startPoint exists)
  const buildNearestNeighbor = (initialList) => {
    const remaining = [...initialList];
    const ordered = [];
    let current = validStart;
    if (!current) {
      ordered.push(remaining.shift());
      current = ordered[0].place;
    }
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = distFn(current, remaining[i].place);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = remaining.splice(bestIdx, 1)[0];
      ordered.push(next);
      current = next.place;
    }
    return ordered;
  };

  let bestOrder = buildNearestNeighbor(geoNodes);
  let bestDist = computeChainDistanceKm(bestOrder, validStart, validEnd, distFn);

  if (!validStart) {
    for (let startIdx = 1; startIdx < geoNodes.length; startIdx++) {
      const rotated = [geoNodes[startIdx], ...geoNodes.filter((_, i) => i !== startIdx)];
      const cand = buildNearestNeighbor(rotated);
      const d = computeChainDistanceKm(cand, validStart, validEnd, distFn);
      if (d < bestDist) {
        bestDist = d;
        bestOrder = cand;
      }
    }
  }

  // 2-opt refinement pass
  let improved = true;
  let guard = 0;
  while (improved && guard < 40) {
    improved = false;
    guard++;
    for (let i = 0; i < bestOrder.length - 1; i++) {
      for (let j = i + 1; j < bestOrder.length; j++) {
        const candidate = [
          ...bestOrder.slice(0, i),
          ...bestOrder.slice(i, j + 1).reverse(),
          ...bestOrder.slice(j + 1)
        ];
        const candDist = computeChainDistanceKm(candidate, validStart, validEnd, distFn);
        if (candDist + 0.05 < bestDist) {
          bestOrder = candidate;
          bestDist = candDist;
          improved = true;
        }
      }
    }
  }

  // Only adopt if strictly shorter (or at least 0.1 km saved)
  if (bestDist >= beforeKm - 0.05) {
    return {
      reorderedItems: items,
      beforeKm: Math.round(beforeKm * 10) / 10,
      afterKm: Math.round(beforeKm * 10) / 10,
      savedKm: 0,
      changed: false
    };
  }

  const reorderedItems = [...bestOrder.map((n) => n.item), ...nonGeoItems];
  const changed = reorderedItems.some((it, i) => it.id !== items[i]?.id);

  return {
    reorderedItems,
    beforeKm: Math.round(beforeKm * 10) / 10,
    afterKm: Math.round(bestDist * 10) / 10,
    savedKm: Math.round((beforeKm - bestDist) * 10) / 10,
    changed
  };
}
