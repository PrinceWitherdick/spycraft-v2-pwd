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
| Documents | `module/documents/` | Document subclasses where a data model isn't enough: the Combat and Combatant for fluid Initiative. |

The system id appears in `module/system-id.js` only. ESLint rejects it anywhere else.

## Documents

**Actors:**
- `agent`: a player character.
- `npc`: a Game Control character: a standard NPC, special NPC or animal, built from grades I–X
  read at the Threat Level, with qualities and an XP reward (M6).
- `vehicle`: a vehicle on the map, with the vehicle item's columns, a driver (an actor dropped on
  its sheet), whether it's moving, and the Damage saves it has failed (M5).
- `organization`: a Faction, the Agency or any other organization, with its five Power Ratings and
  what they unfold into. Agents and NPCs name the one they belong to (M9). The GC's mission ledger is
  a world setting, not a document (M8).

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
- skill ranks, a misc modifier, focuses as a string set, and fortes as `{focus, detail}` pairs:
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
through the `spycraft-v2-pwd.changeCheck` user query (`CONFIG.queries`), rather than a raw socket.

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
- **Request checks** and **Gear checks** roll from the Gear tab or the Agent tab's check rows (`module/actions/gear.js`). They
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
  Autofire hits, Table 5.4's critical misses and what a critical hit does to each kind of target.
- `npc.js`: an NPC's numbers from its grades and qualities (see "NPCs (M6)" below).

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
- Only a combatant's owner (or the GM) records their modifiers. Changes to other people's
  combatants happen where the change is made: the GM applying damage, or the GM recording a
  player's change to a card.
- Cards earn modifiers as they change: an attack's own (Kick, Called Shot, untrained once per
  weapon, slow and massive weapons), +10 for a Triumph, −2 per die on a critical miss, −2 or −5 for
  a failed save. The client that changes the card rewrites that card's entries, so a boost that
  turns a failure around takes its −2 away.
- Damage adds the wound modifiers; the Fluid Initiative window (a bolt on the tracker) records Aim,
  Brace, terrain and the rest, and does Press, Delay, Ready and Regroup.
- Press and Delay work on the combatant's own turn and move the count at once. The update names
  the turn to keep, so the tracker hands the turn to whoever now stands there instead of following
  the combatant down the order and skipping those in between. A Ready trigger at a lower count
  waits for the end of the round, since the character has already had their turn.
