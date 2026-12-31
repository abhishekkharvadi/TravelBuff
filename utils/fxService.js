/**
 * Zero-API-Key Live Currency Exchange Rate Service (TravelBuff v8.3.0).
 *
 * - Primary source: Frankfurter / ECB (`https://api.frankfurter.dev/v1/latest`) for 31 major ECB currencies.
 * - Automatic fallback: Open ExchangeRate-API (`https://open.er-api.com/v6/latest/<BASE>`) for 160+ world currencies
 *   (e.g., AED, VND, TWD, LKR, MAD, MVR, QAR, SAR, NPR, COP, PEN, CLP) when base or target is not published by ECB.
 * - In-memory 12-hour TTL cache keyed by `(provider, base)`.
 * - Inverts provider `1 BASE = X FOREIGN` rates into TravelBuff's `1 FOREIGN = rate BASE` model.
 */

export const FX_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const FX_FETCH_TIMEOUT_MS = 8000;

export const ECB_CURRENCIES = new Set([
  'AUD', 'BGN', 'BRL', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'EUR', 'GBP',
  'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY', 'KRW', 'MXN', 'MYR',
  'NOK', 'NZD', 'PHP', 'PLN', 'RON', 'SEK', 'SGD', 'THB', 'TRY', 'USD',
  'ZAR'
]);

const fxCache = new Map();

export function clearFxCache() {
  fxCache.clear();
}

export function normalizeCurrencyCode(code) {
  const cleaned = String(code || '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(cleaned) ? cleaned : null;
}

/**
 * Rounds inverted FX rate cleanly without losing precision on low-unit currencies
 * (e.g., JPY ~ 0.006435, VND ~ 0.0000394) while keeping >= 1 rates readable (e.g., 1.087).
 */
export function roundFxRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num >= 1) {
    return Number(num.toFixed(4));
  }
  return Number(num.toPrecision(6));
}

/**
 * Converts provider `1 BASE = X FOREIGN` rates into TravelBuff's `1 FOREIGN = (1 / X) BASE`.
 */
export function invertRatesToBase(rawRates = {}, baseCurrency = 'USD', requestedSymbols = null) {
  const base = normalizeCurrencyCode(baseCurrency) || 'USD';
  const targetList = Array.isArray(requestedSymbols) && requestedSymbols.length > 0
    ? requestedSymbols.map(normalizeCurrencyCode).filter(Boolean)
    : Object.keys(rawRates || {}).map(normalizeCurrencyCode).filter(Boolean);

  const ratesToBase = {};
  const unsupported = [];

  for (const sym of new Set(targetList)) {
    if (sym === base) {
      ratesToBase[sym] = 1;
      continue;
    }
    const rawVal = Number(rawRates?.[sym]);
    if (!Number.isFinite(rawVal) || rawVal <= 0) {
      unsupported.push(sym);
      continue;
    }
    const inverted = roundFxRate(1 / rawVal);
    if (inverted !== null) {
      ratesToBase[sym] = inverted;
    } else {
      unsupported.push(sym);
    }
  }

  return { ratesToBase, unsupported };
}

function readCache(provider, base, nowMs = Date.now()) {
  const key = `${provider}:${base}`;
  const entry = fxCache.get(key);
  if (!entry) return null;
  if (nowMs >= entry.expiresAt) {
    fxCache.delete(key);
    return null;
  }
  return entry;
}

function writeCache(provider, base, payload, nowMs = Date.now()) {
  const key = `${provider}:${base}`;
  if (fxCache.size >= 200) {
    const oldest = fxCache.keys().next().value;
    if (oldest !== undefined) fxCache.delete(oldest);
  }
  fxCache.set(key, {
    ...payload,
    cachedAt: nowMs,
    expiresAt: nowMs + FX_CACHE_TTL_MS
  });
}

async function fetchJsonWithTimeout(url, fetchImpl = fetch, timeoutMs = FX_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TravelBuff/8.3.0'
      }
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function loadFrankfurterBase(base, fetchImpl, nowMs) {
  const cached = readCache('ecb', base, nowMs);
  if (cached) {
    return { ...cached, cached: true };
  }
  const url = `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`;
  const data = await fetchJsonWithTimeout(url, fetchImpl);
  if (!data || !data.rates || typeof data.rates !== 'object') {
    throw new Error('Invalid Frankfurter response');
  }
  const payload = {
    provider: 'ecb',
    source: 'ECB (Frankfurter)',
    date: String(data.date || new Date(nowMs).toISOString().slice(0, 10)),
    rawRates: data.rates
  };
  writeCache('ecb', base, payload, nowMs);
  return { ...payload, cached: false };
}

async function loadOpenErApiBase(base, fetchImpl, nowMs) {
  const cached = readCache('erapi', base, nowMs);
  if (cached) {
    return { ...cached, cached: true };
  }
  const url = `https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`;
  const data = await fetchJsonWithTimeout(url, fetchImpl);
  if (!data || data.result !== 'success' || !data.rates || typeof data.rates !== 'object') {
    const err = new Error(data?.['error-type'] || 'Unsupported currency on Open ExchangeRate-API');
    err.code = 'UNSUPPORTED_BASE';
    throw err;
  }
  let dateIso = new Date(nowMs).toISOString().slice(0, 10);
  if (Number.isFinite(Number(data.time_last_update_unix))) {
    dateIso = new Date(Number(data.time_last_update_unix) * 1000).toISOString().slice(0, 10);
  }
  const payload = {
    provider: 'erapi',
    source: 'ExchangeRate-API',
    date: dateIso,
    rawRates: data.rates
  };
  writeCache('erapi', base, payload, nowMs);
  return { ...payload, cached: false };
}

