/**
 * Pure OwnTracks Auto-Check-In Dwell Detection (v8.2.0)
 * Evaluates chronologically sorted GPS logs against unvisited stops (trip itinerary stops
 * or saved library places) using:
 *  - Contiguous multi-ping dwell runs (>= 15 min within 150m)
 *  - Significant-Changes stationary-gap inference (single ping or short cluster followed by
 *    a silent stationary period before departure, protected by velocity <= 15 km/h,
 *    departure travel-time subtraction at 45 km/h, and a 6h max gap ceiling)
 *  - Optional live "currently dwelling today" trailing check when nowUnix is provided for today
 *  - Fast bounding-box prefiltering so large saved libraries evaluate in <2ms.
 */

export const DWELL_RADIUS_M = 150;
export const MIN_DWELL_MINUTES = 15;
export const MAX_ACCURACY_M = 100;
export const BRIEF_JITTER_GRACE_M = 250;
export const BRIEF_JITTER_MAX_SEC = 180;
export const MAX_STATIONARY_GAP_SEC = 6 * 3600;
export const MAX_SINGLE_PING_VEL_KMH = 15;
export const DEPARTURE_SPEED_MPS = 45 / 3.6; // 12.5 m/s (45 km/h conservative departure speed)
export const LIVE_TAIL_MAX_SEC = 3 * 3600;
export const LIVE_TAIL_MAX_VEL_KMH = 10;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Haversine distance in meters between two WGS84 coordinate pairs.
 */
export function computeHaversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Compute exact local-day [startUnix, endUnix] seconds for a YYYY-MM-DD date and
 * JS `Date.prototype.getTimezoneOffset()` minutes (minutes west of UTC: Tokyo = -540, NYC = +300).
 */
export function resolveLocalDayUnixBounds(isoDate, tzOffsetMinutes = 0) {
  if (typeof isoDate !== 'string' || !ISO_DATE_RE.test(isoDate)) {
    return null;
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  const utcMidnightMs = Date.UTC(year, month - 1, day, 0, 0, 0);
  if (Number.isNaN(utcMidnightMs)) return null;

  const parsedOffset = Number(tzOffsetMinutes);
  const safeOffsetMin = Number.isFinite(parsedOffset)
    ? Math.max(-840, Math.min(840, Math.round(parsedOffset)))
    : 0;

  const startUnix = Math.floor((utcMidnightMs + safeOffsetMin * 60 * 1000) / 1000);
  const endUnix = startUnix + 86399;
  return { startUnix, endUnix };
}

/**
 * Compute 1-based trip day number for an ISO target date relative to tripStartDate (YYYY-MM-DD),
 * using pure UTC arithmetic to avoid server DST shifts.
 */
export function resolveTripDayNumber(tripStartDate, targetIsoDate) {
  if (!tripStartDate || !targetIsoDate) return null;
  const startStr = String(tripStartDate).slice(0, 10);
  const targetStr = String(targetIsoDate).slice(0, 10);
  if (!ISO_DATE_RE.test(startStr) || !ISO_DATE_RE.test(targetStr)) return null;
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ty, tm, td] = targetStr.split('-').map(Number);
  const diffDays = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(sy, sm - 1, sd)) / 86400000);
  return diffDays >= 0 ? diffDays + 1 : null;
}

/**
 * Match an itinerary_items.date string against targetIsoDate (supporting YYYY-MM-DD,
 * "Day N", and "Day N (formatted)" formats identically to TripMode.jsx).
 */
export function matchItineraryDateToTarget(itemDate, targetIsoDate, dayNumber = null) {
  if (!itemDate || !targetIsoDate) return false;
  const raw = String(itemDate).trim();
  if (raw === targetIsoDate) return true;
  if (raw.slice(0, 10) === targetIsoDate && ISO_DATE_RE.test(raw.slice(0, 10))) return true;
  if (dayNumber != null && dayNumber >= 1) {
    if (raw === `Day ${dayNumber}`) return true;
    const dayPrefixMatch = raw.match(/^Day\s+(\d+)\b/i);
    if (dayPrefixMatch && Number(dayPrefixMatch[1]) === dayNumber) return true;
  }
  return false;
}

/**
 * Filter out saved library places located within `exclusionRadiusM` of any user personal
 * address (Home / Work) so daily home/office stays never trigger spontaneous library check-ins.
 */
