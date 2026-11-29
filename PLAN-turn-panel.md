# PLAN: the turn panel, quieter and in layers

Written 2026-11-28 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (legal rules,
conventions, "Layout: words sit in the middle"), then `docs/testing.md` and the "Hover hints" section of
`docs/design/classic-style.md`. Line numbers are hints from 2026-11-28; grep for the named symbol.

This file is `PLAN-turn-panel.md`, not `PLAN.md`: `PLAN.md` holds the built M176–M182 plan and `CLAUDE.md` cites it.
Leave `PLAN.md`, `PLAN-check-dialog.md` and `PLAN-book-pictures.md` alone.

The working tree has many uncommitted edits from other sessions (`styles/combat.css`, `languages/en.json`,
`tests/foundry/combat.smoke.js`, `packs/src/journal/players-guide.json` among them). Edit surgically, never revert or
reformat a file, and don't commit unless Alex asks.

## 1. Goal & constraints

Alex's two complaints about the Fluid Initiative window (the "turn panel", `FluidInitiativeApp`, M153):

1. **It pops up on every turn change.** Cause, confirmed in the code: `onTurnChange` (`module/actions/turn.js`) calls
   `App.follow()` (GC) or `App.open()` (player) on every `combatTurnChange`, and both call `render({ force: true })`.
   Core's `ApplicationV2` on a forced render un-minimizes the window and brings it to the front
   (`client/applications/api/application.mjs` line ~598: `if ( options.force ) this.maximize().then(() => this.bringToFront())`),
   and makes a new window if the user had closed it. So a closed panel comes back, a minimized one springs open, and
   an open one jumps over whatever the user was reading, every turn.
2. **It shows too much at once.** `templates/apps/fluid-initiative.hbs` draws everything flat in a 360px column: three
   stat boxes, pips, five facts, conditions, reminders, weapons, 5 attack actions, stances, two ticks, the pending
   list, about 16 Initiative action buttons, quick events and a typed-modifier row. Roughly 40 controls, most of them
   unused on a given turn.

What to build:

- **A. Quiet trigger.** The panel opens itself **once per fight**, on the first turn that is the user's. After that it
  never opens, un-minimizes or comes forward by itself. While it is open it keeps up with the turns in place. If the
  user closes it, it stays closed for that fight; they reopen it by hand (Alt+T, the tracker's bolt, the token HUD,
  the sheet's header menu). A player still gets the "your turn" notice and sound.
- **B. Layered layout.** Always visible: a status strip (count, half actions, whose turn), movement, what needs
  attention (reminders, conditions, Undo), and the weapons. Everything else sits in four folds, closed by default,
  each with a one-line state on its summary so the user can read the turn without opening them. This is the pattern
  M184/M185 gave the roll dialogs (a quick view and an Advanced fold).

### Hard rules

1. **No behaviour of any action changes.** Every `data-action` button, its dataset, `runAction`, the hotbar drag
   (`data-drag`, `data-drag-label`, `data-drag-img`) and the gate's greying (`spycraft-barred`, `aria-disabled`,
   `data-tooltip` with the reason) stay as they are. Only where a control is drawn changes.
2. **Keep these hooks,** which smoke tests and other code reach for:
   - window ids `${SYSTEM_ID}-fluid-${combatant.id}` and `${SYSTEM_ID}-fluid-follow`; class `spycraft-fluid-app`;
   - `.spycraft-turn` (the section drawn only in a started fight), `.spycraft-turn__reminder` (one per reminder),
     `.spycraft-turn__condition` (one per condition, its text holding the bars' words, with a `[data-tooltip-html]`
     chip inside), `.spycraft-turn__weapon` (one per weapon plus one for unarmed), `.spycraft-fluid__pip` (one per half
     action), `.spycraft-tag` for the surprise round's tags;
   - `[name=delayTo]`, `[name=otherLabel]`, `[name=otherValue]`, `[name=jointMember]`;
   - every `data-action`: `press`, `delay`, `aim`, `brace`, `anticipate`, `diversion`, `withdraw`, `totalDefense`,
     `fightDefensively`, `ready`, `trigger`, `cancelReady`, `regroup`, `refresh`, `joint`, `event`, `other`, `remove`,
     `exerted`, `spend`, `gcRaise`, `standOffAsk`, `maneuver`, `attackWith`, `reload`, `attackAction`, `stance`,
     `undoTurn`. Each appears once in the DOM (tests use `querySelector`, which takes the first).
