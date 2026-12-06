# PLAN: fixes from the Level 20 live test (2026-12-05)

Written for a fresh Opus 5.5 session. Read `CLAUDE.md` first. Line numbers are from the working tree on `develop` at
`aed09f8f` plus uncommitted work; treat them as hints and find the code by the names given.

This file is not `PLAN.md` on purpose: `PLAN.md` holds another session's uncommitted plan (the imported book text). Leave
it alone.

## 0. In a cloud session

A cloud session has no Foundry, so the smoke suite (`npm run smoke`, `smoke:all`, `premades`) can't run there, and
there's no `memory/` folder or rulebook PDF.

- Work on a branch off `develop` (`level-20-fixes`) and open a pull request into `develop`. Don't push to `develop`.
- `develop` on GitHub lacks the uncommitted book-text work this plan mentions; ignore those notes there.
- Run `npm test`, `npm run lint` and `npm run build` after every phase. Write the smoke tests and layout coverage each
  step names, but don't claim they pass: list every smoke batch still to run in the pull request's description, under
  "To run on the Foundry machine", with the commands from section 4.
- Lean harder on vitest: where a step's only check is a smoke test, add a vitest for the rule underneath it.
- Phase 6 changes what's drawn and can't be checked without Foundry. Leave it for a local session unless asked.
- The book's text comes from `npm run book:pull` (see `CLAUDE.md`, "The rulebook") before any rules work.

## 1. Goal and constraints

**Goal.** On 2026-12-05 an agent (Daring, Soldier of Fortune; Soldier 5 / Sniper 10 / Scout 5) was built to Level 20 by
hand in a live sandbox, through the builder and the level window, and then played. Fourteen issues came out of it. This
plan fixes them. The numbers at Level 20 were otherwise right; nothing here changes a correct number.

**The issues** (the phase that fixes each is in brackets):

| # | Issue | Phase |
|---|---|---|
| 1 | The Sniper's Magic Touch adds +0 to attacks: its rule reads `@numeral`, the table gives none | 1 |
| 2 | Weapon Focus stacks with a forte already held (+2), and its pick list offers Unarmed and proficiencies not held | 1 |
| 3 | Class ability options (Fight On, Perfect Killer, Weapon Specialist, Huntsman, Mad Skillz…) are never asked for in the builder and nothing warns they're open | 4 |
| 4 | A Specialty's "any X feat" isn't enforced: two non-Ranged feats pass for a Soldier of Fortune | 3 |
| 5 | A feat's own pick or option (Weapon Focus's proficiency) can't be made in the builder | 5 |
| 6 | "Undo this level" acts at one click, and leaves the level's feat and focus behind without saying so | 2 |
| 7 | A feat a class ability names is reported as "The Specialty's bonus feat isn't taken yet" | 2 |
| 8 | Great Fortitude, Iron Will and Lightning Reflexes show on save cards as "Origin (Insight) +3" | 2 |
| 9 | A second base class lists its core ability (the Scout's Trailblazer) on the Abilities tab and in the builder | 2 |
| 10 | The attack dialog's read-out ignores Distance, Aimed, Braced and the trade-offs | 6 |
| 11 | The sheet's weapon rows show +23 and error 1 where the roll uses forte +1 and One Shot's error 0 | 6 |
| 12 | Past an archetype's Level 10 plan, the level window still says the level follows the plan | 2 |
| 13 | Combat Instincts' strike-back is offered on a miss from an attacker who isn't adjacent | 1 |
| 14 | Wording: the gear picker's "Room left" over used counts; "Fortunes Of War"; feat boxes in the attack dialog for rules the dialog can already settle | 2, 6 |

**Hard rules.**

- **Legal** (`docs/LEGAL.md`): nothing from the book is committed. New strings and descriptions are in our own words.
  Rules code cites the PDF page in a comment (PDF page = printed page + 2; `.extract/pages/NNN.txt` is already named by
  that index).
- **Rules as written.** Where the book restricts something the system allowed, enforce the book.
- **Rules code is pure**: `module/rules/` has no Foundry globals; every new function there gets a vitest in
  `tests/rules/`.
- **Pack data**: edit `packs/src/**.json` by hand (tabs, LF). Raise the entry's `system.rulesVersion` by 1 whenever its
  rules change: `syncRules` (`module/actions/feat-rules.js`) brings owned copies up to date only when the version rose.
  Don't run `npm run pack` (it needs Foundry closed); the smoke sandbox compiles packs from `packs/src` itself.
- **`languages/en.json`**: add keys with Edit, never a JSON rewrite (LF, no BOM, 2-space, hand-collapsed lines). Every
  key a template or `t()` names must exist; `tests/templates.test.js` checks.
- **UI words**: "GC", never "GM". No Cancel button at a modal's foot (a yes/no confirm through `spycraftDialog.confirm`
  is the existing pattern and is fine).
