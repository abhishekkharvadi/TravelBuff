import { db, registerSyncTrigger, populateLocalDb } from './clientDb.js';

const WS_RECONNECT_BASE_MS = 500;
const WS_RECONNECT_MAX_MS = 15000;
const OFFLINE_GRACE_MS = 8000;
const CLIENT_PING_INTERVAL_MS = 45000;
const CLIENT_PONG_TIMEOUT_MS = 10000;
const SYNC_STATE_FALLBACK_MS = 1500;

let isSyncing = false;
let syncPending = false;
let pendingSyncRevision = null;
let syncStatusCallback = () => {};
let lastEmittedStatus = null;

let ws = null;
let reconnectTimer = null;
let offlineGraceTimer = null;
let clientPingTimer = null;
let clientPongTimeout = null;
let syncStateFallbackTimer = null;

let reconnectAttempts = 0;
let currentGetToken = null;
let lastSyncedRevision = null;
let latestServerRevision = null;
let isExplicitlyDisconnected = false;
let syncListenersBound = false;

function resolveActiveToken(explicitToken = null) {
  if (explicitToken) return explicitToken;
  if (currentGetToken) {
    const t = currentGetToken();
    if (t) return t;
  }
  return localStorage.getItem('tb_token') || sessionStorage.getItem('tb_session_token') || null;
}

function emitSyncStatus(status) {
  if (status === lastEmittedStatus) return;
  lastEmittedStatus = status;
  syncStatusCallback(status);
}

function clearOfflineGraceTimer() {
  if (offlineGraceTimer) {
    clearTimeout(offlineGraceTimer);
    offlineGraceTimer = null;
  }
}

function scheduleOfflineGrace() {
  if (offlineGraceTimer || lastEmittedStatus === 'offline') return;
  offlineGraceTimer = setTimeout(() => {
    offlineGraceTimer = null;
    if (!isExplicitlyDisconnected && (!ws || ws.readyState !== WebSocket.OPEN)) {
      emitSyncStatus('offline');
    }
  }, OFFLINE_GRACE_MS);
}

function clearClientHeartbeat() {
  if (clientPingTimer) {
    clearInterval(clientPingTimer);
    clientPingTimer = null;
  }
  if (clientPongTimeout) {
    clearTimeout(clientPongTimeout);
    clientPongTimeout = null;
  }
}

function clearSyncStateFallbackTimer() {
  if (syncStateFallbackTimer) {
    clearTimeout(syncStateFallbackTimer);
    syncStateFallbackTimer = null;
  }
}

function sendClientPing(timeoutMs = CLIENT_PONG_TIMEOUT_MS) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify({ type: 'PING' }));
    if (clientPongTimeout) {
      clearTimeout(clientPongTimeout);
    }
    clientPongTimeout = setTimeout(() => {
      clientPongTimeout = null;
      if (ws && ws.readyState === WebSocket.OPEN) {
        console.log('[WebSocket Sync] Heartbeat pong timeout; cycling socket silently...');
        ws.close();
      }
    }, timeoutMs);
  } catch (_) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.close();
    }
  }
}

function startClientHeartbeat() {
  clearClientHeartbeat();
  clientPingTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    sendClientPing(CLIENT_PONG_TIMEOUT_MS);
  }, CLIENT_PING_INTERVAL_MS);
}

export function handleResponseAuth(response) {
  if (!response || !response.headers) return null;
  const refreshedToken = response.headers.get('X-Refreshed-Token');
  if (refreshedToken) {
    console.log('[Auth] Received refreshed JWT token from server.');
    localStorage.setItem('tb_token', refreshedToken);
    window.dispatchEvent(new CustomEvent('tb_token_refreshed', { detail: { token: refreshedToken } }));
    return refreshedToken;
  }
  return null;
}

export function notifyAuthExpired() {
  clearOfflineGraceTimer();
  emitSyncStatus('auth_expired');
  window.dispatchEvent(new CustomEvent('tb_auth_expired'));
}

export function disconnectWebSocket() {
  isExplicitlyDisconnected = true;

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  clearOfflineGraceTimer();
  clearClientHeartbeat();
  clearSyncStateFallbackTimer();

  if (ws) {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    try {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'logout');
      }
    } catch (_) {}
    ws = null;
  }

  reconnectAttempts = 0;
  lastSyncedRevision = null;
  latestServerRevision = null;
  lastEmittedStatus = null;
  currentGetToken = null;
}

