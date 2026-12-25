import React, { useState, useRef, useEffect, useLayoutEffect, useId } from 'react';
import { Edit2, Plus, ChevronDown, ChevronUp, Check, X } from 'lucide-react';

/**
 * Normalize note text so stray literal "null" / "undefined" strings or whitespace-only
 * values are treated cleanly as empty.
 */
export function normalizeNoteText(raw) {
  if (raw === null || raw === undefined) return '';
  const str = String(raw);
  const trimmed = str.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'undefined') {
    return '';
  }
  return str;
}

/**
 * Shared read-first ExpandableNotes component (v8.1.0).
 * - Displays notes as clean prose (not an always-open textarea).
 * - Shows full text when content fits in `maxLines` (default: 5 lines).
 * - Only shows a "More" / "Show less" toggle when rendered height exceeds `maxLines`.
 * - Optional inline Edit mode (Edit / + Add Note -> textarea + Save / Cancel).
 */
export default function ExpandableNotes({
  value,
  maxLines = 5,
  editable = false,
  onSave,
  title = null,
  placeholder = 'Record description, best season to visit, tips...',
  emptyText = 'No notes added yet.',
  hideWhenEmpty = false,
  surface = 'card', // 'card' | 'inline'
  ariaContext = 'notes',
  rows = 5,
  className = ''
}) {
  const cleanText = normalizeNoteText(value);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(cleanText);
  const [isSaving, setIsSaving] = useState(false);

  const textRef = useRef(null);
  const textareaRef = useRef(null);
  const editorId = useId();

  useEffect(() => {
    if (!isEditing) {
      setDraft(cleanText);
    }
    if (!cleanText) {
      setIsExpanded(false);
      setIsOverflowing(false);
    }
  }, [cleanText, isEditing]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch (_) {}
    }
  }, [isEditing]);

  // Measure actual rendered line overflow accurately across desktop/mobile widths
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || isEditing || !cleanText) {
      setIsOverflowing(false);
      return;
    }

    const measure = () => {
      if (!textRef.current) return;
      if (isExpanded) {
        // Check whether unexpanded text would exceed maxLines so "Show less" stays accurate on resize
        const styles = window.getComputedStyle(textRef.current);
        const lineHeight = parseFloat(styles.lineHeight) || (parseFloat(styles.fontSize) * 1.55) || 21;
        const maxAllowedHeight = lineHeight * maxLines + 3;
        setIsOverflowing(textRef.current.scrollHeight > maxAllowedHeight);
      } else {
        setIsOverflowing(textRef.current.scrollHeight > textRef.current.clientHeight + 2);
      }
    };

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [cleanText, maxLines, isExpanded, isEditing]);

  if (hideWhenEmpty && !cleanText && !isEditing) {
    return null;
  }

  const handleStartEdit = () => {
    setDraft(cleanText);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraft(cleanText);
    setIsEditing(false);
  };

  const handleCommitSave = async () => {
    if (!onSave || isSaving) return;
    setIsSaving(true);
    try {
      await onSave(draft);
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTextareaKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleCommitSave();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCancelEdit();
    }
  };

  const wrapperClass = [
    'tb-expandable-notes',
    surface === 'inline' ? 'is-inline' : 'is-card',
    className
  ].filter(Boolean).join(' ');

  return (
    <div className={wrapperClass}>
      {(title || (editable && !isEditing)) && (
        <div className="tb-notes-header">
          {title ? (
            <h4 className="tb-notes-title">{title}</h4>
          ) : (
            <span />
          )}
          {editable && !isEditing && (
            <button
              type="button"
              className="tb-notes-edit-btn"
              onClick={handleStartEdit}
              aria-label={cleanText ? `Edit ${ariaContext}` : `Add ${ariaContext}`}
            >
              {cleanText ? <Edit2 size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
              <span>{cleanText ? 'Edit' : 'Add Note'}</span>
            </button>
          )}
        </div>
      )}

      {isEditing ? (
        <div className="tb-notes-editor">
          <label htmlFor={editorId} className="visually-hidden">
            {title || `Edit ${ariaContext}`}
          </label>
          <textarea
            id={editorId}
            ref={textareaRef}
            className="form-control tb-notes-textarea"
            rows={rows}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
            placeholder={placeholder}
          />
          <div className="tb-notes-editor-actions">
            <span className="tb-notes-editor-hint">⌘/Ctrl + Enter to save</span>
            <div className="tb-notes-editor-btns">
              <button
                type="button"
                className="btn btn-secondary tb-notes-action-btn"
                onClick={handleCancelEdit}
                disabled={isSaving}
              >
                <X size={13} aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                className="btn btn-primary tb-notes-action-btn"
                onClick={handleCommitSave}
                disabled={isSaving}
              >
                <Check size={13} aria-hidden="true" />
                <span>{isSaving ? 'Saving...' : 'Save'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : cleanText ? (
        <div className="tb-notes-read-body">
          <p
            ref={textRef}
            className={`tb-notes-text${!isExpanded ? ' is-clamped' : ''}`}
            style={{ '--tb-clamp-lines': maxLines }}
          >
            {cleanText}
          </p>
          {(isOverflowing || isExpanded) && (
            <button
              type="button"
              className="tb-notes-more-btn"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? `Show less of ${ariaContext}` : `More about ${ariaContext}`}
            >
              <span>{isExpanded ? 'Show less' : 'More'}</span>
              {isExpanded
                ? <ChevronUp size={13} aria-hidden="true" />
                : <ChevronDown size={13} aria-hidden="true" />}
            </button>
          )}
        </div>
      ) : (
        <p className="tb-notes-empty">{emptyText}</p>
      )}
    </div>
  );
}
