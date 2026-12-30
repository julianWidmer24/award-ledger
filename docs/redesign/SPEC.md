# Award Ledger redesign: build spec

This spec turns the "Firefly jars" design into the real app without changing the backend. Everything a person can do in the app today must still work when it is finished.

It was written against commit `f74edd8` on `main` (27 Dec 2026). If the code has moved on, trust the code for behavior and this file for looks and layout.

## 1. How to work

- Build one phase at a time, in order. Stop after each phase, say what changed, and wait for Julian to review and commit.
- Before each phase, read the files it names and give Julian a short plan. Julian is learning Git and React, so explain the reason for each step in plain words and let Julian run the Git commands.
- Use a long-lived `redesign` branch. Make one branch and one pull request per phase, going into `redesign`. Merge `redesign` into `main` only when Julian says so, because every push to `main` goes live.
- Vercel preview links use the same live database as the real site. Use a test account there, and never test sending with a real person's email.
- Keep plain CSS and the existing files. Do not add Tailwind, shadcn/ui or an animation library in this build.

**Do not change**

- Anything in `supabase/`, and do not deploy functions or run SQL.
- The `Api` functions in `src/store.tsx`, or the calculations in `src/derive.ts`, `src/data.ts` and `src/book.ts`. New calculations go in a new file, `src/homeModel.ts`.
- The words, layout and paper colors of the printed record book (`PrintBook.tsx` and the `.pb-*` and print CSS).
- URL addresses such as `#/goals`, `#/friend/<id>` and `#/approve/<token>`. Emails already sent link to them.

**Reference files** (in `reference/`)

| File | Use it for |
| --- | --- |
| `Fireflies.dc.html` | Web design: artwork, sizes, spacing and motion code |
| `FirefliesPhone.dc.html` | Phone design |
| `JarFill.dc.html` | How a jar looks from empty to full |
| `LevelIcons.dc.html` | The six level icons |
| `pictures/` | What the designs look like when running |

The `.dc.html` files are design files, not app code. They do not run by themselves in a browser. Copy the SVG artwork and the motion functions, and rewrite the rest as React components. `{{ name }}` in them means a value filled in by code. Names and numbers such as Ms. Alvarez and 60 hours are samples and must not appear in the app.

## 2. Where the design and the app disagree

The design used sample data and skipped some rules. Follow the right-hand column.

| The design shows | The app works like this | Build this |
| --- | --- | --- |
| A circle you tap to finish any task | Tasks are worked out from the data and disappear when the real thing is done | No tap-to-finish circle. Each task has a button that does the real action. The pulse plays once the database confirms it (section 6) |
| Finished tasks can be un-ticked | There is no stored "done" state | "Done" lists what was finished since the page was opened, and cannot be un-ticked |
| Log hours asks for area and time | Every entry needs an activity and a date | Add activity, date, note and rule checks (section 5) |
| One firefly is 10 hours of service or 5 of the others | That is only true for the Bronze Medal | One firefly is a tenth of what the chosen level needs. Gold Medal service is 40 hours each |
| "You reached" a level when the hours are done | A level also needs an expedition, and Gold Certificate and above need months | Celebrate only when `ladder()` says `earned` is true. If only the hours are done, say what is left |
| One validator for all shifts | Each activity has its own validator | Group by validator when sending |
| "Confirmed", "Ready to send" | Statuses are `logged`, `sent`, `validated`, `returned` | Use the wording table in section 7 |

## 3. Look

### Colors

Define these in `organic.css`, and use the meaning-based names in new code.

| Name | Value | Use |
| --- | --- | --- |
| `--bg` | `#0C3036` | Page |
| `--surface` | `#133D43` | Cards |
| `--raised` | `#1A4C50` | The next-task card, the log panel |
| `--selected` | `#2A6562` | Selected chips. Put only `--text` on it, because muted text is too faint there |
| `--text` | `#F3F0E0` | Main text |
| `--muted` | `#B3CCC1` | Secondary text |
| `--action` | `#F2C14E` | Main button only, with `--on-action` text |
| `--on-action` | `#1B2A1C` | Text on gold |
| `--progress` | `#93CBA5` | Bars, checkmarks, links, focus rings |
| `--warn` | `#FFD7B8` | Problems and behind pace, always with words |
| `--warn-bg` | `#40382F` | Behind a problem message |
| `--line` | `rgba(255,255,255,.12)` | 1px borders |
| `--scrim` | `rgba(3,16,20,.6)` | Dimmed page behind panels |

