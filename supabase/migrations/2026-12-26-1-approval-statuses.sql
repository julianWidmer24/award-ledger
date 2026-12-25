-- Award Ledger — email approvals, part 1 of 2: the new "returned" statuses.
-- Run in the Supabase SQL editor after 2026-12-25-access-rules.sql, and BEFORE
-- 2026-12-26-2-approvals.sql. Safe to re-run.
--
-- This is its own file because Postgres cannot use a new enum value in the same
-- transaction that adds it, and the SQL editor runs each paste as one transaction.

alter type public.entry_status add value if not exists 'returned';   -- the validator sent it back
alter type public.goal_status  add value if not exists 'returned';   -- the advisor sent it back
