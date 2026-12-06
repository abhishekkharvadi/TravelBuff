/**
 * Geographic calculation utilities for TravelBuff.
 * Provides Haversine distance and proximity-checking between planned trip stops and GPS breadcrumb points.
 */

/**
 * Calculates the great-circle distance between two points on Earth in kilometers using the Haversine formula.
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number} Distance in kilometers (rounded to 1 decimal place)
 */
export function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const p1Lat = parseFloat(lat1);
  const p1Lon = parseFloat(lon1);
  const p2Lat = parseFloat(lat2);
  const p2Lon = parseFloat(lon2);

  if (isNaN(p1Lat) || isNaN(p1Lon) || isNaN(p2Lat) || isNaN(p2Lon)) {
    return 0;
  }

  const R = 6371; // Earth's mean radius in km
  const dLat = (p2Lat - p1Lat) * (Math.PI / 180);
  const dLon = (p2Lon - p1Lon) * (Math.PI / 180);

  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(p1Lat * (Math.PI / 180)) * Math.cos(p2Lat * (Math.PI / 180)) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Evaluates whether a set of recorded GPS track points is located off-route from the planned trip places.
 * 
 * @param {Array} plannedPoints Array of place objects with latitude/lat and longitude/lng/lon
 * @param {Array} gpsPoints Array of GPS point objects with latitude/lat and longitude/lng/lon
 * @param {number} thresholdKm Distance threshold in km to consider off-route (default: 50 km)
 * @returns {Object} { isOffRoute: boolean, minDistanceKm: number, centerDistanceKm: number, gpsCount: number, plannedCount: number }
 */
export function calculateGpsOffRouteStatus(plannedPoints = [], gpsPoints = [], thresholdKm = 50) {
  // Extract valid planned coordinates (supports both objects {lat, lon} and arrays [lat, lon])
  const validPlanned = (plannedPoints || []).map(p => {
    if (!p) return null;
    const lat = Array.isArray(p) ? parseFloat(p[0]) : parseFloat(p.latitude ?? p.lat);
    const lon = Array.isArray(p) ? parseFloat(p[1]) : parseFloat(p.longitude ?? p.lng ?? p.lon);
    return (!isNaN(lat) && !isNaN(lon)) ? { lat, lon } : null;
  }).filter(Boolean);

  // Extract valid GPS coordinates (supports both objects {lat, lon} and arrays [lat, lon])
  const validGps = (gpsPoints || []).map(p => {
    if (!p) return null;
    const lat = Array.isArray(p) ? parseFloat(p[0]) : parseFloat(p.latitude ?? p.lat);
    const lon = Array.isArray(p) ? parseFloat(p[1]) : parseFloat(p.longitude ?? p.lng ?? p.lon);
    return (!isNaN(lat) && !isNaN(lon)) ? { lat, lon } : null;
  }).filter(Boolean);

  if (validPlanned.length === 0 || validGps.length === 0) {
    return {
      isOffRoute: false,
      minDistanceKm: 0,
      centerDistanceKm: 0,
      gpsCount: validGps.length,
      plannedCount: validPlanned.length
    };
  }

  // Quick bounding-box overlap test
  let planMinLat = Infinity, planMaxLat = -Infinity;
  let planMinLon = Infinity, planMaxLon = -Infinity;
  let planSumLat = 0, planSumLon = 0;

  for (const p of validPlanned) {
    if (p.lat < planMinLat) planMinLat = p.lat;
    if (p.lat > planMaxLat) planMaxLat = p.lat;
    if (p.lon < planMinLon) planMinLon = p.lon;
    if (p.lon > planMaxLon) planMaxLon = p.lon;
    planSumLat += p.lat;
    planSumLon += p.lon;
  }

  let gpsMinLat = Infinity, gpsMaxLat = -Infinity;
  let gpsMinLon = Infinity, gpsMaxLon = -Infinity;
  let gpsSumLat = 0, gpsSumLon = 0;

  for (const g of validGps) {
    if (g.lat < gpsMinLat) gpsMinLat = g.lat;
    if (g.lat > gpsMaxLat) gpsMaxLat = g.lat;
    if (g.lon < gpsMinLon) gpsMinLon = g.lon;
    if (g.lon > gpsMaxLon) gpsMaxLon = g.lon;
    gpsSumLat += g.lat;
    gpsSumLon += g.lon;
  }

  const planCenterLat = planSumLat / validPlanned.length;
  const planCenterLon = planSumLon / validPlanned.length;
  const gpsCenterLat = gpsSumLat / validGps.length;
  const gpsCenterLon = gpsSumLon / validGps.length;

  const centerDistanceKm = haversineDistanceKm(planCenterLat, planCenterLon, gpsCenterLat, gpsCenterLon);

  // If bounding boxes overlap, the minimum distance is 0 km (definitely within route)
  const isBoxOverlap = (
    planMinLat <= gpsMaxLat && planMaxLat >= gpsMinLat &&
    planMinLon <= gpsMaxLon && planMaxLon >= gpsMinLon
  );

  if (isBoxOverlap) {
    return {
      isOffRoute: false,
      minDistanceKm: 0,
      centerDistanceKm,
      gpsCount: validGps.length,
      plannedCount: validPlanned.length
    };
  }

  // Sample GPS points for performance (at most 60 sampled points across the trail)
  const sampleStep = Math.max(1, Math.floor(validGps.length / 60));
  let minDistanceKm = Infinity;

  for (let i = 0; i < validGps.length; i += sampleStep) {
    const g = validGps[i];
    for (const p of validPlanned) {
      const d = haversineDistanceKm(p.lat, p.lon, g.lat, g.lon);
      if (d < minDistanceKm) {
        minDistanceKm = d;
      }
      if (minDistanceKm <= thresholdKm) {
        break; // Early exit if any point is within threshold
      }
    }
    if (minDistanceKm <= thresholdKm) {
      break;
    }
  }

  // Also test first and last GPS points (start/finish)
  if (minDistanceKm > thresholdKm && validGps.length > 0) {
    for (const g of [validGps[0], validGps[validGps.length - 1]]) {
      for (const p of validPlanned) {
        const d = haversineDistanceKm(p.lat, p.lon, g.lat, g.lon);
        if (d < minDistanceKm) {
          minDistanceKm = d;
        }
      }
    }
  }

  const isOffRoute = minDistanceKm > thresholdKm;

  return {
    isOffRoute,
    minDistanceKm: Math.round(minDistanceKm),
    centerDistanceKm: Math.round(centerDistanceKm),
    gpsCount: validGps.length,
    plannedCount: validPlanned.length
  };
}
