# Live test findings (2026-12)

The live test of `PLAN-live-test.md`: the system played through the UI as a GC and players would, in a real Foundry
sandbox on the real default settings. Record only: nothing here is fixed yet. Started 2026-12-11 on `develop` at
`828ef0bf`.

Severity: **S1** blocks play, loses data, or a player can't do what the game needs; **S2** a wrong number, rule or
permission; **S3** confusing, misleading or wrong words; **S4** polish.

## Summary

| Id | Sev | Kind | Area | Title |
|---|---|---|---|---|
| F-001 | S2 | smoke | Conditions | Five of M211's new round-length tests in `m155-conditions` fail, alone as in the full run |
| F-002 | S2 | smoke | Security devices | `m53-gear`'s sensor Move test reads the moved area's `x` and finds none |
| F-003 | S3 | bug | Premades | The premade agents pack is stale: rebuilt today, all 14 change, 7 with their armor now worn |
| F-004 | S3 | compat | Packs, v13 | 21 core icons the packs use don't exist on Foundry 13: about 1,036 compendium entries show a broken picture |
| F-005 | S3 | compat | Macros, v13 | Foundry 13's server rejects the 5 macros of the Macros compendium: no `author` |
| F-006 | S4 | compat | Core API, v14 | 12 calls to `foundry.utils.objectsEqual` log v14's deprecation warning, on every page as it loads |
| F-007 | S4 | ux | Builder, Gear Picker | With "Only what still fits" off, the Gear Picker takes a Possession too high for the picks without a word |
| F-008 | S4 | compat | Builder, archetypes | Building Impossible Operative, Digital Ghost or Jungle Commando logs core's `flags.exportSource` deprecation 3 times |
| F-009 | S3 | bug | Archetypes | 6 of 14 archetypes finish with steps left open; Crusading Analyst's agent starts with a warning (its Contacts feat's contact missing) |
| F-010 | S2 | rules | Builder, Level 0 | A Level 0 agent with a home region can't be finished: the homeland Cultures focus is demanded, and can't be taken |
| F-012 | S3 | bug | Sheets, Agent Sheet setting | Changing the "Agent Sheet" setting with a sheet open reopens every agent sheet closed earlier, and logs `offsetWidth` errors |
| F-013 | S4 | text | Level window, Level 20 | The Level 20 window's Review ends "The next level needs — XP." |
| F-014 | S3 | rules | Level window, vitality | A player may type the level's vitality (up to the die's maximum) instead of rolling, and no roll is shown to the GC |
| F-016 | S4 | ux | Mission Ledger | An agent made while the Mission Ledger is open isn't on it until the ledger is closed and reopened |
| F-017 | S3 | bug | Career, Undo this level | Undo this level keeps the class ability choice the level made, so its feat stays allowed and no warning names it |
| F-018 | S4 | bug | Test macros | The "(TEST ONLY) Level 5 Agents" macro's 12 agents all start with sheet warnings (mission picks over, open class choices, missing feats) |
| F-019 | S2 | rules | Career tab, vitality | A player can re-roll any past level's vitality from the Career tab, again and again, outside edit mode |
| F-020 | S4 | ux | Agent file, Career tab | At 720 px the greyed "Level up" button covers the XP figures, and its words are near unreadable in both looks |
| F-021 | S3 | rules | Agent file rail, vitality meter | The vitality meter goes below 0 ("-40" from 36 leaves -4) and nothing of p333 follows: no fatigued at 0, no overflow to wounds |
| F-022 | S3 | bug | Weapons, dropped | Off the map, a dropped weapon's pick-up is refused ("it must lie in the character's square"), yet its Attack draws it and fires |
| F-023 | S3 | bug | Agent file, permissions | At Limited ownership another player gets the whole agent file (every number, attack, skill, pin, the warnings banner), as at Observer |
| F-024 | S2 | bug | NPC file, permissions | At Limited ownership a player gets the NPC's whole stat block: vitality and wounds, Defense, saves, attacks, attributes, skills, Threat Level and XP reward |
| F-025 | S4 | text | Check dialog and card | The one-hand −4 is "Other −4" on the card and missing from the dialog's read-out; cards say "Takes 1 minutes", "1 half actions", "1 free actions" |
| F-026 | S3 | bug | Initiative, player's sheet | From a page not on the fight's scene, a player's sheet Initiative button adds the agent to the combat a second time (two cards, two places in the order) |
| F-027 | S1 | bug | Agent tokens | Agents' tokens have no vision and are Hostile by default: on a scene with token vision (v14's default) players see a black map |
| F-028 | S1 | bug | Damage, cover | "Through the cover" makes the GC's selected token the cover: an NPC shooting a target behind a wall takes its own damage, and a standard NPC dies of it |
| F-029 | S3 | text | Attack card, total cover | Against total cover the card says "Hit (it beat the target's Defense)" and "Missed only because of cover" together |
| F-030 | S4 | ux | Turn panel | A player who reloads mid-turn doesn't get the turn panel back by itself (the combat window does come back) |
| F-031 | S2 | rules | Grapple | A character holding someone can still draw, reload and fire a gun: an info line, no refusal |
| F-032 | S3 | ux | Grapple | The grapple benefit is chosen on the GC's page, never by the winning player |
| F-033 | S3 | rules | Damage, standard NPCs | A fire or blast hit's stress is added into the same Damage save: the DC rises and a failure kills |
| F-034 | S3 | bug | Stand off | An unconscious agent's player is asked whether to spend a die on a Stand off |
| F-035 | S3 | rules | Anticipate | Anticipate rolls against an opponent behind a wall with no penalty; Diversion is refused for the same target |
| F-036 | S3 | bug | Cheat fate | A pinned NPC that cheats fate is hidden but stays in the grapple; its holder stays vulnerable |
| F-037 | S3 | rules | Vehicles | Speed up works with no driver, or a dying one |
| F-038 | S3 | bug | Medicine, concentration | A failed First Aid leaves the medic Concentrating; every later hit asks a Concentration check, even while dying |
| F-039 | S3 | rules | Attacks, range | Past a weapon's maximum range the attack is warned about, then rolled and can hit |
| F-040 | S4 | ux | Turn panel | The panel goes stale: new weapons missing, a dead target still aimed at, left open after the combat is deleted |
| F-041 | S4 | bug | NPC stat block | Copy and import changes the NPC: a group type, 76 XP for 75, default Damage save grade, no source |
| F-042 | S4 | text | Cards | A critical's forced failure, reeling's +20 and a load's shorter range go unexplained on the cards |
| F-043 | S4 | ux | Chat | Each round's end is posted twice; a blast rolls saves for and "hurts" the dead |
| F-044 | S3 | bug | Conflicts, new chase | A vehicle's stored driver joins the conflict unasked and rolls for the side |
| F-045 | S3 | bug | Conflicts, check dialog | The read-out leaves out the conflict's modifier that the card adds |
| F-046 | S4 | text | Conflicts | Words across the window and cards: "(s)" plurals, year-0 dates, raw minutes, grammar, a record that adds rounds |
| F-047 | S3 | rules | Conflicts, hacking | "No computer", or Internal Access with none, leaves the computer-gated Strategies open and the round's length at 0 |
| F-048 | S2 | bug | Conflicts, Intel | Nothing opens the Intel window since M199: a won hack's core commands, late returns, memories, reveals out of reach |
| F-049 | S3 | bug | Conflicts, Lead buttons | The GC's Lead buttons can put the Lead at 0 or 10 without ending it; Next round runs on |
| F-050 | S4 | bug | Check dialog | The odds ignore the result cap ("5% against DC 21" with a cap of 15) |
| F-051 | S3 | text | Conflicts, mismatched chase | The card shows "spycraft.attributesAbbr.undefined" for both checks |
| F-052 | S3 | rules | Conflicts, hacking | A back door opens every item-less system of the Prey's organization |
| F-053 | S3 | bug | Conflicts, Undo | No Undo after a player's Advantages deal stress |
| F-054 | S3 | bug | Conflicts, shared side | One player can roll the leader's check for another player's agent |
| F-055 | S4 | ux | Conflicts, shared side | Teammates see only "Picked by …", not the side's card, and a second pick replaces the first silently |
| F-056 | S3 | rules | Gear picks, restrictions | The gear picker and the Signature kit ignore the pick a mission's gear restriction takes: a pick past the total goes in, then the sheet warns |
| F-057 | S4 | ux | Gear picker | A resource held at one Caliber shows as held ("Put it back") on its row at every Caliber; rows are out of Caliber order; above-Caliber rows say "No room" |
| F-058 | S4 | text | Wealth, Move Wealth | The Move Wealth card prints the new numbers on both sides ("Lifestyle 1 → 1") |
| F-059 | S3 | rules | Wealth, Cash in | Cash in pays $10,000 × the bought score, not the statistic's current score: a granted +1 Lifestyle is left out |
| F-060 | S2 | rules | Wealth, Net Worth scale | At a 1/100 or 1/1,000 Net Worth scale, a pick bought with Net Worth still costs $100,000 a Caliber |
| F-061 | S4 | ux | Gear picker | The Intel Phase's gear picker is see-through: the window behind shows through its title bar and lists |
| F-062 | S2 | rules | Weapons, reach | A reach weapon takes the −5 "adjacent target" penalty at any distance |
| F-063 | S3 | rules | Weapons, supplements | The nine Bag Full of Guns qualities have no rules: a two-round burst fires 3 and hits 3, punishing deals no subdual |
| F-064 | S4 | ux | Attack dialog, finesse | The Finesse box comes ticked even when Dexterity is lower than Strength, cutting the damage |
| F-065 | S3 | ux | Ammunition, upgrades | New ammunition can't be loaded until its edit form's "Not installed" names a weapon; Reload loads the old rounds without a word |
| F-066 | S4 | ux | Gadgets | Heal goes to whoever the GC last targeted; a destroyed Mechanism keeps Use and Recharge buttons that do nothing |
| F-067 | S4 | ux | Vehicle sheet | The stat line keeps the printed Acceleration and MPH after upgrades and a boost change them |
| F-068 | S3 | bug | Intel files, briefings | Briefing times are core's "milliseconds since the world launched" shown as dates ("Dec 31, 4:08 PM"); a restart starts them again at 0 |
| F-069 | S3 | text | Conflicts, quick version | A quick conflict won by passing its check ends "A failed check decides it" |
| F-070 | S3 | bug | Level window, Review | The Review's Before column keeps the agent's conditions and After drops them: a sprawled agent's +1 Defense shows as 13 → 15, the sheet 14 |
| F-071 | S4 | bug | Mission Ledger, Intel Phase | Clear turns the new mission's Intel Phase off without a word, and the warning that follows points to a Mission page tick that no longer exists |
| F-072 | S4 | ux | Request a Roll | A player with three agents in a request gets three stacked popups, and an agent's stays offering Roll after they roll from the card |
| F-073 | S4 | ux | Fight wrap-up, Rest | Rest opens a "lets time pass" dialog for every combatant in turn, NPCs too, each with its own "Move the game clock" tick |
| F-074 | S4 | text | Initiative, dramatic scene | Opponents' doubled Initiative in a dramatic scene isn't on the card: the card says 11, the tracker 22 |
| F-075 | S4 | rules | Request a Roll, villains | A GC-requested Notice check takes the player's leftover target and its mastermind rules ("Aimed at Crime Lord … 2 more action dice") |
| F-076 | S4 | text | Game Control, cards | "1 GC dice", "+1 action dice", "1 square(s)", "1 hour(s)" across the qualities window, the ledger, Crossroads and the GC's cards |
| F-077 | S4 | ux | Mission location globe | City labels overlap ("Algeciras" over "Gibraltar") |
| F-078 | S4 | ux | Respec | The current level's button in the level strip shows no number |
| F-079 | S4 | ux | New mission | A dramatic scene left on carries into the next mission's Intel Phase, the Mission page's tick still ticked |
| F-080 | S4 | text | Agent file, Dossier | The Subplots panel says "1 of 1 active" for a Subplot the GC hasn't activated ("Not active this mission") |
| F-081 | S3 | docs | Guides, Rules Quick Reference | Four rules are wrong: the GC's dice per Caliber rise, deafened, an organization's Security, the Table of Ouch's lost attributes |
| F-082 | S3 | docs | Guides, GC's Guide | Instructions that no longer match: NPCs open on Modern, one Create button on the Conflicts page, no Intel Phase tick, no Testing group, no droplets |
| F-083 | S3 | docs | Guides, Player's Guide | Written for the Classic sheet: agents open on the Modern file, no "Derived values" step, Strategies aren't in a header menu |
| F-084 | S4 | bug | Test macros, McGunz | McGunz's two Attack Mechanism weapons can't fire ("no working Mechanism behind it"), so the laser and arc animations can't be tried |
| F-011 | S2 | bug | Career, Level 0 → 1 | Level 0 to 1 is a bare "Gain level": no level window, and the Level 1 skill points, focuses, proficiencies and feat are left unchosen with no warning |
| F-085 | S3 | ux | Driving Instincts, conflict auto-reveal | The call is cut off by the 5-second auto-reveal: the count runs on while the call dialog is open |
| F-086 | S3 | bug | Check dialog, Maneuver checks | The dialog's DC and read-out disagree with the card when chase feats change the check (DC 55 and +49 shown, the card rolls +19 against DC 25) |
| F-087 | S4 | ux | Check dialog, feat boxes | Boxes for Maneuver-only feats on every skill check, ticked or not to no effect; "One Hand on the Wheel: One Hand on the Wheel: …" |
| F-088 | S3 | ux | Bail Out!, chase hand | Long Gone opened by Bail Out! still shows its unmet requirement, and nothing says that picking it costs a crash |
| F-089 | S3 | text | Crash save card | The occupant's Reflex save card shows "spycraft.save.consequences.crash" on its failure line and its Apply button |
| F-090 | S4 | rules | Crew Dog | Crew Dog's d6 stays after its holder leaves the vehicle; the card itself says it's lost then |
| F-091 | S2 | rules | Feats | Bloodstain Resistant's Defense bonus never applies: not on the sheet, not offered when attacked |
| F-092 | S2 | rules | Contacts feats | A Contacts feat's favored contact keeps error range 1 on a Contact check; the feat's −2 should bring an associate's 2 to 0 |
| F-093 | S3 | rules | Silver Tongue | Silver Tongue's wider Sense Motive error range is missed when the NPC's Sense Motive resists the holder's Taunt |
| F-094 | S3 | rules | Venomous Dialogue | Venomous Dialogue leaves the target Taunted, and the Taunt card still says it must attack the taunter |
| F-095 | S3 | rules | Glint of Madness | Glint of Madness's free Threaten can be taken again and again from one drop |
| F-096 | S3 | rules | Hard Core and Charmer | Hard Core (and Charmer) scale the disposition-adjusted time by 1/10, so a 1-minute Influence at an Unfriendly NPC takes 2 rounds |
| F-097 | S4 | rules | Simply Irresistible | Simply Irresistible's cheaper error activation for opponents isn't encoded |
| F-098 | S4 | text | Style feats | Style feat wording: "a academic/exotic/entertainment", "Contacts's", "partners" for a lieutenant, Glint's button names the feat twice |
| F-099 | S3 | ux | Check and save dialogs | A ticked feat box never changes the read-out |
| F-100 | S3 | rules | Swamp Training | Its hearing synergy is added to a passive Notice check |
| F-101 | S3 | rules | Aquatic Training | Nothing of it works underwater outside aquatic terrain |
| F-102 | S4 | text | Heat exposure card | Firefighter Training's slower doses are shown at the usual rate |
| F-103 | S4 | text | Forensics card | Tracking Mastery's −1 Challenge is credited to "the campaign" |
| F-104 | S3 | ux | Turn panel | No feat or class ability actions on it |
| F-105 | S4 | ux | Agent file rail | A three-digit vitality is clipped |
| F-106 | S3 | bug | Attack dialog | Autofire Mastery's teammate +2 is missing from the read-out |
| F-107 | S3 | rules | Autofire Basics | Two-Shot Burst offered for hurled weapons and grenades |
| F-108 | S4 | text | Attack dialog | Feat lines' words |
| F-109 | S3 | bug | This… is my Boom Stick! | The club attack's read-out and card disagree |
| F-110 | S3 | bug | Flamethrower Basics | Read-out keeps imprecise's melee penalties |
| F-111 | S2 | rules | Follow-Up Shot, Hail of Fire | Repeatable on one count |
| F-112 | S2 | rules | Feat final attacks | Snap Shot, Cleave, Remiss and Double Twirl attack unarmed, not with the weapon |
| F-113 | S3 | rules | Snap Shot | Offered on any hit |
| F-114 | S3 | bug | Snap Shot | Once a round beaten by an older card |
| F-115 | S4 | ux | Bullseye | Trade-off offered where it can't apply |
| F-116 | S4 | ux | Agent file, Field tab | Attacks table cramped |
| F-117 | S3 | rules | Attack dialog, Melee Combat tricks | Every melee feat trick is offered for every melee weapon; with the wrong weapon it is rolled with no bonus |
| F-118 | S3 | rules | Cleave Basics, Cleave Mastery | The cleave button is offered on every melee hit, before damage, the target unhurt |
| F-119 | S3 | rules | Fencing Basics, Flail Basics | Remiss and Double Twirl are offered after a miss that is an error |
| F-120 | S2 | bug | Sword Basics, player | From the player's page the far-side move posts "moves" but the token stays |
| F-121 | S3 | bug | Spear Charge | The attack after the move keeps the distance from before it |
| F-122 | S3 | rules | Dueling Basics | The attack 5 ft. beyond Reach is treated as without the feat; its miss doesn't leave the attacker flat-footed |
| F-123 | S4 | ux | Trip card, gear bonuses | A gear bonus that doesn't count is listed as if it did |
| F-124 | S4 | text | Knife Basics | The final-attack dialog says a stowed knife "isn't in hand" |
| F-125 | S4 | text | Furious Stance | Its count entries carry no label |
| F-126 | S4 | rules | Polearm Basics | Its +1 Defense isn't typed as a gear bonus |
| F-127 | S2 | rules | Combat | Equilibrium Mastery's dodge bonus never reaches the check that resists a Trip |
| F-128 | S3 | rules | Feat Tree | A sneak attack dice prerequisite is never unmet, so an agent with none takes Bludgeon, Crippling Strike, Whack… unwarned |
| F-129 | S3 | rules | Check dialogs | Spider Basics: "Without it" in the kit choice brings back the −4 the feat waives, and the read-out counts a one-hand penalty the card drops |
| F-130 | S3 | ux | Peculiar Dodge, Misfortune | Reaction buttons stay on cards they can't change |
| F-131 | S3 | rules | Fortunate | The GC's die is a full GC die that outlasts the scene |
| F-132 | S3 | text | Fortunate, Fortune's Fool | "d4" said when a d6 arrives |
| F-133 | S3 | text | Attack card | A forced miss "fell short of the target's Defense" |
| F-134 | S3 | rules | Marks | "Career Level 1 only" not enforced when added later |
| F-135 | S4 | text | Chance feats on cards | Changes shown with no source |
| F-136 | S4 | text | Black Cat, Fortunate | Card grammar |
| F-137 | S3 | rules | The Dice are Hot | Synergy counts only the pool |
| F-138 | S2 | rules | Combat Instincts | The strike back isn't aimed at the attacker who missed |
| F-139 | S2 | bug | Combat Instincts, player | The card isn't marked used after a player's press |
| F-140 | S3 | rules | Combat Expertise | Taken outside the Initiative Count, and −10 for +6 |
| F-141 | S3 | rules | Mobile Defense, Mobile Offense | Pressed with no Standard Move |
| F-142 | S3 | rules | Horde Supremacy | No +2 at Melee Range |
| F-143 | S3 | rules | Snake Strike | The die needs its own draw, which comes last |
| F-144 | S4 | text | Cards | A raw formula, a hidden die, a wrong reason |
| F-145 | S4 | ux | Check card, Activate error | Spending fewer dice than an error's price does nothing and says nothing |
| F-146 | S4 | ux | Item sheet, gear feats | A Possession's sheet shows the printed numbers, not the owner's |
| F-147 | S4 | text | Attack card, Set Defense | The "Set Defense" button opens a dialog titled "Set DC" |
| F-148 | S3 | rules | Attack dialog, Unarmed Combat tricks | Every trick offered for every action, a wrong pick rolled as no trick |
| F-149 | S4 | text | Feat save cards | "the condition" in place of its name |

## Coverage

| Phase | Cases | Pass | Fail | Blocked | Skipped |
|---|---|---|---|---|---|
| 0 Preflight | 5 | 2 | 3 | 0 | 0 |
| 1 Driver | 3 | 3 | 0 | 0 | 0 |
| 2 Agent creation | 12 | 9 | 3 | 0 | 0 |
| 3 Levelling to 20 | 11 | 9 | 1 | 0 | 1 |
| 4 Sheets, items, rolls | 15 | 11 | 4 | 0 | 0 |
| 5 Combat | 6 | 2 | 4 | 0 | 0 |
| 6 Dramatic Conflicts | 17 | 10 | 7 | 0 | 0 |
| 7 Gear, wealth, vehicles, gadgets | 8 | 3 | 5 | 0 | 0 |
| 8 Game Control and a whole session | 10 | 2 | 8 | 0 | 0 |
| 9 Importer, Guides, modules | 5 | 2 | 3 | 0 | 0 |
| 10 Feats (paused: 228 of 314 run) | 228 | 151 | 76 | 1 | 0 |
| 11–13 | not started | | | | |

Status 2026-12-12 (night): phase 10 paused at Alex's request, 228 of 314 feats run, findings F-085…F-149 (and
"Also seen" lines added to F-008, F-033, F-087, F-108 and F-112). Each tree ran in a sandbox of its own (`s/p10-<tree>`,
develop `66da3d0f`, one dirty file: this one), through a subagent with the brief `.smoke/live/p10-brief.md`. Done in full:
chase, style, terrain, rangedCombat, meleeCombat, covert, chance, basicCombat. Part done: gear (9 of 15; Mother Hen
blocked), unarmedCombat (all 34 gated and desk-checked, 1 played to its end). Not started: tradecraft, basicSkill,
advancedSkill. What each tree left out, the open rules questions and the sightings outside the trees still to re-check
are in `.smoke/live/p10/lead-notes.md`.

Status 2026-12-12 (latest, before phase 10): phase 9 done in three sandboxes (`s/p9-import`, `s/p9-dsn`, `s/p9-anim`, develop `66da3d0f`,
one dirty file: this one), findings F-081…F-084. The real rulebook PDF imported in 7 seconds from the Import Book macro:
1,784 entries with text (classes 30, talents 28, specialties 40, feats 314, gear 291, gadgets 108, armor 40, weapons 410,
vehicles 43, upgrades 343, strategies 137), 270 table-only entries explained in the notice, 5 tables, 26 pictures and the
record logo; folds on a class (6,538 letters, its 21-row table, the portrait), a feat, a weapon, a gadget, gear, a
vehicle, an origin, armor and an upgrade, the same on a player's page, and the builder's 12 class portraits; Campaign
Qualities' By genre tab; the reader from the banner, a jump to p365, and it reopens on its page after a reload; "Forget
the text" takes the text, pictures and logo and leaves our words; a supplement's PDF given as the rulebook is asked about
(8 pages, not 502). All four Bag Full of Guns books imported (21, 14, 26 and 47 of 53 entries; Dragon's Fury's six
35mm/50mm rounds are only in its p10 table, as `scripts/book-audit.js` also reports). Dice So Nice 6.2.9: 3D dice for a
check, an attack, its damage, and a Boost, the Boost seen on the booster's page and the GC's (screenshots), so Alex's
missing Boost dice don't reproduce here. Automated Animations 7.1.0 with Sequencer 4.2.3 and the free JB2A 0.9.3: of
McGunz's 44 weapons that can fire (40) animate by their kind (guns, launchers, flamethrower, thrown, bows, melee), a frag grenade's blast
set down by a click plays its explosion, stunned and burning loop on the token and stop when they end, Reset entries
puts back 47 entries; no console errors. Left out of phase 9: the crew-served gun (needs Brace or a vehicle mount), the
satchel charge (set, not fired), the two Attack Mechanisms (F-084); the Pockets table's names after an import; the
Guides' claims phases 2–8 already played (only re-read here, not replayed).

