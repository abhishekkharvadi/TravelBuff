import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../clientDb.js';
import { ALL_SEARCH_COUNTRIES, iso2ToFlagEmoji } from '../data/countryIndex.js';
import { formatAppDate } from '../utils/dateFormatter.js';

export const RECENT_SEARCHES_KEY = 'tb_home_recent_searches';

export function isMacPlatform() {
  if (typeof navigator === 'undefined') return true;
  const plat = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(plat);
}

export function readRecentSearches() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((s) => typeof s === 'string' && s.trim()).slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function pushRecentSearch(query) {
  const clean = String(query || '').trim();
  if (clean.length < 2) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch (_) {}
  return next;
}

export function guessClientIntentLabel(q) {
  const text = String(q || '').trim();
  if (/\b(news|headlines|advisory|strike|protest|closure|earthquake|typhoon|wildfire|safety|happening)\b/i.test(text)) {
    return { mode: 'destination_news', icon: '📰', label: `Get travel news & summary for "${text}"` };
  }
  if (/\b(plan|build|create|itinerary|weekend|day\s+trip|\d+[- ]?days?)\b/i.test(text)) {
    return { mode: 'trip_plan', icon: '✈️', label: `Build an actionable trip plan for "${text}"` };
  }
  return { mode: 'auto', icon: '✨', label: `Ask Travel AI about "${text}"` };
}

const EMPTY_DEXIE_SEARCH_DATA = Object.freeze({
  trips: [],
  locations: [],
  places: [],
  collections: [],
  reservations: [],
  tripNotes: [],
  tags: [],
  entityTags: []
});

/**
 * Shared Universal Search hook powering both HomePage's centerpiece search bar
 * and the global Cmd+K / Ctrl+K Command Palette.
 * Uses the lightweight countryIndex.js (~12 KB) instead of worldAtlasGeo.json (345 KB).
 */
