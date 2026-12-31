import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Edit,
  FileText,
  MapPin,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import JourneyTransitBanner from '../JourneyTransitBanner.jsx';
import { getFeaturedPhotoUrl } from '../../utils/photoResolver.js';
import {
  buildDayElements,
  computeDayRouteStats,
  formatDuration,
  getReservationTypeMeta,
  getScalarDayLocationId,
  safeParseDetails,
  safeParseNotes
} from './tripViewUtils.js';
import {
  computeDayPace,
  formatHeroDayMeta,
  getCategoryIcon,
  getTransportModeIcon
} from './itineraryVisualUtils.js';
import { formatTempRange } from '../../utils/weatherCache.js';

/**
 * Refined Concept 1A — Collapsible Hierarchical Day Outliner for Specific Trip Plan.
 *
 * Locked v8.0.0 Design Rules:
 * - Two-Tier Hero Day Header: Row 1 shows "DAY # · Stay Location" in identical bold hero display font
 *   + prominent right-aligned Date; Row 2 shows a single quiet whisper line (Stay · Weather · Day Pace · stops · km).
 * - ZERO stop numbers on Specific Trip Plan (clean category icons along a hairline vertical tree).
 * - Smooth in-place stop expansion synced with Co-Pilot Map focus.
 * - Free 1-click "✨ Optimize Order" action (when >= 3 stops).
 * - @media print automatically reveals all days cleanly.
 */
