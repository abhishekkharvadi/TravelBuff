/**
 * Pure collection rule & folder-hierarchy evaluation helpers shared across
 * Collections.jsx and TripPlanning.jsx (Places Bank, Wizard, and AI Planner).
 */

export const isFolderLocation = (loc) => {
  return Boolean(loc && (loc.is_folder === 1 || loc.is_folder === true || loc.is_folder === '1'));
};

export const normalizeCategoryValue = (val) => String(val || '').trim().toLowerCase();

/**
 * Safely parses a collection JSON array field (`rules`, `manual_location_ids`, `place_ids`),
 * guarding against `"null"`, empty strings, malformed JSON, and double-stringified strings.
 */
export const parseCollectionJsonArray = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (raw == null || raw === '') return [];
  if (typeof raw === 'string') {
    let current = raw.trim();
    if (!current || current === 'null' || current === 'undefined') return [];
    for (let depth = 0; depth < 3; depth++) {
      try {
        const parsed = JSON.parse(current);
        if (Array.isArray(parsed)) return parsed;
        if (typeof parsed === 'string') {
          current = parsed.trim();
          if (!current || current === 'null' || current === 'undefined') return [];
          continue;
        }
        return [];
      } catch (_) {
        return [];
      }
    }
  }
  return [];
};

// Helper: Recursively get all descendant location IDs for a given folder or location ID
export const getDescendantLocationIds = (targetId, locations = [], visited = new Set()) => {
  if (targetId == null || targetId === '') return [];
  const key = String(targetId);
  if (visited.has(key)) return [];
  visited.add(key);

  let ids = [targetId];
  const directChildren = (locations || []).filter(
    l => l && l.parent_id != null && String(l.parent_id) === key
  );
  for (const child of directChildren) {
    ids.push(child.id);
    if (isFolderLocation(child)) {
      ids = ids.concat(getDescendantLocationIds(child.id, locations, visited));
    }
  }
  return Array.from(new Set(ids));
};

// Helper: Cycle-safe walk up `parent_id` chain to collect a location and all its ancestor folder IDs
export const getAncestorLocationIds = (startLocationId, locations = []) => {
  if (startLocationId == null || startLocationId === '') return [];
  const locById = new Map((locations || []).filter(Boolean).map(l => [String(l.id), l]));
  const result = [];
  const visited = new Set();
  let currentId = String(startLocationId);

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    result.push(currentId);
    const loc = locById.get(currentId);
    if (!loc || loc.parent_id == null || loc.parent_id === '' || loc.parent_id === 'null' || loc.parent_id === 'undefined') {
      break;
    }
    currentId = String(loc.parent_id);
  }

  return result;
};

// Helper: Effective tag IDs for a Location (direct + ancestor folders) or Place (direct + parent location + ancestor folders)
export const getEffectiveTagIds = (entity, isPlace, locations = [], entityTags = []) => {
  if (!entity) return [];
  const relevantEntityIds = new Set([String(entity.id)]);

  if (isPlace) {
    if (entity.location_id != null && entity.location_id !== '') {
      getAncestorLocationIds(entity.location_id, locations).forEach(id => relevantEntityIds.add(id));
    }
  } else {
    if (entity.parent_id != null && entity.parent_id !== '' && entity.parent_id !== 'null' && entity.parent_id !== 'undefined') {
      getAncestorLocationIds(entity.parent_id, locations).forEach(id => relevantEntityIds.add(id));
    }
  }

  const tagIds = new Set();
  for (const et of (entityTags || [])) {
    if (et && relevantEntityIds.has(String(et.entity_id))) {
      tagIds.add(String(et.tag_id));
    }
  }
  return Array.from(tagIds);
};

export const isValidSentenceRule = (ruleItem) => {
  return Boolean(
    ruleItem &&
    Array.isArray(ruleItem.values) &&
    ruleItem.values.some(v => v != null && String(v).trim() !== '')
  );
};

const isCategoryClause = (ruleItem) => {
  return String(ruleItem?.field || '').trim().toLowerCase() === 'category';
};

const hasLegacyCriteria = (obj) => {
  if (!obj || typeof obj !== 'object') return false;
  const hasLocs = Array.isArray(obj.location_ids) && obj.location_ids.length > 0;
  const hasTags = Array.isArray(obj.tag_ids) && obj.tag_ids.length > 0;
  const hasCats = Array.isArray(obj.categories) && obj.categories.length > 0;
  const hasKw = typeof obj.keywords === 'string' && obj.keywords.trim().length > 0;
  return hasLocs || hasTags || hasCats || hasKw;
};

