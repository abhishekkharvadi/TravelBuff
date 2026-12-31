/**
 * Shared zero-dependency relevance-first search ranking engine (v8.3.1).
 *
 * Features:
 * - Diacritic / accent folding ("Zurich" -> "Zürich", "Sao Paulo" -> "São Paulo")
 * - Separator-aware tokenization ("senso ji" -> "Senso-ji")
 * - Multi-word AND matching across single or multiple fields ("kyoto temple")
 * - Bounded 1-edit Damerau-Levenshtein typo forgiveness on primary names (token len >= 4)
 * - Field-weighted scoring with human-friendly indirect match reason hints
 * - OSM Nominatim autocomplete ranking combining primary-name match + OSM importance
 */

const SPECIAL_CHAR_MAP = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ł: 'l'
};

const SPECIAL_CHAR_RE = /[ßæœøđðþł]/g;
const DIACRITIC_RE = /[\u0300-\u036f]/g;
const SEPARATOR_RE = /[-/'’.,:;()[\]{}|\\_+&#!?"]+/g;
const MULTISPACE_RE = /\s+/g;

/**
 * Normalize text for accent-insensitive, case-insensitive comparison.
 */
export function normalizeSearchText(value) {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim().toLowerCase();
  if (!raw) return '';
  return raw
    .replace(SPECIAL_CHAR_RE, (ch) => SPECIAL_CHAR_MAP[ch] || ch)
    .normalize('NFD')
    .replace(DIACRITIC_RE, '')
    .replace(MULTISPACE_RE, ' ')
    .trim();
}

/**
 * Replace common punctuation separators with spaces for word-boundary tokenization.
 */
export function normalizeTokenText(normText) {
  if (!normText) return '';
  return normText.replace(SEPARATOR_RE, ' ').replace(MULTISPACE_RE, ' ').trim();
}

/**
 * Split a raw search query into unique normalized word tokens.
 */
export function tokenizeQuery(rawQuery) {
  const spaced = normalizeTokenText(normalizeSearchText(rawQuery));
  if (!spaced) return [];
  const parts = spaced.split(' ').filter(Boolean);
  if (parts.length <= 1) return parts;
  const seen = new Set();
  const unique = [];
  for (const part of parts) {
    if (!seen.has(part)) {
      seen.add(part);
      unique.push(part);
    }
  }
  return unique;
}

/**
 * Fast, zero-allocation Damerau-Levenshtein distance <= 1 check
 * (handles 1 substitution, 1 insertion, 1 deletion, or 1 adjacent transposition).
 */
export function isWithinOneEdit(a, b) {
  if (a === b) return true;
  const lenA = a.length;
  const lenB = b.length;
  const diff = lenA - lenB;
  if (diff > 1 || diff < -1) return false;

  if (diff === 0) {
    let i = 0;
    while (i < lenA && a.charCodeAt(i) === b.charCodeAt(i)) i++;
    if (i === lenA) return true;
    // Check single substitution
    let j = i + 1;
    while (j < lenA && a.charCodeAt(j) === b.charCodeAt(j)) j++;
    if (j === lenA) return true;
    // Check adjacent transposition
    if (
      i + 1 < lenA &&
      a.charCodeAt(i) === b.charCodeAt(i + 1) &&
      a.charCodeAt(i + 1) === b.charCodeAt(i)
    ) {
      let k = i + 2;
      while (k < lenA && a.charCodeAt(k) === b.charCodeAt(k)) k++;
      return k === lenA;
    }
    return false;
  }

  // Length differs by exactly 1 (single insertion or deletion)
  const shorter = lenA < lenB ? a : b;
  const longer = lenA < lenB ? b : a;
  let s = 0;
  let l = 0;
  let skipped = false;
  while (s < shorter.length && l < longer.length) {
    if (shorter.charCodeAt(s) === longer.charCodeAt(l)) {
      s++;
      l++;
    } else if (!skipped) {
      skipped = true;
      l++;
    } else {
      return false;
    }
  }
  return true;
}

function matchSingleTokenAgainstCandidate(tok, candSpaced, candWords, allowFuzzy) {
  if (!tok || !candSpaced) return 0;
  if (candSpaced === tok) return 100;
  if (candSpaced.startsWith(tok)) {
    return 85 + Math.min(5, (tok.length / Math.max(candSpaced.length, 1)) * 5);
  }
  for (let i = 0; i < candWords.length; i++) {
    const w = candWords[i];
    if (w === tok) return 78 - Math.min(4, i * 0.5);
    if (w.startsWith(tok)) return 74 - Math.min(4, i * 0.5);
  }
  const idx = candSpaced.indexOf(tok);
  if (idx !== -1) {
    return 55 + Math.max(0, 3 - idx * 0.08);
  }
  if (allowFuzzy && tok.length >= 4) {
    for (let i = 0; i < candWords.length; i++) {
      const w = candWords[i];
      if (w.length >= 4 && Math.abs(w.length - tok.length) <= 1 && isWithinOneEdit(tok, w)) {
        return i === 0 ? 32 : 28;
      }
    }
    if (candWords.length === 1 && candSpaced.length >= 4 && isWithinOneEdit(tok, candSpaced)) {
      return 30;
    }
  }
  return 0;
}

/**
 * Score a single candidate string against a normalized query & its tokens.
 * Returns a number in [0, 100], where 0 means no match.
 */
export function scoreTextMatch(candidate, queryNorm, queryTokens, { allowFuzzy = false } = {}) {
  if (!candidate || !queryNorm) return 0;
  const candNorm = normalizeSearchText(candidate);
  if (!candNorm) return 0;

  const candSpaced = normalizeTokenText(candNorm);
  const querySpaced = normalizeTokenText(queryNorm);

  // 1. Exact full-string match
  if (candNorm === queryNorm || (querySpaced && candSpaced === querySpaced)) {
    return 100;
  }

  // 2. Starts-with prefix match (shorter/tighter completions rank higher)
  if (candNorm.startsWith(queryNorm) || (querySpaced && candSpaced.startsWith(querySpaced))) {
    const ratio = queryNorm.length / Math.max(candNorm.length, 1);
    return 85 + Math.min(5, ratio * 5);
  }

  const candWords = candSpaced ? candSpaced.split(' ') : [];

  // 3. Word-boundary prefix match (phrase or single token starting at any word boundary)
  if (querySpaced) {
    const boundaryNeedle = ` ${querySpaced}`;
    const boundaryIdx = candSpaced.indexOf(boundaryNeedle);
    if (boundaryIdx !== -1) {
      const wordsBefore = candSpaced.slice(0, boundaryIdx).split(' ').length;
      return 76 - Math.min(4, wordsBefore * 0.5);
    }
  }

  // 4. Contiguous substring match
  const subIdx = candNorm.indexOf(queryNorm);
  if (subIdx !== -1) {
    return 55 + Math.max(0, 3 - subIdx * 0.08);
  }
  if (querySpaced) {
    const spacedSubIdx = candSpaced.indexOf(querySpaced);
    if (spacedSubIdx !== -1) {
      return 55 + Math.max(0, 3 - spacedSubIdx * 0.08);
    }
  }

  // 5. Multi-word tokenized AND match (all tokens present in any order)
  const tokens = Array.isArray(queryTokens) && queryTokens.length > 0 ? queryTokens : tokenizeQuery(queryNorm);
  if (tokens.length > 1) {
    let sum = 0;
    let usedFuzzy = false;
    for (let t = 0; t < tokens.length; t++) {
      const tokScore = matchSingleTokenAgainstCandidate(tokens[t], candSpaced, candWords, allowFuzzy);
      if (tokScore <= 0) return 0;
      if (tokScore <= 32) usedFuzzy = true;
      sum += tokScore;
    }
    const avg = sum / tokens.length;
    return usedFuzzy ? Math.min(38, avg * 0.55) : Math.min(52, 36 + (avg / 100) * 16);
  }

  // 6. Single-token bounded 1-edit typo forgiveness on primary names (len >= 4)
  if (allowFuzzy && tokens.length === 1 && tokens[0].length >= 4) {
    const tok = tokens[0];
    for (let i = 0; i < candWords.length; i++) {
      const w = candWords[i];
      if (w.length >= 4 && Math.abs(w.length - tok.length) <= 1 && isWithinOneEdit(tok, w)) {
        return i === 0 ? 32 : 28;
      }
    }
    if (candNorm.length >= 4 && Math.abs(candNorm.length - tok.length) <= 1 && isWithinOneEdit(tok, candNorm)) {
      return 30;
    }
  }

  return 0;
}

const EMPTY_MATCH = Object.freeze({
  score: 0,
  bestField: null,
  isDirectPrimary: false,
  isIndirect: false,
  matchedText: '',
  matchHint: ''
});

/**
 * Evaluate an ordered list of weighted fields against a raw query.
 *
 * Each field descriptor may contain:
 * - key: string identifier
 * - values: string | Array<string | { text: string, label?: string }>
 * - weight: number (default 1.0)
 * - allowFuzzy: boolean (default false)
 * - isPrimary: boolean (default false; primary hits suppress indirect match hints)
 * - isIndirect: boolean (default false)
 * - makeHint: (matchedLabel: string) => string
 */
export function scoreWeightedFields(fields, rawQuery, { allowCrossFieldTokens = true } = {}) {
  const queryNorm = normalizeSearchText(rawQuery);
  if (!queryNorm) return EMPTY_MATCH;
  const queryTokens = tokenizeQuery(queryNorm);
  if (queryTokens.length === 0) return EMPTY_MATCH;

  let bestScore = 0;
  let bestField = null;
  let bestLabel = '';
  let hasDirectPrimary = false;

  const trackCrossField = allowCrossFieldTokens && queryTokens.length > 1;
  const tokenBest = trackCrossField ? new Array(queryTokens.length).fill(null) : null;

  for (let fIdx = 0; fIdx < fields.length; fIdx++) {
    const field = fields[fIdx];
    if (!field || field.values === null || field.values === undefined) continue;

    const weight = typeof field.weight === 'number' ? field.weight : 1;
    if (weight <= 0) continue;

    const rawValues = Array.isArray(field.values) ? field.values : [field.values];
    const allowFuzzy = Boolean(field.allowFuzzy);

    for (let vIdx = 0; vIdx < rawValues.length; vIdx++) {
      const entry = rawValues[vIdx];
      if (entry === null || entry === undefined) continue;
      const text = typeof entry === 'object' ? entry.text : entry;
      if (!text) continue;
      const label = typeof entry === 'object' ? (entry.label ?? entry.text ?? '') : String(entry);

      const rawScore = scoreTextMatch(text, queryNorm, queryTokens, { allowFuzzy });
      if (rawScore > 0) {
        if (field.isPrimary) hasDirectPrimary = true;
        const weighted = rawScore * weight;
        if (weighted > bestScore) {
          bestScore = weighted;
          bestField = field;
          bestLabel = String(label || text).trim();
        }
      }

      if (trackCrossField) {
        const candNorm = normalizeSearchText(text);
        if (!candNorm) continue;
        const candSpaced = normalizeTokenText(candNorm);
        const candWords = candSpaced ? candSpaced.split(' ') : [];

        for (let t = 0; t < queryTokens.length; t++) {
          const tokScore = matchSingleTokenAgainstCandidate(queryTokens[t], candSpaced, candWords, allowFuzzy);
          if (tokScore > 0) {
            const tokWeighted = tokScore * weight;
            if (!tokenBest[t] || tokWeighted > tokenBest[t].weighted) {
              tokenBest[t] = {
                weighted: tokWeighted,
                field,
                label: String(label || text).trim()
              };
            }
          }
        }
      }
    }
  }

  if (bestScore > 0) {
    const isIndirect = !hasDirectPrimary && Boolean(bestField?.isIndirect);
    const matchHint = isIndirect && typeof bestField?.makeHint === 'function'
      ? bestField.makeHint(bestLabel)
      : '';
    return {
      score: bestScore,
      bestField: bestField?.key || null,
      isDirectPrimary: hasDirectPrimary,
      isIndirect,
      matchedText: bestLabel,
      matchHint
    };
  }

  if (trackCrossField && tokenBest.every(Boolean)) {
    let sumWeighted = 0;
    let anyPrimary = false;
    let topHit = null;
    let topIndirectHit = null;

    for (let t = 0; t < tokenBest.length; t++) {
      const hit = tokenBest[t];
      sumWeighted += hit.weighted;
      if (hit.field.isPrimary) anyPrimary = true;
      if (!topHit || hit.weighted > topHit.weighted) topHit = hit;
      if (hit.field.isIndirect && (!topIndirectHit || hit.weighted > topIndirectHit.weighted)) {
        topIndirectHit = hit;
      }
    }

    const crossScore = (sumWeighted / tokenBest.length) * 0.78;
    const hintSource = topIndirectHit || (anyPrimary ? null : topHit);
    const isIndirect = Boolean(hintSource && hintSource.field.isIndirect);
    const matchHint = isIndirect && typeof hintSource.field.makeHint === 'function'
      ? hintSource.field.makeHint(hintSource.label)
      : '';

    return {
      score: crossScore,
      bestField: topHit?.field?.key || null,
      isDirectPrimary: anyPrimary,
      isIndirect,
      matchedText: hintSource?.label || topHit?.label || '',
      matchHint
    };
  }

  return EMPTY_MATCH;
}

/**
 * Score, filter, and rank items while retaining each item's match metadata.
 */
export function rankWithMeta(items, scorer, tieBreaker = null) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const scored = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const match = scorer(item, i);
    if (match && match.score > 0) {
      scored.push({ item, match, idx: i });
    }
  }
  scored.sort((a, b) => {
    const diff = b.match.score - a.match.score;
    if (Math.abs(diff) > 1e-6) return diff;
    if (tieBreaker) {
      const tb = tieBreaker(a.item, b.item);
      if (tb !== 0) return tb;
    }
    return a.idx - b.idx;
  });
  return scored;
}

