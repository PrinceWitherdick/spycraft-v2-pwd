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
  story-critical, fearless, meek, strong-minded, all thumbs) apply themselves; the rest show as
  reminders. Feats, Talents and Specialties are owned items that count as their qualities.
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
  Subplots and allegiance. The rest are reminders.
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
   until the agent is created. A player's build goes to the GC, who approves it or sends it back
   with a note, from a whisper, the directory or the agent's sheet. Smoke-tested from both clients
   (`builder.smoke.js`, `builder-review.smoke.js`).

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
effects. The milestones below cover those gaps, in the suggested order. None is built yet. Check every number
on its page before encoding it.

## M25: GC action dice and dramatic scenes (planned)
- The GC's spends that aren't built (p399):
  - saving a special NPC from death or capture for 4 dice, worth XP as if defeated, with no return this mission;
  - raising an NPC's Defense against a hit;
  - healing an NPC;
  - a d12 DC boost as a card action, once per DC.
- Dramatic scenes (p426):
  - opponents' Initiative doubled, up to 50, and dice to raise an opponent's Initiative Count;
  - up to 3 dice on one DC;
  - the dead can't return;
  - starting one costs 4 dice.

## M26: What skill checks do I — Medicine, recovery and the body (planned)
- First Aid's healing once a scene, and Stabilize for the dying and the poisoned. Surgery shortens an injury and
  heals attribute damage. Treatment fights disease (p143–145, p335).
- Therapy and R&R recover stress with Table 2.34 (p145, p150).
- Bind leaves the target bound with an Escape DC, and Escape frees them (p116–117).
- Falling damage, its stress and sprawl, and the check that cuts it (p338).
- Speed Push, Power Lifting, Forced March and Jump results (p108–117).
- Concentration broken by damage (p103, p149).

## M27: What skill checks do I — social checks, morale and crowds (planned)
- Deception, Influence, Persuasion, Coercion, Domination and Slander shift Disposition for as long as the book
  says. Harassment deals stress (p122, p134–141).
- Morale failures (Table 2.38): Reservation, Extraction, Retreat, Rout and Surrender. Rally (Table 2.49) and
  Crowds (Table 2.7).
- Bribe minimums (p123). The Disposition table's Combat DC used for the recruiting check (p459).

## M28: Gear rules as data (planned)
- Weapons, armor, gear, gadgets, upgrades and vehicles carry rules, applied as feats' rules are.
- Weapon upgrades in attacks (Table 4.60, p317–320). Item and Mechanism bonuses (p278–288).
- The weapon qualities nothing reads yet (p303–304), such as Overheat, Slow Loading and Imprecise. The vehicle
  qualities beyond heavy armor (p294), such as chaff and flares, reactive armor, flammable and ejection seats.
- Written tree by tree, with pack tests, as M13–M20 were.

## M29: Explosives, Disarm and drawn weapons (planned)
- Setting a charge (p314):
  - its check, and a disarm DC of its result + 4;
  - building one from units;
  - detonators and blasting caps;
  - setting off a planted charge, mine or booby trap later.
- Disarm as an attack action (p358).
- Drawn and holstered weapons, so drawing, holstering and dropping cost their actions. Finding an improvised weapon
  (Table 5.12, p349).

## M30: Vehicles outside chases (planned)
- Getting in and out, and the save to bail out. Spin-outs and forced landings. Crashes and collisions outside
  Dramatic Conflicts (p291–293, p336).
- Tables 4.74–4.76.
- Chase leftovers (p367–369): Smash on attack range and Defense, and fuel spent each round.

## M31: Feats that lapse, and the skill table's unused fields (planned)
- A feat or expert class whose prerequisites are lost stops working until they're met again (p66, p173).
- Temporary feats can't meet a permanent feat's prerequisites. Virtual feats pass their limits on (p173).
- The skill checks table's retry limits, bribe, cross-check, crowd and project investment fields applied (p99–104).

## M32: Mission tools for the GC (planned)
- GC Events (Tables 7.2–7.3, p401–405), such as Shoddy Item, Under Review and Marked for Death.
- Table 7.8's gear restrictions taken off the pick budget. Burned and targeted agents losing mission gear (p442).
- Security devices in play: sensors, traps that attack, and locks (Table 7.9, p438–440).
- Exposure infractions flagged when they happen (Table 7.7).
- Dispositions between NPCs, and an NPC's one automatic shift a mission (p459).

## M33: Electronics and the environment (planned)
- Batteries running down and recharging (p225).
- Signals, interference and jamming (Tables 4.64–4.65). Networked computers and the software limit (Table 4.63).
- Sealed armor breached and re-sealed, and keeping out airborne contagions (p286).
- Sleep loss, starvation and thirst (p351).
- Item Complexity, Repair and Sabotage (p143, p226).
- Resource picks (p283–284): Skill and Feat Training, and Tables 4.67–4.69.

## Backlog (planned)
- The DC tables of Chapter 2 (Tables 2.10–2.49) as pickers in the check dialog.
- Stealth results setting hidden (Tables 2.25 and 2.43).
- Inventions (Tables 2.40–2.41).
- A Spending Cash ledger, with Haggle, Gambling and Black Market results.
- Tables 5.1 and 7.1. Check Table 7.16's Product Identity status before encoding it.

## Before going public
See "Before any public release" in `docs/LEGAL.md`. The Spycraft name is Product Identity.
