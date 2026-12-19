import {
  ALL_ATLAS_COUNTRIES,
  COUNTRY_BY_ISO2,
  WORLD_ATLAS_GEO,
  iso2ToFlagEmoji,
  resolveCountry,
  resolveCountryFromCoords
} from './countryMatcher.js';

const ISLAND_NATIONS = new Set([
  'JP', 'GB', 'IS', 'NZ', 'ID', 'PH', 'SG', 'MV', 'LK', 'CU', 'JM', 'MG',
  'MU', 'SC', 'MT', 'CY', 'IE', 'FJ', 'TW', 'BB', 'BS', 'DO', 'HT', 'TT',
  'PG', 'SB', 'VU', 'WS', 'TO', 'CV', 'KM', 'ST', 'BH', 'AG', 'DM', 'GD',
  'KN', 'LC', 'VC', 'KI', 'MH', 'FM', 'NR', 'PW', 'TV', 'TL'
]);

const MICROSTATE_CODES = new Set(WORLD_ATLAS_GEO.microstates.map((m) => m.iso2));

const CONTINENT_ORDER = [
  'Asia',
  'Europe',
  'Africa',
  'North America',
  'South America',
  'Oceania'
];

const DNA_BUCKETS = [
  {
    key: 'culture',
    label: 'Culture & Heritage',
    icon: '🏛️',
    color: '#a78bfa',
    archetype: 'Culture Seeker',
    tagline: 'Drawn to historic landmarks, museums, temples, and timeless architecture.',
    match: ['monument', 'heritage', 'temple', 'relig', 'museum', 'historic', 'square', 'cultural', 'palace', 'castle', 'shrine', 'church']
  },
  {
    key: 'culinary',
    label: 'Food & Cafés',
    icon: '🍽️',
    color: '#fb923c',
    archetype: 'Culinary Explorer',
    tagline: 'Explores destinations plate by plate — from neighborhood cafés to local street food.',
    match: ['cafe', 'coffee', 'restaurant', 'culinary', 'food', 'dining', 'bakery', 'market', 'bar', 'brewery', 'winery']
  },
  {
    key: 'nature',
    label: 'Nature & Peaks',
    icon: '⛰️',
    color: '#34d399',
    archetype: 'Wilderness Roamer',
    tagline: 'Finds energy on scenic trails, national parks, viewpoints, and geological wonders.',
    match: ['national park', 'park', 'trail', 'trek', 'hike', 'mountain', 'peak', 'geolog', 'volcano', 'forest', 'nature', 'viewpoint', 'waterfall', 'lake']
  },
  {
    key: 'coast',
    label: 'Coast & Islands',
    icon: '🏖️',
    color: '#38bdf8',
    archetype: 'Island Hopper',
    tagline: 'Follows sunlit coastlines, island ferries, beaches, and ocean horizons.',
    match: ['beach', 'coast', 'island', 'bay', 'harbor', 'harbour', 'sea', 'ocean', 'reef', 'marina', 'waterfront']
  },
  {
    key: 'urban',
    label: 'Urban & Nightlife',
    icon: '🏙️',
    color: '#f472b6',
    archetype: 'Metropolitan Nomad',
    tagline: 'Thrives on city skylines, vibrant neighborhoods, theme parks, and shopping districts.',
    match: ['skyline', 'nightlife', 'city', 'shopping', 'theme park', 'district', 'neighborhood', 'attraction', 'landmark', 'entertainment']
  },
  {
    key: 'wellness',
    label: 'Stays & Retreats',
    icon: '🧘',
    color: '#facc15',
    archetype: 'Mindful Traveler',
    tagline: 'Values restorative stays, slow mornings, wellness retreats, and unhurried journeys.',
    match: ['resort', 'hotel', 'stay', 'wellness', 'spa', 'retreat', 'lodge', 'hostel', 'boutique']
  }
];

