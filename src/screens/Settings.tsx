import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { ScreenProps } from '../App';
import { AREAS, LEVELS, areaByKey } from '../data';
import { dateProblems } from '../derive';
import { toISODate } from '../lib/dates';
import { usePref, useSnapshot, useStore } from '../store';
import { useLeaveGuard } from '../lib/leaveGuard';
import type { SettingsPart } from '../homeModel';
import { supabase } from '../lib/supabase';
import { ActivityForm, Field, Notice, cleanDraft, draftFrom, emptyActivity, useAsync } from '../components/ui';
import { isEmail } from '../lib/email';
import type { Activity } from '../types';
import { AvatarUpload } from '../components/AvatarUpload';
import { askConfirm } from '../components/ConfirmDialog';

const PARTS: [SettingsPart, string][] = [['activities', 'Activities and validators'], ['profile', 'Profile'], ['account', 'Account']];
export const isSettingsPart = (x: string | undefined): x is SettingsPart => PARTS.some(([k]) => k === x);

/** Settings in three parts (SPEC §8). #/settings/activities|profile|account jumps to one, e.g. from the record book. */
export function Settings({ onReplayTour, part }: ScreenProps & { onReplayTour: () => void; part?: SettingsPart }) {
  const s = useSnapshot();
  const { session } = useStore();
  const p = s.profile;
  // Jump to the part named in the address, and put focus on its heading so a screen reader starts there.
  useEffect(() => { if (part) jumpTo(part); }, [part]);

  return (
    <section className="screen settings" aria-label="Settings">
      <div className="head">
        <div>
          <h1 style={{ margin: 0 }}>Settings</h1>
          <p className="text-muted lede">{p.display_name} · {session?.user.email}</p>
        </div>
      </div>
      <nav className="settings-nav" aria-label="Settings sections">
        {/* Scroll only: the address stays put, so jumping here never trips the unsaved-changes question. */}
        {PARTS.map(([k, label]) => <button key={k} type="button" className="chip" onClick={() => jumpTo(k)}>{label}</button>)}
      </nav>
      <ActivitiesPart />
      <ProfilePart />
      <AccountPart onReplayTour={onReplayTour} />
    </section>
  );
}

function jumpTo(part: SettingsPart) {
  const h = document.getElementById(`settings-${part}`);
  h?.scrollIntoView?.({ block: 'start' });
  h?.focus({ preventScroll: true });
}

