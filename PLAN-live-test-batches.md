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

Questions:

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

Questions:

### B14 · Words on cards, dialogs and sheets

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

Questions:
