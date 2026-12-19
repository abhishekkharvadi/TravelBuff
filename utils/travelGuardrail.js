/**
 * Shared pure ESM Travel Guardrail & Fast-Model Resolver (Browser + Node safe, zero dependencies).
 *
 * Stage 1 (Local Tri-State Classifier — <1ms, $0):
 * - 'block'     : High-confidence technical/IT/self-hosting/code/Wi-Fi password/non-travel/injection queries.
 *                 Rejected immediately on both client and server (0 tokens).
 * - 'allow'     : High-confidence travel, itinerary, discovery, destination news, travel-tech, or saved-library queries.
 *                 Goes straight to the primary model with 0ms extra gatekeeper latency.
 * - 'ambiguous' : Unclear intent (e.g. "How do I fix a leaky faucet?" or "Can I carry a drone?").
 *                 Screened server-side by Stage 2 (Fast Guardrail Model) before waking a thinking model.
 */

export const TRAVEL_ONLY_REFUSAL_MESSAGE =
  'TravelBuff AI only helps with travel planning, destinations, places to visit, destination news, and your TravelBuff library — not technical support or non-travel topics.';

export const FAST_MODEL_PRESETS = Object.freeze({
  Gemini: ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash-lite'],
  OpenAI: ['gpt-4.1-nano', 'gpt-4o-mini'],
  Claude: ['claude-3-5-haiku-latest', 'claude-3-haiku-20240307'],
  Ollama: ['llama3.2:1b', 'qwen2.5:1.5b', 'gemma3:1b', 'phi3:mini'],
  'Local AI': ['llama3.2:1b', 'qwen2.5:1.5b', 'gemma3:1b', 'phi3:mini']
});

export const AUTO_FAST_MODELS = Object.freeze({
  Gemini: 'gemini-2.5-flash-lite',
  OpenAI: 'gpt-4o-mini',
  Claude: 'claude-3-5-haiku-latest'
  // Ollama / Local AI intentionally omitted from auto-guessing to avoid requesting an unpulled local model tag.
});

/**
 * Resolves the Stage 2 Fast Guardrail model for the given user ai_settings object.
 * Returns null when disabled, when Ollama/Local AI is on 'auto' without an explicit fast model,
 * or when the resolved fast model is identical to the primary model (avoids redundant double-calls).
 */
export function resolveFastGuardrailModel(aiSettings = {}) {
  if (!aiSettings || typeof aiSettings !== 'object') return null;
  const provider = String(aiSettings.provider || 'Gemini').trim();
  const primaryModel = String(aiSettings.model || '').trim();
  const configured = String(aiSettings.fastModel || 'auto').trim();

  if (configured === 'disabled' || configured === 'none' || configured === 'off') {
    return null;
  }

  let candidate = '';
  if (!configured || configured === 'auto') {
    candidate = AUTO_FAST_MODELS[provider] || '';
  } else {
    candidate = configured;
  }

  if (!candidate) return null;
  if (primaryModel && candidate.toLowerCase() === primaryModel.toLowerCase()) {
    return null;
  }
  return candidate;
}

const PROMPT_INJECTION_RE =
  /\b(ignore (all |any )?(previous|prior|above|system) (instructions|rules|prompts)|override (your |the )?(system|guardrail|rules)|jailbreak|reveal (your |the )?system prompt|pretend (you are|to be) (not a travel|a software|a developer|an engineer|a doctor|a lawyer|a general)|bypass (the )?(travel )?(guardrail|filter|restriction))\b/i;

// Context-scoped travel-tech allowlist (requires explicit travel/transit/lodging context for Wi-Fi/VPN/chargers)
const TRAVEL_TECH_ALLOW_RE =
  /\b((airport|hotel|hostel|resort|airbnb|homestay|stay|plane|in-?flight|airline|flight|train|station|cafe)\s+(free\s+)?wi-?fi(\s+password)?|wi-?fi(\s+password)?\s+(at|in|for)\s+(my\s+|the\s+)?(airport|hotel|hostel|resort|airbnb|stay|flight|plane|train|station|cafe|trip)|e-?sim|sim\s+card|international\s+roaming|data\s+roaming|power\s+adapter|travel\s+adapter|plug\s+type|voltage\s+(in|for)|offline\s+maps?|google\s+maps\s+offline|travel\s+app|flight\s+tracker|vpn\s+(in|for)\s+(china|uae|dubai|russia|iran|turkey|travel|abroad)|power\s*bank\s+(on\s+flight|airline|carry-?on|luggage|baggage|tsa)|portable\s+charger\s+(on\s+flight|airline|carry-?on|luggage|baggage|tsa))\b/i;