- **Layout**: any new markup is covered in `tests/foundry/layout.smoke.js` and passes `npm run smoke -- --batch layout`.
  Don't raise the audit's limits.
- **Other sessions edit this tree.** Uncommitted book-text work is in `module/rules/*-text.js`, `module/importer`,
  `module/sheets/quality-tags.js`, `templates/actor/npc`, `styles/` and others (see `git status`). Don't revert or
  reformat it. Name your own files when running `smoke:all -- --changed`.
- **Don't commit or push.** Alex commits. Don't tag.

**Non-goals.** No new builder steps. No change to the approval flow, Level 0, mission gear or archetype plans beyond
what a test forces. No automatic removal of feats on Undo (see open question 2).

## 2. Architecture and file map

**Create**

| File | Holds |
|---|---|
| `module/rules/ability-picks.js` | Pure: the pick slots a class's abilities ask for at a class level, how many are open, and the `picks` list rebuilt from a form's values. Lifted from `SpycraftItemSheet.#abilitiesContext` and `#classFormData`. |
| `tests/rules/ability-picks.test.js` | Its tests. |
| `templates/apps/builder/class-picks.hbs` | The builder's selects for the chosen class's ability picks; partial `spycraft-builder-class-picks`. |
| `tests/rules/class-numerals.test.js` | A guard over every class in `packs/src/classes`: an ability whose rules or grants read `@numeral` or `minStage` has a numeral on each of its table entries. |

**Modify**

| File | Change |
|---|---|
| `packs/src/classes/sniper.json` | Magic Touch's attack rule `value` → `"@gained"`; `rulesVersion` 13 → 14. |
| `packs/src/feats/weapon-focus.json` | The `forte` rule typed so it doesn't stack; `pickExclude`; `rulesVersion` 4 → 5. |
| `packs/src/feats/combat-instincts.json` | `when.target.adjacent`; `rulesVersion` 1 → 2. |
| `module/rules/combat.js` (~683) | The forte modifier carries the same type. |
| `module/data-models/items.js` (feat model, ~233–250), `module/rules/feat-rules.js` (`FEAT_RULE_FIELDS`, 119) | New feat field `pickExclude`. |
| `module/rules/agent.js` | Class-named feats warned apart from the origin's (~800–815); the origin's tree feat (~910–955); save bonuses split (find `saves`, `ruleInsight`, `featOnly.bonus`); a non-core class's core ability left out of `classes[].abilities` (~398–410); `abilityPicks` derived and warned. |
| `module/rules/creation.js` | `WARNING_STEPS` gains `classFeatMissing`, `originFeatTree`, `abilityPicksOpen`, `featChoice`. |
| `module/rules/classes.js` (`abilityTitle`, 289) | Small words stay lower case. |
| `module/actions/save.js` (~39) | The card's modifiers follow the split. |
| `module/sheets/AgentSheet.js` (`#onLoseLevel`, 1497) | Asks first. |
| `module/sheets/SpycraftItemSheet.js` (`#pickOptions` 709, `#abilitiesContext` 724, `#classFormData` 797) | Uses `ability-picks.js`; a feat's pick list on an agent offers what the agent holds. |
| `module/apps/agent-builder/steps-concept-to-class.js` (`chosenClassContext` 197, `reviewContext` 341) | The chosen class's pick groups; core ability left out of a non-core class's line. |
| `module/apps/agent-builder/steps-skills-to-gear.js` (`featsContext`, owned list ~225) | Each owned feat's pick and option fields. |
| `module/apps/agent-builder/inputs.js` | Handles `select[data-ability-pick]`. |
| `module/apps/agent-builder/context.js` (`archetypeContext`, 137) | A different line past the plan. |
| `templates/apps/builder/class-row.hbs`, `feats.hbs` | The new partial; the feat fields. |
| `templates/apps/gear-picker/sidebar.hbs` + `languages/en.json` (`spycraft.gearPicker.room`, ~10082) | Heading reworded. |
| `module/actions/attack-dialog.js`, `module/actions/attack/roll.js` (~440–460), `module/actions/attack/weapons.js` (`attackLabel` 171), `module/sheets/combat-context.js` (`weaponRow` 72) | Phase 6. |
| `languages/en.json` | New keys, listed per step. |
| `tests/rules/agent.test.js`, `classes.test.js`, `creation.test.js`, `feats/m137-fixes.test.js`; `tests/foundry/builder.smoke.js`, `m104-class-options.smoke.js`, `m137-fixes.smoke.js`, `layout.smoke.js` | Per step. |
| `docs/design/architecture.md`, `docs/ROADMAP.md`, `CHANGELOG.md` | Phase 7. |

**Data shapes already there, which the plan builds on**

- A class item's `system.picks` is `{ability: string, option: string}[]`. An ability's option picks are filed under its
  key (`abilityKey(name)`); a cross-class entry's own under the entry's key; an option's own picks under
  `optionPickKey(abilityKey, optionKey)`; the ability's own picks under `optionPickKey(abilityKey, OWN_PICKS)`.
