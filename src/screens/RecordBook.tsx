import { useState } from 'react';
import type { ScreenProps } from '../App';
import { levelById } from '../data';
import { areaProgress, expeditionCredit, recordBookSections, timeline } from '../derive';
import { bookModel } from '../book';
import { useSnapshot, useStore } from '../store';
import { Bar } from '../components/ui';
import { bookFix, bookStateWords } from '../homeModel';
import { PrintBook } from '../components/PrintBook';

export function RecordBook({ go }: ScreenProps) {
  const s = useSnapshot();
  const t = timeline(s.profile);
  const target = levelById(s.profile.target_level);
  const sections = recordBookSections(s, target, t);
  const issueCount = sections.reduce((n, x) => n + x.issues.length, 0);
  const totals = areaProgress(s, target, t);
  const credit = expeditionCredit(s);
  const email = useStore().session?.user.email ?? null;
  const book = bookModel(s, target, t, email);
  const [preview, setPreview] = useState(false);
  // Archived activities stay listed while they hold hours: the record book still needs their validator.
  const listed = s.activities.filter(a => !a.archived || s.entries.some(e => e.activity_id === a.id));

  return (
    <section className="screen book-screen" aria-label="Record book export">
      <div className="head">
        <div>
          <h1 style={{ margin: 0 }}>{target.name} record book</h1>
          <p className="text-muted lede">Checks each of the eight sections, then prints them in the order of the official Participant Record Book. To check a different level, pick it on Home under Levels.</p>
        </div>
        <div className="row no-print">
          <button className="btn btn-secondary" onClick={() => setPreview(v => !v)} aria-expanded={preview}>{preview ? 'Hide print view' : 'Show print view'}</button>
          {issueCount > 0 && <button className="btn btn-secondary" onClick={() => window.print()} title="Prints with a DRAFT mark and the list of open items">Print draft</button>}
          <button className="btn btn-primary" disabled={issueCount > 0} onClick={() => window.print()} title={issueCount ? 'Fix the open items first' : 'Print or save as PDF'}>Print final copy</button>
        </div>
      </div>

      <div className="split">
        <ol className="book-sections">
          {sections.map(x => {
            const st = bookStateWords(x.state);
            return (
              <li key={x.n} className="card book-section">
                <div className="section-row">
                  <span className="book-n num" aria-hidden="true">{x.n}</span>
                  <div><h2 className="book-title">{x.title}</h2><div className="small muted">{x.sub}</div></div>
                  <Bar value={x.pct} color="var(--progress)" />
                  <span className={`tag status-${st.tone}`}>{st.words}</span>
                </div>
                {x.issues.length > 0 && (
                  <ul className="book-issues">
                    {x.issues.map(issue => {
                      const fix = bookFix(x.n, issue);
                      return (
                        <li key={issue} className="book-issue">
                          <span>{issue}</span>
                          {fix && <button type="button" className="btn btn-ghost book-fix" onClick={() => go(fix.screen, fix.param)} aria-label={`${fix.label}: ${issue}`}>{fix.label} →</button>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>

        <div className="stack">
          <div className={`card pad book-ready${issueCount ? '' : ' done'}`}>
            <h2 className="side-title">{issueCount ? 'Not ready to print yet' : 'Ready to print'}</h2>
            <div className="big num" style={{ fontSize: 40 }}>{issueCount}</div>
            <p className="card-body plain">{issueCount
              ? `open ${issueCount === 1 ? 'item' : 'items'}. Each has a button that takes you to where it's fixed. You can print a draft copy now; it's marked DRAFT and lists what's open.`
              : 'Every section is complete. Print it, then take it to your advisor for the final signature.'}</p>
          </div>
          <div className="card pad">
            <h2 className="side-title">Totals</h2>
            <div className="num book-totals">
              {totals.map(a => (
                <div key={a.key}><span>{a.label}</span><span className="nowrap"><strong style={{ fontWeight: 600 }}>{a.done}</strong><span className="muted"> of {a.req} h</span></span></div>
              ))}
              <div>
                <span>Expedition</span>
                <span className="muted">{target.expNights ? `${Math.min(credit.nights, target.expNights)} of ${target.expNights} overnights` : `${Math.min(credit.days, target.expDays)} of ${target.expDays} days`}</span>
              </div>
            </div>
          </div>
          <div className="card pad no-print">
            <h2 className="side-title">Validators on file</h2>
            {listed.length === 0 ? <p className="card-body plain">No activities yet.</p> : (
              <div className="book-totals">
                {listed.map(a => {
                  const full = !!(a.validator_title && (a.validator_contact || a.validator_email));
                  const tone = a.validator_name && full ? 'done' : 'problem';
                  return (
                    <div key={a.id}>
                      <span style={{ minWidth: 0 }}>{a.name}{a.archived && <span className="muted"> (archived)</span>}</span>
                      <span className={`tag status-${tone}`} style={{ flex: 'none' }}>{a.validator_name ? (full ? 'Complete' : 'Missing details') : 'Missing'}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <button className="btn btn-ghost book-fix" onClick={() => go('settings', 'activities')} style={{ alignSelf: 'flex-start' }}>Edit validators in Settings →</button>
          </div>
        </div>
      </div>

      <PrintBook m={book} preview={preview} />
    </section>
  );
}