3. **A control in a closed fold stays in the DOM.** Use `<details>`; never render a fold's content lazily. Tests click
   buttons with `element.click()` and read `app.element.textContent` (the pending list's labels) without opening
   anything.
4. **Nothing the turn needs is hidden.** A fold opens itself, unsaved, when it holds something the user must act on
   (§2.4). Reminders, conditions and Undo are always above the folds.
5. **Layout rules (CLAUDE.md, account and project).** Rows are `align-items: center` with `gap`; zero Foundry's margin
   under list entries. A chip that trims its words (`text-box: trim-both cap alphabetic`) is `inline-block`, never
   flex or grid. A tick and its words are one `label`; size a tick with `--checkbox-size`. A field and the buttons
   beside it stand one height from one custom property. Stacked boxed controls stand at least 2px apart. A hover hint
   goes on a `span` round its title's words, never on a `summary`, `details`, `label` holding a field, `li` or `tr`
   (`tests/templates.test.js`, "Hover hints"). A scroller reaches the window's foot and right edge (audit checks
   `foot` and `edge`). Don't raise any audit limit.
6. **Project conventions.** Tabs, double quotes, LF. `spycraft-` classes. Every string in `languages/en.json`, added
   by hand with Edit (never a JSON rewrite: the file is hand-collapsed, 2-space, LF, no BOM). Every new key is written
   out literally in a template or a `.js` file, so the templates test finds it. Pure rules in `module/rules/` with
   tests in `tests/rules/`. `SYSTEM_ID` only from `module/system-id.js`.
7. **Words.** "GC", never "GM", in UI strings and docs. Every new string is our own words; no book text.

### Non-goals

- The combat tracker, its bolt, badges and pop-out window (`CombatTracker.js`, `combat-window.js`).
- The agent and NPC sheets' combat sections.
- What any action costs or does; the gate; `module/rules/initiative.js`.
- New action types, tabs, segmented bars, drag-reordering, animation.
- The ops look (`styles/ops.css`). The panel stays the system's plain window on the Classic tokens it already takes.
- A setting for the "your turn" notice.

## 2. Architecture & file map

### 2.1 Files

| File | Change |
|---|---|
| `module/rules/turn-panel.js` | **Add** pure `turnPanelStep` and `foldStates` (§2.2, §2.4) |
| `tests/rules/m153-turn.test.js` | Cases for both (the file exists; add a `describe`) |
| `module/actions/turn.js` | `onTurnChange` rewritten on `turnPanelStep`; the record setting; `turnPanelRecord`, `saveTurnPanel` exported |
| `module/apps/FluidInitiativeApp.js` | `follow` made quiet, `openFollow` added, `GATED_ROWS` regrouped, context for the strip and folds, fold and position memory |
| `templates/apps/fluid-initiative.hbs` | Rewritten to §2.3 |
| `styles/combat-rounds.css` | The panel's rules (the block from "The turn panel (M153)", line ~155, and the `.spycraft-fluid-app` rules at the top) |
| `styles/combat.css` | Only the `.spycraft-fluid-app .spycraft-fluid__*` rules (lines ~565–609), where a rule moves or dies. The file has another session's uncommitted edits; touch nothing else. Keep `.spycraft .spycraft-fluid__pending` (line ~221), shared with `.spycraft-injuries` |
| `languages/en.json` | New keys under `spycraft.turnPanel`; two reworded strings (§2.6) |
| `tests/foundry/m153-turn.smoke.js` | The first test rewritten, two added (§3 step 7) |
| `tests/foundry/layout.smoke.js` | "the turn panel and the readout's buttons (M153)" (line ~2973) audits folds closed and open |
| `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md`, `docs/design/architecture.md` | The milestone (step 9) |

No new files, and no change to `spycraft.js`, `system.json` or `module/settings.js` (turn.js registers its own
settings, as it does now).

### 2.2 The trigger

**Pure rule, `module/rules/turn-panel.js`:**

