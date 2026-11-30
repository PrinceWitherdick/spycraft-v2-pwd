# PLAN: M193, the turn panel: three to a row first, then (if Alex says) fewer buttons

**Phase A grew (2026-11-29):** on seeing it, Alex asked for a shorter panel using the width. The panel is now 880px in
three columns with the folds open, Weapons over Special attacks in the first (`docs/ROADMAP.md`, M193). Where Phase B's
text below gives 360px, four closed folds or line numbers, read the working tree instead.

**Build Phase A only, then stop.** Phase A is the layout change (section 3, steps A1–A4). Phase B, the removals, is
written out below so Alex can decide on it after looking at Phase A. Don't start it until he says to.

Written 2026-11-29 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (conventions,
"Layout: words sit in the middle"), then `docs/testing.md`. Line numbers are hints from 2026-11-29; grep for the named
symbol. This file replaces the M189 plan that was here. That plan was never committed, so it was copied to
`docs/plans/m189-npc-menu.md` before this was written; step A4 fixes `CLAUDE.md`'s citation.

Other Claude sessions are editing this tree. `git status` shows uncommitted work that isn't yours, some of it in files
this plan touches (`module/apps/FluidInitiativeApp.js`, `templates/apps/fluid-initiative.hbs`, `styles/combat.css`,
`languages/en.json`, `tests/foundry/layout.smoke.js`, `combat.smoke.js`, `m153-turn.smoke.js`, `tests/templates.test.js`).
Build on the working tree as it stands, leave unrelated hunks alone, and don't commit unless Alex asks. `docs/ROADMAP.md`
ends at M192 as of writing. If M193 is taken by then, take the next free number and use it everywhere this plan says
M193.

## 1. Goal and constraints

**Alex's request, in his words:** "The Turn modal is pretty busy. Are all these buttons necessary? By that I mean, do
they do more mechanically than just 'Spend a half action' or whatever? If not, I'd like to leave those to the GM to
cover. We have to be careful to not be jank."

**The "Turn modal"** is the turn panel: `FluidInitiativeApp` (`module/apps/FluidInitiativeApp.js`), drawn by
`templates/apps/fluid-initiative.hbs`. Alex's screenshot showed it for an agent on their turn with all four folds open:
Weapons, then the folds Special attacks, Move and stance, Prepare and defend, and Initiative.

**The answer to his question, from reading every handler (2026-11-29).** Since M188 the half actions are neither shown
nor warned about by default, so a button whose only effect is charging its time now does nothing a user can see. Almost
no button is like that. Each was put to one test: *beyond charging its time, does it change anything the rules read,
that nothing else already on the panel does?*

