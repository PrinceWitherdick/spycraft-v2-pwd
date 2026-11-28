# PLAN: nine UI improvements (Alex's list, 2026-11-27)

Written for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (legal rules, conventions,
layout rules, smoke lock). Line numbers are hints from 2026-11-27; grep for the named symbol.

## 1. Goal & constraints

Nine independent improvements, one phase each. Build them in the order below; each phase stands alone and can be
committed alone (commit only when Alex asks).

| # | Alex's request (verbatim intent) | Phase |
|---|---|---|
| A | Remove the settings about showing/hiding test macros: always have them. Audit for other unnecessary settings. | 1 |
| B | A search bar on the agent sheet's Settings tab. | 2 |
| C | Indent similar Drive focuses together (aircraft, watercraft, ground). | 3 |
| D | Feat tree in Build Agent: no per-chain horizontal scrollbars; make the whole thing longer instead. | 4 |
| E | Level-up / agent-creation window: move the "Agent" summary from under the step list (left) to the right of the middle content. | 5 |
| F | Level-up / agent-creation window: when the PDF has been imported, show the book's class pictures instead of icons. | 6 |
| G | A dialog spawned by a sheet stays in front of that sheet. | 7 |
| H | Our own Create Actor modal, as stonetop-pwd has. | 8 |
| I | A popup for GCs to fill in basic campaign info such as the Organization name, with ready-made names to pick. | 9 |

Hard rules (all from `CLAUDE.md`, repeated because they bite here):

