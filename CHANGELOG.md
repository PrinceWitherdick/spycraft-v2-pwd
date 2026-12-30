# Changelog

Each release has a section here. To make one, rename "Unreleased" to the version, set `version` in
system.json to match, and push a tag such as `v0.1.0`. The release workflow refuses a tag with no section,
and drafts the release with that section as its notes.

## [Unreleased]

Nothing has been released yet. This is everything built so far, by roadmap milestone (docs/ROADMAP.md).

- Runs on Foundry VTT v13 as well as v14 (M211).
- Easier to play (M217):
  - **Rolling:** Shift-click a skill, save, Knowledge check or weapon to roll at once. A requested roll takes one press.
    Long lists of checks and qualities can be typed in.
  - **Hits:** an attack that threatened says when rolling the damage gives up the critical, and a damage card deleted
    before it's applied gives the roll back. A group's hits apply with one button. A new setting, off to begin with,
    applies the GC's own hits as they're rolled. A damage card folds under its hit's report once it's applied.
  - **Nothing lost:** what you're typing on a sheet or in the ledger stays when something else redraws it. The round's
    end is asked about once, and ending a scene or mission, awarding one or finishing an agent can't happen twice. An
    NPC's Talent or Specialty is replaced, the Intel window's entries removed and the Politico's fight ended only once
    you say so. An action die awarded by mistake can be taken back.
  - **Getting started:** the welcome card says what to do first, and each player gets a card of their own. A ? in a
    window's title bar opens the guide's page about it. The guides have a compendium folder of their own and a glossary.
  - **Finding things:** Browse gear on the agent's Gear tab, Find a feat in the feat tree window, and Group Check and
    Hazards on Game Control's Mission page.
- Fixes from a chapter-by-chapter audit against the book (M212): wounds and carrying capacity follow the Size table;
  underwater melee deals half damage; automatic grenade launchers fire bursts from a mount, 1 shot a volley; natural
  attacks follow their table (Kick actions, grapple-only squeeze and swallow, linked poison); "seek on command" survives
  a stat block that names no target; an improvised check takes any attribute; Knowledge checks can be group checks; the
  GC can leave classes, feat trees and feats out of the campaign; a vehicle has a Maximum depth; Strategy descriptions
  say what each extra pick adds. New entries: optic mount (bows only) and tactical goggles.
- Concentration applies outside fights (M212): a long check, and Therapy's patient, is held concentrating for its time
  on the game clock, and each interrupted round adds a round. The feat tree marks a martial arts style's four feats in
  order. A feat or class the GC has left out can't be added to an agent by a player.
- A tutorial (M213, M214): *The Night Desk*, a short mission for one person, with a coach that says what to do next and
  why, and rings what it's talking about. You climb a wall, hide, lie, fight a guard and heal, on the real sheets, cards
  and dice. Start it from the welcome card, Game Control's Mission page or `game.system.api.openTutorial()`. It keeps
  your place, and clearing up takes away everything it made and puts the GC's action dice back.
- The tutorial for a group (M215): the same mission for a GC and up to 6 players, from Game Control's Mission page or
  `game.system.api.openTutorialGroup()`. Each player picks a ready-made agent or a copy of their own and has a coach on
  their own screen. The GC's says what to read aloud and do, and lists where each player is, with Help, Add and Move on.
- Fixes to what the tutorial shares with the campaign: a deleted briefing leaves the Intel Phase window's list; the
  tutorial's agents don't count for teamwork, exposure, Slander and Endorsement or an Agency's growth, and a Doppelganger
  copy isn't offered in the last two; neither is ticked by default as knowing intel, or shown a session's dice on Game
  Control's Action dice page; Roll NPCs leaves the solo tutorial's agent to roll their own; and Convincing isn't offered
  to a tutorial agent on a campaign check, or the other way round.

### Books
- The four Bag Full of Guns supplements (Crafty Games, 2006–2008) join the compendiums (M210): 144 weapons, 36 rounds
  and upgrades, 8 pieces of armor and 7 gadgets from *This Is My Rifle*, *Red Heat*, *This Is My Gun* and *Dragon's
  Fury*, each in a folder named for its book, cited "Bag Full of Guns: Red Heat p6", with nine new weapon qualities
  (camouflaged, limited upgrades, minimum range, modular, non-standard proficiencies, punishing, splash, submersible,
  two-round burst). The Rulebook Importer reads each book you own from your own PDF, as it reads the rulebook, into a
  file of its own; the Rulebook PDF window keeps a copy of each and opens it in the reader; an item sheet's "From the
  book" names the supplement.

### Characters
- A player's finished agent no longer waits for the GC's approval (M208). Finish makes it at once, as the player's own
  and their character if they have none, so they can start play; in a game that starts above Level 1 the next level's
  window opens straight after. A player Foundry doesn't let create actors has the GC's browser make it for them, which
  needs a GC logged in. The GC is whispered "{player} made {agent}." with a button to open its sheet, and looks it over
  when they like. Gone with the approval: Send to the GC, Withdraw, Send back and Approve in the builder, the Actors
  directory's Review buttons, and the agent file's Pending approval stamp. Builds that were waiting for approval are
  builds like any other: their approval mark is cleared when the GC opens the world, and the old whispers about them
  have no buttons.
