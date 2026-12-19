import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import { getDayColor } from '../../utils/dayColors.js';
import {
  formatDuration,
  getScalarDayLocationId,
  safeParseNotes
} from './tripViewUtils.js';
import {
  computeDayPace,
  formatHeroDayMeta,
  getTransportModeIcon
} from './itineraryVisualUtils.js';
import { formatTempRange } from '../../utils/weatherCache.js';

/**
 * Refined Concept 1B — Hierarchical Day Tree for 3-Column Planning Workspace (Column 2).
 *
 * Locked v8.0.0 Design Rules & 100% Feature Parity:
 * - Identical Two-Tier Hero Day Header ("DAY # · Stay Location" + prominent Date on Row 1;
 *   quiet Stay · Weather · Pace · km · ✨ Optimize · ⚙ Setup on Row 2).
 * - Preserves crisp 1, 2, 3 chronological pin numbers matching Map pins (fixing legacy alphabetical mismatch).
 * - Anchored "⚙ Setup" popover replaces the permanent 110px per-day dropdown block while preserving
 *   Location, Overnight Stay, Stay Behavior pills, and Drive/Transit-to-Stay-First toggle.
 * - Full drag-and-drop support onto BOTH expanded and collapsed day cards + inter-stop reordering.
 * - Preserves Flights & Transit strips, Reset + Undo Reset, Segment Transport Editor, and Map day focus.
 */
