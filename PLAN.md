# PLAN: fewer options in the roll dialogs, and a modifier guide

Written 2026-11-28 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (legal rules,
conventions, "Layout: words sit in the middle"), then `docs/testing.md` and the "Hover hints" section of
`docs/design/classic-style.md`. Line numbers are hints from 2026-11-28; grep for the named symbol. This file replaces
the M176–M182 plan that was here (built; still in git history at `c9c7558e`). `CLAUDE.md` cites `PLAN.md` for
M176–M182: step 9 fixes that citation.

## 1. Goal & constraints

### What Alex asked for

Alex finds the skill check dialog, and the attack dialog, too complicated: too many options. He asked, in his words:

- He doesn't love the **Check type** dropdown. Is it needed at all? If it only changes the chat message, it isn't
  worth having.
- Consider every other option as carefully. Cut what is unnecessary. The same for attacks.
- If players and GCs need reminding which modifiers exist, show them a **table** instead of a field for each one.

M184 and M185 (built today) already put most options under an "Advanced" fold. This plan does not redo that layout.
It **removes controls**, **hides controls that don't apply to the chosen check**, and **adds a read-only modifier
guide**.

### What Check type does (the answer to Alex's question)

It is not only the chat message. The mode (`active`, `secret`, `passive`) decides:

- who sees the roll: a secret or passive check posts blind, to the GC only (`postCheckCard`, `module/chat/check-card.js`);
- whether 10 or 20 may be taken: a passive check may not (`canTake`, `module/rules/checks.js`);
- whether a character who can't act may make it: only a passive check (`rollSkillCheck`, the `noActions` line);
- what the 4-dice Hail Mary buys (`assembleCheck`).

But the **dropdown** does almost nothing. `checkMode(row, chosen)` uses the player's choice only when the check's row
lists that mode. Of the scripted checks in `module/rules/checks-table.js`, 98 list exactly one mode and 2 list
`["active", "secret"]`. For the 98 the dropdown is ignored without saying so. It matters only for those 2 rows and for
an untyped check. A GC's request and a group role set the mode themselves (`forceMode`). So: the game works the mode
out, says so when the roll is hidden, and offers one tick only where there is a real choice.

### Verdicts: the skill check dialog (`templates/dialogs/check.hbs`)

| Field (`name`) | Verdict | Why |
|---|---|---|
| `check`, `focus`, `dc`, `unnamed` (Modifier) | Keep | The roll itself |
| `retry` | Keep | Set by the game; p104's penalties depend on it |
| `useDisposition` | Keep, **shown only when the chosen check has the `DSP` tag** | It does nothing on any other check |
| `mode` (Check type) | **Cut.** A tick `secret` replaces it, shown only for an untyped check or a row listing both `active` and `secret` | See above |
| `take` | Keep | Taking 10 or 20 is a real choice and changes the time |
| `crossCheck` | Keep, **shown only when the chosen check is a Cross-Check** | Today it shows if any offered check is one |
| `multitasking` | Keep | One modifier can't stand in: it also moves the error range and a threat's cost |
| `opposed` | Keep | Already shown only to a holder of goal dice |
| `doubled` | **Cut** | `ruleCardFields` already doubles from `featRules.effects.doubleBoost` and `doublesDice(actor.system.doubledDice, …)` |
| `forte` | **A tick, not a select** | Only `Boolean(form.forte)` is ever read; which forte is picked changes nothing |
| `synergy` | Keep | The only way to give an untyped check synergy |
| `gearGrade` | Keep, **shown only when the chosen check carries a gear tag** | It does nothing otherwise |
| `madeWith`, `interests`, `interestUse` | Keep | Already shown only when the agent has such items or Interests |
| `discretionary`, `gear`, `morale`, `extraSynergy` | **Cut** | One Modifier field does the work. The game already counts gear from kits, morale from conditions and abilities, synergy from ranks; a GC's request carries its own discretionary modifier. The guide (§2.4) says which is which |
| `bribeInstead` | Keep, **shown only when the chosen check has the `BRB` tag** | Today, picking it on an untagged check refuses the roll |
| `buildSize` | Keep, **shown only when the chosen check is a Project Investment** (`row.pji` low, medium or high) | |
| `hailMaryUntrained`, `hailMaryNoCap` | Keep | Real spends of action dice (p65) |
| `hailMaryActive` | Keep, **shown only when the roll's mode isn't active** | Nothing to buy on an active check |
| Feat boxes, the parts' sections and ticks | Keep | Each is a rule the game can't decide |