Status 2026-12-12 (late): phase 8 done in one sandbox (`s/p8-session`, develop `66da3d0f`, one dirty file: this one),
findings F-068…F-080, and F-008 seen in two more places. One continuous session on the real defaults, the GC with Sam
and Jordan logged in: the Campaign page and its qualities (By genre, a clash refused, the historical year's money scale),
Start session, a new mission written in the ledger by its fields, the Intel Phase (the globe, a briefing in all four
styles with @Redact and read receipts, the bundle offered, voted on from both pages and handed out, Ready, the countdown),
a scene with a requested check, every Scene tool used once, a short fight to its wrap-up card, a quick interrogation,
the Threat Level panel, objectives and Award, a player's level up, a Crossroads Title, End and New mission, a Subplot from
creation through activation, raising and completion to its payout, and every Settings-page entry changed and put back.
Left out of phase 8: the effect of most settings beyond the round trip (exposure flags checked here; the fight's dials,
NPC health and "Players apply hits" in phase 5; Long-Term Gear and the Net Worth scale in phase 7); action notes (they
post only inside a combat); the globe's "Find pictures" (it asks Wikipedia); a briefing written in the editor rather
than set on the page; the Intel files' filters and drawers; a Compulsion, Debt or Nemesis Subplot's own play.

Status 2026-12-12 (later): phase 7 done in one sandbox (`s/p7-gear`, develop `66da3d0f`, one dirty file: this one),
findings F-056…F-067. Left out of phase 7: many weapon qualities were desk-checked against `module/` rather than fired
(listed in the G-04 ledger line), and Splash, Minimum Range, Hardpoint-Mounted, Indirect Fire, Towable and
Tripod-Mountable sit on no weapon in the packs; ammunition types other than JHP; armor upgrades' Notice DC (M198's own
tests); the Keen critical-injury threshold in play; vehicle weapons; a gadget's other Mechanisms than Healing and
Self-destruct; an invention's Challenges past the first card; the pack sample checks names and numbers on the cited page,
not each entry's row.

Status 2026-12-12: phases 0–6 done. Phase 6 ran in one sandbox (`s/p6-conflicts`, develop `1ced05bb`, one dirty file:
this one), on the real defaults with "Conflicts reveal and resolve by themselves" on (off only for D-16). All seven
types were played to an ending each way, the four quick versions and the quiet manhunt once each, with four players'
pages. Left out of phase 6: Smash and altitude in an air chase (no altitudes set), a chain or several hunters (one
Predator and one Prey each time), a chase alongside a running fight, and the GC's own Intel tools (F-048).

Status 2026-12-11: phases 0–5 done. Phase 5 ran in two sandboxes (`s/p5-combat`, `s/p5b-combat`); its ledger lines
F-01a/F-01b, F-03a/F-03b and F-05a/F-05b each cover part of one case, counted once above. Left out of phase 5: vehicle
weapons (no vehicle of the test macro carries one; G-06), a cone (only a gadget's Attack Mechanism makes one; G-05), a
smoke cloud from the Hazards tool, a satchel charge set and blown, Cover Fire and Disarm from the readout, an agent's
death, and the combat's own wrap-up on ending it (the combat was deleted instead, for F-05).
The ledger (`.smoke/live/ledger.jsonl`) says what each case covered. Finding numbers skip F-015 (a false lead, withdrawn
before it was written).

## Findings

### F-001 · S2 · smoke · Conditions — five of M211's round-length tests fail, alone as in the full run
- Core and client: v14, the smoke suite (`npm run smoke:all` on 2026-12-11, then `npm run smoke -- --batch m155-conditions` alone)
- Steps: 1. `npm run smoke -- --batch m155-conditions`.
- Expected: the tests added in M211 step 7 (`88ae93e2`) pass: a timed condition another character gave ends at the start
  of that character's Initiative Count (p348).
- Got: 10 passed, 5 failed, the same 5 in the full run and on its retry:
  - "a condition a shooter gives lasts to the start of the shooter's count, not the target's (p348)": an unlabelled
    `nextTurnOf(combat)` check names another combatant than the target's;
  - "one applied after the shooter's turn has passed still ends at the shooter's count (p348)": the same;
  - "with the counts moved between rounds it still ends at the shooter's turn, wherever that falls (p348)": the same;
  - "lengthening a held status restarts it from the new prompter's count (p342, p348)": "round 4, the agent's turn:
    expected 5 to be 4";
  - "out of a fight, a rounds condition ends as the clock passes its rounds": "timed out waiting for dazed ended three
    rounds' time on".
- Evidence: `.smoke/live/p0-smoke-all.log`; the batch's own run output.
- Suspect: the first three put **dazed** on the target, and dazed takes away all actions (`module/rules/conditions.js:122`,
  `noActions`), so with "Pass over those who can't act" on by default the tracker skips the dazed target's turn, and the
  next turn is not the one the test expects. That would make them faults of the tests, not of the expiry. The other two
  (a length of 5 where 4 was expected; no expiry out of a fight as the clock moves) aren't explained that way and may be
  real faults of M211 steps 5–6 (`fb3804e4`, timed effects for both cores). M211's ROADMAP entry says its smoke runs were
  never made. In play (phase 5, F-02) p348 holds: Sickened for 1 round, given on Ember's turn (count 22) to Thug 3
  (count 13), lasted through Thug 3's own turn and ended as Ember's turn began in round 2, which points at the first
  three tests rather than the expiry.
- Fixed on claude/zealous-bohr-xgb60d (704deae): turn tests use sickened (dazed is passed over); v14 clock-expires out-of-fight rounds effects; smoke: m155-conditions, not yet run.

### F-002 · S2 · smoke · Security devices — `m53-gear`'s sensor Move test reads the moved area's `x` and finds none
- Core and client: v14, the smoke suite (full run, its retry, and `npm run smoke -- --batch m53-gear --grep "moves a lock"` alone)
- Steps: 1. `npm run smoke -- --batch m53-gear --grep "moves a lock"`.
- Expected: the test passes, as it did in the 2026-12-02 full run.
- Got: "the area moved: expected undefined to be 2000" (`tests/foundry/m53-gear.smoke.js:202`, `region.shapes[0].x`).
- Evidence: `.smoke/live/p0-smoke-all.log`.
- Suspect: the motion sensor is turned 90°, so its area is a cone, and since M211 step 6 ("cones as squares", `fb3804e4`)
  a cone is drawn as squares (`deviceShape` in `module/actions/security.js:171,206`), a shape with points and no `x`. The
  test probably still reads the old shape. Whether the area really moves to the new point is checked in play in phase 7.
- Fixed on claude/zealous-bohr-xgb60d (704deae): sensor test reads the square cone's origin and flag; smoke: m53-gear, not yet run.

### F-003 · S3 · bug · Premades — the premade agents pack is stale; 7 premades' armor isn't worn
- Core and client: v14, `npm run premades -- --check`
- Steps: 1. `npm run premades -- --check`: "14 agents (14 changed: …) [check only]". 2. To see the change without writing
  `packs/src`, a copy of `scripts/premades.js` writing to `.smoke/live/premades-out/`, then
  `git diff --no-index packs/src/agents .smoke/live/premades-out`.
- Expected: the committed pack is what the premades script builds now, so a premade dragged from the compendium is the
  agent the builder makes.
- Got: 14 files, 156 lines in, 119 out. What matters in play: in 7 premades (Digital Ghost, Gentleman Spy, Impossible
  Operative, Jungle Commando, Retired Hitman, Team Leader, Wheelman Courier) the armor the build puts on is `worn: true`,
  but the pack has it `worn: false`, so those premades start with their armor carried, not worn (no DR from it until the
  player ticks it). The rest is schema drift (34 feat entries lack the newer `pickExclude` field, 3 lack `under`, a few
  gear fields like `sabotage`, `repairBarred`, `optimized`) and one pair of items in another order (Deep Cover Agent).
- Evidence: `.smoke/live/premades-out/` beside `packs/src/agents/`; `.smoke/live/premades-copy.mjs`.
- Suspect: the pack wasn't rebuilt (`npm run premades`) after the armor-worn and schema changes.
- Confirmed in play (C-09): all 14 premades imported from the compendium open with no warnings on both sheets, and the
  armor of Luka Moravec (Raid jacket), Marcus Delane (Tactical vest), Anton Varek (Tuxedo liner) and the rest reads
  `worn=false`.
- Not fixed on claude/zealous-bohr-xgb60d: local: npm run premades with Foundry.

### F-004 · S3 · compat · Packs, v13 — 21 core icons the packs use don't exist on Foundry 13
- Core and client: v13 (`Z:/Foundry/Foundry VTT 13`), GC; the `boot` smoke batch
- Steps: 1. `$env:FOUNDRY_APP="Z:/Foundry/Foundry VTT 13"; npm run smoke -- --batch boot`.
- Expected: every compendium entry's picture exists on both supported cores (M211).
- Got: "every condition's and compendium entry's image exists" fails with 21 missing paths, all Foundry core icons that
  v14 has and v13 doesn't: `icons/environment/vehicles/car-automobile-classic.webp`, `…/plane.webp`,
  `…/boat-fishing-masted.webp`, `icons/tools/tech/badge-communicator.webp`, `…/camera.webp`, `…/mouse-computer.webp`,
  `icons/equipment/head/gas-mask.webp`, `icons/weapons/guns/gun-submachine-drum-magazine.webp`,
  `…/flamethrower-spray-fire-orange.webp`, `…/machine-gun-drum.webp`, `…/launcher-rocket-bazooka.webp`,
  `…/gun-barrel.webp`, `icons/weapons/ammunition/ammunition-grenade.webp`, `…/explosive-dynamite.webp`,
  `…/explosive-mortar.webp`, `…/ammunition-bullet.webp`, `…/explosive-shell-artillery.webp`,
  `…/explosive-charge-timer.webp`, `icons/weapons/swords/machete.webp`, `icons/weapons/artillery/missile.webp`,
  `…/mount-weapon-cannon-steel.webp`. 1,036 entries in `packs/src` (not counting the premades) have one of them as
  their `img`: upgrades, vehicles, gear, weapons, gadgets, feats, armor, NPCs. `module/actions/conflict/changes.js` names one too.
- Evidence: `.smoke/foundry.log` and the batch output of 2026-12-11 16:11.
- Suspect: pictures picked on v14 when the packs were made. Phase 12 looks at them in play.
- Not fixed on claude/zealous-bohr-xgb60d: local: needs the v13 core icon list; the 21 come from scripts/parse/gear.js ICONS and documents.js (chase).

### F-005 · S3 · compat · Macros, v13 — Foundry 13's server rejects the Macros compendium's 5 macros
- Core and client: v13, server log; the `boot` smoke batch
- Steps: 1. As F-004. 2. Read `.smoke/foundry.log`.
- Expected: no invalid documents.
- Got: "Documents the server found invalid (10)": 5 macros, each logged twice, "validation errors: author: may not be
  undefined", from `packs/src/macros/` (`gc-toolkit.json`, `new-agent.json`, `test-only-level-5-agents.json` and two
  more by id). v14 accepts a macro with no author; v13 doesn't.
- Evidence: `.smoke/foundry.log` lines 4677–4736.
- Suspect: the macro sources carry no `author`. The world's own New Agent and Game Control macros are made at run time
  (`module/apps/new-agent-macro.js`), so phase 12 checks whether a v13 world still gets them.
- Fixed on claude/zealous-bohr-xgb60d (853da07): script macros carry author SpycraftMacros01; needs npm run pack locally; smoke: boot (v13), not yet run.

### F-006 · S4 · compat · Core API, v14 — `foundry.utils.objectsEqual` logs v14's deprecation warning on every load
- Core and client: v14, GC and player pages
- Steps: 1. Start a world; open the console as the GC, or as a player.
- Expected: no deprecation warnings; M211's rule is that what v13 and v14 spell differently goes through
  `module/foundry-compat.js`, which already has the deep-equal wrapper (`foundry-compat.js:164–173`).
- Got: "foundry.utils.objectsEqual has been deprecated and renamed to foundry.utils.equals … Deprecated since Version 14
  … will be removed in Version 16", 8 times on the GC's page at load (`world-store.js:155` ×7, `toolkit-macro.js:72`
  ×2) and once on a player's (`new-agent-macro.js:62`). 12 call sites in all bypass the wrapper: `actions/conditions.js:283`,
  `actions/hazards.js:638,1032`, `actions/hit-triggers.js:270,276`, `actions/opponent-facts.js:251`,
  `actions/stance-moves.js:90`, `actions/toolkit-macro.js:72`, `actions/turn.js:46`, `apps/new-agent-macro.js:62`,
  `chat/group-card.js:355`, `world-store.js:155`. Each logs as it runs in play too.
- Evidence: `.smoke/live/s/p1-driver/out/*-01-gc.json`, `*-02-player.json`.
- Suspect: ESLint's raw-spelling rule for the compat module doesn't list `objectsEqual`.
- Fixed on claude/zealous-bohr-xgb60d (7b7595d): all objectsEqual calls use deepEquals; ESLint rejects objectsEqual; smoke: boot, not yet run.

### F-007 · S4 · ux · Builder, Gear Picker — a Possession too high for the picks is taken without a word
- Core and client: v14, player (building an agent; Possessions 2: picks 1 at Caliber II, 3 at Caliber I)
- Steps: 1. Builder, Gear step, "Choose gear…". 2. Untick "Only what still fits". 3. Category Service Pistol; press
  "Possession" on H&K Mk. 23 (Caliber III, marked as not fitting).
- Expected: the pick is refused, or the picker says it doesn't fit (p218: Possessions are picks by Caliber).
- Got: it is taken (the button shows pressed), "Picks used" doesn't change, and nothing is said. Only back on the Gear
  step does "1 Possession(s) don't fit the personal gear picks." appear, as a block on Finish. So it can't get through,
  but a player browsing with the filter off learns of it late and far from the cause.
- Evidence: `.smoke/live/s/p2-create/out/*-18-picker.json`, `*-19-gear-issues.json`; `.smoke/live/c/p2/18-picker.js`.
- Fixed on claude/zealous-bohr-xgb60d (1f9edd9): picker refuses a pick above every Possession/vehicle Caliber with a warning; smoke: builder, not yet run.

### F-008 · S4 · compat · Builder, archetypes — three archetypes log core's `flags.exportSource` deprecation
- Core and client: v14, GC (the same as a player would get)
- Steps: 1. As the GC, run the New Agent builder (`game.system.api.openBuilder()`). 2. "Start from an archetype":
  Impossible Operative (or Digital Ghost, or Jungle Commando). 3. Name it; Finish.
- Expected: no console warnings.
- Got: 3 warnings each time: "You are accessing SpycraftItem#flags#exportSource, which has been migrated to
  SpycraftItem#_stats#exportSource. Deprecated since Version 13 … removed in Version 15", raised from core's
  `DocumentStatsField._migrateData` while cleaning an item's data. The other 11 archetypes log nothing. Seen twice (once
  in a run of all 14, once each alone).
- Evidence: `.smoke/live/s/p2-create/out/*-03.json`, `*-06.json`, `*-13.json`; `.smoke/live/c/p2/arch/`.
- Suspect: a `SpycraftItem` document, not its plain data, is passed where item data is cleaned (core then reads the
  deprecated `flags.exportSource` getter on it). All three archetypes take a motorcycle as the personal vehicle
  (`module/archetypes/impossible-operative.js:32`, `digital-ghost.js:31`, `jungle-commando.js:31`), which no other does
- Also seen (phase 10, Animal Partner): making the animal from the NPC pack, from the GC's press or a player's, logs three
  `SpycraftActor#flags#exportSource` warnings and one `SpycraftItem` one on the GC's console
  (`.smoke/live/c/p10-style/10-partners.js`, `15b-pat-partners.js`).
  first; not traced further. When a player builds one through the New Agent macro, the warnings show on the GC's console,
  since the GC's client makes the agent (seen in phase 3).
- Also (phase 8): the same 3 warnings, 8 times each, when the "(TEST ONLY) Level 5 Agents" macro runs, and 3 each time
  the Intel Phase hands out a bundle entry dropped from a compendium (Lockpicking Kit II, Medical assistance). Evidence:
  `.smoke/live/s/p8-session/out/*-00-stage.json`, `*-30-gc-issue.json`, `*-31-gc-fill-pick.json`.
- Not fixed on claude/zealous-bohr-xgb60d: not traced: needs a stack trace on Foundry; includedData/ownedCopy and fromCompendium pass plain data.

### F-009 · S3 · bug · Archetypes — 6 of 14 finish with steps open; one starts with a warning
- Core and client: v14, GC
- Steps: 1. New Agent builder; "Start from an archetype": each of the 14. 2. Name it. 3. Read the steps' marks; Finish.
- Expected: the Concept step says "Pick a ready-made concept and every step is filled in for you"; the plan expects every
  step ticked and no warnings.
- Got (twice, the same):
  - Impossible Operative and Wheelman Courier: "1 attribute point(s) are left unspent". Their spreads
    (`module/archetypes/impossible-operative.js`, `wheelman-courier.js`) spend 35 of 36 points, and the last point can buy
    nothing (each 12→13 costs 2, Table 1.1, p17), so the builder asks about a point no one could have spent.
  - Deep Cover Agent: "1 Possession pick(s) are unused".
  - Wheelman Courier (1), Surveillance Expert (4), Jungle Commando (1), Crusading Analyst (2): "personal Common Item(s)
    are unnamed": the archetype lists fewer than the agent's Wisdom.
  - Crusading Analyst: "A Contacts feat's contact isn't on the Dossier yet: Government Contacts." It stays on the
    finished agent as a sheet warning, so the archetype hands the player a warning on day one.
  Each of those Finish presses asks "Finish the agent with these left as they are?".
- Evidence: `.smoke/live/s/p2-create/out/*-60-archetypes.json` and `*-01.json`…`*-14.json`; `.smoke/live/c/p2/60-archetypes.js`.
- Fixed on claude/zealous-bohr-xgb60d (1f9edd9): unbuyable points not asked; Common Items cover Wisdom; feat kind slots first; Contacts feats' contacts added (premades need npm run premades); smoke: archetypes, not yet run.

### F-010 · S2 · rules · Builder, Level 0 — a Level 0 agent with a home region can't be finished
- Core and client: v14, player (New Agent macro); world setting "Starting Career Level" 0
- Steps: 1. GC sets the world's Starting Career Level to 0. 2. Player opens New Agent; the Concept step shows "Level 0
  (initial training)", locked (right). 3. Name, Home region Oceania, Talent Burly, Specialty Researcher; tick its Science
  focus, add its contact, take Attention to Detail. 4. Skills step.
- Expected: at Level 0 an agent has its origin and nothing a class or Career Level 1 gives (p29); the homeland Cultures
  focus is part of the Level 1 focuses (p100), so it can't be owed yet.
- Got: Skills step: "Your home region needs a Cultures focus of its own: your Level 1 Cultures focus must be your homeland
  (p100)." blocks Finish. Ticking the homeland's Cultures box trades it for "More focuses and fortes are taken than
  earned." The only way through is to set the home region back to "Not chosen". Seen with Clever/Researcher/Southern
  Africa and Burly/Researcher/Oceania.
- Evidence: `.smoke/live/s/p2-create/out/*-73-level0-focus.json`, `*-83-level0-repro.json`; `.smoke/live/c/p2/83-level0-repro.js`.
- Related, not a bug: a Specialty whose bonus feat is "of your choice (you must meet its prerequisites)" in a tree where
  every feat needs ranks can't be finished at Level 0: Hunter's Terrain feat (all 16 need 3 ranks or more). The book gives
  Level 0 the Specialty's feat (p29) and no skill points, so this is the rules as written; only the GC's "finish anyway"
  gets past it.
- Fixed on claude/zealous-bohr-xgb60d (b100600): The homeland Cultures warning waits for Career Level 1 (p29, p100); smoke: agent, not yet run.

