-- Award Ledger — email approvals, part 2 of 2: requests, decisions and the rules around them.
-- Run in the Supabase SQL editor after 2026-12-26-1-approval-statuses.sql. Safe to re-run.
--
-- How it fits together
--   • A participant sends logged entries (grouped by validator) or a goal version (to the
--     advisor). The `approvals` Edge Function calls approval_create_*, emails a link holding a
--     random token, then calls approval_mark_sent (or approval_mark_failed if the email failed).
--   • Only a SHA-256 hash of each token is stored. The approval page calls approval_view and
--     approval_respond with the token; both reveal and change only that one request.
--   • Nobody signed in to the app can set validated/signed: triggers refuse it, and only the
--     functions here (running as the database owner) can.
--   • Existing validated/signed rows have no approval_item_id. The app shows them as
--     "self-reported"; nothing here changes them.
--
-- The approval tables have row-level security turned on and NO policies for app users, so a
-- re-run of an older `grant all ... to authenticated` still gives them no rows. Participants
-- read their own requests through my_approvals().

-- ─── Email addresses for approvers ──────────────────────────────────────────
alter table public.activities add column if not exists validator_email text;
alter table public.profiles   add column if not exists advisor_email text;

create or replace function public.is_email(v text)
returns boolean language sql immutable as $$
  select v ~ '^[^@\s<>()",;]+@[^@\s<>()",;]+\.[^@\s<>()",;]{2,}$' and char_length(v) <= 254;
$$;

do $$ begin
  alter table public.activities add constraint activities_validator_email_check
    check (validator_email is null or public.is_email(validator_email));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_advisor_email_check
    check (advisor_email is null or public.is_email(advisor_email));
exception when duplicate_object then null; end $$;

-- ─── Requests, the items in them, and their links ───────────────────────────
-- Designed so a future mentor account can claim past requests by verified email:
-- approver_email is stored lowercased and indexed.
create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('entries', 'goal')),
  approver_role text not null check (approver_role in ('validator', 'advisor')),
  approver_email text not null check (approver_email = lower(approver_email) and public.is_email(approver_email)),
  approver_name text,                       -- the name the participant has on file
  status text not null default 'sending' check (status in ('sending', 'sent', 'completed', 'cancelled', 'failed')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,                      -- last successful email
  responded_at timestamptz,
  responder_name text,                      -- the name the approver typed to confirm
  closed_at timestamptz,
  error text
);
create index if not exists approval_requests_user_idx on public.approval_requests (user_id, created_at desc);
create index if not exists approval_requests_email_idx on public.approval_requests (approver_email);

create table if not exists public.approval_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.approval_requests (id) on delete cascade,
  entry_id uuid references public.entries (id) on delete set null,
  goal_id uuid references public.goals (id) on delete set null,
  position int not null default 0,
  snapshot jsonb not null,                  -- exactly what the approver was shown
  decision text check (decision in ('approved', 'returned')),
  note text check (char_length(note) <= 1000),
  decided_at timestamptz
);
create index if not exists approval_items_request_idx on public.approval_items (request_id, position);
create index if not exists approval_items_entry_idx on public.approval_items (entry_id);
create index if not exists approval_items_goal_idx on public.approval_items (goal_id);

