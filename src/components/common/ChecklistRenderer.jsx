import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckSquare, ChevronDown, ChevronUp, Plus, RotateCcw, X } from 'lucide-react';
import {
  CHECKLIST_TEMPLATES,
  appendChecklistItem,
  buildChecklistMarkdownFromTemplate,
  mergeChecklistItems,
  parseChecklist,
  removeChecklistItemAtLine,
  resetAllChecklistItems,
  toggleChecklistItemAtLine
} from '../../utils/checklistUtils.js';

/**
 * Interactive Packing & Pre-Trip Checklist Renderer (v8.2.0).
 * - Renders markdown task lines (`- [ ]`, `- [x]`) as thumb-friendly interactive checkboxes
 *   while preserving surrounding prose paragraphs and exact line endings.
 * - Uses an optimistic local ref so rapid multi-taps never lose a check while Dexie syncs.
 */
export default function ChecklistRenderer({
  note,
  content,
  readOnly = false,
  compact = false,
  layout = 'stack',
  collapsible = true,
  onChangeContent
}) {
  const incomingContent = content !== undefined ? content : (note?.content || '');
  const [localContent, setLocalContent] = useState(incomingContent);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'remaining'
  const [newItemText, setNewItemText] = useState('');
  const [isCollapsed, setIsCollapsed] = useState(false);

  const localContentRef = useRef(incomingContent);
  const lastNoteIdRef = useRef(note?.id ?? null);
  const lastDispatchedRef = useRef(null);
  const addInputRef = useRef(null);
  const baseId = useId();

  // Sync local state when switching notes or when an external/remote update arrives
  useEffect(() => {
    const incomingId = note?.id ?? null;
    if (incomingId !== lastNoteIdRef.current) {
      lastNoteIdRef.current = incomingId;
      lastDispatchedRef.current = null;
      localContentRef.current = incomingContent;
      setLocalContent(incomingContent);
      setFilterMode('all');
      setIsCollapsed(false);
      return;
    }

    // Ignore stale echo matching an older snapshot while our latest optimistic update is in-flight
    if (incomingContent === localContentRef.current) {
      lastDispatchedRef.current = null;
      return;
    }
    if (lastDispatchedRef.current && incomingContent !== lastDispatchedRef.current) {
      // Genuine external/remote change (e.g. from collaborator or full edit modal)
      localContentRef.current = incomingContent;
      setLocalContent(incomingContent);
      lastDispatchedRef.current = null;
    } else if (!lastDispatchedRef.current) {
      localContentRef.current = incomingContent;
      setLocalContent(incomingContent);
    }
  }, [incomingContent, note?.id]);

  const parsed = useMemo(() => parseChecklist(localContent), [localContent]);
  const isPacking = String(note?.category || '').toLowerCase() === 'packing';
  const progressVerb = isPacking ? 'packed' : 'done';
  const showFilterBar = parsed.totalCount >= 6;
  const canCollapse = Boolean(collapsible && parsed.totalCount >= 4);
  const isComplete = parsed.totalCount > 0 && parsed.checkedCount === parsed.totalCount;
  const listPanelId = `${baseId}-list`;

  const commitNextContent = (next) => {
    if (readOnly || next === localContentRef.current) return;
    localContentRef.current = next;
    lastDispatchedRef.current = next;
    setLocalContent(next);
    onChangeContent?.(next);
  };

  const handleToggle = (lineIndex) => {
    if (readOnly) return;
    const next = toggleChecklistItemAtLine(localContentRef.current, lineIndex);
    commitNextContent(next);
  };

  const handleRemove = (lineIndex) => {
    if (readOnly) return;
    const next = removeChecklistItemAtLine(localContentRef.current, lineIndex);
    commitNextContent(next);
  };

  const handleResetAll = () => {
    if (readOnly || parsed.checkedCount === 0) return;
    const next = resetAllChecklistItems(localContentRef.current);
    commitNextContent(next);
  };

  const handleAddItem = (e) => {
    e.preventDefault();
    if (readOnly || !newItemText.trim()) return;
    const next = appendChecklistItem(localContentRef.current, newItemText);
    commitNextContent(next);
    setNewItemText('');
    requestAnimationFrame(() => addInputRef.current?.focus());
  };

  return (
    <div className={`tb-checklist${compact ? ' is-compact' : ''}${layout === 'grid' ? ' is-grid-layout' : ''}${isComplete ? ' is-complete' : ''}${isCollapsed ? ' is-collapsed' : ''}`}>
      {/* Progress & Filter Header */}
      <div className="tb-checklist-head">
        <div className="tb-checklist-stats">
          <span className="tb-checklist-count">
            <strong>{parsed.checkedCount} / {parsed.totalCount}</strong> {progressVerb} · {parsed.percent}%
          </span>
          <div className="tb-checklist-controls no-print">
            {showFilterBar && !isCollapsed && (
              <div className="tb-checklist-filter" role="group" aria-label="Filter checklist items">
                <button
                  type="button"
                  className={filterMode === 'all' ? 'is-active' : ''}
                  aria-pressed={filterMode === 'all'}
                  onClick={() => setFilterMode('all')}
                >
                  All
                </button>
                <button
                  type="button"
                  className={filterMode === 'remaining' ? 'is-active' : ''}
                  aria-pressed={filterMode === 'remaining'}
                  onClick={() => setFilterMode('remaining')}
                >
                  Remaining ({parsed.remainingCount})
                </button>
              </div>
            )}
            {!readOnly && parsed.checkedCount > 0 && !isCollapsed && (
              <button
                type="button"
                className="tb-checklist-reset-btn"
                onClick={handleResetAll}
                title="Uncheck all items"
                aria-label="Uncheck all items"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
            {canCollapse && (
              <button
                type="button"
                className="tb-checklist-collapse-btn"
                aria-expanded={!isCollapsed}
                aria-controls={listPanelId}
                onClick={() => setIsCollapsed((prev) => !prev)}
                title={isCollapsed ? 'Expand checklist' : 'Collapse checklist'}
              >
                {isCollapsed ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronUp size={13} aria-hidden="true" />}
                <span>{isCollapsed ? 'Expand' : 'Collapse'}</span>
              </button>
            )}
          </div>
        </div>
        <progress
          className={`tb-checklist-progress${isComplete ? ' is-done' : ''}`}
          value={parsed.checkedCount}
          max={Math.max(1, parsed.totalCount)}
          aria-label={`${parsed.checkedCount} of ${parsed.totalCount} items ${progressVerb}`}
        />
      </div>

      {/* Checklist Items & Preserved Prose (kept mounted when collapsed so @media print reveals all items) */}
      <div id={listPanelId} className={`tb-checklist-body${isCollapsed ? ' is-collapsed-body' : ''}`}>
          {filterMode === 'remaining' && parsed.remainingCount === 0 ? (
            <div className="tb-checklist-all-done">
              <span>✅ All {parsed.totalCount} items checked off!</span>
            </div>
          ) : (
            <div className={`tb-checklist-list${layout === 'grid' ? ' is-grid' : ''}`}>
              {parsed.blocks.map((block) => {
                if (block.type === 'prose') {
                  const trimmed = block.text.trim();
                  if (!trimmed) return null;
                  return (
                    <p key={`prose-${block.lineIndex}`} className="tb-checklist-prose">
                      {block.text}
                    </p>
                  );
                }

                if (filterMode === 'remaining' && block.checked) {
                  return null;
                }

                const inputId = `${baseId}-item-${block.lineIndex}`;
                return (
                  <div
                    key={`task-${block.lineIndex}`}
                    className={`tb-checklist-row${block.checked ? ' is-checked' : ''}${block.indent > 0 ? ` is-indent-${block.indent}` : ''}`}
                  >
                    <label htmlFor={inputId} className="tb-checklist-label">
                      <input
                        id={inputId}
                        type="checkbox"
                        className="tb-checklist-checkbox"
                        checked={block.checked}
                        disabled={readOnly}
                        onChange={() => handleToggle(block.lineIndex)}
                      />
                      <span className="tb-checklist-text">{block.text || '(Empty item)'}</span>
                    </label>
                    {!readOnly && (
                      <button
                        type="button"
                        className="tb-checklist-remove-btn no-print"
                        onClick={() => handleRemove(block.lineIndex)}
                        title="Remove item"
                        aria-label={`Remove ${block.text || 'checklist item'}`}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Inline Quick Add Row */}
          {!readOnly && (
            <form className="tb-checklist-add-form no-print" onSubmit={handleAddItem}>
              <input
                ref={addInputRef}
                type="text"
                className="tb-checklist-add-input"
                value={newItemText}
                onChange={(e) => setNewItemText(e.target.value)}
                placeholder="+ Add checklist item..."
                aria-label="Add checklist item"
              />
              <button
                type="submit"
                className="tb-checklist-add-btn"
                disabled={!newItemText.trim()}
              >
                Add
              </button>
            </form>
          )}
      </div>
    </div>
  );
}

/**
 * Starter Template Picker for Packing / Pre-Trip Checklists (Option 3A):
 * - When no checklist exists yet, creates a new checklist from a starter template.
 * - When 1+ checklist already exists, defaults to appending deduplicated template items
 *   into the existing checklist, with a subtle toggle to create a separate checklist
 *   (e.g. Pre-Trip Admin Tasks, Kids' Bag, Hiking Daypack, or Souvenirs).
 */
export function ChecklistTemplatePicker({
  buttonLabel = 'Packing Checklist',
  compact = false,
  existingChecklists = [],
  onCreateFromTemplate,
  onAppendToChecklist
}) {
  const [open, setOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [createSeparate, setCreateSeparate] = useState(false);
  const [targetChecklistId, setTargetChecklistId] = useState('');
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const targetSelectId = useId();

  const hasExisting = Array.isArray(existingChecklists) && existingChecklists.length > 0;
  const canAppend = hasExisting && typeof onAppendToChecklist === 'function';
  const isAppendMode = canAppend && !createSeparate;

  useEffect(() => {
    if (!open) return;
    setCreateSeparate(false);
    if (hasExisting) {
      setTargetChecklistId((prev) => {
        if (prev && existingChecklists.some((c) => String(c.id) === String(prev))) {
          return prev;
        }
        return String(existingChecklists[0].id);
      });
    } else {
      setTargetChecklistId('');
    }
  }, [open, hasExisting, existingChecklists]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const visibleTemplates = useMemo(() => {
    if (isAppendMode) {
      return CHECKLIST_TEMPLATES.filter((tpl) => tpl.id !== 'blank');
    }
    return CHECKLIST_TEMPLATES;
  }, [isAppendMode]);

  const activeTargetNote = useMemo(() => {
    if (!hasExisting) return null;
    return existingChecklists.find((c) => String(c.id) === String(targetChecklistId)) || existingChecklists[0];
  }, [hasExisting, existingChecklists, targetChecklistId]);

  const handleSelectTemplate = (template) => {
    if (isAppendMode && activeTargetNote) {
      const merged = mergeChecklistItems(activeTargetNote.content, template.items);
      onAppendToChecklist?.(activeTargetNote, {
        ...merged,
        templateTitle: template.title
      });
      setOpen(false);
      return;
    }

    const title = customTitle.trim() || (template.id === 'blank' ? 'Packing Checklist' : template.title);
    const content = buildChecklistMarkdownFromTemplate(template);
    onCreateFromTemplate?.({
      title,
      content,
      category: template.category || 'Packing'
    });
    setCustomTitle('');
    setCreateSeparate(false);
    setOpen(false);
  };

  return (
    <div className="tb-template-picker-wrap no-print" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`btn btn-secondary tb-template-picker-btn${compact ? ' is-compact' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <CheckSquare size={compact ? 13 : 14} aria-hidden="true" />
        <span>+ {buttonLabel}</span>
      </button>

      {open && (
        <div id={panelId} className="tb-template-picker-panel">
          <div className="tb-template-picker-head">
            <span>{isAppendMode ? 'Add Template Items' : 'Starter Templates'}</span>
            <button
              type="button"
              className="tb-template-picker-close"
              onClick={() => setOpen(false)}
              aria-label="Close templates"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          {canAppend && (
            <div className="tb-template-picker-mode-box">
              {!createSeparate && (
                <div className="tb-template-target-row">
                  {existingChecklists.length === 1 ? (
                    <span className="tb-template-target-summary">
                      Appending to <strong>{activeTargetNote?.title || 'Packing Checklist'}</strong>
                      <small> · duplicates skipped</small>
                    </span>
                  ) : (
                    <>
                      <label htmlFor={targetSelectId} className="tb-template-target-label">
                        Append to:
                      </label>
                      <select
                        id={targetSelectId}
                        className="form-control tb-template-target-select"
                        value={String(activeTargetNote?.id || '')}
                        onChange={(e) => setTargetChecklistId(e.target.value)}
                      >
                        {existingChecklists.map((cl) => (
                          <option key={cl.id} value={String(cl.id)}>
                            {cl.title || 'Packing Checklist'}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              )}
              <label className="tb-template-separate-toggle">
                <input
                  type="checkbox"
                  checked={createSeparate}
                  onChange={(e) => setCreateSeparate(e.target.checked)}
                />
                <span>Create as a separate checklist</span>
              </label>
            </div>
          )}

          {!isAppendMode && (
            <div className="tb-template-picker-title-row">
              <input
                type="text"
                className="form-control tb-template-title-input"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Optional list title (e.g. Pre-Trip Tasks, Kids' Bag)"
                aria-label="Optional checklist title"
              />
            </div>
          )}

          <div className="tb-template-picker-list">
            {visibleTemplates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="tb-template-option"
                onClick={() => handleSelectTemplate(tpl)}
              >
                <span className="tb-template-icon" aria-hidden="true">{tpl.icon}</span>
                <span className="tb-template-copy">
                  <strong>{tpl.title}</strong>
                  <small>{tpl.subtitle}</small>
                </span>
                <span className="tb-template-count">
                  {tpl.id === 'blank' ? <Plus size={13} aria-hidden="true" /> : `${isAppendMode ? '+' : ''}${tpl.items.length}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
