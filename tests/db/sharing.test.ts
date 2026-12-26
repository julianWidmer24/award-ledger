// Phase 4: goals and log are opt-in for new accounts, existing accounts keep what they
// share, and the shared log honours the "Activity names" switch.
import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb, sqlFiles, type TestDb, type User } from './harness';
import { activity, befriend, today } from './fixtures';

const MIGRATION = 'migrations/2026-12-27-sharing-defaults.sql';

interface Fp { shares: Record<string, boolean>; goals: unknown[] | null; entries: { activity: string | null; area: string }[] | null }
const profileOf = async (viewer: User, friend: User) =>
  (await viewer.q<{ fp: Fp }>('select friend_profile($1) as fp', [friend.id]))[0].fp;
const sharingOf = async (t: TestDb, u: User) =>
  (await t.admin<{ sharing: Record<string, boolean> }>('select sharing from profiles where id = $1', [u.id]))[0].sharing;

async function logAndGoal(u: User) {
  const a = await activity(u, 'Food bank');
  await u.q(`update profiles set registered_on = current_date - 30 where id = $1`, [u.id]);
  await u.q(`insert into entries (user_id, activity_id, date, hours) values ($1, $2, $3, 2)`, [u.id, a, today()]);
  await u.q(`insert into goals (user_id, area, title, text) values ($1, 'vps', 'Serve', 'Two hours a week')`, [u.id]);
}

describe('existing accounts (made before the migration)', () => {
  let t: TestDb, ana: User, ben: User, cy: User;
  beforeEach(async () => {
    t = await makeDb({ files: sqlFiles().filter(f => f !== MIGRATION) });
    [ana, ben, cy] = [await t.createUser('Ana'), await t.createUser('Ben'), await t.createUser('Cy')];
    // Ben never touched the toggles; Cy had turned the log off.
    await t.admin(`update profiles set sharing = sharing || '{"logs": false}' where id = $1`, [cy.id]);
    await befriend(t, ana, ben); await befriend(t, ana, cy);
    await logAndGoal(ben); await logAndGoal(cy);
    await t.runFiles([MIGRATION]);
  });

  it('keep sharing what they shared before', async () => {
    expect(await sharingOf(t, ben)).toMatchObject({ goals: true, logs: true });
    expect(await sharingOf(t, cy)).toMatchObject({ goals: true, logs: false });
    const b = await profileOf(ana, ben);
    expect(b.shares).toMatchObject({ goals: true, logs: true, activities: false });
    expect(b.goals).toHaveLength(1);
    expect(b.entries).toHaveLength(1);
    const c = await profileOf(ana, cy);
    expect(c.shares.logs).toBe(false);
    expect(c.entries).toBeNull();
  });

  it('a re-run does not turn sharing back on for anyone', async () => {
    const dan = await t.createUser('Dan');
    await t.admin(`update profiles set sharing = '{}' where id = $1`, [dan.id]);   // keys removed entirely
    await t.admin(`update profiles set sharing = sharing || '{"goals": false}' where id = $1`, [ben.id]);
    await t.runFiles([MIGRATION]);
    expect(await sharingOf(t, dan)).toEqual({});
    expect((await sharingOf(t, ben)).goals).toBe(false);
  });

  it('the backfill table is not readable by users', async () => {
    await expect(ana.q('select * from applied_backfills')).rejects.toThrow(/permission denied/);
  });
});

describe('new accounts', () => {
  let t: TestDb, ana: User, ben: User;
  beforeEach(async () => {
    t = await makeDb();
    [ana, ben] = [await t.createUser('Ana'), await t.createUser('Ben')];
    await befriend(t, ana, ben);
    await logAndGoal(ben);
  });

  it('start with goals and log private, hours and pace shared', async () => {
    expect(await sharingOf(t, ben)).toEqual({ hours: true, target: true, week: true, activities: false, goals: false, logs: false });
    const fp = await profileOf(ana, ben);
    expect(fp.shares).toEqual({ goals: false, logs: false, hours: true, target: true, activities: false });
    expect(fp.goals).toBeNull();
    expect(fp.entries).toBeNull();
  });

  it('a missing key now means off', async () => {
    await t.admin(`update profiles set sharing = '{}' where id = $1`, [ben.id]);
    const fp = await profileOf(ana, ben);
    expect(fp.shares).toMatchObject({ goals: false, logs: false, hours: true, target: true });
  });
});

describe('activity names in the shared log', () => {
  let t: TestDb, ana: User, ben: User;
  beforeEach(async () => {
    t = await makeDb();
    [ana, ben] = [await t.createUser('Ana'), await t.createUser('Ben')];
    await befriend(t, ana, ben);
    await logAndGoal(ben);
    await ben.q(`update profiles set sharing = sharing || '{"logs": true}' where id = $1`, [ben.id]);
  });

  it('are hidden when "Activity names" is off; the area and hours still show', async () => {
    const fp = await profileOf(ana, ben);
    expect(fp.entries).toEqual([expect.objectContaining({ activity: null, area: 'vps', hours: 2 })]);
  });

  it('show when it is on', async () => {
    await ben.q(`update profiles set sharing = sharing || '{"activities": true}' where id = $1`, [ben.id]);
    const fp = await profileOf(ana, ben);
    expect(fp.entries).toEqual([expect.objectContaining({ activity: 'Food bank' })]);
  });

  it('stay hidden after re-running every migration in order', async () => {
    await t.runFiles(sqlFiles().filter(f => f.startsWith('migrations/')));
    expect((await profileOf(ana, ben)).entries?.[0].activity).toBeNull();
  });
});
