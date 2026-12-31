import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  EyeOff,
  RotateCcw,
  X
} from 'lucide-react';
import {
  SNOOZE_PRESETS,
  ignoreAttentionItem,
  restoreAllAttentionItems,
  restoreAttentionItem,
  snoozeAttentionItem
} from '../../utils/homeActionService.js';
import { formatAppDate } from '../../utils/dateFormatter.js';

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'owntracks_checkin', label: 'Check-Ins' },
  { id: 'overdue_trip', label: 'Overdue Trips' },
  { id: 'trip_gap', label: 'Trip Gaps' },
  { id: 'ai_review', label: 'Imports' }
];

function getItemFilterBucket(item) {
  if (!item?.kind) return 'trip_gap';
  if (item.kind === 'owntracks_checkin') return 'owntracks_checkin';
  if (item.kind === 'overdue_trip') return 'overdue_trip';
  if (item.kind === 'ai_review') return 'ai_review';
  return 'trip_gap';
}

/**
 * Full-View Notifications Modal (TravelBuff v8.3.0 — Fix 1).
 * Uses native modal `<dialog closedby="any">` opened via `showModal()` (Modern Web Guidance)
 * with Safari pointerdown+pointerup light-dismiss fallback, full unwrapped text,
 * category filter pills, inline snooze/ignore, and Snoozed & Ignored restore.
 */