- Fixes from a Level 20 agent built and played by hand (M209): the Sniper's Magic Touch adds its +1 and +2 to attacks;
  Weapon Focus gives its proficiency's forte, which the sheet ticks and which doesn't add to the same forte held
  already, and offers only the proficiencies the agent has, never Unarmed; Combat Instincts strikes back only at an adjacent attacker. The builder's Class step asks for each
  class ability's choices (Fight On, Perfect Killer, Weapon Specialist…) and won't finish without them, and the Feats
  step asks for a feat's own option and pick there. A Specialty's "any Ranged Combat feat" must be one. Great
  Fortitude, Iron Will and Lightning Reflexes count in the base save, not as an origin's bonus. A second base class no
  longer lists its core ability. A missing feat a class ability names says so, not that it's the Specialty's, and one
  both name is asked for under each. The builder counts a Specialty's "any … feat" as its warning does, so a feat of that
  tree taken by hand fills it there too, unless a class bonus feat of that tree needs it. Choices still open in a class
  the level doesn't go to are asked for on the level's Class step too. Undo
  this level asks first. Past an archetype's Level 10, the level window says the plan has ended. Ability names read
  "Fortunes of War II", and the gear picker counts picks used. A weapon's row on the sheets shows the attack bonus and
  error and threat ranges the roll will use, with the forte, the loaded round and the abilities that always apply to
  that weapon (a Sniper's Magic Touch and One Shot on a rifle). The attack dialog's read-out follows its action and trick
  (Autofire's volleys, a Called Shot, a bounce), Distance, Aim, Brace, hands, melee fire, flanking and trade-offs, and
  says when an action not rolled against Defense (Disarm, Cover Fire, Strafe) will only count at the roll; it no longer asks about a feat the action chosen and the range already settle (CQB Basics up close, Soldier of
  Fortune's Autofire bonus with a rifle that can't Autofire).
- NPCs and animals have a file of their own, after the agent's (M203–M207): the Modern NPC sheet rebuilt in the agent
  file's look, as a paper file or a field terminal (the Modern Sheet Look setting does both). A rail down the left holds
  what the GC needs every round: a special NPC's vitality and wounds, or a standard NPC's damage this scene, and subdual
  and stress, as meters that take "+5" and "-7"; Defense, Initiative and Speed, with DR, the Damage save and Tough; the
  saves, rolled from their tiles; the GC's dice; the conditions; and the injuries and attribute damage. A card over the
  tabs gives the name, type, Threat Level, XP reward, motivation and appearance, stamped Critical or Deceased. The Field
  tab has the attacks as ledger rows, the special actions and feat stances, what the qualities leave in play, each
  quality's reminder, and the skills as one list with Knowledge, filtered to Skilled or All and searched. The Skills tab
  is gone: its rolls are on the Field tab. The Stat block, Disposition and Notes tabs are as they were, in the file's
  look. New worlds open NPCs on the NPC file and agents on the agent file; the Classic sheets are a switch away, in
  Configure Sheet (and, for agents, the Agent Sheet setting).
- No window has a Cancel button at its foot: the Add Condition and Respec windows close from their title bar's close
  button (or Escape), as the Create Dramatic Conflict window does. Add Condition's list now runs to the window's foot.
- A dialog opens in the colours of the window it's asked from, so Rest from a paper agent file is light even when
  Foundry is dark. Magnified night vision sights magnify only in faint light or darker. Personal tailoring and trauma
  plates change how hard armor is to spot, and knee pads, Nomex underwear and tactical glasses can be hidden or found
  too (M198).
- The other targets of a dart's, shuriken's or Hurricane Kick's attacks, and each of a Strafe's, have their whole cover:
  Aquatic Training and Home Turf make it better (p208–209), and Sharpshooter Basics and CQB Supremacy make it worse
  (p183–184), as they always did for the first target. Where the map can't tell, the attack dialog asks for each target
  by name.
- Items open to read, not to edit (M194). Clicking a weapon's, feat's, Talent's, class's, Subplot's or contact's name
  shows its numbers, rules and description, with the fields you use in play (shots and reloads, carried and worn, a
  feat's option, a class's picks). The switch in the window's title bar shows the rest to edit, the pencil on a row goes
  straight there, and a new item opens there. A feat's name used to post it to chat: every item's window has a Show in
  chat button now. A gear item also lists what's fitted to it, each a click away.
- The NPC sheets keep their tools in the sheet, not the title bar's menu (M189). Healing an NPC with your dice,
  boosting its Defense, finding an improvised weapon and draining or recovering a level are buttons in the Combat
  tab's In play panel, and Copy stat block and Import stat block are at the top of the Stat block tab. The menu holds
  only Foundry's own entries.
- The agent sheets do the same (M190). On the Classic sheet, Heal vitality, Heal wounds, Boost Defense, Find an
  improvised weapon, Rest and Strategies are a row under the Action Dice on the Front, with the GC's Drain and Recover
  a level (since dropped, M191). On the agent file the dice spends stay in the rail's Action Dice tray and the rest are a row at the top of
  the Field tab, with Open turn panel there during a fight. Someone who can only view an agent still has Strategies,
  and can open its items to read, as on every sheet they can see.
- Start a chase is a button beside Crash on both vehicle sheets, for the GC, not an entry in the title bar's menu (M192).
- Every drain takes a level (M191). A failed stress save, or a poison or disease that drains, takes another from a
  character already drained, where it used to do nothing. An agent's sheet no longer has buttons to drain a level or
  give one back: the Drained condition does it by hand (on, a level; off, every level back), and the agent's card in
  Game Control says how many levels are drained.
- An agent's organization is one field in the Profile, where it was named twice (a typed name there, a list in a panel
  at the Dossier's foot). Pick one of the world's organizations from its list to link it, or type a name the world
  doesn't have. Linked, the Leader box and what the organization gives follow in the Profile, on the Classic sheet's
  Back too.
- The agent file's Field tab heads the stances and actions from abilities, feats, the Talent and the Specialty
  "Special Actions", as the actions every character has aren't among them.
- An action on the agent file's Field tab opens on its source's own words from the book once the GC has imported it,
  the opening sentence set apart. Before that it doesn't open at all, where it used to show the whole of the feat's,
  Talent's or Specialty's written description.
- A minimized agent sheet, Classic sheet, NPC, organization or vehicle worksheet, or Game Control shrinks to its title
  bar. Their minimum sizes held them at a blank box under the bar (the agent file at 600 × 200).
- A sheet or Game Control shrunk by hand cuts off what it can't fit at its bottom edge, instead of drawing it on below
  the window; the tab rail still hangs off the right. The Modern NPC and organization sheets no longer shrink below
  420 × 260, nor Game Control below 480 × 260.
- Each weapon on the agent file's Field tab says what kind of weapon it is, first on the dim line under its name: a
  firearm's or explosive's category (Holdout Pistol, Assault Rifle, Explosive), a melee or hurled weapon's
  sub-category (Knife, Sword, Hand Grenade; p227). A vehicle's weapons, already named by their type, don't.
- The agent file's Gear list stands each kind of gear under its own head (Weapons, Armor, Gear, Kits, Vehicles…). A
  vehicle's record is a line under its name as the Wealth tab's Possessions draw it, each value after its name in
  small capitals. Other gear keeps its line of words, which wraps instead of running off in an ellipsis. A head the
  filter leaves empty hides with its rows.
- The agent file's Possessions, on the Wealth tab, show each item's details on a line under its name, as the Gear list
  has them (a weapon's damage, error/threat, attack and shots; armor's DR, Defense and ACP; a vehicle's spec), with its
  qualities, and a chip saying whether Possessions or Lifestyle bought it.
- The agent file's Wealth table shows an origin's or feat's bonus beside the rank bought ("4 +1"), since the row buys
  what the total buys. At Lifestyle 5 or 10 the choice of lower Lifestyles' options folds under the Lifestyle row, its
  words saying what it is ("Or instead: any 2 options from lower Lifestyles") and its caret beside them. It used to be
  a bare "Or instead" over the money buttons, with its caret at the window's far edge.
- An agent's tokens go by its code name, or its name when it has none. Changing either renames the prototype token
  and the agent's tokens on scenes that still went by the old one; a token given a name of its own keeps it.
- The rulebook import also saves the book's pictures of each Dramatic Conflict, its combat diagrams and its kinds of
  weapon. They show in the New Conflict dialog and conflict cards; as diagram buttons on area
  cards, the blast dialog and Game Control; and in a weapon's "From the book" fold and the Gear Picker. The builder
  can take the class picture as a new agent's portrait. A GC who has already imported the book must read it again to
  get them (M183).
- The import saves each picture as the page shows it. The Infiltration and Seduction pictures and the Grunt's portrait
  are stored squashed and mirrored in the book, and came out that way; a GC who imported the book before must read it
  again to get them right. A picture the page only tilts, such as the pistol's, stays upright.
- The agent file's tabs are rebuilt as a ledger: one-line rows with numbers in columns, and a tinted value you press to
  roll. A skill with two key attributes has a pill for each, which opens the roll on that attribute. A stance is a
  switch, uses left are dots, and the warnings fold to one line. The Gear tab is one list filtered to this mission's
  gear, what's owned or all, beside the picks by category, with the load drawn as a bar in three zones. Career and
  Wealth are tables under a band of facts (M176–M182).
- The builder runs its steps in a strip of underline tabs across the top, each marked done, to confirm or still to
  do, with its summary on the left, shows the book's class
  pictures once the book is imported, and its feat tree grows taller instead of scrolling sideways; Drive's focuses
  sit under Ground, Air and Water on the sheets and in the builder (M169–M172).
- The builder's class cards stand two to a row, with bigger pictures and larger words, and hovering a picture in any
  Spycraft window or chat card shows it larger, whole and captioned (module/apps/image-preview.js).
- A hover hint shows only over its title's words: a skill's name, a field's label, a column's head, an entry's name.
  It no longer opens over the rest of the row, the field's box or the empty width of a cell, a line or a panel
  (module/apps/hint-reach.js). A button, chip, pill or tile drawn as its own box still shows its hint anywhere over it.
- The long tail of class abilities and feats (M126):
  - Red Herrings spoils a square: searches and Forensics there are 15 harder, and the Cleaner may activate their
    errors from anywhere.
  - Trade-In hands back a familiar vehicle for one of no higher Caliber, ready in an hour and familiar.
  - "Put Your Backs Into It!" gives a Grunt "Roll beside them" on an adjacent teammate's Power Lifting or Forced March
    card; a higher result stands.
  - Jinx activates an opponent's error for 1 die less, offered as the error is activated.
  - Breakthrough readies the key skill's bonus for the scene's next Int- or Wis-based check; Nimble's Acrobatics check
    opens as a free action.
  - Cold Read, Intercept Communication, True Believer and Cover-Up play themselves: Cold Read's questions can be
    refused for a die, the intercepted message comes on the GC's card, True Believer sways a crowd, and Cover-Up makes
    learning about an event harder.
  - Secret Weapon warns when its gear feats don't share one melee or hurled weapon type, and Spider Supremacy's climb
    gives opponents' surprise checks their morale penalty.
- The builder's Feats step can show the feats as a tree, one feat tree at a time: chains drawn with their links,
  what each feat needs and opens, the path lit on hover, and Select and Selected in a panel beside it. The list or
  the tree is remembered for each player (M164).
- The feat trees open in a window of their own, from an agent sheet's Feats heading, the Catalog Browser's Feats list
  and a feat's "Show in the feat tree": marked for that agent (or plain, with none), its feats dragged onto a sheet or
  added with "Add to {name}" while a feat choice is open, and kept up to date as the agent changes (M165).
- Agents have a home region, chosen in the builder and on the Profile panel: the Level 1 Cultures focus must be it,
  and Communication checks made to the agent read it (M126).
- Hide an item here keeps a scenery stash for later searches to find, and Safe House records the mission's safe house
  (M126).
- Vehicle Familiarity needs hours at a mission vehicle's controls first, counted on the game clock (M126).
- Amnesia and Liaison take one Challenge a mission, and Mistaken Identity waits for the next scene after a failure
  (M126).
- A check longer than 8 hours says how many 8-hour days it takes (M126).
- Agent sheets (Classic and Modern) with attributes, skills, saves, Defense, vitality and wounds, action dice
  and Career Levels; level up from the sheet (M1, M10, Record sheet pass, M55).
- Compendiums of classes, Talents, Specialties and feats, with their abilities and prerequisites as rules
  data (M3, M13, M40, M44).
- A character builder that follows Chapter 1's steps, 14 archetypes that fill it in, and a Premade Agents
  compendium with one Level 1 agent per archetype (M10, M35, M55). A new agent's sheet opens on a choice
  between the builder (Create an Agent) and the blank sheet, to fill in by hand.
- The builder's Origin step shows Talents across the window and Specialties in their own section below, two cards to
  a row. Each section has type chips to filter by, one on at a time, as in the catalog browser. Talents are Physical,
  Mental, Social or Flexible. Specialties are Combat, Vehicles & Travel, Social & Status, Expertise, or Underworld &
  Outsiders. The type is set on each item's sheet, so a GC can file their own entries too.
- The builder's gear step chooses Possessions and the personal vehicle in a gear picker window rather than one long
  table. Tabs down the side cover Weapons, Armor, Electronics, Security, Tradecraft, Resources, Kits, Gadgets and
  Vehicles, with the Possession slots and vehicle left under them. Each tab has a search box, the catalog browser's
  filter chips and "only what still fits". Rows show stats badges, and a clicked row shows its stats and description
  beside the list. The window stays open while gear is chosen, and an item's pressed button puts it back.
- The builder's derived values (vitality, wounds, Defense, saves, attacks, action dice and the rest) sit in the
  rail under the steps instead of a step of their own, so they stay in sight while choices change them. The rail
  groups them under captions: Agent, Health, Combat, Saves, Checks and Standing.
- The 14 archetypes reworked for what the system now has. They waste no point buy or raise, start with a sidearm
  where the concept carries one, want no feat they can't reach, name each class ability's options, and want mission
  gear their picks can take. Archetype builds leave heavy Possessions at home rather than start encumbered, and their
  mission kits skip what the agent already has with them.
- Fixes: Electronic Warrior, Micro-Miniaturized and Trap Master can be taken with Extra Gear's matching option.
  Fight On, Crash Course and Networks give only the feats the book allows (Basic, Melee, Ranged or Unarmed Combat;
  Chase; Gear). A class-granted Advanced Skill Mastery takes the option the class names.
- Feats and class abilities that apply themselves: stances, tricks, combat, style, chance, covert, gear,
  skill, tradecraft, chase and terrain feats, base and expert class abilities (M14–M20, M31, M44).
- Wealth, Lifestyle, Possessions and standing (M41).
- A Networking contact may take the theme of one of the agent's 15 Contacts feats, on its sheet, and then enters play
  as an associate (M67).
- Skill points and picks (M72):
  - Well-Rounded's first 3 ranks of any skill cost 1 point, and Talented's pair gives a rank in one skill for each
    bought in the other.
  - Field of Expertise's and Plausible Deniability's extra points buy only their skill's ranks.
  - I Can Swim's points may wait: the skill check dialog buys a rank in the skill before the roll.
  - Candidate's sheet picks among tied attributes, and Everyday Genius takes a Basic Skill feat for the session.
  - The Pointman's and Schemer's cross-class abilities are picks from p42's list that work as the other class's
    ability, at the lowest level it's gained.
- Rage, fatigue and pushing through (M73):
  - A berserker rage has a button to end it early. However it ends, the berserker is then exhausted for a minute a
    round, or fatigued with Berserker Supremacy.
  - Mental Leap raises the Schemer's picked score for 10 rounds, then exhausts them for twice as long.
  - Guts ignores fatigue's penalties, rolls the Table of Ouch on 1d10, and under revolving door brings a dead agent
    back 2d10 rounds into the next dramatic scene.
  - Hard-Wired's 3 skills, picked on the class sheet, and Tunnel Vision's attacks ignore fatigue, attribute damage and
    stress.
  - The Cleaner stays conscious while dying, and Death Ride's injuries take hold once the vehicle stops.
- Feat picks and choices (M66):
  - A class's Bonus Feat takes feats from its own two trees, as Intense Study does. The sheet warns when a feat
    past the free choices fits none, and the builder lists each class's bonus feats with their trees. Intense
    Study's feats read the career level 2 higher for their prerequisites.
  - Magic Touch reads the base attack bonus 1 higher for Ranged Combat prerequisites. These boosts, and the Mark
    feats', now count in the builder's feat list, for archetypes and for temporary feats too.
  - The Skill Mastery feats and Master's Art need the earlier feat chosen for the same thing: Grand Skill Mastery
    (Hustler) needs Advanced Skill Mastery (Hustler). Grand and Perfect Skill Mastery could never be met before.
  - Glib Explanation and Statesman give their Skill Mastery feats for Hustler and Diplomat, and those feats cover
    Intimidate and Profession too.

### Checks and conflicts
- The Dramatic Conflicts were read against the book again (M216). In every conflict, a Crisis is rolled before the Lead
  ends the round, a threat no longer lifts the opposed check's result cap, and a GC side's natural 20 or 1 counts only
  once a die is spent on it. Chases: gliders, parachutes and balloons hold no Smash; Insane Stunt opens That's
  Impossible! only on foot or in a personal vehicle; Bail Out!'s Long Gone crash takes the side out of the chase; the
  Predator's win leaves the Prey's vehicle trapped for the scene; a mismatched chase goes straight to its single
  check. Hacks read the Trace, Probe and Security software each computer runs, and the quick hack keeps hacking's
  tags. An act of violence no longer softens worse duress, and a Prey cracked before starts 2 lower once, not twice. A
  second string-along grants 4 dice. Breaking Points' and Hold Out's round-length moves belong to their own role. The
  Wanted event's police hunt has no publicity limit; a publicity edit at the limit calls a hunt off at once, and the
  Prey escapes for the scene. Only one money-spent row counts in a manhunt. Favors owed outlast a seduction.
  Revelation's dice come with each fact given away. Therapy and R&R wait while a conflict involving the character runs.
- Starting a Dramatic Conflict asks the GC what each side is using, where that isn't clear (M200): what a chase's side
  travels in (a vehicle and its driver, one with no sheet, or on foot), which computer each side of a hack is at, which
  cover identity an infiltrator goes in under, and which organization they infiltrate. A manhunt's chase asks too. The
  chase's fuel shows only when a vehicle in it burns any, and says it's a minute a round.
- The Dramatic Conflicts window has the board on top, the step's cards on the left and a rail on the right with what to do
  now and its buttons, always in view (M199). While choosing, the GC clicks a side's card there to choose for it. The GC's controls open in the cards' place and scroll. New conflict is in Game Control; the Intel button and the picture are gone from the window. An Advantage's text that opens on what it's about,
  such as a chase Crisis's "Obstacles:", has those words in bold.
- Once the GC has imported the rulebook, a Strategy card reads as the book prints it: its flavor in italics, its Special
  line and each Advantage's whole text. Without an import it has the system's own short text. A hand's cards, in the Dramatic Conflicts window and an agent's Strategies, show the whole card, where they used to show the
  Advantages' names alone. Hovering over a card's modifier shows what it's made of.
- A Strategy card whose requirement can't be checked says what isn't known when you hover over the requirement. Its edge is
  dashed, but the band down its left edge, which shows the side, is solid.
- The skill check dialog is a quick roll (M184): the check, the DC, one modifier and a read-out of the roll (the dice
  and bonus, where the bonus comes from, and the chance against the DC) show at once, and the rest folds under
  Advanced in four named groups. The fold counts what's been changed in it, opens by itself when the game set
  something there, and otherwise opens as each player last left it. A retry or a target's disposition stays in view
  above it, and each field's explanation is a hover hint on its name.
- The Knowledge, save and attack dialogs follow the skill check's (M185). Knowledge shows what it's for, the DC and a
  modifier; a save its DC and a modifier; an attack its action and trick, the distance and cover, and a modifier. Each
  has a read-out of the roll (an attack's against the target's Defense, unless the GC hides it) and folds the rest under
  Advanced. The attack's options, such as aiming, bracing and flanking, open its fold when the map or gear sets one.
  The attack dialog remembers its fold apart from the other three, which share one.
- Shorter, wider windows (M196):
  - A roll dialog's Advanced and What modifies this roll open beside the fields, and the window widens to fit, so Roll
    stays on the screen. On a screen without the room they open under their titles, as before.
  - The GC's Action Dice, Request a Roll, Group Check, Start a Dramatic Conflict and Complex Task windows stand in two
    columns, with the longer explanations in their labels' hover hints. A narrowed window stacks the columns.
- Fewer options in the roll dialogs, and a modifier guide (M187):
  - The Check type select is gone. Each check is active, secret or passive as the book says (an untyped check is
    active), and the dialog says so under the check when the roll will go to the GC alone. A GC who wants a secret or
    passive roll asks for one with Request a Roll.
  - The named modifier fields (discretionary, gear, morale, extra synergy), Doubled action dice, and the attack's
    Threat range + and Error range + are gone. The game already counts their sources: kits, conditions, ranks, feats
    and abilities, a weapon's faults. A GC's request still brings its own discretionary modifier, and one Modifier
    field takes anything else.
  - A box the chosen check doesn't take is hidden and reset: Bribe instead, Gear, the target's disposition, a
    Cross-Check made active, an item's Size, and Hail Mary's 4-die active. Forte is one box.
  - "What modifies this roll", a fold under the Modifier field in the skill check, Knowledge, save and attack dialogs,
    lists each modifier, its size, and whether it's counted for you, typed in, or a box under Advanced. It opens as
    each player last left it.
  - The attack's options are split into "As the map stands" (aim, brace, flanking, melee fire) and "How you attack"
    (hands, thrown, finesse, switching damage, improvised, sneak).
- Skill checks, saves and contests as chat cards with action dice, threats and errors (M2).
- What skill checks do: Medicine and recovery, social checks, morale and crowds, bluffing and cheating,
  lingering results, skill tags, the body, vehicles and deception, and talking across lines (M26, M27, M36–M38,
  M48).
- Complex Tasks, building things, inventions and money (M12, M34, M39).
- Dramatic Conflicts: chases, seductions, interrogations, manhunts and the rest, with their strategies and
  leftovers (M7, M45, M50).
- Conditions, a second pass on them, Subplots in play and the Intel Phase (M46, M47).
- Conflict endings and their locks (M123):
  - An infiltration's winner picks one ending: Stay inside (no rounds until Seek a benefit at Lead 2, or Slip away;
    Requests with the organization's Tools; its new goals, henchmen and Site benefits revealed as they come), steal a
    Site benefit, or an ambush; the organization ejects them (legal action for 4 Reputation or $200,000), strings
    them along (Lead 8, +1 error range and 2 defence dice each time), or sets up a slow ambush with 4 free dice.
  - A manhunt's hunter moves in with a slow ambush or keeps tabs (Lead 1, the next day); a brainwasher has the Prey
    forget an event or perform a compelled act.
  - A spurned seduction keeps the Prey's disposition toward the Predator from rising for the mission. A manhunt
    called off for its publicity bars its Predator from any manhunt this mission.
  - Conspiracy may win over a character already turned: Friendly to the Predator, Unfriendly to the organization,
    and on the Predator's side in chases. A failed Trace gives the GC a Hunt them down button for a manhunt.
  - An infiltration's setup takes its Transfer posting; a Showdown with the mastermind needs the HQ. A Confront's
    agents carry only their Possessions while its fight lasts. A team chase's surprise ending rolls Table 5.1's
    distance for the rest.
  - Profile rolls the profiler's arrival; a manhunt counts its Prey above 3 itself; a performance aircraft may close
    to 200 ft. a Lead point against another aircraft.
  - Each participant makes the Crisis, and only those who fail crash or snap; a side fails only when all of them do.
  - Conflict rounds move the game clock by their length unless a combat runs alongside. Turn off "Dramatic Conflicts
    move the clock" in the settings to keep the clock by hand.
- Hacking and interrogation (M124):
  - A hack may run alongside a combat, each hack round spanning its length in combat rounds.
  - Start a file transfer times an Extract File by the file's Complexity, and the hacker takes −4 while it outlasts
    the round.
  - View File, Use Peripheral, Search System, Alter Records and Authorize/Restrict User now play: pages a round, the
    remote −4, Table 2.33's search time, the Falsify/Forgery check, and a lock-out list on the computer.
  - Inflict posts an act of violence or torture's damage and sets the duress once it's enough. A Prey free to leave
    refuses the acts and every incentive.
  - Interrogation incentives are ticks that stack. Older conflicts keep their one incentive.

### Combat
- A condition that lasts some rounds now ends at the start of the Initiative Count of the character whose action
  brought it, that many rounds on, as p348's "Full-Round Effects" has it: an attacker's trick runs to the attacker's
  count, not the target's or whoever was acting when Apply was clicked, and still ends there when the counts move. A
  held condition made longer counts again from the new one's count (M211).
- Cones (a beehive round's, a directional mine's, a motion sensor's or camera's) are drawn on the map as the squares
  they reach, outlined along the grid as blasts are (p345–347), and catch exactly the squares their damage reads; a cone
  placed before still reads (M211).
- Initiative, attacks, damage, cover, conditions and grapples; rules read from the map: reach, areas, light,
  sight and hearing (M5, M15, M21–M24, M53).
- Explosives, Disarm, drawn weapons, Size and reach, villain checks and drain (M29, M51).
- Conditions at a glance (M155):
  - The token HUD lists only the book's conditions and the two Defense stances, in the book's order; the system's own
    marks stay on the sheet. Shaken I–IV, the smoke densities and the Cheap Shot marks have pictures of their own.
  - Every condition's tooltip says what it does, from the numbers the system plays: its modifiers, what it bars, what
    it brings with it, when it ends and its page. On the sheet's chips, the condition picker, the token HUD and the
    turn panel.
  - A timed condition's chip shows the rounds it has left. In a fight, the sheet and the token HUD have a "For …
    rounds" box: a condition added there lasts that long, or until removed when it's empty.
  - The token HUD's statuses have a search box over them, which takes the focus as they open. Typing shows only the
    ones it names, Enter gives or takes the one left, and Escape clears it. The search stays as the HUD redraws.
  - The sheet says what conditions do to Defense, Initiative, saves and attacks, in a line under the conditions, in
    the Modern sheet's breakdowns and on the Classic record's Misc boxes.
- Round and fight bookends, and the dials (M156):
  - A player's whisper as each round ends tells them their character's own bleeding and dying roll (with the d%),
    then their count's change. A world setting posts a short public line each round naming who's reeling and who
    went down.
  - A fight that ends gives the GC a card: the rounds fought, who went down, any fire, gas or light still on the map,
    and buttons for End scene, Rest (each special character's Rest dialog in turn) and "Reload everyone", which fills
    each weapon from its stockpiles without taking an action.
  - "The fight's dials", on Game Control's Settings page: the round's action budget (enforce, warn or off),
    players' movement limits (enforce, warn or off, and "off-turn moves are free"), whether the GC's own characters
    may act through a condition that allows no actions, flat-footed as a fight starts, and who sees the notes for Aim,
    Brace, Press and the like (everyone, the GC or nobody). Each starts as the system worked before, except the
    action budget, which starts at off.
  - The round's half actions are left to the GC by default (M188): the combat tracker shows no dots, the turn panel no
    pips, and a full-action check with one half action left rolls at once instead of asking to split it over two
    rounds. Turn "The round's action budget" to Warn or Enforce on Game Control's Settings page to bring them back.
  - Fight Defensively after the character has acted, and taking back a Press or Delay after acting, now warn and go
    through, the GC's call. They're still refused with the action budget at Enforce.
  - With "Show Targets' DC in Attack Estimates" off, a player's attack card says hit or miss and whether it beat, met or
    fell short of the Defense, without the number. The GC still sees it.
- Running a crowd (M154):
  - Roll All, Roll NPCs and "Roll for them and start" roll one Initiative check for each kind of character no player
    owns, whatever its side; players' characters roll their own. A combatant's menu rolls its kind again, and the
    surprise round picker has "Every opponent" and "Every agent".
  - With two or more tokens of one character selected, the token HUD's "Attack with all" (or the tracker row's
    "Attack with all of them") makes one Standard Attack or Burst each, at the GC's target or else the nearest
    opponent each can see. One card has a row per attacker, folds their own cards under it, and rolls every hit's
    damage with one button; Apply works on each damage card as usual.
  - Next Turn passes over anyone who can't act (dazed, stunned, unconscious and the like), with a mark on their row,
    and still runs their turn's start and end. A world setting turns it off. A standard NPC that drops is marked
    defeated, and the mark goes if it gets up again.
  - New agents' tokens show vitality and wounds to their owners; NPCs get a health bar (a standard NPC's runs down
    with its scene damage to the point its Damage save is DC 20). Players see an NPC's health as one word (unhurt,
    hurt, badly hurt, down) on its token's tooltip and tracker row; a world setting shows nothing or the bars as well.
    The GC sees tough's pips on the row.
  - A combatant's row shows the readied weapon's shots to its owner.
- Boxes the system can tick (M151):
  - A weapon with safe action no longer offers the chamber explosion on a critical miss.
  - Saves say what they're against, so Still Standing's +8 goes on the takedown save, Uncanny Dodge III's +4 on a
    security device's, Rough Living's on cold, fire and heat, hunger, thirst, held breath underwater, a dive's pressure
    and nature's fury, Firefighter Training's on catching fire and smoke, and Berserker Supremacy's on becoming
    frenzied while raging, all without asking. A save rolled from the sheet still asks.
  - In a fight, Stare Down's free Threaten comes with a drop that round, Unbeatable Stance's +1 against anyone your
    melee weapons have damaged, and Circling Stance's halved dodge when a square beside you is empty on the map.
    Opportunist's half damage goes only on the final attack its button opens, and Snake Strike's sneak attack die on
    the first hit that round with the weapon it drew.
  - Darts' and shuriken's attacks in one half action may go at other opponents you target, asked as Hurricane Kick's
    kicks are.
  - A critical miss that hits someone else lets the GC pick from those in reach of the target, the attacker included,
    when nobody is targeted.
  - Attack cards no longer print the holster's, sheath's, sling's, grip's, bipod's and tripod's notes, a sight's while
    the map's light is read, or a tracer's in a fight; the item sheets still list them.
- Your turn (M153):
  - The Fluid Initiative window is the turn panel. It opens itself as your character's turn starts, with a notice and
    a sound (client settings turn either off); the GC gets one panel that follows the NPCs' turns.
  - It shows what's true now: half actions left, feet moved and what's left of the move and of a Run, the count next
    round, and each condition held with its rounds left and what it bars. Reminders list a Press due, a Ready, an Aim
    and whether it's lost, a Refresh, bleeding, fire, a held breath, a Taunt and a split check to finish.
  - Each weapon has its shots, an attack button and Reload; Crouch, Drop Prone and Stand Up are buttons too. Actions the character can't take now are greyed, with the
    reason on hover. It opens from the sheet's header, the NPC's Combat tab and the token HUD.
  - Shift-click a weapon to attack with the dialog's defaults and no dialog; a targeting readout's row does the same.
    Dragging a weapon or a panel action to the hotbar makes a macro. Keys open the panel (Alt+T), attack with the
    starred weapon (Alt+A) and end the turn (Alt+E); more can be bound.
  - In a fight, the drag ruler colours a move by the action it comes to (bonus step, Standard Move, second move, Run,
    too far) and marks squares beside an opponent who'd stop it.
  - A Press or Delay can be taken back until the character acts again, and a player can remove the modifiers they
    typed in.
  - The stand off question has a "don't ask me this fight" tick, and the GC's NPCs aren't asked unless their panel
    says to.
- The turn panel, quieter and in layers (M186):
  - It opens itself once a fight, on your first turn. After that it keeps up with the turns where it is, without
    coming to the front or springing open when minimized, and if you close it, it stays closed until you open it again.
    A player still gets the notice and sound on each of their turns, even with the panel's own setting off.
  - It shows the count, the half actions and whose turn it is in a strip at the top, then the movement, anything that
    needs attention and the weapons. Move and stance, Prepare and defend, and Initiative fold away,
    each saying in a word what's going on inside (Readied, Prone, Press first…). A fold you open stays open, and a
    Ready or a Press owed opens its fold until it's dealt with. The window opens where you last left it.
  - It's wide and short now (M193): weapons, what you do, and Initiative stand in three columns, so
    the folds start open and nothing needs scrolling to. The movement is in the strip at the top, and conditions and
    reminders run across. A narrowed window puts the columns under one another. Move and stance stands three buttons to
    a row, without icons, and Withdraw is with the stances.
  - Its special attacks have moved to the targeting readout (M197), and Suppressive Fire is in a firearm's attack window.
    The "Slowed by terrain" and "Stand Off" buttons are gone, since both are counted for you. Offer stand offs is under
    Prepare and defend.
- Special attacks on the targeting readout (M197):
  - Target a token and the readout beside it offers Grapple, Disarm, Cover Fire and Coup de Grace where they can reach.
    Each opens the attack window with the action and a weapon picked. Coup de Grace is greyed on an adjacent target who
    isn't helpless, and Disarm on one holding nothing; hover to see why.
  - The GC can right-click a combatant in the tracker for "Slowed by terrain (−2)", where the map doesn't count it.
  - A grapple or a melee disarm reaches a Large opponent next to you, and a Coup de Grace is offered only on an adjacent
    one.
- Applying hits (M152):
  - Players apply their own hits from the damage card, and hits on their own characters from the GC's, through the
    GC's client. A world setting turns this off, or applies a player's hit as the damage is rolled. Areas, cover,
    carried items and "apply to selected" stay the GC's.
  - The GC can undo a hit from its damage report: health, statuses, the count it cost, its unresolved save cards and
    the acid or fire it started go back, the report is struck through and the damage card can be applied again.
    It's refused once a later hit on the same character stands or one of its saves was resolved.
  - Change target turns an attack card on the GC's current target, reading its Defense, cover and range again, or
    binds a damage card to it.
  - The combat window lists what's waiting: hits not applied, failed saves not resolved, contests not rolled or
    resolved, areas not applied and Refresh dice not taken. Each entry shows its card. Players see what waits on
    them. Next Round asks once if something waits.
  - A blast's passed saves with nothing left to do are lines on the area card, and its standard NPCs share one report.
- Actions and conditions against the book (M150):
  - Maneuvers pass the same check attacks do: a stunned or held character can't Trip. Held and pinned characters
    can take only the grapple check and free actions, paralyzed ones only mental actions and no speech, and sleeping
    ones nothing but the Notice check that wakes them. In a stand off, only free actions.
  - Feint, Tire and Trip need an adjacent opponent, a Taunt one within CQB Range, and a Diversion both to see each
    other: on a gridded map a player is refused and the GC warned.
  - Actions' error ranges reach their checks: Diversion, Joint Action, Feint, Tire and Trip +1, a grapple without
    the proficiency +2, and Suppressive Fire's final attacks +1.
  - Bull Rush costs one full action, its move included. Crouch, Drop Prone and Stand Up are half actions on the
    character's own turn. Draw, Holster and Reload are Incidental: one a round is free with a movement action,
    whichever comes first, and one Draw readies two 1-handed weapons. Joining a stand off is a half action from
    within CQB Range.
  - Taunt, Threaten and Trip count as attacks for bleeding, and Feint, Tire, Reload and Draw as movement actions.
  - Bounce is limited to the Dex bonus in surfaces and isn't offered for blast weapons.
  - Someone added to a fight under way is asked about: flat-footed unless they joined on purpose, and their
    Initiative is rolled.
  - Standard NPCs' on-the-spot saves and an automatically failed blast Reflex save cost the count; a blast's save
    against being stunned costs 2, not 5.
  - A made blast Reflex save can move the character out to the next increment. A blast's critical hit goes with the
    attack's own target's damage.
  - Electrical damage harms only items repaired with Electronics. An agent's Triumph ticks the Mission Ledger's
    +10% XP. A weapon may be coated for contact, which any melee or unarmed hit delivers, and a contact dose on a
    target asks about the attack first. A Strafe attacks a target once in each strafed square it stands in.
    Suppressed no longer bars Regroup or Refresh. A Disarm's counter and final attack are buttons on its card.
- A fight's state holds together (M149):
  - Stepping the tracker back a round and on again doesn't play the round's end twice: no second bleed, condition
    costs or count change, and fires and gas don't move on again. The GC is told stepping back doesn't undo it.
  - A check card changed in a later round, or in another fight, files no Initiative cost again.
  - Deleting an attack card gives back the half actions it charged, as it already gave back shots and feat uses.
  - A fight that ends takes flat-footed, reeling and the one-round stances with it.
  - A deleted token lets go of its grapple and leaves its stand offs; a deleted stand off card leaves no one
    vulnerable.
  - Reeling is kept on the combatant, so a reload or a second GC between rounds doesn't lose it; a second GC's Next
    Round goes through the active GC's client. One combatant failing doesn't stop the round's end.
  - Two hits on one character at once both land, and a damage card marks each target applied as its hit is dealt.
  - A critical hit on damage a standard NPC wholly resists makes no Damage save; half of no damage is none.
  - Asking the GC's client times out after 5 minutes rather than hanging, and a Refresh's die is spent only once its
    card is claimed. Players can ask the GC's client to place only the system's own Regions and hazards, on a scene
    where they have a token.
  - A player who attacks, moves in a fight or rolls a contest with no GC logged in is told once a session that the
    fight's bookkeeping waits. Deviation and drunks' staggering skip the walls of a scene the client isn't viewing,
    and say so.
- Players are told when their Initiative Count changes or will change at the round's end. Attack, save and
  check cards and damage reports say what they cost or earn the count, the attack dialog shows an action's
  cost before it's made, and each player gets their own end-of-round result.
- Fixes against the book (M56):
  - A Cheap Shot's hit weakens the target, as the attacker picked, until a Fortitude save or the scene's end, once
    a scene. Its miss leaves the attacker flat-footed.
  - Beating a Threaten gives the opponent +1 on their next attack, +2 on a critical.
  - An Impact between two on foot is lethal damage, and cruise missiles take 2 hardpoints each.
  - Bleak and spirited no longer change the abilities that count starting action dice.
  - Two options that cut a check's time no longer multiply.
- Combat follow-ups (M57):
  - Impale, One-Two, Clothesline, Knock Out and Brush do what their notes said.
  - Sneak attack damage is kept apart, so Armor Supremacy, Dirty Fighting Basics and Vital Points Basics resist it.
  - Wolf Pack Mastery and Equilibrium Supremacy flank as the book says, and Mow Down is a final attack button.
  - A flamethrower burns everyone in its target's square, and a diving hardsuit sets Strength 16 and Dexterity 8.
  - Animals take only the combat actions the book allows them.
- Stances and tricks, second pass (M62):
  - Driving Stance, Palm Strike, Hurricane Kick and This… is my Boom Stick! push their target 5 ft., or deal 1d4
    subdual when the square behind is taken.
  - Sword Basics, Shifting and Circling Stance, Back Flip, Circle, Fend and Driving Stance's follow are card buttons
    that move the attacker.
  - Power, Furious and Forward Stance, Dueling Mastery and Dueling Supremacy move the Initiative Count.
  - Back Flip, Sway, Dueling Basics and Mobile Defense give their dodge bonus for 1 full round.
  - Ready Stance's −2, Prone Stance, Weather the Storm, Hand of God and Thrust Kick apply themselves.
  - A stance ends as the book says: helpless, prone, sprawled, or an attack of the wrong kind. Flat-footed no longer
    ends it.
- Maneuvers, second pass (M64):
  - A critical Feint's +2, and the +1 or +2 an opponent gains by beating a Taunt or Threaten, go on that character's
    next attack on the other, and are used up by it.
  - A won Bull Rush pushes the target back on the map, 1 square more for every 4 points it won by and every Size
    category bigger, and something in the way stops it with unarmed damage. A lost one steps the attacker back.
  - A critical Trip leaves a final attack button at −4 on the card, and a critical loss a Trip back button.
  - Tricks are picked as a maneuver starts: Body Slam, Hip Toss, Double Hurl, Sweep, Torpedo, Fake Out and One
    Warning do what they say.
  - CQB Mastery shrinks the bonus a beaten Threaten gives, and CQB Supremacy's failed Threaten leaves a final
    attack button. The Brawler's Stare Down makes a Threaten free after a knockout.
- Hits, threats and drops (M65):
  - Applying damage notices when a hit drops an opponent. Stone Cold gains +1 with Intimidate for the combat (at
    most +4), and while a Scout is overrunning, the drop's note has a button for Overrun's final attack on another
    opponent.
  - Stone Cold, Martial Arts and a Berserker Mastery rage count as armed for Intimidate. A Coercion demand that
    needs a weapon is refused without one.
  - Gun-Fu's vengeance: after an opponent's hit, the Triggerman's next unarmed or handgun hit on them offers to deal
    the same damage.
  - Autofire Mastery's hit gives teammates +2 with ranged attacks on the target for 1 full round. Brawling
    Supremacy's second unarmed hit on one opponent in a round offers a final attack.
  - The Brawler's Backhand deals subdual for +4 Intimidate against the target. Strut earns a bonus action die after
    a threat.
  - Cheap Shot: Submission Basics doubles its penalty with an unarmed attack, Crippling Strike adds −1 (or −5 ft.)
    against a vulnerable target, and Submission Supremacy lands another this scene with a different penalty.
  - Undermine's won Taunt bars the target's action dice and costs them the Cha modifier with Initiative and skill
    checks. Atemi's threat takes a point of Str, Dex or Wis until the scene ends.
- Weapons in hand (M67):
  - Knife Basics' knives and Steel Rain's hurled weapons count as readied wherever they're carried, so they attack
    without a draw, and drawing one is free. Gun-Fu picks up a firearm for free.
  - Steel Rain lays down Cover Fire and Suppressive Fire with hurled weapons, and Trick Shot Strafes with them at
    1 shot and half damage a hit.
  - Autofire Basics takes Cover Fire as a half action once a round, and the Wheelman's Gunnery fires a full-action
    vehicle weapon in a half action.
  - Battle Hardened takes only −1 while suppressed, Flamethrower Basics ignores the imprecise quality, and
    Marksmanship Basics may Brace for free with each Aim.
  - Whatever's Handy's Defense bonus now applies while the Brawler holds an improvised weapon ready.
- Style moves, third pass (M69):
  - Roll, Leap, Driving Punch, Spear Charge and Shadow Walk are sheet buttons that move first: the player picks the
    square, the token goes there without using the round's movement, and the attack dialog opens with the trick
    chosen. Leap and Shadow Walk pass by opponents; Driving Punch and Spear Charge must end 10 ft. nearer the
    target. Cleave Supremacy offers its 5-ft. move before each cleave attack.
  - Turning Punch counts the target's dodge bonus twice. One Finger is offered only against a flat-footed target,
    and Curb Stomp makes a Coup de Grace on a sprawled one.
  - Closed Stance gives DR 2 against an opponent in the same square, and Sticky Fingers DR 5 against adjacent
    opponents under Total Defense.
  - Whirling Stance keeps lower-level characters from flanking. Coiled Stance gives a second bonus 5-ft. step,
    Forward Stance allows only the bonus step, Guard and Open Stance rule out Runs, and Guard Stance rules out
    Acrobatics/Tumble checks.
  - Open Stance answers a miss with a free Grapple or Trip. Striking Stance posts a final attack button when an
    opponent moves up beside the character.
- Climbing, footing and the outdoors (M70):
  - A Climb card says how far the climber moves. Spider Mastery and Supremacy climb faster, and Mastery catches
    falls along surfaces up to DC 40. Spider Basics denies attackers their bonus against a climber and adds the
    Covert feats to Initiative; Spider Supremacy climbs on through damage, and its kit box takes 5 off the DC.
  - Equilibrium Basics counts falls 20 ft. shorter. Equilibrium Mastery's narrow-surface box makes Balance easier,
    and its Tumbles go the full Speed. Equilibrium Supremacy moves past opponents.
  - Combat Mobility's Standard Move with Total Defense reaches twice the Speed. Dash's running jumps go 25% farther.
    Silent Rush adds 10 ft. of Speed in a Terrain feat's terrain.
  - The Terrain Trainings give their Survival synergies, their +2 insight to navigate, and their overland speed on
    a Forced March's card. Woodcraft raises their insight bonuses, Overland Shortcut eases the terrain, and Aquatic
    Training holds the breath longer. Card Shark gives Streetwise's synergy to Profession.
  - The Tracking table asks the tracker's pace (+2 error range past ½ Speed), which Trail Signs waives up to the full
    Speed.
- Final attacks and special strikes (M74):
  - Darting Weapon's, Follow-Up Shot's, Two-Hit Combo's and Two-Weapon Basics' buttons make their final attack, on the
    character's own count and with their own weapons. Their −2 covers the final attack too and lasts until the count
    comes round again. Two-Weapon Basics attacks with the weapon used less this round, and cuts the 1-handed Hands-On
    penalty to −2.
  - Contempt is once a round, at a standard character. Surge of Speed is once a round, Tempo's extra uses included;
    Tempo gives a teammate a half action from Level 5, and may make the extra action a final attack from Level 9.
  - Hurricane Kick splits its 5 kicks among targeted opponents within reach.
  - Black Palm's hit may spend an action die on its poison, Vitalize's heals a teammate once a scene each, and Shatter
    Weapon answers an adjacent attacker with a Smash at their weapon.
  - Dueling Basics reaches 5 ft. past Reach once a round, and a melee attack further out warns that it's out of reach.
- Sight, hearing and the senses (M75):
  - Who can see or hear whom is read from the map's walls and the sense ranges. Stratagem's count, Ten Against Ten
    Thousand's flanking, Generous's boost and Tempo's teammate reach only teammates who can see or hear the holder.
  - With a 2-to-1 advantage, Containment Supremacy halves the Speed of opponents in the holder's line of sight, and
    Horde Supremacy halves their Initiative rises. Tac-Squad Supremacy flanks only opponents in its line of sight.
  - Night Training halves the light's visual range penalty at dawn, dusk and night, and isn't blinded against a target
    within 10 ft. unless deafened. Wind Rider halves a Notice check's visual range penalty.
  - A smoke cloud now shrinks the visual range increment as fog does; Firefighter Training halves that, and fire's
    stress.
- Drivers, mounts and familiar vehicles (M76):
  - Vehicle Familiarity picks its vehicle or mount for the mission from a button, 1 at a time (2 from Level 12, 3 at
    Level 20). The vehicle gains the bonus to Defense and Damage saves, and the Wheelman to Initiative and Maneuver
    checks with it, without a box to tick. Soup Her Up improves only a familiar vehicle.
  - Rough Riding reads Table 4.76 as if the vehicle the character drives were off-road: the Scout's ground vehicles,
    the Wheelman's mounts too.
  - Mount Up gives a ridden mount the rider's Defense when that's higher. One Hand on the Wheel drops the Hands-On
    penalty on Maneuver checks.
  - Operating a drone leaves no time to Regroup, except with Simulator Jockey.
  - Bail Out! lets a chase's Prey choose Long Gone whatever its ratings, and crashes them as the round ends.
- An ability that shifts an NPC's disposition without a check (Doublespeak, Charm and the Origins that give one) no
  longer needs a target. With no NPC targeted, the player names the character if they like, the ability's dice and
  use are spent, and a chat note gives the GC the shift to apply, with the once-a-mission limit to keep to. This
  covers characters the GC has no actor for.
- Bald-Faced Lie, 1,000 Faces and the abilities that size someone up (Mark, Gunslinger's Eye, Digital Fingerprints,
  Current Dossier, Final Deduction, Global Search) work the same way with nothing targeted:
  - Bald-Faced Lie's note gives the Will save's DC for the GC to call for.
  - 1,000 Faces asks for the persona's name, focus and Interests, and the GC confirms the character is special.
  - A sizing-up note, whispered to the player and the GC, says what the GC tells them. Mark still asks for its 3
    skills, and Digital Fingerprints still rolls its Knowledge check, with the DC set by the GC.
- Dispositions, threats and favors (M77):
  - Mark of Conflict, Strife and Turmoil start an NPC with 2 or more feats of the Mark's tree 2 grades worse toward
    the holder.
  - A Threaten now needs an opponent within CQB Range whom the character's attacks have hurt this fight (5 vitality
    or a wound). Glint of Madness, CQB Mastery with a ranged weapon readied, One Warning and Stare Down's free
    Threaten may reach one the character hasn't hurt.
  - Hostile Negotiator puts the Intimidate bonus on Manipulate and Networking checks against a Neutral or worse
    target. Favor for a Favor bribes an honorable target without the penalty, as many times a mission as the
    starting dice.
  - Silver Tongue's won seduction costs the loser 1 temporary Wisdom, never below 6. Security Detail's bodyguards
    start Supportive toward the Politico and Friendly toward the team.
  - Follow My Lead gives a teammate's Disguise check the Faceman's Cha modifier, and Cleaning Crew gives teammates
    within 30 ft. its Blend synergy.
