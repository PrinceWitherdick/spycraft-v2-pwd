# Live test fixes, phases 0–9 (for a cloud session)

Fix what the live test found in phases 0–9: **F-001 to F-084** in `docs/plans/live-test-findings.md`. Work on the
branch `live-test-fixes` (cut from `develop` at the findings commit). Don't merge it into `develop`, push a tag or
release anything: Alex reviews the branch and runs the Foundry checks on his machine.

## Scope

- In: every finding F-001…F-084 (83 of them). F-011 sits at the foot of the Summary table, out of order; F-015 doesn't
  exist (withdrawn).
- Out: F-085…F-149 are phase 10 (feats), still being recorded, and so is the "Before phase 13" list in the findings
  file's Coverage status. Leave them, unless a phase 0–9 fix is the same change (for example F-045's dialog read-out and
  F-099's): then say so in both entries.
- Each finding has Steps, Expected, Got, and often a **Suspect** line naming the file and function. Start from the
  Suspect, but confirm it in the code first: some were written from the outside.

## What a cloud session can and can't do here

- **No Foundry.** `npm run smoke`, `smoke:all`, `premades`, `wiki:shots` and the layout batch need a Foundry install
  and licence, which only Alex's machine has. Don't try to install one.
- **Can run:** `npm test` (vitest), `npm run lint`, `npm run build`, `npm run pack` (packs/src → packs, no Foundry
  needed, but don't commit `packs/`; it's ignored).
- **Evidence is local only.** Paths in the findings under `.smoke/live/…` (repro scripts, `out/*.json`, screenshots, the
  ledger) are on Alex's machine, not in git. The finding's own text is meant to be enough; if one isn't, list it under
  "Questions for Alex" below instead of guessing.
- **The rulebook:** the SessionStart hook clones the private book text into `.extract/`. If it says it couldn't, follow
  CLAUDE.md ("Cloud sessions") before any rules work. Cite pages as CLAUDE.md says (PDF page = printed + 2).
- Read CLAUDE.md first: legal rules, system id, `module/rules/` purity, `foundry-compat.js` for v13/v14 differences,
  en.json by hand (2-space, LF, no BOM; add keys with edits, never a JSON rewrite), "GC" not "GM" in words.

## How to work each finding

1. Read the entry and the code it names. Check the book page for any rule (rules as written: where the book restricts
   something the system allowed, enforce the book).
2. Fix it. Pure rules go in `module/rules/` with a vitest test in `tests/rules/` citing the page.
3. **Write the smoke test even though you can't run it.** Add or extend a test in `tests/foundry/` that would have
   caught the finding (follow the harness's helpers and the patterns in neighbouring tests: `createInOrder`,
   `releaseTargets()`, `waitFor` on flags, `withDice`). Note the batch name in the table below.
4. Any markup or CSS change: add the window/step to `tests/foundry/layout.smoke.js` if it isn't there, and list
   `layout` as a batch to run.
5. `npm test` and `npm run lint` pass before each commit.
6. In the findings file, add a line to the entry: `- Fixed on live-test-fixes (<short sha>): <one line>; smoke:
   <batch>, not yet run.` Don't delete entries or change the Summary table's rows.
7. Commit in small groups by area, with a descriptive sentence like the repo's history, and push the branch.

## Suggested order

