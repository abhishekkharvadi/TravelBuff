import React, { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Accessible Tab Panel wrapper supporting `hidden="until-found"` + `beforematch` auto-reveal
 * for browser Find-in-Page and clean `@media print` visibility preservation.
 * Keeps zero padding/border/margin/background on the panel root itself.
 */
export default function TripTabPanel({
  tabId,
  isActive,
  onBeforeMatch,
  searchable = true,
  printable = false,
  className = '',
  children
}) {
  const panelRef = useRef(null);

  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    if (isActive) {
      el.removeAttribute('hidden');
    } else if (searchable) {
      el.setAttribute('hidden', 'until-found');
    } else {
      el.setAttribute('hidden', '');
    }
  }, [isActive, searchable]);

  useEffect(() => {
    const el = panelRef.current;
    if (!el || !searchable || typeof onBeforeMatch !== 'function') return undefined;
    const handleBeforeMatch = () => {
      onBeforeMatch(tabId);
    };
    el.addEventListener('beforematch', handleBeforeMatch);
    return () => el.removeEventListener('beforematch', handleBeforeMatch);
  }, [tabId, searchable, onBeforeMatch]);

  const panelClasses = [
    'trip-tab-panel',
    printable ? 'trip-panel-printable' : '',
    className
  ].filter(Boolean).join(' ');

  return (
    <div
      ref={panelRef}
      id={`trip-tabpanel-${tabId}`}
      role="tabpanel"
      aria-labelledby={`trip-tab-${tabId}`}
      className={panelClasses}
    >
      {children}
    </div>
  );
}
