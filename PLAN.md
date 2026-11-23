# PLAN: the sixth gap audit (2026-11-21), milestones M137–M147

Written for a fresh Opus 5.5 session that builds one milestone. Everything needed is in this file and the files it
names. You don't need the audit's reports.

## 1. Goal and constraints

**Goal.** Make the system play the rulebook mechanics the audit found missing, wrong or only printed on a card. Ten
auditors read PDF p13–470 and the Strategy cards (p478–493) against the code and packs on 2026-11-20/21.

**What the audit found.**

- Tables and numbers are sound. Every class table, Tables 2.x, 5.x, 6.1–6.21, 7.1–7.15, all 137 Strategy rows, all 60
  campaign qualities, 26 sample NPCs and about 330 gear rows were compared; the few that disagree are in M137.
- About 115 gaps are left, nearly all small (S). They fall into four kinds:
  - **Missing:** nothing plays the rule.
  - **Wrong:** a number, condition or reach disagrees with the page.
  - **Printed, not applied:** a card or a `kind: "note"` rule says it and nothing happens.
  - **Deferred, now buildable:** an earlier milestone left it to the GC, and the system now has the state to play it.
- `kind: "note"` rules left in the packs: base classes 3, expert classes 8, specialties 4, feats 14, gear 46, gadgets
  102, weapons 80, upgrades 56, armor 23, vehicles 0. Most sit beside play that is already built (every gadget
  Mechanism is keyed in `module/rules/gadgets.js`; most weapon and armor notes sit beside a working effect on the same
  item). The ones that are real gaps are items below.

**Hard rules** (from `CLAUDE.md`, `docs/LEGAL.md`; read both first).

- Never commit the rulebook, anything in `.extract/`, or the book's sentences. State rules in your own words. Don't
  weaken `tests/legal/no-book-leaks.test.js`.
- Product Identity stays out: the setting's organizations, characters, story text, art.
- Page numbers are PDF pages. `.extract/pages/NNN.txt` is named by PDF page; don't add the offset again. Page 109 is
  scrambled there; use `.extract/layout/109.txt`.
- **The page wins.** Each item states the rule so you know what to look for. Open the page and check every number
  before you encode it. If the page disagrees with this plan, follow the page and say so in the write-up.
- Rules as written: when the book restricts something the system allowed, enforce the book.
- Say "GC", never "GM", in strings and docs. Code identifiers keep `gm`.
- Commit or push only when Alex asks. Don't tag a release.

**Non-goals.**

- Anything listed under "Set aside as the GC's" in section 6. These are judgement calls with no number.
- The rename, release work and "Before going public".
- New UI looks. Use the Classic pieces (`docs/design/classic-style.md`) or the ops look (`docs/design/ops-style.md`)
  as the window you're in already does.
- Refactors outside the item you're building.

**Confidence labels.** "Verified": the auditor read the code that proves the gap. "Likely": read from the code, one
path not traced. "Check first": confirm the gap is real before building; if it isn't, say so and skip it.

**Line numbers are hints** from 2026-11-21. Grep for the named function.

## 2. Architecture and file map

No new subsystems. Every item extends an existing one and follows the patterns below.

| Layer | Where | Rule |
|---|---|---|
| Pure rules | `module/rules/*.js` | No Foundry globals. Cite the page in a comment. A test in `tests/rules/` that cites the page. |
| Foundry side | `module/actions/*.js`, `module/chat/`, `module/apps/`, `module/sheets/` | Calls the pure rule. |
| Data models | `module/data-models/` | Store what's entered by hand; derive the rest. A new stored field needs a default so old documents load. |
| Strings | `languages/en.json` | Every UI string, under `spycraft.*`. Key names in this plan are suggestions; match the neighbours. |
| System id | `module/system-id.js` | Never write the id literal elsewhere. |
| Feat/class rules | `packs/src/feats`, `packs/src/classes` | `system.rules` is hand-written JSON; edit it directly. Keep a rule's `id` when converting it, and bump the item's `rulesVersion`. |
| Gear data | `packs/src/gear`, `weapons`, `armor`, `upgrades`, `gadgets`, `vehicles` | Parsed columns change in `scripts/parse/gear.js` + `npm run parse`. Hand-written rules survive through `GEAR_RULE_FIELDS` in `scripts/parse.js`. |

**Patterns named in the items** (grep them before writing new code):

- Card results: `registerResult(key, …)`; card notes: `registerCardNotes`; reading a dialog pick back off a card:
  `cardReading(state, key)`.
- Money: `recordCash(actor, amount, reason)` and `hasCash` (`module/actions/cash.js`); a situation's `commit` step
  (`module/actions/building.js`) refuses before the roll.
- Game clock: `onClockTick` (`module/actions/scene.js`); advancing it through the GC's client as Forage does
  (`module/actions/class-dice.js`, near `:184`).
- Check time: `module/rules/check-time.js` (`checkTimeFree`, `timeScale`).
- Rest: `registerRestPart` (`module/actions/rest.js`; copy the needs part in `module/actions/needs.js`).
- Map: `inSight`, `readsMap(kind)`, `sceneWeather`, `moveSurfaces` (`module/actions/map-reading.js`);
  `perceivesActor`.
- Statuses that aren't conditions: `notCondition: true` (`module/rules/conditions.js`, the Cheap Shot statuses).
- Action rules need a handler or an entry in `COUNTERS` (`tests/rules/packs/action-rules.test.js`).
- Bonus dice held apart: `giveRollerDice(actor, n, { lasts, source })` (`module/actions/action-dice.js`).
- Exposure waiting for the GC: `flagInfraction` (`module/actions/exposure-flags.js`).

**Milestones and the files they share.** Build M137 first. The rest are independent. If several agents build at once,
give each its own milestone, never two that share a file in this table, and re-read `languages/en.json`, the CSS and
any shared test just before editing them.

| Milestone | Main files | Shares with |
|---|---|---|
| M137 Fixes against the book | many, small | build alone, first |
| M138 Feats and class abilities | `module/rules/agent.js`, `check-time.js`, `group-checks.js`, `module/chat/check-card.js`, `module/actions/class-dice.js`, `workbench.js`, `packs/src/feats`, `packs/src/classes` | M139 (`agent.js`) |
| M139 Subplots and Interests | `module/rules/subplots.js`, `module/data-models/dossier.js`, `module/actions/subplot-play.js`, `dossier.js`, `mission-steps.js` | M138 (`agent.js`) |
| M140 What things cost | `module/actions/check.js`, `repair.js`, `check-dcs.js`, `cash.js`, `battery.js`, `vehicles.js`, `module/rules/vehicle-upgrades.js` | M141 (`repair.js`, `check.js`), M145 (`battery.js`) |
| M141 Skill-check side rules | `module/rules/falsify.js`, `athletics.js`, `check-tags.js`, `detection.js`, `concentration.js`, `initiative.js`, `module/actions/falsify.js`, `body-checks.js`, `repair.js` | M140 |
| M142 Combat, injuries and conditions | `module/rules/healing.js`, `condition-play.js`, `movement.js`, `combat.js`, `module/actions/rest.js`, `mission.js`, `combat-actions.js`, `exertion.js`, `hazards.js`, `attack/` | M144 (`mission.js`, `hazards.js`) |
| M143 Conflicts and organizations | `module/rules/conflicts.js`, `intel.js`, `organizations.js`, `module/actions/conflict/`, `gear.js` (Request dialog) | — |
| M144 GC events and NPCs | `module/rules/events.js`, `npc-qualities.js`, `module/actions/events.js`, `disposition.js`, `npc-play.js`, `scene.js` | M142 |
| M145 Gear in the packs | `module/rules/gear-rules.js`, `gear.js`, `module/actions/gear-arrivals.js`, `packs/src/gear`, `weapons` | M140, M146 (`gear.js`, `gear-rules.js`) |
| M146 Weapons, armor and vehicles in the packs | `module/rules/ammo.js`, `gear.js`, `vehicle-qualities.js`, `vehicles.js`, `security.js`, `weapon-handling.js`, `module/actions/hang-time.js`, `area.js`, `vehicles.js`, `packs/src/weapons`, `armor`, `upgrades` | M145, M142 (`hazards.js`, `attack/`) |
| M147 Class abilities left as counters | `module/actions/class-extras.js`, `class-options.js`, `identities.js` | needs Alex's yes (Q1) |

## 3. How to work a milestone

1. Read `CLAUDE.md`, `docs/LEGAL.md`, `docs/testing.md`, this file's sections 1–3 and your milestone.
   `docs/plans/m105-m126.md` shows the last audit's briefs and how they were written up.
2. For each item: open the page, confirm the gap in the code, build the pure rule with its test, then the Foundry
   side, then a smoke test.
3. Pack data:
   - after changing a class or feat: `npm run cross-class`, `npm run premades` (`-- --check` only reports),
     `npm run parse -- --only npcs`;
   - `npm run pack` runs with Foundry closed;
   - say in the write-up how each count of notes or counters changed.
4. Markup or CSS changed: `npm run smoke -- --batch layout`, add the new window, card or row to
   `tests/foundry/layout.smoke.js`, fix every finding, and run the `text-centring` skill at 1×, 1.25× and 1.5× on any
   new chip, button or icon row. Never raise the limits.
5. Smoke tests in this repo: wait on flags as well as statuses; create documents with the harness's `createInOrder`;
   call `releaseTargets()` rather than clearing targets by hand; `tokensDrawn()` before `setTarget`; wrap the click and
   its `waitFor` inside `withDice`. Smoke runs serialize on `Z:\tmp\spycraft-smoke-lock`. Known flaky tests pass when
   re-run alone; re-run an unrelated failure alone before blaming your change.
6. When the milestone is built:
   - write its ROADMAP entry in the built style (what it does, judgement calls, "Left to the GC", test counts), as
     M126 does;
   - add its design notes to `docs/design/architecture.md` and take the item off any "Still left to the GC" list there;
   - fix any summary in `docs/rules/` it changes;
   - remove or reword a pack note the build makes untrue.
7. Report honestly: an item you skipped, a test that fails, a check you didn't run.

**Before the first milestone** (whoever orchestrates): copy sections 4–6 of this file to
`docs/plans/m137-m147.md`, and add a "Planned: the late November 2026 gap audit" section to `docs/ROADMAP.md` listing
M137–M147 with one line each, as the "mid-November" section does for M105–M126. Update the milestone range in
`CLAUDE.md` as each is built.

## 4. Verification

After every item:

```sh
npm test
npm run lint
```

After every milestone:

```sh
npm test
npm run lint
npm run build
npm run smoke -- --batch <each batch you touched or added>
npm run smoke -- --batch layout        # if any markup or CSS changed
npm run overlap                        # if any description or note text changed
npm run premades -- --check            # if a class or feat changed
npm run cross-class -- --check         # if a class changed
```

Before calling the whole audit built: `npm run smoke:all`, and compare failures with the known flaky list in
`docs/testing.md`.

**Acceptance for a milestone:** every item is built or reported skipped with the reason; each built item has a unit
test that cites its page and a smoke test that plays it; `npm test`, `npm run lint` and `npm run build` pass; the
milestone's smoke batches pass (or the failures are shown to fail the same way without the change); the ROADMAP and
architecture entries are written.

## 5. The milestones

Each item gives **Book** (PDF pages), **Rule** (in our words), **Now**, **Build**, **Test**, and size with confidence.
Size: S under half a day, M about a day, L more.

---

### M137: Fixes against the book

Numbers and conditions that disagree with the page. All small. Build this first.