/**
 * Score, filter, and rank items returning the ranked item array directly.
 */
export function rankByRelevance(items, scorer, tieBreaker = null) {
  return rankWithMeta(items, scorer, tieBreaker).map((entry) => entry.item);
}

/**
 * Convenience helper for single-label dropdown/picker ranking.
 */
export function rankSimpleOptions(options, query, getLabel, tieBreaker = null) {
  const queryNorm = normalizeSearchText(query);
  if (!queryNorm) return options || [];
  const queryTokens = tokenizeQuery(queryNorm);
  return rankByRelevance(
    options || [],
    (opt) => {
      const label = typeof getLabel === 'function' ? getLabel(opt) : String(opt ?? '');
      const score = scoreTextMatch(label, queryNorm, queryTokens, { allowFuzzy: true });
      return { score };
    },
    tieBreaker
  );
}

/**
 * Rank Quick Action commands for Home Search & Global Cmd+K Command Palette,
 * and determine whether Quick Actions should appear FIRST ahead of library results.
 *
 * Promotes Quick Actions to the top whenever a command matches strongly on its
 * label or primary keywords (e.g. "loc", "locations", "collections", "trips",
 * "settings", "atlas", "theme"), while preventing short (< 3 char) non-leading
 * incidental hits (e.g. "in" when searching for India) from hijacking top results.
 */
