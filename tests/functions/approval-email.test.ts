// The approval email: participant text is escaped, links are hash routes, subjects are one line.
import { describe, expect, it } from 'vitest';
import { buildApprovalEmail, escapeHtml, isEmail } from '../../supabase/functions/_shared/approval-email';

const base = {
  participant: 'Ana <script>alert(1)</script>',
  approverName: 'Sam "the boss" Lee',
  kind: 'entries' as const,
  items: [
    { snapshot: { date: '2026-12-20', hours: 2, activity: 'Food <b>bank</b>', description: 'Sorted & stacked "cans"' } },
    { snapshot: { date: '2026-12-21', hours: '1.5', activity: 'Food bank', description: null } },
  ],
  link: 'https://app.example.test/#/approve/' + 'ab'.repeat(32),
  expiresAt: new Date('2027-01-24T00:00:00Z'),
};

describe('approval email', () => {
  it('escapes everything the participant typed', () => {
    const { html } = buildApprovalEmail(base);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>bank</b>');
    expect(html).toContain('Ana &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Sorted &amp; stacked &quot;cans&quot;');
    expect(html).toContain('Sam &quot;the boss&quot; Lee');
  });

  it('summarises the sessions and total hours, and links to the approval page', () => {
    const e = buildApprovalEmail(base);
    expect(e.subject).toBe('Ana <script>alert(1)</script> asked you to confirm 2 sessions (3.5 h) for the Congressional Award');
    expect(e.text).toContain('Dec 20, 2026 · Food <b>bank</b> · 2 h');
    expect(e.text).toContain(base.link);
    expect(e.html).toContain(`href="${base.link}"`);
    expect(e.text).toContain('expires on January 24, 2027');
  });

  it('keeps the subject to one line even if a name contains line breaks', () => {
    const e = buildApprovalEmail({ ...base, participant: 'Ana\r\nBcc: victim@example.test' });
    expect(e.subject).not.toMatch(/[\r\n]/);
  });

  it('describes a goal with its version', () => {
    const e = buildApprovalEmail({ ...base, kind: 'goal', items: [{ snapshot: { area: 'pf', title: 'Climb', text: 'Train <4 h> a week', version: 3 } }] });
    expect(e.subject).toBe('Ana <script>alert(1)</script> asked you to sign their Physical Fitness goal (v3)');
    expect(e.html).toContain('Train &lt;4 h&gt; a week');
  });

  it('validates email addresses', () => {
    expect(isEmail('sam@foodbank.org')).toBe(true);
    for (const bad of ['not an email', 'a@b', 'a@b.c', 'x <a@b.com>', 'a@b.com,c@d.com', '']) expect(isEmail(bad)).toBe(false);
  });

  it('escapes quotes for attributes', () => {
    expect(escapeHtml(`"'><`)).toBe('&quot;&#39;&gt;&lt;');
  });
});
