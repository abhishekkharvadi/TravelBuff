import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Upload,
  X
} from 'lucide-react';
import { formatPhotoUrl } from '../../utils/photoResolver.js';

const compressImageToDataUrl = (file, maxWidth = 1200, quality = 0.82) =>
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
 * Modal for picking, uploading, pasting, or fetching a Location or Folder cover photo.
 * Saves via the parent handler to `locations.local_file_data` and `entity_photos`.
 */
export default function LocationCoverPickerModal({
  isOpen,
  location,
  currentCoverUrl = '',
  fallbackGradient,
  candidatePhotos = [],
  token = '',
  isFetching = false,
  onFetchCover,
  onSave,
  onClose
}) {
  const [activeTab, setActiveTab] = useState('gallery'); // 'gallery' | 'custom'
  const [selectedUrl, setSelectedUrl] = useState('');
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedUrl(currentCoverUrl || '');
    setCustomUrlInput('');
    setActiveTab(candidatePhotos.length > 0 ? 'gallery' : 'custom');
    setStatusMessage('');
    setUploading(false);
    setSaving(false);
  }, [isOpen, location?.id]);

  // Keep preview synced if Fetch Cover Image completes while modal is open
  useEffect(() => {
    if (isOpen && currentCoverUrl && !selectedUrl) {
      setSelectedUrl(currentCoverUrl);
    }
  }, [isOpen, currentCoverUrl]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !location) return null;

  const isFolder = location.is_folder === 1;
  const previewUrl = formatPhotoUrl(selectedUrl) || selectedUrl;
  const resolvedGradient =
    fallbackGradient ||
    'linear-gradient(135deg var(--in-oklab), #132a4a 0%, #1d4e6b 55%, #0f172a 100%)';

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMessage('');

    const authToken = token || (typeof localStorage !== 'undefined' ? (localStorage.getItem('tb_token') || localStorage.getItem('token') || '') : '');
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
            setStatusMessage('Image uploaded. Click Save Cover to apply.');
            setUploading(false);
            return;
          }
        }
      }
      const dataUrl = await compressImageToDataUrl(file);
      setSelectedUrl(dataUrl);
      setCustomUrlInput('');
      setStatusMessage('Using compressed local preview (offline mode). Click Save Cover to apply.');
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
    if (!onSave || !selectedUrl) return;
    setSaving(true);
    try {
      await onSave(selectedUrl);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerFetch = async () => {
    if (!onFetchCover) return;
    setStatusMessage('Fetching cover image from Wikipedia / Google...');
    try {
      const fetchedUrl = await onFetchCover(location);
      if (fetchedUrl) {
        setSelectedUrl(fetchedUrl);
        setStatusMessage('Cover photo fetched and ready.');
      } else {
        setStatusMessage('Fetch finished — check available photos or upload your own.');
      }
    } catch (_) {
      setStatusMessage('Could not fetch a cover image automatically.');
    }
  };

  return (
    <div
      className="modal-overlay no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-cover-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-content trip-cover-picker-modal">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            <h3 id="location-cover-picker-title" style={{ margin: 0, fontSize: '1.12rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ImageIcon size={18} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
              Customize {isFolder ? 'Folder' : 'Location'} Cover
            </h3>
            <p style={{ margin: '3px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Pick from saved {isFolder ? 'folder and child' : 'location and place'} photos, upload an image, or fetch a cover automatically.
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

        {/* Live Hero Cover Preview */}
        <div className="trip-cover-preview-banner" style={{ aspectRatio: '16 / 6' }}>
          {previewUrl ? (
            <img src={previewUrl} alt={`${location.name} cover preview`} />
          ) : (
            <div style={{ position: 'absolute', inset: 0, background: resolvedGradient }} />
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
              {location.name}
            </span>
            <span className="trip-glass-pill" style={{ fontSize: '0.66rem' }}>
              {previewUrl ? 'Cover Preview' : 'Auto Gradient'}
            </span>
          </div>
        </div>

        {/* Source Tabs */}
        <div className="trip-cover-picker-tabs" role="tablist" aria-label="Cover image sources">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gallery'}
            className={`trip-cover-picker-tab ${activeTab === 'gallery' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('gallery')}
          >
            <Camera size={14} aria-hidden="true" />
            Saved Photos ({candidatePhotos.length})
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

        {activeTab === 'gallery' ? (
          candidatePhotos.length > 0 ? (
            <div className="trip-cover-photo-grid">
              {candidatePhotos.map((cand) => {
                const formatted = formatPhotoUrl(cand.url) || cand.url;
                const isSelected = Boolean(previewUrl && formatted === previewUrl);
                return (
                  <button
                    key={cand.url}
                    type="button"
                    className={`trip-cover-photo-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedUrl(cand.url)}
                    title={cand.label}
                  >
                    <img src={formatted} alt={cand.label} loading="lazy" />
                    <span className="trip-cover-photo-option-label">{cand.label}</span>
                    {isSelected && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '6px',
                          right: '6px',
                          width: '22px',
                          height: '22px',
                          borderRadius: '999px',
                          background: 'var(--accent-primary)',
                          color: '#ffffff',
                          display: 'grid',
                          placeItems: 'center'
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
              padding: '22px',
              borderRadius: '12px',
              border: '1px dashed var(--border-glass)',
              textAlign: 'center',
              color: 'var(--text-secondary)',
              fontSize: '0.84rem'
            }}>
              No saved photos found yet. Upload an image, paste a URL, or use Fetch Photo below.
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{
              padding: '16px',
              borderRadius: '12px',
              border: '1px dashed var(--border-glass)',
              background: 'rgba(255, 255, 255, 0.02)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                  Upload from Device
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  JPG, PNG, or WebP. Saves to server uploads when online.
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
                style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 14px', fontSize: '0.8rem' }}
              >
                <Upload size={14} aria-hidden="true" />
                {uploading ? 'Uploading...' : 'Choose Image'}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label htmlFor="location-cover-url-input" style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Link2 size={13} aria-hidden="true" /> Or Paste Image URL
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  id="location-cover-url-input"
                  type="url"
                  className="form-control"
                  placeholder="https://example.com/photo.jpg"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyUrlInput();
                    }
                  }}
                  style={{ flex: 1, height: '38px', fontSize: '0.84rem' }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleApplyUrlInput}
                  style={{ width: 'auto', padding: '0 14px', height: '38px', fontSize: '0.8rem' }}
                >
                  Preview
                </button>
              </div>
            </div>
          </div>
        )}

        {statusMessage && (
          <div style={{ fontSize: '0.78rem', color: 'var(--accent-secondary)', padding: '6px 10px', borderRadius: '8px', background: 'rgba(6, 182, 212, 0.1)' }}>
            {statusMessage}
          </div>
        )}

        {/* Footer Actions */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid var(--border-glass)' }}>
          {onFetchCover ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={isFetching || saving}
              onClick={handleTriggerFetch}
              style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', fontSize: '0.8rem' }}
            >
              <RefreshCw size={14} className={isFetching ? 'sync-spinner' : ''} aria-hidden="true" />
              {isFetching ? 'Fetching...' : 'Fetch Photo'}
            </button>
          ) : (
            <span />
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              style={{ width: 'auto', padding: '8px 16px', fontSize: '0.82rem' }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!selectedUrl || saving || uploading}
              onClick={handleSave}
              style={{ width: 'auto', padding: '8px 18px', fontSize: '0.82rem', fontWeight: 700 }}
            >
              {saving ? 'Saving...' : 'Save Cover'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
