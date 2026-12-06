import React from 'react';
import { AlertTriangle, Map, Navigation, RefreshCw } from 'lucide-react';
import MapView from '../MapView.jsx';
import { getDayColor } from '../../utils/dayColors.js';

/**
 * Tab 5: Full-Width Trip Map & Dual Telemetry Route Tracking.
 * Mounts MapView only when active to avoid duplicate hidden map instances.
 */
export default function TripMapTab({
  isActiveTab = false,
  itineraryDays = [],
  selectedMapDay,
  setSelectedMapDay,
  totalPlannedRouteDistanceKm = 0,
  tripGpsDistanceData,
  loadingGpsDistance = false,
  showGpsTrail = false,
  onToggleGpsTrail,
  loadingGpsTrail = false,
  gpsTrackPoints = [],
  gpsTrailNotice = '',
  onDismissGpsNotice,
  gpsOffRouteStatus,
  mapPoints = []
}) {
  const actualGpsKm = tripGpsDistanceData?.totalKm !== undefined
    ? Number(Number(tripGpsDistanceData.totalKm).toFixed(2))
    : 0;

  return (
    <div className="trip-tab-panel-inner">
      <div
        id="trip-section-map"
        className="no-print"
        style={{
          background: 'var(--bg-surface-elevated)',
          padding: '22px',
          borderRadius: '14px',
          border: '1px solid var(--border-glass)'
        }}
      >
        {/* Header & GPS Toggle */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Map size={20} style={{ color: 'var(--accent-secondary)' }} aria-hidden="true" />
              Trip Map & Route Tracking
            </h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Interactive route map comparing planned daily itinerary stops and OwnTracks GPS breadcrumbs
            </span>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={onToggleGpsTrail}
            style={{
              width: 'auto',
              padding: '6px 13px',
              fontSize: '0.79rem',
              margin: 0,
              background: showGpsTrail ? 'rgba(6, 182, 212, 0.2)' : undefined,
              borderColor: showGpsTrail ? '#06b6d4' : undefined,
              color: showGpsTrail ? '#06b6d4' : undefined,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
            title="Toggle OwnTracks GPS breadcrumbs trail"
          >
            {loadingGpsTrail ? <RefreshCw size={13} className="sync-spinner" /> : <Navigation size={13} />}
            <span>{showGpsTrail ? 'Hide GPS Trail' : 'Show GPS Trail'}</span>
          </button>
        </div>

        {/* Distance Telemetry Stat Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '12px',
          marginBottom: '16px'
        }}>
          <div style={{
            padding: '12px 16px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-glass)',
            borderRadius: '10px'
          }}>
            <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 700, display: 'block' }}>
              🚗 Planned Route Distance
            </span>
            <strong style={{ fontSize: '1.25rem', color: 'var(--text-primary)', marginTop: '2px', display: 'block' }}>
              {totalPlannedRouteDistanceKm} km
            </strong>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {selectedMapDay ? 'Scheduled legs for selected day' : 'Sum of scheduled daily routes & stays'}
            </span>
          </div>

          <div style={{
            padding: '12px 16px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-glass)',
            borderRadius: '10px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 700 }}>
                📍 Actual GPS Traveled
              </span>
              {loadingGpsDistance && <RefreshCw size={12} className="sync-spinner" />}
            </div>
            <strong style={{ fontSize: '1.25rem', color: '#06b6d4', marginTop: '2px', display: 'block' }}>
              {tripGpsDistanceData?.totalKm !== undefined
                ? `${actualGpsKm} km`
                : (loadingGpsDistance ? 'Calculating...' : '0 km')}
            </strong>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Recorded by OwnTracks during trip dates
            </span>
          </div>

          {totalPlannedRouteDistanceKm > 0 && actualGpsKm > 0 && !selectedMapDay && (
            <div style={{
              padding: '12px 16px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-glass)',
              borderRadius: '10px'
            }}>
              <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 700, display: 'block' }}>
                📊 Traveled vs Planned Variance
              </span>
              {(() => {
                const diff = Math.round((actualGpsKm - totalPlannedRouteDistanceKm) * 100) / 100;
                const pct = Math.round((diff / totalPlannedRouteDistanceKm) * 100);
                const isMore = diff >= 0;
                return (
                  <>
                    <strong style={{ fontSize: '1.25rem', color: isMore ? '#f59e0b' : '#10b981', marginTop: '2px', display: 'block' }}>
                      {isMore ? `+${diff} km` : `${diff} km`} ({isMore ? `+${pct}%` : `${pct}%`})
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {isMore ? 'Traveled more than planned itinerary' : 'Traveled within planned itinerary'}
                    </span>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Day Filter Chips */}
        {itineraryDays.length > 1 && (
          <div className="trip-day-chip-strip" style={{ marginBottom: '12px' }}>
            <button
              type="button"
              className="trip-day-chip"
              onClick={() => setSelectedMapDay(null)}
              style={!selectedMapDay ? {
                background: 'rgba(59, 130, 246, 0.22)',
                borderColor: '#3b82f6',
                color: '#3b82f6'
              } : undefined}
            >
              All Days
            </button>
            {itineraryDays.map((day, dIdx) => {
              const dColor = getDayColor(dIdx);
              const isDaySelected = selectedMapDay === day.date;
              return (
                <button
                  key={day.date}
                  type="button"
                  className="trip-day-chip"
                  onClick={() => setSelectedMapDay(prev => prev === day.date ? null : day.date)}
                  style={isDaySelected ? {
                    background: `${dColor}28`,
                    borderColor: dColor,
                    color: dColor
                  } : undefined}
                >
                  Day {dIdx + 1}
                </button>
              );
            })}
          </div>
        )}

        {/* Empty GPS Logs Feedback Banner */}
        {showGpsTrail && gpsTrailNotice && (
          <div style={{
            marginBottom: '12px',
            padding: '10px 14px',
            borderRadius: '8px',
            background: 'rgba(6, 182, 212, 0.1)',
            border: '1px solid rgba(6, 182, 212, 0.3)',
            color: '#06b6d4',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px'
          }}>
            <span>ℹ️ {gpsTrailNotice}</span>
            <button
              type="button"
              onClick={onDismissGpsNotice}
              style={{ background: 'none', border: 'none', color: '#06b6d4', cursor: 'pointer', padding: '2px 6px', fontSize: '0.85rem' }}
              title="Dismiss notice"
              aria-label="Dismiss GPS notice"
            >
              ✕
            </button>
          </div>
        )}

        {/* Off-Route GPS Feedback Banner */}
        {showGpsTrail && gpsOffRouteStatus?.isOffRoute && (
          <div style={{
            marginBottom: '12px',
            padding: '8px 14px',
            borderRadius: '8px',
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#f59e0b',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, color: '#f59e0b' }} aria-hidden="true" />
            <span>GPS Trail Off-Route.</span>
          </div>
        )}

        {/* Spacious Full Map Viewport */}
        <div style={{
          height: '520px',
          borderRadius: '12px',
          overflow: 'hidden',
          position: 'relative',
          border: '1px solid var(--border-glass)',
          isolation: 'isolate'
        }}>
          {isActiveTab && (
            <MapView
              points={mapPoints}
              drawLine={true}
              isVisible={isActiveTab}
              gpsTrackPoints={showGpsTrail ? gpsTrackPoints : []}
              cameraMode="auto"
            />
          )}
        </div>
      </div>
    </div>
  );
}
