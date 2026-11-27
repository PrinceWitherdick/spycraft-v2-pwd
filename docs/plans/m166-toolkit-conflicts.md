# M166: Start Dramatic Conflicts from the GC Toolkit

> Written as "M148" on a branch, and renumbered M166 when it was merged into `develop`, which had its own M148. By
> then M161 had rebuilt the New Conflict dialog (`module/apps/conflict-start.js`) with the type preset and the scene's
> selection, so sections 3–4's `openNewConflict` and `sceneRoles` were dropped for `ConflictTracker.startNew`. See
> `docs/ROADMAP.md` M166.

A brief for one build session. The house rules it leans on are in `CLAUDE.md`, `docs/LEGAL.md` and `docs/testing.md`.
Line numbers are hints from 2026-11-27, so grep for the named function.

## 1. Why

The GC Toolkit is the GC's own sheet: the C key opens it, and it already holds the Threat Level, the agents, the
action dice and the briefings. Starting a chase today takes the scene controls' knight, then the tracker's **New**
button, then picking "Chase" and every side from an unsorted list. The Toolkit already hears `CONFLICT_HOOK` and lists
the conflicts' dice on its Action dice page, but it can neither start a conflict nor show which are running.

M148 adds a **Dramatic Conflicts** panel to the Toolkit's main page. It adds no rules and stores nothing new: it is a
second door to the dialog and the tracker that exist.

## 2. What is there now

- `module/apps/ConflictTracker.js`
  - `static #onNew` (~line 910) gathers the candidates (the scene's tokens, the world's agents and organizations),
    opens `formDialog("new-conflict", …)`, reads the roles and calls `startConflict`, then `ConflictTracker.show(id)`.
  - `static show(id)` (~line 404) opens the tracker on one conflict. `ConflictTracker.open()` opens it as it was.
- `templates/dialogs/new-conflict.hbs`: the type, name and pursuit fields, a role select for each candidate (its
  options are written out by hand, none selected), and the two flat sides.
- `module/actions/conflict/register.js`: `startConflict(input)` runs the `create` action, which is the GC's
  (`gm: true`, `module/actions/conflict/actions-check.js`).
- `module/actions/conflict/reading.js`: `conflictList()` gives every conflict, active ones first, a group's pairs
  together.
- `module/rules/conflicts.js`: `CONFLICT_KEYS` (chase, brainwashing, hacking, infiltration, interrogation, manhunt,
  seduction), `sideOf(conflict, role)`.
- `module/sheets/GmToolkitSheet.js`: the main page's context is built in `_preparePartContext` from
  `toolkitAgentsContext()` and `toolkitThreatContext()`. `_onFirstRender` debounces the hooks and redraws `main` only
  when what it shows has changed (`#drawnRows`, `#drawnThreat`). `CONFLICT_HOOK` is already listened to, as
  `redrawThreat`.
- `templates/actor/gm-toolkit/main.hbs`: the Threat Level section, then the Agents section. The threat steps are a
  row of `spycraft-pill` buttons; their CSS is in `styles/sheet-extras.css` (~line 204).
