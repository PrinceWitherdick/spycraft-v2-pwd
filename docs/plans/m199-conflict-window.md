# M199: the Dramatic Conflicts window as a workspace and a rail

Plan for a fresh session. Read `CLAUDE.md` first; its conventions and layout rules bind everything here.
When the milestone is built, this file moves to `docs/plans/m199-conflict-window.md` (the repo's habit).

## 1. Goal and constraints

Alex's review of the Dramatic Conflicts window (`module/apps/ConflictTracker.js`, 780×760 today, one column:
tabs, board, stage, GC drawer):

| Alex said | What this plan does |
|---|---|
| Loves the 0–10 Lead tracker with the chips under it | Kept as they are, full width. Don't restyle them. |
| Likes the Choose / Reveal / Roll / … strip | Kept as it is, full width, under the chips. |
| "New conflict" belongs to Game Control | Button and its action removed from the window. |
| "Chase Chase" button top left does nothing | The conflict tabs show only when there is something to switch to, and never repeat the type as the name. |
| Is the Intel button useful? | Removed from the window. The Intel window keeps its Token-controls tool and `game.system.api.openIntel()`. |
| The bottom needs organizing; on Reveal the button is under a long scroll of cards | Below the board the window splits in two: a **workspace** on the left (the step's matter, which scrolls) and a **rail** on the right (what to do now and its buttons, always in view). |
| "Move something to the left for each other tab" | Every step puts its matter in the workspace (table in §2.3). |
| Not feeling the picture top right | The book's picture leaves the board. It stays in the New Conflict dialog and on chat cards. |
| GC controls are laid out badly and can't be scrolled | The drawer stops being a `<details>` at the window's foot. It becomes a panel that takes the workspace's place, in three columns, with a body that scrolls. |

Hard rules:

- No rules change. No change to `module/rules/**` behaviour, `module/actions/conflict/**`, the conflict's stored data, or
  any `data-action` name other than the ones this plan removes or adds. Buttons move; they keep their `data-action`,
  `data-side`, `data-main` and other data attributes, so tests that click by action still find them.
- `ConflictTracker.startNew()`, `startChaseFrom()`, `show()`, `askQuick()` stay: Game Control
  (`module/sheets/GmToolkitSheet.js:425`), the vehicle sheet (`VehicleSheet.js:87`) and the combat tracker
  (`CombatTracker.js:60`) call them.
- Players never get the GC's parts: `_configureRenderParts` keeps deleting `drawer` for a non-GC, and the rail draws
  no GC button for them (`stageActions` already returns `[]` for players).
- Say "GC", never "GM", in strings and docs. Code identifiers keep `gm`.
- New strings go in `languages/en.json` under `spycraft.conflict.*`, added with Edit (the file is hand-formatted:
  LF, 2-space, collapsed lines; never rewrite it as JSON).
- Tabs, double quotes, LF. `SYSTEM_ID` only from `module/system-id.js`.
- Other Claude sessions may be editing this tree (the working tree already holds uncommitted M198 work in
  `tests/foundry/layout.smoke.js`, `layout-audit.js`, `module/dialogs.js` and others). Don't revert or reformat
  what you didn't write. Don't commit or push unless Alex asks.
- Layout findings are bugs: fix them, never raise `LIMITS` in `tests/foundry/layout-audit.js`.

Non-goals: pictures on Game Control's conflict-type buttons (Alex floated it; a later milestone), any change to the
New Conflict dialog, the chat cards, the Strategy cards' look, `StrategyHand`, or the Intel window itself.

## 2. Architecture and file map

### 2.1 Files

Modify:

- `module/apps/ConflictTracker.js`: parts, contexts, actions, the controls toggle.
- `templates/apps/conflict/tabs.hbs`, `board.hbs`, `stage.hbs`, `choose.hbs`, `advantages.hbs`, `drawer.hbs`.
- `styles/conflicts.css`: only the `.spycraft-conflicts …` rules (lines 1–757) and the shared art rule at 1268–1280.
- `languages/en.json`: a few keys (§3).
- Tests: `tests/foundry/layout.smoke.js`, `conflict.smoke.js`, `queries.smoke.js`, `m157-state.smoke.js`,
  `m160-table.smoke.js`, `m161-start.smoke.js`, `m162-record.smoke.js`, `tests/templates.test.js` (the `BOARD` set
  at line 757 if a new template carries a hint on an `li`), `tests/foundry/wiki-shots.js` only if the shot breaks.
- Docs: `docs/ROADMAP.md` (M199 entry), `CHANGELOG.md`, `CLAUDE.md` (milestone line and "M0–M199"),
  `docs/design/architecture.md` ("Dramatic Conflicts (M7)", the parts list near line 2040, and M161's/M166's lines
  that name the window's New conflict button), `packs/src/journal/gcs-guide.json` (lines 36 and 131 name
  "New conflict", "GC controls" and the drawer) and the players' guide page if it describes the window's layout.

Create:

- `templates/apps/conflict/rail.hbs`.

No new module files. No new partial registration is needed (`rail.hbs` is a part, not a partial;
`module/sheets/actor-sheets.js:131–138` lists the partials).

### 2.2 The window

Alex approved this layout as option A of the mock-up `docs/design/mockups/conflict-window.html` (open it in a
browser; its switcher shows the Reveal, Roll and Advantages steps and GC controls open).

Default `position: { width: 1040, height: 720 }` (was 780×760; M196 made the other windows shorter and wider).

```
┌ Dramatic Conflicts ───────────────────────────────────────────────────────────┐
│ [tabs: only with 2+ conflicts, or an ended list]                               │
│ Rooftop Chase · Chase · Round 2 · ⏳ 1 round · 🕑 2 min          [Undo] [?]    │  board
│ ⌖ Predator                    Lead 6 →                         Prey 🏃        │  (full width,
│ [−] │ 0 │ 1 │ 2 │ 3 │ 4 │ 5 │ 6 │ 7 │ 8 │ 9 │ 10 │ [+]                         │   as today
│ ◀ Predator wins at 0                               Prey wins at 10 ▶           │   less the picture
│ (chip) (chip) (chip)                                                           │   and the call
│ Rounds: [R1 ←] [R2 →]                                                          │   to action)
│ ✓ Choose │ ✓ Reveal │ Roll │ Advantages │ Checks │ Next round                  │
│ [a group's pairs, when grouped]                                                │
├──────────────────────────────────────────────────┬────────────────────────────┤
│ WORKSPACE  (stage part)                           │ RAIL  (new part, 17rem)    │
│ head (stays): the step's title and tools          │ ▌ What to do now (the CTA) │
│ ───────────────────────────────────────────────── │ [ Reveal ]   ← primary     │
│ body (scrolls to the window's foot):              │ Reveals in 5 s   [Stop]    │
│   the hand's cards / the face-off /               │ 🏆 round's result          │
│   the Advantage picker / the checks /             │ ── The sides ──            │
│   the round's changes / the ending                │ Predator  picked ✓         │
│                                                   │ Prey      choosing…        │
│   — or, with GC controls open, the controls       │ other buttons, concede     │
│     panel in three columns —                      │ [⚙ GC controls  (2)]       │
└──────────────────────────────────────────────────┴────────────────────────────┘
```

`static PARTS`, in this order (DOM order is reading order; the grid places them):

```js
tabs:   { template: templatePath("apps/conflict/tabs.hbs") },
board:  { template: templatePath("apps/conflict/board.hbs") },
rail:   { template: templatePath("apps/conflict/rail.hbs"), scrollable: [""] },
stage:  { template: templatePath("apps/conflict/stage.hbs"), scrollable: [".spycraft-conflict__work-body"] },
drawer: { template: templatePath("apps/conflict/drawer.hbs"), scrollable: [".spycraft-conflict__drawer-body"] }
```

Grid on `.spycraft-conflicts .window-content` (replaces the flex column at `conflicts.css:9`):

```css
display: grid;
grid-template-columns: minmax(0, 1fr) 17rem;
grid-template-rows: auto auto minmax(0, 1fr);
grid-template-areas: "tabs tabs" "board board" "work rail";
column-gap: 0.75rem;
row-gap: 0;            /* a hidden tabs row must leave no gap: space rows with margin-bottom on tabs and board */
overflow: hidden;
container-type: inline-size;
```

- `.spycraft-conflict__tabs` → `tabs`; `.spycraft-conflict__board` → `board`; `.spycraft-conflict__rail` → `rail`;
  `.spycraft-conflict__stage` and `.spycraft-conflict__drawer` both → `work` (only one shows at a time).
- Each of these roots needs its own `[hidden] { display: none; }` rule, since they set `display`.
- No conflict on show: the root gets `spycraft-conflicts--empty`; the rail is hidden and the stage spans both columns.
- Narrow (`@container (max-width: 44rem)` on the window's content): one column, rows tabs / board / rail / work; the
  rail takes its own height and doesn't scroll, the workspace scrolls. The face-off's own stacking at 34rem
  (`conflicts.css:477–489`) stays; the M162 layout test at width 420 must still pass.
- Scroller rules (CLAUDE.md "Layout", `docs/design/classic-style.md`): the workspace's body and the rail each run to
  the window's bottom edge and pad their own foot; the window's body has no bottom padding. The rail, with nothing on
  its right, reaches into the window's right padding keeping 3px. Draw the rail unframed (a left hairline at most) so
  it isn't the "framed panel" exception. Nothing in either scrolls sideways.

### 2.3 What each step puts where

Workspace (`stage.hbs`): a flex column that doesn't scroll itself. A step may have a head that stays; exactly one
visible `.spycraft-conflict__work-body` scrolls.

| Stage (`stageOf`) | Workspace head (stays) | Workspace body (scrolls) |
|---|---|---|
| `choose`, `reveal` | the hand switcher (user plays both sides); the shown hand's title, hint, filters, the GC's Random / Best modifier | the hand's cards |
| `roll` | none | the face-off (`faceoff.hbs`, unchanged) |
| `advantages` | "Choose Advantages", the count left, **Apply**, the repeat hint | the Advantage grid and its extras (Room grade, Smash, wipes, Impact target); a non-winner sees the placeholder |
| `checks` | none | the prompted checks, then the Advantages applied |
| `next`, `held` | none | the changes waiting (GC), the Advantages applied, the seized devices |
| `quick` | none | whatever the stage shows today |
| `ended` | none | the result line, "asked for an ending" hint, the changes waiting, the seized devices |
| no conflict | none | the placeholder, and for the GC a button to Game Control (§3 A4) |

Rail (`rail.hbs`), top to bottom, every stage:

1. The call to action (`p.spycraft-conflict__cta`, moved from the board, same classes, `role="status"`).
2. The primary buttons, one per line, full width: `stage.actions` (the GC's Reveal, Resolve, Next round, Quick
   version, fight and Raid buttons, ending moves and the rest), the `main` one first. For a grouped pair, the group's
   Reveal / Resolve / Next (`groupReveal`, `groupResolve`, `groupNext`, moved from the board's group section; the
   pair list stays on the board).
3. The auto count with Stop (`p.spycraft-conflict__auto[data-step]`, moved from the board).
4. The GC's suggested Lead with "Use it", and the impervious hint (moved from the stage's top).
5. The round's result (`p.spycraft-conflict__outcome`, moved from the stage's top).
6. "The sides": Predator then Prey. In `choose`/`reveal`, each is the face-down card partial
   `{{> spycraft-strategy-back}}` (keeps `.spycraft-strategy-card--back[data-side=…]`, which
   `tests/foundry/queries.smoke.js:281` reads), stacked, with a smaller `min-height` in the rail. From `roll` on,
   each is a line: the role in its colour, the side's name, its Strategy's name (`side.card.name`) and its roll
   (`side.roll`, already veiled for players when hidden). This keeps what was played in view through Advantages,
   Checks and Next round, where today it's gone.
