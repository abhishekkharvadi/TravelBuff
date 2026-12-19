import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  List,
  Map,
  Maximize2,
  Navigation,
  Plus,
  RefreshCw,
  Undo2,
  X
} from 'lucide-react';
import MapView from '../MapView.jsx';
import TripItineraryHierarchyView from './TripItineraryHierarchyView.jsx';
import { getDayColor } from '../../utils/dayColors.js';
import {
  computeTripPlannedDistanceKm,
  matchItineraryItemToDay
} from './tripViewUtils.js';

/**
 * Tab 2: Split-Screen Itinerary & Synchronized Co-Pilot Map (Concept A).
 * Left pane (60%): Day selector chips, Quick Add Stop, and decluttered timeline cards.
 * Right pane (40%): Sticky Co-Pilot Map synced to active day with 2-way stop↔marker highlighting.
 * Below 1024px: Clean List | Map switcher.
 */
export default function TripItinerarySplitView({
  isActiveTab = false,
  selectedTrip,
  currentTrip,
  itineraryDays = [],
  itineraries = [],
  combinedPlaces = [],
  allSelectablePlaces = [],
  distances = {},
  reservations = [],
  userAddresses = [],
  locations = [],
  photos = [],
  readOnly = false,
  selectedItineraryDay,
  onSelectItineraryDay,
  collapsedDays = {},
  onToggleDayCollapse,
  onToggleAllDaysCollapse,
  printOptPageBreakDays = false,
  unmappedRecommendations = [],
  onSaveRecommendation,
  handleViewAttachment,
  handleDeleteReservation,
  handleDeleteItineraryItem,
  onMoveStop,
  onMoveStopToDay,
  onUpdateStopNote,
  onQuickAddStop,
  onOptimizeDay,
  optimizeUndoBanner = null,
  onUndoOptimize,
  onDismissOptimizeUndo,
  tripWeatherDays = {},
  weatherEnabled = true,
  tempUnit = 'C',
  onOpenMapWorkspace,
  onExpandFullMap,
  getHaversine,
  onUpdateTrip,
  // Map & GPS props
  mapPoints = [],
  showGpsTrail = false,
  onToggleGpsTrail,
  loadingGpsTrail = false,
  gpsTrackPoints = [],
  gpsTrailNotice = '',
  onDismissGpsNotice,
  gpsOffRouteStatus,
  tripGpsDistanceData
}) {
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'map'
  const [highlightedPointId, setHighlightedPointId] = useState(null);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickAddSearch, setQuickAddSearch] = useState('');
  const [quickAddTargetDate, setQuickAddTargetDate] = useState('');

  const activeTrip = selectedTrip || currentTrip;
  const hasMatchingSelectedDay = Boolean(
    selectedItineraryDay && itineraryDays.some(d => d.date === selectedItineraryDay)
  );
  const isAllDays = !hasMatchingSelectedDay;

  // Accurate day-scoped (or all-days) planned route distance
  const scopedPlannedKm = useMemo(() => computeTripPlannedDistanceKm({
    trip: activeTrip,
    itineraryDays,
    itineraries,
    combinedPlaces,
    locations,
    distances,
    getHaversine,
    selectedDayDate: selectedItineraryDay || null
  }), [activeTrip, itineraryDays, itineraries, combinedPlaces, locations, distances, getHaversine, selectedItineraryDay]);

  const actualGpsKm = tripGpsDistanceData?.totalKm !== undefined
    ? Number(Number(tripGpsDistanceData.totalKm).toFixed(2))
    : 0;

  // Count stops per day for day chips
  const stopCountByDate = useMemo(() => {
    const counts = {};
    const tripItins = (itineraries || []).filter(i => activeTrip && String(i.trip_id) === String(activeTrip.id));
    itineraryDays.forEach(d => {
      counts[d.date] = tripItins.filter(i => matchItineraryItemToDay(i, d)).length;
    });
    return counts;
  }, [itineraries, itineraryDays, activeTrip]);

  // Filterable places for inline Quick-Add Stop
  const quickAddCandidates = useMemo(() => {
    const q = quickAddSearch.trim().toLowerCase();
    return (allSelectablePlaces || [])
      .filter(p => p && p.is_folder !== 1 && !p.is_home)
      .filter(p => !q || (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q))
      .slice(0, 25);
  }, [allSelectablePlaces, quickAddSearch]);

  const handleMarkerClickFromMap = (point) => {
    if (!point?.id) return;
    setHighlightedPointId(point.id);
    if (typeof document !== 'undefined') {
      const targetEl = document.querySelector(`[data-map-point-id="${CSS.escape(String(point.id))}"]`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const allDaysCollapsed = itineraryDays.length > 0 && itineraryDays.every(d => collapsedDays[d.date]);
  const effectiveAddDate = quickAddTargetDate || selectedItineraryDay || itineraryDays[0]?.date || '';

  // Mount Co-Pilot Map only when Itinerary tab is active (prevents hidden Leaflet/GMaps overhead)
  const shouldMountCopilotMap = isActiveTab;

  return (
    <div className="trip-tab-panel-inner">
      {/* Top Itinerary Toolbar: Day Selector Chips + Quick Actions + Mobile List/Map Toggle */}
      <div className="trip-itinerary-toolbar no-print">
        <div className="trip-day-chip-strip" role="group" aria-label="Filter itinerary by day">
          {itineraryDays.length > 1 && (
            <button
              type="button"
              className="trip-day-chip"
              onClick={() => onSelectItineraryDay(null)}
              style={isAllDays ? {
                background: 'rgba(139, 92, 246, 0.2)',
                borderColor: 'var(--accent-primary)',
                color: 'var(--accent-primary)'
              } : undefined}
            >
              All Days ({itineraryDays.length})
            </button>
          )}
          {itineraryDays.map((day, dIdx) => {
            const dColor = getDayColor(dIdx);
            const isSelected = selectedItineraryDay === day.date;
            const count = stopCountByDate[day.date] || 0;
            return (
              <button
                key={day.date}
                type="button"
                className="trip-day-chip"
                onClick={() => onSelectItineraryDay(day.date)}
                style={isSelected ? {
                  background: `${dColor}24`,
                  borderColor: dColor,
                  color: dColor
                } : undefined}
                title={day.label}
              >
                <span>Day {dIdx + 1}</span>
                {count > 0 && (
                  <span style={{ fontSize: '0.68rem', opacity: 0.85, fontWeight: 700 }}>
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
          {/* Mobile/Tablet List | Map Toggle */}
          <div className="trip-mobile-split-toggle" role="group" aria-label="Switch itinerary view">
            <button
              type="button"
              className={mobileView === 'list' ? 'active' : ''}
              onClick={() => setMobileView('list')}
            >
              <List size={13} aria-hidden="true" /> List
            </button>
            <button
              type="button"
              className={mobileView === 'map' ? 'active' : ''}
              onClick={() => setMobileView('map')}
            >
              <Map size={13} aria-hidden="true" /> Map
            </button>
          </div>

          {isAllDays && itineraryDays.length > 1 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onToggleAllDaysCollapse(!allDaysCollapsed)}
              style={{ width: 'auto', padding: '5px 10px', fontSize: '0.76rem' }}
            >
              {allDaysCollapsed ? 'Expand All' : 'Collapse All'}
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setQuickAddTargetDate(selectedItineraryDay || itineraryDays[0]?.date || '');
                setShowQuickAdd(prev => !prev);
              }}
              style={{ width: 'auto', padding: '5px 12px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Plus size={14} aria-hidden="true" /> Add Stop
            </button>
          )}
        </div>
      </div>

      {/* Inline Quick-Add Stop Drawer */}
      {!readOnly && showQuickAdd && (
        <div
          className="no-print"
          style={{
            marginBottom: '16px',
            padding: '14px 16px',
            borderRadius: '12px',
            background: 'var(--bg-surface-elevated)',
            border: '1px solid rgba(139, 92, 246, 0.35)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
              + Quick Add Saved Place to Itinerary
            </strong>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowQuickAdd(false);
                  if (onOpenMapWorkspace) onOpenMapWorkspace();
                }}
                style={{ width: 'auto', padding: '4px 10px', fontSize: '0.74rem' }}
              >
                Open Full 3-Column Workspace
              </button>
              <button
                type="button"
                className="trip-stop-action-btn"
                onClick={() => setShowQuickAdd(false)}
                aria-label="Close quick add"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
            <select
              className="form-control"
              value={effectiveAddDate}
              onChange={(e) => setQuickAddTargetDate(e.target.value)}
              style={{ width: 'auto', minWidth: '170px', height: '34px', fontSize: '0.8rem', padding: '4px 8px' }}
              aria-label="Target Day"
            >
              {itineraryDays.map((d, i) => (
                <option key={d.date} value={d.date}>{d.label || `Day ${i + 1}`}</option>
              ))}
            </select>
            <input
              type="text"
              className="form-control"
              placeholder="Search saved places by name or category..."
              value={quickAddSearch}
              onChange={(e) => setQuickAddSearch(e.target.value)}
              style={{ flex: 1, minWidth: '200px', height: '34px', fontSize: '0.8rem', padding: '4px 10px' }}
              autoFocus
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '150px', overflowY: 'auto' }}>
            {quickAddCandidates.length === 0 ? (
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                No matching places found. Use the 3-Column Map Workspace to discover or create new places.
              </span>
            ) : (
              quickAddCandidates.map(place => (
                <button
                  key={place.id}
                  type="button"
                  onClick={async () => {
                    if (effectiveAddDate && onQuickAddStop) {
                      await onQuickAddStop(effectiveAddDate, place.id);
                    }
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '5px 10px',
                    borderRadius: '8px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-glass)',
                    color: 'var(--text-primary)',
                    fontSize: '0.77rem',
                    fontWeight: 500,
                    cursor: 'pointer'
                  }}
                >
                  <Plus size={12} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                  <span>{place.name}</span>
                  {place.category && (
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>({place.category})</span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Unmapped AI Recommendations Callout */}
      {!readOnly && unmappedRecommendations.length > 0 && (
        <div
          className="no-print"
          style={{
            marginBottom: '16px',
            padding: '14px 16px',
            borderRadius: '12px',
            background: 'rgba(139, 92, 246, 0.08)',
            border: '1px solid rgba(139, 92, 246, 0.3)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', color: 'var(--accent-primary)', fontWeight: 700, fontSize: '0.86rem' }}>
            <AlertTriangle size={16} aria-hidden="true" />
            <span>Unmapped AI Recommendations ({unmappedRecommendations.length})</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {unmappedRecommendations.map((rec, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  background: 'var(--bg-surface)',
                  padding: '7px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-glass)'
                }}
              >
                <div style={{ fontSize: '0.8rem' }}>
                  <b>{rec.name}</b>
                  {rec.suggestedDay && (
                    <span style={{ color: 'var(--text-muted)', marginLeft: '8px', fontSize: '0.74rem' }}>
                      Suggested: {rec.suggestedDay}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onSaveRecommendation(rec)}
                  style={{ width: 'auto', padding: '4px 9px', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  <Plus size={12} /> Add Place
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Optimize Route Feedback + Undo Toast */}
      {optimizeUndoBanner && (
        <div className="tb-optimize-toast no-print" style={{ marginBottom: '12px' }}>
          <span>✨ {optimizeUndoBanner.message}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {optimizeUndoBanner.canUndo && onUndoOptimize && (
              <button type="button" className="tb-optimize-undo-btn" onClick={onUndoOptimize}>
                <Undo2 size={12} /> Undo
              </button>
            )}
            <button type="button" className="tb-icon-ghost-btn" onClick={onDismissOptimizeUndo} aria-label="Dismiss">
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* 60% / 40% Split-Screen Stage */}
      <div className="trip-itinerary-split" data-mobile-view={mobileView}>
        {/* Left Pane: Refined Concept 1 Hierarchical Day Outliner (non-selected days hidden on screen, revealed in @media print) */}
        <div className="trip-itinerary-list-pane">
          {itineraryDays.map((day, dIdx) => {
            const isHiddenOnScreen = !isAllDays && day.date !== selectedItineraryDay;
            const dayItems = (itineraries || [])
              .filter(i => activeTrip && String(i.trip_id) === String(activeTrip.id) && matchItineraryItemToDay(i, day))
              .sort((a, b) => (a.sequence_order || 0) - (b.sequence_order || 0));

            return (
              <div key={day.date} className={isHiddenOnScreen ? 'collapsed-on-screen' : ''}>
                <TripItineraryHierarchyView
                  dayId={`trip-day-${day.date}`}
                  dayIndex={dIdx}
                  isCollapsed={isAllDays ? Boolean(collapsedDays[day.date]) : false}
                  onToggleCollapse={isAllDays ? () => onToggleDayCollapse(day.date) : undefined}
                  date={day.date}
                  label={day.label}
                  items={dayItems}
                  places={combinedPlaces}
                  distances={distances}
                  reservations={reservations}
                  selectedTrip={activeTrip}
                  readOnly={readOnly}
                  handleViewAttachment={handleViewAttachment}
                  handleDeleteReservation={handleDeleteReservation}
                  handleDeleteItineraryItem={handleDeleteItineraryItem}
                  onMoveStop={onMoveStop}
                  onMoveStopToDay={onMoveStopToDay}
                  onUpdateStopNote={onUpdateStopNote}
                  onOptimizeDay={onOptimizeDay}
                  dayWeather={tripWeatherDays?.[day.date] || null}
                  weatherEnabled={weatherEnabled}
                  tempUnit={tempUnit}
                  getHaversine={getHaversine}
                  dayColor={getDayColor(dIdx)}
                  userAddresses={userAddresses}
                  locations={locations}
                  photos={photos}
                  itineraryDays={itineraryDays}
                  isFirstDay={dIdx === 0}
                  isLastDay={dIdx === itineraryDays.length - 1}
                  prevDay={dIdx > 0 ? itineraryDays[dIdx - 1] : null}
                  nextDay={dIdx < itineraryDays.length - 1 ? itineraryDays[dIdx + 1] : null}
                  pageBreakBefore={printOptPageBreakDays && dIdx > 0}
                  onUpdateTrip={onUpdateTrip}
                  highlightedPointId={highlightedPointId}
                  onSelectStopForMap={(ptId) => {
                    setHighlightedPointId(ptId);
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* Right Pane: Sticky Synchronized Co-Pilot Map */}
        <aside className="trip-copilot-map-pane no-print" aria-label="Synchronized day route map">
          <div className="trip-copilot-map-shell">
            <div className="trip-copilot-map-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.76rem' }}>
                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                  🚗 Planned: {scopedPlannedKm} km
                </span>
                {actualGpsKm > 0 && (
                  <span style={{ fontWeight: 700, color: '#06b6d4' }}>
                    · 📍 GPS: {actualGpsKm} km
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onToggleGpsTrail}
                  style={{
                    width: 'auto',
                    padding: '4px 9px',
                    fontSize: '0.73rem',
                    margin: 0,
                    background: showGpsTrail ? 'rgba(6, 182, 212, 0.18)' : undefined,
                    borderColor: showGpsTrail ? '#06b6d4' : undefined,
                    color: showGpsTrail ? '#06b6d4' : undefined,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                  title="Toggle OwnTracks GPS Trail"
                >
                  {loadingGpsTrail ? <RefreshCw size={12} className="sync-spinner" /> : <Navigation size={12} />}
                  <span>{showGpsTrail ? 'Hide GPS' : 'GPS Trail'}</span>
                </button>
                <button
                  type="button"
                  className="trip-header-icon-btn"
                  style={{ minInlineSize: '28px', minBlockSize: '28px', padding: 0 }}
                  onClick={onExpandFullMap}
                  title="Open Full Map & Telemetry Tab"
                  aria-label="Open full map tab"
                >
                  <Maximize2 size={13} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* GPS Feedback Banners inside Co-Pilot Map */}
            {showGpsTrail && gpsTrailNotice && (
              <div style={{
                padding: '7px 12px',
                background: 'rgba(6, 182, 212, 0.1)',
                borderBottom: '1px solid rgba(6, 182, 212, 0.25)',
                color: '#06b6d4',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '6px'
              }}>
                <span>ℹ️ {gpsTrailNotice}</span>
                <button
                  type="button"
                  onClick={onDismissGpsNotice}
                  style={{ background: 'none', border: 'none', color: '#06b6d4', cursor: 'pointer', padding: '2px 4px' }}
                  aria-label="Dismiss GPS notice"
                >
                  ✕
                </button>
              </div>
            )}

            {showGpsTrail && gpsOffRouteStatus?.isOffRoute && (
              <div style={{
                padding: '6px 12px',
                background: 'rgba(245, 158, 11, 0.12)',
                borderBottom: '1px solid rgba(245, 158, 11, 0.3)',
                color: '#f59e0b',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <AlertTriangle size={13} aria-hidden="true" />
                <span>GPS Trail Off-Route.</span>
              </div>
            )}

            <div className="trip-copilot-map-canvas">
              {shouldMountCopilotMap && (
                <MapView
                  points={mapPoints}
                  drawLine={true}
                  isVisible={isActiveTab}
                  gpsTrackPoints={showGpsTrail ? gpsTrackPoints : []}
                  cameraMode="auto"
                  highlightedPointId={highlightedPointId}
                  onMarkerClick={handleMarkerClickFromMap}
                  hidePinNumbers={true}
                />
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
