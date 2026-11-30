# PLAN: M188, half actions left to the GC by default

Written 2026-11-28 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (conventions,
"Layout: words sit in the middle"), then `docs/testing.md`. Line numbers are hints from 2026-11-28; grep for the named
symbol. This file replaces the M187 plan that was here (built; still in git history at `0d003dce`). `CLAUDE.md` cites
`PLAN.md` for M187: step 8 fixes that citation.

Other Claude sessions may be editing this tree. `git status` shows uncommitted gear and agent-file work that isn't
yours (`module/rules/carrying.js`, `templates/actor/agent/modern/gear.hbs`, `tests/foundry/zz-*.smoke.js` and others).
Leave those files' unrelated hunks alone, and don't commit unless Alex asks.

## 1. Goal and constraints

**Alex's request, in his words:** "Does it make sense for us to be tracking each npc/agent's half steps? I don't think
even the dnd5e system does that for Foundry. Would it make more sense to leave that to the GM to just handle on his
own? I fear it creates a lot of clutter and jank."

**Reading of it:** "half steps" means the round's **half actions** (p325, Table 5.15): the dots on each combat tracker
row, the pips in the turn panel, the "used up this round's actions" warning, and the prompt to split a full-action
check. Alex confirmed this on 2026-11-28: half actions, not movement.

**What we build:** the existing budget dial (`budgetDial`, M156: enforce / warn / off) gets a real "off", and off
becomes the default. At off the system shows and says nothing about half actions, and the GC keeps track at the table.
A GC who wants the old behaviour sets the dial to warn or enforce and gets exactly what exists today.

**At off (the new default):**

- no half-action dots on combat tracker rows;
- no half-action caption or pips in the turn panel's strip (`FluidInitiativeApp`);
- no over-budget warning (already so) and no refusal (already so);
- no "split this check over two rounds?" prompt (p326). It is asked from a count the user can no longer see or correct.

**Two refusals that read the count become warnings (Alex, 2026-11-28):** "We should warn but let them still do it if
they really want to, in case there was some mixup on the rules and the GC allows it."

