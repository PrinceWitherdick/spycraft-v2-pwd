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
- `vehicle`: a vehicle on the map, which a driver can be linked to. It has the same columns as the
  vehicle item, so a picked vehicle can become a token (M5).
- Later, perhaps `organization` (five Power Ratings, for Infiltration and Faction gear limits) and a
  GC mission ledger.

**Items:**
- `class`: base, expert or master. Its levels live on the item. An agent can own several, and
  Career Level is the sum.
- `talent` and `specialty`: the two halves of an origin, each carrying its grants as data.
- `feat`: with its tree, place in the chain, and prerequisites as structured data.
- Gear (M4): `weapon`, `armor`, `gear` (Electronic, Resource, Security and Tradecraft picks), `kit`,
  `mechanism` (gadget Mechanisms), `upgrade`, `ammunition` and `vehicle`. See "Gear (M4)" below.
- Likely later: `subplot`, `interest`, `contact`.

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
- skill ranks, a misc modifier, and focuses and fortes as string sets;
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
apply yet are `note` grants, which it only lists.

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

**Known simplifications:**
- A skill is a class skill if any class the agent has levels in lists it (p30). The book's stricter
  reading (p66) prices each point by the class it came from.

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
- `action-dice.js`: exploding-dice formulas, GC session dice, GC die sizes and award XP.

**Two readings of the book to know about:**
- A roll in the threat range lifts the cap before success is judged (p98).
- Action dice always go on after the cap, whether or not the roll was over it. The book only
  spells out the over-the-cap case (p91). Reading it this way means boosting never lowers a total.

**The roll** (`module/actions/check.js`):
- A dialog picks the check and attribute, focus, forte, synergy, modifiers, DC, take 10/20,
  multi-tasking and Hail Maries.
- The d20 is a plain `Roll`. Hail Mary dice are spent before it's rolled.