1. **Sniper abilities skip one-handed hurled weapons.** S; Verified.
   - **Book:** p82.
   - **Rule:** Surprise Shot (threat range +1, +2 at Level 7, against a flat-footed target), Ranged Sneak Attack's
     dice (1 braced, 3 at Level 8), One Shot (error range −2, minimum 0) and Magic Touch (attack +1, +2 at Level 9)
     apply to a 2-handed firearm or any hurled weapon.
   - **Now:** `packs/src/classes/sniper.json`, rule ids `threat`, `dice`, `more`, `oneShot`, `attack`, use
     `"when":{"weapon":{"ranged":true,"hands":2}}`. `weaponMatches` (`module/rules/feat-conditions.js:65`) needs
     `hands === 2`, so 19 of the 30 hurled weapons fail and a 2-handed explosive passes.
   - **Build:** change the five conditions to `{"any":[{"kind":"firearm","hands":2},{"kind":"hurled"}]}`, as Eagle Eye
     and Tunnel Vision in the same file already do. Keep `braced` and `targetStatus`.
   - **Test:** `tests/rules/feats/` beside `m73-endurance.test.js`: a 1-handed hurled weapon gets all four; a 2-handed
     explosive gets none. Smoke: a Sniper's thrown knife at a flat-footed target.

