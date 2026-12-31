/**
 * Backend payload normalizers for Trip Email Summary & Expense Settlement endpoints (v8.3.1).
 *
 * Accepts canonical snake_case fields from v8.3.1+ clients while safely normalizing
 * legacy camelCase payloads for seamless backward compatibility.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const TRAVELBUFF_WEBSITE_URL = 'https://travelbuff.app';

export function escapeEmailLayoutHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugifyEmailTripName(text) {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[\s\W_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Validate an instance URL (http/https only) and detect local/private network hosts
 * so external-facing emails never leak localhost or private LAN addresses.
 */
export function parseSafeInstanceUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_) {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) return null;

  const isPrivateOrLocal =
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '::1' ||
    hostname === '0.0.0.0' ||
    hostname.startsWith('127.') ||
    hostname.startsWith('10.') ||
    hostname.startsWith('192.168.') ||
    hostname.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.lan') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home') ||
    hostname.endsWith('.arpa') ||
    !hostname.includes('.');

  const cleanHref = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  return {
    href: cleanHref,
    host: parsed.host,
    hostname,
    isPrivateOrLocal
  };
}

const EMAIL_DARK_MODE_CSS = `
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }
    @media (prefers-color-scheme: dark) {
      .tb-email-bg, body.tb-email-bg { background-color: #0b1120 !important; color: #e2e8f0 !important; }
      .tb-email-card { background-color: #162033 !important; border-color: #2d3c55 !important; }
      .tb-email-header { background-color: #162033 !important; border-bottom-color: #2d3c55 !important; }
      .tb-email-eyebrow { color: #a5b4fc !important; }
      .tb-email-title { color: #f8fafc !important; }
      .tb-email-subtitle { color: #cbd5e1 !important; }
      .tb-email-body { background-color: #162033 !important; color: #e2e8f0 !important; }
      .tb-email-section { background-color: #0f172a !important; border-color: #2d3c55 !important; color: #e2e8f0 !important; }
      .tb-email-heading { color: #f8fafc !important; }
      .tb-email-subheading { color: #f1f5f9 !important; }
      .tb-email-text { color: #e2e8f0 !important; }
      .tb-email-strong { color: #f8fafc !important; }
      .tb-email-muted { color: #94a3b8 !important; }
      .tb-email-link { color: #93c5fd !important; }
      .tb-email-pos { color: #34d399 !important; }
      .tb-email-neg { color: #f87171 !important; }
      .tb-email-code-inline { background-color: #1e293b !important; color: #f8fafc !important; }
      .tb-email-code-box { background-color: #1e293b !important; border-color: #6366f1 !important; color: #e0e7ff !important; }
      .tb-email-table-head { background-color: #1e293b !important; border-bottom-color: #334155 !important; }
      .tb-email-table-th { color: #cbd5e1 !important; }
      .tb-email-row-border { border-bottom-color: #25334a !important; }
      .tb-email-settlement-box { background-color: #064e3b !important; border-color: #10b981 !important; color: #ecfdf5 !important; }
      .tb-email-settlement-title { color: #6ee7b7 !important; }
      .tb-email-settlement-item { color: #ecfdf5 !important; }
      .tb-email-settled-box { background-color: #1e293b !important; border-color: #334155 !important; color: #cbd5e1 !important; }
      .tb-email-live-btn { background-color: #1e3a8a !important; border-color: #3b82f6 !important; color: #dbeafe !important; }
      .tb-email-live-btn-text { color: #dbeafe !important; }
      .tb-email-footer { background-color: #0f172a !important; border-top-color: #2d3c55 !important; color: #94a3b8 !important; }
      .tb-email-footer-link { color: #a5b4fc !important; }
      .tb-email-footer-sub { color: #cbd5e1 !important; }
    }
    [data-ogsc] .tb-email-bg, [data-ogsb] .tb-email-bg { background-color: #0b1120 !important; color: #e2e8f0 !important; }
    [data-ogsc] .tb-email-card, [data-ogsb] .tb-email-card,
    [data-ogsc] .tb-email-header, [data-ogsb] .tb-email-header,
    [data-ogsc] .tb-email-body, [data-ogsb] .tb-email-body { background-color: #162033 !important; border-color: #2d3c55 !important; }
    [data-ogsc] .tb-email-section, [data-ogsb] .tb-email-section,
    [data-ogsc] .tb-email-footer, [data-ogsb] .tb-email-footer { background-color: #0f172a !important; border-color: #2d3c55 !important; color: #e2e8f0 !important; }
    [data-ogsc] .tb-email-eyebrow { color: #a5b4fc !important; }
    [data-ogsc] .tb-email-title, [data-ogsc] .tb-email-heading, [data-ogsc] .tb-email-subheading, [data-ogsc] .tb-email-strong { color: #f8fafc !important; }
    [data-ogsc] .tb-email-text { color: #e2e8f0 !important; }
    [data-ogsc] .tb-email-subtitle, [data-ogsc] .tb-email-muted { color: #94a3b8 !important; }
    [data-ogsc] .tb-email-link { color: #93c5fd !important; }
    [data-ogsc] .tb-email-pos { color: #34d399 !important; }
    [data-ogsc] .tb-email-neg { color: #f87171 !important; }
    [data-ogsc] .tb-email-code-inline { background-color: #1e293b !important; color: #f8fafc !important; }
    [data-ogsc] .tb-email-code-box { background-color: #1e293b !important; border-color: #6366f1 !important; color: #e0e7ff !important; }
    [data-ogsc] .tb-email-table-head, [data-ogsb] .tb-email-table-head { background-color: #1e293b !important; }
    [data-ogsc] .tb-email-table-th { color: #cbd5e1 !important; }
    [data-ogsc] .tb-email-settlement-box, [data-ogsb] .tb-email-settlement-box { background-color: #064e3b !important; border-color: #10b981 !important; color: #ecfdf5 !important; }
    [data-ogsc] .tb-email-settlement-title { color: #6ee7b7 !important; }
    [data-ogsc] .tb-email-settlement-item { color: #ecfdf5 !important; }
    [data-ogsc] .tb-email-settled-box, [data-ogsb] .tb-email-settled-box { background-color: #1e293b !important; border-color: #334155 !important; color: #cbd5e1 !important; }
    [data-ogsc] .tb-email-live-btn, [data-ogsb] .tb-email-live-btn { background-color: #1e3a8a !important; border-color: #3b82f6 !important; color: #dbeafe !important; }
    [data-ogsc] .tb-email-live-btn-text { color: #dbeafe !important; }
    [data-ogsc] .tb-email-footer-link { color: #a5b4fc !important; }
    [data-ogsc] .tb-email-footer-sub { color: #cbd5e1 !important; }
`;