- At the end of a round the GM's client applies the modifiers, held to ±10, before the next round
  starts, so it begins in the new order. A count at 0 or less reels (the statuses go on as the new
  round starts, after the old round's last turn has ended); 50 or more must Press, which the
  owner is told when their turn comes. Dying characters roll to stabilize and bleeding ones take
  their damage. The GM gets a summary card. Turn events Foundry fires for turns it passes over when
  the order changes are ignored.
- Initiative checks are check cards with no threat or error, boostable in their own round only.
  Ties go to the higher Initiative bonus, then a hidden d20.
- Everyone starts a fight flat-footed. Flat-footed and the one-round stances end as a combatant's
  turn starts; reeling ends with their next turn, which they lose, so they stay flat-footed until
  the turn after.
- Fluid Initiative is recorded only in a combat that has started, looked up among the active and
  started combats rather than the one a client's tracker happens to show.
- The static variant is a world setting. It keeps only Regroup and "other" modifiers and holds
  counts between 1 and 20 + the bonus.

**Attacks** (`module/actions/attack.js`): the agent's Agent tab and the NPC's Combat tab roll with a weapon or unarmed against the
user's target. Only the actor's owners may attack with it; the sheets grey the buttons out for
anyone else. The dialog asks for the action, a trick (Burst, Called Shot, Cheap Shot, Bounce),
cover, distance and the options Table 5.15 and Chapter 4 give. The card is a check card with an
`attack` part: the target's Defense plus cover is its DC, it has no cap, and it shows hits, cover
hits and the critical miss effects the dice allow. Standard NPCs can't activate threats unless
treacherous. A hit offers "Roll damage". The actions:
- Standard Attack, Autofire, Kick and Pummel.
- **Strafe** (p362–363) takes every targeted token. The dialog sets each one's square along the
  chain, nearest first, and the squares strafed; one check meets each target's Defense + 2 per
  square, with recoil doubled. The card lists a hit or miss per target, and damage rolls once per
  target hit. A critical lands on the one the attacker picks.
- **Cover Fire** (p358) fires 5 shots, within half the weapon's maximum range, and posts the
  target's Will save against 10 + the attacker's ranged attack bonus. The GM applies a failure from
  the save's card: the target is `suppressed` (−4 with attacks and skills) for a round, and failing
  by 5 or more says the attacker may make a final attack.
- **Suppressive Fire** (p363) fires 5 shots into a square and says so in the chat log.
- **Final attack**, after Cover Fire (1 action die) or through Suppressive Fire (−4, and the
  target is suppressed for a round, by way of the GM when the attacker doesn't own it). It uses 1
  shot and gets nothing from Aim.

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
- what can't be applied (incendiary criticals, beehive cones, cluster bomblets, contagions, smoke,
  illumination's light, a non-lethal error made lethal, shot's splash) shows on the card as a reminder.

**Damage** (`module/actions/damage.js`, `module/chat/damage-card.js`): the damage card holds one
total per hit, with a one-die boost each for lethal damage, and applies to the target or to
selected tokens. Applying builds a plan with `rules/hits.js` and applies it in one actor update,
then adds its statuses, posts one report with every roll, and rolls its saves:
- agents and special NPCs lose vitality, or wounds on a critical, and build stress and subdual. A
  critical injury the hit brings goes into the same update and report. The saves that follow (a
  big hit's Table of Ouch save, the stress and subdual thresholds, takedown, bleed, bang and flash)
  are rolled as check cards the player may boost; the GM applies a failed save's result from the
  card, and a severe injury's −9 wounds bring dying with them;
- standard NPCs make their Damage save on the spot against the scene's damage, with tough and
  critical dice, and every other save the hit calls for too (bang and flash, takedown, bleed);
- vehicles make an item's Damage save; failures break them and then destroy them by Size.

**The GC's panel** adds End scene (standard NPCs lose their damage, scene-long injuries heal) and
Deal damage (a hand-rolled damage card for falls, fires and blasts).

**Readings of the book to know about:**
- A hit that takes vitality below 0 doesn't carry the rest over into wounds. The book says damage
  goes to wounds only once vitality is gone (p333).
- A Called Shot ignores "damage reduction provided by armor and other gear" (p357). An NPC's
  damage reduction quality is its own toughness (p449), so it still counts.
- A standard NPC stunned or blinded by bang or flash takes the 1d4 stress as a Damage save against
  stress, since stress and subdual build its scene damage like anything else (p334).
- Table 5.2 says electrical damage costs its whole amount in Initiative; the damage type's
  description says half, on a failed save (p337). The description wins, as elsewhere.
- Delay moves the count outside the ±10 limit, as the book's own example does (p358).

**Known simplifications:**
- Blast areas, deviation, gas, fire spread, acid's persistence, contagions, grapples, stand offs
  and hang time are played by hand. Damage cards apply half for a successful Reflex save against a
  blast.
- A Strafe uses one distance and one cover for the whole chain. Which opponents move through
  suppressive fire is the GM's call; each final attack is made from the dialog.
- Armor-piercing incendiary bullets are read as armor-piercing too, since they carry an
  armor-piercing tip (p322).
- A gatling's Autofire is held to 25 shots a volley. The book's limits (6 shots at least, a third
  of the shots left in volleys) never bind, since 25 a volley is always the tighter one.
- Bleeding's 1d4 lethal after attacking or moving, and cold and heat's attribute damage, are left
  to the GM; the round summary says so.
- A standard NPC's stress and subdual feed its Damage save rather than thresholds of their own.
- Vehicle critical hits name the Table 4.72 rolls to make; the table isn't encoded.
- The Soldier's *accurate* still uses the dialog's "doubled action dice" box rather than class data.

## NPCs (M6)

**Rules** (pure, in `module/rules/`):
- `npc-tables.js`: Table 7.11 (each graded statistic, and special NPCs' vitality/wounds, by grade
  I–X and Threat Level 1–20), Table 7.13 (the skilled quality's bonuses), numerals, and the Tier
  and commander shifts to the Threat Level.
- `npc-qualities.js`: the 70-odd qualities with their XP, rank, limits, choice and who may take
  them (`only`); `qualityEffects` (Size, Speed, DR, resistances, achilles heel, tough, treacherous,
  prodigy, construct, villain rank and GC die, Morale and Resist bonuses, fear DCs); and Table 7.12's
  natural attacks.
- `npc.js`: `deriveNpc` and `npcXp`, starting equipment and its XP, the animal rules, and the
  warnings for broken limits.
- `stat-block.js`: reads a stat block written the book's way into the stored fields, and writes one
  back out.

**What an NPC stores** (`module/data-models/npc.js`): its type (`category`), whether it's a group,
a fixed Threat Level (0 follows the mission's), Tier, whether this token is the squad's commander,
the eight grades (Wealth may be 0, "None"), attribute scores, quality entries `{key, rank,
choice}`, skilled entries `{skill, grade, focus}`, equipment counts per Caliber, the GC's XP
adjustment (±10, p457), and damage taken. Feats, a Talent and a Specialty are owned items; each
counts as its quality, and origin grants apply as for agents (Talent attributes, insight bonuses,
Speed, wounds and vitality).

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
below 0. A special NPC counts ×4 toward the mission. The sheet's Stat block tab shows the parts.

**The sheet** (`module/sheets/NpcSheet.js`) has Combat, Skills, Stat block and Notes tabs. The
Stat block tab edits everything above, lists what each quality does, makes a weapon from a natural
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
- Damage: achilles heel doubles damage of its type after DR; constructs ignore stress, subdual,
  contagions, sneak attacks and the conditions they never gain; animals take double stress from
  fire.

**Sample NPCs.** The `npcs` pack holds the 51 sample NPCs (p455–457), parsed by `npm run parse`
with the same stat block reader, with their feats and origins copied from the item packs. Their
names are generic; their statistics are Open Game Content. Where the book's printed XP differs
from the formula, the difference (up to ±10) is their GC's adjustment.

**Readings of the book to know about:**
- Two Table 7.11 cells are misprinted and corrected: grade I vitality at TL 12 (26 for 36) and
  grade V wounds at TL 9 (10 for 19).
- The samples treat a standard NPC type as a group, starting with a vehicle; so does the sheet.
- Qualities with a limit in "grades" take one rank per +4 (fearless, meek, strong-minded).
- A few samples break their own rules (the Ninja's and Observer's skill counts, a commander
  without the minion quality). The sheet flags them.
- Four sample feats (Garrote Style, Knife Style, Sword Style, Heave) aren't in the second
  printing's feat chapter, so those NPCs are without them.

**Known simplifications:**
- Qualities that the sheet can't apply (captivating, fearsome, horrific, swarm, the trained animal
  commands and so on) are listed with a reminder on the Combat tab. Fear save DCs are shown.
- A construct's Damage save doesn't switch to the item rules.
- An animal's trained Morale error range and rider's cap bonus, and double stress from bang and
  flash, aren't applied.
- Clumsy's error range after moving, promoted standard NPCs, "full" special NPCs and Reputation
  costs are left to the GC.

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
  the checks to make).

**What a conflict stores.** Conflicts are plain objects in the `conflicts` world setting, by id,
and only the active GM writes them. A conflict has two sides, `a` and `b`, and `predator` names the
hunting side, so a Swap changes one key. Each side holds its characters (UUIDs), who rolls (or a
flat bonus for a GC side, such as an infiltrated organization's Security), and what its Strategies'
requirements read: vehicle ratings, computer and software Power Ratings, cover identities and
organization Ratings. These are read from its characters and gear when the conflict starts, and the
GM can edit them. `setup` holds the type's own state (Room and Smash, approach, access, back doors,
silhouettes, the interrogation choices, publicity and the manhunt rows). The round keeps its step,
the picks and revealed Strategies, the resolution, and the checks an Advantage called for.

**A round** (`module/actions/conflict.js`):
1. *Choose.* A side's players (or the GM) pick from its Strategies. Those whose requirements fail
   are disabled, and those that can't be checked are marked. The pick goes to the active GM through
   the `conflict` user query and is kept in the GM's **client** setting. The world state only
   records that the side has picked, so no player can read the other side's pick early.
2. *Reveal* (GM). Both picks become visible and a card posts them. Where the Predator's Strategy
   sets the round's length, it's worked out here, and a manhunt's publicity changes.
3. *Roll.* Each side's roller rolls the ordinary check dialog. It's preset with the side's skill, or
   its Strategy's or a Twist's, and carries the round's modifier (Strategy plus situation) and
   error range. The card is linked to the conflict (`check.conflict`), and every client reads the
   result from it, so boosts and activated criticals count. A GC side rolls a flat d20 + bonus.
4. *Resolve* (GM). The GM finds the winner, the margin and the Advantage count, applies the critical
   shifts, and updates Smash. Ties go to the bonus, then a roll-off.
5. *Advantages.* The winner's players choose them, up to the count, with repeats. They're applied,
   stress is rolled for the losing side's characters, and bonus dice are handed out. Crises, Traces,
   Probes, Conspiracies and Profiles become checks, rolled from the tracker as linked cards, skipped
   for Lead, or set by the GM. The GM then settles them.
6. *Outside actions*, then the next round: time passes, Elude and Twists run down, a manhunt's daily
   rows clear, and a Pause skips rounds.

The Lead, a Victory, a Halt, a decisive check, a manhunt's publicity limit or a concession ends the
conflict, and a card gives the ending in our own words.

**Readings of the book to know about:**
- A class ability's Strategy offers "any Advantage but Victory". It's read as any that a Strategy
  open to the winner's role offers, since some only make sense for one role (Raid, Relocate).
- Shred always hits the loser's cover identities (the manhunt text names the Prey even when the
  Prey wins with Disgrace).
- A back door is recorded at the Lead after the round's shifts.
- A Crisis where both sides fail carries on (chases excepted, where both crash and nobody wins).
- A defender whose Trace finds the invader always takes the win the rules allow.
- A flat side's natural 20 and 1 count as its critical success and failure.
- Starting Leads the rules give are held to 1–9 so a conflict can begin, except that a Prey too
  strong to brainwash is flagged.

**Known simplifications:**
- One character rolls for each side. Cooperative sides (p365) can use the dialog's synergy (Tactics
  counts), and helpers are left to the GM. A chase "chain" or a manhunt with several hunters is a
  conflict per pair.