2. **Four feats' dodge bonuses are plain Defense bonuses.** S; Verified.
   - **Book:** p174 Combat Expertise (dodge up to +6), p180 Dueling Supremacy (+2), p196 Equilibrium Basics (dodge =
     Covert feats, in Total Defense) and Equilibrium Supremacy (half the Covert feats, rounded up, Fighting
     Defensively).
   - **Rule:** dodge bonuses are lost when vulnerable, ignored by lasers and gatling Autofire, halved by flechette
     and Circling/Shifting Stance, and doubled by Turning Punch.
   - **Now:** all four are `roll: "derived", target: "defense"`; `fromRules("defense")` goes into `origin` in
     `defenseParts` (`module/rules/agent.js:913`). The `dodge` part comes only from `conditions.dodge`
     (`module/rules/character.js:63`) and the round-dodge actions (`module/rules/stance-moves.js:113`).
     `attackDefense` (`module/rules/combat.js:1061`) never touches them.
   - **Build:** a derived target `dodge` (list it in `module/rules/rule-problems.js:55`); a `dodge` input to
     `defenseParts`, summed with `conditions.dodge` and zeroed when vulnerable; pass `fromRules("dodge")` at
     `agent.js:913` and `module/rules/npc.js:617`; retarget the four feats. Not the Face!, Bloodstain Resistant and
     Wrestling Basics stay plain (their pages don't say dodge).
   - **Test:** `tests/rules/character.test.js`: vulnerable loses it; `attackDefense` halves and ignores it. Smoke
     `m69-styles`: a Circling Stance attack against a Dueling Supremacy holder.

3. **Stacked damage multipliers multiply, and One-Two doubles rolled bonus dice.** S; Verified.
   - **Book:** p331 (the damage roll and the box on combining multipliers).
   - **Rule:** flat bonuses go on before a multiplier; rolled bonuses (sneak attack dice, any bonus die) after. Two
     or more multipliers add, less 1 for each past the first: ×2 and ×5 is ×6; ×2 and ×2 is ×3. So 1d6 + 2 with one
     sneak die at ×2 is ((1d6 + 2) × 2) + 1d6.
   - **Now:** `damageScale` merges by product (`module/rules/feat-rules.js:193`);
     `module/actions/attack/damage.js:84` multiplies Pummel's 2 by it; One-Two (`marginDamage`,
     `module/rules/combat.js:757`) wraps the finished formula, sneak and feat dice included, as `(text) * 2` at
     `module/actions/attack/damage-roll.js:243`.
   - **Build:** `combineMultipliers(list)` in `module/rules/combat.js`: 1 + Σ(m − 1) over multipliers above 1;
     fractions (Opportunist's ½, blanks) stay separate. Use it at `damage.js:84` and in `damageScale`'s merge. Carry the
     multiplied part and the rolled part apart in the damage data (`plainFormula` already splits sneak off) so
     `marginDamage` doubles only the base and joins the same sum. First list which printed combinations can stack two
     multipliers above 1 (Turning Punch, Trick Shot, Pummel, the superposed-barrel weapons).
   - **Test:** `tests/rules/combat.test.js`: `[2,5]` gives 6; One-Two over a formula with sneak dice gives
     `(base + flat) * 2 + Nd6`; Pummel with a ×2 scale gives ×3. Smoke `m69-styles`: a One-Two hit with 1 sneak die.

4. **Silver Spoon, Pack Rat and Home Sweet Home can pass 10.** S; Verified (cash), Likely (the others).
   - **Book:** p199. Each raises its Wealth statistic by 2, to a most of 10.
   - **Now:** `missionCash(input.wealth.spendingCash + grants.spendingCash)` (`module/rules/agent.js:982`) squares the
     unclamped sum: Spending Cash 9 with Silver Spoon pays $12,100, not $10,000. `possessions` (`agent.js:554`) and the
     Lifestyle prerequisite fact (`agent.js:810`) are unclamped too.
   - **Build:** clamp the three sums to 10 once in `agent.js`, exporting `clampStat` from `module/rules/wealth.js`.
   - **Test:** `tests/rules/agent.test.js`.

5. **Detect Search and Mediation retries reset each scene, not each mission.** S; Verified (Detect Search), Likely
   (Mediation).
   - **Book:** p139, p147. Each retry adds 2 to the error range, and these two reset at the start of each mission.
   - **Now:** both rows carry `retryRules: ["errorGrows"]`; `attemptsAt` (`module/actions/check-fields.js:83`) reads
     this scene's cards only.
   - **Build:** `retryPeriod: "mission"` on the two rows in `module/rules/checks-table.js`; `attemptsAt` reads
     `missionCards` for such a row. Add the value to the table test's enumerations.
   - **Test:** `tests/rules/checks-table.test.js`; smoke `m31`: fail, end the scene, retry, the card shows +2.

6. **Strut's bonus die never expires.** S; Verified.
   - **Book:** p68. The die is lost if unspent when the combat ends.
   - **Now:** `gainReactionDice` (`module/actions/hit-triggers.js:324`) calls `giveRollerDice` with no options, which
     defaults to `lasts = "session"` (`module/actions/action-dice.js:268`).
   - **Build:** pass `{ lasts: rule.lasts ?? "combat", source: rule.name }`; add `"lasts": "combat"` to Strut's rule
     in `packs/src/classes/brawler.json`. Check each other `gainDice` reaction in `packs/src/feats` against its page
     before the default changes it.
   - **Test:** smoke `m65`: the die sits apart and is gone after End Combat.

7. **Three class notes contradict what the system does.** S; Likely.
   - **Now:** the Cleaner's Red Herrings note says the +15 is the GC's to add (M126 built it:
     `module/rules/red-herrings.js`); the Raptor's Cutting Edge note repeats a Caliber V rule the picks code plays
     (`module/rules/gear.js`, `raisedPickUpgrades`); the Raptor's Secret Weapon note stands beside M126's
     `secretWeapon` effect. Containment Basics' and Spirit Basics' feat notes only explain an effect that is played.
   - **Build:** confirm each in the code, then delete or reword the notes.

8. **A blast counts for Undesired Attention only in its own scene.** S; Verified.
   - **Book:** p406. The trigger is an explosion of 20+ damage in public within 1 mile, at any time in the current
     mission.
   - **Now:** `blastTrigger` (`module/rules/events.js:534`) calls `loggedRecently(…, now, 0)`.
   - **Build:** match on the mission epoch (a `loggedThisMission` helper).
   - **Test:** `tests/rules/m125-events.test.js`: two scenes earlier in the same mission triggers; last mission's
     doesn't.

9. **The Thief trigger fires on ordinary Intel Phase picks.** S; Verified.
   - **Book:** p405. It applies when the team, in the previous or current mission and outside the Intel Phase, gains
     an item of Caliber III or more, or one with an actual cost over $50,000.
   - **Now:** `detectTrigger` (`module/actions/events.js:265`) passes `missionGearOfTeam(agents)`, which holds every
     mission pick.
   - **Build:** log a `prizes` entry in the `eventLog` setting (the shape `blasts` uses) when a qualifying item
     arrives outside the Intel Phase through `module/actions/gear-arrivals.js` (field Requests, Reserve picks, the
     Caliber-rise swap); `thiefTrigger` reads this mission's and last mission's entries. Check first whether items
     already record when they arrived.
   - **Test:** `tests/rules/m125-events.test.js`; smoke `m125-events`: an Intel pick gives no trigger, a field Request
     does.

10. **A tornado can never happen.** S; Verified.
    - **Book:** p404, Table 7.3. Halfway through a severe wind, a 1 on the d10 makes a dust storm or a tornado, as
      suits the place.
    - **Now:** severe wind's `worsen` is `[{max: 1, to: "dustStorm"}]` (`module/rules/events.js:220`); tornado has no
      dice cost, so the form never lists it.
    - **Build:** `rollWorsen` asks "Dust storm or tornado" on that result, stored on the card as `state.snow` is.
    - **Test:** `tests/rules/events.test.js`.

11. **NPCs get no Appearance modifier from their Wealth grade.** S; Verified.
    - **Book:** p445, with the Lifestyle table on p218. An NPC's Wealth grade I–X stands in for its Lifestyle, so its
      Appearance modifier is that row's. Wealth "None" gives none.
    - **Now:** `module/rules/npc.js:563` sets `appearance: 0`. Agents apply `lifestyle.appearance` to
      `APPEARANCE_SKILLS` (`module/rules/agent.js:624`, table `module/rules/wealth.js:36`).
    - **Build:** `deriveNpc` reads the row for `grades.wealth` and adds it to those skills; an alternate form uses
      grade I. The check breakdown already has an "appearance" part (`module/rules/checks.js:373`).
    - **Test:** `tests/rules/npc.test.js`; smoke `npc`: a Wealth X NPC's Impress card shows the line.

12. **Pepper spray and the ranged stun gun attack with the wrong training.** S–M; Verified.
    - **Book:** p252, Table 4.30's notes. Pepper spray: Handgun proficiency, Dex, untrained −2. Ranged stun gun in
      melee: Blunt, Dex, untrained −4. Fired: Handgun, Dex, untrained −4, 5-ft. increment, 4 increments at most.
    - **Now:** both are `category: "blunt"` with no rules (`packs/src/weapons/pepper-spray-cal1.json`,
      `stun-gun-ranged-cal2.json`); proficiency comes from the category (`module/data-models/gear.js:747`), and blunt
      is Blunt / Str / −2 (`module/rules/weapons.js:23`).
    - **Build:** an item-scope effect `attackAs: {proficiency, attribute, untrained, maxIncrements}` in `EFFECTS`
      (`module/rules/gear-rules.js`), read where the weapon model sets `proficiency` and where the attack picks the
      attribute and untrained penalty; a melee/fired switch on the stun gun (pattern: the sight switch near
      `gear-rules.js:601`). Check first whether a blunt weapon with a range can make a ranged attack today.
    - **Test:** `tests/rules/weapons.test.js`; weapons smoke.

13. **An EMP Mechanism fires past its 1 use.** S; Verified.
    - **Book:** p230–231, Table 4.10. An EMP can't be used beyond its battery life without a recharge.
    - **Now:** the generic `useCharge` (`module/actions/battery.js:94`) lets a spent battery roll on
      (`spendUse`, `module/rules/battery.js:158`).
    - **Build:** a `noOverrun` flag on the battery, set for the EMP by key in `module/rules/gadgets.js`; `spendUse`
      returns `empty: true` with no roll.
    - **Test:** `tests/rules/battery.test.js`; gadgets smoke: the second Fire is refused until Recharge.

14. **The Thompson M1928 has no ammunition.** S; Verified.
    - **Book:** p260, Table 4.43's note: it comes with one of 20M6, 30M4, 50D3 or 100D1.
    - **Now:** `packs/src/weapons/thompson-m1928-45-acp-cal3.json` has `ammo: "special"`, which `parseAmmo`
      (`module/rules/gear-codes.js:99`) reads as nothing.
    - **Build:** store "20M6 or 30M4 or 50D3 or 100D1" through the parser's table-note handling
      (`scripts/parse/gear.js`), then re-parse.
    - **Test:** a pack test: no firearm's ammo parses to an empty list unless the table prints a dash.

15. **Extraction doesn't end the infiltration.** S; Verified.
    - **Book:** p379. The Predator leaves the organization; the Prey may trigger no events because of it; neither
      win result applies (no covers blown, no bar on trying again, no dice for the Prey).
    - **Now:** `applyAdvantages` (`module/rules/conflicts.js:1587`) pushes a note and ends only on Victory or Halt.
    - **Build:** `extraction` sets `ended = "none"` as Halt does, with a reason of its own so `postEnding`
      (`module/actions/conflict/endings.js`) prints that the infiltrator got out and skips the Prey's ending moves,
      the blown covers and the bar. Check `conflictBar` (`module/rules/intel.js:402`) doesn't fire for "none".
    - **Test:** `tests/rules/conflicts.test.js`; smoke `m123-endings`.

16. **Modifiers that cover every check of a conflict reach only the opposed check.** S; Verified.
    - **Book:** p366 (Table 6.1), p381, p387.
    - **Rule:** (a) the pilot of the vehicle with the highest top MPH gets the Room's bonus (+6/+4/+2/+0) on every
      Maneuver check of the chase, Crises included; (b) each clue a Profile finds gives +2 on every later skill check
      of that manhunt; (c) an infiltrator strung along takes +1 error range, cumulative, on every skill check of the
      infiltration.
    - **Now:** all three are rows of `situationModifiers` (`module/rules/conflicts.js:1105`, `:1115`, `:1148`).
      `rollForPrompt` (`module/actions/conflict/rolls.js:181`) and `module/actions/chase-checks.js` roll with the DC
      alone.
    - **Build:** a pure `promptModifiers(conflict, role, kind)` returning `{value, error, label}` rows (reuse
      `topSpeedBonus` with `roomFor`); pass them in `rollForPrompt` as the `request` object the quick interrogation
      uses (`rolls.js:196`); use the same in `chase-checks.js` and the Intel window's late-return Bluff roll.
    - **Test:** `tests/rules/conflicts.test.js` (a tie in top MPH gives none); smoke `conflict` and `m63-conflicts`.

17. **Tactical glasses' DR counts against every attack.** S; Verified.
    - **Book:** p287; Table 4.14 on p235. Their DR applies only to attacks aimed at the wearer's eyes or head.
    - **Now:** `packs/src/upgrades/tactical-glasses.json` is `slot: "other"` with `damageReduction: "2/2"` and a note;
      `wornProtection` (`module/rules/gear.js:912`) adds it to the total, and a Called Shot sets armor DR to 0
      (`module/rules/hits.js:277`). So it's the reverse of the book.
    - **Build:** an item effect `drOnly: "calledShot"`; `wornProtection` keeps such a piece out of the total and
      returns it as `calledShotDr`, which a Called Shot meets instead of 0. Every Called Shot counts as eyes or head
      (the dialog has no body location). The fire resistance stays always on.
    - **Test:** `tests/rules/gear.test.js`, `tests/rules/hits.test.js`; smoke `armor`.

18. **Both barrels: offered on the Savage Model 24, and it spends one shot.** S; Verified.
    - **Book:** p311. A break-action shotgun may fire both barrels at one target: −4 to the attack, double the listed
      damage. The Savage Model 24 has a rifle barrel over a shotgun barrel, and fires one barrel per attack.
    - **Now:** all 10 `packs/src/weapons/savage-arms-model-24-*.json` entries carry `bothBarrels` and
      `bothBarrelsDamage`. Ticking the box uses 1 shot: `shotsUsed` (`module/rules/combat.js:681`) doesn't know it.
    - **Build:** remove the two rules from the 10 Savage entries and guard it in the pack test. An item effect
      `extraShots: 1`, asked with the −4's box, that `shotsUsed` adds; refuse the box with fewer than 2 shots loaded.
    - **Test:** `tests/rules/gear/weapons.test.js`, `tests/rules/combat.test.js`; smoke `weapon-qualities`.

---

### M138: Feats and class abilities

1. **Feats that may be taken more than once can't be, and nothing refuses a repeat.** M; Verified.
   - **Book:** p173 (a feat once, unless it says otherwise); p178 Toughness (up to 3 times); p193 Trouble Magnet (up
     to 2). May be taken several times: p178 Weapon Focus; p199 Extra Gear, Favored Gear, Signature Gear, Tool Shed;
     p201–203 Advanced, Grand and Perfect Skill Mastery, False Start, Mark of a Professional, Depth of Study,
     Training, Animal Partner. Confirm each on its page.
   - **Rule:** Extra Gear, the Skill Mastery chain, Signature Gear and Weapon Focus need a different option or pick
     on each copy. Tool Shed gives one more Grade III kit a mission per copy.
   - **Now:** `system.repeatable` is in the model (`module/data-models/items.js:238`) and nothing reads it. The
     builder turns a held feat's button into "remove" (`templates/apps/builder/feats.hbs:68`). `onAddFeat`
     (`module/apps/agent-builder/actions.js:206`) and the sheet's drops have no duplicate check.
   - **Build:** `system.maxTimes` on feats (Toughness 3, Trouble Magnet 2, null for no limit). The builder keeps a
     "take again" button beside remove for a repeatable feat under its cap. In `module/rules/agent.js`, beside
     `duplicateTemporaryFeats`: warn for a non-repeatable feat held twice, copies over `maxTimes`, and two copies with
     the same option; the extra copies are idle, as lapsed feats are. Check Tool Shed's uses count per copy.
     A duplicate dropped on the sheet is warned and idle, not refused (Q2).
   - **Test:** `tests/rules/agent.test.js`; builder smoke: Toughness twice, a fourth refused, a second Guts refused.

2. **Fire-Team Mastery's free Stabilize is a note.** S; Likely.
   - **Book:** p176. With a 2-to-1 advantage, once a round, a Medicine/Stabilize check is a free action.
   - **Build:** in `packs/src/feats/fire-team-mastery.json` add
     `{kind:"effect", key:"checkTimeFree", value:true, box:"fireTeam", when:{check:"medicine.stabilize", odds:2, ask:true}, uses:{per:"round", max:1}}`,
     copying One Hand on the Wheel's rule. Keep the note's other half (carrying teammates out). Confirm a per-round
     `uses` works on a check effect.
   - **Test:** `tests/rules/feat-rules.test.js`; smoke `feats`.

3. **Tac-Squad Basics' half-action Coercion is a note.** S; Verified.
   - **Book:** p177. With a 2-to-1 advantage, once a round: a free Threaten (built) or an Intimidate/Coercion check
     as a half action. One shared use.
   - **Now:** Coercion costs a full action (`module/rules/checks-table.js:408`); `check-time.js` has no half-action
     override.
   - **Build:** a `checkTime` effect ("half") beside `freeCheckTime` in `module/rules/check-time.js`; the rule
     `when:{check:"intimidate.coercion", odds:2, ask:true}` with `uses:{per:"round", max:1, pool:"tacSquad"}` shared
     with Threaten.
   - **Test:** `tests/rules/check-time.test.js`; smoke `feats`.

4. **Lucky Break against a skill check aimed at the holder.** M; Likely.
   - **Book:** p192. Once a scene, an attack or skill check targeting the holder that succeeds by 1 or less fails. One
     shared use.
   - **Now:** attack cards only (`module/actions/chance.js:48`, `forceMissDue` in `module/rules/chance.js:44`).
   - **Build:** offer the target's reaction on skill cards that carry a target actor and a known DC or opposed
     result; a `forceFail` card change beside `forceMiss`, registered in `module/rules/check-card.js`. Find which
     skill cards carry their target first.
   - **Test:** `tests/rules/chance.test.js`; smoke `m68-luck`.

5. **Glint of Madness's free Threaten when an attack drops an opponent.** S; Likely.
   - **Book:** p205.
   - **Now:** an `ask` box on Threaten (`packs/src/feats/glint-of-madness.json`, rule `free`). The drop is already
     detected for Stone Cold (`module/actions/hit-triggers.js:70`, `:151`).
   - **Build:** a `reaction` rule with `trigger:"hit"`, `attack:false`, `maneuver:"threaten"` (Thrust Kick's free Bull
     Rush shape), shown only when the drop test passes. The box goes.
   - **Test:** smoke beside the Stone Cold drop test.

6. **Lead can't change who rolls a team check, or lend to an ally.** S–M; Verified.
   - **Book:** p42. Once a session at Level 3 (one more use at each odd level after), the Pointman chooses which
     teammate rolls a team check. The pool's other use lends a focus or proficiency to a teammate or ally.
   - **Now:** `module/actions/class-dice.js:335` posts a note. `mayRoll` (`module/rules/group-checks.js:188`) lets
     only `teamRollers(…)` roll. Lending refuses anyone who isn't an agent (`class-dice.js:354`).
   - **Build:** a `roller` override in the team group card's state; Lead's roller mode picks among the open team
     check's participants and writes it; `mayRoll` returns that participant alone; the use is spent when a card takes
     it. `answerLead` accepts an NPC, and `LENT_TRAINING_FLAG` is read where NPC proficiency and focus are.
   - **Test:** `tests/rules/group-checks.test.js`; smoke in the batch with the M94/M107 Lead tests.

7. **A player may activate an opponent's error from out of sight.** S–M; Likely.
   - **Book:** p64. A player may activate critical failures and critical misses only for opponents within their
     character's line of sight. Red Herrings (p69) is the exception.
   - **Now:** `opposingAgent` (`module/chat/check-card.js:780`) checks only that the user's agent isn't the roller.
     The attack card's critical-miss path wasn't read; check it.
   - **Build:** where both cards offer the activation to a player, require `inSight(activatorToken, rollerToken)` when
     `readsMap("sight")` (as `module/chat/group-card.js:463` does). Leave it open when either has no token. Skip the
     test for `errorActivatorsOf` (Red Herrings, a saboteur). Refuse with a warning.
   - **Test:** smoke: refused behind a wall, allowed in sight, the Cleaner's activation works anywhere.

8. **Assembly's time isn't spent.** S; Verified.
   - **Book:** p77–78. Building takes minutes equal to the pick's Request DC (10 × Caliber), halved by Edison at
     Level 10 (rounded down, at least 1). Stripping takes the same.
   - **Now:** `module/actions/workbench.js:133` only labels the minutes; `stripForParts` (`:218`) posts.
   - **Build:** after a build or strip, advance the clock by `assemblyMinutes(…)` the way Forage does. In a fight,
     post the minutes and leave the clock.
   - **Test:** unit on `assemblyMinutes` with the halving; workbench smoke.

9. **Seize the Moment works at any point in the round.** S; Check first.
   - **Book:** p84. It's declared at the beginning of a round.
   - **Build:** reuse First Strike's "nobody has acted this round" gate for a rule with `bonusDice.flip`
     (`module/actions/class-dice.js:66`).
   - **Test:** smoke beside First Strike's.

10. **Assistance doesn't tie up the Pointman.** S; Check first.
    - **Book:** p42. While cutting a teammate's check time he helps one teammate at a time and takes no other
      non-free action. Stage III's least time is 1 round. Not usable in a Dramatic Conflict.
    - **Now:** a box on the teammate's roll (`module/actions/check-assist.js:68`); the rest is a note
      (`packs/src/classes/pointman.json`).
    - **Build:** in a started fight, ticking the box marks him assisting for the round, as Synchronized does
      (`module/actions/teamwork.js`). First check the stage III minimum and the Conflict bar in `check-time.js`.
    - **Test:** smoke beside the Synchronized test.

11. **Connected's consultant is never paid.** S; Likely.
    - **Book:** p33. The contact charges $100 per hour of help; a Streetwise/Haggle check may cut it.
    - **Build:** when a consultant made by Connected rolls a check with a time, add a "Pay $N" button at $100 × hours
      (rounded up), through the Haggle discount the wealth code has.
    - **Test:** unit on the fee; smoke with the Connected test.

12. **Test Subject's four qualities that are notes.** M (four S pieces); Verified.
    - **Book:** p27, and each quality's definition in Chapter 7 (p448–453; read them).
    - **Rule:** alternate identity (checks to see through it are 10 harder; changing takes 2 full rounds); augmented
      (1 Caliber I item or weapon built in: always proficient, readied free, can't be disarmed); hulking (Size
      becomes Large); natural attack (1 Caliber II natural attack from Table 7.12).
    - **Now:** `packs/src/specialties/test-subject.json`, rules 0, 2, 11 and 19. Agent Size is typed in
      (`module/rules/agent.js:538`).
    - **Build:** hulking raises `size` a step through a grant; natural attack is an origin pick of a Table 7.12 row
      that adds the weapon item NPCs get (`module/rules/npc-qualities.js`); augmented flags one owned Caliber I item
      `builtIn`, read by Disarm and the ready cost; alternate identity makes a persona
      (`module/actions/identities.js`) with +10 on checks against it.
    - **Test:** `tests/rules/origins`; origins smoke.

---

### M139: Subplots and Interests

1. **Impending Doom's contagion and deadline.** M; Verified.
   - **Book:** p57–58.
   - **Rule:** the threat takes one of three forms. Enemy force: surprise dice (built). Contagion: a disease or
     poison with a Complexity DC up to 50 + 3 × the Threat Level; 1 save against its Secondary Phase DC at the end of
     each mission the Subplot is active in; no recovery from its effects until the Subplot completes. Time limit: a
     stake lost when time runs out, usually 1 Wealth point, 1 Faction Rating point, or a contact who is out of play
     and then dies; a time limit may sit on a contagion, after which death is certain. A failed finale costs the
     stake. Completion XP is paid win or lose.
   - **Now:** `SUBPLOT_KINDS.impendingDoom` is `{progress:"climax", surprise:true}` (`module/rules/subplots.js:38`);
     the model has no such fields (`module/data-models/dossier.js:30`).
   - **Build:** `doom: {form:"force"|"contagion"|"deadline", contagion, deadline, stake}` on the Subplot model.
     `doomComplexityMax(tl)` and a filter over the contagion table (`module/rules/contagions.js`). A mission-end step
     (`module/actions/mission-steps.js`) rolls the save through `exposeTo` (`module/actions/hazards.js`), and a flag
     on the exposure blocks natural recovery and Medicine's treatment while the Subplot is open (Q3). The deadline is
     a world time on the Dossier row; when the clock passes it, the GC gets a card that applies the stake. A failed
     finale offers the stake on the completion card. Surprise dice only for the force form.
   - **Test:** `tests/rules/subplots.test.js`; smoke `m47-subplots`.

2. **Debt collectors come unarmed and never withdraw.** S; Verified.
   - **Book:** p57. Each of the 2 Tier II thugs carries 1 weapon of any Caliber up to the mission's. Unpaid, they
     attack until the character is unconscious or has taken 1 or more wound points or a critical injury, then leave.
   - **Now:** `module/actions/subplot-play.js:231` makes them from the sample; the dialog asks for dice only.
   - **Build:** a weapon select on the form, filtered to the mission's Caliber (the filter Tribesman's `freePick`
     uses, `maxCaliber`). A damage hook for tokens flagged `SUBPLOT_FLAG` of a Debt posts the GC a "collectors
     withdraw" card with a Remove button.
   - **Test:** smoke `m47-subplots`.