- Tests: `tests/foundry/gm-toolkit.smoke.js` (the Toolkit), `tests/foundry/conflict.smoke.js` ~line 380 (the
  new-conflict dialog, which clicks `[data-action=newConflict]` on the tracker), `tests/foundry/layout.smoke.js`
  ~line 707 (the Toolkit's pages, measured tab by tab).

## 3. The items

Build them in this order. Run `npm test` and `npm run lint` after each.

### 1. One function opens the New Conflict dialog

Move the body of `ConflictTracker.#onNew` into a new `module/apps/new-conflict.js`:

```js
/**
 * @param {object} [options]
 * @param {string} [options.type] The type the dialog opens on.
 * @param {Record<string, string>} [options.roles] Roles already chosen, by actor uuid.
 * @returns {Promise<object|null>} startConflict's answer, or null if the GC closed the dialog.
 */
export async function openNewConflict({ type = "", roles = {} } = {})
```

- It doesn't import `ConflictTracker` (that would be a cycle). It returns the answer, and each caller shows the
  tracker. `#onNew` becomes two lines: call it, then `ConflictTracker.show(answer.id)` when there is an id.
- A warning in the answer (`spycraft.conflict.barred`) is already shown by `conflictAction`; check that, and change
  nothing if so.
- The template takes the type and each candidate's role as selected values. Give each candidate a `role`, and draw the
  role options with `selectOptions … selected=role blank="—"` from one `roleOptions` list (predator, prey, then
  `hunterRoles`) in place of the hand-written options. Give the type select `selected=type`. A `type` not in
  `CONFLICT_KEYS` is ignored.
- A uuid in `roles` that isn't among the candidates is ignored.
- The existing dialog test in `conflict.smoke.js` must pass unchanged.

### 2. The scene's selection fills the sides

When the dialog opens with no `roles` given, it reads the scene: the tokens the GC **controls** start as Predator and
the tokens the GC **targets** start as Prey. A token that is both is Prey. The GC can change any of them in the dialog.
This applies from the tracker's New button too.

- The choosing is a pure function in `module/rules/conflict-play.js`:
  `sceneRoles(controlled, targeted)` takes two lists of uuids and returns `{ [uuid]: "predator" | "prey" }`.
  Unit-test it in `tests/rules/` (empty lists, one of each, a token in both, a repeated uuid).
- `openNewConflict` gathers the uuids from `canvas.tokens?.controlled` and `game.user.targets` (each token's
  `actor?.uuid`, skipping tokens with no actor) and hands them to it. With no canvas it gets two empty lists.
- Add one sentence about this to the dialog's `spycraft.conflict.participantsHint`.

### 3. The Toolkit's Dramatic Conflicts panel

A third section on the main page, between Threat Level and Agents.

**Context:** a new `module/sheets/toolkit-conflicts.js`, shaped like `toolkit-threat.js`:

```js
export function toolkitConflictsContext() {
	return {
		types: CONFLICT_KEYS.map((key) => ({ key, label: t(`spycraft.conflict.types.${key}`), tooltip })),
		rows: conflictList().filter((conflict) => conflict.status === "active").map(conflictRow)
	};
}
```

`conflictRow` gives `{ id, name, type, sides, lead, round }`: the type's label; `sides` as "Predator's label vs Prey's
label" read through `sideOf(conflict, "predator")` and `"prey"` (side `a` isn't always the Predator); the Lead and the
round. A group's pairs are listed one row each, as `conflictList()` orders them.

**Markup** (`templates/actor/gm-toolkit/main.hbs`):

- A `spycraft-heading` with the title "Dramatic Conflicts" and, at its far end, a `spycraft-icon-button` with the
  chess knight (`fa-chess-knight`, the scene control's icon) that opens the tracker: `data-action="openConflicts"`.
- A one-line hint.
- A row of seven `spycraft-pill` buttons, one per type, Chase first (it is `CONFLICT_KEYS`' order):
  `data-action="newConflict" data-type="{{key}}"`, with a tooltip "Start a {type}". Words only, no icons.
- The running conflicts as a `spycraft-list`. Each row is one button, `data-action="showConflict"
  data-conflict-id="{{id}}"`: the name in bold, then muted "{type} · {sides}", and at the far end "Lead {lead} · Round
  {round}". With none running, a `spycraft-placeholder` with the existing `spycraft.conflict.none`.

**Sheet** (`GmToolkitSheet.js`):

- Actions: `newConflict` calls `openNewConflict({ type: target.dataset.type })` and shows the tracker on the answer's
  id; `showConflict` calls `ConflictTracker.show(id)`; `openConflicts` calls `ConflictTracker.open()`. Import
  `ConflictTracker` at the top if that makes no import cycle; otherwise import it inside the handlers, as
  `playRomance` does in `module/actions/conflict-scenes.js`.
- `_preparePartContext` sets `context.conflicts` for `main` and keeps its JSON in a new `#drawnConflicts`.
- In `_onFirstRender`, `CONFLICT_HOOK` sets a `conflictsMoved` mark as well as `threatMoved`, and the debounced
  `render` also redraws `main` when `JSON.stringify(toolkitConflictsContext()) !== this.#drawnConflicts`. A hook that
  changes nothing the panel shows (a pick, a prompt) must not redraw it.
- Update the class comment's list of what the main page holds.

**Words** (`languages/en.json`, under `spycraft.gmToolkit.conflicts`): `title`, `intro`, `open` (the knight's label),
`start` ("Start a {type}"), `row` or its parts ("{predator} vs {prey}", "Lead {lead}", "Round {round}"). Reuse
`spycraft.conflict.types.*` and `spycraft.conflict.none`; grep `spycraft.conflict` for an existing Lead or Round
label before adding one. Our own words only: no book text.

**CSS** (`styles/sheet-extras.css`, after the Threat Level block, under a comment naming the template and
`toolkit-conflicts.js`): `spycraft-gm-toolkit__conflicts` (the section's bottom margin, as the threat panel's),
`__conflict-types` (the chips' row: copy `__threat-steps`), `__conflict-list` and `__conflict-row`. Rows set
`align-items: center` and space entries with `gap`; zero Foundry's margin under list entries. Use the tokens in
`styles/classic.css`; read `docs/design/classic-style.md` first.

### 4. Tests

- **Unit:** `sceneRoles` (item 2). `npm test` also checks the new keys exist and the leak guard.
- **Smoke, `tests/foundry/gm-toolkit.smoke.js`**, a new test "its Dramatic Conflicts panel starts a chase and keeps
  up":
  1. Make two agents. Open the Toolkit. The panel shows seven chips and the placeholder.
  2. `answerDialog` (as `conflict.smoke.js` ~line 387 does): expect the type select to read `chase`, name the
     conflict, give the two agents the Predator and Prey roles. Click `[data-action=newConflict][data-type=chase]`.
  3. Wait for the chase in the `conflicts` setting. The tracker is open on it (`app.selected`). The Toolkit shows a
     `[data-conflict-id]` row with the name and both sides' names, without the Toolkit being reopened.
  4. Close the tracker, click the row: the tracker opens on the chase again.
  5. A change the panel doesn't show doesn't redraw it: mark the panel's element, have one side pick a Strategy,
     and check the same element is still there (the Agents panel's test at ~line 202 does this for agents).
  6. End or delete the chase: the row goes and the placeholder returns. Nothing was written to the Toolkit actor
     (`toObject().system` before and after, as the Crossroads test checks).
  7. Clean up: the conflicts, the agents, both windows.
- **Smoke, the selection:** in the same file or `conflict.smoke.js`, call `openNewConflict({ roles })` through the
  API or an import with two agents' uuids, and check in `answerDialog` that their role selects read `predator` and
  `prey`. If the harness has a helper that puts tokens on a scene (grep `tests/foundry/helpers.js`), also play it
  with a controlled and a targeted token; if not, the unit test and this one cover it, and say so in the ROADMAP.
- **Layout, `tests/foundry/layout.smoke.js`** (~line 707): start a chase between the premade agent and a flat side
  before the Toolkit opens, so a conflict row is drawn; delete it afterwards. Count the main page's pieces by kind as
  the test does for the Intel page, and expect at least seven more chips than the threat steps alone give. Fix every
  finding; don't raise the limits.
- **Text centring:** run the `text-centring` skill on the new chips and the row at 1.25× and 1.5×.

### 5. Records

- `docs/ROADMAP.md`: an M148 entry in the list (after the M147 line, ~4458) and its section in the body, in the
  shape of M146's: what was built, new keys and files, judgement calls, test counts before and after.
- `docs/design/architecture.md`: the GC Toolkit's section gains the panel; the Dramatic Conflicts section says the
  dialog is opened by `openNewConflict` from both windows.
- `CLAUDE.md`: the milestones line ("M1–M53 and M55–M146 are built … M147 is planned") gains M148.
- `wiki/`: grep for the Toolkit's page and the conflicts page; add the panel in a sentence or two. If
  `wiki/shots.json` has a shot of the Toolkit's main page, say in the ROADMAP that it needs retaking
  (`npm run wiki:shots -- --only <name>`), and retake it if the sandbox runs.
- `CHANGELOG.md`: add a line only if it has a section for unreleased work.

## 4. Verification

```sh
npm test
npm run lint
npm run build
npm run smoke -- --batch gm-toolkit
npm run smoke -- --batch conflict
npm run smoke -- --batch layout
```

**Done when:** every item is built or reported skipped with the reason; the three batches pass (or a failure is
shown to fail the same way without the change); `npm test`, `npm run lint` and `npm run build` pass; the records are
written.

## 5. Not in this milestone

- No per-type setup in the Toolkit. The room, approach, radius and the rest stay in the tracker's drawer, where the
  suggested Lead is shown.
- No ended conflicts in the panel, and no End or Delete button there. The tracker does that.
- Nothing for players: the Toolkit is the GC's, and players still open the tracker from the scene controls.
- No combat or Fluid Initiative starters.

## 6. Judgement calls to report back

- Controlled tokens as Predator and targeted tokens as Prey is a guess at what the GC means. In most chases the
  agents are the Prey, so the GC may want it the other way round; say in the ROADMAP that it's one line to swap.
- Seven chips in one row fit the Toolkit's 820px width; they wrap below that. If the row reads as too heavy beside
  the five threat steps, the fallback is a single "New conflict" button with the type chosen in the dialog, and Chase
  as its own chip.
