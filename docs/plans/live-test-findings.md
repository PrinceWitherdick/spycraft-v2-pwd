# Live test findings (2026-12)

The live test of `PLAN-live-test.md`: the system played through the UI as a GC and players would, in a real Foundry
sandbox on the real default settings. Record only: nothing here is fixed yet. Started 2026-12-11 on `develop` at
`828ef0bf`.

Severity: **S1** blocks play, loses data, or a player can't do what the game needs; **S2** a wrong number, rule or
permission; **S3** confusing, misleading or wrong words; **S4** polish.

## Summary

| Id | Sev | Kind | Area | Title |
|---|---|---|---|---|
| F-001 | S2 | smoke | Conditions | Five of M211's new round-length tests in `m155-conditions` fail, alone as in the full run |
| F-002 | S2 | smoke | Security devices | `m53-gear`'s sensor Move test reads the moved area's `x` and finds none |
| F-003 | S3 | bug | Premades | The premade agents pack is stale: rebuilt today, all 14 change, 7 with their armor now worn |
| F-004 | S3 | compat | Packs, v13 | 21 core icons the packs use don't exist on Foundry 13: about 1,036 compendium entries show a broken picture |
| F-005 | S3 | compat | Macros, v13 | Foundry 13's server rejects the 5 macros of the Macros compendium: no `author` |
| F-006 | S4 | compat | Core API, v14 | 12 calls to `foundry.utils.objectsEqual` log v14's deprecation warning, on every page as it loads |
| F-007 | S4 | ux | Builder, Gear Picker | With "Only what still fits" off, the Gear Picker takes a Possession too high for the picks without a word |
| F-008 | S4 | compat | Builder, archetypes | Building Impossible Operative, Digital Ghost or Jungle Commando logs core's `flags.exportSource` deprecation 3 times |
| F-009 | S3 | bug | Archetypes | 6 of 14 archetypes finish with steps left open; Crusading Analyst's agent starts with a warning (its Contacts feat's contact missing) |
| F-010 | S2 | rules | Builder, Level 0 | A Level 0 agent with a home region can't be finished: the homeland Cultures focus is demanded, and can't be taken |
| F-012 | S3 | bug | Sheets, Agent Sheet setting | Changing the "Agent Sheet" setting with a sheet open reopens every agent sheet closed earlier, and logs `offsetWidth` errors |
| F-013 | S4 | text | Level window, Level 20 | The Level 20 window's Review ends "The next level needs — XP." |
| F-014 | S3 | rules | Level window, vitality | A player may type the level's vitality (up to the die's maximum) instead of rolling, and no roll is shown to the GC |
| F-016 | S4 | ux | Mission Ledger | An agent made while the Mission Ledger is open isn't on it until the ledger is closed and reopened |
| F-017 | S3 | bug | Career, Undo this level | Undo this level keeps the class ability choice the level made, so its feat stays allowed and no warning names it |
| F-018 | S4 | bug | Test macros | The "(TEST ONLY) Level 5 Agents" macro's 12 agents all start with sheet warnings (mission picks over, open class choices, missing feats) |
| F-019 | S2 | rules | Career tab, vitality | A player can re-roll any past level's vitality from the Career tab, again and again, outside edit mode |
| F-020 | S4 | ux | Agent file, Career tab | At 720 px the greyed "Level up" button covers the XP figures, and its words are near unreadable in both looks |
| F-021 | S3 | rules | Agent file rail, vitality meter | The vitality meter goes below 0 ("-40" from 36 leaves -4) and nothing of p333 follows: no fatigued at 0, no overflow to wounds |
| F-022 | S3 | bug | Weapons, dropped | Off the map, a dropped weapon's pick-up is refused ("it must lie in the character's square"), yet its Attack draws it and fires |
| F-023 | S3 | bug | Agent file, permissions | At Limited ownership another player gets the whole agent file (every number, attack, skill, pin, the warnings banner), as at Observer |
| F-024 | S2 | bug | NPC file, permissions | At Limited ownership a player gets the NPC's whole stat block: vitality and wounds, Defense, saves, attacks, attributes, skills, Threat Level and XP reward |
| F-025 | S4 | text | Check dialog and card | The one-hand −4 is "Other −4" on the card and missing from the dialog's read-out; cards say "Takes 1 minutes", "1 half actions", "1 free actions" |
| F-026 | S3 | bug | Initiative, player's sheet | From a page not on the fight's scene, a player's sheet Initiative button adds the agent to the combat a second time (two cards, two places in the order) |
| F-027 | S1 | bug | Agent tokens | Agents' tokens have no vision and are Hostile by default: on a scene with token vision (v14's default) players see a black map |
| F-028 | S1 | bug | Damage, cover | "Through the cover" makes the GC's selected token the cover: an NPC shooting a target behind a wall takes its own damage, and a standard NPC dies of it |
| F-029 | S3 | text | Attack card, total cover | Against total cover the card says "Hit (it beat the target's Defense)" and "Missed only because of cover" together |
| F-030 | S4 | ux | Turn panel | A player who reloads mid-turn doesn't get the turn panel back by itself (the combat window does come back) |
| F-011 | S2 | bug | Career, Level 0 → 1 | Level 0 to 1 is a bare "Gain level": no level window, and the Level 1 skill points, focuses, proficiencies and feat are left unchosen with no warning |

