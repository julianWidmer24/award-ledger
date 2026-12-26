// The printed record book. Laid out after the official Participant Record Book
// (congressionalaward.org recordbook.pdf): participant and advisor, one page per program area,
// the expedition, then the validators and signatures. Fields Award Ledger does not keep print
// as blank lines to fill in by hand.
import type { ReactNode } from 'react';
import type { BookArea, BookExpedition, BookGoal, BookModel, BookRow, Signoff } from '../book';
import { fmtDate, fmtISO } from '../lib/dates';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const stamp = (iso: string) => fmtDate(new Date(iso));
const hrs = (n: number) => `${Math.round(n * 10) / 10} h`;

function Blank({ label, wide }: { label: string; wide?: boolean }) {
  return <div className={`pb-field${wide ? ' wide' : ''}`}><span className="pb-label">{label}</span><span className="pb-line" /></div>;
}

function Value({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <div className={`pb-field${wide ? ' wide' : ''}`}><span className="pb-label">{label}</span><span className="pb-value">{children}</span></div>;
}

function Mark({ kind, children }: { kind: 'ok' | 'draft' | 'self'; children: ReactNode }) {
  return <span className={`pb-mark ${kind}`}>{children}</span>;
}

function SignoffText({ s, what }: { s: Signoff; what: string }) {
  return s.kind === 'email'
    ? <Mark kind="ok">{what} by {s.name} ({s.email}), {stamp(s.at)}, by email link</Mark>
    : <Mark kind="self">Self-reported: marked {what.toLowerCase()} by the participant, no approval on record</Mark>;
}

function Signature({ who, statement }: { who: string; statement: string }) {
  return (
    <div className="pb-sign">
      <p className="pb-statement">{statement}</p>
      <div className="pb-sign-row"><Blank label={`${who} signature`} /><Blank label="Date" /></div>
    </div>
  );
}

function GoalBlock({ g }: { g: BookGoal }) {
  if (!g.goal) return <div className="pb-goal"><Mark kind="draft">No goal written for {g.areaName}</Mark></div>;
  const x = g.goal;
  return (
    <div className="pb-goal">
      <div className="pb-goal-head">
        <h3>What is your goal?</h3>
        {x.draft ? <Mark kind="draft">{x.statusLabel.toUpperCase()}: v{x.version} not signed</Mark> : x.signoff && <SignoffText s={x.signoff} what={`v${x.version} signed`} />}
      </div>
      {x.title && <p className="pb-goal-title">{x.title}</p>}
      <p className="pb-text">{x.text}</p>
      <p className="pb-small">Version {x.version}, dated {fmtISO(x.dated)}</p>
      {x.versions.length > 1 && (
        <table className="pb-table pb-versions">
          <thead><tr><th>Version</th><th>Dated</th><th>What changed</th><th>Advisor signature</th></tr></thead>
          <tbody>
            {x.versions.map(v => (
              <tr key={v.v}>
                <td className="num">v{v.v}</td><td className="nowrap">{fmtISO(v.date)}</td><td>{v.note}</td>
                <td>{v.signoff ? (v.signoff.kind === 'email' ? `${v.signoff.name}, ${stamp(v.signoff.at)}` : 'Self-reported') : 'Not signed'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function approvalCell(r: BookRow) {
  const a = r.approval;
  switch (a.kind) {
    case 'approved': return <span>Approved by {a.name}, {stamp(a.at)}</span>;
    case 'self': return <Mark kind="self">Self-reported</Mark>;
    case 'returned': return <Mark kind="draft">Returned{a.name ? ` by ${a.name}` : ''}{a.note ? `: “${a.note}”` : ''}</Mark>;
    case 'sent': return <Mark kind="draft">Sent, awaiting validator</Mark>;
    case 'logged': return <Mark kind="draft">Not validated</Mark>;
  }
}

function MonthGrid({ a }: { a: BookArea }) {
  if (!a.months.length) return null;
  return (
    <table className="pb-table pb-months" aria-label="Months with activity">
      <thead><tr><th>Year</th>{MONTHS.map(m => <th key={m}>{m}</th>)}</tr></thead>
      <tbody>{a.months.map(y => <tr key={y.year}><td className="num">{y.year}</td>{y.active.map((on, i) => <td key={i} className="pb-tick">{on ? '✓' : ''}</td>)}</tr>)}</tbody>
    </table>
  );
}

function AreaPage({ a, g, draft }: { a: BookArea; g: BookGoal; draft: boolean }) {
  const short = Math.max(0, Math.round((a.required - a.validated) * 10) / 10);
  return (
    <section className="pb-page">
      <h2 className="pb-h">{a.name}</h2>
      <GoalBlock g={g} />
      <div className="pb-totals">
        <Value label="Total months">{a.monthCount}</Value>
        <Value label="Total hours">{hrs(a.total)}</Value>
        <Value label="Validated hours">{hrs(a.validated)} of {a.required} h required</Value>
      </div>
      {draft && short > 0 && <p className="pb-small"><Mark kind="draft">{hrs(short)} still to validate for this level</Mark></p>}
      <MonthGrid a={a} />
      <h3 className="pb-sub">Activity log</h3>
      {a.rows.length === 0 ? <p className="pb-small">No sessions logged.</p> : (
        <table className="pb-table pb-log">
          <thead><tr><th>Date</th><th>Activity</th><th className="r">Hours</th><th>Description</th><th>Validator</th><th>Approval</th></tr></thead>
          <tbody>
            {a.rows.map(r => (
              <tr key={r.id}>
                <td className="nowrap">{fmtISO(r.date)}</td>
                <td>{r.activity}{r.archived && <span className="pb-small"> (archived)</span>}</td>
                <td className="r num">{r.hours}</td>
                <td>{r.description || <span className="pb-small">—</span>}</td>
                <td>{r.validator ?? <Mark kind="draft">None on file</Mark>}</td>
                <td>{approvalCell(r)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={2}>Total</td><td className="r num">{a.total}</td><td colSpan={3}>{a.validated} h validated</td></tr></tfoot>
        </table>
      )}
      <div className="pb-keep">
        <h3 className="pb-sub">Your reflection</h3>
        <p className="pb-small">The official record book also asks the following for this goal. Write your answers here or attach them.</p>
        <Blank label="Describe your activities to achieve your goal" wide />
        <Blank label={a.key === 'pf' ? 'How did your skill level change / advance?' : 'What did you learn?'} wide />
        {a.key === 'vps' && <Blank label="How did you serve the greater community at large?" wide />}
        <Blank label="Did you receive any class credit for this goal? (Yes / No)" />
      </div>
    </section>
  );
}

function ExpeditionPage({ x, g }: { x: BookExpedition | null; g: BookGoal | null }) {
  return (
    <section className="pb-page">
      <h2 className="pb-h">Expedition / Exploration</h2>
      {g && <GoalBlock g={g} />}
      {!x ? <p><Mark kind="draft">No expedition planned yet</Mark></p> : (
        <>
          <h3 className="pb-sub">Trip details: {x.name}</h3>
          <div className="pb-grid">
            <Value label="Location">{x.location || '—'}</Value>
            <Value label="Trip dates">{fmtISO(x.start)} – {fmtISO(x.end)}</Value>
            <Value label="Trip duration">{x.days} {x.days === 1 ? 'day' : 'days'}, {x.nights} {x.nights === 1 ? 'night' : 'nights'}</Value>
            <Value label="Status">{x.completed && !x.notEnded ? 'Completed' : <Mark kind="draft">{x.completed ? `Marked completed, but the trip ends ${fmtISO(x.end)}` : 'Planned, not yet completed'}</Mark>}</Value>
            <Value label="Trip leader / validator" wide>{x.validator.name ? [x.validator.name, x.validator.title, x.validator.contact].filter(Boolean).join(' · ') : <Mark kind="draft">None on file</Mark>}</Value>
          </div>
          <h3 className="pb-sub">Purpose: what you planned and why</h3>
          {x.purpose ? <p className="pb-text">{x.purpose}</p> : <Mark kind="draft">Not written yet</Mark>}
          <h3 className="pb-sub">Itinerary</h3>
          {x.itinerary.length === 0 ? <Mark kind="draft">No itinerary yet</Mark> : (
            <table className="pb-table">
              <thead><tr><th>Day</th><th>Route / activities</th><th className="r">Miles</th><th>Camp / stay</th></tr></thead>
              <tbody>{x.itinerary.map((d, i) => <tr key={i}><td className="nowrap">{d.day}</td><td>{d.route}</td><td className="r num">{d.miles}</td><td>{d.camp || '—'}</td></tr>)}</tbody>
            </table>
          )}
          <h3 className="pb-sub">Participant's reflection</h3>
          {x.reflection ? <p className="pb-text">{x.reflection}</p> : <Mark kind="draft">{x.notEnded || !x.completed ? 'Written after the trip' : 'Not written yet'}</Mark>}
          <p className="pb-small">
            The official write-up is guided by six prompts: how you planned and prepared; how the trip was unique and immersive;
            how you were challenged; your planned itinerary; a day-by-day account of the actual trip; and anything else that highlights it.
          </p>
        </>
      )}
    </section>
  );
}

export function PrintBook({ m, preview }: { m: BookModel; preview?: boolean }) {
  const goal = (area: string) => m.goals.find(g => g.area === area)!;
  const p = m.participant;
  return (
    <article className={`print-doc${preview ? ' preview' : ''}${m.draft ? ' is-draft' : ''}`} aria-label="Printable record book">
      {m.draft && <div className="pb-watermark" aria-hidden="true">DRAFT</div>}

      <section className="pb-page">
        <div className="pb-title">
          <div>
            <div className="pb-kicker">The Congressional Award</div>
            <h1>Participant Record Book</h1>
          </div>
          <div className="pb-applying"><span className="pb-label">Applying for</span><strong>{m.level.name}</strong></div>
        </div>

        {m.draft ? (
          <div className="pb-draft-box">
            <strong>Draft: not ready for submission.</strong> {m.openItems.length} {m.openItems.length === 1 ? 'item is' : 'items are'} still open:
            <ul>{m.openItems.map(i => <li key={i}>{i}</li>)}</ul>
          </div>
        ) : null}

        <h2 className="pb-h">Participant information</h2>
        <div className="pb-grid">
          <Value label="Name">{p.name}</Value>
          <Value label="Date of birth">{fmtISO(p.birthday)}</Value>
          <Value label="School">{p.school || '—'}</Value>
          <Value label="Email">{p.email || '—'}</Value>
          <Value label="Program registration">{fmtISO(p.registered)}</Value>
          <Value label="24th birthday (deadline)">{p.deadline ? fmtDate(p.deadline) : '—'}</Value>
          <Blank label="Address, city, state, zip" wide />
          <Blank label="Phone" />
          <Blank label="Employed? (part-time / full-time / no) and employer" />
          <Blank label="What I have gained by participating in The Congressional Award" wide />
        </div>
        <Signature who="Participant" statement="I have set goals and met the requirements to earn The Congressional Award as outlined in this submission." />

        <h2 className="pb-h">Advisor information</h2>
        <div className="pb-grid">
          <Value label="Name">{m.advisor.name || <Mark kind="draft">No advisor named</Mark>}</Value>
          <Value label="Email">{m.advisor.email || '—'}</Value>
          <Blank label="Address, city, state, zip" wide />
          <Blank label="Phone" />
          <Blank label="Are you a parent or relative of the participant? (Yes / No)" />
        </div>
      </section>

      {m.areas.map(a => <AreaPage key={a.key} a={a} g={goal(a.key)} draft={m.draft} />)}

      {m.expeditions.length === 0
        ? <ExpeditionPage x={null} g={goal('exp')} />
        : m.expeditions.map((x, i) => <ExpeditionPage key={x.id} x={x} g={i === 0 ? goal('exp') : null} />)}

      <section className="pb-page">
        <h2 className="pb-h">Validator directory</h2>
        <p className="pb-small">Each validator is an adult, not a relative, who supervised the activity. The official record book asks each one to sign for their goal; approvals by email link are shown in the logs above.</p>
        {m.validators.length === 0 ? <Mark kind="draft">No activities with hours yet</Mark> : (
          <table className="pb-table">
            <thead><tr><th>Activity</th><th>Area</th><th className="r">Hours</th><th>Validator</th><th>Title</th><th>Contact</th></tr></thead>
            <tbody>
              {m.validators.map((v, i) => (
                <tr key={i}>
                  <td>{v.for}{v.archived && <span className="pb-small"> (archived)</span>}</td>
                  <td>{v.area}</td>
                  <td className="r num">{v.hours ?? '—'}</td>
                  <td>{v.name ?? <Mark kind="draft">Missing</Mark>}</td>
                  <td>{v.title ?? (v.name ? <Mark kind="draft">Missing</Mark> : '')}</td>
                  <td>{[v.email, v.contact].filter(Boolean).join(' · ') || (v.name ? <Mark kind="draft">Missing</Mark> : '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2 className="pb-h">Advisor certification</h2>
        <Blank label="Advisor comments regarding the participant's pursuit of The Congressional Award" wide />
        <Signature who="Advisor" statement="I certify that the participant established goals, completed hours, and recorded the activity stated herein." />
        <p className="pb-small pb-footer">Prepared with Award Ledger. Submit the record book through the Congressional Award's online portal or to the national office.</p>
      </section>
    </article>
  );
}