-- One row per emailed link. Resending adds a row and marks the older ones replaced.
create table if not exists public.approval_tokens (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.approval_requests (id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  replaced_at timestamptz
);
create index if not exists approval_tokens_request_idx on public.approval_tokens (request_id);

alter table public.entries add column if not exists approval_item_id uuid references public.approval_items (id) on delete set null;
alter table public.goals   add column if not exists approval_item_id uuid references public.approval_items (id) on delete set null;

alter table public.approval_requests enable row level security;
alter table public.approval_items enable row level security;
alter table public.approval_tokens enable row level security;
revoke all on public.approval_requests, public.approval_items, public.approval_tokens from anon, authenticated;

-- ─── Helpers ────────────────────────────────────────────────────────────────
-- Server-only functions call this first. It reads the caller's role from the request, not
-- from grants, so re-running `grant execute on all functions ... to authenticated` cannot open
-- them up. Edge Functions arrive as service_role; the SQL editor has no role set ('none').
create or replace function public.require_service()
returns void language plpgsql stable set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or current_setting('role') not in ('authenticated', 'anon') then
    return;
  end if;
  raise exception 'Only the server can do that' using errcode = '42501';
end $$;

create or replace function public.entry_in_open_request(p_entry uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.approval_items i join public.approval_requests r on r.id = i.request_id
    where i.entry_id = p_entry and r.status in ('sending', 'sent'));
$$;

create or replace function public.goal_in_open_request(p_goal uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.approval_items i join public.approval_requests r on r.id = i.request_id
    where i.goal_id = p_goal and r.status in ('sending', 'sent'));
$$;

-- Limit: 10 approval emails an hour and 30 a day per participant, counting resends.
create or replace function public.approval_check_rate(p_user uuid, p_new int)
returns void language plpgsql stable security definer set search_path = public as $$
declare h int; d int;
begin
  select count(*) filter (where t.created_at > now() - interval '1 hour'),
         count(*) filter (where t.created_at > now() - interval '1 day')
    into h, d
  from public.approval_tokens t join public.approval_requests r on r.id = t.request_id
  where r.user_id = p_user;
  if h + p_new > 10 then raise exception 'You can send up to 10 approval emails an hour. Please try again later.' using errcode = '54000'; end if;
  if d + p_new > 30 then raise exception 'You can send up to 30 approval emails a day. Please try again tomorrow.' using errcode = '54000'; end if;
end $$;

-- A new link for a request: 32 random bytes from pgcrypto, hex-encoded. Returns the token
-- itself exactly once, to the Edge Function that emails it; only its hash is kept.
create or replace function public.approval_new_token(p_request uuid, out token_id uuid, out token text)
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  token := encode(gen_random_bytes(32), 'hex');
  insert into public.approval_tokens (request_id, token_hash, expires_at)
  values (p_request, sha256(convert_to(token, 'UTF8')), now() + interval '30 days')
  returning id into token_id;
end $$;

create or replace function public.approval_items_json(p_request uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'snapshot', i.snapshot) order by i.position), '[]'::jsonb)
  from public.approval_items i where i.request_id = p_request;
$$;

-- ─── Creating requests (server only) ────────────────────────────────────────
create or replace function public.approval_create_entries(p_user uuid, p_entry_ids uuid[])
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  ids uuid[] := array(select distinct unnest(p_entry_ids));
  me_email text; who text; bad text; groups int;
  grp record; req uuid; tk record; out jsonb := '[]';
begin
  perform public.require_service();
  if cardinality(ids) = 0 then raise exception 'Choose at least one entry to send'; end if;

  perform 1 from public.entries where id = any(ids) for update;
  if (select count(*) from public.entries where id = any(ids) and user_id = p_user) <> cardinality(ids) then
    raise exception 'Some of those entries are not yours' using errcode = '42501';
  end if;

  select a.name into bad from public.entries e join public.activities a on a.id = e.activity_id
  where e.id = any(ids) and (e.status = 'validated' or public.entry_in_open_request(e.id)) limit 1;
  if found then raise exception 'An entry for % is already validated or out for approval', bad; end if;

  select a.name into bad from public.entries e join public.activities a on a.id = e.activity_id
  where e.id = any(ids) and a.validator_email is null limit 1;
  if found then raise exception 'Add an email address for the validator of %', bad; end if;

  select lower(email) into me_email from auth.users where id = p_user;
  if exists (select 1 from public.entries e join public.activities a on a.id = e.activity_id
             where e.id = any(ids) and lower(a.validator_email) = me_email) then
    raise exception '% is your own account email. A validator must be someone else.', me_email;
  end if;

  select count(distinct lower(a.validator_email)) into groups
  from public.entries e join public.activities a on a.id = e.activity_id where e.id = any(ids);
  perform public.approval_check_rate(p_user, groups);

  select display_name into who from public.profiles where id = p_user;

  for grp in
    select lower(a.validator_email) as email, min(a.validator_name) as name
    from public.entries e join public.activities a on a.id = e.activity_id
    where e.id = any(ids) group by lower(a.validator_email) order by 1
  loop
    insert into public.approval_requests (user_id, kind, approver_role, approver_email, approver_name)
    values (p_user, 'entries', 'validator', grp.email, grp.name) returning id into req;

    insert into public.approval_items (request_id, entry_id, position, snapshot)
    select req, e.id, row_number() over (order by e.date, e.created_at),
           jsonb_build_object('entry_id', e.id, 'activity_id', a.id, 'date', e.date, 'hours', e.hours,
                              'activity', a.name, 'area', a.area, 'description', e.description,
                              'validator_name', a.validator_name, 'validator_title', a.validator_title)
    from public.entries e join public.activities a on a.id = e.activity_id
    where e.id = any(ids) and lower(a.validator_email) = grp.email;

    select * into tk from public.approval_new_token(req);
    out := out || jsonb_build_object('request_id', req, 'token_id', tk.token_id, 'token', tk.token,
                                     'approver_email', grp.email, 'approver_name', grp.name,
                                     'items', public.approval_items_json(req));
  end loop;

  return jsonb_build_object('participant', who, 'kind', 'entries', 'requests', out);
