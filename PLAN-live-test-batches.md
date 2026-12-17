# Live test fixes, batches 1–14 (for cloud sessions)

Fix the 252 findings the live test left open: the 14 **Fix batches** in `docs/plans/live-test-findings.md` (F-004 and
F-085…F-333; a finding is in one batch only). It follows `PLAN-live-test-fixes.md`, which fixed F-001…F-084: read its
"What a cloud session can and can't do here" and "How to work each finding" first, and keep to them. This file says
only what differs, and holds the record.

The branch is `claude/nifty-hopper-asl2ut`. Each batch is worked on a local branch `fix/bNN` in its own worktree
(`/home/user/wt/bNN`), then merged into it. Don't merge into `develop`, push a tag or release anything: Alex reviews the
branch and runs the Foundry checks on his machine.

## Status (2026-12-17)

All 14 batches are built and merged into `claude/nifty-hopper-asl2ut`. Of the 252 findings, 249 are fixed. F-003's
last part is local (`npm run premades`), F-095 is fixed as far as the code shows but its live repro's cause is
unconfirmed (see its entry), and F-008 still waits for the warning's stack trace on Foundry. On 2026-12-17 the partly
fixed F-125, F-155, F-156, F-169, F-182 and F-266 were finished, and F-095 closed one more gap (each entry's "Finished
on" line). `npm test`, `npm run lint`, `npm run build` and `npm run cross-class -- --check` pass on the merged branch.
No smoke test has run: every batch's table below names its batches, and 11 new smoke files (`tests/foundry/b02-use` …
`b14-words`) hold one test per finding. The 18 core-rulebook checks in `docs/plans/book-checks.md` §2 were done the same
day; their smoke batches are named there.

On Alex's machine, in this order:

1. `npm run pack` (feats, classes, NPCs, organizations, premades and icons changed in nearly every batch).
2. `npm run smoke:all` on Foundry 14. The batches changed shared check, attack, reaction and condition code, so a full
   run is the honest check rather than `--changed`.
3. On Foundry 13: `boot`, `m155-conditions`, `org` and `queries` (B1).
4. `npm run premades` (B4, B7, B10 changed the classes and gear the premades copy), then the `premades` batch.
5. The Questions under each batch were answered on 2026-12-16: Alex wants the clock to move in fights, and the rest go by
   the rules as written. Each has an "Answered" line saying what the book says and what changed.