- The conflict's own skill tags aren't applied to its checks.
- Changes to cover identities, dispositions, memories, files, Sites and organizations stay on the
  tracker and its cards. The GM updates the items and notes.
- Room shifts, Smash won from threats, Impact's collision damage and a Favor's Lead cost are set by
  hand in the tracker.
- A chase run alongside combat isn't tied to the combat tracker's Initiative Counts.
- Revelation's and the manhunt Chase's bonus dice go into the pool with no spending limits.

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
  2-grades-a-mission limit, loyalty and combat rolls, Priority, and Table 7.15's snitch knowledge.
- `book-text.js`: the importer's reader (see below).

**Where the campaign lives.** `module/actions/campaign.js` puts together the season's qualities
(the `campaign` world setting, edited in `CampaignQualitiesApp` from the settings menu) and the
mission's (the ledger's `qualities`, scripted for XP or added in play for GC dice, p400). The result
is cached and worked out again when either setting changes. If the set in play changes, every
actor, including unlinked tokens, is derived again.

**What applies itself:**
- *Agents* (`deriveAgent`'s `campaign`): Table 1.3's attribute, feat, Interest and proficiency
  pace; XP per level; the point-buy budget and small screen's cap of 18; session dice and die size;
  how dice explode (bleak, spirited); fragile vitality; big budget's Wealth; jack-of-all-trades'
  class skills; soap's Subplots; and a warning when the agent's allegiance goes against Faction or
  Freelance. Big budget and shoe string move the Caliber the agent's picks are judged at.
- *Checks* (`campaignCheck`, `assembleCheck`'s `campaign` choice, `resolveCheck`'s `triumphAt`,
  `canTake`'s `noTake10`, `campaignDc`): the Triumph threshold, omni-competent's no caps, active
  checks and halved penalties, comedy of errors' error range on the lowest attribute and its 2-die
  limit on activating a skill check's error (the card's `errorLimit`), Medicine's error range,
  tense's ban on taking 10, and the DC shift on the DC typed into the dialog.
- *Attacks and damage*: subtle's −1 and violent's threat range, gunmen's range increments,
  bulletproof and gritty's critical cost against player and special characters and their
  massive-damage thresholds (`HitTarget.massiveDamage`), and mellow and tense's stress
  (`HitTarget.stressScale`).

**The ledger** (`module/apps/MissionLedger.js`, `module/actions/mission.js`) is a GM window,
opened from the GC panel or the Token tools. It follows the book's five steps: NPCs dragged in
(each type once, at its mission XP, which a special NPC quadruples), objectives, complications and
the bundle. It shows the base XP by part and by scene, and each agent's share. Exposure charges an
agent's Reputation or Net Worth at once and is noted in the ledger. **Award** pays out: XP,
Reputation or Net Worth (scaled by historical money), awarded dice back to 0, and the count of
missions targeted for liquidation. It posts a card, adds the mission to the `missionLog` setting
and clears the ledger. **New Mission** on the GC panel starts every NPC's disposition limit afresh
and rolls Marked for Death for agents targeted for liquidation.

**Disposition** is stored on each NPC (`system.dispositions`: agent id, grade, and the grade the
mission started at) and edited on its Disposition tab. `setDisposition` holds a change to 2 grades
from the mission's start unless the GM holds Shift. When an agent rolls a check with an NPC
targeted, the dialog offers the NPC's disposition. If the check is an Intimacy or Fondness one, its
modifier (plus diplomatic's +1) goes on the card as "Disposition", with the threat or error range
change. Villains (henchmen and masterminds) have none.

**Readings of the book to know about:**
- "1 per 3 career levels" keeps each progression's first level: feats at 1 and then every 2 or 4,
  Interests at 2, proficiencies at 3. Attribute points come at multiples of the new spacing.
- Fragile's "2, 3 or 4 vitality a level" replaces the roll and the Con modifier.
- Subplot XP is 25 or 100 × the mission's Threat Level, added after the multiplier. A Level 0
  character's multiplier is taken as 1.
- The ledger counts Subplots from the agent's Dossier (`subplotCounts`): named, open ones are
  active, and completed ones not yet paid were completed this mission. Award marks them paid. A
  number the GC types in the ledger stands instead, for a Subplot that wasn't in play.
- Table 7.7 prints −3/−$100,000 for a failed grade III critical objective; it's read as
  −$150,000, the $50,000-a-point pattern of every other row.
- Critical objectives don't withhold the Caliber reward; failing one is charged as exposure.
- Scene caps count only what's placed in a scene (NPCs, objectives, security, the time limit).
  Mission-wide complications count toward the total's check against 750 a scene.
- Qualities that pull one number opposite ways (bleak and spirited, mellow and tense, and so on)
  can't both be in play, as Faction and Freelance can't.

**Known simplifications:**
- Reminders only: black and white, blockbuster, bloodbath, bottomless clip, catch phrase, the
  feat-tree qualities, feat purchase, gladiators, historical items, hybrid, modular, paranoid,
  revolving door, routine, speed-frame and thriller, wire fu, cakewalk's Intel-Phase picks, and
  corrupt's bribes. Partly applied qualities leave these to the table: gunmen's 60 ft. CQB range
  (the system has no CQB band), comedy of errors' 4× time to take 10 (check times aren't
  tracked), and fast growth's 2 levels between missions. Big budget's extra item past Caliber V
  and shoe string's lost picks below I aren't applied either.
- A DC the GC sets on a card after the roll is taken as final; only the dialog's DC moves.
- The ledger doesn't split XP among antagonists and objectives (p442's first option); it pays out
  the whole reward at the end.