- `optionSlots(ability, times, cell)`, `optionsForSlot`, `optionsDiffer`, `countPicks`, `abilityLevels`, `abilityKey`,
  `readAbility`, `splitAbilities` are in `module/rules/classes.js`. `ownPickCount`, `optionPickKey`, `OWN_PICKS` and
  `crossClassSlots` are imported by `SpycraftItemSheet.js`; find their modules from its imports.
- A rule source's context for a class ability (`heldAbilities`, `module/rules/feat-rules.js` ~1615) is
  `{numeral: stage, classLevel, gained: ability.levels.length, cell, optionCount}`. `@gained` is how many table
  entries up to the class level name the ability.
- A warning is `warning(key, data)` pushed to `warnings` in `deriveAgent`; the builder sends it to the step
  `WARNING_STEPS[lastKeySegment]` names and blocks on it, unless it's in `CONFIRMED_WARNINGS`. In level mode
  (`levelSteps`) a warning the agent had before the level is only confirmed. A warning with no step is confirmed on
  the Gear step (creation) or the review (level mode).
- The builder's inputs: a field's `name` is its path in the draft, `items.<id>.<path>` into one item. Special inputs
  are dispatched in `module/apps/agent-builder/inputs.js` by data attribute (`data-toggle-set`, `data-origin-pick`,
  `data-contact-merge`); `kit.change((draft) => …)` applies a change and rebuilds the preview.

## 3. Tasks

Do the phases in order. Each ends with its checks in section 4.

### Phase 1: pack rules (issues 1, 2, 13)

**1.1 Magic Touch** (p82: base attack counted 1 higher from Sniper 5, 2 higher from Sniper 9, for ranged attacks with
2-handed firearms and hurled weapons).
- `packs/src/classes/sniper.json`: in the ability "Magic Touch", the rule `"id": "attack"` has `"value": "@numeral"`.
  Change to `"@gained"`. The `prerequisites` rule stays (`value: 1`, the book raises only the attack at 9). Set the
  class's `rulesVersion` to 14.
- `tests/rules/feats/m137-fixes.test.js`: its helper `abilityRules` passes `numeral = 1` and `gained: 1` by hand,
  which hid this. Add a test that builds the source as play does: `heldAbilities({classes: [{id: "s", name: "Sniper",
  level, abilities: abilityLevels(table.slice(0, level))}], sources: {s: abilities}})`, then `sourceRules(...)`, and
  expects the `attack` rule's value to be absent or 0 at level 4, 1 at 5–8 and 2 at 9–10.
- New `tests/rules/class-numerals.test.js`: for every file in `packs/src/classes` with `system.abilities`, for each
  ability whose `JSON.stringify([rules, grants])` matches `/@numeral|minStage/`, every table entry of that ability
  (`splitAbilities(row.abilities)` filtered by `readAbility(text).key === abilityKey(ability.name)`) has
  `readAbility(text).numeral > 0`. It fails on today's Sniper and passes after the fix. Use `splitAbilities`, not a
  comma split: "1,000 Faces" and "Any Time, Any Place" hold commas.