- Fight Defensively after the character has acted this turn (p359) is now warned of and goes through.
- Taking back a Press or Delay after the character has acted since (M153) is now warned of and goes through.
- Both still refuse when the dial is at **enforce**, as now. At warn and at off they warn and proceed. (This is the one
  place off isn't silent: Alex asked for the warning.)
- An undo whose round or turn has moved on (`"moved"`) or that has nothing to take back (`"none"`) is still refused at
  every level: the record can't be restored.

**Hard rules:**

- **Keep counting silently.** `combatant.system.spent`, `actions` and `movedHalves` stay in the data model and are
  written exactly as now. Other rules read them and must keep working at every dial level: Fight Defensively's
  "too late" check (`fightDefensivelyCombatant`), the Press/Delay undo (`turnUndoRefusal`), the "has anyone acted"
  checks (`module/actions/class-dice.js`, `class-play.js`), Joint Action, the attack card's refund (`refundCharge`),
  forfeited halves (`spendForfeitedHalves`), the Incidental refund in `module/actions/exertion.js`. Do not remove,
  rename or gate any write to those fields.
- **Warn and enforce are unchanged**, pixel for pixel and warning for warning.
- **The surprise round's tags stay at every level.** "One action only" and "N actions" in the turn panel's strip are
  the round's rule, not a running count.
- **Forfeit notes stay.** `spendForfeitedHalves` still posts its note ("gives up N half actions"); at off that note is
  how the GC learns of it.
- Two new localization keys (the two "anyway" warnings) and one hint's words change. Edit `languages/en.json` with the
  Edit tool only (LF, no BOM, 2-space, hand-collapsed lines; never rewrite the JSON).
- Say "GC", never "GM", in strings and docs. Tabs, double quotes, LF. System id only through `module/system-id.js`.
- No new chip, pill or button is added, so the `text-centring` skill run is not required. The strip gains a state
  with no budget block, which the layout batch must draw and measure (step 6).

**Non-goals:** removing the dial or the `spent` fields; touching the movement dial, the turn panel's "Moved" facts,
the move ruler or `movedHalves`; changing `actionBudget`, `spendAction` or `budgetRefuses`; migrating worlds (a world
that never set the dial takes the new default; one that set it keeps its choice; nothing is released yet).

## 2. Architecture and file map

One pure predicate, one reader, four call sites.

| File | Change |
| --- | --- |
| `module/rules/dials.js` | New pure export `budgetShown(level)`. |
| `module/actions/dials.js` | `DIALS.budget.default` becomes `"off"`; new export `showsBudget()`; an `onChange` for the budget dial that redraws the tracker and open turn panels. |
| `module/apps/CombatTracker.js` | The half-action dots (about line 188) only when `showsBudget()`. |
| `module/apps/FluidInitiativeApp.js` | Context gains `showBudget`; `pips` is empty when it's false. |
| `templates/apps/fluid-initiative.hbs` | The strip's budget block (lines 65–77) split: caption and pips under `showBudget`, the surprise tags always. |
| `module/actions/combat-actions.js` | `splitSituation` returns null when `!showsBudget()`. `fightDefensivelyCombatant` warns and proceeds below enforce. Comment on `actionUpdate` updated. |
| `module/actions/initiative.js` | `undoTurnChange` warns and proceeds on `"acted"` below enforce; new export `turnUndoOffered`. |
| `module/apps/FluidInitiativeApp.js` | (also) the undo button is offered by `turnUndoOffered`. |
| `languages/en.json` | `spycraft.bookends.settings.budgetDial.hint` (about line 17197) reworded; new `spycraft.combat.fightDefensivelyAnyway` and `spycraft.turnPanel.undoAnyway`. |
| `tests/rules/m156-bookends.test.js` | `budgetShown` and `lateVerdict` cases. |
| `tests/templates.test.js` | The two new keys where their neighbours are listed (about line 502), if that list is by hand. |
| `tests/foundry/helpers.js` | `withSetting` moved here from `m156-bookends.smoke.js` and exported. |
| `tests/foundry/m156-bookends.smoke.js`, `combat.smoke.js`, `m153-turn.smoke.js`, `m142-combat.smoke.js`, `m113-costs.smoke.js`, `layout.smoke.js` | See step 6. |
| `docs/design/architecture.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md` | See step 8. |

No CSS change is expected: `.spycraft-turn-strip` is a wrapping flex row and `.spycraft-turn-strip__state` already
has `margin-left: auto` (`styles/combat-rounds.css` about lines 195–272). Change CSS only if the layout batch finds
something.

**Interfaces:**

```js
// module/rules/dials.js
/**
 * Whether the round's half actions are shown and spoken of at a level of the budget dial (M188): at off the tracker's
 * dots, the turn panel's pips and the split-check prompt all go, and the GC keeps count (p325).
 * @param {unknown} level
 * @returns {boolean}
 */
export const budgetShown = (level) => dialLevel(level, "off") !== "off";

/**
 * What the budget dial does with something done too late in the turn, after the character has acted (Fight
 * Defensively, p359; taking back a Press or Delay): refused at enforce, else warned of and let through, since the GC
 * may allow it (M188). Unlike dialVerdict, off warns too.
 * @param {unknown} level
 * @param {boolean} late
 * @returns {"refuse"|"warn"|"pass"}
 */
export const lateVerdict = (level, late) => (!late ? "pass" : dialLevel(level, "off") === "enforce" ? "refuse" : "warn");

// module/actions/dials.js
/** Whether the round's half actions are shown now (the budget dial above off). */
export const showsBudget = () => budgetShown(dial("budget"));

/** What the budget dial does now with something done after the character has acted (lateVerdict). */
export const lateAction = (late) => lateVerdict(dial("budget"), late);
```

## 3. Steps

Do them in order. Steps 1–5 are the code, 6 the tests, 7 the full verification, 8 the docs.

### Step 1: the predicate (`module/rules/dials.js`, `tests/rules/m156-bookends.test.js`)

- Add `budgetShown` and `lateVerdict` as above, after `budgetRefuses`. Update the file's head comment only if it lists
  the exports.
- In `tests/rules/m156-bookends.test.js`, add two `it`s beside the other dial tests. `budgetShown("enforce")` and
  `("warn")` are true; `("off")`, `(undefined)` and `("nonsense")` are false. `lateVerdict(level, false)` is `"pass"`
  at every level; `lateVerdict("enforce", true)` is `"refuse"`; `("warn", true)`, `("off", true)` and
  `(undefined, true)` are `"warn"`. Import them with the file's other imports.
- Check: `npx vitest run tests/rules/m156-bookends.test.js`.

### Step 2: the default, the reader and the redraw (`module/actions/dials.js`)

- `DIALS.budget`: `default: "off"`. Rewrite its comment: "The round's budget of actions (p325): refuse past it, warn,
  or (the default since M188) show and say nothing, the GC keeping count." Fix the `DIALS` block comment and the file
  head, which both say "the defaults are what the system did before": true of every dial but this one now.
- Import `budgetShown` and `lateVerdict`, and export `showsBudget` and `lateAction` as above.
- Give the budget dial an `onChange`. Add an optional `onChange` to its `DIALS` entry and pass it through in
  `registerDials` (`...(onChange ? { onChange } : {})`). The function:
  ```js
  () => {
  	ui.combat?.render();
  	for (const app of foundry.applications.instances.values()) {
  		if (app.options?.classes?.includes("spycraft-fluid-app")) app.render();
  	}
  }
  ```
  Don't import `FluidInitiativeApp` here: it imports `combat-actions.js`, which imports this file. The class name is in
  `FluidInitiativeApp.DEFAULT_OPTIONS.classes` (line 184); confirm it's still there. `DIALS` is frozen with
  `Object.freeze`, and a function value in it is fine.

### Step 3: the tracker (`module/apps/CombatTracker.js`)

- Import `showsBudget` from `../actions/dials.js`.
- The block commented "The half actions left this round, for the owner and GM (p325)" (about lines 188–196): add
  `&& showsBudget()` to its condition. Read `showsBudget()` once before the row loop into a `const`, next to where
  `operators` is read, not once per row. Update the comment: "…(p325), while the budget dial shows them (M188)."
- The class doc near line 19 lists "the half actions it has left": add "(the budget dial above off)".

### Step 4: the turn panel (`module/apps/FluidInitiativeApp.js`, `templates/apps/fluid-initiative.hbs`)

- In `_prepareContext` (about lines 280–332): `const showBudget = started && showsBudget();`. Put `showBudget` in the
  context. `pips` becomes `showBudget ? Array.from(…as now…) : []`. Leave `oneAction` and `surpriseActions` as they
  are. Import `showsBudget` from `../actions/dials.js`. Keep `#onSpend` and `setSpent`.
- In the template, replace lines 65–77's budget block with this shape (keep every class and attribute that exists now):
  ```hbs
  {{#if started}}
  {{#if showStripBudget}}
  <div class="spycraft-turn-strip__budget spycraft-fluid__budget">
  	{{#if showBudget}}
  	<span class="spycraft-turn-strip__caption">…caption as now…</span>
  	<span class="spycraft-fluid__pips">…each pips / else budgetNone, as now…</span>
  	{{/if}}
  	{{#if oneAction}}…tag as now…{{/if}}
  	{{#if surpriseActions}}…tag as now…{{/if}}
  </div>
  {{/if}}
  <span class="spycraft-turn-strip__state…">…as now…</span>
  {{/if}}
  ```
  with `showStripBudget: showBudget || budget.oneAction || budget.surpriseActions > 1` added to the context, so no
  empty `div` is drawn at off outside a surprise round. Update the strip's template comment (line 59) and the context
  comment ("The round's half actions, spent and left (p325), while the budget dial shows them (M188)…").
- `.spycraft-fluid__budget` sets `justify-content: space-between`; with only a tag inside, check by eye in step 6's
  layout run that the tag sits at the block's start, and if not, leave the rule alone and fix it with the least CSS.

### Step 5: the split prompt (`module/actions/combat-actions.js`)

- `splitSituation` (about line 1570): after the `context.quick || …` guard, add
  `if (!showsBudget()) return null;` with the comment "With the budget dial off nobody sees the count this would ask
  from, so the GC rules on it (M188)." Import `showsBudget` on the existing `./dials.js` import line.
- Leave `finishSplitCheck`, `splitWaiting`, `forfeitNextHalves` and `spendForfeitedHalves` alone: a split started
  before the dial was turned off still finishes.
- `actionUpdate`'s comment (line 174) says "The budget dial at off says nothing (M156)": append "and shows nothing
  (M188); the count is still kept for the rules that read it."
- Do not touch `refusalFacts`, `actionRefusal` or any write of `system.spent`.

### Step 5a: too late becomes a warning (`combat-actions.js`, `initiative.js`, `FluidInitiativeApp.js`, `en.json`)

**Fight Defensively** (`fightDefensivelyCombatant`, `module/actions/combat-actions.js` about line 742). Now:

```js
if (combatant.combat?.started && (system.spent > 0 || system.travelled > 0 || system.attacked)) {
	return warn("spycraft.combat.fightDefensivelyLate", { name: combatant.name });
}
```

Becomes: work out `late` (the same condition), then `const verdict = lateAction(late);`. `"refuse"`: warn
`fightDefensivelyLate` and return, as now. `"warn"`: warn `spycraft.combat.fightDefensivelyAnyway` and carry on to
`beginAction`. Update the function's doc: "…it's too late: refused with the budget dial at enforce, else warned of and
allowed, the GC's call (M188)." Import `lateAction` on the `./dials.js` line.

**The undo** (`module/actions/initiative.js` about lines 289–312). `turnUndoBlock` and the pure `turnUndoRefusal` stay
as they are. Add:

```js
/**
 * Whether the turn panel offers to take back a combatant's last Press or Delay (M153): while nothing refuses it, and
 * after the character has acted too unless the budget dial enforces (M188), when undoTurnChange warns.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
export function turnUndoOffered(combatant) {
	const refused = turnUndoBlock(combatant);
	return !refused || (refused === "acted" && lateAction(true) === "warn");
}
```

In `undoTurnChange`: if `refused === "acted" && lateAction(true) === "warn"`, warn
`spycraft.turnPanel.undoAnyway` and carry on; any other refusal warns `undoRefused.<key>` and returns, as now.
`initiative.js` may already import from `./dials.js`; if not, check that importing it makes no cycle
(`dials.js` imports only `../settings.js`, `../rules/dials.js` and `../system-id.js`).

The take-back restores the count, Press's once a round and the steps delayed (`turnUndoUpdate`). It does not give back
or take away half actions; leave `turnUndoUpdate` alone.

**The button** (`module/apps/FluidInitiativeApp.js` about lines 407 and 427): replace `turnUndoBlock` with
`turnUndoOffered`: `undo: system.turnUndo && turnUndoOffered(combatant) ? t(…) : ""`. Fix the import on line 23. The
template's button (line 115) doesn't change. The budget dial's `onChange` from step 2 already redraws the panel.

**`languages/en.json`**, with Edit, each beside its "refused" neighbour:

- `spycraft.combat.fightDefensivelyAnyway` (after `fightDefensivelyLate`, about line 5441): "{name} has already acted
  this turn, and Fight Defensively is declared at the start of the count (p359). Allowed anyway: the GC's call."
- `spycraft.turnPanel.undoAnyway` (a sibling of `undoRefused`, about line 114, not inside it): "{name} has acted since
  the Press or Delay. Taken back anyway: the GC's call."

`tests/templates.test.js` checks that keys exist and, for some groups, lists them by hand (line 502 lists
`turnPanel.undoRefused`). Add the new keys wherever their neighbours are listed, and run `npm test`.

### Step 6: the hint and the tests

**`languages/en.json`** (`spycraft.bookends.settings.budgetDial.hint`, about line 17197), with Edit:

> "Off, the default, leaves the round's half actions to the GC: no dots in the combat tracker, no pips in the turn
> panel and no warning past them. Warn shows the half actions left and warns past them. Enforce also refuses an
> action the round has none left for, and anything that had to come before the character acted."

**`tests/foundry/helpers.js`:** move `withSetting` (now private in `m156-bookends.smoke.js`, lines 30–44) here,
exported, with its doc comment. `m156-bookends.smoke.js` imports it instead. It needs `SYSTEM_ID`; use the helpers
file's existing import.

**Smoke tests that relied on the old default.** Each wraps only what needs the count shown in
`withSetting("budgetDial", "warn", …)`:

- `tests/foundry/combat.smoke.js`, "Press and Delay from the window" (line 164): the `.spycraft-fluid__pip` count of 3
  at line 174. Wrap the test's body.
- `tests/foundry/m153-turn.smoke.js` (about line 119): `.spycraft-fluid__pip--spent` is used as the redraw signal.
  Wrap the test's body. (The `try/finally` there already restores other settings; nest inside it.)
- `tests/foundry/m142-combat.smoke.js`, "a full-action check with a half action left is split…" (line 178): wrap the
  body. Then add a second test after it, "with the budget dial off a full-action check isn't split (M188)": same
  set-up with `setSpent(combatant, 1)`, the default dial, `fillNext({})`, `rollSkillCheck(agent, "search",
  { check: "perception" })`; expect the returned message to have no `splitCheck` flag and
  `cardState(message)?.check` to be `"perception"`, and `combatant.getFlag(SYSTEM_ID, "forfeitHalves")` to be
  undefined. Don't call `answerDialog`: no dialog may open.
- `tests/foundry/m156-bookends.smoke.js`, "the budget dial refuses at enforce and keeps quiet at off" (line 109):
  rename to "…and shows nothing at off". Add, with the fight still started:
  - at `"off"`: after `await ui.combat.render()` and a `waitFor` on the combatant's row, the row has no
    `.spycraft-fluid-actions`; a panel opened with `FluidInitiativeApp.open(combatant)` has no `.spycraft-fluid__pip`
    and no `.spycraft-turn-strip__budget`, and still has `.spycraft-turn-strip__state`. Close it.
  - at `"warn"`: the row has `.spycraft-fluid-actions`; the panel has 2 `.spycraft-fluid__pip`, both
    `--spent` (the test set `system.spent` to 2).
  - the default: `game.settings.settings.get(`${SYSTEM_ID}.budgetDial`).default` is `"off"`.
  - the redraw: with the panel open at off, `game.settings.set(SYSTEM_ID, "budgetDial", "warn")` then `waitFor` the
    pips to appear without re-opening (proves the `onChange`); restore the setting in a `finally`.
  Find the tracker row as other tests in `tests/foundry` do (grep `data-combatant-id`); the tracker must be the
  sidebar's active tab or popped out for rows to draw, so follow an existing test that reads tracker rows.
- `tests/foundry/m113-costs.smoke.js`, "Total Defense is a full action…, and Fight Defensively only before anything
  else" (line 214). After Total Defense, it expects the `fightDefensivelyLate` warning and no status. Rewrite that
  part in two halves: inside `withSetting("budgetDial", "enforce", …)` the press warns `fightDefensivelyLate` and the
  agent has no `fightDefensively` status; then at the default the press warns `fightDefensivelyAnyway` and the status
  arrives (`waitFor`). The test's last part (reset `spent`, press again, status arrives) then needs the status removed
  first, or drop it if the second half already proves the status; keep whatever the test checks after line 237.
  Rename the test "…and Fight Defensively after acting is warned of, or refused at enforce (p359, p363; M188)".
- `tests/foundry/m153-turn.smoke.js`, "a Delay can't be taken back once a half action is spent" (line 167): at the
  default the undo now goes through. Split it: inside `withSetting("budgetDial", "enforce", …)` the Delay stands at 25
  (as now); then at the default `undoTurnChange` warns `spycraft.turnPanel.undoAnyway` (capture
  `ui.notifications.warn` as the m156 test does, or use the file's `warnedBy` helper if it has one) and the count
  returns to what it was before the Delay. Rename it "a Delay taken back after acting is warned of, or refused at
  enforce (M188)". Add to the same file, or to this test: with the panel open, `spent` 1 and a Delay on record, the
  `[data-action=undoTurn]` button is drawn at the default and gone at enforce.
- Grep `tests/foundry` for anything else that reads the count's UI or its warnings and fix it the same way:
  `spycraft-fluid__pip`, `spycraft-fluid-actions`, `turn-strip__budget`, `overBudget`, `split.title`, `splitCheck`,
  `fightDefensivelyLate`, `undoRefused`, `undoTurn`. As of writing, only the lines above match.

**`tests/foundry/layout.smoke.js`** (the layout rule: cover what you add):

- "the turn panel and the readout's buttons (M153)" (line 3060) draws "the turn panel with a full budget". Set
  `budgetDial` to `"warn"` for the part it has now, so the pips stay measured. Then, before the panel closes, set the
  dial to `"off"`, `waitFor` `.spycraft-turn-strip__budget` to be gone, and `audit("turn panel, budget off",
  app.element)`; expect that audit to measure more than 10 pieces. Restore the dial in the test's cleanup.
- "the Fluid window's surprise round actions tag" (line 2946) runs at the default, now off, and must still find and
  measure the "2 actions" tag. It should pass unchanged; if it doesn't, step 4's template is wrong, not the test.
- The tracker's layout test above line 3056 (grep `ui.combat.popout`): if it measures rows in a started fight, run it
  with the dial at `"warn"` so the dots stay measured, and add one audit at `"off"`.

### Step 7: verify (section 4), fix every finding

### Step 8: docs

- `docs/design/architecture.md`: the "Actions per round" bullet (about line 655): the pips and dots show what's left
  "while the budget dial is at warn or enforce; at off, the default (M188), the count is kept for the rules that read
  it and nothing shows". The "The dials" bullet (about line 7334): add `showsBudget` to the readers, with its four
  users (`CombatTracker`, `FluidInitiativeApp`, `splitSituation`, the dial's `onChange`), and that `budgetDial`
  defaults to off.
- `docs/ROADMAP.md`: add "## M188: Half actions left to the GC by default (built, <date>)" after M187, in the house
  form of M186–M187's entries: what Alex asked, what changed, what stayed (the silent count and why), tests rewritten,
  smoke results. Update the file's milestone range line if it has one.
- `CHANGELOG.md`, under `[Unreleased]`, in the section that holds M156's "The fight's dials" entry (about line 232):
  one bullet in plain words, for a GC: the half-action dots and pips are off unless the GC turns "The round's action
  budget" to Warn or Enforce on the GC Toolkit's Settings page; the system no longer asks to split a full-action check
  while it's off. Amend the M156 bullet's "(enforce, warn or off)" only if it states the default.
- `CLAUDE.md`: change "M187 (… `PLAN.md`) is built and smoke-tested." to cite "`PLAN.md` in git history at
  `0d003dce`"; add "M188 (half actions left to the GC by default: the budget dial's off hides the tracker's dots and
  the turn panel's pips, `PLAN.md`) is built and smoke-tested." once it is; "milestones M0–M187" becomes "M0–M188";
  the first paragraph's "M55–M162" list is not this numbering, leave it.
- Grep `wiki/` and `wiki/shots.json` for "half action" and for a turn-panel or tracker screenshot. If a page says the
  dots or pips are always there, say they show when the dial is on. If a shot shows them, set the dial in that shot's
  set-up or leave the shot and note it in the roadmap entry; don't run `npm run wiki:shots` unless a shot changed.

## 4. Verification and acceptance

Smoke runs take the lock folder `Z:\tmp\spycraft-smoke-lock`; if another session holds it, wait. Known flakes are
listed in the session's memory index; a failure that passes alone with `--grep` is a flake, anything else is yours.

After steps 1–5:

```sh
npm run lint
npm test
```

After step 6, each batch alone:

```sh
npm run smoke -- --batch m156-bookends
npm run smoke -- --batch combat
npm run smoke -- --batch m153-turn
npm run smoke -- --batch m142-combat
npm run smoke -- --batch m113-costs
npm run smoke -- --batch layout
```

Then, since the default changed under every fight in the suite:

```sh
npm run smoke:all
npm run build
```

**Accepted when:**

1. `npm run lint`, `npm test` and `npm run build` pass.
2. The six batches pass; `smoke:all` has no failure beyond the known flakes, each of which passes alone.
3. The layout batch reports no finding, with the limits unchanged, and its turn-panel test measures the strip at both
   warn and off.
4. In a world that never set the dial: a started fight's tracker rows show no `●`/`○` dots; the turn panel's strip
   shows the count, the next count when modifiers are pending, and Acting now / Waiting, with no "Half actions"
   caption; taking a third half action raises no warning; a full-action check with one half action spent rolls at once.
5. With the dial at warn: all of the above come back as they were, without a reload (the `onChange`).
6. At the default and at warn: Fight Defensively after acting warns and applies its status; a Press or Delay taken
   back after acting warns and is taken back, and the panel offers the button. At enforce both are refused as before
   and the button is gone. An undo after the turn has moved on is refused at every level.
7. `git diff` shows no change to any write of `system.spent`, `system.actions` or `system.movedHalves`, and none to
   `module/data-models/combatant.js`, `module/rules/initiative.js`, `module/rules/turn-panel.js` or the movement code
   in `module/actions/exertion.js`.

## 5. Open questions

**Settled by Alex, 2026-11-28:** "half steps" are half actions, not movement; the dial stays and defaults to off; the
two too-late refusals warn and go through (step 5a).

**Still assumed; Alex can overrule either:**

1. **The split-check prompt (p326)** is off with the dial. The alternative keeps offering it at off, from a count
   nobody can see or correct.
2. **Notes about half actions given up** (shedding gear against acid, p335) still post at off, as the GC's reminder.
3. **The too-late warnings also apply at warn, and enforce still refuses.** Alex said "warn but let them"; the plan
   reads the dial's enforce level as the GC choosing to be held to it.
