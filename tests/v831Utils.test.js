import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isWithinOneEdit,
  normalizeSearchText,
  rankByRelevance,
  rankNominatimResults,
  rankQuickCommands,
  rankSimpleOptions,
  rankWithMeta,
  scoreTextMatch,
  scoreWeightedFields,
  tokenizeQuery
} from '../src/utils/searchRanking.js';

import { ALL_SEARCH_COUNTRIES } from '../src/data/countryIndex.js';

import {
  buildSettlementEmailPayload,
  buildTripSummaryEmailHtml,
  escapeEmailHtml,
  parseRecipientEmails,
  parseReservationDetailsForEmail
} from '../src/utils/tripEmailHtml.js';

import {
  TRAVELBUFF_WEBSITE_URL,
  normalizeEmailSettlementPayload,
  normalizeEmailSummaryPayload,
  parseEmailRecipientList,
  parseSafeInstanceUrl,
  wrapEmailLayout
} from '../utils/tripEmailPayload.js';

import {
  getHomeSpotlightCopy,
  resolvePinnedActiveTrip
} from '../src/utils/activeTripUtils.js';

// =========================================================================
// 1. Search Ranking Tests (src/utils/searchRanking.js)
// =========================================================================

test('normalizeSearchText folds accents, diacritics, and special Latin letters', () => {
  assert.equal(normalizeSearchText('Zürich'), 'zurich');
  assert.equal(normalizeSearchText('São Paulo'), 'sao paulo');
  assert.equal(normalizeSearchText('Café Crème'), 'cafe creme');
  assert.equal(normalizeSearchText('Malmö'), 'malmo');
  assert.equal(normalizeSearchText('Tromsø'), 'tromso');
  assert.equal(normalizeSearchText('Łódź'), 'lodz');
});

test('field-weighted scoring ranks exact Paris, France above newer city mentioning Paris in notes', () => {
  const cities = [
    {
      id: 'lyon',
      name: 'Lyon',
      country: 'France',
      created_at: '2026-12-30T10:00:00Z',
      notes: 'Often compared to Paris for its culinary scene and trains from Paris Gare de Lyon.',
      places: []
    },
    {
      id: 'paris',
      name: 'Paris',
      country: 'France',
      created_at: '2025-01-01T10:00:00Z',
      notes: 'Capital of France.',
      places: [{ name: 'Eiffel Tower', category: 'Landmark' }]
    },
    {
      id: 'tokyo',
      name: 'Tokyo',
      country: 'Japan',
      created_at: '2026-12-31T10:00:00Z',
      notes: 'Great food.',
      places: [{ name: 'Little Paris Bakery', category: 'Cafe' }]
    }
  ];

  const ranked = rankWithMeta(
    cities,
    (loc) =>
      scoreWeightedFields(
        [
          { key: 'name', values: loc.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
          { key: 'country', values: loc.country, weight: 0.62 },
          {
            key: 'directPlaces',
            values: loc.places.map((p) => ({ text: p.name, label: p.name })),
            weight: 0.48,
            isIndirect: true,
            makeHint: (lbl) => `Matched place: ${lbl}`
          },
          {
            key: 'notes',
            values: loc.notes,
            weight: 0.2,
            isIndirect: true,
            makeHint: () => 'Matched in notes'
          }
        ],
        'paris'
      ),
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );

  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].item.id, 'paris');
  assert.equal(ranked[0].match.isIndirect, false);
  assert.equal(ranked[0].match.matchHint, '');

  // Place hit outranks notes-only hit and exposes indirect match hint
  assert.equal(ranked[1].item.id, 'tokyo');
  assert.equal(ranked[1].match.isIndirect, true);
  assert.equal(ranked[1].match.matchHint, 'Matched place: Little Paris Bakery');

  assert.equal(ranked[2].item.id, 'lyon');
  assert.equal(ranked[2].match.isIndirect, true);
  assert.equal(ranked[2].match.matchHint, 'Matched in notes');
});

