// No more than 24 hours on one day, checked by the database.
import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb, rejects, sqlFiles, type TestDb, type User } from './harness';
import { activity, daysFromNow } from './fixtures';

const MIGRATION = 'migrations/2026-12-28-daily-hours.sql';
const LIMIT = /One day can't hold more than 24 hours/;

const register = (u: User) => u.q(`update profiles set registered_on = current_date - 60 where id = $1`, [u.id]);
const log = async (u: User, act: string, hours: number, date = daysFromNow(-1)) =>
  (await u.q<{ id: string }>(`insert into entries (user_id, activity_id, date, hours) values ($1, $2, $3, $4) returning id`, [u.id, act, date, hours]))[0].id;

describe('daily total', () => {
  let t: TestDb, ana: User, ben: User, a: string, b: string;
  beforeEach(async () => {
    t = await makeDb();
    [ana, ben] = [await t.createUser('Ana'), await t.createUser('Ben')];
    await register(ana); await register(ben);
    a = await activity(ana, 'Food bank'); b = await activity(ana, 'Running', 'pf');
  });

  it('allows exactly 24 h across areas', async () => {
    await log(ana, a, 20); await log(ana, b, 4);
    expect(await t.admin(`select sum(hours)::float as h from entries where user_id = $1`, [ana.id])).toEqual([{ h: 24 }]);
  });

  it('refuses a new entry that goes past 24 h, naming the total', async () => {
    await log(ana, a, 20);
    await rejects(log(ana, b, 4.5), /That makes 24\.5 h on .*One day can't hold more than 24 hours/);
  });

  it('refuses raising hours or moving an entry onto a full day', async () => {
    await log(ana, a, 20);
    const same = await log(ana, b, 3);
    await rejects(ana.q(`update entries set hours = 5 where id = $1`, [same]), LIMIT);
    const other = await log(ana, b, 6, daysFromNow(-2));
    await rejects(ana.q(`update entries set date = $1 where id = $2`, [daysFromNow(-1), other]), LIMIT);
  });

  it("doesn't count another participant's hours", async () => {
    await log(ana, a, 20);
    const c = await activity(ben, 'Food bank');
    await log(ben, c, 20);
    expect(await t.admin(`select count(*)::int as n from entries`)).toEqual([{ n: 2 }]);
  });

  it('editing an entry does not count it twice', async () => {
    const id = await log(ana, a, 20);
    await ana.q(`update entries set hours = 24 where id = $1`, [id]);
    expect(await t.admin(`select hours::float as h from entries where id = $1`, [id])).toEqual([{ h: 24 }]);
  });
});

describe('days already over 24 h before the migration', () => {
  it('still allow description edits and lowering hours, but not raising', async () => {
    const t = await makeDb({ files: sqlFiles().filter(f => f !== MIGRATION) });
    const ana = await t.createUser('Ana');
    await register(ana);
    const a = await activity(ana);
    const x = await log(ana, a, 20), y = await log(ana, a, 10);
    await t.runFiles([MIGRATION]);
    await ana.q(`update entries set description = 'Inventory' where id = $1`, [x]);
    await ana.q(`update entries set hours = 8 where id = $1`, [y]);
    await rejects(ana.q(`update entries set hours = 9 where id = $1`, [y]), LIMIT);
  });
});

it('survives re-running every migration in order', async () => {
  const t = await makeDb();
  const ana = await t.createUser('Ana');
  await register(ana);
  await t.runFiles(sqlFiles().filter(f => f.startsWith('migrations/')));
  const a = await activity(ana);
  await log(ana, a, 20);
  await rejects(log(ana, a, 5), LIMIT);
});