/**
 * Audience-aware 2-Layer Cross-Client HTML email wrapper (Option A + Light/Dark resilience, v8.3.1):
 * - Layer 1: Complete `@media (prefers-color-scheme: dark)` + Outlook `[data-ogsc]`/`[data-ogsb]` CSS rules
 *   so Apple Mail, iOS Mail, Outlook, Thunderbird, and Fastmail render cohesive dark-mode contrast.
 * - Layer 2: Uses off-white `#fafbfc` (never bare `#ffffff`) on card/header/body surfaces with `#eef2f7`
 *   canvas, `#f3f6fa` section cards, explicit inline ink colors, and zero CSS `linear-gradient(...)` behind
 *   text so mail clients that strip `<style>` and only invert bare `#ffffff` stay uniformly legible.
 * - audience='external' (Trip Details, Settlement): Primary CTA is "Download TravelBuff" -> https://travelbuff.app.
 *   Originating instance links (footer + active public share itinerary link) appear only for routable public domains.
 * - audience='internal' (Credentials, Password Reset, Trip Shared/Left, Reminders, SMTP Test): Primary CTA is
 *   "Open My TravelBuff" pointing directly to the user's instance (with deep-link support) + Download link in footer.
 */
export function wrapEmailLayout(title, subtitle, bodyHtml, optionsOrAppUrl = {}) {
  const opts =
    typeof optionsOrAppUrl === 'string'
      ? { audience: 'internal', instanceUrl: optionsOrAppUrl }
      : (optionsOrAppUrl && typeof optionsOrAppUrl === 'object' ? optionsOrAppUrl : {});

  const audience = opts.audience === 'external' ? 'external' : 'internal';
  const instance = parseSafeInstanceUrl(opts.instanceUrl || opts.appUrl || '');
  const cleanDeepLink = String(opts.deepLinkPath || '').trim().replace(/^\/+/, '');
  const publicShareToken = String(opts.publicShareToken || '').trim();

  const renderPrimaryButton = (href, label) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;border-collapse:separate;">
       <tr>
         <td align="center" bgcolor="#4f46e5" style="background-color:#4f46e5;border-radius:10px;">
           <a href="${href}" style="display:inline-block;padding:12px 24px;background-color:#4f46e5;border:1px solid #4338ca;border-radius:10px;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;line-height:1.2;"><span style="color:#ffffff;">${label}</span></a>
         </td>
       </tr>
     </table>`;

  let ctaBlockHtml = '';
  let footerHtml = '';

  if (audience === 'external') {
    const showPublicInstance = Boolean(instance && !instance.isPrivateOrLocal);
    const liveItineraryHtml =
      showPublicInstance && publicShareToken
        ? `<div style="margin-bottom:14px;text-align:center;">
             <a class="tb-email-live-btn" href="${escapeEmailLayoutHtml(`${instance.href}/#/share/${encodeURIComponent(publicShareToken)}`)}" style="display:inline-block;padding:9px 18px;background-color:#eff6ff;border:1px solid #93c5fd;color:#1d4ed8;text-decoration:none;border-radius:8px;font-weight:600;font-size:13px;"><span class="tb-email-live-btn-text" style="color:#1d4ed8;">🌐 View Live Interactive Itinerary ↗</span></a>
           </div>`
        : '';

    ctaBlockHtml = `<div style="margin-top:26px;text-align:center;">
         ${liveItineraryHtml}
         ${renderPrimaryButton(TRAVELBUFF_WEBSITE_URL, 'Download TravelBuff')}
         <div class="tb-email-muted" style="margin-top:8px;font-size:12px;color:#64748b;">Plan trips offline-first with your own self-hosted TravelBuff</div>
       </div>`;

    footerHtml = showPublicInstance
      ? `Sent from <a class="tb-email-footer-link" href="${escapeEmailLayoutHtml(instance.href)}" style="color:#4f46e5;text-decoration:none;font-weight:600;">${escapeEmailLayoutHtml(instance.host)}</a> &middot; <a class="tb-email-footer-sub" href="${escapeEmailLayoutHtml(instance.href)}" style="color:#475569;text-decoration:underline;">Open instance ↗</a>`
      : 'Sent by a self-hosted TravelBuff instance';
  } else {
    if (instance) {
      const targetHref = cleanDeepLink ? `${instance.href}/${cleanDeepLink}` : instance.href;
      ctaBlockHtml = `<div style="margin-top:26px;text-align:center;">
           ${renderPrimaryButton(escapeEmailLayoutHtml(targetHref), 'Open My TravelBuff')}
         </div>`;
    }
    footerHtml = `Sent by your self-hosted TravelBuff instance &middot; <a class="tb-email-footer-link" href="${TRAVELBUFF_WEBSITE_URL}" style="color:#4f46e5;text-decoration:none;font-weight:600;">Download TravelBuff</a>`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <style>${EMAIL_DARK_MODE_CSS}</style>
</head>
<body class="tb-email-bg" style="margin:0;padding:0;background-color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table class="tb-email-bg" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef2f7" style="width:100%;background-color:#eef2f7;margin:0;padding:0;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table class="tb-email-card" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fafbfc" style="width:100%;max-width:640px;background-color:#fafbfc;border:1px solid #cbd5e1;border-radius:14px;overflow:hidden;border-collapse:separate;">
          <tr>
            <td bgcolor="#4f46e5" style="height:4px;line-height:4px;font-size:4px;background-color:#4f46e5;">&nbsp;</td>
          </tr>
          <tr>
            <td class="tb-email-header" bgcolor="#fafbfc" style="padding:22px 28px 18px 28px;background-color:#fafbfc;border-bottom:1px solid #e2e8f0;text-align:left;">
              <div class="tb-email-eyebrow" style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#4f46e5;margin:0 0 6px 0;">✈️ TRAVELBUFF</div>
              <h1 class="tb-email-title" style="margin:0;font-size:22px;font-weight:800;line-height:1.28;color:#0f172a;">${escapeEmailLayoutHtml(title)}</h1>
              ${subtitle ? `<p class="tb-email-subtitle" style="margin:6px 0 0 0;font-size:14px;line-height:1.45;color:#475569;">${escapeEmailLayoutHtml(subtitle)}</p>` : ''}
            </td>
          </tr>
          <tr>
            <td class="tb-email-body" bgcolor="#fafbfc" style="padding:24px 28px;background-color:#fafbfc;color:#1e293b;font-size:14px;line-height:1.6;text-align:left;">
              ${bodyHtml}
              ${ctaBlockHtml}
            </td>
          </tr>
          <tr>
            <td class="tb-email-footer" bgcolor="#f3f6fa" style="padding:16px 28px;background-color:#f3f6fa;border-top:1px solid #dbe3ee;font-size:12px;color:#64748b;text-align:center;">
              ${footerHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function parseEmailRecipientList(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(/[,;]+/);
  const seen = new Set();
  const cleaned = [];
  for (const entry of list) {
    const trimmed = String(entry ?? '').trim();
    if (!trimmed || !EMAIL_REGEX.test(trimmed)) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned;
}

/**
 * Normalize POST /api/trips/:id/email-summary request body.
 * Canonical: { to_emails, date_range, sections_html }
 * Legacy fallback: { toEmail, toEmails, tripDates, sectionsHtml }
 */
export function normalizeEmailSummaryPayload(body = {}) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const rawRecipients = safeBody.to_emails ?? safeBody.toEmails ?? safeBody.toEmail ?? '';
  const toEmails = parseEmailRecipientList(rawRecipients);

  const rawHtml = safeBody.sections_html ?? safeBody.sectionsHtml ?? '';
  const sectionsHtml = typeof rawHtml === 'string' ? rawHtml.trim() : '';

  const rawDateRange = safeBody.date_range ?? safeBody.tripDates ?? safeBody.dateRange ?? '';
  const dateRange = typeof rawDateRange === 'string' ? rawDateRange.trim() : '';

  if (toEmails.length === 0 || !sectionsHtml) {
    return {
      ok: false,
      error:
        toEmails.length === 0 && !sectionsHtml
          ? 'Recipient email(s) and selected trip sections are required.'
          : toEmails.length === 0
            ? 'Please provide at least one valid recipient email address.'
            : 'Please select at least one trip section to email.',
      payload: null
    };
  }

  return {
    ok: true,
    error: null,
    payload: {
      to_emails: toEmails,
      date_range: dateRange,
      sections_html: sectionsHtml
    }
  };
}

/**
 * Normalize POST /api/trips/:id/email-settlement request body.
 * Canonical: { to_emails, currency, total_spent, member_balances, settlements: [{ from, to, amount, note }] }
 * Legacy fallback: { toEmails, toEmail, baseCurrency, totalSpend, memberBalances, settlements: [{ fromName, toName, amount, breakdownNote }] }
 */
export function normalizeEmailSettlementPayload(body = {}) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const rawRecipients = safeBody.to_emails ?? safeBody.toEmails ?? safeBody.toEmail ?? '';
  const toEmails = parseEmailRecipientList(rawRecipients);

  const currency = String(safeBody.currency ?? safeBody.baseCurrency ?? 'USD').trim() || 'USD';
  const rawTotal = safeBody.total_spent ?? safeBody.totalSpend ?? 0;
  const totalSpent = Number.isFinite(Number(rawTotal)) ? Number(rawTotal) : 0;

  const rawBalances = Array.isArray(safeBody.member_balances)
    ? safeBody.member_balances
    : Array.isArray(safeBody.memberBalances)
      ? safeBody.memberBalances
      : [];

  const memberBalances = rawBalances.map((m) => ({
    name: String(m?.name ?? m?.shortName ?? 'Member'),
    paid: Number.isFinite(Number(m?.paid ?? m?.totalPaid)) ? Number(m?.paid ?? m?.totalPaid) : 0,
    share: Number.isFinite(Number(m?.share ?? m?.fairShare)) ? Number(m?.share ?? m?.fairShare) : 0,
    net: Number.isFinite(Number(m?.net ?? m?.netBalance)) ? Number(m?.net ?? m?.netBalance) : 0
  }));

  const rawSettlements = Array.isArray(safeBody.settlements) ? safeBody.settlements : [];
  const settlements = rawSettlements
    .map((s) => ({
      from: String(s?.from ?? s?.fromFullName ?? s?.fromName ?? '').trim(),
      to: String(s?.to ?? s?.toFullName ?? s?.toName ?? '').trim(),
      amount: Number.isFinite(Number(s?.amount)) ? Number(s.amount) : 0,
      note: String(s?.note ?? s?.breakdownNote ?? '').trim()
    }))
    .filter((s) => s.from && s.to);

  return {
    ok: true,
    error: null,
    payload: {
      to_emails: toEmails,
      currency,
      total_spent: totalSpent,
      member_balances: memberBalances,
      settlements
    }
  };
}
