// Reproduces the feature-test findings on the SQL as it was before the access-rules
// migration, so we know the fixes target the real causes. Loads only the legacy files.
import { describe, expect, it } from 'vitest';
import { makeDb, rejects, sqlFiles } from './harness';
import { befriend, daysFromNow, expedition, invite, activity } from './fixtures';

const legacy = () => makeDb({ files: sqlFiles().slice(0, 4) });

describe('before the access-rules migration', () => {
  it('accepting a trip fails with "more than one row" once you have two membership rows', async () => {
    const t = await legacy();
    const [ana, ben, cy] = [await t.createUser('Ana'), await t.createUser('Ben'), await t.createUser('Cy')];
    await befriend(t, ana, cy); await befriend(t, ben, cy);
    const x1 = await expedition(ana), x2 = await expedition(ben);
    await invite(ana, x1, cy); await invite(ben, x2, cy);
    // Two invitations are enough: the unqualified expedition_id in the policy matches both rows.
    await rejects(cy.q(`update expedition_members set status = 'accepted' where expedition_id = $1 and user_id = $2`, [x2, cy.id]), /more than one row/);
  });

  it('an accepted member can take over and delete a trip', async () => {
    const t = await legacy();
    const [ana, ben] = [await t.createUser('Ana'), await t.createUser('Ben')];
    await befriend(t, ana, ben);
    const x = await expedition(ana);
    await invite(ana, x, ben);
    await ben.q(`update expedition_members set status = 'accepted' where expedition_id = $1 and user_id = $2`, [x, ben.id]);
    await ben.q(`update expeditions set user_id = $1 where id = $2`, [ben.id, x]);
    await ben.q(`delete from expeditions where id = $1`, [x]);
    expect(await t.admin('select 1 from expeditions where id = $1', [x])).toHaveLength(0);
  });

  it('the recipient of a friend request can redirect it to someone else', async () => {
    const t = await legacy();
    const [ana, ben, cy] = [await t.createUser('Ana'), await t.createUser('Ben'), await t.createUser('Cy')];
    const [{ friend_code }] = await t.admin<{ friend_code: string }>('select friend_code from profiles where id = $1', [ben.id]);
    await ana.q('select send_friend_request($1)', [friend_code]);
    await ben.q(`update friendships set requester_id = $1, status = 'accepted' where addressee_id = $2`, [cy.id, ben.id]);
    expect(await t.admin(`select are_friends($1, $2) as f`, [cy.id, ben.id])).toEqual([{ f: true }]);
  });

  it('future-dated and pre-validated entries can be inserted directly', async () => {
    const t = await legacy();
    const ana = await t.createUser('Ana');
    const a = await activity(ana);
    await ana.q(`insert into entries (user_id, activity_id, date, hours, status) values ($1, $2, $3, 2, 'validated')`, [ana.id, a, daysFromNow(10)]);
    expect(await ana.q('select status from entries')).toEqual([{ status: 'validated' }]);
  });
});