3. **Amnesia hides a second Subplot.** S; Verified.
   - **Book:** p56. Amnesia comes with a second Subplot of the GC's choice, which can't complete until Amnesia's
     Complex Task is won. If the task fails, Amnesia ends with no XP and the second is dropped or kept for later.
   - **Build:** a `hides` field (a Subplot uuid) on an Amnesia item, set by the GC and hidden from the player's
     Dossier. The linked item refuses completion (`completesAtAward` and the Dossier button) while the Amnesia is
     open, shows when it completes, and the GC is asked to drop or keep it when it fails. It takes no Subplot slot of
     its own until revealed (Q4).
   - **Test:** `tests/rules/subplots.test.js`; smoke `m47-subplots`.

4. **Giving up an Interest loses the slot.** S; Verified.
   - **Book:** p55. An Interest may be dropped at any time; the slot is gone for good.
   - **Now:** the allowance is 2 + Table 1.3 + origin (`module/rules/agent.js:703`); removing a tag frees the slot.
   - **Build:** an `interestsGivenUp` count on the agent, raised by a "Give up" control on a played agent's Interest
     row (not in the builder), subtracted from the allowance.
   - **Test:** `tests/rules/agent.test.js`; sheet smoke; the layout batch for the new control.

5. **Discredited can't be charged in the builder.** S; Check first.
   - **Book:** p57. On taking it the character loses at least 10 Reputation or $500,000 Net Worth.
   - **Now:** charged only from the Subplot's sheet or the Dossier (`module/actions/subplot-play.js:355`).
   - **Build:** when the builder's Subplot step adds Discredited, ask for the drop with `discreditedDrop`
     (`module/rules/subplots.js:168`) and apply it at Finish.
   - **Test:** builder smoke.

---

### M140: What things cost

Money the cards print and the ledger never pays. An NPC roller (no ledger) sees the cost line only.

1. **Project Investment on single item checks.** M; Verified.
   - **Book:** p142–143 (Mechanics Optimize, Repair), p159–160 (Security Installation), p128–130 (the Electronics
     twins); Table 2.8 on p104.
   - **Rule:** Repair and Installation cost Table 2.8's Medium column at the item's Complexity DC; Optimize the Low
     column; Disable and Sabotage nothing. The money is spent whether or not the check succeeds. A Large or bigger
     item multiplies it.
   - **Now:** `module/actions/check.js:1863` works the investment out and shows it (`investment`, near `:2030`);
     nothing pays. Only builds pay, through a situation's `commit` (`module/actions/building.js`).
   - **Build:** in `rollSkillCheck`, for a non-task check with an investment that isn't `pjiFree` and an agent
     roller: a `commit` step that refuses when `hasCash` fails and otherwise calls `recordCash`. A card line says what
     was paid. A retry flagged `payAgain` keeps its own charge.
   - **Test:** `tests/rules/check-fields.test.js`; smoke `repair`: refused at $0; with cash the ledger drops by the
     table's amount.

2. **Modify's error and critical failure.** S; Verified.
   - **Book:** p129, p142. Error: pay half the upgrade's cost again (rounded up) to go on. Critical failure: the
     materials are lost and paid in full before a retry, unless the GC spent dice to make the item faulty (built).
   - **Now:** `applyModify` (`module/actions/repair.js:492`) prints `modifyHalf` or `modifyLost`.
   - **Build:** a pure `modifyCharge(cost, share)`. On the half, `recordCash` with the paid/owed wording Installation
     uses (`module/actions/check-dcs.js:234`). On the loss, set `system.materialsLost` on the upgrade;
     `modifySituation` refuses it until paid from a button in the upgrade's In Play section (`registerGearPlay`). An
     upgrade that came as a pick has no price: say so and let the GC waive (Q5).
   - **Test:** `tests/rules/repair.test.js`; smoke `repair`.

3. **Canvass Area's money.** S; Verified.
   - **Book:** p138, Table 2.32. The area's base ($20 to $2,000,000) times the risk row's factor; each extra base
     amount cuts the DC by 5 and the error range by 1, never under DC 20 or error range 1.
   - **Now:** the numbers are in `module/rules/dc-tables.js:653`; the card shows the cost
     (`module/actions/dc-tables.js:294`); nothing pays. Black Market does (`module/actions/cash.js:373`).
   - **Build:** refuse in the situation when `hasCash` fails, and pay as Black Market's Apply does, reading
     `cardReading(state, "canvassArea").cost`.
   - **Test:** smoke `m34`: a narrow area at extreme risk with 1 extra step charges $300 and rolls at DC 35 (check the
     figures on the page).

4. **Selling Restricted items skips the buyer's trust check.** M; Verified.
   - **Book:** p167. Before haggling over Restricted items for sale, the sellers make a team Impress (Cha) check
     against the buyer's Resolve/Resist Impress at −5 per Caliber of the highest-Caliber restricted item (at least
     −5). On a failure there's no Haggle with that buyer.
   - **Build:** `restrictedPenalty(caliber)` in `module/rules/cash.js`. In the Haggle situation
     (`module/actions/cash.js`), for the seller's side, a "Restricted, highest Caliber" select, pre-filled from the
     lot. The team check runs through the group-check rule's team mode against the targeted NPC's
     `resolve.resistImpress`. A failure writes a bar for that buyer on the roller's `social` flag.
   - **Test:** `tests/rules/cash.test.js`; smoke `wealth` or `m34`.

5. **Recharging is free and instant.** M; Verified.
   - **Book:** p226; p229, Table 4.9's † note.
   - **Rule:** a recharge costs 1 Common Item or 1/100 of the street value, rounded up to the dollar; with no street
     value, 3 Common Items or a gear pick 1 Caliber lower (at least I). A †-marked item (laptops, radios, receivers,
     transceivers) recharges free from a ready power source in ¼ of its battery life, rounded up.
   - **Now:** `rechargeItem` (`module/actions/battery.js:112`) sets fresh power and posts the cost as text.
   - **Build:** Recharge opens a small dialog: pay with a Common Item, with cash, or the GC waives. For † items a
     `rechargePlugged` effect and a "Plug in" toggle that stamps `offSince`, reusing `selfRecharging` and
     `restedPower` (`module/rules/battery.js`).
   - **Test:** `tests/rules/battery.test.js`; electronics smoke: $15 from a $1,500 laptop's owner; a plugged-in radio
     is full after 2 of its 8 hours.

6. **Refuelling costs nothing, and the fuel upgrade is a note.** S; Verified.
   - **Book:** p247, Table 4.28. One upgrade buys 2 full loads. A load's street value is $10 × the range in hours
     for ground vehicles, $250 × for air and $25 × for water, adjusted when the range is in other units.
   - **Now:** `refuelVehicle` (`module/actions/vehicles.js:362`) zeroes `fuelUsed`.
   - **Build:** `refuelCost(rangeFuel, movement)` in `module/rules/vehicle-upgrades.js`, using `parseRangeFuel`
     (`module/rules/gear-codes.js:341`). `packs/src/upgrades/fuel-2-full-loads.json` gets a supply of 2 that Refuel
     spends first; otherwise Refuel offers the cash charge or the GC's waiver.
   - **Test:** unit: the table's worked figures (check them on the page); vehicles smoke.