- Hiding things and finding them (M78):
  - Stash It hides an object of 1 lb. or less that a search finds only when it threatens; Wired for Sound hides it
    that way on someone else.
  - Big Brother's card gives the bugged area's size and the DC to find the bugs, and its feed is a +2 gear box (+4
    at Level 20). Nest puts Tactics in place of Sneak on a Hide check.
  - Master Key counts an encrypted signal's Power Rating lower for the Decipher DC. Armor Basics makes partial armor
    4 harder to spot, and Explosive Basics the saves against its holder's explosives 2 harder.
  - Traceless keeps a tracker without Tracking Basics off the trail once its DC reaches 20; Tracking Basics tells
    whether the quarry was hurt and its conditions; Zeroed's proof of life turns up only on a threat or critical.
- Sure successes and Complex Tasks (M79):
  - All Over the World, 'L337, Stalker, Human Nature, Flawless Search and "Put Your Backs Into It!" succeed at the
    lowest grade: the result counts as the DC. A contest's or a conflict round's loser wins anyway when the winner's
    result is low enough, with no margin. "Put Your Backs Into It!" now covers only Power Lifting and Forced March,
    and only against a DC.
  - Long Con sets a Charisma-based check to the DC + 1 in a Complex Task, or to the other side's result + 1 in a
    conflict round, as often as the Cha modifier each.
  - Behind Closed Doors' success completes 1 more Challenge, and in a Dramatic Conflict wins 1 more Advantage.
  - Persistent's button on a task card rolls an action die before the first Challenge, and that many Challenges may
    be taken as 10 without the time doubling.
  - A Complex Task may name whose actions it examines: Traceless makes an Analysis task 2 Challenges longer, 10 at
    most.
  - Behind the Scenes is a free Request in the Request dialog that succeeds by itself, up to DC 20, 30 or 40.
