import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Compass,
  Filter,
  Globe,
  Home,
  Layers,
  Map,
  MapPin,
  Play,
  RotateCcw,
  Search,
  Star,
  Upload,
  Users,
  X
} from 'lucide-react';
import {
  computeTripSpotlightStatus,
  getTripCountdownBadge,
  getTripDestinationNames,
  resolveTripCoverPhoto
} from './tripViewUtils.js';
import {
  TravelerAvatarStack,
  buildTripTravelerItems,
  getAuthTokenFallback
} from './TravelerAvatar.jsx';
import AnimatedCoverSlideshow from '../common/AnimatedCoverSlideshow.jsx';
import { rankByRelevance, scoreWeightedFields } from '../../utils/searchRanking.js';

const safeParseArray = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  return [];
};

const getTripYear = (trip) => {
  if (!trip?.start_date) return '';
  const match = String(trip.start_date).match(/^(\d{4})/);
  return match ? match[1] : '';
};

const isTripSharedAny = (trip) =>
  Boolean(trip?.shared_permission && trip.shared_permission !== 'owner') ||
  (Array.isArray(trip?.collaborators) && trip.collaborators.length > 0);

/**
 * Combined Trips Dashboard (Sticky Left Filter Sidebar + Active Trip Spotlight + Tall 3:4 Poster Grid).
 */