6. The `layout` batch, and the `text-centring` skill at 1.25× and 1.5× for the safe houses' "held" note (F-169).
7. Questions left on 2026-12-17 for Alex:
   - F-079: New Mission without End Scene carries the last scene's once-a-scene uses into the new Intel Phase. Should New
     Mission run End Scene itself?
     Answered 2026-12-16: yes, as a tick in New Mission's dialog, "End the current scene first", ticked to begin with.
     End Scene isn't safe twice (a Debt's collectors call again, Responsibilities count down, a gear swap is offered),
     so a GC who has just ended the scene unticks it. It runs before New Mission's steps, as End Scene closes an Intel
     Phase. Smoke: gc-dice.
   - F-046 (e): a personal vehicle is driven with Acrobatics and its focuses come from Drive (Table 4.71's footnote).
     Without the Drive focus we add only the table's penalty; should p100's half ranks and wider error range apply too?
     Answered 2026-12-16: p100's half ranks are written for focus skills ("any focus skill"), which Acrobatics isn't, so
     the ranks all count. But p110 calls the check without the focus untrained, so the error range widens by 2 (p94) on
     top of Table 4.71's penalty; It's All Relative halves it (borrowedFocusRanks). Smoke: m44-vehicles.
   - F-075: a GC-requested opposed check against a mastermind or henchman can't narrow the threat range, as the request
     names no target. Add a target to the request?
     Answered 2026-12-16: yes. Request a Roll has an "Aimed at" choice for skill and Knowledge checks (the scene's
     characters, the GC's own target first); the card names them, and the roll reads them in place of the roller's
     target. Smoke: rolls ("a check the GC aims at a mastermind…"), layout.

## Local run (2026-12-16)

Steps 1–4 and 6 above were done on Alex's machine and merged into `develop`:

1. `npm run pack`.
2. `npm run smoke:all` on Foundry 14: the first run had 107 failures. Fixed in four merged branches and a few commits on
   `develop`; the second run had 1 (the Level 5 macro's test, by chance; fixed in 212e4c5f) and 4 known flakes. Most were
   tests written blind (Level 0 agents hold no ranks; dialogs have no Cancel; stale expectations after other batches'
   fixes). Shared harness causes: test scenes now have no token vision (F-027's sight hid every other token from a GC
   controlling an agent) and no padding (a token in the padding stood outside the scene's edge, which blocks sight since
   F-035). Real code bugs found and fixed: stabilizing threw on frozen operation options; a moved token's position was
   read before Foundry 14 had moved it (Leap, F-121's distance); Head Butt's button stayed after use (F-160); Mingling
   Basics' crowd synergy was dropped on passive Stealth by F-100's rule; True Believer's flag keyed by uuid was split at
   the dots, so nothing was put back (F-258); selling Spending Cash cut cash already on hand (p219); the level window
   picked no class at Level 0 (F-011); the Classic vehicle record kept the typed numbers (F-067); an archetype took a
   4-pack of bugs for Bug Basics' 1-bug Possession (F-276); the Limited view and respec buttons failed the layout audit;
   a square pick left waiting swallowed the next one's click (the cascade behind the grapple timeouts after the
   Suppressive Fire flake); F-008 traced and fixed (49582670).
3. Foundry 13: `boot`, `m155-conditions`, `org` and `queries` pass (F-004's icons included); `queries` needed its own
   asks to name their sender on v13, and the turn panel to skip fitting itself once closed (ebbaac3f).
4. `npm run premades` (b2ae59b9), then the `premades` batch: passes.
6. The `layout` batch is clean. Centring at 1×, 1.25× and 1.5×: the respec level buttons at −0.2px; the Safe House
   "held" note at 0.6px (Modern Abilities) and within −0.2px (Classic button). The Modern Field-tab row's note isn't
   measured by either audit, and F-104's "Feats and abilities" fold isn't drawn in the layout batch's turn-panel case.

Step 7's three questions are answered, built and smoke-tested on Foundry 14 (2026-12-16): `gc-dice`, `m44-vehicles`,
`rolls` and `layout` pass (141 tests). `npm run smoke:all -- --changed` on their files ran 192 batches: 1 failure and 3
flakes that passed on the retry (`m149-fight-state`'s deleted attack card, the Conspiracy in `m63-conflicts`, the body double in
`resource-picks`). The failure, `m115-environment`'s pressure saves, is a race in the test and not from this work: it
waits for the `bends` flag, then expects `stunned`, which `giveBends` adds in a second write. It failed on 86149328 without
these changes too, and passed 4 of 4 alone with them. Not run on Foundry 13.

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
  Answered 2026-12-16 (Alex): yes, the clock moves in fights; no change.
- F-004: the replacements were picked from public lists of core's icons (one checked on 13.351), not from either
  install; the boot batch's image check confirms them on both cores. Some are near rather than exact (a wheel for a
  car, a wing for a plane, a sailing ship for a boat, goggles for a gas mask). Swap any you'd rather not have in
  module/rules/core-icons.js, scripts/parse/gear.js and the packs.
  Answered 2026-12-16 (rules as written): a display choice, not a rules one: the book has nothing on core's icons. No change.
- F-324: a second GC on Foundry 13 is still refused (M211's limit: a claimed GC id is never believed); the fix is the
  words, said before anything is filled in. Running a conflict action on the second GC's own client instead would race
  the first GC's queue, so it wasn't done.
  Answered 2026-12-16 (rules as written): not a rules question (who may act as GC on Foundry 13 is the platform's limit, not the book's). No change.

### B2 · Things an agent has but can't use

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-197 | a30671a | b02-use, m107-dice-gear, origins | a pick naming a Reputation entry brings it (freePickChoices); Trap Door's past Caliber V too |
| F-326 | a30671a | b02-use, origins | same cause as F-197 |
| F-277 | 79caabc | b02-use, layout | Cross-Class Ability's row holds its picks' buttons (ownRefs) and names them |
| F-327 | 79caabc | b02-use, layout | origin:<id>:<option> rules on the Specialty's row |
| F-104 | 632138e | b02-use, layout, m153-turn | turn panel fold "Feats and abilities" (TURN_FOLDS gains `abilities`) |
| F-202 | 1b5dc18 | b02-use, m127-intel-phase | "A Caliber higher" button in the Intel Phase picker; loadout `raised`, raisedPickOpen |
| F-223 | 27737e0 | b02-use, m64-maneuvers | Gun-Fu's `gunFuFinal` follow-up; a named weapon on finalAttack follow-ups |
| F-155 | 79caabc | b02-use, layout | partly: rows name the choice (chosenChoices, featChosenLabel, originChosenLabel); cards still credit the ability |
| F-269 | 79caabc | b02-use, layout | levels note gives way first (`spycraft-file-row__levels`) |
| F-307 | 79caabc | b02-use, layout | origin rows list their non-button rules with uses left (`gives`) |

Run: b02-use (new, tests/foundry/b02-use.smoke.js), layout, m107-dice-gear, origins, m127-intel-phase, m153-turn,
m64-maneuvers.

Questions:

- **F-197, F-326**: only a free pick that names its item (`name` or `names`) brings a Reputation-only entry; a pick by
  kind or category still never does. Where a name is both a pick's and a Reputation entry's at one Caliber (Smuggling),
  the pick's comes first. An item held from an origin's or ability's free pick (source "origin") is no longer warned as
  Reputation-only, whatever it is: a GC who sets that source by hand on a Reputation entry isn't warned either.
  Answered 2026-12-16 (rules as written): a Reputation-only entry may be had only by spending Reputation or Net Worth (p229, p231, p233, p237); an ability that names the item gives it (Eye in the Sky p50, Playboy p26), and a pick by kind is a gear pick, which can't. No change; the order at one Caliber and the loadout's warning are data choices the book doesn't touch.
- **F-155**: the rows name the choice; the chat cards and the Field tab's action groups still credit the ability or
  feat by its own name ("Research Project", "Criminal Mind"). Naming the option there means threading it through every
  card's source line, left for a decision. An option picked twice reads "Feat ×2".
  Answered 2026-12-16 (rules as written): how a card credits an option is display; the book doesn't decide it. No change.
- **F-307**: a Talent's or Specialty's rules without a button are listed in the system's own words (describeRule, as
  the item's sheet shows them), so some read as numbers and conditions ("Check +2 [skill: Survival]") rather than the
  book's sentence. Feats and class abilities keep their folds' descriptions; their non-button rules aren't listed.
  Answered 2026-12-16 (rules as written): display; the book doesn't decide how a row words a rule. No change.
- **F-104**: the fold lists feats', class abilities' and the origin's buttons (not gear's), with no gate of its own:
  each action's own rules refuse it, as from the sheet. The eight unarmed stances, the rages and the Soldier's actions
  come with it. A turn panel for an NPC shows its abilities' buttons too.
  Answered 2026-12-16 (rules as written): each ability's timing is its own text's, which the action's rules hold; the fold is display. No change.
- **F-202**: only the Intel Phase's picker offers the pick a Caliber higher; the builder's gear step doesn't (it picks
  Possessions and the like, not mission picks). A kit isn't offered it, its category being chosen as it's taken. The
  button needs an entry above the mission's Caliber, and none is offered at Caliber V, where the allowance gives
  upgrades (F-225).
  Answered 2026-12-16 (rules as written): Gear Prep (p39) and its kin make 1 mission gear pick as if the Caliber were 1 higher, and give upgrades at Caliber V instead; mission picks are made in the Intel Phase (p219), not the builder's Possessions. No change.
- **F-223**: with both hands full, Gun-Fu's weapon falls and the card says so; a critical Disarm with no hand free
  keeps its "a teammate or ally may take it" line. The final attack fires the taken weapon by id, while it's still held.
  Answered 2026-12-16 (rules as written): Gun-Fu (p85) readies the disarmed firearm and fires it as a free final attack; readying needs a hand, and the book makes no exception for Gun-Fu. No change.

### B3 · One total for the sheet, the read-out and the card

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-086 | 99de0e8 | b03-totals | table DC filled as the feats read the rows; read-out reads chosenRules (conflict context, boxes) |
| F-099 | 99de0e8, 38dbec2 | b03-totals | skill (chosenRules), Knowledge (knowledgeCheck), save (ticked into saveBonus), attack (ticked into the estimate) |
| F-106 | 38dbec2 | b03-totals | targetAttackModifiers, read by roll and estimate |
| F-109 | 38dbec2 | b03-totals | club stand-in estimated; no shots on a clubbing card |
| F-110 | 38dbec2 | b03-totals | withImprecise (module/rules/gear-rules.js), read by roll and estimate |
| F-129 | 99de0e8 | b03-totals | freed gear takes no penalty; Hands-On part reads dropTags |
| F-162 | 99de0e8 | b03-totals | sheet Initiative = initiativeBonus |
| F-190 | 99de0e8 | b03-totals | refresh bumps the read-out's memo; words fixed |
| F-191 | 99de0e8 | b03-totals | sheetSkillTotals (ranks in the rules' context) |
| F-193 | 99de0e8 | b03-totals | sheet Knowledge = knowledgeCheck |
| F-206 | 99de0e8 | b03-totals | sheetSkillTotals |
| F-244 | 99de0e8 | b03-totals | dialog reads the focus picked; sheet reads the first focus (focusedCheck) |
| F-246 | 99de0e8 | b03-totals | key bonus with the key focus; untyped and Knowledge checks; lecture DC with the related focus |
| F-181 | 205b73b | layout | `__odds--note` wraps |
| F-210 | 99de0e8 | b03-totals | checkChance counts autoSucceed (module/rules/check-readout.js) |
| F-085 | 99de0e8 | b03-totals | B13's leftover: the called Strategy's penalty on its own card line |

Run: b03-totals (new, tests/foundry/b03-totals.smoke.js), layout. The read-out changes touch every roll dialog, so
m184/m185's dialog batches, check-tags, tables, rolls, combat and conflict are worth a run too.

Questions:

- **The sheet's skill totals** are now an untyped check with the skill, as the dialog previews it (previewCheck with
  the rules that certainly apply), worked out on each render (sheetSkillTotals). A rule for one check alone isn't on
  the sheet. A focus skill's row is read with the agent's first focus, the one the dialog starts on: a Virtuoso whose
  key focus isn't their first sees the field's bonus only in the dialog. Say if the sheet should show the key focus.
  The NPC sheets keep their stored totals.
  Answered 2026-12-16 (rules as written): which focus the sheet shows is display; the book doesn't decide it. No change.
- **The sheet's Initiative and Knowledge** read the roll's own functions, so a readied Breakthrough shows on the
  Knowledge total until it's spent, and a status-dependent bonus (Vehicle Familiarity at the wheel) shows only while it
  holds.
  Answered 2026-12-16 (rules as written): display; the book doesn't decide it. No change.
- **F-086's DC field** now holds the table's DC as the roller's feats read it, and a DC typed over it stands as typed
  (before, the feats' shift was added to a typed DC). The Advocate's, Faceman's and Con Artist's "Also seen" entries
  (Crusade, the rally, Quick Change, Cover-Up, Bait and Switch's Defense, Red Herrings) weren't traced one by one: those
  that are boxes or conflict context are fixed by the shared rules; any that are situations not marked `preview` still
  count only at the roll.
  Answered 2026-12-16 (rules as written): the book gives the table DCs and the feats that read them (p127, p194), and leaves a DC the GC sets to the GC (p399); a typed DC standing as typed is that. No change.
- **F-210**: One in a Million's attack odds (classesH) aren't changed; the attack's hitChance doesn't read sure results.
  Answered 2026-12-16 (rules as written): the odds a dialog shows are display. No change.
- **F-246**: Breakthrough on a Knowledge check spends the readied use as it's rolled, as on a skill check. True Believer
  (classesF) still lacks `untyped` and was left (another batch's ability).
  Answered 2026-12-16 (rules as written): True Believer's +4 synergy is for every check with a By Any Means skill (p33), an untyped one too; B12 already gives it on untyped checks (faef196, `untyped: true`). No change here.
- **F-181**: the note wraps onto a second line in the read-out; the layout batch's M185 test now also checks it's not cut.
  Answered 2026-12-16 (rules as written): display. No change.

### B4 · Boxes, tricks and reactions offered where they can't apply

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-087 | 16f2c0a | b04-offers, layout | shared cause: boxes drawn before the check is chosen; module/actions/rule-boxes.js shows only those chosenRules still asks |
| F-214 | 16f2c0a | b04-offers, layout | same filter; box name and words wrap as one run (feat-toggles.hbs, combat-rounds.css) |
| F-187 | 16f2c0a | b04-offers | masteries' Knowledge rules name their skills; Knowledge dialog filtered by synergy; needs npm run pack |
| F-199 | 16f2c0a | b04-offers | Skill Mastery picks 1 class skill (`@optionPicks`), cross-class too; needs npm run pack, npm run premades |
| F-203 | 16f2c0a, b56a2ef | b04-offers | refusal names the option (declareNeedsDc) |
| F-259 | 16f2c0a | b04-offers | condition `classSkillOf`; opposing social roll asks Crusade/Master Thief (otherResult); needs npm run pack |
| F-263 | 16f2c0a | b04-offers | GC's "Convincing (name)" on a hidden card; question names Convincing |
| F-107 | 48c9c9f | b04-offers | trick `when.weapon.kind: firearm`; needs npm run pack |
| F-117 | 48c9c9f | b04-offers | each Melee trick's `when.weapon`; availableTricks reads it; needs npm run pack |
| F-148 | 48c9c9f | b04-offers | Trick options carry their actions; toggleAttackFields hides the rest |
| F-178 | 48c9c9f | b04-offers | moveFirst tricks only from their own button |
| F-115 | 48c9c9f | b04-offers | tradeoff field's data-show-attack; No Quarter only with sneak dice to deal |
| F-113 | 48c9c9f | b04-offers | trigger `drop`; needs npm run pack |
| F-118 | 48c9c9f | b04-offers | trigger `drop`; NPC copies synced; needs npm run pack |
| F-119 | 48c9c9f | b04-offers | reaction `notError` |
| F-130 | 48c9c9f | b04-offers | Reaction.available (module/actions/chance.js) |
| F-141 | 48c9c9f | b04-offers | condition `roundMove`; needs npm run pack |
| F-254 | 48c9c9f | b04-offers | action part undoneOnClose; rollSkillCheck `free`; Jump line's full stop |

Run: `npm run pack` first (feats: the three skill masteries, Axe/Club/Great Sword/Hammer/Knife/Polearm/Spear/Staff/Sword/Whip/
Fencing/Flail/Autofire Basics, Snap Shot, Cleave Basics/Mastery, Mobile Defense/Offense; classes: Advocate, Cleaner, Faceman,
Hacker, Intruder, Scientist, Scout, Sleuth, Snoop, Wheelman, Pointman, Schemer; NPCs Assassin, Mercenary, Special Forces
Trooper, Swordsman; premade Jungle Commando), then b04-offers (new: tests/foundry/b04-offers.smoke.js) and layout. Every
check, Knowledge and attack dialog changed, so b03-totals, m184/m185's dialog batches, feats, m69-styles, m110-grapple-chance,
m138-feats, combat and targeting are worth a run too. `npm run premades` brings the premades' class copies (Skill Mastery,
Crusade, Fatal Attack) up to date.

Questions:
- **The shared cause** (F-087, F-214 and their Also seens): the check dialog's boxes were worked out before the check was
  chosen, so every rule bound to a check, skill or attribute was asked on all of them, and stayed unticked where it already
  counted. The dialog now hides, and unticks, a box the chosen check doesn't ask (it can't apply, or applies by itself) and
  gives it back as it was left when the check comes back. The roll never counted a hidden box, so only what's shown
  changed. Mark of a Professional's half time stays a box: whether a check is opposed isn't known from the dialog.
  Answered 2026-12-16 (rules as written): Mark of a Professional halves the time of unopposed checks only (p202), and the dialog can't tell an opposed one, so its box stays; which boxes are shown is display. No change.
- **F-199**: an agent who already took Skill Mastery has no skill picked until the class sheet or builder asks, and gets
  nothing from it till then (the agent's warnings list the open pick). A Pointman's or Schemer's cross-class Skill Mastery
  picks from their own class skills, as the option's picks read the holding class; the book says the other class's.
  Answered 2026-12-16 (rules as written): Masks' Skill Mastery picks from "your Faceman class skills" (p37), and a cross-class pick is that class's ability (p42, p81). Changed in 94a6c38: the cross-class entry carries the emulated class's class skills, so a Pointman's or Schemer's Masks Skill Mastery offers the Faceman's (needs npm run pack, npm run premades). An agent with no skill picked yet: data, no change.
- **F-259**: the opposing roll asks Crusade on the client of whoever presses "Roll X's …", usually the GC, not the
  Advocate's player. A Pointman holding Crusade cross-class has no Advocate levels, so the box is asked on any opposed check.
  Answered 2026-12-16 (rules as written): who is asked is display. Crusade isn't on the cross-class list (p42; the Schemer's is the Pointman's, p81), so a Pointman or Schemer can't hold it and the case doesn't arise. No change.
- **F-263**: the GC presses Convincing for the agent on a hidden card, when the player asks; it spends that agent's die and
  use. The holder can't see a passive check, so the alternative was telling them it happened (and that it succeeded).
  Answered 2026-12-16 (rules as written): Convincing (p36) makes an opponent re-roll a successful check that would see through the cover; a passive check is the GC's to roll and the player hears of it only if its success tells him something (p91). The book doesn't say who offers the re-roll. No change.
- **F-107**: Two-Shot Burst needs a firearm; the book's "Single-Shot or Burst modes" isn't checked against the weapon's modes.
  Answered 2026-12-16 (rules as written): Autofire Basics' trick is for a weapon fired in Single-Shot or Burst mode
  (p182), which a firearm alone doesn't make sure of. A weapon's descriptor now carries its fire modes and the weapon
  condition `mode` reads them, so a Full Auto only weapon (a Gatling) gets no Two-Shot Burst; the feat and the
  Mercenary's and Special Forces Trooper's copies changed (4e7fcba; needs npm run pack).
- **F-178**: Leap, Roll and Shadow Walk also leave the Trick select (their move is the trick); say if those should stay with
  the move left to the table.
  Answered 2026-12-16 (rules as written): the book labels all five "(Trick)". Driving Punch and Spear Charge must move
  at least 10 ft. toward the target (p187, p181), while Roll, Leap and Shadow Walk only "may" move (p189–190), so
  they're tricks to pick with no move made. Roll, Leap and Shadow Walk are back in the Trick select; Driving Punch and
  Spear Charge still come only from their buttons (trickWithoutMove, 4e7fcba).
- **F-130**: Open Stance's Grapple and Trip beyond Reach, and The Notebook's button with no uses (Also seen), weren't changed.
  Answered 2026-12-16 (rules as written): Open Stance answers only a miss by an opponent within the holder's Reach
  (p191), and its press already refuses one beyond it; The Notebook is once a session (p35), and with no use left it
  does nothing. Both keep to the book; whether a button that can't apply is drawn is display, not a rule: no change.
- **F-141**: out of a fight the round's move isn't known, so both feats are the player's call there, as before.
  Answered 2026-12-16 (rules as written): Mobile Defense trades Initiative Count for a dodge bonus each Standard Move or
  Run, and Mobile Offense's final attack comes once a round with a Standard Move (p177): both are a fight's. The book
  says nothing of them outside one: no change.

### B5 · Moves and reactions on a player's page

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-120 | 4514022 | b05-moves | shared cause: onPreMoveToken vetoed placeTokens' forced moves on a player's client; it skips them now |
| F-158 | 4514022 | b05-moves | same cause; moveThenAttack stops when the token didn't move; passedThrough words |
| F-121 | 4514022 | b05-moves | distanceBetween reads the token's document; moveThenAttack/cleaveStep await movementAnimationPromise |
| F-161 | 4514022 | b05-moves, m114-bodies | harmless occupants fill their square (end), only able ones bar passing |
| F-138 | 4514022 | b05-moves, feats | a target-side reaction's final attack targets the card's attacker |
| F-139 | 4514022 | b05-moves, feats | uses checked at the press; commit returns false when the card refuses; GC accepts the mark since a3e70d9 (B12) |
| F-234 | d5957bf | b05-moves, m153-turn | auto-opened panel raises open DialogV2s after it |
| F-243 | d5957bf | b05-moves, m153-turn | deleteCombat closes panels (F-040); a gone fight's panel refuses presses, runAction too |
| F-164 | 5052203 | grapples | grapple trick field `throwFeet` (rule-problems), flingSquares; needs npm run pack |

Run: `npm run pack` first (Wrestling Moves changed), then b05-moves (new: tests/foundry/b05-moves.smoke.js), grapples,
feats, m114-bodies, m153-turn, queries.

Questions:
- **F-120, F-158**: every move the system makes (placeTokens: tricks' lead-ins, shifts, pushes, pulls, grapple moves)
  now skips the occupancy check on a player's client, as it always did on the GC's. Each picks its square by its own
  rules (leadInProblem, shiftSquares, blockedAround), so none should end in a taken square; a gap in one of those would
  now show as two tokens on a square rather than a refusal.
  Answered 2026-12-16 (rules as written): the book says where each move may end and what it may pass (p328, p182,
  p189–190), not whose client makes it, and each move the system makes picks its square by those rules: no change.
- **F-161**: with the book's "only 1 character … may occupy" read literally, a dead, unconscious or helpless body fills
  its square too: a player can't end a move on a fallen opponent's token (the GC still can). Hidden characters (hidden
  from the mover, or hidden by the GC) still don't count, so as not to give them away.
  Answered 2026-12-16 (rules as written): only 1 character of Medium or greater Size a square, and a bound, flat-footed,
  helpless, hidden, invisible, stunned, unconscious or dead occupant may only be passed through (p328): the code
  matches. The book doesn't say how a mover finds out about a hidden character in the square they move to (p344), so
  those still don't count: no change.
- **F-121**: distanceBetween now measures every token from its document's position (also a TokenDocument passed in,
  which used to read its top-left corner). Everything that measures through it reads where tokens stand, not where the
  map has drawn them so far.
  Answered 2026-12-16 (rules as written): no rule decides it; distances are counted between the squares characters stand
  in (p328), as distanceBetween now reads them: no change.
- **F-138**: the strike back is aimed at the attacker; that it opened as Unarmed with a knife drawn is F-112's shape,
  left to that finding.
- **F-139**: a reaction whose card mark is refused (taken meanwhile) does nothing for the plain final attack, Hand of
  God and Strut's dice; the reactions that mark the card after posting (free maneuvers, poison, healing) still rely on
  the press check and the one-at-a-time guard.
- **F-234**: the panel is drawn, then any open dialog is brought back in front; no notice says a question waits. A
  dialog opened later is in front anyway.
- **F-164**: the 15 ft. are measured from the grapple's square, the GC picks (as for Throw), and with no pick the
  nearest empty square is taken. A wall between the grapple and the square rules it out.
  Answered 2026-12-16 (rules as written): the holder throws the held character into an unoccupied square up to 15 ft.
  away (p191), as Throw does into an adjacent one (p360). The grapple's square is where both stand, so the 15 ft. count
  from it; the book doesn't say who works the map, and the GC places the token where the holder says: no change.

### B6 · When and how often in a fight

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-111 | 6bdc737 | b06-timing, m74-strikes | shared cause: one record (the combatant's `actions`) for every "when"; `countStart` (countActions, countStarts); needs npm run pack |
| F-114 | 4514022, 6bdc737 | b06-timing, b05-moves | B5's press check; a card's reactions go with its round (`staleCard`) |
| F-122 | bac211b | b06-timing, m74-strikes | reach box `likely`, ticked where the target is 5 ft. past Reach; needs npm run pack |
| F-140 | 6bdc737 | b06-timing | `ownCount`; input max min(6, BDB); needs npm run pack |
| F-142 | bac211b | m94-teamwork | band melee or CQB; needs npm run pack |
| F-143 | 691ffe2 | b06-timing, m83-close-combat | the free Feint draws the weapon (maneuvers.js snakeDraw); a draw no longer asks; needs npm run pack |
| F-221 | 6bdc737 | b06-timing | `ownCount`; needs npm run pack |
| F-241 | 6bdc737 | b06-timing, m74-strikes, m153-turn | `extraHalves` on the budget; Tempo's gift (surgeFrom/surgeRound, surgeTurn, lapseSurgeGifts) |
| F-242 | 6bdc737 | b06-timing, m156-bookends | the gate counts `cheaperTimes` |
| F-282 | 6bdc737 | b06-timing, m65-hit-triggers | `opening`, `coveredTerrain`; Scout and the Jungle Commando premade; needs npm run pack |
| F-311 | 6bdc737 | b06-timing, feats | combat flag `firstStandardRound`; firstRound() |
| F-252 | 6bdc737 | b06-timing | reaction `next`; recordAttack's charge keeps `after`; needs npm run pack |
| F-281 | 6bdc737 | b06-timing, m94-teamwork | `roundActed` (shared with First Strike) |
| F-298 | 27f5630 | b06-timing, m80-guarding | addFluid standOff −5 on accepting |
| F-315 | 6bdc737 | b06-timing, m109-abilities | combatant `idleRound`; actionBlock refuses |

Run: `npm run pack` first (Follow-Up Shot, Hail of Fire, Darting Weapon, Flashing Weapon, Two-Hit Combo, Warrior's Grace,
Two-Weapon Basics/Mastery, Combat Expertise, Dueling Basics, Horde Supremacy, Snake Strike; classes Brawler, Scout,
Triggerman; NPCs Assassin, Swordsman; premade Jungle Commando), then b06-timing (new: tests/foundry/b06-timing.smoke.js),
m74-strikes, m83-close-combat, m94-teamwork, m80-guarding, m109-abilities, m65-hit-triggers, m153-turn, m156-bookends,
feats, b05-moves. Every action now passes the budget gate's cheaper-time check and the First Strike idle check, so
combat and targeting are worth a run too.

Questions:
- **The shared cause**: "at the start of your count", "on your count", "at the start of a round", "your next half
  action" and "immediately" now all read one record, the combatant's actions this round (module/rules/fight-timing.js).
  A count's start is the actions it had as the turn began (set on the GC's client as the turn starts); a count whose
  start isn't recorded yet is taken to be at its start. A count-start action taken moves the start on past its own
  final attack, so Hail of Fire's second shot (or another count-start feat) may follow at once.
  Answered 2026-12-16 (rules as written): Follow-Up Shot, Two-Hit Combo and the like come "at the start of your
  Initiative Count" (p183, p190), and Hail of Fire's second final attack comes with Follow-Up Shot's (p184): the one
  record reads them as the book does: no change.
- **F-114**: every reaction on an attack card made in a fight is now offered only in that card's round (Snap Shot's
  "immediately"); a card made outside a fight keeps its buttons. Say if any reaction should outlast its round.
  Answered 2026-12-16 (rules as written): none does. Every reaction in the book answers the attack at once
  ("immediately": Snap Shot p184, Cleave p179, Combat Instincts p174, Remiss and Double Twirl p180, Thrust Kick p188,
  Open Stance p191; "when he misses you": Hand of God p189; "before any threat is activated": Peculiar Dodge p192),
  so a card's reactions now end with the turn it was made in (staleCard's `turnOf`). Strut's "your next half action"
  (p68) may now fall in the next round, until the agent acts in it. 4d1cd5b; smoke: b06-timing.
- **F-140**: re-taking Combat Expertise on one's own count still replaces the first trade (the book doesn't say once a
  count); off the count it's refused.
  Answered 2026-12-16 (rules as written): a trade during your Initiative Count as a free action, for 1 full round, up to
  +6 (p174). The book neither limits it to once a count nor says two trades add up, so a second replaces the first: no
  change.
- **F-143**: the weapon drawn is a stowed one not readied this combat as far as the combatant knows (`readied` holds only
  weapons whose holster or sling changed the count); the player picks among them. With none, the Feint goes on and the
  die is asked at the attack as before.
  Answered 2026-12-16 (rules as written): the draw is of a weapon "not yet used" this combat (p177), not one not
  readied. The combatant now keeps the weapons it attacked with this combat (`usedWeapons`), and the draw offers any
  stowed weapon not among them, one drawn and put away unused included (snakeDrawable, 7a84a09). With none, the Feint
  goes on as before.
- **F-241**: Tempo's teammate may take any non-attack action on the Tactician's count, once; unused, it lapses as the
  Tactician's turn ends. A Surge pressed off the Tactician's own count gives a gift that can't be taken (and lasts the
  round as an extra half action), since the book puts it on the Tactician's count.
  Answered 2026-12-16 (rules as written): the teammate's half action is taken during the Tactician's count, right after
  his own extra one (p83), and a character takes free actions during his own count (p325). Surge of Speed, a free action
  (p177), is now refused off one's own count (`ownCount` on the feat, Tempo's copy and the Team Leader premade's;
  7a84a09; needs npm run pack), so no gift that can't be taken is given. The gift lapsing as the count ends matches the
  book.
