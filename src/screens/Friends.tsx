import { useEffect, useId, useState, type ReactNode } from 'react';
import type { ScreenProps } from '../App';
import { SHARE, levelById, shareOn } from '../data';
import { DAY_MS, parseISODate, startOfToday, timeAgo } from '../lib/dates';
import { useSnapshot, useStore } from '../store';
import { Avatar, Field, Notice, useAsync } from '../components/ui';
import { Composer } from '../components/Composer';
import { PostCard } from '../components/PostCard';
import { errorMessage } from '../lib/supabase';
import { askConfirm } from '../components/ConfirmDialog';
import { useViewport } from '../frame/Frame';
import type { FriendSummary } from '../types';

/** The Friends page is the feed: your posts and your friends', with the friend list alongside. */
export function Friends({ go, shareParam }: ScreenProps & { shareParam?: string }) {
  const s = useSnapshot();
  const { api, social, feed, session } = useStore();
  const me = session?.user.id ?? '';
  const [feedError, setFeedError] = useState<string | null>(null);
  const presetEntry = shareParam?.startsWith('entry:') ? shareParam.slice(6) : undefined;

  useEffect(() => { api.loadFeed().catch(e => setFeedError(errorMessage(e))); /* eslint-disable-line */ }, [social.friends.length]);
  // On a phone: requests first, then the code, list and sharing folded into Manage friends,
  // so they are above the feed instead of under all of it (SPEC §8).
  // "phone" here means anything narrower than the wide layout: below that the side panel would drop under the feed.
  const phone = useViewport() !== 'wide';
  const manage = (
    <>
      <FriendCode />
      <FriendList friends={social.friends} go={go} />
      <div className="card pad">
        <h2 className="side-title">Sharing</h2>
        <p className="small muted" style={{ margin: 0 }}>Friends always see your posts. These control what friends see on your profile.</p>
        <SharingToggles />
      </div>
    </>
  );

  return (
    <section className="screen" aria-label="Friends">
      <div className="head">
        <div>
          <h1 style={{ margin: 0 }}>Working on it together</h1>
          <p className="text-muted lede">Post a session, a trip, a few photos. Friends give kudos and comment. No scores, no leaderboard.</p>
        </div>
        <FriendStrip friends={social.friends} go={go} />
      </div>

      {phone && social.requests.length > 0 && <Requests />}
      {phone && <ManageFriends count={social.friends.length} code={s.profile.friend_code}>{manage}</ManageFriends>}

      <div className="feed-layout">
        <div className="feed">
          <Composer presetEntry={presetEntry} onPosted={() => { if (presetEntry) go('friends'); }} />
          {feedError && <Notice kind="block">{feedError}</Notice>}
          {feed === null && !feedError && <div className="card pad"><p className="card-body plain">Loading the feed…</p></div>}
          {feed && feed.length === 0 && (
            <div className="card pad"><p className="card-body plain">Nothing here yet. {social.friends.length ? 'Post something — your friends will see it.' : `Share your code ${s.profile.friend_code} with someone doing the award, or enter theirs ${phone ? 'under Manage friends' : 'beside the feed'}.`}</p></div>
          )}
          {feed?.map(p => <PostCard key={p.id} post={p} me={me} go={go} />)}
        </div>

        {!phone && (
          <aside className="stack feed-side">
            {social.requests.length > 0 && <Requests />}
            {manage}
          </aside>
        )}
      </div>
    </section>
  );
}

function FriendStrip({ friends, go }: { friends: FriendSummary[]; go: ScreenProps['go'] }) {
  if (!friends.length) return null;
  return (
    <div className="friend-strip" aria-label="Your friends">
      {friends.map(f => (
        <button key={f.id} className="friend-chip" onClick={() => go('friend', f.id)}>
          <Avatar name={f.display_name} url={f.avatar_url} size={48} style={{ background: 'var(--color-accent-2-200)', color: 'var(--color-accent-2-900)' }} />
          <span>{f.display_name.split(' ')[0]}</span>
        </button>
      ))}
    </div>
  );
}

/** Folds the code, friend list and sharing away on a phone. Open from the start until there is a friend. */
function ManageFriends({ count, code, children }: { count: number; code: string; children: ReactNode }) {
  const [open, setOpen] = useState(count === 0);
  const id = useId();
  return (
    <section className="manage-friends">
      <button type="button" className="manage-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>
        <span>
          <span className="manage-title">Manage friends</span>
          <span className="small muted">{count} {count === 1 ? 'friend' : 'friends'} · your code {code}</span>
        </span>
        <svg key={String(open)} className="icon-swap" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
      </button>
      {open && <div id={id} className="stack reveal">{children}</div>}
    </section>
  );
}