test('diacritic-insensitive, separator-aware, and cross-field multi-word matching work cleanly', () => {
  const zurichMatch = scoreWeightedFields(
    [{ key: 'name', values: 'Zürich', weight: 1.0, allowFuzzy: true, isPrimary: true }],
    'zurich'
  );
  assert.equal(zurichMatch.score, 100);

  const sensoMatch = scoreWeightedFields(
    [{ key: 'name', values: 'Senso-ji Temple', weight: 1.0, allowFuzzy: true, isPrimary: true }],
    'senso ji'
  );
  assert.ok(sensoMatch.score >= 85);

  // Cross-field multi-word query ("kyoto temple") matches location name + child place
  const cross = scoreWeightedFields(
    [
      { key: 'name', values: 'Kyoto', weight: 1.0, allowFuzzy: true, isPrimary: true },
      {
        key: 'places',
        values: [{ text: 'Kiyomizu-dera Temple', label: 'Kiyomizu-dera Temple' }],
        weight: 0.48,
        isIndirect: true,
        makeHint: (lbl) => `Matched place: ${lbl}`
      }
    ],
    'kyoto temple'
  );
  assert.ok(cross.score > 0);
  assert.equal(cross.matchHint, 'Matched place: Kiyomizu-dera Temple');
});

test('1-edit typo forgiveness works on primary names (len >= 4) without short-query false positives', () => {
  assert.equal(isWithinOneEdit('tokoy', 'tokyo'), true);
  assert.equal(isWithinOneEdit('barcelna', 'barcelona'), true);
  assert.equal(isWithinOneEdit('paros', 'paris'), true);
  assert.equal(isWithinOneEdit('paris', 'london'), false);

  const fuzzyHit = scoreTextMatch('Tokyo', 'tokoy', tokenizeQuery('tokoy'), { allowFuzzy: true });
  assert.ok(fuzzyHit > 0);

  // Short queries (< 4 chars) must NOT fuzzy-match unrelated words
  const shortNoFuzzy = scoreTextMatch('Oman', 'in', tokenizeQuery('in'), { allowFuzzy: true });
  assert.equal(shortNoFuzzy, 0);
});

test('ranking ALL_SEARCH_COUNTRIES before slicing returns India #1 for "in" and US #1 for "us"', () => {
  const rankCountries = (rawQ) => {
    const q = normalizeSearchText(rawQ);
    const tokens = tokenizeQuery(rawQ);
    return rankByRelevance(
      ALL_SEARCH_COUNTRIES,
      (c) => {
        const isoExact = c.iso2.toLowerCase() === q ? 100 : 0;
        const nameScore = scoreTextMatch(c.name, q, tokens, { allowFuzzy: true });
        return { score: Math.max(isoExact, nameScore) };
      },
      (a, b) => a.name.localeCompare(b.name)
    ).slice(0, 3);
  };

  const inResults = rankCountries('in');
  assert.equal(inResults[0].name, 'India');
  assert.equal(inResults[1].name, 'Indonesia');
  assert.ok(!inResults.some((c) => c.name === 'Argentina'));

  const usResults = rankCountries('us');
  assert.equal(usResults[0].iso2, 'US');
});