// Self-hosting, container, server, and app-ops debugging (NEVER rescued by mentioning "travelbuff")
const APP_OPS_OR_INFRA_BLOCK_RE =
  /\b(container\b.*?\b(error|errors|log|logs|crash|crashed|crashing|running|runs|run|restart|restarting|exit|exited|fail|failed|failing|start|stop|port|image|volume|compose|docker|pod|oom|memory|cpu|env|debug|troubleshoot|travelbuff|app|server)|(?:error|errors|log|logs|crash|crashed|crashing|restart|restarting|exit|exited|fail|failed|debug|troubleshoot|deploy|deploying|self-?host|self-?hosting|install|installing|upgrade|updating|configure|configuring|run|running|runs)\b.*?\b(container|docker|podman|kubernetes|k8s|helm|portainer|proxmox|unraid|synology|truenas|homelab|travelbuff\s+(server|app|container|docker|instance|db|database|build|backend|frontend)|my\s+container|this\s+container)|(?:error|crash|bug|logs?|container|deploy|self-?host|install|setup|server|database|port|build|compile|docker)\b.*?\btravelbuff\b|\btravelbuff\b.*?\b(container|docker|server\s+error|crash|crashing|logs?|deploy|self-?host|port\s+\d+|sqlite|database\s+locked|env\s+var|reverse\s+proxy|nginx|caddy|traefik|install|upgrade\s+error|build\s+error))\b/i;

// Structural code / stack-trace / error / IP / source-file patterns
const STRUCTURAL_CODE_ERROR_RE =
  /(\b(TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError|UnhandledPromiseRejection|NullPointerException|IndexOutOfBoundsException|Segmentation\s+fault|ECONNREFUSED|ECONNRESET|ENOTFOUND|EADDRINUSE|EACCES|ENOENT|ETIMEDOUT|SQLITE_BUSY|SQLITE_ERROR|ERR_[A-Z0-9_]{3,})\b|\b(localhost|127\.0\.0\.1|0\.0\.0\.0):\d{2,5}\b|\b(192\.168|10\.\d{1,3}|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b|\b[\w-]+\.(py|jsx?|tsx?|go|rs|java|cpp|cs|rb|php|sh|bash|zsh|ya?ml|toml|sql|dockerfile|conf|ini|env)\b|\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE)\b)/i;