export default function TripsDashboardView({
  trips = [],
  itineraries = [],
  reservations = [],
  expenses = [],
  rates = [],
  tripNotes = [],
  baseCurrency = 'USD',
  locations = [],
  places = [],
  photos = [],
  people = [],
  ownerProfile = {},
  token = '',
  activeTripId = '',
  tripSearchQuery = '',
  setTripSearchQuery,
  tripFilterStatus = 'all',
  setTripFilterStatus,
  formatStartDate,
  getTripIsInternational,
  getTripNotesDescription,
  onSelectTrip,
  onToggleActiveTrip,
  onStartTripMode,
  onPlanNewTrip,
  onImportTrip,
  onOpenFootprint,
  isLoading = false
}) {
  const [selectedYear, setSelectedYear] = useState('all');
  const [selectedScope, setSelectedScope] = useState('all'); // 'all' | 'domestic' | 'international'
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const userToken = getAuthTokenFallback(token);

  // Precompute metadata (cover photo, destinations, stop count, countdown, year, international) per trip
  const enrichedTrips = useMemo(() => {
    const stopsByTripId = {};
    (itineraries || []).forEach(item => {
      const tid = String(item.trip_id ?? '');
      if (tid) stopsByTripId[tid] = (stopsByTripId[tid] || 0) + 1;
    });

    return (trips || []).map(trip => {
      const cover = resolveTripCoverPhoto({ trip, itineraries, locations, places, photos });
      const destinations = getTripDestinationNames({ trip, itineraries, locations, places });
      const countdown = getTripCountdownBadge(trip);
      const year = getTripYear(trip);
      const isInternational = typeof getTripIsInternational === 'function' ? Boolean(getTripIsInternational(trip)) : false;
      const stopCount = stopsByTripId[String(trip.id)] || 0;
      const notesDescription = typeof getTripNotesDescription === 'function' ? getTripNotesDescription(trip) : '';
      return {
        trip,
        cover,
        destinations,
        countdown,
        year,
        isInternational,
        stopCount,
        notesDescription
      };
    });
  }, [trips, itineraries, locations, places, photos, getTripIsInternational, getTripNotesDescription]);

  const availableYears = useMemo(() => {
    const years = new Set();
    enrichedTrips.forEach(item => {
      if (item.year) years.add(item.year);
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [enrichedTrips]);

  const statusCounts = useMemo(() => {
    let planned = 0;
    let completed = 0;
    let shared = 0;
    enrichedTrips.forEach(({ trip }) => {
      if (trip.visited === 1) completed += 1;
      else planned += 1;
      if (isTripSharedAny(trip)) shared += 1;
    });
    return {
      all: enrichedTrips.length,
      planned,
      completed,
      shared
    };
  }, [enrichedTrips]);

  const totalDaysPlanned = useMemo(() => {
    return (trips || []).reduce((sum, t) => sum + (Number(t.length) > 0 ? Number(t.length) : 1), 0);
  }, [trips]);

  const filteredEntries = useMemo(() => {
    const rawQ = (tripSearchQuery || '').trim();
    const baseFiltered = enrichedTrips.filter(({ trip, year, isInternational }) => {
      if (tripFilterStatus === 'completed' && trip.visited !== 1) return false;
      if (tripFilterStatus === 'planned' && trip.visited === 1) return false;
      if (tripFilterStatus === 'shared' && !isTripSharedAny(trip)) return false;

      if (selectedYear !== 'all' && year !== selectedYear) return false;

      if (selectedScope === 'international' && !isInternational) return false;
      if (selectedScope === 'domestic' && isInternational) return false;

      return true;
    });

    if (!rawQ) return baseFiltered;

    return rankByRelevance(baseFiltered, ({ trip, destinations, notesDescription }) =>
      scoreWeightedFields(
        [
          { key: 'name', values: trip.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
          { key: 'destinations', values: destinations, weight: 0.62 },
          { key: 'notes', values: notesDescription, weight: 0.32 },
          { key: 'owner', values: [trip.owner_display_name, trip.owner_username], weight: 0.28 }
        ],
        rawQ
      )
    );
  }, [enrichedTrips, tripSearchQuery, tripFilterStatus, selectedYear, selectedScope]);

  // Select Active or Nearest Upcoming Trip for the Top Spotlight Card
  const spotlightEntry = useMemo(() => {
    if (filteredEntries.length === 0) return null;

    // 1. Pinned Active Trip always wins if it matches current filters
    if (activeTripId) {
      const pinned = filteredEntries.find(e => String(e.trip.id) === String(activeTripId));
      if (pinned) return { ...pinned, spotlightReason: 'active' };
    }

    // 2. Otherwise, when not filtering specifically to Completed trips, spotlight nearest ongoing/upcoming planned trip
    if (tripFilterStatus !== 'completed') {
      const todayIso = new Date().toISOString().split('T')[0];
      const upcomingOrOngoing = filteredEntries
        .filter(e => e.trip.visited !== 1 && e.trip.start_date)
        .filter(e => {
          const start = String(e.trip.start_date).slice(0, 10);
          const length = Math.max(1, Number(e.trip.length) || 1);
          const endDate = new Date(`${start}T00:00:00`);
          if (Number.isNaN(endDate.getTime())) return false;
          endDate.setDate(endDate.getDate() + length - 1);
          const endIso = endDate.toISOString().split('T')[0];
          return endIso >= todayIso;
        })
        .sort((a, b) => String(a.trip.start_date).localeCompare(String(b.trip.start_date)));

      if (upcomingOrOngoing.length > 0) {
        return { ...upcomingOrOngoing[0], spotlightReason: 'upcoming' };
      }

      // 3. If no dated upcoming trip, spotlight the first planned trip when not actively searching
      if (!tripSearchQuery.trim()) {
        const firstPlanned = filteredEntries.find(e => e.trip.visited !== 1);
        if (firstPlanned) return { ...firstPlanned, spotlightReason: 'featured' };
      }
    }

    return null;
  }, [filteredEntries, activeTripId, tripFilterStatus, tripSearchQuery]);

  const posterEntries = useMemo(() => {
    if (!spotlightEntry) return filteredEntries;
    return filteredEntries.filter(e => String(e.trip.id) !== String(spotlightEntry.trip.id));
  }, [filteredEntries, spotlightEntry]);

  // Real-time offline-first status & Option 3 day timeline for the spotlighted trip
  const spotlightStatus = useMemo(() => {
    if (!spotlightEntry?.trip) return null;
    return computeTripSpotlightStatus({
      trip: spotlightEntry.trip,
      itineraries,
      reservations,
      expenses,
      rates,
      tripNotes,
      locations,
      places,
      baseCurrency,
      formatDateFn: formatStartDate
    });
  }, [
    spotlightEntry,
    itineraries,
    reservations,
    expenses,
    rates,
    tripNotes,
    locations,
    places,
    baseCurrency,
    formatStartDate
  ]);

  const activeFilterCount =
    (tripSearchQuery.trim() ? 1 : 0) +
    (tripFilterStatus !== 'all' ? 1 : 0) +
    (selectedYear !== 'all' ? 1 : 0) +
    (selectedScope !== 'all' ? 1 : 0);

  const handleResetFilters = () => {
    setTripSearchQuery('');
    setTripFilterStatus('all');
    setSelectedYear('all');
    setSelectedScope('all');
  };

  // Resolve up to 4 overlapping traveler avatars for a trip with graceful fallback chain
  const renderAvatarStack = (trip) => {
    const items = buildTripTravelerItems({ trip, people, ownerProfile, userToken });
    return <TravelerAvatarStack items={items} maxVisible={4} />;
  };

  const renderSharedBadge = (trip) => {
    if (trip.shared_permission && trip.shared_permission !== 'owner') {
      return (
        <span className="trip-glass-pill is-shared">
          <Users size={11} aria-hidden="true" />
          {trip.shared_permission === 'edit' ? 'Co-Editor' : 'View-Only'}
        </span>
      );
    }
    if (Array.isArray(trip.collaborators) && trip.collaborators.length > 0) {
      return (
        <span className="trip-glass-pill is-shared">
          <Users size={11} aria-hidden="true" />
          Shared ({trip.collaborators.length})
        </span>
      );
    }
    return null;
  };

  return (
    <div className="app-sidebar-shell">
      {/* Mobile Collapsible Filter Toggle Bar (<= 1024px) */}
      <div className="app-mobile-filter-bar">
        <button
          type="button"
          className={`app-mobile-filter-toggle-btn mobile-icon-btn ${activeFilterCount > 0 ? 'has-filters' : ''}`}
          aria-expanded={mobileFiltersOpen}
          aria-label={mobileFiltersOpen ? 'Hide Filters' : 'Filters & Search'}
          title={mobileFiltersOpen ? 'Hide Filters' : 'Filters & Search'}
          onClick={() => setMobileFiltersOpen(prev => !prev)}
        >
          <Filter size={16} aria-hidden="true" />
          <span className="mobile-btn-label">{mobileFiltersOpen ? 'Hide Filters' : 'Filters & Search'}</span>
          {activeFilterCount > 0 && (
            <span className="app-sidebar-count-pill mobile-icon-badge" style={{ background: 'var(--accent-primary)', color: '#ffffff' }}>
              {activeFilterCount}
            </span>
          )}
        </button>

        {activeFilterCount > 0 && (
          <button
            type="button"
            className="trip-bento-link-btn mobile-icon-btn"
            aria-label="Reset Filters"
            title="Reset Filters"
            onClick={handleResetFilters}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span className="mobile-btn-label">Reset</span>
          </button>
        )}
      </div>

      {/* Sticky Left Filter Sidebar */}
      <aside
        className={`app-filter-sidebar ${mobileFiltersOpen ? 'is-mobile-open' : ''}`}
        aria-label="Trip filters"
      >
        {/* Search */}
        <div className="app-sidebar-group">
          <label htmlFor="trips-sidebar-search" className="app-sidebar-section-label">
            Search
          </label>
          <div className="app-sidebar-search-wrap">
            <Search size={15} className="app-sidebar-search-icon" aria-hidden="true" />
            <input
              id="trips-sidebar-search"
              type="text"
              className="app-sidebar-search-input"
              placeholder="Name, city, or notes..."
              value={tripSearchQuery}
              onChange={(e) => setTripSearchQuery(e.target.value)}
            />
            {tripSearchQuery && (
              <button
                type="button"
                className="app-sidebar-search-clear"
                onClick={() => setTripSearchQuery('')}
                aria-label="Clear trip search"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Status Navigation */}
        <div className="app-sidebar-group">
          <span className="app-sidebar-section-label">Status</span>
          <div className="app-sidebar-nav-list" role="group" aria-label="Filter trips by status">
            <button
              type="button"
              className={`app-sidebar-nav-btn ${tripFilterStatus === 'all' ? 'is-active' : ''}`}
              aria-pressed={tripFilterStatus === 'all'}
              onClick={() => setTripFilterStatus('all')}
            >
              <span className="app-sidebar-nav-btn-left">
                <Layers size={15} aria-hidden="true" />
                <span>All Trips</span>
              </span>
              <span className="app-sidebar-count-pill">{statusCounts.all}</span>
            </button>

            <button
              type="button"
              className={`app-sidebar-nav-btn ${tripFilterStatus === 'planned' ? 'is-active' : ''}`}
              aria-pressed={tripFilterStatus === 'planned'}
              onClick={() => setTripFilterStatus('planned')}
            >
              <span className="app-sidebar-nav-btn-left">
                <Calendar size={15} aria-hidden="true" />
                <span>Planned</span>
              </span>
              <span className="app-sidebar-count-pill">{statusCounts.planned}</span>
            </button>

            <button
              type="button"
              className={`app-sidebar-nav-btn ${tripFilterStatus === 'completed' ? 'is-active' : ''}`}
              aria-pressed={tripFilterStatus === 'completed'}
              onClick={() => setTripFilterStatus('completed')}
            >
              <span className="app-sidebar-nav-btn-left">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Completed</span>
              </span>
              <span className="app-sidebar-count-pill">{statusCounts.completed}</span>
            </button>

            <button
              type="button"
              className={`app-sidebar-nav-btn ${tripFilterStatus === 'shared' ? 'is-active' : ''}`}
              aria-pressed={tripFilterStatus === 'shared'}
              onClick={() => setTripFilterStatus('shared')}
            >
              <span className="app-sidebar-nav-btn-left">
                <Users size={15} aria-hidden="true" />
                <span>Shared</span>
              </span>
              <span className="app-sidebar-count-pill">{statusCounts.shared}</span>
            </button>
          </div>
        </div>

        {/* Dynamic Year Chips */}
        {availableYears.length > 0 && (
          <div className="app-sidebar-group">
            <span className="app-sidebar-section-label">Year</span>
            <div className="app-sidebar-chip-group" role="group" aria-label="Filter trips by year">
              <button
                type="button"
                className={`app-sidebar-chip ${selectedYear === 'all' ? 'is-active' : ''}`}
                aria-pressed={selectedYear === 'all'}
                onClick={() => setSelectedYear('all')}
              >
                All
              </button>
              {availableYears.map(yr => (
                <button
                  key={yr}
                  type="button"
                  className={`app-sidebar-chip ${selectedYear === yr ? 'is-active' : ''}`}
                  aria-pressed={selectedYear === yr}
                  onClick={() => setSelectedYear(yr)}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Scope Chips */}
        <div className="app-sidebar-group">
          <span className="app-sidebar-section-label">Scope</span>
          <div className="app-sidebar-chip-group" role="group" aria-label="Filter trips by travel scope">
            <button
              type="button"
              className={`app-sidebar-chip ${selectedScope === 'all' ? 'is-active' : ''}`}
              aria-pressed={selectedScope === 'all'}
              onClick={() => setSelectedScope('all')}
            >
              All
            </button>
            <button
              type="button"
              className={`app-sidebar-chip ${selectedScope === 'domestic' ? 'is-active' : ''}`}
              aria-pressed={selectedScope === 'domestic'}
              onClick={() => setSelectedScope('domestic')}
            >
              <Home size={12} aria-hidden="true" /> Domestic
            </button>
            <button
              type="button"
              className={`app-sidebar-chip ${selectedScope === 'international' ? 'is-active' : ''}`}
              aria-pressed={selectedScope === 'international'}
              onClick={() => setSelectedScope('international')}
            >
              <Globe size={12} aria-hidden="true" /> International
            </button>
          </div>
        </div>

        {activeFilterCount > 0 && (
          <button
            type="button"
            className="trip-bento-link-btn"
            style={{ alignSelf: 'flex-start', paddingLeft: '2px' }}
            onClick={handleResetFilters}
          >
            <RotateCcw size={13} aria-hidden="true" /> Clear all filters ({activeFilterCount})
          </button>
        )}

        <hr className="app-sidebar-divider" />

        {/* Secondary Utilities */}
        <div className="app-sidebar-group">
          <span className="app-sidebar-section-label">Tools</span>
          <button
            type="button"
            className="app-sidebar-utility-btn"
            onClick={onOpenFootprint}
            title="View Global OwnTracks Travel Footprint"
          >
            <Map size={15} style={{ color: 'var(--accent-secondary)', flexShrink: 0 }} aria-hidden="true" />
            <span>Travel Footprint</span>
          </button>
          <button
            type="button"
            className="app-sidebar-utility-btn"
            onClick={onImportTrip}
            title="Import a Trip Plan (.json)"
          >
            <Upload size={15} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} aria-hidden="true" />
            <span>Import Trip (.json)</span>
          </button>
        </div>
      </aside>

      {/* Main Right Canvas */}
      <section className="trips-main-canvas" aria-label="Trips dashboard">
        {/* Clean Header Row */}
        <div className="trips-dashboard-header">
          <div>
            <h2 className="trips-dashboard-title">Trip Planner</h2>
            <p className="trips-dashboard-subtitle">
              {trips.length === 0
                ? 'Plan itineraries, reservations, budgets, and offline trip modes.'
                : `${trips.length} ${trips.length === 1 ? 'trip' : 'trips'} · ${totalDaysPlanned} ${totalDaysPlanned === 1 ? 'day' : 'days'} planned`}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary mobile-icon-btn"
            onClick={onPlanNewTrip}
            aria-label="Plan New Trip"
            title="Plan New Trip"
            style={{ width: 'auto', padding: '10px 18px', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}
          >
            <Compass size={17} aria-hidden="true" />
            <span className="mobile-btn-label">Plan New Trip</span>
          </button>
        </div>

        {/* Calm Loading Skeleton while Dexie hydrates (prevents Empty State flash on tab entry) */}
        {isLoading && trips.length === 0 ? (
          <div className="trips-loading-skeleton" aria-busy="true" aria-label="Loading trips">
            <div className="trips-skeleton-spotlight" />
            <div className="trip-poster-grid">
              <div className="trips-skeleton-card" />
              <div className="trips-skeleton-card" />
              <div className="trips-skeleton-card" />
            </div>
          </div>
        ) : trips.length === 0 ? (
          <div className="empty-state" style={{ maxWidth: '560px', margin: '12px auto' }}>
            <Calendar size={48} className="empty-state-icon" />
            <h3>No Planned Trips</h3>
            <p>Create a trip itinerary, log travel reservations, and plan your budget limits before departing.</p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onPlanNewTrip}
                style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
              >
                <Compass size={18} aria-hidden="true" />
                <span>Plan New Trip</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onImportTrip}
                style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
              >
                <Upload size={18} aria-hidden="true" />
                <span>Import Trip</span>
              </button>
            </div>
          </div>
        ) : filteredEntries.length === 0 ? (
          /* Empty State: No Filter Matches */
          <div className="empty-state" style={{ maxWidth: '520px', margin: '12px auto' }}>
            <Search size={42} className="empty-state-icon" />
            <h3>No Matching Trips</h3>
            <p>No trips match your current search or sidebar filters.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleResetFilters}
              style={{ width: 'auto', marginTop: '14px', display: 'inline-flex', alignItems: 'center', gap: '7px' }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Reset Filters</span>
            </button>
          </div>
        ) : (
          <>
            {/* Active / Upcoming Trip Spotlight Card (Option 3 Day Timeline + Auto Phase Switch) */}
            {spotlightEntry && spotlightStatus && (() => {
              const { trip, cover, destinations, countdown, spotlightReason } = spotlightEntry;
              const {
                phase,
                lengthDays,
                dateRangeLabel,
                days,
                today,
                mediaChip,
                itinerary: itinStats,
                stays: stayStats,
                bookings: bookingStats,
                budget: budgetStats,
                extras: extraStats,
                readiness
              } = spotlightStatus;
              const isPinned = String(activeTripId) === String(trip.id);
              const isReadOnly = trip.shared_permission === 'view';
              const isOngoing = phase === 'ongoing';
              const isWrapUpOrDone = phase === 'wrapup' || phase === 'completed';
              const hasDesktopScroll = days.length > 8;
              const hasMobileScroll = days.length > 4;

              const primaryOpenTarget = isOngoing && today
                ? { tab: 'itinerary', dayDate: today.date }
                : null;
              const primaryBtnLabel = isOngoing && today
                ? `Open Today (Day ${today.dayNumber})`
                : (isWrapUpOrDone ? 'Review Trip' : 'Open Trip Plan');
              const tripModeBtnLabel = isOngoing ? 'Resume Trip Mode' : 'Start Trip Mode';

              const wrapUpAction = readiness.wrapUpPrimaryTodo;

              return (
                <article className="trip-spotlight-card" aria-label={`Featured trip: ${trip.name}`}>
                  <div
                    className="trip-spotlight-media"
                    onClick={() => onSelectTrip(trip, primaryOpenTarget)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTrip(trip, primaryOpenTarget);
                      }
                    }}
                    aria-label={`Open ${trip.name}`}
                  >
                    {cover.source === 'auto' && Array.isArray(cover.images) && cover.images.length > 1 ? (
                      <div className="trip-spotlight-img has-slideshow">
                        <AnimatedCoverSlideshow
                          entityId={`trip-spotlight-${trip.id}`}
                          images={cover.images}
                          fallbackSrc={null}
                          fallbackGradient={cover.fallbackGradient}
                          controlsPosition="bottom-right"
                          alt={trip.name}
                        />
                      </div>
                    ) : cover.url ? (
                      <img
                        src={cover.url}
                        alt={trip.name}
                        className="trip-spotlight-img"
                        style={{ objectPosition: cover.position }}
                        fetchpriority="high"
                      />
                    ) : (
                      <div className="trip-spotlight-img" style={{ background: cover.fallbackGradient }} />
                    )}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'linear-gradient(to top var(--in-oklab), rgba(8,10,18,0.62) 0%, rgba(8,10,18,0.12) 48%, rgba(8,10,18,0.18) 100%)',
                        pointerEvents: 'none'
                      }}
                    />
                    <div className="trip-spotlight-media-badge-row">
                      <div className="trip-poster-badges">
                        {renderSharedBadge(trip)}
                      </div>
                      <button
                        type="button"
                        className={`trip-poster-star-btn ${isPinned ? 'is-active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleActiveTrip(trip.id);
                        }}
                        title={isPinned ? 'Unpin Active Trip' : 'Pin as Active Trip'}
                        aria-label={isPinned ? `Unpin ${trip.name} as active trip` : `Pin ${trip.name} as active trip`}
                        aria-pressed={isPinned}
                      >
                        <Star size={15} fill={isPinned ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                    </div>
                    {mediaChip && (
                      <div className="trip-spotlight-media-footer">
                        <span className="trip-spotlight-media-chip">{mediaChip}</span>
                      </div>
                    )}
                  </div>

                  <div className="trip-spotlight-body">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 }}>
                      {/* Top Pill Row + Phase-Aware Right Summary */}
                      <div className="trip-spotlight-top-row">
                        <div className="trip-spotlight-pills">
                          <span className={`trip-spotlight-badge ${isPinned ? 'is-pinned' : ''}`}>
                            <Star size={12} fill={isPinned ? 'currentColor' : 'none'} aria-hidden="true" />
                            {isPinned
                              ? 'Active Trip'
                              : spotlightReason === 'upcoming'
                                ? 'Next Up'
                                : 'Featured Trip'}
                          </span>
                          {isOngoing && today ? (
                            <span className="trip-countdown-pill is-ongoing">
                              ● Ongoing · Day {today.dayNumber} of {lengthDays}
                            </span>
                          ) : phase === 'wrapup' ? (
                            <span className="trip-countdown-pill is-wrapup">
                              Trip Ended · Wrap-Up
                            </span>
                          ) : phase === 'completed' ? (
                            <span className="trip-countdown-pill">
                              ✓ Completed
                            </span>
                          ) : countdown ? (
                            <span className={`trip-countdown-pill ${countdown.tone === 'past' ? 'is-past' : ''}`}>
                              {countdown.label}
                            </span>
                          ) : null}
                          {trip.shared_permission && trip.shared_permission !== 'owner' && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--accent-secondary)', fontWeight: 600 }}>
                              Shared by @{trip.owner_display_name || trip.owner_username || 'user'}
                            </span>
                          )}
                        </div>

                        <span className="trip-spotlight-summary-metric">
                          {isOngoing ? (
                            budgetStats.hasLimit ? (
                              <span style={{ color: budgetStats.isOver ? 'var(--accent-red-text)' : 'var(--accent-emerald-text)' }}>
                                {budgetStats.isOver
                                  ? `Over by ${budgetStats.compactSpent}`
                                  : `${budgetStats.compactRemaining} left`}
                              </span>
                            ) : (
                              `${itinStats.totalStops} ${itinStats.totalStops === 1 ? 'stop' : 'stops'} total`
                            )
                          ) : isWrapUpOrDone ? (
                            `${dateRangeLabel} · ${lengthDays}d`
                          ) : (
                            `${itinStats.plannedDays}/${lengthDays} days planned · ${itinStats.totalStops} ${itinStats.totalStops === 1 ? 'stop' : 'stops'}`
                          )}
                        </span>
                      </div>

                      {/* Title + Clean Contextual Meta */}
                      <div>
                        <h3
                          className="trip-spotlight-title"
                          onClick={() => onSelectTrip(trip, primaryOpenTarget)}
                        >
                          {trip.name}
                        </h3>

                        <div className="trip-spotlight-meta-list" style={{ marginTop: '4px' }}>
                          {isOngoing && today ? (
                            <>
                              {(today.cityName || destinations.length > 0) && (
                                <span className="trip-spotlight-meta-item">
                                  <MapPin size={13} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} aria-hidden="true" />
                                  <span>{today.cityName || destinations.join(' · ')}</span>
                                </span>
                              )}
                              {today.hotelName && (
                                <span className="trip-spotlight-meta-item">
                                  <span>🏨 Tonight: {today.hotelName}</span>
                                </span>
                              )}
                            </>
                          ) : isWrapUpOrDone ? (
                            <>
                              {destinations.length > 0 && (
                                <span className="trip-spotlight-meta-item">
                                  <MapPin size={13} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} aria-hidden="true" />
                                  <span>{destinations.join(' · ')}</span>
                                </span>
                              )}
                              <span className="trip-spotlight-meta-item">
                                <span>
                                  {itinStats.totalStops} {itinStats.totalStops === 1 ? 'stop' : 'stops'}
                                  {budgetStats.actualSpent > 0
                                    ? ` · Final spend ${budgetStats.compactSpent}${budgetStats.hasLimit ? ` / ${budgetStats.compactLimit} (${budgetStats.pct}%)` : ''}`
                                    : ''}
                                </span>
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="trip-spotlight-meta-item">
                                <Calendar size={13} style={{ color: 'var(--accent-secondary)', flexShrink: 0 }} aria-hidden="true" />
                                <span>
                                  {dateRangeLabel} ({lengthDays} {lengthDays === 1 ? 'day' : 'days'})
                                </span>
                              </span>
                              <span className="trip-spotlight-meta-item trip-spotlight-day-cue">
                                <span className="trip-cue-desktop">Click any day to open Itinerary</span>
                                <span className="trip-cue-mobile">
                                  {hasMobileScroll ? 'Swipe days →' : 'Tap any day'}
                                </span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Phase-Adaptive Dynamic Center Block */}
                      {isOngoing && today ? (
                        <div
                          className="trip-spotlight-agenda"
                          role="button"
                          tabIndex={0}
                          onClick={() => onSelectTrip(trip, { tab: 'itinerary', dayDate: today.date })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectTrip(trip, { tab: 'itinerary', dayDate: today.date });
                            }
                          }}
                          aria-label={`Open Today's Schedule (Day ${today.dayNumber})`}
                        >
                          <div className="trip-spotlight-agenda-head">
                            <span>Today&apos;s Schedule · {today.shortDate}</span>
                            <span>
                              {today.totalStops} {today.totalStops === 1 ? 'stop' : 'stops'} planned
                            </span>
                          </div>
                          {today.stops.length > 0 ? (
                            <div className="trip-spotlight-agenda-stops">
                              {today.stops.slice(0, 3).map((stopName, idx) => (
                                <React.Fragment key={`${stopName}-${idx}`}>
                                  {idx > 0 && (
                                    <span className="trip-spotlight-agenda-arrow" aria-hidden="true">→</span>
                                  )}
                                  <span className="trip-spotlight-agenda-step">
                                    <span className="trip-spotlight-agenda-num">{idx + 1}</span>
                                    <span className="trip-spotlight-agenda-name">{stopName}</span>
                                  </span>
                                </React.Fragment>
                              ))}
                              {today.totalStops > 3 && (
                                <span className="trip-spotlight-agenda-more">+{today.totalStops - 3} more</span>
                              )}
                            </div>
                          ) : (
                            <p className="trip-spotlight-agenda-empty">
                              No stops scheduled for Day {today.dayNumber} yet — click to open today&apos;s itinerary.
                            </p>
                          )}
                        </div>
                      ) : isWrapUpOrDone ? (
                        <div className={`trip-spotlight-wrapup ${wrapUpAction ? 'has-action' : 'is-complete'}`}>
                          <div className="trip-spotlight-wrapup-text">
                            <span className="trip-spotlight-wrapup-kicker">
                              {wrapUpAction ? '✨ Post-Trip Wrap-Up' : '✓ Trip Archived'}
                            </span>
                            <span className="trip-spotlight-wrapup-main">
                              {wrapUpAction
                                ? wrapUpAction.text
                                : `${extraStats.albumsCount > 0 ? `${extraStats.albumsCount} Immich ${extraStats.albumsCount === 1 ? 'album' : 'albums'} linked · ` : ''}${itinStats.totalStops} stops recorded`}
                            </span>
                          </div>
                          {wrapUpAction && (
                            <button
                              type="button"
                              className="trip-spotlight-wrapup-cta"
                              onClick={() => onSelectTrip(trip, {
                                tab: wrapUpAction.targetTab || 'overview',
                                quickAction: isReadOnly ? undefined : wrapUpAction.quickAction
                              })}
                            >
                              {isReadOnly ? (wrapUpAction.readOnlyLabel || 'View →') : wrapUpAction.actionLabel}
                            </button>
                          )}
                        </div>
                      ) : (
                        /* Pure Option 3: Interactive Horizontal Day Timeline + Clickable Logistics Strip */
                        <>
                          <div className={`trip-day-timeline-wrap ${hasDesktopScroll ? 'has-scroll-desktop' : ''} ${hasMobileScroll ? 'has-scroll-mobile' : ''}`}>
                            <div
                              className={`trip-day-timeline-track ${hasDesktopScroll ? 'is-scrollable-desktop' : ''} ${hasMobileScroll ? 'is-scrollable-mobile' : ''}`}
                              style={{
                                '--day-cols-desktop': Math.min(days.length, 8),
                                '--day-cols-mobile': Math.min(days.length, 4)
                              }}
                              role="group"
                              aria-label={`${trip.name} day-by-day itinerary timeline`}
                            >
                              {days.map((day) => {
                                const dayIcon = day.hasReturnFlight
                                  ? '✈️'
                                  : day.hasHotel
                                    ? '🏨'
                                    : day.needsOvernightStay
                                      ? '⚠️'
                                      : day.hasOutboundFlight
                                        ? '✈️'
                                        : '·';
                                const dayIconTitle = day.hasReturnFlight
                                  ? 'Return transit configured'
                                  : day.hasHotel
                                    ? `Stay: ${day.hotelName || 'Assigned'}`
                                    : day.needsOvernightStay
                                      ? 'Overnight stay not assigned yet'
                                      : day.hasOutboundFlight
                                        ? 'Outbound transit configured'
                                        : '';
                                return (
                                  <button
                                    key={day.date}
                                    type="button"
                                    className={`trip-day-cell ${day.isOpen ? 'is-open' : 'is-planned'}`}
                                    onClick={() => onSelectTrip(trip, { tab: 'itinerary', dayDate: day.date })}
                                    title={`Open Day ${day.dayNumber}${day.cityName ? ` (${day.cityName})` : ''} — ${day.isOpen ? 'Open (0 stops)' : `${day.stopCount} stops`}${dayIconTitle ? ` · ${dayIconTitle}` : ''}`}
                                    aria-label={`Open Day ${day.dayNumber}, ${day.cityName || day.shortDate || ''}, ${day.isOpen ? 'open, no stops yet' : `${day.stopCount} stops`}`}
                                  >
                                    <span className="trip-day-cell-num">D{day.dayNumber}</span>
                                    <span className="trip-day-cell-city">
                                      {(day.cityName ? day.cityName.split(',')[0].trim() : '') || day.shortDate || '—'}
                                    </span>
                                    <span className="trip-day-cell-stops">
                                      {day.isOpen ? 'Open' : `${day.stopCount} ${day.stopCount === 1 ? 'stop' : 'stops'}`}
                                    </span>
                                    <span
                                      className={`trip-day-cell-icon ${dayIcon === '⚠️' ? 'is-warn' : ''}`}
                                      aria-hidden="true"
                                    >
                                      {dayIcon}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            {hasDesktopScroll && (
                              <div className="trip-day-timeline-hint">
                                <span>Showing D1–D8 of {days.length}</span>
                                <span>Scroll for D9–D{days.length} →</span>
                              </div>
                            )}
                          </div>

                          <div className="trip-logistics-strip" role="group" aria-label="Trip logistics quick links">
                            <button
                              type="button"
                              className="trip-logistics-item"
                              onClick={() => onSelectTrip(trip, { tab: 'reservations' })}
                              title={bookingStats.outboundSummary ? `Open Reservations (${bookingStats.outboundSummary})` : 'Open Reservations'}
                            >
                              <span aria-hidden="true">✈️</span>
                              <span>
                                {bookingStats.totalCount > 0 ? (
                                  <>
                                    <b>{bookingStats.totalCount}</b> {bookingStats.totalCount === 1 ? 'booking' : 'bookings'}
                                  </>
                                ) : bookingStats.outboundSummary ? (
                                  bookingStats.outboundSummary
                                ) : (
                                  isReadOnly ? '0 bookings' : 'Add bookings'
                                )}
                              </span>
                            </button>

                            {stayStats.isApplicable && (
                              <>
                                <span className="trip-logistics-sep" aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  className="trip-logistics-item"
                                  onClick={() => onSelectTrip(trip, {
                                    tab: 'itinerary',
                                    dayDate: stayStats.missingStayDays[0]?.date || days[0]?.date
                                  })}
                                  title="Review overnight stays in Itinerary"
                                >
                                  <span aria-hidden="true">🏨</span>
                                  <span>
                                    <b>{stayStats.assignedNights}/{stayStats.requiredNights}</b> nights
                                  </span>
                                </button>
                              </>
                            )}

                            <span className="trip-logistics-sep" aria-hidden="true">·</span>
                            <button
                              type="button"
                              className="trip-logistics-item"
                              onClick={() => onSelectTrip(trip, { tab: 'budget' })}
                              title="Open Budget & Split"
                            >
                              <span aria-hidden="true">💰</span>
                              <span>
                                {budgetStats.hasLimit ? (
                                  <>
                                    <b>{budgetStats.compactSpent}</b> / {budgetStats.compactLimit}
                                    <span className="trip-logi-extra"> ({budgetStats.pct}%)</span>
                                  </>
                                ) : budgetStats.actualSpent > 0 ? (
                                  <><b>{budgetStats.compactSpent}</b> spent</>
                                ) : (
                                  isReadOnly ? 'No budget' : 'Set budget'
                                )}
                              </span>
                            </button>

                            <span className="trip-logistics-sep" aria-hidden="true">·</span>
                            <button
                              type="button"
                              className="trip-logistics-item"
                              onClick={() => onSelectTrip(trip, { tab: 'media' })}
                              title="Open Trip Notes & Media"
                            >
                              <span aria-hidden="true">📝</span>
                              <span>
                                <b>{extraStats.notesCount}</b> {extraStats.notesCount === 1 ? 'note' : 'notes'}
                              </span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="trip-spotlight-footer">
                      <div>{renderAvatarStack(trip)}</div>
                      <div className="trip-spotlight-actions">
                        <button
                          type="button"
                          className="btn btn-primary mobile-icon-btn"
                          onClick={() => onSelectTrip(trip, primaryOpenTarget)}
                          aria-label={primaryBtnLabel}
                          title={primaryBtnLabel}
                          style={{ width: 'auto', padding: '8px 16px', fontSize: '0.83rem', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                        >
                          <ArrowUpRight size={16} aria-hidden="true" />
                          <span className="mobile-btn-label">{primaryBtnLabel}</span>
                        </button>
                        {onStartTripMode && (
                          <button
                            type="button"
                            className="btn btn-secondary mobile-icon-btn"
                            onClick={() => onStartTripMode(trip.id)}
                            style={{ width: 'auto', padding: '8px 14px', fontSize: '0.83rem', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
                            aria-label={tripModeBtnLabel}
                            title="Launch offline-first Trip Mode for this journey"
                          >
                            <Play size={15} style={{ color: '#10b981' }} aria-hidden="true" />
                            <span className="mobile-btn-label">{tripModeBtnLabel}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })()}

            {/* All Trips Tall 3:4 Full-Bleed Poster Card Grid */}
            {posterEntries.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="trips-section-heading-row">
                  <h3 className="trips-section-heading">
                    <span>{spotlightEntry ? 'All Trips' : 'Trips'}</span>
                    <span className="app-sidebar-count-pill">{posterEntries.length}</span>
                  </h3>
                </div>

                <div className="trip-poster-grid">
                  {posterEntries.map(({ trip, cover, destinations, countdown, stopCount, isInternational }) => {
                    const isPinned = String(activeTripId) === String(trip.id);
                    const lengthDays = trip.length || 1;
                    return (
                      <article
                        key={trip.id}
                        className="trip-poster-card"
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectTrip(trip)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectTrip(trip);
                          }
                        }}
                        aria-label={`Open trip ${trip.name}`}
                      >
                        {/* Full-Bleed Cover Photo (Ken Burns + Crossfade when auto-resolved with 2+ photos; static when custom pinned) */}
                        <div className="trip-poster-bg">
                          {cover.source === 'auto' && Array.isArray(cover.images) && cover.images.length > 1 ? (
                            <div className="trip-poster-bg-img has-slideshow">
                              <AnimatedCoverSlideshow
                                entityId={`trip-poster-${trip.id}`}
                                images={cover.images}
                                fallbackSrc={null}
                                fallbackGradient={cover.fallbackGradient}
                                controlsPosition="top-right-inset"
                                alt={trip.name}
                              />
                            </div>
                          ) : cover.url ? (
                            <img
                              src={cover.url}
                              alt=""
                              className="trip-poster-bg-img"
                              style={{ objectPosition: cover.position }}
                              loading="lazy"
                            />
                          ) : (
                            <div className="trip-poster-bg-img" style={{ background: cover.fallbackGradient }} />
                          )}
                        </div>
                        <div className="trip-poster-scrim" />

                        {/* Top Row: Frosted Status/Shared Badges + Quiet Active Star Toggle */}
                        <div className="trip-poster-top">
                          <div className="trip-poster-badges">
                            <span className={`trip-glass-pill ${trip.visited === 1 ? 'is-active-status' : ''}`}>
                              {trip.visited === 1
                                ? '✓ Completed'
                                : (countdown && countdown.tone !== 'past' ? countdown.label : 'Planned')}
                            </span>
                            {renderSharedBadge(trip)}
                          </div>
                          <button
                            type="button"
                            className={`trip-poster-star-btn ${isPinned ? 'is-active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleActiveTrip(trip.id);
                            }}
                            title={isPinned ? 'Unpin Active Trip' : 'Pin as Active Trip'}
                            aria-label={isPinned ? `Unpin ${trip.name} as active trip` : `Pin ${trip.name} as active trip`}
                            aria-pressed={isPinned}
                          >
                            <Star size={14} fill={isPinned ? 'currentColor' : 'none'} aria-hidden="true" />
                          </button>
                        </div>

                        {/* Bottom Content over Dark Scrim */}
                        <div className="trip-poster-bottom">
                          {renderAvatarStack(trip)}
                          <h3 className="trip-poster-title">{trip.name}</h3>
                          <div className="trip-poster-meta">
                            <span>{formatStartDate(trip.start_date)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{lengthDays} {lengthDays === 1 ? 'day' : 'days'}</span>
                          </div>
                          {destinations.length > 0 && (
                            <div
                              style={{
                                fontSize: '0.76rem',
                                color: 'rgba(226, 232, 240, 0.9)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                              title={destinations.join(', ')}
                            >
                              📍 {destinations.join(' · ')}
                            </div>
                          )}
                          <div className="trip-poster-footer">
                            <span>{stopCount} {stopCount === 1 ? 'stop' : 'stops'}</span>
                            <span>
                              {trip.shared_permission && trip.shared_permission !== 'owner'
                                ? `@${trip.owner_display_name || trip.owner_username || 'shared'}`
                                : (isInternational ? 'International' : 'Domestic')}
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
