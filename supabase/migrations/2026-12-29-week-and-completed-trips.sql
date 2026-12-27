-- Award Ledger — "Hours this week" starts on Monday, and a trip is completed only once it has ended.
-- Run after 2026-12-28-daily-hours.sql. Safe to re-run. Changes no existing rows.

-- ─── 1. Friends' "Hours this week" resets on Monday ─────────────────────────
-- It counted the last seven days, while the app says it resets Monday. The database clock is
-- UTC, where Monday starts on Sunday afternoon in the US, so the week turns over at midnight
-- Pacific time instead.
create or replace function public.week_start(p_now timestamptz default now())
returns date language sql stable as $$
  select date_trunc('week', p_now at time zone 'America/Los_Angeles')::date;
$$;

-- Same as in 2026-09-16-photos-and-resources.sql except for the week's first day.
create or replace function public.friend_summaries()
returns table (
  friendship_id uuid, id uuid, display_name text, school text, avatar_url text, target_level text, registered_on date,
  hours_vps numeric, hours_pd numeric, hours_pf numeric, week_hours numeric, last_logged date, activity_names text[]
)
language sql stable security definer set search_path = public as $$
  with fr as (
    select f.id as friendship_id,
           case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end as fid
    from public.friendships f
    where f.status = 'accepted' and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
  ),
  hrs as (
    select e.user_id, a.area, sum(e.hours) as h,
           sum(e.hours) filter (where e.date >= public.week_start()) as wk,
           max(e.date) as last
    from public.entries e
    join public.activities a on a.id = e.activity_id
    where e.user_id in (select fid from fr)
    group by e.user_id, a.area
  ),
  agg as (
    select user_id,
           sum(h) filter (where area = 'vps') as vps,
           sum(h) filter (where area = 'pd') as pd,
           sum(h) filter (where area = 'pf') as pf,
           sum(wk) as wk, max(last) as last
    from hrs group by user_id
  )
  select fr.friendship_id, p.id, p.display_name, p.school, p.avatar_url,
         case when coalesce((p.sharing ->> 'target')::boolean, true) then p.target_level end,
         p.registered_on,
         case when coalesce((p.sharing ->> 'hours')::boolean, true) then coalesce(agg.vps, 0) end,
         case when coalesce((p.sharing ->> 'hours')::boolean, true) then coalesce(agg.pd, 0) end,
         case when coalesce((p.sharing ->> 'hours')::boolean, true) then coalesce(agg.pf, 0) end,
         case when coalesce((p.sharing ->> 'week')::boolean, true) then coalesce(agg.wk, 0) end,
         agg.last,
         case when coalesce((p.sharing ->> 'activities')::boolean, false)
              then (select array_agg(a.name order by a.name) from public.activities a where a.user_id = p.id and not a.archived) end
  from fr
  join public.profiles p on p.id = fr.fid
  left join agg on agg.user_id = p.id
  order by p.display_name;
$$;

-- ─── 2. No "Completed" for a trip that has not ended ────────────────────────
-- Checked when the status or end date is written, so existing trips can still be edited.
-- latest_today() is the most advanced date on Earth (2026-12-25-access-rules.sql), so no
-- time zone is refused on the trip's last day. The app checks the person's own date.
create or replace function public.guard_expedition_completed()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_privileged() or new.status <> 'completed' then return new; end if;
  if tg_op = 'UPDATE' and (new.status, new.end_date) is not distinct from (old.status, old.end_date) then return new; end if;
  if new.end_date > public.latest_today() then
    raise exception 'A trip can only be marked completed once it has ended' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists guard_expedition_completed on public.expeditions;
create trigger guard_expedition_completed before insert or update on public.expeditions
  for each row execute function public.guard_expedition_completed();

grant execute on all functions in schema public to authenticated;
