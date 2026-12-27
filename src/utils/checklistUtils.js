/**
 * Pure Markdown Checklist Engine (v8.2.0)
 * Parses, toggles, appends, removes, and resets standard markdown task lists
 * (`- [ ] Item`, `- [x] Item`, `* [X] Item`) inside `trip_notes.content`
 * while preserving surrounding prose paragraphs, indentation, and line endings.
 */

const TASK_LINE_RE = /^(\s*[-*]\s+)\[([ xX])\](?:[ \t]+(.*)|[ \t]*)$/;

function detectEol(content) {
  return typeof content === 'string' && content.includes('\r\n') ? '\r\n' : '\n';
}

/**
 * Parse a note string into structured checklist blocks and completion metrics.
 */
export function parseChecklist(content) {
  const raw = typeof content === 'string' ? content : '';
  if (!raw) {
    return {
      hasChecklist: false,
      items: [],
      blocks: [],
      totalCount: 0,
      checkedCount: 0,
      remainingCount: 0,
      percent: 0
    };
  }

  const lines = raw.split(/\r?\n/);
  const items = [];
  const blocks = [];

  lines.forEach((line, lineIndex) => {
    const match = TASK_LINE_RE.exec(line);
    if (match) {
      const prefix = match[1];
      const checked = match[2].toLowerCase() === 'x';
      const text = (match[3] || '').trim();
      const leadingSpaces = prefix.match(/^\s*/)?.[0]?.length || 0;
      const item = {
        lineIndex,
        prefix,
        checked,
        text,
        indent: Math.min(2, Math.floor(leadingSpaces / 2))
      };
      items.push(item);
      blocks.push({ type: 'task', ...item });
    } else {
      blocks.push({ type: 'prose', lineIndex, text: line });
    }
  });

  const totalCount = items.length;
  const checkedCount = items.filter((it) => it.checked).length;
  const remainingCount = totalCount - checkedCount;
  const percent = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

  return {
    hasChecklist: totalCount > 0,
    items,
    blocks,
    totalCount,
    checkedCount,
    remainingCount,
    percent
  };
}

export function hasChecklistItems(content) {
  if (typeof content !== 'string' || !content) return false;
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (TASK_LINE_RE.test(lines[i])) return true;
  }
  return false;
}

/**
 * Toggle a single checklist item strictly by line index (never ambiguous string replace).
 */
export function toggleChecklistItemAtLine(content, lineIndex) {
  if (typeof content !== 'string') return '';
  const eol = detectEol(content);
  const lines = content.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return content;

  const match = TASK_LINE_RE.exec(lines[lineIndex]);
  if (!match) return content;

  const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x';
  const rest = match[3] !== undefined ? ` ${match[3]}` : '';
  lines[lineIndex] = `${match[1]}[${nextMark}]${rest}`;
  return lines.join(eol);
}

/**
 * Append a new unchecked checklist item to the end of the markdown string.
 */
export function appendChecklistItem(content, itemText) {
  const clean = String(itemText || '').replace(/\r?\n/g, ' ').trim();
  if (!clean) return typeof content === 'string' ? content : '';

  const raw = typeof content === 'string' ? content : '';
  const eol = detectEol(raw);
  const trimmedEnd = raw.replace(/[\r\n]+$/, '');
  const newLine = `- [ ] ${clean}`;
  if (!trimmedEnd) return newLine;
  return `${trimmedEnd}${eol}${newLine}`;
}

/**
 * Remove a single checklist item strictly by line index without disturbing prose.
 */
export function removeChecklistItemAtLine(content, lineIndex) {
  if (typeof content !== 'string') return '';
  const eol = detectEol(content);
  const lines = content.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return content;
  if (!TASK_LINE_RE.test(lines[lineIndex])) return content;
  lines.splice(lineIndex, 1);
  return lines.join(eol);
}

/**
 * Uncheck all checklist items back to `- [ ]` (useful when reusing or cloning a trip).
 */
export function resetAllChecklistItems(content) {
  if (typeof content !== 'string') return '';
  const eol = detectEol(content);
  const lines = content.split(/\r?\n/).map((line) => {
    const match = TASK_LINE_RE.exec(line);
    if (!match) return line;
    const rest = match[3] !== undefined ? ` ${match[3]}` : '';
    return `${match[1]}[ ]${rest}`;
  });
  return lines.join(eol);
}