- Guarding others, Defense and cover (M80):
  - Protect the Package's button names the cargo. Within 15 ft. of the Transporter, its Reflex save, Initiative Count
    and, from Level 9, Defense rise to the Transporter's when lower.
  - Take the Hit offers a Reflex save on an attack card that hits a character beside the Transporter; success swaps
    their places and the hit lands on the Transporter. You Better Think Again cancels an attack on the cargo with a
    Stand Off that costs no action die.
  - Weapon Specialist's proficiencies are picked on the class sheet, and its options apply with those weapons without
    a box. Against those weapons, Foibles gives +1 Defense and DR 1.
  - Fleeting Shadow counts an attacker who was flat-footed earlier in the round.
  - An attack that hits Horde Basics' cover is ignored.
  - Armor Mastery's +1 Defense counts only in the chosen armor types, and it bars a Coup de Grace short of helpless.
  - "Not the Face!" resists Charisma damage under Total Defense or Fighting Defensively.
- One-off weapon rules (M81):
  - The Reutech Striker's spring is wound from its sheet after each reload (1 full action, 2 below Strength 11)
    before it fires.
  - The SPAS-12 and SPAS-15 switch to pump action from their sheet: manual action (−2) and 1 less error range.
  - Manual action costs no Initiative on the first attack since a reload.
  - The Browning M2hB fires Single-Shot only every other round; a Hecate II's suppressor is destroyed by a round that
    isn't subsonic.
  - Thermite's fire drops only by 1 on a 4 on 1d4 each round, and nothing puts it out; rolling doesn't lower white
    phosphorus' fire.
- Recordings, taps and listening gear (M82):
  - Cameras and tape recorders record from their sheet with a Search/Perception check, and Examine Media checks on
    the recording are capped at its result. Media-safe gadgets take 10 off that check's cap.
  - Examining a recording counts its clues, calls for an enhancement after a failure, and unmasks a voice modulator's
    voice at 3 clues.
  - The GC's button on a tap rolls each caller's check to hear it click; a tap detector makes it 5 easier.
  - The fiberscope's box sets a 5-ft. visual range increment.
- Sneak attacks, stances and close-quarters reactions (M83):
  - Bludgeon keeps sneak attack dice on lethal damage converted to subdual. Ranged Sneak Attack reaches as many range
    increments as the Sniper's class level with a 2-handed firearm or a hurled weapon.
  - Snake Strike's free Feint is once per opponent a combat.
  - Tricky answers an adjacent attacker's miss by 5 or more with a free Tire made with Acrobatics (Dex). Open Stance
    draws an attacker within Reach into the holder's square before its free Grapple or Trip.
  - Closed Stance leaves an opponent in the boxer's square no bonus 5-ft. step. Rolling Basics' Stand Up isn't a move.
  - Lifeline is asked as the hit lands, and stops it at 0 vitality or 0 wounds.
  - Master of Camouflage's invisibility goes for a minute after a fast move, an attack or a drawn weapon.
- Fixing, building and taking things apart (M84):
  - Manual Adjustment's "Whack it" button on a failed Mechanics card (Electronics from Level 11, Security from Level
    19) turns it into the lowest success, up to DC class levels + 20, even after an error.
  - Weapon Focus makes Build, Modify and Repair checks on its weapons 10 easier, never under DC 5.
  - Disable and Sabotage cards show their time from the item's Complexity; Breakdown reads a Disable's 10 lower.
  - False Start's card line says where a failed check longer than 1 round may begin again.