/**
 * Returns true if the collection's Auto-Group rule payload actually defines at least one usable filter rule.
 */
export const hasConfiguredAutoRules = (rulesRaw) => {
  const rules = parseCollectionJsonArray(rulesRaw);
  if (rules.length === 0) return false;
  const rule = rules[0];
  if (!rule || typeof rule !== 'object') return false;

  if (rule.operator === 'ADVANCED') {
    const groups = Array.isArray(rule.groups) ? rule.groups : [];
    return groups.some(g =>
      (Array.isArray(g?.rules) && g.rules.some(isValidSentenceRule)) ||
      hasLegacyCriteria(g)
    );
  }

  if (Array.isArray(rule.clauses) && rule.clauses.some(isValidSentenceRule)) {
    return true;
  }

  return hasLegacyCriteria(rule);
};

/**
 * Converts legacy group/flat rule fields (`location_ids`, `categories`, `tag_ids`, `keywords`)
 * into sentence-rule objects for UI hydration or display.
 */
export const extractLegacyClauses = (obj, idFactory = () => Math.random().toString(36).slice(2)) => {
  if (!obj || typeof obj !== 'object') return [];
  const generated = [];
  if (Array.isArray(obj.location_ids) && obj.location_ids.length > 0) {
    generated.push({ id: idFactory(), field: 'Location', condition: 'is', values: obj.location_ids, match_type: 'OR' });
  }
  if (Array.isArray(obj.categories) && obj.categories.length > 0) {
    generated.push({ id: idFactory(), field: 'Category', condition: 'is', values: obj.categories, match_type: 'OR' });
  }
  if (Array.isArray(obj.tag_ids) && obj.tag_ids.length > 0) {
    generated.push({ id: idFactory(), field: 'Tag', condition: 'is', values: obj.tag_ids, match_type: 'OR' });
  }
  if (typeof obj.keywords === 'string' && obj.keywords.trim()) {
    const kws = obj.keywords.split(',').map(s => s.trim()).filter(Boolean);
    if (kws.length > 0) {
      generated.push({ id: idFactory(), field: 'Keyword', condition: 'is', values: kws, match_type: 'OR' });
    }
  }
  return generated;
};

/**
 * Builds a concise human-readable summary of a collection's active Auto-Group rules.
 */
export const summarizeAutoGroupRules = (rulesRaw, locations = [], tags = []) => {
  const rules = parseCollectionJsonArray(rulesRaw);
  if (rules.length === 0 || !hasConfiguredAutoRules(rules)) {
    return { hasRules: false, summary: '' };
  }

  const rule = rules[0];
  const resolveVal = (field, val) => {
    const f = String(field || '').toLowerCase();
    if (f === 'location') {
      const loc = (locations || []).find(l => String(l.id) === String(val) || (l.name || '').toLowerCase() === String(val).toLowerCase());
      return loc ? loc.name : String(val);
    }
    if (f === 'tag') {
      const tag = (tags || []).find(t => String(t.id) === String(val));
      return tag ? tag.name : String(val);
    }
    return String(val);
  };

  const formatClause = (c) => {
    const vals = (c.values || []).slice(0, 3).map(v => resolveVal(c.field, v));
    const more = (c.values || []).length > 3 ? ` +${c.values.length - 3} more` : '';
    return `${c.field} ${c.condition || 'is'} ${vals.join(', ')}${more}`;
  };

  if (rule.operator === 'ADVANCED') {
    const outerJoin = rule.outer_join || rule.group_combine_op || 'OR';
    const activeGroups = (rule.groups || []).filter(
      g => (Array.isArray(g?.rules) && g.rules.some(isValidSentenceRule)) || hasLegacyCriteria(g)
    );
    const groupTexts = activeGroups.map((g, idx) => {
      const gClauses = Array.isArray(g.rules) && g.rules.some(isValidSentenceRule)
        ? g.rules.filter(isValidSentenceRule)
        : extractLegacyClauses(g);
      const inner = g.inner_join || g.operator || 'AND';
      return `Group ${idx + 1}: (${gClauses.map(formatClause).join(` ${inner} `)})`;
    });
    return {
      hasRules: true,
      summary: `Advanced Groups (${outerJoin}): ${groupTexts.join(` ${outerJoin} `)}`
    };
  }

  const op = rule.operator || 'OR';
  const activeClauses = Array.isArray(rule.clauses) && rule.clauses.some(isValidSentenceRule)
    ? rule.clauses.filter(isValidSentenceRule)
    : extractLegacyClauses(rule);

  return {
    hasRules: activeClauses.length > 0,
    summary: `Match ${op === 'AND' ? 'ALL (AND)' : 'ANY (OR)'}: ${activeClauses.map(formatClause).join(` ${op} `)}`
  };
};