- PCs' and villains' own "disposition" bonuses (p460), contacts' consultants and specialists, and
  Triumphs' disposition shifts are left to the table.

## Organizations (M9)

**Rules** (pure, in `module/rules/organizations.js`): the five Ratings (p391), Tables 6.18–6.22,
Table 2.39 and the market value (p152). `deriveOrganization` totals the Ratings, finds the Table
6.22 pool, counts the Image and Tools spent and the goal dice, and warns when the choices outrun the
Ratings. `imageCheck`, `memberPicks`, `toolLimit`, `turningPointBonus`, `requestSites`,
`expansionCheck` and `spinOff` are what the rest of the system calls.

**The `organization` actor** stores the Ratings, the goals with their means, the turning points
(a Triumphant one names its check), each Image facet's awareness level, the Sites (with a name and
an operational box), each category's Tools Caliber, the parent organization, and whether this
session's goal dice have gone. Only the first goals, turning points and Sites up to each Rating
count; the model derives them as `system.active`. Its sheet has Power (Ratings, goals, history),
Assets (Image, Sites, Tools) and Members tabs. The GM grants goal dice, anyone with an agent rolls
the Economy check, and the GM spins off a subsidiary from its header.

**Membership.** An agent or NPC names its organization in `system.organization` (`id`, `leader`),
so it belongs to one at a time (p396). It's set by dropping the character on the organization's
sheet or from the membership panel on the agent's Dossier tab and the NPC's Build tab. That panel
shows what the organization gives it. `module/actions/membership.js` looks organizations up.
Members are derived again when their organization changes, and once the world is ready, since an
agent can be prepared before its organization is loaded.