7. **Vehicle upgrades' street value and install time are shown raw.** M; Verified.
   - **Book:** p247, Table 4.28's notes.
   - **Rule:** a percentage is that share of the vehicle's base street value, rounded up. A "/×N" multiplier
     multiplies the value and the time once for each Size the vehicle is over Large. Factory upgrades fit only when
     the vehicle is requested.
   - **Now:** strings such as `"$500/×2"`, `"2 hrs/×2"`, `"15%"`; `installTime` (`module/rules/gear-fit.js:590`)
     returns the string.
   - **Build:** a pure `vehicleUpgradeTerms(upgrade, vehicle)` in `module/rules/vehicle-upgrades.js` that reads
     "$n/×m", "n%", "per tire", "per 5-ft. sq." and "n hrs/×m", with the Size order of `module/rules/vehicles.js:460`.
     Show the worked price and time on the Modify card and the upgrade's row. `upgradeMisfit`
     (`vehicle-upgrades.js:323`) warns for a factory upgrade in a vehicle that didn't arrive as a pick this mission.
     Follow the rule's arithmetic, not the page's example, which disagrees with it (Q6).
   - **Test:** `tests/rules/vehicle-upgrades.test.js`; vehicle-upgrades smoke.

---

### M141: Skill-check side rules

1. **Authenticate's threat, critical success and error.** S; Verified.
   - **Book:** p112.
   - **Rule:** threat: 1 question about whoever made the item. Critical success: 1 more question per action die
     spent, 5 at most. Error: the verdict is reversed, and the player can't tell. Critical failure: the reversed
     verdict, and +3 error range on Authenticate checks until a success or the scene ends (built).
   - **Now:** no `registerResult("authenticate")`. Against a forgery the check goes through `applySeeThrough`
     (`module/actions/falsify.js:265`); against a genuine item nothing happens.
   - **Build:** `authenticateResult(tier, {fake, dice})` in `module/rules/falsify.js`, returning the verdict the
     character believes and the questions. Register the result on `applySeeThrough`'s pattern. The player sees the
     believed verdict; the GC sees the true one and the question count, as `recordingView`
     (`module/rules/surveillance.js:167`) hides an inaccurate clue.
   - **Test:** `tests/rules/falsify.test.js`; smoke in the batch that covers `seeThrough`: a forced error shows the
     player "fake" for a genuine item.

2. **An optimized item's save after each use.** S–M; Verified.
   - **Book:** p124, p129, p142. After every check made at the boosted Power Rating, the item makes a Damage save at
     DC 15 + 3 × its original Power Rating. With the "no more saves" benefit, they stop for the scene after one pass.
   - **Now:** `optimizedSave` (`module/actions/repair.js:542`) is called by the sheet button and the Optimize error
     only.
   - **Build:** `optimizedSaveDue(optimized, scene)`. When a check card settles with `madeWith`
     (`module/actions/check.js:1796`), a kit, or an item whose `powerValue` fed the roll
     (`module/actions/codes.js:47`, `conflict/setup.js:85`, `core-commands.js:46`, `covert-gear.js:224`,
     `defense-system.js:41`), and after an attack with an optimized weapon (`module/actions/attack/roll.js:1047`),
     call `optimizedSave` once per card. Hook as `spotSabotage` does (`repair.js:700`). Keep the sheet button.
   - **Test:** unit; smoke `repair`.

3. **A failed Sabotage or Disable tells only the GC.** S; Likely.
   - **Book:** p141–143, p128–130. A Sabotage error is plain to any opponent who then uses the device. On a
     critical failure the character's own tests say it worked, until an opponent uses it or the scene ends.
   - **Now:** `applySabotage` and the Disable Apply (`module/actions/repair.js:292`, `:406`) post GC-only lines. M117
     did this for placed devices (`module/actions/security.js:784`, `looksDisabled`).
   - **Build:** on an error set `system.sabotage = {failed: true, by}`; the next check or attack with the item by
     someone else tells that user it was tampered with and clears it (the hook from item 2). On a critical failure
     whisper the roller the `looksDisabled` wording.
   - **Test:** smoke `repair`.

4. **A running jump under a heavy load or in heavy armor.** S; Verified.
   - **Book:** p109, Table 2.11 (read `.extract/layout/109.txt`). A running jump or running high jump needs 20 ft.
     of movement first and can't be made with a heavy load or in heavy armor.
   - **Now:** `jumpSituation` (`module/actions/body-checks.js:358`) refuses nothing.
   - **Build:** `canRunJump({load, armor})` in `module/rules/athletics.js`; the Jump dialog refuses the two running
     rows. The height cap stays text (no height is stored; Q7).
   - **Test:** unit; smoke `body-checks`.

5. **Swim distance, towing and lifting.** S; Verified.
   - **Book:** p116, p119–120. A Swim success moves ¼ Speed (rounded down), a critical ½. Towing up to 2 people
     within twice the heaviest load moves ⅛ Speed. Lifting on a climb: a full action moves up to twice the heaviest
     load at ¼ Speed a round, ½ if the one lifted helps.
   - **Now:** Climb prints its distance (`climbFeet`, `module/rules/athletics.js:338`); Swim's handler
     (`module/actions/body-outcomes.js:275`) handles failure only.
   - **Build:** `swimFeet(tier, speed, {towing})` beside `climbFeet`, and a card line through `registerCardNotes`
     (`module/actions/body-checks.js:417`) with the weight limit from `module/rules/gear.js:780`. Lifting is a line on
     the Climb card.
   - **Test:** `tests/rules/athletics.test.js`; smoke `body-checks`.

6. **Skydiving's spotting check.** S; Verified.
   - **Book:** p111, Table 2.12. While the parachute is open, each person or group on the ground with line of sight
     makes one Notice or Search check against the row's DC (20 to 50). The open time is the fall time + 3d4 minutes
     for a standard dive and 3d4, 2d4 or 1d4 rounds for the lower openings.
   - **Now:** note text only (`languages/en.json`, near `:12278`).
   - **Build:** `spotDc` on the rows of `DC_TABLES.skydiving`; a GC button on the card that rolls for chosen
     observers, as `startSeeThrough` does (`module/actions/falsify.js:296`); the open time rolled on the card.
   - **Test:** unit; smoke `body-checks`.

7. **A retry doesn't wait out the failed try's time.** S; Likely.
   - **Book:** p104. A failed check can't be retried until the time the last try took has passed.
   - **Build:** stamp skill cards with the world time; `lastFailure` (`module/actions/check-fields.js`) returns it and
     the try's seconds; `retryReadyAt(failure)`. With retry ticked too early, the dialog says how long is left, and the
     GC may overrule. Skip combat rounds and checks whose time varies.
   - **Test:** unit; smoke: a 1-minute check retried at once is refused, and allowed after 60 seconds on the clock.

8. **A Stealth or Hide threat's edge isn't ended by moving 30 ft.** S; Verified.
   - **Book:** p122, p163. The threat's +5 result cap and −1 error range last until the scene ends, a Stealth or
     Hide check fails, or the character moves more than 30 ft. from where it was scored.
   - **Now:** `LINGERING_GROUPS.stealth` (`module/rules/check-tags.js:85`) ends on failure only.
   - **Build:** store the token's place on the card; `module/actions/check-tags.js` drops the threat when the token
     is more than 30 ft. away. With no token, ask the existing `movedThirty` question.
   - **Test:** `tests/rules/check-tags.test.js`; smoke `m37`.

9. **Stash Item and Conceal Action accept an item of any Size.** S; Verified.
   - **Book:** p161, p163. Conceal Action with an item needs one at least 2 Sizes smaller than the character. A
     stash on a person needs one at least 1 Size smaller than that person.
   - **Now:** `module/actions/detection.js:141` offers every Size.
   - **Build:** `stashFits(itemSize, carrierSize, steps)` in `module/rules/detection.js`, after Concealed Carry's
     `stashSizeSteps`. The dialog lists only the Sizes that fit and refuses the rest. Conceal Action gets an optional
     item Size select.
   - **Test:** `tests/rules/detection.test.js`; smoke `m34`.

10. **Profession can't stand in for a disguise or for seeing through one.** M; Verified.
    - **Book:** p148. Someone disguised as, or under cover as, a member of a profession they have 1 or more ranks
      in may use that Profession bonus for Bluff/Deception or Falsify/Disguise. An observer with ranks in the
      profession posed as may use it for Notice/Awareness, Search/Perception or Sense Motive/Detect Lie.
    - **Build:** `professionStandIn(focuses, ranks)`. A dialog part for `falsify.disguise` and `bluff.deception`
      (when the roller has a `disguise` flag or cover identity) that swaps the bonus as `skillBonusFrom`
      (`module/rules/feat-rules.js:1044`) does and names it on the card. The observer's façade check offers the same;
      the GC's tick confirms the match, since focuses are free text.
    - **Test:** `tests/rules/falsify.test.js`; smoke `m38`.

11. **A disguise's or forgery's next look isn't on the clock.** S; Verified.
    - **Book:** p132. An observer who buys a disguise looks again after 1 hour in its presence, then 2, then 4; for a
      forgery, 1, 2, 4 days.
    - **Now:** `recheckAfter` (`module/rules/falsify.js:117`) gives the number; nothing stores a time.
    - **Build:** `dueAt` on each watch, and an `onClockTick` listener that whispers the GC with the "Someone checks
      it" button set to that observer. A prompt, not a roll: presence is the GC's call.
    - **Test:** unit; smoke `m38`.

12. **An Ambush critical success's two actions.** S; Verified.
    - **Book:** p170. The ambusher and each helper take 2 free or half actions in the surprise round.
    - **Now:** `module/rules/ambush.js:76` gives `actions: 2` and `module/actions/ambush.js:196` prints it;
      `actionBudget` (`module/rules/initiative.js:391`) sets `oneAction: surprise`.
    - **Build:** a `surpriseActions` input to `actionBudget`; `combatantBudget`
      (`module/actions/combat-actions.js:87`) reads the actor's ambush flag while it holds; the tracker shows the
      count (`FluidInitiativeApp.js`, near `:153`).
    - **Test:** `tests/rules/initiative.test.js`; smoke `m38`.

13. **Concentration counts only the worst condition and one situation.** S; Check first; needs Q8.
    - **Book:** p149, Table 2.37. The entry says several of the table's modifiers may apply together.
    - **Now:** `concentrationDc` (`module/rules/concentration.js`) keeps the worst held condition and one situation.
    - **Build (default, if Alex agrees):** take the worst of each family that can't co-occur (shaken I–IV;
      fatigued or exhausted; bleeding; drunk) and add them; split the situations into three picks (motion or weather,
      shouting, blast or fire) and add those.
    - **Test:** `tests/rules/concentration.test.js`.

---

### M142: Combat, injuries and conditions

1. **Critical injuries never heal by themselves.** M; Verified.
   - **Book:** p334, Table 5.5.
   - **Rule:** each critical injury has a healing time in increments. A character heals 1 increment before each
     mission starts and 1 more for each full month of downtime. At 0 the injury heals, and its condition, limb loss
     or −2 attribute goes with it. Surgery takes 2 more off (built).
   - **Now:** `system.injuries[].missions` is rolled as the injury lands (`module/rules/hits.js:457`); only Surgery
     changes it (`module/actions/medicine.js:499`).
   - **Build:** `healInjuries(injuries, increments)` in `module/rules/healing.js`. New Mission
     (`module/actions/mission.js`) takes 1 off for each agent and special NPC on the team. A months field in the Rest
     dialog (or a GC Toolkit "Downtime" entry) takes 1 per full month. A healed injury goes through Surgery's cure
     path in `medicine.js` so its effects lift, and one card names what healed. A "permanent" row's −2 lifts too, as
     Surgery's cure does now (Q9).
   - **Test:** `tests/rules/healing.test.js`; mission smoke.