```js
/**
 * What the turn panel does by itself as a turn starts: it opens once in a fight, on the first turn that's the
 * user's, and after that only keeps up while it's open.
 * @param {{combatId: string|null, opened: boolean}} state What this client has done in the fight so far.
 * @param {object} turn
 * @param {string} turn.combatId
 * @param {boolean} turn.mine The turn is this user's to take.
 * @param {boolean} turn.enabled The client setting turnPanelOpens.
 * @param {boolean} turn.panelOpen A panel that would show this turn is on screen (minimized counts).
 * @returns {{state: {combatId: string, opened: boolean}, action: "open"|"follow"|"none", cue: boolean}}
 */
export function turnPanelStep(state, turn) {}
```

- A new `combatId` starts the state afresh: `{ combatId, opened: false }`.
- `!mine` → `action: "none"`, `cue: false`, `opened` unchanged.
- `mine && panelOpen` → `"follow"`, `opened: true`.
- `mine && !panelOpen && enabled && !opened` → `"open"`, `opened: true`.
- otherwise `"none"`.
- `cue` is `mine`, whatever `enabled` is.

**`module/actions/turn.js`:**

- Module state `let auto = { combatId: null, opened: false };`.
- `onTurnChange(combat)`: return as now when the combat isn't started or has no combatant. Compute `mine` with the
  existing `turnIsMine`. `panelOpen`: the GC's follow window or the combatant's own window is in
  `foundry.applications.instances` and `rendered` (ask the app class: add `static isOpenFor(combatant)` to
  `FluidInitiativeApp`; for a player only the combatant's own window counts). Call `turnPanelStep`, store its state,
  then:
  - `"open"`: GC → `App.openFollow(combatant)`; player → `App.open(combatant)`.
  - `"follow"`: GC → `App.follow(combatant)`; player → nothing (the window redraws through `updateCombat` already).
  - `cue && !game.user.isGM`: `ui.notifications.info(t("spycraft.turnPanel.yourTurn", …))`, and `playNotice()` when
    `turnPanelSound` is on. **Change from today:** the notice and sound no longer depend on `turnPanelOpens`; they are
    what makes not opening the panel safe.
  - Load the app module (`panel()`) only when the action is `"open"` or `"follow"`.
- `openTurnPanel` (by hand) is unchanged: it calls `App.open`, forced, and comes forward. For the GC, opening a
  combatant's own window by hand does not make the follow window; that's today's behaviour.
- A new client setting, the panel's record: `const TURN_PANEL_RECORD = "turnPanelState"`, registered
  `{ scope: "client", config: false, type: Object, default: {} }`. Shape:
  `{ folds: { attacks: boolean, move: boolean, prepare: boolean, initiative: boolean }, position: { left: number, top: number } }`.
  Export `turnPanelRecord()` (reads with `safeSetting(TURN_PANEL_RECORD, {})`) and `saveTurnPanel(changes)` (merges
  one level deep into `folds`, skips a write that changes nothing, as `writeRecord` does in
  `module/apps/combat-window.js`). `FluidInitiativeApp.js` already imports from `turn.js` (`ACTION_DRAG`), so it may
  import these.

**`module/apps/FluidInitiativeApp.js`:**

- `static open(combatant)`: unchanged (forced; by hand).
- `static openFollow(combatant)`: `new this(combatant, { id: FOLLOW_ID }).render({ force: true })`. If the combatant's
  own window is open, return that app without rendering.
- `static follow(combatant)`: **quiet.** If the combatant's own window is rendered, do nothing. Else if the follow
  window exists: set `existing.combatant = combatant` and `existing.render({ window: { title: existing.title } })`
  with **no `force`**, so it neither un-minimizes nor comes forward. Else do nothing. It never creates a window.
- `static isOpenFor(combatant)`: true when the combatant's own window or (for a GC) the follow window is rendered.
- Position memory: in `_onClose`, `saveTurnPanel({ position: { left, top } })` from `this.position` when both are
  finite. In the constructor, merge `turnPanelRecord().position` into `options.position` when present, clamped to
  the viewport (`left` within `0…window.innerWidth − 360`, `top` within `0…window.innerHeight − 100`). With nothing
  saved, core centres it as now.
- The `deleteCombatant` hook's `app.close()` stays.

### 2.3 The template

Root stays `<div class="spycraft-page spycraft-fluid">`, the `gatedButton` inline partial stays. In order:

**1. The strip**, always:

```hbs
<header class="spycraft-turn-strip">
	<div class="spycraft-turn-strip__count">
		<span class="spycraft-turn-strip__chip">{{localize "spycraft.combat.count"}}</span>
		<span class="spycraft-turn-strip__value">{{count}}</span>
		{{#if nextCount}}<span class="spycraft-turn-strip__next"><span data-tooltip="{{localize 'spycraft.turnPanel.nextCountHint'}}">→ {{nextCount}}</span></span>{{/if}}
	</div>
	{{#if started}}
	<div class="spycraft-turn-strip__budget spycraft-fluid__budget">
		<span class="spycraft-turn-strip__caption"><span data-tooltip="{{localize 'spycraft.combat.budgetHint'}}">{{localize "spycraft.combat.budget"}}</span></span>
		<span class="spycraft-fluid__pips">…the pips, as now…</span>
		…the two surprise tags, as now…
	</div>
	<span class="spycraft-turn-strip__state{{#if acting}} spycraft-turn-strip__state--acting{{/if}}">{{localize (ifThen acting "spycraft.turnPanel.acting" "spycraft.turnPanel.waiting")}}</span>
	{{/if}}
</header>
```

- `nextCount` is a new context value: the count plus the limited pending total, only when the count is rolled and the
  total isn't 0; else `""`. (Today's `turn.nextCount` fact goes.)