export const CHECKLIST_TEMPLATES = Object.freeze([
  {
    id: 'international_flight',
    icon: '✈️',
    title: 'International Flight Essentials',
    subtitle: 'Documents, power, comfort & carry-on basics',
    category: 'Packing',
    items: [
      'Passport, visa & printed copies',
      'Boarding passes & itinerary confirmations',
      'eSIM / international roaming ready',
      'Universal travel power adapter',
      'Phone charger & portable power bank',
      'Prescription medications & basic painkillers',
      'Travel insurance policy details',
      'Wallet, backup card & local currency',
      'Headphones / earplugs & neck pillow',
      'Liquids & toiletries (<100 ml pouch)',
      'Refillable water bottle (empty for security)',
      'Pen for arrival/customs forms'
    ]
  },
  {
    id: 'road_trip',
    icon: '🚗',
    title: 'Road Trip Kit',
    subtitle: 'Navigation, vehicle comfort & roadside safety',
    category: 'Packing',
    items: [
      'Driver license, registration & insurance',
      'Offline maps downloaded for route',
      'Car phone mount & multi-port charger',
      'Sunglasses & sunshade',
      'Water bottles & road snacks',
      'First aid kit & wet wipes',
      'Reusable shopping & trash bags',
      'Flashlight & basic roadside kit',
      'Toll pass / small cash for tolls',
      'Downloaded playlists or podcasts'
    ]
  },
  {
    id: 'beach_warm',
    icon: '🏖️',
    title: 'Beach & Warm Weather',
    subtitle: 'Sun protection, swimwear & light layers',
    category: 'Packing',
    items: [
      'Reef-safe sunscreen & SPF lip balm',
      'Swimwear (2 sets)',
      'Sunglasses & wide-brim hat',
      'Flip-flops / sandals',
      'Quick-dry travel towel',
      'Waterproof phone pouch / dry bag',
      'Breathable cotton or linen outfits',
      'After-sun lotion / aloe gel',
      'Insulated reusable water bottle',
      'Lightweight beach day tote'
    ]
  },
  {
    id: 'cold_hiking',
    icon: '🥾',
    title: 'Cold Weather & Hiking',
    subtitle: 'Layering, rain protection & trail essentials',
    category: 'Packing',
    items: [
      'Moisture-wicking thermal base layers',
      'Waterproof & windproof rain shell',
      'Insulated mid-layer / down jacket',
      'Broken-in hiking boots or trail shoes',
      'Merino wool hiking socks',
      'Warm beanie, scarf & gloves',
      'Daypack (20–30L) with rain cover',
      'Headlamp + extra batteries',
      'Lip balm & heavy moisturizer',
      'Insulated thermos & trail snacks'
    ]
  },
  {
    id: 'blank',
    icon: '📝',
    title: 'Blank Checklist',
    subtitle: 'Start fresh with your own custom list',
    category: 'Packing',
    items: ['First checklist item']
  }
]);

export function buildChecklistMarkdownFromTemplate(template) {
  const items = Array.isArray(template?.items) && template.items.length > 0
    ? template.items
    : ['First checklist item'];
  return items.map((item) => `- [ ] ${item}`).join('\n');
}

/**
 * Merge template items into an existing checklist note without case-insensitive duplicates.
 * Preserves existing checked states, prose paragraphs, indentation, and line endings.
 */
export function mergeChecklistItems(existingContent, templateItems) {
  const raw = typeof existingContent === 'string' ? existingContent : '';
  const incoming = Array.isArray(templateItems) ? templateItems : [];
  const parsed = parseChecklist(raw);
  const seen = new Set(
    parsed.items.map((it) => it.text.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean)
  );

  const toAppend = [];
  let skippedCount = 0;

  for (const rawItem of incoming) {
    const clean = String(rawItem || '').replace(/\r?\n/g, ' ').trim();
    if (!clean) continue;
    const norm = clean.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(norm)) {
      skippedCount += 1;
      continue;
    }
    seen.add(norm);
    toAppend.push(clean);
  }

  if (toAppend.length === 0) {
    return { content: raw, addedCount: 0, skippedCount };
  }

  const eol = detectEol(raw);
  const trimmedEnd = raw.replace(/[\r\n]+$/, '');
  const appendedLines = toAppend.map((item) => `- [ ] ${item}`).join(eol);
  const content = trimmedEnd ? `${trimmedEnd}${eol}${appendedLines}` : appendedLines;
  return { content, addedCount: toAppend.length, skippedCount };
}

/**
 * Deterministically sort trip notes so checklists always appear pinned at the top,
 * with chronological `created_at` ordering within each group (matching server ORDER BY created_at ASC).
 */
export function sortNotesChecklistsFirst(notes) {
  if (!Array.isArray(notes) || notes.length <= 1) return Array.isArray(notes) ? notes : [];
  return [...notes]
    .map((note, idx) => ({
      note,
      idx,
      isChecklist: hasChecklistItems(note?.content),
      createdAt: note?.created_at ? String(note.created_at) : ''
    }))
    .sort((a, b) => {
      if (a.isChecklist !== b.isChecklist) return a.isChecklist ? -1 : 1;
      if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) {
        return a.createdAt.localeCompare(b.createdAt);
      }
      return a.idx - b.idx;
    })
    .map((entry) => entry.note);
}
