# The Modern agent sheet, rebuilt as an agent's file: M148–M154

A plan for rebuilding the on-hold Modern agent sheet around how the game is played, in the ops look, so it reads like
something from a spy film. Written 2026-11-24 from the templates, the stylesheets and the dnd5e system's sheet (6.1.1);
no Foundry ran in that session, so nothing here was seen drawn. Line numbers are hints: grep for the named function.

The house rules are in `CLAUDE.md`, `docs/LEGAL.md`, `docs/testing.md`, `docs/design/ops-style.md` and
`docs/design/classic-style.md`. Read all five before starting. Build the milestones in order. **M148 ends at a gate:
stop and show Alex the pictures before building M149.**

## 1. What's wrong now

- **The Classic sheet is the book's record sheet** (p501–502): everything an agent has, on two pages, in boxes under
  ink banners. It is right for a player who wants the paper sheet. It is 1240px wide and shows build data (ranks, misc
  modifiers, result caps, "total = parts" rows) at the same weight as what gets rolled.
- **The Modern sheet is on hold** (`docs/design/architecture.md`, "The Modern sheet is on hold"). It has the same
  contents as plain tiles and tables. Its Agent tab is one long scroll: attributes, saves, checks, base attacks,
  class abilities, point buy, combat tiles, weapons, armor, vehicles, conditions, injuries, then all the skills with
  six columns each, then every focus. Nothing is ranked by how often it's used.
- **Neither looks like a spy's anything.** The ops look (the Intel Phase window, the globe) does, and already has the
  tokens for a terminal, a manila folder and a rubber stamp.

## 2. How the game is played, and what that asks of the sheet

Ranked by how often a player reaches for it at the table. The sheet's layout follows this order.

| How often | What the player does | What they need in sight |
|---|---|---|
| Every few minutes | Rolls a skill check | The skill's name and bonus, one click. Of about 30 skills an agent leans on 6–10. |
| Every few minutes | Spends or gains an action die | How many are left, the die's size, and the things to spend one on |
| Every round of a fight | Attacks | Each weapon in hand: attack bonus, damage, error and threat, range, shots left, reload |
| Every round of a fight | Takes damage, is attacked | Vitality, wounds, Defense, damage reduction, the saves |
| Most rounds | Uses a stance, trick or class ability | Its button, and its text one click away |
| Each fight | Rolls initiative, checks speed, gains or loses a condition | Initiative, speed, the conditions held |
| Each mission | Picks gear, makes Request and Gear checks, readies weapons | The Gear tab |
| Each session or less | Calls a contact, plays a subplot, reads their background | The Dossier tab |
| Each level | Gains a level, spends skill points, buys a feat | The Career tab, in edit mode |
| Once | Point buy, origin, proficiencies | The builder; the Career tab in edit mode |

So: the top three rows are never more than a glance away, on any tab. The next three are on the first tab without
scrolling at the default size. Everything from "each mission" down is behind a tab. Build data is behind the edit
switch.

## 3. What to take from dnd5e