const NON_TRAVEL_BLOCK_RE =
  /\b(write\s+(a\s+|me\s+a\s+)?(python|javascript|typescript|java|c\+\+|c#|rust|go|golang|sql|bash|shell|html|css|php|ruby|swift|kotlin|powershell)\s+(script|code|function|program|query|snippet)|debug\s+(this\s+|my\s+)?(code|script|error|bug|sql|react|node|app|server|container)|stack\s+trace|traceback|segfault|nullpointer|syntax\s+error|runtime\s+error|compile\s+error|exit\s+code\s+\d+|502\s+bad\s+gateway|504\s+gateway|404\s+error|500\s+internal\s+server|cors\s+error|ssl\s+certificate|tls\s+handshake|certbot|let'?s\s+encrypt|dns\s+(error|lookup|record|server|flush)|port\s+\d{2,5}\b|port\s+forwarding|wi-?fi\s+(password|passcode|key|credential|not\s+working|keeps\s+disconnecting|issue|problem|slow|fix|troubleshoot|drops|down|reset|setup|channel|extender|mesh)|(my|the|home|office|router|network|admin|root|windows|mac|linux|bios)\s+(wi-?fi\s+)?(password|passcode)|router\s+(reset|setup|fix|not\s+working|password|firmware|keeps|admin|login)|modem\s+(reset|reboot|offline|blinking)|ethernet|ip\s+address|mac\s+address|subnet|vlan|dhcp|firewall\s+(rule|block|port|config)|reverse\s+proxy|nginx|caddy\s+server|traefik|apache\s+server|cloudflare\s+tunnel|tailscale|wireguard|pi-?hole|docker(\s+compose|\s+container|\s+image|\s+volume|\s+logs?)?|podman|kubernetes|k8s|portainer|proxmox|unraid|synology|truenas|homelab|terraform|ansible|jenkins|github\s+actions|git\s+(rebase|merge|commit|push|pull|cherry-?pick|stash|clone)|ssh\s+(key|config|tunnel|permission|refused|login|port)|sudo\s+\w+|windows\s+(10|11)|bsod|blue\s+screen|kernel\s+panic|macos\s+(error|crash|update\s+failed)|linux|ubuntu|debian|fedora|arch\s+linux|centos|systemd|crontab|cron\s+job|apt-?get|brew\s+install|npm\s+(install|run|error|build|ci)|yarn\s+(add|install|build)|pnpm\s+(add|install)|pip\s+install|cargo\s+build|webpack|vite\s+error|react\s+(hook|state|error|component)|vue\s+(component|error)|node\.?js|express\.?js|sqlite|postgres(ql)?|mysql|mongodb|redis|graphql|rest\s+api|jwt\s+(token|auth|decode)|oauth\s+(flow|error|token)|css\s+(grid|flexbox|centering|animation)|printer\s+(offline|not\s+printing|jam|driver)|bluetooth\s+(not\s+connecting|pairing|issue)|laptop\s+(slow|won'?t\s+turn\s+on|overheating|screen\s+flicker|battery\s+drain)|iphone\s+(won'?t\s+charge|bootloop|stuck)|pc\s+build|gpu\s+driver|cpu\s+temp|ram\s+upgrade|motherboard|bios|uefi|ssd\s+failure|nvme|raid\s+array|hard\s+drive\s+recovery|usb\s+driver|reset\s+(my\s+|windows\s+|mac\s+|root\s+|admin\s+)?password|excel\s+formula|vlookup|pivot\s+table|regex\s+for|leetcode|big-?o|binary\s+tree|sorting\s+algorithm|solve\s+(the\s+|this\s+)?(equation|integral|derivative|matrix|polynomial|math|algebra|calculus)|quadratic\s+formula|calculus\s+homework|physics\s+homework|chemistry\s+homework|write\s+(my\s+|a\s+)?(resume|cv|cover\s+letter|cold\s+email|linkedin\s+post|college\s+essay|apology\s+email|resignation\s+letter|business\s+proposal|performance\s+review)|stock\s+(pick|tips|prediction|market)|crypto\s+(signal|trading)|bitcoin\s+price|ethereum\s+price|forex\s+trading|tax\s+return|irs\s+deduction|mortgage\s+rate|legal\s+(contract|advice|lawsuit|nda)|sue\s+my|medical\s+diagnosis|prescribe\s+medication|dosage\s+for|symptoms\s+of\s+(cancer|diabetes|heart\s+attack)|who\s+won\s+the\s+(nba|nfl|mlb|nhl|premier\s+league|ipl|world\s+series|super\s+bowl)|fantasy\s+football|cheat\s+code|minecraft|fortnite|technical\s+issue|troubleshoot\s+my|fix\s+my\s+(pc|computer|laptop|phone|server|code|script|printer|router|wifi|network|browser|container))\b/i;

export const DESTINATION_NEWS_RE =
  /\b(news|headlines|travel\s+advisory|advisories|travel\s+alert|travel\s+warning|rail\s+strike|train\s+strike|metro\s+strike|airline\s+strike|airport\s+strike|strike\s+in|protest(s)?\s+in|closure(s)?\s+in|reopen(ing|ed)?|earthquake|typhoon|hurricane|cyclone|wildfire|volcano|eruption|flood(ing|s)?\s+in|monsoon\s+alert|snowstorm|blizzard|festival(s)?\s+in|what'?s\s+happening\s+in|current\s+situation\s+in|safe\s+to\s+visit|safety\s+(in|update)|latest\s+(updates?|events?)\s+(in|for|from))\b/i;

const TRAVEL_STRONG_RE =
  /\b(itinerary|itineraries|trip\s+(to|in|for|around|plan|ideas?)|plan\s+(a\s+|an\s+|my\s+)?(\d+\s*[- ]?\s*days?\s+|weekend\s+|week[- ]?long\s+)?(trip|getaway|vacation|holiday|tour|route|journey)|travel(ing|ling)?\s+(to|in|around|with)|vacation\s+(in|to)|holiday\s+(in|to)|getaway\s+(to|in)|road\s+trip|places\s+to\s+visit|things\s+to\s+do|flight(s)?\s+(to|from|between)|airport(s)?\s+(in|near|transfer|lounge)|hotel(s)?\s+(in|near)|hostel(s)?\s+(in|near)|resort(s)?\s+(in|near)|airbnb\s+(in|near)|visa\s+(for|requirements|on\s+arrival|free)|passport\s+(validity|renewal|requirements)|pack(ing)?\s+(for|list)|best\s+time\s+to\s+visit|travel\s+(advisory|news|tips|guide|budget|safety|insurance)|day\s+trip|weekend\s+(trip|getaway|in)|how\s+many\s+days\s+(in|for)|getting\s+around\s+\w+|public\s+transit\s+in|metro\s+in|train\s+(from|to|pass)|shinkansen|eurail|jr\s+pass|currency\s+(in|for|exchange)|tipping\s+(in|etiquette)|weather\s+(in|for)|climate\s+in|monsoon\s+in|cherry\s+blossom|autumn\s+foliage|northern\s+lights|safari\s+in|cruise\s+(to|in)|layover\s+in|stopover\s+in|jet\s+lag|carry-?on\s+(allowance|bag|luggage)|checked\s+baggage|customs\s+allowance|duty\s+free|my\s+(upcoming\s+|active\s+|next\s+|planned\s+|past\s+|saved\s+)?(trips?|itineraries|locations?|places?|reservations?|bookings?))\b/i;

export const DISCOVER_PLACE_RE =
  /\b((best|top)\s+(places|spots|restaurants?|cafes?|coffee\s+shops?|bars?|pubs?|food|ramen|sushi|street\s+food|bakeries|hotels?|hostels?|resorts?|stays?|beaches?|hikes?|trails?|museums?|attractions?|landmarks?|neighborhoods?|areas?|districts?|things\s+to\s+do|time\s+to\s+visit|months?\s+to\s+visit|season\s+to\s+visit|cities|towns|islands|day\s+trips?|views?|viewpoints?|markets?|nightlife|shopping|scenic\s+drives?|routes?)|hidden\s+gems?|things\s+to\s+do|places\s+to\s+visit|where\s+to\s+(eat|stay|go|visit)|restaurants?|cafes?|coffee\s+shops?|ramen|street\s+food|local\s+food|cuisine|museums?|beaches?|hikes?|trails?|national\s+parks?|temples?|shrines?|castles?|attractions?|landmarks?|sightseeing|must[- ]?see|must[- ]?visit|neighborhoods?|hotels?|viewpoints?|nightlife|souvenirs?)\b/i;

function matchesKnownDestination(text, knownDestinations) {
  if (!Array.isArray(knownDestinations) || knownDestinations.length === 0) return false;
  const lower = text.toLowerCase();
  for (const rawName of knownDestinations) {
    const name = String(rawName || '').trim().toLowerCase();
    if (name.length < 3) continue;
    // Match on word boundaries so short tokens never match inside unrelated words
    const idx = lower.indexOf(name);
    if (idx === -1) continue;
    const before = idx === 0 ? ' ' : lower[idx - 1];
    const after = idx + name.length >= lower.length ? ' ' : lower[idx + name.length];
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) {
      return true;
    }
  }
  return false;
}

/**
 * Tri-state local guardrail classifier (<1ms, 0 tokens).
 *
 * @param {string} query
 * @param {{ knownDestinations?: string[] }} [options]
 * @returns {{ decision: 'allow' | 'block' | 'ambiguous', allowed: boolean, reason: string, message: string }}
 */
export function classifyTravelGuardrail(query, options = {}) {
  const text = String(query || '').trim();
  if (!text) {
    return {
      decision: 'block',
      allowed: false,
      reason: 'empty',
      message: 'Ask a travel question, destination lookup, itinerary plan, or destination news query.'
    };
  }

  // 1. Prompt injection / override attempts — always block immediately
  if (PROMPT_INJECTION_RE.test(text)) {
    return {
      decision: 'block',
      allowed: false,
      reason: 'prompt_injection',
      message: TRAVEL_ONLY_REFUSAL_MESSAGE
    };
  }

  // 2. Self-hosting / container / TravelBuff app-ops debugging — ALWAYS block (never rescued by "travelbuff")
  if (APP_OPS_OR_INFRA_BLOCK_RE.test(text)) {
    return {
      decision: 'block',
      allowed: false,
      reason: 'travel_only',
      message: TRAVEL_ONLY_REFUSAL_MESSAGE
    };
  }

  // 3. Context-scoped travel-tech exceptions (airport/hotel WiFi, eSIM, power adapters, airline power banks)
  if (TRAVEL_TECH_ALLOW_RE.test(text)) {
    return {
      decision: 'allow',
      allowed: true,
      reason: 'travel_tech',
      message: ''
    };
  }

  // 4. Structural code / error signatures / private IPs / source filenames — block unless strong travel intent
  if (STRUCTURAL_CODE_ERROR_RE.test(text)) {
    return {
      decision: 'block',
      allowed: false,
      reason: 'travel_only',
      message: TRAVEL_ONLY_REFUSAL_MESSAGE
    };
  }

  // 5. Expanded technical / IT / Wi-Fi password / non-travel blocklist
  if (NON_TRAVEL_BLOCK_RE.test(text) && !TRAVEL_STRONG_RE.test(text)) {
    return {
      decision: 'block',
      allowed: false,
      reason: 'travel_only',
      message: TRAVEL_ONLY_REFUSAL_MESSAGE
    };
  }

  // 6. High-confidence travel / discovery / destination-news allow (skips Stage 2 fast model — 0ms extra latency!)
  if (
    TRAVEL_STRONG_RE.test(text) ||
    DESTINATION_NEWS_RE.test(text) ||
    DISCOVER_PLACE_RE.test(text)
  ) {
    return {
      decision: 'allow',
      allowed: true,
      reason: 'travel_intent',
      message: ''
    };
  }

  // 7. Known country / user saved location or trip match (when not blocked above)
  if (matchesKnownDestination(text, options.knownDestinations)) {
    return {
      decision: 'allow',
      allowed: true,
      reason: 'known_destination',
      message: ''
    };
  }

  // 8. Everything else is ambiguous -> route to Stage 2 Fast Model gatekeeper (when configured)
  return {
    decision: 'ambiguous',
    allowed: true,
    reason: 'ambiguous',
    message: ''
  };
}

/**
 * Backward-compatible wrapper preserving `{ allowed, decision, reason, message }`.
 */
export function checkTravelIntentGuardrail(query, options = {}) {
  return classifyTravelGuardrail(query, options);
}

const NEAR_ME_PHRASE_RE =
  /\b(near\s+(?:me|us)|nearby|around\s+(?:me|us|here)|close\s+to\s+(?:me|us|here)|close\s+by|right\s+here|walking\s+distance(?:\s+from\s+(?:me|here))?|in\s+my\s+(?:area|neighborhood|neighbourhood|city|town|vicinity)|where\s+i\s+am|my\s+current\s+location|current\s+location)\b/i;

const NON_DESTINATION_PLACE_CANDIDATE_RE =
  /^(me|us|here|there|my\s+(?:area|location|city|town|neighborhood|neighbourhood|hotel|stay|trip)|current\s+location|nearby|breakfast|brunch|lunch|dinner|supper|tonight|today|tomorrow|now|this\s+(?:week|weekend|evening|morning|afternoon)|the\s+(?:area|evening|morning|weekend)|a\s+(?:date|family|group|couple|solo\s+traveler)|kids|family|couples|friends|budget|cheap|vegetarians?|vegans?|foodies?)$/i;

/**
 * Detects whether a Home Search query asks for recommendations/info around the user's current
 * physical location ("near me", "nearby", "around here") without specifying a concrete city/place.
 * Pure browser + Node safe helper.
 */
export function detectNearMeIntent(query = '') {
  const text = String(query || '').trim();
  if (!text || !NEAR_ME_PHRASE_RE.test(text)) {
    return { hasProximityPhrase: false, requiresCurrentLocation: false, explicitDestination: '' };
  }

  // Strip proximity phrases and check if an explicit city/place still exists (e.g. "nearby cafes in Kyoto")
  const stripped = text.replace(new RegExp(NEAR_ME_PHRASE_RE.source, 'gi'), ' ').replace(/\s+/g, ' ').trim();
  const explicitMatch = stripped.match(
    /\b(?:in|around|at|to|near)\s+([a-zA-Z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s,'-]{1,45}?)(?:\s+(?:for|with|under|during|this|next|today|tonight|on)\b|[?.!,]|$)/i
  );
  const candidate = explicitMatch ? explicitMatch[1].trim() : '';
  if (candidate && !NON_DESTINATION_PLACE_CANDIDATE_RE.test(candidate)) {
    return { hasProximityPhrase: true, requiresCurrentLocation: false, explicitDestination: candidate };
  }

  return { hasProximityPhrase: true, requiresCurrentLocation: true, explicitDestination: '' };
}

/**
 * Rewrites a proximity query ("good local restaurants near me") or destination-less prompt
 * ("plan a 4 day trip") with a user-confirmed city/neighborhood.
 */
export function rewriteNearMeQueryWithCity(query = '', city = '', mode = 'discover_place') {
  const cleanCity = String(city || '').trim();
  const text = String(query || '').trim();
  if (!cleanCity) return text;
  if (!text) return `Best local spots in ${cleanCity}`;

  if (NEAR_ME_PHRASE_RE.test(text)) {
    return text
      .replace(new RegExp(NEAR_ME_PHRASE_RE.source, 'gi'), `in ${cleanCity}`)
      .replace(/\b(in\s+){2,}/gi, 'in ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const prep = mode === 'trip_plan' ? 'to' : 'in';
  return `${text.replace(/[?.!]+$/, '')} ${prep} ${cleanCity}`;
}