/**
 * Fetches live FX rates converted to TravelBuff's `1 FOREIGN = rate BASE` convention.
 * Uses Frankfurter/ECB first for ECB currencies, and transparently falls back to
 * Open ExchangeRate-API for non-ECB base or target currencies.
 */
export async function fetchLiveFxRates({
  base = 'USD',
  symbols = null,
  fetchImpl = fetch,
  nowMs = Date.now()
} = {}) {
  const normBase = normalizeCurrencyCode(base);
  if (!normBase) {
    const err = new Error('Invalid base currency code.');
    err.statusCode = 400;
    throw err;
  }

  const parsedSymbols = Array.isArray(symbols)
    ? symbols.map(normalizeCurrencyCode).filter(Boolean)
    : typeof symbols === 'string' && symbols.trim()
    ? symbols.split(',').map(normalizeCurrencyCode).filter(Boolean)
    : [];

  const uniqueSymbols = Array.from(new Set(parsedSymbols)).filter((s) => s !== normBase);
  const fetchedAt = new Date(nowMs).toISOString();

  const baseIsEcb = ECB_CURRENCIES.has(normBase);
  const ecbTargets = uniqueSymbols.length > 0
    ? uniqueSymbols.filter((s) => ECB_CURRENCIES.has(s))
    : [];
  const nonEcbTargets = uniqueSymbols.length > 0
    ? uniqueSymbols.filter((s) => !ECB_CURRENCIES.has(s))
    : [];

  const ratesToBase = {};
  const sourceByCurrency = {};
  const dateByCurrency = {};
  let unsupportedSet = new Set();
  let primaryDate = new Date(nowMs).toISOString().slice(0, 10);
  let primarySource = 'ECB (Frankfurter)';
  let allCached = true;
  let anyProviderSucceeded = false;

  // 1. Primary: Frankfurter / ECB when base is ECB and we want ECB targets (or all targets)
  const shouldQueryEcb = baseIsEcb && (uniqueSymbols.length === 0 || ecbTargets.length > 0);
  if (shouldQueryEcb) {
    try {
      const ecbRes = await loadFrankfurterBase(normBase, fetchImpl, nowMs);
      anyProviderSucceeded = true;
      allCached = allCached && ecbRes.cached;
      primaryDate = ecbRes.date;
      primarySource = ecbRes.source;

      const { ratesToBase: ecbInv, unsupported } = invertRatesToBase(
        ecbRes.rawRates,
        normBase,
        uniqueSymbols.length > 0 ? ecbTargets : null
      );
      for (const [cur, rate] of Object.entries(ecbInv)) {
        ratesToBase[cur] = rate;
        sourceByCurrency[cur] = ecbRes.source;
        dateByCurrency[cur] = ecbRes.date;
      }
      for (const sym of unsupported) {
        unsupportedSet.add(sym);
      }
    } catch (_) {
      // Fall through to Open ExchangeRate-API fallback below
      for (const sym of ecbTargets) {
        unsupportedSet.add(sym);
      }
    }
  }

  // 2. Fallback: Open ExchangeRate-API for non-ECB base, non-ECB targets, or if ECB failed
  const remainingTargets = uniqueSymbols.length > 0
    ? uniqueSymbols.filter((s) => ratesToBase[s] === undefined)
    : !anyProviderSucceeded
    ? []
    : null;

  const needFallback =
    !baseIsEcb ||
    !anyProviderSucceeded ||
    (Array.isArray(remainingTargets) && remainingTargets.length > 0);

  if (needFallback) {
    try {
      const erRes = await loadOpenErApiBase(normBase, fetchImpl, nowMs);
      anyProviderSucceeded = true;
      allCached = allCached && erRes.cached;
      if (!shouldQueryEcb || Object.keys(ratesToBase).length === 0) {
        primaryDate = erRes.date;
        primarySource = erRes.source;
      }
      const querySymbols = uniqueSymbols.length > 0 ? remainingTargets : null;
      const { ratesToBase: erInv, unsupported } = invertRatesToBase(
        erRes.rawRates,
        normBase,
        querySymbols
      );
      for (const [cur, rate] of Object.entries(erInv)) {
        ratesToBase[cur] = rate;
        sourceByCurrency[cur] = erRes.source;
        dateByCurrency[cur] = erRes.date;
        unsupportedSet.delete(cur);
      }
      for (const sym of unsupported) {
        if (ratesToBase[sym] === undefined) {
          unsupportedSet.add(sym);
        }
      }
    } catch (erErr) {
      if (!anyProviderSucceeded) {
        const err = new Error(
          erErr?.code === 'UNSUPPORTED_BASE'
            ? `Live FX rates are not available for base currency ${normBase}. You can still enter rates manually.`
            : 'Unable to reach live FX rate providers right now. You can enter rates manually.'
        );
        err.statusCode = erErr?.code === 'UNSUPPORTED_BASE' ? 422 : 503;
        throw err;
      }
      // If ECB already succeeded for some currencies, keep remaining as unsupported
      for (const sym of nonEcbTargets) {
        if (ratesToBase[sym] === undefined) unsupportedSet.add(sym);
      }
    }
  }

  return {
    base: normBase,
    date: primaryDate,
    fetchedAt,
    source: primarySource,
    cached: allCached,
    rates: ratesToBase,
    ratesToBase,
    sourceByCurrency,
    dateByCurrency,
    unsupported: Array.from(unsupportedSet).sort()
  };
}
