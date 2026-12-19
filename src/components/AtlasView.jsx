import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowLeft,
  Award,
  Check,
  CheckSquare,
  CloudOff,
  Compass,
  Download,
  Globe,
  Layers,
  Map as MapIcon,
  MapPin,
  Minus,
  Navigation,
  PanelRightClose,
  PanelRightOpen,
  Plane,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  ALL_ATLAS_COUNTRIES,
  COUNTRY_BY_ISO2,
  WORLD_ATLAS_GEO,
  iso2ToFlagEmoji,
  projectNaturalEarth
} from '../utils/countryMatcher.js';
import { formatAppDate } from '../utils/dateFormatter.js';

const DEFAULT_WORLD_VB = [24, 14, 952, 456];

const REGION_PRESETS = [
  { id: 'world', label: 'World', vb: DEFAULT_WORLD_VB },
  { id: 'europe', label: 'Europe', vb: [425, 42, 210, 155] },
  { id: 'asia', label: 'Asia', vb: [575, 55, 345, 255] },
  { id: 'namerica', label: 'N. America', vb: [60, 38, 330, 235] },
  { id: 'samerica', label: 'S. America', vb: [215, 235, 220, 245] },
  { id: 'africa', label: 'Africa', vb: [415, 165, 240, 245] },
  { id: 'oceania', label: 'Oceania', vb: [725, 255, 260, 215] }
];

const CONTINENT_TO_REGION_ID = {
  Europe: 'europe',
  Asia: 'asia',
  'North America': 'namerica',
  'South America': 'samerica',
  Africa: 'africa',
  Oceania: 'oceania'
};

const STATUS_META = {
  visited: { label: 'Visited', color: '#10b981', pillClass: 'is-visited' },
  lived: { label: 'Lived', color: '#f59e0b', pillClass: 'is-lived' },
  wishlist: { label: 'Planned', color: '#8b5cf6', pillClass: 'is-wishlist' },
  transit: { label: 'Transit', color: '#06b6d4', pillClass: 'is-transit' },
  unexplored: { label: 'Unexplored', color: '#475569', pillClass: 'is-unexplored' }
};

function buildCurvedArcPath(fromCoords, toCoords) {
  const [x1, y1] = projectNaturalEarth(fromCoords[0], fromCoords[1]);
  const [x2, y2] = projectNaturalEarth(toCoords[0], toCoords[1]);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2 - Math.min(95, dist * 0.24);
  return `M${x1} ${y1} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2} ${y2}`;
}