- `acting`: `combatant.combat?.started && combatant.combat.combatant?.id === combatant.id`.
- Check that an `ifThen` helper exists (grep the helpers file); if not, use `{{#if acting}}…{{else}}…{{/if}}` with
  both keys written out.
- The count is an ink chip butted to a boxed number, as M184's read-out is (`.spycraft-check-dialog__readout`,
  `styles/rolls.css` line ~157). `--spycraft-ink` and `--spycraft-on-ink` are already set on `.spycraft-fluid-app`
  (`styles/classic.css` line ~14).
- The three `.spycraft-stat` boxes go. Pending moves to the count's arrow and the Initiative fold; the Initiative
  bonus moves into the Initiative fold.

**2. Not rolled:** `{{#unless rolled}}<p class="spycraft-placeholder">{{localize "spycraft.combat.notRolled"}}</p>{{/unless}}`
straight after the strip. With no count rolled, only the strip, this line and (in a started fight) part 3 without its
`prepare` fold are drawn.

**3. `<section class="spycraft-turn">`, `{{#if turn}}`** (a started fight with an actor), holding:

- **Movement:** `dl.spycraft-turn__facts` with three `div.spycraft-turn__fact`s in one row of three columns: Moved
  (`{{turn.moved}} · {{turn.band}}`, with `movedHint` on the words), Left of this move, Left of a Run. The
  "Half actions left" and "Count next round" facts go (the pips and the strip say them).
- **Attention** (`div.spycraft-turn__attention`, only when it has a child):
  - `ul.spycraft-turn__reminders`, as now, bad ones first (sort in `#turnContext`: stable, `bad` before not).
  - `ul.spycraft-turn__conditions`, as now.
  - Undo: the `undoTurn` button, `{{#if turn.undo}}`, as now.
  - The exerted tick, `{{#if bleeding}}`, as now (it corrects the bleeding reminder beside it).
- **Weapons:** the heading `h2.spycraft-heading` (`spycraft.turnPanel.weapons`) and `ul.spycraft-turn__weapons`, as
  now.

The separate `mustPress` paragraph (`mustPressShort`) draws only `{{#unless turn}}`: with a turn, the reminders say it.
The `gcRaise` button moves into the Initiative fold.

**4. Three folds inside `.spycraft-turn`,** then **5. the Initiative fold** outside it, `{{#if rolled}}`. Each:

```hbs
<details class="spycraft-turn-fold" data-fold="{{key}}"{{#if open}} open{{/if}}>
	<summary>
		<span class="spycraft-turn-fold__title">{{title}}</span>
		<span class="spycraft-turn-fold__state">{{state}}</span>
	</summary>
	<div class="spycraft-turn-fold__body">…</div>
</details>
```

Write the four out by hand in the template (their bodies differ); `folds.<key>.open` and `folds.<key>.state` come from
the context. Titles are localized in the template with literal keys.