2. **Rest never ends fatigued, exhausted, drunk or unconscious.** M; Verified.
   - **Book:** p343–344 (and p333, p336, p340, p351 for what holds fatigue in place).
   - **Rule:** fatigued ends after 8 hours of inactive rest; exhausted after 1 full hour of sleep; drunk after 4;
     unconscious after 2d4. Fatigue from 0 vitality or lost wounds, starvation, thirst, cold or heat stays while its
     cause does.
   - **Now:** `module/actions/rest.js:75` heals and swaps the stress conditions only.
   - **Build:** `restRecovery({seconds, sleptSeconds, statuses, locks})` in `module/rules/healing.js`, registered as
     a rest part. Skip fatigue while `healthConditions` (`module/rules/damage.js:263`) or a needs lock gives it. An
     untimed knockout rolls 2d4 hours. Exhausted clears outright (Q10). A card line for each condition lifted.
   - **Test:** `tests/rules/healing.test.js`; rest smoke.

3. **A won Taunt only prints "must attack".** S; Verified.
   - **Book:** p363. The loser must attack the taunter with their next available action, unless they can't.
   - **Now:** `win: [{to: "target", note: "mustAttack"}]` (`module/rules/maneuvers.js:70`).
   - **Build:** a `taunted` status (`notCondition: true`) holding the taunter's uuid, written from the Taunt result.
     Beside `rageBlock` (`module/actions/condition-play.js:418`), an attack on anyone else is refused, with the GC
     able to overrule; `takeAction` warns on another kind of action. Cleared on the first attack at the taunter, when
     the taunter drops, or at combat's end.
   - **Test:** `tests/rules/maneuvers.test.js`; smoke `m64` (the Taunt tests there are flaky; re-run alone).

4. **A full-action skill check can't be split across two rounds.** M; Likely.
   - **Book:** p326. A full-action skill check may be split into 2 half actions, the last of this round and the
     first of the next, and is rolled in the second. Attacks can't be split.
   - **Build:** `canSplit({time, left, action})` in `module/rules/combat.js`. With one half left, a full-action
     non-attack action asks whether to start now; it charges the half, calls `forfeitNextHalves(actor, 1)`
     (`module/actions/combat-actions.js:504`) and posts a card whose button rolls on the actor's next count. Exclude
     `ATTACK_ACTIONS`.
   - **Test:** unit; combat smoke.

5. **Enraged and fixated compulsions.** S; Verified.
   - **Book:** p343–344. An enraged or frenzied character must attack at least once a round, or Run toward the
     nearest opponent. A fixated one must make at least 1 Standard Move toward the source.
   - **Build:** pure deciders in `module/rules/condition-play.js`, reading the combatant's `attacked` and movement
     (`module/data-models/combatant.js:51`). At the end of the character's count, the GC gets a note naming what they
     had to do. A note, not a forced move.
   - **Test:** `tests/rules/condition-play.test.js`; smoke `m46`.

6. **Invisibility is never lost to a disturbed surface.** S; Verified.
   - **Book:** p344. It's lost while moving more than 5 ft. through surroundings the passing disturbs: moderate or
     heavier rain, 2 ft. or more of leaves or snow.
   - **Build:** `invisibleRevealed({feet, weather, surfaces})` in `module/rules/condition-play.js`; the move
     handling in `module/actions/exertion.js` posts that they're seen and sets a round-long `revealed` flag that
     `hiddenFrom` reads. Rain, snowfall and deep snow count; mud and water don't (the page names neither).
   - **Test:** unit; smoke `m46`.

7. **Ice, knee-deep water and high steps ask for no check.** S; Verified.
   - **Book:** p327, Table 5.3. Ice or knee-deep water needs an Acrobatics/Balance check; a step over 5 ft. an
     Athletics/Climb check; a ladder or stairs counts as diagonal movement.
   - **Now:** `surfaceRoll` (`module/rules/movement.js:240`) rolls for razor wire and windows only.
   - **Build:** extend it for `ice`, `waterKnee` and `stepHigh`; `rollSurfaces` (`module/actions/exertion.js:264`)
     puts a button on the note that opens the check with its existing outcomes. Ladders and stairs go into
     `surfaceCost`'s `diagonal` array.
   - **Test:** `tests/rules/movement.test.js`; map-reading smoke.

8. **A hidden attacker's unaware target isn't vulnerable.** S; Likely.
   - **Book:** p344. A target who doesn't know any enemy is present is vulnerable for that attack.
   - **Build:** an "Unaware of any enemy" tick in the attack dialog, shown when the attacker is hidden from the
     target and within Reach, on by default when no started combat holds the target. It passes `exposed` into
     `defenseFor` (`module/actions/attack/defense.js:60`) and `sneakCounts` (`module/rules/close-combat.js`).
   - **Test:** `tests/rules/combat.test.js`; hiding smoke; the layout batch for the tick.

9. **Fire ignores height.** S; Verified.
   - **Book:** p339. A character 10 ft. or more above a fire is immune to it.
   - **Build:** `aboveFire(tokenElevation, fireElevation)` in `module/rules/areas.js`; the `underfoot` filter and
     the catch-fire save (`module/actions/hazards.js`, near `:1068`) skip such tokens.
   - **Test:** `tests/rules/areas.test.js`; areas smoke.

10. **Which cover a shot hits.** S; Verified.
    - **Book:** p347. With personal and scenery cover stacked, the GC rolls for which was hit; the page's example
      is 1d6: 1–2 the personal cover, 3–4 the scenery, 5–6 both, the damage passing the scenery first.
    - **Build:** `coverStruck(roll)` in `module/rules/combat.js`; the damage card rolls it when both parts are above
      0 and runs the cover save twice for "both" (`module/chat/damage-card.js`, near `:345`).
    - **Test:** unit; cover smoke.

11. **Acid on carried items saves once.** S; Check first.
    - **Book:** p335. On an acid threat or critical the attacker may spend up to 3 action dice to hit that many of
      the target's items. Each saves at the start of every round until the acid is washed off.
    - **Build:** `items: []` on the lingering acid entry (`module/actions/hazards.js:412`); the round-start loop
      (`:1056`) calls `damageCarriedItem` (`module/actions/item-damage.js:35`) for each; a "Hit items (1–3 dice)"
      critical choice.
    - **Test:** `tests/rules/areas.test.js`; areas smoke.

---

### M143: Conflicts and organizations

1. **A Raid leaves the infiltration running.** S; Likely.
   - **Book:** p380. The Predator steals or destroys 1 Site benefit, then must escape; the Prey gains dice equal to
     the Lead for events against them (built: `module/actions/conflict/actions-advantages.js:111`).
   - **Build:** after the dice are earmarked, hold the conflict at a step as a Showdown's fight does
     (`conflict.fight`, `actions-next.js:31`), with GC buttons "Escaped" (ends with no winner, covers kept) and
     "Caught" (the Prey's win) (Q11).
   - **Test:** smoke `m123-endings`.

2. **A seduction's favor adds no time to the round.** S; Verified.
   - **Book:** p390, Table 6.17; cards on p491–493. For the five Strategies marked for it, the time the favor takes
     is added to that round's length.
   - **Now:** `favorTime: true` on five rows of `module/rules/conflict-strategies.js`, read by nothing.
   - **Build:** `favorSeconds`; the demand dialog asks the favor's time when the round's winning Strategy has the
     mark, adds it to this round's `duration` and says so on the card. Follow the table's marks, not the cards'.
   - **Test:** `tests/rules/conflicts.test.js`; smoke `m50-conflicts`.

3. **A Profile's check offers only Canvass Area.** S; Verified.
   - **Book:** p387. Investigation/Canvass Area or Search/Perception.
   - **Now:** `rollForPrompt` fixes the first (`module/actions/conflict/rolls.js:203`).
   - **Build:** a two-button choice, as the brainwashing Crisis has for its save.
   - **Test:** smoke `m63-conflicts`; the layout batch for the second button.

4. **What the public knows of an organization.** M; Verified.
   - **Book:** p394. Each facet of Image (goals, methods, leaders, members, Sites) is On Record unless set
     otherwise, and anyone with an interest knows the On Record, Prominent and Renowned ones.
   - **Now:** `hiddenFacts` (`module/rules/intel.js:134`) lists everything not in `org.known`.
   - **Build:** `publicKinds(image)` in `intel.js`: goals for the goals facet, Sites and their places for the Sites
     facet, code names for leaders and members (Q12). `hiddenFacts` and `knowledgeOf` treat those as known to all,
     and the Intel window marks them public record. Ratings and history stay hidden.
   - **Test:** `tests/rules/intel.test.js`; smoke `intel`.

5. **A Site helps every Request in its category.** M; Verified.
   - **Book:** p395, Table 6.21; p396. Each Site gives +4 and half the time for its own kind of Request only (read
     the table for the 20 kinds: aircraft, armor, firearms, ground vehicles and so on).
   - **Now:** `SITES` maps each to a category letter (`module/rules/organizations.js:115`); the Request dialog takes
     any Site of the category (`module/actions/gear.js:434`).
   - **Build:** a pure `serves(item)` for each Site; the dialog lists only the Sites that serve the item. Look up the
     Resources and Tradecraft pick keys in `packs/src/gear` first.
   - **Test:** `tests/rules/organizations.test.js`; organization smoke.

6. **The time each side must give a round.** S; Verified.
   - **Book:** p370, p373, p377, p382, p385, p389. Each conflict says what share of a round each side must be
     present for (read each page).
   - **Build:** `involvement(conflict, role, seconds)` in `module/rules/conflicts.js`; `conflict-view.js` shows it
     as a fact for each side. Nothing is enforced.
   - **Test:** unit; the layout batch measures the new fact.

7. **An Agency's Ratings never grow with time.** S; Verified.
   - **Book:** p397. The GC should consider raising one Rating by 1 every three to six months of game time.
   - **Build:** `system.grownAt` on the organization; `growthDue(grownAt, now)` at 90 days; a GC card with "Raise a
     Rating" (reuse `raiseRating`, `organizations.js:464`) for organizations with player members.
   - **Test:** unit; organization smoke.

8. **Interrogation acts flag no exposure.** S; Check first.
   - **Book:** p383, Table 6.11, pointing to Table 7.7 on p435.
   - **Now:** the Inflict card prints a line (`module/actions/conflict/actions-next.js:155`).
   - **Build:** when an act qualifies (`:148`), call `flagInfraction` for the interrogator with Table 7.7's matching
     row, so it waits in the ledger for the GC.
   - **Test:** smoke `m124-hacking`.

---

### M144: GC events and NPCs

1. **Nature's Fury plays one save, one damage roll and one condition.** L; Verified. Build in two parts.
   - **Book:** p403–404, Table 7.3 (and Table 5.14 for sight and hearing). Read every row.
   - **Part A (M), the weather:** each intensity gets a `weather` field in `NATURES_FURY`
     (`module/rules/events.js`). A "Set the weather" control on the fury card writes the scene's `weather.*` flags
     (they already drive Table 5.14: `module/rules/map-reading.js:146`) and stores when it ends and its halfway
     point; the clock clears it and prompts `rollWorsen` (copy the clock hook in `module/actions/needs.js`). Wind's
     attack penalties (hurled, other ranged), Speed loss and fire-spread save penalty are read in the attack
     assembly and Speed derivation.
   - **Part B (S pieces):** the earthquake's penalty as a timed status with its save each round; the wind's and
     flood's push distance and the damage for it; a lightning "Strike" button (damage to the target, sprawled on a
     direct strike); a volcanic bomb button; a volcanic gas contagion in `module/rules/contagions.js`; flash freeze's
     cold exposure; the tornado's row.
   - **Test:** `tests/rules/events.test.js`; smoke `mission-tools`: a strong wind sets the flag, a hurled attack
     shows the penalty, and the flag clears when the clock passes the duration.