Old screens use the old names, so point the old names at new values. This recolors the whole app in phase 1.

| Old name | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `--color-neutral-*` | `#133D43` | `#1A4C50` | `#2B5A5E` | `#4C7A7B` | `#7FA39F` | `#A3BEB7` | `#B3CCC1` | `#D6E3D9` | `#F3F0E0` |
| `--color-accent-*` | `#40382F` | `#54463A` | `#7A5F4A` | `#B98A68` | `#E8B48E` | `#FFD7B8` | `#FFD7B8` | `#FFE3CD` | `#FFF0E3` |
| `--color-accent-2-*` | `#1E4F47` | `#2A6562` | `#3B7F73` | `#6FAE8C` | `#93CBA5` | `#93CBA5` | `#A9D8B7` | `#C4E6CE` | `#DDF2E2` |

Also set `--color-accent` and `--color-accent-2` to `#93CBA5`, `--color-bg`, `--color-surface` and `--color-text` to the new values, `--color-divider` to `--line`, and `--color-bad` to `--warn`. Then fix what the renaming cannot:

- Remove the `[data-theme="dark"]` rules in `app.css`, which would override the new values, and give `index.html` one `theme-color` of `#0C3036`.
- `.btn-primary` and its hover state use `--action` and `--on-action`.
- `.dialog-backdrop` and `.sheet-backdrop` use `--scrim`. They are built from `neutral-900`, which is now a light color.
- Links, selected menu items and `.goal-item.on` use green, not the peach warning color.
- "Behind pace" bars that use `--color-accent` need `--warn` through `ringColor()`.
- Set `color-scheme: dark` so date pickers and scrollbars match.

### Type, shape and layout

- Headings use Young Serif. Everything else uses Source Sans 3 at 400, 600 and 700. Replace the font import in `organic.css`.
- Sizes: page headline 36 to 40px on web and 26 to 28px on phone, section titles 24px, body 16px, small text no smaller than 14px on Home and 13px elsewhere.
- Numbers use `font-variant-numeric: tabular-nums`.
- Corners are 10px on buttons and inputs, and 12px on cards. Remove the pill shapes and the very round cards. The level pill in the scene keeps its round ends.
- Remove the small all-caps labels above headings (`.eyebrow`, `.card-kicker`, `h6`). Keep the words where they carry information, in normal case.
- No blur blobs, gradients behind cards, black outlines or drop shadows under every card.
- Buttons and anything tappable are at least 44px tall.
- The content column is at most 1040px wide on Home, Goals and Settings. Friends and Record book may use 1160px.

### Night only for now

There is no daytime version of the forest yet, so remove the light and dark button and always use the night colors. Keep the `theme` preference code out of the way rather than half working. A daytime forest can come later.

## 4. Menu and page frame

**Web, wider than 720px.** The left sidebar holds, in order: the Award Ledger name and a hide button, the gold **Log hours** button, Home, Goals, Expedition, Friends, Record book, a thin line, Resources, Settings. Put the person's photo and name at the bottom, linking to Settings. Hiding the sidebar is remembered with `usePref`. When it is hidden, a show button and Log hours stay on screen.

**Between 721px and 1000px.** Start with the sidebar hidden and open it over the page, so the content is not squeezed.

**Phone, 720px or less.** The bottom bar holds Home, Goals, Log hours, Friends and More. More opens a sheet with Expedition, Record book, Resources and Settings. Respect the safe area at the bottom of the phone.

**Both**

- Show a small count on Friends for waiting friend requests and on Expedition for waiting invitations.
- Keep `aria-current="page"`, and keep Friends highlighted on a friend's profile.
- Keep `confirmLeave()` working, so unsaved goal edits still ask before leaving.
- Add a "Skip to content" link as the first thing a keyboard reaches.
- First load shows the scene shape with quiet placeholder bars, not a spinner.
- Today, any failed refresh replaces the whole app with an error page, even just after a good save. If data is already on screen, show a bar at the top instead: "Couldn't refresh. Your last save is safe if you saw Saved." with **Try again**. Keep the full error page for a first load that fails.

## 5. Log hours