**The chat card** (`module/chat/check-card.js`) shows the natural roll, modifiers (with the ones
that don't stack struck through), boosts, cap, ranges and outcome. Its buttons are added per user
when the card renders:
- **Boost** (the roller's owner): spends 1 die, which explodes, and adds it. Not allowed on passive
  checks, when taking 10/20, or once an error is activated.
- **Activate threat** (the roller's owner): spends the threat's price (1, or 2 when
  multi-tasking), then any extra dice.
- **Activate error**: by the GM, from the GC's pool, or by another player spending their own
  assigned agent's dice. Only allowed before any boost (p64).
- **Set DC** (the GM).

**Secret and passive checks** post as blind messages:
- Secret checks can still be boosted blind (p91). The roller's player sees only a Boost button on
  the hidden card.
- Passive checks can't be boosted and get no synergy.

**Card state** (dice spent, crits activated) lives in the message's `check` flag, so all clients
see the same card. A user who doesn't own the message asks the active GM to record the change
through the `spycraft-v2.changeCheck` user query (`CONFIG.queries`), rather than a raw socket.

**Pools:**
- An agent's pool is `system.actionDice.value`, plus an `awarded` count for serial XP. The die size
  and the session's starting count are derived.
- The GC's pool, the mission Caliber, the Threat Level and whether the scene is dramatic are world
  settings. GMs use the Action Dice panel on the Token controls to:
  - start a session;
  - set the Threat Level (blank means the team's default, p425);
  - mark a scene dramatic;
  - record hints and Caliber rises;
  - award dice;
  - roll a GC die of any size.
- Starting a session gives each agent 1 extra die per 2 points the Threat Level is above the team's
  average Career Level (p63).
- **Dramatic GC dice** explode on a 1 as well as the maximum (p426). The system registers its own
  `xe` Die modifier for this in `module/dice.js`. Foundry's `x` only takes one target.
- **Doubled dice:** the roll dialog has a "doubled action dice" option that stores `perDie: 2` on
  the card, so each boost rolls 2 dice (p65). The one ability the book names, the Soldier's
  *accurate*, applies to attack checks, so M5 should set this from class data instead of asking.

**Group checks** (p93–94):
- **The GM's window.** The Group Check window (Token controls) posts a group card: the kind of
  check, the check itself (each opposed side may pick its own), who takes part, who leads, the DC,
  and for opposed checks an optional GC side with a flat bonus.
- **Rolling.** Participants roll from the card with the ordinary dialog, and their check cards link
  back to it (`check.group`). `module/rules/group-checks.js` decides who may roll next:
  - team: only the highest- or lowest-bonus member;
  - cooperative: the leader first, then helpers, at the helper DC;
  - directed: only the tutor, in secret.
- **Keeping it current.** The active GM's client watches linked cards and re-renders the group
  card's summary: the team roller, the helper DC and totals, the opposed ranking and roll-offs, and
  who can learn from a directed check. For a cooperative check it also writes the helpers' total to
  the leader's card (`cooperative` in the card state), where it restacks with the leader's own
  synergy.
- **Secrecy.** Results from secret or passive cards show only as "Rolled" on the group card.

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

The agent records the rest of the Intel Phase in `system.gear`:
- Reserve picks per category and Reserve Common Items;
- extra Reserve picks and Items from Caliber rises, which the Wisdom limit doesn't count;
- the category given to a team pick;
- picks traded for upgrades;
- personal and mission Common Items, by name.

**`deriveLoadout`** (`module/rules/gear.js`), called from `deriveAgent`, works out:
- mission picks against the class codes and Charisma. Spending beyond a category's class picks
  draws on the Charisma bonus when the allegiance allows that category (p221). Upgrades,
  ammunition and vehicle weapons cost upgrades, not picks (p214, p301);
- mission gear above the mission's Caliber (the team pick may be 1 higher);
- Possessions fitted into Table 4.2's picks, a lower Caliber using a higher pick when it must;
- Common Items and the Reserve against their limits;
- upgrades per category against those that came with items plus traded picks. Upgrades and
  vehicle weapons spend them;
- weight, load and worn armor. DR and resistances stack; only the worst Defense and armor check
  penalty from armor or load applies (p220); a shield's Defense bonus adds. A helmet's armor check
  penalty applies to Vision checks instead (p235). Table 4.14's helmets, shields and other
  protective gear have a `slot` and are worn like armor; its true upgrades (trauma plates,
  tailoring and so on) have none, and change the piece they're installed in (p286–288);
- the best kit of each kind;
- Mechanisms per gadget housing against Table 4.66, when the housing is an owned item with a Size.

`deriveAgent` puts armor and load into Defense, Reflex saves and Speed, and exposes
`armorCheckPenalty` and a helmet's `visionPenalty` for the roll dialog.

**Rolls:**
- The check dialog has a **Gear** choice. Left on "the agent's own", a check with a Gear tag uses
  the best owned kit of those the check names (Security's Disable takes an electronics,
  mechanics, lockpicking or demolitions kit), or assumes other gear (a computer, a weapon) is at
  hand. Without the gear, a Gear check takes −4 and a Gear Only check fails. A kit adds +1
  (Grade II) and +5 to the cap (Grade III) (p103, p215).
- Checks with the ACP tag take the armor check penalty, and checks with the Vision tag a helmet's.
  A group check's preview counts both, and the agent's own kit, when it picks a team's roller.
- **Request checks** and **Gear checks** roll from the Gear tab (`module/actions/gear.js`). They
  spend the Reserve and, for Requests, action dice; roll the delivery time from Table 4.5; and post
  a card.

**The GC's panel:**
- **New mission** sets the Caliber.
- **Raise Caliber** also gives every player's agent, logged in or not, 1 Reserve pick and 3
  Reserve Common Items (p223).
- **End mission** deletes every agent's mission-sourced items, with whatever is installed in,
  loaded into or housed in them. Possessions attached to them stay, detached. It then clears the
  agents' Intel Phase record (p224), after the GM confirms.
- Changing the Caliber re-derives every agent, since mission gear is checked against it.

**Known simplifications:**
- Split picks ("Any 2 Caliber I picks") and trading a pick down aren't tracked. Give the second
  item no source.
- Ammunition shows its cost per stockpile but isn't counted against the upgrade budget.
- Upgrades are checked per category, not per item they came with.
- A gadget housing that's a Common Item or armor has no Size on record, so its Mechanisms aren't
  counted. Kits print their Size as a word, which is read.
- Carrying capacity assumes a Medium agent.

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

- Sources are JSON files in `packs/src/<pack>/`, built by `npm run pack` (CI runs it too). Four packs
  sit in a "Characters" compendium folder:
  - `classes`, foldered by tier;
  - `talents`;
  - `specialties`;
  - `feats`, foldered by tree.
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
  The player ticks `waived` on the owned feat, and the sheet stops warning about it.
- **Expert classes:** checked without the class's own BAB and Defense, since bonuses gained inside
  a class can't qualify for it (p66). The class's own skill ranks can't be told apart and still
  count. The Virtuoso's key skill depends on a choice made inside the class, so its description
  covers that requirement instead.

**Class abilities:**
- A class item carries `abilities` (name and description) next to its table.
- A table entry such as "Fortunes of war II" or "Mental leap 1/session" finds its description
  through `abilityKey`, which ignores case, punctuation, numerals, uses, bonuses and bracketed notes.
- The Career tab lists each ability once, with the levels it came at and an expandable
  description.
- **Legacy abilities** (p31) are those with a Roman numeral. `legacyAbilities` adds the numerals
  from each class, capped at the highest numeral any of the agent's classes offers.

**Origins:**
- Talents and Specialties are grants.
- Two grant types came with M3:
  - `bonus`: an untyped bonus to an insight target, which stacks (Brainy's Knowledge bonus, for
    example);
  - `lifestyle` and `possessions`: bonuses that raise those Wealth statistics.
- Benefits the sheet can't apply are `note` grants. Their text is in our own words.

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