export default function AtlasView({
  token,
  syncStatus,
  initialCountryIso2 = null,
  onClearInitialCountry = null,
  onOpenTripMode,
  onOpenTrip,
  onOpenLocation
}) {
  const [atlas, setAtlas] = useState(null);
  const [loading, setLoading] = useState(true);
  const [offlineError, setOfflineError] = useState(false);

  // Filters & Modes
  const [selectedYear, setSelectedYear] = useState('');
  const [mapMode, setMapMode] = useState('vector'); // 'vector' | 'gps'
  const [mapStyle, setMapStyle] = useState(() => {
    try {
      const saved = localStorage.getItem('tb_atlas_map_style');
      return saved === 'editorial' ? 'editorial' : 'obsidian';
    } catch {
      return 'obsidian';
    }
  });
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [panelTab, setPanelTab] = useState('explorer'); // 'explorer' | 'continents'
  const [panelStatusFilter, setPanelStatusFilter] = useState('all'); // 'all' | 'visited' | 'lived' | 'wishlist' | 'transit'
  const [panelSearch, setPanelSearch] = useState('');
  const [includeOwnTracks, setIncludeOwnTracks] = useState(
    () => localStorage.getItem('tb_atlas_include_owntracks') === '1'
  );
  const [showShading, setShowShading] = useState(true);
  const [showPins, setShowPins] = useState(true);
  const [showArcs, setShowArcs] = useState(true);

  // Vector Map Viewport (zoom & pan via viewBox)
  const [activeRegion, setActiveRegion] = useState('world');
  const [viewBox, setViewBox] = useState(DEFAULT_WORLD_VB);
  const [hoveredCountry, setHoveredCountry] = useState(null);
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 });
  const dragStateRef = useRef({ dragging: false, startX: 0, startY: 0, origVb: DEFAULT_WORLD_VB });
  const svgRef = useRef(null);
  const stageRef = useRef(null);

  // Country Detail Slide-Over / Permanent Panel Inspector
  const [selectedIso2, setSelectedIso2] = useState(null);
  const [editStatus, setEditStatus] = useState('visited');
  const [editYear, setEditYear] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingCountry, setSavingCountry] = useState(false);
  const [drawerMsg, setDrawerMsg] = useState('');

  // Quick-Stamp Checklist Modal (native <dialog>)
  const checklistDialogRef = useRef(null);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [checklistSearch, setChecklistSearch] = useState('');
  const [checklistContinent, setChecklistContinent] = useState('All');
  const [pendingStamps, setPendingStamps] = useState({}); // { iso2: 'visited'|'lived'|'wishlist'|'clear' }
  const [savingBulk, setSavingBulk] = useState(false);

  // Passport Stamps filter & Inspector Modal (native <dialog>)
  const [stampFilter, setStampFilter] = useState('all'); // 'all' | 'unlocked' | 'locked'
  const stampDialogRef = useRef(null);
  const [activeStamp, setActiveStamp] = useState(null);

  // Live GPS Map (Leaflet)
  const leafletContainerRef = useRef(null);
  const leafletMapRef = useRef(null);
  const [footprintData, setFootprintData] = useState(null);
  const [pullingGps, setPullingGps] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState('');

  // PNG Export feedback
  const [exportingPng, setExportingPng] = useState(false);

  const fetchAtlasSummary = useCallback(async () => {
    const isOffline = syncStatus === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (!token || isOffline) {
      setOfflineError(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setOfflineError(false);
    try {
      const params = new URLSearchParams();
      if (selectedYear) params.set('year', selectedYear);
      params.set('includeOwnTracks', includeOwnTracks ? '1' : '0');
      const res = await fetch(`/api/atlas/summary?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setAtlas(data);
    } catch {
      setOfflineError(true);
    } finally {
      setLoading(false);
    }
  }, [token, syncStatus, selectedYear, includeOwnTracks]);

  useEffect(() => {
    fetchAtlasSummary();
  }, [fetchAtlasSummary]);

  // Honor initialCountryIso2 deep-link from Home Search
  useEffect(() => {
    if (initialCountryIso2) {
      setSelectedIso2(initialCountryIso2);
      setPanelCollapsed(false);
      if (onClearInitialCountry) onClearInitialCountry();
    }
  }, [initialCountryIso2]);

  const handleSelectCountry = useCallback((iso2) => {
    setSelectedIso2(iso2);
    if (iso2) setPanelCollapsed(false);
  }, []);

  const handleSetMapStyle = (nextStyle) => {
    setMapStyle(nextStyle);
    try {
      localStorage.setItem('tb_atlas_map_style', nextStyle);
    } catch (_) {}
  };

  // Sync Country Drawer form inputs when selectedIso2 changes
  useEffect(() => {
    if (!selectedIso2) return;
    const detail = atlas?.countries?.[selectedIso2];
    setEditStatus(detail?.manualRecord?.status || (detail?.status && detail.status !== 'unexplored' ? detail.status : 'visited'));
    setEditYear(detail?.manualRecord?.visit_year ? String(detail.manualRecord.visit_year) : '');
    setEditNotes(detail?.manualRecord?.notes || '');
    setDrawerMsg('');
  }, [selectedIso2, atlas]);

  // Native <dialog> open/close sync for Quick-Stamp Checklist
  useEffect(() => {
    const dlg = checklistDialogRef.current;
    if (!dlg) return;
    if (checklistOpen && !dlg.open) {
      dlg.showModal();
    } else if (!checklistOpen && dlg.open) {
      dlg.close();
    }
  }, [checklistOpen]);

  // Native <dialog> open/close sync for Passport Stamp Inspector
  useEffect(() => {
    const dlg = stampDialogRef.current;
    if (!dlg) return;
    if (activeStamp && !dlg.open) {
      dlg.showModal();
    } else if (!activeStamp && dlg.open) {
      dlg.close();
    }
  }, [activeStamp]);

  // Safari fallback for closedby="any" light dismiss on native modal dialogs
  const handleDialogBackdropPointer = (e, onClose) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const isOutside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (isOutside) onClose();
  };

  // Live GPS Map (Leaflet) lifecycle
  useEffect(() => {
    if (mapMode !== 'gps' || !token) return;
    let cancelled = false;

    fetch('/api/owntracks/footprint', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setFootprintData(data);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [mapMode, token]);

  useEffect(() => {
    if (mapMode !== 'gps' || !leafletContainerRef.current) return;
    if (leafletMapRef.current) {
      leafletMapRef.current.remove();
      leafletMapRef.current = null;
    }

    const isLight = document.body.classList.contains('light-theme');
    const map = L.map(leafletContainerRef.current, {
      center: [24, 14],
      zoom: 2,
      minZoom: 2,
      maxZoom: 14,
      worldCopyJump: true
    });
    leafletMapRef.current = map;

    L.tileLayer(
      isLight
        ? 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 19
      }
    ).addTo(map);

    // Draw shaded GeoJSON polygons for stamped countries
    const features = [];
    for (const c of WORLD_ATLAS_GEO.countries) {
      const detail = atlas?.countries?.[c.iso2];
      if (!detail || detail.status === 'unexplored') continue;
      const color = STATUS_META[detail.status]?.color || '#10b981';
      features.push({
        type: 'Feature',
        properties: { iso2: c.iso2, name: c.name, status: detail.status, color },
        geometry: {
          type: 'MultiPolygon',
          coordinates: c.rings.map((ring) => [ring])
        }
      });
    }
    if (features.length > 0 && showShading) {
      L.geoJSON(
        { type: 'FeatureCollection', features },
        {
          style: (feat) => ({
            fillColor: feat.properties.color,
            fillOpacity: 0.34,
            color: feat.properties.color,
            weight: 1.2
          }),
          onEachFeature: (feat, layer) => {
            layer.bindTooltip(`${iso2ToFlagEmoji(feat.properties.iso2)} ${feat.properties.name} (${STATUS_META[feat.properties.status]?.label || ''})`);
            layer.on('click', () => setSelectedIso2(feat.properties.iso2));
          }
        }
      ).addTo(map);
    }

    // Plot OwnTracks GPS breadcrumb trail
    const pts = Array.isArray(footprintData?.points) ? footprintData.points : [];
    if (pts.length > 0) {
      const latlngs = pts
        .filter((p) => Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)))
        .map((p) => [Number(p.latitude), Number(p.longitude)]);
      if (latlngs.length > 1) {
        L.polyline(latlngs, {
          color: '#06b6d4',
          weight: 2.5,
          opacity: 0.8
        }).addTo(map);
      }
      latlngs.forEach((ll, idx) => {
        if (idx % Math.max(1, Math.floor(latlngs.length / 80)) === 0 || idx === latlngs.length - 1) {
          L.circleMarker(ll, {
            radius: idx === latlngs.length - 1 ? 5 : 3,
            fillColor: '#22d3ee',
            color: '#0f172a',
            weight: 1,
            fillOpacity: 0.9
          }).addTo(map);
        }
      });
    }

    // Plot visited/planned location pins
    if (showPins && Array.isArray(atlas?.locationPins)) {
      for (const pin of atlas.locationPins) {
        L.circleMarker([pin.lat, pin.lon], {
          radius: 5,
          fillColor: pin.visited ? '#10b981' : '#8b5cf6',
          color: '#ffffff',
          weight: 1.2,
          fillOpacity: 0.95
        })
          .bindTooltip(`${pin.name} (${pin.visited ? 'Visited' : 'Planned'})`)
          .on('click', () => setSelectedIso2(pin.countryIso2))
          .addTo(map);
      }
    }

    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, [mapMode, atlas, footprintData, showShading, showPins]);

  const handlePullLatestGps = async () => {
    if (!token || pullingGps) return;
    setPullingGps(true);
    setGpsStatusMsg('');
    try {
      const res = await fetch('/api/owntracks/recorder/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mode: 'latest' })
      });
      const data = await res.json();
      if (!res.ok) {
        setGpsStatusMsg(data?.error || 'OwnTracks Recorder not configured.');
      } else {
        setGpsStatusMsg(data.message || 'OwnTracks synced.');
        await fetchAtlasSummary();
        const fp = await fetch('/api/owntracks/footprint', { headers: { Authorization: `Bearer ${token}` } });
        if (fp.ok) setFootprintData(await fp.json());
      }
    } catch (err) {
      setGpsStatusMsg(err.message || 'Could not reach OwnTracks.');
    } finally {
      setPullingGps(false);
    }
  };

  // Vector Map zoom & pan helpers
  const zoomBy = (factor) => {
    setActiveRegion('custom');
    setViewBox(([x, y, w, h]) => {
      const nextW = Math.max(120, Math.min(1000, w * factor));
      const nextH = nextW / 2;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const nextX = Math.max(-40, Math.min(1040 - nextW, cx - nextW / 2));
      const nextY = Math.max(-30, Math.min(530 - nextH, cy - nextH / 2));
      return [nextX, nextY, nextW, nextH];
    });
  };

  const applyRegionPreset = (region) => {
    setActiveRegion(region.id);
    setViewBox(region.vb);
  };

  const handleSvgPointerDown = (e) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origVb: [...viewBox]
    };
  };

  const handleSvgPointerMove = (e) => {
    if (stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      setHoverPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    if (!dragStateRef.current.dragging || !svgRef.current) return;
    const dxPx = e.clientX - dragStateRef.current.startX;
    const dyPx = e.clientY - dragStateRef.current.startY;
    if (Math.abs(dxPx) > 4 || Math.abs(dyPx) > 4) {
      dragStateRef.current.moved = true;
    }
    const rect = svgRef.current.getBoundingClientRect();
    const [ox, oy, ow, oh] = dragStateRef.current.origVb;
    const scaleX = ow / Math.max(1, rect.width);
    const scaleY = oh / Math.max(1, rect.height);
    const nx = Math.max(-60, Math.min(1060 - ow, ox - dxPx * scaleX));
    const ny = Math.max(-40, Math.min(540 - oh, oy - dyPx * scaleY));
    setViewBox([nx, ny, ow, oh]);
  };

  const handleSvgPointerUp = () => {
    dragStateRef.current.dragging = false;
  };

  // Manual Country Stamp Save / Clear
  const handleSaveCountryStamp = async () => {
    if (!selectedIso2 || !token) return;
    setSavingCountry(true);
    setDrawerMsg('');
    try {
      const res = await fetch(`/api/atlas/countries/${encodeURIComponent(selectedIso2)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status: editStatus,
          visit_year: editYear ? Number(editYear) : null,
          notes: editNotes
        })
      });
      if (!res.ok) throw new Error('Failed to save stamp');
      setDrawerMsg('Saved to your Atlas!');
      await fetchAtlasSummary();
    } catch (err) {
      setDrawerMsg(err.message || 'Could not save');
    } finally {
      setSavingCountry(false);
    }
  };

  const handleClearCountryStamp = async () => {
    if (!selectedIso2 || !token) return;
    setSavingCountry(true);
    setDrawerMsg('');
    try {
      await fetch(`/api/atlas/countries/${encodeURIComponent(selectedIso2)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      setDrawerMsg('Manual stamp removed.');
      await fetchAtlasSummary();
    } catch (err) {
      setDrawerMsg(err.message || 'Could not remove');
    } finally {
      setSavingCountry(false);
    }
  };

  // Quick-Stamp Checklist bulk save
  const handleBulkSaveChecklist = async () => {
    const entries = Object.entries(pendingStamps);
    if (entries.length === 0 || !token) {
      setChecklistOpen(false);
      return;
    }
    setSavingBulk(true);
    try {
      const countries = [];
      const clearCodes = [];
      for (const [iso2, st] of entries) {
        if (st === 'clear') clearCodes.push(iso2);
        else countries.push({ iso2, status: st });
      }
      await fetch('/api/atlas/countries/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ countries, clearCodes })
      });
      setPendingStamps({});
      setChecklistOpen(false);
      await fetchAtlasSummary();
    } catch (_) {} finally {
      setSavingBulk(false);
    }
  };

  // Client-side PNG Snapshot Export (Retina 2000x1140 Canvas, works in Light & Dark themes)
  const handleExportPng = async () => {
    if (exportingPng || !atlas) return;
    setExportingPng(true);
    try {
      const isLight = document.body.classList.contains('light-theme');
      const bg = isLight ? '#f8fafc' : '#0b0c12';
      const textPrimary = isLight ? '#0f172a' : '#f8fafc';
      const textMuted = isLight ? '#64748b' : '#94a3b8';
      const unexploredFill = isLight ? '#e2e8f0' : '#1e2230';
      const strokeCol = isLight ? '#cbd5e1' : '#0f111a';

      const countries = atlas.countries || {};
      const pathsMarkup = WORLD_ATLAS_GEO.countries
        .map((c) => {
          const st = countries[c.iso2]?.status || 'unexplored';
          const fill = st === 'unexplored' ? unexploredFill : (STATUS_META[st]?.color || unexploredFill);
          return `<path d="${c.svgPath}" fill="${fill}" stroke="${strokeCol}" stroke-width="0.6" />`;
        })
        .join('');

      const microMarkup = WORLD_ATLAS_GEO.microstates
        .map((m) => {
          const st = countries[m.iso2]?.status || 'unexplored';
          if (st === 'unexplored') return '';
          const fill = STATUS_META[st]?.color || '#10b981';
          return `<circle cx="${m.xy[0]}" cy="${m.xy[1]}" r="3.4" fill="${fill}" stroke="${bg}" stroke-width="1" />`;
        })
        .join('');

      const svgXml = `<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1000" viewBox="0 0 1000 500">${pathsMarkup}${microMarkup}</svg>`;
      const blob = new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);

      await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 2000;
          canvas.height = 1180;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Title Header
          ctx.fillStyle = textPrimary;
          ctx.font = '700 44px system-ui, -apple-system, sans-serif';
          ctx.fillText('My TravelBuff World Atlas', 72, 82);

          ctx.fillStyle = textMuted;
          ctx.font = '500 24px system-ui, -apple-system, sans-serif';
          ctx.fillText(
            `${atlas.kpis.visitedUnCount} / ${atlas.kpis.totalUnCount} Countries (${atlas.kpis.worldPct}% of World) · ${atlas.kpis.continentsVisitedCount}/6 Continents · ${atlas.kpis.unlockedStampsCount}/${atlas.kpis.totalStampsCount} Passport Stamps`,
            72,
            122
          );

          ctx.drawImage(img, 0, 150, 2000, 1000);

          // Legend strip
          const legend = [
            ['Visited', '#10b981'],
            ['Lived', '#f59e0b'],
            ['Planned', '#8b5cf6'],
            ['Transit', '#06b6d4']
          ];
          let lx = 72;
          ctx.font = '600 20px system-ui, -apple-system, sans-serif';
          for (const [lbl, col] of legend) {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(lx, 1142, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = textMuted;
            ctx.fillText(lbl, lx + 18, 1149);
            lx += 150;
          }

          URL.revokeObjectURL(url);
          const link = document.createElement('a');
          link.download = `travelbuff-atlas-${selectedYear || 'all-time'}.png`;
          link.href = canvas.toDataURL('image/png');
          link.click();
          resolve();
        };
        img.onerror = (e) => {
          URL.revokeObjectURL(url);
          reject(e);
        };
        img.src = url;
      });
    } catch (err) {
      console.error('Atlas PNG export failed:', err);
    } finally {
      setExportingPng(false);
    }
  };

  const filteredChecklistCountries = useMemo(() => {
    const q = checklistSearch.trim().toLowerCase();
    return ALL_ATLAS_COUNTRIES.filter((c) => {
      if (checklistContinent !== 'All' && c.continent !== checklistContinent) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.iso2.toLowerCase().includes(q);
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [checklistSearch, checklistContinent]);

  const filteredStamps = useMemo(() => {
    const list = atlas?.passportStamps || [];
    if (stampFilter === 'unlocked') return list.filter((s) => s.unlocked);
    if (stampFilter === 'locked') return list.filter((s) => !s.unlocked);
    return list;
  }, [atlas?.passportStamps, stampFilter]);

  const selectedCountryMeta = selectedIso2 ? COUNTRY_BY_ISO2.get(selectedIso2) : null;
  const selectedCountryDetail = selectedIso2 ? atlas?.countries?.[selectedIso2] : null;

  // Offline Fallback (Online-First View per GEMINI.md)
  if (offlineError) {
    return (
      <div className="tb-atlas-page">
        <div className="tb-bento-card tb-offline-card" style={{ maxWidth: '540px', margin: '48px auto' }}>
          <CloudOff size={36} style={{ color: 'var(--accent-primary)', marginBottom: '12px' }} aria-hidden="true" />
          <h2>Server Not Connected</h2>
          <p style={{ color: 'var(--text-secondary)', margin: '8px 0 20px' }}>
            The Interactive World Atlas &amp; Passport Stamps aggregate live data from your TravelBuff server. Switch to Trip Mode to access your cached trips offline.
          </p>
          <button type="button" className="btn btn-primary" style={{ width: 'auto' }} onClick={onOpenTripMode}>
            <Compass size={16} aria-hidden="true" /> Open Trip Mode
          </button>
        </div>
      </div>
    );
  }

  const kpis = atlas?.kpis || {
    visitedUnCount: 0,
    totalUnCount: 195,
    worldPct: 0,
    livedCount: 0,
    plannedCount: 0,
    continentsVisitedCount: 0,
    totalContinents: 6,
    totalDistanceTrackedKm: 0,
    unlockedStampsCount: 0,
    totalStampsCount: 20
  };
  const countriesMap = atlas?.countries || {};

  return (
    <div className="tb-atlas-page">
      {/* Header & Top Action Bar */}
      <header className="tb-atlas-header">
        <div>
          <h1 className="tb-atlas-title">World Atlas &amp; Passport</h1>
          <p className="tb-atlas-subtitle">
            {kpis.visitedUnCount} of {kpis.totalUnCount} countries explored ({kpis.worldPct}% of the world)
            {kpis.territoriesVisitedCount > 0 ? ` · +${kpis.territoriesVisitedCount} territories` : ''}
          </p>
        </div>

        <div className="tb-atlas-toolbar">
          {/* Year Filter */}
          <select
            className="tb-atlas-select"
            aria-label="Filter Atlas by year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
          >
            <option value="">All-Time</option>
            {(atlas?.filters?.availableYears || []).map((yr) => (
              <option key={yr} value={String(yr)}>
                {yr}
              </option>
            ))}
          </select>

          {/* Vector Atlas vs Live GPS Toggle */}
          <div className="tb-segmented-toggle" role="group" aria-label="Atlas map mode">
            <button
              type="button"
              className={mapMode === 'vector' ? 'is-active' : ''}
              onClick={() => setMapMode('vector')}
            >
              <Globe size={14} aria-hidden="true" /> Vector Atlas
            </button>
            <button
              type="button"
              className={mapMode === 'gps' ? 'is-active' : ''}
              onClick={() => setMapMode('gps')}
            >
              <Navigation size={14} aria-hidden="true" /> Live GPS Map
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary tb-atlas-action-btn"
            onClick={() => {
              setPendingStamps({});
              setChecklistOpen(true);
            }}
          >
            <CheckSquare size={15} aria-hidden="true" />
            <span>Quick-Stamp</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary tb-atlas-action-btn"
            onClick={handleExportPng}
            disabled={exportingPng || !atlas}
            title="Download crisp PNG snapshot of your World Atlas"
          >
            <Download size={15} aria-hidden="true" />
            <span>{exportingPng ? 'Exporting...' : 'Export PNG'}</span>
          </button>
        </div>
      </header>

      {/* Top KPI Strip */}
      <section className="tb-atlas-kpi-strip" aria-label="Travel statistics">
        <div className="tb-atlas-kpi">
          <span className="tb-atlas-kpi-label">Countries Visited</span>
          <strong className="tb-atlas-kpi-val">
            {kpis.visitedUnCount} <small>/ {kpis.totalUnCount}</small>
          </strong>
          <span className="tb-atlas-kpi-sub">{kpis.worldPct}% of UN nations</span>
        </div>
        <div className="tb-atlas-kpi">
          <span className="tb-atlas-kpi-label">Continents</span>
          <strong className="tb-atlas-kpi-val">
            {kpis.continentsVisitedCount} <small>/ {kpis.totalContinents}</small>
          </strong>
          <span className="tb-atlas-kpi-sub">{kpis.livedCount > 0 ? `${kpis.livedCount} lived in` : 'Inhabited continents'}</span>
        </div>
        <div className="tb-atlas-kpi">
          <span className="tb-atlas-kpi-label">Planned / Wishlist</span>
          <strong className="tb-atlas-kpi-val">{kpis.plannedCount}</strong>
          <span className="tb-atlas-kpi-sub">Upcoming &amp; bucket-list</span>
        </div>
        <div className="tb-atlas-kpi">
          <span className="tb-atlas-kpi-label">GPS Distance</span>
          <strong className="tb-atlas-kpi-val">
            {kpis.totalDistanceTrackedKm > 0 ? `${Math.round(kpis.totalDistanceTrackedKm).toLocaleString()} km` : '—'}
          </strong>
          <span className="tb-atlas-kpi-sub">Tracked via OwnTracks</span>
        </div>
        <div className="tb-atlas-kpi">
          <span className="tb-atlas-kpi-label">Passport Stamps</span>
          <strong className="tb-atlas-kpi-val">
            {kpis.unlockedStampsCount} <small>/ {kpis.totalStampsCount}</small>
          </strong>
          <span className="tb-atlas-kpi-sub">Verifiable milestones</span>
        </div>
      </section>

      {/* Interactive Map Stage + Slide-Over Country Drawer */}
      <section className="tb-atlas-stage-shell">
        {/* Controls Bar above Map */}
        <div className="tb-atlas-stage-bar">
          {mapMode === 'vector' ? (
            <div className="tb-region-pills" role="group" aria-label="Zoom to region">
              {REGION_PRESETS.map((reg) => (
                <button
                  key={reg.id}
                  type="button"
                  className={`tb-region-pill ${activeRegion === reg.id ? 'is-active' : ''}`}
                  onClick={() => applyRegionPreset(reg)}
                >
                  {reg.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="tb-gps-bar-actions">
              <button
                type="button"
                className="btn btn-primary tb-atlas-action-btn"
                onClick={handlePullLatestGps}
                disabled={pullingGps}
              >
                <RefreshCw size={14} className={pullingGps ? 'sync-spinner' : ''} aria-hidden="true" />
                <span>{pullingGps ? 'Pulling GPS...' : 'Pull Latest OwnTracks'}</span>
              </button>
              {gpsStatusMsg && <span className="tb-gps-status-msg">{gpsStatusMsg}</span>}
            </div>
          )}

          {/* Layer Toggles & Style Switcher */}
          <div className="tb-layer-toggles">
            {mapMode === 'vector' && (
              <div className="tb-segmented-toggle tb-style-toggle" role="group" aria-label="Map visual style">
                <button
                  type="button"
                  className={mapStyle === 'obsidian' ? 'is-active' : ''}
                  onClick={() => handleSetMapStyle('obsidian')}
                  title="Obsidian Cartographer style"
                >
                  Obsidian
                </button>
                <button
                  type="button"
                  className={mapStyle === 'editorial' ? 'is-active' : ''}
                  onClick={() => handleSetMapStyle('editorial')}
                  title="Midnight Editorial dot-matrix style"
                >
                  Editorial
                </button>
              </div>
            )}
            <label className="tb-layer-chip">
              <input type="checkbox" checked={showShading} onChange={(e) => setShowShading(e.target.checked)} />
              <span>Shading</span>
            </label>
            <label className="tb-layer-chip">
              <input type="checkbox" checked={showPins} onChange={(e) => setShowPins(e.target.checked)} />
              <span>Pins</span>
            </label>
            {mapMode === 'vector' && (
              <label className="tb-layer-chip">
                <input type="checkbox" checked={showArcs} onChange={(e) => setShowArcs(e.target.checked)} />
                <span>Arcs</span>
              </label>
            )}
            <label className="tb-layer-chip">
              <input
                type="checkbox"
                checked={includeOwnTracks}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIncludeOwnTracks(next);
                  localStorage.setItem('tb_atlas_include_owntracks', next ? '1' : '0');
                }}
              />
              <span>GPS</span>
            </label>
            <button
              type="button"
              className={`tb-atlas-panel-toggle ${!panelCollapsed ? 'is-active' : ''}`}
              onClick={() => setPanelCollapsed((p) => !p)}
              aria-label={panelCollapsed ? 'Show Atlas Explorer panel' : 'Collapse Atlas Explorer panel'}
              title={panelCollapsed ? 'Show right Explorer panel' : 'Collapse right panel for full-bleed map'}
            >
              {panelCollapsed ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
            </button>
          </div>
        </div>

        <div className={`tb-atlas-stage-body is-style-${mapStyle} ${!panelCollapsed ? 'has-drawer' : 'is-panel-collapsed'}`}>
          {/* Map Canvas */}
          <div className={`tb-atlas-canvas-wrap is-style-${mapStyle}`} ref={stageRef}>
            {loading && !atlas ? (
              <div className="tb-atlas-loading">
                <RefreshCw size={24} className="sync-spinner" style={{ color: 'var(--accent-primary)' }} />
                <span>Rendering your World Atlas...</span>
              </div>
            ) : mapMode === 'vector' ? (
              <>
                <svg
                  ref={svgRef}
                  viewBox={viewBox.join(' ')}
                  preserveAspectRatio="xMidYMid meet"
                  className={`tb-atlas-svg is-style-${mapStyle}`}
                  onPointerDown={handleSvgPointerDown}
                  onPointerMove={handleSvgPointerMove}
                  onPointerUp={handleSvgPointerUp}
                  onPointerLeave={() => {
                    handleSvgPointerUp();
                    setHoveredCountry(null);
                  }}
                >
                  {mapStyle === 'editorial' && (
                    <defs>
                      <pattern id="tb-atlas-dot-sea" width="10" height="10" patternUnits="userSpaceOnUse">
                        <circle cx="2" cy="2" r="0.65" className="tb-atlas-sea-dot" />
                      </pattern>
                    </defs>
                  )}

                  {mapStyle === 'editorial' ? (
                    <rect x="-50" y="-50" width="1100" height="600" fill="url(#tb-atlas-dot-sea)" aria-hidden="true" />
                  ) : (
                    <g className="tb-atlas-graticule" aria-hidden="true">
                      <line x1="10" y1="250" x2="990" y2="250" strokeDasharray="3 5" />
                      <line x1="500" y1="8" x2="500" y2="492" strokeDasharray="3 5" />
                    </g>
                  )}

                  {/* Country Polygons */}
                  <g>
                    {WORLD_ATLAS_GEO.countries.map((c) => {
                      const detail = countriesMap[c.iso2];
                      const status = showShading ? (detail?.status || 'unexplored') : 'unexplored';
                      const isSelected = selectedIso2 === c.iso2;
                      return (
                        <path
                          key={c.iso2}
                          d={c.svgPath}
                          className={`tb-atlas-country is-${status} ${isSelected ? 'is-selected' : ''}`}
                          onMouseEnter={() => setHoveredCountry({ meta: c, detail })}
                          onMouseLeave={() => setHoveredCountry((prev) => (prev?.meta?.iso2 === c.iso2 ? null : prev))}
                          onClick={() => {
                            if (!dragStateRef.current.moved) handleSelectCountry(c.iso2);
                          }}
                        />
                      );
                    })}
                  </g>

                  {/* Flight / Trip Arcs */}
                  {showArcs && Array.isArray(atlas?.tripArcs) && (
                    <g className="tb-atlas-arcs" pointerEvents="none">
                      {atlas.tripArcs.map((arc, idx) => (
                        <path
                          key={`${arc.fromIso2}-${arc.toIso2}-${idx}`}
                          d={buildCurvedArcPath(arc.fromCoords, arc.toCoords)}
                          className={`tb-atlas-arc is-${arc.status}`}
                        />
                      ))}
                    </g>
                  )}

                  {/* Clickable Microstate Pins */}
                  <g>
                    {WORLD_ATLAS_GEO.microstates.map((m) => {
                      const detail = countriesMap[m.iso2];
                      const status = showShading ? (detail?.status || 'unexplored') : 'unexplored';
                      const isSelected = selectedIso2 === m.iso2;
                      // Render stamped microstates prominently, unstamped as subtle dots when zoomed in
                      if (status === 'unexplored' && viewBox[2] > 650 && !['SG', 'HK', 'MV', 'MT', 'MC', 'VA', 'MU', 'SC'].includes(m.iso2)) {
                        return null;
                      }
                      return (
                        <circle
                          key={m.iso2}
                          cx={m.xy[0]}
                          cy={m.xy[1]}
                          r={status === 'unexplored' ? 2.4 : 4.2}
                          className={`tb-atlas-micro is-${status} ${isSelected ? 'is-selected' : ''}`}
                          onMouseEnter={() => setHoveredCountry({ meta: m, detail })}
                          onMouseLeave={() => setHoveredCountry((prev) => (prev?.meta?.iso2 === m.iso2 ? null : prev))}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!dragStateRef.current.moved) handleSelectCountry(m.iso2);
                          }}
                        />
                      );
                    })}
                  </g>

                  {/* Geocoded Location Pins */}
                  {showPins && Array.isArray(atlas?.locationPins) && (
                    <g pointerEvents="none">
                      {atlas.locationPins.map((pin) => {
                        const [px, py] = projectNaturalEarth(pin.lon, pin.lat);
                        return (
                          <circle
                            key={pin.id}
                            cx={px}
                            cy={py}
                            r={2.5}
                            className={`tb-atlas-loc-pin ${pin.visited ? 'is-visited' : 'is-planned'}`}
                          />
                        );
                      })}
                    </g>
                  )}
                </svg>

                {/* Zoom Controls */}
                <div className="tb-atlas-zoom-controls">
                  <button type="button" onClick={() => zoomBy(0.72)} aria-label="Zoom in" title="Zoom in">
                    <Plus size={15} />
                  </button>
                  <button type="button" onClick={() => zoomBy(1.38)} aria-label="Zoom out" title="Zoom out">
                    <Minus size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyRegionPreset(REGION_PRESETS[0])}
                    aria-label="Reset zoom"
                    title="Reset view"
                  >
                    <RotateCcw size={14} />
                  </button>
                </div>

                {/* Hover Tooltip */}
                {hoveredCountry && (
                  <div
                    className="tb-atlas-tooltip"
                    style={{
                      left: `${Math.min(Math.max(12, hoverPos.x + 14), (stageRef.current?.clientWidth || 600) - 210)}px`,
                      top: `${Math.max(12, hoverPos.y - 46)}px`
                    }}
                  >
                    <div className="tb-atlas-tooltip-title">
                      <span>{iso2ToFlagEmoji(hoveredCountry.meta.iso2)}</span>
                      <strong>{hoveredCountry.meta.name}</strong>
                    </div>
                    <div className="tb-atlas-tooltip-meta">
                      <span className={`tb-atlas-dot is-${hoveredCountry.detail?.status || 'unexplored'}`} />
                      <span>{STATUS_META[hoveredCountry.detail?.status || 'unexplored']?.label}</span>
                      {hoveredCountry.detail?.trips?.length > 0 && (
                        <span> · {hoveredCountry.detail.trips.length} trip{hoveredCountry.detail.trips.length > 1 ? 's' : ''}</span>
                      )}
                      {hoveredCountry.detail?.locationsCount > 0 && (
                        <span> · {hoveredCountry.detail.locationsCount} loc</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Legend */}
                <div className="tb-atlas-legend">
                  {(['visited', 'lived', 'wishlist', 'transit', 'unexplored']).map((key) => (
                    <span key={key} className="tb-atlas-legend-item">
                      <span className={`tb-atlas-dot is-${key}`} />
                      {STATUS_META[key].label}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div ref={leafletContainerRef} className="tb-atlas-leaflet" />
            )}
          </div>

          {/* Permanent Right 350px Companion Panel (Option C: Explorer | Continents <-> In-Place Country Inspector) */}
          {!panelCollapsed && (
            selectedIso2 && selectedCountryMeta ? (
              <aside className="tb-atlas-drawer" aria-label={`Details for ${selectedCountryMeta.name}`}>
                <div className="tb-atlas-drawer-head">
                  <div className="tb-atlas-drawer-title">
                    <button
                      type="button"
                      className="tb-icon-ghost-btn"
                      onClick={() => setSelectedIso2(null)}
                      aria-label="Back to Explorer"
                      title="Back to Country Explorer"
                    >
                      <ArrowLeft size={16} />
                    </button>
                    <span className="tb-atlas-drawer-flag">{iso2ToFlagEmoji(selectedCountryMeta.iso2)}</span>
                    <div>
                      <h3>{selectedCountryMeta.name}</h3>
                      <span>{selectedCountryMeta.continent} · {selectedCountryMeta.iso2}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="tb-icon-ghost-btn"
                    onClick={() => setSelectedIso2(null)}
                    aria-label="Close country inspector"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="tb-atlas-drawer-body">
                  {/* Sources Strip */}
                  {selectedCountryDetail?.sources?.length > 0 && (
                    <div className="tb-atlas-source-row">
                      <span>Detected via:</span>
                      {selectedCountryDetail.sources.map((src) => (
                        <span key={src} className="tb-soft-pill">{src}</span>
                      ))}
                    </div>
                  )}

                  {/* Manual Country Stamp Form */}
                  <div className="tb-atlas-stamp-form">
                    <label className="tb-field-label">Country Status</label>
                    <div className="tb-status-pill-picker">
                      {(['visited', 'lived', 'wishlist', 'transit']).map((st) => (
                        <button
                          key={st}
                          type="button"
                          className={`tb-status-opt ${editStatus === st ? 'is-selected' : ''} is-${st}`}
                          onClick={() => setEditStatus(st)}
                        >
                          {STATUS_META[st].label}
                        </button>
                      ))}
                    </div>

                    <div className="tb-atlas-form-row">
                      <div>
                        <label className="tb-field-label" htmlFor="atlas-visit-year">Visit Year (optional)</label>
                        <input
                          id="atlas-visit-year"
                          type="number"
                          min="1900"
                          max="2100"
                          className="form-control"
                          placeholder="e.g. 2025"
                          value={editYear}
                          onChange={(e) => setEditYear(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="tb-field-label" htmlFor="atlas-country-notes">Personal Notes</label>
                      <textarea
                        id="atlas-country-notes"
                        className="form-control"
                        rows={2}
                        placeholder="Favorite regions, memories, or future ideas..."
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                      />
                    </div>

                    <div className="tb-atlas-drawer-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={savingCountry}
                        onClick={handleSaveCountryStamp}
                      >
                        <Check size={15} /> {savingCountry ? 'Saving...' : 'Save Stamp'}
                      </button>
                      {selectedCountryDetail?.manualRecord && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={savingCountry}
                          onClick={handleClearCountryStamp}
                          title="Remove manual stamp"
                        >
                          <Trash2 size={14} /> Clear
                        </button>
                      )}
                    </div>
                    {drawerMsg && <p className="tb-drawer-feedback">{drawerMsg}</p>}
                  </div>

                  {/* Linked Trips */}
                  {selectedCountryDetail?.trips?.length > 0 && (
                    <div className="tb-atlas-linked-block">
                      <h4>Linked Trips ({selectedCountryDetail.trips.length})</h4>
                      <div className="tb-atlas-linked-list">
                        {selectedCountryDetail.trips.map((tr) => (
                          <button
                            key={tr.id}
                            type="button"
                            className="tb-atlas-linked-item"
                            onClick={() => onOpenTrip && onOpenTrip(tr.id)}
                          >
                            <Plane size={14} />
                            <div>
                              <strong>{tr.name}</strong>
                              <span>{tr.start_date ? formatAppDate(tr.start_date) : 'Flexible dates'}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Linked Locations */}
                  {selectedCountryDetail?.locations?.length > 0 && (
                    <div className="tb-atlas-linked-block">
                      <h4>Saved Locations ({selectedCountryDetail.locationsCount})</h4>
                      <div className="tb-atlas-linked-list">
                        {selectedCountryDetail.locations.slice(0, 12).map((loc) => (
                          <button
                            key={loc.id}
                            type="button"
                            className="tb-atlas-linked-item"
                            onClick={() => onOpenLocation && onOpenLocation(loc.id, false)}
                          >
                            <MapPin size={14} />
                            <div>
                              <strong>{loc.name}</strong>
                              <span>{loc.visited ? 'Visited' : 'Planned'}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedCountryDetail?.gpsPointsCount > 0 && (
                    <p className="tb-atlas-gps-note">
                      📡 {selectedCountryDetail.gpsPointsCount.toLocaleString()} OwnTracks GPS pings recorded here.
                    </p>
                  )}
                </div>
              </aside>
            ) : (
              <aside className="tb-atlas-drawer tb-atlas-companion" aria-label="Atlas Explorer Panel">
                <div className="tb-atlas-panel-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'explorer'}
                    className={panelTab === 'explorer' ? 'is-active' : ''}
                    onClick={() => setPanelTab('explorer')}
                  >
                    Explorer
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'continents'}
                    className={panelTab === 'continents' ? 'is-active' : ''}
                    onClick={() => setPanelTab('continents')}
                  >
                    Continents
                  </button>
                </div>

                {/* Progress summary inside companion panel */}
                <div className="tb-atlas-companion-stat">
                  <div className="tb-atlas-companion-stat-top">
                    <strong>
                      {kpis.visitedUnCount} <small>/ {kpis.totalUnCount}</small>
                    </strong>
                    <span>
                      {kpis.worldPct}% explored{kpis.plannedCount > 0 ? ` · ${kpis.plannedCount} planned` : ''}
                    </span>
                  </div>
                  <div className="tb-atlas-multi-bar">
                    <div
                      className="is-visited"
                      style={{ width: `${Math.min(100, (kpis.visitedUnCount / Math.max(1, kpis.totalUnCount)) * 100)}%` }}
                    />
                    <div
                      className="is-wishlist"
                      style={{ width: `${Math.min(100, (kpis.plannedCount / Math.max(1, kpis.totalUnCount)) * 100)}%` }}
                    />
                  </div>
                </div>

                {panelTab === 'explorer' ? (
                  <>
                    {/* Filter chips */}
                    {(() => {
                      const stampedEntries = Object.entries(countriesMap)
                        .filter(([, d]) => d && d.status && d.status !== 'unexplored')
                        .map(([iso2, d]) => ({ iso2, meta: COUNTRY_BY_ISO2.get(iso2), detail: d }))
                        .filter((e) => e.meta);
                      const counts = {
                        all: stampedEntries.length,
                        visited: stampedEntries.filter((e) => e.detail.status === 'visited').length,
                        lived: stampedEntries.filter((e) => e.detail.status === 'lived').length,
                        wishlist: stampedEntries.filter((e) => e.detail.status === 'wishlist').length
                      };
                      const q = panelSearch.trim().toLowerCase();
                      const visibleList = q
                        ? ALL_ATLAS_COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.iso2.toLowerCase() === q)
                            .slice(0, 30)
                            .map((c) => ({ iso2: c.iso2, meta: c, detail: countriesMap[c.iso2] || { status: 'unexplored' } }))
                        : stampedEntries
                            .filter((e) => panelStatusFilter === 'all' || e.detail.status === panelStatusFilter)
                            .sort((a, b) => {
                              const rank = { lived: 0, visited: 1, wishlist: 2, transit: 3 };
                              const diff = (rank[a.detail.status] ?? 4) - (rank[b.detail.status] ?? 4);
                              return diff !== 0 ? diff : a.meta.name.localeCompare(b.meta.name);
                            });

                      return (
                        <>
                          <div className="tb-atlas-filter-chips">
                            {[
                              ['all', `All (${counts.all})`],
                              ['visited', `Visited (${counts.visited})`],
                              ['lived', `Lived (${counts.lived})`],
                              ['wishlist', `Planned (${counts.wishlist})`]
                            ].map(([key, label]) => (
                              <button
                                key={key}
                                type="button"
                                className={panelStatusFilter === key ? 'is-active' : ''}
                                onClick={() => setPanelStatusFilter(key)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          <div className="tb-atlas-panel-search">
                            <Search size={13} aria-hidden="true" />
                            <input
                              type="search"
                              placeholder="Filter any country to inspect or stamp..."
                              value={panelSearch}
                              onChange={(e) => setPanelSearch(e.target.value)}
                              aria-label="Filter countries in Atlas"
                            />
                          </div>

                          <div className="tb-atlas-country-list">
                            {visibleList.length > 0 ? (
                              visibleList.map(({ iso2, meta, detail }) => {
                                const st = detail?.status || 'unexplored';
                                const tripCnt = detail?.trips?.length || 0;
                                const locCnt = detail?.locationsCount || 0;
                                const subParts = [meta.continent];
                                if (tripCnt > 0) subParts.push(`${tripCnt} ${tripCnt === 1 ? 'trip' : 'trips'}`);
                                else if (locCnt > 0) subParts.push(`${locCnt} loc`);
                                else if (detail?.manualRecord?.visit_year) subParts.push(String(detail.manualRecord.visit_year));
                                return (
                                  <button
                                    key={iso2}
                                    type="button"
                                    className="tb-atlas-country-row"
                                    onClick={() => handleSelectCountry(iso2)}
                                  >
                                    <span className="tb-atlas-row-flag" aria-hidden="true">{iso2ToFlagEmoji(iso2)}</span>
                                    <div className="tb-atlas-row-main">
                                      <strong>{meta.name}</strong>
                                      <span>{subParts.join(' · ')}</span>
                                    </div>
                                    <span className={`tb-atlas-row-pill is-${st}`}>
                                      {STATUS_META[st]?.label || 'Unexplored'}
                                    </span>
                                  </button>
                                );
                              })
                            ) : (
                              <div className="tb-atlas-panel-empty">
                                <span>No countries match yet. Click any country on the map or use Quick-Stamp!</span>
                              </div>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </>
                ) : (
                  <div className="tb-atlas-panel-continents">
                    {(atlas?.continentProgress || []).map((cont) => (
                      <button
                        key={cont.name}
                        type="button"
                        className="tb-atlas-panel-cont-row"
                        onClick={() => {
                          const presetId = CONTINENT_TO_REGION_ID[cont.name];
                          const preset = REGION_PRESETS.find((r) => r.id === presetId);
                          if (preset) applyRegionPreset(preset);
                        }}
                      >
                        <div className="tb-continent-row-top">
                          <strong>{cont.name}</strong>
                          <span>
                            <b>{cont.visited}</b> / {cont.total} <em className="tb-continent-pct">{cont.pct}%</em>
                          </span>
                        </div>
                        <div className="tb-progress-track">
                          <div className="tb-progress-fill is-emerald" style={{ width: `${cont.pct}%` }} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <p className="tb-atlas-panel-hint">Click any country on the map or list to inspect &amp; stamp</p>
              </aside>
            )
          )}
        </div>
      </section>

      {/* BELOW-THE-MAP ANALYTICS & PASSPORT (Included in v8.0.0) */}
      <div className="tb-atlas-analytics-grid">
        {/* 1. Continent Progress */}
        <article className="tb-bento-card">
          <div className="tb-bento-header">
            <div>
              <h2 className="tb-bento-title">Continent Progress</h2>
              <p className="tb-bento-subtitle">UN-recognized countries across all 6 inhabited continents</p>
            </div>
          </div>
          <div className="tb-continent-list">
            {(atlas?.continentProgress || []).map((cont) => (
              <div key={cont.name} className="tb-continent-row">
                <div className="tb-continent-row-top">
                  <strong>{cont.name}</strong>
                  <span>
                    <b>{cont.visited}</b> / {cont.total}
                    {cont.planned > 0 ? <small> (+{cont.planned} planned)</small> : null}
                    <em className="tb-continent-pct">{cont.pct}%</em>
                  </span>
                </div>
                <div className="tb-progress-track">
                  <div className="tb-progress-fill is-emerald" style={{ width: `${cont.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </article>

        {/* 2. Travel DNA */}
        <article className="tb-bento-card">
          <div className="tb-bento-header">
            <div>
              <h2 className="tb-bento-title">Travel DNA</h2>
              <p className="tb-bento-subtitle">{atlas?.travelDna?.tagline || 'Your exploration style'}</p>
            </div>
            <span className="tb-dna-archetype-pill">
              <Sparkles size={13} aria-hidden="true" />
              {atlas?.travelDna?.archetype || 'Voyager'}
            </span>
          </div>

          <div className="tb-dna-bars">
            {(atlas?.travelDna?.topCategories || []).slice(0, 5).map((cat) => (
              <div key={cat.key} className="tb-dna-row">
                <div className="tb-dna-label">
                  <span>{cat.icon} {cat.label}</span>
                  <strong>{cat.pct}%</strong>
                </div>
                <div className="tb-progress-track">
                  <div
                    className="tb-progress-fill"
                    style={{ width: `${Math.max(cat.pct, cat.count > 0 ? 4 : 0)}%`, background: cat.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>

        {/* 3. Corners of the Earth (Full-Width Strip) */}
        <article className="tb-bento-card tb-atlas-corners-card">
          <div className="tb-bento-header">
            <div>
              <h2 className="tb-bento-title">Corners of the Earth</h2>
              <p className="tb-bento-subtitle">Your farthest visited coordinates &amp; telemetry records</p>
            </div>
          </div>
          <div className="tb-corners-grid">
            {[
              ['Northernmost', '⬆️', atlas?.cornersOfEarth?.northernmost, (s) => `${s.lat.toFixed(2)}° N`],
              ['Southernmost', '⬇️', atlas?.cornersOfEarth?.southernmost, (s) => `${Math.abs(s.lat).toFixed(2)}° ${s.lat < 0 ? 'S' : 'N'}`],
              ['Easternmost', '➡️', atlas?.cornersOfEarth?.easternmost, (s) => `${Math.abs(s.lon).toFixed(2)}° ${s.lon >= 0 ? 'E' : 'W'}`],
              ['Westernmost', '⬅️', atlas?.cornersOfEarth?.westernmost, (s) => `${Math.abs(s.lon).toFixed(2)}° ${s.lon < 0 ? 'W' : 'E'}`]
            ].map(([label, icon, spot, fmt]) => (
              <div key={label} className="tb-corner-item">
                <span className="tb-corner-dir">{icon} {label}</span>
                <strong>{spot ? spot.name : '—'}</strong>
                <small>{spot ? fmt(spot) : 'No visited spots yet'}</small>
              </div>
            ))}
            {atlas?.cornersOfEarth?.highestElevation && (
              <div className="tb-corner-item">
                <span className="tb-corner-dir">🏔️ Highest Altitude</span>
                <strong>{atlas.cornersOfEarth.highestElevation.meters.toLocaleString()} m</strong>
                <small>{atlas.cornersOfEarth.highestElevation.date}</small>
              </div>
            )}
            {atlas?.cornersOfEarth?.longestTrackedDay && (
              <div className="tb-corner-item">
                <span className="tb-corner-dir">🥾 Longest GPS Day</span>
                <strong>{atlas.cornersOfEarth.longestTrackedDay.km} km</strong>
                <small>{formatAppDate(atlas.cornersOfEarth.longestTrackedDay.date)}</small>
              </div>
            )}
          </div>
        </article>
      </div>

      {/* 3. Passport Stamps (~20 Verifiable Badges) */}
      <section className="tb-bento-card tb-passport-section" aria-label="Passport Stamps">
        <div className="tb-bento-header">
          <div>
            <h2 className="tb-bento-title">
              <Award size={18} style={{ color: 'var(--accent-primary)', verticalAlign: '-3px', marginRight: '6px' }} aria-hidden="true" />
              Passport Stamps
            </h2>
            <p className="tb-bento-subtitle">
              {kpis.unlockedStampsCount} of {kpis.totalStampsCount} verifiable travel milestones unlocked · Click any stamp to inspect
            </p>
          </div>
          <div className="tb-segmented-toggle">
            <button type="button" className={stampFilter === 'all' ? 'is-active' : ''} onClick={() => setStampFilter('all')}>
              All ({kpis.totalStampsCount})
            </button>
            <button type="button" className={stampFilter === 'unlocked' ? 'is-active' : ''} onClick={() => setStampFilter('unlocked')}>
              Unlocked ({kpis.unlockedStampsCount})
            </button>
            <button type="button" className={stampFilter === 'locked' ? 'is-active' : ''} onClick={() => setStampFilter('locked')}>
              In Progress ({kpis.totalStampsCount - kpis.unlockedStampsCount})
            </button>
          </div>
        </div>

        <div className="tb-stamps-grid">
          {filteredStamps.map((stamp) => (
            <button
              key={stamp.id}
              type="button"
              className={`tb-passport-stamp ${stamp.unlocked ? 'is-unlocked' : 'is-locked'}`}
              style={{ '--stamp-accent': stamp.accent }}
              onClick={() => setActiveStamp(stamp)}
            >
              <div className="tb-stamp-seal">
                <span className="tb-stamp-icon" aria-hidden="true">{stamp.icon}</span>
              </div>
              <strong className="tb-stamp-title">{stamp.title}</strong>
              <span className="tb-stamp-cat">{stamp.category}</span>
              <div className="tb-stamp-bar">
                <div className="tb-stamp-bar-fill" style={{ width: `${stamp.pct}%` }} />
              </div>
              <small className="tb-stamp-progress">
                {stamp.unlocked ? '✓ Unlocked' : `${stamp.progress} / ${stamp.target}`}
              </small>
            </button>
          ))}
        </div>
      </section>

      {/* Native <dialog>: Quick-Stamp Checklist Modal */}
      <dialog
        ref={checklistDialogRef}
        className="tb-native-dialog tb-checklist-dialog"
        aria-labelledby="quick-stamp-title"
        closedby="any"
        onClose={() => setChecklistOpen(false)}
        onPointerDown={(e) => handleDialogBackdropPointer(e, () => setChecklistOpen(false))}
      >
        <div className="tb-dialog-header">
          <div>
            <h1 id="quick-stamp-title" className="tb-dialog-title">Quick-Stamp Countries</h1>
            <p className="tb-dialog-sub">Rapidly check off countries you’ve visited, lived in, or plan to visit</p>
          </div>
          <button type="button" className="tb-icon-ghost-btn" onClick={() => setChecklistOpen(false)} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="tb-checklist-filters">
          <div className="tb-checklist-search-wrap">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              className="form-control"
              placeholder="Filter countries..."
              value={checklistSearch}
              onChange={(e) => setChecklistSearch(e.target.value)}
            />
          </div>
          <div className="tb-region-pills">
            {['All', 'Asia', 'Europe', 'Africa', 'North America', 'South America', 'Oceania'].map((cont) => (
              <button
                key={cont}
                type="button"
                className={`tb-region-pill ${checklistContinent === cont ? 'is-active' : ''}`}
                onClick={() => setChecklistContinent(cont)}
              >
                {cont}
              </button>
            ))}
          </div>
        </div>

        <div className="tb-checklist-list">
          {filteredChecklistCountries.map((c) => {
            const existingSt = countriesMap[c.iso2]?.status || 'unexplored';
            const pendingSt = pendingStamps[c.iso2];
            const effectiveSt = pendingSt === 'clear' ? 'unexplored' : (pendingSt || existingSt);
            return (
              <div key={c.iso2} className="tb-checklist-row">
                <div className="tb-checklist-country">
                  <span>{iso2ToFlagEmoji(c.iso2)}</span>
                  <strong>{c.name}</strong>
                  <small>{c.continent}</small>
                </div>
                <div className="tb-checklist-btns">
                  {(['visited', 'lived', 'wishlist']).map((st) => {
                    const active = effectiveSt === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        className={`tb-mini-status-btn is-${st} ${active ? 'is-active' : ''}`}
                        onClick={() => {
                          setPendingStamps((prev) => ({
                            ...prev,
                            [c.iso2]: active ? 'clear' : st
                          }));
                        }}
                      >
                        {STATUS_META[st].label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="tb-dialog-footer">
          <span className="tb-dialog-pending-note">
            {Object.keys(pendingStamps).length > 0
              ? `${Object.keys(pendingStamps).length} country change${Object.keys(pendingStamps).length > 1 ? 's' : ''} staged`
              : 'Select any status pill above to stamp countries'}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setChecklistOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={savingBulk || Object.keys(pendingStamps).length === 0}
              onClick={handleBulkSaveChecklist}
            >
              {savingBulk ? 'Saving...' : `Save (${Object.keys(pendingStamps).length})`}
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Passport Stamp Inspector */}
      <dialog
        ref={stampDialogRef}
        className="tb-native-dialog tb-stamp-dialog"
        aria-labelledby="stamp-inspector-title"
        closedby="any"
        onClose={() => setActiveStamp(null)}
        onPointerDown={(e) => handleDialogBackdropPointer(e, () => setActiveStamp(null))}
      >
        {activeStamp && (
          <div className="tb-stamp-modal-body" style={{ '--stamp-accent': activeStamp.accent }}>
            <div className="tb-dialog-header">
              <span className="tb-soft-pill">{activeStamp.category}</span>
              <button type="button" className="tb-icon-ghost-btn" onClick={() => setActiveStamp(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className={`tb-stamp-seal is-large ${activeStamp.unlocked ? 'is-unlocked' : 'is-locked'}`}>
              <span>{activeStamp.icon}</span>
            </div>
            <h1 id="stamp-inspector-title" className="tb-dialog-title" style={{ textAlign: 'center' }}>
              {activeStamp.title}
            </h1>
            <p className="tb-dialog-sub" style={{ textAlign: 'center', marginTop: '4px' }}>
              {activeStamp.desc}
            </p>
            <div className="tb-stamp-inspector-progress">
              <div className="tb-progress-track">
                <div
                  className="tb-progress-fill"
                  style={{ width: `${activeStamp.pct}%`, background: activeStamp.accent }}
                />
              </div>
              <span>{activeStamp.unlockDetail}</span>
            </div>
            <button type="button" className="btn btn-primary" style={{ marginTop: '14px' }} onClick={() => setActiveStamp(null)}>
              Done
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}
