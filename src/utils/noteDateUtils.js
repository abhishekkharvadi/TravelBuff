import { hasChecklistItems } from './checklistUtils.js';

/**
 * Pure Date-Aware Trip Notes Engine (v8.2.0)
 * Resolves which itinerary day(s) a trip note belongs to — either from an explicit
 * `note_date` assignment ('YYYY-MM-DD', 'Day N', or 'none') or via zero-dependency
 * auto-detection of day/date mentions strictly constrained to the trip's actual days.
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const EXPLICIT_DAY_RE = /^day\s*0?(\d{1,2})$/i;

const MONTH_TOKEN_GROUPS = [
  ['jan', 'january'],
  ['feb', 'february'],
  ['mar', 'march'],
  ['apr', 'april'],
  ['may'],
  ['jun', 'june'],
  ['jul', 'july'],
  ['aug', 'august'],
  ['sep', 'sept', 'september'],
  ['oct', 'october'],
  ['nov', 'november'],
  ['dec', 'december']
];

const SHORT_MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const WORD_ORDINAL_TO_NUM = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10
};

const MONTH_NAME_LOOKAHEAD =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

function parseIsoParts(iso) {
  if (typeof iso !== 'string') return null;
  const m = ISO_DATE_RE.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatShortIsoLabel(iso) {
  const parts = parseIsoParts(iso);
  if (!parts) return iso || '';
  return `${SHORT_MONTH_LABELS[parts.month - 1]} ${parts.day}`;
}

function normalizeDayNumber(dayObj, idx) {
  const n = Number(dayObj?.dayNumber);
  return Number.isFinite(n) && n >= 1 ? n : idx + 1;
}

/**
 * Resolve which itinerary day(s) a note applies to.
 * @param {object} note - trip_notes row ({ title, content, category, note_date })
 * @param {Array<{date: string, label?: string, dayNumber?: number, formattedDate?: string}>} itineraryDays
 * @returns {{ matched: boolean, source: 'explicit' | 'auto' | 'disabled' | null, matchedDays: Array<object>, explicitDate?: string }}
 */