export function filterPlacesAwayFromAddresses(places = [], userAddresses = [], exclusionRadiusM = DWELL_RADIUS_M) {
  if (!Array.isArray(places) || places.length === 0) return [];
  const validAddrs = (Array.isArray(userAddresses) ? userAddresses : [])
    .map((a) => ({
      lat: Number(a?.latitude),
      lon: Number(a?.longitude)
    }))
    .filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lon));

  if (validAddrs.length === 0) return places;

  return places.filter((p) => {
    const pLat = Number(p?.latitude);
    const pLon = Number(p?.longitude);
    if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) return false;
    for (const addr of validAddrs) {
      if (computeHaversineMeters(pLat, pLon, addr.lat, addr.lon) <= exclusionRadiusM) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Detect unvisited stops where OwnTracks GPS logs show either:
 *  1. A contiguous multi-ping dwell >= minDwellMinutes within dwellRadiusM, OR
 *  2. A Significant-Changes stationary gap where the user stayed inside dwellRadiusM
 *     and their next departure ping arrived >= minDwellMinutes later after subtracting
 *     conservative departure travel time (with velocity <= 15 km/h & <= 6h cap), OR
 *  3. (Today only, when nowUnix is provided) an active stationary trailing ping.
 */
export function detectCheckinCandidates({
  stops = [],
  gpsLogs = [],
  dwellRadiusM = DWELL_RADIUS_M,
  minDwellMinutes = MIN_DWELL_MINUTES,
  maxAccuracyM = MAX_ACCURACY_M,
  briefJitterGraceM = BRIEF_JITTER_GRACE_M,
  briefJitterMaxSec = BRIEF_JITTER_MAX_SEC,
  maxStationaryGapSec = MAX_STATIONARY_GAP_SEC,
  maxSinglePingVelKmh = MAX_SINGLE_PING_VEL_KMH,
  departureSpeedMps = DEPARTURE_SPEED_MPS,
  liveTailMaxSec = LIVE_TAIL_MAX_SEC,
  liveTailMaxVelKmh = LIVE_TAIL_MAX_VEL_KMH,
  windowStartUnix = null,
  windowEndUnix = null,
  nowUnix = null
} = {}) {
  if (!Array.isArray(stops) || stops.length === 0 || !Array.isArray(gpsLogs) || gpsLogs.length === 0) {
    return [];
  }

  // Normalize, filter noisy coordinates, and sort chronologically
  const cleanLogs = [];
  for (const log of gpsLogs) {
    if (!log) continue;
    const lat = Number(log.latitude);
    const lon = Number(log.longitude);
    const rawTs = Number(log.timestamp);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(rawTs)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    const acc = log.accuracy != null && log.accuracy !== '' ? Number(log.accuracy) : null;
    if (acc != null && Number.isFinite(acc) && acc > maxAccuracyM) continue;
    const rawVel = log.velocity != null && log.velocity !== '' ? Number(log.velocity) : null;
    const vel = rawVel != null && Number.isFinite(rawVel) && rawVel >= 0 ? rawVel : null;
    const ts = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
    cleanLogs.push({ lat, lon, ts, acc, vel });
  }

  if (cleanLogs.length === 0) return [];
  cleanLogs.sort((a, b) => a.ts - b.ts);

  // If no live nowUnix check is enabled and there is only 1 ping, neither multi-ping nor gap can succeed
  if (cleanLogs.length < 2 && nowUnix == null) {
    return [];
  }

  const minDwellSec = minDwellMinutes * 60;
  const maxCheckRadiusM = Math.max(dwellRadiusM, briefJitterGraceM);
  const latDelta = (maxCheckRadiusM / 111000) + 0.0005;

  const seenPlaceIds = new Set();
  const candidates = [];

  for (const stop of stops) {
    if (!stop) continue;
    const placeId = stop.place_id ?? stop.placeId ?? stop.id;
    if (!placeId || seenPlaceIds.has(String(placeId))) continue;
    if (Number(stop.visited) === 1) continue;

    const sLat = Number(stop.latitude);
    const sLon = Number(stop.longitude);
    if (!Number.isFinite(sLat) || !Number.isFinite(sLon)) continue;

    seenPlaceIds.add(String(placeId));

    const lonDelta = latDelta / Math.max(0.15, Math.cos((sLat * Math.PI) / 180));

    // Ultra-fast skip: verify at least one ping falls inside the coarse lat/lon box
    let anyNearby = false;
    for (let i = 0; i < cleanLogs.length; i++) {
      const pt = cleanLogs[i];
      if (Math.abs(pt.lat - sLat) <= latDelta && Math.abs(pt.lon - sLon) <= lonDelta) {
        anyNearby = true;
        break;
      }
    }
    if (!anyNearby) continue;

    let bestRun = null;
    let runStartTs = null;
    let runLastInTs = null;
    let lastInPt = null;
    let inCount = 0;
    let minDistM = Infinity;

    const considerRun = (durationSec, effectiveLastSeenAt, method) => {
      if (durationSec < minDwellSec) return;
      if (
        !bestRun ||
        durationSec > bestRun.durationSec ||
        (durationSec === bestRun.durationSec && method === 'multi_ping' && bestRun.method !== 'multi_ping')
      ) {
        bestRun = {
          durationSec,
          firstSeenAt: runStartTs,
          lastSeenAt: effectiveLastSeenAt,
          closestMeters: Math.round(minDistM),
          pingCount: inCount,
          detectionMethod: method
        };
      }
    };

    const finalizeRun = (nextOutsidePt = null) => {
      if (runStartTs !== null && runLastInTs !== null && lastInPt !== null && inCount >= 1) {
        const withinWindow =
          (windowStartUnix == null || runStartTs >= windowStartUnix) &&
          (windowEndUnix == null || runStartTs <= windowEndUnix);

        if (withinWindow) {
          const confirmedSec = inCount >= 2 ? (runLastInTs - runStartTs) : 0;
          let gapTotalSec = 0;
          let liveTotalSec = 0;

          if (nextOutsidePt) {
            const gapSec = nextOutsidePt.ts - runLastInTs;
            const velOk = inCount >= 2 || lastInPt.vel == null || lastInPt.vel <= maxSinglePingVelKmh;
            if (velOk && gapSec > 0 && gapSec <= maxStationaryGapSec) {
              const travelDistM = computeHaversineMeters(
                lastInPt.lat,
                lastInPt.lon,
                nextOutsidePt.lat,
                nextOutsidePt.lon
              );
              const minTravelSec = departureSpeedMps > 0 ? travelDistM / departureSpeedMps : 0;
              const inferredAfterLastInSec = Math.max(0, gapSec - minTravelSec);
              gapTotalSec = (runLastInTs - runStartTs) + inferredAfterLastInSec;
            }
          } else if (nowUnix != null) {
            const elapsedSec = nowUnix - runLastInTs;
            const liveVelOk = inCount >= 2 || lastInPt.vel == null || lastInPt.vel <= liveTailMaxVelKmh;
            if (liveVelOk && elapsedSec > 0 && elapsedSec <= liveTailMaxSec) {
              liveTotalSec = (runLastInTs - runStartTs) + elapsedSec;
            }
          }

          if (confirmedSec >= minDwellSec) {
            // Trust exact confirmed multi-ping dwell without inflating across post-departure silence
            considerRun(confirmedSec, runLastInTs, 'multi_ping');
          } else if (gapTotalSec >= minDwellSec && gapTotalSec >= liveTotalSec) {
            considerRun(Math.round(gapTotalSec), Math.round(runStartTs + gapTotalSec), 'stationary_gap');
          } else if (liveTotalSec >= minDwellSec) {
            considerRun(Math.round(liveTotalSec), Math.round(nowUnix), 'live_stationary');
          }
        }
      }
      runStartTs = null;
      runLastInTs = null;
      lastInPt = null;
      inCount = 0;
      minDistM = Infinity;
    };

    for (let i = 0; i < cleanLogs.length; i++) {
      const pt = cleanLogs[i];
      const inBox = Math.abs(pt.lat - sLat) <= latDelta && Math.abs(pt.lon - sLon) <= lonDelta;
      const dist = inBox ? computeHaversineMeters(pt.lat, pt.lon, sLat, sLon) : Infinity;

      if (dist <= dwellRadiusM) {
        if (runStartTs === null) {
          runStartTs = pt.ts;
          runLastInTs = pt.ts;
          lastInPt = pt;
          inCount = 1;
          minDistM = dist;
        } else if (pt.ts - runLastInTs > maxStationaryGapSec) {
          // Guard against huge telemetry gaps (> 6h) bridging two unrelated visits
          finalizeRun(pt);
          runStartTs = pt.ts;
          runLastInTs = pt.ts;
          lastInPt = pt;
          inCount = 1;
          minDistM = dist;
        } else {
          runLastInTs = pt.ts;
          lastInPt = pt;
          inCount += 1;
          if (dist < minDistM) minDistM = dist;
        }
      } else if (runStartTs !== null) {
        const elapsedSinceLastIn = pt.ts - runLastInTs;
        if (dist <= briefJitterGraceM && elapsedSinceLastIn <= briefJitterMaxSec) {
          // Tolerate brief GPS drift right outside 150m without extending dwell duration
          continue;
        }
        finalizeRun(pt);
      }
    }

    finalizeRun(null);

    if (bestRun) {
      candidates.push({
        placeId: String(placeId),
        locationId: stop.location_id ?? stop.locationId ?? null,
        placeName: stop.place_name ?? stop.placeName ?? stop.name ?? 'Planned Stop',
        locationName: stop.location_name ?? stop.locationName ?? '',
        dwellMinutes: Math.max(minDwellMinutes, Math.round(bestRun.durationSec / 60)),
        firstSeenAt: bestRun.firstSeenAt,
        lastSeenAt: bestRun.lastSeenAt,
        closestMeters: bestRun.closestMeters,
        pingCount: bestRun.pingCount,
        detectionMethod: bestRun.detectionMethod
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.dwellMinutes !== a.dwellMinutes) return b.dwellMinutes - a.dwellMinutes;
    if (a.closestMeters !== b.closestMeters) return a.closestMeters - b.closestMeters;
    return a.firstSeenAt - b.firstSeenAt;
  });

  return candidates;
}
