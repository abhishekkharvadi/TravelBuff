import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudDownload,
  Compass,
  RefreshCw,
  X
} from 'lucide-react';
import MapView from './MapView.jsx';
import { formatAppDateTime, getSavedDateFormat, getSavedTimeFormat } from '../utils/dateFormatter.js';

export default function GlobalTravelFootprintModal({
  footprintData,
  loading,
  token = '',
  onFootprintUpdated,
  onClose
}) {
  const [localData, setLocalData] = useState(footprintData || null);
  const [syncRange, setSyncRange] = useState('latest'); // 'latest' | '7d' | '30d' | '90d' | 'all'
  const [isPulling, setIsPulling] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState(null); // { type: 'success' | 'info' | 'error', text: string }

  useEffect(() => {
    setLocalData(footprintData || null);
  }, [footprintData]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeData = localData || footprintData || {};
  const points = activeData.points || [];
  const stats = activeData.stats || {};
  const owntracksMeta = activeData.owntracks || {};
  const recorderConfigured = Boolean(owntracksMeta.recorderConfigured);
  const dateFormat = getSavedDateFormat();
  const timeFormat = getSavedTimeFormat();

  const resolveAuthToken = () => {
    if (token) return token;
    try {
      return localStorage.getItem('tb_token') || localStorage.getItem('token') || '';
    } catch (_) {
      return '';
    }
  };

  const handlePullLatest = async (overrideRange = null) => {
    if (isPulling || loading) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncFeedback({
        type: 'error',
        text: 'Offline — connect to your TravelBuff server to pull the latest OwnTracks data.'
      });
      return;
    }

    const authToken = resolveAuthToken();
    const headers = authToken
      ? { Authorization: `Bearer ${authToken}` }
      : {};
    const chosenRange = overrideRange || syncRange;
    const prevTotal = Number(activeData.totalPoints) || 0;

    setIsPulling(true);
    setSyncFeedback(null);

    try {
      let syncMessage = '';
      let insertedCount = 0;

      if (recorderConfigured) {
        const payload = chosenRange === 'latest'
          ? { mode: 'latest' }
          : { range: chosenRange };

        const syncRes = await fetch('/api/owntracks/recorder/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...headers
          },
          body: JSON.stringify(payload)
        });
        const syncJson = await syncRes.json().catch(() => ({}));
        if (!syncRes.ok || !syncJson.success) {
          throw new Error(syncJson.error || `Failed to pull from OwnTracks Recorder (HTTP ${syncRes.status}).`);
        }
        insertedCount = Number(syncJson.insertedCount) || 0;
        syncMessage = syncJson.message || (
          insertedCount > 0
            ? `Synced ${insertedCount} new location points from OwnTracks Recorder.`
            : 'Already up to date — no new location points found.'
        );
      }

      const fpRes = await fetch('/api/owntracks/footprint', { headers });
      const fpJson = await fpRes.json().catch(() => ({}));
      if (!fpRes.ok) {
        throw new Error(fpJson.error || `Failed to refresh Travel Footprint (HTTP ${fpRes.status}).`);
      }

      setLocalData(fpJson);
      if (typeof onFootprintUpdated === 'function') {
        onFootprintUpdated(fpJson);
      }

      if (recorderConfigured) {
        setSyncFeedback({
          type: insertedCount > 0 ? 'success' : 'info',
          text: syncMessage
        });
      } else {
        const newTotal = Number(fpJson.totalPoints) || 0;
        const delta = Math.max(0, newTotal - prevTotal);
        setSyncFeedback({
          type: delta > 0 ? 'success' : 'info',
          text: delta > 0
            ? `Refreshed — loaded ${delta} new OwnTracks ${delta === 1 ? 'point' : 'points'} (${newTotal.toLocaleString()} total).`
            : `Already up to date (${newTotal.toLocaleString()} ${newTotal === 1 ? 'point' : 'points'} logged).`
        });
      }
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        text: err?.message || 'Unable to pull latest OwnTracks data. Check your server connection.'
      });
    } finally {
      setIsPulling(false);
    }
  };

  const pullButtonLabel = isPulling
    ? 'Pulling...'
    : recorderConfigured
      ? (syncRange === 'latest' ? 'Pull Latest' : 'Pull Data')
      : 'Refresh';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="My Travel Footprint"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(8px)',
        zIndex: 2000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div style={{
        background: 'var(--bg-surface-elevated, #1a1a24)',
        border: '1px solid var(--border-glass)',
        borderRadius: '16px',
        width: '100%',
        maxWidth: '1050px',
        height: '85vh',
        maxHeight: '820px',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: '0 24px 48px rgba(0,0,0,0.5)'
      }}>
        {/* Header */}
        <div style={{
          padding: '14px 18px',
          borderBottom: '1px solid var(--border-glass)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          background: 'var(--bg-surface)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <Compass size={22} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-primary)' }}>My Travel Footprint</h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'block' }}>
                Worldwide GPS travel history recorded with OwnTracks
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {!loading && recorderConfigured && (
              <select
                className="form-control"
                aria-label="OwnTracks pull range"
                value={syncRange}
                disabled={isPulling}
                onChange={(e) => setSyncRange(e.target.value)}
                style={{
                  width: 'auto',
                  minWidth: '112px',
                  height: '32px',
                  padding: '3px 8px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  borderRadius: '8px'
                }}
              >
                <option value="latest">{points.length > 0 ? 'Since Last' : 'Latest (30d)'}</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="all">All history</option>
              </select>
            )}

            {!loading && (
              <button
                type="button"
                className={recorderConfigured ? 'btn btn-primary' : 'btn btn-secondary'}
                onClick={() => handlePullLatest()}
                disabled={isPulling}
                title={
                  recorderConfigured
                    ? 'Pull the latest GPS coordinates from your configured OwnTracks Recorder'
                    : 'Reload the latest received OwnTracks webhook coordinates'
                }
                style={{
                  width: 'auto',
                  height: '32px',
                  padding: '4px 12px',
                  fontSize: '0.77rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  borderRadius: '8px',
                  whiteSpace: 'nowrap'
                }}
              >
                {isPulling ? (
                  <RefreshCw size={14} className="sync-spinner" aria-hidden="true" />
                ) : recorderConfigured ? (
                  <CloudDownload size={14} aria-hidden="true" />
                ) : (
                  <RefreshCw size={14} aria-hidden="true" />
                )}
                <span>{pullButtonLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '4px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              aria-label="Close modal"
              title="Close modal"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Telemetry Stats Bar */}
        <div style={{
          padding: '10px 18px',
          background: 'rgba(255, 255, 255, 0.02)',
          borderBottom: '1px solid var(--border-glass)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '8px 12px'
        }}>
          <div>
            <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Total Tracked Distance</span>
            <strong style={{ fontSize: '1.15rem', color: 'var(--accent-secondary)' }}>
              {stats.totalDistanceKm !== undefined ? `${stats.totalDistanceKm} km` : '0 km'}
            </strong>
          </div>
          <div>
            <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Active Travel Days</span>
            <strong style={{ fontSize: '1.15rem', color: 'var(--text-primary)' }}>
              {stats.activeDays || 0} days
            </strong>
          </div>
          <div>
            <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Coordinates Logged</span>
            <strong style={{ fontSize: '1.15rem', color: 'var(--text-primary)' }}>
              {activeData.totalPoints || 0}
            </strong>
          </div>
          <div>
            <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Earliest Tracked</span>
            <strong style={{ fontSize: '0.82rem', color: 'var(--text-primary)', display: 'block', marginTop: '4px' }}>
              {stats.earliestTimestamp ? formatAppDateTime(stats.earliestTimestamp) : 'N/A'}
            </strong>
          </div>
          <div>
            <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Latest Tracked</span>
            <strong style={{ fontSize: '0.82rem', color: 'var(--text-primary)', display: 'block', marginTop: '4px' }}>
              {stats.latestTimestamp ? formatAppDateTime(stats.latestTimestamp) : 'N/A'}
            </strong>
          </div>
        </div>

        {/* Inline Sync Outcome / Error Banner */}
        {syncFeedback && (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '8px 18px',
              borderBottom: '1px solid var(--border-glass)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              fontSize: '0.78rem',
              fontWeight: 600,
              background: syncFeedback.type === 'error'
                ? 'rgba(239, 68, 68, 0.12)'
                : syncFeedback.type === 'success'
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'rgba(139, 92, 246, 0.1)',
              color: syncFeedback.type === 'error'
                ? 'var(--accent-red-text, #ef4444)'
                : syncFeedback.type === 'success'
                  ? 'var(--accent-emerald-text, #10b981)'
                  : 'var(--text-primary)'
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
              {syncFeedback.type === 'error' ? (
                <AlertCircle size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={15} style={{ flexShrink: 0, color: '#10b981' }} aria-hidden="true" />
              )}
              <span>{syncFeedback.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setSyncFeedback(null)}
              aria-label="Dismiss sync status"
              style={{
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
                padding: '2px',
                display: 'inline-flex',
                alignItems: 'center'
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Map Body */}
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          {loading ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
              <RefreshCw size={20} className="sync-spinner" aria-hidden="true" />
              <span>Mapping your travel footprint...</span>
            </div>
          ) : points.length === 0 ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '30px', textAlign: 'center', color: 'var(--text-secondary)', gap: '10px' }}>
              <Compass size={36} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <strong style={{ color: 'var(--text-primary)' }}>No GPS footprint recorded yet</strong>
              <p style={{ fontSize: '0.82rem', maxWidth: '420px', margin: 0 }}>
                {recorderConfigured
                  ? 'Your OwnTracks Recorder is connected. Pull your latest location history now to map your global trails.'
                  : 'As you travel with the OwnTracks mobile app or configure OwnTracks Recorder in Settings, your global travel trails will appear across this map.'}
              </p>
              {recorderConfigured && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isPulling}
                  onClick={() => handlePullLatest()}
                  style={{
                    width: 'auto',
                    padding: '7px 16px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    marginTop: '4px'
                  }}
                >
                  {isPulling ? (
                    <RefreshCw size={15} className="sync-spinner" aria-hidden="true" />
                  ) : (
                    <CloudDownload size={15} aria-hidden="true" />
                  )}
                  <span>{isPulling ? 'Pulling from OwnTracks...' : 'Pull from OwnTracks Recorder'}</span>
                </button>
              )}
            </div>
          ) : (
            <div style={{ width: '100%', height: '100%' }}>
              <MapView points={[]} gpsTrackPoints={points} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '10px 18px',
          borderTop: '1px solid var(--border-glass)',
          background: 'var(--bg-surface)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Showing global breadcrumbs trail ({points.length} points)
            </span>
            <span style={{
              fontSize: '0.7rem',
              color: 'var(--text-muted)',
              background: 'rgba(148, 163, 184, 0.08)',
              padding: '2px 7px',
              borderRadius: '6px',
              border: '1px solid var(--border-glass)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <Clock size={11} aria-hidden="true" /> {dateFormat} ({timeFormat})
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            style={{ width: 'auto', fontSize: '0.8rem', padding: '5px 16px' }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
