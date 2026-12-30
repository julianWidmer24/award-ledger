// The Levels tab (SPEC §6): the six levels with icon, hours, expedition, months and what is still
// missing. Aim for this changes the target at once, with Undo, as the dashboard did.
import { useState } from 'react';
import { levelById, type LevelId } from '../data';
import type { Snapshot, Timeline } from '../derive';
import { levelRows } from '../homeModel';
import { useStore } from '../store';
import { Notice, useAsync } from '../components/ui';
import { LevelIcon } from './LevelIcon';

export function LevelsTab({ s, t }: { s: Snapshot; t: Timeline }) {
  const { api } = useStore();
  const { busy, error, run } = useAsync();
  const [undo, setUndo] = useState<{ from: LevelId; to: LevelId } | null>(null);
  const aim = (id: LevelId) => {
    const from = s.profile.target_level as LevelId;
    if (id === from) return;
    void run(async () => { await api.updateProfile({ target_level: id }); setUndo({ from, to: id }); });
  };
  const back = () => {
    if (!undo) return;
    void run(async () => { await api.updateProfile({ target_level: undo.from }); setUndo(null); });
  };

  return (
    <div className="levels">
      <div role="status">
        {undo && undo.to === s.profile.target_level && (
          <Notice kind="ok">
            Now aiming for the {levelById(undo.to).name} instead of the {levelById(undo.from).name}.{' '}
            <button type="button" className="link-btn" disabled={busy} onClick={back}>Undo</button>
          </Notice>
        )}
      </div>
      {error && <Notice kind="block">{error}</Notice>}
      <ul className="level-rows">
        {levelRows(s, t).map(l => (
          <li key={l.id} className={`level-row${l.isTarget ? ' target' : ''}${l.met ? ' met' : ''}`}>
            <LevelIcon level={l.id} size={56} />
            <div className="level-row-body">
              <h3>{l.name}{l.isTarget && <span className="level-row-tag">Your target</span>}</h3>
              <dl className="level-row-facts num">
                <div><dt>Hours</dt><dd>{l.hours}</dd></div>
                <div><dt>Expedition</dt><dd>{l.expedition}</dd></div>
                <div><dt>Time</dt><dd>{l.months}</dd></div>
              </dl>
              <p className="level-row-status">{l.status}</p>
            </div>
            {!l.isTarget && <button type="button" className="btn btn-secondary level-row-btn" disabled={busy} onClick={() => aim(l.id)}>Aim for this</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