export function useUniversalSearch({
  query = '',
  setQuery,
  dexieData = null,
  enableDexieSubscription = true,
  quickCommands = [],
  savedGuides = [],
  aiConfigured = false,
  isOnline = true,
  aiActionMeta = 'Enter ↵',
  aiActionLabelSuffix = '',
  onOpenTrip,
  onOpenTripTab,
  onOpenLocation,
  onOpenCollection,
  onOpenAtlasCountry,
  onNavigateTab,
  onOpenSavedGuide,
  onAskAi,
  onAfterSelect
}) {
  const [recentSearches, setRecentSearches] = useState(() => readRecentSearches());

  // Only open a Dexie subscription when caller did not already supply dexieData
  const shouldSubscribe = enableDexieSubscription && !dexieData;
  const subscribedData = useLiveQuery(
    async () => {
      if (!shouldSubscribe) return EMPTY_DEXIE_SEARCH_DATA;
      return {
        trips: await db.trips.toArray(),
        locations: await db.locations.toArray(),
        places: await db.places.toArray(),
        collections: await db.collections.toArray(),
        reservations: await db.reservations.toArray(),
        tripNotes: db.trip_notes ? await db.trip_notes.toArray() : [],
        tags: await db.tags.toArray(),
        entityTags: await db.entity_tags.toArray()
      };
    },
    [shouldSubscribe],
    EMPTY_DEXIE_SEARCH_DATA
  );

  const effectiveDexie = dexieData || subscribedData || EMPTY_DEXIE_SEARCH_DATA;
  const {
    trips: dexieTrips = [],
    locations: dexieLocations = [],
    places: dexiePlaces = [],
    collections: dexieCollections = [],
    reservations: dexieReservations = [],
    tripNotes: dexieTripNotes = [],
    tags: dexieTags = [],
    entityTags: dexieEntityTags = []
  } = effectiveDexie;

  // Refresh recent searches whenever another surface pushes to localStorage
  useEffect(() => {
    const syncRecent = () => setRecentSearches(readRecentSearches());
    window.addEventListener('storage', syncRecent);
    return () => window.removeEventListener('storage', syncRecent);
  }, []);

  const recordRecent = (val) => {
    setRecentSearches(pushRecentSearch(val));
  };

  // Filter commands cleanly when offline so online-only actions never fail silently
  const availableCommands = useMemo(() => {
    return (quickCommands || []).filter((cmd) => isOnline || !cmd.requiresOnline);
  }, [quickCommands, isOnline]);

  // Categorized local search across Trips, Locations, Places, Bookings, Notes, Collections, Guides, Countries, Tags & Commands
  const localSearchResults = useMemo(() => {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;

    const tripNameById = new Map(dexieTrips.map((t) => [String(t.id), t.name]));
    const locNameById = new Map(dexieLocations.map((l) => [String(l.id), l.name]));

    const trips = dexieTrips
      .filter((t) => String(t.name || '').toLowerCase().includes(q))
      .slice(0, 4);

    // Offline mode keeps focus on Trip Mode entities (trips, reservations, notes, and places)
    const locations = isOnline
      ? dexieLocations
          .filter(
            (l) =>
              !l.is_archived &&
              (String(l.name || '').toLowerCase().includes(q) ||
                String(l.country || '').toLowerCase().includes(q) ||
                String(l.state || '').toLowerCase().includes(q))
          )
          .slice(0, 5)
      : [];

    const places = dexiePlaces
      .filter(
        (p) =>
          !p.is_archived &&
          (String(p.name || '').toLowerCase().includes(q) ||
            String(p.category || '').toLowerCase().includes(q) ||
            String(p.notes || '').toLowerCase().includes(q))
      )
      .slice(0, 5)
      .map((p) => ({ ...p, parentName: locNameById.get(String(p.location_id)) || '' }));

    const collections = isOnline
      ? dexieCollections
          .filter((c) => String(c.name || '').toLowerCase().includes(q))
          .slice(0, 3)
      : [];

    const countries = isOnline
      ? ALL_SEARCH_COUNTRIES.filter(
          (c) => c.name.toLowerCase().includes(q) || c.iso2.toLowerCase() === q
        ).slice(0, 3)
      : [];

    const reservations = dexieReservations
      .filter((r) => {
        const hay = `${r.title || ''} ${r.type || ''} ${
          typeof r.details === 'string' ? r.details : JSON.stringify(r.details || '')
        }`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 3)
      .map((r) => ({ ...r, tripName: tripNameById.get(String(r.trip_id)) || 'Trip' }));

    const notes = dexieTripNotes
      .filter((n) => `${n.title || ''} ${n.content || ''} ${n.category || ''}`.toLowerCase().includes(q))
      .slice(0, 3)
      .map((n) => ({ ...n, tripName: tripNameById.get(String(n.trip_id)) || 'Trip' }));

    const guides = isOnline && Array.isArray(savedGuides) && savedGuides.length > 0
      ? savedGuides
          .filter((g) => `${g.name || ''} ${g.url || ''}`.toLowerCase().includes(q))
          .slice(0, 3)
      : [];

    const cleanTagQ = q.replace(/^#/, '');
    const matchingTagIds = isOnline
      ? new Set(
          dexieTags.filter((t) => String(t.name || '').toLowerCase().includes(cleanTagQ)).map((t) => String(t.id))
        )
      : new Set();

    const taggedMatches = [];
    if (matchingTagIds.size > 0) {
      const seenTagged = new Set();
      for (const et of dexieEntityTags) {
        if (!matchingTagIds.has(String(et.tag_id))) continue;
        const eid = String(et.entity_id);
        if (seenTagged.has(eid)) continue;
        const tagObj = dexieTags.find((t) => String(t.id) === String(et.tag_id));
        const loc = dexieLocations.find((l) => String(l.id) === eid && !l.is_archived);
        if (loc) {
          seenTagged.add(eid);
          taggedMatches.push({
            id: loc.id,
            name: loc.name,
            entityType: 'location',
            locationId: loc.id,
            isFolder: loc.is_folder === 1,
            tagName: tagObj?.name || ''
          });
        } else {
          const pl = dexiePlaces.find((p) => String(p.id) === eid && !p.is_archived);
          if (pl) {
            seenTagged.add(eid);
            taggedMatches.push({
              id: pl.id,
              name: pl.name,
              entityType: 'place',
              locationId: pl.location_id,
              isFolder: false,
              tagName: tagObj?.name || ''
            });
          }
        }
        if (taggedMatches.length >= 3) break;
      }
    }

    const queryTokens = q.split(/\s+/).filter(Boolean);
    const commands = availableCommands
      .filter((cmd) => {
        const haystack = `${cmd.label} ${cmd.meta || ''} ${cmd.keywords || ''}`.toLowerCase();
        if (haystack.includes(q)) return true;
        return queryTokens.length > 1 && queryTokens.every((tok) => haystack.includes(tok));
      })
      .slice(0, 5);

    const total =
      trips.length +
      locations.length +
      places.length +
      collections.length +
      countries.length +
      reservations.length +
      notes.length +
      guides.length +
      taggedMatches.length +
      commands.length;

    return {
      trips,
      locations,
      places,
      collections,
      countries,
      reservations,
      notes,
      guides,
      taggedMatches,
      commands,
      total
    };
  }, [
    query,
    isOnline,
    dexieTrips,
    dexieLocations,
    dexiePlaces,
    dexieCollections,
    dexieReservations,
    dexieTripNotes,
    dexieTags,
    dexieEntityTags,
    savedGuides,
    availableCommands
  ]);

  // Flat keyboard-navigable dropdown items preserving exact group boundaries
  const navItems = useMemo(() => {
    const items = [];
    const q = String(query || '').trim();

    if (!q) {
      recentSearches.forEach((rec, i) => {
        items.push({
          key: `recent-${i}`,
          group: 'Recent Searches',
          icon: 'clock',
          main: rec,
          meta: 'Search again',
          onSelect: () => {
            setQuery?.(rec);
          },
          keepOpen: true
        });
      });

      availableCommands
        .filter((cmd) => cmd.showOnEmpty)
        .forEach((cmd) => {
          items.push({
            key: cmd.id,
            group: 'Quick Actions',
            icon: cmd.icon,
            main: cmd.label,
            meta: cmd.meta,
            onSelect: () => {
              onAfterSelect?.();
              cmd.run();
            }
          });
        });

      return items;
    }

    if (localSearchResults) {
      localSearchResults.trips.forEach((t) => {
        items.push({
          key: `trip-${t.id}`,
          group: 'Trips',
          icon: 'plane',
          main: t.name,
          meta: t.start_date ? `${formatAppDate(t.start_date)} · ${t.length || 1}d` : `${t.length || 1}d`,
          onSelect: () => {
            recordRecent(t.name);
            setQuery?.('');
            onAfterSelect?.();
            onOpenTrip?.(t.id);
          }
        });
      });

      localSearchResults.locations.forEach((l) => {
        items.push({
          key: `loc-${l.id}`,
          group: 'Locations & Folders',
          icon: l.is_folder === 1 ? 'folder' : 'mappin',
          main: l.name,
          meta: [l.state, l.country].filter(Boolean).join(', ') || (l.is_folder === 1 ? 'Folder' : 'Location'),
          onSelect: () => {
            recordRecent(l.name);
            setQuery?.('');
            onAfterSelect?.();
            onOpenLocation?.(l.id, l.is_folder === 1);
          }
        });
      });

      localSearchResults.places.forEach((p) => {
        items.push({
          key: `place-${p.id}`,
          group: 'Places of Visit',
          icon: 'compass',
          main: p.name,
          meta: [p.category, p.parentName].filter(Boolean).join(' · '),
          onSelect: () => {
            recordRecent(p.name);
            setQuery?.('');
            onAfterSelect?.();
            if (isOnline && p.location_id) onOpenLocation?.(p.location_id, false);
            else onNavigateTab?.('trips');
          }
        });
      });

      localSearchResults.reservations.forEach((r) => {
        items.push({
          key: `res-${r.id}`,
          group: 'Reservations & Bookings',
          icon: 'ticket',
          main: r.title || r.type || 'Booking',
          meta: `${r.tripName} · Reservations`,
          onSelect: () => {
            recordRecent(q);
            setQuery?.('');
            onAfterSelect?.();
            if (onOpenTripTab) onOpenTripTab(r.trip_id, 'reservations');
            else onOpenTrip?.(r.trip_id);
          }
        });
      });

      localSearchResults.notes.forEach((n) => {
        items.push({
          key: `note-${n.id}`,
          group: 'Trip Notes & Checklists',
          icon: 'filetext',
          main: n.title || n.category || 'Trip Note',
          meta: `${n.tripName} · ${n.category || 'Notes'}`,
          onSelect: () => {
            recordRecent(q);
            setQuery?.('');
            onAfterSelect?.();
            if (onOpenTripTab) onOpenTripTab(n.trip_id, 'media');
            else onOpenTrip?.(n.trip_id);
          }
        });
      });

      localSearchResults.collections.forEach((c) => {
        items.push({
          key: `col-${c.id}`,
          group: 'Collections',
          icon: 'layers',
          main: c.name,
          meta: 'Collection',
          onSelect: () => {
            recordRecent(c.name);
            setQuery?.('');
            onAfterSelect?.();
            onOpenCollection?.(c);
          }
        });
      });

      localSearchResults.guides.forEach((g) => {
        items.push({
          key: `guide-${g.id}`,
          group: 'Saved Guides',
          icon: 'book',
          main: g.name || 'Saved Guide',
          meta: g.url ? 'Resume AI guide' : 'Saved markdown',
          onSelect: () => {
            recordRecent(g.name || q);
            setQuery?.('');
            onAfterSelect?.();
            onOpenSavedGuide?.(g);
          }
        });
      });

      localSearchResults.countries.forEach((c) => {
        items.push({
          key: `country-${c.iso2}`,
          group: 'World Atlas Countries',
          icon: 'flag',
          flag: iso2ToFlagEmoji(c.iso2),
          main: c.name,
          meta: `${c.continent} · Open in Atlas`,
          onSelect: () => {
            recordRecent(c.name);
            setQuery?.('');
            onAfterSelect?.();
            if (onOpenAtlasCountry) onOpenAtlasCountry(c.iso2);
            else onNavigateTab?.('atlas');
          }
        });
      });

      localSearchResults.taggedMatches.forEach((tm) => {
        items.push({
          key: `tag-${tm.entityType}-${tm.id}`,
          group: 'Tagged Items',
          icon: 'tag',
          main: tm.name,
          meta: `#${tm.tagName}`,
          onSelect: () => {
            setQuery?.('');
            onAfterSelect?.();
            if (tm.locationId) onOpenLocation?.(tm.locationId, tm.isFolder);
          }
        });
      });

      localSearchResults.commands.forEach((cmd) => {
        items.push({
          key: `qcmd-${cmd.id}`,
          group: 'Quick Actions',
          icon: cmd.icon,
          main: cmd.label,
          meta: cmd.meta,
          onSelect: () => {
            setQuery?.('');
            onAfterSelect?.();
            cmd.run();
          }
        });
      });
    }

    if (aiConfigured && isOnline && onAskAi) {
      const intentMeta = guessClientIntentLabel(q);
      items.push({
        key: 'ai-ask-row',
        group: localSearchResults?.total > 0 ? 'Travel AI' : 'Travel AI Concierge',
        icon: 'sparkles',
        isAiRow: true,
        main: `${intentMeta.label}${aiActionLabelSuffix}`,
        meta: aiActionMeta,
        onSelect: () => {
          recordRecent(q);
          onAfterSelect?.();
          onAskAi(q, intentMeta.mode);
        }
      });
    }

    return items;
  }, [
    query,
    recentSearches,
    availableCommands,
    localSearchResults,
    aiConfigured,
    isOnline,
    aiActionMeta,
    aiActionLabelSuffix,
    setQuery,
    onOpenTrip,
    onOpenTripTab,
    onOpenLocation,
    onOpenCollection,
    onOpenAtlasCountry,
    onNavigateTab,
    onOpenSavedGuide,
    onAskAi,
    onAfterSelect
  ]);

  const groupedNavItems = useMemo(() => {
    const groups = [];
    let current = null;
    navItems.forEach((item, flatIndex) => {
      if (!current || current.title !== item.group) {
        current = { title: item.group, items: [] };
        groups.push(current);
      }
      current.items.push({ ...item, flatIndex });
    });
    return groups;
  }, [navItems]);

  return {
    recentSearches,
    recordRecent,
    localSearchResults,
    navItems,
    groupedNavItems,
    dexieData: effectiveDexie
  };
}