| `data-fold`, title key | Where | Body, in order |
|---|---|---|
| `attacks`, `spycraft.turnPanel.folds.attacks` | in `.spycraft-turn` | the `turn.attacks` buttons (`.spycraft-fluid__buttons`); the stand-off tick (`standOffAsk`) |
| `move`, `…folds.move` | in `.spycraft-turn` | the `turn.stances` buttons; the `maneuvers` buttons (`{{#if rolled}}`, as they need a rolled count today); `gatedRows.move` (Withdraw) |
| `prepare`, `…folds.prepare` | in `.spycraft-turn`, `{{#if rolled}}` | `gatedRows.prepare` (Aim, Brace, Anticipate, Diversion); the `aimTarget` hint; `gatedRows.defence`; Trigger and Cancel when `readied`, else `gatedRows.ready`; the `readyAt` hint; `gatedRows.regroup` (Regroup, Refresh) |
| `initiative`, `…folds.initiative` | after `.spycraft-turn`, `{{#if rolled}}` | a line "Initiative bonus {{bonus}}" (`spycraft.agent.initiative`); the `gcRaise` button; Press and the Delay row (`{{#if fluid}}`); the `jointLeader` hint and the joint `details` (kept as it is, class `spycraft-fluid__joint`); a sub-heading `spycraft.turnPanel.modifiers` with the pending total (`{{total}}`, `pendingHint` with `raw` on the words) and the `ul.spycraft-fluid__pending` or its placeholder; the quick events; the typed-modifier row |

Today the Initiative actions draw whenever the count is rolled, even before the fight starts, and maneuvers and the
`prepare` rows sit in that block. With no `turn` (the fight not started, or no actor) there is no `.spycraft-turn`,
so: when `rolled` and not `turn`, draw the `move` and `prepare` folds after the strip, outside `.spycraft-turn`,
without the stances. Simplest is two inline partials (`{{#*inline "foldMove"}}`, `{{#*inline "foldPrepare"}}`) used in
either place. Check that every button drawn today with `rolled && !started` is still drawn.

### 2.4 Fold states and opening

**Pure rule, `module/rules/turn-panel.js`:**

```js
/**
 * Each fold's one-line state and whether the turn needs it open.
 * @param {object} facts
 * @param {"prone"|"crouched"|null} facts.stance
 * @param {boolean} facts.readied
 * @param {string} facts.aimTarget The aimed-at target's name, or "".
 * @param {boolean} facts.refreshing
 * @param {boolean} facts.mustPress
 * @param {number} facts.pendingTotal The round's modifiers, within ±10.
 * @returns {Record<"attacks"|"move"|"prepare"|"initiative", {state: {key: string, data?: object}|null, needed: boolean}>}
 */
export function foldStates(facts) {}
```

| Fold | `state` (first that applies) | `needed` |
|---|---|---|
| `attacks` | none | never |
| `move` | `stance` → `foldState.prone` / `foldState.crouched` | never |
| `prepare` | `readied` → `foldState.readied`; `aimTarget` → `foldState.aiming` `{ name }`; `refreshing` → `foldState.refreshing` | `readied` (Trigger and Cancel are inside) |
| `initiative` | `mustPress` → `foldState.mustPress`; `pendingTotal !== 0` → `foldState.pending` `{ total }` (signed by the caller with `signed`) | `mustPress` |

Keys are relative to `spycraft.turnPanel`. In the app, map each key to its full literal string with a small lookup
object so the templates test finds them (as `GATED_ROWS` writes its keys out).

**In `_prepareContext`:** `folds[key] = { open: needed || Boolean(turnPanelRecord().folds?.[key]), state: state ? t(…) : "" }`.
Because the window redraws on every combatant update (debounced `renderSoon`), the open state must come from the
context each time, not from the DOM.

**In `_onRender`:** for each `details[data-fold]`, on `toggle`: if `fold.open` differs from what the context rendered
**and** the fold isn't `needed` this render, `saveTurnPanel({ folds: { [key]: fold.open } })`; always
`this.setPosition({ height: "auto" })`. A `details` rendered with `open` fires `toggle` after insertion; comparing with
the rendered value keeps that from saving. A fold held open because it's `needed` never writes the record, so it
closes again once the need has gone.

### 2.5 CSS (`styles/combat-rounds.css`, scoped `.spycraft-fluid-app`)

- `.spycraft-fluid` is a column with `gap: var(--spycraft-space-sm)`.
- **Row height:** the existing rules use `--spycraft-row-height`, which only `.spycraft-classic` defines, so it's unset
  in this window. Define `--spycraft-turn-row: 1.7rem` on `.spycraft-fluid-app` and use it in the panel's rules.
