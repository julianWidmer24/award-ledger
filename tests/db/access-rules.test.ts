// Phase 1: each hole from the feature test is closed, and the everyday flows still work.
import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb, readSql, rejects, sqlFiles, type TestDb, type User } from './harness';
import { activity, befriend, daysFromNow, expedition, invite, today } from './fixtures';

let t: TestDb, ana: User, ben: User, cy: User;
beforeEach(async () => {
  t = await makeDb();
  [ana, ben, cy] = [await t.createUser('Ana'), await t.createUser('Ben'), await t.createUser('Cy')];
});

const accept = (u: User, x: string) => u.q(`update expedition_members set status = 'accepted' where expedition_id = $1 and user_id = $2`, [x, u.id]);

describe('expedition members', () => {
  it('can join a second trip and save a reflection on each', async () => {
    await befriend(t, ana, cy); await befriend(t, ben, cy);
    const x1 = await expedition(ana, 'One'), x2 = await expedition(ben, 'Two');
    await invite(ana, x1, cy); await invite(ben, x2, cy);
    await accept(cy, x1); await accept(cy, x2);
    await cy.q(`update expedition_members set reflection = 'Great' where expedition_id = $1 and user_id = $2`, [x1, cy.id]);
    await cy.q(`update expedition_members set reflection = 'Cold' where expedition_id = $1 and user_id = $2`, [x2, cy.id]);
    const rows = await cy.q<{ status: string; reflection: string }>(`select status, reflection from expedition_members where user_id = $1 order by reflection`, [cy.id]);
    expect(rows).toEqual([{ status: 'accepted', reflection: 'Cold' }, { status: 'accepted', reflection: 'Great' }]);
  });

  it('cannot promote themselves to owner', async () => {
    await befriend(t, ana, ben);
    const x = await expedition(ana); await invite(ana, x, ben); await accept(ben, x);
    await rejects(ben.q(`update expedition_members set role = 'owner' where expedition_id = $1 and user_id = $2`, [x, ben.id]), /only accept an invitation/);
  });

  it('cannot move their row to another trip or reset accepted to invited', async () => {
    await befriend(t, ana, ben);
    const x = await expedition(ana), other = await expedition(ana, 'Other');
    await invite(ana, x, ben); await accept(ben, x);
    await rejects(ben.q(`update expedition_members set expedition_id = $1 where expedition_id = $2 and user_id = $3`, [other, x, ben.id]), /only accept an invitation/);
    await rejects(ben.q(`update expedition_members set status = 'invited' where expedition_id = $1 and user_id = $2`, [x, ben.id]), /invited to accepted/);
  });

  it("cannot edit someone else's membership row", async () => {
    await befriend(t, ana, ben); await befriend(t, ana, cy);
    const x = await expedition(ana); await invite(ana, x, ben); await invite(ana, x, cy); await accept(ben, x);
    await ben.q(`update expedition_members set status = 'accepted' where expedition_id = $1 and user_id = $2`, [x, cy.id]);
    expect(await t.admin(`select status from expedition_members where expedition_id = $1 and user_id = $2`, [x, cy.id])).toEqual([{ status: 'invited' }]);
  });
});

describe('expeditions', () => {
  it('an accepted member can edit the plan but not take ownership', async () => {
    await befriend(t, ana, ben);
    const x = await expedition(ana); await invite(ana, x, ben); await accept(ben, x);
    await ben.q(`update expeditions set purpose = 'Map the ridge', itinerary = '[{"day":"1","route":"A","miles":"5","camp":"B"}]' where id = $1`, [x]);
    expect(await t.admin(`select purpose from expeditions where id = $1`, [x])).toEqual([{ purpose: 'Map the ridge' }]);
    await rejects(ben.q(`update expeditions set user_id = $1 where id = $2`, [ben.id, x]), /owner cannot be changed/);
  });

  it('a member cannot delete the trip; the owner can', async () => {
    await befriend(t, ana, ben);
    const x = await expedition(ana); await invite(ana, x, ben); await accept(ben, x);
    await ben.q(`delete from expeditions where id = $1`, [x]);
    expect(await t.admin('select 1 from expeditions where id = $1', [x])).toHaveLength(1);
    await ana.q(`delete from expeditions where id = $1`, [x]);
    expect(await t.admin('select 1 from expeditions where id = $1', [x])).toHaveLength(0);
  });

  it('the owner cannot hand the trip to someone either', async () => {
    const x = await expedition(ana);
    await rejects(ana.q(`update expeditions set user_id = $1 where id = $2`, [ben.id, x]), /owner cannot be changed|row-level security/);
  });
});