end $$;

create or replace function public.approval_create_goal(p_user uuid, p_goal uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  g public.goals%rowtype; p public.profiles%rowtype; me_email text; req uuid; tk record;
begin
  perform public.require_service();
  select * into g from public.goals where id = p_goal and user_id = p_user for update;
  if not found then raise exception 'That goal is not yours' using errcode = '42501'; end if;
  if g.status not in ('draft', 'returned', 'awaiting') or public.goal_in_open_request(g.id) then
    raise exception 'This goal version is already signed or with your advisor';
  end if;
  if btrim(g.title) = '' or btrim(g.text) = '' then raise exception 'Write the goal before sending it'; end if;

  select * into p from public.profiles where id = p_user;
  if p.advisor_email is null then raise exception 'Add your advisor''s email address first'; end if;
  select lower(email) into me_email from auth.users where id = p_user;
  if lower(p.advisor_email) = me_email then
    raise exception '% is your own account email. Your advisor must be someone else.', me_email;
  end if;
  perform public.approval_check_rate(p_user, 1);

  insert into public.approval_requests (user_id, kind, approver_role, approver_email, approver_name)
  values (p_user, 'goal', 'advisor', lower(p.advisor_email), p.advisor_name) returning id into req;
  insert into public.approval_items (request_id, goal_id, snapshot)
  values (req, g.id, jsonb_build_object('goal_id', g.id, 'area', g.area, 'title', g.title, 'text', g.text, 'version', g.version));
  select * into tk from public.approval_new_token(req);

  return jsonb_build_object('participant', p.display_name, 'kind', 'goal', 'requests', jsonb_build_array(
    jsonb_build_object('request_id', req, 'token_id', tk.token_id, 'token', tk.token,
                       'approver_email', lower(p.advisor_email), 'approver_name', p.advisor_name,
                       'items', public.approval_items_json(req))));
end $$;

-- After the email went out: mark the entries sent / the goal awaiting. Refuses if anything
-- changed since the snapshot, so an approval always matches what was approved.
create or replace function public.approval_mark_sent(p_request uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.approval_requests%rowtype; n int; expected int;
begin
  perform public.require_service();
  update public.approval_requests set status = 'sent', sent_at = now()
  where id = p_request and status = 'sending' returning * into r;
  if not found then raise exception 'That request is not waiting to be sent'; end if;

  select count(*) into expected from public.approval_items where request_id = p_request;
  if r.kind = 'entries' then
    update public.entries e set status = 'sent'
    from public.approval_items i
    where i.request_id = p_request and i.entry_id = e.id
      and e.status in ('logged', 'returned', 'sent')
      and e.date = (i.snapshot ->> 'date')::date and e.hours = (i.snapshot ->> 'hours')::numeric
      and e.activity_id = (i.snapshot ->> 'activity_id')::uuid
      and coalesce(e.description, '') = coalesce(i.snapshot ->> 'description', '');
  else
    update public.goals g set status = 'awaiting', updated_at = now()
    from public.approval_items i
    where i.request_id = p_request and i.goal_id = g.id
      and g.status in ('draft', 'returned', 'awaiting') and g.version = (i.snapshot ->> 'version')::int
      and g.title = i.snapshot ->> 'title' and g.text = i.snapshot ->> 'text';
  end if;
  get diagnostics n = row_count;
  if n <> expected then raise exception 'Something changed while sending. Please try again.'; end if;
end $$;

create or replace function public.approval_mark_failed(p_request uuid, p_error text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_service();
  update public.approval_requests set status = 'failed', error = left(p_error, 500), closed_at = now()
  where id = p_request and status = 'sending';
  update public.approval_tokens set replaced_at = now() where request_id = p_request and replaced_at is null;
end $$;

-- Resend: a new link for a request that is still out. The old link stops working only once
-- the new email has gone out (approval_resend_done), so a failed resend leaves the old one live.
create or replace function public.approval_resend(p_user uuid, p_request uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare r public.approval_requests%rowtype; tk record;
begin
  perform public.require_service();
  select * into r from public.approval_requests where id = p_request and user_id = p_user for update;
  if not found then raise exception 'That request is not yours' using errcode = '42501'; end if;
  if r.status <> 'sent' then raise exception 'Only a request that is still waiting can be resent'; end if;
  perform public.approval_check_rate(p_user, 1);
  select * into tk from public.approval_new_token(r.id);
  return jsonb_build_object('participant', (select display_name from public.profiles where id = p_user), 'kind', r.kind,
    'requests', jsonb_build_array(jsonb_build_object('request_id', r.id, 'token_id', tk.token_id, 'token', tk.token,
      'approver_email', r.approver_email, 'approver_name', r.approver_name, 'items', public.approval_items_json(r.id))));
end $$;

create or replace function public.approval_resend_done(p_token uuid, p_ok boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare req uuid;
begin
  perform public.require_service();
  select request_id into req from public.approval_tokens where id = p_token;
  if not found then return; end if;
  if p_ok then
    update public.approval_tokens set replaced_at = now() where request_id = req and id <> p_token and replaced_at is null;
    update public.approval_requests set sent_at = now() where id = req;
  else
    delete from public.approval_tokens where id = p_token;
  end if;
end $$;

-- ─── Participant actions ────────────────────────────────────────────────────
create or replace function public.cancel_approval(p_request uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare r public.approval_requests%rowtype;
begin
  update public.approval_requests set status = 'cancelled', closed_at = now()
  where id = p_request and user_id = auth.uid() and status = 'sent' returning * into r;
  if not found then raise exception 'Only a request that is still waiting can be cancelled'; end if;
  update public.entries e set status = 'logged'
  from public.approval_items i where i.request_id = r.id and i.entry_id = e.id and e.status = 'sent';
  update public.goals g set status = 'draft', updated_at = now()
  from public.approval_items i where i.request_id = r.id and i.goal_id = g.id and g.status = 'awaiting';
end $$;

create or replace function public.my_approvals()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'approver_role', r.approver_role, 'approver_email', r.approver_email,
      'approver_name', r.approver_name, 'status', r.status, 'created_at', r.created_at, 'sent_at', r.sent_at,
      'responded_at', r.responded_at, 'responder_name', r.responder_name, 'error', r.error,
      'expires_at', (select max(t.expires_at) from public.approval_tokens t where t.request_id = r.id and t.replaced_at is null),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'entry_id', i.entry_id, 'goal_id', i.goal_id,
                  'snapshot', i.snapshot, 'decision', i.decision, 'note', i.note, 'decided_at', i.decided_at) order by i.position)
                from public.approval_items i where i.request_id = r.id), '[]'::jsonb)
    ) order by r.created_at desc), '[]'::jsonb)
  from public.approval_requests r
  where r.user_id = auth.uid() and r.status <> 'failed';