// Helper: Evaluates a single sentence rule against an entity (location or place)
export const evaluateSentenceRule = (entity, isPlace, ruleItem, locations = [], places = [], tags = [], entityTags = []) => {
  if (!isValidSentenceRule(ruleItem)) return true;
  const isNot = ruleItem.condition === 'is not';
  const matchType = ruleItem.match_type || 'OR';
  const field = String(ruleItem.field || '').trim().toLowerCase();

  if (field === 'location') {
    const expandedTargetIds = new Set();
    ruleItem.values.forEach(v => {
      const locById = (locations || []).find(l => String(l.id) === String(v));
      if (locById) {
        getDescendantLocationIds(locById.id, locations).forEach(id => expandedTargetIds.add(String(id)));
      }
      const locByName = (locations || []).find(l => (l.name || '').toLowerCase() === String(v).toLowerCase());
      if (locByName) {
        getDescendantLocationIds(locByName.id, locations).forEach(id => expandedTargetIds.add(String(id)));
      }
      expandedTargetIds.add(String(v));
    });

    const isMatch = isPlace
      ? (entity.location_id != null && expandedTargetIds.has(String(entity.location_id)))
      : expandedTargetIds.has(String(entity.id));
    return isNot ? !isMatch : isMatch;
  }

  if (field === 'category') {
    const targetCats = ruleItem.values.map(normalizeCategoryValue).filter(Boolean);
    if (targetCats.length === 0) return true;

    if (isPlace) {
      const isMatch = targetCats.includes(normalizeCategoryValue(entity.category));
      return isNot ? !isMatch : isMatch;
    }

    // Folders do not carry place categories and must not match either `is` or `is not`
    if (isFolderLocation(entity)) {
      return false;
    }

    const directPlaces = (places || []).filter(p => String(p.location_id) === String(entity.id));
    if (isNot) {
      return directPlaces.some(p => !targetCats.includes(normalizeCategoryValue(p.category)));
    }
    return directPlaces.some(p => targetCats.includes(normalizeCategoryValue(p.category)));
  }

  if (field === 'tag') {
    const effectiveTagIds = getEffectiveTagIds(entity, isPlace, locations, entityTags);
    const effectiveTagIdSet = new Set(effectiveTagIds);
    const effectiveTagNames = new Set(
      (tags || [])
        .filter(t => effectiveTagIdSet.has(String(t.id)))
        .map(t => String(t.name || '').trim().toLowerCase())
    );

    const matchesTagValue = (v) => {
      const strVal = String(v || '').trim();
      return effectiveTagIdSet.has(strVal) || effectiveTagNames.has(strVal.toLowerCase());
    };

    const isMatch = matchType === 'AND'
      ? ruleItem.values.every(matchesTagValue)
      : ruleItem.values.some(matchesTagValue);
    return isNot ? !isMatch : isMatch;
  }

  if (field === 'keyword') {
    const kwList = ruleItem.values.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
    if (kwList.length === 0) return true;

    if (isPlace) {
      const text = [entity.name, entity.notes, entity.category, entity.address].filter(Boolean).join(' ').toLowerCase();
      const isMatch = matchType === 'AND' ? kwList.every(kw => text.includes(kw)) : kwList.some(kw => text.includes(kw));
      return isNot ? !isMatch : isMatch;
    }

    const ownText = [entity.name, entity.notes, entity.state, entity.country].filter(Boolean).join(' ').toLowerCase();
    if (isNot) {
      const ownMatches = matchType === 'AND' ? kwList.every(kw => ownText.includes(kw)) : kwList.some(kw => ownText.includes(kw));
      return !ownMatches;
    }

    const directPlaces = (places || []).filter(p => String(p.location_id) === String(entity.id));
    const directPlacesText = directPlaces
      .map(p => [p.name, p.notes, p.category, p.address].filter(Boolean).join(' '))
      .join(' ');
    const text = `${ownText} ${directPlacesText}`.toLowerCase();
    return matchType === 'AND' ? kwList.every(kw => text.includes(kw)) : kwList.some(kw => text.includes(kw));
  }

  return isNot ? false : true;
};