- Action dice that come and go (M85):
  - Hot-Blooded's dice go at the fight's end, and one may pass to a teammate as it starts. Adrenaline Junkie's go at
    the scene's end. Dice that are about to go are spent first.
  - Dice of another size than the pool's are held apart and listed on the sheet: Bait and Switch's d4 from an
    opponent's successful Sense Motive or Investigation, Fortune's Fool's trade for the die an opponent spent on an
    error, and Improved Fortune's die of the Pointman's size. A check card boosts with them, or pays for a critical.
  - Fortune Favors the Bold past a d12 gives 2 d6 for each die gained.
- Covers, identities and looking harmless (M86):
  - Flawless Identity's alternate identities are cover identities of Power Rating 6 with a Profession focus and 2
    Interests that count while the agent is in one. Getting into one costs 1 action die, and the GC can't look into it
    meanwhile.
  - Usual Suspects' linked identities work the same way from Level 7. Protect the Package gives a character cargo a
    cover identity matching each of the Transporter's from Level 5.
  - Shadow Cabinet asks, once a session, to lower a teammate's exposure penalty by 1 Reputation or $50,000.
  - Terminally Harmless asks for its Blend/Stealth check as a fight starts. Opponents it fools can't target the
    Illuminatus for the class level's rounds, or until the Illuminatus readies a weapon, attacks or makes an Intimidate
    check.
- Friends on call (M87):
  - Backup calls a friend: a standard NPC of the stage's Tier with a Grade VIII skill and a gear pick, Supportive, who
    turns up 1d6 hours later by the game clock or when the GC brings them in from the card. Old Debts makes it 1d4
    hours, and Helpful.
  - Faculty, Friends on the Force and Pit Crew are refused in a scene whose terrain isn't urban.
  - Security Detail's New detail rolls the Request check (DC 15, +10 for each new one this mission) and brings an
    identical detail 2d6 hours later.
- One action against everyone around you (M88):
  - Quake Strike Trips every adjacent opponent with one roll. Each opponent resists on their own card, and the Brawler
    is sprawled by their own critical failure or any opponent's critical success.
  - Fan Service offers to Feint every adjacent opponent, or Divert every opponent in sight, at once as a full action.
  - Cyclone deals the Raptor's secret weapon damage in a blast around them that spares their side, then leaves them
    flat-footed. Cyclone II deals its maximum damage, with takedown, and the ring around the Raptor takes it in full.
  - Bamboozle's Lecture rolls each targeted listener's Will save against the Profession bonus, and fixates those who
    fail. Talking about the field offers Bluff synergy of half the key skill's ranks.
- Cover that's better than it looks (M89):
  - Personal cover (a hostage, Horde Basics) and scenery cover (walls, a vehicle, Portable Cover) now add up, as the
    book says, in attacks and blast saves.
  - Aquatic Training and Home Turf make cover of ¼ to ¾ a quarter better, asked in the attack and Reflex save dialogs
    where the map can't tell. Home Turf's On home turf button settles its boxes for the scene.
  - Superior Cover's DR lasts 1 full round, starts from the cover the map shows, and ends once no cover is left.
- Holds, chokes and clubbing (M90):
  - A garrote may grapple, though it's 2-handed. With Garrote Basics, whoever it holds is mute, and Tighten the Noose
    after a threat starts their held breath at twice their Con score in rounds until the hold ends.
  - Clobber is a trick of the attack dialog's Grapple action: a won check deals unarmed and then weapon damage with
    takedown (more with Darting and Flashing Weapon), lands the opponent beside, and ends the grapple either way.
  - Trick Shot's hold takes the place of the damage, whose roll is the Athletics DC that breaks it; a round's holds
    add up to one DC.
  - This… is my Boom Stick! asks whether to fire or club an opponent in reach, and clubs as a heavy club.
  - A held breath started again no longer keeps an old failed save's suffocation.
- Back channels (M91):
  - The Sleuth's Sources makes Request checks through informants: a dossier, then skill training, then legal immunity.
    It spends a Reserve pick but no action dice, adds the class level in place of the career level, and ignores the
    Faction's Tools and Sites.
  - Skill training can only be gained in the Intel Phase, except through Sources.
  - Total Control's Raise the Caliber button lets one member of the team raise the mission's Caliber in the Intel
    Phase. That member discards 2 action dice now and at the start of every later session of the mission.
- Gear you call your own (M92):
  - Favored, Signature and Trademark Gear pick one of the agent's Possessions, and the sheet warns when the picks
    don't line up.
  - Favored Gear settles each session's start: an item below the mission's Caliber gives dice for its own checks
    and threats, and one above costs the difference in dice or the item for the mission.
  - Trademark Gear's boosts roll 2 dice a die on its checks and its weapon's damage.
  - Clean and Polished counts on attacks with a Possession by itself, and lapses on one away more than 24 hours
    until the Clean a Possession button spends an hour on it.
  - Mother Hen lets the owner take half the damage to a carried Possession on a Reflex save, against a Smash or a
    damage card's fire and acid.
  - A skill check's dialog has Made with, offering the agent's items that change the check: a favored item's dice,
    Signature and Trademark Gear's bonus, Clean and Polished's dearer error, and an item under test or assembled.
    A favored item set aside for the mission counts as not carried.
- The workbench (M93):
  - The Inventor's Field Test puts requested picks under test in the Intel Phase, for less error range with them all
    mission. Assembly builds a pick from the Inventor's gear tables out of Reserve Common Items, with +2 error range,
    and the gear sheet strips it for parts. Edison halves the time, and Smartgun applies itself with these weapons.
  - Cryptographer's codes reach 2 Challenges past the computer, and only Master Key counts software lower for a Request.
  - Micro-Miniaturized lets a miniature gear pick be 2 Sizes bigger than its Housing, and drops its Recoil penalty
    when it's only 1 bigger. The gadget sheet warns about a pick that doesn't fit.
  - Custom 'Ware loads only in the Intel Phase, and its computer defends hacks with security software of its own
    Power Rating.
  - Permanent Record's Shred takes the Illuminatus's Wisdom modifier more off a cover identity.
- Shoulder to shoulder (M94):
  - Temporary vitality: the Tactician's Blood of Heroes gives it to the Tactician and teammates in touch as a fight
    starts. A hit's vitality damage takes it first, healing doesn't restore it, and the fight's end clears it. The
    sheets show it.
  - Horde Mastery's and Horde Supremacy's benefits reach the holder's teammates while the side outnumbers the
    opposition 2 to 1.
  - The Hacker's Synchronized button backs up a teammate who can see or hear them, at the round's start: +2 threat
    range with skill checks and +5 Initiative Count until the round ends, for the Hacker's whole round.
  - Improved Fortune's dice count toward a teammate's abilities that count starting action dice.
- Patch-ups and pathogens (M95):
  - Bandage adds the healer's career level to First Aid's vitality only with a first aid kit, and halves how much
    Medicine's error range rises in combat.
  - A Genetics or Pharmacology Challenge that errs while making a disease or poison exposes the maker to its mildest
    secondary effect, with no save. Disease Basics and Poison Basics keep their holders safe from their own kind.
  - Disease Basics' Take a disease sample button adds a disease from Table 3.2 as a Possession.
- Partners (M96):
  - Animal Partner's button makes the agent's animal from the samples the feat allows, with 2 trained qualities: a
    special character at their career level − 2, its vitality a grade higher, Helpful, spending their action dice and
    never attacking them. It gains Wolf Pack Mastery or evasion I by Size.
  - Personal Lieutenant's button makes an agent at half the holder's level, gaining a level for every 2 they gain, with
    32 attribute points, 1 action die, and no Wealth, mission gear, core abilities, Interests or Caliber shifts. It's
    one of the team; its sheet warns of anything the feat doesn't allow.
  - Either one's death costs the holder Reputation or Net Worth, and the replacement waits for the next mission.
- Sample NPCs catch up (M97): the sample NPCs' feats, Specialties and Talents match the compendium again, so the
  martial artists' stances and tricks, the climbers' and sneaks' feats, the shooters' and the terrain feats work on
  them as they do on agents.
- The field of expertise (M98):
  - The Virtuoso's Field of Expertise picks the key skill's focus and a related Profession focus on the class sheet.
    Its insight and threat range, and the masteries it gains at Levels 3, 5, 7 and 9, count on checks in that field.
    The sheet warns while the key skill has fewer than 6 ranks or a focus is missing.
  - Meticulous counts with the key skill without asking.
  - Brain Trust's bonus stands in for a team check's, and a directed check in the field lends it to those who watched.
  - Professional Courtesy goes by the key skill's focus.
- Spare keys and long jumps (M99):
  - Table 2.28 has jump rows, and a successful jump's card says how far the vehicle clears; Get Radical! adds half
    again.
  - It's All Relative also halves the ranks and error range a missing focus costs with a vehicle the Stuntman has
    the feel of.
  - The Wheelman's Spare Keys sends for an identical replacement of a lost familiar vehicle, which turns up 1d4 hours
    later, familiar in the lost one's place.
- The nose knows (M100): every character has a scent range of Wis × 1 ft. Night Training raises it to 3 × Wis, Keen
  Senses adds 20 ft. and improved scent makes it Wis × 10. A raised one detects anyone within it by smell alone, as
  though seen or heard, and a hidden character isn't hidden from it. A wall that blocks sound stops it.
- Sizing people up (M101): Mark and Gunslinger's Eye now tell what they read of the targeted character, whispered to
  the player and the GC. Gunslinger's Eye works once a mission on each character, and its target may pay 1 action
  die per detail to keep it hidden. Digital Fingerprints rolls its Knowledge check at DC 10 + the target's Computers
  bonus, and its card names that bonus on a success. Current Dossier lists a special character's mission gear.
- Running straight (M102): a Run must now keep to a straight line across the round's moves, and a player's move that
  would turn one is refused. Combat Mobility lets its holder turn a Run as many times as their Dex modifier (at least
  once), 90° at most. Crossing ice or knee-deep water faster than half the Speed now says it takes two
  Acrobatics/Balance checks, or one with Equilibrium Basics.
- What checks cost (M103): a Remote-tagged check made without talking to its targets directly is −6, from a new box in
  the roll dialog, and −4 with Media Personality. Friends in Low Places now cuts a Canvass Area's money as well as its
  time, $10 at least, and the card gives the cut cost. Simply Irresistible's stale note is gone.
- Class options (M104): Bait and Switch's Level 9 −2 on a baited opponent's checks and attacks, Status Quo's
  Manipulate (Int) check against the witnesses' best Wisdom, Friends on the Force's officers leaving once wounded,
  Nimble's free Acrobatics check and Orders' synergy until the order is carried out.
- Fixes against the book (M105):
  - NPC rules now count their starting action dice and skill ranks, so the Giant Brute rages and the animals' rank
    formulas work.
  - A snitch knows what their villain rank allows, and cheating fate costs a henchman 3 dice and a mastermind 2.
  - The Tactician's Orders give their synergy, and interrogation clues count only toward the † Strategies.
  - Helpless counts any attacker within Reach, and pinned, prone and crouched only adjacent ones.
  - Vehicular Instinct keeps to 1 range increment, and Optimize's big threat halves the time.
  - Burly, Gonzo and Grizzled give their first wound point at Level 1, and Test Subject can't raise an attribute
    past 20.
  - A check whose result cap is below 5 can't be made.
  - Finesse Basics offers finesse in the attack dialog.
  - A critical Bull Rush pushes further and leaves the loser reeling, and the actor follows the target.
  - Conceal Action and Stash Item print their own threat, critical and error lines.
- Action rules that only counted uses now take effect (M106):
  - Bright Idea, Cunning Plan, Shill, Advanced Skill Mastery, Office Gossip and the Political feats.
  - Executive Decision, Improvisation, Serendipity, the four second final attacks, Fight Club and Know It All.
  - Tactical Commander, Showdown's free Stand Off, No Fear II, Quick Change, Fake It and Cheat Death.
  - A packs test now lists every action that still only counts its uses, so none slips through again.