This replaces the Log screen. Reuse `logWarnings`, `sessionWarnings`, `minsToHours`, `fmtMins`, `ActivityForm` and `api.addEntry`.

**Opening.** The address stays `#/log`, and shows Home with the panel open, so existing links and the Back button work. `#/log/vps`, `#/log/pd` and `#/log/pf` open it with that area picked. On web it grows out of the button that opened it. On phone it is a sheet from the bottom.

**Order of the form**

1. **Area.** Three choices. Start on the area of the last entry, or Public service if there is none.
2. **Activity.** The active activities in that area, each with its validator or "No validator yet". Pick the most recently used one. If there are more than four, show four and **Show all**. **New activity** opens `ActivityForm` in place.
3. **Date.** Today, Yesterday, and Pick a date. Limit the picker to between registration and today.
4. **Time.** 30 min, 1 h, 1 h 30, 2 h, 4 h and Other. Other opens Hours and Minutes with minus and plus buttons. Minutes step by 5, and any whole minute can be typed. Keep the state in minutes. Update `DurationInput` itself, because the entry editor uses it too with `presets={false}`.
5. **Note.** "What did you do?", optional. Say that validators will read it.
6. **Checks.** "This was paid work" in every area, and "At a private business" only for Public service. Keep both visible, because they stop hours that do not count.
7. **Save**, which names the amount, such as "Save 2 h 37 min". It stays at the bottom while the form scrolls. Cancel sits under it.

**Rules**

- Show every message from `logWarnings` next to the field it is about. A blocking message turns Save off. Other messages do not.
- `ActivityForm` is already a `<form>`, so the panel around it cannot be one.
- While saving, the button says "Saving…" and cannot be pressed twice. Do not show success until `addEntry` returns.
- If saving fails, keep the panel open with everything still typed, and show the reason.
- Closing the panel keeps what was typed until the page is reloaded.
- After saving, close the panel, bring the jars into view, pulse that area, and show "Saved 2 h 37 min to Food bank." with **Undo** (`deleteEntry`) and **Share with friends** (`go('friends', 'entry:' + id)`).
- With no activities at all, open straight to "Add your first activity".
- Escape, the dimmed page and a downward drag close it. Keep keyboard focus inside while open, and return it to the button that opened it.

## 6. Home

Split Home into small components in `src/home/`. Make the scene and jars take plain values as props, so they can be shown with made-up data.

### Scene and jars

- **Headline:** "60 hours in, 140 to go". Hours in is the total rounded down. Hours to go is the sum of `remaining` across areas, rounded up. When nothing remains: "All 200 hours done".
- **Pill:** "Working toward the Bronze Medal", from `target_level`.
- **Icon above the cabin:** the icon for the target level. It opens a card with hours left in each area, the expedition needed, and the earliest date from `gate()`.
- **Jar:** fills with `pct` from `areaProgress()`, with one of ten fireflies lit per tenth. The caption is "3 of 10 fireflies, 10 hours each", using the chosen level's requirement divided by ten.
- **Under each jar:** the area name, "30 of 100 hours", "70 to go" and the bar. Show at most one decimal. When complete, say "All done".
- **Pace:** add one short line under each bar, "On pace" or "Behind pace". Pressing it opens the details in place: hours a week now, hours a week needed, and the finish estimate (`paceDetail` and `eta`). This replaces the Rings, Ledger and Pace picker. If there is no birthday, link to Settings to add one instead.
- **Confirmed hours:** in the same details, show how many hours have the status `validated`, because the record book stays blocked until all of them do.

### This week tab

Use `tasks()` and show, in order:

1. **Requests to answer:** friend requests and trip invitations, with Accept and Decline.
2. **One next step:** the first urgent task, or the first task, as the large card.
3. **After that:** up to three more, then **Show all**.
4. **Waiting on someone:** open approval requests, with who has them, when they were sent, when the link expires, **Resend** and **Cancel request**. If the link has expired, say so first.
5. **Your timeline:** three rows for days left until the 24th birthday, the earliest award date, and the expedition's status.
6. **Done:** what was finished since the page was opened.

