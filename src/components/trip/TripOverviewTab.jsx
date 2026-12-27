import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  Map,
  Navigation,
  Play,
  Plus,
  Sparkles,
  Ticket,
  Wallet
} from 'lucide-react';
import { getDayColor } from '../../utils/dayColors.js';
import { formatAppDate } from '../../utils/dateFormatter.js';
import { parseChecklist, sortNotesChecklistsFirst } from '../../utils/checklistUtils.js';
import {
  buildDayElements,
  computeTripSpotlightStatus,
  getNextReservation,
  getReservationTypeMeta,
  getScalarDayLocationId,
  matchItineraryItemToDay,
  safeParseNotes,
  toLocalIsoDate
} from './tripViewUtils.js';

/**
 * Tab 1: Executive Bento Overview Dashboard (Concept B).
 * Surfaces live trip health (Budget Progress Ring, Next Reservation / Outbound Transit,
 * Planned vs. OwnTracks GPS Telemetry, Upcoming Days At-a-Glance, and Trip Hub).
 */
export default function TripOverviewTab({
  currentTrip,
  itineraryDays = [],
  itineraries = [],
  combinedPlaces = [],
  locations = [],
  reservations = [],
  tripExpensesList = [],
  rates = [],
  tripImmichAlbums = [],
  tripNotes = [],
  candidatePhotos = [],
  onOpenCoverPicker,
  actualBudget = 0,
  plannedBudget = 0,
  budgetPercentage = 0,
  baseCurrency = 'USD',
  getMyExpenseShare,
  expenseSplitSummary,
  tripSplitConfig,
  totalPlannedRouteDistanceKm = 0,
  tripGpsDistanceData,
  loadingGpsDistance = false,
  gpsOffRouteStatus,
  isReadOnlyTrip = false,
  onNavigateTab,
  onJumpToItineraryDay,
  onQuickSetBudget,
  onToggleTripVisited,
  onQuickLogExpense,
  onQuickAddReservation,
  onQuickLinkAlbum,
  onQuickAddNote,
  onViewAttachment,
  onOpenMapWorkspace,
  onStartTripMode
}) {
  const notesObj = useMemo(() => safeParseNotes(currentTrip?.notes), [currentTrip?.notes]);
  const outboundJourney = notesObj.outboundJourney || null;

  // Dynamic phase-aware Planned vs. Left-to-Plan checklist (Option 4)
  const tripReadinessStatus = useMemo(() => {
    if (!currentTrip) return null;
    return computeTripSpotlightStatus({
      trip: currentTrip,
      itineraries,
      reservations,
      expenses: tripExpensesList,
      rates,
      tripNotes,
      locations,
      places: combinedPlaces,
      baseCurrency,
      actualSpentOverride: actualBudget,
      plannedBudgetOverride: plannedBudget,
      expenseSplitSummary,
      formatDateFn: formatAppDate
    });
  }, [
    currentTrip,
    itineraries,
    reservations,
    tripExpensesList,
    rates,
    tripNotes,
    locations,
    combinedPlaces,
    baseCurrency,
    actualBudget,
    plannedBudget,
    expenseSplitSummary
  ]);

  const handleReadinessAction = (item) => {
    if (!item) return;
    if (isReadOnlyTrip) {
      if (item.targetDayDate && onJumpToItineraryDay) {
        onJumpToItineraryDay(item.targetDayDate);
      } else if (item.targetTab && onNavigateTab) {
        onNavigateTab(item.targetTab);
      }
      return;
    }
    if (item.quickAction === 'complete' && onToggleTripVisited) {
      onToggleTripVisited();
      return;
    }
    if (item.quickAction === 'album' && onQuickLinkAlbum) {
      onQuickLinkAlbum();
      return;
    }
    if (item.quickAction === 'note' && onQuickAddNote) {
      onQuickAddNote();
      return;
    }
    if (item.quickAction === 'reservation' && onQuickAddReservation) {
      onQuickAddReservation();
      return;
    }
    if (item.quickAction === 'expense' && onQuickLogExpense) {
      onQuickLogExpense();
      return;
    }
    if (item.id === 'budget-missing' && onQuickSetBudget) {
      onQuickSetBudget();
      return;
    }
    if (item.targetDayDate && onJumpToItineraryDay) {
      onJumpToItineraryDay(item.targetDayDate);
      return;
    }
    if (item.targetTab && onNavigateTab) {
      onNavigateTab(item.targetTab);
    }
  };

  // Top 3 spending categories for the Budget KPI card
  const topCategories = useMemo(() => {
    const map = {};
    (tripExpensesList || []).forEach(e => {
      const share = getMyExpenseShare ? getMyExpenseShare(e) : 0;
      if (share > 0) {
        map[e.category || 'Other'] = (map[e.category || 'Other'] || 0) + share;
      }
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [tripExpensesList, getMyExpenseShare]);

  // Next upcoming reservation
  const nextReservation = useMemo(() => getNextReservation(reservations), [reservations]);

  // Pick up to 2 most relevant days (today + tomorrow if trip is active, otherwise Day 1 & Day 2)
  const previewDays = useMemo(() => {
    if (!itineraryDays || itineraryDays.length === 0) return [];
    const todayIso = toLocalIsoDate(new Date());
    let startIdx = itineraryDays.findIndex(d => d.date >= todayIso);
    if (startIdx < 0 || startIdx >= itineraryDays.length) startIdx = 0;
    if (startIdx === itineraryDays.length - 1 && itineraryDays.length > 1) {
      startIdx = itineraryDays.length - 2;
    }
    return itineraryDays.slice(startIdx, startIdx + 2).map((day) => {
      const dIdx = itineraryDays.findIndex(x => x.date === day.date);
      const dayItems = (itineraries || [])
        .filter(i => String(i.trip_id) === String(currentTrip?.id) && matchItineraryItemToDay(i, day))
        .sort((a, b) => (a.sequence_order || 0) - (b.sequence_order || 0));
      const elems = buildDayElements({
        date: day.date,
        items: dayItems,
        combinedPlaces,
        selectedTrip: currentTrip,
        locations,
        isFirstDay: dIdx === 0,
        isLastDay: dIdx === itineraryDays.length - 1,
        prevDay: itineraryDays[dIdx - 1] || null,
        nextDay: itineraryDays[dIdx + 1] || null
      });
      const stops = elems.filter(e => !e.isFixedEndpoint);
      const locId = getScalarDayLocationId(notesObj.dayLocations, day.date);
      const locName = (locations || []).find(l => String(l.id) === String(locId))?.name || '';
      const hotelId = notesObj.hotels?.[day.date];
      const hotelName = hotelId
        ? (combinedPlaces.find(p => String(p.id) === String(hotelId))?.name || '')
        : '';
      return {
        day,
        dIdx,
        color: getDayColor(dIdx),
        stops,
        locName,
        hotelName
      };
    });
  }, [itineraryDays, itineraries, currentTrip, combinedPlaces, locations, notesObj]);

  const totalStopsCount = useMemo(() => {
    if (!currentTrip) return 0;
    return (itineraries || []).filter(i => String(i.trip_id) === String(currentTrip.id)).length;
  }, [itineraries, currentTrip]);

  const clampedRingPct = plannedBudget > 0
    ? Math.min(Math.max(Math.round(budgetPercentage || 0), 0), 100)
    : (actualBudget > 0 ? 100 : 0);
  const isOverBudget = plannedBudget > 0 && actualBudget > plannedBudget;
  const isNearLimit = plannedBudget > 0 && !isOverBudget && budgetPercentage >= 80;
  const ringStateClass = isOverBudget
    ? 'is-over'
    : (isNearLimit ? 'is-warning' : (plannedBudget > 0 && actualBudget > 0 ? 'is-healthy' : ''));
  const budgetDelta = plannedBudget > 0 ? Math.abs(plannedBudget - actualBudget) : 0;
  const ringAccentTextColor = isOverBudget
    ? 'var(--accent-red-text)'
    : (isNearLimit ? 'var(--accent-amber-text)' : (plannedBudget > 0 ? 'var(--accent-emerald-text)' : 'var(--accent-purple-text)'));
  const categoryColors = ['#8b5cf6', '#3b82f6', '#10b981'];
  const actualGpsKm = tripGpsDistanceData?.totalKm !== undefined
    ? Number(Number(tripGpsDistanceData.totalKm).toFixed(2))
    : 0;

  return (
    <div className="trip-tab-panel-inner">
      {/* Row 1: 3 Executive KPI Bento Cards */}
      <div className="trip-bento-kpi-grid">
        {/* Card 1: Budget Overview with Semantic <progress> Ring */}
        <article className="trip-bento-card">
          <div className="trip-bento-card-header">
            <h3 className="trip-bento-card-title">
              <Wallet size={16} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
              Budget Overview
            </h3>
            <button
              type="button"
              className="trip-bento-link-btn"
              onClick={() => onNavigateTab('budget')}
            >
              Details <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          {/* Hero Gauge + Clean Spend/Limit Readout */}
          <div className="trip-budget-hero-box">
            <div className="trip-progress-ring-wrapper">
              <progress
                className={`trip-budget-ring ${ringStateClass}`}
                value={clampedRingPct}
                max={100}
                style={{ '--ring-value': clampedRingPct }}
                aria-label="Trip budget spent"
                aria-valuetext={
                  plannedBudget > 0
                    ? `${actualBudget.toFixed(0)} of ${plannedBudget.toFixed(0)} ${baseCurrency} (${Math.round(budgetPercentage)}%)`
                    : `${actualBudget.toFixed(0)} ${baseCurrency} spent, no budget limit set`
                }
              />
              <div className="trip-progress-ring-center" aria-hidden="true">
                {plannedBudget > 0 ? (
                  <>
                    <strong style={{ fontSize: '1.05rem', fontWeight: 800, color: ringAccentTextColor, lineHeight: 1.1 }}>
                      {Math.round(budgetPercentage)}%
                    </strong>
                    <span style={{ fontSize: '0.62rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {isOverBudget ? 'Over' : 'Used'}
                    </span>
                  </>
                ) : (
                  <>
                    <strong style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.1 }}>
                      {actualBudget > 0 ? 'Spent' : '0%'}
                    </strong>
                    <span style={{ fontSize: '0.62rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '2px' }}>
                      No limit
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="trip-budget-figures">
              <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-secondary)' }}>
                My Trip Spend
              </span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '5px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '1.22rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.15 }}>
                  {actualBudget.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </strong>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  {baseCurrency}
                </span>
              </div>

              {plannedBudget > 0 ? (
                <>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Limit: <b style={{ color: 'var(--text-primary)' }}>{plannedBudget.toLocaleString(undefined, { maximumFractionDigits: 0 })} {baseCurrency}</b>
                  </span>
                  <span style={{ fontSize: '0.73rem', fontWeight: 700, color: ringAccentTextColor }}>
                    {isOverBudget
                      ? `+${budgetDelta.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${baseCurrency} over limit`
                      : `${budgetDelta.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${baseCurrency} remaining`}
                  </span>
                </>
              ) : (
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  No planned limit set yet
                </span>
              )}
            </div>
          </div>

          {/* Top Categories Breakdown */}
          {topCategories.length > 0 ? (
            <div className="trip-budget-categories-list">
              {topCategories.map(([cat, amount], idx) => (
                <div key={cat} className="trip-budget-cat-row">
                  <span className="trip-budget-cat-label">
                    <span
                      className="trip-budget-cat-dot"
                      style={{ background: categoryColors[idx % categoryColors.length] }}
                      aria-hidden="true"
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {cat}
                    </span>
                  </span>
                  <strong style={{ color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                    {amount.toLocaleString(undefined, { maximumFractionDigits: 0 })} {baseCurrency}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              No expenses logged yet.
            </p>
          )}

          {/* Split Settlement Strip */}
          {(tripSplitConfig?.isSplitConfigured || expenseSplitSummary?.settlements?.length > 0) && (
            <div style={{
              padding: '7px 10px',
              borderRadius: '8px',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--accent-emerald-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px'
            }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {expenseSplitSummary.settlements.length > 0
                  ? `💸 ${expenseSplitSummary.settlements[0].fromName} owes ${expenseSplitSummary.settlements[0].toName} ${expenseSplitSummary.settlements[0].amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${baseCurrency}`
                  : `✅ ${tripSplitConfig.splitCount}-way split settled`}
              </span>
              {expenseSplitSummary.settlements.length > 1 && (
                <span style={{ fontWeight: 700, flexShrink: 0 }}>+{expenseSplitSummary.settlements.length - 1}</span>
              )}
            </div>
          )}

          {!isReadOnlyTrip && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onQuickLogExpense}
              style={{ width: '100%', padding: '7px 12px', fontSize: '0.8rem', marginTop: 'auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            >
              <Plus size={14} aria-hidden="true" /> Log Expense
            </button>
          )}
        </article>

        {/* Card 2: Next Reservation / Outbound Transit */}
        <article className="trip-bento-card">
          <div className="trip-bento-card-header">
            <h3 className="trip-bento-card-title">
              <Ticket size={16} style={{ color: '#10b981' }} aria-hidden="true" />
              Upcoming Booking
            </h3>
            <button
              type="button"
              className="trip-bento-link-btn"
              onClick={() => onNavigateTab('reservations')}
            >
              All ({reservations.length}) <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          {nextReservation ? (() => {
            const meta = getReservationTypeMeta(nextReservation.type);
            const details = nextReservation.parsedDetails || {};
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, justifyContent: 'space-between' }}>
                <div style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-glass)',
                  borderLeft: `3px solid ${meta.accent}`,
                  borderRadius: '10px',
                  padding: '12px 14px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: meta.accent }}>
                      {meta.icon} {meta.label}
                    </span>
                    {nextReservation.parsedDate && (
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                        {formatAppDate(nextReservation.parsedDate)}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                    {nextReservation.title}
                  </div>
                  {(details.confirmation || details.notes) && (
                    <p className="trip-line-clamp-2" style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {details.confirmation ? `Ref: ${details.confirmation}` : details.notes}
                    </p>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {nextReservation.file_path && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => onViewAttachment(nextReservation)}
                      style={{ width: 'auto', padding: '5px 11px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <FileText size={13} aria-hidden="true" /> View Ticket / PDF
                    </button>
                  )}
                  {!isReadOnlyTrip && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={onQuickAddReservation}
                      style={{ width: 'auto', padding: '5px 11px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <Plus size={13} aria-hidden="true" /> Add Booking
                    </button>
                  )}
                </div>
              </div>
            );
          })() : outboundJourney && outboundJourney.mode && outboundJourney.mode !== 'drive' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, justifyContent: 'space-between' }}>
              <div style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-glass)',
                borderLeft: '3px solid #3b82f6',
                borderRadius: '10px',
                padding: '12px 14px'
              }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: '#3b82f6' }}>
                  {outboundJourney.mode === 'flight' ? '✈️ Outbound Flight' : '🚆 Outbound Transit'}
                </span>
                <div style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>
                  {outboundJourney.carrier || outboundJourney.flightNumber
                    ? `${outboundJourney.carrier || ''} ${outboundJourney.flightNumber || ''}`.trim()
                    : 'Day 1 Outbound Journey'}
                </div>
                {outboundJourney.pnr && (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    PNR: <b>{outboundJourney.pnr}</b>
                  </div>
                )}
              </div>
              {!isReadOnlyTrip && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onQuickAddReservation}
                  style={{ width: 'auto', alignSelf: 'flex-start', padding: '5px 11px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Plus size={13} aria-hidden="true" /> Add Reservation
                </button>
              )}
            </div>
          ) : (
            <div style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              justifyContent: 'center',
              gap: '8px',
              padding: '10px 12px',
              borderRadius: '10px',
              border: '1px dashed var(--border-glass)'
            }}>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Keep flights, hotels, tickets, and PDFs ready in one place.
              </p>
              {!isReadOnlyTrip && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onQuickAddReservation}
                  style={{ width: 'auto', padding: '5px 11px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Plus size={13} aria-hidden="true" /> Add Reservation
                </button>
              )}
            </div>
          )}
        </article>

        {/* Card 3: Route & GPS Telemetry */}
        <article className="trip-bento-card">
          <div className="trip-bento-card-header">
            <h3 className="trip-bento-card-title">
              <Navigation size={16} style={{ color: '#06b6d4' }} aria-hidden="true" />
              Route & GPS Tracking
            </h3>
            <button
              type="button"
              className="trip-bento-link-btn"
              onClick={() => onNavigateTab('map')}
            >
              Full Map <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' }}>
            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '10px 12px' }}>
              <span style={{ fontSize: '0.69rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block' }}>
                🚗 Planned
              </span>
              <strong style={{ fontSize: '1.12rem', color: 'var(--text-primary)', display: 'block', marginTop: '2px' }}>
                {totalPlannedRouteDistanceKm} km
              </strong>
            </div>

            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '10px 12px' }}>
              <span style={{ fontSize: '0.69rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block' }}>
                📍 GPS Traveled
              </span>
              <strong style={{ fontSize: '1.12rem', color: '#06b6d4', display: 'block', marginTop: '2px' }}>
                {loadingGpsDistance ? '...' : `${actualGpsKm} km`}
              </strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
            <span>📍 <b>{totalStopsCount}</b> {totalStopsCount === 1 ? 'stop' : 'stops'} across <b>{itineraryDays.length}</b> {itineraryDays.length === 1 ? 'day' : 'days'}</span>
            {gpsOffRouteStatus?.isOffRoute ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#f59e0b', fontWeight: 600 }}>
                <AlertTriangle size={13} aria-hidden="true" /> GPS Off-Route
              </span>
            ) : actualGpsKm > 0 ? (
              <span style={{ color: '#10b981', fontWeight: 600 }}>● OwnTracks Synced</span>
            ) : null}
          </div>
        </article>
      </div>

      {/* Row 1.5: Always-Expanded Trip Readiness & Planning Checklist (Option 4) */}
      {tripReadinessStatus && (() => {
        const { phase, today, readiness, bookings: bookingStats, extras: extraStats } = tripReadinessStatus;
        const isWrapUpPhase = phase === 'wrapup' || phase === 'completed';
        const phaseLabel = phase === 'ongoing' && today
          ? `Ongoing · Day ${today.dayNumber} of ${today.totalDays}`
          : phase === 'wrapup'
            ? 'Post-Trip Wrap-Up'
            : phase === 'completed'
              ? 'Completed'
              : 'Pre-Trip Phase';
        const phasePillClass = phase === 'ongoing'
          ? 'is-ongoing'
          : isWrapUpPhase
            ? 'is-wrapup'
            : 'is-planning';
        const panelHeading = isWrapUpPhase
          ? 'Trip Wrap-Up Checklist'
          : 'Trip Readiness & Planning Checklist';
        const leftHeading = isWrapUpPhase ? 'Completed' : 'Planned';
        const rightHeading = isWrapUpPhase ? 'Left to Wrap Up' : 'Left to Plan';
        const nextBooking = bookingStats.nextReservation;

        return (
          <section
            className="trip-readiness-panel"
            aria-label={panelHeading}
          >
            <div className="trip-readiness-header">
              <div className="trip-readiness-title-group">
                {isWrapUpPhase ? (
                  <Sparkles size={17} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} aria-hidden="true" />
                ) : (
                  <ClipboardList size={17} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} aria-hidden="true" />
                )}
                <h3 className="trip-readiness-title">{panelHeading}</h3>
                <span className={`trip-readiness-phase-pill ${phasePillClass}`}>
                  {phaseLabel}
                </span>
              </div>

              <div className="trip-readiness-progress-group">
                <span className="trip-readiness-progress-text">
                  {readiness.doneCount} of {readiness.totalChecks} {isWrapUpPhase ? 'done' : 'ready'} · {readiness.pct}%
                </span>
                <progress
                  className="trip-readiness-progress"
                  value={readiness.pct}
                  max={100}
                  aria-label={`${panelHeading}: ${readiness.doneCount} of ${readiness.totalChecks} complete`}
                />
              </div>
            </div>

            <div className="trip-readiness-split">
              {/* Left Pane: Planned / Completed */}
              <div className="trip-readiness-pane is-done">
                <div className="trip-readiness-pane-head">
                  <span>✓ {leftHeading}</span>
                  <span>
                    {readiness.plannedItems.length} {readiness.plannedItems.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {readiness.plannedItems.length > 0 ? (
                  <ul className="trip-readiness-list">
                    {readiness.plannedItems.map((item) => (
                      <li key={item.id} className="trip-readiness-row">
                        <span className="trip-readiness-row-left">
                          <span aria-hidden="true">{item.icon}</span>
                          <span className="trip-readiness-row-text">{item.text}</span>
                        </span>
                        {item.statusTag && (
                          <span className="trip-readiness-row-ok">{item.statusTag}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="trip-readiness-empty">
                    Nothing locked in yet — pick any item on the right to get started.
                  </p>
                )}
              </div>

              {/* Right Pane: Left to Plan / Left to Wrap Up (or Celebration State) */}
              <div className={`trip-readiness-pane ${readiness.todoItems.length > 0 ? 'is-todo' : 'is-all-set'}`}>
                <div className="trip-readiness-pane-head">
                  <span>{readiness.todoItems.length > 0 ? `○ ${rightHeading}` : '✓ All Set'}</span>
                  <span>
                    {readiness.todoItems.length > 0
                      ? `${readiness.todoItems.length} ${readiness.todoItems.length === 1 ? 'item' : 'items'}`
                      : '100%'}
                  </span>
                </div>

                {readiness.todoItems.length > 0 ? (
                  <ul className="trip-readiness-list">
                    {readiness.todoItems.map((item) => {
                      const canAct = Boolean(
                        item.targetTab || item.targetDayDate || (!isReadOnlyTrip && item.quickAction)
                      );
                      const ctaLabel = isReadOnlyTrip
                        ? (item.readOnlyLabel || 'View →')
                        : (item.actionLabel || 'Open →');
                      return (
                        <li key={item.id} className="trip-readiness-row">
                          <span className="trip-readiness-row-left">
                            <span aria-hidden="true">{item.icon}</span>
                            <span className="trip-readiness-row-text">{item.text}</span>
                          </span>
                          {canAct && (
                            <button
                              type="button"
                              className="trip-readiness-cta"
                              onClick={() => handleReadinessAction(item)}
                            >
                              {ctaLabel}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="trip-readiness-celebration">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: 'var(--accent-emerald-text)' }}>
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>
                        {isWrapUpPhase
                          ? 'Trip wrapped up & memories archived!'
                          : 'All set for departure!'}
                      </span>
                    </div>
                    {!isWrapUpPhase && nextBooking ? (
                      <div className="trip-readiness-next-booking">
                        <span>
                          Next booking: <b>{nextBooking.title}</b>
                          {nextBooking.parsedDate ? ` · ${formatAppDate(nextBooking.parsedDate)}` : ''}
                        </span>
                        <button
                          type="button"
                          className="trip-bento-link-btn"
                          onClick={() => onNavigateTab('reservations')}
                        >
                          View <ArrowRight size={12} aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <p className="trip-readiness-empty" style={{ marginTop: '2px' }}>
                        {isWrapUpPhase
                          ? `${extraStats.albumsCount} photo ${extraStats.albumsCount === 1 ? 'album' : 'albums'} linked and all wrap-up checks complete.`
                          : 'Every day, stay, booking, budget, and note is ready.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Row 2: Itinerary At-a-Glance (60%) + Trip Hub & Quick Access (40%) */}
      <div className="trip-bento-main-grid">
        {/* Card 4: Itinerary Highlights */}
        <article className="trip-bento-card">
          <div className="trip-bento-card-header">
            <h3 className="trip-bento-card-title">
              <Calendar size={16} style={{ color: '#3b82f6' }} aria-hidden="true" />
              Itinerary At-a-Glance
            </h3>
            <button
              type="button"
              className="trip-bento-link-btn"
              onClick={() => onNavigateTab('itinerary')}
            >
              Open Split-Screen Itinerary <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          {previewDays.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              No itinerary days configured yet.
            </p>
          ) : (
            <div className="trip-bento-days-preview-grid">
              {previewDays.map(({ day, dIdx, color, stops, locName, hotelName }) => (
                <div
                  key={day.date}
                  className="trip-bento-day-mini"
                  style={{ borderTop: `3px solid ${color}` }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                      {day.label || `Day ${dIdx + 1}`}
                    </span>
                    <button
                      type="button"
                      className="trip-bento-link-btn"
                      style={{ fontSize: '0.73rem', padding: '2px 5px' }}
                      onClick={() => onJumpToItineraryDay(day.date)}
                    >
                      Open <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  </div>

                  {(locName || hotelName) && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                      {locName && <span>📍 {locName}</span>}
                      {hotelName && <span>🏨 {hotelName}</span>}
                    </div>
                  )}

                  {stops.length === 0 ? (
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      No stops scheduled yet.
                    </p>
                  ) : (
                    <ol style={{ margin: '2px 0 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                      {stops.slice(0, 4).map((el, sIdx) => (
                        <li key={`${el.place?.id || sIdx}-${sIdx}`} style={{ lineHeight: 1.35 }}>
                          <span style={{ fontWeight: 600 }}>{el.place?.name || 'Stop'}</span>
                          {el.place?.category && (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem', marginLeft: '6px' }}>
                              · {el.place.category}
                            </span>
                          )}
                        </li>
                      ))}
                      {stops.length > 4 && (
                        <li style={{ listStyle: 'none', marginLeft: '-18px', fontSize: '0.74rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                          +{stops.length - 4} more stops
                        </li>
                      )}
                    </ol>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Quick Day Jumper Strip */}
          {itineraryDays.length > 2 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', paddingTop: '4px' }}>
              <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 600 }}>Jump to day:</span>
              {itineraryDays.map((day, idx) => (
                <button
                  key={day.date}
                  type="button"
                  className="trip-day-chip"
                  style={{ minBlockSize: '26px', padding: '2px 9px', fontSize: '0.72rem' }}
                  onClick={() => onJumpToItineraryDay(day.date)}
                >
                  Day {idx + 1}
                </button>
              ))}
            </div>
          )}
        </article>

        {/* Card 5: Trip Hub & Memories (Destination Photos Strip, Immich Albums, Quick Notes) */}
        <article className="trip-bento-card">
          <div className="trip-bento-card-header">
            <h3 className="trip-bento-card-title">
              <Camera size={16} style={{ color: '#06b6d4' }} aria-hidden="true" />
              Trip Hub & Memories
            </h3>
            <button
              type="button"
              className="trip-bento-link-btn"
              onClick={() => onNavigateTab('media')}
            >
              Media & Notes <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          {/* Destination Photos Strip (up to 3 rounded thumbnails from trip stops/destinations) */}
          {candidatePhotos.length > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                  Destination Highlights
                </span>
                {!isReadOnlyTrip && onOpenCoverPicker && (
                  <button
                    type="button"
                    className="trip-bento-link-btn"
                    style={{ fontSize: '0.72rem', padding: '2px 5px' }}
                    onClick={onOpenCoverPicker}
                  >
                    Set Cover
                  </button>
                )}
              </div>
              <div className="trip-hub-photo-strip">
                {candidatePhotos.slice(0, 3).map((photo) => (
                  <button
                    key={photo.url}
                    type="button"
                    className="trip-hub-photo-tile"
                    onClick={() => {
                      if (!isReadOnlyTrip && onOpenCoverPicker) {
                        onOpenCoverPicker();
                      } else {
                        onNavigateTab('media');
                      }
                    }}
                    title={photo.label}
                  >
                    <img src={photo.url} alt={photo.label} loading="lazy" />
                    <span className="trip-hub-photo-caption">{photo.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Immich Albums Quick List */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                Immich Photo Albums ({tripImmichAlbums.length})
              </span>
              {!isReadOnlyTrip && (
                <button
                  type="button"
                  className="trip-bento-link-btn"
                  style={{ fontSize: '0.73rem', padding: '2px 5px' }}
                  onClick={onQuickLinkAlbum}
                >
                  <Plus size={12} aria-hidden="true" /> Link Album
                </button>
              )}
            </div>
            {tripImmichAlbums.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                No albums linked yet. Link an Immich album to associate memories with visited places.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {tripImmichAlbums.slice(0, 2).map(album => (
                  <div
                    key={album.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-glass)'
                    }}
                  >
                    <div style={{ minInlineSize: 0 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        📷 {album.albumName}
                      </div>
                      {album.assetCount > 0 && (
                        <span style={{ fontSize: '0.7rem', color: '#06b6d4', fontWeight: 600 }}>
                          {album.assetCount} photos
                        </span>
                      )}
                    </div>
                    {album.albumLink && (
                      <a
                        href={album.albumLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="trip-bento-link-btn"
                        style={{ textDecoration: 'none', flexShrink: 0 }}
                        title="Open in Immich"
                      >
                        Open <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Notes Preview */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                Trip Notes ({tripNotes.length})
              </span>
              {!isReadOnlyTrip && (
                <button
                  type="button"
                  className="trip-bento-link-btn"
                  style={{ fontSize: '0.73rem', padding: '2px 5px' }}
                  onClick={onQuickAddNote}
                >
                  <Plus size={12} aria-hidden="true" /> Add Note
                </button>
              )}
            </div>
            {tripNotes.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Save packing checklists, hotel instructions, or travel notes here.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {sortNotesChecklistsFirst(tripNotes).slice(0, 3).map(note => {
                  const checklistStats = parseChecklist(note.content);
                  const isPacking = String(note.category || '').toLowerCase() === 'packing';
                  return (
                    <div
                      key={note.id}
                      onClick={() => onNavigateTab?.('media')}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onNavigateTab?.('media');
                        }
                      }}
                      style={{
                        padding: '7px 10px',
                        borderRadius: '8px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-glass)',
                        cursor: 'pointer'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <strong style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>{note.title || 'Trip Note'}</strong>
                        <span style={{ fontSize: '0.66rem', color: 'var(--accent-primary)', fontWeight: 700, textTransform: 'uppercase' }}>
                          {note.category || 'General'}
                        </span>
                      </div>
                      {checklistStats.hasChecklist ? (
                        <div className="tb-overview-checklist-preview">
                          <span className="tb-overview-checklist-meta">
                            ✓ {checklistStats.checkedCount}/{checklistStats.totalCount} {isPacking ? 'packed' : 'done'} ({checklistStats.percent}%)
                          </span>
                          <progress
                            className={`tb-checklist-progress is-mini${checklistStats.percent === 100 ? ' is-done' : ''}`}
                            value={checklistStats.checkedCount}
                            max={Math.max(1, checklistStats.totalCount)}
                            aria-hidden="true"
                          />
                        </div>
                      ) : (
                        <p className="trip-line-clamp-2" style={{ margin: '2px 0 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {note.content}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Launchers Footer */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '4px', borderTop: '1px solid var(--border-glass)' }}>
            {onStartTripMode && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onStartTripMode(currentTrip.id)}
                style={{ flex: '1 1 140px', width: 'auto', padding: '7px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Play size={14} aria-hidden="true" /> Start Trip Mode
              </button>
            )}
            {!isReadOnlyTrip && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenMapWorkspace}
                style={{ flex: '1 1 140px', width: 'auto', padding: '7px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Map size={14} aria-hidden="true" /> Map Workspace
              </button>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