export default function TripItineraryHierarchyView({
  dayId,
  dayIndex = 0,
  isCollapsed = false,
  onToggleCollapse,
  date,
  label,
  items = [],
  places = [],
  distances = {},
  reservations = [],
  selectedTrip,
  readOnly = false,
  handleViewAttachment,
  handleDeleteReservation,
  handleDeleteItineraryItem,
  onMoveStop,
  onMoveStopToDay,
  onUpdateStopNote,
  onOptimizeDay,
  dayWeather = null,
  weatherEnabled = true,
  tempUnit = 'C',
  getHaversine,
  dayColor,
  userAddresses = [],
  locations = [],
  photos = [],
  itineraryDays = [],
  isFirstDay = false,
  isLastDay = false,
  prevDay = null,
  nextDay = null,
  pageBreakBefore = false,
  onUpdateTrip,
  highlightedPointId = null,
  onSelectStopForMap
}) {
  const [expandedStopId, setExpandedStopId] = useState(null);
  const [editingNoteItemId, setEditingNoteItemId] = useState(null);
  const [draftStopNote, setDraftStopNote] = useState('');
  const [movingItemId, setMovingItemId] = useState(null);
  const [weatherDetailsOpen, setWeatherDetailsOpen] = useState(false);
  const [outboundExpanded, setOutboundExpanded] = useState(false);
  const [returnExpanded, setReturnExpanded] = useState(false);

  const combinedPlaces = useMemo(() => {
    const homePlaces = (userAddresses || []).map((addr) => ({
      id: `home_${addr.id}`,
      address_id: addr.id,
      is_home: true,
      name: `🏠 ${addr.label}`,
      category: 'Home Address',
      latitude:
        addr.latitude !== null && addr.latitude !== undefined && addr.latitude !== '' && !Number.isNaN(Number(addr.latitude))
          ? parseFloat(addr.latitude)
          : null,
      longitude:
        addr.longitude !== null && addr.longitude !== undefined && addr.longitude !== '' && !Number.isNaN(Number(addr.longitude))
          ? parseFloat(addr.longitude)
          : null,
      address: addr.address || ''
    }));
    return [...places, ...homePlaces];
  }, [places, userAddresses]);

  const notesObj = useMemo(() => safeParseNotes(selectedTrip?.notes), [selectedTrip?.notes]);
  const hotelsObj = notesObj.hotels || {};
  const segmentTransport = notesObj.segmentTransport || {};

  const assignedLocId = getScalarDayLocationId(notesObj.dayLocations, date);
  const assignedLocObj = useMemo(
    () => (assignedLocId ? (locations || []).find((l) => String(l.id) === String(assignedLocId)) : null),
    [assignedLocId, locations]
  );

  const hotelPlaceId = hotelsObj[date];
  const hotelPlace = hotelPlaceId ? combinedPlaces.find((p) => String(p.id) === String(hotelPlaceId)) : null;

  const dayElements = useMemo(
    () =>
      buildDayElements({
        date,
        items,
        combinedPlaces,
        selectedTrip,
        locations,
        isFirstDay,
        isLastDay,
        prevDay,
        nextDay
      }),
    [date, items, combinedPlaces, selectedTrip, locations, isFirstDay, isLastDay, prevDay, nextDay]
  );

  const { dayDistancesList, dayTotalDistance, dayTotalDuration } = useMemo(
    () =>
      computeDayRouteStats({
        dayElements,
        date,
        distances,
        segmentTransport,
        getHaversine
      }),
    [dayElements, date, distances, segmentTransport, getHaversine]
  );

  const dayReservations = useMemo(() => {
    return (reservations || []).filter((r) => {
      if (String(r.trip_id) !== String(selectedTrip?.id)) return false;
      const details = safeParseDetails(r.details);
      return details && details.date === date;
    });
  }, [reservations, selectedTrip?.id, date]);

  const sightseeingStops = useMemo(() => dayElements.filter((el) => !el.isFixedEndpoint), [dayElements]);
  const firstFixedOrigin = dayElements[0]?.isFixedEndpoint ? dayElements[0].place : null;
  const lastFixedEnd =
    dayElements.length > 0 && dayElements[dayElements.length - 1]?.isFixedEndpoint
      ? dayElements[dayElements.length - 1].place
      : null;

  const { dayTitle, formattedDate } = useMemo(() => formatHeroDayMeta(date, dayIndex, label), [date, dayIndex, label]);
  const pace = useMemo(
    () => computeDayPace(sightseeingStops.length, dayTotalDuration),
    [sightseeingStops.length, dayTotalDuration]
  );

  // Derive location headline: assigned day location -> parent location of first stop -> hotel location
  const heroLocationName = useMemo(() => {
    if (assignedLocObj?.name) return assignedLocObj.name;
    const firstStopLocId = sightseeingStops[0]?.place?.location_id;
    if (firstStopLocId) {
      const found = (locations || []).find((l) => String(l.id) === String(firstStopLocId));
      if (found?.name) return found.name;
    }
    return '';
  }, [assignedLocObj, sightseeingStops, locations]);

  const weatherRangeText = weatherEnabled && dayWeather ? formatTempRange(dayWeather, tempUnit) : '';

  const startEditingNote = (itemObj) => {
    setEditingNoteItemId(itemObj.id);
    setDraftStopNote(itemObj.notes || '');
  };

  const saveStopNote = async (itemObj) => {
    if (onUpdateStopNote) {
      await onUpdateStopNote(itemObj, draftStopNote);
    }
    setEditingNoteItemId(null);
  };

  return (
    <section
      id={dayId}
      className={`tb-hier-day ${isCollapsed ? 'is-collapsed' : ''}`}
      style={{
        '--day-accent': dayColor || 'var(--accent-primary)',
        pageBreakBefore: pageBreakBefore ? 'always' : undefined
      }}
      aria-label={`${dayTitle}${heroLocationName ? ` ${heroLocationName}` : ''}`}
    >
      {/* TWO-TIER HERO DAY HEADER */}
      <div className="tb-hier-day-header">
        {/* Row 1: Bold Hero Display "DAY # · Stay Location" + Prominent Date */}
        <div className="tb-hier-day-row1">
          <button
            type="button"
            className="tb-hier-day-toggle"
            onClick={() => onToggleCollapse && onToggleCollapse()}
            aria-expanded={!isCollapsed}
            disabled={!onToggleCollapse}
          >
            <span className="tb-hier-chevron" aria-hidden="true">
              {isCollapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
            </span>
            <span className="tb-hier-day-title">
              <span className="tb-hier-day-num">{dayTitle}</span>
              {heroLocationName && (
                <>
                  <span className="tb-hier-day-sep" aria-hidden="true">·</span>
                  <span className="tb-hier-day-loc">{heroLocationName}</span>
                </>
              )}
            </span>
          </button>

          <span className="tb-hier-day-date">{formattedDate}</span>
        </div>

        {/* Row 2: Single Quiet Metadata Whisper */}
        <div className="tb-hier-day-row2">
          <div className="tb-hier-whisper-items">
            {hotelPlace && (
              <span className="tb-hier-whisper-seg" title={`Overnight Stay: ${hotelPlace.name}`}>
                🏨 {hotelPlace.name}
              </span>
            )}

            {weatherEnabled && dayWeather && weatherRangeText && (
              <span className="tb-hier-weather-wrap">
                <button
                  type="button"
                  className="tb-hier-weather-trigger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setWeatherDetailsOpen((prev) => !prev);
                  }}
                  title={`${dayWeather.label}${dayWeather.kind === 'typical' ? ' (5-year seasonal average)' : ''}`}
                >
                  <span>{dayWeather.icon}</span>
                  <span>{weatherRangeText}</span>
                  {dayWeather.precipProbPct != null && dayWeather.precipProbPct >= 20 && (
                    <span className="tb-hier-rain">💧{dayWeather.precipProbPct}%</span>
                  )}
                  {dayWeather.kind === 'typical' && <small className="tb-hier-typical">Typical</small>}
                </button>
                {weatherDetailsOpen && (
                  <div className="tb-hier-weather-popover" role="region" aria-label="Weather details">
                    <div className="tb-wx-pop-head">
                      <strong>
                        {dayWeather.icon} {dayWeather.label}
                      </strong>
                      <button
                        type="button"
                        className="tb-icon-ghost-btn"
                        onClick={() => setWeatherDetailsOpen(false)}
                        aria-label="Close weather details"
                      >
                        <X size={13} />
                      </button>
                    </div>
                    <div className="tb-wx-pop-grid">
                      <span>Temp: <b>{weatherRangeText}</b></span>
                      {dayWeather.precipProbPct != null && <span>Rain chance: <b>{dayWeather.precipProbPct}%</b></span>}
                      {dayWeather.windKmh != null && <span>Wind: <b>{dayWeather.windKmh} km/h</b></span>}
                      {dayWeather.uvIndex != null && <span>UV Index: <b>{dayWeather.uvIndex}</b></span>}
                      {dayWeather.sunrise && <span>Sunrise: <b>{dayWeather.sunrise}</b></span>}
                      {dayWeather.sunset && <span>Sunset: <b>{dayWeather.sunset}</b></span>}
                    </div>
                    <small className="tb-wx-pop-source">
                      {dayWeather.kind === 'typical'
                        ? '5-year historical seasonal average · Open-Meteo'
                        : dayWeather.kind === 'historical'
                        ? 'Recorded weather · Open-Meteo'
                        : 'Live forecast · Open-Meteo'}
                    </small>
                  </div>
                )}
              </span>
            )}

            <span className={`tb-pace-pill is-${pace.tone}`} title={pace.tooltip}>
              {pace.label}
            </span>

            <span className="tb-hier-whisper-seg tb-hier-whisper-muted">
              {sightseeingStops.length} {sightseeingStops.length === 1 ? 'stop' : 'stops'}
              {dayTotalDistance > 0 ? ` · ${dayTotalDistance} km` : ''}
              {dayTotalDuration > 0 ? ` (${formatDuration(dayTotalDuration)})` : ''}
            </span>
          </div>

          {!readOnly && !isCollapsed && sightseeingStops.length >= 3 && onOptimizeDay && (
            <button
              type="button"
              className="tb-hier-optimize-btn no-print"
              onClick={() => onOptimizeDay(date, items, firstFixedOrigin, lastFixedEnd)}
              title="Reorder today's stops to minimize travel distance (keeps stays anchored)"
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>Optimize Order</span>
            </button>
          )}
        </div>
      </div>

      {/* COLLAPSIBLE TREE BODY (always visible in @media print) */}
      <div className={`tb-hier-day-body ${isCollapsed ? 'is-collapsed-body' : ''}`}>
        {/* Day 1 Outbound Transit Strip */}
        {isFirstDay && selectedTrip && (
          <div className="tb-hier-transit-slot">
            {!outboundExpanded ? (
              <button
                type="button"
                className="tb-hier-transit-pill no-print"
                onClick={() => setOutboundExpanded(true)}
              >
                <span>🛫 Outbound Journey &amp; Arrival Logistics</span>
                <span className="tb-hier-link-hint">Expand</span>
              </button>
            ) : (
              <div className="tb-hier-transit-expanded">
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '4px' }}>
                  <button type="button" className="tb-hier-link-hint no-print" onClick={() => setOutboundExpanded(false)}>
                    Hide Outbound
                  </button>
                </div>
                <JourneyTransitBanner
                  trip={selectedTrip}
                  type="outbound"
                  title="Day 1 Outbound Journey"
                  userAddresses={userAddresses}
                  firstDayDate={date}
                  firstDayStayName={hotelPlace ? hotelPlace.name : 'Destination Stay'}
                  readOnly={readOnly}
                  onUpdateTrip={onUpdateTrip}
                />
              </div>
            )}
          </div>
        )}

        {/* Day Reservations (Flights / Trains / Tickets) */}
        {dayReservations.length > 0 && (
          <div className="tb-hier-bookings">
            {dayReservations.map((res) => {
              const details = safeParseDetails(res.details);
              const meta = getReservationTypeMeta(res.type);
              return (
                <div key={res.id} className="tb-hier-booking-strip">
                  <div className="tb-hier-booking-main">
                    <span className="tb-hier-booking-badge">{meta.icon} {meta.label}</span>
                    <strong>{res.title}</strong>
                    {details.confirmation && (
                      <span className="tb-hier-booking-conf">Ref #{details.confirmation}</span>
                    )}
                    {details.time && <span className="tb-hier-booking-time">{details.time}</span>}
                  </div>
                  <div className="tb-hier-booking-actions no-print">
                    {res.file_path && handleViewAttachment && (
                      <button
                        type="button"
                        className="tb-hier-text-action"
                        onClick={() => handleViewAttachment(res.file_path)}
                      >
                        <FileText size={12} /> Ticket
                      </button>
                    )}
                    {!readOnly && handleDeleteReservation && (
                      <button
                        type="button"
                        className="tb-hier-text-action is-danger"
                        onClick={() => handleDeleteReservation(res.id)}
                        aria-label={`Delete reservation ${res.title}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Hairline Vertical Tree of Stops (NO Stop Numbers!) */}
        {dayElements.length === 0 ? (
          <div className="tb-hier-empty-day">
            <span>Open day — no stops scheduled yet.</span>
          </div>
        ) : (
          <ol className="tb-hier-tree">
            {dayElements.map((el, idx) => {
              const place = el.place;
              const transitFromPrev = idx > 0 ? dayDistancesList[idx - 1] : null;
              const distVal = typeof transitFromPrev === 'object' ? transitFromPrev?.distance : transitFromPrev;
              const durVal = typeof transitFromPrev === 'object' ? transitFromPrev?.duration : 0;
              const mode = typeof transitFromPrev === 'object' ? (transitFromPrev?.mode || 'drive') : 'drive';
              const transitNotes = typeof transitFromPrev === 'object' ? transitFromPrev?.notes : '';

              const isExpanded = !el.isFixedEndpoint && expandedStopId === el.itemObj?.id;
              const isHighlighted = Boolean(highlightedPointId && el.mapPointId === highlightedPointId);
              const stopPhoto =
                !el.isFixedEndpoint && place?.id ? getFeaturedPhotoUrl(place.id, photos, locations, places) : null;

              return (
                <li
                  key={`${el.mapPointId || place?.id || idx}-${idx}`}
                  data-map-point-id={el.mapPointId || undefined}
                  className={`tb-hier-node ${el.isFixedEndpoint ? 'is-endpoint' : 'is-stop'} ${isHighlighted ? 'is-highlighted' : ''}`}
                >
                  {/* Whisper-quiet inline transit connector above stop */}
                  {idx > 0 && (distVal > 0 || durVal > 0 || transitNotes) && (
                    <div className="tb-hier-transit-whisper">
                      <span>{getTransportModeIcon(mode)}</span>
                      <span>
                        {durVal > 0 ? `${formatDuration(durVal)} ${mode}` : mode}
                        {distVal > 0 ? ` · ${distVal} km` : ''}
                      </span>
                      {transitNotes && <span className="tb-hier-transit-note">· {transitNotes}</span>}
                    </div>
                  )}

                  {el.isFixedEndpoint ? (
                    <div
                      className="tb-hier-endpoint-row"
                      onClick={() => onSelectStopForMap && el.mapPointId && onSelectStopForMap(el.mapPointId)}
                    >
                      <span className="tb-hier-endpoint-icon" aria-hidden="true">🏨</span>
                      <span className="tb-hier-endpoint-label">{el.label}</span>
                    </div>
                  ) : (
                    <div className={`tb-hier-stop-card ${isExpanded ? 'is-expanded' : ''}`}>
                      <button
                        type="button"
                        className="tb-hier-stop-summary"
                        aria-expanded={isExpanded}
                        onClick={() => {
                          setExpandedStopId((prev) => (prev === el.itemObj.id ? null : el.itemObj.id));
                          if (onSelectStopForMap && el.mapPointId) {
                            onSelectStopForMap(el.mapPointId);
                          }
                        }}
                      >
                        <span className="tb-hier-stop-icon" aria-hidden="true">
                          {getCategoryIcon(place?.category)}
                        </span>
                        <span className="tb-hier-stop-main">
                          <span className="tb-hier-stop-name">{place?.name || 'Unnamed Stop'}</span>
                          <span className="tb-hier-stop-sub">
                            {place?.category && <span>{place.category}</span>}
                            {el.itemObj?.notes && (
                              <span className="tb-hier-stop-note-preview">· {el.itemObj.notes}</span>
                            )}
                          </span>
                        </span>
                        <span className="tb-hier-stop-caret no-print" aria-hidden="true">
                          {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </span>
                      </button>

                      {/* Smooth In-Place Expanded Detail Panel (auto-revealed in @media print) */}
                      {isExpanded ? (
                        <div className="tb-hier-stop-detail">
                          <div className="tb-hier-stop-detail-top">
                            {stopPhoto && (
                              <img
                                src={stopPhoto}
                                alt={place?.name || ''}
                                className="tb-hier-stop-thumb"
                                loading="lazy"
                              />
                            )}
                            <div className="tb-hier-stop-detail-copy">
                              {place?.address && (
                                <p className="tb-hier-stop-address">
                                  <MapPin size={12} aria-hidden="true" /> {place.address}
                                </p>
                              )}
                              {place?.notes && <p className="tb-hier-stop-lib-desc">{place.notes}</p>}

                              {/* Trip-specific Stop Note Editor */}
                              {editingNoteItemId === el.itemObj.id ? (
                                <div className="tb-hier-note-editor no-print">
                                  <textarea
                                    className="form-control"
                                    rows={2}
                                    value={draftStopNote}
                                    onChange={(e) => setDraftStopNote(e.target.value)}
                                    placeholder="Add timing, ticket tip, or reservation note for this stop..."
                                    autoFocus
                                  />
                                  <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                                    <button
                                      type="button"
                                      className="btn btn-primary"
                                      style={{ width: 'auto', padding: '4px 10px', fontSize: '0.75rem' }}
                                      onClick={() => saveStopNote(el.itemObj)}
                                    >
                                      <Check size={12} /> Save Note
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      style={{ width: 'auto', padding: '4px 10px', fontSize: '0.75rem' }}
                                      onClick={() => setEditingNoteItemId(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : el.itemObj?.notes ? (
                                <p className="tb-hier-stop-trip-note">📝 {el.itemObj.notes}</p>
                              ) : null}
                            </div>
                          </div>

                          {/* Quiet Text Actions */}
                          <div className="tb-hier-stop-actions no-print">
                            {onSelectStopForMap && el.mapPointId && (
                              <button
                                type="button"
                                className="tb-hier-text-action"
                                onClick={() => onSelectStopForMap(el.mapPointId)}
                              >
                                <MapPin size={12} /> Show on Map
                              </button>
                            )}
                            {!readOnly && (
                              <>
                                <button
                                  type="button"
                                  className="tb-hier-text-action"
                                  onClick={() => startEditingNote(el.itemObj)}
                                >
                                  <Edit size={12} /> {el.itemObj?.notes ? 'Edit Note' : 'Add Note'}
                                </button>
                                {onMoveStop && (
                                  <>
                                    <button
                                      type="button"
                                      className="tb-hier-text-action"
                                      disabled={el.rawItemIndex === 0}
                                      onClick={() => onMoveStop(date, el.rawItemIndex, el.rawItemIndex - 1)}
                                      title="Move earlier"
                                    >
                                      <ArrowUp size={12} /> Up
                                    </button>
                                    <button
                                      type="button"
                                      className="tb-hier-text-action"
                                      disabled={el.rawItemIndex === items.length - 1}
                                      onClick={() => onMoveStop(date, el.rawItemIndex, el.rawItemIndex + 1)}
                                      title="Move later"
                                    >
                                      <ArrowDown size={12} /> Down
                                    </button>
                                  </>
                                )}
                                {onMoveStopToDay && itineraryDays.length > 1 && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    {movingItemId === el.itemObj.id ? (
                                      <select
                                        className="form-control"
                                        style={{ height: '24px', fontSize: '0.73rem', padding: '0 6px', width: 'auto' }}
                                        defaultValue=""
                                        onChange={async (e) => {
                                          const targetDate = e.target.value;
                                          if (targetDate && targetDate !== date) {
                                            await onMoveStopToDay(el.itemObj.id, date, targetDate);
                                          }
                                          setMovingItemId(null);
                                        }}
                                        onBlur={() => setMovingItemId(null)}
                                        autoFocus
                                      >
                                        <option value="" disabled>Move to day...</option>
                                        {itineraryDays
                                          .filter((d) => d.date !== date)
                                          .map((d, di) => (
                                            <option key={d.date} value={d.date}>
                                              {d.label || `Day ${di + 1}`}
                                            </option>
                                          ))}
                                      </select>
                                    ) : (
                                      <button
                                        type="button"
                                        className="tb-hier-text-action"
                                        onClick={() => setMovingItemId(el.itemObj.id)}
                                      >
                                        Move Day
                                      </button>
                                    )}
                                  </span>
                                )}
                                {handleDeleteItineraryItem && (
                                  <button
                                    type="button"
                                    className="tb-hier-text-action is-danger"
                                    onClick={() => handleDeleteItineraryItem(el.itemObj.id)}
                                  >
                                    <Trash2 size={12} /> Remove
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      ) : (place?.address || place?.notes || el.itemObj?.notes) ? (
                        <div className="tb-hier-stop-detail tb-print-reveal-detail">
                          <div className="tb-hier-stop-detail-copy">
                            {place?.address && (
                              <p className="tb-hier-stop-address">{place.address}</p>
                            )}
                            {place?.notes && <p className="tb-hier-stop-lib-desc">{place.notes}</p>}
                            {el.itemObj?.notes && (
                              <p className="tb-hier-stop-trip-note">Note: {el.itemObj.notes}</p>
                            )}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {/* Last Day Return Transit Strip */}
        {isLastDay && selectedTrip && (
          <div className="tb-hier-transit-slot" style={{ marginTop: '10px' }}>
            {!returnExpanded ? (
              <button
                type="button"
                className="tb-hier-transit-pill no-print"
                onClick={() => setReturnExpanded(true)}
              >
                <span>🛬 Return Journey &amp; Departure Logistics</span>
                <span className="tb-hier-link-hint">Expand</span>
              </button>
            ) : (
              <div className="tb-hier-transit-expanded">
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '4px' }}>
                  <button type="button" className="tb-hier-link-hint no-print" onClick={() => setReturnExpanded(false)}>
                    Hide Return
                  </button>
                </div>
                <JourneyTransitBanner
                  trip={selectedTrip}
                  type="return"
                  title={selectedTrip.length > 1 ? `Day ${selectedTrip.length} Return Journey` : 'Return Journey'}
                  userAddresses={userAddresses}
                  lastDayDate={date}
                  lastDayStayName={hotelPlace ? hotelPlace.name : 'Destination Stay'}
                  readOnly={readOnly}
                  onUpdateTrip={onUpdateTrip}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