7. A player's ending asks, the GC's Decline and Pass (`stage.ending`), and a hack's core-command buttons
   (`stage.commands`).
8. At the rail's foot: the Concede buttons (quiet, as today), then, for the GC, the **GC controls** toggle with the
   pending-changes badge.

The `spycraft-conflict__stage-foot` footer and the `spycraft-conflict__table` grid go away.

### 2.4 Context interface

`_prepareContext` keeps `tabs`, `ended`, `board`, `stage`, `drawer` and adds `rail`. `drawing(part)` guards stay.
The stage context is worked out when either `stage` or `rail` is drawn; the rail reads it.

```js
context.rail = {
	cta: { text, tone, icon },                 // was board.cta
	auto: { step, text } | null,                // was board.auto
	primary: [{ action, icon, label, tooltip, disabled, main }],   // stage.actions, or the group's three when grouped
	suggested: number | null, impervious: boolean,                 // was stage.suggested / stage.impervious
	outcome: string,                            // was stage.outcome
	faceDown: boolean,                          // stage is choose or reveal
	sides: [{ key, role, roleLabel, label, picked, pickedBy, strategy, roll }],   // Predator first; strategy = card?.name ?? ""
	ending: { asks, asked, decline, pass } | null,                 // was stage.ending (asked stays in the workspace too)
	commands: [{ key, grant, label }],          // was stage.commands
	concede: [{ key, label }],                  // was stage.concede
	controls: { open: boolean, badge: number } | null              // GC only; badge = pendingChanges(conflict).length
};
```