A plain Athletics check's fold goes from 13 controls to 5: Roll or take, Multi-tasking, Synergy, and Hail Mary's two.

### Verdicts: the attack dialog (`templates/dialogs/attack.hbs`)

| Field (`name`) | Verdict | Why |
|---|---|---|
| Everything above the fold (`action`, `trick`, their own fields, `distance`, `cover`, `unnamed`, the charge, cruise, lock-on, indirect and aim-at-item fields) | Keep | Each is the attack itself, or already shown only when it applies |
| `aim`, `brace`, `flanking`, `unaware`, `intoMelee`, `outOfMelee`, `calculated` | Keep | Read from the map or the statuses, and the player may correct them |
| `twoHands`, `oneHand`, `thrown`, `finesse`, `convert`, `improvised`, `sneak` | Keep | Real choices, each already shown only for a weapon it fits |
| `discretionary`, `gear`, `morale` | **Cut** | As for the skill check |
| `threatIncrease`, `errorIncrease` | **Cut** | Catch-alls from before the rules were automated; `attackRules.threat` and `.error`, the campaign, the weapon and the conditions now add theirs |
| `doubled` | **Cut** | `doublesDice(actor.system.doubledDice, { attack: true })` covers it |
| Trade-offs (`tradeoff-N`), feat boxes, the target's cover rules | Keep; the trade-offs move to the "This attack" group | The "Bonuses" group has nothing left |

The fold's "Options" group splits in two, so the ticks the map set stand apart from the player's choices (§2.3).

### Verdicts: the Knowledge and save dialogs (`knowledge.hbs`, `save.hbs`)

Cut the named modifier fields (`knowledge.hbs`'s `{{#each modifierFields}}` block; `save.hbs`'s `discretionary`). Keep
the rest. Each gains the modifier guide.

### Hard rules

1. **Every kept field keeps its `name`, element type and values,** except `forte` (select to checkbox) and `mode`
   (gone; `secret` is new). Smoke tests fill fields by name (`tests/foundry/helpers.js` `fill`, which fails on a
   missing field).
2. **A hidden field submits its standard value.** When the wiring hides a control because the chosen check doesn't
   take it, it also resets it (untick; a select to its first option), so nothing stale reaches the roll.
3. **A quick roll gives the same card as before.** `quickForm` (`module/actions/check.js`) builds the form off the
   page and takes its defaults; the wiring doesn't run there (`!root.isConnected`). Every new or changed control's
   default must give what today's default gives.
4. **Nothing in the roll's rules changes** except: `mode.chosen` comes from the new tick; the cut fields read as 0 or
   false. Don't delete `choices.discretionary`, `gear`, `morale`, `extraSynergy`, `threatIncrease` or `errorIncrease`
   from the assembly: the game's own sources still feed them (`requestDiscretionary`, `adjustedMorale`, `campaign.attackThreat`, …).
5. **The GC's request dialog is untouched** (`templates/dialogs/request.hbs`, `module/chat/request-card.js`). It is
   where a GC sets a mode and a discretionary modifier for a roll, and it stays the route for both.
6. **Keep these hooks:** `.spycraft-check-dialog`, `.spycraft-check-dialog--quick`, `.spycraft-check-dialog__odds`,
   `.spycraft-check-dialog__table`, `.spycraft-check-dialog__advanced` and its `-count`, `.spycraft-check-dialog__group`,
   `[data-check-tag]`, `[data-dc-table]`, `[data-skill-bank]`, `[data-show-action]`, `[data-show-trick]`,
   `[data-show-thrown]`, and `.form-group` round each part's section.
7. **Conventions:** tabs, double quotes, LF; `spycraft-` classes; every string in `languages/en.json`, added by hand
   with Edit (the file is hand-collapsed, 2-space, LF, no BOM: never rewrite it as JSON); pure rules in
   `module/rules/` with tests in `tests/rules/` and the book page cited; `SYSTEM_ID` only from `module/system-id.js`.
