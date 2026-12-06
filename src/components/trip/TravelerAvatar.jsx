import React, { useEffect, useMemo, useState } from 'react';
import { safeParseNotes } from './tripViewUtils.js';

const AVATAR_TONES = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#d97706',
  '#db2777',
  '#7c3aed',
  '#2563eb',
  '#0d9488'
];

const safeParseArray = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  return [];
};

export const getAvatarTone = (name = '') => {
  const str = String(name || 'T');
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
};

export const getAuthTokenFallback = (token = '') => {
  if (token) return token;
  if (typeof localStorage === 'undefined') return '';
  return localStorage.getItem('tb_token') || localStorage.getItem('token') || '';
};

export const buildImmichPersonThumbUrl = (personId, userToken) => {
  if (!personId) return '';
  const encodedId = encodeURIComponent(String(personId));
  const encodedToken = encodeURIComponent(String(userToken || ''));
  return `/api/immich/person/thumbnail/${encodedId}?token=${encodedToken}`;
};

/**
 * Builds an ordered, deduplicated list of traveler avatar descriptors for a trip.
 * Handles owned trips, shared trips, owner Immich -> profile_picture fallback, and companion deduplication.
 */
export const buildTripTravelerItems = ({
  trip,
  people = [],
  ownerProfile = {},
  userToken = ''
}) => {
  const notesObj = safeParseNotes(trip?.notes);
  const includeOwner = notesObj.includeOwner !== false;
  const isSharedTrip = Boolean(trip?.shared_permission && trip.shared_permission !== 'owner');
  const compIds = safeParseArray(trip?.companions).map(String);
  const matchedPeople = (people || []).filter(p => compIds.includes(String(p.id)));
  const items = [];

  if (includeOwner) {
    if (isSharedTrip) {
      const sharedOwnerName = trip.owner_display_name || trip.owner_username || 'Owner';
      const sharedOwnerSources = [];
      if (trip.owner_profile_picture) {
        sharedOwnerSources.push(trip.owner_profile_picture);
      }
      items.push({
        key: 'owner-shared',
        name: sharedOwnerName,
        title: `${sharedOwnerName} (Trip Owner)`,
        sources: sharedOwnerSources
      });
    } else {
      const ownerLabel = ownerProfile.displayName || ownerProfile.username || 'Me';
      const ownerSources = [];
      if (ownerProfile.immichPersonId) {
        ownerSources.push(buildImmichPersonThumbUrl(ownerProfile.immichPersonId, userToken));
      }
      if (ownerProfile.profilePicture) {
        ownerSources.push(ownerProfile.profilePicture);
      }
      items.push({
        key: 'owner',
        name: ownerLabel,
        title: `${ownerLabel} (Account Owner)`,
        sources: ownerSources
      });
    }
  }

  const ownerImmichId = !isSharedTrip && includeOwner && ownerProfile.immichPersonId
    ? String(ownerProfile.immichPersonId)
    : '';

  matchedPeople.forEach(p => {
    // Deduplicate when the account owner is also present in the companions list
    if (ownerImmichId && p.immich_person_id && String(p.immich_person_id) === ownerImmichId) {
      return;
    }
    const sources = [];
    if (p.immich_person_id) {
      sources.push(buildImmichPersonThumbUrl(p.immich_person_id, userToken));
    }
    if (p.profile_picture) {
      sources.push(p.profile_picture);
    }
    items.push({
      key: `p-${p.id}`,
      name: p.name || 'Traveler',
      title: `${p.name || 'Traveler'}${p.relation ? ` (${p.relation})` : ''}`,
      sources
    });
  });

  return items;
};

/**
 * Circular traveler avatar with ordered fallback chain (e.g. Immich thumbnail -> profile picture -> initial badge).
 * Never leaves a blank circle when an image fails to load.
 */
export function TravelerAvatar({
  name = '',
  title,
  sources = [],
  className = 'trip-avatar-ring',
  style
}) {
  const validSources = useMemo(() => {
    const seen = new Set();
    const out = [];
    (sources || []).forEach(src => {
      if (typeof src !== 'string') return;
      const trimmed = src.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      out.push(trimmed);
    });
    return out;
  }, [sources]);

  const sourcesKey = validSources.join('|');
  const [sourceIdx, setSourceIdx] = useState(0);

  useEffect(() => {
    setSourceIdx(0);
  }, [sourcesKey]);

  const activeSrc = sourceIdx < validSources.length ? validSources[sourceIdx] : '';
  const initial = (String(name || '?').trim().charAt(0) || '?').toUpperCase();
  const fallbackBg = getAvatarTone(name);

  const advanceFallback = () => {
    setSourceIdx(prev => (prev < validSources.length ? prev + 1 : prev));
  };

  return (
    <span
      className={className}
      title={title || name || 'Traveler'}
      style={{
        background: activeSrc ? 'rgba(30, 41, 59, 0.9)' : fallbackBg,
        ...style
      }}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={name || 'Traveler'}
          decoding="async"
          onError={advanceFallback}
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth === 0) {
              advanceFallback();
            }
          }}
        />
      ) : (
        <span className="trip-avatar-initial" aria-hidden="true">
          {initial}
        </span>
      )}
    </span>
  );
}

/**
 * Overlapping white-ringed avatar stack with "+N" overflow pill.
 */
export function TravelerAvatarStack({
  items = [],
  maxVisible = 4,
  className = 'trip-avatar-stack'
}) {
  if (!items || items.length === 0) return null;
  const visible = items.slice(0, maxVisible);
  const overflow = Math.max(0, items.length - visible.length);

  return (
    <div
      className={className}
      aria-label={`${items.length} traveler${items.length === 1 ? '' : 's'}`}
    >
      {visible.map(av => (
        <TravelerAvatar
          key={av.key}
          name={av.name}
          title={av.title || av.name}
          sources={av.sources}
        />
      ))}
      {overflow > 0 && (
        <span
          className="trip-avatar-ring trip-avatar-overflow"
          title={`${overflow} more traveler${overflow === 1 ? '' : 's'}`}
        >
          +{overflow}
        </span>
      )}
    </div>
  );
}

export default TravelerAvatar;
