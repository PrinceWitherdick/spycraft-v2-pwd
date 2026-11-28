# PLAN: the agent file's tabs as a ledger (design A)

**Status (2026-11-27): built, Phases 0–8, as M176–M182 (`docs/ROADMAP.md`).** The deliberate departures from this plan
are recorded in the roadmap's entries and §5's answers.

Written 2026-11-27 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (legal rules,
conventions, layout rules), then `docs/design/ops-style.md` (all of it) and `docs/testing.md`. Line numbers are hints
from 2026-11-27; grep for the named symbol. This file replaces the M167–M175 plan that was here (built; still in git
history at `1444ae26`).

## 1. Goal & constraints

Alex reviewed three designs for each tab of the Modern agent sheet ("the agent file", `ModernAgentSheet`) and chose
**design A, "Ledger", for every tab, in the current Paper blue colours.** Rebuild the content of six tabs to it:
Field (`main`), Abilities, Gear, Dossier, Career, Wealth.

**The reference is `docs/design/mockups/agent-file-tabs.html`.** Open it in a browser with
`?page=field&design=a` (pages: `field`, `abilities`, `gear`, `dossier`, `career`, `wealth`). The functions `fieldA`,
`abilitiesA`, `gearA`, `dossierA`, `careerA`, `wealthA` and the CSS above them are the layout to match. It is a
self-contained stand-in with its own CSS and invented data: copy its layout and proportions, not its class names,
colours or markup. Designs B and C in the same file are not being built. Where this plan and the mock-up differ,
this plan wins (the differences are deliberate and listed per tab).

What design A is, in one paragraph: everything is a one-line row on a hairline rule with numbers in aligned columns;
column captions appear once at the top of a list; there are no boxed uppercase buttons in the tabs. A tinted value
("roll pill") is always the thing pressed to roll. Each group has at most one filled button. Other actions are quiet
words or a `⋮` menu. A stance is a switch. Limited uses are dots.

### Hard rules

- **Do not change:** the rail (`modern/rail.hbs`, everything under "The rail", "The dice tray" and pins in
  `styles/agent-file.css`), the file card (`modern/header.hbs`), the Dossier's Profile card
  (`panels/profile.hbs`, `.spycraft-file-dossier__card`), the Notes tab, the tab rail, the window frame, the tabs'
  ids, order and icons (`ModernAgentSheet.TABS`). No tabs are merged.
- **No colour changes.** "Paper blue" is the paper file's existing token set in `styles/ops.css`. Add no token and
  change no token value. `styles/agent-file.css` names no raw colour (`tests/ops-style.test.js`); a soft tint is
  `var(--spycraft-ops-tint)`, `var(--spycraft-ops-tint-strong)` or
  `color-mix(in srgb, var(--spycraft-ops-…) 12%, transparent)`.
- **Both looks must work.** The same markup draws in the paper file and the green terminal (`agentFileTheme`
  setting). Every new rule uses tokens, so check each tab in both. Paper is the one Alex judged.
- **The Classic sheet must not change.** `templates/actor/agent/panels/*.hbs` and `parts/*.hbs` are shared with the
  Classic sheet's Back. Never edit their markup for this work. Where a tab needs different markup, write it in
  `templates/actor/agent/modern/` and stop including the shared panel there. Restyling a shared panel that stays
  (profile, membership, common items, carrying capacity, focuses, point buy, skill spending) is CSS in
  `styles/agent-file.css` only.