8. **Legal:** the guide's rows are mechanics (OGL) in our own words. No book sentence, no setting names. Verify each
   number on its cited page in `.extract/pages/NNN.txt` (the file is named by the cited page; don't add the PDF offset).
9. **UI words:** "GC", never "GM".
10. **Hover hints** go on a `span` round a title's words, never on a `label`, `summary`, `fieldset`, `details`, `tr`
    or `li` (`tests/templates.test.js`, "Hover hints").

### Non-goals

- A new layout. The quick roll, the read-out and the Advanced fold stay as M184 and M185 built them.
- Rows in the guide that add themselves to the roll when clicked. The guide is read-only (§5, question 3).
- Hiding attack ticks by the chosen action beyond what `toggleAttackFields` does now.
- Changing `take` into buttons, or any new control type.
- `gear-check.hbs`, `task-check.hbs`, the group check and the conflict dialogs.

## 2. Architecture & file map

### 2.1 Files

| File | Change |
|---|---|
| `module/rules/check-options.js` | **New.** Pure: which fold controls a chosen check takes (§2.2) |
| `tests/rules/check-options.test.js` | **New.** |
| `module/rules/modifier-guide.js` | **New.** Pure: the guide's rows (§2.4) |
| `tests/rules/modifier-guide.test.js` | **New.** |
| `templates/dialogs/parts/modifier-guide.hbs` | **New partial,** `spycraft-modifier-guide` |
| `module/sheets/actor-sheets.js` | Register the partial beside `spycraft-check-readout` (~line 101) |
| `templates/dialogs/check.hbs` | §1's verdicts; the guide; the mode note |
| `templates/dialogs/attack.hbs` | §1's verdicts; the guide; the fold's groups (§2.3) |
| `templates/dialogs/knowledge.hbs`, `templates/dialogs/save.hbs` | Named fields cut; the guide |
| `module/actions/check.js` | `rollSkillCheck`'s context and its reading of `form.secret`; `wireCheckDialog` calls the new wiring; `rollKnowledgeCheck`'s context; `MODIFIER_FIELDS` trimmed if nothing else uses the named entries (grep `modifierFields(`) |
| `module/actions/check-dialog.js` | `wireCheckOptions` (shows, hides and resets by the chosen check), `wireModifierGuide` |
| `module/actions/attack/roll.js` | The dialog's context: `modifierFields`, the guide's rows |
| `module/actions/save.js` | The dialog's context: `range` goes, the guide's rows come |
| `module/settings.js` | One client setting, `modifierGuideOpen`, registered as `checkAdvancedOpen` is (~line 238) |
| `styles/rolls.css` | The guide's table, the mode note |
| `languages/en.json` | §2.5 |
| `tests/foundry/*.smoke.js` | Fills of cut fields rewritten (§3 step 6); new tests (step 7) |
| `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md`, `docs/design/architecture.md`, `wiki/` | Step 9 |

### 2.2 `module/rules/check-options.js` (pure, no Foundry globals)

```js
/**
 * Which of the roll dialog's controls the chosen check takes. A control not listed is always shown.
 * @param {object|null} row The Table 2.9 row, or null for an untyped check.
 * @param {object} [context]
 * @param {string|null} [context.forced] A mode the GC's request or a group role sets.
 * @param {string} [context.mode] The mode the roll would be made in (checkModeFor's answer).
 * @param {boolean} [context.crossCheck] crossCheckFor(row, effects, group).
 * @param {string[]} [context.tags] The tags the check carries as made: the row's, plus those it gains.
 * @param {boolean} [context.bribeable] The roll may be swapped for a Bribe at all (rollSkillCheck's `bribeable`, less its tag test).
 * @param {boolean} [context.building] The roll sizes its own investment (not a Complex Task's).
 * @returns {{secret: boolean, crossCheck: boolean, useDisposition: boolean, gearGrade: boolean, bribeInstead: boolean,
 *   buildSize: boolean, hailMaryActive: boolean}}
 */
export function checkOptionsShown(row, context = {}) {}

/** @returns {boolean} Whether the player may choose to roll in secret: no forced mode, and an untyped check or a row
 *  listing both "active" and "secret". */
export function secretIsChoice(row, forced = null) {}
```

Rules, each with the predicate `rollSkillCheck` uses today so the dialog and the roll agree:

- `secret`: `secretIsChoice(row, forced)`.
- `crossCheck`: no forced mode, `context.crossCheck`, and the row doesn't list `active` (as the roll's own line does).
- `useDisposition`: `tags` includes `DSP`.
- `gearGrade`: `tags` includes `GER` or `GRO` (the tags `module/actions/check.js` ~line 1182 tests; grep `"GER"` and
  use the same list, exported from one place).
- `bribeInstead`: `context.bribeable` and `tags` includes `BRB`.
- `buildSize`: `context.building` and `row.pji` is `low`, `medium` or `high`.
- `hailMaryActive`: `context.mode` is not `active`, and no forced mode… **check `assembleCheck` first**: if a forced
  mode can still be bought active, drop the forced-mode clause. Match the rule, not this sentence.