export default function WorkspaceItineraryColumn({
  selectedTrip,
  itineraryDays = [],
  itineraries = [],
  combinedPlaces = [],
  places = [],
  locations = [],
  distances = {},
  stopFilterLocationIds = [],
  selectedMapDay = null,
  setSelectedMapDay,
  resetBackupSnapshot = null,
  isResettingItinerary = false,
  onUndoReset,
  onOpenResetConfirm,
  onOpenTransitModal,
  onUpdateTripNotes,
  onSelectHotel,
  onMoveItineraryItem,
  onMoveItineraryItemToDate,
  onInsertPlaceToDay,
  onInsertFolderToDay,
  onDeleteItineraryItem,
  onOpenSegmentEditor,
  onOptimizeDay,
  optimizeUndoBanner = null,
  onUndoOptimize,
  onDismissOptimizeUndo,
  tripWeatherDays = {},
  weatherEnabled = true,
  tempUnit = 'C',
  findUserAddress,
  formatJourneyTagText,
  isStayPlace,
  getHaversine
}) {
  const [collapsedDays, setCollapsedDays] = useState({});
  const [openSetupDay, setOpenSetupDay] = useState(null);
  const [dragOverDay, setDragOverDay] = useState(null);
  const [dragOverTarget, setDragOverTarget] = useState(null);
  const setupPopoverRef = useRef(null);

  // Close anchored Setup popover on outside click or Escape
  useEffect(() => {
    if (!openSetupDay) return undefined;
    const onPointerDown = (e) => {
      if (
        setupPopoverRef.current &&
        !setupPopoverRef.current.contains(e.target) &&
        !e.target.closest?.(`[data-setup-trigger="${CSS.escape(openSetupDay)}"]`)
      ) {
        setOpenSetupDay(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenSetupDay(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openSetupDay]);

  const notesObj = safeParseNotes(selectedTrip?.notes);
  const tripItems = itineraries.filter((i) => i.trip_id === selectedTrip?.id);
  const hasAnyItineraryData =
    tripItems.length > 0 ||
    (notesObj.dayLocations && Object.keys(notesObj.dayLocations).length > 0) ||
    (notesObj.hotels && Object.keys(notesObj.hotels).length > 0) ||
    (notesObj.dayEndpoints && Object.keys(notesObj.dayEndpoints).length > 0) ||
    (notesObj.dayStayBehaviors && Object.keys(notesObj.dayStayBehaviors).length > 0) ||
    Boolean(selectedTrip?.start_address_id || selectedTrip?.stop_address_id);

  const allCollapsed = itineraryDays.length > 0 && itineraryDays.every((d) => collapsedDays[d.date]);

  const toggleAllDays = () => {
    const next = {};
    if (!allCollapsed) {
      itineraryDays.forEach((d) => {
        next[d.date] = true;
      });
    }
    setCollapsedDays(next);
  };

  return (
    <div className="tb-ws-col-inner">
      {/* Column 2 Header */}
      <div className="tb-ws-col-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <h3 style={{ margin: 0, fontSize: '0.98rem', color: 'var(--text-primary)' }}>Itinerary Days</h3>
          {itineraryDays.length > 1 && (
            <button
              type="button"
              className="tb-ws-quiet-btn"
              onClick={toggleAllDays}
              title={allCollapsed ? 'Expand all days' : 'Collapse all days'}
            >
              {allCollapsed ? 'Expand All' : 'Collapse All'}
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {resetBackupSnapshot && onUndoReset && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onUndoReset}
              disabled={isResettingItinerary}
              style={{
                width: 'auto',
                padding: '4px 10px',
                fontSize: '0.74rem',
                height: '28px',
                margin: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: 'rgba(59, 130, 246, 0.15)',
                color: '#60a5fa',
                border: '1px solid rgba(59, 130, 246, 0.3)'
              }}
              title="Undo the last reset and restore itinerary places, locations, and stays"
            >
              <span>↺ Undo Reset</span>
            </button>
          )}
          {hasAnyItineraryData && onOpenResetConfirm && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onOpenResetConfirm}
              disabled={isResettingItinerary}
              style={{
                width: 'auto',
                padding: '4px 10px',
                fontSize: '0.74rem',
                height: '28px',
                margin: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                color: 'var(--danger)',
                borderColor: 'rgba(239, 68, 68, 0.3)'
              }}
              title="Clear all scheduled places, day locations, stays, and home endpoints"
            >
              <Trash2 size={12} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Undo Optimize Toast */}
      {optimizeUndoBanner && (
        <div className="tb-optimize-toast">
          <span>
            ✨ {optimizeUndoBanner.message}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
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

      {/* Day Tree Scroll Container */}
      <div className="tb-ws-days-scroll">
        {itineraryDays.map((day, dIdx) => {
          const dayItems = itineraries
            .filter((i) => i.trip_id === selectedTrip.id && i.date === day.date)
            .sort((a, b) => a.sequence_order - b.sequence_order);
          const color = getDayColor(dIdx);

          const hotelsObj = notesObj.hotels || {};
          const dayEndpoints = notesObj.dayEndpoints || {};
          const dayStayBehaviors = notesObj.dayStayBehaviors || {};
          const segmentTransport = notesObj.segmentTransport || {};
          const outboundJourney = notesObj.outboundJourney || { mode: 'drive' };
          const returnJourney = notesObj.returnJourney || { mode: 'drive' };

          const isFirstDay = dIdx === 0;
          const isLastDay = dIdx === itineraryDays.length - 1;
          const startFromHome = dayEndpoints[day.date]?.startFromHome ?? (isFirstDay && Boolean(selectedTrip.start_address_id));
          const lastDayGoHome = dayEndpoints[day.date]?.lastDayGoHome ?? (isLastDay && Boolean(selectedTrip.stop_address_id));
          const driveToStayFirst = dayEndpoints[day.date]?.driveToStayFirst ?? false;
          const stayBehavior = dayStayBehaviors[day.date] || 'stay_night';
          const isMultiModalOutbound = isFirstDay && outboundJourney.mode && outboundJourney.mode !== 'drive';

          const hotelPlaceId = hotelsObj[day.date];
          const hotelPlace = hotelPlaceId ? combinedPlaces.find((p) => String(p.id) === String(hotelPlaceId)) : null;
          const startAddrObj = isFirstDay && selectedTrip.start_address_id && startFromHome ? findUserAddress(selectedTrip.start_address_id) : null;
          const stopAddrObj = isLastDay && selectedTrip.stop_address_id && lastDayGoHome ? findUserAddress(selectedTrip.stop_address_id) : null;

          const prevDay = dIdx > 0 ? itineraryDays[dIdx - 1] : null;
          const prevHotelId = prevDay ? hotelsObj[prevDay.date] || null : null;
          const prevHotelPlace = prevHotelId ? combinedPlaces.find((p) => String(p.id) === String(prevHotelId)) : null;
          const prevLocId = prevDay ? getScalarDayLocationId(notesObj.dayLocations, prevDay.date) || null : null;
          const curLocId = getScalarDayLocationId(notesObj.dayLocations, day.date) || null;
          const curLocObj = curLocId ? locations.find((l) => String(l.id) === String(curLocId)) : null;

          const isLocationOrStayChanged =
            dIdx > 0 &&
            ((curLocId && prevLocId && String(curLocId) !== String(prevLocId)) ||
              (hotelPlaceId && prevHotelId && String(hotelPlaceId) !== String(prevHotelId)) ||
              (!prevHotelId && Boolean(hotelPlaceId) && Boolean(prevLocId || curLocId)));

          // Build chronological dayElements (100% parity with existing TripPlanning logic)
          const dayElements = [];
          if (isFirstDay) {
            if (hotelPlace && Boolean(driveToStayFirst)) {
              dayElements.push({
                place: hotelPlace,
                isFixedEndpoint: true,
                endpointType: 'stay_origin',
                label: `Check-in / Bag Drop: ${hotelPlace.name}`
              });
            }
          } else if (isLocationOrStayChanged) {
            if (prevHotelPlace) {
              dayElements.push({
                place: prevHotelPlace,
                isFixedEndpoint: true,
                endpointType: 'stay_origin',
                label: `Depart: ${prevHotelPlace.name}`
              });
            }
            if (hotelPlace && Boolean(driveToStayFirst)) {
              dayElements.push({
                place: hotelPlace,
                isFixedEndpoint: true,
                endpointType: 'stay_checkin',
                label: `Check-in / Bag Drop: ${hotelPlace.name}`
              });
            }
          } else if (hotelPlace && (stayBehavior === 'stay_night' || stayBehavior === 'checkout')) {
            const firstItemIsHotel = dayItems.length > 0 && String(dayItems[0].place_id) === String(hotelPlace.id);
            if (!firstItemIsHotel) {
              dayElements.push({
                place: hotelPlace,
                isFixedEndpoint: true,
                endpointType: 'stay_origin',
                label: stayBehavior === 'checkout' ? `Checkout: ${hotelPlace.name}` : `Depart Stay: ${hotelPlace.name}`
              });
            }
          }

          let seqCounter = 1;
          dayItems.forEach((item) => {
            const stopPlace = combinedPlaces.find((p) => String(p.id) === String(item.place_id));
            if (stopPlace) {
              dayElements.push({
                place: stopPlace,
                itemObj: item,
                isHotel: false,
                chronologicalSeq: seqCounter++
              });
            }
          });

          if (!isLastDay && hotelPlace && (stayBehavior === 'stay_night' || stayBehavior === 'late_checkin')) {
            const lastItem = dayItems[dayItems.length - 1];
            const lastItemIsHotel = lastItem && String(lastItem.place_id) === String(hotelPlace.id);
            if (!lastItemIsHotel) {
              dayElements.push({
                place: hotelPlace,
                isFixedEndpoint: true,
                endpointType: 'stay_return',
                label: stayBehavior === 'late_checkin' ? `Late Check-in: ${hotelPlace.name}` : `Return to Stay: ${hotelPlace.name}`
              });
            }
          } else if (stayBehavior === 'checkout' && !isLastDay) {
            const nextDay = itineraryDays[dIdx + 1];
            if (nextDay) {
              const nextHotelId = hotelsObj[nextDay.date];
              const nextHotelPlace = nextHotelId ? combinedPlaces.find((p) => String(p.id) === String(nextHotelId)) : null;
              const nextLocId = getScalarDayLocationId(notesObj.dayLocations, nextDay.date) || null;
              const nextLocObj = nextLocId ? locations.find((l) => String(l.id) === String(nextLocId)) : null;
              if (nextHotelPlace) {
                dayElements.push({
                  place: nextHotelPlace,
                  isFixedEndpoint: true,
                  endpointType: 'next_stay',
                  label: `Next Stay: ${nextHotelPlace.name}`
                });
              } else if (nextLocObj) {
                dayElements.push({
                  place: {
                    ...nextLocObj,
                    id: `next_loc_${nextLocObj.id}`,
                    name: nextLocObj.name,
                    category: 'Location',
                    is_location: true
                  },
                  isFixedEndpoint: true,
                  endpointType: 'next_location',
                  label: `Next Location: ${nextLocObj.name}`
                });
              }
            }
          }

          // Compute segment distances & durations
          const dayDistancesList = [];
          let dayTotalDistance = 0;
          let dayTotalDuration = 0;
          for (let i = 1; i < dayElements.length; i++) {
            const p1 = dayElements[i - 1].place;
            const p2 = dayElements[i].place;
            if (p1 && p2) {
              const segKey = `${day.date}_${p1.id}_${p2.id}`;
              const segConfig = segmentTransport[segKey] || {};
              const mode = segConfig.mode || 'drive';
              if (p1.latitude === p2.latitude && p1.longitude === p2.longitude) {
                dayDistancesList.push({ distance: 0, duration: 0, mode });
                continue;
              }
              if (mode === 'flight' || mode === 'train' || mode === 'ferry') {
                const hav = Math.round(getHaversine(p1, p2) * 10) / 10;
                const defaultDur =
                  mode === 'flight'
                    ? Math.round((hav / 800) * 60) + 60
                    : Math.round((hav / (mode === 'train' ? 100 : 30)) * 60);
                const customDur = segConfig.durationMinutes ? parseInt(segConfig.durationMinutes, 10) : defaultDur;
                dayDistancesList.push({ distance: hav, duration: customDur, mode, notes: segConfig.notes });
                dayTotalDistance += hav;
                dayTotalDuration += customDur;
              } else {
                const key = `${p1.id}-${p2.id}`;
                let distObj = distances[key];
                if (distObj === undefined) {
                  const hav = getHaversine(p1, p2);
                  distObj = { distance: hav, duration: Math.round((hav / 40) * 60), mode };
                } else if (typeof distObj === 'object') {
                  distObj = { ...distObj, mode };
                } else {
                  distObj = { distance: distObj, duration: 0, mode };
                }
                if (segConfig.durationMinutes) {
                  distObj = { ...distObj, duration: parseInt(segConfig.durationMinutes, 10), notes: segConfig.notes };
                }
                dayDistancesList.push(distObj);
                dayTotalDistance += typeof distObj === 'object' ? distObj.distance : distObj;
                dayTotalDuration += typeof distObj === 'object' ? distObj.duration || 0 : 0;
              }
            } else {
              dayDistancesList.push({ distance: 0, duration: 0, mode: 'drive' });
            }
          }
          dayTotalDistance = Math.round(dayTotalDistance * 10) / 10;

          const { dayTitle, formattedDate } = formatHeroDayMeta(day.date, dIdx, day.label);
          const pace = computeDayPace(dayItems.length, dayTotalDuration);
          const dayWx = weatherEnabled ? tripWeatherDays?.[day.date] : null;
          const wxText = dayWx ? formatTempRange(dayWx, tempUnit) : '';
          const isCollapsed = Boolean(collapsedDays[day.date]);
          const isSelectedOnMap = selectedMapDay === day.date;
          const isSetupOpen = openSetupDay === day.date;
          const firstOrigin = dayElements[0]?.isFixedEndpoint ? dayElements[0].place : null;
          const lastEnd =
            dayElements.length > 0 && dayElements[dayElements.length - 1]?.isFixedEndpoint
              ? dayElements[dayElements.length - 1].place
              : null;

          return (
            <section
              key={day.date}
              className={`tb-ws-day-card ${isSelectedOnMap ? 'is-map-focused' : ''} ${dragOverDay === day.date ? 'is-drop-target' : ''}`}
              style={{ '--day-accent': color }}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverDay !== day.date) setDragOverDay(day.date);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setDragOverDay((prev) => (prev === day.date ? null : prev));
                }
              }}
              onDrop={async (e) => {
                e.preventDefault();
                setDragOverDay(null);
                setDragOverTarget(null);
                const rawData = e.dataTransfer.getData('text/plain');
                if (!rawData) return;
                try {
                  const data = JSON.parse(rawData);
                  if (data.type === 'place') {
                    if (data.itemId && data.sourceDay) {
                      await onMoveItineraryItemToDate(data.itemId, data.sourceDay, day.date, dayItems.length);
                    } else {
                      await onInsertPlaceToDay(day.date, data.id, dayItems.length, dayItems);
                    }
                  } else if (data.type === 'folder') {
                    await onInsertFolderToDay(day.date, data.id, dayItems.length);
                  }
                } catch (err) {
                  console.error('Drop error:', err);
                }
              }}
            >
              {/* TWO-TIER HERO DAY HEADER (Matches Specific Trip Plan!) */}
              <div className="tb-ws-day-header">
                <div className="tb-hier-day-row1">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
                    <button
                      type="button"
                      className="tb-ws-collapse-btn"
                      onClick={() => setCollapsedDays((prev) => ({ ...prev, [day.date]: !prev[day.date] }))}
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? `Expand ${dayTitle}` : `Collapse ${dayTitle}`}
                    >
                      {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    </button>

                    <button
                      type="button"
                      className="tb-ws-day-title-btn"
                      onClick={() => setSelectedMapDay((prev) => (prev === day.date ? null : day.date))}
                      title={isSelectedOnMap ? 'Click to show all days on map' : 'Click to focus this day on the map'}
                    >
                      <span className="tb-ws-day-dot" style={{ background: color }} />
                      <span className="tb-hier-day-title is-workspace">
                        <span className="tb-hier-day-num">{dayTitle}</span>
                        {curLocObj?.name && (
                          <>
                            <span className="tb-hier-day-sep">·</span>
                            <span className="tb-hier-day-loc">{curLocObj.name}</span>
                          </>
                        )}
                      </span>
                      {isSelectedOnMap && (
                        <span className="tb-ws-map-pill" style={{ background: color }}>
                          <Eye size={10} /> Map
                        </span>
                      )}
                    </button>
                  </div>

                  <span className="tb-hier-day-date is-workspace">{formattedDate}</span>
                </div>

                {/* Row 2: Quiet Whisper + Optimize + Anchored ⚙ Setup Trigger */}
                <div className="tb-hier-day-row2 is-workspace">
                  <div className="tb-hier-whisper-items">
                    {hotelPlace && (
                      <span className="tb-hier-whisper-seg" title={`Stay: ${hotelPlace.name}`}>
                        🏨 {hotelPlace.name}
                      </span>
                    )}
                    {wxText && (
                      <span
                        className="tb-hier-whisper-seg"
                        title={`${dayWx.label}${dayWx.kind === 'typical' ? ' (Typical)' : ''}${dayWx.precipProbPct != null ? ` · ${dayWx.precipProbPct}% rain` : ''}`}
                      >
                        {dayWx.icon} {wxText}
                      </span>
                    )}
                    <span className={`tb-pace-pill is-${pace.tone}`} title={pace.tooltip}>
                      {pace.label}
                    </span>
                    <span className="tb-hier-whisper-seg tb-hier-whisper-muted">
                      {dayItems.length} {dayItems.length === 1 ? 'stop' : 'stops'}
                      {dayTotalDistance > 0 ? ` · ${dayTotalDistance} km` : ''}
                    </span>
                  </div>

                  <div className="tb-ws-day-actions">
                    {dayItems.length >= 3 && onOptimizeDay && (
                      <button
                        type="button"
                        className="tb-ws-action-pill"
                        onClick={() => onOptimizeDay(day.date, dayItems, firstOrigin, lastEnd)}
                        title="Optimize stop order for shortest route"
                      >
                        <Sparkles size={11} /> Optimize
                      </button>
                    )}

                    <button
                      type="button"
                      data-setup-trigger={day.date}
                      className={`tb-ws-action-pill ${isSetupOpen ? 'is-active' : ''}`}
                      aria-expanded={isSetupOpen}
                      onClick={() => setOpenSetupDay((prev) => (prev === day.date ? null : day.date))}
                      title="Configure Day Location, Overnight Stay & Stay Behavior"
                    >
                      <Settings2 size={11} /> Setup
                    </button>
                  </div>
                </div>

                {/* Anchored In-Flow Day Setup Drawer (never clips inside narrow Column 2) */}
                {isSetupOpen && (
                  <div
                    ref={setupPopoverRef}
                    className="tb-ws-setup-popover"
                    role="region"
                    aria-label={`Day ${dIdx + 1} setup`}
                  >
                    <div className="tb-ws-setup-head">
                      <strong>{dayTitle} Setup</strong>
                      <button
                        type="button"
                        className="tb-icon-ghost-btn"
                        onClick={() => setOpenSetupDay(null)}
                        aria-label="Close day setup"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div className="tb-ws-setup-field">
                      <label>📍 Location</label>
                      <select
                        className="form-control"
                        value={curLocId || ''}
                        onChange={async (e) => {
                          const locVal = e.target.value;
                          const nextNotes = safeParseNotes(selectedTrip?.notes);
                          nextNotes.dayLocations = nextNotes.dayLocations || {};
                          if (locVal) nextNotes.dayLocations[day.date] = locVal;
                          else delete nextNotes.dayLocations[day.date];
                          await onUpdateTripNotes(nextNotes);
                        }}
                      >
                        <option value="">-- All / Any Location --</option>
                        {locations
                          .filter((l) => l.is_folder !== 1 && (stopFilterLocationIds.length === 0 || stopFilterLocationIds.includes(l.id)))
                          .map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              📁 {loc.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="tb-ws-setup-field">
                      <label>🏨 Overnight Stay</label>
                      <select
                        className="form-control"
                        value={(() => {
                          const rawHotelId = notesObj.hotels ? notesObj.hotels[day.date] : '';
                          const savedHotelId = Array.isArray(rawHotelId) ? rawHotelId[0] || '' : rawHotelId;
                          if (!savedHotelId) return '';
                          const matched = places.find((p) => String(p.id) === String(savedHotelId));
                          return String(matched ? matched.id : savedHotelId);
                        })()}
                        onChange={(e) => onSelectHotel(day.date, e.target.value)}
                      >
                        <option value="">-- Unassigned Stay --</option>
                        {(() => {
                          const targetLocIds = curLocId
                            ? [curLocId]
                            : stopFilterLocationIds.length > 0
                            ? stopFilterLocationIds
                            : [];
                          const rawHotelId = notesObj.hotels ? notesObj.hotels[day.date] : null;
                          const currentHotelId = Array.isArray(rawHotelId) ? rawHotelId[0] || null : rawHotelId;
                          return places
                            .filter((p) => {
                              if (!isStayPlace(p)) return false;
                              if (currentHotelId && String(p.id) === String(currentHotelId)) return true;
                              return targetLocIds.length === 0 || targetLocIds.includes(p.location_id);
                            })
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.category})
                              </option>
                            ));
                        })()}
                      </select>
                    </div>

                    {hotelPlace && (
                      <div className="tb-ws-setup-field">
                        <label>Stay Behavior</label>
                        <div className="tb-ws-stay-pills">
                          {[
                            { id: 'stay_night', label: '🔄 Stay night' },
                            { id: 'checkout', label: '➡️ Checkout' },
                            { id: 'late_checkin', label: '🏁 Late check-in' }
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              className={stayBehavior === opt.id ? 'is-active' : ''}
                              onClick={async () => {
                                const nextNotes = safeParseNotes(selectedTrip?.notes);
                                nextNotes.dayStayBehaviors = nextNotes.dayStayBehaviors || {};
                                nextNotes.dayStayBehaviors[day.date] = opt.id;
                                await onUpdateTripNotes(nextNotes);
                              }}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {(isFirstDay || isLocationOrStayChanged) && Boolean(hotelPlace) && (
                      <label className="tb-ws-setup-check">
                        <input
                          type="checkbox"
                          checked={Boolean(driveToStayFirst)}
                          onChange={async (e) => {
                            const nextNotes = safeParseNotes(selectedTrip?.notes);
                            nextNotes.dayEndpoints = nextNotes.dayEndpoints || {};
                            nextNotes.dayEndpoints[day.date] = {
                              ...(nextNotes.dayEndpoints[day.date] || {}),
                              driveToStayFirst: e.target.checked
                            };
                            await onUpdateTripNotes(nextNotes);
                          }}
                        />
                        <span>
                          {isFirstDay && isMultiModalOutbound ? '🏨 Transit to stay first' : '🏨 Drive to stay first'}
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* COLLAPSIBLE DAY TREE BODY */}
              {!isCollapsed && (
                <div className="tb-ws-day-body">
                  {/* Day 1 Outbound 1-Line Transit Strip */}
                  {isFirstDay && (
                    <div className="tb-ws-transit-strip is-outbound">
                      <span>
                        {outboundJourney.mode === 'flight'
                          ? '🛫'
                          : outboundJourney.mode === 'train'
                          ? '🚆'
                          : outboundJourney.mode === 'bus'
                          ? '🚌'
                          : '🚗'}{' '}
                        {formatJourneyTagText(outboundJourney, true, startAddrObj, null)}
                      </span>
                      <button type="button" onClick={() => onOpenTransitModal('outbound')}>
                        ✏️ Edit
                      </button>
                    </div>
                  )}

                  {/* Hairline Tree of Stops (Chronological 1, 2, 3 Pin Numbers Preserved!) */}
                  <div className="tb-ws-tree">
                    {dayElements.map((el, idx) => {
                      const place = el.place;
                      return (
                        <React.Fragment key={`${place.id}-${idx}`}>
                          {el.isFixedEndpoint ? (
                            <div className="tb-ws-endpoint-row">
                              <span>🏨 {el.label || place.name}</span>
                            </div>
                          ) : (
                            <div
                              className={`tb-ws-stop-row ${
                                dragOverTarget?.id === el.itemObj.id
                                  ? dragOverTarget.pos === 'before'
                                    ? 'is-drag-before'
                                    : 'is-drag-after'
                                  : ''
                              }`}
                              draggable={true}
                              onDragStart={(e) => {
                                e.dataTransfer.setData(
                                  'text/plain',
                                  JSON.stringify({
                                    type: 'place',
                                    id: el.itemObj.place_id,
                                    itemId: el.itemObj.id,
                                    sourceDay: day.date
                                  })
                                );
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                const isTop = e.clientY - rect.top < rect.height / 2;
                                setDragOverTarget({ id: el.itemObj.id, pos: isTop ? 'before' : 'after' });
                              }}
                              onDragLeave={() => {
                                setDragOverTarget((prev) => (prev && prev.id === el.itemObj.id ? null : prev));
                              }}
                              onDrop={async (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDragOverDay(null);
                                setDragOverTarget(null);
                                const rawData = e.dataTransfer.getData('text/plain');
                                if (!rawData) return;
                                try {
                                  const data = JSON.parse(rawData);
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const isTop = e.clientY - rect.top < rect.height / 2;
                                  const currentItemIdx = dayItems.findIndex((i) => i.id === el.itemObj.id);
                                  const targetIdx = isTop ? Math.max(0, currentItemIdx) : currentItemIdx + 1;
                                  if (data.type === 'place') {
                                    if (data.itemId && data.sourceDay) {
                                      await onMoveItineraryItemToDate(data.itemId, data.sourceDay, day.date, targetIdx);
                                    } else {
                                      await onInsertPlaceToDay(day.date, data.id, targetIdx, dayItems);
                                    }
                                  } else if (data.type === 'folder') {
                                    await onInsertFolderToDay(day.date, data.id, targetIdx);
                                  }
                                } catch (err) {
                                  console.error('Stop drop error:', err);
                                }
                              }}
                            >
                              <div className="tb-ws-stop-left">
                                <span
                                  className="tb-ws-pin-num"
                                  style={{
                                    background: place.is_home ? '#4ade80' : color,
                                    color: place.is_home ? '#000' : '#fff'
                                  }}
                                  title={`Map Pin #${el.chronologicalSeq}`}
                                >
                                  {place.is_home ? '🏠' : el.chronologicalSeq}
                                </span>
                                <span className="tb-ws-stop-name">{place.name}</span>
                                {place.category && (
                                  <span className="tb-ws-stop-cat">{place.category}</span>
                                )}
                              </div>

                              <div className="tb-ws-stop-controls">
                                <button
                                  type="button"
                                  disabled={dayItems.indexOf(el.itemObj) === 0}
                                  onClick={() => {
                                    const sIdx = dayItems.indexOf(el.itemObj);
                                    onMoveItineraryItem(day.date, sIdx, sIdx - 1);
                                  }}
                                  title="Move stop up"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  disabled={dayItems.indexOf(el.itemObj) === dayItems.length - 1}
                                  onClick={() => {
                                    const sIdx = dayItems.indexOf(el.itemObj);
                                    onMoveItineraryItem(day.date, sIdx, sIdx + 1);
                                  }}
                                  title="Move stop down"
                                >
                                  ▼
                                </button>
                                <button
                                  type="button"
                                  className="is-danger"
                                  onClick={() => onDeleteItineraryItem(el.itemObj.id)}
                                  title="Remove stop"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Inter-Stop Segment Transport Whisper + Editor Button */}
                          {idx < dayElements.length - 1 && (() => {
                            const p1 = dayElements[idx].place;
                            const p2 = dayElements[idx + 1].place;
                            const segKey = `${day.date}_${p1.id}_${p2.id}`;
                            const segConfig = segmentTransport[segKey] || {};
                            const currentMode = segConfig.mode || 'drive';
                            const distInfo = dayDistancesList[idx] || { distance: 0, duration: 0 };
                            const distKm = typeof distInfo === 'object' ? distInfo.distance : distInfo;
                            const durMins = typeof distInfo === 'object' ? distInfo.duration : 0;

                            return (
                              <div className="tb-ws-segment-row">
                                <span className="tb-ws-segment-dist">
                                  {distKm} km {durMins > 0 ? `· ${formatDuration(durMins)}` : ''}
                                  {segConfig.notes && <em> · {segConfig.notes}</em>}
                                </span>
                                <button
                                  type="button"
                                  className="tb-ws-segment-btn"
                                  onClick={() =>
                                    onOpenSegmentEditor({
                                      dayDate: day.date,
                                      fromName: p1.name,
                                      toName: p2.name,
                                      segKey,
                                      mode: currentMode,
                                      durationMinutes: segConfig.durationMinutes || (durMins > 0 ? durMins : ''),
                                      notes: segConfig.notes || ''
                                    })
                                  }
                                  title="Change travel mode or custom duration"
                                >
                                  <span>{getTransportModeIcon(currentMode)}</span>
                                  <span>{currentMode}</span>
                                </button>
                              </div>
                            );
                          })()}
                        </React.Fragment>
                      );
                    })}

                    {dayItems.length === 0 && (
                      <div className="tb-ws-drop-hint">Drag places or folders here to build {dayTitle}</div>
                    )}
                  </div>

                  {/* Last Day Return 1-Line Transit Strip */}
                  {isLastDay && (
                    <div className="tb-ws-transit-strip is-return">
                      <span>
                        {returnJourney.mode === 'flight'
                          ? '🛬'
                          : returnJourney.mode === 'train'
                          ? '🚆'
                          : returnJourney.mode === 'bus'
                          ? '🚌'
                          : '🚗'}{' '}
                        {formatJourneyTagText(returnJourney, false, null, stopAddrObj)}
                      </span>
                      <button type="button" onClick={() => onOpenTransitModal('return')}>
                        ✏️ Edit
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