function PartHead({ id, title, children }: { id: SettingsPart; title: string; children?: ReactNode }) {
  return (
    <div className="part-head">
      <div>
        <h2 id={`settings-${id}`} tabIndex={-1} className="part-title">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function ActivitiesPart() {
  const s = useSnapshot();
  const { api } = useStore();
  const [editing, setEditing] = useState<Activity | 'new' | null>(null);
  const acts = useAsync();
  const archived = s.activities.filter(a => a.archived);
  const hoursFor = (id: string) => Math.round(s.entries.filter(e => e.activity_id === id).reduce((n, e) => n + Number(e.hours), 0) * 10) / 10;
  const archive = (a: Activity) => void askConfirm({
    title: `Archive “${a.name}”?`,
    body: hoursFor(a.id) ? `Its ${hoursFor(a.id)} h stay in your totals. It just won't be offered when you log. You can restore it later.` : 'It won’t be offered when you log. You can restore it later.',
    confirm: 'Archive activity',
  }).then(ok => { if (ok) void acts.run(async () => { await api.updateActivity(a.id, { archived: true }); setEditing(null); }); });

  return (
    <section className="card pad settings-part" aria-labelledby="settings-activities">
      <PartHead id="activities" title="Activities and validators">
        {editing === null && <button className="btn btn-secondary" onClick={() => setEditing('new')}>+ Add activity</button>}
      </PartHead>
      <p className="small muted" style={{ margin: 0 }}>An activity is something you log hours against. Each needs an adult validator, not a relative, who can confirm the hours.</p>
      {editing === 'new' && (
        <div className="card settings-edit">
          <ActivityForm initial={emptyActivity()} submitLabel="Add activity" onCancel={() => setEditing(null)} onSubmit={async d => { await api.addActivity(cleanDraft(d)); setEditing(null); }} />
        </div>
      )}
      {s.activities.filter(a => !a.archived).length === 0 && editing !== 'new' && <p className="card-body plain">No activities yet. Add one to start logging hours.</p>}
      {AREAS.map(area => {
        const list = s.activities.filter(a => a.area === area.key && !a.archived);
        if (!list.length) return null;
        return (
          <div key={area.key} className="settings-group">
            <h3 className="label-sm settings-group-title">{area.name}</h3>
            {list.map(a => editing !== 'new' && editing?.id === a.id ? (
              <div key={a.id} className="card settings-edit">
                <ActivityForm initial={draftFrom(a)} lockArea onCancel={() => setEditing(null)} onSubmit={async d => { await api.updateActivity(a.id, cleanDraft(d)); setEditing(null); }} />
                <button className="btn btn-ghost" disabled={acts.busy} onClick={() => archive(a)} style={{ alignSelf: 'flex-start' }}>Archive activity</button>
              </div>
            ) : (
              <div key={a.id} className="activity settings-row">
                <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                  <span className="settings-row-name">{a.name}</span>
                  <span className="small muted">{a.validator_name ? [a.validator_name, a.validator_title, a.validator_email || 'no email yet', a.validator_contact].filter(Boolean).join(' · ') : 'No validator yet'}</span>
                </span>
                <span className="row" style={{ gap: 8, flex: 'none' }}>
                  <span className="small muted num">{hoursFor(a.id)} h</span>
                  {!a.validator_name && hoursFor(a.id) > 0 && <span className="tag status-problem">Needs a validator</span>}
                  <button className="btn btn-ghost" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}>Edit</button>
                </span>
              </div>
            ))}
          </div>
        );
      })}
      {archived.length > 0 && (
        <details className="settings-archived">
          <summary>Archived · {archived.length}</summary>
          <div className="settings-group reveal" style={{ marginTop: 6 }}>
            {archived.map(a => (
              <div key={a.id} className="activity settings-row">
                <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                  <span className="settings-row-name">{a.name}</span>
                  <span className="small muted">{areaByKey(a.area).name}</span>
                </span>
                <span className="row" style={{ gap: 8, flex: 'none' }}>
                  <span className="small muted num">{hoursFor(a.id)} h</span>
                  <button className="btn btn-ghost" disabled={acts.busy} onClick={() => void acts.run(() => api.updateActivity(a.id, { archived: false }))} aria-label={`Restore ${a.name}`}>Restore</button>
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
      {acts.error && <Notice kind="block">{acts.error}</Notice>}
    </section>
  );
}

function ProfilePart() {
  const s = useSnapshot();
  const { api, session } = useStore();
  const p = s.profile;
  const initial = () => ({ display_name: p.display_name, school: p.school ?? '', birthday: p.birthday ?? '', registered_on: p.registered_on ?? '', advisor_name: p.advisor_name ?? '', advisor_email: p.advisor_email ?? '', target_level: p.target_level });
  const [form, setForm] = useState(initial);
  const set = (patch: Partial<typeof form>) => { setSaved(false); setForm(f => ({ ...f, ...patch })); };
  const profile = useAsync();
  const [saved, setSaved] = useState(false);
  // Same date rules as onboarding. Dates saved before these rules only get a note, so the rest can still be saved.
  const dateProblem = dateProblems(form.birthday, form.registered_on)[0];
  const datesChanged = form.birthday !== (p.birthday ?? '') || form.registered_on !== (p.registered_on ?? '');
  const base = initial();
  const dirty = (Object.keys(base) as (keyof typeof base)[]).some(k => form[k] !== base[k]);
  useLeaveGuard(dirty && !profile.busy, 'Discard your unsaved profile changes?');

  const submit = (e: FormEvent) => {
    e.preventDefault(); setSaved(false);
    if (dateProblem && datesChanged) return;
    const advisorEmail = form.advisor_email.trim().toLowerCase();
    if (advisorEmail && !isEmail(advisorEmail)) { profile.setError(`"${advisorEmail}" doesn't look like an email address. Check it and try again.`); return; }
    if (advisorEmail && advisorEmail === session?.user.email?.toLowerCase()) { profile.setError('That is your own email. Your advisor has to be someone else.'); return; }
    void profile.run(async () => {
      await api.updateProfile({ advisor_email: advisorEmail || null, display_name: form.display_name.trim(), school: form.school.trim() || null, birthday: form.birthday || null, registered_on: form.registered_on || null, advisor_name: form.advisor_name.trim() || null, target_level: form.target_level });
      setSaved(true);
    });
  };

  return (
    <form className="card pad settings-part" aria-labelledby="settings-profile" onSubmit={submit}>
      <PartHead id="profile" title="Profile" />
      <AvatarUpload name={p.display_name} url={p.avatar_url} />
      <div className="form-grid">
        <Field label="Name"><input className="input" value={form.display_name} onChange={e => set({ display_name: e.target.value })} required /></Field>
        <Field label="School"><input className="input" value={form.school} onChange={e => set({ school: e.target.value })} /></Field>
        <Field label="Date of birth" hint="Sets your 24th-birthday deadline."><input className="input" type="date" value={form.birthday} max={toISODate(new Date())} onChange={e => set({ birthday: e.target.value })} /></Field>
        <Field label="Program registration date" hint="Hours before this date don't count."><input className="input" type="date" value={form.registered_on} max={toISODate(new Date())} onChange={e => set({ registered_on: e.target.value })} /></Field>
        <Field label="Advisor" hint="Signs your goals and, at the end, the record book."><input className="input" value={form.advisor_name} onChange={e => set({ advisor_name: e.target.value })} placeholder="Name and title" /></Field>
        <Field label="Advisor's email" hint="Goal signature requests go here."><input className="input" type="email" value={form.advisor_email} onChange={e => set({ advisor_email: e.target.value })} placeholder="advisor@school.edu" /></Field>
        <Field label="Target level">
          <select className="input" value={form.target_level} onChange={e => set({ target_level: e.target.value as typeof form.target_level })}>
            {LEVELS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>
      </div>
      {dateProblem && <Notice kind={datesChanged ? 'block' : 'info'}>{dateProblem}</Notice>}
      {profile.error && <Notice kind="block">{profile.error}</Notice>}
      {saved && <Notice kind="ok">Profile saved.</Notice>}
      <button type="submit" className="btn btn-primary" disabled={profile.busy || (!!dateProblem && datesChanged)} style={{ alignSelf: 'flex-end' }}>{profile.busy ? 'Saving…' : 'Save profile'}</button>
    </form>
  );
}

function AccountPart({ onReplayTour }: { onReplayTour: () => void }) {
  const { api, session } = useStore();
  // Read by the sounds in phase 7 (SPEC §9). Kept on this device, like the other display choices.
  const [sound, setSound] = usePref<'on' | 'off'>('sound', 'on');
  return (
    <section className="card pad settings-part" aria-labelledby="settings-account">
      <PartHead id="account" title="Account" />
      <div className="settings-line"><span className="label-sm">Signed in as</span><span>{session?.user.email}</span></div>
      <label className="toggle-row">
        <span style={{ display: 'grid' }}><span>Sound</span><span className="small muted">A soft chime when you press a jar or reach your level. Only ever after you press something.</span></span>
        <input type="checkbox" role="switch" className="checkbox" checked={sound === 'on'} onChange={() => setSound(sound === 'on' ? 'off' : 'on')} />
      </label>
      <ChangePassword />
      <div className="row settings-account-actions">
        <button className="btn btn-secondary" onClick={onReplayTour}>Show the welcome tour</button>
        <button className="btn btn-secondary" onClick={() => void api.signOut()}>Sign out</button>
      </div>
    </section>
  );
}

function ChangePassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, run, setError } = useAsync();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setDone(false);
    if (password !== confirm) { setError('The two passwords do not match. Type the same one in both boxes.'); return; }
    void run(async () => {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword(''); setConfirm(''); setDone(true);
    });
  };
  return (
    <form className="settings-password" onSubmit={submit}>
      <h3 className="label-sm settings-group-title">Change password</h3>
      <div className="form-grid">
        <Field label="New password" hint="At least 8 characters."><input className="input" type="password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirm"><input className="input" type="password" required value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" /></Field>
      </div>
      {error && <Notice kind="block">{error}</Notice>}
      {done && <Notice kind="ok">Password updated.</Notice>}
      <button type="submit" className="btn btn-secondary" disabled={busy || password.length < 8} style={{ justifySelf: 'start' }}>{busy ? 'Saving…' : 'Update password'}</button>
    </form>
  );
}