**What applies itself:**
- *Tools* (p221, p396): a Faction agent's mission gear above its category's Tools is marked like gear
  above the mission's Caliber, with a warning, and a Request check can't ask for it.
- *Sites* (p396): the Request dialog offers the organization's operational Sites. One that handles
  the category adds +4 and halves the delivery time, rounded up, after any other divisor.
- *Turning points* (p392): a member's boost on a check one supports adds +2 to each die.
- *Goals* (p391): once a session the GM grants one agent member (or the GC's pool, for NPCs) 2
  action dice per goal, with a card listing what they may be spent on. Starting a session clears
  the flag.
- *Image* (p394): the Investigation dialog asks whether a Canvass Area or Research check is aimed at
  an organization, and at which facet. Table 6.20's DC modifier goes on the DC typed in, and its
  error range change on the check. The sheets show each leader's and member's bonus cover identity
  and legal immunity Power Ratings.
- *Dramatic Conflicts*: a side takes its Ratings from an organization dragged onto it, or else from
  its roller's organization. The Strategy requirements and the infiltration's Security read them.
- *Economy checks* (p152): the dialog sets Table 2.39's DC, check modifier (the "Organization"
  modifier on the card) and error range from the market value and the extra investment.

**Readings of the book to know about:**
- Table 6.19 prints Enemies as "Networking/Slander"; Slander is a Manipulate check (p140).
- Table 6.20 splits each bonus pick as "leaders/members". The Leaders facet's level sets the leaders'
  Power Rating and the Members facet's the members'.
