import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Link2,
  RotateCcw,
  Upload,
  X
} from 'lucide-react';
import { formatPhotoUrl } from '../../utils/photoResolver.js';

/**
 * Resize/compress a local image file to a lightweight JPEG Data URL when offline
 * so custom covers still work in offline Trip Mode without bloating IndexedDB.
 */
const compressImageToDataUrl = (file, maxWidth = 1400, quality = 0.82) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (_) {
          resolve(String(reader.result || ''));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

/**
 * Modal for picking, uploading, pasting, positioning, or resetting a Trip's Cover Photo.
 * Saves coverImage & coverPosition inside trips.notes JSON via the parent's queueSyncAction handler.
 */
export default function TripCoverPickerModal({
  isOpen,
  trip,
  currentCover,
  candidatePhotos = [],
  token = '',
  onSave,
  onClose
}) {
  const [activeTab, setActiveTab] = useState('trip'); // 'trip' | 'custom'
  const [selectedUrl, setSelectedUrl] = useState('');
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [position, setPosition] = useState('center');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const initialUrl = currentCover?.source === 'custom' ? (currentCover.url || '') : (currentCover?.url || '');
    setSelectedUrl(initialUrl);
    setCustomUrlInput(currentCover?.source === 'custom' ? (currentCover.url || '') : '');
    setPosition(currentCover?.position || 'center');
    setActiveTab(candidatePhotos.length > 0 ? 'trip' : 'custom');
    setStatusMessage('');
    setUploading(false);
    setSaving(false);
  }, [isOpen, trip?.id]);

  if (!isOpen || !trip) return null;

  const previewUrl = formatPhotoUrl(selectedUrl) || selectedUrl;
  const fallbackGradient = currentCover?.fallbackGradient ||
    'linear-gradient(135deg var(--in-oklab), #132a4a 0%, #1d4e6b 55%, #0f172a 100%)';

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMessage('');

    const authToken = token || (typeof localStorage !== 'undefined' ? localStorage.getItem('token') || '' : '');
    try {
      if (navigator.onLine !== false && authToken) {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
          body: formData
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.fileUrl) {
            setSelectedUrl(data.fileUrl);
            setCustomUrlInput(data.fileUrl);
            setStatusMessage('Image uploaded successfully.');
            setUploading(false);
            return;
          }
        }
      }
      // Offline or fallback: store compressed data URL so offline Trip Mode stays self-contained
      const dataUrl = await compressImageToDataUrl(file);
      setSelectedUrl(dataUrl);
      setCustomUrlInput('');
      setStatusMessage('Saved local preview (offline mode). Click Save Cover to apply.');
    } catch (_) {
      try {
        const dataUrl = await compressImageToDataUrl(file);
        setSelectedUrl(dataUrl);
        setCustomUrlInput('');
        setStatusMessage('Server unreachable — using compressed local cover image.');
      } catch (err) {
        setStatusMessage(err?.message || 'Failed to read image file.');
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyUrlInput = () => {
    const trimmed = customUrlInput.trim();
    if (!trimmed) return;
    setSelectedUrl(trimmed);
    setStatusMessage('');
  };

  const handleSave = async () => {
    if (!onSave) return;
    setSaving(true);
    try {
      await onSave(selectedUrl || '', position);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleResetToAuto = async () => {
    if (!onSave) return;
    setSaving(true);
    try {
      await onSave('', 'center');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trip-cover-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-content trip-cover-picker-modal">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            <h3 id="trip-cover-picker-title" style={{ margin: 0, fontSize: '1.12rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ImageIcon size={18} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
              Customize Trip Cover
            </h3>
            <p style={{ margin: '3px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Choose a photo from your trip destinations, upload an image, or adjust the focal crop.
            </p>
          </div>
          <button
            type="button"
            className="trip-header-icon-btn"
            onClick={onClose}
            aria-label="Close cover picker"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Live 16:5 Hero Banner Preview */}
        <div className="trip-cover-preview-banner">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`${trip.name} cover preview`}
              style={{ objectPosition: position }}
            />
          ) : (
            <div style={{ position: 'absolute', inset: 0, background: fallbackGradient }} />
          )}
          <div className="trip-hero-scrim" />
          <div style={{
            position: 'absolute',
            left: '16px',
            right: '16px',
            bottom: '12px',
            zIndex: 2,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: '8px'
          }}>
            <span style={{
              fontSize: '1.05rem',
              fontWeight: 800,
              color: '#ffffff',
              textShadow: '0 2px 8px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
              {trip.name}
            </span>
            <span className="trip-glass-pill" style={{ fontSize: '0.66rem' }}>
              {previewUrl ? `Crop: ${position}` : 'Auto Gradient'}
            </span>
          </div>
        </div>

        {/* Source Tabs + Focal Position Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div className="trip-cover-picker-tabs" role="tablist" aria-label="Cover image sources">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'trip'}
              className={`trip-cover-picker-tab ${activeTab === 'trip' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('trip')}
            >
              <Camera size={14} aria-hidden="true" />
              Trip Photos ({candidatePhotos.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'custom'}
              className={`trip-cover-picker-tab ${activeTab === 'custom' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('custom')}
            >
              <Upload size={14} aria-hidden="true" />
              Upload / URL
            </button>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Focal point:</span>
            <div className="trip-cover-pos-group" role="group" aria-label="Cover vertical focal point">
              {(['top', 'center', 'bottom']).map(pos => (
                <button
                  key={pos}
                  type="button"
                  className={`trip-cover-pos-btn ${position === pos ? 'is-active' : ''}`}
                  onClick={() => setPosition(pos)}
                >
                  {pos.charAt(0).toUpperCase() + pos.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tab 1: Candidate Photos from Trip Destinations & Stops */}
        {activeTab === 'trip' && (
          candidatePhotos.length > 0 ? (
            <div className="trip-cover-candidate-grid">
              {candidatePhotos.map((cand) => {
                const isSelected = previewUrl === cand.url || selectedUrl === cand.url;
                return (
                  <button
                    key={cand.url}
                    type="button"
                    className={`trip-cover-candidate-tile ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      setSelectedUrl(cand.url);
                      setStatusMessage('');
                    }}
                    title={cand.label}
                  >
                    <img src={cand.url} alt={cand.label} loading="lazy" />
                    <span className="trip-hub-photo-caption">{cand.label}</span>
                    {isSelected && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '6px',
                          right: '6px',
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          background: 'var(--accent-primary)',
                          color: '#ffffff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.4)'
                        }}
                      >
                        <Check size={13} strokeWidth={3} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div style={{
              padding: '22px 16px',
              borderRadius: '12px',
              border: '1px dashed var(--border-glass)',
              textAlign: 'center',
              color: 'var(--text-secondary)',
              fontSize: '0.84rem'
            }}>
              No destination or stop photos found for this trip yet. Upload a custom cover image or paste a photo URL in the <b>Upload / URL</b> tab.
            </div>
          )
        )}

        {/* Tab 2: Upload Custom Image or Paste Image URL */}
        {activeTab === 'custom' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{
              padding: '16px',
              borderRadius: '12px',
              border: '1px dashed var(--border-glass)',
              background: 'var(--bg-surface-elevated)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}>
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Upload Cover Image
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  JPG, PNG, or WebP. Wide landscape photos look best on hero banners.
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                style={{ width: 'auto', padding: '8px 14px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '7px' }}
              >
                <Upload size={15} aria-hidden="true" />
                {uploading ? 'Uploading...' : 'Choose Image'}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label htmlFor="trip-cover-url-input" style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Link2 size={13} aria-hidden="true" />
                Or paste an image URL
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  id="trip-cover-url-input"
                  type="url"
                  className="form-control"
                  placeholder="https://example.com/destination-cover.jpg"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyUrlInput();
                    }
                  }}
                  style={{ height: '38px', padding: '6px 12px', fontSize: '0.84rem' }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleApplyUrlInput}
                  disabled={!customUrlInput.trim()}
                  style={{ width: 'auto', padding: '6px 14px', fontSize: '0.82rem', flexShrink: 0 }}
                >
                  Preview
                </button>
              </div>
            </div>
          </div>
        )}

        {statusMessage && (
          <div style={{ fontSize: '0.78rem', color: 'var(--accent-emerald-text)', fontWeight: 600 }}>
            {statusMessage}
          </div>
        )}

        {/* Modal Footer */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
          paddingTop: '10px',
          borderTop: '1px solid var(--border-glass)'
        }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={saving}
            onClick={handleResetToAuto}
            style={{ width: 'auto', padding: '8px 13px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            title="Clear custom cover and restore automatic destination photo or gradient"
          >
            <RotateCcw size={14} aria-hidden="true" />
            Reset to Auto
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={onClose}
              style={{ width: 'auto', padding: '8px 14px', fontSize: '0.82rem' }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || uploading}
              onClick={handleSave}
              style={{ width: 'auto', padding: '8px 18px', fontSize: '0.82rem' }}
            >
              {saving ? 'Saving...' : 'Save Cover'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
