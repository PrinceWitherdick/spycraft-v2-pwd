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
| Actions | `module/actions/` (to come) | Glue between rules and Foundry: dialogs, rolls, updates, chat cards. |
| Chat | `module/chat/` (to come) | Chat card rendering and button handlers. |

The system id appears in `module/system-id.js` only. ESLint rejects it anywhere else.

## Documents

**Actors:**
- `agent`: a player character.
- `npc`: a Game Control character. Standard or special, graded I–X by Threat Level.
- `vehicle`: a vehicle, which a driver can be linked to.
- Later, perhaps `organization` (five Power Ratings, for Infiltration and Faction gear limits) and a
  GC mission ledger.

**Items:**
- `class`: base, expert or master. Its levels live on the item. An agent can own several, and
  Career Level is the sum.
- `talent` and `specialty`: the two halves of an origin, each carrying its grants as data.
- `feat`: with its tree, place in the chain, and prerequisites as structured data.
- `weapon`, `armor`, `gear`: gear keeps the category code (E/G/R/S/T/V/W) and Caliber.
- Likely later: `upgrade`, `gadget-mechanism`, `subplot`, `interest`, `contact`.

**Skills are not items.** The 30 skills are fixed (see `module/config.js`), so ranks, focuses and
fortes live on the agent as `system.skills.<key>`. The **~100 checks** are a data table in
`module/rules/`, keyed by skill. Each check carries its key attribute, type, time, take-10/20
flags, error range, tags, cooperation and retry. The roll dialog chooses a check, not a skill.

## Derived stats (M1)

`AgentModel.prepareDerivedData` does the following:
1. Reads its class items and totals BAB, saves, Defense, Initiative, Wealth and gear picks per
   level.
2. Applies attribute modifiers and origin grants. Many grants scale at Career Level breakpoints
   (4/8/12/16/20 or 5/10/15/20).
3. Computes vitality max, wounds max, action dice (`actionDice`), max ranks and result caps.

Legacy abilities add their numerals across classes. Only the first base class's and first expert
class's core abilities apply.

## Rolls and the critical workflow (M2)

- **The check roll** is a custom `Roll` subclass: d20 + modifiers. The modifiers go through a
  stacking engine in `module/rules/`: best-of per named type, only one discretionary modifier, and
  unnamed modifiers stacking. The result is capped by the result cap.
- **The chat card** shows the natural roll, total, cap, threat and error. It then offers buttons:
  - **Boost** (the roller's owner). Spends action dice, which explode, and adds them. Allowed until
    the outcome is settled or an error has been activated.
  - **Activate threat** (the roller's owner). Spends dice to make a critical.
  - **Activate error** (the GM, or the opposing player). Spends dice to make a critical failure.
- **The action-die pool** lives on the agent: current dice and die size. The GC's pool is a world
  setting shown in a small GM panel.
- **Secret and passive checks** roll as GM-only (blind) messages. They can't be boosted and get no
  synergy.

The card state (dice spent, crit activated) lives in message flags, so all clients see the same
buttons. Any updates that need GM permission go through the system socket (`"socket": true` in
`system.json`).

## Combat (M5)

- **Fluid Initiative.** Override `Combat` / `Combatant` so each combatant's count changes after
  every action. Apply the ±10 per round limit, the forced Press at 50 or more, and the reset to
  reeling at 0 or less. Offer a world setting for the static variant.
- **Two damage models:**
  - Agents and special NPCs: vitality, then wounds, with Table of Ouch hooks.
  - Standard NPCs and objects: a Damage save against 10 + ½ the damage taken this scene. The scene
    total is stored on the actor and reset by a GM control.
- **Conditions** become `CONFIG.statusEffects` entries, and Active Effects carry their numbers.
- **Damage types, DR and resistance** are applied by a pure `applyDamage()` in `module/rules/`.

## Dramatic Conflicts (M7)

This is a GM-owned app (ApplicationV2) that holds the tracker state described in
`docs/rules/dramatic-conflicts.md`.
- **Secret picks:** each side's Strategy is sent to the GM through the socket and revealed when both
  sides have chosen.
- **Strategy data** comes from the strategy cards, stored as data only, not the card design.

## Campaign qualities (M8)

These are world settings that override the constants in `module/rules/`, such as critical injury
thresholds and CQB range. Rules functions take an optional `options` argument with those overrides,
rather than reading settings themselves, so they stay pure and testable.

## Compendium data (M3, M4)

- Sources are JSON files in `packs/src/<pack>/`, built by `npm run pack`. The first pack added to
  `system.json` should also add `npm run pack` to CI.
- **Every entry sets `system.source`**, e.g. "Spycraft 2.0 Rulebook p174". This meets OGL §8.
- **Descriptions are short and functional, and in our own words.** Flavor text comes only from the
  importer.

## The in-app importer (M8, optional)

This follows Mythic Bastionland, which reads the user's own PDF in the browser with Foundry's
bundled pdf.js:
- `mythic-bastionland-pwd/module/book-art/pdf.js` loads pdf.js;
- `module/rulebook/store.js` keeps a copy outside `systems/`;
- `module/rules/book-art.js` holds the page map, with pure parsers.

For Spycraft, the importer would:
- add the book's full descriptions and flavor text to compendium entries (keyed by page and name);
- optionally extract art;
- check the page count (502) and a few landmark pages before parsing.

Nothing it produces is committed.