2. **Runaway Vehicle only posts its numbers.** S–M; Verified.
   - **Book:** p402, Table 7.2. For 1 to 4 dice, 1d4 characters are targeted with an NPC skill bonus of grade II,
     IV, VI or VIII using a vehicle of Caliber I to IV.
   - **Build:** copy `randomFire` (`module/actions/events.js:900`): the form takes the vehicle's Size and speed, each
     chosen character is rolled against (1d20 + the grade's bonus against Defense, as a ram: Q13), and a hit posts
     `collisionDamage` (`module/rules/collisions.js:50`).
   - **Test:** unit; smoke `mission-tools`.

3. **The combat-join roll isn't offered when a fight starts.** S; Verified.
   - **Book:** p459, Table 7.14.
   - **Now:** `rollJoinCombat` (`module/actions/disposition.js:409`) is only on the NPC sheet.
   - **Build:** at combat start, the active GC gets one card listing the scene's NPC tokens that aren't combatants or
     immune, each with "Roll to join"; skip those the map reader says can't see or hear it.
   - **Test:** smoke `gc`.

4. **Responsibility's scenes aren't counted.** S; Verified.
   - **Book:** p402. Each die spent on duration keeps it around 1 scene.
   - **Build:** store `{actor, untilScene}` in `eventLog` when the cast is brought in; End Scene
     (`module/actions/scene.js`) posts when it leaves; the token is marked so an exposure flag names it when hurt.
   - **Test:** smoke `m125-events`.

5. **Wire fu plays only the halved fall.** S–M; Likely.
   - **Book:** p410. Special and player characters may move in any direction, straight up included; a move that
     doesn't end on a stable surface is a fall, at half damage.
   - **Build:** `freeMovement` in `campaignEffects` (`module/rules/campaign-qualities.js:361`); with map reading on,
     such a token ending above the ground with no flying Speed gets a Fall prompt (`module/actions/falling.js`).
   - **Test:** unit; campaign smoke.

6. **How many riders a mount carries.** S; Verified.
   - **Book:** p450. 2 riders one Size smaller, 4 two Sizes smaller, doubling on.
   - **Now:** one `rider` id (`module/data-models/npc.js:144`).
   - **Build:** `mountCapacity(mountSize, riderSize)` in `module/rules/npc-qualities.js`; `rider` becomes a list
     (still reading an old single id); the sheet refuses past capacity. The first rider's Charisma feeds Morale.
   - **Test:** `tests/rules/npc-qualities.test.js`; smoke `npc`.

7. **Trained animals' errands don't check their limits.** S; Likely.
   - **Book:** p448, p452. A carried or fetched item is no bigger than the animal's Size less 2. Seek works within
     the animal's scent range.
   - **Build:** compare Sizes with `SIZE_ORDER` in the task handler (`module/actions/npc-play.js:158`) and refuse;
     seek lists what's within `senses.scent`.
   - **Test:** unit; smoke `npc-leftovers`.

8. **Extended training's rank.** S; needs Q14.
   - **Book:** p449, p455. Each application gives 1 weapon proficiency and 1 Drive focus together.
   - **Now:** the stat-block reader counts every name as a rank (`module/rules/stat-block.js:238`), so two samples
     cost twice the XP, hidden in their adjustment.
   - **Build (if Alex agrees):** rank = the larger of the proficiency count and the focus count; re-parse the NPCs.

9. **Fleet's cap.** S; needs Q15.
   - **Book:** p449, p458. Fleet adds 10 ft. per application, "maximum 60 ft."; a printed sample has +50 ft.
   - **Now:** `fleet.max: 3` and a 60-ft. Speed cap (`module/rules/npc-qualities.js:96`, `:269`), so that sample
     derives 60 ft. with a warning.
   - **Build (if Alex agrees):** read the limit as +60 ft. of increase (rank 6 at most).

---

### M145: Gear in the packs

1. **A radio pick doesn't give one to each team member.** S; Verified.
   - **Book:** p229, Table 4.9's † note.
   - **Now:** `perTeam` is on the vehicle model only (`module/data-models/gear.js:1083`), and
     `module/actions/gear-arrivals.js:50` filters on vehicles.
   - **Build:** `perTeam` on the gear model, set by the parser for the †-marked radio, receiver and transceiver rows
     (not laptops: Q16); drop the vehicle-only filter.
   - **Test:** unit; intel-phase smoke: a team of 3 picks a tactical radio and 3 arrive.

2. **First Aid Kit III doesn't serve as a Surgery Kit I.** S; Verified.
   - **Book:** p216.
   - **Build:** an item effect `alsoKit: {kit: "Surgery Kit", grade: 1}`, read in `deriveLoadout`
     (`module/rules/gear.js:1481`); replace the note in `packs/src/gear/first-aid-kit-iii-cal3.json`.
   - **Test:** `tests/rules/gear.test.js`; medicine smoke: Surgery with it has no −4.

3. **The dart pistol and dart rifle don't bring their poison.** S–M; Likely.
   - **Book:** p257, p265. Each comes with 12 doses of any Caliber I poison; its 1 upgrade may make that Caliber II.
   - **Build:** on arrival, the poison chooser limited to Caliber I, creating the stock with 12 doses under
     `POISON_FLAG`, linked to the gun; an upgrade choice widens it to Caliber II. Trace first how a dart's hit takes
     a dose.
   - **Test:** unit; covert-gear smoke.

4. **Field glasses' visual range.** S; Verified.
   - **Book:** p236, Table 4.15; p288. On their tripod they make the user's base visual range Wis × 100 ft.
   - **Build:** in `packs/src/gear/field-glasses-cal1.json`, replace the note with
     `{kind: "effect", key: "senseVisionPerWis", value: 100, drawn: true}` (the parabolic microphone uses the hearing
     twin).
   - **Test:** unit; map-reading smoke.

5. **Electronic gear whose rule is a note.** Each S; Verified. Read p279–280 for each.
   - **Flashlight (p214):** a half-action ranged attack that hits gives the target −1 on actions with the Vision
     tag. An action rule and a 1-round modifier.
   - **Laser designator:** built in M146 #11, not here.
   - **TEMPEST interceptor:** a 1-minute Electronics (Int) check at DC 30 shows one computer's screen within 500 ft.;
     EMP-hardened targets are immune. An action rule that opens the check with its tags.
   - **Cellular interceptor:** its 10 minutes to set up, on the clock.
   - **Laser microphone:** aimed at a thin surface, the user's hearing is measured from it. A listening point on the
     scene that hearing ranges read. Build this one last; skip it if hearing has no place to hook a second origin,
     and say so.
   - **Test:** one unit test each; electronics smoke.

6. **Gliding distance and Wind Rider.** S; Check first.
   - **Book:** p297 (gliders travel sideways a multiple of the height they lose: 8×, 6× or 4× by vehicle), p195
     (Wind Rider adds 2 to the multiplier).
   - **Now:** nothing in `module/` mentions gliding. The p266–323 auditor set the ratios aside as the GC's; build
     this only as a line on the vehicle's sheet and card (height lost × multiplier), with a `glideMultiplier` effect
     on Wind Rider in place of its note. Skip it if the ratio isn't in the vehicle data, and say so.
   - **Test:** `tests/rules/vehicles.test.js`.

---

### M146: Weapons, armor and vehicles in the packs

From p266–323. About 75 more table rows were compared there with no disagreement.

1. **Hot-loaded ammunition's error range.** S; Verified.
   - **Book:** p319; Table 4.81 on p318. A weapon firing hot-loaded rounds has its error range raised by 1. (The
     table's damage is built.)
   - **Now:** `ammoProfile` (`module/actions/ammo.js:284`) reads `ammoLoad` for damage only; the hot-loaded entries in
     `packs/src/upgrades` have `rules: []`.
   - **Build:** `loadError(load)` in `module/rules/ammo.js`; `ammoProfile` returns `error: 1` for a hot load, added
     where the attack's error range is assembled (as an upgrade's `errorChange` is), with a line in the dialog.
   - **Test:** `tests/rules/ammo.test.js`; smoke `ammo`.

2. **Capital scale always loses an opposed Maneuver check.** S–M; Verified.
   - **Book:** p294. A capital-scale vehicle's driver automatically loses an opposed Maneuver check against a
     vehicle without the quality. Two capital-scale vehicles roll as usual.
   - **Now:** `"CAP"` is read for critical hits, entry distance and the Maneuver skill only.
   - **Build:** `capitalScaleLoses(mine, theirs)` in `module/rules/vehicle-qualities.js`; where a chase round's two
     rolls are compared (`module/actions/conflict/actions-check.js`, near `:305`), that side loses whatever the
     totals, with a line on the round's card.
   - **Test:** `tests/rules/vehicle-qualities.test.js`; chase smoke.

3. **Shield bash, and the DR it costs.** M; Verified.
   - **Book:** p287. A shield may be used as a melee weapon: 1d4 subdual, error range 1–2, no threat range,
     inaccurate (−2). After attacking with it the wielder loses the shield's DR for 1 full round.
   - **Now:** a `bash` note on the five shields (`packs/src/armor/shield-*.json`, `packs/src/upgrades/shield-*.json`).
   - **Build:** a worn shield adds an attack to the agent's list (the pattern that lists unarmed strikes in
     `module/actions/attack/weapons.js`), with the Blunt proficiency (Q18). An attack step (`registerAttackStep`, as
     `module/actions/ammo.js:310` uses) flags `shieldBashed` with the round; the loadout drops that shield's DR while
     the flag is within 1 round. Its Defense bonus stays.
   - **Test:** `tests/rules/gear.test.js`; smoke `armor`.

4. **Ejection seats hurt whoever uses them.** S; Verified.
   - **Book:** p294. Ejecting deals 2d6 subdual damage, or 3d6 lethal above 750 MPH.
   - **Now:** `aboardRules` gives the +6 only (`module/rules/vehicle-qualities.js:105`).
   - **Build:** `ejectionDamage(mph)`; in the crash save flow (`module/actions/vehicles.js`, near `:516`), a save
     rolled with the ejection box ticked posts the damage card.
   - **Test:** `tests/rules/vehicle-qualities.test.js`; smoke `vehicles`.

5. **Flamethrower: spraying unlit fuel.** M; Verified.
   - **Book:** p315. With the Tactical proficiency, the fuel may be sprayed unlit: everyone in the area takes stress
     damage equal to the weapon's base damage, and the area can later be lit at once.
   - **Now:** a `soak` note on the four flamethrowers.
   - **Build:** an asked item effect (`damageTypes: ["stress"]`, `unlit: true`; pattern: the practice weapon's rule in
     `packs/src/upgrades/practice-weapon.json`), offered only with the proficiency. The area card places a doused
     Region with an "Ignite" button that makes it the weapon's fire (`module/actions/area.js`).
   - **Test:** `tests/rules/areas.test.js`; smoke `areas` (the flamethrower square test in `m57-combat` is flaky).

6. **Composite weapons and metal detectors.** M; Likely.
   - **Book:** p303, with the detector on p439. A metal detector doesn't spot a composite weapon automatically: it
     makes a Notice/Awareness check at its Power Rating × 2, opposed by the carrier's Sleight of Hand/Stash Item.
   - **Now:** `qualityRules` emits a note (`module/rules/gear-rules.js:202`); the detector is `trips: "auto"`
     (`module/rules/security.js:97`).
   - **Build:** in the device-trip flow (`module/actions/security.js`, the `numbers.trips` branch near `:462`), when
     every weapon the character carries is composite after upgrades, run the opposed branch. First read how the trip
     decides who carries metal.
   - **Test:** `tests/rules/security.test.js`; smoke `security`.