- Bonus dice, free gear and team marks (M107):
  - Master Plan, Fortunate (with the GC's die), Crew Dog and Seize the Moment give their bonus dice. Seize the
    Moment's round counts as the other kind of scene.
  - Plan of Action makes the whole team's errors cost a die more for the scene, and Eagle Eye's roll stretches the
    range of 2-handed firearms and hurled weapons.
  - All According to Plan offers Intelligence in the check dialog, Little Details makes a Smash, Disarm, Feint or
    Tire free once a round, and The Notebook cuts a Complex Task's Challenges from its card.
  - Forage, Tool Shed, Well-Funded, Wildcard Gear and Gadget, Bag Full of Guns and Trap Door hand over their gear or
    cash, and Special Ops shortens a trip.
  - Lead shares a focus or weapon proficiency with a teammate for the session.
- Sure successes and class-ability Strategies (M108):
  - Master Cracker, Master Tracker, That's Impossible! and Insane Stunt succeed at their checks with no roll, up to
    DC class level + 20, from a box in the check dialog. Master Cracker cracks one of the world's codes outright.
  - That's Impossible!, Master Cracker, Bald-Faced Lie, "Before I Kill You…" and "Take Him!" spend a use of their
    ability when they win, and close once none is left. Insane Stunt and The Getaway open That's Impossible!, and
    The Getaway's wins bring 2 or 3 more Advantages.
  - Crusade and Master Thief set an opposed result to 1 more than the other's, in a contest too.
  - Convincing forces a re-roll of an opponent's success, from its card.
  - Defensive Driving puts a Crisis on an opponent, Offensive Driving gets through one, and Baby It holds a critical
    hit off a car until the next scene. One Hand on the Wheel makes a Maneuver check a free action.
- Combat and social class abilities (M109):
  - Dead to Rights puts d4s straight onto a target's wounds from a tactical weapon's damage card. Battle Cry makes
    attackers save or deal subdual damage. First Strike takes the whole round first, rolling twice, and loses the
    next.
  - Diplomatic Solution talks down standard NPCs, and the GC can end a combat once every opponent is placated. Cool
    Customer halves a scene's stress.
  - Bald-Faced Lie asks for its Will save, 1,000 Faces turns a special character into a persona until the mission
    ends, and Final Deduction and Global Search read a target round by round or find where they are.
  - "Abort!" takes back an erring check before its error is activated, Spirit Basics absorbs lethal damage once a
    combat, and Venomous Dialogue stops a Taunted target attacking.
- Grapple tricks and chance feats (M110):
  - Death Grip and Back Breaker open a Coup de Grace on the opponent pinned, Back Breaker's as a free action.
  - Breathtaking Hold suffocates a pinned opponent until the pin ends, Sleeper Hold's Fortitude save climbs each round
    in a row, Bone Grind takes a temporary Str or Dex point, and Joint Lock costs the opponent −4 to escape.
  - Head Butt hits the grappler while its user is pinned.
  - Lucky Break and Peculiar Dodge turn a hit into a miss from its attack card, and Misfortune gives up a threat to
    make the target, or the GC, discard an action die.
- Ask boxes the system can answer (M111):
  - Absolute Certainty remembers who it beat on Resolve this scene, A Sucker Born Every Minute whom Mark targeted this
    mission, and Long Con whom a seduction won over, cutting a Complex Task's Challenges or a conflict's Lead against
    them.
  - Game Hunter reads an animal, Old School a fellow with the same training, Coiled Stance a slower Reflex, Closed
    Stance a shared square, and Garrote Basics a readied garrote.
  - A won Feint gives Side Stance's sneak attack die to the next attack and Snake Strike's to that round, and Intense
    Stance's +2 follows a round without an attack check.
  - A cover identity can be marked in use for Superior Documentation, Unfair Advantage raises every insight bonus with
    a skill check, and Local Hero marks home turf, for its Request bonus and Networking against checks aimed at it.
  - Behind the Scenes and Procure are refused where the map shows no city, and the temporary feat picks, War Chest,
    Security Detail and Total Control only work in the Intel Phase.
- Origins and cross-class picks as named grants (M112):
  - Origins name the weapon proficiencies they grant, held outright and locked in the builder and on the sheet, apart
    from the allowance; one named twice gives a forte.
  - Origins name the focus they grant, or the vehicles it covers: the builder ticks a named one, and the agent warns
    while none held fits.
  - Test Subject picks 2 NPC qualities in the builder or on its sheet, each with rules: fleet's Speed, damage
    reduction and resistance, the improved senses, low-light vision, aquatic, fast healing, burrow, unnerving and the
    check bonuses. Alternate identity, augmented, hulking and natural attack stay notes. The DR and resistance
    don't add to armor's: the better one counts.
  - A cross-class pick of a legacy ability adds its numeral to the same ability from the agent's classes, so an
    Explorer 4 / Pointman 6 with Intruder: Uncanny Dodge I has Uncanny Dodge II.
- Critical misses, injuries and what actions cost (M113):
  - A critical miss is applied from its attack card by the GC: the attacker sprawled, stunned or hurt, the weapon
    dropped, broken or destroyed, a stray hit's damage on whoever the GC targets, an explosive going down at the
    thrower's feet, a chamber explosion's damage and Fortitude save. A jammed, misfired or stuck weapon can't attack
    until its owner clears it from its card, a half or full action.
  - A broken or maimed limb asks which: a leg costs 20 ft. of Speed, an arm leaves one hand.
  - Aim, Disarm, Grapple and Reload take twice as long without the proficiency, and no feat shortens them.
  - 25 or more electrical damage risks a point of Dex for good, 50 or more paralysis for 2d6 rounds.
  - A Diversion that backfires gives the opponent +2 on their next attack on the diverter.
  - A Called Shot needs an Aim or an adjacent target, and Cover Fire a target out of melee (the GC may go on).
  - The Fluid Initiative window has Total Defense, which holds the move to one Standard Move, and Fight Defensively,
    only before anything else that turn.
  - A prone character braces for free, and a brace's +1 counts only in the 90° cone it faces.
  - A Withdraw can't start by staying beside an opponent.
  - Before acid's Reflex save, a target may shed their armor or an item for +1 a half action given up from their next
    count; shed armor's DR doesn't count.
- Bodies on the map (M114):
  - A successful Tumble carries the tumbler past and through enemies for its distance, and a failed one costs the Dex
    bonus to Defense until their next count.
  - A failed Balance check costs the rest of the round; a critical one sprawls and, over a drop, rolls the second
    check whose failure opens the Fall tool. The GC can spend 2 action dice to freeze a balancer, climber or swimmer up
    instead, until an ally steadies them or a Concentration check thaws them. A Swim critical failure starts drowning.
  - A Bull Rush that meets a character knocks them aside on a failed Athletics check and pushes on, and one that meets
    scenery smashes through when it fails its Damage save. Riders and drivers Bull Rush with their Maneuver skill.
  - A square holds 2 Small, 4 Tiny or more of the smaller Sizes, a move can't pass through an enemy's square without a
    Tumble or the Size to, and a small character's death names who takes the leftover damage. A Small character can't
    draw a 2-handed weapon.
  - Rappelling and the kinds of jump are rows to pick in the check dialog. Razor wire and windows roll their save or
    Tumble check, and a closed window is its own surface.
  - A load shortens a throw's range increment, and an overloaded character can't throw. The sheet shows the pushes in
    good and poor conditions and the rubble cleared a minute.
- With Sequencer and a JB2A module, blasts go off on the map where their area goes down, sized to their rings and
  scaled by their dice: explosions, fireballs, flash/bangs and cluster bomblets, a deviated miss bouncing first, and
  scorched earth after the biggest. Cones spray along their area, a charge thrown at a square flies there, and
  Suppressive Fire and a Strafe's empty squares get their rounds. Fire, smoke and gas loop flames or a cloud while
  they last. A player setting turns off screen shake and flashes, as Foundry's photosensitive mode does, and a world
  setting turns off the lingering effects (M157).
- Weapon animations work with Automated Animations 7.1.0, the release for Foundry 14: the system's entries reach its
  menus (they never did before), after JB2A has loaded, so a look the installed JB2A lacks gives way to its fallback.
- With Sequencer and a JB2A module, a gun's muzzle flashes toward its target, unless a suppressor is fitted, and each
  target it hit takes a small strike. Long guns and heavy weapons kick back, melee attackers lunge and a target hit
  shakes, the token's picture only and by a tenth of a square. Activating a critical hit marks its target and
  activating an error marks the attacker; a world setting, "Mark Critical Hits and Errors", turns the marks off
  (M158).
- Weapon attacks animate without Automated Animations too, with only Sequencer and a JB2A: a projectile per round to
  each target, past one it missed, a swing turned toward a target in reach (a knife thrown past it), a stun gun's
  static on its target, from the same look per kind of weapon as A-A's entries. A weapon's sheet has "Animates as", to
  pick another kind's look for that weapon in either setup (M163).
- The round loaded changes the look: a tracer's bright track, flechette's spread, an incendiary's fire or an
  armor-piercing round's sparks where it hits, a non-lethal round's blue strike, a blank's flash and nothing else, and
  an illumination round's light hanging over the target (M159).
- Game Control's Settings page has a "Weapon effects" group, with a button that puts back the system's Automated
  Animations entries as shipped, after asking. The welcome card says weapon animations work with Sequencer and a JB2A,
  and what Automated Animations adds. A wiki page, "Weapon animations", says what plays, with which modules, and how
  to change or turn off each piece (M161).
- With Sequencer and a JB2A, more plays on the map: a patient glows as they heal, a stunned token sees stars and a
  burning one is in flames while it lasts, a gadget's laser fires a beam and its electricity an arc, a vehicle bursts
  when it's hit and blows up when it's destroyed, leaving its wreck smoking, a timed charge's square blinks for the GC
  and whoever set it while it counts down, and the ground cracks under a fall or a Smash that breaks scenery. A world
  setting, "Animate Conditions on Tokens", turns off the stars and flames (M162).

### Checks and conflicts (November 2026 audit)
- Skill-check side rules (M58): footing while balancing, climbing or swimming; surprise bonuses on surprise checks;
  Profession standing in for a pose; stashed items a later search can find; catching yourself in a fall; a directed
  check's lasting synergy; Appraise's estimate; the parabolic microphone and the sweepers; Wisdom 0 and boosts
  wearing off.
- Class options and feats as data (M59): Skill Mastery, Uncanny Dodge III–V, Big Stick, Spy vs. Spy, Executive
  Decision, Procure, Driven, Low-Light Vision, Keen Senses, Complex Substitution, Intelligence Analysis, Absolute
  Certainty, The Look, Revolver Basics, Terrain Training and Bandage apply themselves.
- Conflict endings and quick versions (M60): a won chase's surprise round and free Impact, or the Prey's parting
  Crisis; leaping aboard after an Impact; Stress held until a conflict ends; the quick hack, manhunt and
  interrogation, and a mismatched chase's one opposed check; restoring altered memories; the vehicle defense
  system's obstacle; and animals on 4 legs carrying more.
- The Intel Phase and the people you know (M61): class abilities that give a temporary feat for the mission pick it
  from a button, and it's gone when the mission ends; Armor Use hands out its free armor; Faculty, Friends on the
  Force, Pit Crew and Security Detail call in their helpers; Professional Recognition, Hacker Culture and
  Professional Courtesy make NPCs in the agent's field start friendlier; Networks and Schmooze add their contacts;
  and The Game is Afoot, The Truth Will Set You Free and Subvert make both sides of a conflict change Strategy.
- Ambushes, manhunts and quicker checks (M63):
  - Ambush Mastery and Supremacy rush an ambush for more error range, and Supremacy's threats cost a die less.
    Ambush Basics offers the Cross-Check, a helper's too. A Terrain Training's terrain lowers the targets' DC by 2.
  - Defensive and Offensive Driving halve their side's Strategy penalties; Jackrabbit Start and Relentless Pursuit
    offer the Lead Advantage on every Strategy; Always Get Your Man and Escape and Evasion Training raise the
    manhunt synergy maximum; Breaking Points and Hold Out pace an interrogation's or brainwashing's round; Ice Man
    raises the Prey system's Power Rating. Gorgeous, The Look and Simply Irresistible penalize the Prey's Blend.
  - Time cuts round down to the round and keep their minimums, and only the deepest cut counts. Simply
    Irresistible, Mark of a Professional, Short Con, Bookworm, Friends in Low Places, Booby Trap, 10-Second
    Solution, By Any Means and the Pointman's Assistance cut check times themselves.
- Luck, die costs and taking 10 (M68):
  - Grand Skill Mastery and Home Turf make threats a die cheaper; Practice Makes Perfect and Clean and Polished make
    errors a die dearer, Clean and Polished on attacks too. Safe Attack's misses cost 2 more dice to hit someone else.
  - Black Cat curses the targeted opponents: 2 more error range on every check until the scene ends, and with Tough
    Luck a die more for each threat. Nobody bears 2 Black Cats at once.
  - All or Nothing's error may fail even a success. Well-Rounded's boosts raise the result cap by 10, to 60.
  - Office Gossip takes 10 on Request checks, Well-Funded on a Bribe. Photographic Memory's Knowledge checks are
    active and may be taken as 10 or 20, as Card Shark's about gambling are active. Evasion takes 10 on Reflex saves,
    and One in a Million makes a Fortitude save a natural 20.
  - Perfect Skill Mastery and the Virtuoso's Meticulous re-roll a check from its card.
- A conflict's state (M157):
  - A player's client can no longer mint a side's reserve dice, skip a Crisis, Trace or Probe check it has rolled or
    failed, change a Strategy the opponent has called aloud, or name a feat move, its uses or its penalty: the GC's
    client reads the move from the character's own rules and spends its use there. Photo Finish is once a round.
  - The first check card a side's player rolls each round is the one that counts, for everyone; the window says
    "delete the card to roll again". Boosting a card while the winner's Advantages wait resolves the round again;
    once they're chosen, the card says the round is settled and takes no more boosts.
  - End, Start Chase, a flat roll and a core command each run once on a double-click. A manhunt waits while its Chase
    runs, and goes on if nobody wins the chase. A conflict that String along, Keep tabs or Stay inside reopens no
    longer ends twice in the record.
  - A deleted combat lets its chase or hack go on by its own rounds; stepping the combat's round back no longer moves
    the conflict on. A group whose one pair has revealed can reveal the rest. A quick version has Cancel. New Mission
    offers to end the conflicts still running, with no winner.
  - The GC's dialogs for an ambush, an ejection, a fight's fighters and a waiting change no longer hold up the other
    conflicts' actions, and two Intel writes at once no longer leave a hole.
  - The Lead stays from 0 to 10, whatever moves it. Fade never lowers a cover above 7, and a new cover takes the
    extra picks. A seduction's grade set outright isn't undone at the next mission. A Room Advantage with no grade
    chosen is refused, a Pause no longer uses up a Splinter's round, and a prompt rolled blind doesn't show players
    its result.
- Chases against the book (M158):
  - A vehicle shot at from another vehicle sets its Acceleration and Turning against that vehicle's, not the
    shooter's Str and Dex. Every vehicle in a chase counts as moving at the chase's speed: its driver's Dex is in its
    Defense, and a vehicle destroyed in a chase crashes.
  - A side may hold several vehicles, the first its leader. Each burns fuel, each driver has the 1 half action a round
    and makes their own Crisis check, and a failed one crashes only their vehicle. The chase's speed and its distance
    a Lead point count every vehicle in it.
  - A vehicle or runner that crashes is out of the chase, with those aboard; a side with no one left loses. A vehicle
    that can't move, or a runner dead, unconscious or held, makes the GC's client ask "out of the chase?".
  - A side's Ratings follow its vehicle and computer: a boost, a Controls or Engine hit, Soup Her Up or a Virus show
    at once. A Rating the GC typed in the drawer stays, marked, with a button back to the document's.
  - The fastest vehicle's bonus goes to its own pilot, on Maneuver checks only: no longer on a Twist's Bluff check,
    and now on the mismatched chase's single check, the Prey's parting Crisis and a vehicle defense system's obstacle.
  - A Crisis taken in the round the Lead ends a chase is rolled before the chase ends. A chase of ships against ships
    has 2-minute rounds without the GC ticking it. An attack between two groups of a chain that aren't one pair
    reaches across both pairs' distances.
- The other conflicts against the book (M159):
  - Seize Control can start a program from the winner's own computer or one the target's owner holds idle, and can
    take one of the target's devices until the next round's reveal; the window lists what's seized.
  - A hacker who wins a system holds it: its owner's core commands are refused, naming who holds it, until a hack
    back succeeds. The Core Command Advantage may authorize a user, never lock one out.
  - Internal Access offers "At one of the system's terminals", at the system's Power Rating less 2.
  - Search System asks how broad the search is and scales its time by Table 2.33.
  - Uploads, purges and file copies outside a hack wait on the game clock; the computer's sheet lists them, and the
    GC can finish them at once. Extract File can be run from the core commands.
  - Charm, Disappoint and a seduction's end give an agent or villain a personal shift for the scene, in place of a
    disposition.
  - The quick interrogation's DC counts the Prey's Table 6.11 modifiers. A Prey who wins a manhunt can't be found
    again that scene.
  - An interrogation's money offer is typed as cash against the Prey's bribe minimum, and paid from the
    interrogator's cash at the reveal.
  - A dossier raises its holder's cap on any of their Conflict checks, a skill a Strategy or Twist switched to
    included.
- The round at the table (M160):
  - A player is told when a conflict needs their pick, roll or Advantages: a notice, the window brought forward and a
    sound they can turn off. Tabs, and a chain's pairs, are marked while they wait on you.
  - Outside a combat, a round reveals a few seconds after both sides have picked, and resolves once every roll is in,
    unless the GC presses Stop (a world setting; on by default). The buttons stay.
  - The Advantage picker keeps its counts through a redraw, shows the Room's grade, Impact's target and the like only
    once their Advantage is chosen, and asks before applying fewer than earned.
  - A helper can sit a round out, and Resolve offers to go on without helpers still to roll.
  - Changes waiting to be applied show at the round's end with Apply all, and Next round and End ask while any wait.
  - Each Strategy card shows its whole modifier this round, with its parts on hover. Hands can hide blocked cards and
    filter by Advantage, and a face-down card says who picked. The GC's NPC hands mark the best modifier, with Random
    and Best modifier buttons.
  - The winner's player asks for an ending move, which the GC confirms or declines; either may pass. An ended conflict
    is marked "Unsettled" until then.
  - A round posts one card: the reveal's, updated with the result, the Advantages and the checks. Every conflict card
    has "Open the conflict".
- Starting and keeping conflicts (M161):
  - The new-conflict dialog puts the GC's controlled tokens on the Predator's side and their targets on the Prey's,
    lists every agent, NPC, vehicle and organization in the world, and has a search box.
  - The dialog asks for the type's own setup (a chase's Maneuvering Room, a manhunt's radius and publicity, and so
    on). The starting Lead follows the setup until round 1 is revealed or the GC sets it, and the "begins" card waits
    for that reveal.
  - A "Settle it the quick way" tick for a hack, interrogation, manhunt or mismatched chase, and "Same as the last"
    to fill in the labels and setup of the last conflict of the type.
  - "Start a chase" on the combat tracker's menu and the vehicle sheet starts a chase alongside the fight, its sides
    filled in. The combat tracker shows each conflict running alongside the fight, with its Lead, step and an Open
    button.
  - Ended conflicts leave the tabs for an "Ended" list with Clear all, and New Mission clears them. Deleting a chain or
    a hunt's pair deletes the whole group.
  - A slow conflict shows when its next round is due on the game clock, and Next round asks before moving the clock a
    day or more. The GC can keep a note on the board.
  - A manhunt can start quietly: the Prey's players don't see it and its cards go to the GC alone until the GC tells
    the Prey.
