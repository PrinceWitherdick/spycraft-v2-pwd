# Live test fixes, batches 1–14 (for cloud sessions)

Fix the 252 findings the live test left open: the 14 **Fix batches** in `docs/plans/live-test-findings.md` (F-004 and
F-085…F-333; a finding is in one batch only). It follows `PLAN-live-test-fixes.md`, which fixed F-001…F-084: read its
"What a cloud session can and can't do here" and "How to work each finding" first, and keep to them. This file says
only what differs, and holds the record.

The branch is `claude/nifty-hopper-asl2ut`. Each batch is worked on a local branch `fix/bNN` in its own worktree
(`/home/user/wt/bNN`), then merged into it. Don't merge into `develop`, push a tag or release anything: Alex reviews the
branch and runs the Foundry checks on his machine.

## Order

Batches that touch the same code don't run side by side. Waves:

1. B1 (Foundry 13, round length), B10 (attributes, skills, picks), B11 (gear, requests, Intel Phase)
2. B3 (one total), B12 (identities, dealing with people), B13 (conflicts, chases, vehicles)
3. B2 (things an agent can't use), B4 (boxes offered where they can't apply), B8 (conditions, saves, rage)
4. B5 (moves and reactions on a player's page), B6 (when and how often), B9 (error ranges, retries, dice)
5. B7 (attack, defense and damage bonuses), B14 (words)

## Rules for a batch

- **Work only in your worktree.** `node_modules` and `.extract` there are links to the main checkout's; don't
  install anything or change them.
- **The book is the oracle.** Rules as written: read the page in `.extract/pages/NNN.txt` (NNN is the PDF page, the
  number cited in `system.source`; don't add 2 again). Never copy its words into the repo. The Bag Full of Guns
  supplements aren't in the book repo: a finding that needs one goes in `docs/plans/book-checks.md`.
- **Fix, don't just record.** Every finding in the batch gets a fix, or a note under "Questions for Alex" saying why it
  can't be done here (it needs Foundry, a stack trace, the PDF's layout, or a choice only Alex can make). Where the book
  is silent, make the choice that matches its wording and the system's nearby behaviour, note it, and go on.
- **Tests.** A pure rule goes in `module/rules/` with a vitest in `tests/rules/` citing the page. Every fix also gets a
  smoke test in `tests/foundry/` that would have caught it, written to the neighbouring tests' patterns, even though it
  can't run here. Markup or CSS: cover the window in `tests/foundry/layout.smoke.js` and list `layout`.
- **Run** the vitest files you touch while you work (`npx vitest run tests/rules/x.test.js`); `npm test` and
  `npm run lint` pass before each commit. Other batches run tests at the same time, so a full run is slow: run it
  before committing, not after every edit.
- **Commit** in small groups by area on `fix/bNN`, with a sentence like the repo's history (`F-322: …`), ending with the
  session's attribution lines. Don't push.
- **Record** in two places, in a last commit:
  - in `docs/plans/live-test-findings.md`, under each finding's entry: `- Fixed on claude/nifty-hopper-asl2ut
    (<short sha>): <one line>; smoke: <batch>, not yet run.` (or `- Not fixed: <why>; see PLAN-live-test-batches.md.`).
    Don't change the Summary table or the Fix batches list.
  - in this file, your batch's table and questions only (the sections are laid out so that batches merge cleanly).
- Shared files (`languages/en.json`, `spycraft.css`, the combat modules) change in other batches too: keep each edit
  local, add en.json keys beside their neighbours by hand, and don't reorder or reformat anything you aren't fixing.

## Record for the local run

Run exactly these smoke batches on Alex's machine (`npm run smoke:all -- --changed` also works).

### B1 · Foundry 13 and the length of a round

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-322 | a803b15 | m155-conditions (v13 and v14) | statusConfig finds a status by id on both cores; ESLint rejects `CONFIG.statusEffects[id]` |
| F-321 | 4ce2a07 | org (v13 and v14) | field renamed `parentOrganization`, migrateData moves `parent`; needs npm run pack |
| F-004 | d381bc5 | boot (v13 and v14), documents | 21 icons swapped for older core ones (module/rules/core-icons.js); worlds' old paths read as new; needs npm run pack |
| F-292 | f001dc0 | boot, m155-conditions (v14) | `CONFIG.time.roundTime` = 6 (p367); fights now move the clock 6 s a round |
| F-323 | f001dc0 | boot, m155-conditions (v13) | same cause as F-292; effects from an ended fight expire by the clock |
| F-324 | a26302a | queries (v13; v14 only checks it's never refused) | a second GC on v13 is told who can, before the dialog; no TypeError on a null asker |

Questions:
- F-292/F-323: with a round 6 seconds, core now moves the clock 6 s each round of a fight (and back on Previous Round).
  Everything on the clock runs through a fight as the book's time passing (air, batteries, contagions' onsets, hazards
  by time, buried characters' air). Nothing found counts the same time twice, but a smoke test that runs a fight and
  then checks something clock-based may need its numbers looked at. Is moving the clock in fights what you want?
- F-004: the replacements were picked from public lists of core's icons (one checked on 13.351), not from either
  install; the boot batch's image check confirms them on both cores. Some are near rather than exact (a wheel for a
  car, a wing for a plane, a sailing ship for a boat, goggles for a gas mask). Swap any you'd rather not have in
  module/rules/core-icons.js, scripts/parse/gear.js and the packs.
- F-324: a second GC on Foundry 13 is still refused (M211's limit: a claimed GC id is never believed); the fix is the
  words, said before anything is filled in. Running a conflict action on the second GC's own client instead would race
  the first GC's queue, so it wasn't done.

### B2 · Things an agent has but can't use

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B3 · One total for the sheet, the read-out and the card

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B4 · Boxes, tricks and reactions offered where they can't apply

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B5 · Moves and reactions on a player's page

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B6 · When and how often in a fight

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B7 · Attack, defense and damage bonuses

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B8 · Conditions, saves and rage

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B9 · Error ranges, retries and dice

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B10 · Attributes, skills and picks on an agent

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B11 · Gear, requests and the Intel Phase

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B12 · Identities, disguise and dealing with people

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:

### B13 · Dramatic Conflicts, chases and vehicles

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-279 | 6dcff05 | m94-teamwork | Synchronized's flag replaced whole each backing (replacementUpdate), not merged into last round's |
| F-085 | 5c1d20f | m44-vehicles | auto-reveal waits while a side holds an unmade call (sidesToCall); rail offers the call, tells the GC who may call |
| F-088 | 4587f7b | m76-drivers, layout | card opened by Bail Out! (or Breaking Points/Hold Out) says so and the crash, no red ✗ or Needs line |
| F-209 | 4587f7b | m44-vehicles, layout | a lock's reason on the cards it closes; "No uses of the ability left" without "Needs"; second Change Strategies refused |
| F-238 | 75768b2 | m108-sure | Insane Stunt opens That's Impossible! only on foot or in a personal vehicle (`onlyIn`, the side's chase mode) |
| F-300 | 75768b2 | m108-sure | Insane Stunt's and The Getaway's use spent at the reveal (`spendOn: choice`); That's Impossible! still on a win |
| F-090 | f4d89ca | m107-dice-gear | Crew Dog's die tied to the vehicle's uuid; lost when the holder's no longer aboard, or the vehicle is deleted |
| F-100 | e4e0605 | m70-outdoors | a feat's synergy modifier dropped on a passive check (p94); smoke test in 51abd2f |
| F-101 | 51abd2f | m70-outdoors | `terrainOrUnderwater` condition; Aquatic Training's four rules use it; needs npm run pack |

Questions:
- F-085: the reveal now waits for the GC's button until a side holding Driving Instincts calls, however long; a player
  who doesn't want to call says so at the table and the GC reveals. The check card still lumps the call's penalty into
  "Dramatic Conflict" (module/actions/check.js passes the conflict's modifier as one number); naming it there means
  splitting the conflict's rows on the card, which touches the check assembly B3 works on, so it was left. Wanted?
- F-088/F-209: an opened card's unmet requirement is drawn without its ✗ (as a plain line), with the note under it in
  the warning colour. The lock reasons don't name the feat that set the lock (the lock isn't stored with its source);
  the chat card still names it.
- F-300: a use spent at the reveal isn't given back if the GC undoes the reveal (the Undo note says uses aren't taken
  back), so revealing again spends a second one; the GC refunds it by hand. Same as a win's use today.
- F-300: Insane Stunt's use is also treated as spent by choosing the Strategy (p83 words it the same as The Getaway's);
  the ability That's Impossible! keeps p369's spend on a win.
- F-238: a mount (chase mode "animal") doesn't count as a personal vehicle for Insane Stunt; a side whose mode can't be
  told (none set) leaves the Strategy open.
- F-090: only world actors are checked when someone leaves (agents are linked); the die also goes when the vehicle is
  deleted. A die handed to a crewmate isn't tied to the vehicle.
- F-101: the GC needs `npm run pack` for the pack change; worlds with an imported Aquatic Training keep the old rules
  until the item is refreshed from the compendium.

### B14 · Words on cards, dialogs and sheets

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:
