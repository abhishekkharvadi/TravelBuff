import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isPublicSafeImageUrl,
  sanitizeReservationForPublic,
  sanitizeTripPayloadForPublic
} from '../utils/publicTripSanitizer.js';

import {
  clearFxCache,
  fetchLiveFxRates,
  invertRatesToBase,
  roundFxRate
} from '../utils/fxService.js';

import {
  evaluateFxRefreshEligibility,
  isFxCurrencyCovered,
  isTripCompletedOrPastEndDate
} from '../src/utils/fxEligibility.js';

import { buildQrSvgData, encodeQrMatrix } from '../src/utils/qrCodeSvg.js';
import { validateTripNoteInput } from '../src/utils/noteValidation.js';
import { partitionAttentionItems } from '../src/utils/homeActionService.js';

test('publicTripSanitizer blocks authenticated Immich URLs, tokens, and unsafe schemes', () => {
  assert.equal(isPublicSafeImageUrl('/uploads/wiki-123.jpg'), true);
  assert.equal(isPublicSafeImageUrl('uploads/photo.png'), true);
  assert.equal(isPublicSafeImageUrl('https://upload.wikimedia.org/test.jpg'), true);

  assert.equal(isPublicSafeImageUrl('/api/immich/asset/abc?token=secret'), false);
  assert.equal(isPublicSafeImageUrl('https://example.com/img.jpg?token=jwt123'), false);
  assert.equal(isPublicSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isPublicSafeImageUrl('data:image/png;base64,AAA'), false);
  assert.equal(isPublicSafeImageUrl('/uploads/../secret.db'), false);
});

test('publicTripSanitizer strips reservation files, confirmation keys, and PNR tokens', () => {
  const sanitized = sanitizeReservationForPublic({
    id: 'res_1',
    trip_id: 'trip_1',
    type: 'Air',
    title: 'JL 005 JFK -> HND',
    file_path: '/uploads/boarding-pass.pdf',
    details: JSON.stringify({
      date: '2027-04-10',
      confirmation: 'XYZ987',
      pnr: 'ABC123',
      cost: 1200,
      notes: 'Terminal 1 departure. PNR: QWE456 and Ref: CONF-9988. Arrive 3h early.'
    })
  });

  assert.equal(sanitized.id, 'res_1');
  assert.equal(sanitized.type, 'Air');
  assert.equal(sanitized.title, 'JL 005 JFK -> HND');
  assert.equal(sanitized.date, '2027-04-10');
  assert.equal('file_path' in sanitized, false);
  assert.equal('confirmation' in sanitized, false);
  assert.ok(!sanitized.summary.includes('XYZ987'));
  assert.ok(!sanitized.summary.includes('ABC123'));
  assert.ok(!sanitized.summary.includes('QWE456'));
  assert.ok(!sanitized.summary.includes('CONF-9988'));
  assert.ok(sanitized.summary.includes('Terminal 1 departure'));
  assert.ok(sanitized.summary.includes('[Reference hidden]'));
});

