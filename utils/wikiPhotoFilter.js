import fs from 'fs';
import { basename } from 'path';

const NON_PHOTO_EXT_RE = /\.(?:svg|svg\.png|svg\.webp|svg\.jpe?g|gif|tiff?|pdf|og[gv]|webm|djvu|xcf|ico|bmp)(?:[?#].*)?$/i;

// Separator-bounded heraldic / flag terms (safe against words like "Flamingo" or "Flagstaff")
const FLAG_AND_HERALDRY_RE = /(?:^|[\s_\-/(])(?:flag|flags|drapeau|bandera|flagge|vlag|bandiera|bandeira|ensign|pennant|banner[\s_-]of[\s_-]arms|coat[\s_-]of[\s_-]arms|emblem|emblems|seal[\s_-]of|state[\s_-]seal|national[\s_-]seal|blason|wappen|escudo|crest|insignia|heraldry|heraldic|national[\s_-]symbol|royal[\s_-]arms|arms[\s_-]of|shield[\s_-]of)(?:$|[\s_\-/.)0-9])/i;

// Separator-bounded maps, charts, diagrams, UI icons, stamps & currency
const MAP_AND_GRAPHIC_RE = /(?:^|[\s_\-/(])(?:location[\s_-]map|locator[\s_-]map|locator|orthographic|map[\s_-]of|relief[\s_-]map|blank[\s_-]map|admin[\s_-]map|administrative[\s_-]map|district[\s_-]map|political[\s_-]map|topographic[\s_-]map|physical[\s_-]map|map|maps|karte|carte|mapa|diagram|chart|graph|logo|logos|icon|icons|symbol|wordmark|signature|autograph|stamp|postage|coin|banknote|currency|passport|license[\s_-]plate|number[\s_-]plate|road[\s_-]sign|highway[\s_-]shield|route[\s_-]shield|wikipedia[\s_-]logo|wikimedia[\s_-]logo|commons[\s_-]logo|red[\s_-]pog|blue[\s_-]pog|green[\s_-]pog|pushpin|question[\s_-]book|ambox|edit[\s_-]clear|nuvola|crystal[\s_-]clear|speaker[\s_-]icon|loudspeaker|sound[\s_-]icon|audio)(?:$|[\s_\-/.)0-9])/i;

const SCENIC_BONUS_RE = /(?:^|[\s_\-/(])(?:skyline|panorama|view|landscape|sunset|sunrise|cityscape|aerial|coast|coastline|beach|mountain|mountains|alps|palace|temple|cathedral|church|basilica|mosque|bridge|tower|old[\s_-]town|harbour|harbor|bay|lake|river|valley|fort|fortress|castle|square|plaza|waterfall|canyon|island|garden|park|monument|arch|ruins|chateau|château|basilique|katedral|taj[\s_-]mahal|eiffel)(?:$|[\s_\-/.)0-9])/i;

/**
 * Safely decodes a Wikimedia file title or URL and returns true if it represents
 * a flag, coat of arms, emblem, seal, map, diagram, icon, or rendered SVG graphic.
 */
export function isNonScenicWikiImage(titleOrUrl) {
  if (!titleOrUrl || typeof titleOrUrl !== 'string') return true;
  let clean = titleOrUrl.trim();
  if (!clean) return true;

  try {
    clean = decodeURIComponent(clean);
  } catch (_) {
    // Keep raw string if malformed URI escape
  }

  // Strip Wikimedia URL path prefixes so domain names never skew matches
  const lastSegment = clean.includes('/') ? clean.split('/').pop() : clean;
  const normalized = (lastSegment || clean)
    .replace(/^file:/i, '')
    .replace(/^image:/i, '')
    .replace(/[?#].*$/, '')
    .trim();

  if (!normalized) return true;
  if (NON_PHOTO_EXT_RE.test(normalized) || /\.svg\./i.test(clean)) return true;
  if (FLAG_AND_HERALDRY_RE.test(normalized)) return true;
  if (MAP_AND_GRAPHIC_RE.test(normalized)) return true;

  return false;
}

/**
 * Returns true if the Wikimedia file title or URL represents an official flag,
 * coat of arms, emblem, crest, or seal (excluding UI icons, locator maps, and media files).
 * Used strictly as a last-resort fallback when no scenic photo is available.
 */
export function isFlagOrEmblemImage(titleOrUrl) {
  if (!titleOrUrl || typeof titleOrUrl !== 'string') return false;
  let clean = titleOrUrl.trim();
  if (!clean) return false;

  try {
    clean = decodeURIComponent(clean);
  } catch (_) {
    // Keep raw string if malformed URI escape
  }

  const lastSegment = clean.includes('/') ? clean.split('/').pop() : clean;
  const normalized = (lastSegment || clean)
    .replace(/^file:/i, '')
    .replace(/^image:/i, '')
    .replace(/[?#].*$/, '')
    .trim();

  if (!normalized) return false;
  if (MAP_AND_GRAPHIC_RE.test(normalized)) return false;
  if (/\.(?:pdf|og[gv]|webm|djvu|xcf|ico|bmp)(?:[?#].*)?$/i.test(normalized)) return false;
  return FLAG_AND_HERALDRY_RE.test(normalized);
}

/**
 * Evaluates a Wikimedia imageinfo candidate and returns a numeric scenic quality score,
 * or -1 if the candidate should be rejected (flag/map/SVG/tiny/bad aspect ratio).
 */
export function scoreScenicCandidate({ title = '', url = '', mime = '', width = 0, height = 0 } = {}) {
  const target = title || url;
  if (!target || isNonScenicWikiImage(target)) return -1;
  if (url && isNonScenicWikiImage(url)) return -1;

  const lowerMime = String(mime || '').toLowerCase();
  if (lowerMime) {
    const allowed = lowerMime === 'image/jpeg' || lowerMime === 'image/jpg' || lowerMime === 'image/webp' || lowerMime === 'image/png';
    if (!allowed) return -1;
  }

  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w > 0 && w < 320) return -1;
  if (h > 0 && h < 180) return -1;

  let score = 10;

  if (lowerMime === 'image/jpeg' || lowerMime === 'image/jpg' || lowerMime === 'image/webp' || /\.(?:jpe?g|webp)(?:[?#].*)?$/i.test(target)) {
    score += 30;
  }

  if (w > 0 && h > 0) {
    const ratio = w / h;
    // Reject tall narrow vertical strips or ultra-thin banners
    if (ratio < 0.72 || ratio > 2.8) return -1;
    if (ratio >= 1.15 && ratio <= 1.95) score += 25; // Ideal 4:3 / 16:9 landscape photo
    else if (ratio >= 1.0 && ratio <= 2.3) score += 12;
  }

  if (w >= 800) score += 15;
  else if (w >= 500) score += 8;

  if (SCENIC_BONUS_RE.test(target)) {
    score += 12;
  }

  return score;
}

export function isPreferredScenicCandidate(candidate) {
  return scoreScenicCandidate(candidate) > 0;
}

/**
 * Reads width & height from a PNG file buffer's IHDR header (zero dependencies).
 */
export function readPngDimensions(buffer) {
  if (!buffer || buffer.length < 24) return null;
  // PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] !== 0x89 ||
    buffer[1] !== 0x50 ||
    buffer[2] !== 0x4e ||
    buffer[3] !== 0x47 ||
    buffer[4] !== 0x0d ||
    buffer[5] !== 0x0a ||
    buffer[6] !== 0x1a ||
    buffer[7] !== 0x0a
  ) {
    return null;
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

/**
 * Detects previously auto-downloaded Wikipedia SVG->PNG flat vector graphics (such as country flags)
 * using filename prefix (`wiki-*.png`), byte size (< 45 KB), and bytes-per-pixel compression density (< 0.18 B/px).
 * Never flags user-uploaded photos or real photographic PNGs (e.g., Bali 145 KB, Hyderabad 870 KB).
 */
export function isLikelyFlatVectorPng(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const name = basename(filePath).toLowerCase();
  if (!name.startsWith('wiki-') || !name.endsWith('.png')) return false;

  try {
    if (!fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (stat.size >= 46080) return false; // >= 45 KB -> real photo / detailed graphic

    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(24);
    try {
      const bytesRead = fs.readSync(fd, header, 0, 24, 0);
      if (bytesRead < 24) return false;
    } finally {
      fs.closeSync(fd);
    }

    const dims = readPngDimensions(header);
    if (!dims || dims.width < 200 || dims.height < 100) return false;

    const bytesPerPixel = stat.size / (dims.width * dims.height);
    return bytesPerPixel < 0.18;
  } catch (_) {
    return false;
  }
}
