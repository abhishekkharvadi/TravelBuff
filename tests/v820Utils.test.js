import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHECKLIST_TEMPLATES,
  appendChecklistItem,
  buildChecklistMarkdownFromTemplate,
  hasChecklistItems,
  mergeChecklistItems,
  parseChecklist,
  removeChecklistItemAtLine,
  resetAllChecklistItems,
  sortNotesChecklistsFirst,
  toggleChecklistItemAtLine
} from '../src/utils/checklistUtils.js';

import {
  buildNoteDateOptions,
  doesNoteMatchDay,
  formatNoteDateBadge,
  resolveNoteMatchedDays
} from '../src/utils/noteDateUtils.js';

import { buildTripDateChangePatch } from '../src/components/trip/tripViewUtils.js';

import {
  computeHaversineMeters,
  detectCheckinCandidates,
  filterPlacesAwayFromAddresses,
  matchItineraryDateToTarget,
  resolveLocalDayUnixBounds,
  resolveTripDayNumber
} from '../utils/owntracksCheckin.js';

import { ALL_SEARCH_COUNTRIES, iso2ToFlagEmoji } from '../src/data/countryIndex.js';

test('countryIndex contains all 211 countries & microstates with flag helper', () => {
  assert.equal(ALL_SEARCH_COUNTRIES.length, 211);
  const jp = ALL_SEARCH_COUNTRIES.find((c) => c.iso2 === 'JP');
  assert.ok(jp);
  assert.equal(jp.name, 'Japan');
  assert.equal(jp.continent, 'Asia');
  assert.equal(iso2ToFlagEmoji('JP'), '🇯🇵');
  assert.equal(iso2ToFlagEmoji(''), '🌍');
});

test('checklistUtils parses mixed prose, uppercase [X], asterisk bullets, and nested items', () => {
  const md = [
    'Before flight:',
    '- [ ] Passport',
    '  - [X] Visa printout',
    '* [x] Chargers',
    '',
    'Hotel check-in at 3pm'
  ].join('\n');

  assert.equal(hasChecklistItems(md), true);
  assert.equal(hasChecklistItems('Plain prose note\n- regular bullet'), false);

  const parsed = parseChecklist(md);
  assert.equal(parsed.hasChecklist, true);
  assert.equal(parsed.totalCount, 3);
  assert.equal(parsed.checkedCount, 2);
  assert.equal(parsed.remainingCount, 1);
  assert.equal(parsed.percent, 67);
  assert.equal(parsed.items[1].indent, 1);
  assert.equal(parsed.blocks.length, 6);
  assert.equal(parsed.blocks[0].type, 'prose');
  assert.equal(parsed.blocks[1].type, 'task');
});

test('checklistUtils toggles strictly by lineIndex even with duplicate item text and preserves CRLF', () => {
  const md = '- [ ] Water\r\n- [ ] Water\r\nKeep hydrated';
  const toggledSecond = toggleChecklistItemAtLine(md, 1);
  assert.equal(toggledSecond, '- [ ] Water\r\n- [x] Water\r\nKeep hydrated');

  const toggledBack = toggleChecklistItemAtLine(toggledSecond, 1);
  assert.equal(toggledBack, md);
});

test('checklistUtils append, remove, reset, and template builder preserve structure', () => {
  const tmpl = CHECKLIST_TEMPLATES.find((t) => t.id === 'international_flight');
  assert.ok(tmpl);
  const md = buildChecklistMarkdownFromTemplate(tmpl);
  const parsed = parseChecklist(md);
  assert.equal(parsed.totalCount, tmpl.items.length);
  assert.equal(parsed.checkedCount, 0);

  const withExtra = appendChecklistItem(md, 'Travel pillow');
  assert.equal(parseChecklist(withExtra).totalCount, tmpl.items.length + 1);

  const toggled = toggleChecklistItemAtLine(withExtra, 0);
  assert.equal(parseChecklist(toggled).checkedCount, 1);

  const reset = resetAllChecklistItems(toggled);
  assert.equal(parseChecklist(reset).checkedCount, 0);

  const removed = removeChecklistItemAtLine(reset, 0);
  assert.equal(parseChecklist(removed).totalCount, tmpl.items.length);
});

