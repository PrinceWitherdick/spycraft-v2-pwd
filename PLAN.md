# The NPC file: the Modern NPC/Animal sheet rebuilt after the agent file (M203–M207)

Alex's request (2026-12-02): "We need to create a modern form of the NPC/Animal sheets. Use the modern Agent sheet as
inspiration. I really like it right now."

Written from the code on `develop` at `cd37ff82` plus an uncommitted tree (other work; leave it alone, don't revert or
commit it). No Foundry ran while planning, so nothing here was seen drawn. Line numbers are hints: grep for the name.

Read before starting: `CLAUDE.md`, `docs/LEGAL.md`, `docs/testing.md`, `docs/design/ops-style.md` ("On a sheet", "The
paper file"), `docs/design/classic-style.md` (layout rules, "Hover hints"), `docs/plans/m148-m154-agent-file.md` (§4, §5,
§7, §10: the agent file's decisions, which this plan follows). Milestone numbers M203–M207 are free in
`docs/ROADMAP.md` today; if another session has taken them, use the next free ones and say so.

## 1. Goal and constraints

### Goal

One new sheet for the `npc` actor type (standard NPCs, special NPCs and animals), in the agent file's look and layout:
the ops look in the paper and terminal themes, a rail down the left with what the GC needs every round, a file card
over the open tab, and tabs drawn as a ledger. It replaces today's Modern NPC sheet (`NpcSheet`: plain header tiles and
tables). The Classic NPC sheet (the book's record sheet) is untouched.

**Modern is the default for NPCs and for agents** (Alex, 2026-12-02): a new world opens the NPC file and the agent
file. Classic stays one choice away for both: core's Configure Sheet (per actor, or the world's default), and for
agents the `agentSheet` client setting as now. M207.0 makes the switch, last, once the NPC file is whole.

### Hard rules

1. **Classic is untouched, apart from no longer being the default.** `ClassicNpcSheet`, `templates/actor/npc/classic/record.hbs` and Classic's use of
   `npc/combat.hbs`, `npc/build.hbs`, `npc/disposition.hbs` and `actor/combat.hbs` draw exactly what they draw now. If
   a shared template must change, add a parameter that leaves Classic's output the same, and run the `npc` and
   `classic-sheet` batches.
2. **The agent file must not change in look or behaviour.** Step M203.1 renames its CSS scope; prove it a no-op (§4).
3. **No new stored data.** No schema change to `module/data-models/npc.js`. View state (filter, search, open folds)
   lives on the sheet instance.
4. **Keep every hook the suite and the actions use:** every `data-action` name in `NpcSheet.DEFAULT_OPTIONS.actions`,
   `actorSheetActions` and `combatActions`; every field `name`; `data-item-id`, `data-index`, `data-agent-id`,
   `data-quality`, `data-ref`, `data-save`, `data-skill`, `data-condition`, `data-entries`, `data-new-quality`,
   `data-loyalty`, `data-disposition`; tab ids `combat`, `build`, `disposition`, `notes`.
5. **A field is named once in the form** (`expectNamesOnce`): a value shown in two places is a field in one and text
   in the other.
6. **Edit mode redraws** (`EDIT_MODE_REDRAWS` stays `true`, as `NpcSheet` has it): templates test `editMode`. This
   differs from the agent file, which hides by CSS. Don't use `.spycraft-edit-only`/`.spycraft-play-only` on this sheet.
7. **Every colour is an ops token** (`styles/ops.css`); the new stylesheet names none (`tests/ops-style.test.js`). No
   text a player reads under 0.75rem. Readouts (rolled or tracked numbers) in the terminal type at 1rem or more.
8. **Legal:** every new label, stamp and kind line is our own words in `languages/en.json`. Nothing from the book's
   text or page design. No setting names. Test fixtures are invented.
9. **Code conventions:** `SYSTEM_ID`/`templatePath()` from `module/system-id.js`; tabs, double quotes, LF; CSS classes
   `spycraft-`; keys `spycraft.*` in `languages/en.json`, added with Edit by hand (2-space, LF, no BOM; never rewrite
   the file through JSON); "GC", never "GM", in strings and docs.
10. **Layout rules in `CLAUDE.md` apply to every new row, chip and button:** words centred on their capitals, a chip
    that trims its text is `inline-block`, rows use `gap` and `align-items: center`, a field and its buttons one
    height, scrollers reach the foot and never scroll sideways, fields never touch, no rule hangs over a heading, hover
    hints on the title's words only (a `span`), never on a row, `li`, `tr`, list, fold or a label holding a field.
11. **Sheet removals get a new route:** the old Modern sheet's Skills tab goes; its skills and Knowledge roll move to
    the Field tab. Nothing else the old Modern sheet could do is lost.
12. **Don't commit, push or tag** unless Alex asks. Don't ask to commit before starting.

### Non-goals