**1.2 Weapon Focus** (p178: gain the picked proficiency's forte; a proficiency other than Unarmed, that you have).
- Stacking. The forte is counted in `module/actions/attack/options.js:152` (`forte: … ? 1 : 0`) and stacked in
  `module/rules/combat.js:683` as `{label: "forte", value}`. Weapon Focus's rule is a plain `+1` attack modifier, so
  both count. Read `stackModifiers` (find it from `module/actions/save.js`'s imports) to see how a modifier's `type`
  stops stacking. Give the combat.js forte modifier `type: "forte"` and the feat's rule `"type": "forte"`, so the best
  one counts. If `type` is a closed list, add `"forte"` to it and to its en.json label map. If typed modifiers can't
  carry this, fall back: drop the feat's `forte` rule for an effect `forteIn: ["@pick"]` (scope actor, merged as a
  list, registered beside `weaponWorkFocus` in `module/rules/feat-rules.js`), and make options.js read the actor's
  fortes as `proficiencyFortes ∪ featEffects.forteIn`. Either way the card must still name Weapon Focus when it's the
  one that counts.
- The pick list. Add a feat field `pickExclude` (array of strings, default `[]`) to the feat data model beside
  `pickKind`, and to `FEAT_RULE_FIELDS`. Set `"pickExclude": ["unarmed"]` on Weapon Focus. In
  `SpycraftItemSheet.#pickOptions("proficiency")`: on an agent, offer the proficiencies the agent holds
  (`parent.system.proficiencies` plus `parent.system.proficiencyGrants.held`), less `pickExclude`, plus the current
  pick if it's no longer among them; off an agent, all less `pickExclude`. Move the function to
  `module/sheets/feat-pick-options.js` as `featPickOptions(item)` so phase 5 can share it.
- `grep -l '"pickKind": "proficiency"' packs/src/feats` and check each other feat's text for the same two limits; set
  `pickExclude` where the page says so and raise its version.
- `rulesVersion` 4 → 5.
- Tests: a vitest that an attack with Rifle forte and Weapon Focus (Rifle) stacks to +1, and with Weapon Focus
  (Handgun) alone gives a pistol +1; extend `tests/foundry/feats.smoke.js` (or where Weapon Focus is already tested:
  `grep -rn "Weapon Focus" tests`) with the pick list on an agent.

**1.3 Combat Instincts** (p174: an adjacent opponent).
- `packs/src/feats/combat-instincts.json`: `"when": {"notStatus": "flatFooted", "target": {"adjacent": true}}`.
  `reactionControls` (`module/actions/feat-rules.js` ~1081) already passes `target: {adjacent:
  state.attack.target?.adjacent}`; `packs/src/feats/spirit-moves.json` (~line 47) uses the same shape. `rulesVersion`
  1 → 2.
- Test: vitest with `matchWhen(rule.when, {statuses: [], target: {adjacent: false}})` false and `true` not false.

### Phase 2: labels, text and Undo (issues 6, 7, 8, 9, 12, 14)

**2.1 Class-named feats warned as the class's (issue 7).** In `deriveAgent` (~800–815) `namedOriginFeats` is every
named feat in `grants.feats`, the classes' too (Expert Sharpshooter's Sharpshooter feats). `originGrants`
(`totalGrants(input.grants …)`, ~line 468) holds the origin's alone. Split: names in `originGrants.feats` warn
`originFeatMissing` as now; the rest warn new `spycraft.warnings.classFeatMissing` with `{names}`. Keep `originFeats`
(the waived set) as the union. en.json: `"classFeatMissing": "A class ability's feat isn't taken yet: {names}."` beside
`originFeatMissing` (~1892), and a short label beside the one at ~792 (`"classFeatMissing": "Class feat missing."`).
`WARNING_STEPS.classFeatMissing = "feats"`. Vitest in `tests/rules/agent.test.js`.