`board` loses `cta`, `auto`, `art`, `artName` and the group's `canReveal`/`isChoose`/`canResolve`/`canNext` (they
feed `rail.primary`). `stage` loses what moved (`outcome`, `suggested`, `impervious`, `concede`, `commands`,
`actions`, `foot`); it keeps `key`, `choose`, `faceoff`, `advantages`, `checks`, `ended`, `ending.asked`, `pending`,
`applied`, `seized`, and `main` handling for the Advantages' Apply. `choose.backs` is no longer drawn in the
workspace.

Partial renders to retarget: `#onStopAuto` and the `AUTO_HOOK` listener render `["rail"]` (were `["board"]`);
`tickCount()` already queries `this.element`, so it needs no change. `UNDO_HOOK` and `#onShowRecord` still render
`["board"]`. `#pick` and `#onShowHand` still render `["stage"]`.

Enter's main action (`_onFirstRender`, line 1290): query `this.element.querySelector("[data-main]:not([disabled])")`,
since the main button is now in the rail (or the Advantages' head).

### 2.5 GC controls

- `drawer.hbs` root: `<section class="spycraft-conflict__drawer" aria-label="GC controls">`, not `<details>`. Keep
  the classes `spycraft-conflict__drawer`, `__drawer-body`, `__drawer-grid`, `__drawer-section`, `__controls` and
  every `data-path`: many tests read them.
- Structure: a head that stays (the title, the book's page line `spycraft.conflict.source`, and a "Back to the round"
  button, `data-action="toggleControls"`); `.spycraft-conflict__drawer-body` that scrolls (the changes waiting first,
  then the grid); a foot that stays (`.spycraft-conflict__controls`: Tell the Prey, the winner select with End, and
  Delete).
- The grid: three columns, Setup | Predator | Prey (`repeat(3, minmax(0, 1fr))`, `align-items: start`), one column
  when the panel is under 40rem wide. In these sections a field's label stands over its field (not beside it), a
  tick and its words share a line, and a hint sits under its field. Fields stacked in a column stand at least 2px
  apart (the audit's `stack` check).
- State: `#drawerOpen` stays. Add a public `showControls(open = true)` that sets it and calls a private
  `#syncControls()`; add the action `toggleControls`. `#syncControls()` sets `hidden` on the stage's root and the
  drawer's root (one or the other), toggles the root class `spycraft-conflicts--controls`, and sets `aria-pressed` on
  the rail's toggle. Call it from `_onRender` too, since a render replaces the parts. No re-render is needed to
  toggle, so half-typed fields aren't lost.
- Remove the `toggle` listener on the `<details>` in `_attachPartListeners`; keep the `[data-path]` change listeners.
- Why it couldn't scroll (for the record, and to confirm before deleting): the drawer is a flex `<details>` with
  `max-height: 50%`; Chromium lays a `<details>`'s content in a `::details-content` box, which isn't a flex item that
  can shrink, so the body's `overflow-y: auto` never engaged and the window clipped it.

## 3. Tasks, in order

Each phase leaves `npm run lint` and `npm test` green. Run the smoke checks named in §4 after C, D and E.

### Phase A: removals (no layout change yet)

A1. **New conflict.** `tabs.hbs:17`: delete the button. `ConflictTracker.js`: delete the `newConflict` action
(line 526) and `#onNew` (1297–1300). Keep `startNew` and `startChaseFrom`. Delete the `.spycraft-conflict__new`
class use if any CSS names it. Grep `spycraft.conflict.new"` and `conflict.new\b`: if nothing else reads the key
`spycraft.conflict.new`, remove it from `en.json` (line 7285); keep `newTitle`.

A2. **Intel.** `tabs.hbs:16`: delete the button. `ConflictTracker.js`: delete the `openIntel` action (572) and the
`IntelApp` import (82). Leave `spycraft.js:688` and `:805–813` alone: those are the Intel window's routes.

A3. **The picture.** `board.hbs:3–4`: drop the `--art` modifier and the `<img>`. `ConflictTracker.js`: drop the
`conflictArt` import (89) and the `Object.assign(context.board, await conflictArt(…))` at 704. `conflicts.css`
1268–1280: take `.spycraft-conflicts .spycraft-conflict__title--art` and `.spycraft-conflict__title--art` out of the
two shared selectors; keep the dialog's and the card's. Fix the comment at 66–70 (the picture is in the dialog and
on a card). `module/importer/book-art.js` and `module/actions/conflict/run.js` are untouched.

A4. **Tabs.** In `_prepareContext`'s `tab()`: `type` is `""` when `entry.name` equals the type's label (an unnamed
conflict is named for its type, `module/actions/conflict/setup.js:318`). Add `context.showTabs = tabs.length > 1 ||
Boolean(context.ended)`; `tabs.hbs` renders `<nav … {{#unless showTabs}}hidden{{/unless}}>` and the muted type span
only when `type` is set. Do the same de-duplication for the board's line (`board.type`). With no conflict at all,
the stage's placeholder gains, for the GC only, a button "Open Game Control" (`data-action="openToolkit"`, calling
`game.system.api.openGmToolkit()`; new key `spycraft.conflict.openToolkit`), so the GC isn't left at a dead end now
that New conflict is gone.

A5. Tests for A: `conflict.smoke.js:410` clicks `[data-action=newConflict]` on the tracker: call
`ConflictTracker.startNew()` instead (the `answerDialog` before it stays). `queries.smoke.js:278`: drop the line.
`conflict.smoke.js:428–489` ("the book's conflict pictures…"): the tracker now shows no picture with or without an
import, so assert `.spycraft-conflict__art` is null in the tracker both times; keep the card's and the dialog's
checks; rename the test. `layout.smoke.js:1292–1343`: drop the tracker's title measurements (1313–1325 apart from
making the `pictured` conflict the card needs), keep the card's and the dialog's; lower the "pieces measured"
floor only by what was removed. Add to `conflict.smoke.js` a short test: one unnamed chase → the tabs `nav` is
hidden and no `[data-action=newConflict]` or `[data-action=openIntel]` exists; a second conflict → the nav shows two
tabs, neither repeating its type.

