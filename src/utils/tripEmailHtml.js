/**
 * Pure frontend HTML builder, escaping, and canonical snake_case payload helpers
 * for "Print or Email Trip Details" and "Email Expense Settlement" (v8.3.1).
 *
 * Uses solid Light-Card inline styles with explicit text colors on every element
 * so email clients (Zoho, Apple Mail, Gmail, Outlook) preserve crisp legibility.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function escapeEmailHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseRecipientEmails(raw) {
  const parts = Array.isArray(raw)
    ? raw.map((v) => String(v ?? '').trim()).filter(Boolean)
    : String(raw ?? '')
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const seen = new Set();
  const validEmails = [];
  const invalidEmails = [];

  for (const token of parts) {
    const lower = token.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    if (EMAIL_REGEX.test(token)) {
      validEmails.push(token);
    } else {
      invalidEmails.push(token);
    }
  }

  return {
    validEmails,
    invalidEmails,
    normalizedString: validEmails.join(', ')
  };
}

export function parseReservationDetailsForEmail(details) {
  if (!details) return {};
  if (typeof details === 'object' && !Array.isArray(details)) return details;
  if (typeof details === 'string') {
    const trimmed = details.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
      return { notes: String(parsed) };
    } catch (_) {
      return { notes: trimmed };
    }
  }
  return {};
}

const CARD_STYLE =
  'margin-bottom:16px;padding:16px 18px;border:1px solid #dbe3ee;border-radius:10px;background-color:#f3f6fa;color:#1e293b;';
const HEADING_STYLE =
  'margin:0 0 10px 0;font-size:15px;font-weight:700;color:#0f172a;line-height:1.35;';
const SUBHEADING_STYLE =
  'margin:0 0 6px 0;font-size:14px;font-weight:700;color:#1e293b;line-height:1.35;';
const BODY_TEXT_STYLE = 'margin:4px 0;font-size:13.5px;color:#1e293b;line-height:1.55;';
const MUTED_TEXT_STYLE = 'margin:4px 0;font-size:13px;color:#64748b;line-height:1.5;';

/**
 * Build escaped, cross-client Light-Card HTML for all checked sections in the
 * "Print or Email Trip Details" modal.
 */