**2.2 Save bonuses (issue 8).** Great Fortitude, Lightning Reflexes and Iron Will raise the *base* save (p176).
Trace how `saves.<key>` is built in `deriveAgent`: today a Level 20 agent with Great Fortitude reads `{base: 10,
mod: 3, insight: 3}` and the card (`module/actions/save.js:39`) prints `insight` under the label
`spycraft.check.modifiers.insight` = "Origin". Make `base` the classes' total plus the feats' rise (the same number
`@base.fortitude` already gives Toughness, ~line 849), and `insight` only real insight bonuses (an origin's). The
total doesn't change. Then grep every reader of `saves.*.insight` and `saves.*.base` (both agent sheets' save tiles
and tooltips, the Classic record's boxes, the NPC path) and keep each one's sum right. Vitest: base 13, insight 0,
total unchanged, for Great Fortitude at Soldier 5 / Sniper 10 / Scout 5; an origin's save insight still lands in
`insight`.

**2.3 A second base class's core ability (issue 9).** p30: only the first base class and first expert class give
their core ability. `deriveAgent` (~398–410) builds `classes[].abilities = abilityLevels(table.slice(0, level))` and
`core: cores.has(id)`. The rules already leave the ability out (the live agent had no Trailblazer rule); find where
(`classAbilitySources` or `heldAbilities`' caller) and move the filter up: where `!cores.has(id)`, drop the entry
whose key is `abilityKey(coreAbility)` from `classes[].abilities`. `input.classes[id]` may need `coreAbility` added
where it's assembled (`module/data-models/agent.js` ~477). Check `legacyAbilities` still gets whole tables.
- Builder: `chosenClassContext` and `reviewContext` print `abilityTitles(row.abilities)`. Filter the core ability out
  of that line when the preview's class isn't core (`app.preview.system.classes.find((c) => c.id === id)?.core`),
  and make sure the "Core:" block shows only for a core class.
- Vitest (agent.test.js): Soldier then Scout: the Scout's abilities have no `trailblazer`; Scout first has it.
  Smoke: extend a level-mode test in `tests/foundry/builder.smoke.js` (the Scout card on a Soldier) to expect the
  chosen class's abilities line without "Trailblazer".

**2.4 Past the archetype's plan (issue 12).** `archetypeContext` (`module/apps/agent-builder/context.js:137`): in
level mode, when `app.draft.level > archetype.classes.length`, use a new key
`spycraft.archetypes.pastPlan`: `"The {name} archetype's plan ends at Level {level}. This level is yours to choose."`
with `level: archetype.classes.length`. Put the key beside `followingLevel` (~14670).

**2.5 Undo this level (issue 6).** `AgentSheet.#onLoseLevel`: before changing anything, `spycraftDialog.confirm` (the
pattern in `#onRespreadRanks` just below it) with title `spycraft.agent.loseLevel` (find the button's existing label
key) and a new body key `spycraft.agent.loseLevelConfirm`: `"Undo Career Level {level}? Its vitality roll, attribute
point and ranks go. Feats, focuses, proficiencies and Interests it gave stay on the sheet: remove the ones the
warnings name."` Do nothing on no. Smoke: find tests that click `[data-action=loseLevel]` (`grep -rn loseLevel
tests/foundry`) and queue `answerDialog(() => "yes")`; add a refusal case that leaves `advancement` alone.

**2.6 Wording (issue 14).**
- `spycraft.gearPicker.room`: "Room left" → "Picks used" (the lines under it read "1 of 1 at Caliber II", used of
  allowed; `steps-skills-to-gear.js` ~485). Check the Gear Picks window and any other host of
  `templates/apps/gear-picker/sidebar.hbs` gives lines in the same sense (`grep -rn "status:" module/apps`); if one
  gives "left", change that host's lines, not the heading.
- `abilityTitle` (`module/rules/classes.js:289`): keep `a, an, and, at, by, for, in, of, on, or, the, to` lower case
  unless first. `tests/rules/classes.test.js:60–61` expect "Fortunes Of War II" and "One In A Million 1/session":
  change to "Fortunes of War II" and "One in a Million 1/session", and keep the other cases. Then
  `grep -rn " Of \| In A \| The " tests/foundry | grep -i "abilit\|fortunes\|million"` and fix any smoke that read the
  old form.

### Phase 3: the Specialty's "any X feat" (issue 4)

p22–28: a Specialty's open feat is of the named tree and needs its prerequisites.

- `originFeatTree(text)` is in `module/rules/creation.js`. If importing it into `module/rules/agent.js` makes a
  cycle, move it to `module/rules/feat-picks.js` and re-export it from creation.js.
- In `deriveAgent`, after `featChecks`: for each tree among `originGrants.feats.map(originFeatTree)`, the slot is
  filled when a held permanent feat has `choiceTree` fitting it, or, with none marked, when any held permanent feat's
  `tree` fits (`featFitsChoice(campaign, feat.tree, tree)`). The second arm keeps agents filled in by hand, who never
  set `choiceTree`, from warning. Unfilled, and only while the agent holds at least as many feats as its free
  choices would need (i.e. `featsTaken >= feats`; fewer is already "feats still need choosing"), warn new
  `spycraft.warnings.originFeatTree` `{tree}` with the tree's label:
  `"The Specialty's bonus feat must be a {tree} feat, and none is held."`
- `WARNING_STEPS.originFeatTree = "feats"`. Short label at ~792.
- Builder Feats step: `originFeats[].filled` (`steps-skills-to-gear.js` ~220) already shows the slot; no markup
  change. Check `actions.js:221–223` still marks the first fitting feat.
- Tests: vitest (two Basic Combat feats on a Soldier of Fortune warn; one Ranged feat unmarked doesn't; one marked
  doesn't; a campaign quality that opens another tree counts). Smoke (`builder.smoke.js`, "builds a Level 1 agent"):
  after taking two non-Ranged feats, `blockingKeys` contains `spycraft.warnings.originFeatTree`; swapping one for a
  Ranged Combat feat clears it.
- Run `npm run premades -- --check` and `tests/rules/archetypes.test.js`: no premade or archetype may gain the warning.

### Phase 4: class ability picks in the builder (issue 3)

**4.1 `module/rules/ability-picks.js`** (pure). Lift, don't rewrite:
- `abilityPickGroups({abilities, rows, classLevel, picks, classSkills, proficiencies})` → one entry per ability that
  asks for anything at `classLevel`: `{index, key, name, picks: [{slot, selected, options: [{value, label}]}],
  crossPicks: [{label, crossIndex, picks}], optionPicks: [{label, optionKey, picks}], ownPicks: [{slot, selected,
  options, typed?, labelKey?}]}`. This is `#abilitiesContext`'s body from `chosen` to `ownPicks` (724–790) with
  labels returned as keys or raw option labels, not localized: skill and proficiency choices as `{value, labelKey}`.
  `proficiencies` is what the holder has (all `PROFICIENCIES` when null, as the sheet does off an agent).
- `openAbilityPicks(groups)` → `{open: number, names: string[]}`: every slot with `selected === ""`, typed focus
  slots included; `names` the abilities with any.
- `picksFromForm(storedAbilities, {abilityPicks, crossPicks, optionPicks, ownPicks})` → the `picks` list:
  `#classFormData`'s body (800–832) returning the array.
- `SpycraftItemSheet` calls these and localizes; its output and saved data stay byte-for-byte what they were.
  `tests/foundry/m104-class-options.smoke.js` and the class-sheet tests are the regression check.
- Vitest: Soldier at 1, 3, 5 (Fight On: 1, 2, 3 slots; two-way, may repeat); Soldier 6 with Weapon Specialist (an
  option slot plus own proficiency picks); Sniper 4, 6, 8 (Perfect Killer: distinct options); Hacker's Mad Skillz
  with an option's own picks; a Pointman cross-class pick; `picksFromForm` round-trips each. Read the abilities from
  `packs/src/classes/*.json`.

**4.2 Derive and warn.** In `deriveAgent`, for each class with `level > 0` and not lapsed, build the groups from
`input.classes[id]` (`abilities`, `table`, `picks`, `classSkills`) and the agent's held proficiencies; set
`abilityPicks: {open, byClass: {[id]: {open, names}}}` on the result and, when `open > 0`, warn
`spycraft.warnings.abilityPicksOpen` `{count, names}` where names read "Fight On (Soldier)":
`"{count} class ability choice(s) are still open: {names}. Choose them on the class, or in the builder's Class step."`
`WARNING_STEPS.abilityPicksOpen = "class"`. Short label at ~792. An NPC built with the player rules goes through
`deriveAgent` too: check `module/rules/npc.js` doesn't call this path for stat-block NPCs (it reads abilities by
`readAbility(choice)` at ~424 and has no picks); if it does, skip the warning there.
- Level mode: the generic warning loop in `levelSteps` blocks a new warning and only confirms one the agent had before
  the level. That's right for agents made before this change. Add `abilityPicksOpen` to nothing else.

**4.3 Builder UI.**
- `templates/apps/builder/class-picks.hbs`, registered where `spycraft-builder-class-row` is (grep the name), and
  included from `class-row.hbs` under the abilities line when `chosen.pickGroups.length`. One wrapper
  `<div class="spycraft-builder__picks" data-ability-picks data-item-id="{{chosen.id}}">`, a caption (new key
  `spycraft.builder.abilityPicks`: "Choices"), then per ability a row: the ability's name and one select per slot.
  Name the selects exactly as the class sheet does (`abilityPicks.<index>.<slot>`, `crossPicks.<crossIndex>.<slot>`,
  `optionPicks.<index>.<optionKey>.<slot>`, `ownPicks.<index>.<slot>`; read `templates/item/class.hbs` or its parts
  for the markup to mirror) and give each `data-ability-pick`. Blank option `spycraft.builder.choose`. A typed focus
  slot is a text input with the same attribute. Rows follow `docs/design/classic-style.md`: `align-items: center`,
  `gap`, selects one height, 2px between stacked fields. Reuse the builder's existing row classes before adding CSS;
  new CSS goes in the builder's stylesheet with the `spycraft-` prefix.
- `chosenClassContext(app, id, classLevel)`: add `pickGroups`, from `abilityPickGroups` on
  `app.preview.items.get(id).system` at `classLevel` with `app.preview.system.proficiencies`, labels localized.
- `inputs.js`: on `change` of `[data-ability-pick]`, before the generic name-as-path handler: collect every
  `[data-ability-pick]` in the closest `[data-ability-picks]` into an object by name (`foundry.utils.expandObject`),
  call `picksFromForm(item.system.abilities, values)`, and `kit.change` the draft item's `system.picks`. Make sure the
  generic handler doesn't also write `abilityPicks.*` into the draft.
- Fight On → "feat" raises `allowances.feats` in the same redraw, so the Feats step then asks; → "proficiencies"
  raises the proficiency count for the Skills step. No further wiring.
- The archetype fill writes `picks` itself (`module/actions/archetypes.js` 139, 195); leave it.

**4.4 Tests.**
- `tests/foundry/builder.smoke.js`: in "builds a Level 1 agent", after choosing the Soldier, `blockingKeys` contains
  `spycraft.warnings.abilityPicksOpen`; choosing "feat" in `[data-ability-pick]` clears it and
  `builder.preview.system.allowances.feats.allowed` rises by 1; choosing "proficiencies" instead raises
  `allowances.proficiencies.allowed` by 2. In level mode, a Soldier going 2 → 3 shows a second Fight On select with
  the first kept.
- Any smoke that finishes a build expecting no blocking issue with a class that has an option at Level 1 will now
  block: run the builder, archetypes, builder-review, premades and m104 batches and fix the tests (make the pick, or
  queue the GC's override), never the rule.
- `tests/foundry/layout.smoke.js`: the builder's Class step with the Soldier chosen (creation) and a Sniper at class
  level 4 (level mode), so the new rows are measured.
- `npm run premades -- --check`: a premade with an open pick needs its archetype's `abilityPicks` wish
  (`module/archetypes/*.js`) filled, then `npm run premades`.

### Phase 5: a feat's pick in the builder (issue 5)

- `featsContext` (`steps-skills-to-gear.js`, `owned.map` ~225): for each owned feat add
  `choice: {name: "items.<id>.system.choice", value, options}` when `system.options.length`, and
  `pick: {name: "items.<id>.system.pick", value, options | null}` when `system.pickKind`, with options from
  `featPickOptions` (phase 1.2) given the preview's proficiencies and the draft's Possessions; `null` means a text
  field.
- `templates/apps/builder/feats.hbs`: in the owned list, after the feat's name line, a select (or text input) for each,
  blank option `spycraft.builder.choose`. The field's `name` is its draft path, so the generic handler saves it. Mirror
  `templates/item/feat.hbs:47`.
- `WARNING_STEPS.featChoice = "feats"`, so an unchosen option blocks in its step (the GC may still override). It's a
  confirm on the review today.
- Tests: smoke in `builder.smoke.js`: take Weapon Focus, `blockingKeys` has `spycraft.warnings.featChoice`, the list
  offers only held proficiencies without Unarmed, picking Handgun clears it and the finished agent's feat has
  `system.pick === "handgun"`. Layout batch: the Feats step with Weapon Focus owned.

### Phase 6: what the sheet and the attack dialog show (issues 10, 11, 14)

Each of 6.1–6.3 stands alone. If one proves larger than a day's careful work, stop, leave it out, and say so in the
hand-off; phases 1–5 don't depend on them.

**6.1 Weapon rows (issue 11).** `attackLabel` (`module/actions/attack/weapons.js:171`) is base attack + attribute +
untrained + Size. Add what always holds with that weapon: the forte (as stacked in phase 1.2) and the modifiers of the
actor's attack rules whose `when` is only about the weapon (keys ⊆ `{weapon}`; Magic Touch), found with the same
`matchWhen` against the weapon's descriptor (`weaponDescriptor`, used in `tests/foundry/m137-fixes.smoke.js`). Do it in
a new `standingAttack(actor, weapon)` → `{bonus, error, threat}` beside `attackBonus`, and leave `attackBonus` as it
is if other callers need the bare number (`grep -rn "attackBonus(" module`). The row's error and threat come from the
weapon's own (`system.errorRange`, `system.threatRange`) changed by weapon-only rules with `field: "error"` or
`"threat"` (One Shot's −2, minimum 0; narrowing as `narrowedError` in `module/rules/core-tables.js` does). Feed both
agent sheets' rows (`weaponRow`, `combatContext`, `templates/actor/agent/modern/weapon-card.hbs`, the Classic record's
attack rows) and the Gear tab's "Attack +N" detail. Smoke: a Sniper 9 with One Shot and the Rifle forte shows
base + Dex + 3 and no error on a bolt-action rifle, and the bare numbers on a pistol.

**6.2 The dialog's read-out (issue 10).** `wireAttackDialog` (`module/actions/attack-dialog.js`) takes one estimate
"as the map stands" and adds only the typed modifier and cover. Read `estimateTargets`
(`module/actions/attack-estimate.js`) and how `rollAttack` turns the form into modifiers (`attackOptions`,
`module/actions/attack/options.js`; `module/rules/combat.js` ~683). Preferred: on every change, re-estimate with the
form's Distance, Aimed, Braced, One hand, Improvised, into/out of melee and trade-off amounts passed as overrides to
the same code the roll uses, so the two can't drift. If the estimate can't take overrides without duplicating the
roll's logic, do the smaller thing: when any of those fields differs from its value at opening, replace the odds with
a line under a new key `spycraft.attack.readoutStale`: `"As the map stood. Your Advanced choices are counted when you
roll."` Smoke: ticking Aimed changes the read-out's bonus by the Aim bonus (or shows the line).

**6.3 Boxes the dialog can settle (issue 14).** In `rollAttack` (~440–460) `offeredRules` come from
`rollRules(actor, "attack" | "damage", attackContext, …).offered`: rules whose `when` the context can't decide. On a
bolt-action rifle against a target 20 ft away the dialog offered "CQB Basics (+1)" twice (though the roll counted it)
and "Soldier of Fortune (+5)" (its `when` is `{action: "autofire"}`). Give `attackContext` the `band` whenever a
target and distance are known, as the final context has it; and drop from the offered list any rule whose
`when.action` names an action not among the dialog's `actions` for this weapon. A rule whose action is available is
decided at the roll from the form's action, not a box: confirm the final context re-reads rules with `action` set
before removing its box. Smoke: the bolt-action dialog has no `featRules.*` box for either; an SMG's Autofire card
still carries Soldier of Fortune's bonus.

### Phase 7: docs

- `docs/design/architecture.md`: under "Character creation (M10)" add the Class step's picks, the feat fields, the new
  warnings and their steps; under the save and class-ability sections, the base/insight split and the core filter;
  `module/rules/ability-picks.js` in the rules list.
- `docs/ROADMAP.md`: one new milestone after M207 (take the next free number; M148–M162 are numbered twice, so check
  the file's own note), "fixes from the Level 20 live test", listing the fourteen and marking what phase 6 left out.
  Update the milestone range in `CLAUDE.md`'s first section and "Where things are".
- `CHANGELOG.md`: lines under the unreleased section, in the file's own voice.

## 4. Verification

After **every** phase:

```sh
npm test                 # vitest; gear-fit and stun-gun tests may time out in a slow full run and pass alone
npm run lint
```

After a phase that touches `module/`, `templates/`, `packs/src` or `tests/foundry`:

```sh
npm run smoke:all -- --changed <the files you changed>   # takes the smoke lock itself; never mkdir Z:\tmp\spycraft-smoke-lock first
```

Send its output to a log (`Tee-Object`), not through `select -last`. A test that fails in a group and passes alone is
a known flake only if `memory/MEMORY.md` lists it; otherwise it's yours.

Per phase, also:

| Phase | Check |
|---|---|
| 1 | `npx vitest run tests/rules/class-numerals.test.js tests/rules/feats/m137-fixes.test.js`; `npm run smoke -- --batch m137-fixes,feats` |
| 2 | `npx vitest run tests/rules/agent.test.js tests/rules/classes.test.js`; `npm run smoke -- --batch builder,layout` |
| 3 | `npx vitest run tests/rules/agent.test.js tests/rules/archetypes.test.js`; `npm run premades -- --check`; `npm run smoke -- --batch builder,archetypes` |
| 4 | `npx vitest run tests/rules/ability-picks.test.js`; `npm run smoke -- --batch "builder,builder-review,archetypes,premades,m104-class-options,layout"`; `npm run premades -- --check` |
| 5 | `npm run smoke -- --batch builder,layout` |
| 6 | `npm run smoke -- --batch "combat,m137-fixes,layout"` plus the batches `--changed` picks |
| end | `npm run smoke:all` (about 10 minutes), `npm run build` |

A plain `npm run smoke` needs the lock by hand: `mkdir Z:\tmp\spycraft-smoke-lock`, run, `rmdir`. Quote comma lists.

**Acceptance, by issue** (each is a test named above unless marked "by hand"):

1. A Sniper 5's rifle attack carries Magic Touch +1, a Sniper 9's +2, a pistol's neither.
2. Rifle forte + Weapon Focus (Rifle) is +1, not +2. Weapon Focus's list on an agent has only held proficiencies and no Unarmed.
3. A Soldier at Level 1 can't be finished (by a player) with Fight On unchosen; the Class step has the select; choosing changes the feat or proficiency count at once.
4. A Soldier of Fortune with two non-Ranged feats is blocked on the Feats step.
5. Weapon Focus's proficiency is chosen on the Feats step, and blocks until it is.
6. Undo asks first; "no" changes nothing.
7. A missing Sharpshooter Basics reads as a class ability's feat.
8. A Fortitude card for an agent with Great Fortitude has no "Origin" line; the total is the same.
9. A Soldier/Scout's Abilities tab and level review don't list Trailblazer; a Scout/Soldier's do.
10. Phase 6.2's smoke.
11. Phase 6.1's smoke.
12. Level 11 of an archetype agent says the plan has ended.
13. No Combat Instincts button on a miss from 20 ft; one on an adjacent miss by 5.
14. "Picks used"; "Fortunes of War I"; no stray feat boxes (6.3).

**By hand, once at the end** (a live sandbox, see `memory/live-sandbox-driver.md`): build a Soldier of Fortune
Soldier to Level 6 into Sniper through the windows and confirm 3, 4, 5, 7 and 9 read sensibly together on the Class and
Feats steps at 720px and 1180px wide.

## 5. Open questions

Each has a default the plan already follows, so work can start; ask Alex only if the default looks wrong once in the
code.

1. **Agents made before this change.** New warnings (`abilityPicksOpen`, `originFeatTree`, `featChoice` in its step)
   will appear on existing agents and block their next level-up for players only where the level brings a *new* one.
   Default: accept; the GC can override, and the warnings are true. Alternative: a one-time migration can't make the
   picks for them.
2. **Should Undo remove the level's feat, focus, proficiency and Interest?** The sheet doesn't record which level
   each came from. Default: confirm and say what stays. Recording the level on each choice would be its own milestone.
3. **Should an unchosen feat pick block?** Default: yes (`featChoice` → Feats step). Some picks name a Possession,
   which is chosen two steps later at creation; the player must come back to Feats. If that's too awkward, keep
   `featChoice` a confirm at creation and blocking only in level mode.
4. **The origin feat rule's lenient arm.** Any held feat of the tree fills the Specialty's slot, even one that also
   fills a class bonus slot. Default: lenient, to avoid false warnings on hand-filled agents. Strict would need every
   slot's fill worked out together in `fitBonusFeats`.
5. **Phase 6.2's depth.** Full re-estimate or the "as the map stood" line? Default: try the full one, fall back.
6. **"Picks used"** as the gear picker's heading, and the lower-case small words in ability names: both are taste.
   Default: as written.
7. **Lightning Reflexes** rolls Initiative twice and keeps the better, but the card doesn't say so. Not in the
   fourteen; say if a note on the card is wanted.
