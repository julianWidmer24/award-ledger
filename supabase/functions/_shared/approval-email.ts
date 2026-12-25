// Builds the approval-request email. Pure functions with no Deno or Node APIs, so the same
// file runs in the Edge Function and in the Node test suite (tests/functions/).

export interface EmailItem {
  snapshot: {
    date?: string; hours?: number | string; activity?: string; area?: string; description?: string | null;
    title?: string; text?: string; version?: number;
  };
}

export interface ApprovalEmailInput {
  participant: string;
  approverName: string | null;
  kind: 'entries' | 'goal';
  items: EmailItem[];
  link: string;
  expiresAt: Date;
}

export interface Email { subject: string; html: string; text: string }

const AREA_NAMES: Record<string, string> = {
  vps: 'Voluntary Public Service', pd: 'Personal Development', pf: 'Physical Fitness', exp: 'Expedition / Exploration',
};

/** Escape text for HTML element content and quoted attributes. */
export function escapeHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/** One line, no control characters: safe for a subject header. */
const oneLine = (s: string, max = 120) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

export const isEmail = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 254 && /^[^@\s<>()",;]+@[^@\s<>()",;]+\.[^@\s<>()",;]{2,}$/.test(v);

const fmtDate = (iso: string | undefined) => {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00Z');
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
const fmtHours = (h: number | string | undefined) => {
  const n = Number(h);
  return Number.isFinite(n) ? `${Math.round(n * 100) / 100} h` : '';
};

export function buildApprovalEmail(i: ApprovalEmailInput): Email {
  const who = oneLine(i.participant || 'A participant', 80);
  const hello = i.approverName ? `Hello ${oneLine(i.approverName, 80)},` : 'Hello,';
  const expires = i.expiresAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const ignore = `If you don't know ${who} or didn't supervise this, you can ignore this email; nothing happens unless you open the link and confirm.`;

  let subject: string, introText: string, rowsHtml: string, rowsText: string;
  if (i.kind === 'goal') {
    const g = i.items[0]?.snapshot ?? {};
    const area = AREA_NAMES[g.area ?? ''] ?? 'program';
    subject = `${who} asked you to sign their ${area} goal (v${g.version ?? 1})`;
    introText = `${who} listed you as their advisor for the Congressional Award and asked you to sign version ${g.version ?? 1} of their ${area} goal.`;
    rowsHtml = `<p style="margin:16px 0 4px;font-weight:600">${escapeHtml(g.title)}</p><p style="margin:0;white-space:pre-wrap">${escapeHtml(g.text)}</p>`;
    rowsText = `${g.title ?? ''}\n${g.text ?? ''}`;
  } else {
    const total = i.items.reduce((n, x) => n + (Number(x.snapshot.hours) || 0), 0);
    const n = i.items.length;
    subject = `${who} asked you to confirm ${n} ${n === 1 ? 'session' : 'sessions'} (${fmtHours(total)}) for the Congressional Award`;
    introText = `${who} listed you as the validator for the activities below and asked you to confirm ${n === 1 ? 'this session' : `these ${n} sessions`}, ${fmtHours(total)} in all.`;
    rowsHtml = `<table style="border-collapse:collapse;width:100%;margin-top:16px;font-size:14px">` +
      `<tr><th align="left" style="padding:6px 8px;border-bottom:1px solid #ddd">Date</th><th align="left" style="padding:6px 8px;border-bottom:1px solid #ddd">Activity</th><th align="right" style="padding:6px 8px;border-bottom:1px solid #ddd">Hours</th></tr>` +
      i.items.map(x => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee;white-space:nowrap">${escapeHtml(fmtDate(x.snapshot.date))}</td>` +
        `<td style="padding:6px 8px;border-bottom:1px solid #eee">${escapeHtml(x.snapshot.activity)}${x.snapshot.description ? `<br><span style="color:#666">${escapeHtml(x.snapshot.description)}</span>` : ''}</td>` +
        `<td align="right" style="padding:6px 8px;border-bottom:1px solid #eee">${escapeHtml(fmtHours(x.snapshot.hours))}</td></tr>`).join('') +
      `</table>`;
    rowsText = i.items.map(x => `• ${fmtDate(x.snapshot.date)} · ${x.snapshot.activity ?? ''} · ${fmtHours(x.snapshot.hours)}${x.snapshot.description ? `\n  ${x.snapshot.description}` : ''}`).join('\n');
  }

  const action = i.kind === 'goal' ? 'Review and sign' : 'Review and confirm';
  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#222;line-height:1.5;max-width:560px;margin:0 auto;padding:24px">` +
    `<p>${escapeHtml(hello)}</p><p>${escapeHtml(introText)}</p>${rowsHtml}` +
    `<p style="margin:24px 0"><a href="${escapeHtml(i.link)}" style="background:#2f5d50;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${action}</a></p>` +
    `<p style="font-size:13px;color:#666">On that page you can approve or return each item, with an optional note. No account is needed. The link works once and expires on ${escapeHtml(expires)}.</p>` +
    `<p style="font-size:13px;color:#666">${escapeHtml(ignore)}</p>` +
    `<p style="font-size:12px;color:#999">Sent by Award Ledger, a tracker for the Congressional Award, on behalf of ${escapeHtml(who)}.</p></body></html>`;
  const text = `${hello}\n\n${introText}\n\n${rowsText}\n\n${action}: ${i.link}\n\nYou can approve or return each item, with an optional note. No account is needed. The link works once and expires on ${expires}.\n\n${ignore}\n\nSent by Award Ledger on behalf of ${who}.`;
  return { subject: oneLine(subject, 200), html, text };
}
