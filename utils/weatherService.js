/**
 * Zero-API-Key Open-Meteo Weather Service (TravelBuff v8.0.0)
 *
 * Provides:
 * - Live daily forecast (0–14 days away) via api.open-meteo.com (6h TTL)
 * - 5-year historical seasonal "Typical" average (> 14 days away) via archive-api.open-meteo.com (30d TTL)
 * - Actual historical recorded weather (past dates) via archive-api.open-meteo.com (30d TTL)
 * - Current + Today point weather for Home Page ambient cue & Trip Mode fallback
 *
 * Coordinates are rounded to 2 decimal places (~1.1 km) for privacy & cache deduplication.
 * All external calls use strict timeouts and fail gracefully without throwing.
 */

const FORECAST_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const ARCHIVE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const REQUEST_TIMEOUT_MS = 4500;
const MAX_CACHE_ENTRIES = 1200;

const weatherCache = new Map();

function getCache(key) {
  const entry = weatherCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    weatherCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache(key, value, ttlMs) {
  if (weatherCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = weatherCache.keys().next().value;
    if (oldestKey !== undefined) weatherCache.delete(oldestKey);
  }
  weatherCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

export function roundCoord(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100) / 100;
}

export function decodeWmoWeatherCode(code) {
  const c = Number(code);
  if (c === 0) return { label: 'Clear Sky', icon: '☀️', tone: 'clear' };
  if (c === 1) return { label: 'Mostly Clear', icon: '🌤️', tone: 'clear' };
  if (c === 2) return { label: 'Partly Cloudy', icon: '⛅', tone: 'partly-cloudy' };
  if (c === 3) return { label: 'Overcast', icon: '☁️', tone: 'cloudy' };
  if (c === 45 || c === 48) return { label: 'Foggy', icon: '🌫️', tone: 'fog' };
  if ([51, 53, 55, 56, 57].includes(c)) return { label: 'Light Drizzle', icon: '🌦️', tone: 'drizzle' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(c)) {
    return c >= 65 || c === 82
      ? { label: 'Heavy Rain', icon: '🌧️', tone: 'rain' }
      : { label: 'Rain Showers', icon: '🌧️', tone: 'rain' };
  }
  if ([71, 73, 75, 77, 85, 86].includes(c)) return { label: 'Snow', icon: '❄️', tone: 'snow' };
  if ([95, 96, 99].includes(c)) return { label: 'Thunderstorm', icon: '⛈️', tone: 'thunder' };
  return { label: 'Mild', icon: '🌤️', tone: 'partly-cloudy' };
}

function toIsoDate(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseIsoDateUtc(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function formatTimeShort(isoDateTime) {
  if (!isoDateTime || typeof isoDateTime !== 'string') return null;
  const idx = isoDateTime.indexOf('T');
  return idx !== -1 ? isoDateTime.slice(idx + 1, idx + 6) : null;
}

async function fetchJsonWithTimeout(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'TravelBuff/8.0.0' }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch current + today's forecast for a single geographic point.
 */
export async function getPointWeather(lat, lon) {
  const rLat = roundCoord(lat);
  const rLon = roundCoord(lon);
  if (rLat === null || rLon === null) return null;

  const cacheKey = `point:${rLat},${rLon}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLon}` +
    `&current=temperature_2m,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset` +
    `&timezone=auto&forecast_days=2`;

  const data = await fetchJsonWithTimeout(url);
  if (!data || (!data.current && !data.daily)) return null;

  const code = data.current?.weather_code ?? data.daily?.weather_code?.[0] ?? 1;
  const meta = decodeWmoWeatherCode(code);

  const result = {
    kind: 'live',
    date: data.daily?.time?.[0] || toIsoDate(new Date()),
    currentTempC: data.current?.temperature_2m !== undefined ? Math.round(data.current.temperature_2m) : null,
    tempMaxC: data.daily?.temperature_2m_max?.[0] !== undefined ? Math.round(data.daily.temperature_2m_max[0]) : null,
    tempMinC: data.daily?.temperature_2m_min?.[0] !== undefined ? Math.round(data.daily.temperature_2m_min[0]) : null,
    precipProbPct: data.daily?.precipitation_probability_max?.[0] ?? null,
    windKmh: data.current?.wind_speed_10m !== undefined
      ? Math.round(data.current.wind_speed_10m)
      : (data.daily?.wind_speed_10m_max?.[0] !== undefined ? Math.round(data.daily.wind_speed_10m_max[0]) : null),
    uvIndex: data.daily?.uv_index_max?.[0] !== undefined ? Math.round(data.daily.uv_index_max[0] * 10) / 10 : null,
    sunrise: formatTimeShort(data.daily?.sunrise?.[0]),
    sunset: formatTimeShort(data.daily?.sunset?.[0]),
    weatherCode: Number(code),
    label: meta.label,
    icon: meta.icon,
    tone: meta.tone,
    fetchedAt: new Date().toISOString()
  };

  setCache(cacheKey, result, FORECAST_TTL_MS);
  return result;
}

/**
 * Fetch 16-day live forecast map keyed by YYYY-MM-DD for a rounded coordinate.
 */
async function fetchLiveForecastMap(rLat, rLon) {
  const cacheKey = `forecast16:${rLat},${rLon}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLon}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset` +
    `&timezone=auto&forecast_days=16`;

  const data = await fetchJsonWithTimeout(url);
  if (!data?.daily?.time) return null;

  const byDate = {};
  const nowIso = new Date().toISOString();
  for (let i = 0; i < data.daily.time.length; i++) {
    const dateStr = data.daily.time[i];
    const code = data.daily.weather_code?.[i] ?? 1;
    const meta = decodeWmoWeatherCode(code);
    byDate[dateStr] = {
      kind: 'live',
      date: dateStr,
      tempMaxC: data.daily.temperature_2m_max?.[i] !== undefined ? Math.round(data.daily.temperature_2m_max[i]) : null,
      tempMinC: data.daily.temperature_2m_min?.[i] !== undefined ? Math.round(data.daily.temperature_2m_min[i]) : null,
      precipProbPct: data.daily.precipitation_probability_max?.[i] ?? null,
      windKmh: data.daily.wind_speed_10m_max?.[i] !== undefined ? Math.round(data.daily.wind_speed_10m_max[i]) : null,
      uvIndex: data.daily.uv_index_max?.[i] !== undefined ? Math.round(data.daily.uv_index_max[i] * 10) / 10 : null,
      sunrise: formatTimeShort(data.daily.sunrise?.[i]),
      sunset: formatTimeShort(data.daily.sunset?.[i]),
      weatherCode: Number(code),
      label: meta.label,
      icon: meta.icon,
      tone: meta.tone,
      fetchedAt: nowIso
    };
  }

  setCache(cacheKey, byDate, FORECAST_TTL_MS);
  return byDate;
}

/**
 * Fetch exact historical daily weather for a past date span.
 */
async function fetchHistoricalSpanMap(rLat, rLon, startDate, endDate) {
  const cacheKey = `hist:${rLat},${rLon}:${startDate}:${endDate}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${rLat}&longitude=${rLon}` +
    `&start_date=${startDate}&end_date=${endDate}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,sunrise,sunset` +
    `&timezone=auto`;

  const data = await fetchJsonWithTimeout(url);
  if (!data?.daily?.time) return null;

  const byDate = {};
  const nowIso = new Date().toISOString();
  for (let i = 0; i < data.daily.time.length; i++) {
    const dateStr = data.daily.time[i];
    const code = data.daily.weather_code?.[i] ?? 1;
    const meta = decodeWmoWeatherCode(code);
    const precipMm = data.daily.precipitation_sum?.[i];
    byDate[dateStr] = {
      kind: 'historical',
      date: dateStr,
      tempMaxC: data.daily.temperature_2m_max?.[i] !== undefined ? Math.round(data.daily.temperature_2m_max[i]) : null,
      tempMinC: data.daily.temperature_2m_min?.[i] !== undefined ? Math.round(data.daily.temperature_2m_min[i]) : null,
      precipProbPct: precipMm != null ? (precipMm >= 1 ? Math.min(95, Math.round(30 + precipMm * 6)) : 0) : null,
      precipMm: precipMm != null ? Math.round(precipMm * 10) / 10 : null,
      windKmh: data.daily.wind_speed_10m_max?.[i] !== undefined ? Math.round(data.daily.wind_speed_10m_max[i]) : null,
      uvIndex: null,
      sunrise: formatTimeShort(data.daily.sunrise?.[i]),
      sunset: formatTimeShort(data.daily.sunset?.[i]),
      weatherCode: Number(code),
      label: meta.label,
      icon: meta.icon,
      tone: meta.tone,
      fetchedAt: nowIso
    };
  }

  setCache(cacheKey, byDate, ARCHIVE_TTL_MS);
  return byDate;
}

/**
 * Compute 5-year historical seasonal "Typical" weather for dates > 14 days in the future.
 */
async function fetchSeasonalTypicalForDates(rLat, rLon, targetDates) {
  if (!targetDates.length) return {};
  const sorted = [...new Set(targetDates)].sort();
  const minMonthDay = sorted[0].slice(5, 10);
  const maxMonthDay = sorted[sorted.length - 1].slice(5, 10);
  const cacheKey = `typical5y:${rLat},${rLon}:${minMonthDay}:${maxMonthDay}`;
  const cached = getCache(cacheKey);
  if (cached) {
    const out = {};
    for (const d of sorted) {
      const mmdd = d.slice(5, 10);
      if (cached[mmdd]) out[d] = { ...cached[mmdd], date: d };
    }
    return out;
  }

  const today = new Date();
  const maxSafeArchiveYear = today.getUTCFullYear() - 1;
  // Query 5 consecutive completed years for the same seasonal window
  const sampleYears = [
    maxSafeArchiveYear,
    maxSafeArchiveYear - 1,
    maxSafeArchiveYear - 2,
    maxSafeArchiveYear - 3,
    maxSafeArchiveYear - 4
  ];

  // Expand window by ±2 days for smoother seasonal averaging
  const firstUtc = parseIsoDateUtc(sorted[0]);
  const lastUtc = parseIsoDateUtc(sorted[sorted.length - 1]);
  if (!firstUtc || !lastUtc) return {};

  const spanDays = Math.min(45, Math.max(0, Math.round((lastUtc - firstUtc) / 86400000)));
  const yearPromises = sampleYears.map((yr) => {
    const startRef = new Date(Date.UTC(yr, firstUtc.getUTCMonth(), firstUtc.getUTCDate() - 2));
    const endRef = new Date(Date.UTC(yr, firstUtc.getUTCMonth(), firstUtc.getUTCDate() + spanDays + 2));
    // Clamp endRef so it never exceeds 5 days ago
    const fiveDaysAgo = new Date(Date.now() - 5 * 86400000);
    if (endRef > fiveDaysAgo) return Promise.resolve(null);

    const startIso = startRef.toISOString().slice(0, 10);
    const endIso = endRef.toISOString().slice(0, 10);
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${rLat}&longitude=${rLon}` +
      `&start_date=${startIso}&end_date=${endIso}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,sunrise,sunset` +
      `&timezone=auto`;
    return fetchJsonWithTimeout(url);
  });

  const responses = await Promise.all(yearPromises);
  const bucketsByMmDd = {};

  for (const data of responses) {
    if (!data?.daily?.time) continue;
    for (let i = 0; i < data.daily.time.length; i++) {
      const mmdd = data.daily.time[i].slice(5, 10);
      if (!bucketsByMmDd[mmdd]) {
        bucketsByMmDd[mmdd] = { maxes: [], mins: [], rainyCount: 0, totalCount: 0, winds: [], codes: [], sunrises: [], sunsets: [] };
      }
      const b = bucketsByMmDd[mmdd];
      const tmax = data.daily.temperature_2m_max?.[i];
      const tmin = data.daily.temperature_2m_min?.[i];
      const precip = data.daily.precipitation_sum?.[i];
      const wind = data.daily.wind_speed_10m_max?.[i];
      const code = data.daily.weather_code?.[i];
      if (tmax != null) b.maxes.push(tmax);
      if (tmin != null) b.mins.push(tmin);
      if (wind != null) b.winds.push(wind);
      if (code != null) b.codes.push(Number(code));
      if (precip != null) {
        b.totalCount += 1;
        if (precip >= 1.0) b.rainyCount += 1;
      }
      const sr = formatTimeShort(data.daily.sunrise?.[i]);
      const ss = formatTimeShort(data.daily.sunset?.[i]);
      if (sr) b.sunrises.push(sr);
      if (ss) b.sunsets.push(ss);
    }
  }

  const mmddSummary = {};
  const nowIso = new Date().toISOString();

  for (const d of sorted) {
    const dt = parseIsoDateUtc(d);
    if (!dt) continue;
    const mmdd = d.slice(5, 10);
    // Pool ±2 calendar days around target mmdd across the 5 years (up to 25 data points)
    const maxes = [];
    const mins = [];
    const winds = [];
    const codes = [];
    let rainyCount = 0;
    let totalCount = 0;
    let sunrise = null;
    let sunset = null;

    for (let offset = -2; offset <= 2; offset++) {
      const neighbor = new Date(dt.getTime() + offset * 86400000);
      const nKey = neighbor.toISOString().slice(5, 10);
      const b = bucketsByMmDd[nKey];
      if (!b) continue;
      maxes.push(...b.maxes);
      mins.push(...b.mins);
      winds.push(...b.winds);
      codes.push(...b.codes);
      rainyCount += b.rainyCount;
      totalCount += b.totalCount;
      if (offset === 0 && b.sunrises.length) sunrise = b.sunrises[0];
      if (offset === 0 && b.sunsets.length) sunset = b.sunsets[0];
    }

    if (maxes.length === 0 && mins.length === 0) continue;

    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const precipProbPct = totalCount > 0 ? Math.round((rainyCount / totalCount) * 100) : null;

    // Pick representative median/modal WMO code
    let repCode = 2;
    if (codes.length > 0) {
      const freq = {};
      for (const c of codes) freq[c] = (freq[c] || 0) + 1;
      repCode = Number(Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0]);
    }
    const meta = decodeWmoWeatherCode(repCode);

    mmddSummary[mmdd] = {
      kind: 'typical',
      date: d,
      tempMaxC: maxes.length ? Math.round(avg(maxes)) : null,
      tempMinC: mins.length ? Math.round(avg(mins)) : null,
      precipProbPct,
      windKmh: winds.length ? Math.round(avg(winds)) : null,
      uvIndex: null,
      sunrise,
      sunset,
      weatherCode: repCode,
      label: meta.label,
      icon: meta.icon,
      tone: meta.tone,
      sampleYears: sampleYears.length,
      fetchedAt: nowIso
    };
  }

  if (Object.keys(mmddSummary).length > 0) {
    setCache(cacheKey, mmddSummary, ARCHIVE_TTL_MS);
  }

  const result = {};
  for (const d of sorted) {
    const mmdd = d.slice(5, 10);
    if (mmddSummary[mmdd]) result[d] = { ...mmddSummary[mmdd], date: d };
  }
  return result;
}

/**
 * Resolve weather for an array of trip day requests:
 *   dayRequests = [{ date: 'YYYY-MM-DD', lat: number, lon: number, locationName?: string }, ...]
 * Returns { [date]: weatherObject }
 */
export async function getTripDaysWeather(dayRequests = []) {
  if (!Array.isArray(dayRequests) || dayRequests.length === 0) return {};

  const todayUtc = parseIsoDateUtc(toIsoDate(new Date()));
  const forecastHorizonUtc = new Date(todayUtc.getTime() + 14 * 86400000);
  const archiveSafeEndUtc = new Date(todayUtc.getTime() - 2 * 86400000);

  // Group requests by rounded coordinate and temporal category (live, past, typical)
  const groups = new Map();
  for (const req of dayRequests) {
    const rLat = roundCoord(req.lat);
    const rLon = roundCoord(req.lon);
    const dt = parseIsoDateUtc(req.date);
    if (rLat === null || rLon === null || !dt) continue;

    const coordKey = `${rLat},${rLon}`;
    if (!groups.has(coordKey)) {
      groups.set(coordKey, { rLat, rLon, liveDates: [], pastDates: [], typicalDates: [], metaByDate: {} });
    }
    const g = groups.get(coordKey);
    g.metaByDate[req.date] = req.locationName || null;

    if (dt >= todayUtc && dt <= forecastHorizonUtc) {
      g.liveDates.push(req.date);
    } else if (dt > forecastHorizonUtc) {
      g.typicalDates.push(req.date);
    } else if (dt <= archiveSafeEndUtc) {
      g.pastDates.push(req.date);
    } else {
      // Yesterday / 1 day ago — try archive or fallback cleanly
      g.pastDates.push(req.date);
    }
  }

  const resultsByDate = {};

  await Promise.all(
    Array.from(groups.values()).map(async (g) => {
      const tasks = [];

      if (g.liveDates.length > 0) {
        tasks.push(
          fetchLiveForecastMap(g.rLat, g.rLon).then((map) => {
            if (!map) return;
            for (const d of g.liveDates) {
              if (map[d]) {
                resultsByDate[d] = { ...map[d], locationName: g.metaByDate[d] || null };
              }
            }
          })
        );
      }

      if (g.pastDates.length > 0) {
        const sortedPast = [...new Set(g.pastDates)].sort();
        const startD = sortedPast[0];
        const endD = sortedPast[sortedPast.length - 1];
        tasks.push(
          fetchHistoricalSpanMap(g.rLat, g.rLon, startD, endD).then((map) => {
            if (!map) return;
            for (const d of sortedPast) {
              if (map[d]) {
                resultsByDate[d] = { ...map[d], locationName: g.metaByDate[d] || null };
              }
            }
          })
        );
      }

      if (g.typicalDates.length > 0) {
        tasks.push(
          fetchSeasonalTypicalForDates(g.rLat, g.rLon, g.typicalDates).then((map) => {
            if (!map) return;
            for (const d of g.typicalDates) {
              if (map[d]) {
                resultsByDate[d] = { ...map[d], locationName: g.metaByDate[d] || null };
              }
            }
          })
        );
      }

      await Promise.all(tasks);
    })
  );

  return resultsByDate;
}

export function clearWeatherCache() {
  weatherCache.clear();
}