- The record, undo and teaching (M162):
  - Each conflict keeps its rounds: the Strategies, results, winner, margin, Advantages and the Lead from and to. A
    strip of rounds under the board opens any of them, and the GC's hand moves of the Lead are logged there too. The
    Lead bar has an arrow from where the Lead was before its last move to where it is now, and the Lead's box slides
    there as it moves (not for a browser asking for reduced motion, nor in Foundry's photosensitive mode).
  - "Undo last step" takes back the GC's last reveal, resolve, Advantages or next round, one step deep and never across
    an ending, and lists what it can't take back (stress rolled, dice given, damage cards, Intel effects, time passed).
  - The ending card tells the story: the Lead's path, each round, and the Advantages that turned it.
  - A "?" opens the guide's Dramatic Conflicts page; the Advantage picker says a repeated Advantage grows; the board's
    Room, Smash, publicity and silhouettes lines explain themselves on hover.
  - "Strategies" on an agent's sheet shows the hand they'd hold for a conflict type and role, with what their vehicle,
    computer and covers allow.
  - Enter takes the step's main action, and the face-off stacks its two sides in a narrow window.

### Gear
- Each row of the agent file's Gear list shows whether the item is carried, worn or left behind, in play as well as edit
  mode. A tap steps it along: carried, then worn if it can be worn, then left behind, then carried again. New gear
  starts carried. Armor, and the helmet, shield or gas mask it comes with, starts worn unless the agent already wears
  something in that slot.
- Carried, worn and in hand agree wherever they're changed. Gear put on is carried, and gear left behind is taken off and
  a drawn weapon stowed, from the Classic sheet's ticks and the item's own window as from the agent file's button. Armor
  kept from one mission to the next (Long-Term Gear), or whose details are left for later, isn't worn until it's put on.
- The Gear list's ⋮ menu is gone. Edit mode's dropdown for where an item came from is now drawn as a dropdown, sized
  to its choice, and a long name wraps instead of being cut short.
- Gear, weapons, armor, vehicles, gadget mechanisms, upgrades and ammunition compendiums, with their rules
  as data (M4, M28, M42).
- Gear in the field: readying weapons, night vision and thermal optics, armor under clothes, field medicine,
  grapple and flare guns (M49).
- Fit and the loadout: what goes on what, scaled melee weapons, items that come with an item, weight (M52).
- Vehicles outside chases, fuel on the game clock, drone links, gadgets such as Burrow and Incorporeal,
  electronics, security devices and the environment (M30, M33, M43, M53).
- Requested gear and Possessions (M71):
  - Requested gear arrives with what the feats add: Guided Weapon Basics, Rock and Roll! and Style Over Caliber
    double a weapon's reloads, or its ammunition's; Grenade Basics brings 1 more grenade, Bug Basics twice the bugs,
    Poison Basics 1 more dose, and Superior Documentation 1 more Power Rating on a cover identity. A card says so.
  - Bug Basics, Poison Basics and Superior Documentation give a Possession of their kind, which the Gear tab lists.
    Bug Basics doubles the range of the character's bugs.
  - Procure's Reserve picks arrive in half the time. Personal Stash adds the Gear feats to a Gear check at home, and
    once a session spends no Common Item.
  - Improvised Weapon Basics adds 3 to the search for an improvised weapon; Improvised Weapon Mastery picks its type,
    finds it next to the character, and searches once a combat without an action die.
  - A Repair check's critical failure can't destroy a Signature Gear item.
- Gear picks and the loadout (M120):
  - What only Reputation or Net Worth buys (a battleship, weather control, a keyhole satellite) is no longer offered
    as a Caliber V pick. Spend Reputation or Spend Net Worth ends its list with these items, each at the cost its
    table gives; the card adds the item bought, and the GC's denial refunds it. A sheet warns when one came from a
    pick, a Request or Possessions, and no origin's or class ability's free pick brings one.
  - A Gadget pick of Caliber IV or higher may become three Caliber I Mechanisms, a new way a pick is made on the
    item's sheet. Armor traded down comes with 2 upgrades at every Caliber.
  - New warnings: trauma plates in an armor that doesn't take them, any upgrade on a mount or animal-drawn vehicle,
    and one upgrade installed twice in the same item (a vehicle upgrade's factory and kit versions count as one).
  - Gear already on a character takes both new marks from its compendium entry the next time the GC opens the world:
    the 11 armors that accept trauma plates, and the items only Reputation or Net Worth buys.
  - A tractor-trailer's sleeper cab and trailers are choices on the owned vehicle's sheet, each for 1 of its upgrades,
    and its statistics follow them. The trailers and the old "Tractor-trailer (1 trailer)" entries are no longer picks
    of their own.
  - Lifestyle 5 and 10: the Wealth panel picks the two or three homes kept from lower Lifestyles, in edit mode. The
    vehicles they give instead are one of each Caliber on offer (II and I; IV, III and II), where two or three of the
    best Caliber were allowed before.
  - Five sample Common Items in the gear compendium, with rules: binoculars (a box on Vision checks that drops the
    2nd and 4th range increments' penalties), fatigues (+1 in their terrain), a flashlight, a basic radio and a torch
    that burns for 30 minutes.
  - The security drone recharges by itself after 8 hours switched off.
  - Detention has a Detain… button that checks the target's Lifestyle and counts the days; a Lodging's sheet takes a
    cover identity for the booking.
- Vehicles (M121):
  - A vehicle on the map seats its Occupancy's crew and passengers and no more: past that, getting in is refused
    unless the GC allows it. A crowd or a skeleton crew takes a seat a head; a drone's operator takes none. The sheet
    counts the seats taken.
  - Gear dropped on a vehicle's sheet is stowed as cargo, where only upgrades and Mechanisms could be dropped before.
    The new Cargo box lists it with its weight against what the vehicle holds: its Cargo column, 100 lbs. on each
    empty passenger seat and 200 lbs. where a seat was taken out. Nothing the vehicle's own Size or bigger fits. In
    edit mode, passenger seats may be taken out, or fitted into the cargo space for 200 lbs. of it each.
  - A critical hit's cargo result makes a random piece of stowed cargo roll its Damage save, and a weapon/gear result
    a random upgrade or Mechanism fitted to the vehicle; failing breaks it. A reroll gives the saves back.
  - An occupant result picks its victims at random, each with their own damage card. With a blast it reaches 1 more
    of those aboard for each 5 ft. of blast increment, up to half of them. A blast weapon's critical hit on a vehicle
    now counts: it doubles the failed saves and rolls the vehicle's damage, which it never did before.
  - A vehicle loses hot to its first critical hit and luxury to its second, and an ornamented weapon its quality to
    a critical hit aimed at it. The vehicle sheet's Repair, or a Mechanics/Repair check on the weapon, gives it back.
    An ornamented weapon's sheet shows its critical hits, which may be typed in.
  - Sensor sweep, a button on a vehicle with sensors: pick the sensor and the vehicle to look for, and whoever works
    it rolls Electronics (Int) against the target's signature, with Search's synergy. Past 5 range increments of 10
    miles the signal is degraded and must be picked up first; jamming on the way weakens or blinds it. A player picks
    among the vehicles they can see; for anything else, type the signature DC the GC gives.
  - On a long trip an uncomfortable vehicle deals each of those aboard 1 subdual damage for every hour after the
    first, and a comfortable one lets them recover vitality as if resting. Both follow the game clock while the
    vehicle moves and its fuel lasts, and stopping starts the count again. A rider whose own Rest moves the clock
    heals by the rest alone, not twice.
  - A wind-powered vehicle takes the wind's speed and its heading on its sheet: it goes at the wind's speed with the
    wind, a quarter of it against and one and a half times across, never past its top MPH, with an Acceleration
    Rating of the wind's speed over 15.
  - In a chase, whoever drives or pilots fires a vehicle weapon that takes a full action by multi-tasking: −5 (less
    with Resolve), 3 more error range, and 1 more die to activate a threat, on the attack and on their Maneuver checks
    that round. An ability that makes the shot a half action, such as Gunnery, needs none.
- Gadget Mechanisms (M122):
  - Flight gives a 60-ft. flying Speed while it's on. The flier's dodge bonus is halved, Aim and Brace are refused,
    and their Acceleration and Turning are 4. A move turning past 45° warns that it needs a Tumble check, which Turn
    sharply rolls at DC 25, and one past 90° that it isn't allowed.
  - A Hologram's Project tells the GC the DC to see through it: 5 × its Power Rating, less 1 Power Rating an image
    after the first.
  - X-ray vision sees through walls whose Damage saves add up to 8 × its Power Rating or less. A wall's sheet takes
    its Damage save; a blank one counts as drywall, +10.
  - Weather control makes any Nature's Fury effect its Power Rating's dice pay for, and the flash flood, blizzard or
    dust storm (constrained) or anything (apocalyptic), without spending the GC's dice.
  - A Chemical transfer loads a dose from a Poison pick (3 full actions) and puts it on the target, or a surface.
  - Upgraded gives the miniature gear pick in its Housing 3 upgrades. Ahead of its Time lets that pick come from 10
    years a Caliber after a historical season's year at its own Caliber.
  - A Proteus modification's second Housing is chosen on its sheet: its Complexity rises 15/+2, its failed saves
    are the gadget's, and Transform switches the form.
  - Voice control works a Housing that isn't carried, as Remote control does.

### For the GC
- The GC can award or change an absent player's agent's dice: Game Control's Action dice page marks such an agent
  "away", and Start session still refills only the agents in play.
- Game Control has a Campaign page where the GC sets up the campaign, each field saved as it's changed: the agents'
  Organization (a ready-made name picked from its list, or their own typed), the campaign's name, the starting level and
  the initiative rules, then the season's campaign qualities (each with its rule in its tooltip), the XP they make,
  and a button that chooses them. New agents take the two names (M175). The Toolkit opens there the first time a GC
  loads a new world, and Campaign setup in Foundry's settings opens it too (M201: it was a window of its own).
- The Campaign Qualities window is redrawn, in two tabs under a Selected row with a chip for each quality ticked (press
  one to untick it) and Clear. The Qualities tab shows each quality as a card in several columns, with an icon of its
  own (from game-icons.net, CC BY 3.0; a fast or slow quality wears a rabbit or a snail in its corner), its tick, name
  and XP on one line, its GC dice or Seasons only in faded italics after the name, and its description with its page,
  which opens a kept rulebook there. Where the GC has read in their rulebook, the description is the book's own (the
  importer reads p408–410 too); otherwise it's ours. Tick a card anywhere; a ticked one is outlined and its icon turns
  the selected colour. The By genre tab shows each genre's suggestions as chips, each with its description on hover:
  press one to select it or take it off, or Add all for the genre's list. A conflict between two qualities shows as
  soon as both are ticked. The season's XP (kept up as you tick) and Save sit in a bar at the foot.
- The historical quality's year is set on Game Control's Campaign page, under the season's qualities, while
  Historical is one of them, with what money is worth that year. It was in the Campaign Qualities window.
- The book's text from the GC's import is shown whole. The By genre tab shows each genre's whole opening, every
  paragraph before its list of qualities, where it showed only the first. A quality's description reads on past a table
  set inside it. An item's or class's text is no longer cut at 6,000 characters or after two pages, and leaves out the
  sidebars printed among it and a feat tree's labels; a feat whose tree's title falls mid-sentence reads on past it, and
  Battering Blows, set in a page's columns out of order, reads on over the page. A class ability's text carries on past
  a sidebar onto the next page. An item found under its category's heading (the vehicle weapons' missile and rocket
  launchers, p313–317) shows the category's whole section, where it showed its opening words. An NPC quality's hint, on
  both NPC sheets, is the book's own description (p448–453), its paragraphs kept, where it was our summary, and so is a
  weapon's or vehicle's quality's hint, on every sheet with quality tags (p294–297, p303–304).
- The book's tables come with the text that names them, as tables: a class's level table after its text, Table 7.4
  under Historical in the Campaign Qualities window, Tables 7.12 and 7.13 under Natural Attack and Skilled on the NPC
  sheets, and any table an item's, feat's or ability's text names ("see Table 4.68"), with its rows, columns and notes.
  A table printed over several pages (the pick tables) isn't shown; a hover hint leaves its table out. A Strategy card
  shows what it prints under an Advantage the Strategy doesn't offer (Fluster's), set apart after its Advantages.
  A GC who has already imported the book must read it again.
- The sidebar's Create Actor opens the system's own list: an agent through the builder, a blank or premade agent, an
  NPC, a vehicle, an Organization or Game Control (M174).
- The Settings page has a search box, and offers every setting Foundry's own window shows, map reading and
  animations included; the test macros are always given, with no setting (M167, M168).