export function buildTripSummaryEmailHtml({
  trip,
  options = {},
  plannedBudget = 0,
  actualBudget = 0,
  totalGroupBudget = 0,
  baseCurrency = 'USD',
  itineraryDays = [],
  itineraries = [],
  combinedPlaces = [],
  reservations = [],
  tripExpensesList = [],
  expenseSplitSummary = null,
  notesList = [],
  getMemberName = (id) => String(id || 'Me'),
  formatDate = (d) => String(d || '')
}) {
  const {
    budget = false,
    itinerary = false,
    reservations: includeReservations = false,
    expenses = false,
    expenseSplit = false,
    notes = false
  } = options;

  const selectedCount = [budget, itinerary, includeReservations, expenses, notes].filter(Boolean).length;
  if (selectedCount === 0) {
    return {
      ok: false,
      selectedCount: 0,
      html: '',
      error: 'Please select at least one trip section to email.'
    };
  }

  const tripIdStr = trip ? String(trip.id) : '';
  const safeCurrency = escapeEmailHtml(baseCurrency || 'USD');
  const placeById = new Map((combinedPlaces || []).map((p) => [String(p.id), p]));
  const sectionsHtmlParts = [];

  // 1. Budget Spend Tracker
  if (budget) {
    sectionsHtmlParts.push(`
      <div class="tb-email-section" style="${CARD_STYLE}">
        <h3 class="tb-email-heading" style="${HEADING_STYLE}">💰 Budget Spend Tracker</h3>
        <p class="tb-email-text" style="${BODY_TEXT_STYLE}"><strong class="tb-email-strong" style="color:#0f172a;">Planned Budget:</strong> ${Number(plannedBudget || 0).toFixed(2)} ${safeCurrency}</p>
        <p class="tb-email-text" style="${BODY_TEXT_STYLE}"><strong class="tb-email-strong" style="color:#0f172a;">Actual Spend:</strong> ${Number(actualBudget || 0).toFixed(2)} ${safeCurrency} <span class="tb-email-muted" style="color:#475569;">(Total Group: ${Number(totalGroupBudget || 0).toFixed(2)} ${safeCurrency})</span></p>
      </div>
    `);
  }

  // 2. Chronological Daily Itinerary
  if (itinerary) {
    const tripItems = (itineraries || []).filter((i) => String(i.trip_id) === tripIdStr);
    const dayBlocks =
      Array.isArray(itineraryDays) && itineraryDays.length > 0
        ? itineraryDays
            .map((day) => {
              const dayItems = tripItems
                .filter(
                  (i) =>
                    i.date === day.date ||
                    i.date === day.label ||
                    (day.dayNumber != null && i.date === `Day ${day.dayNumber}`)
                )
                .sort((a, b) => (Number(a.sequence_order) || 0) - (Number(b.sequence_order) || 0));

              const itemsLis =
                dayItems.length === 0
                  ? `<li class="tb-email-muted" style="color:#64748b;">No stops scheduled</li>`
                  : dayItems
                      .map((item) => {
                        const pl = placeById.get(String(item.place_id));
                        const stopName = escapeEmailHtml(pl?.name || item.custom_name || 'Stop');
                        const catHtml = pl?.category
                          ? ` <span class="tb-email-muted" style="color:#64748b;">(${escapeEmailHtml(pl.category)})</span>`
                          : '';
                        const noteHtml = item.notes
                          ? `<div class="tb-email-muted" style="font-size:12.5px;color:#475569;margin-top:2px;">${escapeEmailHtml(item.notes)}</div>`
                          : '';
                        return `<li class="tb-email-text" style="margin-bottom:6px;color:#1e293b;"><strong class="tb-email-strong" style="color:#0f172a;">${stopName}</strong>${catHtml}${noteHtml}</li>`;
                      })
                      .join('');

              return `
                <div style="margin-bottom:14px;">
                  <h4 class="tb-email-subheading" style="${SUBHEADING_STYLE}">${escapeEmailHtml(day.label || day.date || 'Day')}</h4>
                  <ol class="tb-email-text" style="margin:0;padding-left:20px;font-size:13.5px;color:#1e293b;">${itemsLis}</ol>
                </div>
              `;
            })
            .join('')
        : `<p class="tb-email-muted" style="${MUTED_TEXT_STYLE}">No itinerary days scheduled.</p>`;

    sectionsHtmlParts.push(`
      <div class="tb-email-section" style="${CARD_STYLE}">
        <h3 class="tb-email-heading" style="${HEADING_STYLE}">📅 Chronological Daily Itinerary</h3>
        ${dayBlocks}
      </div>
    `);
  }

  // 3. Trip Reservations
  if (includeReservations) {
    const tripRes = (reservations || []).filter((r) => String(r.trip_id) === tripIdStr);
    const expenseByResId = new Map();
    for (const exp of tripExpensesList || []) {
      if (exp?.reservation_id != null) {
        expenseByResId.set(String(exp.reservation_id), exp);
      }
    }

    const resRows =
      tripRes.length === 0
        ? `<p class="tb-email-muted" style="${MUTED_TEXT_STYLE}">No reservations recorded for this trip.</p>`
        : `<ul class="tb-email-text" style="margin:0;padding-left:20px;font-size:13.5px;color:#1e293b;">${tripRes
            .map((r) => {
              const parsed = parseReservationDetailsForEmail(r.details);
              const dateVal = parsed.date || r.date || '';
              const dateText = dateVal ? ` <span class="tb-email-muted" style="color:#475569;">(${escapeEmailHtml(formatDate(dateVal))})</span>` : '';
              const confText = parsed.confirmation
                ? ` <span class="tb-email-link" style="color:#1d4ed8;font-weight:600;">#${escapeEmailHtml(parsed.confirmation)}</span>`
                : '';
              const notesText = parsed.notes ? ` — <span class="tb-email-muted" style="color:#475569;">${escapeEmailHtml(parsed.notes)}</span>` : '';
              const linkedExp = expenseByResId.get(String(r.id));
              const costText = linkedExp
                ? ` <span class="tb-email-pos" style="color:#047857;font-weight:600;">[${escapeEmailHtml(linkedExp.amount)} ${escapeEmailHtml(linkedExp.currency || baseCurrency)}]</span>`
                : '';

              return `<li class="tb-email-text" style="margin-bottom:6px;color:#1e293b;"><strong class="tb-email-strong" style="color:#0f172a;">[${escapeEmailHtml(r.type || 'Booking')}] ${escapeEmailHtml(r.title || 'Reservation')}</strong>${dateText}${confText}${notesText}${costText}</li>`;
            })
            .join('')}</ul>`;

    sectionsHtmlParts.push(`
      <div class="tb-email-section" style="${CARD_STYLE}">
        <h3 class="tb-email-heading" style="${HEADING_STYLE}">🎟️ Trip Reservations</h3>
        ${resRows}
      </div>
    `);
  }

  // 4. Trip Expenses & Optional Split Summary
  if (expenses) {
    const expList = Array.isArray(tripExpensesList) ? tripExpensesList : [];
    const expRows =
      expList.length === 0
        ? `<p class="tb-email-muted" style="${MUTED_TEXT_STYLE}">No expenses recorded for this trip.</p>`
        : `<table class="tb-email-text" style="width:100%;border-collapse:collapse;font-size:13px;color:#1e293b;">
            <thead>
              <tr class="tb-email-table-head" style="background-color:#e6ecf4;border-bottom:1px solid #cbd5e1;text-align:left;color:#475569;">
                <th class="tb-email-table-th" style="padding:7px 6px;color:#475569;">Date</th>
                <th class="tb-email-table-th" style="padding:7px 6px;color:#475569;">Category</th>
                <th class="tb-email-table-th" style="padding:7px 6px;color:#475569;">Notes</th>
                <th class="tb-email-table-th" style="padding:7px 6px;text-align:right;color:#475569;">Amount</th>
                <th class="tb-email-table-th" style="padding:7px 6px;color:#475569;">Paid By</th>
              </tr>
            </thead>
            <tbody>${expList
              .map(
                (e) =>
                  `<tr class="tb-email-row-border" style="border-bottom:1px solid #dbe3ee;">
                    <td class="tb-email-muted" style="padding:7px 6px;color:#475569;white-space:nowrap;">${escapeEmailHtml(e.date ? formatDate(e.date) : '—')}</td>
                    <td class="tb-email-text" style="padding:7px 6px;color:#1e293b;font-weight:600;">${escapeEmailHtml(e.category || 'Other')}</td>
                    <td class="tb-email-muted" style="padding:7px 6px;color:#475569;">${escapeEmailHtml(e.notes || '—')}</td>
                    <td class="tb-email-strong" style="padding:7px 6px;text-align:right;font-weight:700;color:#0f172a;white-space:nowrap;">${escapeEmailHtml(e.amount)} ${escapeEmailHtml(e.currency || baseCurrency)}</td>
                    <td class="tb-email-muted" style="padding:7px 6px;color:#475569;">${escapeEmailHtml(getMemberName(e.paid_by, true))}</td>
                  </tr>`
              )
              .join('')}</tbody>
          </table>`;

    let splitHtml = '';
    if (expenseSplit && expenseSplitSummary) {
      const settlements = Array.isArray(expenseSplitSummary.settlements) ? expenseSplitSummary.settlements : [];
      if (settlements.length > 0) {
        splitHtml = `<div class="tb-email-settlement-box" style="margin-top:14px;padding:12px 14px;background-color:#ecfdf5;border:1px solid #6ee7b7;border-radius:8px;color:#064e3b;">
          <strong class="tb-email-settlement-title" style="color:#065f46;">💸 Who Owes Whom:</strong>
          <ul style="margin:6px 0 0 0;padding-left:18px;color:#064e3b;">${settlements
            .map(
              (s) =>
                `<li class="tb-email-settlement-item" style="margin-bottom:4px;color:#064e3b;"><strong>${escapeEmailHtml(s.fromFullName || s.fromName || s.from)}</strong> owes <strong>${escapeEmailHtml(s.toFullName || s.toName || s.to)}</strong>: <strong>${Number(s.amount || 0).toFixed(2)} ${safeCurrency}</strong></li>`
            )
            .join('')}</ul>
        </div>`;
      } else if (expenseSplitSummary.totalSplitExpenses > 0 || expenseSplitSummary.hasBehalfExpenses) {
        splitHtml = `<div class="tb-email-settled-box" style="margin-top:14px;padding:10px 14px;background-color:#e6ecf4;border:1px solid #cbd5e1;border-radius:8px;color:#334155;font-size:13px;">✅ All split expenses are evenly settled — no pending transfers.</div>`;
      }
    }

    sectionsHtmlParts.push(`
      <div class="tb-email-section" style="${CARD_STYLE}">
        <h3 class="tb-email-heading" style="${HEADING_STYLE}">🧾 Trip Expenses</h3>
        ${expRows}
        ${splitHtml}
      </div>
    `);
  }

  // 5. Trip Notes & Journal (always emits a clean empty-state card when checked)
  if (notes) {
    const tNotes = (notesList || []).filter((n) => String(n.trip_id) === tripIdStr);
    const notesInner =
      tNotes.length === 0
        ? `<p class="tb-email-muted" style="${MUTED_TEXT_STYLE}">No notes recorded for this trip.</p>`
        : tNotes
            .map(
              (n) =>
                `<div class="tb-email-row-border" style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #dbe3ee;">
                  <div class="tb-email-strong" style="font-size:13.5px;color:#0f172a;"><strong>${escapeEmailHtml(n.title || 'Trip Note')}</strong> <span class="tb-email-muted" style="color:#64748b;font-size:12px;">(${escapeEmailHtml(n.category || 'General')})</span></div>
                  <div class="tb-email-text" style="white-space:pre-wrap;font-size:13px;color:#334155;margin-top:4px;line-height:1.5;">${escapeEmailHtml(n.content || '')}</div>
                </div>`
            )
            .join('');

    sectionsHtmlParts.push(`
      <div class="tb-email-section" style="${CARD_STYLE}">
        <h3 class="tb-email-heading" style="${HEADING_STYLE}">📝 Trip Notes &amp; Travel Journal</h3>
        ${notesInner}
      </div>
    `);
  }

  return {
    ok: true,
    selectedCount,
    html: sectionsHtmlParts.join('\n'),
    error: null
  };
}

/**
 * Build canonical snake_case payload for POST /api/trips/:id/email-settlement.
 */
export function buildSettlementEmailPayload({ toEmailsRaw = '', baseCurrency = 'USD', expenseSplitSummary = null }) {
  const parsed = parseRecipientEmails(toEmailsRaw);
  const participants = Array.isArray(expenseSplitSummary?.participants) ? expenseSplitSummary.participants : [];
  const settlements = Array.isArray(expenseSplitSummary?.settlements) ? expenseSplitSummary.settlements : [];

  return {
    to_emails: parsed.validEmails,
    invalidEmails: parsed.invalidEmails,
    currency: baseCurrency || 'USD',
    total_spent: Number(expenseSplitSummary?.totalAllExpenses ?? expenseSplitSummary?.totalSpend ?? 0),
    member_balances: participants.map((p) => ({
      name: p.name || p.shortName || 'Member',
      paid: Number(p.totalPaid ?? p.paidTotal ?? 0),
      share: Number(p.fairShare ?? 0),
      net: Number(p.netBalance ?? 0)
    })),
    settlements: settlements.map((s) => ({
      from: s.fromFullName || s.fromName || s.from || '',
      to: s.toFullName || s.toName || s.to || '',
      amount: Number(s.amount || 0),
      note: s.breakdownNote || s.note || ''
    }))
  };
}
