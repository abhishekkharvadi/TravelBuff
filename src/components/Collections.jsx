import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, queueSyncAction, generateUUID } from '../clientDb.js';
import { ArrowLeft, Plus, X, Folder, Eye, Compass, Trash2, Edit, Search, ChevronRight, ChevronDown, Sparkles, Layers, Sliders, Check, CheckSquare, Filter, Image as ImageIcon, RotateCcw, Star } from 'lucide-react';
import MapView from './MapView.jsx';
import CollectionCoverPickerModal from './collection/CollectionCoverPickerModal.jsx';
import AnimatedCoverSlideshow from './common/AnimatedCoverSlideshow.jsx';
import { collectCollectionCandidatePhotos, resolveCollectionCover } from './collection/collectionCoverUtils.js';
import {
  getDescendantLocationIds,
  getEffectiveTagIds,
  evaluateSentenceRule,
  evaluateAutoGroupRules,
  parseCollectionJsonArray,
  hasConfiguredAutoRules,
  extractLegacyClauses,
  summarizeAutoGroupRules,
  isValidSentenceRule
} from '../utils/collectionRules.js';
import {
  rankByRelevance,
  rankSimpleOptions,
  rankWithMeta,
  scoreWeightedFields
} from '../utils/searchRanking.js';

export { getDescendantLocationIds, evaluateSentenceRule, evaluateAutoGroupRules };

