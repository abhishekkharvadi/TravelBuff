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

/**
 * Decluttered Chronological Day Card with single vertical timeline rail,
 * chronological 1-based stop numbering, inline stop editing (reorder, move day,
 * trip-specific stop note), clamped library notes, and fixed day reservation pills.
 */
export default function TripItineraryDayCard({
  dayId,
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
  const [expandedLibNotes, setExpandedLibNotes] = useState({});
  const [editingNoteItemId, setEditingNoteItemId] = useState(null);
  const [draftStopNote, setDraftStopNote] = useState('');
  const [movingItemId, setMovingItemId] = useState(null);
  const [outboundExpanded, setOutboundExpanded] = useState(false);
  const [returnExpanded, setReturnExpanded] = useState(false);

  const combinedPlaces = useMemo(() => {
    const homePlaces = (userAddresses || []).map(addr => ({
      id: `home_${addr.id}`,
      address_id: addr.id,
      is_home: true,
      name: `🏠 ${addr.label}`,
      category: 'Home Address',
      latitude: (addr.latitude !== null && addr.latitude !== undefined && addr.latitude !== '' && !Number.isNaN(Number(addr.latitude))) ? parseFloat(addr.latitude) : null,
      longitude: (addr.longitude !== null && addr.longitude !== undefined && addr.longitude !== '' && !Number.isNaN(Number(addr.longitude))) ? parseFloat(addr.longitude) : null,
      address: addr.address || ''
    }));
    return [...places, ...homePlaces];
  }, [places, userAddresses]);

  const notesObj = useMemo(() => safeParseNotes(selectedTrip?.notes), [selectedTrip?.notes]);
  const hotelsObj = notesObj.hotels || {};
  const segmentTransport = notesObj.segmentTransport || {};

  const hotelPlaceId = hotelsObj[date];
  const hotelPlace = hotelPlaceId
    ? combinedPlaces.find(p => String(p.id) === String(hotelPlaceId))
    : null;

  const dayElements = useMemo(() => buildDayElements({
    date,
    items,
    combinedPlaces,
    selectedTrip,
    locations,
    isFirstDay,
    isLastDay,
    prevDay,
    nextDay
  }), [date, items, combinedPlaces, selectedTrip, locations, isFirstDay, isLastDay, prevDay, nextDay]);

  const { dayDistancesList, dayTotalDistance, dayTotalDuration } = useMemo(() => computeDayRouteStats({
    dayElements,
    date,
    distances,
    segmentTransport,
    getHaversine
  }), [dayElements, date, distances, segmentTransport, getHaversine]);

  const dayReservations = useMemo(() => {
    return (reservations || []).filter(r => {
      if (String(r.trip_id) !== String(selectedTrip?.id)) return false;
      const details = safeParseDetails(r.details);
      return details && details.date === date;
    });
  }, [reservations, selectedTrip?.id, date]);

  const stayRes = dayReservations.find(r => r.type === 'stay' || r.type === 'hotel');
  const stayLocation = hotelPlace ? hotelPlace.name : (stayRes ? stayRes.title : '');

  const assignedDayLocId = getScalarDayLocationId(notesObj.dayLocations, date);
  const assignedDayLocName = (locations || []).find(l => String(l.id) === String(assignedDayLocId))?.name || '';

  const sightseeingStopCount = dayElements.filter(e => !e.isFixedEndpoint).length;

  const outboundJourney = notesObj.outboundJourney || { mode: 'drive' };
  const returnJourney = notesObj.returnJourney || { mode: 'drive' };

  const formatJourneyBrief = (journeyCfg, isOut) => {
    if (!journeyCfg || !journeyCfg.mode || journeyCfg.mode === 'drive') {
      return isOut ? 'Outbound Drive / Transit (Configure)' : 'Return Drive / Transit (Configure)';
    }
    const modeIcon = journeyCfg.mode === 'flight' ? '✈️' : (journeyCfg.mode === 'train' ? '🚆' : (journeyCfg.mode === 'bus' ? '🚌' : '🚗'));
    const carrierText = [journeyCfg.carrier, journeyCfg.flightNumber].filter(Boolean).join(' ');
    const pnrText = journeyCfg.pnr ? ` · PNR ${journeyCfg.pnr}` : '';
    const legs = Array.isArray(journeyCfg.legs) ? journeyCfg.legs : [];
    const hubRoute = legs.length > 0 && legs[0]?.originHub && legs[legs.length - 1]?.destinationHub
      ? `${legs[0].originHub.code || legs[0].originHub.name} → ${legs[legs.length - 1].destinationHub.code || legs[legs.length - 1].destinationHub.name}`
      : (journeyCfg.originHub && journeyCfg.destinationHub
        ? `${journeyCfg.originHub.code || journeyCfg.originHub.name} → ${journeyCfg.destinationHub.code || journeyCfg.destinationHub.name}`
        : '');
    return `${modeIcon} ${carrierText || (isOut ? 'Outbound Transit' : 'Return Transit')}${hubRoute ? ` (${hubRoute})` : ''}${pnrText}`;
  };

  const handleSaveStopNote = async (itemObj) => {
    if (onUpdateStopNote) {
      await onUpdateStopNote(itemObj, draftStopNote.trim());
    }
    setEditingNoteItemId(null);
    setDraftStopNote('');
  };

  const isUsingGmaps = typeof window !== 'undefined' &&
    Boolean(localStorage.getItem('google_maps_api_key')) &&
    localStorage.getItem('google_maps_enabled') !== 'false';

  return (
    <section
      id={dayId}
      className={`trip-day-card itinerary-day-card ${pageBreakBefore ? 'print-page-break-day' : ''}`}
      style={{ '--day-accent-color': dayColor, scrollMarginTop: '140px' }}
    >
      {/* Streamlined Day Header */}
      <div
        className="trip-day-card-header itinerary-day-header"
        style={{
          borderBottom: isCollapsed ? 'none' : '1px solid var(--border-glass)',
          paddingBottom: isCollapsed ? 0 : '10px',
          marginBottom: isCollapsed ? 0 : '10px'
        }}
      >
        <div
          style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', cursor: onToggleCollapse ? 'pointer' : 'default' }}
          onClick={onToggleCollapse}
        >
          {onToggleCollapse && (
            <button
              type="button"
              className="no-print trip-stop-action-btn"
              title={isCollapsed ? 'Expand Day' : 'Collapse Day'}
              aria-label={isCollapsed ? 'Expand day' : 'Collapse day'}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
            </button>
          )}
          <span
            className="itinerary-day-badge"
            style={{
              background: dayColor,
              color: '#fff',
              padding: '4px 11px',
              borderRadius: '999px',
              fontWeight: 700,
              fontSize: '0.8rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            {label || date}
          </span>
          {assignedDayLocName && (
            <span
              className="itinerary-day-loc-badge"
              style={{
                fontSize: '0.76rem',
                color: dayColor,
                background: `${dayColor}18`,
                border: `1px solid ${dayColor}35`,
                padding: '3px 9px',
                borderRadius: '999px',
                fontWeight: 600
              }}
            >
              📍 {assignedDayLocName}
            </span>
          )}
          {stayLocation && (
            <span
              className="itinerary-day-stay-badge"
              style={{
                fontSize: '0.76rem',
                color: 'var(--text-secondary)',
                background: 'rgba(148, 163, 184, 0.1)',
                border: '1px solid var(--border-glass)',
                padding: '3px 9px',
                borderRadius: '999px'
              }}
            >
              🏨 {stayLocation}
            </span>
          )}
        </div>

        <span
          className="itinerary-day-metrics"
          style={{
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            fontWeight: 600,
            whiteSpace: 'nowrap'
          }}
        >
          {sightseeingStopCount} {sightseeingStopCount === 1 ? 'stop' : 'stops'}
          {dayTotalDistance > 0 ? ` · ${dayTotalDistance} km` : ''}
          {dayTotalDuration > 0 ? ` · ${formatDuration(dayTotalDuration)}` : ''}
        </span>
      </div>

      <div className={isCollapsed ? 'collapsed-on-screen' : ''}>
        {/* Fixed Day Reservation Chips (now showing r.title and passing full r object to delete) */}
        {dayReservations.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
            {dayReservations.map(r => {
              const details = safeParseDetails(r.details);
              const meta = getReservationTypeMeta(r.type);
              return (
                <div
                  key={r.id}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-glass)',
                    borderLeft: `3px solid ${meta.accent}`,
                    borderRadius: '8px',
                    padding: '4px 9px',
                    fontSize: '0.75rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    color: 'var(--text-primary)'
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{meta.icon} {r.title || meta.label}</span>
                  {details.confirmation && (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.71rem' }}>({details.confirmation})</span>
                  )}
                  {r.file_path && (
                    <button
                      type="button"
                      onClick={() => handleViewAttachment(r)}
                      style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer', color: 'var(--accent-primary)', display: 'inline-flex' }}
                      title="View attachment"
                      aria-label={`View attachment for ${r.title || meta.label}`}
                    >
                      <FileText size={12} aria-hidden="true" />
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleDeleteReservation(r)}
                      style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer', color: '#f87171', display: 'inline-flex' }}
                      title="Delete reservation"
                      aria-label={`Delete reservation ${r.title || meta.label}`}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Collapsible Outbound Transit Shell for Day 1 */}
        {isFirstDay && selectedTrip && (
          <div style={{ marginBottom: '10px' }}>
            <div
              className="no-print"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '7px 11px',
                borderRadius: '9px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-glass)',
                cursor: 'pointer'
              }}
              onClick={() => setOutboundExpanded(prev => !prev)}
            >
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                {outboundExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {formatJourneyBrief(outboundJourney, true)}
              </span>
              <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                {outboundExpanded ? 'Hide Details' : 'View / Edit'}
              </span>
            </div>
            <div className={outboundExpanded ? '' : 'collapsed-on-screen'} style={{ marginTop: outboundExpanded ? '8px' : 0 }}>
              <JourneyTransitBanner
                trip={selectedTrip}
                type="outbound"
                title="Day 1 Outbound Journey"
                userAddresses={userAddresses}
                firstDayDate={date}
                firstDayStayName={stayLocation}
                onUpdateTrip={onUpdateTrip}
                readOnly={readOnly}
              />
            </div>
          </div>
        )}

        {/* Chronological Single-Rail Stop Timeline */}
        {dayElements.length === 0 ? (
          <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', padding: '8px 2px', margin: 0 }}>
            No stops planned for this day yet.
          </p>
        ) : (
          <div className="trip-timeline">
            {dayElements.map((el, idx) => {
              const place = el.place;
              const dist = dayDistancesList[idx - 1];
              const isHomePlace = el.endpointType?.includes('home') || place?.is_home === true;
              const isHighlighted = Boolean(highlightedPointId && el.mapPointId && String(highlightedPointId) === String(el.mapPointId));
              const hasCoords = place && place.latitude != null && place.longitude != null && !Number.isNaN(Number(place.latitude)) && !Number.isNaN(Number(place.longitude));

              const distVal = typeof dist === 'object' && dist !== null ? dist.distance : dist;
              const durVal = typeof dist === 'object' && dist !== null ? dist.duration : 0;
              const mode = typeof dist === 'object' && dist !== null ? (dist.mode || 'drive') : 'drive';
              const modeIcon = mode === 'walk' ? '🚶' : (mode === 'flight' ? '✈️' : (mode === 'train' ? '🚆' : (mode === 'ferry' ? '⛴️' : '🚗')));

              return (
                <div
                  key={`${el.itemObj?.id || place?.id || 'elem'}-${idx}`}
                  data-map-point-id={el.mapPointId || ''}
                  className="trip-timeline-row"
                >
                  {/* Slim Inline Transit Connector */}
                  {idx > 0 && dist !== undefined && (distVal > 0 || durVal > 0) && (
                    <div className="trip-transit-pill-row">
                      <span className="trip-transit-pill">
                        <span>{modeIcon}</span>
                        <img
                          src={isUsingGmaps ? '/gmaps.png' : '/osm.png'}
                          style={{ width: 11, height: 11, objectFit: 'contain' }}
                          alt={isUsingGmaps ? 'Google Maps' : 'OpenStreetMap'}
                          title={isUsingGmaps ? 'Calculated via Google Maps' : 'Calculated via OpenStreetMap'}
                        />
                        <span>
                          {distVal} km{durVal > 0 ? ` · ${formatDuration(durVal)}` : ''}
                        </span>
                      </span>
                    </div>
                  )}

                  {el.isFixedEndpoint ? (
                    <div style={{ position: 'relative' }}>
                      <span className="trip-timeline-node is-endpoint" aria-hidden="true">
                        {isHomePlace ? '🏠' : '🏨'}
                      </span>
                      <div
                        className="trip-endpoint-pill-card"
                        onClick={() => hasCoords && onSelectStopForMap && onSelectStopForMap(el.mapPointId)}
                        title={hasCoords ? 'Click to focus on map' : undefined}
                      >
                        <span>{el.label}</span>
                      </div>
                    </div>
                  ) : (
                    <div style={{ position: 'relative' }}>
                      {/* Chronological 1-based Stop Badge */}
                      <span
                        className="trip-timeline-node timeline-stop-badge"
                        style={{ background: isHomePlace ? '#4ade80' : dayColor, color: isHomePlace ? '#000' : '#fff' }}
                      >
                        {isHomePlace ? '🏠' : el.stopSequenceNumber}
                      </span>

                      <article
                        className={`trip-stop-card ${isHighlighted ? 'is-highlighted' : ''}`}
                        onClick={() => hasCoords && onSelectStopForMap && onSelectStopForMap(el.mapPointId)}
                      >
                        <div className="trip-stop-card-body">
                          {(() => {
                            const stopPhotoUrl = (!isHomePlace && place?.id && !place.is_custom)
                              ? getFeaturedPhotoUrl(place.id, photos, locations, places)
                              : null;
                            if (!stopPhotoUrl) return null;
                            return (
                              <img
                                src={stopPhotoUrl}
                                alt={place?.name || 'Stop'}
                                className="trip-stop-thumb"
                                loading="lazy"
                              />
                            );
                          })()}

                          <div style={{ flex: 1, minInlineSize: 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                              <div style={{ minInlineSize: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.3 }}>
                                    {place ? place.name : 'Unknown Stop'}
                                  </strong>
                                  {place?.category && (
                                    <span style={{
                                      fontSize: '0.68rem',
                                      fontWeight: 600,
                                      padding: '1px 7px',
                                      borderRadius: '999px',
                                      background: 'rgba(148, 163, 184, 0.14)',
                                      color: 'var(--text-secondary)'
                                    }}>
                                      {place.category}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Compact Hover/Focus Action Controls */}
                              <div
                                className="trip-stop-actions no-print"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {hasCoords && onSelectStopForMap && (
                                  <button
                                    type="button"
                                    className="trip-stop-action-btn"
                                    onClick={() => onSelectStopForMap(el.mapPointId)}
                                    title="Focus on map"
                                    aria-label={`Focus ${place?.name || 'stop'} on map`}
                                  >
                                    <MapPin size={13} aria-hidden="true" />
                                  </button>
                                )}
                                {!readOnly && el.itemObj && onMoveStop && (
                                  <>
                                    <button
                                      type="button"
                                      className="trip-stop-action-btn"
                                      disabled={el.rawItemIndex <= 0}
                                      onClick={() => onMoveStop(date, el.rawItemIndex, el.rawItemIndex - 1)}
                                      title="Move stop up"
                                      aria-label={`Move ${place?.name || 'stop'} up`}
                                    >
                                      <ArrowUp size={13} aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      className="trip-stop-action-btn"
                                      disabled={el.rawItemIndex >= items.length - 1}
                                      onClick={() => onMoveStop(date, el.rawItemIndex, el.rawItemIndex + 1)}
                                      title="Move stop down"
                                      aria-label={`Move ${place?.name || 'stop'} down`}
                                    >
                                      <ArrowDown size={13} aria-hidden="true" />
                                    </button>
                                  </>
                                )}
                                {!readOnly && el.itemObj && onUpdateStopNote && (
                                  <button
                                    type="button"
                                    className="trip-stop-action-btn"
                                    onClick={() => {
                                      if (editingNoteItemId === el.itemObj.id) {
                                        setEditingNoteItemId(null);
                                      } else {
                                        setEditingNoteItemId(el.itemObj.id);
                                        setDraftStopNote(el.itemObj.notes || '');
                                      }
                                    }}
                                    title={el.itemObj.notes ? 'Edit stop note' : 'Add stop note'}
                                    aria-label={`Edit note for ${place?.name || 'stop'}`}
                                  >
                                    <Edit size={13} aria-hidden="true" />
                                  </button>
                                )}
                                {!readOnly && el.itemObj && onMoveStopToDay && itineraryDays.length > 1 && (
                                  <button
                                    type="button"
                                    className="trip-stop-action-btn"
                                    onClick={() => setMovingItemId(prev => prev === el.itemObj.id ? null : el.itemObj.id)}
                                    title="Move to another day"
                                    aria-label={`Move ${place?.name || 'stop'} to another day`}
                                    style={{ fontSize: '0.68rem', fontWeight: 700, width: 'auto', padding: '0 5px' }}
                                  >
                                    Day ⇄
                                  </button>
                                )}
                                {!readOnly && el.itemObj && (
                                  <button
                                    type="button"
                                    className="trip-stop-action-btn is-danger"
                                    onClick={() => handleDeleteItineraryItem(el.itemObj.id)}
                                    title="Remove stop from day"
                                    aria-label={`Remove ${place?.name || 'stop'}`}
                                  >
                                    <X size={13} aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Move-to-Day Inline Picker */}
                            {!readOnly && el.itemObj && movingItemId === el.itemObj.id && (
                              <div
                                className="no-print"
                                onClick={(e) => e.stopPropagation()}
                                style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}
                              >
                                <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>Move to:</span>
                                <select
                                  className="form-control"
                                  style={{ width: 'auto', height: '28px', padding: '2px 8px', fontSize: '0.76rem' }}
                                  defaultValue={date}
                                  onChange={async (e) => {
                                    const targetDate = e.target.value;
                                    setMovingItemId(null);
                                    if (targetDate && targetDate !== date) {
                                      await onMoveStopToDay(el.itemObj.id, date, targetDate);
                                    }
                                  }}
                                >
                                  {itineraryDays.map((d, dIdx) => (
                                    <option key={d.date} value={d.date}>
                                      {d.label || `Day ${dIdx + 1}`}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="trip-stop-action-btn"
                                  onClick={() => setMovingItemId(null)}
                                  aria-label="Cancel move"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            )}

                            {/* Trip-Specific Stop Note (Display or Inline Editor) */}
                            {!readOnly && el.itemObj && editingNoteItemId === el.itemObj.id ? (
                              <div
                                className="no-print"
                                onClick={(e) => e.stopPropagation()}
                                style={{ display: 'flex', gap: '6px', marginTop: '8px', alignItems: 'center' }}
                              >
                                <input
                                  type="text"
                                  className="form-control"
                                  placeholder="Add a trip note (e.g. 'Book 10 AM slot', 'Try ramen')..."
                                  value={draftStopNote}
                                  onChange={(e) => setDraftStopNote(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveStopNote(el.itemObj);
                                    } else if (e.key === 'Escape') {
                                      setEditingNoteItemId(null);
                                    }
                                  }}
                                  style={{ flex: 1, height: '30px', fontSize: '0.78rem', padding: '4px 8px' }}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  onClick={() => handleSaveStopNote(el.itemObj)}
                                  style={{ width: 'auto', height: '30px', padding: '0 10px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <Check size={13} /> Save
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => setEditingNoteItemId(null)}
                                  style={{ width: 'auto', height: '30px', padding: '0 8px', fontSize: '0.75rem' }}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : el.itemObj?.notes ? (
                              <div style={{
                                marginTop: '6px',
                                padding: '5px 8px',
                                borderRadius: '6px',
                                background: 'rgba(139, 92, 246, 0.08)',
                                borderLeft: '2px solid var(--accent-primary)',
                                fontSize: '0.78rem',
                                color: 'var(--text-primary)'
                              }}>
                                📝 {el.itemObj.notes}
                              </div>
                            ) : null}

                            {/* Clamped Place Library Summary with Show More */}
                            {place?.notes && (() => {
                              const noteKey = `${el.itemObj?.id || place.id}_${idx}`;
                              const isExpanded = Boolean(expandedLibNotes[noteKey]);
                              const isLong = place.notes.length > 130;
                              return (
                                <div style={{ marginTop: '5px' }}>
                                  <p
                                    className={isExpanded ? '' : 'trip-line-clamp-2'}
                                    style={{ fontSize: '0.77rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.45 }}
                                  >
                                    {place.notes}
                                  </p>
                                  {isLong && (
                                    <button
                                      type="button"
                                      className="no-print"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedLibNotes(prev => ({ ...prev, [noteKey]: !prev[noteKey] }));
                                      }}
                                      style={{
                                        background: 'none',
                                        border: 'none',
                                        padding: '2px 0 0 0',
                                        color: 'var(--accent-primary)',
                                        fontSize: '0.72rem',
                                        fontWeight: 600,
                                        cursor: 'pointer'
                                      }}
                                    >
                                      {isExpanded ? 'Show less' : 'Show more'}
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </article>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Collapsible Return Transit Shell for Final Day */}
        {isLastDay && selectedTrip && (
          <div style={{ marginTop: '12px' }}>
            <div
              className="no-print"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '7px 11px',
                borderRadius: '9px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-glass)',
                cursor: 'pointer'
              }}
              onClick={() => setReturnExpanded(prev => !prev)}
            >
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                {returnExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {formatJourneyBrief(returnJourney, false)}
              </span>
              <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                {returnExpanded ? 'Hide Details' : 'View / Edit'}
              </span>
            </div>
            <div className={returnExpanded ? '' : 'collapsed-on-screen'} style={{ marginTop: returnExpanded ? '8px' : 0 }}>
              <JourneyTransitBanner
                trip={selectedTrip}
                type="return"
                title={selectedTrip.length > 1 ? `Day ${selectedTrip.length} Return Journey` : 'Return Journey'}
                userAddresses={userAddresses}
                lastDayDate={date}
                lastDayStayName={stayLocation}
                onUpdateTrip={onUpdateTrip}
                readOnly={readOnly}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