$$;

-- ─── The public approval page (no account needed) ───────────────────────────
-- Looks a token up and says what state its request is in. Reads only; opening a link (or an
-- email scanner fetching it) never approves anything.
create or replace function public.approval_lookup(p_token text)
returns table (state text, request_id uuid, expires_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare t public.approval_tokens%rowtype; r public.approval_requests%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return query select 'invalid', null::uuid, null::timestamptz; return; end if;
  select * into t from public.approval_tokens where token_hash = sha256(convert_to(p_token, 'UTF8'));
  if not found then return query select 'invalid', null::uuid, null::timestamptz; return; end if;
  select * into r from public.approval_requests where id = t.request_id;
  return query select
    case
      when r.status = 'completed' then 'used'
      when r.status = 'cancelled' then 'cancelled'
      when r.status <> 'sent' then 'invalid'
      when t.replaced_at is not null then 'replaced'
      when t.expires_at < now() then 'expired'
      else 'ok'
    end, r.id, t.expires_at;
end $$;

create or replace function public.approval_view(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l record; r public.approval_requests%rowtype;
begin
  select * into l from public.approval_lookup(p_token);
  if l.state = 'used' then
    return jsonb_build_object('state', 'used', 'responded_at', (select responded_at from public.approval_requests where id = l.request_id));
  end if;
  if l.state <> 'ok' then return jsonb_build_object('state', l.state); end if;
  select * into r from public.approval_requests where id = l.request_id;
  return jsonb_build_object(
    'state', 'ok', 'kind', r.kind, 'approver_role', r.approver_role, 'approver_name', r.approver_name,
    'participant', (select display_name from public.profiles where id = r.user_id),
    'expires_at', l.expires_at,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'snapshot', i.snapshot - 'entry_id' - 'activity_id' - 'goal_id') order by i.position), '[]'::jsonb)
              from public.approval_items i where i.request_id = r.id));
