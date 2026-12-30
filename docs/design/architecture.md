# Architecture

How the system is meant to fit together. The layout copies `mythic-bastionland-pwd`, so patterns
from there carry over directly.

## Layers

| Layer | Where | Rule |
|---|---|---|
| Rules | `module/rules/` | Pure functions and data tables. **No Foundry globals.** Every one is unit-tested under `tests/rules/` and cites the book's page. |
| Config | `module/config.js` | Fixed vocabulary: attributes, skills, gear codes. |
| Data models | `module/data-models/` | `TypeDataModel` subclasses. Store only what's entered by hand; derive everything else in `prepareDerivedData` by calling into `module/rules/`. |
| Sheets and apps | `module/sheets/`, `module/apps/` | `HandlebarsApplicationMixin(ActorSheetV2 / ItemSheetV2 / ApplicationV2)`. |
| Actions | `module/actions/` | Glue between rules and Foundry: dialogs, rolls, updates, chat cards. |
| Chat | `module/chat/` | Chat card rendering and button handlers. |
| Documents | `module/documents/` | Document subclasses where a data model isn't enough: the Combat and Combatant for fluid Initiative, and the Actor and Item for their dialogs' look. |

The system id appears in `module/system-id.js` only. ESLint rejects it anywhere else.

**Dialogs go through `module/dialogs.js`.** `spycraftDialog.confirm/prompt/wait/input` are core's DialogV2 helpers with
the system's classes (`spycraft spycraft-dialog`) and the colour scheme of the window passed as their second argument,
or else of the window in front (M198), so a dialog raised from a sheet with its own theme matches it. ESLint rejects a bare `DialogV2.confirm` (or `prompt`,
`wait`, `input`, `new DialogV2`) anywhere else in `module/`. Core's own document dialogs get the same look from the
document classes: Create Actor/Item and the delete "Are you sure?" (`SpycraftActor`, `SpycraftItem`), and End Combat
(`SpycraftCombat`). `tests/foundry/dialogs.smoke.js` checks them.

**The agent sheet comes in layouts.** `module/sheets/AgentSheet.js` isn't registered. It holds what
every layout shares: the context, the actions, the edit switch, the form handling, the size and the
`spycraft-agent` CSS class. Each layout is a subclass that sets its own `PARTS` and `TABS`:
- `ModernAgentSheet` is the agent file (`docs/plans/m148-m154-agent-file.md`, being rebuilt in M149–M154): the ops look
  (`styles/agent-file.css`; `docs/design/ops-style.md`, "On a sheet") as a paper file or a field terminal, by this
  browser's `agentFileTheme` setting (`module/sheets/agent-file-theme.js`). Its templates are in
  `templates/actor/agent/modern/`, and its window's content is a grid:
  - the rail (`modern/rail.hbs`), down the left on every tab: vitality, wounds, subdual and stress as meters whose
    fields take `+5`, `-7` and `=-3` (`module/rules/typed-delta.js`, in `ModernAgentSheet._processFormData`); Defense,
    Initiative, Speed and DR; the action dice tray with its healing and Defense buttons and the held bonus dice; the
    saves; the conditions held, with a window to pick another; the critical injuries; then the pins (M153): the
    skills, weapons and actions the player chose, from `system.pins` (`{ kind, ref }`, at most 12;
    `module/rules/pins.js`), each a button that does the thing with its readout. `ModernAgentSheet#pinsContext` leaves
    out a pin whose target isn't on the sheet (a weapon deleted, a feat given up, an action shown only while a status is
    held) without writing; the next pin or unpin writes the list without it. A pin goes on by dragging a skill
    row, weapon card or Special Actions row onto the rail (`ModernAgentSheet#_onDragStart`; a weapon's drag carries core's Item
    data too), and comes off by the toggle beside it on the rail (`modern/pin-toggle.hbs`, `data-action="togglePin"`).
    The Field tab's rows have no toggle of their own. Trained shows a pinned skill even without ranks;
  - the file card (`modern/header.hbs`) over the open tab: photo, code name, name, classes and origin, and a stamp
    with the agent's state. Off the Field tab it's one line, by the window's `spycraft-file--field` class;
  - the tabs: Field (`main`), Abilities, Gear, Dossier, Wealth, Career and Notes, their words under
    `spycraft.agent.fileTabs`. Since M176–M182 every tab but Notes is a ledger (design A,
    `docs/design/mockups/agent-file-tabs.html`; pieces in `styles/agent-file.css`, "Ledger pieces"): one-line rows,
    numbers in columns, a roll pill (`spycraft-file-roll`) the one thing pressed to roll. The sheet's warnings fold to
    one line under the card (`modern/header.hbs`). The Field tab (`modern/main.hbs`, M150, M177; `field` in the context,
    from `ModernAgentSheet#fieldContext`) has the attributes as one strip; the skills as one list with Knowledge at its
    top, a filter bar (Trained or All as a segmented choice, and a search, kept on the sheet instance across redraws and
    never submitted), a pill per key attribute (two pills each start the roll dialog on their attribute, through the
    `rollSkill` handler's `data-attribute` and `startingCheck`), and a fold under each focus skill with its known focuses;
    the Attacks as a ledger whose rows are subgrids of the list (`modern/weapon-card.hbs`, `spycraft-file-weapon`)
    ending with Unarmed, the base attacks closed under them; every stance and action the class abilities, feats, Talent
    and Specialty give, one row each with its source (`field.actions`, a merged action once); and a row for each armor
    worn. Each total's "total = parts" sum is in its tooltip (`breakdown`). What left the Field tab, and where it went: the saves, Initiative, Speed, subdual, stress,
    conditions and injuries to the rail (M149); the class abilities to the Abilities tab (M149); the Request and Gear
    checks and the vehicles with their weapons to the Gear tab; the focuses and fortes to the Career tab
    (`modern/focuses.hbs`). The Abilities tab (`modern/abilities.hbs`, M151, M178; `powers` in the context, from
    `ModernAgentSheet#abilitiesContext`) draws its own lists, in two columns, from the context the shared panels read:
    the class abilities by class (each opening to its text, kept open by `ability:<class id>:<ability key>`, with a
    class's open-all arrow), the Talent and Specialty with their grants and reminders, the feats as one list
    (`flatFeats`, each with its tree as its note; the line lies over its fold, as `panels/feats.hbs` does, and so does a
    class ability's that holds buttons), and the weapon proficiencies (pills in play, ticks in edit mode). Each row's
    stances and actions are on its line (`modern/action-button.hbs`, `spycraft-file-action`, also the Field tab's). A
    search and an All / With an action filter (`data-has-action`) hide the rows that don't match and the groups and
    sections they empty, kept across redraws; an empty section isn't drawn in play.
    The Gear tab (`modern/gear.hbs`, M152, M179; `kit` in the context, from `ModernAgentSheet#gearTabContext`) has a
    band with the Request and Gear checks as roll pills and the load as a bar in three zones to the heavy limit
    (`loadZones`, `module/rules/gear-ledger.js`; p220); then one Gear list of every item (`kit.rows`, a subgrid row each,
    `data-scope` from `gearScope`), filtered On this mission, Owned or All without a redraw (`#bindGearFilter`), a
    vehicle's weapons under it; beside it the picks by category (only those with a pick drawn in play) and More, the
    Common Items, Reserve, team pick and trades, Possessions and carrying capacity as closed folds
    (`spycraft-file-fold`, `data-keep-open="gear:…"`). A gear row holds its name, chips, draw and drop buttons, Caliber,
    where it came from, weight and its carried button, in play and edit mode alike: a tap steps it carried, worn (armor
    and protective gear), left behind (`cycleCarry`, `rules/carrying.js`; none on a vehicle, a kit that stays put or an
    installed upgrade). Edit mode adds the source dropdown and Delete. Armor and protective gear added to an existing
    agent start worn unless something worn takes the slot (`wearOnArrival` in `data-models/gear.js`), and what's put on or
    left behind brings its other fields with it however it's changed (`carryConsequences`, in `GearItemModel#_preUpdate`).
    Its details (worn armor's facts, a vehicle's record) go under it, or on its line when there's room (`#fitGearLines`). The Career tab (`modern/career.hbs`,
    M181; `career` in the context) draws its own markup: a band with the Career Level, the classes, the XP to the next
    level and Level up, then the Career Levels and the classes; the focuses and fortes are there in edit mode only. The
    point buy and the skill-point spending stay on the Field tab in edit mode, beside what they change (drawing them
    twice would put each field's name in the form twice). The Dossier tab (`modern/dossier.hbs`, M180) types the
    profile on a manila card, lists the Subplots and contacts side by side as `spycraft-file-row`s with their buttons,
    and the organization under them. The Wealth tab (`modern/wealth.hbs`, M182) draws its own table of what each
    statistic buys, its money and standing actions, and the Possessions. The Notes tab is restyled only.
    The other tabs still draw some shared panels (`panels/`); on the file they're flat (no box, the heading a section
    head over a rule), their tables have the light caption line, their plain buttons the look's plate
    (`styles/agent-file.css`, "The other tabs"). None of `classic.css`'s ink table heads reach the file: every one is
    under `.spycraft-classic` or `.spycraft-agent-classic`.
    The file powers up as it opens (`bootOps`), putting in order only the rail and the open tab's panels.
    Every `<details data-keep-open>` keeps the user's opening or closing across redraws, whether or not its template
    reads the map (`keepDetailsOpen` in `module/sheets/file-parts.js`, which the NPC file shares, as it does `markUses`). The Wealth and Dossier tabs list only what the agent has:
    there are no blank Subplot cells or contact blocks (`subplots` and `contacts` in `dossier-context.js`, beside
    the Classic sheet's padded `subplotRows` and `contactSlots`).
- `ClassicAgentSheet` follows the book's record sheet (p501–502). It has Front and Back tabs, Notes, and
  Game Control's Settings page, which it gets through `SettingsTabMixin`. Its templates are in
  `templates/actor/agent/classic/`.
  - It has no header part. The header is the record sheet's top lines (`agent/header.hbs`, with the
    imported logo), so only the Front draws it, above the record (`panels/record.hbs`, the statistics
    as "total = parts" rows, the Primary and Secondary Weapon boxes, and `agent/skills.hbs`).
  - The Back lays out the Career, Gear and Dossier panels (`templates/actor/agent/panels/`) in the record
    sheet's two columns, each stacked on its own.
    - Left: the profile, Interests, Subplots, Contacts, Mission Gear and Carrying Capacity.
    - Right: the proficiencies, Class Abilities, Feat Abilities, the Wealth panel, and the Vehicle and
      Vehicle Weapon boxes (`templates/actor/agent/record/`).
  - The Organization, classes, levels, origin, Reserve, Common Items, Possessions and inventory aren't on
    the Classic sheet. The Gear Picks open in a window of their own (see "On the sheet" under gear).
  - Its own `spycraft-agent-classic` class sits beside the `spycraft-agent` class every layout has.

The panels are registered as partials in `actor-sheets.js`, and no tab is drawn inside another.

The CSS has three scopes, after the pieces every Classic sheet shares (`.spycraft-classic`, in
`styles/classic.css`; `docs/design/classic-style.md` is the guide):
- `.spycraft-agent` holds what both layouts share: the window, the tab rail, the edit switch, inline
  fields, ticks and lists.
- `.spycraft-agent-classic` holds the agent's record-sheet layout: underlined lines with captions, the
  record's grid, and the weapon, armor and skills boxes. It's on the Classic sheet and on its Gear
  Picks window (`GearPicksApp`).
- `.spycraft-file-sheet.spycraft-ops` holds the agent file's own rules (`styles/agent-file.css`), on top of the ops
  look's shared pieces (`styles/ops.css`). The NPC file carries the same scope (M203), and adds its own rules under
  `.spycraft-npc-modern` (`styles/npc-file.css`). The old Modern sheet's `styles/modern-sheet.css` is gone (M152): what the
  file still needed from it (the Wealth tab's tiles and pair of panels, the profile's lines, the focuses' Forte box,
  the point buy's table) moved into `styles/agent-file.css`.

Each browser's layout comes from the `agentSheet` client setting (`module/sheets/agent-sheet-style.js`).
It defaults to "World default", which follows the sheet the GC set as the world's default in core's
Configure Sheet (the agent file if none, M207; it was Classic before). At ready, and whenever it changes, the chosen layout is marked as
the agents' default, and any open agent sheet reopens in it. An agent given a sheet of its own from its
Sheet Configuration keeps that sheet. The setting is in Foundry's Configure Settings and first in Game Control's Settings page's "This browser" group (`module/rules/settings-tab.js`), and Configure Sheet
offers both layouts. The smoke harness sets the setting to `modern` for the run, because most of the
suite was written on the Modern sheet, and makes the Classic NPC sheet the world's default for the run (core's
`sheetClasses`), because the NPC tests were written on it; the NPC file's tests pick it (M207).

**Windows reopen after a reload** (`module/sheets/restore-open-sheets.js`, ported from
`mythic-bastionland-pwd`). Every actor, item and journal sheet a user has open is saved to a
per-browser client setting, `openSheets`, keyed by world and document uuid. The saved entry holds
the window's position, whether it's minimized, and the tab in each tab group. Sheets over compendium
entries aren't saved. Windows that aren't document sheets opt in with
`registerRestorableWindow(className, reopen, keyOf?)` in `spycraft.js`:
- the GC's windows (the mission ledger, group check, roll request, campaign qualities and importer)
  reopen for GCs only;
- the Dramatic Conflicts window reopens for everyone;
- the Agent Builder is saved per agent and mode, or per user for an agent not created yet
  (`AgentBuilder.restoreKey` and `AgentBuilder.reopen`). Its step comes back from the draft.

On `ready` the saved windows render back-most first, and a window whose document is gone or can't be
seen stays shut. The client setting "Reopen Windows on Reload" turns this off.

## Core versions (M211)

The system runs on Foundry 13 and 14 from one codebase, as Stonetop does (`docs/plans/m211-foundry-13.md`).
Everything the two cores spell differently goes through **`module/foundry-compat.js`**, gated on the running
generation (`coreGeneration()`, `game.release.generation`), never on whether a class exists: v13 exposes
`ForcedDeletion` but doesn't apply a nested one. A method only one core has (`canvas.regions.placeRegion`) is
feature-checked at call time. The pure translations, with their tests, are in `module/rules/core-compat.js`. ESLint's
`coreSpellings` (`eslint.config.js`) rejects the raw spellings anywhere else in `module/` and `spycraft.js`.

| # | Difference | v14 | v13 | Through |
|---|---|---|---|---|
| A | Delete a key | `[path]: new ForcedDeletion()` | `"…-=leaf": null` | `deletionUpdate`, `deletionEntry` |
| B | Replace a value whole | `ForcedReplacement.create(v)` | `"…==leaf": v` | `replacementUpdate` |
| C | Read a deletion back | the key, an operator value | `-=key`, null | `deletedIn`, `touches`, `changedKeys` |
| D | Deep equality | `foundry.utils.equals` | `objectsEqual` (objects only) | `deepEquals` |
| E | Who sent a query | handler's context `{user}` | context is `{timeout}` | `askerData` + `withAsker` (`queries.js` `registerQueryAskers`) |
| F | Chat mode | `applyMode`, `core.messageMode`, `public/gm/blind/self` | `applyRollMode`, `core.rollMode`, `publicroll/…` | `applyChatMode`, `currentChatMode`, `rollMessageOptions` |
| G | Context-menu entries | `label`/`visible`/`onClick(event, target)` | `name`/`condition`/`callback(target)` | `contextMenuEntry` (both on one entry) |
| H | Effect durations | `duration {value, units}` + `start` | `duration {seconds, rounds, startTime, startRound…}` | `effectTiming`, `effectDuration`, `effectStart`, `isTimed` |
| I | Expiry | core's `ActiveEffect.registry` | none | `module/actions/effect-expiry.js` (v13 only) |
| J | Region shapes | cone, ring…; polygon `origin`; `displayMeasurements` | rectangle, circle, ellipse, polygon; no origin | `regionData` (writes), `regionShape` (reads) |
| K | Pick a spot for a Region | `canvas.regions.placeRegion` | none | `placeRegion`, v13's `module/apps/region-picker.js` |

- **Queries.** Senders add their user id (`askerData`). At `ready`, `registerQueryAskers` wraps every system handler
  in `CONFIG.queries` with `withAsker`, which takes core's `{user}` on v14 and the claimed id on v13, never as a GM's
  (a player could claim one). `CONFIG.queries` becomes a Proxy that wraps, with a warning, a system query set later.
- **Durations (p348).** A length in rounds runs to the start of the **prompting** character's Initiative Count:
  `effectTiming(value, units, {prompter})` writes the prompter's combatant, count, round and turn as the effect's start
  (`promptedStart`), or, with no prompter, the combatant acting now, as v14's `getEffectStart()` does. v14 keeps it in
  `start`; v13 in `duration.{startTime, startRound, startTurn, combat}` and the whole start in `flags.<id>.start`. The
  conditions helpers (`addStatuses`, `addStatus`, `addStatusWithAdds`…) take a `prompter`.
- **v13 expiry.** `effect-expiry.js` deletes, on the active GM's client, the effects `effectDue` says are due: at
  `SpycraftCombat#_onStartTurn`, those whose start names the combatant starting its turn and whose rounds have gone
  by (a start naming none counts from the bearer's); on `updateWorldTime`, those whose time has passed on the world's
  actors and the viewed scene's unlinked tokens that aren't in a started fight. It's idle on v14, whose registry does
  the same.
- **Regions.** Callers build v14-shaped data; the client that calls `createEmbeddedDocuments` or `update` passes it
  through `regionData`, which on v13 moves each polygon's `origin` into `flags.<id>.shapes[i].origin` and drops
  `displayMeasurements`. A player's ask carries v14's shape; `safeRegionData` is unchanged. Cones (p345–347) are drawn
  on both cores as the squares they reach (`coneSquares` outlined by `squaresOutline`), with their numbers in
  `flags.<id>.cone`, which `areaShape` reads, so the damage takes the squares drawn. A v14 `type: "cone"` Region placed
  before M211 still reads.

## Documents

**Actors:**
- `agent`: a player character.
- `npc`: a Game Control character: a standard NPC, special NPC or animal, built from grades I–X
  read at the Threat Level, with qualities and an XP reward (M6).
- `vehicle`: a vehicle on the map, with the vehicle item's columns, a driver (an actor dropped on
  its sheet), whether it's moving and how fast, the fuel it has burned, and the Damage saves it has
  failed (M5, M30).
- `gmToolkit`: the GC's own sheet, one per world. See "Game Control" below.
- `organization`: a Faction, the Agency or any other organization, with its five Power Ratings and
  what they unfold into. Agents and NPCs name the one they belong to (M9). The GC's mission ledger is
  kept in the world store, not a document of its own (M8, M55).

**The world store (M55, `module/world-store.js`).** The large world state used to be world settings:
`conflicts`, `intel`, `mission`, `missionLog`, `codes` and `inventions`. A setting is sent whole to every
client whenever it changes, so these now live in the flags of one JournalEntry, marked
`flags.<system>.worldStore` and kept out of the Journal sidebar. Players can observe it, as they could
read the settings.
- `getSetting` and `setSetting` (module/settings.js) send these keys to the store, so callers didn't
  change. Each key fires the same hook its setting's `onChange` did.
- A write sends only what changed (`storeChanges`), with a `ForcedDeletion` for each key that went.
- Values are stored encoded. Keys are escaped, since an update splits keys at dots (UUIDs) and reads
  `-=`/`==` as operators. Arrays become objects keyed by index with a `__list` length, so adding a
  mission to the log sends one entry, not the whole log.
- The active GC's client makes the store on `ready`, or at the first write. It copies the old settings
  into it and puts them back to their defaults. Until the store exists, reads fall back to the settings.
  The settings stay registered so an older world can still move its values.
- The smoke harness snapshots and restores the store's values as it does the settings', and
  `setting()`/`setSetting()` in tests/foundry/helpers.js go through settings.js.

**Items:**
- `class`: base, expert or master. Its levels live on the item. An agent can own several, and
  Career Level is the sum.
- `talent` and `specialty`: the two halves of an origin, each carrying its grants as data.
- `feat`: with its tree, place in the chain, and prerequisites as structured data.
- Gear (M4): `weapon`, `armor`, `gear` (Electronic, Resource, Security and Tradecraft picks), `kit`,
  `mechanism` (gadget Mechanisms), `upgrade`, `ammunition` and `vehicle`. See "Gear (M4)" below.
- `subplot` and `contact`: the Dossier's Subplots and contacts. See "Subplots, contacts and
  Interests" below. Interests stay a set of names on the agent: they carry no data of their own,
  only a claim made on each roll.

**Skills are not items.** The 30 skills are fixed (see `module/config.js`), so ranks, focuses and
fortes live on the agent as `system.skills.<key>`. The **~100 checks** are a data table in
`module/rules/`, keyed by skill. Each check carries its key attribute, type, time, take-10/20
flags, error range, tags, cooperation and retry. The roll dialog chooses a check, not a skill.

## Derived stats (M1)

**What the agent stores** (`module/data-models/agent.js`), all of it typed or picked by the player:
- bought attribute scores (`base`), plus a `bonus` for everything that isn't the Talent or a level
  increase;
- `advancement`: one entry per Career Level, in order, holding the class's item id, the vitality
  roll and, at Levels 4/8/12/16/20, the attribute raised;
- skill ranks as `bought`, the ranks bought at each Career Level (Level 1 first), since each
  level's class prices them (p66). The total, `ranks`, is derived. Agents from before, with one
  flat total, have it spread over their levels as early as the rank limit allows;
- a misc modifier per skill, focuses as a string set, and fortes as `{focus, detail}` pairs:
  the focus a forte belongs to and the part of it studied (p100), shown as the record sheet's Forte
  box beside each focus. Free-text fortes from before migrate with no focus, for the player to
  assign;
- proficiencies, Interests, allegiance, Reputation or Net Worth, and the Wealth split;
- vitality and wound `damage` taken, not their current values. The maximums are derived, so the
  current value (`max - damage`) follows them when a level, a class, Con or an origin changes.
  Anything that sets a current value goes through `AgentModel#healthUpdate`: the sheet header's
  inputs, the `modifyTokenAttribute` hook for token bars, and healing with action dice.

**Classes keep their table on the item** (`ClassModel.table`, one row per class level, with running
totals as the book prints them). A class's level on an agent is the number of `advancement` entries
naming it, so the same item works in a compendium and on a sheet. Order matters, because Career
Level 1 takes maximum vitality and ×4 skill points, and core abilities come only from the first
base class and the first expert class.

**Talents and Specialties carry `grants`**: a list of small typed records such as
`{type: "insight", key: "reflex", value: 1, levels: "4/8/12/16/20"}`. `GRANT_TYPES` in
`module/config.js` lists the types. A key of `"any"` (or `"lowest"`/`"highest"` for attributes)
leaves the choice to the player, stored in `choice` on the owned item. Benefits the sheet can't
apply yet are `note` grants, which it only lists. What depends on the moment is `rules`, as a feat's (M40).

**`deriveAgent` does the work** (`module/rules/agent.js`). The model hands it plain objects and
merges the result back in. Derived keys must never shadow stored ones, and a test checks this. It:
1. applies the Talent and the level increases to the bought scores;
2. walks `advancement` in order for vitality, skill points (using the Int of the level they came
   from, since later changes aren't retroactive, p19) and entry rules;
3. sums every class's table row at its class level (BAB, saves, Defense, Initiative, Wealth, gear
   picks);
4. adds grants, keeping only the best insight bonus per target;
5. works out skills, focuses, Wealth and the Table 1.3 allowances;
6. returns `warnings` (localization keys with data) for anything that needs a look, such as
   overspent points, an unchosen increase or an unrolled vitality die.

**Skill points by level** (`module/rules/skills.js`, p66, p89):
- Each Career Level's points (its class's, with the Int of the time, plus any origin points that
  level brings) buy ranks at its own prices: 1 in its class's skills and the origin's, 2 in any
  other. Jack-of-all-trades makes every skill a class skill at every level.
- A level's points are its own. One level can't pay for another's ranks, so a level that
  overspends is warned about even with points left elsewhere.
- Ranks count against the limit of the level they were bought at (that level + 3).
- The skills choose the level being spent (the latest by default), and their class ticks follow
  that level. The table shows totals only, as the record sheet does (p501). The Classic sheet has
  the record sheet's columns. The Modern sheet shows the bonus, ranks, misc and result cap, and puts
  the attribute modifiers, error and threat in the bonus's tooltip. Losing a level drops the ranks
  it bought.
- **Respec ranks** (edit mode, `module/apps/RespecApp.js`) walks through the Career Levels one at a
  time, starting at the level chosen. Each shows the ranks held before it, what it buys at its class's
  prices, and the limit it had (`levelSpending`). Levels that overspend are marked on the strip of
  levels. Nothing is saved until Save, which asks first if the plan still overspends or breaks a limit.
- **Re-spread ranks** (shown when a level overspends or breaks its limit) buys the same totals
  again as cheaply as the levels allow: class-skill ranks first, then cross-class ones where points
  are left. It's meant for agents migrated from flat ranks.

**Readings of the book to know about:**
- p30 reads as if a skill is a class skill when any of the agent's classes lists it; p66 says the
  class granting the points decides. We follow p66.
- The book doesn't say whether unspent skill points carry over to a later level. We don't carry
  them, since the class that gave them would then be lost.

## Rolls and the critical workflow (M2)

**Rules** (pure, in `module/rules/`):
- `modifiers.js`: the stacking engine. Named types keep their best bonus and worst penalty, each
  held to its range. Discretionary modifiers fold into a single ±4. Unnamed ones stack.
- `checks.js`:
  - threat and error ranges, take 10/20 legality, focus and multi-tasking rules;
  - `assembleCheck` / `assembleKnowledgeCheck`, which turn an agent's skill and the dialog's
    choices into a bonus, cap and ranges;
  - `resolveCheck`, which works out the outcome;
  - opposed, cooperative, team and directed helpers.
- `checks-table.js`: the 100 skill/check rows. The check descriptions (p108–171) are the source.
  Where Table 2.9 disagrees with a description, the description wins and the row carries a comment.
- `check-card.js`: the card's state and the changes it allows (boost, threat, error, DC).
- `card-changes.js`: the registry of a feature's own card changes, which `changeCard` and `allowedActions` read.
- `action-dice.js`: exploding-dice formulas, GC session dice, GC die sizes and award XP.

**Two readings of the book to know about:**
- A roll in the threat range lifts the cap before success is judged (p98).
- Action dice always go on after the cap, whether or not the roll was over it. The book only
  spells out the over-the-cap case (p91). Reading it this way means boosting never lowers a total.

**The roll** (`module/actions/check.js`):
- A dialog picks the check and attribute, focus, forte, synergy, modifiers, DC, take 10/20,
  multi-tasking and Hail Maries.
- The d20 is a plain `Roll`. Hail Mary dice are spent before it's rolled.
- Every check is put together the same way, rolled from the dialog (`rollSkillCheck`), without one
  (`rollQuickCheck`, `defaultCheck`) or previewed for the dialog's odds (`previewCheck`): `baseCheckChoices` reads the
  row as the rules leave its tags, the gear and the kit it's made with, the conditions, an NPC's qualities, the mode
  (`checkModeFor` in `module/rules/checks.js`) and the rules' modifiers, ranges and cap; `assembleWith`, `settleCosts`
  (a villain aimed at, then `ruleCosts`) and `capRefused` follow. The d20 is `naturalD20`, which attacks roll too.
- A feature's own bonus, DC part or card field isn't written into `rollSkillCheck`: it's a check situation (its
  `modifiers` go into `featModifiers`), a dialog part, or a card field provider, registered in the feature's module
  (see "What skill checks do (M26)"). The situations reach `rollQuickCheck` (those registered `quick`) and
  `previewCheck` (those registered `preview`) the same way. A caller's own situation comes as `parts`
  (CheckSituation[]): an Economy check building an organization (organization.js), a Contact check (contacts.js), an
  animal's commanded Diversion (npc-play.js, with `commanded`, which lifts the animal's check limit, p447).
- The DC is put together once, by `composeDc(typed, parts)` in rules/check-card.js, for the roll and for a DC set
  later on the card (`changeCard`'s `dc`): a build's Size (`dcMultiplier`, p103), `addedDc` (what lingers, a rule's
  move, an organization's Image) and an old card's `imageDc`, the campaign's `dcShift`, an honorable target's +15, the
  GC's dice. The card keeps the DC typed (`dcTyped`), which Set DC shows; a card with none (a quick check) has
  `typedDc` take every part but the shift back off.
- What the roll spends of the roller (their own dice, Interests, rules' uses) goes in one `actor.update`
  (`spendRollerDiceWith`, `interestsTaken`, `ruleUsesUpdate`). Dice from the roller's own pool are spent first only when a
  situation's `commit` may still call the roll off, so they can be handed back.

**The chat card** (`module/chat/check-card.js`) shows the natural roll, modifiers (with the ones
that don't stack struck through), boosts, cap, ranges and outcome. Its buttons are added per user
when the card renders:
- **Boost** (the roller's owner): spends 1 die, which explodes, and adds it. Not allowed on passive
  checks, when taking 10/20, or once an error is activated.
- **Activate threat** (the roller's owner): spends the threat's price (1, or 2 when
  multi-tasking), then any extra dice.
- **Activate error**: by the GC, from the GC's pool, or by another player spending their own
  assigned agent's dice. Only allowed before any boost (p64).
- **Set DC** (the GC).

**Secret and passive checks** post as blind messages:
- Secret checks can still be boosted blind (p91). The roller's player sees only a Boost button on
  the hidden card.
- Passive checks can't be boosted and get no synergy.

**Card state** (dice spent, crits activated) lives in the message's `check` flag, so all clients
see the same card. A user who doesn't own the message asks the active GC to record the change
through the `spycraft-v2-pwd.changeCheck` user query (`CONFIG.queries`), rather than a raw socket.
The GC records only a change the asking user's buttons would allow (`isPlayerChange`, then `allowedActions`).

**A feature's card change** (Cheat Death, Convincing, "Abort!", a whack, the Chance feats, Take the Hit) is registered
beside its rules, not written into check-card.js. The rules module calls `registerCardChange` from
`module/rules/card-changes.js` as it loads:

```js
registerCardChange({
	type: "cheatDeath",                // the change's type, and the action allowedActions offers
	player: true,                      // a player may ask the GC to record it (isPlayerChange)
	order: 20,                         // where its button falls among the registered ones
	allowed: (state, outcome, { ownsRoller }) => ownsRoller && cheatDeathDue(state, outcome),
	apply: (state, change, outcome) => (cheatDeathDue(state, outcome) ? { ...state, cheatedDeath: true, … } : null)
});
```

- `changeCard` applies the card's own changes in its switch (boost, threat, error, DC, re-roll, cooperative and the
  other parts the card itself knows) and hands any other type to its registration's `apply`, with the outcome before
  the change. A null from `apply` refuses it.
- `allowedActions` asks each registration's `allowed`, given the user as it is (`isGM`, `ownsRoller`, `hasOpponent`,
  `seesCard`), on a card the user sees. Their actions come after the card's re-roll, by `order` (whack 10, Cheat Death
  20, Convincing 30, "Abort!" 40), so the buttons don't depend on which module loaded first. A change with no
  `allowed` (Chance's, Take the Hit) is never offered; its feature records it through its own query.
- The registry has no imports, so a rules module that check-card.js imports can register without a cycle.
  check-card.js imports every registering module (sure-success.js, workshop.js, chance.js, class-abilities.js,
  guarding.js), so the changes are there wherever `changeCard` runs, the tests included. A new one goes in that list.
- `rolledAgain` and `d20Face` are the re-roll's pieces, shared by `reroll` and Convincing's `forceReroll`.
- The Foundry side adds the button and the card's lines. A button the roller presses is a `registerCardAction`, shown
  where `allowedActions` offers it. A button for someone else who holds the ability (Convincing, "Abort!") is a
  `registerCardControls` provider: it asks `cardAllows(message, state, type)` (chat/check-card.js), the same
  `allowedActions` the GC checks the change with, and then looks for the holder. `registerCardNotes` adds the line.
- What a change sets is still read by `cardOutcome` in check-card.js where it changes the outcome (`whacked`,
  `aborted`, `attack.forcedMiss`, `attack.criticalForgone`).

**Pools:**
- An agent's pool is `system.actionDice.value`, plus an `awarded` count for serial XP. The die size
  and the session's starting count are derived.
- The GC's pool, the mission Caliber, the Threat Level and whether the scene is dramatic are world
  settings. GCs use Game Control's Action dice and Mission pages (M202; the Action Dice window before) to:
  - start a session;
  - mark a scene dramatic, scripted or prompted for 4 dice (module/actions/dramatic.js);
  - record hints and Caliber rises;
  - award dice;
  - roll a GC die of any size.
- The Threat Level is set from Game Control's banner, from the team's default (p425). It stores Table 7.5's
  step (`threatAdjustment`, −2 to +2), not a level, and shows what a step changes before it applies
  (`module/actions/threat-adjust.js`, `module/rules/threat-level.js`). The `threatLevel` setting is a fixed level
  for tests and macros; applying a step clears it.
- Starting a session gives each agent 1 extra die per 2 points the Threat Level is above the team's
  average Career Level (p63).
- **Dramatic GC dice** explode on a 1 as well as the maximum (p426). The system registers its own
  `xe` Die modifier for this in `module/dice.js`. Foundry's `x` only takes one target.
- **Dramatic scenes** (p426, `module/actions/dramatic.js`): turning one on doubles the counts of
  the opponents already in combats, and `initiativeCount` doubles the ones rolled after, to at most
  50 (`dramaticInitiative`). An opponent is a hostile combatant no player owns. The GC's Fluid
  Initiative window raises an opponent's count by a GC die. A `dead` status gained in the scene sets
  the actor's `diedDramatic` flag, which stops revolving door and cheating fate. Ending the scene
  ends it.
- **The GC's dice on a card** (p399, p426): a `dcBoost` change adds a GC die to `dc` and records it
  in `dcBoosts`. On a player character's skill check it's a d12, 1 per DC (3 in a dramatic scene),
  allowed before the roller boosts or activates anything. On an attack that hit an NPC in a
  dramatic scene it's the NPC's die, as many as the GC likes, until the attack misses or its damage
  is rolled. A DC the GC sets later keeps the boosts.
- **Healing and Defense with dice** (p64, p335, p399): buttons under the Classic agent record's Action Dice, in the
  agent file rail's dice tray (M190), and on the NPC sheets' Combat tab (M189) heal
  with dice outside combat (an NPC from the GC's pool; a standard NPC loses damage this scene) and
  boost Defense, which gives the `defenseBoost` status (+2 Defense for the die's roll in rounds, one
  at a time).
- **Doubled dice:** a card with `perDie: 2` rolls 2 dice for each boost (p65). `deriveAgent` reads
  the core abilities the agent has (`doubledDice`, `module/rules/classes.js`): *accurate* doubles
  attack checks, *dexterous*, *sympathetic* and *astute* skill checks by key attribute, and
  *driven* Maneuver and Mechanics/Repair checks. The attack and check dialogs keep a "doubled action
  dice" box for any other ability that does it.

**Group checks** (p93–94):
- **The GC's window.** The Group Check window (Token controls) posts a group card: the kind of
  check, the check itself (each opposed side may pick its own), who takes part, who leads, the DC,
  and for opposed checks an optional GC side with a flat bonus.
- **Rolling.** Participants roll from the card with the ordinary dialog, and their check cards link
  back to it (`check.group`). `module/rules/group-checks.js` decides who may roll next:
  - team: only the highest- or lowest-bonus member;
  - cooperative: the leader first, then helpers, at the helper DC;
  - directed: only the tutor, in secret.
- **Keeping it current.** The active GC's client watches linked cards and re-renders the group
  card's summary: the team roller, the helper DC and totals, the opposed ranking and roll-offs, and
  who can learn from a directed check. For a cooperative check it also writes the helpers' total to
  the leader's card (`cooperative` in the card state), where it restacks with the leader's own
  synergy.
- **Secrecy.** Results from secret or passive cards show only as "Rolled" on the group card.

**Roll requests** (`module/apps/RollRequestApp.js`, `module/chat/request-card.js`,
`module/rules/roll-requests.js`):
- **The GC's window.** Request a Roll (the GC's hotbar slot 2, Token controls, Game Control's Agents
  page, or `game.system.api.openRollRequest({ agents })`) asks agents for a skill check, a save or a Knowledge
  check. It sets:
  - the DC, and whether to hide it;
  - the threat and error range adjustments (±5, none for saves) and a discretionary modifier (p94);
  - a forced mode for skill checks;
  - a reason.
  The card goes to everyone, or is whispered to the agents' owners and the GCs.
- **Rolling.** Each owner gets a "Roll for …" button on the card. The GC owns every agent, so the GC
  can roll for an absent player. The button opens the usual check, save or Knowledge dialog
  (`request` option on `rollSkillCheck`, `promptSave`, `rollKnowledgeCheck`):
  - The GC's values are fixed. The DC shows as text, the check list holds only the requested check,
    and a forced mode sets the roll's mode, the one way to choose it since M187.
  - The player still picks focus, forte, synergy, gear, Hail Mary and interests.
  - The adjustments feed `threatIncrease`/`errorIncrease` and the discretionary modifier, the roll's only one since
    M187, clamped as usual.
  - The check card links back through `check.rollRequest` and notes that the GC asked for it.
- **The pop-up.** Posting the card also sends the `spycraft-v2-pwd.rollRequest` user query to each
  agent's player (`answererFor`, as a stand off does). The query isn't awaited. The player gets Roll;
  the pop-up's ✕ puts it off (no Later button, as no modal has a Cancel), and the card's button still works after.
- **Keeping it current.** The active GC's client watches linked cards and re-renders the rows:
  waiting, the result with success or failure, or "Rolled" for a secret or passive card. It also
  records `rolled`, so players who can't see a blind roll lose its button too.
- **A hidden DC** goes out as no DC. The GC's client then applies it to each new card with the card's
  own `dc` change, so the campaign's shift, an Image and an honorable target move it as a DC set by
  hand would. `dcApplied` lists the cards it has set. The DC is hidden only in the interface: it sits
  in the request card's flags, which a player's client holds.

## Gear (M4)

**Rules** (pure, in `module/rules/`):
- `gear-codes.js` reads the codes the pick tables print: street values (an `R` marks restricted
  items), ammo codes, qualities, error/threat, Complexity, Size/Hands, weights, armor DR and
  resistances, and the vehicle columns.
- `weapons.js` holds Table 4.77 (each category's proficiency, key attribute, untrained penalty,
  Damage save and fire modes), the vehicle weapon types that replace it for vehicle weapons
  (p299–300), Table 4.80 (upgrade locations), and the weapon and vehicle quality catalogs with
  their opposite pairs. A vehicle weapon stores its type in `subCategory`.
- `gear.js` holds the gear system: mission picks with the Charisma adjustment, team picks, Common
  Items, the Reserve, Possessions against Table 4.2, upgrades and trades, kits and the Gear tags,
  Request and Gear checks, Reputation and Net Worth, liquidation, carrying capacity (Tables
  4.3–4.4), worn armor and gadget housings (Table 4.66).

**Items keep the columns as printed.** A weapon stores `errorThreat: "1–2/19–20"`, `ammo: "20M8,
30M5"` and `qualities: "AP (2), TRP (+2)"`. `prepareDerivedData` reads the numbers the rules need
(`errorRange`, `threatRange`, `qualityList`, `fireModes`, `locations`...). Derived names never
shadow a stored column: the parsed Size letter is `sizeCategory`, because vehicles store `size`
as printed ("L (2×3)").

**How an agent owns gear.** Every gear item carries `pick`:
- `source`: `mission`, `team`, `request`, `reputation`, `bundle`, `possession`, `lifestyle`, or
  blank for gear that counts against nothing (found in the field, say).
- `category`: the category its pick counts against, when that isn't the item's own. A kit, for
  example, can come from any category (p217).
- `mode`: blank for a whole pick; `split` for one of the two picks an "Any 2 Caliber … picks"
  entry gives (Electronic, Gadget, Security and Tradecraft, at Calibers III–V, p228–237); `down`
  for a pick traded down (p214).

Mechanisms also store a `housingSize`, and ammunition what it was `paidWith` (upgrades or Common
Items). The agent stores its `size` (Medium unless the GC says otherwise).

The agent records the rest of the Intel Phase in `system.gear`:
- Reserve picks per category and Reserve Common Items;
- extra Reserve picks and Items from Caliber rises, which the Wisdom limit doesn't count;
- the category given to a team pick;
- picks traded for upgrades;
- personal and mission Common Items, by name;
- the mission bundle's Common Items the agent carries for the team (`bundleItems`, M127), which don't count against
  their own.

**`deriveLoadout`** (`module/rules/gear.js`), called from `deriveAgent`, works out:
- mission picks against the class codes and Charisma. Spending beyond a category's class picks
  draws on the Charisma bonus when the allegiance allows that category (p221). Upgrades,
  ammunition and vehicle weapons cost upgrades, not picks (p214, p301);
- two split items to a pick, per category. Split items may be at most 2 Calibers below the
  mission's and traded-down items 1 below. Either mode in a category that doesn't offer it is
  warned about;
- mission gear above the mission's Caliber (the team pick may be 1 higher);
- Possessions fitted into Table 4.2's picks, a lower Caliber using a higher pick when it must;
- the personal vehicles Lifestyle gives (Table 4.1): only vehicles, up to its Caliber, one or, at
  Lifestyles 5 and 10, two or three;
- Common Items and the Reserve against their limits. Ammunition paid in Common Items takes this
  mission's;
- upgrades per item (p214). An item's own upgrades, plus the 1 or 2 a traded-down pick brings,
  go only on it. Picks traded for upgrades make a pool for the category, which pays whatever an
  item's own don't cover and anything not installed yet. Upgrades and vehicle weapons spend them
  in the item they're installed in. Ammunition spends its cost per extra stockpile in the weapon
  it's for, and turning a weapon's first stockpile into it costs 1 upgrade (or 3 Common Items)
  less, in that weapon, or nothing for a first-stockpile choice (p322);
- weight, load and worn armor. Table 4.3 is scaled by the agent's Size (p219). DR and
  resistances stack; only the worst Defense and armor check penalty from armor or load applies (p220); a shield's Defense bonus adds. A helmet's armor check
  penalty applies to Vision checks instead (p235). Table 4.14's helmets, shields and other
  protective gear have a `slot` and are worn like armor; its true upgrades (trauma plates,
  tailoring and so on) have none, and change the piece they're installed in (p286–288);
- the best kit of each kind;
- Mechanisms per gadget housing against Table 4.66: owned items by id, Common Items by name. A
  Size set on a Mechanism gives a housing with none on record (a Common Item, armor) its Size, and
  overrules a printed one. A housing still without a Size is warned about. Kits print their Size
  as a word, which is read.

`deriveAgent` puts armor and load into Defense, Reflex saves and Speed, and exposes
`armorCheckPenalty` and a helmet's `visionPenalty` for the roll dialog. The agent's Size also
gives Table 5.13's modifier to Defense and attacks, as an NPC's does.

**On the sheet.** The Mission Gear panel (`panels/mission-gear.hbs`) is the record sheet's box
(p502): the gear itself, one line each, for items with a mission source (`MISSION_SOURCES`) and for
gear with no source yet, which is drawn fainter since it counts against nothing. A piece installed
in another item is left to its host. Each line has its own source select. The picks by category,
the team pick and the trades are the Gear Picks panel (`panels/gear-picks.hbs`, context from
`module/sheets/gear-picks-context.js`). The agent file's Gear tab draws it in a fold under Mission Gear. The Classic
Back has no room for it, so a button in the Mission Gear banner opens it in `GearPicksApp`
(`module/apps/GearPicksApp.js`), a document sheet over the agent that saves each change and redraws
with it. It reopens after a reload like the other windows.

**Rolls:**
- The check dialog has a **Gear** choice. Left on "the agent's own", a check with a Gear tag uses
  the best owned kit of those the check names (Security's Disable takes an electronics,
  mechanics, lockpicking or demolitions kit), or assumes other gear (a computer, a weapon) is at
  hand. Without the gear, a Gear check takes −4 and a Gear Only check fails. A kit adds +1
  (Grade II) and +5 to the cap (Grade III) (p103, p215).
- Checks with the ACP tag take the armor check penalty, and checks with the Vision tag a helmet's.
  A group check's preview counts both, and the agent's own kit, when it picks a team's roller.
- **Request checks** and **Gear checks** roll from the agent file's Gear tab (the tiles over it) or the Classic Front's check rows (`module/actions/gear.js`). They
  spend the Reserve and, for Requests, action dice; roll the delivery time from Table 4.5; and post
  a card.

**The GC's panel:**
- **New mission** sets the Caliber.
- **Raise Caliber** also gives every player's agent, logged in or not, 1 Reserve pick and 3
  Reserve Common Items (p223).
- **End mission** deletes every agent's mission-sourced items, with whatever is installed in,
  loaded into or housed in them. Possessions attached to them stay, detached. It then clears the
  agents' Intel Phase record (p224), after the GC confirms.
- **What End Mission and New Mission do** is a list of steps (`actions/mission-steps.js`). Each feature registers its
  own step during init with `registerMissionEnd` or `registerMissionStart`, ordered by `MISSION_END_ORDER` and
  `MISSION_START_ORDER`: lowest first, one after another, with steps that share an order run together. `endMission`
  and `newMission` keep only the confirmation, the Caliber and the mission count; the gear system's own steps are
  registered by `registerMissionGear`.
- Changing the Caliber re-derives every agent, since mission gear is checked against it.

**Readings of the book to know about:**
- The Size factors for carrying capacity (p219) skip Tiny. We give it ×1/2, the d20 figure the
  rest of the list follows, the same as Small.
- Trading a pick down is offered only in categories with upgrades (Security, Vehicles, Weapons),
  since the rule sits under "When upgrades are available in a gear category" (p214).

## Combat (M5)

**Rules** (pure, in `module/rules/`):
- `conditions.js`: the 44 conditions (p342–344) and the two defensive stances, each with its
  numbers, the conditions it implies (pinned → held → vulnerable), and how a repeat worsens it
  (fatigued twice is exhausted, shaken numerals add). `conditionModifiers` adds up a set of statuses.
- `damage.js`: the 17 damage types with their track, armor-piercing and stress; `reduceDamage` (DR,
  then resistance, with bruising); vitality and wounds; the Table of Ouch; standard NPC and item
  Damage saves; the stress and subdual thresholds.
- `hits.js`: what a hit does to an agent or NPC, as a plan: the new vitality, wounds, stress,
  subdual, injuries or scene damage, the report lines, the saves to roll, the statuses to add and
  the fluid Initiative. Special characters and standard NPCs share the per-type rules (bang, flash,
  takedown, bleed, blast and sneak attack stress, constructs, achilles heel). The dice come in as a
  function, so the tests drive them.
- `character.js`: what agents and NPCs work out the same way: temporary attribute changes from
  conditions and critical injuries, Defense, saves, Initiative, skill bonuses, and the combat
  profile (`system.combat`: base attack, Size modifier, armor and gear DR, the character's own DR,
  resistances, armor type and helmet). Vehicles carry an empty profile.
- `initiative.js`: Table 5.2, the end of a round (±10, reeling, forced Press), Press, Delay, Ready,
  Regroup, the static variant and tie-breaking.
- `combat.js`: cover, Size, range, recoil, Table 5.15's actions, `assembleAttack`, burst and
  Autofire hits, Table 5.4's critical misses and what a critical hit does to each kind of target,
  and Table 4.79's hang time.
- `grapple.js`, `stand-off.js`, `suppression.js`: grapple checks and benefits, multiple grapplers
  and the squares those leaving a grapple go to, the stand off's save, stress and cracking, and
  the square Suppressive Fire covers.
- `npc.js`: an NPC's numbers from its grades and qualities (see "NPCs (M6)" below).
- `bleeding.js`: what bleeding costs as a round ends (p342), and when movement counts as a move
  action rather than the bonus 5-ft. step (p328).
- `attribute-damage.js`: attribute damage (p19), what a score at 0 brings, a Con loss that takes
  vitality or wounds below 0, and cold and heat (p336, p339): the attribute each damages, armor's
  penalty against heat and the exposure that may cost a permanent point.
- `vehicle-damage.js`: Table 4.72 by vehicle category, each result's effect per failed save, the
  numbers a vehicle's harm leaves, and Table 4.73's fuel explosions (p291–293).
- `vehicles.js`: vehicles outside chases (M30): getting in and out, speed and Table 4.74, losing
  control, crashes and collisions, Tables 4.75–4.76, and a chase's range (p291–295, p336, p367).

**Conditions are statuses.** `CONFIG.statusEffects` holds the book's conditions instead of
Foundry's, so the token HUD and the sheets toggle them. The effects carry no changes of their own:
the data models pass `actor.statuses` (gathered before `prepareDerivedData` runs) to `deriveAgent` /
`deriveNpc`, which work out their numbers like everything else. Scores and Defense take them
directly (fatigue lowers Str and Dex, a vulnerable character loses a positive Dex bonus and dodge);
saves, skill bonuses and Initiative carry a `conditions` part; attack and skill rolls add theirs as
a card modifier. Timed conditions (stunned for 3 rounds) use Foundry's round durations, and
expired ones are deleted.

**Fluid Initiative** (`module/documents/combat.js`, `module/actions/initiative.js`):
- A combatant's count is its `initiative`. Its `system` (`module/data-models/combatant.js`) holds
  the round's pending Table 5.2 modifiers, filed under the source that gave them (a message id, an
  injury), plus Press, Delay, a Ready trigger and the conditions seen this round. Each source
  writes only its own key, so two clients recording different modifiers don't overwrite each other.
- Only a combatant's owner (or the GC) records their modifiers. Changes to other people's
  combatants happen where the change is made: the GC applying damage, or the GC recording a
  player's change to a card.
- Cards earn modifiers as they change: an attack's own (Kick, Called Shot, untrained once per
  weapon, slow and massive weapons), +10 for a Triumph, −2 per die on a critical miss, −2 or −5 for
  a failed save. The client that changes the card rewrites that card's entries, so a boost that
  turns a failure around takes its −2 away.
- Damage adds the wound modifiers. The Fluid Initiative window (a bolt on the tracker) has two parts:
  - **Initiative actions** (`module/actions/combat-actions.js`): Press, Delay, Aim, Brace, Ready,
    Regroup, Refresh, Joint Action, Anticipate and Diversion.
  - **Hand-recorded events:** terrain, Stand Off and "other".
  - Attacks record their own events, final attacks included, and so do skill checks' critical
    failures.
- Press and Delay work on the combatant's own turn and move the count at once. The update names
  the turn to keep, so the tracker hands the turn to whoever now stands there instead of following
  the combatant down the order and skipping those in between.
- **Ready** is a full action that marks the combatant (`readyRound`). Its Trigger button notes the
  count of whoever's turn it is (`readyAt`); a lower one becomes the count as the round ends, since
  the character has already had their turn. Cancel rolls the Reflex save (DC 15). An untriggered
  Ready lasts until the character's count next round.
- **Regroup and Refresh** take the whole round and need no conditions held. Refresh is
  `refreshRound`; any attack aimed at the combatant spoils it (`refreshSpoiled`). At their next count
  the GC's client posts a card whose button spends the owner's action die: vitality or 2 wounds for
  a special character, scene damage for a standard one.
- **Joint Action** is a Tactics (Int) check card carrying `jointAction`; Anticipate's Sense Motive
  card carries `anticipate`, and Diversion is a contest (`module/actions/contest.js`).
  - The active GC's client keeps what those cards set up in step as they're boosted. Joint Action
    sets the members' `jointLeader` / `jointRound`, and `_sortCombatants` puts them right after their
    leader in that round. Anticipate keeps an `anticipated` entry for the attack's Defense and
    threat range.
  - The same watch takes flat-footed off a target an attack hits, and spoils a Refresh.
  - Foundry only re-sorts the turns when combatants change, so `_onUpdate` re-sorts them as each
    round starts.
- **Actions per round:** `actionBudget` gives 2 half actions, 3 after a Press, none while reeling,
  1 while nauseated, and in a surprise round a single action. `takeAction` counts each action's
  Table 5.15 time against it as attacks, reloads and Initiative actions are taken
  (`system.spent` / `actions`). Going over warns rather than refusing, since final attacks and
  character options legitimately add more. The window's pips and the tracker's dots show what's
  left while the budget dial is at warn or enforce, and the owner or GC can correct them; at off, the
  default (M188), the count is kept for the rules that read it and nothing shows.
- **What stops an action:** `canAct` refuses a character with a `noActions` condition, one who
  didn't win the surprise round, and on their own turn one who must Press first. Attacks are also
  refused while paralyzed or held (except a grapple), bound (except a Kick), or terrified with
  nowhere to run. Skill checks are refused when the condition rules out the attribute or tag
  (paralyzed's Str and Dex, bound's Grasp and Hands-On). A player's token can't move while a
  condition holds it, only a 5-ft. step while prone, and no further than two Standard Moves while
  fatigued, exhausted or entangled (`preMoveToken`, from `system.travelled`). The GC's moves are
  never stopped.
- At the end of a round the GC's client applies the modifiers, held to ±10, before the next round
  starts, so it begins in the new order. A count at 0 or less reels (the statuses go on as the new
  round starts, after the old round's last turn has ended); 50 or more must Press, which the
  owner is told when their turn comes. Dying characters roll to stabilize and bleeding ones take
  their damage: 1 subdual, or 1d4 lethal if they attacked or moved that round (p342). Attacks mark
  the combatant as they post (`system.attacked`), token moves add up its squares (`system.moved`,
  from Foundry's `moveToken` hook), and one square is the bonus step, which doesn't count. Crouch,
  Drop Prone and Stand Up leave the token where it is, so gaining crouched or prone, or losing
  crouched, prone or sprawled, on the combatant's own turn counts as moving (p358, p362). The
  Fluid Initiative window shows a bleeding combatant's mark for the owner or GC to correct. The
  GC gets a summary card; each player who owns a combatant gets that combatant's own line, as a
  notice and a whisper. Turn events Foundry fires for turns it passes over when
  the order changes are ignored. Electrical damage that would send a combatant reeling knocks them
  out instead, for the minutes the count fell below 0 (p337). Drunk combatants on their feet stagger
  a square by the Deviation Diagram as each round starts (p343). A character who starts dying
  outside a fight gets a GC card to roll each round's d% with.
- **Telling players** (`module/actions/initiative-notices.js`). Every change to a count goes
  through a combatant update. The client that makes it works out, in `preUpdateCombatant`, which
  modifiers are new or gone, whether the count moved, and where a Ready trigger will drop it. It
  sends that under the `${SYSTEM_ID}Initiative` update option, keyed by combatant id. Every
  client's `updateCombatant` hook turns it into a notice for a player who owns the combatant,
  unless the combatant is hidden; the GC has the tracker. Updates that tell the player some other
  way (Press's note, the Initiative check's card, the round's end) set
  `${SYSTEM_ID}InitiativeQuiet`. Check cards and damage reports also print what they earn the
  count at the round's end (`fluidCostLine`), and the attack dialog shows the cost of the action
  and trick as they're picked (`attackFluid` in `module/rules/initiative.js`).
- **Keeping the turn.** Foundry keeps the turn's index, not its combatant, so any change that
  reorders the combatants (the round's new counts, a late Initiative roll, a boosted card, a Joint
  Action) runs through `keepTurn`. It writes the combatants with `turnEvents: false`, then puts the
  turn back on whoever had it. Without it, the round's last turn would end for whoever the new
  counts put in the last slot, and a reeling combatant would keep reeling for an extra round.
- **A round runs once (M149).** The combat's `settledRound` and `startedRound` flags, and each combatant's
  `turnStarted` and `turnEnded`, keep a round's end and start, and a turn's, from running twice when the GC steps the
  tracker back and on. Reeling waits on the combatant (`reelingNext`), not in a client's memory, and the round's end
  runs on the active GC's client, which a player's or a second GC's Next Round asks. Check cards carry the fight and
  round they were rolled in (`fight`), so a later change files no Initiative cost, and an attack card keeps what it
  charged the round (`attackCharge`) to give back if it's deleted. `applyDamage` plans and writes each hit in its
  actor's queue, so two at once don't overwrite each other.
- Initiative checks are check cards with no threat or error, boostable in their own round only.
  Ties go to the higher Initiative bonus, then a hidden d20. The GC's encounter menu can roll one
  check for all hostile combatants, or one per kind of opponent (p325), using the group's best
  bonus; boosting that card moves the whole group. Starting a fight with combatants who have no
  count asks the GC to roll for them first, since they'd otherwise be passed over in round 1.
- **Surprise round** (p325): before the fight, the encounter menu sets who won it (`surprise`
  flag). The fight then starts with a surprise round, in which `nextTurn` passes over everyone else,
  the tracker says so, and each eligible combatant has a single action.
- Everyone starts a fight flat-footed. Flat-footed and the one-round stances end as a combatant's
  turn starts, and flat-footed also ends when an attack hits them (p344). Reeling ends with their
  next turn, which they lose, so they stay flat-footed until the turn after.
- Fluid Initiative is recorded only in a combat that has started, looked up among the active and
  started combats rather than the one a client's tracker happens to show.
- The static variant is a world setting. It keeps only Regroup and "other" modifiers and holds
  counts between 1 and 20 + the bonus; Delay is refused and a Ready trigger moves no count (p327).

**Attacks** (`module/actions/attack.js`): the agent sheet's weapons (the Modern Agent tab, the Classic Front) and the NPC's Combat tab roll with a weapon or unarmed against the
user's target. Only the actor's owners may attack with it; the sheets grey the buttons out for
anyone else. The dialog asks for the action, a trick (Burst, Called Shot, Cheap Shot, Bounce),
cover, distance and the options Table 5.15 and Chapter 4 give. The card is a check card with an
`attack` part: the target's Defense plus cover is its DC, it has no cap, and it shows hits, cover
hits and the critical miss effects the dice allow. Standard NPCs can't activate threats unless
treacherous. A hit offers "Roll damage".

**Attack steps** (`module/actions/attack-steps.js`): what a feature does at a point in every attack is registered
from the feature's own register function, called at init, as `registerAttackStep(key, {order?, open?, chosen?,
ruled?, ready?, card?, targetBound?, rolled?, after?})`. rollAttack (`attack/roll.js`) keeps the core mechanics
(weapons, Defense, range, modifiers, the card) and calls the points by name, with one context object
(`{actor, weapon, target, profile, untargeted}`) that each later point adds to: `runAttackSteps(point, context)` for
the points that may stop the attack, `attackStepFields(point, context)` for the two that add to the card.
- `open`, before the dialog, once the weapon, round and target are known (after the caltrops refusal, before the
  attack bars): `duckbill` (weapon-quirks.js, `duckbillMisfire`), then `gladiators` (stand-off.js,
  `interruptsStandOff`).
- `chosen`, once the action, trick (`featTrick`) and fire `mode` are known, before Hurricane Kick's split, any draw
  or any cost: `teammateTrick` (strikes.js, Vitalize's `allies`), then `quirkBlock` (weapon-quirks.js).
- `ruled`, right after the rules' `effects` are final and before qualities, range and damage are read from them:
  `battleCry` (class-play.js). The context's `effects` is the attack's own object, so a step may change it, and
  `damageTypes()` gives the types the attack would deal as it stands.
- `ready`, once everything is worked out (after the ammo check) and before action dice, rule uses and shots are
  spent: `standOff` (stand-off.js, `offerStandOff`), then `thinkAgain` (guarding.js, `guardStandOff`). Adds
  `weaponName` and `distance`.
- `card`, after the costs, as the card is put together: a step returns fields for `card.attack`. With `targetBound`
  its fields go with the first target alone, and a Hurricane Kick's cards at other opponents leave them off (`kickAt`).
  The context adds `featTarget` (feat-rules.js `targetContext`, with `snakeFeinted`) and `applied` (the attack and
  damage rules applied). `vengeance` (hit-triggers.js, `takeVengeance`), then `snakeStrike` (hit-triggers.js, Snake
  Strike's die once the target is feinted).
- `rolled`, once the d20 is rolled and before the first card posts (not for a hang time's delayed check): a step
  returns fields for that card, and may add to `card.attack.notes`. `clockwork` (weapon-quirks.js, `errorGuard`).
- `after`, once a card or hang time note has posted and the action's time is counted, before the hidden status
  comes off and suppressive fire's final attack suppresses: `feint` (maneuvers.js, `feintAttackMade`), `stance`
  (stance-moves.js, `stanceAfterAttack`), `quirkRecord` (weapon-quirks.js, `afterQuirkAttack`), `tracer` (ammo.js,
  `revealedShooter`), `thrown` (weapon-handling.js, `afterThrown`, which may delete the weapon) and
  `firmpointGunner` (vehicles.js), in that order.

A stopping step returns `{stop: true, result}`, and rollAttack returns `result` (null when left out). One that only
warns for the GC returns a stop for players alone. Steps at a point run lowest `order` first, then in registration
order; since spycraft.js's register order isn't the attack's, each step whose place matters sets `order` (10, 20…).
The attack bars (`attack-bars.js`) stay a registry of their own, asked just after the `open` steps. Left in roll.js:
Favored Gear's set-aside refusal and This… is my Boom Stick!'s fire-or-club question (both before an explosive or
gadget is redirected), Hurricane Kick's split (its targets shape the cards posted), the next-attack and team-mark
modifiers, manual action's Initiative cost, the catch phrase, and an improvised weapon broken by an error.

The dialog starts from what the map and the round already say; the player may change any of it:
- **Aim and Brace:** an Aim trained on this target, and Brace while the character holds still.
- **Melee and flanking:** firing into melee (an able opponent next to the target) or out of it, and
  flanking (`flanking` in attack.js, from `standsOpposite`).
- **Cover:** ½ cover when the target holds a pinned hostage.

The attack then works out:
- **Defense:** the target's Anticipate dodge, smoke counted once at its thickest, and +8 when the
  attacker is blind to the target (invisible, or fixated elsewhere).
- **A thrown melee weapon** is a ranged attack throughout.
- **Laser damage** drops a die per range increment past the first.

On the card:
- **Criticals.** The damage card's critical counts the dice past the activation price
  (`criticalEffectDice`), so a henchman's surcharge buys nothing, and a critical injury's price
  follows bulletproof and gritty (`injuryPrice`).
- **Cover hits.** A miss into cover, or any hit behind total cover, still rolls damage. The damage
  card is then marked for the cover, and the GC's "Through the cover" makes the cover's Damage save
  against each shot (a selected token is the cover, and takes the damage) before the shots that
  get through reach the target.
- **Triumphs.** A Triumph's card gives the GC "Shake the witnesses": the opponents on the scene who
  could see it (not dead, unconscious or blinded), to confirm, take its stress and roll Resolve/Morale
  checks (p333).

The actions:
- Standard Attack, Autofire, Kick and Pummel.
- **Strafe** (p362–363) takes every targeted token. The dialog sets each one's square along the
  chain, nearest first, its distance (measured from the tokens) and its cover, and the squares
  strafed. The one check is made without a range penalty; each target's DC is its Defense + 2 per
  square + its own cover, raised by its own range penalty. Recoil is doubled. The card lists a hit
  or miss per target, and damage rolls once per target hit (a gatling lands 1 more per 5 over,
  p303). A critical lands on the one the attacker picks.
- **Cover Fire** (p358) fires 5 shots, within half the weapon's maximum range, and posts the
  target's Will save against 10 + the attacker's ranged attack bonus. The GC applies a failure from
  the save's card: the target is `suppressed` (−4 with attacks and skills) for a round, and failing
  by 5 or more says the attacker may make a final attack.
- **Suppressive Fire** (p363) fires 5 shots into an empty square within maximum range, which the
  shooter clicks on the canvas (`module/actions/suppression.js`). Its note keeps the square
  (`suppression` flag) until the shooter's turn comes round again, or until the note is deleted
  outside a combat, and every client highlights it. When an opponent's token (another disposition)
  moves into or through it, the active GC suppresses them for a round and says so, once per token,
  and the shooter's player is asked whether to make the final attack; yes targets the token and
  opens the attack dialog with it chosen.
- **Final attack**, after Cover Fire (1 action die) or through Suppressive Fire (−4, and the
  target is suppressed for a round, by way of the GC when the attacker doesn't own it). It uses 1
  shot and gets nothing from Aim. A gatling's lands 1 more hit per 5 over through Suppressive Fire.
- **Grapple** (p359–360, `module/rules/grapple.js`, `module/actions/grapple.js`), unarmed or with a
  1-handed weapon, against an adjacent target at most 1 Size category bigger. It posts a contest
  card (`module/actions/contest.js`): each side rolls Athletics (Str) from it with the ACP and Grasp
  tags, their conditions and armor, +4 per Size category to the bigger side, −4 for a second
  opponent, −2 while muting and −4 for converting damage. The rolls are ordinary check cards, so
  they can be boosted and their threats and errors activated. Once both have rolled the GC
  resolves it (ties go to the bonus, then a d20 each). A first check holds the target and leaves
  the grappler vulnerable, or pushes the grappler back flat-footed (sprawled on a critical). A
  check between grapplers wins 1 benefit, 2 on a critical; the GC picks them one at a time from
  those the statuses allow. Statuses, releases and mute are applied, and damage benefits (Injure,
  Sprawl, Throw, Use Weapon) post damage cards; the rest are reported. Who holds whom is an actor
  flag, and taking the held status off ends the hold. The dialog reminds a grappler that grapple
  checks are all they may take.
- **Grapples on the map (M24, p359–360)**, while the `mapReadingGrapples` setting is on and the scene
  has square grid. The system moves tokens itself (`module/actions/token-moves.js` `placeTokens`).
  Those moves carry the `spycraftForced` option, so they're never charged as the character's
  movement, and a drunk's stagger uses the same option.
  - Starting a grapple steps the winners into the target's square, onto the square of its footprint
    nearest each of them. A loser stays where they are, which counts as being pushed back.
  - **Escape Hold** ends every hold on the escaper. The GC clicks where they move to: 5 ft. or more
    away, within Speed. Escape or a right-click puts them in the first free square instead. Once no
    one is held, everyone but the leader of the hold leaves the square in Initiative order
    (`exitSquares`). Anyone left over waits for the GC to move them.
  - **Move** takes the winner and those they hold in their square to a square the GC clicks: 5 ft.
    away, or within Speed when every opponent is pinned (`moveReach`).
  - **Throw** puts the thrown character in an empty adjacent square the GC clicks, or the first one free.
  - **Grapple Second Opponent** posts a new grapple against an opponent the GC picks, from those beside
    the winner.
  - **Cooperative grapples.** A grapple card that's starting has a Join button for a controlled token that
    isn't in it yet (`joinBlock`). The joiner needs:
    - the target adjacent and at most 1 Size category bigger;
    - the same Initiative Count as the grappler, or one Joint Action with them (the GC is exempt);
    - no one else held already;
    - room under the target's grappler limit, where the smallest grappler sets it (`grapplerLimit`).

    Joining costs a full action. Once the side's roller has rolled, each joiner rolls Help from the card
    against the roller's result − 10, at least 15 (the contest kind's `cooperative`). Their synergy goes
    on the roller's card, and a helper's critical failure loses the check.
  - **Joining a hold in progress.** Grappling a target someone else holds asks whether to join the hold
    or grapple the target alone. Joining runs on the GC's client (`spycraft.grappleJoin`): the joiner
    holds the target and steps in, with no check. Every later check in that grapple puts all the
    target's holders on one side.
  - Players can't move a token while its character holds someone. Those in a grapple don't stop
    others moving beside them.
- **Stand off** (p361–362, `module/rules/stand-off.js`, `module/actions/stand-off.js`). Before an
  attack check against a special character from within CQB Range (or melee), their player (or the
  GC) is asked whether to spend 1 action die and 5 Initiative on a Reflex save against 10 + the
  attacker's base attack bonus, and may boost it. Success cancels the attack and posts a stand off
  card: everyone in it is vulnerable. Each combat round opens its Resolve (Wis) contest (a GC
  button does it outside combat); each side rolls with its best Resolve bonus. Resolving deals the
  losing side 1d6 + the winner's Wis modifier stress each; one whose stress passes a threshold
  cracks and chooses on the card to surrender or be attacked (−1 wounds and dying, or dead).
  Anyone may surrender, and a controlled token may join a side. It ends when one side is left or
  when a participant takes damage other than stress.
- **Hang time** (p302, `module/actions/hang-time.js`). A grenade, missile or rocket launcher,
  mortar, vehicular bomb or torpedo fired 2 or more increments out has its check held for Table
  4.79's rounds. The shots and fluid Initiative go at once; the card, worked out then, waits on a
  note and is rolled on the attacker's turn in the round the hang time ends, against a square's
  Defense of 15 (p331). The note has a button to roll it by hand. A terminal-guided weapon (the
  guided quality naming a laser, television or wire) must be aimed, and aimed again each round of
  hang time from the note's Aim button, or its check takes −20; each of those Aims takes off one
  increment's range penalty (p302). Fired within the first increment, an unaimed one takes the −20
  at once.
- **Indirect fire** (p302, p316). A weapon with the indirect fire quality, or a grenade launcher,
  offers "Out of sight" in the attack dialog. The attack then uses the Indirect proficiency with Int
  (`attackBasics`' `indirect` row), meets the target square's Defense of 15 with no cover, skips
  Tactical's fluid cost, and gives artillery its hang time. A forward observer's Tactics result, if
  entered, must reach DC 15 and caps the attack's result. A weapon only Indirect allows (artillery
  that's trained only) fires out of sight alone.

**Animations** (`module/actions/animations.js`, `module/rules/animation-preset.js`). With
Automated Animations active, an attack plays a JB2A animation (through Sequencer) from the
attacker's token to its target, or every Strafe target, after Dice So Nice lands the card's roll.
- **Which animation.** A-A looks for, in order: the A-A settings on the item, an entry in its
  Automatic Recognition menus matching the weapon's name, then the entry for the weapon's kind.
  The kind comes from the weapon's own `system.animation` key where it names one, set in the packs
  for weapons the category can't tell apart (a blowgun's dart, a crossbow, a rock, a boomerang, a
  javelin, a throwing axe, pepper spray, a stun gun, a garrote, a chainsaw, a scythe, tear gas).
  Otherwise it comes from the category and sub-category (`weaponKind`). Every handgun is a pistol,
  whatever it fires. The other kinds: SMG, rifle, sniper rifle (bolt-action), shotgun (a slug; a
  round of shot sprays as "Shotgun (shot)"), machine gun, flamethrower, grenade launcher, rocket
  launcher (missiles too), artillery (mortars, cannon). Melee and hurled weapons go by sub-category
  (knife, sword, axe, club, hammer, staff, flail, whip, spear, polearm, bow, thrown). Hurled
  grenades and bombs go by what they do: fragmentation and concussion, flash/bang, smoke, gas,
  incendiary (fire), a Molotov, a pipe bomb. Then explosive, and unarmed (knuckles too). Vehicle
  weapons go by their type.
- **The catalogue** (`module/rules/effect-catalogue.js`). Each kind is one row: its A-A database
  pick for the free JB2A and, where better, the Patreon one; a custom Sequencer path where neither
  database has the look, with a fallback used when `Sequencer.Database.entryExists` says the
  installed JB2A lacks it; the free JB2A's Sequencer path for the same look (for M163); what a
  charge does where it lands; and a melee weapon's throw past reach. Only a weapon that can be
  thrown switches (a knife on either JB2A; an axe, hammer or spear on the Patreon one). Any other
  keeps its swing (`switchType: "off"`), so a club never turns into an arrow.
- **The entries.** The first time the active GC loads a world with A-A, one entry per kind is added
  to A-A's menus, labelled "Spycraft Pistol" and so on. No weapon's name contains such a label,
  so only the kind reaches them. They have exactly the keys A-A 7's data models give an entry
  (`AA_SCHEMA_VERSION`, 5). Each is stamped `metaData: {name: "Spycraft", version, hash}`, the hash
  being of what it plays, after A-A's `readEntry` has filled it in. Automated Animations 7.1.0, the
  release for Foundry 14, has no `getMenu`, `setMenu` or data models: `aaMenus` then reads and writes
  each menu as A-A's own setting (`aaAutorec-<menu>`), with a UUIDv4 id per new entry, as A-A's own
  manager does. The install waits (up to 10 s) for JB2A to give Sequencer its database, since A-A is
  often ready first, so a custom path the installed JB2A lacks gives way to its fallback (`installedPath`). When `PRESET_VERSION` rises, the
  next load adds new kinds and replaces the system's older entries whose hash still matches what
  they shipped as (`planPresetUpdate`); version 1's entries carry no hash, so they're matched against
  `module/rules/animation-preset-v1.js`, its builder frozen as it shipped. An entry a GC edited, or
  made under the same label, is left alone, and one they deleted stays deleted. The
  `animationEntries` setting records `{version, labels}`; version 1's `animationPreset` number is read
  once to build it. With A-A's menus at another version, nothing is added or recorded and a warning
  is logged. Grenades and launched grenades use the Patreon JB2A's animations when it's active,
  and a thrown bomb otherwise. Since preset version 4 no entry explodes on arrival: the blast is
  drawn where its Region goes down (below), and a set charge's entry is only its detonator's flash.
- **How much.** A burst or Autofire repeats a ranged animation per round fired (up to 6), and Cover
  Fire its 5. A reach weapon's reach keeps A-A from treating a target in reach as out of it.
- **Hits and misses.** A-A is told which targets the card hit (`hitTargets`, with `playOnMiss`), so
  a shot at a target it missed flies past it. Each Strafe target is hit or missed by its own DC
  (`hitUuids`). A flurry's or a split trick's extra attacks each animate against their own card. A
  held check, Cover Fire and anything without an attack roll count as hits. A later boost or Chance
  feat doesn't replay the animation.
- **When.** With the system's "Animate weapons on" setting (`animateOn`) at "The damage roll", a
  hit's animation waits for the damage roll and plays on the targets hit. (A-A's own "Play on
  damage" is registered only for other systems.) Cover Fire animates at its target, and a held check's weapon animates
  when fired. Suppressive Fire's rounds go into its square through the system's own layer (below).
- A-A's chat message fallback, which guesses an item from any "Item." uuid in a message's flags, is
  stopped on the system's cards, so nothing animates twice.

**Weapon effects** (`module/actions/effects.js`, the "M157" half of `module/rules/effect-catalogue.js`). The
system's own Sequencer layer, for what A-A can't aim at or isn't told. It needs Sequencer and a JB2A module, not A-A,
and is the only code that uses Sequencer. Each verb takes points in pixels and sizes in squares, never a Region:
`projectile`, `burst`, `cone`, `mark` and `linger`. A failure is logged, never thrown.
- **To a spot.** A charge aimed at a square with no token (`aimArea`) flies there from the thrower
  (`animateThrow` in `animations.js`), as its kind's projectile (`projectilePath`). Suppressive Fire's 5 rounds fly
  into its square, spread over it (`animateZone`), and a Strafe's into the empty squares between its targets
  (`animateSweep`, `strafeGaps`), while A-A plays the targets themselves.
- **Where a blast goes down.** `placeArea` stamps each blast, cluster and cone Region with an `effect` flag: its look
  (`blastLookKey`: explosion, fire, flash or cluster; `coneLookKey`: fire or shrapnel), its dice at their highest,
  and for a deviated miss the weapon's kind. On `createRegion` every client plays it for itself (Sequencer's
  `locally()`): a blast at Ground Zero sized to its rings (`blastReach`), a cluster's bomblets scattered across it,
  a cone's jet or spray along it. A deviated miss first bounces from where it was aimed (the Region's `aimed` flag).
  A Region moved or redrawn later plays nothing. Every blast goes through `placeArea`, so demolitions, traps, the
  GC's explosion hazard and set charges burst too.
- **Scale.** By the dice's highest roll (`blastScale`): small to 40 (a fragmentation grenade), large to 60 (a
  satchel charge), huge past that. Large and huge explosions shake the viewer's screen; huge ones leave scorched
  earth for 8 seconds. The client setting "Shake and Flash for Blasts" (`effectsMotion`), or Foundry's
  photosensitive mode whatever ours says, turns shaking off and shows a flash/bang as smoke.
- **What's left behind.** A fire's squares loop flames, and a smoke or gas cloud a drifting plume or tinted fog
  across its circle, persisted on the scene and named `<system id>-linger-<Region id>`. The active GM plays them,
  again when a fire spreads or a cloud grows (`updateRegion` with new shapes), and ends them when the Region is
  deleted. On `canvasReady` the GM ends any whose Region is gone. A smoke or gas cloud's release also puffs where
  it lands. The world setting "Animate Fire, Smoke and Gas" (`lingeringEffects`) turns them off, and what's showing
  goes with it. The effects aren't masked to a Region's shape: a fire is drawn square by square, a cloud as one circle.
- **Flash, impact and movement (M158).** Played here in either setup, not through A-A's entries: A-A 7.1's source
  section can't turn toward the target, its target section plays on a miss too, and it has no token movement (nor
  has Sequencer 4.2 a MotionManager). `attackExtras` says what a kind gets. A firearm's muzzle flashes at the
  barrel's end (`barrelPoint`), turned toward each target, once a round (`flash`), unless a suppressor is fitted
  or built in (`suppressorFitted` in `weapon-quirks.js`); each target it hit takes a small strike as the round
  lands (`impact`). A long gun or heavy weapon recoils, a melee weapon or a blow lunges, and a target hit shakes
  (`move`, `MOTIONS`, `motionOffset`): only the token's picture moves, by about a tenth of a square, on each client
  (the system's socket tells the others), so nothing that watches movement sees it. A calm viewer (the client
  setting or photosensitive mode) sees no movement.
- **Marks (M158, `module/actions/attack-marks.js`).** Activating a critical hit on an attack card marks the targets
  it hit (`jb2a.ui.critical.red`); activating an error marks the attacker (`jb2a.ui.critical_miss.red`). The outcome
  before an update is kept on `preUpdateChatMessage`, compared after it (`newMarks`), and the client that made the
  update plays the mark. The world setting "Mark Critical Hits and Errors" (`effectMarks`) turns them off.
- **Attacks without A-A (M163).** `play` in `animations.js` decides who plays an attack: A-A when it's active, else
  this layer, never both. `ownLook` gives the kind's free Sequencer path (or a fallback the installed JB2A has), its
  options and a knife's throw; `shot` stretches a projectile to each target once a round, missing those not hit;
  `swing` plays a weapon's swing at the attacker as A-A 7.1's `meleeAnimation` does (turned toward a target in reach,
  anchored at 0.4, the attacker's width in squares × 5), past reach throwing a knife or moving the swing toward the
  target; `onToken` plays a stun gun's static. A charge's explosion is left to its blast Region. A weapon's "Animates
  as" select (`system.animation`) changes its kind in both setups.
- **Ammunition (M159).** The round loaded's `AMMO_KINDS` key (`ammo`, from `roll.js`) picks a look in `AMMO_LOOKS`
  (p322–323): a tracer's or flechette's own kind (an A-A entry tried after the weapon's own name, before its kind's),
  an incendiary's fire or an armor-piercing round's sparks as the strike, a non-lethal round's blue strike, a blank's
  flash alone, an illumination round's hanging light. Only a gun's rounds change its look.
- **Everything else (M162, `module/actions/table-effects.js`).** One-off: a heal's glow (`healTracks` and First
  Aid's scene damage), a vehicle's hit and its destruction (kept on `preUpdateActor`, played on `updateActor` by the
  client that made it), the ground crack under a fall or broken scenery. Lasting, kept by the active GM, persisted and
  named `<system id>-last-<what>-<id>`: a stunned or burning token's stars or flames (`shownConditions`, on effect and
  token hooks), a destroyed vehicle's smoke, a timed charge's blinking light (`chargeBlinks`, seen only by the GMs and
  the setter's owners). `refreshTableEffects` puts them right on `canvasReady`, on `deleteCombat` and when a setting
  changes. A gadget's laser or electric attack is its own kind (`weaponKind`).
- **The GC's controls (M161).** The Settings page's "Weapon effects" group, with a menu that puts the "Spycraft …"
  entries back as shipped (`resetAnimationEntries`, `planPresetReset`). The welcome card counts Automated Animations
  and socketlib as optional (`featureStatus` `full` and `extras`).

**Welcome card** (`module/chat/welcome-card.js`, `module/rules/recommended-modules.js`). The first
time the active GC loads a world, the GCs are whispered a card naming the free modules the system
makes use of, by feature: 3D dice (Dice So Nice) and weapon animations (Sequencer and either JB2A,
with Automated Animations and socketlib adding A-A's menus). Which modules are on is read each time the card is drawn, so
a feature's tag says "Working" or names what it still needs, and a GC's button opens Manage Modules.
The `welcomePosted` setting keeps it to once; `game.system.api.postWelcome()` posts it again.

**Session card** (`module/chat/session-card.js`). Each time the active GC opens the world, the GCs are whispered a note
with the GC panel's Start session button on it (flag `sessionCard`). It isn't posted while the chat's newest message is
already one, so reloads never stack two in a row. The card's button and the panel's both go through
`confirmStartSession`, which asks, then calls `startSession` for the agents in play. The button stays live on every card.

**Ammunition** (`module/rules/ammo.js`, `module/actions/ammo.js`): an agent's weapons count their
shots; NPCs' don't.
- A weapon stores the ammo code it was picked with (`ammoChoice`), the shots in it and the reloads
  left in the stockpile it came with (`shots`, `reloads`; null is full, so a new weapon comes
  loaded), partly used magazines from that stockpile (`partials`), the ammunition item loaded now
  (`loadedAmmo`, "" for that first stockpile) and one saying what the first stockpile is when it
  isn't standard rounds (`stockpileAmmo`, p322). Ammunition items linked to the weapon hold their
  own `reloads`, their stockpiles' worth when null, and `partials`.
- The attack dialog drops Autofire when the shots left allow no volley, Strafe below 9 shots,
  Cover and Suppressive Fire below 5, and Burst below 3, and holds volleys and squares to what's
  loaded. An attack needing more shots than are loaded is refused; otherwise the shots come off
  before the card posts, and the card shows what's left. Deleting the card, or Cover or Suppressive
  Fire's note, gives them back while the same ammunition is loaded; clearing the whole chat log
  doesn't.
- Reload (a button on the weapon's row) asks which stockpile to load from when there's more than
  one. A magazine, belt or drum weapon takes a full one, or the fullest part-used one when none is
  full, and the one taken out goes back to its stockpile (full as a reload, part-used as a
  partial). A single-fed weapon takes up to 3 loose shots. Loading a different ammunition first
  empties the weapon back into its own stockpile.
- End mission refills every weapon and ammunition item the agents keep.

**Special ammunition** (p322–323). An ammunition item's `kind` and `load` (hot-loaded or
subsonic) come from its name unless chosen on its sheet. What's loaded changes the attack:
- a round that prints its own damage, error/threat or qualities (launchers, mortars, cannons,
  gatlings) replaces the weapon's; a hot-loaded or subsonic round takes Table 4.81's damage for
  the cartridge named in the weapon's name;
- armor-piercing adds AP 3 (or +2), sabot bullets AP 10 (or +5); blank, frangible and hollow-point
  rounds lose AP; hollow-point and frangible double the target's DR; hollow points add 1d4;
- non-lethal deals subdual and gains takedown over 10; low-explosive is explosive; rock salt is
  lethal with 1d10 stress within 10 ft., subdual with 1d6 beyond, the stress on a card of its own;
- a blank does full, half, a quarter or no damage by distance; shot loses 1d4 per increment after
  the second and gives +1; flechette halves the target's dodge and Size bonuses to Defense;
- sabot shells stretch the range increment by half and illumination halves it; frangible loses 2
  increments of maximum range; a tracer gives +2 gear with Autofire; match grade's calculated shot
  adds Wisdom to an aimed, braced Standard Attack;
- high-explosive, HEAT and beehive rounds deal explosive damage (Table 4.62's footnote); an
  illumination round's hit deals fire of twice its dice with AP 30;
- beehive cones, cluster bomblets, chemical and gas rounds, smoke, white phosphorus, illumination's
  light, armor-piercing incendiary criticals and shot's splash are area effects (below); what's
  left (a non-lethal error made lethal, a tracer giving the shooter away) shows on the card as a
  reminder.

**Area effects** (`module/rules/areas.js`, `module/rules/contagions.js`, `module/actions/area.js`,
`module/actions/hazards.js`). Areas are Regions on the map (v13's and v14's, through `module/foundry-compat.js`:
see "Core versions"); the old measured templates are gone.
- *Blasts* (p345–347). An attack's damage carries an `area` from its weapon and round: a blast
  increment (the BLS quality's feet in squares, tripled by blockbuster, doubled underwater), the
  kind, and whether its misses deviate. A hit's damage card offers "Place the blast": the Region
  follows the mouse and snaps to Ground Zero (the square it lands in, or the increment × increment
  block nearest the point), reaching as many rings as the damage lasts. The Region is a polygon
  along the grid lines around every square the blast reaches (`blastSquares`, `squaresOutline`),
  the stepped shape of the radius diagrams (p346) rather than a true circle; its `origin` is the
  middle of Ground Zero, so it moves with the Region. `module/actions/area-rings.js` shades each
  ring as the diagrams do, palest at Ground Zero to deep orange at the last ring, in place of the
  Region's flat tint, and prints the damage in every square once it's rolled. It draws on the placement
  preview and the placed Region alike (the `rings` flag holds the increment, the last ring and the
  damage, null while aiming before the roll). Each number is rendered once and shared by its squares. An area card lists each
  token caught with the damage in its ring: full at Ground Zero, halved (rounded down) each
  increment out, rings counted 5/10/5 as the book's diagrams do. An object across several squares
  takes the worst. A dialog adds a contained blast's 2d6 per increment cut off and a harder Reflex
  DC (an airburst).
- *Saves and damage*. The GC's "Roll saves" asks each target's cover and movement, then rolls
  Reflex against the damage (half, at least 1, on a success; cover adds, movement adds +4 or +8
  unless toward the blast, and nowhere to go with less than ½ cover fails it) and Fortitude against
  being stunned for a quarter of the margin (p338). Agents and special NPCs get check cards they
  may boost; standard NPCs roll on the spot. "Apply to everyone" reads each Reflex card as it now
  stands, applies the damage as a blast hit, and clears the Region. "Count again" rereads the
  Region after the GC moves it. A blast's, cone's or cluster's damage card doesn't offer to apply
  it to the target alone, so nobody is hit twice.
- *Deviation* (p348). A missed attack with a launcher, mortar, flamethrower, heavy vehicle weapon,
  hurled explosive or caltrops gets "Deviate the miss": the distance die by range increments
  (Table 5.11, doubled for mortars and rocket launchers), a d8 on the diagram (1 carries on past
  the target, clockwise from there), stopping short of the first wall, and the damage rolled where
  it lands. With no target, the attack meets a square's Defense of 15. The deviation carries the
  aimed point itself, so a 2 × 2 Ground Zero aimed on a grid corner lands on one too.
- *Aiming at a square* (p331, p345, p348). An area attack with no token targeted is aimed on the
  map before its dialog opens (`aimArea`): the blast's squares and rings out to its farthest reach
  (its dice at their highest) follow the mouse, the spot is pinged for the table, and its distance
  fills the dialog. The spot rides on the attack card (`attack.aim`, with the scene) and its damage
  card. A hit goes off there without asking, and a miss deviates from there. Right-click skips
  aiming, and the user types the distance and picks the square after the roll, as before. A
  deviated area's Region keeps the aimed point (the `aimed` flag), and `module/actions/area-trail.js`
  draws a crosshair there and a dashed line to where it landed on every client, until the Region
  goes. The landing spot is pinged too.
- *Beehive* rounds fire a 90-degree cone from the weapon toward the target, starting in front of
  it. *Cluster* rounds attack each token in the radius with a fragmentation grenade at the attack's
  bonus against Defense 15; one who saves still takes the full 4d10 on 8 or less on the GC's d20.
- *Shot's splash*: the damage card's "Half to the rest of the square" hits the target's
  square-mates for half. *Armor-piercing incendiary*: on a critical, the attacker's "Incendiary"
  button spends 1 die and makes the damage fire.
- *Gas and smoke* (p348, p351, p353). Smoke and tear gas grenades, smoke, gas and chemical rounds
  and white phosphorus leave a cloud Region: the GC sets its density, the wind and whether breathing
  it harms (and for chemical rounds the contagion). It reaches its 2nd–5th increments at rounds 1,
  3, 6 and 10 (less in wind), lingers 2d4 minutes, then loses an increment a minute (faster in
  wind). Those inside smoke get a status by density (−1/−2/−4 with Vision checks, and the same
  Defense for and against them); breathing harmful smoke calls for Fortitude at DC 15 + 1 a save,
  or 1d4 lethal and no action. A contagion cloud exposes everyone breathing in it once.
  "Holding breath" and "Mask or air supply" are statuses: held breath lasts 2 × Con rounds, then
  calls for a Fortitude save each round (DC 10 + 1 a save) until the character breathes.
- *Fire* (p339–340). A blast of fire damage leaves a fire in its Ground Zero, and the Hazards tool
  on the Token controls starts one anywhere. At each new round the fire makes its Damage save with
  the surroundings' bonus the GC gave: 5 over burns it down to half, a failure spreads it 1 square
  + 1 per 5 failed (d8 directions from its edge) and adds 1d6, to at most 100. Anyone in a burning
  square takes its damage and, at 10 or more, saves (Reflex) against catching fire. A burning
  character takes their fire each round (the higher of theirs and the square's), saves against it
  (Will) to act freely, and is put out with water, a blanket, an extinguisher or rolling from the
  hazard card's "Tend" button. Any fire hit of 10 or more calls for the same Reflex save.
- *Acid* (p335–336). The GC's "Reflex saves against the acid" on an acid damage card rolls each
  target's save first, and the card halves the damage for those who made it. The acid then stays
  on the actor, halving at the end of each round and dealing the rest at the start of the next,
  until it's gone or washed off ("Tend"). 25 acid or fire from one source calls for a Fortitude save
  (DC 15) against 1 permanent Cha.
- *Illumination* (p323) places an ambient light as bright as day over its radius for its rolled
  burn in rounds.
- *Contagions* (p337, Table 4.70). Every disease and poison, with its onsets, DCs and effects. A
  cloud, a contagion damage card's "Expose to a contagion", or a chemical round exposes a
  character; the game clock runs the onset, then a Fortitude save (−1 per extra dose) either
  shrugs it off or brings the phase's attribute damage (the † part permanent, with as much stress),
  timed condition or lethal damage, and the next secondary onset. Special characters' saves are
  cards the GC settles; standard NPCs roll on the spot. Constructs are immune.
- *Timing*. The active GC's client moves every hazard on the combat's scene on as a new round
  starts (the combat's `_onStartRound`, before the first turn); outside combat, a hazard card's
  "Next round" does. Fire, acid and held breath act on everyone then. A combatant's own saves wait
  for their Initiative Count (`hazardsAtCount`, from `_onStartTurn`): a burning character's Will
  save to act (p339–340) and the Fortitude save against smoke (p351), each once a round. The end
  of the round makes the save to act for anyone whose count was passed over. Contagions follow
  world time.

**Damage** (`module/actions/damage.js`, `module/chat/damage-card.js`): the damage card holds one
total per hit, with a one-die boost each for lethal damage, and applies to the target or to
selected tokens. Applying builds a plan with `rules/hits.js` and applies it in one actor update,
then adds its statuses, posts one report with every roll, and rolls its saves:
- agents and special NPCs lose vitality, or wounds on a critical, and build stress and subdual. A
  critical injury the hit brings goes into the same update and report. The saves that follow (a
  big hit's Table of Ouch save, the stress and subdual thresholds, takedown, bleed, bang and flash)
  are rolled as check cards the player may boost; the GC applies a failed save's result from the
  card, and a severe injury's −9 wounds bring dying with them;
- standard NPCs make their Damage save on the spot against the scene's damage, with tough and
  critical dice, and every other save the hit calls for too (bang and flash, takedown, bleed);
- vehicles make an item's Damage save; failures break them and then destroy them by Size.

**Cold and heat** (p336, p339, `module/actions/attribute-damage.js`). Agents and NPCs store
attribute damage (`attributeDamage`: temporary and permanent points by attribute), which their
data models take off the scores; permanent damage lowers the lasting score too, though not the
skill points it gave. Failing the subdual save a cold or heat hit calls for fatigues the character
and costs 1 temporary Con (cold) or Str (heat); worn armor gives that save −2, −4 or −8 against
heat. Each hit adds to `exposure`, and every 50 points of it calls for a Fortitude save (DC 15)
against 1 permanent point. A score at 0 or below brings its condition (Con kills), and a Con loss
that takes vitality or wounds below 0 turns the rest into subdual or stress. Under the critical
injuries on either sheet, the damage can be edited (for surgery), and the exposure shows with an
"Escaped it" button. End mission heals agents' temporary damage and ends their exposure.

**Vehicle damage** (p291–293, `module/actions/vehicle-damage.js`). A critical hit that makes a
vehicle fail Damage saves rolls on Table 4.72 for its category, rolling again for results its
numbers show it can't take (no Turning left, no fuel, rotors gone, no cargo space). The result
applies once per failed save and goes into the vehicle's `harm`: lost Acceleration and Turning,
engine hits (25% off each MPH value), fuel, Lift's Maneuver error range, punctured tires, flooded
compartments, shattered rotors. The data model works out the numbers it moves and defends with
from them, and a Rating taken to 0 immobilizes it. Rotors and tires roll their own Damage saves.
Damage passed on to an occupant or draft animal comes as a damage card to apply to the tokens hit
(a second one for a standard NPC when armor-piercing lowers the save bonus first); a fuel hit on a
burning vehicle (its "On fire" box, or a fire attack) posts Table 4.73's explosion as one. A
vehicle Called Shot asks for the result instead, and its failed saves count for nothing else; the
attack dialog sets the Called Shot's penalty to −6 against a vehicle. The card's GC-only Reroll
takes the result's harm and damage cards back and rolls again without it. The vehicle sheet shows
the harm for editing and a Repair button.

**Two vehicle sheets.** Locked, both read as text; the edit switch shows the fields (`EditModeMixin`).
The crew, speed, fuel, damage and their buttons stay live. A vehicle with none of its columns typed
and nothing installed opens unlocked. The columns are read from `_source`, as typed.
- `ClassicVehicleSheet`, the default, has Record and Notes tabs. Its Record
  (`templates/actor/vehicle/classic/record.hbs`) leads with the record sheet's Vehicle box (p502):
  the vehicle, Size, Occ, A/T and MPH, then Def/Save, Cargo, Rng/Fuel and Qualities. Under it come
  its type, Complexity and Upgrades, then the crew, damage and upgrades boxes, the upgrades ruled to
  its Upgrades column. It extends `VehicleSheet`.
- `VehicleSheet` is Modern, one page, picked in Configure Sheet.

**Natural healing** (p335, p341–342, `module/rules/healing.js`, `module/actions/rest.js`). The
Rest button on an agent sheet (under the Classic record's Action Dice, or atop the agent file's
Field tab; M190) and the Rest button on a special NPC's Combat tab let time pass outside combat: the
minutes, hours or days, whether the character rested (light activity only), whether they slept
an hour or more, and for an agent whether they indulged an Interest (stress ×2 for an hour or
more, p55). A Treatment check applied today sets the first day's rate (×2, ×3, ×5, or none after an
error, p145, read from the patient's `medicine` flag); without one, a box stands for a check made by
hand (×2). Subdual a Speed Push, Power Lifting or Forced March cost stays until a rest with an hour's
sleep (p116–119). Resting brings back 1 vitality per Career Level
(an NPC's is the Threat Level) each whole hour and 1 wound each whole day. Stress and subdual wear
off whether or not the character rests, a point at a time at the rate of the Table 5.8 or 5.9 row
they stand at then. The fast healing quality doubles it all (p449). The GC may move the game clock
on by the same time. A card reports what healed.

**The GC's panel** adds End scene (standard NPCs lose their damage, scene-long injuries heal),
Deal damage (a hand-rolled damage card for fires and blasts) and Fall (see below).

**Readings of the book to know about:**
- A hit that takes vitality below 0 carries the rest over into wounds. The book only says damage
  goes to wounds once vitality is gone (p333), but the Explorer's Lifeline (p35) lets a hit stop at
  0 vitality with "all excess damage ignored", which only means something if the excess normally
  carries over.
- Shaken II takes 4 off the count when it arrives (p344) and also costs Table 5.2's −2 each round
  it's held (p326). The book prints both, so both apply.
- The 50+ massive damage save applies to a hit "of any type" (p333), so subdual and stress hits
  call for it too. The 25–49 save doesn't name a type and is kept to lethal hits.
- Strafe's +2 Defense steps by square along the chain, empty ones included, as the book's diagram
  says (p363), though the text says "each target opponent".
- Table 5.2's "critical miss or failure" costs −2 per die on any check's critical failure, not just
  an attack's.
- Flanking is worked out from where the tokens stand. A teammate able to fight counts when they're
  directly opposite the target (the line from the attacker through the target's middle runs into
  their square) and within CQB Range (p343). The `flanked` status is only a marker. Uncanny Dodge's
  "never flanked" is the `neverFlanked` feat effect (the Explorer's, Intruder's and Triggerman's
  classes grant it), which turns flanking off against them (`neverFlanked` in attack.js).
- A character used as cover (a hostage) takes the hit's damage and saves with their Con score as
  the cover's Damage save bonus (p347). Damage that penetrates passes through to the target in full.
- A Called Shot ignores "damage reduction provided by armor and other gear" (p357). An NPC's
  damage reduction quality is its own toughness (p449), so it still counts.
- A standard NPC stunned or blinded by bang or flash takes the 1d4 stress as a Damage save against
  stress, since stress and subdual build its scene damage like anything else (p334).
- A standard NPC's stress and subdual have no thresholds of their own. That's the book's rule:
  they're damage like any other, which calls for a Damage save and knocks it out when one fails
  (p334, p454). Each damage type's stress is taken "each time he makes a Damage save" (p336–342).
- Table 5.2 says electrical damage costs its whole amount in Initiative; the damage type's
  description says half, on a failed save (p337). The description wins, as elsewhere.
- Delay moves the count outside the ±10 limit, as the book's own example does (p358).
- Autofire applies all three of the book's limits: 6 shots left at least, 10 volleys and a third of
  the shots left, and a gatling's 25 shots a volley (p356, p303). The last is always the tightest.
- A gatling's extra Strafe and Suppressive Fire hits (1 per 5 over, p303) have no cap, as printed.
- A stand off cracks a participant when its stress passes a multiple of their Wisdom, standard
  NPCs included (p362). The stand off's own stress doesn't end it; other damage does.
- An engine hit rounds each MPH value down after taking off 25% (p292).
- The vehicle tables list Colossal below Gargantuan (Tables 4.73 and 4.75, p293–294). Table 4.73
  is encoded as printed, and a Gargantuan vehicle's tire gets Colossal's +6.
- Alcohol and propane explode as gas; diesel, fuel oil, nuclear fuel and batteries can't (p292).
  Unique fuel is left to the GC.
- Hurled explosives deviate on a miss: Table 5.4's hurled critical miss "goes wild" by its deviation
  (p332), though the hurled weapons' text doesn't say so.
- A smoke grenade prints the radius its cloud reaches ("25 ft. radius"), read as 5 increments of
  a square each. Gas ammunition's cloud is basic blister agent that blinds in both phases (p322).
- A fire that spreads grows by 1d6 once for the round, however many squares it takes (p339).
- The Reflex save against catching fire is also made by anyone a fire attack hits for 10 or more,
  since that much fire is then burning in their square.
- Fire damage lands as each round starts (p339). Only the saves the book puts at the character's
  Initiative Count wait for it (p340, p351). Holding breath's save stays at the round's start, as
  printed.
- Stress wears off at the rate of the stress condition held (p341). Without one, it follows the
  highest threshold its total exceeds, and below the first it goes at the first row's rate, as
  subdual does in the book's example (p342). Shaken numerals add up (p344), so a numeral isn't
  tied to one threshold. As stress falls, shaken is held to the thresholds still exceeded (shaken II
  over 2 × Wis at most), and drained ends below the fifth.
- An indirect fire attack targets a square (p302), so it meets Defense 15 whoever stands there,
  and the target's cover doesn't count.

**Areas, items and vehicles (M21):**
- *Ricochet* (p348): a deviating shot that a wall stops asks the obstacle's Damage save; at +10 or better a
  successful save sends it on in a direction from the Deviation Diagram for half the distance left
  (`ricochet` in `module/actions/area.js`, `RICOCHET_SAVE`, `ricochetDistance`).
- *Contagion spread* (p337): a running contagion remembers its delivery (a gas cloud's is inhalation, a weapon's
  or syringe's contact). `spreadsBy` says a contagious one carried through the air spreads by air, any other by
  touch. Each hazard round counts the rounds each breathing character stays within 100 ft. of an airborne
  carrier, and the tenth in a row exposes them (`airborneSpread`). A grapple's hold and an unarmed hit pass the
  touch ones each way (`spreadByTouch`).
- *Damaged items* (p226, p335, p339): every gear item keeps `failedSaves` and so its `condition` (intact,
  broken, destroyed by Size). Fire and acid damage cards offer the GC "Items' saves": tick the target's items,
  each rolls its Damage save against the damage (a critical doubles failures). Acid on an armored character
  rolls a d6 for armor or clothes; on the clothes, or on armor that fails its save, the worn armor's DR
  doesn't count (`ignoreArmorDr`, the HitTarget's `combat.armorDr`).
- *Vehicles* (p291–293): `occupants` (besides the driver), `cargoAboard` and `draftAnimals`. Dropping an actor on
  the sheet makes it the driver, then an occupant. Table 4.72's cargo, occupant, gear and animal results are
  rolled again when there's none aboard (unknown counts as present), and a passed-on occupant hit names a
  random occupant as its target. Since M121 the cargo is items too, the gear is what's fitted, and a vehicle
  seats no more than its Occupancy ("Vehicles (M121)").
- *Self-guided weapons* (p302, Table 4.78): `selfGuidance` reads GPS, IR (infrared), radar or sonar from the
  guided quality. The attack dialog's lock-on check fires nothing and rolls no damage, against 15 for GPS or the
  target's Defense standing in for its signature; a shot without a successful lock on that target takes −20
  (`findLock`, the shot's `lockFrom`). GPS takes no range penalties and its misses deviate 100 times as far.
  Nothing smaller than Large can be targeted.
- *Adjusted fire* (p302): an indirect attack card offers "Adjust fire" to the selected forward observer, a
  Tactics (Int) check against 15; each success adds +1 morale to the attacker's next indirect attacks on that
  target, up to their Wis modifier (`adjustFireBonus`, the attacker's `adjustFire` flag).

**Reading the map (M22):** `module/actions/map-reading.js`, with the pure parts in `module/rules/map-reading.js`.
Each part is a world setting (`mapReadingCover`, `mapReadingBlastWalls`, `mapReadingBlastMoves`, `mapReadingTerrain`,
`mapReadingSurfaces`, `mapReadingLight`, `mapReadingOccupancy`, `mapReadingOdds`, `mapReadingFleeing`), on by default,
and each only starts things off: the dialogs stay editable.
- *Cover* (p347): the attack dialog's cover starts at what walls give, corner to corner: from the attacker's corner
  that sees most, 1 to 4 hidden target corners are ¼, ½, ¾ and total cover (`wallCover`, `coverFromCorners`).
- *Blasts* (p345): a blast doesn't catch a token a wall shields from where it went off (`shieldedFrom` in
  `areaTargets`).
- *Blast saves* (p338, p347): the saves dialog starts each target's cover at the corners of their token a wall hides
  from where the blast went off (`blastCover`, under the cover setting). Its movement starts from their most recent
  Initiative Count (`blastMoves`, `blastMovement`): a combatant keeps the round's `moveKind` (one or two Standard
  Moves are a half action move, a Run or Withdraw a full one, `moveKind` in `module/rules/areas.js`), `moveFrom` and
  `moveTo`, and `roundEndReset` keeps them a round longer as `lastMove`. This round's movement counts once their count
  has come or they've moved, last round's otherwise. "Toward the blast" starts ticked when the move ended nearer the
  blast than it began, judged by where it ended rather than where the token stands now. Cover and "toward" are read
  only for tokens on the scene the canvas shows, whose walls are the ones Foundry can test, and not for a cluster
  munition, whose bomblets fall anywhere in its radius.
- *Terrain* (p208–209): a Region's or the scene's sheet has a Terrain select (a flag); rolls read the first Region
  there that names one, else the scene's, for the `terrain` condition.
- *Special surfaces* (Table 5.3, p327): a Region's sheet has a Surface select (a flag, `SURFACES` in
  `module/rules/movement.js`). A scene's sheet has one too (M24), for everywhere no Region names a surface; a Region
  may name plain ground to clear it. On a square grid, a token's move walks the squares it enters (`moveSurfaces`, the
  costliest surface under its whole footprint for one larger than a square), and each one on a surface costs that
  surface's Speed per 5 ft. (`surfaceCost`), a diagonal step its 5/10 rule share. The extra feet go into `travelled`, so
  they count toward a Standard Move, a Run's reach and a stance's limit, and a 5-ft. step into mud is a Standard Move.
  Each move a surface slows costs Table 5.2's −2 (p326), filed under the `surfaces` source, up to one for each
  movement action the round takes (`terrainPenalties`, the combatant's `slowedMoves`), counted again on every move, as
  a later move on plain ground may add the movement action an earlier slowed one needs. Stepping onto wire, ice,
  knee-deep water, a step over 5 ft., a small window, a ladder or stairs posts a note to the mover and the GC with the
  save or check the surface calls for; going on across it doesn't post another. Ice's and knee-deep water's Balance
  check and a high step's Climb check open from the note's button (`surfaceChecks` flag, M142).
- *Light* (Table 5.14, p353): the scene's darkness and the light sources reaching a point set the ambient light;
  Vision-tagged checks take its modifier, and a target's Defense its bonus, which low-light vision ignores but in
  pitch black. The `light` condition reads it too.
- *Odds* (p174): able tokens of each side (friendly against hostile) give the `odds` condition its ratio.
- *Occupied squares* (p328): players can't end a move in a square an able character holds, but Closed Stance may
  end in an opponent's (p186).
- *Fleeing* (p344): a terrified character whose every neighbouring square is walled off or taken is cornered, and
  makes no attack.
- *Senses* (Table 5.14, p352–353, M53): the visual and hearing range increments, the scene's weather and the noise
  where the roller stands. See "Sight and hearing" under M53. Scent stays the GC's.

**Targeting readout:** `module/actions/targeting.js`, the estimate in `module/actions/attack-estimate.js`, and the pure
parts in `module/rules/targeting.js`. When a user targets tokens, their own canvas shows a line from their token (the
first they control with an actor, else their character's) to each target. Each line carries the distance, and beside
each target is a panel with one row per carried weapon plus unarmed. A row is a plain Standard Attack: the bonus
against the DC (Defense + cover), the natural roll needed, the hit chance, the situational modifiers (range with its
increments, melee fire, reach, flanking, cover, the target's and attacker's conditions, automatic feats) and warnings
(out of range or reach, empty, no lock, and the attacks `rollAttack` refuses: the wrong kind underwater, a
self-guided weapon at a target smaller than Large). When no natural roll reaches the DC the row says so rather than
"needs 20+". A target in a Gladiators Stand Off the attacker isn't part of gets a note, as the attack refuses it.
The best usable row is starred. Nothing is synced, and a client setting
(`targetReadout`, on by default, on Game Control's Settings page) turns it off. A world setting,
`targetReadoutDefense` (on by default, in the Settings page's GC-only fight group, under What players see and do), keeps targets' Defense secret.
With it off, players' rows show the bonus and its modifiers but no DC, roll needed or chance, and the best row goes
by bonus. The GC always sees everything. Targets the user can't see are left out.
- *Sharing with the attack:* `rollAttack` and the estimate read the same `targetSituation`/`weaponSituation`
  (distance, a chase's range in place of the map's, aim, hiding, melee, cover from a hostage and walls, Reach,
  flanking), the same `inReach` (Melee Range
  measured edge to edge, so a Large target next to the attacker is in it), the same refusals (`tooSmallToGuide`,
  `barredUnderwater`), the same `defenseFor`, and the same `attackOptions`, which builds every `assembleAttack`
  option that doesn't come from a dialog-only choice; `rollAttack` spreads it and adds its own. `targetSituation`
  works flanking out once per target and kind of attack, since it scans every token.
  `tests/foundry/targeting.smoke.js` rolls the dialog's defaults and checks the card's bonus and DC against the
  estimate.
- *Drawing:* the lines are `PIXI.Graphics` in a container on `canvas.controls`, made on `canvasReady` and destroyed on
  `canvasTearDown`. The labels are HTML in `#hud #measurement`, placed with `--position-x/-y` and `--ui-scale`, as
  core's ruler places its own, so they follow pan and zoom. `refreshToken` redraws the lines every frame of a move,
  and the numbers are worked out again (debounced) once things settle: after a move, a target or control change, the
  attacker's items, the effects or data of any actor with a token on the map (anyone's condition can change who's in
  melee or flanks), walls, or the combat.
- *Left out:* dialog choices (tricks, called shots, tradeoffs, the GC's modifiers, feats that need a box), Autofire
  and Strafe, and thrown melee weapons (a melee weapon beyond Reach is marked out of reach).

- *Special attacks (M197):* the foot of each readout has buttons for Grapple, Disarm, Cover Fire and Coup de Grace. The
  pure choice is `targetActions` (`module/rules/target-actions.js`); `readoutActions` (`module/actions/target-actions.js`)
  reads the actors into it. The estimate gives it each weapon's `kind` and `maxFeet`, and `estimateTargets`' entries carry
  their `situation`. A button is hidden when the target is out of its reach or range (Grapple: too big; Cover Fire: no
  firearm with 5 shots, or the target engaged in melee; Coup de Grace: not adjacent). One that's shown is greyed, with
  every reason as its tooltip, when `actionRefusal` or the Stand Off refuses it, a Disarm's target holds nothing to
  disarm, or a Coup de Grace's isn't helpless (Curb Stomp's, sprawled). It's `aria-disabled`, never `disabled`, so it can
  be hovered, and a click warns the reasons. A live one makes its target the only one and opens `rollAttack` with
  `preset.action` and the readiest weapon that reaches (`byReadiness`: in hand, unarmed, then to be drawn). Only for an
  attacker the user owns, and only between agents and NPCs. Suppressive Fire is aimed at a square (p363), so it stays in
  the dialog.
- *Reach:* `measuredFeet` (`attack/situation.js`) is a distance as Melee Range measures it, edge to edge. `inReach` uses
  it, and since M197 so do a Grapple, a Clobber and a melee Disarm, so an adjacent Large target counts. The dialog lists a
  Coup de Grace only on an adjacent target (p358); who may take one is in `attack/coup.js`.

**Vehicle crew card:** `module/actions/vehicle-crew.js`, template `templates/hud/vehicle-crew.hbs`. When a user selects
a vehicle's token, their own canvas shows a card beside it with the vehicle's seats and everyone aboard (`aboardOf`,
driver first and marked, with their Dex). Clicking a name opens that actor's sheet, if the user may see it. Getting in
and out stays on the vehicle sheet. It's drawn the way the targeting readout's labels are: HTML in `#hud #measurement`,
placed by `placeReadout` and kept to the screen by `visibleCanvas`. The card takes pointer events, but its container
doesn't. It's rebuilt (debounced) on a control change, or a change to the vehicle or anyone on the card, and moved
on pan or a token move. Nothing is synced. A client setting, `vehicleCrewCard` (on by default, on Game Control's
Settings page), turns it off.

**Known simplifications:**
- A blast's saves dialog starts from the map (see "Blast saves" above), but whether a target can move into the next
  ring ("Can't move away") is the GC's. So is whether a move counts as toward the blast, which the book leaves to the
  GC's discretion. A body smothering a blast is the selected token, offered in the blast's dialog (p345). Fire 10 ft.
  below a character is the GC's. Self-guided weapons' infrared, radar and sonar signatures are the target's Defense,
  and their freedom from vision penalties is the player's to apply.
- **Combat rounds:**
  - **Diagonals:** the system's grid counts them by the 5/10 rule (`system.json`'s `grid.diagonals`,
    ALTERNATING_1, p327), each token move starting the count afresh as one move action would.
    - A world that saved its own diagonal rule keeps it.
    - Foundry counts a step that rises in elevation as it moves a square as a diagonal. A straight step onto a ladder
      or stairs square counts in the 5/10 tally too (`surfaceCost`, M142), so every other one costs a square more.
  - Terrain's −2 comes from the special surfaces Regions or the scene name (see "Special surfaces" above).
  - Whether a terrified character can flee is read from conditions that hold them in place, and from the map
    when the GC lets it (M22).
  - **Fixated** (M24, p343): the character is blinded and deafened toward everyone but their source
    (`unfocused`, `effectsToward` in `module/actions/conditions.js`).
    - Other attackers gain +2, and the character is vulnerable to them (`exposedDex` and no dodge).
    - Their Vision and Hearing checks take blinded's and deafened's penalties and caps unless aimed at the source,
      and Language checks aimed at them by anyone else take −20 to the cap.
    - Their targets other than the source gain +8 Defense (`sightDefense`).
    - Blinded's halved Speed doesn't apply.
    - The source comes from a captivating NPC (p448), or from the dialog the token HUD opens when fixated is
      switched on. Without one, the character is blinded and deafened to everyone.
  - **Hidden** (M24, p344): switching it on from the token HUD asks whom it hides from, starting with the
    user's targets, and no one ticked means everyone (`askStatusFocus`, `SpycraftActor.toggleStatusEffect`).
    Only those it hides from treat the character as unable to stop them moving beside them or to take their
    square.
  - A Joint Action's "any order" is the order the tracker gives.
- The fires the system keeps pierce armor as burning gasoline (AP 12).
- Grapples move tokens (M24), but some of it stays with the GC:
  - characters left waiting in a grapple's square once its neighbours fill;
  - the defending side's helpers before a grapple starts;
  - a participant who "helps another escape";
  - what Manipulate Gear's "something else" does (M53 handles power, uses and buckles).
- Underwater's bends, euphoria and pressure damage depend on depth and time below, which the system
  doesn't track; they're the GC's.
- The adjacency stop and a Run's reach are checked only for players' moves on square grids; the GC
  moves freely.
- A standard NPC hit by cold or heat makes its Damage save and takes no attribute damage, since it
  makes no subdual save.
- Damage to cargo and vehicle gear, and a blast's extra occupants, were reported and not applied until M121, which
  rolls the items' saves and picks the occupants ("Vehicles (M121)").

**Combat rules that don't read the map (M15):**
- `module/rules/movement.js`: `movementAction` (a step is free, Speed a half action, 2 × Speed a full
  action or a Withdraw, more a Run up to 3 × Speed in full armor or 4 × otherwise), `adjacencyStop`
  (p328). A combatant records the half actions its movement has been charged (`movedHalves`) and a
  Withdraw (`withdrawing`); the mover's client charges the difference as the token moves, and a Run
  leaves the runner flat-footed (unless `runFooting`). A player can't move past a Run's reach, on past
  an opponent able to act, or (beside one) more than a step without a Withdraw.
- Withdraw is a Fluid Initiative button. Standing up (losing prone, sprawled or crouched in combat)
  leaves the character flat-footed (unless `standUpFooting`).
- Coup de Grace (p358) is an attack action against a helpless target: a knockout, or a free critical
  (`freeCritical`) whose damage forces a Fortitude save (10 + damage) or death (−10 wounds).
- Underwater is a status (p351): the penalty by Athletics ranks with attacks (not unarmed), Reflex
  saves and skill checks but Swim; melee error +2, and a melee weapon that adds Str deals half damage, rounded up; only unarmed, melee and
  explosive attacks; and the blast dialog's underwater box. Aquatic NPCs ignore it.
- Suffocation (p351): a failed held-breath save drops a special character to 0 vitality or knocks
  anyone else out; next round they breathe if they can, else drop to 0 wounds and start dying.
- Terminal Situations (p352): a button on Game Control's Mission page; the opponent spends 1 action die and the victim
  falls unconscious or drops to −9 wounds, dying.
- Fixated keeps its source (`statusFocus`) and blinds the character to everyone else; hidden may name
  whom it hides from (`hideFrom`, `hiddenFrom`).
- A failed attack or skill check by someone in a Joint Action ends it, and the round's remaining
  actions of everyone in it (p360).
- Grapples: Disarm drops a weapon (no longer carried), Draw Weapon picks one up, and grappling a
  second opponent or holding two costs −4 (p359).
- The system's scenes default to 5-ft squares (`system.json` grid), as the book's are (p327).
- Maneuvers (`module/rules/maneuvers.js`, `module/actions/maneuvers.js`): Bull Rush, Feint, Taunt, Threaten, Tire and
  Trip as contests from the Fluid Initiative window, each side's check from the table, Size's +4 a category where it
  counts, and the outcome applied on Resolve (statuses, damage, pushes and next-attack bonuses since M64). The acting
  side's check carries the maneuver as its action, which feats' conditions read. A Feint can't succeed twice on one
  target a round. Disarm isn't among them: it's an opposed attack check, made from the attack dialog since M29.

## What skill checks do (M26)

Some checks change the body or a patient once they settle. Two hooks carry this, so `check.js` and the
check card import none of the features:
- **Situations** (`registerCheckSituation` in `module/actions/check.js`; several may serve one check, run by
  `order`). The key is "skill.check" for one check, `skillChecks(skill)` ("skill.\*") for every check with the skill,
  typed or untyped, or `ANY_CHECK` for every typed check (every check, untyped too, when registered `untyped`). A
  situation is given the roller, a SituationContext and the check's "skill.check" (null for an untyped check). After
  the roll dialog, a check's situation reads the patient (the targeted character, or the roller), the restraint or
  the load. It returns the DC, used only when none was typed and the GC's request names none (the first set wins;
  `adjustDc` changes a typed one), plus the unnamed `modifier`, error range and cap (summed), `modifiers` (each
  `{label, name?, type?, value}`, listed in turn and stacked as feats' are: Stone Cold's, a pose's Profession bonus),
  `addedDc` (summed) and `pendingDc` (a notice shown when the check goes out with no DC yet), a line for the card
  (joined) and more card state (merged). It may ask what's being treated (`chooseOption`), or call the roll off with a
  warning, which stops the rest. A group helper's or a conflict's roll runs only the situations registered
  `everyRoll`; `rollQuickCheck` only those registered `quick` (given `quick: true`, `aimedAt`, a contest's `opponent`,
  the check, the rules); `previewCheck` only those registered `preview`, which answer at once and ask nothing (the
  dialog's Table 7.1 odds, a group's team roller). `rollSkillCheck`'s `parts` are merged after the situations.
- **Dialog parts** (`registerCheckDialogPart`): a feature's own controls in the roll dialog (a template
  beside the DC, or with `slot: "options"` among the ticks under the Advanced fold (M184), a `section` template of form
  groups of its own in the fold's "This check" group, a hint, a `render` that wires them and may add to the read-out's
  bonus and Table 7.1 odds), such as the DC tables' button. `module/actions/check-dialog.js` fills the read-out and
  counts the fold's changes after every part's `refresh`. The Knowledge, save and attack dialogs (M185) use the same
  pieces through `wireQuickDialog` and the `spycraft-check-readout` partial; the attack's read-out starts from the
  targeting readout's estimate (`module/actions/attack-dialog.js`), and its fold keeps its own `attackAdvancedOpen`. A
  control that starts set as standard says so with `data-standard` (the attack's Finesse box). `applies` and `context` are given the dialog's
  input: the roller, the skill, the checks offered, the request, the tags gained, the conflict and the group.
- **What the dialog shows by check** (M187): the player picks no mode. `checkModeFor` takes the row's own (an untyped
  check's is active), and only a GC's request or a group forces another; the mode note under the check says when the
  roll would post blind. A control marked `data-option` (crossCheck, useDisposition, gearGrade, bribeInstead, buildSize,
  hailMaryActive) is shown as `checkOptionsShown` (`module/rules/check-options.js`) says for the chosen check, with the
  same tests the roll makes; `wireCheckOptions` hides it and puts it back to its standard value before the read-out
  and the fold's count. Forte is one box (only one counts, p100). The named modifier fields, Doubled action dice and
  the attack's Threat range + and Error range + went: the game counts their sources (kits, conditions, ranks, rules,
  `doublesDice`, a weapon's `addedError`), a GC's request still brings a discretionary modifier, and one unnamed
  Modifier takes the rest.
- **The modifier guide** (M187): `modifierGuide(kind)` (`module/rules/modifier-guide.js`) gives each roll dialog's
  rows (what, how much from the rules' own constants, the page, and whether it's counted, typed or a box under
  Advanced); `guideRows` words them and the `spycraft-modifier-guide` partial draws them as a fold under the Modifier
  row in the skill check, Knowledge, save and attack dialogs. `wireModifierGuide` opens it as the client setting
  `modifierGuideOpen` says; it holds no field, so the Advanced fold never counts it.
- **Folds beside the fields (M196).** `.spycraft-check-dialog__main` holds the fields and the read-out; the guide and the
  Advanced fold follow it. `fitFolds` (`module/actions/check-dialog.js`) names the open folds the screen has room for in
  the root's `data-beside` and sets the window's width. There the `details` is `display: contents`: its summary stays in
  the first column, where it was clicked, and `::details-content` takes a column of its own. A browser without
  `::details-content`, or a screen without the room, keeps the content under the summary. `formDialog` never opens wider
  than the screen. Other wide forms use `.spycraft-form-columns` and `__column` (`styles/rolls.css`).
- **Card fields** (`registerCardFields` in `module/chat/check-card.js`): a provider is given the roller, the card's
  state and, for a skill check, what its roll knows (`{featRules, rules, ruleContext, ticked, quick, usesLeft}`; `{}`
  on any other card), and returns fields for the new card, which the state rolled overrides. `rolledFromDialog`
  tells a check rolled from its dialog. The features' fields:

  | Field | Module | Rule |
  | --- | --- | --- |
  | `rerolls` | actions/rerolls.js | Perfect Skill Mastery, Meticulous (p87, p202) |
  | `threatCuts`, `declared`, `skipped` | actions/sure-success.js | Shill, Long Con, Master Cracker and its kin (p38, p70) |
  | `cheatDeath` | actions/sure-success.js | Cheat Death (p83) |
  | `manualAdjustment` (with `retryable`), `falseStart` | actions/workshop.js | Manual Adjustment, False Start (p52–53, p202) |
  | `freeBoost` | actions/check-feats.js | …I Know What I'm Doing (p83) |
  | `complexShift` | actions/campaign-play.js | speed-frame, thriller, Forensic Genius (p101, p211, p410) |
  | `rolledAt` | actions/kept-results.js | a kept critical success (M116) |

- **Where the features' situations live:** Stone Cold's and Backhand's Intimidate bonus (hit-triggers.js, on
  `skillChecks("intimidate")`, every roll, quick and preview), Hostile Negotiator's bonus from another skill
  (standing.js, `ANY_CHECK`, untyped), teammates' Follow My Lead and Cleaning Crew (check-assist.js, `ANY_CHECK`,
  untyped), the Profession pose and the surprise box (check-side-rules.js, a dialog part and a situation each), an
  organization's Image (organization.js, a dialog part and a situation on the `IMAGE_CHECKS` keys).
- **Results** (`module/actions/check-results.js`). The situation puts an `apply` part on the card
  (`{kind, by, patient, …}`). Once the check settles (at once for Bind, which has no DC), the card's Apply
  button runs the kind's handler with the tier (`resultTier`: critical success, threat, success, failure,
  error, critical failure, p98). It's the GC's to press. For `by: "owner"` kinds (R&R, Escape, the
  boosts), the roller may press it too, once the GC can no longer activate an error (p64). Pressing marks
  the card first (`applyResult`), so it can't apply twice.

Rules in `module/rules/medicine.js`, `athletics.js`, `falling.js` and `concentration.js`; glue in
`module/actions/medicine.js`, `body-checks.js`, `falling.js` and `concentration.js`.

**Medicine and R&R** (p143–145, p151). The patient's `medicine` flag records what limits them: First
Aid's scene, Surgery's subjects this mission, Therapy's retries this scene by healer, Treatment's last try
per subject, and the day's Treatment rate. The active GC writes it as each card posts.
- **First Aid:** the DC is 15 + damage, or + half the vitality lost (at most 30), +10 once wounds are lost,
  and +2 error range in combat. It's refused for a dying patient, or one treated this scene unless
  they're bleeding: then it may only stop the bleeding (DC 20, as before). It heals 1d4+1 subdual,
  1d4+1 wounds and the patient's Career Level in vitality, or halves a standard character's scene damage.
- **Stabilize:** a dying special character (DC 15), or a running poison (5 + its DC now).
- **Surgery:** an attribute's temporary or permanent damage (10 + 5 per point), or a critical injury (its
  Table of Ouch DC). Any Surgery leaves the patient sickened for 1d4+1 days, less a day per 5 over the
  DC, as a status timed in rounds.
- **Therapy and R&R:** Table 2.34's DC and error range. Therapy treats another character's stress, or one
  of four conditioning episodes (reported only, since they aren't tracked).
- **Treatment:** an injured special character (DC 15), or a running disease (its DC now).
- **Holding a contagion back** (`treatContagion` in `module/actions/hazards.js`): a contagion's running record
  gains `dcShift` (what checks took off its DC, which `contagionSave` adds), `staved` (checks that held
  it, at most 10 for a poison and 5 for a disease) and `barred` (after a critical failure, which also
  exposes the healer). Holding it pushes its `due` time back. An error runs it out at once.

**Bind and Escape** (p115–116). Bind asks what's tied (blindfold, gag, hands, hands and feet) and gives
those statuses. The target's `binding` flag keeps the Escape DC (result + 10), an expert knot's +2 error
range, and whether the knots are loose (an error: they only look tied). The report goes to the GC only,
since Bind is secret. Escape rolls against the knots, or against a net, zip ties or handcuffs (Table
2.20). The escaper's `escape` flag keeps each restraint's error growth and those a critical failure
barred, for the scene. The card notes how long the escape takes. Taking the statuses off by hand forgets the knots.

**Boosts** (p116–119). Speed Push, Power Lifting and Forced March are DC 20, and a Forced March adds Table
2.21's load. Applying a success asks how many picks past the DC go to the boost (the rest go to time). The
actor's `exertion` flag keeps each boost: its kind, amount, periods, dice, die, start and periods paid.
The data models add the boosts in force to Speed and to the Strength that sets carrying capacity
(`exertionBonuses`), reading world time. As the clock moves, the active GC's client charges each ended
period's subdual and drops ended boosts. A new check replaces the boost in force, after paying what it
owes. The subdual goes into `exertionSubdual` too, which rest won't heal without sleep. A Forced
March's card gives Table 2.22's overland rate. A Jump card (DC 10) lists each kind of jump's distance at the
jumper's Speed, from Table 2.11.

**Falls** (p108–109, p338). The GC's Fall (Game Control's Mission page, with tokens selected, or the Fall button
on a Climb failed by 5 or more or critically, or a Balance critical failure) asks for the distance, solid
ground or water, a soft landing, a dive and the water's depth. It posts a fall card (`fall` flag). Each
faller's owner rolls Acrobatics/Falling from it (DC 20, or a dive's), linked back by `fall` in the check's
state. The GC's Land then rolls 1d6 per 10 ft. (at most 20), cut by the check, and deals it as `falling`
damage with armor-piercing 1 per 10 ft. Into water it's subdual (the hit's `asSubdual`, so falling
resistance and wire fu still count). Then 2 stress per die from 30 ft. onto something solid, and
sprawled without a successful check. A successful dive into deep enough water deals nothing.

**Concentration** (p103, p149). A check card with the Concentration tag gives its roller the `concentrating`
status for the check's time, in a fight or out of one. It implies flat-footed. `concentrationSpan`
(`module/rules/concentration.js`) reads the card's own time (`state.time`, the table's row without one):
- **One action** (a round or less): no status. The check is over as it's made.
- **In a started fight, a time under an hour:** counted in rounds, a minute being 10, from the roller's count. Such
  work ends with the fight at the latest, as does work whose time the GC sets (no end of its own).
- **Any other time** (every fixed time out of a fight; hours or more in one): measured on the game clock, the
  effect's duration in seconds (`addStatuses`' `seconds`) and the record's `clock: true`. Core (v14) or
  `effect-expiry.js` (v13) ends it when the clock passes it. It comes into a fight and out of one with what's
  left: `onCombatEnds` leaves clock-timed work alone (`endsWithFight`). A card says who is held and for how long
  (`concentrationNotice`), with the GC's buttons: End concentration, and Distraction, which calls for a
  Concentration check with no damage done (p149). A check over 8 hours holds its maker for a day's 8 hours
  (`CONCENTRATION_SITTING`), and the card says what remains.
- **Out of a fight, a time the GC sets** ("varies"): no one is held yet. The GC is whispered a card
  (`concentrationTime`) whose Set the time button asks a count and a unit, then holds the maker on the clock.
- **Therapy's patient** (`SHARED_CONCENTRATION`) is held the same way as the healer, by the active GC's client.
- The status ends with the scene (`endsWithScene` in `module/rules/conditions.js`, swept by End Scene's
  conditions step) and with the mission for agents (`MISSION_END_ORDER.concentration`), so none stands for good
  where the clock isn't moved. The GC can also take it off from the token's status palette.

A new such check replaces the old. `onDamaged` in `module/actions/damage.js` reports the vitality and wounds
each hit takes, in a fight or not. Losing 5 vitality or any wounds posts a card for the owner to roll
Resolve/Concentration, whose situation sets the DC: 10, +5 per consecutive round interrupted before, +1 per point
of damage in the last minute, and Table 2.37's rows added up (M141). Rounds are the fight's, or the game clock's
6 seconds out of one (`interruptionRound`, `interruptionCount`). Each round interrupted makes the work a round
longer, since it doesn't count toward the check's time (`interruptionCostsRound`, `effectLengthened` in
`module/foundry-compat.js`). The status's flags keep the hits, the interruptions and what a threat (only the
latest hit counts) or critical success (no more interruptions) earned. An error adds 2 error range until a success
or the scene's end (`concentrationError`). The GC applies the result: failure ends the status.

**Readings of the book to know about:**
- First Aid's critical success names bigger wounds and vitality; the success's 1d4+1 subdual still comes
  back with them.
- A critical success or critical failure replaces a threat's or error's effects (p98), so Surgery's
  recovery time is halved only on a plain threat and doubled only on a plain error.
- R&R reads the error range from Table 2.34 as Therapy does, since both name the table.
- A First Aid patient already treated this scene may still be helped to stop bleeding (p342), with no healing.
- Table 2.37's modifiers add up (M141, Alex's answer to Q8): the worst row of each condition family
  (`CONCENTRATION_CONDITION_FAMILIES`: bleeding, drunk, shaken, fatigued or exhausted) and of each kind of situation
  (`CONCENTRATION_SITUATION_KINDS`: motion or weather, shouting, a blast or fire). The prompt card's GC Distractions
  button keeps the picks on the status's record (`situations`); until then `weatherDistraction(sceneWeather(scene))`
  gives the Motion/Weather row.
- Concentration counts the damage taken since the work began, within the last minute, not damage from
  before it began.
- "The entire time required to make the check" (p103) is read as more than one action: a free, half or full
  action leaves no status. A fight's end ends work counted in its rounds; nothing in the book ends clock-timed
  work at a fight's start or end, so it carries through.
- A check of more than 8 hours is read as holding its maker for the day's 8 hours of work (p103's last bullet),
  not around the clock until it's done. The GC gives the status again for a later day's work.
- A Falling check's error makes every Fortitude save the fall calls for 2 harder (the hit's `saveDcBonus`),
  not just the critical injury's.

## What social checks do (M27)

Social checks use M26's two hooks (`registerCheckSituation`, `registerResult`). The rules are in
`module/rules/social.js`, and the glue is in `module/actions/social.js` and `module/actions/morale.js`.

**Social checks** (p121–141): Deception, Influence, Performance, Persuasion, Coercion, Domination, Harassment, Slander
and both Bribe checks (`SOCIAL_CHECKS`).
- *Rolling:* the situation needs a targeted character; aimed at no one, a check rolls as before. It asks what the
  book's tables need, through `askFields` in `module/actions/check.js`:
  - Table 2.26's benefit, risk and nature for a Deception;
  - quick or slow for Influence, Performance and Domination;
  - Table 2.31's request, duration and number of targets for Persuasion (with Size for Coercion);
  - the second target for Slander;
  - the original DC and the offer for a Bribe.
  The roller's side of the table comes back as the situation's `modifier` (unnamed) and error range. The target's
  side is kept as the card's `oppose` part, with the check that opposes it (`OPPOSED_BY`).
- *Opposing:* while the card has no DC, the GC's "Roll …" button (`registerCardControls`) rolls the target's
  opposing check with those modifiers. It sets the card's DC to that result, plus 1 when the target's bonus is the
  higher, since ties go to the higher bonus (p91).
- *Applying:* `socialEffect` gives the tier's shifts, the action-dice options in their place (the GC picks from a
  dialog, and the roller or the GC pays), the error range left against the same target, a bar, and notes. Shifts
  move the NPC's disposition toward the roller (Slander: toward the second target), within the kind's limits
  (`SHIFT_LIMITS`) and the mission's 2 grades.
  - A shift lasting the scene or mission goes into the entry's `scene` or `temporary`, as before.
  - One that ends sooner, or Domination's that leaves it worse, is a `hold` on the disposition entry:
    `{check, steps, lasts, endsOn, after}`. A later check of the kind ends the holds whose `endsOn` its outcome
    matches. The scene's end and a new mission release the rest (`releaseHolds`): each hold's steps are undone,
    then `after` is set from where the check found it.
  - A player character or villain takes a personal shift step instead (p460).
- *Records:* the roller's `social` flag, by target uuid, keeps:
  - this mission's failures by kind (Retry: +2 error range each, `RETRY_ERROR`);
  - the error range a threat or error left, for the scene;
  - bars (`{until, epoch}`), where Coercion's stonewall bars every social check but a bribe;
  - the bribe multiplier.
  The target's `socialTarget` flag keeps Slander barred for the mission, the once-a-mission lasting Coercion, and
  Harassment's stress with the time of the last check. `heldStress` keeps rest (`passTimeFor`) and Therapy/R&R
  from healing that stress for 3 days.
- *Bribes:* the minimum (`bribeMinimum`) uses the multiplier. An offer under it refuses the roll. `bribeDc` cuts
  5 per further minimum. An honorable target's failure costs a grade until the mission ends or a bribe succeeds,
  or for good on a critical failure.
- *Recruiting* (p460): with a combat started on the scene, Persuasion may aim to bring an NPC in, against Table
  7.14's Combat DC toward the roller. The combat's `recruits` flag records each side's try (the token disposition)
  and who joined. Success sets the NPC's token to the roller's side and adds it to the tracker.

**Crowds** (Table 2.7, p103–104): a standard NPC's `crowd` (Build tab) is how many people it stands for. At 10 or
more, `deriveNpc` sets every skill's ranks to the crowd's bonus (trained, focus or not) and gives `crowdRow`. The
crowd's error range modifier joins checks it makes (`qualityChoices`) and Crowd-tagged checks aimed at it
(`rollSkillCheck`). A bribe uses its minimum, and a Rally its bonus.

**Morale** (Table 2.38, p149–150): `moraleSetup` adds three things for the DC and error range:
- the trigger event;
- the most recent effect this scene, from the actor's `morale` flag;
- an NPC's disposition toward its leader, chosen in the dialog (NPC-to-NPC dispositions are M32's).

The check reaches it in three ways: the sheet's Resolve/Morale (the situation), Game Control's Morale button for
selected tokens (`moraleSelected`, one check each or one applied to all), and a Triumph's witnesses
(`rollMorale`, DC 40).

Applying a failure picks the effect by the shortfall (`moraleEffect`):
- Reservation is 1d6 stress.
- Extraction, retreat, rout and surrender are statuses (notConditions) that `deleteCombat` takes away. Rout and
  surrender block attacks (`attackLimits`), and surrender is immobile.
- The roller may pay the effect's action dice to take its stress instead, except on a critical failure, which
  brings both.

A success clears the effect. A threat narrows the error range, an error widens it, and a critical success makes
the character unflappable for the scene.

`moraleExemption(actor)` says why a character makes no Morale check now: a construct never does (p449), an
unflappable one not this scene, and any other a feature registers with `registerMoraleExemption` (True Believer's
rally, p33). The sheet's roll (`moraleSituation`), the GC's button and the round's card (`rollMorale`) and the round's
list (`moraleDue`) all read it, so an exemption holds however the check is rolled.

**Rally** (Table 2.49, p171): the roller must be free of morale effects. The targets are the user's targets under
an effect. Each target's DC is 10 + its Morale bonus (`previewCheck`; a crowd's is Table 2.7's) + its effect's.
The card shows the lowest. Applying compares the result with each target's DC (`rallyEffect`):
- a bonus Morale check (`rollMorale` with the last DC less the cut, `cap` so it can't make things worse);
- shrugging the effect off;
- a worse effect (a withdrawal becomes a retreat);
- 2 more error range for the targets' Morale checks.

**Readings of the book to know about:**
- Table 2.38's and Table 2.49's "withdrawal" is the two mildest effects, reservation and extraction. Rally's
  critical failure turns either into a retreat, as its example does.
- Bribe failures' multipliers don't compound: the largest earned stands until a bribe succeeds.
- Coercion's critical success costs 2 grades for good in place of the usual grade for the scene.
- A Rally's bonus Morale check starts from the DC of the check that brought the effect.
- Harassment's and Slander's Resist Manipulate is the Sense Motive check of Table 2.9, though Harassment's text
  says Resolve.
- Persuasion's and Coercion's critical failure bars the target for the scene when Table 2.31's modifier is −6 or
  less, and for the mission otherwise, as printed.

**Left to the GC:** whether Harassment's triggering condition still holds; the time a request takes (the card
says it, rolled by the GC); money spent on a bribe; Morale's trigger events, which are picked in the dialog rather
than read from the map; and the actions persuaded or coerced.

## NPCs (M6)

**Rules** (pure, in `module/rules/`):
- `npc-tables.js`: Table 7.11 (each graded statistic, and special NPCs' vitality/wounds, by grade
  I–X and Threat Level 1–20), Table 7.13 (the skilled quality's bonuses), numerals, and the Tier
  and commander shifts to the Threat Level.
- `npc-qualities.js`: the 70-odd qualities with their XP, rank, limits, choice and who may take
  them (`only`); `qualityEffects` (Size, Speed, DR, resistances, achilles heel, tough, treacherous,
  prodigy, construct, villain rank and GC die, Morale and Resist bonuses, fear DCs, foil, terrains
  and `traits`, the quality keys play reads); Table 7.12's natural attacks; and what qualities do in
  play: `activeQualities` (a lost removable quality), `presenceDue`, `ANIMAL_COMMANDS`,
  `swarmMultiplier`, `npcCheckEffects` (clumsy, light, camouflage, senses, seductive, a trained
  animal's Morale), `visionRangePenalty`, `squadSize`, `animalStress` and a construct's internal
  damage.
- `npc.js`: `deriveNpc` and `npcXp`, starting equipment and its XP, the animal rules, promotion,
  the alternate form, Reputation spent, the full special NPC's 300 XP, and the warnings for broken
  limits.
- `stat-block.js`: reads a stat block written the book's way into the stored fields, and writes one
  back out.

**What an NPC stores** (`module/data-models/npc.js`): its type (`category`), whether it's a group,
a fixed Threat Level (0 follows the mission's), Tier, whether this token is the squad's commander,
the eight grades (Wealth may be 0, "None"), attribute scores, quality entries `{key, rank,
choice}`, skilled entries `{skill, grade, focus}`, equipment counts per Caliber, the GC's XP
adjustment (±10, p457), and damage taken. Feats, a Talent and a Specialty are owned items; each
counts as its quality, and origin grants apply as for agents (Talent attributes, insight bonuses,
Speed, wounds and vitality). What play sets is stored too: a construct's failed Damage saves,
whether it's promoted or in its alternate form, whether it stands in its camouflage terrain, the
Reputation it spent this mission, the presence saves made against it, the round it last moved and
the combat it last raged in, an animal's trainer and rider, and the spot it guards. A removable
quality entry says whether its item is lost.

**The Threat Level.** NPCs read the mission's Threat Level from `module/actions/threat-level.js`,
which keeps a copy (the GC's setting or the team's default) and re-derives every NPC, including
unlinked tokens, when the setting changes, players join or leave, or an agent's levels change.
Before the world is ready it falls back to the setting or 1. The statistics use that level shifted
by Tier (I −4 … V +4) and, for a squad commander, +2, held to 1–20.

**What follows from the grades:**
- Bonuses from Table 7.11; attribute modifiers add during play (p450, p453). Size and Speed come
  from hulking, undersized, fleet and sluggish.
- Saves use Resilience; skills use the better of Competence and the skilled grade, which also
  counts as ranks for the result cap, with skilled skills as class skills (p454). Animals have no
  Competence and only their skills and checks (p447).
- A special NPC's vitality and wounds come from its grade. For a standard NPC or animal, changes
  to wounds (including Con above or below 10) and vitality move the Damage save instead: +1 per
  wound point or 2 vitality points (p454).
- The GC's die by villain rank, a step up per story-critical; henchmen and masterminds narrow the
  threat range of attacks against them and cost more to crit (p449–450).

**XP** (p448, p452): the grades counted for the type (Wealth included, v/wp or Damage save, no
Competence for animals), plus equipment (+1 per extra item or Caliber raise, −2 per starting item
given up, +1 per 2 extra stockpiles), plus qualities, attributes, skilled grades, feats and origins.
Qualities can't take the reward below half the grades; the GC's adjustment follows; nothing goes
below 0. Reputation the NPC spends adds a quarter of each cost, rounded up, for the mission (p454).
A special NPC counts ×4 toward the mission. A promoted NPC, and a 'full' special NPC (an agent no
player owns, built with the player character rules), count 300 a scene instead (p400, p454): the
ledger takes one row per scene for them. The sheet's Stat block tab shows the parts.

**Two sheets** on one base. `NpcSheet` holds the context, actions, form handling and drops, and is registered as
neither. Locked, both read as text; the title bar's edit switch redraws them with their fields (`EditModeMixin`,
see Organizations). What changes in play stays live: health and the scene's damage, the play controls, the
disposition selects, and a removable quality's Item lost box. A new NPC with no qualities, skilled skills or items and
its grades where they start opens unlocked.
- `ModernNpcSheet`, the default (M207), is the NPC file (M203–M206), the agent file's look and layout for an NPC. Its
  window carries `spycraft-npc-modern spycraft-file-sheet spycraft-ops`, so `styles/agent-file.css` draws its pieces;
  `styles/npc-file.css` adds what's its own, and the `agentFileTheme` setting themes both files. Its templates are in
  `templates/actor/npc/modern/`:
  - `rail.hbs`: a special NPC's vitality and wounds, or a standard NPC's damage this scene (`system.sceneDamage`, its
    bar `system.health`), then subdual and stress, as `spycraft-file-meter`s taking "+5" and "-7"; tiles for Defense,
    Initiative and Speed, with DR, the Damage save and Tough when it has them; the saves; the GC's dice (`play.dice`,
    short words); the conditions; and the injuries, always drawn, since the attribute damage folded under them has no
    other home.
  - `header.hbs`: the card (what kind of file, the name, type, Threat Level and XP reward, the motivation and appearance
    typed, a stamp from `fileStamp`) and the warnings folded.
  - `field.hbs` (tab id `combat`): a band of the statistics the rail doesn't show (`combatStats` split by its `key`), the
    attributes when any is off its start, the tools (turn panel, rest, promote, cheat fate, Reputation), the attacks
    (`weapon-row.hbs`, partial `spycraft-npc-file-weapon`; no draw or drop buttons, as an NPC's attack draws), the
    special actions (the qualities' buttons and the feats' rules through `action-button.hbs`), In play, the qualities'
    reminders folded, and the skills with Knowledge, Skilled or All and a search. The old Modern sheet's Skills tab
    went into it (M205).
  - The Stat block, Disposition and Notes tabs are the shared `npc/build.hbs`, `npc/disposition.hbs` and
    `actor/notes.hbs`, restyled by the scope.
- `ClassicNpcSheet` is the book's NPC/Animal Record Sheet (p495). Its Record tab
  (`templates/actor/npc/classic/record.hbs`) is box for box: the name, XP reward and category boxes
  (Standard NPC, Special NPC and Animal, which the paper form leaves out), Motivation and Appearance,
  Statistics (each grade's numeral and bonus, then vitality and wounds or the scene's damage, typed
  in play), Skills (each skilled skill rolls, with Knowledge and a roll for any other skill under
  them), Wealth (its grade in the banner; Spending Cash, Lifestyle and Possessions each equal it,
  p445), Qualities (`npcQualityLines`, the stat block's words) and Gear (weapons with attack buttons,
  other items, and equipment still to pick). Skills and Gear are ruled to the form's lines.
- The Record edits the category, motivation, appearance, grades and skilled skills, so `classic` in
  the context drops those from the Stat block and Disposition tabs: a field named twice in a form
  saves as a list. The Combat tab shows health as read-only tiles. It extends `NpcSheet`, adding only
  the `rollOtherSkill` action.
- NPCs store a `motivation` and an `appearance` line, which the NPC file edits on its Disposition tab and types on its
  card.

**The Stat block tab** (`npc/build.hbs`) edits everything above, lists what each quality does, makes a weapon from a natural
attack, writes the NPC out as a stat block to copy, and imports one pasted in
(`module/actions/npc.js`): named feats, Specialties and Talents come from the compendiums, class
abilities cost the level the class tables give, and anything not understood is reported.

**Play:**
- NPC skill checks use the ordinary dialog. The GC's pool pays Hail Maries; a standard NPC's
  threats stay threats unless it's a prodigy; animals see only their checks; an NPC is assumed to
  have the gear a check needs unless the GC picks otherwise.
- Qualities that change checks (fearless, meek, strong-minded, an animal's training) add an "NPC
  quality" modifier; all thumbs widens the error range on attacks with a weapon and checks with the
  Gear, Grasp or Hands-On tags.
- `module/actions/npc-situation.js` reads the situation for the rest, on checks and attacks alike.
  Clumsy widens the error range by 2 in a round the NPC moved: its combatant's squares moved
  (`module/actions/exertion.js`), which the Combat tab's box sets or clears. Diurnal and nocturnal cost 4 in
  the wrong light, read from the scene's darkness (0.5 or more is night). Camouflaged gives +4 to
  Stealth and Hide while its "in its terrain" box is ticked. Improved hearing gives +6 to Awareness
  and Perception outside a started combat, unless deafened; improved scent +6 to Tracking;
  seductive +4 to checks with the Disposition tag and in seductions. An animal with 2 or more
  trained qualities has 1 less Morale error range and +2 × its rider's Cha modifier on the Morale
  cap. An agent's Survival/Maneuver check with a wild animal they ride or target takes −8.
  Improved vision takes 2 off the attack's range penalty. `deriveNpc` derives the NPC's weapon
  `proficiencies`, which its attacks and its weapons' quality rules both read: every one for an NPC
  that fights, and for a non-combatant only unarmed and what extended training gives, so its other
  weapon attacks are untrained. A construct refuses Morale checks.
- The Combat tab's "Qualities in play" (`module/actions/npc-play.js`):
  - Presence saves: captivating, fearsome and horrific roll Will saves (10 + TL) for the targeted
    characters, or every agent with a token on the scene, when a fight starts and when someone joins
    one. Who has saved is kept on the NPC, so fearsome asks once a scene, captivating once a mission
    (plus its full action once a scene), and horrific every time. The GC applies either result from
    the card: the condition on a failure, and on a success fearsome's and horrific's stress or
    captivating's lost half action and immunity. End scene and New Mission clear the records.
  - A trained animal's commands: attack, subdue (its damage turns to subdual) and disarm (an
    opposed attack with no DC and +2 error range) roll its attack; entertain rolls Acrobatics with
    +1 error range; guard marks the spot, and the GC hears when anyone but the trainer comes within
    20 ft.; carry, retrieve, rescue and seek post what it does.
  - Swarm counts the squares around the target filled by tokens of the same animal, which the GC
    may correct, and posts an automatic hit for ×1 to ×4 of one Standard Attack's damage.
  - Rage (feral) makes it enraged once per combat. Promote (GC) spends 2 GC dice for the mission.
    Cheat fate (GC, special NPCs) spends 4 for one to escape death or capture: its tokens hide, its
    combatants are defeated, the ledger counts it defeated, and the `cheatedFate` flag keeps it
    from returning until the next mission (p400).
    Spend Reputation records the cost, the XP and the exposure it counts as.
  - Toggles for the alternate form (grade I everywhere, no other qualities, the real XP), the
    camouflage terrain and clumsy's move; a construct's failed saves; an animal's trainer and rider;
    and the squad size, senses, breath and foil modifier.
- A foil's modifier goes on its roll to join a fight (p449). A removable quality whose item is lost
  stops working. Unnerving's stress follows a damaging unarmed or melee hit on its own card.
- Damage: achilles heel doubles damage of its type after DR; constructs ignore stress, subdual,
  contagions, sneak attacks and the conditions they never gain; animals take double stress from
  bang, fire and flash. A standard construct makes its Damage save as an item (p449, p226): the
  damage doesn't linger, AP lowers the bonus and weak muscle doubles it, a critical doubles the
  failures, tough still absorbs some, and the failures break it (the `broken` status, out of
  action) and then destroy it by Size. A special construct's critical injury of 51 or more costs 4
  permanent points of a random Str, Dex or Con. A promoted NPC takes damage as a special one.

**Sample NPCs.** The `npcs` pack holds the 51 sample NPCs (p455–457), parsed by `npm run parse`
with the same stat block reader, with their feats and origins copied from the item packs. Each
copy's `_stats.compendiumSource` names its pack entry (`scripts/parse/npcs.js`), so `syncRules`
keeps it in step. Their names are generic; their statistics are Open Game Content. Where the
book's printed XP differs from the formula, the difference (up to ±10) is their GC's adjustment
(`xpAdjustment`, p457). Three samples print a reward further off than that, with nothing in their
blocks to account for it: the Academic (8 XP, p455; the formula gives 19), the Tool-Pusher (9 XP,
p456; 22) and the black bear (36 XP, p458; 61, where the brown bear beside it comes out exact at
79). Their blocks were checked against p445–453 grade by grade and quality by quality and are read
as printed; no other pricing of meek, the skills or the gear brings the Academic, Tool-Pusher,
Bystander and Clerk to their printed rewards together. So the pack shows what the book prints:
the adjustment goes its 10, and the rest is `system.xpPrintGap` (`xpAsPrinted` in
`module/rules/npc.js`), which the reward adds and the sheet's Reward panel shows as "As printed"
only where it isn't 0. A GC may zero it to go by the formula. A stat block the GC pastes still
warns when its XP is more than 10 off, and holds no gap.

**Readings of the book to know about:**
- Two Table 7.11 cells are misprinted and corrected: grade I vitality at TL 12 (26 for 36) and
  grade V wounds at TL 9 (10 for 19).
- The samples treat a standard NPC type as a group, starting with a vehicle; so does the sheet.
- Qualities with a limit in "grades" take one rank per +4 (fearless, meek, strong-minded).
- A few samples break their own rules (the Ninja's and Observer's skill counts, a commander
  without the minion quality, the Martial Arts Mook's and Master's kick and slam from a row that
  gives only one). The sheet flags them.
- The work dog's "seek on command" names no target (p458), though the quality is priced per
  target and trains the animal to seek "1 or more" (p452). The reader keeps one entry with its
  target empty and lists it for the GC to check, rather than choosing a target for them; the
  dog's printed 38 XP can't settle how many it has (its formula gives 44 without the quality).
- Table 7.12's natural attacks (p451) keep which attack they are: claw, kick, slam and talon
  share a row but claw and slam are unarmed Standard Attacks and kick and talon Kick actions, and
  a tentacle slap is a Standard Attack where a tail slap is a Kick (`NATURAL_ATTACKS` in
  `npc-qualities.js`; the `tail` key is the tail slap). "Make weapon" flags the weapon with its
  attack (`NATURAL_KIND_FLAG`), and the attack dialog offers it only its own action
  (`naturalAttackAllows`): an animal Kicks with such a weapon though Kick isn't among an animal's
  usual actions (p447), since the quality says the attack is one (p450). A squeeze or swallow is
  made with the Grapple action only, its damage the grapple's Use Weapon benefit, and its error
  and threat ranges go on that grappler's Athletics check (`naturalGrappleRanges`, set on the
  check card by `GRAPPLE_CHECK` in `module/actions/grapple.js`). A trample is refused against a
  target less than 1 Size smaller and a swallow less than 2 (`naturalAttackSize`), as a grapple
  is against one too big. A poison makes no weapon: "Make weapon" links it to one of the NPC's
  unarmed attacks, which gains the injector quality (`poisonLinked`) and the poison's Caliber
  (`NATURAL_POISON_FLAG`); the GC still names the poison and loads it as any injector's.
- The samples name three feats as the first printing did: Garrote Style, Knife Style and Sword
  Style are the second printing's Garrote, Knife and Sword Basics (p180–182), as the martial arts
  sidebar's Fencing Style (p189) is Fencing Basics. `FEAT_RENAMES` in `stat-block.js` reads them
  that way, so the Assassin and Swordsman have them; the Assassin's printed XP then matches
  exactly. The Special Forces Trooper's Heave is in no chapter of the second printing, under that
  name or an evident new one (Grenade Basics fits its Hurled training but isn't confirmed), so it
  stays without it.
- A promoted NPC has no v/wp grade of its own, so it reads them at its Damage save grade: a stat
  block gives the two one slot, "Damage save or v/wp" (p445).
- A construct's AP lowers both its DR (p332) and its item save bonus (p226), as each rule says. A
  critical against it doubles the failures as an item's would (p226), rather than adding one per die.
- Improved vision's "each range penalty ... reduced by 2" is read as the attack's range penalty
  losing 2, not 2 per increment (p450).
- Surprise is settled before a fight starts (p325), so improved hearing's +6 goes on Awareness and
  Perception checks made outside a started combat.
- Seductive's "checks made to shift disposition" are those with the Disposition tag (p452).
- Horrific calls for a save "each time" someone meets it (p450), so its button always rolls; a
  fight starting counts as one meeting.
- Captivating's success shields a character from that NPC's captivating for the mission, its full
  action included (p448).

**Known simplifications:**
- The Combat tab lists every quality an NPC has as a reminder. Burrow and extended training have no rule the system
  can follow, and mount isn't a command: it's the rider box. These qualities are followed elsewhere:
  - Aquatic ignores the underwater penalties and breathes there.
  - Fast healing doubles Rest's healing.
  - Low-light vision ignores Table 5.14's light but pitch black, through map reading.
  - Flight and open doors are followed on the map (see "NPC qualities on the map (M24)" below).
- Flight's heading isn't carried from one token move to the next, so a turn between two moves isn't counted.
- Captivating's full action checks CQB Range between the tokens; that the target can see or hear
  the NPC is the GC's call.
- A 'full' special NPC ignores prerequisites it can't meet as an NPC (Reputation, Net Worth,
  Subplots, p454), but no feat or class in the packs asks for those, so the agent sheet has
  nothing to waive.

**NPC qualities on the map (M24):**
- **A squad's commander** (p449) names the squad they lead on the Build tab (`squad`, an actor id). A commander
  token of the squad's own NPC leads it with no name given. The Group Check window shows the squad's row "led by"
  them (`commanderRows`). A check with the squad in it brings the commander in, and the commander takes any lead the
  squad was given (`withCommanders`, `module/rules/group-checks.js`). A dead commander leads no one.
- **Flight** (p449), while `mapReadingFlight` is on:
  - A token move by an NPC with a flying Speed counts as flight when a waypoint flies or is off the ground.
  - A climb, a dive or a turn (`flightManeuver`) marks the combatant's `flightManeuver`, and the round's end deals
    1 subdual.
  - A turn sharper than 45° per 15 ft. flown straight since the last (`flightTurns`) warns the mover, and whispers
    the GC when a player made it. It's never stopped.
- **Open doors** (p450), while `mapReadingDoors` is on: a door won't open while every token the user controls is an
  animal without the quality (`canOpenDoors`, a `preUpdateWall` hook). The GC can release the token, or turn the
  setting off.

**Leftovers pass (M11):**
- Squad item and squad weapon: each rank makes one Caliber V gear pick or weapon free in the
  group's equipment XP (`squadEquipment`, p452–453), since the quality paid for it.
- Diving: holding breath lasts the derived `senses.breath` minutes, 10 rounds each, before the
  first save (`breathSaveDc`'s `minutes`, p449).
- Snitching (p461–462): "Question for intel" on the Disposition tab, for the GC. The GC enters
  the agents' result, the NPC rolls Competence or Sense Motive (its Wis bonus), and the card lists
  Table 7.15's knowledge for the grade `snitchKnowledge` gives, in our own words. A steadfast NPC
  gives nothing (p453). A mastermind's "always knows something" and the GC's dice to make an NPC
  know nothing are the GC's.
- Synchronized and uncoordinated: `jointAction` refuses an uncoordinated leader and gives a
  synchronized one DC 5 per teammate (`jointActionDc`, p453).
- NPC group checks (p93, p453): the Group Check window lists the NPCs on the viewed scene too, one row for each
  group (whose tokens share their stats), one for each linked NPC however many tokens they have, and one for each
  other NPC's token, commanders included. A team of NPCs alone is
  an NPC group: `npcTeamNeed` makes a synchronized one roll with the higher of the group's and its commander's
  bonus and an uncoordinated one with the lower, whatever the team needs, and the card says which quality chose.
  The window refuses a cooperative or directed check with an uncoordinated group in it (`npcGroupBarred`).
- NPCs have Interests, typed on the Disposition tab. An agent's check aimed at a targeted NPC
  offers "shared with its target" only when they share one (`sharedInterests`, matched without
  regard to case), and only a Disposition-tagged check takes it, no more than they share
  (`sharedClaim`, p55).

## Dramatic Conflicts (M7)

**Rules** (pure, in `module/rules/`):
- `conflict-strategies.js`: the 137 Strategies from the cards (p478–493), checked against each
  conflict's table. Each row gives its side, modifier, Advantages, the skill it switches to,
  requirements as structured terms, and a round length or publicity change where it has one. Where a
  card and its table disagree, the table wins and the row says so.
- `conflicts.js`: the seven conflict types (their checks, Advantages and Twist skills); starting
  Leads; Tables 6.1–6.17 (Room, Chase Lead, approaches, Hack Timing, the interrogation and manhunt
  modifiers, publicity limits, profiling); round lengths with Haste; requirement checks; the round's
  winner, margin, Advantage count and critical shifts; the Crisis rules; and `applyAdvantages`,
  which applies the winner's choices and says what the Foundry side must still do (stress, dice,
  the checks to make). It also holds each role's skill tags, the Room choices, Smash from threats,
  Favors owed and Splinter's rounds.
- `conflict-play.js`: several characters a side and several pairs a conflict (cooperating sides,
  chains and hunters, the order pairs resolve in), Impact's collisions, disposition shifts and ends,
  Shred and Fade on cover identity items, and the cues a combat gives a chase.
- `collisions.js`: Table 5.6, Collision Damage (p337).
- `conflict-view.js`: how the window presents a round, with no Foundry globals. It holds:
  - the stage a conflict is at (`stageOf`) and the step strip;
  - each user's call to action (`callToAction`, as localization keys);
  - requirements in words (`describeTerm`);
  - an Advantage's text keys and numbers (`advantageMessage`, which `advantageEntry` wraps);
  - a Strategy as a card model (`strategyCardData`) and the order of a hand (`handOrder`).
- `strategy-cards.js`: the importer's reader for the cards (see "The in-app importer").

**What a conflict stores.** Conflicts are plain objects in the world store's `conflicts` (once a world setting), by id,
and only the active GC writes them. A conflict has two sides, `a` and `b`, and `predator` names the
hunting side, so a Swap changes one key. Each side holds its characters (UUIDs), who rolls (or a
flat bonus for a GC side, such as an infiltrated organization's Security), and what its Strategies'
requirements read: vehicle ratings, computer and software Power Ratings, cover identities and
organization Ratings. These are read from its characters and gear when the conflict starts, and the
GC can edit them. `setup` holds the type's own state (Room and Smash, approach, access, back doors,
silhouettes, the interrogation choices, publicity and the manhunt rows). The round keeps its step,
the picks and revealed Strategies, the resolution, and the checks an Advantage called for. A side
also names its helpers, any dice set aside for the conflict's checks, the Favors it's owed and a
Splinter. `group` ties a chain's or a hunt's pairs together, `combat` names a combat a chase runs
alongside, `parent` names the manhunt a Chase came from, and `changes` holds what the conflict does
to documents until the GC applies it.

**A round** (`module/actions/conflict.js`):
1. *Choose.* A side's players (or the GC) pick from its Strategies. Those whose requirements fail
   are disabled, and those that can't be checked are marked. The pick goes to the active GC through
   the `conflict` user query and is kept in the GC's **client** setting. The world state only
   records that the side has picked, so no player can read the other side's pick early.
2. *Reveal* (GC). Both picks become visible and a card posts them. Where the Predator's Strategy
   sets the round's length, it's worked out here, and a manhunt's publicity changes.
3. *Roll.* Each side's leader rolls the ordinary check dialog. It's preset with the side's skill, or
   its Strategy's or a Twist's, and carries the round's modifier (Strategy plus situation), error
   range and the conflict's skill tags (none for another skill), so kits, armor, Vision and the
   rest apply as for any check. The card is linked to the conflict (`check.conflict`), and every
   client reads the result from it, so boosts and activated criticals count. A GC side rolls a flat
   d20 + bonus. The side's other characters are helpers (p93, p365): after the leader, each rolls the
   same check against the leader's result − 10 (at least 15), and the active GC passes their help to
   the leader's card. The leader may take Tactics synergy. A Splinter makes the side's lowest bonus
   roll a team check, with no helpers.
4. *Resolve* (GC). The GC finds the winner, the margin and the Advantage count, applies the critical
   shifts, and updates Smash from the Maneuver threats and the winner. Ties go to the bonus, then a
   roll-off. A side a helper's critical failure ruined loses the round.
5. *Advantages.* The winner's players choose them, up to the count, with repeats, and pick the
   Room's new grade, any Lead taken off the opponent's Smash, and whom an Impact strikes. They're
   applied, stress is rolled for the losing side's characters, bonus dice are handed out, and
   Impact's collisions post damage cards. Crises, Traces, Probes, Conspiracies and Profiles become
   checks, rolled from the tracker as linked cards, skipped for Lead, or set by the GC. The GC then
   settles them. A Favor waits until its side calls it in, which moves the Lead 1 to the opponent.
6. *Outside actions*, then the next round: time passes, Elude and Twists run down, a manhunt's daily
   rows clear, and a Pause skips rounds.

The Lead, a Victory, a Halt, a decisive check, a manhunt's publicity limit or a concession ends the
conflict, and a card gives the ending in our own words. A chase from a manhunt's Chase decides the
manhunt too.

**Several pairs.** A chain, or several hunters after one Prey, starts from the new-conflict dialog
(Hunter 2 and on). Each pair is a conflict with its own Lead, in one `group`. The GC reveals,
resolves and starts the next round for every pair at once, in the book's order: a chain front to
back, hunters from the lowest Lead up (p366, p385).

**Alongside combat.** A chase joins the combat its actors fight in, or the one the GC picks. When a
combat round starts, the chase starts its next round; when the (first) Predator's Initiative Count
comes up, the Strategies are revealed for the opposed check, or the GC is told who hasn't picked
(p367).

**Changes to documents.** Each of these waits in the tracker until the GC applies it or sets it
aside:
- Shred, Fade and an unmasked infiltrator change cover identity items. A blown one keeps a `blown`
  flag and Power Rating 0, and a new one is made at 2.
- Charm, Disappoint and a seduction's end change NPCs' dispositions toward the other side's agents.
- Alter Memory and a brainwashing's end add a line to the notes.
- Raid shuts one of the organization's Sites the GC picks.
- The information Advantages, Relocate and an infiltrator's win change what's known (see "Intel"
  below).

**Dice for one conflict.** A manhunt's Chase gives the Predator 2 dice set aside on the chase's side.
Its linked check cards offer a boost from them, and the GC's side takes them off (p387). The GC can
set such dice on any side. A shaken roller pays the surcharge from them too (p344).

**Disposition Advantages** carry how long they last. An interrogation's Charm is undone by End
scene (p382), and a seduction's Charm and Disappoint by the next mission (p389), from the grades
kept on the NPC's disposition entry (`scene` and `temporary`).

**The window** (`module/apps/ConflictTracker.js`, `templates/apps/conflict/`) has five parts, laid out as the board over a
workspace and a rail (M199; stacked when the window is under 44rem wide):
- `tabs`: the conflicts, hidden while there's only one.
- `board`: the Lead bar, the round, the facts (distance, publicity, Smash), the step strip and a
  chain's pairs.
- `rail`: the call to action, the step's buttons (a group's, when grouped), the count before an
  automatic step, the round's result, both sides (face down while choosing, each a button that shows
  its hand for a user who plays both, then their Strategies and rolls), Concede and the GC's toggle for their controls. It's always in view.
- `stage`, the workspace: only the current step. Its head stays and one `.spycraft-conflict__work-body`
  scrolls. It's one of:
  - the hands (`choose.hbs`);
  - the face-off (`faceoff.hbs`);
  - the Advantage counters (`advantages.hbs`);
  - the prompted checks (`checks.hbs`);
  - the next round or the result.

- `drawer`: the GC's controls, in the workspace's place while they're open (`showControls`; the action is `gcControls`,
  since core keeps `toggleControls` for a window's title-bar menu). It's dropped from players' renders, so they never get the setup's
  inputs.

Its partials are registered with the sheets' in `module/sheets/actor-sheets.js`. The Strategy card
partial (`spycraft-strategy-card`, localized by `module/apps/strategy-card.js`) is shared with the
Strategy item's sheet, and is drawn whole everywhere. Its words are the book's, from the GC's import alone (`strategyTexts`, `cardWords` in `module/rules/strategy-cards.js`): the flavor,
the Special line and each Advantage's text. None of it is in the repository. A world with no import, and an Advantage
the card doesn't print (Fluster's Shred, Table 6.5), reads our short `conflict.advantageText`.
The cards find their compendium entries through `packEntries` (`module/apps/pack-entries.js`), the cached index the agent builder also reads. The same file loads one
compendium document by name (`packDocumentByName`) or by a pick from the index (`packDocumentWhere`), and lists the
world's own visible items of some types in the same shape (`worldEntries`).

How the stage behaves:
- **Which hand shows.** A user who plays both sides (the GC) sees one hand at a time. It's the one
  they chose, else the first that still has to pick, so after picking one side the other's hand
  comes up.
- **"Mine" for the GC.** For the call to action, the GC "plays" a side only when no logged-in
  player owns one of its actors.
- **Remembering picks.** The world records only that a side has picked. Which card is kept in the
  `conflictPicks` client setting (`rememberPick`): the GC's holds every side's until the reveal, a
  player's only their own. Picks for conflicts no longer running are dropped on the next pick.
- **Advantage counters.** They are real number inputs inside `.spycraft-conflict__picker`, stepped
  by `stepAdvantage` with no server call. The window keeps the text for each count, by Advantage,
  from its last render.

**Intel** (`module/rules/intel.js`, `module/actions/intel.js`, `module/apps/IntelApp.js`) tracks
what sides learn and what outlasts a conflict.
- **Knowers.** What a side learns is known by its characters and its organization, by UUID, so every
  member of an Agency reads what it knows. A player reads for the actors they own and their
  organizations; the GC reads everything.
- **What's known lives on the organization.** Each goal has `known`, each Site `known` (it exists)
  and `located` (where it is), and `system.known` holds the full history, the HQ, each Rating, and
  each member's profile, stat block and code name, by actor id. The knowledge sits on the entries,
  so it moves with them when the list changes. `headquarters` says where the HQ is.
- **Revealing.** Intelligence, Reconnaissance, Transfer and Revelation (p372, p379–381) become an
  `intel` change. Applying it lists only the facts of the Advantage's kinds that the knowers don't
  know yet (`hiddenFacts`), and the GC ticks up to the pieces it gives. An infiltrator's win
  (p381) reveals every Rating and goal, the standard members' stat blocks and the special
  members' code names at once. With no organization on the side the secrets come from, the GC
  writes them down instead.
- **Free-form.** Slip (p372, p384, p388) and Extract File (p375) become an `intelNote` change, and
  applying it asks the GC to write down what was learned.
- **Relocate** (p380) asks which Sites moved, those the Predator found first, and takes their
  `located` from the Predator's knowers.
- **The record.** Every reveal and note goes in the Intel log (the world store's `intel.log`)
  with what was learned. A stat block or profile is kept as text: an NPC's stat block from
  `npcStatBlock`, or a rival agent's Origin, attributes, classes and feats. A card whispered to the
  GC and the knowers' owners says the same.
- **Lasting effects** sit in the setting's `effects`:
  - A finished hack leaves the invader's back door in the defender's computer and the defender's
    silhouettes of the invader (p375). The computer is keyed by the computer item the defending side
    names (`side.computer`, the roller's best working one, or the GC's pick in the drawer), else its
    organization, else its roller, else its name. The next hack between them starts from them
    (`carryIntoHack`): its `priorBackDoor` and `silhouettes` are filled in, and the Lead is 1 above
    the back door. A back door left before sides named their computer is still found under the old key.
  - A Predator's win leaves a `control` effect: the invader holds the system and its core commands
    (p376) until a later hack on it ends the other way (`controlSettled`).
  - A Prey's win at a brainwashing, hack or infiltration leaves a `barred` effect (p372, p376, p381),
    and `create` refuses a new conflict it covers (`barredBy`): the same Prey by anyone of the
    brainwasher's group, the same system by the hacker, or the same organization by the infiltrator.
  - Access Point and Free Time (p379) record their hours, and Free Time its Bluff DC. Access Point
    effects name the organization, and a hack by their holder against it starts with Internal Access
    from a terminal at the system's Power Rating − 2 (p374). When its hours run out mid-hack, the next
    round goes on with External Access from the hacker's own computer, and the hack's end leaves the
    hours not spent.
  - A Conspiracy that succeeds against an organization becomes a `conspiracy` change. Applying it
    has the GC pick that many of its standard NPCs, sets each one's disposition toward the Predator's
    agents to neutral, and records them in the effect's `turned`. A turned NPC can't be added to a
    combat (`preCreateCombatant`) or join a chase side (`buildSide`) this mission. Without an
    organization actor, the effect records only how many were turned.
  - New Mission clears all but back doors and control, which stay until the GC clears them, or a
    system purge clears the back doors (p376).
- **The window**, which anyone can open from the Token controls or the tracker's tabs, lists what's
  known by organization, then the lasting effects, then the log, newest first. The GC also sees
  who knows each fact, and can reveal facts and add notes by hand (Research, a contact), forget a
  fact, and delete entries and effects.

**Strategy items** (`module/data-models/strategy.js`, type `strategy`) store only `conflict` and
`key`. `prepareDerivedData` reads the row from `STRATEGIES` as `system.rules`, so the compendium
can't drift from the rules. A card in the tracker opens its compendium entry, and with it the
book's text.

**Readings of the book to know about:**
- A class ability's Strategy offers "any Advantage but Victory". It's read as any that a Strategy
  open to the winner's role offers, since some only make sense for one role (Raid, Relocate).
- Shred always hits the loser's cover identities (the manhunt text names the Prey even when the
  Prey wins with Disgrace).
- A back door is recorded at the Lead after the round's shifts.
- A Crisis where both sides fail carries on (chases excepted, where both crash and nobody wins).
- A defender whose Trace finds the invader always takes the win the rules allow.
- A flat side's natural 20 is a threat and its natural 1 an error, as on any check: the GC activates the threat with a
  GC die, the other side the error with one of its own (`flatActivate`, p98; M216). Until then neither moves the Lead.
- Starting Leads the rules give are held to 1–9 so a conflict can begin, except that a Prey too
  strong to brainwash is flagged.
- A cooperating side's helpers aren't capped by Table 2.9's helper limits: the chapter makes every
  group's check cooperative. Helpers take the round's modifiers too, as it's the same check.
- A group's prompted checks are made by its leader, but its Crisis by each participant (M123): `crisisRollers` gives
  a prompt to the roller and every helper, or to each vehicle's driver in a chase, and a side fails only when all of
  them fail (`resolveCrisis`).
- Revelation's dice have no spending limit in the book; the GC gains no die for them (p478). They come as the GC
  applies the facts given away, one a fact, so a winner with nothing left to reveal gains none (`revelationDice` in
  `conflict/changes.js`; M216).
- Stress from a Stress Advantage hits the losing side, its helpers included, not the winner's helpers (p369):
  "each participant except the opposed check winner" is read as the winning side.
- An organization side with no roller uses its Security bonus, 2 × the higher of Sites and Tools, for every check a
  Strategy names (Lockdown's Search, Inner Circle Trial's Manipulate): the book gives it no other (p377).
- A world quality's Lead shift (speed-frame, thriller, p410) adds to a round's whole Lead Advantage once, however many
  times it was picked.
- The Core Command Advantage may authorize a user but not restrict one: restricting a user is the lock-out p375 bars.
- Therapy and R&R wait while the character or their patient takes part in a running conflict (`takesPart`, p145,
  p151; M216): "in your presence" is read as being in it.
- Collision armor-piercing takes the Size change of whatever does the hitting, as the takedown on
  the same row does. When both sides drive, Impact's damage keeps the speed's armor-piercing.
- Threats count toward Smash before the round's winner does, as they're rolled first.
- The side that learns an organization's secrets chooses the kind and the organization's side
  chooses which (p379–380); the GC ticks them for both.
- Transfer finds a Site the knowers know of but haven't found. Once every Site is found, it finds
  the HQ (p381). While some Sites are still unknown and the known ones are all found, it finds
  nothing.
- A Site found by Reconnaissance or Revelation is found where it is as well as what it is ("location
  and nature", p380).
- A side keeps one back door in a computer, the lowest. Silhouettes count against the invader's
  characters, so a different hacker starts clean.

**Known simplifications:**
- A revealed profile is text in the log. A revealed NPC stat block also opens the NPC's sheet to
  the players whose characters know it (see below).

**Leftovers pass (M11):**
- Back Door and Silhouette (p375): the picker asks how many of them wipe out the opponent's instead
  (`wipes`, at most `hackWipes`). A Back Door wipe takes one of the Prey's silhouettes; a
  Silhouette wipe takes this hack's back door first, then one an earlier hack left. When the hack
  ends, `hackSettled` drops the carried silhouettes the hack's own count replaces and a wiped
  earlier back door, then the hack's carry-overs are added (`settleEffects`).
- A known stat block (`stats`) opens the NPC's sheet: `shareStatBlocks` gives LIMITED ownership
  to each player one of whose knowers learned it, so the sheet opens without sharing the token's
  sight. The NPC remembers who it was opened for and their level before (`statBlockAccess`), and
  forgetting the fact takes it back. The Intel window has "Open the sheet".

## Game Control (M8)

**Rules** (pure, in `module/rules/`):
- `campaign-qualities.js`: the 60 qualities (p408–410) with their XP, GC dice, seasons-only flag,
  `applied` (the system does what they say) and, for the "feat choice" qualities, the tree they
  open. It also holds the pairs that exclude each other, the eleven genres' suggestions
  (p411–424) and Table 7.4. `campaignEffects(keys)` folds the active qualities into one plain
  `CampaignEffects` object, and the other rules modules take that object (or the part of it they
  need) as an option instead of reading settings. `NO_CAMPAIGN` is the object with nothing in play,
  and every default reproduces the book's own tables, as the tests check.
- `mission.js`: Table 7.6's objective types, the scripted critical objectives and dramatic scenes
  (p437), Table 7.7's exposure objectives and infractions, Table 7.8, Table 7.9 as Power Rating
  multipliers, `missionXp` (base XP by part and by scene, with the 750 check), Crossroads Titles
  (Table 1.16), `characterXp`, `standingReward` (Tables 7.5 and 7.10, the Accomplishment check),
  standing (burned, targeted) and the ledger's stored shape.
- `disposition.js`: Table 7.14, the Intimacy and Fondness checks as `skill.check` keys, the
  2-grades-a-mission limit, loyalty and combat rolls, Priority, and Table 7.15's snitch knowledge;
  player characters' and villains' steps instead (p460), a Triumph's shifts (p99), and undoing the
  mission-long ones.
- `book-text.js`: the importer's reader (see below).

**Where the campaign lives.** `module/actions/campaign.js` puts together the season's qualities
(the `campaign` world setting: its qualities edited in `CampaignQualitiesApp` from the settings menu, a chip per quality
ticked over two tabs, one with a cell per quality, each with its icon from `assets/icons/qualities`, drawn by
`npm run icons -- qualities`, and its description, the book's from the GC's import (`bookTable("qualities")`) or ours,
and one with each genre's suggestions; its historical year set on Game Control's Campaign page, `setSeasonYear`) and the
mission's (the ledger's `qualities`, scripted for XP or added in play for GC dice, p400). The result
is cached and worked out again when either setting changes. If the set in play changes, every
actor, including unlinked tokens, is derived again.

**What applies itself:**
- *Agents* (`deriveAgent`'s `campaign`): Table 1.3's attribute, feat, Interest and proficiency
  pace; XP per level; the point-buy budget and small screen's cap of 18; session dice and die size;
  how dice explode (bleak, spirited); fragile vitality; big budget's Wealth; jack-of-all-trades'
  class skills; soap's Subplots; and a warning when the agent's allegiance goes against Faction or
  Freelance. Big budget and shoe string move the Caliber the agent's picks are judged at; past
  Caliber V each pick also covers a Caliber I item of its category (`bigBudgetPicks`), and below I
  the picks are lost. Hybrid is how agents work anyway: each follows its own allegiance.
- *The agent's record* (Dossier tab, shown while a quality asks for it): black and white's nature;
  modular's feats bought or given up at creation (2 attribute points each, `modularTrade`); feat
  purchase's feats, bought with a button for 1,000 XP a level without dropping below the level's
  XP; and this mission's cakewalk checks, no more than the Int modifier, cleared by New Mission.
  Routine drops the Crossroads Title's benefits with a warning. Advancement records the Career
  Level at each Award (`missionLevel`); taking a level past 1 since then (2 under fast growth) is
  refused, or allowed for the GC with a note, and warned about.
- *Feat choices*: an owned feat may note the tree the choice it fills is limited to
  (`choiceTree`). A feat from another tree is warned about unless a feat-tree quality (The Circuit
  and the rest) opens that tree (`featFitsChoice`). The same test fits feats to class bonus feats' trees (M66).
- *Gear*: under historical, an item whose year is after the season's counts 1 Caliber higher, at
  most V. Bottomless clip stops counting shots for a weapon whose stockpile holds 5 or more
  (`tracksAmmo`).
- *Checks* (`campaignCheck`, `assembleCheck`'s `campaign` choice, `resolveCheck`'s `triumphAt`,
  `canTake`'s `noTake10`, `campaignDc`): the Triumph threshold, omni-competent's no caps, active
  checks and halved penalties, comedy of errors' error range on the lowest attribute and its 2-die
  limit on activating a skill check's error (the card's `errorLimit`), Medicine's error range,
  tense's ban on taking 10, and the DC shift. The card keeps the shift (`dcShift`) and the DC as
  typed, so a DC the GC sets later moves too, after any Image DC (`composeDc`), and the card says so. The card
  shows the check's time: taking 10 or 20 (4× under comedy of errors, 1× for a cakewalk pick) and
  the target's Priority (`checkTime`). A cakewalk pick's error range drops by 2, never below 1.
- *Campaign modifiers* (`assembleCheck`'s `campaignModifiers`, labelled "Campaign"): black and
  white's +2 against a targeted character of the other nature; paranoid's +4 morale for a player or
  special character's Blend/Stealth or Sneak/Hide made for surprise (a box in the dialog) and −4
  morale with checks that shift a disposition or talk someone into acting; a catch phrase's morale
  with Resist checks. Speed-frame and thriller note a Complex Task's Challenge change on its card,
  and move each Lead Advantage in a Dramatic Conflict (`applyAdvantages`' `leadShift`).
- *Card buttons* (`module/actions/campaign-play.js`): bloodbath makes a player or special
  character's threat on a hit a 1-die critical until the attacker pays 1 die to hold it back. A
  catch phrase is offered on a threat once a session (the `session` setting, counted by Start
  session): it adds the `catchPhrase` status for half the Career Level in rounds, which gives
  twice the Cha modifier (at least +1) as morale to Defense against attacks and to Resist checks.
  On a Bribe check at an NPC the GC may make it honorable (1 GC die for a special NPC, 2 for a
  standard one): the DC rises by 15 and the error range by 2, then and on later bribes. Corrupt
  never offers it.
- *Attacks and damage*: subtle's −1 and violent's threat range, gunmen's range increments,
  bulletproof and gritty's critical cost against player and special characters and their
  massive-damage thresholds (`HitTarget.massiveDamage`), and mellow and tense's stress
  (`HitTarget.stressScale`). Attack cards show the range band (`rangeBand`): Melee, CQB (30 ft.,
  or 20 under gladiators, 60 under gunmen) or beyond; ranged sneak attack dice count only within
  CQB. Gladiators adds 1 to Defense against ranged attacks per Melee and Unarmed Combat feat, and
  nobody may join a Stand Off. Blockbuster triples blast increments, keeps interrupted increments
  from adding damage, and turns a player character's successful save for half into no damage;
  wire fu halves player and special characters' falling damage (`campaignHit`).
- *New Mission* (GC panel): revolving door offers to bring back each dead agent for 200
  Reputation or $10,000,000 (scaled by historical money), healing them and clearing their
  conditions.

**The ledger** (`module/apps/MissionLedger.js`, `module/actions/mission.js`) is a GC window,
opened from the GC panel or the Token tools. It follows the book's five steps: NPCs dragged in
(each type once, at its mission XP, which a special NPC quadruples), objectives, complications and
the bundle. It shows the base XP by part and by scene, and each agent's share. Exposure charges an
agent's Reputation or Net Worth at once and is noted in the ledger. **Award** pays out: XP,
Reputation or Net Worth (scaled by historical money), awarded dice back to 0, and the count of
missions targeted for liquidation. It posts a card, adds the mission to the `missionLog` setting
and clears the ledger, keeping how XP is handed out. The ledger offers p442's three ways
(`distributedXp`): split the whole reward among the antagonists and objectives (each one's share
in proportion to its own XP unless the GC types one, `xpShares`), give each its own XP as it's
beaten or met, or pay it all at the end (the default). The first two tick each NPC and objective
as defeated or met, and only those count; the second pays complications and the bundle as they
stand. Everything is still paid at the end of the mission. **New Mission** on the GC panel starts every NPC's disposition limit afresh
and rolls Marked for Death for agents targeted for liquidation.

**Disposition** is stored on each NPC (`system.dispositions`: agent id, grade, and the grade the
mission started at) and edited on its Disposition tab. `setDisposition` holds a change to 2 grades
from the mission's start unless the GC holds Shift (`setDispositions` does the same toward several agents in one
update). When an agent rolls a check with an NPC
targeted, the dialog offers the NPC's disposition. If the check is an Intimacy or Fondness one, its
modifier (plus diplomatic's +1) goes on the card as "Disposition", with the threat or error range
change. Villains (henchmen and masterminds) have none.

Player characters and villains have `personalShifts` instead (p460): a step, −2 to 2, toward each
character. The check dialog offers a targeted one's standing like a disposition: ±2, then ±4 with
1 more threat or error range, and ½ to ×4 the time. End scene clears them. Check cards aimed at a
character carry the target, and give the GC **Shift disposition**: an NPC's grade toward the agent
moves within the mission's limit, a player character's or villain's standing a step. A skill
check's Triumph gives the GC a button that moves the selected witnesses toward an agent who scored
it (p99): standard NPCs 2 grades, special NPCs 1 grade once a session, standard villains a step.
Those grades are `temporary` on the NPC's entry and undone by the next New Mission.

**Readings of the book to know about:**
- "1 per 3 career levels" keeps each progression's first level: feats at 1 and then every 2 or 4,
  Interests at 2, proficiencies at 3. Attribute points come at multiples of the new spacing.
- Fragile's "2, 3 or 4 vitality a level" replaces the vitality die's roll; the Con modifier still adds, and a level
  never gives less than 1.
- Every NPC's disposition changes checks aimed at it, another NPC's as well as an agent's (p459). Diplomatic's +1 goes
  to player and special characters only (p408).
- Subplot XP is 25 or 100 × the Subplot's Threat Level (the mission's, plus the GC's raise, a
  Crossroads Subplot's increase and a finale), added after the multiplier. A Level 0 character's
  multiplier is taken as 1.
- The ledger counts Subplots from the agent's Subplot items (`subplotCounts`, fed by the agent's
  derived `subplotEntries`): open ones the GC activated are active, and completed ones not yet paid
  were completed this mission; failed ones earn nothing. Award marks them paid and ends the
  mission's activations. A number the GC types in the ledger stands instead, at the mission's
  Threat Level, for a Subplot that wasn't in play.
- Table 7.7 prints −3/−$100,000 for a failed grade III critical objective; it's read as
  −$150,000, the $50,000-a-point pattern of every other row.
- A failed critical objective withholds the Caliber's base reward from every agent (p441; M125):
  `rewardWithheld` reads the ledger's objectives and `standingReward` pays a base of 0. The page names only the base,
  so the Threat Level shift, the Accomplishment check and Career Agent still pay, and the failure is charged as
  exposure too.
- Scene caps count only what's placed in a scene (NPCs, objectives, security, the time limit).
  Mission-wide complications count toward the total's check against 750 a scene.
- Qualities that pull one number opposite ways (bleak and spirited, mellow and tense, and so on)
  can't both be in play, as Faction and Freelance can't.
- A weapon's stockpile, for bottomless clip, is its load and every reload: a magazine's shots times
  reloads + 1, an internal supply's shots plus its loose ones.
- Each rule that shifts a player character's or villain's disposition counts as one step (p460),
  whatever its grades, so a Triumph moves a standard villain one step.
- Blockbuster's "resists it entirely" covers what the damage card halves for a successful save.
- An item "already introduced" under historical is one whose printed year is the season's or
  earlier; the gadget price is 1 Caliber more, held to V.
- The honorable designation stays on the NPC for later bribes, since the book says the NPC
  becomes immune.

**Known simplifications:**
- Whether an action is meant to harm or hinder is the GC's call under black and white: the +2 goes
  on every attack and targeted check against the other nature. Which act is exemplary is the GC's
  too; the scales on an agent's row of Game Control's Action dice page give the die (`grantExemplaryDie`). It isn't an
  award, so it earns no XP and the GC gains nothing (p408 says only that the character gains it).
- Gunmen (p409): Aim and Brace last through any move short of a Run, by the character or the
  target (`ranThisMove`: more than 2 × Speed this round). The target leaving line of sight is the
  GC's call.
- Gladiators (p409): an attack on someone in a Stand Off by anyone outside it is refused for
  players (`interruptsStandOff`, the `open` attack step "gladiators"); the GC is warned and may make it.
- A Complex Task check rolled outside a task card still notes speed-frame's or thriller's change
  for the GC to count; a task card counts it itself (see "Complex Tasks (M12)").

## Feats and class abilities as data (M13)

**What an entry holds.** A feat (`FeatModel`) and each class ability (`ClassModel.abilities[]`) carry:
- `grants`: an origin's grants (`grantsField`), with a `formula` for the value and the `option` they belong to;
- `rules`: plain objects, each a `modifier`, `effect` or `note` (module/rules/feat-rules.js);
- `options` ("Pick 1 armor type"), and for a feat `pickKind` (what its pick names: a skill, a proficiency…)
  and `repeatable`;
- `rulesVersion`, raised whenever the data changes.
An owned feat stores its `choice` and `pick`; an owned class its `picks` ({ability, option}), one per time an
ability with options was gained.

**Rules** (pure):
- `feat-rules.js`:
  - `resolveValue`: formulas such as `@numeral`, `@classLevel`, `@base.fortitude`, `@mod.dex`, `@cell.uses`
    and dice like `{@numeral}d6`, worked out by a small arithmetic parser (no code runs).
  - `heldFeats`, `heldAbilities` (each held ability with its legacy stage and its table cell's uses and bonus),
    `sourceGrants`, `sourceRules`: what a character holds, its options chosen and its picks in place of `@pick`.
    `sourceRules` is `resolveSourceRules(expandSourceRules(sources), context)`: the agent's and NPC's derivations
    expand once and resolve the expansion for each context they reach.
  - `splitRules`, `rollModifiers` (`rollFieldModifiers` for every part in one pass), `ruleEffects`, `ruleNotes`,
    `derivedModifiers`: what applies to a roll, what has to be asked, and what changes derived numbers.
  - `offeredEffects`: what a card offers (`rerollOffers`, `threatCutOffers`); `ruleSourceRef`: a rule's source.
- `rule-problems.js`: `ruleProblems`, what the pack tests check (the stance, trick and action fields each apart).
- `feat-conditions.js`: `matchWhen` reads a rule's `when` from what a roll knows. A reader answers true, false or
  undefined (can't tell), and an undefined rule becomes a box in the roll dialog. `topic` (a Knowledge check
  about a skill) is true when that skill gives the synergy and asked otherwise.
- `feat-uses.js`: uses stamped with the period they were spent in (session, mission, scene, combat, round,
  conflict). A record from an earlier period counts as nothing, so nothing is cleared when a period ends.
  `missionCount` and `sceneCount` are world settings `newMission` and `endScene` raise. Marks (a rage) are
  stamped the same way (`marksInForce`); as a period ends (`PERIOD_HOOK`, a new round, a combat's end) the
  characters holding one are worked out again, so what a spent mark raised drops.

**Derivation.** `deriveAgent` gathers the sources (its feats, and each class's abilities up to its level),
adds their grants to the origin's before anything else is worked out, then works out the rules' formulas
with the agent's numbers. `derived` modifiers (only those whose circumstances certainly hold) change vitality,
wounds, Speed, Defense, saves, Initiative, Knowledge, action dice, DR, armor's penalties (toward 0, never past),
stress and subdual resistance and the threshold scores. The rules are kept as `system.rules`, and the "actor"
effects that certainly hold, merged, as `system.featEffects` (runScale, evasion, initiativeTwice…). `deriveNpc` does
the same for an NPC's feats. The origin panel still lists only the origin's own grants.

**Rolls** (`module/actions/feat-rules.js` `rollRules`): the skill check, Knowledge check, save and attack
dialogs show a box (`templates/dialogs/feat-toggles.hbs`) for each rule they can't decide, and after the dialog
the rules are worked out again with what the player chose (the check, the action, the trick, the range).
Modifiers go on the card under the feat's name; `threat`, `error` and `cap` modifiers move the ranges and the
cap; attack effects join the ammunition's (`assembleAttack` and `damageFor` read `aimBonus`, `flankBonus`,
the melee-fire switches, trick penalties, `freeTricks`, `sneakDice` and `baseDamage`). Initiative and a
target's Defense take only what certainly applies, as a quick check (`quickRules`) does, which puts the same
fields on its card as the dialog's checks (`ruleCardFields`). A rule with uses is always asked; its use is spent
as the card posts and given back if the card is deleted (`ruleUses` on the card).

**Owned copies.** `syncRules` runs on the GC's client when the world is ready: an owned feat or class whose
compendium entry has a higher `rulesVersion` (read from the pack's index) takes the entry's `FEAT_RULE_FIELDS`
or its abilities' `ABILITY_RULE_FIELDS`, keeping its choices. A copy is matched to its entry by
`_stats.compendiumSource`. One with no link back is matched by name only when it's a Talent or Specialty, or a
feat on an NPC: sample NPCs imported before the `npcs` pack linked its items carry none. The parse stage keeps the
same written fields (`writtenRules`).

**Sheets.** A feat's sheet lists what it does (`describeGrant`, `describeRule`), and on an agent asks for its
option and pick; a class's sheet does the same for each ability. The agent sheet marks feats still waiting for
a choice (`spycraft.warnings.featChoice`) and lists each feat's notes under it. A feat's and a class ability's
stances and actions are buttons (`ruleButtons`), on the agent's rows and among an NPC's play buttons. An
action's or stance's button reads its short `label` and shows its `text` on hover; the pack test asks for a
label once the text runs past `LABEL_LENGTH`.

**Stances, tricks, hits, reactions and actions (M14).** Five more rule kinds:
- `stance` (p178): `system.stance` holds the stance rule's ref, so a character is in one at a time. The feats
  panel and the NPC's Combat tab enter and leave it (`enterStance`, a half action in combat); becoming helpless,
  prone or sprawled (or the stance's own `endsOn`) drops it, and so does an attack its `attacks` doesn't name (M62). Its effects are the feat's other rules with `when: {stance}`, which `rollerContext` reads.
- `trick` (p178): the attack dialog's trick list adds the feat tricks of the weapon's group (`trickGroup`), shown
  for every action one goes with (a Kick, a Trip). Its effects are rules with `when: {trick}`; `attacks` posts
  that many cards (Double Jab); `damagePerDie` changes each die, never below 1 (`perDieDamage`, rules/damage.js).
- `onHit`: the attack card carries the matching ones to its damage card, and applying the damage puts each save
  to the target at its DC (`hitSaves`, "10 + @damage"); the save card's Apply gives the condition for its
  rounds (`featCondition`).
- `reaction`: attack cards offer the attacker's or the target's (`side`) reactions whose `trigger` the outcome
  sets off (`reactionTriggered`: hit, miss, missBy, threat, critical), once each (`featReaction`). Pressing one
  spends its use and opens the attack dialog for a final attack (`finalFrom: "feat"`).
- `action`: a button that spends its use and its time, then sets a status for its rounds and/or a mark for its
  period (`system.marks`). Outside a fight, what lasts a combat or a round lasts the scene. Derived modifiers
  may target attribute scores while a status or mark holds (a berserker's rage), worked out before anything
  reads the scores.
`registerCardControls` lets any module add buttons to a check card. On a task card, `registerTaskControls` does
the same, given the one who rolls from this client, and `registerTaskAmendment` names a change a player may ask the
GC to make to the task (`requestTaskAmendment`, one `amendTask` query), allowed only when its predicate says so.

**Pack tests.** Every grant and rule must pass `ruleProblems`. `AUTOMATED_TREES` and `AUTOMATED_CLASSES` list
what has been written so far: each entry in them needs at least one grant or rule, and a feat whose text says
"per session", "Pick 1" or "take this feat more than once" needs uses, options or `repeatable`.
`tests/rules/feats/<tree>.test.js` spot-check each tree's entries through `sourceRules` (`feat-data.js` loads them).

**The combat feats (M16).** Basic, Ranged, Melee and Unarmed Combat are written. What they added:
- Weapons in conditions: `weapon` matches the attack's weapon by `kind`, `category`, `sub` (its type code: AX axe,
  SW sword, HG hand grenade…), `proficiency`, `hands`, `quality` and `noQuality`. `armed` asks what the character
  carries (`armedWith`, a carried weapon counting as readied), by any of those keys or a whole `weapon` object;
  the derivations pass it too, so Defense can depend on it (Dueling Mastery). `indirect` reads an indirect attack.
- Effects: `burstMode` and `bounceMode` (a weapon that may Burst or Bounce), `shotScale` (shots used, rounded up,
  and the Autofire and Strafe limits stretched to match), `oneHandPenalty`, `autofireStep`, `strafeStep`,
  `cqbRange` (the character's own CQB Range), `saveDcBonus` (the hit's Damage and Fortitude saves),
  `reduceDcBonus` (its blast's Reflex save), `deviationTwice` (the attacker keeps either roll),
  `unarmedDamage`, `damageTypes` and `damageScale`. Booleans, lists and objects pass `resolveValue` unchanged.
  The attack dialog works out the weapon's effects before it opens (`earlyEffects`), for the choices it offers.
- `sourceRules` drops a rule whose `when.withoutFeat` names a feat held, and strips that condition from the
  rest: a greater feat replaces a lesser one's numbers, ranges and actions everywhere (Berserker Mastery's rage).
- `uses.pool`: rules in one pool share their count (`useKey`), as every Berserker feat's rages do.
- A stance's `speedMax` stops players' token moves past it in combat (`moveLimit`). A trick's `time` is what
  the attack costs (Chop!'s full action). An `onHit` with `on: "threat"` lands only on a threat or critical, and
  its `status` may last `rounds`. A target's `defense` rules with `field: "threat"` shrink the attacker's threat
  range as an Anticipate does (Guard Stance). Reactions read the card's weapon, action and trick (`featWeapon`).
- Grapple tricks (`group: "grapple"`) join the grapple benefits when the winner's standing meets their `needs`
  (`benefitNeedsMet`), and `useGrappleTrick` applies their statuses, damage (unarmed or the weapon's, `times`
  over, in their own types) and save, posting their `summary` for the rest.

**Stances and tricks, second pass (M62).** `module/rules/stance-moves.js` holds the pure parts (what ends a stance,
the squares a push or shift goes to, the round-long dodge entries); `module/actions/stance-moves.js` the rest:
- An `onHit` rule's `push` (feet) moves the target as the damage card applies the hit (`forceHitSaves`, which now
  takes the attacker's uuid): a square at a time straight away, a forced move (`placeTokens`); a taken or walled
  square deals 1d4 subdual instead. `pushOnce` pushes a target once a round, on the applying client.
- A `reaction` with `attack: false` may `shift` the reactor (`farSide`, `step`, `besideTarget`), make a free
  `maneuver` (`startManeuver`'s `free` and `against`), or `turnDamage` (a damage card of the attack's formula
  against its attacker, `turnDamage` in damage-roll.js). Its use is spent only once it can go ahead (`reactWith`'s
  `commit`). The trigger `attack` fires on a hit or a miss.
- The combatant's `dodges` ({source, opponent, dodge}) last until its count comes round (`turnStartReset`). An attack
  card's `hitDodge` and an action's `dodge` write them; `defenseFor` adds up those against the attacker and an
  Anticipate's, as dodge bonuses stack (p330; F-220). The active GM's `watchCards` keeps a card's entry, and an opponent's `missedInitiative`
  on an adjacent miss, in step with the card's outcome, filed under the card's id.
- A stance's `enterInitiative` (an attribute key) goes on the count as it's entered; `attackInitiative` adds to an
  attack's fluid. `sprawlProne` on a stance swaps sprawled for prone (`statusInPlaceOf`). Statuses whose condition
  has `endsWithRound` (`readyStanceHit`) go as the round ends.

**Maneuvers, second pass (M64).** `module/rules/maneuvers.js` holds the pure parts, `module/actions/maneuvers.js` the
rest:
- A maneuver effect may carry `nextAttack` ({value, lasts: "nextRound"|"combat"}), `push`, `stepBack` or `followUp`
  ("finalAttack" with a `penalty`, or "tripBack"). Feint's criticals, Taunt's and Threaten's losses carry
  `nextAttack`; Bull Rush's win `push`es and its loss `stepBack`s; Trip's critical win and loss carry the follow-ups.
- The combatant's `nextAttacks` ({source, opponent, value, until, label}) hold the bonuses. The attack dialog adds
  those against its target (`nextAttackModifiers`) and drops them once the card posts (`nextAttacksSpent`, in the same combatant update as `recordAttack`). `until` is
  the following round, or null for the combat's end, which deletes the combatant anyway.
- Bull Rush's push (`bullRushSquares`) is 1 square + 1 per 4 points of margin + 1 per Size category bigger. Contest
  summaries now carry `margin`. The push uses `pushAway` (module/actions/stance-moves.js, split out of M62's
  `pushFromHit`); something in the way stops it, and the target takes the actor's unarmed damage (`dealTrickDamage` in
  module/actions/grapple.js, which grapple and maneuver tricks share; their saves go through save.js `rollHitSaves`). The obstruction's own save or check is the GC's.
- A trick rule whose `actions` name a maneuver is offered by `startManeuver` (`maneuverTricks`), and kept on the
  contest's state as `trick`. Its fields: `modifier` (the acting side's check), `win` ({damage {from: "unarmed",
  times, types}, flashBang, save, self {add, remove} as a grapple trick's, stress, defense}), `spare` ({lose, critLose}: effects a loss leaves out, by
  status, note or follow-up key; `sparedEffects`) and `oncePerOpponent: "combat"`, kept on the target's combatant's
  `maneuvered` under `trick-<key>-<actor id>`. `ruleProblems` checks them (`maneuverTrickProblems`). A Trip back is
  started with `back`, so it can't prompt another.
- Effects in the new "maneuver" scope are read as the contest resolves, with the weapons held ready:
  `threatenLossCut` (CQB Mastery) and `threatenLostAttack` (CQB Supremacy's final attack follow-up).
- Contest kinds may offer buttons once the contest is over (`afterControls`, run on the clicking user's client by
  `after`), and name the `actions` that may still run then (`afterActions`). A maneuver's follow-ups are these: the
  final attack opens the attack dialog with the opponent targeted and a `preset.penalty`, and a follow-up is marked
  used once its card posts.
- Dodge entries may be `plain` (Fake Out's +2, `plainDefenseAgainst`), which add apart from the dodge, so a dodge
  bonus's losses (vulnerable, laser damage) don't take them.

**Hits, threats and drops (M65).** `module/rules/hit-triggers.js` holds the pure parts, `module/actions/hit-triggers.js`
the rest:
- Drops: the damage card's `applyTo` keeps each target's wounds and statuses from before the hit and, once the card
  records whom it hit, calls `afterDamageApplied`. `droppedBy` decides: a special character's wounds from above 0 to
  0 or less, or a standard one newly unconscious, dying or dead. A drop is settled once per card and target by the
  `DROP_QUERY` on the active GM's client (`askOrRun`), which keeps the targets in the damage card's `drops` flag. It
  adds to the attacker's combatant `drops` and posts a note with a `drop` flag ({attacker, target, weapon, overrun,
  used}).
- Effects: `armedIntimidate`, `dropIntimidate` (Stone Cold's limit), `overrunAttacks` and `vengeance` (actor scope),
  `teamMark`, `backhand` and the Cheap Shot trio `cheapShotDouble`, `cheapShotCrippling` and `cheapShotRepeat`
  (attack scope), and `tauntUndermine` (maneuver scope; its value is the rounds, `@featCount.style`, which NPCs' rule
  context now carries too). Backhand's subdual is a `damageTypes` rule in the same box as its `backhand` effect.
- Intimidate: `intimidateModifiers` gives Stone Cold's `dropBonus` and Backhand's +4 morale (the actor's `backhand`
  flag, a minute of game time per opponent). A check situation on `skillChecks("intimidate")` adds them to every
  Intimidate check, typed or untyped: from the dialog, a contest's quick check (a Threaten's, against the other side's
  roller) and the dialog's odds. `armedForIntimidate`
  is a weapon held ready or `armedIntimidate`; the Coercion situation refuses a weapon demand without it.
- Overrun: the action sets an `overrun` mark for the combat. `overrunners` are combatants on the attacker's side
  (team-rules `sideOf`) holding the mark and `overrunAttacks`, less their combatant's `overrunUsed`. The note's button
  opens a final attack with the weapon on the attack card (`state.source`) against another target, and
  `OVERRUN_QUERY` spends it. The note and M69's approach note are `registerNoteAction` kinds (`module/chat/note-actions.js`):
  a flag with `used`, a button for the owners of the character it names, and a query that spends it on the GC's client.
- Attack cards: `syncHitCard` runs beside M62's `syncStanceCard` in `watchCards`, which calls them only when the
  card's outcome changes (an `outcomeTracker`, `module/chat/cards.js`). Cards with no `teamMark`, `countHits`
  or `backhand` are passed over.
  - The combatant's `teamMarks` ({source, opponent, value, round}) are added by `withTeamMark`, once a round per
    opponent, and dropped by `turnStartReset` once the marker's count comes round. `teamMarkModifiers` gives
    teammates on the same side the best mark on the target.
  - `unarmedHits` ({card, opponent, round}) count non-final unarmed hits, on cards the roll stamps `countHits` (an
    attacker with a `secondHit` reaction). The card that is the second on its target
    (`secondHitCard`) carries the `secondHit` flag, which re-renders it for everyone. The `secondHit` reaction trigger
    reads that flag (`reactionTriggered`'s new `card` argument).
- Gun-Fu's vengeance: a hit applied to a character with `vengeance` records its total under the attacker
  (`vengeance` flag, `withVengeance`). The next attack on them takes it off (`takeVengeance`, the target-bound `card`
  attack step "vengeance"),
  and the card's `attack.vengeance`, with an unarmed strike or a handgun, reaches the damage card. Its "Gun-Fu" button
  turns the hits into that one amount before they're applied.
- A reaction's `gainDice` (with `time` and `attack: false`) gives bonus action dice (`gainReactionDice`): Strut.
- Status numbers: an ActiveEffect's `flags.<system>.adds` holds condition effects on top of its status's own.
  `addStatusWithAdds` sets them (replacing, or with `sum` adding as `sumAdds` does). The data models pass every active
  effect's `adds` as `conditionAdds`, and `conditionModifiers(statuses, adds)` adds their number fields. New statuses:
  `atemi` (ends with the scene) and `undermined`, whose `noDice` makes `surchargedCost` refuse any action dice.
- Cheap Shot's flag gains `weaknesses`, those landed this scene; `cheapShotRefusal` allows another only with
  `repeat`, at a new weakness. `cheapShotAdds` gives the doubled and crippling extra.
- An onHit rule's `attributeHit` ({choose, amount}) runs `attributeHit`: the applier picks the attribute, and
  `atemiLoss` keeps it at half the score before any Atemi, or more.

**Feat picks and choices (M66).** `module/rules/feat-picks.js` holds the pure parts:
- A `bonusFeats` effect with `trees` is a class bonus feat limited to them (the 13 classes' Bonus Feat, Intense
  Study); `prereqCareerLevel` reads its feats' career level that much higher. `bonusFeatSlots` reads them from the
  same rules `classFeatCounts` does, so a lapsed class keeps them.
- The agent doesn't mark which feat fills which pick. `deriveAgent` fits them (`fitBonusFeats`, a bipartite matching
  through `featFitsChoice`, so feat-tree qualities open trees here too) from the permanent feats chosen, less a
  Specialty's `choiceTree` feats. Only feats past the free choices that fit no pick are warned about
  (`bonusFeatTrees`). A feat met only at Intense Study's higher career level is `boosted`: it may fill only such a
  pick, is fitted first, and is unmet without one. `featChecks[id].bonus` names the class a feat fits.
- `allowances.feats` gains `bonus` (the slots with `taken`) and `free`. The builder lists each class's picks and
  marks the feats that fit them; the archetype filler and the Level 5 Agents macro take a pick's trees once the free
  choices are used (`pickFeat`'s `trees` and `careerLevelBoost`).
- `prereqBoost` may say `on: "bab"` or "careerLevel" (Magic Touch). `boostedFacts` adds a tree's boosts, and derived
  `prerequisiteBoosts` carries them to the builder's list, archetypes and temporary feats, which read the plain
  `prerequisiteFacts` before.
- Prerequisite terms (`module/rules/prerequisites.js`): `Name (same)` wants that feat with the same `choice` as the
  feat checked (Master's Art, Grand and Perfect Skill Mastery, Mark of a Professional, Practice Makes Perfect), and
  `the chosen Basic Skill feat` the feat whose `optionKeyOf` name is that choice (Advanced Skill Mastery, False
  Start). The facts' feats carry their `choice`, and the checked feat's goes in `facts.choice`; with none, both
  read as any. `(any)` now matches the bare name too, as owned feats keep their option apart. The parser writes
  these from `SAME_CHOICE` (scripts/parse/prerequisites.js).
- `featCovers` ({option, skill}) on a class ability widens the Basic Skill feat of that option, and any feat with
  that option chosen, before their rules are worked out (`widenFeatSource`): grants on its skills gain a copy on the
  new skill, and `when.skill` and `when.topic` gain it. Glib Explanation (Hustler, Intimidate) and Statesman
  (Diplomat, Profession) also name their Skill Mastery feats' option with `featOption`.

**Weapons in hand and themed contacts (M67).** No new module; the pieces sit where the rules they change are:
- `alwaysReady` (attack scope, read with the weapon): `alwaysReadyFor` in `module/rules/feat-rules.js` says a carried
  weapon counts as readied (Knife Basics, Steel Rain). `armedWith` takes `{rules, improvised}`: always-readied
  weapons join those held ready, and each entry says whether it's improvised. `armedOf` (module/actions/feat-rules.js)
  passes both, for the roll context, final attacks and Intimidate. The data models pass the improvised flag only, as
  their rules aren't worked out yet. `readyForAttack` draws nothing for an always-readied weapon.
- Handling: `chargeHandling` names its action `draw`, `pickUp` (a dropped weapon) or `holster`, and passes the weapon.
  `takeAction`, `recordAttack` and `actionTimeFor` take `{weapon}` (a `weaponDescriptor`) into the context, so an
  `actionTime` rule may have a `weapon` condition (Knife Basics' and Steel Rain's draws, Gun-Fu's firearm pick-up,
  Gunnery's vehicle weapons). Quick Draw lists `pickUp` too.
- The attack dialog: `layDownFire` offers Cover Fire and Suppressive Fire (and their final attack) with a weapon
  other than a firearm, `strafeMode` offers Strafe without Full Auto mode, `strafeShots` sets the shots a Strafe uses
  in all (and lets it reach any square), and `ignoreImprecise` skips `IMPRECISE_EFFECTS`.
- `aimBraces` (actor scope): `aimCombatant` asks to Brace as a free action after the Aim, with Brace's count change.
- Battle Hardened is two modifiers (+3 with attacks and skills) whose `status` condition is `suppressed`. Whatever's
  Handy's Defense reads `armed: {improvised: true}`, which a derived modifier can't ask about.
- Contacts: a Contacts feat's contact rule carries `later`, its theme in a few words. A contact's `themeFeat` names the
  feat; while the agent holds it, a Networking contact enters play at `THEMED_GRADE` (associate) at least
  (`contactGrade`'s `themed`). The contact sheet offers the agent's `laterThemes` for Networking contacts.

**Luck, die costs and taking 10 (M68).** New: `module/actions/black-cat.js` and `module/actions/rerolls.js`; the rest
sits where the rules it changes are.
- Prices: `ruleCosts` (module/actions/check.js, in place of `cutThreatCost`) takes `threatCostCut` off a check's threat
  price and adds the roller's status numbers. The attack card adds `missCost` (attack scope) to `errorCost`, and
  `strayCost` goes on the card for `criticalMissOptions`, whose `STRAY_MISSES` rows cost that much more. Grand Skill
  Mastery and Practice Makes Perfect are `threatCostCut` and `errorCost` per option; Home Turf's and Clean and
  Polished's asked rules share a `box`.
- Condition numbers: `conditionModifiers` adds `error` (every check's error range) and `threatCost`, from a condition's
  effects or a status's `adds`. The `blackCat` status (`endsWithScene`) has `error: BLACK_CAT_ERROR`. Skill checks,
  quick checks, Knowledge checks and attacks read them from `conditionEffects`.
- Black Cat: an action's `curse` (a count field, `@featCount.chance`) is an action part. It takes the user's targets,
  refusing none or too many, and runs `onCurseQuery` on the GC's client (`askOrRun`). Each target gains `blackCat`
  with flags `{by, adds: {threatCost}}`, the cost from the curser's `curseThreatCost` (Tough Luck, actor scope). A
  target holding another curser's is spared and named in a note. `statusEffectsOf` is exported for it.
- The card (module/rules/check-card.js): `anyError` (All or Nothing's `anyError` and `anyAttackError` effects) makes a
  roll in the error range err on a success; once activated, the outcome fails. `boostCap` lifts the cap 10 a boost to
  `BOOST_CAP_MAX` (`boostedCap`, which the card shows).
- Re-rolls: `reroll` effects have their own scope, so no roll gathers or offers them. `rerollOffers` (feat-rules.js, through `offeredEffects`, which `threatCutOffers` shares)
  lists those whose `when` holds or whose `box` was ticked (Meticulous shares its key-skill box), with uses left, and
  `rollSkillCheck` puts them on the card as `rerolls` ({ref, name, dice, failedOnly}). `rerollsLeft` decides which the
  card still allows. The `reroll` change sets a new natural, clears boosts and activations and records `rerolled`;
  it's a `PLAYER_CHANGES` entry. The card action spends the die, then the use, rolls, and refunds both if the card
  refuses.
- Taking 10 and 20: `canTake` takes `take10Error` (Well-Funded's 20). `requestFeatures` reads `requestTake10`, which
  the Request dialog offers as a box. `knowledgeActive` makes a Knowledge check active and boostable; `knowledgeTake`
  adds a Take select to its dialog, checked with `canTake`, its time on the card's reason. Saves read rules with the
  `save` scope now: `saveTake10` (with the dialog's box) and `saveNatural20`.

**Style moves, third pass (M69).** `module/rules/style-moves.js` holds the pure parts, `module/actions/style-moves.js`
the rest:
- A trick's `moveFirst` ({feet} or {speed}, `toward`, `through`) makes it a sheet button (`ruleButtons`' `featMove`).
  `moveThenAttack` picks the square (`pickSquare`), checks it with `leadInProblem` (the straightest path, walls, a
  taken square, the opponents who stop a move from `stoppingSquares` in module/actions/exertion.js, and the feet won
  toward the target), places the token as a forced move, and opens `rollAttack` with `preset.trick`. A closed dialog
  puts the token back. Off a square grid, or a scene not viewed, it posts a note and opens the attack.
- A reaction with `cleave` asks for Cleave Supremacy's step (`cleaveStep` effect) before its use is spent; the step
  adds to the combatant's `travelled`.
- Trick fields the attack dialog reads: `against` (statuses the target needs, `trickFitsTarget`) and `coupSprawled`
  (`coupOnSprawled`, which the Coup de Grace action's filter and check take). `preset.trick` selects a feat trick.
- Effects: `doubleDodge` (attack scope, passed to `attackDefense`, which adds the dodge left once more),
  `sharedSquareDr` and `adjacentDr` (`closeDrAgainst`, which the damage card's `applyTo` puts on the hit as
  `closeDr`; `drAgainstHit` adds it to the natural DR), `levelFlankGuard` (`levelGuarded` in attack/situation.js,
  reading `careerLevel`, which an NPC's data model sets to its Threat Level) and `cleaveStep`.
- Stance fields: `steps` (bonus 5-ft. steps a round, `bonusSteps`, which multiplies `moveFor`'s step), `noRun` and
  `speedMax` (`stanceMoveBlock`, giving `cantMove.stanceRun` or `cantMove.stance`), and `bars` (checks it rules out,
  `stanceBarsCheck` in rollSkillCheck).
- The `approach` reaction trigger never fires on an attack card. The active GM's `moveToken` hook looks for opposed
  tokens whose holder has one that holds (`approachReactions`) and whom the move came beside (`cameNear`), and posts a
  note whispered to the holder's owners with an `approach` flag ({holder, mover, token, ref, used}). Its button
  targets the mover, takes the weapon `finalWeapon` picks for the rule's `armed`, makes the final attack, spends the use
  and marks the note used through `APPROACH_QUERY` (a `registerNoteAction` kind, as Overrun's drop note is).
- A reaction's `maneuver: "grapple"` starts `startGrapple` without its action (Open Stance), its use spent once the
  contest posts.

**Climbing, footing and the outdoors (M70).** No new module; each piece sits beside the rule it changes:
- Climbing: `climbFeet` (rules/athletics.js) gives a Climb's distance up, down and across from the tier and the
  `climbUp`/`climbDown` effects (multiples of Speed). A situation on `athletics.climb` (actions/body-checks.js) puts
  `climb` ({speed, up, down}) on the card, whose note reads it; a catching check's card carries none. `fallCatch`
  takes `upTo` (`catchFallUpTo`). `withClimbingFeats` (rules/conditions.js) takes climbing's +2 off `attackers.all`
  when `climbUnhindered`, as the agent and NPC derivations store `conditionEffects`. footing.js skips the Climb card
  after damage with `climbSteady`. Spider Basics' Initiative is an `initiative` modifier with `when.status`.
- Falls and Tumble: `fallFor` takes `fallShorter` off the distance before the Fall tool's dice and stress.
  `tumbleOutcome` takes `{full}` (`tumbleFull`).
- DCs: the `checkDc` check effect joins the situation's `addedDc` in rollSkillCheck, so it reaches a DC the GC sets
  later too. Equilibrium Mastery's and Spider Supremacy's boxes share a `box` across an effect and an error modifier.
- Moving (actions/exertion.js): `moveSpeed` adds `terrainSpeedBonus` (rules/movement.js) where `terrainAtPoint` names
  one of the `terrainCovers`; `movementAction`'s `standardReach` comes from `standardReachFor` (`totalDefenseMove`
  under the totalDefense status). `passOpponents` skips the adjacency stop in `moveLimit` and the opponents in
  style-moves.js `pickLeadIn`.
- Jumps: `jumpDistance`'s `running` percent applies to the run-up jumps, rounded up, after `bonus` and before the
  height limit. The Jump card's state carries it.
- Terrain: the `notTerrain` condition reads the map as `terrain` does (both `MAP_CONDITIONS` lists name it).
  `overlandTravel` gives Table 2.22's rate for each terrain in `overlandTerrains` at Speed + 10, or every terrain a
  column easier with `overlandEase` (`TRAVEL_COLUMNS`); the Forced March result lists them. `raiseTreeInsight`
  (rules/feat-rules.js) adds `terrainInsight` to the insight modifiers of the agent's Terrain-tree feats in the
  stored `rules`; the derived numbers don't need it, since no Terrain feat's insight is derived.
- Hazards: `breathSaveDc`'s `extra` takes `breathRounds`.
- Tables: Tracking (rules/dc-tables.js) gains a `pace` group (p169's text), whose `full` row Trail Signs scales to 0
  through `tableRows`.

**Requested gear and Possessions (M71).** `module/rules/requested-gear.js` holds the pure part, and
`giveRequested` (actions/gear-arrivals.js) the Foundry side:
- A new `requested` effect scope, read per item with `requestedContext` ({weapon, gearKind}: a weapon's
  `weaponDescriptor` plus `autofire` from its `fireModes`; ammunition reads the weapon its `system.weapon` names).
  `requestedChanges` turns `requestShotScale`, `requestQuantityScale`, `requestExtra`, `requestDoses` and
  `requestPower` into the new quantity, reloads (a weapon's `system.reloads`, an ammunition item's `system.reloads`)
  and doses (the `poisonStock` flag, now `POISON_FLAG` in rules/covert-gear.js), and a Power Rating rise.
- Once an item: `giveArrivals` folds what a request brings into its one update per item, and `giveRequested` gives it from
  an `updateItem` hook when `system.pick.source` becomes one of `REQUESTED_SOURCES`, or an ammunition item's
  `system.weapon` is set. The `createItem` hook gathers one creation's items per agent (`queueArrival`), so they come in
  one update and one note. It marks the item with the
  `requested` flag ({given, power}); GearModel's prepareDerivedData adds `power` to the boosted Power Rating, 10 at
  most. Included items (`includedWith`) are skipped.
- The `gearKind` condition reads `context.gearKind`. `bug` joins COVERT_KINDS, read from "Bug, …" names.
- `kindPossession` ({kind}, a "picks" effect) becomes `pickFeatures().kindPossessions` ({count, caliber, kind});
  `withFavoredGear` appends them to Table 4.2's slots. `fitPossessions` takes items as Calibers or `PossessionFit`s
  ({caliber, gearKind, qualities}): a slot with a `kind` takes only `possessionKindOf` matches, which go there first.
  The loadout's inventory entries carry `gearKind`; the builder passes the same shape to `possessionRoom`.
- `bugRangeScale` multiplies a bug's increment in `signalOf`, before Electronic Warrior's percent; `ownedNumbers`
  takes the item's `kind`.
- `requestDeliveryHalf` ("request") halves `rollDelivery`'s time once more. The Gear check reads `fieldGear` and the
  new `gearCheck` scope together (`gearCheckRules`): `gearCheckBonus` adds to the roll, and `gearCheckFree` (with uses)
  spends no Reserve Common Item and lets a check run with none left.
- The `improvised` scope: `findImprovised` adds `improvisedBonus`, offers every Table 5.12 weapon with
  `improvisedAnyType`, and in a started combat takes an `improvisedFree` use instead of the die.
- `unbreakable` ({name}, "actor", "set") is read by the Repair card's Apply through `unbreakableItem`.

**Skill points and picks (M72).** In `module/rules/skills.js` and `module/rules/cross-class.js`:
- `rankCost(classSkill, rank, cheapRanks)` and `ranksCost` price ranks with the `cheapRanks` effect (Well-Rounded's
  3). `spendSkillPoints`, `levelSpending` and `distributeRanks` take `cheapRanks`; the agent's `skills.<key>.cost` is
  the next rank's, and `skillPoints.cheapRanks` hands it to the respec (RespecApp's `#pooled`) and the respread.
- `skillPointsFor` effects name a `skill` (Field of Expertise's "@option" with `eachOption`); `earmarkedSkillPoints`
  reads them per rule, and `spendSkillPoints({earmarked})` pays that skill's costs before the bonus pool, returning
  `earmarked` [{skill, total, used}] (the agent's `skillPoints.earmarked`, the skill points line's tooltip).
- `pairedSkills` ([[a, b]], one rule per Talented option) feeds `pairedRanks`, which raises `held` after `ranksHeld`;
  `skills.<key>.paired` is what the pair gave, which the respread leaves out.
- `bankSkillPoints` (I Can Swim) sets `skillPoints.banked`: the latest level's remaining points plus the unused bonus
  pool, null without it. Earlier levels with points left warn `bankedUnspent` (only confirmed in the builder).
  creationSteps and levelSteps don't ask to spend banked points. actions/skill-bank.js registers a check dialog part
  whose button buys one rank at the latest level (`bankedRankCost`); dialog parts' fields now render in a GC's
  requested roll too.
- grants.js: a "lowest" or "highest" grant's `choice` counts only among `extremeTies`; `extremeChoices` lists each of
  one feat's grants' ties for the feat sheet's `tiePicks` selects, which `_processFormData` folds into the grants.
  `rulesUpdate` keeps an owned feat's grant choices (`keepGrantChoices`), as an origin's.
- A `temporaryFeat` action may say `per: "session"` (Everyday Genius); takeTemporaryFeat stamps the session epoch.
- Cross-class abilities: a class ability may carry `crossClass` entries ({key, label, className, name, cell, level,
  grades, grants, rules, options, slots}), written by scripts/cross-class.js from `CROSS_CLASS_LIST` and checked by
  `crossClassUpdate` in a test. Its `options` are the entries' keys ("advocate: by any means"). `heldAbilities` adds a
  source for each entry picked, ref `ability:<class id>:<key>`, with `classLevel` the entry's level, `numeral` and
  `cell` from its list entry, `gained` the times picked (up to `grades`), and its own options from picks filed under
  its key. `native` (the agent's held abilities as cross-class keys) skips one already held; deriveAgent warns
  `crossClassHeld` and `crossClassRepeated` (`crossClassProblems`). The class sheet's `crossPicks` selects take a
  pick's own options (`crossClassSlots`). `crossClass` is one of ABILITY_RULE_FIELDS.

**Rage, fatigue and pushing through (M73).** `module/rules/endurance.js` holds the pure part, and
`module/actions/endurance.js` the Foundry side:
- An action's `after` ({status: "exhausted"|"fatigued", per}) rides on the status it sets as the effect's `after`
  flag (addStatusFor's and addStatusWithAdds' `flags`). A `deleteActiveEffect` hook, on the client that took the
  effect off, gives `gainConditionOn(after.status)` for `roundsHeld × per` rounds. `roundsHeld` reads the effect's
  `start` against its combat's round, else the clock (6-second rounds, at least 1).
- An action's `ends` (a status key) is an action part that removes it; its button shows only while the status is
  held (`ruleButtons`). `ownCount` limits it to the character's own count in a started combat (`ownTurn`).
- An action's `boost` ({attributes, status, rounds}) asks which attribute and gives `boost.status` (the notCondition
  `mentalLeap`) with `adds: {attributes: {<key>: value}}`; `value` is the rule's resolved top-level value.
- conditionModifiers and expandConditions take `{awake}`: dying doesn't imply unconscious (consciousAtZero). The
  agent works its conditions out after the level effects, for `awake` and `shrugFatigue` (fatigued's numbers left
  out). `heldConditions(actor)` is the actor-side expansion that the combat budget, condition play, conflicts and the
  sheet use. A stabilize roll or Medicine doesn't add unconscious with consciousAtZero.
- Each agent attribute has `steady` and `steadyMod`, the score without fatigued's and attribute damage's toll
  (`strainOf`). The check-scope `steadyCheck` and attack-scope `steadyAttack` effects make a roll take `steadyMod`
  (`steadyAttributeMod`) and `steadyModifiers(conditions)`, which drops the shaken numerals'
  numbers. NPCs have no `steadyMod` and fall back to `mod`.
- A class ability's option may carry `picks` ({count, kind: "classSkill"|"skill"}). They're filed in the class's
  `picks` under `optionPickKey(ability, option)` ("madSkillz.hardWired"), shown as the class sheet's `optionPicks`
  selects, and put in place of `"@optionPicks"` in that option's rules by sourceRules (a source's `optionPicks`).
- Guts: `ouchDie` (hits.js `injure` rolls `ouchFormula`), `shrugFatigue` (also off the round's fluid count in
  documents/combat.js) and `gutsReturn`. startDramaticScene calls `scheduleGutsReturns`, which flags each eligible
  dead agent with `gutsReturn: {at, rounds}`; a clock tick past `at` calls campaign-play's `reviveAgent`, which
  reviveFallen now uses too.
- Death Ride: an `updateActor` hook on a vehicle whose `moving` turns false adds `deathRideToll` (the conditions
  `healthConditions` gives the driver's wounds) to a driver who holds the `rideOn` rule.

**Final attacks and special strikes (M74).** `module/rules/strikes.js` holds the pure parts (and `strikeProblems`,
which ruleProblems calls), `module/actions/strikes.js` the Foundry side:
- Actions: `finalKinds` names the weapon kinds an action's final attack may use (`finalChoices` in `finalWeapon`;
  "unarmed" only when listed), and `otherWeapon` takes the ready 1-handed weapon the combatant's new `weaponAttacks`
  (each attack's weapon id this round, which recordAttack fills and roundEndReset clears) counts least (`offHandWeapons`).
  `ownCount` is now an action part of its own for any action (endurance.js still checks it for `ends`).
- useFeatAction sets an action's mark before its final attack, so the mark's modifiers count on it, and puts the marks
  back if the dialog closes. A part's state may say `finalAttack`, which makes the action a final attack and takes away
  its `extraHalf` (Tempo's Level 9 Surge). It reads `when` with the user's target too (`targetContext`), for Contempt's
  `targetSpecial: false`.
- The `fullRound` duration: a mark `per: "combat"` with `round`, a new mark field. Combat#_onStartTurn drops the marks
  `fullRoundMarksKept` doesn't keep: those set in an earlier round. Outside a fight it lasts the scene, as "round" does.
- Uses: `uses.round` caps a longer period's uses a round, a second record under the rule's key (or `roundPool`'s) with
  `per: "round"`; `usesLeft` takes the fewest, or with `{period: true}` the period's alone, which ruleButtons show.
  Outside a fight (no round epoch) the round cap is skipped. `spendRuleUses` returns every limit's record (`spentRecords`),
  so a refund (a deleted card, a closed dialog) gives back the round's use too.
- The `surge` action part: `surgeFinal` (actor effect) asks whether the extra action is a final attack, and
  `surgeTeammate` asks which teammate combatant gets a half action back (`SURGE_QUERY` on the GC's client).
- Hurricane Kick: a trick's `split` asks after the dialog how many kicks each other targeted opponent within reach takes
  (`splitKicks`, `splitAttacks`). roll.js's extra cards take `kickAt(entry)`: that opponent's Defense with no cover,
  critical range and price, and missedInitiative; Gun-Fu's vengeance stays with the first.
- Tricks: `allies` warns (and stops a player) when the target isn't a teammate (the `chosen` attack step
  "teammateTrick"; `isTeammate`, rules/combat.js
  `sameSide`: the same non-neutral side, which close-combat.js's Lifeline uses too), and `noDamage` puts `noDamage` on the card.
- Reactions with `attack: false` that react() hands to `strikeReaction` (registered with `registerReaction` from
  `registerStrikes`): `poison` (a contagion id; `dice` paid first,
  `POISON_QUERY` exposes the target, flags `strikePoisons`, and calls hazards.js `settleContagions` for an instant
  onset), `heal` ({wounds, vitality}, `HEAL_QUERY` runs healTracks; `oncePerTarget: "scene"` is the reactor's
  `reactionTargets` flag, `usedOnThisScene`; a target with none of the tracks named is refused before anything is spent, and the query returns
  its lines and rolls' data for the note), and `smash` (targets the attacker and opens the Smash check). A
  reaction's context now carries `target.adjacent` from the card.
- Black Palm's poison is `STRIKE_POISONS["exotic.blackPalm"]` in rules/contagions.js, which `contagion()` finds: its
  secondary phase's `conditions` give drained with no duration. `strikesOnce` and `attribute` feed `poisonImmune`.
  The `strikePoisons` flag keeps, by poison, the attribute damage and drained levels the target had as it struck, and
  only what's above them keeps the target immune.
  It isn't among `contagionIds()`, so the GC's hazard tools don't list it.
- Reach: roll.js puts `reachGap` (feet past Reach, edge to edge, from `reachGap`) on the target context, for the
  `beyondReach` condition. A `reachStretch` effect at least the gap sets `missFlatFooted`; a gap past it warns
  `outOfReach`.
- `handsOnPenalty` (actor effect) replaces the 1-handed Hands-On −4 in check-tags.js.

**Sight, hearing and the senses (M75).** `module/rules/senses.js` holds the pure parts, `module/actions/senses.js`
the map side:
- `perceivesToken(viewer, subject)`: with the "sight" map reading on and both tokens on the canvas, `perceives` from the
  viewer's blinded and deafened, the subject's invisible or hidden-from, map-reading.js `inSight` and the new
  `inHearing` (walls that block sound), and with the "senses" reading `rangeIncrements` (senseModifier's increments,
  now shared as `incrementsFor`). Off the canvas or with the reading off it's true. `perceivesActor` goes through
  `actorToken`.
- Who uses it: team-rules.js `roundInitiativeBonuses` passes `sideBonuses` a `reaches(holder, member)` (rules/team.js
  now finds each member's best holder that reaches them); `sideNeverFlanked` keeps the holders the target perceives;
  check-feats.js `generousControls` and check-card.js's boost check need the roller to perceive the helper; strikes.js
  `runSurge` lists the teammates who perceive the Tactician.
- `inLineOfSight(holder, token)` and `opponentsInSightWith(token, key)`: opposing tokens in the fight whose own rules
  give an actor effect now (holdersOf, so `when: {odds: 2}` reads the map) and see the token. `slowInSight` makes
  exertion.js `moveSpeed` call `speedInSight` (`slowedSpeed`); `halfRiseInSight` makes Combat#endRound and
  startCombat's Stratagem raise call `countInSight` (`halvedRise`). The round line names the holders, and at a
  fight's start `noteRoundInitiative` posts a note for each halved rise (`spycraft.senses.riseHalvedTo`). situation.js
  flanking's `flankInCqb` needs `inLineOfSight` too.
- `senseHalved` (an actor effect listing `HALVED_SENSES`, which ruleProblems checks): "nightLight" makes lightSeen run
  `nightVisual` on dim and faint light's visual change; "smoke" passes `halveSmoke` to senseConditions, which now adds
  the smoke status's fog row's visual change (`SMOKE_ROWS`); "noticeRange" passes `halveVisualRange` to senseCheck
  for a Notice check (check.js conditionChoices passes the row's skill). `halvedPenalty` lives in rules/map-reading.js
  so senses.js can import it without a cycle.
- `closeSight` (feet): defense.js asks `seesClose` (rules `closeSight`), and sightDefense and lightDefense take
  `{closeSight}`, which drops blinded's and an unseen target's +8 and pitch black's.
- `halfStressFrom` (damage types): damage.js puts it on the HitTarget, and hits.js `shotStress` runs `typeStress`.

**Drivers, mounts and familiar vehicles (M76).** `module/rules/drivers.js` holds the pure parts, `module/actions/drivers.js`
the Foundry side (registered from registerVehicleFeats):
- Vehicle Familiarity: the `familiarPick` action part asks which vehicle in play the character picks (the one they
  drive first) and keeps `{mission, vehicles}` in the actor flag `familiarVehicles` (`FAMILIAR_PICKS_FLAG`).
  `pickFamiliar` drops the oldest past `familiarLimit(stage)` (1, 2 from stage III, 3 from stage V), and a pick from
  another mission has lapsed (`familiarThisMission`). `familiarTo(actor, vehicle)` matches the vehicle's UUID, or for
  an unlinked token's actor its world actor's.
- `familiarBonus` (actor effect, the ability's numeral): `familiarBonusOf(vehicle)` takes the best among the actors in
  play who picked it. defense.js `defenseAgainst` adds it to a vehicle's Defense, and `vehicleCrewEffects` passes it to
  `crewEffects` as `{familiar}`, which adds it to the Damage save. `drivingOf` and `sideDriving` (the chase side's
  roller) pass `{familiar}` to `drivingFacts`, and the `driving` condition's "familiar" kind reads it: unknown, so
  asked, when `familiar` isn't on the facts. The repair and healing bonus stays an asked box.
- Soup Her Up's `prepareSoup` refuses a vehicle `mayImprove` doesn't allow (`spycraft.vehicleFeats.soup.notFamiliar`),
  and `improvementsElsewhere` counts only the improvements on vehicles still `familiarTo` the Wheelman.
- `roughRiding` (actor effect, the vehicle categories): vehicle-qualities.js `readHazards` reads the qualities through
  `hazardQualities(vehicle, driver)`, which `roughRidden` gives the off-road quality, so Table 4.76's middle column
  and its speeds follow.
- `mountRiderDefense` (actor effect): `mountDefenseOf` makes a ridden mount's Defense the rider's `attackDefense` when
  that's higher, after the usual Dex and Ratings. defense.js passes the attack's dodge and Size options to it.
- One Hand on the Wheel is data: `dropTags: ["HDO"]` on the Maneuver checks that drive a vehicle or mount.
- combat-actions.js `regroupCombatant` warns (`spycraft.drivers.droneRegroup`) when `regroupBarredByDrone`: the
  combatant drives a DRN vehicle and lacks `droneControl`.
- Bail Out!: conflict/reading.js `sideStrategies` runs `bailOutOptions` (unless `anyStrategy` already opened all),
  which opens Long Gone to a chase's Prey whose roller has `bailOut` and marks it `bailOut`. The reveal records
  `conflict.bailingOut[side] = round` for such a pick, and `crashBailedOut` runs `crashSide` (now taking a `reason`)
  for this round's sides from the nextRound handler and from `postEnding`.

**Dispositions, threats and favors (M77).** `module/rules/standing.js` holds the pure parts, `module/actions/standing.js`
the Foundry side:
- `hostileStart` (actor effect, entries of `{tree, feats, steps}`): the NPC model's `startingDispositionToward` counts
  the NPC's own feat items by tree (`featCountByTree`) and passes `hostileStartSteps` as `startingDisposition`'s new
  `worse` argument, beside `friendlyStartSteps`.
- Threaten: damage-card.js `applyTo` and area.js `applyArea` take `hurtPrior` before a hit and call `noteHurt` after,
  which keeps `{combat, by}` in the target's flag `hurtBy` (`HURT_FLAG`) when `hurtEnoughToThreaten` (5 vitality or a
  wound, or 5 scene damage for a standard character). maneuvers.js `startManeuver` warns with `threatenRefusal`
  (`spycraft.dealings.threaten.range` or `.unhurt`): `threatenBar` reads the distance against `cqbRangeOf` and lets
  `threatenUnhurt` (actor effect, Glint of Madness, CQB Mastery's with `when.armed`) skip the hurt. A Threaten barred
  only by the hurt still goes ahead when something chosen later reaches the unhurt (`reachesUnhurt`): a trick with
  `unhurt: true` (One Warning), or an `actionTime` rule whose value has `unhurt: true` (Stare Down), which
  `startManeuver` asks for through `actionTimeFor`'s new `only` option before counting the action.
- `skillBonusFrom` (check effect, a list of skills): standing.js's situation on every check (`registerStanding`) adds
  `bonusFromModifiers`, the best bonus of the other skill less the check's own with its attribute, when the box is ticked. Hostile Negotiator's `when` reads the
  `disposition` condition, asked with no NPC targeted.
- `favorBribe` (check effect with mission uses): check.js drops it from the applied rules unless `honorableOffer`
  found the target honorable already, then `favorWaives` marks the card's `honorable` as `waived`.
  `honorablePenalized` decides the DC and error range in check.js and rules/check-card.js `typedDc`; social.js skips
  the failed bribe's disposition loss, and the card notes `spycraft.dealings.favorWaived`.
- `seductionToll` (actor effect): conflict/changes.js `endingChanges` adds an `attributeDamage` change per winner with
  it and loser (`seductionTolls`), which `applyChange` deals through `damageAttribute`, cut by `flooredLoss` to stop
  at `SILVER_TONGUE.floor`.
- A class ability's `callIn` may carry `dispositions: {owner, team}`: companions.js `callIn` gives the made NPC
  `calledInDispositions` toward the caller and the player agents (Security Detail).
- `teamCheck` (an effect read from the holder's rules, never merged): the rule's `team` names a skill or check, a
  modifier type, and `within` feet or `senses`, which ruleProblems checks. check-assist.js `teamCheckBonuses` reads
  each teammate's rules (teammatesOf), the feet between the tokens and `perceivesActor`, and its situation on every
  check (`registerCheckAssist`; quick and preview too) adds `teamCheckModifiers`' typed modifiers, so the best of a type
  counts.

**Hiding things and finding them (M78).** `module/rules/hiding.js` holds the pure parts, `module/actions/hiding.js`
the Foundry side:
- `stashUnfound` and `stashOnOther` (check effects, boxes on Sleight of Hand/Stash Item (Person)): stash.js's
  `hideSituation` puts `stashHide: {threatOnly, onto?, ontoName?}` on the card, and calls the roll off
  (`spycraft.stash.needsOther`) when `stashOnOther` has nobody else to aim at. `markStashed` then offers only items
  that are `smallStashable` (1 lb. or less as carried, not a vehicle) and writes the item's `stashed` flag as
  `{result, threatOnly}`; with `onto`, `plantStash` (run here when the user owns both actors, or as the GM query `plantStash`) copies the item to the
  target with the flag and deletes the original. `stashedItems` passes `threatOnly` along, and detection.js
  `stashFinds(items, result, {threat})` asks `stashFound`, which needs the search's threat or critical for those.
- `armorSpotDc` (actor effect, a set of armor types): field-gear.js `hiddenArmor` raises each worn armor's DC by
  `ARMOR_BASICS_SPOT` when its type is named (`armorSpotDc`). Armor Basics and Armor Mastery name "P" under their
  partial option, Armor Supremacy always.
- `placedSaveDc` (actor effect): explosives.js `detonateCharge` passes the setter's as `placeArea`'s new
  `saveDcBonus`, which joins the area's `dcBonus`; a charge going off on a carrier gets none.
- `codeDcCut` (actor effect, Master Key's stage): electronics.js `encryptionDc` reads `codeDcPower`, which takes it
  off beside `codePowerCut`. Code cracking time still reads gear-feats.js `codePowerFor`, which ignores it.
- An action rule's `bugArea: true` (Big Brother, with `value: "@classLevel"`) is an action part that posts
  `bugArea`'s volume and DC with BIG_BROTHER's setup times in place of the "used" note. The feed is a plain `gear`
  modifier box whose value formula is `2 + 2 * floor(@classLevel / 20)`.
- `readsTrail`, `tracelessTrail` and `zeroed` (actor effects): hiding.js registers a Survival/Tracking situation that,
  for a quarry with `tracelessTrail` and a tracker without `readsTrail`, keeps the DC its `adjustDc` sees (after the
  DC tables, order -1) and calls the roll off in its `commit` when `tracelessBars` (DC + Covert feats ≥ 20); for a
  tracker with `readsTrail` it keeps `trailRead` (`trailReading` of the quarry's tracks and condition names). A
  situation on the 4 `ZEROED_CHECKS` keeps `zeroedProof: {name}`. The card notes (`hidingNotes`) say what the trail
  shows on a success, and whether `zeroedProof` holds.

**Sure successes and Complex Tasks (M79).** `module/rules/sure-success.js` holds the pure parts,
`module/actions/sure-success.js` the card notes (`sureNotes`); the rest lives where each piece is read:
- `autoSucceed` (check effect, class levels + 20 on the card): check-card.js `cardOutcome` asks `succeedsAnyway` and
  gives a rescued failure `rescuedOutcome`, whose `result` is the DC and `rolled` what it came to, so a margin read from
  the result is 0 (the lowest grade). A contest's `sidesOf` and a conflict's `readRoll` carry `autoSucceed` and
  `error`; contest.js `summarize` runs `rescueContest` over `contestWinner` (the sides swap, `margin` 0, no critical,
  `rescued: true`), and actions-check.js `resolve` runs `sureRound` in place of `resolveRound`. "Put Your Backs Into
  It!" has `autoSucceedDc` instead (class levels + 20 on the card too), which `cardOutcome` reads beside `autoSucceed`
  (the higher holds) and contests and conflicts don't carry.
- `declareResult` (check effect, Long Con's two boxes): rollSkillCheck refuses it without a DC unless it's a conflict
  round's opposed check, and puts `declared: true` on the card. `cardOutcome` takes `declaredResult(dc)` in place of
  `resolveCheck` (DC + 1, no error or threat, no boosts; All or Nothing's error skips it, and with no DC the card
  still has no threat, error or boost); with no DC, `readRoll` passes `declared` and `sureRound`'s
  `declareOpposed` sets that side to the other's result + 1, which `conflict.results` keeps. The task box counts its
  uses `per: "task"`, a new period: `epochs({task})` is the task card's id, which rollSkillCheck passes to `rollRules`
  (`context.taskId`), `ruleToggles` and `spendRuleUses`.
- New conditions: `complexTask` ("challenge" or "pressure", "" outside a task) and `conflict: true|false` for any
  conflict or none.
- `challengeBonus` and `moreAdvantages` (check effects, on the card through `ruleCardFields`): task-card.js `resultOf`
  passes `extra`, which complex-tasks.js `challengeDelta` adds to a success; `sureRound` adds `moreAdvantages` to the
  round winner's Advantages.
- `persistentTask` (actor effect): the task card offers a Persistent button before its first Challenge
  (`persistentOpen`, from `progress.challenges`). `usePersistent` spends and rolls 1 action die, and the GC records
  `persistent: {by, name, count}` on the task through the task card's `amendTask` query (its "persistent" change).
  The button, the query's check and the card's line live in actions/sure-success.js (`registerTaskControls`,
  `registerTaskAmendment`, and a `persistent` task part, whose `challenge` makes `rollNext` pass
  `complexTask.persistent` while `persistentLeft` holds); rollSkillCheck then allows taking 10, takes it without the
  doubling, and marks the card, which `taskProgress` counts as `persistentUsed`.
- `aimedChallenges` (against effect, Traceless' 2 on Analysis): the Complex Task dialog's "Examining" select names a
  `subject`; `postTaskCard` reads the subject's `againstRules` for the task's check and keeps `subject: {uuid, name,
  more}`, with `examinedChallenges` capping the need at 10 (a task already past 10 keeps its own).
- `freeRequest` may carry `max`, the highest DC it reaches (Behind the Scenes' `10 + 10 * @numeral`, a COUNT_FIELD):
  gear.js `requestCheck` refuses a higher one before anything is spent (`freeRequestReaches`), and counts the Request a
  success whatever the roll.

**Guarding others, Defense and cover (M80).** `module/rules/guarding.js` holds the pure parts,
`module/actions/guarding.js` the Foundry side:
- A class ability may ask for picks of its own beside its options: `picks: {count, kind, more}` on the ability (an
  optional SchemaField, left out of abilities that ask for none), 1 more each time the option `more` is chosen
  (`ownPickCount`). They're kept in the class's `picks` under `optionPickKey(ability, OWN_PICKS)`, shown as the class
  sheet's `ownPicks` selects (a "proficiency" kind lists the agent's proficiencies), and put in place of
  `"@abilityPicks"` in any of the ability's rules by sourceRules (a source's `abilityPicks`, null for an ability that
  asks for none, so its rules skip the JSON round trip on every data prepare). Weapon Specialist's
  options name `weapon: {proficiency: "@abilityPicks"}` (Mow Down `armed`), so they need no box.
- `weaponDr` (actor effect, a set of `{proficiencies, dr}`): the damage card keeps the attack weapon's `proficiency`
  (from `featWeapon`), and damage-card.js `applyTo` adds `weaponDrAgainst` to `closeDr`. Foibles' +1 is a plain
  `defense` modifier with the same `weapon` condition.
- The `attackerFlatFooted` condition reads `context.attacker.flatFootedRound`, which defense.js `defenseRulesFor`
  fills from `flatFootedThisRoundOf`: flat-footed now, or the combatant's `flatFootedRound` flag is the current round.
  A `deleteActiveEffect` hook on the GM's client writes the flag when a flat-footed effect ends.
- The cargo: an action rule's `cargo: true` (Protect the Package) is an action part that asks for a character on the
  scene and keeps `{uuid, name}` in the Transporter's `cargo` flag. `guardsOf(actor)` finds the holders of `cargoGuard`
  who named that actor (from an index by cargo, forgotten as a cargo flag, an actor, an unlinked token or the canvas
  changes), and those within `CARGO_REACH` on the map count: save.js adds `cargoReflexRaise` to a Reflex
  save (rollSave and flatSave), defense.js `defenseAgainst` adds `cargoDefenseRaise` for holders of `cargoDefense`,
  and `updateCombatant` and `moveToken` hooks raise the cargo's `initiative` to theirs (`queueCargoCounts`, once a
  batch of changes).
- `takeHit` (actor effect, the stage): `takeHitControls` (card controls) offer each owned holder beside an attack's
  target a button while the card hits and has no damage yet (`takeHitOffered`; ranged from stage 2). It rolls the Reflex save
  at `takeHitDc`; once it's rolled (a closed dialog is no try), the GM query `takeHit` with `claim` marks the try on the
  card (a `featReaction` ref `takeHit:<uuid>`, so each holder tries once an attack, pass or fail). The save is
  boostable while it fails, and the same query records the check-card change `takeHit`, registered in rules/guarding.js (the target becomes the holder, `tookHit` keeps who it was, cover 0)
  and swaps the two tokens.
- `thinkAgain` (actor effect): the `ready` attack step "thinkAgain" asks `guardStandOff` after the target's own stand
  off ("standOff"): each holder guarding the
  target within 15 ft. is asked through the `thinkAgain` query, and the first to accept faces the attacker in a stand
  off (stand-off.js `beginStandOff`, which `offerStandOff` now uses too), with no die or save; the attack is cancelled.
  Accepting costs the holder the Stand Off's 5 off the count (`answerThinkAgain`'s `addFluid`, F-298).
- `sideCover` entries may carry `ignores: true` (Horde Basics). team-rules.js `sideCoverParts` returns the steps and
  the `ignoringCoverSteps`; the target situation's `ignoredCover` is that when it's the only cover there
  (`ignoredCoverOf`: no wall or vehicle between, no hostage or Portable Cover as good), and marks the card's target
  `coverIgnored` when the chosen cover is no more than that (`coverHitIgnored`). check-card.js `coverHitIgnoredOf` keeps `damageDue` false for
  such a hit on the cover, rollDamage returns early, and the card note says the attack is ignored.
- `coupNeedsHelpless` (actor effect): roll.js `coupOnSprawled` asks `coupAllowed`, so Curb Stomp's sprawled target
  doesn't count against such a wearer. Armor Basics' options carry Armor Mastery's +1 Defense and the effect under
  `withFeat: "Armor Mastery"`, a new condition beside `withoutFeat`; Armor Mastery's options carry them for its own
  type, and Armor Supremacy for every type.
- `chaDamageDr` (actor effect): attribute-damage.js `damageAttribute` takes it off Charisma damage
  (`resistedAttributeDamage`) and says so in the report.

**One-off weapon rules (M81).** `module/rules/weapon-quirks.js` holds the pure parts,
`module/actions/weapon-quirks.js` the Foundry side:
- A weapon's own rules mark its quirks with "item" effects: `springWind`, `operationSwitch` ({to}), `slowSingleShot`,
  `subsonicSuppressor` and `lastingFire` ({fire}). The two take objects, since sourceRules reads a string value as a
  formula. WeaponModel reads them into `system.quirks` (`weaponQuirks`) beside `system.handling`.
- `upgradeEffects` takes a `context`, and the weapon passes `{switched}`: rules under the new `switched` condition
  (the SPAS-12's `gainQualities` MAC (−2) and `errorChange` −1) apply only while the weapon's `system.switched` is on.
  The gear sheet's `switchOperation` play button toggles it, a half action with the weapon held ready.
- `system.unwound` and `system.windSpent`: ammo.js `reloadWeapon` adds `reloadQuirks` to the weapon's update, and the
  `windSpring` play button winds it a full action at a time in a fight (`windActions`, `windProgress`).
- The `chosen` attack step "quirkBlock" asks `quirkBlock` once the attack's mode is known (an unwound spring;
  `singleShotBarred` against the weapon's `singleShot` flag, {combat, round}), and the `after` step "quirkRecord" calls
  `afterQuirkAttack` once the card posts: it keeps the
  magazine fired from in the `firedMagazine` flag, the Single-Shot round, and destroys a fitted suppressor
  (`destroyedUpdate`) when `suppressorBurns`. `fluidFor` charges `manualCost(weapon)`, 0 when the weapon's magazine
  isn't the `firedMagazine` (`manualActionCost`, p304).
- `lasting` ("thermite", "phosphorus") rides from area.js `attackArea` on the area state, its hits and `startFire`'s
  hazard, and from hazards.js `afterHit` through `catchFire` and the `ignite` consequence to `hazards.burning`.
  `fireRoundEnds` and `characterRound` roll `THERMITE.die` in place of the fire's Damage save (`fadesByDie`,
  `thermiteFade`), and `tend` offers only the methods `lowersFire` allows. explosives.js `makeBomb` keeps `bombRules`
  (the lasting fire) on a bomb built from raw thermite, and lay-down-fire.js calls `afterQuirkAttack` too, so Cover
  Fire and Suppressive Fire count for manual action and the Hecate II's suppressor.

**Recordings, taps and listening gear (M82).** `module/rules/surveillance.js` holds the pure parts,
`module/actions/surveillance.js` the Foundry side:
- Items mark themselves with "item" effects read off their own rules: `records` ({grade, media}), `voiceMask`,
  `mediaSafe` ({user}), `tapLine` ({dc, setUpMinutes}, `dc` null for the cellular interceptor) and `tapDetector`;
  since M145 also `tempestTap` and `laserListen`. The packs test lets gear and Mechanisms hold these, as it lets
  armor hold `airSupply`.
- The gear sheet's `surveillance` play section: `record` rolls Search/Perception with `cardExtra.recording`, whose
  situation adds the device's Cap column, Media-safe's −10 against an aimed-at user, and a masked voice
  (`state.recordingMade`). The card's `keepRecording` button writes `makeRecording` into the device's `recordings`
  flag. `examineRecording` rolls Analysis/Examine Media with `cardExtra.media`; its situation (order 10, after the
  Chapter 2 table's) sets the grade's DC, or an `adjustDc` for the enhancement, the error range unless the table's
  grade is picked, and `retryHandled`. `countMedia` runs `examineResult` with the card's tier and `threatDice`.
- A new CheckSituation field, `capMax`: the lowest of the parts' holds the result cap down (check.js `cappedBy`,
  `recordingCap`), after a Hail Mary or Attention to Detail lifts it, on the dialog's roll and the quick one. The
  dialog's roll puts it on the card as `capMax` too, so check-card.js `boostedCap` keeps Well-Rounded's boosts under it.
- The card's buttons show only where `message.isContentVisible`, so a Secret Examine Media card is counted by the GC
  (`mayCountMedia`; a player counts an active one once no error can be activated). A player's sheet line leaves out
  the clues counted and an enhancement owed (`recordingView`).
- `tapCall` (GC only) asks for the callers among the scene's tokens and rolls each one's quick Notice/Awareness check
  at `tapHearingDc`, with `tapCall` on the card for its line.
- `visualIncrement` (check effect, merge min) rides from the ticked box through check.js `conditionChoices` to
  map-reading.js `senseModifier`, which swaps the visual increment (`lookingThrough`).

**Sneak attacks, stances and close-quarters reactions (M83).** `module/rules/close-combat.js` holds the pure parts,
`module/actions/close-combat.js` the Foundry side:
- `sneakCounts` decides whether a hit's sneak attack dice join its damage, in attack/damage.js `damageFor` and in
  roll.js for No Quarter's dice: `convertSneak` (attack effect, Bludgeon) keeps them on lethal converted to subdual,
  and `sneakIncrements` (attack effect, Ranged Sneak Attack, "@classLevel") lets a far shot keep them up to that many
  range increments.
- An `actionTime` effect may carry `oncePerOpponent: "combat"` (Snake Strike). maneuvers.js `startManeuver` passes
  takeAction an `only` that skips it against an opponent already marked, and a `used` callback (new in
  combat-actions.js `actionTimeFor`) that puts `opponentOnceKey` on the contest as `once`; `resolveManeuver` marks it
  under the opponent combatant's `system.maneuvered`, beside a once-per-opponent trick's key.
- Reactions with a free maneuver may carry `swap` ({skill, attribute, tags}), passed by stance-moves.js
  `freeManeuver` to `startManeuver`'s new `swap` option in place of `impressSwap` (Tricky's Acrobatics (Dex) Tire), and
  `pull: true` (Open Stance), which first asks `pullInto`: refused beyond the holder's Reach (`withinReach`, square to
  square), otherwise the GM's client places the attacker in the holder's square through the `closeCombat` query.
  `closeCombatProblems` checks these fields and `oncePerOpponent`.
- `pinStep` (actor effect, Closed Stance): exertion.js `moveFor` reads `stepPinned` (an opponent token with the effect
  in the mover's square where the round's movement began, `system.moveFrom`) through `bonusStepFeet`, so the step
  costs a move action; `moveLimit` refuses a player's pinned move unless it's a Withdraw or Combat Mobility's move away,
  but only while the boxer stands in `stoppingSquares` (`sharesSquare`'s `stops`).
  `standUpFree` (actor effect, Rolling Basics) keeps `onStatusChange` from counting Stand Up as a move
  (`standUpMoves`).
- `lifeline` (actor effect with uses, Explorer): it's never in `featEffects`, so close-combat.js reads the rules.
  damage.js `applyDamage` gives a special character's HitTarget `lifeline`, `lifelineAsker`'s callback, and
  hits.js `planSpecialHit` calls it for each of `lifelineNeeds`. The callback asks each Explorer able to (the
  character, or an adjacent one of the same disposition) through `askAnswerer` and the `closeCombat` query; the
  answer spends the use, unless it came after `LIFELINE_ANSWER_TIME` (the question closes then, before the asker's
  `LIFELINE_TIMEOUT`; `lifelineInTime`). `lifelineResult` replaces applyToHealth's result, and the plan adds `LIFELINE_STATUS`.
- `camouflageInvisible` (check effect, Master of Camouflage) stands beside `hiddenInvisible` in detection.js, only
  while `camouflageReady`; the apply state's `camouflage` makes applyDetection call `noteCamouflaged` (actor flag
  `camouflage`: {on, until}). On the active GM, an attack card, a contest card that's an attack action
  (`contestAttacker`: a Grapple, Disarm, Taunt, Threaten or Trip), a weapon's `ready` becoming "drawn" and a combatant's
  `travelled` past `camouflageMoveBreaks` call `breakCamouflage`: the invisibility goes and `until` is set
  `CAMOUFLAGE_OFF_SECONDS` on.

**Fixing, building and taking things apart (M84).** `module/rules/workshop.js` holds the pure parts,
`module/actions/workshop.js` the Foundry side:
- `manualAdjustment` (actor effect with uses, Wheelman, "@classLevel", a `when.skill` each for Mechanics, Electronics
  from Level 11 and Security from Level 19, one `manualAdjustment` use pool): like `lifeline`, it's never a box in the
  roll's dialog. workshop.js's card field (`workshopFields`) adds up `whackLevels` (once a rule with a use left covers the skill, the
  `value` of each granting ability, told apart by its rule ref, counted once) and, on a row that may be retried, puts `manualAdjustment` (the levels + 20) and `retryable` on the card. check-card.js
  `allowedActions` offers the roller "whack" while `whackDue`; the "whack" change, registered in rules/workshop.js
  (`registerCardChange`), sets `whacked`, and `cardOutcome` then gives `whackedOutcome` (`rescuedOutcome` with no
  error). workshop.js's card action spends the rule's use (given back if the change is refused) and, once it's
  recorded, a half action; a player's goes through the GM's change query (a `player` change).
- `weaponWorkFocus` (actor effect, merge set, Weapon Focus's `["@pick"]`): `weaponFocusDc` (`focusedWorkDc` on
  `weaponProficiency`, the category's Table 4.77 proficiency, or a vehicle weapon's type's) lowers the DC in repair.js's
  Repair and Modify situations (`focusedParts`, which adds the reason and keeps the unfocused DC as `investmentDc`) and
  building.js `planBuild`'s task for a weapon. While the situation's DC stands, check.js prices Table 2.8 at
  `investmentDc` (`investment.base`), since the item's Complexity hasn't changed.
- A situation's `timeDc` (repair.js `timeParts`, for Disable and Sabotage, which set no DC) survives
  `mergeSituations`; check.js reads the investment's time at `timeComplexity(base ?? timeDc, timeComplexity effect)`
  (Breakdown's −10 on Disable) as `investment.timeBase`, and check-fields.js `fieldNotes` prices the money at the base
  and the time at `timeBase`.
- `falseStart` (check effect, one per Basic Skill feat option beside its `take20Time`) puts `falseStart` on the card
  (workshop.js's card field);
  workshop.js's card line shows `falseStartPoint` (Table 3.1) while `falseStartDue`: failed, against a DC, not opposed
  nor in a contest, conflict or Complex Task, with a known time longer than 1 round.

**Action dice that come and go (M85).** `module/rules/bonus-dice.js` holds the pure parts,
`module/actions/bonus-dice.js` the Foundry side:
- The agent's `actionDice` stores two lists beside `value`. `fleeting` ({count, lasts: "combat"|"scene", source}) counts
  how many of the pool's dice go at a span's end; the model's `_preUpdate` spends them first (`spendFleeting`, a
  fight's before a scene's) whenever `value` drops, unless the same update sets `fleeting`, and fits them to the pool
  (`fitFleeting`). `extra` ({id, die, count, lasts, source}) holds dice of another size.
- Derived `actionDice` comes from `poolDie`: the die, `perGain` (2 when Fortune Favors the Bold steps past a d12,
  `steppedDie`), and the `steps` and `bold` steps a later gain of another size takes (`gainedDice`; a die handed over
  from someone else's dice takes only `bold`).
- `giveRollerDice(actor, count, {lasts, source})` gains through `gainPoolDice` (× `perGain`); `gainDice` puts a die of
  its own size in the pool or `extra`. `startSession` multiplies the session's dice by `perGain`, clears both lists, and
  gives Improved Fortune's `fortuneDice` (the Pointman's `core-tables` die, largest first, `FORTUNE_MAX`); `awardDie`
  adds `perGain` dice for one award.
- `expireBonusDice(actors, ending)` (GM) runs from scene.js `endScene` ("scene") and the active GM's `deleteCombat`
  ("combat"), with `expireFleeting` and `expireExtra`, and posts one note.
- team-rules.js `grantStartDice` gives `combatStartDice` as "combat" dice, then `offerStartDicePass` asks a holder of
  `passStartDie` (Hot-Blooded) through the `bonusDice` query (`askAnswerer`); the GM moves the die, and the combat flag
  `startDieTaken` keeps who has taken one (`mayPassStartDie`).
- `extra` is a check-card dice reserve (`registerDiceReserve("held", …)`). A reserve's `available(state, actor)` may
  return entries ({key, count, die}) as well as a count; each entry is a `reserve.<name>.<key>` boost button, whose
  `die` goes to `rollBoost` (`rollRollerDice` takes it), and a reserve with `payLabel` also pays for a critical
  success. action-dice.js `choosePayment` asks once what pays (the pool, membership.js `goalPayments`, those
  reserves); Fortune's Fool's trade asks it too. An error change records `errorFrom`, the activating agent's UUID.
- A card control provider adds Bait and Switch's claim (`baitAndSwitch` effect, `baitEarned`: the card's
  `target.uuid ?? against`) and Fortune's Fool's trade (`fortunesFool` effect, `foolMayTrade`, `opponentDie`: the
  `errorFrom` agent's die, or the gcDie of the NPC at `attack.target.uuid ?? target.uuid ?? against`, else null and no
  button). The die given up is gone; nothing goes to the opponent. The actor flag `bonusDiceClaims` ({bait, fool}:
  message ids) keeps each card to one claim; it's written in the same update as the dice the claim changes (`withGain`,
  `diceUpdate`), and the card is drawn again (`ui.chat.updateMessage`) to drop its button.
- The sheets show `fleeting` in the pool's tooltip and `extra` in the `spycraft-bonus-dice` partial, whose
  `dropBonusDie` action spends one by hand.

**Covers, identities and looking harmless (M86).** `module/rules/identities.js` holds the pure parts,
`module/actions/identities.js` the Foundry side:
- An alternate identity is a gear item whose name starts "Cover identity" (so `pickKind` is `coverIdentity`) with the
  item flag `persona` ({flawless, focus, interests, linked?}). The agent's actor flag `inCharacter` names the item they're
  in; `prepareDerivedData` puts `personaInForce` on `system.persona` ({id, name, focus, interests}, or null once blown
  or gone), then derives `system.interestsInPlay` (`interestsInPlay`) and each focus skill's `focusesInPlay`
  (`focusesInPlay`). Readers read those: check.js's `focusesOf` (focus list, `hasFocus`, `focusesBySkill`; an NPC falls
  back to its `focuses`), the shared-Interest match, and interests.js `interestDialog`. `system.interests` and the
  skill's `focuses` stay the agent's own, since the sheet's inputs edit them. An NPC's `friendlyStartSteps` still
  reads the holder's own focuses.
- Three action parts: `newPersona` (makes one up to the `personaLimit` effect, `@startingDice`, or in the Intel Phase
  replaces one), `persona` (picks one; the rule's `dice: 1` pays) and `dropPersona`. The gear sheet's "identities" play
  section offers Get into character (`spendRollerDice` 1), Drop and Define (`personaEditable`).
- covert-gear.js `lookInto` asks `unmaskRefused(item)` first. The blown flag's name is the rules file's `BLOWN_FLAG`.
- gear-feats.js `shareCover` adds the `persona` flag ({flawless, linked}) to each linked copy when the owner has the
  `sharedFlawless` effect.
- `syncCargoCovers(guard)` (GM) gives a character cargo a copy of each of the Transporter's own cover identities not
  blown (item flag `cargoCover`: {from, guard}), deletes copies held elsewhere or of identities gone or blown, and
  keeps the copies' uuids in the Transporter's `cargoCopies` flag. The active GM queues it (50 ms, per Transporter) on
  createItem, deleteItem, a `blown` flag's change, the `cargo` flag's change, and at ready.
- mission.js `chargeExposure` takes `shadowCabinet(actor, field, loss, infraction)` off the loss. It asks, in turn,
  each other agent whose `exposureShield` rule has its session use left (read from the rules, as Lifeline's is),
  through the `identities` query (`askAnswerer`). A yes spends the use on the player's client.
- Terminally Harmless: the active GM's `combatStart` asks each combatant with `harmlessStart` (its class level) through
  the same query, all at once. The combat flag is written only by the GM's Apply and `endHarmless`, queued one after
  another (`writeHarmless`). A yes rolls `rollQuickCheck` blend.stealth with `apply: {kind: "harmless", by: "gm", combat, level,
  opponents}`, so the full dialog's detection table isn't asked. A card control rolls each opponent's untyped Sense
  Motive (Wis, VIS) linked by `harmless.message`. Apply (`registerResult("harmless")`) keeps the combat flag `harmless`
  (HarmlessEntry[]: {actor, from, until}), registered as the attack bar "harmless" (attack-bars.js, M90), which
  attack/roll.js asks after the Stand Off check. The active GM's createChatMessage (an attack card, `contestAttacker`, an intimidate check) and updateItem
  (`ready: "drawn"`) hooks drop the actor's entries (`harmlessEnded`).

**Friends on call (M87).** `module/rules/friends.js` holds the pure parts, `module/actions/friends.js` the two action
parts, and `module/actions/companions.js` the arrivals:
- companions.js `sendLater(request, {id, at, label})` asks the GM (the `companion` query's `op: "later"`) to keep the
  request in the owner's actor flag `companionsDue` ({id, at, user, request, label}[]). `arriveNow(owner, id)` (GM)
  takes the entry off first, makes the companion with `makeCompanion` for the user who asked, posts a note and redraws
  the announcing card (message flag `companionDue`: {owner, id}, from `dueCardFlag`). An `onClockTick` listener brings
  in those whose `at` has passed (`arrivals`); the card's GC button (`data-companion-arrive`) brings one in early.
- The companion flag now keeps `key`, the calling rule's key. `op: "dismiss"` withdraws a companion sent by an item the
  asking user owns (`dismiss(actor)`, leaves reason `dismissed`).
- `callInRequest(actor, rule, cls)` builds a `callIn` request. A city's helpers (Faculty, Friends on the Force, Pit
  Crew) carry `when: {terrain: "urban"}`, so `useFeatAction` refuses them (`notNow`) where mapContext reads another
  terrain; with no terrain known (no token, none set, or the GC's terrain reading off) they're allowed.
- `sendLater` with an `at` already past brings them in at once (`bringIn`) without listing them first.
- The `backup` action part (rule field `backup: {stage}`, resolved through ACTION_COUNTS' `backup.stage`) asks the type
  (the npcs pack's `system.category === "standard"` entries), skill, gear and name with `askFields`, then sends a
  `lasts: "scene"` companion later: Tier from `backupFriend`, `withSkill` at Grade VIII, `withGearPick`, and
  `calledInDispositions` toward the caller only. The `oldDebts` actor effect (Masks) sets 1d4 hours and Helpful.
- The `replaceDetail` action part (`replaceDetail: {of, hours}`) finds the class's action whose key is `of`, refuses
  while it has uses left or one is `comingTo` the caller, confirms dismissing companions with that `key` still
  standing (not `DOWN_STATUSES`), then dismisses all of them and rolls `1d20 + system.request` against
  `replacementDc(summonedIn(flag, mission))`. The actor flag `detailsSummoned` ({mission, count}) counts successes. A
  success sends `callInRequest` for the original rule later.

**One action against everyone around you (M88).** `module/rules/sweeps.js` holds the pure parts and
`module/actions/sweeps.js` the three action parts, Fan Service's offer and the lecture card:
- Sweeps: contest.js `postSweep(states, side = "a")` posts one contest per state with a shared
  `sweep: {id, side, count}`. Rolling that side from any of them links the check card with `contest.sweep`, and
  `linkedCards` takes such a card for that side of every contest of the sweep. A check card carrying `contest.sweep`
  schedules a redraw of every open contest of it. Each contest resolves by itself.
- maneuvers.js `startSweep(actor, key, opponents, {name, sprawlOnCrit})` builds the maneuver states: `sweepName` (the
  title, "Quake Strike: Trip") and `sweepNames` (the acting check's reason), with Trip's Size difference from
  `sweepSizeModifier` on the opponent's side. `resolveManeuver` sprawls the actor when `state.sprawlOnCrit` and
  `sweepSprawls` reads a critical failure on side a or a critical success on side b.
- The `sweep` action part (rule field `sweep: {maneuver, sprawlOnCrit}`, Quake Strike) takes `adjacentOpponents`. The
  `sweepFor` actor effect (Fan Service) makes `startManeuver` (Feint) and `divert` (Diversion) call `offerSweep` first.
  It confirms when `sweepTargets` finds more than one, and a yes charges a full action and posts the sweep
  (`divertAll` for Diversions).
- The `cyclone` action part (`cyclone: {stage}`, ACTION_COUNTS' `cyclone.stage` from `@numeral`) picks a readied melee
  or hurled weapon, limited to `unbreakable` names when one is set. It rolls `standardDamage`, maximized from stage 2,
  and calls `placeArea` with `fixed`, `ask: false`, `spare` (the tokens `cycloneSpares` keeps out, added to
  `excluded`) and `fullRings` (kept on the area state and the rings flag, and read by `blastDamage`/`blastRings`).
  Then `recordAttack(actor, null, {weapon})` marks the combatant `attacked` and the weapon in `weaponAttacks`
  (charging no time again: the action's full action was charged as it was taken), and it adds flatFooted.
- The `lecture` action part (`lecture: true`) posts a card with the message flag `lecture`
  ({by, byName, rule, dc, rounds, listeners, rolled}). Its GM button (`data-lecture-action=saves`) rolls each
  listener's Will save with the `lecture` save consequence, whose Apply gives fixated with `flags.source` set to the
  Virtuoso.

**Cover that's better than it looks (M89).** `module/rules/cover-feats.js` holds the pure parts and
`module/actions/cover-feats.js` the Foundry side:
- A `sideCover` entry with `scenery: true` is scenery cover (Portable Cover). team-rules.js `sideCoverParts` adds
  `personal` and `scenery` (`sideCoverKinds`). `other`, which `ignoredCoverOf` reads, is now only the side's personal
  cover that doesn't ignore attacks.
- cover-feats.js `coverParts(actor, token, {walls, side, holders, halveShield})` reads a hostage held, the side's cover
  and the vehicle ridden, and stacks them with the walls (`stackedCover`: best personal + best scenery, at most 4).
  attack/situation.js `targetSituation` sets `coverStep` from it, with the attacker's `halveShieldCover`, and `ownCover`
  (blast saves, Superior Cover) reads the same.
- The effect `coverRise` (scope `cover`, merge "sum") is a rise of the character's cover with a `when` like any rule's:
  Aquatic Training's `{terrain: "aquatic", notStatus: "underwater", likely: true}`, Home Turf's
  `{settledBy: "homeTurf"}`. The condition `likely` is asked like `ask`, but `splitRules` marks the offered entry
  `likely` while the rule's other circumstances hold (`likelyWhen`), so `ruleToggles` and feat-toggles.hbs start its box
  ticked.
- `coverRulesOf(actor, {ticked})` reads the `cover` scope with `rollerContext`: `{rises, offered}`. Without `ticked`
  the likely ones count, as the targeting readout (`targetSituation`'s `coverRules`), blast saves and Superior Cover
  take them. The attack dialog draws each target's offered rules with the feat-toggles partial (`coverTargets`), under its
  name: the first's boxes are `coverRules.N`, another's `coverRules-<token id>.N`, shown (`data-show-attack`) while the
  action and trick attack it (a Strafe, a flurry, a split trick). `tickedRules` feeds `coverRulesOf` after it. A
  Reflex save from promptSave reads the `cover` scope with the save's (`raiseCover`), so the rises are asked among its
  feat toggles. `raisedCover(steps, rises)` applies them before `coverDefense` and before a save's cover Reflex bonus.
- The condition `settledBy: <mark>` is true while the character holds the mark and unknown (asked) otherwise, so a
  box rule is settled by a mark without a second copy of the rule. Home Turf's action sets `homeTurf` for the scene.
- `useFeatAction` starts an action's `input` prompt from a part's `state.inputValue`, and refuses a value under
  `input.min`. The `hunker` part (Superior Cover) reads `coverNow` (the best `wallCover` from any opponent in the
  fight, through `ownCover`) and keeps `{read, x, y}` in the actor flag
  `hunker`. On the GC's client, `moveToken` and the creation or deletion of flat-footed, pinned and down statuses run
  `recheckHunker` for every hunkered token, which drops the `superiorCover` mark when `hunkerHolds` says the cover is
  gone.

**Holds, chokes and clubbing (M90).** `module/rules/holds.js` holds the pure parts and `module/actions/holds.js` the
Foundry side, with the grapple parts in grapple.js and the breath in hazards.js:
- Clobber (Battering Blows) is a melee trick with `actions: ["grapple"]` and `clobber: true`, so the attack dialog's
  feat-trick list offers it with the Grapple action. A weapon that grapples only by such a trick (not 1-handed, no
  `grappleWith`) still gets the Grapple action, which picks the trick (`trickToGrapple`). With `featTrick.clobber`,
  rollAttack calls `startClobber` in place of `startGrapple`: no hands rule, a readied melee weapon, and a contest of
  its own kind `"clobber"`, `{phase, weapon, penalty}` with a `clobber` modifier on side a. It shares the grapple
  kind's card, roller and check (`GRAPPLE_CHECK`, so the check still counts as made with the Grapple action) and
  `checkSides`, without the Join control. `resolveClobber` resolves a loss as `resolveGrapple` does; a win takes no
  hold or benefit. Either way `finishClobber` deals `dealTrickDamage` from "unarmed" and then from "weapon"
  `clobberWeaponHits(featEffects.clobberHits)` times with `qualities: ["TKD"]` on a win, releases the hold, lands the
  opponent with `throwOpponent` and calls `barClobbered`. The combat flag `clobbered` holds `{attacker, target,
  round}` bars, registered as the attack bar "clobber".
- `module/actions/attack-bars.js` keeps the per-round bars on one character attacking another: each registers
  `registerAttackBar(key, {flag, bars, warning})` with its combat flag and its pure check (`clobberBars`,
  `harmlessBars`). rollAttack calls `attackBarred(actor, target)` once before the dialog: it warns, and stops all but
  the GC. `attackBarOn(attacker, target, key?)` answers for one kind (`clobberBarred`, `harmlessFooled`).
- The attack effect `grappleWith` (the garrote's own rule, `when: {item: true}`) lets a weapon grapple whatever its
  hands. The actor effect `garroteMutes` (Garrote Basics, `when: {armed: {name: "garrote"}}`) makes `holdTogether`
  add the taken opponent to the holder's record `garroting` list and give mute. `releaseHold` drops them from it, and
  `release` takes the mute off and calls `endNoose`.
- The grapple need `threatHolding` (`benefitNeedsMet`: holding, with `standing.threat` from the winner's side outcome)
  offers a trick with `noose: true`. `useGrappleTrick` then calls hazards.js `startNoose`, which adds holdingBreath and
  sets the hazards flag's `breath` to `{rounds: nooseRounds(con), saves, noose: holderUuid}`. `canBreathe` is false
  while `breath.noose` is set, and `endNoose(actor, holder)` resets the breath. `freshBreath` writes a reset breath with
  `-=suffocating` and `-=noose`, since a flag update merges.
- The attack effect `shotHold` (Trick Shot, which gives no `hitStatus`, so a net's own hold stays weapon-handling.js's)
  puts `shotHold: true` on the attack card. holds.js's own card controls offer a `shotHold` button for lethal damage:
  `damageForHold` rolls the damage if needed and damage-card.js `holdInsteadOfDamage` sets `heldInstead` (no
  controls). The query `shotHold` (`askOrRun`) gives held and writes the actor flag `shotHold` (`addShotHold`: `{dc,
  round, combat}`), and the message flag `shotHeld` marks the card. The `shotBreak` button rolls `breakShotHold`, an
  untyped Athletics (Str) check with the `shotHold` result, whose Apply frees on a success. Deleting held clears the
  flag.
- The actor effect `shotgunClub` (This… is my Boom Stick!) makes `rollAttack` call `fireOrClub` before anything else.
  On "club", `clubStandIn` builds an unsaved weapon item with the shotgun's id and `clubbedShotgun` data, marked
  `clubbing`, which attack/weapons.js `basicsFor` counts as Blunt-trained with Shotgun proficiency.
- grapple.js's held-status handler reads the actor's other effects rather than its statuses, which an unlinked
  token's actor may not have worked out again when the hook runs.

**Back channels (M91).** `module/rules/back-channels.js` holds the pure parts and `module/actions/back-channels.js` the
Foundry side, as two action parts:
- `sources: {stage: "@numeral", level: "@classLevel"}` (both ACTION_COUNTS) asks with `askFields` for the kind
  (`sourcesKinds(stage)`, those with a Reserve pick in `SOURCES_CATEGORIES`), the Caliber (`requestCalibers`, with the
  Request effects' `requestCaliberUp` and Caliber V) and the delivery location. `pay` spends the category's Reserve pick
  or a bonus pick, `refund` gives it back, and `run` rolls d20 + `sourcesBonus` + `categoryRequestBonus` against
  `requestDc` and posts a gear card whose `pickItemFlag` carries `kinds: [kind]` and `anyTime: true`.
- pick-items.js `choicesFor` reads the flag's `kinds` with `sourcesKindOf` (a dossier by its name, skill training and
  legal immunity by their gear kind), and drops skill training outside the Intel Phase unless `anyTime`
  (resources.js `pickAllowedNow` on the entry's resource kind, p284). `pickCatalog` entries now carry `gearKind`.
- `caliberRise: true` (Total Control) refuses by `totalControlRefusal` (Intel Phase, a pledge held by any agent this
  mission, the Caliber's top). It picks the paying member, and `pay` asks their answerer (query
  `totalControlPledge`), which discards 2 dice with `adjustAgentDice` and sets the flag `totalControl: {mission}`.
  `run` asks the GC (query `totalControlRaise`) to call field-picks.js `moveCaliber` and `grantCaliberRise`; with no
  GC the pledge is undone. Its session-start part (action-dice.js `registerSessionStart`) takes `afterDiscard` off a
  pledged agent's starting dice while `pledgeHolds` (epochs.js `markedIn`) for the mission.

**Gear you call your own (M92).** `module/rules/own-gear.js` holds the pure parts and `module/actions/own-gear.js` the
Foundry side.
- pickKind `possession`: the feat sheet lists the agent's Possessions by name (SpycraftItemSheet `#pickOptions`).
  Favored, Signature and Trademark Gear use it, and rules/agent.js adds `ownGearWarnings`.
- feat-rules.js `pickSwaps` also puts the pick into a text that names "@pick", so a box can say which item it asks
  about.
- A skill check knows the item it's made with (check-item.js): `checkItemChoices` lists an agent's favored items,
  polished Possessions (with `polishedPossessions`) and items under test or assembled, never one `setAside`; the
  check dialog's Made with picks one, and check.js puts `checkItemContext` (`weaponDescriptor`) in the rule context as
  `item` (null until the dialog picks, so nothing is asked about it), adds its `addedError` unless it's the kit, and
  writes its name to the card as `madeWith`. The `madeWith` condition reads `context.item` as `weapon` reads the
  weapon: Signature and Trademark Gear's check rules are `madeWith: {name: "@pick"}`, Clean and Polished's `errorCost`
  is `madeWith: {possession, polished}`. attack/roll.js writes the owned weapon's name as `madeWith`.
- Dice held apart (`system.actionDice.extra`) take an `item`; `addExtra` keeps it apart. bonus-dice.js's held reserve
  offers `cardDice`: an item's dice only on a card whose `madeWith` names it, `threatOnly` on an attack card.
  check-card.js's boost buttons skip `threatOnly` entries, and Fortune's Fool doesn't trade item dice.
- action-dice.js `registerSessionStart` takes a rule's part in `startSession`: `prepare(agents)` once, then per agent
  `starting(actor, dice)` and `extra(actor)` (dice held apart, in the same update as the session's own), and
  `after()` once the session has started. Total Control's part discards 2 dice for `pledgedAgents` (back-channels.js).
  Favored Gear's (own-gear.js) reads `favoredAtSessionStart` for each agent: a favored item below the Caliber gains
  `favoredSessionDice`'s dice; `favoredSessionStart` then notes them, and for an item above asks the answerer (query
  `favoredOver`) to discard the dice or set the item's `favoredAside: {mission}` flag (rules/own-gear.js `ASIDE_FLAG`). GearItemModel's `setAside` getter
  reads it against `epochs().mission`: `idle` includes it (so gear-rules.js `gearInUse` drops its rules), agent.js's
  inventory entry counts it neither carried nor worn and no kit (no weight, no armor DR), gear-play.js shows a line and
  no buttons, check-item.js doesn't offer it, and attack/roll.js `rollAttack` refuses it.
- Trademark Gear: `doubleBoost` shares the check modifier's `box: "item"`; `damageDoubleBoost` (attack scope) puts
  `doubleBoost` on attack/damage.js's damage, which damage-roll.js `postHits` makes `perDie: 2`.
- Clean and Polished: gear.js schema `awaySince` alone. GearItemModel `_preUpdate` runs `awayRecord` when a
  Possession's `carried` changes and its owner has `polishedPossessions`: set down, it's away from then; picked up
  within 24 hours it's cleared, later it's kept. The `unpolished` getter is `polishLapsed` (kept while carried, or away
  past 24 hours). `weaponDescriptor` reads `possession` and `polished` from the item's pick and `unpolished`, which
  the feat's `missCost` asks for. The `polish` action part clears `awaySince`.
- Mother Hen: `shieldPossessions`. own-gear.js `shieldPossession(item, damage)` asks the owner's answerer (query
  `motherHen`), rolls save.js `flatSave` for Reflex (so Protect the Package counts), applies `motherHenSplit`'s share
  with `applyDamage` (`ignoreDr` for worn armor, and `spare: item.uuid`, so explosives.js `exposeCarried` doesn't
  expose the item to its owner's half on whichever client applies it) and returns the item's share. Every item-damage
  path goes through item-damage.js `damageCarriedItem(item, damage, {types, bonus, critical, autoFail})`: the shield,
  then the Damage save's DC, roll and failures, leaving the failure's outcome to the caller. body-outcomes.js
  `applySmash`, damage-card.js `acidOnArmor` and `itemSaves`, and explosives.js `exposeCarried` call it.

**The workbench (M93).** `module/rules/workbench.js` holds the pure parts and `module/actions/workbench.js` the Foundry
side.
- Action rules may carry `intelPhase: true`; feat-rules.js `useFeatAction` refuses them outside the Intel Phase
  (campaign.js `inIntelPhase`). Custom 'Ware and Field Test use it.
- Field Test: the `fieldTest` action part (value `@classLevel`) offers `fieldTestOptions` and puts the item flag
  `fieldTest: {mission, cut}` on mission picks of `LIMITED_SOURCES` (what's requested in the Intel Phase). GearItemModel's `underTest` getter reads it with
  `testCut` against `epochs().mission`.
- Assembly: the `assemble` action part (value `@classLevel`) reads pack-entries.js `assemblyCatalog` (each entry's top
  compendium folder as its `table`), keeps claimed tables in the actor flag `assemblyTables`, filters by
  `assemblyRefusal`, pays Reserve Common Items (gear.js `spendReserveItems`: own first, then the Caliber rises', as the
  Gear check and cashing in do), and creates the item with pick
  source `assembly`. That source is in `MISSION_SOURCES` but not `LIMITED_SOURCES`. GearItemModel's `assembled` getter
  reads it. The gear-play section `workbench` shows both marks and Strip for parts (`stripParts`). Edison is
  `assemblyHalfTime`.
- GearItemModel `addedError` adds `ASSEMBLED_ERROR` and takes `underTest` off, so attack/roll.js and check.js's kit
  read both, as does any skill check made with the item (the check dialog's Made with, module/actions/check-item.js).
- `weaponDescriptor` takes the item's system (its `underTest`, `assembled` and `sizeCategory`), with the attack's
  `category` and ammunition-merged `qualityList` as overrides, and gives `assembled`, `underTest` (true when it cuts)
  and `size`. feat-conditions.js `weaponMatches` reads `not` (a weapon condition that mustn't match), `any` (a list,
  one of which must) and `maxSize` (a Size letter; an unknown Size counts), and `weaponConditionProblems` checks a
  condition's keys for `ruleProblems`. Smartgun's modifier is
  `when.weapon: {any: [{assembled: true}, {underTest: true}], maxSize: "M", not: {proficiency: "tactical"}}`.
- Cryptographer: `codeWriteCut`. codes.js `writeLimit` passes `codeWriteLimit(computer, cut)` as `codeProgress`'s
  power. Master Key adds `softwareRequestCut`; gear-feats.js `requestFeatures` gives `softwareCut`, and `powerCutFor`
  picks the cut for the Request dialog's code kind.
- Micro-Miniaturized: `mechanismSizeCut`. gadgets.js `miniatureRecoil` (on workbench.js `miniatureOversize`) is the
  one Size test for Recoil. `miniatureChanges` reads it uncut, as the item prepares before its owner's effects, and
  returns the `housingSize` and `itemSize` it read; data-models/gear.js `prepareOwnedGear` reads it again with the
  owner's cut. gadgets.js `mechanismLines` warns when `miniatureFits` fails.
- Custom 'Ware: actions/gear-feats.js `customWarePower(item)` is the loaded computer's Power Rating while its
  `powerBoosts.customWare` holds. conflict/setup.js `preySecurity` takes `securityRating` of the GC's and that, and
  the starting Lead and reading.js `sideFacts` use it. electronics.js `electronicsPlay` shows the line.
- Permanent Record: `shredCovers` and `shredIdentities` take an `extra`. conflict/actions-advantages.js passes the
  winner's `conflictEffects(...).coverCut` as `applyAdvantages`'s `coverCut`, and changes.js `advantageChanges` as
  `coverChanges`'s `shredExtra`.

**Shoulder to shoulder (M94).** `module/rules/teamwork.js` holds the pure parts and `module/actions/teamwork.js` the
Foundry side.
- Temporary vitality: `system.vitality.temp` on agents and NPCs (only agents and special NPCs take it). damage.js
  `hitTarget` passes it as `tempVitality`; hits.js `planSpecialHit` runs `absorbTemporary` before `applyToHealth` (not
  for damage that goes to wounds), adds a `spycraft.teamwork.temporaryLine` line, and `finishSpecial` puts
  `update.tempVitality`, which `applyPlan` writes to `system.vitality.temp`. Healing (`healthUpdate`) never touches it.
  The Modern header (health-stats.hbs), the Classic record's Vitality chip ("Vitality +4", its tooltip saying what the
  4 is, since the chip is one line wide) and the Classic NPC record show it.
- Blood of Heroes: the `combatTempVitality` effect (max, value `@classLevel`). combat.js `startCombat` calls
  teamwork.js `grantTemporaryVitality` after `grantStartDice`: `temporaryGrants` over the combatants, reaching a member
  who `perceivesToken` the holder, and `grantTemporary` (the better of held and granted). A `deleteCombat` hook on the
  active GM's client clears it.
- Team rules: a rule with `team: true` reaches its holder's side. teamwork.js `teamworkRules`, a situational source in
  feat-rules.js `actorRules`, reads the actor's token on the viewed scene, its `sideOf` (still in the fight), and
  `teamCopies` (once a feat, none of a feat the member holds); `teamCopy` gives each the ref `team:<token id>/<ref>`,
  so a once-a-round use is the member's own, and names it "Feat (holder)". Horde Mastery's two rules and Horde
  Supremacy's damage carry it. Whose tokens hold team rules, and whether any combat backs anyone, is read once for the
  code running now (feat-rules.js `perRun`); `actorRules` itself keeps each actor's result until the code yields
  (queueMicrotask) or the actor is worked out again, so callers read it as often as they like.
- Synchronized: the `synchronized` action part ({stage: `@gained`}, an ACTION_COUNTS entry). `prepareSync` refuses by
  `synchronizedRefusal` (a started fight, nothing spent or taken this round, not backing already), offers the side's
  combatants who perceive the Hacker less those `backedThisRound` already (one by `chooseOption`, or all by
  `chooseMany` at stage 2). `runSync` asks the GC's client (query `synchronize`, `answerSync`) to set the combat flag
  `synchronized: {round, backed: {[combatant id]: {by, name}}}` and raise each count by 5, kept as the combatant's
  `system.roundRise`, then charges the Hacker a `round` action. `teamworkRules` gives a backed combatant's actor
  `synchronizedRule` (+2 skill threat). combat.js `#endRound` starts every count less its `roundRise`, which
  `roundEndReset` clears: any rise that lasts only the round can use it.
- Improved Fortune: action-dice.js `startSession` writes `system.actionDice.fortune` (the Pointmen's dice from
  `fortuneDice`, before Fortune Favors the Bold steps them). agent.js passes it as `fortuneDice`, and rules/agent.js
  takes `abilityStartingDice` for `startingDice`.

**Patch-ups and pathogens (M95).** `module/rules/sick-bay.js` holds the pure parts and `module/actions/sick-bay.js`
the Foundry side.
- Bandage: actions/medicine.js `combatErrorFor` is `medicineCombatError` with the healer's `medicineCombatHalf` effect,
  for First Aid, Stabilize and Surgery. `firstAidSituation` puts `kit: hasFirstAidKit(loadout.kits)` (always true for
  an NPC) in the card's `apply`, and `applyFirstAid` takes `firstAidCareerLevel` with it and `firstAidLevel`.
- Task cards: a TaskKind's `onError(state, actor, result)` runs on the active GC's client for each Challenge card whose
  outcome erred (`resultOf` now carries `error`), once each, kept in the task's `erred` card ids beside `stressed`.
- A contagion's maker: inventions.js `INVENTION_TASK.onError` calls sick-bay.js `exposeMaker`. `makerExposure` reads
  the invention's `type` ("known" or "contagion") and `kind` against the maker's `labSafe` effect (a "set" of kinds,
  Disease Basics' and Poison Basics'). Exposed, `lowestEffect` takes the secondary phase's effect (Table 4.70's for a
  known one, `inventedContagion(design)`'s otherwise), and hazards.js `contagionEffect`, now exported, applies it.
- Disease Basics' sample: the `diseaseSample` action part. `prepareSample` refuses while the agent holds an item of the
  `diseaseSample` gear kind (a COVERT_KINDS entry, read from a name starting "Disease sample"), and asks from
  `diseaseSampleOptions(careerLevel)`. `runSample` makes a Tradecraft Possession with `gearKind: "diseaseSample"` and the
  `contagion` flag. `diseaseSample` is a POSSESSION_KINDS entry, so the feat's `kindPossession` pick takes it.

**Partners (M96).** `module/rules/partners.js` holds the pure parts and `module/actions/partners.js` the Foundry
side, whose action part is an action rule's `partner` ("animal" or "lieutenant").
- Animal Partner: `prepareAnimal` offers the npcs compendium's animals whose `xp.total` is within
  `partnerXpLimit(featCountByTree)`, and two of `trainedChoices(NPC_QUALITIES, held)`. `runAnimal` sends for it as a
  companion (`kind: "partner"`, `lasts: "partner"`, which nothing withdraws) with `system.partner` (the holder's id),
  the trained qualities, `group: false`, the holder as `trainer`, Helpful toward them, and `partnerGift`'s Wolf Pack
  Mastery (a CompanionRequest's new `items`, compendium UUIDs) or a class ability quality "evasion I".
- An NPC whose `partner` names an agent: data-models/npc.js reads its Threat Level as `partnerThreatLevel` of the
  holder's career level with the default Tier, and passes `partner` to `deriveNpc`, which makes an animal special,
  never a group, with its vitality read at `partnerVitalityGrade`. action-dice.js `diceHolder` sends its
  rollerDice, spendRollerDice, giveRollerDice and refundRollerDice to the holder's pool; attack-bars.js
  `attackBarred` refuses its attacks on the holder.
- Personal Lieutenant: `runLieutenant` asks the active GC (query `spycraft-v2-pwd.partners`) to make an agent with
  `system.lieutenant` set, owned by the holder's players. A `preCreateItem` hook writes the holder's career level
  into the feat's `takenAt` flag. AgentModel `lieutenantAllowed()` is `lieutenantLevel` of the holder's level and
  `takenAt` (NaN while the holder isn't loaded), and `deriveAgent` takes `lieutenant: {level}`, which partners.js
  `characterProfile` turns into one profile read once at the top of the derivation (`AGENT_PROFILE` for anyone else):
  32 points, no core abilities, Wealth 0, Interests 0, 1 action die and starting dice, the loadout's `noMissionGear`,
  rule sources `withoutCaliberShifts` (CALIBER_SHIFTS), and `lieutenantBuildWarnings` for level and for feats whose
  rules make a partner (`partnerKind`); the model adds `lieutenantTiesWarnings` for contacts and Subplots and grants no
  origin contacts. The profile's dice are also the pool's ceiling, `system.actionDice.max` (null otherwise):
  AgentModel `_preUpdate` holds `value`, then `extra`, to it (bonus-dice.js `capDice`), so no gain or correction gives a
  lieutenant more than 1 die. action-dice.js `countsAsPlayerCharacter` leaves lieutenants out of missionThreatLevel's
  default, the session's team and the GC's dice; a pool with a ceiling starts each session at its fixed count without
  fortune or session parts, and earns no awards.
- Losses: a `createActiveEffect` hook on the active GC sees the dead status on a partner or lieutenant and charges
  `partnerLoss` once (the dead one's `partnerLossCharged` flag), keeping the holder's `partnersLost` ({kind,
  mission}[], this mission's only). `partnerRefusal` counts copies of the feat against those alive and lost this
  mission. Partners and lieutenants are `reset()` as the world readies and whenever their holder changes.

**Sample NPCs' feats (M97).** The npcs pack's feats, Specialties and Talents are copies made by the parse
(`scripts/parse/npcs.js`), linked to their entries by `_stats.compendiumSource`. They don't follow the entries by
themselves, so a feat written as rules after the parse left its NPC copies with the old note. `npm run parse -- --only
npcs` copies them in again, and `tests/packs.test.js` fails while any NPC's feat differs from its entry in
`FEAT_RULE_FIELDS`. In a world, `syncRules` still brings imported NPCs up by `rulesVersion`.

**The field of expertise (M98).** `module/rules/expertise.js` holds the pure parts.
- Field of Expertise's own picks are `{count: 2, kind: "focus"}`: the class sheet types them in text fields, each
  slot kept in order (an empty one too), labelled from `FIELD_SLOTS`. Its `expertField` effect,
  `{skill: "@option", focuses: "@abilityPicks"}`, gives `system.featEffects.expertField`.
- `rollerContext` puts the fields in every roll's context as `fields`, and rollSkillCheck adds the check's `focus`:
  the preselected one for the dialog's boxes, then the one the dialog picked. The `field` condition is `inField`,
  undefined (so asked) while a focus key skill's focus isn't known.
- group-card.js `standsIn` adds Brain Trust (`brainTrust`) to `teamStandIn` for a key skill without focuses.
  `settleDirected` passes `teachWatchers` the tutor's card bonus when their check was in the field, which the
  watcher's `directed` flag keeps as `tutorBonus`. The directed situation takes `directedBenefit`: a modifier
  that puts the tutor's bonus in place of the watcher's, or the synergy.
- A `friendlyStart` entry's `keySkill: true` names the holder's key skill, with its focus for a focus skill
  (disposition.js `keySkillEntries`). NpcModel passes the holder's fields.
- AgentModel adds `fieldWarnings`.

**Spare keys and long jumps (M99).** `module/rules/wheels.js` holds the pure parts.
- Table 2.28's stunt group has `jumpStraight` and `jumpTurning` (`JUMP_ROWS`). wheels.js registers a situation on the
  vehicle Maneuver checks (not `athletics.maneuverFoot`) that, with a jump row among the dialog's table picks and the
  roller driving, puts `vehicleJump` ({vehicle, speed: currentMph, bonus}) in the card's state. Its card notes read
  the picks back with `cardReading` and give `vehicleJumpFeet` on a success. `vehicleJumpBonus` (actor effect, a
  percentage) is Get Radical!'s 50.
- `focusEase` (check effect) comes from `aboardVehicleRules` for a driver with the feel of the vehicle
  (`familiarWith`), on the vehicle Maneuver checks. check.js passes it to `assembleCheck` as the `focusEase` choice;
  `focusRanks(ranks, false, {eased})` loses half as many ranks and marks `eased`, which `checkRanges` reads as
  `untrainedError` 1.
- Spare Keys is an action rule's `spareKeys`. It sends a companion request with `copy` (the lost vehicle's UUID),
  `lasts: "kept"` and `familiar: {replaces, stage}` through `sendLater`. `makeCompanion` builds a `copy` from
  `replacementData` (FRESH_VEHICLE's fields, items' `condition` intact, no system flags) in the lost one's folder,
  and `takeOverFamiliar` writes `swapFamiliar`'s picks to the holder. `bringIn` words a copy's arrival as a vehicle's.

**The nose knows (M100).** `module/rules/senses.js` holds the pure parts.
- `scentRange({wis, perWis, extra})` gives `{feet, keen}`: Wis × the larger of 1 and `perWis`, plus `extra`, and keen
  once that's past Wis × 1. AgentModel and NpcModel derive `senses.scent` and `senses.keenScent` from it
  (`scentSenses`). The agent's `perWis` is the `scentPerWis` actor effect (Night Training's 3). The NPC's is that or
  improved scent's `SENSE_RANGE.scent` (10). `extra` is `senseFeet`, Keen Senses' 20, which already fed both
  increments.
- `smells({scent, walled, feet})` is the pure test. `perceives` takes `scent` (0 for none) and passes it alongside
  sight and hearing, with `soundWalled` as the wall.
- On the map, `smellsToken` (and `smellsActor`) needs a keen viewer and both tokens on the canvas's scene. It
  measures with `distanceBetween`, and with the "sight" reading on, `inHearing` stands for the wall. `perceivesToken`
  ORs it in.
- `hiddenFrom` (conditions.js) returns false when the viewer `smellsActor` the hidden one, so every reader of it
  (attack warnings, targetSituation's hidden flanking, the observers' lists) treats a smelled character as found.
  `smellsActor` bails before touching the canvas for anyone whose nose isn't keen.

**Sizing people up (M101).** `module/rules/sizing-up.js` holds the pure parts, and `module/actions/sizing-up.js` the
Foundry side.
- An action rule's `sizeUp` names what it reads of the character the user targets (not the actor): `"skills"` (Mark),
  `"shooter"` (Gunslinger's Eye), `"fingerprints"` (Digital Fingerprints) or `"gear"` (Current Dossier). One action
  part does all four, and posts the reading whispered to the user and the GMs.
- Mark asks for `MARK_SKILLS` skills with `askFields` and checks them with `markSkills`. With both tokens on the
  canvas, the target must be `inLineOfSight`. `skillBonusOf` gives `defaultCheck`'s bonus with each of the skill's
  attributes, folded by `skillReading` into one number when they agree.
- Gunslinger's Eye keeps `[{uuid, mission}]` in the holder's `sizedUp` flag (`withSizedUp`, `maySizeUp` against
  `missionNow()`), so `prepare` refuses a second use on a character. `run` asks `answererFor(target)` through the
  `sizeUpHide` query: `chooseMany` over `SHOOTER_DETAILS`, cut by `hideable` to the dice they hold, paid with
  `spendRollerDice` (the GC's pool for an NPC). A timeout or no answer hides nothing. `shooterNumbers` reads
  `attack.ranged` or an NPC's `attackBonus.ranged`, `initiative.total` and the feat items in the `rangedCombat` tree.
- Digital Fingerprints calls `rollKnowledgeCheck` with `fixed: {dc, hint, extra}`. The dialog shows the hint in place of
  the DC field, the card takes `dc` and `extra.fingerprints` (`{name, bonus}`), and a card-notes provider adds the
  Computers bonus on a success. The DC is `fingerprintsDc(bestSkillBonus(target, "computers"))`.
- With nothing targeted, every reading (Final Deduction and Global Search too) goes to `prepareUntargeted`. It asks
  `askWhom` (actions/check.js) for an optional name, plus Mark's skills, and `runUntargeted` whispers
  `sizingUp.untargeted.<sizeUp>`: what the GC tells and the limits the system can't check. Digital Fingerprints then
  rolls a plain Knowledge check, the GC setting the DC. Nothing is flagged: no `sizedUp` entry, no `deduction` study,
  no Con Artist mark.
- Current Dossier needs `specialCharacter` (an agent, a special NPC or a promoted one). `dossierGear` lists an agent's
  gear items whose pick source is one of `MISSION_SOURCES`, and all of an NPC's.

**Running straight (M102).** `module/rules/running.js` holds the pure parts, and `module/actions/exertion.js` the
Foundry side.
- The combatant keeps the round's path: `runHeading` (the direction it last went in, as the smallest whole-square
  step, `legDirection`), `runTurns` and `runSharp` (a turn sharper than 90°, a dot product below 0). `roundEndReset`
  clears them with `travelled`.
- `moveSquares` gives the squares a move's waypoints stand in, and `walkedSquares` fills in the path between them as
  before. `onMoveToken` carries the round's path on with `runPath`. `moveLimit` works out the path with the pending
  waypoints too, and once `moveFor` says "run", `runProblem` against `runTurnsAllowed(featEffects)` gives
  `runStraight`, `runSharp` or `runTurns` under `spycraft.combat.cantMove`. Square grids only.
- Combat Mobility's `runTurns` effect is `max(1, @mod.dex)` (merge "max"). Equilibrium Basics' `balanceOnce` (merge
  "any") changes only the note `noteSurfaces` posts: past half the Speed (`balanceChecks`), a balance surface's note is
  `spycraft.running.balanceTwice`, or `balanceOnce` for the holder.

**What checks cost (M103).** The Remote tag and the cut to a check's money live beside the other tags and tables.
- `module/rules/check-tags.js` has `REMOTE_PENALTY` (−6) and `remotePenalty(softer)`, which takes a `remotePenalty`
  effect (scope `check`, merge `max`) and keeps it between −6 and 0. `TAG_BOXES` in `module/actions/check-tags.js`
  shows a `remote` box for any check with `RMT`, counts it in the dialog's odds through `effects()`, and a check
  situation for each RMT key adds the penalty and a card line when `form.remote` is ticked (unless `dropTags` took the
  tag away).
- `module/rules/dc-tables.js` `cutCost(cost, scale, min)` rounds down, never under `min` nor above the cost.
  `readTable` takes `costCut: {scale, min}` and applies it last, after the factors and the extra spends. It keeps the
  uncut figure in `fullCost`. `costCutOf(effects)` turns the `costScale` (merge `bestSource`, so a source's stages
  multiply) and `costMin` (merge `max`) effects into a cut.
- `tableSituation` (module/actions/dc-tables.js) stores the cut in `state.dcTable.costCut` when the table has a cost.
  `cardReading` and `tableNotes` read it back, so the card tells the cost as rolled, and "cut from" the table's own.

**Class options (M104).** `module/rules/class-options.js` holds the pure parts, and `module/actions/class-options.js`
the Foundry side.
- Bait and Switch's penalty is the `baitPenalty` effect. The active GC watches check cards as they're made and
  updated, and keeps whom a Con Artist has baited in the actor's `baited` flag, by scene. `againstRules` takes the
  roller's UUID, and `defenseRulesFor` gives its `attacker` context a `baited` field. The ability's `against` and
  `defense` modifiers read these through the `baited` and `attackerBaited` conditions (`baitedBy`).
- Status Quo and Orders are action parts (`statusQuo`, `orders`), and both have counts in `ACTION_COUNTS`. Status Quo
  rolls through `rollSkillCheck`'s new `tags` option, which gives an untyped check an ability's tags, and its card line
  is a card note.
- An order is kept in the Pointman's `orders` flag until the button on its card (`orderCard` flag) removes it.
  `assistRules` adds a synergy box for each order reaching the roller (`orderRules`), even in a Dramatic Conflict,
  where Assistance's boxes don't apply.
- A class ability's `callIn` may set `leavesWounded` (Friends on the Force). The companion's flag carries it, and an
  `updateActor` hook withdraws the companion once it loses a wound point or more than half its vitality.
- Nimble's Feint and Acrobatics action share the `nimble` uses pool.

**Fixes against the book (M105).**
- `deriveNpc` works out `startingDice` (`actionDice(threatLevel).count`) and a `ranks` map before its rules, and passes
  both to `sourceGrants` and `sourceRules`. `ranksOf` is the one reading of an NPC's ranks: a crowd's bonus, 0 for a skill
  an animal can't use, else the better of Competence and the skilled bonus. The skills table uses it too.
- `snitchKnowledge` reads `KNOWLEDGE_BY_RANK`. `cheatFateCost(villain)` in rules/action-dice.js takes
  `CHEAT_FATE_DISCOUNT` off `GC_COSTS.cheatFate`.
- A Strategy requirement term may carry `clues: true` (`cluedWill` in conflict-strategies.js). `termMet` adds
  `facts.clues` to it, and `sideFacts` gives the interrogation Predator's clues as that fact instead of adding them to
  Base Will.
- Conditions' `attackers.inMelee` counts within the attacker's Reach, and `adjacent`/`adjacentMelee`/`rangedFar` an
  adjacent attacker. `attackOptions` takes `adjacent` (in Reach) and `nextTo` (`inReach` with a 5-ft. reach), and
  `targetAttackBonus` takes `{adjacent, inMelee, ranged}`.
- `optimizeOutcome` returns `time`, the share of the usual time.
- Origin grants: `minLevel` (a Career Level the grant waits for) and `max` (a ceiling an attribute grant won't raise the
  score past, against the scores before origins) are schema fields. `totalGrants` honours both.
- `capTooLow(cap)` and `MIN_USABLE_CAP` (rules/checks.js). `rollSkillCheck` and `rollQuickCheck` check the final cap,
  after `cappedBy` and situations, and refuse before any dice or uses are spent.
- `lentQualities(rules, weapon)` and `withLentQualities` (rules/feat-rules.js): `addQualities` effects whose `when` the
  weapon descriptor alone meets. `armedWith` uses them. The attack roll adds them to `qualityList` and the weapon
  context before the dialog's first rules, and drops a lent `FIN` again when the finesse box is unticked (`declined`).
- `bullRushSquares(margin, bigger, critical)` and Bull Rush's `critLose`. `pushAway` returns the square the token ends
  in, and `bullRushPush` moves the actor by the same offset, read from that square because the pushed token's document
  may not show its new place yet.
- Covert checks with tier text of their own read `spycraft.detection.checkTiers.<check>.<tier>` (`tierTextKey`).

**Action rules with effects (M106).**
- `tests/rules/packs/action-rules.test.js` holds every handler-less action rule in `COUNTERS`, with a reason. It
  finds the registered parts by reading `field:` inside `registerActionPart({…})` calls in `module/`, since most are
  written over several lines.
- New effect keys in rules/feat-rules.js:
  - `threatCutOnUse` (Shill): `sureFields` in actions/sure-success.js stamps the offer (`threatCutOffers` in rules/feat-rules.js), check-card.js asks as the threat
    is activated, and `spendThreatCut` refunds a refused use. `threatCutsLeft` is in rules/check-card.js.
  - `gearCheckSure` (Improvisation).
  - `jointCommand` (Tactical Commander), with the pure `jointActionPlan` and a `jointCommand` query.
  - `freeStandOff` (Showdown), read by `offerStandOff` and `answerOffer`.
  - `checkTimeFree` (Quick Change), with `freeCheckTime` in rules/check-time.js.
  - `cheatDeath` (Cheat Death): `registerCardFields` in chat/check-card.js stamps a failed card while a use is left,
    and a `cheatDeath` change, registered in rules/sure-success.js, sets the result to the DC + 1. Its button is a
    card action in actions/sure-success.js.
- `freeRequest` takes:
  - `always`, which needs no roll (`freeRequestSure`);
  - `noDelay`, which arrives at once;
  - `ignoreCaliber`, under which `freeRequestCalibers` opens every Caliber in the pick.
- A hint rule's `hintAs` picks its text (`HINT_KINDS`, `hintKey` in actions/origin-rules.js).
- A lend may be `per: "combat"` with several trees (`lendableFeats`). Those copies carry `lentInCombat` and go with the
  combat.
- `temporaryFeat.count` picks that many feats without repeats.
- `sourceRules` works out a `rounds` formula that holds `@`. Dice formulas are left to roll.
- The statuses `noFear` and `fakeIt` are kept with the conditions.

**Sure successes and class-ability Strategies (M108).**
- `skipCheck` (merge "max", the class level) is an asked check effect. rollSkillCheck works out the card's DC
  (`cardDc`) before anything is spent and refuses with no DC or one past the class level + `SUCCEED_OVER`
  (`skipCheckReaches`). The card holds `skipped` (the ability's name) and no die; `cardOutcome` reads `skippedResult`,
  so the result is the DC and nothing boosts, errs or threatens. Master Cracker on a world code is `crackOutright` in
  actions/codes.js, before the Complex Task is posted.
- A class ability's Strategy term is `{ability, uses, onlyAs}` (conflict-strategies.js): `uses` maps each ability key
  to the id of the rule whose use it spends, and `onlyAs` keeps The Getaway to the Prey (`heldAbilities`). `sideFacts`
  adds the side's `role` and `ruleUses` (`strategyRuleUses`, by rule id, null for an NPC). `checkStrategy` adds a
  `{usesLeft}` term that fails when none is left, which `describeTerm` names. The GC's `resolve` spends 1 use of the
  rule `strategyUseRule` picks (`spendStrategyUse` in conflict/actions-check.js), and a `getawayAdvantages` rule's
  value adds to the outcome's Advantages. Ids are matched, not keys, since the sure-success abilities' rules now have
  the key `skipCheck`.
- Crusade and Master Thief are `declareResult` rules with `when.opposed`. A contest's quick check asks for them
  (`askDeclare` in actions/check.js) and spends the use as it rolls. contest.js reads a card's `declared` and settles it
  with `declareOpposed` (`declaredSides`), as a conflict round does. A quick check's context holds `opposed` and
  `ranks` only in a contest. The condition `minRanks` is new.
- Convincing: `convincingDue` and the `forceReroll` change, registered in rules/sure-success.js. Its `allowed` lets
  another agent's owner make it. The button comes from a `registerCardControls` provider in actions/sure-success.js,
  shown where `cardAllows` says the same and the player's own agent holds a `convincing` rule with a use left.
- `giveCrisis` and `skipCrisis` are conflict moves (`MOVE_CONFLICTS`). The first posts a lone Crisis prompt for the
  opponent at step "outside" and moves to "prompts"; `resolvePrompts` settles it as any Crisis. The second passes the
  side's `pendingCrisis`.
- Baby It: the vehicle damage card's `babyIt` button, for the driver's owner, asks the GC's client (`BABY_QUERY`) to
  take the result's `added` harm off and keep it in the vehicle's `babied` flag with the scene epoch. On `PERIOD_HOOK`,
  `landBabied` puts back what `babiedDue` finds from an earlier scene (`harmWith`). The GC's Repaired button drops it.
  The damage the hit passed on is deleted with it and not dealt again.
- The set-result lines no longer say "Long Con", since Crusade, Master Thief and Cheat Death post them too.

**Bonus dice, free gear and team marks (M107).**
- Pure rules are in rules/team-marks.js: `bonusDiceRefusal`, `bonusDiceGains`, `sceneKindThisRound`,
  `attributeChoices`, `lentTrainingInForce`, `withLentTraining`, `shorterTrip` and `homeCash`. `cutChallenges` and
  `notebookOpen` are in rules/complex-tasks.js, and `freePickFits`, `freePickSize` and `entrySize` in
  rules/requested-gear.js.
- actions/class-dice.js registers seven action parts:
  - `bonusDice` asks the `classDice` query. The GC's client gives the dice (`gainDice`), the GC's own die
    (`adjustGcDice`), and the combat's `flippedRound` flag.
  - `markRoll` rolls the die the rule's `dice` spent and writes the value onto the rule's mark, which formulas read as
    `@markValue.<mark>`.
  - `freeCheck` opens a check, `forage` moves the clock through the `classClock` query, `homeCash` pays Well-Funded's
    cash and `tripCut` shortens Special Ops' trip.
  - `lendTraining` writes the `lentTraining` flag through the `leadTraining` query. A new session re-derives every
    actor that holds the flag.
- `dramaticScene()` in actions/dramatic.js reads the flipped round. The GC's dice (`rollerDice`), `rollerContext` and
  the side context all read through it. `startDramaticScene` and `endDramaticScene` still read the setting itself.
- A rule marked `teamScene` reaches every other player's agent while its holder holds the marks its `when` names
  (`sceneTeamRules` in actions/teamwork.js). The copy drops the mark condition and keeps the rest. Unlike `team`
  rules, it needs no tokens and no fight.
- New effect keys:
  - `keyAttribute` has a scope of its own. A rule with uses is always offered (`splitRules`), so
    `keyAttributeSubstitutes` in actions/check.js reads the offered rules, `checkChoices` lists their attributes for
    every check, and `rollSkillCheck` spends the use with the card's other uses when the attribute isn't the check's
    own.
  - `notebookCut` has the `complexTask` scope. actions/sure-success.js reads the rule, its "notebook" amendment
    records `{by, name, count}` in the card's `cuts`, and `taskProgress` counts `need − cut` as the target, with
    `remaining` the Challenges still to do.
- ACTION_COUNTS adds `bonusDice.count`, `freePick.stage`, `freePick.maxPower` and `forage.stage`. The stages read
  `@gained`, how many times the ability was gained.
- A free pick may name several `packs`, and the gadgets pack is now one of them. `takeFreePick` puts a Mechanism in a
  Common-Item Housing named for its Size.
- The agent model's `lentProficiencies` are read by `basicsFor` and the unarmed damage checks. Lent focuses join
  `focusesInPlay`. Neither counts against an allowance.

**Combat and social class abilities (M109).**
- Pure rules are in rules/class-abilities.js (`maximumDamage`, `battleCryDc`, `dauntedTypes`, `firstStrikeRefusal`,
  `firstStrikeRise`, `stressScale`, `lieSaveDue`, `abortDue`, `absorbedHits`, `crushedNow`), rules/class-options.js
  (`diplomacyTargets`, `diplomacyDc`, `placatedCount`, `placatedTargets`, `placatedNow`) and rules/sizing-up.js
  (`deductionTier`, `deductionThisSession`, `globalSearchHours`). The Foundry side is actions/class-play.js. (The old
  actions/class-abilities.js still only loads NPCs' class ability definitions.)
- actions/class-play.js registers three action parts, `battleCry`, `firstStrike` and `lie`, and one query
  (`classAbilities`) the GC's client answers for what a player can't change: the damage card, the combat's turn, the
  Will save request, a crushed target's flag.
- The damage card takes buttons from other modules (`registerDamageControls`, data key `damageExtra`), and
  `reviseDamageCard` lets its owner change the state. Dead to Rights records `deadToRights` on the card and applies a
  `toWounds` hit; Spirit Basics records `absorbed` and lowers the hits. Cards now carry the weapon's `category`.
- Battle Cry's DC is the value of its `battleCry` mark (`markValues`). The `ruled` attack step "battleCry" (class-play.js)
  calls `battleCryAgainst` once the attack's rules are read; "daunted" sets `effects.damageTypes` to `dauntedTypes` of the attack's own types, and a closed save
  makes no attack.
- First Strike: the `firstStrike` combat flag `{round, ids}` keeps who used it. An `onRoundStart` listener spends their
  whole budget in the next round. `flatFootedKept` (attack scope) sets the card's `keepFlatFooted` for any hit, and
  `triggerReady` refuses while the current combatant holds the mark.
- "Abort!": the `abort` card change, registered in rules/class-abilities.js as a `player` change allowed for the
  roller's owner or a teammate. `cardOutcome` returns an aborted card with nothing to activate or boost. The button
  is a `registerCardControls` provider, shown where `cardAllows` says the same and the player's agent holds
  `abortError`; the GC sees it only on a Snoop's own check.
- Cool Customer is read by actions/cool-customer.js (`coolCustomerScene`), kept apart so actions/damage.js
  (`stressScale` in `hitTarget`) and actions/dramatic.js can import it cheaply.
- Diplomatic Solution's card holds `diplomacy {targets, minutes}`. On the active GC's client, `placateFrom` flags those
  talked down (`placated {by, byName, until, card}`) and `breakPlacated` breaks the flag on an attack and adds the
  target to the Politico's `diplomacy.burned`. Attack bars `placated` and `venomous` (`standing`) warn, and the GC may
  go on.
- Venomous Dialogue is a maneuver follow-up of kind `venomous` (actions/maneuvers.js), run by `crushTaunted`. The
  `crushed` flag `{scene, by}` clears when an attack card names its holder as a target.
- 1,000 Faces' personas carry `untilMission` and `from` in their `persona` flag; `missionGearOf` in actions/gear.js
  counts them as mission gear. With nothing targeted, the player types the persona's name, focus and Interests, `from`
  is null, and the card asks the GC to confirm the character is special.
- Bald-Faced Lie with nothing targeted asks `askWhom` for the NPC's name. Its note gives the save's DC and the career
  level it's due from (`lie.untargetedSave`), in place of the `lieSave` query.
- Final Deduction's progress is the Sleuth's `deduction` flag `{session, target, round}`; only the latest card shows
  "Study another round".

**Grapple tricks and chance feats (M110).**
- Grapple tricks gain five fields, checked by `grappleTrickProblems` in rules/rule-problems.js (`GRAPPLE_TRICK_FIELDS`) and
  acted on by `useGrappleTrick` in actions/grapple.js:
  - `coupPinned` (Death Grip, Back Breaker; `needs: "opponentPinned"`) targets the loser's token and calls `rollAttack`
    with the preset `{action: "coupDeGrace", coupPinned: <rule ref>, time}`. In attack/roll.js, `coupOnPinned` allows
    the Coup de Grace only when the preset names a `coupPinned` rule the attacker holds and the attacker pins the
    target (`pinning`), through `coupAllowed`, so Armor Mastery's `coupNeedsHelpless` still bars it. `preset.time`
    comes before a trick's own time when the attack is recorded.
  - `suffocate` (Breathtaking Hold) calls `startSuffocation` in actions/hazards.js: `startNoose`, plus `breath.pin`.
    `freshBreath` keeps `pin` while a noose stays. Deleting a pinned effect runs `endPinSuffocation` on the active
    GC's client (`onEffectDeleted`, which now does so even while a grapple resolves), and release ends it through
    `endNoose` as before.
  - `sleeper` (Sleeper Hold) works out the DC with `sleeperUse` (rules/holds.js) from the holder's record's `sleeper`
    `{target, round, streak}`, the combat's round or null out of a fight. It saves the new run, rolls the 1d6 at once
    (`sleeperMinutes`), and rolls the Fortitude save with a `featCondition` consequence of `sleeping` for minutes × 10
    rounds.
  - `attributeDamage: {choose, amount}` (Bone Grind) asks the winner's pick and deals it with `damageAttribute`, capped
    by `atemiLoss` with the temporary damage as `already`.
  - `jointLock` adds the winner to the loser's record's `jointLockedBy`. `memberOf` gives the loser's grapple checks
    against that holder `grappleModifiers`' `jointLock` (−4, `GRAPPLE.jointLock`).
- The grapple record (`grappleRecord`, `NO_GRAPPLE`) holds `jointLockedBy` and `sleeper`. `releaseHold` drops both for
  the other character.
- The pinned Head Butt is a second trick rule, `headButtPinned`, with `needs: "selfPinned"` and the same damage. No
  code changed for it.
- The Chance reactions are `forceMiss`, `dodgeRoll` and `discard` fields (`react()` hands them to `chanceReaction` in
  actions/chance.js, which `registerChance` registers with `registerReaction`). The GC's client records the change (`CHANCE_QUERY`), since the reactor seldom owns the attack
  card. It checks the reactor is on the rule's side of the card, and applies `featReaction` and the change together,
  or neither. The reactor's client spends the dice and the use, refunding the dice if the card refuses.
  - The card changes `forceMiss` and `forgoCritical` are registered in rules/chance.js, with `forceMissDue` and
    `forgoCriticalDue`. They set `attack.forcedMiss` (the feat's name) and `attack.criticalForgone`. `cardOutcome` is
    now a wrapper over `rolledOutcome`: a forced miss has no success, threat or critical and can't be boosted, and a
    forgone threat can't be activated. A card note says which.
  - Peculiar Dodge rolls the reactor's die with `explode: "none"` and reads `dodgeMisses`. Misfortune's
    `reactionTriggered` "threat" ignores a threat already a critical, and `misfortuneDiscard` (rules/chance.js) picks
    the target's pool, the GC's for a special character no player owns, or none for a standard NPC.
- tests/rules/packs/action-rules.test.js also guards reactions now: every `attack: false` reaction in the packs must
  carry a field `react()` acts on. It reads the fields from the `registerReaction({ fields: […] })` calls in module/.
- `react()` (actions/feat-rules.js) runs the first registered reaction (`registerReaction({ fields, applies?, run })`,
  as `registerActionPart` does for actions) whose fields the rule has, with `{state, commit, finish}`. `finish` is the
  plain reaction: commit, then the final attack, or the "used" note for `attack: false`. They register from
  stance-moves.js (shift, maneuver, turnDamage), strikes.js (poison, heal, smash), chance.js, style-moves.js (cleave's
  step, then `finish`) and hit-triggers.js (gainDice). No pack reaction has two of their fields, so their init order
  doesn't matter.

**Answered asks (M111).** What a roller knows of the one a roll is against goes into the context's `target`:
- `targetContext(actor, roller, rules)` (actions/feat-rules.js) adds `type` ("animal", "character" or the actor's type,
  `targetTypeOf`) and, given the roller, `relativeFacts` from actions/opponent-facts.js. Each fact is worked out only
  when one of the roller's rules names one of its conditions (the `FACTS` table's `{conditions, read}` entries), so a
  roll pays only for what it reads. The
  attack dialog, the attack estimate, the check dialog, useFeatAction and `quickRules` pass the roller; a contest's
  check reads the other side's roller as its target (`rollQuickCheck`'s `opponent`, set by `rollFor` in
  actions/contest.js), and a social check's opposition is `opposed: true`.
- The facts, their conditions in rules/feat-conditions.js and what keeps them, each a flag on the roller:
  - `beaten` (`targetBeaten`): `resolveWins`, `{uuid, epoch}` entries for the scene (`withKept`). `keepCertainty` in
    actions/contest.js adds the loser when a contest's winning card was a Resolve check, and `rollOpposition` in
    actions/social.js adds the roller when the target's opposing Resolve check beat them (`recordCertainty`). Only a
    character whose rules read the condition keeps anyone.
  - `conMarked` (`targetMarked`): `conMarked` for the mission, added by Mark's `runSkills` (actions/sizing-up.js).
  - `seduced` (`targetSeduced`): `seduced`, a uuid list with no period. A seduction the Predator wins adds a `seduced`
    change (actions/conflict/changes.js `seducedChanges`) for each Predator whose rules read it; applying it calls
    `recordSeduced`.
  - `feinted` and `snakeFeinted` (`targetFeinted`, true or "snake"): `feinted`, `{uuid, combat, round, snake, used}`.
    `resolveManeuver` adds a won Feint (`snake` when the contest's `once` came from Snake Strike's cheaper Feint), and
    an attack on the opponent marks it `used` (`feintAttackMade`, the `after` attack step "feint" in maneuvers.js). A snake entry counts only in
    its round (`feintState`).
  - `reflexBelow` (`targetReflexBelow`) compares the saves' Reflex totals; `sharedSquare` (`sharedSquare`) the tokens'
    squares on a square grid (`sharedSquareOf`).
  - `sharesTraining` and `withinThreat` (`sharesTraining`, `targetWithinThreat`): class ability names from the rules
    whose `source` is "ability", the working feats' names, and the target's career level or Threat Level
    (`system.threatLevels.met`, before Tier) against `currentThreatLevel()`, the level NPCs are built at.
- `rollerContext` adds `coverIdentity`: `coverIdentityInUse`, the item IN_CHARACTER_FLAG names being a cover identity
  not blown. A plain cover identity's sheet sets and clears that flag (`markCover` in actions/identities.js), so an
  alternate identity and a cover are one at a time.
- A stance's `idleMark` (Intense Stance's `intenseReady`): `idleStanceMarks`, called from the round's end in
  documents/combat.js before `attacked` resets, sets the mark per round, `until` the next round's epoch, for a
  character in the stance who made no attack that round (`idleRoundReady`).
- `insightUp` (actor scope): rules/agent.js adds `originInsightRaise` to a skill's insight where the origin's insight
  bonus with it is above 0, and `assembleCheck`'s `choices.insightUp` raises each positive insight-typed feat
  modifier (`raisedInsight`), so the best one counts 1 higher whichever it is.
- `homeTurfOppose` (check scope, the skills): `homeTurfSwap` in actions/opponent-facts.js, asked from `rollFor` when the
  other side's check is one of them, rolls Networking with the better of Wis and Cha.
- Long Con's cut is two effects: `taskChallenges` with `complexTask: "start"`, which only `taskChallengeShift` gives a
  context (with the task's subject as the target), and `leadShift` for a Predator, which `conflictEffects` now reads
  with the other side's roller as the target.
- The Request dialog, `plainRequestRoll` and Sources' Request read `rollerContext` (marks and map terrain). A free
  Request known to be out of place isn't offered, and the Calibers listed count the boxes not yet ticked; the
  Request is then refused above what the ticked ones open.

**Origins and cross-class picks as named grants (M112).**
- `GRANT_TYPES.proficiency` is `named`: a key is optional. With one, `totalGrants` puts it in `proficiencyGrants` and
  not in the allowance's count. `grantedProficiencies(input.grants)` (rules/grants.js) gives `{held, fortes}`, a key
  named twice landing in `fortes`. deriveAgent counts the held ones for gear rules and prerequisites, leaves them (and
  hand ticks of them) out of the allowance's `taken`, and returns `proficiencyGrants`. The agent model adds them to
  `system.proficiencies` and `proficiencyFortes` from `_source`, so removing the origin takes them away and the sheet's
  boxes still write only the picked ones. The archetype fill skips them when spending the allowance.
- `GRANT_TYPES.focus` has `limit` with `limitInto: "focusLimits"`: the grant's text is a focus's name or words for the
  vehicles it covers ("air", "water", "ground", "personal"; `focusLimitMatches`). `unmetFocusLimits` matches each limit
  to a focus of its own, named ones first, for the `originFocusLimit` warning. `namedFocus` is what the builder's
  `onChooseOrigin` ticks.
- Origins (`OriginModel`) have `options` (optionsField), `optionCount` and the player's `picks` (`{option, pick}`).
  ORIGIN_RULE_FIELDS syncs the first two; picks stay. `heldOrigins` makes the origin's own rules one source and each
  option picked another, ref `origin:<id>:<option>`, with that option's rules and its pick as `@pick` (a terrain in
  `when.terrain`, a resistance key as a derived target). rules/origin-options.js has `ORIGIN_PICK_KINDS` (`terrain`,
  `resistance`), `originPickSlots`, `withOriginPick` (the builder's `data-origin-pick` selects) and
  `originPickProblems` (`originPicksOpen`, `originPicksBad`, origin-step issues). A grant with an `option` counts once
  it's picked. The item sheet lists only the picked options' rules, and a new option clears its slot's pick.
- Two actor effects: `npcQualities` (set), which the agent model gives as `system.traits` so the NPC code that reads
  `traits` (underwater penalty, drowning, fast healing, improved vision's range penalty) works for agents; and
  `unnerving` (sum), read by `unnervingStress` in actions/attack/damage.js, at most 3d4 as an NPC's.
- A `derived` modifier with `apart: true` doesn't combine with the same benefit from gear or a class ability (p448):
  `derivedModifiers` skips it, `apartModifiers` (rules/feat-rules.js) gives each target's best, and deriveAgent sets
  it against the rest with `apartBest` (DR) and `withApartResistances`. Test Subject's damage reduction and damage
  resistance are `apart`.
- Legacy stacking: `crossClassLegacy` (rules/cross-class.js) turns each cross-class pick of a numbered ability into a
  legacyAbilities source named for the emulated class, its table the pick's cell at the level it counts at.
  `legacyAbilities` now takes each class name's highest numeral before adding across names, so real levels in the
  emulated class take over rather than stack. `foldedCrossClass` lists picks whose ability a class's own levels (or an
  earlier pick) already hold; heldAbilities skips those as sources, since the holder's stage includes them, and gives
  the rest the legacy stage.

**Critical misses, injuries and what actions cost (M113).**
- `MISS_EFFECTS` (rules/critical-misses.js) maps each Table 5.4 key to its effect: `status`/`rounds`, `selfDamage`,
  `weapon` ("drop", "jam", "broken", "destroyed"), `clear`, `loseAim`, `selfHit`, `stray`/`feet`, `squares`,
  `explosive` and `save`. actions/critical-miss.js registers a card control provider: the GC's buttons are
  `criticalMiss.<key>` for the rows `criticalMissOptions` gives, and `applyMiss` sets the card's `criticalMiss` flag
  first so a row applies once. Stray and self hits use `strayHit` (actions/attack/damage-roll.js), one roll of the
  attack's formula through `postHits` with no critical; a dropped explosive uses `blastAtThrower` (actions/area.js),
  which places the area at the thrower's token and sets the card's `deviated` flag.
- A jam is the weapon flag `jammed` ({key, clear}). Its note card carries `jamCard` ({actor, weapon}) and a Clear
  button for owners; `clearJam` charges `takeAction(actor, clear)` and unsets the flag. `readyForAttack` refuses a
  jammed weapon and one whose `condition` is broken or destroyed.
- Injuries gain `limb` ("", "arm", "leg"; injuriesField). Table of Ouch rows with `limb: true` ask the HitTarget's
  `chooseLimb(key)`; with none, or a closed dialog, the limb stays "". `limbsLost(injuries, limb)` (rules/damage.js)
  feeds `injurySpeed` (rules/character.js, subtracted in deriveAgent and deriveNpc) and `handsFor` (rules/readiness.js),
  which `handsFree`, `canDraw` and `heldOneHanded` take as an optional `hands` (actions/readiness.js, check-tags.js and
  the attack dialog's one-hand box pass it).
- `doubledTime` (rules/action-time.js) and `proficiencyAction` (rules/combat.js). `takeAction({untrained})`,
  `beginAction({untrained})` and `recordAttack({doubled})` double the time and skip `actionTimeFor`.
- `electricInjurySaves(amount)` (rules/damage.js) gives the Fortitude saves; planSpecialHit sums the electrical damage
  past DR and resistance over the hit's shots. Its paralysis save uses the `condition` consequence ({condition,
  rounds}), which resolveSave rolls and gives through `gainConditionOn`.
- `giveNextAttack` (actions/maneuvers.js) is exported; resolveDiversion gives `DIVERSION.backfire` with it.
- Brace keeps its facing in the braced status's `braceFacing` flag (degrees, canvas convention). `braceCovers(actor,
  token)` reads it with `inCone` (rules/areas.js); attackOptions' `choices.braceArc` gates the +1 and superior
  accuracy's threat, while recoil still reads the raw brace.
- `totalDefenseCombatant` and `fightDefensivelyCombatant` (actions/combat-actions.js) are Fluid window actions. The move
  hook's `moveLimit` refuses `totalDefense` past a Standard Move, and `withdrawStart` when `withdrawStartClear` fails on
  the round's first move.
- Acid: `acidShed(halves, what)` (rules/damage.js). acidSaves asks with chooseOption, adds the bonus as an unnamed
  modifier (or flatSave's bonus), records `shed` in the card's `halfSaves` entry (`shedArmor` sets `ignoreArmorDr` in
  the damage card's applyTo), and `forfeitNextHalves` keeps a combatant flag `forfeitHalves`, through a GM query for a
  player; `spendForfeitedHalves` adds it to `spent` in `_onStartTurn`.

**Bodies on the map (M114).**
- Tumble (p111): `applyTumble`'s success in a started fight sets the actor flag `tumbling` ({feet, round, combat}).
  `tumbleFeetLeft`/`tumbleLeft` read it for the current round only. `moveLimit` (actions/exertion.js) leaves those feet
  out of the round's movement and skips the opponents' stops while a move fits in them; `onMoveToken` spends them
  (`spendTumble`) before adding to `travelled`, since the Tumble's half action pays for them. map-reading's
  `passedThrough` lets a tumbler through enemies' squares. A failure adds `tumbleFailed`, a not-condition with the new
  `loseDex` effect flag (`losesDexForRanks` reads it), marked with the round; `expireTumble` (combat.js
  `_onStartTurn`) drops it and any leftover `tumbling` at the next count.
- Balance (p108): `acrobatics.balance` has an `applyOnly("balance", {onFailure})`. `balanceFailure(tier)` gives the
  lost round (the combatant's `spent` raised to its budget), the critical sprawl, and the second check, asked about
  (`askBalance`: a drop of 10 ft. or more) and rolled with `rollQuickCheck`, its card carrying `balanceFall` and a GC
  Apply of the same kind that rolls 1d8 for the Deviation Diagram and opens `openFall`. `fallControls` no longer puts a
  Fall button on a Balance critical failure.
- Freeze-up (actions/freeze-up.js): `freezeUpOn(skill, check, outcome)` offers the GC's card button on a Balance, Climb
  or Swim critical failure. It spends 2 of the GC's dice, uses up the card's Apply (`recordCheckChange` applyResult),
  adds `frozen` (immobile, every attack ruled out with the reason `frozen`) and posts a card (`frozen` flag) with Steady
  them (an owned, non-enemy token beside them; the GM query `steadyFrozen` lowers both combatants to `steadiedCount`)
  and Resolve/Concentration (DC 10; the active GC thaws on a success, `unfreeze` in the card's state).
- Swim (p120): `swimSinks` returns "drowning" on a critical failure; `startDrowning` (actions/hazards.js) adds
  underwater and holdingBreath and calls `startSuffocating`, the failed-save stage.
- Bull Rush (p356; actions/bull-rush.js): `pushAndFollow` is the push and the actor's follow that `bullRushPush` used.
  A push stopped short with squares left posts the `bullRushBlock` card: a character in the next square takes the
  actor's unarmed damage and rolls Athletics (Str) against the actor's result (`rollQuickCheck`, `bullRushStand`);
  the active GC settles it, sprawling them by `obstructionSquare` (d8s through `deviationStep` along the push, taken
  squares and the push's path rolled again) and pushing on. Scenery takes the GC's save bonus against
  `damageSaveDc(result)`; failing, `pushAway(..., {throughWall: true})` lets the first step cross the wall. A rider (an
  animal NPC's `rider`) or a vehicle's driver makes the Bull Rush with `bullRushSwap(maneuverCheck(...))`, no ACP.
- Occupancy (p328, p351): `squareRoom(sizes)` sums `SQUARE_SHARE` (Medium and up 1, Small ½ … Nuisance 0) against one
  square; map-reading's `onPreMoveToken` refuses an end square without room and, through `passedThrough`, a path
  through an opponent's square unless `passesBySize` (Tiny or smaller, or 3 Sizes apart), a tumble or passOpponents.
  `onKilled` (a createActiveEffect hook on dead) whispers the GC who in the square takes a Small-or-smaller
  character's leftover damage (`sharesLeftover`).
- Weapons: `tooSmallFor` refuses a 2-handed weapon below Medium (`spycraft.readiness.tooSmall`), and `handsFilled` is 2
  for any weapon there. `ENCUMBRANCE.throwRange` and `thrownIncrement(base, load)` shorten thrown and hurled
  increments (5 ft. at least) in `weaponRange`'s new `load`; an overloaded throw is refused in rollAttack.
- Tables: DC_TABLES gains `jump` (Table 2.11's kinds, a backward jump's +1 error, −4 between moving surfaces; the card
  then gives only the kind picked) and Table 2.19's `rappel` row (DC 10, kit), which `climbFeet(..., {rappel})` reads
  as down only at the full Speed. SURFACES gains `windowSmallClosed` and `windowLargeClosed`; `surfaceRoll` gives each
  effect's roll, which `rollSurfaces` (exertion.js) makes: `rollSave` with the `surfaceHarm` consequence for wire, and a
  `rollQuickCheck` Tumble whose `window` Apply gives back `refund` feet of `travelled` or deals the closed window's 1d2.
- Lifting (p219): `liftLimits` adds the good and poor pushes and the rubble rates, shown on the sheet's capacity panel,
  and `rubbleMinutes` gives a buried character's square (`LIFTING.squareRubble`, 2,000 lbs.) on the Smash card.

**Environments on the clock, and the body's chemistry (M115).** The clock pattern of the needs tracker: the active
GC's client acts on `updateWorldTime` (`onClockTick`), from flags on each character. The clock work is in
module/actions/environment.js; vacuum and the bends are a round's harm and live in hazards.js beside acid and burning.
- The Hazards tool (`openHazardTool`) adds four kinds that fall on the selected (else targeted) tokens rather than a
  place: vacuum, cold, heat and underwater (`BODY_HAZARDS`, `openEnvironment`, the `hazard-environment` dialog).
- Vacuum (p342): `startVacuum` writes `hazards.vacuum` ({dice, rounds, total}) and adds holdingBreath unless the
  character is on an air supply, breathes worn air or is a construct. `vacuumRound` (in `characterRound`, before the
  breath) rolls the dice; in round 1 a special character's Fortitude save is a card whose `vacuum` consequence
  (`onSuccess`) deals half or all, a standard NPC's a `flatSave`. `vacuumInjuries` calls `injurySave` (scarSave
  generalized) at each 25 of the total. A vacuum-proof target (resistance "all", a sealed suit) takes none.
  `canBreathe` is false in a vacuum without air; the tend dialog's "air" method ends it (`endVacuum`).
- Fire's AP (Table 5.7): `fireAp(degrees)` and `FIRE_AP_BANDS` in rules/areas.js. The fire dialog picks one
  (default 12), kept as the fire's `ap`; a character it sets alight keeps it on `hazards.burning.ap` (catchFire,
  setBurning, the ignite consequence), and `characterRound` burns at the AP of whichever fire deals the damage.
- Cold and heat (p336, p340): `EXPOSURE_INTERVALS`, `exposureInterval(kind, medium, degrees)` and
  `nextExposure(last, every, {survived, slower})` in rules/attribute-damage.js. The actor flag `environment` holds
  {kind, medium, degrees, dice, last, next, doses, checked}. Each dose goes through `applyDamage` with the cold or heat
  type, so the subdual save, its fatigue and attribute point, heat's armor penalty and the 50-point injuries are the
  damage pipeline's as before. A card (`environmentCard`) offers the increment's untyped Survival (Wis) check (DC 20,
  once per dose count) and the GC's Escaped (`endExposure`, which calls `escapeExposure`). The active GC settles a
  success (`exposureSurvival` in the card's state) by doubling the wait. Firefighter Training's `exposureHalfOften`
  effect (["heat"]) doubles every interval.
- Treading and long swims (p120): `LONG_SWIM`, `treadSaveDc`, `treadSavesDue` and `swimFatigueDue` in
  rules/athletics.js. A new `treading` status (swimming's effects) and the swimming status write the actor flag
  `swim` ({mode, since, checks, saves}) as they come and go (`followSwim`, active GC), starting over when the mode
  changes. The clock posts the due Swim checks on a card with a Swim (DC 20) button whose check's GC Apply
  (`swimTiring`) deals a failure's 1d4 subdual with no DR, and the treading saves (`tread` consequence →
  `startDrowning`).
- Depth (p351–352): rules/diving.js. The actor flag `dive` ({depth, since, deepest, pressure, euphoric}) comes from
  `diveTo` (the tool's underwater kind, which adds the underwater status), and `diveAt` keeps the pressure saves'
  count while the diver stays below 60 ft. `pressureSavesDue` gives each minute's save at 100 ft. or deeper
  (`pressure` consequence: `pressureDamage`'s subdual). `euphoriaDue` adds the new `euphoric` status (−4 Int- and
  Wis-based skills) with an `euphoricUntil` flag the clock clears. The dive card's Ascend asks the minutes taken
  (`ascentSeconds`); `bendsFrom` sets `hazards.bends` with stunned (`setBends`), whose 1d6 a round is
  `bendsRound`, until the tend dialog's "decompress".
- Underwater senses (Table 5.14): `SENSE_WATER` (clarity rows; depth bands keyed to30…past120), `depthBand`,
  `SURFACE_REACH` and `fromAbove` in rules/map-reading.js. `senseConditions({water})` adds the clarity and depth rows
  and the weather above at half within 30 ft. (noise doesn't carry). actions/map-reading.js `waterAt` reads the
  Region's or scene's `water.clarity` and `water.depth` flags (new selects on both sheets), the diver's own depth
  winning; `lightSeen` halves the light within 30 ft. and drops it deeper (`lightUnderwater`); `weatherDefense` takes
  the worse of the two sides' water. The underwater status now carries Hearing-tagged caps −20.
- Sight below 0 ft. (p353 *): `senseIncrements` returns `blinded` when the raw visual increment is below 0 (pitch
  black's null isn't). `effectsToward` borrows blinded's sense numbers (`sightless`, through `borrowConditions`,
  which `unfocused` now uses too) when `sightGone(actor)`.
- Medical shots (p285): FIELD_GEAR_KINDS gain antibiotic, antivenin and stimulant, so the medical gear's In play
  button gives the patient the shot (`giveShot`): the actor flag `shots` ({antibiotic, antivenin: until;
  stimulant: {shots, until, crash, waking}}). `rollSave` adds `shotSaveBonus` as a gear modifier ("shot"): against
  disease or poison while it lasts, and against sleep deprivation (a `needs` sleep consequence) while a stimulant
  does. The `stimulated` status blocks fatigued and exhausted (`statusBlocked` in `statusEffectChange`, and
  `gainConditionOn` leaves fatigue as it is rather than worsening it). The clock wears it off into fatigue and the
  crash saves (`stimulantCrashDue`, `stimulantCrash` consequence: unconscious for 2d4+4 hours, which counts as the
  sleep that ends the run). A rest with 4 hours' sleep clears the run (a rest part). The shots' pack rules are gone.
- Contagion reasons (p285–287): `contagionReasons(record)` in rules/contagions.js gives "disease"/"poison", the
  delivery, the phase, and "radiation"/"radiationPrimary"; `tickContagions` passes them as `against`, which
  `rollSave` now takes as a list (`saveReasons`). NBC gear reads "primary", the radiation and space suits
  "radiationPrimary", the respirator "inhalation": none is asked now. Disease Basics' and the like's "disease" and
  "poison" rules now apply to contagion saves too.
- Constructs (p449): `damageAttribute` returns at once for `CONSTRUCT_IMMUNE_ATTRIBUTES` (Int, Wis, Cha); `rest` is
  refused; `breathing`, `canBreathe`, `holdBreath` and `startDrowning` pass them by. First Aid and Surgery on a
  construct are Mechanics/Repair (Int) checks standing in for them (`standIn`): `registerCheckInstead`
  (actions/check.js) makes one asked for by name the Mechanics check before its dialog, so no medical kit is needed,
  and the situations catch one picked in the dialog.

**Results that linger, and checks that read each other (M116).** Most of it rides on the check situations
(`registerCheckSituation`) and the card's state; the new pieces are module/rules/kept-results.js and
module/actions/kept-results.js.
- Kept results (p148–170): `KEPT_RESULTS` names, for each rule, the source checks (`from`), the checks that take the
  result, its scope ("all" or "target"), its period, and how long: `seconds`, Hide's `perDie` ({moving: 60, still:
  3600, most: 4}) or Tracking's `miles`. `keptResult(name, cards, {at, target})` takes the latest critical success
  among the period's source cards (an opposed check's, with no DC, counts once its threat is activated) and keeps it
  while it lasts; a kept card is never a source. Every source check's card holds `rolledAt` (the world time, from
  `registerCardFields`). The situation (order −3, quick too) returns `kept`, which `mergeSituations` passes on:
  rollSkillCheck and rollQuickCheck then post the card with `kept` ({result, at, until}) and no d20, spending no Hail
  Mary, Interest or rule use. `cardOutcome` treats `kept` as it does a skipped check: `keptOutcome(result, dc)`, no
  threat, error, Triumph or boost. A Tracking result kept by distance asks the player. A Hide card's `apply.moving`
  (the detection window's box) chooses minutes or hours. Observers' Awareness and a target's Resist go through
  rollQuickCheck, so they take kept results too. Awareness and Perception keep apart, as the book words them; one
  kept Resist result counts for all three Resist checks.
- Granted threats (p151, p161): `rollOpposition` (actions/social.js) commits `grantedThreat` ({by}) on the roller's
  card when the opposing Resist check erred and the roller succeeded. `rolledOutcome` then counts the success as a
  threat, so the usual threat button activates it.
- Lingering groups: `concealAction` and `stashScenery` use a new "spot" scope (the same 30-ft. × 30-ft. area, asked
  as the other "same" scopes are), `stashPerson` the target, and `forensics` a new "task" scope, the Complex Task's
  card id (`complexTask.message`, passed in the situation's context). `LINGERING_BARS` add the critical failures:
  Conceal Action and the scenery stash with a "movedThirty" confirm, the person stash with "otherArea".
  `covertResult(key, result, tier)` (rules/detection.js) gives an erred Conceal Action or Stash Item a result of 0,
  read by `applyDetection` and `markStashed`.
- Trails (p131, p169–170): `trailStreak(checks)` in rules/hiding.js counts failures in a row, and opposed ones
  (cards with `trailCover`). `trackingSituation` reads the tracker's mission Tracking cards aimed at the quarry and
  refuses once three failures, or two opposed ones, lose them. The Cover Up prompt (actions/falsify.js) offers
  "covering my tracks" beside the open Forensics tasks, which marks the card `coveringTracks`; the quarry's latest such
  card sets a Tracking check's DC to its result and its `trailCover`. A failure's card reason gives the retry's extra
  search time (`TRAIL_RETRY_MINUTES`).
- Pointing out (p120, p163): `applyDetection` flags the covert card with `spotters` when someone spotted a character
  still hidden from others. The GC's button for each spotter picks tokens of the spotter's disposition from the
  hidden status's `from` list, and `pointedOut` takes them off (`hideFrom`, or the status removed).
- Escaping while watched (p116): the Escape card's owner button "Hide the attempt" (knots, zip ties, handcuffs:
  `WATCHED_ESCAPES`) rolls Sleight of Hand/Conceal Action with `cardExtra.escapeWatch`, whose detection window
  takes the observers. `watchedEscapeSurprise(tier, watched)` gives the GC's button, which calls `grantSurprise` once
  (message flag `escapeSurprise`).
- Concentration (p100, p103): `oneAtATime` (each CNC check, order −1) refuses a multi-tasked CNC check while the
  `concentrating` status holds, and confirms before a plain one replaces it (onCheckPosted still swaps the status).
  `multitaskSituation` (every check) asks whether the other check takes a full round when a free or half action is
  multi-tasked and nothing is held (`multitaskLong`).
- Cooperation by Size (Table 2.9 †): the Group Check window asks the item's Size for a cooperative check with
  `cooperativeSize`, refusing helpers below Small (`cooperativeSizeAllows`); the group card keeps `itemSize`, and
  `summarizeCooperative({size})` gives `maxHelpers` 0 and `tooSmall` under Small.
- Accomplishment (p148, p442): Table 2.9 rows may carry `criticalMinDice`, which `assembleCheck` makes the threat
  cost's floor (Accomplishment's 2, with multi-tasking's +1 on top). `GROUP_BARRED_CHECKS` keeps the check out of the
  Group Check window, a teammate's Assistance and orders (`assistRules`, which now gets the preselected check) and
  `teamCheckBonuses`. `accomplishmentSituation` notes on the card a check made at the other end of the mission
  (`accomplishmentWhen`: a freelancer at the start, the Intel Phase; anyone else after it). The active GC's hook writes a
  settled card's `accomplishmentOf(tier)` into the ledger's agent row.
- Gained tags (p160): rollSkillCheck's `extraTags` join the row's tags (`tagged`), reach the dialog parts (`applies`
  and the helpers' `extraTags`) and go on the card. The group card's sender rolls with `["HDO"]`; check-tags.js
  `GAINS_TAG` registers Hands-On's situation for Innuendo too.
- Findings (p138–140): `canvassStatements` and `researchClues` (rules/check-dcs.js); Canvass Area's and Research's
  situation leaves a GC Apply of kind `findings` that whispers the count. Detect Search aimed at a character leaves a
  `detectSearch` Apply: `detectSearchAnswer` reads every Search/Perception card aimed at them this mission (their
  `rolledAt`), the latest only, the time since on a critical success, and the wrong answer on an error.
- Conditioning (p145): `endingChanges` adds a `conditioning` change for a brainwashed Prey and for a seduced Prey,
  which writes an episode ({id, kind, source, at}) to the actor flag `conditioning` (`CONDITIONING_FLAG`).
  `therapySituation` offers the recorded episodes first; a success's Apply takes `clearedEpisodes(episodes, id, 1 or
  2)` off the record. Memories altered by brainwashing are a separate Complex Task (p370) and aren't recorded.

**Fights and devices that read themselves (M117).** The pure parts are `moraleTriggerFrom`, `MORALE_ODDS` and
`MORALE_DOWN` (rules/social.js), `itemDefense` (rules/combat.js), `disableChallenges` and `deviceDisable`
(rules/security.js), `CODE_BOOST` and a CodeCheck's `boost` (rules/codes.js), and `weaponExposure`,
`DOSABLE_STATUSES` and `LOADED_CONTAGION_FLAG` (rules/contagions.js).
- Morale (Table 2.38, p149–150): `suggestedTrigger(token)` (actions/morale.js) reads the canvas: `oddsFor` for the side,
  the tokens of the same disposition for the group and how many are out of the fight (`inFight`), and the NPC's
  `system.leader` (an actor id; `leaderOf` prefers their token's actor). `leaderDisposition` reads the NPC's disposition
  toward them for the leader row. The dialog (`askMorale`) and `moraleSelected` start from them (the worst of the
  selected tokens'). `moraleDue(combat)` lists each combatant who makes Morale checks, is in the fight, isn't
  unflappable and has a trigger; the active GC's `updateCombat` hook (a round change, with the map's `morale` and
  `odds` read) posts it as a GC card (message flag `moraleDue`) whose "Roll morale" calls `rollMorale` for each, once.
- Rally (p171): `rallyHearers(actor)` gives every token not of the opposite disposition, not deafened, with no wall
  stopping sound and within the listener's ten hearing increments when the senses are read. `rallySituation` takes
  them under a morale effect, and the user's targets on top.
- Ambush in a fight (p170): `ambushSituation` refuses an unhidden maker in a started fight and keeps the fight's id
  (`apply.combat`). `applyAmbush` ties the edge to that fight and sets the combat flag `extraSurprise` ({round, ids}).
  `SpycraftCombat#nextRound` (`#openExtraSurprise`, GC) turns the next round into the surprise round for those ids
  (`surpriseList` and the `surpriseRound` flag), and a `combatRound` hook opens it on the first of them, as
  `combatStart` does. `ambushHolds` then gives the edge's sneak attack dice in it.
- Placed devices (p158–159): `readCheck`'s Security/Disable branch is `disableDevice`. Power Rating 2+ posts a
  `deviceDisable` Complex Task (`startDisableTask`, once per character while one is open), whose `onError` trips what
  the device is linked to and `onComplete` disables it. Otherwise `deviceDisable` decides: `tripLinked` (a device naming
  others, or named by one; a trap named only by a sensor trips the sensor) and, on an error, the card's id in the
  device's `erred` list. `readCriticalFailure` (updateChatMessage) moves an activated critical failure's roller into
  `disableBarred` and whispers them `looksDisabled` (`fooledLine`), as does any later attempt of theirs.
- Error activators (p130, p143, p156): check-card.js `registerErrorActivators(provider)` names characters who may
  activate a card's error with their own dice though they aren't its opponent: `saboteursOf` (actions/repair.js; the
  attack's `weapon.id`, the check's `kitItem` or new `madeWithId`, whose `system.sabotage.by` it reads) and
  `codeMakerOf` (actions/codes.js; a Decipher check whose task's `decipher.maker` it reads, 1 die exactly). An agent
  activator's owner gets an `errorBy.<uuid>` button (`activateErrorAs`, spendOn with the activator paying); the change
  carries `activator`, which `onChangeQuery` checks against the provider before naming them as `errorBy`.
- Codes (p156): the code card keeps `boosts` ({card id: amount}); `boostCode` spends `CODE_BOOST.dice` of the maker's,
  rolls one of their action dice and stores it, and `progressOf` passes it as the critical success's `boost`, which
  `codeProgress` adds to the lowest result once that check counts. A `boosts` change resyncs the code, and its world
  record. `DECIPHER_TASK.onError` whispers the maker.
- Item Defense (p103, p331): actions/item-defense.js. `graspTouch(actor, item)` rolls 1d20 + `attackBonus(actor,
  null)` against `carriedDefense` (the holder's `defenseAgainst` + Size) for an item another character holds, and
  posts it; `itemSituation({grasp})` (repair.js: Disable, Sabotage) and `smashSituation` call it and add the touch's
  time to the reason. The attack dialog's `aimItems` (`carriedItems` of the target) set `aimItem`; a Standard Attack
  with one meets `carriedDefense(item, attacker, defenseOf(target))` and keeps `attack.aimItem`, which `postHits`
  copies to the damage card. Its `aimItem` control (`hitAimedItem` → `damageAimedItem`) replaces Apply: each hit goes
  through `damageCarriedItem` at `itemSaveBonus` (AP, muscle) with the rugged and fragile qualities, and the failures
  go on the item.
- Contagions on weapons (p303, p337): actions/weapon-contagions.js. The Poison pick's dose (`dose`, covert-gear.js)
  offers "Load it on" each of the owner's weapons (`loadWeapon`: the weapon flag `loadedContagion`, {contagion, name,
  item, weapon}). `damageFor` copies it to the damage as `contagion`, `postHits` to the card (not for an aimed item),
  and `hitFrom` to the hit. An `onHitLanded` listener reads `weaponExposure` with the INJ quality, the target's kind,
  the hit's types and damage, the wounds lost and, for a standard NPC, `lost.savedBy`: the closest lethal Damage save
  made (`plan.savedBy` in planStandardHit). It exposes (`exposeTo`, delivery "injury"), or rolls the injector's Reflex
  save with the `weaponContagion` consequence, and clears the weapon's load. A hand dose by injury to a target without
  a `DOSABLE_STATUSES` status asks whether a Called Shot with a syringe landed it.

**Inventions and building leftovers (M118).** The pure parts are `SCIENCE_RETRY_RISE`/`retryRiseFor`,
`TEAM_POISON_USES`, `vaccineTask`, `foodGrown`/`FOOD_TIME` and `structureRepair`/`STRUCTURE_REPAIR`
(rules/inventions.js, which now imports contagions.js for `contagion` and `isDisease`); `taskProgress`'s `retryRise`
(rules/complex-tasks.js); `pickPoison` (rules/covert-gear.js); `BUILD_CHECKS["science.chemistry"]` and
`chemistryMishap` (rules/building.js); `chemistryItem` (rules/repair.js); `SCENERY_MATERIALS`, `SCENERY_SIZE`,
`SCENERY_THICKNESS` and `scenerySaveBonus` (rules/damage.js); and `R_AND_R_INTEREST` (rules/medicine.js).
- Team gear (p154, p156): actions/team-gear.js `giveTeamGear(maker, data)` makes the maker's copy and, on the GC's
  client, a world Item (ownership default OBSERVER, flag `teamGear`) in an "Inventions" Item folder (also flagged
  `teamGear`, found by the flag, made once). `pickCatalog({ world: true })` and the catalog browser already read world
  items, so a request or swap pick, the builder and the browser offer it with no code of their own. `finishContagion`
  (actions/inventions.js) and `giveCode` (actions/codes.js) call it. An invented poison's data sets `gearKind: "poison"`
  and the `poisonStock` flag {doses: 3, antidotes: 0}, which an owned copy keeps, so covert-gear.js plays it as a
  Poison pick; `poisonFor(item)` reads its `contagion` flag before the name (`pickPoison`). Invented records now keep
  `challenges`.
- Retry rise (p154, p157): `postTaskCard({ retryRise })` keeps it on the task's state (only when above 0), and
  `taskProgress` adds `retryRise ×` the failures since the last successful Challenge to `errorIncrease`, with
  `progress.retries`. Pharmacology and Genetics inventions and vaccines and Super-Science builds pass 2. Their
  Challenge situations (`challengeSituation` in actions/inventions.js and actions/building.js) return
  `retryHandled: true` for any task carrying one, so the roll dialog's own Retry box adds nothing on top. The card
  shows `complex.retryRise` while the task runs.
- Vaccines (p156–157): Pharmacology's offer adds "vaccine" (`pickVaccine`: every disease id, Table 4.70's and
  invented). The task's `invention` is {type: "vaccine", contagion, kind: "disease"}; `makerExposure` answers
  "exposed" for a vaccine whatever the maker's `labSafe` (actions/sick-bay.js `secondaryOf` reads the disease's
  secondary effect). `onComplete` (`finishVaccine`) gives the maker a gear item with the `vaccine` flag (its disease's
  id). The gear-play section "vaccine" (order 72) shows its line and Vaccinate: the target (or the owner) with that
  disease running is cured through `treatContagion(..., { cured: true })`, by query `vaccinate` (`answerVaccine`, item
  owner only) when the user can't update the patient. It isn't used up.
- Growing food (p154): Genetics' offer adds "food", which returns a situation with `apply` kind `food`, `noDc`; the
  `food` result reads `foodGrown(result, tier)`.
- A slow structure's money (p153): `challengeSituation` puts `apply` kind `structure` (tiers threat and error, the
  task's id) on a slow structure's Challenge. The `structure` result writes `threatRefund` in, or `errorCost` out
  (`errorOwed` when it isn't on hand), from the task's `invention`. `INVENTION_TASK.onFailed` posts the lost materials
  (a slow structure's cost again; a quick one loses none). `repairStructure()` is the GC's panel button
  (`repairStructure`, Game Control's Mission page): `structureRepair`, paid from a chosen agent's cash, or "destroyed" when the squares
  repaired reach the total.
- Chemistry (p151–152): `buildChecksFor` gives explosive weapons and acid gear to `science.chemistry` (Build's medium
  investment and threat/error). `itemSkills` now returns `["chemistry"]` for them alone, so Electronics and Mechanics
  repair, disable, sabotage and optimize skip them, and `modifySituation` pairs only chemistry items for Chemistry and
  none for the others. repair.js exports `CHEMISTRY_WORK` (modify, repair, sabotage situations for "chemistry";
  Sabotage without the Grasp touch, as the check has no Grasp tag), and building.js's Chemistry offer lists them beside
  "build" and runs the one picked. `BUILD_TASK.onFailed` reads `chemistryMishap` from the item built: `setOffOnMaker`
  (its damage, `blastIncrement` of its BLS) or `spillOnMaker` (`acidApplication` of its Power Rating). `blowUp` is
  exported with an `increment`, and `BOMB_TASK.onFailed` (actions/explosives.js) uses it with the bomb's `bombDamage`
  and `bombBlastFeet` for its units.
- Scenery saves (p226): actions/scenery.js `askScenery({ title, hint, material, measure })` is one askFields form
  (material; one select of thicknesses then Sizes, as `thickness:<key>` or `size:<letter>`), returning the bonus and a
  label. Smash's scenery choice asks it in the situation and refuses a bonus over the Strength score (`smashable`),
  keeping `apply.scenery` {bonus, label, size}; `applySmash` rolls `scenerySave` (a Size past Medium names its
  `breakingPoint`). The rubble's save and Bull Rush's obstruction (`sceneryCheck`, a dynamic import) use the form in
  place of a bare number.
- R&R (p151): `R_AND_R_BOX`, a check dialog part (template dialogs/r-and-r-interest.hbs) shown for an agent with an
  Interest in play while R&R is chosen, adds `R_AND_R_INTEREST` to the odds; `rAndRSituation` reads `form.rAndRInterest`
  for the +1. It doesn't spend the session's Interest uses (p55): the book's +1 is the GC's allowance, apart from them.

**Weapons in the packs (M119).** The pure parts are `factoryUpgrades`, `sightBand`, `factoryRules`,
`factoryWeaponRules`, `factoryUpdate`, `FACTORY_CHOICES`, `FACTORY_EXTRAS`, `steppedSize`, `FIELD_FUEL` and
`INTEGRAL_MUFFLE` (rules/gear-rules.js); `QUALITY_ALIASES` (rules/gear-codes.js); `fireModeRow` and the
`VEHICLE_WEAPON_TYPES` modes (rules/weapons.js); `HOST_FAMILIES`, `UNDERBARREL_LAUNCHERS`, `underbarrelFit`,
`underbarrelRecoilCut`, `launcherMayFire` and `sharedWithLauncher` (rules/gear-fit.js); `bombIncrement` and
`parseRange`'s `perMph` (rules/combat.js); `gunfireRow`, `gunfirePicks` and `detectionAuto`'s `revealed`
(rules/detection.js); `CLOCKWORK`, `clockworkHolds`, `wrongAmmo`, `LAST_FIRED_FLAG`, `firedThisRound`,
`GUN_PROFICIENCIES`, `FLAMETHROWER_STRIKE` and `flamethrowerBlast` (rules/weapon-quirks.js); `caltropsGathered` and
`afterGather` (rules/weapon-handling.js); `VEHICLE_RELOAD`, `vehicleReloadValue` and `ammunitionCost`'s `fallback`
(rules/gear.js).
- Factory upgrades (p304): `factoryUpgrades(param, {category})` maps each name in a UPG (or ACS) parameter to a Table
  4.60 entry name. scripts/factory-upgrades.js reads packs/src/upgrades and calls `factoryUpdate` on every weapon: its
  rules not starting `upg-` are kept and the entries' rules follow, copied by `factoryRules` with ids
  `upg-<key>-<n>` and no `loseQualities`, and rulesVersion is bumped when they change. A re-parse keeps them
  (GEAR_RULE_FIELDS). The G36's FACTORY_CHOICES entry joins `switched: false` to the fitted sight's rules and `switched:
  true` to the other's, with an `operationSwitch` {to: "telescopic", choice: true}. The `switched` condition reads
  `context.switched ?? context.weapon.switched`, and `weaponDescriptor` carries `switched`, so attack-scope rules see
  it; `weaponQuirks.switchChoice` makes the switch free and refused in a started fight (actions/weapon-quirks.js).
  tests/rules/m119-weapons.test.js fails while a weapon lags behind its upgrades.
- Codes: `parseQualities` maps QUALITY_ALIASES (ACS → UPG, NAP → NUL), so the packs keep the printed text and the
  report's unknown codes are gone. `upgradeLocations` reads a non-firearm's NUL "N optic"; `upgradeBarred(category,
  upgrade, qualities)` lets a weapon with NUL take what it lists (the loadout passes them; repair.js's Modify list
  doesn't yet).
- Fire modes: `fireModes(category, qualities, subCategory)` and `upgradedWeapon` read `fireModeRow`, the vehicle
  weapon type's row for a vehicle weapon; `fixedModes` there blocks `addFireModes`, and GAT still leaves Full Auto
  alone. The 25mm Gatling's GAT is a CELL_FIXES entry (scripts/parse/gear.js).
- Bombs: `weaponRange(system, category, {…, mph})` gives a "per MPH" range `bombIncrement(mph)`; roll.js passes
  `carrierMph` (the weapon's vehicle actor's or the aboard vehicle's `currentMph`) and warns `bombNoSpeed`.
- Underbarrel launchers: WeaponModel `mountedOn` (a weapon id) and `standalone`; derived `launcher`, `mayFire`, the
  host's `mountedLaunchers`, `launcherRecoilCut` and its `recoilValue` less it. roll.js refuses `mayFire === false`
  (`underbarrelOnly`). The loadout counts each mounted launcher as an "underbarrel" upgrade on its host. `gearEntryOf`
  carries an upgrade's `location` and a weapon's `mountedOn`; `heldGear` binds a shared upgrade's `when.item` rules
  to each launcher mounted on its host as well. The owned weapon sheet's "Mount on" select lists the owner's weapons
  `underbarrelFit` passes, and a "Detachable stock fitted" box for the M203PI and AG36.
- Reloads: EXTRA_AMMUNITION rows (scripts/parse/gear.js) join Table 4.62 in an "Ammunition/Launcher Reloads" folder,
  their text in packs/text/ammunition.json. A launcher's `roundWeight` item effect sets the derived `roundWeight`, and
  its loaded rounds plus a supply's reloads add to `carriedWeight`. The loadout gives an ammunition item with no cost
  for a vehicle weapon `fallback: 1`; the ammunition sheet's summary shows `vehicleReloadValue`.
- Shots: `afterQuirkAttack` (actions/weapon-quirks.js) sets the weapon flag LAST_FIRED_FLAG {combat, round, time,
  subsonic, suppressed, burst, tracer} for GUN_PROFICIENCIES; `suppressed` is the new `suppressed` item effect (the
  suppressor entries, a factory one, the BS-1) or a fitted suppressor by name. `rollerContext` gives `fired`
  (`shotsThisRound`: [{item, subsonic}]), read by the new `fired` condition. `qualityRules`' INS is now two `against`
  modifiers on Notice/Awareness and Search/Perception, `fired` {item, subsonic}, at INTEGRAL_MUFFLE or the weapon's
  `reportMuffle` effect (the SR25's {normal: −3, subsonic: −5}). The detection situation (actions/detection.js) starts
  its picker from `gunfirePicks(shotsFired(actor), nearestObserverFeet(actor))` (Table 2.25 gained a `whisper` row).
- Tracers: the `after` attack step "tracer" (ammo.js) gives `revealedShooter` (a not-a-condition status with `endsWithRound`) to a tracer's shooter in a
  fight; `detectionAuto(reading, {revealed})` is "detect" with it or a tracer shot this round.
- Spotting: the suppressor and extended-barrel entries' `spotted` modifiers on the two Stash Item checks, unasked;
  `qualityRules`' CLS adds `quality-CLS-spotted`, asked.
- Clockwork Action: the `errorGuard` item effect; the `rolled` attack step "clockwork" rolls `clockworkRoll()` when the natural roll is within the
  error range and keeps `errorGuard` {roll, held} on the card, adding a note; check-card.js's `canActivateError` is false
  while it's held.
- The duckbill: the `ammoOnly` item effect; the `open` attack step "duckbill" calls `duckbillMisfire` when `wrongAmmo(only, profile.kind,
  weapon.name)`: the duckbill upgrades destroyed (`destroyedUpdate`), `damageCarriedItem` against the round's (or gun's)
  maximized damage, and a result card. No attack card is posted.
- Retractable and the LAW: the `sizeStep` item effect (summed) after `sizeSet`, under `switched`, with
  `operationSwitch` {to: "folded"} or {to: "collapsed"}; the LAW's `readyTime` 1 while collapsed.
- Flamethrowers: WeaponModel `fuel` ("" or "field", a Statistics select); `upgradedWeapon` applies the
  `fieldFuelError` and `fieldFuelRange` item effects (the weapons' old ask rules, ids kept) with field fuel.
  item-defense.js's `flamethrowerControls` (registered from `registerWeaponQuirks`) offers a threat card's attacker
  "Strike the flamethrower": 4 dice paid and refunded as the card's own threat activation is (`spendRollerDice`), the
  `threat` change, and `attack.aimItem`, so
  M117's damage card damages it. `damageAimedItem` places `flamethrowerBlast`'s explosion (`placeArea`, `noReflex` the
  wearer) when that destroys it.
- Caltrops: `dropCaltrops` keeps the attack card's id in the Region flag (area.js passes it) and redraws the card;
  `gatherControls` gives it "Gather the caltrops", `gatherCaltrops` takes a full action a click in a fight, keeps
  `gathered` on the flag through the GM query `gatherCaltrops`, and at 5 deletes the Region and returns a set
  (`afterGather`, or a compendium copy).

**Gear picks and the loadout (M120).** The pure parts are `parseStandingCost`, `standingCostText`, `lifestyleOptions`,
`lifestyleHomes`, `homeChoices`, `HOME_SLOTS` and `personalVehicles`' `calibers` (rules/wealth.js); `TRIPLE_SPLIT`,
the `split3` pick mode, `tradeDownUpgrades`, `ARMOR_TRADE_DOWN_UPGRADES`, `isTraumaPlates`, `REPEATABLE_UPGRADES`,
`upgradeTitle` and `repeatedUpgrades` (rules/gear.js); `NO_UPGRADE_TYPE`, `TRAILER_KINDS`, `TRAILER_SLOTS`, `optionKey`, `trailersTaken`, `trailerLimit`,
`optionUpgrades` and `optionedColumns` (rules/vehicle-upgrades.js); `selfRecharging` and `restedPower`
(rules/battery.js); `penaltyWithout` and `senseCheck`'s `ignoredVisual` (rules/map-reading.js); `detention`,
`DETENTION`, `LODGING_NAME` and `lodgingNameCheck` (rules/resource-picks.js).
- What only Reputation or Net Worth buys (p227): every entry of a "Reputation/Net Worth Only" section carries
  `reputationOnly: true` and its cost in `reputation` as the pick tables print it ("15/$750,000"). The parser moves a
  Mechanism's out of `streetValue`, and writes a vehicle's from its Upg cell ("40/5" is 40 Reputation and 5 upgrades)
  with the Net Worth worked out. `standingFields()` adds both fields to GearModel, MechanismModel and
  VehicleItemModel; `standingCost` is derived on every gear item. `pickCatalog` leaves these entries out, so the gear
  picker, the builder, the archetypes and a delivery card's choices never offer them, and `assemblyCatalog` leaves
  them out too; `pickCatalog({standing: true})` lists them alone, each with `standingCost`. `freePickFits`
  (rules/requested-gear.js) refuses them, so no origin's or class ability's free pick brings one, though several
  share a name with a Caliber V pick; the Level 5 Agents test macro leaves them out as well. The mission bundle still
  takes one (`bundleEntryFor`), and the compendiums and catalog browser still show them.
- Buying one: `buyStandingItem(actor, {category, location, uuid})` (actions/field-picks.js) pays the cost in the
  agent's one currency and posts the delivery card with the `standingPick` flag, so `denyStandingPick` refunds it,
  and a `pickItem` flag that names the entry's `uuid`; `addPickItem` then adds that very item, source "reputation",
  with no choice. Such a card asks nothing, so `deliverPickItem` lets one delivery of a card through at a time
  (`delivering`), and a card the GC denied adds nothing more.
  The Spend Reputation dialog reaches it through the last entry of its Caliber list (`STANDING_ONLY`).
  The loadout holds such an item bought that way to neither the mission's Caliber nor the Tools (`boughtOutright`),
  and warns `standingOnly` for one held from any source but "reputation", the bundle or Long-Term Gear's.
- `split3` (p231): `pickModeCaliber` gives Caliber I from a pick of Caliber IV or more and 0 below it, `picksUsed`
  counts three to a pick, and the loadout's `pickModeCategory` warning covers one that isn't a Mechanism.
- Armor traded down (p234–235): the loadout's `ownUpgrades` reads `tradeDownUpgrades(caliber, type)`.
- Trauma plates (p235): ArmorModel `traumaPlates`, set by the parser from the ** on the row's name; the loadout warns
  `traumaPlates` for the upgrade (by name) in an armor without it.
- Copies owned before M120 carry neither mark, so `rulesUpdate` gives gear its entry's `GEAR_MARK_FIELDS`
  (`traumaPlates`, `reputationOnly`; rules/gear-rules.js) along with its rules, where the entry's type has the field.
  The 68 marked entries' `rulesVersion` went up by one (`rules: []` and 1 for the 50 that had no rules), so `syncRules`
  marks their copies as a world readies: plates already in a marked armor stop warning, and an item only Reputation
  or Net Worth buys that was taken as a pick starts to. A copy level with its entry is left alone, so a tick the GC
  sets by hand stays until that entry's version next rises. A re-parse keeps the versions (`GEAR_RULE_FIELDS`).
- Mounts (p238): `upgradeMisfit` returns "mount" for the vehicle type "mount" before anything else, on the loadout
  and the vehicle sheet's Upgrades list.
- Repeats (p214): `repeatedUpgrades` groups installed upgrades by host and name. `upgradeTitle` drops Table 4.28's
  ", factory" and ", kit" from a name first, since those two rows are one upgrade. Detonators aren't counted, the
  technical conversion is `upgradeMisfit`'s to count, and a second weatherproofing keeps its own "twice" warning.
- Kits' Sizes (p215–217) were already parsed (`parseKits`, KitModel `size` and `sizeCategory`); a test now holds them.
- The drone (p233): the `rechargeOff` item effect, hours, written as the Drone, security's own rule. GearModel reads
  it into `batteryLife.rechargeOff` (seconds). `switchOff` and a dry `settleRoll` stamp `power.offSince`;
  `restedPower` gives a fresh charge once that long has passed, and `batteryStatus`, `switchOn(stored, now, battery)`
  and the model's `idle` read it. Nothing is written until the item is switched on again.
- Tractor-trailers (p240): the parser keeps the option rows on the tractor (`optionRows`: key, name and the cells
  each prints) in place of the four entries no pick should buy, and the trailers are Caliber 0. VehicleItemModel
  `sleeperCab` and `trailers` {first, second, third} are the owner's choices; `equipped` holds `optionedColumns`'
  text columns, which `deriveVehicleStats(system, upgrades, columns)` reads in place of the printed ones, so the
  form's own fields still hold the cab's. `optionUpgrades` goes to the loadout as a charge on the vehicle. The owned
  vehicle sheet has the tick and a select for each trailer the entry may tow; the agent sheet's vehicle box shows
  `equipped`.
- Lifestyle (p218): `personalVehicles` returns a Caliber for each vehicle, and the loadout fits the vehicles into
  them with `fitPossessions`. The loadout's `vehicles.room` is the best Caliber one more vehicle could have, which
  the builder's gear step (`gearPickState`) offers vehicles by; the Level 5 Agents test macro takes one vehicle for
  each of `vehicles.calibers`. The agent's `wealth.homes` {first, second, third} hold the lower Lifestyles chosen;
  derived `homesTaken`, `homeOptions` and `vehicleCalibers`. `homeChoices` reads only the slots the Lifestyle has a
  choice for, so homes chosen at another Lifestyle count for nothing where the sheet shows no select to clear them.
  The Wealth panel's facts (lifestyle-facts.hbs) show them, with the selects in edit mode; a select also lists a
  stored home that's no longer on offer, so the warning's home can be seen and changed.
- Common Items (p214): `COMMON_ITEMS` and `commonItemEntry` (scripts/parse/gear.js) make five Caliber 0 gear entries
  in a "Common Items" folder, their text in packs/text/common-items.json and their rules written by hand. The new
  check effect `ignoredVisualIncrements` (binoculars) goes from `baseCheckChoices` through `conditionChoices` and
  `senseModifier` to `senseCheck`; its rule asks only on a check with the Vision tag (`when.tags`). An agent still
  lists the item among their Common Items; the entry only brings the rules.
- Lodging and Detention (p285, p288): both are SUPPORT_KINDS, read from the name, with their lines and buttons in
  `supportPlay` (actions/resource-picks.js). `detain` keeps {name, lifestyle, days, since} in the item's `detained`
  flag and `detainee` counts the days left from the world time. The dialog starts from `lifestyleOf` the user's
  target: an agent's Lifestyle with their origin's bonus, an NPC's Wealth grade. `putUpCover` offers the team's cover
  identities the user owns, and keeps the one chosen in the `lodgingCover` flag, which `lodgingCover(item)` reads only while that identity is still held,
  intact and not blown (p288); `checkLodgingName` (GC) rolls Investigation/Research at DC 20 with
  `extraTags: ["BRB"]` for the GC's controlled or targeted character, or posts that the name holds.
- tests/legal/no-book-leaks.test.js reads git's own copy of a tracked file that's been deleted from the working
  tree, since the removed tractor-trailer entries stay tracked until the deletion is committed.

**Readings of the book to know about (M120):**
- An item only Reputation or Net Worth buys has no Caliber of its own, so p223's "up to the mission's current
  Caliber" isn't applied to it; its cost and the GC's denial are what hold it.
- Table 4.1's note bars "identical options". A vehicle option is its Caliber, so Lifestyle 5 gives a Caliber II and a
  Caliber I vehicle (not two of Caliber II), and Lifestyle 10 a IV, a III and a II. A home option is a lower
  Lifestyle's home, so no Lifestyle's home is taken twice.
- Table 4.19's option rows print the rig's statistics with that option; their Range/Fuel cells ("–10", "–15", "–20",
  "–25") are read as cuts to the cab's 20 hours, which add up and leave 1 hour at least.
- The cab's 2 upgrades pay for the sleeper cab and the trailers; more options than that are paid like any upgrade
  past an item's own.

**Left to the GC (M120):** Table 4.5's delivery of a battleship, and whether a Faction would part with one; the
trailers' own statistics and cargo (the entries are in the Trailers folder); what a Common Item counts against (its
name is still listed on the sheet); any light a flashlight throws on the map (its attack came in M145);
who looks into a lodging's booking and when; whether a prisoner is a "known criminal or enemy", and their release.

**Vehicles (M121).** The pure parts are `cargoPounds`, `cargoOnRecord`, `fittedToVehicle`, `vehicleSeats`,
`cargoCapacity`, `cargoFits`, `cargoLoad`, `headCount`, `fuelledSeconds`, `WIND_BANDS`, `windGrade` and `windPower`
(rules/vehicles.js); `blastOccupants`, `canApplyVehicleDamage`'s
`cargoItems` and `planVehicleDamage`'s `blastFeet` and `aboard` (rules/vehicle-damage.js); `SCARRED_AT` and
`scarredQualities` (rules/weapons.js); `vehicleSensors`, `sensorSweep`, `SENSOR_SWEEP_TAGS`, `travelHours`,
`uncomfortableSubdual` and `travelComfort` (rules/vehicle-qualities.js); `chaseMultitask` and `PILOT_MULTITASK_FLAG`
(rules/weapon-handling.js); `certainTime` (rules/action-time.js); and `repairable`'s `scarred` (rules/repair.js). No
pack entry changed: a sensor's Power Ratings were already in each vehicle's quality text.
- The vehicle actor stores `seatsRemoved`, `cargoSeats`, `criticalsTaken`, `wind` {speed, heading} and
  `travelSeconds`, and derives `cargoListed` (`cargoOnRecord`: pounds, null when the column isn't a weight, or when
  neither it nor the Occupancy is typed in), `seats`, `lostQualities` and `windPower`. The weapon item stores
  `criticalsTaken` and derives `lostQualities`. An identical replacement (Spare Keys; rules/wheels.js
  `replacementData`) starts with `criticalsTaken` and `travelSeconds` at 0, and with what's fitted to it only, whole:
  the lost one's cargo isn't part of the vehicle.
- Seats (p227): `boardVehicle` asks `seatFor` first. It counts `headsAboard` (a crowd NPC's `crowd` heads, a drone's
  operator none) against `seats.total`; past it a player is refused and the GC is asked (`gcAllows`, also used for
  cargo). Every route in goes through `boardVehicle`: the sheet's drop, a skeleton crew sent for (companions.js) and
  the gear sheet's Board (resource-picks.js). The crew card on the map counts heads the same way.
- Cargo (p226–227): an item on a vehicle actor is either fitted (the pure `fittedToVehicle`: a Mechanism
  or a vehicle upgrade, as `vehicleUpgradesIn` reads them) or cargo, so no flag marks it.
  `VehicleSheet._onDropItem` fits the first and hands
  any other gear to `stowCargo`, which refuses an item of the vehicle's Size or bigger and a load past
  `cargoCapacity`, copies the item onto the vehicle with its ties to its owner's other items cleared, and unticks
  Carried on the owner's own entry. `cargoOf` gives the items, their load, the capacity and the misfits to the
  sheets' Cargo box. The free-text `cargoAboard` stays, for cargo that isn't an item.
- Damage results (p292–293): `vehicleNow` counts `cargoItems` and, as `gear`, the fittings not yet destroyed plus 1
  for a weapons quality. `passOnToItems` draws a random piece for each time the result is suffered and rolls its
  Damage save (`itemSaveBonus` with the hit's armor-piercing, `itemFailedSaves` with its blast); the card's state
  keeps `itemHits`, which `takeBack` gives back on a reroll or Baby It. Before M121 the gear count read item types
  nothing could put on a vehicle, so a W/G result was always rolled again.
- A blast's occupants (p292): the area card's hit carries `blastFeet` (its increment in squares × 5), which
  `vehicleCritical` keeps on the card. `occupantsHit` then picks 1 + `blastOccupants` of those inside for each time,
  no one twice a time, and each victim gets one damage card with a hit for each time they were found. Nobody on
  record aboard still gets the unnamed cards. `placeFromDamage` passes the attack's critical dice and target to
  `placeArea`, and `applyArea` gives them to that target's hit, so a blast weapon's critical hit doubles a vehicle's
  or other item's failed saves and rolls Table 4.72, and goes with a character's blast damage as p334's example has it
  (M150).
- Lost qualities (p296, p304): `damageItem` (actions/damage.js) adds 1 to a vehicle's `criticalsTaken` for a hit with
  critical dice, and `damageAimedItem` (actions/item-defense.js) to a weapon's. Both data models pass their upgraded
  quality list through `scarredQualities`, so every reader of `qualityList` loses the rule (`aboardRules`' hot and
  luxury, `gear-rules.js`'s ornamented). `repairVehicle`, behind the vehicle sheet's Repair, and `applyRepair` set it
  back to 0; `repairSituation` offers a weapon that lost a quality, and the gear sheet's Repair section says which.
- Sensor sweeps (p278, p293, p296; actions/vehicle-sensors.js): the vehicle sheets' Sensor sweep asks the sensor, the
  target among `sweepTargets` (the user's target first), the miles (blank: as the map measures it) and Table
  4.65's interference. `sweepTargets` is every vehicle in play for the GC; for a player, those they have Limited
  permission on or better and those with a token on the viewed scene that isn't hidden, since the list names them.
  Its last entry, "Something not listed", takes the signature DC typed beside it. `sensorSweep` runs `signalReception` at a 10-mile increment with the jammers along the line
  (`jammersOnPath`, and `vehicleJammers`, now exported from drone-links.js). Clear, `rollSearch` rolls an untyped
  Electronics (Int) check at `signatureOf`'s DC with `tags: SENSOR_SWEEP_TAGS` and Search's synergy as a situation
  part. Degraded, the first check carries `apply: {kind: "sensorReturn"}`, whose Apply rolls the search on a
  success. Chapter 2's checks table holds only p108–171's checks, so the sweep is no row of it.
- Comfort (p294, p296; actions/vehicle-travel.js): `travelInComfort` is a clock listener, added before the fuel's so
  that it reads the fuel each vehicle had as the clock moved. For each moving uncomfortable or comfortable vehicle
  not counting rounds it adds the time its fuel lasted (`fuelledSeconds`; all of it for one that lists no fuel, none
  for a dry tank) to `travelSeconds` and applies
  `travelComfort`'s toll to `ridersOf`: subdual by `applyDamage` (no DR), or `restAboard`'s vitality from
  `restHealing`. `VehicleModel._preUpdate` clears `travelSeconds` when `moving` goes false. The sheet's Travel moves
  the clock, so it needs no code of its own.
- Wind (p297): the vehicle model sets a WND vehicle's Acceleration from `windPower` before its harm, and
  `currentMph` from the wind's speed for its heading, capped by the top MPH its harm leaves and by any speed it has
  only got up to. `accelerateVehicle`, `travelVehicle` and `runTravel` read `windPower` for the limit, and refuse a
  becalmed vehicle or one heading into a tornado. `sceneWindOf` names the scene's wind grade beside the fields.
- Multi-tasking (p299, p367, p100): `chasePilotOf` (conflict/chases.js) finds the vehicle an actor drives in an
  active chase. `sureAttackTime` (attack/options.js) is the attack's time after the `actionTime` rules that
  certainly apply, and `pilotMultitask` the penalties when a vehicle weapon still costs a full action.
  `withMultitask` folds them into the attack's `rollRules` for both `rollAttack` and the targeting estimate, as a
  feat's would be: the synergy penalty among the modifiers, the error range, and the threat's price as a `critCost`.
  `rollAttack` notes it on the card, charges the pilot's one half action, and marks the round: the combatant's in a
  combat (`recordAttack`'s `multitasked`), or the pilot's with the chase's own round (`markPilotMultitask`) in a
  chase run without one. `pilotRound` (vehicles.js) says which, for the mark and for its reading.
  `pilotMultitasks`, a situation on the four vehicle Maneuver checks, returns `multitasking: true` for that round,
  which `mergeSituations` carries to the check's choices as the dialog's Multi-tasking would.

**Readings of the book to know about (M121):** see `docs/rules/gear.md` ("Vehicles: seats, cargo, sensors and the
wind"). The ones that change numbers: those aboard fill crew positions first; Sizes compare in Table 4.8's order; a
blast's extra occupants are capped at half those aboard, rounded down; a sailing vehicle never passes its top MPH; and
a degraded sensor signal takes two checks.

**Left to the GC (M121):** cargo and seats in an agent's own vehicle pick; a Repair check aimed at a vehicle on the
map; the Damage save of typed cargo and of a weapons quality's weapons; a
submarine's dive and structures' signatures; the multi-role fighter's unprinted sensor ratings; a rest taken with
the clock moved on aboard a comfortable vehicle; a pilot's Maneuver check rolled before the shot, and all of them in a
chase with no combat; each occupant's own first hour in an uncomfortable vehicle; and what becomes of the owner's own
entry of a stowed item, which stays on their sheet uncarried while the vehicle holds a copy.

**Style, Chance, Covert and Gear (M17).** What these trees added:
- Derived `sneakAttack` (the agent's and NPC's sneak attack dice from feats), which the attack dialog starts from
  against a flanked, flat-footed, helpless or vulnerable target, and which meets a "Sneak attack N" prerequisite
  (short of N it stays unknown, since class abilities may make up the rest); `sneakPerDie` adds to each die.
- Action dice: `actionDieStep` steps the agent's die as a campaign quality does; `explodeWide` makes it explode on
  its two highest faces (`x>=` in `actionDiceFormula`, mode "wide"), unless the campaign stops explosions;
  `refundOnOne` gives back a lone boosting die that shows a 1 on a skill check or save (`boost`); `doubleBoost`
  rolls each boosting die twice on a check.
- `prereqBoost` ({tree, value}) reads a tree's prerequisites with that much more base attack bonus and career
  level (`featChecks`); M66 added `on` for one of them alone.
- Formula context: `@appearance` (the Lifestyle appearance modifier) and `@actionDice` (the dice held).
- A reaction may fire on a hit by `by` or less (`hitBy`); with `attack: false` it only spent its use and posted, until
  M110 gave each such reaction a field to act on.
- A roll spends a use pool once however many of its rules apply (All or Nothing's threat and error).

**Advanced Skill, Tradecraft, Chase and Terrain (M18).** Every feat is now written; the pack tests check all
314 (each needs a grant or rule, and the text cross-checks apply to all). What these trees added:
- The skill masteries, False Start's line and Talented take a Basic Skill feat as their option; the entries are
  generated per Basic Skill feat with grants or rules on its 2 skills (insight, threat, class skill, result cap,
  error range).
- `naturalFloor`: a natural roll below it counts as it, never an error and never a threat (`resolveCheck`).
- `ranks` reads the ranks the character holds in the check's skill.
- Conflicts (`module/actions/conflict.js`), each for the conflict types and role its `when` names: `leadShift`
  moves `suggestedLead`; `anyStrategy` opens every Strategy (`sideStrategies`); `strategyRatings` raises a side's
  Acceleration and Turning for Strategy requirements (`sideFacts`).
- Derived `coldResistance`, `heatResistance` and `fallingResistance` join the resistances.
- `terrain`, `light` and `odds` read the map where the GC lets them (`mapContext`), and ask otherwise.

**Base class abilities (M19).** The 12 base classes' abilities are written as data, and every expert class's
Bonus Feat. The code tables are gone:
- `bonusFeats` and `temporaryFeats` ("@gained": once per table entry) feed the feat allowance through
  `classFeatCounts`, worked out from the sources before the allowance needs them; `doubledDice` ({attack},
  {attributes}, {checks}) feeds `doubledDiceOf`, which gives `doublesDice` the shape it always read.
  `tests/rules/class-abilities.test.js` checks that the data counts what the tables counted. A Bonus Feat's
  `trees` limit its feats (M66).
- A class's core ability counts only from the first base and the first expert class taken (`ruleSources`
  leaves the others' out).
- An ability's rule or grant may start at a later stage (`minStage`, Uncanny Dodge III) or class level
  (`minLevel`, Manual Adjustment's Electronics at 11).
- Picks: an ability with options asks for one each time it's gained, or with `slots: "cell"` as many as its
  latest table entry's parentheses say (Versatility (4 skills)). `@optionCount.<option>` counts the picks of an
  option, for abilities that choose anew each time (Fight On's feat or 2 proficiencies, Crash Course, Networks).
- `autoSucceed` ("@classLevel", summed across classes): a failed check without an error succeeds when its DC is
  at most the sum + 20 (`cardOutcome`'s `rescued`).
- `evasion` ("@numeral"): an explosion's damage is nothing on a successful Reflex save, half on a failed one at
  the second stage, unless flat-footed (`applyArea`).
- `autoNatural20` and `attackNatural20`: a box with its use, which makes the d20 a natural 20.

**Expert class abilities and NPCs (M20).** The 18 expert classes' abilities are written too, so every class
ability carries data and the pack tests check them all. What M20 added:
- Feats an ability hands out at its levels are `feat` grants with `minLevel` (Glib Explanation's skill masteries,
  Secret Weapon's gear feats, Expert Sharpshooter); like a Specialty's, they add to the allowance and waive
  prerequisites.
- `doubledDice` may name damage kinds (Ferocious: unarmed and improvised) or `firstRound` (Shoot First: every
  roll in a combat's surprise or first round, `firstRound()`). A damage card's boosts now double by the attacker's
  own damage rule, not because the attack check's did.
- NPCs: the class ability quality (p448) names an ability; `module/actions/class-abilities.js` reads every
  class's written abilities from the compendium when the world is ready, and `npcAbilities` turns the qualities
  into rule sources at the stage they name, with the NPC's Threat Level as the class level. NPCs prepared
  before the compendium was read are worked out again.

## Gear rules as data (M28)

**What an entry holds.** Every gear item (`GearItemModel`) carries `rules`, in the feats' vocabulary, and a
`rulesVersion`. The packs write them only for entries that do something the columns don't; the parse keeps them
(`GEAR_RULE_FIELDS`, `scripts/parse.js`), and `syncRules` brings owned copies up to the compendium's, as it does
feats'.

**Rule sources** (`module/rules/gear-rules.js`, pure):
- `gearEntryOf` reads an owned item; `heldGear` turns the gear in use into rule sources (`gear:<id>`) beside the
  feats in `deriveAgent` and `deriveNpc`. In use (`gearInUse`): carried, worn (armor and Table 4.14's helmets and
  shields), or installed in an item in use; never broken or destroyed (p226). An upgrade does nothing until it's
  installed.
- `when: {item: true}` is bound to the weapon: the item's own id, or the weapon an upgrade is installed in. The
  `item` condition reads the attack's weapon (`weaponDescriptor` now carries the owned weapon's id). `@caliber`
  is that weapon's Caliber (Deadly Precision's uses, Prongs, Razor Sharp).
- `qualityRules` makes rules of the weapon qualities that change rolls (p303–304):
  - discreet and bulky on Stash Item;
  - guard on Defense against melee, with the 2 best counting;
  - tripping on Trip, and hook on Disarm;
  - ornamented on Impress;
  - an extended collapsible stock's Recoil, asked;
  - reminders for sure grip and an integral suppressor (composite's became the metal detector's check in M146, and
    safe action took the chamber explosion off the weapon's critical misses in M151).
- New conditions: `item`, `ammo` (the round's kind), `within` (feet) and `increments` (range increments), which the
  attack and its estimate put in their context from the round's range.

**Upgrades change their weapon** (`upgradedWeapon`, Table 4.60, p317–321). Rules in the "item" scope aren't the
character's. `WeaponModel.prepareDerivedData` reads its installed upgrades (`installedUpgrades`) and its own rules,
and derives from the printed columns:
- `qualityList`: the printed qualities, with these changes:
  - qualities gained (an opposite cancels both) and lost;
  - keen, hook (at most +4) and inaccurate stepped;
  - Precision Upgrade, Reworked Action and Rugged applied for each one installed.
- `recoilValue`.
- `errorRange` (at least 1).
- `rangeIncrement`, which `weaponRange` and areas read.
- `sizeCategory`.
- `fireModes`: added unless fixed; a gatling's are Full Auto only.
- `locations`: extra rail and optics, with at most 3 rail and underbarrel locations.
- `speedloader`.
- `save`: rugged and fragile change it (`qualitySaveBonus`).
The printed `qualities` stay; the sheet shows "With its upgrades" when they differ. Weight changes (heavy barrel,
synthetic stock, sawed-off) aren't applied: a derived weight would compound on each preparation.

**In attacks:**
- `recoilCut` takes Recoil off.
- A telescopic sight's `ignoredIncrements` take those increments off an aimed shot's range penalty
  (`scopedPenalty`).
- A duckbill's `noDodge` takes away the target's dodge bonus.
- Imprecise drops feats' `coverStep` and their into- and out-of-melee waivers.
- Overheat keeps `heat` on the weapon (`heatAfter`): Full Auto in rounds running adds 1 error range per round
  beyond the first (at most 1–10). The weapon cools after 100 rounds unused in the combat, or a new scene
  (`cooled`).
- Attack-scoped notes, the feats' among them, go on the attack card.
- Reload takes its half action, or slow loading's count, in combat. A one-shot weapon can't be reloaded, and a
  speedloader fills a revolver.
- Fragile costs the weapon's Damage saves 2.

**Vehicle qualities** (`module/rules/vehicle-qualities.js`, `module/actions/vehicle-qualities.js`, p294–297):
- **Chaff and flares:** a button on the vehicle sheet, a half action of the driver's, stamps
  `countermeasures` with the round. Until the round ends, thermal- and radar-guided missiles at the vehicle take
  2 more error range.
- **Reactive armor:** takes 2d10 DR/— off each hit from a tactical weapon's HE or HEAT warhead (`warheadHit`,
  the damage card's `warhead`).
- **Flammable:** doubles fire damage, and the save against it takes −5.
- **Capital scale:** no critical hits from unarmed attacks, melee weapons or firearms.
- **Drone:** −4 to its weapons' attacks (a weapon installed in a vehicle item).
- **Point defense:** a reminder on a guided missile's card.
- **The people aboard:** `actorRules` adds the vehicle's `aboardRules`:
  - the driver gets camouflage's +2 (asked);
  - anyone aboard gets the ejection seat's +6 Reflex (asked), hot's Impress bonus (asked) and luxury's +2 Impress.
  This system can't tell crew from passengers, so the crew's qualities are offered to everyone aboard, and the
  dialog's box lets a passenger leave them off.

**What the packs hold.** Every weapon upgrade of Table 4.60 has rules; the pack test checks it (hot-load and
subsonic rounds are the ammunition's, Table 4.81). The weapons, gear, gadgets, armor and armor-upgrade entries
with effects beyond their columns have them too: gear bonuses on the checks they name (asked when the
circumstance can't be read), result caps of computers and recording gear, a gas mask's Fortitude bonus, a
damage reduction mechanism's DR, and notes for the rest. `tests/rules/gear/` spot-checks each pack.

**Still left to the GC:**
- Whether an activated mechanism is on. Its battery keeps an on/off state since M33, but its rules apply either way
  until the power runs dry.
- A choice made when an item is requested: a program, a damage type, the skill a boost is for. Those are asked
  on each roll.
- Changes to an opponent's DC, and sense ranges.
- Who a medical shot was given to.
- A dossier's conflict role.

## Explosives, Disarm and drawn weapons (M29)

**Weapons in hand** (`module/rules/readiness.js` pure, `module/actions/readiness.js`, p349, p354, p358):
- A weapon's `system.ready` is `stowed`, `drawn` or `dropped`. Only weapons held in the hands count
  (`heldInHand`): not explosives, vehicle weapons, natural attacks or installed weapons.
- Drawing, holstering and picking up are the Draw/Holster/Pick Up action. In a started fight it's a half action, or
  free once a round when the combatant has moved this round (Incidental, the combatant's `incidental` flag, reset as
  the round ends). Dropping is a free action. A dropped weapon isn't carried, so it weighs nothing.
- Hands hold two weapons. A 2-handed weapon takes both only below Medium Size (`handsFilled`). Held beside another
  weapon, a 2-handed one is used one-handed: the attack dialog ticks One hand (−4) to start with.
- Attacking with a weapon not drawn draws it first, charging its action (`readyForAttack`). Full hands stop the
  attack with a warning.
- The sheets' attack buttons (`templates/actor/attack-button.hbs`, `weaponRow`) carry a draw/holster/pick-up
  button and, while drawn, a drop button (`templates/actor/ready-buttons.hbs`, `readyControl`). The Classic
  sheet's Primary and Secondary Weapon boxes leave them out; its Mission Gear and Possessions lines carry them
  instead, which between them list every weapon an agent owns by its pick source.
- Only ready weapons count for feats' `armed` condition (`armedWith`). Guard, tripping, hook and sure grip need the
  weapon drawn ("holds this weapon ready", p303–304). Hook adds to both sides of a Disarm, and sure grip to resisting
  one (`disarmResist`).
- A grapple's Disarm benefit drops a drawn weapon; its Draw benefit drops what the winner holds and draws a stowed
  1-handed weapon (p359).
- **Improvised weapons** (Table 5.12, `IMPROVISED_WEAPONS`): the sheet header's Find an improvised weapon spends 1
  action die and rolls a Gear check. The player picks a weapon from the result's line or a lower one, and a copy of
  it lies dropped within 4 squares, flagged `improvised`. Attacks with it start with Improvised ticked, and an
  error destroys it.

**Disarm** (`module/rules/disarm.js` pure, `module/actions/disarm.js`, p358):
- Choosing Disarm in the attack dialog checks the target holds a weapon (an unarmed character can't be disarmed)
  and is in Reach, or in CQB Range with a ranged weapon. It then posts a `disarm` contest card, and the attack card
  that follows is the acting side's check.
- Each side's check is a Standard Attack (`rollAttack`'s `opposed` option): no target or Defense, and no damage. The
  acting side carries Disarm's +2 error range and its 1 shot. The opponent's check is `disarmResist` to feats, uses
  no shots, and takes no action. Contest kinds may now roll their own way (`ContestKind.roll`) and label a side's
  check (`check().label`). The card passes each side's threat and error to `resolve`.
- `disarmModifiers`: +4 for two hands, and +4 per Size category the weapon is bigger, with an unarmed side's
  "weapon" 2 Sizes smaller. None of this applies with a ranged weapon.
- `disarmOutcome` and the resolve:
  - the opponent's weapon is dropped;
  - a threat (or the loser's error) rolls 1d4+1 squares and a direction for the winner's choice;
  - a critical moves the weapon to the acting character, drawn, if they have a hand free;
  - a loss leaves the acting character flat-footed, and the card says when the opponent gets a free Disarm or a
    final attack.
- A trained animal's disarm command is now this action (`command: "disarm"`).

**Explosives** (`module/rules/explosives.js` pure, `module/actions/explosives.js`, p314–315):
- An explosive's form is `charge` (a charge or mine, used as is), `raw` or `bomb`: the weapon's `explosive` field
  if set, else its name (`explosiveForm`, derived as `explosiveForm`).
- **Setting.** An explosive's attack button sets it (`setCharge`); a raw explosive's builds a bomb instead. The user
  places it on the map, and the setting check is an attack with `rollAttack`'s `charge` option:
  - no target, no DC, no shots, and a whole round in a fight;
  - −4 gear without a demolitions kit (`hasDemolitionsKit`);
  - the dialog asks what sets it off (`triggersOf`: a charge's own detonator, or a bomb's installed detonators,
    each with a cap of its kind), a timer's rounds, and a directional mine's facing.
- **The charge card** (`templates/chat/charge-card.hbs`, flag `charge`) goes to the GC and the setter until the GC
  shows it to everyone. It holds where the charge is, its Region (GC-only), its trigger and timer, its damage and its
  status: `armed`, `triggered`, `disarmed` or `detonated`.
  - The setting card names it (`check.charge`), so `watchLinkedChecks` redraws it as the setting check changes: the
    disarm DC (result + 4) and the time (`settingTime`).
  - A critical miss triggers it at the setter.
- **Detonating** rolls the damage and places the blast (`placeArea`) where it was set, or on the carrier or setter.
  A directional mine's blast is a cone from where it stands (`placeArea`'s new `origin`). The GC may always
  detonate; the setter may with a remote trigger, or once it's triggered.
- **Disarming** (`disarmCharge`): the setter needs no check. Anyone else rolls Security/Disable at the DC, linked to
  the card (`check.charge.kind: "disarm"`). A success disarms it; a critical failure (the setter's activated error)
  triggers it.
- **Triggers.** A timer triggers when its combat reaches the round (`updateCombat`). A contact charge triggers when
  a token other than the setter's moves through its Region (`moveToken`, `pathSteps` from suppression), so the GC can
  redraw the Region along a tripwire's run. Removal is the GC's call. A triggered charge whispers the GC, who
  detonates it from its card.
- **Bombs** (`buildBomb`, `makeBomb`): the builder picks units and uninstalled detonators and caps (each detonator
  needs a cap of its kind). `postTaskCard` (players may post a bomb's) runs the Science/Chemistry Complex Task:
  `bombBuild`'s DC and Challenges, and its error range on every Challenge. Once complete, the active GC's client
  makes the bomb: `bombDamage` and `bombBlastFeet` grow its columns, and the parts are installed in it.
- **Carried caps and susceptible explosives** (`onHitLanded`, a new listener in `applyDamage`). After each hit,
  every blasting cap a character carries saves as an explosive (+2) when `capExposure` says it must. So does every
  explosive whose SUS types the hit has. One that fails posts a triggered charge card on the carrier. A susceptible
  explosive's carrier gets no Reflex save against it (`placeArea`'s `noReflex`).
- The explosive pack entries' M28 reminder rules for setting, disarming and building are gone (rulesVersion 2).

**Readings:** see `docs/rules/gear.md` ("Explosives") and `docs/rules/combat.md` ("Actions").

**Still left to the GC:** where a dropped weapon lies; units of raw explosive used up by a build; a pressure
plate's weight threshold; a fuse's length in seconds; and whether a location is barren for improvised weapons.

## Vehicles outside chases (M30)

**Rules** (`module/rules/vehicles.js`, pure, p291–295, p336–337, p367):
- `movementOf` sorts the categories into ground, air and water. `entryFeet` is the movement getting in or out
  costs. `maneuverCheck` is the driver's Maneuver check by Table 4.71, with Tactics for crew and capital scale.
- `currentSpeed` reads a moving vehicle with no speed recorded as cruising, never past its top. `accelerate` is
  Table 4.74: a share of top MPH by Acceleration Rating, a bigger one from a standstill, the team's Rating − 2 for a
  drawn vehicle.
- `lossOfControl(before, after, air)` compares two snapshots. Destroyed or rotors shattered while moving: a crash.
  Broken, or for an air vehicle immobilized or out of fuel: a Maneuver check at `lossOfControlDc` (20, or 35 above
  cruising).
- `crashDamage` is Table 5.6 for the vehicle's own Size at its speed. `crashOccupantDamage` is the occupant's share:
  none on a save, half on a failure, with Bail Out! and advanced passenger protection taken off. `collision` gives
  each side the other's row; something immovable hits back at the mover's Size.
- `signatureDefense` is Table 4.75: the listed HOB/LOB signature Size (`listedSignatures`) or the actual one, −5
  above cruising, and the Maneuvering Room. `guidanceFinds` rules out radar against ground vehicles and sonar out of
  the water.
- `vehicleHazards` is Table 4.76. Its cells are written as printed (`hazardCell`: "**", "D" for ††, "S" for ∆). A
  ground vehicle reads its column by ORD and TRK, ENV drops the row it names, and rain and wind ease above Large.
  It returns the modifier, a third of a penalty as error range (ground and air), and the impassable, damaging and
  slowing marks. `maneuverRules` turns it, Lift damage and a drone's +1 into rules for the driver's Maneuver checks.
- `chaseRangeFeet` adds the target's Smash to the Lead. `SMASH_DEFENSE` is the Prey's +4.

**The vehicle** (`module/data-models/vehicle.js`): `speed` (MPH, null for cruising) and `fuelUsed` (minutes) are
stored. `harmedVehicle` now takes the burned minutes, so `fuelHours` may be a fraction; a fuel hit takes a whole
hour, and an explosion multiplies by whole hours (at least 1). `currentMph`, the speed it's going, is derived;
`mph` stays the typed cruise/top column.

**In play** (`module/actions/vehicles.js`):
- **Losing control.** `preUpdateActor` snapshots a vehicle into the update's options. `updateActor`, on the client
  that made the update, calls `lossOfControl`. A crash posts at once; otherwise a `lossOfControl` card asks the
  driver for the Maneuver check, linked back to the card (`check.lossOfControl`). The GC's Settle stops the vehicle
  on a success and crashes it on anything else, and with no driver it simply crashes.
- **Crashes** (`crashVehicle`) stop the vehicle first, so its damage can't start another crash. The crash then
  rolls its collision damage, applies it to the vehicle, and posts a `crash` card. Each occupant's owner rolls the
  Reflex save from the card. `rollSave` now takes `cardExtra`, which links the save back to the card. The save's
  `crash` consequence deals the failure's damage, reading `featEffects.bailOut` (a new actor effect, on the Bail
  Out! feat, rulesVersion 3). Someone on foot who crashes gets a 1d4 damage card (`crashOnFoot`).
- **Getting in and out** (`boardVehicle`, `leaveVehicle`): dropping an actor on the sheet, or the Get out button,
  charges a half action and the feet to `travelled` in a started fight. **Bail out** is a DC 15 Reflex save whose
  `bailOut` consequence (`onSuccess`) takes them off the vehicle on a success.
- **Speed and fuel.** The sheet speeds up (`accelerateVehicle`, to the top MPH where it stands), stops and refuels.
  `vehicleRound`, from `Combat._onStartRound`, burns a minute (`burnFuel`) for each moving vehicle on the combat's
  scene and each vehicle in a chase run alongside it (`chaseVehicles`). A moving vehicle over †† ground faster than
  half its cruising MPH takes a Table 4.72 result (`vehicleCritical`, 1 failure, no damage). A chase on its own burns
  fuel at `nextRound`.
- **Collisions** (`collideVehicle`): the sheet's Collide asks the relative MPH and posts damage cards for each
  targeted token and for the vehicle.
- **Hazards** (`hazardsOf`, in `vehicle-qualities.js`): `vehicleHazardsAt` (map-reading) reads the terrain where the
  token stands, a `vehicleGround` flag (Regions, then the scene) and the scene's `weather.<group>` flags, added to
  the scene and Region config sheets. `aboardVehicleRules` adds `maneuverRules` for the driver, and `speedsOf` cuts
  the MPH a ∆ hazard slows.
- **Signature** (`signatureOf`): the attack's DC for a self-guided weapon at a vehicle (`guidedSignature`, with a
  chase's room), in the attack and the targeting estimate. `guidedBlind` warns, and flags the estimate, when the
  guidance can't find the vehicle at all.
- **Chases** (`module/actions/conflict.js`): `chaseRange(attacker, target)`, read through `targetSituation`, sets the attack's and the
  targeting estimate's distance between opposite sides, with the target's Smash added and a hint. Spending Smash as the Prey gives the side's
  vehicle (or its roller on foot) the `smashDefense` status (+4; vehicle Defense now adds its statuses' Defense).
  `expireSmashDefense` removes it as the holder's or driver's next count starts, and a chase on its own removes it at
  `nextRound`. A failed Crisis check crashes the side's vehicle at the chase's speed, or only the participant on foot
  who failed it (`crashSide`'s `only`, M123). Capital scale vehicles maneuver with Tactics in chases too.

**Readings:** see `docs/rules/gear.md` ("Vehicles outside chases").

**Still left to the GC:** a ground vehicle out of fuel (the card says so), jumping from a moving vehicle, what a
bail-out lands on, and a submarine's dive hiding its radar and thermal signature. Searching for a vehicle with
sensors came in M121 (the sheet's Sensor sweep).

## Feats that lapse, and the skill table's unused fields (M31)

**Lapsed feats and classes** (`module/rules/agent.js`, p67, p173):
- `deriveAgent` works the agent out, then again without each feat whose prerequisites aren't met (and not waived)
  and each expert class the agent is in whose requirements aren't. Repeat until nothing more lapses. The sets only
  grow, so it ends. Usually there's one pass.
- A lapsed feat brings no grants or rules (`ruleSources`'s `idle`). It still counts as held for other feats'
  prerequisites, since the agent keeps it.
- A lapsed class keeps its table's numbers, but its abilities bring nothing. The feats it gave still count toward the
  allowance (`fromClasses` from the sources without the class lapse).
- The result carries `lapsed: {feats, classes}` (ids), `featChecks[id].lapsed`, `.duplicate` and `.restrictedBy`, and
  `classes[].lapsed`. Rolls' feat lists (`workingFeatNames`) and a conflict's abilities leave them out.
- **How a feat is held** (`FeatModel.held`, `FEAT_HOLDS`):
  - Permanent, the default.
  - Temporary: meets only other temporary feats' prerequisites. A temporary feat the agent already holds otherwise
    is a `duplicate` and adds nothing.
  - Virtual: meets prerequisites, but `restrictedBy` names the virtual feats a feat's check rests on, since their
    restriction passes on (`featsReferenced`).
  - Neither temporary nor virtual feats meet an expert class's requirements, and neither counts against the feat
    choices.

**The skill checks table's fields** (`module/rules/check-fields.js`, pure, p103–104; `module/actions/check-fields.js`):
- *Retries:*
  - A check card records `sceneCount`, the scene's number. `attemptsAt` reads this scene's cards for the same actor,
    check and target back through `failedAttempts`.
  - The roll dialog's retry box is ticked when the last failure was this check against this target. The player
    unticks it for a different task.
  - `retryCheck` refuses a check that can't be retried, or one with `noRetryAfterCriticalFailure` after a critical
    failure. It adds 2 error range a failed try for `errorGrows`, unless the situation counts retries itself
    (`retryHandled`: the social checks' records, Therapy's). It flags "gc", "special" and `payAgain` for the card.
- *Bribe instead (BRB):* the dialog offers a Bribe check with Bureaucracy or Streetwise. The roll goes to that
  skill's Bribe check with `insteadOf`, whose DC fills the Bribe prompt's original DC.
- *Cross-Check (XCK):* the dialog's Cross-Check box makes such a check active (the mode select alone leaves it
  secret), and `checkTime`'s `factor` triples its time.
- *Project Investment (PJI):* `projectInvestment` is Table 2.8 by DC (the row below between rows), with Size's
  multiplier on the DC, time and money for a Large or bigger item (the dialog's Size choice). The card's line gives
  the time and money, per Challenge for a Complex Task.
- *Crowds (CWD):* a check without the tag aimed at a crowd says it reaches one person, not the crowd.

**Still left to the GC:** Knowledge checks' retry limits,
spending the investment's money, and the restriction a virtual feat passes on.

## Mission tools for the GC (M32)

**Rules** (pure, in `module/rules/`):
- `events.js`: the GC events (p401–406) with their pages, dice and whether they have triggers; `eventCost` (1 die
  off for a trigger, never below 0, free when another rule prompts it); Table 7.2 (`HAZARDS`, `hazardContagions`
  picking Table 4.70's contagions by level); Table 7.3 (`NATURES_FURY`: duration, save, damage, condition and the
  halfway worsening, `furyOutcome`, `furyWorsens`); each event's numbers (bystanders, assassin, `eventTask` for
  Mistaken Identity and Undesired Attention, responsibility, rival, `shoddyItem`, `surprise`, `thief`,
  `reviewCaliber`/`reviewAccomplishment`/`reviewProgress`, `wantedWave`, `springPrice`, `wantedIncident`); and the
  triggers the system can see (`ERROR_TRIGGERS`, `EXPOSURE_TRIGGERS`, `exposureTotal`).
- `security.js`: Table 7.9 in full (`SECURITY_DEVICES`): each lock's Damage save, Open DC, opening checks and
  whether breaking it opens it (†); each sensor's target area, Awareness and how it trips (∆∆, ΩΩ, opposed); each
  trap's area, attack or save, damage, shots (§), delay (∞), range-increment threat (∞∞), cage (◊◊).
  `deviceNumbers` works one out at a Power Rating, with a hider's Stash Item result as its Detect DC (∆);
  `sensorContest`, `trapAttack`, `trapSaveDamage` and `lockDamage` settle what happens. `mission.js` re-exports the
  table and `securityDevice` for the ledger's XP.
- `mission.js`: `RESTRICTION_EFFECTS` and `gearRestrictionEffects` (Table 7.8 as picks and lists),
  `drawInfraction`, `attackInfraction`, `exposureInPlay` and `failedObjectiveInfraction` (Table 7.7 as it happens).
- `gear.js`: `missionPicks`' `restricted` (the player's picks off the total, the GC's from the category named) and
  `deriveLoadout`'s `restrictions`, `burned`, `restricted` (items outside the GC's list), `kitItems` and `kitFor`.
- `disposition.js`: `automaticShiftAllowed`, one ability's shift a mission (p459).

**GC events** (`module/actions/events.js`): the Mission page's Event button (Game Control) picks an event, then its details in
`templates/dialogs/gc-event.hbs`. The trigger box comes ticked when `detectTrigger` sees one: errors recorded on the
agent this mission (each check card with an error writes `flags.missionErrors`: check, item, ranged, Knowledge,
mission, scene), the ledger's objectives, or the exposure the ledger and the mission log hold (Award now logs each
agent's charges and Accomplishment result). `bringEvent` checks the dice, spends the cost and posts an event card
to the GC, with a button to show it to players. What each does:
- *Shoddy/Worthless Item* sets the item's `system.shoddy` (dice). Attacks with the weapon and checks with the kit
  (`kitFor`; the card keeps `kitItem`) take 2 error range a die; at 4 the item's `condition` is destroyed, it gives
  no kit, and `readyForAttack` refuses it.
- *Under Review* writes the `review` world setting ({dice, streak, mission}), which outlasts the ledger. Agents pick at
  `reviewCaliber` (`missionGearRules` in `module/actions/campaign.js`, worked out again when the ledger or review
  changes). A Profession/Accomplishment check takes its DC from the Threat Level and the review's −2 and +1 error
  range a die (a check situation). Each objective the ledger marks met adds to the streak, a failed one resets it,
  and the review ends at its dice. The ledger shows it, with a button to end it.
- *Hazards:* an explosion rolls Ground Zero's distance, asks for the point (or uses the character for 4 dice) and
  places the blast; random fire rolls a grade's attack at the Threat Level against the character's Defense and posts
  the damage given; a contagion picks from its level and exposes the selected characters; security offers to place
  a device of its Power Rating; a runaway vehicle rolls its targets, and its Ram the selected rolls at each (M144).
- *Nature's Fury* rolls the duration and describes the intensity. "Apply to selected" rolls each selected
  character's save and deals the damage and condition `furyOutcome` gives; "Halfway roll" rolls the d10 and posts
  the worse intensity's card. Since M144 the card also sets the weather on the scene, strikes with lightning and
  drops a volcanic bomb (see "GC events and NPCs (M144)").
- *Mistaken Identity* and *Undesired Attention* post task cards (`postTaskCard`'s `dcStep`, and for the latter
  `team` and `anyCheck`). A team task's Challenge is rolled by any player's agent; an any-check task asks for the
  check and refuses the last one or one used for half the Challenges (`attentionLimits`). When the task fails for
  good, `eventTaskFailed` charges each agent Undesired Attention's exposure, or notes Mistaken Identity's retry.
- *Wanted* flags becoming wanted as an incident for every agent. *Marked for Death* is offered free by liquidation's
  roll at New Mission. The other events post their numbers.

**Gear restrictions and burned agents:** the ledger's GC's-choice rows have a category select for each pick taken
(unnamed comes off the total), and the restricted-options rows a list of names, typed or dropped as items. Agents
read `missionGearRules().restrictions`: fewer picks (`spycraft.warnings.picksRestricted`) and mission weapons or
Mechanisms off the list (`restrictedOptions`). A burned or targeted agent (`standing` not "good") has no mission
picks (`spycraft.warnings.burned`), and the Request and Gear checks refuse them. Falling to burned from an exposure
charge or the Award posts a GC note whose button takes their mission gear back (`returnMissionGear`, which End
Mission now uses too).

**Exposure as it happens** (`module/actions/exposure-flags.js`): with the `exposureFlags` world setting on (the
default), the active GC's client watches for infractions an agent commits against an objective the ledger has, and
whispers a flag card: Charge, Charge half (to stop something as bad) or Let it go. It sees a weapon drawn (`updateItem`,
noise by Size), an attack card (noise by weapon; an attack on a teammate), a charge set off, a hit that hurts or kills
a neutral token (honor code), a critical objective marked failed, and Wanted. A player's client hands its flags to
the GC by query.

**Security devices** (`module/actions/security.js`): `placeDevice` asks for the device, Power Rating, a name, a
hidden Detect DC, facing, an automated weapon's damage or explosive's dice and increment, a contagion and the devices
it's connected to, then a point. It makes a Region the GC alone sees, shaped by the device's area (circle, cone, line
or block of squares), locks the nearest door for a lock, and posts a device card (flag `securityDevice`) to the GC.
- A player's agent moving into an armed sensor's Region (`moveToken`) trips it: automatically, on a failed Reflex
  save, or when the sensor's Awareness (a watcher's, if the GC names one for a camera) beats the character's best
  opposing skill bonus with the Armor Check Penalty. A contact plate trips when its door opens.
- A tripped sensor springs every trap connected to it either way. A trap rolls its attack against Defense, or the
  character's Reflex save for half, or hits, and posts a damage card at them; a repeating trap counts its shots, a
  delayed one waits its 1d4+1 rounds in combat, a cage or net applies, a gas vent exposes, an explosive places its
  blast. The GC's buttons trip, spring (at the targeted character), open or damage a lock, name a watcher, disable,
  rearm, show and remove.
- An agent's Notice/Awareness or Search/Perception check finds hidden devices within 30 ft. whose Detect DC it meets
  (the Region shows to everyone); a Security/Disable check disables the nearest found device within 10 ft.; a lock's
  own check at its Open DC opens the nearest lock and unlocks its door. Damage the GC enters makes a lock save;
  breaking it opens the door unless it's a † lock.

**Dispositions between NPCs:** an NPC's `system.dispositions` may name any actor. Dropping an NPC on the sheet adds
it to the Disposition tab at Neutral; the tab's checkboxes and "Choose a side" roll `loyaltyChoice` among the ticked;
joining a fight considers the combatants, NPCs included. An action rule's `shift` (Advocate's Charm) shifts the
targeted NPC with no check through `automaticShift`, which keeps `system.automaticShift` to one a mission and refuses
villains; the use isn't spent when it's refused.

**Readings of the book to know about:**
- Volcanic eruption's moderate and major rows run together in print: the moderate bomb is read as 3 dice, and the
  major row's sight change and deafening save are left to the GC.
- Under Review can only start in the Intel Phase (the ledger's `intelPhase`, M47); the system can't tell its
  start from the rest of it, so the dialog says so.
- A bystander is a character whose token is neutral. Only the players' agents trip sensors; traps act only when a
  sensor or the GC sets them off (p439).
- "Computers/Access System" isn't a check in the table, so any Computers error triggers Marked for Death.
- The reach of a search (30 ft.) and of a disabling or opening check (10 ft.) is the system's.

**Still left to the GC:** whether an infraction was public or intended, who escaped (the chase and combat
triggers), felonies, the team's gear brought home, where a pushed character lands, the round's vision and hearing
changes from lightning and a volcano's, the observer, the assassin, pursuers and thief themselves, and the Wanted
manhunt.

## Electronics and the environment (M33)

**Rules** (pure, in `module/rules/`):
- `battery.js` (p225–226): `parseBattery` reads the Battery column as a time, uses, or doses (a supply, never
  recharged); `batteryStatus`, `switchOn`/`switchOff`, `spendUse`, `timedDue` (a timed item past its charge),
  `runsDry`/`settleRoll` (the GC's d20 against twice the uses since the charge ran out) and `rechargeCost`.
- `gear-kinds.js`: `GEAR_KINDS` and `gearKindOf(stored, name)`, an item's kind (computer, software, Virus,
  Anti-Virus, jammer, or a resource pick) from its stored `gearKind`, or from its name when that's blank
  (`kindFromName`, built on the name matchers below); "none" overrides the name.
- `electronics.js` (p278–279): `isComputer`, `isSoftware` and `isJammer` by name (the fallback); `powerNumber`; `computerPower`
  (a virus's damage, broken at 0); `softwareLoad`/`softwareFits` (twice the Power Rating); `networkTask` (Table
  4.63); `rangeFeet`; `signalReception` with `jammingCut` (Table 4.64, `SIGNAL_DEGRADATION`); `INTERFERENCE`
  (Table 4.65); `distanceToPath`.
- `sealed.js` (p286): `airSupplyOf` (an item's `airSupply` effect), `sealedSuit` (halved DR and no "all"
  resistances while breached), `breachDamage` (`PHYSICAL_TYPES`), `keepsOut` (contagion "all", but not
  ingestion or injury).
- `needs.js` (p351): `NEED_RULES`, `savesDue` (the saves each need owes by now, with DC and days), `sleepFatigued`,
  `hungerDamage`, `restfulSleep`, `needMet`.
- `repair.js` (p122, p128–130, p141–143, p226): `complexityOf` (with Threat Level formulas), `repairOutcome`,
  `sabotageOutcome`, `sabotageError`, `repairable`, `disableOutcome`, `modifyComplexity`/`modifyOutcome`,
  `optimizeDc`/`optimizeSaveDc`/`optimizeOutcome`, `optimizedBoost` and `workingPower`.
- `electronics.js` also: `programKind` (Virus, Anti-Virus), `virusDamage` and `virusRemoval` (p279).
- `resources.js` (p283–290): `resourceKind` by name (the fallback), `trainingRanks`, `FEAT_TRAINING`/`trainableFeat`,
  `BAG_ROLLS`/`BAG_OF_GUNS` (Table 4.67), `GUIDED_STRIKES`/`strikeWeapons`/`immediateStrike` (Table 4.68),
  `PARDONS`/`pardonCovers`/`pardonRelease` (Table 4.69).

**The items:**
- Electronic gear and Mechanisms store `power` (`on`, `since`, `used`, `depleted`, `rolls`, `dry`) and derive
  `batteryLife` and `powerValue`. Gear picks also store `runsOn` (the computer a program runs on, kept apart from
  upgrades' `installedIn`), `powerLost` (a computer's, to viruses), and Skill training's `trainingRanks` rows and
  Feat training's `trainingFeat`, a computer's `viruses`, and `gearKind` (the sheet's "Works as", blank to go by
  the name), from which they derive `itemKind`, `computer`, `software`, `programKind`, `jammer` and `resourceKind`;
  everything that acts on a kind reads those. Every gear item stores `sabotage`, `repairBarred`,
  `disabled`, `optimized` ({boost, scene, noSaves, saved}) and `fault` ({error, power}); electronic items derive
  `basePower` (as printed) and `powerValue` (worked: boosted this scene, less a fault's, a computer's less its viruses').
- `idle` (a dry battery, software not running, or disabled) joins broken and destroyed in keeping an item's rules off
  (`gearInUse`). A computer at Power Rating 0 counts as broken. `shoddyError` is a Shoddy Item event's error range
  alone; `addedError` adds sabotage's (secret) and a fault's, and is what checks with a kit and attacks with a weapon
  read.
- Armor stores `breach` (the damage that breached it, the re-seal DC) and `airUsed`, and derives `sealed`,
  `airMinutes` and `airLeft`. Breached, its derived `dr` and `resistanceList` are cut, so the loadout and hits read
  the weakened suit. The sealed suits and SCUBA tanks have an `airSupply` item effect (rulesVersion 2).
- The item sheet's "In Play" section (`module/sheets/gear-play.js`) shows each owned item's battery, software,
  seal, sabotage (to the GC) and resource choices, with a button for each action. Each feature adds its own section
  with `registerGearPlay(key, {order, context, actions})` from its register function (battery, electronics, sealed,
  viruses, repair, resources), so the sheet imports none of them.
- Agents derive `cashOnHand` and `cashEntries` (this mission's ledger, `missionLedger`); `cashOf` reads them.

**In play** (`module/actions/`):
- `scene.js`: `onClockTick(listener)` runs listeners on the active GC's client as the game clock moves, one tick
  after another and in the order added, sharing one sweep of the actors in play (`inPlay`) and the seconds the
  clock moved (`elapsed`). Batteries, needs, planned strikes, contagions and worn air supplies use it. A clock move
  may name those who rested through it (`RESTED_OPTION`, the tick's `rested` uuids): the Rest dialog does, so a
  comfortable vehicle's ride doesn't heal them for the same hours. `effect-registry.js` drops a deleted scene's
  tokens' timed effects from `ActiveEffect.registry`, which Foundry v14 keeps (v13 has none, and the system expires
  effects itself: `effect-expiry.js`, see "Core versions"), so the clock never tries to expire them on a scene that's gone. It also reads
  the user's targets: `currentTargets()` all of them, `targetedActor()` the first one's actor. `initiative.js`: `onRoundStart(listener)` is what `Combat._onStartRound`
  runs: drunks staggering, vehicles' fuel and breached suits' air register there.
- `battery.js`: `togglePower`, `useCharge`, `rechargeItem`; as the clock moves the active GC's client rolls for
  each timed item that's on as it passes the end of its charge, as many times as the jump covers.
- `core-commands.js` (M45, p375–376, `module/rules/core-commands.js` for the table and timings): a computer's
  core commands, all run on the active GC's client through the `coreCommand` query, since a hacker seldom owns
  the computer they're in. `openCoreCommands(computer, {grant, actor, conflict, side})` asks the GC for the
  computer's state, offers the grant's commands (`commandsFor`), and sends the one chosen. The grants:
  - `owner` (the item's owner): purge, power down and up, and delete uploaded programs;
  - `control` (a `control` effect, from the Intel window's terminal button): every command the system plays;
  - `advantage` (Core Command, with no purge or power down), `seize` (Seize Control: run or stop a program)
    and `probe` (a failed Probe check: any 1 command). Each is counted in the conflict's
    `sides[x].commands` for the round, shown as buttons in the tracker's foot, and spent through the
    `spendCommand` action.

  Upload Program adds an entry to the computer's `foreign` list (name, Power Rating, program kind, uploader,
  running). Running a foreign Virus infects the computer as `infectComputer` does. A purge empties `foreign` and
  `viruses`, and drops back doors under the computer's keys. Power Down sets `poweredDown`, which stops its
  programs and makes it `idle`; a powered-down computer makes no codes, runs no Phone Line Trace
  (`runningComputers`) and backs no side in a hack. Commands the system doesn't play (records, users, network,
  files, peripherals) are listed in the table for the GC. A full or half action is charged in a fight outside the
  Advantages. A program's Complexity DC (`programDc`) is the highest its column prints, each read as an item's
  Complexity is (`complexityOf`, so "13+(2×TL)" reads the Threat Level).
- `electronics.js`: `runSoftware` (refuses a broken or powered-down computer or the limit, charges a half action;
  running foreign programs count toward the limit),
  `networkComputers` (a `network` task card; `postTaskCard` now takes a registered `kind` and its `data`), and
  `pickUpSignal` (jammers switched on around the path between the owner's token and the targeted one, plus a Table
  4.65 entry; a degraded signal rolls the Electronics check at its DC). `askFields` now offers text fields.
- `sealed.js`: `onHitLanded` listeners now get the vitality and wounds the hit cost, and a physical hit from a card
  breaches the wearer's suit. `suitsRound` (an `onRoundStart` listener) takes 1d8 minutes of air from each
  breached suit. `resealSuit` rolls Resolve (Wis) at the breach with a `reseal` Apply, a full action and
  flat-footed in a fight. `breathing` and `canBreathe` (hazards) count worn air (`onWornAir`: armor with an `airSupply`
  effect, intact, not breached, with air left, so a sealed suit or a SCUBA tank), and `exposeTo` refuses a contagion
  `contagionKeptOut`.
- `needs.js`: with `needsClock` on (off by default), the active GC's client counts each agent's needs in the
  `needs` flag from the first tick it sees them, fatigues them at 24 hours awake, posts the saves as they come due
  (consequence `needs`: the knockout, timed in the flag, or damage and fatigue), and wakes them. Resting starts the
  counts over: needs is a rest part (`registerRestPart` in `rest.js`, which adds its meal and drink boxes and summary to
  the Rest dialog and writes its flag in the same update as the healing), and sleep through the rest counts too,
  lifting the fatigue going without gave.
- `repair.js`: situations for Electronics and Mechanics Repair and Sabotage pick the item (the roller's, or a
  targeted character's) by `itemSkills`. Repair's Apply (`repair`) fixes, saves, bars or destroys; Sabotage's (GC,
  `noDc`) rolls the item's save and records `sabotage`, asking whether a near miss leaves it broken. Notice/Awareness
  and Search/Perception cards at the result spot sabotage on the roller's gear or within 30 ft. Disable (GC, `noDc`)
  sets `disabled` on a failed save. Modify picks an uninstalled upgrade and an item it fits; its Apply (`modify`,
  owner) installs it, or leaves a fault for the GC's dice. Optimize (Electronics and Mechanics on items, Computers on
  computers) writes `optimized`; `optimizedSave` is the save after each use, and switching a battery off ends the
  boost. When the scene count moves, actors holding an optimized item are worked out again, so the boost ends with
  the scene. Repair clears a fault.
- `electronics.js` also: `infectComputer` (a Virus program on one of the roller's or a targeted character's
  computers, less the Anti-Virus running there) and `removeVirus` (a Computers (Int) check with a `removeVirus`
  Apply).
- `resources.js`: `trainFeat` (a temporary feat flagged to the resource, deleted with it), `openBag` (each agent
  once a bag, the weapon's own rules given `errorChange` +1), `callStrike` (a `strike` card whispered to the caller
  and GC; the clock lands a planned strike with `placeBlast`, and the GC lands an immediate one after its attack),
  and `usePardon`. Skill training's ranks reach `deriveAgent` as `training`.

**Readings:** see `docs/rules/gear.md` ("Electronics and the environment").

**Still left to the GC:** paying for refills and Bag weapons' other calibers (recharges are paid since M140); the half action of a
program on a computer that changes hands; whether a Virus could be delivered (core commands); radio encryption's Decipher check; the Concentration, Gear and Hands-On tags of
networking, re-sealing and the item checks; a suit's air used while breathing normally; heat's doubled fluids;
Modify's money and its Challenges as a Complex Task; the saves after each use of an optimized item, which the owner
rolls from its sheet; sabotage's and Disable's critical failures for the user and the false positive; and where a
strike's weapon damage comes from (typed from its entry).

## Chapter 2's tables, hiding, inventions and money (M34)

**Rules** (pure, in `module/rules/`):
- `dc-tables.js`: `DC_TABLES`, the Chapter 2 tables no check's own situation already reads (Tables 2.10, 2.12–2.19,
  2.23–2.24, 2.27–2.30, 2.32–2.33, 2.36, 2.42, 2.44, 2.47–2.48). Each table names the Table 2.9 checks it serves and
  holds groups of rows (`pick` "one" or "many", `required`); a row sets the base `dc` or adds `dcMod`, `error`,
  `modifier`, the observer's `observerModifier`/`observerError`, `per`-unit counts with caps, `impossible`, `kit`,
  `useCheck`, `time`/`timeFactor`, `cost`/`costFactor`/`extraBaseCost`, `caliber`, `minDc` and `note`. `readTable`
  adds a table's picks up; `tableDc` puts a table that sets no DC on top of a typed one. Tracking's quarry Size
  reads Table 5.13's hiding column. An `opposed` table (Disguise, Mediation, Sports) sets no DC.
- `detection.js` (p120–122, p161–165): Tables 2.25 and 2.43 as covert/observer pairs, `COVERT_CHECKS` (which table,
  and Hide's modifiers going to the result cap), `modeRow` (passive Stealth against a looking observer and active
  Hide against one who isn't), `readDetection` (the tables in `DC_TABLES`' row shape, read by `readTable`; a
  row's `instead` replaces its values while a circumstance such as moving holds), `detectionAuto`, `escapesNotice`, `stationaryMinutes` and `successStreak`.
  A threat's or error's hold on the next Stealth and Hide checks this scene, and a critical failure's bar, are the
  `stealth` lingering group's and bar's (M37).
- `inventions.js` (p153–156): `structureTask` (Table 2.40: scope, material, quick or slow, its cost, time and a
  threat's refund or an error's cost), `contagionTask` (Table 2.41: grades, effects, permanence, durations,
  specials, the secondary phase's cuts and investment steps; 2–10 Challenges), `inventedContagion` (the finished
  contagion in Table 4.70's shape, with several conditions a phase) and `knownContagionTask` (culturing or brewing
  one of Table 4.70's).
- `cash.js` (p164–167, p219–224): `cashOnHand` and `missionEntries` (the ledger), Table 2.46's `hagglePercent`,
  `haggleTierPrice` and `hagglePrice`, `lotPenalty`, Table 2.45's `GAMES`, `houseGambler`, `gamblingPayout` (the
  House's 5% from competitive games, more dice for the starred criticals), `gamblingLoss` and `bluffLimit`.
- `core-tables.js` gains Table 7.1's `chanceOfSuccess`; `combat.js` gains Table 5.1's `ENCOUNTER_DISTANCES` and
  `encounterDistance`; `contagions.js` gains the invented contagions (`setInventedContagions`, `contagionIds`), which
  `contagion`, `isDisease` and `spreadsBy` read.

**The data:** agents store `cashLedger` ({mission, amount, reason}); only the current mission's entries count. The
world store's `inventions` holds `{contagions}`, set into the rules at setup and on change.

**In play** (`module/actions/`):
- `table-picker.js`: `pickTableRows`, the window both kinds of table use (a drop-down, boxes or counts per group,
  and a live summary line, `liveSummary` in `check.js`), and `pickerGroups`, which maps either kind of table's
  groups into it.
- `dc-tables.js`: the roll dialog's "From the table" button (a dialog part) opens the chosen check's table, fills in
  the DC and keeps the picks in a hidden `dcTable` field; each table's situation (`tableSituation`, registered
  `everyRoll` and first) reads them back, refuses an impossible check, one another check replaces, one missing a
  required row or one needing a kit not used, and adds the error range and modifier. `check.js` knows nothing of
  the tables. The card keeps `dcTable` and lists the picks, time,
  cost, Caliber and notes. Under the DC the dialog shows Table 7.1's chance against the roller's bonus.
- `detection.js`: situations for the five covert checks ask for the table's rows, whether the character leaves their
  square (or the stashed item's Size), and the observers (the user's targets, or everyone not on the roller's side),
  each looking or not. The card's GC button rolls each observer's check (`detection` link), and Apply compares: a
  hidden character's `from` list gains those escaped and loses those who noticed. A critical failure bars Stealth
  and Hide until the user confirms the character is out of sight and hearing. `CheckSituation` now takes `cap`, and
  situations get `complexTask` and `attribute`.
- `inventions.js`: Engineering, Genetics and Pharmacology checks outside a Challenge offer an invention and post an
  `invention` task card in place of the roll (a slow structure's cost is paid as it starts). Each Challenge adds the
  design's error range beyond the check's own. When the task completes, a contagion joins `inventions`, and its
  inventor gets a Tradecraft gear item flagged with it. Every contagion picker (gas, poison, security, events) now
  lists `contagionIds`, `contagionName` names an invented one, and a phase's several conditions all apply.
- `cash.js`: `cashOf`, `hasCash`, `recordCash` and `openLedger` (the Wealth panel's wallet button). Situations for
  Haggle (side, street value, lot), Gambling (game, bet, players, stakes; the game sets the attribute) and Black
  Market, with Apply results that write to the ledger. The GC's buttons roll the other haggler's check or the House
  and set the DC from it. Bribes are checked against cash on hand and paid when accepted, liquidated Wealth and a
  Request for money are written in.
- `encounters.js`: the Mission page's Encounter (Table 5.1, whispered to the GC) and Odds (Table 7.1) buttons.

**Readings:**
- Table 2.46 skips a win by exactly 3, so it takes the 90%/110% rows.
- Table 2.43's "+/–2" for a deafened observer is read as the observer's −2.
- Pharmacology's base error range is 1 as its entry says, though the book's example works from 1–2.
- Tracking's "Size not Medium" row uses Table 5.13's hiding column as a DC change.
- A quick structure's Challenges follow the squares too, at most 10.

**Table 7.16 (Random Possessions):** its rows are mostly flavor text (Product Identity; see `docs/LEGAL.md`), so
`module/rules/possessions.js` holds only the table's shape: `POSSESSION_ROWS` (each NPC kind's d20 ranges and the dice
a result calls for), `possessionKind` (by villain rank), `possessionRow` and `readPossessionText`. The importer reads
the rows' text from pages 462–463 of the user's PDF into `book-text.json` as `tables.possessions`, each kind's rows
in order; `bookTable(name)` reads it back. `module/actions/possessions.js` rolls (`rollPossessions`, and the GC dice
panel's Pockets button for the selected NPCs) and whispers the GC the imported text, or the result to look up.

**Still left to the GC:** an Engineering error's extra materials; the other
effects of rows marked with notes (Balance's second check, Skydiving's deviation, Appraise's estimate); and selling
restricted items. M36 took bluffing, cheating and the lingering Gambling and Black Market results.

## Bluffing, cheating and lingering results at the table and the market (M36)

**Rules** (pure):
- `cash.js` (p165–166): `PLAYS` (straight, bluff as Bluff/Deception with a Charisma limit and competitive games
  only, cheat as Sleight of Hand/Conceal Action with a Wisdom limit), `canPlay`, `playLimit` (`bluffLimit` from the
  tiers of earlier bluffs or cheats), and `TABLE_STREAK`, a table's hot or cold streak read by M37's
  `lingeringEffects` (−1 error range for a threat until a loss, +2 for an error until a win).
- The Black Market's area threats and errors, and its 100-mile bar, are M37's `blackMarket` lingering group and bar.
  Places match by `placeKey` (trimmed, spaces collapsed, any case).

**`check.js`:**
- A situation may return `threat`, summed into the threat range. It may instead return `rolledInstead`, the card
  of a check made in its place, and `rollSkillCheck` returns that card.
- A situation may return `commit`, run once nothing can call the roll off (after the Take and Hail Mary checks).
  False calls it off then, and hands back the Hail Mary's dice. A build Challenge pays its money this way, so a
  refused roll costs nothing.
- `rollSkillCheck`'s `standIn: {key, data}` makes a check in place of another. The dialog offers only the check
  asked for, there's no retry or Bribe box, and the `key` check's situations run with `context.standIn`, not the
  check's own.
- Table 2.9's `newEachTime` retry rule (Gambling's) keeps the retry box away, as each check is a new round
  (`lastFailure`).
- `check-fields.js` exports `sceneCards`, which takes null for every character's cards.

**In play** (`module/actions/cash.js`):
- **Gambling.** The round's dialog asks how it's played. A bluff (refused against the House) or a cheat asks how
  far to widen the threat range, up to `tableLimit`, and refuses at 0. It then rolls the stand-in check with the
  round's answers, and the Gambling roll ends with that card (`rolledInstead`).
  - The situation adds the widening to both ranges, and the table's hot or cold streak to the error range. The
    table is the game, this scene: `tableTiers` reads the roller's `gambling` cards there.
  - Apply lets a cheat's critical failure cost without the 12-bet cap. After a bluff's or cheat's error, Apply says
    how much room is left, or that the gambler can't bluff here again or is found out.
- **Black Market.**
  - The situation refuses a second search by any agent this scene, before anything is asked.
  - The `blackMarket` lingering group asks for the area searched, offering the last one, and keeps it on the card
    (`lingering.place`).
  - After a critical failure this mission, its bar asks whether this place is 100 miles from the barred ones.
  - It adds the area's standing to the error range, read back from the mission's cards.

**Readings:**
- The book's "same table" is a game this scene; its "same area" is the place name typed.
- A Black Market error bothers the dealers for the searcher only, since only their success ends it.
- The 100-mile bar is the user's call, as the system knows no distances between places.
- The team is the agents. An NPC's search is never refused.

## Skill tags and lingering results (M37)

**Rules** (pure):
- `check-tags.js` (p103, p108–170):
  - `HANDS_ON_PENALTY` (−4) and `LANGUAGE_CAP` (−20).
  - `sharesLanguage`, by Cultures focus: languages go by region (p125). It returns null when either side records
    none.
  - `LINGERING_GROUPS`: each group lists its checks, a scope (all, target, surface, vehicle, animal, code or
    area), a period (scene or mission) and each tier's effect (error range, DC, result cap, modifier, or a bar)
    with what ends it (a failure, a success, the next check, or only the period).
    - Awareness and Perception share the `alert` group.
    - The three Resist checks share `resist`, and Stealth and Hide share `stealth`.
    - The Black Market's `blackMarket` is an area's, for the mission.
  - `lingeringEffects` folds a run of tiers into what's left. A new effect of a tier replaces the old one rather
    than stacking.
  - `LINGERING_BARS` holds the critical failures that bar on other terms:
    - Tracking: within 10 miles, whoever the target.
    - Endorsement: the target, for the mission.
    - Mediation: the target, for the scene or mission by the failed card's Table 2.36 modifier (`lasts`, which
      reads it with `cardReading` and `mediationBarPeriod`).
    - Stealth and Hide: until the character is out of everyone's sight and hearing.
    - Black Market: within 100 miles, for the mission.
  - `placeName` and `placeKey`: an area as typed, and as matched.
- `check-card.js`:
  - `flatFootedDue`: a card marked `flatFootedTag` that failed, erred or critically failed, and wasn't applied yet.
  - The `flatFooted` action and change, on the same terms as Apply (the GC, or the roller once no error can be
    activated).
  - A card's `addedDc` goes onto a DC the GC sets later (`composeDc`); an organization's Image is part of it.

**`check.js`, `check-fields.js` and the card:**
- A situation may return `addedDc`, added to the DC however it's set.
- A situation registered `quick` also runs on `rollQuickCheck`, with `context.quick` and the `aimedAt` it's given,
  and asks nothing there. Its modifier, error range, result cap, added DC, reason and state join the card's.
- Every card records `missionCount` beside `sceneCount`. `missionCards` reads this mission's cards back as
  `sceneCards` reads the scene's.

**In play** (`module/actions/check-tags.js`):
- **Flat-Footed.** Every FLT-tagged check rolled in a started combat is marked. Its card's Flat-footed button sets
  the status, which ends as statuses do in a fight.
- **Hands-On and Language.**
  - A roll dialog part shows a "Using only one hand" box for HDO checks. It starts ticked when the drawn weapons
    leave fewer than two hands free.
  - It shows a "No shared language" box for LNG checks. That one starts ticked when the target's Cultures focuses
    and the roller's are recorded and none match.
  - The situations add −4 to the check, or −20 to the result cap.
- **Lingering results.**
  - Each group's situation reads the roller's earlier cards in scope. Target scope matches `state.target` or
    `state.against`; area scope matches `state.lingering.place`, which Canvass Area asks for.
  - Surface, vehicle, animal and code scopes ask "the same?" only when something lingers. The question defaults
    to no.
  - An area-scope group asks for the area (the group's own wording), reading the mission's cards once for both the
    last area and its tiers.
  - A bar refuses the roll, or for Tracking, Stealth and the Black Market asks whether the character has moved on.
  - The situations run before the check's own prompts (`order: -2`).
- **Observers and opposers.** The lingering situations are registered `quick`, so a quick check takes its group's
  effects in the scopes the system can tell (all, or the target). `lingeringBarred` says whether one is barred,
  before it's rolled.
  - An oblivious observer (an Awareness or Perception critical failure this scene) makes no check, so the covert
    character escapes them. The observers button counts them as done.
  - A Detect Lie barred against the roller leaves the social check unopposed (DC 0). The opposing card names the
    roller `against`, not `target`, so it offers no disposition shift.

**Readings and what's left:**
- The book's "same surface", "vehicle", "animal" and "code" is the player's answer, and only the last run counts:
  the system can't tell surfaces apart.
- A critical success that keeps its result for a minute, and Animal Training's critical failure (the animal never
  trains again), are still the GC's. (M38 took Animal Training's critical failure and Forecast Weather's 24-hour
  Survival penalty. Escape's error was already kept per restraint by M26.)
- An error never comes with a success here (p98), so FLT's "error" is a failed check's.

## What skill checks do IV: body, vehicles and deception (M38)

### Body checks, Maneuvers outside chases, Ambush and DCs from the target

**Rules** (pure):
- `athletics.js` (p109–120):
  - `jumpDistance` takes the tier: a threat adds the jump's least distance, and a critical success leaps the most
    the height allows. `jumpMishap` gives a failed Jump's skid; being flat-footed after it is the FLT tag's.
  - Skydiving: `skydiveDeviationDice` (Table 2.12's dive rows carry their `deviation`) and `skydiveLanding`, the
    landing's damage, stress, sprawl and deviation factor.
  - `tumbleOutcome`, `swimSinks` and `smashOutcome`/`smashable`.
  - Maneuver checks outside chases: `MANEUVER_CHECKS` maps the five Maneuver checks to vehicle, foot, animal or
    crewed. `maneuverMishap` gives deviation, sprawl, straight on, and the DC − 10 or DC + 5-a-die strain.
    `maneuverSpins` holds the Deviation Diagram's 4–6.
- `ambush.js` (p170): `AMBUSH_SPEEDS` (quick and slow), `ambushEdge` (the side, Initiative, sneak dice and actions)
  and `ambushHolds` (the scene, until the fight it opens has had its surprise round).
- `check-dcs.js` (p139, p159–160, p167–168, p447):
  - `detectSearchDc` and `FORECAST`.
  - `HOTWIRE`: a damaged ignition's +10 and its base minute; `hotwireOutcome`.
  - `installationOutcome`.
  - `trainingTerms`. The Training DC and whether an animal is wild are the NPC's own (`system.trainingDc`,
    `system.trained`).
- `dc-tables.js`: `cardReading`, the reading of a settled card's table when its picks came from that one.
- `check-tags.js` gains groups for Swim (the same body of water), Animal Training (the same animal, for the
  mission) and Detect Search's critical-failure bar.
- `check-card.js`: an `apply` marked `onFailure` is due only when the check fails.

**`check.js`:** situations get `context.cardExtra`. A Maneuver check rolled from a spin-out or crash card keeps
its own outcome.

**In play:**
- `body-checks.js`: a failed Jump's Apply.
  - A skid costs 1 subdual.
  - In a fight, the FLT tag's button leaves a failed jumper flat-footed.
  - A critical failure asks whether it was over a gap, which opens the Fall tool, or over solid ground (1d4+1 subdual).
- `body-outcomes.js`:
  - **Skydiving's** Apply asks the height and rolls Table 2.12's deviation from the card's picks. It deals the
    landing's subdual, lethal and stress, and sprawls.
  - **Tumble's** Apply reports the distance. An error or critical failure sprawls, and a critical failure lists the
    adjacent enemies who get a final attack.
  - **Swim's** Apply, on a failure, makes a swimmer who failed by 5 or more start holding their breath.
  - **Smash** has no DC. It picks an item, its own or a targeted character's, whose Damage save bonus is at most the
    smasher's Strength score, or picks scenery. Apply makes the item save against the result (doubled on a threat)
    or hurts the smasher. A critical failure bars that item (actor flag `smashBarred`).
  - **Maneuver** Apply, on a failure:
    - on foot, it sprawls the character, and an error or critical failure brings a Fortitude save (consequence
      `strain`);
    - a vehicle or animal rolls the Deviation Diagram, spinning on 4–6;
    - a crewed vehicle goes straight on;
    - a vehicle's or ridden animal's strain posts a damage card for it.
- `ambush.js`:
  - The check asks quick or slow, and the GC sets the DC.
  - Apply ticks who is favored: the roller's side on a success, the others on an error. It writes the actor flag
    `ambush`.
  - While the edge holds, `ambushRules` makes it a rule source that `actorRules` reads, as a vehicle's are: an
    Initiative modifier, and `sneakDice` on attacks in the surprise round.
  - `SpycraftCombat.startCombat` gives the favored the surprise round when none was set by hand (`claimAmbush` ties
    their edge to that fight).
- `check-dcs.js`:
  - Detect Search asks how many squares or characters.
  - Forecast Weather's critical failure sets `forecastError`, which adds 2 to every Survival check's error range
    until 24 hours pass.
  - Hotwire takes the targeted vehicle, the one the character is aboard, or one picked, at its Complexity. Apply
    starts it, damages the ignition, or bars the hotwirer (vehicle flag `hotwire`).
  - Installation takes one of the character's Security gear at its Complexity. Apply raises its Power Rating, pays
    the lost materials from cash on hand, or leaves it broken with a fault.
  - Animal Training aims at a targeted animal. Apply teaches a trained quality, or after a critical failure marks
    it `untrainable`.
- The vehicle actor has a `complexity` field, shown with the vehicle sheet's statistics.

**Readings and what's left:**
- A bad parachute landing's stress is 1 per 100 ft., the "standard" the success sentence sets its 1 per 1,000
  against.
- Maneuver strain on foot is a Fortitude save at the Damage save DC for the strain.
- Deviation is reported by its Deviation Diagram number, and tokens aren't moved. Neither are the Tumble's and the
  Smash's holes.
- The surprise round's two actions on an Ambush critical success are reported, not counted.
- A critical success that keeps a result for a minute is still the GC's to apply.

### Disguises, forgeries and Cover Up

**Rules** (pure, `falsify.js`, p131–133):
- `FACADES`: a disguise or forgery, each reading the table of its name (2.29 or 2.30), and its recheck unit (hours
  or days).
- `OBSERVER_GROUPS` (familiarity and attitude) belong to each observer. `facadeObserver` reads the rest of the
  faker's picks into what every observer gets (Table 2.30's forger's knowledge). `observerRows` reads one
  observer's rows.
- `SEE_THROUGH` lists the checks against a façade: Notice/Awareness and Search/Perception for either, Authenticate for
  a forged document or item, Examine Media for doctored media (`forgeryForm`, `seesThroughForm`). A cover identity is
  no façade: its Power Rating row sets a DC.
- `facadeEdge`: a critical success's +2 error range and a critical failure's +2 threat range on every check against
  it, and an error's exposure.
- `seesThrough` breaks ties on the bonus (p91). `watchAfter` keeps an observer's checks, seen and fooled (a critical
  failure). `recheckAfter` gives 1, 2, 4… units.
- `COVER_UP`, `coverUpEffects` (one effect per 5 over the DC, at least 2 on a threat and 3 on a critical success; 1
  sloppy effect on an error, +1 a die on a critical failure, up to 4), and `coverTask`, which keeps the
  cover-ups' totals within +2 Challenges (10 in all, never below 1), DC +20 (never below 10) and error range +4
  (never below 1).

**In play** (`module/actions/falsify.js`):
- A Disguise (on the roller or the character aimed at) and a Forgery other than a cover identity have no DC
  (`noDc`). The Forgery asks what's forged. The GC's Apply keeps the façade: the disguised character's `disguise`
  flag (for the mission), or the forger's `forgeries` flag, by card id. Each keeps its result, bonus, the card's
  table picks and tier, and `watches` by observer (`keyOf` uuid). The observer modifiers, the edge and the faker's
  own familiarity and attitude picks (an observer's defaults) are read from the picks and tier when needed.
- A check against one takes its result as the DC, the observer's rows (asked), the façade's modifiers, error range
  and threat range (`threat` on the situation). Its Apply records the watch and says when they look again. A
  fooled or seeing observer is refused another check.
- Where a check finds its façade: the façade card's GC button ("Someone checks it") rolls an observer's check with
  `cardExtra.facade`; the GC's Notice or Search aimed at a disguised character finds the disguise; the GC's
  Authenticate or Examine Media asks which forgery, if any. A player's own roll never asks, which would give the
  façade away.
- Cover Up runs against an open Forensics task card's DC. Its Apply asks how the effects are split and amends the
  task through `amendTask` (`module/chat/task-card.js`), which keeps `coverUp` on the task and syncs it. `coverUp` is a
  task part (`registerTaskPart`): each Challenge rolls with its error range, and the task card says what was covered
  up, whatever the task's kind.

### Endorsement, Foraging and Pushing Your Luck

- **Endorsement** (p146–147) is a social kind (`module/rules/social.js`): opposed by Resist Manipulate, retries +2
  error range, no better than Supportive, one grade for the mission (two on a critical success, or 3 dice for one
  for good). Like Slander it asks for the second target, NPCs on the scene included, and shifts the first target's
  disposition toward them. Its threat, error and critical failure stay with check-tags' lingering results (M37).
- **Foraging** (`module/rules/foraging.js`, `module/actions/foraging.js`, p168): Table 2.47 sets the DC. Apply asks
  who's in the party (`pickSides`). Each one's `foraging` flag (`forageRecord`) records the day, the hungry days
  running (0 when fed) and the last day fed, written with what it does to their needs (`foragingNeeds`) in one update.
  - Fed: with the needs clock on, a day's food, up to the last day fed.
  - Hungry: half the healing that day. `passTimeFor` multiplies the day's rate by `forageRateOf`.
  - At the third hungry day running, the first food save comes due at once.
  - An error or critical failure halves or quarters the overland travel, which the card says.
- **Pushing Your Luck** (`pushLimit` in `module/rules/mission.js`, p148): the Accomplishment check asks how far to
  push, up to the Charisma bonus (at least 1), and adds as much threat range as error range.

**Readings and what's left:**
- A Cover Up's threat "applies two effects" and its critical success "all three": read as at least that many in all,
  split as the player likes.
- Cover Up made before the Forensics task is posted, covering tracks against Tracking, and the tampering's Notice DC
  are lines on the card for the GC.
- When a disguise or forgery may be checked (attention drawn, an observed place, each use of a forgery), and an
  error's moment of exposure, are the GC's. So is using Profession in place of Disguise or of the checks that see
  through one (p148).
- Foraging's "food and shelter" counts as food only; water stays the Rest dialog's.

## Building things, and codes (M39)

**Rules** (pure, in `module/rules/`):
- `building.js` (p103–104, p128, p141, p154, p157, p280):
  - `BUILD_CHECKS` lists the five checks that build, with Table 2.8's column and whether they spend money.
  - `buildChecksFor` says which of them builds a catalog entry, and `itemSize` reads its Size.
  - `buildTask` gives the Challenges (2 a Caliber), DC (Size included), error range, and each Challenge's time and
    money. For Super-Science it applies DC 20 and the investment steps, reading Table 2.8 at the DC before them.
  - `gadgetBuild` gives a gadget's Complexity (its highest Mechanism) and Challenges (summed).
  - `buildOutcome` says what a Challenge's threat or error does, with `buildRefund` and `buildErrorCost`.
    `fabricationMishap` says when a failed Fabrication hurts its maker.
- `codes.js` (p113, p155–156):
  - `codeProgress` reads a code's Mathematics checks in order: new or retried Challenges, the error range they add,
    a threat's and an error's hold, and what ended it.
  - `finishedCode` gives the Decipher numbers and Caliber, and `decipherTime` gives Table 2.16's time.
- `checks-table.js` gains `pjiFree` for the investments that spend no money (Disable, Sabotage, Mathematics,
  Programming), and `applyDue` in `check-card.js` takes `apply.tiers`: an Apply only for the tiers that do something.

**The data:** the world store's `codes` holds `{id: {name, challenges, power, dc, error, caliber, maker, card}}`. A
built item carries the `built` flag. A code's gear item carries the `code` flag, its id.

**In play** (`module/actions/`):
- `building.js`:
  - A situation on each build check, ordered last, either starts a build or pays for a Challenge.
  - Outside a Complex Task it offers to build and opens `build-item.hbs`. The dialog has a filter, the catalog
    grouped by type (packs and the world's items), the Complexity (filled from the item, editable), the Size, and a
    gadget's 5 Mechanism slots, Housing and steps, with a live summary.
  - It posts a `build` task card. Inside a build's Challenge it pays the money and leaves an `apply` for threats
    and errors.
  - The task kind's new `investment` hook passes the task's own investment into each Challenge's roll. `check.js`
    then keeps the DC as the task sized it and hides the dialog's Size field. `check-fields.js` writes a given
    time and money, or time alone.
  - On completion the source items are copied onto the builder. On failure, a Fabrication weapon's damage hits the
    maker, and Super-Science loses its materials.
  - The Apply handles refunds, extra costs and time lines. A Super-Science error's blast is placed with `placeBlast`
    when the GC applies it and the maker's token is on the viewed scene; otherwise it's dealt to the maker.
- `codes.js`:
  - A Mathematics check offers a code card (`mathCode` flag, `code-card.hbs`). Its buttons roll new or retried
    Challenges, linked by `cardExtra`, and the card's owner may stop.
  - The active GC's client works the code out from its linked cards. A finished code goes into `codes`, and its
    maker gets a Tradecraft item.
  - A Decipher check outside a task offers the world's codes, and posts a `decipher` task with the code's error
    range and Table 2.16's time.

**Readings and what's left:**
- An item with no Caliber (upgrades, ammunition) takes 1 Challenge, the fewest the book allows.
- Fabrication's investment is Build's Medium.
- An item with no printed Complexity takes one typed in, for the GC to approve.
- Built items aren't gear picks, so they stay past the mission.
- Each Challenge is paid as it's rolled. An NPC's money isn't tracked.
- A gadget build reads only its Mechanisms' Complexity. A miniature's +15/+2 counts on the miniaturized item's own
  checks (M42), not on the build.
- Chemistry building acids and explosives other than bombs is left as it was.
- A Mathematics retry's result replaces the last Challenge's, even when lower.
- A critical success's second Challenge is limited by the computer's Power Rating, as its entry says. The 10-Challenge
  limit holds anyway.
- A Mathematics threat's "until you fail" has no DC to fail against, so it holds for the scene.
- A code's Decipher Challenges are the Challenges set up, as the book's example has it.
- These stay with the GC:
  - the critical success's paid boost to the lowest result;
  - a code maker turning a Decipher error into a critical failure;
  - the Hacker's Complex Substitution;
  - Mathematics' investment time, which needs a DC the check doesn't have.

## Talents and Specialties as data (M40)

**Origins carry rules.** A Talent or Specialty (`OriginModel`) has `rules` and `rulesVersion` beside its grants, as a
feat does. `heldOrigins` makes each a rule source (`origin:<id>`) with its rules only, since the grants still come in
through `input.grants`. `deriveAgent` and `deriveNpc` add them to the feats', so origin rules reach every roll, the
derived numbers, uses and sheet buttons like any feat's.

**Origin types.** `OriginModel.category` is a filter type of our own, not the book's. The keys for each half are in
`ORIGIN_CATEGORIES` (config.js), and every pack entry has one (tests/packs.test.js). The parser keeps it, and the item
sheet's header sets it. The builder's Origin step stacks the two halves, each with a row of type chips (`filterOrigins`,
one on at a time like the catalog browser's `toggleChip`, with a count). `originShown` (steps-concept-to-class.js)
hides cards in place, but never the chosen one. The filter is kept in `originFilter` across redraws.

**Action parts.** An action rule's own fields (`shift`, `pockets`, `freePick`, `hint`, and from M61 `temporaryFeat` and
`callIn`) are parts that modules such as `module/actions/disposition.js` and `module/actions/origin-rules.js` register
at init (`registerActionPart`).
`useFeatAction` asks each of the rule's parts first, so one that refuses (no NPC targeted, no pick chosen) spends
nothing, then runs them once the action is taken. A part that posts its own card (a hint, a free pick) stands in for
the "used" note.

**What the 33 origins became** (p20–28):
- Disposition shifts: `action` rules with `shift: 1` and session uses (Charm's, p459).
- Hints: `action` rules with `hint` (the dice a refusal gives). The action posts a hint card
  (`module/actions/origin-rules.js`); the GC's buttons give the hint, which earns no GC dice, or refuse it, which
  gives the asker the bonus dice. Snoop's Intuition uses the same card, `hint: "@numeral"`.
- Free Requests: `effect` `freeRequest`, its value the gear categories (empty for any). The Request dialog offers
  the ones with uses left; one chosen costs no action dice but still spends the Reserve pick.
- Free picks: `action` rules with `freePick`, an item by `name` and `caliber`, or a `kind` (melee) up to
  `maxCaliber`. The item comes from the pack with pick source `origin`: it goes back with the mission gear and is
  held neither to the mission's Caliber nor the Tools (p20).
- Persistent: `effect` `freeRetry` with `when: {retry: true}`, uses `@startingDice`. The check dialog offers it only
  when there's a failure to retry. It waives the Retry entry's error and pay-again, and a situation's own retry error
  (`retryError`: social checks, Therapy), and spends its use only when it waived something.
- Attack and Defense bonuses: modifiers with `when: {action}` (Suppressive Fire, Autofire, Pummel) or
  `when: {status: "fightDefensively"}`, valued `1 + floor(@careerLevel / 5)`.
- Thresholds: derived `subdualThreshold` and `stressThreshold` modifiers.
- Instructor: an insight modifier with `when: {groupRole: ["tutor", "member"]}`. `groupRole` is the roller's
  part in a group check, "" outside one.
- Student: `effect` `synergyBoost`, added to the synergy a cooperative leader gets from helpers and to a directed
  check's watcher's bonus. The rules add it (`summarizeCooperative`, `summarizeDirected`, `sideHelp`), from each
  participant's `synergyBoost`, which the group card, the conflict tracker and contest cards read from the actor.
- Caustic: `effect` `freeTricks` `["cheapShot"]`, a set of tricks that cost the attack nothing (no −4, no wider
  error range), as Autofire Mastery's `["burst", "twoShotBurst"]` does for the Burst trick's error range. Suit: `effect` `freeBribe`, which the bribe
  prompt reads from `ruleEffects` in the situation context. Grifter: `action` with `pockets`, which has the GC's
  client roll the targeted NPC's Table 7.16 pockets with +4 (20 at most). Special Ops: an action that only posts.
- Reliable and Rowdy: their later class skills are `classSkill` grants with `levels` naming the Career Level they
  come at (`grantArrives`). They count, and wait to be chosen, only from that level, and price only that level's
  ranks and later. Level mode lists the picks a level brings (`grantsToChoose`) in its skills step, and blocks on
  them.
- Left as notes, for the GC: Clergyman's religion, and Test Subject's approval of its NPC qualities (M138 plays the
  four that were notes: alternate identity, augmented, hulking and natural attack). Financier's 20%
  became the `cashInBonus` effect in M41.

**Sheets.** The Feat Abilities panel lists the Talent and Specialty above the feats when they have buttons or
reminders. An origin's item sheet lists its rules under its grants.

**Owned copies.** `syncRules` brings Talents and Specialties up to their pack entry by `rulesVersion`. It keeps the
player's choices on the grants that match (`keepGrantChoices`), and finds a copy with no compendium link by name, as
the sample NPCs' are. The parse stage keeps an origin's `rules` and `rulesVersion`.

## Wealth and standing (M41)

What an agent's Wealth, Reputation and Net Worth do in the field and between missions (p217, p222–224, p400). The
pure parts are in `module/rules/wealth.js` (`redistributeWealth`, `reserveItemCash`, `withBonus`, `SALES`,
`saleStartingPrice`, `saleWealthLoss`, `canAffordPick`) and `module/rules/gear.js` (`pickPrice`, `LIQUIDATION`,
`saleLoss`, `caliberRecord`, `caliberMoved`).

**Stored.** Wealth points given up for good count in `system.wealth.liquidated`, which unspent Wealth subtracts: those
liquidated, lost to a sale, or lost moving Wealth. `system.wealth.sales` counts the Possessions and personal Common
Items sold this mission (`{mission, possessions, commonItems}`, reset when the mission number changes).
`system.gear.sold` lists mission gear and mission Common Items sold, with the Reputation and Net Worth each costs. It's
a mission gear field, so End Mission charges it and clears it. The world setting `caliberChanges`
(`{mission, peak, roseScene}`) records the highest Caliber this mission and the scene it last rose in. It goes stale
when the mission number changes.

**Cashing in** (`module/actions/wealth.js` `liquidateAgentWealth`, the Wealth banner's sack icon). One dialog takes a
Wealth statistic, the agent's Reputation or Net Worth (by allegiance, positive only), or Reserve Common Items (not while
burned). Each Reserve Common Item rolls its own d20. The money goes to the cash ledger. A Financier's `cashInBonus`
(an actor-scope `sum` effect, read from `system.featEffects`) adds its percentage, rounded up, to Reputation, Net
Worth, Reserve Common Items and a Request for money, but not to Wealth points.

**Moving Wealth** (`moveWealth`). 2 points from one statistic buy 1 in another. The point lost goes to `liquidated`.
The dialog says it's between missions, but nothing enforces that, as no state marks the gap between missions.

**Selling** (`sellAsset`, `completeSale`). The Sell dialog lists the home, every gear item with a pick, and both kinds
of Common Item. The kind comes from the pick source: `possession`, `lifestyle` (the vehicle), any other source (mission
gear), or none (treated as a Possession). The street value is the item's price, or the typed one for the home, Common
Items (capped at $250) and gear without one. How soon it must sell sets the starting price. The dialog then rolls
Streetwise/Haggle with `cardExtra.sale`. The Haggle situation (`module/actions/cash.js`) skips its questions for a sale,
and its Apply calls `completeSale` once the deal is made and the money is in. That lowers Lifestyle or Possessions
now, or adds the item to `gear.sold` to be charged at the mission's end, then removes the item or tag. Items go with
what's attached to them (`removeGear` in `module/actions/gear.js`, shared with returning mission gear).

**Picks with Reputation or Net Worth** (`module/actions/field-picks.js` `buyPickWithStanding`). The dialog offers only
the Calibers up to the mission's that the agent can pay in full. The Tools limit a Faction agent's choice. The card
rolls Table 4.5's delivery time and carries a `standingPick` flag. The GC's "Deny and refund" marks it refunded, then
gives the cost back.

**The Caliber** (`raiseCaliber`, `lowerCaliber`, the GC panel's Raise and Lower). Both update `caliberChanges`
first. Gear warnings measure mission picks against the peak (`peakCaliber` into `deriveLoadout`), so gear picked
before a fall stays legal. Requests and Reputation picks read the current Caliber. A rise still gives the GC 2 dice and
each player agent their Reserve. `endScene` (`module/actions/scene.js`) passes the scene that ended to
`offerGearSwap`. When the Caliber rose in it, a card with a `gearSwap` flag offers each owner a swap while the next
scene lasts. `swapGear` turns in one piece of mission gear (not a team pick or an origin's item) for a new pick from
its category, up to the mission's Caliber and the Tools, and rolls a Request's delivery time.

**Teammates' dice for a Request** (`module/actions/request-dice.js`). The Request dialog gives every other player agent
with dice a `team-<id>` field. The dice paid must come to the Caliber, unless the Request is free or for money.
`teammatesPay` asks each teammate in turn through the `requestDice` query. The answer comes from their player's client,
or the GC's when no player of theirs is on, as `answererFor` picks for a stand off. That client confirms, then spends
from its own agent. A refusal refunds those who already paid, and the Request goes no further. Teammates pay before the
requester, so the requester's refund is the only local one.

## Gadgets, vehicle upgrades and qualities as data (M42)

### Gadget Mechanisms (p280–283)
**What an entry holds.** Every Mechanism in the gadgets pack has rules (rulesVersion raised), except the hidden turret,
which is the vehicles'. `mechanismKind` (`module/rules/gadgets.js`, pure) reads which Mechanism an entry is from its
name, whether it needs switching on (Table 4.10's †), whether it's used rather than left on, what's chosen when it's
requested, and whether it's one of the miniature's options. An owned Mechanism stores that `choice` (and a Sensor
mask's `secondChoice`), and `lost`.

**Rule sources** (`module/rules/gear-rules.js`):
- `gearEntryOf` gives a Mechanism `housedIn` and `pick`. One housed in an owned item is in use only while that item is;
  one in a Common Item, while it's carried.
- `heldGear` passes the choice as the source's `pick`, so `@pick` in a rule's `when` or `target` names the attribute,
  skill or resistance chosen. `ruleProblems` takes `"@pick"` as a derived target.
- New derived targets: a resistance to each damage type but plain lethal (`fireResistance`, `acidResistance`…).
- `MechanismModel#idle`: a † Mechanism that's left on (Defense boost, Skill boost, Flight…) is idle while it's off, so
  its rules don't apply. A timed one switches with its battery (`togglePower`, now a half action for a Mechanism); one
  with none, with the gadget's own button.

**The gadget** (`gadgetOf` in `module/actions/gadgets.js`; `gadgetNumbers`, pure):
- The Mechanisms sharing a Housing. Its Knowledge DC is Table 4.66's row, less 2 a Mechanism beyond the first, plus
  each Disguised gadget's Power Rating, halved while a miniature is out. Its Damage save is the Housing's listed save
  (a gear item that prints one) or the Size row's, plus Durable gadget and Damage save boost.
- Both show in the "In play" part of each Mechanism's and the Housing's sheet. The item-saves dialog lists a gadget
  once, at its save.
- A failed Damage save on a Housing with Mechanisms, or on a Mechanism, is the gadget's (`preUpdateItem`): the
  failures come off the update, and `loseMechanisms` loses 1 random Mechanism each. The Housing is destroyed with
  the last.

**In play** (`registerGearPlay("gadget")`):
- Attack: a `gadget` weapon category (Dex, no proficiency, no untrained penalty, never held in the hands) carries the
  attack. Firing makes or updates a weapon item flagged with its Mechanism (`gadgetAttack`: its dice of the chosen
  type, the left Rng number as its increment, or a cone or radius blast with the right number, at 1 or 2 less Power
  Rating). `rollAttack` sends a gadget weapon through `fireGadgetWeapon`, which spends the use first, gives it back if
  the attack is called off, and destroys the gadget after a blast. A cone blast's weapon carries a `coneBlast` effect
  rule bound to it, which `attackArea` passes to `areaKind` as `cone`, the same cone as beehive rounds'.
- Healing heals the targeted character, or the user. Regeneration cures a critical injury the user picks, with its
  condition. Another owner's character goes through the GM (`QUERY`).
- EMP: every electronic item (a Mechanism, an Electronic pick, a computer or program, or anything with a battery) on
  the tokens within reach shorts out without a Power Rating, or on a d10 at or above it, unless an EMP hardening
  Mechanism names it or its Housing. A shorted item is broken.
- Skill check: posts a check card at 4 a Power Rating, with no result cap and the check's own error range.
- Self-destruct loses every Mechanism and destroys the Housing. A miniature is readied or put away with a full action.
- Invisibility (aimed at its wearer) keeps the invisible status in step while it's on. Silence is a check situation on
  every Notice and Search check aimed at the silenced character when walls hide them (`wallCover` 4). A Sensor mask
  lowers a security sensor of its types against its wearer in `senseCharacter`.

**Miniatures** (`miniatureChanges`, pure; `applyMiniature` in `module/data-models/gear.js`): an owned item a Gear pick,
miniature Mechanism names gets Complexity +15/+2, half its weight as `carriedWeight` (which the load reads) and half
its battery, Recoil +5 in a smaller Housing, and the Battery life and Power Rating boosts in the same Housing. It
reads its siblings' source data, since they may not be prepared yet. The actor maps its miniature Mechanisms by the
item each names once a preparation (`SpycraftActor#prepareEmbeddedDocuments`, `miniatureMechanisms`), so each item
looks itself up rather than searching the rest.

**Still left to the GC:** Flight's movement, Hologram, Chemical transfer, Voice control, X-ray vision, Weather control, Proteus modification, Media-safe, Ahead of its time
and Upgraded, all as notes; what an EMP does to a vehicle; a miniature Common Item's columns.

### Vehicle upgrades and qualities (p247, p294–298)
**Upgrades as data** (`module/rules/vehicle-upgrades.js`, pure). The 33 vehicle upgrades of Table 4.28 and the
hidden turret Mechanism carry rules (rulesVersion 1). Their "item" effects are new `EFFECTS` keys:
- Ratings: `vehicleAcceleration`, `vehicleTurning`, and `groundTurning` (an emergency package's, for ground vehicles
  only).
- Speed and fuel: `vehicleTopPercent` and `vehicleFuelHours`.
- Damage save: `vehicleSave` and `vehicleSavePercent`.
- Weapon mounts: `firmpoints` and `hiddenHardpoints`.
- Tires and boost: `tireTurning` (run-flat), `raceTires` and `accelerationBoost`.
- Qualities: `gainQualities`, which may name "@choice".
`UpgradeModel` has a `choice` field (camouflage's terrain, weatherproofing's hazard), shown on the upgrade's sheet.

**Deriving a vehicle.** `deriveVehicleStats(system, upgrades)` parses the columns. `upgradedVehicle` then applies
each upgrade in sheet order:
- top MPH: a rise is rounded up and a fall rounded down, and cruising MPH never passes top;
- qualities: an opposite cancels both, and redundant systems' locations add up;
- unpowered: Acceleration stays at 5 or less.
The printed `qualities` stay. `upgradedQualities`, `printedQualityList`, `mounts`, `tireTurning`, `raceTires` and
`hasBoost` are derived. What goes in:
- An agent's vehicle item takes the upgrades installed in it and the Mechanisms housed in it (`vehicleUpgradesIn`).
- A vehicle actor takes the vehicle upgrades and Mechanisms dropped on its sheet. The new Upgrades and Mechanisms panel
  lists them with their choice and any misfit, and refuses other items.
After its harm, a vehicle actor adds a VTOL trim (`vtlShift`) and a running boost (`boost`), unless it's immobilized.
A muscle-powered vehicle's Ratings and MPH come from the actors aboard (`musclePower`).

**Mounts** (p283, p295–296, p299):
- `vehicleWeaponSpots`: 1 at Medium, 3 at Large and 3 more a Size after.
- `mountWeapons` puts hardpoint-mounted (HDM) vehicle weapons on hardpoints, then hidden hardpoints, then spots. One
  installed with reloads (the weapon's `hardpointReloads`, a select on its sheet up to its `fullReloads`) takes its
  derived `hardpoints` from the open and hidden hardpoints together, never a spot. Other vehicle weapons take spots. Personal weapons need a firmpoint, and only machine guns, grenade launchers and missile
  launchers take one (`FIRMPOINT_CATEGORIES`).
- `vehicleGearProblems` feeds the agent's gear summary (`vehicleMounts`) with warnings: `vehicleMounts.<reason>`,
  `vehicleUpgrade.<reason>` from `upgradeMisfit`, and `turretHousing`. `inventoryEntry` passes the vehicle's,
  weapon's, upgrade's and Mechanism's fields it reads.
- `module/actions/vehicle-upgrades.js` refuses a weapon's `installedIn` change that doesn't fit (`preUpdateItem`). A
  weapon put on a firmpoint charges a full action in a fight and posts a note.

**Qualities** (`module/rules/vehicle-qualities.js`, `module/rules/vehicles.js`):
- The driver's Maneuver rules (`maneuverRules`, via `aboardVehicleRules`) now carry:
  - Table 4.71's untrained penalty (`VEHICLE_CATEGORIES`, `untrainedManeuver`), eased by forgiving and deepened by
    unforgiving, or a note for trained only. `untrainedDriver` reads ranks and the Drive focus.
  - The error cost: dependable +1, forgiving +1, unreliable −1 (`maneuverErrorCost`). This is a check-scope
    `errorCost` effect, which `ruleCardFields` puts on the check card.
  - A boost's +1 error range.
- Those aboard get poor visibility's penalty on VIS checks (`visibilityRules`) and the roll rules of the upgrades on a
  vehicle actor (a custom appearance).
- `vehicleHazards` eases weather penalties by 2 for stabilized.
- `signatureDefense` takes `jamming`: Size steps along Table 4.75's rows (`grownSignature`). `signatureOf` passes
  them while the gear is on.
- Crashes: `crashDcFor` adds uncomfortable's +5 unless the vehicle is open. `crashOccupantDamage` takes `trap` (+1 a
  die). An open vehicle posts a lethal damage card per occupant by its cover (`OPEN_CRASH_DAMAGE`).
- `planVehicleDamage` takes `tireTurning`, `tracked` (half damage for the tire's save) and `groundEffect` (flotation
  doubled).
- `applyResult` skips a result that redundant systems ignore, records it in `redundantSpent` (cleared by the sheet's
  Repair) and gives it back on a reroll.
- `vehicleCritical` takes a forced `result` (race tires' traction).

**In play** (`module/actions/vehicle-upgrades.js`, the vehicle sheet):
- `triggerBoost` rolls 1d4; a natural 1 sets `boostEmpty`. `refillBoost` refills it.
- `toggleJamming` charges the driver up to a full action and notes the half actions.
- `trimVtl` refuses an untrained pilot and charges a half action.
- `vehicleRound` lowers each boost by 1, rolls fire suppression's 1d6 on a burning vehicle as a note, and gives a
  moving vehicle on race tires a traction result in terrain that costs Maneuver checks.
- The sheet shows the mounts, the upgraded qualities and reminders for the qualities the GC runs (`REMINDER_QUALITIES`).

**Readings:** see `docs/rules/gear.md` ("Vehicle upgrades and qualities").

**Still left to the GC** (race tires' Turning by surface and snow tires' off-road in snow are built since M146):
- factory-only upgrades, convertibles' car types and Rough-field capability;
- comfortable and uncomfortable overland travel, dual controls, life support and living quarters;
- sensors' searches, wind power and permanent weapons (WPN) (gliding's multiplier is on the sheet since M145);
- a firmpoint gunner's 1/2 cover;
- when a hidden hardpoint's weapon gives itself away.

### Weapon qualities, ammunition and thrown weapons (p303–304, p314–323)
**Rules** (`module/rules/weapon-handling.js`, pure):
- `weaponAttackTime`: a Standard Attack with a missile or rocket launcher, or a vehicle's artillery gun, bomb, cannon,
  torpedo, missile or rocket launcher, takes a full action (p299–300, p316–317). Vehicle machine guns, flamethrowers and
  grenade launchers keep their personal rules.
- `rangeStep`: −3 an increment past the first for mortars and rocket launchers, a vehicle's among them (p300, p317).
  `rangePenalty` (`module/rules/combat.js`) takes the step.
- `readiedSingly`: hand grenades (HG) and molotov cocktails and thrown bombs (MG) are readied one at a time (p306).
  `afterThrow` gives the stack's count and name once one is thrown.
- `CALTROPS` and `caltropsSpeed` (p307), and `CALTROPS_SPEED_FLAG`, the actor flag holding the scene count of a failed
  save.
- `mountsFor`, `mountedPrice` and `mountedStreetValue`: a towable weapon may come towed for 25% more, a
  tripod-mountable one on a tripod for 10% more, rounded up (p304).
- `hardpointsNeeded`: a hardpoint-mounted weapon takes 1 hardpoint and 1 a full reload installed (p303), derived on
  the weapon as `hardpoints` for the vehicles' mounts. `fullReloads` counts an internal supply's loose shots in whole
  fills (a 4S4 launcher has 1).
- `qualitiesRequired` and `missingQualities`: an upgrade "for any firearm with the TBR quality" needs it (Table 4.60).
- `vehicleDefense` takes `antiAircraft`: an anti-aircraft weapon's attack on an air vehicle gets no Defense from its
  Acceleration lead (p291, p303). The Turning lead stays.

**New effects** (`EFFECTS`, attack scope), on the weapons pack's entries (rulesVersion 2): `flurry` (darts 2,
shuriken 3), `noStrengthDamage`, `sneakFlat` (1 point a sneak attack die), `hitStatus` (a net's held), `hitTrip` (a
bola) and `squareOnly` (caltrops). The AIR quality becomes an `antiAircraft` effect bound to its weapon
(`qualityRules`, `module/rules/gear-rules.js`), and a gadget's cone blast a `coneBlast` one. The launchers', missiles', mortars' −3 and grenades' readying notes are gone; the
mortar keeps "open sky", and backblast stays a note.

**Ammunition** (`AMMO_KINDS`, p322–323): low-explosive's `singleFailure` (a hit's `blast` is off, so a target fails at
most 1 Damage save), non-lethal's `lethalOnError` (2 dice), and shot's `sharpshooter`, which `roundEffects` turns into
Sharpshooter Basics' `coverStep` and `halveSizeDefense` for an attacker without the feat (`SHOT_FEAT`, read by
`ammoProfile`). A flash-bang round's own flash and bang damage does what a flash-bang grenade does, so its reminder
is gone; tracer and white phosphorus keep shorter ones.

**In attacks** (`module/actions/attack.js`, `attack-estimate.js`):
- `recordAttack` charges `weaponAttackTime`'s full action. `weaponRange` returns the weapon's `step` (`rangeStep`),
  which the range penalty, the increments feats read and the targeting estimate use.
- `defenseFor` reads the attack's `antiAircraft` effect (the weapon's AIR quality, through `qualityRules`) and passes
  it to `defenseAgainst`.
- A `flurry` Standard Attack uses that many shots and posts that many cards, the extra ones with no shots of their
  own to give back. `damageFor` drops the Strength damage and makes sneak attack dice flat for `noStrengthDamage` and
  `sneakFlat`.
- The card carries `hitStatus`, `hitTrip`, `lethalOnError`, `noDamage` (a net or caltrops: no Roll damage,
  `damageDue` in `module/rules/check-card.js`) and `rangeIncrement`, which a deviating miss reads once a thrown
  grenade is gone.
- With caltrops (`squareOnly`) a targeted attack is refused: they're thrown at a square.

**In play** (`module/actions/weapon-handling.js`):
- `hitControls` (card controls) give a hit attack card a net's hold (statuses added on the GM's client when the user
  doesn't own the target, `QUERY`) and a bola's trip. The trip posts a `maneuver` contest for Trip, then a check card
  for the acting side whose result is the attack's, with the bigger side's Size bonus; the target rolls Acrobatics from
  the contest card, and `resolveManeuver` does the rest (sprawled, or the thrower flat-footed).
- An erring attack with `lethalOnError` gives the GC a button that spends 2 dice (the target's own, or its holder's
  for an animal partner, unless the GC runs it, `gcRuns` in actions/action-dice.js; otherwise the GC's) and turns the card's damage, and its damage card's if not yet applied, to lethal.
- `afterThrown` (the `after` attack step "thrown"): once an agent throws a grenade, molotov cocktail or thrown bomb, the stack is one fewer (the item
  goes with the last), and the weapon is stowed again. An NPC's is just stowed. Drawing one (`chargeHandling`,
  `module/actions/readiness.js`) always costs its half action, never Incidental.
- Caltrops: `areaKind` makes an attack with the `squareOnly` effect a `caltrops` area (whatever the item is called;
  `attackArea` passes the attack's effects), placed on a hit or deviated on a miss like a gas grenade, and
  `dropCaltrops` puts a square Region there (flag `caltrops`), unless one is already there. `moveToken` on the
  active GM's client rolls the Reflex save (DC 12) for whoever steps into the square; the save's `caltrops`
  consequence deals 1d4 lethal and sets the flag. Agents' and NPCs' derivations take the Speed off as `hampered`
  while the flag's scene lasts, and `PERIOD_HOOK` works the slowed actors out again.
- A towable or tripod-mountable weapon's sheet has a Mount select (`system.mount`); `mountedCost` is what the
  agent's upgrades pay for it, and the summary shows the price.
- `deriveLoadout` warns of an upgrade installed in a weapon without the quality it's made for
  (`spycraft.warnings.upgradeQuality`); the inventory entry carries the upgrade's `availableFor`.

**Readings:** see `docs/rules/gear.md` ("Weapon qualities, ammunition and thrown weapons").

**Still left to the GC:** backblast giving a position away, a threaded barrel's suspicion, a tracer's shooter being
found, white phosphorus that won't go out, a mortar's open sky, dropped caltrops being picked up (the Region is
deleted), whether a net or bola that missed is recovered, and the targets of a flurry's second and third attacks.

## Feats and class abilities, second pass (M44)

M44 wrote the 102 feats and 109 class abilities that were only notes. Each area added a block of EFFECTS keys to
`module/rules/feat-rules.js`, under a `// M44 (<area>)` comment. Notes are left only for what the GC settles.
`tests/rules/feats/m44-*.test.js` spot-check the entries, and `tests/foundry/m44-*.smoke.js` the flows.

**New rule fields that any area may use:**
- `eachOption`: a rule or grant that counts once for each option chosen, with the option's key in place of "@option".
  An example is Ph.D.'s synergy with each skill picked.
- `box`: rules of one source that share a box are offered as one dialog box. Short Con's error range and time are
  ticked together.
- An `action` rule's `when` is now checked, and an action is refused when a condition is known to fail
  (`spycraft.featRules.notNow`). `dice` costs action dice, and `finalAttack` opens the attack dialog for a final attack
  from a feat with a ready weapon that meets `when.armed`. Closing the dialog refunds both.
- New conditions:
  - `disposition`: a targeted NPC's grade toward the roller.
  - `knowledge`: the roll is a Knowledge check.
  - `targetVulnerable`.
  - `attackerStatus`: what a Defense rule reads.
  - `driving`: the category, movement or motion of what the character drives.
  - `conflictPrompt`.
  - `gearCategory`: the category a Request asks for.

**How checks roll.** These check-scope effects are read by `rollSkillCheck`:
- `activeMode` makes the check active, passive ones too (Keen).
- `rollTwice` rolls the d20 twice and keeps the better, naming both on the card.
- `mayTake`, `take20Error`, `take20NoCap`, `take10NoDouble` and `take20Time` open taking 10 or 20 where the check's
  entry bars it, widen taking 20's error limit, lift its cap and change its time.
- `timeScale` multiplies the check's time.
- `taskChallenges` cuts the Challenges a Complex Task posted for the character needs, to 1 at least
  (`taskChallengeShift`).

`module/actions/check-feats.js` handles what happens on the card:
- it rolls a card's `freeBoost` die into it (…I Know What I'm Doing);
- it gives `errorDie` dice when an opponent activates the roller's error (School of Hard Knocks);
- it offers a Generous teammate a boost button (`boostOthers`), paid from their own dice, once a roll however many Pointmen there are (p41; M148), on check cards and damage cards.
  The GC's change query takes such a boost only from the asker's own agent holding it, on an agent's card the helper
  can see.

Boosts count their lowest die as `lowDieValue` when that's higher (Calculating). In a team check, a member whose
`teamStandIn` names the skill rolls for the team when their bonus is higher.

**Checks aimed at a character.** A character's rules may change checks others aim at them, the way a target's
`defense` rules change attacks:
- `against` modifiers (bonus, threat, error, cap) and `against` effects (`aimedPassive`, `aimedTime`);
- `againstRules` (module/actions/feat-rules.js) reads them from the target, with the check's skill, key, attribute and
  tags. Only what certainly holds counts.
- `rollRules` takes the check's `target` and merges its `against` rules into the roll's own modifiers, threat, error,
  cap and effects, so every check entry point gets them. The target's rules are never offered or spent.
- The skill check dialog, quick checks and Knowledge checks pass their target. Quick checks include an opposed Sense Motive
  and a detection observer, which is now aimed at the hiding character. Knowledge checks read the user's target.

**Hiding.**
- `tableRows` changes a table's rows as `readTable` reads them (module/rules/dc-tables.js `changes`), by the table's key:
  `characterDetection` and `itemDetection` for Table 2.25, any DC table by its name.
- `crowdSynergy` asks the detection window for the people around the character and gives the crowd's Size Rating as a
  situation `synergy`, which is typed, so the best counts.
- `crowdInvisible` and `hiddenInvisible` make Apply give invisible to a character who escapes every observer.
- `dropTags` takes FLT, DSP, HDO or VIS off a check, and `languageCap` softens the no-common-language cap.

**Dispositions.**
- `worseningCut` and `worseningUndone` soften worsening shifts toward the character (`softenedShift`), in social checks
  and automatic shifts.
- An action's shift may last the scene (`shiftLasts`), reach the whole team (`shiftTeam`), go either way
  (`shiftEither`) and stop at a grade (`shiftCap`).
- With no target, a shift action is still taken, on a character the GC has no actor for. The player can name the
  character (`askWhom`), the dice and the use are spent, and `untargetedShiftText` posts the shift for the GC to apply,
  with the limits the system can't track (p459). A target that isn't an NPC is still refused.

**Combat actions, odds and the side.** A feat that makes an action cheaper is an `actionTime` effect,
`{actions, time, dice}`, with its own `uses` and `when` (module/rules/action-time.js). `takeAction`, `recordAttack` and
`beginAction` take the action's key, and `actionTimeFor` picks the cheapest such rule with a use left:
- one that certainly holds and costs no dice applies at once;
- one that can't be told, or costs dice, is asked about.

Feats that reach the whole side (module/actions/team-rules.js, module/rules/team.js) count as teammates everyone on the
holder's side who is still in the fight (`inFight`: not dead, dying, unconscious or helpless). One reading serves them
all: `sideOf` gives the side (a fight's combatants, or the scene's tokens), `effectNow` reads one effect from an
actor's rules with their `when`, and `sideEffect` merges it across the side (`mergeSide`: any, max, sum or set). "Who can see or hear
you" is left to the GC.
- `sideCountsDouble` and `sideNeverOutnumbered` change `oddsFor`.
- `sideNeverFlanked`, `sideCover` and `flankInCqb` change `targetSituation` and `flanking`.
- `roundInitiative` raises the side's counts as the fight starts and at each round's end.
- `combatStartDice` hands out dice as the fight starts.
- `ambushRounds` keeps an ambush's sneak dice for rounds past the surprise round.
- Numerical advantage now counts flat-footed characters.

Maneuvers read `threatenStress`, `impressFor` and `safeDisarm`, and token moves read `moveAway`.

**Attacks, Defense and damage.**
- Attacks:
  - `attackTwice` rolls the d20 twice, and `diceCost` spends dice before the card posts.
  - `threatMaxDamage` makes `damageFor` keep a `maxFormula` (the weapon's dice maxed, bonus dice still rolled), which
    `rollDamage` uses on a threat not activated.
  - `hitInitiative` adds to the Initiative Count on a hit, through the card's `hitFluid`.
  - `noFinalPenalty` waives a final attack's penalty and Initiative cost, and `keepFlatFooted` keeps a subdued target
    flat-footed.
  - A `damageScale` below 1 scales the whole damage, rounded up, to 1 at least.
- `onHit` rules may land only on a threat left unactivated (`on: "unactivated"`), or only when the hit cost a special
  character vitality or wounds (`hurt`). A `tradeoff` with `trade: "sneak"` gives up sneak attack dice for threat range.
- Defense: `keepDex` keeps the Dex bonus when flat-footed is all that makes a character vulnerable, and `neverFlanked`
  turns flanking off against them.
- Damage taken:
  - hits.js reads the target's `lethalToSubdual`, `consciousAtZero` and (while driving) `rideOn`.
  - `stunNauseates` swaps stunned for nauseated wherever a status is added (`addStatuses`, rules/conditions.js
    `CONDITION_SWAPS`), so every stun source swaps; a condition given by hand from the sheet doesn't.
  - Damage cuts by type go through one `cutHit` in `applyDamage` (rules/hits.js `DamageCuts`): a character's own
    `collisionCut` and `fallingCut`, a vehicle's crew's (`crewEffects().cuts`). Hits carry their `dice`, so a cut takes
    points off each die; the fall card cuts its own dice exactly.
  - The save consequence `fatal` drops a special character to −9 wounds.
- Out of combat: healing takes a rate (`healingRate`), and jumps a percentage and no height limit (`jumpBonus`,
  `jumpUnbounded`).

**Vehicles, mounts and chases.** `module/rules/vehicle-feats.js` and `module/actions/vehicle-feats.js`:
- A character's `driving` reaches every roll's context, the agent's and NPC's derivation and a chase side's effects.
  `driving` is the category, movement and motion of what they drive, and null on foot. Drivers are worked out again as
  vehicles change.
- A conflict check reads its conflict, role and prompt. A check outside a conflict reads `conflict: null`, so its rules
  drop instead of being asked.
- `roomEase` lets a side read tight Room as close and close as open, for its Crisis DC and top MPH bonus.
- `tableRows` changes a Chapter 2 table's picked rows (`as`, `dcMod`, `error`).
- A vehicle reads its crew's feats when it takes damage (`vehicleCrewEffects`).
- Conflict moves are action rules with `conflictMove`, run by the GC's `featMove` handler: a call before the reveal,
  Photo Finish, and `lockNext`/`locks` on last round's Strategy. `preyEscape` ends a chase at resolve.
- `familiarize` and `soupUp` keep It's All Relative's and Soup Her Up's progress as flags.

**Building, contacts and lent feats.**
- Bonus skill points (`bonusSkillPoints`) belong to no Career Level. `spendSkillPoints` spends them on a short level's
  cross-class ranks first, 1 rank a point.
- `allClassSkills` makes every skill a class skill for its class's levels from a class level on.
- `maxFirst` warns when a level buys other ranks before a skill reaches its maximum.
- A `forte` grant keyed "any" is a pool of fortes.
- A feat's two "lowest" grants raise different attributes.
- A class ability's `feat` grant may name the option the feat takes (`featOption`). `unmetFeatOptions` warns until it's
  taken.
- `slots: "once"` asks for one pick however often the ability is gained.
- The grants schema now has a `minLevel` field, so owned copies of a class keep it.
- An action's `contact` part adds a contact to the Dossier, stamped with the rule ref. A Contacts feat's associate is
  favored, and the agent warns until it's added (`contactsOwed`).
- A lent feat is a copy on the borrower, temporary and waived, with the flag `lent` {per, until}.
  - It counts only in its session or combat (`lentInForce`), and the GC's client deletes it on `PERIOD_HOOK` and
    deleteCombat.
  - Professor and Trailblazer lend through an action's `lend` part, and Fire Team's `combatFeats` go to the side as
    round 1 starts.

**Gear.** `module/rules/gear-feats.js` reads what feats do to the character's own gear, from `system.featEffects`:
- `signalBoost` and `electronicRange` change `pickUpSignal` and the jammers on a path.
- `possessionSave` applies in the item-saves dialog.
- `devicePower` and `trapPerDie` apply to the agent's own Security Devices.
- `codePowerCut` and `cipherPower` apply to codes.
- `extraMechanisms` adds to a Housing.
- `dossierPower` and `coverCut` apply when a cover identity is looked into.

Two action parts are in `module/actions/gear-feats.js`:
- `boostItem` puts a boost on a chosen computer or cover identity for the scene or mission, kept in the item's
  `powerBoosts` flag, which `GearModel` adds to its Power Rating, to 10 at most.
- `shareCover` copies a cover identity to each teammate, 1 Power Rating lower.

**Gear feats in M41's code.** M41's code reads the gear feats through gear-feats.js's `requestFeatures`,
`pickFeatures` and `missionFeatures`.
- The Request check works out the requester's "request" effects twice:
  - before the dialog, to offer Caliber V (Total Control), a code or software choice (Master Key, Cryptographer), the
    feat toggles (`ruleToggles`, as every roll dialog), Local Hero and Technophile's bought success
    (`gearAutoSuccess`, scope "fieldGear") among them;
  - after it, with the chosen `gearCategory` and the ticked boxes, for Priority Request's bonus and the rest. Money has
    no category.
- Halls of Power rolls the requester's spent dice into the result. A code's or software's lowered Power Rating sets the
  DC by the lowest Caliber that reaches it (`codeRequestCaliber`). A Gear check may buy its success too, through the
  same "fieldGear" toggle.
- `deriveAgent` hands the "picks" effects to `deriveLoadout`:
  - Extra Gear adds class picks;
  - Favored Gear adds a Possession slot;
  - Utility Belt adds Reserve Common Items beyond the Wisdom limit;
  - Micro-Miniaturized adds a Mechanism per Housing.
- Raised picks use the pick mode `up`, 1 Caliber higher. Their number is limited by category, with "any" counted last.
  At Caliber V they turn into the starting dice in upgrades.
- At mission's end and for exposure:
  - Career Agent goes through `standingReward({career})`, and Shadow Cabinet through `exposurePenalty({halved})`.
  - Circumstantial Evidence makes a cover identity an immunity in the resources gear play.
  - War Chest is an action part, and Improved Fortune is added in `startSession`.
  - Improved Fortune doesn't reach `@startingDice`, since an agent's derivation doesn't see its teammates.

## Conditions in play, second pass (M46)

**Table entries.** `CONDITIONS` (`module/rules/conditions.js`) gains five effect keys, which `conditionModifiers`
gathers like the others:
- `noChecks` holds check keys, and `checkConditions` blocks them when given the check's key. `conditionChoices` and
  `rollQuickCheck` in `check.js` now pass it.
- `barredActions` holds ACTIONS keys, which `beginAction` refuses (`actionBarred`).
- `finalAttacks` is the lowest limit held, Infinity for none.
- `noHold` is a flag.
- `rage` is "opponent", or "character" when frenzied.

Mute, nauseated, enraged, frenzied, entangled, stunned and terrified carry them.

**`module/actions/condition-play.js`** holds the rest, with its pure parts in `module/rules/condition-play.js`
(`CALMING`, `OUT_OF_SIGHT`, `SCENE_ENDS`, `rageTargets`, `rageAttackProblem`, `invisibleHides`, `buriedAirMinutes`).
It registers these hooks at init, each on the active GM unless said otherwise:
- `createActiveEffect`:
  - posts the calming card (flag `calm`: `{actor, kind}`), whose button any user may press;
  - drops a stunned or terrified character's drawn weapons, except fitted ones;
  - starts a buried character's air (actor flag `buried`: `{airUntil, out}`).
- `deleteActiveEffect` ends the air record (and the held breath it forced), and an out-of-sight count.
- Check cards: a passed calming check (`calm` in the card's state) ends the statuses it names, and a passed
  Notice/Awareness check wakes a sleeper.
- `preUpdateActor` and `updateActor`, on the updating client: an update that raises vitality or wound damage, subdual,
  stress or scene damage ends sleeping and fixated.
- The clock tick runs out a buried character's air and gives them `holdingBreath`. `canBreathe` in `hazards.js` reads
  `buriedAirless`, so suffocation follows its usual course.
- At each round's start:
  - `hideInvisible` reads the combatant's `lastMove.last` and how far `lastMove` went;
  - `countOutOfSight` keeps the actor flag `unseen` (rounds by condition), with `inSight` (`map-reading.js`, walls
    between token centers) behind the `mapReadingSight` setting.

The rolling half lives in other modules:
- The calming roll is `rollCalming`. In a fight it charges a round for Tactics.
- `endScene` passes the actors it already swept to `endSceneConditions`.
- `attack.js` asks `finalAttackBlock` and `rageBlock` after its action limits. `rageBlock` gets the base damage types
  and the convert box (`convertsToSubdual`), the trick, and whether a non-sneak tradeoff was taken. A player is
  refused; the GC is warned.

**Combatant fields.** `movedLast` is set by a move (`exertion.js`) and cleared by any `actionUpdate`. `finalAttacks` is
counted by `recordAttack`. `roundEndReset` keeps `movedLast` as `lastMove.last` and zeroes both.

**Elsewhere:**
- `effectsAiming` (`actions/conditions.js`) adds blinded's Vision penalty and cap to a check aimed at an invisible
  character. `effectsToward`, which attacks use, is left alone: attacks already read invisibility in `sightDefense`.
- `drawWeapon` refuses while `noHold`.
- Smash's situation offers `buried:<uuid>` choices. Its Apply asks the rubble's Damage save bonus and removes buried on
  a failed save.
- Fearsome's frightened gets the NPC as its `source`, as captivating's fixated did.
- `SingletonApp.refresh` also re-renders a window still on its first render. Core registers a window in
  `foundry.applications.instances` only after that render has read its data, so a change arriving in between was
  lost. A player's Intel window could show nothing they'd learned.

## Talking across lines (M48)

**Rules.** `module/rules/talk.js` is pure:
- `REGIONS`, `regionKey` and `speakersShare` decide whether two characters can talk: a shared Cultures focus (an
  NPC's `region` counts as one), or under the Linguistics rule a shared language when both record some.
- `communicationTime` and `communicationResult` read Table 2.27.
- `innuendoReadings`, `keptInnuendo` and `keptOutcome` cover Innuendo.
- `mediationSide`, `mediationMinutes`, `mediationDc` and `mediationResult` cover Mediation.
- `sportsShift` and `sportsInjury` cover Sports.
- `LINGUISTICS`, `languagesInForce`, `linguisticsResult` and `linguisticsRefusal` cover Linguistics. The Linguistics
  Table is also a DC table (`DC_TABLES.linguistics`).

**Play.** `module/actions/talk.js` registers check situations, Apply kinds and card controls:
- Mediation's situation asks for the two sides (`chooseMany` over the scene's NPC tokens). It keeps
  `state.mediation = {minutes, sides}`, each side with its roller or crowd row. The GM's card buttons roll each side,
  `rollQuickCheck` for a team and a plain d20 for a crowd, and keep the results in the message flag `mediationSides`.
  Once both have rolled, `mediationDc` sets the card's DC.
- A Language-tagged card aimed at someone `needsCommunication` names offers its owner a Communication check. That
  targets the listener and opens the roll. Communication's situation fills in Table 2.27's picks (the listener's region
  first) unless the dialog's table was used. A critical-success card this scene against the same target is a rhythm
  (`inRhythm`), read back with `sceneCards`. The roll dialog's Language box (`check-tags.js`) asks `needsCommunication`
  too.
- Sports cards carry an Apply (`noDc`, so an opposed game still counts). It ends earlier showings' holds this result
  turns, asks the GC which onlookers watched, and shifts them through social's `applyShifts` as holds of kind
  "sports".
- Linguistics, under the `linguistics` world setting, asks the language and how common it is. It refuses one known or
  tried before, and keeps the try at once (actor flag `languages`, by `languageKey`). The Apply sets how long it holds,
  and a critical success adds it to `system.languages`.

**Innuendo** is a group-check mode (`GROUP_MODE_RULES.innuendo`: sender, recipients, and eavesdroppers added later):
- The Group Check window picks the message, which sets the card's `dc`, `grade` and `error`.
- `rollSkillCheck` adds `group.error` to each taker's error range.
- `postGroupCard` stamps `at` (world time) and `scene`, and fills `kept` from earlier exchanges this scene.
  `participantsOf` turns a kept result into an outcome against this DC, shown as "Kept (hidden)".
- `syncGroup` posts the GC's report once, when everyone has rolled (`reported`).
- The GM's eavesdrop button spends 1 GC die. It offers NPCs the sender can see when walls are read.

**Data.** NPCs gain `region` (one of `REGIONS`, or blank) and `languages`. Agents gain `languages`. Both sheets show
languages only under the rule (`languagesContext`), typed on one line like Interests.

## Gear in the field (M49)

**Rules.** `module/rules/field-gear.js` is pure:
- `weaponHandling` turns a weapon's "item" effects into `system.handling`: `readyTime` (1 half, 2 full),
  `readyCount`, `firstReadyCount`, `sights`, `bipodBrace`, `tripodBrace` and `assemblyActions`. The upgrades and
  the two mortars carry these as rules (`packs/src/upgrades`, `packs/src/weapons`), so `upgradeEffects` merges them
  as it does Recoil and qualities.
- `readyCost` and `readyCountChange` price readying a stowed weapon; `braceCost` a Brace with a bipod; `needsMount`
  says a heavy machine gun must be braced; `assemblyProgress` counts a mortar's half actions.
- `lightThrough` and `bestLight` read Table 5.14's light through low-light vision, night vision and thermal sight.
  Map reading then applies the level with `lightFor` as before.
- `armorConcealment` reads the Notice/Search DC column with the armor type and the armor's `under` field.
- `medicalKind`, `liquidSkinHealing`, `acidApplication`, `GRAPPLE_GUN`, `reelActions`, `flareShot` cover p285.
- `bruiseSpared`, `swimLoad` and `flightSuitTieBonus` cover p286–287's armor.

**Data.** Weapons gain `apart` and `assemblySpent`, gear gains `optics` (goggles' upgrades), armor gains `under`
(derived: `concealment`), and combatants gain `readied`. New effect keys: the item ones above, and the actor keys
`bruiseSpared`, `swimLighter`, `afloat` and `aircraftTieCon`.

**Play.**
- `readiness.js`'s `chargeHandling` prices a draw from a stowed weapon by its handling. It adds the `ready` fluid
  event, and remembers the weapon in `combatant.system.readied`. `readyForAttack` refuses an HMG that isn't braced,
  and a mortar that's apart.
- `combat-actions.js`'s `braceCombatant` asks about a flat surface when a drawn weapon has a bipod and the character
  isn't prone. `beginAction` takes a `time` override for that.
- `map-reading.js`'s `sightsOf` gathers low-light vision, goggles switched on (`power.on`) with optics, and the
  attacking weapon's sights. `lightDefense` takes the weapon (through `defenseFor`). `lightCheck` takes `aimedAt`, so
  thermal counts only toward a character.
- `module/actions/field-gear.js` registers a gear play section (medical gear, acid, the grapple gun, the flare gun,
  assembly) and a GM query for medical gear on someone the user doesn't own. It also registers a Notice/Search
  situation that puts `state.armorSpot` on the card, and the GM-only card action `armorSpot`
  (`armorSpotDue` and `changeCard` in `rules/check-card.js`), whose report is whispered.
- `hits.js` skips the bruise when `target.bruiseSpared` covers the hit. `resolveRound` adds `tieBonus` to tied
  results, which `conflict.js` sets for a flight suit's wearer piloting an aircraft in a chase. `applySwim` doesn't
  sink an `afloat` swimmer. The DC table button starts Table 2.24's load row from `swimLoad`.

## Conflict leftovers II (M50)

**Rules.** `module/rules/conflict-scenes.js` is pure:
- `chaseEdge`, `edgeLapsed` and `edgeBetween`: a chase round's Attack and Defense Advantages as a side's `edge`
  (+4, +2 and 1 more threat or error range a pick beyond the first), for 1 full round (p369).
- `SNAP_DAMAGE`: a failed brainwashing Crisis save's 1d3 temporary Wis and Cha (p372).
- `convertBonus`, `startLasting`, `nextLasting`, `grantLasting`, `romanceDue` and `romanceEnding`: lasting seductions,
  which play only the rounds given to them (p60, p379).
- `FIGHTS`, `outOfFight` and `fightOutcome`: what a Showdown's or Confront's fight decides (p380, p387).
- `earmarkedDice`, `EARMARKED_EVENTS`: the Prey's dice for the Predator alone (p379–380).
- `altitudeSmash` and `altitudeAfter`: Smash from altitude, and altitude kept in step with Smash (p367).
- A later interrogation of the same pair starts 2 lower: `interrogationStartingLead`'s `repeat` (p384).

`module/rules/intel.js` adds interrogation and seduction to the bars a Prey's win sets (p384, p390), and the
`cracked` and `converted` mission effects (`crackedEffect`, `crackedBefore`). `actionBudget` takes `chasing`: 1 half
action for a chase's drivers, pilots and runners while it runs alongside a combat (p367).

**What a conflict stores.** A chase side may hold an `edge`, and a chase's setup an `altitude` for each side.
`fight` is a Showdown's or Confront's fight: `{kind, status: "pending"|"running"|"over", combat, fighters}`, with
the fighters' UUIDs by role. `lasting` makes a seduction a lasting one: `{kind: "convert"|"romance", left}`, with the
infiltration it came from (`parent`) or the Subplot it plays out (`subplot`, `granted`). A held seduction's step is
`held`.

**Play** (`module/actions/conflict.js`, and `module/actions/conflict-scenes.js` for what happens outside the tracker):
- **Chase edge.** `advantages` sets the winner's edge, `resolve` drops it once the next opposed check is settled, and
  `nextRound` drops it after a Pause. `chaseRange` returns it as `edge`: `attackOptions` adds the Attack bonus, the
  attack adds its threat and error range, and `defenseFor` adds the target's Defense.
- **Step 4.** `chaseOperators(combat)` lists each side's driver, or its characters on foot, and `combatantBudget`
  gives them 1 half action.
- **Altitude.** The drawer has an altitude for each side. Changing one sets Smash from `altitudeSmash`. Smash set by
  hand on a side that doesn't fly an air vehicle is refused. Smash gained, spent or lost in play moves the holder's
  altitude.
- **Snap.** `resolvePrompts` hurts each participant who failed their own brainwashing Crisis save (`snap`, M123).
- **Convert.** Each Convert gives a round to the organization's seduction of the infiltrator, made the first time
  (`convertRounds`). The organization side is flat, at `convertBonus` of the infiltrated side's Ratings. When the
  organization wins, the infiltrator gets a `converted` effect, and `endScene` posts each such character a Will save
  against the bonus (the `converted` save consequence, which breaks it on a success). The infiltration's end ends its
  Convert with no winner.
- **Romance.** The Dossier's GC button (`subplotButton` → "romance") runs `playRomance`. It records the NPC on the
  Subplot if it has none, then the `romance` action starts the seduction (agent as Predator) or gives it one round
  when the Subplot has been active more missions than it has had rounds. The seduction's end completes or fails the
  Subplot (`endLasting`).
- **Fights.** Showdown or Confront sets `fight` pending, which holds back the next round. `startFight` has the GC pick
  a Showdown's foes (exactly 1 special NPC, from the organization's members or else the scene). A Confront's Prey
  gets a quick ambush (`grantAmbush` in `ambush.js`). A combat is made from the fighters' tokens on the viewed scene,
  if any. `settleFight` takes whether each role's fighters are all out: from the combat's deletion (`deleteCombat`,
  reading defeated combatants and statuses), from "As it stands", or from the GC's buttons. A Showdown survived adds
  2 to the Lead; lost, the Prey wins with dice. A Confront goes to the side left standing.
- **The Prey's dice.** `postEarmarkedDice` posts a GC note through `postEventBudget` (`events.js`, flag `eventBudget`) for a Raid, a lost Showdown or a
  failed late return. Its buttons bring a Surprise Chase, Surprise Combat or Wanted event on the Predator through
  `promptEvent`'s `budget`, as M47's surprise dice do.
- **Free Time.** The effect remembers its infiltration (`conflictId`). The Intel window's door button rolls Bluff
  (deception, which carries Bribe, Disposition and Language) at its DC. The card's GC Apply (`freeTimeLate` result)
  runs `lateReturn`, which spends the effect. On a failure the Prey wins the infiltration and gains dice.
- **Interrogation.** A Predator's win leaves `cracked`, which `rulesLead` reads. A Prey's win leaves a bar.
- A held seduction isn't anyone's running conflict for once-a-conflict uses (`conflictOf`, `conflictSideOf`).

**Readings of the book to know about:**
- A Showdown's foes are out when captured or killed, which is read as defeated in the combat or dead, dying,
  unconscious, helpless, bound or surrendered. A Confront where both or neither go down goes on.
- Smash is a point for each Lead point's distance (Table 6.2) of altitude above the other side, at least 1 once 200
  ft. above. Every Smash change is a change of altitude, so the holder's altitude follows it.
- A Convert's seduction pauses don't use up its rounds.
- A Raid gives its dice and holds the infiltration until the GC says how the escape went (M143).

**Left to the GC:** the mastermind only after a transfer to the
HQ, a Showdown's location and its squad's size, a Confront's Possessions only, how a Raid's escape is played out (its
result is the GC's Escaped or Caught since M143), a converted infiltrator's service, and the Romance NPC's appearance
each mission.

## Vehicle, gadget and senses leftovers (M53)

### Fuel on the clock and drone links (p227, p278, p294, p297)
- **Rules** (`module/rules/vehicles.js`): `fuelBurnRate(speed, cruise)` (2 above cruising), `travelFuelMinutes` and
  `rangeHours`, which reads the R/F column's days (×24), years (×8,760) and rounds ("2r", a minute each) and gives null
  for N/A, PD or a trailer's negative entry. `harmedVehicle` reads the range through it. `maneuverRules` gives a drone
  a −10 result cap beside its +1 error range (p127), unless the driver has Simulator Jockey.
- **The vehicle**: `fuelUsed` is a plain non-negative number, so a short clock tick's fraction of a minute counts.
- **On the clock** (`module/actions/vehicle-travel.js`, `registerVehicleTravel` from `registerVehicles`): an
  `onClockTick` listener on the active GC burns `travelFuelMinutes` for each moving vehicle through `burnFuel`, which
  now takes minutes per vehicle. `roundBurners` leaves out vehicles in an active chase and vehicles on a scene with a
  started combat, since rounds advance world time and already burn a minute each. The sheet's Travel
  (`travelVehicle`) asks for the time and MPH, then runs `runTravel` here or on the active GC (`vehicleTravel`
  query): it sets moving and speed, advances the clock, waits for `clockSettled()` (scene.js) and posts the card.
- **Drone links** (`DRONE_LINKS`, `droneLink`, `droneLinkStatus` in `module/rules/vehicle-qualities.js`;
  `module/actions/drone-links.js`): the link comes from the drone's name or a number in its quality ("DRN (radio
  4)"). `droneLinkNow` measures the driver's token to the drone's on their shared scene and gathers the jammers on the
  path: vehicles' jamming gear (5-mile increment, p296) and carried jammers (`jammersOnPath`, now exported).
  `checkDroneLink` stops a lost drone with `stopVehicle` (not a loss of control) and keeps the status in the drone's
  `droneLink` flag, so the automatic checks (token moves, `system.jamming`, a jammer's power) post only on a change.

### Gadget Mechanisms, the rest (p280–282)
- **Rules** (`module/rules/gadgets.js`): `userBurrow` and `housingBurrow` (the Housing's Strength is its Damage save),
  `HIDDEN_COMPARTMENT` and `fitsCompartment` (strictly smaller on `SIZE_ORDER`), `incineratorGrade` and `murderCost`
  beside M42's `incinerated`, `PHYSICAL_DAMAGE` and `incorporealHit` (the hit that's left, and the feet a fall sinks),
  `SOLID_AGAIN_WOUNDS`, `remoteWalk`. Burrow's choice is `burrower`, a Hidden compartment's `stored`.
- **Actor effects**: `burrow` (the Burrow entry's rule, `["@pick"]`, a list so it isn't evaluated as a number; an
  unchosen Mechanism means its user) and `incorporeal`. `rules/agent.js` derives `system.burrow`, which exertion.js's
  `burrowLimit` already reads. Idle Mechanisms' rules don't count, so each lasts while its Mechanism is on.
- **In play** (`module/actions/gadgets.js`): `housingReach` ("hand", "remote", "away") gates `gadgetPlay`'s buttons.
  `compartmentSituation` (notice.awareness, search.perception; every roll and quick) stores `compartmentSpot` on the
  card, and a `registerCardControls` provider gives the GC its button once. `incinerate` uses `chooseMany` and
  `useCharge`, marks destroyed items `traceless`, and a ticked character saves with the `incinerated` consequence.
  `applyDamage` runs `incorporealHit` after `campaignHit` (`damage-card.js` passes whether the attacker is
  incorporeal), `falling.js` skips the fall's stress, `registerPhase` adds `CONFIG.Token.movement.actions.phase`
  (`walls: null`, only for the incorporeal), and `solidAgain` posts the GC's note as the last Incorporeal goes off.

### Sight and hearing (Table 5.14, p352–353)
- **Rules** (`module/rules/map-reading.js`): `SENSE_WEATHER` (Table 5.14's weather in `HAZARD_WEATHER`'s groups,
  rain's hearing change `rainOnly`) and `AMBIENT_NOISE`. `senseConditions` takes each column's worst set weather
  group, adds the noise, and counts smoke the character stands in against fog once. `senseIncrements` gives the
  visual and hearing increments (null for one that reaches nothing), `senseRange` −2 an increment out to 10, and
  `senseCheck` the modifier for a check's VIS and HER tags: the better side for both, the light on the vision side.
- **In play** (`module/actions/map-reading.js`): the `senses` map feature. `sceneWeather`, `noiseAt` (a Region's
  flag, else the scene's), `senseModifier(actor, {tags, aimedAt})`, which `conditionChoices` (check.js) adds where it
  added the light alone (with senses off, still the light on a VIS check), and `weatherDefense` beside `lightDefense`
  in `defenseFor`. The scene's sheet gains `weather.fall` (rain or snow) and `noise`, a Region's sheet `noise`.
  `defaultCheck` takes `aimedAt`, which `rollQuickCheck` passes, so quick checks read the target's conditions too.

### Vehicles in a fight, crews, grapples, encryption and devices
- **Collisions.** `postAboardSaves` (vehicles.js) builds the crash card's state with a `kind` ("crash" or
  "collision"). `collideVehicle` gets the rolled totals back from `postCollisionDamage` and posts saves for the mover
  and any struck vehicle with someone aboard; only a crash stops the vehicle and rolls an open vehicle's extra dice.
- **Cover aboard.** `aboardCoverStep` (rules/vehicle-qualities.js) and `aboardCoverOf(actor)` feed `targetSituation`'s
  cover step. `markFirmpointGunner`, the last `after` attack step ("firmpointGunner"), gives the `firmpointGunner` status (a `round` flag)
  in a started combat when the weapon is placed on a firmpoint in `loadout.vehicleMounts`; `expireSmashDefense`
  removes it as the gunner's count starts.
- **Crews.** `crewVehicleFor` (rules/resource-picks.js) picks the vehicle. A `CompanionRequest` may carry `board`,
  which `makeCompanion` boards when the asking user may (`mayBoard`); `boardCrew` is the gear sheet's button, through
  the `boardCrew` query for a vehicle the user doesn't own.
- **Manipulate Opponent's Gear** (`module/actions/grapple-gear.js`): `gearManipulations(entry)` and `unbuckledDr`
  (rules/grapple.js). `manipulableGear` treats as concealed anything installed in another item, armor whose
  concealment is "hidden" and a miniature not out. `manipulateGear` runs on the GC's client from `takeBenefits`;
  `togglePower` gained `{free}` so the loser pays no half action. Armor's `unbuckled` field halves `dr`
  (`buckledDr` keeps the whole); `deriveLoadout` halves each worn piece after its built-in upgrades. The Buckle
  button is refused in a grapple.
- **Encryption.** `isEncrypted` (rules/electronics.js, by name). `encryptedRadios`, `encryptionDc` (through
  `codePowerFor`, so Cryptographer counts) and `rollDecipher` in actions/electronics.js; `pickUpSignal` rolls it on a
  clear signal. `decipherSituation` (codes.js) offers `signal` and skips checks from the signal card.
- **Devices.** `doorBound` and `turnsArea` (rules/security.js). `moveDevice(message, {point, rotation, scene})` is
  GC-only: it reshapes the Region or remakes it on another scene, lets a door-bound device's old door go (a lock
  unlocks it unless another working lock holds it) and binds the nearest new door. `pickDeviceSpot` and the card's
  `move` control; an agent's own device moves through covert-gear.js's `move` query, checked against the item's
  `placedDevice`/`placedDeviceKey` flags, which also decide "placed" on the player's sheet.

**Readings of the book to know about:** see `docs/rules/gear.md` and `docs/rules/combat.md` ("M53").

**Left to the GC:** cut cables, a drone and operator on different scenes, Table 4.65's interference, ground vehicles
running dry, jerry cans, crew versus passenger seats, leaping free (p365), Impact collisions; a Housing on the map,
holding breath and touch attacks while incorporeal, walls' saves; underwater clarity and depth, Wind Rider, Night
Training, Firefighter Training, binoculars, scent and blinding by a shrunken visual increment; "something else" done
with gear, NPCs' DR from qualities, helmets; a moved device's Installation check, time and cost.

## Fixes against the book (M56)
- **Starting action dice in ability counts (p31, p408).** `deriveAgent` keeps two counts: `diceCount`, the session's
  dice with the campaign's bleak or spirited, and `abilityDice` without them. Rule formulas' `@startingDice` and
  the loadout's raised picks read `abilityDice`, so an origin or Crossroads Title still changes them and a campaign
  quality doesn't.
- **One cut to an activity's time (p31).** `timeScale` merges by `bestSource`: rules of one source multiply (an
  ability's stages, Bookworm's ½ × ½ × 0.4), and across sources the lowest product wins. `ruleEffects` groups the
  rules by their ref's source part, before the last `/`.
- **An on-foot Impact** (`impactDamage`) is lethal damage, not collision (p369).
- **Cruise missiles (p300).** The item effect `hardpointsEach` multiplies `hardpointsNeeded`: 2 for each missile and
  each installed reload. The three cruise missiles carry it, with a note that one in flight can be attacked.
- **Threaten and Taunt lost (p363).** Threaten's loss gives the opponent `tauntPlusOne`, a critical `tauntPlusTwo`.
  `critLoseReplaces` makes both maneuvers' critical loss replace the plain one's note, rather than adding to it.
- **Cheap Shot (p357).** The attack dialog's `weakness` select (an attribute or Speed) shows with the trick. The
  trick sets `missFlatFooted`, and adds an `onHit` entry `{cheapShot, attacker}`. `forceHitSaves` passes it to
  `landCheapShot` (`module/actions/cheap-shot.js`). That gives the status `cheapShot<Weakness>`
  (`CHEAP_SHOT_STATUSES` in rules/conditions.js; not conditions, so Regroup and Refresh leave them) and sets the
  actor's `cheapShot` flag `{scene, at, tried}`. The scene number is `SETTINGS.sceneCount`, so a second Cheap Shot
  that scene only posts a note.
  - The attribute statuses give `skillAttributes` and `attackAttributes` −2. The Speed one gives the new condition
    field `speed` (−10), which agents and NPCs add before halving.
  - The note's Fortitude save button (`rollCheapShotSave`) is for the target's owners, at most once a minute of game
    time. Its DC is `cheapShotDc`: 20, less 2 a whole minute since. The save's `cheapShot` consequence ends it on a
    pass, and `endScene` ends every Cheap Shot (`endSceneCheapShots`).
  - `CHEAP_SHOT` lives in rules/conditions.js, re-exported by rules/combat.js, since the conditions are built from
    it and combat.js already imports conditions.js.
- **Class tables.** The parse's `splitGear` tries the gear column's dash before the empty run of codes, so a first
  row with no gear no longer starts its abilities with "—" (7 classes).
- **Bull Rush criticals:** this milestone said the book has none, but it does (p357). M105 builds them.

## Combat follow-ups (M57)
- **Margin damage.** Attack effects `damagePerMargin` (Impale's 2) and `doubleDamageAt` (One-Two's 4) become the
  damage's `perMargin` and `doubleAt` (attack/damage.js). `rollDamage` knows a single target's margin (result − DC,
  on a hit only) and `marginDamage` (rules/combat.js) adds the flat part, then doubles. A Strafe's or a cover hit's
  margin is null, so they're left alone.
- **Takedown DC.** `takedownDcBonus` (Clothesline's 4) rides the damage card into the Hit, and `qualitySaves`
  (rules/hits.js) adds it to the takedown save alone; `saveDcBonus` still raises every Damage and Fortitude save.
- **onHit fields.** The attack keeps `knockOut` and `initiativeLoss` on its onHit entries. `forceHitSaves` knocks a
  standard character out for 1d4 × 10 rounds when the damage passed its Con score, and `initiativeLoss: "damage"`
  costs the target that much Initiative (`setFluid`, event `other`).
- **Sneak attack shares.** attack/damage.js writes sneak dice as `Nd6[sneak]` and keeps the flat part as
  `sneakBonus`. `postHits` reads each roll's share (`sneakShare`: the flavored dice and the bonus, at most the total)
  into the hit as `sneak`, and a boost keeps it. The damage card's `applyTo` takes off what the target resists,
  through `sneakTaken` (rules/damage.js) and the actor effects `sneakImmune`, `sneakHalved` and `sneakResistance`.
- **Flanking.** `flanking()` (attack/situation.js) reads the attacker's `flankAdjacent` (adjacent footprints, a
  teammate adjacent too) and `flankSharedSquare` (overlapping footprints, no one of the target's side adjacent).
  map-reading.js's occupancy check lets `flankSharedSquare` end a move in an opponent's square, as Closed Stance does.
- **Flamethrowers.** A flamethrower's damage carries `square`. Once its target is hit, the GC's "Burn the others"
  control applies the card to every other token whose footprint overlaps the target's (`squareMates`).
- **Worn scores.** The actor effect `attributeSet` ({str, dex}, the hardsuit's joints) replaces the agent's score
  before conditions in `deriveAgent`. NPCs don't read it.
- **Animals.** `ANIMAL_ACTIONS` and `animalAllows` (rules/npc.js) list p447's actions; combat-actions.js `animalMay`
  gates `mayBegin`, `startManeuver` and the attack dialog's actions and tricks. An attack with a firearm counts as
  the augmented animal's attached one.

## Skill-check side rules (M58)
- **Footing** (rules/conditions.js): `balancing`, `climbing` and `swimming` give `attackers.all` +2 and a
  `loseDexUnder` entry `{skill, ranks, check}`. `losesDexForRanks` feeds `defenseParts`' new `loseDex`, which takes a
  positive Dex bonus but leaves dodge bonuses. `module/actions/footing.js` listens `onDamaged` and posts the check
  again for the owner.
- **Surprise** (`module/actions/check-side-rules.js`). A dialog part's `surprise` box shows on Blend and Sneak checks.
  Ticked, its situation on `skillChecks` of each gives `system.surprise` (label `surprise`); paranoid's +4 still comes
  through `checkCampaignModifiers`, which reads the same box.
- **Profession poses** (`module/actions/check-side-rules.js`). `PROFESSION_POSE` and `professionPoseModifier`
  (rules/skills.js); a dialog part's `professionPose` box, and a situation on each pose and spot check, add the best
  Profession bonus less the check's own (label `profession`). Both parts count their box in the dialog's odds.
- **Stashes** (`module/actions/stash.js`): an item's `stashed` flag `{result}`; a situation on Notice/Awareness and
  Search/Perception adds `stashSpot` to the card, and `stashFinds` (rules/detection.js) sorts the GC's comparison.
  `updateItem` clears the flag when the item is drawn or no longer carried.
- **Catching a fall** (`module/actions/fall-catch.js`, `fallCatch` in rules/falling.js): a card control on Climb
  cards, and a `createChatMessage`/`updateChatMessage` watcher that settles the catching card (state `catchFall`).
  `rollSkillCheck`'s new `fresh` option keeps that check from reading as a retry.
- **Directed checks** (`module/actions/directed.js`, `directedLasts`/`directedHolds` in rules/group-checks.js): the
  group card's `syncGroup` calls `settleDirected` once the tutor's tier is known (`state.taught`). Watchers get an
  actor flag `directed.<skill__check>` `{bonus, scene, until}`, and a situation registered on every check adds it as
  synergy and spends it on commit. An error's dice set `directedPenalty`.
- **Appraise** (`module/actions/appraise.js`, rules/appraise.js): the card's `apply` kind `appraise` asks the GC for the
  value, reads the obscurity from `state.dcTable.picks`, and posts the estimate.
- **Senses.** Actor effects `senseVisionPerWis`, `senseHearingPerWis` and `senseFeet` become an agent's `system.senses`
  `{vision, hearing, extra}`; `senseIncrements` takes `extra`. A gear rule marked `drawn` holds only while the item is
  drawn (`heldGear`).
- **Attributes** (`module/actions/attribute-damage.js`): `registerBoostEnds` records vitality and wounds before an
  effect or item changes and applies `attributeLossOverflow` after; `wisZeroNext` and `tickWisZero` flip Wisdom 0's
  condition on the clock (`wisZeroSeconds`).

## Class options and feats as data (M59)
- **New actor effects:**
  - `deviceDefense` (security.js adds it to a trap's target Defense);
  - `halfFluidLoss` (initiative.js `fluidUpdate` halves negative entries of `OTHERS_FLUID` events);
  - `neverFlatFooted` (conditions.js refuses the status; the attack dialog offers no Coup de Grace unless the target is
    held, paralyzed or unconscious);
  - `lowLightVision` (map-reading.js `sightsOf`, as an NPC's trait);
  - `codeDcBonus` (codes.js `finishedCode`'s `dcBonus`);
  - `appearanceBonus` (agent.js adds unconditioned ones to `lifestyle.appearance`);
  - `firstAidLevel` (medicine.js adds the healer's Career Level).
- **Other new effects:** the request-scope `requestCaliberUp` (actions/gear.js raises the mission Caliber its Calibers
  come from, still at most IV) and the attack-scope `cheapShotSafe`, which stops the Cheap Shot's `missFlatFooted`.
- **Pack-only changes**, existing rule kinds: Skill Mastery's boxed `error` modifier and `take10NoDouble`;
  `caliberUpPicks` for Big Stick, Spy vs. Spy and Executive Decision; Driven's `errorCost`; Intelligence Analysis'
  asked `timeScale`; Revolver Basics' `actionTime` for `reload`; Terrain Training's asked insight on Blend and Sneak.

## Conflict endings and quick versions (M60)

**Rules** (pure, `module/rules/conflict-endings.js`):
- `CHASE_ENDINGS` and `chaseEndingMoves`: a finished chase's winner's moves still open (p369).
- `leapClears` and `leapCollision`: Impact's leap, a standing long jump at −4 that must carry 5 ft., and the 1d6 a
  10 MPH a fall between the vehicles adds.
- `conflictHeldStress` and `holdStress`: Stress a running conflict dealt.
- `QUICK_VERSIONS`, `quickHack`, `quickManhunt`, `quickInterrogation` and `quickWinner` (p373, p382, p384).
- `memoryTask` and `mayRestoreMemories` (p370).
- `defenseSystemReach` and `defenseSystemCatches` (p283).
- Four legs are `carryingCapacity(strength, size, {legs})` in `module/rules/gear.js` (`LEGGED_CARRY`, p349).

**What a conflict stores:**
- `ending`: the chase moves used, `{surprise, impact, crisis}`.
- `leap`: an Impact between vehicles waiting on the GC, `{side, vehicle, target, round}`. It's offered that round,
  or once the chase is over.
- `heldStress`: a Stress Advantage's damage by character UUID, what each one's track actually rose by.
- `quick`: a quick version under way, `{kind: "task"|"check"|"contest", message}`. A task or contest puts the step
  at `quick` (stageOf's `quick` stage); an interrogation's check is a `quick` prompt in the usual checks step.

**Play** (`module/actions/conflict/actions-closing.js`, registered by `module/actions/conflict-endings.js`):
- The ended stage's GC buttons come from `stageActions` (`facts.endings`, `facts.leap`).
  - `endSurprise`: `grantSurprise` in `ambush.js` writes an ambush edge with no Initiative or sneak dice, which
    the next fight's `claimAmbush` turns into its surprise round. It also stops the Prey's vehicle.
  - `endImpact`: `dealImpact` from `actions-advantages.js`.
  - `endCrisis`: posts a chase checks card.
- **The chase checks card** (`module/actions/chase-checks.js`, flag `chaseChecks`) works as the spin-out card does:
  each target's owner rolls from it, the active GC's client keeps it current through `watchLinkedChecks`, and the
  GC settles it.
  - A `crash` card crashes whoever failed: their vehicle at its speed, or on foot for 1d4.
  - A `leap` card posts the collision damage for whoever fell short, and opens the fall dialog.
  - A Crisis may be skipped, through the active GC's query.
- `leapAboard` takes the leapers the GC ticked in the tracker and posts a `leap` card.
- `stressSide` returns what each character took, and the `advantages` handler adds it to `heldStress`.
  `heldStress(actor)` in `module/actions/social.js` adds every running conflict's hold to Harassment's, so rest
  and Medicine's `stressAfter` floor take both.
- **Quick versions** (`quickVersion`, from the tracker's dialog, which works the numbers out from the sides):
  - a hack or manhunt posts a `quickConflict` task card, whose `onComplete` and `onFailed` run `quickSettle`;
  - a manhunt's task kind gives its checks Bribe and Language through the new `TaskKind.tags`, which
    `rollSkillCheck` reads from `complexTask.tags` for an untyped check;
  - an interrogation sets a `quick` prompt, rolled with a request's fixed modifier and error range and the
    conflict's tags, which `resolvePrompts` settles;
  - `singleCheck` posts a `mismatchedChase` contest card for each side's Maneuver check, and its resolve settles the
    chase;
  - `quickSettle` ends the conflict through `finish`, so the usual ending effects follow.
- **Altered memories:** `alteredEffect` in `changes.js` is an `altered` intel effect, `{by, against, dc}`, set by
  Alter Memory and a brainwashing's win. It's in `SECRET_EFFECTS`, so only the GC's Intel window lists it, and it
  isn't a mission effect. Its button runs `restoreMemories`, which posts a `restoreMemories` task. Completing it
  removes the effect; failing it sets `failedMission`.
- **The vehicle defense system** is `deployObstacle` in `module/actions/defense-system.js`, the gadget sheet's
  button for the `vehicleDefenseSystem` Mechanism, and spends a use.
  - In a chase it finds the pairs the vehicle is the Prey of (`chaseSidesOf` in `chases.js`), within reach of the
    Lead.
  - Outside one, it lists the moving vehicles on the scene within reach.
- **Legs:** an NPC's `legs` (2 by default) feed its derived `carrying`, shown on an animal's Build tab. The parse
  script gives the sample animals theirs from their names.

**Readings of the book to know about:**
- The free Impact is the whole Advantage, so the Predator takes its share too. It reads the last round's check
  results, and with none a vehicle's share is 0.
- The parting Crisis may be skipped, as any Crisis may, and skipping costs nothing once the chase is over.
- A Sys-Op is the Prey side's roller. A quick hack's Challenges are the defending computer's Power Rating, or else
  the tracker's Security Rating.
- The defense system's obstacle can't be skipped: the book asks for "the same Maneuver check" and nothing more.

## The Intel Phase and the people you know (M61)

Class abilities that share a mechanic across classes, as action parts and one effect. The parts follow the
"Action parts" pattern above: each prepares before anything is spent, then runs once the action is taken.

**Rules** (pure):
- `temporaryFeatChoices` in `module/rules/lent-feats.js`: a tree's feats the agent meets the prerequisites for and
  doesn't hold (p31, p173). A `lent` stamp's `per` may now be `mission`.
- `friendlyStartSteps` and `startingDisposition` in `module/rules/disposition.js` (p33, p39, p44, p87).
- `ruleContactCount` and `contactsAdded` in `module/rules/contacts.js`: a contact rule's `max`, 1 by default.
- `ruleProblems` checks `temporaryFeat`, `callIn` and a move's `conflict`, and accepts an armor free pick with a
  formula for `maxCaliber`, which `sourceRules` works out.

**Play:**
- **Temporary feats:** the `temporaryFeat: {tree}` part in `module/actions/lent-feats.js` offers the compendium's
  and world's feats of the tree, and copies the one picked as a temporary feat, not waived, stamped
  `lent: {per: "mission"}`. `onPeriodEnd` clears stale lent feats when the session or the mission count changes.
- **Free armor:** `freePick: {pack: "armor", kind: "armor", maxCaliber: "@numeral"}` in
  `module/actions/origin-rules.js`. The item still takes pick source `origin`, so it goes back with the mission
  gear and the mission's Caliber doesn't hold it back. The card names the ability rather than the origin.
- **Helpers:** the `callIn: {npc, tier, lasts, leavesHurt}` part in `module/actions/companions.js` sends for one
  companion standing for the rule's `max` people, with the class item as its resource and `kind: "ability"`.
  - `lasts: "nextScene"` turns into `scene` at the first scene change, so it leaves at the second.
  - An ability's `mission` companions leave when the mission count changes, since a class item is never deleted.
- **Friendlier NPCs:** `friendlyStart` is an actor effect (a list). `NpcModel#dispositionToward` returns
  `startingDispositionToward` while the NPC has no entry for the agent, and `changeDispositions` and
  `addDispositionToward` write a new entry from there. Professional Courtesy's two rules sit on Field of Expertise
  with `eachOption` and `minLevel` 4 and 8, since that ability holds the key skill.
- **Contacts:** Networks and Schmooze are `contact` action rules. Networks has `max: "@optionCount.contact"`.
- **Strategy change:** `MOVE_ALSO` and `moveConflict` in `module/actions/conflict/reading.js` let a `change` move's
  rule name a manhunt, interrogation or brainwashing as its `conflict`. `featMove` takes the `type` and the
  ability's name for its card.

**Readings of the book to know about:**
- "During the Intel Phase" abilities were read as working whenever, once a mission, while there was no Intel Phase
  state. The mission ledger has had one since M47; since M111 those abilities' action rules carry `intelPhase` and are
  refused outside it.
- "Until the end of the next scene" is read as the scene after the one the helpers were called in.
- A friendlier start applies before any shift. Once the GC writes an entry, it's the entry that counts.

## The Intel Phase window (M127, M131–M132)

One window for the whole table (`module/apps/IntelPhaseApp.js`, a `SingletonApp`, id `<system>-intel-phase`) holds the
Intel Phase as it's played (p219–221): the mission's facts, the briefings sent, the mission bundle and its votes, and
a card per agent with their steps. It's drawn in the ops look (below). Don't confuse it with `IntelApp`, the Dramatic
Conflicts' intel.

Its parts, top to bottom: `header` (the mission's name, the phase's status, the countdown), `facts`, `location`
(where the mission is, once shown: The mission globe, below), `briefings`,
`bundle`, `board` (the agents' cards) and, for the GC, `gc` (the countdown's controls, New Mission, and Start or End
the phase).

**State, and who writes it:**

| What | Where | Written by |
|---|---|---|
| The bundle: `{items, status, votes}` | the mission ledger (`ledger.bundle`, store key `mission`) | the GC, through `changeBundle` |
| Briefings sent, Ready ticks, the countdown: `{mission, transmissions, ready, timer}` | store key `intelPhaseBoard` | the GC, through `changeBoard` |
| Which objectives the team was told: `briefed` on each | the mission ledger (`ledger.objectives`) | the GC, through `setObjectiveBriefed` or the ledger's form |
| A Sum Up under way: `{by, held}` | the mission ledger (`ledger.sumUp`) | the GC, through `startSumUp` |
| The mission's first scene in the field | the mission ledger (`ledger.fieldSince`) | `setIntelPhase(false)`, the first time |
| Mission gear | items on each agent, with `system.pick.source` | the agent's owner |
| Bundle Common Items | `system.gear.bundleItems` on the holder | the GC, when it hands them out |

- **Rules** (`module/rules/intel-phase.js`, pure): `normalizeBundle` reads any stored bundle, and turns an old
  ledger's `{calibers, commonItems}` into placeholder entries with fixed ids, accepted, so its cost is unchanged.
  `bundleXpInput` is what `ledgerInput` passes to `missionXp`: nothing once refused. `normalizeBoard` returns an empty
  board when its `mission` stamp isn't the mission count, so New Mission needs no write. `pickRoom`, `missionPickFit`
  and `teamPickPool` say what still fits an agent's mission picks (p220–221, p396).
- **One query** (`INTEL_PHASE_QUERY`, `module/actions/intel-phase.js`) carries a player's `vote` and `ready` to the
  GC, through `askOrRun`. The GC's client checks the asker owns the agent and the phase is on, and runs each change
  in its own queue, since each reads the ledger or board and saves its copy.
- **The bundle's flow:** draft → `offerBundle` (votes cleared; players' windows open) → votes → `decideBundle`
  (accepted or refused, with a chat note) → `issueBundle`, which makes each pick from its uuid on its holder with pick
  source `bundle` and records `issued`. Issuing, reclaiming, removing and deciding run one at a time (`bundleGear`),
  and a holder whose share fails leaves the others recorded. `returnMissionGear` already takes those back;
  `bundleItems` is in `MISSION_GEAR_FIELDS`, and is a list, since two Common Items may share a name.
  `startMissionBundle` (New Mission) puts the bundle back to a draft, whatever was answered, and takes back what the
  mission's end didn't. Only an accepted bundle costs XP: `missionTotals(ledger, {projected: true})` is the ledger's
  view, which also counts a draft or an offer, and Award Mission never passes it. So reopening an accepted bundle
  (`withdrawBundle`) and the ledger's Clear (`reclaimBundle`) take issued gear back first. Bundle gear isn't held to the
  mission's Caliber or the Tools in `deriveLoadout`, since the GC may add any gear pick (p431).
- **Picking** opens the gear picker (`module/apps/GearPicker.js`) with `missionGearHost(actor)`
  (`module/apps/intel-phase/mission-gear-host.js`). Its rows offer a mission pick, and the team pick once three agents
  have given a pick between them: it comes from a category they gave, and only one is taken a mission (`teamPickPool`,
  p221). A held item's row also offers Another while it still fits. A player is held to `missionPickFit`; the GC isn't.
  A kit asks which category pays, offering a player only those it fits. The host redraws its pickers from the item
  hooks, since the builder used to drive the picker's redraws. `gearPickerCatalog()` is shared with the builder.
- **Redraws:** `registerIntelPhaseApp` redraws on `MISSION_HOOK`, `INTEL_PHASE_HOOK`, the Caliber's hook and agents'
  actor and item hooks (debounced 100 ms). A player's window opens when the phase starts or a bundle is offered,
  compared with what that client last saw.
- **Everyone sees every card.** The board reads other agents' loadouts and items, which every client has; a link to
  a sheet shows only with Observer permission.
- **The vote settles the bundle (M131).** After each vote the GC's client runs `settleBundle` on the `bundleGear`
  queue: it reads the bundle again, does nothing unless it's still offered, and if `unanimousAnswer` gives one, records
  it (`decideNow`) and, accepted, hands it out (`handOutBundle`). Two votes arriving together both queue it; the second
  finds the bundle no longer offered. `decideBundle` is `decideNow` on the queue, and can't be called from a task
  already on it: it would wait on itself. "Every agent" is `playerAgents()`, so an absent player's agent holds the
  vote until the GC votes for them or decides. `offerBundle` first gives each entry no one carries a holder
  (`defaultHolders`: an agent with class picks in its category, else whoever carries least).
- **Steps (M132).** `intelSteps` (pure) reads what the agent's loadout already derives and returns the six steps in
  the book's order, each `todo`, `done`, `warn` or `skip`. The Ready step carries `lost`, the picks and Common Items
  neither chosen nor held in Reserve; its chip only waits, and the count is said when the owner goes to tick Ready.
  A step is a button for the agent's owner (`#onStep`). The owner's Reserve and Common Items are fields on the card
  (`data-gear-field`), saved with `actor.update`; the card's `<details>` stays open through redraws (`#openEditors`).
- **The mission's facts (M132)** are read from the ledger and the settings each time the part draws. Players get only
  the objectives `briefedObjectives` returns. Like the files and the ledger itself, an unbriefed objective is hidden
  in the interface only.
- **The countdown (M132)** is `{endsAt, minutes}` on the board, by the server's clock. The window's digits are set in
  place four times a second (`#tick`), with no redraw. The alarm at its end is one timer per client (`armAlarm`),
  set again on each board or ledger change, so it sounds with the window shut. It ends nothing.
- **With no GC logged in**, a player's votes and Ready ticks are disabled (`canAsk`), since their query needs an
  active GC. Picks and the card's fields still work: a player updates their own agent.

## The ops look (M129)

The Intel Phase window, the Transmit dialog and Game Control's Intel files page are drawn as a field terminal. The
guide is `docs/design/ops-style.md`; `tests/ops-style.test.js` checks it.

- **`styles/ops.css`** loads third, after `spycraft.css` and `classic.css`. Under `.spycraft-ops` it sets the look's
  tokens (`--spycraft-ops-*`), remaps the plain shared tokens (`--spycraft-rule`, `--spycraft-good` and so on),
  restyles the plain shared pieces (panel, heading, button, pill, tag) and adds its own. No other ops stylesheet
  names a colour.
- **A surface** carries `spycraft-ops themed theme-dark`: on a window, in its `classes`; on a page inside another
  window, on the page's element with `spycraft-ops--surface`. Core's `.themed.theme-dark` rule then gives it the dark
  variables in either theme.
- **Motion** (`module/apps/ops/motion.js`): `applyOpsMotion(element)` sets `data-ops-motion` from `motionFor` (the
  Briefing animation setting and `prefers-reduced-motion`), and every animation is written under
  `[data-ops-motion="full"]`. `bootOps` plays a surface's opening once, `flashOps` one piece's animation, and
  `decodeText` resolves a line from scrambled glyphs. Parts redraw on hooks, so an animation is never tied to a
  lasting class: it would replay on every redraw.
- **Ticks** in an ops surface need a longer selector than the look's own rules, to outrank `spycraft.css`'s
  dark-theme ticks (`body.theme-dark .spycraft.application:not(.theme-light) input…`).

## Briefings (M128)

The GC writes a mission's briefing as a journal page of the system's own type, `briefing`, and sends it; it opens
and plays for each player it was sent to, in one of four looks.

- **The page.** `system.json` declares `JournalEntryPage.briefing`; `BriefingPageModel` (`module/data-models/briefing.js`)
  holds only the dressing: `style` (terminal, typewriter, dossier or cipher), `classification`, `stamps`, `from`, `to`,
  `subject`, `preamble` and `speed`. The words are the page's own `text.content`, so the journal's editor, images and
  headings work. `BriefingPageSheet` (`module/sheets/BriefingPageSheet.js`) extends core's
  `JournalEntryPageProseMirrorSheet`, with a settings part between its header and editor and a view part with Preview
  and Transmit. Those buttons are bound in `_onRender`, not as actions: inside the journal's own sheet the page isn't
  framed, and the journal would see the clicks too.
- **Redaction.** `@Redact[words]` is a `CONFIG.TextEditor.enrichers` entry (`module/actions/briefing.js`). With
  `secrets` (the page's owner) it shows the words, marked; otherwise a bar of `█`, one a letter with the spaces
  kept, so the bar wraps as the words would and none of their letters reach the page. The editor's toolbar gets a
  Redact item on briefing pages (`getProseMirrorMenuItems`). Like core's secret blocks, it only hides on screen: the
  page's text reaches every client that can see the page.
- **Sending.** `transmitBriefing(page, {to, reader, style})` (GC only) adds a player reader to `to`, gives the
  recipients Observer on the page and its entry (the Journal sidebar lists only entries they may observe), closes the
  entry's other inheriting pages to them, then adds a transmission `{id, page, title, style, to, reader, at, by}` to
  the Intel Phase board (`recordTransmission`).
  The board names the page, and each client enriches its text itself (`briefingHtml`, players' view: no unrevealed
  secrets, redactions as bars). `openTransmitDialog(page)` asks who gets it (everyone, ticked players, or the GC alone
  to read aloud), who reads it aloud, and the style.
- **Arriving.** `registerBriefings` listens to `INTEL_PHASE_HOOK`; a transmission this client hasn't met and that was
  sent to it (`sentTo`: everyone's, the user's, and every one for a GC) opens in the viewer. On `ready`,
  `openMissedBriefing` marks what's on the board as met and shows the newest one sent to this user that the client
  setting `briefingsSeen` doesn't hold, if it's under 30 minutes old, finished.
- **The viewer** (`module/apps/BriefingViewer.js`, a `SingletonApp`, id `<system>-briefing`): `show(record|page,
  {animate, preview})`, a `finished` promise, `skip()`, `replay()` and `setSpeed()`. With a reader named, everyone else
  gets a placard until they choose to look. The client setting `briefingMotion` (`auto` follows
  `prefers-reduced-motion`) picks full, reduced (each block fades in whole) or off (shown finished).
- **The reveal** (`module/apps/briefing/reveal.js`) lays the page out once: each text node is emptied and followed by a
  `visibility: hidden` span holding its text, so nothing moves as the words land. Each frame moves some letters from
  the span to the node (`type`), into a separately inked span (`strike`, the typewriter's seeded jitter), or out of a
  span of cipher glyphs (`scramble`). Images, rules, tables and redactions land whole. One `requestAnimationFrame` loop
  runs at `revealRate` (`module/rules/briefing.js`): the style's pace times the speed, quickened so a long briefing
  still plays in 90 s. A frame counts at most 100 ms, so a background tab doesn't jump. Each block ends with a pause.
- **Each look** is a driver in `module/apps/briefing/styles.js` (its cursor and the sounds of its opening, letters,
  block ends and whole pieces) and a block of `styles/briefing.css`. Its fonts are bundled in `assets/fonts` (OFL),
  their line boxes balanced on the capitals with `ascent-override` and `descent-override`.
- **Sound** (`module/audio/synth.js`) is made in WebAudio on `game.audio.interface`, through its gain node, so it
  follows the interface volume. `playCue` does nothing while the audio is locked (before the first click) or the
  client setting `briefingSound` is off, and holds the per-letter cues to one every 35 to 60 ms.

### Intel files (M130)

What became of each briefing, kept across missions, and Game Control page that shows it.

- **State:** store key `intelFiles`, `{files: {[pageUuid]: {shown, shownAt, shownMission, shownBy, sent}}}`, where
  `sent` is the newest 20 sendings: `{id, at, mission, to, audience, reader, style, receipts}`. `id` is the
  transmission's id on the board, and `audience` the players it went to, which the receipts are counted against. It's
  keyed by uuid, not id: a duplicated entry keeps its pages' ids. It isn't page flags, since each receipt would then
  redraw an open page editor and drop the briefing cache.
- **Rules** (`module/rules/intel-files.js`, pure): `addSending` (which also marks the file shown), `markShown`,
  `addReceipt` (each stage kept once; a user outside the audience refused), `receiptTally`, `pruneFiles`,
  `fileCabinet` and `nextUnshown`.
- **Writing** (`module/actions/briefing.js`): `changeIntelFiles` (GC only, queued). `transmitBriefing` files the
  sending before it puts the transmission on the board, so a receipt can't come back first. `setBriefingShown` is the
  folder's tick. The active GC's client prunes the files of deleted briefings.
- **Receipts.** `BriefingViewer` calls `sendReceipt(id, "opened")` when it draws the text and `"finished"` when it
  has shown all of it: not for a preview, not for a GC, not while the placard is up. `BRIEFING_RECEIPT_QUERY` carries
  it to the active GC, whose client stamps the time and checks the sending went to that user. It's a query of its
  own because the Intel Phase's needs an owned agent and the phase on. With no GC, or no answer in 10 seconds, the
  receipt waits in the client setting `briefingReceiptsPending` and goes on `ready` or when a GC connects.
- **The page** (`module/sheets/toolkit-intel.js`, `templates/actor/gm-toolkit/intel.hbs`, `styles/intel-files.css`):
  a drawer for each Journal folder holding a briefing, a folder for each briefing. Drawers and folders open in place,
  by a class set in the click handler, so their slide plays; the sheet notes what's open (`#intelView`) and draws it
  that way on the next redraw. It redraws on `INTEL_FILES_HOOK`, journal and folder changes and `userConnected`, and
  only if its context changed; out of sight it's marked stale and catches up when the GC turns to it.

## The mission globe (M136)

Where the mission is, found on a globe for the whole table. The book has no rule for it: it's dressing for the
briefing (p425).

**State, and who writes it:**

| What | Where | Written by |
|---|---|---|
| The place: `{name, region, country, lat, lon, images}` | the mission ledger (`ledger.location`) | the GC, through `setMissionLocation` |
| The last showing's id | the Intel Phase board (`board.located`) | the GC, through `showLocation` and `hideLocation` |

- **Rules** (`module/rules/locator.js`, pure): `normalizeLocation` (coordinates held to the globe; each picture's
  `src` passed by `safeSource`, which takes a web address or a path and refuses any other scheme; at most
  `MAX_IMAGES`), `locatorStages` (the three views: the country fitted to four-fifths of the view from
  `countryReach`, then `CITY_SCALE` and `SITE_SCALE`, each at least twice the last), `locatorTimeline` (the beats:
  lead, spin, mark, then enhance and hold for each view, the pin after the first, lock; with the sounds and when each
  picture comes up) and `sampleTimeline(timeline, ms)`, which gives a `Frame`: the turn made, the scale, the size of
  the picture's blocks, the glitch, how lit the country is, the ring, the pin and how many pictures are up.
  `cameraAt` turns a frame into where the globe looks from. A reduced timeline has no spin and cuts between views.
- **Geometry** (`module/rules/globe.js`, pure): a point is a unit vector, x east, y north, z toward the viewer.
  `viewMatrix(lat, lon)` faces a place; a point shows when its turned z is above zero. `decodeWorld` reads the
  TopoJSON once: each arc as vectors with a bounding circle, marked a coast (used by one country) or a border; each
  country's polygons; the land. Every ring is turned to run clockwise round its smaller side (`ringArea`), and a ring
  that's all one point is dropped (the map closes Antarctica with one at the pole). `countryAt` is a winding test
  round the place (`windingAbout`), then the nearest outline within 60 km, since a coastal city often falls just
  off the simplified shore.
- **Filling a ring on the disc** (`discRing`): a point on the far side is drawn on the rim in its own direction, and
  a hidden stretch runs along the rim in small steps (`alongRim`), so it encloses nothing. A straight step across
  the disc there filled a wedge wrongly when a coast passed near the point behind the globe. A ring holding that
  point circles the whole disc: its winding round the view's axis is positive, `behind` says so, and the caller adds
  the disc's circle to the path and fills even-odd. `tests/rules/globe.test.js` checks the fill against the winding
  test over random views of the largest continents.
- **The map** (`assets/globe`, built by `npm run globe`): `world.json` is world-atlas's 1:50m countries (Natural
  Earth), about 750 KB; `places.json` is 7,342 cities with their country's index. `loadAtlas()`
  (`module/actions/locator.js`) fetches and decodes both the first time a globe is wanted, about 70 ms.
- **The renderer** (`module/apps/globe/renderer.js`) reads no Foundry global. It reads the ops tokens off its canvas
  (`globeColours`), so `tests/ops-style.test.js` holds it to them. A view is `{lat, lon, scale, blocks, glitch,
  country, pin, ring, ranges}`. It draws the sea, the grid (closer the closer the view), the land (each polygon its
  own path: one path for all the land took 60 ms to fill), borders and coasts (skipping points and sub-pixel islands
  when the globe is small, and anything outside the view's circle), the lit country, the nearby cities, the pin and
  range rings. An enhance not yet resolved is the scene drawn small and enlarged with hard edges; the glitch shoves
  bands of the canvas sideways, the same for a few frames at a time. A frame takes 2 to 4 ms without a GPU.
- **The viewer** (`module/apps/LocatorViewer.js`, a `SingletonApp`, id `<system>-locator`): `show({animate,
  location})`, `skip()`, `replay()`, `playing` and a `finished` promise. One `requestAnimationFrame` loop samples the
  timeline, draws, plays the sounds that fell due (not those a background tab missed) and brings the page's own
  pieces into step (`#sync`): the readout, the names, the stamp, the pictures. Those are in place from the start and
  only made visible, each written only when it changes. A `location` given is the GC's unsaved preview.
- **Showing.** `showLocation` stamps the board; `registerLocator` hears `INTEL_PHASE_HOOK` and opens the globe on a
  showing this client hasn't met. On `MISSION_HOOK` an open globe redraws, found, if its place changed, and closes
  for a player whose place went. `canSeeLocation` is what the Intel Phase window's `location` part and `openLocator`
  ask: the GC, or anyone once it's shown. As with a kept-back objective, that hides it in the interface only.
- **The form** (`module/apps/LocationEditor.js`) keeps a draft until Save. Its globe part is drawn once and its form
  part redrawn; a pin writes the fields in place. The region follows the pinned country until the GC types one.
- **Pictures from Wikimedia** (`findImages`): two reads of Wikipedia's API with `origin=*`, so no cookie goes with
  them, one after the other, since it turns away a client that asks too fast: a 429 is asked once more after the
  wait its `Retry-After` names (`retryWait`), and a second is reported as such.
  The first is a search, `nearcoord:10km,<lat>,<lon>`, with each article's lead picture (`pageimages`, free ones
  only by default). The search gives the best-known articles first (the city, then its landmarks), and each page
  carries its place as `index`, which `foundImages` sorts by; it drops flags, maps, logos and small pictures. Only if
  that finds nothing is the article named for the place asked for. The second read (`imageinfo`, `extmetadata`)
  gives each picture's maker and licence, read as plain words (`plainText`). A `geosearch` with `pageviews` was
  tried first and dropped: it lists by distance, and gives readership for only a few pages a request. Thumbnails
  come from more than one Wikimedia host, so no host is assumed: `safeSource` takes any `https` address. Only
  addresses are stored, and each browser that shows the place fetches the pictures itself, with no referrer.

## Sum Up (M134)

The Field Analyst's extra Intel Phase (p73), in `module/actions/sum-up.js`: an action part (`sumUp`) whose `run` asks
the GC's client (`SUM_UP_QUERY`) to set `ledger.intelPhase` and `ledger.sumUp = {by, held}`, then start a session
(`startSession`). The phase is the mission's own flag, since that is what every Intel Phase ability reads.
`sumUpRoom` (`module/rules/intel-phase.js`) is what holds it to exchanges: in `missionPickState` the analyst has room
only for the mission picks they've put back since it began, and no one else has any. `setIntelPhase(false)` clears it.

## Long-Term Gear (M135)

The optional variant for Freelance agents (p224), behind the world setting `longTermGear`. Rules in
`module/rules/long-term-gear.js`; `keepsGear(actor)` (`module/actions/gear.js`) says whether it holds for an agent.

- **A pick source, `kept`**, for gear the agent owns and has left behind. It's neither a mission source nor a
  personal one, so it counts against no pick and no Possession, and End Mission leaves it. The source select offers
  it only where the setting is on.
- **`deriveLoadout({longTerm: {netWorth}})`** holds the picks to their total alone (each category's `over` is 0),
  holds what's brought to no Caliber or Tools, adds a Caliber rise's Reserve Common Items to the mission's own,
  warns of any held in Reserve, and warns when `keptGearValue` passes the Net Worth. It returns `loadout.longTerm`.
- **End Mission** returns only what `atMissionEnd` says to (the bundle's and an origin's gear) and turns the rest to
  `kept`, not carried (`keepMissionGear`). **New Mission** records what cash was on hand as a ledger entry in the new
  mission (`carriedCash`), since an agent's cash is otherwise this mission's entries alone.
- **Bringing** kept gear (`bringKeptGear`) turns it to a mission pick; the picker's "put it back" turns it to `kept`
  again instead of removing it. **Selling** it records no loss (`sellsFreely`). **Gear checks** are refused.

## The Mechanisms nothing read (M122)

The last of Table 4.10's Mechanisms play (p280–283). Pure rules are in `module/rules/gadgets.js`; the buttons are
`gadgetPlay`'s (`module/actions/gadgets.js`), each shown only while its Mechanism works and, for a † one, is on.

- **Two actor effects** (`module/rules/feat-rules.js`): `gadgetFlight` (Flight's entry) and `xRaySees` (X-ray vision's
  entries, the limit as a literal +16, +24 or +32, as Defense boost writes its Power Rating). An idle Mechanism's
  rules don't count, so both last while it's on.
- **Flight.** `rules/agent.js` and `npc.js` derive `flightSpeed` from `GADGET_FLIGHT`, which `exertion.js`'s
  `flightPath` reads. A gadget flier's move goes to `noteGadgetTurns` (`gadgetFlightTurns` in `movement.js`: turns
  past 45° and past 90°, with no 15-ft. step) instead of the flight quality's subdual and turn rule.
  The rest reaches combat as generic condition effects, so shared code never names the gadget: `withGadgetFlight`
  (`rules/gadgets.js`, folded into `conditionEffects` beside `withClimbingFeats`) adds `GADGET_FLIGHT.barred` to
  `barredActions` with its own warning in `barredWhy`, which `mayBegin` (`combat-actions.js`) reads as it does a
  condition's; `halveDodge`, which `defenseFor` adds to the attack's own halving; and `footRatings: 4`, which
  `footRatings`' `{rating}` takes for a chase side (`conflict/setup.js`) and an attacker on foot against a vehicle.
- **X-ray vision.** `inSight` (`map-reading.js`), which every system sight rule reads, asks core first; when a wall
  blocks, `sightWallsBetween` lists the scene's walls that block sight across the line (open doors pass) and
  `xRaySees` holds their `wallSave`s to the holder's limit. The wall sheet gains a `damageSave` flag field
  (`addWallSaveField`, `renderWallConfig`); blank is `DEFAULT_WALL_SAVE`, drywall 4–7 in. Core's canvas vision is
  untouched.
- **Weather control.** `weatherOptions(grade, power)` lists Table 7.3's rows its dice pay for plus the grade's extras
  (null for "all"). The player's pick goes to the GC's client by `askOrRun`, which re-checks it and calls
  `bringWeather` (`events.js`): `describeFury` and the event card, at no cost.
- **Chemical transfer.** The sample is the Mechanism's `chemicalSample` flag. `takeDose` (`covert-gear.js`) takes it
  from a Poison pick; Transfer spends a use and has the GC's client run `exposeTo` by contact.
- **Upgraded and Ahead of its Time** are miniature options: `miniatureChanges` adds `upgrades` (3 each) and
  `aheadYears` (10 a Caliber). `inventoryEntry` passes them as `gadgetUpgrades`, which `ownUpgrades` adds, and as
  `historicalCaliber`'s `ahead`.
- **Proteus modification** has the choice `secondHousing`. `applyProteus` (`module/data-models/gear.js`) marks the item
  a Proteus names with `proteusOf` and its Complexity +15/+2; `housingKeyOf` makes that item the gadget's in
  `gadgetOf` and the failed-save hook. The form is the `proteusForm` flag; `proteusMisfits` flags Size and Caliber.
- **Voice control** is a third `housingReach`, "voice", beside "remote".

## Conflict endings and the locks they leave (M123)

Pure rules: `module/rules/conflict-endings.js` (`ENDING_MOVES`, `endingMovesFor`, `STAY_INSIDE_LEAD`, `STRING_ALONG`,
`stringAlongState`, `LEGAL_ACTION`, `legalAction`, `SLOW_AMBUSH_DICE`, `KEEP_TABS_LEAD`, `COMPELLED_PENALTY`,
`FORGOTTEN_HOURS`), `intel.js` (`spurnedEffect`, `spurnedCap`, `CALLED_OFF`, `wonOverBy`, `wonOverFor`), `conflicts.js`
(`crisisRollers`, `largePreyCount`, `AIR_CLASSES`, `PERFORMANCE_CLOSE`, `closingIn`, `profilingDelay`'s `delay`) and
`own-gear.js` (`CONFRONT_FLAG`, `leftForConfront`).

- **One table of ending moves.** `ENDING_MOVES[type]` lists each role's moves and whether each is taken once
  (`each`: a chase) or one closes the rest. `endingMoves` (`actions-closing.js`) reads it for any finished conflict,
  `claimEnding` marks a move in `conflict.ending`, and the tracker draws `end<Move>` buttons for them
  (`conflict-view.js` `ENDING_ICONS`).
- **Reopening.** String along, Keep tabs and Stay inside reopen the conflict (`reopen`, `actions-endings.js`): status
  "active", no winner, a fresh round at the Lead given, `ending` cleared so the next end offers the moves again.
  String along counts `strungAlong`, which `situationModifiers` turns into the infiltrator's error range, and adds 2
  dice to the Prey's `reserve`.
- **Conflict kinds** (`conflict/kinds.js`): a type registers its own `endRound`, `newRound` and `infoLines` hooks
  with `registerConflictKind`. `nextRound` runs `endRound` (a manhunt's daily rows, a chase's fuel and Smash Defense, a
  hack's transfers and Access Point hours) and `newRound` (an infiltration's outside minutes, also run when an ending
  reopens the conflict); the tracker shows a type's `infoLines` (`conflict/info.js`) before the shared lines. The
  tracker runs any button whose action it has no handler for as the conflict action of that name (`HANDLERS`).
- **Stay inside** reuses the "held" step a lasting seduction waits in, with `conflict.inside` (the old winner): it's
  active for every reader, so its stress stays held, but no round runs. Seek a benefit goes to "choose" at Lead 2;
  Slip away ends it as it had, with no second set of ending changes. `withinTools` (`gear.js`) takes the best of
  the agent's organization's Tools and any a registered source lends (`registerToolSource`); the conflict code
  registers `insideTools`, the Tools of any organization the agent is inside. And `learnInside` re-runs
  `revealIntel` with `all` as the organization or a member changes.
- **Eject, the ambushes and the brainwash's picks** are cards and existing helpers: `legalAction` through the
  agent's standing, `grantAmbush` (`ambush.js`), `stealChanges` (Raid's `site` change and the highest cover blown),
  `sideNotes` for the forgotten event.
- **Spurned.** `endingEffects` adds a `spurned` mission effect when a seduction's Prey wins. `changeDispositions`
  refuses any rise from the Prey toward the Predator while it holds, so every shift path is covered.
- **Called off.** `endingEffects` passes the ending's reason to `conflictBars`, and a manhunt called off for publicity
  bars its Predator from any manhunt (`any`), which `barredBy` reads before starting one.
- **Conspiracy's second stage.** `applyConspiracy` offers already-turned members as "win over" picks: Friendly toward
  the agents and Unfriendly toward the organization, recorded as `won`. `turnedBy` lets them go, and `buildSide` adds
  them to a chase side whose agents won them.
- **A failed Trace** sets `conflict.traced`, and the GC's Hunt them down (`huntTraced`) builds a manhunt from it once.
- **Posting.** `setup.posting` ("site" or "hq") is the infiltration's Transfer posting; `showdownFoes` refuses the
  mastermind unless it's the HQ.
- **Confront.** `startFightCombat` marks an agent's weapons and armor that aren't Possessions with `CONFRONT_FLAG`
  (the combat's id), which `setAside` reads while that combat exists. As the combat is deleted, `onCombatDeleted`
  clears the mark from the fighters' items (`returnConfrontGear`).
- **Each participant's Crisis.** `applyAdvantages` gives every `crisisRollers` entry a prompt with its `actor`, which
  `rollForPrompt` rolls for. `resolveCrisis` takes each role's list; `crashSide`'s `only` crashes a lone runner.
- **The clock.** `passRoundTime` (`endings.js`) advances `game.time` by the round's length at `nextRound` and as a
  conflict ends, unless a combat runs alongside or the `conflictAdvancesTime` setting is off.
- **Small rows.** `largePreyCount` fills Table 6.14's large Prey group as a manhunt is built; `chaseDistance` takes a
  side's `closeIn` tick for a performance aircraft against another aircraft; a profile prompt carries its Table 6.15
  `delay`, which `resolvePrompts` rolls.

## Hacking and interrogation (M124)

- **Alongside a combat.** `combatFor` (`conflict/setup.js`) links a chase or a hack (`ALONGSIDE_COMBAT`) to a started
  combat. `combatStep` (`conflict/combat.js`) counts a hack's combat rounds in `combatRounds` and lets only the
  `combatRoundsFor(duration)`th start its next round; the reveal at the Predator's count is a chase's.
- **Transfers.** `startTransfer` (`actions-next.js`) stores `setup.transfers[side] = {seconds, rounds}` from
  `transferRounds` and `transferSeconds`. `nextRound` takes each round's `duration` off, dropping one that's done, and
  `situationModifiers` adds `transferPenalty` as a "transfer" row while it outlasts the round.
- **Core commands.** `CORE_COMMANDS` marks View File, Use Peripheral, Search System, Alter Records and Authorize/
  Restrict User `data: true`, so `commandsFor` offers them (the owner too, as a legitimate user). `askCommand` asks
  Search System's scope and Restrict User's mode and target; `runCommand` posts the pages (`pagesPerRound`), the
  remote −4, the rolled search time (`SEARCH_TIMES`), the lock change, or returns `falsify` so `openCoreCommands`
  opens the user's Falsify/Forgery check on their own client. The lock-out list is the computer's `lockedOut` flag,
  which `mayUse` reads (`lockedOutOf`) for anyone but the GC.
- **Acts and incentives.** `inflict` posts a damage card and, when `actQualifies`, sets `setup.duress` to the act.
  `incentivesOf` reads `setup.incentives` (ticks by key); `situationModifiers` sums
  them into one row, money's doublings added. `refusedByFreePrey` drops the daggered acts and every incentive when the
  situation is "leave", and the drawer disables those ticks with a hint.

## GC events and the mission (M125)

- **An event's NPCs.** `eventCast(event, input, context)` (`rules/events.js`) lists an event's groups: role, sample
  (`CAST_SAMPLES`, or null for the GC's pick), Tier, count (a number or a formula, `each` per leader, `cap`) and a
  note. `bringEvent` stores `castInput` and `cast` on the card and adds Bring them in; `bringCast` asks what the cast
  depends on (`castContext`), makes each group with `makeSampleNpc` (`actions/companions.js`, which Subplots' NPCs use
  too) into the Events folder, and puts its tokens in a row beside the target (`placeRow`).
- **Wanted.** The hunt lives in the `wanted` world setting, `{active, escapes, attackedPolice, custody}`
  (`wantedState`). Its card's controls start the manhunt (`startWantedHunt`, a `wantedWave` detective as Predator with
  officers or SWAT), count an escape and mark custody; New Mission calls `settleWanted`, which charges `springPrice` to
  each agent in custody and clears it.
- **The event log.** The `eventLog` world setting keeps what later triggers read: `blasts` (logged by `placeBlast` at
  `ATTENTION_BLAST` or more) and `escapes` (logged by `postEnding` when NPC Prey win a chase or manhunt from agents),
  each the last 20 with their scene and mission epochs, and `gear` (`{picked, home}`, from End Mission). The mission
  log's entries add `ignored` (`ignoredObjectives`). `detectTrigger` (`actions/events.js`) reads them with
  `blastTrigger`, `loggedRecently`, `gearHomeTrigger` and `thiefTrigger`.
- **Rival Approach.** The card stores `rival: {offer, dice}` and offers Team accepts and Someone refuses. Accepting
  asks each player agent's answerer through `askAnswerer` (the `rivalOffer` query); the first no withdraws it. Struck,
  a bribe makes each agent a contact item flagged `rivalBribe` at `rivalApproach(dice).contact`; `callContact`
  (`actions/contacts.js`) brings its person with no check (`bringPerson`) and sets `bribeSpent`, after which it
  refuses. Either way the card's flag drops the two controls.
- **The worksheet.** The ledger gains `plot`, `motivation`, `sceneList` (`sceneEntry`) and `reserveEvents`
  (`reserveEntry`, timed by `RESERVE_TIMINGS`); `normalizeMission` fills them for an older ledger. `startScriptedScene`
  (`actions/mission.js`) runs after End Scene and the Intel Phase's end: when `scriptedDramatic(ledger,
  missionScene(...))`, it calls `startDramaticScene({how: "scripted"})`, which skips the question and the 4 dice.
- **The crucial check.** `crucialCheck(grade, threatLevel)` returns Table 7.6's row (`CRUCIAL_CHECKS`) with the TL
  added. `postCrucialTask` asks the form, the check (every skill's `checkChoices`) and the Challenges, and posts a team
  task card.
- **Net Worth scale.** The `netWorthScale` world setting goes into `campaignEffects` as `netWorthScale`, and
  `netWorthMoney` folds it into `money`, the multiplier every Net Worth amount already took for Historical money, so
  rewards, costs and penalties scale in one place. `standing` and `exposureReaches` take `money` for their Net Worth
  lines. A new agent's `_preCreate` sets `startingNetWorth(scale)`, and the builder's check expects it.
- **NPC gear Calibers.** The NPC model derives `equipmentCarried` with `shiftedEquipment(counts, caliberShift)`; the
  stat block and the build tab's line read it, and the XP reads the entered counts.
- **NPC ammunition.** `tracksAmmo` takes an NPC while `npcAmmo` is on. The weapon model reads its NPC owner's source
  category, promotion and extra stockpiles into `npcStockpiles`, which `ammoState` multiplies a full stockpile by.
  An unlinked token's items are its own, so it counts its own shots. The shared combat section and the Classic
  Record's Gear box show `shots` with Reload (`combatActions.reloadWeapon`), and End Mission's `refillNpcs` sends every
  NPC's `refillUpdates`.

## The long tail (M126)

- **Action parts.** Each ability that was a counter now carries a field an action part handles (`registerActionPart`):
  `spoil` (Red Herrings), `tradeIn`, `safeHouse`, `breakthrough`, `acrobaticsCheck` (Nimble), `questions` (Cold Read,
  its count in `value: "@startingDice"`), `intercept`, `rally` (True Believer, `value: "@classLevel"`), `coverUp`
  (`value: "@classLevel"`) and `errorDiscount` (Jinx, whose button only points to the card). Only a rule's `value`,
  `rounds` and counts resolve "@" formulas, so a number a part needs goes in `value`.
- **Spoiled squares and stashes** are GC-only Regions flagged `redHerring` ({by}) or `sceneryStash` ({result, name,
  item, by}). Red Herrings adds a roll-dialog part (`registerCheckDialogPart`, `dialogs/red-herring.hbs`) and a
  situation that sets `addedDc` and `state.redHerring`; `registerErrorActivators` lets the Cleaner activate the error.
  A finder's situation lists the stashes it reaches (`stashesReached`, line of sight through `sightWalled`), and the
  GC's button runs `stashFinds` and shows the Regions found.
- **Jinx** goes through `activateErrorWith` (`module/chat/check-card.js`), which both the opponent's error button and
  `activateErrorAs` use. Nothing there names the feat: `offerErrorDiscount` offers any action rule with an
  `errorDiscount` (Jinx's is 1) and a use left, spends the use, and the change carries that discount. The GC's
  `onChangeQuery` caps it with `errorDiscount` (`module/rules/check-card.js`) at the most the agent's rules allow, and
  `changeCard` takes it off the cost.
- **Results that stand in.** "Put Your Backs Into It!" records the Grunt's result as the card's `kept` result
  (`backsInto`, registered in `module/rules/class-abilities.js`), so `cardOutcome` reads it like an earlier critical
  success's.
- **Home region.** `system.homeRegion` is stored; the model derives `system.region` (`homeRegionOf`), which
  `module/actions/talk.js` already read for NPCs, and pushes `homelandWarning`, mapped to the Skills step.
- **Familiar hours.** `countOperated` (an `updateWorldTime` hook, the active GC's) adds each driver's seconds to the
  vehicle's `operated` flag, keyed by `operatorKey` (a UUID's dots would read as nesting in a flag). `preparePick`
  compares them with `familiarHoursNeeded`.
- **Subplot pacing.** A paced Subplot keeps its tries in `challengeAttempts` ({mission, scene, card}); `rollSubplot`
  reads each card's outcome and `challengeRefusal` decides.
- **Asked abilities** (`module/actions/gc-asked-abilities.js`) keep their state on their cards (`askedAbility`), and
  True Believer's rally on the Advocate (`trueBeliever`: {until, swayed, skills, level}). The rally's Morale
  immunity is a `registerMoraleExemption` (module/actions/morale.js), and its synergy an `ANY_CHECK` situation
  registered `quick`, so both reach a Morale check rolled with no dialog too.
- **The harness.** `deleteCreated` waits on `subplotCardsSettled` after deleting a test's messages, so a Subplot card's
  update can't reach the server after its agent is gone (found in M125's group runs). `restoreSettings` waits on
  `conflictsSettled`, since a deleted card's slot is freed in the conflicts' queue, and a save after the store was put
  back left part of a conflict in it, which every later draw of the tracker failed on (m162-record, 2026-11-29).

## Fixes against the book (M137)

- **Dodge as a derived target.** A `roll: "derived", target: "dodge"` modifier goes to `defenseParts`' `dodge` input,
  summed with the stances' `conditions.dodge` and zeroed when vulnerable, so `attackDefense` halves, ignores and doubles
  it with the rest. A plain `defense` modifier stays an untyped bonus in `origin`.
- **Multipliers.** `damageScale` merges with `"multiplier"` (`mergeEffect`): two above 1 add, less 1, and a fraction
  multiplies. `damageFor` hands the damage card `parts: {core, scale, after}` (the base with its flat bonuses, its
  multiplier, and the rolled bonuses after) when Impale or One-Two may use them; `marginDamage` rebuilds the formula
  from them, and falls back to wrapping the whole formula when they're missing (Cheap Shot's maximized dice).
- **Mission-long retries.** `retryPeriod: "mission"` on a check row makes `skillCards` (`module/actions/check-fields.js`)
  read the mission's cards for it and the scene's for the rest, through `missionCards`.
- **Prizes.** A `createItem` hook in `registerGearArrivals` runs on the active GC's client for every agent item
  and logs a Thief's prize to `eventLog.prizes` when the Intel Phase is off. Included parts are skipped.
- **A weapon's own training.** The `attackAs` item effect becomes `system.attackAs` (`attackAsOf`) on the weapon model,
  which overrides `proficiency` and `attribute` and reaches `attackBasics` through `basicsFor`'s `as`. One marked
  `ranged` attacks as a firearm (`attackKindOf`, used where the attack, its damage and its estimate take their kind),
  out to its `maxIncrements` (`weaponRange`). A clubbing shotgun keeps its category's kind. `operationSwitch.free`
  makes a switch take no action (`quirks.switchFree`).
- **Batteries that don't overrun.** `noOverrun` on a Mechanism kind (`MECHANISMS`) marks its `batteryLife`, and
  `spendUse` returns `empty` once the charge is spent, so `useCharge` refuses with no d20.
- **Head-only DR.** The `drOnly: {against: "calledShot"}` item effect sets `system.drOnly` on armor and armor upgrades.
  `wornProtection` keeps such a piece's DR in `calledShotDr`, which the combat profile carries and `drAgainstHit` meets
  on a Called Shot in place of 0.
- **Conflict-wide modifiers.** `promptModifiers` picks the `situationModifiers` rows that cover every check (`topSpeed`
  on Maneuver checks, `clues`, `strungAlong`); `rollForPrompt` passes them in the conflict link's `modifier` and
  `error`, and the late-return Bluff as a roll request.
- **Extraction** ends with `ended: "none"` and `reason: "extraction"`, which `actions-advantages.js` turns into
  `spycraft.conflict.endReasons.extraction`; "none" brings no ending changes, effects or bar.

## Feats and class abilities (M138)

- **Repeated feats.** A feat's `maxTimes` (null for no limit) and `repeatsDiffer` sit beside `repeatable`, and travel with
  `FEAT_RULE_FIELDS`. `repeatedFeats` (`module/rules/agent.js`) groups a character's non-temporary feats by name, in the
  order they were taken, and names each copy past what may be held: `repeated` (not repeatable), `tooMany` (past
  `maxTimes`) or `sameChoice` (a `repeatsDiffer` copy whose choice and pick match a kept one; an unchosen copy waits).
  Those copies join `idle` as lapsed feats do, carry `featChecks[id].repeat`, and raise `featRepeated`. A copy dropped on
  the sheet is warned and idle, never refused. The builder's feat row offers Take again while a repeatable feat is under
  its cap (the catalog index reads `system.repeatable` and `system.maxTimes`). Tool Shed's uses count by feat item, so
  each copy turns up its own kit.
- **Half-action checks.** The `checkTimeHalf` check effect, read by `halfCheckTime` (`module/rules/check-time.js`)
  before `freeCheckTime`, makes a full action or more 1 half action. Tac-Squad Basics' half-action Coercion shares
  `uses.pool: "tacSquad"` with its free Threaten's `actionTime`. Fire-Team Mastery's free Stabilize is a
  `checkTimeFree` box once a round.
- **Lucky Break on a skill card.** `forceFailDue` and the `forceFail` card change (`module/rules/chance.js`) set
  `state.forcedFail`, which `cardOutcome` reads as `attack.forcedMiss`. `chance.js`'s `skillLuckControls` offers the
  target's `forceMiss` reaction on a skill card with `state.target` and a DC that succeeded by its `by` or less; the
  query takes the change alone, since a skill card has no `reactionsUsed`.
- **Drop reactions.** The `drop` reaction trigger reads `card.dropped`: `onDropQuery` (`hit-triggers.js`) flags the
  source attack card `dropped` (`isDropCard`). A reaction's `against: "chosen"` sends its free maneuver at an opponent
  the user targets, not the attack's target (Glint of Madness' Threaten; `REACTION_MANEUVERS` gains `threaten`).
- **Lead.** A team group card's `roller` (and `rollerBy`) makes `mayRoll` offer that participant alone. `openTeamChecks`
  lists team cards nobody has rolled, and `chooseTeamRoller` writes the roller through a GM query. Lent training reaches
  NPC allies (those on the holder's side of the scene): `deriveNpc` takes `lentTraining`, whose focuses join the skill's
  and whose proficiencies a non-combatant gains.
- **Errors only in sight.** `opposingAgent` (`check-card.js`) returns no agent when `seesToActivate` finds a wall
  between the user's character and the roller on the viewed scene, with walls read for sight. Tokens elsewhere, or none,
  leave it open. `errorActivatorsOf` (Red Herrings, a saboteur) isn't gated.
- **Clock time for abilities.** `advanceClockFor(actor, seconds)` (`class-dice.js`) moves the game clock through the GC
  outside a started fight; Assembly's build and strip use it.
- **Seize the Moment's start.** `bonusDiceRefusal` refuses a `flip` once a combatant has spent actions this round.
- **Assistance in a fight.** `assistanceRules` puts the Pointman's uuid on each rule as `holder`; a card field
  `assistedBy` records it, and the active GC's `createChatMessage` hook marks the combat flag `assisting`
  (`{round, helping: {combatantId: helped uuid}}`) and charges the Pointman's round. `assistRules` leaves out a holder
  assisting someone else this round.
- **Paid consultants.** A `contact` action's `fee` becomes the contact item's `hourlyFee` flag. `rollConsultant` puts
  `consultantFee` (`consultantFee` in `module/rules/contacts.js`: whole hours, rounded up, of the check's time; null
  amount when it varies) on the card. The `consultantPaid` card change and its button pay from the ledger once, through
  `hagglePrice` when the player gives both Haggle results.
- **Test Subject's four qualities** (`module/actions/test-subject.js`): `sizeSteps` (hulking) moves the agent's Size,
  which deriveAgent returns as `sizeCategory` (read by `actorSize` and the damage, detection, endurance and vehicle
  code); `augmentedItem` lets the gear sheet build in one Caliber I item (the `fitted` flag), which `fittedWeapon` then
  reads for an agent as for an NPC, and `basicsFor` counts as trained; the `naturalWeapon` action makes the picked
  Table 7.12 row's Caliber II weapon (the `naturalAttack` origin pick kind); the `alternateIdentity` status, set and
  ended by its two actions, raises the see-through checks' DC by 10 as an NPC's alternate form does.

## Subplots and Interests (M139)

- **Impending Doom's forms** (`module/actions/impending-doom.js`). The Subplot model's `doom` holds the `form` (force,
  contagion, deadline), the `contagion` id, the `deadline` world time, the `stake` and its `contact`, and the state:
  `lost` (a failed finale), `stakePaid`, `timeUp`, and two mission counts, `lastActive` (written by the payout, which
  ends the activation) and `savedIn`. `bringsSurprise` gates the surprise dice to the force form.
- **The doom's contagion** is a record in the agent's hazards flag like any other, but with `doom` (the Subplot's uuid),
  `due: null` and `held`. `exposeTo(..., {doom})` makes it in the secondary phase. `tickContagions` skips it, so it never
  comes due; `stepContagion` neither cures nor moves it, and adds the attribute damage its failures deal to `held`
  (`contagionEffect`'s `tally`). While its Subplot's `doomHolds` (open, contagion form, one chosen), `runningContagions`
  leaves it out and `treatContagion` refuses it, so Medicine, antidotes and vaccines can't reach it; `doomHeldDamage`
  gives End Mission's heal (`healedAttributes(held)`) and Surgery a floor. A `MISSION_END_ORDER.doom` step (55, before
  the heal at 60) rolls its save once a mission (`rollDoomSave`) when the Subplot was active. The active GC's item hooks
  make or release the record as the form, contagion or completion change, and a deleted Subplot releases it.
- **Time limit and stake.** `updateWorldTime` on the active GC marks `timeUp` once the clock passes the deadline and
  posts a GC card (`doomStake` flag) whose button runs `takeStake`. A `preUpdateItem` hook turns `failed: true` on an
  Impending Doom into `completed` with `doom.lost` (its XP is paid, `failurePays`), and the update posts the same card.
  A contact at stake has the new `unavailable: "subplot"`, which New Mission keeps, until the Subplot ends unlost.
- **Debt's collectors.** `makeSampleNpc` takes extra `items`; `sendCollectors` adds a weapon the GC picks from the
  weapons pack up to the mission's Caliber (`freePickFits` with `upToMission`). `preUpdateActor` notes an agent's
  wounds, injuries and consciousness in the change's options (`harmOf`) while a Debt is active, and the active GC's
  `updateActor` (or a new unconscious status) compares them (`collectorsWithdraw`) and posts a card that deletes the
  collectors' tokens, once until they're gone.
- **Amnesia.** An Amnesia's `hides` names a sibling Subplot's id, which gets `hidden`. `preUpdateItem` notes the old
  `hides` in the options and refuses `completed` on a hidden Subplot; the active GC's `updateItem` hides and unhides,
  reveals on a won Amnesia and posts a Drop/Keep card on a lost one (`amnesiaLost` flag). Hidden Subplots take no slot
  (`subplotsOpen`), have no Dossier button, can't be activated or complete at the Award, and are left out of a player's
  Dossier (`dossierLists`); the GC sees a Hidden tag that reveals one kept for later (`revealSubplot`).
- **Interests given up.** `interestsGivenUp` on the agent comes off the allowance in `deriveAgent`; `giveUpInterest`
  (`module/actions/interests.js`) removes the Interest and counts it, from the Back's line.
- **Discredited in the builder.** The Subplot step's Discredited row has a `system.drop` field (clamped to the least);
  `draftDiscredited` lists the falls for `creationSteps`' `discredited` issue and for `chargeBuiltDiscredited`, which
  Finish runs after the build is written.

## What things cost (M140)

- **Project Investment.** `investmentCharge` (`module/rules/check-fields.js`) is Table 2.8's money for a card's
  `investment` that isn't `free` (time only) or `complex` (a task's Challenges pay their own). `rollSkillCheck` refuses
  an agent without it on hand (`hasCash`) before anything is spent and adds a commit that `recordCash`es it once the roll
  is sure, beside the situation's own; the card's `investment.paid` says what was paid (`spycraft.investment.paid`).
  Optimize's situation sets `investmentDc` from the item's Complexity, as Weapon Focus's does, so the money isn't read
  at the Power Rating's DC. A kept result pays nothing.
- **Modify's money.** `modifyCharge(cost, share)` (`module/rules/repair.js`). `upgradePrice` is the upgrade's street
  value, a vehicle upgrade's worked for the vehicle, bought or a gear pick alike (Q5, M147), or null for a price per tire. The error's half
  is paid at the Apply. A critical failure with dice on it asks the GC (`askModify`, the result's `ask`): lost materials
  set the upgrade's new `materialsLost` (the price, 0 with none), which `modifySituation` leaves out until the In Play
  section's Pay (owner), Materials replaced (no price) or Waive (GC) clears it. Before M140 any dice meant a fault, so
  the materials branch never ran.
- **Canvass Area.** `PAID_TABLES` in `module/actions/dc-tables.js` makes `tableSituation` refuse a roller without the
  table's money (with the roller's cut); `applyFindings` pays `cardReading(state, "canvassArea").cost`, as Black
  Market's Apply does.
- **Restricted sales.** `restrictedPenalty` and `restrictedLotPenalty` (`module/rules/cash.js`). The Haggle dialog's
  "Restricted items sold" select, or a sale's restricted item and Caliber, runs `restrictedGate`: refused with no
  targeted buyer or a bar, through when trusted, and otherwise a confirm that posts an untyped Impress quick check with
  `oppose: resolve.resistImpress` (so the social code's GC Oppose button rolls the buyer) and `apply.kind:
  "restrictedTrust"`. Its Apply writes the social record (`recordRestrictedTrust`): `trusted` on every player agent
  on a success, the `restrictedSale` bar (mission) on the roller on a failure. `recordToward` keeps `trusted` for the
  mission, so the other social writes carry it.
- **Recharging.** `payRecharge` (`module/actions/battery.js`) offers an agent's Common Items (this mission's first,
  never the bundle's), cash, or the GC's waiver or lower pick; doses refill as before. The `rechargePlugged` item effect
  (the 12 †-marked gear rows) gives `batteryLife.rechargePlug` (`pluggedRecharging`: 1/4 of the life, rounded up to the
  hour). `power.plugged` is new: `plugIn` switches the item off and stamps `offSince`; `restedPower` makes a plugged
  item fresh once `rechargePlug` has passed; `unplug` keeps what it gave back; `switchOn` unplugs.
- **Refuelling.** `refuelCost(range, movement)` and `fuelLoadsIn` (`module/rules/vehicle-upgrades.js`). The fuel
  upgrade's note became a `fuelLoads: 2` item effect (a `VEHICLE_UPGRADE_EFFECTS` key), and upgrades have a new
  `loadsUsed`. `refuelVehicle` spends a load from a fitted fuel upgrade first, then asks the driver's or the user's
  agent's cash or the GC's waiver; with no agent to pay, the GC's refuel is the waiver.
- **Vehicle upgrade terms.** `vehicleUpgradeTerms(upgrade, vehicle)` reads "$n", "$n/×m", "n%", "per tire", "per 5-ft.
  sq." and "$n × range"; `workedTime` the "/×m" times; `sizesOverLarge` counts in SIZE_ORDER, not vehicles.js's hazard
  order; `printedDollars` reads "$4.5 million". `upgradeTerms` and `termsValueText` (`module/actions/repair.js`) feed the
  Modify card's reason and the installed upgrade's In Play line. `upgradeMisfit`'s new "factory" reason needs the
  target's `requested`, which the agent's inventory sets from the vehicle's pick source (`LIMITED_SOURCES`) when it has
  one.

## Skill-check side rules (M141)

- **Authenticate.** `authenticateResult(tier, {fake, dice})` (`module/rules/falsify.js`) is the verdict the examiner
  believes (reversed on an error or critical failure) and the maker questions (threat 1, critical success 1 + dice, 5 at
  most). `seeThroughSituation("analysis.authenticate")` with no forgery picked now leaves `apply.kind: "authenticate"`
  (GC) at Table 2.15's DC; a player's check carries `askFake`, so the Apply's `ask` lets the GC name a forgery after
  all. `tellVerdict` whispers the examiner's owners the believed verdict and gives the GC's card the truth, `wrong` and
  the questions; `applySeeThrough` adds it for an Authenticate against a forgery, reading a success that doesn't beat
  the forger (ties to the higher bonus) as a failure. The critical failure's +3 stays the `authenticate` lingering group's.
- **An optimized item's save.** `optimizedSaveDue(optimized, scene)` (`module/rules/repair.js`). `afterItemUse`
  (`module/actions/repair.js`, a `createChatMessage` hook on the active GC, beside `spotSabotage`) reads a check or
  attack card's items (`itemsUsed`: the attack's weapon, `kitItem`, `madeWithId`, and a new `powerItems` field, never
  the item a check is aimed at) and makes each due item's `optimizedSave` once. The Made with drop-down now offers an
  item optimized this scene (`checkItemChoices`). Codes: a code card keeps its `computer`, whose id each linked
  Mathematics check carries in `powerItems`; a crack posts its task and calls `afterOptimizedUse` once. A hacking side's
  round check (`rollForSide`) carries `sidePowerItems` (`module/rules/conflicts.js`): the side's computer by UUID,
  which `itemsUsed` resolves even when the roller doesn't own it.
- **Sabotage and Disable tells.** `tamperTell(kind, tier)`. A Sabotage error sets the item flag `tamperTell` ({by,
  name}); `afterItemUse` whispers the next user who isn't the saboteur (`spycraft.repair.tampered`) and clears it. A
  critical failure of either whispers the roller's owners and the GC that it worked (`fooledLine`, as security.js's).
- **Running jumps.** `canRunJump({load, armor})` (`module/rules/athletics.js`): a heavy load or worse, or full armor
  (the book's "heavy armor" names no class; full is the heaviest). `jumpSituation` reads the dialog's Table 2.11 pick
  and refuses the two running rows; the reason names the 20-ft. run up (`RUN_UP_FEET`). Each jump is capped at its multiple of the height typed on the sheet when `heightFeet`
  (`module/rules/creation.js`) reads it; otherwise the cap stays text (Q7, M147).
- **Swim, towing and lifting.** `swimFeet(tier, speed, {towing})`, `towLimit`, `liftOnClimb`. `swimSituation` and
  `climbSituation` put the Speed and the heaviest load (`loadout.carrying.capacity.heavy`) on the card; `bodyNotes`
  prints the swim and tow distances and the Climb card's lifting line.
- **Spotting a skydiver.** Table 2.12's rows have `spotDc` and `open` (`module/rules/dc-tables.js`);
  `skydiveSpotting(dive)`. The Skydiving card's GC button (`skydiveControls`, `spotSkydiver` in
  `module/actions/body-checks.js`) asks Notice or Search and the observers, rolls the open time on a GC card, then a
  quick check for each at the DC.
- **Retry timing.** Every skill card gets `rolledAt` (a card field in `module/actions/check-fields.js`).
  `lastFailure` adds `at` and `seconds` (`trySeconds`: minute units and longer only); `retryReadyAt` and `retryWait`
  (`module/rules/check-fields.js`) give the wait. The roll dialog's retry hint says it, and a retry of the same check and
  target too soon is refused for a player and asked of the GC (`spycraft.check.retry.overrule`). Not for a Retry entry
  of its own terms, a Complex Task's Challenge (`lastFailure`'s `task`), or a combat action's time; a try False Start
  stopped waits only to its restart point (`waitedSeconds`, `RESTART_SECONDS`).
- **Stealth's 30 ft.** A lingering effect may have a `reach`; the Stealth group's threat has 30. `lingeringEffects`
  takes `{tier, moved}` entries, a moved one dropping its tier. Stealth and Hide cards keep `scoredAt` (the token's
  scene and x, y; a card field in `module/actions/check-tags.js`), and `tiersWithPlace` measures it to the token now
  (`distanceBetween`), asking `spycraft.lingering.confirm.threatMoved` when either is missing and the edge would hold.
- **Stash Sizes.** `STASH_STEPS`, `stashFits` and `stashSizes` (`module/rules/detection.js`). `detectionSituation`
  lists only the Sizes that fit (on a person: the aimed-at character's or the roller's Size, 1 smaller; Conceal Action
  an optional item 2 smaller than the roller) and refuses a bigger one. Concealed Carry's smaller Size still counts
  only for the frisk's modifier.
- **Profession in a disguise.** M58's pose box (`module/actions/check-side-rules.js`) now counts only when
  `inDisguise` (`module/actions/falsify.js`, over `professionPoseInPlay` in `module/rules/skills.js`) holds: always for
  the Disguise check, Deception while the roller wears a disguise or cover identity, the spotting checks against one
  (or from a disguise's card). Otherwise the box is passed over with a note; the card's reason names the stand-in.
- **A façade's next look.** `watchAfter` takes `now` and the façade's unit and sets `dueAt`; `recheckDue`.
  `promptRechecks` (an `onClockTick` listener in `module/actions/falsify.js`) whispers the GC a note flagged
  `facadeRecheck` for each due observer and marks the watch `prompted`; its button (`registerNoteAction`) opens
  `startSeeThrough` with the observer preset, offered even off the scene.
- **Ambush's two actions.** `actionBudget({surpriseActions})` (`module/rules/initiative.js`) returns `surpriseActions`
  (0 outside a surprise round) and clears `oneAction` past 1; `spendAction` holds 2 to free or half actions.
  `combatantBudget` reads `ambushOf(actor).actions`, and the Fluid window tags the count.
- **Concentration's Table 2.37.** `concentrationDc` takes `situations` and adds one row of each condition family and
  situation kind (see Concentration under M26's readings); `module/actions/concentration.js` passes the record's GC
  picks (`pickSituations`, the prompt's Distractions button) or the weather's row (`situationsOf`), and the card's
  reason names them.

## Combat, injuries and conditions (M142)

- **Critical injuries healing.** `healInjuries(injuries, increments)` and `downtimeIncrements`
  (`module/rules/healing.js`). `healMissionInjuries` (`module/actions/recovery.js`) is New Mission's `injuries` step
  (35, `mission-steps.js`): every world actor with `damageKind` special, not a construct or dead, heals 1 increment,
  and one GC card lists what healed and what's left. A rest of a month or more heals 1 a full month (a rest part). An
  injury at 0 goes through `cureInjuries` (`medicine.js`, which `cureInjury` now calls), so the conditions it alone
  brought go; the limb is read from the injuries held, so it comes back with it. An internal rupture's or brain damage's −2 is
  permanent: as the injury heals, `lastingInjuryDamage` (`module/rules/damage.js`) turns it into 2 points of permanent
  attribute damage, for Surgery to heal (p19, p144; Q9, M147). Injuries at 0 that heal
  with the scene (bleeding) are left to the scene's end. The Rest dialog gained a Months unit.
- **What rest ends.** `restRecovery` and `recoveryLocks` (`module/rules/healing.js`), the rest part `restedConditions`
  in `recovery.js`, read after the rest's healing is written. Rest parts now get `resting`. "Slept" is read as asleep
  the whole rest, as the shots' and needs' parts already read it; the box's words say so now. Locks: `healthConditions`
  after the rest, `needsHold` (`needs.js`: going without still fatigues, or sleep deprivation's knockout, which its own
  clock ends) and `inExposure` (`environment.js`, cold or heat). An unconscious effect with no time of its own rolls
  2d4 hours once and keeps what's left on its `wakeAfter` flag; a timed one counts its duration. Exhausted cleared
  while a lock holds fatigue gives fatigued back.
- **Taunted.** The `taunted` status (`notCondition`), its `source` flag the taunter, given by `tauntBy` from the
  Taunt's win effect (`taunted: true`). `tauntBlock` (`module/actions/condition-play.js`, over `tauntProblem` in
  `module/rules/maneuvers.js`) stops a player's attack on anyone else, or a maneuver, as `rageBlock` does, and warns
  the GC; `takeAction` warns on a non-attack action that isn't free (its new `attack` option marks a grapple's). The
  first attack or attack-group maneuver at the taunter (`answerTaunt`), the taunter gaining one of `TAUNTER_DROPS`, or
  the combat's deletion takes it off.
- **Split checks.** `canSplit` (`module/rules/combat.js`) and an `ANY_CHECK` check situation in `combat-actions.js`: on
  the roller's own count with 1 half action left, a typed check whose row takes 1 full action (not taken 10 or 20, not
  made a half or free action by a feat, not a task's) asks; yes charges the half, `forfeitNextHalves(actor, 1)`, and
  returns a `splitCheck` note as `rolledInstead`. Its Finish button rolls the check (marked `splitCheck` on its card,
  so it isn't asked again) once a later round's count of the roller comes in the same fight. Checks charge no other
  action time, so nothing else changes.
- **Compulsions.** `rageMissed` and `fixationMissed` (`module/rules/condition-play.js`), read by `noteCompulsions` in
  the combat's `_onEndTurn`: the combatant's `attacked` and `moveKind` ("full" for a Run), and for a fixation whether
  `moveTo` ended nearer the source's token than `moveFrom` (null off the map, which counts). A GC note each.
- **Invisibility lost.** `invisibleRevealed` and `DISTURBING` (`module/rules/condition-play.js`). `revealInvisible`
  runs on every move of an invisible character or a combatant (`exertion.js`, before its combat-only part; `surfaceCost`
  now returns every surface entered as `surfaces`) and takes the invisible status off, as the page's "this condition
  is lost" says. A source that keeps it in step (the Invisibility Mechanism) puts it back only when it next syncs.
  Hidden stays. Core hands a changed invisible status to every drawn token of the actor, and a movement preview token
  (or one still drawing) has no mesh to filter, so the change mid-move threw in data preparation; `registerStatusEffects`
  now sets `CONFIG.Token.objectClass` to a subclass whose `_configureFilterEffect` skips a token with no mesh.
- **Surfaces.** `surfaceRoll`'s `{kind: "check"}` for balance and climb effects; `rollSurfaces` passes them over and
  the note's `surfaceChecks` buttons open `rollSkillCheck` with the check. Ladder and stairs ("diagonal" effect)
  squares count in `surfaceCost`'s diagonal tally; an even one stepped straight onto adds a square to `extra`, which
  doesn't set `slowed`.
- **Unaware targets.** `unawareChoice` (`module/rules/combat.js`) shows the attack dialog's `unaware` tick when the
  attacker is hidden from the target and its edge distance is within Reach, ticked when no started combat holds the
  target. `defenseFor`'s new `unaware` makes the target `exposed` (no Dex or dodge), only for the one targeted. Sneak
  attack dice already join, since hiding within Reach flanks.
- **Fire and height.** `aboveFire` (`module/rules/areas.js`): `characterRound` passes over fire Regions whose
  `elevation.bottom` (0 when unset) is 10 ft. or more below the token's elevation, for the burn and the catch-fire
  save.
- **Stacked cover.** `coverStruck` and `COVER_STRUCK` (`module/rules/combat.js`). `targetSituation` gives
  `coverParts`; an attack whose cover is the map's, with both parts above 0, puts them on its target, and the damage
  card's `cover` carries `parts`. `applyThroughCover` rolls the d6 and runs the saves for each layer in turn (scenery
  first), a selected token standing in only for the personal cover.
- **Acid on items.** `ACID_ITEMS` and `acidItemCount` (`module/rules/areas.js`). A damage card from an acid threat or
  critical has `acidThreat`; its "Acid on items" button (the attacker's owner or the GC, before it's applied) ticks up
  to 3 of the target's `saveUnits`, spends that many of the attacker's dice and stores `acidItems` (`{id, name, save}`).
  `hitFrom` carries them; `afterHit` puts them on the lingering acid entry (`items`), and `characterRound` saves them
  against each round's acid (`acidOnItems`), counting failures on the item. Nothing saves as the acid lands.

## Conflicts and organizations (M143)

- **A Raid's escape.** `raidEnding(caught)` and `raidPending` (`module/rules/conflict-scenes.js`). The `advantages`
  handler sets `conflict.raid = {status: "pending", round}` beside the earmarked dice; `nextRound` refuses while it
  waits (`spycraft.conflictScenes.raidFirst`). `callToAction` and `stageActions` read `facts.raid`: the GC's Escaped
  and Caught (`raidEscaped`, `raidCaught`) replace Next round. Both run `settleRaid`, which `finish`es with "none"
  (no winner, so `endingChanges` blows no cover and `conflictBars` sets no bar) or the Prey's side.
- **A favor's time.** `favorTimed(conflict, side)` marks a favor `timed` when the winner's Strategy has `favorTime`
  (Table 6.17's **). `demandFavor(conflict, side, {minutes})` adds `favorSeconds` to `duration` and to
  `favorTime: {round, seconds}`, which `roundLength` adds back (`favorTimeThisRound`), so a length worked out again at
  the reveal keeps it. The tracker's Call in a Favor asks the minutes only for a timed favor.
- **A Profile's check.** `PROMPT_CHECKS` and `promptCheck(kind, pick)` (`module/rules/conflicts.js`) replace
  `rollForPrompt`'s table; the Profile has two. `#promptContext` gives `checks` when a kind has more than one, and
  `checks.hbs` draws a button each (`data-check`), as it does a brainwashing Crisis's saves.
- **Public Image.** `PUBLIC_LEVELS`, `publicKinds(image)` and `factIsPublic` (`module/rules/intel.js`). `hiddenFacts`
  never offers a public goal, Site, location, or a public leader's or member's profile, stat block or code name (public
  Sites count as found, so Transfer goes for the HQ), and `knowledgeOf` lists them for every knower with `public: true`
  (a public leader's or member's facts as `"public"` in place of knowers) and returns `learned` for whether anything
  more is known. `memberKinds` now carries `leader`, which picks the facet. The Intel window tags them
  Public record, has no Forget for them, and shows a player an organization's public record only when the player can
  see the actor or has learned something of it.
- **Sites.** `siteServes(key, entry)`, `siteCategories` and `weaponRequestKind` (`module/rules/site-requests.js`, kept
  apart from `organizations.js` because `gear-kinds.js` reaches `rules/gear.js`, which imports it). The Request dialog
  checks `siteCategories`; a granted pick's flag carries `site`, and `choicesFor` (`module/actions/pick-items.js`)
  lists only what the Site serves (the catalog now indexes `system.vehicleType`). The card says which Site helped.
- **Involvement.** `INVOLVEMENT` and `involvement(conflict, role, seconds)` (`module/rules/conflicts.js`);
  `involvementFacts` (`module/rules/conflict-view.js`) gives the board one fact a role. Nothing enforces it.
- **The Agency's growth.** `GROWTH_DAYS`, `growthDue` and `growableRatings` (`module/rules/organizations.js`); a new
  stored `grownAt` (world seconds, null until the clock first sees the organization). `offerGrowth`
  (`module/actions/organization.js`, an `onClockTick` listener) runs for organizations with a player's agent among the
  members: it starts the count, and once due posts a GC note flagged `organizationGrowth` and starts it again. The
  note's Raise a Rating (`growOrganization`) asks which Rating, raises it with `raiseRating` and marks the card.
- **Interrogation exposure.** `actInfraction(act, {bystander})` (`module/rules/conflicts.js`). `inflict` flags the
  Predator's roller with `flagInfraction` once the act qualifies: torture as `honorCode.brutality`, violence as
  `honorCode.harm` only when the Prey's token is neutral, as a hit on a bystander is judged.

**Readings of the book to know about:**
- A Raid's escape ends the infiltration (Q11): got out, nobody wins; caught, the Prey wins.
- Only Table 6.17's ** marks are followed; they match the five Strategies the cards print the note on.
- On Record and above are public (p394 names On Record; Prominent and Renowned are more widely known). The methods
  facet has no fact of its own. A public leader or member is known as one learned would be (Q12, Alex's answer): an
  agent's or special NPC's profile, a special NPC's code name, a standard NPC's or animal's stat block. Code names and
  proxies are what secret leaders use (p395). A public stat block's entry shows it, but its sheet is opened only to
  those who learned it (`shareStatBlocks`).
- Table 6.21 puts the Media Studio's Invitation requests under Resources, but invitations are Security picks (Table
  4.12, p233), so it serves those. Close-range weapons are the melee and hurled tables; firearms are those a handgun,
  rifle, shotgun or SMG proficiency fires (the SAW too); heavy weapons are the rest (GPMG, HMG, flamethrowers,
  explosives, mortars, launchers). Vehicle weapons aren't gear picks. Ammunition counts as either.
- An unrounded half (brainwashing, infiltration) is taken to the minute, rounded up, as the pages that round say; a
  hack's is rounded down to whole combat rounds.
- Growth is offered at three months (30-day months), the short end of three to six; the card says the GC may wait.

**Left to the GC:** which Housing a Garage's or Lab's Gadget goes in (the card names it); whether an interrogation act
was intended, and violence against a Prey who isn't a neutral token; whether to grow the Agency when asked; who really
gives each side's share of a round.

## GC events and NPCs (M144)

- **Nature's Fury's weather.** Each lasting intensity of `NATURES_FURY` (`module/rules/events.js`) carries `weather`,
  the scene flags it sets by group (`HAZARD_WEATHER`'s fog, precipitation, storm and wind); `furyWeather(intensity,
  {snow})` turns a thunderstorm to a snowstorm, and a hurricane, blizzard and dust storm set their wind too.
  `describeFury` keeps the rolled `duration` on the card and adds Set the weather (`setWeather`, `actions/events.js`):
  on the viewed scene it writes the flags (and `weather.fall`, asked for rain or snow, `furyAsksFall`), clears what an
  earlier card set there if it still holds, and stores `furyWeather: {kind, key, weather, snow, start, halfway, ends,
  halfwayDone}` (`furyClock`). `tickWeather` (an `onClockTick` listener) reads `furyClockDue`: halfway, a GC note
  flagged `furyHalfway` whose button runs `rollWorsen`; at the end, `clearWeather`. Table 5.14's senses and Table
  4.76's vehicle hazards read the flags as before.
- **The wind.** `WIND`, `windAttack`, `windSlows` and `windFireSave` (`rules/events.js`) read the scene's
  `weather.wind`. `module/actions/weather.js` (`windOf`, `windyScenes`, `actorWind`) is kept free of heavy imports so
  the agent and NPC models can add `windSlows(actorWind(actor))` to `hampered`. An unlinked token reads its own
  scene's wind; a linked actor the first scene in wind that holds its token, the active scene first. It's read from
  the scenes' tokens, never the scene a client views, so every client derives the same Speed. `attackOptions` adds
  `windModifiers` to the feats list (so the targeting readout sees it too), `rollAttack` refuses a tornado's hurled
  attacks to a player (`windBars`), and `fireRoundEnds` (`actions/hazards.js`) takes `windFireSave` off a fire's save.
  The scene's actors are worked out again when a weather flag or a windy scene's `active` changes, a linked token
  comes onto or off a windy scene (`createToken`/`deleteToken`), and once at `ready`, since actors are prepared before
  the scenes are.
- **The wind's direction.** The scene's `weather.windTo` is a `WIND_DIRECTIONS` key (`rules/events.js`: the compass
  points in `COMPASS`'s order, `windAngle` the canvas angle, `rolledWindDirection` a d8). `setWeather` asks for it
  (`askWindDirection`) once a wind blows and keeps it in `furyWeather.windTo`, so `releaseWeather` clears it with the
  rest; the scene config adds its select (`addWeatherFields`). `module/actions/wind.js` draws the arrow: a badge in
  `#interface` (`spycraft-wind-arrow`, styled in `spycraft.css`) for the canvas scene when `windArrowShown` (a wind
  that takes Speed), redrawn on `canvasReady` and on the scene's weather flags changing. Its `moveToken` hook sets a
  wind-powered vehicle's `system.wind.heading` from the way its token travelled (`windHeading`), on the mover's
  client. `furyOn` names the way in a wind's push line (`pushedToward`).
- **The rest of Table 7.3.** `furyOn(actor, fury, report)` holds one character's save, damage and condition; on a
  failed save it adds a `push` (`pushedBy`: feet and lethal dice) or a tornado's pull (`TORNADO`: rounds of 1d10, then
  `openFall` from the rolled height; `openFall` now takes `{feet}`), and it exposes the `contagion` (a flash freeze's
  `disease.cold`, a volcano's `nature.volcanicGas` from `NATURE_CONTAGIONS` in `rules/contagions.js`). An
  earthquake's Apply gives the `quaking` status (`notCondition`) with `quakeAdds(penalty)` as its adds, its `fury`
  flag and the rolled rounds; `quakeRound` (an `onRoundStart` listener) runs `furyOn` again for intensities marked
  `each`. `strike` (`lightningStrike`, once a card) and `bomb` (`volcanicBombOn` and `volcanicBomb`, spending the
  GC's dice each time) hit the targeted actor, else the first selected.
- **A runaway vehicle.** The hazard form gains `vehicleSize` and `mph`; the card keeps `runaway: {count, bonus, size,
  mph, grade}` and Ram the selected (`runawayRam`): each selected (else targeted) character up to the count is rolled
  at `1d20 + bonus` against `attackDefense` (`runawayHits`, Q13), and a hit posts `collisionDamage` as a damage card
  with its AP and takedown. Once a card.
- **Joining a fight.** `joinOffered` (`rules/disposition.js`); `joinCandidates(combat)` and `offerJoinRolls`
  (`actions/disposition.js`, a `combatStart` hook on the GC's client) post one GC note flagged `joinCombat` listing
  the scene's NPCs out of the fight, not villains, not out of action, that `perceivesToken` one of the combatants;
  each button runs `rollJoinCombat` once.
- **A Responsibility.** `bringCast` makes the responsibility friendly, flags every cast actor's `eventCast.role`, and
  logs `responsibilities: [{actor, name, untilScene}]` in the event log (`responsibilityUntil`). End Scene calls
  `endSceneResponsibilities(ended)`, which posts and drops those `responsibilityLeaves` says are gone. An
  `onHitLanded` listener flags every player agent `honorCode.allowHarm` once a scene when the Responsibility is hit
  (its actor flag `responsibilityHurt` holds the scene).
- **Wire fu.** `campaignEffects` gains `freeMovement`; `wireFuFalls` (`rules/campaign-qualities.js`). A `moveToken`
  hook in `actions/falling.js` (the mover's client, with the flight map reading on) posts a GC note flagged
  `wireFuFall` when a player or special character's move ends above the ground with no flying Speed; its Fall opens
  the Fall tool at that height. The halving was already `campaignHit`'s.
- **Mounts.** An NPC's `rider` is now a list of actor ids (`migrateData` reads an old single id); `mountCapacity` and
  `mountHolds` (`rules/npc-qualities.js`) let riders of mixed Sizes share the mount's back, and the model's
  `_preUpdate` drops riders past it with a warning. What read the rider reads `rider.includes(id)`, and Morale's
  trained-animal cap the first rider (`npcSituation`). The Modern NPC sheet's Riders field is a multiple select, and
  a mount's play lines say how many it carries.
- **Trained animals' errands.** `errandLimit` and `errandFits` (`rules/npc-qualities.js`): `commandAnimal`'s carry and
  retrieve ask which item (the trainer's gear with a printed Size, or a Size) and refuse one bigger than the animal's
  Size less 2; seek posts the tokens within `senses.scent`.

**Readings of the book to know about:**
- Table 7.3's moderate wind gives −4 with hearing Awareness and Perception checks; Table 5.14 gives a moderate wind
  −2. The scene's wind flag drives Table 5.14's row, so −2 stands.
- A hurricane is "per severe wind" and a blizzard "per strong wind": their save, sprawl and push come with them, which
  the table's data didn't hold before.
- A flash freeze's "cold contagion (see page 231)" is read as Table 4.70's cold, the only contagion of that name; the
  page reference matches neither page numbering.
- A thrown melee or unarmed weapon counts as a hurled attack for the wind.
- A tornado's "only move possible is 5-ft. bonus step" leaves Speed at 0.
- An earthquake's status lasts its rolled rounds; out of combat they don't run down.
- A runaway vehicle the GC gives no Size or speed is a Large one at 30 MPH.
- Riders of mixed Sizes share a mount's back in proportion (a Large horse: 2 Medium, or 1 Medium and 2 Small).
- Extended training (Q14, built at Alex's word): each application is a proficiency and a Drive focus together, so
  `parseStatBlock` ranks it with `extendedTrainingRank` (the larger count). Fleet's "maximum 60 ft." (Q15) caps its
  increase (`NPC_QUALITIES.fleet.max: 6`); `SPEED_LIMITS` no longer caps Speed, since the race horse prints +50 ft.

**Left to the GC:** where the wind or a flood pushes a character; whether a wire-fu character stands on something
stable up there; which of the tokens a seeking animal smells holds what it's trained to find; a blizzard's hourly cold
damage; rain putting out flames; a volcano's sight and hearing fractions; lightning's one-round sight and hearing.

## Gear in the packs (M145)

- **Team picks.** The gear model gains `perTeam`, which `scripts/parse/gear.js` sets from Table 4.9's † footnote
  (`TEAM_GEAR`, "to each team member") on the marked radio rows only (Q16, M147). `giveArrivals`
  (`actions/gear-arrivals.js`) counts out any `perTeam` mission pick, not only vehicles.
- **A kit that is two kits.** The item effect `alsoKit` ({kit, grade}) is read in `KitModel.prepareDerivedData` into
  `system.alsoKit`, carried by `inventoryEntry`, and `deriveLoadout`'s kit pass counts the item under both names, so
  `kits` and `kitItems` name First Aid Kit III for "Surgery Kit" too (a real Surgery Kit II still wins).
- **A dart gun's poison.** `giveArrivals` leaves the "12 doses of any Caliber I poison" inclusion (`DART_POISON_TEXT`)
  to a note flagged `dartPoisonNote: {actor, weapon}`; its Choose the poison button (`chooseDartPoison`) offers
  `dartPoisonOptions` (Caliber I, and Caliber II marked as spending the upgrade), creates the Poison pick with
  `includedWith` the gun and `poisonStock` `{doses: 12, antidotes: 0}`, and sets the gun's `dartPoison: {caliber}`
  flag first. `inventoryEntry` turns that into `poisonUpgrades` (`dartPoisonUpgrades`), which `deriveLoadout` charges
  to the gun. A dart's hit carries a dose as before: the Poison pick's Dose loads it on the weapon.
- **Gear in use.** The gear model gains `ready` (as weapons have), since `heldGear` keeps a rule marked `drawn` only
  while `entry.ready === "drawn"`, and no gear could get there: the parabolic microphone's hearing never applied in
  play. The `fieldGear` play section gives any gear with a `drawn` rule Use / Put away (`useGear`, a half action in a
  fight). Field glasses' note is now `senseVisionPerWis` 100, `drawn`.
- **The flashlight.** `fieldGearKind` knows it (`flashlight`); `shineFlashlight` spends a half action, rolls
  `1d20 + rangedBonus` against the target's `attackDefense` (`flashlightHits`, as the grapple gun rolls), and a hit
  gives the `dazzled` status (`notCondition`, `tags: {VIS: -1}`) for `FLASHLIGHT.rounds`, through the field-gear query
  for a target the user doesn't own.
- **The interceptors and the laser microphone** (`actions/surveillance.js`). A tap with `setUpMinutes` shows Set up
  (`setUpTap`: `advanceClockFor`, then the item's `tapSetUp` flag) and nothing else until it's done.
  `tuneTempest` rolls an untyped Electronics (Int) check at `TEMPEST.dc` with `TEMPEST.tags` and the item as Made
  with; with a target it picks one of `computersOf(target)` not in `empHardenedOn(target)` (now exported from
  `actions/gadgets.js`) and within `rangeFeet(range)` (`tempestRefusal`), and spends its minute on the clock.
  `aimLaser` asks the surface's thickness and Damage save (`laserMicFits`), picks a point (`pickPoint`), and stores the
  actor flag `listeningPoint: {scene, point, at, item}`, adding `concentrating` in a started fight; `stopListening`
  clears both.
- **A second hearing origin.** `listeningPoint(actor)` (`actions/map-reading.js`) returns the point while
  `listeningHolds` (the token still where it was, concentrating in a fight). `senseCheck` takes `hearingFeet` and
  `perceives` takes `heardFrom: {feet, walled}`, used for the hearing side only; `senseModifier` and `perceivesToken`
  measure them from the point, with `heardAt` testing sound walls from it.
- **Gliding.** `glideMultiplier` and `glideDistance` (`rules/vehicle-qualities.js`): an unpowered (UNP) air vehicle
  glides 8×, a service aircraft 6× and a performance aircraft 4× the height lost (p297), plus the pilot's
  `glideMultiplier` effect (Wind Rider's 2, p195). The vehicle sheet's UNP reminder gives this vehicle's number, and the
  driver's when it's higher.

**Readings of the book to know about:**
- Table 4.15's ** says the field glasses' "Wis × 100" range is a flat maximum distance, not an increment, while
  their entry says they raise the base visual range "as shown". Like the parabolic microphone's Wis × 30 (the same
  **), it's read as the base visual range increment.
- The flashlight's −1 has no duration on the page; it lasts 1 round.
- The TEMPEST check has no table row, so its 1 minute is spent on the clock by the button, not by the check, and
  the Concentration tag doesn't start the `concentrating` status (concentration.js reads table rows only).
- An unpowered vehicle "may glide 8×… (if an air vehicle)": parachutes and hang gliders, being personal air vehicles
  with UNP, glide 8× too.

**Left to the GC:** which computer a TEMPEST interceptor tunes into when no one is targeted; whether the surface a
laser microphone is aimed at is what the player says; the light a flashlight throws; how far a glider actually
descends.

## Weapons, armor and vehicles in the packs (M146)

- **Ammunition.** `ammoProfile` (`actions/ammo.js`) returns `error` from `loadError` (rules/ammo.js), which
  `rollAttack` adds to `errorIncrease` beside an upgrade's `errorChange`; the attack dialog's hint shows it.
- **Two magazines and a cylinder.** The `twinMagazines` effect becomes quirk `twin`: `ammoTubes` splits a "6+6S40"
  code, the gear model stores the other magazine (`secondShots`, `secondAmmo`, `secondMagazine`, derived
  `otherMagazine`), and `switchMagazine` (`actions/weapon-quirks.js`) swaps them at `magazineSwitchTime`. The
  `cylinder` effect becomes quirk `cylinder`: `chambers` holds the rounds in loaded order, `cylinderRounds` takes the
  last `loaded` of them (so firing and card refunds are unchanged), Reload calls `loadCylinder`, `loadedAmmoItem` reads
  the next round, and `turnWeaponCylinder` rotates (`turnCylinder`, `CYLINDER_TURN`) with a new magazine id so a later
  refund can't land in the wrong stockpile. `refillUpdates` resets all of them.
- **Fitted to one wearer.** The `fittedWearer` effect sets `system.fitsOne` (`deriveArmorColumns`); `ArmorModel`
  stores `fittedTo` (set in `_preCreate` for armor, at install for upgrades as M52's grips). `inventoryEntry.misfit`
  makes `upgradedPiece` skip a misfit upgrade's changes and `deriveLoadout` give misfit armor nothing, with the
  `madeForOther` warning.
- **Shield bash.** `actions/shield-bash.js` (`registerShieldBash`) adds the `shieldBash` play section, an attack step
  that sets `shieldBashed` {combat, round, turn}, and `updateCombat`/`deleteCombat` hooks that re-prepare the struck
  actors. `rollAttack` swaps the shield for `shieldStandIn` (as the Boom Stick's club); `inventoryEntry.drLost`
  (`shieldDrLost`) makes `deriveLoadout` give DR 0/0 and keep the Defense.
- **Held only while holstered.** A `holstered` rule is kept by `heldGear` only while the host weapon is `stowed`.
- **Composite weapons.** `senseCharacter` (`actions/security.js`) runs `rollSensing` against
  `previewCheck(sleightOfHand, stashItemPerson)` at the detector's PR × 2 (`compositeAwareness`) when `compositeOnly`
  holds for every carried weapon (not set aside, installed or a vehicle's).
- **Wanted.** The Wanted dialog's weapon select lists team weapons with `wantedDiscount` or the Unmarked flag
  (`UNMARKED_FLAG`, now exported); `bringEvent` passes `wantedWeaponChange` to `eventCost` as `adjust` (never below 0).
- **Chases.** `capitalScaleLoser(conflict)` (`conflict/actions-check.js`) applies `capitalScaleRound` after
  `sureRound` when both sides roll Maneuver checks (`maneuverCrewedVehicle` counts). `turningOf(vehicle)`
  (`actions/vehicle-qualities.js`, with `raceTireTurning`) feeds vehicle Defense and chase setup.
- **Crashes and partitions.** The crash card's state gains `eject`; `data-crash-action=eject` rolls the save with the
  EJS aboard rule ticked and `postEjection` posts `ejectionDamage`. `partitionControls` (`registerDamageControls`)
  calls `applyThroughBarrier(message, dr)`; `applyTo` takes `barrierDr` as it takes `closeDr`. `upgradedVehicle`
  returns `partitionDr` and `snowTires` into `system`.
- **Snow.** `vehicleHazardsAt` returns `snow` (`inSnow`), and `vehicleHazards` reads the off-road column for a
  snow-tired vehicle in it; the sheet's `[data-tires]` span says so.
- **Firing ports.** The vehicle actor stores `firingPorts`. The `portGunner` attack step (order 61, `firesThroughPort`)
  adds the status, which `aboardCoverOf` reads into `aboardCoverStep`'s `port` and `expireSmashDefense` ends.
- **Unlit fuel.** The attack's weapon context gains `trained` (a `WEAPON_CONDITION_KEYS` entry), so the asked
  `unlitSpray` + stress box is offered only with the proficiency. `damageFor` gives the part `unlit` and
  `fireFormula`; Douse the square (`area.js`) places a Region flagged `doused`, and Ignite the fuel calls `startFire`
  and deletes it. `onRegionQuery` removes a doused Region for a player.
- **Casings.** `attackArea` reads `hotCasing`; `placeArea` posts a note flagged `casing` {weapon, dice, rounds,
  combat, round, time} for the cloud or blast, whose button refuses once `casingHot` fails.
- **Cruise missiles and painting.** `delayAttack` (`hang-time.js`) takes `cruise` and stores `missile` on the note.
  Shoot it down runs `rollAttack` with `preset: {missile}` (no map target, Defense 20, no hang time); the damage card's
  Damage the missile calls `damageCarriedItem(null, …)` and a failure sets `shotDown` and drops the AMMO flag. A
  laser-guided note stores `guided.laser` and `guided.painter`; Aim or paint checks `paintRefusal` and `nextAim`, and
  the query `${SYSTEM_ID}.hangTime` writes notes the user doesn't own.
- **Boomerangs.** The `boomerang` attack step (order 51) stores `attack.returns` {token, x, y, combat, round};
  `afterBoomerang` drops it; `catchBoomerang` is a card control gated by `boomerangBack` and the square.

**Readings of the book to know about:**
- A cartridge Table 4.81 doesn't list can't be hot-loaded (p318 *), so it gets no +1 error either.
- A cruise missile prints no Size, so one failed Damage save breaks it, and a broken item can't be used (p226).
- "Paved road" is terrain with no Maneuver penalty, as race tires' traction damage already reads it.
- An IFV's "near-total cover" is ¾ (Q20); race tires' unnumbered decrease is −1 (Q19); a shield bash is Blunt (Q18).

## Class abilities left as counters (M147)

- **Action parts.** `switcheroo` and `crowdControl` (`module/actions/class-extras.js`) and `doppelganger`
  (`module/actions/doppelganger.js`, registered from `registerIdentities`). The pure rules are
  `module/rules/class-extras.js` (`decoyWait`, `crowdTargets`, `crowdRound`, `crowdClash`, `followsCrowdOrders`) and
  `module/rules/doppelganger.js` (`doppelgangerRefusal`, `portrayalLevel`, `cappedAgentData`, `cappedThreatLevel`,
  `copiedParts`). `COUNTERS` in `tests/rules/packs/action-rules.test.js` is empty.
- **Card flags.** `switcherooCard` {holder, at, cargo}; `crowdCard` {by, byName, text, targets, combat, round, at};
  the GC's `crowdClash` {cards, targets} and `crowdRound` {combat, round}. Actor flags: `switcheroo` on the
  Transporter, `crowdControl` (a list) on each instructed NPC, `doppelganger` {of, from, persona, mission} on a copy.
- **Clocks.** The decoy's minute reads `game.time.worldTime`; the fetch's hour goes through `advanceClockFor`. Crowd
  Control's "next round" is the combat's next round, or a round's seconds (`CONFIG.time.roundTime`) out of combat.
- **Doppelganger copies** are world actors made on the GC's client through a query. An agent's copy is capped by
  draining an in-memory copy to read the feats it forfeits, then storing it undrained at the level played. Copies
  share the Faceman's action dice (`updateActor`, `mirrorDice`), are left out of `playerAgents`/`activeAgents`, and go
  at End Mission (order 85).
- **Rules as written (M147).** `featRefusal` and `AgentSheet._onDropItem` (Q2); `upgradePrice` charges picked upgrades
  (Q5); `heightFeet` caps jumps (Q7); `lastingInjuryDamage` (Q9); radio-only `perTeam` (Q16); `AMMO_KINDS.api` (Q17).

## The seventh gap audit (M148)

- **Effects.** `depthImmune` (actor, max), `stealthDex` (actor, any), `underwaterSpeed` (actor), `underwaterWeight`
  (item), and `airSupply`'s `onDemand`. Gear models derive `airOnDemand`.
- **Generous** on damage: `hitBoostable` and `generousHit` in `module/chat/damage-card.js`. The query
  `generousDamage` saves the die to a card the helper doesn't own. A Generous hit is marked `generous` (the helper's uuid)
  and `boosted`.
- **Spectacle** (p409–410) moves the Triumph line of skill checks only. Attack Triumphs stay at 75 (`resolveAttack`).

## Applying hits (M152)

- **Who applies.** `applyHitRefusal` (`module/rules/apply-hits.js`) and the world setting `playersApply` (off, "own",
  "auto"; registered in `registerDamageCard`). A player's Apply on a damage card asks the active GC
  (`applyOwnTarget` → the query `applyHit` → `onApplyQuery`), which checks the asker again and runs `applyHere`: the
  card's own target only, once (`applying`), through `applyTo` and so the actor's hit queue. The GC, and a player who
  owns both card and target, apply locally as before. "auto" applies a player's new card from `createChatMessage` on
  their client (`applyOnRoll`, `appliesItself`) unless an injury, acid's items or Gun-Fu's vengeance is still a choice.
- **Undo.** `writePlan` (`module/actions/damage.js`) returns `hitSnapshot`'s before and after of every path it writes,
  read from `actor._source` (after, once stored). `applyPlan` builds an `UndoEntry`: those fields, statuses added that
  weren't held, statuses removed, the fluid source, `source` (the damage card's id) and the save cards it posts.
  `postReport` puts the entries on the report's `hitUndo` flag with the words to redraw it; a silent hit with a
  `report.undo` array hands its entry to the caller. `applyTo` adds acid and fire it started (`noteLingering`).
  `module/actions/hit-undo.js` draws the GC's Undo and refuses by `undoRefusal`: a later standing report on the same
  actor, a resolved save card, or a written field that holds something else now (`changedSince`). Restoring writes
  `before`, removes and re-adds statuses, clears the fluid source, deletes the save cards, takes the target off the
  damage card (`unmarkApplied`) and strikes the report through (`damage-report.hbs`'s `undone`). An area's entries have
  no damage card to unmark, and what a hit set off elsewhere (drops, reactions, Threaten) isn't undone.
- **Change target.** `module/actions/retarget.js`: a check card control on an attack card (`retargetRefusal`,
  `retargetedState`), reading the GC's target with `defenseRulesFor`/`defenseFor`, `targetSituation`'s cover and
  distance, and the card's `attack.retarget` (ranged, range step, ignores dodge, written by `rollAttack`). Rewritten
  with `rewriteCheckCard`. On a damage card a damage control rebinds `target` and drops `cover` and `aimItem`.
- **Waiting.** `module/chat/waiting.js` reads damage, area, check (saves), contest (`contestWaiting` in
  `module/actions/contest.js`) and Refresh cards posted since the combat's `_stats.createdTime`, sorts them with
  `waitingEntries`, and `drawWaiting` puts the list under the tracker's header from `SpycraftCombatTracker#_onRender`
  and a frame after a card changes. `Combat#nextRound` on the active GC asks once a round (`confirmRoundEnd`; yes is
  the default, so macros and tests go on).
- **Fewer cards.** `postCheckCard`'s and `rollSave`'s `fold` option returns `{folded: card}` without posting.
  `rollAreaSaves` folds a special character's passed save with nothing left on it (`foldsSave`) into the area card's
  entry (`savePart`: `{dc, result, success, folded}`). `applyArea` gives standard NPCs a silent hit with a report each
  and posts one report for all of them (`postHitReport`), their undo entries with it.

## Conditions at a glance (M155)

- **Rules.** `module/rules/condition-tips.js`: `BOOK_CONDITIONS` (p342–344, the book's order), `HUD_STANCES`,
  `HUD_STATUSES`/`onHud`, `statusOrder` (the HUD's first, then the rest), `CONDITION_PAGES` (every status),
  `conditionTip` (a condition's lines from its `CONDITIONS` entry, plus `adds`; `TIP_LINE_KEYS` lists the keys),
  `conditionEnds`, `roundsLeft`, `handRounds` and `conditionNumbers`. `conditionIcon` (in `rules/conditions.js`, to
  keep the two files from importing each other) names a picture in `assets/icons/conditions`, which
  `scripts/condition-icons.js` draws.
- **Registration.** `registerStatusEffects` pushes `statusOrder()` with `hud: false` on everything off the HUD.
- **Words.** `module/actions/condition-tips.js`: `conditionLines`/`conditionTooltip` (HTML for `data-tooltip-html`,
  under `spycraft.conditionTips`, bars under `spycraft.turnPanel.bars`), `heldTooltip` and `heldRounds`/`effectRounds`
  for a held status, and `inFight`. `statusContext` gives each chip `tip` and `rounds`, the list `fighting` and
  `conditionNumbers` (`conditionNumbersLine`); the picker and the turn panel use the same tooltips.
- **Rounds by hand.** `roundsBox()` and the conditions template's `input[data-condition-rounds]` (kept across renders
  by `bindConditionSearch`); `giveCondition(actor, id, rounds)`. The token HUD: `registerConditionHud`'s
  `renderTokenHUD` hook (tooltips, statuses off the list taken out, `.spycraft-hud-rounds` over the palette, whose
  capture click arms `hudClick`) and `preCreateActiveEffect` hook (`timeHudEffect`). `updateCombat` (a new round) and
  `deleteCombat` draw combatants' open sheets again.
- **Numbers.** `AgentSheet`'s rows: `miscPart` marks a Misc part conditions make some of (`spycraft-box--conditions`,
  its tooltip), `splitConditions` splits it in the one-line breakdown, and an attack row's `atRoll` names
  `attackConditionPenalty`.
## Round and fight bookends, and the dials (M156)

- **Rules.** `module/rules/bookends.js`: `DOWN_STATUSES`/`isDown`, `ownRoundLine` (a player's harm, then their count),
  `newlyDown`, `roundHeadline`, `wrapUpSummary` and `veiledOutcome`. `module/rules/dials.js`: `DIAL_LEVELS`,
  `NOTE_LEVELS`, `dialLevel`, `dialVerdict`, `budgetRefuses` (over `spendAction`), `cantActLevel`, `noteMode`,
  `offTurnFree` and `flatFootedPlan`.
- **The dials.** `module/actions/dials.js` registers the world settings (`DIALS`: `budgetDial`, `movementDial`,
  `offTurnMovesFree`, `npcCantActDial`, `flatFootedDial`, `actionNotes`, `roundHeadline`) and reads them (`dial`,
  `tick`, `actionNoteMode`, `cantActDial`, `showsBudget`, `lateAction`). `budgetDial` defaults to off (M188), and its
  `onChange` redraws the tracker and calls `BUDGET_HOOK` for the open turn panels. The Settings page's GC-only `fight`
  group lists them. Readers:
  `actionBlock`, `canAct`/`mayTakeAction` (`noteCantAct`), `actionRefusal` (the budget at enforce), `actionUpdate`
  (its warning), `actionNote` (Aim, Brace, Press and the rest of the routine action notes), `onPreMoveToken` and
  `onMoveToken` (`freeMove`) in `module/actions/exertion.js`, and `startCombat`. `showsBudget` (the budget dial above
  off): `CombatTracker`'s dots, `FluidInitiativeApp`'s pips (`showBudget`) and `splitSituation`'s
  prompt. `lateAction` (`lateVerdict`: refuse at enforce, else warn): `fightDefensivelyCombatant` after acting, and
  `undoTurnChange`/`turnUndoOffered` for a Press or Delay taken back after acting.
- **The round's end.** `#settleCombatant` keeps `#endOfRoundHarm`'s lines for the owner's whisper (`tell`) and pushes
  the reeling into `headline`; `#endRound` compares the combat flag `downAtRound` with who's down now and posts the
  public line when `roundHeadline` is on.
- **Wrap-up.** `module/actions/wrap-up.js`: `postWrapUp` on `deleteCombat` (active GM, a started fight past round 0),
  template `chat/wrap-up.hbs`, flag `wrapUp` (`actors`: UUIDs). `activateWrapUp` wires End scene (`endScene`), Rest
  (`rest` per special actor) and Reload (`reloadFromStockpiles`, sharing `loadFrom` with `reloadWeapon`) for the GC
  and strips the buttons for anyone else. `hazardsOnScene` lists the scene's hazard Regions.
- **The hidden Defense.** The check card's template draws an attack's outcome and Strafe lines twice, marked
  `data-spycraft-defense="shown"`/`"veiled"`; `veilDefense` (in `activateCheckCard`) keeps one for the viewer
  (`seesDefense`: the GC, or `targetReadoutDefense`).

## Running a crowd (M154)

- **Rules.** `module/rules/crowd.js`: `initiativeRolls` (players' characters alone, everyone else grouped by kind),
  `surprisePick`, `nextActingTurn` (the next turn, past the surprise round's losers, the defeated with Skip Defeated and
  those who can't act with passing over), `healthWord`, `standardHealthBar`/`standardBarCap` (the scene damage that
  makes the Damage save DC 20), `toughLeft`, `attacksTogether`, `nearestSeen`, `groupRow` and `groupCounts`.
- **Initiative by kind.** `SpycraftCombat.rollByKind` splits combatants by `initiativeRolls` (kind is `actorId`) into
  `rollInitiative` and `rollGroupInitiative`; `rollAll`, `rollNPC` and `startCombat`'s question use it. `kindOf` is a
  combatant's kind. The tracker's row menu (`_getEntryContextOptions`) rolls a kind again and attacks with it.
  `chooseMany` takes `picks` (buttons that tick just their ids); `setUpSurprise` passes every opponent and every agent.
- **Passing over.** The world setting `passOverUnable`. `nextTurn` reads `nextActingTurn` over `turnEntries`
  (`noActions` is "can't act"), runs each passed combatant's turn with `runPassedTurn` (`_onStartTurn` then
  `_onEndTurn`, whose M149 guards stop a second run) on the active GM, a player asking it (`passOver` query), then
  moves the turn. A round's opening (`combatStart`, `combatRound`) goes through `openOn`, which also opens a surprise
  round; its passed combatants are kept in `OPENING_PASSES` and run once the round's update is made (`updateCombat`).
  The tracker marks them (`spycraft-passed-over`).
- **Defeated.** `syncDefeated` (`module/actions/crowd.js`): a standard NPC gaining dead or unconscious is marked
  defeated in every fight, with the combatant flag `downed`; losing both takes back only a mark this set.
- **Health.** The NPC model derives `health` (special: vitality; standard: `standardHealthBar`) and `toughLeft`;
  `CONFIG.Actor.trackableAttributes.npc.bar` lists `health`. `SpycraftActor._preCreate` gives new agents' and NPCs'
  prototype tokens bars shown to owners (`DEFAULT_BARS`). The world setting `npcHealth` (none, word, bars):
  `shownHealthWord` (always for the GC); `healthToken` wraps `CONFIG.Token.objectClass`, adding the word to
  `_getTooltipText` and, for "bars", showing a non-owner's bars in `_refreshState` (the same names on v13 and v14,
  checked for M211). The tracker adds `.spycraft-crowd-row` under the name: the word, tough's pips (GC) and `readiedShots`
  (owner).
- **Group attacks.** `attackWithGroup(tokens)` asks the weapon and Burst once, then calls `rollAttack` per token with
  `quick`, `targets` (the user's target, else `nearestOpponent`: opposing, still acting, nearest by `distanceBetween`
  among those `perceivesToken` says it sees), `from` (the member's token) and `group` (stored on the attack card's
  state). `preset.trick` now accepts a basic trick, for the Burst. The group card (`groupAttack` flag, template
  `chat/group-attack.hbs`) is drawn again from its members' states on every render; members' cards carry
  `spycraft-group-member--folded` until the row's eye opens them on this client (`OPENED`). "Roll damage for the hits"
  runs `rollDamage` on each member card `cardAllows` damage on. Entry points: the token HUD (two or more controlled
  tokens of one actor), the tracker's row menu, and `game.system.api.attackWithGroup`.

## Boxes the system can tick (M151)

- **Rules.** `module/rules/known-boxes.js`: `HAZARD_AGAINST` and `DEVICE_AGAINST` (the words a save's `against` names),
  `hitHazards`, `needHazards`, `joinAgainst`, `againstContext`, `droppedThisRound`, `sufferedDamage`, `emptyBeside`,
  `finalRuleOf`, `snakeDie`, `strayCandidates` and `shownReminders`. `criticalMissOptions` takes `{safe}`.
- **New `when` keys** (feat-conditions.js), each unknown, so asked, without a fight or a map: `dropped` (rollerContext,
  from the combatant's new `dropRound`), `emptyBeside` (the attack's context, `emptyBesideOf` in stance-moves.js, read
  only when a rule asks it), `finalRule` (the attack's context), `targetMeleeHurt` (a FACT in opponent-facts.js) and
  `mapLight` (the attack's context: `readsMap("light")`). Their words are under `spycraft.featRules.when`.
- **Saves.** `saveContext`'s `against` is undefined when the save names nothing (the sheet's), so `against` rules are
  asked there rather than left out. Saves now name what they're against: a security device's (`securityDevice`), catching
  fire (`fire`, with the `ignite` consequence), held breath while `underwater`, a dive's pressure, food and water
  (`starvation`, `thirst`), nature's fury (`naturesFury`), and every save a special character's hit calls for gets its
  cold, fire or heat (hits.js). `failedSaveFluid` reads a list.
- **Stare Down.** `onDropQuery` (hit-triggers.js) stamps `dropRound`; `startManeuver`'s `used` clears it when a rule
  with `when.dropped` is taken. `actionTimeFor` now awaits `used`.
- **Unbeatable Stance.** The damage card carries `attackKind`; Apply calls `noteMeleeHurt` (standing.js), which keeps the
  target flag `meleeHurtBy` (a `HurtBy` record, as `hurtBy`) when the hit cost anything; `meleeHurtBy` reads it.
- **Opportunist.** `featFinalAttack` takes `finalRule` into `preset`, and `useFeatAction` passes the action's key.
- **Snake Strike.** Its `actionTime` rule (the Feint's alone since F-143) has `keepsDraw`: once the Feint takes it,
  maneuvers.js `snakeDraw` draws a stowed weapon not used this combat (close-combat.js `snakeDrawable`, against the
  combatant's `usedWeapons`, which `recordAttack` adds each attack's weapon to; `drawWeapon` with `free`, asked when
  there's more than one) and calls `recordSnakeDraw`, the
  actor flag `snakeDraw` ({weapon, combat, round}); `recordFeint` puts that weapon on a Snake Strike Feint's entry.
  `snakeFeintOf` reads it, and the FACT gives `snakeFeint`, which `rollAttack` turns into `snakeFeinted` with its weapon
  (`snakeDie`). A card the die went with carries `snakeStrike`; `syncHit` marks the entry `snakeSpent` on a hit
  (`markSnakeSpent`, `withSnakeSpent`) and takes it back on a miss.
- **Flurries.** `rollAttack` asks `splitKicks` (now with `hint` and `tooMany`) for a weapon's `flurry` with more than one
  target; `kickAt` reads a thrown attack's cover from the map and adjacency from the distance.
- **Stray hits.** `strayPick` (critical-miss.js): the GC's target, else a `chooseOption` of `strayCandidates` around the
  attack's target on the viewed scene.
- **Notes.** Upgrades' attack notes whose effects apply have no `scope` (sheets only); sights' carry `mapLight: false`;
  `ammoProfile` drops the tracer's reminder in a fight.

## Your turn (M153)

- **Rules.** `module/rules/turn-panel.js`: `moveBands`/`moveBand`/`movementLeft` over `movementAction` (the ruler's and
  the panel's bands), `conditionBars` (what a CONDITIONS entry's effects bar), `turnReminders`, `aimLost`, the Press and
  Delay undo (`turnUndoRecord`, `turnUndoRefusal`, `turnUndoUpdate`), `handEntered` (the `hand-` source prefix),
  `standOffAsked` and `stanceChoices`.
- **The gate without a warning.** `actionRefusal` (`module/actions/combat-actions.js`) is `mayTakeAction`'s body,
  returning `{key, data}`; `mayTakeAction` warns with it. `isOwnTurn` is `ownTurn` without the warning. `actionName`
  looks an ACTIONS key up under `combat`, `attack.actions`, `maneuvers.names` and `turnPanel.actions`.
- **The panel.** `FluidInitiativeApp` gains `#turnContext` (movement through `roundPace`, exported from `exertion.js`
  and shared with `moveFor`), buttons greyed by `actionRefusal` (`spycraft-barred`, `aria-disabled`; still clickable,
  so a click warns the reason), weapon rows and stances (status changes, charged by `onStatusChange`). The attack
  dialog's other actions are the targeting readout's (M197). `follow(combatant)` keeps one GC window
  (`FOLLOW_ID`) on the turn's combatant; hooks re-render every panel showing a combatant
  (`panelsOf`). `runAction` is the panel's actions for macros. Elements with `data-drag-action` drag to the hotbar.
- **Turns.** `module/actions/turn.js`: the client settings `turnPanelOpens` and `turnPanelSound`, `combatTurnChange` and
  `combatStart` opening the panel (`turnIsMine`: a player's own characters; the GC's, those with no active player
  owner), `hotbarDrop` (`macroData`: a weapon → `quickAttack`, a panel action → `combatAction`; one macro per key, by
  the `turnMacro` flag), the token HUD's button, and keybindings (Alt+T, Alt+A, Alt+E; unarmed, second weapon, Press
  and Reload unbound). The smoke harness turns `turnPanelOpens` off for the run.
- **Once a fight, and folds (M186).** `onTurnChange` runs on `turnPanelStep` (`module/rules/turn-panel.js`), with the
  module's `auto` state (`{ combatId, opened }`, forgotten on a reload): the panel opens (`open`, or the GC's
  `openFollow`) on the user's first turn of a fight and otherwise only follows while `FluidInitiativeApp.isOpenFor` says
  one is on screen. `follow` renders without `force`, since core's forced render maximizes and brings to front, and
  never makes the window. The player's notice and sound come on every own turn, whatever `turnPanelOpens` says. The
  hidden client setting `turnPanelState` (`turnPanelRecord`, `saveTurnPanel`, a one-level merge into `folds`) keeps the
  folds the user opened and the window's last `left`/`top`, read in the constructor (clamped to the viewport) and
  written in `_onClose`. The template draws a strip, the movement, an attention block and the weapons, then three
  `details[data-fold]` (`move`, `prepare`, `initiative`; M197 took out `attacks`, and the hand chips for terrain and Stand
  Off, which `onMoveToken` and `answerOffer` file; `move` and `prepare` are inline partials, drawn
  outside `.spycraft-turn` before the fight starts). `foldStates` gives each summary's state and `needed`; a needed
  fold is drawn open and its toggles aren't saved, and the open state comes from the context on every render, never
  the DOM. Closed folds keep their controls in the DOM. `move` draws two `.spycraft-fluid__buttons--thirds` groups
  (stances and Withdraw; the maneuvers), three to a row and without icons, wrapping to two before a label would clip
  (M193).
- **Wide (M193).** `PANEL_WIDTH` is 880 (`panelWidth` takes less on a small screen). The movement is in the strip, the
  attention block runs across, and `.spycraft-turn-columns` wraps three `.spycraft-turn-column`s by their flex bases:
  weapons, `move` and `prepare`, `initiative`. Before the fight the first isn't drawn. A fold starts open
  (`foldLeftOpen`); `turnPanelState` keeps the ones closed.
- **Quick attacks.** `rollAttack`'s `quick` passes `formDialog`'s `quick`, which renders the form off the page, runs
  its render wiring with a stand-in dialog and reads it with `FormDataExtended`, as DialogV2.input would; the shotgun's
  fire-or-club question is skipped (fire). Shift-click on a sheet's attack button, a readout row
  (`onRowClick` in `targeting.js`, the row's `data-weapon-id`; `pointer-events: auto` on usable rows only).
- **Press and Delay undo.** `pressCombatant` and `delayCombatant` write `system.turnUndo`; `undoTurnChange` refuses by
  `turnUndoBlock` (round, turn index, `spent`, `actions`) and writes the record back with `combatTurn` at the turn it
  kept, as `moveOnTurn` does.
- **The ruler.** `module/actions/move-ruler.js` sets `CONFIG.Token.rulerClass` to a subclass of v13's `TokenRuler`
  overriding `_getSegmentStyle` and `_getGridHighlightStyle` with `BAND_COLORS`, for an owner's combatant in a started
  fight. A waypoint's feet are its cumulative `measurement.distance` less the last passed waypoint's, added to
  `travelled`. Squares touching `stoppingSquares` are marked. The overrides have the same names on v13 and v14 (checked
  for M211); without `_getSegmentStyle` the class isn't installed.
- **Stand offs.** `combatant.system.standOffAsk` (null for the default); `offerStandOff` skips a combatant in a started
  fight that `standOffAsked` says not to ask; the question's tick sets it false. The panel's tick is at the foot of
  `prepare`, or under the weapons while the combatant has no count (M197).
- **Slowed by terrain (M197).** The tracker's row menu (`_getEntryContextOptions`) has the GC's −2, for ground no Region or
  scene surface marks. It's filed with `addFluid`, outside the `hand-` source, so its owner can't take it off.

## A conflict's state (M157)

`docs/plans/m157-m162.md` §3, M157 items 1–22. Every change still runs on the active GM's client, through
`conflictAction` and the serial queue in `module/actions/conflict/run.js`.

- **What a player's client may write.**
  - `spendReserve` answers with a token kept in `sides[side].reserveSpends` (the last ten). `refundReserve` gives
    back at most that spend, once. The check card's reserve entry carries the token from spend to refund
    (`register.js`; `check-card.js reservePayment` hands both the same entry).
  - `promptSkip` needs step `prompts` and a prompt with no status and no linked roll (`skipTooLate`). The window's
    Skip button follows the same test.
  - `pick` is refused once the opponent has a `calls` entry this round (`calledLocked`, p195).
  - `featMove` takes the character's uuid and the rule's `ref`. The GC's client finds the action rule on that
    character, who must be on the side and owned by the asker, checks its uses (`noSuchMove`, `noUsesLeft`), reads
    the move, pace, value and conflict from it, makes the move (`makeFeatMove`) and then spends the use. The action
    part sets `spendsUse`, so `useFeatAction` doesn't spend it first. Photo Finish is once a round for a side
    (`photoFinish[side]`).
  - Core commands (`core-commands.js answerQuery`) spend the grant in the conflict queue before the command runs and
    give it back (`refundCommand`, GM only) if it doesn't. The lock-out list is checked against both the user's own
    character and whoever would run the command.
- **Linked check cards** (`actions-cards.js`). A conflict keeps `cards`, the accepted message id by
  `round|prompt|side` (`cardSlot`), reset each round by `freshRound`. On the active GM's client, a new card is offered
  to `claimCard`. `acceptsCard` takes it only if the slot is free (or its card is gone), the round is current, and the
  author passes `controlsSide`. A deleted card's `freeCard` empties its slot, and the face-off says "delete the card to
  roll again". `readRoll` reads `conflict.cards` where it's set; a conflict saved before M157 keeps the old
  latest-seen index until its next round. Cards rolled while no GC was on are claimed at `ready`.
- **A boost after Resolve.** `resolve` keeps `unresolved` (the conflict as it was just before) and `rolled` (the rolls
  as read). While the step is `advantages` and nothing is applied, a changed accepted card (`cardChanged`, from
  `updateChatMessage`) restores `unresolved` and resolves again. The same winner keeps the Strategy use spent the
  first time and its Ghost in the Machine lock; a new winner gets the old use given back (`strategyUseAgain`). Applying
  the Advantages, a no-contest round and a Great Escape `settleCards`: each accepted card's state gets
  `conflict.settled`, `cardOutcome` turns off `canBoost`, and the card says why.
- **Run once.** `end` returns for a conflict that isn't active. `flatRoll` and `promptFlat` refuse a second roll
  (`rolledAlready`). `startChase` needs an active manhunt whose applied Advantages hold Chase, records
  `conflict.chase = {id, round}`, and refuses a second for that round or while the last runs (`chaseStarted`).
  `nextRound` waits for a running chase (`chaseFirst`), as it does for a fight. A chase that ends with no winner
  posts `chaseNoWinner` on its manhunt, which then goes on.
- **A reopened conflict.** `markEnded` marks its `endingChanges` `ending: true`, and `postEnding` marks its
  `endingEffects` `endedConflict: id`. An ending move that leaves the conflict active (String along, Keep tabs, Stay
  inside) drops the marked changes nobody has applied, and the marked effects (`takeEnding`).
- **Lifecycle.**
  - `deleteCombat` (`onCombatDelete`) clears `combat`, `combatRound` and `combatRounds`, and tells the GC.
  - A combat round starts the next Conflict round only if it's above the pair's `combatRound`, so stepping the
    combat back does nothing.
  - `groupReveal` reveals only the pairs still at `choose` (the rest must be at `roll`), and goes on past a lost
    pick. The combat's reveal passes a warning on to the GC as a whisper.
  - `cancelQuick` takes a quick version back to the first round's picks while its task or contest runs, or while
    the streamlined interrogation's check is unrolled (`quickCancellable`). `STEP_RANK` has `held` (0) and `quick` (1).
  - New Mission first offers to end each running conflict with no winner (`endRunningConflicts`).
  - Handlers with an `ask` (`endSetAmbush`, `endEject`, `startFight`, `settleChange`) ask the GC before joining the
    queue, then check again in it. What they asked travels as `asked`, which `runAction` strips from any request.
    `settleChange` applies the change in its `ask`, with a client-side guard against a second click.
  - The Intel store's four writers go through one `serialQueue` (`changeStore` in `module/actions/intel.js`).
    `decode` drops an array index with no entry (a hole two writes from one base leave), keeping a stored null.
    A quick version's task and contest settle through `conflictAction`.
- **Numbers.** `clampLead` holds the Lead to a whole 0–10 wherever it's saved (`save` writes it back onto the
  object, so the rest of the action reads it too), in `applyAdvantages`, `demandFavor` and `patch`, which also refuses
  what isn't a number. Fade raises the lowest cover to 7 at most and never lowers it; with none, the new cover's 2
  takes the extra picks (p379, p387). `moveDisposition` with `to` clears `temporary` and `scene`, so New Mission
  keeps a seduction's grade (p390). `hackTimeMultiplier` and `profilingDelay` read a row for what's off the table. A
  paused round inside a Splinter lengthens it a round, as a Twist waits for the next opposed check (p369, p372). A
  chase's Room Advantage with no grade is refused (`roomNoGrade`). A prompt's roll made blind shows players
  "Rolled" until the GC settles it.

**Known simplifications:**
- A curious player can read a conflict's world-store journal from the browser console: both sides' Ratings, the
  GC side's bonus, pending changes and the Intel log. Only the secret Strategy pick is kept off the world store.
  Alex's answer (2026-11-26, Q1): leave it.
- Photo Finish's once a round is the plan's reading; p195 sets no limit.
- A use refunded when a re-resolved round changes winner is the Strategy's; dice already spent on the changed card
  stay spent.

## Chases against the book (M158)

`docs/plans/m157-m162.md` §3, M158 items 1–9. The pure parts are in `module/rules/chase-fleet.js`; the rest in
`module/actions/conflict/chases.js`, `setup.js` and `actions-fleet.js`.

- **The stored shape.** A conflict has `version` (`CONFLICT_VERSION`, 1). A chase side keeps `vehicles` and `drivers`
  (by the same index, "" for none), its leader first; `vehicle` stays the leader's, which the Strategies'
  requirements, Smash, Impact and `sideDriving` read. `stats` are the leader's Ratings, with `tops` and `classes` for
  every vehicle; `sideTops` and `sideClasses` take index 0 from `stats.top` and `stats.chaseClass`, so a value the GC
  typed counts. `typed` names the Ratings the GC typed; `shift` holds Photo Finish's drop. `getConflict` and
  `allConflicts` pass every conflict through `upgradeConflict`, which reads an older side's `vehicle` as one vehicle
  its roller drives. Other readers of the raw setting use the `side*` helpers, which fall back the same way.
- **Several vehicles.** `buildSide` takes every vehicle among the actors; each driver joins `actors` and the helpers.
  `crisisRollers` gives each driver a Crisis prompt; `crashTargets` crashes the vehicle the failed driver drives.
  `chaseSideVehicles` (fuel), `chaseOperators` (half actions), `chasePilotOf`, `chasePilotRound` and `sideMembers`
  cover every vehicle. `chaseSpeedOf` and `chaseFeet` read `chaseTops` and `chaseClasses`, both sides' every vehicle.
  The window lists a side's vehicles when it has more than one.
- **Moving.** `chaseMotion(vehicle)` is `{mph}` for a vehicle on a side of an active chase: the chase's speed.
  `defenseAgainst` counts the driver's Dex with it, `snapshotOf` (loss of control) reads it as moving at that speed,
  `crashVehicle` defaults to it, and `carrierMph` returns it. While a vehicle's own crash plays out on a client
  (`CRASHING`), the snapshot leaves it out, so the crash's damage can't start another.
- **Out of the chase.** `crashVehicle` and `crashOnFoot` call `leaveChases` before the damage, which asks the active GM
  (`outOfChase`) to take the vehicle, its driver and those aboard (or the runner) off every chase side holding them.
  `dropFromSide` passes the roll to the next vehicle's driver or the next runner; `takeOutOfChase` reads the new
  leader's Ratings and, if a side is empty, ends the chase for the other side (both empty: no winner). A player's
  client may take out only an actor its user owns. Callers inside the conflict queue pass `leave: false` and take
  them out themselves: `resolvePrompts` reads the crash targets, drops them, saves, then crashes them at the speed
  from before, and `takeOutElsewhere` takes them out of the other pairs holding them. `registerFleet` watches actors, items and effects on the active GM's client: an immobilized vehicle, or
  a runner with one of `RUNNER_STOPPED`, asks "out of the chase?" once per conflict, participant and reason. A destroyed
  vehicle isn't asked about: it's moving, so it crashes.
- **Live Ratings.** `readStats` is what `buildSide` reads. `refreshSide` reads it again for each Rating in
  `LIVE_STATS` not in `typed`, adds `shift`, keeps a hacking invader's terminal rating while its Access Point holds,
  and reads each vehicle's driver (a roller who drove the leader follows the wheel). It runs at each Choose step
  (`nextRound`), after someone is taken out, and from `refreshSides`, which the watched documents' changes call,
  debounced. `patch` marks a typed `stats.*` or `computer`; `useDocument` lets it go.
- **The fastest vehicle.** `fastestVehicle` is the one vehicle with the highest top MPH of every vehicle in the chase.
  `situationModifiers(conflict, role, {vehicle})` gives the bonus when the roller's vehicle index matches (the
  leader's by default); `promptModifiers` takes the `pilot`. `sideModifiers` drops the row from a check that isn't a
  Maneuver check (a Twist's, or a helper's on a leader's non-Maneuver card). `maneuverTarget(s)` carry it as
  `modifier`: the chase-checks card passes it as a check part, and the mismatched chase's contest as the side's
  modifiers. The parting Crisis and the defense system's obstacle call `maneuverTargets`, every vehicle's driver.
- **Smaller items.** `advantages` holds a chase's Lead ending while Crisis prompts wait, with a line saying so;
  `resolvePrompts` ends it. `buildConflict` sets `setup.ships` when `shipsOnly`. `chaseRange` falls back to
  `groupRange`: two groups of a chain or of several hunters that aren't one pair stand on one line by each pair's
  feet (`groupGap`), with the attacker's Attack edge and the target's Defense edge from their own pairs.

**Known simplifications:**
- Smash stays each pair's own: in a chain, a win in another pair doesn't cost the holder a point, and Smash doesn't
  add to the range between groups that aren't one pair.
- A side's covers aren't read again: Shred and Fade move them in the conflict, and the items change only when the GC
  applies the changes.
- The fastest vehicle's bonus on a side's opposed check is its leader's: the check is the leader's.

## The other conflicts against the book (M159)

`docs/plans/m157-m162.md` §3, M159 items 1–14. The pages (p139, p236–237, p373–376, p382–383, p388, p460) were read in
`.extract/pages/` first. The pure parts are in `module/rules/core-commands.js`, `intel.js`, `conflicts.js`,
`conflict-endings.js` and `conflict-play.js`; the rest in `module/actions/core-commands.js` and the conflict actions.

- **Seize Control** (p375) offers `executeProgram`, `stopProgram` and `seizeDevice`. A program resident in the system
  is one uploaded to it (`foreign`) or one its owner holds and isn't running (`stored`, `s:<id>`), and any non-owner
  grant may start either. Seize Control may also start one of the winner's own programs (`winner`, `w:<uuid>`), which
  goes on the target as a running foreign program (a Virus infects it). A seized device is free text, kept on the side
  as `seized: [{name, round}]` and dropped by the reveal of a later round (Step 2). The stage lists them.
- **A won system** (p376): `heldFromOwner(effects, computer, owners)` finds a `control` effect on the computer held by
  someone other than its owner's character and organization. While one stands, the owner's grant is refused with who
  holds it, and the gear sheet says so. A hack back that the owner wins clears it (`controlSettled`).
- **Authorize/Restrict User** is no longer `lockOut`: the Core Command Advantage keeps it, to authorize only
  (`lockModesFor`). Purge, Power Down and Change Network Structure stay barred.
- **A terminal** (p374): with Internal Access and no Access Point, `setup.terminal` puts the hacker at one of the
  system's terminals; `refreshSide` sets their Computer Rating to the system's less 2, and back when it's unticked. A
  typed Rating stands.
- **Search System** (p376, p139) asks the topic too; `searchMinutes` multiplies the source's time by the Desired
  Information row's factor (`SEARCH_TOPICS`, read from the DC table), rounded down. Under a minute says so.
- **Commands on the clock** (p376). Upload Program, Initiate System Purge and an Extract File outside a hack go in the
  computer's `pendingCommands` flag with when they're `due` (world seconds): an upload's and an extract's full rounds
  at 6 seconds each (an extract's Research minutes first), a purge's minutes. `updateWorldTime` on the active GM's
  client finishes what's due: the program lands, the purge cleans the system and its back doors, the file arrives. The
  gear sheet lists what's under way and gives the GC "Finish now". An Extract File from a hack's Advantage starts the
  side's transfer (`startTransfer`), with its −4 while it outlasts the round. Extract File is now a command this system
  carries out (`data`), for a controller and the Advantage.
- **Personal shifts** (p460): `dispositionChanges` gives each player character or villain on the moving side a
  `personal` change toward each character of the other side, one step by `personalShiftSign` (a shift's sign, or a
  grade set outright against neutral). Applied with `shiftPersonalDisposition`; a spurned Prey's never rises (p390).
  The scene's end clears them, as before.
- **The quick interrogation** (p382): the Prey's Table 6.11 modifiers (`sideModifiers` for the Prey) move the DC.
- **A manhunt's escape** (p388): a Prey's win that isn't called off for publicity sets a `barred` effect with the
  `scene` (the scene count). `barredBy` with that scene bars anyone's manhunt of the Prey; `endScene` drops it
  (`sceneBarsEnded`).
- **The money offer** (Table 6.11 ††): `setup.moneyOffer`, typed in the setup once Money is ticked, sets
  `moneyDoublings` against `bribeFloor` (the Prey's bribe minimum, p123) with `moneyOffer`; under the minimum is
  `moneyShort`, and the incentive gives nothing. The reveal takes what's owed from an agent interrogator's cash
  (`moneyPaid`); one who can't pay has made no offer. An older conflict's typed doublings still read.
- **Dossiers** (p236–237): the cap's rule has no `skill` condition, so a Strategy or Twist that switches the skill keeps
  it. The gear items, the premades that carry one and the Illuminatus (Permanent Record) took a new `rulesVersion`.

**Readings:**
- Slip (p372, p384, p388): its lie penalty grows by 2 each pick beyond the first, and its secrets 1 every 2 picks. The
  sentence says each pick; the page's example reads as every 2 for secrets, and the code follows the example.
- Table 6.6's fractions stay rounded up to the second (Q3), String along gives 2 dice each time (Q4), and Bribe isn't
  offered in place of a conflict's check (Q5), until read together.

**Known simplifications:**
- A seized device is a name: nothing on the device's document changes.
- An owner's idle program counts as resident in every computer the owner has.
- Commands on the clock finish when the clock moves; a table that doesn't move it uses "Finish now".
- The money is paid at a reveal, so an offer typed after the last reveal isn't paid.

## The round at the table (M160)

`docs/plans/m157-m162.md` §3, M160 items 1–9. The pure parts are in `module/rules/conflict-table.js`; the rest in
`module/apps/ConflictTracker.js`, `module/actions/conflict/actions-table.js` and `run.js`.

- **Calls to action outside the window.** `ctaFacts(conflict)` works out callToAction's facts for this user without
  drawing anything (`sideCta` for each side), and the window's own facts start from it. The tabs, a group's pairs and
  the nudges read `ctaOf`. `nudges(seen, current)` gives the conflicts whose signature (tone, key and data) has just
  become an `act`; on a player's client, `nudge` posts a notice, shows the window on the first (unless the player is on
  another that also asks), and plays `CONFIG.sounds.notification` unless `conflictSound` is off. Conflicts as they are
  at `ready` aren't news.
- **The counts** (`actions-table.js`) run on the active GM's client. `watchAuto`, on every `CONFLICT_HOOK` (conflict
  saves and linked cards), asks `autoStep` or, for a group, `groupAutoStep` what's due, keyed `unit|round|step` (the
  unit is the group's id or the conflict's). A count starts once per key; a key the GC stopped or that ran is spent. A
  count whose step is no longer due is dropped. At its end the step is checked again and run through
  `conflictAction`, so the handlers' own guards stand. `AUTO_HOOK` ticks each second for the board. Alongside a
  combat nothing counts: the combat's cues reveal (p367).
- **What the round stores.** `freshRound` adds `sitOut` (`{a, b}`, helper UUIDs) and `pickedBy` (user ids). `helperRolls`
  leaves out the sitting helpers, so Resolve, `syncHelp` and the counts don't wait on them; the face-off still lists
  them with Back in. A finished conflict keeps `endingAsk` (`{move, user}`) until `claimEnding` or `declineEnding`, and
  `ending.passed` closes the moves (`endingMovesFor`).
- **The round's card.** `postRoundCard(conflict, part, section)` keeps the sections in the card's flag
  (`conflictCard: {id, round, sections}`) and renders them again on each update; `withSection` replaces a part posted
  again. The reveal always starts a card; with that card gone the next part starts one. `conflict-card.hbs` renders
  sections, and "Open the conflict" is bound by `renderChatMessageHTML`.
- **The window's memory.** `#picks` holds the picker's counts and its extra choices for the conflict's round;
  `keptCounts` trims them to what's offered and earned. `#filters` holds the hand's filters, applied by hiding cards.
  `handOptions` reads each card's total with `sideModifiers` on a copy of the conflict with that card picked.

**Known simplifications:**
- The counts live on the active GM's client: a reload stops one, and the next change to the conflict starts it again.
- The GC confirms an asked-for ending with the move's own button; the ask only tells them which.
- A nudge on a player's client is a notice, the window and a sound; there's no badge on the scene controls.

## Starting and keeping conflicts (M161)

`docs/plans/m157-m162.md` §3, M161 items 1–7. The pure parts are in `module/rules/conflict-start.js`; the dialog in
`module/apps/conflict-start.js`; the rest in `ConflictTracker.js`, `CombatTracker.js`, `VehicleSheet.js` and the
conflict actions.

- **The dialog** (`askNewConflict`, opened by `ConflictTracker.startNew(preset)`). A preset gives the type, a combat and
  sides: `startChaseFrom(combat)` reads the combat's sides by token disposition (a player's or friendly token on the
  Predator's), and the vehicle sheets' "Start a chase" button (beside Crash, M192) puts the vehicle there. A side the preset leaves empty takes the
  GC's targets (Prey) or controlled tokens (Predator). The type select shows its setup group, the quick and quiet
  ticks and the pursuit; `create` gets `setup` (only `DIALOG_SETUP`'s keys, read as the default's kind), `combat`,
  `quiet` and `dialog: true`. A successful start is remembered by type in `conflictLastStart`.
- **What they're using (M200).** `askUsing` (`module/apps/conflict-using.js`) follows the dialog, and a manhunt's Start
  a chase. `usingQuestions` (`module/rules/conflict-using.js`) says what's unclear, and it opens only for that. Its
  answers go through `withUsing` into `buildSide`: a vehicle or organization joins the side's actors, one with no sheet
  is typed Ratings (`side.typed`), and `side.using` keeps the chosen computer (read by `refreshSide` while it works) and
  cover identity (`chosenCover`). `seatDriver` puts the driver at the wheel at no cost. Closing it starts nothing.
  Conflicts started by the API or by the police event ask nothing.
- **The deferred start.** `buildConflict` with `dialog` sets `announced: false` and `leadFollows: true`. `patch` of
  anything but the Lead, name or note works the Lead out again while `leadFollows` holds (round 1, Choose); a patched
  Lead sets it false and Use suggested sets it true. `startsNow` (run.js) marks it announced in `reveal`,
  `quickVersion` and `singleCheck`, which post `postBegins` after saving. Conflicts started elsewhere (the API, an
  ending's chase or seduction) post their own as before.
- **Quiet.** `inTheDark(conflict, side)` holds for an active manhunt's Prey while `quiet`. `controlsSide` refuses that
  side to any player, so the GC plays it; `conflictList` hides the conflict from players who don't play the Predator;
  `postConflictCard` and `postRoundCard` use mode `gm`. `tellPrey` clears it and, once announced, posts the begins
  card again saying the Prey learns of it.
- **Keeping.** `splitEnded` keeps running and unsettled conflicts as tabs; the rest go in a `<details>` in the tab bar.
  `clearEnded` (GM, `create`: no conflict id) and `delete` (with `deletedWith`, a group's pairs) go through
  `removeConflicts`, which also drops this client's remembered picks. New Mission runs `clearEndedConflicts` after
  `endRunningConflicts`.
- **The clock.** `roundStarted` is the world time a round began (`buildConflict`, `nextRound`). `nextRoundDue` is it plus
  the round's length for a round of `SLOW_ROUND` (an hour) or more, not alongside a combat; the board writes it with the
  calendar's `format`. `#onNext` asks with `asksClock` (a day or more, and `conflictAdvancesTime` on); `keepClock`
  skips `passRoundTime`, and `groupNext` passes it to each pair.
- **The combat tracker's strip** (`conflictsAlongside`, `drawConflicts`): active conflicts whose `combat` is the viewed
  one, under the tracker's header, redrawn on each `CONFLICT_HOOK`.

**Known simplifications:**
- A quiet start is offered for a manhunt only. The Prey's players can't read its cards, but a curious player can still
  read the conflict from the world setting (M157's Q1).
- New Mission keeps an ended conflict with a change still waiting, so its GC can apply or dismiss it.
- The dialog's search hides rows; a hidden row given a side stays in sight.


## The Dramatic Conflicts audit (M216)

Each conflict read against its chapter again (p365–397, the cards p478–493), in December 2026. Pure rules are in
`module/rules/conflicts.js` (`worseDuress`, `oneSpendingBand`, `MANHUNT_SPENDING`, `takesPart`, `heldAbilities`'s
`onlyIn`, `demandFavor` after the end), `intel.js` (`conflictBars`), `electronics.js` (`hackingSoftware`),
`vehicle-qualities.js` (`enginePowered`), `vehicles.js` (`trappedIn`), `conflict-endings.js` (`QUICK_HACK_TAGS`) and
`checks.js` (`resolveCheck`'s `threatLiftsCap`); the Foundry side in `module/actions/conflict/`, `events.js`,
`vehicles.js`, `vehicle-travel.js`, `vehicle-feats.js`, `medicine.js`, `intel.js` and the tracker.

- **Shared:** a Crisis taken in the round the Lead ends any conflict is rolled before it ends (M158 had it for chases).
  A threat doesn't lift the result cap of a conflict round's opposed check (p365, p90); a Crisis or other check it
  calls for keeps the usual rule. A flat side's natural 20 and 1 wait for a die (`flatActivate`).
- **Chase:** only an aircraft with an engine holds Smash (no UNP or WND, p367). Insane Stunt opens That's Impossible!
  on foot or in a personal vehicle alone (p83). Long Gone's crash takes its side out (p193, p367). A Predator's win
  stops the Prey's vehicles and traps them for the scene (`chaseTrapped` flag; acceleration and travel refuse, p369).
  A mismatched chase refuses the reveal and offers only its single check (p366).
- **Hacking:** each side's Trace, Probe and Security software is read from the programs its computer runs, as each
  Choose step reads its Ratings (`softwareOn`, `refreshSide`); the GC may type over each, which stands until they
  let it go. A Prey's Security software is the system's Security Power Rating, else the GC's (p279, p374). The quick
  hack keeps Concentration, Hands-On and Vision (p373).
- **Interrogation:** an act never lowers the duress already in play (Table 6.11). The cracked-before discount counts
  once: the recorded effect, or the GC's box for a win the system didn't record (p384).
- **Infiltration:** a second string-along grants 4 dice, as the example has it, on top of any left (p381).
- **Brainwashing:** Breaking Points' and Hold Out's pace moves are their role's alone (`conflictRole` on an action
  rule, p210–211). `restoreMemories` refuses a task barred this mission (p370).
- **Manhunt:** the Wanted event's police hunt has no publicity limit (Table 6.13, p406). A GC's edit of publicity,
  authority or notoriety that reaches the limit calls the hunt off at once, and a hunt called off gives the Prey its
  scene-long escape as well as barring the Predator (p384, p388). Table 6.14's money-spent rows are one band.
- **Seduction:** a favor still owed may be called in after the seduction ends, with no Lead to move; the ending card
  lists those owed (p389, p492).
- **Medicine:** Therapy and R&R wait for a running conflict (p145, p151).

**Known simplifications:** the Prey's vehicle stays trapped if an ending move reopens the chase; it's free at the
next scene. A string-along's dice add to any left unspent.
## User-experience fixes (M217)

- **Typing kept.** `KeepTypingMixin` (`module/apps/keep-typing.js`) notes the field in use and its unsaved words before a
  redraw, and puts them, the caret and the focus back after it.
- **Long lists.** `<select data-search-select>` is drawn as a combo field over the select, which stays in the form and
  holds the value, so code that reads or listens to the select needs no change (`module/apps/search-select.js`, matching
  in `module/rules/search-text.js`). `data-placeholder` names the field while it's empty.
- **Quick rolls.** `quick: true` on `rollSkillCheck`, `rollKnowledgeCheck` and `promptSave` takes the dialog's defaults.
- **Folded cards.** `module/chat/folded-cards.js` holds which cards this browser has opened out. A group's member cards
  fold under the group card (M154), and a settled damage card under its hit report (`module/chat/hit-folds.js`).
- **Plain hits.** `plainHit` (`module/rules/apply-hits.js`) says whether a hit has nothing left to choose. "Apply the hits"
  and the `gcAutoApply` setting apply only those. A module whose damage card button must come before the hit registers it
  with `beforeApply`, which holds the hit back while it's offered. `applyOnceRecorded` keeps an attack's hits from
  applying themselves until its card has recorded the roll.
- **Damage and the critical.** Rolling damage settles a hit without a critical, so `forgoesCritical` names the button for
  it. `damageGone` takes the roll back when a GC deletes the damage card before it's applied, and `damageUsed`
  notes a deleted card that was used, so the roll stands.
- **Questions to other clients.** `answerBy` gives the answering dialog a `closeAt` a little before the asker gives up, so
  nobody answers a question that's already been dropped. `onceAtATime` holds a GC's action until its first run is done.
- **Guides.** `GUIDE_TOPICS` (`module/apps/guide-pages.js`) maps a topic to a page for a GC and for a player.
  `registerGuideButtons` adds the ? to a window's title bar by its id, class or actor type.
- **Welcome.** The GCs' card is posted once a world (`welcomePosted`), a player's once a user (the `welcomed` flag), from
  the player's own client.

## The record, undo and teaching (M162)

`docs/plans/m157-m162.md` §3, M162 items 1–6. The pure parts are in `module/rules/conflict-record.js`; undo in
`module/actions/conflict/undo.js`, `undo-notes.js` and `actions-undo.js`; the agent's hand in
`module/apps/StrategyHand.js`; the rest in the conflict actions and `ConflictTracker.js`.

- **The history.** `conflict.history` is a list of `{kind: "round", round, strategies, results, winner, margin,
  advantages, from, to, noContest}` and `{kind: "nudge", round, from, to}`. `reveal` sets `roundLead` (the Lead as the
  round is shown) and, once, `startLead`. `roundRecord` is written with `withRecord` (one a round, a later one in its
  place) by `advantages`, by `resolve` for no contest and a Great Escape, and by `nextRound` for a round not yet
  written. `patch` of the Lead with `startLead` set and the conflict active adds a nudge (`withNudge` folds a round's
  clicks); after the reveal it also moves `roundLead`, so the round's move starts from it. An ending move that
  reopens a conflict keeps the history.
- **The board.** `lastMove` gives the arrow beside the Lead, and `lastStep` the one over the bar, from where the Lead was
  before its last move to where it is. `LeadSlide` (`module/apps/lead-slide.js`) slides the Lead's tile and grows that
  arrow as the Lead moves, and goes on with the slide when the board is drawn again. `historyStrip` makes the chips; `#record` (`{id, index}`) is the entry shown, by `recordLine`
  (endings.js), which the ending card's `storySections` also uses.
- **Undo.** `runQueuedAction` runs each handler through `withUndo`. For an `UNDOABLE` action on the active GM's client
  it deep-clones the conflicts the step touches (a group's pairs for a group step) and the secret picks held for them,
  runs the step inside `collectLeftovers`, and, when a conflict's round, step or status changed and none ended, keeps
  `{action, round, before, picks, after, left}` against each of them, replacing the last. `noteLeftover` is called
  where a step reaches outside the conflict: `stressSide`, `earmarkDice`, `dealImpact`, `grantSmashDefense`
  and Next round's status removal, `lastingEffects`, `spendStrategyUse`, `payMoneyOffer`, `burnFuel`, `passRoundTime`
  and `settleCards`. `undo` (GM, with `ask`) checks `undoRefusal` against the conflicts now, saves the copies and the
  picks, holds the auto step (`holdAuto`, before and after the save), forgets the entry and posts a card. The window
  shows Undo when `undoFor` has an entry and no refusal, so only on the active GM's client.
- **Help.** `GUIDE_PAGES` holds the two pages' UUIDs in the journal pack; `#onHelp` opens the GC's for a GM. Board facts
  may be `{text, hint}`; strings are wrapped.
- **The agent's hand.** `StrategyHand` (one window per agent) builds a conflict with `buildConflict` and
  `practiceSides`, never saved, and reads `sideStrategies` and `sideModifiers` for the role's side. A chase offers the
  vehicles the agent drives and those the user owns.
- **Keys.** `_onRender` adds one keydown listener on the window; `entersMain` filters it, and it clicks the stage's
  `[data-main]` button, which `mainAction` names from the buttons shown (the picker's Apply for the winner).

**Known simplifications:**
- Undo lives on the active GM's client and is gone on a reload or another GM taking over. A step a later action
  changed without moving the round or step (a card claimed, a field patched) is undone with it.
- The history and the Strategies window read the conflict as stored; a conflict's history isn't trimmed.
- A nudge between the reveal and the Advantages moves where the round's record starts, so a critical's shift made
  before it isn't shown apart.

## Complex Tasks (M12)

**Rules** (pure, in `module/rules/complex-tasks.js`, p101–102):
- `taskProgress(task, results)` works a task out again from its checks in the order they were
  rolled. A Challenge counts by `challengeDelta`: +2 for a critical success, +1 for a success, 0 for a
  failure, minus the dice spent on a critical failure. Below 0 the task fails; at the Challenges
  needed it's complete. A failure adds the task's `errorRise` (0–2, the GC's choice) to later
  error ranges. Under pressure, a passed Resolve (Con) check must come before each Challenge; a
  critical success ends them for the task and a critical failure adds 1 to later error ranges.
  A check still waiting for a DC doesn't count yet.
- `pressureStress`: 1d6 stress for a failed pressure check.
- `subplotChallenge`: a Subplot's count after one of its Challenge cards changes, by the difference.

**The task card** (`module/chat/task-card.js`, `templates/chat/task-card.hbs`). The GC posts one from
the Mission page's "Complex Task" (Game Control) or `game.system.api.startComplexTask(preset)`: the character, the
check, its DC, the Challenges (speed-frame and thriller applied, p410), the error rise and
pressure. The card stores that in its `complexTask` flag, and the character's owner rolls the
next check from it. Each check card names the task (`complexTask: {message, kind}`), and
`rollSkillCheck` adds what the failures have raised to its error range. The active GC's client
(`watchLinkedChecks`) works the progress out again whenever a card changes, so boosting a card
or activating its error later counts, and deals each failed pressure check's stress once
(`stressed`).

**Subplots** (p56–59). Their Challenges come one a mission, so the count lives on the Subplot, not
in the chat log. `rollSubplot` names the Subplot on the card (`complexTask: {subplot}`), and the
active GC's client moves `system.progress` by the difference the card makes now. It remembers
what each card counted for in `challengeCards`, so a boost or a deleted card changes it again, and
marks the Subplot completed or failed. A count the GC typed stays as the starting point.

**Readings:**
- A failed pressure check means the Challenge isn't attempted; the next check is pressure again.
  A critical failure is a failure too, so it costs the stress as well as raising the error range.
- A critical success is a threat activated with dice, so a natural 20 left unactivated counts 1.

## Subplots, contacts and Interests

**Rules** (pure, in `module/rules/`):
- `subplots.js`: the 15 sample Subplots and a custom one (p56–61), each saying how it progresses
  (a Complex Task's check and DC, Will saves, debt, standing, a climax, a nemesis, a Conflict); a
  Subplot's own Threat Level; the GC's activation dice and limits (p55); the climax roll, surprise
  dice, a nemesis' Tier and a debt; Crossroads eligibility (Table 1.16); and `ledgerEntry`, what
  the ledger counts.
- `contacts.js`: a contact's grade (entered at, improvements, a Talent's or Specialty's rises at 6,
  12 and 18); Networking's allowance (1 at Level 1, 1 per 4 ranks); Table 2.35 (`contactCheck`: DC,
  error range, summon and response times, the mission's conditions, dodging and a Contacts feat's
  halving); the settled result; consultants' bonuses and specialists' class levels (p460–461).
- `interests.js`: +1 per related Interest, at most +2 a check and no more bonuses a session than
  the starting action dice (p55).

**Items** (`module/data-models/dossier.js`), created and listed on the Dossier tab, each with a sheet:
- `subplot`: kind, plot details, a Crossroads Subplot's Title, whether the GC activated it this
  mission and his raise, the missions it's been active, progress (Challenges or saves won, the
  Complex Task's length, standing to win back), completed, failed and paid.
- `contact`: the grade it entered at, improvements, what gave it, the circle it moves in (the
  Contact check's conditional synergy), whether a Contacts feat favors it, its consultants and
  specialists (kind, fixed grade, name, skill or class ability, summoned and withdrawn this
  mission), and this mission's dodging and unavailability. A contact dragged to another agent
  keeps its people, as shared contacts do (p461).

The agent derives `subplotEntries` for the ledger, the open and completed counts, Networking's
contact allowance (warning when overspent, or when a contact knows too many people or one above its
grade) and `interestLimit`. Rows from before these were items stay in the schema; the active GC's
client moves them into items when the world loads (`module/actions/dossier.js`).

**Play:**
- *Subplots* (`module/actions/dossier.js`): the GC activates a Subplot on the Dossier (1 die, plus
  1 per level raised, which the GC pool gains, and gives back when taken back), held to 1 per agent
  and 3 a mission, and only in the Intel Phase, as raises are; a Compulsion or Fear activates itself
  and isn't held. Players see only active ones. The Dossier's button (`subplotButton`) rolls a
  Challenge's check or a Will save at the Subplot's DC, charges a Discredited fall, and for the GC
  rolls the climax, sends a Debt's collectors or makes the nemesis. Award pays completion XP once
  and clears the activations, raises and immunity.
- *Subplots in play* (`module/actions/subplot-play.js`, M47):
  - A Compulsion's or Fear's save card names the Subplot (`subplotSave`). The active GC's client
    moves `system.progress` by the difference the card makes now, as Challenge cards do, one card at
    a time per Subplot. It keeps each card's count and immunity in `challengeCards`. The first card
    of a mission activates the Subplot for the GC's die. The save's consequence (`subplot`) is the
    card's Apply: frightened or terrified for Fear, a status-less timed effect for a Compulsion
    (flag `subplot`).
  - End scene deals each active Debt's 2d4 stress. Its collectors and the nemesis are world actors
    made from the npcs compendium's samples at their Tier, in a "Subplots" folder, flagged with the
    Subplot. A nemesis' UUID stays on the Subplot (`system.npc`).
  - Activation posts Wanted's free event (`postEventPrompt` in `events.js`) or a surprise-dice note
    (`postEventBudget`, flag `eventBudget`, the dice left). Its buttons call `promptEvent` with a `budget`, which
    caps the dice and makes the event free.
  - `missionTotals` works out each agent's reward first, then the Subplots the Award completes
    (`projectedCompletions`: an active Debt covered by cash on hand, an active charged Discredited
    back to its target counting the reward), so the ledger's XP counts them before the Award marks
    them.
- *The Intel Phase* (`intelPhase` on the ledger, `inIntelPhase()` in `campaign.js`): New Mission
  sets it, End scene clears it, and the Intel Phase window's Start and End set it either way
  (`setIntelPhase`); the Mission page only opens that window. It
  gates qualities added for dice, Under Review, and Subplot activations and raises. Outside it, the
  gear picks panel says gear comes by Request check and a player's cakewalk picks are locked.
- *Contacts* (`module/actions/contacts.js`): **Call** on a consultant or specialist makes the
  Networking/Contact check with Table 2.35's DC and error range (a `parts` entry with the card's `contact` link); the
  card says how long the word took to put out, beside the situations' own lines. Once the result stands, the roller settles it from the card: success rolls the
  response time and posts a card; failure puts the contact out of reach for the scene, an error
  adds dodging, a critical failure loses it for the mission. **Direct** has a consultant roll one
  check with his skill at the Threat Level + 8/12/16/20, uncapped, as a check card the agent's dice
  can't boost; a specialist's card names his ability, at a career level equal to the Threat Level.
  Either then withdraws. New Mission resets every contact; End scene returns the scene's
  unavailable contacts and withdraws people summoned but not directed.
- *Interests* (`module/actions/interests.js`): the check and Knowledge dialogs ask how many related
  Interests apply (up to 2, and the session's remainder) and, for a skill check, whether they add
  to each boosting die (`interestBoost` on the card) or to the check itself, shared with the NPC
  it would win over. Starting a session clears the count. Rest's "Indulging an Interest" doubles
  how fast stress wears off over an hour or more (p55; see "Natural healing" under Combat).
- *Shoe string* (p410): the builder's Subplots step blocks until a new agent has a Subplot of the
  Debt kind (`creationSteps`' `debt`).

**Readings of the book to know about:**
- Table 2.35's "–1 (minimum 1)" holds the error range to 1 after the mission's conditions; dodging
  then widens it and a Contacts feat narrows it, to 0 at least.
- A Contacts feat halves "the time required for each Networking/Contact check", read as the summon
  time. The response time is Table 2.35's own column.
- Every Interest applied to a check counts as one of the session's bonuses.
- An Impending Doom's climax comes on a 1d20 of twice the missions it's been active, or less,
  counting the current one, as the book's example has a second appearance end on 1–4.
- Compulsion's and Fear's Will saves may threaten (20) and err (1), against p349's rule that saves
  can't: the Subplot names their critical success and failure, so its own rule stands. A critical
  success counts as one of the 10 saves as well as making the character immune.
- "Compulsion's forced time" is at least the DC less the result, in rounds or minutes, 1 at least.
- A Debt's and a Discredited Subplot's completion is checked at the Award, for active ones only, as
  p55's completion is. Discredited counts the mission's own Reputation or Net Worth.
- A Nemesis' and an Impending Doom's surprise dice are set aside on their note rather than added to
  the GC's pool, since only Surprise Chases and Combats may spend them (p57, p60).
- Debt's owed amount and Discredited's Net Worth steps scale with historical money, as the other
  Net Worth sums do.
- A consultant is an NPC helping the agent: the agent's action dice don't boost him and his
  threats aren't activated.

**Known simplifications:**
- Whether an Interest relates is the GC's call, as the book says. A shared one helps only
  Disposition-tagged checks at a targeted NPC that has it (see NPCs, M11).

## Organizations (M9)

**Rules** (pure, in `module/rules/organizations.js`): the five Ratings (p391), Tables 6.18–6.22,
Table 2.39 and the market value (p152). `deriveOrganization` totals the Ratings, finds the Table
6.22 pool, counts the Image and Tools spent and the goal dice, and warns when the choices outrun the
Ratings. `imageCheck`, `memberPicks`, `toolLimit`, `turningPointBonus`, `requestSites`,
`expansionCheck` and `spinOff` are what the rest of the system calls. `goalServes`,
`economyOutcome`, `holdTools` and `pickChanges` decide goal dice, Economy outcomes, fixed Tools and
bonus pick items.

**The `organization` actor** stores the Ratings, the goals with their means, the turning points
(a Triumphant one names its check), each Image facet's awareness level, the Sites (with a name and
an operational box), each category's Tools Caliber (and, once distributed, the fixed Calibers),
the parent organization, and whether this session's goal dice have gone. Only the first goals, turning points and Sites up to each Rating
count; the model derives them as `system.active`. The GC grants goal dice, anyone with an agent rolls
the Economy check, and the GC spins off a subsidiary from the sheet. It also stores a `concept` line
and a note per Image facet (`imageNotes`), the worksheet's (p496).

**Two sheets.** Locked, both read as text; the title bar's edit switch shows the fields. The switch
is `EditModeMixin` (`module/sheets/edit-mode.js`), which the NPC and vehicle sheets share: a sheet
names its tooltip in `EDIT_MODE_HINT`, says when a new actor opens unlocked in `_startsUnlocked`, and
its templates test `editMode`. The agent sheet's own switch only shows and hides by CSS.
- `ClassicOrganizationSheet`, the default, is the book's Organization Record Worksheet (p496).
  - Its Worksheet tab (`templates/actor/organization/classic/worksheet.hbs`) is box for box: Name and
    Concept, Goals, History, Image, Sites, Tools and Subsidiaries, each an ink banner with its column
    heads.
  - The worksheet has no Ratings, so each box's Rating is boxed at its banner's end (`classic/rating.hbs`).
    The total, market value and pool sit under the name, Headquarters in the Sites box, and the parent in
    the Subsidiaries box.
  - Goals, History and Sites are ruled with blank rows out to their Ratings, and Subsidiaries to three
    lines.
  - Members and Notes reuse the Modern templates. `classic` in the context drops the Members tab's
    Structure panel, which the Worksheet has.
  - It extends `OrganizationSheet` for its context and actions. Its banners, chips, boxes, ticks and add
    bars are the agent sheet's, from `styles/classic.css` (every Classic window carries
    `.spycraft-classic`; see `docs/design/classic-style.md`). Its layout is `styles/classic-worksheet.css`:
    the Classic organization, NPC and vehicle sheets all carry `.spycraft-worksheet-sheet`, which the
    worksheets' ruled and label tables are scoped to, and each sheet's own rules follow under its own class. `blankRows` in `actor-sheets.js` rules a box out to its lines.
- `OrganizationSheet` is Modern, picked in Configure Sheet. It has Power (Ratings, goals, history),
  Assets (Image, Sites, Tools), Members and Notes tabs, under a header with the totals.

**Membership.** An agent or NPC names its organization in `system.organization` (`id`, `leader`,
and this session's `goalDice` by goal), so it belongs to one at a time (p396). It's set by dropping the character on the organization's
sheet or from the membership panel on the agent's Dossier tab and the NPC's Build tab. That panel
shows what the organization gives it. `module/actions/membership.js` looks organizations up.
Members are derived again when their organization changes, and once the world is ready, since an
agent can be prepared before its organization is loaded.

**What applies itself:**
- *Tools* (p221, p396): a Faction agent's mission gear above its category's Tools is marked like gear
  above the mission's Caliber, with a warning, and a Request check can't ask for it. Once the Tools
  Rating is all given out, the model locks the Calibers: none can go back down, though a new point of
  Tools can raise one. The GC can unlock them from the Assets tab; they lock again when next all
  given out.
- *Sites* (p396): the Request dialog offers the organization's operational Sites. One that handles
  the category adds +4 and halves the delivery time, rounded up, after any other divisor. Since M143 the item the
  granted pick then brings must be one the Site serves (`siteServes`, `module/rules/site-requests.js`).
- *Turning points* (p392): a member's boost on a check one supports adds +2 to each die.
- *Goals* (p391): once a session the GC grants one member 2 action dice per goal. The member holds
  them apart from its pool, by goal; an NPC's are the GC's to spend. The check card offers them when
  the goal supports the check: its named checks, opposed skill checks (a group check's sides or a
  conflict's round) for Megalomania, and activating a threat for Enlightened Evolution. Events and
  Stability's Defense boost are spent from the Members tab. The GC may spend them on anything, or
  move them into the ordinary pool. Leaving the organization or starting a session clears them.
- *Image* (p394): the Investigation dialog asks whether a Canvass Area or Research check is aimed at
  an organization, and at which facet (organization.js's dialog part, `IMAGE_TARGET`). Its situation on the
  `IMAGE_CHECKS` keys (`imageSituation`) returns Table 6.20's DC modifier as `addedDc`, which goes on the DC typed in or
  on the DC the GC sets on the card later (`composeDc`; cards from before keep `imageDc`), and its error range change on
  the check. With no DC yet, its `pendingDc` says so.
- *Bonus picks* (p394): each leader and member holds its cover identity and legal immunity as gear
  items, copied from the gear compendium's Tradecraft picks and flagged with the organization. They
  come on joining, follow the Image's Power Rating, and go on leaving; one whose Rating play has
  changed keeps it until the table's own changes. A conflict side reads the cover identity like any
  other.
- *Dramatic Conflicts*: a side takes its Ratings from an organization dragged onto it, or else from
  its roller's organization. The Strategy requirements and the infiltration's Security read them.
- *Economy checks* (p152): the dialog sets Table 2.39's DC, check modifier (the "Organization"
  modifier on the card) and error range from the market value and the extra investment, passed to
  `rollSkillCheck` as a part (`parts`) with the card's `economy` state. The card gives the GC an Apply
  button. It founds the organization or raises one Rating (two on a critical), or lowers the highest
  on a critical failure, with the GC choosing which. It also takes what the
  outcome spends from the roller's Net Worth: all of it, or half on a threat. A failure gives half
  back and an error a quarter. The GC confirms the amount.

**Readings of the book to know about:**
- Table 6.19 prints Enemies as "Networking/Slander"; Slander is a Manipulate check (p140).
- Table 6.20 splits each bonus pick as "leaders/members". The Leaders facet's level sets the leaders'
  Power Rating and the Members facet's the members'.
- Table 2.39's market-value brackets skip $260,000 and $760,000, which 13 and 38 Ratings reach. A
  value past a bracket's top uses the next one.
- Only Faction agents are held to the Tools, as p221 says. A Freelancer who belongs to an
  organization isn't.
- Goal dice are action dice, so they're gone at the next session like the rest (p63). A member who
  leaves loses them too.
- "Prompt the goal's events" (p391) lets the holder spend them on the event; the card goes to chat
  for the GC to play out. An agent's Stability die boosts Defense as p64 does (+2 for as many rounds
  as it rolls); an NPC's add their roll against an attack that hit it (p426).
- "Critical successes" means activating any threat, attacks included.
- The Economy check's money comes out of the roller's Net Worth, whatever their allegiance: p152
  prices it in dollars. A threat's cost-cutting applies only when the threat isn't activated, since
  a critical success overrides it (p98).
- A founding check's critical success founds the organization and then raises two Ratings; its
  critical failure has no Rating to lower.
- Tools count as distributed once every raise the Rating allows is spent. A lower Tools Rating
  (after a spin-off or a critical failure) needs the GC to unlock them to take raises back.

**Known simplifications:**
- A check counts as opposed for Megalomania's goal dice when it's a group check's side, a
  conflict's round, a contest (grapple, stand off) or ticked "Opposed check" in its dialog. The
  box shows only to a roller holding goal dice.

## Compendium data (M3, M4, M6)

- Sources are JSON files in `packs/src/<pack>/`, built by `npm run pack` (CI runs it too). Four packs
  sit in a "Characters" compendium folder:
  - `classes`, foldered by tier;
  - `talents`;
  - `specialties`;
  - `feats`, foldered by tree.

  The gear packs sit in a "Gear" folder. The "Game Control" folder holds:
  - `npcs` (Actors, foldered by type, GC only). An NPC's feats and origins are embedded items with
    their own ids.
  - `strategies`, the Dramatic Conflict Strategy cards, foldered by conflict. They're generated from
    `module/rules/conflict-strategies.js`, ids from `conflict:key`, by
    `npm run parse -- --only strategies`, which needs no extracted pages. `npm run unpack` writes
    each entry back to the file it came from, so both Set Up cards keep their own.
- **Every entry sets `system.source`**, e.g. "Spycraft 2.0 Rulebook p174". This meets OGL §8.
- **Descriptions are short and functional, and in our own words.** Flavor text comes only from the
  importer.
- **Ids are stable**, a hash of pack and name (`scripts/parse/documents.js`), so
  `@UUID[Compendium.<system>.feats.Item.<id>]` links between entries survive rebuilds.
- `tests/packs.test.js` holds the sources to all of this. It also checks that every prerequisite
  names a real feat, that every ability a class table lists has a description, and that every
  grant is valid.

**How the sources are made** (`docs/extraction.md`): `npm run parse` writes the parsed fields and
keeps the written ones.
- Parsed: names, pages, trees, prerequisites, class numbers, class skills and tables.
- Written: descriptions, ability descriptions and origin grants.

**The catalog browser** (`module/apps/CatalogBrowser.js`, `module/apps/catalog-sources.js`, with
`module/rules/catalog.js` pure) follows Stonetop's catalogue browser. It is one window with a tab
per list: weapons, armor, gear, vehicles, upgrades and ammo, feats, and classes and origins. The GC
also gets NPCs and agencies. It opens from a Token tool, a button on the Compendium tab, and
`game.system.api.openCatalog(list)`.
- A list reads its packs' indexes (`getIndex({ fields })`) and the world's documents of its types.
  A world entry with the same name and type as a pack entry replaces it. Each list is read once per
  window, and read again when a world document of its types changes.
- Its filters (chips, or a dropdown when there are too many values) are built from item data rather
  than pack folders, so homebrew items get filtered too. Filters and search hide rows in place
  without redrawing, so the list keeps its scroll position.
- A row drags as core's `{type, uuid}`, as a sidebar drag does, so every drop target handles it
  the same way. Sheets take items, the canvas places NPC tokens, and the directories import copies.

## Character options (M3)

**Prerequisites** (`module/rules/prerequisites.js`):
- Feats and expert classes store their prerequisites as text in the book's own shorthand, e.g.
  `"BAB +12, Cleave Mastery"` or `"Int 15, Mechanics 4 or Science 4, Techie"`. The data models
  derive `requirements` from it with `parsePrerequisites`.
- `checkPrerequisites` tests the terms against facts the agent derivation gathers: current scores,
  BAB, class Defense, Career Level, ranks and focuses, proficiencies, Lifestyle and the other
  feats.
- Some terms can't be checked (sneak attack dice, a Career Level 1 only feat after Level 1). They
  come back as `unknown` rather than failing.
- **Feats:** a feat that a class or Specialty grants by name has its prerequisites waived (p173).
  One the Specialty names counts as waived on its own (M10). For one a class names, the player
  ticks `waived` on the owned feat, and the sheet stops warning about it. Since M31 an unmet feat
  does nothing until it's met again (see "Feats that lapse").
- **Expert classes:** checked without the class's own BAB and Defense, since bonuses gained inside
  a class can't qualify for it (p66). The class's own skill ranks can't be told apart and still
  count. The Virtuoso's key skill depends on a choice made inside the class, so its description
  covers that requirement instead.

**Class abilities:**
- A class item carries `abilities` (name and description) next to its table.
- A table entry such as "Fortunes of war II" or "Mental leap 1/session" finds its description
  through `abilityKey`, which ignores case, punctuation, numerals, uses, bonuses and bracketed notes.
- The Modern Agent tab (the Classic Back) lists each ability once, with the levels it came at and an expandable
  description.
- **Legacy abilities** (p31) are those with a Roman numeral. `legacyAbilities` adds the numerals
  from each class, capped at the highest numeral any of the agent's classes offers.

**Origins:**
- Talents and Specialties are grants.
- Two grant types came with M3:
  - `bonus`: an untyped bonus to an insight target, which stacks (Brainy's Knowledge bonus, for
    example);
  - `lifestyle` and `possessions`: bonuses that raise those Wealth statistics.
- M10 added `forte`, `contact`, `spendingCash` and `maxRank` (see "Character creation (M10)").
- Benefits the sheet can't apply are `note` grants. Their text is in our own words.
- M40 wrote nearly all of those notes as rules (see "Talents and Specialties as data (M40)").

## Character creation (M10)

A builder that walks Chapter 1's steps (p13–63). The rules it needs are built (phase 1), and so is
the window for Levels 0–1 (phase 2) with its gear step (phase 3), its level mode (phase 4), and its
launch (phase 5). A player's build first went to the GC for approval; since M208 it's written at once. The phases
are in `docs/ROADMAP.md`.

**Decisions, taken from the book:**
- **Starting level.** A game starts at Career Level 1 with 1,000 XP, or at 0 with none for one about
  initial training (p29); the book gives no other (`STARTING_LEVELS`). The GC picks it in the
  `startingLevel` world setting, which the Concept step follows and only the GC may change there.
  Later levels come through level mode, one at a time with every choice a level brings made before
  the next (p15). The setting goes up to 20 for a GC who starts higher: the builder still makes
  Level 1, Finish gives that level's XP (`startingXp`), and level mode opens for each level after it
  until the agent gets there. The GC can run level mode level after level to build a 'full' special
  NPC with the player rules (p454).
- **A player's build needs no approval (M208).** The GC must agree to every Interest (p55), may turn
  down any Subplot (p55), and signs off on age and unusual height or weight (p62–63), but Alex chose
  (2026-12-06) to let a player's Finish write the agent at once, so they can start play, and leave
  the GC to look the sheet over afterwards. The GC is whispered a notice of it. A level gained in
  level mode went straight to the agent before, and still does.
- **Strict, with a GC override.** A finished character meets every step's requirements (p14).
  Finish refuses while `creationSteps` reports a blocking issue; the GC may finish anyway, since the
  GC settles rules questions (p13).

**Rules** (`module/rules/creation.js`, pure):
- `checkPointBuy` (Table 1.1, p17).
- `AGE_CATEGORIES` (Table 1.17) with `ageCategory` and `agingModifiers`; `ageYears` reads the first
  number in the sheet's free-text age; `RANDOM_AGE` (p62). `sizeForAge` makes a child Small, and one
  who stops being a child Medium again, leaving any other Size alone.
- `HEIGHT_WEIGHT`, `HEIGHT_DICE`, `WEIGHT_DICE` and `heightAndWeight` (Table 1.18, p63).
- `mergedContact` (p20): each acquaintance-grade contact merged in raises the grade by 1. Origin
  contacts cost nothing and rise at Career Levels 6, 12 and 18. A Networking contact merged into an
  origin contact is recorded as an improvement, which Networking pays for.
- `creationSteps`: each builder step (`CREATION_STEPS`, p14) as done, confirm or blocked, with its
  issues.
  - Each of the agent's warnings goes to its step (`WARNING_STEPS`) and blocks, except
    `ranksWaiting` (`CONFIRMED_WARNINGS`): ranks a Level 0 agent has recorded for Level 1 are
    allowed. Warnings about play (load, mission picks) only show on the review step.
  - Choices not yet made block: the name, Talent, Specialty, the class for the starting level,
    focuses (the four free ones and Int's), the origin's fortes, proficiencies, contacts from
    Networking and the origin, feats, and more Subplots than allowed.
  - Only confirmed: unspent point-buy, skill and Wealth points (the book says "may spend", p17, and
    some can't be spent to the last point), and open Interests (a player may give one up, p55).
  - Also only confirmed: unused Possession picks and unnamed personal Common Items, since gear not
    chosen before play is lost only for the first mission (p218), and a starting Reputation or Net
    Worth other than 2 or $100,000 (p219).
  - `openChoices` lists the choices still open (focuses, fortes, proficiencies, contacts, feats,
    Interests), which creation and level mode share.
- `startingXp`: the XP an agent starts with at a Career Level, at the campaign's pace.
- `levelUpRefusal`: why an agent may not gain a level now: past Level 20, short of the next level's
  XP, or out of the levels allowed between missions (`levelsLeft`, p29, p409).
- `levelSteps`: level mode's steps (`LEVEL_STEPS`) as done, confirm or blocked, and which are shown.
  - Shown: the class, skills and review always; the attribute point, feats, Interests and Wealth
    when the level brings them some (the preview's allowances, and a Wealth total that grew, p224);
    and any step with something blocking.
  - It checks the new level itself: a class chosen and allowed to take it, the vitality die rolled
    (except at Level 1 or under fragile), the attribute point placed, and the level's skill points
    not overspent. Those it leaves unspent are only confirmed.
  - The agent's warnings of those kinds (`LEVEL_CHECKED`) are then about earlier levels. Any warning
    the agent already had before the level is only confirmed, and one in a step the level doesn't
    show is left to the sheet; a new one blocks in its step. Choices an earlier level left open
    still block, since each level's come before the next (p15).

**What `deriveAgent` gained:**
- Class abilities' feats (`classFeats` in `module/rules/classes.js`). Each "Bonus feat" in a class's
  table adds a feat choice. Smooth operator and black hat let the agent hold that many temporary
  feats on top for a mission (p35, p37, p50). `allowances.feats` carries `classes` and `temporary`.
- Warnings: `featsOver`, `interestsOver`, `originFeatMissing` (a feat the Specialty names isn't
  owned), and, from the agent model, `originContactsOver`. M209 added `classFeatMissing`, `originFeatTree`,
  `abilityPicksOpen` and `featChoice` in its step (see "Fixes from the Level 20 live test (M209)").
- A feat the Specialty names counts as waived without the player ticking it (p23). A feat marked
  waived that the Specialty doesn't name came from a class ability, so it isn't counted against the
  feat choices.
- `prerequisiteFacts`: what feats are checked against, so the builder can check feats not taken yet.
- Table 1.17's modifiers, from `details.age` when it's plainly a number of years ("34", "about
  45", "52 years old"; `ageYears`). Anything else, such as "born 1962", is a note and brings none.
  The attributes carry them as `aging`, shown in the sheet's Age column.
- Per skill: `maxRanks` with an origin's rise, and `fortesGranted`, `fortesOpen` and
  `forteLimits` for focus skills. Each level row carries `maxBonus`, which `spendSkillPoints` and `distributeRanks` read.
- The agent model adds `originContacts` (`{granted, held}`, counted by `originContactsHeld`).

**New grant types** (`GRANT_TYPES` in `module/config.js`):
- `forte`: a forte in a named focus skill, which takes none of its focuses (Authority, Hot Rodder,
  Pilot, Sailor, Thrill-Seeker). Its text (`limit` in the config) says which part of the skill it
  goes in, such as "your air vehicle Drive focus"; `totalGrants` collects it as `forteLimits`, and
  the grant's summary and the builder show it. Nothing checks the forte's focus against it.
- `contact`: acquaintance-grade contacts (14 origins).
- `spendingCash`: raises the statistic, as `lifestyle` and `possessions` do (Authority, Doctor,
  Financier).
- `maxRank`: one skill's maximum rank +1, the best only (Contract Professional, Jack-of-all-Trades).
  A skill picked from a later level is its own grant, worth 0 with that level as its breakpoint.
  `totalGrants` asks for a choice only once it brings something.
- `upgradeOriginGrants` (`module/rules/grants.js`) turns the notes these replace into grants. It
  was run once over `packs/src` (Talents, Specialties and the origins the sample NPCs embed), and
  `OriginModel.migrateData` runs it on owned copies, so agents made before get the grants too.

**The builder** (`module/apps/AgentBuilder.js`):
- A blank agent's sheet (`AgentBuilder.offersStart`: `isBlank`, and no `byHand` flag) opens on a
  first page, as Stonetop's sheet greets a new character: **Create an Agent** opens the builder,
  and **Go to the sheet** sets the `byHand` flag (`BY_HAND_FLAG`) for good. The page is the
  `start` part (`templates/actor/agent/start.hbs`), which `AgentSheet._configureRenderParts` draws
  alone, in place of the layout's parts, and `_replaceHTML` takes away once it's left. The
  header's Build button stays while the agent is blank. The smoke harness's `makeActor("agent")` sets the flag, so a test
  opens on the sheet unless it passes `byHand: false`.
- An ApplicationV2 per agent (the `FluidInitiativeApp` pattern) with three parts: a step rail with
  each step's status and a short summary, the step showing, and a footer with Back, Next and
  Finish. Each step is a partial, `templates/apps/builder/<step>.hbs`, registered as
  `spycraft-builder-<step>`; only the step showing is prepared. Any step opens at any time, since
  players may skip around (p14) and many choose a class first (p28).
- The draft is `{name, startingLevel, step, system, items}`: the actor's source data, with items
  carrying ids of their own. An input's `name` is its path in the draft, and `items.<id>.<path>`
  reaches into one item. Each change rebuilds the preview, a temporary Actor, so the numbers and
  warnings are the sheet's own; a change the data models refuse is undone.
- Between sessions the draft is kept as JSON in the `draft` flag on the actor, saved two seconds
  after the last change and when the window closes. Moving between steps alone doesn't save; the
  step is kept with the next change or on close. The sheet only asks `hasDraft`, without parsing it.
- The flag holds only what the build changed (`draftChanges` in `module/rules/creation.js`): the
  changed paths of the actor's data, the ids of the actor's items (so one missing was removed),
  each kept item's changes, each item fetched for the build as its UUID and its changes, and only
  the items made in the window (contacts, Subplots) whole. Opening the builder rebuilds the draft
  from the agent as it is now (`applyDraftChanges`), so anything changed on the sheet in the
  meantime shows, and items added since join the draft. A draft in an older shape starts again.
- The catalog (the compendiums' classes, Talents, Specialties and feats, then the world's) loads
  once per window, the packs in parallel, and each feat's prerequisites are parsed then rather than
  on every render. Descriptions are enriched once per item.
- Finish refuses while `creationSteps` reports a blocking issue, except for the GC, who is asked to
  confirm. Anything only confirmed (points left unspent, open Interests) is listed for the player to
  confirm. Finish writes only what the build changed, so edits made on the sheet meanwhile stay.
  The actor's changed data goes first, so the Career Levels no longer name a class about to go and
  `ClassModel._onDelete` has nothing to take. Then it deletes the items the build removed, updates
  those it changed, creates the new ones with `keepId`, and clears the flag. Finish stops the
  draft being saved again and waits for a save already under way. A player's Finish at creation
  writes the build as the GC's does (see "A player's Finish" below).
- The summary left of the step, under the steps' strip, shows the Career Level, Talent, Specialty and class, then the preview's
  derived values (the book's Step 8, p61–62), so they follow every choice. Step 8 has no page of its
  own. `railSections` (agent-builder/context.js) groups them under captions: Agent, Health, Combat,
  Saves, Checks and Standing. An agent warning with no step in `WARNING_STEPS` (about play, such as `encumbered`) is
  confirmed on the Gear step.
- What each step offers:
  - **Concept:** name, code name, allegiance and Faction, campaign, and the starting level.
    Choosing Level 0 takes away the class, its Career Level and the ranks bought with it.
  - **Attributes:** bought scores 8–18, with each one's cost, the Talent's and age's changes, and
    the point buy.
  - **Origin:** a Talent and a Specialty from the compendiums or the world's items, with a select
    for each grant whose key is open.
  - **Class:** the base classes as cards. Taking one replaces any other and sets Career Level 1.
    The chosen class shows its first row, class skills and core ability.
  - **Skills:** Level 1's ranks, priced by the class; focuses and fortes; weapon proficiencies
    (unticking one takes its forte too, on the sheet as well); and contacts. Each contact records how many origin and Networking contacts are merged into it
    (`contactMerges` reads a contact back, `mergedContact` writes it).
  - **Feats:** the feats taken, the Specialty's feat, and the compendium's feats with their
    prerequisites checked against `prerequisiteFacts`. The search, tree and "only feats I can take"
    filters hide rows in place, so typing keeps its focus. A feat that fits the Specialty's open
    "any … feat" choice (`originFeatTree`) gets that `choiceTree`; a feat the Specialty names needs
    nothing, since its prerequisites are waived on their own.
  - **Interests, Subplots:** Interests as tags, and Subplot items with a name, kind and details.
  - **Description:** the details, with the random ages (p62) and Table 1.18's rolls. The age shows
    its Table 1.17 category, and `sizeForAge` sets the Size.
  - **Gear:** the book's gear steps at creation (p217–219), on one page:
    - the Wealth split, with what each statistic gives (home, Appearance, personal vehicle Caliber,
      Possession picks, cash each mission);
    - Possessions and the personal vehicle, counted against Table 4.2 and Table 4.1. A vehicle has a
      select to count as either;
    - the **gear picker** (`module/apps/GearPicker.js`, `module/rules/gear-picker.js` pure), a window
      opened from the step's "Choose gear…" button for what a pick buys. Its entries come from the gear,
      gadget, armor, weapon and vehicle compendiums, then the world's items (`pickCatalog`). Upgrades,
      ammunition and vehicle weapons cost upgrades (p214, p301), so they aren't offered. The list is
      read the first time it's needed.
      - The tabs run down the side, one for each kind: Weapons, Armor, Electronics, Security,
        Tradecraft, Resources, Kits, Gadgets and Vehicles (`pickerTab`). Under them, the Possession
        slots and personal vehicle left.
      - Each row is the catalog browser's (`catalogRow`, with its badges and summary), with a button for
        each place it can be held. The pressed one puts the item back, and the other moves it
        (`toggleGear`).
      - The search, the tab's chips (the catalog browser's groups, trimmed to the tab) and "only what
        still fits" hide rows in place. "Fits" starts ticked, and a held item always shows. An item
        fits as a Possession up to `possessionRoom`'s Caliber (`module/rules/gear.js`), or as the
        vehicle while Lifestyle has one left (`gearPickState`).
      - A clicked row shows its stats and enriched description in the right-hand pane.
      - The window stays open while gear is chosen. The builder redraws it after each change, and
        closes it with itself. It knows nothing of the builder beyond a host object (`catalog`,
        `state`, `choose`), so another pick flow can reuse it.
      - An item the picker lists has no trash can on the step. Its name there opens the picker on it.
    - personal Common Items against the Wisdom score, the load carried, and the starting Reputation
      or Net Worth.

    Mission gear stays on the sheet's Gear tab.
- **Level mode** (`mode: "level"`) is the same window, gaining one Career Level (p15, p29):
  - It has a window id of its own, and keeps its draft in the `levelDraft` flag in the same shape,
    with the level it's for. A level kept for a Career Level the agent has since gained or lost on
    the sheet starts again, and so does Finish refuse one. Only looking at a level leaves no flag.
  - The draft is the agent with a new advancement entry, in the last level's class while it has room.
    The agent as it was is kept for `levelSteps` and the review: its warnings, allowances, Wealth,
    the prerequisite facts and the review's numbers.
  - **Class:** the classes the agent has, then the base classes and, from Career Level 5, the expert
    classes it doesn't (p29, p67), each with why it can't take the level: the class full, Level 20,
    a first level not in a base class, the tier's first Career Level, or the prerequisites unmet by
    the agent before the level. A class fetched for the level and then not taken goes again. The
    chosen class shows its row at the new class level and its core ability when it's the first base
    or expert class. The vitality die is rolled into the chat log, or typed.
  - **Attribute point:** a select for the new entry's `attribute`.
  - **Skills, feats, Interests:** the creation steps. Ranks go to the new level's slot in `bought`
    (earlier slots are filled with 0), and the rank input's maximum counts those bought before.
  - **Wealth:** the gear step without the personal Common Items and the starting Reputation or Net
    Worth, which come at creation only (p219).
  - **Review:** the agent before and after, side by side, the class level's abilities and the next
    level's XP.
  - Finish writes the level as a build is written. After a build or a level, an agent still below
    the starting level before its first mission goes on to the next one (`belowStartingLevel`).
- Launch points: the Build (or Continue building) button on a new, empty agent's sheet, or one with
  a saved draft; and the Career tab's Level up (or Continue Level N) button on a built agent. Level
  up is disabled with the reason as its tooltip while `levelUpRefusal` refuses; the GC may go past
  it after a confirmation. The Career tab's own Gain level and Lose level stay for fixing a record
  by hand. Players build an agent not created yet from the New Agent macro
  (`module/apps/new-agent-macro.js`). The world is given it once, runnable by every player, and each
  player gets it in hotbar slot 1 once. It runs `game.system.api.openBuilder()`, which opens the draft
  or the build waiting for the GC as well as a new one, so no Create Actor permission is needed.
- **An agent not created yet** (`game.system.api.openBuilder()`, or `AgentBuilder.openNew(user)`):
  - Each user has one at a time, in a window whose id carries the user's (`newWindowId`). Its draft
    is kept in the same `draft` flag on the user's User, which players may write for themselves.
  - A temporary Actor stands in for the agent, so the draft starts from an agent's defaults, with no
    name for the Concept step to ask for and no items of the agent's own.
  - Finish creates the agent with the draft's data and items, keeping their ids, which the Career
    Levels name. A player's agent is owned by them alone, and becomes their character if they
    have none. Then the user's draft flag is cleared.

**A player's Finish** (`module/apps/agent-builder/finish.js`, `module/actions/build-notice.js`,
`module/apps/builder-launch.js`; M208):
- A player's Finish checks the steps as the GC's does, without the GC's override, and writes the build
  at once, as the GC's Finish does: the agent's sheet opens, and in a game that starts above Level 1 the
  next level's window opens for the player, as it does for the GC.
- A new agent is the player's alone, and their character if they have none. Foundry lets only
  Assistant GMs and up create actors by default, so a player without `ACTOR_CREATE` asks the active
  GM's client through the `createAgent` query (`CONFIG.queries`, as the system's other requests of the
  GM go): it creates the agent with the player as owner, clears the player's draft flag and sets
  their character, and answers with the agent's id. With no GM logged in, the player is warned
  (`spycraft.builder.noGM`) and the build is kept to finish again; a failure warns
  `spycraft.builder.createFailed` and keeps it too. The query rides Foundry's own socket, so it
  doesn't share `system.<id>`, which the weapon effects use (`module/actions/effects.js`).
- The GM's client answers only a user with a build kept (the player's Finish keeps the draft first,
  if it hasn't been saved yet), so the query is no way round Foundry's `ACTOR_CREATE`. It takes only
  what a build writes (name, system, items, the archetype flag and the portrait), never ownership.
  Each window sends one token on every try, and the GM's client makes one agent for each token: a try
  again after an answer that came too late gets the agent already made, not a second.
- A player's Finish at creation, on a new agent or one of their own, whispers every GC a notice
  (`build-notice.hbs`, flag `buildNotice: {actor}`) with a button that opens the agent's sheet. It's
  a notice, not an approval: nothing waits on it.
- The GC can still build a player's new agent for them (New agent's "Whose" choice): the window is
  titled with the player's name, and its Finish makes the agent theirs.
- An open window reads its draft again when another user changes it (unless it has changes of its
  own not yet saved), and closes once the build is written, by anyone, itself aside: the player's own
  when the GC's client creates their agent, and the GC's on the same build, since that client is the
  one writing it. It closes without saving, so a build already made can't be kept and finished again.
- Builds waiting for approval from before M208 have their `review` flag cleared by the active GM's
  client when the world loads (`clearOldReviews`); the whispers about them stay, with no buttons.
  A player's own copy of the GC's notice has no button either.

**Readings of the book to know about:**
- Table 1.17's modifiers count from Level 1, skill points included, as a Talent's do. The book
  only says later changes to Int don't change skill points (p19), and the age a character starts
  at isn't a later change. When an agent reaches a new age category in play, its modifiers reach
  back to earlier levels too, since the sheet doesn't record when that happened.
- A contact merged from origin contacts rises at Career Levels 6, 12 and 18 once, like any origin
  contact, not once for each contact merged into it.
- Lifestyles 5 and 10 may take "any two" or "any three" options from lower Lifestyles instead
  (Table 4.1). We read the home and vehicle columns separately, so the agent may hold two or three
  personal vehicles. None may be above the Lifestyle's Caliber, since no lower row offers a higher
  one. Nothing checks the home, which is only described.
- Children are Small (Table 1.17's note). The builder sets the Size when the age changes
  (`sizeForAge`); `deriveAgent` doesn't, so an age typed on the sheet leaves the Size to the player.
- A game starting above Level 1 isn't in the book (p29 names 1 and 0). The setting allows it as a
  GC's choice, and the agent reaches that level the way any agent does, one level at a time. Every
  agent still starts with 2 Reputation or $100,000 Net Worth whatever the level (p219).
- An expert class's prerequisites are checked against the agent before the level, not with the
  level's own skill points and feats, which can't qualify for it (p67). Master classes are offered
  from Career Level 10 like the tier's rules say, though the book has none yet (p87).

**The feat tree view (M164).** The Feats step shows its feats as a table or as one tree at a time, by the player's
`featView` client setting. The tree is drawn from the table's own rows, so both agree on what's available.
- `module/rules/feat-tree.js` (pure): `featGraph` turns the catalog's parsed prerequisites into nodes and edges (a feat
  term is an edge, resolved by `featNamed`; everything else stays on the node as a gate), `layoutFeatTree` lays one
  tree out as bands of columns and rows plus loose feats, and `featPath` gives a node's ancestors and descendants.
  The builder builds the graph once in `#loadCatalog`, keyed by the catalog's uuids.
- `module/apps/feat-tree-view.js` holds no builder state, so M165's window can share it. `featTreeContext({rows,
  graph, tree, filter, selected})` makes the tabs, bands, loose nodes and detail panel. `activateFeatTree` wires the
  drawn tree: connectors drawn from the nodes' offsets into one SVG per band (redrawn on a `ResizeObserver` and once
  fonts load), and tracing on `pointerover`/`focusin`, all in place. The builder calls it from `_onRender` and stops it
  before the next render and on close. The partial `spycraft-feat-tree` (`templates/apps/feat-tree.hbs`) is
  registered with the builder's step templates.
- The tree's actions (`pickFeatView`, `pickFeatTree`, `pickFeatNode`) draw only the step part. `pickFeatNode` keeps
  each band's sideways scroll and returns focus to the node. Taking and putting back reuse `addFeat` and `removeItem`.

**The feat tree window (M165).** `module/apps/FeatTreeApp.js`, a `SingletonApp` (`<system>-feat-tree`), draws the
same partial on its own, for an agent or for none: `FeatTreeApp.open({actor, tree, feat})`.
- `module/apps/feat-catalog.js` is what the builder and the window share: `loadFeatCatalog` (the feats compendium's
  index through `packEntries`, then the world's feats), `featLookups` (by name, and the graph), and `featRow`, the one
  row builder for the feat table, the builder's tree and the window. `featsContext` and the window both call it, so
  taken, met and Take again can't drift between them.
- With an agent, a row's check is `prerequisitesWithBoost` against `boostedFacts(prerequisiteFacts, tree,
  prerequisiteBoosts)` with no Intense Study boost (the window offers no level-up picks), and a feat held takes the
  agent's own `featChecks` entry. With none, `plainCheck` lists the terms unmarked and `featTreeContext({plain: true})`
  draws every node with no state.
- Nodes are `draggable` and the window's `dragstart` sets `{type: "Item", uuid}`. "Add to {name}" calls `addToAgent`,
  which runs `dropActorSheetData` and then the agent sheet's own `_onDropDocument`, so the sheet's refusal of a second
  non-repeatable copy applies. The button shows only to owners while `allowances.feats.taken < allowed`.
- It follows the agent with `updateActor` and the agent's item hooks (one debounced redraw), closes on `deleteActor`,
  and reads the feats again when a world feat or one in the feats compendium changes.
- Ways in: `openFeatTree` in the Feats panel head of both agent sheets, the Catalog Browser's Tree button on its Feats
  list (on the user's own agent, if any), and a feat sheet's `showInTree`, which opens on the feat (a copy held by an
  agent is found by name, on that agent).

## Fixes from the Level 20 live test (M209)

An agent built to Level 20 by hand (Soldier 5 / Sniper 10 / Scout 5) and played turned up fourteen issues
(`PLAN-level-20-fixes.md`, in git history at `6f6075a9`). What changed, by where it lives:

- **Pack rules.** Magic Touch's attack rule reads `@gained`, the table entries naming it so far, since p82's table
  prints it with no numeral; `tests/rules/class-numerals.test.js` guards every class ability that reads its stage
  (`@numeral`, `minStage`) against a table entry without one. Weapon Focus gives the proficiency's forte (p178):
  its rule is the `proficiencyFortes` effect, which `deriveAgent` adds to `proficiencyGrants.fortes` beside the
  origin's (and `deriveNpc` to an NPC's `proficiencyFortes`), so the attack's forte (`forteFor`), the sheet's forte tick
  and the builder read one set and the forte never counts twice (p30). Combat Instincts' reaction needs `adjacent`
  (p174).
- **Feat picks.** A feat's `pickExclude` lists picks it may not name (Weapon Focus's Unarmed). `featPickOptions`
  (`module/sheets/feat-pick-options.js`) is the one list of what a pick may name, and `featChoiceContext` the option
  and pick fields, for the feat sheet and the builder: on an agent, a proficiency pick offers only the proficiencies held.
- **Saves.** `saves.<key>.base` is the classes' base save plus what feats raise it by (Great Fortitude, Iron Will,
  Lightning Reflexes, p176), the same number `@base.<save>` gives rules; `insight` is what's left. The total is as
  before, and the save card's "Origin" line no longer carries a feat. Brainwashing's starting Lead reads the base
  saves (p370), so it counts those feats now.
- **Core abilities.** `deriveAgent`'s `classes[].abilities` leaves out a class's core ability unless the class gives
  it (the first base and first expert class, p30), so the sheets, the rules and the builder's class line agree.
- **Warnings** (each sent to its builder step by `WARNING_STEPS`):
  - `classFeatMissing` (Feats): a feat a class ability names (Expert Sharpshooter's) isn't held; `originFeatMissing`
    is now only the origin's. Each reads its own source's grants (`originGrants`, and the feats' and abilities'
    `featOnly`), not a split by name.
  - `originFeatTree` (Feats): once the feat choices are made, a Specialty's "any X feat" has no held feat of that tree
    or one a campaign quality opens to it. A feat marked for it (`choiceTree`) fills it; with none marked, any held
    permanent feat that fits does, so agents filled in by hand don't warn. `originFeatChoices`
    (`module/rules/creation.js`) counts it, and the builder's Feats step reads the same count for the origin's ticks,
    the tree view's open trees and the feat a new pick marks (`openOriginTrees`).
  - `abilityPicksOpen` (Class): class ability choices still open in held, working classes, from
    `module/rules/ability-picks.js` (`heldPickGroups`, which the builder's Class step shares; only the abilities held are
    built). `classPickInput` reads a class for all three callers.
  - `featChoice` (Feats): an owned feat's option or pick not made. It was only confirmed at the end before.
- **`module/rules/ability-picks.js`** (pure) holds the class sheet's choice slots, lifted from
  `SpycraftItemSheet#abilitiesContext`: `abilityPickParts` (every ability's option slots, a cross-class pick's own
  options once picked, a chosen option's own picks and the ability's own), `abilityPickGroups` (those that ask for
  any), `openAbilityPicks` and `picksFromForm`, which reads the form's `abilityPicks.*`, `crossPicks.*`,
  `optionPicks.*` and `ownPicks.*` back into `picks`. Labels come back as keys; `localizedPickParts`
  (`module/sheets/ability-pick-labels.js`) localizes them for the class sheet and the builder.
- **The builder.** The Class step draws the chosen class's choices at its class level
  (`templates/apps/builder/class-picks.hbs`, partial `spycraft-builder-class-picks`) under `[data-ability-picks]`;
  `inputs.js` reads every `[data-ability-pick]` in the block into the draft class's `picks` with `picksFromForm`, so
  the field names never reach the draft as paths. The Feats step's owned list carries each feat's option and pick
  (`featFields`), saved by the usual `items.<id>.system.*` names. Past an archetype's plan, the level window says so
  (`spycraft.archetypes.pastPlan`).
- **The sheet.** Undo this level asks first (`spycraft.agent.loseLevelConfirm`) and says the feats, focuses,
  proficiencies and Interests the level gave stay, since the sheet doesn't record which level gave each.
- **Words.** `abilityTitle` keeps a, an, and, at, by, for, in, of, on, or, the and to in lower case unless first or
  last ("Fortunes of War II", "Fight On"). The gear picker's sidebar heading reads "Picks used", and the Intel Phase's
  lines under it count used, not left.
- **Weapon rows (phase 6.1).** `standingAttack(actor, weapon)` (`module/actions/attack/weapons.js`) is what every
  attack with a weapon starts from, put together by the roll's own `assembleAttack`: the base, the key attribute, Size,
  the campaign's attack modifier and threat, the forte with its proficiency (`forteFor`), the loaded round's own bonus
  and ranges (`weaponRanges`, which the roll uses too), and the rules asked about nothing but the weapon
  (`weaponOnlyRule`: an attack modifier with no uses whose `when` has only `weapon`; `weaponRuleParts` reads them with
  `rollFieldModifiers` against the weapon's descriptor, readied and trained or not). The error range widens for
  untrained use, a hot load, all thumbs and a fault, never below 0. `attackLabel` and `weaponRow` give its bonus and
  its error and threat (`formatRanges`, "—" for no error range, or the weapon's own text when nothing changes them), so
  both agent sheets' rows, the Gear tab's line and the NPC sheet's weapon rows show what the roll will use (Magic
  Touch's +2 and One Shot's error 0 on a rifle, p82). The sheets read the actor's rules once a render. `attackBonus`
  stays the bare number for Cover Fire's DC and an item's defense.
- **The attack dialog's read-out (phase 6.2).** `attackEstimator` (`module/actions/attack-estimate.js`) reads the map
  once and works out the attack again for the dialog's choices (`AttackChoices`: the action and trick, Autofire's
  volleys, a bounce's surfaces, a Called Shot's armor and helmet, Distance, Aim, Brace, both hands, one hand,
  improvised, into and out of melee, flanking and the trade-offs taken), through the same `estimateAttack` the targeting
  readout uses, so the read-out and the roll add up the same way. It adds up the actions rolled once against Defense
  (`ESTIMATED_ACTIONS`: a Standard Attack and Autofire); with another chosen (Disarm, Cover Fire, Strafe), the odds give
  way to a line saying it counts at the roll (`spycraft.attack.readoutAction`; `fillReadout`'s `note`). The roll and the
  estimate share `tradeoffAmount`, `tradeoffPenalty`, `fireMode`, `bounceLimit` and `loadedQualities`.
- **The dialog's feat boxes (phase 6.3).** The dialog's rule context has the range band once a target and distance
  are known, and a rule the action and trick chosen settle either way, for every action and trick the dialog offers, is
  settled at the roll and gets no box (CQB Basics within CQB Range, Soldier of Fortune's Autofire bonus on a weapon
  that can't Autofire). A rule with uses keeps its box.

## When in a fight, and how often (live test, B6)

One record answers "before", "since" and "at the start of": a combatant's `actions`, the actions taken this round,
which the round's end sets back to 0. The pure parts are `module/rules/fight-timing.js`, the action parts
`module/actions/fight-timing.js`.

- **The start of a count.** `turnStartReset` sets the combatant's `countActions` to its `actions` as its count comes
  round, and clears `countStarts`. An action rule's `countStart` (with `ownCount`; Follow-Up Shot, Darting Weapon,
  Two-Hit Combo, Two-Weapon Basics and their second attacks) is refused once the character has acted in the count
  (`countStartRefusal`) or took it this count; once taken, its final attack made, `countActions` moves on to the
  actions then, so a second count-start action may follow (F-111).
- **The start of a round.** `roundActed` (anyone in the fight has spent or acted this round) gates Synchronized
  (`synchronizedRefusal`'s `late`, F-281), First Strike and an action rule's `opening` (Overrun, with `coveredTerrain`:
  one of the character's `terrainCovers`, asked when the map's terrain isn't set; F-282).
- **The opening rounds.** The combat records `firstStandardRound` as it starts (2 after an opening surprise round);
  `firstRound()` (Shoot First's doubled dice) is the surprise round or any round up to it (F-311).
- **The card's moment.** `recordAttack`'s charge keeps `after`, the attacker's actions once the attack was counted. A
  reaction on a card made in a round that's over, or a fight that's gone, isn't offered or taken (`staleCard`, F-114);
  one with `next` (Strut) only while the attacker's actions are still `after` (`nextActionOpen`, F-252).
- **Half actions beyond the budget.** The combatant's `extraHalves` (cleared as the round ends) adds to `actionBudget`:
  an action's `extraHalf` and Tempo's teammate gift raise it, rather than lowering `spent` (F-241). The gift also sets
  the teammate's `surgeFrom`/`surgeRound`: on the giver's count `refusalFacts` lets them act (`surgeTurn`), not attack,
  and their first action there clears it; `lapseSurgeGifts` takes an unused one back as the giver's turn ends.
- **Cheaper actions at the budget's gate.** `actionRefusal` counts `cheaperTimes`, the `actionTime` rules that may apply
  (uses left, circumstances not failing), before refusing for want of room (Wily, F-242).
- **The round after First Strike.** Its answer sets the combatant's `idleRound`; `actionBlock` refuses every action in
  that round, whatever the dials say (F-315).

## Archetypes (M35)

Ready-made agent concepts that fill the builder's draft (M10) the way a player would. An archetype is data, and every
choice it fills in goes through the same checks as one made by hand.

**Data** (`module/archetypes/`, one file each, listed in `index.js`):
- The bought scores (36 points), Talent and Specialty, and the class of each Career Level up to `ARCHETYPE_LEVELS`
  (10). Expert classes start at Level 6, once Level 5 meets their prerequisites (p67).
- The attribute raised at each attribute level, and the option for each class ability that asks for one (Fight On).
- Wishlists, most wanted first: skills, focuses by skill, proficiencies, feats, Interests, contacts, Possessions,
  Lifestyle vehicles and mission gear. Personal Common Items, Subplots and the Wealth split's weights.
- Names of classes, origins, feats and gear are the compendiums' own. A kit is named without its grade ("Disguise
  Kit") and gear without its Caliber, and the best one that fits is taken.
- The title, the "ex:" line and the summary are in `languages/en.json` under `spycraft.archetypes.<key>`.
  They're in our own words and name only the fictional spy each one resembles. The Interests, contacts and Subplots
  are made-up content the player owns once filled in.

**Rules** (`module/rules/archetypes.js`, pure):
- `planRanks`: the most wanted skills raised to their maximum in turn, at the level's class prices (p30, p66).
- `splitWealth`: new Wealth points go to whichever statistic is furthest below its weighted share, up to 10 (p217).
- `pickFeat`: the first wanted feat whose prerequisites are met; then the feats of the trees the wishlist draws on;
  then any. It keeps to a Specialty's "any … feat" tree.
- `bestGear`, `planPossessions` (Table 4.2) and `planMissionKit` (p220–221). A kit takes a pick from any category.
- `abilityPicks`: one option each time an ability with options is gained, or a cell's count of different options.
  An ability with a list of options (more than two, such as Mad Skillz, p38) takes each once: a wish already taken,
  or no wish, goes to the first option not taken. A two-way choice (Fight On, p51) may repeat.
- `archetypeProblems`: what the tests check before any compendium is read.

**What the tests hold an archetype to** (`tests/rules/archetypes.test.js`, and the Level 10 smoke test in
`tests/foundry/archetypes.smoke.js`):
- 36 points, or 35 when every score is 12 or more, so the last point can't buy anything (Table 1.1, p17).
- Levels 4 and 8 each raise an attribute where a modifier changes, at once or with its next raise (Level 12's
  counts). An odd score is raised or asked for by a prerequisite. The Talent's changes and a feat's own (Gorgeous's
  Charisma) count.
- No wishlist feat needs a skill the archetype doesn't buy, or a feat it neither wants nor is granted.
- Each class ability with a list of options that the plan gains is named in `abilityPicks`.
- Mission gear is of a category the plan's classes or Charisma's picks can take (p220–221).
- Built to Level 10, every feat is wanted, granted or an origin's "any … feat". No option repeats, every feat has
  its option, and the agent is lightly loaded.

**The fill** (`module/actions/archetypes.js`) takes a `FillContext` from the builder: the draft, a `derive` that
rebuilds the preview, the builder's catalog and gear list, and its class-entry check.
- `fillCreation` replaces the draft's Chapter 1 choices and personal gear, keeping the name and description. It then
  makes Level 1 (or only the origin at Level 0) and its choices, a Subplot and the personal Common Items.
- `fillLevel` makes the level level mode added:
  - the planned class when `#classEntry` allows it, else the level's own class, with a note;
  - the vitality die, rolled into the chat log unless fragile fixes it (p61, p409);
  - the attribute point;
  - the class ability picks.
- Both then fill the level's choices in the book's order, deriving again between steps so each sees the last:
  1. ranks;
  2. each focus skill's own focuses, then Intelligence's free ones, then the origin's fortes;
  3. proficiencies, Interests, then contacts (origin first, then Networking);
  4. feats: every feat the origin or a class ability names (`allowances.feats.named`, which `deriveAgent` now
     gives), then the wishlist. A feat a class ability names for an option takes it (`namedFeatOption`, as the
     builder's own add does: Statesman's and CSI's Advanced Skill Mastery, p72, p78);
  5. Wealth, then Possessions and one Lifestyle vehicle. Possessions are owned, not all carried: those just added
     that would take the agent past a light load stay at home, heaviest first, never a weapon or armor (p219–220).
- `applyMissionKit` doesn't pick what the agent already holds, Possessions and the Lifestyle vehicle included, so it
  never buys a lower grade of a kit the agent owns.

  A second vehicle at Lifestyle 5 or 10 is taken in place of other options and lost at the next Lifestyle, so it's
  left to the player.
- What couldn't be done as planned comes back as notes, which the builder shows over each step.

**The builder:**
- The Concept step lists the archetypes as cards. Choosing one fills the draft, after a confirmation if Chapter 1
  choices are already made. The draft keeps the archetype's key in its flag.
- Finish writes it to the agent's `archetype` flag, so later levels and mission picks follow it.
- In level mode, a new level the plan covers is filled once the draft and catalog are read. A level kept from
  before is left as it was.
- "Apply levels to N" shows while the plan has levels before the GC's starting level. It finishes the level without
  asking about anything left unspent. Then, without drawing a window, it reads, fills and writes each level after it
  with an unrendered builder (the same `#prepare` and `#commit` a window's Finish uses). The first level with
  anything blocking opens filled in, with a warning, for the player to fix. `LEVELS_APPLIED_HOOK` is called with
  the agent when the run is over, which the smoke test waits for.
- A player's build is written at once (M208). The levels after it are the player's, each opening filled in.
- The gear picks panel's Signature kit button runs `applyMissionKit` (Modern Gear tab and the Classic picks window).
  It's shown to the owner of an agent built from an archetype.

## The in-app importer (M8, optional)

This follows Mythic Bastionland (`mythic-bastionland-pwd/module/book-art/pdf.js`): the GC picks
their own PDF, and it's read in their browser with Foundry's bundled pdf.js. Once the text is saved,
a copy of the PDF is kept for Game Control's reader (see "Game Control" below), unless the world
already reads a PDF the GC picked on the server.
- `module/rules/book-text.js` (pure, tested with made-up pages):
  - `pageLines` turns pdf.js's text items into lines, dropping the watermark and footer. It finds
    each page's body font and size; a heading is text taller than the body, and a lead-in is a bold
    "Name:" run in one font. A lead-in may follow a list bullet, and a name too long for its line
    starts on the bold line above. A page that's two columns from the top, held right column first
    (p178, where Battering Blows goes on over the page), is read left to right (`columnOrder`); a
    page with a sidebar read after its columns keeps its order, for `inFlow`.
  - `findEntries` matches each entry to a heading or lead-in, trying in turn:
    - its name or an alias (`nameAliases`): without bracketed notes, the base item before a comma
      ("Acid, corrosive" is described as "Acid"), without a closing stage numeral ("Reworked
      action II" as "Reworked Action I–III"), and for ammunition the kind alone ("40mm smoke" as
      "Smoke"). A start is also found by its bracketed abbreviation ("High Explosive Anti-Tank
      (HEAT)"). Starts in the plural ("Bugs", "Bodies") and bulleted list items only count within
      90 pages of the cited one;
    - the start near the cited page whose words are closest (`wordDistance`): words are singular,
      "No."/"Mk." and Roman numerals are spelled one way, and a name with slashes covers each model
      ("Glock 17/17L", "Bofors AT4/AT4 CS"). So "Lee-Enfield No. 4 Mk. 1" finds "Lee-Enfield SMLE
      Number 4 Mark I", "Sight, red dot" finds "Red Dot Sight", and "Basic poison, fear" finds
      "Poison". A base item's name doesn't match another variant ("Stun gun, ranged" isn't "Stun
      Gun, Melee");
    - a bulleted list item named by the part after the comma, under a start holding the base name
      ("Software, probe" is "Probe" in "Computer Software"'s list).

    It takes pages after the cited one first, since gear is described well after its table. When
    the match has a list with the variant's own item ("Medical gear, blood expander"), that item's
    text is used. A heading's text runs to the next heading as large, a category's found by a looser
    name too ("Missile Launchers", p316): its whole section, the items under it included, since the
    entry is one of them. A lead-in's runs to the next lead-in outside its own bulleted list. The text is never cut: it
    runs to whatever ends it up to six pages on (`STOP_PAGES`; a class runs over several), and only with nothing ending it
    that near is it read to two pages past its own (`MAX_EXTRA_PAGES`). Lines set smaller than most
    of its lines (a class's level table, a sidebar) are dropped, and so are lines in capitals alone (a
    feat tree's labels). A heading larger than the entry's own that falls mid-sentence is a diagram's
    title read after the columns, and the text reads on past it (Crew Dog, p193).
  - `abilityTexts` finds each class ability's own text, stage by stage ("Fortunes of War I", "…
    II"). A class's abilities are the lead-ins from its "Core Ability" heading to the next class's.
    Its name and requirements are in a box read after them, so its heading can't mark where they
    start. Where columns are read out of order, a class's last abilities come after the next
    class's heading (the Intruder's, p41). An ability missing from a class's own section is taken
    from the next one, unless another class named it there. Table rows (set smaller) are dropped,
    and so is a sidebar (read back at the top of an earlier column), with the rest of its page: the
    text goes on on the next page. On the second printing
    it finds every ability of all 30 classes.
  - `abilityLayout` sets an ability's opening sentence apart as flavor, but only when it has no
    number in it. Sentences like "At Level 4, you gain…" are rules, and on the second printing every
    rules opening has a number. A table after the text is a paragraph of its own, kept as its rows.
  - `pageLines` also gives each line its cells: runs of pieces parted by gaps wider than a space, which is how a
    table's columns stand (10pt or more apart, p40).
- `module/rules/book-tables.js` (pure) reads the book's tables with their rows and columns. A table is a caption set
  smaller than the book's text ("Table 7.12: Natural Attacks"), its heading row under it and its rows below, each
  cell put in the column whose heading's middle is nearest its own (columns are centred, p451, or set from the left,
  p40). A cell's words that wrap join their row; a line opening on a footnote's mark starts the notes. A table whose
  caption is printed on more than one page is left out: those are the pick tables, whose rows are the packs'. The
  importer puts each table after the text that names it ("see Table 7.12"), and a class's level table after its text
  (`addTables`, `textsWithTables`), as a paragraph holding a line per row with a tab between cells; no prose holds a
  tab. `bookBlocks` splits a saved text into prose and tables for the sheets (the `spycraft-book-table` partial),
  `withoutTables` leaves them out of a hover hint. A table in the reading order is still dropped where it falls (it
  lands in whichever entry is open on its page); only its naming text carries it. On the second printing it reads
  190 tables, every class's among them.
  - `paintedImages` places each picture a page paints from pdf.js's operator list, and
    `portraitFor` picks a class's portrait (see below).
- `module/importer/` checks the page count (502) and three landmark captions, then reads all the
  pages (a few seconds). It saves each class's portrait to `Data/spycraft-v2-pwd-book/art/` and
  `{entries: {"<pack>.<id>": {page, text, art?, abilities?}}, tables: {possessions, qualities, genres, npcQualities, gearQualities}}` (Table 7.16's
  rows, M34; each campaign quality's description by key, read from p408–410 by `module/rules/quality-text.js`; each
  genre's opening, every paragraph before its "Campaign Qualities" lead-in, by key, read from p411–424 by `module/rules/genre-text.js`; each NPC quality's description by key, read from p448–453 by
  `module/rules/npc-quality-text.js` for the NPC sheets' hover hints, Tables 7.12 and 7.13 among them skipped where
  they fall and carried by the descriptions that name them; the weapon and vehicle qualities' descriptions by code,
  read from p303–304 and p294–297 by `module/rules/gear-quality-text.js` for the quality tags' hover hints,
  `qualityTags(item, book)`) as
  `Data/spycraft-v2-pwd-book/book-text.json`,
  and points the `bookText` world setting at it. It's outside `systems/` so an update can't touch
  it. Every client fetches it once.
- `module/rules/strategy-cards.js` reads the strategy cards (p478–493).
  - **Finding the cards.** The cards sit in a grid, so reading order runs side-by-side cards
    together. Each card is found by the conflict's name at its foot instead. The foot's
    small-capital pieces are joined into runs, after gathering lines that sit a hair off one
    baseline.
  - **What a card holds.** The card is the text centred above its foot: its name is the tall
    text, and its body is read with `pageLines` (`footerY: 0`, since the bottom row prints below the
    page footer). The header up to "Modifier" is skipped.
  - **Matching.** `matchStrategyCards` matches by name, preferring the entry's own conflict, then
    the nearest page. Each card is used once, so both Set Up cards are found.
  - **Its words.** `cardParts` splits a card's text into its Special line (one sentence on every card), flavor and
    Advantages. What a card prints under an Advantage the Strategy doesn't offer (Fluster's, against Table 6.5) is its
    `others`, drawn after the Advantages, set apart.

  On the second printing it reads and matches all 137 cards. The importer runs it on those pages
  as it reads them, for the `strategies` pack, and `findEntries` for the rest.
- **Item sheets open to read (M194).** `SpycraftItemSheet` has `EditModeMixin`'s switch: off, one part (`read`,
  `templates/item/read.hbs` and `templates/item/read/`) draws the whole sheet; on, the form's parts do. `_replaceHTML`
  takes the other look's parts out, since core leaves parts it isn't given.
  - The read page shows facts (`module/sheets/item-facts.js`): the form's selects and columns that hold something.
    It has fields only for what changes in play (ammunition, carried, worn, a count, a Subplot's progress, a contact's
    availability) or is chosen on an agent (a feat's option, a class's and origin's picks, a benefit's choice, a
    Mechanism's choice, Mount on). Those keep the form's names. A select in `ownedSelects` gets one with `live: true`.
  - The read page's form is only part of the document, so `_processFormData` merges list rows (`listFormData`) into
    what's stored. A new field in a list on the read page needs the same.
  - `_hasEditMode` is off for an agent's class: its picks are all there is to change, and the read page has them.
  - A new item (`renderContext` "createItem") with no description opens in its form. Closing a sheet puts it back to
    reading. `viewItem` (names) opens a sheet, `editItem` (pencils) calls its `startEditing`.
- `SpycraftItemSheet` shows an entry's text, and its picture, under "From the book", found through
  its compendium id or the `compendiumSource` of a copy. The agent sheet's Class Abilities panel
  shows each ability's book text instead of our summary: the flavor in italics, then the rules.

On the second printing (measured with Foundry's pdf.js under Node) it finds every class, Talent,
Specialty, feat and gadget Mechanism, 286 of 297 gear entries, 40 of 43 armor, 410 of 456 weapons,
343 of 385 upgrades and ammunition, and 47 of 209 vehicles: 1,646 of 1,910 entries, up from 1,238.
What's left has no text of its own in the book: most vehicles, the vehicle weapons (artillery,
bombs, cannons), the simple melee and ranged weapons, and a few electronics are only table rows. A
few are misprinted in the descriptions (the second "Glock 29" is the Glock 33; "Chef's Special" for
"Chief's Special") or described under a model the table doesn't use (Remington M24 and M40A1,
Springfield M1903A4). NPCs are left out: their text is the stat block the sheet already has.

**Art.** Most of the book's pictures can't be tied to an entry: they are frames behind tables and
sidebars, or scenes. The weapon pictures on the weapon tables carry no caption, and are not always
the weapons on the page, so they're used by kind, not by entry (below). Class portraits can be tied to an entry: each core class has a card with its name on it on
its opening pages (p32–53), and each expert class a small portrait beside its requirements
(p67–86). `portraitFor` takes the largest picture on the class's page, or the page after, that
belongs to that page alone and is placed 90–300 points wide and about as tall as wide or taller;
on the second printing that gives the right picture for all 30 classes.

The record sheet (p501) is drawn, not a picture, so its logo can't be lifted out. The importer
draws the corner it's in (`RECORD_LOGO`, a box in points) onto a canvas with pdf.js, `clearPaper`
makes the white paper around it transparent, and it's saved as `art/record-logo.webp`. The
`recordLogo` world setting points at it, and the Classic sheet's header, the record sheet's top lines, shows it
in a fourth column. Before an import the header keeps its three columns. The Modern sheet doesn't show it.

**Named pictures** (`module/rules/book-art.js`, `module/importer/book-art.js`). `BOOK_ART` lists 26
pictures by key, PDF page and box in points: one per Dramatic Conflict (`conflict.<type>`; chase and
interrogation borrow art from the feats and skills, since their sections have none), nine combat
diagrams (`diagram.*`) and ten kinds of weapon (`weapon.*`). A **lift** row is taken out of the page
as embedded: `pictureAt` finds, among `paintedImages`, the picture whose box overlaps the row's by at
least 0.9 (intersection over union). The threshold matters: bevelled frames around some art overlap it
by about 0.83. Cut-outs are trimmed to their opaque pixels (`opaqueBounds`), and a row with `clear`
has its white paper cleared. A **draw** row renders that part of the page (the diagrams' labels are
page text over the picture), clamped by `drawBox` inside the page and above 765pt, clear of the
purchase watermark at the foot. `saveBookArt` runs after the portraits, saves `art/<key>.webp` (uploads
running while the next picture is drawn), and the world's `bookArt` setting holds `{ key: path }`, read through
`bookArt(key)` without fetching the text file (an import from before the setting kept them in the file, which is
still read). A diagram button is the `spycraft-book-art-button` partial, and one listener on the document
(`registerBookArtButtons`, at init) answers every one. The import window counts them
("Pictures: n of 26") and asks for a new read when some are missing.

Where they show, each only with an import, with no empty box without one: the conflict's picture
beside the New Conflict dialog's type (swapped with it) and in a conflict card's header (the tracker's title lost
its own in M199); diagram buttons on area cards (blast, deviation; decided on the click, since the card is
stored HTML every user sees), in the blast dialog and as a Diagrams list in Game Control. A
button opens Foundry's `ImagePopout`, or for a GC with a kept rulebook and no picture, the rulebook at
the page. `WEAPON_ART` maps weapon categories to kinds: a weapon's "From the book" fold and the Gear
Picker's detail pane show its kind's picture captioned as the kind, never written to the item's
`img`. The builder's description step offers the first class's portrait, off by default, as the new
agent's `img` and token (`finish.js`, only over the default image).

Nothing the importer produces is committed. The dialog tells the GC that Foundry serves the Data
folder.

## Game Control

A copy of Stonetop's GM Toolkit, ported through `mythic-bastionland-pwd`'s AppV2 version.
- **The actor** (`module/actions/gm-toolkit.js`, type `gmToolkit`, `GmToolkitModel` with an empty
  schema). There is one per world. The active GC's browser makes it on `ready`, with ownership
  `NONE` so players never see it. Opening it from the button or the macro makes it only in the active
  GC's browser too, since the one-per-world check sees only local actors and two GCs could otherwise
  race. `preCreateActor` refuses a second one, and `preDeleteActor`
  refuses to delete the last. It is hidden from Create Actor once it exists. Each GC is given it
  as their character, once (the `gmToolkitAssigned` user flag), so core's C key opens it. A GC who
  already had a character keeps theirs. Chat that core would sign as the toolkit is signed with the
  GC's name instead. GCs also get a "Game Control" button in the Actors directory header, and
  `game.system.api.openGmToolkit()`.
- **The sheet** (`module/sheets/GmToolkitSheet.js`). It has a Stonetop-style banner: the name, and
  at the far end the Threat Level's button, then grey glyphs with no button chrome. The book opens the world's copy of the rulebook.
  With no copy it is dimmed and opens the Rulebook PDF setup instead. The bullhorn beside it asks the
  agents whose players are logged in for a roll (see Roll requests). The pages hang off the shared
  tab rail: Agents, Conflicts, Action dice, Mission, Intel files (see Briefings), Campaign and Settings (M201, M202).
  Each part signs what it shows (`RedrawIfChanged`), and a change redraws the banner and the page in
  sight only if that differs. A page out of sight is marked, and catches up when the GC turns to it.
- **The Threat Level** (the banner, `module/sheets/toolkit-threat.js`, `module/actions/threat-adjust.js`).
  The button shows the mission's level and the step taken, in the bad colour when a macro has fixed it.
  It drops a panel (`.spycraft-drop-panel`, `module/apps/drop-panel.js`) with the team's default and
  Table 7.5's five steps. The panel is the browser's own popover, in the top layer, so it shuts before
  a step's dialog opens. A redraw of the banner reopens it (`DropPanelsMixin`). Its placement under or
  over its button, and Escape and resizing shutting it, are `module/apps/anchored-popover.js`, which the
  combo field's list shares.
- **The Action dice page** (`module/sheets/toolkit-dice.js`, `templates/actor/gm-toolkit/dice.hbs`).
  Every place action dice are kept, and what each holds now. The GC's pool is the `gcActionDice`
  setting. Each agent's pool is `system.actionDice.value`, with its `fleeting` part that goes at a
  fight's or scene's end, and the dice of other sizes held apart are in `extra`. Goal dice are on
  `system.organization.goalDice` for agents and NPCs, and an NPC's count toward the GC's total.
  Dramatic Conflict sides keep their own `reserve`, such as a manhunt's Chase dice. A row also notes
  a personal lieutenant's ceiling and any animal partner that spends the agent's dice. The page
  stores nothing. After any actor change, `gcActionDice` hook or `CONFLICT_HOOK`, it is redrawn
  only if its context has changed. Over the table sit the GC's controls (M202; the Action Dice window
  before): the pool's steppers, a die rolled at the size chosen (kept through redraws in the sheet's
  `#gcDie`), Hint and Start session. Each agent's row has steppers on the pool, what a session starts
  them with, the away mark for a player not logged in, and the award and exemplary-act buttons
  (`DICE_ACTIONS`). The die size has no name, so the sheet's form never sends it (`data-gc-die`).
- **The Mission page** (`module/sheets/toolkit-mission.js`, `templates/actor/gm-toolkit/mission.hbs`, M202).
  The mission's tools beside the scene's, as the Action Dice window had them: the Caliber raised or
  lowered, New and End mission, the ledger, the Intel Phase window (which starts and ends the phase), the campaign qualities in
  play, the Dramatic scene tick and the scene tools (`MISSION_TOOLS`, `MISSION_ACTIONS`). The ticks have
  no name (`data-mission-toggle`, handled in the sheet's `_onChangeForm`). It's redrawn on the
  `gcActionDice` hook (the Caliber and a dramatic scene are among its settings), `MISSION_HOOK` and
  `CAMPAIGN_HOOK`. The Threat Level's field went with the window: the banner sets it.
- **The Agents page** (`module/sheets/toolkit-agents.js`). A card for each agent in
  the world: the portrait and name, a line of Career Level and Subplots completed, the six attributes
  as conditions leave them (one a condition changes is marked), the weapons in the Primary and
  Secondary Weapon boxes (`weaponSlots` in `module/actions/attack.js`, shared with the agent sheet)
  and the armor worn. Under Routine the page says titles give nothing (p410). It redraws as agents,
  their items and effects, or the season change. Each card's bullhorn asks just that agent for a roll.
- **The Conflicts page** (`module/sheets/toolkit-conflicts.js`, M166). Create Dramatic Conflict opens a modal window of the types
  as bordered cards (`module/apps/conflict-picker.js`, `templates/dialogs/conflict-types.hbs`), in `CONFLICT_KEYS`' order: the
  book's picture from the GC's import, cropped to the card's 3:4 frame by `CONFLICT_CROPS` (`module/rules/book-art.js`; a crop
  fits only a picture of the size it was made on, and any other fills the frame), or the type's icon. A card opens the New
  Conflict dialog on its type (`ConflictTracker.startNew({ type })`, M161's `askNewConflict`), and the tracker on the conflict it
  starts. The active conflicts follow,
  a group's pairs one row each, as `conflictList()` orders them: the name, the type, "Predator vs Prey" read through
  `sideOf`, the Lead and the round. A row opens the tracker on its conflict, and the heading's knight opens the tracker
  as it was. The page stores nothing, and a pick or a prompt
  doesn't redraw it. The book's diagrams are under them (see the importer). The tracker's Open Game Control opens here.
- **The Campaign page** (`module/sheets/toolkit-campaign.js`, `module/actions/campaign-setup.js`). The agents'
  Organization and the campaign's name, which new agents take (`agentSetupUpdate`), are the `campaignSetup` setting; the
  fields have no `name`, so the sheet's form sends nothing, and `_onChangeForm` writes them (`setCampaignName`). The
  starting level and initiative rules are the Settings page's rows (`data-setting`). Then the season's qualities, with a
  button to `CampaignQualitiesApp`. It's shown once, to the active GC on a world's first load (`offerCampaignSetup`, the
  setting's `done`). The `setupMenu` entry in Foundry's settings window is `CampaignPageMenu`, which draws nothing and
  opens this page.
- **Crossroads Titles** (`module/apps/CrossroadsApp.js`). Each card's Title button names the title
  held and what it gives. A badge marks a title held but not earned, or the next one in reach, and the
  tooltip says which. The button opens a window per agent that explains Crossroads Subplots and lists
  every title (Table 1.16, p55–56): its Career Level, Subplots completed and lower title, each ticked
  or crossed for the agent; its Threat Level rise; and what it gives. The GC picks one and awards it,
  which writes the agent's `system.crossroads`. Finishing the Subplot is the GC's call, so a title
  not yet earned can still be awarded, and it is flagged.
- **The macro** (`module/actions/toolkit-macro.js`, `module/rules/hotbar.js`). The world is given a
  Game Control macro once, and each GC gets it in hotbar slot 1 once. A macro already in slot 1 moves
  to the first empty slot, skipping slot 0, which is kept for Import Book. It runs after Import Book's
  own ready step, since each writes the whole hotbar. A Request a Roll macro follows the same way into
  slot 2 (its own seeded setting and user flag), so existing worlds get it once too.
- **The Settings page** (`module/rules/settings-tab.js` pure, `module/sheets/settings-tab.js`). It
  shows the rows Foundry's settings window would, read from each setting's registration (choice,
  tick box or bounded number). It stores nothing of its own, and writes only the settings its
  groups list. It also offers the campaign, rulebook and importer menus, and "All settings".
  Each group is in sections, each under a small subheading (a group of one section has none). A
  section's entry can be drawn `under` another setting of its section, indented as part of it, and
  dimmed (`is-idle`) while that setting holds one of its `offWhen` values: Off-turn moves are free
  under the movement dial (idle at off), and the Automated Animations reset under Animate Weapons On.
  Modern Sheet Look was under Agent Sheet, idle on Classic, until it themed the NPC file too (M203). A search keeps a shown entry's parent
  shown. The map group's names drop their "Map reading:" there (`trimLabels`); Foundry's window keeps it.
- **The rulebook** (`module/rulebook/`, `module/rules/rulebook.js`). The `rulebookPdf` world setting
  holds a Data path. `RulebookSetup` copies a local PDF to
  `Data/spycraft-v2-pwd-book/spycraft-2.0-rulebook.pdf`, or picks one already on the server. The
  importer keeps the same copy, but only when the world has no book or reads that copy already; a
  file the GC picked is theirs to replace. Each copy is saved with a `?v=` version, so the setting
  changes even though the name doesn't, and browsers don't serve the old file from cache.
  `BookReader` is an iframe onto Foundry's bundled `scripts/pdfjs/web/viewer.html`, so the outline,
  search and links are the viewer's own. The book's "(see page 415)" cross-references, and every page
  number in its index (PDF pages 472–477, second printing only), become links in pdf.js's text layer
  as each page draws (`module/rulebook/cross-references.js`, matched by `crossReferences` and
  `indexReferences`), and turn to the printed page + 2. It never re-renders, and it reopens after a
  reload. An open reader follows the setting on every GC's screen (`followRulebook`): it reloads on
  a new file and closes when the book is forgotten.
