# Roadmap

Each milestone should leave the system playable at its level and fully tested. Design notes for
each one are in `docs/design/architecture.md`; the rules are in `docs/rules/`.

## M0: Foundation ✅
- Private repo, v14 skeleton, tooling copied from Mythic Bastionland (lint, vitest, esbuild bundle,
  pack scripts, CI).
- Legal files and the no-leak test.
- Rules reference, and the `npm run extract` pipeline stage.
- Core tables encoded and tested: attributes, Table 1.3, result caps, Request DC.
- The in-Foundry smoke suite (`npm run smoke`), which runs every milestone's sheets, cards and
  windows in a real server. What it can't judge is checked by hand; see `docs/testing.md`.

## M1: Agent sheet (built; smoke-tested in Foundry)
- Class items with per-level tables. Derived BAB, saves, Defense, Initiative, vitality, wounds and
  Wealth.
- Talent and specialty grants applied as data.
- Skills: ranks, focuses, fortes, class/cross-class cost, max ranks, result caps.
- Character-creation helpers: point-buy validation, skill-point budget.
- Faction (Reputation) or Freelance (Net Worth), and Lifestyle / Possessions / Spending Cash.
- Checked against the record sheet (p501–502): player name, temporary scores beside the lasting
  ones, Size on Defense, weapon and armor weight, armor Special, the Vehicle and Vehicle Weapon
  boxes, campaign qualities, and Possessions on the Wealth tab. Initiative rolls from the sheet.
  Fortes are Forte boxes beside their focus, each naming the part studied.

The simplifications left for later are listed under "Derived stats (M1)" in
`docs/design/architecture.md`.

## M2: Rolls and action dice (built; smoke-tested in Foundry)
- Check roll with the modifier-stacking engine and result caps.
- Chat card with Boost, Activate threat and Activate error. Exploding action dice.
- Agent action-die pool, and the GC pool with a GC panel.
- Skill checks table (100 rows) as data. Knowledge checks.
- Cooperative, opposed, team and directed checks, from a GC's Group Check window.
- Threat Level (default or set by the GC) and its bonus dice. Dramatic-scene GC dice. Doubled
  action dice.

## M3: Character compendiums (built; smoke-tested in Foundry)
- Compendiums: 30 classes (12 base, 18 expert) with every ability described, 28 Talents and 40
  Specialties with their benefits as grants, and 314 feats in 13 trees.
- Prerequisites for feats and expert classes, checked on the agent sheet.
- Legacy abilities stack across classes.
- The parse stage (`npm run parse`), which reads `.extract/` into `packs/src/`, keeps written text
  on re-runs. `npm run overlap` checks the descriptions are in our own words.

## M4: Gear (built; smoke-tested in Foundry)
- Pick allocation per mission on a Gear tab: class codes, the Charisma adjustment, Reserve picks
  and Items, team picks, upgrade trades, Common Items, and Possessions against Table 4.2.
- Weapons, armor, vehicles and gear compendiums from Tables 4.9–4.62, with parsers for qualities,
  ammo codes and the other table codes. Descriptions in our own words.
- Kits, upgrades, ammunition, and gadget housings with Mechanisms.
- Kits and the Gear tags on skill checks; armor and load on Defense, Reflex, Speed and ACP checks.
- Request and Gear checks. New mission, Caliber rises and end of mission on the GC's panel.

The simplifications left for later are listed under "Gear (M4)" in `docs/design/architecture.md`.

## M5: Combat (built; smoke-tested in Foundry)
- Fluid Initiative on the combat tracker: Table 5.2's modifiers per round, the ±10 limit, reeling,
  forced Press, Press, Delay, Ready and Regroup, boostable Initiative checks, and the static
  variant as a world setting.
- Attack checks from a Combat tab: Standard Attack, Autofire, Kick and Pummel, with Burst, Called
  Shot, Cheap Shot and Bounce; range, recoil, cover, flanking, melee fire and the weapon qualities
  that change an attack. Criticals by target, and Table 5.4's critical misses.
- An agent's shots counted per weapon, with Reload from the stockpile it came with or from linked
  ammunition, part-used magazines kept, shots given back when an attack's card is deleted, and a
  refill at the end of the mission. Special ammunition's effects (p322–323) and Table 4.81's
  hot-loaded and subsonic damage.
- Strafe against several targets, Cover Fire with its Will save, Suppressive Fire, and final attacks.
- Damage cards: the 17 damage types, DR, armor-piercing and resistance, vitality and wounds, the
  Table of Ouch, stress and subdual with their saves, standard NPC and vehicle Damage saves.
- 44 conditions and the defensive stances as status effects, feeding the agent's and NPC's numbers.
- A vehicle sheet with a driver. (M5's hand-entered NPC stat block became M6's builder.)

The simplifications left for later are listed under "Combat (M5)" in `docs/design/architecture.md`.

## M6: NPCs (built; smoke-tested in Foundry)
- Standard NPCs, special NPCs and animals built from grades × Threat Level (Tables 7.11 and 7.13),
  following the mission's Threat Level live, with Tier offsets and squad commanders.
- All 70-odd NPC qualities with their XP, limits and restrictions. Those with numbers (Size, Speed,
  DR, resistance, achilles heel, tough, treacherous, prodigy, construct, villain ranks,
  story-critical, fearless, meek, strong-minded, all thumbs) apply themselves; the rest showed as
  reminders until the simplifications passes and M11/M24 applied all but burrow, extended training and parts of
  augmented and alternate identity (M43). Feats, Talents and Specialties are owned items that count as their qualities.
- The XP reward: grades, equipment by Caliber, qualities, the half-grades floor, the GC's ±10 and
  the special NPC ×4.
- NPC skill checks from Competence and the skilled quality, animals' limited skills, and natural
  attacks as weapons (Table 7.12).
- Stat block import and export, and the 51 sample NPCs as a compendium.

The simplifications left for later are listed under "NPCs (M6)" in `docs/design/architecture.md`.

## M7: Dramatic Conflicts (built; smoke-tested in Foundry)
- All 137 Strategies from the cards as data, checked against each conflict's table, with their
  requirements checked against the side's characters (saves, Wealth, feats, class abilities,
  vehicles, cover identities, software, organization Ratings).
- A Dramatic Conflicts window for everyone: the Lead, rounds and their length, and each side's
  Strategy, picked in secret and revealed by the GC. The opposed check rolls from the window, with
  the Strategy's and the situation's modifiers. The winner's Advantages escalate as they're chosen
  again.
- All seven conflicts' own state: Maneuvering Room, Smash, distance and speed for chases;
  approaches; hack timing, back doors, silhouettes, Trace and Probe; interrogation modifiers;
  manhunt modifiers, publicity and profiling; cover identities, Twists, Pauses and Haste.
- Crises and the other checks Advantages call for, stress for the losers, bonus dice, concessions,
  and each conflict's ending on a chat card.
- The window runs a round one step at a time:
  - the Lead bar and step strip on top, with a line telling each user what to do now;
  - each side's hand of Strategy cards (players see only their own);
  - a face-off of the revealed cards;
  - Advantage cards with − / + counters;
  - the GC's setup in a collapsed drawer.
- The 137 Strategy cards as a "Dramatic Conflict Strategies" compendium, foldered by conflict, with
  summaries in our own words. Import Book attaches each card's own text.
- Intel: what each side learns, which an Intel window shows to the GC and to each player for their
  own agents:
  - Intelligence, Reconnaissance, Transfer, Revelation and an infiltrator's win reveal the
    organization's goals, history, Ratings, Sites, HQ and members, picked from what's still hidden.
  - Relocate hides a Site's place again.
  - Slip and Extract File are written into a log.
  - Back doors and silhouettes carry into the next hack.
  - Access Point, Free Time and Conspiracy are listed until the mission ends.

The simplifications left for later are listed under "Dramatic Conflicts (M7)" in
`docs/design/architecture.md`.

## M8: Game Control tools and importer (built; smoke-tested in Foundry)
- All 60 campaign qualities as data, with their XP, GC dice and seasons-only flag, which exclude
  each other, and the eleven genres' suggestions. The season's qualities are a world setting,
  edited from the settings menu; a mission's are scripted or added in play from the ledger. About
  half apply themselves: Table 1.3's pace, XP per level, point buy, action dice, the Triumph, massive
  damage, Medicine, DCs, stress, attacks, ranges, class skills, vitality, Wealth, gear Caliber,
  Subplots and allegiance. The simplifications pass applied the rest.
- A mission ledger for the GC. It covers antagonists (dragged in), Table 7.6's objectives,
  complications (critical objectives, dramatic scenes, exposure objectives, Table 7.8's gear
  restrictions, Table 7.9's security devices at a Power Rating, a time limit, scripted qualities)
  and the mission bundle, with the 750-a-scene check. Each agent's XP comes from awarded dice, the
  Career Level or Threat Level multiplier, a Triumph, a Crossroads Title and Subplots (counted
  from the agent's Dossier, each completion paid once). Reputation or
  Net Worth comes from Caliber, the Threat Level's shift and the Accomplishment check. Exposure is
  charged from Table 7.7, burned and liquidation standing is tracked, and an Award button pays out
  and logs the mission.
- Disposition: each NPC's grade toward each agent, on a Disposition tab (Table 7.14), held to 2
  grades a mission. It applies to Intimacy and Fondness checks against a targeted NPC, and there is
  a join-the-fight roll. Villains are immune.
- The optional importer reads the user's PDF in the browser with Foundry's pdf.js and finds each
  compendium entry's own text. The text is saved outside `systems/` and shown on item sheets. It
  found every feat, class and Talent in the second printing.

The simplifications left for later are listed under "Game Control (M8)" in
`docs/design/architecture.md`.

## M9: Organizations (built; smoke-tested in Foundry)
- An organization actor with its five Power Ratings (p391–397): goals from Table 6.18 with their
  means, turning points from Table 6.19, each Image facet's awareness from Table 6.20, Sites from
  Table 6.21 and each category's Tools Caliber. The sheet checks the choices against the Ratings and
  shows the total, the market value and Table 6.22's Agency pool.
- Agents and NPCs belong to one organization at a time, dropped on its sheet or picked on their own.
  Leaders and members see their bonus cover identity and legal immunity.
- Tools limit a Faction agent's gear and Request checks. An operational Site gives +4 and half the
  delivery time on its Request checks. Turning points add +2 to each die a member boosts their check
  with. The leaders grant one member 2 action dice per goal once a session. Image changes Canvass
  Area and Research checks aimed at a facet.
- Dramatic Conflicts take a side's Ratings from its organization.
- The Science (Economy) check founds or grows one from Table 2.39, and a subsidiary spins off at 5
  in every Rating.
- The four sample Agencies as a compendium.

The simplifications left for later are listed under "Organizations (M9)" in
`docs/design/architecture.md`.

## Simplifications pass (built; smoke-tested in Foundry)
- The "Known simplifications" of M1 and M4–M9 automated: skill points priced by the level that
  bought them, split and traded-down picks, area effects and hazards, grapples, stand offs, hang
  time, bleeding, cold and heat, vehicle criticals, NPC qualities, multi-character conflicts, every
  campaign quality, goal dice and the Economy check.
- New `subplot` and `contact` item types, Interests on rolls, and class portraits from the importer.
- What's still left to the GC is listed under each section's "Known simplifications".

## Second simplifications pass (built; smoke-tested in Foundry)
- Indirect fire from the attack dialog (Int and the Indirect proficiency, the square's Defense, a
  forward observer's cap, artillery's hang time), and a terminal-guided weapon's Aim each round of
  hang time.
- Smoke inhalation and a burning character's save to act come at their own Initiative Count.
  Crouch, Drop Prone and Stand Up count as moving for bleeding.
- Natural healing: a Rest button that heals vitality and wounds and lets stress and subdual wear
  off, with Treatment, fast healing and an Interest's doubling.
- Captivating's CQB Range, shaken's surcharge on reserved conflict dice, an interrogation's Charm
  ending with the scene (and a seduction's with the mission), and shoe string's Debt Subplot in the
  builder.

## M10: Character creator (built; smoke-tested in Foundry)
A guided builder that walks Chapter 1's steps (p13–63) and a level mode for each level gained.
The design is under "Character creation (M10)" in `docs/design/architecture.md`.
1. **Foundation** ✅: the creation rules (Tables 1.17–1.18, merged contacts, what each level brings,
   each step's blocking and confirm-only issues), class bonus feats and temporary feats, the feat,
   Interest, Specialty feat and origin contact warnings, the prerequisite facts, and typed grants for
   origin fortes, contacts, Spending Cash and raised maximum ranks.
2. **Builder at Levels 0–1** ✅: Steps 0–9, Finish, and a Build button on a new agent's sheet. The
   draft is kept on the agent until Finish, and the GC may finish a build that still has
   requirements unmet.
3. **Gear step** ✅: Step 10, with the Wealth split, Possessions, the personal vehicle Lifestyle
   gives, and personal Common Items.
4. **Level mode** ✅: the Career tab's Level up, one Career Level at a time with every choice it
   brings (class, vitality, attribute point, skills, feats, Interests, Wealth), and the
   starting-level setting, with the starting XP and each level after 1 in turn.
5. **Launch and approval** ✅: New agent in the Actors directory, with the draft kept on the user
   until the agent is created. A player's build went to the GC, who approved it or sent it back
   with a note, from a whisper, the directory or the agent's sheet. Smoke-tested from both clients
   (`builder.smoke.js`, `builder-review.smoke.js`). M208 took the approval out.

## Record sheet pass (built; smoke-tested in Foundry)
The agent sheet laid out against the record sheet (p501–502) again, and fitted to its default width.
This is the Classic sheet's layout now (see "Modern sheet simplified" below):
- The header in the record sheet's three columns: character, code and player name; first, second and
  third class; Talent, Specialty and Base Speed. The record sheet's logo, once imported, makes a
  fourth. XP is typed on the profile and Size set in the builder.
- The attribute block cut to the record sheet's four columns, with the temporary pair shaded. The
  point buy folds away under it.
- The record sheet's labels and captions on the statistics block, and "− Armor" on Defense.
- The weapons, armor and vehicle boxes with its column heads, and each weapon's ammo on a line
  of its own.
- The skills table with an Attribute Mod column. Focus rows read Known, Forte, then the focus, with
  the Cultures regions' notes (p125).
- Wealth, Proficiencies, Feat Abilities and the Dossier's profile in the record sheet's order.
- A Classic organization sheet, the default, laid out as the Organization Record Worksheet (p496).
  The former sheet stays as Modern.
- Classic NPC and vehicle sheets, the defaults: the NPC/Animal Record Sheet (p495) and the record
  sheet's Vehicle box (p502). The former sheets stay as Modern. Organization, NPC and vehicle sheets
  read as text until the edit switch shows their fields.

## Modern sheet simplified (built; smoke-tested in Foundry)
The Modern agent sheet keeps its tabs but drops the record sheet's look, which stays on the Classic
sheet:
- The plain style of the NPC sheet: headings over stat tiles and light tables, with no ink banners,
  chips, boxed numbers or captioned lines.
- A header of name, classes, origin and code name, with tiles for Vitality, Wounds, Defense and
  action dice.
- The derived totals as tiles with their roll buttons, each "total = parts" sum in its tooltip.
- One weapons table in place of the Primary and Secondary Weapon boxes, each weapon's ammunition
  under its name. Vehicles and their weapons in plain tables. Critical injuries on the Agent tab.
- Only the Subplots and contacts the agent has, with no blank cells or blocks.
- The record-sheet CSS scoped to the Classic sheet (`.spycraft-agent-classic`), which was checked
  unchanged against a snapshot of its DOM and computed styles.

## M11: Leftovers pass (built)
The smaller "Known simplifications" left after M10, now applied by the system:
- Black and white's die for an exemplary act, from the GC dice panel.
- Gunmen keeps Aim and Brace through any move short of a Run. Gladiators stops outsiders
  attacking someone in a Stand Off.
- Megalomania's goal dice also serve contests and checks ticked "Opposed check" in their dialog.
- Back Door and Silhouette may wipe out the opponent's silhouettes or back doors instead (p375),
  and the hack's carry-overs follow.
- A revealed NPC stat block opens the NPC's sheet to the players who know it.
- NPC qualities:
  - squad item and weapon count as free Caliber V gear;
  - diving holds breath for its minutes;
  - steadfast stops the new "Question for intel" (Table 7.15);
  - synchronized and uncoordinated change Joint Actions.
- NPCs have Interests, and an agent who shares one gets the check bonus on Disposition checks.
- `docs/rules/combat.md` no longer lists attacks of opportunity, which Spycraft 2.0 doesn't have
  (p345).

## M12: Complex Tasks (built; smoke-tested in Foundry)
- A task card the GC posts from the GC dice panel: the check, DC, Challenges (with speed-frame and
  thriller), how much a failure raises the error range, and pressure (p101–102).
- The character rolls each Challenge, and under pressure the Resolve (Con) check before it, from
  the card. The card counts them again whenever a check changes: 2 for a critical success, undone
  by a critical failure's dice, failed below 0. A failed pressure check costs 1d6 stress.
- A Subplot's Challenges move its own count, which lasts between missions.

## M13: Feats and class abilities as data (built; smoke-tested in Foundry)
- Feats and class abilities carry grants and rules: modifiers to rolls and derived numbers, effects on
  attacks and checks, notes, options and picks, and uses per round, scene, combat, session, mission or
  conflict. Values may be formulas of the ability's stage, the class level and the character's numbers.
- The agent and NPC derivations apply them, and the skill check, Knowledge, save, Initiative and attack
  rolls do. A rule the system can't decide is a box in the roll dialog; a use is spent with the card.
- Owned feats and classes take the compendium's rules again when they change. The parse stage keeps them.
- Written so far: the whole Basic Skill tree, and Great Fortitude, Iron Will, Lightning Reflexes,
  Toughness and Armor Basics.

## M14: Stances, tricks, hits, reactions and actions (built; smoke-tested in Foundry)
- Feats' stances, one at a time, entered from the sheet and dropped by flat-footed or helpless (p178).
- Feats' tricks in the attack dialog for their weapon group and actions, with several attacks a trick.
- Saves a hit forces at 10 + the damage, put to the target when the damage is applied.
- Reactions offered on the attack card that sets them off, the attacker's or the target's.
- Actions from the sheet that spend their use and time and set a status or mark, which may raise attributes.
- Written so far: Boxing Basics, Brawling Moves, Combat Instincts and Berserker Basics.

## M15: Combat rules that don't read the map (built; smoke-tested in Foundry)
- Token moves are charged as movement actions; a Run leaves the runner flat-footed; Withdraw;
  standing up leaves a character flat-footed; players stop beside opponents who can act (p327–328,
  p361–363).
- Coup de Grace, underwater combat, suffocation and Terminal Situations (p351–352, p358).
- Fixated keeps its source; hidden may name whom it hides from; a failed check ends a Joint Action;
  Disarm and Draw Weapon in grapples, and the second opponent's −4.
- Scenes default to 5-ft squares.
- Bull Rush, Feint, Taunt, Threaten, Tire and Trip as opposed-check contests from the Fluid Initiative
  window; a proficiency forte's +1 with attacks (p30).

## M16: Combat feats (built; smoke-tested in Foundry)
- Basic, Ranged, Melee and Unarmed Combat written as data: 132 feats, each tree spot-checked in
  `tests/rules/feats/`.
- Weapon conditions by type code, proficiency, hands and quality, and by what the character carries.
- Two-Shot Burst; Autofire Supremacy's hits and Strafe step; Burst and Bounce for more weapons; fewer shots a
  volley; one-handed fire; a character's own CQB Range; harder Damage, Fortitude and blast Reflex saves;
  deviation rolled twice; Martial Arts' unarmed damage.
- Greater feats replace lesser ones' rules; shared use pools; stances that limit movement; tricks that take a
  full action or land only on a threat; Guard Stance's cut to attackers' threat ranges.
- Grapple tricks among the grapple benefits.

## M17: Style, Chance, Covert and Gear feats (built; smoke-tested in Foundry)
- 95 feats written as data, spot-checked in `tests/rules/feats/`.
- Sneak attack dice from feats, prefilled in the attack dialog and meeting prerequisites; Deadly Precision.
- Action dice that step up, explode on their two highest faces, come back on a lone natural 1, or roll twice.
- The Mark feats' prerequisite boost; Lifestyle, Possessions and Spending Cash grants; per-mission and
  per-session actions; reactions that only post (Lucky Break, Peculiar Dodge, Misfortune).

## M18: Advanced Skill, Tradecraft, Chase and Terrain feats (built; smoke-tested in Foundry)
- 72 feats written as data; every one of the 314 feats now carries its rules, and the pack tests check them all.
- The skill masteries and their kin choose a Basic Skill feat and act on its 2 skills.
- Feats that move a Dramatic Conflict's starting Lead, open every Strategy of a role, or raise chase ratings.
- A natural-roll floor (Practice Makes Perfect), checks that read the skill's ranks, cold, heat and falling
  resistance.

## M19: Base class abilities (built; smoke-tested in Foundry)
- The 12 base classes' 101 abilities written as data, and every expert class's Bonus Feat.
- Bonus and temporary feats and doubled dice come from the data; the code tables are gone, with a test that the
  data counts what they did.
- Only the first base and expert class's core ability counts; abilities' stages and levels gate their rules;
  picks per gain or per table entry; abilities that choose a feat or something else each time.
- Succeeding anyway up to class level + 20, Evasion against explosions, automatic natural 20s, sneak attack dice,
  Fortunes of War's DR, Armor Use, Master Key, Rugged, Brilliant and Perceptive.

## M20: Expert class abilities (built; smoke-tested in Foundry)
- The 18 expert classes' abilities written as data: every one of the 272 class abilities now carries its rules,
  and the pack tests check them all.
- Abilities that grant feats at their levels; Ferocious and Shoot First's doubled dice; damage boosts doubled by
  their own rule; the expert classes' temporary feats counted.
- NPCs' class ability quality applies the ability's written rules.

## M21: Areas, items and vehicles (built; smoke-tested in Foundry)
- Ricochet off a hard obstacle; contagious diseases spreading through the air and by touch.
- Items that fail Damage saves break and are destroyed; fire and acid make the target's items save; acid hits
  armor or clothes and may get past the armor's DR.
- Vehicles know who and what is aboard, for Table 4.72's results and the occupant they hit.
- Self-guided weapons lock on before they fire; a forward observer's adjusted fire is kept.

## M22: Reading the map (built; smoke-tested in Foundry)
- Cover from walls, corner to corner, starts the attack dialog; walls stop blasts.
- Terrain from a Region or the scene; Table 5.14's ambient light on Vision checks and Defense, with low-light vision;
  numerical advantage counted from the tokens.
- Players can't end a move in an occupied square (Closed Stance excepted); a terrified character walled in can't
  attack.
- Each is a world setting the GC may turn off, and the dialogs stay editable.

## M23: Last map readings and NPC team checks (built; smoke-tested in Foundry)
- An explosion's saves dialog starts each target's cover from the walls between them and the blast, and their
  half or full action move in their last Initiative Count, toward the blast or away, from the moves their combatant
  kept (p338, p347).
- Special surfaces (Table 5.3, p327): a Surface select on Regions. Moves across one use its Speed, take Table 5.2's
  −2 Initiative for each slowed movement action, and tell the mover and the GC of any check the surface calls for.
- NPCs in the Group Check window. An NPC group's team check rolls with its own or its commander's bonus, the higher
  if synchronized and the lower if uncoordinated, and an uncoordinated group can't make cooperative or directed
  checks (p93, p453).
- Two new world settings, `mapReadingBlastMoves` and `mapReadingSurfaces`.

## M24: Grapples on the map, last map readings and NPC leftovers (built; smoke-tested in Foundry)
- Grapples on the map (p359–360):
  - Grapplers step into the target's square.
  - Escape Hold, Move and Throw move tokens to squares the GC clicks. Once no one is held, the rest
    leave the grapple's square in Initiative order.
  - Grapple Second Opponent posts the next grapple.
- Cooperative grapples (p93, p359):
  - Others acting on the same Initiative Count join from the card and help with their own rolls,
    up to the target's Size limit.
  - Anyone may join a hold already going.
- Holders can't move, and those in a grapple don't stop others moving beside them.
- Diagonals count by the 5/10 rule, special surfaces included, and a scene may name a surface for all its ground
  (p327).
- Fixated is blinded and deafened to all but its source, which the token HUD asks for. Hidden asks whom it hides
  from, and stops only the others (p343–344).
- A squad's commander is named on its sheet, joins the squad's group checks and takes the squad's lead (p449).
- Flight: a flier that climbs, dives or turns takes 1 subdual as the round ends, and a turn sharper than 45° per 15
  ft. is warned of. An animal without open doors can't open one (p449–450).
- The out-of-date low-light vision note is gone: map reading's light already applies it.
- Three new world settings: `mapReadingGrapples`, `mapReadingFlight` and `mapReadingDoors`.

## Planned: what the system still leaves to the GC
An audit in October 2026 checked each chapter in `docs/rules/` against the code. Checks roll and resolve
correctly, but often what a successful check *does* is still the GC's to apply, and so are most gear and vehicle
effects. The milestones below cover those gaps, in the suggested order. M25 to M38 are built. Check every number on its page
before encoding it.

## M25: GC action dice and dramatic scenes (built; smoke-tested in Foundry)
- The GC's spends (p399–400, p64):
  - Cheat fate, on a special NPC's sheet, spends 4 dice. The NPC's tokens hide, it leaves the fight, the ledger
    counts it defeated, and placing it again this mission warns the GC.
  - A d12 DC boost on a player character's skill check card, once per DC, before the roller does anything else.
  - Healing an NPC with GC dice outside combat. A standard NPC loses damage this scene instead.
  - Boosting Defense from the agent and NPC header menus: +2 for the die's roll in rounds, one at a time.
  - Agents can't heal with dice mid-combat any more; the Refresh action offers its own die (p361).
- Dramatic scenes (p400, p426):
  - Turning one on asks whether it's scripted (free) or prompted (4 dice). Ending the scene ends it.
  - Opponents' counts double, to at most 50, both when the scene turns dramatic and when they roll later.
    The Fluid Initiative window has a GC button to raise an opponent's count by a die.
  - Up to 3 d12s on one DC. The GC's dice raise an NPC's Defense against a hit until it misses.
  - A death in the scene sets a flag, which stops revolving door and cheating fate.

## M26: What skill checks do I — Medicine, recovery and the body (built; smoke-tested in Foundry)
- These checks read the targeted character (or the roller) for their DC and error range as they're rolled. The
  card's Apply button then carries out the result: the GC's to press, or the roller's for their own body once the
  GC can no longer activate an error.
- Medicine (p143–145):
  - First Aid's DC comes from the damage taken, with +2 error range in combat. It heals by Career Level and dice, or
    halves a standard character's damage. It needs a stable patient and works once a scene (a bleeding patient may
    still be helped to stop bleeding).
  - Stabilize brings the dying back at 0 wounds, or 1 or more on a threat or critical. Against a poison it holds the
    onset and lowers the save DC, up to 10 times. Treatment does the same against a disease, up to 5 times.
  - Surgery heals an attribute's temporary or permanent damage, or shortens a critical injury, each once a mission.
    It leaves the patient sickened for days.
  - Treatment sets the day's natural healing rate to ×2, ×3 or ×5 (none after an error), which Rest reads.
- Therapy and R&R take their DC from Table 2.34 and recover stress (p145, p151). Therapy also eases the stress
  condition a grade, and gets 2 more error range for each retry in a scene. Neither can be made in combat.
- Bind ties up the target with the result + 10 as the Escape DC. Escape frees them from the knots, or from Table
  2.20's restraints (p115–116).
- Falls, from the GC's panel or a failed Climb or Balance card: 1d6 per 10 ft., armor-piercing, subdual into water,
  cut by each faller's Falling check, with stress past 30 ft. and sprawled without a success (p108–109, p338).
- Speed Push, Power Lifting and Forced March boost Speed, encumbrance Strength or overland Speed. They cost subdual as
  each minute or hour ends, which only an hour's sleep heals. A Forced March's DC follows the load (Table 2.21). A
  Jump card shows each kind of jump's distance (Table 2.11, p109–119).
- A check with the Concentration tag made in a fight holds its maker concentrating (flat-footed). Losing 5 vitality
  or any wounds asks for a Resolve/Concentration check against Table 2.37's DC, and failing it ends the work (p103,
  p149).

## M27: What skill checks do I — social checks, morale and crowds (built; smoke-tested in Foundry)
- A social check aimed at a character reads its target as it's rolled. Its card has a GC button that rolls the
  target's opposing check and makes the result the DC. The card's Apply button carries out the result, for the GC.
- Disposition shifts last as long as the book says (p121–141):
  - Deception's critical success or failure lasts the scene, or until the next Deception goes the other way.
  - Influence and Performance, quick or slow, last the scene or the mission, no better than Supportive.
  - Coercion costs a grade for the scene, win or lose. Its critical success costs 2 for good.
  - Domination ends a grade (quick) or two (slow) worse than it began, and no better than Friendly.
  - Slander turns the first target against a second, until the mission ends, no worse than Hostile.
  - Each check's action-dice options are offered: a lasting bond, a grudge, or Adversarial.
  - A player character or villain takes a personal shift instead (p460).
- Tables 2.26 and 2.31 give each side its modifiers, and a request its time. Retries widen the error range by 2
  for each failure this mission. Threats and errors move it against the same target for the scene. Critical
  failures bar the check for the scene or mission.
- Harassment deals 1d6 + the key modifier in stress, or 2d6 + twice it, which rest and Therapy won't heal until 3
  days pass without another Harassment check (p140).
- Bribes (p123–124): special NPCs need $250 × Wealth, standard ones $50 × Career Level, and crowds Table 2.7's
  minimum. The DC is the original + 10, 5 less for each further minimum (25 at most). Failures multiply the minimum
  by 5, 20 or 50, and failing an honorable target costs a grade.
- Morale (Table 2.38, p149–150): trigger events, the last effect this scene, and the leader's disposition set
  the DC. Reservation costs 1d6 stress. Extraction, retreat, rout and surrender are statuses until the combat
  ends or a Morale check succeeds, unless action dice buy them off. Rout and surrender stop attacks, and surrender
  stops movement. The GC Toolkit's Morale button rolls for selected NPCs, one check each or one for all.
  Triumph witnesses roll against DC 40.
- Rally (Table 2.49, p171): each target's DC is 10 + its Morale bonus (a crowd's Table 2.7 bonus) + its
  effect's. Success gives a bonus Morale check that can't make things worse.
- Crowds (Table 2.7, p103–104): a standard NPC may stand for 10 or more people. It gets one skill bonus for
  every check and an error range modifier for checks it makes and Crowd-tagged checks aimed at it.
- Persuasion can recruit an NPC into the fight at Table 7.14's Combat DC, once a combat for each side (p460).
  The NPC joins the tracker on the roller's side.

## M28: Gear rules as data (built; smoke-tested in Foundry)
- Gear items carry rules, applied as feats' rules are, while they're carried, worn or installed and not broken
  (p226). An upgrade's rules hold for its weapon's attacks.
- Every weapon upgrade of Table 4.60 is written (p317–321). They change the weapon's qualities, Recoil, error
  range, fire modes, upgrade locations, range increment and Size. Sights, laser sights and grips change its
  attacks. Holsters, slings and suppressors leave reminders on its card.
- Item and Mechanism bonuses (p278–288) are written for the weapons, gear, gadgets, armor and armor upgrades whose
  text gives one.
- Weapon qualities in play (p303–304):
  - Overheat, Slow Loading, One-Shot and Imprecise.
  - Fragile and rugged Damage saves.
  - Guard, Tripping, Hook and Sure Grip.
  - Discreet and Bulky concealment.
  - Ornamented, and the collapsible stock.
- Vehicle qualities (p294–297):
  - chaff and flares from the vehicle sheet;
  - reactive armor and flammable;
  - capital scale's criticals and a drone's weapons;
  - a point defense reminder;
  - ejection seats, camouflage, hot and luxury for the people aboard.
- A Reload now takes its half action in combat.

## M29: Explosives, Disarm and drawn weapons (built; smoke-tested in Foundry)
- Setting a charge, mine or bomb (p314):
  - a 1-minute attack check placed on the map, −4 without a demolitions kit;
  - a charge card with the disarm DC (result + 4) and the time its threat, critical or error gives;
  - a critical miss sets it off on the setter.
- Charges go off by remote, timer, a token crossing their Region, or the GC. Detonating places the blast; a
  directional mine fires a cone.
- Disarming: Security/Disable at the DC, or free for the setter. A critical failure sets it off.
- Bombs built from raw explosives as a Science/Chemistry Complex Task (p315, p141). Damage and blast grow with the
  units, and the detonators and caps are installed in the bomb.
- Carried blasting caps and susceptible explosives save against the damage that sets them off (p304, p315).
- Disarm as an attack action: opposed attack checks on a contest card, with Table 5.15's +2 error range, the two-hands
  and Size bonuses, and the outcome applied (p358).
- Weapons are stowed, drawn or dropped. Drawing, holstering and picking up cost the Incidental half action; dropping
  is free. Two hands hold two weapons, and attacking draws first (p349, p354, p358). Guard, tripping, hook, sure grip
  and feats' "armed" conditions need the weapon in hand.
- Finding an improvised weapon (Table 5.12, p349): 1 action die and a Gear check. An error destroys it.

## M30: Vehicles outside chases (built; smoke-tested in Foundry)
- Getting in and out costs a move action and 5, 10 or 60 ft. of movement. Bailing out is a DC 15 Reflex save
  (p291).
- Vehicles record their speed. The sheet speeds up by Table 4.74, stops, refuels and collides.
- A moving vehicle that breaks spins out, and an air vehicle immobilized or out of fuel makes a forced landing.
  Either way the driver makes a Maneuver check, DC 20 (35 above cruising), to stop safely or crash (p293). A
  vehicle destroyed, or a helicopter losing its rotors, crashes at once.
- Crashes deal collision damage for the vehicle's Size and speed. Those aboard save against half of it, with
  advanced passenger protection, ejection seats and Bail Out! applied (p367). Collisions deal Table 5.6's damage
  to both sides (p336).
- Table 4.75: self-guided weapons meet a vehicle's signature Defense, and radar can't find a ground vehicle.
- Table 4.76: terrain, ground and weather set on the scene and its Regions change the driver's Maneuver checks
  and error range. They can slow the vehicle, bar it, or damage it each round. Lift damage and drones widen the
  error range too.
- Every combat or chase round burns a minute of fuel (p227, p367).
- In chases (p367):
  - Smash adds to an attack's range across the chase.
  - Spending Smash as the Prey gives +4 Defense until their next count.
  - Failing a Crisis check crashes the side.

## M31: Feats that lapse, and the skill table's unused fields (built; smoke-tested in Foundry)
- A feat whose prerequisites are lost does nothing until they're met again. An expert class keeps its numbers but
  loses its abilities (p67, p173). What a lapsed feat lent another's prerequisites goes too.
- Feats are held as permanent, temporary or virtual:
  - A temporary feat meets only another temporary feat's prerequisites, and one already held adds nothing.
  - A virtual feat's restriction is shown on each feat it qualifies.
  - Neither meets an expert class's requirements or takes a feat choice (p173).
- Retries (p104):
  - The roll dialog counts this scene's failed tries at the check against the same target.
  - It refuses a check that can't be retried, or can't be after a critical failure.
  - A check that grows harder takes 2 more error range a try. The card notes GC approval, costs paid again and
    special terms.
- A Bribe check with Bureaucracy or Streetwise in place of a Bribe-tagged check (p103).
- A Cross-Check made actively takes triple the time (p103).
- A Project Investment's time and money (Table 2.8), multiplied with the DC for a Large or bigger item (p103–104).
- A check without the Crowd tag aimed at a crowd reaches one person in it (p103).

## M32: Mission tools for the GC (built; smoke-tested in Foundry)
- GC events (Tables 7.2–7.3, p401–406) from the GC dice panel's Event button:
  - each event's cost from its dice, 1 off when a trigger has happened (the system spots errors, objectives and
    exposure), free when another rule brings it;
  - a shoddy item's 2 error range a die on attacks and checks with it, or worthless at 4;
  - Under Review's lower pick Caliber and Accomplishment penalty, until enough objectives are met in a row;
  - an explosion's blast, random fire's attack, a contagion, a security device, a runaway vehicle;
  - Nature's Fury on the selected characters, and its halfway worsening;
  - Mistaken Identity's and Undesired Attention's Complex Tasks, with rising DCs, team rolls and the fallout;
  - Marked for Death offered free by liquidation's roll; the rest post their numbers.
- Table 7.8's gear restrictions take picks from each agent, the GC's from a named category, or limit weapons and
  Mechanisms to a list. Burned and targeted agents have no mission picks, Request or Gear checks, and the GC may take
  their mission gear back (p442).
- Security devices on the map (Table 7.9, p438–440): sensors trip as agents walk in, set off connected traps that
  attack or call for saves, locks seal doors until opened or broken, and checks find and disable them.
- Exposure infractions flagged to the GC as they happen (Table 7.7): weapons drawn and used, harm to bystanders,
  attacks on teammates, failed critical objectives, becoming wanted. A new world setting, `exposureFlags`.
- Dispositions between NPCs, Loyalty rolls between sides, and an NPC's one automatic shift a mission (p459).

## M33: Electronics and the environment (built; smoke-tested in Foundry)
- Batteries (p225–226): a timed item switches on and off from its sheet and runs down with the game clock; an item
  measured in uses spends one a use. Once its charge is spent, each further use rolls the GC's d20, and a dry item
  does nothing until it's recharged. A recharge card gives the cost.
- Computers and software (p278–279): a program runs on one computer at a time, at most twice its Power Rating in all,
  and starting or stopping one is a half action. A program that isn't running does nothing, and a computer that
  viruses take to Power Rating 0 is broken. Networking computers is Table 4.63's Complex Task.
- Signals (Tables 4.64–4.65): picking one up is clear within 5 range increments, an Electronics check at 6 to 10,
  and lost beyond. Jammers switched on near its path, and Table 4.65's interference, lower its Power Rating.
- Sealed suits (p286): a physical attack that costs the wearer vitality or wounds breaches the suit. A breached suit
  loses 1d8 minutes of air each round, its DR is halved and its "all" resistances are gone until a Resolve (Wis)
  check re-seals it. While it holds, the wearer breathes its air, and a suit marked against contagion keeps
  contagions out.
- Sleep, food and water (p351), with the new world setting `needsClock`: hours awake and days without food or fluids
  bring Fortitude saves as the clock moves, and the Rest dialog marks sleep, meals and drinks.
- Repair and Sabotage (p129–130, p143, p226): each asks for the item it works on. Repair takes the item's Complexity
  as its DC and error range, and its Apply fixes, harms or bars the item. Sabotage's Apply makes the item save
  against the result. Sabotage that takes widens the item's error range, until a Notice or Search check spots it and
  Repair reverses it. Disable switches an item off the same way. Modify installs an upgrade at the higher of the two
  Complexities. Optimize boosts a Power Rating for the scene, with saves after each use. A Virus takes Power Rating
  from a computer, less its Anti-Virus's, until a Computers check removes it.
- Resource picks (p283–290): Skill training's ranks (to 4 at most), Feat training's temporary feat, a Bag Full of
  Guns' Table 4.67 weapons, Table 4.68's strikes landing on the clock, and Table 4.69's pardons.

## M34: Chapter 2's tables, hiding, inventions and money (built; smoke-tested in Foundry)
- The roll dialog's "From the table" button opens the check's Chapter 2 table: Tables 2.10, 2.12–2.19, 2.23–2.24,
  2.27–2.30, 2.32–2.33, 2.36, 2.42, 2.44 and 2.47–2.48.
  - The picks fill in the DC (or add to the one typed) and the error range and modifier.
  - An impossible row, or one that needs a kit the roll doesn't use, stops the roll.
  - The card lists the picks with their time, cost, Caliber and notes.
  - The tables the checks already read stay with them.
- Table 7.1's chance of success shows under the DC as it's typed or picked, and on the GC dice panel's Odds button.
- Hiding (Tables 2.25 and 2.43, p120–122, p161–165):
  - Stealth, Hide, Conceal Action and both Stash Item checks ask for the table's rows and the observers.
  - The GC rolls each observer's Notice/Awareness or Search/Perception from the card.
  - Apply hides the character from those they escaped, and takes it away from those who noticed.
  - Hide's modifiers go to its result cap. A threat or error carries over this scene, and a critical failure bars
    the next try until the character is out of sight.
- Inventions (Tables 2.40–2.41, p153–156):
  - Engineering builds a structure, quick and temporary or slow and paid for.
  - Genetics and Pharmacology invent a disease or poison, or culture or brew one from Table 4.70.
  - Each posts a Complex Task with its Challenges' DC and error range.
  - A finished contagion joins every contagion picker, and its inventor gets it as Tradecraft gear.
- Cash on hand (p219–222): the mission's Spending Cash plus a ledger, from the Wealth panel's wallet button.
  - Bribes are paid when accepted, and refused when the agent can't cover them.
  - A Haggle sets the price by Table 2.46 and the haggler's tier, then buys or sells.
  - Gambling pays out by Table 2.45 (the GC rolls the House), and a critical failure costs more.
  - A Black Market search (Table 2.44) pays its cost and names the dealer's Caliber.
  - Liquidated Wealth and a Request for money are added in.
- Table 5.1's encounter distance from the GC dice panel, held to the farthest anyone sees or hears.
- Table 7.16 (Random Possessions, p462–463): the GC dice panel's Pockets button rolls a d20 on the selected NPCs'
  lists (by villain rank) and rolls the dice a result calls for. Only the table's shape is committed; what each
  result finds is flavor text (Product Identity), which the in-app importer reads from the user's own PDF.
  `rollPossessions` is there for searching a body later.

## M35: Archetypes (built; smoke-tested in Foundry)
- The builder's Concept step offers 14 ready-made archetypes, with at least one for each base class. Each card gives a
  title in our own words, a line saying which fictional spy it's in the vein of, and its class path and origin.
- Choosing an archetype fills every Chapter 1 step:
  - the point buy and origin;
  - Level 1's class, ranks, focuses, fortes, proficiencies, contacts, Interests, feats and a Subplot;
  - the Wealth split, Possessions, the Lifestyle vehicle, personal Common Items and the weapon boxes.

  The player can still change anything, and the build goes through the usual checks and the GC's approval.
- Each archetype plans Career Levels 1–10, entering an expert class at Level 6 where it fits the character. Level
  mode fills each new level from that plan: the class (or the level's own class, if the planned one can't take it
  yet), the vitality roll, the attribute point, ranks, choices, Wealth and Possessions.
- "Apply levels to N" in level mode gains each level up to the GC's starting level in turn. It checks every level
  as one made by hand, and stops at the first level with anything blocking.
- The gear picks panel's Signature kit button spends the picks left on the archetype's favorite mission gear, at the
  best Caliber the mission and the Tools allow.

## M36: Bluffing, cheating and lingering results (built; smoke-tested in Foundry)
- Gambling's round dialog asks how it's played (p166):
  - **Straight** is the Gambling check.
  - **Bluffing**, only against other players, is a Bluff/Deception check in its place.
  - **Cheating**, anywhere, is a Sleight of Hand/Conceal Action check in its place.

  A bluff or cheat widens the threat and error ranges by the player's choice, up to the Charisma or Wisdom
  modifier (at least 1). Each error at the table this scene takes 1 off that, and each critical failure 2. At
  none, the gambler can't bluff there again this scene, or is found out cheating. A cheat's critical failure has no
  cap on the loss.
- A Gambling threat or error carries on at the table, which is the game, this scene. A threat cuts the error range
  by 1 until a loss, and an error adds 2 until a win. A new round is never a retry of the last.
- A Black Market search names the area searched (p165):
  - A threat there cuts the error range by 1 for the rest of the mission, until a search there fails.
  - An error adds 2 until one succeeds.
  - A critical failure bars searching within 100 miles of it this mission. The user confirms the distance.
  - The agents make one search a scene between them.

## M37: Skill tags and lingering results (built; smoke-tested in Foundry)
- The skill tags (p103):
  - A Flat-Footed check failed in a fight (Balance, Jump, Climb, Tumble, Swim, Stealth, Hide and the others
    tagged) gives its card a Flat-footed button.
  - Hands-On checks have a one-hand box, −4, ticked when the drawn weapons leave fewer than two hands free.
  - Language checks have a no-shared-language box, −20 result cap, ticked when the Cultures focuses don't match.
- Threats and errors that last "until you fail" or "until you succeed" carry on to the character's next checks of
  the kind, read back from this scene's or mission's cards:
  - Balance and Climb on the same surface (p108, p116).
  - Every Maneuver check in the same vehicle, on the same animal or on foot (p110–170).
  - Decipher on the same code, and the critical failures of Authenticate, Examine Media and Research (p112–140).
  - Canvass Area in the area named, for the mission (p139).
  - Tracking, Endorsement, Mediation and Detect Lie against the same target (p147, p160, p170).
  - Awareness and Perception together (p148, p158), and the three Resist checks together (p151, p161).
- Critical failures that bar a check refuse it: Awareness and Perception for the scene, Canvass Area in its area,
  Detect Lie and Endorsement against the target, Mediation by Table 2.36's modifier, and Tracking within 10 miles.
- Observers and social opponents roll with their own lingering results. An oblivious observer makes no check, and a
  barred Detect Lie leaves the deception unopposed.

## M38: What skill checks do IV — body, vehicles and deception (built; smoke-tested in Foundry)
- Maneuver checks outside chases (p110, p117, p127–128, p169–170). A failure:
  - sprawls a runner;
  - sends a vehicle or ridden animal off on the Deviation Diagram, spinning in place on 4–6;
  - keeps a crewed vehicle on its heading.

  An error or critical failure strains the vehicle or animal for the DC − 10, or the DC + 5 a die, on a damage card.
  On foot it's a Fortitude save instead.
- The body's checks:
  - A failed Jump skids for 1 subdual, an error leaves the jumper flat-footed, and a critical failure falls into
    the gap or lands badly. The card adds a threat's and a critical success's distance (p109–110).
  - Skydiving lands with Table 2.12's deviation and the landing's subdual, lethal and stress, sprawled after a bad
    one (p110–111).
  - Tumble goes Speed − 10, − 5 or the full Speed. An error sprawls, and a critical failure gives adjacent enemies
    final attacks (p111).
  - Failing a Swim by 5 starts the swimmer holding their breath, and Swim's threats and errors carry over in the same
    water (p119–120).
  - Smash makes an item no tougher than the smasher's Strength score save against the result, or hurts the smasher
    (p118–119).
- Ambush, quick or slow (p170). It gives the ambushers, or after an error the targets:
  - its Initiative bonus;
  - the surprise round of the next fight this scene;
  - its sneak attack dice in that round.
- DCs from the target:
  - Hotwire from the vehicle's Complexity, a new field on the vehicle sheet. An error damages the ignition (+10), and
    a critical failure bars the hotwirer (p159).
  - Installation from the Security device's Complexity. A critical success raises its Power Rating, an error pays
    for lost materials, and a critical failure leaves it broken and faulty (p159–160).
  - Detect Search by the squares inspected (p139).
  - Forecast Weather at 20, its critical failure costing 24 hours of +2 error range on Survival (p168).
  - Animal Training at the animal's Training DC. Apply teaches a trained quality, and a critical failure leaves the
    animal untrainable (p167–168, p447).
- A Disguise or Forgery result is a standing DC (p112–113, p131–133):
  - Observers' Notice/Awareness and Search/Perception roll against it, and so do Authenticate (forged items) and
    Examine Media (doctored media).
  - Tables 2.29–2.30 give the forger's knowledge to every observer, and each observer's familiarity and attitude to
    them alone.
  - A critical success adds +2 error range to those checks, and a critical failure +2 threat range.
  - Each observer's record says when they check again (1, 2, 4… hours or days). A critical failure fools them for
    good.
  - The GC rolls a check from the façade's card, aims Notice or Search at the disguised character, or picks the
    forgery for Authenticate or Examine Media.
- Cover Up (p131) spends its margin on an open Forensics task: more Challenges, a higher DC or a wider error range,
  within the book's limits. An error's sloppy effects take them away.
- Endorsement (p146–147) moves the first target's disposition toward a second character, NPCs included, for the
  mission.
- Foraging (p168) feeds the party it names. Fed members count as having eaten on the needs clock. Hungry ones heal at
  half that day, and start starving after 3 hungry days running.
- Accomplishment's Pushing Your Luck (p148) adds threat range and error range alike, up to the Charisma bonus.

## M39: Building things (built; smoke-tested in Foundry)
- Rolling a check that builds, outside a Complex Task, offers to build something from the catalog. The task card has
  2 Challenges a Caliber (1 for an item with none), each at the item's Complexity DC with its error range added
  (p128, p141, p154, p157). Large or bigger multiplies the DC, time and money (p103).
- Which check builds what:
  - Electronics Build: electronic gear.
  - Mechanics Build: vehicles.
  - Either Build check: security and tradecraft gear, and kits.
  - Fabrication: weapons, weapon and armor upgrades, armor and ammunition. Explosives and acids are Chemistry's.
  - Programming: software.
  - Super-Science: gadgets of up to 5 Mechanisms.
  - Never built: resource picks and vehicle upgrades.
- An item with no printed Complexity, such as a kit, takes one typed in the dialog.
- Each Challenge pays its Project Investment (Table 2.8) from cash on hand as it's rolled, and is refused when the
  money isn't there. The card's Apply carries out a threat or error:
  - Build and Fabrication: a threat gives back half the money (at least $50), and an error costs half again.
  - Programming: a threat halves the time and an error doubles it, with no money spent at all.
  - Super-Science: a threat halves the time. An error blows up at the builder for 1d6 a Challenge completed.
- Super-Science starts at DC 20 and reads its Complexity from the highest Mechanism (p280). Each step of extra time
  and money takes 5 off the DC and 1 off the error range (the book's DC 60 example).
- A finished build puts the item in the builder's gear, a gadget's Mechanisms in its Housing.
- A Fabrication that fails for good turns a weapon on its maker for its full damage. A failed Super-Science loses its
  materials.
- Disable, Sabotage, Mathematics and Programming checks show their investment as time only (p128–158).
- Codes (p155–156):
  - A Mathematics check offers to start a code card, with the computer used. Its maker sets up new Challenges or
    tries the last one again, each check after the first adding 1 to the error range.
  - A result of 20 or less, a critical failure, 10 Challenges or the maker stopping ends the code. A threat narrows
    the next check this scene, an error widens every later one, and a critical success sets up two Challenges.
  - The finished code joins the world's codes, and its maker gets it as Tradecraft gear. Its Power Rating and
    Decipher Challenges are the Challenges set up, its DC the lowest result, and its error range half the Challenges.
- A Decipher check offers to crack one of the world's codes as a Complex Task, each Challenge taking Table 2.16's
  time for the computer used (p113).

## Planned: the October 2026 gap audit
A second audit after M36 checked every check in `module/rules/checks-table.js` for a DC source and an Apply, and
Chapters 4–7, the data flags and the packs against the code. 55 of the 100 checks carry out their result. The rest of
the gaps are mostly data: rules that are only notes on feats, class abilities, origins, gadgets and vehicle upgrades.
The milestones below are in the suggested order; all but M44 are built. Check every number on its page
before encoding it.

### M40: Talents and Specialties as data (built; smoke-tested in Foundry)
- Talents and Specialties carry rules, as feats do: their buttons and reminders sit above the feats, and their uses
  count by session or mission (p20–28).
- Once or twice a session, an origin improves a targeted non-villain NPC's disposition 1 grade with no check, within
  Charm's limits (p459).
- A free hint goes to the GC as a card: given, it earns the GC no dice; refused, it gives the asker a bonus action die.
  Snoop's Intuition asks the same way.
- Veteran, Contract Professional and Geek make a Request (any type, Resources, Electronics) once a session with no
  action dice. The Reserve pick is still spent.
- Privileged, Celebrity, Clergyman, Playboy and Rescuer take their named pick once a mission, and a Tribesman a
  Caliber I or II melee weapon. No die, check or pick is spent, and the item goes back with the mission gear.
- Persistent retries a check free of its Retry penalties, as many times a session as its starting action dice.
- Serviceman, Soldier of Fortune and Warrior attack better with Suppressive Fire, Autofire and Pummel. A Tribesman's
  Defense rises while Fighting Defensively. Hunter, Spiritualist and Stranger raise their thresholds.
- Instructor's bonus counts on directed checks it tutors and team checks it makes. Student's synergy from a
  cooperative or directed check is higher.
- Caustic's verbal Cheap Shot, Suit's free bribe, Grifter's +4 to a random possession roll and Special Ops' shorter
  trip are each once a session.
- Reliable and Rowdy pick another class skill at Career Levels 4, 8, 12, 16 and 20. Level mode asks for it in the
  skills step, and it prices only that level's ranks and later.
- Clergyman's religion and Test Subject's approval and NPC qualities stay with the GC. Financier's +20% came with
  M41's cashing in.

### M41: Wealth and standing (built; smoke-tested in Foundry)
- Spend Reputation or Net Worth (Table 4.6, p223), from the Wealth panel or the Reserve:
  - a gear pick costs 2 Reputation or $100,000 a Caliber, up to the mission's Caliber and a Faction's Tools;
  - one agent pays it all, from what they have, with no check or dice;
  - it arrives in Table 4.5's time, and the GC's "Deny and refund" gives the cost back.
- Cash In (p222) takes Wealth points as before, and now also positive Reputation ($5,000 a point), positive Net
  Worth (a tenth of it) and Reserve Common Items ((1d20 + Wis) × $25 each). The money joins the cash on hand.
- Financier's 20% more (p25) is a rule now. It applies to Reputation, Net Worth, Reserve Common Items and a Request
  for money.
- Sell (p222–224) starts a Streetwise/Haggle check as the seller, from a starting price that drops to 3/4 or 1/4 for
  a quick or rushed sale. When the deal is made, the item goes, and:
  - the home costs 1/3 of the Wealth points in Lifestyle, the personal vehicle 1/4;
  - every 3rd Possession and 5th Common Item sold in a mission costs a point of Possessions;
  - mission gear and mission Common Items cost Reputation or Net Worth (p224), charged when the mission ends.
- Move Wealth (p217) gives 1 point to a statistic for 2 from another, between missions. The point lost stays lost.
- The GC panel lowers the Caliber as well as raising it (p223). Gear picked at the higher Caliber stays within
  limits, while Requests and Reputation picks reach only the lower one.
- A scene the Caliber rose in ends with a gear swap card (p224, p400). Each agent's owner may turn in mission gear for
  a new pick from its category, at no cost and with no check, before the next scene ends.
- Teammates may pay a Request's dice (p221). Each one's player is asked and pays from their own agent, and a refusal
  calls the Request off. The dice paid must now come to the Caliber.
- Left to the GC: the home's street value and a Common Item's (Table 4.1 gives none), and adding the item a Request,
  Reputation pick or swap brings to the sheet.

### M42: Gadgets, vehicle upgrades and qualities as data (built; smoke-tested in Foundry)
- Gadgets (p280–283):
  - Mechanisms in one Housing make a gadget. Its Knowledge DC follows Table 4.66, less 2 a Mechanism after the first,
    plus Disguised gadget. Its Damage save is the Housing's, plus Durable gadget and Damage save boost.
  - Each failed Damage save loses a random Mechanism, and the Housing goes with the last.
  - What's chosen at the request is picked on the Mechanism's sheet: an attribute, skill, damage type, check, item or
    sensors.
  - † Mechanisms work only while on, and switching one takes a half action.
- Mechanisms that now apply:
  - Attribute, skill, Defense, Speed, resistance and result cap boosts.
  - Attack, with cone and radius blasts that destroy the gadget.
  - Healing, Regeneration, EMP and EMP hardening, Skill check (Power Rating × 4, no cap) and Self-destruct.
  - Invisibility, Silence and Sensor mask, which act on other characters' checks and security sensors.
  - A miniature gear pick takes +15/+2 Complexity, half weight and battery, and +5 Recoil in a smaller Housing.
- Vehicle upgrades and qualities (p247, p294–299):
  - The 33 upgrades of Table 4.28 change their vehicle: Ratings, MPH, fuel, Damage save, qualities, firmpoints and
    hidden turret hardpoints. Ones that don't fit are warnings.
  - Weapons go on mounts by Size, hardpoints and firmpoints, and the system refuses one with no room. A hardpoint-mounted
    weapon takes 1 more hardpoint for each full reload installed with it.
  - An acceleration boost rolls and fades on the vehicle sheet.
  - The untrained Maneuver penalty now applies.
  - The qualities that had no code change Maneuver checks, error costs, crashes, damage results and checks from
    aboard.
- Weapons (p291, p299–307, p314–323):
  - Anti-aircraft fire (AIR) ignores an aircraft's Acceleration Defense bonus.
  - An upgrade for TBR weapons warns on a weapon without the quality.
  - Towed and tripod mounts cost 25% and 10% more.
  - Launchers' Standard Attacks take a full action, and mortars and rocket launchers take −3 an increment past the
    first.
  - Grenades are readied one at a time and used up.
  - Darts and shuriken make 2 or 3 attacks.
  - A net holds, a bola trips, and caltrops leave a Region that saves its walkers.
  - Low-explosive, non-lethal and shot ammunition apply.
- Left to the GC:
  - Gadgets: Flight, Incorporeal, Burrow, Hologram, Hidden compartment, Incinerator, Chemical transfer, remote and
    voice control, X-ray vision, Weather control, Proteus, Media-safe, Ahead of its time and Upgraded.
  - Vehicles: comfortable, dual controls, life support, sensors and the like (reminders on the sheet).
  - Weapons: backblast, tracers, white phosphorus and picking caltrops back up.

### M43: Resources, NPCs and covert gear (built; smoke-tested in Foundry)
- The npcs compendium gains an Animals folder with the 26 sample animals (p458; the roadmap said 25) and a Crews and
  Drones folder with the security drone (p285) and the vehicle crew member (p291). `npm run parse -- --only npcs`
  makes them. The stat block reader takes a heading with no XP, "Competence: —", the polar bear's "Achilles heal" and
  a fleet or sluggish limited to a movement mode ("on foot" moves Speed; "when swimming" doesn't). The book's own
  slips are kept and flagged on the sheet: four animals have Int above 6, three have too many skills, and the race
  horse's fleet passes 60 ft.
- The people resource picks send (module/actions/companions.js): a Trained Animal within 10 XP a point of Power
  Rating, which learns a trained quality if it has none; Civilians (4d6 × 5 or × 10, Tier I); a body double or clone
  (Tier II bystander) of the character targeted, the clone with their attributes; a Translator (Tier I academic with
  2 Cultures focuses); Medical Assistance (a doctor of the Power Rating in Tier); and a Manhunt's police detective of
  the Caliber in Tier. Each comes from the compendium, beside its owner's token, owned by the owner's players.
  Civilians and a translator leave at the scene's end or once one goes down, fails a Morale check or takes a critical
  injury; a doctor after 24 hours or at the team's next combat; the rest with the pick that sent them.
- The other text-only picks (p284–285): Hospitalization admits a character, who heals at least at double the natural
  rate there (read from "see page 333", the Treatment rate); a Work Group delivers a result taken 20 at 5 a point of
  Power Rating, in twice the time; Smuggling says whether an item gets across (Restricted counts a Caliber higher, a
  Restricted Caliber V item needs the pick bought with standing); Reconnaissance rolls Search/Perception from its
  photographs at −6, −3 or 0; a Phone Line Trace rolls its Investigation (Int) checks at DC 20 on a computer of the
  Caliber, narrowing the call from a continent to the phone; the GC shields a Cell Phone Dump's target for 2 action
  dice and the pick comes back; an Unmarked Weapon strips one weapon it covers.
- An owned vehicle calls its skeleton crew (p291): Tier I vehicle crew members, its first Occupancy less 1 for a
  Possession (or Lifestyle vehicle) and less the team for mission gear.
- Covert gear (p285–290): a Security Device pick sets up any device whose XP multiplier is no more than half the
  Threat Level, at the pick's Power Rating, where its owner stands. It catches everyone but the players' characters,
  the team sees its area, and NPCs' checks find, disable and open it. A Drone pick brings the Tier III security drone.
  A Poison pick's 3 doses go into the character targeted, and its 3 antidotes cure that poison alone. The GC looks
  into a cover identity with a Complex Investigation/Research Task (Challenges = Power Rating, DC 10 + 5 × it, less a
  dossier's Power Rating), which blows it once complete. The book's "blown" paragraph says DC 5 × the Power Rating;
  the identity's own description is followed.
- NPC qualities (p448–449): burrow shows what the animal tunnels through, and a burrowing move must have the quality
  and can't be a Run (a player is stopped, the GC told); extended training's choices give weapon proficiencies (which
  count for a non-combatant) and Drive focuses; augmented's fitted items, named by its entries or marked fitted, are
  readied as a free action and can't be disarmed; an NPC in its alternate identity raises the DC of Notice/Awareness,
  Search/Perception and Investigation/Research checks aimed at it by 10, and its sheet notes the 2 rounds to change.
- Left to the GC: what a corpse is used for, the civilians' focus and a translator's help, a dossier's other effects,
  the manhunt itself (started from the Dramatic Conflicts window), boarding a skeleton crew, and moving a device's
  area from where its owner stood.

### M44: Feats and class abilities, second pass (built; smoke-tested in Foundry)
The 102 feats and 109 class abilities whose rules were all notes are written as rules where the engine can apply them,
with new engine pieces where several share a mechanism. What's still the GC's stays a short note.
- How checks roll:
  - Two-Faced, Keen and Cultured make Bluff or Notice checks active. Eye for Detail, Go Native and Filed in
    Triplicate roll twice and keep the better, with both rolls on the card.
  - Tracking Basics and Mastery, Attention to Detail, False Start and Hyperconscious open, widen or retime taking 10 or
    20. Attention to Detail also lifts the result cap and lets secret checks be Cross-Checks.
  - Bookworm, Charmer, Hard Core and Friends in Low Places shorten a check. Short Con and All the Right Questions trade
    error range for time, one box a stage.
  - Forensic Genius, Tracking Mastery and All the Right Answers cut a Complex Task's Challenges, to 1 at least.
  - Interpreter and Trust Me… roll for the team when their bonus is higher. Generous boosts a teammate's roll with the
    Pointman's own die, Calculating raises a boost's lowest die, …I Know What I'm Doing rolls a bonus d10, and School of
    Hard Knocks gives a die when an opponent activates the holder's error.
- Checks aimed at a character read that character's rules: Face in the Crowd, Plausible Deniability, Zeroed, Traceless,
  Silver Tongue's Sense Motive, and 100 Moves Ahead's passive checks with a smaller threat range.
- Synergy: Faceless, Polyglot, Silver Tongue, Traceless, Ghost Basics, Forensic Genius, Tracking Basics and Professional
  Driver lend 1 per 5 ranks of their skill. Ph.D. gives half its skill's ranks to Knowledge checks about it.
- Hiding: the Ghost and Mingling feats change Table 2.25's rows. Stealth in a crowd gains its Size Rating as synergy, and
  a big enough crowd, cover or home turf leaves a character who escapes every observer invisible. Concealed Carry
  shrinks stashed items 2 Sizes.
- Dispositions: No Hard Feelings makes worsening shifts a grade smaller and, at its second stage, undoes them at the
  mission's end. Doublespeak shifts a targeted NPC toward the whole team for the scene, either way, for an action die.
- Combat actions:
  - Feats that make an action cheaper are charged that way as it's taken, once a round, at 2 to 1 where the book says:
    Containment Mastery, Fire-Team Basics, Tac-Squad Basics and Mastery, Horde Mastery, Executioner, Merciless, Quick
    Draw, Tactical Advantage, Alpha Strike, Nimble and Wily.
  - Fire-Team Supremacy, Mobile Offense, Opportunist and Trigger-Happy are buttons for a final attack, which now works
    with any weapon.
  - Tactical Advantage counts the side double, Ten Against Ten Thousand can't be outnumbered or flanked, and flat-footed
    characters now count toward numerical advantage. Horde Basics, Portable Cover and Tac-Squad Supremacy give the side
    cover or flank opponents.
  - Stratagem raises the side's Initiative Counts each round, Hot-Blooded gives dice as a fight starts, and Containment
    Basics keeps an ambush's sneak dice 3 rounds longer.
  - Fan Service may Feint and Divert with Impress, Glint of Madness's Threaten deals stress, Expert Disarm loses safely,
    and Combat Mobility moves away from adjacent opponents.
- Attacks and damage:
  - Cheap Shot deals the weapon's maximum on a threat not activated. Fatal Attack is a 1-die trick whose Fortitude save
    drops the target to −9 wounds. Million Dollar Skill rolls twice. No Quarter trades sneak attack dice for threat
    range, and Whack keeps a subdued target flat-footed.
  - Uncanny Dodge keeps the Dex bonus while flat-footed and stops flanking (Triggerman, Explorer, Intruder). Fleeting
    Shadow adds the base Reflex save against a flat-footed attacker.
  - Juggernaut turns half the damage past DR into subdual, and Must Complete the Mission nauseates instead of stunning
    and stays conscious at 0 wounds.
  - Gunplay and Watchful raise the Initiative Count; Both Guns Blazing lifts the two-weapon and final-attack penalties
    with handguns.
  - Fall Guy and Spider Mastery cut falling and collision dice, Quick Healer heals twice as fast, Wuxia jumps farther
    with no height cap, and Spider Basics climbs with no kit and no Hands-On or Vision penalty.
- Vehicles and chases:
  - Death Ride's DR and staying up at 0 wounds while driving; Demolition Derby and Duct Tape and Bubblegum on the
    driven vehicle's saves and collisions; Get Radical!'s stunts and halved falls; Simulator Jockey's drones.
  - Dash, Lane Dancer, Mount Up, Wave Runner and Wind Rider read tight Room as close and close as open, in a chase and
    on the Maneuver table, with +2 synergy on Crisis checks. Need for Speed drops the speed row.
  - Conflict moves from the sheet: Driving Instincts' call, Photo Finish, Ghost in the Machine and Shortest Way to the
    Heart. The Great Escape ends a chase at resolve. It's All Relative and Soup Her Up work on the driven vehicle.
  - Skill checks now know their conflict's role and prompt, and checks outside a conflict no longer ask its boxes.
- Building:
  - The 15 Contacts feats add their favored associate from a button, and the sheet warns until it's there. Connected
    finds an acquaintance for an action die and 1d6 hours.
  - Bonus skill points (Training, Evolved Mind, Hyperconscious, Field of Expertise) buy a rank a point at any level.
    Evolved Mind makes every skill a class skill, Candidate raises the two lowest scores, Depth of Study gives a forte
    pool, Unlocked Potential warns until its skill is raised first, and Trouble Magnet adds a Subplot and requires one.
  - Feats an ability names an option for (CSI, Mark of a Professional, Practice Makes Perfect) take it as they're added.
    Field of Expertise picks its key skill once.
  - Lent feats: Professor and Trailblazer lend feats for the session, and Fire Team gives the side Autofire feats each
    fight.
- Gear:
  - Electronic Warrior's signals, Mother Hen's Possession saves, Trap Master's devices and traps, Micro-Miniaturized's
    Housings, Living Cipher's and Cryptographer's codes.
  - Custom 'Ware and Perfect Cover boost a computer or cover identity for the mission or scene. Usual Suspects hands the
    team linked cover identities, Permanent Record strengthens the investigator's dossier, and Eye in the Sky takes its
    keyhole each mission.
  - M41's Request check reads Priority Request's and Local Hero's bonuses, rolls Halls of Power's spent dice into the
    result, offers Total Control's Caliber V, sets a lower code or software DC for Master Key and Cryptographer, and sells
    Technophile's success for a die (its Gear checks too).
  - Gear picks: Extra Gear's pick, Favored Gear's Possession, Utility Belt's Reserve items. Heavily Armed, Gear Prep,
    Custom Ride and Cutting Edge choose a pick 1 Caliber higher, a new pick mode, which at Caliber V gives the starting
    action dice in upgrades.
  - War Chest rolls dice for $500 × the total, for the team too from Level 7. Career Agent's reward comes at the
    mission's end, Shadow Cabinet halves exposure, Circumstantial Evidence uses a cover identity as legal immunity, and
    Improved Fortune adds the team's session dice.
- Left to the GC, wholly: Talented, I Can Swim, Secret Weapon's pick, both Cross-Class Abilities, Animal Partner,
  Personal Lieutenant, Security Detail, Edison, Containment Supremacy, Undermine, Blood of Heroes, Cyclone, Take the Hit,
  Bamboozle, Professional Courtesy, Hostile Negotiator, Terminally Harmless, Persistent (Advocate), Long Con, Assistance,
  Brain Trust, Fortune's Fool, Tough Luck and Bait and Switch. `tests/rules/feats/m44-lead.test.js` lists them. Many
  others keep a note for a part, such as line of sight, who can see whom, or Total Control's Caliber rise.

### M45: Dramatic Conflict leftovers (built; smoke-tested in Foundry)
- A hack names each side's computer item: the roller's best working one, or the GC's pick in the drawer. Its Power
  Rating is the side's, and back doors are left in it.
- Core commands on the agents' computers and software (p375–376), from the computer's sheet, the tracker or the
  Intel window:
  - the owner purges it, powers it down or up, and deletes what was uploaded to it;
  - a hacker who wins the hack owns the system until it's hacked back, and may upload, run and delete programs,
    purge it or power it down at will;
  - the Core Command Advantage gives that many commands this round, never a purge or power down. Seize Control runs
    or stops a program, and a failed Probe check gives 1 command of any kind.

  An upload takes the Complexity DC over the lower Power Rating in full rounds. A Virus run there infects the
  computer. A purge takes 1 minute + 1 per stronger foreign program, and clears the viruses, uploaded programs and
  back doors. A powered-down computer stops its programs and runs none until its owner powers it up.
- An Access Point (p379) starts its holder's hack on the organization with Internal Access, from a terminal at the
  system's Power Rating − 2 (p374). When the hours run out, the hack goes on with External Access. The hours not
  spent stay for another hack.
- A passed Conspiracy check (p379) has the GC pick the organization's standard characters it turned. Each turns
  neutral toward the Predator's agents, and can't join a combat or a chase this mission.
- A Prey who holds out (p372, p376, p381) bars the brainwasher and their group from that Prey, the hacker from that
  system, and the infiltrator from that organization, for the mission. The GC can lift a bar in the Intel window.

## Planned: the late October 2026 gap audit
A third audit, during M44, checked each chapter in `docs/rules/`, the packs and the code's health. Every gear table,
Table 5.15 action, NPC quality and campaign quality has code, and the npcs pack matches the book's stat blocks. What's
left is mostly rules that are still notes. M46–M49 touch none of the files that M44 and M41 are editing, so they can be
built alongside them. M50–M53 wait for those milestones to land. Page numbers are PDF pages; check every number on its
page before encoding it.

### M46: Conditions, second pass (built; smoke-tested in Foundry)
- Checks and actions conditions rule out (p343–344):
  - mute bars Language checks, and nauseated bars Concentration checks and allows 1 final attack a round;
  - enraged and frenzied bar Tumble, Concentration and Language checks, and Fight Defensively, Regroup, Refresh and
    Withdraw (the book adds Regroup and Refresh to the audit's list);
  - entangled, and so bound, bars Jump and Tumble checks, which the system had missed.
- Any damage wakes a sleeper and breaks a fixation, and a passed Notice/Awareness check wakes a sleeper too (p343–344).
- Stunned and terrified characters drop what they hold, and can't draw while it lasts (p344).
- Calming: as a character becomes enraged, frenzied, fixated, frightened or terrified, a card says what that does.
  Its button rolls another character's 1-round Tactics (Cha) at DC 20 (30 frenzied) to calm them, Tactics (Cha) at
  DC 30 to distract the fixated, or 1-minute Impress (Cha) at DC 20 to pacify the frightened. Passing ends the
  condition (p343–344).
- Enraged, frenzied, fixated, frightened and terrified end with the scene. With the new `mapReadingSight` setting,
  walls decide who's in sight:
  - an enraged character passes out after 5 rounds with no opponent in sight;
  - fixation ends after 5 rounds without its source in sight, and fear after 10 (p343–344);
  - fearsome's fear now knows its source, as captivating's fixation did.
- An enraged character's attack (p343–344):
  - a player is stopped from dealing subdual damage, Fighting Defensively, or taking a feat's tradeoff penalty;
  - with the map read, they must attack the nearest opponent it doesn't ignore (dying, helpless, sleeping or
    unconscious), or when frenzied the nearest character;
  - the GC is warned and may go on.
- An invisible character whose last action of the round was a move of 5 ft. or more is hidden from everyone as the
  next round starts, and a skill check aimed at an invisible character is made as if blinded (p344).
- Buried (p342): the air lasts 2 × Con minutes, then the character holds their breath and suffocates (p351). Smash
  offers "Dig out" for each buried character on the scene, and "Dig yourself out" at −8. The GC gives the rubble's
  Damage save bonus, and a failed save frees them.
- Left to the GC: "touched" waking a sleeper, which attack is the most damaging, an enraged character's Run when no
  one is in reach, a fixated character's move toward their focus, and invisibility lost to cover or a disturbed
  surface.

### M47: Subplots in play (built; smoke-tested in Foundry)
- Compulsion and Fear (p56–57), in `module/actions/subplot-play.js`:
  - The Dossier rolls the Will save at 10 + the Threat Level. The first save of a mission means the focus turned up,
    so it activates the Subplot for the GC's die, outside the activation limits.
  - Each passed save counts toward the 10 needed. A critical success counts too and makes the character immune
    until the mission ends, so no more saves are rolled.
  - The card's Apply frightens on a failed Fear save, or terrifies on a critical failure. A failed Compulsion save
    gives an effect for the rounds the save missed by (minutes on a critical failure). It says the character acts
    only for the focus, at twice the time, and Foundry ends it.
  - These saves threaten on a 20 and err on a 1, though saves otherwise can't (p349): the Subplot names their
    critical results.
- Debt (p57): an active Debt deals 2d4 stress at each scene's end. The GC's "Send the collectors" makes 2 Tier II
  thugs from the sample thug beside the agent, 1 more or 1 Tier higher a die (5 thugs, Tier IV, 4 dice at most). The
  Award completes it when the cash on hand covers career level × $50,000 (scaled by historical money).
- Discredited (p57): choosing it on the Subplot's sheet, or its Dossier button, asks for the fall: at least 10
  Reputation or $500,000 of Net Worth in $50,000 steps. That's charged at once, with the standing before it as the
  target. The Award completes it once the standing is back, this mission's reward included.
- Activating Wanted (p61) posts the GC a free Wanted event aimed at the agent. Activating a Nemesis or Impending Doom
  (p57, p60) posts its surprise dice, 1 and 1 a mission since the first. Only that note's Surprise Chase and Surprise
  Combat buttons spend them, and those events cost the pool nothing.
- The GC's "The nemesis" makes him from a sample special NPC at Tier III, a Tier higher every 3 missions active, and
  brings the same NPC up to his Tier later.
- The Intel Phase (p219, p400) is a flag on the mission ledger:
  - New Mission starts it, and the first End scene ends it. The GC dice panel has a box for it.
  - Only during it may the GC add qualities for dice (p400), bring Under Review (p406), or activate or raise Subplots
    (p55). Lowering a raise and a Compulsion's or Fear's own activation come at any time.
  - After it, the gear picks say gear comes by Request check, and a player's cakewalk picks are locked (the GC can
    still change them).
- Left to the GC: when collectors arrive and their weapons, a nemesis built as a full special character, whether a
  nemesis' death completes the Subplot, an Impending Doom's contagion or deadline, and Discredited for an agent made
  in the builder (charged from the Dossier afterwards).
- Romance (p60) came in M50, as a lasting seduction.

### M48: What skill checks do V — talking across lines (built; smoke-tested in Foundry)
- Mediation (p147): rolling it asks for the two sides from the NPCs on the scene. A side under 10 people makes one
  team Resist Manipulate check at its best member's bonus; a side of 10 or more is a crowd at its Personnel Rating
  (Table 2.7). The GC rolls each side from the card, and the higher result (+1 to a side with the higher bonus) becomes
  the DC, so the mediator must beat both. The talks take 15 minutes, or a crowd's bonus in hours. The Apply halves
  that for a threat and quarters it for a critical success, and reports the joint action, informers and bars.
- Innuendo (p160–161) is a new kind of group check: the lead sends, the others receive, and all roll Sense
  Motive/Innuendo against Table 2.42's DC and error range for the message picked. Once everyone has rolled, the GC alone
  is told who understood, who only noticed (the sender failed), who missed it, and how a garbled message came out. The
  GC may spend 1 action die to add an NPC (in the sender's sight, when walls are read) who understands on a success.
  A threat keeps its result for the next minute with the same people, a critical success for the scene: the new card
  shows it kept, and that taker doesn't roll.
- Communication (p125–126): NPCs gain a home region, which counts as a Cultures focus. A Language-tagged check aimed at
  someone sharing none of the roller's focuses ticks the dialog's Language box and offers a Communication check from
  its card. That check reads Table 2.27 from the message and the listener's region. A threat makes it one grade
  quicker; a critical success finds a rhythm, so no more checks with that listener this scene.
- Sports (p119): a threat moves each onlooker the GC ticks one grade toward the player and their team, until the scene
  ends or a Sports check fails; an error one grade away, until one succeeds. A critical failure injures for 1d8 per die
  spent on it (4d8 at most).
- Optional, behind the Linguistics world setting (p126): agents and NPCs record languages; an agent starts with Int
  bonus + 1. A Linguistics check, once per language, reads the Linguistics Table. A success gets by for the scene, a
  threat for the mission, and a critical success learns it for good. An error garbles the character's speech in it for
  the scene, a critical failure for the mission. With the rule on, characters who both record languages share a
  tongue only through a matching language.
- Left to the GC: wording garbled messages, whether a request involves a crime, monologue lengths, and which onlookers
  watched a game.

### M49: Gear in the field (built; smoke-tested in Foundry)
The audit's page numbers for this milestone were Table pages; the rules are on p227, p279 and p285–321 (PDF).
- Readying a weapon (p318–321), as rule data on the upgrades (`readyTime`, `readyCount`, `firstReadyCount`):
  - a holdout holster or sheath, or a concealment case, takes a full action, which is never the free Incidental draw;
  - a concealed holster or sheath costs 2 Initiative Count each draw;
  - a tactical sling (+4) or custom grip or handle (+2) adds to the count the first time it's readied each combat,
    which the combatant's `readied` set remembers. The custom handle's +1 to resist a Disarm is a rule too.
- Holster and sheath Notice/Search DC increases (+1, +2, +4) are asked-for modifiers to Sleight of Hand/Stash Item.
- Seeing in the dark (module/rules/field-gear.js `lightThrough`), for map reading's light penalties:
  - night vision sights and goggles negate faint light only; they shut down in twilight (dim) and need some light (p319);
  - thermal sights and goggles negate all darkness against characters, so a Vision check gets it only when it's aimed
    at one (p321);
  - a weapon's sight counts for its own attacks. Goggles count while switched on, with the optics ticked on their
    sheet (night vision, telescopic, thermal; p279).
- Armor under clothes (p227): worn armor records what's over it (clothing, an overcoat). Partial armor needs clothing,
  moderate an overcoat, full can't hide; "D" is disguised, "obvious" and "as clothing" can't be hidden. A Notice or
  Search check aimed at a wearer of hidden or disguised armor gives the GC a button that compares it with each DC and
  whispers the result.
- The gear sheet's "In play" part (module/actions/field-gear.js):
  - atropine stabilizes the dying, a blood expander stops bleeding, a liquid skin patch heals 1d6 vitality (1d4 after
    the first that scene on that character); each takes 1 half action, on the target or the owner (p285);
  - acid makes a damage card, 1d6 a Power Rating, AP twice that;
  - the grapple gun fires (1 full action, 1d20 + base attack + Dex + Size against DC 20), reels in over 2 full actions
    (1 for the winch), and the winch hauls 25 ft. a round;
  - the flare gun spends a shot; at night it lights a 250 ft. square as daylight for 10 rounds where it's aimed, and it
    always signals at DC 20 by day or 15 at night.
- Armor (p286–287), as rule data: a red man suit spares the 1 subdual DR leaves against melee and unarmed attacks, as a
  crash rescue suit does against fire and heat; a flotation vest keeps its wearer from sinking on a failed Swim and
  starts Table 2.24's load row 50 lbs. lighter; a military flight suit adds its wearer's Con modifier to a tied chase
  Maneuver check while piloting an aircraft.
- Heavy weapons: a bipod makes Brace free while prone or on a flat surface (p318); a heavy machine gun fires only
  braced on its tripod or installed in a vehicle (p313); the L-16A2 and M224 mortars are taken apart and assembled a
  half action at a time (10 and 6), and can't fire apart (p317).
- Left to the GC: the tactical holster's −4 to take the weapon without consent, the concealment case found only on a
  critical success, swapping a day/night sight's eyepieces, a thermal sight blocked by 2 in. of cover, the flare's
  light by day, and the antibiotic, antivenin and stimulant shots.

### M50: Conflict leftovers II (built; smoke-tested in Foundry)
- Chase Attack and Defense (p369) give their bonus, threat range and error range against the other chase
  participants in combat, for 1 full round. The tracker's board shows them.
- A brainwashing's failed Crisis save (p372) deals 1d3 temporary Wis and 1d3 temporary Cha to whoever failed it.
- Convert (p379) gives a round of the organization's seduction of the infiltrator each time it's chosen. The
  organization rolls 2 × its higher Image or Tools for every check. Between rounds the seduction waits. If the
  organization wins it, the infiltrator serves it for the mission, with a Will save to break free at each scene's
  end. The infiltration's end ends it.
- Showdown (p380) and Confront (p387) start a fight that holds back the next round. The GC picks a Showdown's special
  NPC and minions, a Confront's Prey springs a quick ambush, and a combat is made from the fighters' tokens. The
  combat's end, or the GC, settles it:
  - a Showdown survived adds 2 to the Lead, and one lost hands the Prey the infiltration;
  - a Confront goes to whoever put the other down.
- A Raid, a lost Showdown and a failed late return (p379–380) give the Prey dice as many as the Lead. A GC note spends
  them only on a Surprise Chase, Surprise Combat or Wanted event on the Predator.
- Free Time's late return (p379): the Intel window rolls the Bluff check, and a failure unmasks the infiltrator.
- Interrogation endings (p384): a Predator's win starts a later interrogation of the pair 2 lower. A Prey's win bars
  that Predator from that Prey for the mission, as a seduction's does (p390).
- A chase alongside a combat (p367) leaves its drivers, pilots and runners 1 half action. Smash comes from each side's
  altitude: only a powered aircraft 200 ft. or more above the other side gets it, a point for each Lead point's
  distance. Smash changes in play move the altitude.
- Romance (p60): the Dossier's GC button plays the seduction's round each mission the Subplot is active. The agent's
  win completes the Subplot, and a loss fails it.
- Left to the GC: a pilot's multi-tasking with vehicle weapons (built in M121), the mastermind only after a transfer
  to the HQ, a Showdown's location, a Confront's Possessions only, a Raid's escape and a converted infiltrator's
  service.

### M51: Size, villains, drain and Knowledge (built; smoke-tested in Foundry)
- Size gives Reach (Table 5.13, p351, `sizeReach` in module/rules/combat.js): Tiny and smaller reach only their own
  square, Small and Medium 1 square, Large and Huge 2, Gargantuan and Colossal 3, Enormous and Vast 4. The attack, the
  targeting readout and Melee Range read it, with the reach quality on top. Tokens sharing a square are 0 ft. apart.
- A henchman's or mastermind's threat range cut and extra activation dice apply to skill checks aimed at them, not
  only attacks (p449–450, `villainCheck`). The card says what changed. A skill check's threat range starts at 20, so
  usually only the extra dice show.
- Drained (p342–343; module/rules/drain.js, module/actions/drain.js):
  - the status and a stored count of levels move together. The status arriving (Table 5.8's fifth threshold, or by
    hand) drains the first level, the GC's "Drain a level" header control drains more, and taking the status off
    gives every level back;
  - an agent forfeits the latest Career Levels, never the first: their class levels, vitality, skill points and ranks
    wait for recovery, and the feats past the lower level's allowance lapse, the latest taken first;
  - a special NPC's Threat Level drops instead; a standard NPC loses a quality the GC picks, and each grade drops by 1
    (never below I). Its XP reward stays;
  - resting no longer takes drained off as stress falls (Table 5.8's footnote, p341);
  - End Mission posts a card for each drained character, whose button rolls Resolve (Wis) at DC 15 + 5 a level once.
    Success recovers the latest level, a quality with it.
- Knowledge checks (p101, module/rules/knowledge.js): the dialog asks what the check is for (a question, finding the
  way, another task). The card gives Table 2.6's relay time, a critical success's extra questions, shortcut (10% a die,
  to 60%) or increments, a critical failure's false information (−2 a die) or wrong turn, and whether it may be
  retried.
- A Complex Task can have a time limit on the game clock (p102). Each check starts when it's rolled, or once the one
  before is done, and takes its row's time. A check that would end after the limit, or the clock passing it with the
  task unfinished, fails the task. The card shows the time left.
- Left to the GC: which checks rely on false information, the travel time a shortcut cuts, a drained character's
  other options gained with a level (Interests, proficiencies), and which feats a drained level gave when their
  order isn't known.

### M52: Gear fit and the loadout (built; smoke-tested in Foundry)
New code is in `module/rules/gear-fit.js`, `module/actions/gear-arrivals.js` and `module/actions/pick-items.js`.
- Fit (Tables 4.60, 4.62, 4.80, p317):
  - The loadout and Modify read each upgrade's and ammunition's Available For: the weapon's kind, the qualities it
    must have or lack, hands, Size, feed, fire modes and error range. Every entry in the packs is read; "special" and
    blank ones aren't checked.
  - No weapon upgrade goes on an explosive or a grenade, missile or rocket launcher. Their ammunition and detonators
    still do.
  - Each firearm location takes 1 upgrade. A weapon also takes 1 barrel upgrade, since Table 4.60 prints "barrel" as
    a location. NUL's flexible underbarrel can take a rail upgrade.
  - Modify only offers upgrades that fit.
- Scaled melee weapons (p302): a weapon sheet's Scale select.
  - Small: Size −1, a threat range of 19–20 or wider narrows by 1, and damage loses 1 from a flat bonus or else steps
    its die down. 2d6 becomes 1d12, as the book says, and 2d4 becomes 1d8 to match.
  - Large: Size +1, the die steps up (the book's 1d4 to 2d4 and 1d12 to 2d6+1), and it costs 1 more upgrade.
- What comes with an item: its `includes` are found in the compendiums by their words ("2 racing helmets" finds
  "Helmet, racing").
  - They arrive with the item, cost no pick, aren't held to the Caliber, and go back with it.
  - A vehicle upgrade among them is installed in the vehicle.
  - What no compendium holds (Common Items, a choice of poison, champagne) is named on a card.
- `perTeam` vehicle picks come as many times over as the team has agents.
- A vehicle actor's Size column sets its token's footprint, and a new Size resizes the tokens already placed.
- Weight (p287, p318–321): heavy barrels, sawed-off shotguns, synthetic stocks and Weight reduction change their
  item's weight, rounded as the book says.
- Modify's card gives the table's install time: the vehicle kind's for a vehicle upgrade, and 1 hour for armor that
  prints none.
- Custom grips, custom handles and ergonomic stocks are fitted to whoever installs them. Their bonuses are for that
  character, and anyone else takes the penalty. The upgrade sheet's "Fitted to" shows whose it is.
- A restricted item's sale asks where it's sold, and the card says when the sale is illegal (p227).
- Personal tailoring costs half on a Tuxedo liner, rounded up (p287).
- A granted Request, a Reputation pick and a gear swap card have "Add the Item". It picks from the compendiums and the
  world's items in the category, at the Caliber or lower (a kit from any category). Denying a Reputation pick removes
  the item it brought.
- Left to the GC:
  - waiving the Large weapon's extra upgrade;
  - the underbarrel weapon footnote (which upgrades it shares with its rifle);
  - what an illegal sale brings down on the seller;
  - Weight reduction's 5 ft. off a Speed penalty.

### M53: Vehicle, gadget and senses leftovers (built; smoke-tested in Foundry)
The audit's pages were off: fuel is on p227, the drones on p294 and p297, their signals on p278. New code is in
`module/actions/vehicle-travel.js`, `module/actions/drone-links.js` and `module/actions/grapple-gear.js`.
- Fuel on the clock (p227):
  - as the game clock moves, each moving vehicle burns fuel for the time at its speed: an hour an hour at or under
    cruising MPH, 2 above it. One in a chase, or on a scene with a combat under way, still burns a minute a round
    instead. Fuel burned keeps fractions, so short ticks add up;
  - the R/F column's days, years and a dragster's rounds (p239) now read as hours. A ship's "60 days" used to read
    as 60 hours;
  - the vehicle sheet's Travel asks for the time and MPH, sets the vehicle moving and moves the clock on (a player's
    journey goes to the GC). The card gives the miles and the fuel burned and left.
- Drone links (p294, p297, p278):
  - each drone has its link: a cable, or radio with a Signal Rating, out to a maximum range. The operator is its
    driver. The vehicle sheet shows the link, and it's checked again whenever either token moves or jamming gear
    switches;
  - out of range, or jammed (a radio link only), the drone stops, hovering or circling if it flies, and a card says
    why;
  - a drone's Maneuver checks also have a result cap 10 lower (p127). Simulator Jockey ignores both penalties.
- Gadgets (p280–282):
  - Burrow is requested for its user or the Housing. On, its user burrows as an animal with the burrow quality does;
    the Housing's burrowing is a sheet line;
  - a Hidden compartment holds 1 owned item at least a Size smaller than the Housing. A Notice or Search check aimed
    at its bearer gives the GC a button that compares it with DC 25 and whispers what it found;
  - an Incinerator burns what's ticked as inside: each object destroyed without a trace or broken, by its Damage save
    and grade, and a character inside saves (Fortitude DC 18 or 24) or is destroyed. Killing a living victim costs the
    user 10 Reputation or $500,000 Net Worth;
  - while Incorporeal is on, physical damage passes through, a fall sinks its user in rather than hurting, and a Phase
    movement ignores walls. As it goes off, the GC's note asks whether a limb or the head or torso was inside
    something;
  - away from its Housing, a gadget works only through a Remote control, whose signal can be picked up. The
    Caliber III remote's Housing walks 20 ft.
- Sight and hearing (Table 5.14, p352–353):
  - a character sees in Wis × 10 ft. increments and hears in Wis × 5 ft. ones (an improved sense's own, p450), out to
    10. A check aimed at someone takes −2 an increment past the first, and the roller is told when they're out of
    reach;
  - the scene's weather (the four groups vehicles read) and a new ambient noise on the scene or a Region change the
    increments, Vision- and Hearing-tagged checks and targets' Defense. The scene also says whether it rains or snows;
  - a check with both tags takes the better sense. Quick checks aimed at someone (an observer's, a contest's) now read
    that character's conditions and distance too. A map-reading setting turns this off.
- Vehicles in a fight (p291, p295–296, p336–337):
  - each vehicle in a collision asks those aboard for a Reflex save at half the damage it took, as a crash does;
  - whoever fires a firmpoint's weapon has ½ cover until their next Initiative Count, and an open vehicle's occupants
    have its cover against attacks;
  - a skeleton crew boards its owner's vehicle when it's called, or from the gear sheet's "Board the crew".
- Manipulate Opponent's Gear (p359): the GC picks 1 piece of the loser's gear that's out (not a weapon, nor concealed,
  covered or stashed) and what's done with it: switched on or off, powered up or down, used, or armor unbuckled.
  Unbuckled armor has ½ its DR until its wearer spends a half action outside the grapple on the Buckle button.
- Radio encryption (p279): a signal picked up from a carrier of an encrypted radio goes to an Analysis/Decipher check
  at DC 5 × the radio's Power Rating. A Decipher check aimed at such a carrier offers the translation too.
- A security device's area can move: the GC's card and an agent's own device have a Move button, and a lock lets go
  of its old door and takes the nearest new one.
- Left to the GC: cut cables, Table 4.65's interference on a drone, a ground vehicle running dry, jerry cans, crew
  versus passenger seats, leaping free (p365), collisions from a chase's Impact; a Housing as a body on the map,
  holding breath and touch attacks while incorporeal (the book defines no touch attack), walls' saves for burrowing;
  underwater clarity and depth, Wind Rider, Night Training, Firefighter Training, binoculars and scent; "something
  else" done with a loser's gear and NPCs' DR from qualities; a moved device's Installation check, time and cost.

### M54: Release prep (built; nothing released)
- `system.json` has `url`, `manifest`, `download`, `license`, `readme`, `bugs` and `changelog`, pointing at the
  latest GitHub release.
- `npm run release -- --version x.y.z` (`scripts/release.js`) lays out `dist/release`:
  - the bundle as the one module, with module/ alongside for the test macros' imports and the source map;
  - the compiled packs, templates, styles, languages, assets, the test macros, the licenses, README and CHANGELOG;
  - a `system.json` with the version and a download pinned to its tag.
  It leaves out tests/foundry, packs/src and the tooling.
- Pushing a `v*` tag runs `.github/workflows/release.yml`: lint, tests, build, pack, then a **draft** GitHub release
  with `system.zip` and `system.json`, its notes taken from the version's CHANGELOG section. No tag has been pushed.
- CHANGELOG.md starts with an "Unreleased" section covering M1–M55.
- `npm run smoke -- --bundle --batch boot` boots the bundle in a sandbox, as a release would.
- The README and CLAUDE.md describe the system as it is now.
- The test macros ship in every release (Alex's call, 2026-10-26), and since 2026-11-27 every GC's world is given them, with no setting.
- The archetypes' Interests, subplots and contacts are keys. Their words are in `languages/en.json` under
  `spycraft.archetypes.<key>`.
- Not done: the rename. The Spycraft name is Product Identity, so the system needs a new name (with a migration for the
  id, flags, settings and the book folder) or Crafty Games' permission. That waits on the IP owners. The packs'
  `source` fields stay, as OGL attribution.

### M55: Upkeep and content (built)
Built ahead of M54, whose release work waits on the IP owners.
- Splits, each with the same exports as before:
  - `styles/spycraft.css` is now 18 files, listed in system.json in the old order, so the cascade is unchanged.
  - `module/actions/conflict.js` re-exports 15 parts in `module/actions/conflict/`. Each action file adds its handlers
    to `HANDLERS` as it loads.
  - `module/actions/attack.js` re-exports 10 parts in `module/actions/attack/`. `rollAttack` alone keeps `roll.js` at
    about 870 lines.
  - `module/apps/AgentBuilder.js` keeps the class at about 730 lines. Its contexts, inputs, actions, draft and finish
    are in `module/apps/agent-builder/`, and they reach the class's private fields through `internals(app)`.
- Tests:
  - rules tests for the 17 files in `module/rules/` that had none of their own, `time.js` among them;
  - new smoke batches: `repair`, `medicine`, `resource-picks`, `social-checks`, `world-store` and `premades`;
  - unit tests for the world store's encoding and for the stylesheet list.
- The world store (`module/world-store.js`): conflicts, intel, the mission ledger and log, codes and inventions moved
  from world settings into one hidden JournalEntry's flags. A change sends only what changed. `getSetting` and
  `setSetting` route these keys there, and the GC's client moves an older world's settings on load. See
  docs/design/architecture.md, "Documents".
- Packs:
  - "Guides" (journal): a Player's Guide, a GC's Guide (GC-only) and a Rules Quick Reference, all in our own words.
  - "Premade Agents": one Level 1 agent per archetype. There are 14 archetypes, not the 15 this entry once said. The
    agents' names are made up. `npm run premades` rebuilds them in a sandbox through the builder (`--check` only
    reports).
- Fixes found along the way:
  - treating a contagion whose onset ran out threw before the save was called for (`treatContagion`);
  - gear that came with another item, such as a motorcycle's racing helmet, was charged an upgrade;
  - the Career tab showed "TYPES.Item.undefined" for a Talent or Specialty with a button;
  - the Classic sheet had no Level up: only the Modern sheet, on hold, drew it. It's now under the Front's header,
    and the GC's approval whisper says "on the agent sheet" rather than "on the Career tab".
- Docs: `docs/rules/gear.md` counts what's in the packs, and the architecture note says Uncanny Dodge's "never flanked"
  is the `neverFlanked` feat effect.
- Left over, since settled:
  - collision armor-piercing keeps the hitter's Size row. p337's example matches it in everything except the man's
    (4), which most likely leaves out the Large row's +1 (see tests/rules/collisions.test.js);
  - the older smoke tests that target right after `viewScene` (combat, areas, targeting, body) now wait for the
    tokens' target arrows (helpers.js `tokensDrawn`), so they no longer hit core's `_drawTargetArrows` error.

## Planned: the November 2026 gap audit
A fourth audit, after M55, read each chapter's pages against the code, the packs and every milestone's "Left to the
GC". No subsystem is missing. It found 6 numbers that disagree with the book and about 60 small or medium mechanics
that are still notes or missing. Of the packs' rules, 575 were notes at the time: 225 on feats, 103 on gadgets, 65 on
gear, 65 on upgrades, 51 on weapons, 30 on premade agents, 24 on armor and 12 on NPCs. Most
gadget, gear and upgrade notes are backed by code or are the GC's call. After M56–M59, feats hold 214 notes, gear 60,
armor 23 and upgrades 68 (the cruise missiles gained one each); class abilities went from 193 notes to 165. The
milestones below are in the suggested order. Page numbers are PDF pages; check every number on its page before encoding it.

### M56: Fixes against the book (built; smoke-tested in Foundry)
- Campaign qualities that change starting action dice (bleak, spirited) no longer change the abilities that count
  them (p31, p408). Rule formulas' `@startingDice` and the loadout's raised picks leave the campaign's dice out; an
  origin or a Crossroads Title still counts. The session's dice keep the campaign's.
- Only one option shortens an activity at a time (p31): `timeScale` multiplies an ability's own stages, but across
  sources takes the best cut.
- An Impact between two on foot deals lethal damage (p369), not collision.
- Cruise missiles take 2 hardpoints each, and so does each reload installed with one (p300). A note says one in flight
  can be attacked (Defense 20, Damage save +7).
- An opponent who wins against Threaten gains +1 with their next attack on the threatener, +2 instead on a critical
  (p363). A critical loss against Taunt now gives the +2 alone too, not both notes.
- Cheap Shot (p357):
  - the attack dialog asks for the weakness: an attribute or Speed;
  - a hit gives the target −2 with attack and skill checks keyed to it, or −10 ft. Speed;
  - it lasts until the scene ends or a Fortitude save at DC 20, 2 lower for each minute since. The card's button
    rolls the save, at most once a minute of game time;
  - a character suffers 1 Cheap Shot a scene. A miss leaves the attacker flat-footed.
- The 7 class tables whose first row has no gear no longer start its abilities with the gear column's dash.
- The audit gave Bull Rush critical results, and this milestone wrongly said the book has none. It does, at the top of p357, and M105 builds them.

### M57: Combat follow-ups (built; smoke-tested in Foundry)
- Combat-tree tricks that now do what their notes said:
  - Impale adds 1 damage for every 2 points the attack beats Defense by (p182);
  - One-Two doubles damage at 4 or more over (p187);
  - Clothesline's takedown save is 4 harder, and only that save (p191);
  - Knock Out leaves a standard character dealt more than their Con unconscious for 1d4 minutes (p187);
  - Brush costs the target Initiative equal to the damage (p191).
- Sneak attack damage is kept apart on each hit, so a target's resistance takes only that share off: Armor
  Supremacy's immunity while armored, Dirty Fighting Basics' half and Vital Points Basics' 6 (p174, p187, p190).
- Flanking: Wolf Pack Mastery flanks an adjacent opponent whenever a teammate is adjacent too (p178). Equilibrium
  Supremacy lets its holder end a move in an opponent's square, and flanks one there with no ally beside them (p196).
- The Soldier's Mow Down is a once-a-round final attack button (p52).
- A flamethrower's hit burns everyone in its target's square: the damage card's "Burn the others" button (p315).
- A worn diving hardsuit's joints put Strength 16 and Dexterity 8 in place of the wearer's (p286).
- Animals take only the book's combat actions: the attack dialog, maneuvers and Initiative actions refuse the rest.
  An augmented animal's firearm adds Autofire, Cover Fire, Strafe and Suppressive Fire; Int 5 or 6 the cleverer
  ones (p447).
- Left to the GC:
  - Hip Toss, Double Hurl, Atemi and Black Palm;
  - Foibles, since the system doesn't record which proficiencies the Soldier chose;
  - the shield bash, a weapon of its own the book gives no proficiency;
  - a flamethrower's unlit spray and its tank's explosion, and the objects in its square;
  - attackers past a footprint's adjacent squares, which the map's occupancy already stops;
  - the one-off weapon notes: the Browning M2's slow single shot, the Masterkey's mount, the Striker's winding, the
    Hecate II's suppressor, thermite's burn, the clockwork action and retractable.

### M58: Skill-check side rules (built; smoke-tested in Foundry)
- Footing: new balancing, climbing and swimming statuses (p108, p115, p120). Attackers gain +2, and the Dex bonus to
  Defense goes under 5 Acrobatics or Athletics ranks. Damage taken posts the check again at DC +5.
- A Blend or Sneak check's "Made to decide surprise" box shows whatever the campaign. Ticked, it adds the character's
  surprise bonus (Clever, Vigilant; p20–23, p325). Alertness (+4) and Ready for the Worst (+5 synergy) are asked
  modifiers on those checks.
- Posing as a profession (p148): with a Profession rank, Bluff/Deception, Falsify/Disguise, Notice/Awareness,
  Search/Perception and Sense Motive/Detect Lie offer the Profession bonus in place of their own.
- Stashed items (p161–162): a Stash Item (Person) card's "Mark the stashed item" keeps its result on the item. A Notice
  or Search check aimed at the carrier gives the GC a button that finds each item it beats, lowest first. Drawing or
  dropping the item ends the stash.
- Catching yourself (p115–116): a Climb failed by 5 or more offers a free Climb at DC +10 (none at DC 30 or more). A
  catch costs 1d6 subdual that DR doesn't reduce; a miss sends the fall to the Fall tool.
- Directed checks (p94): a success gives each watcher who benefits +2 synergy (more for a Student) on their next
  identical check, for the scene or the tutor's ranks in minutes; a critical success the next scene or twice that.
  After an error, the GC's button spends dice for −1 a die on identical checks this scene.
- Appraise (p112): the GC's Apply takes the actual value and tells the appraiser their estimate, by Table 2.14.
- Sense gear: a parabolic microphone in hand makes hearing increments Wis × 30 ft. (p279). A bomb sniffer's or bug
  sweeper's sweep drops the Vision tag along with its cap bonus. Agents now have senses that gear and abilities set.
- Wisdom at 0 flips its frenzied-or-terrified coin again every 2d10 minutes, twice as long asleep, stunned or
  unconscious; and a boost wearing off that leaves vitality or wounds below 0 turns them into subdual or stress, as
  attribute damage does (p19).
- Left to the GC: Composite against metal detectors (the detector's trip has no check to oppose), the laser
  microphone's listening post, retrieving a stashed item's full action, and where a caught fall stops.

### M59: Class options and feats as data (built; smoke-tested in Foundry)
- Skill Mastery (8 classes): one asked box for your Skill Mastery skill, with −2 error range and taking 10 without
  doubling the time.
- Uncanny Dodge III–V (p86):
  - +4 Defense against security devices' attacks;
  - only half of what others' attacks and effects take off the Initiative Count;
  - never flat-footed, and no Coup de Grace unless held, paralyzed or unconscious.
- Picks a Caliber higher through `caliberUpPicks`: Big Stick (a Weapon pick), Spy vs. Spy (Tradecraft) and Executive
  Decision (Resource). Procure keeps 2 more Reserve items, and its Request checks treat the Caliber as 1 higher, at most
  IV (p40).
- Driven: the GC pays 1 more die for an error on a Maneuver or Mechanics/Repair check.
- Low-Light Vision and Keen Senses (+20 ft. to sight and hearing) reach map reading for agents (p45, p82).
- Complex Substitution makes codes 5 harder to decipher; Intelligence Analysis halves computer research (p38–39).
- Absolute Certainty is an asked +2 morale.
- Feats:
  - The Look raises the appearance modifier (p205);
  - Style Over Caliber's missed pistol Cheap Shot no longer leaves its holder flat-footed (p185), which M56's Cheap
    Shot made matter;
  - Revolver Basics makes a revolver's full Reload free once a round;
  - each Terrain Training asks +2 insight on surprise checks in its terrain;
  - Bandage counts the healer's Career Level in First Aid's vitality (p174).
- Left to the GC:
  - Meticulous's re-roll, since a check card has no re-roll;
  - Hard-Wired and Tunnel Vision, which would need attribute modifiers worked out without fatigue;
  - Vehicle Familiarity, Foibles' proficiencies, Procure's faster Reserve deliveries;
  - the Requests that bring more (Grenade Basics, Guided Weapon Basics, Rock and Roll!, Style Over Caliber, Poison Basics,
    Bug Basics, Superior Documentation), since an item's count lives in its name and ammunition code;
  - Explosive Basics, Weapon Focus, and Defensive and Offensive Driving;
  - Terrain Training's −2 to opponents of an ambush, Liaison and Mistaken Identity.

### M60: Conflict endings and quick versions (built; smoke-tested in Foundry)
- A chase's ending (p369): the tracker's ended stage gives the winner's moves, each once.
  - The Predator's surprise round gives their team a plain half-action surprise round in the next fight this scene,
    and stops the Prey's vehicle. A card says where the leaders halt.
  - The Predator's free Impact.
  - The Prey's parting Crisis, a Maneuver check against the Crisis DC that crashes the Predator on a failure.
- Impact's leap (p369): after an Impact between vehicles, the GC picks who in the winner's vehicle leaps. Each makes
  an Acrobatics/Jump check, a standing long jump at −4 that must clear 5 ft. Falling short takes 1d6 collision damage
  for each 10 MPH, and the GC sets up the fall.
- Stress from a conflict's Stress Advantages can't be recovered until it ends (p369, p384): the conflict holds what
  each character took, and rest and Medicine stop there, as Harassment's do.
- Quick versions, before the first reveal:
  - a hack is a Complex Task: Challenges equal to the system's Power Rating, against a Sys-Op's Computers + 10 or
    the Threat Level + 15 (p373);
  - a manhunt is a Complex Task: Challenges equal to the starting Lead, against the Prey's Blend + 10, with Bribe and
    Language (p384);
  - an interrogation is one Intimidate check against the Prey's Bluff + 10, with Table 6.11 (p382);
  - a mismatched chase is one opposed Maneuver check on a contest card (p366).
  - Each one ends the conflict, with that ending's usual effects.
- Altered memories (p370, p372): Alter Memory and a brainwashing's win leave a GC-only intel effect. Its button
  starts the Medicine/Therapy task, 5 hour-long Challenges against DC 20 + the brainwasher's Manipulate. Success
  clears the effect; failure bars more tries this mission.
- The vehicle defense system (p283) has a Deploy obstacle button.
  - In a chase, as the Prey with a Lead no greater than its Power Rating, each Predator makes a Maneuver check
    against the Crisis DC or crashes.
  - Outside one, it lists the moving vehicles within 25 ft. × its Power Rating, at a Room grade the deployer picks.
- 4 or more legs carry 50% more at each load, rounded up (p349): NPCs have a legs field, and an animal's Build tab
  shows its loads. The sample animals have theirs.
- Left to the GC: where everyone but the leaders stands at a chase's end (Table 5.1), the Prey staying hidden for
  the scene, which vehicles are behind a dropped obstacle, and the height of a fall between vehicles.

Left to the GC across M56–M60: fire's AP by temperature (a listed simplification), feats' later contacts with the GC's
approval, and Legal Help, Extradition, which is on no table.

### M61: The Intel Phase and the people you know (built; smoke-tested in Foundry)
Class abilities whose notes shared one mechanic across classes. Class abilities went from 165 notes to 146.
- Temporary feats for the mission (p31, p173): SWAT (Covert), Smooth Operator (Style), Any Time, Any Place
  (Terrain), Outrider (Chase), Renaissance Man (Basic Skill), Black Hat (Tradecraft) and Art of War (Basic Combat)
  have a button. It offers the tree's feats, from the compendium and the world, whose prerequisites the agent
  meets and that they don't hold. The feat is held as a temporary feat, its prerequisites still counted, and is
  deleted as the mission count moves on, as many a mission as the ability's uses. Renaissance Man is once a mission,
  as its text says (p81), though its table cell says a session.
- Armor Use (Counter-Terrorist, Soldier; p51, p71): a free piece of armor once a mission, of a Caliber up to the
  stage, as mission gear that End Mission takes back. A free pick's `kind: "armor"` reads the armor compendium, and
  its `maxCaliber` may be a formula.
- Helpers called in once a mission (an action rule's `callIn`, module/actions/companions.js): Faculty (academics,
  p44), Friends on the Force (police officers, p48) and Pit Crew (tool-pushers, p53), Tier II, one NPC standing for
  as many as the starting action dice. They stay through the scene after the one they came in, and leave together
  when one goes down, fails a Morale check or takes a critical injury. Security Detail's bodyguards (p79), the
  Charisma modifier + 2 of them, stay until the mission count moves on.
- NPCs who start friendlier (the `friendlyStart` effect): Professional Recognition (Advocate p33, Scientist p44),
  Hacker Culture (p39) and Professional Courtesy (p87, kept on Field of Expertise, which knows the key skill). An
  NPC's disposition toward the agent starts that many grades better than Neutral until an entry is written, and an
  entry written later starts there.
- New associate-grade contacts: Networks (one for each time it's picked, p32–33) and each Schmooze (p36, p44, p49)
  add theirs to the Dossier from a button. A contact rule's `max` says how many it brings.
- The Game is Afoot, The Truth Will Set You Free (p48) and Subvert (p50) are Shortest Way to the Heart's change
  move in a manhunt, an interrogation and a brainwashing: an action rule's `conflict` names where.
- Left to the GC: an ability "in the Intel Phase" could be used whenever, since the system had no Intel Phase state
  (M47 added the mission ledger's flag, M93 the `intelPhase` action field, and M111 put it on the abilities that need it);
  "(city)" options; Security Detail's replacement Request check; the helpers' kits; Friends on the Force leaving
  after a wound or half their vitality, which a standard NPC doesn't track; and the bodyguards' dispositions.

### M62: Stances and tricks, second pass (built; smoke-tested in Foundry)
The Melee and Unarmed Combat notes that pushed, moved or changed the count. These feats' notes went from 41 to 22.
New code is in `module/rules/stance-moves.js` (pure) and `module/actions/stance-moves.js`.
- A stance ends as the book says (p178, p185): helpless, prone or sprawled, or an attack of another kind. Each stance
  rule names the attacks that keep it (`attacks`: melee or unarmed). Flat-footed no longer ends a stance; the book
  never said it did. Dueling Mastery keeps an unarmed stance through a melee weapon's attack (p180).
- Pushes (an `onHit` rule's `push`): Driving Stance (p180), Palm Strike (p190), Hurricane Kick (once a round for each
  opponent, p187) and This… is my Boom Stick! (p185). Applying the hit moves the target's token a square straight
  away from the attacker, or deals 1d4 subdual when that square is taken or walled off.
- Shifts (a `reaction` with `shift`, a card button): to the target's far side (Sword Basics p181, Shifting Stance on a
  threat p187), a square beside the attacker (Circling Stance and Fend after any attack, Back Flip on a hit, Driving
  Stance's follow) or beside the target (Circle, p189). The player picks the square on the map. These are moves the
  system makes, so they don't count as the character's movement.
- The count:
  - Power Stance adds the Strength score as it's entered (p180), once a round.
  - Furious Stance adds 1 for each melee attack (`attackInitiative`, p179).
  - Forward Stance and Dueling Supremacy add 1 for each hit (`hitInitiative`, p180, p189).
  - Dueling Mastery: an adjacent opponent's miss costs them 2 (`missedInitiative`, p180).
- Dodge for 1 full round, until the character's count comes round (the combatant's `dodges`):
  - Back Flip's +1 against everyone and Sway's +1 against the target, on a hit (`hitDodge`, p187, p189);
  - Dueling Basics' +1 against everyone or +2 against the targeted opponent, once a round (p180);
  - Mobile Defense's +2 for −2 on the count (p177), an action's `dodge` and `initiative`.
  - Defense takes the better of these and an Anticipate's, since dodge bonuses don't add up.
- Ready Stance's hit gives −2 with attack checks until the round ends (the `readyStanceHit` status, p187). Prone
  Stance turns sprawled into prone, isn't ended by going prone, and drops the prone attack penalty (p190).
- Reactions without an attack: Weather the Storm's free Tire twice a round and Hand of God's turned damage once a
  round, both under Total Defense (p187, p190); Thrust Kick's free Bull Rush on a hit (p187).
- Left to the GC: moving before an attack (Roll, Leap, Spear Charge, Driving Punch, Shadow Walk, Cleave Supremacy),
  Striking and Open Stance's attacks as opponents come near, Closed Stance's shared square, Sticky Fingers' DR,
  Shatter Weapon's Smash, Fake Out and the other Feint, Trip and Threaten tricks, which are contests rather than
  attacks, and whether Hand of God's attacker is adjacent.

### M63: Ambushes, manhunts and quicker checks (built; smoke-tested in Foundry)
Feat and class ability notes about ambushes, chase and manhunt roles, and how long a check takes. After M62 and
M63, feats hold 181 notes and class abilities 139.
- Ambushes (p195, p208–209):
  - Ambush Mastery may rush a quick ambush into 1 round, and Ambush Supremacy a slow one into 1 minute, each for
    2 more error range and with that speed's benefits (`ambushRush`). Supremacy's text says a 1-hour ambush, which
    p170 doesn't have, so the slow one is rushed. Mastery's Sense Motive synergy is already on the check's list.
  - Ambush Supremacy's Tactics/Ambush threats cost 1 die less (`threatCostCut`).
  - Ambush Basics offers the Cross-Check on Tactics/Ambush (`crossCheckTag`), and a cooperative check's helper
    with the feat offers it to the leader.
  - A Terrain Training's terrain gives the targets −2 to determine surprise (`terrainAmbush`): the DC the GC sets
    is 2 lower. The dialog asks when the map can't tell.
- Chases and manhunts:
  - Defensive and Offensive Driving halve a Prey or Predator Strategy's penalty, rounded down (p194).
  - Jackrabbit Start and Relentless Pursuit add the Lead Advantage to every Strategy for their role (p194–195).
  - Always Get Your Man and Escape and Evasion Training raise the synergy maximum as the manhunt's Predator or
    Prey to 5 + Terrain feats (p208), helpers' synergy included.
  - Gorgeous, The Look and Simply Irresistible give the manhunt Prey's Blend −1, −2 or −4, The Look and Simply
    Irresistible +1 error range too (p205, p207). Simply Irresistible's cheaper errors can't go below the usual 1 die.
  - Breaking Points and Hold Out: a Pace button in a brainwashing or interrogation, once a round before the side
    rolls, halves or doubles the round for +1 error range (p210–211).
  - Ice Man (p39): a tracker field picks the Prey system's Computer or Security Power Rating, 2 higher, at most 10.
  - Daredevil's Stunt Strategy was already offered; its note is gone.
- Check time (`module/rules/check-time.js`):
  - A cut time works in rounds and rounds down (1 minute × ½ is 5 rounds), never under 1 round or a rule's
    `timeMin`; `timeRoundUp` rounds up, as a disposition's Priority does (p460). Ticked cuts don't add up: the
    deepest counts (p31).
  - Simply Irresistible halves Impress and Networking (p207); Mark of a Professional asks for unopposed checks with
    its skills (p202, the new `opposed` condition); Booby Trap halves sabotage and asks for setting a trap (p40);
    10-Second Solution halves the time with its natural 20 (p45); By Any Means takes 10 without doubling (p32).
  - Bookworm's research stops at 5 minutes (p35), Friends in Low Places' Canvass Area at 10 minutes and Black
    Market at 1 hour (p74–75). Short Con and All the Right Questions needed only the rounding (p70, p73).
  - Assistance (p42): a teammate's dialog offers the best Pointman's boxes on their side, +1, +2 or +3 error range
    for ½, ¼ or 1/10 the time, rounding up, at least 5 minutes (1 round at the third stage); never in a conflict.
- Left to the GC: Containment Supremacy's halved Speed; Breakdown's Disable time from Complexity and Edison's
  Assembly time, which the system doesn't track; Friends in Low Places' and Procure's money and delivery cuts;
  Assistance's one teammate at a time; and the Ice Man field when the Prey's roller changes after it's set.

### M64: Maneuvers, second pass (built; smoke-tested in Foundry)
Picked after M63 from the notes still left: the maneuver outcomes the contest card only described, and the tricks
and feats that hang on a maneuver. Feats went from 181 notes to 172, and class abilities from 139 to 138.
- Next-attack bonuses (p359, p363): a critical Feint gives its winner +2 with their next attack on the other, until
  the following round ends; an opponent who beats a Taunt or Threaten gains +1 (+2 on a critical) for the rest of the
  combat. The combatant holds them, the attack dialog adds them against that target, and the attack uses them up.
- Bull Rush (p356): the target is pushed straight back 1 square, 1 more per 4 points of margin and per Size category
  the actor is bigger, then sprawled. Something in the way stops the push, and the target takes the actor's
  unarmed damage. A lost Bull Rush steps the actor back 1 square.
- Trip's criticals (p363): the card's buttons give the winner's final attack at −4, or the free Trip back, which
  can't prompt a third.
- Tricks made with a maneuver, picked as it starts:
  - Body Slam (p187): a won Trip sprawls the tripper and deals twice their unarmed damage as subdual;
  - Hip Toss (p191): a won Trip deals unarmed damage, and a Fortitude save (DC 10 + the damage) or fatigued for 1d4
    rounds;
  - Double Hurl (p191): twice the unarmed damage, and as much flash and bang damage;
  - Sweep (p187): a lost Trip doesn't leave the tripper flat-footed, and a critical loss gives no Trip back;
  - Torpedo (p189): +2 on the Bull Rush's check, and twice the unarmed damage when it wins;
  - Fake Out (p187): a won Feint gives +2 Defense against that target for 1 full round, added to any dodge bonus;
  - One Warning (p189): once per opponent a combat, a won Threaten adds stress equal to how far the base attack
    bonus beats the target's.
- CQB Mastery (p183): with a readied ranged weapon, an opponent who beats a Threaten gains 1 less. CQB Supremacy
  (p184): a failed one gives a final attack button.
- The Brawler's Stare Down (p68) makes the next Threaten free after knocking out or killing an opponent, asked as
  Glint of Madness's is.
- Left to the GC: Body Slam's choice is made by picking the trick, before the roll; "uninjured" and "injured"
  Threaten targets, since the system doesn't track who hurt whom; what an object or character in a Bull Rush's way
  does; Quake Strike, Torpedo's movement, Undermine and the Feint, Trip and Threaten tricks of Fan
  Service and Tac-Squad Basics; and Pummel's tricks.

### M65: Hits, threats and drops (built; smoke-tested in Foundry)
Picked after M64 from the notes still left: what a hit, a threat or a dropped opponent gives. Feats went from 172 notes
to 162, and class abilities from 138 to 134. Pure rules are in `module/rules/hit-triggers.js`, and the Foundry side is
`module/actions/hit-triggers.js`.
- Drops: a damage card's Apply notices when its hit takes a special character from above 0 wounds to 0 or less, or
  knocks out or kills a standard one. The active GC client settles each drop once:
  - Stone Cold gains +1 with Intimidate checks for the combat, at most +4 (p207). The combatant counts the drops.
  - While a Scout on the attacker's side is overrunning, the drop's note has a button for a final attack with the
    same weapon on another opponent. The Scout's combatant counts them up to their class level (p46). Overrun's
    action sets an `overrun` mark for the combat.
  - The note reminds the attacker of Glint of Madness's or Stare Down's free Threaten, which stays a box (p68, p205).
- Armed for Intimidate (`armedIntimidate`): Stone Cold, Martial Arts and a Berserker Mastery rage (p186, p188,
  p207). A Coercion demand that Table 2.31 says needs a weapon is refused unless the character holds one ready or
  counts as armed.
- Gun-Fu from Level 7 (p86): an opponent's hit on the Triggerman is recorded. Their next attack on that opponent
  carries the amount, and with an unarmed strike or a handgun its damage card offers to deal it instead.
- Attack cards, kept in step on the GC's client as M62's dodges are:
  - Autofire Mastery's ranged hit marks the target. Teammates' ranged attacks on it gain +2 until the marker's
    count comes round, once a round per opponent (p182).
  - Brawling Supremacy's second non-final unarmed hit on one opponent in a round offers its final attack, a new
    `secondHit` reaction trigger (p187).
  - Backhand, an asked box on unarmed attacks, deals subdual and gives +4 morale with Intimidate against the target
    for 1 minute (p68).
- Strut is a reaction to a melee or unarmed threat: a half action for 1 bonus action die (a reaction's `gainDice`).
  The note says it's lost if unspent when the combat ends (p68).
- A status may carry numbers of its own (its effect's `adds` flag), which conditionModifiers adds:
  - Cheap Shot: Submission Basics doubles its penalty with an unarmed attack (p190). Crippling Strike adds −1 or
    −5 ft. against a vulnerable target, not doubled, since it's the feat's and not the trick's (p196). Submission
    Supremacy lands more than one a scene, each at a different weakness; one save shakes them all off.
  - Undermine: a won Taunt gives the target the undermined status for 1 round per Style feat the taunter holds. It
    bars action dice and costs the taunter's Cha modifier with Initiative and skill checks (p207).
  - Atemi: a threat or critical takes 1 point of Str, Dex or Wis until the scene ends, never below half the score
    (p190). Whoever applies the hit picks the attribute for the attacker.
- Left to the GC:
  - whether a teammate sees or hears the Scout, and Overrun's terrain and first-round timing;
  - Strut's die being lost at the combat's end, as Hot-Blooded's are;
  - a "deadly" weapon as against any weapon, which no table separates;
  - Vengeance's damage types, which follow the attack that deals it;
  - the order the drops and the Overrun attacks are made in.

### M66: Feat picks and choices (built; smoke-tested in Foundry)
Picked after M65 from the notes still left: the class abilities and feats that limit or widen which feats an agent
may take. Feats went from 162 notes to 160 (Grand Skill Mastery, Perfect Skill Mastery and Practice Makes Perfect kept
the rest of theirs), and class abilities from 134 to 115. Pure rules are in `module/rules/feat-picks.js`.
- Class bonus feats from named trees (p33–86): the Bonus Feat of the Brawler, Explorer, Grunt, Hacker, Illuminatus,
  Intruder, Scout, Sleuth, Sniper, Snoop, Stuntman, Transporter and Triggerman, and the Scientist's Intense Study.
  The feats held are fitted to these picks, a feat-tree quality's open trees counting. The sheet warns only when a
  feat past the free choices fits none. The builder lists each class's picks with their trees and marks the feats
  that fit; archetypes and the Level 5 Agents macro take a pick's trees once the free choices are used.
- Intense Study's feats read the career level 2 higher for their prerequisites (p44), one feat for each of its picks.
- Magic Touch reads the base attack bonus 1 higher for Ranged Combat feats' prerequisites (p82). Those boosts, and
  the Mark feats' (p192), now count in the builder's feat list, for archetypes and for temporary feats too.
- Feats that build on the same choice (p189, p201–202): Advanced Skill Mastery and False Start need the Basic Skill
  feat they chose; Grand and Perfect Skill Mastery, Mark of a Professional and Practice Makes Perfect the earlier feat
  chosen for the same one; Master's Art the attribute Martial Arts chose. Grand and Perfect Skill Mastery's
  "(any)" prerequisite never matched a feat held, so they couldn't be met before.
- Glib Explanation and Statesman (p68, p78) give their Skill Mastery feats for Hustler and Diplomat, and those feats,
  with Hustler and Diplomat themselves, cover Intimidate and Profession too.
- Left to the GC: Field of Expertise's Skill Mastery feats, which build on a virtual feat with no option of its own;
  and the Pointman's and Schemer's cross-class abilities, including a cross-class Bonus Feat.

### M67: Weapons in hand and themed contacts (built; smoke-tested in Foundry)
Picked after M66 from the notes still left: the feats and class abilities that change how a weapon is readied, drawn
or fired, and the Contacts feats' later contacts. Feats went from 160 notes to 138, and class abilities from 115 to 112.
- Always readied (p181, p184): Knife Basics' knives (the KN type and the throwing knife) and Steel Rain's hurled
  weapons without a blast increment (thrown and bow types) attack from where they're carried, without a draw, and
  count as held ready for feats that ask. Drawing one is a free action.
- Fire actions:
  - Steel Rain lays down Cover Fire and Suppressive Fire with those hurled weapons, and makes the final attacks
    they open (p184).
  - Trick Shot Strafes with them: 1 shot in all, half damage a hit, rounded up (p185).
  - Autofire Basics takes Cover Fire as a half action once a round (p182).
  - Battle Hardened takes only −1 while suppressed, which Cover Fire and Suppressive Fire give (p174).
  - Flamethrower Basics ignores the imprecise quality (p183).
- Marksmanship Basics: each Aim may Brace too, as a free action. A plain Brace already needed nothing to brace
  against (p184).
- Handling actions are told what weapon they're taken with, so a cheaper action may depend on it:
  - Gun-Fu picks up and readies a firearm as a free action (p85). Picking a weapon up is now its own action, which
    Quick Draw covers as before.
  - The Wheelman's Gunnery fires a vehicle weapon whose attack takes a full action in a half action (p53).
- Whatever's Handy's Defense bonus applies while an improvised weapon is held ready (p67). It was an asked box, which
  Defense never asks.
- The 15 Contacts feats (p203–207): a contact gained from Networking may take the theme of a Contacts feat the agent
  holds, on its sheet. While the agent holds the feat, the contact enters play as an associate.
- Left to the GC:
  - "within 5 ft." for Gun-Fu's pick-up, since the map doesn't know where a weapon fell;
  - Steel Rain's ammunition with a blast increment, which a bow's arrows don't say;
  - a hurled weapon's own count when it lays down fire;
  - This… is my Boom Stick!'s shotgun used as a heavy club;
  - and the GC's approval of a contact's theme.

### M68: Luck, die costs and taking 10 (built; smoke-tested in Foundry)
Picked after M67 from the notes still left: what activating a threat or an error costs, Chance feats that reach other
characters' rolls, taking 10 or 20 where the book allows it, and re-rolls. Feats went from 138 notes to 129, and class
abilities from 112 to 108. The Foundry side is `module/actions/black-cat.js` and `module/actions/rerolls.js`.
- Die costs, from the roller's rules:
  - Grand Skill Mastery's skills' threats cost 1 die less, and Practice Makes Perfect's errors 1 die more (p202).
  - Home Turf's cheaper criticals are asked in the same box as its higher cap (p209).
  - Clean and Polished's dearer error, asked as "made with one of your Possessions", reaches attacks too (p199).
  - Counter-Terrorist's Safe Attack: the critical miss rows that hit someone else cost 2 more dice (p71).
- Black Cat (p191): the action curses the opponents the player targets, up to the Chance feats held. They take 2 more
  error range with every check, attacks and Knowledge checks included, until the scene ends. Nobody bears 2 Black Cats
  at once: a target another character has cursed is spared. With Tough Luck, the curse also makes each of their
  threats cost 1 more die (p193). Statuses may now add to the error range and the threat's price.
- All or Nothing (p191): the threat and error ranges and the error that may fail a success are one box, on checks and
  attacks. An error on a success may be activated, and then the check fails or the attack misses.
- Well-Rounded (p203): each boost raises the check's result cap by 10, to 60 at most.
- Taking 10 and 20:
  - Office Gossip takes 10 on Request checks (p211), and Well-Funded on Bureaucracy/Bribe whatever its error range
    (p200).
  - Photographic Memory makes Knowledge checks active, so action dice boost them, and takes 10 in 1 round or 20 in
    1 minute (p202). Card Shark asks whether a Knowledge check is about gambling, which makes it active (p203).
  - Evasion's third stage takes 10 on any Reflex save (p39), and One in a Million's session use may make a Fortitude
    save a natural 20 (p52).
- Re-rolls, from the check's card, once a card:
  - Perfect Skill Mastery: 3 failed checks a session with its skills. A roll in the error range isn't re-rolled, since
    it may be a critical failure (p202).
  - Meticulous: once a scene, 1 action die re-rolls a check ticked as the key skill's, even an error, activated or
    not (p87).
  - A re-roll takes a new d20: boosts and activations on the old roll are lost. Saves, attacks, Knowledge checks,
    checks taken as 10 or 20 and results already carried out aren't re-rolled.
- Left to the GC:
  - whether Black Cat's targets are in sight, and Fortune's Fool's swap of dice;
  - Home Turf's better cover, Card Shark's synergy with Profession, and Well-Rounded's cheaper ranks;
  - Clean and Polished lapsing after 24 hours away;
  - and Jinx, which stays a button that counts its uses.

### M69: Style moves, third pass (built; smoke-tested in Foundry)
Picked after M68 from the notes still left: the Melee and Unarmed Combat stances and tricks that M62 left to the GC,
and the trick targets the attack dialog didn't check. Feats went from 129 notes to 113; class abilities stay at 108.
Pure rules are in `module/rules/style-moves.js`, and the Foundry side is `module/actions/style-moves.js`.
- Moving before an attack (a trick's `moveFirst`): Roll's 5 ft. (p189); Leap and Shadow Walk's Speed, passing freely by
  and through opponents (p189); Driving Punch and Spear Charge's Speed, 10 ft. of it toward the target (p181, p187).
  The trick is a sheet button. The player picks the square, and the token moves there as a move the system makes, so
  it isn't the round's movement. The attack dialog then opens with the trick chosen, and closing it puts the token
  back. The move goes the straightest way, stops at no wall, and ends in an empty square.
- Cleave Supremacy (p179): before each cleave attack, a 5-ft. move within the round's Speed, which counts toward it.
- Attacks:
  - Turning Punch counts the target's dodge bonus twice (p187).
  - One Finger is offered only against a flat-footed target (p190).
  - Curb Stomp makes an unarmed Coup de Grace on a target who's only sprawled (p187).
  - One-Two's and Double Jab's notes went, as the attack already did what they said.
- DR by where the attacker stands, applied with the damage card: Closed Stance's DR 2 against an opponent in the same
  square (p186), and Sticky Fingers' DR 5 against adjacent opponents under Total Defense (p189).
- Stances:
  - Whirling Stance: characters of a lower career level can't flank the character (p181). An NPC's career level is
    its Threat Level (p454).
  - Coiled Stance's second bonus 5-ft. step (p187). Forward Stance holds the character to the bonus step (p189).
    Guard and Open Stance rule out Runs (p190–191), and Guard Stance rules out Acrobatics/Tumble checks.
  - Open Stance: a miss lets the character Grapple or Trip the attacker as a free action, once a round (p191).
  - Striking Stance (p181): when an opponent's move ends beside the character, the GC's client posts a note with a
    final attack button, once a round.
- Left to the GC:
  - Closed Stance's "count as adjacent" and the opponent's lost bonus step;
  - Forward Stance's Acrobatics/Jump moves, which the GC makes on the map;
  - Open Stance's "within your Reach" and pulling the attacker into the square;
  - and Stand Up, which the system doesn't charge as an action, so Rolling Basics' free Stand Up stays a note.

### M70: Climbing, footing and the outdoors (built; smoke-tested in Foundry)
Picked after M69 from the notes still left: the Spider and Equilibrium feats, the moving feats, the Terrain Trainings
and the class abilities that hang on terrain. Feats went from 113 notes to 102, and class abilities from 108 to 103.
- Climbing (p115–116, p198):
  - A Climb card says how far the check carries: ¼ the Speed, rounded down, or ½ on a critical success. Spider Mastery
    climbs up at ½ the Speed and down at the full Speed, Spider Supremacy up at the full Speed and down at twice it.
  - Spider Basics: attackers gain no +2 while the character climbs, and climbing as a combat starts adds the Covert
    feats held to Initiative.
  - Spider Mastery may catch a fall along a surface up to DC 40, not just below DC 30.
  - Spider Supremacy makes no Climb check again after damage. Its climbing kit box takes 5 off the DC and 1 off the
    error range.
- Footing and falls (p196):
  - Equilibrium Basics counts every fall 20 ft. shorter on the Fall tool.
  - Equilibrium Mastery's narrow-surface box on Acrobatics/Balance drops the Vision tag and takes 5 off the DC and 1
    off the error range. A Tumble goes the full Speed.
  - Equilibrium Supremacy passes beside and through opponents, on any move.
  - A rule may now move a check's DC (the `checkDc` effect), as the GC's DC set later on the card is too.
- Moving:
  - Combat Mobility's Standard Move under Total Defense reaches twice the Speed, for a half action (p174).
  - Dash's running jumps go 25% farther, rounded up (p194).
  - The Scout's Silent Rush adds 10 ft. of Speed in a terrain one of their Terrain feats covers, where the map names
    it (p46).
- The outdoors (p208–209):
  - Survival's synergy from the Terrain Trainings: keeping footing on a natural surface (Arctic), climbing one
    (Mountain), setting traps in a forest (Forest), hiding anywhere but a city (Jungle, read from the map, the new
    `notTerrain` condition) and hearing (Swamp). Urban Training gives Streetwise's synergy to tracking in a city, and
    Card Shark to Profession checks (p203).
  - Each Terrain Training's +2 insight to navigate is a box on Knowledge checks in its terrain. The Scout's Woodcraft
    raises every insight bonus a Terrain feat gives by 1 (p46).
  - A Forced March's card gives the overland travel in each Terrain feat's terrain, counting the Speed 10 ft.
    higher; the Guide's Overland Shortcut travels each terrain a grade less rugged (p75, p117).
  - Aquatic Training holds the breath longer by the Athletics ranks (p351).
  - Tracking's table gains the pace the text sets: following faster than ½ the Speed costs 2 error range (p169).
    Trail Signs (Scout, Sleuth) waives it up to the full Speed (p46, p49).
- Left to the GC:
  - Spider Supremacy's penalty to opponents' surprise checks, which the system doesn't make for them;
  - Equilibrium Basics' single Balance check for a precarious crossing, and Combat Mobility's turns while running;
  - Get Radical!'s vehicle jump distance, which the system doesn't work out;
  - Aquatic Training's better cover partly submerged, Desert Training's water and Forest Training's Common Items;
  - Ghost Basics' move as part of a Hide check;
  - Silent Rush where the map names no terrain, and Overland Shortcut for the rest of the team.

### M71: Requested gear and Possessions (built; smoke-tested in Foundry)
Picked after M70 from the notes still left: what the feats add to gear the character requests, the Possessions of one
kind they give, and the feats that find gear in the field. Feats went from 102 notes to 92, and class abilities from
103 to 102. Pure rules are in `module/rules/requested-gear.js`, and the Foundry side is `module/actions/gear-arrivals.js`.
- Requested gear is mission gear, the team pick, a Request and a Reputation pick (p221–224: Kevin "requests" his M16).
  What the feats add comes once, as the item arrives, or when its pick source is set to one of those later. A card
  says what it gained:
  - Guided Weapon Basics, Rock and Roll! and Style Over Caliber double the shots of a guided weapon, a weapon that
    fires on full auto and a pistol, or ammunition for one (p183–185): the reloads its stockpile comes with, so a 15M4
    pistol comes with 8 magazines. Ammunition counts once it's loaded into its weapon. Two of them double it once.
  - Grenade Basics brings 1 more hand grenade (p183), and Bug Basics twice the bugs (p210).
  - Poison Basics gives a requested poison 1 more dose, and Superior Documentation a requested cover identity 1 more
    Power Rating, 10 at most (p211).
- Possessions of one kind (p210–211): Bug Basics gives a bug, Poison Basics an item with the injector quality, and
  Superior Documentation a cover identity, each of Caliber ⅓ the career level at most (rounded up). The Gear tab lists
  them as Possessions that take only that kind; an item of the kind goes in one first. Bugs are a gear kind now.
- Bug Basics doubles the range increment of every bug the character holds, whatever its source (p210).
- Procure's Reserve picks arrive in half the delivery time, after a Site's halving, rounded up (p40).
- Finding gear (p181, p199):
  - Personal Stash's two boxes on a Gear check, "at home": the Gear feats held as a bonus, and once a session no
    Reserve Common Item spent. Gear checks read their own `gearCheck` effects beside the `fieldGear` ones Request
    checks share.
  - Improvised Weapon Basics adds 3 to the search for an improvised weapon. Improvised Weapon Mastery picks any type
    on Table 5.12, found in an adjacent square, and once a combat searches without spending the action die.
- Signature Gear: a Repair check's critical failure can't destroy the item its pick names (p199).
- Left to the GC:
  - Disease Basics' sample, which Table 3.2 picks from contagions no gear item holds, and Poison Basics' and Disease
    Basics' safety while making one, since the system never exposes a maker;
  - Micro-Miniaturized's smaller Mechanisms (its extra Mechanism is M44's);
  - Favored Gear's session dice against the mission Caliber, Trademark Gear's doubled dice box, and Clean and
    Polished lapsing;
  - Field Test's pick under test, which stays a box;
  - Forest Training's clubs and spears as Common Items, and the Wheelman's Spare Keys and Trade-In.

### M72: Skill points and picks (built; smoke-tested in Foundry)
Picked after M71 from the notes still left: how skill points are priced, set aside, paired and banked, and the
picks that bring a feat or another class's ability. Feats went from 92 notes to 87, and class abilities from 102 to
100. Pure rules are in `module/rules/skills.js` and `module/rules/cross-class.js`.
- Skill points:
  - Well-Rounded prices ranks 1 to 3 of any skill at 1 point, even cross-class (p203): on the sheet, the respec and
    the rank spreader.
  - Talented's pair (p203): a rank bought in one skill of the chosen Basic Skill feat gives one in the other, neither
    past its maximum. The ranks it gives cost nothing.
  - Points for one skill: Field of Expertise's point a class level must buy the key skill's ranks, and Plausible
    Deniability's point a level Bureaucracy's (p76, p86). They pay that skill's costs, a point for a point; the skill
    points line's tooltip shows what's left.
  - I Can Swim (p202): the latest level's points may wait. The skill check dialog has a button that buys 1 rank in the
    skill at a time before the roll, a GC's requested roll too. The builder doesn't ask to spend them, and the sheet
    warns when an earlier level still has points.
- Candidate's tie (p210): the feat's sheet asks which of the tied lowest attributes each grant raises. A choice that
  isn't tied no longer counts, for an origin's "lowest" or "highest" too (p19), and an owned feat keeps its grants'
  choices when its compendium entry changes.
- Everyday Genius (p202) takes a Basic Skill feat it lacks as a temporary feat until the session ends, through M61's
  temporary feats.
- The Pointman's and Schemer's Cross-Class Ability (p42, p81) offers the 42 abilities on p42's list. Each counts at
  the lowest class level its class gains it at, with the list's grade (Trap Door 1/session, Rough Living +1); "×1,
  ×2" ones gain a grade each time they're picked. A pick with options of its own (By Any Means, Ph.D., Masks,
  Networks, Fight On, Crash Course) asks for them on the class sheet. The list's "driving school" is the Wheelman's
  Crash Course. The abilities' data is copied into both classes by `npm run cross-class`, and a test fails while it's
  out of date. A pick held already from that class's own levels gives nothing more and warns, as does one picked more
  often than its grades.
- Left to the GC:
  - Field of Expertise's virtual Skill Mastery feats at Levels 3–9 and its Profession focus, and a focus skill's focus;
  - Plausible Deniability's wider error range on research the system doesn't roll;
  - a cross-class stage added to the same ability held from another class (legacy stacking, p31), and actual levels
    in the emulated class that pass the assumed one;
  - Well-Rounded and Talented apply to ranks bought before the feat was taken, since the system doesn't record when
    a feat was;
  - the Pointman's Improved Fortune dice for abilities that count a teammate's starting dice.

### M73: Rage, fatigue and pushing through (built; smoke-tested in Foundry)
Picked after M72 from the notes still left: how a rage or a Mental Leap ends and what it costs, and the feats and
abilities that shrug off fatigue, damage and dying. Feats went from 87 notes to 83, and class abilities from 100 to 96.
Pure rules are in `module/rules/endurance.js`, and the Foundry side is `module/actions/endurance.js`.
- A berserker rage (p185–186):
  - A button ends it early while it lasts: a half action, or a free action with Berserker Supremacy.
  - When it ends, however it ends (it runs out, is ended early, ends with the scene or is taken off by hand), the
    character is exhausted for a minute for each round it lasted, or fatigued with Supremacy. The rounds are the
    fight's rounds, or the clock's out of one.
- Mental Leap (p80–81) raises the Dex, Int or Wis the player picks by the starting action dice for 10 rounds. A free
  action ends it sooner, on the Schemer's own Initiative Count in a fight. Then the Schemer is exhausted for twice the
  rounds it lasted.
- Guts (p176):
  - Fatigued takes nothing off the scores or the fluid Initiative count, though the character still can't Run.
  - The Table of Ouch roll is 1d10 + the damage.
  - Under revolving door, a dead agent is set to come back 2d10 rounds after the next dramatic scene starts. The GC
    confirms the usual price when the clock gets there.
- Hard-Wired (p39) and Tunnel Vision (p82): a check with one of the 3 Hacker class skills picked on the class sheet,
  and a ranged attack with a 2-handed firearm or a hurled weapon, ignore fatigue and attribute damage on the score
  and stress's shaken penalties. A class ability's option can now ask for picks of its own.
- Must Complete the Mission (p69): dying no longer makes the Cleaner unconscious, so they may act. Being stabilized
  leaves them conscious too.
- Death Ride (p194): once the vehicle or mount stops, crashes or is destroyed, the driver's wounds bring their usual
  conditions.
- Left to the GC:
  - shaken from anything but stress, which the system doesn't tell apart: Hard-Wired and Tunnel Vision leave out
    every shaken penalty;
  - a Death Ride ended by leaving the controls while still moving;
  - the NPCs' Guts, whose fatigue the system still counts.

### M74: Final attacks and special strikes (built)
Picked after M73 from the notes still left: the final attacks feats give as the character's count begins, the uses a
round caps, and the unarmed and melee tricks that heal, poison, smash or reach further. Feats went from 83 notes to 73,
and class abilities from 96 to 93. Pure rules are in `module/rules/strikes.js`, and the Foundry side is
`module/actions/strikes.js`.
- Final attacks as the count begins (p178–190): Darting Weapon's, Follow-Up Shot's, Two-Hit Combo's and Two-Weapon
  Basics' buttons now make the attack. Each works only on the character's own count in a fight, and offers only its
  weapons: melee or hurled, a firearm or heavy weapon, or unarmed.
  - The −2 now covers the final attack too, and lasts 1 full round, until the character's count comes round again.
  - Two-Weapon Basics needs two 1-handed weapons ready, and attacks with whichever was attacked with fewer times this
    round; the player picks on a tie (p178). Its 1-handed Hands-On checks cost −2 rather than −4.
- Uses a round beside a longer period:
  - Contempt's free final attack is once a round, with uses per combat equal to the starting dice, and only at a
    standard character (p176).
  - Surge of Speed is once a round, as the book says, and Tempo's extra uses share that one (p83, p177). The sheet
    shows the period's uses left.
- Tempo (p83): from Level 5, each Surge of Speed also gives a teammate in the fight a free half action that isn't an
  attack; the player picks them. From Level 9, the extra action may be a final attack instead.
- Hurricane Kick (p188): its 5 kicks may go to other targeted opponents within reach. The player says how many each
  takes, and the first target takes the rest, at least 1. Each kick at another opponent meets that opponent's Defense
  and critical range.
- Reactions on the attack card that make no attack (p189–190):
  - Black Palm's hit offers to spend 1 action die on its exotic poison: 1d2 Con at once (DC 20), then drained 1 level
    12 hours on (DC 20). Its target is immune while it runs, and until the Con damage and drained levels are healed.
  - Vitalize is made on a teammate and deals no damage. Its hit's button restores 1 wound point and 1d6 vitality, once
    a scene for each teammate.
  - Shatter Weapon: under Total Defense, an adjacent attacker's card offers the target a Smash check at the weapon it
    used, once a round.
- Dueling Basics (p180): a melee attack at a target up to 5 ft. past Reach, once a round, leaves the attacker
  flat-footed if it misses. A melee attack at a target further out now warns that it's out of reach (p329).
- Left to the GC:
  - Hurricane Kick's attack bonus, which stays the first kick's against the other opponents;
  - who can see or hear the Tactician for Tempo's teammate, and Contempt at a target changed after the button;
  - Clobber's Athletics check, for which the book gives no DC or opposing roll, and Tighten the Noose;
  - This… is my Boom Stick!'s shotgun used as a heavy club, Trick Shot's hold, Quake Strike and Cyclone;
  - and Fortune's Fool, Tricky, Spirit Basics' and Rolling Basics' notes.

### M75: Sight, hearing and the senses (built; smoke-tested in Foundry)
Picked after M74 from the notes still left: the feats and abilities that hang on who can see or hear whom, and the
feats that sharpen the senses. Feats went from 73 notes to 71, and class abilities from 93 to 91; five more notes keep
only what's left to the GC. Pure rules are in `module/rules/senses.js`, and the Foundry side is
`module/actions/senses.js`.
- Who can see or hear whom (p352), read from the map: no wall that blocks sight (or sound) between the two tokens,
  eyes (or ears) that work, the other not invisible or hidden from them, and within 10 range increments of the sense.
  With the map's sight reading off, everyone counts as in touch, as before.
- Teammates "who can see or hear you":
  - Stratagem's count each round reaches only those teammates; the Tactician always gains their own (p83).
  - Ten Against Ten Thousand keeps from flanking only the holder and those teammates (p84).
  - Generous's boost is offered only while the teammate who rolled can see or hear the Pointman (p41).
  - Tempo's teammate list offers only those who can see or hear the Tactician (p83).
- Opponents in the holder's line of sight, with a 2-to-1 advantage (p176–177):
  - Containment Supremacy halves their Speed, rounded up to 5 ft., in the moves the system charges and limits.
  - Horde Supremacy halves each rise of their Initiative Count, rounded down: at the round's end, and as Stratagem
    raises it when a fight starts. The round's line, or the fight's opening note, names who halved it.
  - Tac-Squad Supremacy counts an opponent in CQB Range as flanked only in its line of sight.
- Senses the feats sharpen:
  - Night Training halves dim and faint light's visual range penalty (dawn, dusk and night, −30 and −60 ft.), and in
    pitch black or blinded isn't blinded against a target within 10 ft., unless deafened (p209).
  - Wind Rider halves a Notice check's visual range penalty, rounded down (p195).
  - A smoke cloud shrinks the visual range increment as Table 5.14's fog row does (−10, −20, −40 ft.), the thicker of
    smoke and fog once. Firefighter Training halves that, and fire's stress, rounded down (p208, p339, p353).
- Left to the GC:
  - Night Training's smell range, and the Scout's and Sleuth's Keen Senses scent, since the system didn't use smell (M100 does);
  - Wind Rider's gliding distance and Firefighter Training's extreme heat, which the system doesn't time;
  - Ten Against Ten Thousand's "never outnumbered" for teammates out of touch, since the numerical advantage is a
    side's;
  - Horde Supremacy's +2 damage for teammates, Blood of Heroes' temporary vitality, and the sight the other
    "who can see or hear you" abilities need (Seize the Moment, Synchronized, Overrun, Crowd Control, "Abort!");
  - Ghost Mastery's and Ghost Supremacy's invisibility to only some observers.

### M76: Drivers, mounts and familiar vehicles (built; smoke-tested in Foundry)
Picked after M75 from the notes still left: the Wheelman's familiar vehicles and what hangs on them, Rough Riding,
and the Chase feats that change how a vehicle or mount is driven. Feats went from 71 notes to 68, and class abilities
from 91 to 87; Mount Up's note keeps only what's left to the GC. The Wheelman Courier, Team Leader and Jungle Commando
premades were rebuilt with the new rules. Pure rules are in `module/rules/drivers.js`, and the Foundry side is
`module/actions/drivers.js`.
- Vehicle Familiarity (p53):
  - A button picks the vehicle or mount for the mission, among those in play. The Wheelman is familiar with 1 at a
    time, 2 from Level 12 and 3 at Level 20; a new pick takes the oldest one's place, and a new mission asks again.
  - The vehicle gains the bonus, +1 to +5, to its Defense and its Damage saves, wherever the Wheelman is. The best
    bonus counts when several are familiar with it.
  - The Wheelman's bonus to Initiative and Maneuver checks counts while they drive that vehicle, without a box to
    tick, in a chase too. The bonus to repairing or healing it is a box on the Electronics, Mechanics and Medicine
    checks.
- Soup Her Up improves only a vehicle the Wheelman picked as familiar, and the class-level cap counts only the
  improvements on vehicles still familiar (p54).
- Rough Riding (p46, p53): the vehicle the character drives reads Table 4.76's off-road column, and the speeds it
  sets: the Scout's personal, standard and heavy ground vehicles, and the Wheelman's mounts and animal-drawn vehicles
  too.
- At the controls (p193–195):
  - Mount Up gives a ridden mount its rider's Defense when that's higher, read against the same attack.
  - One Hand on the Wheel drops the Hands-On penalty from Maneuver checks that drive a vehicle or ride a mount (p103).
  - Rules fix: operating a drone leaves no time to Regroup (the drone quality, p294), unless the driver has Simulator
    Jockey.
  - Bail Out! opens Long Gone to a chase's Prey whatever its ratings. Chosen that way, the reveal says so, and the
    Prey's vehicle crashes as the round ends: when the GC moves on, or as the chase ends that round.
- Left to the GC:
  - the hours a mission gear vehicle needs at the controls before it can be picked, and Spare Keys and Trade-In;
  - a mount's Reflex save under Mount Up, since the system rolls none for a vehicle;
  - It's All Relative's other costs of lacking the focus, and Get Radical!'s jump distance;
  - the Wheelman's Manual Adjustment, which stays a use counter.

### M77: Dispositions, threats and favors (built; smoke-tested in Foundry)
Picked after M76 from the notes still left: the feats and abilities that set how NPCs feel about a character, who a
Threaten may humiliate, and the talk and favors that lean on an NPC's disposition. Feats went from 68 notes to 63, and
class abilities from 87 to 82; Security Detail's note keeps only what's left to the GC. The Gentleman Spy, Deep Cover
Agent, Team Leader and Crusading Analyst premades were rebuilt with the new rules. Pure rules are in
`module/rules/standing.js`, and the Foundry side is `module/actions/standing.js`.
- Starting dispositions (p192, p459): Mark of Conflict, Strife and Turmoil start an NPC 2 grades worse toward the holder
  when the NPC has 2 or more feats of the Mark's tree (Ranged, Unarmed or Melee Combat). A friendlier start, such as
  Professional Courtesy's, counts against it.
- Threaten (p363):
  - Rules fix: a Threaten needs an opponent within CQB Range who has lost 5 or more vitality points, or a wound, to one
    of the character's attacks this fight. A standard character, who has neither, counts once an attack deals it 5 or
    more damage. The damage card and an area attack's card note who hurt whom.
  - Glint of Madness may threaten an opponent the character hasn't hurt, still within CQB Range (p205). So may CQB
    Mastery while a ranged weapon is readied (p182), a Threaten made with One Warning (p189), and Stare Down's free
    Threaten once it's taken (p68).
- Talk and favors:
  - Hostile Negotiator (p72): a box puts the Intimidate bonus in place of the check's own on Manipulate and Networking
    checks against a target Neutral or worse toward the Counter-Terrorist.
  - Favor for a Favor (Advocate p33, Faceman p36): a box on Bribe checks, as many times a mission as the starting
    action dice, bribes an honorable target without the penalty (DC +15, error range +2 and the disposition lost on a
    failure, p165). The use is spent only on a target already honorable; the card says the penalty was waived.
  - Silver Tongue (p207): winning a seduction Conflict offers the GC a change that deals each loser 1 temporary Wisdom
    damage, never below 6.
  - Security Detail (p79): the bodyguards arrive Supportive toward the Politico and Friendly toward each teammate.
- What teammates bring a check, read from the map:
  - Follow My Lead (p36): a teammate's Falsify/Disguise check gains the Faceman's Cha modifier (at least +1) as insight
    while the Faceman can see or hear them.
  - Cleaning Crew (p69): teammates within 30 ft. of the Cleaner gain the Cleaner's Blend synergy too.
- Left to the GC:
  - Security Detail's replacement squad, and the bodyguards keeping within 30 ft.;
  - Professional Courtesy's note, which only says that Field of Expertise counts it;
  - a Favor for a Favor on a target the GC makes honorable after the roll, and where the bribe money goes;
  - Follow My Lead and Cleaning Crew for agents without tokens on the scene, since the distance can't be read;
  - Bait and Switch's d4 action die and penalty, Long Con, Old Debts' Helpful friends and True Believer's crowd.

### M78: Hiding things and finding them (built; smoke-tested in Foundry)
Picked after M77 from the notes still left: the feats and abilities that hide an object, armor, a bug or a trail, and
those that change what a search or a tracker finds. Feats went from 63 notes to 60, and class abilities from 82 to 77;
Explosive Basics' and Traceless' notes keep only what's left to the GC. The Impossible Operative, Digital Ghost,
Surveillance Expert and Team Leader premades were rebuilt with the new rules. Pure rules are in
`module/rules/hiding.js`, and the Foundry side is `module/actions/hiding.js`.
- Stashed objects (p41, p50, p162):
  - Stash It (Intruder) is a box on the Stash Item (Person) check: the object, 1 lb. or less, is missed by a search
    that reaches its result unless the search also threatens.
  - Wired for Sound (Snoop) is the same box for the character the check is aimed at: the object goes to them, hidden
    the same way. Without someone else to aim at, the check isn't made.
  - The mark offers only items of 1 lb. or less as carried, never a vehicle; an item that lists no weight counts as
    light enough.
- Big Brother (p50): its card gives the bugged area's size, up to 4,000 cubic ft. a class level, the time to place the
  bugs (1 minute a 10-ft. zone from inside, 15 from outside) and the Notice or Search DC to find them, the class level
  + 30. The feed is a box on Investigation, Search, Security and Sense Motive checks: +2 gear, +4 at Level 20.
- Nest (Sniper, p82): a box on Hide checks puts the Tactics bonus in place of Sneak's, with ½ cover or better.
- Master Key (p38): an encrypted signal's Power Rating counts lower by the stage (1, 2, 3) for the Decipher DC, beside
  Cryptographer's 2. A code's own Decipher DC is its lowest result, and software's build DC its complexity, so no other
  DC the system sets reads a Power Rating; its Request DCs were counted already.
- Armor Basics (p174): worn partial armor is 4 harder to spot under clothes. Armor Mastery gives the same when partial
  is its added type, and Armor Supremacy always.
- Explosive Basics (p176): the Reflex saves against a charge or mine its holder placed are 2 harder, not one that goes
  off on a carrier.
- Trails (p198, p209):
  - Traceless: a Tracking check aimed at the holder isn't made by a tracker without Tracking Basics once the DC plus
    the holder's Covert feats reaches 20.
  - Tracking Basics: a successful Tracking check's card says whether the quarry had lost vitality or wound points
    (damage taken, for a standard character) and names its conditions.
  - Zeroed: an Examine Media, Forensics, Canvass Area or Research check aimed at the holder says whether it turned up
    proof they're alive: only a threat or a critical success does.
- Left to the GC:
  - Explosive Basics' +4 to locate an explosive, since the system doesn't search for them, and Big Brother's bugs, which
    stay a card rather than items on the map;
  - Traceless' 2 more Challenges for a Complex Analysis Task, and its bar when the GC sets the Tracking DC on the card
    after the roll; Zeroed's public records;
  - Tracking Basics reads the quarry as it is when the check is made, not as it was when it left the trail;
  - Cryptographer's codes written, which no DC reads, and Nest's cover, which the player ticks.

### M79: Sure successes and Complex Tasks (built; smoke-tested in Foundry)
Picked after M78 from the notes still left: the six abilities that succeed anyway, and the class abilities and the
feat that change how a Complex Task or a Dramatic Conflict check goes. Feats went from 60 notes to 59, and class
abilities from 77 to 68; Long Con's note keeps only what's left to the GC. The Digital Ghost, Spymaster, Surveillance
Expert, Team Leader, Adventurer Archaeologist, Jungle Commando and Crusading Analyst premades were rebuilt with the new
rules. Pure rules are in `module/rules/sure-success.js`, and the Foundry side is `module/actions/sure-success.js`.
- Succeeding anyway (All Over the World p34, 'L337 p38, Stalker p45, Human Nature p46–47, Flawless Search p49):
  - A failure without an error that succeeds anyway counts its result as the DC, the lowest grade of success, so
    nothing that reads how far it got past the DC finds a margin. The card says so.
  - Against an opposing result: a contest's or a Dramatic Conflict round's loser wins anyway when the winner's result
    is no higher than the class levels + 20, with no margin and no critical. A conflict round won that way gives 1
    Advantage and no shift.
  - Rules fix: "Put Your Backs Into It!" covers only Athletics/Power Lifting and Athletics/Forced March checks (p74),
    not every Athletics check. It names only the check's DC, so it never wins a contest or a conflict round anyway; it
    has an effect of its own, `autoSucceedDc`, for that.
- Long Con (p70): a box on a Charisma-based check sets its result to the DC + 1, with no error or threat and no
  boosts, even with All or Nothing, and even on a conflict round's card before the round sets it. It's offered on a Complex Task's Challenges, as many times a task as the Cha modifier (at least 1), and in a
  Dramatic Conflict, as many times a conflict. In a conflict round's opposed check the result becomes the other side's
  result + 1 as the round is settled. A rule's uses may now be counted per Complex Task.
- Behind Closed Doors (p79): its box on an opposed Charisma-based check also completes 1 more Challenge on a success,
  so a critical success completes 3. In a Dramatic Conflict a box of its own adds only the 3 error range, and winning
  the round gains 1 more Advantage.
- Persistent (p32): the task card offers a button before the first Challenge. It spends and rolls 1 action die, and
  that many of the task's Challenges may be taken as 10, even where the check doesn't allow it, without the time
  doubling. The card counts them down.
- Traceless (p198): the Complex Task dialog may name whose actions the task examines. An Analysis task about a
  Traceless holder needs 2 more Challenges, 10 at most.
- Behind the Scenes (p32): a free Request in the Request dialog, as often a mission as the starting dice. It succeeds
  by itself up to DC 20, 30 from Level 11 and 40 from Level 19, and refuses a higher one before anything is spent.
- Left to the GC:
  - Long Con's lower starting Lead or Challenges against a target the Con Artist has seduced, since the system doesn't
    record who seduced whom;
  - "Put Your Backs Into It!"'s check beside an adjacent teammate, whose result the teammate may take;
  - the six abilities on an opposed check settled outside a contest or a conflict round, where the system doesn't
    know the other side's result;
  - Behind the Scenes' hour with the supporters in a city, and whether a Behind Closed Doors check is opposed, which
    the player ticks;
  - a Traceless holder's task when the GC names nobody as examined;
  - Persistent on a team's Complex Task, whose card has no single roller to offer it to.

### M80: Guarding others, Defense and cover (built; smoke-tested in Foundry)
Picked after M79 from the notes still left: the Transporter's cargo and Take the Hit, the Defense and DR that hang on
who attacks or with what, and the cover and armor feats that change what an attack can do. Feats went from 59 notes to
56, and class abilities from 68 to 62; Protect the Package keeps only its cover identity as a note. The Amnesiac
Operative and Retired Hitman premades were rebuilt with the new class data. Pure rules are in
`module/rules/guarding.js`, and the Foundry side is `module/actions/guarding.js`.
- The Transporter's cargo (p85):
  - Protect the Package's button names the cargo, a character on the scene, once a session. While it stands within
    15 ft. of the Transporter on the map, its Reflex saves use the Transporter's bonus and its Initiative Count rises
    to theirs when lower, and from Level 9 its Defense does too, each before cover and other effects.
  - Take the Hit: an attack card that hits a character beside the Transporter offers them a Reflex save, DC ½ the
    attack result rounded up, or from Level 7 the whole result against a ranged hit. Success swaps their places, and
    the attack hits the Transporter instead; its damage is rolled at them. Each Transporter gets one try an attack.
  - The cargo's count rises as counts change and as either token moves within 15 ft.
  - You Better Think Again (Level 7): an attack on the cargo within 15 ft. asks the Transporter first. A Stand Off
    against the attacker cancels the attack, with no action die and no save.
- Weapon Specialist (p51–52): the class sheet asks for the proficiency, and 1 more for each "Another proficiency"
  option. Killer Instinct (a ranged weapon only within CQB Range), Most Deadly, No Worries and Mow Down's final attack
  apply with those weapons without a box. Against attacks with them, Foibles gives +1 Defense and DR 1 that no damage
  type gets past. A class ability may now ask for picks of its own beside its options.
- Fleeting Shadow (p80): the base Reflex save counts against an attacker who has been flat-footed at any time this
  round, not only one flat-footed now.
- Horde Basics (p176): an attack that hits its personal cover is ignored. The card says so and offers no damage when
  the side's cover is all the cover the attack met: no wall or vehicle between, and no hostage or Portable Cover as
  good.
- Armor Mastery (p174):
  - Rules fix: the +1 Defense counts only in the armor types chosen with Armor Basics and Armor Mastery, not in any
    armor. Armor Supremacy gives it in every type.
  - No Coup de Grace may be made on the wearer unless they're helpless, so Curb Stomp's sprawled target doesn't count.
- "Not the Face!" (p206): under Total Defense or Fighting Defensively, Charisma damage is cut by the Cha modifier.
- Left to the GC:
  - a cargo that's an item, the cover identity that comes with the cargo, and a cargo or Transporter without a token on
    the scene, whose distance can't be read;
  - Take the Hit for an item, against a Strafe or an area attack, or once the damage is rolled;
  - Foibles' dodge bonus against an attack that ignores dodge bonuses (a laser, gatling Autofire), which still counts it;
  - Horde Basics' cover beside a wall or a hostage, where the GC rolls which cover was hit (p347);
  - Showdown's free Stand Off, which stays a use counter, and Weapon Specialist's options on an agent built before
    M80 until the proficiency is picked.

### M81: One-off weapon rules (built; smoke-tested in Foundry)
Picked after M80 from the notes still left: the weapons whose own descriptions change how they're loaded, worked or
fired, which M57 left to the GC, and the incendiaries whose fire won't go out as fire does. Weapons went from 51 notes
to 40; white phosphorus' note keeps only its hot casing. Feats and class abilities are unchanged, and no premade
carries these weapons. Pure rules are in `module/rules/weapon-quirks.js`, and the Foundry side is
`module/actions/weapon-quirks.js`.
- Loading and working the weapon (p312):
  - The Reutech Striker's spring must be wound after each reload before it fires. The weapon's sheet has the button:
    1 full action, or 2 for a character with Strength below 11, a full action at a time in a fight. Until it's wound,
    the attack is refused.
  - The SPAS-12 and SPAS-15 switch to pump action, and back, with a half action while held ready. Switched, they have
    the manual action (−2) quality and 1 less error range, with no box to tick on the attack.
- Rules fix: manual action costs the Initiative Count nothing on the first attack since the weapon was reloaded
  (p304). Each reload gives the weapon a new magazine, and the attack card reads whether it has fired from it yet.
- Firing (p310–311, p313):
  - The Browning M2hB fires in Single-Shot mode only every other round in a fight. A Burst or Full Auto isn't limited,
    and Cover Fire and Suppressive Fire don't count as Single-Shot.
  - The Hecate II's suppressor is destroyed when the rifle fires a round that isn't subsonic through it: subsonic
    ammunition, or the .50 BMG Subsonic entry, spares it. Cover Fire and Suppressive Fire count too. The chat says
    so.
- Lasting fire (p307, p315):
  - Thermite's fire, from the thermite grenade or a bomb built from 1 lb. blocks, doesn't burn down or spread at the
    round's end. It rolls 1d4 instead, and drops by 1 on a 4, on the map and on a character it set alight. Water, a
    blanket, an extinguisher and rolling on the ground don't lower it. DR still counts against its damage, less its
    armor-piercing.
  - White phosphorus' fire can't be lowered by dropping and rolling. Water, a blanket and an extinguisher still work.
- Left to the GC:
  - the Masterkey's underbarrel mount and Recoil, since a weapon isn't installed in another weapon (M52 left the
    underbarrel footnote too);
  - the Neostead's two magazines and the Hawk's and Milkor's loading order, which one weapon's loaded ammunition
    can't tell apart;
  - the LAW's collapsed Size, the Sten's loaded magazine, the DShK's carriage, the boomerang's return and the combo
    chain's throw;
  - the SR25's quieter suppressor, since the system makes no check to hear a shot, and white phosphorus' hot casing;
  - backblast, mortars under open sky, the flamethrowers' unlit spray and tank, and thermite on equipment, whose
    Damage saves are the GC's.

### M82: Recordings, taps and listening gear (built; smoke-tested in Foundry)
Picked after M81 from the notes still left: the recording devices, whose Search/Perception result caps the Examine
Media checks made on what they record, and the voice modulator, Media-safe gadget, taps, tap detectors and fiberscope
that change what a recording or a listener can get. Gear went from 60 notes to 44, and gadgets from 103 to 102; the
cellular interceptor's note keeps only what's left to the GC. Feats and class abilities are unchanged. The Spymaster
premade's camera and tape recorder were given the new rules, so premade agents went from 52 notes to 50. Pure rules are
in `module/rules/surveillance.js`, and the Foundry side is `module/actions/surveillance.js`.
- Recording (p288): a camera's or tape recorder's sheet has a Record button. It makes a Search/Perception check with
  the device's Cap column (+5 commercial-grade, +10 professional-grade), and the card's button keeps the recording on
  the device: its result, grade and media. The device must be carried, intact and switched on.
  - Aimed at someone with a working Media-safe gadget of the user model, the check takes −10 to its result cap
    (p282).
  - Aimed at someone speaking through a voice modulator that's switched on, a recording with sound keeps their voice
    masked (p280).
- Examining a recording (p113–114): the device's sheet makes an Analysis/Examine Media check on one of its
  recordings, at Table 2.17's DC and error range for its grade (15, 20, or 30 with +1 error range). Its result cap is
  the examiner's own or the recording's Perception result, whichever is lower. The card's button counts what it
  gleaned:
  - a success gleans 1 clue, and a critical success 1 more for each die spent on it, 5 at most;
  - a failure gleans nothing, and an error an inaccurate clue the GC gives. The next try must enhance the recording
    first: a check at that DC + 10 that gleans no clue. A failed enhancement leaves nothing more to learn;
  - a masked voice is unmasked once its recording has given 3 clues.
- Taps (p279–280): a tap's sheet has the GC's button for each minute of a call. Each caller picked rolls
  Notice/Awareness to hear it click, at DC 20 for a physical tap or 30 for a wireless one, 5 lower with a working tap
  detector. The cellular interceptor's tap can't be heard.
- The fiberscope's box on Notice and Search checks (p288) gives its −5 result cap and, with a target on the map, a
  visual range increment of 5 ft. Looking through it, the check is made by sight alone.
- The encrypted tactical radio's note is dropped: its Decipher DC, 5 × its Power Rating (p279), was counted already.
- Review fixes: Examine Media is a Secret check, so its card's count button is the GC's, and a player's sheet no longer
  shows a recording's clues or an enhancement owed, which would tell an error's inaccurate clue from a real one.
  Well-Rounded's boosts no longer lift the cap past the recording's result, and a recording deleted before its check
  says so.
- Left to the GC:
  - which clues a recording holds, the other Examine Media conditions (black and white, grainy audio, old media, a
    recorder in motion), which the dialog's Table 2.17 picks add, and film loads;
  - clues from different recordings of the same masked voice, which each recording counts alone;
  - the Media-safe gadget model, which hides only the gadget from a recording of whoever carries it;
  - the length of a call, callers without a token on the scene, and the cellular interceptor's setup;
  - the field glasses, whose table gives Wis × 100 ft. as a flat maximum distance while their text says they raise
    the visual range, and the TEMPEST interceptor, laser microphone and SATCOM relays.

### M83: Sneak attacks, stances and close-quarters reactions (built; smoke-tested in Foundry)
Picked after M82 from the notes still left: the feats and abilities that change where sneak attack damage reaches, the
reactions and stances that answer an opponent up close, and the abilities that stop a hit at 0 or end a hidden
character's invisibility. Feats went from 56 notes to 51, and class abilities from 62 to 58. Rolling Basics keeps only
Forward Stance's move as a note. The Adventurer Archaeologist's and Impossible Operative's class data were given the
new Lifeline and Tricky rules, so premade agents went from 50 notes to 48. Pure rules are in
`module/rules/close-combat.js`, and the Foundry side is `module/actions/close-combat.js`.
- Sneak attack damage (p341), which joins only a Standard Attack, never one converted between lethal and subdual,
  and a ranged one only within CQB Range:
  - Bludgeon (p195): a lethal attack converted to subdual keeps its sneak attack dice, as subdual damage. Subdual
    converted to lethal still loses them.
  - Ranged Sneak Attack (p82): with a 2-handed firearm or a hurled weapon, sneak attack reaches targets as many range
    increments away as the Sniper's class level, past CQB Range.
- Snake Strike (p177): its free draw and Feint is once per opponent a combat. The opponent's combatant keeps who has
  used it on them, won or lost. Used again on the same opponent, the Feint costs its usual half action, and the
  player is told why.
- Reactions up close:
  - Tricky (Intruder, p41): an adjacent attacker who misses by 5 or more offers a free Tire, once a round, made with
    Acrobatics (Dex) in place of Resolve (Con). A reaction's free maneuver may now name the skill it's made with.
  - Open Stance (p191): the free Grapple or Trip after a miss reaches only an attacker within the holder's Reach. The
    attacker is drawn into the holder's square first; one beyond Reach is refused with a warning.
  - Closed Stance (p186): an opponent in the boxer's square takes no bonus 5-ft. step. Their 5-ft. step out costs a
    move action, and while the boxer can act, a player's move is refused unless it's a Withdraw, as beside any
    opponent (p328).
  - Rolling Basics (p189): Stand Up is a free action, so it no longer counts as a move.
- Lifeline (Explorer, p35): as a hit lands that would take the Explorer or an adjacent teammate from 1 or more vitality
  below 0, the Explorer's player is asked. Yes stops it at 0 vitality and flat-footed, and the rest of the damage is
  lost. A hit that would take the Explorer's own wounds from 1 or more below 0 is asked about the same way: 0 wounds
  and sprawled. Each use is spent only when it's taken in time, a class level's worth a session, and a massive damage
  save counts only what the character suffered. The old "Hold at 0" button is gone.
- Master of Camouflage (Guide, p75): its invisibility goes for 1 minute when the Guide moves faster than ½ their Speed
  in a round (rounded up), attacks or draws a weapon. A Grapple, Disarm, Taunt, Threaten or Trip is an attack action
  too (p358–359, p363). Until the minute is up, a Stealth or Hide check makes them hidden, not invisible.
- Left to the GC:
  - sneak attack against a target whose vitals are out of reach, and Ranged Sneak Attack's braced hurled weapons,
    which the class data still reads as 2-handed ranged weapons for the extra dice;
  - Snake Strike's weapon not yet used this combat, and its sneak attack die, which stays a box;
  - Open Stance's Reach with a weapon that lengthens it, and a pull where the map can't tell the distance;
  - Closed Stance and Open Stance off a square grid;
  - Lifeline for an Explorer off the map or not beside the teammate, and for a hit that comes without a report (a
    silent hit);
  - Master of Camouflage's "drawing attention", such as shouting, and a fast move outside a fight, which the system
    doesn't time.

### M84: Fixing, building and taking things apart (built; smoke-tested in Foundry)
Picked after M83 from the notes still left: the class abilities and feats that change how a Mechanics, Electronics or
Security check on gear comes out, how hard it is or how long it takes, and the feat that lets a failed check begin
again. Feats went from 51 notes to 49, and class abilities from 58 to 55. `npm run cross-class` refreshed the
Pointman's and Schemer's copies of Manual Adjustment, and the Wheelman Courier's and Team Leader's class data were given
the new rules, so premade agents went from 48 notes to 44. Pure rules are in `module/rules/workshop.js`, and the
Foundry side is `module/actions/workshop.js`.
- Manual Adjustment (Wheelman, p52–53):
  - A failed Mechanics check that may be retried offers its roller a "Whack it" button on the card, while a use is
    left, when the DC is no higher than the class levels + 20. From Level 11 it covers Electronics checks too, and
    from Level 19 Security checks.
  - The whack is a half action and spends one of the session's uses, as many as the starting dice. The failure
    becomes the lowest grade of success: its result counts as the DC.
  - It works on an error too, as long as no die has been spent to make it a critical failure. After the whack there's
    no error left to activate.
  - The levels of every class that grants it add up, each class once, on every skill it covers; a Pointman's or
    Schemer's cross-class pick counts as Level 2.
    The old "Whack it" button on the sheet, which only counted uses, is gone, and the ability is never a box in the
    roll's dialog.
- Weapon Focus (p178): Build, Modify and Repair checks on a weapon of the picked proficiency are 10 easier, never under
  DC 5. The card and the build dialog say so. Table 2.8's time and money still go by the item's Complexity, and a
  vehicle weapon's proficiency comes from its type (a bomb is Indirect Fire, a missile or torpedo Guided).
- Disable and Sabotage cards now show the time the item's Complexity sets on Table 2.8, with no money (p128–130,
  p141–143). Before, they showed none, since neither check has a DC. Breakdown (Inventor, p78) reads a Disable check's
  time at the Complexity 10 lower.
- False Start (p202): a failed unopposed check with the chosen Basic Skill feat's skills that takes longer than 1
  round says on its card where it may be stopped and begun again (Table 3.1: the next round, minute, 10 minutes, hour,
  day, week or month). An aborted check spends only half its money and materials, rounded down.
- Left to the GC:
  - Manual Adjustment on a check with no DC (Disable, Sabotage) or one settled against an opposing result;
  - Weapon Focus on a weapon whose category Table 4.77 doesn't list, such as a gadget;
  - False Start on a check whose time varies or is rolled (Table 2.8's dice, a Complex Task's Challenges), and the
    materials to replace before the restart;
  - Breakdown on a Disable check the GC runs as a Complex Task;
  - Micro-Miniaturized's smaller Mechanisms, the Inventor's Assembly (still a use counter) and so Edison's quicker
    assembly, Field Test's pick under test, and Disease Basics' and Poison Basics' safety while making a contagion,
    since the system doesn't expose the maker on a Genetics or Pharmacology error.

### M85: Action dice that come and go (built; smoke-tested in Foundry)
Picked after M84 from the notes still left: the bonus action dice that go at a fight's or a scene's end, pass from one
agent to another, are traded with an opponent, or come in another size than the pool's. Feats went from 49 notes to
47, and class abilities from 55 to 52. No premade agent holds these abilities. Pure rules are in
`module/rules/bonus-dice.js`, and the Foundry side is `module/actions/bonus-dice.js`.
- Dice that don't last: the pool notes how many of its dice go at a fight's or a scene's end, and the sheet's tooltip
  says so. They're spent first, and only what's left of them goes.
  - Hot-Blooded's dice (Grunt, p73) go at the fight's end, and Adrenaline Junkie's (Stuntman, p83) at the scene's.
  - As the fight starts, the Grunt's player is asked whether to pass one of Hot-Blooded's dice to a teammate in it.
    Nobody takes more than 1 from a Grunt in a fight.
- Dice held apart: a die of another size than the pool's is kept beside it, with how long it lasts. A check card
  offers each one as a boost of its own size, and it may pay for a critical success. The sheet lists them, and their
  owner may drop one spent on something else.
  - Bait and Switch (Con Artist, p70): an opponent's Investigation or Sense Motive check aimed at the Con Artist, once
    it succeeds against a DC, offers the Con Artist's player a d4 for the scene, once a card. A check rolled against
    someone without targeting them (an opposing Detect Lie) counts as aimed at them.
  - Fortune's Fool (p191): a check whose error an opponent activated with dice offers its roller a trade, once a card.
    They give up 1 of their dice, from the pool or held apart, and take a die of the spent die's size for the session.
    The die given up is gone, and the opponent gets nothing back. An opposing agent's die is their pool's. The GC's dice
    have no size until they're rolled (p399), so the GC's is the size of the NPC the check or attack was aimed at, by its
    type (p454). With no NPC named there's no trade.
  - Improved Fortune (Pointman, p43): each teammate's dice are of the size the Pointman's career level sets. One that
    isn't the teammate's pool size is held apart for the session. With several Pointmen, the largest dice count first,
    3 at most in all.
- Fortune Favors the Bold (p191): a die that would step past a d12 is 2 d6 instead. Every die gained gives 2 then: the
  session's, an award (still one award's XP), and any ability's. A die of another size gained later takes the steps
  too, so a d4 from Bait and Switch is a d6.
- Left to the GC:
  - Bait and Switch's Level 9 penalty, and a Sense Motive check settled in a contest or a Dramatic Conflict round,
    which isn't against a DC on its card;
  - dice held apart spent on a damage roll, Defense, healing or anything else no check card offers, which the sheet
    drops by hand;
  - Fortune's Fool against the GC when the check names no NPC, and a die handed back by a refused change, which the
    pool takes as a lasting die;
  - Improved Fortune's extra dice for abilities that count a teammate's starting action dice.

### M86: Covers, identities and looking harmless (built; smoke-tested in Foundry)
Picked after M85 from the notes still left: the feat and class abilities that give a character identities to hide
in, hand matching ones to others, soften what the team's exposure costs, or make an agent look too harmless to attack.
Feats went from 47 notes to 46, and class abilities from 52 to 48. The Deep Cover Agent's and Gentleman Spy's Flawless
Identity was given the new rules, so premade agents went from 44 notes to 42. Pure rules are in
`module/rules/identities.js`, and the Foundry side is `module/actions/identities.js`.
- Flawless Identity (p211):
  - The feat's New identity button makes an alternate identity: a cover identity of Power Rating 6, with a name, a
    Profession focus and 2 Interests. Up to the starting action dice may be made at any time; past that, one is
    replaced only in a mission's Intel Phase, as is a defined one's focus and Interests.
  - Assume identity costs 1 action die, and Drop identity is free. While the agent is in an identity, its Profession
    focus is offered in the check dialog and counts for synergy, and its Interests can be claimed on rolls. The sheet
    still edits only the agent's own.
  - While the agent is in it, the GC's Look into it on the identity is refused: only a successful brainwashing
    uncovers them.
- Usual Suspects (Illuminatus, p76): from Level 7, each linked identity it hands out is an alternate identity for the
  teammate. The teammate defines its focus and Interests from its sheet, then gets into it for 1 action die.
- Protect the Package (Transporter, p85): from Level 5, a character cargo holds a cover identity matching each of the
  Transporter's that isn't blown. A match goes when the Transporter's is blown or lost, or a new cargo is named, who
  gets matches of their own.
- Shadow Cabinet (Illuminatus, p77): as the GC charges an agent with exposure, an Illuminatus teammate's player is
  asked, once a session, whether to lower it by 1 Reputation or $50,000. It never leaves less than that.
- Terminally Harmless (Illuminatus, p76): as a fight starts, the player is asked whether to make the Blend/Stealth
  check, with Dex or Cha, whichever is better. The card's GC button rolls each opponent's Sense Motive (Wis) with the
  Vision tag, and Apply compares them. A fooled opponent's attack with the Illuminatus targeted is refused for the class
  level's rounds, counting the first. The GC is warned and may go on. It ends early once the Illuminatus readies a
  weapon, takes an attack action or makes an Intimidate check.
- Left to the GC:
  - an alternate identity's suppressed feats and ranks, its 1 minute to get into character, and what a brainwashing
    that uncovers the agent proves;
  - Protect the Package's false shipping papers for an item cargo;
  - Shadow Cabinet on exposure charged some other way, such as a failed Undesired Attention task;
  - Terminally Harmless against an area attack or a Strafe, which choose no target, and a tie the bonuses don't break,
    which fools no one until the GC rolls it off;
  - Cryptographer's codes written and Permanent Record's Advantages, which the system doesn't model.

### M87: Friends on call (built; smoke-tested in Foundry)
Picked after M86 from the notes still left: the class abilities that call people in, who come some hours later, only in
a city, or as a new detail once the first is gone. Class abilities went from 48 notes to 44, and premade agents from 42
to 35: the Gentleman Spy, Deep Cover Agent, Field Gadgeteer, Wheelman Courier, Spymaster and Team Leader were rebuilt.
Pure rules are in `module/rules/friends.js`, and the Foundry side is `module/actions/friends.js` with
`module/actions/companions.js`.
- People on their way: someone called in for later waits on their caller until the game clock reaches their time, or
  the GC brings them in with the button on the card that announced them.
- Backup (Faceman p37, Guide p75): Call a friend asks for a standard NPC from the compendium, a skill at Grade VIII,
  and, if the player likes, the friend's name and gear pick. The friend is of the stage's Tier, with 1 more gear pick of
  the stage's Caliber, Supportive toward the caller, and turns up 1d6 hours later. They leave as the scene they arrive
  in ends.
- Old Debts (Faceman's, Pointman's and Schemer's Masks, p36): the friend turns up in 1d4 hours, Helpful.
- Faculty, Friends on the Force and Pit Crew (p44, p48, p53) are refused where the scene's or Region's terrain is set
  and isn't urban. Their helpers' grade I kits were already counted: an NPC's check takes it to have the gear it needs.
- Security Detail (p79): once the mission's first detail has come, New detail rolls a Request check (d20 + the Request
  bonus) against DC 15, +10 for each new detail summoned this mission. Bodyguards still standing are dismissed first, if
  the player agrees. A success sends for an identical detail, 2d6 hours away, for the rest of the mission.
- Left to the GC:
  - Backup's 1 task, and the bodyguards keeping within 30 ft.;
  - Friends on the Force leaving after a wound or half their vitality, which a standard NPC doesn't track;
  - a city's options in a scene with no terrain set, and Cover-Up's and Connected's own city and crowd conditions;
  - captured bodyguards, which the GC removes;
  - Spare Keys and Trade-In (Wheelman, p53), which are about vehicle picks, not people.

### M88: One action against everyone around you (built; smoke-tested in Foundry)
Picked after M87 from the notes still left: the feat and class abilities that take on every opponent around the
character with a single action, one roll for them all or one area. Feats went from 46 notes to 45, and class abilities
from 44 to 41. No premade agent holds these abilities. Pure rules are in `module/rules/sweeps.js`, and the Foundry side
is `module/actions/sweeps.js`.
- Sweeps: a maneuver against several opponents at once posts one contest card for each. The acting side rolls a single
  check from any of them, and every card reads it. Each opponent resists on their own card, and the GC resolves each
  card as an ordinary contest, with its usual outcome.
- Quake Strike (Brawler's Ploy, p68): a full action that Trips every adjacent opponent. The Brawler is sprawled by their
  own critical failure or any opponent's critical success. Since the Brawler rolls once, a Size difference goes on each
  opponent's side of their card.
- Fan Service (p205): a Feint or Diversion asks whether to target every opponent in range at once, as a full action,
  when more than one is. That's the adjacent opponents for a Feint, and for a Diversion those the character and they
  see each other. No answers it as usual, against the target alone. The Impress swap is asked once for the sweep.
- Cyclone (Raptor, p80): a full action that deals the readied secret weapon's standard damage in a blast centered on the
  Raptor's square, with a 1-square increment. The Raptor and their side are spared, and the Raptor is flat-footed after.
  It's refused while bound or held. From Cyclone II, the damage is the weapon's maximum, with takedown, and takes the
  first and second increments in full before dropping off. Blasts take a number of full rings (`blastDamage`).
- Bamboozle (Virtuoso, p87):
  - The Lecture button targets the user's targets as the willing listeners. Its card's GC button rolls each listener's
    Will save against the Virtuoso's Profession bonus. A failed save's Apply fixates the listener on the Virtuoso for
    rounds equal to the Intelligence modifier.
  - From Level 8, Bluff checks offer a synergy bonus of half the key skill's ranks for talking about the field.
- Left to the GC:
  - a sweep made with a trick, a Quake Strike's or Fan Service's opponents that the GC adds or removes by hand, and
    critical results the Size shift would change on a tie;
  - which melee or hurled weapon is the Raptor's secret weapon before a Signature Gear pick names it, and a cyclone
    made with a grenade, which the GC throws as usual;
  - whether a listener is willing, and the time spent talking about the field before a Bluff check.

### M89: Cover that's better than it looks (built; smoke-tested in Foundry)
Picked after M88 from the notes still left: the feats and class ability that make a character's cover better, count it
as scenery cover, or end what it gives once it's gone. Feats went from 45 notes to 42, and class abilities from 41 to
40. The Amnesiac Operative's and Retired Hitman's Portable Cover was given the new data, so premade agents went from 35
notes to 33. Pure rules are in `module/rules/cover-feats.js`, and the Foundry side is `module/actions/cover-feats.js`.
- Stacking cover (p347): the best personal cover in the character's square (a hostage, Horde Basics' cover) and the
  best scenery cover between them and the attacker (walls, the vehicle they ride, Portable Cover) add up, to total
  cover at most. Before, the attack took only the best of them. Blast saves start from the same reading.
- Portable Cover (Soldier, p51): its ¼, and from Level 20 ½, is scenery cover, so it adds to a hostage but not to a
  wall.
- Aquatic Training (p208) and Home Turf (p209): cover of ¼ to ¾ is ¼ better, so ¾ cover counts as total. Each rise
  is a feat rule with its circumstances, asked where they can't be told: among the Reflex save dialog's feat boxes,
  and in the attack dialog's box for the target's cover. The targeting readout and blast saves count those that apply
  or likely do.
  - Aquatic Training's is likely in aquatic terrain (the scene's or Region's), so its box starts ticked there. There's
    no box underwater or in other terrain the map reads.
  - Home Turf's new On home turf button marks the character as on their home turf for the scene. While marked, the
    cover rise, the feat's raised caps and its cheaper criticals apply without being asked.
- Feat rules: the condition `likely` asks a rule, ticked to start with while its other circumstances hold, and the
  feat boxes may be another character's (a target's cover rules in the attack dialog).
- Superior Cover (p177):
  - Rules fix: the DR and −2 last 1 full round (until the character's next count), not to the round's end.
  - Hunker down starts from the cover's Reflex bonus as the map and the character's side show it, and is refused
    with no cover.
  - The DR ends once no cover is left, which the GC's client reads again as tokens move and statuses change (a
    Soldier going flat-footed takes Portable Cover away). Cover set by hand with none on the map lasts until the
    character moves.
- Left to the GC:
  - whether cover really comes from being partly submerged, and where an agent's home turf is;
  - a Strafe's targets, which keep their own cover box, and the cover a Horde Basics hit lands on once a rise makes it
    better;
  - Superior Cover only in the character's own Initiative Count, and against which attacker the cover counts when
    the map shows it from some opponents and not others;
  - Ghost Mastery's and Ghost Supremacy's cover against only some observers.

### M90: Holds, chokes and clubbing (built; smoke-tested in Foundry)
Picked after M89 from the notes still left: the feats that hold an opponent some other way than a grapple's, choke
them, or swing a weapon in a grapple or a shotgun as a club. Feats went from 42 notes to 38. No premade agent holds
these feats. The Assassin NPC's Garrote Basics was given the new rules, so NPCs went from 21 notes to 20. Pure rules
are in `module/rules/holds.js`, and the Foundry side is `module/actions/holds.js`.
- Garrotes in a grapple (p305, p359): a garrote is 2-handed, but it's made for grapples, so the attack dialog's Grapple
  action is offered with one in hand. Before, only unarmed or 1-handed weapons could grapple.
- Clobber (Battering Blows, p178): the attack dialog's Grapple action offers Clobber as a trick, holding a readied melee
  weapon. The grapple check takes −2, or −4 with a 2-handed weapon, which may grapple for it (Clobber is picked at once).
  - Won, it deals the character's standard unarmed damage, then the weapon's standard damage, each a card of its own.
    The weapon's damage is dealt again with Darting Weapon, and again with Flashing Weapon, each time with takedown. The
    target is moved into an adjacent empty square the GC picks, and no grapple benefit is taken.
  - Won or lost, the grapple ends, and the character's attacks on that opponent are refused for the rest of the round.
    The GC is warned and may go on.
- Garrote Basics (p180–181):
  - Each opponent the character takes hold of while holding a readied garrote is mute until the hold ends. It costs
    the character none of the hand-over-the-mouth benefit's −2.
  - Tighten the Noose is offered in place of a benefit once the winner's grapple check scored a threat against an
    opponent they hold. That opponent holds their breath as if for twice their Con score in rounds already (p351), and
    can't breathe again until the hold ends, they get free, or they die.
- Trick Shot (p185): a hit with a non-grenade hurled weapon whose damage is lethal offers its hold in place of the
  damage. The damage is rolled anyway, and its card then applies nothing. The target breaks free with a half-action
  Athletics (Str) check whose DC is the damage. Each further hold in the same round adds its damage to that DC, for
  one check against them all.
- This… is my Boom Stick! (p185): attacking with a readied shotgun at an opponent in reach, or with no one targeted,
  asks whether to fire it or club with it. A club attack is made with the heavy club's damage, threat and error ranges
  (p252) as a Blunt melee weapon, and counts as trained with Shotgun proficiency.
- Fixed on the way: a held breath started again kept an earlier failed save's suffocation, since the flag update
  merged it back in (p351).
- Left to the GC:
  - which square a clobbered opponent lands in when none beside them is empty, and a Clobber made with an off-hand weapon;
  - an improvised garrote not named one, and who else may hear a garroted opponent;
  - how long a noosed opponent who's dying lasts;
  - Boom Stick's +4 save DCs and push on a club attack, which only its shots get, and the shotgun's upgrades, whose
    modifiers count on a club attack as on a shot;
  - a Trick Shot hold on an opponent already held some other way.

### M91: Back channels (built; smoke-tested in Foundry)
Picked after M90 from the notes still left: the feat and class ability that get gear around the usual Request: through
informants outside Faction channels, or by raising the mission's Caliber in the Intel Phase. Feats went from 38 notes to
37, and class abilities from 44 to 38 (Sources' two stage notes in the Sleuth and in the Pointman's and Schemer's
cross-class copies). The Spymaster and Team Leader hold the cross-class Sources and were rebuilt, so premade agents
went from 33 notes to 29. Pure rules are in
`module/rules/back-channels.js`, and the Foundry side is `module/actions/back-channels.js`.
- Sources (Sleuth, p47): the Ask your sources button makes a Request check through informants, as many times a session
  as the starting action dice.
  - Sources I asks for a dossier, Sources II for skill training too, and Sources III for legal immunity too. The
    Pointman's and Schemer's cross-class pick is Sources I.
  - It spends a Reserve pick of the item's category (Tradecraft for a dossier or legal immunity, Resources for skill
    training), or one a Caliber rise gave, and no action dice. It rolls d20 + the Request bonus with the class level in
    place of the career level. The feats' and abilities' Request bonus for that category counts, and the Faction's Tools
    and Sites don't. The mission's Caliber still caps it, as Procure and Total Control change it.
  - A granted card adds only an item of the kind asked for, and the card says it took 1 hour with informants.
- Skill training may be gained only in the Intel Phase (p284): outside it, a Request's, a Reputation pick's or a gear
  swap's card no longer offers it. Sources II's card does.
- Total Control (p211): the Raise the Caliber button works in the Intel Phase, once a mission for the whole team. The
  player picks the member who pays, whose player is asked. That member discards 2 action dice now, and starts every
  later session of the mission with 2 fewer. The GC's client raises the Caliber by 1, and each agent gains its Reserve
  pick and 3 Reserve Common Items (p223). The GC gains no dice, which come only with the GC's own rises (p400). The
  pledge goes with the mission's end.
- Left to the GC:
  - Sources' hour with informants on the game clock, and the request's ways around Faction channels that the system
    doesn't model, past the Tools and Sites;
  - feat boxes a Request asks about (Local Hero's home turf), which a Sources request doesn't offer;
  - a Total Control member with fewer than 2 dice left at a session's start, who discards what they have.

### M92: Gear you call your own (built; smoke-tested in Foundry)
Picked after M91 from the notes still left: the gear feats about the items a character makes their own, their favored
gear, the gear they keep clean, and the gear they shield. Feats went from 37 notes to 33. The Field Gadgeteer holds
Clean and Polished and was rebuilt, so premade agents went from 29 notes to 28. Pure rules are in
`module/rules/own-gear.js`, and the Foundry side is `module/actions/own-gear.js`.
- Favored, Signature and Trademark Gear (p199) pick one of the agent's Possessions from a list. The agent sheet warns
  when a favored item isn't a Possession or is above ⅓ the career level's Caliber, when two copies name the same item,
  and when Signature Gear names no favored item or Trademark Gear no Signature Gear item.
- Favored Gear's session start: as the GC starts a session, each favored item is set against the mission's Caliber.
  - Below it, the agent gains the difference in dice held apart for the item. A skill check's dialog picks the item
    it's made with (Made with), and its card then offers those dice as boosts. An attack with it offers them only to
    activate a threat. No other card offers them, and they can't be traded.
  - Above it, the agent's player discards the difference in dice, or sets the item aside for the rest of the
    mission: it counts as neither carried nor worn, its rules and gear-sheet buttons stop, attacks with it are refused,
    and checks can't be made with it. Without the dice, it's set aside. With no player there, the GC chooses.
- Trademark Gear: the boosts of its checks (made with its item, which also takes its bonus) and of its weapon's damage roll 2 dice
  a die.
- Clean and Polished: attacks with a Possession weapon cost an opponent the extra die to activate their error without
  asking. A Possession set down keeps the game time it went. Picked up after more than 24 hours, the feat no longer
  counts for it, until the Clean a Possession button spends 1 hour on it. Skill checks made with it read it from the
  dialog's Made with.
- Mother Hen: before a carried Possession saves against a Smash, acid on the armor its owner wears, fire or acid on
  a damage card's item saves, or a hit that may set off a carried explosive, its owner's player may roll a Reflex save against the damage. On a success they take half, rounded up, past
  their DR unless it's armor they wear, and the item saves against the rest.
- Left to the GC:
  - favored dice on checks the dialog doesn't ask about (a save, a check rolled without the dialog), and which item a
    skill check is made with, which the player picks;
  - re-choosing a favored item at a new level, which the feat's sheet allows at any time;
  - whether a Possession not marked carried is really away from its owner, and Clean and Polished on skill checks;
  - Mother Hen against other harm to a Possession (a Repair check's error, an Optimize, a vehicle crash).

### M93: The workbench (built; smoke-tested in Foundry)
Picked after M92 from the notes still left: the feats and class abilities about gadgets, codes, computers and the gear
an Inventor builds or tests. Feats went from 33 notes to 31, and class abilities from 38 to 34. The Digital Ghost holds
Custom 'Ware and Cryptographer and was rebuilt, so premade agents went from 28 notes to 26 (the Team Leader was rebuilt
too, for Master Key's software cut in the Pointman's cross-class copy). Pure rules are in `module/rules/workbench.js`,
and the Foundry side is `module/actions/workbench.js`.
- Field Test (Inventor, p77): the Field test button works in the Intel Phase, once a mission. It puts a requested pick
  under test for the mission, or from Level 7 2 picks at −1 or 1 at −2. Attacks with it, and checks made with it as
  their kit, take the cut by themselves. Other skill checks take it when the dialog's Made with picks the item.
- Assembly (Inventor, p77–78): the Build from Reserve button, once a session, picks one of the Inventor's gear tables
  (the gear compendiums' top folders), claiming a new one while the class level allows (1 at Level 3, 1 more at 5, 7
  and 9), then a pick on it of Medium or smaller Size and Caliber ½ the class level at most. It spends as many Reserve
  Common Items as the Caliber, and the item comes as assembled mission gear with +2 error range. Its card gives the
  time, the Request DC in minutes. The gear sheet's Strip for parts gives back ½ the Caliber in Common Items.
  - Edison (p78) halves the time, rounded down, 1 minute at least.
  - Smartgun (p78) counts the career level as the base attack bonus with a Medium or smaller non-tactical weapon
    assembled or under test, without asking.
- Cryptographer (p210): a code written counts its Power Rating 2 lower, so a critical success's second Challenge
  reaches 2 past the computer's Power Rating. Rules fix: its Request cut counts only codes; Master Key's counts codes
  and software (p38).
- Micro-Miniaturized (p199): a miniature gear pick may be 2 Sizes bigger than its Housing, and its Recoil +5 applies
  only while it's still bigger once counted 1 smaller. The gadget sheet warns about a miniature too big for its
  Housing, which it didn't before (p281).
- Custom 'Ware (Hacker, p37–38): loading a computer is refused outside the Intel Phase. While it's loaded, the computer
  shows its security software, and a hacking Prey defending with it has that Security Power Rating, or the GC's if
  higher.
- Permanent Record (Illuminatus, p76): a Shred the Illuminatus's side wins takes the Wisdom modifier (at least 1) more
  off the losing side's cover identities.
- Action rules: `intelPhase: true` refuses an action outside the Intel Phase.
- Left to the GC:
  - Assembly's minutes on the game clock, and a weapon "modified" with Assembly, which the system doesn't mark;
  - a skill check made with an item under test or assembled, which the player ticks;
  - a hacker's Custom 'Ware computer lost or destroyed, after which only the next Intel Phase loads another (the use
    is once a mission already).

### M94: Shoulder to shoulder (built; smoke-tested in Foundry)
Picked after M93 from the notes still left: the feats and class abilities whose benefits reach the holder's teammates.
Feats went from 31 notes to 29, and class abilities from 34 to 31. The Digital Ghost holds Synchronized and the Team
Leader Improved Fortune, so premade agents went from 26 notes to 24; every premade was rebuilt for the new fields. Pure
rules are in `module/rules/teamwork.js`, and the Foundry side is `module/actions/teamwork.js`.
- Temporary vitality, new to the system (Blood of Heroes, p84; the book says nothing more of it):
  - a hit's vitality damage takes it first, though never damage that goes to wounds, and the damage card says how much;
  - healing doesn't restore it, and a second grant leaves the better of the two;
  - the fight's end clears it;
  - the Modern header, the Classic record's Vitality chip and the Classic NPC record show it.
- Blood of Heroes (Tactician, p84): as a fight starts, the Tactician and each teammate in it who can see or hear them
  gain temporary vitality equal to the class level, and a note says who. Only agents and special NPCs take it.
- Horde Mastery and Horde Supremacy (p176): teammates gain the half-action Pummel once a round, the +1 morale bonus on
  grapple checks and the +2 morale damage in CQB Range while the side outnumbers the opposition 2 to 1. Rules may be
  marked `team: true` to reach the holder's side this way. A teammate holding the feat keeps their own.
- Synchronized (Hacker, p38–39): the Back up a teammate button works in a fight, before the Hacker acts that round.
  - The teammate it backs must be in the fight and able to see or hear the Hacker. Any number may be backed from
    Level 20.
  - Until the round ends, the teammate has +2 threat range with skill checks and +5 Initiative Count. The round's end
    takes the 5 back.
  - The Hacker's whole round is spent. Nobody is backed by 2 Synchronized at once.
- Improved Fortune (Pointman, p43): the dice it gives a teammate as the session starts count toward that teammate's
  starting action dice wherever a rule counts them (Sources' uses, Custom 'Ware's boost), 3 at most.
- Left to the GC:
  - temporary vitality from any other source the GC allows;
  - a Synchronized declared late in a round, which the system refuses once the Hacker has acted;
  - Horde teammates' benefits on a scene the canvas isn't showing, where the side can't be read.

### M95: Patch-ups and pathogens (built; smoke-tested in Foundry)
Picked after M94 from the notes still left: the feats about patching a teammate up in the field and about making
diseases and poisons safely. Feats went from 29 notes to 26. No premade agent or sample NPC holds these feats. Pure
rules are in `module/rules/sick-bay.js`, and the Foundry side is `module/actions/sick-bay.js`.
- Bandage (p174):
  - The healer's career level counts with the patient's for First Aid's vitality only while the healer has a first aid
    kit as the check is made. Before, it counted without one. An NPC healer is taken to have one.
  - Medicine's error range in combat rises by only half as much: +1 for First Aid and Stabilize, +3 for Surgery.
- A contagion's maker (Genetics, p154; Pharmacology, p157): a Challenge that errs while culturing, brewing or inventing
  a disease or poison exposes the maker to its lowest secondary effect, with no save. That's the attribute or lethal
  damage with the lowest average, the first listed on a tie, or the lowest-grade condition when the phase deals no
  damage. Task cards gained an `onError` hook for this, called once for each Challenge that errs.
- Disease Basics and Poison Basics (p210–211) keep their holder from exposing themselves making a contagion of their
  kind; the error's card says so.
- Disease Basics' sample (p210, Table 3.2): the Take a disease sample button adds one of the diseases the career level
  allows as a Tradecraft Possession, which fills the feat's own Possession pick. It's refused while the agent holds one.
- Left to the GC:
  - a first aid kit the healer doesn't own as an item, or one left behind after the check is made;
  - an error on a vaccine's Challenge, which exposes the maker to the disease it's against (p157), and a contagion made
    without the invention task card;
  - what a disease sample is for once taken, as with any Tradecraft contagion.

### M96: Partners (built; smoke-tested in Foundry)
Picked after M95 from the notes still left: the feats that give an agent a companion of their own. Feats went from 26
notes to 24. The Gentleman Spy holds Personal Lieutenant, so its premade agent was given the new rule. Pure rules are in
`module/rules/partners.js`, and the Foundry side is `module/actions/partners.js`.
- Animal Partner (p203): the Take an animal partner button picks a sample animal whose XP reward is 35 + 5 per Style and
  Terrain feat or less, its 2 trained qualities and a name. The GC's client makes it beside the agent, and it never
  leaves on its own.
  - It's a special character, one animal rather than a group, at a Threat Level of the holder's career level − 2 (at
    least 1), its vitality grade a step higher. Its numbers follow the holder's level as it changes.
  - Medium or larger, it gains Wolf Pack Mastery; Small or smaller, evasion I.
  - It's Helpful toward the holder, who is its trainer. Its attacks on the holder are refused, though the GC may go on.
  - It spends the holder's action dice wherever it would spend the GC's, and dice it gains go to the holder.
  - One partner for each copy of the feat.
- Personal Lieutenant (p206): the Make your lieutenant button has the GC's client make an agent the holder's players
  own, and opens it to be built.
  - Its level follows the holder's: half their career level when they took the feat (the feat records it), and 1 more
    for each 2 they gain after. The sheet warns past it.
  - Its scores are bought with 32 points. It has 1 action die at every session's start and gains none: no awards,
    Improved Fortune or other gains.
  - It has no Wealth, mission gear picks, core abilities or Interests. Its sheet warns of contacts, Subplots, mission
    gear, Animal Partner or Personal Lieutenant held. None of its options shifts the mission's Caliber.
  - It's one of the team, but not counted in the Threat Level's default or the GC's dice for each player character.
- Losing one (p203, p206): a partner's or lieutenant's death costs the holder Reputation equal to their career level, or
  that × $50,000 of Net Worth, once. A replacement may be made only from the next mission.
- Left to the GC:
  - a custom animal built with the NPC rules, with the GC's approval: the button offers only the samples;
  - a lieutenant's Helpful disposition, since agents keep none toward each other;
  - a lieutenant's level as the Agent Builder starts it, which the sheet's warning checks afterwards.
### M97: Sample NPCs catch up (built; smoke-tested in Foundry)
Picked after M96 from the notes still left: the sample NPCs' notes. 17 of their 20 were stale copies of feats whose
compendium entries had been written as rules since the npcs pack was parsed. Every sample NPC's feat now matches its
entry in the feats pack, so NPCs went from 20 notes to 10, each of them a note the feat itself still has. Feats, class
abilities and premade agents are unchanged (24, 31 and 23 notes).
- `npm run parse -- --only npcs` copied the feats, Specialties and Talents into the 30 NPCs that lagged, keeping
  their folders' order. Among them:
  - the Martial Arts Master's and Mook's Boxing Basics and Kicking Basics stances and tricks, and the Street Brawler's
    and Street Fighter's Coiled Stance;
  - the Burglar's, Gorilla's and Monkey's Spider, Ghost and Equilibrium feats, and the Cheetah's Dash;
  - the marksmanship, autofire, CQB and cleave feats of the Hitman, Police Officer, Special Forces Trooper,
    SWAT/Strike Team Member, Mercenary and Swordsman, and the Terrorist's grenade and explosive feats;
  - the terrain Training feats of the Alligator/Crocodile, Great Cat, Tiger and Hunter;
  - the Street Brawler's Rowdy Talent, and grants such as the Crime Lord's Silver Spoon and Spy's Career Agent.
- Copies that carried rules with no `rulesVersion` now carry their entry's, so `syncRules` matches them in a world.
- A packs test (`tests/packs.test.js`) holds every sample NPC's feat to its feats-pack entry, field by field
  (`FEAT_RULE_FIELDS`), as the origins already were. A milestone that changes a feat an NPC holds runs the npcs parse.
- Left to the GC:
  - the Special Forces Trooper's Heave, which the stat block names and no feat in the book matches;
  - sample NPCs a world imported earlier, which `syncRules` brings up as the world readies, as before.

### M98: The field of expertise (built; smoke-tested in Foundry)
Picked after M97 from the notes still left: the Virtuoso's key skill, which its class abilities only described. Class
abilities went from 31 notes to 27: Field of Expertise's two, Brain Trust's and Professional Courtesy's. Feats are
unchanged at 24, and no premade agent or sample NPC is a Virtuoso. Pure rules are in `module/rules/expertise.js`.
- Field of Expertise (p86) picks its key skill as before, and on the class sheet 2 typed focuses beside it: the key
  skill's focus, for a focus skill, and a related Profession focus.
  - Its +2 insight and 19–20 threat range now count on checks in the field: the key skill (with its focus only, for a
    focus skill) and the Profession focus. Before, they counted on every check with the key skill, and the
    Profession focus took none.
  - Its masteries, which were a note, are rules for the same checks: Advanced Skill Mastery at Level 3 (+3 insight,
    18–20, a re-roll of a failed check a session), Grand at 5 (+4, 17–20, a threat 1 die cheaper), False Start at 7
    (taking 20 in 15 times as long, and its restart) and Perfect at 9 (+5, 16–20, 3 more re-rolls a session).
  - The agent sheet warns while the key skill has fewer than 6 ranks, a focus key skill has no focus or one the agent
    doesn't have, or no Profession focus is picked.
- A rule's `field` condition reads the check's skill and focus against the character's fields: `true` for the
  field, `"key"` for the key skill alone. A skill check's dialog passes the focus it picks.
- Meticulous (p87) counts with the key skill and its focus without asking. Before, it was a box on every check.
- Brain Trust (p87):
  - In a team check with a key skill that isn't a focus skill, the Virtuoso's bonus may stand in for the team's, as
    Interpreter's does.
  - A directed check in the field that succeeds lends the tutor's bonus to each watcher who benefits. Their next
    identical check takes it in place of the synergy when that's better.
- Professional Courtesy (p87) holds its own rules, by the key skill: an NPC needs the key skill's focus too, for a
  focus skill.
- Left to the GC:
  - a team check with a focus key skill or the Profession focus, which names no focus before anyone rolls;
  - a check the system rolls without the dialog (a quick check), which doesn't know its focus: a focus key skill's
    rules are asked there.

### M99: Spare keys and long jumps (built; smoke-tested in Foundry)
Picked after M98 from the notes still left: the vehicle rules M76 left to the GC that the system can now read. Feats
went from 24 notes to 23, and class abilities from 27 to 25. The Wheelman Courier holds Spare Keys among Drivers
Only's options, so premade agents went from 23 notes to 22; the premades were rebuilt, which also gave every agent
M96's `lieutenant` field and the Gentleman Spy's Personal Lieutenant its `takenAt` flag. No sample NPC holds these
rules. Pure rules are in `module/rules/wheels.js`, and the Foundry side is `module/actions/wheels.js`.
- Jumping a vehicle (p127): Table 2.28's stunt group has two jump rows, both moderate stunts (DC +10, error range +1):
  after a whole round in a straight line, or not. A Maneuver check made at the controls of a vehicle or mount with one
  picked says on its card, when it succeeds, how far the vehicle clears at its current MPH:
  - after a straight round, 1/5 of its Speed, plus 1/10 for every 3 the check beat the DC by;
  - otherwise 1/10 of its Speed, plus 1/10 for every 5;
  - each part rounded up. A vehicle standing still clears nothing, and the card says so.
- Get Radical! (p194): a jump clears 50% farther, rounded up. Its −5 DC and −1 error range already counted on the jump
  rows, as on any stunt.
- It's All Relative (Stuntman, p83): once the Stuntman has the feel of a vehicle, a Maneuver check with it that lacks
  the focus loses half the ranks it would (1 of 4 rather than 2), and adds 1 to the error range rather than 2. With 0
  ranks the check is untrained anyway, and keeps the full +2. The untrained penalty was already halved (M44).
- Spare Keys (Wheelman, p54): the Spare Keys button, once a mission, picks a familiar vehicle or mount that was lost,
  killed or destroyed (a destroyed one says so). An identical replacement is fetched in 1d4 hours:
  - it comes the way Backup's friends do (M87): the GC's client makes it beside the Wheelman when the clock reaches
    the hour, or when the GC brings it in from the card;
  - it's the vehicle as made: no one aboard, no harm, failed saves or fuel burned, its upgrades intact and none of the
    system's flags (another Wheelman's improvements stay with the lost one);
  - it takes the lost one's place among the Wheelman's familiar vehicles, or with that one no longer picked, joins
    them as a new pick would. It never leaves on its own.
- Left to the GC:
  - Trade-In, since a vehicle on the map isn't linked to the gear pick that bought it;
  - whether a vehicle Spare Keys replaces was really lost, since only a destroyed one can be read;
  - Mount Up's Reflex saves for a mount, since the system rolls none for a vehicle;
  - the 30 ft. run-up to a ramp a jump needs, and where the vehicle lands.

### M100: The nose knows (built; smoke-tested in Foundry)
Picked after M99 from the notes still left: the sense of smell, which M75 left to the GC since the system didn't use
it. Feats went from 23 notes to 22 (Night Training), and class abilities from 25 to 23 (Keen Senses in the Scout's
Huntsman and the Sleuth's It's Elementary). The Jungle Commando holds the Scout's and the Spymaster the Sleuth's, so
premade agents went from 22 notes to 20; their class copies were brought up by hand, as the premades rebuild would.
No sample NPC holds these rules. Pure rules are in `module/rules/senses.js`, and the Foundry side is
`module/actions/senses.js`.
- The scent range (p352): Wis × 1 ft. for everyone, a plain reach with no range increments. Agents and NPCs derive it
  as `senses.scent`:
  - Night Training makes it 3 ft. × Wis (p209), with a new `scentPerWis` effect;
  - Keen Senses' 20 ft. (p45, p48), which already counted on the visual and hearing increments, now counts on it too;
  - an NPC's improved scent keeps its Wis × 10 ft. (p450). The NPC sheet's "Smells out to" line shows only for a
    keen nose.
- Smell as eyes and ears (p352): once an option raises the scent range (`senses.keenScent`), the character detects
  anyone within it by smell alone. Both tokens must be on the scene the canvas shows, with no wall that blocks sound
  between them (with the map's sight reading on). Light, blindness, deafness, invisibility and hiding don't stop it.
  - Someone smelled counts as seen or heard wherever a rule asks (Stratagem, Ten Against Ten Thousand, Generous,
    Tempo, Synchronized and the rest).
  - A hidden character isn't hidden from a keen nose that smells them (p344: hidden means their location is unknown).
    So an attack on them isn't warned off, and they don't flank the one who smells them in melee as a hidden attacker
    would.
- Left to the GC:
  - wind, perfume and the other things that carry or mask a smell, which the system doesn't model;
  - blindness when attacking someone only smelled: as with hearing, the attack still takes the +8. The book says
    only that smell serves "as eyes and ears", and Night Training's 10 ft. sight stays its own;
  - Seek on Command and improved scent's +6 Tracking, which already read the scent range and the quality.

### M101: Sizing people up (built; smoke-tested in Foundry)
Picked after M100 from the notes still left: the options that learn another character's numbers. Before, Mark and
Gunslinger's Eye only said they had been used. Feats went from 22 notes to 21 (Gunslinger's Eye), and class abilities
from 23 to 21 (Digital Fingerprints in the Hacker's Mad Skillz, Current Dossier in the Snoop's Spookshow). The Digital
Ghost and the Surveillance Expert hold those options, so premade agents went from 20 notes to 18. Their class copies,
and the Gentleman Spy's Mark, were brought up by hand. The Police Officer's Gunslinger's Eye came with
`npm run parse -- --only npcs`, so sample NPCs went from 10 notes to 9. Pure rules are in `module/rules/sizing-up.js`,
and the Foundry side is `module/actions/sizing-up.js`.
- Each reads the character the user targets, and whispers what it learns to the player and the GC.
- Mark (p205): the targeted character must be in line of sight when both are on the map. The player names 3 different
  skills, and learns the character's total bonus with each. A skill with two attributes shows a bonus for each when
  they differ.
- Gunslinger's Eye (p184):
  - tells the character's ranged attack bonus, Initiative bonus and number of Ranged Combat feats;
  - whoever answers for them (the player, or the GC for an NPC) is asked first, and may spend 1 action die per detail
    to keep it hidden. The GC's pool pays for an NPC;
  - it refuses a character the holder has sized up already this mission, and spends nothing.
- Digital Fingerprints (Mad Skillz, p39): a new action rolls the Hacker's Knowledge check at DC 10 + the targeted
  character's total Computers bonus. The dialog doesn't show the number. The card is blind to the GC, as every
  Knowledge check is, and on a success it gives that bonus and says their other work can be picked out.
- Current Dossier (Spookshow, p49): a new action lists the targeted character's current mission gear. That is an
  agent's mission picks (not their Possessions), or all an NPC carries. Only a special character qualifies: an agent,
  a special NPC or one promoted for the mission.
- Left to the GC:
  - Digital Fingerprints' subject: a player can target only a character they know of. The GC may take the action from
    the Hacker's sheet with the user targeted, keeping the name from the player;
  - whether Current Dossier's Snoop really built or requested a dossier on the character, since a dossier pick
    doesn't name its subject;
  - which effects they've met were the same user's work.

### M102: Running straight (built; smoke-tested in Foundry)
Picked after M101 from the notes still left: the movement notes the system can read from the map. Built alongside
M103 and M104. Feats went from 21 notes to 19 (Combat Mobility, Equilibrium Basics). The Impossible Operative holds
Equilibrium Basics, so premade agents went from 18 notes to 17, and the Burglar holds it too, so sample NPCs went from 9
to 8 (`npm run parse -- --only npcs`). No class ability changed. Pure rules are in `module/rules/running.js`, and the
Foundry side is in `module/actions/exertion.js`.
- Running straight (p361): once a round's movement comes to a Run, all of it must keep one straight line, across
  however many drags it took.
  - The legs between a move's waypoints give its directions, so a slanting line counts as straight.
  - A move that would make the round a Run with a turn in it is refused, and the player is told why. A turning move
    short of a Run goes as before.
  - The GC is never stopped, and off a square grid nothing is checked, as with stopping beside an opponent.
- Combat Mobility (p174): its holder's Run may turn as many times as their Dex modifier, at least once, with a new
  `runTurns` effect. A turn of 45° or 90° counts as one. A sharper one (135°, or turning back) is refused even when
  turns are left.
- Equilibrium Basics (p196): a precarious surface the map marks (ice, knee-deep water) took one Acrobatics/Balance
  check whatever the pace. Now the note a move across one posts says two checks are needed when the round's movement
  is faster than half the Speed, rounded down (p108; Table 2.10 counts anything past half the Speed as faster).
  Equilibrium Basics' holder needs only one, with a new `balanceOnce` effect.
- Left to the GC:
  - Ghost Basics' move of up to twice the Speed with a Hide/Sneak check, since the system doesn't tie a move to a Hide
    check: the check's own move of up to the Speed (p163) isn't read either, and a move is charged as its own action;
  - Rolling Basics' Forward Stance jumps, since the system doesn't move a token for an Acrobatics/Jump check;
  - Wind Rider's gliding, since the system doesn't model gliding;
  - the Raptor's Wuxia weight of 1 lb., since the system doesn't read whether a surface or object holds a character.

### M103: What checks cost (built; smoke-tested in Foundry)
Picked after M101 from the notes still left: how long checks take, what they cost, and research into a character.
Built alongside M102 and M104. Feats went from 19 notes to 18 (Simply Irresistible), and class abilities from 21 to 19
(Media Personality in the Advocate's Small Steps, and the Guide's Friends in Low Places). The Crusading Analyst holds
the Advocate's class, so premade agents went from 17 notes to 16; no premade holds the Guide, and no sample NPC holds
these rules. The pure parts are in `module/rules/check-tags.js` (the Remote tag) and `module/rules/dc-tables.js` (a cut
to a table's money), and the Foundry side is in `module/actions/check-tags.js` and `module/actions/dc-tables.js`.
- Simply Irresistible (p207): its `timeScale` ½ already halved Impress and Networking checks, rounded down to 1 round at
  least, so the note saying so was dropped.
- The Remote tag (p103): a check with the tag is made at −6 when the character can't talk to their targets directly.
  Before, the penalty wasn't modelled at all. The roll dialog has a "Not talking to them directly" box for a check
  with the tag, which the player ticks, since the system can't tell.
  - Media Personality (Advocate's Small Steps, p33) makes it −4, with a new `remotePenalty` effect.
- Friends in Low Places (Guide, p74–75) cuts a Canvass Area's money to 1/2, 1/4 or 1/10 by stage, rounded down and $10
  at least, with new `costScale` and `costMin` effects. The cut counts the extra money spent to lower the DC too. The
  card gives the cost and what it was cut from. A cost already under $10 stays as it is.
- Left to the GC:
  - Faceless' longer time for class abilities, Request checks and other options (p197). Request checks are for gear and
    never aimed at a character, and the class abilities that research one (Digital Fingerprints' Knowledge check,
    Current Dossier) take no time the system keeps. Its ×3 on Research and Canvass Area checks aimed at the holder stays.
  - Plausible Deniability's other ways of researching the holder (p76). Its error range already counts on every
    Analysis, Investigation and Knowledge check aimed at them, Digital Fingerprints' among them.
  - Cover-Up (Advocate's Small Steps, p33), since a check doesn't say which event it's about.
  - Connected's $100 an hour (Explorer, p72), since the system doesn't count a consultant's hours.
  - Fire-Team Mastery's free Stabilize (p176): the system doesn't charge skill checks an action, so the note stays as
    it is. Its teammates leaving a combat with the holder also stays the GC's.

### M104: Class options the system can read (built; smoke-tested in Foundry)
Picked after M101 from the class ability options still left as notes. Built alongside M102 and M103. Class abilities
went from 19 notes to 14: Bait and Switch's Level 9 penalty, Status Quo, Friends on the Force's wounded officers,
Nimble's free Acrobatics check and Orders. The Spymaster (Friends on the Force) and the Team Leader (Orders) hold
changed abilities, so premade agents went from 16 notes to 14. Pure rules are in `module/rules/class-options.js`, and
the Foundry side is `module/actions/class-options.js`, with the officers in `module/actions/companions.js` and the
orders' boxes in `module/actions/check-assist.js`.
- Bait and Switch (p70): from Level 9, a check card on which an opponent's Investigation or Sense Motive check against
  the Con Artist succeeds also baits that opponent for the scene. The GC's client keeps them on the Con Artist, and
  posts a note. Their skill checks against the Con Artist then take −2, and their attacks meet a Defense 2 higher. The
  book calls it an insight penalty, but insight runs +1 to +6 (p98), so the −2 is unnamed.
- Status Quo (p69): the Cleaner targets 1 special NPC, or standard NPCs up to their career level (a crowd counts as the
  people in it). The action rolls Manipulate (Int) with the Bribe, Crowd, Disposition and Language tags, against the
  highest Wisdom score among them. On a success the card says how many days they keep quiet (the result less the DC);
  on a critical success, that they overlook it for good. Closing the check's dialog gives back the use.
- Friends on the Force (p48): the officers also leave once one loses a wound point, or more than half their vitality
  (rounded down). A sample police officer is a standard NPC, so this only matters once the GC makes them special.
- Nimble (p80): a new action makes a half-action Acrobatics check free for 1 action die. It shares one use a round with
  the free Feint.
- Orders (p42–43): the Pointman targets the allies who get the order (no more than the Charisma modifier + 1, at least
  1) and types it in. It stays in force until the Pointman's player or the GC marks it carried out on its card.
  Meanwhile the Pointman's checks, and those of teammates who can see or hear them, offer a box of synergy equal to the
  stage, in a Dramatic Conflict too. An order given to no one else helps only the Pointman.
- Left to the GC:
  - Nimble's check: skill checks don't spend combat actions in the system, so the action spends the die and the use,
    and the player rolls the check.
  - Secret Weapon: the three granted gear feats each carry their own pick, and a pick is a free name, so the system
    can't tell a melee or hurled weapon type, or hold the three to the same one.
  - Cutting Edge at Caliber V: only Security, Vehicle and Weapon gear take upgrades (p214), and there's no table of
    Gadget upgrades to spend them on.
  - Long Con's lower Lead or fewer Challenges against a seduced target: the system doesn't record who has been
    seduced.
  - 100 Moves Ahead: what a failed check reveals is the player's to say.
  - Red Herrings: the system has no record of which checks examine a spoiled square.
  - True Believer: the swayed crowd grows round by round, and its timed disposition shifts and synergy have nowhere to
    live.
  - Assistance's one teammate at a time: checks don't take up game time in the system, so it can't tell when the
    Pointman is still helping.
  - Security Detail's 30 ft.: the GC moves the bodyguards.
  - Ten Against Ten Thousand: the numerical advantage is read side against side, without the target, so the system
    can't leave out teammates who can't see or hear the Tactician.
  - Trade-In: a familiar vehicle is a vehicle actor that doesn't know which gear picks bought it, and its replacement is
    a new request in the gear window.
  - The targeting readout (`attack-estimate.js`) doesn't show Bait and Switch's +2 Defense; the attack roll applies it.

After M104, the notes left are feats 18, class abilities 14, premade agents 14 and sample NPCs 8. What remains is what
the system has no way to know, so further milestones would need new things modelled (gliding, surface weights,
seduction, the time checks take) rather than notes turned into rules.

## Planned: the mid-November 2026 gap audit
A fifth audit, on 2026-11-13, read the whole book (p13–470, and the strategy cards on p478–493) against the code and
packs.

What it found:

- **Tables and numbers are sound.** Every class table, Tables 2.8–2.49, 4.9–4.62, 5.x, 6.1–6.20 and 7.1–7.16, and
  about 1,300 gear rows match the book. M105 fixes the few that don't.
- **Counters the note counts missed.** About 45 class abilities and 20 feats are `kind: "action"` rules with no
  handler: their button spends a use and posts, and nothing else happens. The note counts above never included them.
- **Results printed but never applied.** Table 5.4's critical misses, broken limbs and several conflict endings are
  among them.
- **Deferred items now in reach.** Several items earlier milestones left to the GC can now be built.

Each milestone's full brief (rules, files, tests and sizes, written for whoever builds it) is in
`docs/plans/m105-m126.md`. The milestones are in the suggested order. Check every number on its page before encoding
it.

### M105: Fixes against the book (built; smoke-tested in Foundry)
The first milestone from the mid-November audit: places where the code disagreed with the book. Origin notes went from
4 to 3 (Test Subject's ceiling is now the grant's `max`), and the Tactician's Orders, an action that only counted uses,
now gives its synergy as the Pointman's does.
- NPC formulas (p454): `deriveNpc` gives its rules and grants `startingDice` (Table 1.3's count at the Threat Level) and
  `ranks` (the better of Competence and the skilled bonus, or a crowd's bonus). The Giant Brute's rages, the Hunter's
  uses and the `@ranks.X` formulas on the Assassin, Burglar, Ninja, Hunter and the big animals no longer read 0.
- Snitching (p461–462, Table 7.15): `snitchKnowledge` takes the villain rank. Anyone who isn't a villain knows grade III
  at most, a minion VII, and a henchman or mastermind X. Before, every NPC counted as a villain.
- Cheat fate (p400, p449–450): `cheatFateCost` charges 4 GC dice, 3 for a henchman and 2 for a mastermind, on the
  button's hint, the confirmation and the note.
- The Tactician's Orders (p84): the rule has the Pointman's `max` and `orders` fields, so it targets Cha mod + 1 allies
  and gives +1 synergy, +2 from Level 8.
- Interrogation clues (p383, Table 6.12 †): each clue raises the Predator's Base Will only for the † requirements (Head
  Fake, We're Done Here, Bad Cop and Worse Cop). A requirement term flagged `clues` adds the side's `clues` fact.
  Good Cop's Will 5 counts no clues.
- Helpless (p344): its +4 counts from anywhere within the attacker's Reach (the new `inMelee` attackers key). Pinned's
  +4, and prone's and crouched's ranged penalties, now count only adjacent attackers, as the book says. Before, all of
  them counted any attacker within Reach.
- Vehicular Instinct (p54): the 1d4 needs the attack within 1 range increment (the existing `increments` condition). A
  melee attack is always within 1.
- Optimize (p125): a threat that beats the DC by 10 or more takes half the time as well as its benefit, and the card
  says so.
- Test Subject and the Talents' wounds (p20–27): a grant's `minLevel` holds an origin grant back until that Career Level.
  Burly, Gonzo and Grizzled give their first wound point at Level 1, not 0. A grant's `max` is a ceiling on the score,
  so Test Subject's +2 never raises the highest attribute past 20.
- Result caps below 5 (p90): `capTooLow` bars a check whose cap is under 5, from the dialog and from quick rolls, with a
  warning. Hail Mary and Knowledge checks have no cap and are never barred. This comes up often: an untrained Language
  check with no shared tongue (15 − 20), or a blinded or sleeping character's untrained Vision check, can't be made.
- Finesse Basics (p180): the qualities a character's rules lend a weapon whatever the attack (`lentQualities`) count
  before the attack dialog opens, so a 1-handed melee weapon offers the finesse box. Unticking it leaves the weapon
  without finesse, which the book's "may gain" allows. Weapons held ready carry it too (`armedWith`), so Fencing Basics'
  finesse-sword bonuses see it, and Sword Basics' far-side step is lost while the weapon has it.
- Bull Rush's criticals (p357): a critical win pushes 2 squares, plus 1 per 2 points and the Size squares. A critical
  loss sends the actor reeling as well as sprawled. After a push the actor follows along the cleared path and ends beside
  the target. M56's note that the book has no critical results was wrong and is corrected.
- Covert checks' tier text (p161–164): Conceal Action, Stash Item on a person and Stash Item in the scenery print their
  own threat, critical, error and critical failure lines, not Stealth and Hide's.
- Left to the GC:
  - Stopping a Bull Rush early: the actor's token follows the whole way, and the GC moves both back if the player stops
    short.
  - The covert checks' tier results are text only until M116 applies them.
  - What snitching reveals at each grade, and the GC's "knows nothing" spend (M125).

### M106: The action-rule guard, and actions existing effects can do (built; smoke-tested in Foundry)
An action rule with no handler spends its use, posts "X used Y" and does nothing else. The audit found about 91 in the
classes, feats and specialties (cross-class copies included), which no note count had ever included. This milestone
adds a test that holds the list, and turns 24 of them into rules, leaving 67. Note counts are unchanged. The 4
"second final attack" feats had a mark but no attack, and now attack.
- **The guard** (`tests/rules/packs/action-rules.test.js`): it walks `packs/src/**` except agents and NPCs, which only
  hold copies. Every `kind: "action"` rule, nested ones included, needs one of these:
  - a generic field;
  - an action part registered in `module/`;
  - an entry on the `COUNTERS` allowlist, with a reason and the milestone meant to handle it.
  A listed key whose rules all have handlers fails the test, so each milestone has to take off the keys it builds.
  Besides the brief's keys, the list holds five more counters: Special Ops' `trip` and the Pointman's Lead (M107),
  the Faceman's Convincing (M108), and the Virtuoso's `breakthrough`, the Raptor's `nimbleAcrobatics` and Safe House
  (M126).
- **Bright Idea** (Scientist p44, Field Analyst p73): an asked box on Int- and Wis-based checks that rolls twice and
  keeps the better, spending one of the stage's uses.
- **Cunning Plan** (p81): an asked box that cuts a check's or an attack's error range by the Int modifier (at least 0).
  The two copies share one pool, once a scene or twice from Level 7.
- **Shill** (p70): after a successful cooperative Cha-based check as leader or helper, activating its threat costs 1
  die fewer. The card asks when the threat is activated and spends the use only then; a refused activation gives it
  back.
- **Advanced Skill Mastery** (p201): a re-roll for each chosen Basic Skill feat's skills, once a session, for a failed
  check that isn't an error.
- **Office Gossip and the Political feats** (p206, p211): free Requests. Office Gossip has one a mission for each
  Tradecraft feat held. Political Clout, Favors and Immunity each give an invitation (Security) or a legal Resource
  (Power Rating 6) once a mission. These need no check and arrive at once.
- **Executive Decision** (p79): once a mission, a Request that succeeds with no dice and ignores the mission Caliber.
  The pick offers every Caliber while the use is left, and refuses one above the mission's unless the free Request is
  taken.
- **Improvisation** (Intruder p40, Scientist p44): a full-action Gear check that succeeds with no roll and spends no
  Reserve item, offered even with none left.
- **Serendipity** (p43): asks the GC for a lucky break, as a Hint asks; the GC may refuse with 4 action dice.
- **The second final attacks** (Hail of Fire p178, Flashing Weapon p180, Warrior's Grace p184, Two-Weapon Mastery p191):
  one more final attack of the base feat's kind at −4, while its mark is set.
- **Fight Club** (p68): once a combat, lends each of the Brawler's teammates one of their Melee or Unarmed Combat feats.
  The lent feats go when the combat is deleted.
- **Know It All** (p44): 2 temporary Advanced Skill feats for the mission, picked without repeats.
- **Tactical Commander** (p72): once a combat, a Joint Action with any number of teammates and no Tactics check. The
  GC's client settles it, and the fluid initiative window shows no limit.
- **Showdown** (p52): with a weapon of the picked proficiencies ready, a Stand Off costs a use instead of an action
  die. The answer to the offer asks which to spend.
- **No Fear II** (p83): stress damage resistance equal to class level for Wis mod + 1 rounds (at least 1).
- **Quick Change** (p36): an asked box on Falsify/Disguise and Sneak/Hide makes the check a free action that needs no
  kit.
- **Fake It** (p36): a 10-minute status giving +20 to Bluff/Deception.
- **Cheat Death** (p83): a failed check or save with a DC, made while a use is left, gets a button for its owner. After
  a confirmation it sets the result to the DC + 1.
- Left to the GC:
  - Cheat Death's "death or mission failure": the player decides when it applies.
  - Serendipity's lucky break, and what Fake It lets the agent pass for.
  - Quick Change's 2d4-minute limit: the check's time is the player's to judge.

### M107: Bonus dice, free gear and team marks (built; smoke-tested in Foundry)
Eighteen keys come off the action-rule guard's `COUNTERS` list, 22 rules with the cross-class copies of Trap Door and
Little Details. M106 left 67 counters, so M107 leaves 45. Two of the actions became effects: All According to Plan's
`keyAttribute` and The Notebook's `notebookCut`. Note counts are unchanged.
- **Bonus dice** (`bonusDice` part, module/actions/class-dice.js): the GC's client gives each recipient their dice with
  M85's `gainDice`, so they're held apart or added to the pool by size and lost when their span ends.
  - Master Plan (p81): Int modifier d4s for the scene, once a mission.
  - Fortunate (p191): a d4 for the scene, and the GC gains a die.
  - Crew Dog (p193–194): a d6 only aboard a vehicle whose crew is 3 or more. The sheet names it as for the vehicle's
    rolls.
  - Seize the Moment (p84): 2 d6 for the Tactician and each teammate in the fight on their side who can see or hear
    them. The combat's `flippedRound` flag makes the round count as the other kind of scene (`sceneKindThisRound`),
    which every dramatic reader goes through (`dramaticScene`).
- **Plan of Action** (p73): a scene mark, with `errorCost` and `missCost` +1 effects marked `teamScene`. A new
  scene-wide team source (module/actions/teamwork.js `sceneTeamRules`) gives the other players' agents a copy while
  the holder holds the mark, with no map or fight needed.
- **Eagle Eye** (p82): the action spends 1 die, and the `markRoll` part rolls it and keeps the result × 10 on the
  scene mark. A `rangeAdd` of `@markValue.eagleEye` applies to 2-handed firearms and hurled weapons.
- **All According to Plan** (p81): a `keyAttribute` effect. The check dialog offers each check with Int too, labelled
  with the ability, while a use is left, and spends one only when it's picked (`attributeChoices`).
- **Little Details** (Sleuth p47, and the cross-class copies): an action that opens the Athletics/Smash check, and an
  asked `actionTime` making Disarm, Feint and Tire free. Both share one pool with `uses.round: 1`.
- **The Notebook** (p35): a "Check your notes" button on the task card for its roller with a use left, once a task.
  The GC records the cut in the card's `cuts`, and `taskProgress` counts it, so a cut past what's left completes the
  task (`cutChallenges`).
- **Forage** (p75): an hour on the clock (the GC's client moves it), then a Gear check. A success adds a Reserve
  Common Item. From the second stage it's 2 of them, or a Caliber I pick chosen from the gear, weapons and armor packs.
- **Free picks** now read `packs`, `categories`, `names`, `kitGrade`, `maxSize` by stage, `maxPower`, `atMission` and
  `upToMission` (pure `freePickFits` in module/rules/requested-gear.js). A Mechanism comes in a Common-Item Housing of
  the allowed Size. The users are:
  - Tool Shed (p199): a Grade III kit.
  - Wildcard Gear (p41): a Tiny weapon, Electronic or Tradecraft item or 1-Mechanism gadget at the mission's
    Caliber or lower, Small from Level 20.
  - Wildcard Gadget (p78): a Mechanism at the mission's Caliber or lower, in a Tiny Housing, Small from Level 10.
  - Bag Full of Guns (p86): the pick at the mission's Caliber.
  - Trap Door (p38): a dossier or cover identity of Power Rating up to ceil(class level / 2).
  All of them are mission gear that goes at End Mission.
- **Well-Funded** (p200): `homeCash` writes $200 × Wealth to the ledger, and an NPC's card gives the amount.
- **Special Ops** (p27): `tripCut` asks for the trip's standard time and posts ¾ of it, rounded down to the minute.
- **Lead** (p42): `lendTraining` either posts a note that the Pointman picks the team check's roller, or, as a half
  action, writes a proficiency or focus to a teammate's `lentTraining` flag for the session. The agent model reads it
  into `lentProficiencies`, which attacks count for training, and adds lent focuses to `focusesInPlay`. A new session
  works the holders out again.
- Left to the GC:
  - Crew Dog's die is for vehicle rolls only, can go to a crewmate, and is lost on leaving the vehicle. The label says
    so, and the player keeps to it.
  - Seize the Moment's "at the beginning of a round": the button works any time in the round. A standard scene's
    flipped round doesn't double the opponents' counts already rolled.
  - Whether Forage's find suits the terrain, Tool Shed's hour at home, and Well-Funded's "at home".
  - Wildcard Gear's "Combat" gear is read as the weapons category, since the book has no Combat category. Items with
    no Size of their own (dossiers, Mechanisms) pass the Size limit.
  - Special Ops' trip: the card gives the shorter time, and the GC moves the clock.
  - Lead's choice of who rolls a team check is a note. A lent focus on a skill with no focus of its own doesn't make
    the teammate trained in it.

### M108: Sure successes and class-ability Strategies (built; smoke-tested in Foundry)
Twelve keys come off the action-rule guard's `COUNTERS` list, 15 rules with the Pointman's and Schemer's copies of
Convincing, so M107's 45 counters become 30. Eleven of the actions became effects (`skipCheck`, `getawayAdvantages`,
`declareResult`, `convincing`, `babyIt` and One Hand on the Wheel's `checkTimeFree`); Defensive and Offensive Driving
stay actions with a `conflictMove`. M106 had listed six more keys under M108 that grant no Strategy: Cold Read,
Intercept Communication and True Believer now name M126, and Doppelganger, Crowd Control and The Switcheroo the GC.
Note counts are unchanged.
- **Sure successes** (`skipCheck`, the class level): an asked box in the check dialog. With it ticked, a check whose DC
  is at most the class level + 20 posts a success with no die, its result the DC. One with no DC yet, or a higher one,
  is refused before any use is spent.
  - Master Cracker (p38): the Decipher check. Picking one of the world's codes offers to crack it outright, in rounds
    equal to its Power Rating.
  - Master Tracker (p46): the Sneak/Hide check.
  - That's Impossible! (p54): a vehicle's, mount's or crewed vehicle's Maneuver check.
  - Insane Stunt (p83): a Maneuver check on foot or on a personal vehicle.
- **Class-ability Strategies** (p369, p374, p377–378, p386; cards p481–489): That's Impossible!, Master Cracker,
  Bald-Faced Lie, "Before I Kill You…" and "Take Him!" spend 1 use of their ability when they win the round. With none
  left the Strategy is closed, and its card says why. Insane Stunt opens That's Impossible! too, and The Getaway opens it
  to a chase's Prey alone (p85). A Getaway win brings 2 more Advantages, 3 from Level 8.
- **Crusade** (p33) and **Master Thief** (p40): an opposed check with the class's skills (Master Thief's with 4 ranks or
  more, the new `minRanks` condition) takes the other side's result + 1, with no error or threat. They're asked in the
  dialog, in a conflict round, and when rolling for a contest card, which now settles a set result as a conflict round
  does.
- **Convincing** (Faceman's Masks, p36): another character's successful check that isn't a critical success gets a
  "Convincing" button for a player whose agent holds it. It spends 1 action die and the session's use, and rolls the
  d20 again.
- **Defensive Driving** (p194): between a chase's rounds, the opponent makes a Crisis check as a Crisis Advantage would
  have them. **Offensive Driving**: a Crisis the side must make passes with no check or save. Each is once a chase.
- **Baby It** (p193): the vehicle damage card offers "Baby it" to its driver's owner, once a scene. The result's harm
  comes off the vehicle and lands at the start of the next scene, unless the GC marks it repaired.
- **One Hand on the Wheel** (p195): an asked box making a Maneuver check a free action, as many times a scene as the
  Chase feats held.
- Left to the GC:
  - Master Tracker's Hide is often opposed; skipping needs a DC, so against a Notice check the GC types the result
    as the DC.
  - That's Impossible!, Insane Stunt and Master Cracker in a chase or hack: the box isn't offered on a round's opposed
    check, where the book has them choose the Strategy instead.
  - Convincing's "would penetrate your disguise or cover": the player judges it.
  - Baby It: damage the hit passed on to anyone aboard is taken back with it and isn't dealt when the hit lands.
  - Defensive Driving's Crisis comes between rounds, and the Crisis an Offensive Driver ignores is one they must
    make this round; using either at another moment is the GC's call.

### M109: Combat and social class abilities (built; smoke-tested in Foundry)
Twelve keys come off the action-rule guard's `COUNTERS` list, 14 rules with the Pointman's and Schemer's copies of
1,000 Faces, so M108's 30 counters become 16. Five of the actions became effects (`deadToRights`, `abortError`,
`absorbLethal`, `tauntCrush`, and Cool Customer's Level 8 `coolStandard` beside its action), each offered on the card
it acts on. Every rule keeps its id, and its class's or feat's `rulesVersion` went up; the five premade agents holding
these classes were rebuilt. Note counts are unchanged. Pure rules are in `module/rules/class-abilities.js`, with
Diplomatic Solution's in `module/rules/class-options.js` and the Sleuth's in `module/rules/sizing-up.js`; the Foundry
side is `module/actions/class-play.js`.
- **Dead to Rights** (Grunt p74): a damage card from a tactical weapon offers its attacker's owner the stage in d4
  (`{@gained}d4`) straight to the wounds of its target, or of one it was applied to. Once a card, the starting action
  dice a combat.
- **Battle Cry** (p74): its combat mark keeps the DC, the readied weapon's own maximum damage (the fist's with none).
  Each attack on the Grunt first rolls the attacker's Will save, and a failure turns its lethal damage to subdual.
- **First Strike** (Counter-Terrorist p72): only before anyone has acted this round. The GC's client raises the count 1
  above everyone's for the round and gives the character the turn. Its round mark rolls attacks and checks twice,
  keeps hits from ending flat-footed, and stops Ready actions triggering in that turn. As the next round starts its
  actions are all spent. The pack's text said "the rest of that round"; the book says the round after, and now so does
  the description.
- **Diplomatic Solution** (Politico p79): once a scene, the targeted standard NPCs, up to career level × Cha modifier
  people. An Impress check against 10 + their best Will save talks down twice the margin of them, in the order
  targeted, for the class level's minutes. Their attacks warn. An attack on one breaks it, notes the team's surprise
  round, and the Politico can't talk that one down again. Once every opponent in the fight is placated, the GC's note
  offers to end the combat.
- **Cool Customer** (Con Artist p70): a scene mark. Stress is halved for the scene, or quartered if the campaign is
  mellow (at least 1). From Level 8 the scene can't be dramatic: `dramaticScene()` reads false and the GC's dramatic
  toggle refuses.
- **Bald-Faced Lie** (Faceman p37): the targeted NPC believes the lie for the class level's minutes, and the card gives
  the time on the game clock. A special character of equal or higher career level gets a Will save request (DC 10 +
  class level) on the GC's side.
- **1,000 Faces** (p36): `newPersona: {from: "target"}` makes the targeted special character an extra alternate
  identity, with their Profession focus and Interests (asked for when missing). It doesn't count against Flawless
  Identity's limit, and End Mission removes it.
- **Final Deduction** (Sleuth p48): a whispered card each round of study: attributes, Specialty, Talent, then the
  classes by levels, the skills by ranks, and then the rest, which is the GC's to tell. The progress is kept for the
  session. **Global Search**: the hours (the target's level × 8, × 4 from Level 20) to the Sleuth, and where the
  target's tokens stand, or their home region, to the GC.
- **"Abort!"** (Snoop p50): an erring check card, not yet activated, offers the Snoop's player the button for their own
  check or a teammate's who can see or hear them. The card is marked aborted, and nothing can be activated or boosted
  on it.
- **Spirit Basics** (p189): a lethal damage card offers its target the base attack bonus (at least 1) off it before it
  lands, once a combat.
- **Venomous Dialogue** (p207): a won Taunt's card offers the taunter "Venomous Dialogue", once a scene. The target's
  attacks are barred (the GC may go on) until someone attacks them or the scene ends, and a critical Taunt's rage goes.
- Left to the GC:
  - Cool Customer's "at the beginning of a scene", and First Strike's order when two Counter-Terrorists use it in one
    round (the later one goes to the top).
  - First Strike's "can't act in any way": the next round's actions are spent, but free actions aren't tracked.
  - Diplomatic Solution's "keeps talking calmly" and threats such as a drawn weapon, and the surprise round itself.
  - Battle Cry's save before each attack: a Strafe or area attack asks only for its first target.
  - Dead to Rights on an area attack with no damage card for the target, and whether 1,000 Faces' disguise succeeded
    (Falsify).
  - What Final Deduction's last rounds tell (Subplots, proficiencies), and the lie's "doubts" once it runs out.

### M110: Grapple tricks and chance feats (built; smoke-tested in Foundry)
Six grapple tricks that only posted their summary now act, and the pinned Head Butt is a trick of its own, so the
grapple tricks that only post go from 6 to 0. The three Chance reactions that only posted "X used Y" (Lucky Break,
Peculiar Dodge and Misfortune) now act too, and a new guard in `tests/rules/packs/action-rules.test.js` fails any
reaction that makes no attack and has no field `react()` acts on. The action-rule guard's `COUNTERS` list is unchanged
at the M109 count: Jinx stays on it, now naming M126. Note counts are unchanged. Each rule keeps its id, and its feat's
`rulesVersion` went up (the two sample NPCs and the premade agent with Brawling Basics were refreshed).
- **Death Grip** (Submission Supremacy, p190) and **Back Breaker** (Wrestling Supremacy, p191), `coupPinned`: picked in
  place of a benefit against an opponent the winner pins, the trick opens the attack dialog on a Coup de Grace aimed at
  them, with the grapple's weapon or unarmed. Back Breaker's is a free action (the preset's `time`). The dialog offers a
  Coup de Grace on a pinned opponent only from the trick, and Armor Mastery still bars it short of helpless (p174).
- **Breathtaking Hold** (p190), `suffocate`: the pinned opponent's breath runs out as Tighten the Noose's does, and they
  can't breathe again until the holder lets go, the pin ends (even while still held) or they die.
- **Sleeper Hold** (Brawling Supremacy, p187), `sleeper`: a Fortitude save at DC 15, +1 for each round in a row the holder
  used it on that opponent before, or sleeping for Str modifier + 1d6 minutes (at least 1). The run is kept in the
  holder's grapple record and ends with the hold, after a round without it, or out of a fight.
- **Bone Grind** (Submission Moves, p190), `attributeDamage`: 1 point of temporary Str or Dex damage, the winner's pick,
  never below half the score before temporary damage, rounded up.
- **Joint Lock** (p190), `jointLock`: the opponent's grapple checks against the holder take −4 while the hold lasts.
- **Head Butt while pinned** (Brawling Basics, p187): a second trick, `headButtPinned`, for a winner who is pinned:
  twice their unarmed damage as flash, to the grappler.
- **Lucky Break** (p192), `forceMiss`: the target's button on an attack that hit by 1 or less, before its damage. The hit
  becomes a miss, once a scene.
- **Peculiar Dodge** (p192), `dodgeRoll`: the target's button on a hit, before any threat is activated. It spends 1
  action die and rolls it without exploding; an odd face makes the hit a miss. Once a hit, uses per Chance feat held.
- **Misfortune** (p192), `discard`: the attacker's button on a threat not activated as a critical, against a player or
  special character. It spends 1 die and gives the threat up for good; the target discards 1, or the GC does for a
  special NPC. A standard NPC target is refused.
- Left to the GC:
  - Lucky Break on a skill check aimed at the character: only attack cards offer it.
  - Joint Lock's "checks made to escape": every grapple check the held opponent makes against the holder takes the −4,
    whatever benefit they then pick.
  - Death Grip's Coup de Grace takes its usual full action after the grapple check; whether the round allows it is the
    GC's call.
  - Breathtaking Hold reads "suffocate" as Tighten the Noose's choke: the saves start next round, not at once.
  - Jinx's cheaper error activation (M126).

### M111: Ask boxes the system can answer (built; smoke-tested in Foundry)
Fourteen asked rules now read their circumstances: 4 of the classes' (asked rules 81 → 77) and 10 of the feats' (65 →
55). Long Con's and Local Hero's notes became rules, so class abilities go from 14 notes to 13 and feats from 18 to 17.
Ten new conditions read what the roller knows of the one a roll is against (`targetType`, `targetBeaten`,
`targetMarked`, `targetSeduced`, `targetFeinted`, `targetReflexBelow`, `sharedSquare`, `sharesTraining`,
`targetWithinThreat`) and the roller's own cover (`coverIdentity`). Each is unknown, so still asked, with no target.
Pure rules are in `module/rules/opponent-facts.js`; the Foundry side, with the flags each fact is kept in, is
`module/actions/opponent-facts.js`. Every rule kept its id, and each class's or feat's `rulesVersion` went up; the
Pointman's and Schemer's cross-class copies, 8 premade agents and 6 sample NPCs holding them were brought up to date.
- **Absolute Certainty** (Advocate p32): a contest won with a Resolve check, or a social check's opposing Resolve check
  that beats the roller, keeps the opponent for the scene. The +2 morale applies to an opposed check against them: a
  contest's at once, and the dialog's still asks whether it's opposed.
- **Game Hunter** (Scout p45): +3 threat range against an NPC of the animal category only.
- **A Sucker Born Every Minute** (Con Artist p70): Mark (p205) keeps its target for the mission. Bluff and Manipulate
  against them have 1 less error range, and from Level 7 1 more threat range.
- **Long Con against the seduced** (p70): a seduction the Predator wins leaves a change for the GC to apply, which keeps
  the Prey as seduced. From Level 8, a Complex Task whose subject (the character whose actions it examines) is someone
  the Con Artist seduced starts with fewer Challenges, and a conflict the Con Artist rolls for against them starts
  with a lower Lead, each by the Wis bonus, at least 1. The Lead drops whichever role the Con Artist has, as the book
  says, even though a lower Lead helps the Predator. The note is gone.
- **Old School** (p211): +4 with Charisma-based checks against a character who shares 1 class ability or 3 feats (by
  name), with a career level or Threat Level no higher than the mission's Threat Level.
- **Side Stance and Snake Strike** (p180, p177): a won Feint is kept on the feinter for the combat. Side Stance's sneak
  attack die comes on the next attack against that opponent, which uses it up. A Snake Strike Feint's die is offered
  only in the round it was won.
- **Coiled Stance** (p187) reads the target's Reflex save bonus against the character's, **Closed Stance** (p186) whether
  their tokens share a square, and **Garrote Basics** (p180) a readied garrote.
- **Intense Stance** (Whip Basics, p182): a round that ends with the character in the stance and no attack check made
  sets the stance's `idleMark` (`intenseReady`) for the next round, and the +2 melee attack and damage read it.
- **Superior Documentation** (p211): any cover identity's sheet has Use this cover and Stop using it, which set the same
  flag an alternate identity does. The +1 gear bonus to Bluff applies while one is in use.
- **Unfair Advantage** (p203): the `insightUp` effect. An origin's insight bonus with a skill is 1 higher on the sheet,
  and at check time each insight bonus among the rules' modifiers is raised, so the one that counts is 1 higher.
- **Local Hero** (p209): Home Turf's On home turf action (the `homeTurf` mark). While it holds, the Request bonus applies
  without a box, and a contest whose other side makes an Investigation, Notice, Sneak, Streetwise or Survival check
  asks the character's player whether to oppose it with Networking. The note is gone.
- **The city** (p30): Behind the Scenes (p32) and Procure's Request rules (p40) carry `when: {terrain: "urban"}`. The
  Request dialog now reads the roller's context: off a city the map shows, they're refused; where it doesn't say,
  Procure is one box and Behind the Scenes is still offered.
- **The Intel Phase** (p400, p425): the temporary feat pickers of the Counter-Terrorist, Faceman, Raptor, Snoop and
  Tactician (p37, p50, p72, p80, p83), War Chest and Security Detail (p79) and Total Control (p211) carry `intelPhase`,
  and their text starts "In the Intel Phase". A new packs test holds every action rule whose text does to the flag.
  Custom 'Ware's loading already had it (M93), and Flawless Identity's replacement was already held to the Intel Phase
  (M86). M61's note about there being no Intel Phase state is corrected.
- Left to the GC:
  - Absolute Certainty after a Resolve check the GC compares by hand, and a boost that turns a settled contest around.
  - Long Con in a Complex Task with no subject.
  - Snake Strike's "with the weapon drawn" and "next successful attack": still asked, once the round's Feint is won.
  - Intense Stance's round is the combat's round, not count to count.
  - Which cover identity is in use, and Local Hero's home turf: the player marks them.
  - Networking against those checks outside a contest; Cover-Up's city (a note); Procure's 2 extra Reserve items.

### M112: Origins and cross-class picks as named grants (built; smoke-tested in Foundry)
Sixteen origins' grants and rules changed and their `rulesVersion` went up; the sample NPCs holding them were brought
level, and the premade agents rebuilt. The origins' grant notes go from 3 to 2 (Test Subject's "2 NPC qualities" is
now its options), and Test Subject's options keep 4 notes of their own. The action-rule guard's `COUNTERS` list is
unchanged. M40's deferral of Test Subject's qualities and M72's of legacy stacking are done. Pure rules are in
`module/rules/grants.js`, `module/rules/origin-options.js` and `module/rules/cross-class.js`.
- **Named weapon proficiencies** (p20–28): a `proficiency` grant with a key holds that proficiency outright, apart
  from the allowance. Burly and Outdoorsman's Unarmed and Hurled, Criminal's Handgun, Doctor's Edged, Hunter's Rifle,
  Serviceman's Handgun and Rifle, Soldier of Fortune's Tactical, Special Ops' Explosives and Warrior's Hurled and
  Unarmed are keyed; Orphaned's any 1 stays a count. A Burly agent can no longer tick Rifle in Unarmed's place. The
  builder and the sheet show a granted one ticked and locked, and one ticked by hand as well doesn't count. A
  proficiency two origins name (Burly and Warrior's Unarmed) gives a forte in it, held and locked the same way (p20).
- **Named focuses** (p24–28): a `focus` grant's text is now a limit, gathered in `focusLimits`. Financier's Science
  (Economy), Tradesman's Science (Fabrication), Outdoorsman's Drive (Mounts and Animal-Drawn Vehicles) and Hot Rodder's
  Drive (Standard Ground Vehicles) name the focus, and the builder ticks it when the origin is chosen. Pilot, Sailor
  and Thrill-Seeker take any Drive focus of air, water or personal vehicles. While no focus held meets a limit, the
  agent warns (`originFocusLimit`, a skills-step issue in the builder).
- **Test Subject's NPC qualities** (p27, p448–453): Specialties take `options`, an `optionCount` and the player's
  `picks`, each option with its own pick where it asks one (a terrain, a damage type). Test Subject offers the 19
  qualities, 2 to pick, in the builder's origin step and on the Specialty's sheet; the open or doubled picks warn. Each
  picked quality is a rule source of its own:
  - fleet: +10 ft. Speed; damage reduction: +2 melee and ranged DR; damage resistance: 4 against the type picked;
  - low-light vision, improved hearing, scent and vision: the agent's sense effects (Wis × 10, × 10 and × 20 ft.),
    with the +6 hearing and scent checks asked, and improved vision's smaller range penalties;
  - aquatic, fast healing and improved vision give the agent NPC `traits`, which the underwater, drowning, healing and
    attack code already read;
  - burrow: the Burrow Mechanism's effect, which gives the burrow quality (p280); unnerving I: 1d4 stress on each
    damaging unarmed or melee hit;
  - camouflaged: +4 Blend/Stealth and Sneak/Hide in its terrain; fearless: +4 Resolve/Morale; strong-minded: +4 with
    the Resist checks; seductive: +4 with Disposition checks and in a seduction.
  - Notes: alternate identity, augmented (Caliber I), hulking (Large) and natural attack (Caliber II).
  - A quality's benefit doesn't combine with the same benefit from gear or a class ability (p448). Damage reduction's
    and damage resistance's rules are `apart`: `apartModifiers` keeps them out of the rules' sum, and the agent's DR
    and resistances take the better of the quality's and the rest's (armor's and the rules' together).
- **Cross-class legacy abilities** (p31, p42–43): a cross-class pick of a legacy ability counts as a level in the
  class it emulates, so its numeral adds to the same ability from the agent's classes, up to the highest numeral
  offered. Real levels in the emulated class never add to the pick, and take over once they give as much. An Explorer
  4 / Pointman 6 with Intruder: Uncanny Dodge I has Uncanny Dodge II, and its sheet says so.
- Where the book differs from the brief:
  - The Explorer's own Uncanny Dodge can't be picked by an Explorer (p42), so the stacking case is the Intruder's.
  - Burrow isn't left a note: the Burrow Mechanism's effect fits.
  - Outdoorsman's text says "Animal-Driven" and Table 1.2 a Survival focus; the focus is the Drive skill's
    "Animal-Drawn" one (p26, p126). Thrill-Seeker's table says Acrobatics; its text says Drive (p27–28).
  - p20's forte in place of a proficiency already held covers the origins' "1 additional weapon proficiency (X)"
    grants, so a named one held twice gives the forte, as the book has it.
- Left to the GC:
  - Approving Test Subject and each quality, and the 4 notes: the identity, the built-in item and natural attack (add
    them as gear), and hulking's Size (set it on the sheet).
  - Aquatic's full Speed underwater; improved hearing's surprise and improved scent's "relying on smell" are asked.
  - A quality's benefit beside identical gear or a class ability's (p448) past DR and resistances: fleet's Speed,
    the senses beside sensing gear, and the check bonuses.
  - A named focus the agent already held: the book gives no forte for it.

### M113: Critical misses, injuries and what actions cost (built; smoke-tested in Foundry)
Ten results the book prints but the system only printed or left to the table are now applied. No pack data changed:
no class, feat or gear rule needed a new field, so no `rulesVersion` went up and nothing needs re-running. Pure rules
are in `module/rules/critical-misses.js` and beside their neighbours (action-time, damage, character, readiness,
movement, areas, field-gear); the Foundry side is `module/actions/critical-miss.js` and the actions they touch.
- **Table 5.4's critical misses** (p332): once the opponent has spent dice on an attack's error, the GC gets an Apply
  button on the card for each row the dice and error range reach. `missEffect` says what each row does: sprawled or
  stunned; 1d6 or 2d6 subdual to the attacker; the weapon dropped (`system.ready`), broken or destroyed (`failedSaves`
  through `brokenUpdate`/`destroyedUpdate`); a dud, jam or stuck weapon flagged `jammed`; a chamber explosion's 2d6
  lethal and Fortitude DC 20 save, whose failure blinds for 1d4 rounds; Aim and Brace lost with a dud or jam. A stray
  hit re-posts the attack's damage card on the token the GC targets; destroyed-and-hits-the-wielder posts it on the
  attacker. An explosive dropped in the thrower's square puts its area down there. A jammed, misfired or stuck weapon
  is refused by `readyForAttack` until its owner presses Clear on the card it posted, which charges the half or full
  action; a broken or destroyed weapon is refused until repaired.
- **Broken and maimed limbs** (p334): the injury's `limb` (arm or leg) is asked as it's planned (`chooseLimb` on the
  HitTarget, from `applyDamage` and the massive-damage save's Apply). A leg costs 20 ft. of Speed (`injurySpeed`, in
  both deriveAgent and deriveNpc); an arm leaves one hand (`handsFor`), so a second weapon can't be drawn and a
  2-handed one is held one-handed at −4 (`heldOneHanded`). The sheet's injury list names the limb.
- **Proficiency actions untrained** (p354): `doubledTime` (half to full, full to the round). `takeAction`, Fluid
  actions and `recordAttack` take an `untrained`/`doubled` option that skips the feats' cheaper times. Reload, Aim
  (when no weapon the character holds drawn is one they're proficient with), a Disarm and a Grapple pass it.
- **Electrical critical injuries** (p338): `electricInjurySaves` puts a Fortitude save (DC 15) for 1 permanent Dex in
  a special character's hit plan at 25+ electrical damage from the attack, and a second for 2d6 rounds of paralysis at
  50+. The second is a new `condition` save consequence, a condition for the rounds rolled.
- **Diversion's backfire** (p358): the opponent's critical win or the diverter's critical failure gives the opponent +2
  on their next attack on the diverter until the following round ends, through Feint's `giveNextAttack`.
- **Called Shot and Cover Fire** (p357–358): a Called Shot needs the Aim box with a ranged weapon, or the target
  adjacent unarmed or with a melee weapon; Cover Fire's target may not be engaged in melee (the dialog's box). A player
  is stopped; the GC is told and may go on.
- **Total Defense and Fight Defensively** (p359, p363): buttons in the Fluid Initiative window. Total Defense charges a
  full action, pre-pays its one Standard Move, and a player's move past one Standard Move is refused while it holds.
  Fight Defensively is a free action refused once the combatant has spent an action, moved or attacked this turn.
- **Brace** (p344, p356): free while prone, bipod or not (`braceCost({prone})`). A brace faces a 90° cone, toward the
  target (or the aimed target, for Marksmanship Basics' brace), else the player picks a compass point; it's kept on the
  braced status (`braceFacing`), and `inCone` keeps the +1 to targets inside it. A brace set by hand counts everywhere.
- **Withdraw's first step** (p363): on a square grid, a player's Withdraw move whose first 5 ft. (10 ft. between two
  opponents, `betweenOpponents`) ends beside an opponent is refused (`withdrawStartClear`).
- **Shedding gear against acid** (p335): the acid button asks each target first whether they give up 1 or 2 half
  actions to shed their armor or an item, for +1 each on the Reflex save. The halves are charged as their next count
  starts (`forfeitNextHalves`), and shed armor's DR doesn't count against that acid (`ignoreArmorDr`).
- Where the book differs from the brief:
  - Bounce is a free trick, so doubling its time changes nothing.
  - The disoriented row lasts "until the end of Initiative Count during the following round": the system's 1-round
    status.
  - The electrical saves follow electrical damage *suffered*, so DR and resistance count, and come from all of an
    attack's shots together.
- Left to the GC:
  - Standard NPCs' electrical injuries (their Damage saves already settle the hit), and whether an explosive dropped
    in the thrower's square goes off before someone picks it up.
  - Moving a wild throw's deviation up to 6 squares, and checking a stray hit's target is within 5 ft. or 30 ft.
  - An Aim taken with nothing drawn, which isn't doubled since there's no weapon to judge by.
  - Which item an acid target drops, and taking shed armor off the sheet; Withdraw's first step off a square grid and
    across separate drags; the limb when the asking dialog is closed.

### M114: Bodies on the map (built; smoke-tested in Foundry)
Twelve rules about moving bodies that only posted, or weren't read at all, now act. No pack data changed: no
class, feat or gear rule was touched, so note and counter counts are unchanged. Pure rules are in
`module/rules/athletics.js`, `movement.js`, `combat.js`, `maneuvers.js`, `readiness.js`, `gear.js`, `conditions.js` and
`dc-tables.js`; the Foundry side is mostly `module/actions/body-outcomes.js`, `exertion.js`, `map-reading.js`, and the
new `freeze-up.js` and `bull-rush.js`.
- **Tumble** (p111): a success in a fight gives the tumbler Speed − 10 ft. (− 5 on a threat, the full Speed on a
  critical or with Equilibrium Mastery) that round, which pass through occupied squares and beside enemies without
  stopping, and which the Tumble's half action pays for: they don't count toward the round's movement. A failure
  loses the Dex bonus to Defense (the `tumbleFailed` status) until the tumbler's next Initiative Count starts; the
  move stops beside the enemy as any move does.
- **Balance's failures** (p108): the card's Apply spends the rest of the round. A critical failure also sprawls, and
  asks whether the character could fall 10 ft. or more; if so it rolls the second Balance check at the same DC, whose
  failure's Apply (the GC's) rolls the Deviation Diagram's direction and opens the Fall tool. The Fall button no longer
  comes straight on a Balance critical failure.
- **Freezing up** (p108, p116, p120): on a Balance, Climb or Swim critical failure the GC's card button spends 2 action
  dice and freezes the character in place of the fall, sinking or drowning (the card's Apply is used up). Frozen, they
  can't move or attack. The freeze card's Steady them, for someone beside them who isn't their enemy, thaws them and
  drops both Initiative Counts to the lower; its Resolve/Concentration button rolls at DC 10, and a success thaws them.
- **The tangled swimmer** (p120): a Swim critical failure puts the swimmer under water, out of breath at the failed
  save's stage of suffocation (p351), so next round they drown unless freed.
- **Bull Rush through obstacles** (p356; M64's deferral): a push stopped short with squares left posts a card. A
  character in the way takes the actor's unarmed damage and rolls Athletics (Str) against the actor's result; failing,
  they're sprawled in a random free square beside them (the Deviation Diagram, taken squares and the push's path rolled
  again) and the push goes on past them. Scenery makes a Damage save against the result with the bonus the GC enters;
  failing, the target smashes through and the push goes on. A rider or driver Bull Rushes with their mount's or
  vehicle's Maneuver skill, with no Armor Check Penalty.
- **Square occupancy by Size** (p328, p351): a player's move may end in a square with room for them: 1 Medium or
  bigger, 2 Small, 4 Tiny, 8 Diminutive, 16 Fine, any number of Nuisance. A move through an opponent's square is
  refused unless the mover is Tiny or smaller, 3 Size categories apart, tumbling, or has Equilibrium Supremacy. When a
  Small or smaller character dies, the GC is told who in their square takes the leftover damage, picked at random,
  and how much when their wounds say.
- **Small characters' weapons** (p351): a Small (or smaller) character can't draw a 2-handed weapon, and a 1-handed
  one fills both hands.
- **Rappelling** (p115): Table 2.19's rappel row, DC 10 with a climbing kit; the card gives the full Speed, down only.
- **Jump kinds** (p109): Table 2.11 is a picker in the Jump dialog. A backward jump adds +1 error range, two moving
  surfaces −4, and the card gives only the kind picked.
- **Table 5.3's surfaces** (p327): crossing razor wire rolls the Reflex save (DC 15) against 1d6 lethal. A small window
  rolls the free Tumble check (DC 15), whose success gives 5 ft. of the move back. A closed window is a surface of its
  own (small or large); its Tumble's failure deals 1d2 lethal.
- **Encumbered throws** (p220): a medium, heavy or extreme load takes 5, 10 or 20 ft. off a thrown or hurled weapon's
  range increment, to 5 ft. at least. An overloaded character can't throw.
- **Lifting and rubble** (p219): the sheet's capacity panel shows the push in good and poor conditions, the waist
  lift's crawl, and the rubble cleared a minute by hand and with a shovel. The buried character's Smash card says how
  many minutes clearing their square's ton of debris takes.
- Where the book differs from the brief:
  - The leftover damage applies to Small characters too, not only Tiny and smaller: Table 5.13's ∆∆ marks Small's
    row.
  - A Tumble's failure ends at the start of the tumbler's next Initiative Count, not "the next count" of anyone.
  - Only Balance's freeze needs a square a 10 ft. fall away; Climb's and Swim's don't ask (p116, p120). The GC judges
    it on the card.
  - Swim's steadying makes for solid ground, at the helper's swimming Speed (p120).
  - The brief's Region flag `windowClosed` became two surfaces, closed small and closed large windows, since the
    closed window's note covers both window rows.
  - The brief puts Small characters' rules on Small only; the system holds smaller characters to them as well.
- Left to the GC:
  - The Bull Rush's walls and scenery: their Damage save bonus is typed in until M118's scenery table exists.
  - Freeing a tangled swimmer (taking off the underwater status), and moving the frozen pair toward safety.
  - The Concentration DC past 10, for damage taken in the last minute (p149).
  - A Tumble's DC (Table 2.13) is still picked by hand; the system doesn't read the path's occupancy.
  - The 10 ft. drop that lets Balance's second check fall, and the fall's height and landing.
  - Lifting to the waist doesn't hold the character to 5 ft. a full action; the sheet says it.
  - Dealing the leftover damage of a killed small character.

### M115: Environments on the clock, and the body's chemistry (built; smoke-tested in Foundry)
Ten environments and bodies the book times or limits now run on the game clock or the round, following the needs
tracker's pattern: the active GC's client acts as the clock moves, from flags on each character. Pure rules are in
`module/rules/attribute-damage.js`, `areas.js`, `athletics.js`, the new `diving.js`, `map-reading.js`, `conditions.js`,
`contagions.js` and `field-gear.js`; the Foundry side is the new `module/actions/environment.js`, with vacuum and the
bends in `hazards.js`. The Hazards tool gains vacuum, cold, heat and underwater, which fall on the selected tokens.
Pack data: Firefighter Training's note became an effect (feats' notes 17 → 16, `rulesVersion` 4). The three lasting
shots lost their rules (the stimulant's note among them: gear's notes 44 → 43), and NBC gear, the radiation and space
suits and the respirator are keyed on the save rather than asked: 10 ask boxes fewer. No class, premade agent or
sample NPC holds any of them, so cross-class and premades are unchanged.
- **Vacuum** (p342): 5d6 lethal a round, or the GC's 1d6–4d6, from the next round on. The first round's Fortitude save
  (DC 15) halves it, on a card for a special character. Each character holds their breath unless they have air of
  their own, and suffocates as the breath rules say. Each 25 points of the uninterrupted total calls for a save against
  1 permanent Wis. A sealed suit that holds keeps it all out. The hazard card's tend button gives them air again.
- **Cold and heat** (p336, p340): a character exposed takes the GC's dice at the interval the temperature and medium set,
  through the damage pipeline's cold and heat (the subdual save, fatigue and attribute point, heat's armor penalty, the
  50-point injury). Each dose's card offers one Survival (Wis) check at DC 20, while not fatigued, whose success
  doubles the wait for the next. Firefighter Training doubles every interval. The GC's Escaped button ends it.
- **Treading water and long swims** (p120): a new `treading` status beside swimming. Past Con hours treading, a
  Fortitude save each hour (DC 10 + 5 a save) or the character starts to drown. Every 30 minutes swimming or hour
  treading, a card offers the Swim check (DC 20); its Apply deals a failure's 1d4 subdual with no DR.
- **Underwater senses** (Table 5.14, p353): Regions and scenes take the water's clarity and depth band; a diver's own
  depth counts over the band. Clarity and depth rows add, and the weather above counts at half within 30 ft. of the
  surface, not at all deeper; so does the light. The water's Defense bonus counts for attacks, and Hearing-tagged
  result caps drop by 20 under the water.
- **Blinded below 0 ft.** (p353 *): a visual range increment that comes to below 0 ft. blinds the character toward
  everyone, as fixated's `unfocused` does for its focus.
- **Depth** (p351–352): a dive at 100 ft. or deeper makes a Fortitude save each minute (DC 15 + 1 a save until the
  diver rises past 60 ft.), or 1d6 subdual + 1d6 per 50 ft. After more than an hour below 50 ft. a new `euphoric`
  status gives −4 with Int- and Wis-based skill checks for 30 minutes per 50 ft. The dive card's Ascend asks how long
  the ascent takes; faster than 30 minutes per 50 ft. after more than an hour below 100 ft. brings the bends: stunned
  and 1d6 lethal a round until the tend button decompresses them.
- **Fire's AP** (Table 5.7, p339): the fire dialog picks the AP by temperature (4–28, default 12); a character it sets
  alight burns at the same AP.
- **Medical shots** (p285): the In play button gives the patient an antibiotic's or antivenin's +2 gear against disease
  or poison for 1d4 days, or a stimulant's 4 hours. A new `stimulated` status blocks fatigued and exhausted, then the
  clock wears it off into fatigue and a Fortitude save each 4 hours without sleep (DC 15 + 1 a save), or 2d4+4 hours
  unconscious. A third shot before sleep does nothing, and 4 hours' sleep ends the run.
- **Protective gear** (p285–287): a contagion's save names its kind, delivery and phase (`contagionReasons`), and saves
  take a list of reasons. NBC gear adds its +1/+3/+6/+10 against the Primary Phase, the radiation and space suits +10
  against radiation's, and the respirator +2 against an inhaled one, unasked. Disease and poison feats now read
  contagion saves too.
- **Constructs** (p449): no Int, Wis or Cha damage; no rest; never breathe, so no held breath, smoke, drowning or
  vacuum suffocation. First Aid or Surgery asked for on a construct is a Mechanics/Repair (Int) check in its place,
  with the Medicine check's situation and Apply, and no medical kit.
- Where the book differs from the brief:
  - Table 5.14's 1–30 ft. depth band is already −20 ft., −2 and +2 (the brief had +0), so 120+ ft. is −100 ft.
  - Only a visual increment below 0 ft. blinds (Table 5.14 *). Pitch black's missing increment is the light row's own
    −8 and +8, which match blinded's, so it isn't blinded again.
  - Desert Training's heat entry is its +5 heat resistance; its note is about water (half a day's), which the needs
    tracker doesn't measure, so it stays a note.
  - The brief's `airSupplied` is `breathing` and `canBreathe` in hazards.js.
- Left to the GC:
  - The cold or heat damage dice, and the temperature: the book sets only the intervals. A long jump of the clock deals
    every dose, but offers the Survival check for the last only.
  - Choosing treading over swimming (the status), and that a long swim's subdual heals only out of the water.
  - A light source brought into the water reaching half as far.
  - Blinded underwater's halved Speed (the borrowed numbers leave Speed alone, as fixated's do).
  - A pressure tank's decompression time, and the euphoria and bends of a dive whose depth changes between ticks.
  - A second stimulant taken while the first lasts gives 4 hours from the second, not 8 in all.
  - Stabilize, Treatment and Therapy on a construct, and a Mechanics check picked by hand on one.

### M116: Results that linger, and checks that read each other (built; smoke-tested in Foundry)
Fourteen results that were printed but never applied, and limits the roll never read, now act. Pure rules are in the
new `module/rules/kept-results.js`, and in `check-tags.js`, `check-card.js`, `checks.js`, `check-dcs.js`,
`detection.js`, `group-checks.js`, `hiding.js`, `athletics.js`, `concentration.js`, `medicine.js` and `mission.js`;
the Foundry side is the new `module/actions/kept-results.js` and the checks' own situations. No pack data changed: no
class, feat or gear rule was touched, so note and counter counts are unchanged, and cross-class and the premades
need nothing.
- **Kept results** (p148, p151, p158, p160–161, p163, p170): a critical success with Awareness, Perception, Detect
  Lie, a Resist check or Conceal Action keeps its result for the next minute. The next check of the kind posts a card
  with that result and no die, from the dialog or without one, so observers' Awareness and a target's Resist keep it
  too. One kept Resist result counts for all three Resist checks. Hide keeps it 1 minute a die spent moving, or 1 hour
  a die standing still, 4 dice at most. Tracking keeps it against the same quarry while the player confirms it's
  within the 10 miles.
- **Conceal Action and Stash Item** (p161–164): a threat gives −1 error range in the same 30-ft. × 30-ft. area (Stash
  Item on a person: on the same person) until a failure. An error fails at a result of 0. A critical failure bars
  Conceal Action and the scenery stash until the character has moved 30 ft., and a person stash in that area, for the
  scene.
- **Forensics** (p114): within one inquiry (the Complex Task), a threat's −1 error range lasts until a failure and an
  error's +5 DC until a success, or the scene's end.
- **A Resist error** (p151, p161): the opposing Impress, Intimidate or Manipulate check that succeeds counts as a
  threat, which its roller may activate as usual.
- **Tracking** (p131, p169–170): three failures in a row against a quarry lose them for good this mission. A Cover
  Up made to cover one's tracks (a new choice in its prompt) sets its result as later Tracking checks' DC, and two
  failures in a row against it lose the quarry. A failed tracker's card says a retry needs an hour's more searching
  outdoors, or 10 minutes indoors.
- **Pointing out** (p120, p163): after a covert check's Apply, the GC has a button for each observer who spotted the
  character. It picks who on the observer's side is told, and the character loses hidden against them.
- **Escaping while watched** (p116): an Escape card from a tied bond, zip ties or handcuffs offers "Hide the
  attempt", which rolls Sleight of Hand/Conceal Action against the watchers. A critical success while hidden gives the
  GC's button for the escaper's 1-half-action surprise round.
- **One Concentration check at a time** (p100, p103): while concentrating, a multi-tasked check with the tag is
  refused, and a plain one asks before giving the first up. A free or half action multi-tasked asks whether the other
  check takes a full round.
- **Cooperation by Size** (Table 2.9 †): Smash, Build, Disable, Modify, Repair, Sabotage and Installation, as a
  cooperative group check, ask the item's Size. Under Small takes no helpers.
- **Accomplishment** (p148, p442): its critical success costs 2 dice. No group rule reaches it: the Group Check window
  refuses it, and Assistance, orders and teammates' team bonuses don't count. A settled card writes its tier into the
  mission ledger. A check made at the other end of the mission (a freelancer after the Intel Phase, an agency agent
  during it) says so on its card.
- **Innuendo's sender** (p160): sending the message adds the Hands-On tag, so the dialog's one-hand box counts.
- **Canvass Area and Research** (p138–140): the GC's Apply whispers what they gain: 1 statement, +1 a 5 over the DC,
  or everything available on a critical success; 1 clue, 1 more a die on a critical success (5 at most), or 1
  inaccurate clue on an error.
- **Detect Search** (p139): aimed at a character, the GC's Apply reads the Search/Perception checks aimed at them this
  mission. It tells whether they were searched, names the latest searcher for the GC, and on a critical success how
  long ago (to the hour within a day, otherwise to the day). An error gives the wrong answer.
- **Therapy** (p145): a brainwashing or seduction that a Dramatic Conflict ends with is recorded on the Prey. Therapy
  offers those episodes first, and a success clears 1 (2 on a critical success).
- Where the book differs from the brief:
  - Detect Lie's kept result isn't held to the same target: the book says only "the next minute" (p160).
  - Awareness and Perception keep their results apart, as each entry words it ("your current Awareness result").
  - Stash Item (Person)'s threat lasts until a failure on the same person, and its critical failure bars the area
    for the scene, not "until moved 30 ft." (p162); only the scenery stash's lasts until the character moves (p164).
  - A Conceal Action error loses secrecy as well as the action ("not only secrecy, but also success"), so it meets
    the observers at 0 like a stash's.
  - Forensics' error is printed "on the same surface"; it's read as the same inquiry, like its threat.
  - Research's critical success is 5 clues at most in all, not 1 + 5.
  - Installation is a "Small or larger" check too (p160).
- Left to the GC:
  - Whether a Conceal Action or stash is in the same 30-ft. area, and whether the character has moved 30 ft.
  - Whether a Hide was made moving: the detection window's box decides minutes or hours.
  - Squares searched for Detect Search (only a character aimed at is read), and the clues and statements themselves.
  - Waiting out a Tracking retry's extra search, and a mistaken belief or programmed action, which no rule records.
  - Memories altered by brainwashing, a separate Complex Task (p370).
  - When in the mission the Accomplishment check is made: the card notes a check at the other end, but doesn't
    refuse it.
  - An item's Size under a cooperative check rolled outside the Group Check window.

### M117: Fights and devices that read themselves (built; smoke-tested in Foundry)
Seven things the GC worked out by hand now come from the fight, the device or the item. Pure rules are in
`module/rules/social.js`, `combat.js`, `security.js`, `codes.js` and `contagions.js`; the Foundry side is in
`module/actions/morale.js`, `ambush.js`, `security.js`, `repair.js`, `codes.js`, `body-outcomes.js`, the new
`item-defense.js` and `weapon-contagions.js`, `module/documents/combat.js` and the check and damage cards. No pack data
changed: no class, feat or gear rule was touched, so note and counter counts are unchanged, and cross-class, the
premades and the sample NPCs need nothing.
- **Morale triggers** (Table 2.38, p149–150): the map gives each token's trigger: how badly their side is outnumbered
  (the map's odds, so Tactical Advantage and Ten Against Ten Thousand count), the share of their group incapacitated
  (¼, ½, ¾, rounded down and at least one), and their superior down. Only the worst counts. NPCs gain a Superior
  (`system.leader`) on the sheet, whose going down is a trigger and toward whom their disposition sets the leader row.
  The Morale dialog and the GC's Morale button start from both.
- **The round's prompt** (p149): as each round starts, the GC gets a card listing the combatants due a Morale check
  and their triggers, with "Roll morale". A new map-reading setting turns it off.
- **Rally** (p171): everyone in hearing who isn't an opponent and is under a morale effect is a target, all or none;
  opponents may still be targeted one by one.
- **An Ambush during a fight** (p170): refused unless its maker is hidden. A success (or an error, for the targets)
  makes the next round a surprise round for those it favors, opening on the first of them, with the edge's sneak
  attack dice in it; the round after it is as usual.
- **Disabling a placed device** (p158–159): a device of Power Rating 2 or more takes a Complex Security/Disable Task
  with that many Challenges, at its Disable DC, posted once for each character; completing it disables the device. An
  error leaves the device working and, when it's linked to others, sets them off (the device trips, as a sensor's alert
  or a trap's spring). A critical failure activated on it bars the character, and whispers them that it looks disabled.
- **The saboteur's dice** (p130, p143): once sabotage takes, an erred check or attack made with the item (an attack's
  weapon, a check's kit or "made with" item) carries a button for an agent saboteur's owner: their own dice make it a
  critical failure, even when they aren't there. An NPC saboteur's dice are the GC's, whose error button spends them.
- **Codes** (p156): a Mathematics critical success gives its maker "Boost the lowest result": 2 more action dice, and
  1 action die's result on the lowest result made for the code, once a critical success. A Decipher error on the code's
  task whispers the maker, and the check card carries their button: 1 die makes it a critical failure.
- **An item's Defense** (p103, p331): 5 + Size stationary, 10 + Size moving, the holder's Defense + Size carried.
  Smash, Disable and Sabotage on another's item roll Grasp's unarmed touch attack first (no damage; a miss calls the
  check off, and its time adds to the check's). The attack dialog's "Aim at" picks an item the target carries; the
  attack meets its Defense, and the damage card's "Damage the item" makes it save (its bonus doubled against weak
  muscle and cut by AP, a critical doubling its failures), the holder taking nothing.
- **Contagions on weapons** (p303, p337): a Poison pick's dose may go on one of the owner's weapons. The next hit with
  it that lands carries the dose: an injector exposes a target it costs wounds, and otherwise calls for a Reflex save
  at 10 + the damage before DR (a failure exposes them); any other weapon needs lethal damage that costs a special
  character a wound after DR, or a standard one's Damage save made by 5 or less. A dose given by hand in a wound to a
  target who isn't held, pinned, helpless, asleep or unconscious asks whether a Called Shot with a syringe landed it.
- Where the book differs from the brief:
  - p331 gives a carried item "its holder's total Defense bonus + its Size modifier", p103 "the holder's Defense + the
    item's Size modifier". The bonus alone would make a carried item easier to hit than one lying still, so both use
    the holder's Defense (as the attack reads it, with its modifiers).
  - A Disable check's critical failure already ends the character's retries (Table 2.9's "no retry after a critical
    failure"), so the "looks disabled" line comes as it's activated; the bar holds against any other way of trying.
  - The code boost is "at a cost of 2 additional action dice, … spend 1 die": read as 2 dice in all, 1 of them rolled.
  - An Ambush error during a fight gives the targets the added surprise round, as it does before one.
  - The brief's ½ and ¼ time for a device's threat and critical success are the Security check's (p159); placed
    devices keep no time, so they're only in the pure rule.
- Left to the GC:
  - The triggers the map can't see: autofire, tactical weapons, a suicidal order, a Triumph, hopelessness; and judging
    a trigger that poses no real threat (Table 2.38 *). The prompt lists only those the map reads.
  - Whether an Ambush's helpers are hidden (the Group Check window doesn't say), and its time in a fight.
  - Disabling a device as a Complex Task: a Challenge's critical failure, and the task's time.
  - When a saboteur's device stops working (the existing Shut down button), and the "spotted" sabotage's error.
  - A coating lasting more than one hit, an unwilling target, a Called Shot with a syringe, and the half action's AP
    (all) when dosing a helpless target.
  - Combat modifiers on Grasp's touch attack beyond the standing attack bonus, and a moving or stationary item's
    Defense (only carried items are aimed at).

### M118: Inventions and building leftovers (built; smoke-tested in Foundry)
Eight Science and building rules the GC worked out by hand now play. Pure rules are in `module/rules/inventions.js`,
`complex-tasks.js`, `building.js`, `repair.js`, `covert-gear.js`, `damage.js`, `sick-bay.js` and `medicine.js`; the
Foundry side is in `module/actions/inventions.js`, `building.js`, `repair.js`, `explosives.js`, `codes.js`,
`covert-gear.js`, `body-outcomes.js`, `bull-rush.js`, `medicine.js`, the new `team-gear.js` and `scenery.js`, the task
card and the GC's dice panel. No pack data changed: no class, feat or gear rule was touched, so note and counter counts
are unchanged, and cross-class, the premades and the sample NPCs need nothing.
- **Team gear** (p154, p156): a finished disease, poison or code goes to its maker and to the world's "Inventions"
  folder as a Tradecraft item every player sees, at ½ its Challenges' Caliber. Request and swap picks, the agent
  builder and the catalog browser list it with the world's items. An invented poison plays as a Poison pick by the
  contagion it names, with 3 doses and no antidotes.
- **Vaccines** (p156–157): Pharmacology offers a vaccine against any disease, Table 4.70's or invented, with the
  disease's Genetics DC, error range and Challenges. An error exposes the maker to the disease's mildest secondary
  effect. The finished vaccine's Vaccinate cures the disease in the character targeted, or its owner.
- **Chemistry** (p151–152): builds explosives and acids (Build's investment, threat and error), and modifies, repairs
  and sabotages them, which Electronics and Mechanics no longer do. A build that fails for good sets the explosive off
  on its builder, as a blast on the map or straight onto them, or spills the acid; a bomb's build does the same with
  the bomb's grown damage and blast.
- **Engineering's money** (p153): a slow structure's Challenge card applies its threat (¼ of the cost back, at least
  $1,000) or error (¼ more) to the cash ledger, and a task that fails for good posts the lost materials. "Repair a
  structure" on the GC's dice panel charges $250 and 4 hours a square, with no check, or calls a structure with every
  square broken destroyed.
- **Science retries** (p154, p157): Genetics, Pharmacology and Super-Science tasks add 2 to the error range for each
  failed try until the Challenge is done, rather than for the scene, and the roll's own retry rise doesn't add on top.
- **Growing food** (p154): Genetics offers it; the card's Apply gives the result in man-days, in a month (2 weeks on a
  threat, 2 months on an error, double on a critical success, none on a critical failure).
- **Table 4.8** (p226): smashing scenery asks its material and its Size or thickness, refuses one whose bonus is over
  the smasher's Strength, and rolls its save. Buried rubble and a Bull Rush's obstruction use the same form.
- **R&R** (p151): an agent with an Interest gets a box in the roll dialog for the GC's +1.
- Where the book differs from the brief:
  - Table 4.8's Size column runs Nuisance +0, Fine +1 … Vast +15, not "+0 Fine".
  - Only a poison gained with a pick comes with 3 uses (p156); diseases and codes come as plain gear.
  - Disease Basics guards making or preparing a disease, not a vaccine, so a vaccine's error always exposes its maker.
  - Mechanics' Build, Repair and the rest leave items "covered by a Science focus" to Science (p139, p141), so acids
    and explosives are now Chemistry's alone. Mechanics' Disable never reaches them either; disarming a bomb stays
    Security/Disable.
  - Chemistry's check has no Grasp tag, so sabotaging another's explosive needs no touch attack.
  - The structure repair button sits on the GC's dice panel beside Complex Task and the GC's other tools, not the GC
    Toolkit sheet.
- Left to the GC:
  - Who counts as the team: every player sees the "Inventions" folder.
  - A poison's delivery method (p154, p156), and how many doses a vaccine holds (it isn't used up).
  - Whether a quick structure can be built from what's at hand, its squares broken, and the time a repair takes.
  - Whether an R&R Interest applies; it doesn't spend the session's Interest uses.
  - A big piece of scenery's failed saves before it breaks (the card names the count).
- Text centring: the new panel button wraps to two lines like End scene and Complex Task; its text block and icon
  measure 0.00px off the button's middle at 1×, 1.25× and 1.5× (the audit skips two-line labels). The R&R box reuses
  the roll dialog's tag-box class.

### M119: Weapons in the packs (built; smoke-tested in Foundry)
Thirteen weapon rules that sat in the packs as notes, or nowhere, now work. Pure rules are in `module/rules/gear-rules.js`
(`factoryUpgrades`, `factoryUpdate`), `gear-fit.js` (underbarrel launchers), `gear-codes.js` (`QUALITY_ALIASES`),
`weapons.js`, `combat.js`, `detection.js`, `weapon-quirks.js`, `weapon-handling.js` and `gear.js`; the Foundry side is in
the weapon data model, `module/actions/attack/roll.js` and `weapons.js`, `detection.js`, `weapon-quirks.js`,
`weapon-handling.js`, `item-defense.js`, the gear sheet and the new `scripts/factory-upgrades.js` (`npm run
factory-upgrades`). Gear pack changes: 65 weapons carry their factory upgrades' rules (`upg-` ids); 12 upgrade notes
became 10 effects and 9 modifiers (suppressors, extended barrels, the duckbill, Clockwork Action, Retractable); the
LAW's and SR25's notes and the flamethrowers' fuel asks became effects; 7 launchers gained a round weight. Weapon
rules went from 40 notes, 70 effects and 64 modifiers to 80, 175 and 75; upgrade rules from 68, 164 and 28 to 56, 174
and 37. Six ammunition rows were added (175). No class or feat changed, so cross-class needs nothing, and the sample NPCs
carry no weapons. Of the premades, the deep-cover agent's and retired hitman's switchblades take its folding rules on
the next `npm run premades`.
- **Built-in upgrades (UPG, p304):** each weapon's factory scopes, bipods, suppressors, foregrips, sights, slings and
  ported barrels bring their Table 4.60 entries' rules: a sight's magnification picks its band (6× is 4.1–8×, 9× and
  10× are 8.1–16×, p321), so the L85A1's 4× scope ignores the 2nd increment aimed. The G36 picks its advanced combat
  sight or 6× telescopic sight (p310) with its switch, outside a fight; the AI AW Covert comes with its concealment
  case and its composite note (p310). ACS (Javelin, Carl Gustav) and NAP (AGS-17, Mk. 19) read as UPG and NUL; those
  launchers take their "1 optic".
- **Vehicle weapons' fire modes (p299–300, p303):** machine guns Burst and Full Auto, rocket launchers all three,
  flamethrowers and grenade launchers as the personal ones, and artillery, bombs, cannons, missiles and torpedoes
  Single-Shot only. The 25mm Gatling gets its GAT. **A bomb's increment** (p299) is the aircraft's current MPH, with a
  warning when it has none.
- **Underbarrel launchers (p272, p312, p316):** an M203, M203PI, AG36, BS-1, GP-25 or Masterkey is refused unless it's
  mounted (the sheet's "Mount on", listing only the rifles of its family with an underbarrel location) or, for the
  M203PI and AG36, its detachable stock is fitted. Mounted, it takes the rifle's underbarrel location, cuts its Recoil
  by its weight rounded up (the Masterkey's 6), and shares its grip, stock, recoil pad, sling, optics, rail and
  underbarrel upgrades' attack rules.
- **Reloads and their weights (p251, p272–273):** missile stockpiles (2 upgrades, each missile's weight), the BS-1's
  extra grenades (1 upgrade or R$80, 0.4 lbs.) and a vehicle weapon's unlisted reloads (1 upgrade, 10% of its street
  value) are ammunition rows; a launcher's loaded and stockpiled rounds add their weight to what's carried (the PIAT's
  and M9A1's rockets 3 lbs.).
- **How loud a shot is (p121, p303, p311, p321):** a gun's shot is recorded; a Stealth or Hide check that round starts
  from its Table 2.25 row (a voice for a suppressor, a whisper with subsonic rounds too, a scream for subsonic rounds
  alone, else the gunfire row at the nearest character's distance, and autofire's for a burst). An integral suppressor
  is an `against` modifier, −10 (−15 subsonic) to Notice and Search checks to hear that shot; the SR25's −3 (−5).
- **How easy a weapon is to spot (p303, p318, p321):** −2 to Stash Item with an extended barrel, −4 with a fitted
  suppressor, unasked; −2 with an extended collapsible stock, asked.
- **Tracers (p323):** a tracer shot in a fight gives a 1-round `revealedShooter` status (or, outside one, the shot's
  record), and detection reads the covert character as found.
- **Clockwork Action (p318):** an error rolls 1d6 on the attack card; even, the error can't be activated.
- **The duckbill (p318):** a round but shot, flechette or rock salt (a "(shot)" gun's standard round is shot) makes no
  attack, destroys the duckbill and rolls the shotgun's Damage save against the round's most damage.
- **Retractable weapons and the LAW (p306, p317, p320):** the Retractable upgrade and the switchblade fold a Size
  smaller with the weapon switch (a half action); the LAW collapses to Medium and readies in a half action.
- **Flamethrowers (p315–316):** a fuel select (napalm or field fuel) on the weapon gives field fuel's +1 error range
  (not the Hydroar's) and half range increment. A threat against someone carrying a flamethrower offers "Strike the
  flamethrower" (4 dice): the critical is activated and the attack aimed at it, and destroyed it explodes on the map,
  shots in its tank as explosive damage, a 10-ft. blast increment, its wearer with no Reflex save.
- **Caltrops (p307):** the caltrops' attack card gathers its square: a full action a round in a fight, 5 in all, or at
  once outside one; the Region goes and the set returns to the thrower (from the compendium after their last).
- Where the book differs from the brief:
  - The 25mm Gatling's missing GAT is a misprint (every Gatling gun has it, p303) and is fixed in the parse.
  - The Javelin's table prints a 4× telescopic and a 9× night vision sight (p273), its description night-vision optics
    without magnification (p316); the table's sights are used.
  - The AGS-17 and Mk. 19 are grenade launchers, which "cannot receive any of the weapon upgrades" (p317); their NAP
    (1 optic) is read as a location they have, so they take an optics upgrade alone.
  - A collapsed LAW is Medium, larger than its printed Small: the book says so (p317).
  - A flamethrower's "shots remaining in its tank" are those loaded, not the stockpile's refills.
  - Caltrops are in `module/actions/weapon-handling.js`, where they're dropped, rather than `area.js`.
  - The integral suppressor's −10 and the suppressor's speaking voice both apply to a BS-1, which prints INS and has
    the suppressor upgrade's benefits (p316).
- Left to the GC:
  - Whether a factory upgrade's printed columns already count it: its Recoil and range changes are added on top.
  - Spraying unlit flamethrower fuel and lighting it later (p315), still a note.
  - The spotting penalties fall on every Stash Item check while the barrel or suppressor is fitted; the GC discounts
    them when another item is hidden.
  - The BS-1's grenades are bought one at a time, but an ammunition item counts the launcher's 5 reloads a stockpile.
  - The duckbill's misfired round isn't counted off; extending a collapsed LAW and readying it are one half action.
  - Vehicle flamethrowers' fuel, and the Modify dialog's install list (module/actions/repair.js) for the AGS-17's optic.

### M120: Gear picks and the loadout (built; smoke-tested in Foundry)
Thirteen rules about what a pick buys and what the loadout allows now play, or are held to the book. Pure rules are in
`module/rules/wealth.js` (`parseStandingCost`, `lifestyleOptions`, `lifestyleHomes`, `personalVehicles`), `gear.js`
(`split3`, `tradeDownUpgrades`, `repeatedUpgrades`), `vehicle-upgrades.js` (`upgradeMisfit`'s "mount",
`optionedColumns`, `optionUpgrades`), `battery.js` (`selfRecharging`, `restedPower`), `map-reading.js`
(`penaltyWithout`) and `resource-picks.js` (`detention`, `lodgingNameCheck`); the Foundry side is in the gear and
agent data models, `module/actions/field-picks.js` (`buyStandingItem`), `pick-items.js`, `resource-picks.js` and
`battery.js`, `module/apps/pack-entries.js`, the gear and agent sheets, and the parser (`scripts/parse/gear.js`).
Gear pack changes: 57 entries are marked as bought only with Reputation or Net Worth (34 gear, 5 Mechanisms, 18
vehicles), the Mechanisms' cost moved out of their street value and the vehicles' read from their Upg cell; 11 armors
are marked for trauma plates; the tractor-trailer's 4 option entries became rows on the 2 tractors that list them
(209 vehicles to 205), and the 4 trailers are Caliber 0; 5 Common Items were added (249 gear entries to 254). Gear
rules went from 43 notes, 21 effects and 72 modifiers to 46, 23 and 73: the drone's recharge and the binoculars are
effects, the fatigues a modifier, and the flashlight and torch 3 notes. No class or feat changed, so cross-class needs
nothing and the sample NPCs carry none of this gear. The premades were rebuilt: all 14 gained the new fields and
nothing else (3 list their items in another order).
- **What only Reputation or Net Worth buys (p227, p229–246):** the items in each table's "Reputation/Net Worth Only"
  section are no pick's to take. The gear picker, the builder, the archetypes, Assembly and a delivery card's list
  leave them out, and so do the free picks of origins and class abilities, though several share a name with a Caliber
  V pick. Spend Reputation and Spend Net Worth end their Caliber list with them: the agent picks one they can
  pay for, pays what its row lists in their one currency (a battleship 40 Reputation or $2,000,000, a nuclear attack
  submarine 50, a supersonic bomber 15, a sensor mask 12), and the card rolls Table 4.5's time, adds that item and
  takes the GC's Deny and refund (p223). A sheet warns when one came from a pick, a Request, an origin, Possessions or
  Lifestyle.
- **Any 3 Caliber I Mechanisms (Table 4.10, p231):** a new way a pick is made, on the item's sheet. Three such
  Mechanisms share a Gadget pick of Caliber IV or higher.
- **Armor traded down (Table 4.13, p234–235):** comes with 2 upgrades at every Caliber, not 1 at II and III.
- **Trauma plates (p235, p288):** fit the 11 armors the table marks; a sheet warns in any other.
- **Gear a world already holds:** an owned copy takes its entry's two marks (accepts trauma plates; bought only with
  Reputation or Net Worth) as the world readies, the way it takes its entry's rules. The 68 marked entries'
  `rulesVersion` went up for it, so plates already fitted to a marked armor don't warn, and such an item taken as an
  ordinary Caliber V pick before M120 does. One premade agent (the team leader's tactical vest) was rebuilt for the
  new version.
- **Mounts and animal-drawn vehicles (Table 4.17, p238):** take no upgrade; the loadout and the vehicle sheet say so.
- **One upgrade twice (p214):** a sheet warns when the same upgrade is in one item more than once. A vehicle upgrade
  fitted at the factory and again from a kit is the same upgrade under Table 4.28's two rows. The technical
  conversion may repeat in a Large or bigger vehicle (p299), counted as before.
- **Kits' Sizes (p215–217):** were already read for all 48 kits (Lockpicking Kit I is Tiny, Mechanics Kit III
  Large); a test now holds them.
- **The security drone (Table 4.12, p233):** is full again after 8 hours switched off, and no longer dry.
- **Tractor-trailers (Table 4.19, p240, p298):** the owned vehicle's sheet has a Sleeper cab tick and a select for
  each trailer (box or cooler, car transport, flatbed, tanker). Each takes 1 of the cab's 2 upgrades, and the
  vehicle's statistics become its row's: with 2 trailers it's Colossal, Turning 1 and Defense 6.
- **Lifestyle 5 and 10 (Table 4.1, p218):** in edit mode the Wealth panel picks the two or three homes kept from
  lower Lifestyles, no two the same and none Lifestyle 5's. The vehicles taken instead are one of each Caliber on
  offer: II and I at Lifestyle 5; IV, III and II at Lifestyle 10. The builder's gear step offers a vehicle only while
  a place of its Caliber is open. Homes chosen at another Lifestyle count for nothing once there's no select for them.
- **Common Items with rules (p214):** five entries in a "Common Items" folder of the gear compendium, which no pick
  buys. Binoculars put a box on Vision-tagged checks that takes the 2nd and 4th visual range increments' penalties
  off; fatigues give +1 gear to Blend/Stealth and Sneak/Hide in their terrain; the basic radio has its listed numbers
  and works as any radio; the torch burns its 30 minutes on the game clock; the flashlight's light and attack are
  notes.
- **A lodging's false name (p285):** the lodging's sheet lets a character put up a cover identity, and gives the GC
  "Check the name": the character whose token the GC controls or targets rolls Investigation/Research at DC 20,
  with the Bribe tag beside its own Language tag. With a cover identity up, nothing is rolled.
- **Detention (p288):** "Detain…" asks who and their Lifestyle (the target's: an agent's with their origin's bonus,
  an NPC's Wealth grade), refuses one above 2 × the Power Rating, and holds the rest for as many days as the two
  differ, 1 at least, counting them down on the game clock.
- Where the book differs from the brief:
  - Gear's Reputation-only entries already carried their cost; only the Mechanisms' and the vehicles' were missing or
    misplaced. The purchase is the last entry of the Spend Reputation dialog's list, not a button of its own.
  - Kits' Sizes were already parsed, so item 7 needed only its test.
  - Table 4.1's note also bars identical options. The system let Lifestyle 5 own two Caliber II vehicles and
    Lifestyle 10 three of Caliber IV; it now holds them to one of each Caliber.
  - Table 4.19 lists a third trailer at Caliber III only, and prints the Caliber III cab twice, once with no upgrades.
    Its option rows are kept on the tractor, where the old entries were picks of their own, as the trailers were.
  - Binoculars couldn't reuse `ignoredIncrements`, which is an attack's effect; `ignoredVisualIncrements` is the
    check's.
  - A lodging is a Security pick (Table 4.12), not a Resource, and Investigation/Research has the Language tag
    already, so the check adds only Bribe.
  - Table 4.17's marks are crossed in print: the Upg column carries *, and the note about upgrades is **.
- Left to the GC:
  - An item only Reputation or Net Worth buys has no Caliber, so the mission's Caliber and a Faction's Tools don't
    hold it back (p223 speaks of picks): its cost does, and the GC's denial.
  - A tractor-trailer's fuel: the option rows print "–10", "–15", "–20" and "–25" under Range/Fuel, read as
    cuts to the cab's 20 hours that leave at least 1. The trailers' own statistics and cargo, and which one an attack
    targets (p298), stay in their compendium entries.
  - A Common Item entry brings its rules; the item is still listed among the agent's Common Items to count it. The
    flashlight's ranged attack is rolled by hand, and how long its −1 lasts, and no light is drawn on the map.
  - The drone's 8 hours give a full charge once they've all passed; a shorter rest gives nothing back.
  - Who looks into a lodging and when, and whether a prisoner is a known criminal or enemy of the Faction; an NPC
    with no Wealth has no Lifestyle to read, so the dialog starts at 1.
  - Vehicle weapons on a mount or animal-drawn vehicle: only upgrades are refused.
  - An upgrade that's a supply more than a fitting (Fuel, 2 full loads; a speedloader) also warns when one item holds
    it twice, since no entry says it may repeat (p214); the GC may wave the warning through.
- Text centring: the three new ticks (Sleeper cab, Accepts trauma plates, Rep./Net Worth only) measure −0.7px against
  their squares, and the new play buttons (Detain…, End the detention, Put up a cover identity, Check the name) −0.5px
  chip and row, each the same at 1×, 1.25× and 1.5× and the same as the sheet's own Carried tick and Recharge button.
  A home's term sat 8.0px above its select's middle; trimmed to its capitals and centred it measures −0.2px at all
  three scales, and the layout batch now holds it.

### M121: Vehicles (built; smoke-tested in Foundry)
Seven rules for vehicles on the map that were reminders, card lines or nothing now play. Pure rules are in
`module/rules/vehicles.js` (`cargoPounds`, `vehicleSeats`, `cargoCapacity`, `cargoFits`, `cargoLoad`, `windGrade`,
`windPower`), `vehicle-damage.js` (`blastOccupants`), `weapons.js` (`scarredQualities`), `vehicle-qualities.js`
(`vehicleSensors`, `sensorSweep`, `uncomfortableSubdual`, `travelComfort`), `weapon-handling.js` (`chaseMultitask`)
and `action-time.js` (`certainTime`); the Foundry side is in the vehicle and weapon data models,
`module/actions/vehicles.js` (`seatFor`, `stowCargo`, `cargoOf`, `repairVehicle`), `vehicle-damage.js`,
`vehicle-travel.js`, the new `vehicle-sensors.js`, `area.js`, `damage.js`, `item-defense.js`, `repair.js`,
`attack/options.js` and `attack/roll.js`, and both vehicle sheets. No pack entry changed, so no note, effect or
modifier count moved: each vehicle's sensors already printed their Power Ratings in its quality text, which is read
as it's used. No class or feat changed, so cross-class needs nothing. The premades were rebuilt: the 12 that carry
weapons gained the weapons' new `criticalsTaken` count (19 weapons) and nothing else.
- **Seats (p227):** a vehicle seats its Occupancy's crew and passengers. Getting in past that is refused, unless the
  GC allows it when asked. A crowd or a skeleton crew takes a seat a head, and a drone's operator none. The sheets
  count the seats taken, and the crew card on the map counts heads the same way.
- **Cargo (p226–227):** gear dropped on a vehicle's sheet is stowed in a new Cargo box, with its weight against what
  the vehicle holds: its Cargo column, 100 lbs. on each passenger seat left empty and 200 lbs. where a seat was taken
  out. An item of the vehicle's own Size or bigger doesn't fit, and neither does a load past the limit, unless the GC
  allows it. In edit mode, passenger seats are taken out, or fitted into the cargo space at 200 lbs. of its capacity
  each. Stowed from a character's sheet, their own entry stops counting as carried.
- **The cargo and W/G results (p292–293):** each time the result is suffered a random piece of stowed cargo, or a
  random upgrade or Mechanism fitted to the vehicle, rolls its Damage save against the attack's damage less the
  vehicle's save bonus (armor-piercing first), and failing breaks and then destroys it by Size. The card's Reroll
  gives the failed saves back.
- **A blast on the occupants (p292):** an occupant result picks its victims at random, each with a damage card of
  their own. A blast reaches 1 more of those aboard for each 5 ft. of its increment, to half of them, no one twice
  for one result. A blast weapon's critical hit on a vehicle now goes with its area card: it doubles the saves the
  vehicle fails (p226) and rolls Table 4.72.
- **Hot, luxury and ornamented (p296, p304):** a vehicle counts the critical hits it suffers. The first costs it
  hot and the second luxury, and a critical hit aimed at an ornamented weapon costs that its quality. The Impress
  bonuses go with them. The vehicle sheet's Repair, or a Mechanics/Repair check on the weapon, restores them.
- **Sensor sweeps (p278, p293, p296):** a vehicle with sensors has a Sensor sweep button. It asks the sensor, the
  vehicle looked for and the distance, and whoever works it rolls Electronics (Int) against the target's signature
  for that kind of sensor (Table 4.75), with Search's synergy and the Gear Only, Hearing and Vision tags. Within 5
  range increments of 10 miles the signal reaches; at 6 to 10 it's degraded, and a check against Table 4.64's DC
  picks it up before the search is rolled; jamming and Table 4.65's interference cut its Power Rating. A player's
  list holds the vehicles they may see; for anything else the signature DC is typed.
- **Comfort on a long trip (p294, p296):** as the game clock moves, a moving uncomfortable vehicle deals each of
  those aboard 1 subdual damage for every hour after the first since it last stopped. A comfortable one gives each
  of them, the driver too, the vitality an hour's rest would. The sheet's Travel does both, since it moves the clock.
  The hours count only while its fuel lasts.
- **Wind power (p297):** a wind-powered vehicle's sheet takes the wind's speed and a heading. It goes at the wind's
  speed with the wind, a quarter against it and one and a half times across it, with an Acceleration Rating of the
  wind's speed over 15; in a tornado it can only run before the wind. Speed up and Travel follow it.
- **A pilot's vehicle weapons in a chase (p299, p367, p100):** whoever drives or pilots in a chase fires a vehicle
  weapon whose attack takes a full action by multi-tasking: −5 synergy (1 less for each 5 Resolve ranks, −2 at best),
  3 more error range and 1 more die to activate a threat, charged as the chase's one half action. The targeting
  estimate counts it, and the pilot's Maneuver checks later that round are multi-tasked too.
- Where the book differs from the brief:
  - Uncomfortable's subdual damage isn't spared by an open vehicle. Only the crash save's +5 is (p296).
  - Multi-tasking is on p100 (printed 98). It was open, not already applied: the pilot's shot only warned that it
    was over the round's budget. An ability that makes the shot a half action leaves nothing to multi-task (Gunnery,
    p53).
  - Wind speeds are ranges by grade, so the GC types the speed, and `windPower` takes it, not the grade.
  - The sensors' Power Ratings needed no parsing into the packs. The sweep is no row of Chapter 2's checks table,
    which holds p108–171 alone: it's an untyped Electronics (Int) check with its tags, as a degraded signal's is.
  - A cargo or gear item rolls a Damage save (p226), not the Repair check's error save.
  - The W/G result could never apply to a vehicle on the map: it counted item types nothing could put there.
  - A blast weapon's critical hit never reached a vehicle, since the blast's area card dropped it.
  - Before M121 the vehicle sheet refused every drop but upgrades and Mechanisms. Those still fit; other gear stows.
- Left to the GC:
  - Which vehicles are "bulk cargo vehicles": any that lists a weight takes seats. A column that isn't a weight (a
    mount's, a bicycle's, the tanker's gallons) and an Occupancy that isn't on record limit nothing, and neither does
    a vehicle with both columns left empty.
  - Cargo and seats in an agent's own vehicle pick, which nothing ties to the vehicle on the map.
  - A Mechanics/Repair check aimed at a vehicle on the map: the sheet's Repair button follows it, as before.
  - Cargo typed in as words, and the weapons a weapons quality lists: the card gives the damage and the DC.
  - A character's critical hit from a blast weapon, which only vehicles and other items take through the area card.
  - A submarine's dive against radar and thermal sensors, structures' signatures, and the multi-role fighter's
    sensors, which Table 4.22 prints with no Power Rating (the sweep asks for one).
  - A wind of 76–99 MPH, which the book doesn't name and is read as a tornado's. (The wind's direction on the map came
    later, with M144's wind direction: a sailing vehicle's heading now follows its token there.)
  - A sailing vehicle is held to the top MPH it prints, and keeps its printed Acceleration until a wind is given.
  - A pilot's Maneuver check rolled before the shot in the same round, and a personal launcher fired from the
    driver's seat. In a chase run without a combat nothing counts rounds, so the shot takes its penalties and the
    pilot's later Maneuver checks are the player's to tick as multi-tasked.
  - Each occupant's own first hour in an uncomfortable vehicle: the hours are the vehicle's, so someone who gets in
    part way takes the next hour's point with the rest.
  - Stowed gear is a copy: the owner's entry stays on their sheet, not carried, and unloading only removes the copy.
- Review fixes:
  - An identical replacement (Spare Keys, p53) came with the lost vehicle's critical hits and hours on the road, with
    the cargo stowed in it, and with any upgrade a W/G result had broken still broken. `FRESH_VEHICLE` now clears
    `criticalsTaken` and `travelSeconds`, and `replacementData` keeps only what's fitted (`fittedToVehicle`), whole.
  - A vehicle made by hand with neither its Occupancy nor its Cargo typed in held 0 lbs., so every stow asked the GC
    and refused a player. `cargoOnRecord` reads that as nothing on record: no limit, as an unknown Occupancy seats
    anyone. A blank beside a known Occupancy is still the tables' dash.
  - The Sensor sweep's target list named every vehicle actor in the world to any player, the GC's hidden ones among
    them, and with any other vehicle in play no signature DC could be typed. `sweepTargets` lists for a player only
    the vehicles they may open and those with a token in view on the scene, and the list ends in "Something not
    listed", whose signature DC is typed.
  - Comfort's hours went on after the fuel ran out: a 5-hour trip on 2 hours of fuel cost 4 subdual, and a dry
    vehicle left marked as moving cost a point for every hour the clock moved. `fuelledSeconds` counts the trip only
    as far as the fuel lasted, read before the fuel's own listener burns it.
- After the review:
  - A weapon's critical hits had no field on its sheet. An ornamented weapon's sheet, or any weapon's with a count,
    now shows Critical hits beside Failed Damage saves.
  - A rest that moved the clock on while riding a comfortable vehicle healed twice for the same hours: the rest, then
    the ride. The Rest now names its character to the clock (`RESTED_OPTION` in `module/actions/scene.js`), and the
    ride heals the others aboard but not them.
  - A "Scene does not exist" server error failed 3–4 smoke tests when the combat, m119-weapons and repair batches
    shared a run, and predated M121. Foundry v14 leaves a deleted scene's unlinked tokens' timed effects in
    `ActiveEffect.registry`, and the next clock move or combat turn past their end asked the server to delete them
    from the scene that was gone. `module/actions/effect-registry.js` drops them as the scene is deleted, which a
    real game needed too; the smoke helper that did this before each clock move is now a plain advance.
  - The two smoke tests that failed once in a group took several items made in one call by position. The server makes
    them side by side and returns each as its id comes back (`_createDocuments` in Foundry's server backend), so the
    order isn't kept. The harness's `createInOrder` matches them to their entries, and every test that took them by
    position uses it (cargo, firmpoint, repair, wealth, requested gear, doors) or no longer asks for the order.
- Text centring: the Sensor sweep button measures −0.5px chip and row on both sheets, the same as Travel and Check
  the link beside it; the Classic Critical hits chip −0.4px, as Failed saves; a cargo row's Unload icon +0.5px
  (Classic) and +0.8px (Modern) against its item's name. Each is the same at 1×, 1.25× and 1.5×, and the layout batch
  now draws and measures them.

### M122: Gadget Mechanisms (built; smoke-tested in Foundry)
The nine Mechanisms of Table 4.10 that nothing read now play. Pure rules are in `module/rules/gadgets.js`
(`GADGET_FLIGHT`, `hologramDc`, `xRayLimit`, `xRaySees`, `DEFAULT_WALL_SAVE`, `WEATHER_CONTROL`, `weatherOptions`,
`CHEMICAL_RELOAD`, `PROTEUS`, `proteusMisfits`, and `miniatureChanges`' new `upgrades` and `aheadYears`),
`movement.js` (`gadgetFlightTurns`), `conflicts.js` (`footRatings`' flying) and `campaign-qualities.js`
(`historicalCaliber`'s years ahead); the Foundry side is in `module/actions/gadgets.js`, `map-reading.js`
(`inSight`, `wallSave`, the wall sheet's field), `exertion.js`, `combat-actions.js`, `attack/defense.js`,
`conflict/setup.js`, `events.js` (`bringWeather`), `covert-gear.js` (`takeDose`), the gear and agent data models,
`module/rules/agent.js`, `npc.js` and `gear.js` (`ownUpgrades`). Two actor effects are new (`gadgetFlight`,
`xRaySees`), and four pack entries gained one each (Flight, and X-ray vision at Calibers III–V, at +16, +24 and
+32), so the effect count rose by 4 and the note count is unchanged. No class or feat changed.
- **Flight (p281):** switched on, the agent (or NPC) has a 60-ft. flying Speed, which token movement reads. A move
  with a turn past 45° says it needs an Acrobatics/Tumble check at DC 25, which the Mechanism's Turn sharply button
  rolls, and one past 90° is warned as not allowed. The flier's dodge bonus is halved, Aim and Brace are refused,
  and their Acceleration and Turning are 4 in a chase and against a vehicle. A gadget flier isn't charged the flight
  quality's subdual for a turning flight (p449), which the Mechanism doesn't have.
- **Hologram (p281):** Project asks how many images it holds and tells the GC the Notice/Awareness or
  Search/Perception DC, 5 × the Power Rating less 1 a Power Rating for each image beyond the first.
- **X-ray vision (p283):** switched on, its holder sees through walls whose Damage saves add up to 8 × its Power
  Rating or less. The system's own sight (`inSight`, which every sight rule reads) passes such walls; a wall's save
  is the GC's to set on its sheet, and a blank one is drywall 4–7 in. thick, +10 (Table 4.8, p226).
- **Weather control (p283):** Make weather picks any Nature's Fury effect whose dice its Power Rating pays for (3
  constrained, 4 apocalyptic), and the constrained model's flash flood, blizzard and dust storm, or anything for the
  apocalyptic one. The GC's client posts the effect's card with its usual buttons, spending none of the GC's dice.
- **Chemical transfer (p280):** Load sample takes a dose from one of the owner's Poison picks (3 full actions);
  Transfer spends a use and puts it on the targeted character by contact, or on a surface when no one is targeted.
- **Upgraded (p281):** each one gives the miniature gear pick in its Housing up to 3 upgrades of its own.
- **Proteus modification (p282):** its second Housing is chosen on its sheet. That item's Complexity rises by 15/+2,
  it shows the gadget, and a failed Damage save on it loses the gadget's Mechanisms, as the first Housing's does.
  Transform switches the form (2 full rounds). A second Housing of another Size, or not of the Mechanism's Caliber,
  is flagged.
- **Voice control (p283):** a Housing that isn't carried is worked by spoken commands, as Remote control works one.
- **Ahead of its Time (p281):** under a historical season, a miniature gear pick from up to 10 years a Caliber after
  the season's year keeps its Caliber instead of counting 1 higher (p409).
- Where the book differs from the brief:
  - The Hologram's DC is 5 × its Power Rating (p281). Table 4.10's 35 and 25 are the static and moving models'
    Complexity, not a DC, and match 5 × their Power Ratings of 7 and 5.
  - Weather control's Power Ratings are 3 (constrained, 25 miles) and 4 (apocalyptic, 50 miles), and its battery is
    6 or 12 hours (p231).
  - A Chemical transfer's sample is loaded with 3 full actions; its 3 uses are the battery's (p230, p280).
- Left to the GC:
  - The canvas's own vision: what a player's screen draws through a wall is core's, so X-ray vision changes the
    system's sight rules, not the fog of war. People between the holder and what they look at don't block the
    system's sight, so only walls are added up.
  - Which wall to see through when the holder chooses not to (p283), the hologram's image itself, and a sample from
    anywhere but a Poison pick.
  - Whether a Housing hears a Voice control's commands.
  - Which Housing a transformed gadget is used as: both keep their own numbers, and the sheet says which form it's in.
  - A turn past 90° on the map is warned of, not refused, as the flight quality's turns are.
- Phase 0: M136's `m136-locator` batch and its layout test ran for the first time and pass. Their only fault was the
  harness's missing `toBeNull`, which m82-surveillance also called; the harness now has it.
- Text centring: the new buttons (Turn sharply, Project, Make weather, Load sample, Transfer, Transform) measure
  −0.5px as chips and as icon rows at 1×, 1.25× and 1.5×, the same as Switch Off and Recharge beside them. The layout
  batch now draws and measures them, and the wall sheet's Damage save; that field is a label and a number box, with
  no chip or icon row for the audit to measure.

### M123: Conflict endings and the locks they leave (built; smoke-tested in Foundry)
What a winner picks at a conflict's end, and what a loss locks for the rest of the mission (p367–390). Pure rules are in
`module/rules/conflict-endings.js` (`ENDING_MOVES`, `endingMovesFor`, `stringAlongState`, `legalAction`), `intel.js`
(`spurnedEffect`, `spurnedCap`, `CALLED_OFF`, `wonOverBy`, `wonOverFor`), `conflicts.js` (`crisisRollers`,
`resolveCrisis` by participant, `largePreyCount`, `closingIn`, `profilingDelay`'s rolls) and `own-gear.js`
(`leftForConfront`); the Foundry side is in `module/actions/conflict/` (`actions-endings.js`, `actions-closing.js`,
`actions-advantages.js`, `changes.js`, `endings.js`, `setup.js`, `chases.js`, `rolls.js`, `register.js`),
`conflict-scenes.js`, `disposition.js`, the gear data model, `module/apps/ConflictTracker.js` and `conflict-view.js`,
and a new world setting, `conflictAdvancesTime`. No pack entry, class or feat changed, so no note, effect or counter
count moved.
- **One table of endings (#1).** A chase's moves stay each-once; an infiltration's, manhunt's and brainwashing's
  winner picks one, and the others close.
- **An infiltration's endings (p381, #2).** The Predator stays inside (no rounds until Seek a benefit at Lead 2, or
  Slip away; outside contact free; Requests with the organization's Tools; its new goals, henchmen and Site benefits
  revealed as they come), steals a Site benefit (its cover blown), or sets up a quick ambush on the mastermind or a
  slow one on another special NPC. The Prey ejects them (legal action, when the GC says the organization has legal
  protection: 4 Reputation or $200,000), strings them along (Lead 8, +1 error range and 2 dice each time), or sets up
  a slow ambush with 4 free dice.
- **A manhunt's and a brainwash's (p388, p372, #3).** Move in (a slow ambush) or keep tabs (Lead 1, the next day);
  forget 1 event of up to 24 hours, or perform 1 compelled act at up to −18, never exposure.
- **A spurned seduction (p390, #4)** keeps the Prey's disposition toward the Predator from rising this mission,
  through every shift path.
- **A manhunt called off for publicity (p384, #5)** bars its Predator from starting any manhunt this mission.
- **Conspiracy's second stage (p379, #6):** a member already turned may be won over instead: Friendly toward the
  Predator, Unfriendly toward the organization, and on the Predator's side in chases.
- **A failed Trace (p376, #7)** gives the GC Hunt them down, a manhunt by the trace's winner, once.
- **Leftovers (#8):** an infiltration's Posted to (a Site or the HQ), and a Showdown with the mastermind only at the
  HQ (p380–381); a Confront's agents carrying only their Possessions, the rest set aside while its combat lasts
  (p387); a team chase's surprise ending rolling Table 5.1's distance for everyone but the leaders (p369).
- **Small items (#9):** the profiler's arrival rolled (Table 6.15, p387); Table 6.14's large Prey group counted as a
  manhunt starts (p386); a performance aircraft's Closes to 200 ft. tick (Table 6.2 *, p367); conflict rounds moving
  the game clock unless a combat runs alongside, behind `conflictAdvancesTime`, on by default.
- **Each participant makes the Crisis (p369, p372, #10):** a prompt for every character, or every vehicle in a chase;
  only those who fail crash or snap, and a side fails only when all of them do.
- Where the book differs from the brief:
  - A spurned Prey's disposition "may not increase in any way" (p390): the lock refuses any rise, the GC's forced one
    included, not only automatic shifts.
  - Table 6.14's per-member row was already there as a number the GC typed; it's now filled in as the manhunt starts.
  - The compelled act is a line on the card, as a called-in Favor's is: `demandFavor` moves the Lead, which an ended
    brainwash has none of.
- Left to the GC:
  - Which organizations have legal protection, which the book doesn't define: Eject asks.
  - Where the ambushes happen, and which special NPC a slow one is on.
  - A won-over character's place in a combat (the GC adds them), and their disposition toward the organization when
    it's not one the NPC records.
  - The forgotten event and the compelled act themselves.
  - Which Site a Steal takes, as a Raid's: the GC applies the change.
  - What a Confront's NPCs carry: their gear is their Possessions.
- Text centring: the layout batch now draws the Dramatic Conflicts window: an ended infiltration's endings, an
  infiltrator inside, and an aircraft chase's drawer. The new buttons measure −0.5px as chips and icon rows at 1×,
  1.25× and 1.5×, as Concede does, and the posting select and close-in tick have no findings. Drawing the window
  found three older faults. The drawer's change-count badge (−1px, a grid box, now an inline block trimmed to its
  figure) and the tab row's Intel button (+2.1px, now centred with the tabs) are fixed. The strategy cards' Advantage
  pills (−2.4px) and the board's fact pills (−2.1px) still sit high. They're trimmed to their capitals, and the trim
  applies (`text-box` holds in the smoke browser), but Foundry's Signika places its capitals 2.4px above where the
  browser trims them. The fix is an `ascent-override` for Foundry's own core font, which is beyond M123, so the layout
  test measures the window's M123 parts and leaves those pills for a fix of their own.

### M124: Hacking and interrogation (built; smoke-tested in Foundry)
A hack alongside a combat, the file transfers and core commands a hacker plays, and an interrogation's acts and
incentives (p373–383). Pure rules are in `module/rules/conflicts.js` (`ALONGSIDE_COMBAT`, `combatRoundsFor`,
`TRANSFER_PENALTY`, `transferSeconds`, `transferPenalty`, `DAGGERED_DURESS`, `FREE_TO_LEAVE`, `violenceThreshold`,
`tortureThreshold`, `actQualifies`, `incentivesOf`, `refusedByFreePrey`) and `core-commands.js` (`pagesPerRound`,
`REMOTE_PENALTY`, `SEARCH_TIMES`, `lockedOutOf`); the Foundry side is in `module/actions/conflict/setup.js`
(`combatFor`), `combat.js`, `actions-next.js` (`startTransfer`, `inflict`, the transfers' countdown), `constants.js`,
`module/actions/core-commands.js`, the tracker (`module/apps/ConflictTracker.js`, `conflict-view.js`) and the shared
field template's disabled tick. No pack entry, class or feat changed, so no note, effect or counter count moved.
- **A hack alongside a combat (p373, #1):** the hacking drawer takes the combat, as a chase's does, and a new hack picks
  up one its actors fight in. A hack round spans its length in 6-second combat rounds (`combatRoundsFor`): only the
  last starts the next round, and the Predator's Initiative Count reveals the Strategies, as in a chase.
- **File transfers (p375–376, #2):** Start a file transfer takes the file's Complexity DC and any Research minutes
  for an unknown file, and times it by `transferRounds`. Each round takes its length off. While what's left outlasts
  the round, its side takes −4 on that round's opposed check (a Transfer under way row).
- **The core commands (p376, #3):** View File reads its user's pages a round, Use Peripheral notes −4 on a remote
  check, Search System takes Table 2.33's time for the computer's scope (no check), Alter Records opens the user's
  Falsify/Forgery check, and Authorize/Restrict User locks a character out of the computer's commands, or lets them
  back. All are now `data: true`.
- **Violence and torture (p382, #4):** an Inflict button posts the act's lethal damage card. An act of violence sets
  the duress once it deals 5 or 1/4 the Prey's wounds, whichever is lower; torture once it deals 10 or 1/3, or a
  critical injury. The card says most such acts expose (p435). A Prey free to leave is refused it.
- **Incentives stack (p383, #5):** the drawer's incentives are ticks, summed, the money's doublings on top. An older
  conflict's single `incentive` still reads, "none" as none.
- Where the book differs from the brief:
  - The dagger on Table 6.11's Incentive heading covers every incentive: a Prey free to leave takes none of them, and
    their ticks are disabled, as the three acts are (p383).
  - The Research before an unknown file's transfer is timed by the GC (Table 2.33 depends on the source), so the form
    takes its minutes.
- Left to the GC:
  - Which file a transfer takes, and its Complexity when unknown (10–60, p376).
  - The act of killing a second character, which stays a duress the GC picks; the exposure the acts bring (p435).
  - What a Use Peripheral device does, and what Search System finds.
  - Joining or leaving a combat mid-hack: the GC sets the combat in the drawer.
- Text centring: Start a file transfer and Inflict measure −0.5px as chips and icon rows at 1×, 1.25× and 1.5×, as
  Concede, Reveal and Quick version beside them do. The layout batch draws them, the hack's combat select and the
  interrogation's incentive ticks, with no findings.

### M125: GC events and the mission (built; smoke-tested in Foundry)
GC events that bring their NPCs, follow through and spot their own triggers; snitching's spend and Rival Approach's
offer; the Mission Design worksheet's fields and Table 7.6's crucial check; the Net Worth scale, NPC gear Calibers and
NPC ammunition; and a withheld reward (p401–447). Pure rules are in `module/rules/events.js` (`CAST_SAMPLES`,
`eventCast`, `THIEF_PRIZE`, `thiefTrigger`, `gearHomeTrigger`, `ignoredObjectives`, `ATTENTION_BLAST`, `blastTrigger`,
`loggedRecently`), `mission.js` (`RESERVE_TIMINGS`, `sceneEntry`, `reserveEntry`, `scriptedDramatic`, `CRUCIAL_CHECKS`,
`crucialCheck`, `rewardWithheld`, `standingReward`'s `withheld`, `standing`'s `money`), `disposition.js`
(`silenceCost`), `campaign-qualities.js` (`netWorthMoney`), `wealth.js` (`NET_WORTH_DIVISORS`, `startingNetWorth`),
`npc.js` (`shiftedEquipment`) and `ammo.js` (`NPC_STOCKPILES`, `npcStockpiles`, `ammoState`'s `stockpiles`). The Foundry
side is in `module/actions/events.js`, `companions.js` (`makeSampleNpc`, `placeRow`), `disposition.js`, `contacts.js`,
`mission.js` (`postCrucialTask`, `startScriptedScene`), `dramatic.js`, `scene.js`, `gear.js`, `area.js`, `ammo.js`,
`conflict/endings.js`, the Mission Ledger (`module/apps/MissionLedger.js`), the NPC sheet and the shared combat
section. No pack entry, class or feat changed, so no note, effect or counter count moved.
- **Events bring their NPCs (p401–406, #1):** an event card offers Bring them in, which makes each group from its
  sample at the event's Tier into an Events folder, with tokens beside the target. A Surprise Combat asks whether the
  team is armed (soldiers-for-hire with 1d4 hired guns each, or a martial arts master or street brawler and their
  fighters), a Surprise Chase whether the team drives (passengers held to the seats). Where the book names no sample
  (the soldier-for-hire, the thief, responsibility's NPCs and hunters, the rival), the GC picks one.
- **Wanted, followed through (p406, #2):** the event keeps a hunt for the mission. Start the manhunt makes the wave's
  detective and as many officers as the team has characters (SWAT from the second wave), and starts the manhunt.
  They escaped counts an escape (the next wave a Tier higher) and asks whether the team attacked the police; Taken
  into custody marks them held. New Mission ends the hunt, and charges a team left in custody its springing.
- **Triggers the system spots (p404–406, #3):** Under Review reads the last mission's ignored objectives and whether
  the team brought home more than half its gear picks; Undesired Attention a logged blast of 20 or more this scene;
  Thief a Caliber III item or one worth over $50,000 held outside the Intel Phase; Surprise Chase and Combat an
  opponent who got away this scene or the last (a chase or manhunt the NPC Prey won from the agents).
- **Snitching's other half (p461–462, #4):** the question dialog can say the NPC knows nothing, for 1 GC die (2 for a
  special NPC or henchman). A mastermind isn't offered it.
- **Rival Approach's offer (p404–405, #5):** Team accepts asks each agent's player; one refusal, or Someone refuses,
  withdraws it. Struck, the bribe to fail an objective gives each agent a contact of the dice's grade that needs no
  Contact check and answers one summons; the bribe to join gives each 1 Reputation or $50,000 a die.
- **The Mission Design worksheet (p428–432, #6):** the ledger holds the GC's plot and motivation, a scene list with a
  Dramatic tick per scene, and events in reserve with when they come in and a Bring now button. A scene scripted
  dramatic starts dramatic, free, when End Scene (or the Intel Phase's end) reaches it. Old ledgers load with them
  empty, and no sample plot ships.
- **Table 7.6's crucial check (p433, #7):** a crucial skill check objective's Post task posts the team's task: the
  standard check (one Challenge) or the Complex Task of the grade's Challenges, at its DC plus the Threat Level, with
  the opposed check's and Dramatic Conflict's numbers in the dialog.
- **Scales and Calibers (p408, p410, p442, #8):** a Net Worth scale setting (standard, 1/100, 1/1,000) divides every
  Net Worth reward, cost, penalty and threshold the system works out, through the campaign's money multiplier, and a
  new agent's starting $100,000. Big budget and shoe string move an NPC's gear a Caliber up or down: the NPC sheet says
  what it carries, and the XP stays as entered.
- **NPC ammunition (p447, #9):** behind the `npcAmmo` setting, on by default, NPCs count their shots. A weapon holds 1
  stockpile on a standard NPC and 3 on a special one, plus any bought with XP; an unlinked token counts its own. The
  NPC sheet shows the shots with a Reload button, and End Mission refills every NPC.
- **A withheld reward (p441, p437, #10):** a failed critical objective withholds the Caliber's base Reputation or Net
  Worth from every agent, and the Award card says why. The Threat Level shift, Accomplishment checks, Career Agent and
  exposure still count.
- Where the book differs from the brief:
  - The withheld reward is in the reward's own paragraph (p441), with critical objectives on p437. The page names
    only the base reward, so that is all that's withheld.
  - Table 7.6's grade 4 Dramatic Conflict holds the opponent "up to" the team's best, with no lower bound.
- Judgement calls:
  - Extra NPC stockpiles bought with XP go to every weapon, since the book doesn't share them out.
  - The Net Worth scale moves the liquidation line and the exposure triggers with it ("modifiers"), but leaves the
    Net Worth agents already hold as it is.
  - Gear brought home counts intact mission items, so an item given away leaves both counts.
  - Joining a rival's organization changes nothing else in the system; what the new masters want is the GC's.
- Left to the GC: the rival's terms beyond the bribe; whether a blast was in public; which objective a bribe fails;
  when a reserve event comes in.
- Text centring: Bring now, the scene number chip and the rival card's buttons measure −1px to −0.5px at 1×, 1.25× and
  1.5×, as the card's older buttons do. The layout batch draws the ledger's worksheet, a crucial objective's Post task,
  an NPC's shots and Reload, the rival card and the Award card's withheld line, with no findings.
- The smoke batch (`tests/foundry/m125-events.smoke.js`) passes 10/10. Running it in a group exposed a race in the
  harness's cleanup: a deleted save card's Subplot update could reach the server after its agent was deleted. Cleanup
  now waits for those updates (`subplotCardsSettled`).

### M126: The long tail and optional rules (built; smoke-tested in Foundry)
The class abilities, feats and smaller rules the audit left as counters or notes (p32–p211). Pure rules are in
`module/rules/red-herrings.js` (`RED_HERRING_DC`, `EXAMINE_CHECKS`, `SPOIL_REACH`, `nearestSpoil`), `scenery-stash.js`
(`STASH_SEARCH_REACH`, `STASH_FINDERS`, `stashesReached`), `wheels.js` (`TRADE_IN_HOURS`, `TRADE_IN_KEPT`,
`tradeInChoices`), `class-abilities.js` (`BACKS_INTO_CHECKS`, `backsIntoDue`, the `backsInto` card change),
`check-card.js` (Jinx's `discount`), `talk.js` (`homeRegionOf`, `homelandWarning`), `check-time.js`
(`CHECK_DAY_HOURS`, `longCheckDays`), `gear-feats.js` (`SECRET_WEAPON_FEATS`, `secretWeaponWarnings`), `drivers.js`
(`OPERATED_FLAG`, `familiarHoursNeeded`, `addOperated`, `operatorKey`) and `subplots.js` (`SUBPLOT_PACING`,
`LIAISON_GOAL_BONUS`, `challengeRefusal`). The Foundry side is in `module/actions/red-herrings.js`, `jinx.js`,
`scenery-stash.js`, `class-extras.js`, `gc-asked-abilities.js`, `wheels.js`, `class-play.js`, `drivers.js`,
`dossier.js`, `explosives.js`, `module/chat/check-card.js` and the agent model, sheet and builder.
- Counters cleared: `redHerrings`, `jinx`, `safeHouse`, `breakthrough`, `nimbleAcrobatics`, `coldRead`,
  `interceptCommunication` and `trueBeliever` (8; 3 left, each the GC's: `doppelganger`, `crowdControl`,
  `switcheroo`). Notes made rules: Trade-In, Cover-Up, Explosive Basics' locate DC and Spider Supremacy's surprise
  penalty (4). New effect keys: `backsInto`, `secretWeapon`, `placedLocateDc`, `climbSurprise`.
- **Red Herrings (Cleaner, p69, #1):** the action picks a 5-ft. square, a Region only the GC sees. Forensics, Detect
  Search and Search/Perception checks offer a box for it, ticked within 30 ft., which adds 15 to the DC and names the
  Cleaner on the card, who may then activate its error with their own dice from anywhere.
- **Trade-In (Wheelman, p54, #2):** the action hands back a vehicle pick whose vehicle the Wheelman picked as familiar,
  and brings one of no higher Caliber from the vehicles compendium as a mission pick, ready in 1 hour and familiar. A
  Possessions or Lifestyle vehicle is set aside, back at End Mission.
- **"Put Your Backs Into It!" (Grunt, p74, #3):** an adjacent teammate's Power Lifting or Forced March card offers
  the Grunt "Roll beside them", and a higher result stands in the teammate's place.
- **Scenery stashes and Safe House (p163, p211, #4):** a Sneak/Stash Item (Scenery) card offers Hide an item here,
  which keeps the result in a GC-only Region and stops carrying the item. A Notice/Awareness check in line of sight or
  a Search/Perception check within 30 ft. gives the GC a button that compares it with each stash, lowest first, and
  shows the ones found. Safe House records a home at Lifestyle − 2 for the mission, gone at End Mission.
- **Jinx (p192, #5):** activating an opponent's error asks whether to use Jinx, and costs 1 die less (minimum 0). The
  GC's side keeps the discount only for an agent who holds the feat.
- **Breakthrough and Nimble (Virtuoso p86, Raptor p79, #6):** Breakthrough readies the key skill's total bonus for the
  scene's next Int- or Wis-based skill check; Nimble's action pays its die and opens a free Acrobatics check.
- **Home region (p100, p125, #7):** agents choose a home region in the builder's Concept step and the Profile panel.
  It's the region a Communication check made to them reads, and a warning blocks the build until a Cultures focus is
  the homeland. With none chosen, the first Cultures focus's region stands.
- **Checks over 8 hours (p104, #8):** the card says how many 8-hour days the check takes, that a second 8 hours in a
  day counts as a day without sleep, and that a Concentration check needs its 8 hours unbroken.
- **Secret Weapon (Raptor, p80, #9):** the sheet warns when Signature and Trademark Gear name different gear, or one of
  the agent's weapons that isn't melee or hurled.
- **Vehicle Familiarity by hours (p53, #10):** the clock counts each driver's time at a vehicle's controls. Picking a
  vehicle short of twice its highest Caliber in hours (halved from stage II, 1 from stage IV) asks whether it's from
  Lifestyle or Favored Gear, which waive the time, and refuses it otherwise.
- **Subplot pacing (p56, p59, #11):** Amnesia's and Liaison's Challenges come once a mission; Mistaken Identity's not
  again this scene after a failure, nor this mission after a success. Liaison asks whether a party's goal was met, for
  its +4.
- **Abilities with new state (#12):** Cold Read's card holds its questions, and the target (the GC for an NPC) refuses
  one for an action die. Intercept Communication's card, the GC's alone, delivers the message and where it came from.
  True Believer sways targeted standard characters at Neutral or better, 10 at a time up to 10 × the class level, 2
  grades friendlier for the scene; they, the Advocate and the team are immune to Morale checks and take +4 synergy
  with the Advocate's By Any Means skills for Cha minutes. Cover-Up (in a city) adds the class level to the DC of
  checks learning about the event named, through a roll-dialog select. Explosive Basics' charges say they're 4 harder
  to locate.
- **Spider Supremacy (p198, #13):** confirmed on the page. While a holder climbs, opponents' Blend and Sneak checks with
  the surprise box ticked take a morale penalty of the holder's Covert feats.
- Judgement calls:
  - A spoiled square's reach is a Search/Perception check's 30-ft. area; True Believer's Cha minutes hold the
    dispositions for the scene, as the system's other ability shifts do; Trade-In's "no more picks" is read as no
    higher a Caliber, since a vehicle pick is one pick of its Caliber.
  - Vehicle Familiarity counts time with a driver at the controls; the system can't tell a Lifestyle or Favored Gear
    vehicle, so the player says.
  - Breakthrough covers skill checks only; Knowledge checks roll apart, so its bonus there is the GC's to add.
- Left to the GC: what Cold Read's questions are and their answers; the intercepted message; the 40 people Connected
  needs nearby and the contact's hourly pay; the DC to locate a charge, which the book doesn't print (Explosive Basics
  only raises it); the other parties' goals in a Liaison flare-up, and Table 2.36's intensity.
- Text centring: Refuse a question, Deliver the message and Hide an item here measure −1px as chips and icon rows at
  1×, 1.25× and 1.5×, as the cards' other buttons do. The layout batch draws the asked-ability cards, the stash card
  and the roll dialog's spoiled-square box and cover-up select, with no findings.
- The smoke batch (`tests/foundry/m126-long-tail.smoke.js`) passes 11/11. The premade agents were rebuilt (`npm run
  premades`), and the sample NPCs' feat copies refreshed (`npm run parse -- --only npcs`).

### M127: The Intel Phase window (built)
The Intel Phase as the table plays it (p219–221, p430–431), in one window everyone can open
(`module/apps/IntelPhaseApp.js`). It takes in M125's bundle items (`docs/plans/m105-m126.md` M125 #6).
- **The bundle holds items.** `ledger.bundle` became `{items, status, votes}` (`module/rules/intel-phase.js`
  `normalizeBundle`, which reads an old ledger's counts as accepted placeholders at the same cost). The GC drops gear
  on the ledger, or adds a pick by Caliber to fill later and Common Items by name.
- **Offer, vote, confirm.** The GC offers the bundle; each player votes for their agent through one query
  (`INTEL_PHASE_QUERY`); the GC confirms the team's answer (p219). Only an accepted bundle costs XP; the ledger
  shows a draft's or an offer's cost as projected. New Mission puts the bundle back to a draft, to be offered afresh.
- **Handing it out.** Each entry gets a holder; accepted, picks become items with pick source `bundle` and Common
  Items go in the holder's `system.gear.bundleItems`, which don't count against their own. End Mission takes both
  back.
- **The team's board.** A card per agent with the picks spent by category, the mission gear held and its source, the
  Common Items and a Ready tick; every player sees every card.
- **Picking.** "Pick gear" opens the gear picker on an agent's mission picks (`mission-gear-host.js`): mission and
  team pick buttons, each held to its category's picks left, the mission's Caliber (+1 for the team pick) and the
  Tools (p221, p396). The builder and the picker share `gearPickerCatalog()`.
- **Ending it.** Ready ticks live on the Intel Phase board (store key `intelPhaseBoard`), which resets itself each
  mission; the GC ends the phase from the window.
- Left to the GC: who carries a bundle item the team shares, and a bundle pick above the mission's Caliber (allowed,
  and flagged).

### M128: Briefings (built)
The GC's mission briefing, played out for the players (`module/actions/briefing.js`, `module/apps/BriefingViewer.js`).
- **A journal page type of its own.** `briefing` pages are written in the journal's editor, with a style,
  classification, stamps, From, To and Subject lines, an opening line and a speed above it.
- **Four looks.** A green-screen terminal, a typewriter on paper, a classified dossier with stamps, and an encrypted
  transmission that decrypts block by block. Each types its text in place without moving the layout, with images,
  headings and lists kept.
- **Redaction.** `@Redact[words]` (or the editor's Redact button) shows players a black bar the length of the words.
- **Sending.** Transmit sends it to every player, to those ticked, or to the GC alone, optionally with a reader the
  others wait for, who is sent it too. It opens by itself for whoever it was sent to, and a late joiner sees it
  finished. Its entry is shared with them, so it's in their Journal, and the entry's other pages stay closed.
- **The viewer.** Skip (or Space), Replay, 1×, 2× and 4×, and a mute. Each browser's animation follows its
  reduced-motion choice, or the Briefing animation setting.
- **Sound** made in code (key clicks, the bell and return, beeps, stamps, chirps) at the interface volume.
- Left to the GC: what a briefing says. Redaction hides words on screen only, as Foundry's secrets do.

### M129: The ops look (built)
The Intel Phase window and the Transmit dialog drawn as a field terminal: brushed metal around dark green panels with
scanlines, phosphor headings, amber highlights and navy cards. The mood and palette follow the rulebook's pages; the
shapes are our own (`docs/LEGAL.md`). The guide is `docs/design/ops-style.md`, checked by `tests/ops-style.test.js`.
- **Tokens and pieces** in `styles/ops.css`, under `.spycraft-ops`: every colour is a token there, and the other ops
  stylesheets name none. It restyles the plain shared pieces in its scope and adds its own (panel, chip, button, row,
  fact, status light, readout, countdown, stamp).
- **Always dark**, in both Foundry themes: a surface carries `spycraft-ops themed theme-dark`.
- **Motion on request.** `module/apps/ops/motion.js` marks each surface with how much this browser wants, from the
  Briefing animation setting and its reduced-motion choice. Every animation is written under
  `[data-ops-motion="full"]`. A window powers up as it opens, and the mission's name decodes.
- Two smoke tests that had failed on main were fixed: each needed the Intel Phase ended before its "outside the
  phase" check, since a fresh ledger reads as in it.

### M130: Intel files (built)
The GC's briefings kept in the GC Toolkit, as folders in a filing cabinet (`module/sheets/toolkit-intel.js`,
`module/rules/intel-files.js`).
- **A file for each briefing**, kept across missions in the store key `intelFiles`, by the page's uuid: whether it's
  been shown, and each time it was sent, to whom and in which mission.
- **Shown.** Sending a briefing marks it shown. The folder's tick marks one by hand, for a briefing read aloud, or
  clears the mark.
- **Read receipts.** A player's browser tells the GC's when it draws a briefing and when it has shown all of it,
  through a query of its own (`BRIEFING_RECEIPT_QUERY`). With no GC logged in it holds the receipt and sends it
  later. Closing the placard unread sends none.
- **The cabinet.** A drawer for each Journal folder, and one for unfiled briefings; a manila folder for each briefing
  with its Shown stamp and read count; the folder laid open shows its memo lines, each sending and each player's
  receipt, with Preview, Transmit and Open the page. Filters for all, not shown and shown. Drawers and folders open
  in place, so their slide plays.
- **The Intel Phase window's briefings** show the GC how many have read each one sent this mission, the next
  briefing on file not yet shown, and a button to the Intel files. Players see which they haven't played.
- Left to the GC: the files are hidden in the interface only. Like any world document, a player's browser can read them.

### M131: The Intel Phase's flow (built)
- **The vote settles it.** Once every agent has voted the same way the bundle is accepted and handed out, or
  refused, with no more from the GC (p219; `settleBundle`, `unanimousAnswer`). A split waits for the GC, who may
  decide at any time.
- **Carriers by default.** Offering the bundle gives each entry someone to carry it: an agent whose classes use its
  kind of gear, else whoever carries least (`defaultHolders`). The GC may change any of them.
- **Built in the window.** The GC drops gear on the bundle's panel, and adds a pick to choose later or a Common Item
  there. The ledger's section stays.
- **Started in the window.** Start the Intel Phase and New Mission sit beside End. Changing an accepted bundle asks
  first, since it takes its gear back.
- **With no GC logged in**, a player's votes and Ready ticks are off, with the reason; gear picks still work.

### M132: Steps, the mission's facts and the countdown (built)
- **Steps.** Each agent's card shows the phase's steps in the book's order (p219–221): the bundle, gear picks,
  Common Items, carrying capacity, the Reserve, and Ready (`intelSteps`). Their owner presses one to go where it's
  done. Ticking Ready with picks or Common Items neither chosen nor held in Reserve asks first.
- **Reserve and Common Items on the card.** The owner fills in the Reserve picks and items, this mission's Common
  Items and the team pick's category there. The picks window is still a button away.
- **The mission's facts**, for everyone: its Caliber and any lower Caliber a review holds the picks to, the Threat
  Level, a time limit and Table 7.8's gear restrictions.
- **Briefed objectives.** The GC ticks which of the ledger's objectives the team has been told; players see those,
  with whether each is met or failed.
- **A planning countdown** (p425), 10 minutes unless the GC sets another: everyone sees it tick in the window's head.
  It warns when it runs out, with a sound and a notice, and ends nothing.

### M133: Intel Phase rules the system had left out (built)
- **Feat Training** is gained only in the Intel Phase, as Skill Training is (p283).
- **Delaying the details** (p222) is declared on a piece of mission gear as it's chosen, in the Intel Phase. It
  isn't carried; its owner sends to have it finalized later, and it comes in half the delivery time with no Request
  check. The Request form's tick for it is gone.
- **The Caliber in the last scene.** The Caliber may rise during any scene but the mission's last (p400). The ledger
  now notes when the mission's Intel Phase ended, to count its scenes from, and raising the Caliber in the last of the
  scenes it plans asks the GC first. It asks, since the ledger's count is a plan.
- A Compulsion or Fear save card deleted along with its agent no longer tries to update the Subplot of an agent
  that's gone, which had failed a smoke test.

### M134: Sum Up (built)
The Field Analyst's extra Intel Phase (p73; `module/actions/sum-up.js`). Once a mission it opens the Intel Phase
again and starts a new session. The analyst may exchange the gear they chose this mission: the picker gives them room
only for what they've put back, and gives no one else any. Ending the phase ends it.

### M135: Long-Term Gear (built)
The book's optional variant for Freelance agents (the sidebar on p224), a world setting that's off by default
(`module/rules/long-term-gear.js`).
- **Gear is kept.** At a mission's end a Freelance agent's mission gear becomes theirs, with pick source `kept`,
  left behind until brought. The bundle's and an origin's gear still go back.
- **Picks are brought.** Kept gear is brought from the agent's card in the Intel Phase window, as a pick. The picks
  brought are held to the class and Charisma picks in all, with no limit by category or Caliber.
- **Net Worth caps it.** The sheet warns when the gear kept is worth more in street value than the agent's Net Worth.
- **Sold freely.** Selling that gear costs no Net Worth.
- **No Gear checks.** Every Common Item is chosen in the Intel Phase; those a Caliber rise gives are chosen then.
- **Cash is kept.** What's on hand as a mission starts is carried into it, on top of its Spending Cash.
- Left to the GC: how new gear is come by (bought with cash on hand, or supplied), which the sidebar doesn't say.

Four readings were settled on 2026-11-13 by following the rules as written (see the Decisions section of
`docs/plans/m105-m126.md`):

- a failed critical objective withholds the Caliber reward (M125);
- each participant makes the Crisis (M123);
- interrogation incentives stack (M124);
- NPCs count their ammunition by default (M125).

Long-Term Gear is an optional setting, off by default (M135).

### M136: The mission globe (built; smoke-tested in Foundry)
Where the mission is, found on a globe for the whole table, as a spy film would (`module/actions/locator.js`,
`module/apps/LocatorViewer.js`). The book has no rule for it: it's dressing for the briefing (p425).
- **A place in the ledger.** `ledger.location` holds its name, what it's in, the country to light, its coordinates
  and up to six pictures (`module/rules/locator.js`). Clearing the ledger clears it; New Mission doesn't, so it can
  be set ahead.
- **The globe** is a canvas drawn from a bundled map (`module/apps/globe/renderer.js`, `module/rules/globe.js`):
  coasts, borders and a faint fill for land, in the ops look's tokens. It needs no network.
- **The show.** The globe turns to the place and its country blinks on with a ring closing on it. Then three
  enhances: each closes in while the picture breaks into blocks and tears, then resolves a size at a time. The first
  fits the country, the second the city (about 250 km to the edge), the third the site (about 75 km), with the place
  pinned after the first, range rings and the nearby cities named in the close views. Pictures come up while each
  view holds. Sounds are the briefings' own. Skip (or Space) shows it found; Replay plays it again.
- **Showing it.** *Show the team* opens the globe for everyone logged in and plays it. The Intel Phase board keeps
  the showing (`board.located`), and until then the players' window doesn't name the place.
- **The GC's form** (`module/apps/LocationEditor.js`): a globe to drag, scroll and click to pin; a search over 7,342
  cities; the name, region and coordinates; and the pictures. Preview plays it unsaved.
- **Pictures** are the GC's own files, web addresses, or ones looked up on Wikimedia: the lead picture of each of
  Wikipedia's best-known articles about somewhere within 10 km of the pin, each with its maker and licence. The
  lookup runs only when the GC presses it, and the GC chooses which to keep.
- **Motion.** Each browser follows the Briefing animation setting and its reduced-motion choice: in full, as cuts
  from view to view, or found already.
- **The map** is Natural Earth's (public domain), from `npm run globe` (`assets/globe/CREDITS.md`).
- Left to the GC: a place the map's cities don't have is pinned by hand. A picture found on the web is fetched from
  there by each browser that shows it. Like a kept-back objective, the place is hidden in the interface only.
- The Wikimedia lookup's requests were tried against the live API on 2026-11-20; its tests use answers written by hand
  in the same shape.

## Planned: the late November 2026 gap audit
A sixth audit, on 2026-11-20/21, read p13–470 and the Strategy cards (p478–493) against the code and packs.

What it found:

- **Tables and numbers are sound.** Every class table, Tables 2.x, 5.x, 6.1–6.21 and 7.1–7.15, all 137 Strategy rows,
  all 60 campaign qualities, 26 sample NPCs and about 330 gear rows were compared. M137 fixes the few that disagree.
- **About 115 small gaps:** rules nothing plays, numbers or reaches that disagree with the page, rules a card or a
  `kind: "note"` prints and nothing applies, and items earlier milestones left to the GC that the system can now play.

Each milestone's full brief is in `docs/plans/m137-m147.md`, with the open questions and their defaults. Build M137
first; the rest are independent.

- **M137: Fixes against the book.** Numbers and conditions that disagree with the page.
- **M138: Feats and class abilities.** Repeatable feats, free and half-action checks, Lead, Assembly's time, Test
  Subject's qualities.
- **M139: Subplots and Interests.** Impending Doom's forms, debt collectors, Amnesia's hidden Subplot, giving up an
  Interest.
- **M140: What things cost.** Project Investment, Modify's losses, Canvass Area, Restricted sales, recharging,
  refuelling and vehicle upgrade terms.
- **M141: Skill-check side rules.** Authenticate, optimized items' saves, sabotage tells, jumps, swimming, retries,
  stashes, Profession stand-ins.
- **M142: Combat, injuries and conditions.** Injuries healing, rest recovery, Taunt, split actions, compulsions,
  footing, fire and cover.
- **M143: Conflicts and organizations.** Raids, favors' time, Profiles, public Image, Sites, involvement, Agency growth.
- **M144: GC events and NPCs.** Nature's Fury's weather, Runaway Vehicle, joining a fight, mounts and trained animals.
- **M145: Gear in the packs.** Team radios, kits that double, dart poison, field glasses, electronic gear.
- **M146: Weapons, armor and vehicles in the packs.** Hot loads, capital scale, shield bash, ejection, flamethrower
  fuel and the rest of p266–323.
- **M147: Class abilities left as counters.** The Switcheroo, Crowd Control and Doppelganger (Alex said yes, Q1).

### M137: Fixes against the book (built; smoke-tested in Foundry)
The first milestone from the late November audit: numbers and conditions that disagreed with the page. Pure rules are
in `module/rules/combat.js` (`combineMultipliers`, `marginDamage`'s parts, `attackKindOf`), `character.js`
(`defenseParts`' `dodge`, `combatProfile`'s `calledShotDr`), `wealth.js` (`raisedStat`), `checks-table.js`
(`retryPeriod`, `RETRY_PERIODS`), `events.js` (`loggedThisMission`, `thiefPrize`, `thiefTrigger` over logged prizes,
`furyWorsenChoices`), `npc.js`, `weapons.js` (`attackAsOf`, `attackBasics`' `as`), `battery.js` (`noOverrun`),
`gadgets.js`, `conflicts.js` (Extraction's ending, `promptModifiers`), `gear.js` (`wornProtection`'s `calledShotDr`) and
`hits.js`. The Foundry side is in `module/actions/attack/`, `check-fields.js`, `hit-triggers.js`, `events.js`,
`gear-arrivals.js`, `battery.js`, `weapon-quirks.js`, `conflict/rolls.js`, `conflict/actions-advantages.js`,
`conflict-scenes.js` and the gear and agent models.
- **The Sniper (p82, #1):** Surprise Shot, Ranged Sneak Attack's dice, One Shot and Magic Touch now need a ranged
  2-handed firearm or any hurled weapon, as the page and Eagle Eye say. Before, 19 of the 30 hurled weapons missed out.
- **Dodge bonuses (p174, p180, p196, #2):** a new derived target, `dodge`, joins the stances' dodge in `defenseParts`.
  Combat Expertise, Dueling Supremacy and Equilibrium Basics and Supremacy use it, so being vulnerable loses it, lasers
  and gatling Autofire ignore it, flechette and the shifting stances halve it, and Turning Punch doubles it.
- **Multipliers (p331, #3):** two multipliers above 1 add, less 1 each past the first (`damageScale`'s new
  `multiplier` merge, and Pummel's ×2 joined to it). One-Two's ×2 and Impale's bonus join the base and flat damage,
  leaving sneak and bonus dice single: 1d6 + 2 with a sneak die is `(1d6 + 2) * 2 + 1d6`. The combinations that can
  stack today: Pummel with a feat's or ammunition's scale, Trick Shot or Boxing Supremacy's Turning Punch with a
  double-barrel's ×2, and any of them with One-Two.
- **Wealth to 10 (p199, #4):** Silver Spoon, Pack Rat and Home Sweet Home raise a statistic to 10 at most, for the
  cash, Possessions, Lifestyle and the Lifestyle prerequisite.
- **Retries over the mission (p134–147, #5):** nine checks' error ranges reset only at the start of each mission, not
  the two the audit named: Influence, Performance, Persuasion, Coercion, Domination, Detect Search, Slander,
  Endorsement and Mediation. Their rows carry `retryPeriod: "mission"`, and the retry box and its count read the whole
  mission's cards for them. Therapy and Hotwire still reset each scene, as their pages say.
- **Strut (p68, #6):** its die is held apart for the combat and goes when the combat ends.
- **Notes (#7):** Red Herrings', Secret Weapon's and Containment Basics' notes were untrue or only repeated what's
  played, and are gone. Cutting Edge's stays: no code plays a Gadget pick's Caliber V upgrades, so it's still the GC's.
  Spirit Basics' note stays too: it's true (a push never ends a stance here).
- **Undesired Attention (p406, #8):** a blast of 20 or more counts at any time in the mission.
- **The Thief (p405, #9):** items didn't record when they arrived, so the active GC's client now logs `prizes` (Caliber
  III or more, or over $50,000) as they reach a player's agent outside the Intel Phase. The trigger reads this mission's
  and the last's.
- **A tornado (p404, #10):** the halfway d10's 1 in a severe wind asks the GC for a dust storm or a tornado. A storm's
  worsening asks rain or snow too: `state.snow` was never set, so it always went to a hurricane or flash flood.
- **NPC Appearance (p445, #11):** an NPC's Wealth grade stands for its Lifestyle, so Cultures, Impress, Networking and
  Profession take that row's Appearance modifier. Wealth None gives none; an alternate form takes grade I's.
- **Pepper spray and the ranged stun gun (p252, #12):** a weapon's `attackAs` effect sets its proficiency, key
  attribute and untrained penalty. Pepper spray: Handgun, Dex, −2. The stun gun switches between melee (Blunt, Dex, −4)
  and fired (Handgun, Dex, −4, 4 increments at most) for no action, the book giving none. Fired, it attacks as a
  firearm at its 5-ft. increment. Before, a blunt weapon could only be thrown.
- **The EMP (p230–231, #13):** Table 4.10's †† marks only the EMP. Its battery can't be used past its one use until
  it's recharged, with no d20 roll.
- **The Thompson M1928 (p260, #14):** a cell fix in the parser stores its four magazines, and a pack test holds every
  firearm to at least one capacity unless the table prints none.
- **Extraction (p379, #15):** it ends the infiltration with no winner and a line of its own: no covers blown, no bar,
  no dice for the Prey.
- **Conflict-wide modifiers (p366, p381, p387, #16):** `promptModifiers` carries the fastest pilot's Room bonus onto a
  chase's Crisis Maneuver checks, a manhunt's clue bonus onto the Profile and other prompted checks, and a strung-along
  infiltrator's error range onto the prompted checks and the Free Time late-return Bluff.
- **Tactical glasses (p235, p287, #17):** their DR stays out of the total, and a Called Shot meets it in place of 0. Every
  Called Shot counts as one at the head, since the dialog names no body part. The fire resistance always counts.
- **Both barrels (p311, #18):** the Savage Model 24 fires one barrel an attack, so its 10 entries lose the box. The other
  22 double-barrel entries ask once for the −4, the double damage and the second shot, and fewer than 2 shots loaded
  refuses the attack.
- Notes and counters: class notes 11 → 9 (Red Herrings and Secret Weapon gone), feat notes 14 → 13 (Containment
  Basics), upgrade notes 56 → 55 (tactical glasses); no counters changed. New effect keys: `attackAs`, `drOnly`,
  `extraShots`; a new derived target, `dodge`.
- Judgement calls:
  - The page's multiplier rule applies to any value; only damage was changed, since nothing else here stacks two.
  - Fired, the stun gun is a firearm for everything an attack's kind decides (DR, critical misses, the range).
  - A chase's parting Crisis after the chase ends (`module/actions/chase-checks.js`) carries no conflict, so it takes no
    Room bonus.
- Left to the GC: the space suit's faceplate, which works as tactical glasses (a note); whether a dust storm or
  tornado suits the place; the Thief's other conditions (who gained the prize, and how).
- The smoke batch (`tests/foundry/m137-fixes.smoke.js`) passes 12/12. The touched batches (m65-hit-triggers,
  m69-styles, m125-events, m123-endings, conflict, m63-conflicts, check-fields, packs, weapon-qualities, gadgets,
  m122-mechanisms, npc, feats, m119-weapons, m81-weapon-quirks, combat, mission-tools, wealth, m57-combat, field-gear)
  pass but for m69's Turning Punch test, which fails on main with core's `Canvas.ping` error, and npc's feral NPC test,
  which passed alone. The sample NPCs' feat copies were refreshed (`npm run parse -- --only npcs`) and the gear
  re-parsed (`npm run parse -- --only gear`). `npm run premades` changed no premade but the order of its items, which
  differs from run to run. No markup or CSS changed, so the layout batch wasn't run.

### M138: Feats and class abilities (built; smoke-tested in Foundry)
The second milestone from the late November audit: feats and class abilities that were notes, counters or missing a
limit. Pure rules are in `module/rules/agent.js` (`repeatedFeats`, `steppedSize`), `check-time.js` (`halfCheckTime`,
`assistanceRules`' holder), `chance.js` (`forceFailDue`, the `forceFail` change), `feat-rules.js` (the `drop` trigger and
the `checkTimeHalf`, `sizeSteps` and `augmentedItem` effects), `group-checks.js` (`mayRoll`'s `roller`), `team-marks.js`
(`bonusDiceRefusal`'s `lateInRound`), `contacts.js` (`consultantFee`, the `consultantPaid` change), `npc.js` (lent
training) and `origin-options.js` (the `naturalAttack` pick). The Foundry side is in `module/actions/chance.js`,
`class-dice.js`, `check-assist.js`, `contacts.js`, `workbench.js`, `stance-moves.js`, `hit-triggers.js`,
`readiness.js`, the new `test-subject.js`, `module/chat/check-card.js` and `group-card.js`, and the builder's feat step.
- **Repeated feats (p173, p178, p193, p199–203, #1):** the page lists the same 15 repeatable feats the pack marks.
  Toughness may be held 3 times and Trouble Magnet 2 (`maxTimes`). Extra Gear, Favored Gear, Signature Gear, Weapon
  Focus, False Start, Mark of a Professional and the three Skill Mastery feats need a different option or pick on each
  copy (`repeatsDiffer`). A copy past that is idle, marked on the sheet and warned; a non-repeatable feat held twice is
  the same. The builder's row offers Take again until the cap. Tool Shed's uses already counted per copy.
- **Fire-Team Mastery (p176, #2):** a Medicine/Stabilize check as a free action once a round, a box asked at 2 to 1.
  Carrying the injured out stays a note.
- **Tac-Squad Basics (p177, #3):** an Intimidate/Coercion check as a half action, sharing the round's one use with the
  free Threaten.
- **Lucky Break (p192, #4):** a button on a skill card aimed at its holder that succeeded by 1 or less, as on an attack
  card. It shares the scene's use.
- **Glint of Madness (p205, #5):** the free Threaten is a reaction on the attack card once its damage drops the
  opponent, at another opponent the player targets. It was a box on every Threaten.
- **Lead (p42, #6):** the roller mode picks among the newest open team check's participants, who alone may roll it.
  Sharing reaches NPC allies on the holder's side, and their skills count the focus.
- **Errors in sight (p64, #7):** with walls read for sight, a player's agent can't activate an opponent's error through a
  wall; the button doesn't show and the GC's query refuses. The attack card's critical miss goes through the same check.
  Red Herrings and a saboteur still work from anywhere.
- **Assembly (p77–78, #8):** building moves the clock by its minutes (Edison's half), and stripping by the Request DC's.
  In a fight the minutes are only posted.
- **Seize the Moment (p84, #9, checked):** it was usable at any point; now it's refused once anyone has acted this round.
- **Assistance (p42, #10, checked):** the stage III minimum of 1 round and the Dramatic Conflict bar were already right.
  In a started fight, a check that takes the Assistance box spends the Pointman's round and keeps them from assisting
  anyone else that round.
- **Connected (p34, #11):** the page is p34, not p33. The consultant's card shows what's owed ($100 an hour, rounded up to
  whole hours) and pays it from the ledger once, cut by a Streetwise/Haggle if both results are given.
- **Test Subject (p27, p448–451, #12):** hulking makes the agent a Size larger than typed, for attacks, Defense,
  carrying, Hide, grapples and the rest; augmented builds in 1 Caliber I item from its gear sheet (always proficient,
  readied free, never disarmed); natural attack picks a Table 7.12 row, and its action adds the Caliber II weapon, built
  in; alternate identity is a status two actions set and end (2 full rounds each), raising see-through checks' DC by 10.
- Notes and counters: feat notes 13 → 12 (Tac-Squad Basics' Coercion note became a rule; Fire-Team Mastery's note now
  holds only the carry-out half), specialty notes 4 → 0 (Test Subject's four), class notes stay 9; no counters
  changed. New effect
  keys `checkTimeHalf`, `sizeSteps`, `augmentedItem`; a new reaction trigger `drop`; a new action part `naturalWeapon`.
- Judgement calls:
  - Lucky Break needs a DC on the skill card; an opposed check's contest card isn't reached.
  - An alternate identity's 2 full rounds are charged as one round's action each way; the second is the table's.
  - Assistance in a fight charges the Pointman's whole round, as "no other non-free action" does.
  - A natural attack may be any Table 7.12 row; the GC's approval, as for every Test Subject quality, is the table's.
  - Lead's roller is the newest open team check's.
- Left to the GC: the GC's approval of Test Subject's qualities; carrying the injured out with Fire-Team Mastery; a
  natural attack's grapple-only rows' use.
- The smoke batch (`tests/foundry/m138-feats.smoke.js`) passes 12/12, and the layout batch's new Take again test passes;
  the `text-centring` audit puts Take again at −0.5px at 1×, 1.25× and 1.5×, as the Selected button beside it. The touched
  batches (feats, m68-luck, m110-grapple-chance, m112-origins, origins, m107-dice-gear, m93-workbench, builder, layout,
  m94-teamwork, m106-actions, m44-combatA, m65-hit-triggers, npc) pass but for m68's Photographic Memory and npc's feral
  NPC, which fail on main. `npm run premades` added the new fields to the premades' feats; `npm run parse -- --only npcs`
  refreshed the SWAT member's Tac-Squad Basics; `npm run cross-class -- --check` is current. Not smoke-tested: Glint's
  reaction on a real drop and the consultant's Pay button (their pure parts are unit-tested).

### M139: Subplots and Interests (built; smoke-tested in Foundry)
The third milestone from the late November audit: Subplot forms and limits the book prints and nothing played. Pure
rules are in `module/rules/subplots.js` (`DOOM_FORMS`, `DOOM_STAKES`, `doomComplexityMax`, `complexityDc`,
`doomContagionFits`, `bringsSurprise`, `doomContagionHolds`, `doomTimeUp`, `doomTimeLeft`, `failurePays`,
`completionRefusal`, `amnesiaOutcome`, `collectorsWithdraw`, `draftDiscredited`), `agent.js` (`interestsGivenUp`) and
`creation.js` (the `discredited` issue). The Foundry side is in the new `module/actions/impending-doom.js`,
`subplot-play.js`, `dossier.js`, `hazards.js`, `medicine.js`, `gear.js`, `contacts.js`, `companions.js`,
`interests.js`, the builder's Subplot step and Finish, the Subplot and contact models, the Subplot sheet and the
Dossier.
- **Impending Doom's forms (p57–58, #1):** the Subplot sheet picks an enemy force, a contagion or a time limit.
  - Only an enemy force gives surprise dice.
  - A contagion is offered only up to Complexity DC 50 + 3 × the Threat Level. It sits on the agent as its own record,
    in its secondary phase. Its Fortitude save comes at End Mission when the Subplot was active that mission, once,
    and never on the clock.
  - While the Subplot is open, nothing cures or treats it (Medicine, antidotes, vaccines; Q3: both). The attribute
    damage it deals stays through End Mission's heal and Surgery.
  - Completing the Subplot ends the contagion, and the damage heals as usual.
  - A time limit is set from now on the game clock, for a contagion too. When the clock passes it, the GC gets a card
    that takes the stake: 1 Lifestyle or Possessions point, 1 of the Faction organization's Ratings, the contact (who
    dies), the agent's life, or something the GC plays out.
  - A contact at stake is out of play (a new `subplot` availability) until the Subplot ends, unless it was lost.
  - Marking the finale failed completes the Subplot instead, so its XP is paid, and posts the same stake card.
- **Debt's collectors (p57, #2):** the GC picks the weapon each carries, from the weapons pack up to the mission's
  Caliber, or none. When the agent takes a wound or a critical injury or falls unconscious, the GC gets a "collectors
  withdraw" card whose button removes their tokens.
- **Amnesia's hidden Subplot (p56, #3):** the GC picks the second Subplot on the Amnesia's sheet.
  - Until the Amnesia is won, the second is left off the player's Dossier and takes no slot (Q4). It can't be
    activated or completed, and has no Dossier button.
  - The GC sees it tagged Hidden. Winning the Amnesia reveals it. Losing it posts the GC a card: Drop deletes the
    second Subplot; Keep leaves it hidden until the GC reveals it from its tag.
- **Giving up an Interest (p55, #4):** the Back's new "Interests given up" line has a Give up button. It removes the
  Interest and counts the slot as lost, which comes off the allowance for good. The builder only removes one.
- **Discredited in the builder (p57, #5):** the Subplot step's Discredited row asks the Reputation or Net Worth lost,
  at least the book's least. Finish charges it from the starting standing, which winning back completes.
- Notes and counters: none changed. New Subplot fields `doom`, `hides` and `hidden`; agent field `interestsGivenUp`;
  contact availability `subplot`; End Mission step `doom` (55, before the heal).
- Judgement calls:
  - The doom's contagion save comes at End Mission, the payout marking the mission it was active in, since either may
    come first.
  - The Wealth stake is a Lifestyle or Possessions point, the GC's choice.
  - A finale lost frees nothing until its stake is taken; a contact at stake stays out of play until then.
  - A Discredited fall entered under the least is taken as the least (the field clamps); a Net Worth fall off the
    $50,000 steps blocks the build.
  - A Subplot kept for later after a lost Amnesia stays hidden for the GC to introduce.
- Left to the GC: the doom's scenes and when it ends; whether a lost contagion finale kills (the "life" stake); when the
  collectors arrive.
- The smoke batch (`tests/foundry/m139-subplots.smoke.js`) passes 7/7, and the layout batch's new M139 test (the Interests
  given up line, the Hidden tags, the builder's Discredited row) passes. The `text-centring` audit puts Give up at
  −0.5px and the Hidden tags at −1.0px at 1×, 1.25× and 1.5×. The touched batches (m47-subplots, layout, classic-sheet,
  builder, builder-review, agent, medicine, m95-sick-bay, environment, m115-environment, covert-gear, m118-inventions,
  m74-strikes, items-vehicles, gear, gc, m87-friends, gm-toolkit, documents) pass, 237 of 237. No pack, class or feat
  changed, so `premades`, `cross-class` and `overlap` weren't run.

### M140: What things cost (built; smoke-tested in Foundry)
The fourth milestone from the late November audit: money the cards printed and the ledger never paid. Pure rules are in
`module/rules/check-fields.js` (`investmentCharge`), `repair.js` (`modifyCharge`), `cash.js` (`restrictedPenalty`,
`restrictedLotPenalty`), `battery.js` (`pluggedRecharging`, `plugIn`, `unplug`, the plugged branch of `restedPower`) and
`vehicle-upgrades.js` (`vehicleUpgradeTerms`, `workedTime`, `sizesOverLarge`, `printedDollars`, `refuelCost`,
`fuelLoadsIn`, `upgradeMisfit`'s "factory"). The Foundry side is in `module/actions/check.js`, `check-fields.js`,
`repair.js`, `dc-tables.js`, `check-dcs.js`, `cash.js`, `social.js`, `battery.js` and `vehicles.js`. An NPC roller,
whose money isn't tracked, sees the cost line only.
- **Project Investment (p103–104, p124, p129, p142–143, p159, #1):** Optimize (Low), Repair and Installation (Medium)
  pay Table 2.8's money at the item's Complexity from an agent's cash on hand once the roll is sure, and are refused
  before anything is spent without it. Optimize read its money at its own DC (15 + Power Rating × 5) before; the page
  says the item's Complexity sets it. The card says what was paid.
- **Modify (p129, p142, #2):** an error pays half the upgrade's cost, rounded up, from cash on hand (paid or owed, as
  Installation says it). A critical failure the GC spent dice on now asks the GC: the materials destroyed, or the item
  faulty. Before, any dice made it faulty, so the materials branch never ran. Lost materials bar the upgrade from Modify
  until its In Play section's Pay (or, with no price, Materials replaced) or the GC's Waive. An upgrade that came as a
  gear pick has no price: nothing is charged and the card says the GC may (Q5).
- **Canvass Area (p138, #3):** the table's money must be on hand to roll, and the GC's Apply pays it, as Black Market's
  does. The brief's check figure ($300) was off: the page's example counts each extra spend as the base after the risk
  (its $1,000 base becomes $2,000), which the reading already did, so narrow, extreme risk and 1 extra spend is $400 at
  DC 35. The example's $1,000 base itself disagrees with the table ($100 × 2 = $200); the table is followed.
- **Restricted sales (p167, #4):** a seller of Restricted items first wins the targeted buyer's trust: the Haggle dialog's
  "Restricted items sold (highest Caliber)" select, or a sold item that's restricted, offers a team Impress (Cha) check
  at −5 a Caliber (−5 at least), which the GC opposes with the buyer's Resolve/Resist Impress from the card. A success
  lets the team haggle with that buyer this mission; a failure bars the roller (the social record's `restrictedSale`).
- **Recharging (p226, p229, #5):** Recharge asks how an agent pays: Common Items (this mission's first), 1/100 of the
  street value from cash on hand, or the GC's waiver (with no street value, the GC's lower gear pick or waiver). A dose
  supply refills as before. The 12 †-marked gear rows (laptops, tactical radios and headsets, receivers, transceivers)
  have a `rechargePlugged` effect and a Plug In button: plugged in, the item is off and full after 1/4 of its battery
  life, rounded up to the hour (a radio's 2 of 8 hours), free.
- **Refuelling (p247, #6):** a full load costs $10, $250 or $25 an hour of range for a ground, air or water vehicle,
  a range in days or years counted in hours. The fuel upgrade holds 2 loads (`fuelLoads`), which Refuel spends first;
  then the driver's or the user's agent's cash, or the GC's waiver. The GC refuelling with no agent to pay is free.
- **Vehicle upgrade terms (p247, #7):** percentages are of the vehicle's base street value, rounded up; "/×N" multiplies
  the value and the time once a Size over Large; per 5-ft. square counts the footprint; per tire stays a price each. The
  Modify card and an installed upgrade's In Play section show the worked figures. A factory upgrade in an agent's vehicle
  that came as a Possession, Lifestyle or kept vehicle is warned on the sheet and the Modify card.
- Notes and counters: upgrade notes 55 → 54 (the fuel upgrade's, now its `fuelLoads` effect); no counters changed. New
  effect keys `rechargePlugged` and `fuelLoads`; new fields `power.plugged`, and an upgrade's `materialsLost` and
  `loadsUsed`; the social record's `trusted`.
- Judgement calls:
  - Sizes over Large count in Table 5.13's order (Huge, Gargantuan, Colossal), as p296's Rugged and p299's weapon spots
    do, so $5,000/×2 in a Gargantuan vehicle is $20,000 by the rule (Q6). The vehicle chapter's hazard table puts
    Colossal before Gargantuan, which would make the example's $40,000 right; the rest of the chapter doesn't.
  - "Rounded up" for a plugged-in recharge is to the hour, the unit the Battery column prints.
  - A team check is one success: a success trusts the buyer for every player agent, a failure bars only its roller.
  - The trust check needs a targeted buyer, whose Resolve/Resist Impress opposes it; without one the Haggle is refused.
  - A vehicle with no pick source, and a vehicle actor, aren't judged for factory upgrades.
  - Repair and Installation of a Large or bigger item take the Size field's multiplier, as building does.
- Left to the GC: what a gear pick upgrade's lost materials cost; whether a power source is ready; a recharge paid with a
  gear pick; the trust check's other team members, who roll their own.
- Also fixed: M138's Assistance check (`helpingNow`, `module/actions/check-assist.js`) threw outside a combat, since
  `undefined === undefined` let it read `helping` off a null flag; m63-time's Pointman test failed on it.
- Existing tests now fund their agents (`FUNDED`, Spending Cash 10, in `tests/foundry/helpers.js`) where they roll
  Repair, Optimize or a priced Canvass Area, and the repair batch's Modify critical failure answers the GC's choice.
- The smoke batch (`tests/foundry/m140-costs.smoke.js`) passes 10/10. The touched batches (repair, environment,
  m84-workshop, m103-check-costs, check-tags, m116-lingering, tables, m63-time, wealth, vehicles, vehicle-upgrades,
  m121-vehicles, m120-gear-picks, social, m137-fixes, m118-inventions, packs, gadgets, check-dcs and m138-feats)
  pass, 202 of 202, m63-time on a rerun after the fix above. No markup or CSS changed, so the layout
  batch wasn't run. `npm run overlap` finds none of the new text. `npm run pack` wasn't run: Foundry was open.

### M141: Skill-check side rules (built; smoke-tested in Foundry)
The fifth milestone from the late November audit: what a skill check does around its result. Pure rules are in
`module/rules/falsify.js` (`authenticateResult`, `watchAfter`'s `dueAt`, `recheckDue`), `repair.js` (`optimizedSaveDue`,
`tamperTell`), `athletics.js` (`canRunJump`, `swimFeet`, `towLimit`, `liftOnClimb`, `skydiveSpotting`), `dc-tables.js`
(Table 2.12's `spotDc` and `open`), `check-fields.js` (`trySeconds`, `retryReadyAt`, `retryWait`), `check-tags.js`
(an effect's `reach`, `movedPast`), `detection.js` (`STASH_STEPS`, `stashFits`, `stashSizes`), `skills.js`
(`professionPoseInPlay`) and `initiative.js` (`actionBudget`'s `surpriseActions`). The Foundry side is in
`module/actions/falsify.js`, `repair.js`, `check-item.js`, `codes.js`, `body-checks.js`, `check.js`, `check-fields.js`,
`check-tags.js`, `detection.js`, `check-side-rules.js`, `combat-actions.js` (one line, M142's file) and
`module/apps/FluidInitiativeApp.js`.
- **Authenticate (p112, #1):** against something genuine the check reads Table 2.15's DC and its GC Apply tells the
  examiner the verdict they believe: genuine or fake on a success, nothing on a failure, the opposite of the truth on an
  error or critical failure. The GC's card gives the truth and the questions about the maker (1 on a threat, 1 more per
  die on a critical success, 5 at most). Against a forgery the see-through Apply does the same. A player's check, which
  can't be told whether a forgery is in play, lets the GC name one on Apply.
- **An optimized item's save (p122, p129, p142, #2):** a check or attack card made with an item optimized this scene
  makes its Damage save once, on the active GC's client, until a save passes with the no-more-saves benefit. The item is
  the attack's weapon, the check's kit or its Made with item, which now offers an item optimized this scene; a code's
  Mathematics checks carry its computer, and cracking a code with one saves once. A hacking side's round check carries
  the side's computer, so an optimized one saves after each (Alex's follow-up). The sheet button stays.
- **Sabotage and Disable tells (p128–130, p141–143, #3):** a Sabotage error leaves a tell on the item, and the next user
  who isn't the saboteur is whispered that it was tampered with. A Sabotage or Disable critical failure whispers the
  roller that it worked. The page gives a Disable error no tell (it only spares the item's save), so it has none; the
  plan named both.
- **Running jumps (Table 2.11, p109, #4):** a running jump or running high jump picked from the table is refused with a
  heavy load or worse, or in full armor, and the card notes the 20-ft. run up. Height caps stay text (Q7).
- **Swim, towing and lifting (p116, p119–120, #5):** a Swim card gives ¼ the Speed (½ on a critical success) and the tow:
  up to 2 people within twice the heaviest load at ⅛ the Speed. A Climb card gives the lift: twice the heaviest load,
  ¼ the Speed a round, ½ if the one lifted helps.
- **Spotting a skydiver (Table 2.12, p111, #6):** each dive row has its spotting DC (20, 30, 35, 40, 50) and open time
  (3d4 minutes, 3d4, 2d4 or 1d4 rounds, or to the round's end; the plan left out the last). The Skydiving card's GC
  button rolls the open time and a Notice or Search check for each observer the GC ticks.
- **Retry timing (p104, #7):** every skill card keeps the world time. A retry of the same check and target before the
  failed try's time has passed is refused for a player and asked of the GC, and the dialog's retry hint says how long is
  left. Combat-action times (free, half, full), times that vary, a Retry entry that sets its own terms and a Complex
  Task's Challenges aren't waited out. A try False Start stopped (p202) waits only to Table 3.1's restart point.
- **Stealth's 30 ft. (p122, p163, #8):** a Stealth or Hide card keeps its token's place, and a threat's +5 cap and −1
  error range end once the character is more than 30 ft. from it. With no token then or now, the player is asked.
- **Stash Sizes (p161–162, #9):** a stash on a person lists only items at least 1 Size smaller than that person, and a
  Conceal Action an optional item at least 2 smaller than the roller; a bigger one is refused.
- **Profession in a disguise (p148, #10):** M58 had already built the stand-in (the roll dialog's Profession box). M141
  holds it to the page: always on the Disguise check, on Deception only in a disguise or cover identity, and on Notice,
  Search and Detect Lie only against someone in one (or from a disguise's card). The card's reason names it.
- **A façade's next look (p132, #11):** an observer who buys a disguise is due again after 1, 2, 4… hours on the clock,
  a forgery after as many days. The GC is whispered a prompt with the "Someone checks it" button set to that observer.
- **An Ambush critical success (p170, #12):** the ambushers' budget in the surprise round is 2 free or half actions, and
  the Fluid window tags the count.
- **Concentration (p149, Table 2.37, #13; Alex's answer to Q8):** "several DC and error range modifiers may apply", so
  they add up: the worst row of each condition family (shaken I–IV is one condition at one level; exhausted supersedes
  fatigued; bleeding and drunk are rows of their own), and one row of each kind of situation (motion or weather,
  shouting, a blast or fire). Before, only the worst condition counted and no situation was ever passed. The
  Concentration prompt has a GC Distractions button for the three; until it's used, the Motion/Weather row is read from
  the scene's weather (moderate rain mild, heavy rain moderate, a storm extreme, a hurricane or tornado violent).
- Notes and counters: none changed. New flags: an item's `tamperTell`, the GC prompt's `facadeRecheck`; new card fields
  `rolledAt` (every skill check), `scoredAt` (Stealth, Hide) and `powerItems`; a code card's `computer`; a façade
  watch's `dueAt` and `prompted`.
- Judgement calls:
  - "Heavy armor" for a running jump is full armor, the heaviest of p286's classes, which name no "heavy" one.
  - Towing moves ⅛ the Speed whatever the tier, the one figure the page gives.
  - A disguise is due again only on the clock; the time "in its presence" is the GC's, so it's a prompt, not a roll.
  - An optimized item saves once per card. Uses that aren't a check by its owner (a defense system deployed, an
    investigator's check against a cover's Power Rating, a core command) don't call for it.
  - A retry's wait counts minute times and longer; a round-long check is the fight's to pace.
- Left to the GC: whether the profession posed as matches a focus; the Motion/Weather row for motion (a cockpit's
  Maneuver) and for weather Table 2.37 doesn't name; what the maker questions are answered with; who of the observers saw the diver.
- Existing tests changed: medicine's Therapy retry now advances the clock 4 hours first, m84's False Start retry 10
  minutes, m103's two endorsements untick the retry box (each is a task of its own), and m58's Profession pose test
  uses Falsify/Disguise (Deception now needs a disguise worn).
- The smoke batch (`tests/foundry/m141-checks.smoke.js`) passed 12/12 before the follow-ups, and the layout batch's new test (the Fluid
  window's surprise actions tag) passes. The `text-centring` audit puts the tag at −1px at 1×, 1.25× and 1.5×.
  The touched batches (repair, falsify, body-outcomes, check-tags, m116-lingering, m78-hiding, m63-ambush,
  m117-fights-devices, combat, m44-against, social-checks, check-fields, environment, origins, m63-time,
  m103-check-costs, check-dcs, m70-outdoors, m58-skills, m84-workshop, medicine) pass; combat's fire test failed once
  on core's `Canvas.ping` long-press error and passed on the rerun, and m103's Remote test was fixed as above. No pack, class or feat changed, so `premades`, `cross-class`, `pack` and `overlap` weren't run.
- Unit tests 16950 → 17183 over the whole tree; 30 are M141's, the rest M142's and M143's, built alongside.
- Alex's follow-ups (Concentration, the hacking computer's save): m141-checks now passes 14/14, and body, m124-hacking,
  conflict, m63-conflicts, repair and core-commands pass, 60 of 60. The `text-centring` audit puts the prompt's new
  Distractions button at −1px at 1×, 1.25× and 1.5×, as Roll Concentration beside it.

### M142: Combat, injuries and conditions (built; smoke-tested in Foundry)
The sixth milestone from the late November audit: injuries, rest, combat actions and conditions the book plays and the
system only printed or left to the GC. Pure rules are in `module/rules/healing.js` (`healInjuries`, `downtimeIncrements`,
`REST_RECOVERY`, `restRecovery`, `recoveryLocks`), `maneuvers.js` (`tauntProblem`, `TAUNTER_DROPS`), `combat.js`
(`canSplit`, `coverStruck`, `unawareChoice`), `condition-play.js` (`rageMissed`, `fixationMissed`, `invisibleRevealed`),
`movement.js` (`surfaceRoll`'s checks, `surfaceCost`'s ladders and stairs), `areas.js` (`aboveFire`, `acidItemCount`)
and `conditions.js` (the `taunted` status). The Foundry side is in the new
`module/actions/recovery.js`, `rest.js`, `mission.js`, `medicine.js` (`cureInjuries`), `needs.js`, `environment.js`,
`condition-play.js`, `combat-actions.js`, `maneuvers.js`, `exertion.js`, `hazards.js`, the attack's `roll.js`,
`defense.js`, `situation.js` and `damage-roll.js`, the damage card and the combat's `_onEndTurn`.
- **Critical injuries heal (Table 5.5, p334, #1):** New Mission heals every agent's and special NPC's injuries 1
  increment (a new `injuries` start step), and a rest of a month or more 1 for each full month (the Rest dialog gained
  Months). One at 0 is cured as Surgery cures it, so its condition, limb or −2 goes with it (Q9); one GC card names what
  healed and what's left.
- **What rest ends (p343–344, #2):** fatigued after 8 hours resting, exhausted after an hour asleep (cleared outright,
  Q10), drunk after 4 hours asleep, unconscious after 2d4 hours (rolled once for a knockout with no time of its own, and
  kept on its effect). Fatigue that 0 vitality, lost wounds, going without food, water or sleep, or the cold or heat
  still gives stays, and so does a knockout at 0 wounds or sleep deprivation's. Each lifted condition has a line.
- **Taunt (p363, #3):** a won Taunt leaves the loser `taunted`, naming the taunter. An attack or maneuver at anyone
  else is refused to a player and warned to the GC, who may go on (as for one who physically can't); another kind of
  action is warned of. The first attack at the taunter, the taunter dropping, or the combat's end ends it.
- **Split checks (p325–326, #4):** a typed full-action skill check made on the roller's own count with 1 half action
  left asks to start now; yes spends the half and the next count's first half ahead, and the note's Finish button rolls
  it on that count. Never an attack (checks only), a check taken 10 or 20, a surprise round's, or a task's.
- **Compulsions (p343–344, #5):** as an enraged or frenzied character's count ends without an attack or a Run, or a
  fixated one's without a move that the map shows ended nearer the source, the GC gets a note.
- **Invisibility lost (p344, #6):** an invisible character moving more than 5 ft. through moderate or heavier rain or
  snowfall (or a storm holding them) or deep snow loses the condition, in a fight or not: the invisible status comes
  off, and they stay visible until something makes them invisible again. Being hidden is its own condition and stays.
  (First built as a round-long reveal, as the plan had it; Alex asked for the page's "this condition is lost".) The
  system's token class skips the invisible filter on a token with no mesh: core put one on the move's preview tokens,
  and data preparation failed.
- **Surfaces (Table 5.3, p327, #7):** ice's and knee-deep water's Balance check and a high step's Climb check open
  from the surface note's button, at their own tables' DCs and with their own outcomes. A ladder or stairs counts in the
  5/10 rule's tally, so every other square of it costs 10 ft.
- **Unaware targets (p344, #8):** hidden from a target within Reach, the attack dialog offers "Unaware of any enemy",
  ticked when no started combat holds the target; ticked, the target is vulnerable to that attack. Sneak attack dice
  already joined, since hiding within Melee Range flanks.
- **Fire and height (p339, #9):** a token 10 ft. or more above a fire's Region is neither burned nor set alight by it.
- **Stacked cover (p347, #10):** a hit on cover that's both personal and scenery, as the map read it, rolls the page's
  1d6 (1–2 personal, 3–4 scenery, 5–6 both); both runs the scenery's saves, then the personal cover's on what got
  through.
- **Acid on items (p335, #11, checked first: items saved once, by hand, through Items' saves):** a damage card from an
  acid threat or critical offers "Acid on items (1–3 dice)": the attacker ticks up to 3 of the target's carried items
  and spends a die each. They save at the start of every round it lingers, until it's washed off, and not as it lands,
  since the page names no save then. It's a card button, not a critical choice, since the dice are the attacker's own
  spend on a threat.
- Notes and counters: none changed (no pack was touched). New status `taunted`; effect flag `wakeAfter`; card flags `splitCheck` and `surfaceChecks`; damage card `acidThreat` and `acidItems`; cover
  `parts`; New Mission step `injuries` (35); rest parts get `resting`.
- Judgement calls:
  - "On the team" for New Mission is every agent and special NPC in the world, alive and not a construct.
  - "Slept" in the Rest dialog means asleep the whole rest (its words now say so), as the shots' and needs' parts read
    it; an unconscious character's whole rest counts toward the knockout.
  - Exhausted cleared while its cause still fatigues leaves them fatigued.
  - A split check charges its first half and the next count's first; checks charge no other action time.
  - A dust storm doesn't disturb an invisible character's passing; the map has no leaves surface.
  - Stacked cover rolls only when the dialog's cover is the map's; cover typed by hand stays one layer.
- Left to the GC: whether a taunted character physically can't attack the taunter; which way a Run went; the leaves
  that disturb an invisible character; whether a target knows an enemy is present (the tick); cover typed by hand.
- Unit tests: 16,950 before (one leak-guard timeout under load, passing alone), 27 added for M142. The full run now
  stands at 17,110, all passing (with M141's and M143's tests beside these).
- The smoke batch (`tests/foundry/m142-combat.smoke.js`) passes 12/12, and the layout batch, with its new M142 test
  (the unaware tick, the split and surface notes' buttons, the acid card), passes. The `text-centring` audit puts the new
  card buttons at −1.0px and the tick at −0.7px at 1×, 1.25× and 1.5×. The touched batches (m64-maneuvers,
  m46-conditions, map-reading, m114-bodies, combat, areas, medicine, environment, m89-cover, m115-environment,
  m116-lingering, m44-combatA, m44-combatB, m57-combat, m78-hiding, m83-close-combat, explosives, weapon-qualities)
  pass, but for combat's fire test (core's `Canvas.ping` long-press error) and m114's Bull Rush, which pass alone, and
  medicine's Therapy retry, stopped by M141's new "Retry too soon" dialog.
  The rest (core-commands, gc, gear, m51, social, resource-picks, mission-tools, m47-subplots, combat-rules, m63-time,
  m62-stances, m90-holds) pass, but for m63-time's two Networking tests and m90's lost Clobber (the known `Canvas.ping`)
  in the group run, which pass alone. `npm run pack` and `overlap` weren't run: no pack or description changed.

### M143: Conflicts and organizations (built; smoke-tested in Foundry)
The seventh milestone from the late November audit: conflict and organization rules the tracker and the organization
code printed or left to the GC. Pure rules are in `module/rules/conflict-scenes.js` (`raidEnding`, `raidPending`),
`conflicts.js` (`favorTimed`, `favorSeconds`, `favorTimeThisRound`, `demandFavor`'s minutes, `PROMPT_CHECKS`,
`promptCheck`, `INVOLVEMENT`, `involvement`, `actInfraction`), `conflict-view.js` (`facts.raid`, `involvementFacts`),
`intel.js` (`PUBLIC_LEVELS`, `publicKinds`, `factIsPublic`, `hiddenFacts` and `knowledgeOf` over them), the new
`site-requests.js` (`siteServes`, `siteCategories`, `weaponRequestKind`) and `organizations.js` (`GROWTH_DAYS`,
`growthDue`, `growableRatings`). The Foundry side is in `module/actions/conflict/actions-advantages.js`,
`actions-next.js`, `actions-endings.js`, `rolls.js`, `module/actions/intel.js`, `gear.js`, `pick-items.js`,
`organization.js`, the organization model, the Dramatic Conflicts and Intel windows, and `templates/apps/intel.hbs` and
`conflict/checks.hbs`.
- **A Raid (p380, #1):** after the Prey's dice are given, the infiltration waits on the Predator's escape: the GC's
  Escaped ends it with nobody winning, no cover blown and no bar; Caught gives the Prey the win (Q11). Next round is
  refused until then.
- **A favor's time (p390, #2):** a favor won with one of the five Strategies Table 6.17 marks ** (Show of Good Faith,
  Hard Sell, We Had Some Good Times, It's Not You It's Me, Tell Me More) asks its minutes when it's called in, adds
  them to that round's length, and says so on the card. The table's marks and the cards' agree.
- **A Profile's check (p387, #3):** Investigation/Canvass Area or Search/Perception, a button each, as a brainwashing
  Crisis offers its saves.
- **Public Image (p394, #4):** each facet On Record, Prominent or Renowned is known to anyone with an interest: the
  goals, the Sites and where they are, and who the leaders and members are (Q12, Alex's answer): each is known as a
  learned one would be, by profile, stat block and code name as their kind has them, since code names and proxies are
  what secret leaders use (p395). A public stat block's entry shows it; the NPC's sheet opens only to those who learned
  it. Secretive and Mysterious facets stay hidden. They're never hidden facts (so no
  Advantage offers them, and public Sites count as found, leaving Transfer the HQ), and the Intel window lists them
  tagged Public record, with no Forget. A player sees an organization's public record only once they can see it or
  have learned something of it. Ratings and history stay hidden. The page says On Record; the more public levels are
  read as known too, as the plan has it.
- **Sites (p395–396, #5):** each Site serves only its own kind of Request. A Site of another category is no help, as
  before; a granted pick a Site helped brings only an item it serves, and the card names the Site. Close-range weapons
  are the melee and hurled tables, firearms those a handgun, rifle, shotgun or SMG proficiency fires (the SAW too),
  heavy weapons the rest; aircraft, watercraft and ground vehicles go by how they move. The page disagrees with itself
  on one row: Table 6.21 lists the Media Studio's invitations under Resources, but invitations are Security picks
  (Table 4.12, p233), so the Studio serves the Security invitations. The dialog still lists every operational Site,
  since the item is chosen after the roll; the plan's "only the Sites that serve the item" became "only items the Site
  serves".
- **Being there (p370, p373, p377, p382, p385, p389, #6):** the board says how much of each round each side must give:
  brainwashing's Predator half (its Prey all), a hack's sides half rounded down to combat rounds (1 at least), an
  infiltration's Predator all and its Prey half, an interrogation's and a seduction's sides half rounded up, a
  manhunt's sides 4 hours a day. A chase sets none. Nothing enforces it.
- **The Agency's growth (p397, #7):** an organization with a player's agent among its members starts counting game
  time (`grownAt`) the first time the clock moves; after three months the GC gets a card whose Raise a Rating raises the
  one picked by 1, and the count starts again. The book says the GC "should consider" it every three to six months, and
  the card says every 3–6 months, so the GC may wait.
- **Interrogation exposure (p383, p438, #8, checked: the gap was real):** an act of torture that qualifies flags the
  interrogator (the Predator's agent) for brutal force under the honor code; an act of violence flags harm only when the
  Prey's token is neutral, a bystander as the other hit flags judge it. The plan's p435 is the printed page; Table 7.7
  is on PDF p438.
- Notes and counters: none changed (no pack data). New stored fields: the organization's `grownAt`; a conflict's
  `raid` and `favorTime`, and a favor's `timed`; a pick card's `site`.
- Judgement calls:
  - Three months is 90 days of game time, the short end of three to six; the card is posted once each period, raised or
    not.
  - A half the page doesn't round (brainwashing, infiltration) is rounded up to the minute.
  - Gadget Mechanisms count at the Advanced Garage and the Advanced Lab both; the Housing is chosen once the Mechanism
    arrives.
  - Ammunition, which no compendium lists as a pick, counts at the Firing Range and the Military Depot.
- Left to the GC: how a Raid's escape is played out; the Housing a Garage's or Lab's Gadget goes in; whether an act was
  intended, and violence against a Prey who isn't a neutral token; whether to grow the Agency when asked.
- The smoke batch (`tests/foundry/m143-conflicts.smoke.js`) passes 9/9, and the layout batch's new M143 test (the
  Raid's buttons, a Profile's checks, the involvement facts, the Public record tags and the growth card) passes. The
  `text-centring` audit puts Escaped, Caught and the Profile's buttons at −0.5px, and the Public record tags and Raise a
  Rating at −1.0px (house style for tags and card buttons), at 1×, 1.25× and 1.5×. The touched batches (m123-endings, m50-conflicts, m63-conflicts, intel, m124-hacking, conflict, m61-intel, leftovers,
  gear, m71-requests, m106-actions, m44-wiring, m79-sure-success, mission-tools, m120-gear-picks, gc, m63-time, layout)
  pass, 173 of 173. The intel and leftovers batches' organizations now keep every facet secret, since an On Record one
  is no longer found out. After Alex's Q12 answer (public leaders and members known whole), m143-conflicts, intel,
  leftovers, m50-conflicts, m123-endings and layout pass, 68 of 68, and the Public record tag on a profile's summary
  measures −1.0px at 1×, 1.25× and 1.5×, as the others do. No pack, class or feat changed, so `premades`, `cross-class`, `overlap` and `pack` weren't run.

### M144: GC events and NPCs (built; smoke-tested in Foundry)
The eighth milestone from the late November audit: GC events that only posted their numbers, and NPC rules the sheet
held without playing. Pure rules are in `module/rules/events.js` (`NATURES_FURY`'s `weather`, `push`, `strike`,
`contagion` and `tornado`; `furyWeather`, `furyAsksFall`, `furyClock`, `furyClockDue`, `WIND`, `windAttack`,
`windSlows`, `windFireSave`, `pushedBy`, `TORNADO`, `quakeAdds`, `volcanicBomb`, `runawayHits`, `responsibilityUntil`,
`responsibilityLeaves`), `contagions.js` (`NATURE_CONTAGIONS`), `conditions.js` (the `quaking` status),
`npc-qualities.js` (`mountCapacity`, `mountHolds`, `errandLimit`, `errandFits`), `disposition.js` (`joinOffered`) and
`campaign-qualities.js` (`freeMovement`, `wireFuFalls`). The Foundry side is in `module/actions/events.js`, the new
`weather.js`, `disposition.js`, `falling.js`, `npc-play.js`, `scene.js` (End Scene), `hazards.js` (the fire's save),
the attack's `options.js` and `roll.js`, the agent and NPC models, the NPC sheet and `templates/dialogs/gc-event.hbs`,
`fall.hbs` and `actor/npc/combat.hbs`.
- **Nature's Fury (Table 7.3, p403–404, #1).**
  - *Part A, the weather:* a fog, rain or snow, storm or wind card has Set the weather. It writes the viewed scene's
    weather flags, which Table 5.14's senses and the vehicle hazards already read, asking rain or snow for rain. It
    replaces what an earlier card set there, and keeps when it ends and its halfway point. As the clock passes halfway
    the GC gets a note whose Halfway roll rolls the d10; at the end the flags clear. The wind costs hurled attacks −2
    to −8 and other ranged attacks −2 to −8 (a tornado bars hurled ones to players), Speed 5 to 15 ft. (a tornado
    leaves Speed 0), and a fire's spreading save −2 to −8.
  - *Part B:* an earthquake's Apply leaves the `quaking` status for its rolled rounds (−2 to −8 with attacks and
    Dex-based skill checks), and the minor to major quakes' save comes again as each round starts. A strong or severe
    wind's, a hurricane's, a blizzard's, a dust storm's and a flash flood's failed save blows the character so many
    feet with its lethal dice. Near and direct lightning have Lightning strike (4d10+20 electrical and fire to the
    target, sprawled on a direct strike). Each eruption has Volcanic bomb, which spends its dice. Poison gas is a
    contagion (`nature.volcanicGas`), and a flash freeze exposes to the cold. A tornado's failed save pulls the
    character in for 2d6 rounds of 1d10 lethal, then opens the Fall tool at 2d20+20 ft.
  - *The wind's direction (added after M144 was built, at Alex's request):* the scene keeps which way its wind blows
    (`weather.windTo`, one of eight compass points, north at the top of the map). Set the weather asks for it once a
    wind blows, the way it blows now first, or rolls it on a d8; the scene's config shows it, and it clears with the
    weather. From a moderate wind up, the first that slows anyone, every user sees an arrow over the map the way it
    blows, with the wind's level and, on hover, what it costs. A failed save's push names the way, and a sailing
    vehicle's heading (with, across or against, p297) follows the way its token travels: within 45° of the wind's way
    is with it, within 45° of straight into it against it.
  - The page disagrees with itself once: Table 7.3's moderate wind gives −4 with hearing checks, Table 5.14 −2; the
    scene's wind drives Table 5.14's row, so −2 stands. A hurricane and a blizzard, "per severe/strong wind", now carry
    that wind's save, sprawl and push, which the data lacked. "Cold contagion (see page 231)" matches neither page
    numbering; it's read as Table 4.70's cold.
- **Runaway Vehicle (Table 7.2, p402, #2):** the hazard form takes the vehicle's Size and speed (a Large one at 30 MPH
  by default). Ram the selected rolls 1d20 + the grade's NPC skill bonus against each selected character's Defense,
  up to the 1d4 rolled, as a ram (Q13). A hit posts Table 5.6's collision damage with its AP and takedown.
- **Joining a fight (Table 7.14, p459, #3):** as a fight starts, the GC gets one card listing the scene's NPCs who
  aren't in it, aren't villains, aren't out of action and can see or hear a combatant by the map reader, each with
  "Roll for …" once.
- **A Responsibility's scenes (p402, #4):** Bring them in makes the responsibility a friendly token, marks it, and logs
  the last scene it lingers (1 a die). End Scene says when it leaves. A hit on it flags each player's agent for allowing
  harm under the honor code (Table 7.7's `allowHarm`), once a scene, the card naming it.
- **Wire fu (p410, #5, likely: confirmed):** with the flight map reading on, a player or special character's move that
  ends above the ground with no flying Speed posts the GC a note whose Fall opens the Fall tool from that height. The
  half damage was already played.
- **Mounts (p450, #6):** an NPC's `rider` is a list (an old single id still loads). A mount carries 2 riders a Size
  smaller, 4 two smaller and so on; mixed Sizes share it. The sheet's Riders field is a multiple select, and a rider
  past capacity is dropped with a warning. The first rider's Charisma feeds Morale.
- **Trained animals' errands (p448, p452, #7, likely: confirmed):** carry and retrieve ask which item (the trainer's
  gear with a printed Size, or a Size) and refuse one bigger than the animal's Size less 2. Seek posts the tokens within
  its scent range.
- **Extended training (p449, p455, #8; Q14, Alex: build it):** each application is 1 weapon proficiency and 1 Drive
  focus together, so the stat-block reader ranks it at the larger of the two counts (`extendedTrainingRank`), not
  one a name. Re-parsed, two samples changed: the Special Forces Trooper's "(Hurled, Rotor-Wing Air Vehicles)" is
  rank 1 (was 2), its XP adjustment 0 → +1; the Terrorist's four names are rank 2 (was 4), its adjustment +8 → +10,
  the GC's limit. Both printed totals are still met; the new reading leaves them 1 and 10 XP above what their entries
  add up to, where the old count left 0 and 8.
- **Fleet's cap (p449, p458, #9; Q15, Alex: build it):** fleet adds 10 ft. an application up to +60 ft. (`max: 6`),
  and the 60-ft. cap on the resulting Speed is gone: the race horse's +50 ft. derives 80 ft. with no warning. Its pack
  entry didn't change (it was already rank 5).
- Notes and counters: none changed. The npcs pack changed only in the two samples above. New status `quaking`; new stored fields: an NPC's `rider` as
  a list; the scene flag `furyWeather`; the event log's `responsibilities`; card flags `furyHalfway`, `joinCombat`,
  `wireFuFall`, and the event card's `duration`, `runaway` and `snow`; actor flags `eventCast.role` and
  `responsibilityHurt`; the contagion `nature.volcanicGas`.
- Judgement calls:
  - A thrown melee or unarmed weapon counts as hurled for the wind.
  - An earthquake's status lasts its rolled rounds, which run down only in a fight.
  - A strike or bomb hits the targeted token, else the first selected.
  - A wire-fu prompt, not an automatic fall: whether the character stands on something stable is the GC's.
  - Riders of mixed Sizes share a mount's back in proportion.
- Left to the GC: where a push lands someone, the line naming the way a wind blows them; whether a wire-fu character is on stable footing; which smelled token
  holds a seek's target; a blizzard's hourly cold damage; rain putting out flames; a volcano's sight and hearing
  fractions; lightning's one-round sight and hearing.
- Unit tests: 17,111 before (with M141's in progress), 23 added for M144 (`tests/rules/m144-events.test.js`). The full
  run stands at 17,173, all passing.
- The smoke batch (`tests/foundry/m144-events.smoke.js`) passes 12/12, and the layout batch, with its new M144 test
  (the weather, strike, bomb and Ram buttons, the event dialog's vehicle fields, the halfway, wire fu and join notes,
  and a mount's Riders field), passes 28/28. The `text-centring` audit puts every new card button at −1.0px at 1×,
  1.25× and 1.5×, house style for card buttons. The touched batches (mission-tools, m125-events, gc, npc,
  npc-leftovers, m122-mechanisms, map-reading, check-dcs, areas, m64-maneuvers, body-outcomes, m57-combat, combat,
  environment, m75-senses, m100-scent, targeting, m46-conditions, m121-vehicles, m115-environment, medicine,
  covert-gear, m44-combatB) pass, 269 of 269. No pack, class, feat or description changed, so `premades`,
  `cross-class`, `overlap` and `pack` weren't run.

### M145: Gear in the packs (built; smoke-tested in Foundry)
The ninth milestone from the late November audit: gear whose rule was a note, or that left a part of itself to be added
by hand. Pure rules are in `module/rules/covert-gear.js` (`DART_POISON`, `DART_POISON_FLAG`, `DART_POISON_TEXT`,
`dartPoisonOptions`, `dartPoisonUpgrades`), `field-gear.js` (the `flashlight` kind, `FLASHLIGHT`, `flashlightHits`),
`conditions.js` (the `dazzled` status), `surveillance.js` (`tapSetUpSeconds`, `TEMPEST`, `tempestRefusal`, `LASER_MIC`,
`LISTEN_FLAG`, `laserMicFits`, `listeningHolds`), `map-reading.js` (`senseCheck`'s `hearingFeet`), `senses.js`
(`perceives`' `heardFrom`), `vehicle-qualities.js` (`GLIDE_MULTIPLIERS`, `glideMultiplier`, `glideDistance`) and
`gear.js` (`deriveLoadout`'s `alsoKit` and `poisonUpgrades`). The Foundry side is in `module/actions/gear-arrivals.js`,
`field-gear.js`, `surveillance.js`, `map-reading.js`, `senses.js`, `gadgets.js` (`empHardenedOn` exported), the gear and
agent models, `module/sheets/VehicleSheet.js`, `gear-columns.js` and `scripts/parse/gear.js`.
- **Team radios (Table 4.9 †, p229, #1; Q16).** The gear model gains `perTeam`, which the parser sets on the † rows
  but the laptops: both tactical radios, the encrypted one, the receiver and both transceivers (6 entries). A mission
  pick of one comes as many times over as the team has agents, as the per-team vehicles do; the gear sheet has the
  box.
- **First Aid Kit III (p216, #2).** Its note is now an `alsoKit` effect ({kit: "Surgery Kit", grade: 1}): the loadout
  counts it as both kits, so Surgery made with it takes no −4. A real Surgery Kit II still serves first.
- **The dart guns' poison (p257, p265, #3, likely: confirmed).** A dart's hit already carried a dose loaded from a
  Poison pick (M117). The Distinject's and the Dan-Inject's arrival now posts a note whose Choose the poison button
  offers the Caliber I Poison picks, and the Caliber II ones for the gun's upgrade. The choice arrives as the gun's
  (no pick of its own, and it goes back with the gun) with 12 doses and no antidotes, and a Caliber II one spends the
  gun's upgrade in the loadout.
- **Field glasses (Table 4.15, p236, p288, #4).** Their note is now `senseVisionPerWis` 100, held while they're in use.
  Gear had no readiness, so no `drawn` rule could hold on it, the parabolic microphone's Wis × 30 hearing included:
  the gear model gains `ready`, and the gear sheet gives such gear Use and Put away (a half action in a fight).
- **Electronic gear whose rule was a note (p214, p279–280, #5).**
  - *Flashlight:* Shine in their eyes spends a half action and rolls 1d20 + the ranged bonus against the targeted
    character's Defense; a hit leaves them `dazzled`, −1 with Vision-tagged checks, for 1 round.
  - *TEMPEST interceptor:* Tune in rolls Electronics (Int) at DC 30 with the Concentration and Gear tags, made with the
    interceptor, at one of the targeted character's computers within its 500 ft. and not EMP-hardened, and spends a
    minute on the clock.
  - *Cellular interceptor:* its 10 minutes to set up are a Set up button that moves the clock on; its tap does nothing
    until then.
  - *Laser microphone:* Aim asks the surface's thickness and Damage save (1 in. and +6 at most), picks the spot on the
    map, and the user's hearing is measured from there, for checks and for who they perceive, while their token stays
    put and, in a fight, they concentrate. Hearing had one origin; `senseCheck` and `perceives` now take a hearing
    distance of its own, so it was built, not skipped.
  - *Laser designator:* M146's.
- **Gliding and Wind Rider (p297, p195, #6, check first: confirmed).** The ratio isn't a column, but the unpowered
  quality's entry gives it by type, and type and quality are in the data, so it was built: an unpowered air vehicle
  glides 8×, a service aircraft 6× and a performance aircraft 4× the height it loses. Wind Rider's note is now a
  `glideMultiplier` effect of 2, and the vehicle sheet's unpowered reminder gives the vehicle's multiplier, and its
  driver's when Wind Rider raises it. It isn't on a card: no card moves a vehicle down through the air.
- Notes and counters: gear notes 46 → 41 (First Aid Kit III, field glasses, the flashlight's attack, the TEMPEST
  interceptor and the laser microphone; the cellular interceptor's note now says only that it catches a call as it's
  placed), feat notes 12 → 11 (Wind Rider). The vehicle upgrade "Fuel, 2 full loads" got its description into
  `packs/text/vehicle-upgrades.json`: a re-parse had been putting the generated sentence back. New stored fields: the
  gear model's `perTeam` and `ready`; item flags `dartPoison` and `tapSetUp`; actor flag `listeningPoint`; card flag
  `dartPoisonNote`. New status `dazzled`; new effects `alsoKit`, `tempestTap`, `laserListen`, `glideMultiplier`; the
  `flashlight` field gear kind; `tapLine` takes `setUpMinutes`.
- The page disagrees with the plan once: Table 4.15's ** calls the field glasses' Wis × 100 "a flat maximum distance,
  not an increment", while the glasses' entry says they raise the base visual range "as shown". The parabolic
  microphone's Wis × 30 carries the same ** and was built as a base increment, so the glasses follow it.
- Judgement calls:
  - The flashlight's −1 has no time on the page; it lasts 1 round.
  - The TEMPEST check has no table row, so the button spends its minute; the Concentration tag doesn't put on the
    `concentrating` status.
  - The laser microphone's surface is what the player enters; a fight's interruption of the concentration ends it, as
    the status goes.
  - Parachutes and hang gliders, unpowered personal air vehicles, glide 8× too.
- Left to the GC: which computer is tuned into with no one targeted; whether the surface a laser microphone is aimed at
  is as entered; the light a flashlight throws; how far a glider actually descends.
- `npm run premades` rebuilt all 14 premades: their gear gains the model's new fields, M140's `plugged` and
  `rechargePlugged` and M139's Interest and Doom fields, which no rebuild since had written. Noor Castellane's
  "Burned or targeted" warning (a Burned agent holding no mission gear) has nothing to do with M145's gear and wasn't
  checked against main; the rebuild was written with `--allow-warnings`. `npm run parse -- --only npcs` left the 83 NPCs unchanged. `npm run overlap` reports 42 texts
  before and after. `npm run pack` wasn't run: Foundry was open.
- Unit tests: 17,230 before, 24 added (`tests/rules/m145-gear.test.js`, and in the gear, covert-gear, parse, senses and
  wiring tests). The full run stands at 17,254, all passing.
- The smoke batch (`tests/foundry/m145-gear.smoke.js`) passes 9/9, and the layout batch, with its new M145 test (the
  dart note and the five new In play buttons), passes 30/30. The `text-centring` audit puts the dart note's button at
  −1.0px (house style for card buttons) and the gear sheet's buttons at −0.5px, at 1×, 1.25× and 1.5×. The touched
  batches (m52, covert-gear, field-gear, m120-gear-picks, m82-surveillance, medicine, body, gear, gear-rules, m53-gear,
  map-reading, m75-senses, m53-senses, m100-scent, m121-vehicles, m122-mechanisms, m140-costs, m71-requests,
  body-outcomes) pass, 166 of 166, after m82's tap test learned the interceptor's set-up.

### M146: Weapons, armor and vehicles in the packs (built; smoke-tested in Foundry)
The tenth milestone from the late November audit: weapons, armor, upgrades and vehicles from p266–323 whose rule was a
note. Pure rules are in `module/rules/ammo.js` (`HOT_LOAD_ERROR`, `loadError`, `ammoTubes`, `magazineSwitchTime`,
`cylinderRounds`, `loadCylinder`, `turnCylinder`, `CYLINDER_TURN`, `cylinderRuns`), `weapon-handling.js`
(`boomerangReturns`, `boomerangBack`, `caughtBoomerang`), the new `shields.js` (`SHIELD_BASH`, `SHIELD_BASH_FLAG`,
`isShield`, `bashingShield`, `shieldDrLost`), `security.js` (`COMPOSITE_SENSING`, `compositeOnly`,
`compositeAwareness`), `resource-picks.js` (`wantedWeaponChange`), `events.js` (`eventCost`'s `adjust`),
`vehicle-qualities.js` (`capitalScaleLoses`, `capitalScaleRound`, `ejectionDamage`, `FIRING_PORT_COVER`,
`aboardCoverStep`'s `port`), `vehicle-upgrades.js` (`partitionDrBetween`, `raceTireTurning`), `vehicles.js` (`inSnow`,
`vehicleHazards`' `snowTires`), `areas.js` (`HOT_CASING`, `hotCasing`, `casingHot`), `combat.js` (`CRUISE_MISSILE`,
`isCruiseMissile`, `cruiseRounds`, `isLaserGuided`, `LASER_DESIGNATOR`, `paintRefusal`, `nextAim`), `field-gear.js`
(the `laserDesignator` kind) and `conditions.js` (the `portGunner` status). The Foundry side is in
`module/actions/ammo.js`, `weapon-quirks.js`, `weapon-handling.js`, the new `shield-bash.js`, `security.js`, `events.js`,
`vehicles.js`, `vehicle-qualities.js`, `conflict/actions-check.js`, `area.js`, `hang-time.js`, `attack/roll.js`,
`attack/damage.js`, `attack/damage-roll.js`, `attack/defense.js`, `module/chat/damage-card.js`, the gear, agent and
vehicle models, the item and vehicle sheets, and the attack, event and new turn-cylinder dialogs.
- **Hot loads (p319, Table 4.81 p318, #1).** A weapon firing hot-loaded rounds has its error range raised by 1
  (`ammoProfile`'s `error`, added where `rollAttack` builds the error increase), with a line in the attack dialog. A
  cartridge the table doesn't list can't be hot-loaded (its *), so it gets neither the damage nor the +1.
- **Capital scale (p294, #2).** In a chase where both sides roll Maneuver checks, a capital-scale side against a vehicle
  without the quality loses the round whatever the totals: if it won or tied, the other side wins at the lowest grade
  (margin 0, 1 Advantage, as p34's loser who wins anyway). Two capital-scale vehicles, or one against a side on foot,
  roll as usual.
- **Shield bash (p287, #3; Q18).** A worn shield's In play part has Strike with it: the shield attacks as a blunt
  weapon (1d4 subdual, error 1–2, no threat, inaccurate −2) and is flagged `shieldBashed` with the fight, round and
  turn. Its DR is lost until the same turn of the next round; its Defense stays.
- **Ejection seats (p294, #4).** A crash card for a vehicle with EJS gives everyone aboard an Eject button beside the
  save: the save takes the seat's +6 (the plain button had rolled with no dialog, so the +6 never applied) and
  `postEjection` posts 2d6 subdual damage, or 3d6 lethal above 750 MPH.
- **Unlit fuel (p315, #5).** With the Tactical proficiency, the four flamethrowers ask whether the fuel is sprayed
  unlit: the damage becomes stress, and the card's Douse the square places a doused Region whose Ignite the fuel rolls
  the weapon's dice and starts that fire there.
- **Composite weapons (p303, Table 7.9 p440, #6, likely: confirmed).** The plan's "Now" was wrong: a metal detector
  couldn't tell who carries metal, and still trips for everyone else. A character whose every carried weapon is
  composite makes it roll its Power Rating × 2 against their Sleight of Hand/Stash Item (Person); the GC gets the
  result.
- **Hot casings (p306, p307, #7).** Smoke and white phosphorus grenades post a casing note beside the cloud or blast,
  whose GC button deals 1d6 fire to the targeted token while the casing is hot: the round it went off and 1 full round
  after. Smoke grenades make no area card, so the button is on the note.
- **Cruise missiles (p300, p226, #8).** The attack dialog asks the rounds in flight (default 1; the speed isn't
  printed), and the shot waits on a hang-time note. Its Shoot it down button lets anyone attack the missile at Defense
  20; Damage the missile makes its +7 save, less AP, and a failure brings it down: no Size is printed, so one failed
  save breaks it, and a broken item can't be used (p226).
- **The police partition (p298, #9).** The police kit's note is now `partitionDr: 9`. A damage card between two
  characters aboard the same vehicle gives the GC Through the partition (DR 9/—), applied as `closeDr` is.
- **Race and snow tires (p295, p298, p299, #10; Q19).** Race tires give Turning +1 on ground whose terrain costs no
  Maneuver penalty (the map has no roads) and −1 elsewhere, in vehicle Defense and a chase's Turning. Snow tires make
  `vehicleHazards` read the off-road column in snow: a snow surface, snowfall, a blizzard or snowstorm, or arctic
  shifting ground. The vehicle sheet's hazards line says which applies.
- **Laser designators (p279, p302, #11).** A laser-guided hang-time note's Aim or paint the target lets anyone with a
  carried, switched-on designator within 3,000 ft. of the target take the Aims (through the GC for another's note).
  One painter takes every Aim; another is refused. A shot fired unaimed may be painted in the round it was fired,
  for +1. The designator's battery is timed, so painting spends no use.
- **Personal tailoring (p286, p287, Table 4.14 p235, #12).** The `fittedWearer` effect: tailoring is fitted as it's
  installed and gives nothing to anyone else; it trims the armor's weight by 5% whoever wears it. The plate harness is
  fitted to the first agent who holds it (`ArmorModel.fittedTo`); worn by anyone else it protects not at all and the
  loadout warns `madeForOther`.
- **The tactical holster (p319, p163, #13).** A `holstered` rule: −4 against Sleight of Hand/Conceal Action aimed at
  the wearer while the weapon is stowed (the book's pickpocketing check).
- **Loading orders (p312, p316, #14).** The plan's launcher build would have refunded rounds to the wrong stockpile,
  so the order is kept. The twin-magazine shotguns hold two 6-round magazines (`secondShots`, `secondAmmo`,
  `secondMagazine`); Switch magazine is free with the proficiency and a half action without. The revolving launchers
  store `chambers`, the rounds in loaded order: Reload loads behind what's there, the next round sets damage and
  qualities, and Turn the cylinder brings a chosen kind round for a half action.
- **The boomerang (p307, #15).** A throw records the thrower's square (and, in a fight, the round). On a miss that
  isn't an error the card offers Catch, refused in a fight until the round has ended and if the thrower has moved.
  A hit or an error leaves it dropped.
- **Full auto adjustment (p319, p285, #16).** The Wanted event's dialog names a team weapon that brought it on: one
  with the upgrade (`wantedDiscount: 1`) makes the event a die cheaper, an Unmarked one a die dearer.
- **The day/night sight (p318, p319, #17).** An `operationSwitch` of 2 half actions: in night mode it's a night vision
  sight and its magnification holds only in no or faint light (p319's electronics shut down in twilight); in day mode
  it's a telescopic sight.
- **Firing ports (p297, #18; Q20).** Vehicle actors gain a Firing ports tick (pack vehicles never become actors, so the
  IFV pack entry is unchanged). A passenger who fires a weapon of their own through one is `portGunner` and has ¾
  cover until their next Initiative Count. **Skipped:** the tractor-trailer's parts. Vehicles on the map have no
  trailers; each pack trailer can already go on the map as its own vehicle, with its own Defense, save, cargo and no
  occupants, so Table 4.72's results are held to the part hit.
- **Not built:** #19 (API rounds' AP 3) waited on Q17 (built under M147). Plain magnified night-vision sights' magnification in twilight
  or brighter (p319) and the armor upgrades' Notice DC column were built in M198.
- Notes and counters: weapon notes 80 → 67, upgrade notes 54 → 41, armor notes 23 → 20, gear notes 41 → 40; the CMP
  quality's reminder is gone. New stored fields: the gear model's `secondShots`, `secondAmmo`, `secondMagazine`,
  `chambers`; `ArmorModel.fittedTo`; the vehicle model's `firingPorts`. New effects `twinMagazines`, `cylinder`,
  `returns`, `fittedWearer`, `wantedDiscount`, `partitionDr`, `snowTires`, `unlitSpray`, `hotCasing` and
  `operationSwitch`'s `halves`; rule flag `holstered`; weapon condition `trained`. New item flag `shieldBashed`; card
  flags `casing`, `doused` and `weaponHit.caught`; Region flag `doused`; hang-time note fields `missile`, `shotDown`,
  `guided.laser`, `guided.painter`, `guided.paintedFirst`; query `hangTime`; status `portGunner`. `npm run
  factory-upgrades` rewrote the Colt M4 SOPMOD's factory day/night sight.
- Judgement calls:
  - "Base damage" for unlit fuel is the weapon's damage roll; igniting rolls it again for the fire.
  - White phosphorus burns "while releasing", untimed, so its casing gets the smoke grenade's 1 round.
  - The attacker's own Aims at a laser-guided shot need no designator; a painter's first Aim adds the base +1 only.
  - The 2 half actions of the day/night sight are spent together.
  - The shield bash records nothing out of a fight, and is for agents (only they have a loadout).
  - Height and weight aren't on record, so a fitted piece is any other character's misfit; the GC can change Fitted to.
  - The full auto −1 stacks with a trigger's −1.
  - Ejection is offered on crashes, to everyone aboard (crew and passengers aren't told apart), and doesn't move the
    character out of the vehicle.
- Left to the GC: who sits behind the partition; what metal other than weapons a character carries; how far a
  boomerang flies; seat-by-seat crew; a rig's parts.
- `npm run overlap` reports 42 texts before and after. No premade or NPC holds a changed entry, so `premades` and
  `parse` weren't run. `npm run pack` wasn't run (it needs Foundry closed).
- Unit tests: 51 written (`tests/rules/m146-weapons.test.js`, `m146-vehicles.test.js`, `m146-areas.test.js`,
  `m146-armor.test.js`, and in the gear-kinds, m81 and packs tests). The full run went from 17,254 to 17,393, all
  passing.
- Smoke: the four batches (`tests/foundry/m146-weapons.smoke.js`, `m146-vehicles`, `m146-areas`, `m146-armor`) pass
  7/7, 5/5, 5/5 and 5/5, and the layout batch, with four new M146 tests (the Switch magazine, Turn the cylinder,
  eyepiece and Catch buttons; the Firing ports ticks, Eject and partition buttons; the hang-time, Douse, Ignite and
  Casing buttons and the Rounds in flight field; the shield's Strike, Fitted to and the Wanted event's weapon),
  passes. The `text-centring` audit puts every new card button at −1.0px and every sheet button at −0.5px, at 1×,
  1.25× and 1.5×. `npm run smoke:all` on the finished tree: 1,511 passed in groups; of 41 group failures, 39 passed
  alone (the `rolls` batch's check-card tests passed 17/17 in their own run, after its group's sandbox folder was
  found locked and re-run). The two left fail without M146: m68's Photographic Memory (known on main) and Noor
  Castellane's "Burned" premade warning (recorded under M145).

### M147: Class abilities left as counters (built; smoke-tested since, in full runs to 2026-11-29)
The last three action rules that only counted uses, which M126 left to the GC. On 2026-11-25 Alex said to build them
and to settle the audit's remaining open questions as close to the rules as written as possible. Pure rules are in
`module/rules/class-extras.js` and `module/rules/doppelganger.js`; the Foundry side is in `module/actions/class-extras.js`
and `module/actions/doppelganger.js`.
- **The Switcheroo (Transporter, p85).** The action rule's `switcheroo` posts a card saying the cargo was a decoy. The
  cargo is the one named with Protect the Package, or, for an item the table has no actor for, the one the player names.
  The card's Spot the decoy button (the GC's, or any other player's) rolls Analysis (Wis) at DC 15 for each controlled
  character, and is refused until a minute has passed on the game clock (`decoyWait`). The Transporter's Fetch the cargo
  moves the clock on an hour through the GC's client (`advanceClockFor`); in a started fight it only says so. The
  Transporter keeps a `switcheroo` flag {card, at, cargo, fetched}.
- **Crowd Control (Counter-Terrorist, p71).** The action rule's `crowdControl` takes the targeted NPCs. Each must be a
  standard NPC with the Non-Combatant quality (p450) who can see or hear the Counter-Terrorist (`perceivesToken`), and
  together, crowds counted by their members, no more than 10 × the Charisma score (`crowdTargets`). The player writes the
  one set of instructions. The GC's client keeps them on each NPC (`crowdControl` flag, a list), and as the next round
  starts a GC note names who follows them (`followsCrowdOrders`). Instructions another Counter-Terrorist gave the same
  NPCs in the same round (out of combat, within a round's seconds) put a cancel button on a GC note; if the two
  contradict, it marks both cancelled, the uses spent (`crowdClash`).
- **Doppelganger (Faceman, p37).** The action rule's `doppelganger` needs the Faceman in a 1,000 Faces persona whose
  source actor still exists. The GC's client makes a world actor copying that source (attributes, feats, skills,
  gear), owned as the Faceman is, flagged `doppelganger` {of, from, persona, mission}, and opens it for the player.
  - When the source's career level is higher than the Faceman's, the copy plays at the Faceman's class level
    (`portrayalLevel`). An agent's copy drops the feats a drain would forfeit and has its advancement and skill ranks cut
    to that level (`cappedAgentData`). A special NPC's Threat Level is lowered by the levels lost (`cappedThreatLevel`).
  - Built-in items (`fitted`, `naturalAttack`) and augmented qualities don't come along unless the Faceman holds the same
    (`copiedParts`). Neither does any Doppelganger rule. An animal can't be copied (another species).
  - The copy shares the Faceman's action dice and wears their harm. `playerAgents` and `activeAgents` skip copies. End
    Mission deletes every copy and its tokens (`MISSION_END_ORDER.doppelganger`, 85).
- **Q17:** API rounds lose AP 3 (`AMMO_KINDS.api` is `{}`, p322).
- **The open questions, rules as written** (`docs/plans/m137-m147.md` section 6):
  - Q2: a second copy of a feat that may not repeat, or one past its most, is refused on the agent sheet
    (`featRefusal`, `AgentSheet._onDropItem`).
  - Q5: a picked upgrade's Modify error costs half its street value (`upgradePrice`).
  - Q7: jumps are capped by the height on the sheet (`heightFeet`).
  - Q9: an internal rupture's or brain damage's −2 becomes 2 points of permanent attribute damage as the injury heals
    (`lastingInjuryDamage`).
  - Q16: only the radio rows come one per team member (3 pack entries changed).
  - Q3, Q4, Q6, Q10 and Q11 already followed the page. Q13 stays open: p402 doesn't say what the skill bonus rolls
    against.
- Judgement calls:
  - "Non-combatant" is read as the Non-Combatant NPC quality.
  - Doppelganger's cap compares the source's career level with the Faceman's career level, and caps at the class
    level, as p37 words it.
  - The core rules hold no "powers", so none are stripped. Only an animal counts as another species.
- Left to the GC: whether instructions are clear, brief and possible in a round; whether two sets contradict; the
  cargo's being taken without consent; swapping the Faceman's token for the copy's.
- Counters: 3 → 0 (`COUNTERS` in `tests/rules/packs/action-rules.test.js` is empty). Class `rulesVersion`s: Transporter
  11, Counter-Terrorist 10, Faceman 15.
- Unit tests: 17,393 before; 17,460 after, all passing (`tests/rules/m147-class-extras.test.js`,
  `m147-rules-as-written.test.js`, `feats/m147-doppelganger.test.js`, and in the ammo, m145-gear and action-rules tests).
  `npm run lint`, `npm run build` and `npm run cross-class -- --check` pass. `npm run overlap` reports 42 texts before
  and after.
- **Not run (no Foundry in the cloud session):** the smoke batches `m147-class-extras` and `m147-doppelganger`, the
  updated `m140-costs` test (Q5), the layout batch's new M147 test, `npm run premades` (the Gentleman Spy and Deep Cover
  premades hold the Faceman's older rule), `npm run pack` and `npm run smoke -- --bundle --batch boot`.

### M148: The seventh gap audit (built; smoke-tested since, in full runs to 2026-11-29)
Three auditors read PDF p13–493 against the code on 2026-11-25. They found ten gaps, nine of them real, and all nine are
built rules as written. The findings and judgement calls are in `docs/plans/m148.md`.
- **Diving hardsuit (p286).** `depthImmune` 2,000: `depthShielded` (`module/rules/diving.js`) lets the minutes pass
  with no pressure save or euphoria, and the ascent needs no time. The thrusters set the wearer's Speed underwater to
  15 ft. (`underwaterSpeed`, `thrusterSpeed`) and the suit's weight to 8 lbs. (`underwaterWeight`, `carriedWeightOf`).
- **Military flight suit (p287).** 15 minutes of air, `onDemand`, drawn only while the wearer has the air-supply
  status. The status comes off when the bottle is empty (`airOnDemand`, `module/actions/sealed.js`).
- **Desert Training (p208).** Its insight, surprise and ambush rules cover plains too.
- **Generous (p41, p63).** One Generous die a roll, however many Pointmen are on the team (`changeCard`). A
  Generous button on damage cards, saved through the GC's client (`generousHit`, query `generousDamage`), takes the
  hit's one die.
- **Class-ability class skills (p32, p41, p66, p87).** `module/rules/ability-class-skills.js`: Versatility's and By
  Any Means' skills are class skills only in that class's levels, from the level gained; Virtuoso's in every class
  (`everyClass` on the grant).
- **10-Second Solution (p45).** Not in a Complex Task (`complexTask: ""`) or Dramatic Conflict (`conflict: false`).
- **Stealth's key attribute (p120).** On the map, Dex in a 30-ft. square holding fewer than 10 people and Cha in a more
  crowded one (`stealthAttributes`, `stealthAttributeSituation`). Mingling Basics' note became `stealthDex`.
- **Checked and sound:** the spectacle qualities' Triumph line names skill checks only (p409–410), so attacks keep 75.
- Class `rulesVersion`s: Scientist 11, Virtuoso as the agent left it; pack items: Desert Training, Mingling Basics,
  the hardsuit (5) and the flight suit (3).
- Unit tests: 17,460 before; 17,487 after, all passing (`tests/rules/m148-audit.test.js`, `ability-class-skills.test.js`,
  `diving-hardsuit.test.js`, and the check-card test). `npm run lint` and `npm run build` pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m148-audit.smoke.js`, the thruster test in
  `m57-combat.smoke.js`, `npm run premades` (premades holding the Scientist or Virtuoso), `npm run pack` and the layout
  batch. Generous on a damage card uses the card's usual button.

### M149: A fight's state (built; smoke-tested since, in full runs to 2026-11-29)
The first of the combat audit's milestones (`docs/plans/m149-m156.md` §4). Faults in a fight's state, not its numbers.
- **The round reached twice.** `alreadyRun` (`module/rules/initiative.js`). Combat flags `settledRound` and
  `startedRound`: `#endRound` and `_onStartRound` (reeling, `advanceHazards`, the round-start listeners) do nothing for
  a round already run. Combatant fields `turnStarted` and `turnEnded`: a turn's start (hazards, Refresh, forfeited
  halves, resets) and its end's `noteCompulsions` run once per turn, which also covers a delayed count coming round
  again. `previousRound` and `previousTurn` tell the GC stepping back doesn't undo a round.
- **Old cards.** `postCheckCard` stamps `fight: {combat, round}` (`shotClock`); `syncCard` skips a non-Initiative card
  whose stamp differs from the roller's fight now (`staleFight`). Unstamped cards, from before, are let through.
- **Deleted cards.** `recordAttack` returns its `AttackCharge`, which the attack keeps on its card
  (`ATTACK_CHARGE_FLAG`). On delete, the deleting client clears the card's pending modifiers and, in the same fight and
  round, `refundCharge`'s fields: half actions, the action, a final attack, the weapon's entry and an untrained mark.
  `attacked` goes only when nothing else was done that round.
- **A fight's end.** `FIGHT_END_STATUSES` (flat-footed, reeling, braced, Total Defense, Fight Defensively) come off the
  former combatants on `deleteCombat`, unless they're in another started fight. Held attacks' notes keep their Roll
  button, since a hang-time attack can still be rolled by hand.
- **Deleted tokens.** `grappleOf` leaves out partners who don't resolve (`withoutGone`); a `deleteToken` handler
  releases the token's holds on both sides (`releaseGone` for an unlinked token's partners). The token leaves its
  stand offs, and a stand off card deleted before it's over drops its members' vulnerability.
- **One GC's memory.** Reeling is `system.reelingNext` on the combatant. A non-active GC's Next Round asks the active
  GC (`askActiveGm`), and a second click waits on the first (`#ending`). `#settleCombatant` runs each combatant in a
  try, and a failure is a line on the GC's summary. `resolving`, `dealing`, `claiming` and `settling` are left as they
  were (plan: unless a two-GC test shows them fail).
- **Two hits.** `applyDamage` reads, plans and writes in its actor's queue (`inHitQueue`, `planAndWrite`); the
  listeners, statuses and saves run after it. `applyTo` records each target applied as its hit is dealt.
- **Resisted criticals (p333, p335).** A standard NPC's Damage save needs `added > 0`; items already needed damage.
  `shotAmount(0, true)` is 0.
- **Queries.** `askActiveGm` times out after `ANSWER_TIMEOUT` and returns null with a warning. Refresh claims its card
  before spending the die, and hands it back if the die can't be paid. `onHazardQuery` and `onRegionQuery` take the
  asker (`mayPlaceOn`: a GC, or a player with a token on the scene) and rebuild their input (`safeHazardArgs`,
  `safeRegionData` in `module/rules/areas.js`); a Region gets no behaviours, ownership or other modules' flags.
- **No GC.** `noteNoGm` warns a player once a session on an attack, a contest roll or a move in a fight.
- **Another scene.** `offCanvas` (`module/actions/map-reading.js`) tells the user once a scene; deviation's
  `stopAtWalls` and `driftDrunks` skip a scene that isn't on the canvas.
- Unit tests: 17,487 before; 17,506 after, all passing (`initiative.test.js`, `hits.test.js`, `areas.test.js`).
  `npm run lint` and `npm run build` pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m149-fight-state.smoke.js` (the round stepped back,
  the stale save card, the deleted attack card, the deleted fight, the deleted holder, two hits at once), the combat,
  grapples and areas batches, and two-GC tests (the harness logs in one GC). M147's and M148's batches are still unrun.

### M150: Actions and conditions against the book (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m149-m156.md` §4, items 1–15.
- **One gate.** `mayTakeAction` (`module/actions/combat-actions.js`): `canAct`, the turn (skipped for an attack, which
  may come off-turn, and a free maneuver), `barredActions`, `animalMay`, `attackBlock` for attack-group actions, and a
  stand off's free actions only (`spycraft.standOff.onlyFree`). `mayBegin`, `rollAttack` and `startManeuver` use it.
- **Conditions (p344).** `held` bars every non-free action but the grapple (`HELD_BARS`), `paralyzed` the physical ones
  (`PARALYZED_BARS`) and gains `noTags: ["LNG"]`, `sleeping` gets `immobile`, an `attackLimits` reason and every action
  barred, with no `noActions` so the waking Notice check rolls.
- **Error ranges.** The maneuver contest's acting side and the Diversion's take `ACTIONS[key].error` as `errorIncrease`;
  the Joint Action's check too; a grapple posted untrained keeps its grappler in `state.untrained`, whose checks take
  +2; Suppressive Fire's final attacks +1 (the plan's default reading).
- **Reach (p358–363).** `reachRefusal`/`outOfReach` (`module/actions/sweeps.js`): adjacency for `MANEUVERS[x].adjacent`,
  CQB Range for a Taunt, mutual sight for a Diversion; refuses a player, warns the GC; nothing off a gridded scene.
- **Time.** `bullRushCharge` (`module/rules/maneuvers.js`). `stanceAction` (`module/rules/close-combat.js`) and
  `onStatusChange` charge Crouch, Drop Prone and Stand Up on the character's own turn. `incidentalCharge` and
  `incidentalRefund` (`module/rules/readiness.js`), with combatant fields `incidentalOwed` and `drawOpen`, for Draw,
  Holster, Pick Up and a one-half Reload; the refund comes with the round's first movement or stance action. A stand
  off's `join` checks CQB Range (`inJoiningRange`) and charges a half.
- **Bleeding (Q3's default).** `takeAction` marks `attacked` for an attack-group action and `moved` for a movement one
  (`exertionUpdate`).
- **Bounce.** `bounceLimit` caps the field; not offered with a BLS weapon.
- **Late arrivals.** `createCombatant` on a started fight, from the GC's own client, asks "on purpose?" (default yes, so
  scripts and tests carry on), adds flat-footed if not, and rolls a missing count. `JOINED_OPTION` skips it (a
  recruited NPC). Grouping with a same-actor count waits for M154.
- **Failed saves.** `failedSaveFluid` (`module/rules/initiative.js`) for `cardFluid`, `settle` (`plan.fluid`) and the
  standard NPCs' and auto-failed blast saves (`fileFailedSave`); the blast's stun save is −2 (`blastStun`).
- **Blasts.** `stepOutOfRing` (`module/rules/areas.js`) and `stepOut`: a ticked target who made the Reflex save is
  placed in the nearest free square of the next increment out (`placeTokens`, "blastSave"). `applyArea` passes the
  critical to the attack's own target whatever it is (architecture's M121 note updated).
- **Smaller ones.** `shockedItem` (`module/rules/repair.js`) in `damageItem` and `damageCarriedItem`; `noteTriumph`
  (`module/actions/mission.js`); contact doses on weapons (`loadOnContact`, `weaponExposure`'s `contact`/`touch`) and
  a contact dose on a target confirmed like an injury one; `strafeSquares` with a `spans-` field per target;
  `suppressed` is `notCondition`; Disarm's counter (`disarmBack`) and final attack use the maneuvers' follow-ups.
- **Left:** Suppressive and Cover Fire's durations (Unsure how v14 expires them; test first), Cover Fire's final attack
  as a button, and underwater melee damage (Q4).
- Unit tests: 17,506 before; 17,541 after, all passing (`tests/rules/m150-actions.test.js` and the conditions, hits,
  areas and initiative tests). `npm run lint`, `npm run build` and `npm run overlap` (no new text) pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m150-actions.smoke.js`, the layout batch's new M150 test
  and the `text-centring` skill. The `m46-conditions` batch has no new tests; the held and stunned cases are in M150's.

### M152: Applying hits (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m149-m156.md` §4, M152 items 1–5. Built after M150, as the plan's order has it.
- **A player applies their own hit (Q1's default).** The world setting `playersApply`: off, "their own hits" (the
  default) or "automatically on Roll damage". A player's Apply on their damage card, or on the GC's card aimed at their
  own character, asks the active GC (`applyHit` query, `onApplyQuery` in `module/chat/damage-card.js`), which checks
  the asker (`applyHitRefusal`, `module/rules/apply-hits.js`) and applies to the card's bound target only, once. Areas,
  cover, carried items, "apply to selected" and halving stay the GC's. "Automatically" applies a player's card as it's
  posted unless an injury, acid's items or Gun-Fu's vengeance is still to choose; the hit lands without a boost.
- **What's waiting.** A list under the combat tracker's header, in its window and the sidebar
  (`module/chat/waiting.js`): hits not applied, hits waiting on cover, areas not applied, failed saves not resolved,
  contests not rolled (naming who) or not resolved, and Refresh dice not taken, since the fight was created. Each entry
  scrolls to its card and lights it. Players see their own contest rolls, failed saves they may boost and Refresh. The
  GC's Next Round asks once a round while anything waits (yes by default).
- **Undo.** Every damage report from `applyPlan` keeps what its hit changed (`hitUndo` flag; `hitSnapshot`). The GC's
  Undo (`module/actions/hit-undo.js`) puts back the fields, statuses, the fluid cost and lingering acid or fire, deletes
  its unresolved save cards, strikes the report through and lets the damage card apply again. Refused, with the reason,
  once a later report on the same character stands, a save was resolved, or the fields were changed since
  (`undoRefusal`). Not undone: what the hit set off for others (a drop's rewards, reactions, Threaten's opening), a
  count already settled at the round's end, and an area card's own applied mark.
- **Change target.** `module/actions/retarget.js`. On an attack card before damage is rolled, the GC's current target's
  Defense, cover and range are read again and the DC and range modifier rewritten (`retargetedState`); the attack
  dialog's own choices (feats asked, flanking, Aim) aren't, and the notice says to adjust by hand. On a damage card it
  rebinds the target, dropping the old one's cover and aimed item. Refused once applied.
- **Fewer save cards (Q5's default).** A special character's blast save that passes with no threat, error or success
  left to resolve is a line on the area card (`foldsSave`; `rollSave`'s `fold`). A blast's standard NPCs share one
  report, a line each, with all their undo entries.
- Unit tests: 17,541 before (M150's count); 17,590 after, all passing (`tests/rules/m152-hits.test.js`, and the
  templates test's checks of the new modules). `npm run lint`, `npm run build` and `npm run overlap` (no new text) pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m152-hits.smoke.js` (Undo, Undo refused, a player's
  Apply on their own character and on their own card with stand-in players, Change target, the waiting list and Next
  Round's question, a folded save), the layout batch's new M152 test and the `text-centring` skill at 1.25× and 1.5×.
  Two-client tests use the query handler with a stand-in user, as M149's do.

### M153: Your turn (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m149-m156.md` §4, M153 items 1–5.
- **The turn panel (Q7's default).** `FluidInitiativeApp` opens itself as a turn starts (`module/actions/turn.js`,
  client settings `turnPanelOpens` and `turnPanelSound`), with a notice for a player; the GC has one window that
  follows the NPCs' turns (`follow`). It shows half actions left, feet moved and left of the move and of a Run
  (`movementLeft`, `module/rules/turn-panel.js`), the count next round, conditions with rounds left and their bars
  (`conditionBars`), reminders (`turnReminders`), weapons with shots, an attack button and Reload, the attack dialog's
  Grapple, Disarm, Coup de Grace, Cover Fire and Suppressive Fire, and Crouch, Drop Prone and Stand Up. Actions the
  gate refuses are greyed with the reason on hover (`actionRefusal`, the warning-free half of `mayTakeAction`). Opens
  from the sheets' header menu, the NPC Combat tab and the token HUD.
- **Quick attacks.** `rollAttack(…, { quick: true })` takes the dialog's defaults without showing it (`formDialog`'s
  `quick`): Shift-click on a sheet's or the panel's attack button, a targeting readout row, a hotbar macro from a dropped
  weapon (`macroData`) or panel action, and keybindings (Alt+T panel, Alt+A starred weapon, Alt+E end turn; unarmed,
  second weapon, Press and Reload unbound). `game.system.api` gains `quickAttack`, `combatAction` and `openTurnPanel`.
- **The ruler.** `module/actions/move-ruler.js`: a `TokenRuler` subclass colours segments and squares by `moveBand`
  and marks squares beside a stopping opponent. **Unsure:** written to v13's TokenRuler methods; read v14's source on
  the Foundry machine. The class isn't installed if the methods aren't there.
- **Press and Delay taken back.** `system.turnUndo`, `undoTurnChange` (`module/actions/initiative.js`), refused once the
  round, the turn or the half actions spent move on. Modifiers typed in from the panel (a `hand-` source) are their
  owner's to remove.
- **The stand off question.** A "don't ask me this fight" tick sets `system.standOffAsk` false; in a started fight the
  GC's NPCs aren't asked by default (`standOffAsked`); the panel's "Offer stand offs" tick turns either back on.
- Unit tests: 17,590 before (M152's count); 17,687 after, all passing (`tests/rules/m153-turn.test.js`, and the
  templates test's checks of the new keys). `npm run lint`, `npm run build` and `npm run overlap` (no new text) pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m153-turn.smoke.js` (the follow window, Press and Delay
  undo, a quick attack and a readout row, the hotbar macro, a greyed action, the stand off default, the ruler's
  bands), the layout batch's new M153 test (every reminder, three conditions, two weapons, the readout's buttons) and
  the `text-centring` skill at 1.25× and 1.5×. The harness now turns `turnPanelOpens` off for the run.

### M154: Running a crowd (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m149-m156.md` §4, M154 items 1–5.
- **Group Initiative where the GC clicks.** "Roll for them and start", core's Roll All and Roll NPCs roll by kind
  (`rollByKind`, `initiativeRolls` in `module/rules/crowd.js`): each player's character alone, everyone else one check
  with the others of its actor, whatever its disposition. The encounter menu keeps its entries. "Roll this group's
  Initiative again" is on a combatant's row menu rather than the encounter menu, since it needs to know which group.
  The surprise picker gains "Every opponent" and "Every agent" (`chooseMany`'s `picks`).
- **Attack with a group.** `attackWithGroup` (`module/actions/crowd.js`), from the token HUD with two or more of one
  actor's tokens controlled, the tracker's "Attack with all of them" or `game.system.api`. One dialog for the weapon and
  Burst; each member's Standard Attack (or Burst) goes through `rollAttack` with `quick`, its own target (the GC's, or
  the nearest opponent it sees) and its own token, so range, cover and flanking are read per token. Each attack keeps
  its own card, so threats, errors, boosts and Undo work as for any attack, folded under one group card with a row per
  attacker and an eye to open it; "Roll damage for the hits" rolls each hit's damage, and the damage cards are bound to
  their targets. Anything with a question of its own still asks it. Stand off questions follow M153 item 5.
- **Pass over those who can't act (Q6's default).** The world setting `passOverUnable`, on by default. `nextTurn`
  and a round's opening pass anyone with a `noActions` condition, marked on the tracker, and run their turn's start and
  end (`runPassedTurn`); reeling ends with that turn as it would. A standard NPC that drops (dead or unconscious) is
  marked defeated, and the mark goes if it gets up (`syncDefeated`).
- **Health you can see (Q2, answered).** New agents' tokens show vitality and wounds to owners; NPCs' show `health`
  (a standard NPC's: scene damage against the 20 that makes its Damage save DC 20) and wounds. The world setting
  `npcHealth`: nothing, the word (the default) on the token's tooltip and tracker row, or the bars too. The GC sees
  tough's pips. **Unsure:** the tooltip and bars override v13's `_getTooltipText` and `_refreshState`.
- **Shots on the tracker.** An owner sees the readied weapon's shots on its row.
- Unit tests: 17,687 before (M153's count); 17,750 after, all passing (`tests/rules/m154-crowd.test.js`, and the
  templates test's checks of the new keys). `npm run lint`, `npm run build` and `npm run overlap` (no new text) pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m154-crowd.smoke.js` (Roll NPCs and the start's
  question by kind, the surprise picker's pick, three Thugs on one card and its damage button, a stunned Thug passed
  over, defeated and back, the tracker's word and shots, new tokens' bars), the layout batch's new M154 test (the group
  card and the tracker's rows) and the `text-centring` skill at 1.25× and 1.5×. Also unread: v14's combatant row menu
  arguments, which the menu reads from whichever argument is an element.

### M155: Conditions at a glance (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m149-m156.md` §4, M155 items 1–4.
- **The token HUD.** `CONFIG.statusEffects` is registered in `statusOrder()` (`module/rules/condition-tips.js`): the
  book's 44 conditions in its order (`BOOK_CONDITIONS`, p342–344), then Fight Defensively and Total Defense, then every
  other status with `hud: false`. Besides the 42 marks (44 `notCondition` entries less the stances), that leaves off burning, broken and the three smoke densities,
  which aren't marks (Regroup counts them) but aren't the book's conditions either. A `renderTokenHUD` hook
  (`module/actions/condition-tips.js`) takes out any status core still draws that isn't on the list. **Unsure:** that
  v14's `TokenHUD` reads `hud: false` (v13's `_getStatusEffectChoices` does, by memory; no Foundry source here) and
  that its status controls carry `data-status-id`. Shaken I–IV, the smoke densities and the seven Cheap Shot marks get
  pictures of their own in `assets/icons/conditions`: our own drawings (white strokes, letters as strokes rather than
  text), made by `scripts/condition-icons.js` with no network, so no HUD status shares a picture.
- **A condition says what it does.** `conditionTip` reads a condition's entry in `CONDITIONS` (its numbers, flags, the
  bars `conditionBars` gives, what it implies, `conditionEnds`: the round, the scene or the fight) and its page
  (`CONDITION_PAGES`, every status); `conditionTooltip` words it from `spycraft.conditionTips` as `data-tooltip-html`.
  A held one adds its effect's `adds` (an Atemi's point, a doubled Cheap Shot) and its rounds left. On the sheet's
  chips, the picker, the token HUD and the turn panel's conditions.
- **Rounds left, and rounds when added by hand.** Chips show the rounds a timed condition has left (`roundsLeft`, shared
  with the turn panel now). In a fight, the sheet's search list and the picker have a "For … rounds" box, and the token
  HUD one over its statuses; empty is until removed. A condition given there lasts `durationOf(rounds)`, as the system's
  own timed ones do. The HUD's box arms its next status click, and a `preCreateActiveEffect` hook times the effect it
  makes (only an untimed single-status effect on that actor, from this user, within a minute). A combatant's open sheet
  is drawn again as each round begins, so its chips count down, and as the fight ends. **Unsure:** v14's
  `ActiveEffect#duration` fields (`units`, `remaining`, `secondsRemaining`); `roundsLeft` reads what's there.
- **What conditions do to my numbers.** The Classic record's Misc boxes that conditions make some of are marked, their
  tooltip saying how much (`miscPart`); the Modern sheet's breakdown lines show conditions as a part of their own
  (`splitConditions`), and an attack's line names the conditions it takes at the roll (`attackConditionPenalty`), since
  the sheet's attack bonuses leave them out. Both sheets (and the NPC sheet) get a line under the conditions:
  "Conditions: Defense −3 · Reflex −2 · Melee −2" (`conditionNumbers`). The plan's "the breakdown the cards already
  have" is read as the save and attack cards' conditions line, which the sheet now matches.
- Unit tests: 17,750 before (M154's count); 17,848 after, all passing (`tests/rules/m155-conditions.test.js`, `tests/icons.test.js`'s
  new pictures, and the templates test's checks of the new keys). `npm run lint`, `npm run build` and `npm run overlap`
  (none of the new text flagged) pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m155-conditions.smoke.js` (the registration's order and
  `hud` flags, the HUD's list and tooltips, a HUD status for 3 rounds and one with none, the chips' rounds and
  tooltips, the sheet's and the picker's rounds boxes, the numbers line and marked Misc boxes, the turn panel's
  tooltips), the layout batch's new M155 test (the tools row, the chips with rounds, the numbers line, the picker and
  the HUD's rounds box) and the `text-centring` skill at 1.25× and 1.5×. The new pictures weren't looked at in a
  browser either.
### M156: Round and fight bookends, and the dials (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m149-m156.md` §4, M156 items 1–4.
- **Players hear their own harm.** `#endOfRoundHarm`'s lines (the dying roll with its d% and Con, bleeding, a flier's
  subdual) go into the owner's round whisper and notice before the count's line (`ownRoundLine` in
  `module/rules/bookends.js`), for a combatant with no count too. The world setting `roundHeadline` (off by default)
  posts a public line as each round ends: who fell (`newlyDown` against the combat flag `downAtRound`, set as the
  fight starts and each round ends; dead, dying or unconscious) and who the round sent reeling (`roundHeadline`). Hidden
  combatants aren't named, and no count is.
- **The wrap-up card.** `postWrapUp` (`module/actions/wrap-up.js`) on `deleteCombat`, on the active GC, for a started
  fight that reached round 1: a GC card (`chat/wrap-up.hbs`, flag `wrapUp`) of the rounds fought, who fell (down or
  defeated, `wrapUpSummary`), and the hazards still on the scene (`hazardsOnScene` in `module/actions/hazards.js`;
  Regions stay, as before). Buttons: End scene (`endScene`, as on the GC's dice panel), Rest (each special character's
  own Rest dialog in turn; standard ones recover with the scene) and "Reload everyone" (`reloadFromStockpiles` in
  `module/actions/ammo.js`: every tracked weapon not full, from what it has loaded or else its first stockpile with
  shots, no dialog and no action; one-shot weapons left). `reloadWeapon`'s loading is now `loadFrom`, shared. M149's
  cleanup is unchanged.
- **Dials.** World settings in `module/actions/dials.js` (pure rules in `module/rules/dials.js`), in a GC-only "The
  fight's dials" group on the Settings page (`SETTING_GROUPS`'s `fight`, with M154's `passOverUnable` and `npcHealth`
  beside them). Each default is what the system did before.
  - `budgetDial` (enforce / warn, the default / off): enforce refuses in `actionRefusal` what `budgetRefuses` says the
    round has no room for (an attack not yet chosen needs a half), which also greys the turn panel's buttons; off
    silences `actionUpdate`'s warning. Actions charged through `takeAction` alone (Reload, Draw) are still only warned of.
  - `movementDial` (enforce, the default / warn / off) in `onPreMoveToken`: warn tells the player and lets the move
    happen. The tick `offTurnMovesFree` (off by default): a move off the character's own turn is held only by
    conditions (`movementBlock` as if nothing were moved yet), and `onMoveToken` doesn't count it, for anyone's move,
    so its Run, surfaces and flight aren't read either.
  - `npcCantActDial` (enforce, the default / warn / off): for a GC acting for a character no player owns
    (`cantActLevel`), `actionBlock` lets a no-actions condition through; at warn `canAct` and `mayTakeAction` warn.
    Passing over (M154) still reads the condition.
  - `flatFootedDial` (enforce, the default / warn / off) in `startCombat` (`flatFootedPlan`): warn whispers the GC
    who wasn't made flat-footed. A late arrival's question (M150) is unchanged.
  - `actionNotes` (all, the default / the GC only / none): `actionNote` in `combat-actions.js` posts Aim, Brace (prone,
    bipod, tripod), Withdraw, the forfeited halves, Total Defense, Fight Defensively, Refresh's start, an untrained
    Aim and Press (`initiative.js`) by it. Notes with rolls or outcomes (Refresh's healing, a Joint Action's failure,
    a cheaper action's spend) still go out as before.
- **The attack card's Defense.** The outcome line and each Strafe line are drawn both ways, with the Defense and without
  (`veiledOutcome`: hit, beat or met; miss, short), and `veilDefense` keeps one per viewer on render: the GC always
  sees the number, a player only with `targetReadoutDefense` on. **Unsure:** this hides it from view, not from a
  player who reads the message's HTML or flags.
- **Unsure (v14):** that `deleteCombat` still sees the deleted combat's `started`, `round`, `scene` and combatants'
  actors (M149's cleanup relies on the same), and that the Settings page draws a String setting with choices as a
  drop-down (it reads the registration, as for `npcHealth`).
- Unit tests: 17,848 before (M155's count); 17,907 after, all passing (`tests/rules/m156-bookends.test.js`, and the templates test's
  checks of the new keys). `npm run lint`, `npm run build` and `npm run overlap` (no new text flagged) pass.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m156-bookends.smoke.js` (the player's whisper, the
  public line, the wrap-up card and its Reload, a fire named on it, each dial, the hidden Defense), the layout batch's
  new M156 test (the wrap-up card and the dials' rows) and the `text-centring` skill at 1.25× and 1.5× (not available
  in the cloud session). Two-client tests weren't written: the player's whisper is checked by its recipients.
### M151: Boxes the system can tick (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m149-m156.md` §4, M151's ten rows, "Card notes that repeat what's applied" and "Stray hits". Every entry's
page was read in `.extract/pages/` first; none of the auditors' readings was wrong. Pure rules in
`module/rules/known-boxes.js`; each box stays asked where there's no fight or no map to read it from.
- **1. Safe action (p304).** `criticalMissOptions(…, {safe})` drops the chamber explosion row; the attack card carries
  `safeAction`; the SAF note is gone.
- **2, 4, 5. Saves that know what they're against.** Still Standing reads the takedown save's own consequence
  (`against: "takedown"`). Uncanny Dodge III (p35, p41) reads `securityDevice`, which `security.js`'s saves now pass.
  Rough Living (p45) reads cold, fire, heat, starvation, thirst, underwater and naturesFury: a special character's hit
  saves get the hit's cold, fire or heat (hits.js), catching fire passes fire, held breath passes underwater while the
  character is, a dive's pressure saves underwater, food and water saves starvation and thirst, nature's fury its own.
  Firefighter Training (p208) is two rules now, Reflex against `ignite` and Fortitude against `smoke`. Berserker
  Supremacy (p186) reads the berserk mark and a save against enraged or frenzied (the "check" in the brief: becoming
  frenzied is gaining enraged while enraged, p343). A save that names nothing, as the sheet's, leaves `against` unknown,
  so these rules are asked there rather than left out.
- **3. Stare Down (p68).** The combatant's `dropRound`, stamped as a drop is settled (M65) and cleared when the free
  Threaten is taken (one Threaten a drop). The book sets no round limit; "this round" is the plan's reading. The drop
  note's line no longer says to tick a box.
- **6. Unbeatable Stance (p182).** A melee weapon's damage that cost anything, applied in a fight, keeps the attacker on
  the target (`meleeHurtBy`, as the Threaten's `hurtBy`); read as `targetMeleeHurt`. Damage, not a hit, as p182 says.
- **7. Circling Stance (p181).** `emptyBeside`, read from the attacker's square as its after-attack step reads it (no
  token, no wall between).
- **8. Opportunist (p177).** `featFinalAttack`'s `finalRule`: the action's key when its button opens the attack, ""
  otherwise; unknown (asked) only for a feat's final attack picked by hand in the dialog. Halving already rounds up.
- **9. Snake Strike (p177).** The draw rule's `keepsDraw` keeps the drawn weapon (`snakeDraw` flag), and the Snake Strike
  Feint keeps it on its entry; the sneak die needs that weapon this round and no hit yet (`snakeSpent`, set and taken
  back as the card's outcome changes). The free draw stays asked: it's once per opponent, so whether to spend it, and on
  a weapon unused this combat, are the player's (the combat-wide record of weapons used isn't kept).
- **10. Flurries (p306–307; the weapons' source is the table, p254).** A dart's or shuriken's attacks go through
  `splitKicks` when others are targeted. Each later attack meets its own target's Defense, cover read from the map and
  critical range; the attack bonus, range penalty included, stays the first's, as Hurricane Kick's.
- **Notes.** Bipod, tripod, holsters, sheaths, slings and custom grips: their effect keys (`bipodBrace`, `tripodBrace`,
  `readyTime`, `readyCount`, `firstReadyCount`) apply, so their notes lose `scope: "attack"` and show on the sheets
  only. The sights' `sights` key applies only while the GC lets the map's light be read, so their notes carry
  `mapLight: false`. The tracer's line goes in a fight, where its step reveals the shooter (p323).
- **Stray hits (p332).** There was no picker (the GC had to target someone). `strayPick`: the GC's target, else a
  choice of the tokens within the row's 5 or 30 ft. of the attack's target, nearest first, and the attacker; with no
  map, the old warning.
- Unit tests: 17,907 before (M156's count); 17,941 after, all passing (`tests/rules/m151-boxes.test.js`; M111's Snake Strike test now
  expects the die once the weapon is known). `npm run lint`, `npm run build` and `npm run overlap` (no new findings)
  pass. The packs' sources changed (classes, feats, upgrades, weapons, NPCs and four premade agents by hand, since
  `npm run premades` needs Foundry); `npm run cross-class -- --check` is current.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m151-boxes.smoke.js` (the safe-action card, a save
  that names its hazard and the sheet's that asks, Stare Down's drop, Unbeatable Stance's damage, Circling Stance's
  squares, Opportunist's button, a dart's second target, the bipod's note), the layout batch's new M151 test (the stray
  pick and a shuriken's split, both existing dialogs) and the `text-centring` skill. Uncanny Dodge III, Rough Living's
  hazards and the stray hit's damage aren't in the smoke batch.

### M157: A conflict's state (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m157-m162.md` §3, M157 items 1–22. The pages the numbers rest on (p195, p369, p372, p379, p387) were
read in `.extract/pages/` first. Details in `docs/design/architecture.md`, "A conflict's state (M157)".
- **1–4. What a player can write.** A reserve refund needs its spend's token and gives back no more, once. A prompt is
  skipped only at the prompts step, unrolled and unsettled. A called Strategy stands. A feat move is the character's
  own rule, read on the GC's client by its ref, its use spent there (the action part's `spendsUse`); Photo Finish once
  a round for a side (the plan's reading: p195 sets no limit).
- **5–6. Linked check cards.** The GC's client records the first card from a user who plays the side
  (`conflict.cards`), and everyone reads that. A deleted card frees the slot, and the face-off says so. A changed card
  re-resolves the round while its Advantages wait (from the `unresolved` snapshot, the same winner's Strategy use kept,
  a new winner's swapped); once they're applied, the cards are settled and take no more boosts.
- **7. Core commands** spend first, in the conflict queue, and refund a command that didn't run. Lock-out checks the
  user's character and the runner.
- **8–11.** End, Start Chase (recorded on the manhunt, which waits for it; a chase with no winner frees it), a flat
  roll and a prompt's flat roll run once. A reopened conflict takes back its first end's unapplied changes and its
  effects.
- **12–18.** A deleted combat clears the conflict's; only a higher combat round moves it on. `groupReveal` takes the
  pairs still at choose and goes past a lost pick; the combat's reveal whispers its warning. Cancel for a quick
  version; `STEP_RANK` has held and quick. New Mission offers to end running conflicts. The four GC dialogs ask before
  the queue (`ask`), and the Intel store's writes are queued; `decode` drops holes.
- **19–22.** Fade raises to 7 at most and never lowers; with no cover the extra picks raise the new one (p379, p387:
  the auditors' reading holds). The Lead is a whole 0–10 wherever it's saved, and `patch` refuses what isn't a
  number. `moveDisposition`'s `to` clears `temporary` and `scene` (p390). A Room Advantage needs its grade; a paused
  round lengthens a Splinter, as a Twist waits (p369, p372); the two tables read a row off their ends; a blind
  prompt's roll shows players "Rolled".
- **Q1 (secrecy).** Nothing moved; one line in the architecture's known simplifications.
- Unit tests: 17,941 before (M151's count); 17,978 after, all passing (`tests/rules/m157-state.test.js`; three older
  tests now expect M157's behaviour: Fade's new cover, a grade set outright, and the world store's holes). `npm run
  lint` and `npm run build` pass. No pack changed.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m157-state.smoke.js` (the player-client batch the plan
  asks for: the player's hand and drawer, the reserve token, a late skip, a called pick, a feat move the character
  lacks; End, Start Chase and a flat roll twice; the first card counting and a deleted one freeing the slot; a deleted
  combat), the layout batch (the face-off's new hint line and the stage's Cancel button, both in windows the batch
  already draws) and the `text-centring` skill for the Cancel button.

### M158: Chases against the book (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m157-m162.md` §3, M158 items 1–9. The pages the numbers rest on (p291, p365–369) were read in
`.extract/pages/` first. Details in `docs/design/architecture.md`, "Chases against the book (M158)".
- **1. Car against car.** A vehicle's Defense sets its Ratings against the vehicle the attacker drives or rides in
  (`attackerRatings`), and only an attacker on foot rates Str and Dex (p291, p366).
- **2. Moving.** A vehicle on a side of an active chase moves at the chase's speed (`chaseMotion`) wherever Defense,
  loss of control, a crash and a carrier's speed read it; nothing is written to the actor.
- **3. Out of the chase.** A crash takes the vehicle, its driver and those aboard (or the runner) off the side before
  its damage; a side left empty loses (p367). An immobilized vehicle or a runner dead, unconscious or held asks the GC
  "out of the chase?" (`outOfChase`).
- **4. Several vehicles a side.** `side.vehicles` and `side.drivers`, the leader first and still in `side.vehicle`.
  Fuel, half actions, Crisis rollers, crashes, the parting Crisis and the defense system's obstacle cover every
  vehicle; the chase's speed and its feet a Lead point read every vehicle. Stored conflicts carry a `version` (1);
  older ones are read as one vehicle their roller drives (`upgradeConflict`).
- **5. Live Ratings.** `refreshSide` reads a side's vehicles and computer at each Choose step and when one of its
  documents changes. A Rating the GC typed is kept (`typed`), marked in the drawer with a button back (`useDocument`);
  Photo Finish's drop carries over (`shift`); an Access Point's terminal keeps its rating.
- **6. The fastest vehicle's bonus** goes to that vehicle's pilot, on Maneuver checks only: off a Twist's Bluff check,
  on the mismatched chase's single check, the Prey's parting Crisis and the defense system's obstacle.
- **7.** A Crisis taken in the round the Lead ends the chase is rolled, then the Lead ends it (Q2's default).
- **8.** A chase whose every vehicle is a ship starts with 2-minute rounds; the GC's tick stays.
- **9. Chains** were traced: two groups of a chain, or two hunters, that aren't one pair had no range. They now stand on
  one line by each pair's Lead (`groupGap`), with each side's Attack and Defense Advantages from its own pair. Smash
  stays each pair's own (a known simplification).
- Unit tests: 17,986 before; 18,009 after, all passing (`tests/rules/m158-chases.test.js`). `npm run lint` and `npm run
  build` pass. No pack changed.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m158-chases.smoke.js` (Defense from a car, a chase
  keeping a bike moving, two cars a side with their drivers and half actions, a Rating that follows its vehicle and
  one the GC typed, crashes taking cars out and ending the chase, ships' 2-minute rounds), the layout batch (the
  drawer's typed mark and its icon button, in a window the batch already draws) and the `text-centring` skill for
  that button.

### M159: The other conflicts against the book (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m157-m162.md` §3, M159 items 1–14. The pages the numbers rest on (p139, p236–237, p373–376, p382–383, p388,
p460) were read in `.extract/pages/` first. Details in `docs/design/architecture.md`, "The other conflicts against the
book (M159)".
- **1. Seize Control** starts a program resident on the target (uploaded, or its owner's and idle) or one of the
  winner's own, stops one, or takes 1 device the target controls until the next round's reveal (`seizeDevice`; the
  stage lists it).
- **2. A won system** is held from its owner (`heldFromOwner`): the owner's core commands are refused, naming who holds
  it, until a hack back succeeds; the gear sheet says so.
- **3.** The Core Command Advantage keeps Authorize/Restrict User, to authorize only (`lockModesFor`).
- **4.** Internal Access with no Access Point offers "At one of the system's terminals" (`setup.terminal`): the
  hacker's Computer Rating is the system's less 2 (p374).
- **5.** Search System asks how broad the search is and scales Table 2.33's time by it, rounded down (`searchMinutes`).
- **6.** Upload Program, a purge and an Extract File outside a hack wait on the game clock (`pendingCommands`), with
  "Finish now" for the GC on the computer's sheet. Extract File is a command the system runs; from a hack's Advantage
  it starts the side's transfer.
- **7–8.** Left as they are (Q3, Q4).
- **9.** Charm, Disappoint and a seduction's end give an agent or a villain a personal shift (p460) toward the other
  side's characters (`personal` changes), in place of the disposition they don't have.
- **10.** The quick interrogation's DC takes the Prey's Table 6.11 modifiers.
- **11.** A Prey who wins a manhunt can't be found by anyone for the rest of the scene (a `barred` effect with its
  `scene`, dropped at the scene's end).
- **12.** The money offer is typed as cash, read against the Prey's bribe minimum (`moneyOffer`, `bribeFloor`); under it
  is no offer, and the reveal takes it from an agent's cash.
- **13.** The dossier's cap has no skill condition (data; the gear items, three premades and the Illuminatus carry a
  new `rulesVersion`). A subject on the dossier, the optional half, isn't built.
- **14.** Not built (Q5). Slip's reading is written down in the architecture.
- Unit tests: 18,099 before; 18,123 after, all passing (`tests/rules/m159-conflicts.test.js`; two older tests now
  expect M159's commands and the dossier's switched skill). `npm run lint` and `npm run build` pass. Packs changed:
  the seven dossiers, three premade agents and the Illuminatus (`npm run pack` with Foundry closed).
- **Not run (no Foundry in the cloud session):** `tests/foundry/m159-conflicts.smoke.js` (the terminal, a seized
  device, the held system on the sheet, a purge finished now, the money offer, a manhunt's scene bar, a seduction's
  personal shift), `core-commands.smoke.js` (changed: the upload and the purge now wait on the clock), the layout
  batch's new M159 test (the terminal tick, the seized devices, the money offer) and the `text-centring` skill for the
  sheet's Finish now button.

### M160: The round at the table (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m157-m162.md` §3, M160 items 1–9. No page numbers changed; the pages the window reads (p365–369, p381,
p388) were the ones M157 and M158 read. Details in `docs/design/architecture.md`, "The round at the table (M160)".
- **1. Your move.** A player whose call to action turns into one asking something of them gets a notice, the window on
  that conflict brought forward and a sound (client setting `conflictSound`). Every user's tabs, and a chain's pairs,
  carry a mark while they ask something of them. The GC, who runs every round, gets the marks only.
- **2. Reveal and resolve by themselves** (world setting `conflictAutoAdvance`, on: Q6's default). Outside a combat, a
  pair or a whole group reveals 5 s after both sides have picked and resolves 3 s after every roll and help is in with
  no tie. The GC's board shows the count with Stop, which leaves the step to its button for the round. The buttons
  stay. The smoke harness turns it off for the tests written before it, as it does the turn panel.
- **3. The picker** keeps its counts and choices on the window through a render. The Room's grade, the Lead's Smash,
  Impact's target and a hack's wipes show only while their Advantage has a count. Applying fewer than earned asks once.
- **4. Helpers** may sit a round out (`sitOut`, per side, cleared each round) until they've rolled; Resolve asks to go
  on without those still missing, and sits them out (`sitOutMissing`).
- **5. Pending changes** are listed at the Next round step and on an ended conflict, with Apply all; Next round and
  End ask first while any wait.
- **6. A hand you can read.** Each card shows its whole modifier this round (the side's `sideModifiers` with that card
  picked), its parts on hover; filters hide the blocked and pick an Advantage; an Advantage's text shows on focus and
  click; a face-down card names who picked when several players play the side (`pickedBy`, never the card).
- **7. The GC's NPC hand** marks the legal cards with the best modifier, and has Random and Best modifier.
- **8. The winner's ending.** The winning player asks for a move (`askEnding`); the GC confirms with the move's own
  button or declines. Either may pass (`ending.passed`). The tab says "Unsettled" until a move is taken or passed.
- **9. One card a round.** The reveal's card takes the resolve's sure-success lines, the result with its Advantages, and
  the checks' outcome, as sections (`postRoundCard`); a part posted again replaces its section. Stress, damage and the
  ending keep their own cards. Every conflict card has "Open the conflict".
- Unit tests: 18,011 before; 18,065 after, all passing (`tests/rules/m160-table.test.js`). `npm run lint` and `npm run
  build` pass. No pack changed. Four older smoke tests were changed for the new behaviour (the round's card is updated,
  not posted again; fewer Advantages asks).
- **Not run (no Foundry in the cloud session):** `tests/foundry/m160-table.smoke.js` (the count and Stop, auto reveal
  and resolve, NPC picks, the picker's kept count, Sit out, the changes' ask, the ending's ask, decline and pass), the
  layout batch's new M160 test (the hand's tools, the count, Sit out, the changes waiting, the ending's buttons, the
  card's foot) and the `text-centring` skill for the new buttons. The nudges need a player client and aren't in a
  batch yet.

### M161: Starting and keeping conflicts (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m157-m162.md` §3, M161 items 1–7. No page numbers changed. Details in `docs/design/architecture.md`,
"Starting and keeping conflicts (M161)".
- **1. Sides from the map.** The GC's controlled tokens start on the Predator's side and their targets on the Prey's
  (`startRole`); the dialog lists every agent, NPC, vehicle and organization in the world, those given a side first,
  then those on the scene (`sortCandidates`), with a search box (`matchesSearch`).
- **2. The type's own setup in the dialog** (`DIALOG_SETUP`, `dialogSetup`): a chase's Room, a hack's access and
  Security, an approach, an interrogation's force, risk and repeat, a manhunt's radius, authority and notoriety. The
  Lead follows the setup (`leadFollows`) until round 1 is revealed or the GC sets it; the "begins" card posts with the
  first reveal or quick version (`startsNow`, `postBegins`).
- **3.** A "Settle it the quick way" tick opens the quick version at once; a chase that isn't mismatched says so.
- **4. A chase out of a fight.** "Start a chase" on the combat tracker's menu (sides by disposition, `combatSides`) and
  the vehicle sheet's header open the dialog as a chase alongside the combat. A strip under the tracker's header shows
  each conflict alongside the fight (Lead, step, "Your move") with Open.
- **5. Ended and slow conflicts.** Settled ended conflicts leave the tabs for an "Ended" list with Clear all
  (`splitEnded`, `clearEnded`); New Mission clears those with no change waiting (`clearedOnNewMission`); Delete takes a
  group's pairs (`deletedWith`). A round of an hour or more shows its next round's time on the game clock
  (`nextRoundDue`, from `roundStarted`); Next round on a round of a day or more asks before moving the clock
  (`asksClock`, `keepClock`). The GC's note (`note`) shows on the board to them alone.
- **6. A quiet start.** "The Prey doesn't know yet" for a manhunt (`quiet`, `inTheDark`): the Prey's players don't see
  the conflict or control their side, and its cards are whispered to the GC, until Tell the Prey (`tellPrey`).
- **7. The dialog remembers** each type's labels and setup (client setting `conflictLastStart`), with "Same as the last".
- Unit tests: 18,154 before; 18,171 after, all passing (`tests/rules/m161-start.test.js`). `npm run lint` and `npm run
  build` pass. No pack changed. `conflict.smoke.js`'s dialog test reads a candidate's name from the row.
- **Not run (no Foundry in the cloud session):** `tests/foundry/m161-start.smoke.js` (the dialog's search and setup,
  the Lead following it, the begins card at the reveal, Same as the last, a quiet manhunt and Tell the Prey, a chase
  out of a fight and its strip, the ended list and Clear all, a group deleted together, a slow round's clock), the
  layout batch's new M161 test (the dialog, the ended list, the drawer's controls, the combat tracker's strip) and the
  `text-centring` skill for the new buttons.

### M162: The record, undo and teaching (built; smoke-tested since, in full runs to 2026-11-29)
`docs/plans/m157-m162.md` §3, M162 items 1–6. No page numbers changed; the guides' notes (Smash p367, publicity p384,
silhouettes p375, the Room p366) were read in `.extract/pages/` first. Details in `docs/design/architecture.md`, "The
record, undo and teaching (M162)".
- **1. Round history.** `conflict.history` takes each round's Strategies, results, winner, margin, Advantages and the
  Lead from (at the reveal, `roundLead`) and to (`roundRecord`, `withRecord`), written as the Advantages are applied, a
  round has no contest or ends by a Great Escape, and at Next round for a round not yet written. The GC's hand nudge
  once the conflict is under way goes in it too (`withNudge`, clicks in a round folded into one). A strip under the
  board opens any entry; the Lead bar shows which way it last moved (`lastMove`), with an arrow from
  where it was (`lastStep`; it replaced a mark on the starting Lead).
- **2. Undo last step.** The active GM's client keeps the conflicts as they were before reveal, resolve, the Advantages
  and next round, and a group's (`withUndo`, one step deep, with the reveal's secret picks). Undo last step, beside the
  name, restores them after asking, and lists what it can't take back as the step noted it (`noteLeftover`: stress,
  dice, damage cards, conditions, Intel effects, a use spent, money paid, fuel, time, settled cards, and always the
  chat card). Refused across an ending, or once a later step has moved play on (`undoRefusal`); an undone step waits
  for its button (`holdAuto`).
- **3. The story at the end.** The ending card carries the Lead's path, each round, and the winner's Advantages across
  the conflict, most first (`storySections`, `turningAdvantages`).
- **4. Help where the game is.** A "?" opens the GC's Guide or the Player's Guide on Dramatic Conflicts; the picker
  says a repeated Advantage grows; the board's speed (Room), Smash, publicity and silhouettes lines carry a note on
  hover. Both guides' pages say how to read the record, undo and the Strategies window. `npm run overlap` finds
  nothing new.
- **5. My Strategies.** "Strategies" in the agent sheet's header menu opens the hand for a conflict type and role,
  with a vehicle for a chase (`StrategyHand`): a conflict built and never saved (`practiceSides`), read by
  `sideStrategies` as in play, with the agent's computer and covers.
- **6. Keys and narrow windows.** Enter takes the step's main action (`mainAction`, `entersMain`; `data-main` on its
  button) unless a field, button or link has focus. The face-off stacks under 34rem of stage (a container query).
- Unit tests: 18,171 before; 18,222 after, all passing (`tests/rules/m162-record.test.js`). `npm run lint` and `npm run
  build` pass. Packs changed: the two guides' Dramatic Conflicts pages (`npm run pack`).
- **Not run (no Foundry in the cloud session):** `tests/foundry/m162-record.smoke.js` (a round's record and the strip,
  a nudge logged, undo of the reveal and the resolve, refused once ended, the ending card's story, Enter, the "?",
  the agent's Strategies), the layout batch's new M162 test (the title row, the Lead bar's start mark, the strip, the
  stacked face-off, the Strategies window) and the `text-centring` skill for the new buttons and chips.

## Planned: the combat audit (2026-11-25)
Five auditors read the combat system on 2026-11-25: p325–363 against the code, every combat option by whether the fight
applies it, a fight walked click by click, and the combat code for faults. The rules are nearly all there. What's left is
about 25 small rules, a handful of faults in a fight's state, and a good deal of friction at the table. The briefs, the
order and the open questions are in `docs/plans/m149-m156.md`. M149–M156 are built (above).

- **M149: A fight's state.** The round's end played twice, old cards charging Initiative again, statuses and grapples
  that outlive a fight or a token, two hits losing one.
- **M150: Actions and conditions against the book.** One gate for maneuvers, held and paralyzed characters, error
  ranges on action checks, Bull Rush, stance changes, incidental actions, late arrivals.
- **M151: Boxes the system can tick.** Ten asked conditions, and card notes that repeat what's applied.
- **M152: Applying hits.** Players apply their own, the GC's waiting list, undo, fewer save cards.
- **M153: Your turn.** The turn panel, quick attacks, a movement ruler, Press and Delay taken back.
- **M154: Running a crowd.** Group Initiative by default, attacking with a group, passing over those who can't act,
  health at a glance.
- **M155: Conditions at a glance.** The token HUD, tooltips, rounds left.
- **M156: Round and fight bookends, and the dials.** Players' own harm, the wrap-up card, automation settings.

## Planned: the chase and Dramatic Conflict audit (2026-11-26)
Five auditors read p365–390 against the code, the conflict window as played, and the conflict code for faults and for
what a player's client can write. The engine and its 137 Strategies are sound and brainwashing has no gap. Chases have
gaps where they meet vehicles and attacks, a few queries trust the asker, and the window asks a lot of clicks and keeps
no record. The briefs and open questions are in `docs/plans/m157-m162.md`. M157–M162 are built (above).

- **M157: A conflict's state.** Dice a player can mint, prompts skipped after failing, End and Start Chase run twice,
  combats deleted or stepped back, Fade above 7, a seduction's end undone.
- **M158: Chases against the book.** Car against car, moving, out of the chase, several vehicles a side, Ratings that
  follow the vehicle.
- **M159: The other conflicts against the book.** Seize Control, a won system, personal shifts, the quick
  interrogation, dossiers.
- **M160: The round at the table.** Your move, reveal and resolve by themselves, a hand you can read, the winner's
  ending.
- **M161: Starting and keeping conflicts.** Sides from the map, setup in the dialog, a chase out of a fight, ended and
  slow conflicts.
- **M162: The record, undo and teaching.** Round history, undo the last step, help in the window.

> **Two sets of numbers.** The agent file (M148–M154), weapon effects (M155–M163) and the feat tree (M164–M165)
> below were numbered on `develop` while the seventh gap, combat and conflict audits above (M148–M162) were built on
> a branch of their own, so M148–M162 each name two milestones. A milestone cited in code or a brief means the one
> whose subject it's about.

## The agent file: the Modern sheet rebuilt (M148–M154)

The on-hold Modern agent sheet rebuilt around how the game is played, in the ops look. The plan and each milestone's
brief are in `docs/plans/m148-m154-agent-file.md`.

### M148: The look, on a static page (built; Alex approved it at the gate and asked for a paper theme beside it)
- `docs/design/mockups/agent-file.html`: the Field tab drawn without Foundry, under the real stylesheets in
  system.json's order, with an invented agent in our own words: the rail (meters, readouts, action dice, saves,
  conditions, pins), the file card, the attributes, 30 skills with the Trained/All filter and search, four weapon cards,
  the actions row and armor in a line. `?filter=all` and `?edit=1` show every skill and edit mode. `docs/` isn't in a
  release.
- `styles/agent-file.css` (after `modern-sheet.css` in system.json): the sheet's pieces, every rule under
  `.spycraft-agent-modern`, naming no colour. Nothing draws it in Foundry yet: the Modern sheet's window doesn't carry
  `spycraft-ops` until M149.
- `styles/ops.css`: the meter (`spycraft-ops__meter`) and the tile (`spycraft-ops__tile`), and three tokens: the meter's
  `--spycraft-ops-meter-fill` and `--spycraft-ops-meter-glow`, and two deeper stamp inks for a manila card
  (`--spycraft-ops-stamp-card`, `--spycraft-ops-stamp-good`), since the stamp ink was 2.7:1 on it.
- `npm run mockup` (`scripts/mockup-shots.js`): the pictures, into `.smoke/mockups/`, at 920 × 860, 720 × 860 and
  1400 × 900, plus every skill and edit mode at 920. `--fonts <node_modules>` serves Font Awesome and Signika when
  there's no Foundry; `CHROMIUM_PATH` picks the browser.
- `docs/design/ops-style.md`: the agent file is an ops surface; "On a sheet" holds its rules and pieces.
  `tests/ops-style.test.js` checks the new pieces, the scope and the guide.
- One change from the plan: the plan named the tile `spycraft-ops__readout`, which ops.css already uses for a line in
  the terminal's type, so the tile is `spycraft-ops__tile`.
- The paper file (Alex, at the gate): the green terminal stays as one theme, and the same layout on white is the other.
  `spycraft-ops--paper` in `styles/ops.css` is a second set of token values: graphite metal, ink text, steel-blue
  headings, values in ink, ochre for the chosen state, typed numbers, no glows. `styles/agent-file.css` adds the few sheet rules it needs. The
  mock-up takes `?theme=paper`, and `npm run mockup` draws both. Picking the theme per browser is M149's first item.
- A new layout rule (Alex): a field and the controls beside it stand one height. The layout audit's new `field` check
  (`tests/foundry/layout-audit.js`) holds a button, chip or select on a text field's line in a flex row to the field's
  height, within 1px. `npm run mockup` now runs the whole audit on each picture and fails on a finding; both themes
  pass. The audit's armor-line slip (1px) is fixed by trimming `spycraft-ops__fact`'s name and value to their capitals.
- The rule's first sweep: a scan of every template for a field and a boxed control in one row found six that sized
  the control on its own. Each now takes the field's height: the vehicle's upgrade remove button, the Classic NPC
  record's skill delete button (from `--spycraft-row-height`, as its fields are), the conflict window's advantage
  − and +, the builder's steppers, the catalog's filter chips beside a dropdown, and, in the ops look, any button or
  chip in a `spycraft-ops__row` or `spycraft-ops__bar` that holds a field (the Intel Phase bundle and the location
  editor). The rest take Foundry's `--input-height`. Bare icon and link buttons are left out of the check.
- Not run: `npm run overlap` (the book text isn't in this session), and the layout batch in Foundry with the new
  `field` check, which may find windows built before the rule. Run `npm run smoke -- --batch layout` and fix them.

### M149: The frame, the file card and the rail (built; smoke-tested in the agent, classic-sheet, builder, m112-origins, combat, gm-toolkit, rolls, explosives and gear batches, and its own layout and a11y tests)

- **The window.** `ModernAgentSheet` carries `spycraft-ops` and opens at 920 × 860. Its look is the client setting
  `agentFileTheme` (`module/sheets/agent-file-theme.js`): the paper file (`theme-light spycraft-ops--paper`), the
  default (Alex, 2026-11-24), or the terminal (`theme-dark`). It's in Configure Settings and on the GC Toolkit's
  Settings page beside `agentSheet`. The window is born in the look, in place of core's per-document sheet theme, takes
  it again each time it opens, and turns while open when the setting changes. `bootOps` runs as it opens and
  `applyOpsMotion` on every render.
- **Parts and grid.** `rail`, `header`, `tabs`, then a part per tab, with a new **Abilities** tab after the Field. The
  tabs' words come from `spycraft.agent.fileTabs` ("Field" for `main`), so Classic's don't change. The rail is column 1
  across both rows; the card is over the open tab. Under 760px of window the rail is a strip over the card. A new
  agent's start page stands alone, out of the grid.
- **The file card** (`modern/header.hbs`): the photo clipped on, the code name large (the name when there's none, and
  it decodes once as the sheet opens), the name, the class line with Talent and Specialty, the level-earned badge, and
  a stamp: Deceased, Critical (0 wounds or fewer), Pending approval, Freelance or Active. The names are words in play
  and fields in edit mode, both always in the DOM. Off the Field tab the card is one line (code name and class line),
  by a class on the window (`spycraft-file--field`), not a redraw.
- **The rail** (`modern/rail.hbs`): vitality and wounds as meters (wounds alert below half; temporary vitality as a
  second slice), subdual and stress as thin meters toward the next threshold, quiet at 0. Every meter's field and the
  action dice take `+5`, `-7` or `=-3` (`applyDelta`, `module/rules/typed-delta.js`, resolved in
  `ModernAgentSheet._processFormData` before vitality and wounds become damage). Then Defense, Initiative (Surprise in
  its tooltip) with its roll, Speed and DR while armor is worn; the dice tray with a die per starting or held die (a
  count past 8), and Heal vitality, Heal wounds and Boost Defense, the header menu's own handlers; the held bonus dice;
  the saves as tiles that roll; the conditions held, with Add a condition's picker window; and the injuries, their
  heading only when there's one.
- **The Field tab** loses the saves, the combat tiles, the conditions and injuries (now on the rail) and the class
  abilities (now on the Abilities tab). M150 rewrites the rest.
- **Tests.** `tests/rules/typed-delta.test.js`; `tests/templates.test.js` checks the file tabs' words and gives the
  rewritten Modern templates the Classic keyboard rules (actions on buttons, icon-only controls named, nothing pressable
  in a summary). Smoke: `agent.smoke.js` (the look and its switch, reopening in it, the card and its stamp, deltas in
  the meters, the dice tray and its Heal vitality), `layout.smoke.js` (the rail and card in both looks, at 920 and 720,
  in play and edit), `a11y.smoke.js` (the rail and card on the Field tab, both looks, both Foundry schemes; the tab's
  old body is hidden while measured, until M150). The conditions-search test moved to the NPC sheet, which still has
  the search box.
- **Found on the way.** Core gives every `figure` `width: 100%`, which stretched the photo across the card in Foundry
  but not in the mock-up; the mock-up now has core's figure rule too.
- **Already in the tree when M149 started** (uncommitted, not M149's): the Modern sheet off hold, pickable in
  Configure Sheet and through `agentSheet` (M154's first item).
- **Not done.** Dialogs opened through `formDialog`, `askNumber` and the like (Rest, Heal vitality) take the page's
  colour scheme, not the sheet's, so a paper file in a dark Foundry raises dark dialogs; only those given
  `dialogClasses(sheet)` (the condition picker, delete) follow the sheet. (Fixed in M198.)
- **Not run:** `npm run smoke:all`. The layout batch's other failures (the builder, the gear picker, the catalog, the
  Fluid window, the Intel Phase window, the Classic sheets at their minimum widths) are in windows M149 doesn't touch,
  most from the new `field` check; the a11y batch's Classic sheet and feat-tree failures likewise. M164's feat-tree
  test times out in both batches. The `text-centring` measurement on the new buttons, chips, tiles and stamp: within
  0.2px at 1×, 1.25× and 1.5× in both looks.
### M150: The Field tab (built; smoke-tested in the agent, layout and a11y batches)

- **The attributes** (`modern/main.hbs`): six tiles across the top, the modifier big and the score small; a temporary
  score shows its modifier in the temporary colour, the permanent one in the tooltip. The point buy is under them in
  edit mode.
- **The skills as one list** (`spycraft-list`): a mark for a class skill, the name as the roll button filling the row,
  the key attributes, the bonus with its sum, error and threat in its tooltip; Knowledge as the first row. Edit mode
  adds ranks, Misc and the result cap, the skill points and the spending panel. The filter bar: Trained (ranked
  skills, the default once there are ranks) or All, and a search; both outlast a redraw and neither submits. A focus
  skill's row has a count chip, and its known focuses, fortes marked, open under it.
- **The weapons as cards** (`modern/weapon-card.hbs`): the attack button, the name, the mount, then attack, damage,
  error/threat and range; under them the ammunition, the shots as pips up to 12 beside their field, the reloads
  (alert when none are left), Reload and the qualities. Unarmed is the last card; the base attacks are closed under
  the list.
- **Actions:** every stance and action of the class abilities, feats, Talent and Specialty in one row, each saying in its
  tooltip what it is and where it's from; a stance that's on is pressed. Not drawn when there are none.
- **Armor in a line:** DR, Defense, ACP and Speed as labelled readouts; resistances, Notice DC and upgrades in the
  tooltip. Not drawn when nothing is worn.
- **Moved off the Field tab now, not in M152:** the armor table and the vehicles (their weapons as cards) to the Gear tab,
  and the focuses and fortes to the Career tab (`modern/focuses.hbs`; `modern/skills.hbs` is gone), so nothing was
  lost in between. The Request and Gear checks were already on the Gear tab's Reserve panel. M152 still lays those tabs
  out.
- `AgentSheet._onRender` now puts every `<details data-keep-open>` back the way the user left it, whether or not its
  template reads the map. The Classic sheet's templates already read it, so it draws the same.
- **Tests.** `agent.smoke.js`: the Field tab's pieces, the skills filter and search through a redraw, a new agent on All,
  weapon cards with their pips and an attack from one, a stance from the Actions row lighting both copies, the
  vehicles on the Gear tab, the focuses ticked on Career and listed on the Field; the old table tests rewritten to the
  new markup. `layout.smoke.js` audits the Field tab with the rail and card (a firearm, armor, a stance feat, All
  skills) in both looks, at 920 and 720, in play and edit; `a11y.smoke.js` no longer hides the Field tab.
  `tests/templates.test.js` gives `main.hbs` and `weapon-card.hbs` the keyboard rules.

### M151: The Abilities tab (built; smoke-tested in the agent, origins, m112-origins and feats batches, and its own layout and a11y tests)

- **One tab for what the agent can do** (`modern/abilities.hbs`, `ModernAgentSheet#abilitiesContext`), drawn from the
  context the shared panels read, which are left as they are: the class abilities by class, each opening to its text
  (the book's when it's imported) and kept open through redraws, with the class's open-all arrow; the feats by tree, each
  line its name (shown in chat, or opened in edit mode), how it's held and what's wrong with it, opening to its
  description and reminders; the Talent and Specialty with their grants and reminders (edit mode's drop hints where
  there's none); and the weapon proficiencies, as pills in play (a forte in amber) and ticks in edit mode. Every row's
  stances and actions sit under it, the same buttons as the Field tab's Actions row (`modern/action-button.hbs`, now
  shared by both). The Career tab no longer draws the origin, proficiencies or feats, so each is on the sheet once.
- **Search:** a field over the tab that hides the rows that don't match, and the groups and sections left empty, says
  when nothing does, never submits, and outlasts a redraw. An empty section isn't drawn in play; a new agent's tab says
  it has nothing yet.
- **Tests.** `agent.smoke.js`: a Soldier 10 with a Talent, two feats and two proficiencies lists each ability and feat
  once and none of them on Career; an ability opened stays open through a redraw; a feat's stance works from its row;
  the search hides rows and emptied sections and is kept through a redraw; a new agent's tab is empty in play and shows
  the drop hints and ticks in edit mode. The origin, feat-prerequisite, lapsed-feat and proficiency tests moved to the
  Abilities tab. `layout.smoke.js` audits the tab in both looks, at 920 and 720, in play and edit, with a fold of each kind
  open; `a11y.smoke.js` measures it beside the Field tab. `tests/templates.test.js` gives `action-button.hbs` the keyboard
  rules.
- **Found on the way, on the Field tab too.** The a11y test, which now reaches its pressing checks, found names, ticks,
  the class arrow, Add a feat, the point buy's summary and the shots field under 24px to press; each is 24px now. The open
  tab clipped focus rings at its edge by 1px, so it takes 3px of room as Classic's does, and a tick shows a ring. The
  layout test found the skill and armor names 1.2–1.3px off their readouts; the names and the list's readouts are now
  trimmed to their capitals. The `text-centring` measurement on the Field and Abilities tabs, both looks, play and edit:
  within 0.6px at 1×, 1.25× and 1.5×.
- **Not run:** `npm run smoke:all`. The layout and a11y batches' other failures are in windows M151 doesn't touch, as
  M149 lists (the builder, gear picker, catalog, ledger, Intel Phase, Transmit dialog, Fluid window, Classic sheets), and
  M164's feat-tree test times out in both.

### M152: Gear, Dossier, Wealth, Career, Notes (built; smoke-tested in the agent, layout, a11y, gear, m120-gear-picks, m121-vehicles, vehicles, builder, building, m58-skills, m47-subplots, m139-subplots, talk, gc, explosives, wealth, classic-sheet, origins, feats and 13 more Gear-tab batches)

- **The shared panels under the look.** On the file a shared panel (`templates/actor/agent/panels/`) has no box and its
  heading is a section head over a rule, as on the Field tab; a subheading is a dim group head; every table has the light
  caption line and hairline rows; a panel's plain buttons (Sell, Call, Give up) take the look's plate; hints, Common
  Items' rows and the notes read in the body's words. No Classic ink head reaches the file: each is scoped to
  `.spycraft-classic` or `.spycraft-agent-classic`. The list is in `docs/design/architecture.md` and the guide.
- **Gear** (`modern/gear.hbs`, `ModernAgentSheet#gearTabContext`): the Request and Gear checks as tiles and the load
  carried as a meter toward a Light load's top (p220) over the tab; the mission's gear; the Gear Picks, the armor table
  and the vehicles with their weapons as cards; then the Reserve, Common Items, Possessions, carrying capacity and
  inventory, each closed until opened, with its count in its summary, and kept as left. A gear row's line holds its
  picture, name, draw and drop, Caliber and worn and carried ticks. In play its `⋮` opens core's context menu (Edit,
  Delete, where it came from); edit mode shows its source dropdown and Delete instead. An empty group isn't drawn in
  play.
- **Career** (`modern/career.hbs`): the classes with Level up and Gain a level, then the Career Levels; the focuses and
  fortes in edit mode only.
- **Dossier** (`modern/dossier.hbs`): the profile typed on a manila card, its fields lines on the card's rule; the
  Subplots and contacts as list rows holding their buttons; an empty list isn't drawn in play.
- **Wealth and Notes:** restyled. The notes are a well edged like a field, in both looks, reading and editing.
- **`styles/modern-sheet.css` retired.** What the file still used moved into `styles/agent-file.css`; the file is out
  of `system.json` and the mock-up. Nothing in it styled an NPC, vehicle or organization sheet.
- **Changed from the plan, for Alex:**
  - The Gear Picks are a closed fold under the Mission Gear, not an open panel, and the top row has no "Open gear
    picks" button: the panel is on the tab already, and it's read as a mission starts, not every round.
  - The point buy and the skill-point spending stay on the Field tab in edit mode (where M150 put them, beside what
    they change), not on Career: drawn twice, every field's name would be in the form twice.
- **Found on the way.** The file's boot (`bootOps`) numbered every panel on the sheet, hidden tabs too, so a tab opened
  in the first two seconds sat blank, its panels waiting their turn at opacity 0. Only the rail and the open tab's panels
  are put in order now.
- **Tests.** `agent.smoke.js`: the Gear tab's checks first over the tab, its load meter, the folds closed and kept open
  through a redraw, empty groups hidden in play and shown in edit mode, a row's menu setting where an item came from,
  and Career's focuses in edit mode only. `layout.smoke.js` audits the Gear, Dossier, Wealth, Career and Notes tabs in
  both looks, at 920 and 720, in play and edit, every fold open. `tests/templates.test.js` gives `gear.hbs`,
  `career.hbs` and `dossier.hbs` the keyboard rules; `tests/ops-style.test.js` names the new pieces. `gear.smoke.js` opens the Gear tab's folds where it opens the tab, since it reads what a player reads in them.
- **The `text-centring` measurement** on the Gear, Dossier, Wealth and Career tabs, both looks, play and edit: chips within 1px and icon rows within 0.5px at 1×, 1.25× and 1.5×.
- **Not run:** `npm run smoke:all`. The layout and a11y batches' other failures are the ones M149 and M151 list, in windows M152 doesn't touch (the Classic sheets, the builder and its feat tree and gear picker, the catalog, the ledger, the Intel Phase window, the Fluid window).

### M153: Pins (built; smoke-tested in the agent, layout and a11y batches)

- **Data.** `system.pins` on the agent: `{ kind, ref }`, a skill's key (or `knowledge`), a weapon's id, or a stance's or
  action's rule ref, in the order pinned, at most 12. `module/rules/pins.js` (`togglePin`, `prunePins`, the cap) with
  `tests/rules/pins.test.js`. The sheet leaves out a pin whose target isn't drawn as it draws, without writing. A pin or
  unpin keeps those, so an action shown only while a status is held gets its pin back with the status; it drops only a
  deleted item's pin, and the others not drawn give up their places only when the rail is full. A pin dropped on the
  rail goes on only when it's this agent's own: another agent's weapon is copied here as any dropped item is.
- **On the sheet.** A pin toggle (`modern/pin-toggle.hbs`, `aria-pressed`, named for what it pins) on every skill row and
  Knowledge, every weapon card (a vehicle's on the Gear tab too) and every button on the Field tab's Actions row; hidden
  until its row is hovered or holds the focus, always shown and amber while on. Owners only. The rail's Pins section at
  its foot: each pin a one-line button that rolls the skill, attacks with the weapon or takes the action, its readout at
  the right (the bonus, the attack, an action's uses), a stance pressed while it's on, and its pin to take it off; "4 of
  12" in the head. An owner with no pins sees a well that says how to pin; an observer sees nothing. The narrow strip
  keeps the pins and drops the empty well. Dragging a skill row or a weapon card onto the rail pins it too (a weapon's
  drag carries core's Item data, so it still drops on the hotbar). Trained shows a pinned skill without ranks.
- **Changed from the plan, for Alex:**
  - No gear row has a use to pin (a gear row only opens, draws or drops), so gear rows have no pin; weapons do, as cards.
  - A skill row had no width for a 24px toggle beside a focus count (the Drive row's name fell under a full press), so
    in a skill row the toggle takes the class-skill mark's place: the dot shows until the row is hovered or focused, and
    a pinned row shows its pin in the dot's place. The dot's words stay for a screen reader.
  - A weapon card's title grows by the toggle's width, so in the terminal look the numbers go under the name rather than
    cut it short.
- **Found on the way.** M150's skills-list test changed vitality with `system.vitality.value`, which isn't stored (the
  damage is), so the update changed nothing and its redraw timed out; it uses `healthUpdate` now.
- **Tests.** `agent.smoke.js`: a skill pinned by its toggle shows under Trained without ranks and rolls from the rail; a
  weapon dragged onto the rail attacks from it; a stance pinned from the Actions row is taken and left from the rail and
  shows pressed there; a deleted weapon's pin isn't drawn and the next toggle drops it; unpinning from the rail; no
  thirteenth pin; a pin not drawn kept through a toggle and given up for a thirteenth; another agent's weapon dropped on
  the rail copied, not pinned. `layout.smoke.js` draws the rail with a skill, a weapon and a stance pinned, both looks, 920 and 720,
  play and edit. `tests/templates.test.js` gives `pin-toggle.hbs` the keyboard rules.
- **The `text-centring` measurement** on the rail with pins of each kind and the Field tab, both looks, play and edit:
  the pins within 0.1px, everything measured within 0.5px, at 1×, 1.25× and 1.5×.
- **Not run:** `npm run smoke:all`. The layout and a11y batches' other failures are the ones M149–M152 list, in windows
  M153 doesn't touch.

## Planned: weapon animations and effects (M155–M163)

An audit of the JB2A weapon animations against Automated Animations 7, Sequencer 10, the free JB2A and what Cyberpunk
RED's players get (2026-11-24). The findings and each milestone's brief are in `docs/plans/m155-m163-weapon-effects.md`.
M155–M159 and M161–M163 are built and smoke-tested (2026-11-28, Automated Animations 7.1.0, Sequencer 4.2.3,
JB2A_DnD5e 0.9.3); M160 (sound) is dropped.

- **M155:** fix what's there: entries in A-A 7's shape and updatable, our own "animate on damage" setting, misses that
  miss. Built; see below.
- **M156:** the right animation for each weapon: new kinds, grenades by what they do, shot against slug, rockets.
  Built; see below.
- **M157:** blasts, cones and things that land, through a small Sequencer layer of our own; what a blast leaves behind.
  Built; see below.
- **M158:** muzzle flash, impact, token movement, and marks for critical hits and errors. Built; see below.
- **M159:** ammunition that changes the look. Built after M163; see below.
- **M160:** sound. Dropped (Alex, 2026-11-28: not enough use to justify it). The system plays no sounds; a GC can
  add them through Automated Animations' own sound options.
- **M161:** the GC's settings, the welcome card and a wiki page. Built; see below.
- **M162:** everything else that could animate. Built (all seven rows); see below.
- **M163:** attacks without Automated Animations, through Sequencer and a JB2A alone; built after M158. Both setups are
  supported (Alex, 2026-11-24). Built; see below.

### M155: Fix what's there (built; smoke-tested 2026-11-28, see below)

- **Entries in A-A 7's shape.** `entry()` in `module/rules/animation-preset.js` gives each entry exactly the keys
  Automated Animations 7.0.0's data models have (`src/data/entries.js`, `fields.js`): `isReturning`, empty strings
  for unset text, `playWhen: "0"`, `advanced`, `motion`, `screenShake`, the tint keys, lower-case colours and
  levels3d cut to the schema. A burst's shots keep 250 ms between them (A-A 7's default of 1 ms would fire them as
  one). The unit test holds the key lists, read from A-A 7.0.0.
- **Entries that can be updated.** `mergeMenus` is gone. `installAnimationPreset` reads each menu with `getMenu`,
  plans with `planPresetUpdate` and writes with `setMenu`. Each entry is stamped with a hash of what it plays
  (`entryHash`, after A-A's `readEntry`). A newer `PRESET_VERSION` replaces the system's older entries whose hash
  still matches and keeps their ids. Version 1's entries carry no hash, so they're compared with
  `module/rules/animation-preset-v1.js`, version 1's builder frozen. Edited, home-made and deleted entries are kept
  as they are. The record is a new world setting, `animationEntries: {version, labels}`, built once from version 1's
  `animationPreset` number (`installedPreset`). `PRESET_VERSION` is 2.
- **No false install.** With A-A's menus at a version other than `AA_SCHEMA_VERSION` (5), one warning is logged and
  nothing is added or recorded.
- **The free JB2A's paths.** `tests/fixtures/jb2a-free-paths.json`: JB2A_DnD5e 0.9.4's 1,343 paths folded to 1,105.
  A test checks every custom path the entries name (today the flamethrower's fire jet). `docs/testing.md` has the
  refresh line.
- **"Animate weapons on"**, a world setting (`animateOn`: "attack" or "damage"), takes the place of A-A's
  "Play on damage", which A-A registers only for sfrpg and sw5e.
- **Misses miss.** `play` passes `playOnMiss: true` and `hitTargets`. `hitUuids` reads the card: the target when it
  succeeded, each Strafe target its result beat. A held check, a delayed attack's note and Cover Fire count as hits.
  A flurry's and a split trick's extra attacks each animate against their own card and target. Before, the first card
  animated alone.
- Not run here: this was built in a cloud session with no Foundry. Three smoke tests were added to
  `tests/foundry/animations.smoke.js`: strict validation of every entry, a version 1 upgrade, and a miss. Nothing in
  the batch has run against A-A 7. Run it before calling M155 smoke-tested:
  `npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e`.

### M156: The right animation for each weapon (built; smoke-tested 2026-11-28, see below)

- **The catalogue.** `module/rules/effect-catalogue.js` holds one row per kind (43 now): the A-A database pick for
  the free JB2A and, where it has better, the Patreon one; a custom Sequencer path where neither database has the
  look, with a fallback; the free JB2A's Sequencer path for the same look, for M163; what lands where a charge goes
  off; and a melee weapon's throw. `animation-preset.js` builds the A-A entries from it. `PRESET_VERSION` is 3.
- **New kinds:** dart (blowgun, dart, the two dart guns: the Patreon dart, the free bolt), crossbow (bolt), rock
  (the free boulder toss, the Patreon boulder), boomerang (returns: the Patreon chakram, the free dagger), javelin
  and atlatl, throwing axe, spray (a short cone, tinted), stun gun (static on the target), garrote (a small mark on
  the target), chainsaw (a slash three times), scythe, whip (a swing's trail with no weapon in it).
- **`system.animation`**, a new weapon field, names a kind where the category can't. It's set in `packs/src` on 22
  weapons and one premade's copy, and like `rules` it's written only where set: the packs test allows it, checks it
  names a kind, and a re-parse keeps it. A key that names no kind is ignored.
- **Grenades by what they do**, from data: fire is incendiary (a Molotov for `MG`), a flash is a flash/bang, the
  Smoke quality is smoke, else fragmentation, or a pipe bomb for `MG`. Tear gas has no data that says so and is
  keyed `gasGrenade`. Concussion grenades look like fragmentation ones. Each lands differently (an explosion, a
  blue flash, a smoke puff, a fire burst); M157 draws the blast itself.
- **Shot against slug.** The round decides (`effects.shot`, module/rules/ammo.js), passed from `roll.js` to
  `animationNames(system, { shot })`. Shot is four small rounds with `randomOffset`; a slug is one heavy round.
- **Rockets and missiles** fly as `jb2a.throwable.launch.missile.01.blue`, falling back on the fire bolt when the
  installed JB2A lacks it (`hasPath`, checked at install with `Sequencer.Database.entryExists`). The flamethrower's
  fire jet falls back the same way.
- **Melee switch:** `"custom"` with a real throw for a knife (and an axe, hammer or spear on Patreon), `"off"` for the
  rest.
- **Tests:** every category and sub-category pair in the packs against a hand list (a new pair fails), the keyed
  weapons, grenades and bombs by name, shot and slug, the melee switch, the fallbacks, and every row's and custom
  path against the free JB2A fixture.
- **Looks to check by eye:** the spray's cone stretched to the target, the garrote's mark, the chainsaw's slash and
  the whip's trail are best guesses from the free JB2A's list; no Foundry ran.
- Not run here: two smoke tests were added to `tests/foundry/animations.smoke.js` (a Molotov and a blowgun, a
  shotgun's shot). Run the animations batch with its modules.

### M157: Blasts, cones and things that land (built; smoke-tested 2026-11-28, see below)

- **The layer.** `module/actions/effects.js` is the only code that uses Sequencer: `projectile`, `burst`, `cone`,
  `mark` and `linger`, in pixels and squares, behind Sequencer and a JB2A module (not A-A). What plays is data in
  `module/rules/effect-catalogue.js` (`BLAST_LOOKS`, `CONE_LOOKS`, `LINGER_LOOKS`, and pure helpers for sizes and
  points), every path checked against the free JB2A's list.
- **A charge thrown at a square** flies from the thrower to the spot (`animateThrow`), as its kind's projectile.
- **The blast goes off where its Region goes down.** `placeArea` flags each blast, cluster and cone Region with its
  look and its dice's highest roll, and every client plays it on `createRegion`, for itself: an explosion, a
  fireball, a flash/bang's flash, or a cluster's bomblets, at Ground Zero and sized to its rings. A deviated miss
  bounces from where it was aimed first, as the weapon it was. Every caller of `placeArea` and `placeBlast` gets it
  (demolition, traps, the GC's explosion hazard, set charges). A Region moved later doesn't play again.
- **Scale by damage:** small to 40 at most, large to 60, huge past that; large and huge shake the screen, huge leaves
  scorched earth for a few seconds.
- **Cones:** a beehive round's or a directional mine's cone sprays 7 rounds across its 90°, and a fire cone plays one
  jet, along the Region's rotation and length.
- **Shake, with a way out:** a client setting, "Shake and Flash for Blasts" (`effectsMotion`), and Foundry's
  photosensitive mode whatever it says, turn the shake off and show a flash/bang as smoke. Every client plays the
  blast for itself so each viewer's choice holds.
- **Suppressive Fire and a Strafe's empty squares:** Suppressive Fire's 5 rounds fly into its square, spread over it;
  a Strafe's rounds fly into each empty square between its targets (`strafeGaps`), while A-A plays the targets.
- **What's left behind:** fire loops flames in each square, smoke a plume and gas a tinted fog across its cloud,
  persisted by the active GM and named after the Region; replayed when a fire spreads or a cloud grows, ended when
  the Region goes (and on `canvasReady` for one deleted while no GM was on). A smoke or gas cloud puffs as it's
  released. A world setting, "Animate Fire, Smoke and Gas" (`lingeringEffects`, on by default), turns them off.
- **A-A's entries, preset version 4:** no entry explodes on arrival any more, since the blast is drawn where its
  Region goes down and would otherwise go off twice. The rows keep what a charge lets out for M163. The Explosive
  entry is a detonator's small flash.
- **Skipped from the brief, with the reason:**
  - The flamethrower's A-A entry stays a fire jet. A flamethrower attacks a character or a square, and a hit burns
    everything in that square (p315); no flamethrower attack makes a cone Region, so there's no cone to play and the
    jet is the right picture.
  - Lingering effects aren't masked to the Region's shape: whether Sequencer 10 masks to a Region wasn't checked.
    Fire is drawn square by square and a cloud as its circle, which match the shapes the system makes.
  - A mortar shell's hang time: JB2A's throw and launch files carry their own arcs; no extra delay was added.
- **Tests:** `tests/rules/effect-catalogue.test.js` (scale, looks, reach, cone points, scatter, Strafe gaps, linger
  spots, every path in the free JB2A), `tests/effects.test.js` (a fake `Sequence` records each verb, the calm viewer,
  the hop, the hooks: a blast plays once and not when moved, a cloud puffs and lingers until deleted, the GM-only
  linger), and `tests/animations.test.js` (throws, zones and sweeps).
- Not run here: six smoke tests were added to `tests/foundry/animations.smoke.js` under "weapon effects", which need
  Sequencer and a JB2A only (a throw to a square, a blast and its move, scorched earth, a cone, Suppressive Fire,
  fire's flames). They read `Sequencer.EffectManager.effects`. Run the batch with its modules, and once more without
  `autoanimations`: `npm run smoke -- --batch animations --modules sequencer,socketlib,JB2A_DnD5e`.
- **Looks to check by eye:** blast sizes against the shading (JB2A's explosion files don't fill their frames), the
  shake's strength, the cone spray, the gas tint, and the flames' density on a big fire.

### M155–M157 smoke-tested, with what the first run found (2026-11-28)

The animations batch ran for the first time on a machine with the modules (Automated Animations 7.1.0, Sequencer
4.2.3, socketlib 1.1.4, JB2A_DnD5e 0.9.3), with and without A-A. At first 12 of 15 tests failed. Fixed:

- **A-A 7.1.0 has no `getMenu`, `setMenu` or `DataModels`** (the audit read a different A-A 7 API). The install threw
  on `getMenu`, so no "Spycraft" entry ever reached the menus. `aaMenus` (`module/actions/animations.js`) now reads
  and writes each menu as A-A's own `aaAutorec-<menu>` setting where the newer API is missing, giving each new entry a
  UUIDv4 id, which A-A's settings require. The strict-validation smoke test checks the stored entries' hashes instead
  where there are no data models.
- **The install ran before JB2A had loaded Sequencer's database**, so `entryExists` said no to every custom path and
  the rows fell back (or, the other way, a path the installed JB2A lacks was kept). It waits up to 10 s for the
  database now (`installedPath`). The whip's `jb2a.melee_attack.03.trail.01.01.blueyellow`, in the free fixture
  (0.9.4), isn't in 0.9.3, so it falls back to the mace there.
- Test fixes: targeting before the tokens' arrows were drawn (`tokensDrawn`), the shotgun test needing an agent's
  loaded round (it passes `shot` now), and `effectsDuring` stopping in the gap between one effect and the next.
- Seen once and not again: Sequencer's "Cannot set properties of null (setting 'volume')", logged when an effect is
  torn down while it's still loading (the shotgun's four quick rounds).
- Result: 15 of 15 with A-A, 7 of 7 without (`--modules sequencer,socketlib,JB2A_DnD5e`).

### M158: Flash, impact and movement (built; smoke-tested 2026-11-28)

- **Played by the system's own layer in both setups, not through A-A's entries** (a departure from the brief): A-A
  7.1's source section can't turn toward the target, its target section plays on a miss too, and it has no token
  movement; Sequencer 4.2.3 has no `MotionManager` either. So no preset version was needed and no "…, suppressed"
  entries ship. `attackExtras` (`module/rules/effect-catalogue.js`) says what each kind gets.
- **Muzzle flash** (`flash`): `jb2a.muzzle_flash.single.01.yellow` at the barrel's end (`barrelPoint`, the edge of the
  shooter's token toward the target), turned toward it, once a round of a burst or a machine gun's three, on every
  firearm kind. None when a suppressor is fitted or built in: `suppressorFitted` (`module/actions/weapon-quirks.js`,
  an intact suppressor upgrade installed in the gun, or the `suppressed` quirk), passed from `roll.js` and Cover Fire.
- **Impact** (`impact`): `jb2a.impact.010.orange`, small, on each target a firearm hit, as the round lands; a miss
  gets none.
- **Movement** (`move`, `MOTIONS`, `motionOffset`): a long gun or heavy weapon recoils, a melee weapon or a blow lunges
  and a target hit shakes, by about a tenth of a square. Only the token's picture moves, on each client (the system's
  socket, `system.<id>`, tells the others), so nothing that watches token movement sees it. A calm viewer ("Shake and
  Flash for Blasts" off, or photosensitive mode) sees none.
- **Marks** (`module/actions/attack-marks.js`): activating a critical hit on an attack card marks the targets it hit
  with `jb2a.ui.critical.red`; activating an error marks the attacker with `jb2a.ui.critical_miss.red`. Found by the
  card's outcome before and after each update (`newMarks`), played by the client that made it. A world setting, "Mark
  Critical Hits and Errors" (`effectMarks`, on), turns them off; it's on the GC Toolkit's Settings page.
- **Tests:** `tests/rules/effect-catalogue.test.js` (paths in the free JB2A, extras by kind and suppressor, barrel,
  motion offsets, marks), `tests/effects.test.js` (flash, impact, move with a hand-stepped ticker and the calm viewer),
  `tests/animations.test.js` (what an attack asks for). Smoke, `animations.smoke.js` "weapon effects": a pistol's flash
  and strike, none through a fitted suppressor or on a miss, a lunge that moves the picture and not the token, a
  critical's mark and an error's.
- **Looks to check by eye:** the flash's anchor and size at the barrel, the impact file, how far and fast the recoil,
  lunge and shake go.

### M163: Attacks without Automated Animations (built; smoke-tested 2026-11-28)

- **Who plays** (`play`, `module/actions/animations.js`): A-A when it's active; else, with Sequencer and a JB2A, the
  system's own layer; else nothing. Never both. The flash, impact, movement and marks (M158) and everything M157 draws
  are the system's in either setup.
- **From the same rows** (`ownLook`, `module/rules/effect-catalogue.js`): each kind's free Sequencer path, or where the
  installed JB2A lacks it a fallback it has (`PATH_FALLBACKS`, then one per menu), the row's options (a burst's or
  machine gun's repeats, shot's `randomOffset`, the spray's tint) and a knife's throw (`thrownPath`).
- **Ranged** (`shot`, `module/actions/effects.js`): a projectile stretched from the attacker to each target, once a
  round (a burst's rounds up to 6, else the row's repeat), mirrored at random, past a target it missed (`missed()`).
- **Melee** (`swing`): read from A-A 7.1.0's `meleeAnimation`: the swing at the attacker turned toward a target in
  reach, anchored at 0.4, sized by the attacker's token (its width in squares × 5); past reach (`squaresBetween`
  against 1 + reach) a knife is thrown and anything else swings toward the target (`moveTowards`).
- **On the token** (`onToken`): a stun gun's static, a garrote's mark.
- **Skipped, with the reason:** a launched or thrown charge's explosion at the target (the rows' `secondary`): every
  kind that has one makes a blast area, which M157 already draws where its Region goes down, so it would go off twice.
- **What the GC loses without A-A, and the escape hatch:** no menu to change one weapon's or one kind's look, and a
  weapon's own A-A settings are ignored. A weapon's sheet has an "Animates as" select (`system.animation`, M156), blank
  for its category's kind or any kind named; it works in both setups (with A-A, an entry for the weapon's name still
  wins).
- **Tests:** unit, `tests/animations.test.js` (who plays, never both; bullets with misses and repeats; a thrown grenade
  at a token; a knife in reach with its throw; unarmed; a stun gun), `tests/effects.test.js` (the verbs against a fake
  `Sequence`), `tests/rules/effect-catalogue.test.js` (every kind's look and fallback in the free JB2A). Smoke:
  `animations.smoke.js` "attacks without Automated Animations", which runs only with A-A off (a pistol with its flash,
  a knife and a blow, a miss, a burst). `docs/testing.md` has both runs.

### M159: Ammunition (built; smoke-tested 2026-11-28)

- **By round, not by name** (`AMMO_LOOKS`, `ammoLook`, `module/rules/effect-catalogue.js`): the round loaded's
  `AMMO_KINDS` key (module/rules/ammo.js `ammoProfile`), passed from `roll.js` as `ammo`. Only rounds Special
  Ammunition lists (p322–323, each checked on its page): tracer (p323) a bright blue track; flechette (p322) a spread
  of small rounds; shot and rock salt (p323) the shotgun's spray, which M156's `shot` flag folds into; armor-piercing
  incendiary (p322) a small fire where it hits; armor-piercing, APDS and sabot (p322–323) sparks; non-lethal (p323) a
  blue strike, not an orange one; a blank (p322, "no projectile") its flash and nothing else; illumination (p323) a
  light hanging over the target for 6 seconds, from a launcher too. Any other round looks like ball (FMJ). Only a gun's
  rounds change its look.
- **A-A's entries, preset version 5:** "Spycraft Tracer Round" and "Spycraft Flechette Round" (new rows `tracerRound`,
  `flechetteRound`). The round's entry goes in `extraNames` ahead of the kind's, not in `overrideNames` as the brief
  said: A-A tries `overrideNames` before the weapon's own name, so a GC's entry for the weapon would lose to the round;
  after it, it wins, which is what the brief wanted. The strikes, the blank and the flare are the system's (M158's
  layer), so they look the same in both setups; without A-A the round's kind plays (M163).
- **Not added:** a dart or tranquilizer round (the ammunition lists have none; dart guns already animate as darts,
  M156).
- **Tests:** `tests/rules/effect-catalogue.test.js` (every look names an `AMMO_KINDS` round and a free JB2A path; by
  round; not for a bow), `tests/rules/animation-preset.test.js` (names, the tracer's entry), `tests/animations.test.js`
  (A-A told the tracer's entry, the tracer's track without A-A, an incendiary's fire, a blank's flash alone). Smoke: a
  tracer's track against ball, in both setups.
- **Looks to check by eye:** the tracer's blue bullet, the spark and fire strikes, and the flare's light.

### M161: The GC's controls, and the wiki (built; smoke-tested 2026-11-28)

- **"Weapon effects"** is the GC Toolkit Settings page's group (it was "Animations and effects"): "Animate weapons
  on", "Animate Fire, Smoke and Gas", "Mark Critical Hits and Errors" (M158), and a button, **Reset the System's
  Automated Animations Entries** (a registered settings menu, `animationResetMenu`, also in Foundry's Configure
  Settings). It asks, then puts every "Spycraft …" entry back as shipped, edited or deleted ones too, keeping each
  one's id, and leaves the GC's own entries (`planPresetReset`, `resetAnimationEntries`). "Shake and Flash for Blasts"
  stays under This browser, since it's each player's.
- **No sound** (M160 is dropped): no sound setting or slot.
- **The welcome card** (`module/rules/recommended-modules.js`): Automated Animations and socketlib are `optional` now.
  The animations row reads "Needs Sequencer, JB2A" without them, "Working (add Automated Animations, socketlib to edit
  them in its menus)" with them alone, and "Working" with all four; its text says what each level gives.
- **`wiki/Weapon-Animations.md`** (in the sidebar): what plays when, the modules at each level, free against Patreon
  JB2A, changing one weapon (its "Animates as" select, A-A's item button, an entry by its name) or a whole kind (the
  "Spycraft …" entries, the reset), what's lost without A-A, and the settings that turn pieces off.
- **Tests:** `tests/rules/recommended-modules.test.js` (the three levels), `tests/rules/animation-preset.test.js`
  (`planPresetReset`), `animations.smoke.js` (a reset puts back an edited and a deleted entry), `welcome.smoke.js`
  (the tag at each level). The layout batch drew the Settings page and the weapon sheet's new select.

### M162: Everything else that could animate (built; smoke-tested 2026-11-28)

All seven rows (Alex, 2026-11-28), through the system's own layer, so they play with Automated Animations or
without: `module/actions/table-effects.js`, its looks in `module/rules/effect-catalogue.js`.

- **Healing:** a patient whose vitality, wounds, subdual or stress went down glows (`jb2a.healing_generic`), from
  `healTracks` (First Aid, p144; medkits and gadgets; a strike that heals) and First Aid's scene damage healed.
- **Stunned:** dizzy stars while the token is stunned (p344), which is how a flash/bang's bang (p336) and a blast's
  failed Fortitude save (p338) leave it.
- **On fire:** flames on the token while it's burning (p339).
- **Gadget attacks by damage type** (the Attack Mechanism, p281): laser fires `jb2a.lasershot.red`, electric
  `jb2a.electric_arc.01`, any other type a round. New kinds `laser` and `electric`, with A-A entries ("Spycraft Laser",
  "Spycraft Electric Arc"); preset version 6.
- **Vehicles:** a vehicle's hit as an item (each failed Damage save, p226, a collision's or crash's too, p336–337,
  p367) bursts on it; one that becomes destroyed blows up, and smoke rises from the wreck until it's repaired or the
  token goes (under "Animate Fire, Smoke and Gas").
- **A set charge's countdown** (p314–315): a light blinks red on a timed charge's square while it's armed, for the GMs
  and whoever owns the character who set it (Sequencer's `forUsers`); it goes out once the charge goes off, is
  disarmed or its card is deleted. Under "Mark Critical Hits and Errors".
- **The ground cracks** where a character lands from a fall on something hard (p338; not into water) and beside one
  who breaks scenery with a Smash (p118, p226, a door included, Table 4.8).
- **What lasts** (the conditions, the wreck, the charge) is the active GM's, named (`<system id>-last-…`), started or
  ended as an effect, a token, a vehicle or a charge card changes, and put right on `canvasReady` and when a fight is
  deleted. The conditions and the wreck are persisted on their token. The charge's light isn't persisted: in the
  smoke batch Sequencer 4.2.3 made no persisted effect at a point once others had come and gone, though it did alone,
  so it plays for up to an hour and the GM's next scene draw starts it again. A token's condition effects wait 150 ms
  for its statuses to settle, since a status arrives as several effect changes in a row. It goes with its token. A new world setting, "Animate Conditions on
  Tokens" (`conditionEffects`, on), turns the stars and flames off.
- **Tests:** `tests/rules/effect-catalogue.test.js` (paths in the free JB2A, the conditions shown, a vehicle's hit
  and destruction, when a charge blinks), `tests/rules/animation-preset.test.js` (a gadget's kind by damage type).
  Smoke, `animations.smoke.js` "everything else that animates": a heal's glow, stars and flames that end with the stun
  and with the token, a gadget's laser and arc (A-A's entry with A-A), a vehicle's hit, wreck smoke and its clearing, a
  timed charge's light going out when it goes off, the ground crack.
- **Looks to check by eye:** the stars' and flames' size on a token, the wreck's smoke, the charge light's red, the
  crack's size.

**The queries batch's Reflex save test** ("the player boosts their Reflex save against the GM's blast") failed when
the agent's random Reflex save passed: since M152 a passed save is folded into the area card and posts no card to
boost. It now rolls the saves with a 3, so the save fails and its card comes; it then passed 5 of 5 runs alone with
the attack marks on.

The test-macros check that McGunz carries every animated kind skips a round's look (`round: true` rows, M159), and
the macro gives him an Attack Mechanism's laser and electric attack (no compendium weapon is one).

## The feat tree view (M164–M165)
The briefs are in `docs/plans/m164-m165-feat-tree.md`.

### M164: The feat graph, and a tree view in the builder (built; smoke-tested since, in full runs to 2026-11-29)

- **The graph** (`module/rules/feat-tree.js`, pure). `featGraph` joins feats by the feats their prerequisites name; a
  feat inside an "or" is a dashed link, and every other term (BAB, ranks, "2 Unarmed Combat feats", the chosen Basic
  Skill feat, a name that isn't a feat) stays on the feat as a gate, a line of words. `featNamed` in
  `prerequisites.js` resolves a term's feat, dropping "(any)" and falling back to the bare feat of an option name.
  `featPath` gives every feat a feat rests on and opens.
- **The layout.** `layoutFeatTree` lays one tree out as bands, one per connected group of its feats: a feat one column
  right of its deepest parent, rows by the parents' average row then by name, a parent from another tree as a stub one
  column left of its child (the band shifting right for it), bands largest first, and the feats with no links A to Z
  in a grid under them. `nodeState` reads taken, available, can't tell or locked from the table's own check.
- **In the builder.** A List/Tree switch heads the Feats step's Add feat panel, remembered per player in a client
  setting (`featView`, default list: Q1's default). The tree view replaces the tree select with a tab per tree, each
  counting feats taken and open, and shows the tree chosen, else the first an open bonus slot takes, else Basic
  Combat. Level-up uses the same step, so it has the view too.
- **One set of rows.** The feat table's rows now carry every term's status (`terms`) and whether some can't be checked
  (`unknown`), and the tree view is built from those same rows (`featTreeContext`, `module/apps/feat-tree-view.js`), so
  boosts, Intense Study and campaign qualities reach both views alike. The graph is read once with the catalog.
- **Nodes and the panel.** A node is a button: its state icon, its name, and its gates with each unmet one in red.
  A click selects it and fills the detail panel (its terms marked met, unmet or can't tell, the feats it rests on and
  opens as jumps, the pack's own description, and the table's Select, Selected and Take again buttons). Taking stays a
  second press (Q2's default). A stub, or a jump to another tree's feat, switches tree and selects it.
- **Connectors and tracing** are done in place: one inert SVG per band, drawn from the nodes' own boxes after render
  and again on resize or once fonts load (`drawConnectors`, `activateFeatTree`); hovering or focusing a node marks its
  whole path and dims the rest. The search box and the "only available" tick dim nodes rather than hide them.
- **Judgement calls:**
  - `featShown` moved from the Feats step to `feat-sort.js`, so the tree's dimming and the table's hiding share it.
  - In the tree view every feat taken keeps its trash can in the owned list, since a feat of another tree has no node
    on show.
  - Nodes are pills 11rem wide so three steps fit beside the panel in the builder's opening width (the plan's crowded-tree
    risk); a longer band scrolls sideways in its own box. Below 44rem of room the panel drops under the tree.
  - The panel sticks to the top of the step while the tree beside it scrolls.
  - The tabs reuse the Catalog Browser's (`spycraft-catalog__source`), as the plan asked.
  - Added after review with Alex: curved connectors, green from a feat taken; a chain's band labelled once with its
    feats named by step (`bandChain`, `nameInChain`); bands wrapping side by side when the window has room (at the
    builder's opening width the two-feat bands are just too wide to pair); and a Bonus tag on feats an open class
    bonus or Specialty pick can take, with a dot on their trees' tabs (`slotTrees` in the Feats step).
- **Checked off Foundry:** the partial was drawn with Handlebars over the real packs and screenshotted in Chromium
  (Basic Combat, Chase, Style and Unarmed Combat, at the builder's width and a narrow one): every link laid out had a
  drawn path with length, and the trace lit the hovered path.
- Not run here: this was built in a cloud session with no Foundry. Written and not yet run: the `feat-tree` batch
  (`tests/foundry/feat-tree.smoke.js`, 2 tests: links drawn in every tree, a locked feat's unmet term, taking and
  putting back a chain's first feat, a stub, dimming, the view kept across windows, and level mode), and new tests in
  the `layout` and `a11y` batches on the Style tree (`featTreeBuilder` in `helpers.js`). Run
  `npm run smoke -- --batch feat-tree,builder,feats`, `--batch layout` and `--batch a11y`, and the `text-centring` skill
  at 1×, 1.25× and 1.5× on the nodes, tabs, view switch and panel buttons, before calling it smoke-tested.
- No pack entry changed, so `overlap`, `premades` and `pack` weren't needed.
- Unit tests: 35 new (`tests/rules/feat-tree.test.js`, `tests/rules/packs/feat-tree.test.js`, which lays out all 314
  pack feats and holds the plan's counts, and `tests/rules/feat-tree-view.test.js`). The full run is 17,587, all
  passing.

### M165: The feat tree as its own window (built; smoke-tested 2026-11-28)
The builder's tree view in a window of its own (`module/apps/FeatTreeApp.js`, a `SingletonApp`;
`templates/apps/feat-tree-window.hbs`), to look at the trees without a builder open.
- **One set of rows.** The feat table's row-building moved out of `featsContext` into `module/apps/feat-catalog.js`
  (`featRow`, with `loadFeatCatalog` and `featLookups`), which the builder and the window both call, so taken, met and
  Take again can't drift. The window reads the feats as the builder does: the compendium's index (`packEntries`), then
  the world's own.
- **For an agent or for none.** With an agent, each feat is checked against `boostedFacts(prerequisiteFacts, tree,
  prerequisiteBoosts)`, and a feat held takes the agent's own `featChecks` entry, so its panel marks what the sheet
  marks. With none, `featTreeContext({plain: true})` draws every node with no state, each tab counts its feats, and the
  panel lists the terms unmarked.
- **Ways in.** An icon button in the Feats heading of both agent sheets (Classic and the agent file's Abilities tab),
  on that agent; a Tree button beside the Catalog Browser's search on its Feats list, on the user's own agent if they
  have one; and "Show in the feat tree" under a feat sheet's prerequisites, on that feat (a copy an agent holds is found
  by name, on its agent; it stays pressable on a locked compendium's sheet).
- **Taking a feat.** Nodes drag as `{type: "Item", uuid}`, so a sheet takes one as it takes a compendium row. The
  panel's "Add to {name}", for the agent's owners, runs `dropActorSheetData` and the sheet's own `_onDropDocument`, so
  the M138/M147 refusal of a second non-repeatable copy applies (Q3's default). It shows only while a feat choice is
  open; otherwise the panel says new feats come with a level, from Level Up.
- **Staying current.** It redraws (debounced) on the agent's updates and its items' create, update and delete, closes
  when the agent is deleted, and reads the feats again when a world feat or one in the feats compendium changes.
- **Judgement calls:** the window offers no search or "only available" tick (the plan didn't ask; the builder keeps
  them); with no agent named, an open window keeps the agent it has; the Catalog Browser's button opens on the user's
  assigned agent; a window of its own takes the builder's tokens (`.spycraft-feat-tree-app` in `classic.css`) and
  `claimKeyboard`, as the builder does, so Tab leaves its header.
- **Tests.** Unit: `tests/rules/feat-catalog.test.js` (4) and 3 more in `tests/rules/feat-tree-view.test.js` (plain
  nodes, plain panel, draggable); the full run is 18,702, all passing. Smoke: `feat-tree.smoke.js` gains 2 tests
  (opening from the sheet, states against `featChecks`, Add once then refused, drag to the sheet, redraw on a feat
  deleted, close with the agent; plain from a feat sheet and the Catalog Browser, and the Level Up note), the layout
  batch "the feat tree window and its ways in (M165)" (agent and plain windows, the Catalog's Tree button held to the
  search box's height, the feat sheet's link), and the a11y batch "the feat tree window". `npm run smoke -- --batch
  feat-tree,builder,feats` 44/44, `--batch layout` and `--batch a11y` pass. The `text-centring` audit at 1×, 1.25× and
  1.5× on the window's bands, loose grid, panel and its button, intro line, the Catalog's search line and the feat
  sheet's link found nothing over the limits (worst: a node's icon row 1.2px).
- No pack entry changed, so `overlap`, `premades` and `pack` weren't needed. The wiki's Guides have no feats page, so
  no screenshot was added to `wiki/shots.json`.

### M166: Dramatic Conflicts from the GC Toolkit (built; smoke-tested 2026-11-27)
A second door to the New Conflict dialog and the tracker, from the GC's own sheet. It adds no rules and stores nothing.
Built on a branch as "M148" before `develop`'s own M148 and M161 landed, and renumbered when it was merged.
- **The dialog is M161's.** The branch's own `module/apps/new-conflict.js` and `sceneRoles` were dropped in the merge:
  M161's `askNewConflict` (`module/apps/conflict-start.js`) already opens on a given type and starts the GC's
  controlled tokens as the Predator and their targets as the Prey. The Toolkit's chips call
  `ConflictTracker.startNew({ type })`, so a ticked quick settlement runs from there too.
- **The panel** (`module/sheets/toolkit-conflicts.js`, `templates/actor/gm-toolkit/main.hbs`, `styles/sheet-extras.css`),
  between Threat Level and Agents: the heading's knight opens the tracker as it was (`openConflicts`), seven pills
  start a conflict of their type (`newConflict`), and each active conflict is a row button (`showConflict`) with the
  name, "type · Predator vs Prey" (through `sideOf`), and "Lead n · Round n" at its far end; with none, the existing
  `spycraft.conflict.none` placeholder. `GmToolkitSheet` keeps the panel's context as `#drawnConflicts`; `CONFLICT_HOOK`
  sets a `conflictsMoved` mark beside `threatMoved`, and the debounced redraw takes the main page only when one of
  them changed what it shows.
- New keys: `spycraft.gmToolkit.conflicts.{title,intro,open,start,sides,lead}`. The round reuses
  `spycraft.conflict.roundOf`; the types and the placeholder reuse `spycraft.conflict.types.*` and `.none`.
- Judgement calls: the chip's tooltip is "Start a new {type}" ("Start a {type}" reads "a Infiltration"); a conflict with
  no name lists its type as its name; a side with no label reads "Nobody"; the seven chips wrap below 820px.
- Records: the GC's Guide journal (the GC Toolkit and Chases pages) and the architecture doc gain the panel;
  `npm run pack` wasn't run. `wiki/shots.json`'s `gc-toolkit-agents` needs retaking on the Foundry machine.
- Smoke: written but **not run**. `tests/foundry/gm-toolkit.smoke.js` gains "its Dramatic Conflicts panel starts a
  chase and keeps up". The layout batch's Toolkit test starts a chase first, so a row is drawn, and expects at least 12
  chips on the main page. Still to do on the Foundry machine: `npm run smoke -- --batch gm-toolkit`, `--batch layout`,
  and the `text-centring` skill on the chips and the row at 1.25× and 1.5×.

## Alex's UI list (M167–M175, 2026-11-27)
Nine small improvements, one milestone each, from `PLAN.md`. Built and smoke-tested together.

### M167: Test macros always given; every shown setting on the Settings page (built)
The `testMacros` setting is gone: every GC's world is given the test macros once (one deleted stays deleted). The
Settings page now offers every `config: true` setting: new GC-only groups "Reading the map" (the 15 `mapReading*`
ticks) and "Animations and effects", and the missing ones added to the game, the fight and this browser. A smoke test
in `gm-toolkit.smoke.js` fails if one is ever left off. No other setting was cut (PLAN.md Q1 is still open).

### M168: Search on the Settings page (built)
A search box under the page's intro filters the rows in place (every word must appear in the row's label, hint,
choices or group: `settingMatches` in `module/rules/settings-tab.js`), hides emptied groups and says when nothing
matches. It keeps its query across redraws and never writes to the actor. On the GC Toolkit and the Classic agent sheet.

### M169: Drive's focuses under Ground, Air and Water (built)
`FOCUS_KINDS` (`module/config.js`) and `focusKindOrder` (`module/rules/focus-kinds.js`): in the builder's Skills
step and on both agent sheets, Drive's twelve focuses sit under three captions, each kind's four rows indented (p126);
a focus of no kind comes last under "Other".

### M170: The feat tree grows taller, never sideways (built)
Bands no longer scroll: a wide chain's steps narrow and their names wrap (the widest chain is three steps; a vitest
holds that). The connectors' SVG was measured with itself in the way, an unsized SVG's 300px holding narrow bands wide;
it's now zeroed before measuring. M164's smoke tests ran for the first time and pass.

### M171: The builder's summary on the right (built)
A `summary` part right of the step (`templates/apps/builder/summary.hbs`); the rail holds only the steps. The window
opens at 1180px; under 62rem of content the summary drops under the steps.
Later (2026-11-27, Alex): the summary moved back to the left, and the steps became a strip across the top
(`.spycraft-builder__steps`). A strip too narrow for every number and name drops the numbers, then the names of all
but the open step, which keep their icon, status and a tooltip (container queries on the rail part; since measured
in `module/apps/agent-builder/step-strip.js`, so any step count or language fits).
Later still (2026-11-27, Alex chose it from three mock-ups): the steps are underline tabs, not grey buttons. Plain
words; the open step has a thick ink rule on the strip's hairline, and each step ends in a bare status mark (a tick,
a question mark or an exclamation mark, `STEP_MARKS`) in its status's colour.

### M172: The book's class pictures in the builder (built)
With an import that saved class portraits, the class cards and the chosen class's header show them
(`module/apps/agent-builder/class-art.js`); without one, the icons as before. An open builder redraws when an import
finishes. `setBookTextForTests` in `module/importer/book-text.js` stands in for an import in the smoke tests.

### M173: A sheet's dialogs stay in front of it (built)
`module/apps/window-owner.js`: every `spycraftDialog` is adopted by the window it was opened from (the one named, or
the window in front), and the gear pickers and Respec window by theirs; raising a window raises what it adopted. The
builder, item sheets and the Catalog are not kept in front (PLAN.md Q4).

### M174: The system's own Create Actor window (built)
The sidebar's Create Actor opens a list after stonetop-pwd's (`module/apps/create-actor.js`,
`module/rules/create-actor.js`): Agent (the builder, for a chosen player), Blank agent, Premade agent, NPC, Vehicle,
Organization and, while the world has none, GC Toolkit. A player goes straight to the builder. A call naming its types
or a compendium keeps core's form.

### M175: The GC's campaign setup (built)
`module/apps/CampaignSetupApp.js`: the agents' Organization (with real intelligence services and generic names to
pick; none from the Spycraft setting), the campaign's name, the starting level and initiative, asked once when a GC
first opens the world and reopened from the Settings page. New agents take the two names where theirs are blank (a
Freelancer no Organization). Smoke worlds start with it seen (`scripts/sandbox.js`).

## The agent file's tabs as a ledger (M176–M182, 2026-11-27)
Alex chose design A, "Ledger", for every tab of the agent file, in the paper file's blue
(`docs/design/mockups/agent-file-tabs.html`; the brief is `PLAN.md`). The rail, the file card, the Dossier's Profile
card, the Notes tab and the colours are unchanged, and so is the Classic sheet. Built and smoke-tested together
(`agent`, `layout`, `gear` and `classic-sheet` batches); the text-centring skill ran at 1×, 1.25× and 1.5×.

### M176: The ledger's pieces (built)
In `styles/agent-file.css`, "Ledger pieces": the roll pill (`spycraft-file-roll`), the tab button in three ranks
(`spycraft-file-button`, sentence case), the stance switch (`spycraft-file-switch`), uses as dots (`spycraft-file-uses`),
the segmented choice (`spycraft-file-seg`), the band and its facts, two columns, and a row's dim note. The action control
(`modern/action-button.hbs`) is a switch for a stance, or dots and a quiet button. The sheet's warnings fold to one
line ("5 things to fix") on every tab (Alex, Q1). The shared panels' buttons in a tab take the quiet rank.

### M177: The Field tab (built)
The attributes as one strip; Attacks as a ledger whose columns are a subgrid, each weapon's attack a roll pill (the
heading is "Attacks", Alex, Q6); the actions as one list with their sources, no groups; armor worn as a row with its
facts. A skill with two key attributes has two pills, each starting the roll dialog on its attribute (Alex, Q2:
`startingCheck` in `module/rules/checks-table.js`); with one, the pill is the name's twin, out of the Tab order.

### M178: The Abilities tab (built)
Two columns (class abilities and the Talent and Specialty; the feats in one list, each with its tree, and the
proficiencies). Every row's stances and actions are on its line; a class ability with one lies over its fold's summary,
as a feat does. A filter, All or With an action, beside the search.

### M179: The Gear tab (built)
A band with the Request and Gear checks as roll pills and the load as a bar in three zones (`loadZones`,
`module/rules/gear-ledger.js`). One Gear list of every item (worn armor's facts and a vehicle's record on the line under
it; the armor and vehicle tables are gone), filtered On this mission, Owned or All (`gearScope`); edit mode adds Add
gear. The picks by category beside it, drawing only the categories with a pick in play; then More, the folds as rows.
Every row is in the inventory now, so a mission row's menu offers Delete too.

### M180: The Dossier tab (built)
Subplots and Contacts side by side, the Subplot roll a pill and its tags small chips; Organization across the foot.

### M181: The Career tab (built)
Its own markup: a band with the Career Level, the classes, the XP to the next level and Level up (the tab's one filled
button); the Career Levels table, its values still centred in their columns (the layout batch's two tests on it); the
classes as rows with their pictures. No "Gained" column or next-level row (Q3).

### M182: The Wealth tab (built)
Its own markup: one table of what each statistic is spent on and what it buys, the rank still a number field (no
steppers, Q4); the money and standing actions as one row of words; the Possessions as rows.

## M183: More of the book's pictures (built, 2026-11-27)
From `docs/plans/m183-book-pictures.md`. The GC's optional import also saves 26 named pictures from their own PDF
(`module/rules/book-art.js`, `module/importer/book-art.js`): one per Dramatic Conflict, nine combat diagrams and ten
kinds of weapon. Lifted pictures are found by place (0.9 overlap); diagrams are drawn from the page, clamped above the
watermark. Every box was checked against the second printing; the range and size diagrams' boxes were tightened to
the diagram alone. Shown only with an import: the conflict's picture in the tracker, the New Conflict dialog and its
cards; diagram buttons on area cards, the blast dialog and a Diagrams list on the GC Toolkit (the rulebook at the page
for a GC with no picture); a weapon's kind in its "From the book" fold and the Gear Picker; and a tick on the builder's
description step to take the class picture as a new agent's portrait and token (off by default). The import window
counts the pictures. Smoke-tested (`layout`, `conflict`, `areas`, `gm-toolkit`, `gear`, `builder`); the text-centring
skill ran at 1×, 1.25× and 1.5×. A GC must read the book again to get the pictures; Alex checks them in his world.

## M184: The skill check dialog as a quick roll (built, 2026-11-28)
From `docs/plans/m184-m185-check-dialog.md`, option A of `docs/design/mockups/check-dialog.html`. `templates/dialogs/check.hbs` shows
the check, the DC (with its parts' buttons), one unnamed modifier and a read-out of the roll; a retry and a targeted
character's disposition stand above it as live rows with an amber edge. The rest folds under Advanced in four groups
(How it's made, Bonuses, This check, Hail Mary). Every field keeps its name, type and values, and a closed fold still
submits. The fold counts what's off its standard value, hides its empty groups, opens itself when the game set
something inside (a likely feat box, an auto-ticked One hand, a preset Made with), and otherwise opens as the player
last left it (client setting `checkAdvancedOpen`). On a screen too short for the open fold, the content scrolls above
the Roll button. The read-out (`module/actions/check-dialog.js`, `module/rules/check-readout.js`) shows the formula
("1d20 + 6", "10 + 6" when taken), the modifiers as the card names them (`modifierLabel`, now shared with the card) and
Table 7.1's odds, or meets/short of the DC when taken; it counts the dialog's synergy, gear and typed modifiers
(`defaultCheck`'s new `synergy`, `gearChoice` and `typed`), not the boxes under Advanced. A GC's request shows no odds.
Dialog parts gain `slot: "options"` (the tag boxes, R&R's Interest), drawn with the fold's ticks. Field hints became
hover hints on their names. A plain Athletics check's dialog went from 1068px to 313px tall (755px with the fold open).
Smoke-tested (`rolls`, `tables`, `check-fields`, `check-tags`, `check-dcs`, `m141-checks`, `m44-checks`, `medicine`,
`hints`, `layout`, then `smoke:all`); the text-centring skill and the layout audit ran on the dialog, closed and open,
at 1×, 1.25× and 1.5× in both themes with no finding. The Knowledge, save and attack dialogs followed in M185 (Alex's
answer to Q5 of the plan).

## M185: The Knowledge, save and attack dialogs as quick rolls (built, 2026-11-28)
The three dialogs on M184's pattern, reusing `module/actions/check-dialog.js` (now with `wireQuickDialog`), the
`spycraft-check-readout` partial and `module/rules/check-readout.js` (`offStandard` reads a control's own
`data-standard`). Every field keeps its name, type and values; a closed fold still submits.
- **Knowledge:** what it's for, the DC and a Modifier above; How it's made (take, with Photographic Memory), Bonuses
  (synergy, discretionary, Interests) and This check (rules' boxes) folded. The read-out assembles the check as
  `rollKnowledgeCheck` does with the rules that certainly apply.
- **Save:** the DC and a Modifier above; This save (take 10, a Reflex save's cover, the condition resisted, rules' boxes)
  and Bonuses folded. The read-out is `saveBonus` with the dialog's choices.
- **Attack:** the target line, the action and trick with the fields they show (`toggleAttackFields`), a charge's
  fieldset, a cruise missile's rounds, self-guided and indirect fire, the distance and cover, a Modifier and the count's
  cost line stay above, since the action decides which fields show and the map fills the distance and cover. Options
  (aim, brace, flanking, melee, hands, finesse, improvised, sneak attack dice), Bonuses (named modifiers, threat and
  error ranges, tradeoffs) and This attack (doubled dice, rules' and the target's cover boxes) fold. A box the map or
  gear ticks opens it; Finesse starts ticked as standard. The read-out (`module/actions/attack-dialog.js`) is the
  targeting readout's Standard Attack estimate plus the typed modifiers, against the Defense with the cover chosen, and
  hidden from players when the GC withholds the Defense; a club or bash shows no estimate. The attack's fold has its own
  client setting, `attackAdvancedOpen`, since its options are not a check's; the check, Knowledge and save dialogs
  share `checkAdvancedOpen`.
- On a short screen the content scrolls above the Roll button, as M184's.
Heights (with a target, before → closed / open): Knowledge 488 → 354 / 512px, Reflex save 447 → 276 / 484px, attack
with a rifle 867 → 412 / 804px. Smoke-tested (new `layout`, `rolls` and `combat` tests, then `smoke:all`); the
text-centring skill and the layout audit ran on all three, closed and open, at 1×, 1.25× and 1.5× in both themes with
no finding.

## M186: The turn panel, quieter and in layers (built, 2026-11-28)
Alex's two complaints about M153's turn panel (`FluidInitiativeApp`), from `docs/plans/m186-turn-panel.md`.
- **It opens once a fight.** `onTurnChange` (`module/actions/turn.js`) runs on the pure `turnPanelStep`
  (`module/rules/turn-panel.js`): the panel opens itself on the user's first turn of a fight, and after that only keeps
  up while it's open. `FluidInitiativeApp.follow` renders the GC's follow window without `force`, so it neither
  un-minimizes nor comes forward, and never makes a window; `openFollow` makes it, and `isOpenFor` says whether one is
  on screen. Closed, it stays closed for the fight; Alt+T, the tracker's bolt, the token HUD and the sheet's menu still
  open and raise it. A player's every turn brings the notice and sound, now even with `turnPanelOpens` off. A reload
  forgets that it opened, so it opens once more.
- **It shows less at once.** Always shown: a strip (the count as an ink chip on its boxed number, an arrow to the count
  once modifiers are pending, the half-action pips, Acting now or Waiting), the movement in three facts, what needs
  attention (reminders, bad ones first, conditions, Undo, the exerted tick, behind an edge that's red when a reminder
  is) and the weapons. The rest sits in four folds, each with its state on the summary: Special attacks (and the stand
  off tick), Move and stance (stances, maneuvers, Withdraw), Prepare and defend (Aim, Brace, Anticipate, Diversion,
  defences, Ready or Trigger and Cancel, Regroup, Refresh) and Initiative (the bonus, the GC's raise, Press, Delay, a
  Joint Action, the round's modifiers, quick events and a typed one). `foldStates` gives each fold's state and holds
  Prepare open for a Ready and Initiative for a Press owed, without saving. A fold the user opens is kept on this client
  in the hidden `turnPanelState` setting, with where the window last stood. Every control keeps its `data-action`,
  dataset and hotbar drag, and stays in the DOM in a closed fold.
- The window's title is "Turn: {name}". Six keys left unused went.
Heights (before → after): a plain turn 1190 → 411px; the layout test's turn (six conditions, nine reminders, two
weapons, a modifier pending) 1608 → 935px with the folds closed (58%), 1652px open. Smoke-tested (`m153-turn`: the
first test rewritten as "opens once and then only keeps up", two added for the folds and the strip; `layout`'s M153 test
audits the folds closed and open; then `smoke:all`); the text-centring skill ran on the strip's chips, the summaries,
the tags and the buttons, folds closed and open, at 1×, 1.25× and 1.5× in both themes with no finding.

## M187: Fewer options in the roll dialogs, and a modifier guide (built, 2026-11-28)
Alex found the skill check and attack dialogs too complicated, from `PLAN.md`.
- **Check type went.** It mattered only for an untyped check and the two rows listing active and secret (Chemistry,
  Fabrication); the other 98 scripted checks ignored it. The player now picks no mode: the row sets it (Chemistry and
  Fabrication take their first, active; an untyped check is active), and the mode note under the check says when the
  roll posts blind. A GC who wants a secret or passive check asks with Request a Roll, which forces the mode, as a group
  does. (A "Roll in secret" box for the untyped and two-mode cases was built first and dropped the same day at Alex's
  word: a secret check is the GC's call, since its point is that the character can't tell how it went.)
- **Cut:** the named modifier fields (discretionary, gear, morale, extra synergy) in the skill check, Knowledge and save
  dialogs; Doubled action dice (`doubleBoost` and `doublesDice` cover every source; `doubleBoost` is check-scoped, so
  attacks have only `doublesDice`); the attack's discretionary, gear, morale, Threat range + and Error range +. A GC's
  request still adds its discretionary modifier. Forte is a box, since only one counts (p100).
- **Shown by check** (`checkOptionsShown`, wired by `wireCheckOptions`, hidden controls reset before the read-out and
  the fold's count): Cross-Check made active, the target's disposition (DSP), Gear (GER, GRO or `gearBonus`,
  now one test, `takesGear` in `module/rules/gear.js`), Bribe instead (BRB), Size (a sized Project Investment) and Hail
  Mary's active (any roll not active, forced or not, as `assembleCheck` allows).
- **The modifier guide** (`module/rules/modifier-guide.js`, partial `spycraft-modifier-guide`, client setting
  `modifierGuideOpen`): a read-only fold under Modifier in all four dialogs. Amounts come from the rules' constants
  (`AIM_BONUS`, `BRACE_BONUS`, `FLANKING_BONUS` and `RANGE_STEP` now exported from `module/rules/combat.js`). Pages
  checked: p94, p98, p100, p101, p103, p303, p330, p342, p343, p347, p349, p356, p459.
- The attack's Options group split into "As the map stands" and "How you attack"; its Bonuses group went, the
  trade-offs moving to This attack.
- Controls in a plain Athletics check's fold (4 ranks): 12 before, 4 after (Roll or take, Multi-tasking, Synergy, Hail
  Mary's cap); 5 with no ranks. The attack's fold: 6 fewer.
- Departures: numbered M187 (M186 was the turn panel); the attack's group titles sit under `spycraft.check.groups`
  beside the others; the layout audit doesn't measure a table's cells or a fold's summary, so the layout tests assert
  the guide's rows are drawn and a temporary batch measured the cells, the guide's title, the mode note and the ticks.
- Tests rewritten: `rolls` doubled boost (now a feat's `doubleBoost`), the save's and M184's typed modifiers, M185's
  Knowledge synergy; `check-fields` Cross-Check (no mode select); `m146-weapons` (an unnamed −4, as the clamped
  discretionary −40 was); `m113-costs` (a weapon fault's error range for Error range +). New: `rolls` "the roll dialog
  shows only what the check takes (M187)"; `layout`'s M184 test draws Coercion (disposition and Gear) and the guide,
  M185's opens each dialog's guide. Smoke: the plan's batches, then `smoke:all` (0 failed, 7 known flakes). Centring:
  1,116 pieces in five dialog states, both themes, at 1×, 1.25× and 1.5×, no finding (the mode note −1px, at the limit).

## M188: Half actions left to the GC by default (built, 2026-11-28)
Alex asked whether tracking each character's half actions was worth the clutter ("I don't think even the dnd5e system
does that"), from `PLAN.md`.
- **The budget dial's off is real, and the default.** `DIALS.budget.default` is `"off"`. At off (`showsBudget`, from the
  pure `budgetShown`) the tracker's rows draw no `●`/`○` dots, the turn panel's strip no caption or pips (its budget
  block only for the surprise round's "One action only" / "N actions" tags, `showStripBudget`), and `splitSituation`
  never asks to split a full-action check (p326). The dial's `onChange` redraws the tracker and open turn panels.
- **Too late warns.** Fight Defensively after acting (p359) and a Press or Delay taken back after acting (M153) are
  refused only at enforce (`lateVerdict`, `lateAction`); at warn and off they warn (`fightDefensivelyAnyway`,
  `turnPanel.undoAnyway`) and go through, and the panel offers the take-back (`turnUndoOffered`). A turn that has
  moved on, or nothing to take back, is still refused.
- **The count is still kept.** `system.spent`, `actions` and `movedHalves` are written exactly as before, for the rules
  that read them (Fight Defensively's check, the take-back, class dice "has anyone acted", Joint Action, the attack
  card's refund, forfeited halves, the Incidental refund). Warn and enforce are unchanged; forfeit notes still post.
- Tests: `budgetShown` and `lateVerdict` in `m156-bookends.test.js`; `withSetting` moved to `tests/foundry/helpers.js`.
  Smoke tests that read the pips or split prompt run at warn (`combat` Press and Delay, `m153-turn` folds, `m142-combat`
  split); new: `m142-combat` "with the budget dial off a full-action check isn't split", `m156-bookends` checks the
  default, no dots or pips at off and the redraw; `m113-costs` and `m153-turn` test the warning and enforce's refusal;
  `layout` measures the turn panel's strip and the tracker's rows at warn and at off.

## M189: The NPC sheet's menu entries moved into the sheet (built, 2026-11-29)
Alex asked for the NPC sheet's title-bar menu ("Toggle Options") to hold only Foundry's own entries (Configure Sheet,
Configure Ownership, Prototype Token, detach and so on), with Heal vitality, Heal wounds, Boost Defense and the rest in
the sheet itself, from `PLAN.md`.

| Menu entry | Now |
| --- | --- |
| Open turn panel | Already a button on the Combat tab in a fight (`templates/actor/combat.hbs`); only left the menu. |
| Heal vitality, Boost Defense with a die | The Combat tab's In play panel, a dice row over its other buttons. GC only. |
| Heal wounds | The same row. GC only, special NPCs only. |
| Find an improvised weapon | The same row. Owner. |
| Drain a level | The same row. GC only. |
| Recover a drained level | The same row. GC only, while a level is drained. |
| Copy stat block | A row at the top of the Stat block tab. Everyone who sees the sheet, even unable to edit it (`_toggleDisabled` keeps it on). |
| Import stat block | The same row, unlocked only. |

- **Who sees what changed on purpose.** Healing and the boost spend the GC's dice, and `healWithDice` /
  `boostDefenseWithDice` return silently for a non-GC on an NPC, so a player-owner's three menu entries did nothing:
  the sheet draws them for the GC only. On a standard NPC Heal wounds did what Heal vitality does (lowers the scene's
  damage), so it is drawn on special NPCs only. Recover a drained level shows only while one is drained. Heal and
  Boost stay enabled in a fight or with a boost held, and warn why as before.
- `NpcSheet` declares no `window.controls`; `ClassicNpcSheet` inherits that. No handler changed. `DICE_CONTROLS` stays
  for the agent sheets (`AgentSheet`).
- Tests: `templates.test.js` "NPC sheet menu (M189)" rejects header controls in the NPC sheets' source. `gc-dice`
  clicks the dice row's buttons where it picked menu entries; `npc`'s stat block helpers read the Stat block tab, and
  two new tests check the menu holds none of ours and which buttons a GC (special/drained and standard NPC, both
  sheets), an owning player and an observer see, the last two on the player's own client. `layout` measures both rows
  on both NPC sheets.
- Smoke (2026-11-29): `npc`, `gc-dice`, `layout` and `a11y` pass, and the text-centring audit reads every new button
  −0.5px at 1×, 1.25× and 1.5× on both sheets. `smoke:all`: 7 flaky, each passing alone. Two failed alone, both in
  M188's tests and both test bugs: `m142-combat` used `toBeUndefined`, which the harness doesn't have, and
  `m156-bookends` waited for 2 pips after a half action taken at off had made the count 3. Both fixed and passing.
  `npc`'s feral test read `feralCombat` once the status landed, before its update; it now waits for both.
- The agent sheets' menu followed in M190. The vehicle sheets' Start a chase followed in M192. The GC's Guide (`packs/src/journal/gcs-guide.json`) now points to the Combat tab; run `npm run pack`
  with Foundry closed to put it in the compendium. The wiki's NPC shot is the Record tab, so it is still current.

## M190: The agent sheets' menu entries moved into the sheet (built, 2026-11-29)
Alex, after M189: "I believe we have a similar issue with the agent sheets". The agent sheets added nine entries to the
title bar's menu (`AgentSheet.DEFAULT_OPTIONS.window.controls`). Placement as Alex chose it:

| Entry | Classic sheet | Agent file (Modern) |
| --- | --- | --- |
| Heal vitality, Heal wounds, Boost Defense with a die | A row across the Front under the block the Action Dice end | Already in the rail's Action Dice tray |
| Find an improvised weapon, Rest | The same row (owner) | A row at the top of the Field tab's left column (owner) |
| Strategies | The same row (everyone who sees the sheet) | The same Field row |
| Drain a level, Recover a drained level | The same row, GC only; Recover while one is drained | The same Field row |
| Open turn panel | The same row, in a fight | The same Field row, in a fight |

- One list, `agentTools(actor, { dice })` in `module/sheets/combat-context.js`, replaces `DICE_CONTROLS`; `AgentSheet`'s
  context carries `tools.record` (all) and `tools.field` (no dice spends). `AgentSheet` keeps Strategies enabled on a
  sheet the user can't edit (`_toggleDisabled`). No handler changed. Recover a drained level now shows only while a
  level is drained, and Drain/Recover only to the GC (they were already GC-only in the menu).
- The Field row is `.spycraft-file-tools`, the rail tray's buttons in a wrapping row (`styles/agent-file.css`, trimmed to
  their capitals as the tray's are); the Classic row is a `.spycraft-button-row` of `.spycraft-button`s between the record's top block and its body:
  inside the top block's grid it took a column of its own and pushed the Front 243px sideways.
- Tests: `templates.test.js` "Actor sheet menus (M189, M190)" covers the three agent sheet files too. `combat` (Rest),
  `m162-record` (Strategies), `m51` (Drain a level) and `rolls` (Heal vitality, Heal wounds) click the sheet's buttons;
  `pickHeaderControl` is gone from `helpers.js`. New in `agent`: the menu holds none of ours and each sheet draws its
  rows, and an owning player and an observer see what they should, on the player's client. `layout` measures both rows.
- The Players' Guide's "The header menu" section is now "Healing, resting and other tools"; run `npm run pack` with
  Foundry closed.
- Smoke (2026-11-29): `agent`, `rolls`, `m51`, `m162-record`, `layout` and `a11y` pass; the text-centring audit reads
  the new buttons −0.4 to −0.5px at 1×, 1.25× and 1.5× on both sheets. `smoke:all`: no failures, 8 flaky (each passing
  alone); group 3 broke on a locked sandbox folder (EPERM) and its batches, rerun together, passed 199 of 200, the one
  being `combat`'s fire test on core's `Canvas.ping` long-press error, which fails on HEAD too (M192). M191 was being
  written in the same tree during these runs, so the full run isn't of one fixed state.

## M191: Every drain takes a level, and the GC Toolkit drains agents (built, 2026-11-29)

A character loses levels each time they're drained (p342), but only the drained status's arrival took one, so a failed
stress save (Table 5.8) or a contagion (p155, p190) did nothing to a character drained already.

- `drainAgain` (`module/actions/drain.js`) is what a stress save and a contagion's phase now call: the status on a
  character without it, another level on one with it. Drains queue per character, so two at once each count.
- Drain a level and Recover a drained level left the agent sheets for each agent's card in the GC Toolkit's Agents panel,
  which also counts the levels drained. The NPC sheets keep theirs. Taking the status off still gives every level back.
- Later (2026-12-02), the two buttons left the Agents panel too, at Alex's word: an agent is drained so seldom that the
  status does it by hand (from the token HUD or either agent sheet's conditions), and the card keeps only the count.
  `m51` checks the card has the count and no buttons.

## M192: The vehicle sheets' Start a chase moved into the sheet (built, 2026-11-29)
The last system entry in an actor sheet's title-bar menu, after M189 and M190. Start a chase (M161) is a GC-only button
beside Crash in the driving buttons both vehicle sheets share (`templates/actor/vehicle/motion.hbs`). `VehicleSheet` no
longer overrides `_getHeaderControls`; the handler is unchanged. `templates.test.js` guards both vehicle sheets'
source, `m161-start` clicks the button on both and checks an owning player has none, and `layout` measures it.

Smoke (2026-11-29): `m161-start`, `layout`, `a11y`, `agent`, `gc-dice` and `npc` pass. `combat` passed once and failed
its fire test once (below). `smoke:all` wasn't run again. Centring: the driving buttons are -0.5px at 1x, 1.25x and 1.5x
on both sheets, and the audit flags a button broken on purpose.

`combat`'s fire test fails on HEAD too (2 of 2 batch runs). Likely cause: the Suppressive Fire test before it sends a
`pointerdown` with no `pointerup`, so core's long press fires during it. Not fixed here.

## M193: The turn panel, wide and in three columns (built, 2026-11-29)

Alex asked whether the turn panel's buttons do more than spend a half action, and to leave those that don't to the GC.
Every handler was read against one test: beyond its time, does the button change anything the rules read that nothing
else on the panel does? Nearly all do. The exceptions are Grapple, Disarm, Coup de Grace, Cover Fire and Suppressive Fire
(they only preset the attack dialog's Action field) and the "Slowed by terrain" and "Stand Off" chips (the system files
both changes itself, so a press can count one twice). Alex asked for the layout change first, and on
seeing it asked for a much shorter panel that uses the width.

- The panel is 880px wide instead of 360, in three columns: Weapons and Special attacks; Move and stance, and Prepare and
  defend; Initiative. The movement stands in the strip, and reminders and conditions run across under it. With every fold
  open a plain turn is about 400px tall (it was about 900). Folds start open; one the user closes stays closed. A window
  made narrower, or a small screen, takes two columns, then one.
- Ready, Regroup and Refresh share a row (a Ready's Trigger and Cancel make it two rows of two), and the Initiative
  bonus and Press share one.
- Move and stance is three buttons to a row without icons: the stances and Withdraw, then the six maneuvers
  (`.spycraft-fluid__buttons--thirds`). A standing agent's fold goes from five rows to three. A name too wide for a third
  wraps the row instead of clipping. No button left and no handler changed.
- Only that fold lost its icons, which repeated. Prepare and defend's tell its buttons apart.
- Barred buttons are still drawn, greyed with the reason: hiding them would reshuffle the panel as conditions change.
- Tests: `m153-turn` checks the rows, fit and icons standing, crouched, prone and before the fight;
  `templates.test.js` guards the fold's markup; another `m153-turn` test checks the columns, the open folds and the
  panel's shape, then narrows it; `layout` measures it at 620px and 360px too.

Smoke (2026-11-29, each batch by itself, on a frozen copy of the tree with HEAD's `scripts/smoke.js`, another session being
partway through the runner): `m153-turn` 13, `layout` 76, `a11y` 9, `combat` 45, `queries` 20, `m155-conditions` 9 and
`m156-bookends` 9, no failures. Centring: the whole panel, before the fight, on a turn and with every reminder, and at
620px and 360px, has nothing off-centre at 1x, 1.25x and 1.5x, and the audit flags the buttons when broken on purpose. No
shot in `wiki/shots.json` shows the panel.

The removals (the Special attacks fold and the two modifier chips) were built in M197. The plan is `docs/plans/m193-turn-panel.md`.

## M194: Items open to read (built, 2026-11-29)
Alex: "I don't like that when I tap on items it opens the editor for the item." Every item type's sheet was one form that
saved as you typed, whether or not the actor sheet was in edit mode.

- `SpycraftItemSheet` takes `EditModeMixin`: it opens on `templates/item/read.hbs`, the filled-in fields as facts
  (`module/sheets/item-facts.js`), with fields only for what changes in play or is chosen on an agent. The title bar's
  switch shows the form. An agent's class has no switch: its picks are all there is to change.
- A name on any actor sheet is `viewItem`; the pencil is `editItem`, which opens the form. A new item opens in its form.
  Closed, a sheet goes back to opening to read.
- A feat's name posted it to chat; every item's sheet has a Show in chat button instead. A gear item lists what's fitted
  to it. What an item does, as the rolls read it, folds under its description.
- `.spycraft-qualities` and `.spycraft-requirements` entries lose core's list margin, which left the chips uneven.

Smoke: `item-read` (9 tests) is new, and `layout` draws every kind of item's sheet to read and in its form. Centring:
nothing over the limits at 1x, 1.25x and 1.5x. `smoke:all` (2026-11-29): 1,763 passed, 0 failed, 1 flaky.

## M195: A smoke suite that can't hang, and runs what a change needs (built, 2026-11-29)
A full run had taken 50 minutes. One group's page froze 2 minutes in, and nothing noticed for 41; 20 tests were flaky.

- `smoke.js` follows the run test by test. A page silent for a test's timeout and a minute fails that test as frozen, and
  the rest go on in a new sandbox. Cleaning up after a test has a limit of its own. Why that page froze isn't known.
- The flakes were leaks, fixed at the source. A target left on by one test was every later check's (13 of the 20): the
  harness aims at no one after each test. A pointerdown with no pointerup fired core's long press half a second into the
  next test (4): `quickMoves` puts it off. Two tests took the first of documents made together for the first named. One
  opened a window on its way out.
- `smoke:all` copies the system once and runs everything on the copy. It evens groups out by how long batches took, runs a
  group's failures again together, runs a broken group once more and picks 1 to 3 groups at once by the free memory.
- `smoke:all -- --changed [files]` runs only what a change needs (`scripts/smoke-select.js`, `docs/testing.md`).
- After a test, the harness waits for the server to go quiet (36 ms on average) where it waited 100.

`smoke:all` at 3 groups: 563 s, 1,763 passed, 0 failed, 1 flaky (that one fixed after).

## M196: Shorter, wider windows (built, 2026-11-29)

After M193 Alex asked which other windows are as tall as the turn panel was, and to fix all the worst. Nearly every window
was measured with what its scroller hides, on a 1600 by 1000 screen with six agents.

| Window | Before | After |
| --- | --- | --- |
| Attack dialog, both folds open | 460 x 1217 | 1340 x 581 |
| Skill check dialog, both folds open | 460 x 1309 | 1340 x 577 |
| Start a Dramatic Conflict | 520 x 978 | 880 x 629 |
| Action Dice | 380 x 922 | 820 x 571 |
| Request a Roll | 520 x 887 | 820 x 452 |
| Group Check | 520 x 879 | 820 x 408 |
| Complex Task | 460 x 850 | 720 x 360 |

- The roll dialogs (the save and Knowledge dialogs too) keep their closed size. An open fold's content stands beside the
  fields and the window widens; the fold's title stays where it was clicked. The modifier guide comes after the read-out.
- The GC's windows stand in two columns (`.spycraft-form-columns`) that stack when narrow. Hints moved to hover: the
  conflict's groups, the task's error range, time limit, examining and pressure, the request's hidden DC and pop-up, and
  the Group Check's NPCs. A Group Check's lists scroll past five rows, as Request a Roll's do.
- Every field keeps its name, type and values; no handler changed.
- Tests: `layout`'s "the roll dialogs' folds beside the fields, and the GC's windows in columns (M196)".
- Still tall, and left for Alex: the table picker (853), Campaign Setup (736), Gear Picks (709), the security device
  dialog (621) and Campaign Qualities' one long column. The wiki's `roll-request` and `group-check` shots are out of date.

Smoke (2026-11-29): `smoke:all -- --changed` over these files ran 159 batches, 1,532 passed, 0 failed, 0 flaky. `a11y` (by
itself) 9 passed. Centring at 1x, 1.25x and 1.5x: every chip and icon row within 0.7px, each flagged when broken on
purpose. Its `line` check reports two pairs (Conflict and Who takes part; GC dice and Scene), which are separate
columns' first titles, not entries in one row.

## M197: Special attacks on the targeting readout (built, 2026-11-29)

After M193's audit Alex asked for Grapple, Disarm, Coup de Grace and Cover Fire as context-sensitive buttons on a targeted
token, as Stonetop offers Clash and Let Fly, and the panel's copies gone. The plan is `docs/plans/m197-special-attacks.md`.

- The targeting readout has buttons at its foot: Grapple, Disarm, Cover Fire and Coup de Grace, each only where its reach,
  range and shots allow. A Coup de Grace on an adjacent target who isn't helpless, and a Disarm on one holding nothing,
  are greyed and say why on hover. A button opens the attack dialog on its action with the readiest weapon that reaches.
  It shows in and out of a fight, and on allies, as the rows do.
- The turn panel loses its Special attacks fold and the "Slowed by terrain" and "Stand Off" chips. Suppressive Fire is
  in a firearm's dialog. "Offer stand offs" is under Prepare and defend. The panel keeps Other change.
- The GC's "Slowed by terrain (−2)" is in the combat tracker's row menu, for ground no Region or surface marks. Only the
  GC can take it off. There's no Stand Off entry, since accepting one files its −5.
- Two rules fixes, so no button offers what the roll refuses: a Grapple, a Clobber and a melee Disarm measure to a Large
  target's edge (an adjacent one was "not adjacent"), and a Coup de Grace is offered only on an adjacent target (p358).
- A hotbar macro made from one of the five old buttons says the panel doesn't know its action.
- Tests: `tests/rules/target-actions.test.js`; `targeting`'s five M197 tests; `m153-turn`'s three, one proving a weapon
  row's dialog lists all five actions; `layout` measures the readout's buttons at 10 ft. and beside the agent.

Smoke (2026-11-29): `smoke:all` passed with 0 failed and 3 flaky: `m162-record`'s first three tests logged a
`ConflictTracker` redraw error in their group ("Cannot read properties of undefined (reading 'a')", `#sideContext`) and
pass alone. `a11y` (by itself) 9 passed. Centring at 1x, 1.25x and 1.5x: the buttons within 0.4px and the moved tick within
0.7px, the audit flagging a button broken on purpose. The row menu's entry was pressed in the real menu. No shot in
`wiki/shots.json` shows the panel or the readout.

## M198: Small leftovers (built, 2026-11-30)
Alex asked for the small work still open after M197, less Boost's Dice So Nice dice.

- **Dialogs match their window.** `owned` (`module/dialogs.js`) styles a dialog that names no window as the one it's
  opened from, the window in front, so Rest or Heal vitality from a paper agent file opens light in a dark Foundry. A
  question asked as another closes belongs to the sheet that asked the first (`nearestOpen`, `window-owner.js`): core
  leaves the closed dialog as the active window. Judgement call: a button pressed in chat counts as asked from the
  sheet in front, as it already did for what stays in front of what.
- **Night vision sights (p319).** The three magnified sights, and the Javelin's built in, magnify only in faint light or
  darker, as the day/night sight's night eyepiece does (M146). With the map's light unread, the attack dialog asks.
- **Armor upgrades' Notice/Search DC (Table 4.14, p235).** Personal tailoring's +4 and the trauma plates' −2 change the
  DC of the armor they're in (`upgradedNoticeDc`), unless the tailoring was fitted to someone else. Protective gear
  worn on its own (knee pads, Nomex underwear, tactical glasses) has a DC and a Worn under field of its own, and a Notice
  check aimed at its wearer finds it. Judgement call: it hides under clothing, as partial armor does.
- The finished plans in the root moved to `docs/plans`. Headings here that still said "not yet smoke-tested" were
  brought up to date. Plans and mentions of `PLAN.md` in older entries are as written.

Smoke (2026-11-30): `smoke:all -- --changed` ran 182 batches with 0 failed and 1 flaky (`m119-weapons`' flamethrower threat
test, which passed on its retry). `a11y` wasn't run. The wiki's `gc-toolkit-agents` picture was retaken. `npm run pack` wasn't run: Foundry was open.

## M199: The Dramatic Conflicts window as a workspace and a rail (built, 2026-11-30)
Alex's review of the window: the Lead tracker and the step strip are liked, the rest needed organizing. The plan is
`docs/plans/m199-conflict-window.md`, the layout option A of `docs/design/mockups/conflict-window.html`.

- **Workspace and rail.** The board keeps the top at full width. Under it the step's matter is on the left and scrolls;
  the rail on the right says what to do now and holds its buttons, always in view. The rail keeps both sides'
  Strategies and rolls in view after the Roll step. Reveal no longer sits under the hand's cards, and the Advantages'
  Apply stays above them. The window opens at 1040×720, and stacks when narrow.
- **GC controls** take the workspace's place, in three columns that scroll, with End and Delete always in view. A
  `<details>`'s content box never shrank, so the old drawer couldn't scroll. Ending or deleting closes them.
- **Gone from the window:** New conflict (it's on the GC Toolkit; with no conflict on, the window has a button there), the
  Intel button, the book's picture, and the tabs while there's only one conflict. An unnamed conflict's tab and title
  say "Chase" once.
- **Where the build differs from the plan.** The toggle's action is `gcControls`: core owns `toggleControls`. A group's
  rail holds the pair's other buttons too (a fight, a Raid, a file transfer), which the plan's "or" would have dropped, and
  Enter now takes a group's button. Seized devices still show while choosing and at the Advantages, in their scroller
  (`seized.hbs`). Someone who plays neither side sees what they're waiting on. The facts' chips stand one height, and
  the row headings sit on the middle of their rows.
- Tests: `layout`'s M199 test, `conflict`'s tabs test, and the window's older tests moved to the rail and `showControls`.

Smoke (2026-11-30): the 16 batches that drive the window (159 tests), `layout` (78), `a11y` (9) and the bundle's `boot` (7) passed.
The `smoke:all -- --changed` sweep wasn't run. Centring at 1x, 1.25x and 1.5x: the window's seven layout tests pass. The
wiki's `conflict-board` pictures were retaken. `npm run pack` wasn't run, for the two guides' new wording.

## M200: What a conflict's sides are using (built, 2026-12-01)
Alex: the chase's "Fuel used" chip was unclear, and a new conflict should ask what each side is using where it isn't clear.

- **Asked after the new-conflict dialog,** only where needed, and before a manhunt's chase. A chase: what a side with no
  vehicle travels in, and who drives a vehicle with no driver (p366). A hack: the computer, unless the roller holds the
  side's only one (p373). An infiltration: the cover identity among several, and a missing organization (p377). Nothing in
  the rules of the other types depends on an item picked for the side.
- **The fuel chip** shows only with a vehicle that burns fuel, counts rounds that are over (it counted the one under way
  once it was revealed), and alongside a combat says the combat's rounds burn it (p367).
- Judgement calls: a vehicle the side drives or rides in is offered first, and asked about, as it may be parked. Driving
  costs no action. The chosen cover's Rating stands for the side while it has one of that Rating, then its highest. A
  vehicle with no sheet tracks no fuel or damage.
- Tests: `tests/rules/m200-using.test.js`, the `m200-using` batch, `layout`'s M200 test.

Smoke (2026-12-01): `smoke:all -- --changed` on M200's files ran 62 batches; one failure, `m161-start`'s M192 test, which
started a chase it meant only to look at, and passes now that it closes the dialog. The conflict dialog's wiki pictures
weren't retaken.

## M201: The GC Toolkit's first page split up (built, 2026-12-01)
Alex: too much was on the Toolkit's first page, and would the Threat Level sit in the top bar?

- **Pages.** Agents (opened first), Conflicts (the Dramatic Conflicts and the book's diagrams), Action dice, Intel files,
  Campaign (the campaign setup, edited in place) and Settings. The conflict window's Open the GC Toolkit opens on Conflicts.
- **The Threat Level** is a button on the banner, "Threat Level 2 (+1)", in the bad colour when a macro has fixed it. It
  drops a panel with the team's default, Table 7.5's five steps and what the step does to the rewards. Not − and +
  buttons: each move asks first, so −1 to +2 would ask three times.
- **`module/apps/drop-panel.js`** places any such panel (the browser's popover) and keeps its Escape from closing the window.
- **Redraws.** Every page is weighed only in sight and drawn only if what it shows changed, as Action dice and Intel files
  were. An agent's card no longer waits on the conflicts or the campaign.
- **The Campaign Setup window became the Campaign page** (Alex: so it needn't be opened just to edit). Its fields are
  saved as they're changed, the qualities' button opens their window, and a new world opens the Toolkit there once.
  `module/apps/campaign-page-menu.js` keeps Campaign setup in Foundry's settings window, opening the page.
- Along the way: the GC's guide said a step pays "0,000", for $50,000; and an agent's organization list let what's under it
  show through in the dark theme, as core's background there is a tenth see-through.

## M202: The Action Dice window merged into Game Control (built, 2026-12-01)
Alex: merge the Action Dice window into Game Control's Action dice page; we don't need both.

- **The Action dice page** has the window's dice controls over its table: the GC's pool with − and +, a die rolled at the
  size chosen (kept through the page's redraws), Hint and Start session. Each agent's row has − and + on the pool, what a
  session starts them with, *away* for a player not logged in, and a gift (an award) and, under black and white, the
  scales (an exemplary act) beside their awards. A lieutenant's row has no gift, as a pool with a ceiling earns none.
- **A Mission page**, after Action dice, has the window's other half (Alex picked a page of its own over the dice page):
  the Caliber, New and End mission, the ledger, the Intel Phase window (which starts and ends the phase) and the qualities in play, beside the
  Dramatic scene tick and the scene tools (`module/sheets/toolkit-mission.js`).
- **The window is gone** (`GcDicePanel`, `templates/apps/gc-dice.hbs`). The dice in the Token tools and
  `game.system.api.openGcDice()` open Game Control on its Action dice page. Its Threat Level field went too: the banner
  sets the level by Table 7.5's steps. A window saved open from before isn't reopened.
- The GC's guide page "The Action Dice panel" is now "Action dice and mission tools", and the wiki's links follow it.

## The NPC file: the Modern NPC sheet rebuilt after the agent file (M203–M207)
Alex (2026-12-02): "We need to create a modern form of the NPC/Animal sheets. Use the modern Agent sheet as
inspiration." And Modern is the default for NPCs and agents, Classic a switch away. The plan was `PLAN.md` (in git
history beside this entry).

### M203: The shared scope, the class split and the frame (built, 2026-12-02)
- **The scope.** `styles/agent-file.css`'s 516 selectors moved from `.spycraft-agent-modern` to `.spycraft-file-sheet`,
  which `ModernAgentSheet` and the NPC file both carry (the mock-up's window too). Proved a no-op: every element of a
  premade's agent file (2,285), on all 7 tabs, both looks, play and edit, had the same box and every computed property
  (custom properties aside: the harness's user colours are random each run) before and after, 63,980 rows alike.
- **`module/sheets/file-parts.js`:** `markUses` and `USE_DOTS` out of `ModernAgentSheet`, and `keepDetailsOpen` out of
  `AgentSheet._onRender`, which both files use.
- **The classes.** `NpcSheet` is the base, registered as neither, without parts or tabs; its combat statistics carry a
  `key`. `ModernNpcSheet` (`spycraft-npc-modern spycraft-file-sheet spycraft-ops`, 920 × 800, the agent file's width
  so the Field tab has its two columns) has the Field (id `combat`), Stat block, Disposition and Notes tabs, the
  file's themes and motion, and redraws in edit mode as `NpcSheet` does. Tabs' words under `spycraft.npc.fileTabs`.
- **`styles/npc-file.css`**, after `agent-file.css`, every rule under `.spycraft-npc-modern`; `tests/ops-style.test.js`
  checks it and its pieces (`NPC_PIECES`) in the guide. The Modern Sheet Look setting themes both files, no longer under
  Agent Sheet.
- No migration: an NPC flagged for the old `NpcSheet` falls back to the default; nothing is released.

### M204: The file card and the rail (built, 2026-12-02)
- The rail: a special NPC's vitality and wounds, or a standard NPC's damage this scene, then subdual and stress, as
  meters taking "+5" and "-7"; Defense, Initiative, Speed, DR, the Damage save ("Dmg. save", the tile is narrow) and
  Tough; the saves; the GC's dice with short words (Boost Defense, Improvise a weapon, Recover a level), the full name
  in each hint; the conditions; the injuries. The card: what kind of file, the name, type, Threat Level and XP reward,
  the motivation and appearance typed (gone off the Field tab), Critical or Deceased stamped; the warnings folded.
- From the plan: the injuries are always drawn, not only while one is held, since the NPC's attribute damage, folded
  under them, has no other home on the sheet. The rail scrolls at 800px for the Hitman with three conditions, the
  injuries' foot below the fold.

### M205: The Field tab (built, 2026-12-02)
- A band of what the rail doesn't show, the attributes while any is off its start, the tools (turn panel, rest,
  promote, cheat fate, spend Reputation), the attacks as ledger rows (`weapon-row.hbs`), the special actions (the
  qualities' buttons as Use, the feats' stances and actions as the agent file draws them), In play (the toggles, the
  trainer and riders, a construct's failed saves, the notes, the Reputation spent), each quality's reminder folded and
  kept open across redraws, and the skills with Knowledge (none for an animal), Skilled or All (All first, as the agent
  file's) and a search, both kept across redraws. The old Skills tab is gone; its rolls are here.
- From the plan: no draw or drop buttons on a weapon row. An NPC's attack draws a stowed weapon itself, as the Classic
  sheet's rows say and the layout batch checks; In hand still shows.

### M206: Stat block, Disposition and Notes under the file (built, 2026-12-02)
- The shared templates, unchanged, restyled by the scope; a field beside a row's buttons (the quality to add) stands at
  their height. Motivation and appearance are fields on the Disposition tab alone; the Field tab has no build field.

### M207: Modern is the default, and the clean-up (built, 2026-12-02)
- **Defaults.** `ModernAgentSheet` and `ModernNpcSheet` are registered `makeDefault`; the Classic agent and NPC sheets
  are a choice in Configure Sheet, and the `agentSheet` setting still offers Classic per browser, its world default now
  falling back to the agent file. A world whose GC chose a default keeps it; an actor's own pick wins. This is the
  default half of M154 (the agent file's), done here by Alex's word of 2026-12-02; vehicles and organizations keep
  Classic.
- **The suite** makes the Classic NPC sheet the world's default for its run (`CLASSIC_NPC_SHEET` in `harness.js`), as
  it makes the agent file this browser's, since the NPC tests were written on Classic; the wiki's pictures pin their
  actors to the Classic sheets their words describe.
- **Gone:** `templates/actor/npc/header.hbs`, `npc/skills.hbs`, `actor/health-stats.hbs` and its partial, and
  `spycraft.npc.tabs`.
- **Tests.** `npc.smoke.js`'s "npc file" block (the window, the rail's meters, stamp and saves, an observer, the
  attacks and Reload, the skills' rolls, filter and search, the actions, the shared tabs, folds kept open, the default);
  `layout.smoke.js`'s NPC file sweep (three NPCs, both looks, 920 and 720, play and edit, rail, card, Field, Stat block
  and Disposition) and its M189, M125 and M144 tests on the file's markup; `a11y.smoke.js`'s NPC file run. The
  combat batch's conditions-search test moved to the Classic NPC sheet, the one sheet left with that search box.

Smoke (2026-12-02): `smoke:all` ran 201 batches with the defaults flipped: one failure, the combat test above (fixed,
passes), and m115's diving test failed once in its group and passed on the retry. The `a11y` batch's file tests and the
`layout` batch's NPC tests pass; the text-centring audit found nothing on the NPC file's rail, card, Field and Stat block
tabs at 1, 1.25 and 1.5 in both looks. Not done: the by-hand pass in Foundry (§4.4 of the plan) and the wiki's pictures,
which still show the Classic sheets, pinned to them.

## M208: A player's build needs no approval (built, 2026-12-06; smoke-tested on Foundry 14, 2026-12-16)
Alex (2026-12-06): a player's finished build shouldn't wait for the GC. They start play at once, and the GC looks the
sheet over whenever they like.

- **Finish writes the agent.** A player's Finish in creation mode goes the GC's way (`commit`, `writeBuild`,
  `createAgent`), on a new agent or one of their own. The sheet opens, and in a game that starts above Level 1 the next
  level's window opens for the player (p29), as it did for the GC; the approval's whisper used to send them to Level up
  on the sheet. Level mode is as it was.
- **Players who may not create actors.** Foundry lets only Assistant GMs and up create actors by default, so a player
  without `ACTOR_CREATE` asks the active GM's client through a `createAgent` query (`CONFIG.queries`, after 1.0's
  `requestGM` socket but in the shape v2's other GM requests take). It creates the agent as the player's, clears their
  draft and makes it their character. No GM logged in warns `spycraft.builder.noGM`; a failure warns `createFailed`.
  Both keep the build to finish again. The query uses Foundry's own channel, not the weapon effects' `system.<id>`.
- **The GC is told.** A player's Finish whispers every GC "{user} made {name}." with an Open the agent button
  (`module/actions/build-notice.js`, `templates/chat/build-notice.hbs`). It's a notice: nothing waits on it.
- **Gone:** `module/actions/build-review.js` and its flags; the builder's locked state, review banner, Withdraw and Send
  back; Send to the GC and Approve on Finish; the Actors directory's Review buttons; the agent sheet's Review the build
  and Waiting for the GC; the agent file's Pending approval stamp; `templates/chat/review-card.hbs`, the step's inert
  wrapper and their CSS; `spycraft.builder.review.*`. The archetype's banner keeps its look as `spycraft-builder__banner`.
  The GC building a player's agent for them keeps its title (`spycraft.builder.playerTitle`).
- **Tests.** `builder-review.smoke.js` is now `builder-launch.smoke.js`: the New Agent macro, the GC's own build, a
  player's new agent made by the GC's client with the player as owner and character, the level window opening at
  starting level 2, and the GC's notice and its button; and a build on a player's own agent written at once.
  `file-stamp.test.js` drops the pending stamp.

Built where there was no Foundry. Its batches (`builder-launch`, `builder`, `archetypes`, `agent`, `layout`) ran in the
full run on Foundry 14 on 2026-12-16.

## M209: Fixes from the Level 20 live test (built 2026-12-06; smoke-tested on Foundry 14, 2026-12-16)

On 2026-12-05 an agent was built to Level 20 by hand (Daring, Soldier of Fortune; Soldier 5 / Sniper 10 / Scout 5)
and played. The plan was `PLAN-level-20-fixes.md` (in git history at `6f6075a9`); the design notes are under
"Fixes from the Level 20 live test (M209)" in `docs/design/architecture.md`. Built in a cloud session, which has no Foundry: `npm test`, `npm run lint`
and `npm run build` passed there; the smoke tests below ran in the full run on Foundry 14 on 2026-12-16.

| # | Issue | Done |
|---|---|---|
| 1 | Magic Touch added +0 to attacks | Its rule reads `@gained`: +1 from Sniper 5, +2 from 9 (p82). A guard test over every class's staged abilities. |
| 2 | Weapon Focus stacked with a forte held, and offered Unarmed and proficiencies not held | Both fortes are typed `forte` and count once (p30, p178); the pick list offers held proficiencies, never Unarmed (`pickExclude`). |
| 3 | Class ability options never asked for in the builder | The Class step shows them; `abilityPicksOpen` blocks there until they're made (`module/rules/ability-picks.js`). |
| 4 | A Specialty's "any X feat" not enforced | `originFeatTree` blocks on the Feats step (p22–28). |
| 5 | A feat's pick can't be made in the builder | The Feats step's owned list has each feat's option and pick; `featChoice` blocks there. |
| 6 | Undo this level acts at one click | It asks first, and says what stays. |
| 7 | A class ability's feat reported as the Specialty's | `classFeatMissing`. |
| 8 | Great Fortitude and the like shown as "Origin (Insight)" | They raise the base save (p176); the total is the same. |
| 9 | A second base class lists its core ability | Left out of its abilities and the builder's lines (p30). |
| 10 | The attack dialog's read-out ignores Distance, Aimed, Braced and the trade-offs | `attackEstimator` works the estimate out again for the dialog's choices; another action or a trick says it counts at the roll. |
| 11 | Weapon rows leave out the forte and One Shot | `standingAttack`: the forte, the loaded round and weapon-only rules, in the bonus and the error and threat ranges (p30, p82). |
| 12 | Past an archetype's Level 10 plan, the level window still follows it | It says the plan has ended. |
| 13 | Combat Instincts offered against an attacker who isn't adjacent | Needs `adjacent` (p174). |
| 14 | Wording | "Picks used"; "Fortunes of War II", "Fight On". The dialog gives no box to a rule the action and trick settle, and knows the range band. |

- **Phase 6** was built afterwards in another cloud session, also without Foundry.
- **Unit tests:** `tests/rules/class-numerals.test.js`, `ability-picks.test.js`, `feats/m209-level-20.test.js`,
  `weapon-rule-parts.test.js`, and
  new cases in `feats/m137-fixes.test.js`, `agent.test.js`, `creation.test.js`, `classes.test.js` and
  `modifiers.test.js`.
- **Smoke tests:** `feats` (Combat Instincts adjacent and at 20 ft., Great
  Fortitude's card, Weapon Focus's list), `builder` (Fight On's choice at creation and Soldier 3, the Specialty's tree,
  Weapon Focus's pick, the Scout's line without Trailblazer), `agent` (Undo asks), `archetypes` (Level 11 past the plan)
  and `layout` (the Class step's choices at creation and Soldier 6, the Feats step with Weapon Focus owned, the attack
  dialog's note for another action); phase 6's in `m137-fixes` (a Sniper 9's rifle row, the bolt-action dialog's boxes)
  and `combat` (the read-out with Aim and a distance typed).
- **Checked by script instead of `premades --check`:** no premade or archetype plan gains `abilityPicksOpen` or
  `originFeatTree`.
- **Decisions on the plan's open questions** (the plan's defaults): existing agents may gain the new warnings, and the
  GC can override them; Undo leaves the level's feats and the rest, and says so; an unchosen feat pick blocks; the
  Specialty's tree is filled leniently. A cross-class entry whose slots come from its table cell (Ph.D.) now asks for
  its own options only once picked, so a Pointman who never took it isn't warned. Small words in ability names stay
  lower case unless first or last, which matches the packs' own names ("Fight On", "All According to Plan").

## M210: The Bag Full of Guns supplements (built 2026-12-06; smoke-tested on Foundry 14, 2026-12-16)

Alex asked for four Spycraft 2.0 supplements to be supported, the "Bag Full of Guns" PDFs by Crafty Games (*This Is
My Rifle* and *Red Heat*, 2006; *This Is My Gun* and *Dragon's Fury*, 2008; `Q:\TTRPGs\TTRPG Books\Spycraft\Full\`),
with their gear in the packs and their text read by the importer. Each is OGL v1.0a, all its portions Open Game
Content but for the Spycraft marks and product names (`docs/LEGAL.md`, `LICENSE-OGL.md` §15). The design notes are in
`docs/extraction.md`; the brief is `docs/plans/m210-bag-full-of-guns.md`.

| Piece | Done |
|---|---|
| The books | `module/rules/books.js`: each book's key, title, page count, printed-page offset, landmarks, file names and quality pages; `sourceBook` reads the book from a `source` ("Bag Full of Guns: Red Heat p6"). |
| Extraction | `npm run extract -- --book <key> [--table]` to `.extract/books/<key>/`; `scripts/files.js` `pagePath(mode, page, book)`; `npm run book:push` carries the books' pages; `npm run overlap` reads them. |
| Parse | `scripts/parse/gear.js` BOOK_TABLES and EXPANSION_TABLES: 11 tables (titled "Table N:", or untitled in *This Is My Rifle*); a weapon's category, folder, noun and icon from its group heading; `tables.js` mends cells split on a wide gap, two-piece model names, indented configurations and merged header labels; `npm run parse -- --only gear` keeps a book's entries when it isn't extracted. 195 new entries, foldered by book. |
| Text | `packs/text/bfog-*.json`, descriptions in our own words (overlap at 8 words: none). |
| Qualities | CMF, LUG, MIN, MOD, NSP, PUN, SPL, SUB and 2RB in `module/rules/weapons.js` and `languages/en.json`; `parseQualities` takes a code opening with a digit; the supplements' Available For phrasings and built-in upgrade names (`gear-fit.js`, `gear-rules.js`); the three complete gadgets as Mechanisms with note rules. |
| Importer | `importBookText(key)`: each book its own file (`book-text-<key>.json`) and setting (`bookTexts`), merged by `mergeBookTexts`; `module/rules/book-aliases.js` names what a book writes an entry up under; the Rulebook Importer window has a row per book; `bookPdfs` keeps a copy of each PDF, the Rulebook PDF window points the world at each, the reader opens any. `node scripts/book-items.js --book <key>` and `book-audit.js --book <key>` run the read in node: every entry found but six Dragon's Fury rounds the book never describes. |
| Tests | `tests/rules/books.test.js`, new cases in `tests/parse/gear.test.js` and `tests/packs.test.js`; `tests/foundry/layout.smoke.js` draws the importer's rows per book. |

- **Smoke tests:** `layout` (the importer and setup windows), `apps` (the importer's empty state).
- **Open:** the supplements' PUN differs between *Dragon's Fury* (4 subdual unless Strength 16+) and *This Is My Gun* (4
  less the Strength bonus); the hint follows the later book. Dragon's Fury's Chylevsky device has no upgrade row, so it's
  described on the pistols that carry it and skipped as a factory upgrade. The *Print* PDFs have more pages than the
  *Full* ones; the importer expects the Full files and asks before reading another.
- **The qualities in play (F-063, live test fixes):** all nine act. 2RB, PUN and MIN in `module/rules/combat.js`
  (`shotsUsed`/`hitsFor`, `punishingSubdual`, `insideMinimumRange`); SPL as the damage card's Splash button
  (`footprintAdjacent`, `splashDamage`); SUB underwater (`submersiblePenalty`, `SUBMERSIBLE`); CMF as a box on Sneak/Stash
  Item (Scenery) and Tactics/Ambush (`camouflagedRules`); LUG in fitting and the loadout's warnings
  (`limitedUpgradeBarred`); MOD as a weapon's Reconfigure (`module/actions/modular.js`); NSP in `attackBasics`
  (`nonStandardCategory`). Read from our hints: the supplements' text isn't in the book repo, so check them against the
  books on the PDF machine.

## M211: Foundry 13 as well as 14 (built 2026-12-11; smoke-tested on Foundry 14, the full run on 13 to do)

Alex asked for the system to run on Foundry VTT 13 as well as 14, from one codebase, the way Stonetop does: everything
the two cores spell differently goes through one module gated on `game.release.generation`. The brief is
`docs/plans/m211-foundry-13.md`; the design is in `docs/design/architecture.md` "Core versions (M211)". Two rules
corrections ride along on both cores: a length in rounds ends at the start of the **prompting** character's Initiative
Count (p348), and cones are drawn as grid squares (p345–347). Built in a cloud session: steps 1–7 and 10 are done, `npm
test` (344 files, 19,314 tests), `npm run lint`, `npm run build` and `npm run wiki` were clean. On 2026-12-16
`npm run smoke:all` ran on Foundry 14, and `boot`, `m155-conditions`, `org` and `queries` passed on 13. **The full run on 13
and its triage (step 8) are still to do.**

| Piece | Done |
|---|---|
| Manifest | `system.json` compatibility minimum 13, verified 14.363. |
| Compat | `module/foundry-compat.js` (rows A–K: deletions, replacements, read-backs, `deepEquals`, query askers, chat modes, context-menu entries, effect timing and expiry, Region data and shapes, `placeRegion`); the pure half in `module/rules/core-compat.js`; `module/apps/region-picker.js` places a Region on v13. ESLint's `coreSpellings` rejects the raw spellings elsewhere. |
| Rows A–D | Every `-=`/`ForcedDeletion`, `==`/`ForcedReplacement`, read-back and `utils.equals` in `module/` goes through the module; `world-store.js` `storeChanges` takes the deleting entry. `guarding.js`, `identities.js` and `builder-launch.js` read changes with `touches`, which also sees the system's whole flag scope deleted (missed on v14 before). |
| Row E | Senders add `askerData`; `registerQueryAskers` (at `ready`) wraps every system handler with `withAsker` and turns `CONFIG.queries` into a Proxy that wraps a system query set later, with a warning. |
| Rows F–G | `cards.js` `applyChatMode`; `SpycraftCombat#rollInitiative` reads either core's chat-mode option; the tracker's six menu entries are `contextMenuEntry`s. |
| Rows H–I | `effectTiming`/`effectDuration`/`effectStart`/`isTimed` for every timed effect; `prompter` through `addStatuses`, `addStatus`, `addStatusWithAdds`, `addStatusFor`, `gainConditionOn`, a `Hit`, save consequences and `rollHitSaves`; `module/actions/effect-expiry.js` expires effects on v13's active GM (turn starts, clock moves); `effect-registry.js` idles without a registry. |
| Rows J–K | `coneSquares` (`module/rules/areas.js`) and `coneShape` draw cones as polygons of squares with `flags.<id>.cone`; `regionData` on every create and update; readers through `regionShape`; `pickPoint`/`pickBlast` through `placeRegion`. |
| Tests | `tests/foundry-compat.test.js`, `tests/rules/core-compat.test.js`, `tests/query-askers.test.js`, `tests/effect-expiry.test.js`, new cases in `tests/rules/areas.test.js`, `tests/effects.test.js`, `tests/world-store.test.js`; smoke tests read effects through the module, and new ones in `m155-conditions` (p348: the shooter's count, a count passed, moved counts, lengthening, the clock, minutes), `areas` (a cone's Region against `coneSquares`, an old cone, a blast's Ground Zero), `combat` (a real tracker right-click, a blind card whispered to the GCs, agent reset). |

**Whose count a length runs to (p348).**

| Where | Prompter |
|---|---|
| `damage-card.js` `hitFrom` → `damage.js` `applyPlan`; `area.js` blast hits | the attacker |
| `damage.js` `resolveSave` (ouch, knockout, electric nausea, conditions, Cover Fire's suppressed, stun/blind) | the consequence's prompter, else its attacker |
| `area.js` a standard NPC's blast stun, the blast's Fortitude consequence, `resolveBlastStun` | the attacker |
| `feat-rules.js` hit-part statuses, Knock Out, feat saves; the feat's own status | the attacker; the feat's user |
| `grapple.js`, `maneuvers.js` (tricks, maneuver statuses, Undermine) | the winner, actor or maker |
| `suppression.js` moving through the zone; `lay-down-fire.js` | the shooter |
| `sweeps.js` lecture; `field-gear.js` flashlight | the Virtuoso; the item's holder |
| `critical-miss`, `campaign-play` catch phrase, `concentration`, `endurance`, `organization` and `action-dice` Defense boosts | the character themself |
| The HUD toggle, the tracker's give-condition, the round's shock, a quake, contagion, smoke, surgery | none: the effect starts at whoever is acting (v14's own start) or counts by the clock |

- **Changed on v14 too:** the two rules corrections; cones no longer show core's measurements, since they're polygons;
  `freshBreath` (`hazards.js`) deletes as nested entries, like `world-store.js`, not the plan's dotted paths.
- **Not checkable without Foundry:** whether v14's `_preCreate` keeps a `start` given at create (if not, a new status
  runs from whoever is acting, not the prompter); whether v14's rounds `remaining` counts from a start whose turn has
  passed this round; whether v13's `updateSource` keeps the timing's `flags.<id>.start` beside the other flags; the
  v13 picker; a cone polygon's `testPoint`. On v13 a second, non-active GC's queries come with no user and are refused,
  since a claimed GM is never believed.
- **To run on the Foundry machine** (as written when built; the paragraph at the top says what has run since; commands in
  the plan's §4): V14 and V13 `--batch boot` (V13 7/7, 0 page errors, 0
  invalid documents), then V13 `--batch layout`; the new smoke tests on both cores; V13 full (read `docs/testing.md` on
  `--changed` first, so the v13 run doesn't replace v14's baseline) and triage each failure as step 8 says; V14 full,
  with no new failures and no deprecation warnings; the bundle boot on both (`npm run smoke -- --bundle --batch boot`,
  with and without `FOUNDRY_APP`); the API re-check script. Record the counts here.

## M212: The December 2026 gap audit (built 2026-12-24; unit-tested, not smoke-tested)
Every chapter was read against the packs and the code (nine slices, PDF p13–470 and the cards). No item, feat, class
ability, Strategy, campaign quality, NPC quality or stock NPC was missing, and the tables compared matched. These are
the gaps it found, fixed as written. No errata list could be found online (the second printing folds the errata in), so
where the book disagrees with itself the ruling is written beside the rule. Nothing here has run in Foundry.

- **Size (Table 5.13, p351).** A special character's Con-based wounds are scaled by Size, 1/8 to 6× (`sizedWounds`,
  `module/rules/damage.js`), for agents and special NPCs; a standard NPC's Damage save isn't (p349). Small carries
  ×3/4, not p219's ×1/2 (the text's list drops Tiny), and Small and smaller loads round up. The Squares column is kept
  as a rule (`sizeSquares`) but nothing resizes a token: the column is the largest footprint and real ones vary.
- **Underwater (p351, Q4 answered).** A melee weapon that adds Strength deals half its whole damage, rounded up.
- **Needs (p351).** The Rest dialog gives the food and fluid amounts, 2 quarts in heat over 90°F.
- **Triumph (p90).** Unchanged: Example 2 adds the dice to the capped result, which `resolveCheck` already did. A test
  pins it.
- **Automatic grenade launchers (Table 4.57 Ω, p272).** The AGS-17 and Mk. 19 fire only from the tripod or a vehicle,
  in Single-Shot, Burst or Full Auto, 1 shot a volley (`mountOnly`, `volleyShots`).
- **Items the tables leave out.** Optic mount (bows only, p319) and tactical goggles (p287) are entries, with the
  values the book doesn't print left blank for the GC. "Bow or crossbow" ammunition now fits crossbows.
- **81mm illumination (Table 4.62, p277).** The misprinted blast is read as 750 ft., as the 120mm round that burns as
  long lights (Table 4.29), not 550.
- **Vehicles.** A Maximum depth column (submarines, the submersible sled); wind- and Skydiving-driven speeds show that
  word; the assault boat's 3-minute inflation is a note. Mechanics/Optimize reaches a vehicle's Acceleration or
  Turning, one at a time (p142).
- **Notes** for convertible and compatible firearms (p307–311) and the Bouncing Betty (p314). The Common Items fields
  suggest the book's sample list (p215). Net Worth divides by 5, 10, 100 or 1,000 (p223, p442).
- **Dragon's Fury.** The six rounds the book gives no text read the paragraph of the weapon that fires them.
- **NPCs.** A bare "seek on command" keeps the quality, its target left to the GC (p452, p458). Natural attacks follow
  Table 7.12 (p451): each keeps its own kind and is a Standard Attack or a Kick action; squeeze and swallow only in a
  grapple, their ranges on its Athletics checks; trample and swallow need a smaller target; poison links to an attack,
  which gains injector. The Academic, Tool-Pusher and Black Bear show their printed XP (`xpPrintGap`). Seductive's +4
  counts on every check p459 or the check's own text names, Persuasion included (F-329 partly reversed).
- **Checks.** An "Other use" takes any of the six attributes (p89–90). Task-based Knowledge checks can be group checks
  (p101; a directed one goes by career level, our reading). A Streetwise Bribe's time rises with what's bought off its
  DC (p165). Therapy needs a patient who can concentrate (p145). An invented contagion's stopped bleeding rolls 1 in 6
  an hour to start again (Table 2.41, p155). Persuasion's hint bars risking a life (p135).
- **The GC's bans (p43, p67, p210).** Classes, feat trees and feats left out of the campaign, on the Campaign page
  (`campaignBans`): not offered, and a warning on whoever holds one.
- **Characters.** A class granting a feat already held gives a pick from the same tree (p173). The Virtuoso's entry
  checks for 6 ranks in a skill (p86). The Snoop's Level 20 cell reads 2/mission; `docs/rules/characters.md` tables
  every cell that differs from print. Martial arts styles (p188–189) are data and a wiki page.
- **Dramatic Conflicts.** Strategy descriptions and the tracker read right at one pick and say what each extra pick
  adds. The new-conflict dialog says when a manhunt can start (p384–385). The infiltration Crisis is recorded as the
  sixth card-against-chapter disagreement.
- **Second pass (2026-12-24), what the first left.**
  - **Concentration outside a fight (p103, p145, p149).** A concentration check longer than one action holds its maker,
    and Therapy's patient, for its time on the game clock: the status expires by itself, carries through fights, ends
    with the scene or mission, and its notice card has the GC's End and Distraction buttons. A varying time is asked
    of the GC ("Set the time"). Each interrupted round lengthens the work by a round, in a fight too. An hour-long
    check made in a fight is now clock-timed. Over 8 hours, the status covers the day's 8 and the card names the rest.
  - **Martial arts styles in the feat trees.** A style select in the builder's filter bar and on the feat tree
    window's top line numbers the style's four feats and shows the agent's progress; a suggestion only.
  - **Bans refused.** One `preCreateItem` gate (`mayAdd`, `module/rules/campaign-bans.js`) refuses a player a banned
    feat or class on every route onto an agent, a class-granted or lent feat included; the GC may still add one.
    Further levels in a banned class already held aren't blocked.
  - **Parser and packs agree.** The prose parsers read the extracted pages as they are (`FEAT_FIXES`, `SPLIT_NAMES`,
    more `CLASS_OVERRIDES`, the Con Artist's Short Con III cell), a re-parse keeps Test Subject's options and an
    ability's own picks, `--only` takes classes, talents, specialties and feats, 26 pack files were regenerated for
    key order alone, and `tests/parse/pack-agreement.test.js` holds `npm run parse -- --check` clean where `.extract`
    is.
- **Left:** tactical goggles and the bow's optic mount have no printed stats (p287, p319), so the GC enters them; food
  and fluids are ticks with the amounts shown, since the book gives nothing to track; `npm run premades -- --check`
  needs Foundry.
- **Third pass (2026-12-25).** A world's class items take an ability's own `picks` on sync (`abilitiesWithRules`,
  `module/rules/feat-rules.js`): the Soldier's Weapon Specialist and the Virtuoso's Field of Expertise, their rules
  versions raised so copies already marked current take them. A feat tree window or a builder left open follows the GC's
  bans and the season's qualities. Feat training makes the new feat before it takes the old one away.
  A later Optimize check ends an earlier boost whatever comes of it, and its error's Damage save reads the rating the
  check was on, not the earlier boost's (p142).
- **To run on the Foundry machine:** `npm run smoke -- --batch layout` (the Campaign page's bans, the NPC Reward
  panel's "As printed", the vehicle sheet's Maximum depth, the new-conflict hint, the Common Items suggestions), then
  `npm run smoke:all -- --changed`. The second pass adds the feat tree's style select and step tags, and the two
  Concentration cards, to the layout batch; `medicine`, `body`, `m141-checks`, `m116-lingering`, `m95-sick-bay`,
  `feat-tree`, `campaign-setup`, `environment`, `feats`, `builder` and `repair` are the batches most likely to show something.

## M213–M215: The Night Desk, a tutorial mission with a coach (built 2026-12-25, not yet run in Foundry)

Alex asked for a tutorial that runs a new GC or player through the rules in a very short adventure, with pop-ups
explaining them, and chose to have the solo and the group version planned. The brief is
`docs/plans/m213-m215-tutorial.md`. M213 is the coach (a panel and a ring round what it's talking about, each step ending
when the reader has done the thing), M214 the mission for one person at the GC's browser, M215 the same mission for a GC
and their players. Its step 0 needs the Foundry machine.

Built: M213's step 1, the coach's logic in `module/rules/tutorial.js` (`tests/rules/tutorial.test.js`). It keeps a reader's
place, takes signals, shows each moment once, holds a group at a chapter's end, picks a stored run up again and checks a
script for mistakes.

Step 2, the panel and the ring, was built ahead of step 0's answers: `module/apps/CoachPanel.js` and `coach-ring.js`, with
`templates/apps/coach.hbs`, `styles/tutorial.css` and the placing in `module/rules/coach-place.js`
(`tests/rules/coach-place.test.js`). It was driven in Chromium with stand-ins for Foundry's API and core's styles, in both
themes and at 1.25× and 1.5×, with the layout and accessibility audits clean. Its smoke batch (`coach`) and its test in the
`layout` batch are written but not yet run in Foundry.

Steps 3 and 4 finish M213: the signals, read from the real cards, fight and windows (`module/rules/tutorial-signals.js`,
`module/tutorial/watch.js`, batch `tutorial-signals`), and the coach in the `a11y` and `hints` batches.

M214 is steps 5 to 8. The mission's script is `module/tutorial/night-desk.js`, its map and cast `module/tutorial/scene.js`,
and `module/actions/tutorial.js` starts, resumes and clears a run (`tests/tutorial.test.js`, `tests/rules/tutorial-run.test.js`).
It's opened from the welcome card, Game Control's Mission page or `game.system.api.openTutorial()`, and both guides say so.
The `tutorial` batch plays it through twice, once well and once badly, and compares the world before and after.

M215 is steps 10 to 12, built ahead of step 9 as Alex asked. The script is `module/tutorial/night-desk-group.js`, a track
for the players and one for the GC. `module/rules/tutorial-group.js` holds the rules for places, gates and what the GC's
browser sees for a player, `module/actions/tutorial-group.js` runs it on each browser, and `module/actions/tutorial-world.js`
makes and clears what both versions share (`tests/tutorial-group-run.test.js`, `tests/tutorial-group-setup.test.js`). It's opened from Game Control's Mission page
or `game.system.api.openTutorialGroup()`. The `tutorial-group` batch plays parts of it with a GC and one player.

- **To run on the Foundry machine,** on 14 and then 13: the macro `tests/spikes/m213-coach-checks.js` (plan, step 0), then
  `npm run smoke -- --batch coach,tutorial-signals,tutorial,tutorial-group`, then `--batch layout,a11y,hints,welcome,gm-toolkit,combat`, and
  `npm run wiki:shots -- --only tutorial-coach`.
- **Shared code changed with it (2026-12-26),** for batches `m128-briefings,m154-crowd,m143-conflicts,m144-events,m63-time,m147-doppelganger,gc,intel`:
  a deleted briefing leaves the Intel Phase's board as it leaves the Intel files; `playedInCampaign` and `playerAgents`
  (`module/actions/action-dice.js`) say whose agent counts, never the tutorial's, in the intel
  picker and on the Action dice page as well; Roll NPCs leaves out the solo tutorial's
  agent; and every chat card carries the system's `card` flag, which clearing the tutorial's chat goes by. A
  Doppelganger copy still takes its teammates' scene rules and can still be charged with exposure, since the Faceman plays
  on its sheet (p37), but isn't counted as a second member of the team.
- **Fixed after a code review (2026-12-26),** unit-tested (`tests/tutorial-solo-run.test.js` among them), for the same
  batches: a boost that falls short leaves its card up for another; a climb skipped isn't one that fell short, and the
  request has to have its DC of 20; "I'll talk" can be taken after going Back; Show me goes back to the run's map from
  another scene; a solo run is told of its clearing up and of the GC who takes it on, as a group's was; a run cut short
  while it was made is cleared up, and a stage cut short is set again; and gear fitted to a player's own agent fits the copy.
- **Fixed after a second review (2026-12-26),** unit-tested, for the same batches: the GC's dice are the campaign's again
  once the coach is put away or at its end, so clearing up asks about them; Clear up pressed during the set-up stops it; a
  finished or closed group coach stays away over a reload; a run isn't begun over another GC's; a fold open in "What you
  didn't see" stays open as the players move; a copy the GC makes of a tutorial character is kept; and a fight's cards
  that name nobody carry its id (`ofCombat`), so the tutorial's go whichever GC's browser posted them.
- **Fixed after the merge into `develop` (2026-12-26),** unit-tested, for batches `b04-offers,m108-sure`: Convincing (p36),
  on the GC's hidden cards and the player's own, is offered only to agents in the roller's game (`sameGame`,
  `module/rules/tutorial-run.js`), so a tutorial agent never spends it on a campaign check, nor the campaign's on the
  tutorial's.
- **Then step 9:** Alex, or someone who has never played, plays it, alone and then with a group. Two or more
  players at once can only be checked by hand.

## M216: The Dramatic Conflicts audit (built 2026-12-25; unit-tested, smoke not run)

Alex asked for each Dramatic Conflict to be run through against the book for missing mechanics or rules. Seven
readings, one per conflict and one of the shared engine, compared PDF p365–397 and the strategy cards (p478–493) with
the code. All 137 Strategies, Tables 6.1–6.17 and the endings matched; nine rules were wrong and a dozen partial. The
design is in `docs/design/architecture.md` "The Dramatic Conflicts audit (M216)"; the rules summary in
`docs/rules/dramatic-conflicts.md`. Built in a cloud session: `npm test` and `npm run lint` are clean; **no smoke test
has run**.

It was numbered M212 on its own branch, and its commits say so; it took M216 when it was merged into `develop`
(2026-12-26), which had given M212 to the gap audit. Insane Stunt's travel limit was already there (F-238), so
`develop`'s version of it stands.

| Piece | Done |
|---|---|
| Bugs | Wanted hunt's authority (`events.js`); Crisis before the Lead ends any conflict; no cap lift from a conflict round's threat; duress never lowered; the cracked-before discount once; Smash for powered aircraft only; Insane Stunt on foot or personal; Long Gone out of the chase; Breaking Points' and Hold Out's pace by role (`conflictRole`, rules version 4). |
| Gaps | Hacking software from the computer (`softwareOn`, drawer's Security field); quick hack's tags; the Prey's vehicle trapped (`chaseTrapped`); mismatched chases refuse rounds; favors after a seduction; a publicity edit ends the hunt; a called-off hunt's scene escape (`conflictBars`); one money-spent band; string-along's 4 dice; Revelation's dice by facts given; `restoreMemories`' bar; flat sides' threats and errors (`flatActivate`); Therapy and R&R in a conflict (`takesPart`). |
| Docs | A sixth card/table disagreement (the infiltration Crisis) and the readings kept: Stress on the losing side, an organization's Security bonus for every skill, a world quality's Lead shift once a round, Core Command can't restrict. |
| Tests | `tests/rules/conflict-audit.test.js`; changed cases in `conflict-strategies`, `conflict-endings`, `conflict-view` and `m63-conflicts`; `tests/foundry/m216-conflict-audit.smoke.js` (not run) and `m123-endings`' string-along. |

**To run on the Foundry machine:** `npm run smoke -- --batch m216-conflict-audit`, `--batch m123-endings`, `--batch
m60-closing`, `--batch m76-drivers`, `--batch conflict` and `--batch layout` (the ended seduction's favor row and the
flat side's activate buttons are new markup), then the full suite with `--changed`.

## M217: User-experience fixes (built 2026-12-30; unit-tested, smoke not run)

Alex asked for the weak points in the system's user experience, then for all of them to be worked through. The list came
from reading the code, not from play. The design is in `docs/design/architecture.md` "User-experience fixes (M217)".
Built in a cloud session: `npm test`, `npm run lint` and `npm run build` are clean; **no smoke test has run**, and
nobody has looked at the new markup in Foundry.

| Piece | Done |
|---|---|
| Rolls | Shift-click rolls at once (`quick` on `rollSkillCheck`, `rollKnowledgeCheck`, `promptSave`); a requested roll's window rolls with one press, with a tick for the options; Request a Roll remembers its last roll and DC; searchable selects (`module/apps/search-select.js`). |
| Hits | "Roll damage, no critical" on an unactivated threat; a deleted, unapplied damage card frees the roll; "Apply the hits" on a group card; the `gcAutoApply` setting, off by default; damage cards fold under their reports (`module/chat/hit-folds.js`). |
| Guards | The round's end asked once; `onceAtATime` on ending a scene or mission, a new mission, the award, the builder's Finish and Start session; a question to another client closes before its asker gives up; confirms on the Intel window's ×, an NPC's Talent or Specialty replaced, the Politico's End the combat and the Level 5 test macro; an awarded die taken back. |
| Typing | `KeepTypingMixin` on the sheets, the Mission Ledger and the turn panel. |
| Getting started | The welcome card's first steps, and a player's own card; the ? in title bars (`module/apps/guide-pages.js`); a Guides pack folder; a glossary; the guides' settings pages brought up to date, with keys and quick rolls. |
| Finding things | Browse gear, Find a feat, Group check and Hazards on the Mission page, clearer words on the edit switch, empty lists and Stop using the text. |

**Reviewed after building (2026-12-30),** by a second reading of the whole change; what it found is fixed: words left in a
searchable list choose the entry marked, or stop the press and say so; Shift-click on a request card's button; hits with a
module's choice still open (a seat shield, a missile, Spirit Basics) never apply themselves; a damage card that was used
in any way doesn't give its roll back; a card still offering Dead to Rights or Head Butt stays open; hits apply
themselves only once the attack card has recorded the roll; and an award, or taking one back, counts once a double click.

**Left alone:** the "Combat tab" in NPC qualities' texts is right, since the NPC file has one; the ledger's Clear already
asks; the Intel window's fact folds still close when it redraws; and the notes' enriched text isn't cached.

**To run on the Foundry machine:** `npm run smoke -- --batch m217-ux`, then `--batch layout`, `--batch welcome`,
`--batch hints`, `--batch queries`, `--batch intel`, `--batch m154-crowd` and `--batch gm-toolkit`, then the full suite
with `--changed`. Look at the ? button in the ops windows' title bars, the Classic Inventory heading's glass, and the
awards cell in the Action dice table.

## Before going public
See "Before any public release" in `docs/LEGAL.md`, and M54's rename. The Spycraft name is Product Identity.