- Table 2.39's market-value brackets skip $260,000 and $760,000, which 13 and 38 Ratings reach. A
  value past a bracket's top uses the next one.
- Only Faction agents are held to the Tools, as p221 says. A Freelancer who belongs to an
  organization isn't.

**Known simplifications:**
- Goal dice go into the member's ordinary pool; spending them only on the goals' events and checks
  is left to the table.
- The Economy check's outcome isn't applied: the GC raises (or lowers) a Rating on the sheet and
  handles the money.
- The bonus cover identity and legal immunity are shown, not created as items.
- Once distributed, the book fixes Tools for good (p396); the sheet lets the GC change them.
- Canvass Area checks aimed at a facet get the Image's DC only if the dialog has a DC. Otherwise
  the roller is told to add it.

## Compendium data (M3, M4, M6)

- Sources are JSON files in `packs/src/<pack>/`, built by `npm run pack` (CI runs it too). Four packs
  sit in a "Characters" compendium folder:
  - `classes`, foldered by tier;
  - `talents`;
  - `specialties`;
  - `feats`, foldered by tree.

  The gear packs sit in a "Gear" folder, and `npcs` (Actors, foldered by type, GM only) in a "Game
  Control" folder. An NPC's feats and origins are embedded items with their own ids.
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

This follows Mythic Bastionland (`mythic-bastionland-pwd/module/book-art/pdf.js`): the GM picks
their own PDF, and it's read in their browser with Foundry's bundled pdf.js. It's never uploaded.
- `module/rules/book-text.js` (pure, tested with made-up pages):
  - `pageLines` turns pdf.js's text items into lines, dropping the watermark and footer. It finds
    each page's body font and size; a heading is text taller than the body, and a lead-in is a bold
    "Name:" run.
  - `findEntries` matches each compendium entry's name, or its base name before a comma
    ("Acid, corrosive" is described as "Acid"), to a heading or lead-in near the page it cites. It
    takes pages after the cited one first, since gear is described well after its table. A
    heading's text runs to the next heading as large; a lead-in's runs to the next lead-in.
- `module/importer/` checks the page count (502) and three landmark captions, then reads all the
  pages (a few seconds). It saves `{entries: {"<pack>.<id>": {page, text}}}` as
  `Data/spycraft-v2-pwd-book/book-text.json` and points the `bookText` world setting at it. It's
  outside `systems/` so an update can't touch it. Every client fetches it once.
- `SpycraftItemSheet` shows an entry's text under "From the book", found through its compendium id
  or the `compendiumSource` of a copy.

On the second printing it found every feat, class and Talent, 39 of 40 Specialties, about
three-quarters of the gear and weapons, and fewer vehicles and upgrades, which are mostly table
rows with no text of their own. NPCs are left out: their text is the stat block the sheet already
has.

Art isn't extracted. The book's pictures aren't tied to entries, so there's nothing to attach them to.

Nothing the importer produces is committed. The dialog tells the GM that Foundry serves the Data
folder.