Ideas only. Copy no code, markup, CSS, art or fonts from it (it's MIT, but its look is its own and ours must be ours).

| dnd5e does | We take |
|---|---|
| A left sidebar that stays put across tabs: portrait, AC, HP meter, initiative, speed, then Favorites | A rail down the left with the vitals, action dice, saves, conditions and pins (M149) |
| HP as a meter you click to type in; fields take `+5` and `-3` | The same for vitality, wounds, subdual and stress (M149) |
| Play and Edit as a title-bar switch; play shows text, edit shows fields and cogs; fields that change in play stay live in both | We have the switch (`EditModeMixin`). Move more behind it (M150–M152) |
| Sums in a hover tooltip, not on the sheet | We have `breakdown` on every total. Keep the sums off the page |
| Skills as one list: a mark, the name that rolls, the bonus | A one-line skill row; ranks, misc and cap only in edit mode (M150) |
| One list piece for inventory, features and spells: light section head, rows split by hairlines, a row opens to its description, a search box and filters | One list piece of our own, used for weapons, abilities, feats and gear (M150–M152) |
| Empty groups aren't drawn in play mode | The same: no empty panels, no placeholder rows, outside edit mode |
| Death saves in a tray that only matters when dying | Subdual, stress and critical injuries only show when there's something to show (M149) |
| A context menu on each row for the rare actions | Rare row actions go in a menu (M152) |
| Favorites, dragged into the sidebar | Pins (M153) |
| An icon-only tab strip hanging off the right edge | We have it (`tab-rail.hbs`, `RailSheetMixin`). Keep it |

What not to take: dnd5e's keyboard support is thin (links without `href`, no key handlers). Ours follows
`classic-style.md`, "Keyboard and focus" and "Targets", on this sheet too.

## 4. Decisions

Made here; tell Alex if one turns out wrong rather than quietly doing otherwise.

1. **Rebuild `ModernAgentSheet` in place.** Don't add a third sheet. Nobody can pick Modern today, and the smoke
   harness runs the whole suite on it (`tests/foundry/harness.js:298`), so a rebuilt Modern is tested by every batch
   from the first day. Keep the class name, the `agentSheet` setting's `modern` value and the `spycraft-agent-modern`
   class. The label players see becomes "Agent file" (M154).
2. **Leave Classic alone.** No Classic template, style or test changes, except where a shared partial gains a
   parameter, and then Classic's output must be the same as before. `ClassicAgentSheet` stays the default.
3. **Leave `AgentSheet`'s context and actions alone where possible.** The base class (`module/sheets/AgentSheet.js`)
   already gives both layouts everything. Add to the context; don't rename or remove what Classic reads.
4. **Everything stays in the DOM.** The agent sheets hide edit-only parts by CSS (`.spycraft-edit-only` under
   `.spycraft-editing`; `EDIT_MODE_REDRAWS = false`), and about 60 smoke files click things on the sheet. So: hide with
   tabs, `<details>`, `hidden` and CSS. Don't drop markup from play mode, and don't render a row's text lazily.
   Keep every `data-action` name, every field `name`, `data-item-id`, `data-skill`, `data-save`, `data-ref`,
   `data-condition` and the tab ids `main`, `career`, `gear`, `wealth`, `dossier`, `notes`.
5. **The look is the ops look**, extended for a sheet (§5), in two themes (Alex, 2026-11-24, at M148's gate): the
   **terminal** (green on dark, `spycraft-ops themed theme-dark`, like the Intel Phase window) and the **paper file**
   (the same pieces on white, `spycraft-ops spycraft-ops--paper themed theme-light`). Both have the same layout and
   markup; the paper file is a second set of token values in `styles/ops.css`, plus a few sheet rules in
   `styles/agent-file.css` under `.spycraft-ops--paper`. Each browser picks one (M149 item 1).
6. **Default size 920 × 860**, usable down to 720 wide. Below about 760 the rail moves above the tabs as a strip
   (a container query, as the Modern sheet uses now).
7. **No new stored data until M153.** Pins are the only new field. Open/closed sections and the skills filter are
   per-browser view state (§7).

## 5. The look: an agent's file on a field terminal

The frame is the ops terminal: brushed-metal title bar, dark green panels, phosphor headings, amber values. On it sits
the agent's **file card**, a manila card with the photo, names and a stamp. The shapes are our own. Nothing copies the
book's frames, furniture or art, and no setting name, organization or code name appears (`docs/LEGAL.md`).

### Rules, on top of `docs/design/ops-style.md`

- **Body text is the body font** (Signika) in `--spycraft-ops-text`, at `--spycraft-font-sm` or larger. A sheet is read
  for hours, so phosphor is for headings and lit edges only, and amber for values. Nothing a player reads is under
  0.75rem (the type floor, `tests/classic-style.test.js` `PLAYABLE_REM`).
- **Numbers that are rolled or tracked are readouts:** `--spycraft-ops-font-readout` (VT323), amber, 1rem or larger.
  That's attribute modifiers, save and skill bonuses, attack bonuses, Defense, vitality and wounds, action dice.
- **The file card is typed:** "Spycraft Courier Prime" (bundled, `styles/briefing.css`) in `--spycraft-ops-manila-ink`
  on `--spycraft-ops-manila`. Only the card and its stamp use manila.
- **No ink bars.** A section head is an uppercase tracked phosphor label over a 1px `--spycraft-ops-edge` rule
  (the ops `spycraft-heading`). A list's column captions are one line of dim uppercase 0.75rem labels, drawn once, with
  no fill. Rows are split by 1px `--spycraft-ops-edge-dim` rules. No table has a filled head.
- **One accent per state:** amber is chosen or held (a stance on, a weapon in hand, a condition held); phosphor is
  good or ready; `--spycraft-ops-alert` is bad (wounded, out of ammo, over a limit).
- **Every colour is a token in `styles/ops.css`.** A new one is added there and to the guide's table. The new
  stylesheet names no colour (`tests/ops-style.test.js`).
- **Motion** follows the ops rules: `applyOpsMotion(element)` on first render, `bootOps(element)` once as the sheet
  opens, `decodeText` on the code name once as it opens, `flashOps` on a meter only when its own field was just changed
  by this user. Nothing loops. Everything is under `[data-ops-motion="full"]`.
- **Words sit in the middle** (`CLAUDE.md`). Every new chip has the 2px radius the audit looks for.

### New shared pieces

Each goes in `styles/ops.css` if another ops surface could use it, otherwise in the sheet's own stylesheet. Each is
named in `docs/design/ops-style.md`.

| Piece | Class | What it is |
|---|---|---|
| File card | `spycraft-file-card` | The manila card: photo at the left with a paper-clip shape drawn in CSS, typed lines, a stamp turned a few degrees (`spycraft-ops__stamp` exists) |
| Meter | `spycraft-ops__meter` | A bar with its fill from `--meter` (0–1), the value over the maximum in the readout font on top. `role="meter"`, `aria-valuenow`, `aria-valuemax`, `aria-label`. Its value is a field (see M149) |
| Readout tile | `spycraft-ops__readout` | A small label over a big readout number, optionally a roll button. Replaces `spycraft-stat` on this sheet |
| Dice tray | `spycraft-dice-tray` | Action dice as a row of die shapes: lit for one in the pool, dark for one spent. Past 8 dice it shows "×N" instead |
| List | `spycraft-list`, `spycraft-list__head`, `spycraft-list__row`, `spycraft-list__name`, `spycraft-list__cell`, `spycraft-list__more` | The light list in §3: a caption line, hairline rows, a row that opens (`<details>`) to its text |
| Filter bar | `spycraft-list-tools` | A search field and toggle chips over a list |

## 6. The layout

```
┌ ◐ edit ─ title bar ──────────────────────────────────────── ⋮ ✕ ┐
│ ┌─ RAIL ─────────┐ ┌─ FILE CARD ────────────────────────────┐  │▌Field
│ │ Vitality ▓▓▓░  │ │ [photo] CODE NAME          [ STAMP ]   │  │▌Abilities
│ │ Wounds   ▓▓▓▓  │ │         Real name                      │  │▌Gear
│ │ Defense  Init  │ │         Class 3 / Class 2 · Level 5    │  │▌Dossier
│ │ Speed    DR    │ └────────────────────────────────────────┘  │▌Wealth
│ │ ACTION DICE    │ ┌─ the open tab ─────────────────────────┐  │▌Career
│ │ ⬢⬢⬢⬡  d6  [spend]│ │                                      │  │▌Notes
│ │ Fort Ref Will  │ │                                        │  │
│ │ Conditions     │ │                                        │  │
│ │ Pins (M153)    │ │                                        │  │
│ └────────────────┘ └────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

- **Rail** (about 220px, on every tab): what's needed every round, top to bottom in §2's order.
- **File card** (on every tab, about 96px tall): who this is. It shrinks to one line (photo, code name) when the open
  tab isn't Field, so the other tabs get the height. Do this by a class on the window from `changeTab`, not a redraw.
- **Tabs** on the right-edge rail, icon-only, as now:

| Tab id | Label | Holds |
|---|---|---|
| `main` | Field | Attributes, skills, weapons, actions, armor in a line |
| `abilities` (new) | Abilities | Class abilities, feats, proficiencies, Talent and Specialty |
| `gear` | Gear | Request and Gear checks, mission gear, picks, the rest of the Gear panels, armor, vehicles |
| `dossier` | Dossier | Profile, subplots, contacts, Interests, languages, membership |
| `wealth` | Wealth | As now |
| `career` | Career | Classes, levels, level up, point buy, skill points |
| `notes` | Notes | As now |

## 7. View state

A sheet redraws on every update, so anything the user opened must survive a redraw, and should survive a reload.

- `AgentSheet` keeps `<details data-keep-open="key">` open across redraws already (`#openDetails`,
  `_onRender`). Use it for every row and section that opens. Keys must be stable: `ability:<class id>:<ability key>`,
  `feat:<item id>`, `gear:<item id>`.
- The skills filter (Trained or All), the skill search text and the Abilities search text are fields that must not
  submit: give them no `name` and keep their values on the sheet instance, reapplied in `_onRender` (as
  `bindConditionSearch` does for conditions, `module/sheets/combat-context.js`).
- Save the skills filter per browser and actor. Look at how `module/sheets/restore-open-sheets.js` saves each sheet's
  tabs and reuse its setting if it fits; otherwise the instance alone is enough for this plan.

## 8. Verification

After every item: `npm test` and `npm run lint`.

After every milestone:

```sh
npm test
npm run lint
npm run build
npm run smoke -- --batch layout,agent,a11y
npm run smoke -- --batch <each batch whose test touched what you moved>
```

Before calling the whole plan built: `npm run smoke:all`, compared with the flaky list in `docs/testing.md`; the
`text-centring` skill at 1.25× and 1.5× on every new chip and button; and the hand checks in §8.1.

**A cloud session has no Foundry.** There, write the smoke and layout tests anyway, say plainly in the ROADMAP entry
which batches haven't run (as M147's entry does), and don't call the milestone smoke-tested. The unit tests, the
lint, the build and M148's static pictures do run in the cloud.