1. **S1 first:** F-027 (agent tokens: vision off and Hostile), F-028 (the attacker becomes the cover).
2. **S2:** F-010, F-011, F-019, F-024, F-031, F-048, F-060, F-062; F-001 and F-002 are failing smoke tests (fix from
   reading the test and the code; they're confirmed only by a local run).
3. Then by area, so one area's code is read once:
   - Builder, levels, career: F-007, F-009, F-013, F-014, F-016, F-017, F-018, F-020, F-070, F-078
   - Permissions: F-023 (with F-024 above)
   - Combat, damage, turn panel, cards: F-021, F-022, F-025, F-026, F-029, F-030, F-032–F-043, F-074
   - Dramatic Conflicts: F-044–F-047, F-049–F-055, F-069
   - Gear, wealth, vehicles, gadgets: F-056–F-059, F-061, F-063–F-067
   - Game Control and the session: F-068, F-071–F-073, F-075–F-077, F-079, F-080
   - Compat and packs: F-004, F-005, F-006, F-008, F-084 (F-012 too, sheets)
4. **Guides last:** F-081, F-082, F-083, once the fixes above have settled what the Guides should say.
5. **Leave for the local machine:** F-003 (the premades pack is rebuilt by `npm run premades`, which needs a Foundry
   sandbox). Note it in the table as "local".

## Record for the local run

Keep this table up to date as you go, so Alex can run exactly the batches the branch needs
(`npm run smoke:all -- --changed` also works from his side).

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|
| F-001 | 704deae | m155-conditions | turn tests use sickened (dazed is passed over); v14 clock-expires out-of-fight rounds effects |
| F-002 | 704deae | m53-gear | sensor test reads the square cone's origin and flag |
| F-003 | local | - | local: npm run premades with Foundry |
| F-004 | local | boot (v13) | local: needs the v13 core icon list; the 21 come from scripts/parse/gear.js ICONS and documents.js (chase) |
| F-005 | 853da07 | boot (v13) | script macros carry author SpycraftMacros01; needs npm run pack locally |
| F-006 | 7b7595d | boot | all objectsEqual calls use deepEquals; ESLint rejects objectsEqual |
| F-007 | 1f9edd9 | builder | picker refuses a pick above every Possession/vehicle Caliber with a warning |
| F-008 | local | - | not traced: needs a stack trace on Foundry; includedData/ownedCopy and fromCompendium pass plain data |
| F-009 | 1f9edd9 | archetypes | unbuyable points not asked; Common Items cover Wisdom; feat kind slots first; Contacts feats' contacts added (premades need npm run premades) |
| F-010 | b100600 | agent | The homeland Cultures warning waits for Career Level 1 (p29, p100) |
| F-011 | b100600 | agent, builder, layout | The Modern Career tab offers Level up from Level 0, opening the level window for Level 1's choices; the class's bare Gain a level only shows where Level up can't |
| F-012 | 13ece58 | classic-sheet | only rendered sheets are reopened on a style switch |
| F-013 | d25ee56 | builder | Review shows levelRefusals.maxLevel at 20 |
| F-014 | b100600 | builder, layout | In the level window a player only rolls (once, on the chat log); the number field is the GC's |
| F-016 | d25ee56 | gc | ledger redraws on createActor/deleteActor |
| F-017 | 6367cd8 | agent | Undo trims the class's picks to the level below (picksAtLevel) |
| F-018 | 6367cd8 | test-macros | macro fills ability picks, named feats, origin focuses, leaves the restricted pick; McGunz's load and proficiencies left as his point |
| F-019 | b100600 | agent, layout | On the Career tab a player rolls a level's vitality once and sees no number field; the GC may roll again or type |
| F-020 | 9308400 | layout | XP line min-width max-content; disabled primary button outlined, not faded |
| F-021 | cacc173 | agent | typedHealth: vitality floors at 0, overflow to wounds; typedHealthConditions after a sheet submit |
| F-022 | 9c8d7c4 | m67-weapons-in-hand | pick-up note only on the map; attack dialog says it's picked up first; the shots field holds its count (innerText misses an input's value) |
| F-023 | 5af0dd9 | agent, layout | At Limited ownership both agent sheets draw the same Limited view (name, picture, looks) |
| F-024 | 5af0dd9 | npc, layout | At Limited ownership both NPC sheets draw a Limited view (name, picture, appearance) in place of the stat block |
| F-025 | 1e53fda | check-tags | dialog parts' modifiers named in the read-out, Hands-On/Remote named on the card, singular time units |
| F-026 | dbc1ed0 | agent | createCombatants only when the actor has no combatant in game.combat |
| F-027 | aea5b05 | migrations | New agents' tokens see and stand Friendly; premades pack edited; a once-per-world migration for old agents' untouched tokens |
| F-028 | aea5b05 | m142-combat | Through the cover never takes the attacker or target as the shield, nor any token when the cover is scenery alone |
| F-029 | ee650ea | combat | total cover's own line on a hit, the miss-by-cover line only for a miss |
| F-030 | c0b6c9e | m153-turn | turns under way taken at ready (takeTurnsUnderway), notice without sound |
| F-031 | ea7369d | grapples | Attacks (but the grapple and a feat's pinned Coup de Grace), draws, holsters and reloads are refused to a grapple participant before anything is drawn or spent |
| F-032 | 6fc5fbd | queries, grapples | benefit asked through askAnswerer (BENEFIT_QUERY); only an offered answer is taken |
| F-033 | 6c95082 | combat | stress saved separately after the hit's own Damage save |
| F-034 | 56513e9 | queries | canStandOff takes unable (conditionEffects.noActions) |
| F-035 | 9f3dd54 | map-reading | effectsAiming blinds an aimed check at someone outOfSight on the map; Anticipate passes aimedAt |
| F-036 | fadef12 | grapples | endHoldsOf on Cheat fate |
| F-037 | 01d8fed | m121-vehicles | accelerateVehicle refuses with no driver or one who can't act |
| F-038 | 7fe6124 | m141-checks | no concentrating status on a failed check; noActions ends it with no prompt, by a hit or any condition |
| F-039 | 298a5dc | queries | out of max range: player refused, GC warned and may go on |
| F-040 | 2238961 | m153-turn | panel re-renders on create/deleteItem and any effect in its fight; aim at the dead hidden; closes on deleteCombat |
| F-041 | 656cab7 | npc | group/adjustment fitted to printed XP; uncounted grades to 1; source left empty (block has none) |
| F-042 | 86157db | combat | critical's failed saves named; reeling's fall and +20 rise; load named on the throw's range penalty |
| F-043 | 513b64c | queries, areas | GC's chat hides players' own round lines; dead left out of blasts |
| F-044 | 29dc911 | m200-using, layout | outside driver asked about; side's own first, outsider a marked choice |
| F-045 | 6f94a4c | conflict | the dialog's preview counts the conflict's modifier |
| F-046 | 01336d8 | conflict, m161-start, m50-conflicts, layout | (a)-(d), (f), (h), (j) fixed; (e), (g), (i), (k), (l), (m) left open |
| F-046 | 318b44d, 8681e9a, 00b4e56, 273a292, 99c6e4e, 2b2a874 | m44-vehicles, m123-endings, m60-closing, m162-record, layout | (e), (g), (i), (k), (l), (m) |
| F-047 | 3e66fe2 | m159-conflicts | no computer reads 0 (flat side stays unknown); Internal Access with none uses the terminal (system − 2, min 1) |
| F-048 | 37a7a0b | m162-record, layout | An Intel button on the conflict board (beside the guide's ?) and on Game Control's Intel files page opens the Intel window; the Token tools' Intel button (spycraft.js) already did, for every user |
| F-049 | 723a5ed | conflict | the GC's Lead nudge to 0 or 10 ends the conflict for that side (p365) |
| F-050 | 63f268e | rolls | the dialog's odds and a taken result hold to the result cap; a threat still lifts it, so Nadia's natural 20 reads 5% (see Questions) |
| F-051 | 532cb4c | m60-closing | the contest card names the check's attribute (its row's first); labels with no attribute drop the brackets |
| F-052 | 13f635c | intel | with no computer item, a hack's system is keyed by the Prey's roller before the organization |
| F-053 | b703e75 | m162-record, queries | Undo kept even when a step fails after saving the conflict; cause not confirmed without Foundry, the smoke tests (GC and player Stress Advantages) will show if more is wrong |
| F-054 | 0198428 | queries | the side's Roll and Twists only for the GC and the leader's owner; rollForSide refuses others |
| F-055 | d6ea088 | queries, layout | teammates are sent the side's pick, marked 'Picked by {user}'; picking over it asks first |
| F-056 | c172430 | m127-intel-phase | pickRoom capped by the picks left in all; planMissionKit takes no more than that total |
| F-057 | ce556f5 | m127-intel-phase, builder, layout | held items matched by name and Caliber; rows in Caliber order; the badge names the reason |
| F-058 | de2db81 | wealth | Move Wealth's card reads a copy of the scores taken before the update |
| F-059 | de2db81 | wealth | Cash in offers and pays on the current score (granted points included), taking a bought point |
| F-060 | 8c79d46 | m120-gear-picks | pickPrice and the standing-only items' Net Worth costs go by the campaign's money multiplier (scale and historical year); the dialog's intro names the scaled price |
| F-061 | db68863 | m127-intel-phase, layout | the picker's ground is opaque in the dark theme, with no backdrop blur |
| F-062 | fcf3f2a | m142-combat | The reach quality's −5 reads the target in the next square (not anywhere in Reach), and only on a trained attack |
| F-063 | b45f841 | combat | partial: 2RB (1 extra shot, 2 hits max), PUN (4-Str subdual a shot), MIN (half damage inside range); SPL, SUB, CMF, LUG, MOD, NSP still hints only |
| F-063 | 64d209d, f8076cf, dee85c1, a77eab2, bd75755, d268d75 | m57-combat, combat-rules, m52 | SPL, SUB, CMF, LUG, MOD, NSP |
| F-064 | 10bd57f | m105-fixes, layout | Finesse starts ticked only when Dexterity beats Strength for damage |
| F-065 | 9364053 | combat | Reload offers untied ammunition that fits and ties it on load; link selects filtered by fit (hostFits); "Any weapon it fits" |
| F-066 | 02cf3d0 | gadgets | Heal asks its patient (user first); lost/destroyed items drop Use/Recharge and warn |
| F-067 | 0e083a6 | vehicle-upgrades, layout | the read stat line shows the upgraded Acc/Turn and MPH (before harm and boost); edit keeps the typed text |
| F-068 | a862bbf | m128-briefings | stamps and countdown on the browser clock (wallClock); old session-clock stamps shown without a date |
| F-069 | d11c448 | m60-closing | a passed quick check ends it with 'A check passed decides it' |
| F-070 | f5a6b3f | builder | preview actor carries the agent's effects |
| F-071 | 5da09a3 | gc | Clear keeps intelPhase/fieldSince/sumUp; intelOnly points to the Intel Phase window |
| F-072 | 7e510c0 | queries | one pop-up per player with a Roll per agent; closes/reopens as agents roll from the card |
| F-073 | 711c44c | m156-bookends, layout | one team Rest dialog (restTeam); clock advanced once |
| F-074 | 2d45360 | gc-dice | the card's reason line says the count is doubled, max 50 |
| F-075 | 1f5dc39 | rolls | requested skill/Knowledge checks ignore the current target |
| F-076 | c74c6a6 | gc, boot | 1 die for a counted 1; template localize with values goes through t(); Repair/Rest lines reworded |
| F-077 | b597a24 | m136-locator | city labels right, else left, else dropped (spreadLabels) |
| F-078 | bde956a | layout | respec window sets --spycraft-ink/on-ink |
| F-079 | a3af266 | gc-dice | New Mission ends a dramatic scene (mission-start step); scene count left running |
| F-080 | 935dc77 | m47-subplots | subplotsLine reads "held" |
| F-081 | 887c7d8 | none (journal; unit-tested) | four rules corrected plus three smaller points |
| F-082 | 1168fa1 | none (journal) | eight passages of the GC's Guide rewritten |
| F-083 | 0bdc328 | none (journal) | The agent sheet page rewritten for the agent file; Front/Back directions and five other passages fixed; wiki shots moved (47cb61f), retake with npm run wiki:shots |
| F-084 | 18cabb5 | test-macros | McGunz carries Attack Mechanisms (laser, electric) linked to his gadget weapons; overload warnings left |

## Questions for Alex

Where the book is silent and a fix is a design choice (for example who picks the grapple benefit, F-032), make the
choice that matches the book's wording and nearby system behaviour, note it here, and carry on rather than stopping.


What still needs checking against the PDF (the Bag Full of Guns qualities above all) is listed in
`docs/plans/book-checks.md`.

The branch is `claude/zealous-bohr-xgb60d`, not `live-test-fixes`: the cloud session may push only to its own branch.
The notes in the findings file name it.

- **F-001**: on v14 a timed effect expires by the game clock only out of a fight; in a fight the round count ends it.
- **F-003, F-004 (local)**: `npm run premades` needs a Foundry sandbox. F-004's 21 icons all come from the icon table
  in `scripts/parse/gear.js` (and the chase icon in `scripts/parse/documents.js`); picking replacements needs v13's
  core icon list, so they wait for your machine, then `npm run parse -- --only gear` and a pack.
- **F-005**: the script macros carry a fixed author id, `SpycraftMacros01`, which v13's server accepts. Run
  `npm run pack` before the v13 boot batch.
- **F-007**: only items above every pick's Caliber are refused.
- **F-008 (not fixed)**: the builder's item data (`ownedCopy`, `includedData`, `fromCompendium`) is plain data, so I
  couldn't find which call hands core a document. A stack trace from the warning on your machine would name it.
- **F-009**: the premades need rebuilding locally (with F-003).
- **F-011**: Level 0 uses Level up, which takes the agent through Level 1's choices.
- **F-014, F-019**: a player rolls vitality once; the number field is the GC's.
- **F-018**: McGunz is left as he is (he's the arsenal agent).
- **F-021**: healing doesn't remove conditions.
- **F-022**: the hint shows only on the map.
- **F-023, F-024**: players see other agents through the Limited view.
- **F-030**: the GC's follow window also opens on a reload during an NPC's turn.
- **F-033**: the stress is its own save, after the hit's.
- **F-035**: generalized: any Vision check at a token out of sight is made as if blinded.
- **F-036**: holds end on Cheat fate.
- **F-039**: the GC may still attack past maximum range, with a warning; a player can't.
- **F-040**: the aim at someone who dies is ended in the data (combat-actions.js onAimTargetDead), not only hidden.
- **F-041**: a quality's source is left empty; uncounted grades go to 1; a special NPC is never a group.
- **F-043**: the player's own round line is hidden on the GC's client rather than not posted.
- **F-044**: a side's own characters are its default drivers.
- **F-046**: plurals are settled in `t()` for every string. (g): a pick taken in several rounds reads "(in each of N rounds)". (k): a seduction's Prey takes the personal shift when every character on it is an agent or a villain. (l): a drone (DRN) is never a default ride.
- **F-047**: no computer means Power Rating 0.
- **F-048**: the Intel button was already there.
- **F-049**: the Lead nudge ends the conflict only once it's under way; before the first reveal, the reveal ends it.
- **F-050**: I kept the reading that a threat lifts the result cap before success is judged (p90), so the untrained
  Acrobatics case reads 5%, not the 0% the finding expected. Say if the cap should hold over a natural 20.
- **F-052**: with no computer item, a system is keyed by its roller, then its organization.
- **F-053**: the cause isn't confirmed. Undo is now kept even when a step's tail throws; the two smoke tests will say
  whether that was it.
- **F-054**: Twists follow the same rule as the side's roll: the leader's player rolls.
- **F-055**: a pick is shared with teammates by query; picking over a teammate's asks first.
- **F-057**: an item held at another Caliber counts as a different pick; the badge names why a pick is refused.
- **F-059**: granted points can't be sold, and the cash follows the current score. With the cap at 10 the granted
  count can read low.
- **F-062**: an untrained wielder takes no reach penalty.
- **F-063**: all nine qualities act, read from our hints' wording (the supplements' text isn't in the book repo), so
  check them against the books. Choices: PUN deals 4 − Str modifier per shot fired. SPL is a GC button once the target is
  hit; each neighbour's Reflex save is read as its card lands, so a boost after that doesn't change the splash. SUB's
  depth limit is left to the GC (the map holds no depth). CMF is a box the roller ticks, since the map holds no terrain.
  MOD swaps in the configuration's stat line on a successful Modify check, read as its card lands, and keeps the
  weapon's pick, carrying and shots. NSP takes the first Table 4.77 category with the proficiency named (the XM8 SAW's
  "tactical" is a machine gun, −8 untrained); the category's other special rules (suppressive and the like) don't
  come with it.
- **F-064**: Finesse is ticked only when Dexterity gives more damage, compared one-handed.
- **F-065**: ammunition tied to no weapon is offered on Reload for every weapon it fits, and loading ties it. The
  agent sheet's spares count only tied ammunition, so untied stock isn't counted under each gun it fits.
- **F-066**: Heal and Regeneration offer the user first, then targets and the scene's agents. A lost or destroyed
  item shows "out of order" and has no Use, Recharge, Switch or Plug In.
- **F-067**: the read view shows the upgraded Acceleration/Turning and MPH, before harm and boost.
- **F-068**: stamps use the browser's clock. Stamps already stored are drawn with no date.
- **F-070**: the Review's Before column carries the agent's effects.
- **F-071**: Clear keeps the Intel Phase, the field scene and a Sum Up's phase.
- **F-072**: one pop-up per player; a roll from the card closes it and it reopens for any agent left.
- **F-073**: the team's rest shares time, resting, sleep and the clock tick. A Treatment check, an Interest and the
  rest parts' boxes stay with each one's own Rest.
- **F-075**: a requested check aims at no one, Knowledge checks too.
- **F-076**: our strings in templates now go through `t()` when they carry values, so their plurals settle; core's
  strings keep core's helper.
- **F-079**: New Mission ends a dramatic scene. The scene count keeps running: it numbers scenes across the campaign.
- **F-080**: "held", since the limit is on Subplots possessed at any time (p56).
- **F-081 to F-083**: the Guides were changed by hand; the journal pack needs `npm run pack`.