### 2.3 Template changes

**`check.hbs`**

- Remove the `mode` form group, the `doubled` tick, and the `spycraft-check-dialog__modifiers` fieldset of named fields.
- `forte`: `<label class="checkbox"><input id="spycraft-check-forte" type="checkbox" name="forte"> <span data-tooltip="{{forteHint}}">{{localize "spycraft.check.forte"}}</span></label>`,
  in the `bonuses` group's own `div.spycraft-check-dialog__ticks`, under `{{#if forteHint}}`. `forteHint` is
  `spycraft.check.forteHint` with the agent's fortes joined by commas. Confirm `Boolean(form.forte)` reads an unticked
  box as false in both `formDialog` and `quickForm`.
- `secret`: `<label class="checkbox"><input id="spycraft-check-secret" type="checkbox" name="secret"> <span data-tooltip="{{localize 'spycraft.check.secretHint'}}">{{localize "spycraft.check.secret"}}</span></label>`,
  first among the `made` group's ticks, under `{{#unless forceMode}}`.
- **The mode note:** `<p class="hint spycraft-check-dialog__mode-note" hidden></p>` straight under the Check row (and
  under Focus when it shows). The wiring fills it with `spycraft.check.modeNote.secret` or `.passive` when the roll
  would be hidden, and hides it for an active one. With `forceMode`, the existing `forceModeHint` line stands and the
  note stays hidden.
- Wrap each conditional control so it can be hidden as one piece, with `data-option="<name>"` on its `.form-group`,
  `label.checkbox` or live row: `secret`, `crossCheck`, `useDisposition`, `gearGrade`, `bribeInstead`, `buildSize`,
  `hailMaryActive`.
- The guide (§2.4) goes straight under the Modifier row, above the live rows.
- Update the file's opening comment.

**`attack.hbs`**

- Remove the `{{#each modifierFields}}` labels, `threatIncrease`, `errorIncrease`, and the `doubled` tick with its
  `div.spycraft-check-dialog__ticks`.
- Delete the `bonuses` group. Move the trade-offs fieldset to the top of the `thisAttack` group.
- Split the `options` group in two, keeping every label's markup and conditions:
  - `data-group="situation"`, title `spycraft.attack.groups.situation`: `aim`, `brace`, `calculated`, `flanking`,
    `unaware`, `intoMelee`, `outOfMelee`.
  - `data-group="handling"`, title `spycraft.attack.groups.handling`: `twoHands`, `oneHand`, `thrown`, `finesse`,
    `convert`, `improvised`, `sneak`.
  Both keep the class `spycraft-attack-dialog__options` on their inner `div` (the layout smoke test and CSS use it).
- The guide goes straight under the Modifier row.

**`knowledge.hbs`, `save.hbs`**: remove the named fields and the group that held only them; add the guide under the
Modifier row. Fix `spycraft.check.modifierHintSave` and any other hint that says the named ones are under Advanced.

### 2.4 The modifier guide

A fold of its own, closed by default, remembered per client:

```hbs
<details class="spycraft-check-dialog__guide">
	<summary><span class="spycraft-check-dialog__guide-title">{{localize "spycraft.check.guide.title"}}</span></summary>
	<table class="spycraft-check-dialog__guide-table">
		<thead><tr><th scope="col">{{localize "spycraft.check.guide.what"}}</th><th scope="col">{{localize "spycraft.check.guide.amount"}}</th><th scope="col">{{localize "spycraft.check.guide.who"}}</th></tr></thead>
		<tbody>{{#each guideRows}}<tr><th scope="row">{{label}}</th><td>{{amount}}</td><td>{{who}}</td></tr>{{/each}}</tbody>
	</table>
	<p class="hint">{{localize "spycraft.check.guide.stacking"}}</p>
</details>
```

The third column tells the reader what to do, in one of three phrases: **Counted for you**, **Type it in Modifier**,
**A box under Advanced**. That column is the point: it shows that most modifiers need no action.

`module/rules/modifier-guide.js`:

```js
/** @typedef {{key: string, amount: string, who: "counted"|"type"|"advanced", page: number}} GuideRow
 *  `key` names `spycraft.check.guide.rows.<key>`; `amount` is ready to print ("−4 to +4", "+1", "−2 / −6"). */

/** @param {"check"|"knowledge"|"save"|"attack"} kind @returns {GuideRow[]} */
export function modifierGuide(kind) {}
```