**Before changing any markup**, find what the suite expects of it:

```sh
grep -rnE "spycraft-(stat|header|weapons|skills|skill-name|core|agent-skills|abilities|ability|conditions|ammo|bonus-dice|tab-rail|panel|heading)" tests/foundry tests/*.test.js
```

For each hit that reads the agent sheet, either keep the class on the new markup or change the test in the same
commit. Never skip or loosen a test to get it passing; a test that asserted something true about the old layout is
rewritten to assert the same thing about the new one.

### 8.1 By hand, in Foundry, at the end

- The sheet at 920 × 860, at 720 wide, and at 1400 wide, in both Foundry themes (it should look the same in both).
- A new agent (no class), a Level 1 premade, and a Level 10 premade with a vehicle, two weapons, armor and a gadget.
- As a player who owns the agent, as a player who only observes it, and as the GC.
- A whole fight round from the sheet: initiative, attack, reload, a stance, a save, damage typed into the meter as
  `-7`, an action die spent on the attack card.
- Tab through the rail and the Field tab with the keyboard only.
- Motion setting at full, reduced and off.

**Acceptance for a milestone:** every item built or reported skipped with the reason; `npm test`, `npm run lint` and
`npm run build` pass; the layout batch measures every new row and chip with no findings and no raised limits; the
smoke batches pass or are listed as not run; the ROADMAP, architecture and style-guide entries are written.

## 9. The milestones

Each item gives **Now**, **Build**, **Test**, and size (S under half a day, M about a day, L more).

---

### M148: The look, on a static page (the gate)

Prove the look before touching the sheet. Nothing here changes what Foundry draws.

1. **A static mock-up of the Field tab.** M.
   - **Now:** there is no way to see a sheet without Foundry.
   - **Build:** `docs/design/mockups/agent-file.html`: a plain HTML page that links the real `styles/spycraft.css`,
     `styles/classic.css`, `styles/ops.css` and a new `styles/agent-file.css`, wraps the body in the classes the window
     will carry (`spycraft spycraft-ops themed theme-dark spycraft-agent spycraft-agent-modern application`), sets the
     handful of Foundry core variables the stylesheets read to core's dark values (list them at the top of the page,
     found by grepping the three stylesheets for `var(--color-`, `--background` and `--font-`), and draws §6 with
     hand-written sample content: an invented agent in our own words, 30 skills, two weapons, three conditions, six
     abilities. Use the final class names from §5, since M149–M150 lift this markup into the templates.
   - The page is a design tool, not shipped: check `scripts/release.js` leaves `docs/` out of a release, and say so in
     the page's first comment.
   - **Test:** none in vitest beyond the leak guard and `npm run overlap` passing on the sample text.