test('owntracksCheckin resolves traveler local-day bounds accurately across timezones', () => {
  // Tokyo UTC+9 -> JS getTimezoneOffset() = -540
  const tokyo = resolveLocalDayUnixBounds('2026-10-13', -540);
  assert.equal(new Date(tokyo.startUnix * 1000).toISOString(), '2026-10-12T15:00:00.000Z');
  assert.equal(new Date(tokyo.endUnix * 1000).toISOString(), '2026-10-13T14:59:59.000Z');

  // New York UTC-5 -> JS getTimezoneOffset() = +300
  const nyc = resolveLocalDayUnixBounds('2026-10-13', 300);
  assert.equal(new Date(nyc.startUnix * 1000).toISOString(), '2026-10-13T05:00:00.000Z');
  assert.equal(new Date(nyc.endUnix * 1000).toISOString(), '2026-10-14T04:59:59.000Z');

  assert.equal(resolveTripDayNumber('2026-10-12', '2026-10-13'), 2);
  assert.equal(matchItineraryDateToTarget('Day 2 (13 Oct 2026)', '2026-10-13', 2), true);
  assert.equal(matchItineraryDateToTarget('Day 2', '2026-10-13', 2), true);
  assert.equal(matchItineraryDateToTarget('2026-10-13', '2026-10-13', 2), true);
  assert.equal(matchItineraryDateToTarget('2026-10-14', '2026-10-13', 2), false);
});

test('owntracksCheckin detects valid >=15m dwell within 150m and rejects drive-bys, short visits, noisy pings, and visited stops', () => {
  // Senso-ji Temple coordinates
  const sensojiLat = 35.714765;
  const sensojiLon = 139.796655;
  // ~2 km away
  const farLat = 35.730000;
  const farLon = 139.796655;
  // ~50m away
  const nearLat = 35.71515;
  const nearLon = 139.796655;

  assert.ok(computeHaversineMeters(sensojiLat, sensojiLon, nearLat, nearLon) < 100);
  assert.ok(computeHaversineMeters(sensojiLat, sensojiLon, farLat, farLon) > 1000);

  const stops = [
    { place_id: 'p-sensoji', location_id: 'loc-tokyo', place_name: 'Senso-ji Temple', latitude: sensojiLat, longitude: sensojiLon, visited: 0 },
    { place_id: 'p-driveby', location_id: 'loc-tokyo', place_name: 'Drive-By Shrine', latitude: 35.681236, longitude: 139.767125, visited: 0 },
    { place_id: 'p-visited', location_id: 'loc-tokyo', place_name: 'Already Visited Spot', latitude: sensojiLat, longitude: sensojiLon, visited: 1 }
  ];

  const baseTs = 1791853200; // 2026-10-13T01:00:00Z
  const gpsLogs = [
    // Drive-by #1 at 09:00 past Drive-By Shrine (only 1 ping)
    { latitude: 35.681236, longitude: 139.767125, accuracy: 15, timestamp: baseTs },
    // Far away pings in between
    { latitude: farLat, longitude: farLon, accuracy: 20, timestamp: baseTs + 600 },
    // Valid 24-min dwell near Senso-ji (with 1 noisy 500m accuracy ping & 1 brief 200m wobble ignored)
    { latitude: sensojiLat, longitude: sensojiLon, accuracy: 12, timestamp: baseTs + 1800 },
    { latitude: nearLat, longitude: nearLon, accuracy: 18, timestamp: baseTs + 1800 + 600 },
    { latitude: farLat, longitude: farLon, accuracy: 500, timestamp: baseTs + 1800 + 900 }, // noisy -> filtered!
    { latitude: sensojiLat, longitude: sensojiLon, accuracy: 10, timestamp: baseTs + 1800 + 1440 }, // +24 min
    // Drive away
    { latitude: farLat, longitude: farLon, accuracy: 15, timestamp: baseTs + 5000 },
    // Drive-by #2 at 17:00 past Drive-By Shrine (hours later, must NOT merge with morning ping!)
    { latitude: 35.681236, longitude: 139.767125, accuracy: 15, timestamp: baseTs + 28800 }
  ];

  const candidates = detectCheckinCandidates({ stops, gpsLogs });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].placeId, 'p-sensoji');
  assert.equal(candidates[0].dwellMinutes, 24);
  assert.equal(candidates[0].pingCount, 3);
});

test('owntracksCheckin ignores dwells shorter than 15 minutes', () => {
  const stops = [
    { place_id: 'p-short', location_id: 'loc-1', place_name: 'Quick Cafe', latitude: 35.714765, longitude: 139.796655, visited: 0 }
  ];
  const baseTs = 1791853200;
  const gpsLogs = [
    { latitude: 35.714765, longitude: 139.796655, accuracy: 15, timestamp: baseTs },
    { latitude: 35.714765, longitude: 139.796655, accuracy: 15, timestamp: baseTs + 14 * 60 } // 14 min < 15 min
  ];
  assert.deepEqual(detectCheckinCandidates({ stops, gpsLogs }), []);
});