## Coverage

| Phase | Cases | Pass | Fail | Blocked | Skipped |
|---|---|---|---|---|---|
| 0 Preflight | 5 | 2 | 3 | 0 | 0 |
| 1 Driver | 3 | 3 | 0 | 0 | 0 |
| 2 Agent creation | 12 | 9 | 3 | 0 | 0 |
| 3 Levelling to 20 | 11 | 9 | 1 | 0 | 1 |
| 4 Sheets, items, rolls | 15 | 11 | 4 | 0 | 0 |
| 5 Combat (part) | 4 | 2 | 2 | 0 | 0 |
| 6–13 | not started | | | | |

Status 2026-12-11: phases 0–4 done; phase 5 in part (F-01, F-03 and F-05 partly; F-02 done; F-04 and F-06 not yet).
The ledger (`.smoke/live/ledger.jsonl`) says what each case covered. Finding numbers skip F-015 (a false lead, withdrawn
before it was written).

## Findings

### F-001 · S2 · smoke · Conditions — five of M211's round-length tests fail, alone as in the full run
- Core and client: v14, the smoke suite (`npm run smoke:all` on 2026-12-11, then `npm run smoke -- --batch m155-conditions` alone)
- Steps: 1. `npm run smoke -- --batch m155-conditions`.
- Expected: the tests added in M211 step 7 (`88ae93e2`) pass: a timed condition another character gave ends at the start
  of that character's Initiative Count (p348).
- Got: 10 passed, 5 failed, the same 5 in the full run and on its retry:
  - "a condition a shooter gives lasts to the start of the shooter's count, not the target's (p348)": an unlabelled
    `nextTurnOf(combat)` check names another combatant than the target's;
  - "one applied after the shooter's turn has passed still ends at the shooter's count (p348)": the same;
  - "with the counts moved between rounds it still ends at the shooter's turn, wherever that falls (p348)": the same;
  - "lengthening a held status restarts it from the new prompter's count (p342, p348)": "round 4, the agent's turn:
    expected 5 to be 4";
  - "out of a fight, a rounds condition ends as the clock passes its rounds": "timed out waiting for dazed ended three
    rounds' time on".
- Evidence: `.smoke/live/p0-smoke-all.log`; the batch's own run output.
- Suspect: the first three put **dazed** on the target, and dazed takes away all actions (`module/rules/conditions.js:122`,
  `noActions`), so with "Pass over those who can't act" on by default the tracker skips the dazed target's turn, and the
  next turn is not the one the test expects. That would make them faults of the tests, not of the expiry. The other two
  (a length of 5 where 4 was expected; no expiry out of a fight as the clock moves) aren't explained that way and may be
  real faults of M211 steps 5–6 (`fb3804e4`, timed effects for both cores). M211's ROADMAP entry says its smoke runs were
  never made. In play (phase 5, F-02) p348 holds: Sickened for 1 round, given on Ember's turn (count 22) to Thug 3
  (count 13), lasted through Thug 3's own turn and ended as Ember's turn began in round 2, which points at the first
  three tests rather than the expiry.

### F-002 · S2 · smoke · Security devices — `m53-gear`'s sensor Move test reads the moved area's `x` and finds none
- Core and client: v14, the smoke suite (full run, its retry, and `npm run smoke -- --batch m53-gear --grep "moves a lock"` alone)
- Steps: 1. `npm run smoke -- --batch m53-gear --grep "moves a lock"`.
- Expected: the test passes, as it did in the 2026-12-02 full run.
- Got: "the area moved: expected undefined to be 2000" (`tests/foundry/m53-gear.smoke.js:202`, `region.shapes[0].x`).
- Evidence: `.smoke/live/p0-smoke-all.log`.
- Suspect: the motion sensor is turned 90°, so its area is a cone, and since M211 step 6 ("cones as squares", `fb3804e4`)
  a cone is drawn as squares (`deviceShape` in `module/actions/security.js:171,206`), a shape with points and no `x`. The
  test probably still reads the old shape. Whether the area really moves to the new point is checked in play in phase 7.

### F-003 · S3 · bug · Premades — the premade agents pack is stale; 7 premades' armor isn't worn
- Core and client: v14, `npm run premades -- --check`
- Steps: 1. `npm run premades -- --check`: "14 agents (14 changed: …) [check only]". 2. To see the change without writing
  `packs/src`, a copy of `scripts/premades.js` writing to `.smoke/live/premades-out/`, then
  `git diff --no-index packs/src/agents .smoke/live/premades-out`.
- Expected: the committed pack is what the premades script builds now, so a premade dragged from the compendium is the
  agent the builder makes.
- Got: 14 files, 156 lines in, 119 out. What matters in play: in 7 premades (Digital Ghost, Gentleman Spy, Impossible
  Operative, Jungle Commando, Retired Hitman, Team Leader, Wheelman Courier) the armor the build puts on is `worn: true`,
  but the pack has it `worn: false`, so those premades start with their armor carried, not worn (no DR from it until the
  player ticks it). The rest is schema drift (34 feat entries lack the newer `pickExclude` field, 3 lack `under`, a few
  gear fields like `sabotage`, `repairBarred`, `optimized`) and one pair of items in another order (Deep Cover Agent).