Build each amount from the constant the rules already export, not a literal, wherever one exists (`MODIFIER_TYPES` in
`module/rules/modifiers.js` for the named types' ranges; the attack constants in `module/rules/combat.js`; grep for
each). Use the minus sign `signed` emits (`module/i18n.js`). Rows to start from; the numbers below are the ones
`languages/en.json`'s hints already state, so they are a cross-check, not a source. Verify each on its page and drop
any row whose number you can't confirm:

| Kind | Rows (`who`) |
|---|---|
| `check` | GC's call −4 to +4 (`type`; "a GC's request brings its own"); gear −4 to +4 (`counted` from a kit or the Gear choice); morale −4 to +4 (`counted`); synergy up to +5 (`counted`); conditions (`counted`); a target's disposition (`counted`); no gear for a gear check −4 (`counted`); multi-tasking −5 synergy and +3 error range (`advanced`); anything else (`type`) |
| `knowledge` | GC's call; synergy (`counted`); anything else (`type`) |
| `save` | GC's call; cover on a Reflex save (`advanced`); conditions (`counted`); anything else (`type`) |
| `attack` | range (`counted`); cover (`counted`, above the fold); aimed +1, braced +1, flanking +2 melee / +1 ranged, firing into or out of melee −4 and +2 error range (`counted`, "ticked from the map; correct them under Advanced"); 2-handed weapon in one hand −4, thrown −2 / −6, switched damage −4, improvised −2 and +1 error range (`advanced`); GC's call −4 to +4 (`type`); anything else (`type`) |

The stacking line (`guide.stacking`), in our own words: named bonuses of one type don't add up, so only the best
bonus and the worst penalty of a type count, and the game has already counted its own; unnamed ones all add. Check
this against `module/rules/modifiers.js`'s stacking function and its cited page before writing it.

Each dialog's context gets `guideRows`: `modifierGuide(kind)` mapped to `{ label, amount, who }` with the words
localized. `wireModifierGuide(root, dialog)` in `check-dialog.js`: opens it as `SETTINGS.modifierGuideOpen` says,
saves on the user's toggle, calls `dialog?.setPosition?.({ height: "auto" })`. It is not part of the Advanced fold,
holds no `[name]` control, and so never counts as "changed".

### 2.5 `languages/en.json`

New, under `spycraft.check` unless said:

| Key | Text |
|---|---|
| `secret` | Roll in secret |
| `secretHint` | Only the GC sees the result. Most checks set this themselves; this one leaves it to you. |
| `modeNote.secret` | A secret check: only the GC sees the result. |
| `modeNote.passive` | A passive check: only the GC sees the result, and you can't take 10 or 20. |
| `forte` | (existing key, reworded) A forte applies (+1) |
| `forteHint` | Your fortes: {fortes}. Only one counts on a check. |
| `guide.title` | What modifies this roll |
| `guide.what`, `guide.amount`, `guide.who` | Modifier / Amount / What to do |
| `guide.counted`, `guide.type`, `guide.advanced` | Counted for you / Type it in Modifier / A box under Advanced |
| `guide.stacking` | (§2.4) |
| `guide.rows.<key>` | One per row |
| `spycraft.attack.groups.situation` | As the map stands |
| `spycraft.attack.groups.handling` | How you attack |

Reword `modifierHint`, `modifierHintAttack`, `modifierHintSave`: "Any modifier the game hasn't counted. The guide
below lists what it has."

Delete once nothing uses them (grep `module`, `templates`, `tests`, `wiki` for each first): `spycraft.check.mode`,
`modeHint`, `doubled`, `doubledHint`, `doubledAccurate`, `extraSynergyHint`, `noForte`, `modifiersLegend`,
`spycraft.attack.threatIncrease`, `threatIncreaseHint`, `errorIncrease`, `errorIncreaseHint`, `spycraft.attack.options`,
`spycraft.check.groups.bonuses` (if no dialog keeps a Bonuses group). **Keep** `spycraft.check.modes.*` (the card, the
request dialog and the mode note use them) and `spycraft.check.modifiers.*` and `spycraft.check.types.*` (the card and
the read-out label modifiers with them).

## 3. Steps

Do them in order. Run `npm run lint` and `npm test` after every step.