### F-011 · S2 · bug · Career, Level 0 → 1 — a bare "Gain level" with no level window and no warnings
- Core and client: v14, player
- Steps: 1. A Level 0 agent (F-010's way round) with 1,000 XP. 2. Sheet, Career tab: no "Level up"; it says "Classes: Drag
  a class here, then gain a level in it." 3. Drag Scientist (or Scout) from the Classes compendium onto the tab. 4. Press
  the class's "Gain level".
- Expected: Career Level 1 brings the class's skill points ×4, the 4 Level 1 focuses plus the Int modifier's, the
  homeland Cultures focus, the class's weapon proficiencies, the Level 1 feat and the vitality (p29, p30, p100); each is
  a choice, so the level window (the builder's level mode) should take the agent through them, as it does from Level 1
  on. The plan's C-07 expects exactly that.
- Got: Career Level 1 is written at once (vitality 6 → 8; the Level 0 vitality replaced, right per p30). Nothing opens.
  The agent is left with 48 skill points unspent (Scientist, Int +3), 2 weapon proficiencies, 2 feats and 8 free focuses
  unchosen, and `system.warnings` is empty, so nothing on the sheet says so. "Level up to 2" then appears for the next
  level. Seen twice (Mira Okafor, Scientist: 48 points; Zero Two, Scout: 12 points, 5 proficiencies, 1 feat).
- Evidence: `.smoke/live/s/p2-create/shots/c07-career.png`, `c07-after-gain.png`; `out/*-79-gain-level.json`,
  `*-80-after-gain.json`, `*-83-level0-repro.json`.
- Suspect: `templates/actor/agent/modern/career.hbs:24–31,112`: "Level up stands only beside Career Levels; before the
  first, a class's Gain a level takes it", and Gain level adds a level directly.
- Fixed on claude/zealous-bohr-xgb60d (b100600): The Modern Career tab offers Level up from Level 0, opening the level window for Level 1's choices; the class's bare Gain a level only shows where Level up can't; smoke: agent, builder, layout, not yet run.

### F-012 · S3 · bug · Sheets — changing "Agent Sheet" reopens every agent sheet closed earlier, with errors
- Core and client: v14, GC (any client: it's a client setting)
- Steps: 1. In one session open and close several agents' sheets (the builder opens each finished agent's sheet, so
  building a few is enough). 2. Open one agent's sheet. 3. Configure Settings: "Agent Sheet" Modern → Classic.
- Expected: the open sheet redraws in the other look; nothing else opens; no errors.
- Got: 14 (in a second run 23) agent sheets open at once, stacked over the canvas (FPS fell to 8 in the screenshot), some
  Modern and some Classic, and the page throws "TypeError: Cannot read properties of null (reading 'offsetWidth') at
  …AgentSheet._updatePosition (foundry.mjs) at …_updatePosition (module/sheets/actor-sheets.js:583)" 5–9 times; while
  flipping it several times over 14 premades it threw 246 times. With no sheet open, flipping the setting throws
  nothing and opens nothing. Opening, closing, switching tabs and updating an agent with no flip throws nothing.
- Evidence: `.smoke/live/s/p2-create/shots/c09-flip.png`; `out/*-98c.json`, `*-98d.json`, `*-93-premades.json`;
  `.smoke/live/c/p2/98d.js`.
- Suspect: `applyAgentSheetStyle` (`module/sheets/agent-sheet-style.js:70–76`) takes "open" sheets from
  `foundry.applications.instances` with no `rendered` check, then closes each and renders the new sheet with `force`, so
  instances still registered but closed come back too.
- Fixed on claude/zealous-bohr-xgb60d (13ece58): only rendered sheets are reopened on a style switch; smoke: classic-sheet, not yet run.

### F-013 · S4 · text · Level window, Level 20 — the Review ends "The next level needs — XP."
- Core and client: v14, player
- Steps: 1. Take an agent to Career Level 19. 2. Level up; go to the Review step of the Level 20 window.
- Expected: at 20 there is no next level (Table 1.3, p29); `languages/en.json` already holds "Career Level 20 is the
  highest." (its `maxLevel` key).
- Got: the Before/After table ends "The next level needs — XP." Afterwards the sheet hides Level up altogether
  (`module/sheets/AgentSheet.js:1760`), which is fine, so the max-level words never show anywhere.
- Evidence: `.smoke/live/s/p3-levels/b1-16-20.txt` (Level 20's "review").
- Fixed on claude/zealous-bohr-xgb60d (d25ee56): Review shows levelRefusals.maxLevel at 20; smoke: builder, not yet run.

### F-014 · S3 · rules · Level window, vitality — a player may type the level's vitality instead of rolling
- Core and client: v14, player
- Steps: 1. Level up; Class step. 2. Next to "Roll d8", type 8 into "Vitality this level".
- Expected: each level after the first rolls the class's vitality die (p61); if typing is meant for players rolling real
  dice, the GC should see what was entered.
- Got: the field is an ordinary number input (`system.advancement.N.vitality`, min 0, max the die's top face): 8 is kept
  (99 is cut to 8), nothing marks it as typed, and no roll card is posted. The Roll button's card is the only record a
  roll was made.
- Evidence: `.smoke/live/s/p3-levels/out/*-21-vit-field.json`; `.smoke/live/c/p3/21-vit-field.js`.
- Fixed on claude/zealous-bohr-xgb60d (b100600): In the level window a player only rolls (once, on the chat log); the number field is the GC's; smoke: builder, layout, not yet run.

### F-016 · S4 · ux · Mission Ledger — an agent made while it's open isn't listed
- Core and client: v14, GC
- Steps: 1. Game Control, Mission page, "Mission ledger". 2. With it open, a player finishes a new agent (or the GC
  creates one). 3. Look at the Rewards table.
- Expected: the new agent appears, ready for XP and rewards.
- Got: the table keeps its old rows (5 before, 5 after; "Ledger Newcomer" missing) until the window is redrawn by
  something else or closed and reopened. A GC paying out right after a new player joins would leave them out without
  noticing.
- Evidence: `.smoke/live/s/p3-levels/out/*-61-ledger-who.json`, `*-63-ledger-stale.json`; `.smoke/live/c/p3/63-ledger-stale.js`.
- Fixed on claude/zealous-bohr-xgb60d (d25ee56): ledger redraws on createActor/deleteActor; smoke: gc, not yet run.

### F-017 · S3 · bug · Career, Undo this level — the level's class ability choice stays
- Core and client: v14, player
- Steps: 1. An agent at Career Level 20 whose 20th level was Wheelman 5 (its Crash Course chose "A Chase feat", the
  second time: Wheelman 3 had chosen once). 2. Career tab, "Undo this level", Yes.
- Expected: the dialog says "Feats, focuses, proficiencies and Interests it gave stay on the sheet: remove the ones the
  warnings name." At Wheelman 4 only one Crash Course has been gained, so one pick is due, the feat allowance drops by
  one, and a warning names the feat now over.
- Got: the Wheelman class keeps both Crash Course picks (`system.picks` length 2), the allowance reads "Crash Course 1/2"
  and feats 15/15 at Level 19 as at 20, and no warning names a feat. Taking Level 20 again doesn't ask the Crash Course
  choice (it's already there). The derived numbers do come back exactly (vitality, saves, Defense, Initiative, ranks,
  Wealth flagged). Seen on two undos.
- Evidence: `.smoke/live/s/p3-levels/out/*-70-undo.json`, `*-71-undo-feats.json`, `*-73-undo-again.json`;
  `.smoke/live/c/p3/73-undo-again.js`.
- Fixed on claude/zealous-bohr-xgb60d (6367cd8): Undo trims the class's picks to the level below (picksAtLevel); smoke: agent, not yet run.

### F-018 · S4 · bug · Test macros — the Level 5 test agents all start with warnings
- Core and client: v14, GC
- Steps: 1. Run the "(TEST ONLY) Level 5 Agents" macro (as `tests/foundry/test-macros.smoke.js` runs it).
- Expected: twelve ready Level 5 agents a GC can hand to testers; the macros ship in every release (`CLAUDE.md`).
- Got: "Built 12 of 12 Level 5 agents", but every one has warnings on its sheet: all 12 "More mission picks are spent
  than the N the classes and Charisma allow." with "The mission's gear restrictions take 1 picks (Table 7.8)"; and,
  varying by agent, open class ability choices (Networks, Ph.D., Versatility ×4, Fight On, Crash Course), "A class
  ability's feat isn't taken yet: Flawless Identity / Daredevil", an origin focus not ticked. McGunz is also
  "Overencumbered!" with more weapon proficiencies than allowed (his arsenal is the point of him). The macro also logs
  F-008's deprecation 15 times.
- Evidence: `.smoke/live/s/p4-sheets/out/*-00-stage.json`.
- Fixed on claude/zealous-bohr-xgb60d (6367cd8): macro fills ability picks, named feats, origin focuses, leaves the restricted pick; McGunz's load and proficiencies left as his point; smoke: test-macros, not yet run.

### F-019 · S2 · rules · Career tab — a player can re-roll a past level's vitality at will
- Core and client: v14, player (owner), sheet not in edit mode
- Steps: 1. Open your Level 5 agent's sheet, Career tab. 2. In the Career Levels table, press the die button ("Roll
  d10") on Level 2's row. 3. Press it again.
- Expected: each level's vitality is rolled once, when it's gained (p61); changing it afterwards is the GC's call.
- Got: every press re-rolls that level's vitality and writes it at once, with no question and no limit: Jasmine Grant's
  Level 2 went 4 → 1 → 1 → 10 (maximum vitality 30 → 36), Pavel Castillo's 6 → 10 (43 → 47). Each press posts a public
  card ("Vitality for Explorer, Career Level 2": 10), so the GC can see it happen but not stop it; a player can roll
  until they like the result.
- Evidence: `.smoke/live/s/p4-sheets/out/*-12-revit.json`, `*-13-revit2.json`; `.smoke/live/c/p4/13-revit2.js`.
- Fixed on claude/zealous-bohr-xgb60d (b100600): On the Career tab a player rolls a level's vitality once and sees no number field; the GC may roll again or type; smoke: agent, layout, not yet run.

### F-020 · S4 · ux · Agent file, Career tab — at 720 px Level up covers the XP figures
- Core and client: v14, player; Modern agent sheet, both looks
- Steps: 1. An agent short of the next level's XP. 2. Career tab. 3. Narrow the sheet to 720 px (the rail becomes a strip).
- Expected: the band's parts stand apart and the greyed button's words can still be read.
- Got: the "Level up to 6" button sits over the end of "20,000 / 35,000" (the "35,000" runs under it), in paper and
  terminal alike. Disabled, its words are light blue on light blue (paper) or green on green (terminal), hard to read
  at any width.
- Evidence: `.smoke/live/s/p4-sheets/shots/s-career-paper-720.png`, `s-career-terminal-720.png`, `s-career-paper.png`.
- Fixed on claude/zealous-bohr-xgb60d (9308400): XP line min-width max-content; disabled primary button outlined, not faded; smoke: layout, not yet run.

### F-021 · S3 · rules · Agent file rail — the vitality meter goes below 0 and applies nothing
- Core and client: v14, player (owner)
- Steps: 1. Agent at 36/36 vitality. 2. Rail, Vitality: type "-40" and leave the field (or "=-3", or "=0").
- Expected: vitality stops at 0; at 0 the agent is fatigued; once no vitality is left, damage goes to wound points
  (p333). The plan's meter syntax ("+5", "-7", "=-3") is otherwise accepted, and "-7"/"+5"/"=20" work.
- Got: "-40" leaves vitality at -4/36 (damage 40), "=-3" at -3/36; wounds stay 10/10; no status or condition effect is
  added at 0 or below (`system.conditionEffects` all 0). Healing from there works. Seen twice. (Whether a damage card's
  Apply does better is phase 5's.)
- Evidence: `.smoke/live/s/p4-sheets/out/*-21-rail.json`, `*-22-meter-over.json`, `*-24-meter-zero2.json`;
  `shots/s01-meter-negative.png`.
- Fixed on claude/zealous-bohr-xgb60d (cacc173): typedHealth: vitality floors at 0, overflow to wounds; typedHealthConditions after a sheet submit; smoke: agent, not yet run.

### F-022 · S3 · bug · Weapons — off the map a dropped weapon can't be picked up, yet it attacks
- Core and client: v14, player (owner); the agent has no token on any scene
- Steps: 1. Agent file, Field tab: draw a weapon (its ready button), then "Drop" it. Its button now reads "On the
  ground: pick it up (half action)". 2. Press that: "Picking up the …: it must lie in the character's square." 3. Press
  the weapon's Attack, Roll.
- Expected: one rule or the other: a weapon on the ground is picked up before it's used, and off the map (no square)
  either the pick-up is allowed or the attack is refused too.
- Got: the attack dialog says "This weapon isn't in hand: drawing it first takes its own action", the pick-up note
  appears again, and the attack rolls anyway, spends a shot (6 → 5) and leaves the weapon "drawn". So the only way to
  get a dropped weapon back off the map is to attack with it; the Field tab's own pick-up never works. The row also
  shows "/6 shots" with the count missing while it lies on the ground. Seen with Jasmine Grant's and Pavel
  Castillo's Rugers.
- Evidence: `.smoke/live/s/p4-sheets/out/*-41-dropped.json`, `*-42-dropped-attack.json`, `*-43-drop-repro.json`;
  `.smoke/live/c/p4/43-drop-repro.js`.
- Fixed on claude/zealous-bohr-xgb60d (9c8d7c4): pick-up note only on the map; attack dialog says it's picked up first; the shots field holds its count (innerText misses an input's value); smoke: m67-weapons-in-hand, not yet run.

### F-023 · S3 · bug · Agent file — Limited ownership shows the whole file
- Core and client: v14, player who doesn't own the agent
- Steps: 1. GC sets Jasmine Grant's default ownership to Limited. 2. Jordan (not an owner) opens her from the Actors
  directory.
- Expected: Foundry's Limited level shows a limited view (name, picture, what the owner chooses to show); the full
  record is Observer's.
- Got: the full Modern agent file: vitality and wounds, Defense, Initiative, saves, action dice held, every attack with
  its bonus, every skill, the 12 pins, the Special Actions and the "2 things to fix · 1 note" warnings banner. It's
  identical to what Observer shows. Nothing can be rolled, edited or pinned at either level (right), and no error.
- Evidence: `.smoke/live/s/p4-sheets/shots/s09-nonowner-1.png` (Limited), `s09-nonowner-2.png` (Observer);
  `out/*-51-nonowner.json`.
- Fixed on claude/zealous-bohr-xgb60d (5af0dd9): At Limited ownership both agent sheets draw the same Limited view (name, picture, looks); smoke: agent, layout, not yet run.

### F-024 · S2 · bug · NPC file — Limited ownership shows a player the NPC's whole stat block
- Core and client: v14, player
- Steps: 1. GC sets the Hitman NPC's default ownership to Limited (a usual way to let players see an NPC's picture and
  name). 2. A player opens it from the Actors directory.
- Expected: Limited shows a limited view; the NPC's numbers are the GC's (the system even has a setting for how much
  of an NPC's health players see, phase 5).
- Got: the full Modern NPC file: vitality 27/27 and wounds 17/17, Defense 17, Initiative +7, saves, Melee +6 / Ranged
  +10, the GC die, every attribute and skill bonus, attacks, "Special NPC · Built at TL 6 · XP reward 75". Identical at
  Observer. Nothing can be rolled or changed (right), no error.
- Evidence: `.smoke/live/s/p4-sheets/shots/s11-npc-player-1.png`; `out/*-71-npc-player.json`.
- Related: F-023 (the same for agents).
- Fixed on claude/zealous-bohr-xgb60d (5af0dd9): At Limited ownership both NPC sheets draw a Limited view (name, picture, appearance) in place of the stat block; smoke: npc, layout, not yet run.

### F-025 · S4 · text · Check dialog and card — an unnamed −4, and "Takes 1 minutes"
- Core and client: v14, player
- Steps: 1. With a one-handed weapon drawn, open Medicine (First Aid) from the agent file. 2. Read the dialog's read-out.
  3. Roll; read the card.
- Expected: every modifier line names its source; the read-out's parts add up to its total.
- Got: the dialog ticks "Using only one hand" under Advanced by default (fine) but its read-out reads "Roll 1d20 + 8 ·
  Ranks +8 · Attribute +1 · Origin +2 · Kit +1": the listed parts make 12, the −4 isn't shown. The card's header says
  "One hand only (Hands-On): −4" but its modifier list calls it "Other −4". Separately, cards say "Takes 1 minutes",
  "Takes 1 half actions", "Takes 1 free actions", "Takes 1 full actions" (plural with 1). Everything else in 23 skills'
  cards added up exactly (total = die + named modifiers).
- Evidence: `.smoke/live/s/p4-sheets/out/*-80-check-look.json`, `*-82-medcard.json`, `*-83-all-skills.json`.
- Fixed on claude/zealous-bohr-xgb60d (1e53fda): dialog parts' modifiers named in the read-out, Hands-On/Remote named on the card, singular time units; smoke: check-tags, not yet run.

### F-026 · S3 · bug · Initiative — a player's sheet button can add the agent to the fight twice
- Core and client: v14, player (owner), combat created, not started
- Steps: 1. The agent is in the combat with no Initiative. 2. On the agent file's rail, press "Initiative".
- Expected: one Initiative check, one card, the tracker showing its total.
- Got (the fight's scene viewed by the GC but not activated, so the players' pages are elsewhere): a second, tokenless
  combatant for the agent ("Sofia Esposito" beside her token's "Ember"; "Priya Delacroix" beside "Copperhead") and two
  cards 17 ms apart, both "Initiative check", same speaker and author, different dice: Ember 14 + 8 = 22 then
  19 + 8 = 27; Copperhead 9 + 6 = 15 then 11 + 6 = 17. The turn order then held the agent twice (Sofia Esposito 27
  and Ember 22), so she would act twice a round. The same press by the GC (on Driftwood's sheet), a player's press on
  the tracker row's die, and the player's sheet press once the scene was activated (one card, 9 combatants stay 9) are
  all fine.
- Evidence: `.smoke/live/s/p5-combat/out/*-03-init-sam.json`, `*-04-init-jordan.json`, `*-05-initcards.json`,
  `*-06-init-gc.json`, `*-07b.json`.
- Suspect: the sheet calls `actor.rollInitiative({ createCombatants: true })` (`module/sheets/AgentSheet.js:1660`): on a
  client whose viewed scene holds none of the actor's tokens, core makes a new tokenless combatant and rolls both.
- Fixed on claude/zealous-bohr-xgb60d (dbc1ed0): createCombatants only when the actor has no combatant in game.combat; smoke: agent, not yet run.

### F-027 · S1 · bug · Agent tokens — no vision and Hostile by default, so players see a black map
- Core and client: v14, players; any agent, from the builder (B1's prototype token) or the test macro
- Steps: 1. A new scene (v14 makes it with token vision on). 2. Place the players' agents and activate the scene.
  3. Look from a player's page.
- Expected: a player sees through their agent's token; agents are the players' side.
- Got: every agent's prototype token has `sight.enabled: false` and `disposition: -1` (Hostile); only `actorLink` is set.
  The players' canvas is black (not even their own token is visible), and both get "There is no Token in this Scene
  which gives you visibility of the area." Core gives these defaults only to its own "character" type, which "agent"
  isn't, so a GC has to turn vision on and set Friendly on every agent by hand before the first scene works. For the
  rest of phase 5 the three agents' tokens were set to vision on and Friendly by hand.
- Also (phase 7): with the agent's token Hostile, a Hostile NPC counts as the agent's teammate. McGunz attacking the
  Bodyguard got "Flanking +2" ticked because the Hitman stood 4 squares off on the far side; it went away once
  McGunz's token was set Friendly (`.smoke/live/c/p7/51-gc-bleed.js`, first run in `s/p7-gear/out`).
- Evidence: `.smoke/live/s/p5-combat/shots/f01-sam-view.png`; `out/*-10-vision.json`; `.smoke/live/builds/B1-snoop.json`
  (`prototypeToken`).
- Fixed on claude/zealous-bohr-xgb60d (aea5b05): New agents' tokens see and stand Friendly; premades pack edited; a once-per-world migration for old agents' untouched tokens; smoke: migrations, not yet run.
### F-028 · S1 · bug · Damage, cover — the selected attacker becomes the cover and takes its own shot
- Core and client: v14, GC; a fight on a scene with walls
- Steps: 1. Select an NPC's token (as the GC does to act with it: here Thug 1, a standard NPC). 2. Target an agent
  behind a solid wall from it (total cover, p347). 3. Attack: the card says the cover takes the hit. 4. "Roll damage",
  then "Through the cover to Ember".
- Expected: the wall (scenery) makes its Damage save against the hit, and whatever gets through reaches the target
  (p347). Personal cover such as a hostage is someone between the shooter and the target, never the shooter.
- Got: two cards. "Hitting the cover … 6 damage stopped (26 against DC 13)": the wall stopped it all. And "Thug 1 is
  hurt — Shielding Sofia Esposito +6: Damage save 12 against DC 13, 1 failed … Now Dead": the shooter took the
  damage as the target's shield and died. The first time it was the Hitman (special NPC), selected while the GC looked
  at the targeting read-out: 27 → 20 vitality, and the damage card then reads "Applied to Sofia Esposito", who took
  nothing. Seen twice.
- Evidence: `.smoke/live/s/p5-combat/out/*-21-gc-through.json`, `*-22-hitman-hp.json`, `*-23-thug-repro.json`;
  `.smoke/live/c/p5/23-thug-repro.js`.
- Suspect: `applyThroughCover` (`module/chat/damage-card.js:422`) takes any controlled token other than the target as the
  shield ("A selected token is the cover instead, such as a hostage"), with no check that it isn't the attacker, and
  uses it even when the cover is scenery only.
- Fixed on claude/zealous-bohr-xgb60d (aea5b05): Through the cover never takes the attacker or target as the shield, nor any token when the cover is scenery alone; smoke: m142-combat, not yet run.

### F-029 · S3 · text · Attack card — against total cover it says "Hit" and "Missed" at once
- Core and client: v14, GC
- Steps: 1. The Hitman (Glock) attacks Ember, who stands behind a solid wall (total cover, +8), with a 15.
- Expected: p347: against total cover the attack must get through the cover before it can hit; the card should say
  that.
- Got: "Hit (Defense 19) Hit (it beat the target's Defense) Missed only because of cover: the cover takes the hit". The
  22 beat Defense 19, which already counts the cover's +8 (11 flat-footed + 8), so "missed only because of cover"
  reads as false; what happens is total cover's own rule. The damage card's "Through total cover" is right.
- Evidence: `.smoke/live/s/p5-combat/out/*-15-hitman-attack.json`, `*-16-card.json`, `*-19-readout.json`.
- Fixed on claude/zealous-bohr-xgb60d (ee650ea): total cover's own line on a hit, the miss-by-cover line only for a miss; smoke: combat, not yet run.
### F-030 · S4 · ux · Turn panel — not reopened after a reload mid-turn
- Core and client: v14, player; real defaults ("Turn panel opens" on)
- Steps: 1. On the player's turn the panel opens by itself ("Copperhead: your turn."). 2. Take a stance (Crouch).
  3. Reload the page (F5) while it's still that turn.
- Expected: the windows the turn had open come back (the plan's F-05).
- Got: the combat window pops out again and the turn, Initiative and the Crouched stance are intact, but the turn panel
  stays closed. It can be reopened by hand (the agent file's "Turn panel" button, or the tracker row's Fluid
  Initiative button), which a player may not know.
- Evidence: `.smoke/live/s/p5-combat/out/*-35-jordan-act.json`, `*-36-jordan-reload.json`, `*-37-panel-route.json`.- Also (2026-12-11, second session): a player who logs in during their own turn gets no panel either. The panel opens
  only as a turn starts (`turnPanelStep`, `module/rules/turn-panel.js:225`), so a turn that began before the page
  joined never opens it. Riley joined on Flint's turn: no panel until Alt+T.
  Evidence: `.smoke/live/s/p5b-combat/out/*-03-riley-turn.json`, `*-04-riley-altt.json`.
- Fixed on claude/zealous-bohr-xgb60d (c0b6c9e): turns under way taken at ready (takeTurnsUnderway), notice without sound; smoke: m153-turn, not yet run.

### F-031 · S2 · rules · Grapple — a character holding someone can still draw and fire a gun
- Core and client: v14, player (Riley, Flint holding the pinned Hitman)
- Steps: 1. Win a grapple so the target is held (or pinned). 2. On the holder's next turn, target another opponent and
  press Alt+A, or a weapon on the turn panel.
- Expected: in a grapple the only action besides free actions is the opposed grapple check (p359). The attack, and the
  draw before it, are refused.
- Got: an info line "Tobias Nakamura is in a grapple: the only action besides free actions is a grapple check.", then
  the pistol is drawn (half action) and the attack rolls and hits as usual (with "Out of melee −4"). Reloading in the
  hold is allowed the same way. The code only informs (`module/actions/attack/roll.js:748`), where other refusals
  return.
- Evidence: `.smoke/live/s/p5b-combat/out/*-84-riley-alta.json`, `*-85-riley-grap-attack2.json` ·
  `.smoke/live/c/p5b/84-riley-alta.js`
- Fixed on claude/zealous-bohr-xgb60d (ea7369d): Attacks (but the grapple and a feat's pinned Coup de Grace), draws, holsters and reloads are refused to a grapple participant before anything is drawn or spent; smoke: grapples, not yet run.

### F-032 · S3 · ux · Grapple — the GC, not the winning player, picks the grapple benefit
- Core and client: v14, player (Riley) and GC
- Steps: 1. A player's agent holds an NPC. 2. The player makes the grapple check from the target readout's Grapple and
  rolls on the card; the GC rolls for the NPC. 3. The GC presses Resolve.
- Expected: the winner gains 1 grapple benefit and chooses it (p359–360). With the winner's player logged in, they
  choose it on their own page.
- Got: "Flint: grapple benefit 1 of 1" (No benefit, Disarm, Draw weapon or item, Injure opponent, Grapple second
  opponent, Manipulate opponent's gear, Move, Mute, Pin, Sprawl opponent, Throw) opens on the GC's page; the player
  sees only the result ("Hitman is pinned."). Resolving runs on the GC's client (`module/actions/grapple.js:958`,
  `askBenefit`). Twice: once taken as "No benefit", once Pin.
- Evidence: `.smoke/live/s/p5b-combat/out/*-45-gc-grapple2.json`, `*-46-gc-grapple-pin.json`
- Fixed on claude/zealous-bohr-xgb60d (6fc5fbd): benefit asked through askAnswerer (BENEFIT_QUERY); only an offered answer is taken; smoke: queries, grapples, not yet run.

### F-033 · S3 · rules · Damage, standard NPCs — a hit's stress joins the same Damage save, so the DC counts it twice
- Core and client: v14, GC
- Steps: 1. Hit a fresh standard NPC (a Thug) with a flamethrower for 10 fire. 2. Apply.
- Expected: the Damage save is against 10 + ½ the scene's damage (p333–334): DC 15 for this 10. Fire's stress comes
  with each Damage save against fire (p339); stress on a standard character knocks out rather than kills (p334).
- Got: "+20 (20 this scene): Damage save 15 against DC 20, 1 failed … Now Dead". The 10 stress is added to the 10
  fire before the one save, at the fire's type, so the DC rises by 5 and the failure kills. The same with a frag
  grenade: a 12-point ring became "+19 (19 this scene)" (explosive stress, a quarter plus 1d4). `planStandardHit`
  sums `damage + bruise + stress` into one `damageSave` (`module/rules/hits.js:876–886`).
- Evidence: `.smoke/live/s/p5b-combat/out/*-58-gc-flame-dmg.json`, `*-59-why20.json`, `*-65-gc-blast-apply.json`
- Also seen (basicCombat): a sneak attack's 1 stress (p341) is folded into the damage card's hurt line: "+14" for 13
  rolled, "+17" for 16, with no word of stress (the covert tree saw it on five knife hits; `.smoke/live/c/p10-basic/`,
  see its ledger).
- Fixed on claude/zealous-bohr-xgb60d (6c95082): stress saved separately after the hit's own Damage save; smoke: combat, not yet run.
### F-034 · S3 · bug · Stand off — offered to an unconscious agent's player
- Core and client: v14, player (Casey, Tumbler unconscious) and GC
- Steps: 1. An agent is unconscious (0 wounds, or the status). 2. An NPC adjacent to them attacks them.
- Expected: a Stand off is a free action the target takes before the attack check (p363); an unconscious character
  takes no actions (p340), so nothing is asked and the attack goes straight on.
- Got: the player's page asks "Stand off: Thug 6 attacks Isaac Esposito with Unarmed. Spend 1 action die and 5
  Initiative on a Reflex save (DC 14) to force a stand off?" and the GC's attack waits ("Waiting for Tumbler's player
  to decide on a stand off."). Twice: at 0 wounds (fatigued, unconscious) and with the status set by hand.
- Evidence: `.smoke/live/s/p5b-combat/shots/f01b-standoff-unconscious.png`, `out/*-71-casey-look.json`,
  `*-150-casey-standoff.json`
- Fixed on claude/zealous-bohr-xgb60d (56513e9): canStandOff takes unable (conditionEffects.noActions); smoke: queries, not yet run.

### F-035 · S3 · rules · Anticipate — rolled against an opponent the character can't see
- Core and client: v14, player
- Steps: 1. Target an NPC behind a wall (no line of sight; the "sight" map reading is on by default). 2. Press
  Anticipate on the turn panel, then Diversion.
- Expected: Anticipate's Sense Motive check has the Vision tag (p356): it needs the character to see the opponent, or
  takes the blinded penalties (p103, p340).
- Got: Anticipate rolls with no penalty and "Succeeds against DC 14"; Diversion against the same target is refused ("A
  Diversion needs you and Thug 8 to see each other."). Twice (Flint at the Hitman, Tumbler at Thug 8).
- Evidence: `.smoke/live/s/p5b-combat/out/*-05-riley-prepare.json`, `*-146-casey-repros.json`
- Fixed on claude/zealous-bohr-xgb60d (9f3dd54): effectsAiming blinds an aimed check at someone outOfSight on the map; Anticipate passes aimedAt; smoke: map-reading, not yet run.

### F-036 · S3 · bug · Cheat fate — the NPC escapes but stays in the grapple
- Core and client: v14, GC
- Steps: 1. An agent pins a special NPC. 2. The GC presses the NPC's Cheat fate (4 of the GC's dice).
- Expected: the NPC leaves the scene and the fight; any hold on it ends, as when its token is deleted (p359).
- Got: the token is hidden and marked defeated, but the NPC keeps held and pinned, and the agent still "holds" it and
  stays vulnerable through End scene; the agent is left in a grapple with no one there (and under F-031 can still
  act). Cheat fate hides the token, so the hold's clean-up on token deletion (`module/actions/grapple.js` onTokenDeleted)
  never runs. Seen once (it needs 4 of the GC's dice); the cause is plain in the state.
- Evidence: `.smoke/live/s/p5b-combat/out/*-132-gc-npc-play.json`, `*-133-after-cheat.json`, `*-142-gc-endscene.json`
- Fixed on claude/zealous-bohr-xgb60d (fadef12): endHoldsOf on Cheat fate; smoke: grapples, not yet run.

### F-037 · S3 · rules · Vehicles — Speed up works with no driver, or a dying one
- Core and client: v14, GC
- Steps: 1. On a vehicle sheet, Clear the driver (or have the driver dying). 2. Press Speed up.
- Expected: a vehicle's speed changes only by its driver's actions (p289–293); with no one able to drive, Speed up is
  refused.
- Got: "Car, mid-size sedan speeds up by 22 MPH, to 49 MPH" with no driver, and by 27 MPH with its driver dying.
  `accelerateVehicle` (`module/actions/vehicles.js:359`) never reads the driver.
- Evidence: `.smoke/live/s/p5b-combat/out/*-129-gc-drive.json`, `*-130-gc-drive2.json`
- Fixed on claude/zealous-bohr-xgb60d (01d8fed): accelerateVehicle refuses with no driver or one who can't act; smoke: m121-vehicles, not yet run.

### F-038 · S3 · bug · Medicine — a failed First Aid leaves the medic Concentrating for the fight
- Core and client: v14, GC
- Steps: 1. An agent with a First Aid Kit rolls Medicine/First Aid on a patient and fails. 2. Later the medic is hurt.
- Expected: a failed check has nothing to keep going; concentration ends when the character is knocked out (p340).
- Got: the medic gains "Concentrating" from the failed check and keeps it; every hit after posts "concentration is
  interrupted. A Resolve/Concentration check (DC 59) keeps the work going.", and again at DC 63 and 64 while the medic
  is dying and unconscious.
- Evidence: `.smoke/live/s/p5b-combat/out/*-100-gc-apply-sel.json`, `*-101-crit-inj.json`, `*-102-conc-src.json`,
  `*-105-apply9.json`
- Fixed on claude/zealous-bohr-xgb60d (7fe6124): no concentrating status on a failed check; noActions ends it with no prompt; smoke: m141-checks, not yet run.

### F-039 · S3 · rules · Attacks — beyond a weapon's maximum range the attack still rolls
- Core and client: v14, player and GC
- Steps: 1. Target an NPC past the weapon's maximum range (a throwing knife at 80 ft.; a frag grenade under a heavy
  load). 2. Roll.
- Expected: past its maximum range a weapon "cannot be used effectively" (p341): the attack is refused, or at least the
  dialog says it can't hit.
- Got: "The target is beyond the weapon's maximum range." as a warning, then the roll goes on with the range penalty
  (−14, −10) and can hit; a grenade that misses deviates as usual. Three times. `module/actions/attack/roll.js:935`
  warns and carries on.
- Evidence: `.smoke/live/s/p5b-combat/out/*-50-casey-bounce.json`, `*-52-casey-move-throw.json`, `*-61-gc-grenade.json`
- Fixed on claude/zealous-bohr-xgb60d (298a5dc): out of max range: player refused, GC warned and may go on; smoke: queries, not yet run.

### F-040 · S4 · ux · Turn panel — stale after changes: new weapons missing, a dead target still aimed at, open after the combat is deleted
- Core and client: v14, player and GC
- Steps and got: (a) the GC gives an agent a weapon while its player's panel is open: the panel doesn't list it until
  closed and reopened (twice: five weapons, then a machete). (b) Aim at an NPC, kill it: the panel keeps "Aiming at
  Thug 1." for the rest of the fight. (c) The GC deletes the combat mid-round: every open turn panel stays (three on the
  GC's page, one on each player's), still showing the gone fight's count; its buttons do nothing, silently.
- Evidence: `.smoke/live/s/p5b-combat/out/*-17-riley-m4.json`, `*-18-riley-panel-weapons.json`, `*-148-casey-panel-items.json`,
  `*-83-riley-r2.json`, `*-139-gc-delete-combat.json`, `*-141-riley-stale-panel.json`, `shots/f05-stale-panel.png`
- Fixed on claude/zealous-bohr-xgb60d (2238961): panel re-renders on create/deleteItem and any effect in its fight; aim at the dead hidden; closes on deleteCombat; smoke: m153-turn, not yet run.

### F-041 · S4 · bug · NPC stat block — the round trip changes the NPC
- Core and client: v14, GC
- Steps: 1. The Hitman's Build tab, Copy stat block. 2. A new NPC, Import stat block, paste.
- Expected: the copy brings back the same NPC (the stat block reads "Special NPC — 75 XP").
- Got: everything matches but the new NPC is marked a group type (the default for a new NPC: "starts with a vehicle and
  may take group qualities"), its XP adjustment is 0 not −1 (76 XP and 304 a mission instead of 75 and 300), its
  Damage save grade is the default 5 (the special NPC's stat block has none), and its source is empty.
- Evidence: `.smoke/live/s/p5b-combat/out/*-134-gc-promote-statblock.json`, `*-135-diff-import.json`, `*-136-statblock-text.json`
- Fixed on claude/zealous-bohr-xgb60d (656cab7): group/adjustment fitted to printed XP; uncounted grades to 1; source left empty (block has none); smoke: npc, not yet run.

### F-042 · S4 · text · Cards — three lines that don't say why
- Core and client: v14, GC
- (a) After a critical, "Half to selected" posts "Damage save 28 against DC 15, 1 failed": made by 13, yet failed, with
  no word that the critical's die is an automatic failure (p333). (b) The round's end shows "Longbow: 4 → 14 (+10).
  Reeling and flat-footed." for a −10 round that took the count below 0 and reeling's +20 (p326); "(+10)" reads as a
  bonus. (c) A thrown weapon's "Range −10" under a heavy load gives no hint that the load shortened the increment
  (Table 4.4, p220).
- Evidence: `.smoke/live/s/p5b-combat/out/*-90-gc-half.json`, `*-96-gc-advance2.json`, `*-62-gc-gren-dist.json`
- Fixed on claude/zealous-bohr-xgb60d (86157db): critical's failed saves named; reeling's fall and +20 rise; load named on the throw's range penalty; smoke: combat, not yet run.

### F-043 · S4 · ux · Chat — the round's end said twice, and the dead in a blast
- Core and client: v14, all pages
- (a) Each round's end posts one summary card ("End of round 1 Tumbler: 21 → 11 (−10). Flint: 21 → 24 (+3). …") and
  then a card for each character repeating their line. (b) A blast lists, rolls saves for and "hurts" NPCs already dead
  ("Thug 3: +19 (19 this scene): Damage save 17 against DC 19, 1 failed"); their earlier damage shows as cleared, since a
  failed save clears it (p334).
- Evidence: `.smoke/live/s/p5b-combat/out/*-81-gc-alte.json`, `*-65-gc-blast-apply.json`
- Fixed on claude/zealous-bohr-xgb60d (513b64c): GC's chat hides players' own round lines; dead left out of blasts; smoke: queries, areas, not yet run.

### F-044 · S3 · bug · Conflicts, new chase — a vehicle's stored driver joins the conflict unasked, and rolls for it
- Core and client: v14, GC (and the driver's player)
- Steps: 1. The sedan's sheet names Gideon Reyes (Sam's agent) as its driver, as the test macro leaves it. 2. Game
  Control, Create Dramatic Conflict, Chase; Predator: the Hitman and the sedan; Prey: Hugo Lindqvist (also Sam's) and the
  motorcycle. 3. Start.
- Expected: the side holds whom the GC put on it. A driver from outside the side is at least asked about, as the "what
  are they using?" dialog asks when the vehicle has no driver ("Who drives": the side's own characters).
- Got: the dialog asks only about the Prey's motorcycle. The Predator's side becomes "Car, mid-size sedan, Hitman,
  Gideon Reyes", Gideon rolls for it and the Hitman, whom the GC chose, is only a helper; the side's label still reads
  "Car, mid-size sedan, Hitman". Sam then holds both sides' hands and both Concede buttons. With the sedan's driver
  cleared first, the dialog asks "Who drives" and offers the Hitman.
- Again in D-08: Sanjay Sorensen (Jordan) put in the sedan whose sheet names Hugo Lindqvist (Sam) as driver. The dialog
  showed "Driver" with Hugo first and chosen; on Start Hugo joined the Prey's side as its roller, Sanjay became a
  helper, and the mismatched-chase card read "Roll for Hugo Lindqvist", so Sam rolled Jordan's chase.
- Evidence: `.smoke/live/c/p6/03-gc-chase-start.js`, `.smoke/live/s/p6-conflicts/out/*-06-sides.json`, `*-07-sam-look.json`,
  `*-131-gc-chase-quick2.json`, `*-132-sides.json`
- Fixed on claude/zealous-bohr-xgb60d (29dc911): outside driver asked about; side's own first, outsider a marked choice; smoke: m200-using, layout, not yet run.

### F-045 · S3 · bug · Conflicts, check dialog — the read-out leaves out the conflict's modifier that the card adds
- Core and client: v14, GC and player
- Steps: 1. A chase round revealed: the Hitman's Redline (+2) on the faster motorcycle (Top MPH bonus +6, Table 6.1,
  p366). 2. The tracker's Roll for the Predator.
- Expected: the dialog's Roll line, the card and the tracker agree (+16: ranks 4, Dexterity 4, conflict 8).
- Got: the dialog reads "1d20 + 8 Ranks +4 · Attribute +4", Modifier 0; the card reads "12 +16 = 28 … Dramatic Conflict
  +8". The same for a player: Hugo's dialog "1d20 + 4", his card "+2" with "Dramatic Conflict −2". The tracker's face-off
  shows the conflict part only ("Strategy +2, Fastest vehicle +6, Total +8"), so no one place shows the whole bonus
  before the roll. Every conflict roll with a Strategy or situation modifier does this.
- Evidence: `.smoke/live/s/p6-conflicts/shots/d01-gc-rolldialog.png`, `out/*-16-gc-roll.json`, `*-17-sam-roll.json`
- Fixed on claude/zealous-bohr-xgb60d (6f94a4c): the dialog's preview counts the conflict's modifier; smoke: conflict, not yet run.

### F-047 · S3 · rules · Conflicts, new hack — "No computer" leaves the computer-gated Strategies open
- Core and client: v14, GC
- Steps: 1. Create a Hacking conflict between two characters with no computer item. 2. The "what are they using?" dialog
  opens on "No computer" for both; Start.
- Expected: with no computer, a Strategy needing "Computer Power Rating 7+" (Table 6.7, p374) can't be chosen, and the
  round's length can't use Power Ratings that don't exist. (A hack is made with a computer, p373.)
- Got: both sides' Power Rating is stored as unknown, so 'L337 Moves and Magic Bullet show as "can't be checked" and stay
  open; 'L337 Moves is even ribboned "Best modifier". The round runs at ×1. With "A computer with no item" and a rating
  typed in, everything follows the rating as it should (45 minutes at Lead 5 for 4 against 5).
- (b) With Internal Access the invader isn't asked about a computer at all. P374 gives a terminal on the target system
  that system's Power Rating − 2 (minimum 1). Got: the Crime Lord's computer stays unknown, so his 7+ Strategies stay
  open ('L337 Moves, and Magic Bullet ribboned "Best modifier"), while the round's length treats it as 0: Lead 4,
  Internal, 1 minute, came out 3 minutes (×3, "Prey +3") against Ingrid's rating 3; a terminal at 1 gives ×2.
- Evidence: `.smoke/live/c/p6/43-gc-hack.js`, `.smoke/live/s/p6-conflicts/out/*-44-gc-hack-using.json`, `*-45-raw-sides.json`,
  `*-150-gc-hack-quick.json`, `*-151-gc-quickdlg.json`
- Fixed on claude/zealous-bohr-xgb60d (3e66fe2): no computer reads 0 (flat side stays unknown); Internal Access with none uses the terminal (system − 2, min 1); smoke: m159-conflicts, not yet run.

### F-048 · S2 · bug · Conflicts, Intel — nothing opens the Intel window any more
- Core and client: v14, GC and players
- Steps: 1. Win an infiltration (or a hack, or take Reconnaissance). 2. Look for the Intel window that lists what each
  side knows, the lasting effects and the log (`docs/rules/dramatic-conflicts.md`, "Intel").
- Expected: a way to open it, for the GC and for each player (who reads what their own characters know).
- Got: no button, menu entry or API opens `module/apps/IntelApp.js`; nothing imports it. M199 (`e5d12696`) removed the
  tracker's `openIntel` button, its only door. What was learned reaches chat as a whisper ("Intel on Isolated Cell …"),
  but the window's tools are out of reach: the core commands of a system a hacker won ("owns the system and may use its
  core commands at will", p376), Free Time's late-return Bluff, restoring altered memories, the GC's own reveals and
  notes, Forget, and every lasting effect (back doors, silhouettes, access points). Game Control's Intel page holds the
  briefings only. The system still points there: refusing a barred conflict it warns "The GC can lift the bar in the
  Intel window." (D-09, D-13b), and a Slip the GC writes down goes to the window's log.
- Evidence: `git show e5d12696 -- module/apps/ConflictTracker.js` (the removed import and action);
  `.smoke/live/s/p6-conflicts/out/*-77-gc-intel.json`
- Fixed on claude/zealous-bohr-xgb60d (37a7a0b): An Intel button on the conflict board (beside the guide's ?) and on Game Control's Intel files page opens the Intel window; the Token tools' Intel button (spycraft.js) already did, for every user; smoke: m162-record, layout, not yet run.

### F-046 · S4 · text · Conflicts — words across the conflict window and its cards
- Core and client: v14, GC and players; seen in D-01 to D-16
- (a) "(s)" plurals everywhere: "1 round(s)", "0 second(s)", "4 hour(s)", "1 day(s)", "Choose 5 Advantage(s)",
  "Fuel used: 0 minute(s)", "learns 1 thing(s)", "1 clue(s) or secret(s)".
- (b) Times: elapsed "45.8 minute(s)" and "125 minute(s)"; a hack's presence "at least 22.5 minute(s)", where p373 says
  half the round, rounded down (the 7.5-round case does round down, to 3 rounds).
- (c) "Next round due: 0000-01-01 04:00:12": a year-0 date with seconds.
- (d) Every face-off (chase, hack, interrogation) and the sheet's Strategies window show "Cover identity Power Ratings:
  2", which only matters where Shred or Fade can touch a cover.
- (e) Hugo's Drive check for the sedan is headed with his "Standard Watercraft" focus, and its −4 untrained penalty
  (Table 4.71) reads only "Car, mid-size sedan −4" (the rule's own text says "untrained").
- (f) Grammar: "Hitman get a half-action surprise round", "Cyborg move in on the Prey"; "a penalty of up to -18" with a
  hyphen where every other number uses "−".
- (g) A manhunt's record says "What turned it: Lead ×10: The Lead moves 5", adding two rounds' picks as one (each
  round's ×5 moved 3), and leaves out the Keep tabs reset to 1.
- (h) Steal a Site benefit asks which Site in a dialog titled "Raid" (another Advantage's name).
- (i) A quick version's check: the call to action says "Waiting on the checks the Advantages called for", the player's
  notification "An Advantage calls for a check from you", and settling it posts "Round 1: Strategies revealed … Checks
  to make Gideon Reyes (Predator) gets nothing.".
- (j) After a manhunt is called off for publicity, starting another with that hunter is refused with "The Prey held out
  last time, so this Predator can't try again this mission." (the reason is the publicity, p385, and any Prey).
- (k) A seduction won against a villain (or an agent) Prey: the ending card says the disposition "becomes Helpful" (or
  "Adversarial and can't rise"); the change it brings is "a personal shift for the scene (p460)".
- (l) The using dialog puts Sanjay "in" his recon drone by default (a vehicle he flies, not one he rides); the sheet's
  Strategies window opens on "On foot" for Hugo, who was driving the motorcycle.
- (m) A parting Crisis card's line reads "Bodyguard: —, Waiting" before the roll and "Bodyguard: —, failed" after.
- Evidence: `.smoke/live/s/p6-conflicts/out/` (the commands named in the ledger's D- lines)
- Fixed on claude/zealous-bohr-xgb60d (01336d8): (a)-(d), (f), (h), (j) fixed; (e), (g), (i), (k), (l), (m) left open; smoke: conflict, m161-start, m50-conflicts, layout, not yet run.
- Fixed on claude/zealous-bohr-xgb60d (318b44d, 8681e9a, 00b4e56, 273a292, 99c6e4e, 2b2a874): (e) the vehicle's focus and a named untrained penalty; (g) each round's picks apart, Keep tabs' reset recorded; (i) the quick version's check called its own, on its own card; (k) a personal shift named for a player character or villain Prey; (l) a drone isn't its pilot's ride, and Strategies open on the agent's vehicle; (m) chase-check lines in words; smoke: m44-vehicles, m123-endings, m60-closing, m162-record, layout, not yet run.

### F-049 · S3 · bug · Conflicts, the GC's Lead buttons — the Lead set to the goal ends nothing
- Core and client: v14, GC
- Steps: 1. A running interrogation at Lead 1, step "Outside actions". 2. The board's Lead − button: Lead 0. 3. Next round.
- Expected: at 0 (or 10) the conflict ends with that side winning (p365), or the button stops at the goal.
- Got: the board shows Lead 0 and still offers Next round; pressing it starts round 4 at Lead 0, with hands to pick
  from. Only the drawer's End finishes it. The same holds for the seduction nudged to 1 and 9.
- Evidence: `.smoke/live/s/p6-conflicts/out/*-96-gc-nudge.json`, `*-41-gc-ending.json`, `*-35-gc-next.json` (D-05)
- Fixed on claude/zealous-bohr-xgb60d (723a5ed): the GC's Lead nudge to 0 or 10 ends the conflict for that side (p365); smoke: conflict, not yet run.

### F-050 · S4 · bug · Check dialog — the odds ignore the result cap
- Core and client: v14, player
- Steps: 1. Riley's Nadia (untrained in Sense Motive, cap 15, Wis +1) makes a Crisis check against DC 21.
- Expected: the dialog's chance is 0%: even a natural 20 gives 21, capped to 15 (p90; her threat range is 20 alone, so
  the cap holds). It failed at 15, capped.
- Got: "Roll 1d20 + 1 Attribute +1 5% against DC 21".
- Evidence: `.smoke/live/s/p6-conflicts/out/*-102-riley-prompt.json`
- Fixed on claude/zealous-bohr-xgb60d (63f268e): the dialog's odds and a taken result hold to the result cap; a threat still lifts it, so Nadia's natural 20 reads 5% (see Questions); smoke: rolls, not yet run.

### F-051 · S3 · text · Conflicts, mismatched chase — the card shows a raw localization key
- Core and client: v14, GC and players
- Steps: 1. A chase settled the quick way between a character on foot and one in a car (mismatched, p367).
- Got: the card's lines read "Athletics (spycraft.attributesAbbr.undefined)" and "Drive
  (spycraft.attributesAbbr.undefined)" until it's resolved.
- Evidence: `.smoke/live/s/p6-conflicts/out/*-131-gc-chase-quick2.json`, `shots/card-I8CA-Gam.png`
- Fixed on claude/zealous-bohr-xgb60d (532cb4c): the contest card names the check's attribute (its row's first); labels with no attribute drop the brackets; smoke: m60-closing, not yet run.

### F-052 · S3 · rules · Conflicts, hacking — a back door follows the hacker to another system of the same organization
- Core and client: v14, player
- Steps: 1. Greta hacks the Crime Lord (a computer with no item, Security 5) and leaves a back door at Lead 1 (D-03).
  2. A new hack: Greta against the Bodyguard (a computer with no item, rating 4, Security 3).
- Expected: the back door opens only the system it was put in (p371, p375); this hack starts at the Bodyguard's
  Security, 3.
- Got: "A back door from an earlier hack, at Lead 1." and a starting Lead of 2. With no computer item named, a hack's
  system is keyed by the Prey's organization (`systemKey`, `module/actions/conflict/reading.js:161`), and both NPCs
  belong to the Isolated Cell, so every item-less system of that organization counts as one.
- Evidence: `.smoke/live/s/p6-conflicts/out/*-156-casey-concede.json` (its board facts), `*-57-gc-hack-end.json`
- Fixed on claude/zealous-bohr-xgb60d (13f635c): with no computer item, a hack's system is keyed by the Prey's roller before the organization; smoke: intel, not yet run.

### F-053 · S3 · bug · Conflicts, Undo — no Undo after a player's Advantages deal stress
- Core and client: v14, GC (after a player's step)
- Steps: 1. A player wins a round and applies Stress Advantages (Riley ×4 in D-05, Jordan ×2 in D-16).
  2. Look at the GC's board.
- Expected: "Undo last step", as after Lead Advantages (D-01) and a player's Reconnaissance (D-04); stress is one of the
  leftovers the Undo dialog says it won't take back (`LEFTOVERS`, `module/rules/conflict-record.js`).
- Got: the board offers no Undo; the GC's Undo command finds none ("no undo").
- Evidence: `.smoke/live/s/p6-conflicts/out/*-18-gc-state.json` (after `86-riley-adv-stress`), `*-200-gc-undo.json`
- Fixed on claude/zealous-bohr-xgb60d (b703e75): Undo kept even when a step fails after saving the conflict; cause not confirmed without Foundry, the smoke tests (GC and player Stress Advantages) will show if more is wrong; smoke: m162-record, queries, not yet run.

### F-054 · S3 · bug · Conflicts, two players on a side — one player rolls the other's agent's check
- Core and client: v14, player
- Steps: 1. An interrogation with Gideon Reyes (Sam) and Rosa Grant (Jordan) as the Predator; Gideon rolls, Rosa helps.
  2. Round 2, before Sam rolls, Jordan presses the side's Roll on his own page.
- Expected: the leader's owner rolls the leader's check (Jordan has Help and Sit out for Rosa).
- Got: Jordan's page shows Roll for the side; pressing it rolls Gideon's Intimidate (Gideon's Wis +2, the card is
  Gideon's) and counts as the side's roll. Jordan is then told "Your helpers can roll to help the leader."
- Evidence: `.smoke/live/s/p6-conflicts/out/*-196-jordan-help.json` (round 1 buttons), `*-202-jordan-leader-roll.json`
- Fixed on claude/zealous-bohr-xgb60d (0198428): the side's Roll and Twists only for the GC and the leader's owner; rollForSide refuses others; smoke: queries, not yet run.

### F-055 · S4 · ux · Conflicts, two players on a side — teammates can't see the side's pick
- Core and client: v14, players
- Steps: 1. Sam picks Waiting Game for the shared side. 2. Jordan opens his window, then picks Goad.
- Got: Jordan sees only "Picked by Sam (test)", not which card; his pick replaces Sam's without a word, and Sam's mark
  disappears when Jordan picks. Players on one side can't agree a Strategy in the window.
- Evidence: `.smoke/live/s/p6-conflicts/out/*-191-sam-pick16.json`, `*-192-jordan-pick16.json`, `*-193-jordan-look16.json`
- Fixed on claude/zealous-bohr-xgb60d (d6ea088): teammates are sent the side's pick, marked 'Picked by {user}'; picking over it asks first; smoke: queries, layout, not yet run.

### F-056 · S3 · rules · Gear picks — the gear restriction's pick isn't held to by the picker or the Signature kit
- Core and client: v14, player
- Steps: 1. The test macro's mission carries "−1 pick (player's choice)" (Table 7.8). Greta Laurent: class picks 1R, 1S
  and 2 Charisma picks, so 3 after the restriction (the panel says "0 of 3 picks spent"). 2. In the Intel Phase window's
  Pick gear, take a Security, a Resource, a Gadget and a Tradecraft item at Caliber I. 3. Ash Corbin (Retired Hitman
  archetype, 1W, so 0 after the restriction): Gear tab, Signature kit.
- Expected: the restriction takes a pick (p437, Table 7.8); the picker refuses a pick once the total is spent, as it
  refuses one when a category's room is gone.
- Got: the 4th pick goes in with "Take it as a mission pick"; then "4 of 3 picks spent" and the warning "More mission
  picks are spent than the 3 the classes and Charisma allow." The kit takes a Kel-Tec P3AT ("Took 1 item(s)"), leaving
  "1 over" and "…than the 0 the classes and Charisma allow."
- Evidence: `.smoke/live/c/p7/07-sam-picks.js`, `11-riley-kit.js`; `.smoke/live/s/p7-gear/shots/11-kit.png`
- Suspect: `module/apps/intel-phase/mission-gear-host.js` `roomIn` uses `pickRoom(picks, category)`, which counts each
  category's own room, not the total the restriction lowers; `applyMissionKit` (`module/actions/archetypes.js`) the same.
- Fixed on claude/zealous-bohr-xgb60d (c172430): pickRoom capped by the picks left in all; planMissionKit takes no more than that total; smoke: m127-intel-phase, not yet run.

### F-057 · S4 · ux · Gear picker — a held resource shows as held at every Caliber
- Core and client: v14, player
- Steps: 1. Intel Phase, Greta's Pick gear, Resources, search "Smuggling" (one row per Caliber). 2. Mission pick on the
  Caliber I row.
- Expected: only the Caliber I row reads as taken.
- Got: all five rows (I–V) turn to the pressed "Put it back"; pressing it on the Caliber III row puts back the Caliber I
  item. The rows come in the order II, V, I, IV, III. Rows above the mission's Caliber carry a "No room" badge though
  their tooltip says "It's above Caliber I".
- Evidence: `.smoke/live/s/p7-gear/shots/47-rows.png` · `.smoke/live/c/p7/47-sam-rows.js`, `06-sam-resources.js`
- Suspect: `module/rules/gear-picker.js` `heldKey(type, name)` keys a held item by type and name, not Caliber.
- Fixed on claude/zealous-bohr-xgb60d (ce556f5): held items matched by name and Caliber; rows in Caliber order; the badge names the reason; smoke: m127-intel-phase, builder, layout, not yet run.

### F-058 · S4 · text · Wealth — the Move Wealth card prints the new numbers on both sides
- Core and client: v14, player
- Steps: 1. Delia Reyes (Lifestyle 3, Possessions 3), Wealth tab, Move Wealth: 1 point to Possessions from Lifestyle.
- Expected: "Lifestyle 3 → 1, Possessions 3 → 4."
- Got: the sheet is right (1 and 4) but the card reads "Delia Reyes moves Wealth: Lifestyle 1 → 1, Possessions 4 → 4."
  (Yara: "Possessions 2 → 2, Spending Cash 5 → 5").
- Evidence: `.smoke/live/c/p7/34-riley-move-repro.js`, `33-riley-move2.js`
- Suspect: `module/actions/wealth.js` `moveWealth` keeps `actor.system._source.wealth` and reads it for the card after
  `actor.update` has changed it.
- Fixed on claude/zealous-bohr-xgb60d (de2db81): Move Wealth's card reads a copy of the scores taken before the update; smoke: wealth, not yet run.

### F-059 · S3 · rules · Wealth — Cash in pays the bought score, not the statistic's current score
- Core and client: v14, player
- Steps: 1. Yara Okafor: the Wealth tab shows Lifestyle 4 bought, +1 granted, 5 in all (houses 10, Appearance +1). 2.
  Cash in, Lifestyle, 1 point.
- Expected: $10,000 × the statistic's current score, so $50,000 (p222); Lifestyle 5 → 4.
- Got: the offer reads "Lifestyle 4 ($40,000 for the first point)"; paid $40,000, card "Lifestyle: 4 → 3" while the
  sheet goes 5 → 4. Move Wealth's lists show the bought 4 too.
- Evidence: `.smoke/live/c/p7/35-riley-cashin.js`, `36-riley-cashin2.js`
- Suspect: `module/actions/wealth.js` `liquidateAgentWealth` reads `system._source.wealth`, leaving out the granted
  points that `module/rules/agent.js` `wealthStat` adds.
- Fixed on claude/zealous-bohr-xgb60d (de2db81): Cash in offers and pays on the current score (granted points included), taking a bought point; smoke: wealth, not yet run.

### F-060 · S2 · rules · Wealth — the Net Worth scale doesn't reach the price of a pick
- Core and client: v14, GC
- Steps: 1. Game Control, Settings, Net Worth scale 1/100. 2. A new agent: $1,000 Net Worth (right). 3. Greta Laurent
  (Freelance), Wealth tab, Spend Net Worth.
- Expected: at 1/100 every Net Worth modifier falls by the same fraction (p442), as the setting's hint says ("every
  Net Worth reward, cost, penalty and threshold"): a Caliber I pick $1,000.
- Got: "A pick costs 2 Reputation or $100,000 Net Worth per Caliber"; "Caliber I ($100,000 Net Worth)".
- Evidence: `.smoke/live/c/p7/45-gc-networth.js`
- Suspect: `module/rules/gear.js` `pickPrice` uses `NET_WORTH_PER_REPUTATION` unscaled.
- Fixed on claude/zealous-bohr-xgb60d (8c79d46): pickPrice and the standing-only items' Net Worth costs go by the campaign's money multiplier (scale and historical year); the dialog's intro names the scaled price; smoke: m120-gear-picks, not yet run.

### F-061 · S4 · ux · Gear picker — see-through over the Intel Phase window
- Core and client: v14, player
- Steps: 1. Intel Phase window open; an agent's Pick gear.
- Got: the Intel Phase's heading ("OPERATION GLASS HARBOR", "CALIBER I", "0 OF 13 READY") and its rows show through
  the picker's title bar and empty list area.
- Evidence: `.smoke/live/s/p7-gear/shots/04-picker.png`, `47-rows.png`
- Fixed on claude/zealous-bohr-xgb60d (db68863): the picker's ground is opaque in the dark theme, with no backdrop blur; smoke: m127-intel-phase, layout, not yet run.

### F-062 · S2 · rules · Weapons — a reach weapon's −5 against an adjacent target applies at any distance
- Core and client: v14, GC
- Steps: 1. McGunz (trained in exotic and edged weapons) on a scene, the Bodyguard two squares away (the dialog's
  Distance reads 10). 2. Attack with the Halberd (RCH +5 ft.), or the Naginata.
- Expected: the −5 is for attacking an adjacent target only (p304); at 10 ft. there's none.
- Got: "Reach, adjacent target −5" in the read-out and on the card at 10 ft., as at 5 ft. An untrained wielder (Farid,
  long spear) also takes it, though untrained he gets no extra Reach.
- Evidence: `.smoke/live/c/p7/57-gc-qd.js`, `58-gc-reach-dbg.js`, `56-gc-qc.js`
- Fixed on claude/zealous-bohr-xgb60d (fcf3f2a): The reach quality's −5 reads the target in the next square (not anywhere in Reach), and only on a trained attack; smoke: m142-combat, not yet run.

### F-063 · S3 · rules · Weapons — the Bag Full of Guns qualities are named but have no rules
- Core and client: v14, GC
- Steps: 1. McGunz attacks with the TDI KRISS XSMG (2RB) using the Burst trick, natural 19. 2. McGunz (Strength 16,
  +3) fires the Barrett XM109 (PUN).
- Expected: a two-round burst uses only 1 extra shot and can't score a third hit (*This Is My Gun* p3); punishing deals
  4 − the Strength modifier in subdual, 1 here (*This Is My Gun* p3; *Dragon's Fury* p3 gives 4 below Strength 16).
- Got: "3 shots, 10/13 left … Hits: 3"; subdual 0 → 0. The ROADMAP's M210 lists CMF, LUG, MIN, MOD, NSP, PUN, SPL,
  SUB and 2RB as codes and hints only: none of the nine acts (splash's adjacent saves, minimum range's half damage,
  submersible's underwater penalties among them).
- Evidence: `.smoke/live/c/p7/61-gc-qe.js`
- Fixed on claude/zealous-bohr-xgb60d (b45f841): partial: 2RB (1 extra shot, 2 hits max), PUN (4-Str subdual a shot), MIN (half damage inside range); SPL, SUB, CMF, LUG, MOD, NSP still hints only; smoke: combat, not yet run.
- Fixed on claude/zealous-bohr-xgb60d (64d209d, f8076cf, dee85c1, a77eab2, bd75755, d268d75): SPL's Splash on the damage card (Reflex DC 15 or half), SUB underwater (half the penalty, 5 increments, no Autofire/Strafe/Burst), CMF's +1 box, LUG's refused rail/optic/underbarrel upgrades, MOD's Reconfigure, NSP's handled-as category; all nine qualities now act; smoke: m57-combat, combat-rules, m52, not yet run.

### F-064 · S4 · ux · Attack dialog — the Finesse box is ticked even when it lowers the damage
- Core and client: v14, GC
- Steps: 1. Farid Vance (Strength 16, Dexterity 14) attacks with a cutlass (FIN).
- Expected: Finesse lets a trained attacker use Dexterity for damage if he chooses (p303); it shouldn't start ticked
  when it's worse.
- Got: the box starts ticked: damage 1d10 + 2 (Dexterity); unticked, 1d10 + 3.
- Evidence: `.smoke/live/c/p7/55-gc-qb.js`, `56-gc-qc.js`
- Suspect: `templates/dialogs/attack.hbs` line 181 (`checked` always).
- Fixed on claude/zealous-bohr-xgb60d (10bd57f): Finesse starts ticked only when Dexterity beats Strength for damage; smoke: m105-fixes, layout, not yet run.

### F-065 · S3 · ux · Ammunition — new ammunition isn't offered for any weapon until it's tied to one in its edit form
- Core and client: v14, GC (as a player would with their own agent)
- Steps: 1. Give Farid a stockpile of Jacketed hollow point (JHP). 2. His FN Browning's Reload (full: "already full";
  one shot down: reloads the old rounds without asking). 3. JHP's sheet, edit switch on, "On this agent": the select
  reads "Not installed"; pick the FN. 4. Reload again.
- Expected: Reload offers what the agent carries that fits the gun (the button's hint says loading different ammunition
  puts the old back), or the read view says how to load it.
- Got: only after step 3 does Reload ask ("Stockpile it came with: 49 shots left" / "Jacketed hollow point (JHP): 50
  shots left"); then +1d4 and DR doubled work (p276). The tie is worded "Not installed", as for an upgrade. An
  upgrade's "installed in" list offers armor, a helmet and the SUV for a laser sight that fits "any firearm".
- Evidence: `.smoke/live/c/p7/62-gc-ammo.js`, `63-gc-ammo2.js`, `64-gc-ammo3.js`, `71-gc-upgrade.js`
- Fixed on claude/zealous-bohr-xgb60d (9364053): Reload offers untied ammunition that fits and ties it on load; link selects filtered by fit (hostFits); "Any weapon it fits"; smoke: combat, not yet run.

### F-066 · S4 · ux · Gadgets — Heal goes to whoever the GC last targeted; a destroyed Mechanism's buttons do nothing
- Core and client: v14, GC
- Steps: 1. Farid Vance's Healing Mechanism, housed. 2. With the Bodyguard still targeted from an earlier attack, Heal.
  3. Self-destruct the Housing; open the Healing again and press Use.
- Expected: Heal names its patient, or asks (the sheet says "1 person"); a destroyed Mechanism shows it can't be used.
- Got: "Bodyguard recovers 0 vitality points. Bodyguard recovers 0 wound points." (a standard NPC, so nothing healed),
  and the use is spent. The destroyed Healing still offers Use and Recharge; Use posts nothing, says nothing and leaves
  "2 of 3 uses left".
- Evidence: `.smoke/live/c/p7/73-gc-gadget-use.js`, `76-gc-invent.js`
- Fixed on claude/zealous-bohr-xgb60d (02cf3d0): Heal asks its patient (user first); lost/destroyed items drop Use/Recharge and warn; smoke: gadgets, not yet run.

### F-067 · S4 · ux · Vehicle sheet — the stat line keeps the printed numbers after upgrades
- Core and client: v14, GC
- Steps: 1. The sedan (Acc/Turn 5/3, MPH 65/110). 2. Drop in Top speed increase (stage I) and Acceleration boost; press
  Boost.
- Got: the moving line reads "Going 65 MPH (cruising 65, top 121 here)" and the Boost card "Acceleration +3", but the
  header's stat line still reads 5/3 and 65/110.
- Evidence: `.smoke/live/c/p7/79-gc-vupgrades.js`, `82-gc-topspeed.js`; `.smoke/live/s/p7-gear/shots/78-sedan.png`
- Fixed on claude/zealous-bohr-xgb60d (0e083a6): the read stat line shows the upgraded Acc/Turn and MPH (before harm and boost); edit keeps the typed text; smoke: vehicle-upgrades, layout, not yet run.

### F-068 · S3 · bug · Intel files, briefings — times are "milliseconds since the world launched", shown as dates
- Core and client: v14, GC (the cause is the same on v13)
- Steps: 1. Transmit a briefing from Game Control's Intel files (any audience). 2. Open its folder.
- Expected: when it was sent and read, as a date and time.
- Got: "Sent Mission 2 · Dec 31, 4:10 PM · to every player" on 2026-12-12. `game.time.serverTime` read 661,654 at the
  time: core's server gives `Date.now() − the moment the world was launched` (`dist/components/activity.mjs`, v13 and v14
  alike), so the system's stamps are minutes into the session drawn as a date in 1969. A world restart starts the count
  at 0 again, so stamps from earlier sessions sort after new ones, the late-join check (`missedTransmission`, 30 minutes,
  `module/rules/intel-phase.js:419`) compares numbers from different launches, and a planning countdown left running
  across a restart reads its end far in the future.
- Evidence: `.smoke/live/s/p8-session/out/*-24-gc-transmit3.json`, `*-25-gc-clock.json`
- Suspect: `module/actions/briefing.js:211`, `:226`, `:354`, `:517`; `module/actions/intel-phase.js:440`;
  `module/apps/IntelPhaseApp.js:63` all use `game.time.serverTime` as a wall clock.
- Fixed on claude/zealous-bohr-xgb60d (a862bbf): stamps and countdown on the browser clock (wallClock); old session-clock stamps shown without a date; smoke: m128-briefings, not yet run.

### F-069 · S3 · text · Conflicts, quick version — a check passed is announced as "A failed check decides it"
- Core and client: v14, GC and player
- Steps: 1. Create an Interrogation (Gideon, Sam's, against the Hitman) with "Settle it the quick way"; Settle it at DC 15.
  2. Sam rolls the Intimidate check from the conflict (16 + 9 = 25). 3. The GC presses "Settle the checks".
- Expected: the ending says the check succeeded (p382).
- Got: "The Dramatic Conflict ends … A failed check decides it. Gideon Lindqvist (Predator) wins."
- Evidence: `.smoke/live/s/p8-session/out/*-67-sam-quick-roll.json`, `*-70-gc-settle-checks.json`
- Suspect: `module/actions/conflict/actions-advantages.js:273` sets the reason `spycraft.conflict.checkDecides` for every
  quick result, pass or fail.
- Fixed on claude/zealous-bohr-xgb60d (d11c448): a passed quick check ends it with 'A check passed decides it'; smoke: m60-closing, not yet run.

### F-070 · S3 · bug · Level window, Review — Before keeps the agent's conditions, After drops them
- Core and client: v14, player (Sam)
- Steps: 1. Gideon falls 20 ft. from the Mission page's Fall tool and lands sprawled (Defense −1). 2. Sam takes him from
  Level 5 to 6 (Advocate 4, Defense +1) and reads the Review.
- Expected: Defense 13 → 14, as the sheet then shows.
- Got: "Defense 13 15". After Finish the sheet's Defense is 14 (10 + class 3 + Dex 1 + origin 2 − armor 1 − conditions 1).
- Evidence: `.smoke/live/s/p8-session/out/*-86-sam-finish.json`, `*-87-gc-defense.json`
- Suspect: `module/apps/agent-builder/steps-concept-to-class.js:418` (`reviewContext`): Before is read from the actor,
  After from `app.preview`, which carries no conditions. Any number a condition moves is off the same way.
- Fixed on claude/zealous-bohr-xgb60d (f5a6b3f): preview actor carries the agent's effects; smoke: builder, not yet run.

### F-071 · S4 · bug · Mission Ledger, Intel Phase — Clear ends the Intel Phase silently; the warning names a tick that's gone
- Core and client: v14, GC
- Steps: 1. Mission page: New mission (Caliber II); the Intel Phase starts. 2. Mission ledger: Clear, Yes. 3. Pick a
  quality in the ledger and press "Add in play".
- Expected: Clear empties the ledger and leaves the phase as it was, or says it ends it.
- Got: the ledger's `intelPhase` is false after Clear, with no word; "Add in play" then warns "The GC adds qualities for
  dice during the Intel Phase (p400). Tick Intel Phase on Game Control's Mission page, or start a New Mission." Since
  M202 the Mission page has no such tick: the phase is started in the Intel Phase window.
- Evidence: `.smoke/live/s/p8-session/out/*-10-gc-ledger-clear.json`, `*-12-gc-ledger-build2.json`
- Suspect: `languages/en.json` `intelOnly` (line 9104); the ledger's Clear writes a fresh ledger with `intelPhase` off.
- Fixed on claude/zealous-bohr-xgb60d (5da09a3): Clear keeps intelPhase/fieldSince/sumUp; intelOnly points to the Intel Phase window; smoke: gc, not yet run.

### F-072 · S4 · ux · Request a Roll — a popup per agent, and one that stays after its roll
- Core and client: v14, player (Sam, three agents)
- Steps: 1. The GC's bullhorn asks the logged-in players' agents for Notice, DC 15. 2. On Sam's page, roll Gideon's from
  the chat card.
- Expected: one prompt for the player, or each agent's prompt gone once that agent has rolled.
- Got: three stacked "The GC asks for a roll" dialogs (Delia, Gideon, Ingrid), and Gideon's still offers Roll and Later
  after his card says "Rolled". On Jordan's page the three popups were still open minutes later.
- Evidence: `.smoke/live/s/p8-session/out/*-38-sam-roll.json`, `*-40-sam-popups.json`; `shots/40-sam-popups.png`
- Fixed on claude/zealous-bohr-xgb60d (7e510c0): one pop-up per player with a Roll per agent; closes/reopens as agents roll from the card; smoke: queries, not yet run.

### F-073 · S4 · ux · Fight wrap-up, Rest — a dialog for every combatant, one after another
- Core and client: v14, GC
- Steps: 1. End a combat of four agents and three NPCs from the tracker. 2. Press Rest on "The fight is over" card.
- Expected: one question for the time the team rests.
- Got: "Delia Hartmann lets time pass", then Leila's, Anton's, Gideon's, the Crime Lord's and the Hitman's, each asking
  how long, how it's spent and whether to "Move the game clock on", so answering each with the tick moves the clock
  several times.
- Evidence: `.smoke/live/s/p8-session/out/*-63-gc-wrapup.json`, `*-64-gc-rest-gideon.json`
- Fixed on claude/zealous-bohr-xgb60d (711c44c): one team Rest dialog (restTeam); clock advanced once; smoke: m156-bookends, layout, not yet run.

### F-074 · S4 · text · Initiative, dramatic scene — the doubled count isn't on the card
- Core and client: v14, GC
- Steps: 1. Make the scene dramatic (Mission page). 2. Start a combat; Roll NPCs from the tracker, dice fixed at 10.
- Expected: the card shows the doubling (p426: each opponent's Initiative doubled, maximum 50).
- Got: cards "Initiative check 10 +1 = 11", "10 +7 = 17", "10 +5 = 15"; the tracker 22, 34, 30, with no line saying why.
- Evidence: `.smoke/live/s/p8-session/out/*-54-gc-npc-init.json`
- Suspect: `module/actions/combat-actions.js` `rollGroupInitiativeCheck` doubles in `initiativeCount`; the card isn't told.
- Fixed on claude/zealous-bohr-xgb60d (2d45360): the card's reason line says the count is doubled, max 50; smoke: gc-dice, not yet run.

### F-075 · S4 · rules · Request a Roll — a requested Notice check takes the player's leftover target
- Core and client: v14, player (Jordan)
- Steps: 1. The GC requests Notice from the team. 2. Jordan targets the Crime Lord to shoot him, then rolls the waiting
  Notice checks for Leila and Mara.
- Expected: a Notice check the GC asked for targets no one; p450's mastermind rules are for an attack or skill check
  targeting the mastermind.
- Got: both cards say "Aimed at Crime Lord … Aimed at a Mastermind: threat range 0 narrower, and 2 more action dice to
  activate a critical success (p449–450)".
- Evidence: `.smoke/live/s/p8-session/out/*-59-jordan-attack.json`
- Fixed on claude/zealous-bohr-xgb60d (1f5dc39): requested skill/Knowledge checks ignore the current target; smoke: rolls, not yet run.

### F-076 · S4 · text · Game Control and its cards — "1 GC dice", "1 square(s)" and the like
- Core and client: v14, GC
- Got: the Campaign Qualities window's tags "1 GC dice" (Bottomless clip and 11 more) and the ledger's quality list
  "(−25 XP, 1 GC dice)"; Crossroads "+1 action dice" and the agent card's "Seasoned (+1 action dice)"; the Subplot note
  "The GC gains 1 action dice."; Repair "1 square(s) of Café wall are repaired"; Rest "1 hour(s) pass"; Morale "Takes 1
  free actions" (F-025's kind).
- Evidence: `.smoke/live/s/p8-session/out/*-02-gc-campaign-set.json`, `*-89-gc-crossroads2.json`,
  `*-95-gc-subplot-activate.json`, `*-47-gc-repair-pay.json`, `*-63-gc-wrapup.json`
- Fixed on claude/zealous-bohr-xgb60d (c74c6a6): 1 die for a counted 1; template localize with values goes through t(); Repair/Rest lines reworded; smoke: gc, boot, not yet run.

### F-077 · S4 · ux · Mission location globe — city labels overlap
- Core and client: v14, player (Sam)
- Steps: 1. Set the location to Tangier; "Show the team".
- Got: on the found view "ALGECIRAS" is drawn over "GIBRALTAR".
- Evidence: `.smoke/live/s/p8-session/shots/19-sam-globe.png`
- Fixed on claude/zealous-bohr-xgb60d (b597a24): city labels right, else left, else dropped (spreadLabels); smoke: m136-locator, not yet run.

### F-078 · S4 · ux · Respec — the current level's button shows no number
- Core and client: v14, GC
- Steps: 1. Gideon (Level 6), Career tab, "Respec ranks".
- Got: the level strip reads 1 2 3 4 5 and a blank pale box for 6, the level shown.
- Evidence: `.smoke/live/s/p8-session/shots/101-respec.png`
- Fixed on claude/zealous-bohr-xgb60d (bde956a): respec window sets --spycraft-ink/on-ink; smoke: layout, not yet run.

### F-079 · S4 · ux · New mission — a dramatic scene carries into the next mission
- Core and client: v14, GC
- Steps: 1. End the last scene of a mission into a scripted dramatic scene (the ledger's scene 2). 2. Award, End mission,
  New mission.
- Expected: the new mission's Intel Phase starts as a standard scene (p426: a dramatic scene lasts the scene).
- Got: `dramaticScene` is still on and the Mission page's Dramatic scene tick still ticked in the new Intel Phase; the
  scene count carries on at 2.
- Evidence: `.smoke/live/s/p8-session/out/*-68-gc-resolve-endscene.json`, `*-90-gc-end-new.json`
- Fixed on claude/zealous-bohr-xgb60d (a3af266): New Mission ends a dramatic scene (mission-start step); scene count left running; smoke: gc-dice, not yet run.

### F-080 · S4 · text · Agent file, Dossier — "1 of 1 active" for a Subplot that isn't
- Core and client: v14, player (Sam)
- Steps: 1. Add a Subplot to Gideon from his Dossier tab.
- Got: the panel reads "Subplots 1 of 1 active, 0 completed" while the Subplot's own page says "Not active this mission"
  and the GC's row "Inactive". "Active" is the word for the GC's activation (p55); the count is of Subplots held.
- Evidence: `.smoke/live/s/p8-session/out/*-94-sam-subplot-set.json`, `*-95-gc-subplot-activate.json`
- Fixed on claude/zealous-bohr-xgb60d (935dc77): subplotsLine reads "held"; smoke: m47-subplots, not yet run.

### F-081 · S3 · docs · Guides, Rules Quick Reference — four rules stated wrongly
- Core and client: any (the Guides compendium's "Rules Quick Reference" journal, `packs/src/journal/rules-quick-reference.json`)
- Steps: 1. Open the journal and compare each page with the page it cites.
- Expected and got:
  1. "Action dice", the GC's dice: says the GC gains one die for each rise in Caliber. The book gives the GC 2 dice per
     step of Caliber raised, and the agents none (p400). (The GC's Guide's Mission page says 2, as does the system.)
  2. "Conditions", Deafened: says −8 with hearing-based checks. The book cuts the result cap of Hearing-tagged checks by
     10, and the cap of Language-tagged checks aimed at the character by 20 (p342).
  3. "Chases and Dramatic Conflicts", Organizations: says Security is 2 × the Sites or Tools Rating, citing p391–397.
     The book takes the higher of the two, and says so in the infiltration rules (p377).
  4. "Damage, vitality and wounds", Table of Ouch: says internal rupture and brain damage cost −2 to one of three
     attributes and system trauma leaves the character sickened. The book makes them permanent, and the −2 comes off the
     highest of the three, ties settled at random (p334).
  Smaller, worth a look when it's revised: the awarded-dice XP cap is per serial on p65 (per mission on p442; the book
  disagrees with itself); Refresh's heal is lost to any attack that round, a miss included (p64); a Lead point's distance
  is the shortest any vehicle involved gives (p366), not the slowest vehicle's.
- Evidence: the journal's pages named above; desk check against `.extract/pages/` 400, 342, 377, 334 (2026-12-12).
- Fixed on claude/zealous-bohr-xgb60d (887c7d8): four rules corrected plus three smaller points; smoke: none (journal; unit-tested), not yet run.

### F-082 · S3 · docs · Guides, GC's Guide — instructions that no longer match the system
- Core and client: v14, GC
- Steps: 1. Follow the GC's Guide page by page in a new world with the rulebook imported and the test macro run.
- Got, where it no longer matches (the first four were already known; confirmed):
  1. "NPCs and organizations": an NPC "opens on the Classic sheet" with a Modern layout under Configure Sheet; NPCs open
     on the Modern NPC file (`ModernNpcSheet`, M207). The Modern sheet's tabs are Combat, Stat block, Disposition and
     Notes: there is no "Skills tab in place of the Record".
  2. "Game Control", Crossroads Titles: "The droplets on each card drain the agent of a level"; an agent's card has the
     medal and the bullhorn only (M191 moved drains to the status).
  3. "Test macros": "A world only gets them once you turn on Test macros on the Settings page, under Testing"; every new
     world has "(TEST ONLY) Level 5 Agents" in For Testing Purposes already, and there is no Testing group or test macros
     setting.
  4. "World settings": its list of the Settings page's groups ("The game", "The rulebook", "This browser", "Testing") and
     "All settings opens Foundry's Configure Settings, which also holds the map-reading switches"; the page has The game,
     The fight's dials, Reading the map (the map-reading switches themselves), Weapon effects, The rulebook and This
     browser.
  5. "Game Control", the Conflicts page: "A button for each kind of Dramatic Conflict opens the New Conflict dialog on that
     kind"; there is one "Create Dramatic Conflict" button, and the type is chosen in the dialog (as "Chases and Dramatic
     Conflicts" itself says).
  6. "Action dice and mission tools", the mission: "The Intel Phase tick shows whether the briefing and gear picks are under
     way … you can set it by hand"; the Mission page has no such tick (its only tick is Dramatic scene). See F-071.
  7. "Running combat": "Each combatant row shows … its half actions left"; on the default budget dial (Off, M188) the
     rows and the turn panel show none. The encounter menu offers Initiative "for every opponent" and "for each kind",
     not "for chosen opponents".
  8. "Setting up a world", the Token tools: the GC-only and everyone lists leave out Intel Phase (the satellite dish),
     which every user has; "Missions…" later sends the GC to it.
- Evidence: `.smoke/live/s/p9-import/out/*-00-fresh.json`, `*-01-gc-tour.json`, `*-09-gc-guide-sheets.json`,
  `*-11-gc-tracker.json`; `shots/01-*.png`, `09-*.png`.
- Fixed on claude/zealous-bohr-xgb60d (1168fa1): eight passages of the GC's Guide rewritten; smoke: none (journal), not yet run.

### F-083 · S3 · docs · Guides, Player's Guide — written for the Classic sheet and an older builder
- Core and client: v14, player (Sam (test))
- Steps: 1. Follow the Player's Guide as a player with an agent.
- Got, where it no longer matches (1 and 3 were already known; confirmed):
  1. "The agent sheet": "Agents open on the Classic sheet … A second, Modern layout exists but is on hold, so it can't be
     chosen … four tabs: Front, Back, Notes and Settings." Agents open on the Modern agent file (Field, Abilities, Gear,
     Dossier, Wealth, Career, Notes). The page, and the Front/Back directions across the guide (the Level up button "on
     the Front", the Gear Picks button "in the Mission Gear box" on the Back, the Request check row "on the Front", XP "on
     the Back", "Click a skill on the Front"), describe only the Classic sheet.
  2. "Combat on the map": "(you can turn this off in the Settings tab)" for the combat window: the agent file has no
     Settings tab; the setting is the client setting "Open the Combat Window When Combat Starts".
  3. "Dramatic Conflicts": "choose Strategies in the agent sheet's header menu"; the header menu has no such entry; it's
     the Strategies button atop the Field tab (M190). "The ? in the window brings you back to this page": the Strategies
     window has no ? (the conflict tracker has a guide link).
  4. "Making an agent", the steps: lists a "Derived values" step between Subplots and Description; the builder has ten
     steps, Concept, Attributes, Origin, Class, Skills, Feats, Interests, Subplots, Description, Gear.
  5. "Start here": "Three of the buttons there are for everyone"; a player has four: Dramatic Conflicts, Intel, Intel
     Phase and Browse Spycraft.
  6. "Combat on the map": the lightning bolt "opens your Fluid Initiative window. It shows … your half actions left"; the
     window is the turn panel ("Turn: {name}"), and on the default budget dial it shows no half actions.
- Evidence: `.smoke/live/s/p9-import/out/*-10-sam-guide.json`, `*-09-gc-guide-sheets.json`, `*-11-gc-tracker.json`.
- Fixed on claude/zealous-bohr-xgb60d (0bdc328): The agent sheet page rewritten for the agent file; Front/Back directions and five other passages fixed; smoke: none (journal), not yet run. The wiki shots follow (47cb61f); retake them with npm run wiki:shots.

### F-084 · S4 · bug · Test macros, McGunz — his Attack Mechanisms can't fire
- Core and client: v14, GC, with Sequencer, socketlib, Automated Animations and the free JB2A
- Steps: 1. Run "(TEST ONLY) Level 5 Agents". 2. Put McGunz and an NPC on a scene; target the NPC. 3. Attack with "Attack
  Mechanism (laser)", then "Attack Mechanism (electric)", from his Field tab.
- Expected: McGunz "carries a weapon of every animated kind" (the macro's notice), so the beam and the arc play.
- Got: both refused, "Attack Mechanism (laser) has no working Mechanism behind it." The macro makes them as bare weapons
  with no gadget behind them (`tests/macros/level-5-agents.js:612–618`). Twice, in two batches. (McGunz is also
  overloaded, so each of his 14 thrown weapons warns "can't throw anything"; a GC may go on, a player can't.)
- Evidence: `.smoke/live/s/p9-anim/out/*-31-anim-fire.json` (both batches); `.smoke/live/c/p9/31-anim-fire.js`.
- Fixed on claude/zealous-bohr-xgb60d (18cabb5): McGunz carries Attack Mechanisms (laser, electric) linked to his gadget weapons; overload warnings left; smoke: test-macros, not yet run.

### F-085 · S3 · ux · Driving Instincts — the call is cut off by the 5-second auto-reveal
- Core and client: v14, player (Pat) with the GC online, default "Conflicts reveal and resolve by themselves" on
- Steps: 1. A chase; the Carrier (Pat's, with Driving Instincts) against the GC's Bodyguard. 2. The GC picks for the
  Bodyguard, Pat picks for the Carrier. 3. Pat presses "Call their Strategy" on the Carrier's Field tab, at once.
- Expected: after both sides have picked and before the reveal, the holder may guess the opponent's Strategy (p194).
  The system should leave them time to (hold the reveal while a side can call, or offer the call in the window).
- Got: the reveal's count is 5 seconds (`AUTO_COUNT.reveal`) and doesn't wait. In 09 the round was revealed before the
  dialog opened ("Call the Strategy once both sides have chosen, before the reveal."). In 19/20, with the button
  pressed straight after picking, the dialog opened but the reveal came while it was open, and Confirm was refused the
  same way. The rail says "Both sides have picked. Waiting for the GC to reveal.", with no count and no hint of the call.
  When the GC presses "Stop" on the count first (23), the call works: "calls b: buyTime, value 24", and the Bodyguard's
  roll shows "Strategy called (Driving Instincts) −24" on the stage (24 = Chase feats held, p194). The check card lumps
  the −24 into "Dramatic Conflict −28", so it doesn't name Driving Instincts; the dialog read-out leaves it out (F-045).
- Evidence: c/p10-chase/08-pat-pick.js, 09-pat-call.js, 19-pat-pick-call.js, 20-pat-call-finish.js (refused), 23-gc-round3-hold.js,
  24-pat-call-right.js, 25-gc-reveal-roll.js; shots/08-pat-picked.png
- Suspect: `module/actions/conflict/actions-table.js` autoFacts/stepDue (no account of a side that holds a call move);
  `module/rules/conflict-table.js:8` AUTO_COUNT

### F-086 · S3 · bug · Check dialog — the DC and read-out disagree with the card when chase feats change a Maneuver check
- Core and client: v14, GC (the same dialog on Pat's page)
- Steps: 1. The Carrier (Get Radical!, Need for Speed, Lane Dancer, One Hand on the Wheel) at the wheel of a mid-size sedan.
  2. Field tab, Drive, Maneuver (Vehicle). 3. "From the table": Tight room, Moderate stunt (wheelie), Over half top MPH.
  The picker says "DC 25 · error range +1 · 75%". 4. Use. 5. Roll (d20 = 10).
- Expected: dialog, picker and card agree. Lane Dancer reads Tight as Close (DC 20, error +1), Get Radical! takes 5 off
  the stunt's +10 and 1 off its error, Need for Speed drops the over-half +5: DC 25, error +1 (p127, p194). Bonus +19.
- Got: after Use, the dialog's DC field reads 55 and the read-out "1d20 + 49 … 75% against DC 55". The card rolls
  "10 +19 = 29 … Succeeds against DC 25", Error 1–2. The same with the feat boxes ticked (31). It's the same with One Hand on the
  Wheel: with "Using only one hand" ticked, the read-out shows +15 (the −4 in), but the card rolls +19 because the feat drops
  the Hands-On tag (32). And with Professional Driver's Impress box ticked, the read-out stays +10 while the card adds +1 (70).
  A player sees a DC 30 too high and a bonus 30 too high on one check, and a bonus 4 too low on the other.
- Evidence: c/p10-chase/28-drive-dialog.js, 29-dc-table.js, 30-table-roll.js, 31-table-ticked.js, 32-one-hand.js,
  70-pro-impress-los.js; shots/28-drive-dialog.png, 29-dc-table.png

### F-087 · S4 · ux · Check dialog — boxes that do nothing, and doubled feat names
- Core and client: v14, GC and player
- Steps: 1. The Carrier with the chase feats. 2. Open any skill check: Drive (Maneuver), a conflict's Maneuver roll, a
  Crisis check, or Impress.
- Expected: a box only for a rule the system can't decide (PLAN phase 10), and ticking it changes the roll.
- Got: every check lists "Professional Driver — Closed Course (+1)", "Get Radical!", "Need for Speed", "One Hand on the
  Wheel", "Lane Dancer" (or Wind Rider, Wave Runner, Mount Up with that vehicle) as unticked boxes, Impress included.
  On a Maneuver check those rules apply whether the boxes are ticked or not: in 30 (none ticked) and 31 (all ticked) the card
  is the same, and Professional Driver's line shows on unticked conflict rolls (10, 21). On Impress they can't apply at all. The free-action box's label repeats
  the name with a stray colon line: "One Hand on the Wheel: One Hand on the Wheel: a Maneuver check as a free action".
  The vehicle's untrained penalty has the same doubling: "Airliner, heavy: Airliner, heavy: untrained (−8)" (64).
- Evidence: c/p10-chase/28-drive-dialog.js (shots/28-drive-dialog.png), 30-table-roll.js, 31-table-ticked.js,
  69-pro-impress.js, 64-room-rows.js
- Also seen (rangedCombat): CQB Basics' Threaten box (+2) and Steel Rain's Stash box (+4) on a Notice check, on a
  player's page (`.smoke/live/c/p10-ranged/49-pat-hail.js`).
- Also seen (covert): boxes labelled only with the feat's name, for rules that already apply, change nothing when
  ticked: Spider Basics (two), Ambush Supremacy, Concealed Carry, Mingling Basics/Mastery/Supremacy (two each), Ghost
  Basics/Mastery/Supremacy; Ghost Supremacy's box text wraps to a line of its own starting ": "
  (`.smoke/live/s/p10-covert/shots/33-blend-dialog.png`).
- Suspect: `module/actions/check.js:1773` early rules are worked out before the check is chosen, so every check-bound
  rule is "offered" (ruleToggles); `templates/dialogs/feat-toggles.hbs` prints name + ": " + a text that starts with the name

### F-088 · S3 · ux · Bail Out! — Long Gone gives no word of the crash it costs
- Core and client: v14, player (Pat)
- Steps: 1. The Carrier (Bail Out!, no Daredevil) as the Prey in a mid-size sedan (Acceleration 5, Turning 3). 2. Pat
  looks at the hand and picks Long Gone.
- Expected: Bail Out! lets the Prey attempt Long Gone at any time, but the vehicle crashes at the end of the round
  (p193). The card should say it's open through Bail Out!, and what it costs, before the pick.
- Got: the card is pickable but still shows its requirement with a red ✗ and "Needs Acceleration 7+ or Turning 7+". Nothing names Bail Out! or a crash,
  and the pick raises no question or note. The crash does come: at the chase's end the sedan crashes ("bails out with Long Gone
  (Bail Out!)"), 11d6 = 43, and the Carrier's failed save costs 11, half of 43 less 1 a die at 1 a die minimum (p193).
- Evidence: c/p10-chase/43-chase3-start.js, 44-longgone-card.js (shots/44-long-gone-card.png, 43-long-gone.png),
  45-pat-longgone.js, 46-chase3-play.js, 51-gc-apply-crash.js

### F-089 · S3 · text · Crash save card — a raw localization key
- Core and client: v14, player and GC
- Steps: 1. A vehicle with an occupant crashes (here Bail Out!'s crash). 2. The occupant presses "Carrier: Reflex save
  (DC 21)" on the crash card and fails.
- Expected: words for the failure's consequence.
- Got: "On a failure: spycraft.save.consequences.crash"; the GC's button reads "Apply: spycraft.save.consequences.crash"
  (Apply then works: "Carrier takes 11 from the crash.").
- Evidence: c/p10-chase/50-pat-crash-save.js, 51-gc-apply-crash.js
- Suspect: `languages/en.json` `spycraft.save.consequences` has no `crash` key

### F-090 · S4 · rules · Crew Dog — the die stays after leaving the vehicle
- Core and client: v14, player (Pat)
- Steps: 1. The Carrier at the controls of the heavy airliner (crew 3). 2. Pat presses "Extra action die" (Crew Dog):
  the card says "1 bonus d6 … It's lost on leaving the vehicle." 3. The Carrier leaves through the airliner sheet's
  crew row "leave" button.
- Expected: the die is lost when its holder exits the vehicle or the scene ends (p193).
- Got: the die stays on the Carrier after leaving (and after the driver is cleared); it goes only at the scene's end.
  The sedan (crew 1) is refused rightly: "Crew Dog needs a vehicle with a crew of 3 or more."
- Evidence: c/p10-chase/55-pat-crew-dog.js, 57-pat-crew-dog-jet.js, 58-second-crit-leave.js, 61-pat-board-leave.js,
  62-gc-endscene.js
- Suspect: `module/actions/class-dice.js:84` only labels the die "the vehicle's rolls only"

### F-091 · S2 · rules · Feats — Bloodstain Resistant's Defense bonus never applies
- Core and client: v14, GC
- Steps: 1. Carrier takes Gorgeous and The Look (Appearance +1), then Bloodstain Resistant. 2. Read Defense on the Field tab.
  3. Bodyguard attacks Carrier from its sheet.
- Expected: while dressed to their Lifestyle and not in obvious armor, Defense rises by the positive appearance modifier
  (+1 here), p203. As the system can't tell what's worn, it should be asked (a box, or a toggle) and then counted.
- Got: Defense 27 before and after (feat's diff empty); the attack dialog's read-out is "against Defense 29" (27 + cover
  2) with no box for it. Nothing anywhere offers it.
- Evidence: c/p10-style/04b-def.js, c/p10-style/04c-bloodstain-attack.js
- Suspect: the rule is `roll: "derived"` with `when: {ask: true}`; `derivedBy` (module/rules/feat-rules.js ~l.2227)
  counts only `matchWhen === true`, and `ask` is always undefined (module/rules/feat-conditions.js `ask: () => undefined`).
  module/actions/feat-rules.js ~l.371 says a target's Defense is never asked.

### F-092 · S2 · rules · Contacts feats — the favored contact's error range stays 1
- Core and client: v14, GC (the contact added on Pat's page too)
- Steps: 1. Carrier (Networking 3, Scholar) takes Academic Contacts; Field tab "Add the contact". 2. Give the contact an
  associate consultant. 3. Dossier tab: Call. 4. Compare with a plain associate contact. 5. Call again with a natural 1.
- Expected: calling this contact takes half the time and has 2 less error range, minimum 0 (p203, the same on every
  Contacts feat p203–207). An associate at the mission's level has error 1–2, so the favored one has none.
- Got: time 7 minutes vs 15 (right), but the favored contact's card says "Error 1" where the plain one's says 1–2, so
  only 1 less, not 2; a natural 1 on the favored call is an Error with "Activate error" on the card.
- Evidence: c/p10-style/06b-academic-call.js, c/p10-style/06c-favored-one.js
- Suspect: module/rules/contacts.js `contactCheck` gives error 0 (errorIncrease −1), but the check's error range seems
  to be floored at 1 when the part is added (module/actions/contacts.js `callContact` → rollSkillCheck parts).
- Feats: all 15 Contacts feats (Academic, Blue Collar, Criminal, Government, Grifter, High-Tech, Local, Media, Medical,
  Military, Police, Research, Street, White Collar, Wilderness): each gates on Networking 3 + its Basic Skill feat and
  makes an associate, favored contact with its theme.

### F-093 · S3 · rules · Silver Tongue — not applied to the Sense Motive that resists the holder's Taunt
- Core and client: v14, Pat (taunter) and GC (Bodyguard)
- Steps: 1. Carrier holds Silver Tongue (Cha +4). 2. Pat Taunts Bodyguard from the turn panel. 3. The GC rolls
  Bodyguard's side. 4. Separately, the GC rolls Bodyguard's Sense Motive from its sheet with Carrier targeted.
- Expected: Sense Motive checks aimed at the holder have their error range widened by the holder's Cha modifier (p207);
  the Taunt's resisting Sense Motive is aimed at the taunter.
- Got: the resist card "Resisting Hitman Ten's Taunt" shows Error 1 (twice, two scenes); the sheet's own check at
  Carrier shows Error 1–5.
- Evidence: c/p10-style/09d-gc-roll.js, 09i-gc-resolve.js (Error 1), 09j-sense-motive.js (Error 1–5)

### F-094 · S3 · rules · Venomous Dialogue — Taunted stays after the crushing remark
- Core and client: v14, Pat
- Steps: 1. Carrier holds Silver Tongue, Undermine, Venomous Dialogue. 2. Pat wins a Taunt against Bodyguard. 3. Pat
  presses "Venomous Dialogue" on the card. 4. Read Bodyguard's statuses; the GC makes Bodyguard attack.
- Expected: in place of the Taunt's usual result, the target makes no attacks until attacked or the scene ends (p207),
  so the Taunt's "must attack you" is gone.
- Got: a note card says the target is at a loss and an attack warns (right), but Bodyguard keeps the Taunted status and
  the Taunt's card still says "Bodyguard must attack Hitman Ten with their next available action". Seen twice (two
  scenes). The once-a-scene limit and its return at End scene work.
- Evidence: c/p10-style/09f-pat-venom.js, 09g-after-venom.js, 09k-endscene.js

### F-095 · S3 · rules · Glint of Madness — the free Threaten repeats from one drop
- Core and client: v14, Pat
- Steps: 1. Carrier holds Glint of Madness. 2. Carrier's attack drops Bodyguard (the GC applies it). 3. On Pat's page,
  target Bodyguard 2 and press the attack card's Glint button. 4. Press it again.
- Expected: each drop allows one Threaten as a free action (p205).
- Got: the first press starts a Threaten (won, 6 stress with the +Cha); the button stays live and a second press starts
  another Threaten contest from the same drop.
- Evidence: c/p10-style/11h-drop3.js, 11i-pat-glint.js, 11j-pat-glint2.js

### F-096 · S3 · rules · Hard Core and Charmer — the feat's time multiplies the disposition's
- Core and client: v14, GC
- Steps: 1. Carrier holds Hard Core. 2. Bodyguard 2 is Unfriendly toward Carrier, targeted. 3. Impress/Influence.
- Expected: at an Aloof, Unfriendly or Hostile NPC a 1-minute Influence check is a full action and a 10-minute one takes
  1 minute (p205; Charmer the same for Neutral, Intrigued, Friendly, p204). The feat names the time.
- Got: card "Quick (1 minute) … Takes ×0.2 the usual time": the disposition's ×2 times 1/10, so 12 seconds (2 rounds);
  at a Hostile NPC it would be ×0.4, and Charmer at a Friendly one ×0.05 (half an action). The dialog also shows Hard
  Core's box unticked although the card applies it.
- Evidence: c/p10-style/04d-charmer.js

### F-097 · S4 · rules · Simply Irresistible — opponents' error activation cost not lowered
- Core and client: desk check
- Expected: besides the −4 and +1 error range on Blend/Stealth, Falsify/Disguise and manhunt prey Blend, opponents pay
  1 action die less (minimum 1) to activate the holder's errors on those checks (p207).
- Got: the pack's rules carry the synergies, error range and time but no `errorCost` (module/rules/feat-rules.js has
  the key); only the description says it. It matters only when an error costs more than 1 die.
- Evidence: packs/src/feats/simply-irresistible.json

### F-098 · S4 · text · Style feats — small wording slips
- Got: Academic, Local and Media Contacts' descriptions read "a academic", "a exotic", "a entertainment"; a second
  press warns "Academic Contacts's contact is already on the Dossier."; a second lieutenant press warns "Carrier already
  has as many partners as the feat gives."; Glint's card button reads "Glint of Madness: Glint of Madness: this attack
  dropped an opponent, …".
- Evidence: c/p10-style/06-academic.js, 10-partners.js, 11i-pat-glint.js

### F-099 · S3 · ux · Check and save dialogs — a ticked feat box never changes the read-out
- Core and client: v14, GC
- Steps: 1. Carrier with Forest Training, token in a forest Region. 2. Field tab, Sneak, Hide. 3. Tick "Forest Training:
  A check to determine surprise in forest terrain (+2)". 4. Roll (d20 = 10).
- Expected: the dialog's "Roll 1d20 + …" line counts what the box adds, as the card does (PLAN §2.5 three-way agreement).
- Got: the read-out stays "Roll 1d20 + 7 Attribute +7" after the tick; the card rolls "10 +9 … Forest Training (Insight)
  +2". The same with every feat box tried: Security/Installation trap synergy (+3), Knowledge navigate (+2), Swamp's
  poison box on a Fortitude save (+2), Firefighter's catch-fire (+4) and smoke (+4) boxes. On a Reflex save with ¼ cover in
  an aquatic Region, Aquatic Training's box comes ticked (likely) and the card says "Cover +2", but the read-out says
  "Cover +1". Rules that apply by themselves (Jungle's Hide synergy in jungle, a terrain's +2 insight) do show.
- Evidence: .smoke/live/c/p10-terrain/03-forest-more.js, 04-forest-march.js (r0/r1), 08-swamp-urban-aquatic.js, 09-firefighter.js,
  22-clean-repro.js (a fresh agent, no token: same);
  out jsons in .smoke/live/s/p10-terrain/out/
- Suspect: module/actions/check.js rollKnowledgeCheck's `readout` (and the skill and save dialogs' twins) reads
  `early.modifiers` (rules that certainly apply) and never the ticked boxes.
- Related: F-086's Professional Driver case (a ticked box's +1 on the card, not the read-out) is one instance of this.

### F-100 · S3 · rules · Swamp Training — its hearing synergy is added to a passive Notice check
- Core and client: v14, GC
- Steps: 1. Carrier (Survival 15, Notice 23) with Swamp Training. 2. Field tab, Notice (Awareness, which rolls Passive).
  3. Tick "Swamp Training: A Notice check by hearing (+3)". 4. Roll (d20 = 10).
- Expected: a passive skill check never gets a synergy bonus (p91, p94), so the box adds nothing to a passive Notice
  check (37).
- Got: "Notice / Awareness (Wis) Passive 10 +30 = 40 … Swamp Training (Synergy) +3"; unticked 37. Reproduced twice. The
  system's own synergy is held to 0 on passive checks (module/rules/checks.js assemble: `mode === "passive"`), but feat
  modifiers of type synergy pass straight through.
- Evidence: .smoke/live/c/p10-terrain/07-jungle-mountain-swamp.js (notice), 08-swamp-urban-aquatic.js (noticeNoTick / noticeTick),
  22-clean-repro.js (a fresh agent with only Swamp and Forest Training: 37 / 40)
- Suspect: module/rules/checks.js, where featModifiers join the check: synergy-typed ones aren't dropped for a passive mode.

### F-101 · S3 · rules · Aquatic Training — nothing of it works underwater outside aquatic terrain
- Core and client: v14, GC
- Steps: 1. Carrier with Aquatic Training (and Urban Training), the scene urban, no aquatic Region under the token.
  2. Give Carrier the Underwater status. 3. Survival/Foraging, d20 = 10.
- Expected: p208 gives the +2 insight with Survival, navigating and surprise "in aquatic terrain and while underwater",
  and the ambush penalty for one planned in aquatic terrain or underwater: underwater counts wherever the water is.
- Got: no Aquatic Training line; the card adds "Urban Training (Insight) +2" instead (and "Conditions −2"). The pack's
  rules read only `terrain: "aquatic"` (packs/src/feats/aquatic-training.json: insight, surprise, ambush, navigate).
- Evidence: .smoke/live/c/p10-terrain/08-swamp-urban-aquatic.js (underwaterOut)

### F-102 · S4 · text · Heat exposure card — Firefighter Training's slower doses are shown at the usual rate
- Core and client: v14, GC
- Steps: 1. Carrier with Firefighter Training, Bare without. 2. Expose both to 110 °F air, 1d6 (the environment's
  startExposure, as the Hazards tool's Heat does).
- Expected: the card says how often each one's doses (and saves) come: half as often for the Firefighter (p208).
- Got: both cards say "1d6 every 10 minutes"; the stored next dose is 20 minutes away for Carrier and 10 for Bare, so the
  rule works but the card misstates it.
- Evidence: .smoke/live/c/p10-terrain/10c-fire-smoke.js (heat)
- Suspect: module/actions/environment.js startExposure: the card's `every` is the interval before `slowerFor` doubles it.

### F-103 · S4 · text · Forensics card — Tracking Mastery's −1 Challenge is credited to "the campaign"
- Core and client: v14, GC
- Steps: 1. Carrier with Tracking Mastery, a campaign with no Complex Task quality. 2. Analysis/Forensics, d20 = 10.
- Expected: the line names the feat (p209: the Challenges of a Complex Analysis/Forensics Task fall by 1).
- Got: "The campaign changes this Complex Task's Challenges by −1."
- Evidence: .smoke/live/c/p10-terrain/18-tracking.js (forensics)
- Suspect: module/actions/campaign-play.js complexShiftField folds the rules' `taskChallenges` into the campaign's shift
  and one campaign line.

### F-104 · S3 · ux · Turn panel — no feat or class ability actions on it
- Core and client: v14, GC
- Steps: 1. Carrier with Home Turf and Local Hero (and the Soldier's Double DR / Free armor) in a fight, on its count.
  2. Open every fold of the turn panel.
- Expected: an action a feat gives is on the Field tab and on the turn panel (PLAN phase 10), so it can be taken where the
  turn is played.
- Got: the panel lists weapons, stances, maneuvers, Aim, Brace, Anticipate, Diversion, Total Defense, Fight Defensively,
  Ready, Regroup, Refresh, Press, Delay; no "On home turf", "Double DR" or "Free armor". They're only on the Field tab's
  Special Actions (where the two feats' copies merge into one button, rightly). Shared with every tree's actions: the lead
  may merge it with the other trees'.
- Evidence: .smoke/live/c/p10-terrain/21-panel-turf2.js, .smoke/live/s/p10-terrain/shots/21-turn-panel-carrier.png

### F-105 · S4 · ux · Agent file rail — a three-digit vitality is clipped
- Core and client: v14, GC, 1280 × 900
- Steps: 1. A Level 20 agent with 226 vitality. 2. Open the agent file.
- Expected: "226 / 226" reads whole.
- Got: the current-vitality field is 34 px wide for 37 px of text (overflow clip): its last digit is cut ("22" and part of
  the 6).
- Evidence: .smoke/live/s/p10-terrain/shots/22-field-actions.png, 23-vitality.png; .smoke/live/c/p10-terrain/23-vitality-clip.js

### F-106 · S3 · bug · Attack dialog — Autofire Mastery's teammate +2 is missing from the read-out
- Core and client: v14, GC
- Steps: 1. Carrier with Autofire Basics and Mastery, Bare (a teammate) and the Bodyguard in a started combat.
  2. On Carrier's count its Glock hits the Bodyguard. 3. On Bare's count, open Bare's Glock attack at the Bodyguard.
- Expected: teammates get +2 with ranged attacks on that opponent for 1 full round (p182), and the dialog, the card and
  the sum agree.
- Got: the read-out says "Roll 1d20 − 4 (Base attack +1 · Untrained −4 · Recoil −1), 30% against Defense 11"; the card
  adds "Autofire Mastery (teammate's hit) +2", total 5 − 2 = 3. Reproduced in round 2.
- Evidence: c/p10-ranged/05-teammark.js, 06-coverfire.js · out/132469300-05-teammark.json, 132513956-06-coverfire.json
- Suspect: module/actions/attack/roll.js:967 adds teamMarkModifiers; module/actions/attack-estimate.js (the read-out)
  doesn't.

### F-107 · S3 · rules · Autofire Basics — Two-Shot Burst offered for hurled weapons and grenades
- Core and client: v14, GC
- Steps: 1. Carrier holds Autofire Basics only. 2. Open the attack dialog with a throwing knife, a short bow, a
  fragmentation grenade.
- Expected: the trick is for a weapon fired in Single-Shot or Burst mode (p182), i.e. a firearm; not for a thrown knife,
  a bow or a grenade.
- Got: Trick lists "twoShotBurst" for all three (the M16 and the Colt Python get it too, rightly).
- Evidence: c/p10-ranged/30-twoshot-hurled.js · out/133457726-30-twoshot-hurled.json

### F-108 · S4 · text · Attack dialog — feat lines' words
- Core and client: v14, GC
- Steps: 1. Carrier with Bullseye and Style Over Caliber opens a Glock attack.
- Expected: each feat's line reads once and cleanly.
- Got: Trade-offs reads "Bullseye : Bullseye: penalty for damage" (the name twice, a space before the colon); under
  "Feats and abilities" the box "Style Over Caliber" has ": Deal 1d10+2 in place of the pistol's damage" on its own line,
  starting with a colon.
- Evidence: s/p10-ranged/shots/64-dialog.png · c/p10-ranged/64-snaps.js
- Also seen (meleeCombat): "All-Out Attack: All-Out Attack: …" and "Sword Basics: Sword Basics: move to …" in the
  melee attack dialog.
### F-109 · S3 · bug · This… is my Boom Stick! — the club attack's read-out and card disagree
- Core and client: v14, GC
- Steps: 1. Carrier with the feat, Remington 870 drawn, the Bodyguard adjacent. 2. Attack: answer "club" to "Fire … or
  club with it?". 3. Read the dialog, roll d20 12.
- Expected: a melee attack with the heavy club's statistics (p185), dialog and card agreeing.
- Got: the read-out says just "Roll 1d20" and lists the ranged rows (range increments, cover, Aimed, Braced); the card
  rolls 12 + 24 = 36 (Base attack +20, Str +4), damage 1d8 + 1 + 4 subdual, and says "1 shots" (the shotgun keeps its 4
  shells). Reproduced.
- Evidence: c/p10-ranged/39-club.js, 40-club2.js, 62-checks.js · out/133911505-40-club2.json, 134631132-62-checks.json

### F-110 · S3 · bug · Flamethrower Basics — read-out keeps imprecise's melee penalties
- Core and client: v14, GC
- Steps: 1. Carrier with CQB Basics, CQB Mastery and Flamethrower Basics, RSA LPO-50 drawn, the Bodyguard adjacent.
  2. Tick "Target is in melee" and "I'm in melee"; read the dialog; roll d20 12.
- Expected: the flamethrower ignores imprecise (p183), so the CQB feats' melee exemptions hold; dialog and card agree.
- Got: read-out "1d20 + 20 · Into melee −4 · Out of melee −4 · CQB Basics +1"; card 40 with no melee lines (without
  the feat the card is 32 with both −4s). Reproduced.
- Evidence: c/p10-ranged/42-flame-guided-mortar.js, 62-checks.js · out/134038630-42-flame-guided-mortar.json
- Suspect: module/actions/attack-estimate.js:177 applies IMPRECISE_EFFECTS without the `ignoreImprecise` check
  module/actions/attack/roll.js:889 makes.

### F-111 · S2 · rules · Follow-Up Shot, Hail of Fire — repeatable on one count
- Core and client: v14, player (Pat)
- Steps: 1. Carrier with Follow-Up Shot and Hail of Fire (and two other Ranged Combat feats), its count in a fight.
  2. Pat presses Follow-up shot on the Field tab, then Second follow-up shot, then Follow-up shot again, a Standard
  Attack, both again.
- Expected: at the start of the count, 1 final attack (p183), and with Hail of Fire 1 more (2 in total, p184).
- Got: every press gives another Final attack ("A feat or ability"), no warning; the combatant counted 5 final attacks.
  Hail of Fire alone (no Follow-Up Shot) is refused rightly.
- Evidence: c/p10-ranged/48-pat-followup.js, 49-pat-hail.js, 50-pat-again.js · out/134278694-49-pat-hail.json,
  134313412-50-pat-again.json

### F-112 · S2 · rules · Feat final attacks — Snap Shot, Cleave, Remiss and Double Twirl attack unarmed, not with the weapon
- Core and client: v14, player (Pat)
- Steps: 1. Carrier with Snap Shot, Glock drawn, in a fight. 2. Pat hits with the Glock. 3. Target Bodyguard B
  (10 ft. away) and press the card's "Snap Shot".
- Expected: 1 ranged attack with the same weapon against another opponent (p184).
- Got: "Attack: Unarmed" opens; the card is an Unarmed final attack, warned "Bodyguard B stands 5 ft. beyond your Reach".
  Reproduced from a fresh hit.
- Evidence: c/p10-ranged/56-pat-snap-press.js, 57-pat-snap-repro.js · out/134447778-56-pat-snap-press.json,
  134474635-57-pat-snap-repro.json
- Also seen (meleeCombat): Cleave's final attack (and Remiss's and Double Twirl's, which share the code) opens as
  "Attack: Unarmed", not with the weapon that hit or missed (p179–180), on Pat's page and the GC's; on Pat's page with
  no target the read-out was a bare "1d20" (`.smoke/live/c/p10-melee/`, see its ledger lines; suspect
  `module/actions/feat-rules.js:1168`).
- Suspect: module/actions/feat-rules.js react() → finish() → featFinalAttack(actor) with no weapon (rollAttack falls back
  on unarmed).

### F-113 · S3 · rules · Snap Shot — offered on any hit
- Core and client: v14, player (Pat)
- Steps: 1. As FT-7. 2. A Glock hit that leaves the Bodyguard standing (a standard NPC's save shrugs it off), or one
  that leaves Tiny at 2 wounds.
- Expected: only when the attack renders the opponent unconscious or dead (p184).
- Got: every hit card carries "Snap Shot: Snap shot at another opponent", whatever the damage did.
- Evidence: c/p10-ranged/55-pat-snap-buttons.js, 57-pat-snap-repro.js
- Suspect: packs/src/feats/snap-shot.json uses trigger "hit"; trigger "drop" (isDropCard, Glint of Madness) exists.

### F-114 · S3 · bug · Snap Shot — once a round beaten by an older card
- Core and client: v14, player (Pat)
- Steps: 1. As FT-7, a new round. 2. Two Glock hits first (both cards show Snap Shot). 3. Press it on the first card,
  then on the second.
- Expected: once a round (p184).
- Got: both give a snap shot. A card drawn after the first use doesn't offer it (so the count is kept; the older
  button isn't re-checked when pressed).
- Evidence: c/p10-ranged/58-pat-snap-round.js, 59-pat-snap-stale.js · out/134517921-59-pat-snap-stale.json
- Suspect: module/actions/feat-rules.js reactionControls checks uses when the card draws; react() doesn't.

### F-115 · S4 · ux · Bullseye — trade-off offered where it can't apply
- Core and client: v14, GC
- Steps: 1. Carrier with Bullseye and Autofire Basics. 2. Glock with Two-Shot Burst, or M16 Autofire; set Bullseye 4.
- Expected: a ranged Standard Attack using 1 shot only (p182): the field hidden or off otherwise.
- Got: the field stays open; the roll ignores it (no Bullseye line, no +4 damage) without a word.
- Evidence: c/p10-ranged/62-checks.js, 63-bull-burst.js · out/134671157-63-bull-burst.json

### F-116 · S4 · ux · Agent file, Field tab — Attacks table cramped
- Core and client: v14, GC
- Steps: 1. Open Carrier's agent file (default width) on the Field tab.
- Expected: column heads apart, weapon names wrapped at spaces.
- Got: "WEAPON" and "ATTACK" run together as "WEAPONATTACK"; names break mid-word ("Knife, switc / hblade",
  "SiG-Sauer / P239, / .40 / S&W").
- Evidence: s/p10-ranged/shots/64-field.png · c/p10-ranged/64-snaps.js

### F-117 · S3 · rules · Attack dialog, Melee Combat tricks — every melee feat trick is offered for every melee weapon; with the wrong weapon it is rolled with no bonus
- Core and client: v14, GC (and the same rules on Pat's page)
- Steps: 1. Carrier with Axe, Club, Great Sword, Hammer, Knife, Sword, Staff, Whip, Fencing, Flail, Polearm and Spear Basics.
  2. Attack the adjacent Bodyguard with a switchblade, a hatchet or a broad sword. 3. Open the Trick select. 4. Pick Chop! with
  the switchblade and roll (d20 = 15). 5. Field tab, Spear Charge.
- Expected: each trick goes with its own weapon (p178–182): Chop! an axe, Out of the Park a club, Hack! a 2-handed sword, Crush!
  a hammer, Between the Ribs a knife, Spear Charge a spear, Thread the Needle a staff, Entwine a whip, Impale a 1-handed sword
  without finesse, Remiss a 1-handed finesse sword, Double Twirl a flail, Fend a polearm. The select offers only those that fit
  the weapon.
- Got: all of them for every melee weapon ("none, calledShot, cheapShot, chop, clobber, outOfThePark, remiss, doubleTwirl,
  crush, hack, fend, betweenTheRibs, spearCharge, threadTheNeedle, impale, entwine" for the switchblade, hatchet and broad
  sword alike). Chop! with the switchblade rolls "Standard Attack Chop!" with no +3, no damage, no takedown. Spear Charge's
  "The final attack's weapon" choice lists the switchblade first and takes it by default. From the pack rules (not played):
  Impale's damage per margin and Fend's move have no weapon condition at all, so they would work with any weapon.
- Evidence: .smoke/live/c/p10-melee/05-peek.js, 06-allout-chop.js (chopKnife), 16-tricks.js, 38-spear-duel.js
- Suspect: module/rules/feat-rules.js `availableTricks` filters by the weapon's group only; module/actions/attack/roll.js:375.

### F-118 · S3 · rules · Cleave Basics, Cleave Mastery — the cleave button is offered on every melee hit, before damage, the target unhurt
- Core and client: v14, GC and Pat
- Steps: 1. Carrier with Cleave Basics. 2. Hit the Bodyguard with any melee weapon (d20 = 15); don't roll damage.
- Expected: a cleave attack only after a melee attack knocks the opponent out or kills them (p179).
- Got: the button is on every hit card (broad sword, rapier on a natural 1, halberd, switchblade) before any damage, with the
  Bodyguard unhurt; pressing it spends the round's use.
- Evidence: .smoke/live/c/p10-melee/17-reaction-cards.js (a, c, e, f), 18-remiss-error.js (swordHit)
- Suspect: packs/src/feats/cleave-basics.json and cleave-mastery.json use trigger "hit"; a "drop" trigger exists
  (module/rules/feat-rules.js REACTION_TRIGGERS, used by Glint of Madness).
- Related: F-113 (Snap Shot offered on any hit): likely the same trigger, "hit" where the book says a drop.

### F-119 · S3 · rules · Fencing Basics, Flail Basics — Remiss and Double Twirl are offered after a miss that is an error
- Core and client: v14, GC
- Steps: 1. Carrier with Fencing and Flail Basics. 2. Rapier, trick Remiss, Modifier −20, d20 = 1. 3. Flail, Double Twirl, same.
- Expected: neither may follow a miss that suffers an error (p180); the rules' own words say "(not after an error)".
- Got: both cards say "Miss … Error" with "Activate error", and still offer "Fencing Basics: Remiss: a final attack…" and
  "Flail Basics: Double Twirl: a final attack…".
- Evidence: .smoke/live/c/p10-melee/18-remiss-error.js (remissNat1, twirlNat1)
- Suspect: module/rules/feat-rules.js REACTION_TRIGGERS.miss reads only `success === false`.

### F-120 · S2 · bug · Sword Basics, player — from the player's page the far-side move posts "moves" but the token stays
- Core and client: v14, Pat (works on the GC's page)
- Steps: 1. Carrier (Pat's) with Sword Basics at 5,5, the Bodyguard at 6,5, 7,5 empty. 2. The GC rolls a broad sword hit.
  3. On Pat's page press "Sword Basics: … move to the opponent's far side".
- Expected: Carrier moves to the square past the Bodyguard (7,5) (p182).
- Got: a card "Hitman Ten moves (Sword Basics)." and the warning "Hitman Ten can't end a move in Bodyguard's square."; the
  token stays at 5,5; the button stays. Reproduced twice on Pat's page. The GC pressing the same button on a fresh card moves
  Carrier to 7,5.
- Evidence: .smoke/live/c/p10-melee/19-react-pat.js, 21-setup-pat-far.js + 22-pat-far-cleave.js (Pat), 20-far-cleave-repro.js (GC)

### F-121 · S3 · bug · Spear Charge — the attack after the move keeps the distance from before it
- Core and client: v14, GC
- Steps: 1. Carrier with Spear Basics and a boar spear at 3,5, the Bodyguard at 6,5. 2. Field tab, Spear Charge; pick the spear;
  click 5,5. 3. The attack dialog opens; roll (d20 = 15).
- Expected: the attack is made from 5,5, adjacent, in melee range (p181).
- Got: Carrier moves to 5,5, but the dialog's Distance is 14, the warning "Bodyguard stands 10 ft. beyond your Reach" shows,
  and the card says "CQB Range". The numbers are right (Spear Basics −2, threat 16–20). Seen three times.
- Evidence: .smoke/live/c/p10-melee/37-knife-spear-duel.js, 39-spear-again.js, 42-spear-ff.js

### F-122 · S3 · rules · Dueling Basics — the attack 5 ft. beyond Reach is treated as without the feat; its miss doesn't leave the attacker flat-footed
- Core and client: v14, GC
- Steps: 1. New round. Carrier at 5,5 with Dueling Basics, switchblade; the Bodyguard at 7,5. 2. Attack, Modifier −20, d20 = 2.
  3. The same without the feat.
- Expected: once a round the holder may attack 5 ft. beyond Reach; if it misses they become flat-footed (p180).
- Got: with and without the feat: the same warning "Bodyguard stands 5 ft. beyond your Reach", a miss, Carrier not
  flat-footed, no round use recorded (only cleave and the dodge pool are in featUses). Twice in a row the same.
- Evidence: .smoke/live/c/p10-melee/53-reach-miss2.js

### F-123 · S4 · ux · Trip card, gear bonuses — a gear bonus that doesn't count is listed as if it did
- Core and client: v14, Pat
- Steps: 1. Carrier with Axe Basics, a hatchet drawn (TRP +2). 2. Turn panel, Trip; "Roll for Carrier" (d20 = 10).
- Expected: of two gear bonuses only the best applies (p94), and the card shows only the one that counts (or marks the other).
- Got: "Attribute +7 Armor check penalty −2 Axe Basics (Gear) +1 Hatchet (Gear) +2" and "10 +7 = 15" (capped): the bonus +7 is
  7 − 2 + 2, so the +1 is dropped from the sum but still listed.
- Evidence: .smoke/live/c/p10-melee/28d-maneuvers-roll-pat.js (tripAxe)

### F-124 · S4 · text · Knife Basics — the final-attack dialog says a stowed knife "isn't in hand"
- Core and client: v14, GC
- Steps: 1. Carrier with Knife Basics and Darting Weapon, the switchblade stowed. 2. Field tab, Darting attack; pick the switchblade.
- Expected: with Knife Basics every knife on the agent counts as readied and drawing one is free (p181).
- Got: "This weapon isn't in hand: drawing it first takes its own action." (the attack from the sheet does go ahead with no
  draw). Same with Flashing Weapon's second attack.
- Evidence: .smoke/live/c/p10-melee/50-darting-reach-striking.js

### F-125 · S4 · text · Furious Stance — its count entries carry no label
- Core and client: v14, GC
- Steps: 1. Furious Stance, 2 melee attacks. 2. End the round.
- Expected: the +1 per attack is named Furious Stance where the round's modifiers and the round-end card show them (PLAN §2.5.4).
- Got: the pending entries are `{value: 1, label: ""}`; the card says "Hitman Ten: 40 → 42 (+2)." Dueling Supremacy's and Power
  Stance's entries do carry their names.
- Evidence: .smoke/live/c/p10-melee/12-stance-effects.js (13-diag.js), 15-furious.js

### F-126 · S4 · rules · Polearm Basics — its +1 Defense isn't typed as a gear bonus
- Desk check: p181 gives a +1 gear bonus to Defense with a readied polearm; packs/src/feats/polearm-basics.json's `defense`
  modifier has no `type`, so it would stack with another gear bonus to Defense. Live: halberd in hand, Defense 26 → 27 (origin
  bucket).
- Evidence: .smoke/live/c/p10-melee/29-defense-play.js

### F-127 · S2 · rules · Combat — Equilibrium Mastery's dodge bonus never reaches the check that resists a Trip
- Core and client: v14, GC and player (Pat owns Carrier)
- Steps: 1. Carrier with Equilibrium Mastery and 12 other Covert feats (13), next to the Bodyguard. 2. The Bodyguard
  Trips Carrier (started with `startManeuver(bodyguard, "trip", {free, against})` from module/actions/maneuvers.js, the
  function the NPC's Trip uses). 3. On the contest card press "Roll for Carrier" (GC page; again from Pat's page), d20 = 10.
- Expected: a dodge bonus equal to the Covert feat count (+13) on skill checks made to resist a Trip, p196: 10 + 19 + 13 = 42.
- Got: "Acrobatics / Other use (Dex) Resisting Bodyguard's Trip 10 +19 = 29 · Ranks +12 · Attribute +7"; the contest roll
  opens no dialog, so there is no box to tick, and nothing adds it. Meanwhile the box "Equilibrium Mastery: You're
  resisting the Trip (+13)" sits on every Acrobatics and Athletics dialog (Balance, Tumble, Climb) and even on Sleight of
  Hand (F-087).
- Evidence: .smoke/live/c/p10-covert/18-trip.js, 19-trip-card.js, 20b-trip-again.js, 21-pat-resist.js (Pat);
  out jsons in .smoke/live/s/p10-covert/out/
- Suspect: packs/src/feats/equilibrium-mastery.json's `trip` rule is `when: {action: "trip", ask: true}`: an "ask" rule
  only applies through a dialog box, and the contest card's quick roll has no dialog; the resisting roll could know it's a
  Trip and apply it outright.

### F-128 · S3 · rules · Feat Tree — A sneak attack dice prerequisite is never unmet, so an agent with none takes Bludgeon, Crippling Strike, Whack… unwarned
- Core and client: v14, GC
- Steps: 1. Bare (Level 1 Soldier, sneakAttack 0, prerequisiteFacts.sneakAttack 0). 2. Feat Tree window, Covert,
  Bludgeon, "Add to Bare". 3. The same for Crippling Strike, Deadly Precision, Executioner, Whack.
- Expected: Bludgeon needs 1 die of sneak attack, Crippling Strike and Whack 3, Deadly Precision 2, Executioner 1 (p195–198,
  table p196); Bare has none, so each is unmet, named, and the node locked, as Tactics 3 is for Ambush Basics.
- Got: the check is `met: true, unmet: [], unknown: ["Sneak Attack 1"]`; the tree shows "? Sneak Attack 1" and no lock,
  the sheet no warning. Deadly Precision and Executioner list only "Career Level 9" as unmet, Whack only "Bludgeon".
  The agent's sneak dice are known (derived from feats and class abilities: Shade's Scout 5d6 met them all).
- Evidence: .smoke/live/c/p10-covert/35-gates-d.js, 36-sneak-prereq.js; .smoke/live/s/p10-covert/shots/36-Bludgeon-tree.png
- Suspect: module/rules/prerequisites.js:196, `case "sneakAttack": return (facts.sneakAttack ?? 0) >= term.value ? true : null;`
  answers "unknown" instead of false when the dice fall short.
- Note (lead): the null is deliberate in the code ("class abilities may make it up"), so the gap is that class sneak attack dice aren't counted in the prerequisite facts; a Level 1 Soldier with none is still never warned.

### F-129 · S3 · rules · Check dialogs — Spider Basics: "Without it" in the kit choice brings back the −4 the feat waives, and the read-out counts a one-hand penalty the card drops
- Core and client: v14, GC
- Steps: 1. A fresh agent "Climber" (Level 1, Athletics 4, no climbing kit) with only Spider Basics. 2. Athletics/Climb,
  d20 = 10, the kit choice left at "The agent's own". 3. Again with "Without it". 4. Again with "Using only one hand" ticked.
- Expected: no penalty for climbing without a kit and none from the Hands-On tag (p198): 15 each time, and the read-out
  saying so.
- Got: step 2 card 15 (no Kit line, right); step 3 card "Kit (Gear) −4", 11; step 4 card 15 (right) but the read-out
  "Roll 1d20 + 1 · Ranks +4 · Attribute +1" (its parts sum to +5). Same on Carrier (read-out +13, card +17).
- Evidence: .smoke/live/c/p10-covert/07-spider-hands.js, 46-spider-repro.js
- Suspect: module/actions/check.js gearChoices: the dropped gear clears `row.gear`, but an explicit choice "0" still gets
  the no-gear penalty from checkGearEffect; the read-out's preview takes the HDO situation without the rules' dropTags.

### F-130 · S3 · ux · Peculiar Dodge, Misfortune — reaction buttons stay on cards they can't change
- Core and client: v14, player (Pat owns Carrier)
- Steps: 1. Boss (a special NPC) hits Carrier with a natural 20 (threat); the GC activates the threat (2 dice).
  2. On Pat's page the card still shows "Peculiar Dodge: …"; press it. 3. Separately, Carrier scores a threat with
  the Glock on the standard Bodyguard: the card offers "Misfortune: …"; press it.
- Expected: Peculiar Dodge comes before any threat is activated, once a hit (p192); Misfortune works only on a player
  or special character (p192). A button that can't do anything shouldn't be offered.
- Got: 2. warning "Peculiar Dodge can't change this card any more.", nothing spent; the button stays. 3. warning
  "Misfortune needs a player or special character as its target, and Bodyguard is neither."; the button stays.
  Reproduced twice for Misfortune. (When they can act, both work: Dodge 11 → miss, 12 → hit stands; Misfortune on
  Boss and on Bare discards the die.)
- Evidence: .smoke/live/c/p10-chance/36-gc-threat.js, 37-pat-after-threat.js; 43-victim-bg.js, 41-pat-fire-fixed.js,
  42-misfortune-press.js · out/*-37-pat-after-threat.json, *-42-misfortune-press.json
- Suspect: module/actions/feat-rules.js reactionControls (≈1084) checks only reactionTriggered and uses; it doesn't
  ask module/rules/chance.js forceMissDue(…, {beforeThreat}) for `dodgeRoll` or misfortuneDiscard for `discard`.

### F-131 · S3 · rules · Fortunate — the GC's die is a full GC die that outlasts the scene
- Core and client: v14, player then GC
- Steps: 1. As Pat, press Carrier's "Extra d4 action die" (Fortunate). 2. On Game Control's Mission page, End scene.
- Expected: the GC (or an opponent) also gains 1 d4 action die, and both dice are lost if unused by the scene's end
  (p191).
- Got: the GC's pool goes 5 → 6 as a plain GC die (rolled at the size its use calls for, not a d4) and stays 6 after
  End scene, while Carrier's die is gone. After 14 presses the GC kept all 14 (18 dice) past the scene.
- Evidence: .smoke/live/c/p10-chance/56-repro-fortunate-pat.js, 57-repro-endscene.js, 07-fortunate-useup.js,
  08-end-scene.js
- Suspect: module/actions/class-dice.js answerDice adds `gc` to the GC's pool setting with no die or scene limit.

### F-132 · S3 · text · Fortunate, Fortune's Fool — "d4" said when a d6 arrives
- Core and client: v14, player
- Steps: 1. Carrier holds Fortune Favors the Bold. 2. Press Fortunate. 3. Let the GC activate Carrier's error with a
  die, then press "Fortune's Fool: trade a die for a d4".
- Expected: each die gained is a step larger with Fortune Favors the Bold (p191); the words should name the die given.
- Got: Fortunate's button "Extra d4 action die" and card "1 bonus d4 action dice each" while the sheet holds
  "1 d6 (Fortunate, this scene)"; Fortune's Fool's button says "a d4", its card "gives up a d12 for a d6".
- Evidence: .smoke/live/c/p10-chance/05-fortunate-pat.js, 07-fortunate-useup.js, 14-fool-pat.js;
  shots/05-fortunate-field.png
- Suspect: module/actions/class-dice.js runBonusDice uses `gains[0].die` (the rule's d4) for the card line.

### F-133 · S3 · text · Attack card — a forced miss "fell short of the target's Defense"
- Core and client: v14, GC and player
- Steps: 1. Carrier fires with All or Nothing ticked, natural 4: 31 vs Defense 13, a hit with an error. 2. The GC
  activates the error. (Also: Bodyguard's 24 vs 23 turned by Lucky Break; 24 vs 20 turned by Peculiar Dodge.)
- Expected: the card says why it misses (the critical failure, Lucky Break, Peculiar Dodge).
- Got: "Miss (Defense 13) Miss (it fell short of the target's Defense)" though 31 beat 13; Lucky Break/Peculiar Dodge
  cards add "Missed instead (Lucky Break)." under the same wrong reason.
- Evidence: .smoke/live/c/p10-chance/13-gc-activate-error.js, 25-lucky-pat.js, 26-dodge-pat.js

### F-134 · S3 · rules · Marks — "Career Level 1 only" not enforced when added later
- Core and client: v14, GC
- Steps: 1. Open the Feat Tree window on Carrier (Career Level 20) at Mark of Conflict (or Strife, Turmoil). 2. Add it.
- Expected: the Marks may be chosen only at Career Level 1 (p192); a Level 20 agent adding one now is taking it now,
  so the gate should name the unmet prerequisite.
- Got: the node reads "Can't tell: some prerequisites can't be checked"; added, its check is met with no unmet entry
  and no warning. On Bare (Level 1) it reads "You can take it", as it should.
- Evidence: .smoke/live/c/p10-chance/50-marks.js, 51-mark-panel.js; shots/51-mark-panel.png
- Suspect: module/rules/prerequisites.js checkTerm `careerLevel` with `only` returns null above the level (by design
  for feats already held); the tree window's add and level-up picks could treat it as unmet.

### F-135 · S4 · text · Chance feats on cards — changes shown with no source
- Core and client: v14, GC and player
- Steps: roll with All or Nothing; roll as a Black Cat-cursed NPC; roll Mark damage; roll Gambling with The Dice are Hot.
- Expected: every modifier on a card names its source (the standing checks).
- Got: "Threat 15–20 Error 1–6" with no All or Nothing line; the cursed Bodyguard's "Error 1–3" with no Black Cat line;
  damage "1d10 + 1 + 1" with no Mark of Conflict line; Gambling's "Cap 115" (a +100 cap) where attacks say "No cap",
  and the dialog's box reads "The Dice are Hot (+100)".
- Evidence: .smoke/live/c/p10-chance/09-aon-skill.js, 21-card.js, 54-marks-damage-3.js, 46-gambling-card.js,
  45-dice-hot-pat.js

### F-136 · S4 · text · Black Cat, Fortunate — card grammar
- Core and client: v14, player
- Steps: curse the Bodyguard with Black Cat; curse it again from Bare's Black Cat; press Fortunate.
- Got: "Hitman Ten's Black Cat: Bodyguard take 2 more error range…"; "Bodyguard already bear another character's
  Black Cat, so Bare's curse misses them."; "Carrier: 1 bonus d4 action dice each, lost if not spent this
  scene.The GC gains…" (no space after the full stop). Also: Bare's scene use was spent though the only target was
  spared.
- Evidence: .smoke/live/c/p10-chance/16-blackcat-pat.js, 29-bare-curse-pat.js, 05-fortunate-pat.js

### F-137 · S3 · rules · The Dice are Hot — synergy counts only the pool
- Core and client: v14, player
- Steps: 1. Carrier holds 2 dice in the pool and a d6 held for the session (from Fortune's Fool). 2. As Pat, roll
  Streetwise/Gambling (Cha).
- Expected: a synergy bonus equal to the action dice the character currently has (p191): 3.
- Got: "The Dice are Hot (Synergy) +2"; the read-out also says +2.
- Evidence: .smoke/live/c/p10-chance/45-dice-hot-pat.js, 46-gambling-card.js
- Suspect: the rule's `@actionDice` reads `system.actionDice.value` alone, not the dice held apart (`extra`,
  `fleeting`).

### F-138 · S2 · rules · Combat Instincts — the strike back isn't aimed at the attacker who missed
- Core and client: v14, player (Pat) and GC
- Steps: 1. Carrier (owned by Pat) with Combat Instincts, in a fight, the Bodyguard adjacent with a Glock. 2. The Bodyguard
  shoots Carrier, d20 = 2 (misses Defense 31 by 30+). 3. On Pat's page press the card's "Combat Instincts: Strike back…".
  4. Then on the GC's page (the GC's target still on Carrier's token "Hitman Ten" from the Bodyguard's attack) press the same
  button.
- Expected: a free final attack against that opponent, the one whose attack missed (p174).
- Got: on Pat's page "Attack: Unarmed: No target. The GC can set the Defense on the card"; the card has no target and no
  hit or miss. On the GC's page the final attack goes "Against Hitman Ten" — Carrier attacks his own token and hits it
  (39). The attack is also Unarmed with the knife drawn (F-112's shape). Reproduced in round 3 (18).
- Evidence: c/p10-basic/14-instincts-provoke.js, 15-instincts-pat.js, 16-instincts-limits.js, 17-instincts-card.js,
  18-instincts-pat-twice.js · out/138312151-15-instincts-pat.json, 138386609-17-instincts-card.json,
  138400500-18-instincts-pat-twice.json
- Suspect: module/actions/feat-rules.js `react` opens the final attack without setting the card's attacker as the target.

### F-139 · S2 · bug · Combat Instincts, player — the card isn't marked used after a player's press
- Core and client: v14, player (Pat)
- Steps: 1. As F-138, steps 1–2. 2. On Pat's page press "Combat Instincts" and roll. 3. Press it again on
  the same card.
- Expected: once per round (p174): after the first strike back the card's button goes, and a second press is refused.
- Got: the button stays on Pat's page and the second press opens and rolls a second final attack; Carrier's feat uses
  read `used: 2` for a 1-a-round rule; the card's `reactionsUsed` is still empty, so the GC's page offered and ran it a
  third time (the GC's press does mark the card). Two −2 final-attack counts at round end ("26 → 22 (−4)"). Reproduced in
  a second round.
- Evidence: c/p10-basic/15-instincts-pat.js, 16-instincts-limits.js, 17-instincts-card.js, 18-instincts-pat-twice.js ·
  out/138348141-16-instincts-limits.json, 138386609-17-instincts-card.json, 138400500-18-instincts-pat-twice.json
- Suspect: the reaction's card update runs on the player's client, which can't update the GC's message; the uses check
  happens only when the buttons are drawn (module/actions/feat-rules.js `reactionControls`), not on press.

### F-140 · S3 · rules · Combat Expertise — taken outside the Initiative Count, and −10 for +6
- Core and client: v14, player (Pat) and GC
- Steps: 1. Carrier (BDB +10) with Combat Expertise; a fight, advance to the Bodyguard's turn. 2. On Pat's page press
  "Trade for dodge" on the Field tab, enter 10.
- Expected: only during your own Initiative Count, a penalty up to your BDB for an equal dodge bonus, maximum +6, for 1
  full round (p174).
- Got: taken on the Bodyguard's turn (Defense 28 → 34); the GC could also re-take it mid-round, the new value replacing
  the first (6 then 3 on the Bodyguard's turn). The dialog offers 0–10 and takes −10 on every attack and skill check for
  +6 dodge, with no word that the dodge stops at 6. The −10 and +6 are on the read-outs and cards, and both end at
  Carrier's next count (right).
- Evidence: c/p10-basic/06-expertise.js, 13-expertise-round.js, 53a-expertise-repro-set.js, 53b-expertise-repro-pat.js ·
  out/138026662-06-expertise.json, 138218725-13-expertise-round.json, 139574355-53b-expertise-repro-pat.json

### F-141 · S3 · rules · Mobile Defense, Mobile Offense — pressed with no Standard Move
- Core and client: v14, GC
- Steps: 1. Carrier with Combat Mobility, Mobile Defense, Mobile Offense in a fight, his count, no move yet (combatant
  `moveKind: none`). 2. Press "Mobile Defense", then "Final attack on the move" with the Bodyguard targeted.
- Expected: Mobile Defense's trade only with a Standard Move or Run, Mobile Offense's final attack only with a Standard
  Move (p177); the system tracks the round's move.
- Got: both accepted: the Bodyguard's next shot sees Defense 33 (31 before), the count drops 2 at round end, and a knife
  final attack is rolled. Repeated in a second fight (48).
- Evidence: c/p10-basic/24-mobile.js, 25-mobile-check.js, 48-mobility.js · out/138533869-24-mobile.json,
  138560732-25-mobile-check.json, 139429119-48-mobility.json

### F-142 · S3 · rules · Horde Supremacy — no +2 at Melee Range
- Core and client: v14, GC
- Steps: 1. Carrier with the Horde chain, Bare (friendly) on the scene, one Bodyguard: 2 to 1. 2. Knife at the adjacent
  Bodyguard, damage rolled. 3. Glock at the Bodyguard 15 ft. away, damage rolled.
- Expected: +2 morale to the damage of each attack made within CQB Range (p176), which Melee Range is inside.
- Got: the Glock's damage is "1d10 + 1 + 2"; the knife's is "1d6 + 7", no +2. The rule's `when.band` is "cqb" alone,
  where CQB Basics' "within CQB Range" lists "melee" and "cqb".
- Evidence: c/p10-basic/41-odds.js, 42-odds-times.js · out/139121772-41-odds.json, 139212801-42-odds-times.json
- Suspect: packs/src/feats/horde-supremacy.json, rule `damage`, `when.band`.

### F-143 · S3 · rules · Snake Strike — the die needs its own draw, which comes last
- Core and client: v14, player (Pat) and GC
- Steps: 1. Carrier with Quick Draw (its prerequisite) and Snake Strike, every weapon stowed, his count. 2. On Pat's turn
  panel press Feint at the Bodyguard: "Snake Strike: Use it for this action?" Yes; win it. 3. Draw the knife (the Field
  tab's ready button), hit the Bodyguard.
- Expected: as one free action, draw a weapon not yet used this combat and Feint; on success the next hit with that
  weapon this round adds 1 sneak attack die (p177).
- Got: the Feint draws nothing; the knife's draw then goes as the round's free draw beside a move, so no die on the hit
  (1d6 + 7), and the once-per-opponent use is spent. In a new fight the die came only after drawing and holstering the
  pistol three times free (Quick Draw ×2, the move freebie) and once for a half action: the fifth readying asked Snake
  Strike, then the Feint asked again, and the hit rolled "1d6 + 7 + 1d6[sneak]". Nothing says the draw must come first
  or through Snake Strike.
- Evidence: c/p10-basic/31a-snake-set.js, 31-snake-pat.js, 32-snake-feint-roll.js, 33-snake-resolve.js, 34-snake-hit.js;
  35-snake2-setup.js, 36-snake2-pat.js, 37-snake2-hit.js · out/138778081-31-snake-pat.json, 138837604-34-snake-hit.json,
  138887008-36-snake2-pat.json, 138916027-37-snake2-hit.json
- Suspect: module/actions/opponent-facts.js `recordFeint` keeps the weapon only from `recordSnakeDraw`; the draw's cheaper
  time takes the free draw beside a move and Quick Draw before Snake Strike's ask.

### F-144 · S4 · text · Cards — a raw formula, a hidden die, a wrong reason
- Core and client: v14, GC
- Steps and got: 1. Opportunist's final attack card and damage card print "Damage ceil((1d6 + 7) * 0.5)". 2. Lightning
  Reflexes' Initiative card shows "17 +33 = 50" only: not the other d20 (4), nor the feat's name. 3. A draw that Quick
  Draw makes free posts "Carrier takes it for less: Quick Draw: …" and then "Carrier draws the … (free, beside a move)",
  though the move freebie is still unspent (the next draw takes it).
- Expected: every card line names its true source in words (PLAN §2.5); half damage said as half.
- Evidence: c/p10-basic/19-opportunist.js, 22-lightning-again.js, 29-quick-draw.js, 30-quick-draw-more.js ·
  out/138427391-19-opportunist.json, 138498870-22-lightning-again.json, 138712003-29-quick-draw.json,
  138732484-30-quick-draw-more.json

### F-145 · S4 · ux · Check card, Activate error — Spending fewer dice than an error's price does nothing and says nothing
- Core and client: v14, GC
- Steps: 1. Carrier holds Clean and Polished; GC's pool 5. 2. Electronics (Int), DC 15, Made with "Radio, base (poss)" (a Possession), natural 1: an error, card errorCost 2. 3. GC presses Activate error; the dialog's "Dice to spend" starts at 2; set it to 1, Spend.
- Expected: the book raises the dice needed to activate an error with a Possession by 1 (p199), so 1 die can't activate it; the GC should be told why (the price, and that Clean and Polished set it), or the field should not go below the price.
- Got: the dialog closes, the pool stays 5, the card is unchanged, no notification. With 2: "Critical failure by GC · dice spent: 2", pool 3. Same on an attack card (Glock, Possession). The dialog's only words are "Dice to spend".
- Evidence: .smoke/live/c/p10-gear/16-cp-activate.js, 17-cp-activate2.js · .smoke/live/s/p10-gear/out/*-16-cp-activate.json, *-17-cp-activate2.json
- Suspect: module/rules/check-card.js:606 returns null for too few dice; the caller doesn't warn.

### F-146 · S4 · ux · Item sheet, gear feats — A Possession's sheet shows the printed numbers, not the owner's
- Core and client: v14, GC
- Steps: 1. Carrier holds Electronic Warrior, Trap Master, Mother Hen, Clean and Polished. 2. Open "Radio, base (poss)" (Possession, printed PR 7, 25 miles). 3. Open "Security device (poss)" (PR 4). 4. Set the Glock (Possession) down for 25 hours of game time, pick it up, open it.
- Expected: the sheet's "On this agent" part shows what the item is as this agent uses it: Signal Rating 9 and the 25% longer increment (p199), Power Rating 6 (p200), Damage save +4 more (p199), and that Clean and Polished no longer counts for the Glock until cleaned (p199).
- Got: Power Rating 7, Range 25 miles; "On this agent" lists only Came from, Counts against, Quantity, Carried. The numbers are right where they're used (Pick Up a Signal's dialog starts at 9 / 165,000 ft; Set it up's hint and the bear trap card say PR 6), but nowhere on the item. The lapsed Glock's sheet says nothing (its attacks quietly drop back to price 1).
- Evidence: .smoke/live/c/p10-gear/04-ew-play.js, 06-tm-item.js, 18-cp-away.js · .smoke/live/s/p10-gear/out/*-04-ew-play.json, *-18-cp-away.json
- Suspect: module/sheets/item-facts.js ownedFacts doesn't read item.system.owned (signal, device, saveBonus) or unpolished.

### F-147 · S4 · text · Attack card, Set Defense — The "Set Defense" button opens a dialog titled "Set DC"
- Core and client: v14, GC
- Steps: 1. Carrier fires the Glock at the Bodyguard. 2. On the attack card press "Set Defense".
- Expected: the dialog says Defense, as the button does.
- Got: the dialog's title is "Set DC" (both times, Glock and M16 cards).
- Evidence: .smoke/live/c/p10-gear/15-cp-errors.js · .smoke/live/s/p10-gear/out/*-15-cp-errors.json

### F-148 · S3 · rules · Attack dialog, Unarmed Combat tricks — every trick offered for every action, a wrong pick rolled as no trick
- Core and client: v14, GC
- Steps: 1. Give Carrier Kicking Basics, Kicking Moves, Brawling Moves, Rolling Moves (and others). 2. Open the Field tab's
  unarmed attack at an adjacent Bodyguard. 3. Read the Trick list for each Action (Standard Attack, Kick, Pummel, Grapple,
  Disarm). 4. Choose Standard Attack with Guillotine Kick and roll (d20 19). 5. Choose Standard Attack with Sweep and roll.
- Expected: a trick is offered only with the action it names (p178, and each trick's own text, p186–191): Guillotine Kick and
  Power Kick only with Kick (p188); Sweep, Body Slam, Hip Toss and Double Hurl only on a Trip, Fake Out on a Feint, Torpedo on
  a Bull Rush, One Warning on a Threaten (those are offered correctly in the turn panel's maneuver trick picker); Shatter
  Weapon, Hand of God, Sticky Fingers and Weather the Storm work during Total Defense, not as an attack's trick.
- Got: the Trick list is the same 29 entries for all five actions, Sweep, Body Slam, Fake Out, Hip Toss, One Warning, Shatter
  Weapon and Vitalize among them. Standard Attack with Guillotine Kick: read-out and card show +24 (no −4), threat 20, and the
  card names no trick. Standard Attack with Sweep: the card names no trick. Nothing tells the player the trick was dropped.
  The knife's attack offers no unarmed trick, which is right (the weapon side is fine; F-117 is that problem for Melee Combat
  tricks).
- Evidence: .smoke/live/c/p10-unarmed/03-probe-tricks.js (out/…03-probe-tricks.json), 07-kicks.js ("std guillotine (wrong
  action)", "std sweep (trip trick)")
- Suspect: module/actions/attack/roll.js:531 builds `trickOptions` from every feat trick, with no action of its own; the
  roll (roll.js:684) keeps a trick only when `trickActionsOf(rule)` holds the action, so a wrong pick falls away unseen.

### F-149 · S4 · text · Feat save cards — "the condition" in place of its name
- Core and client: v14, GC
- Steps: 1. Carrier with Boxing Moves (or Brawling Moves, Dirty Fighting Basics/Moves, Kicking Moves, Wrestling Moves).
  2. Hit the Bodyguard with Wallop (or Haymaker, Low Blow, Eye Gouge, Guillotine Kick, a won Hip Toss); roll and apply the
  damage. 3. Read the save card that follows; press its Apply button.
- Expected: the card says what a failure brings (drunk for 1d4 rounds, nauseated for 1 round, sickened, blinded, reeling,
  fatigued; p187, p188, p191), on the line and on the button.
- Got: "Fails against DC 17 On a failure: the condition", button "Apply: the condition", afterwards "Applied: the
  condition". The condition itself lands correctly (a "Bodyguard Now Drunk" card, the status set).
- Evidence: .smoke/live/c/p10-unarmed/04-tricks-std.js, 05-wallop-probe.js, 06-apply-cond.js, 07-kicks.js, 14-maneuver-tricks.js
- Suspect: languages/en.json `featCondition` / `condition` consequence labels ("the condition"), used without the
  condition's name.