describe('friendships', () => {
  const request = async (from: User, to: User) => {
    const [{ friend_code }] = await t.admin<{ friend_code: string }>('select friend_code from profiles where id = $1', [to.id]);
    await from.q('select send_friend_request($1)', [friend_code]);
  };

  it('the recipient can accept', async () => {
    await request(ana, ben);
    await ben.q(`update friendships set status = 'accepted' where addressee_id = $1`, [ben.id]);
    expect(await t.admin('select are_friends($1, $2) as f', [ana.id, ben.id])).toEqual([{ f: true }]);
  });

  it('the recipient cannot redirect the request to someone else', async () => {
    await request(ana, ben);
    await rejects(ben.q(`update friendships set requester_id = $1, status = 'accepted' where addressee_id = $2`, [cy.id, ben.id]), /only be accepted or declined/);
    expect(await t.admin('select are_friends($1, $2) as f', [cy.id, ben.id])).toEqual([{ f: false }]);
  });

  it('the requester cannot accept their own request', async () => {
    await request(ana, ben);
    await ana.q(`update friendships set status = 'accepted' where requester_id = $1`, [ana.id]);
    expect(await t.admin('select are_friends($1, $2) as f', [ana.id, ben.id])).toEqual([{ f: false }]);
  });

  it('either side can still remove the friendship', async () => {
    await befriend(t, ana, ben);
    await ana.q(`delete from friendships where requester_id = $1`, [ana.id]);
    expect(await t.admin('select are_friends($1, $2) as f', [ana.id, ben.id])).toEqual([{ f: false }]);
  });
});

describe('entries', () => {
  const insert = (u: User, a: string, date: string, extra = '') =>
    u.q(`insert into entries (user_id, activity_id, date, hours${extra ? ', status' : ''}) values ($1, $2, $3, 2${extra ? `, '${extra}'` : ''})`, [u.id, a, date]);

  it("today's and past entries save as logged", async () => {
    const a = await activity(ana);
    await insert(ana, a, today()); await insert(ana, a, daysFromNow(-5));
    expect(await ana.q('select status from entries')).toEqual([{ status: 'logged' }, { status: 'logged' }]);
  });

  it('rejects future dates beyond every time zone', async () => {
    const a = await activity(ana);
    await rejects(insert(ana, a, daysFromNow(3)), /once they have happened/);
  });

  it('rejects dates before registration', async () => {
    await ana.q(`update profiles set registered_on = current_date - 10 where id = $1`, [ana.id]);
    const a = await activity(ana);
    await rejects(insert(ana, a, daysFromNow(-20)), /before your registration date/);
    await insert(ana, a, daysFromNow(-5));
  });

  it('rejects entries created already sent or validated', async () => {
    const a = await activity(ana);
    await rejects(insert(ana, a, today(), 'validated'), /start as logged/);
    await rejects(insert(ana, a, today(), 'sent'), /start as logged/);
  });

  it("rejects attaching an entry to someone else's activity", async () => {
    const theirs = await activity(ben);
    await rejects(insert(ana, theirs, today()), /not yours/);
  });

  it('rejects moving an existing entry into the future', async () => {
    const a = await activity(ana);
    await insert(ana, a, today());
    await rejects(ana.q(`update entries set date = $1`, [daysFromNow(5)]), /once they have happened/);
  });

  it('leaves existing rows that break the new rules alone, and still lets them be edited', async () => {
    const a = await activity(ana);
    // Rows written before the migration (simulated as the owner, which skips the checks).
    await t.admin(`insert into entries (user_id, activity_id, date, hours, status) values ($1, $2, $3, 3, 'validated')`, [ana.id, a, daysFromNow(10)]);
    await ana.q(`update entries set description = 'note'`);
    expect(await ana.q('select status, description from entries')).toEqual([{ status: 'validated', description: 'note' }]);
  });
});

// schema.sql itself cannot be re-run once the migrations are in (it fails on a changed
// function return type and rolls back). The risky part is its policy-and-grant section, which
// recreates the old friendship policy and re-runs `grant all`, so run that part on its own.
const schemaPoliciesAndGrants = () => readSql('schema.sql').split(/^-- ─── Row-level security.*$/m)[1];

describe('re-running older SQL', () => {
  it('schema.sql cannot be re-run on an existing database (pre-existing; it rolls back)', async () => {
    await rejects(t.runFiles(['schema.sql']), /cannot change return type/);
  });

  it("does not reopen any hole after schema.sql's policies and grants and the older migrations run again", async () => {
    await t.db.exec(schemaPoliciesAndGrants());
    await t.runFiles(sqlFiles().filter(f => f.startsWith('migrations/2026-09-16')));
    await befriend(t, ana, ben);
    const x = await expedition(ana); await invite(ana, x, ben);
    await t.admin(`update expedition_members set status = 'accepted' where expedition_id = $1 and user_id = $2`, [x, ben.id]);
    await rejects(ben.q(`update expeditions set user_id = $1 where id = $2`, [ben.id, x]), /owner cannot be changed/);
    await rejects(ben.q(`update expedition_members set role = 'owner' where expedition_id = $1 and user_id = $2`, [x, ben.id]), /only accept an invitation/);
    const [{ friend_code }] = await t.admin<{ friend_code: string }>('select friend_code from profiles where id = $1', [cy.id]);
    await ana.q('select send_friend_request($1)', [friend_code]);
    await rejects(cy.q(`update friendships set requester_id = $1 where addressee_id = $2`, [ben.id, cy.id]), /only be accepted or declined/);
    const a = await activity(ana);
    await rejects(ana.q(`insert into entries (user_id, activity_id, date, hours, status) values ($1, $2, current_date, 1, 'validated')`, [ana.id, a]), /start as logged/);
  });

  it('running every migration again in order leaves everything working', async () => {
    await t.runFiles(sqlFiles().filter(f => f.startsWith('migrations/')));
    await befriend(t, ana, cy); await befriend(t, ben, cy);
    const x1 = await expedition(ana), x2 = await expedition(ben);
    await invite(ana, x1, cy); await invite(ben, x2, cy);
    await accept(cy, x1); await accept(cy, x2);
  });
});