test('checklistUtils mergeChecklistItems skips case-insensitive duplicates and preserves checked state', () => {
  const existing = 'Packing notes:\n- [x] Passport\n- [ ] Phone charger';
  const merged = mergeChecklistItems(existing, ['passport', '  PHONE   CHARGER ', 'Rain jacket', 'Rain jacket']);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.skippedCount, 3);
  assert.equal(merged.content, 'Packing notes:\n- [x] Passport\n- [ ] Phone charger\n- [ ] Rain jacket');

  const noOp = mergeChecklistItems(merged.content, ['Rain jacket', 'Passport']);
  assert.equal(noOp.addedCount, 0);
  assert.equal(noOp.skippedCount, 2);
  assert.equal(noOp.content, merged.content);
});

test('checklistUtils sortNotesChecklistsFirst always pins checklists above prose while preserving order', () => {
  const notes = [
    { id: 'n1', title: 'Hotel info', content: 'Check-in at 3pm' },
    { id: 'c1', title: 'Packing List', content: '- [ ] Passport\n- [x] Charger' },
    { id: 'n2', title: 'Train notes', content: 'Platform 9' },
    { id: 'c2', title: 'Souvenirs', content: '- [ ] Matcha' }
  ];
  const sorted = sortNotesChecklistsFirst(notes);
  assert.deepEqual(sorted.map((n) => n.id), ['c1', 'c2', 'n1', 'n2']);
});

test('noteDateUtils detects explicit dates, day markers, natural dates, and respects exclusions', () => {
  const itineraryDays = [
    { dayNumber: 1, date: '2026-10-12', label: 'Day 1 (12 Oct 2026)' },
    { dayNumber: 2, date: '2026-10-13', label: 'Day 2 (13 Oct 2026)' },
    { dayNumber: 3, date: '2026-10-14', label: 'Day 3 (14 Oct 2026)' },
    { dayNumber: 4, date: '2026-10-15', label: 'Day 4 (15 Oct 2026)' }
  ];

  // Explicit ISO date
  const explicitIso = resolveNoteMatchedDays(
    { title: 'Museum code', content: 'Entry barcode 1234', category: 'General', note_date: '2026-10-14' },
    itineraryDays
  );
  assert.equal(explicitIso.matched, true);
  assert.equal(explicitIso.source, 'explicit');
  assert.deepEqual(explicitIso.matchedDays.map((d) => d.date), ['2026-10-14']);
  assert.deepEqual(formatNoteDateBadge(explicitIso), { source: 'explicit', label: 'Day 3 · Oct 14' });

  // Explicit opt-out ('none') suppresses text auto-detection
  const optedOut = resolveNoteMatchedDays(
    { title: 'Day 3 ideas', content: 'Maybe Oct 14', category: 'General', note_date: 'none' },
    itineraryDays
  );
  assert.equal(optedOut.matched, false);
  assert.equal(optedOut.source, 'disabled');

  // Auto-detect Day marker, range, and shorthand D3 while ignoring "3D" / "3 days" / out-of-range
  const dayMarker = resolveNoteMatchedDays(
    { title: 'Ferry timing', content: 'Remember to board early on Day 2 and Day 4!', category: 'General' },
    itineraryDays
  );
  assert.equal(dayMarker.source, 'auto');
  assert.deepEqual(dayMarker.matchedDays.map((d) => d.dayNumber), [2, 4]);

  const dayRange = resolveNoteMatchedDays(
    { title: 'Kyoto pass', content: 'Active for Day 2-3', category: 'General' },
    itineraryDays
  );
  assert.deepEqual(dayRange.matchedDays.map((d) => d.dayNumber), [2, 3]);

  const shortD = resolveNoteMatchedDays(
    { title: 'D3 Dinner', content: 'Watch 3D movie for 3 days', category: 'General' },
    itineraryDays
  );
  assert.deepEqual(shortD.matchedDays.map((d) => d.dayNumber), [3]);

  const falsePositives = resolveNoteMatchedDays(
    { title: 'Camera notes', content: 'Buy 3D lens, stay for 3 days, check Day 9, visited Oct 14, 2025, 3rd day of May', category: 'General' },
    itineraryDays
  );
  assert.equal(falsePositives.matched, false);

  // Ordinal-before-day phrasings: "3rd day", "first day", "2nd and 3rd day", "last day"
  const numericOrdinal = resolveNoteMatchedDays(
    { title: 'Testing 1 of 3 on 3rd day', content: 'Testing this.', category: 'General' },
    itineraryDays
  );
  assert.equal(numericOrdinal.matched, true);
  assert.equal(numericOrdinal.source, 'auto');
  assert.deepEqual(numericOrdinal.matchedDays.map((d) => d.dayNumber), [3]);
  assert.equal(doesNoteMatchDay({ title: 'Testing 1 of 3 on 3rd day', content: 'Testing this.', category: 'General' }, '2026-10-14', itineraryDays).matches, true);

  const wordOrdinal = resolveNoteMatchedDays(
    { title: 'Arrival', content: 'Pick up rail pass on the first day and return pocket wifi on the last day.', category: 'General' },
    itineraryDays
  );
  assert.deepEqual(wordOrdinal.matchedDays.map((d) => d.dayNumber), [1, 4]);

  const ordinalPair = resolveNoteMatchedDays(
    { title: 'Pass', content: 'Valid on 2nd and 3rd day of trip', category: 'General' },
    itineraryDays
  );
  assert.deepEqual(ordinalPair.matchedDays.map((d) => d.dayNumber), [2, 3]);

  // Natural calendar dates & constrained numeric dates
  assert.equal(
    doesNoteMatchDay({ title: 'Tea Ceremony', content: 'Booked for 14 Oct at 2pm', category: 'General' }, '2026-10-14', itineraryDays).matches,
    true
  );
  assert.equal(
    doesNoteMatchDay({ title: 'Shinkansen', content: 'Departs 10/13 morning', category: 'Flight' }, '2026-10-13', itineraryDays).matches,
    true
  );
  assert.equal(
    doesNoteMatchDay({ title: 'Check-out', content: '15/10 luggage drop', category: 'Hotel' }, '2026-10-15', itineraryDays).matches,
    true
  );
  assert.equal(
    doesNoteMatchDay({ title: 'ISO note', content: '2026-10-12 arrival pickup', category: 'General' }, '2026-10-12', itineraryDays).matches,
    true
  );

  // General Packing Checklists skip auto-detection unless explicitly assigned a date
  const packingAuto = resolveNoteMatchedDays(
    { title: 'Packing List', content: '- [ ] Rain jacket for Day 2\n- [ ] Shoes', category: 'Packing' },
    itineraryDays
  );
  assert.equal(packingAuto.matched, false);

  const packingExplicit = resolveNoteMatchedDays(
    { title: 'Day 2 Hiking Pack', content: '- [ ] Rain jacket\n- [ ] Water', category: 'Packing', note_date: '2026-10-13' },
    itineraryDays
  );
  assert.equal(packingExplicit.matched, true);
  assert.equal(packingExplicit.source, 'explicit');

  const opts = buildNoteDateOptions(itineraryDays);
  assert.equal(opts.length, 6); // Auto + 4 days + General ('none')
  assert.equal(opts[0].value, '');
  assert.equal(opts[opts.length - 1].value, 'none');
});