- Evidence: `.smoke/live/premades-out/` beside `packs/src/agents/`; `.smoke/live/premades-copy.mjs`.
- Suspect: the pack wasn't rebuilt (`npm run premades`) after the armor-worn and schema changes.
- Confirmed in play (C-09): all 14 premades imported from the compendium open with no warnings on both sheets, and the
  armor of Luka Moravec (Raid jacket), Marcus Delane (Tactical vest), Anton Varek (Tuxedo liner) and the rest reads
  `worn=false`.

### F-004 · S3 · compat · Packs, v13 — 21 core icons the packs use don't exist on Foundry 13
- Core and client: v13 (`Z:/Foundry/Foundry VTT 13`), GC; the `boot` smoke batch
- Steps: 1. `$env:FOUNDRY_APP="Z:/Foundry/Foundry VTT 13"; npm run smoke -- --batch boot`.
- Expected: every compendium entry's picture exists on both supported cores (M211).
- Got: "every condition's and compendium entry's image exists" fails with 21 missing paths, all Foundry core icons that
  v14 has and v13 doesn't: `icons/environment/vehicles/car-automobile-classic.webp`, `…/plane.webp`,
  `…/boat-fishing-masted.webp`, `icons/tools/tech/badge-communicator.webp`, `…/camera.webp`, `…/mouse-computer.webp`,
  `icons/equipment/head/gas-mask.webp`, `icons/weapons/guns/gun-submachine-drum-magazine.webp`,
  `…/flamethrower-spray-fire-orange.webp`, `…/machine-gun-drum.webp`, `…/launcher-rocket-bazooka.webp`,
  `…/gun-barrel.webp`, `icons/weapons/ammunition/ammunition-grenade.webp`, `…/explosive-dynamite.webp`,
  `…/explosive-mortar.webp`, `…/ammunition-bullet.webp`, `…/explosive-shell-artillery.webp`,
  `…/explosive-charge-timer.webp`, `icons/weapons/swords/machete.webp`, `icons/weapons/artillery/missile.webp`,
  `…/mount-weapon-cannon-steel.webp`. 1,036 entries in `packs/src` (not counting the premades) have one of them as
  their `img`: upgrades, vehicles, gear, weapons, gadgets, feats, armor, NPCs. `module/actions/conflict/changes.js` names one too.
- Evidence: `.smoke/foundry.log` and the batch output of 2026-12-11 16:11.
- Suspect: pictures picked on v14 when the packs were made. Phase 12 looks at them in play.

### F-005 · S3 · compat · Macros, v13 — Foundry 13's server rejects the Macros compendium's 5 macros
- Core and client: v13, server log; the `boot` smoke batch
- Steps: 1. As F-004. 2. Read `.smoke/foundry.log`.
- Expected: no invalid documents.
- Got: "Documents the server found invalid (10)": 5 macros, each logged twice, "validation errors: author: may not be
  undefined", from `packs/src/macros/` (`gc-toolkit.json`, `new-agent.json`, `test-only-level-5-agents.json` and two
  more by id). v14 accepts a macro with no author; v13 doesn't.
- Evidence: `.smoke/foundry.log` lines 4677–4736.
- Suspect: the macro sources carry no `author`. The world's own New Agent and Game Control macros are made at run time
  (`module/apps/new-agent-macro.js`), so phase 12 checks whether a v13 world still gets them.

### F-006 · S4 · compat · Core API, v14 — `foundry.utils.objectsEqual` logs v14's deprecation warning on every load
- Core and client: v14, GC and player pages
- Steps: 1. Start a world; open the console as the GC, or as a player.
- Expected: no deprecation warnings; M211's rule is that what v13 and v14 spell differently goes through
  `module/foundry-compat.js`, which already has the deep-equal wrapper (`foundry-compat.js:164–173`).
- Got: "foundry.utils.objectsEqual has been deprecated and renamed to foundry.utils.equals … Deprecated since Version 14
  … will be removed in Version 16", 8 times on the GC's page at load (`world-store.js:155` ×7, `toolkit-macro.js:72`
  ×2) and once on a player's (`new-agent-macro.js:62`). 12 call sites in all bypass the wrapper: `actions/conditions.js:283`,
  `actions/hazards.js:638,1032`, `actions/hit-triggers.js:270,276`, `actions/opponent-facts.js:251`,
  `actions/stance-moves.js:90`, `actions/toolkit-macro.js:72`, `actions/turn.js:46`, `apps/new-agent-macro.js:62`,
  `chat/group-card.js:355`, `world-store.js:155`. Each logs as it runs in play too.
- Evidence: `.smoke/live/s/p1-driver/out/*-01-gc.json`, `*-02-player.json`.
- Suspect: ESLint's raw-spelling rule for the compat module doesn't list `objectsEqual`.

### F-007 · S4 · ux · Builder, Gear Picker — a Possession too high for the picks is taken without a word
- Core and client: v14, player (building an agent; Possessions 2: picks 1 at Caliber II, 3 at Caliber I)
- Steps: 1. Builder, Gear step, "Choose gear…". 2. Untick "Only what still fits". 3. Category Service Pistol; press
  "Possession" on H&K Mk. 23 (Caliber III, marked as not fitting).