function FriendCode() {
  const s = useSnapshot();
  const { api } = useStore();
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const { busy, error, run } = useAsync();
  const copy = async () => {
    try { await navigator.clipboard.writeText(s.profile.friend_code); setCopied('yes'); }
    catch { setCopied('no'); }
    window.setTimeout(() => setCopied(null), 2500);
  };
  return (
    <form className="card pad" style={{ gap: 'var(--space-2)' }} onSubmit={e => { e.preventDefault(); void run(async () => { const name = await api.sendFriendRequest(code); setSentTo(name); setCode(''); }); }}>
      <h2 className="side-title">Your friend code</h2>
      <div className="code-row">
        <span className="friend-code num">{s.profile.friend_code}</span>
        <button type="button" className="btn btn-secondary" onClick={() => void copy()}>{copied === 'yes' ? 'Copied' : 'Copy'}</button>
      </div>
      <span className="small muted" role="status">
        {copied === 'yes' ? 'Copied. Send it to a friend doing the award.' : copied === 'no' ? "Couldn't copy here. Select the code and copy it yourself." : 'Send it to a friend doing the award. When they enter it, you get a request to accept.'}
      </span>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'end' }}>
        <Field label="Add a friend by their code"><input className="input" placeholder="e.g. OAK-7Q2M" value={code} onChange={e => setCode(e.target.value.toUpperCase())} /></Field>
        <button type="submit" className="btn btn-secondary" disabled={busy || code.trim().length < 6}>Send request</button>
      </div>
      {sentTo && <Notice kind="ok">Request sent to {sentTo}.</Notice>}
      {error && <Notice kind="block">{error}</Notice>}
    </form>
  );
}

/** Incoming friend requests with Accept / Decline. Also shown on the dashboard. */
export function Requests() {
  const { api, social } = useStore();
  const { busy, error, run } = useAsync();
  return (
    <div className="card pad" style={{ gap: 'var(--space-2)', background: 'var(--raised)' }}>
      <h2 className="side-title">Friend requests</h2>
      {social.requests.map(rq => (
        <div key={rq.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Avatar name={rq.display_name} url={rq.avatar_url} size={36} style={{ background: 'var(--color-accent-300)', color: 'var(--color-accent-900)' }} />
          <div style={{ flex: 1, minWidth: 120 }}><div style={{ fontWeight: 600, fontSize: 14 }}>{rq.display_name}</div><div className="small muted">{rq.school ? rq.school + ' · ' : ''}{timeAgo(rq.created_at)}</div></div>
          <span className="answer-actions">
            <button className="btn btn-ghost" disabled={busy} onClick={() => void run(() => api.respondRequest(rq.id, false))}>Decline</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => void run(() => api.respondRequest(rq.id, true))}>Accept</button>
          </span>
        </div>
      ))}
      {error && <Notice kind="block">{error}</Notice>}
    </div>
  );
}

function FriendList({ friends, go }: { friends: FriendSummary[]; go: ScreenProps['go'] }) {
  const { api } = useStore();
  const { busy, error, run } = useAsync();
  const remove = (f: FriendSummary) => void askConfirm({
    title: `Remove ${f.display_name} as a friend?`, body: "You'll stop seeing each other's hours and posts. You can add each other again with your codes.",
    confirm: 'Remove friend', danger: true,
  }).then(ok => { if (ok) void run(() => api.removeFriend(f.friendship_id)); });
  return (
    <div className="card pad" style={{ gap: 4 }}>
      <h2 className="side-title" style={{ marginBottom: 4 }}>Friends · {friends.length}</h2>
      {friends.length === 0 && <p className="card-body plain">No friends yet.</p>}
      {friends.map(f => {
        const pace = paceOf(f);
        return (
          <div key={f.id} className="friend-row">
            <Avatar name={f.display_name} url={f.avatar_url} size={34} style={{ background: 'var(--color-accent-2-200)', color: 'var(--color-accent-2-900)', fontSize: 12 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <button className="link-btn" onClick={() => go('friend', f.id)} style={{ fontWeight: 600, fontSize: 14, textDecoration: 'none', color: 'inherit' }}>{f.display_name}</button>
              <div className="small muted">{f.target_level ? levelById(f.target_level).short : 'Target hidden'} · {f.week_hours ?? '—'} h this week</div>
            </div>
            {pace && <span className={`tag ${pace === 'on' ? 'tag-accent-2' : 'tag-accent'}`}>{pace === 'on' ? 'On pace' : 'Behind'}</span>}
            <button className="icon-btn" disabled={busy} onClick={() => remove(f)} aria-label={`Remove ${f.display_name}`}>✕</button>
          </div>
        );
      })}
      {error && <Notice kind="block">{error}</Notice>}
    </div>
  );
}

/** Rough pace from what a friend shares: progress toward their target vs. time since registration. */
function paceOf(f: FriendSummary): 'on' | 'behind' | null {
  if (f.hours_vps === null || !f.target_level || !f.registered_on) return null;
  const lv = levelById(f.target_level);
  const weeks = Math.max(1, (startOfToday().getTime() - parseISODate(f.registered_on)!.getTime()) / DAY_MS / 7);
  const expected = Math.min(1, weeks / (Math.max(lv.months, 6) * 4.33));
  const done = (f.hours_vps / lv.vps + (f.hours_pd ?? 0) / lv.pd + (f.hours_pf ?? 0) / lv.pf) / 3;
  return done >= expected * 0.85 ? 'on' : 'behind';
}

function SharingToggles() {
  const s = useSnapshot();
  const { api } = useStore();
  const { busy, error, run } = useAsync();
  return (
    <>
      {SHARE.map(([key, label, sub]) => (
        <label key={key} className="toggle-row" style={{ minHeight: 40 }}>
          <span style={{ display: 'grid' }}><span style={{ fontSize: 14 }}>{label}</span><span className="small muted">{sub}</span></span>
          <input type="checkbox" className="checkbox" checked={shareOn(s.profile.sharing, key)} disabled={busy}
            onChange={() => void run(() => api.updateProfile({ sharing: { ...s.profile.sharing, [key]: !shareOn(s.profile.sharing, key) } }))} />
        </label>
      ))}
      {error && <Notice kind="block">{error}</Notice>}
    </>
  );
}