export function resolveNoteMatchedDays(note, itineraryDays = []) {
  if (!note || !Array.isArray(itineraryDays) || itineraryDays.length === 0) {
    return { matched: false, source: null, matchedDays: [] };
  }

  const rawNoteDate = typeof note.note_date === 'string' ? note.note_date.trim() : '';

  if (rawNoteDate.toLowerCase() === 'none') {
    return { matched: false, source: 'disabled', matchedDays: [] };
  }

  // Priority 1: Explicit assignment on note.note_date
  if (rawNoteDate) {
    let matchedDay = itineraryDays.find(
      (d) => d && (d.date === rawNoteDate || d.label === rawNoteDate)
    );
    if (!matchedDay) {
      const dayMatch = EXPLICIT_DAY_RE.exec(rawNoteDate);
      if (dayMatch) {
        const targetNum = parseInt(dayMatch[1], 10);
        matchedDay = itineraryDays.find((d, idx) => normalizeDayNumber(d, idx) === targetNum);
      }
    }
    if (matchedDay) {
      return { matched: true, source: 'explicit', matchedDays: [matchedDay] };
    }
    // Explicit date was set (e.g. a pre-trip date outside the itinerary) — never fall back to auto-detection
    return { matched: false, source: 'explicit', matchedDays: [], explicitDate: rawNoteDate };
  }

  // Priority 2: Auto-detection from note title + content
  // Skip general Packing Checklists so suitcase lists don't clutter Today's Stops unless explicitly pinned
  if (hasChecklistItems(note.content) && String(note.category || '').toLowerCase() === 'packing') {
    return { matched: false, source: null, matchedDays: [] };
  }

  const text = `${note.title || ''}\n${note.content || ''}`;
  if (!text.trim()) {
    return { matched: false, source: null, matchedDays: [] };
  }

  const totalDays = itineraryDays.length;
  const matchedIdxSet = new Set();

  const addDayNumber = (n) => {
    if (!Number.isInteger(n) || n < 1 || n > totalDays) return;
    const idx = itineraryDays.findIndex((d, i) => normalizeDayNumber(d, i) === n);
    if (idx >= 0) matchedIdxSet.add(idx);
  };

  // 2a. Day ranges like "Day 2-3", "Day 2–4", "Day 2 to 4"
  const dayRangeRe = /\bday\s*0?(\d{1,2})\s*(?:-|–|—|to)\s*(?:day\s*)?0?(\d{1,2})\b/gi;
  let match;
  while ((match = dayRangeRe.exec(text)) !== null) {
    const startN = parseInt(match[1], 10);
    const endN = parseInt(match[2], 10);
    if (startN >= 1 && endN >= startN && endN <= totalDays && endN - startN <= 10) {
      for (let d = startN; d <= endN; d++) addDayNumber(d);
    }
  }

  // 2b. Single day markers like "Day 3", "Day 02", "Day #4", "Day-2"
  const dayMarkerRe = /\bday\s*[-#:]?\s*0?(\d{1,2})\b/gi;
  while ((match = dayMarkerRe.exec(text)) !== null) {
    addDayNumber(parseInt(match[1], 10));
  }

  // 2c. Shorthand uppercase "D3" / "D03" bounded by non-word boundaries (ignores "3D", "d3", "3 days")
  const shortDayRe = /(?:^|[\s([,:;\-])D0?(\d{1,2})(?=$|[\s)\],:;.\-!?/])/g;
  while ((match = shortDayRe.exec(text)) !== null) {
    addDayNumber(parseInt(match[1], 10));
  }

  // 2c-ii. Ordinal-before-day phrasings: "1st day", "3rd day", "2nd-3rd day", "third day", "last day", "final day"
  // Avoids matching calendar dates like "3rd day of October" or durations like "3 days".
  const ordinalNotMonthSuffix = `(?!\\s+of\\s+${MONTH_NAME_LOOKAHEAD}\\b)`;

  const numericOrdinalRangeRe = new RegExp(
    `\\b0?(\\d{1,2})(?:st|nd|rd|th)\\s*(?:-|–|—|to)\\s*0?(\\d{1,2})(?:st|nd|rd|th)\\s+days?\\b${ordinalNotMonthSuffix}`,
    'gi'
  );
  while ((match = numericOrdinalRangeRe.exec(text)) !== null) {
    const startN = parseInt(match[1], 10);
    const endN = parseInt(match[2], 10);
    if (startN >= 1 && endN >= startN && endN <= totalDays && endN - startN <= 10) {
      for (let d = startN; d <= endN; d++) addDayNumber(d);
    }
  }

  const numericOrdinalPairRe = new RegExp(
    `\\b0?(\\d{1,2})(?:st|nd|rd|th)\\s*(?:&|and)\\s*0?(\\d{1,2})(?:st|nd|rd|th)\\s+days?\\b${ordinalNotMonthSuffix}`,
    'gi'
  );
  while ((match = numericOrdinalPairRe.exec(text)) !== null) {
    addDayNumber(parseInt(match[1], 10));
    addDayNumber(parseInt(match[2], 10));
  }

  const numericOrdinalDayRe = new RegExp(
    `\\b0?(\\d{1,2})(?:st|nd|rd|th)\\s+day\\b${ordinalNotMonthSuffix}`,
    'gi'
  );
  while ((match = numericOrdinalDayRe.exec(text)) !== null) {
    addDayNumber(parseInt(match[1], 10));
  }

  const wordOrdinalDayRe = new RegExp(
    `\\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\\s+day\\b${ordinalNotMonthSuffix}`,
    'gi'
  );
  while ((match = wordOrdinalDayRe.exec(text)) !== null) {
    const num = WORD_ORDINAL_TO_NUM[match[1].toLowerCase()];
    if (num) addDayNumber(num);
  }

  const lastDayRe = new RegExp(`\\b(?:last|final)\\s+day\\b${ordinalNotMonthSuffix}`, 'gi');
  if (lastDayRe.test(text)) {
    addDayNumber(totalDays);
  }

  // Build lookup of dated itinerary days
  const datedDays = itineraryDays
    .map((d, idx) => ({ idx, dayObj: d, parts: parseIsoParts(d?.date) }))
    .filter((entry) => entry.parts !== null);

  if (datedDays.length > 0) {
    // 2d. Exact ISO dates (YYYY-MM-DD)
    const isoRe = /\b(\d{4}-\d{2}-\d{2})\b/g;
    while ((match = isoRe.exec(text)) !== null) {
      const iso = match[1];
      for (const entry of datedDays) {
        if (entry.dayObj.date === iso) {
          matchedIdxSet.add(entry.idx);
        }
      }
    }

    // 2e. Natural calendar dates constrained strictly to concrete trip dates
    // e.g. "Oct 14", "October 14th", "14 Oct", "14th of October", "Oct 14, 2026"
    for (const entry of datedDays) {
      const { year, month, day } = entry.parts;
      const monthTokens = MONTH_TOKEN_GROUPS[month - 1].map((t) => `${t}\\.?`).join('|');

      const monthFirstRe = new RegExp(
        `\\b(?:${monthTokens})\\s+0?${day}(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4})\\b)?`,
        'gi'
      );
      while ((match = monthFirstRe.exec(text)) !== null) {
        if (!match[1] || Number(match[1]) === year) {
          matchedIdxSet.add(entry.idx);
          break;
        }
      }
      if (matchedIdxSet.has(entry.idx)) continue;

      const dayFirstRe = new RegExp(
        `\\b0?${day}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${monthTokens})\\b(?:,?\\s*(\\d{4})\\b)?`,
        'gi'
      );
      while ((match = dayFirstRe.exec(text)) !== null) {
        if (!match[1] || Number(match[1]) === year) {
          matchedIdxSet.add(entry.idx);
          break;
        }
      }
    }

    // 2f. Numeric slash/dash dates (e.g. "14/10", "10/14", "14/10/2026", "10-14")
    // Constrained strictly against the trip's actual dates so DD/MM vs MM/DD is unambiguous.
    const numericDateRe = /(?:^|[^\d.\-/])(\d{1,2})([\/\-])(\d{1,2})(?:\2(\d{2}|\d{4}))?(?=$|[^\d.\-/])/g;
    while ((match = numericDateRe.exec(text)) !== null) {
      const a = parseInt(match[1], 10);
      const b = parseInt(match[3], 10);
      const rawYear = match[4];
      const normYear = rawYear
        ? (rawYear.length === 2 ? 2000 + parseInt(rawYear, 10) : parseInt(rawYear, 10))
        : null;

      for (const entry of datedDays) {
        const { year, month, day } = entry.parts;
        if (normYear !== null && normYear !== year) continue;
        if ((a === month && b === day) || (a === day && b === month)) {
          matchedIdxSet.add(entry.idx);
        }
      }
    }
  }

  const matchedDays = Array.from(matchedIdxSet)
    .sort((a, b) => a - b)
    .map((idx) => itineraryDays[idx]);

  return {
    matched: matchedDays.length > 0,
    source: matchedDays.length > 0 ? 'auto' : null,
    matchedDays
  };
}

/**
 * Check whether a trip note matches a specific active day on Trip Mode's Today tab.
 */
export function doesNoteMatchDay(note, displayDayStr, itineraryDays = []) {
  const resolved = resolveNoteMatchedDays(note, itineraryDays);
  if (!resolved.matched || !displayDayStr) {
    return { matches: false, source: resolved.source, matchedDays: resolved.matchedDays };
  }
  const activeDayObj = itineraryDays.find(
    (d) => d && (d.date === displayDayStr || d.label === displayDayStr)
  );
  const matches = resolved.matchedDays.some((d) => {
    if (!d) return false;
    if (d.date === displayDayStr) return true;
    if (activeDayObj && d.dayNumber === activeDayObj.dayNumber) return true;
    return false;
  });
  return { matches, source: resolved.source, matchedDays: resolved.matchedDays };
}

/**
 * Format a compact badge descriptor for a note card ("Day 3 · Oct 14" or "Auto · Day 3").
 */
export function formatNoteDateBadge(resolved) {
  if (!resolved || !resolved.matched || !Array.isArray(resolved.matchedDays) || resolved.matchedDays.length === 0) {
    return null;
  }
  const days = resolved.matchedDays;
  const formatSingle = (d) => {
    const dayNum = d.dayNumber ? `Day ${d.dayNumber}` : d.date;
    if (parseIsoParts(d.date)) {
      return `${dayNum} · ${formatShortIsoLabel(d.date)}`;
    }
    return dayNum;
  };

  if (resolved.source === 'explicit') {
    return {
      source: 'explicit',
      label: formatSingle(days[0])
    };
  }

  if (days.length === 1) {
    return {
      source: 'auto',
      label: `Auto · ${formatSingle(days[0])}`
    };
  }

  if (days.length === 2) {
    return {
      source: 'auto',
      label: `Auto · Day ${days[0].dayNumber}, Day ${days[1].dayNumber}`
    };
  }

  return {
    source: 'auto',
    label: `Auto · ${days.length} days`
  };
}

/**
 * Build `<select>` options for the Day / Date dropdown in Add/Edit Trip Note forms.
 */
export function buildNoteDateOptions(itineraryDays = []) {
  const options = [
    { value: '', label: '✨ Auto-detect from note text (Default)' }
  ];
  for (const day of itineraryDays) {
    if (!day?.date) continue;
    const shortDate = parseIsoParts(day.date) ? formatShortIsoLabel(day.date) : '';
    const label = shortDate
      ? `📅 Day ${day.dayNumber} (${shortDate})`
      : `📅 Day ${day.dayNumber}`;
    options.push({ value: day.date, label });
  }
  options.push({ value: 'none', label: "General (Don't pin to Today)" });
  return options;
}