7. **Smoke and white phosphorus grenade casings burn.** S; Verified.
   - **Book:** p306, p307. For 1 full round after use, the casing deals 1d6 fire damage to anything touching it.
   - **Build:** a GC "Casing" button on these grenades' area card for 1 round, posting a 1d6 fire damage card for a
     targeted token.
   - **Test:** smoke `areas`; the layout batch for the button.

8. **Cruise missiles can be shot down.** M; Verified.
   - **Book:** p300. A cruise missile travels like a vehicle and may be attacked in transit: Defense 20, Damage save
     +7.
   - **Now:** an `inFlight` note; hang time is skipped (`module/rules/combat.js:1201`), so the attack lands at once.
   - **Build:** fire it as a held attack through `module/actions/hang-time.js`' pending note, with the rounds typed
     by the GC (its speed isn't printed). The note is a target at Defense 20 with a +7 Damage save
     (`module/actions/item-defense.js`, `item-damage.js`); a failed save removes the pending attack.
   - **Test:** `tests/rules/combat.test.js`; smoke `areas` or `m119`.

9. **The police package's seat shield.** S; Verified.
   - **Book:** p298. A clear shield between front and rear seats gives DR 9/—.
   - **Build:** an item effect `partitionDr: 9`; a damage card between two characters aboard the same vehicle offers
     "Through the partition" (the `advancedPassengerProtection` DR path is the pattern).
   - **Test:** `tests/rules/vehicle-upgrades.test.js`; smoke `vehicle-upgrades`.

10. **Race tires by surface; snow tires in snow.** M; Likely.
    - **Book:** p298, p299; Table 4.76 on p295. Race tires: Turning +1 on a paved road and less on any other
      surface. Snow tires: the vehicle counts as off-road in snow only.
    - **Now:** two notes saying the GC applies it. The system reads a vehicle's terrain where its token stands
      (`vehicleHazards`, `module/rules/vehicles.js:492`) and the scene's snowfall.
    - **Build:** `vehicleHazards` treats a snow-tired vehicle as off-road in deep snow or snowfall. Race tires give
      +1 with no terrain modifier (paved) and −1 otherwise (Q19).
    - **Test:** `tests/rules/vehicles.test.js`, `tests/rules/vehicle-upgrades.test.js`; smoke `vehicle-upgrades`.

11. **Laser designator: someone else paints the target.** M; Verified.
    - **Book:** p279, p302. A terminal-guided attack needs an Aim when fired and in each round of hang time, all by
      one character. For laser guidance that may be anyone painting the target with a designator (range 3,000 ft.).
    - **Now:** `aimHeld` (`module/actions/hang-time.js:97`) lets only the pending note's owner Aim.
    - **Build:** `mayPaint`; on a laser-guided pending note, any character with a switched-on designator in range of
      the target may take the Aim (a request to the note's owner, as other cross-owner card buttons do). Record the
      painter, refuse a different one later, and spend a battery use.
    - **Test:** `tests/rules/combat.test.js`; smoke in the hang-time tests' batch.

12. **Personal tailoring fits one wearer.** S; Verified.
    - **Book:** p287; Table 4.14 on p235 (weight −5%); p286 (the plate harness).
    - **Rule:** tailoring gives its benefits only to the wearer it was fitted to, and trims the armor's weight by 5%.
      The plate harness can't be worn by someone it wasn't made for.
    - **Now:** `packs/src/upgrades/personal-tailoring.json` has no rules. Grips and stocks already use
      `fitted: "owner"` with `fittedTo` set at install (M52).
    - **Build:** reuse `fittedTo` on armor upgrades; `weightScale: 0.95`; `upgradedPiece` (`module/rules/gear.js:875`)
      skips a fitted upgrade's changes on another wearer; the plate harness gets the field and a loadout warning.
    - **Test:** `tests/rules/gear.test.js`; smoke `armor`.

13. **The tactical holster's −4.** S; Verified.
    - **Book:** p319. −4 on any skill check to take the weapon without the wearer's consent.
    - **Build:** an `against` modifier on the wearer while the weapon is stowed, as the integral suppressor's
      (`module/rules/gear-rules.js:205`), in `packs/src/upgrades/holster-tactical.json`.
    - **Test:** `tests/rules/gear/upgrades.test.js`; smoke `field-gear`.

14. **Weapons with a set loading order.** M; Verified. Check the ammo model before sizing.
    - **Book:** p312 (the twin-magazine pump shotgun), p316 (the two revolving grenade launchers).
    - **Rule:** the shotgun's two 6-round magazines may hold different ammunition; switching is a free action with
      the weapon's proficiency and a half action without. The launchers' grenades may be mixed in a set order;
      firing out of order costs a half action.
    - **Now:** notes `magazines` and `cylinder`; the ammo model holds one loaded kind per weapon.
    - **Build:** a second loaded slot and a "Switch magazine" button for the shotgun (pattern: the SPAS switch in
      `module/actions/weapon-quirks.js`). For the launchers, a half-action "Turn the cylinder" button that swaps the
      loaded kind among the weapon's linked ammunition, without tracking the whole order.
    - **Test:** `tests/rules/ammo.test.js`; smoke `m81`.

15. **A boomerang comes back on a clean miss.** S; Verified.
    - **Book:** p307. On a miss that isn't an error it's back in the thrower's square at the round's end; catching
      it is a free action.
    - **Build:** an item effect `returns: true`; the attack card gets a "Catch it" button (as caltrops' gather:
      `afterGather`, `module/rules/weapon-handling.js:127`) that puts 1 back in the stack if the token hasn't moved.
    - **Test:** `tests/rules/weapon-handling.test.js`; smoke `m119`.

16. **Full auto adjustment makes a Wanted event cheaper.** S; Verified.
    - **Book:** p319. If the police know of it, the GC's cost to trigger a Wanted event drops by 1 die.
    - **Build:** beside `UNMARKED_WANTED` (`module/rules/resource-picks.js:268`), an offer in the Wanted event's
      dialog when a named weapon has the upgrade.
    - **Test:** unit; smoke `events`.

17. **The day/night sight works as both sights at once.** S; Verified. Low value; build last.
    - **Book:** p318. It's a night vision sight or a telescopic one; swapping takes 2 half actions.
    - **Build:** an `operationSwitch` on the upgrade, as Retractable uses; `sights` applies only when switched.
    - **Test:** `tests/rules/gear/upgrades.test.js`; smoke `field-gear`.

18. **Firing ports and the rig's parts.** S and M; Verified.
    - **Book:** p297, p298. An IFV's passengers may fire personal weapons from inside while keeping near-total
      cover. Each attack on a tractor-trailer targets the cab or one trailer.
    - **Build:** `firingPorts: true` on the IFV entries, read by `aboardCoverStep`
      (`module/rules/vehicle-qualities.js:406`) to give ¾ cover while attacking out (Q20). The attack dialog against
      a rig asks which part, and Table 4.72's cargo and occupant results are held to it.
    - **Test:** `tests/rules/vehicle-qualities.test.js`; smoke `m53-vehicles`.

19. **Armor-piercing incendiary rounds are given AP 3.** S; needs Q17.
    - **Book:** p322; Table 4.62 on p276. The entry's only rule turns a critical's damage to fire for 1 more die; it
      prints no armor-piercing number.
    - **Now:** `AMMO_KINDS.api = { ap: { base: 3, step: 2 } }` (`module/rules/ammo.js:227`).
    - **Build (if Alex agrees):** `api: {}`. Otherwise record the reading in `docs/rules/gear.md`.

---

### M147: Class abilities left as counters

M126 left these three to the GC on purpose. Build only if Alex says yes (Q1). Each then leaves `COUNTERS` in
`tests/rules/packs/action-rules.test.js`.

1. **The Switcheroo (Transporter, p85).** M. Once a session, when the cargo is taken or destroyed, it was a decoy. The
   decoy is spotted with Analysis (Wis) DC 15, no sooner than 1 minute after; fetching the real cargo takes 1 hour.
   Build a `switcheroo` action part in `module/actions/class-extras.js`: a GC card with "Spot the decoy" (refused for
   the first 60 seconds) and "Fetch the cargo", which moves the clock an hour.
2. **Crowd Control (Counter-Terrorist, p71).** M. A full action: up to 10 × the Charisma score of non-combatant
   standard NPCs who see or hear the character obey one set of orders next round. Two contradictory orders to the
   same NPCs cancel. Build a `crowd` action part beside Status Quo (`module/actions/class-options.js`).
3. **Doppelganger (Faceman, p37).** M–L. Once a mission, play with the whole sheet of a character held as a persona.
   Build a temporary copy of the persona's source actor for the Faceman's player, without gadgets or augmentations,
   removed at End Mission; the level cap stays a GC note.

## 6. Open questions

Each has a default so a builder isn't blocked. Alex's answer overrides it.

| # | Question | Default |
|---|---|---|
| Q1 | Build the Switcheroo, Crowd Control and Doppelganger (M147), which M126 left to the GC on purpose? | Don't build. |
| Q2 | A second copy of a non-repeatable feat dropped on the sheet: refuse it, or warn and leave it idle? | Warn, idle. |
| Q3 | Impending Doom's "can't recover": does it block Medicine's treatment as well as natural recovery? | Both. |
| Q4 | Does Amnesia's hidden second Subplot take a Subplot slot? The page doesn't say. | Not until revealed. |
| Q5 | A Modify error on an upgrade that came as a gear pick (no price): what does it cost? | Nothing; the card says so and the GC may charge. |
| Q6 | Table 4.28's example ($5,000/×2 in a Gargantuan vehicle = $40,000) disagrees with its rule ($20,000). Which? | The rule. |
| Q7 | Store a height on agents so jump distances can be capped? | No; the cap stays text. |
| Q8 | Concentration (Table 2.37): do modifiers from different headings add up? Do bleeding and drunk add to shaken and fatigue? | Yes, the worst of each family, added. Don't build M141 #13 without an answer. |
| Q9 | Does a "permanent" critical injury's −2 lift when its healing time runs out? | Yes, as Surgery's cure does now. |
| Q10 | After an hour's sleep, does exhausted clear, or drop to fatigued? | Clears. |
| Q11 | Does a Raid end the infiltration once the Predator escapes? | Yes, with no winner, unless the GC picks "Caught". |
| Q12 | Leaders and members On Record: are code names known, or whole profiles? | Code names. |
| Q13 | Runaway Vehicle: what does the NPC's skill bonus roll against? | The target's Defense, as a ram. |
| Q14 | Extended training: is a proficiency-and-focus pair one application? The current count was deliberate. | Leave as is until answered. |
| Q15 | Fleet's "maximum 60 ft.": the resulting Speed, or the increase? A printed sample has +50 ft. | Leave as is until answered. |
| Q16 | Table 4.9's † (one per team member): radios only, or receivers and transceivers too? | All †-marked rows but laptops. |
| Q17 | Armor-piercing incendiary rounds: the entry prints no AP number, and the code gives AP 3 as for plain AP rounds. Keep it? | Leave as is until answered. |
| Q18 | Which proficiency does a shield bash use? The book names none. | Blunt. |
| Q19 | Race tires "decrease" Turning off pavement with no number. | −1, as the pack's note already says. |
| Q20 | An IFV's "near-total cover" isn't one of the cover steps. | ¾ cover. |

**Set aside as the GC's** (no number to apply; don't build): what a persona, clue, intercepted message or Cold Read
answer says; whether an act was public or intended; a mount's Reflex save; per-observer invisibility; "25% covered";
which checks rely on false information; bodyguards keeping within 30 ft.; when collectors arrive; where a scenery
stash fits; Sports records; forecasted weather; a consultant's 40 people nearby; goals' means and turning points'
dates; genre advice; and everything the ROADMAP's "Left to the GC" lists name that isn't an item above.
