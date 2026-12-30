# Award Ledger

A tracker for the Congressional Award: log hours across the three program areas, plan the expedition, keep goals and validators in one place, and see whether you and your friends are on pace.

Built with Vite + React + TypeScript on the front end and Supabase (Postgres + Auth) on the back end.

## Setup

1. **Create a Supabase project** at <https://supabase.com> (free tier is fine).
2. **Run the schema.** In the Supabase dashboard open *SQL Editor*, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and run it. Then run the files in [`supabase/migrations/`](supabase/migrations/) **in this order** (the first three share a date, and file-name order fails on a new database):
   1. `2026-09-16-photos-and-resources.sql`
   2. `2026-09-16-friend-profiles-and-shared-expeditions.sql`
   3. `2026-09-16-social-feed.sql`
   4. `2026-12-25-access-rules.sql`
   5. `2026-12-26-1-approval-statuses.sql` (on its own: Postgres can't use a new status value in the same run that adds it)
   6. `2026-12-26-2-approvals.sql`
   7. `2026-12-27-sharing-defaults.sql`
   8. `2026-12-28-daily-hours.sql`
   9. `2026-12-29-week-and-completed-trips.sql`

   Together they create the tables, storage buckets, row-level security policies and the functions the app calls. The migrations are safe to re-run, but re-run them all, in this order: an older file re-creates its own version of a policy, and the newer files put the corrected one back. `schema.sql` is only for a new database: on one that already has the migrations it stops with "cannot change return type of existing function" and changes nothing.
3. **Copy the API keys.** *Project Settings → API*: copy the *Project URL* and the *anon public* key.
4. **Configure the app:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. **Run it:**
   ```bash
   npm install
   npm run dev
   ```

While testing you may want to turn off *Authentication → Providers → Email → Confirm email* so new accounts can sign in without clicking a confirmation link. Turn it back on before sharing the app.

## Deploying

The app is deployed on Vercel at <https://award-ledger.vercel.app> (project `award-ledger`), connected to the GitHub repo `julianWidmer24/award-ledger`. Every push to `main` deploys to production automatically; pushes to other branches get preview URLs. To deploy by hand instead:

```bash
npx vercel deploy --prod
```

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set as Vercel environment variables (Production and Preview). The anon key is intentionally public — row-level security in Postgres is what protects the data.

In Supabase, *Authentication → URL Configuration* must list the deployed origin so confirmation and password-reset emails link back to the app: set *Site URL* to `https://award-ledger.vercel.app` and add `https://award-ledger.vercel.app/**` (plus `http://localhost:5173/**` for local testing) under *Redirect URLs*.

## Email approvals

Validators approve logged sessions, and the advisor signs goals, by email. Neither needs an account.

1. The participant sends a batch from the dashboard (one email per validator) or a goal version from Goals. Missing validator or advisor emails are asked for at that point and saved.
2. The `approvals` Edge Function (`supabase/functions/approvals/`) checks who is signed in, asks the database to create the requests, emails each approver a link, and then marks the entries **Sent** (or the goal **Awaiting**). If an email fails, the request is marked failed and nothing is marked sent.
3. The link opens `#/approve/<token>` in the app. Opening it only shows the request; the approver approves or returns each item, adds an optional note, types their name and presses submit. Each link works once and expires after 30 days. Resending sends a new link and retires the old one; cancelling unlocks the items.
4. The participant sees who answered, when, and any note. Returned items can be edited and sent again.

Rules the database enforces, whatever the browser does:

- Only the approver's answer can make an entry Validated or a goal Signed. A participant can't set those statuses, even by calling the API directly.
- An entry that is out for approval or validated can't be edited (date, hours, activity, description), and one out for approval can't be deleted. A goal with the advisor can't be edited, and editing a signed goal (title or text) starts a new, unsigned version.
- Links are 32 random bytes from Postgres's `gen_random_bytes`; only their SHA-256 hash is stored. The approval page and its two functions (`approval_view`, `approval_respond`) see only the one request the link belongs to.
- The participant's own account email can't be the approver, and each participant can send at most 10 approval emails an hour and 30 a day.
- Entries and goals marked validated or signed before email approvals existed are kept and shown as **self-reported**.

**Known limit.** The participant types in the approver's email, so an approval shows that whoever controls that inbox approved, not who they are.

**Later: mentor accounts.** Every request and decision is stored (`approval_requests`, `approval_items`) with the approver's email, name, role, decision, note and time, so a future mentor account could claim past requests once its email is verified. Not built yet. Also left for later: trip leaders approving a completed expedition, which raises the question of whose approval counts on a shared trip.

### Setting up email

The function sends through [Resend](https://resend.com) (`supabase/functions/_shared/email.ts` is the only file that knows that). Keys live only in Supabase, never in a `VITE_` variable.

1. Install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), then `supabase login` and `supabase link --project-ref <your project ref>`.
2. Set the function's secrets. To try it without sending anything, use log mode: emails, including their links, appear in the function's logs.
   ```bash
   supabase secrets set APP_URL=https://award-ledger.vercel.app EMAIL_MODE=log
   ```
   To send for real, verify a sending domain in Resend, then:
   ```bash
   supabase secrets set EMAIL_MODE=send RESEND_API_KEY=re_... EMAIL_FROM="Award Ledger <approvals@your-domain>"
   ```
3. Deploy: `supabase functions deploy approvals`. `supabase/config.toml` turns off the platform's JWT check for this function because it verifies the user itself, which works with both legacy and new Supabase keys.

## Password reset

"Forgot password?" on the sign-in page calls `resetPasswordForEmail` with `redirectTo` set to the current origin. The emailed link returns the user to the app with a recovery session; Supabase fires `PASSWORD_RECOVERY`, the store flips `recovering`, and `App` shows `ResetPassword` until a new password is saved. Signed-in users can also change their password from Settings.

## Features at a glance

- **Log** sessions against activities with named validators; rules (paid work, private businesses, pre-registration dates) are checked before saving. Entries move Logged → Sent → Validated (or Returned), with validators approving by email.
- **Dashboard** with rings / ledger / pace views, level ladder, time gate, deadline, derived to-dos, and a getting-started checklist for new accounts.
- **Goals** per program area with versions and advisor sign-off; **Expeditions** with itineraries, shared planning with friends (invites, members, per-person reflections); **Record book** checks with real blockers and a printable record book laid out like the official Participant Record Book (see below); **Resources** (official Congressional Award documents, private uploads, saved links).
- **Friends**: friend codes, profiles that show hours and pace, plus goals and the log for those who turn them on (each with a sharing toggle; goals, log and activity names start off), and a feed — posts with photos/videos attached to sessions or expeditions, kudos and comments. Media lives in a private bucket readable only by the poster's friends via signed URLs.
- Profile photos, password reset, a welcome tour, and a phone layout with a bottom tab bar.

## The printed record book

*Record book → Show print view* shows it on screen; *Print draft* or *Export record book* print it (or save it as PDF). It follows the official [Participant Record Book](https://www.congressionalaward.org/wp-content/uploads/2021/06/recordbook.pdf): participant and advisor details, one section per program area (goal with every version and who signed it, total months and hours, a month grid, and the full log with each session's validator and approval), the expedition (trip details, purpose, itinerary, the participant's own reflection), the validator directory, and the advisor's certification and signature line.

- Archived activities are included when they have hours.
- Anything incomplete prints with a DRAFT watermark on every page and the list of open items on the first page; unsigned goals and unvalidated sessions are marked where they appear.
- Goals and sessions marked signed or validated before email approvals existed print as *Self-reported*.
- Fields the official form asks for that Award Ledger does not keep (address, phone, employment, class credit, the per-goal reflection questions, the advisor's relative check) print as blank lines to fill in by hand. The app keeps one goal per area; the official form allows up to four for Voluntary Public Service and two for the others.

## How data is protected

- Every table has row-level security: a signed-in user can read and write only rows where `user_id` is their own id.
- Policies decide which rows someone may touch; triggers (`2026-12-25-access-rules.sql`) decide which fields they may change. A trip's owner never changes, a member may only accept an invitation and edit their own reflection, a friend request may only be accepted, and entries are checked on the server (no future dates, none before registration, always created as Logged, and no more than 24 hours on one day, from `2026-12-28-daily-hours.sql`), and a trip can be marked completed only once it has ended (`2026-12-29-week-and-completed-trips.sql`). Triggers are used instead of column grants because older SQL files re-run `grant all … to authenticated`.
- Friends never read each other's rows directly. `friend_summaries()` aggregates hours server-side and returns only what the friend's sharing toggles allow; `friend_profile()` does the same for goals and the log, and leaves activity names out of the log unless they are shared. A missing toggle means on for hours, target and this week, and off for activity names, goals and the log (`SHARE_DEFAULT` in `src/data.ts` mirrors the SQL). Descriptions, validators and contact details are never returned.
- Friend requests go through `send_friend_request(code)`, so profiles cannot be listed or searched — you need someone's code.

## Tests

The database tests load the real `schema.sql` and migrations into [PGlite](https://pglite.dev) (Postgres compiled to WebAssembly, so no Docker or Supabase project is needed), act as different signed-in users, and check what each may read and change. They never touch the live project.

```bash
cd tests && npm install && npm test
```

`tests/db/supabase-stubs.sql` stands in for the parts of Supabase the SQL relies on (`auth.uid()`, the `anon` / `authenticated` / `service_role` roles and their default grants, the `storage` tables). `tests/db/legacy-holes.test.ts` reproduces the bugs on the old SQL; `tests/db/access-rules.test.ts` checks they are closed; `tests/db/approvals.test.ts` walks through the approval flow; `tests/db/sharing.test.ts` checks sharing defaults, that existing accounts keep what they share, and hidden activity names; `tests/db/daily-hours.test.ts` checks the 24-hours-a-day limit; `tests/db/week-and-trips.test.ts` checks the Monday reset and completed trips; `tests/functions/` checks the approval email.

`tests/book/` checks the record book contents against a complete and an incomplete made-up participant (`tests/print/fixtures.ts`). To see them printed, run `tests/print/print.sh`: it builds a page with both and prints them to `tests/.print-out/complete.pdf` and `incomplete.pdf` with headless Chrome. No account or database is involved.

`tests/preview/shots.sh` builds the real app with the store swapped for the same made-up participant and takes screenshots of every screen at 390, 800 and 1360px wide (`tests/.preview-shots/`). `STATE=refresh-error`, `loading` or `signed-out` shows the frame's other states. `QUERY="level=gm"` picks the target level (also `birthday=none`, `entries=none`, `entries=logged` for editable entries, `who=incomplete` for the participant with a returned entry, an open request and more tasks, `activities=none`, `trip=ended` for a trip that has ended but is still planned (so its page offers Mark completed), `fail=save` to make saving fail as if offline, and `click=<selector>` to photograph something opened, e.g. `click=.pace-line` or `click=.log-save`). Saving and Undo change the made-up entries, so the jars move. Screenshots are taken with reduced motion, so every animation has finished. It never touches Supabase.

To click through the preview yourself, build it and serve the folder from a local web server. Opening `tests/.preview-out/index.html` straight from disk (a `file://` address) shows a white page, because Chrome blocks the page's scripts there.

```bash
npx vite build --config tests/preview/vite.config.mjs   # or run tests/preview/shots.sh, which also builds it
python3 -m http.server 4173 --bind 127.0.0.1 --directory tests/.preview-out
```

Then open <http://localhost:4173/?who=incomplete#/>. The options above go before the `#`, joined with `&` (for example `?who=incomplete&fail=save#/log`), and the screen after it (`#/log`, `#/goals`). Saving, sending, cancelling, editing, Aim for this, and Accept or Decline on requests all change the made-up data until you reload; `fail=answer` makes Accept and Decline fail as if offline. Stop the server with Ctrl+C.

First-visit screens in the preview (phase 5):

- `?state=signed-out#/`: sign in, create account and forgot password. `fail=signin` (wrong password) or `fail=signup` (email already used) shows those messages. Signing in opens the app. Adding `#error=access_denied&error_code=otp_expired` instead of `#/` shows what an expired email link says.
- `?state=recovering#/`: choose a new password after a reset link. `fail=reset` shows the expired-link message.
- `?who=new#/`: a brand-new account, from the welcome tour to the first saved hours.
- `?approval=entries#/approve/demo`: the page a validator opens from the email. Also `approval=goal` (advisor), `used`, `expired`, `cancelled`, `replaced`, `invalid` and `offline`. After you submit an answer, reloading shows "Already answered", as the real link does. A new tab starts with a fresh request.

`tests/home/` checks the Home numbers, the Log hours rules (which messages block Save, and which field each sits next to) and the Home tabs (status words, the next step, when a task counts as done); `HomeFlow.test.tsx` walks log, send, fix a returned entry, resend and cancel on Home. `tests/auth/` checks the sign-in messages, a new account going from the welcome tour to its first saved hours, and the approval page opening without an account. `tests/log/` runs the real Log hours panel in jsdom, a pretend browser: one entry per double click, nothing lost when saving fails or the panel closes, focus returned, and Undo. Testing Library there uses the app's own React (`tests/.npmrc` keeps npm from installing a second copy).

The Edge Function's own logic is tested with [Deno](https://deno.com) against a fake Supabase on localhost, with email in log mode:

```bash
cd supabase/functions && deno test --allow-env --allow-net tests/
```

## Layout

| Path | What it is |
| --- | --- |
| `supabase/schema.sql` | Database schema, policies and RPC functions |
| `supabase/migrations/` | Changes since the first schema, run in the order under Setup |
| `supabase/functions/` | The `approvals` Edge Function and its shared email code |
| `tests/` | Database tests (separate `package.json`) |
| `src/data.ts` | Award rules: levels, program areas, static copy |
| `src/derive.ts` | Pure calculations: pace, ladder, time gates, log rules, record-book issues, derived tasks |
| `src/book.ts` | Gathers the printed record book's contents (pure, tested in `tests/book/`) |
| `src/store.tsx` | Auth session, data loading and the write API |
| `src/auth/` | Sign in / create account |
| `src/onboarding/` | The welcome sequence for new accounts |
| `src/screens/` | One file per screen |
| `src/styles/organic.css` | The design system tokens and components (vendored from Claude Design) |
| `src/styles/app.css` | App-specific layout and the dark theme |
