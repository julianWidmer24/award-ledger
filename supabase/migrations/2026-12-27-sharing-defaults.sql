-- Award Ledger — sharing defaults and activity names in the shared log.
-- Run after 2026-12-26-2-approvals.sql. Safe to re-run.
--
-- 1. Written goals and the log become opt-in. Until now a missing "goals" or "logs"
--    key meant ON. Existing accounts keep exactly what they share today: their
--    current effective value is written out explicitly, once (recorded in
--    public.applied_backfills so a re-run never turns a newer account's sharing on).
--    From then on a missing key means OFF, and new accounts start with both off.
-- 2. friend_profile() honours the "Activity names" switch: when it is off, the
--    shared log shows the area and hours but not the activity's name.

-- ─── One-time backfills ─────────────────────────────────────────────────────
create table if not exists public.applied_backfills (
  name text primary key,
  applied_at timestamptz not null default now()
);
alter table public.applied_backfills enable row level security;  -- no policies: owner only
revoke all on public.applied_backfills from anon, authenticated;

do $$
begin
  if not exists (select 1 from public.applied_backfills where name = 'sharing-goals-logs-explicit') then
    update public.profiles
       set sharing = sharing || jsonb_build_object(
             'goals', coalesce((sharing ->> 'goals')::boolean, true),
             'logs',  coalesce((sharing ->> 'logs')::boolean, true))
     where not (sharing ? 'goals' and sharing ? 'logs');
    insert into public.applied_backfills (name) values ('sharing-goals-logs-explicit');
  end if;
end $$;

-- New accounts: every key written out, goals and log off.
alter table public.profiles alter column sharing
  set default '{"hours": true, "target": true, "week": true, "activities": false, "goals": false, "logs": false}';

-- ─── Friend profile ─────────────────────────────────────────────────────────
-- Same shape as before plus shares.activities; entries[].activity is null when
-- activity names are private.
create or replace function public.friend_profile(p_friend uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p public.profiles%rowtype;
  share_goals boolean; share_logs boolean; share_hours boolean; share_target boolean; share_acts boolean;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not public.are_friends(me, p_friend) then raise exception 'You can only view profiles of accepted friends'; end if;
  select * into p from public.profiles where id = p_friend;
  share_goals  := coalesce((p.sharing ->> 'goals')::boolean, false);
  share_logs   := coalesce((p.sharing ->> 'logs')::boolean, false);
  share_acts   := coalesce((p.sharing ->> 'activities')::boolean, false);
  share_hours  := coalesce((p.sharing ->> 'hours')::boolean, true);
  share_target := coalesce((p.sharing ->> 'target')::boolean, true);
  return jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'school', p.school, 'avatar_url', p.avatar_url,
    'registered_on', p.registered_on,
    'target_level', case when share_target then p.target_level end,
    'shares', jsonb_build_object('goals', share_goals, 'logs', share_logs, 'hours', share_hours, 'target', share_target, 'activities', share_acts),
    'hours', case when share_hours then coalesce((
        select jsonb_object_agg(x.area, x.h) from (
          select a.area::text as area, coalesce(sum(e.hours), 0) as h
          from public.activities a left join public.entries e on e.activity_id = a.id
          where a.user_id = p_friend group by a.area
        ) x), '{}'::jsonb) end,
    'goals', case when share_goals then coalesce((
        select jsonb_agg(jsonb_build_object('area', g.area, 'title', g.title, 'text', g.text, 'status', g.status, 'version', g.version, 'dated', g.dated) order by g.area)
        from public.goals g where g.user_id = p_friend), '[]'::jsonb) end,
    'entries', case when share_logs then coalesce((
        select jsonb_agg(jsonb_build_object('id', e.id, 'date', e.date, 'hours', e.hours, 'status', e.status,
                                            'activity', case when share_acts then a.name end, 'area', a.area)
                         order by e.date desc, e.created_at desc)
        from (select * from public.entries where user_id = p_friend order by date desc, created_at desc limit 80) e
        join public.activities a on a.id = e.activity_id), '[]'::jsonb) end
  );
end $$;