test('buildTripDateChangePatch shifts explicit trip_notes.note_date and clamps shortened trips', () => {
  const oldTrip = { id: 'trip-1', name: 'Japan', start_date: '2026-10-12', end_date: '2026-10-15', length: 4, notes: '{}' };
  const tripNotes = [
    { id: 'n-day2', trip_id: 'trip-1', title: 'Day 2 note', content: 'Test', note_date: '2026-10-13' },
    { id: 'n-day4', trip_id: 'trip-1', title: 'Day 4 note', content: 'Test', note_date: '2026-10-15' },
    { id: 'n-auto', trip_id: 'trip-1', title: 'Auto note', content: 'Day 2', note_date: null },
    { id: 'n-none', trip_id: 'trip-1', title: 'General', content: 'Test', note_date: 'none' }
  ];

  // Shift start date forward by +5 days AND shorten from 4 days -> 3 days
  const patch = buildTripDateChangePatch({
    oldTrip,
    newStartDate: '2026-10-17',
    newLength: 3,
    tripNotes
  });

  assert.equal(patch.updatedTripNotes.length, 2);
  const shiftedDay2 = patch.updatedTripNotes.find((n) => n.id === 'n-day2');
  const clampedDay4 = patch.updatedTripNotes.find((n) => n.id === 'n-day4');
  assert.equal(shiftedDay2.note_date, '2026-10-18'); // Day 2 of new trip
  assert.equal(clampedDay4.note_date, '2026-10-19'); // Clamped to Day 3 (new final day)
});