- **Strip:** a flex row, `align-items: center`, `gap`, a hairline under it. Count: chip (ink fill, `--spycraft-on-ink`
  words, small capitals, trimmed, `inline-block` inside a centring flex parent) butted to a bordered box with the
  number in `--spycraft-font-xl`, bold, `tabular-nums`; the arrow and next count after it, muted. Budget: caption
  above or beside the pips; the pips keep their size and their `--spycraft-target` hit area (check
  `styles/classic.css`, "Targets", applies here; if not, give each pip a 24px hit box without growing the dot). State
  chip at the right (`margin-left: auto`): outlined when waiting, ink-filled when acting; trimmed, `inline-block`.
- **Facts:** `grid-template-columns: repeat(3, 1fr)`; caption over value, both centred; no per-fact rule line.
- **Attention:** a 3px left border, `--color-level-error` when any reminder is bad, else `--spycraft-faint`; padded.
  Use `:has(.spycraft-turn__reminder--bad)`.
- **Folds:** mirror the roll dialogs' fold (`.spycraft-check-dialog__advanced`, `styles/rolls.css` lines ~100–290:
  read how its summary, caret, count and focus ring are built) under the new class names; don't reuse the dialog's
  classes. A hairline above each summary; summary a centred flex row, `min-height: var(--spycraft-turn-row)`, title
  bold, state at the right, muted, `--spycraft-font-xs`; title and state trimmed and `inline-block`; a caret that
  turns when open, no transition under `prefers-reduced-motion`; `:focus-visible` ring in `--spycraft-focus`. Body:
  a column with `gap: var(--spycraft-space-sm)` and a little foot padding.
- **Buttons in a fold** keep `.spycraft-fluid__buttons` (wrapping, two to a row).
- **Scrolling:** the window keeps `position.height: "auto"`. Cap the app at `max-height: 90vh` and make the root
  `.spycraft-fluid` the scroller, to the project's scroller rules (it pads its own foot, the window's body has no
  bottom padding, it reaches into the right padding keeping 3px). See how another auto-height window of the system
  does it and what the audit's `foot` and `edge` checks need (`docs/design/classic-style.md`, grep "foot"). With all
  four folds open on a 768px-high screen every control must be reachable.
- Delete rules left with no markup (`.spycraft-stats` isn't this window's to delete: it's shared; check before
  removing anything outside `.spycraft-fluid-app`).
- Both themes: the chips must read at 4.5:1 light and dark.

### 2.6 Strings (`languages/en.json`)

New, under `spycraft.turnPanel` (line ~75):

| Key | Text |
|---|---|
| `acting` | Acting now |
| `waiting` | Waiting |
| `modifiers` | This round's modifiers |
| `folds.attacks` | Special attacks |
| `folds.move` | Move and stance |
| `folds.prepare` | Prepare and defend |
| `folds.initiative` | Initiative |
| `foldState.prone` | Prone |
| `foldState.crouched` | Crouched |
| `foldState.readied` | Readied |
| `foldState.aiming` | Aiming at {name} |
| `foldState.refreshing` | Refreshing |
| `foldState.mustPress` | Press first |
| `foldState.pending` | {total} this round |

Reworded:

- `spycraft.settings.turnPanelOpens.hint` (line ~6591): "The turn panel opens itself once in a fight, as your first
  turn starts. After that it keeps up with the turns without coming forward, and stays closed if you close it. For the
  GC, one panel follows the NPCs' turns."
- `spycraft.combat.fluidTitle` (line ~5178): "Turn: {name}" (the window is the turn panel in the static variant too).
  Grep `tests/` and `wiki/` for the old words "Fluid Initiative:" first.

After the template is rewritten, grep for keys it no longer uses (`spycraft.turnPanel.now`, `halvesLeft`,
`spycraft.combat.pending` and others) and delete those nothing else uses. `tests/templates.test.js` lists some keys by
name (line ~501 and around); update its lists to match.

## 3. Steps

In order. `npm run lint` and `npm test` after every step.

**Step 1. Baseline.** Before any edit: `npm test`, `npm run lint`, then
`npm run smoke -- --batch m153-turn,combat,apps,m113-costs,m155-conditions,queries,layout`. Note failures: they aren't
yours, and the project memory lists known flakes (re-run a failure alone with `--grep`). Smoke runs take the lock
folder `Z:\tmp\spycraft-smoke-lock`; another session may hold it, so wait. Take a screenshot of the panel as it is, for
the before-and-after (the memory note "Sheet screenshots": copy `scripts/smoke.js` to `.smoke/` with a
`page.screenshot` hook), with the layout test's content (three conditions, nine reminders, two weapons), and record its
height.

