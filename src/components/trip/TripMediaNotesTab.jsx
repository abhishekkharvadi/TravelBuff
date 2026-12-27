import React, { useMemo, useState } from 'react';
import {
  Camera,
  Edit,
  ExternalLink,
  FileText,
  Plus,
  Trash2
} from 'lucide-react';
import ChecklistRenderer, { ChecklistTemplatePicker } from '../common/ChecklistRenderer.jsx';
import ExpandableNotes from '../common/ExpandableNotes.jsx';
import { hasChecklistItems, sortNotesChecklistsFirst } from '../../utils/checklistUtils.js';
import { formatNoteDateBadge, resolveNoteMatchedDays } from '../../utils/noteDateUtils.js';

/**
 * Tab 6: Media & Notes (Immich Photo Albums + Trip Notes & Travel Journal with Edit Note).
 */
export default function TripMediaNotesTab({
  selectedTrip,
  tripImmichAlbums = [],
  locations = [],
  notesList = [],
  itineraryDays = [],
  isReadOnlyTrip = false,
  printOptNotes = true,
  onOpenLinkAlbum,
  onEditAlbum,
  onUnlinkAlbum,
  onOpenAddNote,
  onStartEditNote,
  onDeleteNote,
  onQuickCreateChecklist,
  onAppendToChecklist,
  onUpdateNoteContent
}) {
  const [noteCategoryFilter, setNoteCategoryFilter] = useState('All');
  const [checklistFeedback, setChecklistFeedback] = useState('');

  const currentNotes = useMemo(() => {
    const tripScoped = (notesList || []).filter(n => selectedTrip && String(n.trip_id) === String(selectedTrip.id));
    return sortNotesChecklistsFirst(tripScoped);
  }, [notesList, selectedTrip]);

  const existingChecklists = useMemo(() => {
    return currentNotes.filter(n => hasChecklistItems(n.content));
  }, [currentNotes]);

  const handleAppendChecklist = async (targetNote, result) => {
    if (!onAppendToChecklist) return;
    await onAppendToChecklist(targetNote, result);
    const label = targetNote?.title || 'Packing Checklist';
    const msg = result.addedCount > 0
      ? `Added ${result.addedCount} item${result.addedCount === 1 ? '' : 's'} to "${label}"${result.skippedCount > 0 ? ` (${result.skippedCount} duplicate${result.skippedCount === 1 ? '' : 's'} skipped)` : ''}`
      : `All items from "${result.templateTitle || 'template'}" are already in "${label}"`;
    setChecklistFeedback(msg);
    setTimeout(() => {
      setChecklistFeedback((prev) => (prev === msg ? '' : prev));
    }, 4000);
  };

  const noteCategories = useMemo(() => {
    const cats = Array.from(new Set(currentNotes.map(n => n.category || 'General')));
    return cats.length > 1 ? ['All', ...cats] : [];
  }, [currentNotes]);

  const filteredNotes = useMemo(() => {
    if (noteCategoryFilter === 'All') return currentNotes;
    return currentNotes.filter(n => (n.category || 'General') === noteCategoryFilter);
  }, [currentNotes, noteCategoryFilter]);

  const filteredChecklists = useMemo(() => {
    return filteredNotes.filter(n => hasChecklistItems(n.content));
  }, [filteredNotes]);

  const filteredRegularNotes = useMemo(() => {
    return filteredNotes.filter(n => !hasChecklistItems(n.content));
  }, [filteredNotes]);

  const renderNoteCard = (note, isChecklistCard) => {
    const badge = formatNoteDateBadge(resolveNoteMatchedDays(note, itineraryDays));
    return (
      <article
        key={note.id}
        className={`tb-trip-note-card${isChecklistCard ? ' is-checklist' : ''}`}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
          <strong style={{ fontSize: '0.92rem', color: 'var(--text-primary)' }}>
            {note.title || 'Trip Note'}
          </strong>
          {!isReadOnlyTrip && (
            <div className="no-print" style={{ display: 'inline-flex', gap: '4px', flexShrink: 0 }}>
              <button
                type="button"
                className="photo-action-btn"
                onClick={() => onStartEditNote(note)}
                title="Edit Note"
                aria-label={`Edit note ${note.title || 'Trip Note'}`}
              >
                <Edit size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="photo-action-btn"
                onClick={() => onDeleteNote(note.id)}
                title="Delete Note"
                aria-label={`Delete note ${note.title || 'Trip Note'}`}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        <div className="tb-note-card-badges">
          <span style={{
            fontSize: '0.68rem',
            backgroundColor: 'rgba(139, 92, 246, 0.14)',
            color: 'var(--accent-primary)',
            padding: '2px 7px',
            borderRadius: '999px',
            textTransform: 'uppercase',
            fontWeight: 700
          }}>
            {note.category || 'General'}
          </span>
          {badge && (
            <span
              className={`tb-note-date-badge ${badge.source === 'explicit' ? 'is-explicit' : 'is-auto'}`}
              title={badge.source === 'explicit' ? 'Pinned to this trip day (shown in Trip Mode Today)' : 'Auto-detected from note text (shown in Trip Mode Today)'}
            >
              {badge.source === 'explicit' ? '📅' : '✨'} {badge.label}
            </span>
          )}
        </div>
        {isChecklistCard ? (
          <ChecklistRenderer
            note={note}
            content={note.content}
            readOnly={isReadOnlyTrip}
            layout="grid"
            onChangeContent={(nextContent) => onUpdateNoteContent?.(note, nextContent)}
          />
        ) : (
          <ExpandableNotes
            value={note.content}
            maxLines={5}
            surface="inline"
            ariaContext={note.title || 'trip note'}
          />
        )}
      </article>
    );
  };

  return (
    <div className="trip-tab-panel-inner" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Immich Photo Albums Section (Screen-only, matches v7.10.0) */}
      <section
        id="trip-section-albums"
        className="no-print"
        style={{
          background: 'var(--bg-surface-elevated)',
          padding: '22px',
          borderRadius: '14px',
          border: '1px solid var(--border-glass)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Camera size={19} style={{ color: '#06b6d4' }} aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: '1.06rem' }}>Immich Photo Albums</h3>
            {tripImmichAlbums.length > 0 && (
              <span style={{ fontSize: '0.73rem', background: 'rgba(6, 182, 212, 0.15)', color: '#06b6d4', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                {tripImmichAlbums.length}
              </span>
            )}
          </div>

          {!isReadOnlyTrip && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenLinkAlbum}
              style={{ width: 'auto', padding: '6px 13px', fontSize: '0.79rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={14} aria-hidden="true" /> Link Immich Album
            </button>
          )}
        </div>

        {tripImmichAlbums.length === 0 ? (
          <div style={{
            padding: '24px',
            borderRadius: '10px',
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px dashed var(--border-glass)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px'
          }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              background: 'rgba(6, 182, 212, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#06b6d4'
            }}>
              <Camera size={20} aria-hidden="true" />
            </div>
            <div>
              <strong style={{ fontSize: '0.92rem', color: 'var(--text-primary)', display: 'block' }}>
                No Photo Albums Linked Yet
              </strong>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: '480px' }}>
                Link your Immich self-hosted albums or shared album links. TravelBuff automatically associates the photos and dates with all visited destinations in this trip!
              </p>
            </div>
            {!isReadOnlyTrip && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenLinkAlbum}
                style={{ width: 'auto', padding: '6px 14px', fontSize: '0.8rem', marginTop: '4px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Plus size={14} aria-hidden="true" /> Link Album
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '14px' }}>
            {tripImmichAlbums.map(album => {
              const assocLocs = (locations || []).filter(l =>
                Array.isArray(album.associatedLocationIds) && album.associatedLocationIds.includes(String(l.id))
              );
              return (
                <article
                  key={album.id}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '10px',
                    padding: '15px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div style={{ minInlineSize: 0 }}>
                        <strong style={{ fontSize: '0.96rem', color: 'var(--text-primary)', display: 'block' }}>
                          {album.albumName}
                        </strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                          {(album.startDate || album.endDate) && (
                            <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                              📅 {album.startDate}{album.endDate && album.endDate !== album.startDate ? ` → ${album.endDate}` : ''}
                            </span>
                          )}
                          {album.assetCount > 0 && (
                            <span style={{ fontSize: '0.72rem', background: 'rgba(6, 182, 212, 0.15)', color: '#06b6d4', padding: '1px 7px', borderRadius: '4px', fontWeight: 600 }}>
                              {album.assetCount} photos
                            </span>
                          )}
                        </div>
                      </div>

                      {album.albumLink && (
                        <a
                          href={album.albumLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary"
                          style={{
                            width: 'auto',
                            padding: '4px 10px',
                            fontSize: '0.74rem',
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            flexShrink: 0
                          }}
                          title="Open Album in Immich"
                        >
                          <span>Immich</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <div style={{ marginTop: '12px' }}>
                      <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 700, display: 'block', marginBottom: '6px' }}>
                        📍 Associated Destinations ({assocLocs.length})
                      </span>
                      {assocLocs.length === 0 ? (
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          Trip only (no destinations linked)
                        </span>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                          {assocLocs.map(loc => (
                            <span
                              key={loc.id}
                              style={{
                                fontSize: '0.72rem',
                                background: 'rgba(16, 185, 129, 0.12)',
                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                color: '#10b981',
                                padding: '2px 8px',
                                borderRadius: '999px',
                                fontWeight: 600
                              }}
                            >
                              {loc.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {!isReadOnlyTrip && (
                    <div style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                      gap: '8px',
                      borderTop: '1px solid var(--border-glass)',
                      paddingTop: '10px'
                    }}>
                      <button
                        type="button"
                        onClick={() => onEditAlbum(album)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                          fontSize: '0.76rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '4px 6px'
                        }}
                        title="Edit associated locations or album details"
                      >
                        <Edit size={13} aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUnlinkAlbum(album)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#f87171',
                          cursor: 'pointer',
                          fontSize: '0.76rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '4px 6px'
                        }}
                        title="Unlink album from trip"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>Unlink</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Trip Notes & Travel Journal Section (Printable when printOptNotes is checked) */}
      <section
        id="trip-section-notes"
        className={!printOptNotes ? 'no-print' : ''}
        style={{
          background: 'var(--bg-surface-elevated)',
          padding: '22px',
          borderRadius: '14px',
          border: '1px solid var(--border-glass)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '1.06rem' }}>
              <FileText size={19} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
              Trip Notes & Travel Journal
            </h3>
            {noteCategories.length > 0 && (
              <div className="no-print" style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap' }}>
                {noteCategories.map(cat => (
                  <button
                    key={cat}
                    type="button"
                    className="trip-day-chip"
                    onClick={() => setNoteCategoryFilter(cat)}
                    style={noteCategoryFilter === cat ? {
                      background: 'rgba(139, 92, 246, 0.2)',
                      borderColor: 'var(--accent-primary)',
                      color: 'var(--accent-primary)',
                      minBlockSize: '26px',
                      padding: '2px 9px',
                      fontSize: '0.72rem'
                    } : { minBlockSize: '26px', padding: '2px 9px', fontSize: '0.72rem' }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!isReadOnlyTrip && (
            <div className="no-print" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {onQuickCreateChecklist && (
                <ChecklistTemplatePicker
                  buttonLabel="Packing Checklist"
                  existingChecklists={existingChecklists}
                  onCreateFromTemplate={onQuickCreateChecklist}
                  onAppendToChecklist={onAppendToChecklist ? handleAppendChecklist : undefined}
                />
              )}
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: 'auto', padding: '6px 13px', fontSize: '0.79rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                onClick={onOpenAddNote}
              >
                <Plus size={14} aria-hidden="true" /> Add Note
              </button>
            </div>
          )}
        </div>

        {checklistFeedback && (
          <div className="tb-checklist-merge-toast no-print" role="status" aria-live="polite">
            {checklistFeedback}
          </div>
        )}

        {filteredNotes.length === 0 ? (
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontStyle: 'italic', margin: 0 }}>
            {isReadOnlyTrip
              ? 'No notes added to this trip.'
              : 'No notes added yet. Click "+ Add Note" to jot down flight details, hotel instructions, packing reminders, or daily reflections!'}
          </p>
        ) : (
          <div className="tb-trip-notes-sections">
            {filteredChecklists.length > 0 && (
              <div className="tb-trip-checklists-band">
                {filteredChecklists.map(note => renderNoteCard(note, true))}
              </div>
            )}
            {filteredRegularNotes.length > 0 && (
              <div className="tb-trip-notes-grid">
                {filteredRegularNotes.map(note => renderNoteCard(note, false))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