| Task id | Button | What it does |
| --- | --- | --- |
| `send` | Send shifts | Opens the send panel in place |
| `returned` | Fix entry | Opens the first returned entry in the Entries tab |
| `val-*` | Add validator | Opens that activity's form in place |
| `goal-*` | Write goal | `goals`, with that area selected |
| `ret-*` | Revise goal | `goals`, with that area selected |
| `sign-*` | None | Shown under Waiting on someone. If it has no open request, show **Send to advisor**, which goes to Goals |
| `pace-*` | Log hours | `#/log/<area>` |
| `inv-*` | Accept, Decline | Shown under Requests to answer |
| `exp` | Plan trip | `exp` |

Goals does not accept an area in the address yet. Add it as `#/goals/pd`.

**When the pulse plays.** After an action succeeds and the data reloads, compare the task ids from before and after. If the task the person just acted on is gone, play the pulse, wait about 750ms, then move it to Done. Do not celebrate a task that disappeared for another reason, such as a cancelled request, a changed target level, an archived activity or a new day. When only some shifts are sent, the task stays with a smaller count.

**Send panel.** Keep everything in `SendPanel`: choose entries, grouped by validator, type a missing email, block your own email, and show who was emailed and who was not. A failed email must stay visible and must not pulse. Say before sending that entries lock until the validator answers.

**First days.** While `gettingStarted()` has open items, show it above This week. It can be hidden. An empty jar with no entries says "Log your first hours".

### Entries tab

- Show date, activity, note, hours, validator and status, with the seven newest first and **Show all**.
- On phone, use stacked rows instead of a wide table.
- Pressing a row opens it in place with the full note and `EntryApproval`, plus **Edit** and **Delete** when it is `logged` or `returned` with no open request. Otherwise, say why it is locked.
- For a returned entry, show the validator's note at the top of the editor. After saving, offer **Send again**, because editing alone does not send it.
- Hours show up to two decimals here, as stored.

### Levels tab

- Show the six levels from `ladder()` with icon, hours, expedition, months and what is still missing.
- **Aim for this** changes the target, with Undo, as the dashboard does today. The jars, fireflies and icon change with it.
- Say "You've met every requirement for the Bronze Medal", not that it was awarded. The Congressional Award office decides that.

## 7. Wording

Use one helper for entry statuses on Home, Entries and friends' profiles.

