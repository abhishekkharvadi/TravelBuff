/**
 * Pure utilities for resolving Collection cover photography and candidate thumbnails.
 * Mirrors the 3-tier cascade used on Trips & Locations:
 *   1. Custom cover (collection.cover_image)
 *   2. Auto-resolved featured photo from matched locations or places
 *   3. Deterministic perceptual `in oklab` travel gradient fallback
 */

import { formatPhotoUrl, getFeaturedPhotoUrl } from '../../utils/photoResolver.js';

const COLLECTION_COVER_GRADIENTS = [
  'linear-gradient(135deg var(--in-oklab), #132a4a 0%, #1d4e6b 55%, #0f172a 100%)',
  'linear-gradient(135deg var(--in-oklab), #311d4f 0%, #5b2c6f 55%, #18142c 100%)',
  'linear-gradient(135deg var(--in-oklab), #103b32 0%, #166552 55%, #0c1f1c 100%)',
  'linear-gradient(135deg var(--in-oklab), #4a2118 0%, #8a3d2b 55%, #1f1315 100%)',
  'linear-gradient(135deg var(--in-oklab), #1b2848 0%, #324a78 55%, #111827 100%)',
  'linear-gradient(135deg var(--in-oklab), #2f2042 0%, #6d3b5b 55%, #161321 100%)'
];

const isUsablePhotoUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return false;
  if (trimmed.includes('placeholder') || trimmed.includes('unsplash.com')) return false;
  return true;
};

export const getCollectionCoverFallbackGradient = (collection) => {
  const seedStr = String(collection?.id || collection?.name || 'collection');
  let hash = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash = ((hash << 5) - hash + seedStr.charCodeAt(i)) | 0;
  }
  return COLLECTION_COVER_GRADIENTS[Math.abs(hash) % COLLECTION_COVER_GRADIENTS.length];
};

/**
 * Collects up to 12 deduplicated candidate photos from the locations and places
 * belonging to a collection.
 */
export const collectCollectionCandidatePhotos = ({
  colItems = { locations: [], places: [] },
  locations = [],
  places = [],
  photos = []
}) => {
  const candidates = [];
  const seenUrls = new Set();

  const pushCandidate = (rawUrl, label, source) => {
    const url = formatPhotoUrl(rawUrl);
    if (!url || !isUsablePhotoUrl(url) || seenUrls.has(url)) return;
    seenUrls.add(url);
    candidates.push({ url, label: label || 'Collection Photo', source });
  };

  const matchedLocs = Array.isArray(colItems?.locations) ? colItems.locations : [];
  const matchedPlaces = Array.isArray(colItems?.places) ? colItems.places : [];

  const nonFolderLocs = matchedLocs.filter(l => l && Number(l.is_folder) !== 1);
  const folderLocs = matchedLocs.filter(l => l && Number(l.is_folder) === 1);

  const pushLocPhotos = (locList) => {
    for (const loc of locList) {
      if (!loc?.id) continue;
      const featured = getFeaturedPhotoUrl(loc.id, photos, locations, places);
      if (featured) {
        pushCandidate(featured, loc.name || 'Location', 'location');
      }
      (photos || [])
        .filter(p => String(p.entity_id) === String(loc.id) && p.file_path)
        .forEach(p => pushCandidate(p.file_path, loc.name || 'Location', 'location'));
      if (candidates.length >= 12) return true;
    }
    return false;
  };

  // 1. Prioritize photos from concrete non-folder locations (cities/landmarks) ahead of country folders
  if (pushLocPhotos(nonFolderLocs)) return candidates.slice(0, 12);

  // 2. Photos from matched places (and their non-folder parent locations)
  for (const place of matchedPlaces) {
    if (!place?.id) continue;
    const featured = getFeaturedPhotoUrl(place.id, photos, locations, places);
    if (featured) {
      pushCandidate(featured, place.name || 'Place', 'place');
    }
    if (place.location_id) {
      const parentLoc = (locations || []).find(l => String(l.id) === String(place.location_id));
      if (!parentLoc || Number(parentLoc.is_folder) !== 1) {
        const parentPhoto = getFeaturedPhotoUrl(place.location_id, photos, locations, places);
        if (parentPhoto) {
          pushCandidate(parentPhoto, parentLoc?.name || 'Location', 'location');
        }
      }
    }
    if (candidates.length >= 12) return candidates.slice(0, 12);
  }

  // 3. Fallback to folder covers only after concrete cities & places
  pushLocPhotos(folderLocs);

  return candidates.slice(0, 12);
};

/**
 * Resolves the active cover image for a Collection:
 *   1. Custom `collection.cover_image`
 *   2. Auto-resolved primary member photo
 *   3. Curated perceptual gradient fallback
 */
export const resolveCollectionCover = ({
  collection,
  colItems = { locations: [], places: [] },
  locations = [],
  places = [],
  photos = []
}) => {
  const fallbackGradient = getCollectionCoverFallbackGradient(collection);
  if (!collection) {
    return { url: null, source: 'gradient', fallbackGradient };
  }

  const customUrl = formatPhotoUrl(collection.cover_image);
  if (customUrl && isUsablePhotoUrl(customUrl)) {
    return { url: customUrl, urls: [customUrl], source: 'custom', fallbackGradient };
  }

  const candidates = collectCollectionCandidatePhotos({ colItems, locations, places, photos });
  if (candidates.length > 0) {
    return {
      url: candidates[0].url,
      urls: candidates.map(c => c.url),
      source: 'auto',
      fallbackGradient
    };
  }

  return { url: null, urls: [], source: 'gradient', fallbackGradient };
};