2. **The new pieces' styles.** M.
   - **Build:** `styles/agent-file.css` with the pieces in §5, written against the mock-up. Add it to `system.json`
     after `styles/modern-sheet.css`, and to `OPS` in `tests/ops-style.test.js:15` so it may name no colour. Add any
     new token to `styles/ops.css` and to the table in `docs/design/ops-style.md`. `tests/ops-style.test.js:85` pins
     the first three stylesheets' order; don't disturb it.
   - Scope every rule to `.spycraft-agent-modern`, or to `.spycraft-ops` for a shared piece. Check with
     `tests/classic-style.test.js` (`CLASSIC_SCOPE`) that the new file isn't taken for a Classic stylesheet.
   - **Test:** `npm test` (ops-style, styles, classic-style).

3. **Pictures.** S.
   - **Build:** `scripts/mockup-shots.js` (`npm run mockup`): Playwright (pre-installed in cloud sessions; don't
     install another) opens the page at 920 × 860, 720 × 860 and 1400 × 900, at `deviceScaleFactor: 2`, and writes
     PNGs to `.smoke/mockups/`. Check `.smoke/` is git-ignored.
   - Look at each picture yourself and fix what's off: clipped words, off-centre chips, low contrast (4.5:1 for body
     text, 3:1 for large readouts, measured from the tokens), a rail that scrolls at 860 tall.

4. **Update the style guide.** S.
   - **Build:** in `docs/design/ops-style.md`: change "The agent sheets … keep the Classic look" to say the Classic
     sheets do and the agent file is an ops surface; add §5's rules under a heading "On a sheet"; add the new pieces to
     "Shared pieces".

**Gate.** Send Alex the three pictures and stop. Ask one question: is this the look, or should it change (and how)?
Don't start M149 until Alex answers. If Alex wants a different direction (say a lighter paper file, with the terminal
only as trim), redo items 1–3 before going on; the layout in §6 doesn't depend on the palette.

---

### M149: The frame, the file card and the rail

1. **The window.** S.
   - **Now:** `ModernAgentSheet.DEFAULT_OPTIONS` has `classes: ["spycraft-agent-modern"]`, width 960.
   - **Build:** add `spycraft-ops` and `themed`; position `{ width: 920, height: 860 }`. The theme: a client setting
     `agentFileTheme` (`terminal` or `paper`; ask Alex which is the default before building), with its key in the
     Settings page's "This browser" group beside `agentSheet`. `_onFirstRender` and a change of the setting put
     `theme-dark` or `theme-light`, and `spycraft-ops--paper` for paper, on the window; a change redraws open agent
     files. Dialogs raised from the sheet take its classes (`dialogClasses(this)`): check a paper sheet's Rest dialog
     comes up light, and that the ops dialog rules read right on paper. In
     `_onFirstRender` call `applyOpsMotion(this.element)` then `bootOps(this.element)` (`module/apps/ops/motion.js`).
     Check how the Intel Phase window does it and copy the order. Dialogs raised from the sheet already take its
     scheme (`dialogClasses(this)`); check one (Rest) comes up dark.
   - **Test:** `agent.smoke.js`: the window has its classes in each theme, switching the setting turns an open sheet,
     and `data-ops-motion` is set. Layout and a11y batches in both themes.

2. **Parts and grid.** M.
   - **Now:** `PARTS` is `header`, `tabs`, then one part per tab.
   - **Build:** `PARTS` becomes `rail`, `header`, `tabs`, `main`, `abilities`, `career`, `gear`, `wealth`, `dossier`,
     `notes`. New templates `templates/actor/agent/modern/rail.hbs` and `abilities.hbs`. The window content is a grid:
     the rail in column 1 spanning both rows, the header in column 2 row 1, the open tab in column 2 row 2. Each tab
     part keeps `scrollable: [""]`; the rail scrolls by itself only if the window is too short.
   - `AgentSheet._replaceHTML` and `_configureRenderParts` swap all parts for the new-agent start page
     (`start.hbs`); check the start page still stands alone and is styled for the dark window.
   - Add `abilities` to `TABS` after `main` with icon `fa-solid fa-bolt`; relabel: add
     `spycraft.agent.tabs.abilities`, and give Modern its own `labelPrefix` (`spycraft.agent.fileTabs`) so `main`
     reads "Field" without changing Classic's words. Register the new templates wherever `actor-sheets.js` preloads
     partials.
   - Under 760px of container width the rail becomes a strip above the header: meters side by side, then the tiles,
     dice and saves in a wrapping row, conditions last.
   - **Test:** `tests/templates.test.js` passes (every key exists). Its keyboard and target rules leave out
     `actor/agent/modern` (`:558`); add the Modern templates to a list of their own that takes the same rules:
     actions are buttons, icon-only controls have an `aria-label`, nothing pressable in a `summary`.

