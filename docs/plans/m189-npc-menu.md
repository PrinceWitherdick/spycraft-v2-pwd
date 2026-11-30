# PLAN: M189, the NPC sheet's menu entries moved into the sheet

Written 2026-11-29 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (conventions,
"Layout: words sit in the middle"), then `docs/testing.md`. Line numbers are hints from 2026-11-29; grep for the named
symbol. This file replaces the M188 plan that was here. M188's plan was never committed, so it was copied to
`docs/plans/m188-half-actions.md` before this was written; step 7 fixes `CLAUDE.md`'s citation.

Other Claude sessions may be editing this tree. `git status` shows uncommitted work that isn't yours, some of it in
files this plan touches (`module/sheets/NpcSheet.js`, `templates/actor/combat.hbs`, `templates/actor/npc/*.hbs`,
`styles/combat.css`, `tests/foundry/npc.smoke.js`, `layout.smoke.js`, `helpers.js`, `languages/en.json`). Build on the
working tree as it stands, leave unrelated hunks alone, and don't commit unless Alex asks. If `docs/ROADMAP.md`
already has an M189 that isn't this, take the next free number and use it everywhere this plan says M189.

## 1. Goal and constraints

**Alex's request, in his words:** "We have a bunch of things hidden in the npc Toggle Options - Heal vitality, heal
wounds, boost defense with a die ect. This is not good UI. We need to move that into the sheet itself. The only things
that should stay in that are the default stuff like Detach Window, Configure Sheet, Configure Ownership, Prototype
token ect".

**"Toggle Options"** is the `⋮` button in the window's title bar (core's "Toggle Controls" menu). The system adds nine
entries to it on the NPC sheets today, through `NpcSheet.DEFAULT_OPTIONS.window.controls`
(`module/sheets/NpcSheet.js` about line 164). `ClassicNpcSheet` extends `NpcSheet` and inherits them.

| Menu entry (action) | Label key | Shown now to | Where it goes |
| --- | --- | --- | --- |
| `turnPanel` | `spycraft.turnPanel.open` | owner | Nowhere new: `templates/actor/combat.hbs` line 31 already draws this button in a fight (`combat.fighting`). Only leaves the menu. |
| `healVitality` | `spycraft.dice.healVitality` | owner | Combat tab, "In play" panel, new dice row. GC only. |
| `healWounds` | `spycraft.dice.healWounds` | owner | Same row. GC only, special NPCs only. |
| `boostDefense` | `spycraft.dice.boostDefenseControl` | owner | Same row. GC only. |
| `findImprovised` | `spycraft.improvised.find` | owner | Same row. Owner. |
| `drainLevel` | `spycraft.drain.button` | GC | Same row. GC only. |
| `recoverLevel` | `spycraft.drain.recoverButton` | GC | Same row. GC only, and only while `system.drained > 0`. |
| `copyStatBlock` | `spycraft.npc.copyStatBlock` | everyone | Stat block tab (`build.hbs`), a button row at its top. Everyone. |
| `importStatBlock` | `spycraft.npc.import` | owner, unlocked | Same row, only in edit mode. |

**After the change** an NPC sheet's menu holds only what core and modules put there (Configure Sheet, Configure
Ownership, Prototype Token, the artwork entries, detach and so on). The system adds nothing to it.

**Hard rules:**