// Internal helper: evaluates a set of valid sentence clauses joined by AND / OR across all locations and places
const evaluateClauseSet = (validClauses, joinOp, locations, places, tags, entityTags) => {
  if (!validClauses || validClauses.length === 0) {
    return { locIds: new Set(), placeIds: new Set() };
  }

  const isAnd = joinOp === 'AND';
  const hasCategory = validClauses.some(isCategoryClause);

  const matchedPlaceIds = new Set();
  const matchedPlaceLocationIds = new Set();

  for (const p of places) {
    const ok = isAnd
      ? validClauses.every(c => evaluateSentenceRule(p, true, c, locations, places, tags, entityTags))
      : validClauses.some(c => evaluateSentenceRule(p, true, c, locations, places, tags, entityTags));
    if (ok) {
      matchedPlaceIds.add(String(p.id));
      if (p.location_id != null && p.location_id !== '') {
        matchedPlaceLocationIds.add(String(p.location_id));
      }
    }
  }

  const matchedLocIds = new Set();
  for (const loc of locations) {
    let ok = false;
    if (isAnd && hasCategory) {
      // Category is a place-only attribute: in AND mode, a location qualifies iff at least one of its places satisfies ALL clauses
      ok = !isFolderLocation(loc) && matchedPlaceLocationIds.has(String(loc.id));
    } else {
      ok = isAnd
        ? validClauses.every(c => evaluateSentenceRule(loc, false, c, locations, places, tags, entityTags))
        : validClauses.some(c => evaluateSentenceRule(loc, false, c, locations, places, tags, entityTags));
    }
    if (ok) {
      matchedLocIds.add(String(loc.id));
    }
  }

  return { locIds: matchedLocIds, placeIds: matchedPlaceIds };
};

// Internal helper: evaluates a legacy criteria object ({ location_ids, tag_ids, categories, keywords })
const evaluateLegacyCriteriaSet = (criteria, joinOp, locations, places, tags, entityTags) => {
  const targetLocIds = Array.isArray(criteria.location_ids) ? criteria.location_ids : [];
  const expandedTargetLocIds = new Set();
  targetLocIds.forEach(id => {
    getDescendantLocationIds(id, locations).forEach(dId => expandedTargetLocIds.add(String(dId)));
  });
  const targetTagIds = (Array.isArray(criteria.tag_ids) ? criteria.tag_ids : []).map(String);
  const targetCategories = (Array.isArray(criteria.categories) ? criteria.categories : [])
    .map(normalizeCategoryValue)
    .filter(Boolean);
  const keyword = (criteria.keywords || '').trim().toLowerCase();
  const kwList = keyword ? keyword.split(',').map(k => k.trim()).filter(Boolean) : [];

  const hasAny = expandedTargetLocIds.size > 0 || targetTagIds.length > 0 || targetCategories.length > 0 || kwList.length > 0;
  if (!hasAny) {
    return { locIds: new Set(), placeIds: new Set() };
  }

  const isAnd = joinOp === 'AND';
  const matchedPlaceIds = new Set();
  const matchedPlaceLocationIds = new Set();

  for (const p of places) {
    const checks = [];
    if (expandedTargetLocIds.size > 0) {
      checks.push(p.location_id != null && expandedTargetLocIds.has(String(p.location_id)));
    }
    if (targetTagIds.length > 0) {
      const placeTagIds = getEffectiveTagIds(p, true, locations, entityTags);
      checks.push(isAnd
        ? targetTagIds.every(tid => placeTagIds.includes(tid))
        : targetTagIds.some(tid => placeTagIds.includes(tid)));
    }
    if (targetCategories.length > 0) {
      checks.push(targetCategories.includes(normalizeCategoryValue(p.category)));
    }
    if (kwList.length > 0) {
      const text = [p.name, p.notes, p.category, p.address].filter(Boolean).join(' ').toLowerCase();
      checks.push(isAnd ? kwList.every(kw => text.includes(kw)) : kwList.some(kw => text.includes(kw)));
    }

    const ok = checks.length > 0 && (isAnd ? checks.every(Boolean) : checks.some(Boolean));
    if (ok) {
      matchedPlaceIds.add(String(p.id));
      if (p.location_id != null && p.location_id !== '') {
        matchedPlaceLocationIds.add(String(p.location_id));
      }
    }
  }

  const matchedLocIds = new Set();
  for (const loc of locations) {
    if (isAnd && targetCategories.length > 0) {
      if (!isFolderLocation(loc) && matchedPlaceLocationIds.has(String(loc.id))) {
        matchedLocIds.add(String(loc.id));
      }
      continue;
    }

    const checks = [];
    if (expandedTargetLocIds.size > 0) {
      checks.push(expandedTargetLocIds.has(String(loc.id)));
    }
    if (targetTagIds.length > 0) {
      const locTagIds = getEffectiveTagIds(loc, false, locations, entityTags);
      checks.push(isAnd
        ? targetTagIds.every(tid => locTagIds.includes(tid))
        : targetTagIds.some(tid => locTagIds.includes(tid)));
    }
    if (targetCategories.length > 0) {
      if (isFolderLocation(loc)) {
        checks.push(false);
      } else {
        const hasCatPlace = places.some(
          p => String(p.location_id) === String(loc.id) && targetCategories.includes(normalizeCategoryValue(p.category))
        );
        checks.push(hasCatPlace);
      }
    }
    if (kwList.length > 0) {
      const text = [loc.name, loc.notes, loc.state, loc.country].filter(Boolean).join(' ').toLowerCase();
      checks.push(isAnd ? kwList.every(kw => text.includes(kw)) : kwList.some(kw => text.includes(kw)));
    }

    const ok = checks.length > 0 && (isAnd ? checks.every(Boolean) : checks.some(Boolean));
    if (ok) {
      matchedLocIds.add(String(loc.id));
    }
  }

  return { locIds: matchedLocIds, placeIds: matchedPlaceIds };
};