3. **The file card.** M.
   - **Now:** `modern/header.hbs` has the portrait, a name field, a class line, a code name field and four tiles.
   - **Build:** rewrite it as `spycraft-file-card`:
     - the photo (`data-action="editImage" data-edit="img"` when editable, keep the `spycraft-header__img` class);
     - the **code name large**, since that's what the table calls the agent; if it's empty, the name takes its place;
     - the real name under it, then the class line, Career Level, Talent and Specialty (all from `header` and the
       context as now), and the "level earned" badge;
     - a stamp at the right, in our own words, from the agent's state, first match wins: dead → "Deceased";
       wounds at 0 or less and not dead → "Critical"; a pending build (`isPending`) → "Pending approval"; otherwise
       freelance or faction allegiance → "Freelance" / "Active". Find what marks dead and dying in
       `statusContext` (`module/sheets/combat-context.js`) and read those; add no new state. The layout audit leaves
       turned elements out, so centre the stamp's words by hand.
   - Name and code name are text in play mode and fields in edit mode. Both fields stay in the DOM (decision 4): show
     the text and hide the field unless `.spycraft-editing`. Keep `name="name"` and `name="system.details.codeName"`
     and the `spycraft-header__name` class (the suite reads it).
   - Keep `{{> spycraft-bonus-dice}}` out of the card (it moves to the rail), and keep the build offer and
     `{{> spycraft-warnings}}` under the card.
   - Call `decodeText` on the code name in `_onFirstRender` only.
   - **Test:** smoke: the code name shows; with none, the name does; the stamp reads "Critical" at 0 wounds.