test('publicTripSanitizer strictly omits private trip data, home stops, expenses, and honors opt-in flags', () => {
  const trip = {
    id: 'trip_jp',
    user_id: 'user_secret_1',
    name: 'Kyoto Spring',
    start_date: '2027-04-01',
    end_date: '2027-04-02',
    length: 2,
    start_address_id: 'addr_home_1',
    stop_address_id: 'addr_home_1',
    companions: JSON.stringify([{ name: 'Alice', email: 'alice@example.com' }]),
    notes: JSON.stringify({
      description: 'Cherry blossoms and temples',
      plannedBudget: 5000,
      splitMainMembers: ['self', 'p_2'],
      immichAlbums: [{ albumLink: 'https://immich.lan/share/secret' }],
      customCover: { url: '/api/immich/asset/999?token=jwtsecret', position: 'top' },
      locationIds: ['loc_kyoto'],
      dayLocations: { '2027-04-01': 'loc_kyoto' },
      hotels: { '2027-04-01': 'place_hotel' }
    })
  };

  const locations = [
    { id: 'loc_kyoto', name: 'Kyoto', country: 'Japan', latitude: 35.0116, longitude: 135.7681, local_file_data: '/uploads/kyoto.jpg' }
  ];
  const places = [
    { id: 'place_fushimi', location_id: 'loc_kyoto', name: 'Fushimi Inari', category: 'Temple', latitude: 34.9671, longitude: 135.7727, notes: 'Go early' },
    { id: 'place_hotel', location_id: 'loc_kyoto', name: 'Hotel Kanra', category: 'Stay', latitude: 34.994, longitude: 135.759 }
  ];
  const itineraryItems = [
    { id: 'it_home', trip_id: 'trip_jp', date: '2027-04-01', place_id: 'home_addr_1', custom_name: 'My Home 123 Main St', custom_lat: 40.71, custom_lng: -74.0, sequence_order: 0 },
    { id: 'it_1', trip_id: 'trip_jp', date: '2027-04-01', place_id: 'place_fushimi', notes: '7 AM sunrise hike', sequence_order: 1 }
  ];
  const reservations = [
    { id: 'res_1', trip_id: 'trip_jp', type: 'Stay', title: 'Hotel Kanra', file_path: '/uploads/voucher.pdf', details: JSON.stringify({ date: '2027-04-01', confirmation: 'SECRET123', notes: 'Check-in 3 PM' }) }
  ];
  const tripNotes = [
    { id: 'note_1', trip_id: 'trip_jp', title: 'Packing', content: '- [ ] Camera', category: 'Packing', note_date: null }
  ];

  // Opt-ins OFF
  const privOff = sanitizeTripPayloadForPublic({
    trip,
    link: { include_notes: 0, include_reservations: 0, include_weather: 0 },
    itineraryItems,
    locations,
    places,
    reservations,
    tripNotes
  });

  const rawJsonOff = JSON.stringify(privOff);
  assert.ok(!rawJsonOff.includes('user_secret_1'));
  assert.ok(!rawJsonOff.includes('alice@example.com'));
  assert.ok(!rawJsonOff.includes('5000'));
  assert.ok(!rawJsonOff.includes('immich.lan'));
  assert.ok(!rawJsonOff.includes('jwtsecret'));
  assert.ok(!rawJsonOff.includes('123 Main St'));
  assert.ok(!rawJsonOff.includes('SECRET123'));
  assert.ok(!rawJsonOff.includes('voucher.pdf'));
  assert.equal(privOff.days[0].stops.length, 1);
  assert.equal(privOff.days[0].stops[0].name, 'Fushimi Inari');
  assert.equal(privOff.trip.coverPhoto.url, '/uploads/kyoto.jpg'); // Fell back from blocked Immich URL to safe Kyoto photo
  assert.equal(privOff.notes.length, 0);
  assert.equal(privOff.reservations.length, 0);

  // Opt-ins ON
  const privOn = sanitizeTripPayloadForPublic({
    trip,
    link: { include_notes: 1, include_reservations: 1, include_weather: 1 },
    itineraryItems,
    locations,
    places,
    reservations,
    tripNotes,
    weatherByDate: { '2027-04-01': { icon: '☀️', label: 'Clear Sky', tempMinC: 11, tempMaxC: 20 } }
  });
  assert.equal(privOn.notes.length, 1);
  assert.equal(privOn.reservations.length, 1);
  assert.equal(privOn.reservations[0].title, 'Hotel Kanra');
  assert.ok(!JSON.stringify(privOn.reservations).includes('SECRET123'));
  assert.ok(!JSON.stringify(privOn.reservations).includes('voucher.pdf'));
  assert.equal(privOn.days[0].weather.tempMaxC, 20);
});