### Phase B: the rail and the grid

B1. Create `rail.hbs` per §2.3 (root `<aside class="spycraft-conflict__rail" aria-label="…">`, `hidden` when there
is no conflict). Buttons are plain `button[type=button]` with their existing actions and attributes; the primary
ones carry `spycraft-conflict__primary`, and `data-main` when `main`. Put the group's three buttons here when
grouped. The "sides" block uses `{{> spycraft-strategy-back}}` while `faceDown`, else the lines. New keys:
`spycraft.conflict.rail.label` ("This round"), `spycraft.conflict.rail.sides` ("The sides"),
`spycraft.conflict.controlsBack` ("Back to the round"). Reuse existing keys for everything else.

B2. `ConflictTracker.js`: add the `rail` part and `#railContext(view, stage)` per §2.4; move the fields out of
`#boardContext` and `#stageContext`; retarget the partial renders and the Enter query; set the root classes
`spycraft-conflicts--empty` in `_onRender`. Update the class doc comment (lines 507–516) to describe board,
workspace, rail and controls. Change `position` to 1040×720.

B3. `board.hbs`: remove the CTA paragraph, the auto paragraph and the group's button row (keep the pair list).
Put the title on one line: name, then the muted type · round · duration · elapsed, then Undo and "?" at the right
(`spycraft-conflict__title-row` keeps Undo and "?"; the layout test audits that row by class).