- **No handler changes.** Every action above is already registered on the sheet (`combatActions` in
  `module/sheets/combat-context.js` about line 388, and `NpcSheet`'s own `copyStatBlock`/`importStatBlock`), and a
  `data-action` button inside the sheet reaches the same handler the menu did. Don't touch `healWithDice`,
  `boostDefenseWithDice`, `drainLevel`, `recoverLevel`, `findImprovised` or `importStatBlock`.
- **Who sees what changes on purpose for three buttons.** `healWithDice` and `boostDefenseWithDice`
  (`module/actions/action-dice.js` about lines 564 and 597) return silently for a non-GC on an NPC, so the menu showed
  a player-owner three entries that did nothing. In the sheet, heal and boost are drawn for the GC only.
- **Heal wounds is drawn for special NPCs only.** On a standard NPC `healWithDice(…, "wounds")` falls through to the
  vitality branch and lowers the scene's damage, the same as Heal vitality: two buttons, one effect.
- **Heal and Boost stay enabled when they'll be refused.** In a fight Heal warns `spycraft.dice.healInCombat`; with a
  boost held, Boost warns `spycraft.dice.defenseBoostHeld`. The warning tells the GC why, and `gc-dice.smoke.js`
  checks both. Don't disable them.
- **`DICE_CONTROLS` stays** in `combat-context.js`: `AgentSheet` still spreads it (line 216). Only its comment changes.
- **Both NPC sheets are covered by the same two templates.** `NpcSheet` and `ClassicNpcSheet` both draw
  `templates/actor/npc/combat.hbs` and `templates/actor/npc/build.hbs`. No change to
  `templates/actor/npc/classic/record.hbs`, `header.hbs` or the shared `templates/actor/combat.hbs`.
- New keys go in `languages/en.json` with the Edit tool only (LF, no BOM, 2-space, hand-collapsed lines; never rewrite
  the JSON). Say "GC", never "GM", in strings and docs. Tabs, double quotes, LF. System id only through
  `module/system-id.js`.
- New buttons are added, so the layout rules apply: extend the layout batch (step 5) and run the `text-centring`
  skill at 1×, 1.25× and 1.5× on the two new rows (section 4).
- Hover hints: a hint on a button that is a box of its own is allowed (`docs/design/classic-style.md`, "Hover
  hints"); the existing In play buttons do this. Don't put a hint on the row or the panel.

**Non-goals:** the agent sheets' menu (`AgentSheet` line 215: the same dice entries plus Rest and Strategies), the
vehicle sheet's "start a chase" entry (`VehicleSheet._getHeaderControls`, line 83), the item and organization sheets;
see open question 1. No new dialogs, no change to what any action does, no GC-dice count on the sheet.

## 2. Architecture and file map

| File | Change |
| --- | --- |
| `module/sheets/NpcSheet.js` | Delete `window.controls` and its comment (keep `resizable: true`); drop the `DICE_CONTROLS` import. `#playContext()` gains `dice`. Fix the doc comment that says "header menu". |
| `module/sheets/combat-context.js` | `DICE_CONTROLS`'s doc comment: the agent sheets' header menu only; the NPC sheets draw these as buttons (M189). |
| `templates/actor/npc/combat.hbs` | In the `spycraft-npc-play` panel, a dice row above the existing `play.buttons` row. |
| `templates/actor/npc/build.hbs` | A button row at the top of the tab: Copy stat block, and Import stat block in edit mode. |
| `styles/combat.css` | Only if needed: the build tab's row (see step 3). The dice row reuses `.spycraft-npc-play__buttons` (about line 508). |
| `languages/en.json` | New `spycraft.npc.play.diceGroup`, `spycraft.npc.statBlockTools`, `spycraft.dice.boostDefenseHint`. |
| `tests/templates.test.js` | A static guard: `NpcSheet.js` declares no header controls. |
| `tests/foundry/gc-dice.smoke.js` | The four `pickHeaderControl(sheet, …)` calls on an NPC sheet become clicks on the sheet's buttons. |
| `tests/foundry/npc.smoke.js` | `menuActions`, `importShown`, `copiedStatBlock` read the sheet's buttons; a new test that the menu holds nothing of ours, and who sees which button. |
| `tests/foundry/layout.smoke.js` | A new test drawing and auditing both rows on both NPC sheets. |
| `docs/design/architecture.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md` | Step 7. |

**Context added in `#playContext()`** (`NpcSheet.js` about line 391; it already has `button(action, label, icon,
extra)`, `owner`, `system` and `actor` in scope):

```js
// What the GC's dice and the fight's harm do to the NPC, once in the header's menu (p64, p335, p399; M189). Healing
// and the boost spend the GC's dice, so only the GC is offered them; a standard NPC has no wounds to heal apart
// from its damage this scene (healWithDice, module/actions/action-dice.js).
const gc = game.user.isGM;
const dice = [
	...(gc ? [button("healVitality", t("spycraft.dice.healVitality"), "fa-solid fa-heart-pulse", { hint: t("spycraft.dice.healHint") })] : []),
	...(gc && system.special ? [button("healWounds", t("spycraft.dice.healWounds"), "fa-solid fa-kit-medical", { hint: t("spycraft.dice.healWoundsHint") })] : []),
	...(gc ? [button("boostDefense", t("spycraft.dice.boostDefenseControl"), "fa-solid fa-shield-halved", { hint: t("spycraft.dice.boostDefenseHint") })] : []),
	...(owner ? [button("findImprovised", t("spycraft.improvised.find"), "fa-solid fa-chair")] : []),
	...(gc ? [button("drainLevel", t("spycraft.drain.button"), "fa-solid fa-droplet-slash")] : []),
	...(gc && system.drained > 0 ? [button("recoverLevel", t("spycraft.drain.recoverButton"), "fa-solid fa-droplet")] : [])
];
```

Return it as `dice` beside `buttons`. Icons and labels are the ones `DICE_CONTROLS` uses, so nothing is renamed.
`system.special` is the flag the header template already tests (`header.hbs` line 19); confirm it equals
`system.damageKind === "special"` for NPCs (`combat-context.js` line 111 uses the latter) and use whichever the data
model defines; if they can differ, use `damageKind`, since that is what `healWithDice` branches on.

**New strings** (wording may be tightened, meaning may not):

- `spycraft.npc.play.diceGroup`: "Dice and harm" (the row's `aria-label`; not drawn).
- `spycraft.npc.statBlockTools`: "Stat block" (the build row's `aria-label`; not drawn).
- `spycraft.dice.boostDefenseHint`: "Spend one of the GC's dice: +2 Defense for as many rounds as it rolls. One die
  boosts a character's Defense at a time."

## 3. Steps

### Step 1: the menu (`module/sheets/NpcSheet.js`, `module/sheets/combat-context.js`)

- In `NpcSheet.DEFAULT_OPTIONS.window`, remove the `controls` array and the comment above it, leaving
  `window: { resizable: true }`.
- Change the import on line 41 to `import { bindConditionSearch, combatActions, combatContext } from "./combat-context.js";`.
- Keep `copyStatBlock` and `importStatBlock` in `actions`, and every `combatActions` entry.
- `npcStatBlock`'s doc (about line 125) says "as the header menu's Copy stat block copies it": make it "as the Stat
  block tab's Copy stat block copies it".
- `combat-context.js`, the comment over `DICE_CONTROLS` (about line 369): "The agent sheets' header-menu entries for
  spending dice on healing and Defense (p64, p335, p399), which combatActions handle. The NPC sheets draw the same
  actions as buttons on their Combat tab (M189)."
- Check: open nothing yet; `npm run lint` (an unused import fails it).

### Step 2: the dice row (`NpcSheet.js`, `templates/actor/npc/combat.hbs`, `languages/en.json`)

- Add `dice` to `#playContext()` as in section 2.
- In `combat.hbs`, inside `<section class="spycraft-panel spycraft-npc-play">`, directly after the `h2` and before
  the existing `<div class="spycraft-npc-play__buttons">`:
  ```hbs
  {{!-- The GC's dice on healing and Defense, an improvised weapon and a drained level (p64, p335, p342, p349): once
        in the title bar's menu (M189). --}}
  {{#if play.dice.length}}
  <div class="spycraft-npc-play__buttons spycraft-npc-play__dice" role="group" aria-label="{{localize 'spycraft.npc.play.diceGroup'}}">
  	{{#each play.dice}}
  	<button type="button" data-action="{{action}}" {{#if hint}}data-tooltip="{{hint}}"{{/if}} {{#if disabled}}disabled{{/if}}><i class="{{icon}}" inert></i> {{label}}</button>
  	{{/each}}
  </div>
  {{/if}}
  ```
  The markup matches the existing row's buttons so `styles/combat.css`'s `.spycraft-npc .spycraft-npc-play__buttons`
  rules (flex, wrap, `gap: 0.3rem`, `margin-bottom: 0.5rem`) apply unchanged. A player-owner gets one button (Find an
  improvised weapon); an observer gets none and no empty `div`.
- The existing row draws even when `play.buttons` is empty? It can't be: `spendReputation` is always in it. Leave it.
- Add the two keys under `spycraft.npc.play` and `spycraft.dice` with Edit, each beside a neighbour
  (`spycraft.dice.boostDefenseControl` is about line 2577).

### Step 3: the stat block row (`templates/actor/npc/build.hbs`, maybe `styles/combat.css`)

- In `build.hbs`, after the `{{#each choiceLists}}…{{/each}}` datalists and before
  `<section class="spycraft-panel spycraft-npc__basics">`:
  ```hbs
  {{!-- The NPC written the book's way (p445): copied by anyone who sees the sheet, read back in by an owner
        unlocked. Once in the title bar's menu (M189). --}}
  <p class="spycraft-button-row spycraft-npc__statblock-tools" role="group" aria-label="{{localize 'spycraft.npc.statBlockTools'}}">
  	<button type="button" class="spycraft-button" data-action="copyStatBlock"><i class="fa-solid fa-copy" inert></i> {{localize "spycraft.npc.copyStatBlock"}}</button>
  	{{#if editMode}}
  	<button type="button" class="spycraft-button" data-action="importStatBlock"><i class="fa-solid fa-file-import" inert></i> {{localize "spycraft.npc.import"}}</button>
  	{{/if}}
  </p>
  ```
  `editMode` is already `isEditable && unlocked` (`module/sheets/edit-mode.js`), the menu entry's old `visible()`.
  `.spycraft-button-row` is in `styles/combat.css` (about line 26) and `record.hbs` line 137 uses it with
  `.spycraft-button` children: copy that pattern. A `role="group"` on a `p` is fine for the a11y batch only if other
  templates do it; if `npm run smoke -- --batch a11y` or the templates test objects, make it a `div`.
- Copy must work for a viewer who can't edit. ApplicationV2 runs `data-action` clicks for any viewer, and
  `#onCopyStatBlock` only reads; confirm in the smoke test of step 4 rather than assuming. If a non-editable sheet
  disables every button (core's `_toggleDisabled`; `SpycraftItemSheet.js` about line 91 documents the same problem
  and its fix), re-enable this one the way that sheet does.
- The row sits above the tab's first panel. If it touches the panel, or the buttons stretch the row's width, add the
  least CSS under the `.spycraft-npc` block in `styles/combat.css` (`margin: 0 0 0.5rem`, buttons `flex: 0 0 auto;
  width: auto` as line 515 does) and nothing else. Check both sheets: the Classic one styles panels differently
  (`styles/classic-worksheet.css`).

### Step 4: the tests that used the menu

**`tests/templates.test.js`:** add one `it` in whichever `describe` holds the sheet-source checks (or a new
`describe("NPC sheet menu (M189)")`): read `module/sheets/NpcSheet.js` and `module/sheets/ClassicNpcSheet.js` as text
and expect neither to match `/controls\s*:/`, `/_getHeaderControls/` or `/DICE_CONTROLS/`. Message: "the NPC sheets
add nothing to the title bar's menu; put it in the sheet".

**`tests/foundry/gc-dice.smoke.js`** (lines 121, 127, 133, 143, 152): replace each
`pickHeaderControl(sheet, "<action>")` with `await click(sheet, ".spycraft-npc-play__dice [data-action=<action>]")`
(`click` is in `helpers.js`, line 171; add it to the import and drop `pickHeaderControl` if nothing else in the file
uses it). The calls inside `withDice(…, async () => { … })` stay inside it, before their `waitFor` (memory: "wrap
click + waitFor inside withDice"). The two inside `refusedWith(…, () => pickHeaderControl(…))` become
`() => click(sheet, …)`; read `refusedWith` (top of the file) and make sure it awaits its callback, and make it do so
if not. The sheet re-renders after each update, which `click` already waits through.

**`tests/foundry/npc.smoke.js`** (lines 21–35, 262–269):

- `menuActions` stays (the new test uses it). `importShown` becomes
  `(sheet) => Boolean(sheet.element.querySelector("[data-action=importStatBlock]"))`; fix its comment.
- `copiedStatBlock`: replace the `menuActions(...).toContain("copyStatBlock")` line with
  `find(sheet, "[data-action=copyStatBlock]")`; keep calling the handler as it does now.
- The comment on line 263 becomes "Import is on the Stat block tab, for an owner with the sheet unlocked".
- New test, "the title bar's menu holds only core's entries, and the sheet holds ours (M189)", for each class in
  `Object.keys(CONFIG.Actor.sheetClasses.npc)` (the pattern at `layout.smoke.js` line 498), on a special NPC with
  `system.drained` 1 (`npc.update({ "system.drained": 1 })`; `drained` is a count field on the NPC model,
  `module/data-models/npc.js` line 96):
  - `menuActions(sheet)` contains none of `turnPanel`, `healVitality`, `healWounds`, `boostDefense`, `findImprovised`,
    `drainLevel`, `recoverLevel`, `copyStatBlock`, `importStatBlock`;
  - `sheet.options.window.controls` has no entry whose `label` starts with `"spycraft."`;
  - the sheet has one each of `.spycraft-npc-play__dice [data-action=X]` for `healVitality`, `healWounds`,
    `boostDefense`, `findImprovised`, `drainLevel`, `recoverLevel`, and `[data-action=copyStatBlock]`;
  - on a standard NPC (the default category) with `drained` 0: no `healWounds` and no `recoverLevel` button, the
    other four present.
- New test or an added part, "a player sees no GC dice buttons (M189)": the smoke user is the GC, so follow how
  `gc-dice.smoke.js` or another file uses `makePlayer` (`helpers.js`) to render or build context as a player. If the
  harness can't render a sheet as another user, test the context instead: stub `game.user.isGM` the way an existing
  test does (grep `isGM` in `tests/foundry`), call `sheet._prepareContext({})` and expect `play.dice` to hold only
  `findImprovised`. Don't invent a new harness mechanism; if neither route exists, skip this test and say so in the
  roadmap entry.
- Grep `tests/foundry` for any other `pickHeaderControl` or `_headerControlButtons` used on an **NPC** sheet and fix
  it the same way. As of writing only the lines above are. The agent-sheet uses (`rolls.smoke.js` 227 and 235,
  `combat.smoke.js` 880, `m51.smoke.js` 81, `m162-record.smoke.js` 155) stay as they are.

### Step 5: the layout batch (`tests/foundry/layout.smoke.js`)

Add a test beside the other NPC sheet tests (about line 519), "the NPC sheets' dice row and stat block row (M189)":

- A special NPC named "Layout Dice", `system.drained` 1, so all six dice buttons draw. Give it a quality that adds
  In play buttons too (the tests near line 491 show how qualities are set) so the two rows stand one over the other.
- For each class in `Object.keys(CONFIG.Actor.sheetClasses.npc)`: set `flags.core.sheetClass`, `renderSheet`, unlock
  it (`setEditMode(sheet, true)` or the file's own way) so Import draws, then
  `audit("npc dice row (<modern|classic>)", sheet.element.querySelector(".spycraft-npc-play"))` and
  `audit("npc stat block row (<modern|classic>)", sheet.element.querySelector(".spycraft-npc__statblock-tools").parentElement)`
  after turning to the tab each is on (`sheet.changeTab("combat" | "build", "primary")`): the audit measures drawn
  boxes, and a hidden tab has none.
- Expect each audit to have measured at least one piece (the file's other tests show how the count is read), so a
  skipped row can't pass.
- Fix every finding in CSS. Don't raise a limit. Likely ones: `stack` (the two button rows less than 2px apart, or
  the stat block row against the panel under it), `sideways` (a long label past the tab's content box at the Classic
  sheet's 760px: the rows wrap, so this should not occur), `foot`/`edge` unchanged.

### Step 6: verify (section 4), fix every finding

### Step 7: docs

- `docs/design/architecture.md`: line 397's bullet ("the agent and NPC sheets' header menus heal…"): the agent
  sheets' header menu and file rail, and the NPC sheets' Combat tab (M189). Line 1191 is about the agent's Rest
  entry: leave it. Grep the file for "header menu", "header's menu" and "Copy stat block" and fix any other NPC
  mention.
- `docs/ROADMAP.md`: add "## M189: The NPC sheet's menu entries moved into the sheet (built, <date>)" after M188, in
  the house form of M186–M188's entries: what Alex asked, the table of where each entry went, who sees what and why
  it changed (the three GC-only buttons, Heal wounds on special NPCs only), tests rewritten, smoke results, and the
  agent and vehicle menus left for a decision. Update the file's milestone range line if it has one. Lines 400 and
  5408 are history; leave them.
- `CHANGELOG.md`, under `[Unreleased]`: one bullet in plain words for a GC: healing an NPC, boosting its Defense,
  finding an improvised weapon and draining a level are buttons on the NPC sheet's Combat tab, and Copy and Import
  stat block are on its Stat block tab; the title bar's menu holds only Foundry's own entries.
- `CLAUDE.md`: "M188 (… `PLAN.md`) is built and smoke-tested." cites `docs/plans/m188-half-actions.md` instead; add
  "M189 (the NPC sheets' title-bar menu entries moved onto the Combat and Stat block tabs, `PLAN.md`) is built and
  smoke-tested." once it is; "milestones M0–M188" becomes "M0–M189".
- Grep `wiki/` for "Heal vitality", "Boost Defense", "Copy stat block", "Import stat block", "menu" near "NPC". Fix
  any page that sends the reader to the `⋮` menu on an NPC sheet. If a shot in `wiki/shots.json` shows the NPC
  Combat or Stat block tab, note in the roadmap entry that it's out of date; don't run `npm run wiki:shots` unless
  Alex asks.
- Wiki and guide pages inside the system (grep `packs/src` journal sources and `templates` for the same phrases).

## 4. Verification and acceptance

Smoke runs take the lock folder `Z:\tmp\spycraft-smoke-lock`; if another session holds it, wait. Known flakes are
listed in the session's memory index; a failure that passes alone with `--grep` is a flake, anything else is yours.

After steps 1–3:

```sh
npm run lint
npm test
```

After steps 4–5, each batch alone:

```sh
npm run smoke -- --batch npc
npm run smoke -- --batch gc-dice
npm run smoke -- --batch layout
npm run smoke -- --batch a11y
```

Then the `text-centring` skill's measurement at 1×, 1.25× and 1.5× on the two new rows' markup (the dice row and the
stat block row), on both the Modern and the Classic NPC sheet's styles. The layout audit is known to miss an icon
inside a button; this run is what checks the icon and label sit on one middle.

Then:

```sh
npm run smoke:all
npm run build
```

**Accepted when:**

1. `npm run lint`, `npm test` and `npm run build` pass.
2. The four batches pass; `smoke:all` has no failure beyond the known flakes, each of which passes alone.
3. The layout batch reports no finding with the limits unchanged, and measured both new rows on both NPC sheets. The
   centring run reports nothing off-centre at the three scales.
4. As the GC, on both the Modern and the Classic NPC sheet: the `⋮` menu shows no Spycraft entry; the Combat tab's
   In play panel shows Heal vitality, Boost Defense with a die, Find an improvised weapon and Drain a level, plus
   Heal wounds on a special NPC and Recover a drained level on a drained one; each does what the menu entry did
   (same dialog, same note, same warning in a fight or with a boost held). The Stat block tab shows Copy stat block,
   and Import stat block only while unlocked.
5. As a player who owns the NPC: only Find an improvised weapon in the dice row; Copy on the Stat block tab. As an
   observer: no dice row; Copy still works.
6. In a fight, the Open turn panel button is on the Combat tab as before (it never depended on the menu).
7. `git diff` shows no change to `module/actions/**`, `templates/actor/combat.hbs`,
   `templates/actor/npc/classic/record.hbs`, `module/sheets/AgentSheet.js` or `VehicleSheet.js` from this work, and
   `DICE_CONTROLS` still exported and used by `AgentSheet`.

## 5. Open questions

None blocks the build; each has the plan's assumption, which Alex can overrule.

1. **Other sheets' menus.** Alex named the NPC sheet. The agent sheets' menu holds the same dice entries plus Rest
   and Strategies (the Modern agent file already has Heal and Boost in its rail; the Classic agent sheet has them
   only in the menu), and the vehicle sheet's holds "start a chase". The plan leaves them. Doing them next would be a
   milestone of its own.
2. **Placement.** The plan puts the dice and harm buttons in the Combat tab's In play panel and the stat block
   buttons at the top of the Stat block tab. The alternative for healing is beside the vitality, wounds and scene
   damage in the Modern sheet's header, but the Classic sheet has no header, so the two sheets would differ.
3. **Players lose three dead entries.** A player who owns an NPC saw Heal vitality, Heal wounds and Boost Defense in
   the menu, and they did nothing for a non-GC. The plan shows them to the GC only.
4. **Heal wounds on a standard NPC** is not drawn, since it does exactly what Heal vitality does there.
5. **Recover a drained level** is drawn only while a level is drained; the menu always showed it and warned.