- Expected: the pick is refused, or the picker says it doesn't fit (p218: Possessions are picks by Caliber).
- Got: it is taken (the button shows pressed), "Picks used" doesn't change, and nothing is said. Only back on the Gear
  step does "1 Possession(s) don't fit the personal gear picks." appear, as a block on Finish. So it can't get through,
  but a player browsing with the filter off learns of it late and far from the cause.
- Evidence: `.smoke/live/s/p2-create/out/*-18-picker.json`, `*-19-gear-issues.json`; `.smoke/live/c/p2/18-picker.js`.

### F-008 · S4 · compat · Builder, archetypes — three archetypes log core's `flags.exportSource` deprecation
- Core and client: v14, GC (the same as a player would get)
- Steps: 1. As the GC, run the New Agent builder (`game.system.api.openBuilder()`). 2. "Start from an archetype":
  Impossible Operative (or Digital Ghost, or Jungle Commando). 3. Name it; Finish.
- Expected: no console warnings.
- Got: 3 warnings each time: "You are accessing SpycraftItem#flags#exportSource, which has been migrated to
  SpycraftItem#_stats#exportSource. Deprecated since Version 13 … removed in Version 15", raised from core's
  `DocumentStatsField._migrateData` while cleaning an item's data. The other 11 archetypes log nothing. Seen twice (once
  in a run of all 14, once each alone).
- Evidence: `.smoke/live/s/p2-create/out/*-03.json`, `*-06.json`, `*-13.json`; `.smoke/live/c/p2/arch/`.
- Suspect: a `SpycraftItem` document, not its plain data, is passed where item data is cleaned (core then reads the
  deprecated `flags.exportSource` getter on it). All three archetypes take a motorcycle as the personal vehicle
  (`module/archetypes/impossible-operative.js:32`, `digital-ghost.js:31`, `jungle-commando.js:31`), which no other does
  first; not traced further. When a player builds one through the New Agent macro, the warnings show on the GC's console,
  since the GC's client makes the agent (seen in phase 3).

### F-009 · S3 · bug · Archetypes — 6 of 14 finish with steps open; one starts with a warning
- Core and client: v14, GC
- Steps: 1. New Agent builder; "Start from an archetype": each of the 14. 2. Name it. 3. Read the steps' marks; Finish.
- Expected: the Concept step says "Pick a ready-made concept and every step is filled in for you"; the plan expects every
  step ticked and no warnings.
- Got (twice, the same):
  - Impossible Operative and Wheelman Courier: "1 attribute point(s) are left unspent". Their spreads
    (`module/archetypes/impossible-operative.js`, `wheelman-courier.js`) spend 35 of 36 points, and the last point can buy
    nothing (each 12→13 costs 2, Table 1.1, p17), so the builder asks about a point no one could have spent.
  - Deep Cover Agent: "1 Possession pick(s) are unused".
  - Wheelman Courier (1), Surveillance Expert (4), Jungle Commando (1), Crusading Analyst (2): "personal Common Item(s)
    are unnamed": the archetype lists fewer than the agent's Wisdom.
  - Crusading Analyst: "A Contacts feat's contact isn't on the Dossier yet: Government Contacts." It stays on the
    finished agent as a sheet warning, so the archetype hands the player a warning on day one.
  Each of those Finish presses asks "Finish the agent with these left as they are?".
- Evidence: `.smoke/live/s/p2-create/out/*-60-archetypes.json` and `*-01.json`…`*-14.json`; `.smoke/live/c/p2/60-archetypes.js`.

### F-010 · S2 · rules · Builder, Level 0 — a Level 0 agent with a home region can't be finished
- Core and client: v14, player (New Agent macro); world setting "Starting Career Level" 0
- Steps: 1. GC sets the world's Starting Career Level to 0. 2. Player opens New Agent; the Concept step shows "Level 0
  (initial training)", locked (right). 3. Name, Home region Oceania, Talent Burly, Specialty Researcher; tick its Science
  focus, add its contact, take Attention to Detail. 4. Skills step.
- Expected: at Level 0 an agent has its origin and nothing a class or Career Level 1 gives (p29); the homeland Cultures
  focus is part of the Level 1 focuses (p100), so it can't be owed yet.
- Got: Skills step: "Your home region needs a Cultures focus of its own: your Level 1 Cultures focus must be your homeland
  (p100)." blocks Finish. Ticking the homeland's Cultures box trades it for "More focuses and fortes are taken than
  earned." The only way through is to set the home region back to "Not chosen". Seen with Clever/Researcher/Southern
  Africa and Burly/Researcher/Oceania.
- Evidence: `.smoke/live/s/p2-create/out/*-73-level0-focus.json`, `*-83-level0-repro.json`; `.smoke/live/c/p2/83-level0-repro.js`.
- Related, not a bug: a Specialty whose bonus feat is "of your choice (you must meet its prerequisites)" in a tree where
  every feat needs ranks can't be finished at Level 0: Hunter's Terrain feat (all 16 need 3 ranks or more). The book gives
  Level 0 the Specialty's feat (p29) and no skill points, so this is the rules as written; only the GC's "finish anyway"
  gets past it.

