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
| F-003 | 1c164c2 | premades | armor and racing helmets worn in packs/src/agents; local: npm run premades for the rest of the drift |
| F-008 | local | - | not traced: needs the v14 warning's stack trace (common factor: the racing motorcycle's included helmet) |
| F-126 | 8abe459 | b10-picks | gear-typed; typed derived modifiers keep the best of each type |
| F-128 | bc750e5 | b10-picks | sneak attack prerequisite reads the agent's dice, class abilities' included |
| F-134 | bc750e5 | b10-picks | feats record takenAt; Career Level 1 only checked against it |
| F-166 | e29b4ad | b10-picks | stage scores: Talent bought, Specialty after Talent, feat after both |
| F-170 | e29b4ad | b10-picks | open tie flagged (featChoice / grantsUnchosen) |
| F-171 | bc750e5 | b10-picks | tab reads taken/total |
| F-180 | 41d3145 | b10-picks | "(same)" feat takes its option (sameOption) |
| F-188 | e717c8c | b10-picks | warning names each skill and its maximum |
| F-189 | e717c8c | b10-picks, layout | "Free fortes" on the focuses panels and the builder |
| F-192 | e717c8c | b10-picks | only the origin's cap rise stops at 60 |
| F-195 | e717c8c | b10-picks | bonus points line, and a confirm before finishing |
| F-196 | bc750e5 | b10-picks | ranks counted from takenAt |
| F-204 | bc750e5 | b10-picks | Feat Tree reads open Intense Study picks |
| F-205 | 41d3145 | b10-picks | pack data; npm run cross-class run |
| F-249 | 41d3145 | b10-picks | pack data; npm run cross-class run |
| F-290 | 41d3145 | b10-picks | picksAtLevel on drained classes |
| F-301 | e29b4ad | b10-picks, layout | Origin step offers only ties |
| F-302 | 2409c5b | b10-picks | grant sameAs |
| F-303 | 2409c5b | b10-picks | pool grants ask nothing |
| F-304 | 8abe459 | b10-picks | Notice, Search, Tactics take the surprise box |
| F-305 | 8abe459 | b10-picks | `weakness` condition |
| F-308 | f5aed79 | b10-picks | knowledgeBonus apart from knowledgeInsight |
| F-328 | 2409c5b | b10-picks | named focus unticked |
| F-329 | 8abe459 | b10-picks | SHIFT_CHECKS |
| F-330 | 2409c5b | b10-picks | choicesTaken; repeat counts as unchosen |
| F-331 | 2409c5b | b10-picks | originForteLimit warning |
| F-332 | 8abe459 | b10-picks | own synergy raised in group checks; cards held to +5 |
| F-333 | 2409c5b | b10-picks, layout | note grant `asks` |

Questions:

- **New smoke batch** `b10-picks` (tests/foundry/b10-picks.smoke.js) holds a test per finding; `layout` gains "the builder's
  origin answers and ties" and "the focuses panel's free fortes"; `premades` checks the armor worn. Run `npm run pack`
  first: Gifted, City Dweller, Clergyman, Test Subject, Caustic, Polearm Basics, the Scientist, Virtuoso, Pointman and
  Schemer, the Gang Member, Police Detective and Lawyer NPCs and seven premades changed in packs/src.
- **F-003 (partly local)**: the worn armor and helmets are fixed in packs/src/agents; `npm run premades` still has the
  schema drift to write (pickExclude, under and the gear fields get their defaults when loaded, so play isn't affected).
- **F-008 (local)**: needs the v14 warning's stack trace.
- **F-134, F-196**: a feat now records the Career Level it's taken at (`flags.<system>.takenAt`): the builder writes 0 for
  feats taken as the agent is made, the level being gained in the level window, and a feat dropped on an existing agent
  or added from the Feat Tree gets the agent's level. A feat held from before has none and counts as before (Career
  Level 1 only "can't tell", Talented and Well-Rounded over every rank). A GC who drags a feat onto an agent to fix a
  past level gets that agent's current level; say if the GC should be able to set it.
- **F-166**: a feat's "lowest" reads the scores with the Talent and Specialty applied but not age or the Career Level
  increases (Candidate is for Level 1 only).
- **F-170, F-301**: a tie left to sheet order is still applied (first in sheet order) but flagged until chosen, so the
  numbers don't jump while the player decides.
- **F-180**: generalized: any feat with a "(same)" prerequisite and no option takes the option of the one feat it names
  (Grand and Perfect Skill Mastery, Practice Makes Perfect too) when there's exactly one.
- **F-205, F-249**: fixed in the packs' options (Ph.D. the class's skills, Versatility the class's cross-class ones). A
  skill made a class skill by the origin is still offered to Versatility.
- **F-290**: only the class ability picks are trimmed while drained; the record keeps them for the recovery.
- **F-304**: the surprise box is offered on every Notice, Search and Tactics check; ticking it is the player's call, as
  on Blend and Sneak. Paranoid's +4 stays on the hiding side's Blend/Stealth and Sneak/Hide.
- **F-308**: only Knowledge checks; a skill's untyped origin bonus still folds into its insight (no origin gives one today).
- **F-329**: "made to shift disposition" read as Influence, Performance, Domination, Slander and Endorsement; Performance
  is my addition (its success improves the crowd's disposition, p134–135). Coercion, Persuasion and Deception aren't.
- **F-330**: limited to class skills and maximum ranks of one origin; attribute grants may still name the same attribute.
- **F-331**: the forte's focus is judged against the origin's own focus limit; Authority's (no limit text) isn't checked.
- **F-332**: the synergy shown on the group cards is held to +5; Always Get Your Man's higher maximum isn't read there.
- **F-333**: a note grant may now ask for an answer (`asks`); only Clergyman's does.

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
