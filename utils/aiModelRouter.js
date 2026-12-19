/**
 * Automatic Tiered AI Model Router (Lite / Flash / Reasoning) with Dynamic Version Ranking,
 * Live Provider Discovery, Cross-Tier Failover, and Manual Deprecation Detection.
 * Pure ESM (Node + Browser safe for constants/helpers; discovery uses native fetch on server).
 *
 * Tiers:
 * - 'lite'      : Stage 2 Guardrail binary classifier (~50 tokens, thinking disabled)
 * - 'flash'     : Home Q&A, Destination News synthesis, Place Discovery, Travel DNA picks, Guide Import extraction
 * - 'reasoning' : Full multi-day Trip Planning (Home Inline Trip Builder, AI Trip Generator, Prompt Trip Wizard)
 */

import { resolveFastGuardrailModel } from './travelGuardrail.js';

// Clean, non-retired static fallback chains (used ONLY when live /models discovery has never succeeded)
export const TIER_PREFERENCE_CHAINS = Object.freeze({
  Gemini: Object.freeze({
    lite: ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
    flash: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest'],
    reasoning: ['gemini-3.1-pro-preview', 'gemini-3.8-flash', 'gemini-pro-latest']
  }),
  OpenAI: Object.freeze({
    lite: ['gpt-5-nano', 'gpt-4.1-nano', 'gpt-4o-mini'],
    flash: ['gpt-5-mini', 'gpt-4.1-mini', 'gpt-4o-mini'],
    reasoning: ['gpt-5', 'gpt-4.1', 'gpt-4o']
  }),
  Claude: Object.freeze({
    lite: ['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-3-5-haiku-latest'],
    flash: ['claude-sonnet-5-5', 'claude-sonnet-4-5', 'claude-3-5-sonnet-latest'],
    reasoning: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-sonnet-4-5']
  })
});

export const TIER_PROFILES = Object.freeze([
  {
    id: 'balanced',
    label: 'Balanced (Recommended)',
    speedHint: '~1–3s Q&A · ~3–8s Trips',
    desc: 'Pre-decided Latest Lite (minimal thinking) for Q&A, place discovery, news & imports; Latest Flash (minimal thinking) for trip creation. Refreshes every 15 days.'
  },
  {
    id: 'ultra_fast',
    label: 'Ultra-Fast (Lite Everywhere)',
    speedHint: '~1–2s · Lowest cost',
    desc: 'Pre-decided Latest Lite (minimal thinking) for every query, guide import, and trip creation for maximum speed and lowest API cost.'
  },
  {
    id: 'economy',
    label: 'Fast & Capable (Flash Everywhere)',
    speedHint: '~2–5s · Balanced depth',
    desc: 'Pre-decided Latest Lite for ambiguous guardrails and Latest Flash (minimal thinking) across both Q&A and multi-day trip creation.'
  },
  {
    id: 'quality',
    label: 'Max Quality',
    speedHint: 'Deepest trip planning',
    desc: 'Pre-decided Latest Lite for guardrails, Latest Flash (minimal thinking) for Q&A & imports, and Latest Flagship / Reasoning (capped thinking) for trip creation.'
  }
]);

export const TIER_EXECUTION_PROFILES = Object.freeze({
  lite: Object.freeze({
    thinkingBudget: 0,
    perAttemptTimeoutMs: 8000,
    totalBudgetMs: 20000,
    maxAttempts: 3
  }),
  flash: Object.freeze({
    thinkingBudget: 0,
    perAttemptTimeoutMs: 12000,
    totalBudgetMs: 25000,
    maxAttempts: 3
  }),
  reasoning: Object.freeze({
    thinkingBudget: 1024,
    perAttemptTimeoutMs: 22000,
    totalBudgetMs: 45000,
    maxAttempts: 3
  })
});

/**
 * Builds the version-appropriate Gemini `generationConfig.thinkingConfig` payload:
 * - Gemini 2.5 models use numeric `thinkingBudget` (clamping 0 -> 256 on Pro models).
 * - Gemini 3+ models use qualitative `thinkingLevel`: defaults to `'MINIMAL'` for all Lite & Flash
 *   models when `thinkingBudget === 0` (keeping minimal thinking for both Q&A and Trip Creation).
 *   If a specific model rejects `'MINIMAL'` at runtime (HTTP 400), the server caches its learned
 *   minimum level (`'LOW'` or `'OMIT'`) and passes `learnedMinLevel` here—zero hardcoded versions!
 * - Floating aliases (e.g. `gemini-flash-lite-latest`) or older models omit `thinkingConfig` (null).
 */
export function buildGeminiThinkingConfig(modelName = '', thinkingBudget = null, learnedMinLevel = null) {
  if (learnedMinLevel === 'OMIT') return null;
  if (thinkingBudget === null || thinkingBudget === undefined) return null;
  const clean = String(modelName || '').trim().toLowerCase();
  if (!clean) return null;

  if (/^gemini-2\.5/.test(clean)) {
    const budget = /pro/.test(clean) && Number(thinkingBudget) === 0 ? 256 : Number(thinkingBudget);
    return { thinkingBudget: budget };
  }

  if (/^gemini-([3-9]|\d{2})/.test(clean)) {
    if (Number(thinkingBudget) === 0 && !/pro/.test(clean)) {
      if (learnedMinLevel === 'LOW') {
        return { thinkingLevel: 'LOW' };
      }
      return { thinkingLevel: 'MINIMAL' };
    }
    return { thinkingLevel: 'LOW' };
  }

  return null;
}

export const DISCOVERY_TTL_MS = 15 * 24 * 60 * 60 * 1000; // 15 days (pre-decided models stay locked in for 15 days)
export const COOLDOWN_TTL_MS = 10 * 60 * 1000; // 10 minutes for transient 429/503/timeout failures
const RETIRED_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours for retired / 404 / "no longer available" models
const discoveryCache = new Map();
const unhealthyCooldowns = new Map();
const retiredModels = new Map();

const EMBEDDING_MODEL_RE = /\b(embed|embedding|bge-|minilm|e5-|nomic-embed|mxbai-embed|snowflake-arctic-embed|rerank)\b/i;
const NON_CHAT_MODEL_RE =
  /(embed|embedding|imagen|veo|lyria|tts|audio|live|realtime|whisper|dall-e|moderation|babbage|davinci|aqa|robotics|computer-use|deep-research|learnlm|bison|gecko|rerank|transcribe|sora|codex|(?:^|[-_.])image(?:$|[-_.])|nano-banana)/i;

function hashSecret(str = '') {
  const s = String(str || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function getCacheKey(aiSettings = {}) {
  const provider = String(aiSettings.provider || 'Gemini').trim();
  const endpoint = String(aiSettings.endpointUrl || '').trim();
  const keyHash = hashSecret(aiSettings.apiKey || '');
  return `${provider}|${endpoint}|${keyHash}`;
}

/**
 * Determines whether a user's ai_settings runs in 'auto' (Smart Model Routing) or 'manual' mode.
 * 100% backward compatible: existing configs with an explicit `model` and credentials (but no `modelMode`)
 * stay in 'manual' mode so pinned models never change unexpectedly; brand-new setups default to 'auto'.
 */
export function resolveEffectiveModelMode(aiSettings = {}) {
  if (!aiSettings || typeof aiSettings !== 'object') return 'auto';
  if (aiSettings.modelMode === 'auto' || aiSettings.modelMode === 'manual') {
    return aiSettings.modelMode;
  }
  const hasExplicitModel = Boolean(aiSettings.model && String(aiSettings.model).trim());
  const hasCreds = Boolean(
    (aiSettings.apiKey && String(aiSettings.apiKey).trim()) ||
    (aiSettings.endpointUrl && String(aiSettings.endpointUrl).trim())
  );
  if (hasExplicitModel && hasCreds) {
    return 'manual';
  }
  return 'auto';
}

/**
 * Maps a task's requested tier ('lite' | 'flash' | 'reasoning') through the user's tierPreference:
 * - 'balanced'   : Guardrail -> 'lite', Q&A/Discovery/News/Imports ('flash') -> 'lite', Trip Creation ('reasoning') -> 'flash'
 * - 'ultra_fast' : Everything -> 'lite'
 * - 'economy'    : Guardrail -> 'lite', Q&A & Trip Creation -> 'flash' (Fast & Capable)
 * - 'quality'    : Guardrail -> 'lite', Q&A -> 'flash', Trip Creation -> 'reasoning' (Max Quality)
 */
export function resolveEffectiveTier(requestedTier = 'flash', tierPreference = 'balanced') {
  const tier = ['lite', 'flash', 'reasoning'].includes(requestedTier) ? requestedTier : 'flash';
  if (tier === 'lite' || tierPreference === 'ultra_fast') return 'lite';
  if (tierPreference === 'balanced') {
    return tier === 'reasoning' ? 'flash' : 'lite';
  }
  if (tierPreference === 'economy') return 'flash';
  if (tierPreference === 'quality') {
    return tier === 'reasoning' ? 'reasoning' : 'flash';
  }
  return tier === 'reasoning' ? 'flash' : 'lite';
}

/**
 * Extracts a provider-suggested replacement model from error messages such as:
 * "This model models/gemini-2.0-flash is no longer available. Please update your code to use models/gemini-3.8-flash..."
 */
export function extractSuggestedModelFromError(provider = '', errorMessage = '') {
  const msg = String(errorMessage || '');
  if (!msg) return null;
  if (provider === 'Gemini') {
    const m = msg.match(/(?:use|try|switch\s+to|replaced\s+by|migrate\s+to)\s+(?:models\/)?(gemini-[a-z0-9][a-z0-9.-]+)/i);
    if (m && m[1]) return m[1].replace(/[.,;)]+$/, '');
  } else if (provider === 'OpenAI') {
    const m = msg.match(/(?:use|try|switch\s+to|replaced\s+by|migrate\s+to)\s+[`'"]?((?:gpt|o[1-9])-[a-z0-9.-]+)[`'"]?/i);
    if (m && m[1]) return m[1].replace(/[.,;)]+$/, '');
  } else if (provider === 'Claude') {
    const m = msg.match(/(?:use|try|switch\s+to|replaced\s+by|migrate\s+to)\s+[`'"]?(claude-[a-z0-9.-]+)[`'"]?/i);
    if (m && m[1]) return m[1].replace(/[.,;)]+$/, '');
  }
  return null;
}

/**
 * Proactively assesses whether a manually pinned model is deprecated/retired or unavailable on the user's key.
 * Returns { status: 'ok' | 'deprecated' | 'unavailable', message: string, suggestedModel: string | null }.
 */
export function assessManualModelStatus(provider = 'Gemini', model = '', availableModels = []) {
  const cleanProvider = String(provider || 'Gemini').trim();
  const cleanModel = String(model || '').trim();
  if (!cleanModel || cleanModel === 'auto' || cleanModel === 'disabled') {
    return { status: 'ok', message: '', suggestedModel: null };
  }

  const avail = Array.isArray(availableModels) ? availableModels : [];
  const ranked = avail.length > 0 ? rankDiscoveredModelsByTier(cleanProvider, avail) : null;
  const bestSuggestion =
    ranked?.flash?.[0] ||
    ranked?.reasoning?.[0] ||
    TIER_PREFERENCE_CHAINS[cleanProvider]?.flash?.[0] ||
    null;

  // 1. Instant static retired/sunsetting detection (works even before clicking Test & Detect)
  let isDeprecated = false;
  if (cleanProvider === 'Gemini') {
    isDeprecated = /^gemini-(1(\.\d+)?|2\.0)\b/i.test(cleanModel) || /^gemini-pro(-vision)?$/i.test(cleanModel);
  } else if (cleanProvider === 'OpenAI') {
    isDeprecated = /^(gpt-3\.5|text-davinci|gpt-4-0314|gpt-4-0613|gpt-4-32k|gpt-4-vision)/i.test(cleanModel);
  } else if (cleanProvider === 'Claude') {
    isDeprecated = /^(claude-2|claude-instant|claude-3-opus-20240229|claude-3-sonnet-20240229)/i.test(cleanModel);
  }

  if (isDeprecated) {
    return {
      status: 'deprecated',
      suggestedModel: bestSuggestion,
      message: `${cleanModel} is an older or retired ${cleanProvider} model and may fail. Switch to Auto (Recommended) or select a newer model${bestSuggestion ? ` such as ${bestSuggestion}` : ''}.`
    };
  }

  // 2. Runtime 24h retirement cache hit
  if (isModelRetired(cleanProvider, cleanModel)) {
    return {
      status: 'deprecated',
      suggestedModel: bestSuggestion,
      message: `${cleanModel} was reported as no longer available by ${cleanProvider}. Switch to Auto (Recommended) or pick another model${bestSuggestion ? ` such as ${bestSuggestion}` : ''}.`
    };
  }

  // 3. Live account model list verification (when discovery has run)
  if (avail.length > 0) {
    const low = cleanModel.toLowerCase();
    const existsOnKey = avail.some((id) => {
      const idLow = String(id || '').toLowerCase();
      return idLow === low || idLow.startsWith(`${low}-`);
    });
    if (!existsOnKey) {
      return {
        status: 'unavailable',
        suggestedModel: bestSuggestion,
        message: `${cleanModel} was not found in the active models returned for your ${cleanProvider} API key. Switch to Auto (Recommended) or pick an available model${bestSuggestion ? ` such as ${bestSuggestion}` : ''}.`
      };
    }
  }

  return { status: 'ok', message: '', suggestedModel: null };
}

/**
 * Parses model parameter count (in billions) from Ollama details or model tag string.
 */
export function parseModelParamSizeBillions(modelEntry) {
  const rawDetail = typeof modelEntry === 'object' ? String(modelEntry?.details?.parameter_size || '') : '';
  const rawName = typeof modelEntry === 'object' ? String(modelEntry?.name || modelEntry?.model || '') : String(modelEntry || '');

  const parseSizeStr = (str) => {
    const m = str.match(/(\d+(?:\.\d+)?)\s*([bm])\b/i);
    if (!m) return null;
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val)) return null;
    return m[2].toLowerCase() === 'm' ? val / 1000 : val;
  };

  return parseSizeStr(rawDetail) ?? parseSizeStr(rawName) ?? null;
}

/**
 * Classifies locally installed Ollama models by parameter size into lite / flash / reasoning tiers.
 */
export function resolveOllamaTiersFromModels(modelsList = [], fallbackModel = '') {
  const chatModels = (Array.isArray(modelsList) ? modelsList : [])
    .map((entry) => {
      const name = typeof entry === 'string' ? entry.trim() : String(entry?.name || entry?.model || '').trim();
      const paramB = parseModelParamSizeBillions(entry);
      const paramSize = typeof entry === 'object' && entry?.details?.parameter_size
        ? String(entry.details.parameter_size)
        : paramB !== null
          ? (paramB < 1 ? `${Math.round(paramB * 1000)}M` : `${paramB}B`)
          : '';
      return { name, paramB, paramSize };
    })
    .filter((m) => m.name && !EMBEDDING_MODEL_RE.test(m.name));

  if (chatModels.length === 0) {
    const fb = String(fallbackModel || '').trim();
    return {
      lite: fb || null,
      flash: fb || null,
      reasoning: fb || null,
      installedModels: []
    };
  }

  const withSize = chatModels.filter((m) => m.paramB !== null).sort((a, b) => a.paramB - b.paramB);
  const ordered = withSize.length > 0
    ? [...withSize, ...chatModels.filter((m) => m.paramB === null)]
    : chatModels;

  const smallest = ordered[0].name;
  const largest = withSize.length > 0 ? withSize[withSize.length - 1].name : ordered[ordered.length - 1].name;

  const liteMatch = withSize.find((m) => m.paramB <= 3.5) || ordered[0];
  const flashMatch =
    withSize.find((m) => m.paramB >= 4 && m.paramB <= 14) ||
    withSize.find((m) => m.paramB > 3.5) ||
    ordered[Math.min(1, ordered.length - 1)] ||
    ordered[0];

  return {
    lite: liteMatch?.name || smallest,
    flash: flashMatch?.name || largest,
    reasoning: largest || smallest,
    installedModels: ordered.map(({ name, paramSize }) => ({ name, paramSize }))
  };
}

export function markModelUnhealthy(provider, model) {
  if (!provider || !model) return;
  unhealthyCooldowns.set(`${provider}|${model}`, Date.now() + COOLDOWN_TTL_MS);
}

export function markModelRetired(provider, model) {
  if (!provider || !model) return;
  retiredModels.set(`${provider}|${model}`, Date.now() + RETIRED_TTL_MS);
}

export function isModelInCooldown(provider, model) {
  if (!provider || !model) return false;
  const key = `${provider}|${model}`;
  const expiresAt = unhealthyCooldowns.get(key);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    unhealthyCooldowns.delete(key);
    return false;
  }
  return true;
}

export function isModelRetired(provider, model) {
  if (!provider || !model) return false;
  const key = `${provider}|${model}`;
  const expiresAt = retiredModels.get(key);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    retiredModels.delete(key);
    return false;
  }
  return true;
}

export function clearProviderCooldowns(provider) {
  if (!provider) return;
  const prefix = `${provider}|`;
  for (const key of Array.from(unhealthyCooldowns.keys())) {
    if (key.startsWith(prefix)) unhealthyCooldowns.delete(key);
  }
}

export function clearModelRouterCaches() {
  discoveryCache.clear();
  unhealthyCooldowns.clear();
  retiredModels.clear();
}

/**
 * Dynamically filters and version-ranks live discovered cloud models into lite / flash / reasoning tiers.
 * Automatically picks up newer releases (e.g. gemini-3.8-flash, gpt-5-mini, claude-sonnet-4-5)
 * without needing hardcoded version updates, while skipping retired/non-chat models.
 */
export function rankDiscoveredModelsByTier(provider, availableModels = []) {
  const lite = [];
  const flash = [];
  const reasoning = [];
  const raw = Array.isArray(availableModels) ? availableModels : [];

  if (provider === 'Gemini') {
    const scored = [];
    for (const id of raw) {
      const clean = String(id || '').replace(/^models\//, '').trim();
      if (!clean || !/^gemini-/i.test(clean)) continue;
      if (NON_CHAT_MODEL_RE.test(clean) || /-\d{3}$/.test(clean) || /tuning/i.test(clean)) continue;
      if (isModelRetired('Gemini', clean)) continue;

      const verMatch = clean.match(/^gemini-(\d+)(?:\.(\d+))?/i);
      const isAlias = /-latest$/i.test(clean);
      let versionScore = 0;
      if (verMatch) {
        const major = parseInt(verMatch[1], 10) || 0;
        const minor = parseInt(verMatch[2] || '0', 10) || 0;
        // Skip sunsetting 1.x / 2.0 models (such as retired gemini-2.0-flash)
        if (major < 2 || (major === 2 && minor === 0)) continue;
        versionScore = major * 100 + minor;
      } else if (isAlias) {
        // Deprioritize generic -latest aliases below concrete versioned models so we don't hit duplicate overloaded pools
        versionScore = 150;
      } else {
        continue;
      }

      // Rank newest versions first; prefer stable GA over -preview / -exp within the same version
      const previewPenalty = /(preview|exp|experimental)/i.test(clean) ? 0.5 : 0;
      const datedPenalty = /-\d{2}-\d{2}|-\d{4,}/.test(clean) ? 0.2 : 0;
      const score = versionScore - previewPenalty - datedPenalty;

      if (/flash-lite/i.test(clean)) {
        scored.push({ tier: 'lite', id: clean, score });
      } else if (/flash/i.test(clean)) {
        scored.push({ tier: 'flash', id: clean, score });
      } else if (/pro/i.test(clean)) {
        scored.push({ tier: 'reasoning', id: clean, score });
      }
    }

    const byScoreDesc = (a, b) => b.score - a.score || b.id.localeCompare(a.id);
    scored.filter((x) => x.tier === 'lite').sort(byScoreDesc).forEach((x) => lite.push(x.id));
    scored.filter((x) => x.tier === 'flash').sort(byScoreDesc).forEach((x) => flash.push(x.id));
    scored.filter((x) => x.tier === 'reasoning').sort(byScoreDesc).forEach((x) => reasoning.push(x.id));
  } else if (provider === 'OpenAI') {
    const scored = [];
    for (const id of raw) {
      const clean = String(id || '').trim();
      if (!clean || NON_CHAT_MODEL_RE.test(clean)) continue;
      if (/^(gpt-3\.5|ft:|o1-preview)/i.test(clean)) continue;
      if (isModelRetired('OpenAI', clean)) continue;

      let versionScore = 0;
      const gptMatch = clean.match(/^gpt-(\d+)(?:\.(\d+))?/i);
      const oMatch = clean.match(/^o(\d+)\b/i);
      if (gptMatch) {
        const major = parseInt(gptMatch[1], 10) || 0;
        const minor = parseInt(gptMatch[2] || '0', 10) || 0;
        const is4o = /^gpt-4o\b/i.test(clean);
        versionScore = is4o ? 405 : major * 100 + minor * 10;
      } else if (oMatch) {
        versionScore = 415 + (parseInt(oMatch[1], 10) || 0) * 10;
      } else {
        continue;
      }

      const datedPenalty = /-\d{4}-\d{2}-\d{2}/.test(clean) ? 0.5 : 0;
      const previewPenalty = /(preview|chat-latest)/i.test(clean) ? 0.4 : 0;
      const score = versionScore - datedPenalty - previewPenalty;

      if (/nano/i.test(clean)) {
        scored.push({ tier: 'lite', id: clean, score: score + 20 });
      } else if (/mini/i.test(clean) && !/^o\d/i.test(clean)) {
        scored.push({ tier: 'flash', id: clean, score: score + 10 });
        scored.push({ tier: 'lite', id: clean, score });
      } else {
        scored.push({ tier: 'reasoning', id: clean, score });
      }
    }

    const byScoreDesc = (a, b) => b.score - a.score || b.id.localeCompare(a.id);
    scored.filter((x) => x.tier === 'lite').sort(byScoreDesc).forEach((x) => { if (!lite.includes(x.id)) lite.push(x.id); });
    scored.filter((x) => x.tier === 'flash').sort(byScoreDesc).forEach((x) => { if (!flash.includes(x.id)) flash.push(x.id); });
    scored.filter((x) => x.tier === 'reasoning').sort(byScoreDesc).forEach((x) => { if (!reasoning.includes(x.id)) reasoning.push(x.id); });
  } else if (provider === 'Claude') {
    const scored = [];
    for (const id of raw) {
      const clean = String(id || '').trim();
      if (!clean || !/^claude-/i.test(clean) || NON_CHAT_MODEL_RE.test(clean)) continue;
      if (/^(claude-2|claude-instant|claude-3-opus-20240229|claude-3-sonnet-20240229)/i.test(clean)) continue;
      if (isModelRetired('Claude', clean)) continue;

      let versionScore = 300;
      const mNew = clean.match(/^claude-(?:haiku|sonnet|opus|fable|mythos)-(\d+)(?:[.-](\d+))?/i);
      const mOld = clean.match(/^claude-(\d+)(?:[.-](\d+))?-(?:haiku|sonnet|opus|fable|mythos)/i);
      if (mNew) {
        versionScore = (parseInt(mNew[1], 10) || 0) * 100 + (parseInt(mNew[2] || '0', 10) || 0) * 10;
      } else if (mOld) {
        versionScore = (parseInt(mOld[1], 10) || 0) * 100 + (parseInt(mOld[2] || '0', 10) || 0) * 10;
      }

      if (/haiku/i.test(clean)) {
        scored.push({ tier: 'lite', id: clean, score: versionScore });
        // Low-priority fallback in flash only if no sonnet model exists
        scored.push({ tier: 'flash', id: clean, score: versionScore - 50 });
      } else if (/sonnet/i.test(clean)) {
        scored.push({ tier: 'flash', id: clean, score: versionScore });
        // Low-priority fallback in reasoning only if no opus/fable/mythos flagship exists
        scored.push({ tier: 'reasoning', id: clean, score: versionScore - 50 });
      } else if (/(opus|fable|mythos)/i.test(clean)) {
        scored.push({ tier: 'reasoning', id: clean, score: versionScore });
      }
    }

    const byScoreDesc = (a, b) => b.score - a.score || b.id.localeCompare(a.id);
    scored.filter((x) => x.tier === 'lite').sort(byScoreDesc).forEach((x) => { if (!lite.includes(x.id)) lite.push(x.id); });
    scored.filter((x) => x.tier === 'flash').sort(byScoreDesc).forEach((x) => { if (!flash.includes(x.id)) flash.push(x.id); });
    scored.filter((x) => x.tier === 'reasoning').sort(byScoreDesc).forEach((x) => { if (!reasoning.includes(x.id)) reasoning.push(x.id); });
  }

  return { lite, flash, reasoning };
}

/**
 * Builds an ordered, diversified cross-tier failover candidate list for Auto mode.
 * Slot 1 is ALWAYS the pre-decided primary model for the requested tier (runs alone when healthy).
 * Only if Slot 1 fails does failover step through diversified healthy backups:
 * - lite:      latest lite -> 2nd lite -> latest flash
 * - flash:     latest flash -> latest lite -> 2nd flash
 * - reasoning: latest reasoning -> latest flash -> latest lite
 */
export function buildCandidatesFromDiscovery(
  provider,
  effectiveTier,
  availableModels = [],
  ollamaTiers = null,
  preDecidedTiers = null
) {
  const lockedPrimary =
    preDecidedTiers && typeof preDecidedTiers === 'object' && preDecidedTiers[effectiveTier]
      ? String(preDecidedTiers[effectiveTier]).trim()
      : null;

  if (provider === 'Ollama' || provider === 'Local AI') {
    const out = [];
    const pushUniqueOllama = (m) => {
      if (m && !out.includes(m) && !isModelRetired(provider, m)) out.push(m);
    };
    pushUniqueOllama(lockedPrimary);
    if (ollamaTiers) {
      const preferredOrder =
        effectiveTier === 'lite'
          ? [ollamaTiers.lite, ollamaTiers.flash, ollamaTiers.reasoning]
          : effectiveTier === 'flash'
            ? [ollamaTiers.flash, ollamaTiers.lite, ollamaTiers.reasoning]
            : [ollamaTiers.reasoning, ollamaTiers.flash, ollamaTiers.lite];
      preferredOrder.forEach(pushUniqueOllama);
    }
    const healthy = out.filter((m) => !isModelInCooldown(provider, m));
    const cooled = out.filter((m) => isModelInCooldown(provider, m));
    return [...healthy, ...cooled];
  }

  const avail = Array.isArray(availableModels) ? availableModels : [];
  const ranked = avail.length > 0 ? rankDiscoveredModelsByTier(provider, avail) : { lite: [], flash: [], reasoning: [] };
  const hasLiveMatches = ranked.lite.length > 0 || ranked.flash.length > 0 || ranked.reasoning.length > 0;

  const combined = [];
  const pushUnique = (id) => {
    if (!id || combined.includes(id) || isModelRetired(provider, id)) return;
    combined.push(id);
  };

  // Honor the 15-day pre-decided model strictly in Slot 1 whenever it is valid & non-retired
  if (lockedPrimary && !NON_CHAT_MODEL_RE.test(lockedPrimary)) {
    pushUnique(lockedPrimary);
  }

  if (hasLiveMatches) {
    if (effectiveTier === 'flash') {
      pushUnique(ranked.flash[0]);
      pushUnique(ranked.lite[0]);
      pushUnique(ranked.flash[1]);
      ranked.flash.slice(0, 4).forEach(pushUnique);
      ranked.lite.slice(0, 2).forEach(pushUnique);
      ranked.reasoning.slice(0, 2).forEach(pushUnique);
    } else if (effectiveTier === 'reasoning') {
      pushUnique(ranked.reasoning[0]);
      pushUnique(ranked.flash[0]);
      pushUnique(ranked.lite[0]);
      pushUnique(ranked.reasoning[1]);
      ranked.reasoning.slice(0, 4).forEach(pushUnique);
      ranked.flash.slice(0, 2).forEach(pushUnique);
      ranked.lite.slice(0, 2).forEach(pushUnique);
    } else {
      // lite tier: latest lite -> 2nd lite -> latest flash
      pushUnique(ranked.lite[0]);
      pushUnique(ranked.lite[1]);
      pushUnique(ranked.flash[0]);
      ranked.lite.slice(0, 4).forEach(pushUnique);
      ranked.flash.slice(0, 2).forEach(pushUnique);
    }
  } else {
    // Static fallback chain only when live discovery was unreachable/empty
    const staticTiers = TIER_PREFERENCE_CHAINS[provider] || {};
    const tierOrder =
      effectiveTier === 'lite'
        ? ['lite', 'flash']
        : effectiveTier === 'reasoning'
          ? ['reasoning', 'flash', 'lite']
          : ['flash', 'lite', 'reasoning'];
    for (const t of tierOrder) {
      const prefs = staticTiers[t] || [];
      if (prefs[0]) pushUnique(prefs[0]);
    }
    for (const t of tierOrder) {
      (staticTiers[t] || []).forEach(pushUnique);
    }
  }

  // Demote models on transient 10-minute overload/timeout cooldown so healthy models always run first
  const healthy = combined.filter((m) => !isModelInCooldown(provider, m));
  const cooled = combined.filter((m) => isModelInCooldown(provider, m));
  return [...healthy, ...cooled];
}

function buildRawSelectedTiers(provider, availableModels = [], ollamaTiers = null, fallbackModel = '') {
  const liteCands = buildCandidatesFromDiscovery(provider, 'lite', availableModels, ollamaTiers);
  const flashCands = buildCandidatesFromDiscovery(provider, 'flash', availableModels, ollamaTiers);
  const reasonCands = buildCandidatesFromDiscovery(provider, 'reasoning', availableModels, ollamaTiers);
  const fb = String(fallbackModel || '').trim() || null;
  return {
    lite: liteCands[0] || fb,
    flash: flashCands[0] || fb,
    reasoning: reasonCands[0] || fb
  };
}

/**
 * Checks whether a persisted `ai_settings.discoveredCatalog` matches the active provider/key/endpoint
 * and is still inside its 15-day lock-in window.
 */
export function isPersistedCatalogFresh(aiSettings = {}) {
  const cat = aiSettings?.discoveredCatalog;
  if (!cat || typeof cat !== 'object') return false;
  const provider = String(aiSettings.provider || 'Gemini').trim();
  const endpoint = String(aiSettings.endpointUrl || '').trim();
  const keyHash = hashSecret(aiSettings.apiKey || '');
  if (String(cat.provider || '') !== provider) return false;
  if (String(cat.endpointUrl || '') !== endpoint) return false;
  if (String(cat.keyHash || '') !== keyHash) return false;
  const fetchedAt = Number(cat.fetchedAt || 0);
  if (!Number.isFinite(fetchedAt) || fetchedAt <= 0) return false;
  if (Date.now() - fetchedAt >= DISCOVERY_TTL_MS) return false;
  const hasModels = Array.isArray(cat.availableModels) && cat.availableModels.length > 0;
  const hasSelected = Boolean(cat.selectedTiers && (cat.selectedTiers.lite || cat.selectedTiers.flash || cat.selectedTiers.reasoning));
  return hasModels || hasSelected;
}

/**
 * Hydrates the in-memory discovery cache directly from a persisted SQLite `ai_settings.discoveredCatalog`
 * snapshot (0ms, zero network calls during the 15-day lock-in period).
 */
export function hydrateDiscoveryCacheFromSettings(aiSettings = {}) {
  if (!isPersistedCatalogFresh(aiSettings)) return null;
  const cacheKey = getCacheKey(aiSettings);
  const existing = discoveryCache.get(cacheKey);
  const cat = aiSettings.discoveredCatalog;
  if (existing && existing.ts >= Number(cat.fetchedAt || 0)) {
    return existing;
  }
  const provider = String(aiSettings.provider || 'Gemini').trim();
  const tierPreference = String(aiSettings.tierPreference || 'balanced').trim();
  const availableModels = Array.isArray(cat.availableModels) ? cat.availableModels : [];
  const ollamaTiers = cat.ollamaTiers || null;
  const selectedTiers = cat.selectedTiers || buildRawSelectedTiers(provider, availableModels, ollamaTiers, aiSettings.model);
  const fetchedAt = Number(cat.fetchedAt);
  const nextRefreshAt = Number(cat.nextRefreshAt) || (fetchedAt + DISCOVERY_TTL_MS);
  const resolvedTiers = buildResolvedTierSummary(provider, tierPreference, availableModels, ollamaTiers, aiSettings.model, selectedTiers);
  const entry = {
    ts: fetchedAt,
    fetchedAt,
    nextRefreshAt,
    availableModels,
    ollamaTiers,
    selectedTiers,
    payload: {
      ok: true,
      provider,
      availableModelsCount: availableModels.length,
      availableModels,
      installedModels: ollamaTiers?.installedModels || [],
      resolvedTiers,
      selectedTiers,
      fetchedAt,
      nextRefreshAt,
      source: 'persisted',
      error: null
    }
  };
  discoveryCache.set(cacheKey, entry);
  return entry;
}

/**
 * Merges a live discovery result into a 15-day persisted catalog snapshot.
 * - If discovery failed (!ok): preserves `prevCatalog` completely untouched so working models keep running.
 * - If discovery succeeded and found newer models: replaces `selectedTiers` and locks them in for 15 days.
 * - If discovery succeeded and top models are unchanged: keeps the exact same models and advances the 15-day timer.
 */
export function buildPersistedCatalogSnapshot(aiSettings = {}, discoveryPayload = null, prevCatalog = null) {
  const existing = prevCatalog || aiSettings?.discoveredCatalog || null;
  if (!discoveryPayload || !discoveryPayload.ok) {
    return { catalog: existing, changed: false, updated: false };
  }
  const provider = String(aiSettings.provider || 'Gemini').trim();
  const endpointUrl = String(aiSettings.endpointUrl || '').trim();
  const keyHash = hashSecret(aiSettings.apiKey || '');
  const now = Date.now();
  const availableModels = Array.isArray(discoveryPayload.availableModels) ? discoveryPayload.availableModels : [];
  const ollamaTiers = discoveryPayload.ollamaTiers || null;
  const newSelected =
    discoveryPayload.selectedTiers ||
    buildRawSelectedTiers(provider, availableModels, ollamaTiers, aiSettings.model);

  const prevSelected = existing?.selectedTiers || null;
  const sameProvider =
    existing &&
    String(existing.provider || '') === provider &&
    String(existing.endpointUrl || '') === endpointUrl &&
    String(existing.keyHash || '') === keyHash;

  const changed = Boolean(
    !sameProvider ||
    !prevSelected ||
    prevSelected.lite !== newSelected.lite ||
    prevSelected.flash !== newSelected.flash ||
    prevSelected.reasoning !== newSelected.reasoning
  );

  const catalog = {
    provider,
    endpointUrl,
    keyHash,
    fetchedAt: now,
    nextRefreshAt: now + DISCOVERY_TTL_MS,
    availableModels,
    ollamaTiers,
    selectedTiers: newSelected
  };

  return { catalog, changed, updated: true };
}

function getOllamaTagsUrl(endpointUrl = '') {
  const raw = String(endpointUrl || '').trim();
  if (!raw) return 'http://localhost:11434/api/tags';
  try {
    const parsed = new URL(raw);
    return `${parsed.origin}/api/tags`;
  } catch {
    return raw.replace(/\/api\/(generate|chat)\/?$/i, '/api/tags');
  }
}

/**
 * Queries the provider's live `/models` (or Ollama `/api/tags`) endpoint using the user's API key/endpoint,
 * caches the pre-decided tier selections for 15 days, and resolves active models for all 3 tiers.
 */
export async function discoverProviderModels(aiSettings = {}, { forceRefresh = false } = {}) {
  const provider = String(aiSettings.provider || 'Gemini').trim();
  const apiKey = String(aiSettings.apiKey || '').trim();
  const endpointUrl = String(aiSettings.endpointUrl || '').trim();
  const tierPreference = String(aiSettings.tierPreference || 'balanced').trim();
  const cacheKey = getCacheKey(aiSettings);

  if (forceRefresh) {
    clearProviderCooldowns(provider);
  } else {
    hydrateDiscoveryCacheFromSettings(aiSettings);
    const cached = discoveryCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < DISCOVERY_TTL_MS) {
      const resolvedTiers = buildResolvedTierSummary(
        provider,
        tierPreference,
        cached.availableModels,
        cached.ollamaTiers,
        aiSettings.model,
        cached.selectedTiers
      );
      return {
        ...cached.payload,
        source: cached.payload?.source === 'persisted' ? 'persisted' : 'cache',
        fetchedAt: cached.fetchedAt || cached.ts,
        nextRefreshAt: cached.nextRefreshAt || (cached.ts + DISCOVERY_TTL_MS),
        selectedTiers: cached.selectedTiers || buildRawSelectedTiers(provider, cached.availableModels, cached.ollamaTiers, aiSettings.model),
        ollamaTiers: cached.ollamaTiers || null,
        resolvedTiers
      };
    }
  }

  let availableModels = [];
  let ollamaTiers = null;
  let ok = false;
  let error = null;

  try {
    const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined;

    if (provider === 'Gemini') {
      if (!apiKey) throw new Error('Gemini API key is required.');
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
        headers: { 'x-goog-api-key': apiKey },
        signal
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Gemini model discovery returned HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`);
      }
      const data = await res.json();
      availableModels = (Array.isArray(data?.models) ? data.models : [])
        .filter((m) => !Array.isArray(m.supportedGenerationMethods) || m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, '').trim())
        .filter(Boolean);
      ok = true;
    } else if (provider === 'OpenAI') {
      if (!apiKey) throw new Error('OpenAI API key is required.');
      const baseOrigin = endpointUrl ? endpointUrl.replace(/\/v1\/chat\/completions\/?$/i, '').replace(/\/$/, '') : 'https://api.openai.com';
      const modelsUrl = baseOrigin.endsWith('/v1') ? `${baseOrigin}/models` : `${baseOrigin}/v1/models`;
      const res = await fetch(modelsUrl, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`OpenAI model discovery returned HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`);
      }
      const data = await res.json();
      availableModels = (Array.isArray(data?.data) ? data.data : [])
        .map((m) => String(m.id || '').trim())
        .filter(Boolean);
      ok = true;
    } else if (provider === 'Claude') {
      if (!apiKey) throw new Error('Claude API key is required.');
      const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        signal
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Claude model discovery returned HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`);
      }
      const data = await res.json();
      availableModels = (Array.isArray(data?.data) ? data.data : [])
        .map((m) => String(m.id || '').trim())
        .filter(Boolean);
      ok = true;
    } else {
      const tagsUrl = getOllamaTagsUrl(endpointUrl);
      const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
      const res = await fetch(tagsUrl, { headers, signal });
      if (!res.ok) {
        throw new Error(`Local model discovery (${tagsUrl}) returned HTTP ${res.status}`);
      }
      const data = await res.json();
      const rawModels = Array.isArray(data?.models) ? data.models : Array.isArray(data?.data) ? data.data : [];
      ollamaTiers = resolveOllamaTiersFromModels(rawModels, aiSettings.model);
      availableModels = ollamaTiers.installedModels.map((m) => m.name);
      ok = true;
    }
  } catch (err) {
    error = err?.message || 'Could not query provider model list';
  }

  const now = Date.now();
  const selectedTiers = buildRawSelectedTiers(provider, availableModels, ollamaTiers, aiSettings.model);
  const resolvedTiers = buildResolvedTierSummary(provider, tierPreference, availableModels, ollamaTiers, aiSettings.model, selectedTiers);
  const rankedChat =
    provider === 'Ollama' || provider === 'Local AI'
      ? availableModels
      : (() => {
          const r = rankDiscoveredModelsByTier(provider, availableModels);
          return Array.from(new Set([...r.reasoning, ...r.flash, ...r.lite])).slice(0, 40);
        })();

  const payload = {
    ok,
    provider,
    availableModelsCount: availableModels.length,
    availableModels: rankedChat,
    installedModels: ollamaTiers?.installedModels || [],
    ollamaTiers: ollamaTiers || null,
    selectedTiers,
    resolvedTiers,
    fetchedAt: ok ? now : null,
    nextRefreshAt: ok ? now + DISCOVERY_TTL_MS : null,
    source: ok ? 'live' : 'static',
    error
  };

  if (ok) {
    discoveryCache.set(cacheKey, {
      ts: now,
      fetchedAt: now,
      nextRefreshAt: now + DISCOVERY_TTL_MS,
      availableModels,
      ollamaTiers,
      selectedTiers,
      payload
    });
  }

  return payload;
}