export function connectWebSocket(getToken) {
  if (getToken) {
    currentGetToken = getToken;
  }
  isExplicitlyDisconnected = false;

  const token = resolveActiveToken();
  if (!token) return;

  // Prevent multiple concurrent WebSocket connections
  if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) {
    return;
  }

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  clearSyncStateFallbackTimer();

  // Clean up any existing closed/closing socket reference
  if (ws) {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/api/ws?token=${encodeURIComponent(token)}`;

  try {
    ws = new WebSocket(wsUrl);
  } catch (err) {
    console.warn('[WebSocket Sync] Failed to initialize socket:', err);
    return;
  }

  const socketRef = ws;

  socketRef.onopen = () => {
    if (ws !== socketRef) return;
    reconnectAttempts = 0;
    clearOfflineGraceTimer();
    startClientHeartbeat();

    // Wait briefly for server SYNC_STATE revision; fall back to full sync for older servers
    clearSyncStateFallbackTimer();
    syncStateFallbackTimer = setTimeout(async () => {
      syncStateFallbackTimer = null;
      if (ws !== socketRef || socketRef.readyState !== WebSocket.OPEN) return;
      try {
        await performSync(resolveActiveToken());
      } catch (err) {
        if (err?.message === 'AUTH_EXPIRED') {
          notifyAuthExpired();
        } else {
          console.error('[WebSocket Sync] Initial sync failed:', err);
          emitSyncStatus('error');
        }
      }
    }, SYNC_STATE_FALLBACK_MS);
  };

  socketRef.onmessage = async (event) => {
    if (ws !== socketRef) return;

    // Any inbound frame confirms the socket is healthy
    if (clientPongTimeout) {
      clearTimeout(clientPongTimeout);
      clientPongTimeout = null;
    }

    try {
      const message = JSON.parse(event.data);
      if (message.type === 'PONG') {
        return;
      }

      if (message.type === 'SYNC_STATE') {
        clearSyncStateFallbackTimer();
        const serverRev = message.revision || null;
        if (serverRev) {
          latestServerRevision = serverRev;
        }
        const pendingCount = await db.sync_queue.count();
        if (
          lastSyncedRevision !== null &&
          serverRev !== null &&
          serverRev === lastSyncedRevision &&
          pendingCount === 0
        ) {
          emitSyncStatus('synced');
          console.log('[WebSocket Sync] Reconnected silently (already up to date).');
          return;
        }
        console.log('[WebSocket Sync] Connected. Flushing offline queue and syncing state...');
        await performSync(resolveActiveToken(), serverRev);
        return;
      }

      if (message.type === 'SYNC_REQUIRED') {
        console.log('[WebSocket Sync] Database update notification received. Refreshing...');
        const rev = message.revision || latestServerRevision;
        if (message.revision) {
          latestServerRevision = message.revision;
        }
        // performSync drains offline queue and executes a single deduplicated populateLocalDb pull
        await performSync(resolveActiveToken(), rev);
        return;
      }

      if (message.type === 'OWNTRACKS_PING_RECEIVED') {
        window.dispatchEvent(new CustomEvent('owntracks_ping_received', { detail: message.data }));
      }
    } catch (err) {
      if (err?.message === 'AUTH_EXPIRED') {
        notifyAuthExpired();
      } else {
        console.error('[WebSocket Sync] Error handling message:', err);
      }
    }
  };

  socketRef.onclose = (event) => {
    if (ws !== socketRef) return;
    ws = null;
    clearClientHeartbeat();
    clearSyncStateFallbackTimer();

    if (isExplicitlyDisconnected) {
      return;
    }

    if (event.code === 1008 || event.code === 4401 || event.code === 4403) {
      console.warn('[WebSocket Sync] Connection rejected due to authentication failure.');
      notifyAuthExpired();
      return;
    }

    if (!isOnline()) {
      clearOfflineGraceTimer();
      emitSyncStatus('offline');
    } else {
      // Hold calm 'synced' UI during brief background reconnects; mark offline only if grace expires
      scheduleOfflineGrace();
    }

    const expDelay = Math.min(WS_RECONNECT_MAX_MS, WS_RECONNECT_BASE_MS * Math.pow(2, reconnectAttempts));
    const jitteredDelay = Math.round(expDelay * (0.8 + Math.random() * 0.4));
    reconnectAttempts += 1;

    console.log(`[WebSocket Sync] Closed. Reconnecting silently in ${jitteredDelay}ms...`);
    reconnectTimer = setTimeout(() => connectWebSocket(currentGetToken), jitteredDelay);
  };

  socketRef.onerror = (err) => {
    if (ws !== socketRef) return;
    console.warn('[WebSocket Sync] Connection note (server offline/reconnecting):', err);
    if (socketRef.readyState === WebSocket.OPEN || socketRef.readyState === WebSocket.CONNECTING) {
      socketRef.close();
    }
  };
}

export function registerSyncStatusListener(callback) {
  syncStatusCallback = callback || (() => {});
  if (lastEmittedStatus) {
    syncStatusCallback(lastEmittedStatus);
  }
}

// Check network status
export function isOnline() {
  return navigator.onLine;
}

// Perform Sync
export async function performSync(token, targetRevision = null) {
  const activeToken = resolveActiveToken(token);
  if (!activeToken) {
    clearOfflineGraceTimer();
    emitSyncStatus('offline');
    return;
  }

  if (isSyncing) {
    syncPending = true;
    if (targetRevision || latestServerRevision) {
      pendingSyncRevision = targetRevision || latestServerRevision;
    }
    return;
  }

  if (!isOnline()) {
    clearOfflineGraceTimer();
    emitSyncStatus('offline');
    return;
  }

  const revAtStart = targetRevision || latestServerRevision;
  isSyncing = true;
  emitSyncStatus('syncing');

  try {
    let syncFailed = false;
    while (true) {
      syncPending = false;
      const queue = await db.sync_queue.orderBy('timestamp').toArray();
      if (queue.length === 0) {
        break;
      }

      // Send to /api/sync
      const response = await fetch('/api/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${activeToken}`
        },
        body: JSON.stringify({ actions: queue })
      });

      handleResponseAuth(response);

      if (response.ok) {
        // Clear synced items from queue
        const ids = queue.map(q => q.id);
        await db.sync_queue.bulkDelete(ids);
        console.log(`[PWA Sync] Successfully synchronized ${queue.length} offline actions.`);
      } else if (response.status === 401 || response.status === 403) {
        notifyAuthExpired();
        console.warn('[PWA Sync] Authentication expired or rejected during synchronization.');
        syncFailed = true;
        break;
      } else {
        emitSyncStatus('error');
        const errText = await response.text().catch(() => '');
        console.error('[PWA Sync] Sync failed with status code:', response.status, 'Details:', errText);
        syncFailed = true;
        break;
      }
    }

    if (syncFailed) return;

    // Pull fresh data from server once queue is drained
    await populateLocalDb(activeToken);
    if (revAtStart && (!latestServerRevision || latestServerRevision === revAtStart)) {
      lastSyncedRevision = revAtStart;
    }
    clearOfflineGraceTimer();
    emitSyncStatus('synced');
  } catch (err) {
    if (err?.message === 'AUTH_EXPIRED') {
      notifyAuthExpired();
    } else {
      clearOfflineGraceTimer();
      emitSyncStatus('offline');
      console.warn('[PWA Sync] Server unreachable (offline). Changes remain safely stored locally:', err.message || err);
    }
  } finally {
    isSyncing = false;
    if (syncPending) {
      const nextRev = pendingSyncRevision;
      pendingSyncRevision = null;
      performSync(resolveActiveToken(), nextRev);
    }
  }
}