export default function NotificationsModal({
  isOpen,
  onClose,
  activeItems = [],
  hiddenItems = [],
  userId = null,
  token = null,
  onMarkCheckinVisited,
  onMarkTripCompleted,
  onOpenTripTab,
  onOpenAiReview
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [activeFilter, setActiveFilter] = useState('all');
  const [snoozeOpenId, setSnoozeOpenId] = useState(null);
  const [showHidden, setShowHidden] = useState(false);
  const [busyKey, setBusyKey] = useState(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch (_) {
          // Ignore if already open
        }
      }
      setActiveFilter('all');
      setSnoozeOpenId(null);
      setShowHidden(activeItems.length === 0 && hiddenItems.length > 0);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, activeItems.length, hiddenItems.length]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleNativeClose = () => {
      if (isOpen) onClose?.();
    };
    dialog.addEventListener('close', handleNativeClose);
    return () => dialog.removeEventListener('close', handleNativeClose);
  }, [isOpen, onClose]);

  // Safari fallback for <dialog closedby="any"> using pointerdown + pointerup outside rect
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return undefined;
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return undefined;
    }

    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [isOpen]);

  const bucketCounts = useMemo(() => {
    const counts = { all: activeItems.length };
    for (const item of activeItems) {
      const b = getItemFilterBucket(item);
      counts[b] = (counts[b] || 0) + 1;
    }
    return counts;
  }, [activeItems]);

  const visibleFilters = useMemo(
    () => CATEGORY_FILTERS.filter((f) => f.id === 'all' || (bucketCounts[f.id] || 0) > 0),
    [bucketCounts]
  );

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return activeItems;
    return activeItems.filter((item) => getItemFilterBucket(item) === activeFilter);
  }, [activeItems, activeFilter]);

  const handleCloseClick = () => {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    } else {
      onClose?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="tb-notif-modal"
      closedby="any"
      aria-labelledby={titleId}
    >
      <div className="tb-notif-modal-header">
        <div className="tb-notif-modal-title-wrap">
          <Bell size={18} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
          <h2 id={titleId} className="tb-notif-modal-title">All Notifications</h2>
          {activeItems.length > 0 ? (
            <span className="tb-attention-count-pill">{activeItems.length}</span>
          ) : (
            <span className="tb-attention-all-clear">
              <CheckCircle2 size={14} aria-hidden="true" /> All clear
            </span>
          )}
        </div>
        <button
          type="button"
          className="tb-notif-modal-close"
          onClick={handleCloseClick}
          aria-label="Close notifications"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {visibleFilters.length > 1 && (
        <div className="tb-notif-modal-filters" role="tablist" aria-label="Filter notifications by category">
          {visibleFilters.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === f.id}
              className={`tb-notif-filter-chip ${activeFilter === f.id ? 'is-active' : ''}`}
              onClick={() => setActiveFilter(f.id)}
            >
              <span>{f.label}</span>
              <span className="tb-notif-filter-count">{bucketCounts[f.id] || 0}</span>
            </button>
          ))}
        </div>
      )}

      <div className="tb-notif-modal-body">
        {filteredItems.length > 0 ? (
          <div className="tb-attention-list">
            {filteredItems.map((item) => {
              const snoozeOpen = snoozeOpenId === item.id;
              return (
                <div key={item.id} className="tb-attention-item-wrap">
                  <div className="tb-attention-row">
                    <div className="tb-attention-row-main">
                      <span className={`tb-attention-dot is-${item.tone || 'violet'}`} aria-hidden="true" />
                      <div className="tb-attention-body">
                        <strong>{item.title}</strong>
                        {item.subtitle && <span>{item.subtitle}</span>}
                      </div>
                    </div>

                    <div className="tb-attention-actions">
                      {item.kind === 'owntracks_checkin' ? (
                        <button
                          type="button"
                          className="tb-attention-cta is-emerald"
                          disabled={busyKey === `checkin:${item.placeId}`}
                          onClick={async () => {
                            setBusyKey(`checkin:${item.placeId}`);
                            try {
                              await onMarkCheckinVisited?.(item);
                            } finally {
                              setBusyKey(null);
                            }
                          }}
                        >
                          <Check size={12} aria-hidden="true" />
                          <span>{busyKey === `checkin:${item.placeId}` ? 'Saving...' : 'Mark Visited'}</span>
                        </button>
                      ) : item.kind === 'overdue_trip' ? (
                        <button
                          type="button"
                          className="tb-attention-cta is-emerald"
                          disabled={busyKey === `trip:${item.tripId}`}
                          onClick={async () => {
                            setBusyKey(`trip:${item.tripId}`);
                            try {
                              await onMarkTripCompleted?.(item.tripId);
                            } finally {
                              setBusyKey(null);
                            }
                          }}
                        >
                          <Check size={12} aria-hidden="true" />
                          <span>{busyKey === `trip:${item.tripId}` ? 'Saving...' : 'Mark Completed'}</span>
                        </button>
                      ) : item.kind === 'ai_review' ? (
                        <button
                          type="button"
                          className="tb-attention-cta"
                          onClick={() => {
                            handleCloseClick();
                            onOpenAiReview?.();
                          }}
                        >
                          <span>{item.actionLabel || 'Review'} →</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="tb-attention-cta"
                          onClick={() => {
                            handleCloseClick();
                            onOpenTripTab?.(item.tripId, item.targetTab || 'itinerary');
                          }}
                        >
                          <span>{item.actionLabel || 'Open'} →</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className={`tb-attention-icon-btn ${snoozeOpen ? 'is-active' : ''}`}
                        title="Remind later"
                        aria-label={`Remind later: ${item.title}`}
                        aria-expanded={snoozeOpen}
                        onClick={() => setSnoozeOpenId(snoozeOpen ? null : item.id)}
                      >
                        <Clock size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="tb-attention-icon-btn"
                        title="Ignore"
                        aria-label={`Ignore: ${item.title}`}
                        onClick={() => {
                          setSnoozeOpenId(null);
                          ignoreAttentionItem(item.id, { userId, token });
                        }}
                      >
                        <EyeOff size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {snoozeOpen && (
                    <div className="tb-attention-snooze-bar" role="group" aria-label="Remind later options">
                      <span className="tb-attention-snooze-label">Remind in:</span>
                      {SNOOZE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className="tb-attention-snooze-chip"
                          onClick={() => {
                            setSnoozeOpenId(null);
                            snoozeAttentionItem(item.id, preset.days, { userId, token });
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="tb-notif-modal-empty">
            <CheckCircle2 size={28} style={{ color: '#34d399', marginBottom: '8px' }} aria-hidden="true" />
            <strong>You&apos;re all caught up</strong>
            <p>
              {activeFilter === 'all'
                ? 'No pending notifications, overdue trips, or itinerary gaps right now.'
                : 'No notifications in this category.'}
            </p>
          </div>
        )}

        {hiddenItems.length > 0 && (
          <div className="tb-attention-hidden-section">
            <div className="tb-attention-hidden-head">
              <button
                type="button"
                className="tb-attention-hidden-toggle"
                aria-expanded={showHidden}
                onClick={() => setShowHidden((prev) => !prev)}
              >
                <ChevronDown size={13} className={showHidden ? 'is-rotated' : ''} aria-hidden="true" />
                <span>Snoozed &amp; Ignored ({hiddenItems.length})</span>
              </button>
              {showHidden && hiddenItems.length > 1 && (
                <button
                  type="button"
                  className="tb-attention-restore-all"
                  onClick={() => {
                    restoreAllAttentionItems({ userId, token });
                    setShowHidden(false);
                  }}
                >
                  Restore all
                </button>
              )}
            </div>

            {showHidden && (
              <div className="tb-attention-hidden-list">
                {hiddenItems.map((item) => (
                  <div key={item.id} className="tb-attention-hidden-row">
                    <div className="tb-attention-body">
                      <strong>{item.title}</strong>
                      <span>
                        {item.dismissalStatus === 'snoozed' && item.snoozedUntil
                          ? `Snoozed until ${formatAppDate(item.snoozedUntil.slice(0, 10))}`
                          : 'Ignored'}
                        {item.subtitle ? ` · ${item.subtitle}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="tb-attention-restore-btn"
                      onClick={() => restoreAttentionItem(item.id, { userId, token })}
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
