-- Award Ledger — access rules: closes the holes found in the December 2026 feature test.
-- Run in the Supabase SQL editor after 2026-09-16-social-feed.sql. Safe to re-run.
--
-- Why triggers and not column grants: schema.sql and older migrations run
-- `grant all on all tables ... to authenticated`, so re-running them would silently undo a
-- column-level revoke. A trigger cannot be granted away. Policies decide WHICH rows a user
-- may touch; the triggers below decide WHAT they may change in those rows.
--
-- Nothing here changes existing rows. Rules are checked only when a row is written.

-- ─── Who is "the server"? ───────────────────────────────────────────────────
-- App users reach the database through PostgREST as the `authenticated` (or `anon`) role.
-- Anything else is trusted code: the SQL editor (postgres), Edge Functions (service_role),
-- and `security definer` functions, which run as their owner.
create or replace function public.is_privileged()
returns boolean language sql stable set search_path = public as $$
  select current_user not in ('authenticated', 'anon');
$$;

-- ─── 1. Expedition members: only your own status (invited → accepted) and reflection ───
-- The old policy's subquery said `where m2.expedition_id = expedition_id`; inside the
-- subquery the bare name means m2.expedition_id, so it matched every trip the user was on
-- and failed with "more than one row returned by a subquery".
drop policy if exists "members: own row" on public.expedition_members;
create policy "members: own row" on public.expedition_members for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.guard_expedition_member_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_privileged() then return new; end if;
  if new.expedition_id is distinct from old.expedition_id
     or new.user_id    is distinct from old.user_id
     or new.role       is distinct from old.role
     or new.invited_by is distinct from old.invited_by
     or new.created_at is distinct from old.created_at then
    raise exception 'You can only accept an invitation or edit your own reflection'
      using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not (old.status = 'invited' and new.status = 'accepted') then
    raise exception 'An invitation can only change from invited to accepted' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_expedition_member_update on public.expedition_members;
create trigger guard_expedition_member_update before update on public.expedition_members
  for each row execute function public.guard_expedition_member_update();

-- ─── 2. Expeditions: members edit the plan, ownership never moves ───────────
create or replace function public.guard_expedition_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_privileged() then return new; end if;
  if new.id is distinct from old.id or new.user_id is distinct from old.user_id or new.created_at is distinct from old.created_at then
    raise exception 'A trip''s owner cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_expedition_update on public.expeditions;
create trigger guard_expedition_update before update on public.expeditions
  for each row execute function public.guard_expedition_update();

-- ─── 3. Friendships: the recipient may only accept ──────────────────────────
drop policy if exists "friendships: accept" on public.friendships;
create policy "friendships: accept" on public.friendships for update
  using (auth.uid() = addressee_id and status = 'pending')
  with check (auth.uid() = addressee_id and status = 'accepted');

create or replace function public.guard_friendship_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_privileged() then return new; end if;
  if new.id is distinct from old.id
     or new.requester_id is distinct from old.requester_id
     or new.addressee_id is distinct from old.addressee_id
     or new.created_at   is distinct from old.created_at then
    raise exception 'A friend request can only be accepted or declined' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not (old.status = 'pending' and new.status = 'accepted') then
    raise exception 'A friend request can only change from pending to accepted' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_friendship_update on public.friendships;
create trigger guard_friendship_update before update on public.friendships
  for each row execute function public.guard_friendship_update();

-- ─── 4. Entries: the log rules, enforced on the server ──────────────────────
-- "Today" is taken in UTC+14 (Pacific/Kiritimati), the first place on Earth to reach a
-- new date, so nobody in any time zone is blocked from logging today's session. The cost
-- is at most a day of slack for people west of there.
create or replace function public.latest_today()
returns date language sql stable as $$
  select (now() at time zone 'Pacific/Kiritimati')::date;
$$;

create or replace function public.guard_entry_write()
returns trigger language plpgsql set search_path = public as $$
declare
  reg date;
begin
  if public.is_privileged() then return new; end if;

  if tg_op = 'INSERT' and new.status <> 'logged' then
    raise exception 'New entries start as logged' using errcode = '42501';
  end if;

  -- The activity must be the participant's own.
  if (tg_op = 'INSERT' or new.activity_id is distinct from old.activity_id)
     and not exists (select 1 from public.activities a where a.id = new.activity_id and a.user_id = new.user_id) then
    raise exception 'That activity is not yours' using errcode = '42501';
  end if;

  -- Date rules apply when a date is written, so existing rows are never re-checked.
  if tg_op = 'INSERT' or new.date is distinct from old.date then
    if new.date > public.latest_today() then
      raise exception 'Sessions can only be logged once they have happened' using errcode = '23514';
    end if;
    select registered_on into reg from public.profiles where id = new.user_id;
    if reg is not null and new.date < reg then
      raise exception 'Hours before your registration date (%) do not count', to_char(reg, 'FMMonth FMDD, YYYY')
        using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_entry_write on public.entries;
create trigger guard_entry_write before insert or update on public.entries
  for each row execute function public.guard_entry_write();

grant execute on all functions in schema public to authenticated;