- **Nothing is lost.** Every field, tick, select, button and `data-action` a tab has today is still reachable after,
  in play or in edit mode as it is now, with the same `name` and `data-*` attributes (the form's submit and the
  sheet's handlers read them). Edit mode is not in the mock-up: §3 says where each edit control goes.
- **Every selector in `styles/agent-file.css` starts `.spycraft-agent-modern`** (tested). The file's rules are all
  under `.spycraft-agent-modern.spycraft-ops`.
- **Words sit in the middle** (`CLAUDE.md`, both the project's and Alex's global rules). A chip or pill is an
  `inline-block` with `text-box: trim-both cap alphabetic` and a 2px or larger corner radius (the layout audit only
  counts a rounded box as a chip). A button with an icon is a flex row whose words are a trimmed `span`. Rows are
  `align-items: center` with `gap`. A control beside a text field is the field's height
  (`--spycraft-list-tools-height`). A boxed button in a heading sits 2px or more above the rule. Do not raise an
  audit limit; fix the finding.
- **Body text is never under 0.75rem**; contrast 4.5:1 on white and on the panel (the guide's rule).
- **Strings:** every new word is a `spycraft.*` key in `languages/en.json` (new ones under
  `spycraft.agent.file.*`). Say "GC", never "GM". Reuse an existing key where one says the same thing.
- **Conventions:** tabs, double quotes, LF; `SYSTEM_ID`/`templatePath()` only from `module/system-id.js`; dialogs
  through `spycraftDialog`; rules code in `module/rules/` is pure and has a test in `tests/rules/`.
- **Other sessions may be editing this tree** (uncommitted builder work is in it now: `module/apps/AgentBuilder.js`,
  `styles/builder.css`, `templates/apps/builder/*`, `tests/foundry/builder.smoke.js`, and shared files
  `languages/en.json`, `styles/spycraft.css`, `tests/foundry/layout.smoke.js`). Leave their changes alone, re-read a
  shared file just before editing it, and never revert a hunk you did not write. Smoke runs take the lock folder
  `Z:\tmp\spycraft-smoke-lock`; if it exists, another run is going, so wait.
- **Do not commit or push** unless Alex asks. Do not ask to commit before starting either.
- Ignore `module/sheets/*.bak`.

### Non-goals

Designs B and C; a palette change; tab merges; the Classic sheet; the NPC, vehicle and organization sheets; the
builder; any rules change; M154 ("off hold"); collapsing the warnings block (see Q1: the mock-up draws it as one
line, but Alex has not asked for it, so leave `{{> spycraft-warnings}}` as it is unless he says yes).

## 2. Architecture & file map

### Files to modify

| File | What changes |
|---|---|
| `styles/agent-file.css` | New "Ledger pieces" section (Phase 1); each tab's section rewritten in its phase; rules for retired markup deleted in the same phase. |
| `templates/actor/agent/modern/main.hbs` | Field tab (Phase 2). |
| `templates/actor/agent/modern/weapon-card.hbs` | A weapon as a ledger row (Phase 2). Still the `spycraft-file-weapon` partial, still used for vehicle weapons on Gear. |
| `templates/actor/agent/modern/action-button.hbs` | The control for one action: a switch for a stance, a quiet button otherwise (Phase 1). Still the `spycraft-file-action` partial. |
| `templates/actor/agent/modern/abilities.hbs` | Abilities tab (Phase 3). |
| `templates/actor/agent/modern/gear.hbs` | Gear tab (Phase 4). |
| `templates/actor/agent/modern/dossier.hbs` | Dossier tab below the Profile (Phase 5). |
| `templates/actor/agent/modern/career.hbs` | Career tab, with its own markup instead of the shared classes and levels panels (Phase 6). |
| `templates/actor/agent/modern/wealth.hbs` | Wealth tab, own markup (Phase 7). |
| `module/sheets/ModernAgentSheet.js` | Context additions and view state listed below. No change to `AgentSheet.js` unless a value is not exposed (then add it to the base context without changing what Classic reads). |
| `languages/en.json` | New keys. |
| `tests/foundry/agent.smoke.js` | Update the agent-file tests whose markup changes (list in §4). |
| `tests/foundry/layout.smoke.js` | Keep the three agent-file sweeps green and their "measured" floors honest; add what is new (§4). |
| `tests/foundry/gear.smoke.js` | Only if a selector it uses changes (`details.spycraft-file-fold`, `.spycraft-armor-line[data-item-id]`: this plan keeps both). |
| `tests/templates.test.js` | Remove `"wealth.hbs"` from `AGENT_FILE_RESTYLED_ONLY` once Phase 7 rewrites it, so the keyboard rules cover it. |
| `tests/ops-style.test.js` | `SHEET_PIECES`: add the new pieces; remove one only if its class is truly gone from the CSS. |
| `docs/design/ops-style.md` | "Type" gets the tabs' sentence-case exception; "On a sheet" table gets the new pieces and loses retired ones; "The other tabs" paragraph rewritten. |
| `docs/design/architecture.md`, `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md` | Phase 8. |

### New files

| File | What |
|---|---|
| `templates/actor/agent/modern/roll-value.hbs` (partial `spycraft-file-roll`) | Optional. The roll pill, if it is drawn in three or more templates; register it beside the other `spycraft-file-*` partials in `module/sheets/actor-sheets.js` (the partial map near line 30–90). |
| `module/rules/gear-ledger.js` + `tests/rules/gear-ledger.test.js` | Pure helpers for the Gear tab: which filter a row falls under, and the load bar's zones (below). |

### Token map (mock-up variable → real token)

| Mock-up | Token |
|---|---|
| `--accent` | `--spycraft-ops-phosphor` |
| `--accent-soft` | `--spycraft-ops-tint-strong` |
| `--accent-softer` (row hover) | `--spycraft-ops-tint` |
| `--on-accent` | `--spycraft-ops-on-bright` |
| `--line` (hairline) | `--spycraft-ops-edge-dim` |
| `--line-strong` (head rule) | `--spycraft-ops-edge` |
| `--panel`, `--raised` | `--spycraft-ops-panel`, `--spycraft-ops-panel-raised` |
| `--text`, `--dim` | `--spycraft-ops-text`, `--spycraft-ops-dim` |
| numbers | `--spycraft-ops-value`, `--spycraft-ops-font-readout` (the body font on paper) |
| `--warn`, `--bad`, `--good` | `--spycraft-ops-amber`, `--spycraft-ops-alert`, `--spycraft-ops-green` |
| `--warn-soft` etc. | `color-mix(in srgb, <token> 12%, transparent)` |

### The ledger pieces (Phase 1 defines them; later phases only use them)

All scoped to the tabs: `.spycraft-agent-modern.spycraft-ops .spycraft-tab …`, so the rail keeps its uppercase
plate buttons.

| Class | What it is | Notes |
|---|---|---|
| `spycraft-file-roll` | The roll pill: a `button` holding a value, tinted (`tint-strong` fill, phosphor words, bold, tabular figures), filled phosphor with `on-bright` words on hover and focus. `inline-block`, trimmed, radius 4–5px, min-width about 2.4rem, at least 24px tall. `:disabled` dims and shows no hover. `--bad` variant in the alert colour (an untrained attack). A small caption inside it (`spycraft-file-roll__cap`, e.g. `STR`) is 0.75rem, tracked. | The one shape that means "press to roll". Never used for something that does not roll. |
| `spycraft-file-button` | A tab button, sentence case, 28px, radius 5px, words in a trimmed `span`, optional icon. Ranks: `--primary` (phosphor fill, `on-bright` words; one per group at most), `--quiet` (tint-strong fill, phosphor words), `--ghost` (no fill, phosphor words, tint fill on hover and focus). | Restyle, do not rename, shared markup that already draws a button in a tab: `.spycraft-tab .spycraft-button`, `.spycraft-tab .spycraft-ops__button`, `.spycraft-row-actions button`, `.spycraft-wealth-actions button` take the quiet rank; `.spycraft-levels__up .spycraft-button` the primary. Remove `text-transform: uppercase` and the tracking from them in the tabs. |
| `spycraft-file-switch` | A stance's on/off: a `button` with `aria-pressed`, drawn as a 30×16px track with a thumb; phosphor track when pressed. Keep `aria-pressed` (handlers, pins and tests read it); do not change it to `role="switch"`. | Its accessible name is the stance's label (`aria-label`). At least 24px of press height: pad the button, not the track. |
| `spycraft-file-uses` | Uses left as dots: an inline row of 8px circles, filled for each left. `role="img"` with `aria-label` "n of m left". Above 6, draw `n/m` as text instead. | From an action button's `left` and `max` (`module/rules/action-groups.js`, `ruleButtons`); when they are not finite, draw the existing `uses` text. |
| `spycraft-file-chip` | A small state chip (`In hand`, `Worn`, `No source`, a subplot's state): reuse `spycraft-ops__chip` and its `--good`, `--bad`, `--amber`, `--muted` states if they already read this way on paper; add a class only if they do not. | No new colours. |
| `spycraft-file-seg` | A segmented choice (Trained / All): a row of `button`s with `aria-pressed`, in one bordered box the height of the search field beside it. The pressed one is a raised plate (void fill, `edge` ring). | Replaces the amber pressed chips in `spycraft-list-tools`. Keep `data-skill-filter`. The layout audit's `field` check measures it against the search field. |
| `spycraft-ledger` | A list drawn as a table with CSS grid: a caption line once (`spycraft-list__head`), rows whose cells line up by `subgrid`. Numbers right-aligned in `tabular-nums`; the name left, bold; a row hover in `tint`. Row min-height 36px. A sub-line under a row (`spycraft-list__more`) is dim, 0.8125rem. | Built on the existing `spycraft-list`, `spycraft-list__row`, `__name`, `__cell`, `__head`, `__more` classes: extend them, do not replace them. Use a real `<table class="spycraft-file-table">` only where the data is a true table and nothing drags or pins (Career levels, picks, wealth, carrying capacity). |
| `spycraft-file-band` | A bordered, raised bar across a tab's top holding a few facts and controls (Gear's checks and load; Career's summary). Radius 6–8px, `panel-raised` fill, `edge-dim` border. | |
| `spycraft-file-fact` | A small tracked caption over a bold value, used inside a band. | Reuse `spycraft-ops__tile` parts if they fit without the box. |
| `spycraft-file-cols` | Two columns that become one when the tab is narrow. | Use the same container query the Field tab uses now (`@container spycraft-agent-file (width < 900px)`, near the foot of `agent-file.css`); read how `.spycraft-field` collapses and do the same. |

Section heads stay as they are (`spycraft-file-head`: tracked phosphor capitals over a rule, a dim end).

### Context additions (`ModernAgentSheet`)

- `#fieldContext`: each skill row gains `bonuses: [{ abbr, total }]`, one per key attribute, from
  `actor.system.skills[key].bonuses` (`{ attribute, total }`), `abbr` from `spycraft.attributesAbbr.<attribute>`,
  `total` signed as `row.bonus` is. Add `actionRows`: `actionGroups` flattened to one entry per button with
  `source` (the group's `label`) on it; the same button objects, so `#pinsContext` still marks them. Keep `actions`
  and `actionGroups` until nothing reads them.
- `#gearTabContext`: add `rows` (the unified gear list), `counts` (`{ mission, owned, all }`), `filter`, `load.zones`
  and `load.marker`, `pickRows` and `emptyPicks`. Details in Phase 4.
- `#abilitiesContext`: add `flatFeats` (every feat once, in the present tree order, each with `treeLabel`), and
  `hasAction` on every row (`buttons.length > 0`).
- New `career` context: `{ level, classLine, xp, nextXp, xpShare, levelUp }` (Phase 6).
- New `wealthRows` context (Phase 7).
- View state, as `#skillFilter` and `#skillSearch` are kept now (private fields, re-applied in `_onRender`, never a
  redraw): `#gearFilter` (`"mission" | "owned" | "all" | null`), `#abilityFilter` (`"all" | "actions"`).

## 3. Step-by-step tasks

Build in order. Each phase ends green on its checks in §4 before the next starts.

### Phase 0: baseline

1. Read the docs named at the top. Open the mock-up's six design A pages.
2. Run `npm test`, `npm run lint`, and (lock free) `npm run smoke -- --batch agent,layout,gear`. Note any failure
   that exists before you start; it is not yours, but say so in the final report.
3. Take "before" pictures of the six tabs in play and edit mode, paper look, with a temporary
   `tests/foundry/zz-*.smoke.js` batch that calls `globalThis.smokeShot(name, clip)` (the runner writes to
   `<out>/ui-audit`; `--out .smoke/<dir>`). Build the agent as the layout batch's three agent-file tests do
   (`premadeAgent()`, a weapon, armor worn, a car with a gun on it, feats with a stance, Witty and Playboy, a
   Subplot, a contact with a person). Delete the `zz-*` batch after each use: the full suite would run it.

### Phase 1: the ledger pieces

Targets: `styles/agent-file.css`, `modern/action-button.hbs`, optional `modern/roll-value.hbs`,
`docs/design/ops-style.md`, `tests/ops-style.test.js`.

1. Add a "Ledger pieces" section to `agent-file.css` after "Lists", defining every class in the table above. Remove
   uppercase and tracking from buttons inside `.spycraft-tab` (not the rail, not `.spycraft-file-top`).
2. Rewrite `action-button.hbs`. A stance (`action === "featStance"`):
   `<button class="spycraft-file-switch" data-action data-ref aria-pressed aria-label="{{label}}" …>`. Anything
   else: the uses dots when `left`/`max` are finite, then
   `<button class="spycraft-file-button spycraft-file-button--ghost" data-action data-ref …>` whose words are the
   action's `label`; `disabled` as now. Keep `data-tooltip`, `data-action`, `data-ref` and the `spycraft-active`
   class exactly as they are. The rail's pins do not use this partial; leave them.
3. Add the new pieces to `SHEET_PIECES` and to the guide's "On a sheet" table. In the guide's "Type" section add:
   in the agent file's tabs, buttons are sentence case at weight 600; the rail and other ops surfaces keep capitals.
4. Run the `text-centring` skill's audit on a tab that now shows the pieces, at 1×, 1.25× and 1.5×.

### Phase 2: Field tab

Target: `modern/main.hbs`, `modern/weapon-card.hbs`, `#fieldContext`, the "Field tab", "Weapon cards", "Actions and
armor" and "Filter bar" sections of the CSS.

Layout: the attribute strip across the top; under it two columns (`spycraft-file-cols`, about 1.25fr / 1fr): left
Attacks, Actions, Armor worn; right Skills. One column when narrow, as now.

1. **Attributes.** One bordered strip of six equal cells; each cell is one line: the abbreviation small, the
   modifier bold and large, the score dim. Keep `ul.spycraft-file-attrs`, the `spycraft-ops__tile` class and its
   three part classes, `data-attribute` and the tooltip (smoke tests read them); change only how they are laid out
   (a row, no per-tile box, hairlines between cells). The `--temp` state keeps its colour. The point buy partial
   stays under the strip (edit mode).
2. **Attacks.** Section head "Attacks" (`spycraft.loadout.groups.weapon` stays the label unless Alex prefers
   "Attacks"; reuse the existing key). A `spycraft-ledger` with one caption line: Weapon, Attack, Damage,
   Err / Thr, Range (the existing `spycraft.agent.file.weaponStats.*` keys). Keep
   `ol.spycraft-list.spycraft-weapons` and `li.spycraft-weapon-card` with its `data-item-id`, `draggable`,
   `data-pin-*` attributes; the columns come from subgrid, not a `<table>`, so drag, pins and the smoke selectors
   survive. Per weapon:
   - Line 1: the name (`button.spycraft-weapon-card__name`, `data-action="editItem"`, no longer cut to "…": the name
     column takes the spare width and wraps to a second line before it truncates), the mount, the draw/holster/drop
     buttons as bare icon buttons (`{{> spycraft-ready-buttons}}` when `ready`), the pin toggle; then the **attack
     as a roll pill**: `button.spycraft-roll.spycraft-file-roll[data-action="rollAttack"]` showing `{{attack}}`,
     `disabled` unless `rollable`, tooltip and `aria-label` from `attackHint` (localized) or `spycraft.attack.roll`,
     plus the name, as `templates/actor/attack-button.hbs` does. Do not include that shared partial here any more
     (the Classic sheet keeps it), and keep the class `spycraft-roll` on the pill. For an explosive (`attackHint`
     set) show its icon (`attackIcon`) in the pill before the value. Untrained: the `--bad` variant and the existing
     tooltip. Then Damage, Err/Thr, Range as plain right-aligned cells.
   - Line 2, only with `ammo` or qualities: `ammo.code · ammo.special`, the pips, the shots field
     (`{{> spycraft-shots}}`), the reloads label, an "In hand" chip when `ready.drawn`, the quality tags, and at the
     line's end a ghost button "Reload" with the rotate icon (`data-action="reloadWeapon"`, key
     `spycraft.ammo.reload`), owners only.
   - Unarmed is the last row, same columns, its attack a roll pill with `field.unarmed.action` and `total`; empty
     cells show "—".
   - The Base attacks fold stays under the list, unchanged in behaviour (`data-keep-open="baseAttacks"`).
3. **Actions.** One `ul.spycraft-list` of `field.actionRows`, no group heads. Each
   `li.spycraft-file-actions__item.spycraft-list__row`: the action's label (bold), the source as a dim note, then
   `{{> spycraft-file-action}}` (switch, or dots and a ghost button), then `{{> spycraft-file-pin name=label}}`.
   The ghost button's words: `spycraft.agent.file.use` ("Use"); when disabled because no use is left,
   `spycraft.agent.file.spent` ("Spent"). The tooltip stays the one `#fieldContext` builds. Delete the
   `spycraft-file-action-groups` / `-group` markup and CSS.
4. **Armor worn.** A `spycraft-list`; each row keeps `class="spycraft-armor-line"` and `data-item-id` (gear.smoke
   reads it): the name button (`editItem`), then its facts as one dim note "DR 2/4 · Defense −3 · ACP −2" with the
   values bold. Tooltip as now.
5. **Skills.** Head as now (the edit-only points line at its end). `spycraft-list-tools`: the search field and a
   `spycraft-file-seg` of Trained and All (`data-skill-filter`, `aria-pressed`; `#bindSkillFilter` needs no change
   if the attributes stay). Rows, keeping `li.spycraft-list__row[data-skill-row]`, `data-ranked`, `data-search`,
   `data-pinned`, the pin attributes and `draggable`:
   - the class-skill mark; then **one button** that is the row's target
     (`button.spycraft-list__name[data-action="rollSkill"][data-skill]`, a flex row filling the line) holding: the
     label, a spacer, the focus count as dim words, the lone attribute's abbreviation when there is one key
     attribute, and one `span.spycraft-file-roll` per entry of `bonuses` (with its `__cap` caption only when there
     are two). The pills are spans inside the button, styled as roll pills and lit when the button is hovered or
     focused: one control, one tab stop, one roll dialog (the check picked in the dialog decides the attribute;
     `rollSkillCheck` has no per-attribute entry). `bonusTooltip` goes on the button.
   - then the pin toggle (where it sits now), then edit mode's three cells (ranks, the misc field, the cap) exactly
     as now.
   - the focuses fold under a focus skill's row stays.
   - Knowledge is the first row, the same shape.
   The caption line keeps its edit-only captions and "Bonus".
6. Update `#pinsContext` only if a field it reads was renamed (it reads `row.bonus`; keep `bonus`).

### Phase 3: Abilities tab

Target: `modern/abilities.hbs`, `#abilitiesContext`, `#bindAbilitySearch`, the "Abilities tab" CSS section.

Layout: tools on top (the search, then a `spycraft-file-seg` "All / With an action"); under it two columns: left
Class abilities, then Talent and Specialty; right Feats, then Weapon proficiencies. One column when narrow.

1. **Rows.** Every ability, feat and origin is one line: a chevron at the left when the row opens, the name, then
   at the right its action control (`{{> spycraft-file-action}}` per button, on the line, not under it), then its
   dim note. The existing fold mechanics stay: a class ability is `details.spycraft-ability` whose summary is the
   line; a feat keeps the overlay (`spycraft-feat__over` line over an empty summary) because its line holds
   buttons. Put a feat's action controls on that overlay line. Delete the `spycraft-file-row-actions` bar.
2. **Class abilities.** Keep one `spycraft-file-group` per class with its subhead and the open-all toggle
   (`toggleClassAbilities` reads the list after the heading). Note at the right: the "gained at" levels.
3. **Feats.** One flat list from `flatFeats`; the tree is the row's dim right-hand note, not a subhead. Keep
   `data-item-id`, `data-search`, the unmet and unchosen icons, the hold label, edit mode's Edit and Delete, the
   head's "taken of allowed" and edit-only Add, the origin-feats hint. `data-search` still holds the name and tree.
4. **Talent and Specialty.** Two rows (not side by side): name button, the type as the note, its action controls on
   the line; what it grants and its reminders always shown under it as `spycraft-list__more`. Edit mode's drop
   hints and origin notes as now.
5. **Proficiencies.** Unchanged: pills in play (`spycraft-file-pills`), ticks in edit mode (`spycraft-file-ticks`).
6. **"With an action" filter.** Rows carry `data-has-action`. `#bindAbilitySearch`'s `apply` also hides a row
   without one while `#abilityFilter === "actions"`; a group or section left with no shown rows hides as it does for
   a search; the proficiencies section hides under that filter. Keys: `spycraft.agent.file.all` (exists) and
   `spycraft.agent.file.withAction`.

### Phase 4: Gear tab

Target: `modern/gear.hbs`, `#gearTabContext`, `#bindGearMenu`, `#bindGearLines`/`#fitGearLines`,
`module/rules/gear-ledger.js`, the "Gear tab" and "Folds" CSS sections.

Layout: a band on top (the two checks and the load); under it two columns (about 1.7fr / 1fr): left the Gear list
and, when there are any, Vehicle weapons; right Picks by category, then "More" (folds). One column when narrow.

1. **The band** (keep the class `spycraft-file-gear__top`): "Request check" and a roll pill
   (`data-action="requestCheck"`, the bonus, `disabled` unless `editable`, `aria-label` as now); "Gear check"
   likewise; then the load: a caption "Load · <load>", the weight at the right, a bar in three zones (light, medium,
   heavy) with a marker at the weight, and the three limits under it. `role="meter"` with `aria-valuenow/min/max`
   and the existing tooltip. Zones and marker from `gear-ledger.js`:
   `loadZones({ light, medium, heavy }, weight)` → `{ zones: [{ key, to, share }], marker }`, marker clamped to 0–1
   of the heavy limit (past it, pinned at 1 and the bar's end in the alert colour). The limits are
   `actor.system.loadout.carrying.capacity`. Test it.
2. **The Gear list.** Head "Gear", its end `gear.totalLine` (bad when `gear.picks.over`). Tools: a
   `spycraft-file-seg` "On this mission n / Owned n / All n" (`data-gear-filter`), and at the right, in edit mode
   only, a quiet button "Add gear" (`data-gear-add`) that opens a `ContextMenu` of the gear kinds
   (`gear.groups[].type` and `label`), each creating an item of that type as `createItem` does (follow
   `#bindGearMenu`; bind once in `_onFirstRender`).
   - `kit.rows`: every row of `gear.groups[].items` once, in group order, each merged with its mission row from
     `gear.missionGear` when there is one (`category`, `unassigned`, `delayed`, `ready`), plus `kind` (the group's
     label), `weight` (the figure `deriveLoadout` sums for that item; find it in the loadout rules and reuse the
     same expression, do not invent one; "—" when it has none), `sourceLabel` (from `pickSourceOptions()`), and
     `scope` from `gear-ledger.js`: `gearScope(row)` → `"mission"` when the row is in `missionGear`, else
     `"owned"`. `counts` from those. Test `gearScope`.
   - Default filter: `#gearFilter ?? (counts.mission ? "mission" : "all")`. A `#bindGearFilter` like
     `#bindSkillFilter`: sets `hidden` on rows by `data-scope`, never a redraw.
   - Caption line: Item, Cal, From, Lb. Each `li.spycraft-file-row.spycraft-file-gear-row` keeps `data-item-id`,
     `data-source`, `data-inventory` (so the `⋮` menu's Delete shows for every row that is in the inventory, which
     is all of them now) and the unmet/unassigned classes. Line: the name button (`editItem`), `×quantity`, the
     "details later" note, chips "In hand" (`ready.drawn`) and "Worn" (`worn`, play only), the draw/holster
     buttons, then Cal (the readout, over-Caliber state and tooltip as now), From (a chip with the source's label;
     an alert chip "No source" when unassigned), Lb, and the `⋮` menu button (play). Edit mode: the worn and carried
     ticks, the source `select` in place of the From chip, Delete.
   - The sub-line (`spycraft-file-gear-row__info`): `info` and the quality tags as now. For armor that is worn, use
     the fuller facts (DR, resistances, Defense, ACP, Speed, Notice DC) from `context.armor`; for a vehicle, its
     record columns (`vehicles[].columns` and `band` with `vehicleHeads` for labels) joined with " · ". The
     separate Armor table and Vehicles table are removed.
   - Keep the "one line when there's room" behaviour (`#fitGearLines`, and the layout batch's test "the agent
     file's gear rows take one line when there's room"): update its selectors to the new row (the controls it
     measures against are now the Cal cell), and keep the test passing. If the new columns leave no room at 920px,
     the details stay under the row; the test asserts the wide case, so check what width it uses before changing it.
   - The hint for unassigned gear stays under the list. No picture in a row (the mock-up has none).
3. **Vehicle weapons.** When `field.vehicleWeapons.length`: a section under the Gear list with the Field tab's
   Attacks ledger (same partial, `spycraft-weapons--vehicle`). These must stay rollable.
4. **Picks by category** (right column, not folded). Head, its end "n over" in the alert colour when
   `gear.picks.over`. A `spycraft-file-table`: Category, Class (with the `+charisma` note), Spent, Held (the reserve
   field `system.gear.reserve.picks.<key>`). In play, draw only the categories with a class pick, a spent pick or a
   held pick (`kit.pickRows`), then one dim row "n categories with no picks" (`kit.emptyPicks`). In edit mode draw
   every category: render all rows and hide the empty ones with `.spycraft-play-only`-style CSS so every field is in
   the form in both modes. Under it the caliber and class-picks line and `gear.intelOver` as hints.
5. **More** (right column): a list of `details.spycraft-file-fold` rows, each summary one ledger line (chevron, name,
   dim count at the right), `data-keep-open` kept: `gear:common` (Common items, `kit.commonLine`; the shared
   common-items panel inside), `gear:reserve` (Reserve, `gear.reserveLine`; its three number fields as ledger rows
   with inline fields, the standing-pick button quiet), `gear:picks` (new summary "Team pick and trades": the
   Signature Kit button, the team pick `select`, the trades fields and their hints, written here with the same
   `name`s as `panels/gear-picks.hbs`; that shared panel is no longer included on this tab, so no field is in the
   form twice), `gear:possessions` (Possessions), `gear:capacity` (Carrying capacity, the shared panel). The
   `gear:inventory` fold is gone: the Gear list replaces it.
6. `gear.smoke.js`'s `sheetOn` opens every `details.spycraft-file-fold` on the Gear tab; that still works. Run the
   whole `gear` batch: it reads rows on this tab.

### Phase 5: Dossier tab

Target: `modern/dossier.hbs`, the "Dossier tab" CSS section (rules after the profile card's).

Layout: the Profile card (untouched); two columns: Subplots left, Contacts right; then Organization across the
foot. One column when narrow.

1. **Subplots.** Rows as now (`li.spycraft-file-row.spycraft-file-subplot`, `ol.spycraft-subplots`): the name
   button, the tags (`{{> spycraft-subplot-tags}}`; restyle `.spycraft-tag` in the tabs as the small chip, the
   pressed/on state in the accent tint; they are buttons for the GC and must stay so), the roll as a roll pill
   holding its icon (`data-action="rollSubplot"`, tooltip and `aria-label` `rollLabel`), the Completed tick and its
   words in one label, edit mode's Delete. Under the line, dim: the kind, then the summary. Head end and the
   edit-only Add as now.
2. **Contacts.** Rows as now: the name button, "grade · circle" as the note, the status in the alert colour, Delete
   in edit mode. Each person under it on a line: the grade dim, the label, and
   `{{> spycraft-contact-actions}}` at the end; style `.spycraft-row-actions button` as the ghost rank, the
   "withdrawn" words dim.
3. **Organization.** Move `{{> spycraft-membership}}` below the two columns. CSS only: its heading is a section
   head; its line reads as one ledger row (the value, or the `select` and the leader tick in edit mode); its `dl` of
   lines as a dim sub-list.
4. Empty sections are still not drawn in play (`spycraft-file-section--empty`).

### Phase 6: Career tab

Target: `modern/career.hbs` (own markup; stop including `spycraft-agent-classes` and `spycraft-agent-levels`),
a `career` context, CSS.

1. **The band:** facts "Career Level" (`system.careerLevel`) and "Class" (`header.classLine` or the no-class
   words); an XP bar ("XP to Level n", `xp / next`, a `spycraft-ops__meter`-like bar from
   `share(system.xp, next)`; find the number behind `header.nextXp` in `AgentSheet`'s header context and expose it
   to the Modern sheet without changing what Classic reads; at the top level, or when there is no next figure, draw
   no bar); and **Level up** as the band's one primary button: the existing `levelUp` context inside the
   `spycraft-levels__up` wrapper that carries the hint (a disabled button shows no tooltip). No `levelUp`: no button.
2. **Career levels:** a `spycraft-file-table` with the class `spycraft-levels` kept (tests read it), the same
   columns and the same controls as `panels/levels.hbs`, copied with their `name`s, hidden inputs and actions
   (`rollVitality`, `loseLevel`): Level, Class, Roll, Vitality, Skill points, Attribute +1, and the undo cell.
   Left-align Class; right-align numbers. Do not add the mock-up's "Gained" column or its "next level" row (Q3).
   The layout batch has two tests on this table ("Career Levels values sit in their columns' middles", "table rows
   are no bigger than the Career Levels'"): keep both passing.
3. **Classes:** a `spycraft-list`; per class the picture (28px), the name button (`editItem`), the dim line
   "tier · Level n · Core: x" (struck through with its tooltip when the core is lost), the unmet-requirements
   warning, and in edit mode Gain a level (only while `gainLevel`; quiet rank, or primary when there is no Level up
   button on the tab) and Delete. With no class, the drop hint.
4. The edit-only focuses block stays last.
5. `agent.smoke.js` tests at "takes a first Career Level from the Career tab", "offers one way to gain a level" and
   "takes a class's Career Levels away with it" drive this tab: keep their selectors or update them.

### Phase 7: Wealth tab

Target: `modern/wealth.hbs` (own markup), a `wealthRows` context, CSS, `tests/templates.test.js`.

1. **Head:** "Wealth", its end the summary words of `parts/wealth-summary.hbs` (total, unspent, liquidated; bad when
   unspent is negative). Do not include that partial (its two icon buttons move to the actions row below).
2. **The table** (`spycraft-file-table`): Spent on, Rank, What it buys. One row per `wealthStats` entry; Rank is the
   existing number field (`system.wealth.<key>`, 1–10) as an inline ledger field, centred. No − / + steppers (the
   mock-up's are not being built: they would need new handlers for no gain). What it buys:
   - Lifestyle: home, personal vehicle, Appearance modifier (the values `lifestyle-facts.hbs` and the Appearance
     tile show now). When `system.wealth.alternatives`, a fold under the row holding the rest of
     `{{> spycraft-lifestyle-facts}}` (its edit-mode selects included).
   - Spending cash: "$x each mission" and "$y on hand" bold (the on-hand tooltip kept).
   - Possessions: `gear.possessions` (bad when `gear.possessionsOver`).
   - Edit mode: a last row "Liquidated" with its field and tooltip.
3. **Actions row** under the table, owners only: Move wealth (quiet), then ghost buttons with words: Sell, the
   standing pick (`standingPickLabel`), Cash ledger (`openCashLedger`), Liquidate (`liquidateWealth`). Same
   `data-action`s and tooltips as today.
4. **Possessions:** head with the picks at its end; a `spycraft-list` of `possessionItems`: picture (28px), name
   button, draw/holster buttons, "Caliber n" dim. The placeholder when empty. No per-row Sell (`sellAsset` opens its
   own picker).
5. Remove `"wealth.hbs"` from `AGENT_FILE_RESTYLED_ONLY` and fix what the keyboard rules then flag.
6. Delete the now-unused tile-field and pair CSS if nothing else uses it (the Reserve's tiles went in Phase 4).

### Phase 8: clean-up and docs

1. Delete every CSS rule in `agent-file.css` whose class no template draws any more (grep each class across
   `templates/` and `module/` first). Keep `SHEET_PIECES`, the guide's table and the CSS in step.
2. `docs/design/ops-style.md`: rewrite the "On a sheet" bullet list and table rows that changed (weapon rows,
   actions, armor line, gear row, folds, the new pieces) and "The other tabs" paragraph (which shared panels each
   tab still draws). `docs/design/architecture.md`: the agent file's section, if it describes the tabs.
3. `docs/ROADMAP.md`: add the work as the next free milestone numbers after M175 (one per phase 1–7 is fine),
   marked built; update the top "M0–M…" range and the matching line in `CLAUDE.md`'s first section and "Where
   things are". `CHANGELOG.md`: a line under the unreleased section.
4. `docs/design/mockups/agent-file-tabs.html` stays as the record of the choice; add a comment at its top that
   design A was built, with the date. `docs/design/mockups/agent-file.html` (M148's) is now out of date for the
   Field tab: say so in its top comment rather than rebuilding it, and check `npm run mockup` still passes (it links
   the real CSS; fix any finding the changed CSS causes there).
5. Take "after" pictures of the six tabs, play and edit, in both looks, and look at each one against the mock-up.

## 4. Verification & acceptance

After **every** phase:

```sh
npm test                 # includes tests/ops-style.test.js and tests/templates.test.js
npm run lint
npm run smoke -- --batch layout
npm run smoke -- --batch agent
```

plus `npm run smoke -- --batch gear` after Phases 2 and 4, and `npm run mockup` after Phases 1, 2 and 8. A solo
batch failure is a regression unless it failed in Phase 0's baseline. Re-run a timeout once alone with `--grep`
before calling it a flake.

Per phase, also:

- **Text centring.** Run the `text-centring` skill's audit on the changed tab at 1×, 1.25× and 1.5× (the layout
  batch measures at 1× only). Zero findings. Prove the new chips, pills and buttons were measured (the audit skips
  two-line text and square-cornered boxes without saying so: count them).
- **Layout batch coverage.** The three sweeps in `tests/foundry/layout.smoke.js` ("rail, card and Field tab",
  "Abilities tab", "Gear, Dossier, Wealth, Career and Notes tabs") run both looks × 920px and 720px × play and
  edit. Keep their content rich enough that every new row kind is drawn (an action with uses, a stance, a worn
  armor, a vehicle with a weapon, an unassigned item, an over-spent pick category, a Subplot, a contact with a
  person), and keep or raise the "pieces measured" floors; never lower one to pass.
- **Smoke tests to update** in `tests/foundry/agent.smoke.js` (by name): "lays the Field tab and the rail out
  plainly…" (attribute strip, weapon rows, the attack pill, the skills' roll button), "gathers every stance and
  action into the Field tab's Actions" (no groups now; assert each action once, its source words, the merged
  Witty/Playboy action's summed uses, the switch's `aria-pressed`), "pins a skill, a weapon and a stance…" (must
  pass without loosening), "lists the class abilities, feats, origin and proficiencies on the Abilities tab, each
  once" (flat feats; add the action filter), "lists the vehicles and their weapons apart from the agent's own, on
  the Gear tab" (vehicles are gear rows; weapons their own section), "lays out the Gear tab…" (band, filter, picks,
  folds, the `⋮` menu), the Wealth tests ("liquidates Wealth points…", "works out Wealth from the classes…") and the
  three Career tests. Change an assertion only to follow the new markup; keep what it proves.
- **New assertions:** the gear filter hides and shows rows without a redraw and survives one; the abilities action
  filter likewise; every category's reserve field is in the form in play and edit mode; a weapon's attack pill is
  disabled exactly when the old button was.
- **Unit tests:** `tests/rules/gear-ledger.test.js` for `gearScope` and `loadZones` (below light, on each limit,
  past heavy, a zero capacity).

**Done when:** all four commands pass; both looks, play and edit, at 920px and 720px, read as the mock-up's design A
for all six tabs; the rail, file card, Profile card and Notes tab are pixel-for-pixel what they were (compare the
Phase 0 pictures); no control was lost (walk each tab's Phase 0 edit-mode picture and find every field, tick and
button in the new one); no raw colour and no new token; the Classic agent sheet's Front and Back are unchanged
(`npm run smoke -- --batch classic-sheet`).

Final report to Alex: what was built per tab, the deliberate differences from the mock-up (no rank steppers, no
"Gained" column, no pictures in gear rows, one roll button per skill, per-class subheads kept), test results with
any failure's output, and anything skipped.

## 5. Open questions

**Alex answered on 2026-11-27, and these override the defaults below and anything in §1–§3:**

- Q1: **collapse the warnings** to one line ("n things to fix") that opens to the full list, on every tab of the
  agent file. The Classic sheet keeps its block; do it in the Modern sheet's markup or CSS only.
- Q2: **each pill rolls its own attribute.** On a skill with two key attributes, each pill is its own button that
  opens the roll dialog set to that attribute. `rollSkillCheck` must honour the attribute it is given. A skill with
  one key attribute keeps one button.
- Q5: the sub-line only (the default).
- Q6: the heading is **"Attacks"** (a new key, `spycraft.agent.file.attacks`).
- Q3, Q4, Q7: the defaults.

Defaults are chosen so work is not blocked; raise them with Alex in the final report, or before starting if he is
there.

1. **Collapsed warnings.** The mock-up draws the red warnings block as one line ("5 things to fix") on every tab;
   Alex has not said yes or no. Default: leave the block as it is.
2. **Skills with two key attributes.** The mock-up shows two pills (`STR +3`, `DEX +5`). Both open the same roll
   dialog, where the check chosen sets the attribute, so the plan draws them inside one button. Should each pill
   instead start the dialog on its own attribute? That needs a change in `rollSkillCheck` (it only honours
   `attribute` for an untyped check). Default: one button.
3. **Career's "Gained" column and "next level" row.** The mock-up lists what each level gave and previews the next.
   Neither is in the sheet's data today. Default: leave both out.
4. **Wealth rank steppers and per-item Sell.** Drawn in the mock-up; the plan keeps the number field and the one
   Sell button. Default: as planned.
5. **Vehicles on the Gear tab.** The full vehicle table (seven columns) becomes a dim sub-line on each vehicle's
   row, with the full record one click away in the item. If that loses too much at the table, keep the table as a
   fold under "More". Default: sub-line.
6. **"Attacks" or "Weapons"** as the Field section's heading (the mock-up says Attacks; the sheet says Weapons).
   Default: keep the existing words.
7. **Gear rows' pictures.** The mock-up has none; today's rows have a small one. Default: none.