function safeParseJson(str, fallback = {}) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function extractYear(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const m = dateStr.match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

function classifyDnaBucket(categoryStr) {
  const lower = String(categoryStr || '').toLowerCase();
  for (const b of DNA_BUCKETS) {
    if (b.match.some((kw) => lower.includes(kw))) return b.key;
  }
  return 'urban';
}

export function computeHaversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const STATUS_PRIORITY = {
  unexplored: 0,
  wishlist: 1,
  transit: 2,
  visited: 3,
  lived: 4
};

function ensureCountryBucket(map, iso2) {
  if (!map.has(iso2)) {
    const meta = COUNTRY_BY_ISO2.get(iso2);
    if (!meta) return null;
    map.set(iso2, {
      iso2: meta.iso2,
      iso3: meta.iso3,
      name: meta.name,
      continent: meta.continent,
      un: Boolean(meta.un),
      flag: iso2ToFlagEmoji(meta.iso2),
      centroid: meta.centroid,
      xy: meta.xy,
      status: 'unexplored',
      sources: new Set(),
      manualRecord: null,
      locations: [],
      trips: [],
      locationsCount: 0,
      visitedLocationsCount: 0,
      placesCount: 0,
      visitedPlacesCount: 0,
      gpsPointsCount: 0,
      years: new Set()
    });
  }
  return map.get(iso2);
}

function upgradeStatus(bucket, candidateStatus, source) {
  if (!bucket) return;
  if (source) bucket.sources.add(source);
  if ((STATUS_PRIORITY[candidateStatus] || 0) > (STATUS_PRIORITY[bucket.status] || 0)) {
    bucket.status = candidateStatus;
  }
}

export async function computeAtlasSummary({ db, userId, year = null, includeOwnTracks = false }) {
  const yearNum = year && /^\d{4}$/.test(String(year)) ? Number(year) : null;
  const todayIso = new Date().toISOString().slice(0, 10);

  const [
    locations,
    places,
    trips,
    itineraryItems,
    reservationsCountRow,
    manualRows,
    userAddresses,
    gpsLogs
  ] = await Promise.all([
    db.all(
      'SELECT id, name, state, country, latitude, longitude, visited, is_folder, is_archived, local_file_data, immich_album_id, created_at FROM locations WHERE user_id = ? AND (is_archived IS NULL OR is_archived = 0)',
      [userId]
    ),
    db.all(
      'SELECT id, location_id, name, category, latitude, longitude, visited, is_archived, immich_album_id FROM places WHERE user_id = ? AND (is_archived IS NULL OR is_archived = 0)',
      [userId]
    ),
    db.all(
      'SELECT id, name, start_date, end_date, length, visited, notes, created_at FROM trips WHERE user_id = ? ORDER BY start_date DESC, created_at DESC',
      [userId]
    ),
    db.all(
      `SELECT ii.trip_id, ii.date, ii.place_id, ii.location_id, ii.custom_lat, ii.custom_lng
       FROM itinerary_items ii
       INNER JOIN trips t ON t.id = ii.trip_id
       WHERE t.user_id = ?`,
      [userId]
    ),
    db.get(
      `SELECT COUNT(*) AS cnt FROM reservations r INNER JOIN trips t ON t.id = r.trip_id WHERE t.user_id = ?`,
      [userId]
    ),
    db.all(
      'SELECT id, country_code, country_name, status, visit_year, notes, created_at FROM user_visited_countries WHERE user_id = ?',
      [userId]
    ),
    db.all(
      'SELECT id, label, address, latitude, longitude, is_default FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at ASC',
      [userId]
    ),
    db.all(
      'SELECT latitude, longitude, accuracy, altitude, velocity, timestamp FROM gps_logs WHERE user_id = ? ORDER BY timestamp ASC',
      [userId]
    )
  ]);

  const locById = new Map();
  const locCountryById = new Map();
  const availableYearsSet = new Set();

  // Resolve home country from default address
  let homeCountry = null;
  let homeCoords = null;
  const defaultAddr = userAddresses.find((a) => a.is_default === 1) || userAddresses[0] || null;
  if (defaultAddr) {
    homeCountry = resolveCountry({
      country: defaultAddr.address,
      name: defaultAddr.label,
      latitude: defaultAddr.latitude,
      longitude: defaultAddr.longitude
    });
    if (defaultAddr.latitude != null && defaultAddr.longitude != null) {
      homeCoords = [Number(defaultAddr.longitude), Number(defaultAddr.latitude)];
    }
  }

  for (const loc of locations) {
    locById.set(String(loc.id), loc);
    const resolved = resolveCountry({
      country: loc.country,
      state: loc.state,
      name: loc.name,
      latitude: loc.latitude,
      longitude: loc.longitude
    });
    if (resolved) locCountryById.set(String(loc.id), resolved);
  }

  const placeById = new Map();
  for (const pl of places) placeById.set(String(pl.id), pl);

  // Map trips -> country codes and years
  const tripCountriesMap = new Map();
  const locVisitedYears = new Map();
  let linkedImmichCount = locations.filter((l) => Boolean(l.immich_album_id)).length + places.filter((p) => Boolean(p.immich_album_id)).length;

  for (const trip of trips) {
    const startYr = extractYear(trip.start_date);
    const endYr = extractYear(trip.end_date);
    if (startYr) availableYearsSet.add(startYr);
    if (endYr) availableYearsSet.add(endYr);

    const notesObj = safeParseJson(trip.notes, {});
    if (Array.isArray(notesObj.immichAlbums) && notesObj.immichAlbums.length > 0) {
      linkedImmichCount += notesObj.immichAlbums.length;
    }

    const isCompleted = trip.visited === 1 || (trip.end_date && trip.end_date < todayIso);
    const tCountries = new Set();

    // Extract from dayLocations
    if (notesObj.dayLocations && typeof notesObj.dayLocations === 'object') {
      for (const val of Object.values(notesObj.dayLocations)) {
        const ids = Array.isArray(val) ? val : [val];
        for (const lid of ids) {
          if (!lid) continue;
          const c = locCountryById.get(String(lid));
          if (c) {
            tCountries.add(c.iso2);
            if (isCompleted && startYr) {
              if (!locVisitedYears.has(String(lid))) locVisitedYears.set(String(lid), new Set());
              locVisitedYears.get(String(lid)).add(startYr);
            }
          }
        }
      }
    }

    tripCountriesMap.set(String(trip.id), { trip, isCompleted, startYr, countries: tCountries });
  }

  // Augment tripCountriesMap from itinerary items
  for (const item of itineraryItems) {
    const entry = tripCountriesMap.get(String(item.trip_id));
    if (!entry) continue;
    let c = null;
    if (item.location_id && locCountryById.has(String(item.location_id))) {
      c = locCountryById.get(String(item.location_id));
    } else if (item.place_id) {
      const pl = placeById.get(String(item.place_id));
      if (pl) {
        c = locCountryById.get(String(pl.location_id)) || resolveCountryFromCoords(pl.latitude, pl.longitude);
      }
    } else if (item.custom_lat != null && item.custom_lng != null) {
      c = resolveCountryFromCoords(item.custom_lat, item.custom_lng);
    }
    if (c) {
      entry.countries.add(c.iso2);
      if (entry.isCompleted && entry.startYr && item.location_id) {
        if (!locVisitedYears.has(String(item.location_id))) locVisitedYears.set(String(item.location_id), new Set());
        locVisitedYears.get(String(item.location_id)).add(entry.startYr);
      }
    }
  }

  const countryBuckets = new Map();

  // 1. Seed from locations (filtered if yearNum is selected)
  const locationPins = [];
  for (const loc of locations) {
    if (loc.is_folder === 1) continue;
    const c = locCountryById.get(String(loc.id));
    if (!c) continue;

    const visitedInYear = yearNum ? Boolean(locVisitedYears.get(String(loc.id))?.has(yearNum)) : loc.visited === 1;
    const includeLoc = !yearNum || visitedInYear;
    if (!includeLoc) continue;

    const bucket = ensureCountryBucket(countryBuckets, c.iso2);
    bucket.locationsCount += 1;
    if (loc.visited === 1) bucket.visitedLocationsCount += 1;
    bucket.locations.push({
      id: loc.id,
      name: loc.name,
      state: loc.state || null,
      visited: loc.visited === 1,
      latitude: loc.latitude,
      longitude: loc.longitude,
      coverPhoto: loc.local_file_data || null
    });

    if (loc.visited === 1) {
      upgradeStatus(bucket, 'visited', 'location');
    } else if (!yearNum) {
      upgradeStatus(bucket, 'wishlist', 'location');
    }

    if (loc.latitude != null && loc.longitude != null && Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude))) {
      locationPins.push({
        id: loc.id,
        name: loc.name,
        countryIso2: c.iso2,
        lat: Number(loc.latitude),
        lon: Number(loc.longitude),
        visited: loc.visited === 1
      });
    }
  }

  // 2. Seed from places
  for (const pl of places) {
    const c = locCountryById.get(String(pl.location_id)) || resolveCountryFromCoords(pl.latitude, pl.longitude);
    if (!c) continue;
    if (yearNum && !locVisitedYears.get(String(pl.location_id))?.has(yearNum)) continue;
    const bucket = ensureCountryBucket(countryBuckets, c.iso2);
    bucket.placesCount += 1;
    if (pl.visited === 1) {
      bucket.visitedPlacesCount += 1;
      upgradeStatus(bucket, 'visited', 'place');
    }
  }

  // 3. Seed from trips & build trip arcs
  const tripArcs = [];
  const arcDedup = new Set();
  for (const { trip, isCompleted, startYr, countries: cSet } of tripCountriesMap.values()) {
    if (yearNum && startYr !== yearNum) continue;
    for (const iso2 of cSet) {
      const bucket = ensureCountryBucket(countryBuckets, iso2);
      if (!bucket) continue;
      bucket.trips.push({
        id: trip.id,
        name: trip.name,
        start_date: trip.start_date,
        end_date: trip.end_date,
        visited: isCompleted
      });
      if (startYr) bucket.years.add(startYr);
      upgradeStatus(bucket, isCompleted ? 'visited' : 'wishlist', 'trip');

      if (homeCountry && homeCountry.iso2 !== iso2) {
        const arcKey = `${homeCountry.iso2}->${iso2}`;
        if (!arcDedup.has(arcKey)) {
          arcDedup.add(arcKey);
          tripArcs.push({
            fromIso2: homeCountry.iso2,
            toIso2: iso2,
            fromCoords: homeCoords || homeCountry.centroid,
            toCoords: bucket.centroid,
            tripName: trip.name,
            status: isCompleted ? 'visited' : 'wishlist'
          });
        }
      }
    }
  }

  // 4. Process OwnTracks GPS metrics (distance, elevation, longest day, and optional country detection)
  let totalDistanceTrackedKm = 0;
  let maxAltitudeM = null;
  let maxAltPoint = null;
  const kmByDay = new Map();
  const gpsGridCells = new Map();

  const validGps = gpsLogs.filter((g) => g.latitude != null && g.longitude != null && (!g.accuracy || g.accuracy <= 120));
  for (let i = 0; i < validGps.length; i++) {
    const pt = validGps[i];
    const dt = new Date(pt.timestamp * 1000);
    const ptYear = dt.getUTCFullYear();
    const ptDate = dt.toISOString().slice(0, 10);
    if (ptYear >= 2000 && ptYear <= 2100) availableYearsSet.add(ptYear);
    if (yearNum && ptYear !== yearNum) continue;

    if (pt.altitude != null && Number.isFinite(Number(pt.altitude)) && Number(pt.altitude) > -500 && Number(pt.altitude) < 9000) {
      if (maxAltitudeM === null || Number(pt.altitude) > maxAltitudeM) {
        maxAltitudeM = Math.round(Number(pt.altitude));
        maxAltPoint = { lat: Number(pt.latitude), lon: Number(pt.longitude), date: ptDate };
      }
    }

    if (i > 0) {
      const prev = validGps[i - 1];
      const prevYear = new Date(prev.timestamp * 1000).getUTCFullYear();
      if (!yearNum || prevYear === yearNum) {
        const dist = computeHaversineKm(prev.latitude, prev.longitude, pt.latitude, pt.longitude);
        const hours = (pt.timestamp - prev.timestamp) / 3600;
        if (hours <= 0 || dist / hours <= 500) {
          totalDistanceTrackedKm += dist;
          kmByDay.set(ptDate, (kmByDay.get(ptDate) || 0) + dist);
        }
      }
    }

    if (includeOwnTracks) {
      // Bucket to ~0.15 deg grid cell (~16 km) so 50k points resolve in milliseconds
      const cellKey = `${Math.round(pt.latitude * 7)},${Math.round(pt.longitude * 7)}`;
      if (!gpsGridCells.has(cellKey)) {
        gpsGridCells.set(cellKey, { lat: pt.latitude, lon: pt.longitude, count: 1, year: ptYear });
      } else {
        gpsGridCells.get(cellKey).count += 1;
      }
    }
  }

  if (includeOwnTracks) {
    for (const cell of gpsGridCells.values()) {
      const c = resolveCountryFromCoords(cell.lat, cell.lon);
      if (!c) continue;
      const bucket = ensureCountryBucket(countryBuckets, c.iso2);
      bucket.gpsPointsCount += cell.count;
      if (cell.year) bucket.years.add(cell.year);
      upgradeStatus(bucket, 'visited', 'owntracks');
    }
  }

  // 5. Apply manual country stamps (highest priority for lived/visited/transit/wishlist overrides)
  for (const row of manualRows) {
    const code = String(row.country_code || '').trim().toUpperCase();
    if (!COUNTRY_BY_ISO2.has(code)) continue;
    if (row.visit_year) availableYearsSet.add(Number(row.visit_year));
    if (yearNum && row.visit_year && Number(row.visit_year) !== yearNum) continue;

    const bucket = ensureCountryBucket(countryBuckets, code);
    bucket.manualRecord = {
      id: row.id,
      status: row.status,
      visit_year: row.visit_year,
      notes: row.notes || ''
    };
    if (row.visit_year) bucket.years.add(Number(row.visit_year));
    const st = ['visited', 'lived', 'wishlist', 'transit'].includes(row.status) ? row.status : 'visited';
    // Manual lived/visited/transit always applies; manual wishlist applies if not already visited
    if (st === 'lived' || st === 'visited' || st === 'transit') {
      upgradeStatus(bucket, st, 'manual');
    } else if (bucket.status === 'unexplored') {
      upgradeStatus(bucket, 'wishlist', 'manual');
    }
  }

  // 6. Compute KPIs & Continent Progress
  const continentMap = {};
  for (const cont of CONTINENT_ORDER) {
    continentMap[cont] = {
      name: cont,
      total: WORLD_ATLAS_GEO.continentTotals[cont] || 0,
      visited: 0,
      lived: 0,
      planned: 0,
      pct: 0
    };
  }

  let visitedUnCount = 0;
  let livedCount = 0;
  let plannedCount = 0;
  let territoriesVisitedCount = 0;
  const visitedContinentsSet = new Set();
  let visitedIslandNations = 0;
  let visitedMicrostates = 0;
  let hasNorth = false;
  let hasSouth = false;
  let hasEast = false;
  let hasWest = false;

  const countriesPayload = {};

  for (const [iso2, b] of countryBuckets.entries()) {
    const yearsArr = Array.from(b.years).sort((a, b2) => a - b2);
    countriesPayload[iso2] = {
      iso2: b.iso2,
      iso3: b.iso3,
      name: b.name,
      continent: b.continent,
      un: b.un,
      flag: b.flag,
      status: b.status,
      sources: Array.from(b.sources),
      manualRecord: b.manualRecord,
      locationsCount: b.locationsCount,
      visitedLocationsCount: b.visitedLocationsCount,
      placesCount: b.placesCount,
      visitedPlacesCount: b.visitedPlacesCount,
      gpsPointsCount: b.gpsPointsCount,
      trips: b.trips,
      locations: b.locations.slice(0, 40),
      firstYear: yearsArr[0] || null,
      lastYear: yearsArr[yearsArr.length - 1] || null
    };

    const isDone = b.status === 'visited' || b.status === 'lived';
    if (isDone) {
      if (b.un) {
        visitedUnCount += 1;
        if (continentMap[b.continent]) {
          continentMap[b.continent].visited += 1;
        }
      } else {
        territoriesVisitedCount += 1;
      }
      if (b.status === 'lived') {
        livedCount += 1;
        if (b.un && continentMap[b.continent]) continentMap[b.continent].lived += 1;
      }
      if (CONTINENT_ORDER.includes(b.continent)) visitedContinentsSet.add(b.continent);
      if (ISLAND_NATIONS.has(iso2)) visitedIslandNations += 1;
      if (MICROSTATE_CODES.has(iso2)) visitedMicrostates += 1;
      if (b.centroid[1] >= 0) hasNorth = true;
      if (b.centroid[1] < 0) hasSouth = true;
      if (b.centroid[0] >= 0) hasEast = true;
      if (b.centroid[0] < 0) hasWest = true;
    } else if (b.status === 'wishlist') {
      if (b.un) plannedCount += 1;
      if (b.un && continentMap[b.continent]) continentMap[b.continent].planned += 1;
    }
  }

  const continentProgress = CONTINENT_ORDER.map((cont) => {
    const entry = continentMap[cont];
    entry.pct = entry.total > 0 ? Math.round((entry.visited / entry.total) * 100) : 0;
    return entry;
  });

  // 7. Compute Travel DNA (prefer visited places; fall back to all saved places so new users see DNA)
  const visitedPlacesOnly = places.filter((p) => p.visited === 1);
  const dnaSourcePlaces = visitedPlacesOnly.length >= 3 ? visitedPlacesOnly : places;
  const dnaCounts = Object.fromEntries(DNA_BUCKETS.map((b) => [b.key, 0]));
  for (const pl of dnaSourcePlaces) {
    const key = classifyDnaBucket(pl.category);
    dnaCounts[key] = (dnaCounts[key] || 0) + 1;
  }
  const dnaTotal = dnaSourcePlaces.length;
  const dnaBars = DNA_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    icon: b.icon,
    color: b.color,
    count: dnaCounts[b.key] || 0,
    pct: dnaTotal > 0 ? Math.round(((dnaCounts[b.key] || 0) / dnaTotal) * 100) : 0
  })).sort((a, b) => b.count - a.count);

  const topDna = dnaBars[0];
  const topDnaDef = DNA_BUCKETS.find((b) => b.key === topDna?.key);
  const travelDna = {
    totalSampled: dnaTotal,
    basedOn: visitedPlacesOnly.length >= 3 ? 'visited_places' : 'saved_places',
    archetype: dnaTotal === 0
      ? 'Aspiring Voyager'
      : (topDna && topDna.pct >= 32 && topDnaDef ? topDnaDef.archetype : 'Balanced Globetrotter'),
    tagline: dnaTotal === 0
      ? 'Save or visit places to uncover your personal Travel DNA.'
      : (topDna && topDna.pct >= 32 && topDnaDef
          ? topDnaDef.tagline
          : 'You blend heritage, food, nature, and city exploration in equal measure.'),
    topCategories: dnaBars
  };

  // 8. Corners of the Earth (visited geocoded locations + places)
  const visitedSpots = [];
  for (const loc of locations) {
    if (loc.visited === 1 && loc.is_folder !== 1 && loc.latitude != null && loc.longitude != null) {
      visitedSpots.push({
        name: loc.name,
        country: loc.country || locCountryById.get(String(loc.id))?.name || '',
        lat: Number(loc.latitude),
        lon: Number(loc.longitude)
      });
    }
  }
  if (visitedSpots.length === 0) {
    // Fallback to country centroids of visited/lived countries so manually stamped users still see extremes
    for (const b of countryBuckets.values()) {
      if (b.status === 'visited' || b.status === 'lived') {
        visitedSpots.push({
          name: b.name,
          country: b.name,
          lat: b.centroid[1],
          lon: b.centroid[0]
        });
      }
    }
  }

  let northernmost = null;
  let southernmost = null;
  let easternmost = null;
  let westernmost = null;
  for (const s of visitedSpots) {
    if (!northernmost || s.lat > northernmost.lat) northernmost = s;
    if (!southernmost || s.lat < southernmost.lat) southernmost = s;
    if (!easternmost || s.lon > easternmost.lon) easternmost = s;
    if (!westernmost || s.lon < westernmost.lon) westernmost = s;
  }

  let longestTrackedDay = null;
  for (const [date, km] of kmByDay.entries()) {
    if (!longestTrackedDay || km > longestTrackedDay.km) {
      longestTrackedDay = { date, km: Math.round(km * 10) / 10 };
    }
  }

  const cornersOfEarth = {
    northernmost,
    southernmost,
    easternmost,
    westernmost,
    highestElevation: maxAltitudeM !== null ? { meters: maxAltitudeM, ...maxAltPoint } : null,
    longestTrackedDay
  };

  // 9. ~20 Verifiable Passport Stamps
  const europeVisited = continentMap['Europe']?.visited || 0;
  const asiaVisited = continentMap['Asia']?.visited || 0;
  const americasVisited = (continentMap['North America']?.visited || 0) + (continentMap['South America']?.visited || 0);
  const cultureVisitedCount = visitedPlacesOnly.filter((p) => classifyDnaBucket(p.category) === 'culture').length;
  const foodVisitedCount = visitedPlacesOnly.filter((p) => classifyDnaBucket(p.category) === 'culinary').length;
  const natureVisitedCount = visitedPlacesOnly.filter((p) => ['nature', 'coast'].includes(classifyDnaBucket(p.category))).length;
  const totalReservations = reservationsCountRow?.cnt || 0;
  const totalDistanceRounded = Math.round(totalDistanceTrackedKm);

  const makeStamp = ({ id, title, category, icon, accent, progress, target, desc, unlockDetail }) => ({
    id,
    title,
    category,
    icon,
    accent,
    unlocked: progress >= target,
    progress: Math.min(progress, target),
    rawProgress: progress,
    target,
    pct: target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0,
    desc,
    unlockDetail
  });

  const passportStamps = [
    makeStamp({
      id: 'first-stamp',
      title: 'First Stamp',
      category: 'Geographic',
      icon: '🛂',
      accent: '#10b981',
      progress: visitedUnCount,
      target: 1,
      desc: 'Log your very first visited country on the Atlas.',
      unlockDetail: `${visitedUnCount} ${visitedUnCount === 1 ? 'country' : 'countries'} stamped.`
    }),
    makeStamp({
      id: 'ten-club',
      title: 'Ten-Club Voyager',
      category: 'Geographic',
      icon: '🌍',
      accent: '#14b8a6',
      progress: visitedUnCount,
      target: 10,
      desc: 'Explore 10 or more distinct UN countries.',
      unlockDetail: `${visitedUnCount} / 10 countries explored.`
    }),
    makeStamp({
      id: 'quarter-century',
      title: '25-Country Explorer',
      category: 'Geographic',
      icon: '🧭',
      accent: '#06b6d4',
      progress: visitedUnCount,
      target: 25,
      desc: 'Cross borders into 25 different countries.',
      unlockDetail: `${visitedUnCount} / 25 countries explored.`
    }),
    makeStamp({
      id: 'half-century',
      title: '50-Nation Nomad',
      category: 'Geographic',
      icon: '🌐',
      accent: '#3b82f6',
      progress: visitedUnCount,
      target: 50,
      desc: 'Join the elite 50+ countries club.',
      unlockDetail: `${visitedUnCount} / 50 countries explored.`
    }),
    makeStamp({
      id: 'continental-drift',
      title: 'Continental Drift',
      category: 'Geographic',
      icon: '✈️',
      accent: '#8b5cf6',
      progress: visitedContinentsSet.size,
      target: 3,
      desc: 'Set foot on 3 or more inhabited continents.',
      unlockDetail: `${visitedContinentsSet.size} / 3 continents visited.`
    }),
    makeStamp({
      id: 'six-continents',
      title: 'Six-Continent Legend',
      category: 'Geographic',
      icon: '🏆',
      accent: '#f59e0b',
      progress: visitedContinentsSet.size,
      target: 6,
      desc: 'Step onto all 6 inhabited continents.',
      unlockDetail: `${visitedContinentsSet.size} / 6 continents visited.`
    }),
    makeStamp({
      id: 'hemisphere-hopper',
      title: 'Equatorial Crosser',
      category: 'Geographic',
      icon: '☀️',
      accent: '#eab308',
      progress: (hasNorth ? 1 : 0) + (hasSouth ? 1 : 0),
      target: 2,
      desc: 'Visit destinations in both the Northern and Southern hemispheres.',
      unlockDetail: hasNorth && hasSouth ? 'Both Northern & Southern hemispheres unlocked!' : 'Visit both north and south of the Equator.'
    }),
    makeStamp({
      id: 'meridian-crosser',
      title: 'Prime Meridian',
      category: 'Geographic',
      icon: '🕰️',
      accent: '#6366f1',
      progress: (hasEast ? 1 : 0) + (hasWest ? 1 : 0),
      target: 2,
      desc: 'Explore both the Eastern and Western hemispheres.',
      unlockDetail: hasEast && hasWest ? 'Both Eastern & Western hemispheres unlocked!' : 'Explore both east and west of 0° longitude.'
    }),
    makeStamp({
      id: 'island-collector',
      title: 'Island Collector',
      category: 'Geographic',
      icon: '🏝️',
      accent: '#0ea5e9',
      progress: visitedIslandNations,
      target: 3,
      desc: 'Visit 3 or more island nations across the globe.',
      unlockDetail: `${visitedIslandNations} / 3 island nations visited.`
    }),
    makeStamp({
      id: 'microstate-hunter',
      title: 'Microstate Hunter',
      category: 'Geographic',
      icon: '🏰',
      accent: '#ec4899',
      progress: visitedMicrostates,
      target: 1,
      desc: 'Visit a microstate or city-state (Singapore, Monaco, Vatican, Malta, etc.).',
      unlockDetail: `${visitedMicrostates} microstate(s) visited.`
    }),
    makeStamp({
      id: 'euro-runner',
      title: 'Euro Rail Runner',
      category: 'Regional',
      icon: '🚆',
      accent: '#3b82f6',
      progress: europeVisited,
      target: 5,
      desc: 'Explore 5 or more European countries.',
      unlockDetail: `${europeVisited} / 5 European nations visited.`
    }),
    makeStamp({
      id: 'silk-road',
      title: 'Silk Road Voyager',
      category: 'Regional',
      icon: '⛩️',
      accent: '#f43f5e',
      progress: asiaVisited,
      target: 5,
      desc: 'Discover 5 or more Asian nations.',
      unlockDetail: `${asiaVisited} / 5 Asian nations visited.`
    }),
    makeStamp({
      id: 'americas-adventurer',
      title: 'Pan-American Spirit',
      category: 'Regional',
      icon: '🗽',
      accent: '#f97316',
      progress: americasVisited,
      target: 3,
      desc: 'Visit 3 or more countries across North & South America.',
      unlockDetail: `${americasVisited} / 3 countries in the Americas visited.`
    }),
    makeStamp({
      id: 'culture-connoisseur',
      title: 'Culture Connoisseur',
      category: 'Travel DNA',
      icon: '🏛️',
      accent: '#a78bfa',
      progress: cultureVisitedCount,
      target: 10,
      desc: 'Check off 10+ visited monuments, museums, temples, or heritage sites.',
      unlockDetail: `${cultureVisitedCount} / 10 cultural sites visited.`
    }),
    makeStamp({
      id: 'culinary-trailblazer',
      title: 'Culinary Trailblazer',
      category: 'Travel DNA',
      icon: '🍜',
      accent: '#fb923c',
      progress: foodVisitedCount,
      target: 10,
      desc: 'Check off 10+ visited restaurants, cafés, or culinary hotspots.',
      unlockDetail: `${foodVisitedCount} / 10 culinary spots visited.`
    }),
    makeStamp({
      id: 'wilderness-roamer',
      title: 'Trail & Coast Roamer',
      category: 'Travel DNA',
      icon: '🥾',
      accent: '#22c55e',
      progress: natureVisitedCount,
      target: 5,
      desc: 'Visit 5+ national parks, scenic trails, beaches, or coastal spots.',
      unlockDetail: `${natureVisitedCount} / 5 outdoor spots visited.`
    }),
    makeStamp({
      id: 'master-planner',
      title: 'Master Planner',
      category: 'Mastery',
      icon: '🗺️',
      accent: '#8b5cf6',
      progress: trips.length,
      target: 5,
      desc: 'Organize 5 or more journeys in TravelBuff.',
      unlockDetail: `${trips.length} / 5 trips created.`
    }),
    makeStamp({
      id: 'ticket-archivist',
      title: 'Ticket Archivist',
      category: 'Mastery',
      icon: '🎫',
      accent: '#06b6d4',
      progress: totalReservations,
      target: 10,
      desc: 'Store 10+ flight, hotel, or transit bookings in your trip vault.',
      unlockDetail: `${totalReservations} / 10 bookings stored.`
    }),
    makeStamp({
      id: 'memory-keeper',
      title: 'Memory Keeper',
      category: 'Memories',
      icon: '📸',
      accent: '#ec4899',
      progress: linkedImmichCount,
      target: 1,
      desc: 'Link an Immich photo album to a trip or destination.',
      unlockDetail: linkedImmichCount > 0 ? `${linkedImmichCount} album link(s) active.` : 'Link an Immich album to unlock.'
    }),
    makeStamp({
      id: 'gps-pioneer',
      title: 'GPS Pioneer',
      category: 'OwnTracks',
      icon: '📡',
      accent: '#10b981',
      progress: totalDistanceRounded,
      target: 100,
      desc: 'Track 100+ km of live travel footprint with OwnTracks GPS.',
      unlockDetail: `${totalDistanceRounded} / 100 km logged via OwnTracks.`
    })
  ];

  const unlockedStampsCount = passportStamps.filter((s) => s.unlocked).length;

  return {
    filters: {
      year: yearNum,
      includeOwnTracks: Boolean(includeOwnTracks),
      availableYears: Array.from(availableYearsSet).sort((a, b) => b - a)
    },
    kpis: {
      visitedUnCount,
      totalUnCount: WORLD_ATLAS_GEO.unTotal || 195,
      worldPct: Math.round((visitedUnCount / (WORLD_ATLAS_GEO.unTotal || 195)) * 1000) / 10,
      livedCount,
      plannedCount,
      territoriesVisitedCount,
      continentsVisitedCount: visitedContinentsSet.size,
      totalContinents: 6,
      totalDistanceTrackedKm: Math.round(totalDistanceTrackedKm * 10) / 10,
      unlockedStampsCount,
      totalStampsCount: passportStamps.length
    },
    homeCountry: homeCountry ? { iso2: homeCountry.iso2, name: homeCountry.name } : null,
    countries: countriesPayload,
    locationPins,
    tripArcs,
    continentProgress,
    travelDna,
    cornersOfEarth,
    passportStamps
  };
}
