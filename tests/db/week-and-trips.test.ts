// "Hours this week" starts on Monday, and only an ended trip can be completed.
import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb, rejects, sqlFiles, type TestDb, type User } from './harness';
import { activity, befriend, expedition, invite } from './fixtures';

const MIGRATION = 'migrations/2026-12-29-week-and-completed-trips.sql';
const EARLY = /only be marked completed once it has ended/;

describe('hours this week', () => {
  let t: TestDb, ana: User, ben: User;
  beforeEach(async () => {
    t = await makeDb();
    [ana, ben] = [await t.createUser('Ana'), await t.createUser('Ben')];
    await befriend(t, ana, ben);
  });

  it('the week turns over at midnight Pacific, Sunday to Monday', async () => {
    const start = async (at: string) => (await t.admin<{ d: string }>('select week_start($1::timestamptz)::text as d', [at]))[0].d;
    expect(await start('2026-12-28T07:59:00Z')).toBe('2026-12-21');  // Sunday 23:59 in California
    expect(await start('2026-12-28T08:00:00Z')).toBe('2026-12-28');  // Monday 00:00
    expect(await start('2027-01-03T20:00:00Z')).toBe('2026-12-28');  // the next Sunday
  });

  it("counts from Monday and leaves out last week's Sunday", async () => {
    const a = await activity(ben);
    // Written as the owner, so the test also works on a Monday and before registration.
    await t.admin(`insert into entries (user_id, activity_id, date, hours) values ($1, $2, week_start(), 2), ($1, $2, week_start() - 1, 5)`, [ben.id, a]);
    const read = async () => (await ana.q<{ w: number; v: number }>('select week_hours::float as w, hours_vps::float as v from friend_summaries()'))[0];
    expect(await read()).toEqual({ w: 2, v: 7 });
    await t.runFiles(sqlFiles().filter(f => f.startsWith('migrations/')));
    expect(await read()).toEqual({ w: 2, v: 7 });
  });
});

describe('completed trips', () => {
  let t: TestDb, ana: User, ben: User;
  beforeEach(async () => {
    t = await makeDb();
    [ana, ben] = [await t.createUser('Ana'), await t.createUser('Ben')];
    await befriend(t, ana, ben);
  });
  const past = (u: User, status: string) => u.q(`insert into expeditions (user_id, name, start_date, end_date, status) values ($1, 'Past', current_date - 5, current_date - 2, $2)`, [u.id, status]);

  it('refuses completing a trip that has not ended, for the owner and members', async () => {
    const x = await expedition(ana);
    await invite(ana, x, ben);
    await ben.q(`update expedition_members set status = 'accepted' where user_id = $1`, [ben.id]);
    for (const u of [ana, ben]) await rejects(u.q(`update expeditions set status = 'completed' where id = $1`, [x]), EARLY);
    await rejects(ana.q(`insert into expeditions (user_id, name, start_date, end_date, status) values ($1, 'X', current_date, current_date + 5, 'completed')`, [ana.id]), EARLY);
  });

  it('allows an ended trip, but not moving its end into the future', async () => {
    await past(ana, 'planned');
    await ana.q(`update expeditions set status = 'completed'`);
    await rejects(ana.q(`update expeditions set end_date = current_date + 5`), EARLY);
    await past(ana, 'completed');
    expect(await t.admin(`select count(*)::int as n from expeditions where status = 'completed'`)).toEqual([{ n: 2 }]);
  });

  it('leaves trips completed early before the migration editable', async () => {
    const old = await makeDb({ files: sqlFiles().filter(f => f !== MIGRATION) });
    const cy = await old.createUser('Cy');
    const x = await expedition(cy);
    await cy.q(`update expeditions set status = 'completed' where id = $1`, [x]);
    await old.runFiles([MIGRATION]);
    await cy.q(`update expeditions set purpose = 'Learn to navigate' where id = $1`, [x]);
    await cy.q(`update expeditions set status = 'planned' where id = $1`, [x]);
    await rejects(cy.q(`update expeditions set status = 'completed' where id = $1`, [x]), EARLY);
  });
});