test('fxService inverts rates to 1 FOREIGN = rate BASE, supports ECB + Open ER-API fallback, and caches for 12h', async () => {
  clearFxCache();
  assert.equal(roundFxRate(1 / 0.92), 1.087);
  assert.equal(roundFxRate(1 / 155.4), 0.00643501);

  const inv = invertRatesToBase({ EUR: 0.92, JPY: 155.4 }, 'USD', ['EUR', 'JPY', 'ZZZ']);
  assert.equal(inv.ratesToBase.EUR, 1.087);
  assert.equal(inv.ratesToBase.JPY, 0.00643501);
  assert.deepEqual(inv.unsupported, ['ZZZ']);

  let ecbCalls = 0;
  let erCalls = 0;
  const mockFetch = async (url) => {
    if (url.includes('frankfurter.dev')) {
      ecbCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          base: 'USD',
          date: '2026-12-29',
          rates: { EUR: 0.92, JPY: 155.0 }
        })
      };
    }
    if (url.includes('open.er-api.com')) {
      erCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          result: 'success',
          time_last_update_unix: 1798502400,
          rates: { AED: 3.6725, VND: 25400, EUR: 0.92 }
        })
      };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const first = await fetchLiveFxRates({
    base: 'USD',
    symbols: ['EUR', 'JPY', 'AED', 'VND', 'XXX'],
    fetchImpl: mockFetch,
    nowMs: 1798540000000
  });
  assert.equal(ecbCalls, 1);
  assert.equal(erCalls, 1);
  assert.equal(first.cached, false);
  assert.equal(first.ratesToBase.EUR, 1.087);
  assert.equal(first.sourceByCurrency.EUR, 'ECB (Frankfurter)');
  assert.equal(first.sourceByCurrency.AED, 'ExchangeRate-API');
  assert.equal(first.ratesToBase.AED, 0.272294);
  assert.deepEqual(first.unsupported, ['XXX']);

  // Second call within 12h hits cache with zero extra network calls
  const second = await fetchLiveFxRates({
    base: 'USD',
    symbols: ['EUR', 'AED'],
    fetchImpl: mockFetch,
    nowMs: 1798540000000 + 60_000
  });
  assert.equal(ecbCalls, 1);
  assert.equal(erCalls, 1);
  assert.equal(second.cached, true);
  assert.equal(second.ratesToBase.EUR, 1.087);
  assert.equal(second.ratesToBase.AED, 0.272294);
});

test('fxEligibility strictly enforces international, covered currency, and completed / past-end-date freeze', () => {
  assert.equal(isFxCurrencyCovered('EUR'), true);
  assert.equal(isFxCurrencyCovered('AED'), true);
  assert.equal(isFxCurrencyCovered('VND'), true);
  assert.equal(isFxCurrencyCovered('ZZZ'), false);

  const activeIntlTrip = {
    id: 't1',
    visited: 0,
    start_date: '2026-12-28',
    end_date: '2027-01-05',
    length: 9,
    notes: JSON.stringify({
      isInternational: true,
      fxMeta: {
        lastFetchedAt: '2026-12-29T10:00:00.000Z',
        byCurrency: { EUR: { rate: 1.087, fetchedAt: '2026-12-29T10:00:00.000Z', source: 'ECB (Frankfurter)', isManual: false } }
      }
    })
  };

  // Active international with covered currency -> eligible
  const resActive = evaluateFxRefreshEligibility({
    trip: activeIntlTrip,
    baseCurrency: 'USD',
    savedCurrencies: ['EUR'],
    todayIso: '2026-12-29'
  });
  assert.equal(resActive.canShowLiveRefresh, true);
  assert.equal(resActive.isFrozenHistorical, false);
  assert.ok(resActive.formattedLastFetchedAt.length > 0);

  // Domestic trip -> hidden
  const resDomestic = evaluateFxRefreshEligibility({
    trip: { ...activeIntlTrip, notes: JSON.stringify({ isInternational: false }) },
    baseCurrency: 'USD',
    savedCurrencies: ['EUR'],
    todayIso: '2026-12-29'
  });
  assert.equal(resDomestic.canShowLiveRefresh, false);

  // Uncovered currency -> hidden
  const resUncovered = evaluateFxRefreshEligibility({
    trip: activeIntlTrip,
    baseCurrency: 'USD',
    savedCurrencies: ['ZZZ'],
    todayIso: '2026-12-29'
  });
  assert.equal(resUncovered.canShowLiveRefresh, false);

  // Completed trip -> hidden + frozen historical with last fetched metadata preserved
  const resCompleted = evaluateFxRefreshEligibility({
    trip: { ...activeIntlTrip, visited: 1 },
    baseCurrency: 'USD',
    savedCurrencies: ['EUR'],
    todayIso: '2026-12-29'
  });
  assert.equal(resCompleted.canShowLiveRefresh, false);
  assert.equal(resCompleted.isFrozenHistorical, true);
  assert.equal(resCompleted.metaByCurrency.EUR.rate, 1.087);

  // Past end date -> hidden + frozen historical (even if not marked completed yet)
  const resPast = evaluateFxRefreshEligibility({
    trip: activeIntlTrip,
    baseCurrency: 'USD',
    savedCurrencies: ['EUR'],
    todayIso: '2027-01-06'
  });
  assert.equal(resPast.canShowLiveRefresh, false);
  assert.equal(resPast.isPastEndDate, true);
  assert.equal(isTripCompletedOrPastEndDate(activeIntlTrip, '2027-01-05'), false); // Exact end date still allowed
  assert.equal(isTripCompletedOrPastEndDate(activeIntlTrip, '2027-01-06'), true);
});