| Control | What it does beyond its time | Verdict |
| --- | --- | --- |
| Weapon rows, Unarmed, reload icon | Open the attack dialog (Shift: roll its defaults); reload moves ammunition. | Keep |
| **Grapple, Disarm, Coup de Grace, Cover Fire, Suppressive Fire** (Special attacks fold) | Nothing of their own. `attackOn` calls `rollAttack` with `preset: { action }`, which only sets the Action field of the same dialog the weapon rows open. That field lists the same actions (`ATTACK_ACTIONS`, filtered in `module/actions/attack/roll.js` about line 434). | **Remove** |
| Offer stand offs (tick, in that fold) | Sets `combatant.system.standOffAsk`, which `offerStandOff` reads (p361). The only way to turn the question back on after "Don't ask me this fight". | Keep, **move** |
| Crouch, Drop Prone, Stand Up | Add or remove the crouched/prone statuses (real modifiers), and swap one for the other. | Keep |
| Bull Rush, Feint, Taunt, Threaten, Tire, Trip | `startManeuver`: an opposed check on a contest card, with its results applied. The panel is the only way to start one. | Keep |
| Withdraw | Sets `withdrawing` and `movedHalves`: the move that follows is free, held to the rule and not stopped by opponents (`exertion.js`). | Keep |
| Aim, Brace | Aim: +1 to the count, +1 to attacks on the target while it stays put. Brace: the braced status and its cone, +1 to the count. | Keep |
| Anticipate, Diversion | A Sense Motive check giving a dodge bonus; an opposed Bluff contest that costs the target Initiative. | Keep |
| Total Defense, Fight Defensively | Statuses with dodge bonuses and penalties; Total Defense also takes in its Standard Move. | Keep |
| Ready, Trigger, Cancel | Ready is a flag and a reminder. Trigger drops the count to the trigger's at the round's end (fluid only); Cancel rolls the Reflex save (DC 15). | Keep (open question 1) |
| Regroup, Refresh | Regroup raises the count (in the static variant too). Refresh offers the action-die heal next round. | Keep |
| Press, Delay, Joint Action, take-back | Move the count, give the extra half action, tie teammates' counts. | Keep |
| **"Slowed by terrain −2", "Stand Off −5"** (chips under the round's modifiers) | File a Table 5.2 modifier by hand. The system files both itself when they happen: `answerOffer` in `module/actions/stand-off.js` (about line 112) on a stand off accepted, `onMoveToken` in `module/actions/exertion.js` (about line 189) on a move over a slowing surface. A press on the chip after either counts it twice. | **Remove** |
| Other change (label, amount, +) | A modifier typed by hand. The GC's and the player's catch-all. | Keep |
| Half-action pips | Already hidden unless the budget dial is above off (M188). | No change |
| Exerted tick, condition chips, reminders | Corrections and information. | Keep |

**What we build first (Phase A): a layout change** (Alex, 2026-11-29: "lets do the layout change too", then "just do
the layout change first and then stop so I can take a look"). The Move and stance fold is laid out three buttons to a
row, without the icon every button in it repeats. No button is removed. For a standing agent on their turn the fold
goes from five rows to three:

```
before                              after
[icon Crouch    ][icon Drop Prone]  [Crouch   ][Drop Prone][Withdraw]
[icon Bull Rush ][icon Feint     ]  [Bull Rush][Feint     ][Taunt   ]
[icon Taunt     ][icon Threaten  ]  [Threaten ][Tire      ][Trip    ]
[icon Tire      ][icon Trip      ]
[icon        Withdraw            ]
```

The Prepare and defend fold keeps two to a row and its icons: its labels are too long for a third of 360px ("Fight
Defensively", "Total Defense"), and its icons differ button to button, so they carry something.

**What Phase B would build, if Alex decides to drop the buttons marked Remove:** the panel loses the Special attacks
fold (five buttons and a heading) and the two modifier chips. The stand-off tick moves to the foot of the Prepare and
defend fold. Three folds remain: Move and stance, Prepare and defend, Initiative. Nothing any rule reads changes. With
both phases an open panel's button rows go from thirteen (the screenshot) to seven; Phase A alone takes them to eleven.

**Hard rules** (the layout rules bind Phase A; the rest bind Phase B):

- **Phase A removes nothing.** After it the panel has every control it has now.
- **Prove the five are shortcuts before removing them** (step 1). If any of them can't be reached from a weapon row's
  dialog, leave the Special attacks fold as it is, do the rest of the plan, and say so in the roadmap entry.
- **No rules or handler changes outside the panel.** Don't touch `rollAttack`, `ATTACK_ACTIONS`, `addFluid`,
  `fluidUpdate`, `stand-off.js`, `exertion.js`, `module/data-models/combatant.js` or any `ACTIONS` entry.
  `rollAttack`'s `preset.action` stays: grapple, disarm and command code use it.
- **`standOffAsk` keeps working exactly as now:** same field, same handler (`#onStandOffAsk`), same default
  (`standOffAsked`), same tick drawn only while the fight is started and the combatant has an actor.
- **The labels `spycraft.combat.events.terrain` and `.standOff` stay** in `languages/en.json`: `fluidLabel` uses them
  for the entries the system files. Only the buttons go.
- **Every other button keeps its action, data attributes, tooltip, drag-to-hotbar and greying.** Outside the Move and
  stance fold nothing moves in Phase A. Inside it only the order and grouping in step A1 change.
- **No label is ever clipped, wrapped or ellipsised.** A button in a three-across row keeps its natural minimum width
  (`min-width: auto`, the flex default; don't set `min-width: 0` or `overflow: hidden`). If a label is too wide for a
  third (another language, a narrower window), the row wraps to two across by itself. A row's last buttons stretch to
  fill it, as they do now.
- **Buttons never pop in and out.** A barred button stays drawn and greyed with its reason on hover, as now. Hiding
  barred buttons was considered and rejected: the panel would reshuffle as conditions change.
- **Hotbar macros.** A macro dragged earlier from one of the five buttons calls
  `game.system.api.combatAction(actor, "attackAction", …)`. After this it warns `spycraft.turnPanel.unknownAction`,
  which already exists and reads correctly. Nothing is released, so no migration. Macros from weapon rows and every
  other button are unaffected.
- A leftover `folds.attacks` in the client setting `turnPanelState` is harmless; don't migrate it.
- Edit `languages/en.json` with the Edit tool only (LF, no BOM, 2-space, hand-collapsed lines; never rewrite the JSON).
  Say "GC", never "GM", in strings and docs. Tabs, double quotes, LF. System id only through `module/system-id.js`.
- Nine buttons are restyled in Phase A (icon and label to label only, half width to a third) and a tick row moves in
  Phase B, so the layout rules apply to each: run the layout batch, and the `text-centring` skill at 1×, 1.25× and
  1.5× on the Move and stance fold's buttons (step A3) and on the moved tick row (section 4).

**Non-goals:** removing any button marked Keep; changing fold order, names or default open state; the Prepare and
defend and Initiative folds' layout; the panel's width (`PANEL_WIDTH`, 360); hiding buttons by Initiative mode, by the
budget dial or because the gate bars them; the sheets' Combat tab; the target readout; the keybindings in
`module/actions/turn.js`.

## 2. Architecture and file map

**Phase A touches three source files:** `styles/combat-rounds.css` (new `.spycraft-fluid__buttons--thirds`),
`templates/apps/fluid-initiative.hbs` (the `foldMove` partial regrouped, its icons dropped; `gatedButton` draws its
icon only when it has one) and `module/apps/FluidInitiativeApp.js` (`GATED_ROWS.move.withdraw.icon` becomes `""`).
Plus `tests/foundry/m153-turn.smoke.js`, `tests/templates.test.js` and step A4's docs.

**Phase B's file map:**

| File | Change |
| --- | --- |
| `module/rules/turn-panel.js` | Delete `PANEL_ATTACKS`. `TURN_FOLDS` becomes `["move", "prepare", "initiative"]`. `foldStates` drops its `attacks` entry; fix its `@returns` and the file head's "whether an attacked character is asked about a stand off" stays. |
| `module/apps/FluidInitiativeApp.js` | Delete `QUICK_EVENTS`, `PANEL_ACTIONS.attackAction`, `attackOn`, the `event` action and `#onEvent`, the context's `events` and `turn.attacks`. Fix imports and comments. |
| `templates/apps/fluid-initiative.hbs` | Delete the `data-fold="attacks"` `details` (lines 144–154) and the `spycraft-fluid__events` block (lines 213–219). Add the stand-off tick to the `foldPrepare` inline partial. |
| `styles/combat.css` | Delete the two `.spycraft-fluid-app .spycraft-fluid__events` rules (about lines 579–589). |
| `languages/en.json` | Delete `spycraft.turnPanel.folds.attacks` and `spycraft.turnPanel.attackActionHint`. Nothing added. |
| `tests/rules/m153-turn.test.js` | `foldStates` cases: three folds. Drop any `PANEL_ATTACKS` import or case. |
| `tests/templates.test.js` | Follows `TURN_FOLDS` by itself (line 504). Add a static guard (step 6). |
| `tests/foundry/m153-turn.smoke.js` | Step 1's equivalence test; the folds test's list of four becomes three; a new test for what's gone and where the tick is. |
| `tests/foundry/combat.smoke.js` | Line 474's "no Table 5.2 buttons" expectation. |
| `tests/foundry/layout.smoke.js` | The turn panel test (about lines 3139–3223): the pending modifier comes from the Other row, three folds, the tick measured. |
| `docs/design/architecture.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md`, guides | Step 8. |

**`foldStates` after the change** (`module/rules/turn-panel.js`):

```js
return {
	move: { state: …as now…, needed: false },
	prepare: { state: prepare, needed: Boolean(facts.readied) },
	initiative: { state: initiative, needed: Boolean(facts.mustPress) }
};
```

**The tick in `foldPrepare`**, as the last child of that partial's `<div class="spycraft-turn-fold__body">`, after the
`gatedRows.regroup` row. The markup is the tick's own, moved unchanged, inside a guard:

```hbs
{{!-- Whether an attack from CQB Range asks this character about a stand off (p361; M153), with the defences (M193). --}}
{{#if turn}}
<label class="spycraft-fluid__exerted">
	<input type="checkbox" data-action="standOffAsk" {{checked turn.standOffAsk}}> <span data-tooltip="{{localize 'spycraft.turnPanel.standOffAskHint'}}">{{localize "spycraft.turnPanel.standOffAsk"}}</span>
</label>
{{/if}}
```

`foldPrepare` is drawn in two places (inside `.spycraft-turn` when `turn` is set, and alone before the fight starts
when it isn't). `turn` is the root context's and an inline partial called without a context sees the root, so the guard
hides the tick exactly where it was hidden before (no `turn`, so no `turn.standOffAsk`). Confirm by rendering, not by
reading.

## 3. Steps

Two phases. **Phase A is the layout change alone. After it, stop and hand back to Alex** (2026-11-29: "just do
the layout change first and then stop so I can take a look. I'll then decide if I want to drop those unnecessary
buttons"). **Do not start Phase B in the same session, and not at all until Alex says to.** Phase A must stand on its
own: all four folds, all five Special attacks buttons, the two modifier chips and the stand-off tick stay exactly where
they are.

## Phase A: the layout change (do this, then stop)

### Step A1: Move and stance, three to a row (`templates/apps/fluid-initiative.hbs`, `styles/combat-rounds.css`, `FluidInitiativeApp.js`)

**CSS** (`styles/combat-rounds.css`, directly after the `.spycraft-fluid__buttons button` rule, about line 42):

```css
/* Move and stance: short names, three to a row (M193). A name too wide for a third keeps its width and the row wraps
to two, so none is ever clipped; a row's last buttons fill it. */
.spycraft-fluid-app .spycraft-fluid__buttons--thirds button {
	flex: 1 1 30%;
	white-space: nowrap;
}
```

Three bases of 30% and two 0.25rem gaps fit one row; a fourth doesn't. Check the computed `min-width` of a button
there is `auto` (core or `spycraft.css` may set one on `button`); if something sets `0`, set `min-width: auto` in this
rule.

**Template, the `foldMove` inline partial** (lines 7–24). Its body becomes two groups:

```hbs
<div class="spycraft-turn-fold__body">
	{{!-- The stance changes a turn offers, then Withdraw: one row (M193). --}}
	{{#if (or turn.stances.length rolled)}}
	<div class="spycraft-fluid__buttons spycraft-fluid__buttons--thirds">
		{{#each turn.stances}}<button type="button" data-action="stance" data-stance="{{stance}}" data-drag data-drag-label="{{label}}"{{#if barred}} class="spycraft-barred" aria-disabled="true"{{/if}} data-tooltip="{{tip}}">{{label}}</button>{{/each}}
		{{#if rolled}}{{#each gatedRows.move}}{{> gatedButton}}{{/each}}{{/if}}
	</div>
	{{/if}}
	{{#if rolled}}
	<div class="spycraft-fluid__buttons spycraft-fluid__buttons--thirds">
		{{#each maneuvers}}<button type="button" data-action="maneuver" data-maneuver="{{key}}" data-drag data-drag-label="{{label}}"{{#if barred}} class="spycraft-barred" aria-disabled="true"{{/if}} data-tooltip="{{tip}}">{{label}}</button>{{/each}}
	</div>
	{{/if}}
</div>
```

- The only changes to each button are the dropped `<i …></i>` and the space after it. Every attribute stays, so
  handlers, drags and macros are untouched.
- `or` is the helper line 97 already uses; inside `{{#each}}` the root's `rolled` isn't in scope, which is why the
  guard on Withdraw wraps the `each` and not its body. Inside the inline partial `turn`, `rolled`, `maneuvers` and
  `gatedRows` resolve as they do now; if `turn.stances.length` errors when `turn` is null, it doesn't in Handlebars
  (a missing path is falsy), but confirm by opening the panel before the fight starts.
- The `gatedButton` inline (line 3): wrap its icon, `{{#if icon}}<i class="fa-solid {{icon}}" inert></i> {{/if}}`,
  so a button with no icon has no empty glyph and no leading space. Every other gated button keeps its icon.
- `FluidInitiativeApp.js`, `GATED_ROWS.move.withdraw`: `icon: ""`. Fix `GATED_ROWS`'s doc: "each button's icon (none
  in the Move and stance fold's three-across rows, M193)".

**What each state draws** (check each by eye and in step A2's test):

| State | Row 1 | Rows after |
| --- | --- | --- |
| Standing, own turn | Crouch, Drop Prone, Withdraw | Bull Rush, Feint, Taunt / Threaten, Tire, Trip |
| Crouched | Drop Prone, Stand Up, Withdraw | the same two |
| Prone or sprawled | Stand Up, Withdraw (halves) | the same two |
| Fight not started, count rolled | Withdraw (full width) | the same two |
| Fight not started, no count | nothing; the fold's body is empty, as now | |

The maneuver order is `MANEUVER_KEYS`'s; don't reorder it.

### Step A2: its tests (`tests/foundry/m153-turn.smoke.js`, `tests/templates.test.js`)

**`tests/foundry/m153-turn.smoke.js`:**

- New test, "Move and stance stands three to a row, nothing clipped (M193)", on a standing agent's turn with the Move
  fold opened (`fold.open = true`, then `frames()` from `helpers.js`):
  - the fold's buttons, in DOM order, have the `data-action`/`data-stance`/`data-maneuver` values
    `crouch, dropProne, withdraw` then `MANEUVER_KEYS` in order;
  - grouping them by `Math.round(getBoundingClientRect().top)` gives three rows of three;
  - for every one, `scrollWidth <= clientWidth` and it has no `i` child;
  - no button in `details[data-fold=prepare]` lost its icon (each has one `i`);
  - after `addStatus(agent, "prone")` and a `waitFor` on `[data-stance=standUp]`: row one is Stand Up and Withdraw,
    two buttons on one `top`, and the maneuvers still two rows of three. Remove the status after.
  The panel opens at `PANEL_WIDTH`; if a saved position or size could differ, clear `turnPanelState` first as the
  folds test does.

**`tests/templates.test.js`:** add a guard beside the turn panel's other checks (about line 500), "Move and stance
draws its buttons three to a row, without icons (M193)": read `templates/apps/fluid-initiative.hbs` as text, take the
`foldMove` inline partial's body (from `{{#*inline "foldMove"}}` to its `{{/inline}}`), and expect it to contain
`spycraft-fluid__buttons--thirds` twice and no `<i `.

**`tests/foundry/layout.smoke.js`** needs no edit in Phase A: "the turn panel and the readout's buttons (M153)"
(about line 3139) already opens every fold and audits the panel, so it measures the new rows. Its agent is standing and
enraged (Withdraw barred), so row one is three buttons, one greyed. If its counts (`open > closed`, `> 10`) fail
because fewer pieces are measured, lower nothing: find what stopped being measured.

### Step A3: verify

```sh
npm run lint
npm test
npm run smoke -- --batch m153-turn
npm run smoke -- --batch layout
npm run smoke -- --batch a11y
npm run smoke -- --batch combat
npm run smoke -- --batch queries
```

Smoke runs take the lock folder `Z:\tmp\spycraft-smoke-lock`; if another session holds it, wait. Known flakes are
listed in the session's memory index; a failure that passes alone with `--grep` is a flake, anything else is yours.
Fix every layout finding in CSS without raising a limit.

Then the `text-centring` skill's measurement at 1×, 1.25× and 1.5×, with the panel's stylesheets, on the Move and
stance fold's three rows of label-only buttons (one barred among them). The layout audit doesn't judge a plain
button's words; this run does. Then `npm run build`.

**Phase A is accepted when:**

1. `npm run lint`, `npm test` and `npm run build` pass, and the five batches pass (known flakes aside, each passing
   alone).
2. The layout batch reports no finding with the limits unchanged; the centring run reports nothing off-centre at the
   three scales.
3. Move and stance, open, on a standing agent's turn at the panel's 360px: three rows of three, no icons, no label
   clipped or wrapped, each button still greyed with its reason when barred, still draggable to the hotbar, and doing
   what it did. Prone: Stand Up and Withdraw share row one. Before the fight with a count rolled: Withdraw alone on row
   one.
4. Everything else on the panel is as it was: four folds in the same order, Special attacks with its five buttons and
   the Offer stand offs tick, Prepare and defend two to a row with icons, the two chips under the round's modifiers.
5. `git diff` from this phase touches only `templates/apps/fluid-initiative.hbs`, `styles/combat-rounds.css`,
   `module/apps/FluidInitiativeApp.js` (the one `icon: ""` and its doc), the two test files, and step A4's docs.

### Step A4: note it, and stop

- `docs/ROADMAP.md`: add "## M193: The turn panel's Move and stance, three to a row (built, <date>)" after the last
  entry, in the house form of M186–M192's entries: Alex's question, the audit's answer (section 1's table, short form),
  what Phase A changed and why only that fold, why barred buttons are still drawn, tests added, smoke results, and a
  last line: "The removals (the Special attacks fold and the two modifier chips; `PLAN.md` Phase B) wait on Alex's
  decision." Update the file's milestone range line if it has one.
- `CHANGELOG.md`, under `[Unreleased]`, beside the M186 "turn panel, quieter and in layers" entry (about line 305):
  one bullet for a player: the turn panel's Move and stance stands three buttons to a row, without icons.
- `docs/design/architecture.md`, "Your turn (M153)", the "Once a fight, and folds (M186)." bullet (about line 7447):
  add that `move` draws two `.spycraft-fluid__buttons--thirds` groups (stances and Withdraw; the maneuvers), three to
  a row and without icons, wrapping to two before a label would clip (M193).
- `CLAUDE.md`: "M189 (… `PLAN.md`)" cites `docs/plans/m189-npc-menu.md` instead; add "M193 (the turn panel's Move and
  stance three to a row, `PLAN.md` Phase A; Phase B's removals wait on Alex) is built and smoke-tested."; the
  milestone range line (line 165) takes in M193. Another session may have changed these lines: edit what's there.
- If a shot in `wiki/shots.json` shows the turn panel, note in the roadmap entry that it's out of date; don't run
  `npm run wiki:shots` unless Alex asks.
- **Stop.** Report to Alex: what changed, the results above, and that Phase B is untouched and waiting on him. Don't
  commit unless he asks.

## Phase B: the removals (only when Alex says to)

Not part of the first session. When Alex gives the word, do steps 1–8 below in order on top of Phase A. Step 1 gates
step 2. If he asks for only some removals, do those and say in the roadmap entry which were left.

### Step 1: prove the five buttons are shortcuts (`tests/foundry/m153-turn.smoke.js`)

Add a test, "a weapon row's dialog offers every special attack the panel used to (M193)". It must pass on the tree
**before** step 2, and stays as the regression test.

- Set-up as the file's other tests do (`agentsTurn()` or its neighbours): an agent with a loaded firearm of at least 5
  shots and the Thug, the Thug targeted, the agent's turn. `agentWithGear` in `helpers.js` gives a pistol; check its
  capacity, and load it if the helper doesn't.
- Read the dialog's Action options the way `tests/foundry/m110-grapple-chance.smoke.js` does (about lines 115–125: a
  hook on the dialog's render collecting `[...element.querySelectorAll("[name=action] option")].map((o) => o.value)`,
  then the dialog closed). Use that file's mechanism; don't invent one.
- Open the dialog as the panel's rows do: `FluidInitiativeApp.runAction(combatant, "attackWith", { weapon: "" })` for
  Unarmed and `{ weapon: <the firearm's id> }` for the firearm.
- Expect: Unarmed's options contain `grapple` and `disarm`. The firearm's contain `disarm`, `coverFire` and
  `suppressiveFire`. With **no** target, either dialog's options contain `coupDeGrace`.
- Coup de Grace is listed only with no target or a helpless one (`coupDeGraceAllowed`). The old button had the same
  limit: a preset action not in the list fell back to Standard Attack (`actionSelected`, about line 595). So "listed
  with no target" is the whole proof; don't build a helpless target.
- Run `npm run smoke -- --batch m153-turn --grep "special attack"`. **If an expectation fails**, the claim in section 1
  is wrong for that action: stop, skip step 2 and the Special-attacks parts of steps 3, 5, 6 and 8, keep this test with
  the failing expectation removed and a comment saying why, and report it in the roadmap entry.

### Step 2: the Special attacks fold (`module/rules/turn-panel.js`, `FluidInitiativeApp.js`, the template)

- `module/rules/turn-panel.js`: delete `PANEL_ATTACKS` and its comment; `TURN_FOLDS` and `foldStates` as in section 2.
  The `@returns` type becomes `Record<"move"|"prepare"|"initiative", …>`.
- `FluidInitiativeApp.js`:
  - drop `PANEL_ATTACKS` from the import on line 33;
  - delete `attackAction` from `PANEL_ACTIONS` (line 83) and the function `attackOn` with its doc (about lines 551–561);
  - delete `attacks:` from `#turnContext`'s return (line 430) and "and the attack dialog's actions" from that method's
    doc;
  - `weaponSlots` and `rollAttack` stay imported (`PANEL_ACTIONS.attackWith` and `#turnContext` use them); `actionName`
    stays (stances). Let `npm run lint` find any import left unused.
- Template: delete the whole `<details class="spycraft-turn-fold" data-fold="attacks" …>…</details>` block (lines
  144–154). Add the tick to `foldPrepare` as in section 2. Line 4's and line 25's comments: Prepare's becomes
  "…Regroup and Refresh, and whether stand offs are offered."
- `languages/en.json`: delete `"attacks": "Special attacks",` under `spycraft.turnPanel.folds` (line 88) and
  `"attackActionHint": …` (line 103). Keep `attackHint`, `standOffAsk`, `standOffAskHint`, `standOffQuiet`.
- Grep the repo (not `node_modules`, `dist`, `.smoke`, `.extract`) for `PANEL_ATTACKS`, `attackAction`,
  `attackActionHint`, `folds.attacks` and `data-fold="attacks"`; nothing may remain outside `docs/plans/`, `PLAN*.md`,
  `CHANGELOG.md` history and `docs/ROADMAP.md` history.

### Step 3: the modifier chips (`FluidInitiativeApp.js`, the template, `styles/combat.css`)

- `FluidInitiativeApp.js`: delete `QUICK_EVENTS` and its doc (lines 45–50), `event: FluidInitiativeApp.#onEvent` from
  `DEFAULT_OPTIONS.actions`, the method `#onEvent`, and `events:` from the context (line 364). `addByHand` stays
  (`#onOther` uses it); its doc is still right. `FLUID_EVENTS` stays imported (Aim's and Brace's values).
- Template: delete the `{{#if events.length}}…{{/if}}` block (lines 213–219). The Other row directly follows the
  pending list or its placeholder.
- `styles/combat.css`: delete both `.spycraft-fluid__events` rules. Grep `styles/`, `templates/` and `module/` for
  `spycraft-fluid__events` first; as of writing only those two rules and the deleted block use it.
- Hint: the Other row's field has the placeholder "Other change" (`spycraft.combat.otherLabel`). Leave the wording.

### Step 4: `npm run lint` and `npm test`

`tests/templates.test.js` checks every `spycraft.turnPanel.folds.<TURN_FOLDS>` key exists, and may check that no key is
unused or that template keys exist; fix what it reports. `tests/rules/m153-turn.test.js` will fail until step 5.

### Step 5: the rules test (`tests/rules/m153-turn.test.js`)

- "the turn panel's folds (M186)" (about line 215): the all-quiet case expects `[null, null, null]`. Read the rest of
  the `describe` and fix any case that reads `folds.attacks` or counts four.
- Add one case: `Object.keys(foldStates())` equals `["move", "prepare", "initiative"]` and equals `[...TURN_FOLDS]`.
- Remove `PANEL_ATTACKS` from the imports and any case on it.
- Check: `npx vitest run tests/rules/m153-turn.test.js`.

### Step 6: the smoke and template tests

**`tests/templates.test.js`:** add a guard beside the turn panel's other checks (about line 500), "the turn panel
draws no shortcut into the attack dialog and no hand copy of a filed modifier (M193)": read
`templates/apps/fluid-initiative.hbs` as text and expect no match for `/data-action="attackAction"/`,
`/data-action="event"/` or `/data-fold="attacks"/`, and exactly one `data-action="standOffAsk"`.

**`tests/foundry/m153-turn.smoke.js`:**

- "the panel's folds keep what they hold (M186)" (line 106): the list becomes `["move", "prepare", "initiative"]`,
  the expectation `[false, false, false]`, the message "all three closed".
- New test, "the panel has three folds, and the stand-off tick is with the defences (M193)", on the agent's turn in a
  started fight, panel opened with `FluidInitiativeApp.open(combatant)`:
  - `[...app.element.querySelectorAll("details.spycraft-turn-fold")].map((fold) => fold.dataset.fold)` equals
    `["move", "prepare", "initiative"]`;
  - no `[data-action=attackAction]`, no `[data-action=event]`, no `.spycraft-fluid__events`;
  - `details[data-fold=prepare] [data-action=standOffAsk]` exists and there is one `[data-action=standOffAsk]` in all;
  - the agent has no player owner, so the tick starts unchecked (`standOffAsked(null, false)`); set
    `input.checked = true` and dispatch a bubbling `click`/`change` the way the file or `helpers.js` ticks a checkbox
    elsewhere, then `waitFor(() => combatant.system.standOffAsk === true)`;
  - a panel opened for the same combatant **before** `combat.startCombat()` (a second small fight, or do this part
    first) draws no `[data-action=standOffAsk]`. Initiative must be rolled for the Prepare fold to draw there
    (`fight([...], [counts])` sets counts).
- The existing stand-off test (about line 258) sets `standOffAsk` on the combatant directly; it doesn't use the tick
  and should pass unchanged.

**`tests/foundry/combat.smoke.js`** line 474 ("no Table 5.2 buttons" in the static variant): the chips are gone in
every mode, so the line proves nothing now. Replace it with
`expect(app.element.querySelector("[data-action=delay]"), "no Delay").toBe(null);` (Delay sits inside the same
`{{#if fluid}}` as Press), keeping the test's point: the static window offers no count-moving action but Regroup.

**`tests/foundry/layout.smoke.js`,** "the turn panel and the readout's buttons (M153)" (about line 3139):

- Line 3185 clicks the terrain chip to make a modifier pending. Replace with the Other row: set
  `app.element.querySelector("[name=otherLabel]").value = "Layout"`, `[name=otherValue]` to `"-2"`, then click
  `[data-action=other]`. The `waitFor` on `.spycraft-turn-strip__next` stays.
- Line 3191: `"three folds"` and `toBe(3)`; the comment on 3189 says "all four open": "all three".
- The test's combatant is an agent with no player; the tick is drawn either way. After the folds are opened, add
  `expect(app.element.querySelector("details[data-fold=prepare] [data-action=standOffAsk]"), "the stand-off tick").toBeTruthy();`
  before `audit("turn panel, folds open", app.element)`, so the moved row is in what's measured. The audit's tick-row
  check then covers it; the count comparisons (`open > closed`, `> 10`) should still hold with fewer buttons, and if
  one doesn't, lower nothing: find what stopped being measured.
- Fix every finding in CSS. Don't raise a limit. Likely one: `stack` or a gap between the Regroup row and the tick
  (`.spycraft-turn-fold__body` spaces its children; check how, in `styles/combat-rounds.css`, and let the tick take the
  same gap rather than a margin of its own).

Grep `tests/` once more for `data-event=terrain`, `data-event=standOff`, `attackAction`, `"four folds"` and
`folds.attacks`, and fix any use not listed here.

### Step 7: verify (section 4), fix every finding

### Step 8: docs

- `docs/design/architecture.md`, "Your turn (M153)" (about line 7427):
  - "The panel." bullet: drop "the attack dialog's actions (`rollAttack`'s `preset.action`, with the starred weapon)";
    add "The attack dialog's other actions are picked in the dialog a weapon row opens (M193)."
  - "Once a fight, and folds (M186)." bullet: "then three `details[data-fold]` (`move`, `prepare`, `initiative`; …)";
    add that M193 took out the `attacks` fold and the hand chips for Table 5.2's terrain and Stand Off, which
    `onMoveToken` and `answerOffer` file.
  - "Stand offs." bullet: the tick is in the Prepare fold.
  - Grep the file for `QUICK_EVENTS`, `PANEL_ATTACKS` and "Special attacks" and fix any other mention.
- `docs/ROADMAP.md`: Phase A wrote M193's entry. Add the removals to it (retitle it "The turn panel, three to a row
  and only the buttons that do rules work") rather than a new milestone, and replace its "wait on Alex's decision"
  line: the test each button was put to, what left and why, where the stand-off tick went, what happens to an old
  macro, tests added and rewritten, smoke results, and the open questions still open. Update the file's milestone
  range line if it has one.
- `CHANGELOG.md`, under `[Unreleased]`, beside the M186 "turn panel, quieter and in layers" entry (about line 305):
  one bullet in plain words for a player: the turn panel no longer has a Special attacks fold (pick Grapple, Disarm,
  Coup de Grace, Cover Fire or Suppressive Fire from the Action list in the attack window a weapon opens), nor the
  "Slowed by terrain" and "Stand Off" buttons (the system records both itself; use Other change for anything else),
  and Offer stand offs is under Prepare and defend. Amend line 310's list of folds only by adding "(until M193)" if
  it would otherwise mislead; it's history.
- `CLAUDE.md`: Phase A's M193 sentence becomes "M193 (the turn panel's Move and stance three to a row, and the Special
  attacks fold and the two hand modifier chips gone, `PLAN.md`) is built and smoke-tested." Another session may have
  changed these lines: edit what's there.
- Guides: grep `packs/src/journal/*.json`, `wiki/` and `templates/` for "Special attacks", "Slowed by terrain",
  "Stand Off −5", "Offer stand offs" and for sentences sending the reader to the turn panel for Grapple, Disarm, Coup
  de Grace, Cover Fire or Suppressive Fire. Reword any to "from a weapon's attack window". Edit `packs/src` only; don't
  run `npm run pack` (Foundry may be open). If a shot in `wiki/shots.json` shows the turn panel, note in the roadmap
  entry that it's out of date; don't run `npm run wiki:shots` unless Alex asks.

## 4. Phase B's verification and acceptance

Phase A's is step A3. This section is for Phase B only.

Smoke runs take the lock folder `Z:\tmp\spycraft-smoke-lock`; if another session holds it, wait. Known flakes are
listed in the session's memory index; a failure that passes alone with `--grep` is a flake, anything else is yours.

After step 1 (before any removal):

```sh
npm run smoke -- --batch m153-turn --grep "special attack"
```

After steps 2–5:

```sh
npm run lint
npm test
```

After step 6, each batch alone:

```sh
npm run smoke -- --batch m153-turn
npm run smoke -- --batch combat
npm run smoke -- --batch layout
npm run smoke -- --batch a11y
npm run smoke -- --batch queries
```

(`queries` drives the panel as a player: Regroup, Ready, Trigger.)

Then the `text-centring` skill's measurement at 1×, 1.25× and 1.5×, with the panel's stylesheets, on the moved tick
row (the `label.spycraft-fluid__exerted` inside an open Prepare fold). Then:

```sh
npm run smoke:all
npm run build
```

**Accepted when:**

1. `npm run lint`, `npm test` and `npm run build` pass.
2. The five batches pass; `smoke:all` has no failure beyond the known flakes, each of which passes alone.
3. The layout batch reports no finding with the limits unchanged, and its turn panel test measured the panel with
   three folds closed and open, the stand-off tick among what's drawn. The centring run reports the tick row centred
   at the three scales.
4. On an agent's turn in a started fight the panel shows, in order: the strip, the movement facts, any attention
   block, Weapons, then Move and stance, Prepare and defend, Initiative. No Special attacks heading. Under the round's
   modifiers there is the list (or "No changes this round yet."), then the Other change row, with no chips between.
5. From the panel, clicking Unarmed opens the attack window with Grapple and Disarm in its Action list; clicking a
   loaded firearm opens it with Disarm, Cover Fire and Suppressive Fire; choosing each and rolling works as it did
   from the old buttons.
6. Offer stand offs is the last line of Prepare and defend during a fight, ticks and unticks
   `combatant.system.standOffAsk`, and isn't drawn before the fight starts.
7. A stand off accepted still files −5 once, and a move over a slowing surface still files −2, each shown in the
   round's modifiers under its own name.
8. Move and stance is as Phase A left it (step A3's test still passes). Prepare and defend looks as it did, plus the
   tick.
9. `git diff` shows no change from this work to `module/actions/**`, `module/rules/initiative.js`,
   `module/rules/combat.js`, `module/data-models/**` or `module/actions/turn.js`.

## 5. Open questions

None blocks Phase A; each has the plan's assumption, which Alex can overrule. Questions 3 and 4 are Phase A's. The
rest are Phase B's, and the first of them is whether to do Phase B at all: Alex decides after seeing Phase A.

1. **Ready, Trigger and Cancel stay.** Ready itself is the nearest thing on the panel to "just spend a full action":
   it sets a flag and a reminder. It's kept because Trigger drops the count to the trigger's at the round's end and
   Cancel rolls the Reflex save, and the tracker shows who's readied. In the static Initiative variant the count never
   drops, so there Ready is bookkeeping only. Removing all three would leave a readied action wholly to the GC (the
   count change through Other change).
2. **Crouch, Drop Prone and Stand Up stay.** They set a condition with real modifiers, but so does the token HUD's
   condition picker and the sheet's, and the time is charged whichever way the status changes. Taking them out would
   empty half of Move and stance.
3. **Which layout change.** Alex said "lets do the layout change too" after two were floated. The plan does three to
   a row, in Move and stance only, and drops that fold's repeated icons. It does not hide barred buttons (they would
   pop in and out as conditions change, and the reason-on-hover would go), and it leaves Prepare and defend two to a
   row because its labels don't fit a third of the panel.
4. **The maneuvers and stances lose their icons.** All six maneuvers shared one glyph and the stances another, so the
   icons told nothing apart; without them three fit a row. Withdraw loses its own icon to match its row.
5. **"Slowed by terrain" by hand.** The system files the −2 only where the scene's surfaces are marked. On a scene
   with none marked, the GC types −2 into Other change. The plan accepts that.
6. **Old hotbar macros** made from the five removed buttons warn that the panel doesn't know the action. The plan
   doesn't keep a hidden handler for them, since nothing is released.