**Step 1. Baseline.** Before any edit: `npm test`, `npm run lint`, then
`npm run smoke -- --batch rolls,tables,check-fields,check-tags,check-dcs,layout,m113-costs,m146-weapons` and note the
failures. A failure here is not yours; the project memory lists known flakes (re-run one alone with `--grep`). Smoke
runs take the lock folder `Z:\tmp\spycraft-smoke-lock`; another session may hold it. Other sessions may be editing
`languages/en.json`, `styles/` and the tests at the same time: make small edits, and read a file again before
editing it if a while has passed.

**Step 2. Pure rules.** Create `module/rules/check-options.js` and `module/rules/modifier-guide.js` with their tests:

- `checkOptionsShown`: an untyped check; a one-mode row; an `["active", "secret"]` row; each with and without a
  forced mode; each tag on and off; `pji` set and null; `mode` active and secret for `hailMaryActive`.
- `secretIsChoice`: the same three rows, forced and not. Add a test that walks every row of
  `module/rules/checks-table.js` and expects the choice only on rows listing both modes.
- `modifierGuide`: every kind returns rows; every row has a known `who` and a page; no two rows of a kind share a key;
  amounts built from `MODIFIER_TYPES` match it.
- Extend `tests/templates.test.js`' localization checks, or add a case, so every `guide.rows.<key>` a row names
  exists in `en.json`.

**Step 3. The skill check dialog.**

- `templates/dialogs/check.hbs`: §2.3. `templates/dialogs/parts/modifier-guide.hbs`: §2.4. Register the partial.
- `module/actions/check.js`, `rollSkillCheck`'s context: remove `modeOptions`, `modifierFields` and `forteOptions`;
  add `forteHint` (empty with no fortes) and `guideRows`. Keep `quickModifier`.
- After the dialog: `mode: { forced: forceMode, crossCheck, chosen: form.secret ? "secret" : undefined }`. With
  `chosen` undefined, `checkMode` gives an untyped check `active` and a row its first mode, as the old default
  (`"active"`) did for every row that lists `active` first or doesn't list it. Confirm no row lists `active` second
  (the step 2 test can assert it); if one does, pass its first mode explicitly.
- Remove `doubled: Boolean(form.doubled)` from the `ruleCardFields` call (its parameter defaults to false; drop the
  parameter if nothing else passes it).
- `choices.discretionary` stays `requestDiscretionary(form, request)`; `gear`, `morale`, `extraSynergy` stay
  `num(form.…)`, which is 0 for a missing field. Confirm `num(undefined)` is 0.
- `module/actions/check-dialog.js`, `wireCheckOptions(root, read)`: `read()` returns `checkOptionsShown`'s result for
  the dialog as it stands. For each `[data-option]`, set `hidden` and, when hiding, reset its control (hard rule 2)
  without dispatching an event. Returns `{ refresh }`.
- `wireCheckDialog` (~line 950): build `read` from what it already has: `chosen()`, `findCheck`, `rulesOf().effects`,
  `forcedMode`, the gained tags (`extraTags`), `checkModeFor(effects, { forced, row, chosen: secret ? "secret" : undefined })`,
  `crossCheckFor`. `rollSkillCheck` passes it `bribeable` (without the tag test), `building` and `group` in its options
  object. In `update`, the order is: parts' `refresh`, then `wireCheckOptions`' refresh, then the mode note, then the
  read-out, then the fold's refresh (so a just-hidden control isn't counted). Fill the mode note from the same mode.
- Call `wireModifierGuide`. Add the setting.
- `rollKnowledgeCheck` and `knowledge.hbs`: named fields out, `guideRows` in. Read its form handling (~line 2293) and
  leave `num(form.…)` reads as they are.
- `module/actions/save.js` and `save.hbs`: the same.

  Check: `npm test`; `npm run smoke -- --batch rolls,check-fields,check-tags,check-dcs,tables`. Expect failures only in
  tests that fill a cut field; list them for step 6.

**Step 4. The attack dialog.**

- `templates/dialogs/attack.hbs`: §2.3.
- `module/actions/attack/roll.js`: remove `modifierFields` from the context (keep `quickModifier`); add `guideRows`;
  remove the `accurate` context key if only the `doubled` tick read it; find what `form.doubled` fed (~line 1182) and
  pass false, or drop the parameter as in step 3. Leave `num(form.threatIncrease)`, `num(form.errorIncrease)`,
  `num(form.discretionary)`, `num(form.gear)`, `num(form.morale)` or delete just those terms; either way the sums' other
  terms stay.
- `module/actions/attack-dialog.js` and `module/actions/attack-estimate.js`: grep for the cut names and remove reads of
  them from the read-out's inputs.