// Bind to browser online events (idempotent)
export function initSyncManager(getToken) {
  currentGetToken = getToken;
  isExplicitlyDisconnected = false;

  // Establish WebSocket connection
  connectWebSocket(getToken);

  if (!syncListenersBound) {
    syncListenersBound = true;

    // Bind online event listener
    window.addEventListener('online', async () => {
      if (isExplicitlyDisconnected) return;
      console.log('[PWA Sync] Device is online. Attempting synchronization...');
      reconnectAttempts = 0;
      const activeToken = resolveActiveToken();
      if (!activeToken) return;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        connectWebSocket(currentGetToken);
      } else {
        await performSync(activeToken);
      }
    });

    window.addEventListener('offline', () => {
      if (isExplicitlyDisconnected) return;
      console.log('[PWA Sync] Device is offline.');
      clearOfflineGraceTimer();
      emitSyncStatus('offline');
    });

    // Re-establish socket and verify liveness on app resume / tab visibility focus
    window.addEventListener('visibilitychange', async () => {
      if (isExplicitlyDisconnected || document.visibilityState !== 'visible') return;
      const activeToken = resolveActiveToken();
      if (!activeToken) return;

      if (!ws || ws.readyState !== WebSocket.OPEN) {
        console.log('[PWA Sync] App became visible. Re-establishing WebSocket connection...');
        reconnectAttempts = 0;
        connectWebSocket(currentGetToken);
        return;
      }

      // Probe socket liveness cleanly (catches half-open sockets after device sleep)
      sendClientPing(5000);
      try {
        const pendingCount = await db.sync_queue.count();
        if (pendingCount > 0) {
          await performSync(activeToken);
        }
      } catch (_) {}
    });

    // Reconnect / resync cleanly on token refresh without flashing offline
    window.addEventListener('tb_token_refreshed', (e) => {
      if (isExplicitlyDisconnected) return;
      const refreshedToken = e.detail?.token;
      if (refreshedToken) {
        currentGetToken = () => refreshedToken;
        lastSyncedRevision = null;
        if (ws) {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onclose = null;
          ws.onerror = null;
          try {
            ws.close(1000, 'token_refreshed');
          } catch (_) {}
          ws = null;
        }
        clearClientHeartbeat();
        clearSyncStateFallbackTimer();
        connectWebSocket(() => refreshedToken);
        performSync(refreshedToken);
      }
    });
  }

  // Bind trigger hook from clientDb
  registerSyncTrigger(() => {
    performSync(resolveActiveToken());
  });

  // Initial fallback sync only if WebSocket has not already connected and triggered sync
  setTimeout(() => {
    if (!isExplicitlyDisconnected && (!ws || ws.readyState !== WebSocket.OPEN) && lastSyncedRevision === null) {
      performSync(resolveActiveToken());
    }
  }, 1500);
}
