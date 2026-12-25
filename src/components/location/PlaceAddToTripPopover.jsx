import React, { useState, useRef, useEffect, useMemo, useId } from 'react';
import { CalendarPlus, X, Check } from 'lucide-react';
import { db, queueSyncAction, generateUUID } from '../../clientDb.js';
import { formatAppDate } from '../../utils/dateFormatter.js';

function parseTripNotesSafe(notes) {
  if (!notes) return {};
  if (typeof notes === 'object') return notes;
  try {
    const parsed = JSON.parse(notes);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function addDaysToIsoDate(startDateStr, offsetDays) {
  if (!startDateStr || !/^\d{4}-\d{2}-\d{2}/.test(String(startDateStr))) return null;
  const [y, m, d] = String(startDateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

function resolveDayLabelForItem(trip, rawDate) {
  if (!rawDate) return 'Itinerary';
  const dateStr = String(rawDate).trim();
  const dayMatch = dateStr.match(/^Day\s+(\d+)/i);
  if (dayMatch) return `Day ${dayMatch[1]}`;
  if (trip && trip.start_date && /^\d{4}-\d{2}-\d{2}/.test(String(trip.start_date)) && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [sy, sm, sd] = String(trip.start_date).slice(0, 10).split('-').map(Number);
    const [iy, im, id] = dateStr.slice(0, 10).split('-').map(Number);
    const startMs = Date.UTC(sy, sm - 1, sd);
    const itemMs = Date.UTC(iy, im - 1, id);
    const diffDays = Math.round((itemMs - startMs) / 86400000);
    if (diffDays >= 0) {
      return `Day ${diffDays + 1}`;
    }
  }
  return formatAppDate(dateStr) || dateStr;
}

/**
 * Anchored "+ Add to Trip" popover (desktop) / bottom sheet (mobile)
 * for appending any saved Place of Visit directly into a trip day's itinerary.
 * Prevents adding duplicate stops to a trip where the place is already scheduled.
 */
export default function PlaceAddToTripPopover({
  place,
  trips = [],
  itineraries = [],
  onAdded
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [flippedUp, setFlippedUp] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [isAdding, setIsAdding] = useState(false);
  const [duplicateNotice, setDuplicateNotice] = useState('');

  const triggerRef = useRef(null);
  const tripSelectId = useId();
  const daySelectId = useId();

  // Editable trips sorted: pinned active -> upcoming/ongoing -> past
  const editableTrips = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return (trips || [])
      .filter((t) => t && t.shared_permission !== 'view')
      .slice()
      .sort((a, b) => {
        const aNotes = parseTripNotesSafe(a.notes);
        const bNotes = parseTripNotesSafe(b.notes);
        if (Boolean(aNotes.isActive) !== Boolean(bNotes.isActive)) {
          return aNotes.isActive ? -1 : 1;
        }
        const aEnd = addDaysToIsoDate(a.start_date, Math.max(0, (Number(a.length) || 1) - 1)) || a.start_date || '';
        const bEnd = addDaysToIsoDate(b.start_date, Math.max(0, (Number(b.length) || 1) - 1)) || b.start_date || '';
        const aUpcoming = !aEnd || aEnd >= todayIso;
        const bUpcoming = !bEnd || bEnd >= todayIso;
        if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
        return String(a.start_date || '').localeCompare(String(b.start_date || ''));
      });
  }, [trips]);

  // Map of tripId -> existing itinerary placements for this place
  const existingByTripId = useMemo(() => {
    const map = new Map();
    if (!place?.id) return map;
    const targetPlaceId = String(place.id);
    const tripsById = new Map((editableTrips || []).map((t) => [String(t.id), t]));
    for (const item of itineraries || []) {
      if (!item || String(item.place_id) !== targetPlaceId) continue;
      const tid = String(item.trip_id);
      const tripObj = tripsById.get(tid);
      const dayLabel = resolveDayLabelForItem(tripObj, item.date);
      if (!map.has(tid)) {
        map.set(tid, { dayLabels: [dayLabel], count: 1 });
      } else {
        const entry = map.get(tid);
        entry.count += 1;
        if (!entry.dayLabels.includes(dayLabel)) {
          entry.dayLabels.push(dayLabel);
        }
      }
    }
    return map;
  }, [itineraries, place?.id, editableTrips]);

  const activeTrip = useMemo(() => {
    if (!editableTrips.length) return null;
    return editableTrips.find((t) => String(t.id) === String(selectedTripId)) || editableTrips[0];
  }, [editableTrips, selectedTripId]);

  const existingInActiveTrip = activeTrip ? existingByTripId.get(String(activeTrip.id)) || null : null;
  const alreadyAddedTripsCount = useMemo(
    () => editableTrips.filter((t) => existingByTripId.has(String(t.id))).length,
    [editableTrips, existingByTripId]
  );

  const tripDayOptions = useMemo(() => {
    if (!activeTrip) return [];
    const totalDays = Math.max(1, Number(activeTrip.length) || 1);
    return Array.from({ length: totalDays }, (_, idx) => {
      const isoDate = addDaysToIsoDate(activeTrip.start_date, idx);
      const dayNum = idx + 1;
      return {
        index: idx,
        dayNum,
        dateValue: isoDate || `Day ${dayNum}`,
        label: isoDate ? `Day ${dayNum} · ${formatAppDate(isoDate)}` : `Day ${dayNum}`
      };
    });
  }, [activeTrip]);

  useEffect(() => {
    if (isOpen && editableTrips.length > 0) {
      setDuplicateNotice('');
      const currentValid = editableTrips.find((t) => String(t.id) === String(selectedTripId));
      if (!currentValid || existingByTripId.has(String(currentValid.id))) {
        const firstAvailable = editableTrips.find((t) => !existingByTripId.has(String(t.id))) || editableTrips[0];
        setSelectedTripId(String(firstAvailable.id));
        setSelectedDayIndex(0);
      }
    }
  }, [isOpen, editableTrips, existingByTripId]);

  useEffect(() => {
    if (selectedDayIndex >= tripDayOptions.length) {
      setSelectedDayIndex(0);
    }
  }, [tripDayOptions.length, selectedDayIndex]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleToggle = (e) => {
    e.stopPropagation();
    if (!isOpen && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setFlippedUp(rect.bottom + 250 > window.innerHeight && rect.top > 250);
    }
    setIsOpen((prev) => !prev);
  };

  const handleClose = () => {
    setIsOpen(false);
    setDuplicateNotice('');
    triggerRef.current?.focus();
  };

  const handleAddStop = async () => {
    if (!activeTrip || !place || isAdding || existingInActiveTrip) return;
    const dayOpt = tripDayOptions[selectedDayIndex] || tripDayOptions[0];
    if (!dayOpt) return;

    setIsAdding(true);
    setDuplicateNotice('');
    try {
      // Defensive live Dexie check prevents duplicate inserts from rapid clicks or stale props
      const liveTripItems = await db.itinerary_items.where('trip_id').equals(activeTrip.id).toArray();
      const liveDuplicate = liveTripItems.find((it) => String(it.place_id) === String(place.id));
      if (liveDuplicate) {
        const dayLabel = resolveDayLabelForItem(activeTrip, liveDuplicate.date);
        setDuplicateNotice(`Already in "${activeTrip.name}" (${dayLabel}).`);
        return;
      }

      const existingDayItems = liveTripItems.filter(
        (it) => String(it.date) === String(dayOpt.dateValue)
      );
      const nextOrder = existingDayItems.reduce((max, it) => Math.max(max, Number(it.sequence_order) || 0), 0) + 1;

      await queueSyncAction('itinerary_items', 'insert', {
        id: generateUUID(),
        trip_id: activeTrip.id,
        date: dayOpt.dateValue,
        place_id: place.id,
        location_id: place.location_id || null,
        sequence_order: nextOrder
      });

      setIsOpen(false);
      if (onAdded) {
        onAdded(activeTrip.name, dayOpt.dayNum);
      }
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div className="tb-add-to-trip-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="tb-add-to-trip-btn"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-label={`Add ${place?.name || 'place'} to a trip`}
        title={
          alreadyAddedTripsCount > 0
            ? `Already in ${alreadyAddedTripsCount} ${alreadyAddedTripsCount === 1 ? 'trip' : 'trips'} — click to view or add to another trip`
            : `Add ${place?.name || 'place'} to a trip`
        }
      >
        <CalendarPlus size={13} aria-hidden="true" />
        <span>+ Add to Trip</span>
      </button>

      {isOpen && (
        <>
          <div
            className="tb-add-to-trip-backdrop"
            onClick={handleClose}
            aria-hidden="true"
          />
          <div
            className={`tb-add-to-trip-popover${flippedUp ? ' is-flipped-up' : ''}`}
            role="dialog"
            aria-label={`Add ${place?.name || 'place'} to trip itinerary`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="tb-add-to-trip-popover-title">
              <span>Add to Trip Itinerary</span>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close Add to Trip popover"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'inline-flex'
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {editableTrips.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                No editable trips available yet. Create a trip in the Trips tab first.
              </p>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label htmlFor={tripSelectId} style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Trip
                  </label>
                  <select
                    id={tripSelectId}
                    className="form-control"
                    value={activeTrip ? String(activeTrip.id) : ''}
                    onChange={(e) => {
                      setSelectedTripId(e.target.value);
                      setSelectedDayIndex(0);
                      setDuplicateNotice('');
                    }}
                    style={{ fontSize: '0.8rem', padding: '6px 10px' }}
                  >
                    {editableTrips.map((t) => {
                      const existing = existingByTripId.get(String(t.id));
                      const dateSuffix = t.start_date ? ` (${formatAppDate(t.start_date)})` : '';
                      const statusSuffix = existing ? ` · Already added (${existing.dayLabels.join(', ')})` : '';
                      return (
                        <option key={t.id} value={String(t.id)}>
                          {existing ? `✓ ${t.name}${statusSuffix}` : `${t.name}${dateSuffix}`}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {(existingInActiveTrip || duplicateNotice) && (
                  <div
                    className="tb-add-to-trip-existing-note"
                    role="status"
                    style={{
                      fontSize: '0.75rem',
                      lineHeight: 1.4,
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'rgba(16, 185, 129, 0.12)',
                      border: '1px solid rgba(16, 185, 129, 0.32)',
                      color: 'var(--accent-emerald-text, #10b981)',
                      fontWeight: 600
                    }}
                  >
                    {duplicateNotice || `✓ Already in "${activeTrip.name}" (${existingInActiveTrip.dayLabels.join(', ')}).`}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label htmlFor={daySelectId} style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Day
                  </label>
                  <select
                    id={daySelectId}
                    className="form-control"
                    value={selectedDayIndex}
                    disabled={Boolean(existingInActiveTrip)}
                    onChange={(e) => setSelectedDayIndex(Number(e.target.value))}
                    style={{ fontSize: '0.8rem', padding: '6px 10px', opacity: existingInActiveTrip ? 0.55 : 1 }}
                  >
                    {tripDayOptions.map((d) => (
                      <option key={d.index} value={d.index}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isAdding || Boolean(existingInActiveTrip)}
                  onClick={handleAddStop}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '0.8rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    marginTop: '2px',
                    opacity: existingInActiveTrip ? 0.6 : 1,
                    cursor: existingInActiveTrip ? 'not-allowed' : undefined
                  }}
                >
                  <Check size={14} aria-hidden="true" />
                  <span>{existingInActiveTrip ? 'Already in Trip' : (isAdding ? 'Adding...' : 'Add Stop')}</span>
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
