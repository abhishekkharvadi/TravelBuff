import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localAtlasGeoPath = path.join(__dirname, 'worldAtlasGeo.json');
const atlasGeoPath = fs.existsSync(localAtlasGeoPath)
  ? localAtlasGeoPath
  : path.join(__dirname, '..', 'src', 'data', 'worldAtlasGeo.json');
export const WORLD_ATLAS_GEO = JSON.parse(fs.readFileSync(atlasGeoPath, 'utf8'));

// Natural Earth I projection matching build_world_atlas.mjs
const A0 = 0.8707;
const A1 = -0.131979;
const A2 = -0.013791;
const A3 = 0.003971;
const A4 = -0.001529;
const B0 = 1.007226;
const B1 = 0.015085;
const B2 = -0.044475;
const B3 = 0.028874;
const B4 = -0.005916;

export function projectNaturalEarth(lonDeg, latDeg) {
  const clampedLat = Math.max(-60, Math.min(84, Number(latDeg) || 0));
  const lam = ((Number(lonDeg) || 0) * Math.PI) / 180;
  const phi = (clampedLat * Math.PI) / 180;
  const phi2 = phi * phi;
  const phi4 = phi2 * phi2;

  const rx = lam * (A0 + phi2 * (A1 + phi2 * (A2 + phi4 * (A3 + phi2 * A4))));
  const ry = phi * (B0 + phi2 * (B1 + phi4 * (B2 + phi2 * (B3 + phi2 * B4))));

  const x = ((rx + 2.7354) / 5.4708) * 980 + 10;
  const y = ((1.405 - ry) / 2.465) * 484 + 8;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

export function iso2ToFlagEmoji(iso2) {
  if (!iso2 || typeof iso2 !== 'string' || iso2.length !== 2) return '🌍';
  const upper = iso2.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return '🌍';
  return String.fromCodePoint(
    0x1f1e6 + (upper.charCodeAt(0) - 65),
    0x1f1e6 + (upper.charCodeAt(1) - 65)
  );
}

export function normalizeCountryKey(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const ALL_ATLAS_COUNTRIES = [
  ...WORLD_ATLAS_GEO.countries,
  ...WORLD_ATLAS_GEO.microstates
];

export const COUNTRY_BY_ISO2 = new Map();
const LOOKUP_INDEX = new Map();

for (const c of ALL_ATLAS_COUNTRIES) {
  COUNTRY_BY_ISO2.set(c.iso2, c);
  LOOKUP_INDEX.set(c.iso2.toLowerCase(), c.iso2);
  if (c.iso3) LOOKUP_INDEX.set(c.iso3.toLowerCase(), c.iso2);
  LOOKUP_INDEX.set(normalizeCountryKey(c.name), c.iso2);
}

const COUNTRY_ALIASES = {
  usa: 'US',
  'u s a': 'US',
  'u s': 'US',
  'united states': 'US',
  'united states of america': 'US',
  america: 'US',
  uk: 'GB',
  'u k': 'GB',
  'united kingdom': 'GB',
  'great britain': 'GB',
  britain: 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  'northern ireland': 'GB',
  uae: 'AE',
  'u a e': 'AE',
  'united arab emirates': 'AE',
  dubai: 'AE',
  'abu dhabi': 'AE',
  turkiye: 'TR',
  turkey: 'TR',
  'republic of turkey': 'TR',
  'south korea': 'KR',
  korea: 'KR',
  'republic of korea': 'KR',
  rok: 'KR',
  'north korea': 'KP',
  dprk: 'KP',
  'czech republic': 'CZ',
  czechia: 'CZ',
  holland: 'NL',
  'the netherlands': 'NL',
  netherlands: 'NL',
  russia: 'RU',
  'russian federation': 'RU',
  china: 'CN',
  prc: 'CN',
  'peoples republic of china': 'CN',
  'viet nam': 'VN',
  vietnam: 'VN',
  burma: 'MM',
  myanmar: 'MM',
  'cape verde': 'CV',
  'cabo verde': 'CV',
  'ivory coast': 'CI',
  'cote d ivoire': 'CI',
  'cote divoire': 'CI',
  swaziland: 'SZ',
  eswatini: 'SZ',
  macedonia: 'MK',
  'north macedonia': 'MK',
  bosnia: 'BA',
  'bosnia and herzegovina': 'BA',
  trinidad: 'TT',
  'trinidad and tobago': 'TT',
  antigua: 'AG',
  'antigua and barbuda': 'AG',
  'st lucia': 'LC',
  'saint lucia': 'LC',
  'st kitts': 'KN',
  'saint kitts and nevis': 'KN',
  'st vincent': 'VC',
  'saint vincent and the grenadines': 'VC',
  'sao tome': 'ST',
  'sao tome and principe': 'ST',
  vatican: 'VA',
  'holy see': 'VA',
  'vatican city': 'VA',
  'republic of congo': 'CG',
  'congo brazzaville': 'CG',
  drc: 'CD',
  'dr congo': 'CD',
  'democratic republic of the congo': 'CD',
  'democratic republic of congo': 'CD',
  'congo kinshasa': 'CD',
  'east timor': 'TL',
  'timor leste': 'TL',
  taiwan: 'TW',
  'chinese taipei': 'TW',
  'hong kong': 'HK',
  'hong kong sar': 'HK',
  macau: 'MO',
  macao: 'MO',
  palestine: 'PS',
  'state of palestine': 'PS',
  kosovo: 'XK',
  'puerto rico': 'PR',
  greenland: 'GL',
  'new zealand': 'NZ',
  aotearoa: 'NZ',
  deutschland: 'DE',
  espana: 'ES',
  italia: 'IT',
  nippon: 'JP',
  nihon: 'JP',
  bharat: 'IN',
  suisse: 'CH',
  schweiz: 'CH',
  svizzera: 'CH',
  osterreich: 'AT',
  sverige: 'SE',
  norge: 'NO',
  danmark: 'DK',
  suomi: 'FI',
  polska: 'PL',
  ellada: 'GR',
  hellas: 'GR',
  brasil: 'BR',
  mejico: 'MX',
  belgie: 'BE',
  belgique: 'BE',
  eire: 'IE',
  hrvatska: 'HR',
  srbija: 'RS',
  magyarorszag: 'HU',
  maroc: 'MA',
  rsa: 'ZA',
  'the bahamas': 'BS',
  'the gambia': 'GM',
  'the philippines': 'PH',
  'solomon islands': 'SB',
  'papua new guinea': 'PG',
  'sri lanka': 'LK',
  'costa rica': 'CR',
  'dominican republic': 'DO',
  'el salvador': 'SV',
  'saudi arabia': 'SA',
  'south africa': 'ZA',
  'south sudan': 'SS',
  'central african republic': 'CF',
  'equatorial guinea': 'GQ',
  'burkina faso': 'BF',
  'sierra leone': 'SL',
  'western sahara': 'EH',
  'new caledonia': 'NC',
  'falkland islands': 'FK',
  'cayman islands': 'KY',
  'french polynesia': 'PF',
  curacao: 'CW',
  singapore: 'SG',
  maldives: 'MV',
  mauritius: 'MU',
  seychelles: 'SC',
  monaco: 'MC',
  malta: 'MT',
  bahrain: 'BH',
  andorra: 'AD',
  liechtenstein: 'LI',
  'san marino': 'SM',
  barbados: 'BB',
  gibraltar: 'GI',
  bermuda: 'BM'
};

for (const [alias, iso2] of Object.entries(COUNTRY_ALIASES)) {
  if (COUNTRY_BY_ISO2.has(iso2)) {
    LOOKUP_INDEX.set(normalizeCountryKey(alias), iso2);
  }
}

export function resolveCountryName(rawName) {
  if (!rawName || typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;

  // Direct lookup
  const key = normalizeCountryKey(trimmed);
  if (LOOKUP_INDEX.has(key)) {
    return COUNTRY_BY_ISO2.get(LOOKUP_INDEX.get(key)) || null;
  }

  // Handle comma-delimited strings like "Kyoto, Japan" or "Paris, Île-de-France, France"
  if (trimmed.includes(',')) {
    const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      const partKey = normalizeCountryKey(parts[i]);
      if (LOOKUP_INDEX.has(partKey)) {
        return COUNTRY_BY_ISO2.get(LOOKUP_INDEX.get(partKey)) || null;
      }
    }
  }

  return null;
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Microstate tight proximity radii (degrees) so city-states resolve accurately instead of neighboring nations
const MICROSTATE_RADII = {
  VA: 0.03,
  MC: 0.05,
  GI: 0.06,
  SM: 0.08,
  LI: 0.12,
  AD: 0.16,
  SG: 0.24,
  HK: 0.26,
  MO: 0.12,
  BH: 0.28,
  MT: 0.30,
  MV: 1.5,
  SC: 0.8,
  MU: 0.45,
  BB: 0.35
};

export function resolveCountryFromCoords(lat, lon) {
  const numLat = Number(lat);
  const numLon = Number(lon);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) return null;
  if (numLat === 0 && numLon === 0) return null;

  // 1. Check tight microstate / city-state envelopes first
  let closestMicro = null;
  let closestMicroDist = Infinity;
  for (const m of WORLD_ATLAS_GEO.microstates) {
    const radius = MICROSTATE_RADII[m.iso2] || 0.32;
    const dLat = numLat - m.centroid[1];
    const dLon = numLon - m.centroid[0];
    const dist = Math.hypot(dLat, dLon);
    if (dist <= radius && dist < closestMicroDist) {
      closestMicroDist = dist;
      closestMicro = m;
    }
  }
  if (closestMicro) return closestMicro;

  // 2. Exact ray-cast point-in-polygon with bounding box pre-filter
  for (const c of WORLD_ATLAS_GEO.countries) {
    const [minLon, minLat, maxLon, maxLat] = c.bbox;
    if (numLon < minLon || numLon > maxLon || numLat < minLat || numLat > maxLat) continue;
    for (const ring of c.rings) {
      if (pointInRing(numLon, numLat, ring)) return c;
    }
  }

  // 3. Coastal / small-island tolerance fallback (<= 0.45 deg ~50 km from a simplified 110m vertex)
  let bestCountry = null;
  let bestDistSq = 0.45 * 0.45;
  for (const c of WORLD_ATLAS_GEO.countries) {
    const [minLon, minLat, maxLon, maxLat] = c.bbox;
    if (
      numLon < minLon - 0.5 ||
      numLon > maxLon + 0.5 ||
      numLat < minLat - 0.5 ||
      numLat > maxLat + 0.5
    ) {
      continue;
    }
    for (const ring of c.rings) {
      for (let i = 0; i < ring.length; i++) {
        const dx = numLon - ring[i][0];
        const dy = numLat - ring[i][1];
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestCountry = c;
        }
      }
    }
  }

  return bestCountry;
}

export function resolveCountry({ country, state, name, latitude, longitude } = {}) {
  const fromCountry = resolveCountryName(country);
  if (fromCountry) return fromCountry;

  const fromCoords = resolveCountryFromCoords(latitude, longitude);
  if (fromCoords) return fromCoords;

  // Last resort: check if the location name itself is a country name (e.g., "Japan", "Iceland")
  const fromName = resolveCountryName(name);
  if (fromName) return fromName;

  const fromState = resolveCountryName(state);
  if (fromState) return fromState;

  return null;
}

export function getCountryByIso2(iso2) {
  if (!iso2 || typeof iso2 !== 'string') return null;
  return COUNTRY_BY_ISO2.get(iso2.trim().toUpperCase()) || null;
}
