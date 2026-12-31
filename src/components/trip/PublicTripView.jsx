import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  Globe,
  Hotel,
  List,
  Map as MapIcon,
  MapPin,
  Moon,
  Printer,
  ShieldCheck,
  Sun,
  Ticket
} from 'lucide-react';
import ChecklistRenderer from '../common/ChecklistRenderer.jsx';
import ExpandableNotes from '../common/ExpandableNotes.jsx';
import TripPrintMasthead from './TripPrintMasthead.jsx';
import { hasChecklistItems, sortNotesChecklistsFirst } from '../../utils/checklistUtils.js';
import { formatAppDate } from '../../utils/dateFormatter.js';
import { getDayColor } from '../../utils/dayColors.js';

function formatDurationShort(mins) {
  const m = Number(mins);
  if (!Number.isFinite(m) || m <= 0) return '';
  if (m < 60) return `${Math.round(m)} min`;
  const hrs = Math.floor(m / 60);
  const rem = Math.round(m % 60);
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function formatTempC(minC, maxC) {
  if (minC == null && maxC == null) return '';
  if (minC != null && maxC != null) return `${Math.round(minC)}°–${Math.round(maxC)}°C`;
  return `${Math.round(maxC ?? minC)}°C`;
}

/**
 * Standalone Public Read-Only Trip View (`#/share/:token` — TravelBuff v8.3.0 C1).
 * Accessible without logging in; renders strictly sanitized server data, keyless
 * OpenStreetMap Leaflet route map, hierarchical itinerary, optional bookings/notes,
 * and magazine-grade Editorial Print / PDF support.
 */
export default function PublicTripView({
  shareToken,
  isAuthenticated = false,
  onBackToApp,
  resolvedIsLightTheme = false,
  onToggleTheme
}) {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedDayNum, setSelectedDayNum] = useState(null); // null = All Days
  const [collapsedDays, setCollapsedDays] = useState({});
  const [expandedStopId, setExpandedStopId] = useState(null);
  const [highlightedStopId, setHighlightedStopId] = useState(null);
  const [mobilePane, setMobilePane] = useState('list'); // 'list' | 'map'

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersRef = useRef([]);
  const markerByStopIdRef = useRef(new Map());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    setPayload(null);

    fetch(`/api/public/trips/${encodeURIComponent(shareToken)}`, {
      cache: 'no-store'
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'Shared trip link is unavailable or has expired.');
        }
        return data;
      })
      .then((data) => {
        if (!cancelled) {
          setPayload(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Shared trip link is unavailable or has expired.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shareToken]);

  const days = payload?.days || [];
  const visibleDays = useMemo(() => {
    if (selectedDayNum === null) return days;
    return days.filter((d) => d.dayNumber === selectedDayNum);
  }, [days, selectedDayNum]);

  const mapPoints = useMemo(() => {
    const pts = [];
    for (const day of visibleDays) {
      const color = getDayColor(day.dayNumber - 1);
      for (const stop of day.stops || []) {
        if (stop.latitude != null && stop.longitude != null) {
          pts.push({
            id: stop.id,
            dayNumber: day.dayNumber,
            name: stop.name,
            category: stop.category,
            lat: stop.latitude,
            lng: stop.longitude,
            color
          });
        }
      }
    }
    return pts;
  }, [visibleDays]);

  const totalStops = useMemo(
    () => days.reduce((acc, d) => acc + (d.stops?.length || 0), 0),
    [days]
  );
  const totalPlannedKm = useMemo(
    () => days.reduce((acc, d) => acc + (Number(d.totalDistanceKm) || 0), 0),
    [days]
  );
  const sortedNotes = useMemo(
    () => sortNotesChecklistsFirst(payload?.notes || []),
    [payload?.notes]
  );

  // Initialize & update read-only keyless Leaflet OpenStreetMap route map
  useEffect(() => {
    if (loading || !payload || !mapContainerRef.current) return undefined;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        scrollWheelZoom: true
      }).setView([20, 0], 2);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19
      }).addTo(map);
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;

    // Clear prior markers & polylines
    layersRef.current.forEach((layer) => {
      try {
        map.removeLayer(layer);
      } catch (_) {}
    });
    layersRef.current = [];
    markerByStopIdRef.current.clear();

    const boundsCoords = [];

    // Draw per-day polylines & stop pins
    for (const day of visibleDays) {
      const color = getDayColor(day.dayNumber - 1);
      const dayCoords = [];
      for (const stop of day.stops || []) {
        if (stop.latitude == null || stop.longitude == null) continue;
        const coord = [stop.latitude, stop.longitude];
        dayCoords.push(coord);
        boundsCoords.push(coord);

        const isActive = highlightedStopId === stop.id;
        const marker = L.circleMarker(coord, {
          radius: isActive ? 9 : 6.5,
          color: '#ffffff',
          weight: isActive ? 3 : 2,
          fillColor: color,
          fillOpacity: 0.95
        }).addTo(map);

        marker.bindTooltip(
          `<strong>Day ${day.dayNumber}</strong> · ${stop.name}`,
          { direction: 'top', offset: [0, -8] }
        );
        marker.on('click', () => {
          setHighlightedStopId(stop.id);
          setExpandedStopId(stop.id);
        });

        layersRef.current.push(marker);
        markerByStopIdRef.current.set(stop.id, marker);
      }

      if (dayCoords.length >= 2) {
        const line = L.polyline(dayCoords, {
          color,
          weight: 3,
          opacity: 0.72,
          dashArray: '6, 6'
        }).addTo(map);
        layersRef.current.push(line);
      }
    }

    // Fall back to base destination coordinates if no stop pins exist
    if (boundsCoords.length === 0) {
      for (const day of visibleDays) {
        if (day.baseLocationCoords) {
          boundsCoords.push([day.baseLocationCoords.lat, day.baseLocationCoords.lng]);
        }
      }
    }

    if (boundsCoords.length === 1) {
      map.setView(boundsCoords[0], 13);
    } else if (boundsCoords.length > 1) {
      map.fitBounds(L.latLngBounds(boundsCoords).pad(0.16));
    }

    const timer = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch (_) {}
    }, 120);

    return () => clearTimeout(timer);
  }, [loading, payload, visibleDays, highlightedStopId, mobilePane]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch (_) {}
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const handleFocusStopOnMap = (stop) => {
    setHighlightedStopId(stop.id);
    if (stop.latitude != null && stop.longitude != null && mapInstanceRef.current) {
      mapInstanceRef.current.setView([stop.latitude, stop.longitude], Math.max(mapInstanceRef.current.getZoom(), 14), {
        animate: true
      });
      const mk = markerByStopIdRef.current.get(stop.id);
      if (mk) mk.openTooltip();
    }
  };

  const handlePrint = () => {
    const prevTitle = document.title;
    if (payload?.trip?.name) {
      document.title = `TravelBuff - ${payload.trip.name}`;
    }
    window.print();
    document.title = prevTitle;
  };

  const currentPublicUrl = typeof window !== 'undefined' ? window.location.href : '';

  if (loading) {
    return (
      <div className="tb-public-shell">
        <div className="tb-public-topbar no-print">
          <div className="tb-public-brand">
            <Compass size={18} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
            <span>TravelBuff</span>
            <span className="tb-public-badge">Shared Trip</span>
          </div>
        </div>
        <div className="tb-public-state-card">
          <div className="tb-skeleton-bar" style={{ width: '220px', height: '24px', margin: '0 auto 12px' }} />
          <div className="tb-skeleton-bar" style={{ width: '320px', maxWidth: '80%', height: '14px', margin: '0 auto' }} />
        </div>
      </div>
    );
  }

  if (errorMsg || !payload?.trip) {
    return (
      <div className="tb-public-shell">
        <div className="tb-public-topbar no-print">
          <div className="tb-public-brand">
            <Compass size={18} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
            <span>TravelBuff</span>
          </div>
          {isAuthenticated && onBackToApp && (
            <button type="button" className="btn btn-secondary tb-public-top-btn" onClick={onBackToApp}>
              <ArrowLeft size={14} aria-hidden="true" /> Back to TravelBuff
            </button>
          )}
        </div>
        <div className="tb-public-state-card">
          <Globe size={34} style={{ color: 'var(--text-muted)', marginBottom: '12px' }} aria-hidden="true" />
          <h1 style={{ fontSize: '1.35rem', marginBottom: '8px' }}>Shared Trip Unavailable</h1>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '440px', margin: '0 auto 16px', fontSize: '0.9rem' }}>
            {errorMsg || 'This public trip link may have expired or been revoked by its owner.'}
          </p>
          {isAuthenticated && onBackToApp && (
            <button type="button" className="btn btn-primary" style={{ width: 'auto' }} onClick={onBackToApp}>
              Return to My Trips
            </button>
          )}
        </div>
      </div>
    );
  }

  const { trip, privacy, reservations = [] } = payload;
  const coverUrl = trip.coverPhoto?.url || null;
  const coverPosition = trip.coverPhoto?.position || 'center';
  const fallbackGradient =
    trip.coverPhoto?.fallbackGradient ||
    'linear-gradient(135deg, #132a4a 0%, #1d4e6b 55%, #0f172a 100%)';

  return (
    <div className="tb-public-shell">
      {/* Screen Top Bar */}
      <header className="tb-public-topbar no-print">
        <div className="tb-public-brand">
          <Compass size={18} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
          <span>TravelBuff</span>
          <span className="tb-public-badge">Read-Only Trip</span>
        </div>

        <div className="tb-public-topbar-actions">
          {onToggleTheme && (
            <button
              type="button"
              className="tb-public-icon-btn"
              onClick={onToggleTheme}
              aria-label={resolvedIsLightTheme ? 'Switch to dark mode' : 'Switch to light mode'}
              title={resolvedIsLightTheme ? 'Dark Mode' : 'Light Mode'}
            >
              {resolvedIsLightTheme ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
            </button>
          )}
          <button type="button" className="btn btn-primary tb-public-top-btn" onClick={handlePrint}>
            <Printer size={14} aria-hidden="true" /> Print / PDF
          </button>
          {isAuthenticated && onBackToApp && (
            <button type="button" className="btn btn-secondary tb-public-top-btn" onClick={onBackToApp}>
              <ArrowLeft size={14} aria-hidden="true" /> My TravelBuff
            </button>
          )}
        </div>
      </header>

      {/* Editorial Print-Only Masthead (with offline SVG QR code) */}
      <TripPrintMasthead
        title={trip.name}
        description={trip.description}
        startDate={trip.startDate}
        endDate={trip.endDate}
        lengthDays={trip.length}
        destinations={trip.destinations || []}
        stopsCount={totalStops}
        plannedKm={totalPlannedKm}
        bookingsCount={reservations.length}
        publicShareUrl={currentPublicUrl}
        isPublicView={true}
      />

      {/* Screen Hero Cover */}
      <section className="tb-public-hero no-print">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            className="tb-public-hero-img"
            style={{ objectPosition: coverPosition }}
          />
        ) : (
          <div className="tb-public-hero-bg" style={{ background: fallbackGradient }} />
        )}
        <div className="tb-public-hero-scrim" />
        <div className="tb-public-hero-content">
          <div className="tb-public-hero-pills">
            <span className="tb-public-hero-pill">
              <Calendar size={12} aria-hidden="true" />
              {trip.startDate
                ? `${formatAppDate(trip.startDate)}${trip.endDate && trip.endDate !== trip.startDate ? ` – ${formatAppDate(trip.endDate)}` : ''}`
                : `${trip.length} ${trip.length === 1 ? 'Day' : 'Days'}`}
            </span>
            <span className="tb-public-hero-pill">
              {trip.length} {trip.length === 1 ? 'Day' : 'Days'} · {totalStops} {totalStops === 1 ? 'Stop' : 'Stops'}
            </span>
            {totalPlannedKm > 0 && (
              <span className="tb-public-hero-pill">{Math.round(totalPlannedKm)} km route</span>
            )}
          </div>
          <h1 className="tb-public-hero-title">{trip.name}</h1>
          {trip.destinations?.length > 0 && (
            <p className="tb-public-hero-dests">{trip.destinations.join(' · ')}</p>
          )}
          {trip.description && (
            <p className="tb-public-hero-desc">{trip.description}</p>
          )}
        </div>
      </section>

      <main className="tb-public-main">
        {/* Day Filter Chips + Mobile List/Map Toggle */}
        <div className="tb-public-toolbar no-print">
          <div className="tb-public-day-chips" role="tablist" aria-label="Filter itinerary by day">
            <button
              type="button"
              role="tab"
              aria-selected={selectedDayNum === null}
              className={`trip-day-chip ${selectedDayNum === null ? 'is-active' : ''}`}
              onClick={() => setSelectedDayNum(null)}
            >
              All Days ({days.length})
            </button>
            {days.map((d) => (
              <button
                key={d.dayNumber}
                type="button"
                role="tab"
                aria-selected={selectedDayNum === d.dayNumber}
                className={`trip-day-chip ${selectedDayNum === d.dayNumber ? 'is-active' : ''}`}
                onClick={() => setSelectedDayNum(d.dayNumber)}
              >
                Day {d.dayNumber}{d.baseLocationName ? ` · ${d.baseLocationName}` : ''}
              </button>
            ))}
          </div>

          {mapPoints.length > 0 && (
            <div className="tb-public-mobile-toggle">
              <button
                type="button"
                className={`trip-day-chip ${mobilePane === 'list' ? 'is-active' : ''}`}
                onClick={() => setMobilePane('list')}
              >
                <List size={13} aria-hidden="true" /> Itinerary
              </button>
              <button
                type="button"
                className={`trip-day-chip ${mobilePane === 'map' ? 'is-active' : ''}`}
                onClick={() => setMobilePane('map')}
              >
                <MapIcon size={13} aria-hidden="true" /> Map
              </button>
            </div>
          )}
        </div>

        {/* 60/40 Split Itinerary & Synchronized Map */}
        <div className={`tb-public-split ${mapPoints.length === 0 ? 'is-single-col' : ''}`}>
          <div className={`tb-public-itinerary-col ${mobilePane === 'map' ? 'is-mobile-hidden' : ''}`}>
            {visibleDays.map((day) => {
              const color = getDayColor(day.dayNumber - 1);
              const isCollapsed = Boolean(collapsedDays[day.dayNumber]);
              const wxRange = day.weather ? formatTempC(day.weather.tempMinC, day.weather.tempMaxC) : '';

              return (
                <section
                  key={day.dayNumber}
                  className="tb-hier-day"
                  style={{ '--day-accent-color': color }}
                >
                  <div className="tb-hier-day-header">
                    <div className="tb-hier-day-row1">
                      <button
                        type="button"
                        className="tb-hier-day-toggle"
                        onClick={() =>
                          setCollapsedDays((prev) => ({
                            ...prev,
                            [day.dayNumber]: !prev[day.dayNumber]
                          }))
                        }
                        aria-expanded={!isCollapsed}
                      >
                        <span className="tb-hier-chevron no-print">
                          {isCollapsed ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
                        </span>
                        <span className="tb-hier-day-title">
                          DAY {day.dayNumber}
                          {day.baseLocationName ? ` · ${day.baseLocationName}` : ''}
                        </span>
                      </button>
                      {day.isDated && (
                        <span className="tb-hier-day-date">{formatAppDate(day.date)}</span>
                      )}
                    </div>

                    <div className="tb-hier-day-row2">
                      <div className="tb-hier-whisper">
                        {day.stayName && (
                          <span className="tb-hier-whisper-seg">
                            <Hotel size={12} aria-hidden="true" /> {day.stayName}
                          </span>
                        )}
                        {day.weather && wxRange && (
                          <span className="tb-hier-whisper-seg" title={day.weather.label}>
                            {day.weather.icon} {wxRange}
                            {day.weather.precipProbPct >= 20 ? ` · 💧${day.weather.precipProbPct}%` : ''}
                          </span>
                        )}
                        {day.pace && (
                          <span className={`tb-pace-pill is-${day.pace.tone}`}>{day.pace.label}</span>
                        )}
                        <span className="tb-hier-whisper-seg tb-hier-whisper-muted">
                          {day.stops.length} {day.stops.length === 1 ? 'stop' : 'stops'}
                          {day.totalDistanceKm > 0 ? ` · ${day.totalDistanceKm} km` : ''}
                          {day.totalDurationMins > 0 ? ` (${formatDurationShort(day.totalDurationMins)})` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className={`tb-hier-day-body ${isCollapsed ? 'is-collapsed-body' : ''}`}>
                    {day.stops.length === 0 ? (
                      <p className="tb-public-empty-day">Open day — no scheduled stops yet.</p>
                    ) : (
                      <div className="tb-hier-stops-tree">
                        {day.stops.map((stop, sIdx) => {
                          const isExpanded = expandedStopId === stop.id;
                          const isHighlighted = highlightedStopId === stop.id;
                          return (
                            <React.Fragment key={stop.id}>
                              {sIdx > 0 && (stop.distanceFromPrevKm > 0 || stop.transportMode) && (
                                <div className="tb-hier-transit-connector">
                                  <span>
                                    {stop.transportMode ? `${stop.transportMode} · ` : ''}
                                    {stop.distanceFromPrevKm > 0 ? `${stop.distanceFromPrevKm} km` : ''}
                                    {stop.durationFromPrevMins ? ` · ${formatDurationShort(stop.durationFromPrevMins)}` : ''}
                                  </span>
                                </div>
                              )}
                              <div
                                className={`tb-hier-stop-row ${isHighlighted ? 'is-highlighted' : ''}`}
                                onMouseEnter={() => stop.latitude != null && setHighlightedStopId(stop.id)}
                              >
                                <div
                                  className="tb-hier-stop-summary"
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => {
                                    setExpandedStopId(isExpanded ? null : stop.id);
                                    handleFocusStopOnMap(stop);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setExpandedStopId(isExpanded ? null : stop.id);
                                      handleFocusStopOnMap(stop);
                                    }
                                  }}
                                >
                                  <span className="tb-hier-stop-dot" style={{ background: color }} aria-hidden="true" />
                                  <div className="tb-hier-stop-main">
                                    <strong className="tb-hier-stop-name">{stop.name}</strong>
                                    <span className="tb-hier-stop-cat">{stop.category}</span>
                                  </div>
                                  {stop.latitude != null && (
                                    <button
                                      type="button"
                                      className="tb-hier-text-action no-print"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleFocusStopOnMap(stop);
                                        if (window.innerWidth <= 960) setMobilePane('map');
                                      }}
                                    >
                                      <MapPin size={12} aria-hidden="true" /> Map
                                    </button>
                                  )}
                                </div>

                                {(stop.address || stop.description || stop.tripNote || stop.photoUrl) && (
                                  <div className={`tb-hier-stop-detail ${!isExpanded ? 'tb-print-reveal-detail' : ''}`}>
                                    <div className="tb-hier-stop-detail-top">
                                      {stop.photoUrl && (
                                        <img
                                          src={stop.photoUrl}
                                          alt={stop.name}
                                          className="tb-hier-stop-thumb"
                                          loading="lazy"
                                        />
                                      )}
                                      <div className="tb-hier-stop-detail-copy">
                                        {stop.address && (
                                          <p className="tb-hier-stop-address">
                                            <MapPin size={12} aria-hidden="true" /> {stop.address}
                                          </p>
                                        )}
                                        {stop.description && <p className="tb-hier-stop-lib-desc">{stop.description}</p>}
                                        {stop.tripNote && <p className="tb-hier-stop-trip-note">📝 {stop.tripNote}</p>}
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          {mapPoints.length > 0 && (
            <aside className={`tb-public-map-col no-print ${mobilePane === 'list' ? 'is-mobile-hidden' : ''}`}>
              <div className="tb-public-map-card">
                <div ref={mapContainerRef} className="tb-public-leaflet" aria-label="Trip route map" />
              </div>
            </aside>
          )}
        </div>

        {/* Optional Sanitized Reservations Summary (when owner enabled include_reservations) */}
        {privacy?.includeReservations && reservations.length > 0 && (
          <section className="tb-public-extra-section">
            <h2 className="tb-public-section-title">
              <Ticket size={18} style={{ color: 'var(--accent-secondary)' }} aria-hidden="true" />
              Bookings Summary ({reservations.length})
            </h2>
            <p className="tb-public-privacy-note no-print">
              <ShieldCheck size={13} aria-hidden="true" /> Ticket attachments and booking confirmation codes are hidden for privacy.
            </p>
            <div className="tb-public-res-table-wrap">
              <table className="tb-public-res-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Booking</th>
                    <th>Date</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {reservations.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.type}</strong></td>
                      <td>{r.title}</td>
                      <td>{r.date ? formatAppDate(r.date) : '—'}</td>
                      <td>{r.summary || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Optional Trip Notes & Checklists (when owner enabled include_notes) */}
        {privacy?.includeNotes && sortedNotes.length > 0 && (
          <section className="tb-public-extra-section">
            <h2 className="tb-public-section-title">
              <FileText size={18} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
              Trip Notes &amp; Checklists ({sortedNotes.length})
            </h2>
            <div className="tb-trip-notes-grid">
              {sortedNotes.map((note) => {
                const isChecklist = hasChecklistItems(note.content);
                return (
                  <article key={note.id} className={`tb-trip-note-card${isChecklist ? ' is-checklist' : ''}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.92rem' }}>{note.title}</strong>
                      <span className="tb-public-note-cat">{note.category}</span>
                    </div>
                    {isChecklist ? (
                      <ChecklistRenderer note={note} content={note.content} readOnly={true} />
                    ) : (
                      <ExpandableNotes value={note.content} maxLines={6} surface="inline" ariaContext={note.title} />
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <footer className="tb-public-footer no-print">
          <span>Shared via <strong>TravelBuff</strong> · Privacy-sanitized read-only itinerary</span>
        </footer>
      </main>
    </div>
  );
}
