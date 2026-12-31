/**
 * Active Trip resolution & Home Spotlight labeling helpers (v8.3.1).
 *
 * - Active Trip is ALWAYS strictly the trip explicitly starred by the user
 *   (`notes.isActive === true`) — never filtered out, re-sorted, or overwritten automatically.
 * - On the Home Page, when a trip falls on today's date and differs from the user's
 *   selected Active Trip (or no Active Trip is selected), it is labeled "Today's Trip"
 *   instead of "Active Trip".
 */

function parseTripNotesObject(notes) {
  if (!notes) return {};
  if (typeof notes === 'object') return notes;
  try {
    const parsed = JSON.parse(notes);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

/**
 * Return the trip explicitly starred by the user (`notes.isActive === true`)
 * without mutating, re-sorting, or dropping the user's selection.
 */
export function resolvePinnedActiveTrip(trips = []) {
  if (!Array.isArray(trips) || trips.length === 0) return null;
  return trips.find((t) => Boolean(t && parseTripNotesObject(t.notes).isActive === true)) || null;
}

/**
 * Clear the cached Home summary snapshot so switching back to Home after
 * explicitly starring/unstarring Active Trip or updating a trip never flashes stale data.
 */
export function clearCachedHomeSummary(userId = '') {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const uid =
      String(userId || '').trim() ||
      localStorage.getItem('tb_userId') ||
      sessionStorage.getItem('tb_session_userId') ||
      '';
    if (uid) {
      localStorage.removeItem(`tb_home_summary_v1_${uid}`);
    }
    localStorage.removeItem('tb_home_summary_v1_default');
  } catch (_) {}
}

/**
 * Compute consistent Home Page hero whisper, spotlight badge, and offline eyebrow copy.
 * - Uses "Active Trip" ONLY when the spotlighted trip is the user's starred Active Trip
 *   (`isPinnedActive === true`).
 * - Uses "Today's Trip" when the spotlighted trip falls on today's date and differs
 *   from the user's starred Active Trip (or none is starred).
 */
export function getHomeSpotlightCopy(spotlight) {
  if (!spotlight) {
    return { whisperText: '', statusPillText: '', offlineEyebrowText: '' };
  }

  if (spotlight.status === 'active') {
    const isPinned = Boolean(spotlight.isPinnedActive);
    const labelTitle = isPinned ? 'Active Trip' : "Today's Trip";
    const labelUpper = isPinned ? 'ACTIVE TRIP' : "TODAY'S TRIP";
    const whisperText = spotlight.currentDayNum
      ? `${labelTitle}: Day ${spotlight.currentDayNum} of ${spotlight.name}`
      : `${labelTitle}: ${spotlight.name}`;
    const statusPillText = spotlight.currentDayNum
      ? `${labelUpper} · DAY ${spotlight.currentDayNum} OF ${spotlight.length}`
      : labelUpper;
    return {
      whisperText,
      statusPillText,
      offlineEyebrowText: `${labelTitle} (Offline Ready)`
    };
  }

  if (spotlight.status === 'upcoming' && spotlight.daysUntil !== null && spotlight.daysUntil !== undefined) {
    const dayWord = spotlight.daysUntil === 1 ? 'day' : 'days';
    return {
      whisperText: `${spotlight.name} starts in ${spotlight.daysUntil} ${dayWord} · ${spotlight.readinessPct ?? 0}% ready`,
      statusPillText: `IN ${spotlight.daysUntil} ${spotlight.daysUntil === 1 ? 'DAY' : 'DAYS'}`,
      offlineEyebrowText: 'Cached Upcoming Trip'
    };
  }

  if (spotlight.status === 'completed') {
    return {
      whisperText: '',
      statusPillText: 'RECENT JOURNEY',
      offlineEyebrowText: 'Cached Trip'
    };
  }

  return {
    whisperText: spotlight.status === 'draft' ? `Draft trip in progress: ${spotlight.name}` : '',
    statusPillText: 'DRAFT TRIP',
    offlineEyebrowText: 'Cached Upcoming Trip'
  };
}