4. **The meters.** M.
   - **Now:** `templates/actor/health-stats.hbs` draws vitality and wounds as number fields in tiles; it's shared
     with a special NPC's header. Subdual and stress are tiles on the Agent tab.
   - **Build:** a new partial `templates/actor/agent/modern/meters.hbs` (leave `health-stats.hbs` to the NPC):
     - vitality and wounds as `spycraft-ops__meter`, each with its number field **always live** on top of the bar
       (`name="system.vitality.value"`, `name="system.wounds.value"`), the maximum beside it, and temporary vitality
       as a second, cyan slice with its tooltip (`spycraft.agent.tempVitalityHint`);
     - vitality fills phosphor; wounds fills amber and turns alert below half;
     - subdual and stress as two thin meters toward their next threshold (`combat.subdual.next`,
       `combat.stress.next`), each with its field. They're drawn always (decision 4) but take a quiet style at 0.
   - **Deltas:** typing `+5` or `-7` into any of the four changes the value by that much. The fields are
     `type="number"` now, which refuses a leading `+`. Make them `type="text" inputmode="numeric"` with
     `data-delta`, and resolve the delta in `_processFormData` before validation (`AgentSheet._processFormData`
     exists; `healthFormData` in `actor-sheets.js` already touches these fields, so read it first and fit in with
     it). Put the pure part in `module/rules/` as `applyDelta(current, typed)` with tests: `"-7"` from 20 is 13, `"+5"`
     is 25, `"12"` is 12, `"=-3"` is −3 (wounds can go below 0; check the model's minimum), junk leaves it alone.
   - **Test:** unit tests for `applyDelta`. Smoke: `-7` in vitality takes 7 off; the meter's `aria-valuenow` follows.
     Grep the suite for `system.vitality.value` and `system.wounds.value` inputs it fills, and keep those passing.

5. **The readouts.** S.
   - **Build:** under the meters, `spycraft-ops__readout` tiles: Defense (tooltip `defense.tooltip`), Initiative with
     its roll button (`initiative`), Speed, and damage reduction (`dr`, only when armor is worn). Then the three
     saves (`saves.rows`), each a tile whose whole face is the roll button (`data-action="rollSave"`,
     `data-save`), the breakdown in its tooltip. Surprise (`surprise`) goes in Initiative's tooltip.
   - **Test:** layout batch.

6. **The dice tray.** M.
   - **Now:** action dice are a number field in the header (`system.actionDice.value`) with "/ start · die". Spending
     on healing and Defense is in the title bar's menu (`DICE_CONTROLS`, `combat-context.js:281`), where few players
     will find it. Held bonus dice are a line under the header (`agent/bonus-dice.hbs`).
   - **Build:** `spycraft-dice-tray`: a heading "Action dice" with the die's size; one die shape per starting die or
     per die held, whichever is more, lit up to `system.actionDice.value`; the number field beside it, still live
     and still `name="system.actionDice.value"`; the hint (`actionDice.hint`) as the tray's tooltip. Under it three
     small buttons with words, not icons alone: "Heal vitality", "Heal wounds", "Boost Defense"
     (`data-action="healVitality"`, `healWounds`, `boostDefense`: the same handlers the title-bar menu calls; leave
     the menu as it is). Then `{{> spycraft-bonus-dice}}`.
   - Check the three actions' handlers work when called from a button inside the sheet and not the header menu
     (they're in `combatActions`; a header control passes a different `target`).
   - **Test:** smoke: 3 of 4 dice lit at value 3; "Heal vitality" from the rail opens the same dialog.

7. **Conditions and injuries in the rail.** S.
   - **Now:** the Agent tab draws `{{> spycraft-conditions}}` with a search box over every condition, and
     `{{> spycraft-injuries}}`, side by side near the bottom.
   - **Build:** in the rail, `{{> spycraft-conditions noHint=true picker=true}}` (only the conditions held, and an
     "Add condition" button that picks from a window, as the Classic Front does, `agent/skills.hbs:134`). Then the
     injuries partial, with its heading hidden when there are none. Check what `bindConditionSearch` expects when
     the search box isn't there.
   - **Test:** layout batch on a rail with three conditions and one injury.

---

### M150: The Field tab

Rewrite `templates/actor/agent/modern/main.hbs`. Two columns: skills at the left (about 40%), the rest at the right.
One column under about 620px of tab width.

1. **Attributes.** S.
   - **Now:** six tiles, score with the modifier small beside it.
   - **Build:** a strip of six across the top of the tab: the abbreviation, the **modifier** as the big readout
     (it's what's added to rolls), the score small under it. A temporary score (`conditions`) shows the temporary
     modifier big in amber and the permanent one in the tooltip. Edit mode shows the point buy under the strip
     (`{{> spycraft-point-buy}}`, already edit-only; check its table reads on the dark window and has no filled head).
   - **Test:** layout batch.

2. **Skills as a list.** L.
   - **Now:** `modern/skills.hbs`: two tables of six columns (class-skill tick, name, bonus, ranks, misc field, cap),
     then every focus skill's focuses and fortes as tick lists.
   - **Build:** one `spycraft-list`, one row a skill:
     - a mark at the left: filled for a class skill, hollow for cross-class, with the same `aria-label` and tooltip
       as now;
     - the name, which is the roll button (`spycraft-skill-name`, `data-action="rollSkill"`, `data-skill`), filling
       the row so the whole row is the target;
     - the key attributes, dim;
     - the bonus as a readout at the right. Its tooltip keeps the sum, error range and threat range;
     - an untrained skill (`untrained`) is dim, and one that can't be used untrained says so in its tooltip (see what
       `hint` carries already);
     - **edit mode adds** ranks, the misc field (`name="system.skills.<key>.misc"`) and the result cap as three more
       cells with a caption line, and shows `{{> spycraft-skill-spending}}` and the skill-point count above the list.
       In play mode those cells are in the DOM and hidden.
   - **Filter bar** over the list: a search field, and two chips, "Trained" and "All". Trained shows skills with
     ranks, plus any pinned (M153). It's the default once the agent has any ranks; a new agent starts on All. Filter by
     setting `hidden` on rows in `_onRender` (§7). Add `ranked: skill.ranks > 0` to each row in `#skillsContext`
     if nothing there says it. `skillColumns` splits the rows in two for the tables; the list wants them in one, so
     add a `skills` entry to the context and leave `skillColumns` for Classic.
   - **Focuses and fortes** move to the Career tab (M152 item 3): they're chosen at level-up and read rarely. On the
     Field tab a focus skill's row carries a count chip ("3 focuses") that opens a `<details>` under the row listing
     the known focuses and marking fortes, as text.
   - Knowledge check: one row at the top of the list, styled as the others (`data-action="rollKnowledge"`, from
     `checks[0]`).
   - **Test:** smoke: on a Level 5 premade the list shows only ranked skills; All shows every skill in `SKILLS`; the
     search narrows it; a redraw (change vitality) keeps the filter and the search; clicking a row rolls. Layout batch
     on the list in play and in edit mode. Grep the suite for `.spycraft-skills`, `spycraft-skill--untrained` and
     `system.skills.` and keep those tests' meaning.

3. **Weapons as cards.** M.
   - **Now:** one table: name with the attack button and ammunition under it, then attack, damage, error/threat,
     range and qualities columns. Unarmed is a tile under Base attacks.
   - **Build:** a `spycraft-list` whose rows are two lines:
     - line 1: the attack button (`{{> spycraft-attack-button}}`), the name (opens the item, `data-action="editItem"`),
       the mount if any, then readouts with tiny captions: attack (`{{> spycraft-attack-cell}}`; check what it
       draws and wrap it rather than change it, since Classic uses it), damage, error/threat, range;
     - line 2, dim: the ammunition (`ammo.code`, special), shots (`{{> spycraft-shots}}`) drawn as pips up to 12 and
       as a number past that, the reloads label (alert when `ammo.noReloads`), the reload button, then the quality
       tags (`{{> spycraft-quality-tags}}`).
   - Keep the `spycraft-weapons` class on the list and `data-item-id` on each row (the suite reads both).
   - Last row: Unarmed, from `attacks.rows[0]` (`data-action="rollAttack"` when it has one).
   - The Base attacks group goes: melee and ranged base bonuses are parts of each weapon's attack already. Put the
     three base attack rows in a closed `<details data-keep-open="baseAttacks">` under the weapons, titled
     "Base attacks", so they're in the DOM and one click away.
   - Vehicle weapons stay with their vehicle on the Gear tab (M152).
   - Keep the target hint (`spycraft.attack.targetHint`) as the list's caption tooltip, not a paragraph.
   - **Test:** smoke: attack from a card; reload from a card; the shots pips match `ammo`. Layout batch.

4. **Actions.** M.
   - **Now:** a feat's or ability's stance and action buttons (`{{> spycraft-rule-buttons}}`, from `ruleButtons` in
     `module/actions/feat-rules.js`) sit inside its own row, in the class abilities panel beside the tiles and on the
     Career tab's feats. In a fight the player hunts for them.
   - **Build:** a section "Actions" on the Field tab that gathers every button from every class ability and feat into
     one wrapping row of chips, each with its icon and label, grouped by source in the tooltip
     ("Stance · from Martial Arts"). Build the list in the context: read how `#classesContext` and `#featContext`
     attach `buttons`, and add `actions: [...]` flattening them with the source's name. The same buttons stay in
     their own rows on the Abilities tab. A stance that's on is amber (`spycraft-active` is set already).
   - Two buttons with the same `data-action` and `data-ref` now exist in the DOM. Grep the suite for
     `featStance`, `featAction` and `data-ref` selectors that take the first match, and check each still gets a
     working button.
   - No section when the agent has no buttons.
   - **Test:** smoke: an agent with a stance feat enters and leaves the stance from the Field tab; both copies show it
     on.

5. **Armor in a line.** S.
   - **Now:** a seven-column table for what's usually one item.
   - **Build:** one line per armor worn: name (opens it), then "DR 4/2 · Defense −1 · ACP −2 · Speed −5 ft" as
     labelled readouts, the rest in the tooltip. The full table moves to the Gear tab (M152). No line when none is
     worn; no placeholder in play mode.

6. **What's gone from this tab,** and where it went: class abilities → Abilities (M151); Request and Gear checks,
   vehicles, the armor table → Gear (M152); conditions, injuries, initiative, speed, saves, subdual, stress → the
   rail (M149); focuses → Career (M152). Write this list into the architecture doc.

7. **Layout coverage.** S.
   - **Build:** in `tests/foundry/layout.smoke.js`, a test that opens the sheet on a premade with a firearm, armor,
     a stance feat and three conditions, at 920 and at 720 wide, in play and in edit mode, and audits the rail, the
     file card, the filter bar, the skills list, a weapon card, the actions row and the armor line. Check the batch's
     count of measured pieces went up by what was added.

---

### M151: The Abilities tab

1. **One list, grouped.** M.
   - **Now:** class abilities are a panel (`panels/class-abilities.hbs`) of `<details>` per ability with a per-class
     open-all toggle; feats are a panel on Career (`panels/feats.hbs`); proficiencies and origin are panels on
     Career. Both layouts share these partials.
   - **Build:** `modern/abilities.hbs` draws its own markup from the same context (`classes`, `feats`,
     `originRows`/`origins`, the proficiency context). Don't change the shared partials. Sections, each a
     `spycraft-list`:
     - **Class abilities**, by class: a row is the ability's name, "Level 1, 5, 9" dim, a legacy tag if any, its
       buttons; opening the row shows its text (the `book` paragraphs when the rulebook is imported, else
       `description`). Keep `<details class="spycraft-ability">` and `data-action="toggleClassAbilities"` so
       `#onToggleClassAbilities` and `#syncAbilitiesToggle` (`AgentSheet.js:1528`) work unchanged.
     - **Feats**, by tree (`featTreeLabel`): name (opens the feat, `openFeat`), status (`featStatus`,
       `featHoldLabel`), buttons, text on opening. Read `panels/feats.hbs` closely first: it has edit-only controls
       and a rule that nothing pressable goes in a `summary`.
     - **Origin**: Talent and Specialty, each with what it grants (`origins[].item.grants`). The drop hints show in
       edit mode only.
     - **Proficiencies**: as pills, read-only in play; the ticks to change them in edit mode
       (`data-toggle-set="system.proficiencies"`).
   - The Career tab stops drawing feats, origin and proficiencies (M152), so each exists once on this sheet.
   - **Test:** smoke: every ability of a Level 10 premade is listed once; opening one and then changing vitality keeps
     it open; a feat's stance button works here.

2. **Search.** S.
   - **Build:** a search field over the tab that hides rows whose name doesn't match, and section heads left with no
     rows (§7).

---

### M152: Gear, Dossier, Wealth, Career, Notes

These tabs keep the shared panels (`templates/actor/agent/panels/`), which the ops look restyles through
`spycraft-panel`, `spycraft-heading`, `spycraft-button` and the pills. The work is checking each on the dark window
and replacing what's still heavy.

1. **Audit the shared panels under ops.** M.
   - **Build:** open each panel on the new sheet and fix, in `styles/agent-file.css` under `.spycraft-agent-modern`
     only: any filled table head (`spycraft-grid-table` and the like take ink heads from `classic.css`; check whether
     those rules reach the Modern sheet through `.spycraft-agent`, and override to the light caption line); any
     colour that reads badly on dark; any field with a light fill. List what you changed in the architecture doc.
   - **Test:** `npm run smoke -- --batch a11y` then `npm run a11y:report`; no new contrast findings on this sheet.

2. **Gear.** M.
   - **Build:** `modern/gear.hbs`, in this order: a top row with the Request and Gear check buttons (`checks[1]`,
     `checks[2]`), the load (from the carrying-capacity context) as a meter, and "Open gear picks"; then Mission
     Gear; Gear Picks; the armor table (moved from the Field tab, light heads); vehicles and their weapons (moved, in
     the weapon-card form); then Reserve, Common Items, Possessions, Carrying Capacity and Inventory, each a closed
     `<details data-keep-open>` section showing its count in the summary. An empty section isn't drawn in play mode
     (CSS on a `--empty` class; the markup stays).
   - Rare row actions (delete, move between sources) go in a row menu: a `⋮` button with an `aria-label` that opens
     core's `ContextMenu` with the same actions the row's edit-only buttons call. Keep those buttons in the DOM for
     edit mode and the suite.
   - **Test:** smoke: both checks roll from the Gear tab; a vehicle weapon attacks from it. Run the `gear`,
     `m120-gear-picks`, `m121-vehicles` and `vehicles` batches.

3. **Career.** M.
   - **Build:** `modern/career.hbs`: classes and the level-up button at the top (`levelUp`, `header.levelEarned`),
     the levels table, then, edit mode only, point buy, skill spending, and the focuses and fortes moved from
     `modern/skills.hbs` (keep `data-toggle-set`, `data-forte-toggle`, `data-forte-detail`, `data-forte-focus`,
     `addFocus`, `deleteFocus`, `addForte`, `deleteForte` exactly: `_onRender` binds them by attribute).
   - Focuses are edit-only here but must be readable in play: that is the count chip on the Field tab
     (M150 item 2).
   - **Test:** the `builder`, `building` and `m58-skills` batches.

4. **Dossier.** S.
   - **Build:** keep `modern/dossier.hbs`'s contents. Draw the profile as typed lines on a manila card (the second
     and last place manila is used), subplots and contacts as `spycraft-list` rows with their buttons
     (`callContact`, `directContact`, `toggleSubplot`, `rollSubplot`, `raiseSubplot`, `revealSubplot`). Any stamp on
     a subplot is in our own words.
   - **Test:** the `m47-subplots`, `m139-subplots` and `talk` batches.

