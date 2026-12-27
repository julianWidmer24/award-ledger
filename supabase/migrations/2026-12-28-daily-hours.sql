-- Award Ledger — at most 24 hours logged on one day.
-- Run after 2026-12-27-sharing-defaults.sql. Safe to re-run.
--
-- Each entry was already limited to 24 h, but several entries on the same date
-- could add up to more. This refuses a write that would take one participant's
-- day past 24 h. It only checks when an entry's date, hours or owner change, so
-- a day that is already over 24 h never blocks editing a description, and
-- lowering hours on such a day is always allowed.
-- Its own trigger, so re-running older files cannot drop it.

create or replace function public.guard_entry_day_total()
returns trigger language plpgsql set search_path = public as $$
declare total numeric;
begin
  if tg_op = 'UPDATE' then
    if (new.date, new.hours, new.user_id) is not distinct from (old.date, old.hours, old.user_id) then return new; end if;
    if new.date = old.date and new.user_id = old.user_id and new.hours <= old.hours then return new; end if;
  end if;

  -- Two saves for the same day at once must not both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('entry-day:' || new.user_id::text || ':' || new.date::text, 0));

  select coalesce(sum(e.hours), 0) + new.hours into total
  from public.entries e
  where e.user_id = new.user_id and e.date = new.date and e.id <> new.id;

  if total > 24 then
    raise exception 'That makes % h on %. One day can''t hold more than 24 hours.',
      trim_scale(total), to_char(new.date, 'FMMonth FMDD, YYYY')
      using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists guard_entry_day_total on public.entries;
create trigger guard_entry_day_total before insert or update on public.entries
  for each row execute function public.guard_entry_day_total();