### F-011 · S2 · bug · Career, Level 0 → 1 — a bare "Gain level" with no level window and no warnings
- Core and client: v14, player
- Steps: 1. A Level 0 agent (F-010's way round) with 1,000 XP. 2. Sheet, Career tab: no "Level up"; it says "Classes: Drag
  a class here, then gain a level in it." 3. Drag Scientist (or Scout) from the Classes compendium onto the tab. 4. Press
  the class's "Gain level".
- Expected: Career Level 1 brings the class's skill points ×4, the 4 Level 1 focuses plus the Int modifier's, the
  homeland Cultures focus, the class's weapon proficiencies, the Level 1 feat and the vitality (p29, p30, p100); each is
  a choice, so the level window (the builder's level mode) should take the agent through them, as it does from Level 1
  on. The plan's C-07 expects exactly that.
- Got: Career Level 1 is written at once (vitality 6 → 8; the Level 0 vitality replaced, right per p30). Nothing opens.
  The agent is left with 48 skill points unspent (Scientist, Int +3), 2 weapon proficiencies, 2 feats and 8 free focuses
  unchosen, and `system.warnings` is empty, so nothing on the sheet says so. "Level up to 2" then appears for the next
  level. Seen twice (Mira Okafor, Scientist: 48 points; Zero Two, Scout: 12 points, 5 proficiencies, 1 feat).
- Evidence: `.smoke/live/s/p2-create/shots/c07-career.png`, `c07-after-gain.png`; `out/*-79-gain-level.json`,
  `*-80-after-gain.json`, `*-83-level0-repro.json`.
- Suspect: `templates/actor/agent/modern/career.hbs:24–31,112`: "Level up stands only beside Career Levels; before the
  first, a class's Gain a level takes it", and Gain level adds a level directly.

### F-012 · S3 · bug · Sheets — changing "Agent Sheet" reopens every agent sheet closed earlier, with errors
- Core and client: v14, GC (any client: it's a client setting)
- Steps: 1. In one session open and close several agents' sheets (the builder opens each finished agent's sheet, so
  building a few is enough). 2. Open one agent's sheet. 3. Configure Settings: "Agent Sheet" Modern → Classic.
- Expected: the open sheet redraws in the other look; nothing else opens; no errors.
- Got: 14 (in a second run 23) agent sheets open at once, stacked over the canvas (FPS fell to 8 in the screenshot), some
  Modern and some Classic, and the page throws "TypeError: Cannot read properties of null (reading 'offsetWidth') at
  …AgentSheet._updatePosition (foundry.mjs) at …_updatePosition (module/sheets/actor-sheets.js:583)" 5–9 times; while
  flipping it several times over 14 premades it threw 246 times. With no sheet open, flipping the setting throws
  nothing and opens nothing. Opening, closing, switching tabs and updating an agent with no flip throws nothing.
- Evidence: `.smoke/live/s/p2-create/shots/c09-flip.png`; `out/*-98c.json`, `*-98d.json`, `*-93-premades.json`;
  `.smoke/live/c/p2/98d.js`.
- Suspect: `applyAgentSheetStyle` (`module/sheets/agent-sheet-style.js:70–76`) takes "open" sheets from
  `foundry.applications.instances` with no `rendered` check, then closes each and renders the new sheet with `force`, so
  instances still registered but closed come back too.

### F-013 · S4 · text · Level window, Level 20 — the Review ends "The next level needs — XP."
- Core and client: v14, player
- Steps: 1. Take an agent to Career Level 19. 2. Level up; go to the Review step of the Level 20 window.
- Expected: at 20 there is no next level (Table 1.3, p29); `languages/en.json` already holds "Career Level 20 is the
  highest." (its `maxLevel` key).
- Got: the Before/After table ends "The next level needs — XP." Afterwards the sheet hides Level up altogether
  (`module/sheets/AgentSheet.js:1760`), which is fine, so the max-level words never show anywhere.
- Evidence: `.smoke/live/s/p3-levels/b1-16-20.txt` (Level 20's "review").

### F-014 · S3 · rules · Level window, vitality — a player may type the level's vitality instead of rolling
- Core and client: v14, player
- Steps: 1. Level up; Class step. 2. Next to "Roll d8", type 8 into "Vitality this level".
- Expected: each level after the first rolls the class's vitality die (p61); if typing is meant for players rolling real
  dice, the GC should see what was entered.
- Got: the field is an ordinary number input (`system.advancement.N.vitality`, min 0, max the die's top face): 8 is kept
  (99 is cut to 8), nothing marks it as typed, and no roll card is posted. The Roll button's card is the only record a
  roll was made.
- Evidence: `.smoke/live/s/p3-levels/out/*-21-vit-field.json`; `.smoke/live/c/p3/21-vit-field.js`.

### F-016 · S4 · ux · Mission Ledger — an agent made while it's open isn't listed
- Core and client: v14, GC
- Steps: 1. Game Control, Mission page, "Mission ledger". 2. With it open, a player finishes a new agent (or the GC
  creates one). 3. Look at the Rewards table.
- Expected: the new agent appears, ready for XP and rewards.
- Got: the table keeps its old rows (5 before, 5 after; "Ledger Newcomer" missing) until the window is redrawn by
  something else or closed and reopened. A GC paying out right after a new player joins would leave them out without
  noticing.
- Evidence: `.smoke/live/s/p3-levels/out/*-61-ledger-who.json`, `*-63-ledger-stale.json`; `.smoke/live/c/p3/63-ledger-stale.js`.

### F-017 · S3 · bug · Career, Undo this level — the level's class ability choice stays
- Core and client: v14, player
- Steps: 1. An agent at Career Level 20 whose 20th level was Wheelman 5 (its Crash Course chose "A Chase feat", the
  second time: Wheelman 3 had chosen once). 2. Career tab, "Undo this level", Yes.
- Expected: the dialog says "Feats, focuses, proficiencies and Interests it gave stay on the sheet: remove the ones the
  warnings name." At Wheelman 4 only one Crash Course has been gained, so one pick is due, the feat allowance drops by
  one, and a warning names the feat now over.
- Got: the Wheelman class keeps both Crash Course picks (`system.picks` length 2), the allowance reads "Crash Course 1/2"
  and feats 15/15 at Level 19 as at 20, and no warning names a feat. Taking Level 20 again doesn't ask the Crash Course
  choice (it's already there). The derived numbers do come back exactly (vitality, saves, Defense, Initiative, ranks,
  Wealth flagged). Seen on two undos.
- Evidence: `.smoke/live/s/p3-levels/out/*-70-undo.json`, `*-71-undo-feats.json`, `*-73-undo-again.json`;
  `.smoke/live/c/p3/73-undo-again.js`.

### F-018 · S4 · bug · Test macros — the Level 5 test agents all start with warnings
- Core and client: v14, GC
- Steps: 1. Run the "(TEST ONLY) Level 5 Agents" macro (as `tests/foundry/test-macros.smoke.js` runs it).
- Expected: twelve ready Level 5 agents a GC can hand to testers; the macros ship in every release (`CLAUDE.md`).
- Got: "Built 12 of 12 Level 5 agents", but every one has warnings on its sheet: all 12 "More mission picks are spent
  than the N the classes and Charisma allow." with "The mission's gear restrictions take 1 picks (Table 7.8)"; and,
  varying by agent, open class ability choices (Networks, Ph.D., Versatility ×4, Fight On, Crash Course), "A class
  ability's feat isn't taken yet: Flawless Identity / Daredevil", an origin focus not ticked. McGunz is also
  "Overencumbered!" with more weapon proficiencies than allowed (his arsenal is the point of him). The macro also logs
  F-008's deprecation 15 times.
- Evidence: `.smoke/live/s/p4-sheets/out/*-00-stage.json`.

### F-019 · S2 · rules · Career tab — a player can re-roll a past level's vitality at will
- Core and client: v14, player (owner), sheet not in edit mode
- Steps: 1. Open your Level 5 agent's sheet, Career tab. 2. In the Career Levels table, press the die button ("Roll
  d10") on Level 2's row. 3. Press it again.
- Expected: each level's vitality is rolled once, when it's gained (p61); changing it afterwards is the GC's call.
- Got: every press re-rolls that level's vitality and writes it at once, with no question and no limit: Jasmine Grant's
  Level 2 went 4 → 1 → 1 → 10 (maximum vitality 30 → 36), Pavel Castillo's 6 → 10 (43 → 47). Each press posts a public
  card ("Vitality for Explorer, Career Level 2": 10), so the GC can see it happen but not stop it; a player can roll
  until they like the result.
- Evidence: `.smoke/live/s/p4-sheets/out/*-12-revit.json`, `*-13-revit2.json`; `.smoke/live/c/p4/13-revit2.js`.

### F-020 · S4 · ux · Agent file, Career tab — at 720 px Level up covers the XP figures
- Core and client: v14, player; Modern agent sheet, both looks
- Steps: 1. An agent short of the next level's XP. 2. Career tab. 3. Narrow the sheet to 720 px (the rail becomes a strip).
- Expected: the band's parts stand apart and the greyed button's words can still be read.
- Got: the "Level up to 6" button sits over the end of "20,000 / 35,000" (the "35,000" runs under it), in paper and
  terminal alike. Disabled, its words are light blue on light blue (paper) or green on green (terminal), hard to read
  at any width.
- Evidence: `.smoke/live/s/p4-sheets/shots/s-career-paper-720.png`, `s-career-terminal-720.png`, `s-career-paper.png`.

### F-021 · S3 · rules · Agent file rail — the vitality meter goes below 0 and applies nothing
- Core and client: v14, player (owner)
- Steps: 1. Agent at 36/36 vitality. 2. Rail, Vitality: type "-40" and leave the field (or "=-3", or "=0").
- Expected: vitality stops at 0; at 0 the agent is fatigued; once no vitality is left, damage goes to wound points
  (p333). The plan's meter syntax ("+5", "-7", "=-3") is otherwise accepted, and "-7"/"+5"/"=20" work.
- Got: "-40" leaves vitality at -4/36 (damage 40), "=-3" at -3/36; wounds stay 10/10; no status or condition effect is
  added at 0 or below (`system.conditionEffects` all 0). Healing from there works. Seen twice. (Whether a damage card's
  Apply does better is phase 5's.)
- Evidence: `.smoke/live/s/p4-sheets/out/*-21-rail.json`, `*-22-meter-over.json`, `*-24-meter-zero2.json`;
  `shots/s01-meter-negative.png`.

### F-022 · S3 · bug · Weapons — off the map a dropped weapon can't be picked up, yet it attacks
- Core and client: v14, player (owner); the agent has no token on any scene
- Steps: 1. Agent file, Field tab: draw a weapon (its ready button), then "Drop" it. Its button now reads "On the
  ground: pick it up (half action)". 2. Press that: "Picking up the …: it must lie in the character's square." 3. Press
  the weapon's Attack, Roll.
- Expected: one rule or the other: a weapon on the ground is picked up before it's used, and off the map (no square)
  either the pick-up is allowed or the attack is refused too.
- Got: the attack dialog says "This weapon isn't in hand: drawing it first takes its own action", the pick-up note
  appears again, and the attack rolls anyway, spends a shot (6 → 5) and leaves the weapon "drawn". So the only way to
  get a dropped weapon back off the map is to attack with it; the Field tab's own pick-up never works. The row also
  shows "/6 shots" with the count missing while it lies on the ground. Seen with Jasmine Grant's and Pavel
  Castillo's Rugers.
- Evidence: `.smoke/live/s/p4-sheets/out/*-41-dropped.json`, `*-42-dropped-attack.json`, `*-43-drop-repro.json`;
  `.smoke/live/c/p4/43-drop-repro.js`.

### F-023 · S3 · bug · Agent file — Limited ownership shows the whole file
- Core and client: v14, player who doesn't own the agent
- Steps: 1. GC sets Jasmine Grant's default ownership to Limited. 2. Jordan (not an owner) opens her from the Actors
  directory.
- Expected: Foundry's Limited level shows a limited view (name, picture, what the owner chooses to show); the full
  record is Observer's.
- Got: the full Modern agent file: vitality and wounds, Defense, Initiative, saves, action dice held, every attack with
  its bonus, every skill, the 12 pins, the Special Actions and the "2 things to fix · 1 note" warnings banner. It's
  identical to what Observer shows. Nothing can be rolled, edited or pinned at either level (right), and no error.
- Evidence: `.smoke/live/s/p4-sheets/shots/s09-nonowner-1.png` (Limited), `s09-nonowner-2.png` (Observer);
  `out/*-51-nonowner.json`.

### F-024 · S2 · bug · NPC file — Limited ownership shows a player the NPC's whole stat block
- Core and client: v14, player
- Steps: 1. GC sets the Hitman NPC's default ownership to Limited (a usual way to let players see an NPC's picture and
  name). 2. A player opens it from the Actors directory.
- Expected: Limited shows a limited view; the NPC's numbers are the GC's (the system even has a setting for how much
  of an NPC's health players see, phase 5).
- Got: the full Modern NPC file: vitality 27/27 and wounds 17/17, Defense 17, Initiative +7, saves, Melee +6 / Ranged
  +10, the GC die, every attribute and skill bonus, attacks, "Special NPC · Built at TL 6 · XP reward 75". Identical at
  Observer. Nothing can be rolled or changed (right), no error.
- Evidence: `.smoke/live/s/p4-sheets/shots/s11-npc-player-1.png`; `out/*-71-npc-player.json`.
- Related: F-023 (the same for agents).

### F-025 · S4 · text · Check dialog and card — an unnamed −4, and "Takes 1 minutes"
- Core and client: v14, player
- Steps: 1. With a one-handed weapon drawn, open Medicine (First Aid) from the agent file. 2. Read the dialog's read-out.
  3. Roll; read the card.
- Expected: every modifier line names its source; the read-out's parts add up to its total.
- Got: the dialog ticks "Using only one hand" under Advanced by default (fine) but its read-out reads "Roll 1d20 + 8 ·
  Ranks +8 · Attribute +1 · Origin +2 · Kit +1": the listed parts make 12, the −4 isn't shown. The card's header says
  "One hand only (Hands-On): −4" but its modifier list calls it "Other −4". Separately, cards say "Takes 1 minutes",
  "Takes 1 half actions", "Takes 1 free actions", "Takes 1 full actions" (plural with 1). Everything else in 23 skills'
  cards added up exactly (total = die + named modifiers).
- Evidence: `.smoke/live/s/p4-sheets/out/*-80-check-look.json`, `*-82-medcard.json`, `*-83-all-skills.json`.

### F-026 · S3 · bug · Initiative — a player's sheet button can add the agent to the fight twice
- Core and client: v14, player (owner), combat created, not started
- Steps: 1. The agent is in the combat with no Initiative. 2. On the agent file's rail, press "Initiative".
- Expected: one Initiative check, one card, the tracker showing its total.
- Got (the fight's scene viewed by the GC but not activated, so the players' pages are elsewhere): a second, tokenless
  combatant for the agent ("Sofia Esposito" beside her token's "Ember"; "Priya Delacroix" beside "Copperhead") and two
  cards 17 ms apart, both "Initiative check", same speaker and author, different dice: Ember 14 + 8 = 22 then
  19 + 8 = 27; Copperhead 9 + 6 = 15 then 11 + 6 = 17. The turn order then held the agent twice (Sofia Esposito 27
  and Ember 22), so she would act twice a round. The same press by the GC (on Driftwood's sheet), a player's press on
  the tracker row's die, and the player's sheet press once the scene was activated (one card, 9 combatants stay 9) are
  all fine.
- Evidence: `.smoke/live/s/p5-combat/out/*-03-init-sam.json`, `*-04-init-jordan.json`, `*-05-initcards.json`,
  `*-06-init-gc.json`, `*-07b.json`.
- Suspect: the sheet calls `actor.rollInitiative({ createCombatants: true })` (`module/sheets/AgentSheet.js:1660`): on a
  client whose viewed scene holds none of the actor's tokens, core makes a new tokenless combatant and rolls both.

### F-027 · S1 · bug · Agent tokens — no vision and Hostile by default, so players see a black map
- Core and client: v14, players; any agent, from the builder (B1's prototype token) or the test macro
- Steps: 1. A new scene (v14 makes it with token vision on). 2. Place the players' agents and activate the scene.
  3. Look from a player's page.
- Expected: a player sees through their agent's token; agents are the players' side.
- Got: every agent's prototype token has `sight.enabled: false` and `disposition: -1` (Hostile); only `actorLink` is set.
  The players' canvas is black (not even their own token is visible), and both get "There is no Token in this Scene
  which gives you visibility of the area." Core gives these defaults only to its own "character" type, which "agent"
  isn't, so a GC has to turn vision on and set Friendly on every agent by hand before the first scene works. For the
  rest of phase 5 the three agents' tokens were set to vision on and Friendly by hand.
- Evidence: `.smoke/live/s/p5-combat/shots/f01-sam-view.png`; `out/*-10-vision.json`; `.smoke/live/builds/B1-snoop.json`
  (`prototypeToken`).
### F-028 · S1 · bug · Damage, cover — the selected attacker becomes the cover and takes its own shot
- Core and client: v14, GC; a fight on a scene with walls
- Steps: 1. Select an NPC's token (as the GC does to act with it: here Thug 1, a standard NPC). 2. Target an agent
  behind a solid wall from it (total cover, p347). 3. Attack: the card says the cover takes the hit. 4. "Roll damage",
  then "Through the cover to Ember".
- Expected: the wall (scenery) makes its Damage save against the hit, and whatever gets through reaches the target
  (p347). Personal cover such as a hostage is someone between the shooter and the target, never the shooter.
- Got: two cards. "Hitting the cover … 6 damage stopped (26 against DC 13)": the wall stopped it all. And "Thug 1 is
  hurt — Shielding Sofia Esposito +6: Damage save 12 against DC 13, 1 failed … Now Dead": the shooter took the
  damage as the target's shield and died. The first time it was the Hitman (special NPC), selected while the GC looked
  at the targeting read-out: 27 → 20 vitality, and the damage card then reads "Applied to Sofia Esposito", who took
  nothing. Seen twice.
- Evidence: `.smoke/live/s/p5-combat/out/*-21-gc-through.json`, `*-22-hitman-hp.json`, `*-23-thug-repro.json`;
  `.smoke/live/c/p5/23-thug-repro.js`.
- Suspect: `applyThroughCover` (`module/chat/damage-card.js:422`) takes any controlled token other than the target as the
  shield ("A selected token is the cover instead, such as a hostage"), with no check that it isn't the attacker, and
  uses it even when the cover is scenery only.

### F-029 · S3 · text · Attack card — against total cover it says "Hit" and "Missed" at once
- Core and client: v14, GC
- Steps: 1. The Hitman (Glock) attacks Ember, who stands behind a solid wall (total cover, +8), with a 15.
- Expected: p347: against total cover the attack must get through the cover before it can hit; the card should say
  that.
- Got: "Hit (Defense 19) Hit (it beat the target's Defense) Missed only because of cover: the cover takes the hit". The
  22 beat Defense 19, which already counts the cover's +8 (11 flat-footed + 8), so "missed only because of cover"
  reads as false; what happens is total cover's own rule. The damage card's "Through total cover" is right.
- Evidence: `.smoke/live/s/p5-combat/out/*-15-hitman-attack.json`, `*-16-card.json`, `*-19-readout.json`.
### F-030 · S4 · ux · Turn panel — not reopened after a reload mid-turn
- Core and client: v14, player; real defaults ("Turn panel opens" on)
- Steps: 1. On the player's turn the panel opens by itself ("Copperhead: your turn."). 2. Take a stance (Crouch).
  3. Reload the page (F5) while it's still that turn.
- Expected: the windows the turn had open come back (the plan's F-05).
- Got: the combat window pops out again and the turn, Initiative and the Crouched stance are intact, but the turn panel
  stays closed. It can be reopened by hand (the agent file's "Turn panel" button, or the tracker row's Fluid
  Initiative button), which a player may not know.
- Evidence: `.smoke/live/s/p5-combat/out/*-35-jordan-act.json`, `*-36-jordan-reload.json`, `*-37-panel-route.json`.