test('Collections ranking demotes indirect System Collection hits by 0.5x while keeping direct "Visited" #1', () => {
  const cols = [
    { id: 'sys-visited', name: 'Visited Places', isSystem: true, members: ['Japan', 'Kyoto'] },
    { id: 'sys-not', name: 'Not Visited', isSystem: true, members: ['Osaka'] },
    { id: 'user-jp', name: 'Japan 2026', isSystem: false, members: ['Kyoto', 'Tokyo'] }
  ];

  const rankCols = (q) =>
    rankWithMeta(cols, (col) => {
      const m = scoreWeightedFields(
        [
          { key: 'name', values: col.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
          {
            key: 'members',
            values: col.members.map((x) => ({ text: x, label: x })),
            weight: 0.42,
            isIndirect: true,
            makeHint: (lbl) => `Includes ${lbl}`
          }
        ],
        q
      );
      if (m.score > 0 && col.isSystem && !m.isDirectPrimary) {
        return { ...m, score: m.score * 0.5 };
      }
      return m;
    });

  const japanSearch = rankCols('Japan');
  assert.equal(japanSearch[0].item.id, 'user-jp');
  assert.equal(japanSearch[1].item.id, 'sys-visited');
  assert.equal(japanSearch[1].match.matchHint, 'Includes Japan');

  const visitedSearch = rankCols('Visited');
  assert.equal(visitedSearch[0].item.id, 'sys-visited');
  assert.equal(visitedSearch[0].match.matchHint, '');
});

test('rankNominatimResults floats primary-name + high-importance results above noisy matches', () => {
  const osmRaw = [
    { display_name: 'Paris Street, Random Suburb, Nowhere', importance: 0.12, addresstype: 'road' },
    { display_name: 'Paris, Texas, United States', importance: 0.55, addresstype: 'city' },
    { display_name: 'Paris, Île-de-France, France', importance: 0.92, addresstype: 'city' }
  ];

  const ranked = rankNominatimResults(osmRaw, 'Paris');
  assert.equal(ranked[0].display_name, 'Paris, Île-de-France, France');
  assert.equal(ranked[1].display_name, 'Paris, Texas, United States');
});

test('rankSimpleOptions ranks exact and prefix dropdown labels ahead of mid-string matches', () => {
  const opts = ['Argentina', 'Indiana', 'India', 'Indonesia', 'Bahrain'];
  const ranked = rankSimpleOptions(opts, 'india', (x) => x);
  assert.equal(ranked[0], 'India');
  assert.equal(ranked[1], 'Indiana');
});

test('rankQuickCommands prioritizes Quick Actions first for navigation queries without hijacking short country queries', () => {
  const cmds = [
    { id: 'cmd-trips', label: 'Open Trips', meta: 'All planned journeys', keywords: 'trips trip journeys itineraries' },
    { id: 'cmd-locations', label: 'Open Locations', meta: 'Folders, destinations & places', keywords: 'locations location library places destinations open locations' },
    { id: 'cmd-collections', label: 'Open Collections', meta: 'Curated place lists', keywords: 'collections collection curated lists open collections' },
    { id: 'cmd-notifications', label: 'Open Notifications & Inbox', meta: 'Alerts & pending tasks', keywords: 'notifications inbox bell alerts' },
    { id: 'cmd-home', label: 'Go to Home', meta: 'Command center', keywords: 'home dashboard' }
  ];

  const locRes = rankQuickCommands(cmds, 'Locations');
  assert.equal(locRes.prioritizeFirst, true);
  assert.equal(locRes.commands[0].label, 'Open Locations');

  const colRes = rankQuickCommands(cmds, 'col');
  assert.equal(colRes.prioritizeFirst, true);
  assert.equal(colRes.commands[0].label, 'Open Collections');

  // Short 2-char "in" should NOT promote Quick Actions above World Atlas Countries ("India")
  const inRes = rankQuickCommands(cmds, 'in');
  assert.equal(inRes.prioritizeFirst, false);

  // Direct 2-char starts-with ("go" -> "Go to Home") still prioritizes Quick Actions
  const goRes = rankQuickCommands(cmds, 'go');
  assert.equal(goRes.prioritizeFirst, true);
  assert.equal(goRes.commands[0].label, 'Go to Home');
});

// =========================================================================
// 2. Trip Email HTML & Payload Validation Tests
// =========================================================================

test('escapeEmailHtml escapes HTML/script injection payloads across all user fields', () => {
  assert.equal(
    escapeEmailHtml(`<script>alert("x&'y")</script>`),
    '&lt;script&gt;alert(&quot;x&amp;&#39;y&quot;)&lt;/script&gt;'
  );

  const built = buildTripSummaryEmailHtml({
    trip: { id: 't1', name: '<b>Tokyo</b>' },
    options: { budget: true, itinerary: true, reservations: true, expenses: true, expenseSplit: true, notes: true },
    plannedBudget: 1000,
    actualBudget: 250,
    totalGroupBudget: 500,
    baseCurrency: 'USD',
    itineraryDays: [{ date: '2026-05-01', dayNumber: 1, label: 'Day 1 · May 1' }],
    itineraries: [{ id: 'i1', trip_id: 't1', date: '2026-05-01', place_id: 'p1', sequence_order: 1, notes: '<img src=x onerror=alert(1)>' }],
    combinedPlaces: [{ id: 'p1', name: 'Senso-ji <script>bad()</script>', category: 'Temple & Shrine' }],
    reservations: [
      {
        id: 'r1',
        trip_id: 't1',
        type: 'Flight',
        title: 'JL <005>',
        details: JSON.stringify({ date: '2026-05-01', confirmation: 'PNR<99>', notes: 'Terminal 1 & Lounge' })
      }
    ],
    tripExpensesList: [
      { id: 'e1', trip_id: 't1', reservation_id: 'r1', date: '2026-05-01', category: 'Food', notes: 'Ramen "Deluxe" <hot>', amount: 25, currency: 'USD', paid_by: 'self' }
    ],
    expenseSplitSummary: {
      totalAllExpenses: 500,
      settlements: [{ fromFullName: 'Alice <A>', toFullName: 'Bob & Co', amount: 125 }],
      participants: [{ name: 'Alice <A>', totalPaid: 100, fairShare: 225, netBalance: -125 }]
    },
    notesList: [{ id: 'n1', trip_id: 't1', title: 'Tips <1>', category: 'General', content: 'Bring <b>umbrella</b>' }],
    getMemberName: () => 'Me <Owner>',
    formatDate: (d) => d
  });

  assert.equal(built.ok, true);
  assert.ok(!built.html.includes('<script>'));
  assert.ok(!built.html.includes('<img '));
  assert.ok(!built.html.includes('<b>umbrella</b>'));
  assert.ok(built.html.includes('Senso-ji &lt;script&gt;bad()&lt;/script&gt;'));
  assert.ok(built.html.includes('#PNR&lt;99&gt;'));
  assert.ok(built.html.includes('Terminal 1 &amp; Lounge'));
  // Ensure reservation JSON braces are parsed cleanly, not leaked as raw JSON
  assert.ok(!built.html.includes('"confirmation"'));
  // Ensure 2-layer cross-client Light/Dark contrast classes & off-white card surface (zero gradients, zero bare #ffffff)
  assert.ok(built.html.includes('background-color:#f3f6fa;color:#1e293b;'));
  assert.ok(built.html.includes('class="tb-email-section"'));
  assert.ok(built.html.includes('color:#0f172a;'));
  assert.ok(!built.html.includes('linear-gradient'));
  assert.ok(!built.html.includes('background-color:#ffffff'));
});

test('buildTripSummaryEmailHtml rejects 0 selected sections and renders empty-state card for 0 notes', () => {
  const noneChecked = buildTripSummaryEmailHtml({
    trip: { id: 't1', name: 'Trip' },
    options: { budget: false, itinerary: false, reservations: false, expenses: false, notes: false }
  });
  assert.equal(noneChecked.ok, false);
  assert.match(noneChecked.error, /select at least one trip section/i);

  const notesOnlyEmpty = buildTripSummaryEmailHtml({
    trip: { id: 't1', name: 'Trip' },
    options: { budget: false, itinerary: false, reservations: false, expenses: false, notes: true },
    notesList: []
  });
  assert.equal(notesOnlyEmpty.ok, true);
  assert.ok(notesOnlyEmpty.html.includes('No notes recorded for this trip.'));
});

test('parseRecipientEmails and parseReservationDetailsForEmail handle edge cases', () => {
  const parsed = parseRecipientEmails('alice@example.com, bob@example.com; ALICE@example.com, bad-email');
  assert.deepEqual(parsed.validEmails, ['alice@example.com', 'bob@example.com']);
  assert.deepEqual(parsed.invalidEmails, ['bad-email']);

  assert.deepEqual(parseReservationDetailsForEmail('Plain legacy text'), { notes: 'Plain legacy text' });
  assert.deepEqual(parseReservationDetailsForEmail(JSON.stringify({ confirmation: 'XYZ', notes: 'Gate 4' })), {
    confirmation: 'XYZ',
    notes: 'Gate 4'
  });
});

test('buildSettlementEmailPayload produces canonical snake_case payload matching backend contract', () => {
  const payload = buildSettlementEmailPayload({
    toEmailsRaw: 'alice@example.com, bob@example.com',
    baseCurrency: 'EUR',
    expenseSplitSummary: {
      totalAllExpenses: 420.5,
      participants: [
        { name: 'Alice', totalPaid: 300, fairShare: 210.25, netBalance: 89.75 },
        { name: 'Bob', totalPaid: 120.5, fairShare: 210.25, netBalance: -89.75 }
      ],
      settlements: [
        { fromFullName: 'Bob', toFullName: 'Alice', amount: 89.75, breakdownNote: 'Split share difference' }
      ]
    }
  });

  assert.deepEqual(payload.to_emails, ['alice@example.com', 'bob@example.com']);
  assert.equal(payload.currency, 'EUR');
  assert.equal(payload.total_spent, 420.5);
  assert.equal(payload.member_balances.length, 2);
  assert.deepEqual(payload.settlements[0], {
    from: 'Bob',
    to: 'Alice',
    amount: 89.75,
    note: 'Split share difference'
  });
});

test('backend payload normalizers accept canonical snake_case and legacy camelCase fallbacks', () => {
  // Canonical snake_case summary
  const sumSnake = normalizeEmailSummaryPayload({
    to_emails: ['traveler@example.com'],
    date_range: '2026-05-01 (5 days)',
    sections_html: '<div>Budget</div>'
  });
  assert.equal(sumSnake.ok, true);
  assert.deepEqual(sumSnake.payload.to_emails, ['traveler@example.com']);
  assert.equal(sumSnake.payload.date_range, '2026-05-01 (5 days)');
  assert.equal(sumSnake.payload.sections_html, '<div>Budget</div>');

  // Legacy camelCase summary fallback
  const sumCamel = normalizeEmailSummaryPayload({
    toEmail: 'legacy@example.com',
    tripDates: 'May 1 (5 days)',
    sectionsHtml: '<div>Itinerary</div>'
  });
  assert.equal(sumCamel.ok, true);
  assert.deepEqual(sumCamel.payload.to_emails, ['legacy@example.com']);
  assert.equal(sumCamel.payload.date_range, 'May 1 (5 days)');
  assert.equal(sumCamel.payload.sections_html, '<div>Itinerary</div>');

  // Empty summary rejection
  const sumInvalid = normalizeEmailSummaryPayload({ to_emails: '', sections_html: '   ' });
  assert.equal(sumInvalid.ok, false);
  assert.equal(sumInvalid.error, 'Recipient email(s) and selected trip sections are required.');

  // Legacy camelCase settlement fallback
  const setCamel = normalizeEmailSettlementPayload({
    toEmails: ['a@example.com'],
    baseCurrency: 'JPY',
    totalSpend: '15000',
    settlements: [{ fromName: 'Bob', toName: 'Alice', amount: '5000', breakdownNote: 'Hotel split' }]
  });
  assert.equal(setCamel.ok, true);
  assert.deepEqual(setCamel.payload.to_emails, ['a@example.com']);
  assert.equal(setCamel.payload.currency, 'JPY');
  assert.equal(setCamel.payload.total_spent, 15000);
  assert.deepEqual(setCamel.payload.settlements[0], {
    from: 'Bob',
    to: 'Alice',
    amount: 5000,
    note: 'Hotel split'
  });

  // Deduplication and email filtering
  assert.deepEqual(parseEmailRecipientList('a@b.com; A@B.COM, invalid, c@d.org'), ['a@b.com', 'c@d.org']);
});

// =========================================================================
// 3. Option A Audience-Aware Email Layout & Originating Instance Link Tests
// =========================================================================

test('parseSafeInstanceUrl distinguishes public domains from private/LAN hosts and rejects unsafe schemes', () => {
  const pub = parseSafeInstanceUrl('https://travel.example.com/');
  assert.ok(pub);
  assert.equal(pub.href, 'https://travel.example.com');
  assert.equal(pub.host, 'travel.example.com');
  assert.equal(pub.isPrivateOrLocal, false);

  for (const priv of [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://192.168.1.50:3000',
    'http://10.0.0.12:3000',
    'http://172.16.4.2:3000',
    'http://100.80.1.5:3000',
    'http://travelbuff.local:3000',
    'http://homeserver:3000'
  ]) {
    const parsed = parseSafeInstanceUrl(priv);
    assert.ok(parsed, `Expected valid parse for ${priv}`);
    assert.equal(parsed.isPrivateOrLocal, true, `Expected ${priv} to be flagged private/local`);
  }

  assert.equal(parseSafeInstanceUrl('javascript:alert(1)'), null);
  assert.equal(parseSafeInstanceUrl('not-a-url'), null);
  assert.equal(parseSafeInstanceUrl(''), null);
});

test('wrapEmailLayout external audience promotes Download TravelBuff and hides private LAN instance URLs', () => {
  const lanHtml = wrapEmailLayout('Japan Trip', 'Oct 10', '<p>Details</p>', {
    audience: 'external',
    instanceUrl: 'http://192.168.1.50:3000',
    publicShareToken: 'tok_abc123'
  });
  assert.ok(lanHtml.includes(`href="${TRAVELBUFF_WEBSITE_URL}"`));
  assert.ok(lanHtml.includes('Download TravelBuff</span></a>'));
  assert.ok(!lanHtml.includes('192.168.1.50'), 'Private LAN IP must never leak into external emails');
  assert.ok(!lanHtml.includes('tok_abc123'), 'Share link must not render when instance URL is private/local');
  assert.ok(lanHtml.includes('Sent by a self-hosted TravelBuff instance'));

  // Bulletproof 2-layer Light/Dark contrast checks (native dark CSS + Outlook [data-ogsc] + zero bare #ffffff + zero linear-gradient)
  assert.ok(!lanHtml.includes('linear-gradient'), 'Email layout must not use CSS linear-gradient behind text');
  assert.ok(!lanHtml.includes('bgcolor="#ffffff"'), 'Card/header must use off-white #fafbfc instead of bare #ffffff');
  assert.ok(!lanHtml.includes('background-color:#ffffff'), 'Card/header must not use bare background-color:#ffffff');
  assert.ok(lanHtml.includes('<meta name="color-scheme" content="light dark" />'));
  assert.ok(lanHtml.includes('@media (prefers-color-scheme: dark)'));
  assert.ok(lanHtml.includes('[data-ogsc] .tb-email-title'));
  assert.ok(lanHtml.includes('bgcolor="#fafbfc"'));
  assert.ok(lanHtml.includes('class="tb-email-title"'));
  assert.ok(lanHtml.includes('color:#0f172a;">Japan Trip</h1>'));
  assert.ok(lanHtml.includes('color:#475569;">Oct 10</p>'));
  assert.ok(lanHtml.includes('bgcolor="#4f46e5"'));

  const publicHtml = wrapEmailLayout('Japan Trip', 'Oct 10', '<p>Details</p>', {
    audience: 'external',
    instanceUrl: 'https://travel.myhome.org/',
    publicShareToken: 'tok_abc123'
  });
  assert.ok(publicHtml.includes(`href="${TRAVELBUFF_WEBSITE_URL}"`));
  assert.ok(publicHtml.includes('Download TravelBuff</span></a>'));
  assert.ok(publicHtml.includes('href="https://travel.myhome.org/#/share/tok_abc123"'));
  assert.ok(publicHtml.includes('View Live Interactive Itinerary'));
  assert.ok(publicHtml.includes('Sent from <a class="tb-email-footer-link" href="https://travel.myhome.org"'));
  assert.ok(publicHtml.includes('Open instance ↗'));
});

test('wrapEmailLayout internal audience keeps Open My TravelBuff deep-link and puts Download TravelBuff in footer', () => {
  const internalHtml = wrapEmailLayout('Alex shared a trip', 'Japan Trip', '<p>Hi</p>', {
    audience: 'internal',
    instanceUrl: 'http://192.168.1.50:3000',
    deepLinkPath: '#/trips/japan-trip'
  });
  assert.ok(internalHtml.includes('href="http://192.168.1.50:3000/#/trips/japan-trip"'));
  assert.ok(internalHtml.includes('Open My TravelBuff</span></a>'));
  assert.ok(internalHtml.includes(`href="${TRAVELBUFF_WEBSITE_URL}"`));
  assert.ok(internalHtml.includes('>Download TravelBuff</a>'));
  assert.ok(!internalHtml.includes('linear-gradient'));
});

// =========================================================================
// 4. Active Trip vs Today's Trip Resolution & Home Spotlight Copy Tests
// =========================================================================

test('resolvePinnedActiveTrip strictly preserves the user-selected Active Trip without filtering or re-sorting', () => {
  const trips = [
    {
      id: 't-unpinned',
      name: 'Ongoing Trip',
      visited: 0,
      start_date: '2026-12-21',
      notes: JSON.stringify({})
    },
    {
      id: 't-user-selected',
      name: 'User Selected Active Trip',
      visited: 1,
      shared_permission: 'edit',
      start_date: '2026-12-30',
      notes: JSON.stringify({ isActive: true })
    }
  ];

  // Never drops or overrides the trip explicitly starred by the user
  assert.equal(resolvePinnedActiveTrip(trips)?.id, 't-user-selected');
  assert.equal(resolvePinnedActiveTrip([trips[0]]), null);
});

test('getHomeSpotlightCopy labels today-dated trip as Today\'s Trip when Active Trip is different, and Active Trip when matched', () => {
  const todaysDifferent = getHomeSpotlightCopy({
    name: "Jayraj's Trip to Chennai",
    status: 'active',
    isPinnedActive: false,
    isDateOngoing: true,
    currentDayNum: 11,
    length: 13
  });
  assert.equal(todaysDifferent.whisperText, "Today's Trip: Day 11 of Jayraj's Trip to Chennai");
  assert.equal(todaysDifferent.statusPillText, "TODAY'S TRIP · DAY 11 OF 13");
  assert.equal(todaysDifferent.offlineEyebrowText, "Today's Trip (Offline Ready)");

  const todaysMatched = getHomeSpotlightCopy({
    name: "Jayraj's Trip to Chennai",
    status: 'active',
    isPinnedActive: true,
    isDateOngoing: true,
    currentDayNum: 11,
    length: 13
  });
  assert.equal(todaysMatched.whisperText, "Active Trip: Day 11 of Jayraj's Trip to Chennai");
  assert.equal(todaysMatched.statusPillText, 'ACTIVE TRIP · DAY 11 OF 13');
  assert.equal(todaysMatched.offlineEyebrowText, 'Active Trip (Offline Ready)');

  const pinnedFuture = getHomeSpotlightCopy({
    name: 'Tokyo 2027',
    status: 'active',
    isPinnedActive: true,
    isDateOngoing: false,
    currentDayNum: null,
    length: 7
  });
  assert.equal(pinnedFuture.whisperText, 'Active Trip: Tokyo 2027');
  assert.equal(pinnedFuture.statusPillText, 'ACTIVE TRIP');
  assert.equal(pinnedFuture.offlineEyebrowText, 'Active Trip (Offline Ready)');
});