| Stored status | Words shown |
| --- | --- |
| `logged`, with a validator | Ready to send |
| `logged`, no validator | Needs a validator |
| `sent`, with an open request | With [validator's name] |
| `sent`, no open request | Not emailed yet |
| `validated`, with an approval | Confirmed |
| `validated`, no approval | Self-reported |
| `returned` | Sent back |

On a friend's profile the validator is private, so `sent` is "Waiting for approval", and `logged` is "Logged".

Write short sentences in normal case. A button says what it does, and the message after it uses the same word. Errors say what happened and what to do next. Update the welcome tour, which still mentions rings, ledger cards and terracotta.

## 8. The other screens

These keep their features and get the new look. Only Home has the forest. Other screens may use one small, still piece of the artwork in an empty state.

| Screen | Must still work | Change |
| --- | --- | --- |
| Goals | Four areas, versions and history, advisor email, send, resend, cancel, returned notes, unsaved-changes warning | On phone, show the list first and open one goal at a time |
| Expedition | Several trips, shared trips, invitations, members, itinerary, reflection, validator, completing only after it ends | Itinerary rows stack on phone. Put **Mark completed** on the trip page once it has ended |
| Friends | Posts with photos and videos, kudos, comments, friend code, requests, list, sharing switches | On phone, put requests first and move the code, list and sharing into a **Manage friends** section, so they are not under the whole feed. Add **Copy** beside the code |
| Friend's profile | Shows only what the friend shares | Use the same bars as Home. Say "keeps this private" calmly |
| Record book | Eight sections, open items, validators, print view, draft and final printing | Each open item gets a link to the screen that fixes it. The paper stays white |
| Resources | Official links, uploads, saved links, categories | Look only |
| Settings | Profile, photo, dates, advisor, activities and validators, archive and restore, password, tour, sign out | Split into Activities and validators, Profile, and Account. Add a Sound switch |
| Sign in, sign up, forgot and reset password | All of it | Use the still scene beside the form on web and a short strip above it on phone |
| Welcome tour | Six steps, skipping, replaying | Fill one jar a little at each step |
| Approval page | Works without an account. View, approve or return each item, notes, name, and every expired or used message | Keep it calm: no moving fireflies, sound or menu. Large readable text, because most readers are adults seeing the app for the first time |

Browser `confirm()` boxes may stay until phase 6. Then replace them with one small in-page dialog that names what will happen. Keep the browser's own warning for closing the tab.

## 9. Motion and sound

Copy the timing from the reference files.

| Moment | Motion |
| --- | --- |
| Task done | Mark pops to 1.55 times its size, ring spreads 22px, row flashes green, 760ms in all |
| Hours saved | Area grows to 1.05 with a green ring, its number grows, the lid lifts and a firefly flies in, about 850ms |
| Panel opens | Grows from its button while the page dims, 300ms or less |
| Rows and details | Expand in place, 300ms or less |
| Icons changing | Crossfade with a slight blur |
| Dragging the panel | Follows the finger, then stretches and springs back past the edge |
| Forest fireflies | Drift, and move away from the mouse |
| Jar pressed | Shakes and jingles |
| Bar firefly pressed | Glows and does one of three tricks |

- With `prefers-reduced-motion`, nothing drifts, grows or flies. Show the end state and the message at once.
- Sound plays only after a press. The sound button is remembered with `usePref`.
- Stop the drifting when the tab is hidden or the scene is scrolled off screen. Move fireflies with `transform` in one shared `requestAnimationFrame` loop, not with React state.
- Never make someone wait for an animation before they can do the next thing.
- Remove the old staggered "rise" on every screen in `motion.css`.

## 10. Accessibility

- Every action works with a keyboard and has a visible focus ring.
- The scene has one text description. Loose fireflies are hidden from screen readers.
- Bars keep `role="progressbar"` with a name and value.
- Saved messages use `role="status"`, and blocking errors use `role="alert"`.
- Color never carries meaning alone.
- The page still works at 200% zoom and at 320px wide, with no sideways scrolling.

## 11. Phases

For every phase, run `npm run build` in the project folder and `npm test` in `tests/`, then check at 390px, 800px and 1360px wide.

| Phase | Build | Done when |
| --- | --- | --- |
| 1. Colors and frame | Section 3, the sidebar, the phone bar and the refresh error bar | Every screen opens in the new colors with readable text, all menu links work, and the printed record book still has white paper and the same contents |
| 2. Scene and jars | Headline, scene, jars, pace details and level icon, still pictures only | Numbers match the old dashboard for the same account, at Bronze Certificate, Bronze Medal and Gold Medal |
| 3. Log hours | Section 5 | All checks in the list below pass |
| 4. Home tabs | This week, Entries and Levels, with sending and approvals | A person can log, send, fix a returned entry, resend and cancel without leaving Home |
| 5. First visit | Sign in, reset password, welcome tour and approval page | A new account reaches its first saved hours, and an approval link opens in a private window |
| 6. Other screens | Section 8 | Every "must still work" item has been tried |
| 7. Motion and sound | Section 9 | Works with reduced motion on, and stays smooth on a phone |

**If time runs short before the youth group demo:** phases 1 to 5 are the ones people will see. The screens in phase 6 already have the new colors from phase 1. From phase 7, do the two pulses first.

**Tests to add.** Put the new calculations in `src/homeModel.ts` with tests in `tests/home/`: headline rounding, fireflies per level, status words, which tasks count as finished, and which level is celebrated. `tests/print/fixtures.ts` has a complete and an incomplete made-up participant to reuse.

**Log hours checks**

- 37 minutes saves as 0.62 h, and 2 h 37 min as 2.62 h.
- 0 minutes and 24 h 1 min cannot be saved.
- A day already holding 23 h refuses 2 h more, and a day going over 12 h warns but saves.
- A date before registration or in the future cannot be saved.
- Paid work blocks saving, and a private business blocks it only for Public service.
- An activity with no validator warns but saves.
- With the network off, the panel stays open and nothing typed is lost.
- Pressing Save twice quickly makes one entry.
- Undo removes that entry and the jar goes back down.

## 12. Know before the demo

- The approval function was last set to log mode, where nothing is emailed even though the app says "Emailed". Real email needs a domain and Resend. For the demo, use a test account and open the approval link from the function's logs.
- Not part of this build: Tailwind, a daytime theme, mentor accounts, more than one goal per area, and new database features.