- The Settings page's groups are in sections under their own headings, in two columns from Game Control's first width:
  the game's campaign, missions, optional rules and Dramatic Conflicts; the fight's turns, movement, the GC's characters and what players see and do; the map's walls,
  moving, senses and morale; and this browser's sheets, map, sound and motion. Off-turn moves are free sits indented
  under the movement dial, Modern Sheet Look under Agent Sheet and the animation reset under Animate Weapons On, each
  dimmed while the setting above leaves it idle. The map's settings lose their repeated "Map reading:".
- A sheet's dialogs and pickers stay in front of the sheet when it's clicked (M173).
- GC events and the mission (M125):
  - An event card's Bring them in makes the event's NPCs from their samples at its Tier, in an Events folder, with
    tokens beside its target. The GC picks a sample where the book names none.
  - A Wanted event keeps its hunt for the mission: Start the manhunt, They escaped (the next wave a Tier higher) and
    Taken into custody, charged at New Mission.
  - Under Review, Undesired Attention, Thief, Surprise Chase and Surprise Combat spot more of their triggers: ignored
    objectives, gear left behind, a blast of 20 or more, a prize held, an opponent who got away.
  - Questioning an NPC can end in "they know nothing", for the GC's 1 or 2 dice (never a mastermind).
  - A Rival Approach card asks every agent's player; one refusal withdraws the offer. A bribe to fail an objective
    gives each a contact who answers one summons without a check; one to join pays Reputation or Net Worth.
  - The Mission Ledger holds the worksheet's plot, motivation, scene list and events in reserve, each with Bring now.
    A scene ticked Dramatic starts dramatic, free, when play reaches it.
  - A crucial skill check objective has Post task, at Table 7.6's DC and Challenges for its grade.
  - A Net Worth scale setting (1/100 or 1/1,000) shrinks every Net Worth amount the system works out, and new agents'
    starting Net Worth.
  - Big budget and shoe string move NPCs' gear a Caliber too; the NPC sheet says what it carries.
  - A failed critical objective withholds every agent's Caliber reward, and the Award card says why.
- NPCs count their ammunition (M125): 1 stockpile per weapon for a standard NPC, 3 for a special one, plus any bought
  with XP. Their sheets show the shots with a Reload button, and End Mission refills them. It's on by default; turn
  off "NPCs count their ammunition" in the system's settings to let NPCs fire freely.
- NPCs, organizations and sample agencies (M6, M9, M43). Organization, NPC and vehicle sheets read as
  text until the edit switch in their title bar, like the agent sheet's, shows their fields; what
  changes in play, such as damage and who's aboard, stays live.
- Organization, NPC and vehicle sheets in Classic and Modern; Classic is the default, and Modern is
  picked in Configure Sheet.
  - The Classic organization sheet is the book's Organization Record Worksheet (p496), with each
    Rating in its box's banner. Organizations gain a concept line and a note on each Image facet.
  - The Classic NPC sheet is the NPC/Animal Record Sheet (p495): statistics, skills that roll,
    Wealth, qualities and gear with attack buttons on its Record, then the Combat, Stat block,
    Disposition and Notes tabs. NPCs gain a motivation and an appearance line.
  - The Classic vehicle sheet takes the record sheet's Vehicle box (p502), with the crew, damage and
    upgrades boxed under it.
- The vehicle sheet's MPH field shows the vehicle table's MPH rather than the speed it's going, so
  saving the sheet no longer overwrites it.
- Game Control: campaign qualities, the mission ledger, mission tools, disposition, GC action dice and
  dramatic scenes, and an optional importer that reads your own copy of the rulebook (M8, M25, M32).
- Game Control has an Action dice page that lists every place action dice are kept and what each holds now.
  It shows the GC's pool and each agent's pool, the agent's dice that go at a fight's or scene's end, bonus dice of
  other sizes, goal dice held by agents and NPCs, and dice a conflict's side holds. Each row also has the dice spent
  this session and awarded this serial, and the page gives totals for the GC and for the agents.
- The Action Dice window is part of Game Control now (M202). The Action dice page has its dice controls over the table:
  the GC's pool with − and +, a die of the chosen size to spend and roll, Hint and Start session, and on each agent's row
  − and + on the pool, what a session starts them with, and buttons to award a die or, under black and white, give one
  for an exemplary act. A new Mission page has the rest: the Caliber, New and End mission, the ledger, the Intel Phase
  button and the qualities in play, beside the Dramatic scene tick and the scene tools. The Intel Phase has no tick of its
  own there: its window, which the button opens, starts and ends it. The dice in the Token tools open Game Control on its
  Action dice page.
- Game Control's first page, which held everything, is now three: Agents, Conflicts and Campaign. The mission's Threat
  Level is a button on the banner, in sight from every page (M201).
- The Conflicts page shows each Dramatic Conflict type and each of the book's diagrams as a cell, as Campaign Qualities
  does, rather than a chip: the book's picture from the GC's import over its name, or an icon in its place when the
  pictures weren't imported.
- Game Control's banner holds the mission's Threat Level: click it for the team's default and Table 7.5's five
  steps (decreased by 2 or 1, the default, increased by 1 or 2). Steps that would take the level below 1 or above 20
  are greyed out. The level is stored as the step, so it follows the team's default as agents level up. Before a step
  applies, a dialog shows what it changes, old beside new: Table 7.5's Reputation and Net Worth reward, the
  Accomplishment and quick hack DCs, the Security Device limit, the NPCs rebuilt at the new level, and each agent's
  XP multiplier, extra session dice and reward. Once applied, the same summary goes to chat. A world that had set a Threat Level has it turned into a step once.
- Game Control has a Conflicts page: Create Dramatic Conflict opens a window of the conflict types as bordered cards,
  each the book's picture (cropped to the card, from the GC's import) or an icon, and its name; a card opens the New
  Conflict dialog on that type. The running conflicts are listed with their sides, Lead and round, each opening the
  tracker (M166).
- An Intel Phase window for the whole table (M127), opened from the Token tools, Game Control's Mission page or the
  mission ledger. It opens for the players when a mission starts and when the GC offers a bundle.
  - The mission bundle holds real items (p431). The GC drops gear on the ledger's Mission bundle section, or adds a
    pick by Caliber to fill later and Common Items by name. The ledger shows what the bundle would cost until the
    team accepts it.
  - The GC offers the bundle, and each player votes Accept or Refuse for their agent; everyone sees the votes. The GC
    then confirms the team's answer (p219). Accepted, the GC picks who carries each item and hands it out with pick
    source "bundle", which End Mission takes back. Refused, it costs nothing.
  - A card for each agent shows the picks spent in each category, the mission gear held with where each came from,
    the Common Items and a Ready tick. Everyone sees every card. "Pick gear" opens the gear picker on the agent's
    mission picks, holding each pick to its category, the mission's Caliber (+1 for the team pick) and the Faction's
    Tools (p221). "Reserve and Common Items" opens the picks window.
  - The GC ends the Intel Phase from the window, after a check when someone isn't ready.
- Briefings (M128): the GC writes a mission's briefing as a Briefing journal page and transmits it to every player,
  to some, or to themself to read aloud. It opens for each player it was sent to and plays out in its style.
  - Four styles: a green-screen terminal, a typewriter on paper, a classified dossier with stamps, and an encrypted
    transmission. The words land in place, with headings, images and lists kept.
  - `@Redact[words]`, or the editor's Redact button, shows players a black bar in place of the words.
  - Skip, Replay, three speeds and a mute, with sounds made in code at the interface volume. Each browser can turn the
    sounds off or the animation down (Briefing sounds, Briefing animation), and follows its reduced-motion choice.
  - A player who logs in after a briefing was sent sees it, finished. With a reader named, the others wait on a
    placard until they choose to look.
- The Intel Phase window, the Transmit dialog and Game Control's Intel files are drawn as a field terminal
  (M129): brushed metal, dark green panels, phosphor headings and amber highlights, dark in both of Foundry's themes.
  Windows power up as they open. The Briefing animation setting, and each browser's reduced-motion choice, turn the
  movement down or off.
- A mission globe (M136): the GC sets where the mission is, and shows the team on a globe that opens for everyone.
  - It turns to the place, lights its country, and enhances down to it in three steps, each breaking into blocks and
    tearing before it resolves. The place is pinned with range rings, and the nearby cities are named.
  - Up to six pictures of the place come up as it closes in, and enlarge when pressed: the GC's own files, web
    addresses, or freely licensed ones looked up on Wikimedia, each credited.
  - The GC's form finds a city by name among 7,342, or pins anywhere on a globe that drags and zooms. Preview plays
    it before it's saved.
  - The Intel Phase window names the place, to the players only once they've been shown it, with a button to see
    the globe again. Skip, Replay, the briefings' sounds, and the Briefing animation setting all apply.
  - The map is bundled (Natural Earth, public domain), so the globe works with no network. Pictures from the web
    are fetched by each browser that shows them.
- Intel files (M130): a page of Game Control that keeps every briefing the GC has written, as folders in a filing
  cabinet with a drawer for each Journal folder.
  - Each folder shows whether its briefing has been shown to the players. Sending one marks it; a tick marks one by
    hand, for a briefing read aloud. The record is kept from mission to mission.
  - Each folder shows which players opened the briefing and which read it to the end, for every time it was sent.
  - A folder opens to its memo lines and its sendings, with Preview, Transmit and Open the page. Filters list all,
    those not shown, or those shown.
  - The Intel Phase window shows the GC how many have read each briefing sent this mission, and the next one on file
    to send. Players see which they haven't played yet.
- The Intel Phase is easier to run (M131–M132).
  - The mission bundle settles by itself once every agent has voted the same way: accepted, it's handed out at once
    (p219). A split vote waits for the GC, who may decide at any time. Offering it gives each item a carrier.
  - The GC builds the bundle in the window (gear dropped on its panel, a pick to choose later, a Common Item), and
    starts the Intel Phase or a new mission from there.
  - Each agent's card shows the phase's steps in the book's order: bundle, picks, Common Items, load, Reserve and
    Ready. Their owner presses a step to go where it's done, and fills in the Reserve and the Common Items on the card.
  - A panel shows everyone the mission's Caliber, Threat Level, time limit and gear restrictions, and the objectives
    the GC has ticked as briefed.
  - A planning countdown (10 minutes by default, p425) that everyone sees. It warns when it runs out and ends nothing.
  - With no GC logged in, a player's votes and Ready ticks are off, and say why.
- Intel Phase rules (M133–M134).
  - Feat Training is gained only in the Intel Phase (p283).
  - A piece of mission gear's details can be left for later as it's chosen (p222). It isn't carried, and comes in
    half the delivery time when its owner sends to have it finalized. This replaces the Request form's tick.
  - Raising the Caliber in what the ledger plans as the mission's last scene asks the GC first (p400).
  - The Field Analyst's Sum Up opens an extra Intel Phase and a new session, in which only the analyst exchanges the
    gear they chose (p73).
- Long-Term Gear (M135), an optional rule for Freelance agents that's off by default (p224). They keep mission gear
  between missions up to their Net Worth in street value, bring as many picks each mission as their class and
  Charisma picks come to, sell that gear with no Net Worth lost, make no Gear checks, and keep their cash on hand.
- A Lodging's sheet has a Check the name button for the GC (M120): the character whose token the GC controls or
  targets rolls Investigation/Research against DC 20 with the Bribe tag, unless a cover identity was put up for the
  booking (p285).
- A Guides compendium: a Player's Guide, a GC's Guide and a Rules Quick Reference (M55).
- Test macros, which a world setting turns on, ship with every release. The Level 5 Agents macro also makes
  an example organization, subsidiary, NPCs and vehicles, tied to the agents it builds. It also stages a test
  mission for the Intel Phase, with a place on the mission globe, objectives, NPCs and a draft bundle. Four briefings
  go with it, one in each look. Two are transmitted to the test players, with read receipts as if some had read them.
  They're sent quietly, so they don't play on the GC's screen as the macro runs. It also arms McGunz, a GC-owned
  Soldier carrying one weapon of every kind that animates differently, for trying the weapon animations out.
- From a short session played live as the GC and two players (2026-12-22):
  - A fight's end lets go of everyone's targets, and a conflict's check is aimed only at an opponent you target, so a
    chase's Drive check is no longer "aimed at" whoever was shot last.
  - Ending a conflict from the GC's controls asks first and names the winner, and the winner starts on Nobody.
  - The turn panel's strip has End turn, beside "Acting now".
  - The Intel Phase counts its ready agents and the bundle's votes among the agents of the players logged in. An absent
    player's agent is marked Away and is given nothing to carry unless the GC chooses them. Ending the phase tells the
    table.
  - Game Control's End scene asks first. The roll request's pop-up has no Later button: its ✕ puts it off.
  - A damage card whose target has left the scene says so. A side is named with whoever rolls first. An attack can't be
    aimed at a Resource pick. A token in a scene's padding isn't behind total cover. A punch no longer lists "1 shots".

### Under the hood
- Checkboxes are the system's own: a lock-on, four corner brackets that close on a lit centre when ticked, in place of
  Foundry's square. Blue on paper, light blue in the dark theme, phosphor in the terminal look, stamp red on an Intel
  file. The Classic sheet's tables keep their printed ink squares, and radio buttons are unchanged.
- Fields and buttons no longer touch the one under them. Spend Reputation and Net Worth, Swap gear, a Request, Sell,
  Move Wealth, building an item, an invention's contagion, the cash ledger, an NPC's
  Reputation and swarm, and an organization's economy, expansion and goal dialogs space their rows as the check
  dialogs do. So do an organization's name and concept fields, the agent file's code name and name fields in edit
  mode, an Impending Doom's Set and Clear deadline buttons, a builder feat's Selected and Take again, an NPC weapon's
  roll and draw buttons, and the Fluid window's turn panel, whose spacing had gone missing. The vehicle sheet's driver
  and occupants keep their buttons on one row beside their names, where each button stood on a line of its own. The
  layout tests now measure this in every window and draw every dialog.
- Every confirmation and question the system asks now opens in its own dialog look, in the colour scheme of the
  window it came from: the builder's "replace your choices with this archetype?", the Finish confirmations, conceding
  or deleting a conflict, Start Session, clearing the mission ledger, and the rest. So do Foundry's Create Item, the
  "Are you sure?" before deleting an actor or item, and End Combat.
- Conflicts, intel, the mission ledger and log, codes and inventions are kept in one hidden journal entry
  rather than world settings; an older world's settings move there when the GC loads it (M55).
- Releases load one bundled script, and the system's manifest carries its project, issue and changelog links
  (M54).
- A wiki, built from the Guides compendium and a few pages of its own, as a local HTML site and ready for
  GitHub's wiki (`npm run wiki`), with screenshots taken in a throwaway Foundry (`npm run wiki:shots`).
- Deleting a scene no longer leaves its tokens' timed effects waiting to expire. Foundry kept them, and the next move
  of the clock or turn of a combat tried to delete them from the scene that was gone, which the server logged as an
  error ("The Scene … does not exist").
