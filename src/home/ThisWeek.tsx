// The This week tab (SPEC §6): requests to answer, one next step, what comes after,
// who you are waiting on, your timeline, and what you finished since opening the page.
import { useEffect, useState, type ReactNode } from 'react';
import type { AreaKey, GoalArea, Level, Screen } from '../data';
import { activityById, tasks, type DerivedTask, type Snapshot, type Timeline } from '../derive';
import { planTasks, taskAction, taskWhere, timelineRows, waitingRows, type TaskAction } from '../homeModel';
import { useStore } from '../store';
import type { SendResult } from '../types';
import { ActivityForm, Avatar, CheckIcon, Notice, cleanDraft, draftFrom, useAsync } from '../components/ui';
import { ResultNotices, SendPanel } from '../components/Approvals';
import { GettingStarted } from '../components/GettingStarted';
import { useTaskDone } from './useTaskDone';
import { pulseTask } from '../motion/motion';
import { timeAgo } from '../lib/dates';
import { errorMessage } from '../lib/supabase';
import { askConfirm } from '../components/ConfirmDialog';

const SHOWN_AFTER = 3;

export interface ThisWeekProps {
  s: Snapshot;
  target: Level;
  t: Timeline;
  go: (s: Screen, param?: string) => void;
  /** Fix entry: open the first returned entry in the Entries tab. */
  onFixReturned: () => void;
}

/**
 * The plan, with the task whose panel is open held where it was pressed. A partial send can change which
 * task comes next; moving the row would remount its panel and lose "Emailed…" or "Not sent…".
 */
function planInPlace(todo: DerivedTask[], panel: { task: DerivedTask; wasNext: boolean; index: number } | null) {
  const plan = planTasks(todo);
  const held = panel && [plan.next, ...plan.after].find(x => x?.id === panel.task.id);
  if (!held || (plan.next === held) === panel.wasNext) return plan;
  const rest = planTasks(todo.filter(x => x !== held));
  if (panel.wasNext) return { ...rest, next: held, after: rest.next ? [rest.next, ...rest.after] : rest.after };
  return rest.next ? { ...rest, after: [...rest.after.slice(0, panel.index), held, ...rest.after.slice(panel.index)] } : plan;
}