export function rankQuickCommands(commands, rawQuery, limit = 5) {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm || !Array.isArray(commands) || commands.length === 0) {
    return { commands: [], prioritizeFirst: false };
  }

  const ranked = rankWithMeta(
    commands,
    (cmd) => {
      const fields = [
        { key: 'label', values: cmd.label, weight: 1.0, allowFuzzy: true, isPrimary: true },
        { key: 'keywords', values: cmd.keywords, weight: 0.74 }
      ];
      if (qNorm.length >= 4 && cmd.meta) {
        fields.push({ key: 'meta', values: cmd.meta, weight: 0.35 });
      }
      return scoreWeightedFields(fields, rawQuery);
    },
    (a, b) => String(a?.label || '').localeCompare(String(b?.label || ''))
  );

  if (ranked.length === 0) {
    return { commands: [], prioritizeFirst: false };
  }

  const topMatch = ranked[0].match;
  const prioritizeFirst =
    qNorm.length >= 3
      ? Boolean(topMatch.isDirectPrimary || topMatch.score >= 52)
      : Boolean(topMatch.isDirectPrimary && topMatch.score >= 85);

  return {
    commands: ranked.slice(0, limit).map((entry) => entry.item),
    prioritizeFirst
  };
}

/**
 * Rank OpenStreetMap Nominatim autocomplete results by primary-name match + OSM importance.
 * Keeps all Nominatim results (does not drop items) while floating the strongest matches to the top.
 */