5. **Wealth and Notes.** S. Restyle only. Check the Notes editor (ProseMirror) is readable on the dark window, both
   reading and editing.

6. **Retire `styles/modern-sheet.css`.** S.
   - **Build:** move what the new sheet still needs into `styles/agent-file.css`, delete the rest, and take the file
     out of `system.json` if it's empty. Check first that no NPC, vehicle or organization rule lives in it.
   - **Test:** `tests/styles.test.js`.

---

### M153: Pins

The dnd5e Favorites idea: the player chooses what's on the rail.

1. **Data.** S.
   - **Build:** `system.pins` on `AgentModel` (`module/data-models/agent.js`): an array of `{ kind, ref }`, `kind` one
     of `skill`, `item`, `action`; `ref` a skill key, an item id, or a rule button's ref. Cap it at 12. Pure helpers in
     `module/rules/pins.js` with tests: `togglePin(pins, pin)`, `prunePins(pins, { skills, itemIds, refs })` (drop
     pins whose target is gone), and the cap. Prune when preparing the context, not by writing to the actor.
2. **On the sheet.** M.
   - **Build:** a pin toggle (`aria-pressed`, a labelled icon button) on each skill row, weapon card, gear row with a
     use and action chip, shown on hover and focus, always shown when on. A "Pins" section at the foot of the rail:
     each pin a one-line button that does the thing (rolls the skill, attacks with the weapon, takes the action),
     with its readout at the right. Dragging a skill row or an item onto the rail pins it too; the toggle is the way
     that works with a keyboard, so build it first.
   - Pinned skills show under the Trained filter even without ranks.
   - **Test:** unit tests for the helpers. Smoke: pin a skill, roll it from the rail, delete a pinned weapon and see
     its pin go.

