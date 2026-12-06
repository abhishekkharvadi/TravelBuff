import React, { useEffect, useRef } from 'react';
import {
  Calendar,
  Camera,
  LayoutGrid,
  Map,
  Receipt,
  Ticket
} from 'lucide-react';

/**
 * Single-row accessible Trip Workspace Tab Bar.
 * Follows WAI-ARIA tablist semantics with horizontal scroll + edge fades on narrow viewports,
 * roving keyboard navigation, and non-layout-shifting aria-selected underline indicators.
 */
export default function TripTabBar({
  activeTab,
  onSelectTab,
  daysCount = 0,
  reservationsCount = 0,
  expensesCount = 0,
  albumsCount = 0,
  notesCount = 0,
  tripModeActive = false
}) {
  const tablistRef = useRef(null);
  const tabRefs = useRef({});
  const supportsFocusGroup = typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;

  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid, badge: null },
    { id: 'itinerary', label: 'Itinerary', icon: Calendar, badge: daysCount > 0 ? `${daysCount}d` : null },
    { id: 'reservations', label: 'Reservations', icon: Ticket, badge: reservationsCount > 0 ? String(reservationsCount) : null },
    {
      id: 'budget',
      label: tripModeActive ? 'Budget' : 'Budget & Split',
      icon: Receipt,
      badge: !tripModeActive && expensesCount > 0 ? String(expensesCount) : null
    },
    { id: 'map', label: 'Map', icon: Map, badge: null },
    {
      id: 'media',
      label: 'Media & Notes',
      icon: Camera,
      badge: (albumsCount + notesCount) > 0 ? String(albumsCount + notesCount) : null
    }
  ];

  // Fallback edge fade detection for browsers without scroll-driven animations
  useEffect(() => {
    const scroller = tablistRef.current;
    if (!scroller) return undefined;
    if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('animation-timeline', 'scroll()')) {
      return undefined;
    }
    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries) {
          if (target === first) {
            scroller.classList.toggle('more-start', intersectionRatio < 1);
          }
          if (target === last) {
            scroller.classList.toggle('more-end', intersectionRatio < 1);
          }
        }
      },
      { root: scroller, threshold: 1, rootMargin: '1px' }
    );
    observer.observe(first);
    observer.observe(last);
    return () => observer.disconnect();
  }, [tabs.length]);

  // Keep selected tab scrolled cleanly into view inside the tablist only
  useEffect(() => {
    const el = tabRefs.current[activeTab];
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
      } catch (_) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  }, [activeTab]);

  const handleKeyDown = (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
    const currentIndex = tabs.findIndex(t => t.id === activeTab);
    if (currentIndex < 0) return;

    let nextIndex = currentIndex;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;

    e.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab) {
      onSelectTab(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  return (
    <div className="trip-tabbar-wrap no-print">
      <div
        ref={tablistRef}
        className="trip-tablist"
        role="tablist"
        aria-label="Trip plan sections"
        {...(supportsFocusGroup ? { focusgroup: 'tablist nomemory' } : {})}
        onKeyDown={handleKeyDown}
      >
        {tabs.map((tab) => {
          const IconComp = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => { tabRefs.current[tab.id] = el; }}
              id={`trip-tab-${tab.id}`}
              type="button"
              role="tab"
              className="trip-tab-btn"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              {...(supportsFocusGroup && isSelected ? { focusgroupstart: '' } : {})}
              onClick={() => onSelectTab(tab.id)}
            >
              <IconComp size={15} aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.badge && <span className="trip-tab-count">{tab.badge}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
