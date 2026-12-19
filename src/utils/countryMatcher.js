import worldAtlasGeo from '../data/worldAtlasGeo.json';

export const WORLD_ATLAS_GEO = worldAtlasGeo;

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
  'south korea': 'KR',
  korea: 'KR',
  'republic of korea': 'KR',
  'north korea': 'KP',
  'czech republic': 'CZ',
  czechia: 'CZ',
  holland: 'NL',
  'the netherlands': 'NL',
  russia: 'RU',
  'russian federation': 'RU',
  china: 'CN',
  'peoples republic of china': 'CN',
  'viet nam': 'VN',
  burma: 'MM',
  'cape verde': 'CV',
  'ivory coast': 'CI',
  swaziland: 'SZ',
  macedonia: 'MK',
  bosnia: 'BA',
  trinidad: 'TT',
  vatican: 'VA',
  'holy see': 'VA',
  drc: 'CD',
  'east timor': 'TL',
  'hong kong': 'HK',
  macau: 'MO',
  macao: 'MO',
  palestine: 'PS',
  kosovo: 'XK',
  'puerto rico': 'PR',
  greenland: 'GL',
  deutschland: 'DE',
  espana: 'ES',
  italia: 'IT',
  nippon: 'JP',
  bharat: 'IN',
  suisse: 'CH',
  schweiz: 'CH',
  osterreich: 'AT',
  brasil: 'BR',
  singapore: 'SG',
  maldives: 'MV',
  mauritius: 'MU',
  seychelles: 'SC'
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
  const key = normalizeCountryKey(trimmed);
  if (LOOKUP_INDEX.has(key)) {
    return COUNTRY_BY_ISO2.get(LOOKUP_INDEX.get(key)) || null;
  }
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

export function getCountryByIso2(iso2) {
  if (!iso2 || typeof iso2 !== 'string') return null;
  return COUNTRY_BY_ISO2.get(iso2.trim().toUpperCase()) || null;
}
