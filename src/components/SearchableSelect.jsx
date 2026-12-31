import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { normalizeSearchText, rankSimpleOptions, scoreTextMatch, tokenizeQuery } from '../utils/searchRanking.js';

/**
 * Reusable, zero-dependency searchable single-select dropdown designed for
 * sticky filter sidebars and dense filter toolbars.
 *
 * - Renders its menu in a top-layer portal (`document.body`) with viewport-aware
 *   upward flipping so it is never clipped by scrollable sidebar containers.
 * - Exposes full ARIA listbox + keyboard navigation (ArrowUp/Down, Home/End,
 *   IME-safe Enter, Escape) and keeps valid non-nested button markup.
 */
export default function SearchableSelect({
  id,
  value = '',
  onChange,
  options = [],
  allLabel = 'All',
  searchPlaceholder = 'Search...',
  emptyMessage = 'No matching options',
  allowClear = true,
  className = '',
  ariaLabel
}) {
  const autoId = useId();
  const triggerId = id || `searchable-select-${autoId}`;
  const listboxId = `${triggerId}-listbox`;

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [panelStyle, setPanelStyle] = useState(null);

  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const searchInputRef = useRef(null);
  const optionRefs = useRef([]);

  // Normalize string or object options cleanly
  const normalizedOptions = useMemo(() => {
    return (options || []).map((opt) => {
      if (opt && typeof opt === 'object') {
        return {
          value: String(opt.value ?? ''),
          label: String(opt.label ?? opt.value ?? ''),
          color: opt.color || null,
          count: opt.count ?? null
        };
      }
      const str = String(opt ?? '');
      return { value: str, label: str, color: null, count: null };
    });
  }, [options]);

  const selectedOption = useMemo(() => {
    if (value === '' || value == null) return null;
    return normalizedOptions.find(o => o.value === String(value)) || { value: String(value), label: String(value), color: null };
  }, [normalizedOptions, value]);

  const filteredItems = useMemo(() => {
    const rawQ = query.trim();
    const qNorm = normalizeSearchText(rawQ);
    const matched = qNorm
      ? rankSimpleOptions(normalizedOptions, rawQ, (o) => o.label)
      : normalizedOptions;

    // Include leading "All ..." reset entry when query is empty (or matches allLabel)
    const showAllEntry = !qNorm || scoreTextMatch(allLabel, qNorm, tokenizeQuery(rawQ)) > 0;
    if (showAllEntry) {
      return [{ value: '', label: allLabel, isAll: true, color: null, count: null }, ...matched];
    }
    return matched;
  }, [normalizedOptions, query, allLabel]);

  // Compute viewport-aware fixed panel position (flips upward when bottom space is tight)
  const updatePosition = () => {
    const triggerEl = wrapRef.current || triggerRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();

    // If scrolled completely off screen, close cleanly
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      setIsOpen(false);
      return;
    }

    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 10;
    const desiredWidth = Math.min(Math.max(rect.width, 210), viewportW - margin * 2);
    let left = rect.left;
    if (left + desiredWidth > viewportW - margin) {
      left = Math.max(margin, viewportW - desiredWidth - margin);
    }
    if (left < margin) left = margin;

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const preferredHeight = 270;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableSpace = Math.max(150, openUpward ? spaceAbove - 6 : spaceBelow - 6);
    const maxHeight = Math.min(preferredHeight, availableSpace);

    if (openUpward) {
      setPanelStyle({
        position: 'fixed',
        left: `${left}px`,
        bottom: `${viewportH - rect.top + 6}px`,
        width: `${desiredWidth}px`,
        maxHeight: `${maxHeight}px`,
        zIndex: 1200
      });
    } else {
      setPanelStyle({
        position: 'fixed',
        left: `${left}px`,
        top: `${rect.bottom + 6}px`,
        width: `${desiredWidth}px`,
        maxHeight: `${maxHeight}px`,
        zIndex: 1200
      });
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;

    updatePosition();

    const handleScrollOrResize = () => updatePosition();
    const handlePointerDown = (e) => {
      if (
        wrapRef.current && !wrapRef.current.contains(e.target) &&
        panelRef.current && !panelRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };
    const handleDocKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleDocKeyDown);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleDocKeyDown);
    };
  }, [isOpen]);

  // Focus search input once the floating portal panel is mounted
  const isPanelMounted = isOpen && Boolean(panelStyle);
  useEffect(() => {
    if (!isPanelMounted) return undefined;
    const rafId = requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(rafId);
  }, [isPanelMounted]);

  // Reset search & highlight when opened or filtered items change
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIndex(-1);
      return;
    }
    const selIdx = filteredItems.findIndex(item => item.value === String(value ?? ''));
    setActiveIndex(selIdx >= 0 ? selIdx : (filteredItems.length > 0 ? 0 : -1));
  }, [isOpen, query, filteredItems.length]);

  useEffect(() => {
    if (isOpen && activeIndex >= 0 && optionRefs.current[activeIndex]) {
      optionRefs.current[activeIndex].scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex]);

  const handleSelect = (nextVal) => {
    onChange?.(nextVal);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange?.('');
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setIsOpen(true);
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.nativeEvent?.isComposing || e.isComposing) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex(prev => (prev < 0 ? 0 : (prev + 1) % filteredItems.length));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex(prev => (prev <= 0 ? filteredItems.length - 1 : prev - 1));
      }
    } else if (e.key === 'Home') {
      if (filteredItems.length > 0) {
        e.preventDefault();
        setActiveIndex(0);
      }
    } else if (e.key === 'End') {
      if (filteredItems.length > 0) {
        e.preventDefault();
        setActiveIndex(filteredItems.length - 1);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && filteredItems[activeIndex]) {
        handleSelect(filteredItems[activeIndex].value);
      } else if (filteredItems.length === 1) {
        handleSelect(filteredItems[0].value);
      }
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const hasValue = Boolean(selectedOption && selectedOption.value !== '');
  const activeOptionId = activeIndex >= 0 && filteredItems[activeIndex]
    ? `${listboxId}-opt-${activeIndex}`
    : undefined;

  return (
    <div
      ref={wrapRef}
      className={`searchable-select-wrap ${hasValue ? 'has-value' : ''} ${isOpen ? 'is-open' : ''} ${className}`}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className={`app-sidebar-select searchable-select-trigger ${hasValue ? 'has-value' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => setIsOpen(prev => !prev)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="searchable-select-trigger-label">
          {selectedOption?.color && (
            <span
              className="searchable-select-dot"
              style={{ backgroundColor: selectedOption.color }}
              aria-hidden="true"
            />
          )}
          <span className="searchable-select-trigger-text">
            {hasValue ? selectedOption.label : allLabel}
          </span>
        </span>
        <ChevronDown
          size={14}
          className={`searchable-select-chevron ${isOpen ? 'is-open' : ''}`}
          aria-hidden="true"
        />
      </button>

      {allowClear && hasValue && (
        <button
          type="button"
          className="searchable-select-clear-btn"
          onClick={handleClear}
          aria-label={`Clear ${selectedOption.label} filter`}
          title="Clear filter"
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}

      {isOpen && panelStyle && typeof document !== 'undefined' && createPortal(
        <div
          ref={panelRef}
          className="searchable-select-panel"
          style={panelStyle}
        >
          <div className="searchable-select-search-row">
            <Search size={13} className="searchable-select-search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              className="searchable-select-search-input"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              aria-label={searchPlaceholder}
              aria-autocomplete="list"
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
            />
            {query && (
              <button
                type="button"
                className="searchable-select-search-clear"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search query"
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>

          <div
            id={listboxId}
            role="listbox"
            className="searchable-select-list"
          >
            {filteredItems.length === 0 ? (
              <div className="searchable-select-empty">
                {query.trim() ? `No matches for "${query.trim()}"` : emptyMessage}
              </div>
            ) : (
              filteredItems.map((item, idx) => {
                const isSelected = item.value === String(value ?? '');
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={item.isAll ? '__all__' : `${item.value}-${idx}`}
                    id={`${listboxId}-opt-${idx}`}
                    ref={el => { optionRefs.current[idx] = el; }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`searchable-select-option ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''} ${item.isAll ? 'is-all-option' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(item.value)}
                  >
                    <span className="searchable-select-option-main">
                      {item.color && (
                        <span
                          className="searchable-select-dot"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="searchable-select-option-label">{item.label}</span>
                    </span>
                    <span className="searchable-select-option-right">
                      {item.count != null && (
                        <span className="searchable-select-option-count">{item.count}</span>
                      )}
                      {isSelected && <Check size={13} aria-hidden="true" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
