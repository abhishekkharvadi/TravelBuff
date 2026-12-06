import React, { useState, useEffect, useMemo } from 'react';
import { Camera, Image, ExternalLink, Check, Search, AlertCircle, MapPin, X, RefreshCw } from 'lucide-react';
import { getVisits, isAlbumInVisits } from '../utils/immichUtils';

export default function TripImmichAlbumModal({
  isOpen,
  onClose,
  trip,
  locations = [],
  itineraries = [],
  places = [],
  token = '',
  onSaveAlbum,
  existingAlbum = null
}) {
  const [sourceMode, setSourceMode] = useState('server'); // 'server' | 'link'
  const [immichUrl, setImmichUrl] = useState('');
  const [immichAltUrl, setImmichAltUrl] = useState('');
  const [isImmichConfigured, setIsImmichConfigured] = useState(false);
  const [allImmichAlbums, setAllImmichAlbums] = useState([]);
  const [loadingAlbums, setLoadingAlbums] = useState(false);
  const [albumSearch, setAlbumSearch] = useState('');

  // Form State
  const [selectedAlbumId, setSelectedAlbumId] = useState('');
  const [albumName, setAlbumName] = useState('');
  const [albumLink, setAlbumLink] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [assetCount, setAssetCount] = useState(0);

  // Association Mode: 'all' | 'custom' | 'none'
  const [assocMode, setAssocMode] = useState('all');
  const [selectedLocationIds, setSelectedLocationIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 1. Determine all unique locations visited in this trip
  const tripLocations = useMemo(() => {
    if (!trip) return [];
    let notesObj = {};
    try {
      notesObj = typeof trip.notes === 'string' ? JSON.parse(trip.notes) : (trip.notes || {});
    } catch (_) {}

    const locIdsFromNotes = Array.isArray(notesObj.locationIds) ? notesObj.locationIds : [];
    const locIdsFromDays = Object.values(notesObj.dayLocations || {}).flat().filter(Boolean);

    const locIdsFromItinerary = [];
    const tripItems = (itineraries || []).filter(it => String(it.trip_id) === String(trip.id));
    tripItems.forEach(item => {
      if (item.location_id) {
        locIdsFromItinerary.push(item.location_id);
      }
      if (item.place_id) {
        const p = (places || []).find(pl => String(pl.id) === String(item.place_id));
        if (p && p.location_id) {
          locIdsFromItinerary.push(p.location_id);
        }
      }
    });

    const combinedIds = Array.from(new Set([
      ...locIdsFromNotes,
      ...locIdsFromDays,
      ...locIdsFromItinerary
    ].map(String)));

    const matched = combinedIds
      .map(id => (locations || []).find(l => String(l.id) === id))
      .filter(Boolean);

    return matched.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [trip, itineraries, places, locations]);

  // 2. Fetch Immich configuration & albums
  useEffect(() => {
    if (!isOpen) return;

    fetch('/api/configs', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.ok ? res.json() : null)
      .then(cfg => {
        if (cfg && cfg.immich_url && cfg.immich_key) {
          setIsImmichConfigured(true);
          setImmichUrl(cfg.immich_url);
          setImmichAltUrl(cfg.immich_alt_url || '');
          setSourceMode('server');

          // Fetch albums
          setLoadingAlbums(true);
          fetch('/api/immich/albums', {
            headers: { Authorization: `Bearer ${token}` }
          })
            .then(res => res.ok ? res.json() : [])
            .then(data => {
              setAllImmichAlbums(Array.isArray(data) ? data : []);
              setLoadingAlbums(false);
            })
            .catch(() => {
              setAllImmichAlbums([]);
              setLoadingAlbums(false);
            });
        } else {
          setIsImmichConfigured(false);
          setSourceMode('link');
        }
      })
      .catch(() => {
        setIsImmichConfigured(false);
        setSourceMode('link');
      });
  }, [isOpen, token]);

  // 3. Initialize fields if editing existing album or adding fresh
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');

    if (existingAlbum) {
      setSelectedAlbumId(existingAlbum.immichAlbumId || existingAlbum.id || '');
      setAlbumName(existingAlbum.albumName || '');
      setAlbumLink(existingAlbum.albumLink || '');
      setStartDate(existingAlbum.startDate || trip?.start_date || '');
      setEndDate(existingAlbum.endDate || trip?.end_date || '');
      setAssetCount(existingAlbum.assetCount || 0);

      const existingLocs = Array.isArray(existingAlbum.associatedLocationIds)
        ? existingAlbum.associatedLocationIds.map(String)
        : [];
      setSelectedLocationIds(existingLocs);
      setAssocMode(existingLocs.length === tripLocations.length && tripLocations.length > 0 ? 'all' : (existingLocs.length > 0 ? 'custom' : 'none'));
      if (existingAlbum.albumLink && !existingAlbum.immichAlbumId) {
        setSourceMode('link');
      }
    } else {
      setSelectedAlbumId('');
      setAlbumName(trip?.name ? `${trip.name} Photos` : 'Trip Photos');
      setAlbumLink('');
      setStartDate(trip?.start_date || '');
      setEndDate(trip?.end_date || '');
      setAssetCount(0);
      setAssocMode('all');
      setSelectedLocationIds(tripLocations.map(l => String(l.id)));
    }
  }, [isOpen, existingAlbum, trip, tripLocations]);

  // Handle selecting an album from Immich dropdown
  const handleSelectImmichAlbum = (album) => {
    if (!album) return;
    setSelectedAlbumId(album.id);
    setAlbumName(album.albumName || 'Immich Album');
    setAssetCount(album.assetCount || 0);
    if (album.startDate) setStartDate(album.startDate);
    if (album.endDate) setEndDate(album.endDate);

    const baseUrl = (immichAltUrl || immichUrl || '').replace(/\/$/, '');
    if (baseUrl) {
      setAlbumLink(`${baseUrl}/albums/${album.id}`);
    }
  };

  const handleToggleLocation = (locId) => {
    const sId = String(locId);
    setSelectedLocationIds(prev => 
      prev.includes(sId) ? prev.filter(id => id !== sId) : [...prev, sId]
    );
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!albumName.trim()) {
      setErrorMsg('Please provide an album name.');
      return;
    }

    if (sourceMode === 'server' && !selectedAlbumId && !albumLink.trim()) {
      setErrorMsg('Please select an Immich album from the list.');
      return;
    }

    if (sourceMode === 'link' && !albumLink.trim()) {
      setErrorMsg('Please provide an Immich album URL or link.');
      return;
    }

    setSaving(true);
    setErrorMsg('');

    try {
      const targetLocIds = assocMode === 'all'
        ? tripLocations.map(l => String(l.id))
        : (assocMode === 'custom' ? selectedLocationIds : []);

      const albumData = {
        id: existingAlbum?.id || `alb_${Date.now()}`,
        immichAlbumId: selectedAlbumId || null,
        albumName: albumName.trim(),
        albumLink: albumLink.trim() || null,
        startDate: startDate || null,
        endDate: endDate || null,
        assetCount: assetCount || 0,
        associatedLocationIds: targetLocIds,
        updatedAt: new Date().toISOString()
      };

      await onSaveAlbum(albumData, targetLocIds);
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save album');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(5px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1300,
      padding: '16px'
    }}>
      <div style={{
        background: 'var(--bg-surface-elevated)',
        border: '1px solid var(--border-glass)',
        borderRadius: 'var(--radius-lg)',
        width: '100%',
        maxWidth: '620px',
        maxHeight: '90vh',
        overflowY: 'auto',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.6)',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {/* Header */}
        <div style={{
          padding: '18px 22px',
          borderBottom: '1px solid var(--border-glass)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              background: 'rgba(6, 182, 212, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#06b6d4'
            }}>
              <Camera size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                {existingAlbum ? 'Edit Trip Photo Album' : 'Link Immich Album to Trip'}
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Connect photos and automatically associate them with trip destinations
              </p>
            </div>
          </div>
          <button
            type="button"
            className="photo-action-btn"
            onClick={onClose}
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSave} style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {errorMsg && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '8px',
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              color: '#f87171',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Source Selector Tabs */}
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
              Album Source
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setSourceMode('server')}
                disabled={!isImmichConfigured}
                style={{
                  flex: 1,
                  padding: '8px 12px',
                  borderRadius: '6px',
                  border: `1px solid ${sourceMode === 'server' ? 'var(--accent-primary)' : 'var(--border-glass)'}`,
                  background: sourceMode === 'server' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.03)',
                  color: sourceMode === 'server' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: isImmichConfigured ? 'pointer' : 'not-allowed',
                  opacity: isImmichConfigured ? 1 : 0.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <Image size={15} />
                <span>Connected Immich {isImmichConfigured && `(${allImmichAlbums.length})`}</span>
              </button>

              <button
                type="button"
                onClick={() => setSourceMode('link')}
                style={{
                  flex: 1,
                  padding: '8px 12px',
                  borderRadius: '6px',
                  border: `1px solid ${sourceMode === 'link' ? 'var(--accent-primary)' : 'var(--border-glass)'}`,
                  background: sourceMode === 'link' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.03)',
                  color: sourceMode === 'link' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <ExternalLink size={15} />
                <span>Shared URL / Link</span>
              </button>
            </div>
          </div>

          {/* Connected Immich Server Selector */}
          {sourceMode === 'server' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Select Immich Album
                </label>
                {loadingAlbums && <RefreshCw size={12} className="sync-spinner" />}
              </div>

              <div style={{ position: 'relative', marginBottom: '8px' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Filter albums by name..."
                  value={albumSearch}
                  onChange={(e) => setAlbumSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '7px 10px 7px 32px',
                    fontSize: '0.82rem',
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '6px',
                    color: 'var(--text-primary)'
                  }}
                />
              </div>

              <div style={{
                maxHeight: '160px',
                overflowY: 'auto',
                border: '1px solid var(--border-glass)',
                borderRadius: '6px',
                background: 'rgba(0, 0, 0, 0.2)'
              }}>
                {allImmichAlbums
                  .filter(a => a.albumName.toLowerCase().includes(albumSearch.toLowerCase()))
                  .map(a => {
                    const isSelected = selectedAlbumId === a.id;
                    return (
                      <div
                        key={a.id}
                        onClick={() => handleSelectImmichAlbum(a)}
                        style={{
                          padding: '8px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          background: isSelected ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                          borderBottom: '1px solid rgba(255, 255, 255, 0.04)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '0.84rem', fontWeight: isSelected ? 600 : 400, color: isSelected ? 'var(--accent-primary)' : 'var(--text-primary)' }}>
                            {a.albumName}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                            {a.assetCount || 0} photos
                          </span>
                          {isSelected && <Check size={14} style={{ color: 'var(--accent-primary)' }} />}
                        </div>
                      </div>
                    );
                  })}
                {allImmichAlbums.filter(a => a.albumName.toLowerCase().includes(albumSearch.toLowerCase())).length === 0 && (
                  <div style={{ padding: '16px', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    No matching albums found on your Immich server.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Shared Link Field */}
          {sourceMode === 'link' && (
            <div>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                Shared Immich Album URL / Link
              </label>
              <input
                type="url"
                placeholder="https://immich.example.com/share/xxxx or album link"
                value={albumLink}
                onChange={(e) => setAlbumLink(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  fontSize: '0.84rem',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '6px',
                  color: 'var(--text-primary)'
                }}
              />
            </div>
          )}

          {/* Album Title */}
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
              Album Title in TravelBuff
            </label>
            <input
              type="text"
              placeholder="e.g. Japan Autumn 2026 Photos"
              value={albumName}
              onChange={(e) => setAlbumName(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                fontSize: '0.84rem',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid var(--border-glass)',
                borderRadius: '6px',
                color: 'var(--text-primary)'
              }}
              required
            />
          </div>

          {/* Date Range Telemetry */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                Start Date (Optional)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 10px',
                  fontSize: '0.82rem',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '6px',
                  color: 'var(--text-primary)'
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                End Date (Optional)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 10px',
                  fontSize: '0.82rem',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '6px',
                  color: 'var(--text-primary)'
                }}
              />
            </div>
          </div>

          {/* Location Association Section */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid var(--border-glass)',
            borderRadius: '8px',
            padding: '14px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
              <MapPin size={16} style={{ color: '#10b981' }} />
              <strong style={{ fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                Location Association
              </strong>
            </div>

            <p style={{ margin: '0 0 12px 0', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: '1.4' }}>
              Associating this album will automatically record visit dates and attach the album to your trip destinations in the Locations library. Existing older albums on those locations will be preserved without duplication.
            </p>

            {tripLocations.length === 0 ? (
              <div style={{ padding: '8px 12px', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', fontSize: '0.78rem' }}>
                No destinations currently added to this trip itinerary yet. The album will remain linked to the trip plan.
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', gap: '12px', marginBottom: '12px', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="assocMode"
                      value="all"
                      checked={assocMode === 'all'}
                      onChange={() => {
                        setAssocMode('all');
                        setSelectedLocationIds(tripLocations.map(l => String(l.id)));
                      }}
                    />
                    <span>All Trip Locations ({tripLocations.length})</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="assocMode"
                      value="custom"
                      checked={assocMode === 'custom'}
                      onChange={() => setAssocMode('custom')}
                    />
                    <span>Choose Locations</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="assocMode"
                      value="none"
                      checked={assocMode === 'none'}
                      onChange={() => {
                        setAssocMode('none');
                        setSelectedLocationIds([]);
                      }}
                    />
                    <span>Trip Only</span>
                  </label>
                </div>

                {/* Location Checklist */}
                {assocMode !== 'none' && (
                  <div style={{
                    maxHeight: '140px',
                    overflowY: 'auto',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '6px',
                    background: 'rgba(0, 0, 0, 0.15)',
                    padding: '4px'
                  }}>
                    {tripLocations.map(loc => {
                      const isChecked = assocMode === 'all' || selectedLocationIds.includes(String(loc.id));
                      const existingVisits = getVisits(loc);
                      const isDuplicate = isAlbumInVisits(
                        existingVisits,
                        selectedAlbumId,
                        albumLink,
                        albumName,
                        startDate
                      );

                      return (
                        <div
                          key={loc.id}
                          onClick={() => {
                            if (assocMode === 'custom') handleToggleLocation(loc.id);
                          }}
                          style={{
                            padding: '6px 10px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            cursor: assocMode === 'custom' ? 'pointer' : 'default',
                            borderRadius: '4px',
                            background: isChecked ? 'rgba(16, 185, 129, 0.08)' : 'transparent',
                            marginBottom: '2px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={assocMode === 'all'}
                              onChange={() => handleToggleLocation(loc.id)}
                            />
                            <span style={{ fontSize: '0.82rem', fontWeight: isChecked ? 600 : 400, color: 'var(--text-primary)' }}>
                              {loc.name}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {isDuplicate ? (
                              <span style={{ fontSize: '0.7rem', color: '#10b981', background: 'rgba(16, 185, 129, 0.15)', padding: '2px 6px', borderRadius: '4px' }}>
                                Already Linked
                              </span>
                            ) : existingVisits.length > 0 ? (
                              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                {existingVisits.length} prior {existingVisits.length === 1 ? 'album' : 'albums'} (will append)
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                Fresh link
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Action Buttons */}
          <div style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
            marginTop: '8px'
          }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={saving}
              style={{ width: 'auto', padding: '8px 16px', fontSize: '0.84rem' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              style={{
                width: 'auto',
                padding: '8px 18px',
                fontSize: '0.84rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              {saving ? <RefreshCw size={14} className="sync-spinner" /> : <Camera size={14} />}
              <span>{existingAlbum ? 'Save Changes' : 'Link Album & Associate'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
