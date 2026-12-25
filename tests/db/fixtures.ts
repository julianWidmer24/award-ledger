// Small builders shared by the database tests.
import type { TestDb, User } from './harness';

export const today = () => new Date().toISOString().slice(0, 10);
export const daysFromNow = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

export async function befriend(t: TestDb, a: User, b: User) {
  const [{ friend_code }] = await t.admin<{ friend_code: string }>('select friend_code from profiles where id = $1', [b.id]);
  await a.q('select send_friend_request($1)', [friend_code]);
  await b.q(`update friendships set status = 'accepted' where requester_id = $1 and addressee_id = $2`, [a.id, b.id]);
}

export async function expedition(owner: User, name = 'Trip') {
  const [x] = await owner.q<{ id: string }>(
    `insert into expeditions (user_id, name, start_date, end_date) values ($1, $2, current_date + 30, current_date + 33) returning id`, [owner.id, name]);
  return x.id;
}

export async function invite(owner: User, expeditionId: string, friend: User) {
  await owner.q(`insert into expedition_members (expedition_id, user_id, role, status, invited_by) values ($1, $2, 'member', 'invited', $3)`, [expeditionId, friend.id, owner.id]);
}

export async function activity(u: User, name = 'Food bank', area = 'vps') {
  const [a] = await u.q<{ id: string }>(`insert into activities (user_id, area, name, validator_name) values ($1, $2, $3, 'Sam Lee') returning id`, [u.id, area, name]);
  return a.id;
}