test('qrCodeSvg encodes valid square ISO QR matrix with finder patterns and SVG path', () => {
  const url = 'https://travel.example.com/#/share/AbCdEf1234567890_xYz-9876543210';
  const matrix = encodeQrMatrix(url);
  assert.ok(matrix);
  assert.equal(matrix.length, matrix[0].length);
  assert.ok(matrix.length >= 29 && matrix.length <= 49);

  // Top-left 7x7 finder border & 3x3 center
  for (let i = 0; i < 7; i += 1) {
    assert.equal(matrix[0][i], 1);
    assert.equal(matrix[6][i], 1);
    assert.equal(matrix[i][0], 1);
    assert.equal(matrix[i][6], 1);
  }
  assert.equal(matrix[3][3], 1);
  assert.equal(matrix[1][1], 0);
  // Dark module at (size - 8, 8)
  assert.equal(matrix[matrix.length - 8][8], 1);

  const svgData = buildQrSvgData(url);
  assert.ok(svgData);
  assert.equal(svgData.viewBox, `0 0 ${matrix.length + 4} ${matrix.length + 4}`);
  assert.ok(svgData.pathD.startsWith('M'));
  assert.equal(encodeQrMatrix(''), null);
});

test('noteValidation requires non-empty details while keeping title optional', () => {
  const empty = validateTripNoteInput({ content: '' });
  assert.equal(empty.valid, false);
  assert.ok(empty.fieldErrors.content.includes('enter note details'));

  const spaces = validateTripNoteInput({ content: '   \n\t  ' });
  assert.equal(spaces.valid, false);
  assert.ok(spaces.fieldErrors.content.includes('spaces only'));

  const readOnly = validateTripNoteInput({ content: 'Valid text', isReadOnlyTrip: true });
  assert.equal(readOnly.valid, false);
  assert.ok(readOnly.formError.includes('view-only'));

  const noTrip = validateTripNoteInput({ content: 'Valid text', hasTrip: false });
  assert.equal(noTrip.valid, false);
  assert.ok(noTrip.formError.includes('No active trip'));

  const ok = validateTripNoteInput({ content: 'Flight JL 005 departs 11:30 AM' });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.fieldErrors, {});
  assert.equal(ok.formError, '');
});

test('partitionAttentionItems supports default limit=8 and limit=Infinity with totalActiveCount', () => {
  const items = Array.from({ length: 12 }, (_, idx) => ({ id: `item_${idx}`, title: `Item ${idx}` }));
  const def = partitionAttentionItems(items, {});
  assert.equal(def.activeItems.length, 8);
  assert.equal(def.totalActiveCount, 12);
  assert.equal(def.allActiveItems.length, 12);

  const full = partitionAttentionItems(items, {}, Date.now(), { limit: Infinity });
  assert.equal(full.activeItems.length, 12);
  assert.equal(full.totalActiveCount, 12);
});
