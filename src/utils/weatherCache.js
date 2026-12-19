/**
 * TravelBuff v8.0.0 — Client Weather Cache & Formatting Utility
 *
 * Caches Open-Meteo trip & point weather responses in localStorage so
 * Trip Planning and offline Trip Mode display weather instantaneously
 * even without server connectivity.
 */

const TRIP_WX_PREFIX = 'tb_wx_trip_v1_';
const POINT_WX_PREFIX = 'tb_wx_point_v1_';
const LIVE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const TYPICAL_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function getWeatherPrefs() {
  try {
    const enabledRaw = localStorage.getItem('tb_weather_enabled');
    const unitRaw = localStorage.getItem('tb_temp_unit');
    return {
      enabled: enabledRaw === null ? true : enabledRaw !== '0' && enabledRaw !== 'false',
      unit: unitRaw === 'F' ? 'F' : 'C'
    };
  } catch {
    return { enabled: true, unit: 'C' };
  }
}

export function setWeatherPrefs({ enabled, unit }) {
  try {
    const prev = getWeatherPrefs();
    const nextEnabled = enabled !== undefined ? Boolean(enabled) : prev.enabled;
    const nextUnit = unit !== undefined ? (unit === 'F' ? 'F' : 'C') : prev.unit;
    if (enabled !== undefined) {
      localStorage.setItem('tb_weather_enabled', nextEnabled ? '1' : '0');
    }
    if (unit !== undefined) {
      localStorage.setItem('tb_temp_unit', nextUnit);
    }
    if (nextEnabled !== prev.enabled || nextUnit !== prev.unit) {
      window.dispatchEvent(new CustomEvent('tb_weather_prefs_changed', { detail: { enabled: nextEnabled, unit: nextUnit } }));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function convertTemp(tempC, unit = 'C') {
  if (tempC === null || tempC === undefined || Number.isNaN(Number(tempC))) return null;
  const c = Number(tempC);
  if (unit === 'F') return Math.round((c * 9) / 5 + 32);
  return Math.round(c);
}

export function formatTempRange(wx, unit = 'C') {
  if (!wx) return '';
  const hi = convertTemp(wx.tempMaxC, unit);
  const lo = convertTemp(wx.tempMinC, unit);
  const suffix = unit === 'F' ? '°F' : '°';
  if (hi !== null && lo !== null) {
    return `${hi}°/${lo}${suffix}`;
  }
  if (hi !== null) return `${hi}${suffix}`;
  const cur = convertTemp(wx.currentTempC, unit);
  return cur !== null ? `${cur}${suffix}` : '';
}

export function formatSingleTemp(tempC, unit = 'C') {
  const v = convertTemp(tempC, unit);
  if (v === null) return '';
  return `${v}°${unit === 'F' ? 'F' : 'C'}`;
}

export function readCachedTripWeather(tripId) {
  if (!tripId) return null;
  try {
    const raw = localStorage.getItem(`${TRIP_WX_PREFIX}${tripId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.days) return null;
    const ageMs = Date.now() - (parsed.cachedAt || 0);
    return {
      ...parsed,
      ageMs,
      isStale: ageMs > LIVE_TTL_MS
    };
  } catch {
    return null;
  }
}

export function writeCachedTripWeather(tripId, days) {
  if (!tripId || !days || typeof days !== 'object') return;
  try {
    const payload = {
      tripId,
      days,
      cachedAt: Date.now()
    };
    localStorage.setItem(`${TRIP_WX_PREFIX}${tripId}`, JSON.stringify(payload));
  } catch {
    // ignore quota limits
  }
}

export function readCachedPointWeather(lat, lon) {
  const rLat = Math.round(Number(lat) * 100) / 100;
  const rLon = Math.round(Number(lon) * 100) / 100;
  if (!Number.isFinite(rLat) || !Number.isFinite(rLon)) return null;
  try {
    const raw = localStorage.getItem(`${POINT_WX_PREFIX}${rLat}_${rLon}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const ageMs = Date.now() - (parsed.cachedAt || 0);
    return {
      ...parsed,
      ageMs,
      isStale: ageMs > LIVE_TTL_MS
    };
  } catch {
    return null;
  }
}

export function writeCachedPointWeather(lat, lon, weather) {
  const rLat = Math.round(Number(lat) * 100) / 100;
  const rLon = Math.round(Number(lon) * 100) / 100;
  if (!Number.isFinite(rLat) || !Number.isFinite(rLon) || !weather) return;
  try {
    localStorage.setItem(
      `${POINT_WX_PREFIX}${rLat}_${rLon}`,
      JSON.stringify({ weather, cachedAt: Date.now() })
    );
  } catch {
    // ignore quota limits
  }
}

/**
 * Fetch trip weather with cache-first instant hydration and graceful offline fallback.
 */
export async function loadTripWeather(tripId, token, { force = false } = {}) {
  const prefs = getWeatherPrefs();
  if (!prefs.enabled || !tripId) {
    return { enabled: false, unit: prefs.unit, days: {}, fromCache: false, isStale: false };
  }

  const cached = readCachedTripWeather(tripId);
  const allTypical =
    cached?.days &&
    Object.values(cached.days).length > 0 &&
    Object.values(cached.days).every((d) => d.kind === 'typical' || d.kind === 'historical');

  const cacheFresh =
    cached &&
    Object.keys(cached.days || {}).length > 0 &&
    !force &&
    (allTypical ? cached.ageMs < TYPICAL_TTL_MS : cached.ageMs < LIVE_TTL_MS);

  if (cacheFresh) {
    return {
      enabled: true,
      unit: prefs.unit,
      days: cached.days,
      fromCache: true,
      isStale: false,
      cachedAt: cached.cachedAt
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      enabled: true,
      unit: prefs.unit,
      days: cached?.days || {},
      fromCache: Boolean(cached),
      isStale: Boolean(cached?.isStale),
      cachedAt: cached?.cachedAt || null
    };
  }

  try {
    const res = await fetch(`/api/weather/trip/${encodeURIComponent(tripId)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (data.enabled === false) {
      return { enabled: false, unit: data.tempUnit || prefs.unit, days: {}, fromCache: false, isStale: false };
    }
    const days = data.days || {};
    if (Object.keys(days).length > 0) {
      writeCachedTripWeather(tripId, days);
    }
    return {
      enabled: true,
      unit: data.tempUnit || prefs.unit,
      days: Object.keys(days).length > 0 ? days : (cached?.days || {}),
      fromCache: Object.keys(days).length === 0 && Boolean(cached),
      isStale: Object.keys(days).length === 0 && Boolean(cached?.isStale),
      cachedAt: Object.keys(days).length > 0 ? Date.now() : (cached?.cachedAt || null)
    };
  } catch {
    return {
      enabled: true,
      unit: prefs.unit,
      days: cached?.days || {},
      fromCache: Boolean(cached),
      isStale: Boolean(cached?.isStale),
      cachedAt: cached?.cachedAt || null
    };
  }
}

export async function loadPointWeather(lat, lon, token) {
  const prefs = getWeatherPrefs();
  if (!prefs.enabled || lat == null || lon == null) {
    return { enabled: false, unit: prefs.unit, weather: null, fromCache: false, isStale: false };
  }

  const cached = readCachedPointWeather(lat, lon);
  if (cached && !cached.isStale) {
    return { enabled: true, unit: prefs.unit, weather: cached.weather, fromCache: true, isStale: false, cachedAt: cached.cachedAt };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      enabled: true,
      unit: prefs.unit,
      weather: cached?.weather || null,
      fromCache: Boolean(cached),
      isStale: Boolean(cached?.isStale),
      cachedAt: cached?.cachedAt || null
    };
  }

  try {
    const res = await fetch(`/api/weather/point?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.weather) {
      writeCachedPointWeather(lat, lon, data.weather);
    }
    return {
      enabled: data.enabled !== false,
      unit: data.tempUnit || prefs.unit,
      weather: data.weather || cached?.weather || null,
      fromCache: !data.weather && Boolean(cached),
      isStale: !data.weather && Boolean(cached?.isStale),
      cachedAt: data.weather ? Date.now() : (cached?.cachedAt || null)
    };
  } catch {
    return {
      enabled: true,
      unit: prefs.unit,
      weather: cached?.weather || null,
      fromCache: Boolean(cached),
      isStale: Boolean(cached?.isStale),
      cachedAt: cached?.cachedAt || null
    };
  }
}

export function formatCachedAgeShort(cachedAt) {
  if (!cachedAt) return '';
  const mins = Math.max(1, Math.round((Date.now() - cachedAt) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}