---

### M154: Off hold

Only after Alex has played on it and says so.

1. **Make it pickable.** S.
   - **Build:** the three steps in `module/sheets/agent-sheet-style.js`'s header comment: `config: true` on the
     setting, the key back on the Settings page (`module/rules/settings-tab.js:42`), and the sheet registered in
     `spycraft.js:307` with `canConfigure` and `canBeDefault`. Classic stays `makeDefault`.
   - Rename what players see: `spycraft.agent.sheets.modern` becomes "Agent file" **for the agent only**. The NPC,
     vehicle and organization sheets share that key (`spycraft.js:316–323`), so give the agent's a key of its own.
   - `tests/foundry/helpers.js:259` asserts Configure Sheet's choices for the other actor types; add the agent's.
2. **Docs.** M.
   - `docs/design/architecture.md`: rewrite "The agent sheet comes in layouts" for the new parts, tabs and what
     moved where; drop "The Modern sheet is on hold".
   - `docs/ROADMAP.md`: an entry per milestone, in the style of the others, each ending with what wasn't run.
   - `docs/testing.md`: the hand-check list's Modern line becomes §8.1's list.
   - `CLAUDE.md`: the milestone range and this plan's path.
   - `CHANGELOG.md`: under the unreleased section.
   - The wiki: a page section for the agent file in the Players' Guide and two shots in `wiki/shots.json`
     (`npm run wiki:shots -- --only <names>` needs Foundry).
3. **The whole suite.** `npm run smoke:all`, then §8.1 by hand.

## 10. Risks

- **The suite runs on this sheet.** Moving markup can break tests far from the sheet's own batches. The grep in §8
  comes first, every time. Expect the `agent`, `combat`, `gear`, `feats`, `layout` and `a11y` batches to need care.
- **Shared partials.** `attack-button`, `attack-cell`, `shots`, `quality-tags`, `conditions`, `injuries`,
  `rule-buttons`, `point-buy`, `skill-spending`, `bonus-dice`, `warnings` and every `panels/` partial are Classic's
  too. Wrap them; if one must change, add a parameter that leaves Classic's output byte-for-byte the same, and run
  the `classic-sheet` batch.
- **Two themes.** Every piece is drawn twice. Each smoke picture, layout run and a11y run is taken in both themes, and
  a new colour is a token with a value in each (`docs/design/ops-style.md`, "The paper file").
- **The rail's height.** Meters, four tiles, dice, three saves, conditions and pins must fit 860px without the rail
  scrolling for a typical agent. M148's pictures settle this before any template is written.
- **VT323 is narrow and low-contrast at small sizes.** Readouts stay at 1rem or more; anything smaller is Signika.
- **Product Identity.** Stamp words, sample agents and every label are our own words. Nothing from the book's page
  design is reproduced.