- Pins on the rail (needs `system.pins` on the NPC model; see Open Questions).
- The vehicle and organization sheets (their Classic sheets stay their defaults), or the rules.
- A client setting for the NPC sheet like the agents' `agentSheet`. The GC opens NPCs; Configure Sheet is enough.
- Redrawing the Stat block and Disposition tabs as bespoke ledgers. They keep the shared templates, restyled (M206).
- A static mock-up page. The look is settled (the agent file's); pictures come from the real sheet (§4.3).

### Edge cases the sheet must handle

- **Standard NPC:** no vitality or wounds. Health is the Damage save bonus, damage this scene (`system.sceneDamage`)
  and Tough (`system.tough`, `system.toughUsed`) when it has any.
- **Special NPC:** vitality and wounds as meters, temporary vitality as the second slice (`system.vitality.temp`).
- **Animal** (`system.animal`): no Knowledge row; trainer and riders; commands; legs and carrying loads.
- A group, a crowd, a commander with a squad, a promoted NPC, a villain, a partner animal, a construct
  (`system.constructCondition`), a camouflaged, clumsy or alternate-identity NPC: everything `#playContext` returns
  today is drawn somewhere on the Field tab.
- A new, empty NPC opens unlocked (`_startsUnlocked`), on a sheet that still reads sensibly with nothing on it.
- An observer (not owner): rolls disabled, live fields disabled, `copyStatBlock` and `viewItem` still work
  (`LOOK_ONLY`).
- No weapons, no qualities, no skilled skills: no empty section heads in play mode.
- Window at 720px wide: the rail becomes a strip over the card (the agent file's `@container` rule under 760px).

## 2. Architecture and file map

### Class structure (mirrors `AgentSheet` / `ModernAgentSheet` / `ClassicAgentSheet`)

| Class | File | Role after this plan |
|---|---|---|
| `NpcSheet` | `module/sheets/NpcSheet.js` | Base, **no longer registered**. Keeps its context, actions, `_processFormData`, drops, and the exports `npcQualityLines`, `npcStatBlock` (imported by `module/actions/intel.js` and `tests/foundry/npc.smoke.js`). Loses `PARTS` and `TABS`. |
| `ClassicNpcSheet` | `module/sheets/ClassicNpcSheet.js` | Unchanged. Still `extends NpcSheet`. No longer `makeDefault` after M207.0. |
| `ModernNpcSheet` | `module/sheets/ModernNpcSheet.js` (new) | `extends NpcSheet`. The NPC file. Registered for `npc` with label `spycraft.agent.sheets.modern`; `makeDefault` after M207.0. |

An NPC whose `flags.core.sheetClass` names the old `<id>.NpcSheet` falls back to the default (the NPC file, once
M207.0 is in). Nothing is released, so no migration; say so in the ROADMAP entry.

### New files

| Path | What |
|---|---|
| `module/sheets/ModernNpcSheet.js` | The sheet: options, `PARTS`, `TABS`, theme, `file` and `field` context, filter and search binding, keep-open folds, `#markTab`. |
| `module/sheets/file-parts.js` | What both files share: `markUses(button, { own })` (moved out of `ModernAgentSheet.js` with its `USE_DOTS`), and `keepDetailsOpen(element, store)` (the `details[data-keep-open]` loop lifted from `AgentSheet._onRender`, taking the sheet's `Map`). |
| `templates/actor/npc/modern/rail.hbs` | The rail. |
| `templates/actor/npc/modern/header.hbs` | The file card and warnings. |
| `templates/actor/npc/modern/field.hbs` | The Field tab (`data-tab="combat"`). |
| `templates/actor/npc/modern/weapon-row.hbs` | One weapon as a ledger row; partial `spycraft-npc-file-weapon`. |
| `styles/npc-file.css` | The NPC file's own rules, every selector starting `.spycraft-npc-modern`. |

### Modified files

| Path | Change |
|---|---|
| `styles/agent-file.css` | Scope renamed: every `.spycraft-agent-modern` becomes `.spycraft-file-sheet` (M203.1). Header comment updated. |
| `module/sheets/ModernAgentSheet.js` | `classes` gains `"spycraft-file-sheet"` (keeps `spycraft-agent-modern`, which `agent-sheet.css`, `spycraft.css`, tests and mock-ups read). Imports `markUses` from `file-parts.js`. |
| `module/sheets/AgentSheet.js` | Its keep-open loop calls `keepDetailsOpen(this.element, this.#openDetails)`. Behaviour identical. |
| `module/sheets/NpcSheet.js` | Remove `static PARTS`, `static TABS`; update the class comment. Nothing else. |
| `module/sheets/actor-sheets.js` | `PARTIALS`: add `spycraft-npc-file-weapon`; remove `spycraft-health-stats` if M207.1 deletes its template. |
| `spycraft.js` (~line 335–348) | Register `ModernNpcSheet` in place of `NpcSheet`; import it. M207.0: `makeDefault` moves from the Classic agent and NPC sheets to the Modern ones. |
| `module/sheets/agent-sheet-style.js` | M207.0: `worldDefaultSheet`'s fallback becomes `ModernAgentSheet`; the header comment. |
| `tests/foundry/harness.js` (~line 358) | M207.0: the suite pins NPCs to Classic for its run, as it pins agents to Modern. |
| `module/rules/settings-tab.js` (~line 111) | `agentFileTheme` no longer `offWhen: ["classic"]` under `agentSheet`: it now also themes the NPC file. |
| `system.json` | `styles/npc-file.css` directly after `styles/agent-file.css`. |
| `languages/en.json` | New keys (§2 "Strings"); `spycraft.npc.tabs` replaced by `spycraft.npc.fileTabs`; `settings.agentFileTheme` name and hint reworded to cover both files. |
| `docs/design/mockups/agent-file.html`, `agent-file-tabs.html` | Add `spycraft-file-sheet` to the window element's classes so `npm run mockup` still draws them. |
| `tests/ops-style.test.js` | The scope regex (line ~187) becomes `/^\.spycraft-file-sheet(?![\w-])/`; `OPS` gains `styles/npc-file.css`; a new case: every selector in `npc-file.css` starts `.spycraft-npc-modern`. |
| `tests/templates.test.js` | `NpcSheetTabs` becomes the file's tabs under `npc.fileTabs`; the Agent-file controls rule set also takes `actor/npc/modern/`; the title-bar menu test's list (line ~682) gains `ModernNpcSheet.js`. |
| `tests/foundry/helpers.js` | `MODERN_SHEETS.npc = "ModernNpcSheet"`; `expectClassicDefault` reads the Classic name from a new `CLASSIC_SHEETS` map (`npc: "ClassicNpcSheet"`, etc.) instead of `` `Classic${modern}` ``. |
| `tests/foundry/npc.smoke.js`, `layout.smoke.js`, `a11y.smoke.js` | §3, each milestone's Test. |
| `docs/ROADMAP.md`, `docs/design/architecture.md`, `docs/design/ops-style.md`, `CHANGELOG.md`, `CLAUDE.md` | M207.2. |

### Deleted (M207.1, each only after a grep shows no other user)

`templates/actor/npc/header.hbs`, `templates/actor/npc/skills.hbs`, `templates/actor/health-stats.hbs`. Their CSS
(`spycraft-header`, `spycraft-stat`) is shared; leave it.

### The window

```
classes: ["spycraft-npc-modern", "spycraft-file-sheet", "spycraft-ops"]   // merged onto NpcSheet's
position: { width: 900, height: 800 }
```

`NpcSheet`'s inherited classes stay: `spycraft`, `spycraft-actor-window`, `spycraft-rail-sheet`, `spycraft-npc`.
`spycraft-rail-sheet` (`styles/combat.css:288–330`) sets `.window-content` to a flex column at lower specificity than
the file's grid (`.spycraft-file-sheet.spycraft-ops > .window-content`); check the grid wins and nothing from the rail
sheet's rules shows through (padding, the tab's `padding`/`gap`). If one does, override it in `npc-file.css`; drop the
class in `_initializeApplicationOptions` only if overriding gets long.

Copy from `ModernAgentSheet` (lines 177–203), same order:
- `_initializeApplicationOptions`: strip `themed`, `ALL_THEME_CLASSES` and any `theme-*` from `options.classes`.
- `_renderFrame`: `applyAgentFileTheme(frame)`.
- `applyFileTheme()`: the method name `agent-file-theme.js`'s `onChange` looks for, so a theme change turns open NPC
  files with no further wiring.
- `_onFirstRender`: `bootOps(this.element, ".spycraft-ops__panel, .spycraft-tab.active .spycraft-panel")`, then
  `decodeText` on the card's name.
- `_onRender`: `applyOpsMotion(this.element)`, `#markTab`, `keepDetailsOpen`, the skill filter binding.
- `changeTab`: `#markTab(tab)` toggles `spycraft-file--field` on the window when the tab is `combat`, so the card
  shrinks to a line on the other tabs (the agent file's CSS does the rest).

```js
static PARTS = {
	rail: { template: templatePath("actor/npc/modern/rail.hbs") },
	header: { template: templatePath("actor/npc/modern/header.hbs") },
	tabs: { template: templatePath("actor/tab-rail.hbs") },
	combat: { template: templatePath("actor/npc/modern/field.hbs"), scrollable: [""] },
	build: { template: templatePath("actor/npc/build.hbs"), scrollable: [""] },
	disposition: { template: templatePath("actor/npc/disposition.hbs"), scrollable: [""] },
	notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
};
static TABS = { primary: { initial: "combat", labelPrefix: "spycraft.npc.fileTabs", tabs: [
	{ id: "combat", icon: "fa-solid fa-crosshairs" }, { id: "build", icon: "fa-solid fa-sliders" },
	{ id: "disposition", icon: "fa-solid fa-handshake" }, { id: "notes", icon: "fa-solid fa-book-open" } ] } };
```

### Context added by `ModernNpcSheet._prepareContext` (on top of `NpcSheet`'s, which stays as is)

```js
file: {
	kind,            // t(`spycraft.npc.file.kind.${system.category}`)
	stamp,           // fileStamp({ dead: actor.statuses.has("dead"), wounds: system.special ? system.wounds.value : 1 })
	                 //   -> t(`spycraft.agent.file.stamp.${key}`) or ""  (module/rules/file-stamp.js)
	motivation, appearance,          // system.motivation / system.appearance, text only (the fields are on Disposition)
	warnings,        // context.header.warnings (strings)
	warningsLine,    // one = spycraft.agent.file.thingToFix, more = spycraft.agent.file.thingsToFix {count}
	meters: {
		health,      // special: vitality (green, extra = temp) and wounds (amber, alert under half), as ModernAgentSheet#fileContext
		             // standard: one thin amber meter, name "system.sceneDamage", delta "min0",
		             //   meter = meterShare(system.health.value, system.health.max)
		tracks       // subdual and stress, as the agent's `track()` helper, from context.combat.subdual / .stress
	},
	tiles,           // [{ label, value, sub?, tooltip? }]: Defense, Initiative, Speed (sub: ft.), DR when system.dr;
	                 //   standard: Damage save (signed system.damageSaveTotal) and Tough "used/total" when system.tough
	saves,           // context.combat.saves + short: t(`spycraft.agent.file.savesShort.${key}`)
	gcDie,           // `d${system.gcDie}`
	dice,            // context.play.dice (the GC's heal, boost, improvised, drain and recover buttons)
	anyInjury        // context.combat.injuries.length > 0
},
field: {
	facts,           // the rest of #combatStats as [{ label, value, tooltip? }]: Melee, Ranged, Size, Flight, Resistances,
	                 //   Susceptible, Fear DC, Training DC. Not Defense, Initiative, Speed, DR, Damage save, Tough, GC die.
	attributes,      // context.attributes when any is off its start (shiftsOf), else []
	tools,           // sheetTool("turnPanel") when combat.fighting, sheetTool("rest") when combat.rests, then the play
	                 //   buttons whose action is promote, cheatFate or spendReputation
	weapons,         // context.combat.weapons, each + damage, errorThreat, range (item.system), weaponType
	                 //   (weaponTypeKey, module/rules/weapons.js), rollHint: t(attackHint)
	unarmed,         // context.combat.unarmed
	actions,         // the other play buttons (presence, captivate, command, stopGuard, swarm, feral, and ruleButtons'
	                 //   featStance / featAction / featMove), each through markUses(button)
	qualities,       // context.reminders ([{ label, hint }]) + key, for the fold's keep-open key
	skills,          // context.skills, each + bonuses: system.skills[key].bonuses -> [{ attribute, abbr, total: signed }],
	                 //   twoBonuses, lone, search (lower-cased label)
	knowledge,       // null for an animal; else { total: context.knowledge, search }
	skillFilter,     // "skilled" | "all" (instance state, default "all"); skillSearch (instance state)
}
```

`#combatStats` is private to `NpcSheet`; the file reads `context.combatStats` and splits it. To split without matching
on labels, add a `key` to each stat in `NpcSheet.#combatStats` (`stat(key, label, value, tooltip)`); Classic's template
ignores it. That is the only change to `NpcSheet`'s context.

### Strings (new, `languages/en.json`; our own words)

- `spycraft.npc.fileTabs`: `combat` "Field", `build` "Stat block", `disposition` "Disposition", `notes` "Notes".
- `spycraft.npc.file.kind`: `standard` "NPC file", `special` "Special NPC file", `animal` "Animal file".
- `spycraft.npc.file`: `status` (the rail's aria-label), `gcDice` "GC's dice", `facts` (the band's aria-label),
  `attacks`, `actions`, `inPlay`, `qualities`, `skills`, `skilled` "Skilled", `all` "All", `findSkill`,
  `noSkillsMatch`, `xpReward` "XP reward".
- Reuse, don't duplicate: `spycraft.agent.file.{stamp.*, savesShort.*, meterHint, feet, use, spent, usesLeft,
  thingToFix, thingsToFix, weaponStats.*, shotsWord, inHand}`, `spycraft.npc.*`, `spycraft.combat.*`.
- Remove `spycraft.npc.tabs` once nothing reads it (the Classic sheet uses `spycraft.npc.classicTabs`).

## 3. Implementation tasks

Build in order. After every step: `npm test` and `npm run lint`. After every milestone: §4.

---

### M203: The shared scope, the class split and the frame

**203.1 Rename the agent file's CSS scope.** (Depends on nothing.)
- `styles/agent-file.css`: replace every `.spycraft-agent-modern` with `.spycraft-file-sheet` (about 516; all are at
  a selector's start, some inside `:is(...)` lists, so replace the token, not the line). Specificity is unchanged.
  Leave the container name `spycraft-agent-file`.
- `ModernAgentSheet.DEFAULT_OPTIONS.classes`: `["spycraft-agent-modern", "spycraft-file-sheet", "spycraft-ops"]`.
- Mock-ups: add the class to the window element in both `docs/design/mockups/agent-file*.html`.
- `tests/ops-style.test.js`: the regex; the test's name ("scoped to the file sheets").
- `docs/design/ops-style.md` "On a sheet" and `architecture.md:124`: the scope's new name.
- **Prove the no-op:** before the rename, in a sandbox, snapshot the agent file's DOM and computed styles on a Level 10
  premade, each tab, both themes (the "DOM + style snapshot" technique: copy `scripts/smoke.js` to `.smoke/` with a
  hook; see `docs/testing.md`). After the rename, snapshot again and diff. The only difference allowed is the added
  class. Then `npm run mockup` and compare the PNGs in `.smoke/mockups/` with ones taken before.

**203.2 `module/sheets/file-parts.js`.** (Depends on nothing.)
- Move `USE_DOTS` and `markUses` out of `ModernAgentSheet.js` unchanged; import them back there.
- `keepDetailsOpen(element, store)`: the first loop of `AgentSheet._onRender` (lines ~1323–1334), with `store` the
  `Map`. `AgentSheet` calls it with `this.#openDetails`.
- Test: `npm run smoke -- --batch agent` (the keep-open and action-uses tests live there).

**203.3 Split the NPC classes.** (Depends on 203.2.)
- Create `ModernNpcSheet` with the window options, theme methods, `PARTS` and `TABS` from §2. For this step only,
  point `rail`, `header` and `combat` at placeholder templates that render the base context's existing pieces
  (`{{> spycraft-warnings}}`, `{{> spycraft-combat}}`) so the sheet opens; M204–M205 replace them.
- Remove `PARTS` and `TABS` from `NpcSheet`. Check `ClassicNpcSheet` still declares all of its own (it does).
- `spycraft.js`: register `ModernNpcSheet` where `NpcSheet` was.
- `tests/foundry/helpers.js`, `tests/templates.test.js` (tabs list, menu-test file list): as in §2.
- `languages/en.json`: `spycraft.npc.fileTabs`.
- `grep -rn "NpcSheet\b" module tests scripts wiki docs/testing.md` and fix every reader of the old registered name
  (`npc.smoke.js:549` expects `"NpcSheet"`; `npc.smoke.js:293` opens the Modern `skills` tab, which moves to `combat`).

**203.4 The stylesheet and the theme setting.**
- `styles/npc-file.css` with a header comment in `agent-file.css`'s style, and for now only the window rule
  (`.spycraft-npc-modern.spycraft-ops.application { container: spycraft-agent-file / inline-size; }` is inherited from
  the shared scope already; add only what differs). Add to `system.json` and to `OPS` in `tests/ops-style.test.js`,
  with the scope test.
- `module/rules/settings-tab.js`: drop `under`/`offWhen` from `agentFileTheme` (read the file's tests in
  `tests/rules/` first and update them). Reword `spycraft.settings.agentFileTheme.{name,hint}` to name both files.
- Test (`npc.smoke.js`, new): an NPC put on Modern opens `ModernNpcSheet`; the window carries
  `spycraft-npc-modern spycraft-file-sheet spycraft-ops themed` and the paper classes; switching `agentFileTheme`
  turns the open sheet to `theme-dark` without a redraw; `data-ops-motion` is set; the tab rail has the four tabs.

**Base rules the agent file gets from `.spycraft-agent` that this window lacks.** `styles/agent-sheet.css` and
`agent-sheet-sections.css` scope about 300 rules to `.spycraft-agent`, which the NPC window doesn't carry. After 203.4,
open both files side by side and compare the computed styles of the shared pieces the NPC file will use: the tab rail
(`.spycraft-agent nav.spycraft-tab-rail`, `agent-sheet.css:144`), the open tab's scroll box, `.spycraft-header__img`,
`.spycraft-warnings`, `.spycraft-conditions`, `.spycraft-injuries`, inputs in the rail. For each difference, add the
rule to `npc-file.css` under `.spycraft-npc-modern`; don't widen `.spycraft-agent` selectors.

---

### M204: The file card and the rail

**204.1 `templates/actor/npc/modern/header.hbs`.** Lift the agent's `modern/header.hbs` structure
(`spycraft-file-top` > `header.spycraft-file-card`):
- photo: `img.spycraft-header__img`, `data-action="editImage" data-edit="img" role="button" tabindex="0"` with the
  `spycraft.sheet.editPortrait` label when `editMode`;
- `p.spycraft-file-card__kind`: `file.kind`;
- the name: `{{#if editMode}}<input class="spycraft-header__name" name="name" …>{{else}}<h2
  class="spycraft-file-card__code">{{actor.name}}</h2>{{/if}}` (`setEditMode` in the smoke helpers waits on
  `input[name='name']` appearing and going);
- `p.spycraft-file-card__meta spycraft-header__type`: `header.typeLine` · a `span` with `header.levelHint` around
  `header.levelLine` · "XP reward" with `header.xpHint` on its words, then `system.xp.total` bold;
- when set, and not `editMode`: motivation and appearance as two typed lines (`spycraft-file-card__name` style). The
  card's CSS hides everything but the photo and big line off the Field tab; check these two lines go with it;
- `file.stamp` as `span.spycraft-ops__stamp.spycraft-file-card__stamp`;
- warnings under the card: `details.spycraft-file-warnings[data-keep-open="warnings"]`, summary = the triangle,
  `file.warningsLine`, the first warning; opened, `ul.spycraft-warnings` with `aria-label` from
  `spycraft.npc.warnings.title`. None drawn with no warnings.

**204.2 `templates/actor/npc/modern/rail.hbs`.** `aside.spycraft-ops__panel.spycraft-file-rail`, sections in this order,
each `section.spycraft-file-section` with an `aria-label`:
1. Health: `{{#each file.meters.health}}{{> spycraft-file-meter}}{{/each}}`, then
   `div.spycraft-file-rail__tracks` with `file.meters.tracks`. The meter partial reads `@root.editable` and takes
   `+5`/`-7` (`data-delta`); `NpcSheet._processFormData` already runs `typedDeltaFormData` and `healthFormData`.
2. Tiles: `div.spycraft-file-rail__tiles` of `div.spycraft-ops__tile` (label, value, optional `__tile-sub`) from
   `file.tiles`. A tile's tooltip goes on its label's `span`.
3. Saves: `h2.spycraft-file-head`, `div.spycraft-file-rail__saves`, each a `button.spycraft-ops__tile`
   `data-action="rollSave" data-save="{{key}}"` with `aria-label="{{label}} {{total}}"`.
4. GC's dice (only when `file.dice.length`): head "GC's dice" with `file.gcDie` in `spycraft-file-head__end`; the
   buttons in `div.spycraft-dice-tray__spend`, each `button.spycraft-ops__button` with its icon, label, `data-action`
   and hint. There is no pool or count field: an NPC spends the GC's pool.
5. Conditions: head, `{{> spycraft-conditions noHint=true picker=true}}`. `bindConditionSearch` (called by
   `NpcSheet._onRender`) returns early with no search box; check the rounds box the picker window offers still works.
6. Injuries, only when `file.anyInjury` or `combat.exposure.length`: `{{> spycraft-injuries}}`. An NPC's attribute
   damage has no other home on this sheet, so don't pass `noAttributeDamage`.

Nothing in the rail is `{{#if editMode}}`: it's all live in play.

**204.3 Styles.** Everything above reuses the shared scope's rules. Add to `npc-file.css` only what a standard NPC's
rail needs (the scene-damage meter, a two-tile row) and anything 203.4's comparison turned up. Check the rail doesn't
scroll at 800px tall for the Hitman with three conditions.

**Test (M204).** `npc.smoke.js`: on the Hitman (special), `-7` typed in the vitality meter takes 7 off and
`aria-valuenow` follows; the stamp reads Critical at 0 wounds and Deceased with the `dead` status; on the Thug
(standard), the rail has `[name='system.sceneDamage']` and no vitality field, and `+3` adds 3; a save tile opens the
save dialog; a condition picked from the rail shows on it; as a non-owner the fields are disabled. `expectNamesOnce`
locked and unlocked. Layout batch: §4.2.

---

### M205: The Field tab

`templates/actor/npc/modern/field.hbs`: `section.tab.spycraft-tab {{tabs.combat.cssClass}}` `data-tab="combat"
data-group="primary"`. Lift class names and structure from the agent's `modern/main.hbs`; no pin attributes
(`data-pin-*`, `draggable`) anywhere.

**205.1 Top of the tab.**
- `field.facts` as `div.spycraft-file-band` of `spycraft-file-fact` (caption over value). Not drawn when empty.
- `field.attributes` (only when shifted) as `ul.spycraft-file-attrs`: abbreviation, `mod` big, `value` small; tooltip
  on the tile names the talent shift when there is one. Display only: the fields are on the Stat block tab.

**205.2 Left column** (`div.spycraft-field` > `div.spycraft-field__column`):
- Tools: `div.spycraft-file-tools[role=group]`, `field.tools` as `button.spycraft-ops__button`; not drawn when empty.
- Attacks: `section.spycraft-file-section`, `h2.spycraft-file-head` (the target hint on a `span` round its words),
  `ol.spycraft-list.spycraft-weapons` with the caption line (`spycraft.agent.file.weaponStats.*`), then
  `{{#each field.weapons}}{{> spycraft-npc-file-weapon}}{{/each}}`, then the Unarmed row (`data-action="rollAttack"`,
  no `data-item-id`, disabled unless `combat.owner`).
- `weapon-row.hbs`: `li.spycraft-weapon-card[data-item-id]`: the name (`button[data-action="viewItem"]`, the hint on
  its inner `span.spycraft-list__name-text`); the attack as `button.spycraft-roll.spycraft-file-roll`
  (`--bad` when `untrained`; `disabled` unless `rollable`; `aria-label="{{rollHint}}: {{name}} {{attack}}"`); damage;
  error/threat; range or "—". Under it one dim line (`spycraft-weapon-card__ammo`): `weaponType`, the NPC's shots
  (`shots`, a label from `shotsLabel`, with the `spycraft.ammo.npcShotsHint` hint on its words; only when the
  `npcAmmo` setting tracks them), the quality tags (`{{> spycraft-quality-tags}}`), the In hand chip when
  `ready.drawn`, `{{> spycraft-ready-buttons}}` in `span.spycraft-weapon-card__tools`, and a ghost Reload
  (`data-action="reloadWeapon"`) when `shots`. Compare with the agent's `weapon-card.hbs` line by line; the agent's
  `ammo` object and `{{> spycraft-shots}}` field don't exist for an NPC, so don't include the partial.
- Special actions (when `field.actions.length`): `ul.spycraft-list.spycraft-file-actions`, each
  `li.spycraft-file-row.spycraft-file-actions__item` > `div.spycraft-list__row`: the label (hint on its `span`), then
  for `featStance`/`featAction`/`featMove` `{{> spycraft-file-action}}`; for the NPC's own (`rollPresence`,
  `captivate`, `command`, `stopGuard`, `swarm`, `feral`) a `button.spycraft-file-button.spycraft-file-button--ghost`
  with `data-action`, `data-quality` when set, `disabled` when set, and its words in a `span` ("Use").
- In play (when any applies): the live toggles from `npc/combat.hbs` lines 34–54, same names and actions
  (`system.alternateForm`, `system.inTerrain`, `toggleMoved`, `system.trainer`, `system.rider`,
  `system.failedSaves`), each tick and its words in one `label`; then `play.lines` as a list of dim notes; then
  `play.reputation` rows with their `deleteReputation` trash button (`data-index`).
- Qualities (when `field.qualities.length`): `ul.spycraft-list`, each `li.spycraft-file-row` holding
  `details[data-keep-open="quality:{{key}}"]`: the summary is the name; opened, the hint as `spycraft-list__more`.
  Nothing pressable inside a `summary`.

**205.3 Right column: skills.** `section.spycraft-file-section.spycraft-field__skills`:
- head `spycraft.npc.file.skills`;
- `div.spycraft-ops__bar.spycraft-list-tools`: `input[type=search][data-skill-search]` (no `name`), and
  `span.spycraft-file-seg[role=group]` with `button[data-skill-filter="skilled"]` and `[data-skill-filter="all"]`,
  each `aria-pressed`;
- `ol.spycraft-list.spycraft-skills`: the Knowledge row first unless `field.knowledge` is null
  (`data-action="rollKnowledge"`, always shown under Skilled); then each skill:
  `li.spycraft-list__row[data-skill-row][data-ranked="{{classSkill}}"][data-search]`, dim when `untrained`; the mark
  (`spycraft-list__mark--on` when skilled, with `aria-label` and hint `spycraft.npc.skilled`); the name
  (`button.spycraft-list__name.spycraft-skill-name[data-action="rollSkill"][data-skill]`, the skill's hint on its
  inner `span`); `focuses` as a dim note when set; the key attribute when one; the pills exactly as the agent's
  (`main.hbs` lines 178–184): one pill is the name's twin (`tabindex="-1" aria-hidden="true"`), two are a button each
  with `data-attribute`. The pill cell's tooltip: result cap, threat and error ranges;
- a "no match" line, `hidden` until the search or filter leaves no rows.
- `ModernNpcSheet#bindSkillFilter`: copy `ModernAgentSheet#bindSkillFilter` (lines 1020–1039) using
  `bindFilterButtons` and `bindSearchField` from `actor-sheets.js`; "skilled" keeps rows with
  `data-ranked="true"`. The filter and search survive a redraw (instance fields).

**205.4 Styles.** In `npc-file.css`: the two-column split (`spycraft-field` is the agent's; check its column weights
suit a shorter left column), the weapons grid's columns if the NPC's differ, the In play toggles' row. Any new chip or
button: 2px radius, trimmed to capitals, `inline-block` if it trims.

**Test (M205).** `npc.smoke.js`:
- attack from a weapon row opens the attack dialog; Unarmed too; Reload works with `npcAmmo` on;
- a skill's name and its pill both roll; Knowledge rolls; the Wolf has no Knowledge row;
- Skilled shows only the skilled skills (count equals `system.skilled.length` rows plus Knowledge), All shows every
  available skill, the search narrows, and a redraw (change stress) keeps both;
- the feral Wolf's Rage button and a trained animal's command button act (reuse the existing tests' setups, which now
  find their buttons on the new markup);
- a feat stance toggles from the Field tab and shows on (`aria-pressed`);
- an opened quality fold stays open across a redraw;
- the existing test at line ~520 ("the sample NPCs render clean … and some on Modern"): keep its meaning on
  `ModernNpcSheet` (locked, the Stat block tab has no build fields; unlocked, every name once).
- Rewrite, don't skip, every test in `tests/foundry` that reads the old Modern NPC markup. Find them:
  `grep -rnE "spycraft-npc-play|spycraft-npc__reminders|spycraft-stats|spycraft-attacks|onModern\(" tests/foundry`.
  Known: `layout.smoke.js` ~598–610 (qualities table, still on the Stat block tab), ~645–660 (the dice row: on Modern
  it's now `.spycraft-file-rail .spycraft-dice-tray__spend`, and the play buttons the Field tab's lists), ~681
  (disposition), ~1959–1965 (`shots.closest("tr")`: on Modern the weapon row's dim line), ~2907–2939 (the mount's
  riders, if it runs on Modern).

---

### M206: Stat block, Disposition and Notes under the file

These tabs keep `npc/build.hbs`, `npc/disposition.hbs` and `actor/notes.hbs` unchanged. The shared scope already
restyles `spycraft-panel` (no box), `spycraft-heading` (a section head over a rule), `spycraft-subheading`,
`spycraft-table` (light caption line) and `spycraft-button` (quiet rank) inside a tab.

**206.1 Audit and fix, in `npc-file.css` only.** Open each tab on the Hitman, the Thug and the Wolf, locked and
unlocked, in both themes, and fix what reads badly: `spycraft-npc__grid` and `spycraft-npc__facts`
(`styles/combat.css:267`), the grades, qualities, skilled and equipment tables, `spycraft-stats`/`spycraft-stat` tiles
(the reward: restyle as facts, no boxes), `spycraft-item-list`, `spycraft-npc__statblock-tools`, the disposition table
with its portraits and selects, `spycraft-disposition__interests` fields, `spycraft-muted`/`spycraft-hint` contrast on
paper and terminal, any field with a light fill on the terminal. Stacked selects stand 2px apart; a button beside a
field matches its height (`--spycraft-file-control`).

**206.2 Don't draw twice.** The Field tab has no build fields and the Stat block tab no play controls, so
`expectNamesOnce` holds without the `classic` flag. Confirm motivation and appearance are fields on Disposition only.

**Test (M206).** `npc.smoke.js`: `showEntries` on a derived quality scrolls to its panel on the Stat block tab; Copy
stat block works for an observer; Import shows only unlocked; a disposition select changes the grade; an actor dropped
on the sheet lands on the Disposition tab. `npm run smoke -- --batch a11y` then `npm run a11y:report`: no new contrast
findings on this sheet.

---

### M207: The defaults, clean-up, coverage and docs

**207.0 Modern is the default, for NPCs and agents.** (Depends on M203–M206 passing.)
- `spycraft.js`: `makeDefault: true` on `ModernAgentSheet` and `ModernNpcSheet`, off `ClassicAgentSheet` and
  `ClassicNpcSheet`. Update the two comments there. Vehicles and organizations are unchanged.
- `module/sheets/agent-sheet-style.js`: `worldDefaultSheet` falls back to `ModernAgentSheet`. The `agentSheet` client
  setting keeps its three choices (world default, Modern, Classic), so a player still picks Classic for their own
  browser. Reword `spycraft.settings.agentSheet.hint` if it says Classic is the default.
- A world where the GC already chose a default in Configure Sheet keeps it (core's `sheetClasses` setting wins over
  `makeDefault`). An actor with its own `flags.core.sheetClass` keeps its sheet.
- **The suite.** About 30 places in `npc.smoke.js`, and other batches that open an NPC's sheet, were written on the
  Classic NPC sheet (`grep -rnE "\"record\"|spycraft-npc-record|spycraft-worksheet" tests/foundry`). Don't rewrite
  them: in `tests/foundry/harness.js`, beside the `agentSheet` pin, set core's world setting `sheetClasses` to
  `{ Actor: { npc: "<id>.ClassicNpcSheet" } }` (merged over what's there) for the run, and restore it after, with a
  comment like the agents'. Check core applies the setting to `CONFIG.Actor.sheetClasses.npc[...].default` at once
  when set after ready (`DocumentSheetConfig.updateDefaultSheets`); call it if not. The NPC file's own tests use
  `onModern`.
- Tests to change, keeping each one's meaning:
  - `tests/foundry/helpers.js` `expectClassicDefault`: for an NPC it now asserts the suite's pinned Classic sheet and
    both choices; rename nothing, but fix its doc comment. Vehicles and organizations still assert a registered
    Classic default.
  - `npc.smoke.js`, new: with the `sheetClasses` pin cleared for the test, a new NPC opens `ModernNpcSheet`; Configure
    Sheet set to Classic for that actor opens `ClassicNpcSheet`; the pin is put back in `finally`.
  - `classic-sheet.smoke.js` ~550–595 ("the registered default", "the world's default"): the registered default is now
    `ModernAgentSheet`; the world default set to Classic opens Classic. It writes `core.sheetClasses` itself: make it
    restore the harness's value, not an empty one.
  - `a11y.smoke.js:298–299`, `layout.smoke.js:457, 1135, 3388–3391`: they pick Classic by name already; check they
    still do.
- `scripts/` that open sheets by default: `grep -rn "sheetClass\|renderSheet\|\.sheet\.render" scripts` (wiki shots,
  premades). `wiki/shots.json`'s `npc-sheet` alt text says "The Classic sheet": make that shot pick Classic
  explicitly, or retake it on the file and reword the alt text and the wiki page's sentence. Do the same check for
  the agent's shots.
- Docs: this is the default half of the agent file's M154 ("off hold"). In `docs/ROADMAP.md` say M154's default is
  done here by Alex's word of 2026-12-02 and what of M154 remains; in `docs/design/architecture.md` drop or rewrite
  "The Modern sheet is on hold" and "ClassicNpcSheet, the default"; `docs/testing.md`'s note on which sheet the suite
  runs on; `CLAUDE.md`'s M154 sentence; `CHANGELOG.md`.
- Test: `npm run smoke:all` (every batch opens sheets), not only `--changed`.

**207.1 Delete what's dead.** For each of `npc/header.hbs`, `npc/skills.hbs`, `health-stats.hbs`:
`grep -rn "<name>" module templates tests` shows no user, then delete it and its `PARTIALS` entry. Remove
`spycraft.npc.tabs` from `en.json` if unused. Leave shared CSS.

**207.2 Docs.**
- `docs/ROADMAP.md`: an entry per milestone in the others' style, each ending with what wasn't run.
- `docs/design/architecture.md` (~1772–1795, "Two sheets" and "The Modern sheet"): the three classes, the file's
  parts and tabs, what moved where (Skills tab → Field; header tiles → rail), the shared scope
  `spycraft-file-sheet`, `file-parts.js`.
- `docs/design/ops-style.md` "On a sheet": the scope's name, that two sheets use it, and any new piece (each new
  class in `npc-file.css` named in a table row; add them to a `NPC_PIECES` list in `tests/ops-style.test.js` checked
  as `SHEET_PIECES` is).
- `CHANGELOG.md` (unreleased section) and the `CLAUDE.md` milestone paragraph (M203–M207, and "milestones M0–M207").
- `tests/foundry/a11y.smoke.js`: draw the NPC file in both themes beside the agent file's run (~line 320).
- Optional, needs Foundry: a `wiki/shots.json` entry for the NPC file and `npm run wiki:shots -- --only <name>`.

**207.3 Whole suite.** `npm run smoke:all`, compared with the flaky list in `docs/testing.md`; then §4.3 and §4.4.

## 4. Verification and acceptance

### 4.1 Commands

After every step: `npm test`, `npm run lint`.

After every milestone:

```sh
npm test
npm run lint
npm run build
npm run smoke -- --batch layout
npm run smoke -- --batch npc
npm run smoke:all -- --changed        # the batches the changed files need
```

Also after M203: `npm run smoke -- --batch agent`, `npm run smoke -- --batch a11y`, `npm run mockup`.
After M206 and M207: `npm run smoke -- --batch a11y` and `npm run a11y:report`.
Before calling it built: `npm run smoke:all`.

Smoke runs take the lock folder `Z:\tmp\spycraft-smoke-lock` themselves: never create it by hand. Other sessions may
be running; a run that waits on the lock is waiting, not hung. A test that fails in a group and passes alone is a leak
or a known flake (`docs/testing.md`); a failure alone is a regression to fix. Never skip a test or raise a limit.

A cloud session has no Foundry: write the smoke and layout tests anyway, say in the ROADMAP which batches haven't run,
and don't call a milestone smoke-tested.

### 4.2 Layout coverage (`tests/foundry/layout.smoke.js`, built up from M204)

A test that opens `ModernNpcSheet` and audits with `tests/foundry/layout-audit.js`:
- a special NPC with a pistol (drawn), a stance feat, three conditions and an injury; the Thug; an animal with a
  command quality, a trainer and riders;
- at 900 and at 720 wide; locked and unlocked; paper and terminal;
- pieces: the rail (meters, tiles, saves, GC's dice, conditions, injuries), the file card and warnings, the facts
  band, the tools row, a weapon row, an action row, the In play toggles, a quality fold, the skills filter bar and
  rows, and every panel of the Stat block and Disposition tabs.

The batch's count of measured pieces goes up by what was added. Every finding fixed; no limit raised. The audit's
`foot`, `edge`, `seam`, `sideways`, `stack`, `hang`, `rule` and `field` checks all pass on this sheet.

### 4.3 Text centring and pictures

- Run the `text-centring` skill at 1×, 1.25× and 1.5× on every new or restyled chip, button, icon row and row list
  (the ghost Use button, the GC's dice buttons, the In hand chip on an NPC row, the segmented filter, the facts band).
- Take pictures of the real sheet (the smoke-script screenshot hook, `docs/testing.md`): Hitman, Thug and Wolf; Field,
  Stat block and Disposition; paper and terminal; 900 and 720 wide. Look at each: clipped words, off-centre chips, a
  rail that scrolls, low contrast. Put them in `.smoke/` and give Alex the paths in the final report.

### 4.4 By hand in Foundry, at the end

- As the GC and as a player who only observes the NPC.
- A fight round from the sheet: an attack, a reload, a save, `-7` typed in a meter, a condition added, a GC die spent
  on healing.
- A new blank NPC: opens unlocked; build it from the Stat block tab; lock it.
- Tab through the rail and the Field tab by keyboard only.
- Motion at full, reduced and off. Switch the theme with the sheet open.
- A Classic NPC sheet and an agent file open beside it: both look as before.

### Acceptance

- In a fresh world a new NPC opens `ModernNpcSheet` and a new agent `ModernAgentSheet`. Configure Sheet offers Classic
  for both, per actor and as the world's default, and the `agentSheet` setting still offers Classic per browser.
- Everything the old Modern NPC sheet did is reachable on the new one (hard rule 11).
- The agent file's snapshot diff (203.1) shows only the added class; the mock-up pictures are unchanged.
- `npm test`, `npm run lint`, `npm run build` pass; the `layout`, `npc`, `agent`, `a11y`, `classic-sheet` batches pass
  or are listed as not run with the reason; `smoke:all` shows only known flakes.
- The docs in 207.2 are written.

## 5. Open questions

Each has a default the plan already follows. Build on the defaults; list them in the final report so Alex can overrule.

1. **Replace the old Modern NPC sheet, or add a third?** Default: replace it (as M148 did for the agent). NPCs flagged
   for the old `NpcSheet` fall back to the default.
2. **Settled (Alex, 2026-12-02):** Modern is the default for NPCs and agents; Classic is a switch away (M207.0).
   Still open: **should NPCs get a per-browser sheet setting like the agents' `agentSheet`?** Default: no; Configure
   Sheet only. And **do vehicles and organizations follow later?** Default: not in this plan.
3. **Pins on the rail** (dragging a skill, weapon or action to keep it in sight)? Default: left out; it needs a
   `system.pins` field on the NPC model, which would be a follow-up milestone.
4. **The skills list opens on All or Skilled?** Default: All, as Alex chose for the agent file on 2026-11-28. An NPC
   has few skilled skills, so Skilled may suit a GC better.
5. **One theme setting for both files, or one each?** Default: the existing `agentFileTheme` themes both.
6. **Tab names.** Default: Field, Stat block, Disposition, Notes (ids `combat`, `build`, `disposition`, `notes`).
7. **How far to take the Stat block and Disposition tabs.** Default: restyled shared templates (M206). Redrawing them
   as bespoke ledgers, as the agent file's Gear and Abilities tabs were, would be a later milestone.
8. **A gate before the tabs?** The agent file stopped for Alex's approval after its mock-up. Default: no gate; the
   pictures in §4.3 go to Alex at the end.