B4. `stage.hbs`: remove the suggested/impervious hints, the outcome line, and the whole `stage-foot` footer.
Wrap what remains per the table in §2.3: an optional `.spycraft-conflict__work-head` and one
`.spycraft-conflict__work-body`.

B5. `choose.hbs`: delete the `spycraft-conflict__table` block. Keep `section.spycraft-conflict__hand[data-side]`
(tests and `#attachHand` read `.spycraft-conflict__hand`, `.spycraft-conflict__hand-tools`,
`.spycraft-conflict__hand .spycraft-strategy-card`). Each hand is a flex column filling the workspace: its
`header.spycraft-conflict__hand-head` stays, and its cards div carries both classes,
`spycraft-conflict__cards spycraft-conflict__work-body`, and scrolls. The switcher stays above the hands.

B6. `advantages.hbs`: the picker stays one `section.spycraft-conflict__picker[data-count]` (the code finds the
counter, rows and extras inside it). Its head holds the heading, `.spycraft-conflict__left`, the Apply button
(`data-action="applyAdvantages"`, `data-main` when `main`) and the hint, and stays; the grid and the `data-extra`
labels go in a `.spycraft-conflict__work-body` inside the picker. Remove the Apply row from the foot.

B7. `conflicts.css`: the grid of §2.2; the rail (flex column, `gap`, `overflow-y: auto`, buttons full width and
`width: auto` overrides removed where they'd fight it, Concede pushed to the foot with `margin-top: auto`); the
workspace's head and body; delete the rules for `__stage-foot`, `__table`, `__spacer` where unused, and the old
`.spycraft-conflict__stage { overflow-y: auto; padding-right }`. Rows set `align-items: center` and space with
`gap`; zero Foundry's margin under any `li`. A button beside a field stands the field's height.

### Phase C: GC controls

C1. `drawer.hbs` per §2.5. C2. `ConflictTracker.js`: `showControls`, `toggleControls`, `#syncControls`; drop the
`<details>` listener. C3. `conflicts.css` 674–757: replace the drawer's rules (no `max-height: 50%`, no
`summary`); the three-column grid; label-over-field in `.spycraft-conflict__drawer-section .spycraft-conflict__field`;
head and foot that stay. Keep `.spycraft-conflict__badge` (now on the rail's toggle) with its trim rule; it must
stay a block, not a flex box.

C4. Tests that opened the `<details>`: replace every `details.spycraft-conflict__drawer` / `.open = true` with
`await app.showControls()` — `layout.smoke.js` 1193–1194, 1210–1211, 1216–1217, 1503, 1615–1619 — and at 1189
replace `.spycraft-conflict__stage-foot` with `.spycraft-conflict__rail` and `.spycraft-conflict__drawer > summary`
with the rail's toggle. A render replaces the parts but `#syncControls` runs in `_onRender`, so the panel stays
open across the `shown()` calls on the same window; after `app.close()` it starts closed again. `m157-state.smoke.js:65`
and `queries.smoke.js:279` (players have no drawer) stay true; add there that a player's rail has no
`[data-action=toggleControls]`.

### Phase D: tests and coverage for what moved

D1. Grep `tests/` for `spycraft-conflict__stage-foot`, `spycraft-conflict__table`, `spycraft-conflict__cta`,
`spycraft-conflict__outcome`, `spycraft-conflict__auto`, `spycraft-conflict__group` and fix each use. Known:
`layout.smoke.js:1280` and `:2502` audit the foot's buttons → audit `.spycraft-conflict__rail`.
`m160-table`, `m161-start`, `m162-record` wait on `.spycraft-conflict__stage` by default (still exists);
`m162-record.smoke.js:141` waits on `[data-action=reveal][data-main]` (still true, now in the rail). Any test that
checks a button is *inside* the stage must look in the window instead.

D2. Extend `tests/foundry/layout.smoke.js` with one test, "the conflict window's workspace and rail (M199)", drawn
with real content, counting what it measured (`expect(measured).toBeGreaterThan(…)`):
- Choose with a full hand: audit the rail, the hand's head, a card. Assert the Reveal button's box lies inside the
  window's box without scrolling (`getBoundingClientRect` against `.window-content`) while the cards' scroller has
  `scrollHeight > clientHeight`. This is Alex's Reveal complaint as a test.
- Roll: audit the rail's side lines. Advantages (as the winner): audit the picker's head; assert Apply is in view
  the same way.
- GC controls open on a chase (most fields): audit the head, each of the three sections and the foot; assert
  `.spycraft-conflict__drawer-body` has `scrollHeight > clientHeight` at a window height of 480 and that setting
  its `scrollTop` moves it (it scrolls); assert the three sections share a top edge at 1040 wide.
- One unnamed conflict: the tabs are hidden. No conflict (GC): the placeholder's Toolkit button.
- Width 420: the rail stands above the workspace and nothing scrolls sideways.

D3. `tests/templates.test.js`: runs as is; if a rail `li` carries a `data-tooltip`, move the hint onto a `span`
round its words instead of widening `BOARD`.

### Phase E: docs and the shot

E1. `docs/ROADMAP.md`: an M199 entry in the house style (what changed, files, tests). `CHANGELOG.md`: under the
unreleased section. `CLAUDE.md`: add M199 to the built list and make "milestones M0–M198" read M0–M199.
`docs/design/architecture.md`: rewrite the window's parts list (near 2040–2050) for tabs / board / rail / stage /
drawer, and fix the M161 and M166 lines that mention the window's own New conflict button (≈7730, ≈8684).
E2. `packs/src/journal/gcs-guide.json` (lines 36, 131) and the players' guide's Dramatic Conflicts page: rewrite, in
our own words, the sentences that name New conflict in the window, the Intel button, the picture, or the drawer at
the foot. Edit `packs/src` only; don't run `npm run pack` (it needs Foundry closed; leave it to Alex).
E3. `npm run wiki:shots -- --only conflict-board`, and look at both images it writes in `wiki/images`.
E4. `git mv PLAN.md docs/plans/m199-conflict-window.md` and name it in the ROADMAP entry.

## 4. Verification and acceptance

After every phase:

```sh
npm run lint
npm test            # templates/localization keys, hover hints, leak guard
```

After C, D and E (smoke runs share `Z:\tmp\spycraft-smoke-lock`; a flake that passes alone is on the known list in
`docs/testing.md`, anything else is a regression):

```sh
npm run smoke -- --batch layout
npm run smoke:all -- --changed module/apps/ConflictTracker.js templates/apps/conflict styles/conflicts.css
npm run smoke -- --batch conflict
npm run smoke -- --batch queries
npm run smoke -- --batch a11y        # the window narrowed and widened
npm run smoke -- --bundle --batch boot
npm run build
```

If `--changed` doesn't pick them up, also run the batches holding `m157-state`, `m160-table`, `m161-start`,
`m162-record`, `m50-conflicts`, `m63-conflicts`, `m143-conflicts`, `m159-conflicts` and `gm-toolkit`
(`docs/testing.md` maps files to batches).

Text centring: the rail's buttons, the toggle's badge, the side lines and the controls' head and foot are new or
restyled, so run the `text-centring` skill's measurement on the window at 1×, 1.25× and 1.5× (CLAUDE.md), and fix
what it finds.

Acceptance:

1. No `[data-action=newConflict]`, `[data-action=openIntel]` or `.spycraft-conflict__art` in the tracker, for GC or
   player. The Toolkit's type chips, the vehicle sheet's Start a chase and the combat tracker's chase still open the
   New Conflict dialog and then the tracker.
2. One conflict: no tab strip. Two or more: tabs, none reading "Chase Chase".
3. The Lead tracker, the chips, the rounds strip and the step strip look as before, full width.
4. On every step the call to action and its button are in view without scrolling at 1040×720 and at 780×600, with a
   full hand in the workspace.
5. The Advantages' Apply is in view without scrolling.
6. GC controls: opens in the workspace's place, three columns at default width, scrolls when taller than the
   window, End and Delete always in view, and a player's window has neither the panel nor its toggle.
7. Enter still takes the step's main action.
8. `npm run smoke -- --batch layout` reports no finding, and the new test's count shows the rail, the workspace
   head and the controls were measured.
9. Both wiki images show the new layout in the light and dark schemes.

## 5. Open questions

Settled (2026-11-30): Alex picked option A of `docs/design/mockups/conflict-window.html`, which is the layout of
§2.2: the board full width on top, the cards left, the rail right, and GC controls in the workspace's place. Build
to that mock-up; where it and this plan differ in a detail, this plan's text wins and the mock-up shows the intent.

The rest have the default this plan builds; change the plan before coding if Alex answers otherwise.

1. **Intel button.** Default: removed. The book has no Intel step in a conflict; its Intelligence, Reconnaissance,
   Transfer and Revelation Advantages reveal an organization's secrets (p372, p379–381), and the Intel window is the
   system's own record of them, still on the Token controls. Alternative: keep a link in the rail only for conflict
   types that can win such secrets (infiltration, manhunt, seduction, hacking).
2. **Pictures elsewhere.** Default: gone from the tracker only; the New Conflict dialog and the chat cards keep
   theirs. Pictures on Game Control's type buttons are left for a later milestone.
3. **Window size.** Default 1040×720. Say if the table's screens need it smaller; under 44rem wide it stacks into
   one column either way.