end $$;

-- The approver's answer: one decision per item and their name. Answerable once.
create or replace function public.approval_respond(p_token text, p_name text, p_decisions jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  l record; r public.approval_requests%rowtype; nm text := btrim(coalesce(p_name, '')); n_items int; n_ok int;
begin
  select * into l from public.approval_lookup(p_token);
  if l.state <> 'ok' then
    raise exception '%', case l.state
      when 'used' then 'This request has already been answered.'
      when 'cancelled' then 'This request was cancelled.'
      when 'expired' then 'This link has expired.'
      when 'replaced' then 'A newer link was sent for this request. Please use the latest email.'
      else 'This link is not valid.' end using errcode = '22023';
  end if;
  -- A participant who is signed in can never answer their own request, even holding its link.
  if auth.uid() is not null and auth.uid() = (select user_id from public.approval_requests where id = l.request_id) then
    raise exception 'You cannot answer your own approval request' using errcode = '42501';
  end if;
  if char_length(nm) < 2 or char_length(nm) > 120 then raise exception 'Type your full name to confirm' using errcode = '22023'; end if;
  if p_decisions is null or jsonb_typeof(p_decisions) <> 'array' then raise exception 'Missing decisions' using errcode = '22023'; end if;

  select count(*) into n_items from public.approval_items where request_id = l.request_id;
  select count(distinct d.item_id) into n_ok
  from jsonb_to_recordset(p_decisions) as d(item_id uuid, decision text, note text)
  join public.approval_items i on i.id = d.item_id and i.request_id = l.request_id
  where d.decision in ('approved', 'returned') and char_length(coalesce(d.note, '')) <= 1000;
  if n_ok <> n_items or jsonb_array_length(p_decisions) <> n_items then
    raise exception 'Approve or return every item before confirming' using errcode = '22023';
  end if;

  -- Claim the request; a second, racing submission finds it no longer 'sent'.
  update public.approval_requests set status = 'completed', responded_at = now(), responder_name = nm, closed_at = now()
  where id = l.request_id and status = 'sent' returning * into r;
  if not found then raise exception 'This request has already been answered.' using errcode = '22023'; end if;
  update public.approval_tokens set replaced_at = coalesce(replaced_at, now()) where request_id = r.id;

  update public.approval_items i set decision = d.decision, note = nullif(btrim(d.note), ''), decided_at = now()
  from jsonb_to_recordset(p_decisions) as d(item_id uuid, decision text, note text)
  where i.id = d.item_id and i.request_id = r.id;

  update public.entries e
  set status = (case when i.decision = 'approved' then 'validated' else 'returned' end)::public.entry_status,
      approval_item_id = i.id
  from public.approval_items i where i.request_id = r.id and i.entry_id = e.id;
  update public.goals g
  set status = (case when i.decision = 'approved' then 'signed' else 'returned' end)::public.goal_status,
      approval_item_id = i.id, updated_at = now()
  from public.approval_items i where i.request_id = r.id and i.goal_id = g.id;

  return jsonb_build_object('state', 'done',
    'approved', (select count(*) from public.approval_items where request_id = r.id and decision = 'approved'),
    'returned', (select count(*) from public.approval_items where request_id = r.id and decision = 'returned'));
end $$;

-- ─── What a participant may change ──────────────────────────────────────────
-- A separate trigger from the access-rules one, so re-running that older file cannot drop these.
create or replace function public.guard_entry_approval()
returns trigger language plpgsql set search_path = public as $$
declare locked boolean;
begin
  if public.is_privileged() then return coalesce(new, old); end if;

  if tg_op = 'DELETE' then
    if public.entry_in_open_request(old.id) then
      raise exception 'This entry is out for approval. Cancel the request before deleting it.' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.approval_item_id is not null then raise exception 'New entries start as logged' using errcode = '42501'; end if;
    return new;
  end if;

  if new.status is distinct from old.status or new.approval_item_id is distinct from old.approval_item_id then
    raise exception 'Only your validator can change an entry''s approval' using errcode = '42501';
  end if;
  locked := old.status = 'validated' or public.entry_in_open_request(old.id);
  if locked and (new.date, new.hours, new.activity_id, new.description, new.user_id)
                is distinct from (old.date, old.hours, old.activity_id, old.description, old.user_id) then
    raise exception 'This entry is % and locked, so it stays exactly as approved',
      case when old.status = 'validated' then 'validated' else 'out for approval' end using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_entry_approval on public.entries;
create trigger guard_entry_approval before insert or update or delete on public.entries
  for each row execute function public.guard_entry_approval();

create or replace function public.guard_goal_approval()
returns trigger language plpgsql set search_path = public as $$
declare changed boolean; open boolean;
begin
  if public.is_privileged() then return coalesce(new, old); end if;

  if tg_op = 'DELETE' then
    if public.goal_in_open_request(old.id) then raise exception 'This goal is with your advisor. Cancel the request first.' using errcode = '42501'; end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.approval_item_id is not null then raise exception 'New goals start as drafts' using errcode = '42501'; end if;
    return new;
  end if;

  if new.approval_item_id is distinct from old.approval_item_id or new.area is distinct from old.area then
    raise exception 'Only your advisor can sign a goal' using errcode = '42501';
  end if;
  open := public.goal_in_open_request(old.id);
  if open then
    if (new.title, new.text, new.version, new.status) is distinct from (old.title, old.text, old.version, old.status) then
      raise exception 'This goal is with your advisor. Cancel the request to edit it.' using errcode = '42501';
    end if;
    return new;
  end if;

  changed := new.title is distinct from old.title or new.text is distinct from old.text;
  if old.status = 'signed' then
    if changed and (new.version <> old.version + 1 or new.status <> 'draft') then
      raise exception 'Editing a signed goal starts a new, unsigned version (v%)', old.version + 1 using errcode = '42501';
    elsif not changed and (new.version <> old.version or new.status <> old.status) then
      raise exception 'Only your advisor can sign a goal' using errcode = '42501';
    end if;
    return new;
  end if;

  -- draft, returned, or a legacy 'awaiting' that was never emailed
  if new.version <> old.version then raise exception 'The version changes only when a signed goal is edited' using errcode = '42501'; end if;
  if new.status <> old.status and new.status <> 'draft' then raise exception 'Only your advisor can sign a goal' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists guard_goal_approval on public.goals;
create trigger guard_goal_approval before insert or update or delete on public.goals
  for each row execute function public.guard_goal_approval();

-- The approval page is used without an account.
grant execute on function public.approval_view(text) to anon, authenticated;
grant execute on function public.approval_respond(text, text, jsonb) to anon, authenticated;
grant execute on all functions in schema public to authenticated;