- **F-242**: only the gate is changed: the cheaper rule is still asked, and its die paid, as the action is taken. A
  cheaper rule whose die can't be paid lets the action through the gate, which then charges its full time with the
  over-budget warning.
  Answered 2026-12-16 (rules as written): Wily makes the Joint Action or Regroup free for 1 action die (p83). The gate
  now counts a cheaper time only when its dice can be paid (affordable: no die left, shaken IV or Undermine rule it
  out), so at enforce an action with no room and no payable die is refused first (7a84a09). The die is still asked and
  paid as the action is taken.
- **F-282**: "the start of the first round" is read as the surprise round's or the first standard round's start, before
  anyone acts in it; the terrain is refused when the map names another, and asked when none is set.
  Answered 2026-12-16 (rules as written): Overrun is declared "only at the start of the first round of combat;
  thereafter, the option is no longer available" (p46). It was allowed at both an opening surprise round's start and the
  first standard round's, and at a later Ambush's surprise round; now only in the fight's first round (the surprise
  round, if there was one), before anyone acts (overrunMoment, 7a84a09). The terrain is the book's (p46): asked where
  the map sets none, as before.
- **F-311**: a later Ambush's surprise round doubles the dice too (it's a surprise round); the round after it doesn't.
  Answered 2026-12-16 (rules as written): Shoot First doubles the dice "during the surprise round or first standard
  round of any combat" (p71), and a fight's Ambush makes "1 additional surprise round" (p170). That is a surprise round,
  and the book doesn't except it: no change.
