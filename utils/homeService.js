import http from 'http';
import https from 'https';
import { computeAtlasSummary, computeHaversineKm } from './atlasService.js';
import { WORLD_ATLAS_GEO, iso2ToFlagEmoji, resolveCountry, resolveCountryFromCoords } from './countryMatcher.js';
import { getPointWeather, getTripDaysWeather } from './weatherService.js';
import {
  AUTO_FAST_MODELS,
  DESTINATION_NEWS_RE,
  DISCOVER_PLACE_RE,
  FAST_MODEL_PRESETS,
  TRAVEL_ONLY_REFUSAL_MESSAGE,
  checkTravelIntentGuardrail,
  classifyTravelGuardrail,
  detectNearMeIntent,
  resolveFastGuardrailModel,
  rewriteNearMeQueryWithCity
} from './travelGuardrail.js';

export {
  AUTO_FAST_MODELS,
  FAST_MODEL_PRESETS,
  TRAVEL_ONLY_REFUSAL_MESSAGE,
  checkTravelIntentGuardrail,
  classifyTravelGuardrail,
  detectNearMeIntent,
  resolveFastGuardrailModel,
  rewriteNearMeQueryWithCity
};

const KNOWN_COUNTRY_NAMES = Array.isArray(WORLD_ATLAS_GEO?.countries)
  ? WORLD_ATLAS_GEO.countries
      .map((c) => String(c?.name || '').trim())
      .filter((n) => n.length >= 4)
  : [];

export function getKnownCountryNames() {
  return KNOWN_COUNTRY_NAMES;
}

function safeParseJson(str, fallback = {}) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function isAiConfigured(aiSettingsRaw) {
  const ai = safeParseJson(aiSettingsRaw, null);
  if (!ai || typeof ai !== 'object') return false;
  const provider = String(ai.provider || '').toLowerCase();
  const hasKey = Boolean(ai.apiKey && String(ai.apiKey).trim());
  const hasEndpoint = Boolean(ai.endpointUrl && String(ai.endpointUrl).trim());
  if (provider.includes('ollama') || provider.includes('local') || provider.includes('custom')) {
    return hasEndpoint || hasKey;
  }
  return hasKey;
}

const DURATION_WORD_NUMBERS = Object.freeze({
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14
});

/**
 * Extracts requested trip duration in days (1..21) from natural-language travel prompts.
 * Handles numeric days ("6 days", "6-day"), spelled-out days ("six days"), weeks ("a week",
 * "2 weeks", "fortnight"), weekends ("weekend" -> 3, "long weekend" -> 4), and nights-only
 * ("5 nights" -> 6 days). Returns null when no duration is specified.
 */
export function extractTripDurationDays(query) {
  const text = String(query || '').trim();
  if (!text) return null;

  const dayNumMatch = text.match(/\b(\d{1,2})\s*[- ]?\s*days?\b/i);
  if (dayNumMatch) {
    return Math.min(21, Math.max(1, parseInt(dayNumMatch[1], 10)));
  }

  const dayWordMatch = text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen)\s*[- ]?\s*days?\b/i);
  if (dayWordMatch) {
    const val = DURATION_WORD_NUMBERS[dayWordMatch[1].toLowerCase()];
    if (val) return val;
  }

  if (/\bfortnight\b/i.test(text)) return 14;

  const weekNumMatch = text.match(/\b(\d{1,2})\s*[- ]?\s*weeks?\b/i);
  if (weekNumMatch) {
    return Math.min(21, Math.max(1, parseInt(weekNumMatch[1], 10) * 7));
  }

  const weekWordMatch = text.match(/\b(one|two|three)\s*[- ]?\s*weeks?\b/i);
  if (weekWordMatch) {
    const val = DURATION_WORD_NUMBERS[weekWordMatch[1].toLowerCase()];
    if (val) return Math.min(21, val * 7);
  }

  if (/\b(week[- ]?long|a\s+week)\b/i.test(text)) return 7;
  if (/\blong\s+weekend\b/i.test(text)) return 4;
  if (/\bweekend\b/i.test(text)) return 3;

  const nightNumMatch = text.match(/\b(\d{1,2})\s*[- ]?\s*nights?\b/i);
  if (nightNumMatch) {
    return Math.min(21, Math.max(1, parseInt(nightNumMatch[1], 10) + 1));
  }

  const nightWordMatch = text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen)\s*[- ]?\s*nights?\b/i);
  if (nightWordMatch) {
    const val = DURATION_WORD_NUMBERS[nightWordMatch[1].toLowerCase()];
    if (val) return Math.min(21, val + 1);
  }

  return null;
}

/**
 * Classifies a Home Search query into an actionable travel intent:
 * 'trip_plan' | 'destination_news' | 'discover_place' | 'travel_qa'
 */
export function detectHomeSearchIntent(query) {
  const text = String(query || '').trim();
  if (!text) return { intent: 'travel_qa', days: null, placeQuery: '', destinationHint: '', requiresCurrentLocation: false };

  const nearMe = detectNearMeIntent(text);

  // 1. Destination News / Travel Advisory / Local Events
  if (DESTINATION_NEWS_RE.test(text)) {
    const cleanedPlace = nearMe.requiresCurrentLocation
      ? ''
      : text
          .replace(/\b(what'?s|what\s+is|are\s+there|any|give\s+me|show\s+me|tell\s+me|check|get|find|latest|recent|current|today'?s|breaking|travel|tourism|local|updates?|news|headlines?|advisories|advisory|alerts?|warnings?|happening|going\s+on|situation|safety|safe\s+to\s+visit|right\s+now)\b/gi, ' ')
          .replace(/\b(in|for|from|about|around|near|at|of|the|a|an)\b/gi, ' ')
          .replace(/[?!.,]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
    return {
      intent: 'destination_news',
      days: null,
      placeQuery: cleanedPlace || (nearMe.requiresCurrentLocation ? '' : text),
      destinationHint: cleanedPlace || '',
      requiresCurrentLocation: nearMe.requiresCurrentLocation
    };
  }

  // 2. Trip Planning / Itinerary Builder (supports adjectives/modifiers like "plan a new trip to bhutan for 6 days")
  const isTripPlan =
    /\b(plan|build|create|generate|make|craft|design|help\s+me\s+plan)\s+(?:me\s+)?(?:a\s+|an\s+|my\s+|our\s+)?(?:[\w-]+\s+){0,4}(?:trip|itinerary|getaway|vacation|holiday|road\s*trip|travel\s+plan|tour)\b/i.test(text) ||
    /\b(suggest|give\s+me)\s+(?:a\s+|an\s+|me\s+a\s+|my\s+)?(?:(?:new|quick|short|long|family|solo|romantic|cultural|culture|food|foodie|budget|luxury|adventure|nature|weekend|week[- ]?long|multi[- ]?day|and|\d{1,2}\s*[- ]?\s*(?:days?|nights?|weeks?))\s+){0,5}(?:trip|itinerary|getaway|vacation|holiday|road\s*trip|travel\s+plan|tour)\b/i.test(text) ||
    /\b\d{1,2}\s*[- ]?\s*days?\s+(?:[\w-]+\s+){0,3}(?:trip|itinerary|plan|getaway|vacation|tour)\b/i.test(text) ||
    /\bitinerary\s+(for|in|to|around)\b/i.test(text) ||
    /\b(long\s+)?(weekend|week[- ]?long)\s+(?:[\w-]+\s+){0,2}(?:trip|getaway|itinerary|plan)\b/i.test(text);

  if (isTripPlan) {
    const days = extractTripDurationDays(text);

    // Prefer explicit destination prepositions (to/in/around) before "for" so "for six days" isn't captured as a place
    const primaryDestMatch = text.match(/\b(?:to|in|around)\s+([a-zA-Z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s,'-]{1,45}?)(?:\s+(?:in|during|for|with|under|from|on|next|this)\b|[?.!,]|$)/i);
    let destinationHint = primaryDestMatch ? primaryDestMatch[1].trim() : '';
    if (!destinationHint) {
      const forMatch = text.match(/\bfor\s+([a-zA-Z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s,'-]{1,45}?)(?:\s+(?:in|during|for|with|under|from|on|next|this|to)\b|[?.!,]|$)/i);
      const cand = forMatch ? forMatch[1].trim() : '';
      if (cand && !extractTripDurationDays(cand)) {
        destinationHint = cand;
      }
    }
    return {
      intent: 'trip_plan',
      days: days || 3,
      placeQuery: destinationHint,
      destinationHint,
      requiresCurrentLocation: nearMe.requiresCurrentLocation
    };
  }

  // 3. Place / Food / Gem Discovery
  const isDiscoverPlace = DISCOVER_PLACE_RE.test(text);

  if (isDiscoverPlace) {
    if (nearMe.requiresCurrentLocation) {
      return {
        intent: 'discover_place',
        days: null,
        placeQuery: '',
        destinationHint: '',
        requiresCurrentLocation: true
      };
    }
    const destMatch = nearMe.explicitDestination
      ? [null, nearMe.explicitDestination]
      : text.match(/\b(?:in|near|around|for|at)\s+([a-zA-Z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s,'-]{1,45}?)(?:[?.!,]|$)/i);
    const cleanedPlace = destMatch ? destMatch[1].trim() : '';
    return {
      intent: 'discover_place',
      days: null,
      placeQuery: cleanedPlace,
      destinationHint: cleanedPlace,
      requiresCurrentLocation: false
    };
  }

  return {
    intent: 'travel_qa',
    days: null,
    placeQuery: '',
    destinationHint: '',
    requiresCurrentLocation: nearMe.requiresCurrentLocation
  };
}

/**
 * Extracts an explicit requested place count ("top 5", "best 6", "five cafes", "3 restaurants")
 * clamped to 1..8. Returns defaultCount (4) when unspecified.
 */
export function extractRequestedPlaceCount(query = '', defaultCount = 4) {
  const text = String(query || '').trim();
  if (!text) return defaultCount;

  const numTop = text.match(/\b(?:top|best|give\s+me|show\s+me|find|suggest|recommend|list)\s+(\d{1,2})\b/i);
  if (numTop) {
    return Math.min(8, Math.max(1, parseInt(numTop[1], 10)));
  }

  const wordTop = text.match(/\b(?:top|best|give\s+me|show\s+me|find|suggest|recommend|list)\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
  if (wordTop) {
    const val = DURATION_WORD_NUMBERS[wordTop[1].toLowerCase()];
    if (val) return Math.min(8, Math.max(1, val));
  }

  const numBeforeNoun = text.match(
    /\b(\d{1,2})\s+(?:good|best|top|great|nice|famous|popular|local|hidden|fine\s+dining|authentic|must[- ]?(?:visit|try|eat)|quiet|romantic|budget|luxury)?\s*(?:restaurants?|cafes?|coffee\s+shops?|bars?|pubs?|eateries|spots?|places?|gems?|attractions?|museums?|beaches?|hotels?|bakeries|breweries|rooftops?)\b/i
  );
  if (numBeforeNoun) {
    return Math.min(8, Math.max(1, parseInt(numBeforeNoun[1], 10)));
  }

  const wordBeforeNoun = text.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:good|best|top|great|nice|famous|popular|local|hidden|fine\s+dining|authentic|must[- ]?(?:visit|try|eat)|quiet|romantic|budget|luxury)?\s*(?:restaurants?|cafes?|coffee\s+shops?|bars?|pubs?|eateries|spots?|places?|gems?|attractions?|museums?|beaches?|hotels?|bakeries|breweries|rooftops?)\b/i
  );
  if (wordBeforeNoun) {
    const val = DURATION_WORD_NUMBERS[wordBeforeNoun[1].toLowerCase()];
    if (val) return Math.min(8, Math.max(1, val));
  }

  return defaultCount;
}

// Reject generic category-only placeholder names ("Sea Food Restaurant", "Local Cafe", "Fine Dining Restaurant")
// emitted by ungrounded lightweight models instead of real proper-noun venue names.
const GENERIC_PLACEHOLDER_VENUE_RE =
  /^(?:the\s+)?(?:(?:best|top|popular|famous|local|authentic|upscale|luxury|fine\s+dining|traditional|classic|modern|coastal|beach(?:side|front)?|seaside|waterfront|rooftop|open[- ]air|south\s+indian|north\s+indian|indian|italian|chinese|asian|japanese|thai|mexican|french|mediterranean|continental|european|american|middle\s+eastern|vegetarian|vegan|multi[- ]cuisine|gourmet)\s+){0,2}(?:sea\s*food|seafood|fish|grill|barbecue|bbq|steak|sushi|ramen|pizza|pasta|curry|biryani|dosa|street\s+food|tapas|dim\s+sum|coffee|tea|bakery|pastry|dessert|gelato|ice\s+cream|local|fine\s+dining|coastal|beach(?:side|front)?|indian|south\s+indian|north\s+indian|italian|chinese|asian|mediterranean|continental|vegetarian|vegan|multi[- ]cuisine)?\s*(?:restaurant|cafe|café|coffee\s+shop|bistro|eatery|diner|bar|pub|lounge|grill|kitchen|dining(?:\s+spot)?|food\s+(?:spot|stall|court)|spot|place|venue|hotel|resort)s?$/i;

/**
 * Normalizes and validates raw AI `suggestions` arrays from `/api/ai/home-assist`.
 * - Drops empty/malformed objects and generic placeholder names ("Sea Food Restaurant") so the UI never renders bogus rows.
 * - Promotes plain-string tips (or `{ tip/text }` objects without a place name) into `extraHighlights`.
 * - Suppresses redundant place suggestions when a structured `tripDraft` Inline Trip Builder is already present.
 */
export function normalizeAiHomeSuggestions(rawSuggestions, { hasTripDraft = false, maxCount = 8 } = {}) {
  if (!Array.isArray(rawSuggestions) || rawSuggestions.length === 0) {
    return { suggestions: [], extraHighlights: [] };
  }

  const suggestions = [];
  const extraHighlights = [];
  const seenNames = new Set();
  const safeCap = Math.min(8, Math.max(1, Number(maxCount) || 8));

  for (const item of rawSuggestions.slice(0, 12)) {
    if (typeof item === 'string') {
      const tip = item.trim();
      if (tip) extraHighlights.push(tip);
      continue;
    }
    if (!item || typeof item !== 'object') continue;

    const name = String(item.name || item.title || item.place || item.placeName || '').trim();
    const reason = String(item.reason || item.description || item.summary || item.tip || item.text || '').trim();

    if (!name) {
      if (reason) extraHighlights.push(reason);
      continue;
    }

    if (GENERIC_PLACEHOLDER_VENUE_RE.test(name)) {
      continue;
    }

    if (hasTripDraft) {
      // Inline Mini-Trip Builder already lists all checkable stops + Create Trip & Open
      continue;
    }

    const dedupeKey = name.toLowerCase();
    if (seenNames.has(dedupeKey)) continue;
    seenNames.add(dedupeKey);

    suggestions.push({
      name,
      location: String(item.location || item.city || '').trim(),
      country: String(item.country || '').trim(),
      category: String(item.category || '').trim(),
      reason,
      bestSeason: item.bestSeason ? String(item.bestSeason).trim() : '',
      latitude: item.latitude != null && item.latitude !== '' && Number.isFinite(Number(item.latitude)) ? Number(item.latitude) : null,
      longitude: item.longitude != null && item.longitude !== '' && Number.isFinite(Number(item.longitude)) ? Number(item.longitude) : null,
      address: item.address ? String(item.address).trim() : '',
      rating: item.rating != null && Number.isFinite(Number(item.rating)) ? Number(item.rating) : null,
      userRatingsTotal: item.userRatingsTotal != null && Number.isFinite(Number(item.userRatingsTotal)) ? Number(item.userRatingsTotal) : null,
      mapsUrl: item.mapsUrl ? String(item.mapsUrl).trim() : '',
      placeId: item.placeId ? String(item.placeId).replace(/^places\//, '').trim() : '',
      verified: typeof item.verified === 'boolean' ? item.verified : null,
      verificationSource: item.verificationSource ? String(item.verificationSource).trim() : null
    });

    if (suggestions.length >= safeCap) break;
  }

  return { suggestions, extraHighlights: extraHighlights.slice(0, 4) };
}

function normalizePlaceNameForMatch(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|restaurant|cafe|bar|grill|kitchen|bistro|hotel|resort|by|at)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scorePlaceNameSimilarity(a = '', b = '') {
  const rawA = String(a || '').toLowerCase().trim();
  const rawB = String(b || '').toLowerCase().trim();
  if (!rawA || !rawB) return 0;
  if (rawA === rawB) return 1.0;

  const normA = normalizePlaceNameForMatch(rawA);
  const normB = normalizePlaceNameForMatch(rawB);
  if (normA && normB && normA === normB) return 0.95;
  if (normA && normB && normA.length >= 4 && normB.length >= 4 && (normA.includes(normB) || normB.includes(normA))) {
    return 0.85;
  }

  const tokA = new Set((normA || rawA).split(/\s+/).filter((t) => t.length >= 2));
  const tokB = new Set((normB || rawB).split(/\s+/).filter((t) => t.length >= 2));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let inter = 0;
  for (const t of tokA) {
    if (tokB.has(t)) inter++;
  }
  const union = tokA.size + tokB.size - inter;
  return union > 0 ? inter / union : 0;
}

function httpGetJsonWithTimeout(targetUrl, timeoutMs = 3500, headers = {}) {
  return new Promise((resolve) => {
    try {
      const parsedUrl = new URL(targetUrl);
      const transport = parsedUrl.protocol === 'http:' ? http : https;
      const req = transport.get(
        parsedUrl,
        {
          headers: {
            'User-Agent': 'TravelBuff/8.0 (+https://travelbuff.app)',
            Accept: 'application/json',
            ...headers
          },
          timeout: timeoutMs
        },
        (res) => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            return resolve(null);
          }
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
            if (body.length > 256 * 1024) req.destroy();
          });
          res.on('end', () => {
            try {
              resolve(JSON.parse(body));
            } catch {
              resolve(null);
            }
          });
        }
      );
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.on('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

// 10-minute Google Places Text Search cache (Layer 2 grounding)
const googlePlacesCache = new Map();
const GOOGLE_PLACES_TTL_MS = 10 * 60 * 1000;

/**
 * Layer 2 Grounding: Fetches real, currently operational places from Google Places Text Search
 * so the AI curates strictly from verified venues (zero fabricated restaurants/spots).
 */
export async function fetchVerifiedGooglePlaces({
  query = '',
  apiKey = '',
  lat = null,
  lon = null,
  limit = 10
}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanQuery = String(query || '').trim();
  if (!cleanKey || !cleanQuery) return { ok: false, places: [] };

  const baseUrl = String(process.env.GOOGLE_PLACES_API_BASE_URL || 'https://maps.googleapis.com').replace(/\/+$/, '');
  const locParam =
    lat != null && lon != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))
      ? `&location=${encodeURIComponent(`${Number(lat).toFixed(4)},${Number(lon).toFixed(4)}`)}&radius=12000`
      : '';
  const cacheKey = `${baseUrl}|${cleanQuery.toLowerCase()}|${locParam}`;
  const cached = googlePlacesCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < GOOGLE_PLACES_TTL_MS) {
    return { ok: true, places: cached.places, fromCache: true };
  }

  const url = `${baseUrl}/maps/api/place/textsearch/json?query=${encodeURIComponent(cleanQuery)}${locParam}&key=${encodeURIComponent(cleanKey)}`;
  const json = await httpGetJsonWithTimeout(url, 3500);
  if (!json || (json.status !== 'OK' && json.status !== 'ZERO_RESULTS')) {
    return { ok: false, places: [], status: json?.status || 'ERROR' };
  }

  const rawResults = Array.isArray(json.results) ? json.results : [];
  const places = rawResults
    .filter((r) => r && r.name && r.business_status !== 'CLOSED_PERMANENTLY')
    .slice(0, Math.min(15, Math.max(limit, 8)))
    .map((r) => {
      const addr = String(r.formatted_address || '').trim();
      const addrParts = addr.split(',').map((s) => s.trim()).filter(Boolean);
      const country = addrParts.length >= 1 ? addrParts[addrParts.length - 1] : '';
      const city = addrParts.length >= 3 ? addrParts[addrParts.length - 3] : (addrParts[0] || '');
      const placeId = String(r.place_id || '').trim();
      return {
        name: String(r.name).trim(),
        address: addr,
        location: city,
        country,
        rating: r.rating != null && Number.isFinite(Number(r.rating)) ? Number(r.rating) : null,
        userRatingsTotal: r.user_ratings_total != null && Number.isFinite(Number(r.user_ratings_total)) ? Number(r.user_ratings_total) : null,
        latitude: r.geometry?.location?.lat != null ? Number(r.geometry.location.lat) : null,
        longitude: r.geometry?.location?.lng != null ? Number(r.geometry.location.lng) : null,
        placeId,
        mapsUrl: placeId
          ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name} ${addr}`)}`
      };
    });

  if (googlePlacesCache.size >= 80) {
    const oldest = googlePlacesCache.keys().next().value;
    if (oldest !== undefined) googlePlacesCache.delete(oldest);
  }
  googlePlacesCache.set(cacheKey, { ts: Date.now(), places });
  return { ok: true, places, fromCache: false };
}

/**
 * Closed-world post-AI verification for Layer 2 (Google Places):
 * - Matches each AI suggestion back to its real Google Places entry.
 * - Overwrites coordinates & attaches exact rating, review count, address, and Maps link.
 * - Drops any fabricated venue the AI invented outside the verified list.
 */
export function reconcileSuggestionsWithVerifiedPlaces(aiSuggestions = [], verifiedPlaces = [], maxCount = 5) {
  if (!Array.isArray(verifiedPlaces) || verifiedPlaces.length === 0) {
    return { suggestions: Array.isArray(aiSuggestions) ? aiSuggestions : [], droppedCount: 0 };
  }

  const matched = [];
  const usedVerifiedIdx = new Set();
  let droppedCount = 0;

  for (const sug of Array.isArray(aiSuggestions) ? aiSuggestions : []) {
    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < verifiedPlaces.length; i++) {
      if (usedVerifiedIdx.has(i)) continue;
      const score = scorePlaceNameSimilarity(sug.name, verifiedPlaces[i].name);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0 && bestScore >= 0.55) {
      usedVerifiedIdx.add(bestIdx);
      const vp = verifiedPlaces[bestIdx];
      matched.push({
        ...sug,
        name: vp.name,
        location: sug.location || vp.location || '',
        country: sug.country || vp.country || '',
        address: vp.address || sug.address || '',
        latitude: vp.latitude != null ? vp.latitude : sug.latitude,
        longitude: vp.longitude != null ? vp.longitude : sug.longitude,
        rating: vp.rating,
        userRatingsTotal: vp.userRatingsTotal,
        mapsUrl: vp.mapsUrl,
        verified: true,
        verificationSource: 'google_places'
      });
    } else {
      droppedCount++;
    }
    if (matched.length >= maxCount) break;
  }

  // If the AI returned 0 matchable venues despite Google Places returning real places,
  // populate cleanly from the top verified Google Places results instead of showing empty results.
  if (matched.length === 0) {
    for (const vp of verifiedPlaces.slice(0, maxCount)) {
      matched.push({
        name: vp.name,
        location: vp.location || '',
        country: vp.country || '',
        category: 'Place',
        reason: vp.address || 'Verified top-rated spot on Google Maps.',
        bestSeason: '',
        address: vp.address || '',
        latitude: vp.latitude,
        longitude: vp.longitude,
        rating: vp.rating,
        userRatingsTotal: vp.userRatingsTotal,
        mapsUrl: vp.mapsUrl,
        verified: true,
        verificationSource: 'google_places'
      });
    }
  }

  return { suggestions: matched, droppedCount };
}

/**
 * Layer 3 Reconciliation: matches AI suggestions against Gemini native `googleMaps` grounding chunks,
 * tagging confirmed venues with `verified: true` + official Google Maps URI / placeId.
 */
export function reconcileSuggestionsWithGeminiGrounding(aiSuggestions = [], groundingSources = []) {
  const sources = Array.isArray(groundingSources) ? groundingSources : [];
  return (Array.isArray(aiSuggestions) ? aiSuggestions : []).map((sug) => {
    const sugPlaceId = String(sug.placeId || '').replace(/^places\//, '').trim();
    let bestSrc = null;
    let bestScore = 0;

    for (const src of sources) {
      const srcPlaceId = String(src?.placeId || '').replace(/^places\//, '').trim();
      if (sugPlaceId && srcPlaceId && sugPlaceId === srcPlaceId) {
        bestSrc = src;
        bestScore = 1.0;
        break;
      }
      if (!src?.title) continue;
      const score = scorePlaceNameSimilarity(sug.name, src.title);
      if (score > bestScore) {
        bestScore = score;
        bestSrc = src;
      }
    }

    if (bestSrc && bestScore >= 0.5) {
      const cleanPid = String(bestSrc.placeId || sugPlaceId || '').replace(/^places\//, '').trim();
      const officialUrl =
        bestSrc.uri ||
        (cleanPid ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(cleanPid)}` : '') ||
        sug.mapsUrl ||
        '';
      return {
        ...sug,
        placeId: cleanPid || undefined,
        mapsUrl: officialUrl,
        verified: true,
        verificationSource: 'gemini_maps'
      };
    }
    return {
      ...sug,
      verified: sources.length > 0 ? false : sug.verified,
      verificationSource: sources.length > 0 ? 'ai_unverified' : sug.verificationSource
    };
  });
}

// 15-minute Nominatim POI verification cache (Layer 4 zero-key fallback)
const osmVerifyCache = new Map();
const OSM_VERIFY_TTL_MS = 15 * 60 * 1000;

// Strictly allow travel, dining, lodging, and attraction POIs (prevents residential apartments/streets
// named e.g. "Bay View" from producing false-positive Verified badges on restaurant cards!)
const ALLOWED_OSM_POI_CLASSES = new Set([
  'amenity',
  'tourism',
  'leisure',
  'historic',
  'natural',
  'shop',
  'craft'
]);
const ALLOWED_OSM_BUILDING_TYPES = new Set([
  'hotel',
  'resort',
  'museum',
  'cathedral',
  'temple',
  'church',
  'mosque',
  'synagogue',
  'shrine',
  'castle',
  'palace',
  'stadium',
  'theatre',
  'restaurant',
  'cafe'
]);

function isValidOsmTravelPoi(row) {
  if (!row || typeof row !== 'object') return false;
  const cls = String(row.category || row.class || '').toLowerCase().trim();
  const typ = String(row.type || '').toLowerCase().trim();
  if (ALLOWED_OSM_POI_CLASSES.has(cls)) {
    // Reject non-visitor civic/utility amenities (parking, toilets, atm, bank, school, hospital)
    if (cls === 'amenity' && /^(parking|toilets|atm|bank|school|college|hospital|clinic|fuel|police|post_office|waste_basket|recycling)$/.test(typ)) {
      return false;
    }
    return true;
  }
  if (cls === 'building' && ALLOWED_OSM_BUILDING_TYPES.has(typ)) {
    return true;
  }
  return false;
}

/**
 * Layer 4 Zero-Key Fallback: soft-verifies AI-suggested places against free OpenStreetMap Nominatim
 * within a strict 2.5s budget. Enforces POI class filtering so residential buildings never trigger
 * false-positive Verified badges, overwrites with verified coordinates, and sets exact coordinate
 * Map links on verified POIs.
 */
export async function verifyPlacesWithOsmNominatim(suggestions = [], { locationHint = '' } = {}) {
  if (!Array.isArray(suggestions) || suggestions.length === 0) return [];
  const baseUrl = String(process.env.NOMINATIM_API_BASE_URL || 'https://nominatim.openstreetmap.org').replace(/\/+$/, '');
  const hint = String(locationHint || '').trim();

  const applyHit = (sug, hit) => {
    if (!hit) return { ...sug, verified: false, verificationSource: 'ai_unverified' };
    const coordUrl =
      hit.lat != null && hit.lon != null
        ? `https://www.google.com/maps/search/?api=1&query=${hit.lat},${hit.lon}`
        : sug.mapsUrl || '';
    return {
      ...sug,
      latitude: hit.lat ?? sug.latitude,
      longitude: hit.lon ?? sug.longitude,
      mapsUrl: sug.mapsUrl || coordUrl,
      verified: true,
      verificationSource: 'osm'
    };
  };

  const checkOne = async (sug) => {
    const locSuffix = sug.address || [sug.location, sug.country].filter(Boolean).join(', ') || hint;
    const q = [sug.name, locSuffix].filter(Boolean).join(', ');
    const cacheKey = `${baseUrl}|${q.toLowerCase()}`;
    const cached = osmVerifyCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < OSM_VERIFY_TTL_MS) {
      return applyHit(sug, cached.hit);
    }

    const url = `${baseUrl}/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=5`;
    const rows = await httpGetJsonWithTimeout(url, 2200);
    let bestHit = null;
    if (Array.isArray(rows)) {
      for (const r of rows) {
        if (!isValidOsmTravelPoi(r)) continue;
        const candTitle = String(r?.name || r?.display_name?.split(',')[0] || '').trim();
        if (scorePlaceNameSimilarity(sug.name, candTitle) >= 0.5) {
          const latNum = r.lat != null && Number.isFinite(Number(r.lat)) ? Number(r.lat) : null;
          const lonNum = r.lon != null && Number.isFinite(Number(r.lon)) ? Number(r.lon) : null;
          if (latNum != null && lonNum != null) {
            bestHit = { lat: latNum, lon: lonNum };
            break;
          }
        }
      }
    }

    if (osmVerifyCache.size >= 150) {
      const oldest = osmVerifyCache.keys().next().value;
      if (oldest !== undefined) osmVerifyCache.delete(oldest);
    }
    osmVerifyCache.set(cacheKey, { ts: Date.now(), hit: bestHit });

    return applyHit(sug, bestHit);
  };

  // Cap parallel OSM verification to first 5 suggestions & enforce strict 2.5s total ceiling
  const toCheck = suggestions.slice(0, 5);
  const rest = suggestions.slice(5).map((s) => ({ ...s, verified: false, verificationSource: 'ai_unverified' }));
  const checked = await Promise.race([
    Promise.all(toCheck.map(checkOne)),
    new Promise((resolve) =>
      setTimeout(() => resolve(toCheck.map((s) => ({ ...s, verified: false, verificationSource: 'ai_unverified' }))), 2500)
    )
  ]);

  return [...checked, ...rest];
}

// 15-minute rounded-coordinate reverse-geocode cache (free OpenStreetMap Nominatim, 2.5s timeout)
const reverseGeoCache = new Map();
const REVERSE_GEO_TTL_MS = 15 * 60 * 1000;

async function reverseGeocodeNominatim(lat, lon) {
  const key = `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
  const cached = reverseGeoCache.get(key);
  if (cached && Date.now() - cached.ts < REVERSE_GEO_TTL_MS) {
    return cached.data;
  }

  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=14&accept-language=en`;
  const data = await new Promise((resolve) => {
    try {
      const req = https.get(
        url,
        {
          headers: {
            'User-Agent': 'TravelBuff/8.0 (+https://travelbuff.app)',
            Accept: 'application/json'
          },
          timeout: 2500
        },
        (res) => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            return resolve(null);
          }
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
            if (body.length > 64 * 1024) req.destroy();
          });
          res.on('end', () => {
            try {
              const json = JSON.parse(body);
              const a = json?.address || {};
              const area = a.neighbourhood || a.suburb || a.city_district || '';
              const city = a.city || a.town || a.village || a.municipality || a.county || a.state || '';
              const country = a.country || '';
              const parts = [area, city, country].filter((v, i, arr) => v && arr.indexOf(v) === i);
              resolve(parts.length > 0 ? { label: parts.join(', '), city: city || area, country } : null);
            } catch {
              resolve(null);
            }
          });
        }
      );
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.on('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });

  if (reverseGeoCache.size >= 100) {
    const oldest = reverseGeoCache.keys().next().value;
    if (oldest !== undefined) reverseGeoCache.delete(oldest);
  }
  reverseGeoCache.set(key, { ts: Date.now(), data });
  return data;
}

function extractCityFromAddress(addr) {
  if (!addr) return '';
  const rawAddr = String(addr.address || '').trim();
  const label = String(addr.label || '').trim();
  if (rawAddr) {
    const parts = rawAddr.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      // Skip street numbers/line 1 if multiple comma parts exist, pick clean city-like part
      const nonNumeric = parts.find((p) => !/^\d/.test(p) && p.length >= 3) || parts[0];
      return nonNumeric;
    }
    return parts[0];
  }
  return label && label.toLowerCase() !== 'home' ? label : '';
}

/**
 * Resolves the user's real-time physical location for "near me" AI queries:
 * Priority 1: Explicit / granted Browser Geolocation (`clientLocation: { lat, lon }`)
 * Priority 2: Fresh OwnTracks GPS ping (`gps_logs` within the last 24 hours — ignores stale pings!)
 * Never silently guesses an upcoming trip or unconfirmed Home address; instead returns
 * quick-pick `locationOptions` so the UI can ask the user in 1 click at 0 AI tokens.
 */
export async function resolveCurrentLocationForAi({
  db,
  userId,
  clientLocation = null,
  locations = [],
  userAddresses = [],
  trips = []
}) {
  // Build optional 1-click quick-pick chips (Home address + Active/Upcoming trip destination)
  const locationOptions = [];
  const seenCities = new Set();
  const pushOption = (label, city, source) => {
    const cleanCity = String(city || '').trim();
    if (!cleanCity || seenCities.has(cleanCity.toLowerCase())) return;
    seenCities.add(cleanCity.toLowerCase());
    locationOptions.push({ label, city: cleanCity, source });
  };

  if (Array.isArray(userAddresses) && userAddresses.length > 0) {
    const defAddr = userAddresses.find((a) => a.is_default === 1) || userAddresses[0];
    const homeCity = extractCityFromAddress(defAddr);
    if (homeCity) {
      pushOption(`${homeCity} (Home)`, homeCity, 'home_address');
    }
  }

  if (Array.isArray(trips) && trips.length > 0) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const activeOrNext =
      trips.find((t) => t.visited !== 1 && t.start_date && t.start_date <= todayIso && (t.end_date || t.start_date) >= todayIso) ||
      trips.find((t) => t.visited !== 1 && t.start_date && t.start_date >= todayIso);
    if (activeOrNext?.name) {
      // Match against a known saved location mentioned in the trip name or keep concise trip name
      const matchedLoc = locations.find(
        (l) => l.name && activeOrNext.name.toLowerCase().includes(l.name.toLowerCase())
      );
      const tripCity = matchedLoc ? matchedLoc.name : '';
      if (tripCity) {
        const isNow = activeOrNext.start_date <= todayIso && (activeOrNext.end_date || activeOrNext.start_date) >= todayIso;
        const isPinnedNow = safeParseJson(activeOrNext.notes, {}).isActive === true;
        pushOption(
          `${tripCity} (${isNow ? (isPinnedNow ? 'Active Trip' : "Today's Trip") : 'Upcoming Trip'})`,
          tripCity,
          'trip'
        );
      }
    }
  }

  // Helper to turn (lat, lon) into a clean human-readable location label
  const describeCoords = async (lat, lon, source, providedLabel = '') => {
    const cleanProvided = String(providedLabel || '').trim();
    if (cleanProvided) {
      return { label: cleanProvided, city: cleanProvided.split(',')[0].trim(), country: '', lat, lon, source };
    }

    // 1. Check user's own saved locations within 15 km (instant 0ms, offline-safe)
    let bestLoc = null;
    let bestKm = 15;
    for (const loc of locations) {
      if (loc.is_folder === 1 || loc.latitude == null || loc.longitude == null) continue;
      const km = computeHaversineKm(lat, lon, Number(loc.latitude), Number(loc.longitude));
      if (km < bestKm) {
        bestKm = km;
        bestLoc = loc;
      }
    }
    if (bestLoc) {
      const label = [bestLoc.name, bestLoc.country].filter(Boolean).join(', ');
      return { label, city: bestLoc.name, country: bestLoc.country || '', lat, lon, source };
    }

    // 2. Check user's saved addresses within 10 km
    for (const addr of userAddresses) {
      if (addr.latitude == null || addr.longitude == null) continue;
      const km = computeHaversineKm(lat, lon, Number(addr.latitude), Number(addr.longitude));
      if (km < 10) {
        const city = extractCityFromAddress(addr);
        if (city) {
          return { label: city, city, country: '', lat, lon, source };
        }
      }
    }

    // 3. Reverse geocode via free OpenStreetMap Nominatim (2.5s timeout)
    const rev = await reverseGeocodeNominatim(lat, lon);
    if (rev && rev.label) {
      return { label: rev.label, city: rev.city || rev.label, country: rev.country || '', lat, lon, source };
    }

    // 4. Offline / timeout graceful fallback: country + coordinates
    const countryObj = resolveCountryFromCoords(lat, lon);
    const coordStr = `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
    return {
      label: countryObj ? `${countryObj.name} (${coordStr})` : coordStr,
      city: countryObj ? countryObj.name : coordStr,
      country: countryObj ? countryObj.name : '',
      lat,
      lon,
      source
    };
  };

  // Priority 1: Explicit / granted Browser Geolocation from client
  if (clientLocation && typeof clientLocation === 'object') {
    const lat = Number(clientLocation.lat);
    const lon = Number(clientLocation.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      const resolved = await describeCoords(lat, lon, 'browser_gps', clientLocation.label || '');
      return { resolved, locationOptions };
    }
  }

  // Priority 2: Fresh OwnTracks GPS ping within the last 24 hours (strictly ignores stale older-trip pings!)
  if (db && userId) {
    const latestPing = await db.get(
      'SELECT latitude, longitude, timestamp FROM gps_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 1',
      [userId]
    );
    const twentyFourHoursAgoSec = Math.floor(Date.now() / 1000) - 24 * 60 * 60;
    if (
      latestPing &&
      Number(latestPing.timestamp) >= twentyFourHoursAgoSec &&
      latestPing.latitude != null &&
      latestPing.longitude != null
    ) {
      const pLat = Number(latestPing.latitude);
      const pLon = Number(latestPing.longitude);
      if (Number.isFinite(pLat) && Number.isFinite(pLon)) {
        const resolved = await describeCoords(pLat, pLon, 'owntracks');
        return { resolved, locationOptions };
      }
    }
  }

  return { resolved: null, locationOptions };
}

// 30-minute in-memory TTL cache for free Google News RSS headlines (zero npm dependencies)
const newsRssCache = new Map();
const NEWS_RSS_TTL_MS = 30 * 60 * 1000;
const MAX_NEWS_CACHE_ENTRIES = 100;

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/<[^>]+>/g, '')
    .trim();
}

function parseGoogleNewsRssXml(xml) {
  const items = [];
  const itemMatches = String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const m of itemMatches) {
    if (items.length >= 5) break;
    const block = m[1];
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const pubDateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i);

    let title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
    const link = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
    const source = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : 'Google News';
    const rawDate = pubDateMatch ? decodeXmlEntities(pubDateMatch[1]) : '';

    // Strip duplicate trailing " - Source Name" from Google News titles
    if (source && title.endsWith(` - ${source}`)) {
      title = title.slice(0, -(` - ${source}`).length).trim();
    }
    if (!title || !link) continue;

    let formattedDate = '';
    if (rawDate) {
      const parsedDate = new Date(rawDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        formattedDate = parsedDate.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        });
      }
    }

    items.push({
      title,
      link,
      source,
      pubDate: rawDate,
      formattedDate
    });
  }
  return items;
}

/**
 * Fetches up to 5 real, dated travel-relevant headlines for a destination via free Google News RSS.
 * Non-blocking 3-second timeout + 30-minute in-memory cache; degrades cleanly if offline/unreachable.
 */
export async function fetchDestinationNewsRss(placeQuery) {
  const cleanPlace = String(placeQuery || '').trim();
  if (!cleanPlace) {
    return { available: false, items: [], query: '' };
  }

  const cacheKey = cleanPlace.toLowerCase();
  const cached = newsRssCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < NEWS_RSS_TTL_MS) {
    return cached.data;
  }

  const rssSearch = `${cleanPlace} travel OR tourism OR advisory OR transit OR weather OR festival`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(rssSearch)}&hl=en-US&gl=US&ceid=US:en`;

  const result = await new Promise((resolve) => {
    try {
      const req = https.get(
        url,
        {
          headers: {
            'User-Agent': 'TravelBuff/8.0 (+https://travelbuff.app)',
            Accept: 'application/rss+xml, application/xml, text/xml'
          },
          timeout: 3000
        },
        (res) => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            return resolve({ available: false, items: [], query: cleanPlace });
          }
          let xml = '';
          res.on('data', (chunk) => {
            xml += chunk;
            if (xml.length > 512 * 1024) req.destroy();
          });
          res.on('end', () => {
            const items = parseGoogleNewsRssXml(xml);
            resolve({
              available: items.length > 0,
              items,
              query: cleanPlace,
              fetchedAt: new Date().toISOString()
            });
          });
        }
      );
      req.on('timeout', () => {
        req.destroy();
        resolve({ available: false, items: [], query: cleanPlace });
      });
      req.on('error', () => resolve({ available: false, items: [], query: cleanPlace }));
    } catch {
      resolve({ available: false, items: [], query: cleanPlace });
    }
  });

  if (newsRssCache.size >= MAX_NEWS_CACHE_ENTRIES) {
    const oldestKey = newsRssCache.keys().next().value;
    if (oldestKey !== undefined) newsRssCache.delete(oldestKey);
  }
  newsRssCache.set(cacheKey, { ts: Date.now(), data: result });
  return result;
}

function addDaysIso(isoDate, delta) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
  return d.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso, toIso) {
  const a = String(fromIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const b = String(toIso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!a || !b) return null;
  const t1 = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const t2 = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((t2 - t1) / 86400000);
}

/**
 * Resolve per-day coordinates for a trip (dayLocations -> first geocoded stop/stay -> trip fallback).
 */
export async function buildTripDayWeatherRequests({ db, tripId, userId }) {
  const trip = await db.get(
    `SELECT t.* FROM trips t
     LEFT JOIN trip_shares ts ON ts.trip_id = t.id AND ts.shared_with_user_id = ?
     WHERE t.id = ? AND (t.user_id = ? OR ts.shared_with_user_id = ?)`,
    [userId, tripId, userId, userId]
  );
  if (!trip) return { trip: null, requests: [] };

  const ownerId = trip.user_id;
  const [locations, places, items] = await Promise.all([
    db.all('SELECT id, name, latitude, longitude FROM locations WHERE user_id = ?', [ownerId]),
    db.all('SELECT id, location_id, name, latitude, longitude FROM places WHERE user_id = ?', [ownerId]),
    db.all('SELECT date, place_id, location_id, custom_lat, custom_lng, sequence_order FROM itinerary_items WHERE trip_id = ? ORDER BY sequence_order ASC', [trip.id])
  ]);

  const locById = new Map(locations.map((l) => [String(l.id), l]));
  const placeById = new Map(places.map((p) => [String(p.id), p]));
  const notesObj = safeParseJson(trip.notes, {});
  const dayLocations = notesObj.dayLocations || {};
  const hotels = notesObj.hotels || {};

  const length = Math.max(1, Number(trip.length) || 1);
  const startIso = trip.start_date && /^\d{4}-\d{2}-\d{2}/.test(trip.start_date)
    ? trip.start_date.slice(0, 10)
    : null;

  if (!startIso) return { trip, requests: [] };

  // Find a sensible trip-level fallback coordinate
  let fallbackCoord = null;
  for (const val of Object.values(dayLocations)) {
    const id = Array.isArray(val) ? val[0] : val;
    const loc = id ? locById.get(String(id)) : null;
    if (loc && loc.latitude != null && loc.longitude != null) {
      fallbackCoord = { lat: Number(loc.latitude), lon: Number(loc.longitude), locationName: loc.name };
      break;
    }
  }
  if (!fallbackCoord) {
    for (const it of items) {
      if (it.custom_lat != null && it.custom_lng != null) {
        fallbackCoord = { lat: Number(it.custom_lat), lon: Number(it.custom_lng), locationName: null };
        break;
      }
      const pl = it.place_id ? placeById.get(String(it.place_id)) : null;
      if (pl && pl.latitude != null && pl.longitude != null) {
        fallbackCoord = { lat: Number(pl.latitude), lon: Number(pl.longitude), locationName: locById.get(String(pl.location_id))?.name || pl.name };
        break;
      }
    }
  }

  const requests = [];
  for (let i = 0; i < length; i++) {
    const dateStr = addDaysIso(startIso, i);
    if (!dateStr) continue;

    let resolved = null;
    // 1. Assigned day location
    const rawDayLoc = dayLocations[dateStr];
    const dayLocId = Array.isArray(rawDayLoc) ? rawDayLoc[0] : rawDayLoc;
    if (dayLocId) {
      const loc = locById.get(String(dayLocId));
      if (loc && loc.latitude != null && loc.longitude != null) {
        resolved = { lat: Number(loc.latitude), lon: Number(loc.longitude), locationName: loc.name };
      }
    }

    // 2. Assigned hotel for the day
    if (!resolved && hotels[dateStr]) {
      const hPlace = placeById.get(String(hotels[dateStr]));
      if (hPlace && hPlace.latitude != null && hPlace.longitude != null) {
        resolved = { lat: Number(hPlace.latitude), lon: Number(hPlace.longitude), locationName: hPlace.name };
      }
    }

    // 3. First geocoded itinerary item on that day
    if (!resolved) {
      const dayItems = items.filter((it) => it.date === dateStr || it.date === `Day ${i + 1}`);
      for (const it of dayItems) {
        if (it.custom_lat != null && it.custom_lng != null) {
          resolved = { lat: Number(it.custom_lat), lon: Number(it.custom_lng), locationName: null };
          break;
        }
        const pl = it.place_id ? placeById.get(String(it.place_id)) : null;
        if (pl && pl.latitude != null && pl.longitude != null) {
          resolved = { lat: Number(pl.latitude), lon: Number(pl.longitude), locationName: locById.get(String(pl.location_id))?.name || pl.name };
          break;
        }
      }
    }

    // 4. Trip-level fallback
    if (!resolved && fallbackCoord) resolved = fallbackCoord;

    if (resolved && Number.isFinite(resolved.lat) && Number.isFinite(resolved.lon)) {
      requests.push({ date: dateStr, ...resolved });
    }
  }

  return { trip, requests };
}

/**
 * Non-blocking 3s Immich Memories fetcher.
 */
export async function fetchImmichMemoriesSafe(config) {
  if (!config || !config.immich_url || !config.immich_key) {
    return { configured: false, memories: [] };
  }

  const baseUrl = String(config.immich_url).replace(/\/$/, '');
  const apiKey = config.immich_key;

  const fetchEndpoint = (endpoint, timeoutMs = 3000) =>
    new Promise((resolve) => {
      try {
        const requestUrl = `${baseUrl}/api/${endpoint}`;
        const client = requestUrl.startsWith('https') ? https : http;
        const req = client.get(
          requestUrl,
          { headers: { 'x-api-key': apiKey, Accept: 'application/json' }, timeout: timeoutMs },
          (res) => {
            if (res.statusCode < 200 || res.statusCode >= 300) {
              res.resume();
              return resolve(null);
            }
            let raw = '';
            res.on('data', (chunk) => {
              raw += chunk;
              if (raw.length > 512 * 1024) req.destroy();
            });
            res.on('end', () => {
              try {
                resolve(JSON.parse(raw));
              } catch {
                resolve(null);
              }
            });
          }
        );
        req.on('timeout', () => {
          req.destroy();
          resolve(null);
        });
        req.on('error', () => resolve(null));
      } catch {
        resolve(null);
      }
    });

  const today = new Date();
  const isoFor = today.toISOString();
  const memoriesData = await fetchEndpoint(`memories?for=${encodeURIComponent(isoFor)}`, 3000);

  const normalized = [];
  if (Array.isArray(memoriesData)) {
    for (const mem of memoriesData) {
      const assets = Array.isArray(mem.assets) ? mem.assets : [];
      const leadAsset = assets[0];
      if (!leadAsset?.id) continue;
      const year = mem.data?.year || (leadAsset.fileCreatedAt ? new Date(leadAsset.fileCreatedAt).getFullYear() : null);
      const yearsAgo = year ? Math.max(1, today.getFullYear() - year) : null;
      normalized.push({
        id: mem.id || leadAsset.id,
        assetId: leadAsset.id,
        thumbUrl: `/api/immich/asset/thumbnail/${leadAsset.id}`,
        title: yearsAgo ? `${yearsAgo} ${yearsAgo === 1 ? 'Year' : 'Years'} Ago Today` : 'Immich Memory',
        subtitle: leadAsset.exifInfo?.city
          ? [leadAsset.exifInfo.city, leadAsset.exifInfo.country].filter(Boolean).join(', ')
          : (year ? `Captured in ${year}` : 'From your Immich archive'),
        year,
        assetCount: assets.length
      });
    }
  }

  return {
    configured: true,
    memories: normalized.slice(0, 6)
  };
}

/**
 * Aggregate full Home Page dashboard payload in a single fast call.
 */
export async function computeHomeSummary({ db, userId }) {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [
    userRow,
    config,
    ownTrips,
    sharedTrips,
    locations,
    places,
    collectionsCountRow,
    pendingAiRow,
    pendingGuidesRow,
    userAddresses,
    latestPing,
    entityPhotos
  ] = await Promise.all([
    db.get('SELECT username, display_name FROM users WHERE id = ?', [userId]),
    db.get('SELECT * FROM user_configs WHERE user_id = ?', [userId]),
    db.all('SELECT * FROM trips WHERE user_id = ? ORDER BY start_date ASC, created_at DESC', [userId]),
    db.all(
      `SELECT t.*, ts.permission AS shared_permission, u.display_name AS owner_display_name, u.username AS owner_username
       FROM trips t
       INNER JOIN trip_shares ts ON ts.trip_id = t.id
       INNER JOIN users u ON u.id = t.user_id
       WHERE ts.shared_with_user_id = ?`,
      [userId]
    ),
    db.all(
      'SELECT id, name, state, country, latitude, longitude, visited, is_folder, notes, local_file_data, created_at FROM locations WHERE user_id = ? AND (is_archived IS NULL OR is_archived = 0) ORDER BY created_at DESC',
      [userId]
    ),
    db.all(
      'SELECT id, location_id, name, category, latitude, longitude, visited, notes, local_file_data, created_at FROM places WHERE user_id = ? AND (is_archived IS NULL OR is_archived = 0) ORDER BY created_at DESC',
      [userId]
    ),
    db.get('SELECT COUNT(*) AS cnt FROM collections WHERE user_id = ?', [userId]),
    db.get("SELECT COUNT(*) AS cnt FROM ai_imports WHERE user_id = ? AND status = 'pending'", [userId]),
    db.get("SELECT COUNT(*) AS cnt FROM saved_markdowns WHERE user_id = ? AND status = 'pending'", [userId]),
    db.all('SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at ASC', [userId]),
    db.get('SELECT latitude, longitude, timestamp FROM gps_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 1', [userId]),
    db.all(
      `SELECT ep.entity_id, ep.file_path, ep.is_featured
       FROM entity_photos ep
       WHERE ep.entity_id IN (SELECT id FROM locations WHERE user_id = ? UNION SELECT id FROM places WHERE user_id = ?)
       ORDER BY ep.is_featured DESC, ep.created_at DESC`,
      [userId, userId]
    )
  ]);

  const photoByEntity = new Map();
  for (const ph of entityPhotos) {
    if (!photoByEntity.has(String(ph.entity_id)) && ph.file_path) {
      photoByEntity.set(String(ph.entity_id), ph.file_path);
    }
  }

  const getEntityPhoto = (entity) => entity?.local_file_data || photoByEntity.get(String(entity?.id)) || null;
  const locById = new Map(locations.map((l) => [String(l.id), l]));

  const aiConfigured = isAiConfigured(config?.ai_settings);
  const immichConfigured = Boolean(config?.immich_url && config?.immich_key);
  const weatherEnabled = config?.weather_enabled !== 0;
  const tempUnit = config?.temp_unit === 'F' ? 'F' : 'C';
  const defaultLandingPage = config?.default_landing_page || 'home';
  const includeOwnTracksAtlas = Boolean(config?.atlas_include_owntracks);

  // Pick spotlightTrip:
  // - Track user's explicitly starred Active Trip untouched (notes.isActive === true)
  // - Track any trip falling on today's date (dateActiveTrips[0])
  // - If a trip falls on today's date: spotlight it (labeled "Active Trip" if it IS the user's
  //   starred Active Trip, or "Today's Trip" if the user starred a different trip or none)
  // - Otherwise spotlight the user's starred Active Trip > Nearest Upcoming > Undated Draft > Most Recent Past
  const allTrips = [...ownTrips, ...sharedTrips];
  let spotlightRaw = null;
  let spotlightStatus = 'none';
  let isPinnedActive = false;

  const userActiveTrip = allTrips.find((t) => safeParseJson(t.notes, {}).isActive === true) || null;
  const dateActiveTrips = allTrips.filter((t) => {
    if (t.visited === 1 || !t.start_date) return false;
    const end = t.end_date || addDaysIso(t.start_date, Math.max(0, (Number(t.length) || 1) - 1)) || t.start_date;
    return t.start_date <= todayIso && end >= todayIso;
  });
  const upcomingTrips = allTrips
    .filter((t) => t.visited !== 1 && t.start_date && t.start_date > todayIso)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const undatedPlanned = allTrips.filter((t) => !t.start_date && t.visited !== 1);
  const pastTrips = allTrips
    .filter((t) => t.visited === 1 || (t.start_date && t.start_date < todayIso))
    .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')));

  if (dateActiveTrips.length > 0) {
    // If the user's starred Active Trip is among today's ongoing trips, prefer it directly
    const matchedPinnedToday = userActiveTrip
      ? dateActiveTrips.find((t) => String(t.id) === String(userActiveTrip.id))
      : null;
    spotlightRaw = matchedPinnedToday || dateActiveTrips[0];
    spotlightStatus = 'active';
    isPinnedActive = Boolean(userActiveTrip && String(spotlightRaw.id) === String(userActiveTrip.id));
  } else if (userActiveTrip) {
    spotlightRaw = userActiveTrip;
    spotlightStatus = 'active';
    isPinnedActive = true;
  } else if (upcomingTrips.length > 0) {
    spotlightRaw = upcomingTrips[0];
    spotlightStatus = 'upcoming';
  } else if (undatedPlanned.length > 0) {
    spotlightRaw = undatedPlanned[0];
    spotlightStatus = 'draft';
  } else if (pastTrips.length > 0) {
    spotlightRaw = pastTrips[0];
    spotlightStatus = 'completed';
  }

  // Build spotlightTrip summary
  let spotlightTrip = null;
  let destinationCoord = null;
  let destinationWeatherDate = todayIso;

  if (spotlightRaw) {
    const notesObj = safeParseJson(spotlightRaw.notes, {});
    const [stopsRows, resCountRow, notesCountRow, expRows] = await Promise.all([
      db.all('SELECT place_id, location_id, date FROM itinerary_items WHERE trip_id = ?', [spotlightRaw.id]),
      db.get('SELECT COUNT(*) AS cnt FROM reservations WHERE trip_id = ?', [spotlightRaw.id]),
      db.get('SELECT COUNT(*) AS cnt FROM trip_notes WHERE trip_id = ?', [spotlightRaw.id]),
      db.all('SELECT amount FROM expenses WHERE trip_id = ?', [spotlightRaw.id])
    ]);

    const placeById = new Map(places.map((p) => [String(p.id), p]));
    const destNames = [];
    const destSeen = new Set();
    const coverIsCustom = Boolean(notesObj.coverImage);
    const coverPhotoSet = new Set();
    if (coverIsCustom) {
      coverPhotoSet.add(notesObj.coverImage);
    }

    if (notesObj.dayLocations && typeof notesObj.dayLocations === 'object') {
      for (const val of Object.values(notesObj.dayLocations)) {
        const lid = Array.isArray(val) ? val[0] : val;
        const loc = lid ? locById.get(String(lid)) : null;
        if (loc) {
          if (!destSeen.has(loc.name)) {
            destSeen.add(loc.name);
            destNames.push(loc.name);
          }
          if (!coverIsCustom) {
            const lp = getEntityPhoto(loc);
            if (lp) coverPhotoSet.add(lp);
          }
          if (!destinationCoord && loc.latitude != null && loc.longitude != null) {
            destinationCoord = { lat: Number(loc.latitude), lon: Number(loc.longitude), label: loc.name };
          }
        }
      }
    }

    // Also pull location names / cover photos from trip locationIds & itinerary stops
    if (Array.isArray(notesObj.locationIds)) {
      for (const lid of notesObj.locationIds) {
        const loc = locById.get(String(lid));
        if (loc) {
          if (!destSeen.has(loc.name)) {
            destSeen.add(loc.name);
            destNames.push(loc.name);
          }
          if (!coverIsCustom) {
            const lp = getEntityPhoto(loc);
            if (lp) coverPhotoSet.add(lp);
          }
          if (!destinationCoord && loc.latitude != null && loc.longitude != null) {
            destinationCoord = { lat: Number(loc.latitude), lon: Number(loc.longitude), label: loc.name };
          }
        }
      }
    }
    if (!coverIsCustom) {
      for (const st of stopsRows) {
        if (coverPhotoSet.size >= 6) break;
        const pl = st.place_id ? placeById.get(String(st.place_id)) : null;
        if (pl) {
          const pp = getEntityPhoto(pl);
          if (pp) coverPhotoSet.add(pp);
          const parentLoc = pl.location_id ? locById.get(String(pl.location_id)) : null;
          if (parentLoc && !destSeen.has(parentLoc.name)) {
            destSeen.add(parentLoc.name);
            destNames.push(parentLoc.name);
          }
          if (!destinationCoord && pl.latitude != null && pl.longitude != null) {
            destinationCoord = { lat: Number(pl.latitude), lon: Number(pl.longitude), label: parentLoc?.name || pl.name };
          }
        }
      }
    }

    const coverPhotos = Array.from(coverPhotoSet).slice(0, 6);
    const coverPhoto = coverPhotos[0] || null;

    const daysUntil = spotlightRaw.start_date ? diffDaysIso(todayIso, spotlightRaw.start_date.slice(0, 10)) : null;
    const tripLength = Math.max(1, Number(spotlightRaw.length) || 1);
    const spotlightEndIso = spotlightRaw.start_date
      ? (spotlightRaw.end_date || addDaysIso(spotlightRaw.start_date.slice(0, 10), Math.max(0, tripLength - 1)) || spotlightRaw.start_date.slice(0, 10))
      : null;
    const isDateOngoing = Boolean(
      spotlightRaw.visited !== 1 &&
      spotlightRaw.start_date &&
      spotlightRaw.start_date.slice(0, 10) <= todayIso &&
      spotlightEndIso &&
      spotlightEndIso >= todayIso
    );
    const currentDayNum =
      isDateOngoing && daysUntil !== null && daysUntil <= 0
        ? Math.min(tripLength, Math.abs(daysUntil) + 1)
        : null;
    destinationWeatherDate =
      isDateOngoing && daysUntil !== null && daysUntil <= 0
        ? todayIso
        : (spotlightRaw.start_date ? spotlightRaw.start_date.slice(0, 10) : todayIso);

    const stopsCount = stopsRows.length;
    const reservationsCount = resCountRow?.cnt || 0;
    const notesCount = notesCountRow?.cnt || 0;
    const plannedBudget = Number(notesObj.plannedBudget) || 0;
    const budgetSpent = expRows.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

    // Lightweight readiness percentage aligned with TripOverviewTab concepts
    let readyChecks = 0;
    const totalChecks = 4;
    if (spotlightRaw.start_date) readyChecks++;
    if (stopsCount > 0) readyChecks++;
    if (reservationsCount > 0 || Object.keys(notesObj.hotels || {}).length > 0) readyChecks++;
    if (plannedBudget > 0 || notesCount > 0) readyChecks++;

    // Contextual pending items specifically for the spotlighted trip
    const pendingIssues = [];
    if (spotlightRaw.visited !== 1) {
      if (destNames.length === 0) {
        pendingIssues.push({ type: 'missing_location', label: 'No destination location assigned yet', cta: 'Assign location', targetTab: 'itinerary' });
      }
      if (!spotlightRaw.start_date) {
        pendingIssues.push({ type: 'missing_dates', label: 'Start date not set yet', cta: 'Set dates', targetTab: 'overview' });
      }
      if (stopsCount === 0) {
        pendingIssues.push({ type: 'no_stops', label: 'No stops planned in itinerary yet', cta: 'Plan stops', targetTab: 'itinerary' });
      }
      const hotelsMap = notesObj.hotels || {};
      const neededStayNights = Math.max(0, tripLength - 1);
      if (neededStayNights > 0 && spotlightRaw.start_date) {
        const missingStayDays = [];
        for (let d = 0; d < neededStayNights; d++) {
          const dIso = addDaysIso(spotlightRaw.start_date.slice(0, 10), d);
          if (dIso && !hotelsMap[dIso] && !hotelsMap[`Day ${d + 1}`]) {
            missingStayDays.push(d + 1);
          }
        }
        if (missingStayDays.length > 0 && missingStayDays.length < neededStayNights) {
          pendingIssues.push({
            type: 'missing_stay',
            label: `Day ${missingStayDays[0]} missing overnight stay`,
            cta: 'Add stay',
            targetTab: 'itinerary'
          });
        } else if (neededStayNights > 0 && Object.keys(hotelsMap).length === 0) {
          pendingIssues.push({
            type: 'missing_stay',
            label: 'No overnight stays assigned yet',
            cta: 'Add stay',
            targetTab: 'itinerary'
          });
        }
      }
      if (reservationsCount === 0 && daysUntil !== null && daysUntil >= 0 && daysUntil <= 30) {
        pendingIssues.push({ type: 'no_bookings', label: 'No flight/hotel bookings uploaded yet', cta: 'Add bookings', targetTab: 'reservations' });
      }
    }

    spotlightTrip = {
      id: spotlightRaw.id,
      name: spotlightRaw.name,
      start_date: spotlightRaw.start_date,
      end_date: spotlightRaw.end_date,
      length: tripLength,
      visited: spotlightRaw.visited === 1,
      status: spotlightStatus,
      isPinnedActive,
      isDateOngoing,
      daysUntil,
      currentDayNum,
      coverPhoto,
      coverPhotos,
      coverIsCustom,
      destinationNames: destNames.slice(0, 4),
      stopsCount,
      reservationsCount,
      notesCount,
      plannedBudget,
      budgetSpent: Math.round(budgetSpent * 100) / 100,
      baseCurrency: config?.base_currency || 'USD',
      readinessPct: Math.round((readyChecks / totalChecks) * 100),
      pendingIssues: pendingIssues.slice(0, 3),
      shared_permission: spotlightRaw.shared_permission || null
    };
  }

  // Deterministic Global "Needs Attention" Action Inbox across all incomplete trips + pending imports
  const attentionItems = [];
  const tripIds = allTrips.map((t) => t.id);
  const stopsCountByTrip = new Map();
  const resCountByTrip = new Map();
  if (tripIds.length > 0) {
    const placeholders = tripIds.map(() => '?').join(',');
    const [tripStopRows, tripResRows] = await Promise.all([
      db.all(`SELECT trip_id, COUNT(*) AS cnt FROM itinerary_items WHERE trip_id IN (${placeholders}) GROUP BY trip_id`, tripIds),
      db.all(`SELECT trip_id, COUNT(*) AS cnt FROM reservations WHERE trip_id IN (${placeholders}) GROUP BY trip_id`, tripIds)
    ]);
    for (const r of tripStopRows) stopsCountByTrip.set(String(r.trip_id), r.cnt || 0);
    for (const r of tripResRows) resCountByTrip.set(String(r.trip_id), r.cnt || 0);
  }

  for (const t of allTrips) {
    if (t.visited === 1) continue;
    const tNotes = safeParseJson(t.notes, {});
    const tLen = Math.max(1, Number(t.length) || 1);
    const tStops = stopsCountByTrip.get(String(t.id)) || 0;
    const tRes = resCountByTrip.get(String(t.id)) || 0;
    const endIso = t.end_date || (t.start_date ? addDaysIso(t.start_date.slice(0, 10), tLen - 1) : null);

    // 1. High-priority: Past trip not marked completed yet
    if (endIso && endIso < todayIso) {
      const daysOver = Math.abs(diffDaysIso(todayIso, endIso) || 0);
      attentionItems.push({
        id: `overdue_${t.id}`,
        priority: 1,
        tone: 'amber',
        kind: 'overdue_trip',
        tripId: t.id,
        title: `${t.name} ended ${daysOver === 1 ? 'yesterday' : `${daysOver} days ago`}`,
        subtitle: 'Mark completed to update your World Atlas & unpin active status',
        actionLabel: 'Mark Completed',
        targetTab: 'overview'
      });
      continue;
    }

    // 2. Upcoming / draft trip gaps
    const daysToStart = t.start_date ? diffDaysIso(todayIso, t.start_date.slice(0, 10)) : null;
    const hasDayLoc = Object.values(tNotes.dayLocations || {}).some(Boolean) || (Array.isArray(tNotes.locationIds) && tNotes.locationIds.length > 0);
    const hasHotels = Object.values(tNotes.hotels || {}).some(Boolean);
    const gaps = [];
    if (!t.start_date) gaps.push('missing dates');
    if (!hasDayLoc) gaps.push('no destination');
    if (tStops === 0) gaps.push('0 stops');
    else if (tLen > 1 && !hasHotels) gaps.push('no stays');
    if (tRes === 0 && daysToStart !== null && daysToStart >= 0 && daysToStart <= 30) gaps.push('0 bookings');

    if (gaps.length > 0) {
      attentionItems.push({
        id: `gaps_${t.id}`,
        priority: daysToStart !== null && daysToStart <= 14 ? 2 : 3,
        tone: 'violet',
        kind: 'incomplete_trip',
        tripId: t.id,
        title: `${t.name} · ${gaps.slice(0, 2).join(' & ')}`,
        subtitle: daysToStart !== null && daysToStart >= 0 ? `Starts in ${daysToStart} days` : 'Draft trip plan',
        actionLabel: tStops === 0 || !hasDayLoc ? 'Plan' : 'Open',
        targetTab: !t.start_date ? 'overview' : tStops === 0 || !hasDayLoc ? 'itinerary' : 'reservations'
      });
    }
  }

  const pendingImportsTotal = (pendingAiRow?.cnt || 0) + (pendingGuidesRow?.cnt || 0);
  if (pendingImportsTotal > 0) {
    attentionItems.push({
      id: 'pending_ai_imports',
      priority: 2,
      tone: 'blue',
      kind: 'ai_review',
      title: `${pendingImportsTotal} imported ${pendingImportsTotal === 1 ? 'item' : 'items'} ready to review`,
      subtitle: 'Approve extracted locations and places into your library',
      actionLabel: 'Review'
    });
  }

  attentionItems.sort((a, b) => a.priority - b.priority);

  const dismissedNotifications = safeParseJson(config?.dismissed_notifications, {});
  const nowMs = Date.now();
  const activeAttentionItems = attentionItems.filter((item) => {
    const entry = dismissedNotifications && typeof dismissedNotifications === 'object' ? dismissedNotifications[item.id] : null;
    if (!entry || typeof entry !== 'object') return true;
    if (entry.status === 'ignored') return false;
    if (entry.status === 'snoozed' && entry.until) {
      const untilMs = new Date(entry.until).getTime();
      if (Number.isFinite(untilMs) && untilMs > nowMs) return false;
    }
    return true;
  });

  // Resolve Ambient Current Location (OwnTracks within 30 days -> default user_addresses; zero browser GPS popup)
  let ambientLocation = null;
  const thirtyDaysAgoSec = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60;
  if (latestPing && latestPing.timestamp >= thirtyDaysAgoSec && latestPing.latitude != null && latestPing.longitude != null) {
    const pLat = Number(latestPing.latitude);
    const pLon = Number(latestPing.longitude);
    // Match against nearest saved location within 60 km for friendly city name
    let nearestLabel = null;
    let bestKm = 60;
    for (const loc of locations) {
      if (loc.is_folder === 1 || loc.latitude == null || loc.longitude == null) continue;
      const km = computeHaversineKm(pLat, pLon, Number(loc.latitude), Number(loc.longitude));
      if (km < bestKm) {
        bestKm = km;
        nearestLabel = loc.name;
      }
    }
    if (!nearestLabel) {
      for (const addr of userAddresses) {
        if (addr.latitude == null || addr.longitude == null) continue;
        const km = computeHaversineKm(pLat, pLon, Number(addr.latitude), Number(addr.longitude));
        if (km < 40) {
          nearestLabel = addr.label || addr.address?.split(',')[0];
          break;
        }
      }
    }
    const countryObj = resolveCountryFromCoords(pLat, pLon);
    ambientLocation = {
      source: 'owntracks',
      label: nearestLabel || (countryObj ? countryObj.name : 'Current Location'),
      lat: pLat,
      lon: pLon
    };
  } else if (userAddresses.length > 0) {
    const addr = userAddresses.find((a) => a.is_default === 1) || userAddresses[0];
    if (addr && addr.latitude != null && addr.longitude != null) {
      const cityGuess = addr.address
        ? addr.address.split(',').map((s) => s.trim()).filter(Boolean)[0]
        : addr.label;
      ambientLocation = {
        source: 'home_address',
        label: addr.label && addr.label.toLowerCase() !== 'home' ? addr.label : (cityGuess || 'Home'),
        lat: Number(addr.latitude),
        lon: Number(addr.longitude)
      };
    }
  }

  // Check ~50 km weather deduplication between ambientLocation and spotlightTrip destination
  let weatherDeduplicated = false;
  if (ambientLocation && destinationCoord) {
    const kmBetween = computeHaversineKm(
      ambientLocation.lat,
      ambientLocation.lon,
      destinationCoord.lat,
      destinationCoord.lon
    );
    if (kmBetween <= 50 && (spotlightStatus === 'active' || (spotlightTrip?.daysUntil != null && spotlightTrip.daysUntil <= 1))) {
      weatherDeduplicated = true;
    }
  }

  // Parallel compute: Mini Atlas + Dual Weather
  const [atlasFull, ambientWeather, destinationWeatherMap] = await Promise.all([
    computeAtlasSummary({ db, userId, includeOwnTracks: includeOwnTracksAtlas }),
    weatherEnabled && ambientLocation
      ? getPointWeather(ambientLocation.lat, ambientLocation.lon)
      : Promise.resolve(null),
    weatherEnabled && destinationCoord && !weatherDeduplicated
      ? getTripDaysWeather([{ date: destinationWeatherDate, lat: destinationCoord.lat, lon: destinationCoord.lon, locationName: destinationCoord.label }])
      : Promise.resolve({})
  ]);

  const destinationWeather = destinationWeatherMap?.[destinationWeatherDate] || null;

  // Build Tier 1 Travel DNA Curated For You (works 100% without AI)
  const unvisitedLocs = locations.filter((l) => l.is_folder !== 1 && l.visited !== 1);
  const unvisitedPlaces = places.filter((p) => p.visited !== 1);
  const topDnaKeys = new Set((atlasFull.travelDna?.topCategories || []).slice(0, 2).map((c) => c.key));

  const curatedPicks = [];
  // Prefer unvisited places whose category matches top Travel DNA
  const scoredPlaces = unvisitedPlaces
    .map((p) => {
      const parent = locById.get(String(p.location_id));
      const photo = getEntityPhoto(p) || getEntityPhoto(parent);
      const catLower = String(p.category || '').toLowerCase();
      let score = photo ? 3 : 0;
      if (p.notes) score += 1;
      for (const dnaKey of topDnaKeys) {
        if (catLower.includes(dnaKey.slice(0, 4))) score += 4;
      }
      return { place: p, parent, photo, score };
    })
    .sort((a, b) => b.score - a.score);

  const usedLocs = new Set();
  for (const sp of scoredPlaces) {
    if (curatedPicks.length >= 4) break;
    const locKey = sp.parent?.id || sp.place.id;
    if (usedLocs.has(locKey)) continue;
    usedLocs.add(locKey);
    const resolvedC = resolveCountry({
      country: sp.parent?.country,
      name: sp.parent?.name,
      latitude: sp.place.latitude ?? sp.parent?.latitude,
      longitude: sp.place.longitude ?? sp.parent?.longitude
    });
    curatedPicks.push({
      id: sp.place.id,
      entityType: 'place',
      locationId: sp.parent?.id || sp.place.location_id,
      title: sp.place.name,
      subtitle: [sp.parent?.name, sp.parent?.country || resolvedC?.name].filter(Boolean).join(', '),
      category: sp.place.category || 'Attraction',
      flag: resolvedC ? iso2ToFlagEmoji(resolvedC.iso2) : '📍',
      photo: sp.photo,
      reason: `Saved bucket-list ${sp.place.category || 'gem'}`
    });
  }

  if (curatedPicks.length < 4) {
    for (const loc of unvisitedLocs) {
      if (curatedPicks.length >= 4) break;
      if (usedLocs.has(loc.id)) continue;
      usedLocs.add(loc.id);
      const resolvedC = resolveCountry({
        country: loc.country,
        name: loc.name,
        latitude: loc.latitude,
        longitude: loc.longitude
      });
      curatedPicks.push({
        id: loc.id,
        entityType: 'location',
        locationId: loc.id,
        title: loc.name,
        subtitle: [loc.state, loc.country || resolvedC?.name].filter(Boolean).join(', ') || 'Bucket List Destination',
        category: 'Destination',
        flag: resolvedC ? iso2ToFlagEmoji(resolvedC.iso2) : '🌍',
        photo: getEntityPhoto(loc),
        reason: 'On your unvisited wishlist'
      });
    }
  }

  // Build Local Library Throwback (graceful zero-error fallback when Immich is unconfigured or has no On-This-Day memory)
  const daySeed = Number(todayIso.replace(/-/g, '')) || 1;
  const completedTrips = ownTrips.filter((t) => t.visited === 1 || (t.end_date && t.end_date < todayIso));
  const visitedLocsWithPhotos = locations.filter((l) => l.is_folder !== 1 && l.visited === 1 && Boolean(getEntityPhoto(l)));

  let throwback = null;
  if (completedTrips.length > 0) {
    const chosen = completedTrips[daySeed % completedTrips.length];
    const notesObj = safeParseJson(chosen.notes, {});
    let photo = notesObj.coverImage || null;
    if (!photo && notesObj.dayLocations) {
      for (const val of Object.values(notesObj.dayLocations)) {
        const lid = Array.isArray(val) ? val[0] : val;
        const loc = lid ? locById.get(String(lid)) : null;
        if (loc && getEntityPhoto(loc)) {
          photo = getEntityPhoto(loc);
          break;
        }
      }
    }
    throwback = {
      source: 'local_trip',
      entityType: 'trip',
      entityId: chosen.id,
      title: chosen.name,
      subtitle: chosen.start_date ? `Journey from ${chosen.start_date.slice(0, 7)}` : 'Completed journey',
      badge: 'Memory Throwback',
      photo
    };
  } else if (visitedLocsWithPhotos.length > 0) {
    const chosen = visitedLocsWithPhotos[daySeed % visitedLocsWithPhotos.length];
    throwback = {
      source: 'local_location',
      entityType: 'location',
      entityId: chosen.id,
      title: chosen.name,
      subtitle: [chosen.state, chosen.country].filter(Boolean).join(', ') || 'Visited Destination',
      badge: 'Visited Highlight',
      photo: getEntityPhoto(chosen)
    };
  }

  // Recent items for quick resume
  const recentItems = [
    ...ownTrips.slice(0, 3).map((t) => ({
      type: 'trip',
      id: t.id,
      title: t.name,
      subtitle: t.start_date || `${t.length || 1}d trip`,
      created_at: t.created_at || ''
    })),
    ...locations.filter((l) => l.is_folder !== 1).slice(0, 4).map((l) => ({
      type: 'location',
      id: l.id,
      title: l.name,
      subtitle: l.country || l.state || 'Location',
      created_at: l.created_at || ''
    }))
  ]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 5);

  const countryStatuses = {};
  for (const [iso2, c] of Object.entries(atlasFull.countries || {})) {
    countryStatuses[iso2] = c.status;
  }

  return {
    userDisplayName: userRow?.display_name || userRow?.username || 'Traveler',
    aiConfigured,
    immichConfigured,
    weatherEnabled,
    tempUnit,
    defaultLandingPage,
    spotlightTrip,
    ambientLocation,
    ambientWeather,
    destinationWeather,
    weatherDeduplicated,
    miniAtlas: {
      visitedUnCount: atlasFull.kpis.visitedUnCount,
      totalUnCount: atlasFull.kpis.totalUnCount,
      worldPct: atlasFull.kpis.worldPct,
      continentsVisitedCount: atlasFull.kpis.continentsVisitedCount,
      plannedCount: atlasFull.kpis.plannedCount,
      unlockedStampsCount: atlasFull.kpis.unlockedStampsCount,
      totalStampsCount: atlasFull.kpis.totalStampsCount,
      travelDna: atlasFull.travelDna,
      countryStatuses
    },
    curatedPicks,
    throwback,
    quickInbox: {
      pendingAiImportsCount: pendingAiRow?.cnt || 0,
      pendingGuidesCount: pendingGuidesRow?.cnt || 0,
      totalTrips: allTrips.length,
      totalLocations: locations.filter((l) => l.is_folder !== 1).length,
      totalPlaces: places.length,
      totalCollections: collectionsCountRow?.cnt || 0
    },
    attentionItems: activeAttentionItems.slice(0, 8),
    dismissedNotifications: dismissedNotifications && typeof dismissedNotifications === 'object' ? dismissedNotifications : {},
    recentItems
  };
}