const NestedManualSelector = ({ 
  locations, 
  places, 
  selectedItems, 
  onToggleItem
}) => {
  const [search, setSearch] = useState('');
  const [expandedLocs, setExpandedLocs] = useState({});

  const toggleExpand = (locId) => {
    setExpandedLocs(prev => ({ ...prev, [locId]: !prev[locId] }));
  };

  const placesByLocationId = useMemo(() => {
    const map = new Map();
    (places || []).forEach(p => {
      if (p.location_id == null) return;
      const key = String(p.location_id);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    });
    return map;
  }, [places]);

  const locationIdsSet = useMemo(() => new Set((locations || []).map(l => String(l.id))), [locations]);

  const rawSearch = search.trim();

  const locationDescendantPlaces = useMemo(() => {
    const map = new Map();
    (locations || []).forEach(loc => {
      const descIds = getDescendantLocationIds(loc.id, locations);
      const list = [];
      for (const did of descIds) {
        const arr = placesByLocationId.get(String(did));
        if (arr && arr.length > 0) list.push(...arr);
      }
      map.set(String(loc.id), list);
    });
    return map;
  }, [locations, placesByLocationId]);

  const filteredLocations = useMemo(() => {
    if (!rawSearch) return locations;
    return rankByRelevance(locations, (loc) => {
      const descPlaces = locationDescendantPlaces.get(String(loc.id)) || [];
      return scoreWeightedFields(
        [
          { key: 'name', values: loc.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
          { key: 'country', values: loc.country, weight: 0.55 },
          { key: 'state', values: loc.state, weight: 0.5 },
          { key: 'places', values: descPlaces.map(p => p.name), weight: 0.45 },
          { key: 'placeCats', values: descPlaces.map(p => p.category), weight: 0.25 }
        ],
        rawSearch
      );
    });
  }, [locations, locationDescendantPlaces, rawSearch]);

  const standalonePlaces = useMemo(
    () => (places || []).filter(p => p.is_folder !== 1 && (!p.location_id || !locationIdsSet.has(String(p.location_id)))),
    [places, locationIdsSet]
  );

  const filteredStandalonePlaces = useMemo(() => {
    if (!rawSearch) return standalonePlaces;
    return rankByRelevance(standalonePlaces, (p) =>
      scoreWeightedFields(
        [
          { key: 'name', values: p.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
          { key: 'category', values: p.category, weight: 0.4 }
        ],
        rawSearch
      )
    );
  }, [standalonePlaces, rawSearch]);

  return (
    <div>
      <input
        type="text"
        className="form-control"
        placeholder="🔍 Search locations or places of visit..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ marginBottom: '10px', fontSize: '0.8rem', height: '32px' }}
      />
      <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid var(--border-glass)', borderRadius: '6px', padding: '8px', background: 'var(--bg-app)' }}>
        {filteredLocations.length === 0 && filteredStandalonePlaces.length === 0 ? (
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', margin: '8px 0' }}>No matching items found</p>
        ) : (
          filteredLocations.map(loc => {
            const descPlaces = locationDescendantPlaces.get(String(loc.id)) || [];
            const locDirectMatch = rawSearch
              ? scoreWeightedFields(
                  [
                    { key: 'name', values: loc.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
                    { key: 'country', values: loc.country, weight: 0.55 },
                    { key: 'state', values: loc.state, weight: 0.5 }
                  ],
                  rawSearch
                ).score > 0
              : true;
            const childPlaces = !rawSearch
              ? descPlaces
              : (() => {
                  const matchedPlaces = rankByRelevance(descPlaces, (p) =>
                    scoreWeightedFields(
                      [
                        { key: 'name', values: p.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
                        { key: 'category', values: p.category, weight: 0.4 }
                      ],
                      rawSearch
                    )
                  );
                  return matchedPlaces.length > 0 ? matchedPlaces : (locDirectMatch ? descPlaces : []);
                })();
            const isLocSelected = selectedItems.includes(`loc:${loc.id}`);
            const isExpanded = rawSearch ? true : !!expandedLocs[loc.id];
            const selectedChildCount = childPlaces.filter(p => selectedItems.includes(`place:${p.id}`)).length;

            return (
              <div key={loc.id} style={{ marginBottom: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-surface-elevated)', padding: '6px 10px', borderRadius: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexGrow: 1 }}>
                    <button
                      type="button"
                      onClick={() => toggleExpand(loc.id)}
                      style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center' }}
                    >
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)' }}>
                      <input
                        type="checkbox"
                        checked={isLocSelected}
                        onChange={() => onToggleItem(`loc:${loc.id}`)}
                      />
                      {loc.is_folder === 1 ? `📁 ${loc.name} (Folder)` : `📍 ${loc.name}`}
                    </label>
                  </div>
                  {childPlaces.length > 0 && (
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      {selectedChildCount}/{childPlaces.length} places
                    </span>
                  )}
                </div>

                {/* Nested Child Places */}
                {isExpanded && childPlaces.length > 0 && (
                  <div style={{ paddingLeft: '28px', marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {childPlaces.map(p => {
                      const isPlaceSelected = selectedItems.includes(`place:${p.id}`);
                      return (
                        <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.8rem', color: 'var(--text-primary)', padding: '2px 4px' }}>
                          <input
                            type="checkbox"
                            checked={isPlaceSelected}
                            onChange={() => onToggleItem(`place:${p.id}`)}
                          />
                          📍 {p.name}
                          {p.category && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '4px' }}>({p.category})</span>}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Standalone Places */}
        {filteredStandalonePlaces.length > 0 && (
          <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed var(--border-glass)' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px', paddingLeft: '6px' }}>
              📦 Unassigned / Other Places
            </div>
            <div style={{ paddingLeft: '14px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {filteredStandalonePlaces.map(p => (
                <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                  <input
                    type="checkbox"
                    checked={selectedItems.includes(`place:${p.id}`)}
                    onChange={() => onToggleItem(`place:${p.id}`)}
                  />
                  📍 {p.name}
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const DEFAULT_PLACE_CATEGORIES = [
  'Attraction', 'Activity', 'Beach', 'Cafe', 'Dining', 'Historical', 'Hotel',
  'Lodging', 'Market', 'Monuments', 'Museum', 'Nature', 'Park', 'Resort',
  'Restaurant', 'Shopping', 'Stay', 'Temple', 'Trek', 'Viewpoint', 'Waterfall',
  'Bar', 'Other'
];

// Subcomponent: Inline Single-Line Rule Creator Bar with Wrap-Around Chip Tags
const SentenceRuleCreatorBar = ({
  locations,
  places,
  tags,
  entityTags,
  customCategories,
  onAddRule,
  onDraftChange,
  buttonLabel = '+ Add Rule'
}) => {
  const [field, setField] = useState('Location');
  const [condition, setCondition] = useState('is');
  const [selectedValues, setSelectedValues] = useState([]);
  const [keywordInput, setKeywordInput] = useState('');
  const [isOpenPicker, setIsOpenPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const keywordInputRef = useRef(null);
  const pickerPanelRef = useRef(null);
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;

  useEffect(() => {
    if (!isOpenPicker) return;
    pickerPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpenPicker(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpenPicker]);

  // Build case-deduplicated place categories combining real places, custom place categories, and defaults
  const allCategoryOptions = useMemo(() => {
    const catMap = new Map();
    const upsertCategory = (rawName, incrementCount = false) => {
      const cleaned = String(rawName || '').trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      const existing = catMap.get(key);
      if (existing) {
        if (incrementCount) existing.count += 1;
        // Prefer Title-cased label over all-lowercase when both exist (e.g. 'Hotel' over 'hotel')
        if (existing.label === existing.label.toLowerCase() && cleaned !== cleaned.toLowerCase()) {
          existing.label = cleaned;
        }
      } else {
        catMap.set(key, { label: cleaned, count: incrementCount ? 1 : 0 });
      }
    };

    (places || []).forEach(p => upsertCategory(p?.category, true));
    (customCategories || [])
      .filter(c => !c?.type || c.type !== 'expense')
      .forEach(c => upsertCategory(c?.name, false));
    DEFAULT_PLACE_CATEGORIES.forEach(name => upsertCategory(name, false));

    return Array.from(catMap.values())
      .sort((a, b) => {
        if (a.count > 0 && b.count === 0) return -1;
        if (a.count === 0 && b.count > 0) return 1;
        if (b.count !== a.count) return b.count - a.count;
        return a.label.localeCompare(b.label);
      })
      .map(entry => ({
        id: entry.label,
        label: entry.label,
        count: entry.count,
        countLabel: entry.count === 1 ? '1 place' : `${entry.count} places`
      }));
  }, [places, customCategories]);

  // Annotate tags with effective non-folder location counts (direct + inherited from folders) so active tags surface first
  const tagOptions = useMemo(() => {
    const countsByTagId = new Map();
    const nonFolderLocs = (locations || []).filter(l => l.is_folder !== 1);
    nonFolderLocs.forEach(loc => {
      const effIds = getEffectiveTagIds(loc, false, locations, entityTags);
      effIds.forEach(tid => {
        countsByTagId.set(tid, (countsByTagId.get(tid) || 0) + 1);
      });
    });

    // Also include direct tags on places whose parent location wasn't counted
    const directEntityCounts = new Map();
    (entityTags || []).forEach(et => {
      if (!et) return;
      const tid = String(et.tag_id);
      directEntityCounts.set(tid, (directEntityCounts.get(tid) || 0) + 1);
    });

    return (tags || [])
      .map(t => {
        const effCount = countsByTagId.get(String(t.id)) || 0;
        const count = effCount > 0 ? effCount : (directEntityCounts.get(String(t.id)) || 0);
        return {
          id: t.id,
          label: t.name,
          count,
          countLabel: effCount > 0
            ? (effCount === 1 ? '1 location' : `${effCount} locations`)
            : (count > 0 ? `${count} tagged` : 'unused')
        };
      })
      .sort((a, b) => {
        if (a.count > 0 && b.count === 0) return -1;
        if (a.count === 0 && b.count > 0) return 1;
        if (b.count !== a.count) return b.count - a.count;
        return a.label.localeCompare(b.label);
      });
  }, [tags, locations, entityTags]);

  const locationOptions = useMemo(() => {
    return (locations || []).map(l => {
      const descIds = new Set(getDescendantLocationIds(l.id, locations).map(String));
      const placeCount = (places || []).filter(p => p.location_id != null && descIds.has(String(p.location_id))).length;
      return {
        id: l.id,
        label: l.is_folder === 1 ? `📁 ${l.name} (Folder)` : `📍 ${l.name}`,
        is_folder: l.is_folder === 1,
        name: l.name,
        count: placeCount,
        countLabel: placeCount === 1 ? '1 place' : `${placeCount} places`
      };
    });
  }, [locations, places]);

  const availableOptions = useMemo(() => {
    if (field === 'Location') return locationOptions;
    if (field === 'Category') return allCategoryOptions;
    if (field === 'Tag') return tagOptions;
    return [];
  }, [field, locationOptions, allCategoryOptions, tagOptions]);

  const filteredOptions = useMemo(() => {
    const rawQ = pickerSearch.trim();
    if (!rawQ) return availableOptions;
    return rankSimpleOptions(
      availableOptions,
      rawQ,
      (o) => o.name || String(o.label || '').replace(/^[📁📍]\s*/, '').replace(/\s*\(Folder\)$/, ''),
      (a, b) => (b.count || 0) - (a.count || 0) || String(a.label || '').localeCompare(String(b.label || ''))
    );
  }, [availableOptions, pickerSearch]);

  const currentDraftRule = useMemo(() => {
    if (field === 'Keyword') {
      const finalValues = keywordInput.split(',').map(s => s.trim()).filter(Boolean);
      if (finalValues.length === 0) return null;
      return { field, condition, values: finalValues, match_type: 'OR' };
    }
    if (selectedValues.length === 0) return null;
    return { field, condition, values: selectedValues, match_type: 'OR' };
  }, [field, condition, selectedValues, keywordInput]);

  useEffect(() => {
    onDraftChangeRef.current?.(currentDraftRule);
  }, [currentDraftRule]);

  useEffect(() => {
    return () => {
      onDraftChangeRef.current?.(null);
    };
  }, []);

  const handleFieldChange = (newField) => {
    setField(newField);
    setSelectedValues([]);
    setKeywordInput('');
    setPickerSearch('');
    setIsOpenPicker(false);
    onDraftChangeRef.current?.(null);
  };

  const toggleValue = (val) => {
    if (selectedValues.includes(val)) {
      setSelectedValues(selectedValues.filter(v => v !== val));
    } else {
      setSelectedValues([...selectedValues, val]);
    }
  };

  const handleAdd = () => {
    if (!currentDraftRule) {
      if (field === 'Keyword') {
        keywordInputRef.current?.focus();
      } else {
        setIsOpenPicker(true);
      }
      return;
    }

    onDraftChangeRef.current?.(null);
    onAddRule({
      id: generateUUID(),
      ...currentDraftRule
    });

    // Reset picker
    setSelectedValues([]);
    setKeywordInput('');
    setIsOpenPicker(false);
    setPickerSearch('');
  };

  const hasDraft = Boolean(currentDraftRule);
  const fieldPlural = field === 'Category' ? 'Categories' : `${field}s`;
  const fieldPluralLower = fieldPlural.toLowerCase();

  return (
    <div style={{ background: 'var(--bg-app)', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          + Add New Sentence Rule
        </span>
        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
          Select field, condition, and one or more values
        </span>
      </div>

      <div className="rule-creator-grid">
        {/* Tier 1 on mobile (Field + Condition) */}
        <div className="rule-creator-field-tier">
          {/* Field Selector */}
          <select
            value={field}
            onChange={(e) => handleFieldChange(e.target.value)}
            aria-label="Rule field"
            style={{ fontSize: '0.8rem', background: 'var(--bg-surface-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border-glass)', borderRadius: '6px', padding: '8px 10px', height: '38px', fontWeight: 600, cursor: 'pointer', width: '100%' }}
          >
            <option value="Location">📁 Location</option>
            <option value="Category">🏷️ Category</option>
            <option value="Tag">🔖 Tag</option>
            <option value="Keyword">✏️ Keyword</option>
          </select>

          {/* Condition Selector */}
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            aria-label="Rule condition"
            style={{ fontSize: '0.8rem', background: 'var(--bg-surface-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border-glass)', borderRadius: '6px', padding: '8px 10px', height: '38px', cursor: 'pointer', width: '100%' }}
          >
            <option value="is">is (IN)</option>
            <option value="is not">is not (NOT)</option>
          </select>
        </div>

        {/* Tier 2 on mobile (Value Selector + Add Button) */}
        <div className="rule-creator-actions-tier">
          {/* Value Selector (Wrap-around chip display) */}
          <div style={{ position: 'relative', width: '100%' }}>
            {field === 'Keyword' ? (
              <input
                ref={keywordInputRef}
                type="text"
                placeholder="e.g. beach, sunset, cafe (comma-separated)..."
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAdd(); } }}
                style={{ fontSize: '0.8rem', height: '38px', width: '100%', padding: '8px 12px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-glass)', borderRadius: '6px', color: 'var(--text-primary)' }}
              />
            ) : (
              <div
                role="button"
                tabIndex={0}
                aria-expanded={isOpenPicker}
                onClick={() => setIsOpenPicker(prev => !prev)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsOpenPicker(prev => !prev);
                  }
                }}
                style={{
                  minHeight: '38px', padding: '4px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'var(--bg-surface-elevated)',
                  border: isOpenPicker ? '1px solid var(--accent-primary)' : '1px solid var(--border-glass)',
                  borderRadius: '6px',
                  cursor: 'pointer', flexWrap: 'wrap', gap: '4px'
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center', flexGrow: 1 }}>
                  {selectedValues.length === 0 ? (
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', paddingLeft: '4px' }}>
                      Click to choose {fieldPluralLower}...
                    </span>
                  ) : (
                    selectedValues.map(v => {
                      const opt = availableOptions.find(o => o.id === v);
                      const label = opt ? opt.label : v;
                      return (
                        <span
                          key={v}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            background: 'rgba(6, 182, 212, 0.18)', border: '1px solid rgba(6, 182, 212, 0.35)',
                            color: 'var(--accent-secondary)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600
                          }}
                          onClick={(e) => { e.stopPropagation(); toggleValue(v); }}
                        >
                          &lt;{label}&gt;
                          <span style={{ fontSize: '0.85rem', fontWeight: 'bold', marginLeft: '2px', cursor: 'pointer' }}>&times;</span>
                        </span>
                      );
                    })
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0, paddingLeft: '4px' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', background: 'var(--bg-app)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--border-glass)' }}>
                    {selectedValues.length} selected
                  </span>
                  <ChevronDown
                    size={14}
                    style={{
                      color: 'var(--text-secondary)',
                      transform: isOpenPicker ? 'rotate(180deg)' : 'none',
                      transition: 'transform 0.15s ease'
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Add Button */}
          <button
            type="button"
            onClick={handleAdd}
            className="btn btn-primary rule-creator-add-btn"
            title={hasDraft ? 'Commit this rule to the list' : `Choose ${fieldPluralLower} first`}
            style={{
              height: '38px', fontSize: '0.8rem', padding: '0 16px', fontWeight: 700,
              display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap',
              opacity: hasDraft ? 1 : 0.72
            }}
          >
            {buttonLabel}
          </button>
        </div>
      </div>

      {/* Inline Non-Clipped Multi-Select Checklist Panel */}
      {field !== 'Keyword' && isOpenPicker && (
        <div
          ref={pickerPanelRef}
          className="rule-inline-picker-panel"
          style={{
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--accent-primary)',
            borderRadius: '8px',
            padding: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Select {fieldPlural} ({filteredOptions.length})
            </span>
            <button
              type="button"
              onClick={() => setIsOpenPicker(false)}
              aria-label="Close selector"
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '1.05rem', fontWeight: 'bold', lineHeight: 1 }}
            >
              &times;
            </button>
          </div>

          <input
            type="text"
            placeholder={`🔍 Search ${fieldPluralLower}...`}
            value={pickerSearch}
            onChange={(e) => setPickerSearch(e.target.value)}
            autoFocus
            style={{ fontSize: '0.78rem', height: '32px', padding: '6px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-glass)', borderRadius: '6px', color: 'var(--text-primary)' }}
          />

          <div style={{ overflowY: 'auto', maxHeight: '190px', display: 'flex', flexDirection: 'column', gap: '4px', paddingRight: '2px' }}>
            {filteredOptions.length === 0 ? (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center', padding: '12px' }}>
                No matching {fieldPluralLower} found
              </span>
            ) : (
              filteredOptions.map(opt => {
                const isChecked = selectedValues.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
                      fontSize: '0.78rem', cursor: 'pointer',
                      padding: '6px 8px', borderRadius: '6px',
                      background: isChecked ? 'rgba(6, 182, 212, 0.15)' : 'transparent',
                      border: isChecked ? '1px solid rgba(6, 182, 212, 0.35)' : '1px solid transparent',
                      color: isChecked ? 'var(--accent-secondary)' : 'var(--text-primary)'
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleValue(opt.id)}
                      />
                      <span style={{ fontWeight: isChecked ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {opt.label}
                      </span>
                    </span>
                    {opt.countLabel && (
                      <span style={{
                        fontSize: '0.68rem',
                        color: opt.count > 0 ? 'var(--text-secondary)' : 'var(--text-muted)',
                        opacity: opt.count > 0 ? 0.9 : 0.65,
                        whiteSpace: 'nowrap',
                        flexShrink: 0
                      }}>
                        {opt.countLabel}
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', borderTop: '1px solid var(--border-glass)', paddingTop: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {selectedValues.length} {selectedValues.length === 1 ? 'item' : 'items'} chosen
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setIsOpenPicker(false)}
                className="btn btn-secondary"
                style={{ fontSize: '0.74rem', padding: '4px 12px', height: '30px', fontWeight: 600, width: 'auto' }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleAdd}
                disabled={selectedValues.length === 0}
                className="btn btn-primary"
                style={{
                  fontSize: '0.75rem', padding: '4px 14px', height: '30px', fontWeight: 700, width: 'auto',
                  opacity: selectedValues.length === 0 ? 0.5 : 1
                }}
              >
                {buttonLabel}{selectedValues.length > 0 ? ` (${selectedValues.length})` : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Uncommitted Draft Reminder Banner */}
      {hasDraft && !isOpenPicker && (
        <div style={{
          fontSize: '0.74rem',
          padding: '6px 10px',
          borderRadius: '6px',
          background: 'rgba(245, 158, 11, 0.12)',
          border: '1px solid rgba(245, 158, 11, 0.35)',
          color: 'var(--warning)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap'
        }}>
          <span>Draft selected — click <b>{buttonLabel}</b> now, or it will be added automatically when you save.</span>
        </div>
      )}

      {/* Multiple selections OR helper text */}
      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
        <span>ℹ️ Note: Multiple selections within a single rule (e.g. &lt;Chennai, Surat&gt;) are always matched with <b>OR</b>. Location &amp; folder tags apply to child places too.</span>
      </div>
    </div>
  );
};

// Subcomponent: Auto-Group Rule Configuration UI (Option A: Tag-Chip Composer with Multi-Group Builder)
const AutoGroupRuleEditor = ({
  operator,
  setOperator,
  clauses,
  setClauses,
  groups,
  setGroups,
  outerJoin,
  setOuterJoin,
  locations,
  places,
  tags,
  customCategories,
  entityTags,
  onPendingDraftsChange,
  validationError
}) => {
  const [pendingDrafts, setPendingDrafts] = useState({});
  const onPendingDraftsChangeRef = useRef(onPendingDraftsChange);
  onPendingDraftsChangeRef.current = onPendingDraftsChange;

  const updatePendingDraft = (key, draftRule) => {
    setPendingDrafts(prev => {
      const prevStr = JSON.stringify(prev[key] || null);
      const nextStr = JSON.stringify(draftRule || null);
      if (prevStr === nextStr) return prev;
      const next = { ...prev };
      if (draftRule) {
        next[key] = draftRule;
      } else {
        delete next[key];
      }
      return next;
    });
  };

  useEffect(() => {
    onPendingDraftsChangeRef.current?.(pendingDrafts);
  }, [pendingDrafts]);

  const hasActiveDraft = useMemo(() => {
    if (operator !== 'ADVANCED') {
      return Boolean(pendingDrafts.flat && isValidSentenceRule(pendingDrafts.flat));
    }
    return groups.some(g => Boolean(pendingDrafts[g.id] && isValidSentenceRule(pendingDrafts[g.id])));
  }, [operator, pendingDrafts, groups]);

  // Construct live rule for real-time count (includes active uncommitted drafts for immediate feedback)
  const liveRule = useMemo(() => {
    const previewClauses = operator !== 'ADVANCED' && pendingDrafts.flat && isValidSentenceRule(pendingDrafts.flat)
      ? [...clauses, pendingDrafts.flat]
      : clauses;
    const previewGroups = operator === 'ADVANCED'
      ? groups.map(g => {
          const gDraft = pendingDrafts[g.id];
          if (gDraft && isValidSentenceRule(gDraft)) {
            return { ...g, rules: [...(g.rules || []), gDraft] };
          }
          return g;
        })
      : groups;

    return {
      type: 'auto',
      operator,
      outer_join: outerJoin,
      groups: previewGroups,
      clauses: previewClauses
    };
  }, [operator, outerJoin, groups, clauses, pendingDrafts]);

  const liveCounts = useMemo(() => {
    const res = evaluateAutoGroupRules([liveRule], locations, places, tags, entityTags);
    return {
      locationsCount: res.locations.length,
      placesCount: res.places.length
    };
  }, [liveRule, locations, places, tags, entityTags]);

  // Preserve rules cleanly when switching between Flat (OR/AND) and Advanced Groups
  const handleSwitchOperator = (nextOp) => {
    if (nextOp === operator) return;

    if (nextOp === 'ADVANCED') {
      const existingGroupHasRules = (groups || []).some(g => Array.isArray(g.rules) && g.rules.length > 0);
      if (!existingGroupHasRules && clauses.length > 0) {
        const firstGroup = groups[0] || { id: generateUUID(), name: 'Group 1', inner_join: 'AND', rules: [] };
        setGroups([
          {
            ...firstGroup,
            inner_join: operator === 'AND' ? 'AND' : 'OR',
            rules: [...clauses]
          },
          ...groups.slice(1)
        ]);
      }
    } else if (operator === 'ADVANCED') {
      if (clauses.length === 0) {
        const seen = new Set();
        const flattened = [];
        (groups || []).forEach(g => {
          (g.rules || []).forEach(r => {
            const rKey = r.id || JSON.stringify(r);
            if (!seen.has(rKey)) {
              seen.add(rKey);
              flattened.push(r);
            }
          });
        });
        if (flattened.length > 0) {
          setClauses(flattened);
        }
      }
    }

    setOperator(nextOp);
  };

  const addFlatClause = (newRule) => {
    setClauses([...clauses, newRule]);
  };

  const removeFlatClause = (id) => {
    setClauses(clauses.filter(c => c.id !== id));
  };

  const removeValueFromFlatClause = (clauseId, valToRemove) => {
    setClauses(clauses.map(c => {
      if (c.id === clauseId) {
        const remaining = c.values.filter(v => v !== valToRemove);
        return remaining.length > 0 ? { ...c, values: remaining } : null;
      }
      return c;
    }).filter(Boolean));
  };

  const addGroup = () => {
    setGroups([
      ...groups,
      {
        id: generateUUID(),
        name: `Group ${groups.length + 1}`,
        inner_join: 'AND',
        rules: []
      }
    ]);
  };

  const removeGroup = (groupId) => {
    if (groups.length <= 1) return;
    setGroups(groups.filter(g => g.id !== groupId));
    updatePendingDraft(groupId, null);
  };

  const updateGroupInnerJoin = (groupId, joinVal) => {
    setGroups(groups.map(g => g.id === groupId ? { ...g, inner_join: joinVal } : g));
  };

  const addRuleToGroup = (groupId, newRule) => {
    setGroups(groups.map(g => {
      if (g.id === groupId) {
        return { ...g, rules: [...(g.rules || []), newRule] };
      }
      return g;
    }));
  };

  const removeRuleFromGroup = (groupId, ruleId) => {
    setGroups(groups.map(g => {
      if (g.id === groupId) {
        return { ...g, rules: (g.rules || []).filter(r => r.id !== ruleId) };
      }
      return g;
    }));
  };

  const removeValueFromGroupRule = (groupId, ruleId, valToRemove) => {
    setGroups(groups.map(g => {
      if (g.id === groupId) {
        const updatedRules = (g.rules || []).map(r => {
          if (r.id === ruleId) {
            const remaining = r.values.filter(v => v !== valToRemove);
            return remaining.length > 0 ? { ...r, values: remaining } : null;
          }
          return r;
        }).filter(Boolean);
        return { ...g, rules: updatedRules };
      }
      return g;
    }));
  };

  const resolveValueLabel = (field, val) => {
    if (field === 'Location') {
      const loc = locations.find(l => String(l.id) === String(val) || (l.name || '').toLowerCase() === String(val).toLowerCase());
      if (!loc) return val;
      return loc.is_folder === 1 ? `📁 ${loc.name}` : `📍 ${loc.name}`;
    }
    if (field === 'Tag') {
      const t = tags.find(tg => String(tg.id) === String(val));
      return t ? t.name : val;
    }
    return val;
  };

  return (
    <div style={{ background: 'rgba(255,255,255,0.02)', padding: '18px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-glass)', marginBottom: 0 }}>
      {/* 3-Tier Match Operator Segmented Bar with Clear Solid Boundaries */}
      <div style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-primary)' }}>
            Rule Logic Mode
          </span>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: operator === 'ADVANCED' ? '#c084fc' : 'var(--accent-secondary)' }}>
            {operator === 'ADVANCED' ? '⚡ Advanced Compound Groups' : operator === 'AND' ? '● Match ALL Mode (AND)' : '● Match ANY Mode (OR)'}
          </span>
        </div>

        <div className="rule-operator-segmented-bar" style={{ background: 'var(--bg-app)', padding: '4px', borderRadius: '10px', border: '2px solid var(--border-glass)' }}>
          <button
            type="button"
            onClick={() => handleSwitchOperator('OR')}
            style={{
              padding: '8px 12px', fontSize: '0.82rem', borderRadius: '6px', cursor: 'pointer',
              background: operator === 'OR' ? 'var(--accent-primary)' : 'transparent',
              color: operator === 'OR' ? '#ffffff' : 'var(--text-secondary)',
              border: operator === 'OR' ? '1px solid var(--accent-primary)' : '1px solid transparent',
              fontWeight: 700, transition: 'all 0.15s'
            }}
          >
            Match ANY (Flat OR)
          </button>
          <button
            type="button"
            onClick={() => handleSwitchOperator('AND')}
            style={{
              padding: '8px 12px', fontSize: '0.82rem', borderRadius: '6px', cursor: 'pointer',
              background: operator === 'AND' ? 'var(--accent-primary)' : 'transparent',
              color: operator === 'AND' ? '#ffffff' : 'var(--text-secondary)',
              border: operator === 'AND' ? '1px solid var(--accent-primary)' : '1px solid transparent',
              fontWeight: 700, transition: 'all 0.15s'
            }}
          >
            Match ALL (Flat AND)
          </button>
          <button
            type="button"
            onClick={() => handleSwitchOperator('ADVANCED')}
            style={{
              padding: '8px 12px', fontSize: '0.82rem', borderRadius: '6px', cursor: 'pointer',
              background: operator === 'ADVANCED' ? 'rgba(168, 85, 247, 0.9)' : 'transparent',
              color: operator === 'ADVANCED' ? '#ffffff' : 'var(--text-secondary)',
              border: operator === 'ADVANCED' ? '1px solid #c084fc' : '1px solid transparent',
              fontWeight: 700, transition: 'all 0.15s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'
            }}
          >
            <Sparkles size={14} /> ⚡ Advanced Groups
          </button>
        </div>

        {/* Informational Subtext */}
        <div style={{ marginTop: '8px', fontSize: '0.72rem', color: 'var(--text-muted)', padding: '0 4px' }}>
          {operator === 'OR' && '• Item matches if ANY sentence rule is satisfied. Multiple values in a rule match with OR.'}
          {operator === 'AND' && '• Item must satisfy ALL sentence rules simultaneously. Multiple values in a rule match with OR.'}
          {operator === 'ADVANCED' && '• Group multiple rules together with compound group logic (e.g. Group 1 OR Group 2).'}
        </div>
      </div>

      {/* FLAT CLAUSES VIEW (OR / AND) */}
      {operator !== 'ADVANCED' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Active Clauses List with Wrap-Around Chip Tags */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {clauses.length === 0 ? (
              <div style={{ padding: '20px', border: '2px dashed var(--border-glass)', borderRadius: '8px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                No filter rules added yet. Use the composer below to add your first sentence rule.
              </div>
            ) : (
              clauses.map((c, idx) => {
                const isLast = idx === clauses.length - 1;
                const icon = c.field === 'Location' ? '📁' : c.field === 'Category' ? '🏷️' : c.field === 'Tag' ? '🔖' : '✏️';
                return (
                  <React.Fragment key={c.id || idx}>
                    <div className="rule-row-card" style={{
                      padding: '10px 14px',
                      background: 'var(--bg-app)', border: '1px solid var(--border-glass)', borderRadius: '8px', fontSize: '0.82rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flexGrow: 1 }}>
                        <span style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: '4px', background: 'var(--bg-surface-elevated)', color: 'var(--text-secondary)', fontFamily: 'monospace', fontWeight: 600 }}>
                          [Rule {idx + 1}]
                        </span>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          {icon} &lt;{c.field}&gt;
                        </span>
                        <span style={{ color: 'var(--text-secondary)', fontFamily: 'monospace', fontWeight: 600 }}>{c.condition || 'is'}</span>
                        
                        {/* Wrap-around chip tags with individual remove */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                          {c.values.map((v, vIdx) => (
                            <span
                              key={vIdx}
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: '4px',
                                padding: '3px 8px', borderRadius: '4px',
                                background: 'rgba(6, 182, 212, 0.15)', border: '1px solid rgba(6, 182, 212, 0.35)',
                                color: 'var(--accent-secondary)', fontWeight: 600, fontSize: '0.78rem'
                              }}
                            >
                              &lt;{resolveValueLabel(c.field, v)}&gt;
                              <button
                                type="button"
                                onClick={() => removeValueFromFlatClause(c.id, v)}
                                style={{ background: 'none', border: 'none', color: 'var(--accent-secondary)', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 'bold', padding: 0, marginLeft: '2px' }}
                                title="Remove this value"
                              >
                                &times;
                              </button>
                            </span>
                          ))}
                        </div>

                        {c.values.length > 1 && (
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace', fontWeight: 600 }}>(OR)</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFlatClause(c.id)}
                        className="rule-row-delete-btn"
                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '1.2rem', padding: '0 6px', fontWeight: 'bold' }}
                        title="Remove entire rule"
                      >
                        &times;
                      </button>
                    </div>

                    {!isLast && (
                      <div style={{ display: 'flex', justifyContent: 'center', margin: '2px 0' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 14px', borderRadius: '12px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-glass)', color: operator === 'AND' ? 'var(--accent-primary)' : 'var(--accent-secondary)' }}>
                          ({operator})
                        </span>
                      </div>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </div>

          {/* Single-line Adder */}
          <SentenceRuleCreatorBar
            locations={locations}
            places={places}
            tags={tags}
            entityTags={entityTags}
            customCategories={customCategories}
            onAddRule={addFlatClause}
            onDraftChange={(draft) => updatePendingDraft('flat', draft)}
            buttonLabel="+ Add Rule"
          />
        </div>
      )}

      {/* ADVANCED MULTI-GROUP VIEW */}
      {operator === 'ADVANCED' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Outer Join Setting Pill Bar */}
          <div className="rule-group-outer-join-bar" style={{ padding: '10px 14px', background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.3)', borderRadius: '8px' }}>
            <span style={{ fontSize: '0.8rem', color: '#c084fc', fontWeight: 700 }}>Combine Groups with:</span>
            <div style={{ display: 'flex', gap: '16px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="outer_join"
                  checked={outerJoin === 'OR'}
                  onChange={() => setOuterJoin('OR')}
                />
                <span style={{ fontWeight: 700, color: outerJoin === 'OR' ? 'var(--warning)' : 'var(--text-secondary)' }}>OR (Match Any Group)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="outer_join"
                  checked={outerJoin === 'AND'}
                  onChange={() => setOuterJoin('AND')}
                />
                <span style={{ fontWeight: 700, color: outerJoin === 'AND' ? 'var(--accent-secondary)' : 'var(--text-secondary)' }}>AND (Match All Groups)</span>
              </label>
            </div>
          </div>

          {/* Groups List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {groups.map((group, gIdx) => {
              const isLastGroup = gIdx === groups.length - 1;
              const groupRules = group.rules || [];

              return (
                <React.Fragment key={group.id || gIdx}>
                  <div style={{ background: 'var(--bg-app)', border: '2px solid rgba(168, 85, 247, 0.25)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.25)' }}>
                    {/* Group Header */}
                    <div className="rule-group-header" style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#c084fc', background: 'rgba(168, 85, 247, 0.18)', border: '1px solid rgba(168, 85, 247, 0.4)', padding: '3px 10px', borderRadius: '6px', fontFamily: 'monospace' }}>
                          [GROUP {gIdx + 1}]
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          <span>Match:</span>
                          <select
                            value={group.inner_join || 'AND'}
                            onChange={(e) => updateGroupInnerJoin(group.id, e.target.value)}
                            style={{ fontSize: '0.78rem', background: 'var(--bg-surface-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border-glass)', borderRadius: '4px', padding: '3px 8px', fontWeight: 700 }}
                          >
                            <option value="AND">ALL rules in group (AND)</option>
                            <option value="OR">ANY rule in group (OR)</option>
                          </select>
                        </div>
                      </div>

                      {groups.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeGroup(group.id)}
                          style={{ background: 'none', border: 'none', color: 'var(--error)', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Trash2 size={13} /> Delete Group
                        </button>
                      )}
                    </div>

                    {/* Sentence Rules Inside Group */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {groupRules.length === 0 ? (
                        <div style={{ padding: '12px', border: '1px dashed var(--border-glass)', borderRadius: '6px', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          No rules in this group yet. Add a sentence rule below.
                        </div>
                      ) : (
                        groupRules.map((r, rIdx) => {
                          const isLastRule = rIdx === groupRules.length - 1;
                          const icon = r.field === 'Location' ? '📁' : r.field === 'Category' ? '🏷️' : r.field === 'Tag' ? '🔖' : '✏️';
                          return (
                            <React.Fragment key={r.id || rIdx}>
                              <div className="rule-row-card" style={{
                                padding: '8px 12px',
                                background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-glass)', borderRadius: '6px', fontSize: '0.8rem'
                              }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flexGrow: 1 }}>
                                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'monospace', fontWeight: 600 }}>Rule {rIdx + 1}</span>
                                  <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{icon} &lt;{r.field}&gt;</span>
                                  <span style={{ color: 'var(--text-secondary)', fontFamily: 'monospace', fontWeight: 600 }}>{r.condition || 'is'}</span>
                                  
                                  {/* Wrap-around chip tags with individual remove */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                    {r.values.map((v, vIdx) => (
                                      <span
                                        key={vIdx}
                                        style={{
                                          display: 'inline-flex', alignItems: 'center', gap: '4px',
                                          padding: '2px 7px', borderRadius: '4px',
                                          background: 'rgba(6, 182, 212, 0.15)', border: '1px solid rgba(6, 182, 212, 0.35)',
                                          color: 'var(--accent-secondary)', fontWeight: 600, fontSize: '0.75rem'
                                        }}
                                      >
                                        &lt;{resolveValueLabel(r.field, v)}&gt;
                                        <button
                                          type="button"
                                          onClick={() => removeValueFromGroupRule(group.id, r.id, v)}
                                          style={{ background: 'none', border: 'none', color: 'var(--accent-secondary)', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 'bold', padding: 0, marginLeft: '2px' }}
                                          title="Remove this value"
                                        >
                                          &times;
                                        </button>
                                      </span>
                                    ))}
                                  </div>

                                  {r.values.length > 1 && (
                                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'monospace', fontWeight: 600 }}>(OR)</span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => removeRuleFromGroup(group.id, r.id)}
                                  className="rule-row-delete-btn"
                                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '1.1rem', padding: '0 4px', fontWeight: 'bold' }}
                                  title="Remove rule"
                                >
                                  &times;
                                </button>
                              </div>

                              {!isLastRule && (
                                <div style={{ display: 'flex', justifyContent: 'center', margin: '2px 0' }}>
                                  <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', background: 'var(--bg-app)', border: '1px solid var(--border-glass)', color: 'var(--text-secondary)' }}>
                                    ({group.inner_join || 'AND'})
                                  </span>
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })
                      )}
                    </div>

                    {/* Single-line Adder for this Group */}
                    <SentenceRuleCreatorBar
                      locations={locations}
                      places={places}
                      tags={tags}
                      entityTags={entityTags}
                      customCategories={customCategories}
                      onAddRule={(newRule) => addRuleToGroup(group.id, newRule)}
                      onDraftChange={(draft) => updatePendingDraft(group.id, draft)}
                      buttonLabel="+ Add to Group"
                    />
                  </div>

                  {!isLastGroup && (
                    <div style={{ display: 'flex', justifyContent: 'center', margin: '6px 0' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 800, padding: '4px 18px', borderRadius: '20px', background: outerJoin === 'OR' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(6, 182, 212, 0.2)', border: `2px solid ${outerJoin === 'OR' ? 'rgba(245, 158, 11, 0.5)' : 'rgba(6, 182, 212, 0.5)'}`, color: outerJoin === 'OR' ? 'var(--warning)' : 'var(--accent-secondary)', boxShadow: '0 4px 10px rgba(0,0,0,0.3)' }}>
                        ({outerJoin})
                      </span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Add Another Group Button */}
          <button
            type="button"
            onClick={addGroup}
            className="btn btn-secondary"
            style={{ width: '100%', fontSize: '0.82rem', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', border: '2px dashed rgba(168, 85, 247, 0.4)', borderRadius: '10px', color: '#c084fc', fontWeight: 700 }}
          >
            <Plus size={16} /> + Add Another Condition Group
          </button>
        </div>
      )}

      {/* Validation Error Banner */}
      {validationError && (
        <div role="alert" style={{
          marginTop: '12px',
          padding: '10px 12px',
          borderRadius: '8px',
          background: 'rgba(239, 68, 68, 0.14)',
          border: '1px solid rgba(239, 68, 68, 0.4)',
          color: 'var(--error)',
          fontSize: '0.8rem',
          fontWeight: 600
        }}>
          ⚠️ {validationError}
        </div>
      )}

      {/* Live Match Count Preview Bar */}
      <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px dashed var(--border-glass)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: liveCounts.locationsCount > 0 || liveCounts.placesCount > 0 ? 'var(--success)' : 'var(--warning)', display: 'inline-block' }}></span>
          Live Filter Result{hasActiveDraft ? ' (includes draft)' : ''}:
        </span>
        <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
          {liveCounts.locationsCount} {liveCounts.locationsCount === 1 ? 'Location' : 'Locations'} &bull; {liveCounts.placesCount} {liveCounts.placesCount === 1 ? 'Place' : 'Places of visit'}
        </span>
      </div>
    </div>
  );
};

export default function Collections({ token, selectedCol, setSelectedCol, onNavigateToLocation }) {
  // Dexie query
  const collections = useLiveQuery(() => db.collections.toArray()) || [];
  const allLocationsRaw = useLiveQuery(() => db.locations.toArray()) || [];
  const locations = allLocationsRaw.filter(l => Number(l.is_archived) !== 1 && Number(l.is_shared_external) !== 1);
  const allPlacesRaw = useLiveQuery(() => db.places.toArray()) || [];
  const places = allPlacesRaw.filter(p => Number(p.is_archived) !== 1 && Number(p.is_shared_external) !== 1);
  const tags = useLiveQuery(() => db.tags.toArray()) || [];
  const entityTags = useLiveQuery(() => db.entity_tags.toArray()) || [];
  const customCategories = useLiveQuery(() => db.custom_categories.toArray()) || [];
  const photos = useLiveQuery(() => db.entity_photos.toArray()) || [];

  const getFeaturedPhoto = (entityId) => {
    const normalize = (raw) => {
      if (!raw || typeof raw !== 'string') return '';
      let url = raw.trim();
      if (!url) return '';
      if (!url.startsWith('http') && !url.startsWith('data:') && !url.startsWith('/')) url = '/' + url;
      return url;
    };
    const isLegacyWikiPng = (url) => /\/uploads\/(?:wiki-[^/?#]+\.png|flag-[^/?#]+)(?:[?#]|$)/i.test(url);

    const loc = locations.find(l => l.id === entityId);
    const selfUrl = normalize(loc?.local_file_data);
    if (selfUrl && !(loc?.is_folder === 1 && isLegacyWikiPng(selfUrl))) {
      return selfUrl;
    }

    if (loc?.is_folder === 1) {
      const descIds = getDescendantLocationIds(loc.id, locations);
      for (const dId of descIds) {
        if (String(dId) === String(loc.id)) continue;
        const childLoc = locations.find(l => String(l.id) === String(dId));
        const childUrl = normalize(childLoc?.local_file_data);
        if (childUrl && !isLegacyWikiPng(childUrl)) return childUrl;
      }
      if (selfUrl) return selfUrl;
    }

    const photo = photos.find(p => p.entity_id === entityId);
    const photoUrl = normalize(photo?.file_path);
    if (photoUrl) return photoUrl;

    const childPlace = places.find(p => p.location_id === entityId && p.local_file_data);
    const placeUrl = normalize(childPlace?.local_file_data);
    if (placeUrl) return placeUrl;

    return 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?q=80&w=600';
  };

  // System Defined Collections
  const systemCollections = [
    {
      id: 'system-visited',
      name: 'Visited Places',
      isSystem: true,
      description: 'Automatically shows all visited places and locations'
    },
    {
      id: 'system-not-visited',
      name: 'Bucket List (Not Visited)',
      isSystem: true,
      description: 'Automatically shows places and locations you have not visited yet'
    }
  ];
  const allCollections = [...systemCollections, ...collections];

  // Add Form Local State
  const [showAddForm, setShowAddForm] = useState(false);
  const [expandedColLocIds, setExpandedColLocIds] = useState({});
  const [colName, setColName] = useState('');
  
  // Rule based auto classification (Add Form)
  const [isAuto, setIsAuto] = useState(false);
  const [ruleOperator, setRuleOperator] = useState('OR'); // 'OR' | 'AND' | 'ADVANCED'
  const [clauses, setClauses] = useState([]);
  const [groups, setGroups] = useState([
    { id: generateUUID(), name: 'Group 1', inner_join: 'AND', rules: [] }
  ]);
  const [outerJoin, setOuterJoin] = useState('OR');
  const [addPendingDrafts, setAddPendingDrafts] = useState({});
  const [addRuleError, setAddRuleError] = useState('');

  // Manual list (Add Form)
  const [selectedLocs, setSelectedLocs] = useState([]);

  // Edit Collection states
  const [showEditForm, setShowEditForm] = useState(false);
  const [editColName, setEditColName] = useState('');
  const [editIsAuto, setEditIsAuto] = useState(false);
  const [editRuleOperator, setEditRuleOperator] = useState('OR');
  const [editClauses, setEditClauses] = useState([]);
  const [editGroups, setEditGroups] = useState([]);
  const [editOuterJoin, setEditOuterJoin] = useState('OR');
  const [editPendingDrafts, setEditPendingDrafts] = useState({});
  const [editRuleError, setEditRuleError] = useState('');

  // Manual list (Edit Form)
  const [editSelectedLocs, setEditSelectedLocs] = useState([]);

  // Resolve freshest synced copy of the open collection
  const activeCol = selectedCol
    ? (allCollections.find(c => String(c.id) === String(selectedCol.id)) || selectedCol)
    : null;

  // Helper: Flush any valid uncommitted composer drafts into clauses/groups on Save
  const buildAutoRulesWithDrafts = (op, baseClauses, baseGroups, baseOuterJoin, pendingDraftsObj) => {
    let finalClauses = Array.isArray(baseClauses) ? [...baseClauses] : [];
    let finalGroups = Array.isArray(baseGroups) ? baseGroups.map(g => ({ ...g, rules: [...(g.rules || [])] })) : [];

    if (op !== 'ADVANCED') {
      const flatDraft = pendingDraftsObj?.flat;
      if (flatDraft && isValidSentenceRule(flatDraft)) {
        finalClauses.push({ id: generateUUID(), ...flatDraft });
      }
    } else {
      finalGroups = finalGroups.map(g => {
        const gDraft = pendingDraftsObj?.[g.id];
        if (gDraft && isValidSentenceRule(gDraft)) {
          return { ...g, rules: [...(g.rules || []), { id: generateUUID(), ...gDraft }] };
        }
        return g;
      });
    }

    return [{
      type: 'auto',
      operator: op,
      clauses: finalClauses,
      groups: finalGroups,
      outer_join: baseOuterJoin
    }];
  };

  const [colFilter, setColFilter] = useState('ALL'); // 'ALL', 'MANUAL', 'AUTO', 'SYSTEM'
  const [colSearchQuery, setColSearchQuery] = useState('');
  const [colSortBy, setColSortBy] = useState('default'); // 'default' | 'name-asc' | 'items-desc'
  const [colSearchSortOverride, setColSearchSortOverride] = useState(null); // null = automatic relevance while searching
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    if (!colSearchQuery.trim() && colSearchSortOverride !== null) {
      setColSearchSortOverride(null);
    }
  }, [colSearchQuery, colSearchSortOverride]);
  const [coverPickerCol, setCoverPickerCol] = useState(null);
  const [brokenCoverIds, setBrokenCoverIds] = useState({});

  // Bulk Selection & Delete states
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedColIds, setSelectedColIds] = useState([]);

  const handleSaveCollectionCover = async (targetCol, newCoverUrl) => {
    if (!targetCol || targetCol.isSystem) return;
    const updatedCol = {
      ...targetCol,
      cover_image: newCoverUrl ? String(newCoverUrl).trim() : null
    };
    await queueSyncAction('collections', 'update', updatedCol);
    setBrokenCoverIds(prev => {
      if (!prev[targetCol.id]) return prev;
      const next = { ...prev };
      delete next[targetCol.id];
      return next;
    });
    if (selectedCol && String(selectedCol.id) === String(targetCol.id)) {
      setSelectedCol(updatedCol);
    }
  };

  const toggleCollectionSelect = (colId) => {
    setSelectedColIds(prev => 
      prev.includes(colId) ? prev.filter(id => id !== colId) : [...prev, colId]
    );
  };

  const handleBulkDeleteCollections = async () => {
    if (selectedColIds.length === 0) return;
    const count = selectedColIds.length;
    const confirmMsg = `Are you sure you want to delete ${count} selected collection(s)? (Underlying locations and places will not be deleted)`;
    if (window.confirm(confirmMsg)) {
      for (const id of selectedColIds) {
        await queueSyncAction('collections', 'delete', { id });
      }
      setSelectedColIds([]);
      setIsSelectMode(false);
    }
  };

  // Filter Locations belonging to a collection
  const getCollectionItems = (col) => {
    if (col.id === 'system-visited') {
      const visitedPlaces = places.filter(p => p.visited === 1);
      const visitedPlaceLocationIds = Array.from(new Set(visitedPlaces.map(p => p.location_id)));
      const matchedLocs = locations.filter(loc => loc.visited === 1 || visitedPlaceLocationIds.includes(loc.id));
      return { locations: matchedLocs, places: visitedPlaces };
    }
    if (col.id === 'system-not-visited') {
      const unvisitedPlaces = places.filter(p => p.visited !== 1);
      const unvisitedPlaceLocationIds = Array.from(new Set(unvisitedPlaces.map(p => p.location_id)));
      const matchedLocs = locations.filter(loc => (loc.visited !== 1) || unvisitedPlaceLocationIds.includes(loc.id));
      return { locations: matchedLocs, places: unvisitedPlaces };
    }

    const rules = parseCollectionJsonArray(col.rules);
    const manualIds = parseCollectionJsonArray(col.manual_location_ids);

    if (rules.length > 0 && rules[0]?.type !== 'manual') {
      return evaluateAutoGroupRules(rules, locations, places, tags, entityTags);
    } else {
      // Manual list (extract locations and places based on prefixes)
      const locIds = manualIds.map(String).filter(id => id.startsWith('loc:') || (!id.startsWith('loc:') && !id.startsWith('place:'))).map(id => id.replace(/^loc:/, ''));
      const placeIds = manualIds.map(String).filter(id => id.startsWith('place:')).map(id => id.replace(/^place:/, ''));

      const expandedLocIds = [];
      locIds.forEach(id => {
        getDescendantLocationIds(id, locations).forEach(dId => expandedLocIds.push(String(dId)));
      });
      const expandedSet = new Set(expandedLocIds);
      const placeIdSet = new Set(placeIds);

      const matchedLocs = locations.filter(loc => expandedSet.has(String(loc.id)));
      const matchedPlaces = places.filter(p => placeIdSet.has(String(p.id)) || (p.location_id != null && expandedSet.has(String(p.location_id))));

      return { locations: matchedLocs, places: matchedPlaces };
    }
  };

  const getCollectionLocations = (col) => {
    return getCollectionItems(col).locations;
  };

  const handleCreateCollection = async (e) => {
    e.preventDefault();
    if (!colName.trim()) return;

    let rulesArray = null;
    let manualIdsArray = null;

    if (isAuto) {
      rulesArray = buildAutoRulesWithDrafts(ruleOperator, clauses, groups, outerJoin, addPendingDrafts);
      if (!hasConfiguredAutoRules(rulesArray)) {
        setAddRuleError('Please add at least one filter rule (Location, Category, Tag, or Keyword) before saving.');
        return;
      }
    } else {
      manualIdsArray = selectedLocs;
    }

    setAddRuleError('');
    const newColId = generateUUID();
    const newCol = {
      id: newColId,
      name: colName,
      rules: rulesArray,
      manual_location_ids: manualIdsArray
    };

    await queueSyncAction('collections', 'insert', newCol);

    // Reset Form
    setColName('');
    setIsAuto(false);
    setRuleOperator('OR');
    setClauses([]);
    setGroups([{ id: generateUUID(), name: 'Group 1', inner_join: 'AND', rules: [] }]);
    setOuterJoin('OR');
    setAddPendingDrafts({});
    setAddRuleError('');
    setSelectedLocs([]);
    setShowAddForm(false);
  };

  const toggleLocationSelection = (locId) => {
    const prefixed = locId.startsWith('loc:') || locId.startsWith('place:') ? locId : `loc:${locId}`;
    if (selectedLocs.includes(prefixed)) {
      setSelectedLocs(selectedLocs.filter(id => id !== prefixed));
    } else {
      setSelectedLocs([...selectedLocs, prefixed]);
    }
  };

  const handleDeleteCollection = async (colId) => {
    if (window.confirm('Delete this collection? (Locations will not be deleted)')) {
      await queueSyncAction('collections', 'delete', { id: colId });
      setSelectedCol(null);
    }
  };

  const handleStartEditCollection = () => {
    const targetCol = activeCol;
    if (!targetCol) return;
    setEditColName(targetCol.name);
    setEditPendingDrafts({});
    setEditRuleError('');

    const rules = parseCollectionJsonArray(targetCol.rules);
    const manualIds = parseCollectionJsonArray(targetCol.manual_location_ids);
    
    if (rules.length > 0 && rules[0]?.type !== 'manual') {
      const r = rules[0];
      setEditIsAuto(true);
      setEditRuleOperator(r.operator || 'OR');
      
      // Hydrate clauses or convert legacy criteria
      if (Array.isArray(r.clauses) && r.clauses.length > 0) {
        setEditClauses(r.clauses);
      } else {
        setEditClauses(extractLegacyClauses(r, generateUUID));
      }

      // Hydrate groups (including legacy criteria inside Advanced groups)
      if (Array.isArray(r.groups) && r.groups.length > 0) {
        setEditGroups(r.groups.map((g, idx) => ({
          id: g.id || generateUUID(),
          name: g.name || `Group ${idx + 1}`,
          inner_join: g.inner_join || g.operator || 'AND',
          rules: (Array.isArray(g.rules) && g.rules.length > 0) ? g.rules : extractLegacyClauses(g, generateUUID)
        })));
      } else {
        setEditGroups([{ id: generateUUID(), name: 'Group 1', inner_join: 'AND', rules: [] }]);
      }

      setEditOuterJoin(r.outer_join || r.group_combine_op || 'OR');
      setEditSelectedLocs([]);
    } else {
      setEditIsAuto(false);
      setEditRuleOperator('OR');
      setEditClauses([]);
      setEditGroups([{ id: generateUUID(), name: 'Group 1', inner_join: 'AND', rules: [] }]);
      setEditOuterJoin('OR');
      setEditSelectedLocs(manualIds);
    }
    setShowEditForm(true);
  };

  const handleSaveEditCollection = async (e) => {
    e.preventDefault();
    const targetCol = activeCol;
    if (!targetCol || !editColName.trim()) return;

    let rulesArray = null;
    let manualIdsArray = null;

    if (editIsAuto) {
      rulesArray = buildAutoRulesWithDrafts(editRuleOperator, editClauses, editGroups, editOuterJoin, editPendingDrafts);
      if (!hasConfiguredAutoRules(rulesArray)) {
        setEditRuleError('Please add at least one filter rule (Location, Category, Tag, or Keyword) before saving.');
        return;
      }
    } else {
      manualIdsArray = editSelectedLocs;
    }

    setEditRuleError('');
    const updatedCol = {
      ...targetCol,
      name: editColName,
      rules: rulesArray,
      manual_location_ids: manualIdsArray
    };

    await queueSyncAction('collections', 'update', updatedCol);
    setSelectedCol(updatedCol);
    setEditPendingDrafts({});
    setShowEditForm(false);
  };

  const toggleEditLocationSelection = (locId) => {
    const prefixed = locId.startsWith('loc:') || locId.startsWith('place:') ? locId : `loc:${locId}`;
    if (editSelectedLocs.includes(prefixed)) {
      setEditSelectedLocs(editSelectedLocs.filter(id => id !== prefixed));
    } else {
      setEditSelectedLocs([...editSelectedLocs, prefixed]);
    }
  };

  const renderCoverPickerModal = () => {
    if (!coverPickerCol) return null;
    const latestCol = allCollections.find(c => String(c.id) === String(coverPickerCol.id)) || coverPickerCol;
    const colItems = getCollectionItems(latestCol);
    const candidatePhotos = collectCollectionCandidatePhotos({ colItems, locations, places, photos });
    const currentCover = resolveCollectionCover({ collection: latestCol, colItems, locations, places, photos });
    return (
      <CollectionCoverPickerModal
        isOpen={Boolean(coverPickerCol)}
        collection={latestCol}
        currentCover={currentCover}
        candidatePhotos={candidatePhotos}
        token={token}
        onSave={(newUrl) => handleSaveCollectionCover(latestCol, newUrl)}
        onClose={() => setCoverPickerCol(null)}
      />
    );
  };

  if (activeCol) {
    const parsedDetailRules = parseCollectionJsonArray(activeCol.rules);
    const isDetailAuto = !activeCol.isSystem && parsedDetailRules.length > 0 && parsedDetailRules[0]?.type !== 'manual';
    const isDetailAdv = isDetailAuto && parsedDetailRules[0]?.operator === 'ADVANCED';
    const detailRuleSummary = isDetailAuto ? summarizeAutoGroupRules(parsedDetailRules, locations, tags) : { hasRules: false, summary: '' };
    const detailColItems = getCollectionItems(activeCol);
    const detailCover = resolveCollectionCover({ collection: activeCol, colItems: detailColItems, locations, places, photos });
    const showDetailHeroImg = Boolean(detailCover.url) && !brokenCoverIds[activeCol.id];
    const detailTotalPlaces = detailColItems.places.length;

    return (
      <div className="container container-wide-shell">
        {/* Scroll-away Cinematic Cover Hero Banner (matching Specific Trip Plan) */}
        <header className="trip-hero-banner no-print" style={{ marginBottom: '22px' }}>
          {showDetailHeroImg ? (
            <img
              src={detailCover.url}
              alt=""
              className="trip-hero-bg-img"
              fetchpriority="high"
              onError={() => {
                setBrokenCoverIds(prev => ({ ...prev, [activeCol.id]: true }));
              }}
            />
          ) : (
            <div className="trip-hero-bg-gradient" style={{ background: detailCover.fallbackGradient }} aria-hidden="true" />
          )}
          <div className="trip-hero-scrim" aria-hidden="true" />

          {/* Top Row: Back + Collection Type Pill + Frosted Change Cover */}
          <div className="trip-hero-top-bar">
            <div className="trip-poster-badges">
              <button
                type="button"
                className="trip-hero-cover-btn mobile-icon-btn"
                onClick={() => setSelectedCol(null)}
                aria-label="Back to Collections"
                title="Back to Collections"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span className="mobile-btn-label">Collections</span>
              </button>
              {activeCol.isSystem ? (
                <span className="trip-glass-pill" style={{ background: 'rgba(245, 158, 11, 0.82)', color: '#111827', borderColor: 'rgba(254, 243, 199, 0.45)' }}>
                  ★ System
                </span>
              ) : isDetailAuto ? (
                <span className="trip-glass-pill is-shared">
                  <Sparkles size={11} aria-hidden="true" />
                  {isDetailAdv ? 'Auto (Advanced)' : 'Auto-Group'}
                </span>
              ) : (
                <span className="trip-glass-pill">
                  Manual
                </span>
              )}
            </div>

            {!activeCol.isSystem && (
              <button
                type="button"
                className="trip-hero-cover-btn mobile-icon-btn"
                onClick={() => setCoverPickerCol(activeCol)}
                aria-label="Change Cover"
                title="Customize Collection Cover Photo"
              >
                <ImageIcon size={15} aria-hidden="true" />
                <span className="mobile-btn-label">Change Cover</span>
              </button>
            )}
          </div>

          {/* Bottom Row: Collection Title & Places Count + Frosted Actions */}
          <div className="trip-hero-content-row">
            <div className="trip-hero-identity">
              <div className="trip-hero-title-row">
                <h2 className="trip-hero-title">{activeCol.name}</h2>
              </div>
              <div className="trip-hero-meta-row">
                <span>{detailTotalPlaces} {detailTotalPlaces === 1 ? 'place' : 'places'} of visit</span>
                {activeCol.description && <span>{activeCol.description}</span>}
              </div>
            </div>

            {!activeCol.isSystem && (
              <div className="trip-hero-actions">
                <button
                  type="button"
                  className="trip-hero-btn mobile-icon-btn"
                  onClick={handleStartEditCollection}
                  aria-label="Edit Collection"
                  title="Edit Collection"
                >
                  <Edit size={15} aria-hidden="true" />
                  <span className="mobile-btn-label">Edit Collection</span>
                </button>
                <button
                  type="button"
                  className="trip-hero-icon-btn is-danger-hero"
                  onClick={() => handleDeleteCollection(activeCol.id)}
                  title="Delete Collection"
                  aria-label="Delete Collection"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Details Content in Side-by-Side Grid */}
        <div className="location-detail-grid">
          {/* Left Column: Details & Locations List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
            {isDetailAuto && detailRuleSummary.hasRules && (
              <div style={{ background: 'rgba(6, 182, 212, 0.10)', padding: '12px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(6, 182, 212, 0.25)' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--accent-secondary)', fontWeight: 600 }}>
                  💡 Auto-Group Rule Active
                </span>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>
                  {detailRuleSummary.summary}
                </p>
              </div>
            )}

            {isDetailAuto && !detailRuleSummary.hasRules && (
              <div style={{ background: 'rgba(245, 158, 11, 0.12)', padding: '12px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(245, 158, 11, 0.35)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: '0.85rem', color: 'var(--warning)', fontWeight: 700 }}>
                    ⚠️ No Auto-Group Filter Rules Configured
                  </span>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>
                    This Auto-Group collection has no active rules yet, so no locations or places match.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleStartEditCollection}
                  style={{ width: 'auto', padding: '7px 14px', fontSize: '0.8rem', fontWeight: 600 }}
                >
                  Edit Rules
                </button>
              </div>
            )}

            {(() => {
              const colItems = getCollectionItems(activeCol);
              
              // Build unified Location -> Places hierarchy
              const locationMap = new Map();

              colItems.locations.forEach(loc => {
                locationMap.set(loc.id, { location: loc, places: [] });
              });

              const unassignedPlaces = [];

              colItems.places.forEach(p => {
                if (p.location_id && locations.some(l => l.id === p.location_id)) {
                  if (!locationMap.has(p.location_id)) {
                    const parentLoc = locations.find(l => l.id === p.location_id);
                    if (parentLoc) {
                      locationMap.set(parentLoc.id, { location: parentLoc, places: [] });
                    }
                  }
                  const entry = locationMap.get(p.location_id);
                  if (entry && !entry.places.some(existing => existing.id === p.id)) {
                    entry.places.push(p);
                  }
                } else {
                  if (!unassignedPlaces.some(existing => existing.id === p.id)) {
                    unassignedPlaces.push(p);
                  }
                }
              });

              const locationEntries = Array.from(locationMap.values()).filter(entry => {
                if (entry.location.is_folder === 1 && entry.places.length === 0) return false;
                return true;
              });

              if (locationEntries.length === 0 && unassignedPlaces.length === 0) {
                return (
                  <div style={{ background: 'var(--bg-surface-elevated)', padding: '24px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-glass)', textAlign: 'center' }}>
                    <p style={{ color: 'var(--text-muted)', margin: 0 }}>No locations or places found in this collection.</p>
                  </div>
                );
              }

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  {locationEntries.length > 0 && (
                    <div className="grid editorial-card-grid">
                      {locationEntries.map(({ location: loc, places: locPlaces }) => {
                        const isExpanded = Boolean(expandedColLocIds[loc.id]);
                        const isFolder = loc.is_folder === 1;
                        return (
                          <div key={loc.id} className="collection-card-item-wrap">
                            <div
                              className="card"
                              onClick={() => onNavigateToLocation && onNavigateToLocation(loc.id, activeCol.id)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  if (onNavigateToLocation) onNavigateToLocation(loc.id, activeCol.id);
                                }
                              }}
                              style={{
                                cursor: 'pointer',
                                border: isFolder ? 'var(--border-folder-card)' : undefined
                              }}
                              title={`Open ${loc.name}`}
                            >
                              <div className="card-media">
                                <img
                                  src={getFeaturedPhoto(loc.id)}
                                  alt={loc.name}
                                  loading="lazy"
                                  onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?q=80&w=600';
                                  }}
                                />
                                {/* Option 1 — Quiet Visited Icon Chip */}
                                {loc.visited === 1 && (
                                  <div className="card-top-actions">
                                    <span
                                      className="card-status-dot-badge is-visited"
                                      title="Visited"
                                      aria-label="Visited"
                                    >
                                      ✓
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="card-content">
                                <h3 title={loc.name} className={isFolder ? 'card-title-with-folder' : undefined}>
                                  {isFolder && (
                                    <Folder size={15} className="card-title-folder-icon" aria-hidden="true" />
                                  )}
                                  <span className="card-title-text">{loc.name}</span>
                                </h3>

                                <div className="card-footer">
                                  <div className="card-footer-stat-left">
                                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                      {locPlaces.length} {locPlaces.length === 1 ? 'place' : 'places'}
                                    </span>
                                  </div>
                                  {locPlaces.length > 0 && (
                                    <div className="card-footer-inline-meta" onClick={(e) => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        className="card-footer-inline-pill is-interactive"
                                        aria-expanded={isExpanded}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setExpandedColLocIds(prev => ({
                                            ...prev,
                                            [loc.id]: !prev[loc.id]
                                          }));
                                        }}
                                        title={isExpanded ? 'Hide matching places' : `Show ${locPlaces.length} matching place${locPlaces.length === 1 ? '' : 's'}`}
                                      >
                                        <span>{isExpanded ? 'Hide places' : 'Places'}</span>
                                        {isExpanded ? <ChevronDown size={11} aria-hidden="true" /> : <ChevronRight size={11} aria-hidden="true" />}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Expandable Nested Child Places Drawer */}
                            {isExpanded && locPlaces.length > 0 && (
                              <div className="collection-card-places-drawer">
                                {locPlaces.map(p => (
                                  <div key={p.id} className="collection-card-place-row">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                                      <span
                                        style={{
                                          color: p.visited === 1 ? 'var(--success)' : 'var(--text-primary)',
                                          fontWeight: 500,
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap'
                                        }}
                                        title={p.name}
                                      >
                                        {p.visited === 1 ? '✓ ' : ''}{p.name}
                                      </span>
                                    </div>
                                    {p.category && (
                                      <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', background: 'var(--bg-surface)', padding: '2px 7px', borderRadius: '999px', border: '1px solid var(--border-glass)', flexShrink: 0 }}>
                                        {p.category}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Standalone Places */}
                  {unassignedPlaces.length > 0 && (
                    <div 
                      style={{
                        background: 'var(--bg-surface-elevated)', border: '1px dashed var(--border-glass)', borderRadius: 'var(--radius-md)',
                        padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px'
                      }}
                    >
                      <h4 style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.95rem' }}>
                        📦 Unassigned / Standalone Places
                      </h4>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingLeft: '8px' }}>
                        {unassignedPlaces.map(p => (
                          <div 
                            key={p.id}
                            style={{
                              background: 'var(--bg-app)', border: '1px solid var(--border-glass)',
                              padding: '8px 12px', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                            }}
                          >
                            <span style={{ fontSize: '0.85rem', color: p.visited === 1 ? 'var(--success)' : 'var(--text-primary)' }}>
                              📍 {p.name}
                            </span>
                            {p.category && (
                              <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', background: 'var(--bg-surface-elevated)', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--border-glass)' }}>
                                {p.category}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Right Column: Leaflet Map View */}
          <div style={{ position: 'sticky', top: '100px', height: 'calc(100vh - 160px)', minHeight: '450px', zIndex: 10 }}>
            {(() => {
              const colItems = getCollectionItems(activeCol);
              const mapPoints = [
                ...colItems.locations.map(l => ({ ...l, category: 'location' })),
                ...colItems.places.map(p => ({ ...p, type: p.category }))
              ];

              return mapPoints.length > 0 ? (
                <MapView points={mapPoints} />
              ) : (
                <div style={{
                  height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center',
                  border: '1px dashed var(--border-glass)', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)'
                }}>
                  No geocoded locations or places inside this collection to map.
                </div>
              );
            })()}
          </div>
        </div>

        {/* Edit Collection Dialog overlay */}
        {showEditForm && (
          <div 
            onClick={(e) => { if (e.target === e.currentTarget) { setShowEditForm(false); setEditRuleError(''); } }}
            style={{
              position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
              background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000,
              padding: '16px', backdropFilter: 'blur(4px)'
            }}
          >
            <div className="login-card collection-modal-dialog" style={{
              maxWidth: editIsAuto ? '760px' : '560px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              padding: '24px',
              overflow: 'hidden',
              transition: 'max-width 0.2s ease'
            }}>
              {/* Sticky Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexShrink: 0 }}>
                <h3 style={{ margin: 0 }}>Edit Collection</h3>
                <X size={20} style={{ cursor: 'pointer' }} onClick={() => { setShowEditForm(false); setEditRuleError(''); }} />
              </div>

              {/* Form with Scrollable Body */}
              <form onSubmit={handleSaveEditCollection} style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
                <div style={{ flexGrow: 1, overflowY: 'auto', paddingRight: '6px', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '16px' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Collection Name</label>
                    <input
                      type="text"
                      className="form-control"
                      required
                      placeholder="e.g. Europe 2026, Beach Getaways..."
                      value={editColName}
                      onChange={(e) => setEditColName(e.target.value)}
                    />
                  </div>

                  {/* Grouping type */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Classification Method</label>
                    <div style={{ display: 'flex', gap: '16px', marginTop: '4px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.9rem' }}>
                        <input
                          type="radio"
                          checked={!editIsAuto}
                          onChange={() => { setEditIsAuto(false); setEditRuleError(''); }}
                          style={{ accentColor: 'var(--accent-primary)' }}
                        />
                        Manual Selection
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.9rem' }}>
                        <input
                          type="radio"
                          checked={editIsAuto}
                          onChange={() => { setEditIsAuto(true); setEditRuleError(''); }}
                          style={{ accentColor: 'var(--accent-primary)' }}
                        />
                        Auto-Group
                      </label>
                    </div>
                  </div>

                  {editIsAuto ? (
                    <AutoGroupRuleEditor
                      operator={editRuleOperator}
                      setOperator={(op) => { setEditRuleOperator(op); setEditRuleError(''); }}
                      clauses={editClauses}
                      setClauses={(next) => { setEditClauses(next); setEditRuleError(''); }}
                      groups={editGroups}
                      setGroups={(next) => { setEditGroups(next); setEditRuleError(''); }}
                      outerJoin={editOuterJoin}
                      setOuterJoin={setEditOuterJoin}
                      locations={locations}
                      places={places}
                      tags={tags}
                      customCategories={customCategories}
                      entityTags={entityTags}
                      onPendingDraftsChange={(drafts) => {
                        setEditPendingDrafts(drafts);
                        if (drafts && Object.keys(drafts).length > 0) setEditRuleError('');
                      }}
                      validationError={editRuleError}
                    />
                  ) : (
                    <div className="form-group" style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-glass)', marginBottom: 0 }}>
                      <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Manual Selection</label>
                      <NestedManualSelector 
                        locations={locations}
                        places={places}
                        selectedItems={editSelectedLocs}
                        onToggleItem={toggleEditLocationSelection}
                      />
                    </div>
                  )}

                  {/* Save and Cancel Action Bar Inside Modal Flow */}
                  <div style={{ display: 'flex', gap: '12px', marginTop: '12px', paddingTop: '16px', borderTop: '1px solid var(--border-glass)', flexShrink: 0 }}>
                    <button type="button" className="btn btn-secondary" onClick={() => { setShowEditForm(false); setEditRuleError(''); }} style={{ flex: 1, height: '42px', fontWeight: 600 }}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" style={{ flex: 2, height: '42px', fontWeight: 700 }}>
                      Save Changes
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}
        {renderCoverPickerModal()}
      </div>
    );
  }

  // Precompute collection entries, item counts, cover photos, and filter counts
  const enrichedCollections = allCollections.map(col => {
    const colItems = getCollectionItems(col);
    const parsedRules = parseCollectionJsonArray(col.rules);
    const hasRules = parsedRules.length > 0;
    const isAutoCol = !col.isSystem && hasRules && (parsedRules[0].type === 'auto' || parsedRules[0].type === 'tag' || parsedRules[0].type === 'category');
    const isEmptyAutoCol = isAutoCol && !hasConfiguredAutoRules(parsedRules);
    const isAdvRule = hasRules && parsedRules[0].operator === 'ADVANCED';
    const isManualCol = !col.isSystem && !isAutoCol;
    const cover = resolveCollectionCover({ collection: col, colItems, locations, places, photos });
    const destinationPreview = colItems.locations
      .filter(l => l.is_folder !== 1)
      .slice(0, 3)
      .map(l => l.name)
      .filter(Boolean);
    return {
      col,
      colItems,
      isAutoCol,
      isEmptyAutoCol,
      isAdvRule,
      isManualCol,
      cover,
      destinationPreview,
      totalCount: colItems.locations.length + colItems.places.length
    };
  });

  const typeCounts = {
    ALL: enrichedCollections.length,
    MANUAL: enrichedCollections.filter(e => e.isManualCol).length,
    AUTO: enrichedCollections.filter(e => e.isAutoCol).length,
    SYSTEM: enrichedCollections.filter(e => e.col.isSystem).length
  };

  const compareCollectionEntries = (a, b, mode) => {
    if (mode === 'name-asc') return (a.col.name || '').localeCompare(b.col.name || '');
    if (mode === 'items-desc') return b.totalCount - a.totalCount;
    return 0;
  };

  const isColSearching = Boolean(colSearchQuery.trim());
  const effectiveColSort = isColSearching ? (colSearchSortOverride || 'relevance') : colSortBy;

  const filteredEntries = (() => {
    const typeFiltered = enrichedCollections.filter(({ col, isAutoCol, isManualCol }) => {
      if (colFilter === 'AUTO') return isAutoCol;
      if (colFilter === 'MANUAL') return isManualCol;
      if (colFilter === 'SYSTEM') return Boolean(col.isSystem);
      return true;
    });

    if (!isColSearching) {
      return [...typeFiltered]
        .sort((a, b) => compareCollectionEntries(a, b, colSortBy))
        .map((entry) => ({ ...entry, matchHint: '' }));
    }

    const rawQ = colSearchQuery.trim();
    const ranked = rankWithMeta(
      typeFiltered,
      ({ col, colItems }) => {
        const match = scoreWeightedFields(
          [
            { key: 'name', values: col.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
            {
              key: 'description',
              values: col.description,
              weight: 0.45,
              isIndirect: true,
              makeHint: () => 'Matched description'
            },
            {
              key: 'memberLocations',
              values: colItems.locations.map((l) => ({ text: l.name, label: l.name })),
              weight: 0.42,
              isIndirect: true,
              makeHint: (lbl) => `Includes ${lbl}`
            },
            {
              key: 'memberGeo',
              values: colItems.locations.flatMap((l) => [
                l.country ? { text: l.country, label: l.name } : null,
                l.state ? { text: l.state, label: l.name } : null
              ]).filter(Boolean),
              weight: 0.28,
              isIndirect: true,
              makeHint: (lbl) => `Includes ${lbl}`
            },
            {
              key: 'memberPlaces',
              values: colItems.places.map((p) => ({ text: p.name, label: p.name })),
              weight: 0.36,
              isIndirect: true,
              makeHint: (lbl) => `Includes ${lbl}`
            },
            {
              key: 'memberPlaceCategories',
              values: colItems.places.map((p) => ({ text: p.category, label: p.name })),
              weight: 0.24,
              isIndirect: true,
              makeHint: (lbl) => `Includes ${lbl}`
            }
          ],
          rawQ
        );
        if (!match || match.score <= 0) return match;
        // Demote indirect-only System Collection hits by 0.5x while keeping direct name hits (e.g. "Visited") at 1.0x
        if (col.isSystem && !match.isDirectPrimary) {
          return { ...match, score: match.score * 0.5 };
        }
        return match;
      },
      (a, b) => compareCollectionEntries(a, b, colSortBy)
    );

    const mapped = ranked.map(({ item, match }) => ({
      ...item,
      matchHint: match.matchHint || ''
    }));

    if (effectiveColSort !== 'relevance') {
      return [...mapped].sort((a, b) => compareCollectionEntries(a, b, effectiveColSort));
    }
    return mapped;
  })();

  const activeColFilterCount =
    (colSearchQuery.trim() ? 1 : 0) +
    (colFilter !== 'ALL' ? 1 : 0) +
    (colSortBy !== 'default' ? 1 : 0);

  const handleResetCollectionFilters = () => {
    setColSearchQuery('');
    setColFilter('ALL');
    setColSortBy('default');
    setColSearchSortOverride(null);
  };

  return (
    <div className="container container-wide-shell">
      <div className="app-sidebar-shell">
        {/* Mobile Collapsible Filter Toggle Bar (<= 1024px) */}
        <div className="app-mobile-filter-bar">
          <button
            type="button"
            className={`app-mobile-filter-toggle-btn mobile-icon-btn ${activeColFilterCount > 0 ? 'has-filters' : ''}`}
            aria-expanded={mobileFiltersOpen}
            aria-label={mobileFiltersOpen ? 'Hide Filters' : 'Filters & Search'}
            title={mobileFiltersOpen ? 'Hide Filters' : 'Filters & Search'}
            onClick={() => setMobileFiltersOpen(prev => !prev)}
          >
            <Filter size={16} aria-hidden="true" />
            <span className="mobile-btn-label">{mobileFiltersOpen ? 'Hide Filters' : 'Filters & Search'}</span>
            {activeColFilterCount > 0 && (
              <span className="app-sidebar-count-pill mobile-icon-badge" style={{ background: 'var(--accent-primary)', color: '#ffffff' }}>
                {activeColFilterCount}
              </span>
            )}
          </button>
          {activeColFilterCount > 0 && (
            <button
              type="button"
              className="trip-bento-link-btn mobile-icon-btn"
              aria-label="Reset Filters"
              title="Reset Filters"
              onClick={handleResetCollectionFilters}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span className="mobile-btn-label">Reset</span>
            </button>
          )}
        </div>

        {/* Sticky Left Filter Sidebar */}
        <aside
          className={`app-filter-sidebar ${mobileFiltersOpen ? 'is-mobile-open' : ''}`}
          aria-label="Collection filters"
        >
          {/* Search */}
          <div className="app-sidebar-group">
            <label htmlFor="collections-sidebar-search" className="app-sidebar-section-label">
              Search
            </label>
            <div className="app-sidebar-search-wrap">
              <Search size={15} className="app-sidebar-search-icon" aria-hidden="true" />
              <input
                id="collections-sidebar-search"
                type="text"
                className="app-sidebar-search-input"
                placeholder="Collection or place..."
                value={colSearchQuery}
                onChange={(e) => setColSearchQuery(e.target.value)}
              />
              {colSearchQuery && (
                <button
                  type="button"
                  className="app-sidebar-search-clear"
                  onClick={() => setColSearchQuery('')}
                  aria-label="Clear collection search"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Collection Type Navigation */}
          <div className="app-sidebar-group">
            <span className="app-sidebar-section-label">Collection Type</span>
            <div className="app-sidebar-nav-list" role="group" aria-label="Filter collections by type">
              <button
                type="button"
                className={`app-sidebar-nav-btn ${colFilter === 'ALL' ? 'is-active' : ''}`}
                aria-pressed={colFilter === 'ALL'}
                onClick={() => setColFilter('ALL')}
              >
                <span className="app-sidebar-nav-btn-left">
                  <Layers size={15} aria-hidden="true" />
                  <span>All Collections</span>
                </span>
                <span className="app-sidebar-count-pill">{typeCounts.ALL}</span>
              </button>

              <button
                type="button"
                className={`app-sidebar-nav-btn ${colFilter === 'MANUAL' ? 'is-active' : ''}`}
                aria-pressed={colFilter === 'MANUAL'}
                onClick={() => setColFilter('MANUAL')}
              >
                <span className="app-sidebar-nav-btn-left">
                  <Folder size={15} aria-hidden="true" />
                  <span>Manual Selection</span>
                </span>
                <span className="app-sidebar-count-pill">{typeCounts.MANUAL}</span>
              </button>

              <button
                type="button"
                className={`app-sidebar-nav-btn ${colFilter === 'AUTO' ? 'is-active' : ''}`}
                aria-pressed={colFilter === 'AUTO'}
                onClick={() => setColFilter('AUTO')}
              >
                <span className="app-sidebar-nav-btn-left">
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Auto-Group</span>
                </span>
                <span className="app-sidebar-count-pill">{typeCounts.AUTO}</span>
              </button>

              <button
                type="button"
                className={`app-sidebar-nav-btn ${colFilter === 'SYSTEM' ? 'is-active' : ''}`}
                aria-pressed={colFilter === 'SYSTEM'}
                onClick={() => setColFilter('SYSTEM')}
              >
                <span className="app-sidebar-nav-btn-left">
                  <Star size={15} aria-hidden="true" />
                  <span>System</span>
                </span>
                <span className="app-sidebar-count-pill">{typeCounts.SYSTEM}</span>
              </button>
            </div>
          </div>

          {/* Sort By */}
          <div className="app-sidebar-group">
            <span className="app-sidebar-section-label">Sort</span>
            <div className="app-sidebar-field">
              <select
                className="app-sidebar-select"
                value={effectiveColSort}
                onChange={(e) => {
                  const val = e.target.value;
                  if (isColSearching) {
                    if (val === 'relevance') {
                      setColSearchSortOverride(null);
                    } else {
                      setColSearchSortOverride(val);
                      setColSortBy(val);
                    }
                  } else {
                    setColSortBy(val);
                  }
                }}
                aria-label="Sort collections"
              >
                {isColSearching && <option value="relevance">Relevance (Best Match)</option>}
                <option value="default">Default (System First)</option>
                <option value="name-asc">Name (A-Z)</option>
                <option value="items-desc">Most Items</option>
              </select>
            </div>
          </div>

          {activeColFilterCount > 0 && (
            <button
              type="button"
              className="trip-bento-link-btn"
              style={{ alignSelf: 'flex-start', paddingLeft: '2px' }}
              onClick={handleResetCollectionFilters}
            >
              <RotateCcw size={13} aria-hidden="true" /> Clear all filters ({activeColFilterCount})
            </button>
          )}
        </aside>

        {/* Main Right Canvas */}
        <section className="trips-main-canvas" aria-label="Collections library">
          <div className="trips-dashboard-header">
            <div>
              <h2 className="trips-dashboard-title">Collections</h2>
              <p className="trips-dashboard-subtitle">
                {allCollections.length} {allCollections.length === 1 ? 'collection' : 'collections'} · {collections.length} custom
                {activeColFilterCount > 0 ? ` · showing ${filteredEntries.length}` : ''}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {collections.length > 0 && (
                <button 
                  type="button"
                  className={`btn mobile-icon-btn ${isSelectMode ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setIsSelectMode(!isSelectMode);
                    if (isSelectMode) setSelectedColIds([]);
                  }} 
                  style={{
                    width: 'auto',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.82rem',
                    height: '38px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    background: isSelectMode ? 'var(--accent-primary)' : undefined,
                    color: isSelectMode ? '#ffffff' : undefined
                  }}
                  aria-label={isSelectMode ? 'Done Selecting' : 'Select Collections'}
                  title={isSelectMode ? 'Done Selecting' : 'Select multiple collections'}
                >
                  <CheckSquare size={16} aria-hidden="true" />
                  <span className="mobile-btn-label">{isSelectMode ? 'Done Selecting' : 'Select'}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary mobile-icon-btn"
                onClick={() => { setShowAddForm(true); }}
                aria-label="Create Collection"
                title="Create Collection"
                style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '8px', height: '38px', padding: '0 16px', borderRadius: '10px', fontWeight: 700 }}
              >
                <Plus size={17} aria-hidden="true" />
                <span className="mobile-btn-label">Create Collection</span>
              </button>
            </div>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="empty-state" style={{ maxWidth: '520px', margin: '12px auto' }}>
              <Folder size={44} className="empty-state-icon" />
              <h3>{collections.length === 0 && activeColFilterCount === 0 ? 'No Custom Collections' : 'No Matching Collections'}</h3>
              <p>
                {activeColFilterCount > 0
                  ? 'Try adjusting your search query or sidebar filters.'
                  : 'Group cities or countries by custom tags (like "Europe Roadtrip") or compile lists manually.'}
              </p>
              {activeColFilterCount > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleResetCollectionFilters}
                  style={{ width: 'auto', marginTop: '14px', display: 'inline-flex', alignItems: 'center', gap: '7px' }}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Reset Filters</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => { setShowAddForm(true); }}
                  style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '8px', margin: '14px auto 0' }}
                >
                  <Folder size={16} aria-hidden="true" />
                  <span>Create Collection</span>
                </button>
              )}
            </div>
          ) : (
            /* Photo-Led Collections Grid (matching Locations card structure) */
            <div className="grid">
              {filteredEntries.map(({ col, colItems, isAutoCol, isEmptyAutoCol, isAdvRule, cover, destinationPreview, matchHint }) => {
                const totalPlaces = colItems.places.length;
                const isSelected = selectedColIds.includes(col.id);
                const showImg = Boolean(cover.url) && !brokenCoverIds[col.id];

                return (
                  <div 
                    key={col.id} 
                    className={`card ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      if (isSelectMode && !col.isSystem) {
                        toggleCollectionSelect(col.id);
                      } else {
                        setSelectedCol(col);
                      }
                    }} 
                    style={{ 
                      cursor: 'pointer',
                      border: isSelected ? '1.5px solid var(--accent-primary)' : undefined,
                      boxShadow: isSelected ? '0 0 15px rgba(124, 58, 237, 0.3)' : undefined
                    }}
                  >
                    {/* Card Cover Media (matching Locations .card-media) */}
                    <div className="collection-card-media">
                      {/* Multi-Select Checkbox Overlay (top-left, identical to Locations) */}
                      {isSelectMode && !col.isSystem && (
                        <div 
                          className={`card-select-checkbox ${isSelected ? 'selected' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCollectionSelect(col.id);
                          }}
                          title={isSelected ? 'Deselect' : 'Select'}
                        >
                          {isSelected && <Check size={14} strokeWidth={3} />}
                        </div>
                      )}

                      {showImg ? (
                        cover.source === 'auto' && Array.isArray(cover.urls) && cover.urls.length > 1 ? (
                          <AnimatedCoverSlideshow
                            entityId={`collection-${col.id}`}
                            images={cover.urls}
                            alt={col.name}
                            onAllBroken={() => {
                              setBrokenCoverIds(prev => ({ ...prev, [col.id]: true }));
                            }}
                          />
                        ) : (
                          <img
                            src={cover.url}
                            alt={col.name}
                            loading="lazy"
                            onError={() => {
                              setBrokenCoverIds(prev => ({ ...prev, [col.id]: true }));
                            }}
                          />
                        )
                      ) : (
                        <div
                          className="collection-card-media-fallback"
                          style={{ background: cover.fallbackGradient }}
                          aria-hidden="true"
                        >
                          {col.isSystem ? <Compass size={42} /> : <Folder size={42} />}
                        </div>
                      )}
                      <div className="collection-card-media-scrim" aria-hidden="true" />

                      {/* Top-Right Frosted Badges & Quiet Icon Cover Trigger */}
                      <div className="collection-card-top-badges">
                        {col.isSystem ? (
                          <span className="trip-glass-pill" style={{ background: 'rgba(245, 158, 11, 0.78)', color: '#111827', borderColor: 'rgba(254, 243, 199, 0.45)' }}>
                            ★ System
                          </span>
                        ) : isAutoCol ? (
                          <span className="trip-glass-pill is-shared">
                            <Sparkles size={11} aria-hidden="true" />
                            {isAdvRule ? 'Auto (Advanced)' : 'Auto-Group'}
                          </span>
                        ) : (
                          <span className="trip-glass-pill">
                            Manual
                          </span>
                        )}
                        {!isSelectMode && !col.isSystem && (
                          <button
                            type="button"
                            className="card-quick-icon-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCoverPickerCol(col);
                            }}
                            aria-label={`Change cover photo for ${col.name}`}
                            title={`Change cover photo for "${col.name}"`}
                          >
                            <ImageIcon size={13} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Card Details Body (Slim Symmetrical Progressive Glass Dock) */}
                    <div className="card-content">
                      <h3 title={col.name}>{col.name}</h3>

                      <div className="card-footer">
                        <div className="card-footer-stat-left">
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {totalPlaces} {totalPlaces === 1 ? 'place' : 'places'}
                          </span>
                        </div>
                        {(matchHint || isEmptyAutoCol) && (
                          <div className="card-footer-inline-meta">
                            {matchHint && (
                              <span
                                className="card-footer-inline-pill is-match-hint"
                                title={matchHint}
                              >
                                {matchHint}
                              </span>
                            )}
                            {isEmptyAutoCol && (
                              <span
                                className="card-footer-inline-pill is-warning"
                                title="No Auto-Group filter rules set yet — open and click Edit to add rules."
                              >
                                ⚠️ No rules
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Add Collection Dialog overlay */}
      {showAddForm && (
        <div 
          onClick={(e) => { if (e.target === e.currentTarget) { setShowAddForm(false); setAddRuleError(''); } }}
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000,
            padding: '16px', backdropFilter: 'blur(4px)'
          }}
        >
          <div className="login-card collection-modal-dialog" style={{
            maxWidth: isAuto ? '760px' : '560px',
            width: '100%',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            padding: '24px',
            overflow: 'hidden',
            transition: 'max-width 0.2s ease'
          }}>
            {/* Sticky Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexShrink: 0 }}>
              <h3 style={{ margin: 0 }}>Create New Collection</h3>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => { setShowAddForm(false); setAddRuleError(''); }} />
            </div>

            {/* Form with Scrollable Body */}
            <form onSubmit={handleCreateCollection} style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }}>
              <div style={{ flexGrow: 1, overflowY: 'auto', paddingRight: '6px', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '16px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Collection Name</label>
                  <input
                    type="text"
                    className="form-control"
                    required
                    placeholder="e.g. Europe 2026, Beach Getaways..."
                    value={colName}
                    onChange={(e) => setColName(e.target.value)}
                  />
                </div>

                {/* Grouping type */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Classification Method</label>
                  <div style={{ display: 'flex', gap: '16px', marginTop: '4px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.9rem' }}>
                      <input
                        type="radio"
                        checked={!isAuto}
                        onChange={() => { setIsAuto(false); setAddRuleError(''); }}
                        style={{ accentColor: 'var(--accent-primary)' }}
                      />
                      Manual Selection
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.9rem' }}>
                      <input
                        type="radio"
                        checked={isAuto}
                        onChange={() => { setIsAuto(true); setAddRuleError(''); }}
                        style={{ accentColor: 'var(--accent-primary)' }}
                      />
                      Auto-Group
                    </label>
                  </div>
                </div>

                {isAuto ? (
                  <AutoGroupRuleEditor
                    operator={ruleOperator}
                    setOperator={(op) => { setRuleOperator(op); setAddRuleError(''); }}
                    clauses={clauses}
                    setClauses={(next) => { setClauses(next); setAddRuleError(''); }}
                    groups={groups}
                    setGroups={(next) => { setGroups(next); setAddRuleError(''); }}
                    outerJoin={outerJoin}
                    setOuterJoin={setOuterJoin}
                    locations={locations}
                    places={places}
                    tags={tags}
                    customCategories={customCategories}
                    entityTags={entityTags}
                    onPendingDraftsChange={(drafts) => {
                      setAddPendingDrafts(drafts);
                      if (drafts && Object.keys(drafts).length > 0) setAddRuleError('');
                    }}
                    validationError={addRuleError}
                  />
                ) : (
                  <div className="form-group" style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-glass)', marginBottom: 0 }}>
                    <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Manual Selection</label>
                    <NestedManualSelector 
                      locations={locations}
                      places={places}
                      selectedItems={selectedLocs}
                      onToggleItem={toggleLocationSelection}
                    />
                  </div>
                )}

                {/* Save and Cancel Action Bar Inside Modal Flow */}
                <div style={{ display: 'flex', gap: '12px', marginTop: '12px', paddingTop: '16px', borderTop: '1px solid var(--border-glass)', flexShrink: 0 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => { setShowAddForm(false); setAddRuleError(''); }} style={{ flex: 1, height: '42px', fontWeight: 600 }}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" style={{ flex: 2, height: '42px', fontWeight: 700 }}>
                    Save Collection
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Bulk Action Bar */}
      {isSelectMode && selectedColIds.length > 0 && (
        <div className="bulk-actions-floating-bar">
          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
            {selectedColIds.length} selected
          </span>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              const selectableIds = collections.map(c => c.id);
              const allSelected = selectableIds.length > 0 && selectableIds.every(id => selectedColIds.includes(id));
              if (allSelected) {
                setSelectedColIds(prev => prev.filter(id => !selectableIds.includes(id)));
              } else {
                setSelectedColIds(Array.from(new Set([...selectedColIds, ...selectableIds])));
              }
            }}
            style={{ fontSize: '0.78rem', padding: '6px 12px', height: '32px' }}
          >
            Select All
          </button>

          <button
            type="button"
            className="btn"
            onClick={handleBulkDeleteCollections}
            style={{
              fontSize: '0.78rem',
              padding: '6px 14px',
              height: '32px',
              background: 'rgba(239, 68, 68, 0.18)',
              color: '#ef4444',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              cursor: 'pointer'
            }}
          >
            <Trash2 size={14} />
            <span>Delete ({selectedColIds.length})</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSelectedColIds([]);
              setIsSelectMode(false);
            }}
            style={{ fontSize: '0.78rem', padding: '6px 10px', height: '32px' }}
            title="Done selecting"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {renderCoverPickerModal()}
    </div>
  );
}