- **F-315**: the idle round refuses every action through the shared gate, the GC's NPCs included (a Counter-Terrorist
  NPC built from the class). Saves and reactions that aren't actions aren't refused.
  Answered 2026-12-16 (rules as written): "You may not act in any way during the round after" (p72): the gate refuses
  every action, attacks made as reactions included (rollAttack asks it). A save isn't something the character does, and
  the book is silent on a feat's reroll that isn't an action: no change.

### B7 · Attack, defense and damage bonuses

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-091 | 0fb2880 | b07-bonuses | `likely` + `obviousArmor` (gear concealment); derivedBy counts likely rules; needs npm run pack |
| F-112 | 7035bd1 | b07-bonuses, b05-moves | reactionAttack (module/rules/strikes.js): card's weapon, same opponent for `miss` triggers, target side asks (F-138's knife) |
| F-127 | 1293e34 | b07-bonuses | `tripResist`/`bullRushResist` (Equilibrium Mastery, Great Sword Basics, Still Standing); Stand Off check `action: standOff`, `cargoNear` (rollerContext); needs npm run pack |
| F-159 | 1293e34 | b07-bonuses | Mud in Your Eye a Feint trick (pickTrick, oncePerOpponent); Street Brawler synced; needs npm run pack |
| F-220 | a19ed46 | b07-bonuses | `type: "dodge"` on `defense` modifiers (rule-problems allows it), dodgeApart into extraDodge; premades' Soldier synced; needs npm run pack |
| F-255 | 5834f31 | b07-bonuses | derived target `armorDefenseRaise`; needs npm run pack |
| F-310 | a832344 | b07-bonuses | legacyOnce (module/rules/feat-rules.js) in deriveAgent's sources |
| F-325 | 5695b3d | b07-bonuses | condition `finalFrom`; Military Commander, Team Leader synced; needs npm run pack |
| F-160 | a9a9fba | b07-bonuses, m110-grapple-chance, grapples | `headButt` effect; damage-card button (headButtFlash); grapple Injure cards marked `unarmed`; NPCs and premade synced; needs npm run pack |
| F-177 | b4c1e41 | b07-bonuses | `adjacent` on handOfGodTurn; needs npm run pack |
| F-217 | c67028a | b07-bonuses, m105-fixes | weaponDescriptor `vehicleMounted`; needs npm run pack, npm run premades (Wheelman courier) |
| F-250 | 7d21039 | b07-bonuses, combat | allowedActions: no `threat` once `attack.damageMessage` |
| F-253 | 3fec6cd | b07-bonuses | Juggernaut asked (planAndWrite's `juggernaut`, query `juggernaut`); juggernautShare |
| F-256 | c36fbd1 | b07-bonuses, m88-sweeps | standardDamage `{ feats: true }` for the cyclone |
| F-273 | ef92692 | b07-bonuses | Martial Arts' `*Kick` rules; Martial Arts Master synced; needs npm run pack |
| F-274 | 6f88dfc | b07-bonuses | burstsOnContact (module/rules/combat.js) |
| F-275 | 6bb8602 | b07-bonuses | CQB Supremacy's `withoutFeat` gone; needs npm run pack |
| F-287 | 05ad707 | b07-bonuses | `targetSpecial: false` on mowDown; premades synced; needs npm run pack |
| F-239 | 474e411 | b07-bonuses, m113-costs | card hits keep `rolled`; cutHit cuts them (cutRolled) |
| F-257 | 6571278 | b07-bonuses, m88-sweeps, m126-long-tail | secretWeaponFeats/secretWeaponNames (module/rules/gear-feats.js) |
| F-313 | 1f4ca00 | b07-bonuses, m113-costs | criticalMissOptions by price; open-ended last row kept |

Run: `npm run pack` first (feats: Bloodstain Resistant, Dirty Fighting Moves, Equilibrium Mastery, Great Sword Basics, Brawling
Basics, Spirit Supremacy, Martial Arts, CQB Supremacy; classes: Brawler, Transporter, Triggerman, Soldier, Raptor, Wheelman;
specialty Serviceman; NPCs Street Brawler, Street Fighter, Military Commander, Martial Arts Master; premades Amnesiac
Operative, Retired Hitman, Team Leader), then b07-bonuses (new: tests/foundry/b07-bonuses.smoke.js). Worth a run too:
b05-moves, m110-grapple-chance, grapples, m105-fixes, m88-sweeps, m113-costs, m126-long-tail, combat, feats, m74-strikes.
`npm run premades` brings the Wheelman courier's Drivers Only up to date.

Questions:

- **F-091**: Bloodstain Resistant now counts on the sheet's Defense unless obvious armor is worn; whether the agent is
  dressed to their Lifestyle isn't asked anywhere (a toggle on the sheet would be a new field). An agent dressed down
  keeps the bonus; say if you want the toggle.
  Answered 2026-12-16 (rules as written): the bonus counts only "while dressed according to your Lifestyle" (p203),
  which the system can't see. The agent now says so: a tick "Dressed to my Lifestyle" by the appearance modifier on the
  Classic Wealth panel and in the agent file's Lifestyle row (`wealth.dressed`, on by default; the `dressed` condition),
  drawn only where a rule reads it; Bloodstain Resistant needs it ticked and no obvious armor (60a9fb5; needs npm run
  pack; smoke: b07-bonuses, layout).
- **F-112**: a reaction whose card's weapon is no longer ready (dropped, given away) is refused with "no weapon ready";
  a shotgun's clubbing card strikes again with the shotgun as a firearm. Combat Instincts asks which ready weapon (or
  unarmed) when there's more than one.
  Answered 2026-12-16 (rules as written): Snap Shot's and Cleave's attack is with "the same weapon" (p184, p179), and a
  weapon no longer ready can't make it: refusing is the book's. A shotgun's clubbing is a melee attack (p185), so Snap
  Shot (a ranged attack's) doesn't answer it, and Cleave's "melee attack with the same weapon" clubs again rather than
  firing (reactionAttack's `club`, 60a9fb5). Combat Instincts lets the target attack with a weapon of theirs (p174):
  asking which is the book's.
- **F-127**: Equilibrium Mastery, Great Sword Basics and Still Standing now apply by themselves on the resisting check
  and no longer show a box on other Acrobatics/Athletics checks. Axe, Spear and Whip Basics' Trip bonuses ("skill
  checks made as part of a Trip action") still count only on the tripper's own check. You Better Think Again counts only
  where the map shows the cargo within 15 ft.: a cargo with no token or an item cargo gets nothing on the card.
  Answered 2026-12-16 (rules as written): the book words the resisting bonuses "to resist" or "to defend against" a Trip
  (p196, p181, p68), and Axe, Spear and Whip Basics' "skill checks made as part of a Trip action" (p178, p181–182),
  which reads as the tripper's own: no change there. You Better Think Again needs the cargo within 15 ft. (p85): an item
  cargo the Transporter carries is with them, so it now counts, map or no map (cargoWithin, 60a9fb5); a cargo the map
  can't place is still unknown.
- **F-159**: Mud in Your Eye is picked from the Feint's trick list as it starts, not as the contest is rolled; a Fan
  Service sweep's Feint offers no tricks.
  Answered 2026-12-16 (rules as written): Mud in Your Eye is a trick (p187), and a trick is chosen with its action, so
  picking it as the Feint starts is the book's. Fan Service's Feint at every opponent (p205) is still a Feint, but the
  book doesn't say how a once-per-opponent trick goes with an action at several: no change.
- **F-220**: dodge bonuses from rules add up with each other (Eye of the Storm's +3 and +3) and with the better of an
  Anticipate's or a round's dodge.
  Answered 2026-12-16 (rules as written): "Unlike all other named bonuses, dodge bonuses do stack" (p330). The rules'
  dodge bonuses already added up; a round's dodge entries now add up too, and with an Anticipate's, rather than the best
  counting (dodgeAgainst, defenseFor; 60a9fb5). Each source still holds one entry.
- **F-253**: with no answer in 60 seconds (or no one to ask), none of the damage is turned; a standard character's hits
  and silent hits turn half as before.
  Answered 2026-12-16 (rules as written): Juggernaut is the Brawler's choice to convert "up to 1/2" (p68): with no
  answer, nothing is chosen, so none is turned. A GC's character's choice is the GC's, and the book gives no default: no
  change.
- **F-256**: only the cyclone counts feats' damage in a weapon's standard damage; a grapple's Injure, a swarm's and an
  area's standard damage don't (say if they should).
  Answered 2026-12-16 (rules as written): the book's "standard damage" is one term for a cyclone (p80), a grapple's
  Injure (p359) and a swarm (p453), with nothing that leaves feats out of one of them. A grapple's benefit and a swarm
  now count the damage the character's rules certainly add with the weapon, as the cyclone does; a grapple reads rules
  bound to a Standard Attack as not applying (e816d02). An untargeted area attack's figure is only for aiming, and its
  hit is the attack's own.
- **F-160**: Head Butt's flash is twice the damage rolled before DR, on the card's button (once), for any unarmed damage
  card to someone the attacker holds, including a Body Slam's or Torpedo's.
  Answered 2026-12-16 (rules as written): Head Butt is "twice the same amount" of flash when "you inflict unarmed
  damage" on an opponent you hold (p187); the book doesn't say whether that's before or after DR, and any unarmed damage
  (a Body Slam's, a Torpedo's) counts: no change.
- **F-239**: only the GC's Deal damage keeps its dice. A crash's or collision's share for those aboard is half the
  vehicle's damage, so it has no dice of its own, and still takes the total's way (cutTotal).
  Answered 2026-12-16 (rules as written): Fall Guy cuts 2 points a die of falling or collision damage (p83). A crash's
  share for those aboard is "1/2 the damage inflicted upon the vehicle" (p367), with no dice of its own, and the book
  doesn't say how a cut a die goes with it: no change.
- **F-257**: with several Favored Gear and no Signature Gear yet, the cyclone may use any weapon they pick, and no
  kind warning is given, since which is the secret weapon can't be told.
  Answered 2026-12-16 (rules as written): the cyclone needs "one of your signature weapons" (p80), the type chosen at
  Level 1 for Secret Weapon's Favored Gear. The book doesn't tell a Favored Gear taken as a feat from the one Secret
  Weapon grants, and the system holds them alike: no change.
- **F-274**: a hurled weapon is taken to burst on contact when it has a blast and its name doesn't say grenade or bomb
  (the molotov cocktail, in the core book). A Bag Full of Guns entry that differs needs its own look.
  Answered 2026-12-16 (rules as written): Bounce is for "a hurled weapon that doesn't burst or explode on contact"
  (p356); the book marks no weapon as one or the other, so the reading by blast and name stays: no change.
- **F-310**: the first class's source is kept, with the options and picks made there; the Abilities tab still shows each
  class's own numeral on its row.
  Answered 2026-12-16 (rules as written): a legacy ability from two classes adds the numerals to one stage, up to the
  highest any class offers (p31); the book says nothing of which class's options and picks it keeps: no change.
- **F-313**: 5 dice reach the same rows as 4 (the hit beside the target and the chamber explosion); 6 reach the hit
  within 30 ft. and the chamber explosion, the table's last row being "4 or more".
  Answered 2026-12-16 (rules as written): Table 5.4 prices each effect in dice spent, and Safe Attack adds 2 to those
  that strike another character (p332, p71): 4 for the hit beside the target, 6 within 30 ft. The book doesn't say what
  more dice than an effect's price buy: no change.

### B8 · Conditions, saves and rage

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-172 | 590cf47 | b08-conditions (v14), m73-endurance | effectStart/currentStart give ids (startWithIds); also fixes Mental Leap's count |
| F-173 | 58215d0 | b08-conditions, m73-endurance | `berserk` mark lasts the scene; calm needs enraged; needs npm run pack |
| F-174 | fcad2a8 | b08-conditions | `injury` save consequence (planNamedInjury); Retired Hitman copy follows; needs npm run pack |
| F-175 | b425d48 | m110-grapple-chance | action part `grappleTrick`; tricks marked `free` leave the benefits; m110's three tests rewritten; needs npm run pack |
| F-179 | dee07cd | b08-conditions | fullRound; also Flashing Weapon, Hail of Fire, Two-Weapon Mastery, Combat Expertise; needs npm run pack |
| F-198 | 8d93489 | b08-conditions, areas | reflexShare for blasts, traps, acid |
| F-200 | 8d93489 | b08-conditions | rollSave `take10: "whenMade"` |
| F-236 | c6250c0 | b08-conditions | HitTarget.thresholds from the sheet |
| F-251 | c6250c0 | b08-conditions | takedown/bleed saves after subdual |
| F-271 | 58215d0 | b08-conditions | effect key `rageIntimidate` (rageIntimidateMods) |
| F-272 | 58215d0 | b08-conditions | second rage → frenzied (setRuleStatus) |
| F-286 | dee07cd | b08-conditions | fullRound; cross-class run; premades' Soldier and Pointman copies edited |

Run: `npm run pack` first (Berserker Basics/Mastery/Supremacy, Submission Basics, the three Supremacy grapple feats, five
feats' full rounds, Soldier, Pointman, Schemer, the Giant Brute NPC and three premades changed), then b08-conditions
(new: tests/foundry/b08-conditions.smoke.js), m110-grapple-chance, m73-endurance, areas, m155-conditions.

Questions:
- **F-173**: the rage's mark now lasts the scene rather than the fight, so End the rage works after the fight ends; the
  enraged status still ends by its rounds on the clock (B1) or with the scene's end. The wrap-up's "As the scene ends,
  Carrier calm down." (one name) is left to B14's words.
  Answered 2026-12-16 (rules as written): the rage lasts its 2d4+2 rounds, ending sooner by a half action to calm down
  (p185), and the enraged condition ends with the scene at the latest (p343): a mark lasting the scene and the status
  ending by its rounds is the book's. The wrap-up's words are B14's: no change.
- **F-272**: the book's rule was chosen over refusing the button: raging while enraged makes the agent frenzied for the
  new roll's rounds, and the rage is lengthened to at least as long, so frenzy never outlasts it; the use and the action
  are spent. The exhaustion still counts the rage from when it began.
  Answered 2026-12-16 (rules as written): "if he is enraged a second time, he instead becomes frenzied" (p343); the
  second rage is still a rage, so its use and its action are spent. The book doesn't say how long the frenzy runs, so
  the new roll's rounds stand: no change.
- **F-271**: only Intimidate is lifted out of the Language bar, and only by the new rageIntimidate effect (Berserker
  Mastery's); Stone Cold's and Martial Arts' armedIntimidate don't lift it, and a mute character still can't.
  Answered 2026-12-16 (rules as written): the enraged bar on Language checks (p343) gives way only where Berserker
  Mastery lets its holder make Intimidate checks in a rage (p186). Stone Cold only counts an Intimidate check as armed
  (p207), with nothing about rages: no change.
- **F-174**: the limb is asked on the GC's client when the save card's Apply is pressed (the Apply is the GC's), not of
  Carrier's player, though the book says the attacker picks. A standard NPC's broken limb is recorded on its injuries
  with its condition, with no wounds or stress changed. Should the player be asked instead?
  Answered 2026-12-16 (rules as written): Snap! breaks "a limb of your choice" (p190), the attacker's. Its save now
  carries `limbBy: "attacker"` and the GC's Apply asks the attacker's player which limb (60 s, left unknown with no
  answer), while a Table of Ouch limb stays the GC's pick (p334) (9385b00; needs npm run pack). A standard NPC's broken
  limb is an injury with no wounds of its own, as the book gives none: no change there.
- **F-175**: the three tricks no longer appear among a won check's benefits (they'd waste it). Their buttons show on the
  Field tab and turn panel only while the character holds someone; with two held, the player picks. Back Breaker's free
  Coup de Grace and Sleeper Hold's run use the existing code, run on the GC's client.
  Answered 2026-12-16 (rules as written): Sleeper Hold, Breathtaking Hold and Back Breaker are each "as a free action"
  on an opponent held or pinned by you (p187, p190, p191), not a grapple check's benefit: buttons while holding, out of
  the benefits, are the book's. Who runs the card is no rule: no change.
- **F-179/F-286**: four more marks had the same "round" duration for a book "1 full round": Flashing Weapon, Hail of
  Fire, Two-Weapon Mastery (their −4) and Combat Expertise's trade (p174); all are fullRound now. A fullRound mark set
  outside a fight still lasts the scene, as before.
  Answered 2026-12-16 (rules as written): "1 full round" lasts until the start of the character's Initiative Count next
  round (p348), so fullRound is the book's. Outside a fight there's no count to reach, and the book doesn't say how long
  it lasts there: no change.
- **F-198**: acid with a made save and Evasion now does nothing at all and starts no lingering acid; the book says only
  that Evasion leaves no damage. Standard NPCs' blast saves (flatSave) don't read Evasion, as before.
  Answered 2026-12-16 (rules as written): with Evasion a made save leaves no damage (p39), and acid hurts each round
  from what it first dealt, halving as it goes (p335–336): no damage dealt means no acid lingering, as the code does.
  Evasion's share applies to a standard NPC that holds it as the blast is applied: no change.
- **F-200**: a save rolled with no dialog is taken as 10 only when 10 makes the DC (the choice a player would make); when
  it can't, it's rolled. A save with no known DC is rolled. A shaken character rolls.
  Answered 2026-12-16 (rules as written): Evasion III lets the holder take 10 with any Reflex save (p39), a choice: a
  save rolled with no dialog takes 10 where it makes the DC and rolls where it can't, as the player would choose. A
  shaken character may not take 10 (p344): no change.
- **F-236**: an NPC's thresholds come from its derived stressThreshold and subdualThreshold too (module/rules/npc.js).
  Answered 2026-12-16 (rules as written): a save is due when stress or subdual damage exceeds the threshold (p341), the
  raised one where a rule raises it (No Fear, p83); an NPC's thresholds are its own, worked out the same way: no change.

### B9 · Error ranges, retries and dice

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-092 | e6add67 | b09-dice | favored contact's range as `errorToZero`, not floored at 1 |
| F-184 | e6add67 | b09-dice, combat, rolls | rules marked `min: 1` (errorParts → errorToOne in checkRanges/assembleAttack); needs npm run pack |
| F-093 | e6add67 | b09-dice | quickRules reads the contest opponent's `against` rules |
| F-131 | e6add67 | b09-dice, m107-dice-gear, layout | GC's d4 held apart (setting gcHeldDice), a reserve on NPC cards, expires with the scene |
| F-137 | e6add67 | b09-dice | actionDiceHeld = pool + held apart |
| F-237 | e6add67 | b09-dice | `freeBoostOver` effect; refused before the use; needs npm run pack |
| F-247 | e6add67 | b09-dice, m98-expertise | directed "skill.untyped"; situation counts untyped checks; Brain Trust note |
| F-145 | e6add67 | b09-dice | askDice warns out of range; the error dialog says the price |
| F-185 | 7b646a5 | b09-dice | Re-roll offers rules with a use left (card action `shown`) |
| F-245 | 7b646a5 | b09-dice, m98-expertise | masteries' cardName; needs npm run pack. The insight lines are F-123's |
| F-248 | e6add67 | b09-dice | GC's "In {name}'s field" button on a team check |
| F-283 | 7b646a5 | b09-dice, m106-actions | lucky break's use spent on Grant or the dice taken |
| F-291 | 7b646a5 | b09-dice, m44-checks | card's boostDice; calculatedGain over the roll's dice |
| F-306 | 7b646a5 | b09-dice, social-checks | social situation's `retryFromCards` |
| F-316 | e6add67 | b09-dice | Knowledge card reads errorCost/errorCostCut |

Run: `npm run pack` first (Mark of a Professional, Bombard, Explosive, Grenade and Guided Weapon Basics, the classes
with Skill Mastery or By Any Means, Stuntman, Virtuoso, the Terrorist NPC and eleven premades changed), then b09-dice
(new: tests/foundry/b09-dice.smoke.js), m107-dice-gear, layout, m98-expertise, m106-actions, m44-checks, social-checks.
The error-range floor touches every check and attack, so combat, rolls and check-tags are worth a run.

Questions:
- **F-184**: which cuts stop at 1 is read from each entry's own words: "minimum 1" in Mark of a Professional, every
  Skill Mastery, By Any Means, Bombard and the explosive, grenade and guided Basics; the rest (No Worries, One Shot,
  Meticulous, Breakdown, Field Test, Cunning Plan, Equilibrium Mastery, Spider Supremacy, A Sucker Born Every Minute) name
  0 or nothing, so they reach 0 as p98 allows. The "Also seen" Sucker Born and Inventor (Field Test, Breakdown) cases are
  right as they are. A "minimum 1" cut is taken from the range the rest leave, so an untrained check with No Worries and
  Skill Mastery comes to 1 (3 − 2 − 2 stopping at 1), not 0; the book doesn't say which goes first.
  Answered 2026-12-16 (rules as written): p98 starts every error range at 1 and lets it fall no lower than 0; each cut names its own minimum, and the book gives no order for applying them. No change.
- **F-131**: the GC's d4 pays for an NPC's boost or critical success from its card (a reserve beside the pool), not for
  activating an agent's error, which still takes pool dice; "an opponent of the GC's choice" is the GC spending it on
  that NPC's card. It's listed on Game Control's Action dice page and goes at the scene's end or a new session.
  Answered 2026-12-16 (rules as written): Fortunate's die is a GC action die (p191), and the GC's dice may activate an error suffered by an NPC's opponent (p400). Changed in f545fd4: the GC's dice held apart are offered beside the pool when the GC activates an agent's error. Left: the GC's other spends (an NPC's Defense or healing, a promotion, cheating fate, campaign qualities, a dramatic scene, p399-400; a DC boost needs a d12) still take pool dice.
- **F-137**: goal dice (p391) aren't counted, as they're spent only on their goal; say if they should be.
  Answered 2026-12-16 (rules as written): The Dice are Hot counts "the action dice you currently possess" (p191), and goal dice are action dice granted to a member, spent only on their goal (p391). Changed in 156a983: an agent's goal dice count (actionDiceHeld).
- **F-237**: the d10's box is still offered at any DC (the dialog can't tell the DC until it's typed); ticked with too
  low a DC, the roll is refused with the floor named, as Insane Stunt's too-high DC is.
  Answered 2026-12-16 (rules as written): the d10 needs a DC more than 20 over the career level (p83), and the roll is refused before the use is spent; when the box shows is display. No change.
- **F-248**: the GC's button is offered only for a member whose field the check might be (a focus key skill or the
  Profession focus under Brain Trust), before anyone rolls; it isn't asked of the player.
  Answered 2026-12-16 (rules as written): Brain Trust (p87) lets the Virtuoso substitute his bonus on a team check with a skill his Field covers; whether a check named with no focus is in the field is the GC's ruling. No change.
- **F-283**: the proposal no longer spends the use, so a player could post a second proposal before the GC answers the
  first; the GC's answer to each spends a use as it's granted or taken.
  Answered 2026-12-16 (rules as written): Serendipity may be asked for once a session (p43); taking the dice counts as using it. Changed in 1cc3e2d: a second ask in the session is refused, whatever the first's answer; turned-down dice keep the use for the GC's own lucky break.
- **F-291**: "the single lowest die" is read across every boost on one roll, as the finding expects; the book's "after
  rolling 1 or more action dice" could also be read per press. Damage keeps one die a hit, so it's unchanged.
  Answered 2026-12-16 (rules as written): Calculating (p80) replaces the single lowest of the action dice rolled to boost a check, save or damage roll, and a boost is 1 or more dice added to one roll (p63); read across the roll's dice. No change.
- **F-306**: the count is the larger of the target's record (failures the GC applied) and the scene's failed cards at
  the same target, so an applied failure isn't counted twice.
  Answered 2026-12-16 (rules as written): each retry widens the error range by 2 (p136) and Persistent waives it (p22); the book keeps no record, so how tries are counted is the system's. No change.
- **F-245**: the card's four insight lines (+2…+5) are F-123's listing (only the best counts), left to that batch.
  Answered 2026-12-16 (rules as written): display. No change.

### B10 · Attributes, skills and picks on an agent

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-003 | 1c164c2 | premades | armor and racing helmets worn in packs/src/agents; local: npm run premades for the rest of the drift |
| F-008 | 49582670 (develop) | gear | traced locally: copies replaced `_stats`, so v14 migrated the shimmed flags.exportSource; they keep `_stats` now |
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
  Answered 2026-12-16 (rules as written): not a rules question. No change.
- **F-003 (partly local)**: the worn armor and helmets are fixed in packs/src/agents; `npm run premades` still has the
  schema drift to write (pickExclude, under and the gear fields get their defaults when loaded, so play isn't affected).
  Answered 2026-12-16 (rules as written): data and tooling, not a rules question. No change.
- **F-008 (local)**: needs the v14 warning's stack trace.
  Answered 2026-12-16 (rules as written): not a rules question. No change.
- **F-134, F-196**: a feat now records the Career Level it's taken at (`flags.<system>.takenAt`): the builder writes 0 for
  feats taken as the agent is made, the level being gained in the level window, and a feat dropped on an existing agent
  or added from the Feat Tree gets the agent's level. A feat held from before has none and counts as before (Career
  Level 1 only "can't tell", Talented and Well-Rounded over every rank). A GC who drags a feat onto an agent to fix a
  past level gets that agent's current level; say if the GC should be able to set it.
  Answered 2026-12-16 (rules as written): "Career Level 1 only (when the feat is chosen)" (p192, p210); the level a GC's dragged feat records is a data choice. No change.
- **F-166**: a feat's "lowest" reads the scores with the Talent and Specialty applied but not age or the Career Level
  increases (Candidate is for Level 1 only).
  Answered 2026-12-16 (rules as written): Candidate (p210) raises the 2 lowest attributes and is chosen at Career Level 1 only; aging's modifiers (Table 1.17, p63) come in Step 9, after feats in Step 5 (p14), and the Career Level increases come later. No change.
- **F-170, F-301**: a tie left to sheet order is still applied (first in sheet order) but flagged until chosen, so the
  numbers don't jump while the player decides.
  Answered 2026-12-16 (rules as written): a tie is the player's to settle (p20, p22, p210); the provisional pick is flagged until chosen, which is display. No change.
- **F-180**: generalized: any feat with a "(same)" prerequisite and no option takes the option of the one feat it names
  (Grand and Perfect Skill Mastery, Practice Makes Perfect too) when there's exactly one.
  Answered 2026-12-16 (rules as written): Master's Art uses the attribute chosen for Martial Arts (p189), and Grand and Perfect Skill Mastery each choose 1 such feat held (p202), so one held is the only choice. No change.
- **F-205, F-249**: fixed in the packs' options (Ph.D. the class's skills, Versatility the class's cross-class ones). A
  skill made a class skill by the origin is still offered to Versatility.
  Answered 2026-12-16 (rules as written): Versatility picks cross-class skills (p41, p87), and a skill the origin makes "always a class skill" (p20-23) isn't cross-class (p30). Changed in 33e7439: the class sheet and the builder leave it out of Versatility's choices. Ph.D.: no change.
- **F-290**: only the class ability picks are trimmed while drained; the record keeps them for the recovery.
  Answered 2026-12-16 (rules as written): a drained level's options are forfeit (p342), and recovery regains all its benefits (p343). No change.
- **F-304**: the surprise box is offered on every Notice, Search and Tactics check; ticking it is the player's call, as
  on Blend and Sneak. Paranoid's +4 stays on the hiding side's Blend/Stealth and Sneak/Hide.
  Answered 2026-12-16 (rules as written): Clever and Vigilant are for checks made to determine surprise (p20, p23); paranoid's +4 is for Blend and Sneak alone (p410). No change.
- **F-308**: only Knowledge checks; a skill's untyped origin bonus still folds into its insight (no origin gives one today).
  Answered 2026-12-16 (rules as written): no origin gives an untyped skill bonus, so the book doesn't reach it. No change.
- **F-329**: "made to shift disposition" read as Influence, Performance, Domination, Slander and Endorsement; Performance
  is my addition (its success improves the crowd's disposition, p134–135). Coercion, Persuasion and Deception aren't.
  Answered 2026-12-16 (rules as written): Seductive is for checks made to shift disposition (p452); a Performance check improves the crowd's (p134), while Coercion lowers it as a side effect of a check made for an action (p136). No change.
- **F-330**: limited to class skills and maximum ranks of one origin; attribute grants may still name the same attribute.
  Answered 2026-12-16 (rules as written): Contract Professional and Jack-of-all-Trades say "(different)" (p24, p26); Gifted's "+2 to any 1, -2 to any 1" (p22) doesn't. No change.
- **F-331**: the forte's focus is judged against the origin's own focus limit; Authority's (no limit text) isn't checked.
  Answered 2026-12-16 (rules as written): Authority's forte relates to the Profession focus it gives (p23), but the agent's focuses don't record which came from the origin, so it can't be judged. No change.
- **F-332**: the synergy shown on the group cards is held to +5; Always Get Your Man's higher maximum isn't read there.
  Answered 2026-12-16 (rules as written): Always Get Your Man raises the maximum only for checks made as the Predator in a manhunt (p208), which are conflict rolls and read it there; the group cards aren't. No change.
- **F-333**: a note grant may now ask for an answer (`asks`); only Clergyman's does.
  Answered 2026-12-16 (rules as written): display. No change.

### B11 · Gear, requests and the Intel Phase

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-150 | b19d2c0 | m92-own-gear | saveBonusOf adds owned.saveBonus; acid on armor and carried explosives use it too |
| F-151 | b19d2c0 | m92-own-gear | feat damage bonuses stacked by type |
| F-152 | b19d2c0 | m113-costs | a Signature Gear item is left broken by a "destroyed" critical miss |
| F-153 | b19d2c0 | m92-own-gear | partly: only a Possession counts; two Possessions of one name still share it |
| F-183 | ad974bd | m106-actions | the three feats' rules carry a `grant`; extradition made in code (no table lists it) |
| F-216 | 41677a3 | repair | vehicle targeted or aboard; a vehicle has no repairBarred field |
| F-278 | bfba0e0 | building | DC only; time and error range as printed |
| F-319 | 8bf8e94 | m93-workbench | vehicle Size read with itemSize; services and places with no Size refused |
| F-320 | 8bf8e94 | m93-workbench | assemblyTable; armor is "Armor and Protective Gear" |
| F-201 | 286fc63 | m44-wiring | new effect key extraReserveHeld; Intruder pack and premade copy follow |
| F-211 | 286fc63 | m106-actions | city rules leave the Request's boxes; "Where the agent is" decides |
| F-225 | 286fc63 | layout | raisedPickNotes; a line under the upgrades on both sheets |
| F-276 | 286fc63 | m44-wiring | the Bug Basics slot holds 1; the builder takes a bug for it singly |
| F-288 | 286fc63 | m44-wiring | Big Stick held to `@abilityPicks` proficiencies; Soldier pack and premade copies follow |
| F-289 | 286fc63 | m44-wiring | offered and counted only when held; warning abilityProficiencyUnheld |
| F-312 | 3dce7c0 | m93-workbench | Armor Use's action `intelPhase` |
| F-317 | 3dce7c0 | m127-intel-phase | freshIntelPhaseUses on the analyst and active agents |
| F-318 | 3dce7c0 | m127-intel-phase | `when: {terrain: "urban"}` and the description |
| F-156 | 3dce7c0 | m92-own-gear, m127-intel-phase | partly: Clean and Polished, Tool Shed and Sum Up; the class abilities under "Also seen" are left |
| F-218 | d8a174b | m76-drivers | a vehicle and its unlinked token are one |
| F-219 | d8a174b | m44-vehicles | soupMinutes |
| F-224 | d92fee4 | m67-weapons-in-hand | new action part `pickUpNear` (module/actions/gun-fu.js, registered in spycraft.js) |
| F-146 | d177f64 | m92-own-gear, layout | ownerNumberFacts on the read sheet |
| F-154 | d177f64 | m92-own-gear, layout | "Set aside" chip on the Field and Gear rows |
| F-280 | d177f64 | m93-workbench | partly: shown on the code item; a requested code still isn't a world code to Decipher |

Run: `npm run pack` first (feat and class packs changed), then m92-own-gear, m113-costs, m106-actions, repair, building,
m93-workbench, m44-wiring, m127-intel-phase, m76-drivers, m44-vehicles, m67-weapons-in-hand, layout.

Questions:

- **F-152**: a critical miss that would destroy a Signature Gear item leaves it broken (the worst short of destroyed);
  the book only says it can't be destroyed. Say if it should be left intact instead.
  Answered 2026-12-16 (rules as written): p199 says only that a critical failure can't destroy the item; nothing breaks it in place of that, so a chamber explosion (and the melee row) now leaves a Signature Gear item as it was, with the 2d6, save and blow still coming (missWeaponCondition). Changed in e0468df.
- **F-153**: the feats' picks are still names, so they now cover only a Possession of that name. Two Possessions of the
  same name both count, and Favored Gear still can't name two pistols of one kind; making picks name an item by id is a
  data change across the feats, the builder and the warnings, left for a decision.
  Answered 2026-12-16 (rules as written): p199 has each feat choose 1 item, and Signature Gear taken again 1 different item. A Possession pick made from its select now keeps the item's id (`pickItem`) beside its name; the rules read it as @pickItem, favored dice keep `itemId`, and the warnings compare items, so two Possessions of one name may each be favored. A typed pick, or one made before, still goes by its name. Changed in 8a1fd5f (Signature Gear rulesVersion 8, Trademark Gear 6; needs npm run pack).
- **F-183**: the Political feats spend no Reserve pick (the book's "without making a Request check": a check is what
  consumes the pick, p221). Clout offers every invitation that isn't Reputation-only, at any Caliber. Favors' extradition
  isn't on any gear table, so it's made in code as a Tradecraft "Legal help, extradition" of Power Rating 6 (Caliber IV,
  as the Legal help rows run), cited p290.
  Answered 2026-12-16 (rules as written): p206 grants each pick "without making a Request check", and p221 has the check consume the Reserve pick, so none is spent; nothing there holds Clout to the mission's Caliber (p221's Caliber limit is on Request checks). Extradition is p290's Legal Help, Extradition. No change.
- **F-216**: a critical failure on a vehicle's Repair check can't bar further checks (vehicles keep no such field); the
  3-dice destruction still works.
  Answered 2026-12-16 (rules as written): p143: a Repair critical failure means you can't repair the item, and there's no retry after one, for a vehicle as for anything else. A vehicle now keeps `repairBarred`, set by the critical failure, and vehicleRepairable refuses it. Changed in e0468df.
- **F-278**: Master Key lowers only the DC (its words: "for the purpose of determining skill and Request check DCs"); the
  finding expected the error range to drop too. The DC is software's 5 + 5 a Power Rating (p228).
  Answered 2026-12-16 (rules as written): p38 lowers the Power Rating "for the purpose of determining skill and Request check DCs" only; the error range isn't named. No change.
- **F-280**: a requested code item now says its Decipher DC is 5 higher, but Analysis/Decipher still offers only the
  world's codes (those written with Mathematics), so nothing rolls against a requested code's DC.
  Answered 2026-12-16 (rules as written): p288 gives a requested code its table entry's Power Rating and Complexity, and p38 raises the Decipher DC of a code its holder requested by 5. Analysis/Decipher now offers the codes the targeted character holds as requested gear: a Complex Task at the Complexity's DC plus the holder's +5, its error range on the base 1, Table 2.16's time, the holder as maker. The book gives such a code no count of Challenges (p113 has them set when a code is written), so the cracker gives 1-10. Changed in 8fa9d38.
- **F-319**: a pick with no printed Size is assembled when it's a thing (armor, ammunition, upgrades, software, poisons,
  bugs, codes, invitations) and refused when it's a service or a place (any Resource; lodging, detention, cover
  identity, legal help). The book doesn't say how an unsized pick counts.
  Answered 2026-12-16 (rules as written): p77 says only "any pick of Medium or smaller Size"; it says nothing of picks that print no Size. No change.
- **F-201**: Procure's extra 2 count against Reserve picks and Common Items together, so they may be either.
  Answered 2026-12-16 (rules as written): p40: "an additional 2 Reserve gear picks and/or Common Items", either kind. No change.
- **F-211**: "Where the agent is: In a city of 10,000 or more" decides Procure's city where the map doesn't say; a town
  doesn't count (p30's 10,000 people).
  Answered 2026-12-16 (rules as written): p30 sets a (city) ability's city at 10,000 people or more with a way of quick contact; how the agent's place is known isn't the book's. No change.
- **F-276**: the builder turns a bug pack into 1 bug only while a Bug Basics slot is open for it; on the sheet, a pack of
  4 taken as a Possession fills an ordinary slot, or is over.
  Answered 2026-12-16 (rules as written): p210 gives 1 bug as a Possession; the doubled number is for bugs requested. No change.
- **F-289**: with no proficiency held, Weapon Specialist offers none (it did offer all).
  Answered 2026-12-16 (rules as written): p51: "1 weapon proficiency you possess". No change.
- **F-317**: the uses given back are those of rules marked `intelPhase` counted by the mission, for the analyst and the
  agents with active players; temporary feats already picked (SWAT's) stay, so more may be picked.
  Answered 2026-12-16 (rules as written): p73: abilities targeting the Intel Phase may apply again in Sum Up's extra one; SWAT's feats last until the mission ends (p72), so those picked before stay. No change.
- **F-318**: Sum Up is refused only where the map shows a terrain that isn't urban, as Behind the Scenes is.
  Answered 2026-12-16 (rules as written): p73 marks Sum Up (city), and p30 defines a city; how the place is known isn't the book's. No change.
- **F-156**: only Clean and Polished, Tool Shed and Sum Up move the clock here (a `hours` field on Tool Shed's rule);
  Sources, Global Search, Soup Her Up, Behind the Scenes, Cover-Up and Connected are other batches' abilities and left.
  Answered 2026-12-16 (rules as written): the book gives each ability's time but has no game clock; whether the system moves its clock for the other batches' abilities isn't a rules question, and it's outside these questions. No change.
- **F-224**: the weapon picked up becomes the Triggerman's item, as found gear of no pick source; any firearm within 5 ft.
  on the scene being viewed is offered, with no line of sight check.
  Answered 2026-12-16 (rules as written): p85: "pick up and ready any firearm within 5 ft. as a free action", with no word of sight. No change.

### B12 · Identities, disguise and dealing with people

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-094 | a3e70d9 | m109-abilities | crushTaunted removes the taunter's `taunted`; followUpUsed swaps the card's line |
| F-095 | a3e70d9 | b12-people | partly: in-flight guard in react(); onChangeQuery lets a reaction's holder mark it used |
| F-096 | faef196 | b12-people | PACE_TIMES as the situation's `time`; new effect timeNoPriority; needs npm run pack |
| F-097 | a3e70d9, 9434c2c | b12-people | new effect errorCostCut (at least 1); needs npm run pack |
| F-169 | faef196 | b12-people, m126-long-tail | partly: once a scene, asks where; the sheet still shows only the uses left |
| F-208 | fb7f58a | m87-friends | makeCompanion: Friendly beside an agent |
| F-222 | faef196 | b12-people | softenedShift softens `after` (afterLasts mission at Level 8); Shift disposition and Disappoint softened |
| F-227 | cdad702 | b12-people | keptKind on rename (GearModel _preUpdate); coverItemsOf by pickKind |
| F-228 | cdad702 | b12-people | stackedBoost; refused at 10 |
| F-229 | cdad702 | b12-people | coverItemsOf reads powerValue; cover changes move the printed rating by the delta |
| F-230 | cdad702 | b12-people | task `subject` → rollSkillCheck `aimedAt` |
| F-231 | cdad702 | b12-people | heldPowerOf on the Gear tab and the read sheet |
| F-232 | cdad702 | b12-people | linkedPower reads powerValue |
| F-233 | cdad702 | b12-people | resourceKindOf: in use and not blown |
| F-258 | faef196 | b12-people | rallyEnds on the clock; `willing` specials; rallySituation `untyped` |
| F-260 | faef196 | b12-people, layout | Search in LEARNING_SKILLS; cover-up select in request.hbs |
| F-261 | faef196 | b12-people | freeCity refusal |
| F-264 | 924d369 | b12-people, m106-actions | Table 2.29 `minutes`; quickEnough |
| F-265 | 924d369 | b12-people, m109-abilities, m147-doppelganger | façade `as`; mimic select for 1,000 Faces holders |
| F-267 | fb7f58a | b12-people | MISSION_END_ORDER.lentFeats |
| F-268 | a3e70d9 | b12-people | `questions` untargeted part |
| F-270 | fb7f58a | m78-hiding | tracelessBars `present` |
| F-293 | a3e70d9 | b12-people | baitAllied |
| F-294 | a3e70d9 | b12-people | baitUnseen (active GC); movesAheadNotes |
| F-295 | a3e70d9 | b12-people, m109-abilities | rule field `sceneStart`; needs npm run pack |
| F-296 | cdad702 | b12-people | updateActor hook on the cargo flag |
| F-297 | cdad702 | b12-people | item or named cargo; false shipping papers |
| F-299 | cdad702 | m86-identities | cargo flag `before` (cargoCoverFrom) |
| F-314 | a3e70d9 | b12-people | instruction cards' targets read too; followOne |

Run: `npm run pack` first (Charmer, Hard Core, Simply Irresistible, the Con Artist, and the Spy, Journalist NPCs'
copies changed), then b12-people, m109-abilities, m86-identities, m87-friends, m78-hiding, m106-actions,
m147-doppelganger, m126-long-tail, layout.

Questions:

- **New smoke batch** `b12-people` (tests/foundry/b12-people.smoke.js) holds a test per finding not covered by an
  existing batch; existing tests changed with the fixes: m86-identities (a new cargo, F-299), m109-abilities (1,000
  Faces needs a disguise, Cool Customer asks, Venomous Dialogue), m147-doppelganger (the persona's disguise), m78-hiding
  (Traceless with the quarry present, then hidden), m126-long-tail (Safe House asks where), m87-friends (Faculty Friendly).
  Answered 2026-12-16 (rules as written): not a rules question. No change.
- **F-095 (partly)**: by the code, an attack card the player posted marks the reaction used before the button can be
  pressed again, so the live repro's cause isn't confirmed. Fixed: a second press while the first is under way starts
  nothing, the card's used list is read before anything starts, and a player may now mark a reaction used on a card
  someone else posted (the GC's change query refused that before). If it still repeats, a trace of the second press
  would say why.
  Answered 2026-12-16 (rules as written): p205 allows one Threaten for each drop, as the code now holds it; the live repro's cause is a code question, not a rules one. No change.
- **F-096**: Influence, Performance and Domination now take their pace's time on the card (1 minute or 10, etc.), with
  the disposition's Priority on top unless Charmer or Hard Core names the time; the feat's 1/10 of 1 minute shows as
  1 full action. The dialog's box for these feats is still shown unticked when its check isn't chosen yet (the rule
  applies at the roll whatever the box); that's the dialog's general handling of check-conditional rules, left as it is.
  Answered 2026-12-16 (rules as written): p204-205: Charmer and Hard Core name the time (a 1-minute check as a full action, a 10-minute one in 1 minute), so the disposition's Priority isn't added; the dialog's box is display. No change.
- **F-169 (partly)**: "once a scene" is read as one declaration a scene, refused before a use is spent; the player says
  whether the agent is in a city of 10,000 or more. The sheet showing the safe houses held is left (the card counts
  them).
  Answered 2026-12-16 (rules as written): p211: a safe house is declared "at the start of each scene". Safe House's rule is now a `sceneStart` action, asked as Cool Customer's is and refused in a fight under way, besides once a scene and where the agent is. Changed in f275f21 (rulesVersion 5; needs npm run pack). The sheet's list of safe houses is display and still partly open.
- **F-222**: from Level 8, Domination's drop below where it started lasts until the mission ends (kept in the entry's
  `temporary`). A seduction's Disappoint and the GC's Shift disposition are softened the same way; the GC's dialog
  posts a GC note when it softens.
  Answered 2026-12-16 (rules as written): p79: each worsening is 1 grade less from Level 4, and from Level 8 every negative shift is reversed as the mission ends. No change.
- **F-228**: a Perfect Cover die is refused on an identity already at 10, since it would add nothing.
  Answered 2026-12-16 (rules as written): p76: each die adds its result, to 10 at most; refusing a die that would add nothing spares a wasted die and changes no number. No change.
- **F-229**: a Shred or Fade applied to a boosted identity moves its printed rating by as much as it moved the boosted
  one, so the boost still lapses at the scene's end.
  Answered 2026-12-16 (rules as written): p76: the boost lasts to the scene's end, so the identity is at its boosted rating meanwhile. No change.
- **F-230**: a Complex Task with a subject now aims every Challenge at them (Traceless's tasks too), so the subject's
  `against` rules count whoever is targeted.
  Answered 2026-12-16 (rules as written): p76: "each attempt to research you or your activities". No change.
- **F-232**: a teammate's copy keeps the rating it was made at; when the boost lapses the copy stays 1 below the boosted
  rating until Usual Suspects is used again.
  Answered 2026-12-16 (rules as written): p76: teammates gain an identity 1 lower than yours whenever you use one; the book says nothing of it following your rating afterwards. No change.
- **F-233**: the immunity needs the identity marked in use (its sheet's "Use this cover").
  Answered 2026-12-16 (rules as written): p77: the immunity comes "whenever you use a cover identity". No change.
- **F-258**: targeted special characters are taken as willing (they join with no disposition change); the GC removes
  one who isn't. The grades go back when the Cha minutes pass on the clock, or with the scene if sooner.
  Answered 2026-12-16 (rules as written): p33 gives the 2 grades for Charisma minutes and doesn't mention the scene: the shift is now kept as the mission's and taken back when the minutes run out (undoHeldShift), past any scene's end. Changed in f275f21. "Any willing special characters": the book doesn't say how willingness is told, so targeted ones are taken as willing and the GC removes any who isn't, as before.
- **F-260**: Networking, Streetwise and Bureaucracy keep the box as before; Search and the Request dialog gain it.
  Answered 2026-12-16 (rules as written): p32 names Analysis, Investigation, Search and Request checks only. Search and Request keep the box; Networking, Streetwise and Bureaucracy no longer take it (COVER_UP_SKILLS). Changed in e8dd132.
- **F-264**: "2d4 minutes or less" is read as the most the picks' times can come to (8 minutes), so only a moderate
  disguise with no alterations qualifies; a disguise with no table picks is left free.
  Answered 2026-12-16 (rules as written): p36: a check that "would ordinarily require 2d4 minutes or less"; Table 2.29 (p131) gives 2d4 minutes to a moderate disguise only, and every alteration adds time. No change.
- **F-265**: the disguise records whom it mimics only when its wearer holds 1,000 Faces and picks a special character
  on the scene; a disguise without one lets the player say yes, and the card tells the GC. "Successfully" is read as a
  disguise applied (its card's Apply), as a disguise has no DC.
  Answered 2026-12-16 (rules as written): p36 needs a special character "as whom you have successfully disguised yourself"; a Disguise check has no DC (p131-132), so a disguise put on counts. The book doesn't say how it's known otherwise, so the player's word goes to the GC. No change.
- **F-270**: "no longer present" is read as the quarry's token not shown on the scene being viewed, hidden, or not seen
  or heard by the tracker as the map reads it; a GC hides a token that has gone.
  Answered 2026-12-16 (rules as written): p198: Tracking Basics is needed once the agent is no longer present; how presence is told isn't the book's. No change.
- **F-294**: a check card the Con Artist's player can't see (blind or whispered past them) has its d4 given by the active
  GC, with a note whispered to that player; a card they see keeps the button.
  Answered 2026-12-16 (rules as written): p70 gives the d4 and the Con Artist's say on what a failure tells; who presses the button is display. No change.
- **F-295**: Cool Customer asks whether the scene is just beginning and is refused while the agent is in a started
  combat.
  Answered 2026-12-16 (rules as written): p70: "at the beginning of a scene". No change.
- **F-297**: an item cargo's false shipping papers are copies of the identity held by the Transporter; they aren't
  counted as the Transporter's own cover identities in a conflict.
  Answered 2026-12-16 (rules as written): p85: false shipping papers with "an identical game effect"; they aren't the Transporter's own identities. No change.
- **F-299**: a cargo named before this fix (no list of identities kept with it) still matches all of them.
  Answered 2026-12-16 (rules as written): p85 loses the benefit when a new cargo is named; a cargo kept from before the fix has no record of when, a data question. No change.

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
  Answered 2026-12-16 (rules as written): p194 lets the holder call after both sides choose and before the reveal, as now; naming the call's penalty on the card is display. No change.
- F-088/F-209: an opened card's unmet requirement is drawn without its ✗ (as a plain line), with the note under it in
  the warning colour. The lock reasons don't name the feat that set the lock (the lock isn't stored with its source);
  the chat card still names it.
  Answered 2026-12-16 (rules as written): display only. No change.
- F-300: a use spent at the reveal isn't given back if the GC undoes the reveal (the Undo note says uses aren't taken
  back), so revealing again spends a second one; the GC refunds it by hand. Same as a win's use today.
  Answered 2026-12-16 (rules as written): p369 spends That's Impossible!'s use on a win; p83 and p85 count a use as choosing the Strategy. The GC's undo is outside the book. No change.
- F-300: Insane Stunt's use is also treated as spent by choosing the Strategy (p83 words it the same as The Getaway's);
  the ability That's Impossible! keeps p369's spend on a win.
  Answered 2026-12-16 (rules as written): p83 words Insane Stunt's Strategy as The Getaway's (p85): you may choose it, once a use. No change.
- F-238: a mount (chase mode "animal") doesn't count as a personal vehicle for Insane Stunt; a side whose mode can't be
  told (none set) leaves the Strategy open.
  Answered 2026-12-16 (rules as written): p83: on foot or driving a personal vehicle; p366 sets personal vehicles (Acrobatics) apart from animals (Survival), so a mount isn't one. No change.
- F-090: only world actors are checked when someone leaves (agents are linked); the die also goes when the vehicle is
  deleted. A die handed to a crewmate isn't tied to the vehicle.
  Answered 2026-12-16 (rules as written): p193-194: the die may be given to a crewmate with the same restrictions, and is lost on leaving the vehicle; the system has no hand-over of it (the GC gives it by hand), so there's nothing to tie. No change.
- F-101: the GC needs `npm run pack` for the pack change; worlds with an imported Aquatic Training keep the old rules
  until the item is refreshed from the compendium.
  Answered 2026-12-16 (rules as written): about refreshing the pack in a world, not a rules question. No change.

### B14 · Words on cards, dialogs and sheets

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-089 | 25b83ba | b14-words | every save consequence type has words; templates test lists them from the code |
| F-132 | c3695b5 | b14-words | note per recipient's gained die; Fortune's Fool's button stepped |
| F-133 | c3695b5 | b14-words | veiledOutcome `critical`/`turned` |
| F-207 | 50648fa | b14-words | STASH_FULL_TIME |
| F-235 | 590a824 | b14-words | standInOf at postGroupCard |
| F-098 | 50648fa | b14-words | needs npm run pack; packs test for the articles |
| F-102 | 0d97182 | b14-words | interval slowed on the card |
| F-103 | 0d97182 | b14-words | complexRuleShift note |
| F-105 | 0d97182 | layout | meter field width |
| F-108 | 50648fa | b14-words, layout | trade-off words; boxes were F-214's |
| F-116 | 0d97182 | layout | name column min-content |
| F-123 | c3695b5 | b14-words, layout | "not counted", countedValue; B9's insight lines too |
| F-124 | 590a824 | b14-words | alwaysReadied in the dialog |
| F-125 | 590a824 | b14-words | attackFluid label |
| F-135 | 70e48c7 | b14-words, layout | ruleRangeNotes, damage sources, noCap effect; needs npm run pack |
| F-136 | c3695b5 | m68-luck | grammar; refused before the use when all are spared |
| F-144 | 70e48c7 | b14-words | damageFormulaWords, rolledTwiceBy, freeAction |
| F-147 | c3695b5 | b14-words | askDc for an attack |
| F-149 | 25b83ba | b14-words | consequenceLabel |
| F-157 | 50648fa | b14-words | bonus box amount, ruleTitle, kit Caliber, Caliber I |
| F-163 | 590a824 | m74-strikes | cardExtra.smashItem |
| F-165 | 590a824 | b14-words | the hit's attacker to Atemi |
| F-167 | c9afe34 | b14-words | grant names (namesOf/grantNames), agents and NPCs |
| F-168 | c9afe34 | m63-conflicts | pacedHalve/pacedDouble; conflict error on the card |
| F-176 | 590a824 | m64-maneuvers | swappedCondition on the line |
| F-182 | 590a824 | m74-strikes | exposed, said before the save |
| F-186 | 590a824 | b14-words | canTake errorLimit |
| F-194 | 590a824 | b14-words, layout | knowledgeHintActive |
| F-212 | 50648fa | - | needs npm run pack; packs test |
| F-213 | 25b83ba | b14-words | takenFluid on the card line |
| F-215 | 50648fa | - | needs npm run pack; packs test |
| F-226 | 50648fa, 70e48c7 | b02-use, b14-words | no landing for a taken weapon; free action |
| F-240 | 25b83ba | b14-words | cutHit before the line |
| F-262 | 50648fa | - | needs npm run pack; packs test |
| F-266 | 590a824 | b14-words | toldUnlessSaved |
| F-284 | 590a824 | b14-words | askText `required` |
| F-285 | 50648fa | m111-asks | intelOnly, softwareCategory |
| F-309 | 0d97182 | layout | spycraft-heading__tool |
| B8's F-173 leftover | 25b83ba | b14-words | sceneEndsOne: one name "calms down" |

Run: `npm run pack` first (The Dice are Hot, Academic, Local and Media Contacts, the Snoop, Sleuth, Schemer and Advocate
classes, and the Surveillance Expert, Spymaster and Crusading Analyst premades changed), then b14-words (new:
tests/foundry/b14-words.smoke.js), layout, m68-luck, m63-conflicts, m64-maneuvers, m74-strikes, m111-asks, b02-use. The
card's range notes, "not counted" marks and insight names touch every check card, so rolls, check-tags and combat are worth
a run.

Questions:
- **F-135**: The Dice are Hot now lifts the Gambling cap outright (a `noCap` effect, rulesVersion 3), as p191 says, in
  place of +100; worlds keep the old rule until the feat is refreshed from the compendium. The range notes name the
  rules' threat, error and cap changes, Practice Makes Perfect's floor and a Black Cat's curse; a quality's or the
  campaign's own range changes aren't named yet.
  Answered 2026-12-16 (rules as written): p191: the result cap is lifted with Gambling checks, as `noCap` does; the range notes are display. No change.
- **F-123**: a dropped modifier keeps its strike-through and now says "not counted"; one past its type's range reads
  "+5 (of +6)". Nothing is hidden, so the card still lists every source.
  Answered 2026-12-16 (rules as written): display only. No change.
- **F-125**: the stance's +1 is named in the round's modifiers; the round-end line still gives only the count's total
  change, as it does for every source.
  Answered 2026-12-16 (rules as written): display only. No change.
- **F-136**: the "no space after the full stop" was two of the card's list rows read as one text; nothing to fix there.
  A Black Cat aimed only at characters another's curse holds is now refused before the use is spent.
  Answered 2026-12-16 (rules as written): p191: no character is held by more than 1 Black Cat; refusing a curse that would hold no one before its use is spent changes no rule. No change.
- **F-182**: the note says the target is exposed, before the save; the contagion's "shrugs off" line still doesn't give
  the save's DC (the save card does).
  Answered 2026-12-16 (rules as written): display only. No change.
- **F-266**: the note says the lie holds unless the Will save sees through it; it isn't rewritten after the save, whose
  own card says how it went.
  Answered 2026-12-16 (rules as written): display only. No change.
- **F-157**: rule dialogs take the rule's label or name as their title, the sentence below as a hint, for Tool Shed's
  and every free pick's, War Chest's and a feat's final attack's weapon; other dialogs titled by a rule's whole sentence
  (grapple, strikes, vehicle feats, dispositions) are left as they were.
  Answered 2026-12-16 (rules as written): display only. No change.
- **F-167**: an insight bonus is named for the grant's source (a feat, ability, Talent or Specialty); one that comes from
  a rule's derived modifier rather than a grant keeps "Origin".
  Answered 2026-12-16 (rules as written): display only. No change.
- **F-284**: Crowd Control's instructions are held to the same rule as an order: an empty one is warned of and asked
  again.
  Answered 2026-12-16 (rules as written): an empty instruction gives nothing to follow; asking again is display. No change.
