import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Clock,
  CloudOff,
  Compass,
  DollarSign,
  FileText,
  FolderOpen,
  Globe,
  Home,
  Layers,
  MapPin,
  MessageSquarePlus,
  Moon,
  Plane,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tag,
  Ticket,
  User,
  Wand2,
  X
} from 'lucide-react';
import {
  guessClientIntentLabel,
  useUniversalSearch
} from '../../hooks/useUniversalSearch.js';

/**
 * Planning-Mode Global Cmd+K / Ctrl+K Command Palette (v8.2.0).
 * Uses a native modal <dialog> with closedby="any" + pointerdown/pointerup backdrop fallback
 * for Safari, ARIA combobox keyboard navigation, lazy online Saved Guides lookup,
 * and instant local library + command search.
 */
export default function CommandPalette({
  isOpen,
  onClose,
  token,
  syncStatus = 'synced',
  aiConfigured = false,
  attentionCount = 0,
  resolvedIsLightTheme = false,
  onNavigateTab,
  onOpenTrip,
  onOpenTripTab,
  onOpenLocation,
  onOpenCollection,
  onOpenAtlasCountry,
  onToggleTripMode,
  onLaunchNewTrip,
  onLogExpense,
  onOpenImport,
  onOpenNotifications,
  onOpenAccount,
  onOpenFeedback,
  onToggleTheme,
  onOpenSavedGuide,
  onAskAiOnHome
}) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const listboxId = useId();
  const optionIdPrefix = useId();

  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [savedGuides, setSavedGuides] = useState([]);
  const guidesFetchedRef = useRef(false);

  const isOnline =
    syncStatus !== 'offline' &&
    (typeof navigator === 'undefined' || navigator.onLine !== false);

  // Open / close native modal <dialog> cleanly (browser manages top layer, inert page, Esc, and focus return)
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
      setQuery('');
      setHighlightedIdx(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Listen to native dialog 'close' event (covers Esc, closedby="any", and programmatic close)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleNativeClose = () => {
      if (isOpen) {
        onClose?.();
      }
    };
    dialog.addEventListener('close', handleNativeClose);
    return () => dialog.removeEventListener('close', handleNativeClose);
  }, [isOpen, onClose]);

  // Safari fallback for <dialog closedby="any"> using pointerdown + pointerup outside dialog rect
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

  // Lazily fetch Saved Guides once per session when opened online (keeps IndexedDB lightweight)
  useEffect(() => {
    if (!isOpen || !isOnline || !token || guidesFetchedRef.current) return;
    let cancelled = false;
    guidesFetchedRef.current = true;
    fetch('/api/import/saved-markdowns', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) {
          setSavedGuides(rows);
        }
      })
      .catch(() => {
        guidesFetchedRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isOnline, token]);

  const closeAndRun = (fn) => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else onClose?.();
    if (typeof fn === 'function') fn();
  };

  const quickCommands = useMemo(
    () => [
      {
        id: 'cmd-home',
        label: 'Go to Home',
        meta: 'Command center, weather & inbox',
        keywords: 'home dashboard command center overview start',
        icon: 'home',
        showOnEmpty: true,
        requiresOnline: false,
        run: () => onNavigateTab?.('home')
      },
      {
        id: 'cmd-trip-mode',
        label: 'Switch to Trip Mode',
        meta: 'Offline-first mobile companion',
        keywords: 'trip mode offline companion active travel today',
        icon: 'compass',
        showOnEmpty: true,
        requiresOnline: false,
        run: () => onToggleTripMode?.()
      },
      {
        id: 'cmd-log-expense',
        label: 'Log Expense',
        meta: 'Jump to active trip budget',
        keywords: 'log expense spend money cost receipt budget split',
        icon: 'dollar',
        showOnEmpty: true,
        requiresOnline: false,
        run: () => onLogExpense?.()
      },
      {
        id: 'cmd-new-trip',
        label: 'Plan a New Trip',
        meta: 'Open Trip Creator wizard',
        keywords: 'new trip create plan itinerary start trip',
        icon: 'plane',
        showOnEmpty: true,
        requiresOnline: true,
        run: () => onLaunchNewTrip?.()
      },
      {
        id: 'cmd-atlas',
        label: 'Open World Atlas & Passport',
        meta: '195 UN countries & stamps',
        keywords: 'world atlas map countries passport stamps visited footprint',
        icon: 'globe',
        showOnEmpty: true,
        requiresOnline: true,
        run: () => onNavigateTab?.('atlas')
      },
      {
        id: 'cmd-trips',
        label: 'Open Trips',
        meta: 'All planned, active & past journeys',
        keywords: 'trips trip journeys itineraries travel plans',
        icon: 'plane',
        showOnEmpty: false,
        requiresOnline: false,
        run: () => onNavigateTab?.('trips')
      },
      {
        id: 'cmd-locations',
        label: 'Open Locations',
        meta: 'Folders, destinations & places',
        keywords: 'locations location library places destinations folders open locations',
        icon: 'mappin',
        showOnEmpty: false,
        requiresOnline: true,
        run: () => onNavigateTab?.('locations')
      },
      {
        id: 'cmd-collections',
        label: 'Open Collections',
        meta: 'Curated place lists & auto-groups',
        keywords: 'collections collection curated lists auto group',
        icon: 'layers',
        showOnEmpty: false,
        requiresOnline: true,
        run: () => onNavigateTab?.('collections')
      },
      {
        id: 'cmd-import-url',
        label: 'Import Travel Guide / URL',
        meta: 'Extract places from blogs or links',
        keywords: 'import url markdown guide web scrape blog',
        icon: 'wand',
        showOnEmpty: true,
        requiresOnline: true,
        run: () => onOpenImport?.('url')
      },
      {
        id: 'cmd-import-doc',
        label: 'Import Document / PDF',
        meta: 'Extract stops from PDF, DOCX or text',
        keywords: 'import document pdf docx file upload extract',
        icon: 'filetext',
        showOnEmpty: false,
        requiresOnline: true,
        run: () => onOpenImport?.('document')
      },
      {
        id: 'cmd-theme',
        label: resolvedIsLightTheme ? 'Switch to Dark Theme' : 'Switch to Light Theme',
        meta: 'Toggle Light / Dark appearance',
        keywords: 'toggle theme light dark mode appearance obsidian alabaster',
        icon: resolvedIsLightTheme ? 'moon' : 'sun',
        showOnEmpty: true,
        requiresOnline: false,
        run: () => onToggleTheme?.()
      },
      {
        id: 'cmd-notifications',
        label: 'Open Notifications & Inbox',
        meta:
          attentionCount > 0
            ? `${attentionCount} pending item${attentionCount === 1 ? '' : 's'}`
            : 'All caught up · Needs Attention',
        keywords: 'notifications notification inbox bell alerts reminders pending',
        icon: 'bell',
        showOnEmpty: false,
        requiresOnline: false,
        run: () => onOpenNotifications?.()
      },
      {
        id: 'cmd-account',
        label: 'Account Details & Profile',
        meta: 'Display name, email & password',
        keywords: 'account profile username email password avatar',
        icon: 'user',
        showOnEmpty: false,
        requiresOnline: true,
        run: () => onOpenAccount?.()
      },
      {
        id: 'cmd-settings',
        label: 'Open Settings & Integrations',
        meta: 'AI, Immich, OwnTracks, Weather & Backup',
        keywords: 'settings config preferences backup restore weather ai immich owntracks api keys',
        icon: 'settings',
        showOnEmpty: false,
        requiresOnline: true,
        run: () => onNavigateTab?.('settings')
      },
      {
        id: 'cmd-feedback',
        label: 'Send Feedback',
        meta: 'Report a bug or suggest a feature',
        keywords: 'feedback bug issue suggestion feature request',
        icon: 'feedback',
        showOnEmpty: false,
        requiresOnline: true,
        run: () => onOpenFeedback?.()
      },
      {
        id: 'cmd-docs',
        label: 'TravelBuff Documentation',
        meta: 'travelbuff.app/#docs ↗',
        keywords: 'documentation docs help guide manual faq',
        icon: 'book',
        showOnEmpty: false,
        requiresOnline: true,
        run: () => {
          window.open('https://travelbuff.app/#docs', '_blank', 'noopener,noreferrer');
        }
      }
    ],
    [
      attentionCount,
      resolvedIsLightTheme,
      onNavigateTab,
      onToggleTripMode,
      onLogExpense,
      onLaunchNewTrip,
      onOpenImport,
      onToggleTheme,
      onOpenNotifications,
      onOpenAccount,
      onOpenFeedback
    ]
  );

  const { localSearchResults, navItems, groupedNavItems } = useUniversalSearch({
    query,
    setQuery,
    enableDexieSubscription: isOpen,
    quickCommands,
    savedGuides,
    aiConfigured,
    isOnline,
    aiActionMeta: 'Enter ↵',
    aiActionLabelSuffix: ' → Opens on Home',
    onOpenTrip: (id) => closeAndRun(() => onOpenTrip?.(id)),
    onOpenTripTab: (id, tab) => closeAndRun(() => onOpenTripTab?.(id, tab)),
    onOpenLocation: (id, isFolder) => closeAndRun(() => onOpenLocation?.(id, isFolder)),
    onOpenCollection: (col) => closeAndRun(() => onOpenCollection?.(col)),
    onOpenAtlasCountry: (iso2) => closeAndRun(() => onOpenAtlasCountry?.(iso2)),
    onNavigateTab: (tab) => closeAndRun(() => onNavigateTab?.(tab)),
    onOpenSavedGuide: (guide) => closeAndRun(() => onOpenSavedGuide?.(guide)),
    onAskAi: (q, mode) => closeAndRun(() => onAskAiOnHome?.(q, mode)),
    onAfterSelect: () => {
      const dialog = dialogRef.current;
      if (dialog?.open) dialog.close();
      else onClose?.();
    }
  });

  useEffect(() => {
    setHighlightedIdx((prev) => {
      if (navItems.length === 0) return -1;
      if (prev < 0 || prev >= navItems.length) return 0;
      return prev;
    });
  }, [navItems.length]);

  useEffect(() => {
    if (highlightedIdx < 0) return;
    const el = document.getElementById(`${optionIdPrefix}-${highlightedIdx}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIdx, optionIdPrefix]);

  const handleInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (navItems.length === 0) return;
      setHighlightedIdx((prev) => (prev + 1) % navItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (navItems.length === 0) return;
      setHighlightedIdx((prev) => (prev <= 0 ? navItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      if (highlightedIdx >= 0 && navItems[highlightedIdx]) {
        e.preventDefault();
        const chosen = navItems[highlightedIdx];
        if (chosen.keepOpen) {
          chosen.onSelect();
          setHighlightedIdx(0);
          inputRef.current?.focus();
        } else {
          chosen.onSelect();
        }
      } else if (query.trim() && aiConfigured && isOnline && (!localSearchResults || localSearchResults.total === 0)) {
        e.preventDefault();
        const intentMeta = guessClientIntentLabel(query);
        closeAndRun(() => onAskAiOnHome?.(query.trim(), intentMeta.mode));
      }
    }
  };

  const renderIcon = (item) => {
    if (item.icon === 'flag') return <span className="tb-search-row-flag" aria-hidden="true">{item.flag}</span>;
    if (item.icon === 'home') return <Home size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'plane') return <Plane size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'folder') return <FolderOpen size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'mappin') return <MapPin size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'compass') return <Compass size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'dollar') return <DollarSign size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'ticket') return <Ticket size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'filetext') return <FileText size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'globe') return <Globe size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'tag') return <Tag size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'clock') return <Clock size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'wand') return <Wand2 size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'layers') return <Layers size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'bell') return <Bell size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'user') return <User size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'feedback') return <MessageSquarePlus size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'book') return <BookOpen size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'settings') return <Settings size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'moon') return <Moon size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'sun') return <Sun size={15} className="tb-search-row-icon" aria-hidden="true" />;
    if (item.icon === 'sparkles') return <Sparkles size={15} className="tb-search-row-icon is-accent" aria-hidden="true" />;
    return <Search size={15} className="tb-search-row-icon" aria-hidden="true" />;
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      className="tb-cmdk-dialog"
      aria-label="Global Search and Command Palette"
    >
      <div className="tb-cmdk-header">
        <Search size={18} className="tb-cmdk-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-activedescendant={highlightedIdx >= 0 ? `${optionIdPrefix}-${highlightedIdx}` : undefined}
          aria-autocomplete="list"
          aria-label="Search trips, places, bookings, commands"
          className="tb-cmdk-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightedIdx(0);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder={
            !isOnline
              ? 'Search cached trips, stops, tickets, checklists, or actions...'
              : aiConfigured
              ? 'Search trips, places, countries, commands — or ask Travel AI...'
              : 'Search trips, locations, places, bookings, countries, or actions...'
          }
        />
        {query && (
          <button
            type="button"
            className="tb-cmdk-clear-btn"
            onClick={() => {
              setQuery('');
              setHighlightedIdx(0);
              inputRef.current?.focus();
            }}
            aria-label="Clear search query"
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="tb-cmdk-esc-btn"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close command palette"
        >
          Esc
        </button>
      </div>

      {!isOnline && (
        <div className="tb-cmdk-offline-strip">
          <CloudOff size={13} aria-hidden="true" />
          <span>Offline mode · Searching cached trips, stops, tickets, notes &amp; local actions</span>
        </div>
      )}

      <div
        id={listboxId}
        className="tb-cmdk-body"
        role="listbox"
        aria-label="Search results and quick actions"
      >
        {groupedNavItems.length > 0 ? (
          groupedNavItems.map((grp) => (
            <div key={grp.title} className="tb-search-group">
              <div className="tb-search-group-title">{grp.title}</div>
              {grp.items.map((item) => {
                const isActive = item.flatIndex === highlightedIdx;
                return (
                  <button
                    key={item.key}
                    id={`${optionIdPrefix}-${item.flatIndex}`}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={`tb-search-row ${isActive ? 'is-highlighted' : ''} ${item.isAiRow ? 'is-ai-action' : ''}`}
                    onMouseEnter={() => setHighlightedIdx(item.flatIndex)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (item.keepOpen) {
                        item.onSelect();
                        setHighlightedIdx(0);
                        inputRef.current?.focus();
                      } else {
                        item.onSelect();
                      }
                    }}
                  >
                    {renderIcon(item)}
                    <span className="tb-search-row-main">{item.main}</span>
                    <span className="tb-search-row-meta">{item.meta}</span>
                  </button>
                );
              })}
            </div>
          ))
        ) : (
          <div className="tb-search-empty">
            <span>No matches for &ldquo;{query}&rdquo; in {isOnline ? 'your library' : 'offline cache'}.</span>
          </div>
        )}
      </div>

      <footer className="tb-cmdk-footer">
        <div className="tb-cmdk-hints">
          <span><kbd>↑↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Open</span>
          <span><kbd>Esc</kbd> Close</span>
        </div>
        <span className="tb-cmdk-status-hint">
          <span className={`tb-cmdk-status-dot ${isOnline ? 'is-online' : 'is-offline'}`} aria-hidden="true" />
          {isOnline ? 'Planning workspace search' : 'Offline cached view'}
        </span>
      </footer>
    </dialog>
  );
}
