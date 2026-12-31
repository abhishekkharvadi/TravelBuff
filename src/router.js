/**
 * TravelBuff Hash Router Helper (v8)
 * Manages URL hash synchronization with pure human-readable name slugs.
 */

export function getDefaultLandingTab() {
  try {
    const saved = localStorage.getItem('tb_default_landing_page');
    if (['home', 'trips', 'locations', 'atlas', 'collections'].includes(saved)) {
      return saved;
    }
  } catch (_) {}
  return 'home';
}

export function slugify(text) {
  if (!text) return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[\s\W_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function parseRoute() {
  const defaultTab = getDefaultLandingTab();
  const rawHash = window.location.hash || '';
  const cleanPath = rawHash.replace(/^#\/?/, '');
  const parts = cleanPath.split('/').filter(Boolean);

  const route = {
    tab: defaultTab,
    folderSlug: null,
    locationSlug: null,
    collectionSlug: null,
    tripSlug: null,
    tripMode: false,
    guideSlug: null,
    subTab: null,
    shareToken: null
  };

  if (parts.length === 0) {
    return route;
  }

  const primary = parts[0].toLowerCase();

  if (primary === 'share' && parts[1]) {
    route.tab = 'public_share';
    // Preserve exact case-sensitive base64url token (never slugify)
    route.shareToken = decodeURIComponent(parts[1]);
    return route;
  }

  if (primary === 'home') {
    route.tab = 'home';
  } else if (primary === 'atlas') {
    route.tab = 'atlas';
  } else if (primary === 'locations') {
    route.tab = 'locations';
    if (parts[1] === 'folder' && parts[2]) {
      route.folderSlug = parts[2];
    } else if (parts[1] === 'item' && parts[2]) {
      route.locationSlug = parts[2];
    } else if (parts[1]) {
      route.folderSlug = parts[1];
    }
  } else if (primary === 'collections') {
    route.tab = 'collections';
    if (parts[1]) {
      route.collectionSlug = parts[1];
    }
  } else if (primary === 'trips') {
    route.tab = 'trips';
    if (parts[1]) {
      route.tripSlug = parts[1];
      if (parts[2] === 'mode') {
        route.tripMode = true;
      }
    }
  } else if (primary === 'settings') {
    route.tab = 'settings';
    if (parts[1] === 'guides') {
      route.subTab = 'guides';
      if (parts[2]) {
        route.guideSlug = parts[2];
      }
    }
  } else if (primary === 'archived') {
    route.tab = 'archived';
  }

  return route;
}

export function buildHash(tab, { type = null, name = null } = {}) {
  if (tab === 'public_share' && name) {
    return `#/share/${encodeURIComponent(String(name))}`;
  }

  const slug = slugify(name);

  if (tab === 'home') {
    return '#/home';
  }

  if (tab === 'atlas') {
    return '#/atlas';
  }

  if (tab === 'locations') {
    if (type === 'folder' && slug) {
      return `#/locations/folder/${slug}`;
    }
    if (type === 'item' && slug) {
      return `#/locations/item/${slug}`;
    }
    return '#/locations';
  }

  if (tab === 'collections') {
    if (slug) {
      return `#/collections/${slug}`;
    }
    return '#/collections';
  }

  if (tab === 'trips') {
    if (slug) {
      return type === 'mode' ? `#/trips/${slug}/mode` : `#/trips/${slug}`;
    }
    return '#/trips';
  }

  if (tab === 'settings') {
    if (type === 'guide' && slug) {
      return `#/settings/guides/${slug}`;
    }
    if (type === 'guides') {
      return '#/settings/guides';
    }
    return '#/settings';
  }

  if (tab === 'archived') {
    return '#/archived';
  }

  return '#/home';
}

export function navigateToHash(targetHash, replace = false) {
  if (window.location.hash === targetHash) return;
  if (replace) {
    window.history.replaceState(null, '', targetHash);
  } else {
    window.history.pushState(null, '', targetHash);
  }
  window.dispatchEvent(new Event('hashchange'));
}
