/**
 * Immich and Photo Album Utility Helpers for TravelBuff
 * Handles visit parsing, deduplication, and non-destructive album appending.
 */

export const getVisits = (entity) => {
  if (!entity || !entity.immich_album_id || entity.immich_album_id === 'null' || entity.immich_album_id === 'undefined') {
    return [];
  }
  const raw = typeof entity.immich_album_id === 'string' ? entity.immich_album_id.trim() : entity.immich_album_id;
  if (!raw) return [];

  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed === null || parsed === undefined) return [];
    if (Array.isArray(parsed)) {
      return parsed.map(item => {
        if (typeof item === 'string') {
          return {
            id: item,
            isManual: false,
            startDate: null,
            endDate: null,
            albumLink: null,
            albumName: null
          };
        }
        return item;
      });
    }
    return [{
      id: String(raw),
      isManual: false,
      startDate: null,
      endDate: null,
      albumLink: null,
      albumName: null
    }];
  } catch (e) {
    return [{
      id: String(raw),
      isManual: false,
      startDate: null,
      endDate: null,
      albumLink: null,
      albumName: null
    }];
  }
};

/**
 * Checks whether an album or visit already exists within a visits array.
 */
export const isAlbumInVisits = (visits = [], albumId = null, albumLink = null, albumName = null, startDate = null) => {
  if (!Array.isArray(visits) || visits.length === 0) return false;
  const cleanId = albumId ? String(albumId).trim() : null;
  const cleanLink = albumLink ? String(albumLink).trim().toLowerCase() : null;
  const cleanName = albumName ? String(albumName).trim().toLowerCase() : null;
  const cleanStart = startDate ? String(startDate).trim() : null;

  return visits.some(v => {
    if (!v) return false;
    // 1. Match by Album ID / UUID
    if (cleanId && (String(v.id).trim() === cleanId || String(v.immichAlbumId || '').trim() === cleanId)) {
      return true;
    }
    // 2. Match by Link URL
    if (cleanLink && v.albumLink && String(v.albumLink).trim().toLowerCase() === cleanLink) {
      return true;
    }
    // 3. Match by Composite Name and Start Date
    if (cleanName && cleanStart && v.albumName && v.startDate) {
      if (String(v.albumName).trim().toLowerCase() === cleanName && String(v.startDate).trim() === cleanStart) {
        return true;
      }
    }
    return false;
  });
};

/**
 * Non-destructively appends a new visit to an existing visits array,
 * strictly preserving all older albums and visits while avoiding duplicate records.
 */
export const appendVisitWithoutDuplicates = (existingVisits = [], newVisit) => {
  if (!newVisit) return existingVisits || [];
  const visits = Array.isArray(existingVisits) ? [...existingVisits] : [];
  const alreadyExists = isAlbumInVisits(
    visits,
    newVisit.id || newVisit.immichAlbumId,
    newVisit.albumLink,
    newVisit.albumName,
    newVisit.startDate
  );
  if (alreadyExists) {
    return visits; // Do not duplicate
  }
  return [...visits, newVisit];
};

/**
 * Safely removes only the targeted visit matching albumId or albumLink,
 * leaving all other historical visits completely intact.
 */
export const removeVisitByIdOrLink = (existingVisits = [], albumId = null, albumLink = null) => {
  if (!Array.isArray(existingVisits)) return [];
  const cleanId = albumId ? String(albumId).trim() : null;
  const cleanLink = albumLink ? String(albumLink).trim().toLowerCase() : null;

  return existingVisits.filter(v => {
    if (!v) return false;
    if (cleanId && (String(v.id).trim() === cleanId || String(v.immichAlbumId || '').trim() === cleanId)) {
      return false;
    }
    if (cleanLink && v.albumLink && String(v.albumLink).trim().toLowerCase() === cleanLink) {
      return false;
    }
    return true;
  });
};
