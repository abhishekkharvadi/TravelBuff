import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  CheckSquare,
  Download,
  Edit,
  Image as ImageIcon,
  Lock,
  Map,
  MapPin,
  MoreHorizontal,
  Play,
  Printer,
  RefreshCw,
  Share2,
  Star,
  Trash2,
  Users,
  X
} from 'lucide-react';
import {
  TravelerAvatarStack,
  buildImmichPersonThumbUrl,
  getAuthTokenFallback
} from './TravelerAvatar.jsx';

/**
 * Scroll-away Cinematic Cover Hero Banner (Option A) with inline metadata editor,
 * custom cover picker trigger, and an accessible native Popover overflow menu (···).
 */
export default function TripHeader({
  currentTrip,
  selectedTrip,
  coverPhoto,
  destinationNames = [],
  onOpenCoverPicker,
  isSharedTrip,
  isReadOnlyTrip,
  isTripOwner,
  isEditingTripMeta,
  editTripName,
  setEditTripName,
  editTripStartDate,
  setEditTripStartDate,
  editTripLength,
  setEditTripLength,
  editTripStartAddressId,
  setEditTripStartAddressId,
  editTripStopAddressId,
  setEditTripStopAddressId,
  shiftBookingsOnDateChange = true,
  setShiftBookingsOnDateChange,
  dateChangeImpact = null,
  userAddresses = [],
  onSaveTripMeta,
  onCancelEditTripMeta,
  startEditingTrip,
  formatStartDate,
  token,
  tripSplitConfig,
  ownerProfile,
  onOpenTravelersModal,
  onOpenMapWorkspace,
  onStartTripMode,
  onOpenShareModal,
  hasActivePublicLink = false,
  onOpenLinkAlbum,
  onOpenPrintOptions,
  onExportTrip,
  exportingTripId,
  activeTripId,
  onToggleActiveTrip,
  onToggleTripVisited,
  onDeleteTrip,
  onCloseTrip,
  tripImmichAlbumsCount = 0
}) {
  const menuId = useId();
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const menuListRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fallbackPos, setFallbackPos] = useState(null);
  const supportsNativePopover = typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
  const supportsAnchorPos = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('position-area: block-end');
  const supportsFocusGroup = typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;
  const enterOnOpenRef = useRef(false);

  const positionFallbackPopover = () => {
    if (supportsAnchorPos || !triggerRef.current || !popoverRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = Math.max(popoverRef.current.offsetWidth || 225, 215);
    const menuHeight = popoverRef.current.offsetHeight || 280;
    let left = rect.right - menuWidth;
    if (left < 12) left = 12;
    if (left + menuWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - menuWidth - 12);
    }
    let top = rect.bottom + 6;
    if (top + menuHeight > window.innerHeight - 12 && rect.top - menuHeight - 6 >= 12) {
      top = rect.top - menuHeight - 6;
    }
    setFallbackPos({ top, left });
  };

  useEffect(() => {
    const popEl = popoverRef.current;
    if (!popEl || !supportsNativePopover) return undefined;

    const handleToggle = (e) => {
      const isOpenNow = e.newState === 'open';
      setMenuOpen(isOpenNow);
      if (isOpenNow) {
        positionFallbackPopover();
        if (enterOnOpenRef.current) {
          enterOnOpenRef.current = false;
          const firstItem = menuListRef.current?.querySelector('button:not(:disabled)');
          firstItem?.focus();
        }
      } else {
        setFallbackPos(null);
      }
    };

    popEl.addEventListener('toggle', handleToggle);
    return () => popEl.removeEventListener('toggle', handleToggle);
  }, [supportsNativePopover, supportsAnchorPos]);

  // Close fallback menu on outside click / Escape when native Popover API is unavailable
  useEffect(() => {
    if (supportsNativePopover || !menuOpen) return undefined;
    const onDocPointerDown = (e) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target)
      ) {
        setMenuOpen(false);
      }
    };
    const onDocKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('keydown', onDocKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onDocKeyDown);
    };
  }, [supportsNativePopover, menuOpen]);

  const closeMenu = (restoreFocus = false) => {
    if (supportsNativePopover && popoverRef.current?.matches(':popover-open')) {
      try {
        popoverRef.current.hidePopover();
      } catch (_) {}
    } else {
      setMenuOpen(false);
    }
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const toggleMenu = (fromKeyboard = false) => {
    enterOnOpenRef.current = fromKeyboard;
    if (supportsNativePopover && popoverRef.current) {
      try {
        if (popoverRef.current.matches(':popover-open')) {
          popoverRef.current.hidePopover();
        } else {
          popoverRef.current.showPopover({ source: triggerRef.current });
        }
      } catch (_) {
        try {
          popoverRef.current.togglePopover();
        } catch (__) {}
      }
    } else {
      setMenuOpen(prev => {
        const next = !prev;
        if (next) {
          requestAnimationFrame(() => {
            positionFallbackPopover();
            if (fromKeyboard) {
              menuListRef.current?.querySelector('button:not(:disabled)')?.focus();
            }
          });
        }
        return next;
      });
    }
  };

  const handleTriggerKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!menuOpen) {
        toggleMenu(true);
      } else {
        menuListRef.current?.querySelector('button:not(:disabled)')?.focus();
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleMenu(true);
    }
  };

  const handleMenuKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
      return;
    }
    if (e.key === 'Tab') {
      closeMenu(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = Array.from(menuListRef.current?.querySelectorAll('button:not(:disabled)') || []);
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement);
    let nextIdx = 0;
    if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = items.length - 1;
    else if (e.key === 'ArrowDown') nextIdx = idx < 0 ? 0 : (idx + 1) % items.length;
    else if (e.key === 'ArrowUp') nextIdx = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length;
    e.preventDefault();
    items[nextIdx]?.focus({ preventScroll: true });
  };

  const runMenuAction = (fn) => {
    closeMenu(false);
    if (typeof fn === 'function') fn();
  };

  const userToken = getAuthTokenFallback(token);
  const companions = tripSplitConfig?.tripPeople || [];
  const showOwner = Boolean(tripSplitConfig?.includeOwner);
  const isPinnedActive = String(activeTripId) === String(currentTrip.id);
  const headerAvatarItems = [];
  if (showOwner) {
    if (isSharedTrip) {
      const sharedOwnerName = currentTrip.owner_display_name || currentTrip.owner_username || 'Owner';
      headerAvatarItems.push({
        key: 'owner-shared',
        name: sharedOwnerName,
        title: `${sharedOwnerName} (Trip Owner)`,
        sources: currentTrip.owner_profile_picture ? [currentTrip.owner_profile_picture] : []
      });
    } else {
      const ownerLabel = ownerProfile.displayName || ownerProfile.username || 'Me';
      const ownerSources = [];
      if (ownerProfile.immichPersonId) {
        ownerSources.push(buildImmichPersonThumbUrl(ownerProfile.immichPersonId, userToken));
      }
      if (ownerProfile.profilePicture) {
        ownerSources.push(ownerProfile.profilePicture);
      }
      headerAvatarItems.push({
        key: 'owner',
        name: ownerLabel,
        title: `${ownerLabel} (Account Owner)`,
        sources: ownerSources
      });
    }
  }
  const ownerImmichId = !isSharedTrip && showOwner && ownerProfile.immichPersonId
    ? String(ownerProfile.immichPersonId)
    : '';
  companions.forEach((p) => {
    if (ownerImmichId && p.immich_person_id && String(p.immich_person_id) === ownerImmichId) {
      return;
    }
    const sources = [];
    if (p.immich_person_id) {
      sources.push(buildImmichPersonThumbUrl(p.immich_person_id, userToken));
    }
    if (p.profile_picture) {
      sources.push(p.profile_picture);
    }
    headerAvatarItems.push({
      key: `p-${p.id}`,
      name: p.name || 'Traveler',
      title: `${p.name || 'Traveler'}${p.relation ? ` (${p.relation})` : ''}`,
      sources
    });
  });
  const coverUrl = coverPhoto?.url || '';
  const coverPosition = coverPhoto?.position || 'center';
  const fallbackGradient =
    coverPhoto?.fallbackGradient ||
    'linear-gradient(135deg var(--in-oklab), #132a4a 0%, #1d4e6b 55%, #0f172a 100%)';

  return (
    <header className="trip-hero-banner no-print">
      {/* Background Cover Photo (LCP priority) or Curated Perceptual Gradient */}
      {coverUrl ? (
        <img
          src={coverUrl}
          alt=""
          className="trip-hero-bg-img"
          style={{ '--trip-cover-pos': coverPosition }}
          fetchpriority="high"
        />
      ) : (
        <div className="trip-hero-bg-gradient" style={{ background: fallbackGradient }} aria-hidden="true" />
      )}
      <div className="trip-hero-scrim" aria-hidden="true" />

      {/* Top Row: Status / Shared Badges + Frosted Change Cover Button */}
      <div className="trip-hero-top-bar">
        <div className="trip-poster-badges">
          {isPinnedActive && (
            <span className="trip-glass-pill" style={{ background: 'rgba(245, 158, 11, 0.85)', borderColor: 'rgba(254, 243, 199, 0.5)', color: '#111827' }}>
              <Star size={11} fill="currentColor" aria-hidden="true" /> Active Trip
            </span>
          )}
          {currentTrip.visited === 1 && (
            <span className="trip-glass-pill is-active-status">
              ✓ Completed
            </span>
          )}
          {isSharedTrip && (
            <span className="trip-glass-pill is-shared">
              {isReadOnlyTrip ? <Lock size={11} aria-hidden="true" /> : <Users size={11} aria-hidden="true" />}
              {currentTrip.owner_display_name || currentTrip.owner_username || 'Owner'} · {isReadOnlyTrip ? 'View-Only' : 'Co-Editor'}
            </span>
          )}
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          {!isReadOnlyTrip && onOpenCoverPicker && !isEditingTripMeta && (
            <button
              type="button"
              className="trip-hero-cover-btn mobile-icon-btn"
              onClick={onOpenCoverPicker}
              aria-label="Change Cover"
              title="Customize trip cover photo or focal crop"
            >
              <ImageIcon size={15} aria-hidden="true" />
              <span className="mobile-btn-label">Change Cover</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Metadata Editor Card OR Cinematic Title + Action Cluster */}
      {isEditingTripMeta ? (
        <div className="trip-hero-edit-card" style={{ marginTop: '14px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <input
              type="text"
              className="form-control"
              style={{
                fontSize: '1.08rem',
                fontWeight: 'bold',
                padding: '6px 12px',
                height: '38px'
              }}
              value={editTripName}
              onChange={(e) => setEditTripName(e.target.value)}
              aria-label="Trip Name"
            />
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="date"
                className="form-control"
                style={{ width: '148px', fontSize: '0.82rem', height: '34px', padding: '4px 8px' }}
                value={editTripStartDate}
                onClick={(e) => {
                  try { e.target.showPicker(); } catch (_) {}
                }}
                onChange={(e) => setEditTripStartDate(e.target.value)}
                aria-label="Trip Start Date"
              />
              <input
                type="number"
                min="1"
                placeholder="Days"
                className="form-control"
                style={{ width: '86px', fontSize: '0.82rem', height: '34px', padding: '4px 8px' }}
                value={editTripLength === 0 || editTripLength === '' ? '' : editTripLength}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditTripLength(val === '' ? '' : parseInt(val, 10));
                }}
                aria-label="Trip Duration in Days"
              />
              <select
                className="form-control"
                style={{ fontSize: '0.8rem', height: '34px', padding: '4px 8px', flex: 1, minWidth: '135px' }}
                value={editTripStartAddressId}
                onChange={(e) => setEditTripStartAddressId(e.target.value)}
                aria-label="Start Address"
              >
                <option value="">Start: -- None --</option>
                {userAddresses.map(addr => (
                  <option key={addr.id} value={addr.id}>Start: 🏠 {addr.label}</option>
                ))}
              </select>
              <select
                className="form-control"
                style={{ fontSize: '0.8rem', height: '34px', padding: '4px 8px', flex: 1, minWidth: '135px' }}
                value={editTripStopAddressId}
                onChange={(e) => setEditTripStopAddressId(e.target.value)}
                aria-label="End Address"
              >
                <option value="">End: -- None --</option>
                {userAddresses.map(addr => (
                  <option key={addr.id} value={addr.id}>End: 🏠 {addr.label}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: 'auto', height: '34px', padding: '4px 14px', fontSize: '0.8rem' }}
                onClick={onSaveTripMeta}
              >
                Save
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: 'auto', height: '34px', padding: '4px 14px', fontSize: '0.8rem' }}
                onClick={onCancelEditTripMeta}
              >
                Cancel
              </button>
            </div>
            {dateChangeImpact?.isScheduleChanged && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-glass)',
                  fontSize: '0.76rem',
                  color: 'var(--text-secondary)'
                }}
              >
                {(dateChangeImpact.movedStopsCount > 0 || dateChangeImpact.remappedNotesMapsCount > 0) && (
                  <span>
                    ✓ Scheduled stops, stays, base locations, and transit legs will automatically update to match the new dates.
                  </span>
                )}
                {dateChangeImpact.deltaDays !== null && dateChangeImpact.deltaDays !== 0 && dateChangeImpact.inRangeTotalCount > 0 && setShiftBookingsOnDateChange && (
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      cursor: 'pointer',
                      color: 'var(--text-primary)',
                      fontWeight: 600
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(shiftBookingsOnDateChange)}
                      onChange={(e) => setShiftBookingsOnDateChange(e.target.checked)}
                      style={{ accentColor: 'var(--accent-primary)', width: '14px', height: '14px', cursor: 'pointer' }}
                    />
                    <span>
                      Also shift {dateChangeImpact.inRangeTotalCount} in-range booking &amp; expense {dateChangeImpact.inRangeTotalCount === 1 ? 'date' : 'dates'} ({dateChangeImpact.deltaDays > 0 ? `+${dateChangeImpact.deltaDays}` : dateChangeImpact.deltaDays} {Math.abs(dateChangeImpact.deltaDays) === 1 ? 'day' : 'days'})
                    </span>
                  </label>
                )}
                {dateChangeImpact.clampedStopsCount > 0 && (
                  <span style={{ color: 'var(--accent-amber-text)', fontWeight: 600 }}>
                    ℹ️ {dateChangeImpact.clampedStopsCount} {dateChangeImpact.clampedStopsCount === 1 ? 'stop' : 'stops'} from removed days will be moved to Day {dateChangeImpact.newLength} (nothing deleted).
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="trip-hero-content-row">
          {/* Bottom-Left: Bold White Title, Date Pill, Destinations & Traveler Avatars */}
          <div className="trip-hero-identity">
            <div className="trip-hero-title-row">
              <h2 className="trip-hero-title">{currentTrip.name}</h2>
              <span className="trip-hero-date-pill">
                <Calendar size={13} aria-hidden="true" />
                {formatStartDate(currentTrip.start_date)} · {currentTrip.length || 1} {currentTrip.length === 1 ? 'day' : 'days'}
              </span>
            </div>

            <div className="trip-hero-meta-row">
              {destinationNames.length > 0 && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                  <MapPin size={14} style={{ color: '#c4b5fd', flexShrink: 0 }} aria-hidden="true" />
                  <span>{destinationNames.join(' · ')}</span>
                </span>
              )}
              {currentTrip.start_address_id && (
                <span>🏠 {userAddresses.find(a => String(a.id) === String(currentTrip.start_address_id))?.label || 'Home'}</span>
              )}
              {currentTrip.stop_address_id && String(currentTrip.stop_address_id) !== String(currentTrip.start_address_id) && (
                <span>🏁 {userAddresses.find(a => String(a.id) === String(currentTrip.stop_address_id))?.label || 'Home'}</span>
              )}

              {/* Compact White-Ringed Traveler Avatar Stack */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <TravelerAvatarStack items={headerAvatarItems} maxVisible={4} />
                {!isReadOnlyTrip && (
                  <button
                    type="button"
                    onClick={onOpenTravelersModal}
                    style={{
                      background: 'rgba(12, 15, 26, 0.62)',
                      backdropFilter: 'blur(8px)',
                      WebkitBackdropFilter: 'blur(8px)',
                      border: '1px solid rgba(255, 255, 255, 0.3)',
                      borderRadius: '999px',
                      width: '26px',
                      height: '26px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.88rem',
                      color: '#ffffff',
                      cursor: 'pointer',
                      fontWeight: 700
                    }}
                    title="Manage Trip Travelers"
                    aria-label="Manage trip travelers"
                  >
                    +
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Bottom-Right: Primary Action Cluster + ··· Overflow Popover + Close */}
          <div className="trip-hero-actions">
            {!isReadOnlyTrip && (
              <button
                type="button"
                className="trip-hero-btn trip-hero-btn-primary mobile-icon-btn"
                onClick={onOpenMapWorkspace}
                aria-label="Map Workspace"
                title="Open Interactive 3-Column Map & Route Workspace"
              >
                <Map size={15} aria-hidden="true" />
                <span className="mobile-btn-label">Map Workspace</span>
              </button>
            )}

            {onStartTripMode && (
              <button
                type="button"
                className="trip-hero-btn trip-hero-btn-emerald mobile-icon-btn"
                onClick={() => onStartTripMode(currentTrip.id)}
                aria-label="Trip Mode"
                title="Pin this trip and launch offline-first Trip Mode"
              >
                <Play size={15} aria-hidden="true" />
                <span className="mobile-btn-label">Trip Mode</span>
              </button>
            )}

            {(() => {
              const collabCount = Array.isArray(currentTrip.collaborators) ? currentTrip.collaborators.length : 0;
              const isActivelyShared = isTripOwner && (collabCount > 0 || hasActivePublicLink);
              const shareLabel = !isTripOwner
                ? 'Shared Info'
                : isActivelyShared
                  ? (collabCount > 0 ? `Shared (${collabCount})` : 'Shared')
                  : 'Share';
              const shareTitle = !isTripOwner
                ? 'View sharing details for this trip'
                : collabCount > 0 && hasActivePublicLink
                  ? `Shared with ${collabCount} ${collabCount === 1 ? 'collaborator' : 'collaborators'} + active public link — click to manage or revoke`
                  : hasActivePublicLink
                    ? 'Active public read-only link — click to manage or revoke'
                    : collabCount > 0
                      ? `Shared with ${collabCount} ${collabCount === 1 ? 'collaborator' : 'collaborators'} — click to manage`
                      : 'Share trip with local users or create a public read-only link';

              return (
                <button
                  type="button"
                  className={`trip-hero-btn mobile-icon-btn${isActivelyShared ? ' is-shared-active' : ''}`}
                  onClick={() => onOpenShareModal(currentTrip)}
                  aria-label={isTripOwner ? (isActivelyShared ? 'Manage Shared Trip' : 'Share Trip') : 'Shared Info'}
                  title={shareTitle}
                >
                  <Share2
                    size={15}
                    style={{ color: isActivelyShared ? '#34d399' : '#67e8f9' }}
                    aria-hidden="true"
                  />
                  {isActivelyShared && <span className="trip-hero-shared-dot" aria-hidden="true" />}
                  <span className="mobile-btn-label">{shareLabel}</span>
                </button>
              );
            })()}

            {/* Native Popover Overflow Menu Trigger */}
            <button
              ref={triggerRef}
              id={`${menuId}-trigger`}
              type="button"
              className="trip-hero-icon-btn"
              aria-label="More trip actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => toggleMenu(false)}
              onKeyDown={handleTriggerKeyDown}
              title="More trip actions"
            >
              <MoreHorizontal size={17} aria-hidden="true" />
            </button>

            {/* Popover placed immediately after its trigger (avoids implicit aria-details) */}
            <div
              ref={popoverRef}
              id={menuId}
              {...(supportsNativePopover ? { popover: 'auto' } : {})}
              className={`trip-overflow-popover ${fallbackPos ? 'trip-popover-js-positioned' : ''}`}
              style={
                !supportsNativePopover
                  ? {
                      display: menuOpen ? 'block' : 'none',
                      position: 'fixed',
                      top: fallbackPos ? `${fallbackPos.top}px` : '120px',
                      left: fallbackPos ? `${fallbackPos.left}px` : 'auto',
                      right: fallbackPos ? 'auto' : '24px',
                      zIndex: 1200
                    }
                  : fallbackPos
                    ? { top: `${fallbackPos.top}px`, left: `${fallbackPos.left}px` }
                    : undefined
              }
            >
              <div
                ref={menuListRef}
                className="trip-overflow-menu-list"
                {...(supportsFocusGroup ? { focusgroup: 'menu nomemory' } : { role: 'menu' })}
                aria-labelledby={`${menuId}-trigger`}
                onKeyDown={handleMenuKeyDown}
              >
                {!isReadOnlyTrip && (
                  <button
                    type="button"
                    {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                    onClick={() => runMenuAction(startEditingTrip)}
                  >
                    <Edit size={14} aria-hidden="true" />
                    <span>Edit Trip Details</span>
                  </button>
                )}
                {!isReadOnlyTrip && onOpenCoverPicker && (
                  <button
                    type="button"
                    {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                    onClick={() => runMenuAction(onOpenCoverPicker)}
                  >
                    <ImageIcon size={14} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                    <span>Change Cover Image</span>
                  </button>
                )}
                {!isReadOnlyTrip && (
                  <button
                    type="button"
                    {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                    onClick={() => runMenuAction(onOpenLinkAlbum)}
                  >
                    <Camera size={14} style={{ color: '#06b6d4' }} aria-hidden="true" />
                    <span>{tripImmichAlbumsCount > 0 ? `Link Immich Album (${tripImmichAlbumsCount})` : 'Link Immich Album'}</span>
                  </button>
                )}
                <button
                  type="button"
                  {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                  onClick={() => runMenuAction(onOpenPrintOptions)}
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>Print / Email Trip Plan</span>
                </button>
                <button
                  type="button"
                  {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                  disabled={exportingTripId === currentTrip.id}
                  onClick={() => runMenuAction(() => onExportTrip(currentTrip))}
                >
                  {exportingTripId === currentTrip.id
                    ? <RefreshCw size={14} className="spinning" aria-hidden="true" />
                    : <Download size={14} aria-hidden="true" />}
                  <span>{exportingTripId === currentTrip.id ? 'Exporting...' : 'Export Trip (.json)'}</span>
                </button>
                <hr />
                <button
                  type="button"
                  {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                  onClick={() => runMenuAction(() => onToggleActiveTrip(currentTrip.id))}
                >
                  <Star
                    size={14}
                    style={{ color: isPinnedActive ? 'var(--accent-primary)' : undefined }}
                    fill={isPinnedActive ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                  <span>{isPinnedActive ? 'Unpin Active Trip' : 'Pin as Active Trip'}</span>
                </button>
                {!isReadOnlyTrip && (
                  <button
                    type="button"
                    {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                    onClick={() => runMenuAction(() => onToggleTripVisited(currentTrip))}
                  >
                    <CheckSquare
                      size={14}
                      style={{ color: currentTrip.visited === 1 ? '#10b981' : undefined }}
                      aria-hidden="true"
                    />
                    <span>{currentTrip.visited === 1 ? 'Mark as Planned' : 'Mark as Completed'}</span>
                  </button>
                )}
                {isTripOwner && (
                  <>
                    <hr />
                    <button
                      type="button"
                      className="trip-menu-danger"
                      {...(!supportsFocusGroup ? { role: 'menuitem' } : {})}
                      onClick={() => runMenuAction(() => onDeleteTrip(currentTrip.id))}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Delete Trip</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              className="trip-hero-icon-btn"
              onClick={onCloseTrip}
              title="Close Trip Plan"
              aria-label="Close trip plan"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