**Step 2. Pure rules.** Add `turnPanelStep` and `foldStates` to `module/rules/turn-panel.js` and their cases to
`tests/rules/m153-turn.test.js`:
- `turnPanelStep`: the first own turn opens; a second own turn with the panel closed does nothing; an open panel
  follows whatever `enabled` is; a turn that isn't the user's does nothing and doesn't mark `opened`; a new combat id
  opens again; `enabled: false` never opens but still cues; `cue` false when not mine.
- `foldStates`: each row of §2.4's table, the order of precedence, and all-quiet facts giving four `null` states.

**Step 3. The trigger.** `module/actions/turn.js` and the app's `follow`, `openFollow`, `isOpenFor` (§2.2), the record
setting and position memory. Reword the setting's hint.
Check: `npm run smoke -- --batch m153-turn` (its first test will fail on its old expectations until step 7; rewrite
that test now if it's easier, per step 7).

**Step 4. Context.** In `FluidInitiativeApp.js`:
- Regroup `GATED_ROWS`: `prepare` (aim, brace, anticipate, diversion), `move` (withdraw), `defence`, `ready`,
  `regroup`. Same entries, same keys.
- Add `acting`, `nextCount`, `folds` to the context; sort reminders bad-first in `#turnContext`; drop
  `turn.halvesLeft` and `turn.nextCount` once the template no longer reads them.
- The stance for `foldStates`: `prone` if the actor has it, else `crouched`, else null.

**Step 5. The template** to §2.3, and the strings (§2.6). Then `_onRender`'s fold wiring (§2.4).
Check: `npm test` (templates and localization), then
`npm run smoke -- --batch m153-turn,combat,apps,m113-costs,m155-conditions,queries`. Everything that passed in step 1
passes, bar the tests step 7 rewrites.

**Step 6. CSS** to §2.5. Check by eye in both themes with a screenshot, folds closed and all open.

**Step 7. Smoke tests.**
- `tests/foundry/m153-turn.smoke.js`, first test, rewritten as "the GC's panel opens once and then only keeps up":
  with `turnPanelOpens` on, the first GC turn opens the follow window; `nextTurn` moves it to the next combatant and
  its title follows (as now); open another window after it (the agent's sheet), `nextTurn`, and the sheet is still in
  front (`sheet.position.zIndex > app.position.zIndex`); minimize the panel, `nextTurn`, it's still minimized and on
  the new combatant; close it, `nextTurn` twice, and no `-fluid-follow` window exists (wait ~300ms with `pause`, then
  expect); `FluidInitiativeApp.openFollow` by hand, `nextTurn`, it follows again. Reset the setting in `finally`.
- A new test, "the folds keep what they hold": open the panel with `FluidInitiativeApp.open`; all four folds closed
  and `[data-action=regroup]` still found; set `system.readyRound` and the `prepare` fold is open with "Readied" on
  its summary, and the record setting unchanged; clear it and the fold closes; open `move` by clicking its summary and
  the record has `folds.move: true`; trigger a redraw (`combatant.update` of `system.spent`) and it's still open;
  set `system.mustPress` and the `initiative` fold opens with "Press first". Restore the record setting to `{}` in
  `finally`.
- A new test for the strip: the count, the arrow and next count once a modifier is pending (click
  `[data-action=aim]`, expect "→" and count + 1), "Acting now" on the combatant whose turn it is and "Waiting" on the
  other's panel.
- `tests/foundry/layout.smoke.js`, the M153 test: audit the panel with the folds closed, then set every
  `details.spycraft-turn-fold` open, wait a frame, audit again. Expect no findings either time, the open count
  greater than the closed one, and the closed one still above 10. Give it a readied action and a pending modifier so
  the summaries' states are drawn and measured. Also the surprise-tag test (line ~2858) must still find and measure
  its tag.
- Wait for flags and document state, not only DOM; use `helpers.js` (`click`, `pause`, `tokensDrawn`,
  `releaseTargets`).

**Step 8. Verify the whole thing** (§4).

**Step 9. Docs.**
- `docs/ROADMAP.md`: a new milestone after the last, numbered one above the highest there (M186 on 2026-11-28;
  check, other sessions number too), "built", with what changed, the before and after heights, and the batches run.
  Amend nothing in M153's entry.
- `CHANGELOG.md`, `[Unreleased]`: one entry in our own words.
- `CLAUDE.md`: the milestones paragraph and "Where things are" (`milestones M0–M186`), and add this plan's name.
- `docs/design/architecture.md`, "Turns" (line ~7416): the once-per-fight rule, the record setting, the folds.
- `packs/src/journal/players-guide.json` and `gcs-guide.json`: grep "turn panel" and "Fluid Initiative"; change only
  sentences that describe the panel opening every turn or its old layout. The players' guide has another session's
  uncommitted edits.
- `wiki/` and `wiki/shots.json`: grep the same; re-shoot with `npm run wiki:shots -- --only <names>` if a shot shows
  the panel.

## 4. Verification & acceptance criteria

All must pass:

```sh
npm run lint
npm test
npm run build
npm run smoke -- --batch layout
npm run smoke -- --batch m153-turn,combat,apps,m113-costs,m155-conditions,queries
npm run smoke:all        # a failure re-run alone tells flaky from failing
```

Then the `text-centring` skill's measurement at 1×, 1.25× and 1.5× on the panel, folds closed and open, both themes:
the count chip, the state chip, the surprise tags, each summary's title and state, the condition chips, and every
button with an icon.

Acceptance:

1. With `turnPanelOpens` on, a GC running a fight of four combatants for three rounds sees the panel open exactly
   once. Closing it keeps it closed for the fight. A new fight opens it once again.
2. An open panel never comes in front of a window opened after it, and a minimized one stays minimized, across turn
   changes; its content and title are the current combatant's.
3. A player gets the notice, and the sound when its setting is on, on every turn of theirs, with the panel open,
   closed or its setting off.
4. Opening by hand (Alt+T, the bolt, the token HUD, the sheet's menu) still opens and raises it at any time.
5. With the layout test's content and all folds closed, the panel is under 60% of the old height (record both). With
   a plain agent on a plain turn (no conditions, no reminders), it shows the strip, three movement facts, the weapons
   and four summary lines, and nothing else.
6. Every control the old panel had exists once, with the same `data-action` and dataset, and does what it did; a
   button dragged from an open fold to the hotbar makes the same macro.
7. A fold the user opens stays open across redraws and the next time the panel opens, on that client. A fold opened
   by need (a Ready, a Press owed) closes when the need goes and writes nothing.
8. Each summary's state is right after every change (stance, Ready, Aim, Refresh, Press owed, pending total).
9. The layout batch has no finding and measures the new rows closed and open; the centring measurement passes at all
   three scales; no audit limit was raised.
10. Both themes read: screenshots light and dark, closed and open.

Report honestly: every smoke failure with whether it failed alone, and anything in §2 that turned out not to hold.

## 5. Open questions

Each has a default, so none blocks the build. Alex may overrule.

1. **Once per fight, for players too?** The plan opens the panel once per fight for everyone. The alternative is to
   keep opening it on every one of a player's own turns (once a round) and quiet only the GC's. Default: once per
   fight for both, with the notice and sound as the cue.
2. **The notice without the panel.** The "your turn" notice and sound now come even with `turnPanelOpens` off. Default:
   yes; the sound has its own setting, the notice none.
3. **Folds, not tabs.** Four folds with a state line each, closed by default, remembered per client. Tabs would hold
   the height steadier but hide the other groups' state. Default: folds, as the roll dialogs have.
4. **Which groups start closed.** All four. Should "Prepare and defend" (Aim, Brace, Ready, Regroup) start open, as
   the commonest after an attack? Default: closed; a user who wants it open opens it once.
5. **The grouping.** Withdraw sits with Move and stance; Diversion with Prepare; the stand-off tick with Special
   attacks; the GC's raise with Initiative. Say if any belongs elsewhere.
6. **The window's title** changes from "Fluid Initiative: {name}" to "Turn: {name}". Default: change it.
7. **A mock-up first?** The check dialog was chosen from three drawn options. This plan builds one design straight
   away and reports with screenshots. Say if you'd rather choose from mock-ups in `docs/design/mockups/` first.
8. **A reload mid-fight** forgets that the panel already opened, so it opens once more on the next own turn. Default:
   accept; remembering it means another client setting keyed by combat.