- The fold's count and self-opening work by group and `[name]`, so the new groups need no wiring. Confirm the fold
  still opens itself when the map ticks Flanking or a weapon ticks One hand.

  Check: `npm test`; `npm run smoke -- --batch layout` and the attack batches named in step 6.

**Step 5. CSS** in `styles/rolls.css`, scoped under `.spycraft-check-dialog--quick`:

- `.spycraft-check-dialog__guide`: a summary styled as the Advanced fold's (reuse its rules by adding the selector to
  them, not by copying), with the same caret and focus ring.
- `.spycraft-check-dialog__guide-table`: full width, hairline rules between rows (`--spycraft-rule`), head cells small
  capitals, numbers `tabular-nums`, the third column muted. Cells set `vertical-align: middle`. No fixed height: a
  row's words may wrap at the dialog's width.
- `.spycraft-check-dialog__mode-note`: as the dialog's live rows (the amber left edge on `--spycraft-faint`), since it
  says something the game decided.
- `[data-option][hidden] { display: none; }` if a flex or grid rule on those elements would otherwise show them.
- Centring rules (CLAUDE.md): rows set `align-items: center` and space with `gap`; a trimmed box
  (`text-box: trim-both cap alphabetic`) is `inline-block`, never flex or grid; a tick and its words are one `label`.
  Don't raise any audit limit.
- Delete rules left without a target (`.spycraft-attack-dialog__columns` if only the cut fieldset used it; grep first).

**Step 6. Tests that fill cut fields.** `fill` fails on a missing field. Grep `tests/foundry` for each cut name used
as a fill key (`mode`, `doubled`, `discretionary`, `gear`, `morale`, `extraSynergy`, `threatIncrease`,
`errorIncrease`, `forte`) and fix each. Many hits for `mode:` and `gear:` are other things (a group's mode, an item's
data): read each. Known on 2026-11-28:

| Test | Uses | Rewrite |
|---|---|---|
| `check-fields.smoke.js` ~49 | `mode: "active"` on Falsify/Disguise | Drop it (unticked `secret` is active there); add the reverse case with `secret: true` and expect a blind card |
| `rolls.smoke.js` ~147 | `doubled: true` | Give the actor a doubling the game reads (`system.doubledDice`, or a rule with `doubleBoost`; see `doublesDice` in `module/rules/`) and expect `perDie` 2 |
| `rolls.smoke.js` ~177, ~530 | `discretionary`, `morale` | `unnamed`; update the expected read-out and count |
| `m146-weapons.smoke.js` ~205–231 | `discretionary: -40` to force a miss | `unnamed: -40` |
| `m113-costs.smoke.js` ~93–117 | `errorIncrease` to widen the error range | Widen it at a source the game reads: the weapon's `system.addedError` |
| `rolls.smoke.js` M184 test, `layout.smoke.js` M184 and M185 tests | Counts of fold controls and measured rows | New numbers; say why in the assertion's message |

Vitest: `tests/templates.test.js` may list the dialogs' fields or keys; fix what the cuts break without weakening a
rule.

**Step 7. New smoke tests.**

- `tests/foundry/rolls.smoke.js`, "the roll dialog shows only what the check takes": (a) a one-mode active check
  shows no `secret` tick and no mode note; (b) a secret check shows the note, and its card posts blind; (c) an untyped
  check shows the tick, and ticking it posts blind; (d) changing the check from a Bribe-tagged one to an untagged one
  hides Bribe instead and resets it, and the fold's count drops; (e) the Gear select shows only for a gear-tagged
  check; (f) `hailMaryActive` shows only when the mode isn't active; (g) a quick roll (no dialog) of a secret check
  still posts blind; (h) the guide opens, lists its rows, saves `modifierGuideOpen`, and the next dialog opens with
  it open. Reset both settings in cleanup.
- `tests/foundry/layout.smoke.js`: extend the M184 and M185 tests to audit each dialog a third time with the guide
  open, and assert the measured count rises. The batch already draws every file in `templates/dialogs`; check how it
  treats `templates/dialogs/parts` (line ~2665) and give the new partial stand-in rows if it draws it.
- Use the helpers (`fillNext`, `change`, `withDice`, `releaseTargets`, `createInOrder`); wait for flags, not only
  statuses; call `releaseTargets()` before a check that must have no target.

**Step 8. Verify the whole thing** (§4).

**Step 9. Docs.**