// Internal helper: finalize matched arrays and drop empty folder shells that hold no direct matched places
const finalizeMatches = (locIdSet, placeIdSet, locations, places) => {
  const matchedPlaces = (places || []).filter(p => placeIdSet.has(String(p.id)));
  const directMatchedPlaceLocIds = new Set(
    matchedPlaces.map(p => p.location_id).filter(id => id != null && id !== '').map(String)
  );
  const matchedLocs = (locations || []).filter(loc => {
    if (!locIdSet.has(String(loc.id))) return false;
    if (isFolderLocation(loc) && !directMatchedPlaceLocIds.has(String(loc.id))) return false;
    return true;
  });
  return { locations: matchedLocs, places: matchedPlaces };
};

// Helper: Evaluates auto-group rules across locations and places
export const evaluateAutoGroupRules = (rulesRaw, locations = [], places = [], tags = [], entityTags = []) => {
  const rules = parseCollectionJsonArray(rulesRaw);
  if (rules.length === 0) return { locations: [], places: [] };
  const rule = rules[0];
  if (!rule || typeof rule !== 'object') return { locations: [], places: [] };

  const op = rule.operator || 'OR';

  // 1. Sentence-based Advanced Groups
  if (op === 'ADVANCED') {
    const groups = Array.isArray(rule.groups) ? rule.groups : [];
    const outerJoin = rule.outer_join || rule.group_combine_op || 'OR';

    const activeGroups = groups.filter(
      g => (Array.isArray(g?.rules) && g.rules.some(isValidSentenceRule)) || hasLegacyCriteria(g)
    );
    if (activeGroups.length === 0) return { locations: [], places: [] };

    const groupResults = activeGroups.map(group => {
      const validRules = Array.isArray(group.rules) ? group.rules.filter(isValidSentenceRule) : [];
      if (validRules.length > 0) {
        return evaluateClauseSet(validRules, group.inner_join || group.operator || 'AND', locations, places, tags, entityTags);
      }
      return evaluateLegacyCriteriaSet(group, group.operator || group.inner_join || 'AND', locations, places, tags, entityTags);
    });

    const locIds = new Set();
    const placeIds = new Set();

    for (const loc of locations) {
      const key = String(loc.id);
      const ok = outerJoin === 'AND'
        ? groupResults.every(gr => gr.locIds.has(key))
        : groupResults.some(gr => gr.locIds.has(key));
      if (ok) locIds.add(key);
    }

    for (const p of places) {
      const key = String(p.id);
      const ok = outerJoin === 'AND'
        ? groupResults.every(gr => gr.placeIds.has(key))
        : groupResults.some(gr => gr.placeIds.has(key));
      if (ok) placeIds.add(key);
    }

    return finalizeMatches(locIds, placeIds, locations, places);
  }

  // 2. Sentence-based Flat Clauses (OR / AND)
  const validClauses = Array.isArray(rule.clauses) ? rule.clauses.filter(isValidSentenceRule) : [];
  if (validClauses.length > 0) {
    const { locIds, placeIds } = evaluateClauseSet(validClauses, op === 'AND' ? 'AND' : 'OR', locations, places, tags, entityTags);
    return finalizeMatches(locIds, placeIds, locations, places);
  }

  // 3. Legacy Flat OR / AND evaluation fallback
  if (op === 'OR' || op === 'AND') {
    const { locIds, placeIds } = evaluateLegacyCriteriaSet(rule, op, locations, places, tags, entityTags);
    return finalizeMatches(locIds, placeIds, locations, places);
  }

  return { locations: [], places: [] };
};