- **Legal.** No book text, no Product Identity (the setting's own organizations, Factions, code names), no art
  committed. Phase 6 only *reads* pictures the GC's own import already saved under `Data/<system-id>-book/art`.
  Phase 9's preset names must not include any organization from the Spycraft setting.
- **System id** only via `SYSTEM_ID`, `templatePath()`, `packId()` from `module/system-id.js`.
- **Strings**: every user-facing string is a `spycraft.*` key in `languages/en.json`. Say "GC", never "GM", in strings.
- **Dialogs** go through `spycraftDialog` in `module/dialogs.js` (ESLint rejects bare `DialogV2.confirm/prompt/wait/input`).
- **Formatting**: tabs, double quotes, LF. Pure logic goes in `module/rules/` with a test in `tests/rules/`.
- **Layout**: after any markup/CSS change run `npm run smoke -- --batch layout`, fix every finding, never raise limits,
  and add what you built to `tests/foundry/layout.smoke.js`. New chips/buttons/tick rows also get the `text-centring`
  skill at 1×/1.25×/1.5×. A control beside a text field is the field's height. Ticks: one `label` holding the tick and
  its words; size with `--checkbox-size`.
- **Smoke runs** take the lock folder `Z:\tmp\spycraft-smoke-lock` (other sessions may be running). Run batches, not
  the whole suite at once. Known flakes are listed in the memory index; a failure that passes alone with `--grep` is a
  flake, anything else is yours.
- **The tree is dirty** (about 40 modified files from other work on `develop`). Do not revert or reformat them. Other
  Claude sessions may be editing `languages/en.json`, CSS and tests at the same time: re-read before editing, keep
  edits small.
- **Non-goals**: no renaming of the system, no release, no `npm run pack` unless a phase says so, no changes to rules
  numbers.
- **Bookkeeping**: when a phase is done add a short entry to `docs/ROADMAP.md` under the next free milestone number
  (M167 upward; check the file, another session may have taken one) and a line in `CHANGELOG.md`'s unreleased section.

## 2. Architecture & file map

| Phase | Create | Modify |
|---|---|---|
| 1 | — | `module/test-macros.js`, `module/settings.js`, `module/rules/settings-tab.js`, `languages/en.json`, `tests/test-macros.test.js`, `tests/rules/settings-tab.test.js`, `tests/foundry/gm-toolkit.smoke.js`, `CLAUDE.md`, `docs/ROADMAP.md` |
| 2 | — | `templates/actor/settings-tab.hbs`, `module/sheets/settings-tab.js`, `module/rules/settings-tab.js`, `styles/gc-toolkit.css`, `languages/en.json`, `tests/rules/settings-tab.test.js`, `tests/foundry/gm-toolkit.smoke.js`, `tests/foundry/layout.smoke.js` |
| 3 | — | `module/config.js`, `module/sheets/AgentSheet.js` (`#focusContext`), `module/apps/agent-builder/steps-skills-to-gear.js` (`focusGroups`), `templates/apps/builder/skills.hbs`, `templates/actor/agent/skills.hbs`, `templates/actor/agent/modern/focuses.hbs`, `styles/agent-sheet-sections.css`, `languages/en.json`, tests |
| 4 | — | `styles/feat-tree.css`, `module/apps/feat-tree-view.js` (only if connectors need it), `docs/design/classic-style.md` (feat tree piece), `tests/foundry/feat-tree.smoke.js`, `tests/foundry/layout.smoke.js` |
| 5 | `templates/apps/builder/summary.hbs` | `module/apps/AgentBuilder.js` (`PARTS`, default width), `templates/apps/builder/rail.hbs`, `styles/builder.css`, `tests/foundry/builder.smoke.js`, `tests/foundry/layout.smoke.js`, any caller of `render({ parts: [...] })` in `module/apps/agent-builder/` |
| 6 | `module/apps/agent-builder/class-art.js` | `module/apps/agent-builder/steps-concept-to-class.js`, `templates/apps/builder/class-card.hbs`, `class.hbs`, `level-class.hbs`, `styles/builder.css`, tests |
| 7 | `module/apps/window-owner.js`, `tests/rules/` or `tests/window-owner.test.js` | `module/dialogs.js`, `spycraft.js` (init), `module/apps/GearPicker.js`, `GearPicksApp.js`, `RespecApp.js`, `tests/foundry/dialogs.smoke.js` |
| 8 | `module/apps/create-actor.js`, `module/rules/create-actor.js`, `templates/dialogs/create-actor.hbs`, `tests/rules/create-actor.test.js` | `module/documents/actor.js` (`createDialog`), `styles/spycraft.css` or `styles/sheet-extras.css`, `languages/en.json`, `tests/foundry/dialogs.smoke.js`, `tests/foundry/layout.smoke.js` |
| 9 | `module/apps/CampaignSetupApp.js`, `module/rules/campaign-setup.js`, `templates/apps/campaign-setup.hbs`, `tests/rules/campaign-setup.test.js`, `tests/foundry/campaign-setup.smoke.js` | `module/settings.js`, `spycraft.js` (menu + ready hook), `module/rules/settings-tab.js`, `module/apps/agent-builder/draft.js` or `finish.js`, `module/documents/actor.js` (`_preCreate`), `styles/gc-toolkit.css`, `languages/en.json`, smoke harness |

Existing pieces to reuse (verified):

- `module/dialogs.js`: `spycraftDialog.{confirm,prompt,wait,input}(options, app)`, `dialogClasses(app, ...extra)`.
  The second argument is the opening window; most of the 54 call sites omit it.
- `module/apps/SingletonApp.js`: base for a one-instance window with a static `open()`.
- `module/sheets/settings-tab.js` + `module/rules/settings-tab.js` + `templates/actor/settings-tab.hbs`: the Settings
  page shared by `ClassicAgentSheet` and `GmToolkitSheet` (the Modern agent file has no Settings tab).
- `module/importer/book-text.js`: `bookText()` returns `Map<"pack.id", {page, text, art?}>`; `bookKey(item)`;
  `savePortraits` already saves each class's portrait and stores its path in `art`. `BOOK_TEXT_HOOK` fires on change.
- `module/config.js`: `DRIVE_FOCUS_KINDS = { ground: [...4], air: [...4], water: [...4] }`, `FOCUS_OPTIONS.drive` is
  their flat list.
- `module/apps/AgentBuilder.js`: `static PARTS = { rail, step, footer }`; `AgentBuilder.open(actor, {mode})`,
  `AgentBuilder.openNew(user)`; default `position: { width: 920, height: 760 }`.
- `module/apps/agent-builder/context.js`: `windowContext` builds `rail` (steps) and `summary` (`railSections`).
- Search inputs already in the system to copy the pattern from: `data-skill-search` (`templates/actor/agent/modern/main.hbs`,
  handler in `ModernAgentSheet.js`), `data-condition-filter` (`templates/actor/conditions.hbs`).
- stonetop reference (read-only, another system): `../stonetop-pwd/module/dialogs/create-actor-dialog.js`,
  `../stonetop-pwd/module/dialogs/content-picker.js`, `../stonetop-pwd/module/actors/StonetopActor.js` (`createDialog`,
  line ~69). Copy the *shape* (option table with the flow on the row, fall through to core for `types`/`pack`), not the
  AppV1 code.
- Foundry v14 source: `Z:\Foundry\Foundry Virtual Tabletop\resources\app\client\applications\api\application.mjs`
  (`bringToFront()` at ~1516, called from `#onPointerDown` at ~1859 and on render) and `dialog.mjs` beside it.

## 3. Step-by-step tasks

### Phase 1: test macros always there; settings audit (A)

1. `module/test-macros.js`
   - Delete the `game.settings.register(SYSTEM_ID, SETTINGS.testMacros, …)` block in `registerTestMacros`; keep
     `Hooks.once("ready", () => ensureTestMacros())`.
   - `ensureTestMacros`: drop `const on = getSetting(SETTINGS.testMacros)` and the `if (!on && !seededMacro(...)) continue;`
     line. Result: the active GC's world is given each macro once (tracked by `testMacrosSeeded`); one a GC deletes
     stays deleted; scripts keep following their files. Keep the `notify` option but nothing passes `true` now, so
     remove it and the `spycraft.testMacros.missing` warning only if no caller remains (a release without `tests/`
     then just adds nothing: `seedMacro`'s `command` returns ""; check `module/macros.js` `seedMacro` to confirm an
     empty script is skipped, and if it is not, skip the macro when the script is empty).
   - Delete `removeTestMacros` and rewrite the file's header comment (no setting; always given to the GC).
2. `module/settings.js`: remove `testMacros` from `SETTINGS` (keep `testMacrosSeeded`).
3. `module/rules/settings-tab.js`: delete the `testing` group.
4. `languages/en.json`: delete `spycraft.settings.testMacros` and `spycraft.settingsTab.groups.testing`. Keep
   `spycraft.testMacros.*` (folder and macro names).
5. Tests: `tests/test-macros.test.js` (drop the on/off cases, keep "seeds once", "deleted stays deleted", "adopts an
   imported copy"), `tests/rules/settings-tab.test.js` lines ~21–22 (use another GC-only key such as `npcAmmo`),
   `tests/foundry/gm-toolkit.smoke.js:424` (drop `"testMacros"` from the list). Grep `testMacros` across the repo and
   clear every remaining hit except `testMacrosSeeded` and `spycraft.testMacros.*`.
6. Docs: `CLAUDE.md` Releases bullet becomes "The test macros (`tests/macros`) ship in every release and every GC's
   world is given them. Don't strip them."; fix the matching line in `docs/ROADMAP.md` (~1296).
7. **Settings audit.** The system registers about 50 settings with `config: true`. Do this part now:
   - Make the Settings page complete: every `config: true` setting of this system belongs to a group in
     `SETTING_GROUPS`. Missing today (verify by grep): `playersApply`, `linguistics`, `animateOn`, `lingeringEffects`,
     `conflictAutoAdvance`, the 15 `mapReading*` keys (`MAP_FEATURES` in `module/actions/map-reading.js`; key is
     `mapReading` + capitalised feature) as GC-only; and `effectsMotion`, `briefingSound`, `briefingMotion`,
     `conflictSound`, `turnPanelOpens`, `turnPanelSound` for everyone. Add groups: `map` (the 15 map-reading ticks,
     GC-only), `effects` (`animateOn`, `lingeringEffects`, GC-only); put the rest in `table`, `fight` or `browser` as
     fits. Keys stay quoted in full (the file's own rule). Add the group titles to `en.json`.
   - Add a smoke assertion in `tests/foundry/gm-toolkit.smoke.js`: every entry of `game.settings.settings` whose
     namespace is the system and `config === true` satisfies `offersSetting(key, true)`.
   - Do **not** delete or hide any other setting until Alex answers Q1. The proposed cut list is there.

Verify: `npm test`, `npm run lint`, `npm run smoke -- --batch gm-toolkit`, `npm run smoke -- --batch layout`.

### Phase 2: search on the Settings page (B)

1. `templates/actor/settings-tab.hbs`: above the intro's groups add
   `<input type="search" class="spycraft-settings__search" data-settings-search value="{{settingsSearch}}" placeholder=… aria-label=… autocomplete="off">`
   (no `name`, so the sheet's form never sends it), and after the groups
   `<p class="spycraft-hint spycraft-settings__none" hidden>` for "No setting matches". Give each row
   `data-settings-row` and keep `data-settings-group` on the section.
2. `module/rules/settings-tab.js`: add pure `settingMatches(query, texts)` — case-insensitive, trims, every
   whitespace-separated word of the query must occur in the row's label, hint, choice labels or group title. Test it in
   `tests/rules/settings-tab.test.js`.
3. `module/sheets/settings-tab.js`
   - Export `filterSettings(root, query)`: for each `[data-settings-row]` set `hidden` from `settingMatches` on its
     rendered text (so it matches what is localized); hide a group with no visible row or menu button; toggle the
     "none" line. Menu rows (`spycraft-settings__row--menu`) match on their label and hint too.
   - In `SettingsTabMixin`: keep the query on the instance (`#settingsSearch = ""`), put it in the context as
     `settingsSearch`, and in `_onRender` bind `input` on `[data-settings-search]` to store it and call
     `filterSettings`, then call `filterSettings` once so a redraw keeps the filter. Follow how `ModernAgentSheet`
     handles `data-skill-search` (focus and caret must survive: filter the DOM, do not re-render).
   - `_onChangeForm`: return early when `event.target.matches("[data-settings-search]")` so the search box never
     submits the Actor's form.
4. `styles/gc-toolkit.css` (the `.spycraft-settings` block, ~135): the search field spans the page's width up to
   ~28rem, uses the classic field tokens, and `[hidden]` rows/groups take no space (check the grid at
   `@container spycraft-settings (min-width: 58rem)` still packs with groups hidden).
5. `languages/en.json`: `spycraft.settingsTab.search`, `spycraft.settingsTab.noMatch`.
6. Smoke: in `gm-toolkit.smoke.js` type "initiative" and expect the `initiativeMode` row shown and `npcAmmo` hidden,
   clear and expect all back; same on the Classic agent sheet's tab in `agent.smoke.js` if it has a Settings test
   (grep `settings`). `layout.smoke.js` ~530 already audits "agent settings"; make sure the search field is drawn there.

### Phase 3: Drive focuses grouped and indented (C)

Meaning taken: wherever Drive's twelve focuses are listed as tick rows, they are grouped under three small
sub-captions (Ground, Air, Water, in `DRIVE_FOCUS_KINDS` order) with the rows under each indented. Three lists:
the builder's Skills step, the Classic sheet's Skills page, the Modern file's Career tab.

1. `module/config.js`: add `FOCUS_KINDS = Object.freeze({ drive: DRIVE_FOCUS_KINDS })` with a comment citing p126.
2. Pure helper in `module/rules/skills.js` (or a new `module/rules/focus-groups.js`): `focusSections(names, kinds)` →
   `[{ kind, names: [...] }, …, { kind: "", names: [others] }]`, keeping each kind's book order and putting focuses
   that belong to no kind (GC-allowed extras) in a last unnamed section. With `kinds` undefined it returns one unnamed
   section. Test in `tests/rules/`.
3. `AgentSheet.#focusContext` (~777) and `focusGroups` in `steps-skills-to-gear.js` (~86): add `sections` to each group
   built from `focusSections`, each `{ label: kind ? t("spycraft.agent.driveKinds.<kind>") : "", rows }`. Keep `rows`
   too if anything else reads it (`ModernAgentSheet.js` ~386 reads `group.rows`; leave that working).
4. Templates (`builder/skills.hbs` ~65, `actor/agent/skills.hbs` ~68, `actor/agent/modern/focuses.hbs` ~21): loop
   `sections`; a section with a label renders `<li class="spycraft-focus-kind">{{label}}</li>` (a caption row, not a
   tick) then its rows with class `spycraft-focus-row--indented`. Move the row markup into an inline partial per file so
   it is not duplicated. Keep every `data-*` attribute and `name` exactly as now (smoke tests select on them).
5. `styles/agent-sheet-sections.css`: `.spycraft-focus-kind` (muted, small caps like `spycraft-feat-tree__chain`),
   `.spycraft-focus-row--indented { padding-inline-start: var(--spycraft-space-xl, 1rem) }`. Check the Classic sheet's
   three-column grid (`.spycraft-agent-classic .spycraft-focus-groups`) still fits: the Drive column grows by three lines.
6. `languages/en.json`: `spycraft.agent.driveKinds.{ground,air,water}` = "Ground", "Air", "Water".
7. Smoke: `builder.smoke.js` / `agent.smoke.js` — the Drive group has three kind captions and twelve tick rows, and
   ticking "Personal Aircraft" still writes `system.skills.drive.focuses`. Layout batch on all three windows.

### Phase 4: feat tree with no sideways scrollbars (D)

Today (`styles/feat-tree.css`): `.spycraft-feat-tree__band { overflow-x: auto; overflow-y: hidden; max-width: 100% }`
and `.spycraft-feat-tree__grid { width: max-content; grid-template-columns: repeat(cols, minmax(node-min, max-content)) }`.
A chain wider than the column gets its own scrollbar.

1. Band: `overflow: visible` (drop both overflow lines and `scroll-padding`), keep `min-width: 0; max-width: 100%;
   padding: 3px`.
2. Grid: `width: auto; max-width: 100%` so its tracks shrink from `max-content` toward `--spycraft-feat-node-min` and
   names wrap onto more lines (nodes already allow it: `white-space: normal`, `overflow-wrap: anywhere`). The tree
   gets taller instead of wider.
3. Floor: write a vitest (`tests/rules/feat-tree.test.js`, using `featGraph` from `module/rules/feat-tree.js` over
   `packs/src/feats`) that reports the largest `cols` of any band. Then make sure
   `maxCols × node-min + (maxCols − 1) × col-gap` fits the narrowest main column the builder gives the tree (work it
   out from Phase 5's layout at the default window size). If it does not, add a container rule on
   `.spycraft-feat-tree` (it is already `container-type: inline-size`) that lowers `--spycraft-feat-col-gap` to 1rem and
   `--spycraft-feat-node-min` to 5rem under the width where it would overflow.
4. Last resort only, for a window dragged very narrow: `.spycraft-feat-tree__main { overflow-x: auto }`, one scrollbar
   for the whole tree, never one per band.
5. Connectors: `drawConnectors` (`module/apps/feat-tree-view.js` ~191) is redrawn by a `ResizeObserver` on the tree
   (~247). Confirm lines still meet the pills after they wrap (a band's height changes without the tree's width
   changing when fonts load or a filter dims): if not, observe each `.spycraft-feat-tree__grid` too.
6. Update the band's comment in the CSS and the feat-tree piece in `docs/design/classic-style.md` ("scrolls sideways
   when it must" is no longer true).
7. Smoke (`feat-tree.smoke.js`): for every tree tab, no `.spycraft-feat-tree__band` has `scrollWidth > clientWidth + 1`
   and no node's right edge passes `.spycraft-feat-tree__main`'s; at the default window size
   `.spycraft-feat-tree__main` has no horizontal scroll either. Layout batch ("the builder's feat tree view", ~124).
   The smoke tests of M164 were written but never run: run the whole `feat-tree` batch and fix what fails.

### Phase 5: the builder's summary on the right (E)

Today: `.window-content` is a grid `14rem | 1fr`; the `rail` part holds the step list and, under it, the summary
sections (`{{#each summary}}` in `rail.hbs`: Agent, Health, Combat, Saves, Checks…).

1. New part `summary` in `AgentBuilder.PARTS`, between `step` and `footer`:
   `summary: { template: templatePath("apps/builder/summary.hbs"), scrollable: [""] }`. Move the `{{#each summary}}`
   block out of `rail.hbs` into `summary.hbs`, wrapped in `<aside class="spycraft-builder__aside" aria-label="{{summaryLabel}}">`.
   Add `summaryLabel` to `windowContext` (new key `spycraft.builder.summaryLabel`, "The agent so far").
2. Grep `module/apps/agent-builder/` and `AgentBuilder.js` for `parts:` — wherever a change re-renders `["rail", "step",
   "footer"]` or just `rail` to refresh the summary, add `summary`.
3. `styles/builder.css`:
   - `.window-content`: `grid-template-columns: 14rem minmax(0, 1fr) 16rem`; rail column 1, step column 2, summary
     column 3 (`overflow-y: auto`, its own left padding, pads its own foot), footer `1 / -1`.
   - The summary's rows use the wider column: keep `dt`/`dd` on one line, no truncation.
   - Narrow window: make `.window-content` a size container (or use a container query on the window) and under ~62rem
     drop to the two-column grid with the summary placed under the rail in column 1 (grid row 2, footer row 3), so
     nothing is lost when the window is dragged small.
   - Scroller rules from `CLAUDE.md`: the summary is now the right-most scroller, so the `edge` and `foot` audit checks
     apply to it instead of the step. Follow them (reach into the right padding keeping 3px; run to the foot above the
     footer).
4. `AgentBuilder.DEFAULT_OPTIONS.position.width`: 920 → 1180 (the step keeps about the width it had). Check
   `restore-open-sheets` and any smoke helper that sets the builder's size.
5. Smoke: `builder.smoke.js` — the summary `aside` is right of the step part and the rail holds only the steps; in
   level mode too. Layout batch ("the agent builder's steps") in both modes. Re-check Phase 4's fit at the new width.

### Phase 6: the book's class pictures in the builder (F)

The importer already saves a portrait per class (`savePortraits`, `ART_PACKS = ["classes"]`) and records its path as
`art` on the class's book-text entry. Nothing is committed; a world without an import keeps the icons.

1. `module/apps/agent-builder/class-art.js`: `classArt(cls)` → `Promise<string|null>`. Build the key as `bookKey`
   does: for a catalog entry use its `uuid` (`Compendium.<system>.classes.Item.<id>` → `classes.<id>`); for a draft item
   use `_stats.compendiumSource`. Read `(await bookText()).get(key)?.art`. Prefer exporting a small
   `bookKeyOf({ pack, id, source })` from `module/importer/book-text.js` over duplicating the regex.
2. `steps-concept-to-class.js`: in `classContext` (cards, ~149), `levelClassContext`'s `card` (~239) and
   `chosenClassContext` (~193) add `art: await classArt(...)`. Keep `img`.
3. Templates: `class-card.hbs` line 3, `class.hbs` line 9, `level-class.hbs` line 4:
   `<img src="{{#if art}}{{art}}{{else}}{{img}}{{/if}}" class="…{{#if art}} spycraft-builder__art{{/if}}" alt="">`.
4. `styles/builder.css`: a portrait is taller than wide (the importer keeps aspect 0.95–1.9). With art, a card's
   picture column is ~64px wide, `object-fit: cover; object-position: top`, a fixed aspect (3 / 4), a 1px rule border
   and the card's radius; the chosen class's header picture ~96px. Without art nothing changes (40px icon). No layout
   shift between cards with and without art in one list: size the column from a custom property set on the list when
   any card has art.
5. `BOOK_TEXT_HOOK`: an open builder re-renders its class step when the import finishes (add a listener in
   `AgentBuilder` that is removed on close; see how `#featTreeOff` is cleaned up).
6. Tests: unit-test the key building. Smoke (`builder.smoke.js`): stub the art by pointing a class's entry at an
   existing system image through a test seam (export a `setBookTextForTests`-style hook only if `book-text.js` has no
   seam already; check how `tests/foundry` exercises the importer) and expect the card's `img.src` to be it; with no
   import expect the icon. Layout batch on the class step with art.

### Phase 7: a dialog stays in front of the sheet that opened it (G)

1. `module/apps/window-owner.js`
   - `const children = new WeakMap()` (owner → `Set` of child apps).
   - `adopt(owner, child)`: no-op unless both are rendered framed `ApplicationV2`s and `owner !== child` and `owner` is
     not a descendant of `child`; adds the link; removes it when the child closes (wrap or listen for its `close`
     event) ; calls `child.bringToFront()`.
   - `ownerNow(app)`: `app ?? ui.activeWindow`, and only when that is a rendered `ApplicationV2` with a frame that is
     not minimized. This makes the ~50 `spycraftDialog` calls that pass no `app` work when the click came from a sheet.
   - `registerWindowOwners()` (called from init in `spycraft.js`): wrap `ApplicationV2.prototype.bringToFront` once —
     call the original, then for each live child of `this` call `child.bringToFront()` (children of children follow by
     recursion; guard against re-entry with a flag). `#onPointerDown` and `render({ force: true })` both go through the
     public `bringToFront`, so one wrap covers clicks and programmatic raises. Read `application.mjs` ~1516 first and
     confirm; if v14 calls a private path somewhere, fall back to a capture-phase `pointerdown` listener on `document`
     that raises the clicked app's children on the next microtask.
   - Keep the pure part (the descendant check, the raise order) testable without Foundry.
2. `module/dialogs.js`: each `spycraftDialog` method computes `const owner = ownerNow(app)` *before* opening and adds a
   `render` callback to the options that calls `adopt(owner, dialog)` and then the caller's own `render` if it passed
   one (check `dialog.mjs` for the callback's signature in v14: `render(event, dialog)`). Styling still uses the
   explicit `app` only.
3. Picker windows opened from a sheet adopt too: `GearPicker` (opened by the builder at `AgentBuilder.js` ~651 and
   `intel-phase/mission-gear-host.js` ~229), `GearPicksApp`, `RespecApp`, and the new-conflict dialog
   (`module/apps/conflict-start.js`). Call `adopt(opener, picker)` after their first render.
4. Not adopted (see Q4): the builder itself, item sheets opened from an agent sheet, the Catalog.
5. When the owner closes, its dialogs stay open (their promises must still resolve); only the link goes.
6. Smoke (`dialogs.smoke.js`): open an agent sheet, open one of its confirm dialogs, call `sheet.bringToFront()` and
   dispatch a `pointerdown` on the sheet: the dialog's `position.zIndex` stays greater than the sheet's. A dialog opened
   with no sheet active has no owner and behaves as before. Run `dialogs`, `agent`, `builder` batches (z-order changes
   can hide a button a test clicks).

### Phase 8: our own Create Actor window (H)

Actor types: `agent`, `npc`, `vehicle`, `organization`, `gmToolkit`.

1. `module/rules/create-actor.js` (pure): `actorOptions({ isGM, haveToolkit, canCreate })` → ordered rows
   `{ id, icon, label, hint }` (keys, not words): `agent`, `agentBlank`, `agentPremade`, `npc`, `vehicle`,
   `organization`, `gmToolkit` (only for a GC in a world with none: today's `offersGmToolkit()`). A player gets only
   `agent`. Test the table.
2. `module/apps/create-actor.js`
   - `openCreateActor({ folder, name })`: a player skips the chooser and goes straight to the agent flow. A GC gets a
     `spycraftDialog.wait` whose content is `templates/dialogs/create-actor.hbs`: a radio list, each row one `label`
     holding the radio, an icon, the name and a one-line hint (stonetop's content picker is the model for the look);
     first row pre-picked; OK button "Continue"; resolves to the id or null.
   - Flows, kept on the rows (one table, no second if-ladder):
     - `agent`: GC picks whose it is (second chooser: each non-GC user, plus "Mine"); then `AgentBuilder.openNew(user)`.
       With no players, skip the question.
     - `agentBlank`: `Actor.implementation.create({ type: "agent", name, folder })`, open the sheet.
     - `agentPremade`: open the Premade Agents compendium (`game.packs.get(packId("agents"))?.render(true)`).
     - `npc`, `vehicle`, `organization`: ask the name with `spycraftDialog.input` (default `Actor.defaultName({ type })`),
       create in `folder`, open the sheet. `organization`'s name field offers Phase 9's presets as a `<datalist>` once
       Phase 9 exists.
     - `gmToolkit`: `openGmToolkit()` from `module/actions/gm-toolkit.js` (it makes the world's one).
   - Every create passes `folder` and respects the sidebar's permissions; failures notify and return null.
3. `module/documents/actor.js` `createDialog` (~52): when `types` was not passed, `createOptions.pack` is unset,
   `createOptions.parent` is unset and `data.type` is unset → `return openCreateActor({ folder: data.folder ?? null,
   name: data.name ?? "" })` (dynamic import to avoid a cycle). Otherwise keep today's behaviour exactly (core's form in
   the system's look, toolkit filtered).
4. Grep `tests/` and `scripts/` for `createDialog` and for anything driving the sidebar's Create Actor form; update.
5. Strings: `spycraft.createActor.{title,continue,whose,mine,options.<id>.{label,hint}}`.
6. CSS for the option list (shared class, e.g. `.spycraft-option-list`, in `styles/spycraft.css`; Phase 9 can reuse
   it). Rows are tick rows: follow the Ticks rule.
7. Smoke (`dialogs.smoke.js`): `Actor.implementation.createDialog()` as GC shows our chooser with the expected rows
   (no toolkit row when the world has one); picking NPC and a name creates an `npc` in the given folder;
   `createDialog({}, {}, { types: ["npc"] })` and a compendium create still show core's form. Layout batch: add the
   chooser. `text-centring` skill on the rows.

### Phase 9: the GC's campaign setup popup (I)

1. Data: one new world setting `campaignSetup` in `module/settings.js` (`config: false`, `type: Object`, default
   `{ done: false, organization: "", campaign: "" }`, `onChange: () => Hooks.callAll(CAMPAIGN_HOOK)`). Existing settings
   the window also edits stay where they are: `startingLevel`, `initiativeMode`, and the season's year/qualities
   (`saveSeason` / `seasonCampaign` in `module/actions/campaign.js`).
2. `module/rules/campaign-setup.js` (pure):
   - `ORGANIZATION_PRESETS`: grouped suggestions as data, names only. Default content (see Q2): real intelligence
     services — MI6 (Secret Intelligence Service), MI5, CIA, NSA, FBI, DGSE, BND, Mossad, KGB, GRU, SVR, CSIS, ASIS,
     Interpol — plus a few generic invented ones written here ("The Agency", "The Bureau", "Section 9"-style names must
     be checked against Q2; start with plainly generic ones such as "The Agency", "The Bureau", "The Service",
     "Directorate S", "Special Projects Division"). **None from the Spycraft setting.** These are proper names, so
     they live in this file as data, not in `en.json`; the group captions are `en.json` keys.
   - `cleanSetup(input)` (trim, cap lengths), `agentDefaults(setup)` → `{ faction, campaign }`. Tests in `tests/rules/`.
3. `module/apps/CampaignSetupApp.js` extends `SingletonApp` (model: `CampaignQualitiesApp.js`), GC-only, `tag: "form"`,
   classes `["spycraft", "spycraft-campaign-setup"]`, about 560×auto. Fields:
   - Organization name: a text input with a `<datalist>` of every preset, and under it the presets as chips grouped by
     caption; clicking a chip fills the input (chips are buttons: field-height rule does not apply to them since they
     sit under the field, but centring does).
   - Campaign name (text).
   - Starting level (number, bounds from the setting) and Initiative (select from the setting's choices).
   - A button "Campaign qualities…" that opens `CampaignQualitiesApp.open()`.
   - Save writes `campaignSetup` with `done: true` plus the two settings; "Not now" closes and also sets `done: true`
     (it never nags twice; the Settings page reopens it).
4. Opening it:
   - `spycraft.js`: `registerMenu(SYSTEM_ID, "setupMenu", { type: CampaignSetupApp, restricted: true, … })` and add
     `"setupMenu"` first in the `table` group's `menus` in `module/rules/settings-tab.js`.
   - On `ready`, for the active GC only (`isSeedingGM()` from `module/macros.js`), when `!campaignSetup.done`: open it
     once. **Smoke worlds must not get it**: find how the sandbox world is prepared (`scripts/` smoke runner and
     `tests/foundry/helpers.js`; see how `welcomePosted` / the welcome card is handled in `tests/foundry/welcome.smoke.js`)
     and either pre-set `campaignSetup.done` there or skip auto-open when the harness's marker is present. Verify by
     running two unrelated batches before and after.
5. Using the names (blank fields only, never overwriting):
   - New agents: in `SpycraftActor._preCreate` (`module/documents/actor.js` ~78), for `type === "agent"` with
     `allegiance` faction and an empty `system.faction`, set it from the setup; same for an empty
     `system.details.campaign`. The builder's stand-in actor (`new Actor.implementation({ type: "agent" })` in
     `AgentBuilder`'s constructor) does not run `_preCreate`, so also seed the new draft in
     `module/apps/agent-builder/draft.js` (`loadDraft`, create mode, no saved draft).
   - Nothing else changes: an agent that belongs to an Organization actor still shows that instead
     (`templates/actor/agent/panels/profile.hbs` hides the text when `membership.id` is set).
6. Strings: `spycraft.campaignSetup.*` (title, intro, fields, hints, preset group captions, save, notNow, menu
   name/label/hint).
7. Smoke (`campaign-setup.smoke.js`, add its batch name wherever batches are listed — see `docs/testing.md`): open from
   the Settings page; click a preset chip → input filled; Save → setting written, `startingLevel` changed; a new agent
   made afterwards carries the organization and campaign names; an agent with its own faction text keeps it. Layout
   batch: add the window with chips drawn. `text-centring` skill on the chips at 1×/1.25×/1.5×.

## 4. Verification & acceptance

After **every** phase:

```sh
npm test
npm run lint
npm run build
npm run smoke -- --batch layout      # after any markup or CSS change; fix every finding
```

Plus the phase's own batches:

| Phase | Batches | Done when |
|---|---|---|
| 1 | `gm-toolkit` | No `testMacros` setting anywhere; a fresh world's GC has the "For Testing Purposes" folder with the macro; every `config: true` setting is on the Settings page (smoke asserts it). |
| 2 | `gm-toolkit`, `agent` | Typing filters rows and groups in place on both sheets; focus stays in the box; clearing restores; a redraw keeps the query. |
| 3 | `builder`, `agent` | Drive shows Ground/Air/Water captions with four indented ticks each in all three lists; toggling still saves. |
| 4 | `feat-tree` | No band or tree scrolls sideways at the default window size in any of the 13 trees; connectors meet their pills. |
| 5 | `builder`, `builder-review` | Summary is a right-hand column in create and level modes; rail holds only steps; collapses under the rail when narrow. |
| 6 | `builder` | With imported art the class cards and the chosen class show the portrait; without it, icons as before; nothing new is committed under `assets/`. |
| 7 | `dialogs`, `agent`, `builder` | A sheet's dialog and gear picker stay above the sheet after clicking the sheet; unrelated windows unaffected. |
| 8 | `dialogs` | Sidebar Create Actor opens our chooser; each row's flow works; `types`/compendium creates still use core's form. |
| 9 | `campaign-setup`, `gm-toolkit`, plus two unrelated batches | First GC login opens the popup once; presets fill the field; new agents inherit the names; no other smoke batch sees the popup. |

Also: `tests/legal/no-book-leaks.test.js` stays green untouched; `npm run a11y:report` after `npm run smoke -- --batch a11y`
shows no new findings for the new windows (labels on the search box, radio list and chips); run the `text-centring`
skill for Phases 2, 3, 8 and 9. Use `npm run smoke:all` once at the end; a failure that passes alone is a flake (check
the memory index's list before investigating).

## 5. Open questions (defaults chosen so work is not blocked)

- **Q1 — which other settings go?** Only `testMacros` is removed now. Proposed further cuts, for Alex to confirm
  before anything is done: (a) fold the 15 `mapReading*` ticks out of Foundry's settings window (`config: false`) so
  they live only on the Settings page's new "Map reading" group; (b) the same for the seven fight dials and
  `passOverUnable`, `npcHealth`; (c) merge the three per-browser sound ticks (`briefingSound`, `conflictSound`,
  `turnPanelSound`) into one "System sounds"; (d) drop `conflictAdvancesTime` and `animateOn` as rarely changed.
  Default: none of (a)–(d) until answered.
- **Q2 — fictional organizations in the presets.** Alex asked for names "from popular spy fiction like MI6". MI6 is a
  real service; names such as SPECTRE, IMF, U.N.C.L.E. or Kingsman are other owners' marks. Default: real services and
  generic invented names only. Confirm whether to add fictional ones.
- **Q3 — what the Organization name feeds.** Default: it fills a new Faction agent's `system.faction` text and the
  campaign name fills `system.details.campaign`. Should the popup also create (or rename) an Organization *actor* and
  make new agents its members? Should it also ask anything else (year, default allegiance)?
- **Q4 — which windows count as "modals".** Default: every `spycraftDialog` and the gear pickers / respec window stay
  above their opener. The builder, item sheets and the Catalog do not (pinning them would stop a player reading the
  sheet beside them). Confirm.
- **Q5 — "indent similar drives".** Read as: group the Drive skill's focuses under Ground / Air / Water with indented
  rows, in the builder and on both agent sheets. If Alex meant the vehicle lists (gear picker, vehicle sheet) instead,
  Phase 3 changes target.
- **Q6 — "agent settings tab".** Only the Classic agent sheet and the GC Toolkit have a Settings page; the Modern agent
  file (the default look) has none. Default: search on the shared page. Should the Modern file get a Settings tab too?
- **Q7 — Create Actor rows.** Default rows: Agent (builder), Blank agent, Premade agent, NPC, Vehicle, Organization,
  GC Toolkit (only when missing). NPC/Vehicle are blank sheets after a name prompt; say if they should open the
  Catalog or a worksheet instead.
- **Q8 — class pictures cover.** The importer finds portraits by page heuristics, so some classes (expert classes
  especially) may have none and keep their icon. Acceptable, or should the importer be extended?
- **Q9 — builder width.** The window's default grows from 920px to about 1180px to seat the summary on the right; on
  narrower screens it drops back under the step list. Confirm the size.
