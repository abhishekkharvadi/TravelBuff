import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../clientDb.js';
import { ALL_SEARCH_COUNTRIES, iso2ToFlagEmoji } from '../data/countryIndex.js';
import { formatAppDate } from '../utils/dateFormatter.js';
import {
  normalizeSearchText,
  rankByRelevance,
  rankQuickCommands,
  rankWithMeta,
  scoreTextMatch,
  scoreWeightedFields,
  tokenizeQuery
} from '../utils/searchRanking.js';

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
    const rawQ = String(query || '').trim();
    const q = normalizeSearchText(rawQ);
    if (!q) return null;

    const queryTokens = tokenizeQuery(rawQ);
    const tripNameById = new Map(dexieTrips.map((t) => [String(t.id), t.name]));
    const locById = new Map(dexieLocations.map((l) => [String(l.id), l]));
    const placeById = new Map(dexiePlaces.map((p) => [String(p.id), p]));
    const tagById = new Map(dexieTags.map((t) => [String(t.id), t]));

    const alphaName = (a, b) => String(a?.name || '').localeCompare(String(b?.name || ''));

    // Trips — rank by name (fuzzy) > parsed trip description before slicing
    const trips = rankByRelevance(
      dexieTrips,
      (t) => {
        let desc = '';
        if (t?.notes) {
          if (typeof t.notes === 'string') {
            try {
              const parsed = JSON.parse(t.notes);
              desc = typeof parsed?.description === 'string' ? parsed.description : '';
            } catch (_) {
              desc = t.notes;
            }
          } else if (typeof t.notes === 'object' && typeof t.notes.description === 'string') {
            desc = t.notes.description;
          }
        }
        return scoreWeightedFields(
          [
            { key: 'name', values: t.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
            { key: 'desc', values: desc, weight: 0.3 }
          ],
          rawQ
        );
      },
      alphaName
    ).slice(0, 4);

    // Offline mode keeps focus on Trip Mode entities (trips, reservations, notes, and places)
    const locations = isOnline
      ? rankByRelevance(
          dexieLocations.filter((l) => !l.is_archived),
          (l) =>
            scoreWeightedFields(
              [
                { key: 'name', values: l.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
                { key: 'country', values: l.country, weight: 0.58 },
                { key: 'state', values: l.state, weight: 0.54 }
              ],
              rawQ
            ),
          alphaName
        ).slice(0, 5)
      : [];

    const places = rankWithMeta(
      dexiePlaces.filter((p) => !p.is_archived),
      (p) => {
        const parentName = locById.get(String(p.location_id))?.name || '';
        return scoreWeightedFields(
          [
            { key: 'name', values: p.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
            { key: 'category', values: p.category, weight: 0.48 },
            { key: 'parent', values: parentName, weight: 0.38 },
            {
              key: 'notes',
              values: p.notes,
              weight: 0.22,
              isIndirect: true,
              makeHint: () => 'Matched in notes'
            }
          ],
          rawQ
        );
      },
      alphaName
    )
      .slice(0, 5)
      .map(({ item: p, match }) => ({
        ...p,
        parentName: locById.get(String(p.location_id))?.name || '',
        matchHint: match.matchHint || ''
      }));

    const collections = isOnline
      ? rankByRelevance(
          dexieCollections,
          (c) =>
            scoreWeightedFields(
              [
                { key: 'name', values: c.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
                { key: 'description', values: c.description, weight: 0.4 }
              ],
              rawQ
            ),
          alphaName
        ).slice(0, 3)
      : [];

    // Countries — ALWAYS rank ALL_SEARCH_COUNTRIES before slicing so exact/prefix hits (e.g. "in" -> India) never drop
    const countries = isOnline
      ? rankByRelevance(
          ALL_SEARCH_COUNTRIES,
          (c) => {
            const isoExact = c.iso2.toLowerCase() === q ? 100 : 0;
            const nameScore = scoreTextMatch(c.name, q, queryTokens, { allowFuzzy: true });
            return { score: Math.max(isoExact, nameScore) };
          },
          alphaName
        ).slice(0, 3)
      : [];

    const reservations = rankByRelevance(
      dexieReservations,
      (r) => {
        let detailsText = '';
        if (r?.details) {
          if (typeof r.details === 'string') {
            try {
              const parsed = JSON.parse(r.details);
              detailsText = [parsed?.confirmation, parsed?.notes, parsed?.date].filter(Boolean).join(' ');
            } catch (_) {
              detailsText = r.details;
            }
          } else if (typeof r.details === 'object') {
            detailsText = [r.details.confirmation, r.details.notes, r.details.date].filter(Boolean).join(' ');
          }
        }
        return scoreWeightedFields(
          [
            { key: 'title', values: r.title, weight: 1.0, allowFuzzy: true, isPrimary: true },
            { key: 'type', values: r.type, weight: 0.6 },
            { key: 'details', values: detailsText, weight: 0.32 }
          ],
          rawQ
        );
      },
      (a, b) => String(a?.title || '').localeCompare(String(b?.title || ''))
    )
      .slice(0, 3)
      .map((r) => ({ ...r, tripName: tripNameById.get(String(r.trip_id)) || 'Trip' }));

    const notes = rankByRelevance(
      dexieTripNotes,
      (n) =>
        scoreWeightedFields(
          [
            { key: 'title', values: n.title, weight: 1.0, allowFuzzy: true, isPrimary: true },
            { key: 'category', values: n.category, weight: 0.5 },
            { key: 'content', values: n.content, weight: 0.3 }
          ],
          rawQ
        ),
      (a, b) => String(a?.title || '').localeCompare(String(b?.title || ''))
    )
      .slice(0, 3)
      .map((n) => ({ ...n, tripName: tripNameById.get(String(n.trip_id)) || 'Trip' }));

    const guides =
      isOnline && Array.isArray(savedGuides) && savedGuides.length > 0
        ? rankByRelevance(
            savedGuides,
            (g) =>
              scoreWeightedFields(
                [
                  { key: 'name', values: g.name, weight: 1.0, allowFuzzy: true, isPrimary: true },
                  { key: 'url', values: g.url, weight: 0.35 }
                ],
                rawQ
              ),
            alphaName
          ).slice(0, 3)
        : [];

    // Tagged items — rank matching tags & entities BEFORE slicing (O(N) Map lookups, no UUID order cutoff)
    const cleanTagQ = rawQ.replace(/^#+/, '').trim();
    const cleanTagNorm = normalizeSearchText(cleanTagQ);
    const cleanTagTokens = tokenizeQuery(cleanTagQ);
    const tagScoreById = new Map();
    if (isOnline && cleanTagNorm) {
      for (const t of dexieTags) {
        const sc = scoreTextMatch(t.name, cleanTagNorm, cleanTagTokens, { allowFuzzy: true });
        if (sc > 0) tagScoreById.set(String(t.id), sc);
      }
    }

    let taggedMatches = [];
    if (tagScoreById.size > 0) {
      const bestByEntityKey = new Map();
      for (const et of dexieEntityTags) {
        const tagScore = tagScoreById.get(String(et.tag_id));
        if (!tagScore) continue;
        const eid = String(et.entity_id);
        const tagObj = tagById.get(String(et.tag_id));
        const loc = locById.get(eid);
        if (loc && !loc.is_archived) {
          const entityKey = `location:${eid}`;
          const prev = bestByEntityKey.get(entityKey);
          if (!prev || tagScore > prev.score) {
            bestByEntityKey.set(entityKey, {
              score: tagScore,
              item: {
                id: loc.id,
                name: loc.name,
                entityType: 'location',
                locationId: loc.id,
                isFolder: loc.is_folder === 1,
                tagName: tagObj?.name || ''
              }
            });
          }
        } else {
          const pl = placeById.get(eid);
          if (pl && !pl.is_archived) {
            const entityKey = `place:${eid}`;
            const prev = bestByEntityKey.get(entityKey);
            if (!prev || tagScore > prev.score) {
              bestByEntityKey.set(entityKey, {
                score: tagScore,
                item: {
                  id: pl.id,
                  name: pl.name,
                  entityType: 'place',
                  locationId: pl.location_id,
                  isFolder: false,
                  tagName: tagObj?.name || ''
                }
              });
            }
          }
        }
      }
      taggedMatches = Array.from(bestByEntityKey.values())
        .sort((a, b) => {
          const diff = b.score - a.score;
          if (Math.abs(diff) > 1e-6) return diff;
          return String(a.item.name || '').localeCompare(String(b.item.name || ''));
        })
        .slice(0, 3)
        .map((entry) => entry.item);
    }

    const { commands, prioritizeFirst: prioritizeCommandsFirst } = rankQuickCommands(availableCommands, rawQ, 5);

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
      prioritizeCommandsFirst,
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
      const pushQuickCommandItems = () => {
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
      };

      // Prioritize Quick Actions at the very top when a command matches strongly (e.g. "Locations", "Collections", "Trips")
      if (localSearchResults.prioritizeCommandsFirst) {
        pushQuickCommandItems();
      }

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
          meta: [p.category, p.parentName, p.matchHint].filter(Boolean).join(' · '),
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

      if (!localSearchResults.prioritizeCommandsFirst) {
        pushQuickCommandItems();
      }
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