function buildResolvedTierSummary(
  provider,
  tierPreference,
  availableModels,
  ollamaTiers,
  fallbackManualModel = '',
  selectedTiers = null
) {
  const liteCands = buildCandidatesFromDiscovery(provider, 'lite', availableModels, ollamaTiers, selectedTiers);
  const flashCands = buildCandidatesFromDiscovery(provider, resolveEffectiveTier('flash', tierPreference), availableModels, ollamaTiers, selectedTiers);
  const reasonCands = buildCandidatesFromDiscovery(provider, resolveEffectiveTier('reasoning', tierPreference), availableModels, ollamaTiers, selectedTiers);
  const fb = String(fallbackManualModel || '').trim() || null;
  return {
    lite: liteCands[0] || fb,
    flash: flashCands[0] || fb,
    reasoning: reasonCands[0] || fb
  };
}

/**
 * Resolves the ordered list of model candidates for a given task tier ('lite' | 'flash' | 'reasoning').
 * Honors the 15-day pre-decided catalog persisted in `aiSettings.discoveredCatalog` with 0ms overhead.
 */
export async function resolveModelCandidatesForTier(
  aiSettings = {},
  requestedTier = 'flash',
  { skipDiscovery = false, forceRefresh = false } = {}
) {
  const provider = String(aiSettings.provider || 'Gemini').trim();
  const mode = resolveEffectiveModelMode(aiSettings);
  const tierPreference = String(aiSettings.tierPreference || 'balanced').trim();
  const primaryPinned = String(aiSettings.model || '').trim();

  if (mode === 'manual') {
    if (requestedTier === 'lite') {
      const fastModel = resolveFastGuardrailModel(aiSettings);
      return {
        mode: 'manual',
        effectiveTier: 'lite',
        candidates: fastModel ? [fastModel] : []
      };
    }
    const fallbackStatic = TIER_PREFERENCE_CHAINS[provider]?.flash?.[0] || 'gemini-3.6-flash';
    return {
      mode: 'manual',
      effectiveTier: requestedTier,
      candidates: [primaryPinned || fallbackStatic]
    };
  }

  // Auto mode: hydrate from SQLite-persisted 15-day catalog first (0 network calls during the 15-day lock-in)
  const effectiveTier = resolveEffectiveTier(requestedTier, tierPreference);
  const cacheKey = getCacheKey(aiSettings);
  if (!forceRefresh) {
    hydrateDiscoveryCacheFromSettings(aiSettings);
  }
  let cached = forceRefresh ? null : discoveryCache.get(cacheKey);
  if (cached && Date.now() - cached.ts >= DISCOVERY_TTL_MS) {
    cached = null;
  }
  if (!cached && !skipDiscovery) {
    await discoverProviderModels(aiSettings, { forceRefresh });
    cached = discoveryCache.get(cacheKey);
  }

  let candidates = buildCandidatesFromDiscovery(
    provider,
    effectiveTier,
    cached?.availableModels || [],
    cached?.ollamaTiers || null,
    cached?.selectedTiers || null
  );

  if (candidates.length === 0 && primaryPinned) {
    candidates = [primaryPinned];
  }

  // Avoid redundant Stage 2 'lite' double-call ONLY if Ollama truly has <= 1 local chat model installed
  if (
    requestedTier === 'lite' &&
    (provider === 'Ollama' || provider === 'Local AI') &&
    Array.isArray(cached?.ollamaTiers?.installedModels) &&
    cached.ollamaTiers.installedModels.length <= 1
  ) {
    return {
      mode: 'auto',
      effectiveTier: 'lite',
      candidates: []
    };
  }

  return {
    mode: 'auto',
    effectiveTier,
    candidates
  };
}

/**
 * Returns static preview tiers synchronously for the frontend Settings UI before live discovery runs.
 */
export function getStaticTierPreview(provider = 'Gemini', tierPreference = 'balanced', fallbackModel = '') {
  return buildResolvedTierSummary(provider, tierPreference, [], null, fallbackModel);
}