- `docs/ROADMAP.md`: a new milestone numbered one above the highest there when you write it (M186 on 2026-11-28, but
  another session's plan, `PLAN-turn-panel.md`, may take it first), "built", with what was cut, what is shown by
  check, the guide, the batches run and every departure from this plan.
- `CHANGELOG.md`, `[Unreleased]`: one entry, including that the named modifier fields and Check type are gone and
  where their work went.
- `CLAUDE.md`: the milestones paragraph (M176–M182 cite `PLAN.md`: change that to "`PLAN.md` in git history at
  `c9c7558e`"), a sentence for this milestone citing `PLAN.md`, and "Where things are" (`milestones M0–M…`).
- `docs/design/architecture.md`: grep `Check type`, `forte, synergy, gear`, `checkAdvancedOpen`, `modifierFields`;
  update the roll dialog's description (~lines 437, 1463–1468) and add `check-options.js` and `modifier-guide.js`.
- `wiki/` and `wiki/shots.json`: grep `Check type`, `Roll or take`, `discretionary`, `Threat range`; update the words,
  and re-shoot any shot of a roll dialog with `npm run wiki:shots -- --only <names>`.
- Don't commit unless Alex asks.

## 4. Verification & acceptance criteria

All must pass:

```sh
npm run lint
npm test
npm run build
npm run smoke -- --batch layout
npm run smoke -- --batch rolls,tables,check-fields,check-tags,check-dcs,m141-checks,m44-checks,hints
npm run smoke:all        # failures are re-run alone, which tells flaky from failing
```

Then the `text-centring` skill's measurement at 1×, 1.25× and 1.5× on the four dialogs with the guide open and the
fold open, in both themes (the layout batch measures at 1× only).

Acceptance:

1. No dialog has a Check type control. `grep -rn 'name="mode"' templates/dialogs/check.hbs` finds nothing.
2. A scripted secret or passive check says so in the dialog before it's rolled, and posts blind. An untyped check
   and the two-mode rows offer "Roll in secret"; no other check does.
3. A roll made without touching the dialog, and a quick roll, give the same card as before this work for the same
   dice (`withDice`), for: a plain active check, a secret check, a Gear check with a kit, an attack on a flanked target.
4. The named modifier fields, Threat range +, Error range + and Doubled action dice are in no roll dialog. A GC's
   request with a modifier still adds it as discretionary on the card.
5. Changing the chosen check hides, resets and stops counting every control that check doesn't take.
6. The guide shows in all four dialogs, is closed by default, remembers its state per client, and every number in it
   is confirmed on its cited page. Record the pages checked in the roadmap entry.
7. A plain Athletics check's open fold holds 5 controls (was 13). Record the before and after counts for one check
   and one attack in the roadmap entry.
8. The layout batch reports no finding and measures the guide's rows; centring passes at all three scales; no audit
   limit was raised.
9. `npm run overlap` reports nothing new for the guide's strings.

Report honestly: list every smoke failure with whether it failed alone, and each test rewritten in step 6 with what
it now proves.

## 5. Open questions

Each has a default, so none blocks the build. Alex may overrule.

1. **An untyped passive check.** The dropdown let a player make an untyped check passive. The tick offers only
   secret. Both post blind; they differ in that a passive check can't take 10 or 20 and may be made by a character who
   can't act. A GC's request can still set passive. Default: accept the loss.
2. **Typed modifiers by hand.** With the named fields gone, a hand-typed bonus is always unnamed, so it stacks with
   everything; a gear bonus typed on top of a kit's adds where the book would count only the better. The guide's
   stacking line tells the player to type only what the game hasn't counted. The alternative is a small type select
   beside the Modifier field. Default: one unnamed field.
3. **A guide you can click.** Rows could add their amount to the roll when clicked. Most rows are counted already or
   are ranges, so few could. Default: read-only.
4. **Threat range + and Error range + on attacks.** Cut as catch-alls. A GC who wants to widen a range for one attack
   has no field for it afterwards. Default: cut. (The check card's own GC controls, if any, are unchanged.)
5. **Doubled action dice.** Cut on the strength of `doublesDice` and `doubleBoost` covering every source. If step 6's
   rewrite finds a doubling the game can't read, keep the tick for that dialog and say so.
6. **Where the guide sits.** Default: a fold under the Modifier row in each dialog. Alternatives: a button that opens
   it as its own small window, or a page in the GC Toolkit.
7. **Aim and Brace ticks.** Kept, since the player may correct what the statuses say. If Alex would sooner have the
   statuses be the only truth, they could go too.
