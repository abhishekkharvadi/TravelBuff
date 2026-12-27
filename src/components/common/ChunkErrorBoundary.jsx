import React from 'react';
import { CloudOff, Compass, RefreshCw } from 'lucide-react';

const CHUNK_RELOAD_KEY = 'tb_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 30000;

function isChunkLoadError(err) {
  const msg = String(err?.message || err || '');
  const name = String(err?.name || '');
  return (
    name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg)
  );
}

/**
 * Calm theme-aware route loading skeleton for <Suspense> transitions (v8.2.0).
 */
export function RouteSkeleton() {
  return (
    <div className="tb-route-skeleton" role="status" aria-label="Loading view">
      <div className="tb-skeleton-bar is-title" />
      <div className="tb-skeleton-bar is-subtitle" />
      <div className="tb-skeleton-grid">
        <div className="tb-skeleton-card" />
        <div className="tb-skeleton-card" />
        <div className="tb-skeleton-card" />
      </div>
    </div>
  );
}

/**
 * Resilient Error Boundary for React.lazy() route chunks (v8.2.0).
 * - Offline uncached route: never loops; renders calm "Not Cached Offline" card with 1-click Open Trip Mode.
 * - Online stale chunk after server upgrade: safely reloads once (30s sessionStorage guard),
 *   falling back to a manual Reload button.
 */
export default class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      isChunkError: false,
      isOffline: false
    };
  }

  static getDerivedStateFromError(error) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
      isOffline: offline
    };
  }

  componentDidCatch(error) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!offline && isChunkLoadError(error)) {
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
        const now = Date.now();
        if (!lastReload || now - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          window.location.reload();
        }
      } catch (_) {}
    }
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false, isOffline: false });
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { isOffline, isChunkError } = this.state;
    const { onOpenTripMode } = this.props;

    return (
      <div className="tb-chunk-fallback-wrap">
        <div className="tb-chunk-fallback-card" role="alert">
          <div className="tb-chunk-fallback-icon" aria-hidden="true">
            {isOffline ? <CloudOff size={28} /> : <RefreshCw size={28} />}
          </div>
          <h2>
            {isOffline
              ? "This section isn't cached offline yet"
              : isChunkError
              ? 'TravelBuff was updated'
              : 'Something went wrong loading this view'}
          </h2>
          <p>
            {isOffline
              ? 'Library, Atlas, and Settings require a server connection, but your active journey is pre-cached and ready in Trip Mode.'
              : isChunkError
              ? 'A newer version of TravelBuff is available on your server. Reload to fetch the latest bundle.'
              : 'Try reloading this view, or switch to Trip Mode to view your cached journey.'}
          </p>
          <div className="tb-chunk-fallback-actions">
            {isOffline && onOpenTripMode && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '7px' }}
                onClick={() => {
                  this.setState({ hasError: false, isChunkError: false, isOffline: false });
                  onOpenTripMode();
                }}
              >
                <Compass size={16} aria-hidden="true" />
                <span>Open Trip Mode</span>
              </button>
            )}
            <button
              type="button"
              className={isOffline ? 'btn btn-secondary' : 'btn btn-primary'}
              style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '7px' }}
              onClick={() => window.location.reload()}
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>{isOffline ? 'Retry Connection' : 'Reload TravelBuff'}</span>
            </button>
            {!isOffline && onOpenTripMode && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '7px' }}
                onClick={() => {
                  this.setState({ hasError: false, isChunkError: false, isOffline: false });
                  onOpenTripMode();
                }}
              >
                <Compass size={15} aria-hidden="true" />
                <span>Open Trip Mode</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