test('owntracksCheckin detects Significant-Changes stationary gaps (Tiger Cave) while rejecting drive-bys & overnight gaps', () => {
  // Tiger Cave (Mahabalipuram) coordinates
  const tigerLat = 12.6606;
  const tigerLon = 80.2277;
  // ~1.5 km down East Coast Road (departure ping fired when leaving in Significant Changes mode)
  const departNearLat = 12.6475;
  const departNearLon = 80.2230;
  // ~22 km away (highway drive-by)
  const highwayFarLat = 12.8580;
  const highwayFarLon = 80.2277;

  const stops = [
    { place_id: 'p-tiger', location_id: 'loc-mahab', place_name: 'Tiger Cave', location_name: 'Mahabalipuram', latitude: tigerLat, longitude: tigerLon, visited: 0 }
  ];

  const baseTs = 1798274820; // 14:17 local
  // Case 1: Real Tiger Cave stay — 1 accurate ping at 14:17, next ping 64 min later 1.5 km away
  const tigerStay = detectCheckinCandidates({
    stops,
    gpsLogs: [
      { latitude: tigerLat, longitude: tigerLon, accuracy: 12, velocity: 0, timestamp: baseTs },
      { latitude: departNearLat, longitude: departNearLon, accuracy: 18, velocity: 40, timestamp: baseTs + 64 * 60 }
    ]
  });
  assert.equal(tigerStay.length, 1);
  assert.equal(tigerStay[0].placeId, 'p-tiger');
  assert.equal(tigerStay[0].detectionMethod, 'stationary_gap');
  assert.ok(tigerStay[0].dwellMinutes >= 60 && tigerStay[0].dwellMinutes <= 64, `Expected ~62 min, got ${tigerStay[0].dwellMinutes}`);

  // Case 2: Highway drive-by with velocity > 15 km/h -> REJECTED
  const fastDriveBy = detectCheckinCandidates({
    stops,
    gpsLogs: [
      { latitude: tigerLat, longitude: tigerLon, accuracy: 12, velocity: 55, timestamp: baseTs },
      { latitude: departNearLat, longitude: departNearLon, accuracy: 15, velocity: 55, timestamp: baseTs + 30 * 60 }
    ]
  });
  assert.deepEqual(fastDriveBy, []);

  // Case 3: Drive-by with velocity=null, next ping 22 km away 20 min later -> REJECTED by travel-time subtraction
  const noVelDriveBy = detectCheckinCandidates({
    stops,
    gpsLogs: [
      { latitude: tigerLat, longitude: tigerLon, accuracy: 12, velocity: null, timestamp: baseTs },
      { latitude: highwayFarLat, longitude: highwayFarLon, accuracy: 15, velocity: null, timestamp: baseTs + 20 * 60 }
    ]
  });
  assert.deepEqual(noVelDriveBy, []);

  // Case 4: Overnight phone-off gap (> 6 hours) -> REJECTED
  const overnightGap = detectCheckinCandidates({
    stops,
    gpsLogs: [
      { latitude: tigerLat, longitude: tigerLon, accuracy: 12, velocity: 0, timestamp: baseTs },
      { latitude: departNearLat, longitude: departNearLon, accuracy: 15, velocity: 0, timestamp: baseTs + 8 * 3600 }
    ]
  });
  assert.deepEqual(overnightGap, []);

  // Case 5: Live "currently dwelling today" trailing ping (nowUnix 25m after low-vel arrival) -> DETECTED
  const liveStay = detectCheckinCandidates({
    stops,
    gpsLogs: [
      { latitude: tigerLat, longitude: tigerLon, accuracy: 12, velocity: 0, timestamp: baseTs }
    ],
    nowUnix: baseTs + 25 * 60
  });
  assert.equal(liveStay.length, 1);
  assert.equal(liveStay[0].detectionMethod, 'live_stationary');
  assert.equal(liveStay[0].dwellMinutes, 25);

  // Without nowUnix (past date trailing ping with no departure ping) -> REJECTED
  const pastTrailing = detectCheckinCandidates({
    stops,
    gpsLogs: [
      { latitude: tigerLat, longitude: tigerLon, accuracy: 12, velocity: 0, timestamp: baseTs }
    ]
  });
  assert.deepEqual(pastTrailing, []);
});

test('filterPlacesAwayFromAddresses excludes saved library places within 150m of user Home/Work addresses', () => {
  const home = { latitude: 13.0827, longitude: 80.2707 };
  const places = [
    { place_id: 'p-home-cafe', latitude: 13.0830, longitude: 80.2709 }, // ~40m from home -> excluded
    { place_id: 'p-tiger', latitude: 12.6606, longitude: 80.2277 }      // ~47km from home -> kept
  ];
  const filtered = filterPlacesAwayFromAddresses(places, [home], 150);
  assert.deepEqual(filtered.map((p) => p.place_id), ['p-tiger']);
});