export function rankNominatimResults(results, rawQuery) {
  if (!Array.isArray(results) || results.length <= 1) return Array.isArray(results) ? results : [];
  const queryNorm = normalizeSearchText(rawQuery);
  if (!queryNorm) return results;
  const queryTokens = tokenizeQuery(queryNorm);

  const HIGH_VALUE_TYPES = new Set([
    'country', 'state', 'region', 'province', 'city', 'town', 'municipality',
    'village', 'island', 'archipelago', 'tourism', 'historic', 'monument', 'museum'
  ]);

  return results
    .map((item, idx) => {
      const displayName = String(item?.display_name || '');
      const primaryName = String(item?.name || displayName.split(',')[0] || '').trim();
      const primaryScore = scoreTextMatch(primaryName, queryNorm, queryTokens, { allowFuzzy: true });
      const displayScore = scoreTextMatch(displayName, queryNorm, queryTokens, { allowFuzzy: false }) * 0.45;
      const rawImportance = parseFloat(item?.importance);
      const importance = Number.isFinite(rawImportance) ? Math.max(0, Math.min(1, rawImportance)) : 0;
      const addrType = String(item?.addresstype || item?.type || item?.class || '').toLowerCase();
      const typeBonus = primaryScore > 0 && HIGH_VALUE_TYPES.has(addrType) ? 4 : 0;

      const totalScore = Math.max(primaryScore, displayScore) + importance * 25 + typeBonus;
      return { item, totalScore, idx };
    })
    .sort((a, b) => {
      const diff = b.totalScore - a.totalScore;
      if (Math.abs(diff) > 1e-6) return diff;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}
