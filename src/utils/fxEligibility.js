/**
 * Client-side Live FX Eligibility & Historical Metadata Helper (TravelBuff v8.3.0).
 *
 * Enforces strict visibility rules:
 * - Live FX Refresh is ONLY shown when:
 *   1. Trip is editable (!isReadOnlyTrip)
 *   2. Trip is an International trip (isInternational === true)
 *   3. Trip is NOT marked Completed (visited !== 1) AND NOT past its End Date
 *   4. Both baseCurrency and at least one relevant target currency are covered by v8.3.0
 * - Once Completed or past End Date, the refresh control is hidden while the last fetched
 *   rate number and exact fetch date/time remain visible.
 */

export const COVERED_FX_CURRENCIES = new Set([
  'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
  'BAM', 'BBD', 'BDT', 'BGN', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BRL',
  'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CLP', 'CNY',
  'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK', 'DOP', 'DZD', 'EGP',
  'ERN', 'ETB', 'EUR', 'FJD', 'FKP', 'FOK', 'GBP', 'GEL', 'GGP', 'GHS',
  'GIP', 'GMD', 'GNF', 'GTQ', 'GYD', 'HKD', 'HNL', 'HRK', 'HTG', 'HUF',
  'IDR', 'ILS', 'IMP', 'INR', 'IQD', 'IRR', 'ISK', 'JEP', 'JMD', 'JOD',
  'JPY', 'KES', 'KGS', 'KHR', 'KID', 'KMF', 'KRW', 'KWD', 'KYD', 'KZT',
  'LAK', 'LBP', 'LKR', 'LRD', 'LSL', 'LYD', 'MAD', 'MDL', 'MGA', 'MKD',
  'MMK', 'MNT', 'MOP', 'MRU', 'MUR', 'MVR', 'MWK', 'MXN', 'MYR', 'MZN',
  'NAD', 'NGN', 'NIO', 'NOK', 'NPR', 'NZD', 'OMR', 'PAB', 'PEN', 'PGK',
  'PHP', 'PKR', 'PLN', 'PYG', 'QAR', 'RON', 'RSD', 'RUB', 'RWF', 'SAR',
  'SBD', 'SCR', 'SDG', 'SEK', 'SGD', 'SHP', 'SLE', 'SLL', 'SOS', 'SRD',
  'SSP', 'STN', 'SYP', 'SZL', 'THB', 'TJS', 'TMT', 'TND', 'TOP', 'TRY',
  'TTD', 'TVD', 'TWD', 'TZS', 'UAH', 'UGX', 'USD', 'UYU', 'UZS', 'VES',
  'VND', 'VUV', 'WST', 'XAF', 'XCD', 'XDR', 'XOF', 'XPF', 'YER', 'ZAR',
  'ZMW', 'ZWL'
]);

export function normalizeIsoCurrency(code) {
  const s = String(code || '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(s) ? s : '';
}

export function isFxCurrencyCovered(code) {
  const norm = normalizeIsoCurrency(code);
  return Boolean(norm && COVERED_FX_CURRENCIES.has(norm));
}

function addDaysToIsoDate(isoDate, deltaDays) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return d.toISOString().slice(0, 10);
}

export function getLocalTodayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveTripEffectiveEndIso(trip) {
  if (!trip) return null;
  const endRaw = trip.end_date && /^\d{4}-\d{2}-\d{2}/.test(String(trip.end_date))
    ? String(trip.end_date).slice(0, 10)
    : null;
  if (endRaw) return endRaw;

  const startRaw = trip.start_date && /^\d{4}-\d{2}-\d{2}/.test(String(trip.start_date))
    ? String(trip.start_date).slice(0, 10)
    : null;
  if (!startRaw) return null;
  const len = Math.max(1, Number(trip.length) || 1);
  return addDaysToIsoDate(startRaw, len - 1);
}

export function isTripCompletedOrPastEndDate(trip, todayIso = getLocalTodayIso()) {
  if (!trip) return true;
  if (Number(trip.visited) === 1) return true;
  const endIso = resolveTripEffectiveEndIso(trip);
  if (endIso && todayIso && endIso < todayIso) {
    return true;
  }
  return false;
}

export function parseTripNotesObject(rawNotes) {
  if (!rawNotes) return {};
  if (typeof rawNotes === 'object' && !Array.isArray(rawNotes)) return rawNotes;
  if (typeof rawNotes === 'string') {
    try {
      const parsed = JSON.parse(rawNotes);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return {};
}

export function formatFxFetchedTimestamp(isoTimestamp) {
  if (!isoTimestamp) return '';
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(dt);
  } catch (_) {
    return dt.toLocaleString();
  }
}

/**
 * Evaluates whether the Live FX Refresh button should be shown for a trip,
 * which currencies are covered vs uncovered, and whether the trip is in
 * frozen historical mode (Completed or past End Date).
 */
export function evaluateFxRefreshEligibility({
  trip,
  baseCurrency = 'USD',
  savedCurrencies = [],
  expenseCurrencies = [],
  selectedCurrency = '',
  isReadOnlyTrip = false,
  todayIso = getLocalTodayIso()
} = {}) {
  const notesObj = parseTripNotesObject(trip?.notes);
  const isInternational = Boolean(notesObj.isInternational);
  const isCompleted = Number(trip?.visited) === 1;
  const effectiveEndIso = resolveTripEffectiveEndIso(trip);
  const isPastEndDate = Boolean(effectiveEndIso && todayIso && effectiveEndIso < todayIso);
  const isFrozenHistorical = isCompleted || isPastEndDate;

  const normBase = normalizeIsoCurrency(baseCurrency) || 'USD';
  const baseCovered = isFxCurrencyCovered(normBase);

  const candidateSet = new Set();
  for (const c of savedCurrencies || []) {
    const norm = normalizeIsoCurrency(c);
    if (norm && norm !== normBase) candidateSet.add(norm);
  }
  for (const c of expenseCurrencies || []) {
    const norm = normalizeIsoCurrency(c);
    if (norm && norm !== normBase) candidateSet.add(norm);
  }
  const normSelected = normalizeIsoCurrency(selectedCurrency);
  if (normSelected && normSelected !== normBase) {
    candidateSet.add(normSelected);
  }

  const allCandidates = Array.from(candidateSet);
  const coveredCurrencies = baseCovered
    ? allCandidates.filter((c) => isFxCurrencyCovered(c))
    : [];
  const uncoveredCurrencies = allCandidates.filter((c) => !isFxCurrencyCovered(c));

  const canShowLiveRefresh = Boolean(
    trip &&
    !isReadOnlyTrip &&
    isInternational &&
    !isFrozenHistorical &&
    baseCovered &&
    coveredCurrencies.length > 0
  );

  const fxMeta = notesObj.fxMeta && typeof notesObj.fxMeta === 'object' ? notesObj.fxMeta : null;
  const metaByCurrency = fxMeta?.byCurrency && typeof fxMeta.byCurrency === 'object' ? fxMeta.byCurrency : {};

  return {
    isInternational,
    isCompleted,
    isPastEndDate,
    isFrozenHistorical,
    baseCurrency: normBase,
    baseCovered,
    coveredCurrencies,
    uncoveredCurrencies,
    canShowLiveRefresh,
    fxMeta,
    metaByCurrency,
    lastFetchedAt: fxMeta?.lastFetchedAt || null,
    formattedLastFetchedAt: fxMeta?.lastFetchedAt ? formatFxFetchedTimestamp(fxMeta.lastFetchedAt) : ''
  };
}