export function ThisWeek({ s, target, t, go, onFixReturned }: ThisWeekProps) {
  const { api, social } = useStore();
  const todo = tasks(s, target, t);
  const { done, celebrating, act, stop } = useTaskDone(todo);
  // The moment a task is finished: its mark pops, its button pops and its row flashes green (760ms).
  useEffect(() => {
    if (!celebrating) return;
    const id = celebrating.task.id;
    requestAnimationFrame(() => pulseTask([...document.querySelectorAll<HTMLElement>('[data-task]')].find(el => el.dataset.task === id) ?? null));
  }, [celebrating?.task.id]);  // eslint-disable-line react-hooks/exhaustive-deps
  // Which task has its panel open in place: the send panel, or an activity's validator form.
  // Where the task sat when pressed, so its row can stay put (with the panel's results) after it is done.
  const [panel, setPanel] = useState<{ task: DerivedTask; action: TaskAction; wasNext: boolean; index: number } | null>(null);
  const plan = planInPlace(todo, panel);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const press = (task: DerivedTask) => {
    const a = taskAction(task);
    if (!a) return;
    act(task);
    if (a.kind === 'send' || a.kind === 'validator') setPanel({ task, action: a, wasNext: plan.next?.id === task.id, index: Math.max(0, plan.after.findIndex(x => x.id === task.id)) });
    else if (a.kind === 'fix') onFixReturned();
    else if (a.kind === 'goals') go('goals', a.area as GoalArea);
    else if (a.kind === 'log') go('log', a.area as AreaKey);
    else go('exp');
  };
  const closePanel = () => { if (panel) stop(panel.task); setPanel(null); };

  const inPlace = (task: DerivedTask) => {
    if (panel?.task.id !== task.id) return null;
    if (panel.action.kind === 'send') return <SendPanel s={s} onClose={closePanel} />;
    if (panel.action.kind !== 'validator') return null;
    const activity = activityById(s, panel.action.activityId);
    if (!activity) return null;
    return (
      <div className="card pad">
        <div className="card-kicker">Validator for {activity.name}</div>
        <ActivityForm initial={draftFrom(activity)} lockArea submitLabel="Save validator" onCancel={closePanel}
          onSubmit={async d => { await api.updateActivity(activity.id, cleanDraft(d)); setPanel(null); }} />
      </div>
    );
  };

  // A finished task stays where it was while it shows its check, and for as long as its panel is
  // open, so who was emailed (and any failure) stays on screen until Done is pressed.
  const gone = (id: string) => !todo.some(x => x.id === id);
  const kept = [
    ...(panel && gone(panel.task.id) ? [{ task: panel.task, wasNext: panel.wasNext, index: panel.index }] : []),
    ...(celebrating && !(panel && panel.task.id === celebrating.task.id) ? [celebrating] : []),
  ];
  const keptNext = kept.find(k => k.wasNext);
  const after = kept.filter(k => !k.wasNext).reduce((list, k) => [...list.slice(0, k.index), k.task, ...list.slice(k.index)], plan.after);
  const shownAfter = showAll ? after : after.slice(0, SHOWN_AFTER);
  const nextTask = keptNext ? keptNext.task : plan.next;
  const isDone = (task: DerivedTask) => gone(task.id);

  return (
    <div className="week">
      <GettingStarted snapshot={s} friendCount={social.friends.length} go={go} />

      <RequestsToAnswer s={s} invites={plan.invites} />

      {nextTask ? (
        <section aria-labelledby="next-step">
          <h3 className="sr-only" id="next-step">Next step</h3>
          <NextCard task={nextTask} done={isDone(nextTask)} onPress={() => press(nextTask)} />
          {inPlace(nextTask)}
        </section>
      ) : (
        <p className="week-empty">Nothing to do right now. Log your hours when you have some.</p>
      )}

      {after.length > 0 && (
        <Section title="After that">
          <ul className="task-rows">
            {shownAfter.map(task => {
              const a = taskAction(task);
              const open = openRow === task.id;
              return (
                <li key={task.id} data-task={task.id} className={`task-row${isDone(task) ? ' just-done' : ''}`}>
                  <button type="button" className="task-row-head" aria-expanded={open} onClick={() => setOpenRow(open ? null : task.id)}>
                    <span data-dot="" className={`task-mark${isDone(task) ? ' done' : ''}`} aria-hidden="true">{isDone(task) && <CheckIcon size={14} stroke="var(--bg)" />}</span>
                    <span className="task-row-title">{task.title}{isDone(task) && <span className="sr-only"> (done)</span>}</span>
                    <span className="task-row-where">{taskWhere(a)}</span>
                    <Chevron open={open} />
                  </button>
                  {open && !isDone(task) && (
                    <div className="task-row-body reveal">
                      <p>{task.sub}</p>
                      {a && <button type="button" className="btn btn-secondary" onClick={() => press(task)}>{a.label}</button>}
                    </div>
                  )}
                  {inPlace(task)}
                </li>
              );
            })}
          </ul>
          {after.length > SHOWN_AFTER && (
            <button type="button" className="link-btn week-more" onClick={() => setShowAll(x => !x)}>{showAll ? 'Show fewer' : `Show all ${after.length}`}</button>
          )}
        </Section>
      )}

      <Waiting s={s} signing={plan.signing} go={go} />

      <Section title="Your timeline">
        <dl className="timeline-rows num">
          {timelineRows(s, target, t).map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
        </dl>
      </Section>

      {done.length > 0 && (
        <Section title="Done">
          <ul className="task-rows done-rows" role="status">
            {done.map(task => (
              <li key={task.id} className="task-row"><div className="task-row-head static"><span className="task-mark done" aria-hidden="true"><CheckIcon size={14} stroke="var(--bg)" /></span><span className="task-row-title">{task.title}</span></div></li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="week-section"><h3>{title}</h3>{children}</section>;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
    </svg>
  );
}

/** The one next step, as the large card with its button. */
function NextCard({ task, done, onPress }: { task: DerivedTask; done: boolean; onPress: () => void }) {
  const a = taskAction(task);
  return (
    <div data-task={task.id} className={`next-card${done ? ' just-done' : ''}`}>
      <div className="next-card-text">
        <h3 className="next-card-title">{task.title}</h3>
        <p>{task.sub}</p>
      </div>
      {a && (
        <button type="button" data-cta="" className="btn btn-primary next-card-btn" onClick={onPress} disabled={done} aria-label={done ? `${task.title}: done` : undefined}>
          {done ? <span key="done" className="icon-swap"><CheckIcon size={22} stroke="var(--on-action)" /></span> : <span key="todo" className="icon-swap">{a.label}</span>}
        </button>
      )}
    </div>
  );
}

/** Friend requests and trip invitations, each with Accept and Decline. */
function RequestsToAnswer({ s, invites }: { s: Snapshot; invites: DerivedTask[] }) {
  const { api, social } = useStore();
  const { busy, error, run } = useAsync();
  const trips = s.expeditionInvites.filter(inv => invites.some(t => t.id === 'inv-' + inv.expedition.id));
  // On success the store reloads and the request leaves the list. On failure it stays, with what went wrong.
  const answer = (what: string, fn: () => Promise<unknown>) => void run(async () => {
    try { await fn(); } catch (e) {
      const msg = errorMessage(e);
      throw new Error(`Couldn’t ${what}. ${/failed to fetch|network|load failed/i.test(msg) ? 'Check your connection and try again.' : msg}`);
    }
  });
  if (!social.requests.length && !trips.length) return null;
  return (
    <Section title="Requests to answer">
      <ul className="answer-rows">
        {social.requests.map(rq => (
          <li key={rq.id} className="answer-row">
            <Avatar name={rq.display_name} url={rq.avatar_url} size={36} />
            <span className="answer-text"><span><strong>{rq.display_name}</strong> wants to be friends</span><span className="answer-sub">{rq.school ? rq.school + ' · ' : ''}{timeAgo(rq.created_at)}</span></span>
            <span className="answer-actions">
              <button className="btn btn-ghost" disabled={busy} onClick={() => answer(`decline ${rq.display_name}’s request`, () => api.respondRequest(rq.id, false))}>Decline</button>
              <button className="btn btn-primary" disabled={busy} onClick={() => answer(`accept ${rq.display_name}’s request`, () => api.respondRequest(rq.id, true))}>Accept</button>
            </span>
          </li>
        ))}
        {trips.map(inv => (
          <li key={inv.expedition.id} className="answer-row">
            <span className="answer-text"><span><strong>{inv.invitedByName ?? 'A friend'}</strong> invited you to “{inv.expedition.name}”</span><span className="answer-sub">Accept to plan it together and have it count toward your expedition</span></span>
            <span className="answer-actions">
              <button className="btn btn-ghost" disabled={busy} onClick={() => answer(`decline the invitation to “${inv.expedition.name}”`, () => api.respondExpeditionInvite(inv.expedition.id, false))}>Decline</button>
              <button className="btn btn-primary" disabled={busy} onClick={() => answer(`accept the invitation to “${inv.expedition.name}”`, () => api.respondExpeditionInvite(inv.expedition.id, true))}>Accept</button>
            </span>
          </li>
        ))}
      </ul>
      {error && <Notice kind="block">{error}</Notice>}
    </Section>
  );
}

/** Open approval requests (expired links first) with Resend and Cancel request, and goals waiting on the advisor. */
function Waiting({ s, signing, go }: { s: Snapshot; signing: DerivedTask[]; go: ThisWeekProps['go'] }) {
  const { api } = useStore();
  const { busy, error, run } = useAsync();
  const [result, setResult] = useState<SendResult | null>(null);
  const rows = waitingRows(s);
  // A goal awaiting its advisor with no request out yet (marked before email approvals): offer to send it.
  const unsent = signing.filter(task => !rows.some(r => r.request.kind === 'goal' && r.request.items.some(i => s.goals.find(g => g.id === i.goal_id)?.area === task.id.slice(5))));
  if (!rows.length && !unsent.length) return null;
  return (
    <Section title="Waiting on someone">
      <ul className="answer-rows">
        {rows.map(r => (
          <li key={r.request.id} className={`answer-row${r.expired ? ' expired' : ''}`}>
            <span className="answer-text"><strong>{r.text}</strong><span className="answer-sub">{r.sent}</span></span>
            <span className="answer-actions">
              <button className="btn btn-ghost" disabled={busy} onClick={() => void run(async () => setResult(await api.resendApproval(r.request.id)))}>Resend</button>
              <button className="btn btn-ghost" disabled={busy}
                onClick={() => void askConfirm({ title: 'Cancel this request?', body: 'The link in the email stops working, and what was in it unlocks so you can change it and send it again.', confirm: 'Cancel request', cancel: 'Keep it', danger: true }).then(ok => { if (ok) void run(async () => { setResult(null); await api.cancelApproval(r.request.id); }); })}>
                Cancel request
              </button>
            </span>
          </li>
        ))}
        {unsent.map(task => (
          <li key={task.id} className="answer-row">
            <span className="answer-text"><strong>{task.title}</strong><span className="answer-sub">It isn’t with your advisor by email yet.</span></span>
            <span className="answer-actions">
              <button className="btn btn-secondary" onClick={() => go('goals', task.id.slice(5))}>Send to advisor</button>
            </span>
          </li>
        ))}
      </ul>
      {result && <ResultNotices result={result} />}
      {error && <Notice kind="block">{error}</Notice>}
    </Section>
  );
}

