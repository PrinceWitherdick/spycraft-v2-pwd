# Live test findings (2026-12)

The live test of `PLAN-live-test.md` (in git history at `1ced05bb`): the system played through the UI as a GC and players would, in a real Foundry
sandbox on the real default settings. Record only: the test changed no code. Started 2026-12-11 on `develop` at `828ef0bf`,
closed 2026-12-13. Start with "Fix batches"; each finding's steps are in its own section.

Severity: **S1** blocks play, loses data, or a player can't do what the game needs; **S2** a wrong number, rule or
permission; **S3** confusing, misleading or wrong words; **S4** polish.

## Summary

By severity, then number. "Fixed, not re-tested" is the pull request of 2026-12-13 (`d5f8e1da`), whose notes are in each section;
"held live" means this test met the fix in play.

| Id | Sev | Kind | Area | Title | State |
|---|---|---|---|---|---|
| F-027 | S1 | bug | Agent tokens | Agents' tokens have no vision and are Hostile by default: on a scene with token vision (v14's default) players see a black map | fixed, held live |
| F-028 | S1 | bug | Damage, cover | "Through the cover" makes the GC's selected token the cover: an NPC shooting a target behind a wall takes its own damage, and a standard NPC dies of it | fixed, not re-tested |
| F-322 | S1 | compat | Conditions, v13 | On Foundry 13 nothing in the system can give a condition: no dying, stunned, prone, flat-footed or anything else | fixed, not re-tested |
| F-001 | S2 | smoke | Conditions | Five of M211's new round-length tests in `m155-conditions` fail, alone as in the full run | fixed, not re-tested |
| F-002 | S2 | smoke | Security devices | `m53-gear`'s sensor Move test reads the moved area's `x` and finds none | fixed, not re-tested |
| F-010 | S2 | rules | Builder, Level 0 | A Level 0 agent with a home region can't be finished: the homeland Cultures focus is demanded, and can't be taken | fixed, held live |
| F-011 | S2 | bug | Career, Level 0 → 1 | Level 0 to 1 is a bare "Gain level": no level window, and the Level 1 skill points, focuses, proficiencies and feat are left unchosen with no warning | fixed, not re-tested |
| F-019 | S2 | rules | Career tab, vitality | A player can re-roll any past level's vitality from the Career tab, again and again, outside edit mode | fixed, not re-tested |
| F-024 | S2 | bug | NPC file, permissions | At Limited ownership a player gets the NPC's whole stat block: vitality and wounds, Defense, saves, attacks, attributes, skills, Threat Level and XP reward | fixed, not re-tested |
| F-031 | S2 | rules | Grapple | A character holding someone can still draw, reload and fire a gun: an info line, no refusal | fixed, not re-tested |
| F-048 | S2 | bug | Conflicts, Intel | Nothing opens the Intel window since M199: a won hack's core commands, late returns, memories, reveals out of reach | fixed, not re-tested |
| F-060 | S2 | rules | Wealth, Net Worth scale | At a 1/100 or 1/1,000 Net Worth scale, a pick bought with Net Worth still costs $100,000 a Caliber | fixed, not re-tested |
| F-062 | S2 | rules | Weapons, reach | A reach weapon takes the −5 "adjacent target" penalty at any distance | fixed, not re-tested |
| F-091 | S2 | rules | Feats | Bloodstain Resistant's Defense bonus never applies: not on the sheet, not offered when attacked | fixed, not re-tested |
| F-092 | S2 | rules | Contacts feats | A Contacts feat's favored contact keeps error range 1 on a Contact check; the feat's −2 should bring an associate's 2 to 0 | fixed, not re-tested |
| F-111 | S2 | rules | Follow-Up Shot, Hail of Fire | Repeatable on one count | fixed, not re-tested |
| F-112 | S2 | rules | Feat final attacks | Snap Shot, Cleave, Remiss and Double Twirl attack unarmed, not with the weapon | fixed, not re-tested |
| F-120 | S2 | bug | Sword Basics, player | From the player's page the far-side move posts "moves" but the token stays | fixed, not re-tested |
| F-127 | S2 | rules | Combat | Equilibrium Mastery's dodge bonus never reaches the check that resists a Trip | fixed, not re-tested |
| F-138 | S2 | rules | Combat Instincts | The strike back isn't aimed at the attacker who missed | fixed, not re-tested |
| F-139 | S2 | bug | Combat Instincts, player | The card isn't marked used after a player's press | fixed, not re-tested |
| F-150 | S2 | rules | Mother Hen | Its +4 never reaches a Possession's Damage save when a hit lands on the item | fixed, not re-tested |
| F-151 | S2 | rules | Signature and Trademark Gear | Their damage bonuses add up to +3, where the book's total is +2 | fixed, not re-tested |
| F-152 | S2 | rules | Signature Gear, critical miss | An attack's critical miss destroys the Signature Gear weapon | fixed, not re-tested |
| F-158 | S2 | bug | Leap, player | The move through an opponent's square is refused and the attack goes off from the old square | fixed, not re-tested |
| F-159 | S2 | rules | Mud in Your Eye | The +4 is never offered on the Feint it's for | fixed, not re-tested |
| F-166 | S2 | rules | Candidate | The two lowest attributes are read before the Talent, so the wrong one rises | fixed, not re-tested |
| F-172 | S2 | rules | Berserker rage, aftermath | A rage in a fight always counts as 1 round on v14 | fixed, not re-tested |
| F-174 | S2 | bug | Snap! | The failed save breaks no limb | fixed, not re-tested |
| F-183 | S2 | rules | Political Clout, Favors, Immunity | Each gives any item of its category, never the one thing it is for | fixed, not re-tested |
| F-184 | S2 | rules | Mark of a Professional, Skill Mastery | They take the error range to 0: a natural 1 is no longer an error, where the book stops it at 1 | fixed, not re-tested |
| F-197 | S2 | bug | Eye in the Sky | The button never hands out the spy satellite | fixed, not re-tested |
| F-198 | S2 | rules | Evasion | It works only against blasts: a trap's damage is still halved on a made save | fixed, not re-tested |
| F-216 | S2 | rules | Repair, vehicles | A broken vehicle in play can't be repaired with a Repair check | fixed, not re-tested |
| F-220 | S2 | rules | Eye of the Storm | The dodge bonus stays while flat-footed or held | fixed, not re-tested |
| F-236 | S2 | rules | No Fear, Iron Will | A raised stress or subdual threshold doesn't change when a save is due | fixed, not re-tested |
| F-251 | S2 | rules | Takedown quality | A subdual hit on an agent never asks for the takedown save | fixed, not re-tested |
| F-255 | S2 | rules | Armor Grace | The bonus only cancels the armor's penalty | fixed, not re-tested |
| F-277 | S2 | bug | Cross-Class Ability | A picked ability with a button has none: the player can't use it | fixed, not re-tested |
| F-278 | S2 | rules | Master Key | It doesn't lower the DC of software you write | fixed, not re-tested |
| F-279 | S2 | bug | Synchronized | Whoever was backed in an earlier round stays backed in every later one | fixed, not re-tested |
| F-286 | S2 | rules | Fortunes of War | The doubled DR ends with the round, not at the Soldier's next count | fixed, not re-tested |
| F-308 | S2 | rules | Brainy | Its Knowledge bonus is treated as insight, so Photographic Memory's +2 adds nothing or 1 | fixed, not re-tested |
| F-310 | S2 | rules | Armor Use, legacy abilities | Held from two classes, each class gives the full added-up stage again | fixed, not re-tested |
| F-319 | S2 | rules | Assembly | A tank, a jet fighter or a hotel can be built out of 5 Common Items | fixed, not re-tested |
| F-321 | S2 | compat | Organizations, v13 | No organization can be made, opened or imported on Foundry 13 | fixed, not re-tested |
| F-325 | S2 | rules | Serviceman | Its Suppressive Fire bonus never reaches a roll | fixed, not re-tested |
| F-326 | S2 | bug | Playboy | The free civilians are always refused | fixed, not re-tested |
| F-327 | S2 | bug | Test Subject | Natural attack and Alternate identity have no button, so the natural attack can't be had | fixed, not re-tested |
| F-003 | S3 | bug | Premades | The premade agents pack is stale: rebuilt today, all 14 change, 7 with their armor now worn | partly fixed, not re-tested |
| F-004 | S3 | compat | Packs, v13 | 21 core icons the packs use don't exist on Foundry 13: about 1,036 compendium entries show a broken picture | fixed, not re-tested |
| F-005 | S3 | compat | Macros, v13 | Foundry 13's server rejects the 5 macros of the Macros compendium: no `author` | fixed, held live |
| F-009 | S3 | bug | Archetypes | 6 of 14 archetypes finish with steps left open; Crusading Analyst's agent starts with a warning (its Contacts feat's contact missing) | fixed, not re-tested |
| F-012 | S3 | bug | Sheets, Agent Sheet setting | Changing the "Agent Sheet" setting with a sheet open reopens every agent sheet closed earlier, and logs `offsetWidth` errors | fixed, not re-tested |
| F-014 | S3 | rules | Level window, vitality | A player may type the level's vitality (up to the die's maximum) instead of rolling, and no roll is shown to the GC | fixed, not re-tested |
| F-017 | S3 | bug | Career, Undo this level | Undo this level keeps the class ability choice the level made, so its feat stays allowed and no warning names it | fixed, not re-tested |
| F-021 | S3 | rules | Agent file rail, vitality meter | The vitality meter goes below 0 ("-40" from 36 leaves -4) and nothing of p333 follows: no fatigued at 0, no overflow to wounds | fixed, not re-tested |
| F-022 | S3 | bug | Weapons, dropped | Off the map, a dropped weapon's pick-up is refused ("it must lie in the character's square"), yet its Attack draws it and fires | fixed, not re-tested |
| F-023 | S3 | bug | Agent file, permissions | At Limited ownership another player gets the whole agent file (every number, attack, skill, pin, the warnings banner), as at Observer | fixed, not re-tested |
| F-026 | S3 | bug | Initiative, player's sheet | From a page not on the fight's scene, a player's sheet Initiative button adds the agent to the combat a second time (two cards, two places in the order) | fixed, held live |
| F-029 | S3 | text | Attack card, total cover | Against total cover the card says "Hit (it beat the target's Defense)" and "Missed only because of cover" together | fixed, not re-tested |
| F-032 | S3 | ux | Grapple | The grapple benefit is chosen on the GC's page, never by the winning player | fixed, not re-tested |
| F-033 | S3 | rules | Damage, standard NPCs | A fire or blast hit's stress is added into the same Damage save: the DC rises and a failure kills | fixed, not re-tested |
| F-034 | S3 | bug | Stand off | An unconscious agent's player is asked whether to spend a die on a Stand off | fixed, not re-tested |
| F-035 | S3 | rules | Anticipate | Anticipate rolls against an opponent behind a wall with no penalty; Diversion is refused for the same target | fixed, not re-tested |
| F-036 | S3 | bug | Cheat fate | A pinned NPC that cheats fate is hidden but stays in the grapple; its holder stays vulnerable | fixed, not re-tested |
| F-037 | S3 | rules | Vehicles | Speed up works with no driver, or a dying one | fixed, not re-tested |
| F-038 | S3 | bug | Medicine, concentration | A failed First Aid leaves the medic Concentrating; every later hit asks a Concentration check, even while dying | fixed, not re-tested |
| F-039 | S3 | rules | Attacks, range | Past a weapon's maximum range the attack is warned about, then rolled and can hit | fixed, not re-tested |
| F-044 | S3 | bug | Conflicts, new chase | A vehicle's stored driver joins the conflict unasked and rolls for the side | fixed, not re-tested |
| F-045 | S3 | bug | Conflicts, check dialog | The read-out leaves out the conflict's modifier that the card adds | fixed, not re-tested |
| F-047 | S3 | rules | Conflicts, hacking | "No computer", or Internal Access with none, leaves the computer-gated Strategies open and the round's length at 0 | fixed, not re-tested |
| F-049 | S3 | bug | Conflicts, Lead buttons | The GC's Lead buttons can put the Lead at 0 or 10 without ending it; Next round runs on | fixed, not re-tested |
| F-051 | S3 | text | Conflicts, mismatched chase | The card shows "spycraft.attributesAbbr.undefined" for both checks | fixed, not re-tested |
| F-052 | S3 | rules | Conflicts, hacking | A back door opens every item-less system of the Prey's organization | fixed, not re-tested |
| F-053 | S3 | bug | Conflicts, Undo | No Undo after a player's Advantages deal stress | fixed, not re-tested |
| F-054 | S3 | bug | Conflicts, shared side | One player can roll the leader's check for another player's agent | fixed, not re-tested |
| F-056 | S3 | rules | Gear picks, restrictions | The gear picker and the Signature kit ignore the pick a mission's gear restriction takes: a pick past the total goes in, then the sheet warns | fixed, not re-tested |
| F-059 | S3 | rules | Wealth, Cash in | Cash in pays $10,000 × the bought score, not the statistic's current score: a granted +1 Lifestyle is left out | fixed, not re-tested |
| F-063 | S3 | rules | Weapons, supplements | The nine Bag Full of Guns qualities have no rules: a two-round burst fires 3 and hits 3, punishing deals no subdual | fixed, not re-tested |
| F-065 | S3 | ux | Ammunition, upgrades | New ammunition can't be loaded until its edit form's "Not installed" names a weapon; Reload loads the old rounds without a word | fixed, not re-tested |
| F-068 | S3 | bug | Intel files, briefings | Briefing times are core's "milliseconds since the world launched" shown as dates ("Dec 31, 4:08 PM"); a restart starts them again at 0 | fixed, not re-tested |
| F-069 | S3 | text | Conflicts, quick version | A quick conflict won by passing its check ends "A failed check decides it" | fixed, not re-tested |
| F-070 | S3 | bug | Level window, Review | The Review's Before column keeps the agent's conditions and After drops them: a sprawled agent's +1 Defense shows as 13 → 15, the sheet 14 | fixed, not re-tested |
| F-081 | S3 | docs | Guides, Rules Quick Reference | Four rules are wrong: the GC's dice per Caliber rise, deafened, an organization's Security, the Table of Ouch's lost attributes | fixed, not re-tested |
| F-082 | S3 | docs | Guides, GC's Guide | Instructions that no longer match: NPCs open on Modern, one Create button on the Conflicts page, no Intel Phase tick, no Testing group, no droplets | fixed, not re-tested |
| F-083 | S3 | docs | Guides, Player's Guide | Written for the Classic sheet: agents open on the Modern file, no "Derived values" step, Strategies aren't in a header menu | fixed, not re-tested |
| F-085 | S3 | ux | Driving Instincts, conflict auto-reveal | The call is cut off by the 5-second auto-reveal: the count runs on while the call dialog is open | fixed, not re-tested |
| F-086 | S3 | bug | Check dialog, Maneuver checks | The dialog's DC and read-out disagree with the card when chase feats change the check (DC 55 and +49 shown, the card rolls +19 against DC 25) | fixed, not re-tested |
| F-088 | S3 | ux | Bail Out!, chase hand | Long Gone opened by Bail Out! still shows its unmet requirement, and nothing says that picking it costs a crash | fixed, not re-tested |
| F-089 | S3 | text | Crash save card | The occupant's Reflex save card shows "spycraft.save.consequences.crash" on its failure line and its Apply button | fixed, not re-tested |
| F-093 | S3 | rules | Silver Tongue | Silver Tongue's wider Sense Motive error range is missed when the NPC's Sense Motive resists the holder's Taunt | fixed, not re-tested |
| F-094 | S3 | rules | Venomous Dialogue | Venomous Dialogue leaves the target Taunted, and the Taunt card still says it must attack the taunter | fixed, not re-tested |
| F-095 | S3 | rules | Glint of Madness | Glint of Madness's free Threaten can be taken again and again from one drop | partly fixed, not re-tested |
| F-096 | S3 | rules | Hard Core and Charmer | Hard Core (and Charmer) scale the disposition-adjusted time by 1/10, so a 1-minute Influence at an Unfriendly NPC takes 2 rounds | fixed, not re-tested |
| F-099 | S3 | ux | Check and save dialogs | A ticked feat box never changes the read-out | fixed, not re-tested |
| F-100 | S3 | rules | Swamp Training | Its hearing synergy is added to a passive Notice check | fixed, not re-tested |
| F-101 | S3 | rules | Aquatic Training | Nothing of it works underwater outside aquatic terrain | fixed, not re-tested |
| F-104 | S3 | ux | Turn panel | No feat or class ability actions on it | fixed, not re-tested |
| F-106 | S3 | bug | Attack dialog | Autofire Mastery's teammate +2 is missing from the read-out | fixed, not re-tested |
| F-107 | S3 | rules | Autofire Basics | Two-Shot Burst offered for hurled weapons and grenades | fixed, not re-tested |
| F-109 | S3 | bug | This… is my Boom Stick! | The club attack's read-out and card disagree | fixed, not re-tested |
| F-110 | S3 | bug | Flamethrower Basics | Read-out keeps imprecise's melee penalties | fixed, not re-tested |
| F-113 | S3 | rules | Snap Shot | Offered on any hit | fixed, not re-tested |
| F-114 | S3 | bug | Snap Shot | Once a round beaten by an older card | fixed, not re-tested |
| F-117 | S3 | rules | Attack dialog, Melee Combat tricks | Every melee feat trick is offered for every melee weapon; with the wrong weapon it is rolled with no bonus | fixed, not re-tested |
| F-118 | S3 | rules | Cleave Basics, Cleave Mastery | The cleave button is offered on every melee hit, before damage, the target unhurt | fixed, not re-tested |
| F-119 | S3 | rules | Fencing Basics, Flail Basics | Remiss and Double Twirl are offered after a miss that is an error | fixed, not re-tested |
| F-121 | S3 | bug | Spear Charge | The attack after the move keeps the distance from before it | fixed, not re-tested |
| F-122 | S3 | rules | Dueling Basics | The attack 5 ft. beyond Reach is treated as without the feat; its miss doesn't leave the attacker flat-footed | fixed, not re-tested |
| F-128 | S3 | rules | Feat Tree | A sneak attack dice prerequisite is never unmet, so an agent with none takes Bludgeon, Crippling Strike, Whack… unwarned | fixed, not re-tested |
| F-129 | S3 | rules | Check dialogs | Spider Basics: "Without it" in the kit choice brings back the −4 the feat waives, and the read-out counts a one-hand penalty the card drops | fixed, not re-tested |
| F-130 | S3 | ux | Peculiar Dodge, Misfortune | Reaction buttons stay on cards they can't change | fixed, not re-tested |
| F-131 | S3 | rules | Fortunate | The GC's die is a full GC die that outlasts the scene | fixed, not re-tested |
| F-132 | S3 | text | Fortunate, Fortune's Fool | "d4" said when a d6 arrives | fixed, not re-tested |
| F-133 | S3 | text | Attack card | A forced miss "fell short of the target's Defense" | fixed, not re-tested |
| F-134 | S3 | rules | Marks | "Career Level 1 only" not enforced when added later | fixed, not re-tested |
| F-137 | S3 | rules | The Dice are Hot | Synergy counts only the pool | fixed, not re-tested |
| F-140 | S3 | rules | Combat Expertise | Taken outside the Initiative Count, and −10 for +6 | fixed, not re-tested |
| F-141 | S3 | rules | Mobile Defense, Mobile Offense | Pressed with no Standard Move | fixed, not re-tested |
| F-142 | S3 | rules | Horde Supremacy | No +2 at Melee Range | fixed, not re-tested |
| F-143 | S3 | rules | Snake Strike | The die needs its own draw, which comes last | fixed, not re-tested |
| F-148 | S3 | rules | Attack dialog, Unarmed Combat tricks | Every trick offered for every action, a wrong pick rolled as no trick | fixed, not re-tested |
| F-153 | S3 | rules | Favored, Signature, Trademark Gear | The pick is a name, so a second item of the same name gets the bonuses and spends the favored die | fixed, not re-tested |
| F-160 | S3 | rules | Head Butt | In place of the unarmed damage, not on top of it | fixed, not re-tested |
| F-161 | S3 | rules | Movement, occupied squares | A player can end a move in a flat-footed character's square | fixed, not re-tested |
| F-162 | S3 | bug | Brawling Basics, Initiative | The sheet's Initiative leaves out the +2 the roll adds | fixed, not re-tested |
| F-173 | S3 | rules | Berserker rage, the fight's end | The bonus goes, the rage stays and can't be ended | fixed, not re-tested |
| F-175 | S3 | rules | Free-action grapple tricks | Only as the benefit of a won grapple check | fixed, not re-tested |
| F-177 | S3 | rules | Hand of God | A shot from 20 ft. away is turned back | fixed, not re-tested |
| F-178 | S3 | rules | Driving Punch | Picked in the attack dialog, no move is needed | fixed, not re-tested |
| F-179 | S3 | rules | Warrior's Grace | Its extra −2 ends with the round | fixed, not re-tested |
| F-190 | S3 | bug | I Can Swim, check dialog | Buying a banked rank leaves the read-out and the odds at the old bonus; the card rolls the new one | fixed, not re-tested |
| F-191 | S3 | bug | Well-Rounded, Field tab | The sheet's Cap stays at 15 for skills with 0 ranks; the card uses 20 | fixed, not re-tested |
| F-193 | S3 | bug | Photographic Memory, Field tab | The sheet's Knowledge total leaves out the feat's +2, which every Knowledge check adds | fixed, not re-tested |
| F-195 | S3 | ux | Training, level window | Nothing says the feat's 5 skill points are there to spend: "4 of 4 skill points spent", and nothing warns that they are left | fixed, not re-tested |
| F-196 | S3 | rules | Talented, Well-Rounded | Taken after Level 1, they reach back: free ranks for those bought before, and refunded points | fixed, not re-tested |
| F-199 | S3 | rules | Skill Mastery | Which skill it is for is never asked, and its box is on every skill | fixed, not re-tested |
| F-200 | S3 | rules | Evasion III | Take 10 is offered only on the sheet's own save, never on a blast's or a trap's | fixed, not re-tested |
| F-201 | S3 | rules | Procure | The 2 extra in Reserve may only be Common Items, never gear picks | fixed, not re-tested |
| F-202 | S3 | ux | Gear Picker, Gear Prep | The pick a Caliber higher can't be made there | fixed, not re-tested |
| F-203 | S3 | text | Master Thief | Refused on a check with no DC, in another ability's name | fixed, not re-tested |
| F-204 | S3 | bug | Feat Tree, Intense Study | A feat the +2 career levels allow shows as locked | fixed, not re-tested |
| F-205 | S3 | rules | Ph.D. | Every skill is offered, not only the class's | fixed, not re-tested |
| F-206 | S3 | bug | Electronics Familiarity | The sheet's Electronics leaves out the +1 the roll adds | fixed, not re-tested |
| F-207 | S3 | rules | Stash It, Wired for Sound | The card charges a half action for a full action | fixed, not re-tested |
| F-208 | S3 | bug | Faculty | The helpers' token is Hostile | fixed, not re-tested |
| F-217 | S3 | rules | Drivers Only, firmpoints | Gunnery, Most Lethal and Vehicular Instinct pass over a weapon mounted on a firmpoint | fixed, not re-tested |
| F-218 | S3 | bug | Soup Her Up | The car's own unlinked token counts as another vehicle | fixed, not re-tested |
| F-221 | S3 | rules | Trigger-Happy | The final attack can be taken on someone else's Initiative Count | fixed, not re-tested |
| F-222 | S3 | rules | No Hard Feelings | Domination's aftermath and the GC's Shift disposition aren't softened | fixed, not re-tested |
| F-223 | S3 | ux | Gun-Fu | The free final attack is only a line on the card | fixed, not re-tested |
| F-224 | S3 | rules | Gun-Fu | A firearm somebody else dropped can't be picked up | fixed, not re-tested |
| F-227 | S3 | bug | Cover identity | Given a name of its own it stops being a cover identity | fixed, not re-tested |
| F-228 | S3 | rules | Perfect Cover | A second die replaces the first, and can lower the identity | fixed, not re-tested |
| F-229 | S3 | rules | Perfect Cover | A Dramatic Conflict reads the printed Power Rating | fixed, not re-tested |
| F-230 | S3 | rules | Plausible Deniability | Looking into his own cover identity errs no more than usual | fixed, not re-tested |
| F-233 | S3 | rules | Circumstantial Evidence | The immunity is offered by a blown identity, and by one not in use | fixed, not re-tested |
| F-234 | S3 | ux | Turn panel | It opens over the question a fight's start asks the player who goes first | fixed, not re-tested |
| F-235 | S3 | text | Interpreter, Trust Me… | The team check's card names the wrong roller | fixed, not re-tested |
| F-237 | S3 | rules | …I Know What I'm Doing | The bonus d10 is given at any DC | fixed, not re-tested |
| F-238 | S3 | rules | Insane Stunt | "That's Impossible!" is open in any vehicle, not only a personal one | fixed, not re-tested |
| F-241 | S3 | rules | Tempo, Surge of Speed | The extra half action is lost when nothing was spent yet, and a teammate may not take theirs on the Tactician's count | fixed, not re-tested |
| F-242 | S3 | rules | Wily, budget dial | With the dial at Enforce, Regroup and Joint Action are refused before Wily can make them free | fixed, not re-tested |
| F-243 | S3 | bug | Turn panel | It stays open after the fight ends, and still takes presses in the next fight | fixed, not re-tested |
| F-244 | S3 | bug | Field of Expertise | The sheet leaves its bonus out, and so does the dialog when the key skill has focuses | fixed, not re-tested |
| F-246 | S3 | rules | Breakthrough, Bamboozle | The key skill's total leaves out the field's own bonus, and Breakthrough misses checks it is for | fixed, not re-tested |
| F-247 | S3 | bug | Directed check | One on "Other use" helps nobody and says "spycraft.checks.null" | fixed, not re-tested |
| F-250 | S3 | bug | Attack card, Cheap Shot | Activating the threat after the damage roll wastes the die, and Cheap Shot's benefits stay | fixed, not re-tested |
| F-253 | S3 | rules | Juggernaut | Half the damage is always converted, without asking | fixed, not re-tested |
| F-256 | S3 | rules | Cyclone | The secret weapon's Signature and Trademark Gear damage is left out | fixed, not re-tested |
| F-258 | S3 | rules | True Believer | The better disposition outlasts its minutes, willing special characters are left out, and "Other use" checks miss the +4 | fixed, not re-tested |
| F-259 | S3 | rules | Crusade | Never offered when the Advocate resists, and not for a skill By Any Means made a class skill | fixed, not re-tested |
| F-260 | S3 | rules | Cover-Up | Search checks can't be made harder | fixed, not re-tested |
| F-261 | S3 | rules | Behind the Scenes | The city ability works from more than 500 miles away | fixed, not re-tested |
| F-263 | S3 | rules | Convincing | Never offered against a Notice check, the one that spots a disguise | fixed, not re-tested |
| F-264 | S3 | rules | Quick Change | It takes a disguise the dialog itself puts at 3d4 + 3d6 minutes | fixed, not re-tested |
| F-265 | S3 | rules | 1,000 Faces | A persona is made with no disguise on | fixed, not re-tested |
| F-270 | S3 | rules | Traceless | It bars trackers while its holder is still there | fixed, not re-tested |
| F-271 | S3 | rules | Berserker Mastery | Its Intimidate checks are refused while raging | fixed, not re-tested |
| F-272 | S3 | rules | Enraged, Berserker Basics | A second rage changes nothing, where it should make the agent frenzied | fixed, not re-tested |
| F-273 | S3 | rules | Martial Arts, Kick | Only one of the Kick's two Strength modifiers is replaced | fixed, not re-tested |
| F-274 | S3 | rules | Bounce, Grenade Basics | Grenades are never offered the Bounce trick | fixed, not re-tested |
| F-275 | S3 | rules | CQB Supremacy, Sharpshooter Basics | Together they take 1/4 off cover, not 1/2 | fixed, not re-tested |
| F-280 | S3 | rules | Complex Substitution | A requested code doesn't get the +5 | fixed, not re-tested |
| F-282 | S3 | rules | Overrun | It can be declared in any round and in any terrain | fixed, not re-tested |
| F-287 | S3 | rules | Mow Down | The extra final attack is allowed against a special character | fixed, not re-tested |
| F-288 | S3 | rules | Big Stick | The pick a Caliber higher can be any weapon, not only one of the chosen proficiencies | fixed, not re-tested |
| F-289 | S3 | rules | Weapon Specialist | A proficiency the agent doesn't have is offered and works | fixed, not re-tested |
| F-290 | S3 | rules | Drained | Class ability choices of the drained levels stay | fixed, not re-tested |
| F-292 | S3 | bug | Conditions in rounds, Mental Leap | Outside a fight they end as soon as the clock moves at all | fixed, not re-tested |
| F-296 | S3 | bug | Protect the Package | Named by the player during a fight, the cargo's Initiative Count doesn't rise | fixed, not re-tested |
| F-297 | S3 | rules | Protect the Package | An item can't be named as cargo | fixed, not re-tested |
| F-300 | S3 | rules | The Getaway | A lost round doesn't spend its use | fixed, not re-tested |
| F-301 | S3 | ux | Reliable, Retired | The lowest and highest attribute choices offer all six, a wrong one is accepted and named on the sheet though another attribute changed, and a tie is settled without a word | fixed, not re-tested |
| F-302 | S3 | rules | Gifted | Its one skill is asked twice, so the class skill and the raised result cap can go to two different skills | fixed, not re-tested |
| F-304 | S3 | rules | Clever, Vigilant | The surprise bonus can't be added to an Ambush, nor to the Notice or Search check that opposes one | fixed, not re-tested |
| F-311 | S3 | rules | Shoot First | After a surprise round, the first standard round gives no doubled dice | fixed, not re-tested |
| F-312 | S3 | rules | Armor Use | The free piece of armor can be taken in the field | fixed, not re-tested |
| F-317 | S3 | rules | Sum Up | Intel Phase abilities used already this mission stay used | fixed, not re-tested |
| F-320 | S3 | rules | Assembly | The armor table is split in five, and compendium folders count as gear tables | fixed, not re-tested |
| F-323 | S3 | compat | Conditions in rounds, v13 | Outside a fight, and once the fight is over, they never end, however far the clock moves | fixed, not re-tested |
| F-324 | S3 | compat | Second GC, v13 | Starting or playing a conflict and ending a round are refused to a second GC, in words that say something else | fixed, not re-tested |
| F-328 | S3 | bug | Builder, Origin step | The focus a Specialty names stays ticked when another Specialty is chosen | fixed, not re-tested |
| F-329 | S3 | rules | Test Subject, Seductive | The +4 counts on checks that don't shift disposition, and not on Slander | fixed, not re-tested |
| F-006 | S4 | compat | Core API, v14 | 12 calls to `foundry.utils.objectsEqual` log v14's deprecation warning, on every page as it loads | fixed, not re-tested |
| F-007 | S4 | ux | Builder, Gear Picker | With "Only what still fits" off, the Gear Picker takes a Possession too high for the picks without a word | fixed, not re-tested |
| F-008 | S4 | compat | Builder, archetypes | Building Impossible Operative, Digital Ghost or Jungle Commando logs core's `flags.exportSource` deprecation 3 times | fixed, smoke test passes on 14 |
| F-013 | S4 | text | Level window, Level 20 | The Level 20 window's Review ends "The next level needs — XP." | fixed, not re-tested |
| F-016 | S4 | ux | Mission Ledger | An agent made while the Mission Ledger is open isn't on it until the ledger is closed and reopened | fixed, not re-tested |
| F-018 | S4 | bug | Test macros | The "(TEST ONLY) Level 5 Agents" macro's 12 agents all start with sheet warnings (mission picks over, open class choices, missing feats) | fixed, not re-tested |
| F-020 | S4 | ux | Agent file, Career tab | At 720 px the greyed "Level up" button covers the XP figures, and its words are near unreadable in both looks | fixed, not re-tested |
| F-025 | S4 | text | Check dialog and card | The one-hand −4 is "Other −4" on the card and missing from the dialog's read-out; cards say "Takes 1 minutes", "1 half actions", "1 free actions" | fixed, not re-tested |
| F-030 | S4 | ux | Turn panel | A player who reloads mid-turn doesn't get the turn panel back by itself (the combat window does come back) | fixed, not re-tested |
| F-040 | S4 | ux | Turn panel | The panel goes stale: new weapons missing, a dead target still aimed at, left open after the combat is deleted | fixed, not re-tested |
| F-041 | S4 | bug | NPC stat block | Copy and import changes the NPC: a group type, 76 XP for 75, default Damage save grade, no source | fixed, not re-tested |
| F-042 | S4 | text | Cards | A critical's forced failure, reeling's +20 and a load's shorter range go unexplained on the cards | fixed, not re-tested |
| F-043 | S4 | ux | Chat | Each round's end is posted twice; a blast rolls saves for and "hurts" the dead | fixed, not re-tested |
| F-046 | S4 | text | Conflicts | Words across the window and cards: "(s)" plurals, year-0 dates, raw minutes, grammar, a record that adds rounds | fixed, not re-tested |
| F-050 | S4 | bug | Check dialog | The odds ignore the result cap ("5% against DC 21" with a cap of 15) | fixed, not re-tested |
| F-055 | S4 | ux | Conflicts, shared side | Teammates see only "Picked by …", not the side's card, and a second pick replaces the first silently | fixed, held live |
| F-057 | S4 | ux | Gear picker | A resource held at one Caliber shows as held ("Put it back") on its row at every Caliber; rows are out of Caliber order; above-Caliber rows say "No room" | fixed, not re-tested |
| F-058 | S4 | text | Wealth, Move Wealth | The Move Wealth card prints the new numbers on both sides ("Lifestyle 1 → 1") | fixed, not re-tested |
| F-061 | S4 | ux | Gear picker | The Intel Phase's gear picker is see-through: the window behind shows through its title bar and lists | fixed, not re-tested |
| F-064 | S4 | ux | Attack dialog, finesse | The Finesse box comes ticked even when Dexterity is lower than Strength, cutting the damage | fixed, not re-tested |
| F-066 | S4 | ux | Gadgets | Heal goes to whoever the GC last targeted; a destroyed Mechanism keeps Use and Recharge buttons that do nothing | fixed, not re-tested |
| F-067 | S4 | ux | Vehicle sheet | The stat line keeps the printed Acceleration and MPH after upgrades and a boost change them | fixed, not re-tested |
| F-071 | S4 | bug | Mission Ledger, Intel Phase | Clear turns the new mission's Intel Phase off without a word, and the warning that follows points to a Mission page tick that no longer exists | fixed, not re-tested |
| F-072 | S4 | ux | Request a Roll | A player with three agents in a request gets three stacked popups, and an agent's stays offering Roll after they roll from the card | fixed, held live |
| F-073 | S4 | ux | Fight wrap-up, Rest | Rest opens a "lets time pass" dialog for every combatant in turn, NPCs too, each with its own "Move the game clock" tick | fixed, not re-tested |
| F-074 | S4 | text | Initiative, dramatic scene | Opponents' doubled Initiative in a dramatic scene isn't on the card: the card says 11, the tracker 22 | fixed, not re-tested |
| F-075 | S4 | rules | Request a Roll, villains | A GC-requested Notice check takes the player's leftover target and its mastermind rules ("Aimed at Crime Lord … 2 more action dice") | fixed, not re-tested |
| F-076 | S4 | text | Game Control, cards | "1 GC dice", "+1 action dice", "1 square(s)", "1 hour(s)" across the qualities window, the ledger, Crossroads and the GC's cards | fixed, not re-tested |
| F-077 | S4 | ux | Mission location globe | City labels overlap ("Algeciras" over "Gibraltar") | fixed, not re-tested |
| F-078 | S4 | ux | Respec | The current level's button in the level strip shows no number | fixed, not re-tested |
| F-079 | S4 | ux | New mission | A dramatic scene left on carries into the next mission's Intel Phase, the Mission page's tick still ticked | fixed, not re-tested |
| F-080 | S4 | text | Agent file, Dossier | The Subplots panel says "1 of 1 active" for a Subplot the GC hasn't activated ("Not active this mission") | fixed, not re-tested |
| F-084 | S4 | bug | Test macros, McGunz | McGunz's two Attack Mechanism weapons can't fire ("no working Mechanism behind it"), so the laser and arc animations can't be tried | fixed, not re-tested |
| F-087 | S4 | ux | Check dialog, feat boxes | Boxes for Maneuver-only feats on every skill check, ticked or not to no effect; "One Hand on the Wheel: One Hand on the Wheel: …" | fixed, not re-tested |
| F-090 | S4 | rules | Crew Dog | Crew Dog's d6 stays after its holder leaves the vehicle; the card itself says it's lost then | fixed, not re-tested |
| F-097 | S4 | rules | Simply Irresistible | Simply Irresistible's cheaper error activation for opponents isn't encoded | fixed, not re-tested |
| F-098 | S4 | text | Style feats | Style feat wording: "a academic/exotic/entertainment", "Contacts's", "partners" for a lieutenant, Glint's button names the feat twice | fixed, not re-tested |
| F-102 | S4 | text | Heat exposure card | Firefighter Training's slower doses are shown at the usual rate | fixed, not re-tested |
| F-103 | S4 | text | Forensics card | Tracking Mastery's −1 Challenge is credited to "the campaign" | fixed, not re-tested |
| F-105 | S4 | ux | Agent file rail | A three-digit vitality is clipped | fixed, not re-tested |
| F-108 | S4 | text | Attack dialog | Feat lines' words | fixed, not re-tested |
| F-115 | S4 | ux | Bullseye | Trade-off offered where it can't apply | fixed, not re-tested |
| F-116 | S4 | ux | Agent file, Field tab | Attacks table cramped | fixed, not re-tested |
| F-123 | S4 | ux | Trip card, gear bonuses | A gear bonus that doesn't count is listed as if it did | fixed, not re-tested |
| F-124 | S4 | text | Knife Basics | The final-attack dialog says a stowed knife "isn't in hand" | fixed, not re-tested |
| F-125 | S4 | text | Furious Stance | Its count entries carry no label | partly fixed, not re-tested |
| F-126 | S4 | rules | Polearm Basics | Its +1 Defense isn't typed as a gear bonus | fixed, not re-tested |
| F-135 | S4 | text | Chance feats on cards | Changes shown with no source | fixed, not re-tested |
| F-136 | S4 | text | Black Cat, Fortunate | Card grammar | fixed, not re-tested |
| F-144 | S4 | text | Cards | A raw formula, a hidden die, a wrong reason | fixed, not re-tested |
| F-145 | S4 | ux | Check card, Activate error | Spending fewer dice than an error's price does nothing and says nothing | fixed, not re-tested |
| F-146 | S4 | ux | Item sheet, gear feats | A Possession's sheet shows the printed numbers, not the owner's | fixed, not re-tested |
| F-147 | S4 | text | Attack card, Set Defense | The "Set Defense" button opens a dialog titled "Set DC" | fixed, not re-tested |
| F-149 | S4 | text | Feat save cards | "the condition" in place of its name | fixed, not re-tested |
| F-154 | S4 | ux | Agent file, set-aside gear | A favored item set aside for the mission looks ready on the Field and Gear tabs | fixed, not re-tested |
| F-155 | S4 | ux | Abilities tab, feat rows | A feat's chosen option or item isn't on its row, so two copies read the same | partly fixed, not re-tested |
| F-156 | S4 | rules | Clean and Polished, Tool Shed | Their hour doesn't move the game clock, though other timed abilities' time does | partly fixed, not re-tested |
| F-157 | S4 | text | Gear Check, Tool Shed and Favored Gear dialogs | A box with no amount and a stray colon, a cut-off title, a doubled Caliber | fixed, not re-tested |
| F-163 | S4 | ux | Shatter Weapon | The Smash starts on scenery, the attacker's weapon last in the list | fixed, not re-tested |
| F-164 | S4 | ux | Fling | The thrown character's token stays where it was | fixed, not re-tested |
| F-165 | S4 | text | Atemi | "Someone's Vital Points Basics" | fixed, not re-tested |
| F-167 | S4 | text | Check and save cards, insight | Every insight bonus is labelled "Origin", whatever feat gave it (all 15 Basic Skill feats, Career Agent) | fixed, not re-tested |
| F-168 | S4 | text | Breaking Points, Hold Out | The round's pace line names both feats, whichever was used | fixed, not re-tested |
| F-169 | S4 | rules | Safe House | It can be declared again and again in one scene, and where the agent is isn't asked | partly fixed, not re-tested |
| F-170 | S4 | ux | Candidate | A tie is settled by itself, with no warning, and the feat always says "not chosen yet" | fixed, not re-tested |
| F-171 | S4 | ux | Feat Tree window | A tree's count reads as "taken of total": "Basic Skill 15/0" once all 15 are taken | fixed, not re-tested |
| F-176 | S4 | text | Prone Stance, Trip card | "is Sprawled" when the agent is made prone | fixed, not re-tested |
| F-180 | S4 | ux | Master's Art | The attribute is asked twice | fixed, not re-tested |
| F-181 | S4 | ux | Attack dialog, read-out | The words for other actions are cut off | fixed, not re-tested |
| F-182 | S4 | text | Black Palm | "poisons" after the save shrugged it off | partly fixed, not re-tested |
| F-185 | S4 | ux | Check card, Re-roll | On an older card the re-roll choice still lists, first, the feat with no uses left; picked, it is refused and nothing is re-rolled | fixed, not re-tested |
| F-186 | S4 | text | Check dialog, taking 20 | With Attention to Detail the refusal still says an error range of 1–2 is too wide, the very range the feat allows | fixed, not re-tested |
| F-187 | S4 | ux | Knowledge dialog | The Skill Masteries' boxes don't say which skills they are about, and two copies read the same | fixed, not re-tested |
| F-188 | S4 | text | Agent file, ranks over the maximum | The warning names no skill and gives the wrong limit (4) for Unlocked Potential's skill, whose limit is 7 | fixed, not re-tested |
| F-189 | S4 | ux | Depth of Study | Its extra fortes are shown nowhere: "Free focuses: 0 of 0 left", then "Cultures 4/2" | fixed, not re-tested |
| F-192 | S4 | rules | Talented | Its +5 result cap stops at 60, a limit the book gives the origins and Well-Rounded but not Talented | fixed, not re-tested |
| F-194 | S4 | text | Photographic Memory, Knowledge dialog | The dialog still says Knowledge checks are passive and seen by the GC, though the feat makes them active | fixed, not re-tested |
| F-209 | S4 | ux | Subvert | A Strategy it bars gives no reason | fixed, not re-tested |
| F-210 | S4 | ux | Flawless Search | The dialog says 0% for a check that can't fail but on an error | fixed, not re-tested |
| F-211 | S4 | ux | Request Check, Procure | "In a city" is asked twice, and the refusal doesn't name the box | fixed, not re-tested |
| F-212 | S4 | text | Flawless Search | "a Analysis" in its description | fixed, not re-tested |
| F-213 | S4 | text | Uncanny Dodge IV | The save's card says the count drops 2 when it drops 1 | fixed, not re-tested |
| F-214 | S4 | ux | Check dialog, class options | Ticks with only the ability's name, for rules that apply by themselves | fixed, not re-tested |
| F-215 | S4 | text | Global Search | Its name says "2/session" at Level 20; the uses are per mission | fixed, not re-tested |
| F-219 | S4 | text | Soup Her Up | The card charges 30 minutes for every improvement each time, not for those changed | fixed, not re-tested |
| F-225 | S4 | ux | Executive Decision | At Caliber V its upgrades are shown nowhere | fixed, not re-tested |
| F-226 | S4 | text | Gun-Fu | The Disarm and pick-up words contradict themselves | fixed, not re-tested |
| F-231 | S4 | ux | Perfect Cover, Permanent Record | The item shows its printed Power Rating while it is raised | fixed, not re-tested |
| F-232 | S4 | rules | Usual Suspects | The team's identities leave out what Perfect Cover adds | fixed, not re-tested |
| F-239 | S4 | rules | Fall Guy | Collision and dealt falling damage is cut off the total, not off each die | fixed, not re-tested |
| F-240 | S4 | text | Crash save card | It says the full damage was taken after Fall Guy cut it | fixed, not re-tested |
| F-245 | S4 | ux | Field of Expertise, Re-roll | Two re-rolls with the same name | fixed, not re-tested |
| F-248 | S4 | rules | Brain Trust | A key skill with focuses never stands in for a team check | fixed, not re-tested |
| F-249 | S4 | ux | Versatility | It offers and takes skills that are class skills already | fixed, not re-tested |
| F-252 | S4 | rules | Strut | It can be taken rounds later, not only with the next half action | fixed, not re-tested |
| F-254 | S4 | ux | Nimble, Jump card | The die is spent when the Acrobatics check is closed, and two wrong words on its cards | fixed, not re-tested |
| F-257 | S4 | rules | Secret Weapon, Cyclone | Before Level 5 any melee or hurled weapon will do | fixed, not re-tested |
| F-262 | S4 | text | Behind the Scenes | Its row says DC 30 at most where it reaches 40 | fixed, not re-tested |
| F-266 | S4 | text | Bald-Faced Lie | The card says the NPC believes it, also where a Will save is due, and after it's made | partly fixed, not re-tested |
| F-267 | S4 | rules | Smooth Operator | Its feats go on working after End mission, until New mission | fixed, not re-tested |
| F-268 | S4 | ux | Cold Read | Refused for a character with no token, where the Faceman's other abilities take a name | fixed, not re-tested |
| F-269 | S4 | ux | Abilities tab | An ability with a button has its name cut short by its list of levels | fixed, not re-tested |
| F-276 | S4 | rules | Bug Basics | Its Possession is a pack of four bugs, not one | fixed, not re-tested |
| F-281 | S4 | rules | Synchronized | It can be declared late in the round, after the others have acted | fixed, not re-tested |
| F-283 | S4 | rules | Serendipity | The Pointman can't turn the GC's 4 dice down and keep the use | fixed, not re-tested |
| F-284 | S4 | ux | Orders | An order with no words closes without a word and nothing is given | fixed, not re-tested |
| F-285 | S4 | text | Custom 'Ware, Request Check | Two warnings say the wrong thing | fixed, not re-tested |
| F-291 | S4 | rules | Calculating | Each die spent on one roll is replaced, not only the lowest | fixed, not re-tested |
| F-293 | S4 | rules | Bait and Switch | A teammate's check counts as an opponent's | fixed, not re-tested |
| F-294 | S4 | ux | Bait and Switch, 100 Moves Ahead | The d4 waits on a card the player can't see, and a failed check doesn't say who decides what it tells | fixed, not re-tested |
| F-295 | S4 | rules | Cool Customer | It can be used in the middle of a scene | fixed, not re-tested |
| F-298 | S4 | rules | You Better Think Again | The free Stand Off doesn't lower the Initiative Count by 5 | fixed, not re-tested |
| F-299 | S4 | rules | Protect the Package | A new cargo gets the matching cover identity of the old one | fixed, not re-tested |
| F-303 | S4 | ux | Disciplined | A choice of focus skill that changes nothing, and the sheet goes on saying it isn't made | fixed, not re-tested |
| F-305 | S4 | rules | Caustic | The free Cheap Shot works on any attribute or Speed, not only Charisma | fixed, not re-tested |
| F-306 | S4 | rules | Persistent | Its use is spent on a retry that had no penalty to waive, when the GC hasn't applied the failed check | fixed, not re-tested |
| F-307 | S4 | ux | Caustic, Persistent, Veteran | The once-a-session rule isn't on the Talent's row | fixed, not re-tested |
| F-309 | S4 | ux | Classic sheet, Feat abilities | The feat tree icon is drawn over the count | fixed, not re-tested |
| F-313 | S4 | rules | Safe Attack | The miss that hits an adjacent character can't be had at any price | fixed, not re-tested |
| F-314 | S4 | ux | Crowd Control | The GC's reminder leaves out the instructed NPCs who aren't in the fight | fixed, not re-tested |
| F-315 | S4 | ux | First Strike | The round after, without any action, is only a note | fixed, not re-tested |
| F-316 | S4 | rules | Plan of Action | A Knowledge check's error still costs 1 die | fixed, not re-tested |
| F-318 | S4 | rules | Sum Up | That it needs a city is said nowhere | fixed, not re-tested |
| F-330 | S4 | rules | Contract Professional, Jack-of-all-Trades | The same skill can be chosen again at a later level | fixed, not re-tested |
| F-331 | S4 | rules | Pilot, Sailor and others | The Specialty's forte can go in any focus | fixed, not re-tested |
| F-332 | S4 | rules | Student | His own skills' synergy isn't raised, and the card promises more than counts | fixed, not re-tested |
| F-333 | S4 | ux | Clergyman | The religion is never asked for, and the reminder to choose it never goes | fixed, not re-tested |

## Fix batches

The open findings, grouped so that one piece of work covers each group. A finding is in one batch only. The order is the one to
fix them in: what stops play first, then shared causes, then single rules, then words.

1. **Foundry 13 and the length of a round** (6). F-323 and F-292 are one cause, `CONFIG.time.roundTime` at 0. F-322 comes first: no condition lands on 13.
   **S1** F-322 · **S2** F-321 · **S3** F-004, F-292, F-323, F-324
2. **Things an agent has but can't use** (10). Actions, picks and uses with no button, a button that is always refused, or a row that doesn't say what it gives.
   **S2** F-197, F-277, F-326, F-327 · **S3** F-104, F-202, F-223 · **S4** F-155, F-269, F-307
3. **One total for the sheet, the read-out and the card** (15). Each works out the number by itself, so they disagree.
   **S3** F-086, F-099, F-106, F-109, F-110, F-129, F-162, F-190, F-191, F-193, F-206, F-244, F-246 · **S4** F-181, F-210
4. **Boxes, tricks and reactions offered where they can't apply** (18). The dialogs offer by name or kind, not by whether the rule applies.
   **S3** F-107, F-113, F-117, F-118, F-119, F-130, F-141, F-148, F-178, F-199, F-203, F-259, F-263 · **S4** F-087, F-115, F-187, F-214, F-254
5. **Moves and reactions on a player's page** (9). The player's client is refused the move, or the attack keeps the old place; and the turn panel.
   **S2** F-120, F-138, F-139, F-158 · **S3** F-121, F-161, F-234, F-243 · **S4** F-164
6. **When and how often in a fight** (15). Uses per round and Initiative Count, and actions taken out of turn.
   **S2** F-111 · **S3** F-114, F-122, F-140, F-142, F-143, F-221, F-241, F-242, F-282, F-311 · **S4** F-252, F-281, F-298, F-315
7. **Attack, defense and damage bonuses** (21). Wrong weapon, wrong amount, or a bonus that never arrives.
   **S2** F-091, F-112, F-127, F-159, F-220, F-255, F-310, F-325 · **S3** F-160, F-177, F-217, F-250, F-253, F-256, F-273, F-274, F-275, F-287 · **S4** F-239, F-257, F-313
8. **Conditions, saves and rage** (12). How long they last, and when the save is due.
   **S2** F-172, F-174, F-198, F-236, F-251, F-286 · **S3** F-173, F-175, F-179, F-200, F-271, F-272
9. **Error ranges, retries and dice** (15). Where the book stops a range at 1, and what a die or retry costs.
   **S2** F-092, F-184 · **S3** F-093, F-131, F-137, F-237, F-247 · **S4** F-145, F-185, F-245, F-248, F-283, F-291, F-306, F-316
10. **Attributes, skills and picks on an agent** (30). Origins, the builder, the level window and the Feat Tree. F-166, F-301 and F-170 share the highest and lowest attribute code.
   **S2** F-166, F-308 · **S3** F-003, F-128, F-134, F-195, F-196, F-204, F-205, F-290, F-301, F-302, F-304, F-328, F-329 · **S4** F-008, F-126, F-170, F-171, F-180, F-188, F-189, F-192, F-249, F-303, F-305, F-330, F-331, F-332, F-333
11. **Gear, requests and the Intel Phase** (25).
   **S2** F-150, F-151, F-152, F-183, F-216, F-278, F-319 · **S3** F-153, F-201, F-218, F-224, F-280, F-288, F-289, F-312, F-317, F-320 · **S4** F-146, F-154, F-156, F-211, F-219, F-225, F-276, F-318
12. **Identities, disguise and dealing with people** (29).
   **S3** F-094, F-095, F-096, F-208, F-222, F-227, F-228, F-229, F-230, F-233, F-258, F-260, F-261, F-264, F-265, F-270, F-296, F-297 · **S4** F-097, F-169, F-231, F-232, F-267, F-268, F-293, F-294, F-295, F-299, F-314
13. **Dramatic Conflicts, chases and vehicles** (9).
   **S2** F-279 · **S3** F-085, F-088, F-100, F-101, F-238, F-300 · **S4** F-090, F-209
14. **Words on cards, dialogs and sheets** (38). Text and layout alone; F-089 shows a raw key.
   **S3** F-089, F-132, F-133, F-207, F-235 · **S4** F-098, F-102, F-103, F-105, F-108, F-116, F-123, F-124, F-125, F-135, F-136, F-144, F-147, F-149, F-157, F-163, F-165, F-167, F-168, F-176, F-182, F-186, F-194, F-212, F-213, F-215, F-226, F-240, F-262, F-266, F-284, F-285, F-309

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
| 10 Feats | 314 | 188 | 126 | 0 | 0 |
| 11 Class abilities, Talents, Specialties | 370 | 250 | 120 | 0 | 0 |
| 12 Foundry 13, short | 7 | 4 | 3 | 0 | 0 |

Status 2026-12-13 (closed): every phase is done, with 332 findings: 3 S1, 46 S2, 156 S3 and 127 S4. The fixes for F-001…F-084
came into develop at 17:40 that day; 80 findings are fixed there and 252 are open: 1 S1, 36 S2, 120 S3 and 95 S4.

Status 2026-12-16: the 14 fix batches are built on `claude/nifty-hopper-asl2ut` (`PLAN-live-test-batches.md`, in git history
at `5ff23352`, which holds each batch's smoke batches and questions). Of the 252: 243 fixed and 8 partly fixed, none re-tested on Foundry yet; F-008 waits for
a stack trace on Alex's machine.

Status 2026-12-16 (after the local run): the batches are merged into `develop`, and their smoke tests ran in the full run on
Foundry 14; `PLAN-live-test-batches.md` at `5ff23352`, "Local run", has the results. F-008 is fixed (`49582670`) and the premades are
rebuilt (F-003, `b2ae59b9`). In the Summary, "not re-tested" means not played again by hand, and six of the "partly fixed"
(F-125, F-155, F-156, F-169, F-182, F-266) have since been finished: see each one's "Finished on" line. F-095's live cause is
still unconfirmed.

Both plans for the fixes are done and deleted: `PLAN-live-test-fixes.md` (F-001…F-084) is in git history at `5e88bedc`, and
`PLAN-live-test-batches.md` (the 14 batches) at `5ff23352`. Left over from them: the supplements' nine weapon qualities to
check against the books (`docs/plans/book-checks.md` §1); the wiki's agent sheet pictures to retake (F-083); and in the `layout` batch, the safe houses' "held" note on the
Field tab's row isn't measured (F-169) and the turn panel's "Feats and abilities" fold isn't drawn (F-104).

Which code was tested: everything up to F-320 on `04462d7a` or earlier, before those fixes (the last repeats for F-310…F-320 on
`d5f8e1da`); phase 12 (F-321…F-324) and the Specialties (F-325…F-333) on `d5f8e1da`. F-085 on are unfixed in both. Open rules
questions were settled by the rules as written, and those that were faults are F-270…F-276.

### Not covered

What nobody played, and why. The notes on phases 2 to 9 below say what each of those left out.

- **The fixes for F-001…F-084.** They arrived as the test was ending. Those met in play held: F-005, F-010, F-026, F-027, F-055
  and F-072, and F-009 for the Retired Hitman alone. The rest, and their smoke tests, are still to be run.
- **Foundry 13 past the short pass.** With F-322 worked round by hand only timed conditions were played: not stances, grapples,
  dying, bleeding, stress or morale. Nothing that reads an organization (F-321), no conflict but a chase, no gas cloud or light, no
  supplement's import and no module.
- **Modules on Foundry 14** past Dice So Nice and Automated Animations.
- **Level-ups for every class.** Class agents were made by data, and their choices mostly made in the class's window, not by the
  level window.
- **Weapon qualities and gear no pack entry has,** such as Splash, Minimum Range and Tripod-Mountable; ammunition other than JHP;
  vehicle weapons; a gadget's Mechanisms other than Healing and Self-destruct.
- **Feats, read in the code or by their numbers only:** Simulator Jockey, Mount Up and most of Wave Runner; Bombard's deviation;
  Whirling's flanking; Containment Basics' ambush rounds; Horde Mastery's morale; Head Butt while pinned; Old School against NPCs; a
  planted bug's range; Everyday Genius in a fight.
- **Abilities, the same:** Evasion against acid; Outrider outside the Intel Phase; two Counter-Terrorists using First Strike in one
  round; Hostile Negotiator off "Other use"; whether a search finds a Wildcard Gadget; Doppelganger of a character with implants.
- **Origins:** 13 Talents were played on an agent but not carried through the builder to Finish; Privileged's pick wasn't seen to
  come back in a new mission; Test Subject's burrow, fleet and hulking by their numbers only.
- **The Classic sheet** for class abilities and origins, past a few rows.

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
- Fixed on claude/nifty-hopper-asl2ut (1c164c2): the seven premades' armor and racing helmets are worn in packs/src/agents; the rest of the drift waits for npm run premades with Foundry (local); smoke: premades, not yet run.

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
- Also seen (v13, d5f8e1da): 12 of the 21 pictures met broken in play, on the agent's Wealth tab, the Classic record, vehicle sheets, the Actors sidebar and item sheets, each a 404 in the players' consoles too.
- Fixed on claude/nifty-hopper-asl2ut (d381bc5): each of the 21 swapped for an older core icon both cores share (module/rules/core-icons.js), in the packs, the parser's tables and changes.js; worlds' items, actors and tokens read the old paths as the new; needs npm run pack locally; smoke: boot (v13 and v14), documents, not yet run.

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
- Also seen (v13, d5f8e1da): the fix holds: all 5 macros load, and the world's macros are in their slots.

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
- Also seen (v13): doesn't apply there; no warning is logged.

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
- Also seen (tradecraft): adding a granted Request's item from a compendium logs it three times, on the player's page too.
- Also seen (classesA): each time a Scientist's Faculty calls in its Academic.
- Also seen (classesC): each time a Security Detail arrives.
- Also seen (classesC2): each time a Security Detail arrives.
- Also seen (classesD): each time a Backup friend is called.
- Also seen (classesF): each time a Backup friend is called.
- Not fixed on claude/zealous-bohr-xgb60d: not traced: needs a stack trace on Foundry; includedData/ownedCopy and fromCompendium pass plain data.
- Also seen (classesJ): the `flags.exportSource` deprecation is logged three times for each item the Gear Picker and Assembly give too, on v14 (c/p11-classesJ/77-pick.js, 81-swap.js).
- Also seen (v13): doesn't show there; Impossible Operative and the Level 5 agents macro log nothing.
- Not fixed: re-checked in code: includedData/ownedCopy build plain data, while archetypes.js, npc.js, organization.js, origin-rules.js and the builder hand game.items.fromCompendium the compendium Document, which its API allows; the three archetypes share the racing motorcycle's included helmet (gear-arrivals.js), so which call reads the shimmed flags needs the warning's stack trace on v14 (local); see PLAN-live-test-batches.md at 5ff23352.
- Fixed on develop (49582670): traced on v14 (giveArrivals → createEmbeddedDocuments). Foundry 14's toObject shims `flags.exportSource`, and core migrates it only where the data has no `_stats.exportSource`; our copies (ownedCopy, includedData, the dart poison, called-in NPCs and their gear, training feats, a recovered weapon) replaced `_stats` with `{ compendiumSource }`, so core read the shim. They keep `_stats` now and set its source; smoke: gear (passes; fails with the fix removed).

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
- Also seen (specialties, d5f8e1da): the Retired Hitman finishes with nothing open; no other archetype was run.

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
- Also seen (specialties, d5f8e1da): the fix holds: a Level 0 agent with a home region finishes with no warning.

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
- Book check 2026-12-17 (8032833, 34874c4): fixed; see docs/plans/book-checks.md §2.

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
- Also seen (classesA): "Takes 1 half actions", "3 bonus action die(s)", "Refuse (+3 die)".
- Also seen (classesB): "Takes 1 free actions"; the free Smash of the Sleuth's Little Details still says it takes a half action.
- Also seen (classesC): "Takes 1 days", "Takes 1 full actions".
- Also seen (classesC2): "Takes 1 minutes", "Takes 1 half actions".
- Also seen (classesD): "Takes 1 half actions", "at least 1 hours", "1 Common Items' worth".
- Also seen (classesG): "1 full actions", "1 Challenges", "error range 1-1", "4 bonus action die(s)".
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
- Also seen (v13, d5f8e1da): the fix holds.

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
- Also seen (v13, d5f8e1da): the fix holds: a new agent's token sees and stands Friendly.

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
- Book check 2026-12-17 (7d798c3): confirmed; see docs/plans/book-checks.md §2.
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
- Book check 2026-12-17 (0005d01): confirmed; see docs/plans/book-checks.md §2.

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
- Book check 2026-12-17 (ed5b236): confirmed; see docs/plans/book-checks.md §2.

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
- Book check 2026-12-17 (f54af03): fixed; see docs/plans/book-checks.md §2.

### F-040 · S4 · ux · Turn panel — stale after changes: new weapons missing, a dead target still aimed at, open after the combat is deleted
- Core and client: v14, player and GC
- Steps and got: (a) the GC gives an agent a weapon while its player's panel is open: the panel doesn't list it until
  closed and reopened (twice: five weapons, then a machete). (b) Aim at an NPC, kill it: the panel keeps "Aiming at
  Thug 1." for the rest of the fight. (c) The GC deletes the combat mid-round: every open turn panel stays (three on the
  GC's page, one on each player's), still showing the gone fight's count; its buttons do nothing, silently.
- Evidence: `.smoke/live/s/p5b-combat/out/*-17-riley-m4.json`, `*-18-riley-panel-weapons.json`, `*-148-casey-panel-items.json`,
  `*-83-riley-r2.json`, `*-139-gc-delete-combat.json`, `*-141-riley-stale-panel.json`, `shots/f05-stale-panel.png`
- Also seen (classesD): (c) on ending a fight too, and in the next fight the player's old panel does take presses, which is F-243.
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
- Book check 2026-12-17 (7715526): confirmed; see docs/plans/book-checks.md §2.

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
- Also seen (basicSkill): the conflict modifier is missing from a chase's Drive and an interrogation's Manipulate read-outs.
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
- Also seen (tradecraft): "hour(s)", "minute(s)", "second(s)" in the conflict facts and the pace card.
- Also seen (classesF): "0000-01-01" on the Bald-Faced Lie card.
- Fixed on claude/zealous-bohr-xgb60d (01336d8): (a)-(d), (f), (h), (j) fixed; (e), (g), (i), (k), (l), (m) left open; smoke: conflict, m161-start, m50-conflicts, layout, not yet run.
- Fixed on claude/zealous-bohr-xgb60d (318b44d, 8681e9a, 00b4e56, 273a292, 99c6e4e, 2b2a874): (e) the vehicle's focus and a named untrained penalty; (g) each round's picks apart, Keep tabs' reset recorded; (i) the quick version's check called its own, on its own card; (k) a personal shift named for a player character or villain Prey; (l) a drone isn't its pilot's ride, and Strategies open on the agent's vehicle; (m) chase-check lines in words; smoke: m44-vehicles, m123-endings, m60-closing, m162-record, layout, not yet run.
- Book check 2026-12-17 (f4856c4) (e): fixed; see docs/plans/book-checks.md §2.

### F-049 · S3 · bug · Conflicts, the GC's Lead buttons — the Lead set to the goal ends nothing
- Core and client: v14, GC
- Steps: 1. A running interrogation at Lead 1, step "Outside actions". 2. The board's Lead − button: Lead 0. 3. Next round.
- Expected: at 0 (or 10) the conflict ends with that side winning (p365), or the button stops at the goal.
- Got: the board shows Lead 0 and still offers Next round; pressing it starts round 4 at Lead 0, with hands to pick
  from. Only the drawer's End finishes it. The same holds for the seduction nudged to 1 and 9.
- Evidence: `.smoke/live/s/p6-conflicts/out/*-96-gc-nudge.json`, `*-41-gc-ending.json`, `*-35-gc-next.json` (D-05)
- Fixed on claude/zealous-bohr-xgb60d (723a5ed): the GC's Lead nudge to 0 or 10 ends the conflict for that side (p365); smoke: conflict, not yet run.
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

### F-050 · S4 · bug · Check dialog — the odds ignore the result cap
- Core and client: v14, player
- Steps: 1. Riley's Nadia (untrained in Sense Motive, cap 15, Wis +1) makes a Crisis check against DC 21.
- Expected: the dialog's chance is 0%: even a natural 20 gives 21, capped to 15 (p90; her threat range is 20 alone, so
  the cap holds). It failed at 15, capped.
- Got: "Roll 1d20 + 1 Attribute +1 5% against DC 21".
- Evidence: `.smoke/live/s/p6-conflicts/out/*-102-riley-prompt.json`
- Fixed on claude/zealous-bohr-xgb60d (63f268e): the dialog's odds and a taken result hold to the result cap; a threat still lifts it, so Nadia's natural 20 reads 5% (see Questions); smoke: rolls, not yet run.
- Book check 2026-12-17 (0fc7147): fixed; see docs/plans/book-checks.md §2.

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
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

### F-055 · S4 · ux · Conflicts, two players on a side — teammates can't see the side's pick
- Core and client: v14, players
- Steps: 1. Sam picks Waiting Game for the shared side. 2. Jordan opens his window, then picks Goad.
- Got: Jordan sees only "Picked by Sam (test)", not which card; his pick replaces Sam's without a word, and Sam's mark
  disappears when Jordan picks. Players on one side can't agree a Strategy in the window.
- Evidence: `.smoke/live/s/p6-conflicts/out/*-191-sam-pick16.json`, `*-192-jordan-pick16.json`, `*-193-jordan-look16.json`
- Fixed on claude/zealous-bohr-xgb60d (d6ea088): teammates are sent the side's pick, marked 'Picked by {user}'; picking over it asks first; smoke: queries, layout, not yet run.
- Also seen (v13, d5f8e1da): the fix holds: the teammate's page shows the card picked and by whom.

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
- Book check 2026-12-17 (9942325): fixed; see docs/plans/book-checks.md §2.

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
- Also seen (classesB): the Dramatic Conflicts window is see-through too.
- Also seen (classesC2): item sheets and the turn panel are see-through too.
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
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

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
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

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
- Book check 2026-12-17 (6c5d8d3): confirmed; see docs/plans/book-checks.md §2.

### F-067 · S4 · ux · Vehicle sheet — the stat line keeps the printed numbers after upgrades
- Core and client: v14, GC
- Steps: 1. The sedan (Acc/Turn 5/3, MPH 65/110). 2. Drop in Top speed increase (stage I) and Acceleration boost; press
  Boost.
- Got: the moving line reads "Going 65 MPH (cruising 65, top 121 here)" and the Boost card "Acceleration +3", but the
  header's stat line still reads 5/3 and 65/110.
- Evidence: `.smoke/live/c/p7/79-gc-vupgrades.js`, `82-gc-topspeed.js`; `.smoke/live/s/p7-gear/shots/78-sedan.png`
- Fixed on claude/zealous-bohr-xgb60d (0e083a6): the read stat line shows the upgraded Acc/Turn and MPH (before harm and boost); edit keeps the typed text; smoke: vehicle-upgrades, layout, not yet run.
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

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
- Also seen (v13, d5f8e1da): the fix holds for one player on one agent: one pop-up.

### F-073 · S4 · ux · Fight wrap-up, Rest — a dialog for every combatant, one after another
- Core and client: v14, GC
- Steps: 1. End a combat of four agents and three NPCs from the tracker. 2. Press Rest on "The fight is over" card.
- Expected: one question for the time the team rests.
- Got: "Delia Hartmann lets time pass", then Leila's, Anton's, Gideon's, the Crime Lord's and the Hitman's, each asking
  how long, how it's spent and whether to "Move the game clock on", so answering each with the tick moves the clock
  several times.
- Evidence: `.smoke/live/s/p8-session/out/*-63-gc-wrapup.json`, `*-64-gc-rest-gideon.json`
- Fixed on claude/zealous-bohr-xgb60d (711c44c): one team Rest dialog (restTeam); clock advanced once; smoke: m156-bookends, layout, not yet run.
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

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
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

### F-076 · S4 · text · Game Control and its cards — "1 GC dice", "1 square(s)" and the like
- Core and client: v14, GC
- Got: the Campaign Qualities window's tags "1 GC dice" (Bottomless clip and 11 more) and the ledger's quality list
  "(−25 XP, 1 GC dice)"; Crossroads "+1 action dice" and the agent card's "Seasoned (+1 action dice)"; the Subplot note
  "The GC gains 1 action dice."; Repair "1 square(s) of Café wall are repaired"; Rest "1 hour(s) pass"; Morale "Takes 1
  free actions" (F-025's kind).
- Evidence: `.smoke/live/s/p8-session/out/*-02-gc-campaign-set.json`, `*-89-gc-crossroads2.json`,
  `*-95-gc-subplot-activate.json`, `*-47-gc-repair-pay.json`, `*-63-gc-wrapup.json`
- Also seen (gear): "Discard 1 dice" and "discards 1 action dice" for a favored item above the mission's Caliber (c/p10-gear2/08-pat-over.js).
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
- Book check 2026-12-17: confirmed; see docs/plans/book-checks.md §2.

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
- Fixed on claude/nifty-hopper-asl2ut (5c1d20f): the auto-reveal waits while a side holds a call it hasn't made (sidesToCall, autoStep's `calling`), and runs once it's made or the GC reveals; the rail offers the call to its side and tells the GC who may still call. The check card still lumps the call's penalty into "Dramatic Conflict" (see PLAN-live-test-batches.md at 5ff23352); smoke: m44-vehicles, not yet run.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the called Strategy's penalty goes to the check apart from the round's other modifiers (rolls.js calledOf) and the card names it on its own line ("Strategy called (Driving Instincts)"); smoke: b03-totals, not yet run.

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
- Also seen (classesF): the Advocate's and Faceman's read-outs leave out Crusade, the rally's +4, Quick Change's waived kit and Cover-Up's +20 (75% shown against a real DC of 40).
- Also seen (classesH): the read-outs leave out a ticked Nest and One in a Million.
- Also seen (classesI): the attack read-out shows Defense 24 where the card has 26 with Bait and Switch, and Red Herrings' +15 isn't in the odds.
- Also seen (specialties): the read-out of a team or directed check leaves out Instructor's bonus (+9 and 75% shown, +15 rolled; c/p11-specialties/72-group3-gc.js).
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the table fills the DC field with its DC as the roller's feats read the rows (Get Radical!, Lane Dancer), and that DC stands at the roll (checkDcFrom), so the field, the read-out's bonus and the card agree; the read-out's rules are the roll's (chosenRules: boxes ticked, the conflict's context), so One Hand on the Wheel's dropped Hands-On and Professional Driver's ticked box count too, and the Also seen boxes (Nest, One in a Million, Instructor's group role) with them; Crusade, the rally, Quick Change, Cover-Up and Red Herrings weren't traced one by one; smoke: b03-totals, not yet run.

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
- Also seen (gear): every Bureaucracy check shows two blank "Well-Funded" boxes; Bribe takes 10 whatever is ticked (c/p10-gear2/29-bribe.js).
- Also seen (tradecraft): Old School's and Bug Basics' boxes are on every skill check (Search, Sneak, Impress…); Old School's is unticked while its +4 already counts.
- Also seen (advancedSkill): Mark of a Professional's "half the time" box stands on every check of its skills; left unticked, a Cover Up takes its full minute (c/p10-advancedSkill/09-time.js).
- Also seen (classesA): Bright Idea's and 10-Second Solution's boxes stand on Dexterity checks, with no effect. F-214 is kin.
- Also seen (classesC): Behind Closed Doors' box stands on Intelligence and Wisdom checks, and does nothing there.
- Also seen (classesC2): Behind Closed Doors' opposed-check box stands on an Acrobatics Challenge, and does nothing there.
- Also seen (classesD): "Insane Stunt: Insane Stunt: succeed at…" names itself twice; an order's box says "(+2 synergy) (+2)".
- Also seen (classesE): Provoke's "Ploy (+4)" box sits on every skill check, and "Whatever's Handy (+3)" on an unarmed attack.
- Also seen (classesG): Master Cracker's box is on every Analysis use and Master Tracker's on every Sneak use, and does nothing outside its own.
- Also seen (classesH): One in a Million's box stands on Notice (Wis) and Nest's on Stash Item, and do nothing there.
- Also seen (classesJ): Bright Idea's box is on every check, Athletics too, where it does nothing. On Search, where Eye for Detail rolls twice anyway, ticking it spends a use for nothing (c/p11-classesJ/65-bright.js).
- Also seen (specialties): Test Subject's Fearless, Seductive and Improved scent boxes are on every skill check (c/p11-specialties/86-ts-rolls.js).
- Fixed on claude/nifty-hopper-asl2ut (16f2c0a): the check dialog shows only the boxes the chosen check still asks (module/actions/rule-boxes.js, from chosenRules): a rule bound to another check, skill or attribute, or one that applies by itself on this one (Old School's +4, the chase feats on a Maneuver check), is hidden and unticked; a plain skill check names no combat action, so CQB Basics' Threaten and Provoke's Taunt boxes go; a box's words no longer repeat its name (One Hand on the Wheel, the vehicle's untrained line, Insane Stunt) and wrap beside the tick as one run; an order's box no longer says its bonus twice. Mark of a Professional's half-time box stays where the check's opposition isn't known; smoke: b04-offers, layout, not yet run.
- Finished on develop (ed3d4f0), 2026-12-18: the save dialog hides the boxes the condition chosen settles too, as the skill and Knowledge dialogs do (showOfferedBoxes from saveBonus' featRules); unit test f087-boxes; smoke: b04-offers, not yet run.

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
- Also seen (tradecraft): an unmet Strategy opened by Breaking Points or Hold Out can be picked, but its card still shows the unmet Lead in red with nothing naming the feat (s/p10-tradecraft/shots/35-conf.png).
- Fixed on claude/nifty-hopper-asl2ut (4587f7b): a card Bail Out! opens says "Open through Bail Out!: the vehicle crashes at the end of the round" with no red ✗ or Needs line; one Breaking Points or Hold Out opens says so too (the Also seen); smoke: m76-drivers, layout, not yet run.

### F-089 · S3 · text · Crash save card — a raw localization key
- Core and client: v14, player and GC
- Steps: 1. A vehicle with an occupant crashes (here Bail Out!'s crash). 2. The occupant presses "Carrier: Reflex save
  (DC 21)" on the crash card and fails.
- Expected: words for the failure's consequence.
- Got: "On a failure: spycraft.save.consequences.crash"; the GC's button reads "Apply: spycraft.save.consequences.crash"
  (Apply then works: "Carrier takes 11 from the crash.").
- Evidence: c/p10-chase/50-pat-crash-save.js, 51-gc-apply-crash.js
- Suspect: `languages/en.json` `spycraft.save.consequences` has no `crash` key
- Also seen (classesD): the crash save card's raw "spycraft.save.consequences.crash".
- Fixed on claude/nifty-hopper-asl2ut (25b83ba): every save consequence type has words (save.consequences.crash and nine more), checked by a templates test; smoke: b14-words, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (f4d89ca): Crew Dog's die carries its vehicle's uuid (pool span list or dice held apart), and the GC's client takes it from anyone no longer aboard as the vehicle's driver or occupants change, or it's deleted, with a chat note; smoke: m107-dice-gear, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (0fb2880): the rule is `likely` and counts in the derived Defense unless worn armor's Notice/Search DC is obvious (`obviousArmor`, from the gear's concealment); derived rules now count a likely rule. Dressing down isn't asked (see PLAN-live-test-batches.md at 5ff23352); needs npm run pack; smoke: b07-bonuses, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (e6add67): a favored contact's Table 2.35 range comes as `errorToZero`, which the check's 1-floor for situation cuts leaves alone, so it reaches 0 (module/actions/contacts.js, check.js); smoke: b09-dice, not yet run.

### F-093 · S3 · rules · Silver Tongue — not applied to the Sense Motive that resists the holder's Taunt
- Core and client: v14, Pat (taunter) and GC (Bodyguard)
- Steps: 1. Carrier holds Silver Tongue (Cha +4). 2. Pat Taunts Bodyguard from the turn panel. 3. The GC rolls
  Bodyguard's side. 4. Separately, the GC rolls Bodyguard's Sense Motive from its sheet with Carrier targeted.
- Expected: Sense Motive checks aimed at the holder have their error range widened by the holder's Cha modifier (p207);
  the Taunt's resisting Sense Motive is aimed at the taunter.
- Got: the resist card "Resisting Hitman Ten's Taunt" shows Error 1 (twice, two scenes); the sheet's own check at
  Carrier shows Error 1–5.
- Evidence: c/p10-style/09d-gc-roll.js, 09i-gc-resolve.js (Error 1), 09j-sense-motive.js (Error 1–5)
- Fixed on claude/nifty-hopper-asl2ut (e6add67): a contest's other side's `against` rules count on the quick check, as an aimed-at character's do (quickRules), so Silver Tongue widens the Taunt's resisting Sense Motive; smoke: b09-dice, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): the crushing remark removes the taunted status this taunter gave, and its line takes the Taunt's "must attack" line's place on the card; smoke: m109-abilities, not yet run.

### F-095 · S3 · rules · Glint of Madness — the free Threaten repeats from one drop
- Core and client: v14, Pat
- Steps: 1. Carrier holds Glint of Madness. 2. Carrier's attack drops Bodyguard (the GC applies it). 3. On Pat's page,
  target Bodyguard 2 and press the attack card's Glint button. 4. Press it again.
- Expected: each drop allows one Threaten as a free action (p205).
- Got: the first press starts a Threaten (won, 6 stress with the +Cha); the button stays live and a second press starts
  another Threaten contest from the same drop.
- Evidence: c/p10-style/11h-drop3.js, 11i-pat-glint.js, 11j-pat-glint2.js
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): partly: a reaction is taken once a press on a client (in-flight guard, checks the card's used list), and a player may mark one used on a card they didn't post (onChangeQuery); the cause of the live repro isn't confirmed; smoke: b12-people, not yet run.
- Finished on claude/nifty-hopper-asl2ut (9185cc1), 2026-12-17: partly: a free Threaten whose used mark the card refuses (taken on another client, or no GC answered) is withdrawn with a warning, so a second press can't start one; two clients marking in the same instant can still both pass (a card change is read, then written); the live repro's cause is still unconfirmed; smoke: b12-people, not yet run.

### F-096 · S3 · rules · Hard Core and Charmer — the feat's time multiplies the disposition's
- Core and client: v14, GC
- Steps: 1. Carrier holds Hard Core. 2. Bodyguard 2 is Unfriendly toward Carrier, targeted. 3. Impress/Influence.
- Expected: at an Aloof, Unfriendly or Hostile NPC a 1-minute Influence check is a full action and a 10-minute one takes
  1 minute (p205; Charmer the same for Neutral, Intrigued, Friendly, p204). The feat names the time.
- Got: card "Quick (1 minute) … Takes ×0.2 the usual time": the disposition's ×2 times 1/10, so 12 seconds (2 rounds);
  at a Hostile NPC it would be ×0.4, and Charmer at a Friendly one ×0.05 (half an action). The dialog also shows Hard
  Core's box unticked although the card applies it.
- Evidence: c/p10-style/04d-charmer.js
- Fixed on claude/nifty-hopper-asl2ut (faef196): the pace gives an Influence check its time (PACE_TIMES), and Charmer's and Hard Core's timeNoPriority leaves out the disposition's Priority; the dialog's unticked box is a question below; needs npm run pack; smoke: b12-people, not yet run.

### F-097 · S4 · rules · Simply Irresistible — opponents' error activation cost not lowered
- Core and client: desk check
- Expected: besides the −4 and +1 error range on Blend/Stealth, Falsify/Disguise and manhunt prey Blend, opponents pay
  1 action die less (minimum 1) to activate the holder's errors on those checks (p207).
- Got: the pack's rules carry the synergies, error range and time but no `errorCost` (module/rules/feat-rules.js has
  the key); only the description says it. It matters only when an error costs more than 1 die.
- Evidence: packs/src/feats/simply-irresistible.json
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): new effect errorCostCut (at least 1) on the three penalized checks; needs npm run pack; smoke: b12-people, not yet run.
- Finished on develop (b9a1b99), 2026-12-18: errorCostCut is merged as the largest cut, not summed, so a check that meets both of Simply Irresistible's rules (a manhunt's prey on Stealth) costs 1 die less, not 2 (p207, "decreases by 1"); smoke: b12-people, not yet run.

### F-098 · S4 · text · Style feats — small wording slips
- Got: Academic, Local and Media Contacts' descriptions read "a academic", "a exotic", "a entertainment"; a second
  press warns "Academic Contacts's contact is already on the Dossier."; a second lieutenant press warns "Carrier already
  has as many partners as the feat gives."; Glint's card button reads "Glint of Madness: Glint of Madness: this attack
  dropped an opponent, …".
- Evidence: c/p10-style/06-academic.js, 10-partners.js, 11i-pat-glint.js
- Fixed on claude/nifty-hopper-asl2ut (50648fa): an before a vowel in the three Contacts feats; "The contact from {source}"; a lieutenant's refusal names lieutenants; a reaction's button drops the rule's name from its words (Glint); packs test for "a Analysis" and kin; needs npm run pack; smoke: b14-words (pack text in npm test), not yet run.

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
- Also seen (gear): picking a Trademark Gear item in "Made with" leaves the read-out at +3; the card rolls +5 (c/p10-gear2/44-readout-rows.js).
- Also seen (tradecraft): Bug Basics' ticked +2 isn't in the read-out.
- Also seen (basicSkill): picking the feat's own skill as a Knowledge check's synergy adds +2 on the card, but the read-out leaves it out and the feat's box stays unticked.
- Also seen (classesA): the Knowledge dialog stays at +28 with a Ph.D. skill chosen; the card adds +3.
- Also seen (classesB): a ticked Alertness box leaves the read-out at +12; the card rolls +16.
- Also seen (classesE): the Virtuoso's Ph.D. and Bamboozle boxes don't change the read-out.
- Also seen (classesF): Absolute Certainty's ticked +2 too.
- Also seen (classesG): a ticked order never changes the read-out.
- Also seen (talents): ticking "Caustic: Verbal Cheap Shot" leaves the read-out at −4; the card drops it (c/p11-talents/42-cheap2.js).
- Also seen (classesJ): Hostile Negotiator's box leaves the check's read-out at the old bonus (c/p11-classesJ/30-hn-pat.js).
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the skill check's read-out reads its rules as the roll does (chosenRules: the boxes ticked, the focus and Made with item picked, a retry), the Knowledge read-out and roll share knowledgeCheck (synergy, boxes, Interests), and the save read-out passes its ticked boxes to saveBonus (Aquatic Training's cover rise included); the attack read-out reads its ticked boxes too (38dbec2); smoke: b03-totals, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (e4e0605): assembleCheck drops a feat's positive synergy modifier on a passive check (p94); smoke: m70-outdoors (in 51abd2f), not yet run.

### F-101 · S3 · rules · Aquatic Training — nothing of it works underwater outside aquatic terrain
- Core and client: v14, GC
- Steps: 1. Carrier with Aquatic Training (and Urban Training), the scene urban, no aquatic Region under the token.
  2. Give Carrier the Underwater status. 3. Survival/Foraging, d20 = 10.
- Expected: p208 gives the +2 insight with Survival, navigating and surprise "in aquatic terrain and while underwater",
  and the ambush penalty for one planned in aquatic terrain or underwater: underwater counts wherever the water is.
- Got: no Aquatic Training line; the card adds "Urban Training (Insight) +2" instead (and "Conditions −2"). The pack's
  rules read only `terrain: "aquatic"` (packs/src/feats/aquatic-training.json: insight, surprise, ambush, navigate).
- Evidence: .smoke/live/c/p10-terrain/08-swamp-urban-aquatic.js (underwaterOut)
- Fixed on claude/nifty-hopper-asl2ut (51abd2f): a `terrainOrUnderwater` condition holds while underwater and otherwise reads the terrain; Aquatic Training's insight, surprise, ambush and navigation use it (needs npm run pack locally); smoke: m70-outdoors, not yet run.

### F-102 · S4 · text · Heat exposure card — Firefighter Training's slower doses are shown at the usual rate
- Core and client: v14, GC
- Steps: 1. Carrier with Firefighter Training, Bare without. 2. Expose both to 110 °F air, 1d6 (the environment's
  startExposure, as the Hazards tool's Heat does).
- Expected: the card says how often each one's doses (and saves) come: half as often for the Firefighter (p208).
- Got: both cards say "1d6 every 10 minutes"; the stored next dose is 20 minutes away for Carrier and 10 for Bare, so the
  rule works but the card misstates it.
- Evidence: .smoke/live/c/p10-terrain/10c-fire-smoke.js (heat)
- Suspect: module/actions/environment.js startExposure: the card's `every` is the interval before `slowerFor` doubles it.
- Fixed on claude/nifty-hopper-asl2ut (0d97182): the heat or cold card's interval is the slowed one for Firefighter Training; smoke: b14-words, not yet run.

### F-103 · S4 · text · Forensics card — Tracking Mastery's −1 Challenge is credited to "the campaign"
- Core and client: v14, GC
- Steps: 1. Carrier with Tracking Mastery, a campaign with no Complex Task quality. 2. Analysis/Forensics, d20 = 10.
- Expected: the line names the feat (p209: the Challenges of a Complex Analysis/Forensics Task fall by 1).
- Got: "The campaign changes this Complex Task's Challenges by −1."
- Evidence: .smoke/live/c/p10-terrain/18-tracking.js (forensics)
- Suspect: module/actions/campaign-play.js complexShiftField folds the rules' `taskChallenges` into the campaign's shift
  and one campaign line.
- Fixed on claude/nifty-hopper-asl2ut (0d97182): the rules' change to a Complex Task's Challenges is its own note naming the feat (complexRuleShift), the campaign's apart; smoke: b14-words, not yet run.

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
- Also seen (unarmedCombat): the eight unarmed stances aren't on the turn panel; they work from the Field tab (c/p10-unarmed2/03, 04).
- Also seen (unarmedCombat): the rages, both combo attacks and Prone Stance aren't on the turn panel either.
- Also seen (classesE): Cyclone, Quake Strike, Lend combat feat and Nimble Acrobatics aren't on it either.
- Also seen (classesH): the Soldier's Double DR, Free armor and Mow down aren't on it either.
- Also seen (talents): no Improve disposition, Ask for a hint or Free legal immunity on the turn panel; only the first's absence was seen on a drawn panel (c/p11-talents/68-move-pat.js).
- Fixed on claude/nifty-hopper-asl2ut (632138e): a Feats and abilities fold on the turn panel lists the feats', class abilities' and origin's stances and actions by source, merged as on the Field tab, a stance held pressed and named on the fold's line, draggable to the hotbar; smoke: b02-use, layout, not yet run.

### F-105 · S4 · ux · Agent file rail — a three-digit vitality is clipped
- Core and client: v14, GC, 1280 × 900
- Steps: 1. A Level 20 agent with 226 vitality. 2. Open the agent file.
- Expected: "226 / 226" reads whole.
- Got: the current-vitality field is 34 px wide for 37 px of text (overflow clip): its last digit is cut ("22" and part of
  the 6).
- Evidence: .smoke/live/s/p10-terrain/shots/22-field-actions.png, 23-vitality.png; .smoke/live/c/p10-terrain/23-vitality-clip.js
- Also seen (classesA): the same with a vitality of 143.
- Also seen (classesE): a Level 20 Virtuoso's 143 vitality is clipped too.
- Also seen (classesF): "145" on the Level 20 Advocate's rail.
- Also seen (classesH): "147" on a Level 20 rail.
- Fixed on claude/nifty-hopper-asl2ut (0d97182): the rail meter's field is wide enough for three figures with its padding; smoke: layout, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (38dbec2): the estimate adds targetAttackModifiers (the next attack's bonus and a teammate's Autofire Mastery mark), the one function the roll reads; smoke: b03-totals, not yet run.

### F-107 · S3 · rules · Autofire Basics — Two-Shot Burst offered for hurled weapons and grenades
- Core and client: v14, GC
- Steps: 1. Carrier holds Autofire Basics only. 2. Open the attack dialog with a throwing knife, a short bow, a
  fragmentation grenade.
- Expected: the trick is for a weapon fired in Single-Shot or Burst mode (p182), i.e. a firearm; not for a thrown knife,
  a bow or a grenade.
- Got: Trick lists "twoShotBurst" for all three (the M16 and the Colt Python get it too, rightly).
- Evidence: c/p10-ranged/30-twoshot-hurled.js · out/133457726-30-twoshot-hurled.json
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): Two-Shot Burst's trick needs a firearm (`when.weapon.kind`), and availableTricks keeps only the tricks the weapon and target allow; smoke: b04-offers, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (50648fa): trade-offs show their name once, the words wrapped beside it as one run (attack.hbs); the feat boxes' colon line was F-214's (B4); smoke: b14-words, layout, not yet run.
### F-109 · S3 · bug · This… is my Boom Stick! — the club attack's read-out and card disagree
- Core and client: v14, GC
- Steps: 1. Carrier with the feat, Remington 870 drawn, the Bodyguard adjacent. 2. Attack: answer "club" to "Fire … or
  club with it?". 3. Read the dialog, roll d20 12.
- Expected: a melee attack with the heavy club's statistics (p185), dialog and card agreeing.
- Got: the read-out says just "Roll 1d20" and lists the ranged rows (range increments, cover, Aimed, Braced); the card
  rolls 12 + 24 = 36 (Base attack +20, Str +4), damage 1d8 + 1 + 4 subdual, and says "1 shots" (the shotgun keeps its 4
  shells). Reproduced.
- Evidence: c/p10-ranged/39-club.js, 40-club2.js, 62-checks.js · out/133911505-40-club2.json, 134631132-62-checks.json
- Fixed on claude/nifty-hopper-asl2ut (38dbec2): the dialog's read-out estimates the club stand-in as a heavy club (melee, Str), and a clubbing card fires no shots; the dialog's rows are the melee ones already (kind from the club's category); smoke: b03-totals, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (38dbec2): the estimate and the roll both lay imprecise's effects through withImprecise, which Flamethrower Basics' ignoreImprecise skips; smoke: b03-totals, not yet run.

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
- Also seen (unarmedCombat): Two-Hit Combo and Warrior's Grace gave Pat 5 final attacks on one count; the combo is still offered after the agent's ordinary attacks, though the choice is made at the start of the count, p190 (c/p10-unarmed3/58, 59, 61).
- Also seen (classesA): the Intruder's Tricky button stays on the miss and posts a second Tire in the same round (uses 2 of 1).
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): `countStart` actions (Follow-Up Shot, Hail of Fire, Darting Weapon, Flashing Weapon, Two-Hit Combo, Warrior's Grace, Two-Weapon Basics and Mastery) come only at the count's start, before anything else in it, once a count; a second shot may follow the first; needs npm run pack; smoke: b06-timing, m74-strikes, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (7035bd1): a reaction's plain final attack uses the card's weapon while it's still ready (module/rules/strikes.js reactionAttack), Remiss and Double Twirl aimed at the same opponent, and a target's strike back (Combat Instincts, F-138's Also seen) asks which of their ready weapons; smoke: b07-bonuses, not yet run.

### F-113 · S3 · rules · Snap Shot — offered on any hit
- Core and client: v14, player (Pat)
- Steps: 1. As FT-7. 2. A Glock hit that leaves the Bodyguard standing (a standard NPC's save shrugs it off), or one
  that leaves Tiny at 2 wounds.
- Expected: only when the attack renders the opponent unconscious or dead (p184).
- Got: every hit card carries "Snap Shot: Snap shot at another opponent", whatever the damage did.
- Evidence: c/p10-ranged/55-pat-snap-buttons.js, 57-pat-snap-repro.js
- Suspect: packs/src/feats/snap-shot.json uses trigger "hit"; trigger "drop" (isDropCard, Glint of Madness) exists.
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): Snap Shot's reaction answers a drop (`trigger: "drop"`), so its button shows once the damage card has knocked out or killed the target; the drop note names every drop reaction; needs npm run pack; smoke: b04-offers, not yet run.

### F-114 · S3 · bug · Snap Shot — once a round beaten by an older card
- Core and client: v14, player (Pat)
- Steps: 1. As FT-7, a new round. 2. Two Glock hits first (both cards show Snap Shot). 3. Press it on the first card,
  then on the second.
- Expected: once a round (p184).
- Got: both give a snap shot. A card drawn after the first use doesn't offer it (so the count is kept; the older
  button isn't re-checked when pressed).
- Evidence: c/p10-ranged/58-pat-snap-round.js, 59-pat-snap-stale.js · out/134517921-59-pat-snap-stale.json
- Suspect: module/actions/feat-rules.js reactionControls checks uses when the card draws; react() doesn't.
- Also seen (unarmedCombat): a miss card from an earlier round still let Hand of God turn damage after the round's use was spent (c/p10-unarmed3/45).
- Fixed on claude/nifty-hopper-asl2ut (4514022, 6bdc737): B5's press checks uses; a card's reactions also go with its round (`staleCard`), so an older card's Snap Shot, Hand of God or Tricky isn't offered or taken; smoke: b06-timing, b05-moves, not yet run.
- Tightened on claude/nifty-hopper-asl2ut (4d1cd5b), rules as written: every reaction in the book answers at once, so a card's reactions end with the turn it was made in; Strut's next half action may fall in the next round; smoke: b06-timing, not yet run.

### F-115 · S4 · ux · Bullseye — trade-off offered where it can't apply
- Core and client: v14, GC
- Steps: 1. Carrier with Bullseye and Autofire Basics. 2. Glock with Two-Shot Burst, or M16 Autofire; set Bullseye 4.
- Expected: a ranged Standard Attack using 1 shot only (p182): the field hidden or off otherwise.
- Got: the field stays open; the roll ignores it (no Bullseye line, no +4 damage) without a word.
- Evidence: c/p10-ranged/62-checks.js, 63-bull-burst.js · out/134671157-63-bull-burst.json
- Also seen (covert): No Quarter's field is open against a target who isn't vulnerable, where there is no sneak attack to give up; 2 dice given up change nothing, with no word (c/p10-covert/40-cheap-dmg.js F2).
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): a tradeoff's field shows only with the actions and tricks its rule allows (Bullseye's 1-shot Standard Attack), and No Quarter's only where the dialog would deal sneak attack dice (a flanked or defenceless target, or an ambush's); smoke: b04-offers, not yet run.
- Finished on develop (668e6e6), 2026-12-18: Bullseye goes with every trick that fires 1 shot: none, Called Shot, Cheap Shot and Bounce (p182, p356–357; Burst and Two-Shot Burst add shots), in the feat and the Hitman's copy (rulesVersion 2; needs npm run pack); the Trade-offs set hides when nothing in it shows (data-toggled); smoke: b04-offers, layout, not yet run.

### F-116 · S4 · ux · Agent file, Field tab — Attacks table cramped
- Core and client: v14, GC
- Steps: 1. Open Carrier's agent file (default width) on the Field tab.
- Expected: column heads apart, weapon names wrapped at spaces.
- Got: "WEAPON" and "ATTACK" run together as "WEAPONATTACK"; names break mid-word ("Knife, switc / hblade",
  "SiG-Sauer / P239, / .40 / S&W").
- Evidence: s/p10-ranged/shots/64-field.png · c/p10-ranged/64-snaps.js
- Fixed on claude/nifty-hopper-asl2ut (0d97182): the Attacks grid's name column is never narrower than its longest word or caption; smoke: layout, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): each Melee Combat trick names its weapon (`when.weapon`), and availableTricks keeps only those that fit; Impale's damage and Fend's move need their weapons too; Spear Charge's weapon choice lists only spears (style-moves trickWeapon); needs npm run pack; smoke: b04-offers, not yet run.
- Finished on develop (d79d590, 5bb723a, 3c510fa), 2026-12-18: a trick fits the weapon with or without the qualities a rule lends it, which the player may decline (Finesse Basics' "may gain", p180), so a broad sword with Finesse Basics offers Impale as well as Remiss (availableTricks `lent`); picking Impale declines the lent finesse (p182): the box is cleared and held, given back as it was once another trick is picked, and the roll drops the finesse for it whatever the form says (trickDeclines); the Advanced fold doesn't count the held box as a change; smoke: b04-offers, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): Cleave Basics' and Mastery's reactions answer a drop, as F-113; the NPCs' copies follow; needs npm run pack; smoke: b04-offers, not yet run.

### F-119 · S3 · rules · Fencing Basics, Flail Basics — Remiss and Double Twirl are offered after a miss that is an error
- Core and client: v14, GC
- Steps: 1. Carrier with Fencing and Flail Basics. 2. Rapier, trick Remiss, Modifier −20, d20 = 1. 3. Flail, Double Twirl, same.
- Expected: neither may follow a miss that suffers an error (p180); the rules' own words say "(not after an error)".
- Got: both cards say "Miss … Error" with "Activate error", and still offer "Fencing Basics: Remiss: a final attack…" and
  "Flail Basics: Double Twirl: a final attack…".
- Evidence: .smoke/live/c/p10-melee/18-remiss-error.js (remissNat1, twirlNat1)
- Suspect: module/rules/feat-rules.js REACTION_TRIGGERS.miss reads only `success === false`.
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): Remiss's and Double Twirl's reactions carry `notError`, and the miss trigger passes over a miss that suffers an error; smoke: b04-offers, not yet run.

### F-120 · S2 · bug · Sword Basics, player — from the player's page the far-side move posts "moves" but the token stays
- Core and client: v14, Pat (works on the GC's page)
- Steps: 1. Carrier (Pat's) with Sword Basics at 5,5, the Bodyguard at 6,5, 7,5 empty. 2. The GC rolls a broad sword hit.
  3. On Pat's page press "Sword Basics: … move to the opponent's far side".
- Expected: Carrier moves to the square past the Bodyguard (7,5) (p182).
- Got: a card "Hitman Ten moves (Sword Basics)." and the warning "Hitman Ten can't end a move in Bodyguard's square."; the
  token stays at 5,5; the button stays. Reproduced twice on Pat's page. The GC pressing the same button on a fresh card moves
  Carrier to 7,5.
- Evidence: .smoke/live/c/p10-melee/19-react-pat.js, 21-setup-pat-far.js + 22-pat-far-cleave.js (Pat), 20-far-cleave-repro.js (GC)
- Also seen (unarmedCombat): Shifting Stance's far-side move on the player's page posts "moves" and the token stays (c/p10-unarmed2/54). F-158 (Leap) is the same veto.
- Fixed on claude/nifty-hopper-asl2ut (4514022): the occupancy veto skips a move the system makes (placeTokens' forced moves), so the far-side shift moves on a player's page; the shift posts and spends only once the token moved; smoke: b05-moves, not yet run.

### F-121 · S3 · bug · Spear Charge — the attack after the move keeps the distance from before it
- Core and client: v14, GC
- Steps: 1. Carrier with Spear Basics and a boar spear at 3,5, the Bodyguard at 6,5. 2. Field tab, Spear Charge; pick the spear;
  click 5,5. 3. The attack dialog opens; roll (d20 = 15).
- Expected: the attack is made from 5,5, adjacent, in melee range (p181).
- Got: Carrier moves to 5,5, but the dialog's Distance is 14, the warning "Bodyguard stands 10 ft. beyond your Reach" shows,
  and the card says "CQB Range". The numbers are right (Spear Basics −2, threat 16–20). Seen three times.
- Evidence: .smoke/live/c/p10-melee/37-knife-spear-duel.js, 39-spear-again.js, 42-spear-ff.js
- Also seen (unarmedCombat): the attack after a Leap keeps the distance from before it (c/p10-unarmed2/46, 48).
- Also seen (unarmedCombat): Driving Punch and Shadow Walk attack at the distance from before the move (c/p10-unarmed3/16, 48).
- Fixed on claude/nifty-hopper-asl2ut (4514022): distanceBetween reads a token's document (where it stands), not the placeable sliding there, and the trick waits on the move's animation; smoke: b05-moves, not yet run.

### F-122 · S3 · rules · Dueling Basics — the attack 5 ft. beyond Reach is treated as without the feat; its miss doesn't leave the attacker flat-footed
- Core and client: v14, GC
- Steps: 1. New round. Carrier at 5,5 with Dueling Basics, switchblade; the Bodyguard at 7,5. 2. Attack, Modifier −20, d20 = 2.
  3. The same without the feat.
- Expected: once a round the holder may attack 5 ft. beyond Reach; if it misses they become flat-footed (p180).
- Got: with and without the feat: the same warning "Bodyguard stands 5 ft. beyond your Reach", a miss, Carrier not
  flat-footed, no round use recorded (only cleave and the dodge pool are in featUses). Twice in a row the same.
- Evidence: .smoke/live/c/p10-melee/53-reach-miss2.js
- Fixed on claude/nifty-hopper-asl2ut (bac211b): the reach box (a rule with uses, always asked) starts ticked where the target stands 5 ft. past Reach (`likely`), so the use is spent and a miss leaves the attacker flat-footed; needs npm run pack; smoke: b06-timing, m74-strikes, not yet run.

### F-123 · S4 · ux · Trip card, gear bonuses — a gear bonus that doesn't count is listed as if it did
- Core and client: v14, Pat
- Steps: 1. Carrier with Axe Basics, a hatchet drawn (TRP +2). 2. Turn panel, Trip; "Roll for Carrier" (d20 = 10).
- Expected: of two gear bonuses only the best applies (p94), and the card shows only the one that counts (or marks the other).
- Got: "Attribute +7 Armor check penalty −2 Axe Basics (Gear) +1 Hatchet (Gear) +2" and "10 +7 = 15" (capped): the bonus +7 is
  7 − 2 + 2, so the +1 is dropped from the sum but still listed.
- Evidence: .smoke/live/c/p10-melee/28d-maneuvers-roll-pat.js (tripAxe)
- Also seen (gear): Signature Gear +1 is listed beside Trademark Gear +2 on skill cards; only the +2 counts (c/p10-gear2/18-trademark.js).
- Also seen (classesA): Ph.D.'s synergy line says +6 where +5, the maximum, counts.
- Also seen (classesE): a Field of Expertise check lists its +2, +3, +4 and +5 as if all counted.
- Fixed on claude/nifty-hopper-asl2ut (c3695b5): a modifier that doesn't count says "not counted" beside its strike-through, and one held to its type's range shows what counts ("+5 (of +6)", countedValue); covers B9's insight lines; smoke: b14-words, layout, not yet run.

### F-124 · S4 · text · Knife Basics — the final-attack dialog says a stowed knife "isn't in hand"
- Core and client: v14, GC
- Steps: 1. Carrier with Knife Basics and Darting Weapon, the switchblade stowed. 2. Field tab, Darting attack; pick the switchblade.
- Expected: with Knife Basics every knife on the agent counts as readied and drawing one is free (p181).
- Got: "This weapon isn't in hand: drawing it first takes its own action." (the attack from the sheet does go ahead with no
  draw). Same with Flashing Weapon's second attack.
- Evidence: .smoke/live/c/p10-melee/50-darting-reach-striking.js
- Fixed on claude/nifty-hopper-asl2ut (590a824): the attack dialog's draw note leaves out a weapon a feat counts as readied (alwaysReadied); smoke: b14-words, not yet run.

### F-125 · S4 · text · Furious Stance — its count entries carry no label
- Core and client: v14, GC
- Steps: 1. Furious Stance, 2 melee attacks. 2. End the round.
- Expected: the +1 per attack is named Furious Stance where the round's modifiers and the round-end card show them (PLAN §2.5.4).
- Got: the pending entries are `{value: 1, label: ""}`; the card says "Hitman Ten: 40 → 42 (+2)." Dueling Supremacy's and Power
  Stance's entries do carry their names.
- Evidence: .smoke/live/c/p10-melee/12-stance-effects.js (13-diag.js), 15-furious.js
- Fixed on claude/nifty-hopper-asl2ut (590a824): attackFluid's entry carries the stance's name (or the rule's); the round-end line still gives the total only; smoke: b14-words, not yet run.
- Finished on claude/nifty-hopper-asl2ut (6949d0f), 2026-12-17: the round-end line names each source of the change, summed by source (roundSources), and says when ±10 held it; smoke: b14-words, not yet run.

### F-126 · S4 · rules · Polearm Basics — its +1 Defense isn't typed as a gear bonus
- Desk check: p181 gives a +1 gear bonus to Defense with a readied polearm; packs/src/feats/polearm-basics.json's `defense`
  modifier has no `type`, so it would stack with another gear bonus to Defense. Live: halberd in hand, Defense 26 → 27 (origin
  bucket).
- Evidence: .smoke/live/c/p10-melee/29-defense-play.js
- Fixed on claude/nifty-hopper-asl2ut (8abe459): Polearm Basics' Defense modifier is typed gear, and typed derived modifiers keep the best of each type; smoke: b10-picks, not yet run.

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
- Also seen (unarmedCombat): the same cause keeps Mud in Your Eye's +4 off a Feint (F-159), there a choice the player must be asked.
- Also seen (classesE): the Brawler's Still Standing (+4 against a Trip or Bull Rush) is never offered on the contest card; its box is on every Acrobatics check.
- Also seen (classesI): a Stand Off's own card has the same fault: the Transporter's You Better Think Again (p85) adds half the class level to its Resolve checks, the only checks it is for, and the card rolls them with no dialog: +12 in two rounds where it should be +17 (c/p11-classesI/94-ta-pat2.js, 96-last.js). The contest card's fix won't reach it by itself. The system knows the cargo, the distance and the Stand Off, so it can apply it outright.
- Fixed on claude/nifty-hopper-asl2ut (1293e34): Equilibrium Mastery, Great Sword Basics and Still Standing read the resisting check (`tripResist`, `bullRushResist`) and count on the contest card without a box; a Stand Off's check names its action and You Better Think Again reads `cargoNear` from the map; needs npm run pack; smoke: b07-bonuses, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (bc750e5): a sneak attack prerequisite reads the agent's dice (feats' and class abilities'), so too few is unmet, not unknown; smoke: b10-picks, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): a check freed of its gear (dropGear) takes no penalty or failure whatever the kit choice, and the dialog's Hands-On part reads the tags the rules leave (dropTags); smoke: b03-totals, not yet run.
- Finished on develop (7fe7070), 2026-12-18: a kit the agent uses still adds its grade on a check its gear is freed from (Spider Basics' grade-2 Climbing Kit +1, a grade 3's cap, p198): checkGearEffect takes `freed`, and the row keeps its gear for the kit lookups; smoke: b03-totals, not yet run.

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
- Also seen (unarmedCombat): Open Stance's Grapple and Trip are offered on a miss from beyond Reach, then refused when pressed (c/p10-unarmed2/37, 41).
- Also seen (classesF): The Notebook's button stays on an open task's card with no uses left, and pressed does nothing and says nothing.
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): a registered reaction may say it can't change the card (Reaction.available), and the Chance feats' say so as their press would: Peculiar Dodge once a threat is activated, Misfortune on a standard target. Open Stance's beyond-Reach Grapple and The Notebook's spent button (Also seen) weren't changed; smoke: b04-offers, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (e6add67): the GC's die is of the gain's size and span, held apart (setting gcHeldDice): an NPC card's reserve may boost with it, Game Control's Bonus dice column lists it, and the scene's end (or a new session) takes it; smoke: b09-dice, m107-dice-gear, layout, not yet run.
- Rules as written (2026-12-16, f545fd4): the GC's held d4 may also activate an agent's error (p400); the GC's other spends still take pool dice; smoke: b09-dice, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (c3695b5): Fortunate's note names each recipient's die as it came (d6 with Fortune Favors the Bold), "1 action die" settled; Fortune's Fool's button names the stepped die; smoke: b14-words, not yet run.
- Finished on develop (4ce0629), 2026-12-18: the sheet's rule buttons name the die as the agent gets it (Fortunate's "Extra d6 action die" with Fortune Favors the Bold; the GC's d4 unchanged, p191), and Bait and Switch's button the stepped die (gainFor, gainedDieWords); "gains 1 action die" singular, with its own line for more than one (gainedLineKey); smoke: b14-words, not yet run.

### F-133 · S3 · text · Attack card — a forced miss "fell short of the target's Defense"
- Core and client: v14, GC and player
- Steps: 1. Carrier fires with All or Nothing ticked, natural 4: 31 vs Defense 13, a hit with an error. 2. The GC
  activates the error. (Also: Bodyguard's 24 vs 23 turned by Lucky Break; 24 vs 20 turned by Peculiar Dodge.)
- Expected: the card says why it misses (the critical failure, Lucky Break, Peculiar Dodge).
- Got: "Miss (Defense 13) Miss (it fell short of the target's Defense)" though 31 beat 13; Lucky Break/Peculiar Dodge
  cards add "Missed instead (Lucky Break)." under the same wrong reason.
- Evidence: .smoke/live/c/p10-chance/13-gc-activate-error.js, 25-lucky-pat.js, 26-dodge-pat.js
- Fixed on claude/nifty-hopper-asl2ut (c3695b5): the veiled line says why a miss that reached the Defense missed: a critical failure, or turned aside (Lucky Break, Peculiar Dodge) (veiledOutcome); smoke: b14-words, not yet run.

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
- Also seen (tradecraft): Candidate ("Career Level 1 only") is taken by a Level 20 agent with no warning.
- Also seen (advancedSkill): Photographic Memory and Unlocked Potential are taken at Level 20 with no warning, and a player's Level 3 window lists Photographic Memory as one they can take (c/p10-advancedSkill/17-gates.js, 44-l3-feats.js).
- Fixed on claude/nifty-hopper-asl2ut (bc750e5): a feat records the Career Level it's taken at (flags takenAt; the builder stamps 0 at creation, the level gained in the level window); Career Level 1 only is checked against it, and against the agent's level on the Feat Tree and the level window; smoke: b10-picks, not yet run.

### F-135 · S4 · text · Chance feats on cards — changes shown with no source
- Core and client: v14, GC and player
- Steps: roll with All or Nothing; roll as a Black Cat-cursed NPC; roll Mark damage; roll Gambling with The Dice are Hot.
- Expected: every modifier on a card names its source (the standing checks).
- Got: "Threat 15–20 Error 1–6" with no All or Nothing line; the cursed Bodyguard's "Error 1–3" with no Black Cat line;
  damage "1d10 + 1 + 1" with no Mark of Conflict line; Gambling's "Cap 115" (a +100 cap) where attacks say "No cap",
  and the dialog's box reads "The Dice are Hot (+100)".
- Evidence: .smoke/live/c/p10-chance/09-aon-skill.js, 21-card.js, 54-marks-damage-3.js, 46-gambling-card.js,
  45-dice-hot-pat.js
- Also seen (advancedSkill): Practice Makes Perfect's floor shows as "9 +16 = 26" with no line saying why (c/p10-advancedSkill/12-cross-vis.js).
- Fixed on claude/nifty-hopper-asl2ut (70e48c7): cards name what moved their ranges under them (ruleRangeNotes, a Black Cat's curse), Practice Makes Perfect's floor; damage names its feats ("With Mark of Conflict +1"); The Dice are Hot lifts the cap (noCap effect), card "No cap"; needs npm run pack; smoke: b14-words, layout, not yet run.
- Finished on develop (48ac515), 2026-12-18: a card also names the target's rules that widen the roller's error range (Silver Tongue's +Cha on a Sense Motive against its holder, p207): againstRules returns its range notes and rollRules adds them; smoke: m44-against, not yet run.

### F-136 · S4 · text · Black Cat, Fortunate — card grammar
- Core and client: v14, player
- Steps: curse the Bodyguard with Black Cat; curse it again from Bare's Black Cat; press Fortunate.
- Got: "Hitman Ten's Black Cat: Bodyguard take 2 more error range…"; "Bodyguard already bear another character's
  Black Cat, so Bare's curse misses them."; "Carrier: 1 bonus d4 action dice each, lost if not spent this
  scene.The GC gains…" (no space after the full stop). Also: Bare's scene use was spent though the only target was
  spared.
- Evidence: .smoke/live/c/p10-chance/16-blackcat-pat.js, 29-bare-curse-pat.js, 05-fortunate-pat.js
- Fixed on claude/nifty-hopper-asl2ut (c3695b5): Black Cat's lines read "curses {targets}" and "Another character's Black Cat already holds…"; a curse whose every target is spared is refused before its use; the missing space was two list rows read as text; smoke: m68-luck, not yet run.

### F-137 · S3 · rules · The Dice are Hot — synergy counts only the pool
- Core and client: v14, player
- Steps: 1. Carrier holds 2 dice in the pool and a d6 held for the session (from Fortune's Fool). 2. As Pat, roll
  Streetwise/Gambling (Cha).
- Expected: a synergy bonus equal to the action dice the character currently has (p191): 3.
- Got: "The Dice are Hot (Synergy) +2"; the read-out also says +2.
- Evidence: .smoke/live/c/p10-chance/45-dice-hot-pat.js, 46-gambling-card.js
- Suspect: the rule's `@actionDice` reads `system.actionDice.value` alone, not the dice held apart (`extra`,
  `fleeting`).
- Fixed on claude/nifty-hopper-asl2ut (e6add67): @actionDice is the pool plus the dice held apart (data-models/agent.js actionDiceHeld); smoke: b09-dice, not yet run.
- Rules as written (2026-12-16, 156a983): goal dice an organization granted count too (p391); smoke: b09-dice, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (4514022): a target-side reaction's final attack targets the card's attacker before the dialog opens; the knife-as-Unarmed part is F-112's; smoke: b05-moves, not yet run.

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
- Also seen (unarmedCombat): after Pat's presses Weather the Storm ran 3 times on one card (2 a round allowed) and Shatter Weapon twice (1 a round); Open Stance's buttons stay too (c/p10-unarmed2/17, 18, 19, 35).
- Also seen (unarmedCombat): Pat pressed Hand of God twice on one card, two damage cards (c/p10-unarmed3/43).
- Fixed on claude/nifty-hopper-asl2ut (4514022): the press checks the rule's uses left and needs the card's mark (through the GC since a3e70d9) before anything runs; Hand of God and Strut's dice wait on the mark too; smoke: b05-moves, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): `ownCount` on the trade; the penalty's most is min(6, BDB), the dodge bonus's limit; needs npm run pack; smoke: b06-timing, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): Mobile Defense needs the round's Standard Move or Run and Mobile Offense a Standard Move (new condition `roundMove`, the combatant's moveKind), refused with nothing spent before it; out of a fight they're the player's call; smoke: b04-offers, not yet run.
- Finished on develop (239d33f), 2026-12-18: a Withdraw isn't a Standard Move or Run, so Mobile Defense isn't open after one (p177, p363): the round's move reads "withdraw" (roundMoveFact); Mobile Offense already needed a half move; smoke: b04-offers, not yet run.

### F-142 · S3 · rules · Horde Supremacy — no +2 at Melee Range
- Core and client: v14, GC
- Steps: 1. Carrier with the Horde chain, Bare (friendly) on the scene, one Bodyguard: 2 to 1. 2. Knife at the adjacent
  Bodyguard, damage rolled. 3. Glock at the Bodyguard 15 ft. away, damage rolled.
- Expected: +2 morale to the damage of each attack made within CQB Range (p176), which Melee Range is inside.
- Got: the Glock's damage is "1d10 + 1 + 2"; the knife's is "1d6 + 7", no +2. The rule's `when.band` is "cqb" alone,
  where CQB Basics' "within CQB Range" lists "melee" and "cqb".
- Evidence: c/p10-basic/41-odds.js, 42-odds-times.js · out/139121772-41-odds.json, 139212801-42-odds-times.json
- Suspect: packs/src/feats/horde-supremacy.json, rule `damage`, `when.band`.
- Fixed on claude/nifty-hopper-asl2ut (bac211b): the damage rule's band is melee or CQB; needs npm run pack; smoke: m94-teamwork, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (691ffe2): Snake Strike's free Feint draws a stowed weapon not readied this combat as part of it (asked when several), at no cost, and keeps it for the die; a plain draw no longer asks Snake Strike; needs npm run pack; smoke: b06-timing, m83-close-combat, not yet run.
- Finished on develop (920ae74), 2026-12-18: Snake Strike's free draw still applies a concealed holster's or sheath's Initiative change, and a tactical sling's or custom grip's the first time each combat (p318–321; freeReadying); smoke: b06-timing, not yet run.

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
- Fixed on claude/nifty-hopper-asl2ut (70e48c7): halved damage in words (damageFormulaWords) on attack and damage cards; Lightning Reflexes' card shows both d20s and the feat; a draw made free by a feat says "free action"; smoke: b14-words, not yet run.
- Finished on develop (cbf0966), 2026-12-18: a draw or reload a feat makes free (Quick Draw, p177) no longer marks the Incidental half action owed, so the next move gives back nothing it never cost (incidentalFields; Reload in ammo.js too); smoke: b14-words, not yet run.

### F-145 · S4 · ux · Check card, Activate error — Spending fewer dice than an error's price does nothing and says nothing
- Core and client: v14, GC
- Steps: 1. Carrier holds Clean and Polished; GC's pool 5. 2. Electronics (Int), DC 15, Made with "Radio, base (poss)" (a Possession), natural 1: an error, card errorCost 2. 3. GC presses Activate error; the dialog's "Dice to spend" starts at 2; set it to 1, Spend.
- Expected: the book raises the dice needed to activate an error with a Possession by 1 (p199), so 1 die can't activate it; the GC should be told why (the price, and that Clean and Polished set it), or the field should not go below the price.
- Got: the dialog closes, the pool stays 5, the card is unchanged, no notification. With 2: "Critical failure by GC · dice spent: 2", pool 3. Same on an attack card (Glock, Possession). The dialog's only words are "Dice to spend".
- Evidence: .smoke/live/c/p10-gear/16-cp-activate.js, 17-cp-activate2.js · .smoke/live/s/p10-gear/out/*-16-cp-activate.json, *-17-cp-activate2.json
- Suspect: module/rules/check-card.js:606 returns null for too few dice; the caller doesn't warn.
- Fixed on claude/nifty-hopper-asl2ut (e6add67): askDice warns when the number is below the price or above the most (diceTooFew/diceTooMany), and the error dialog says the price and that gear or rules raise it; smoke: b09-dice, not yet run.
- Finished on develop (7a7a187), 2026-12-18: the error dialog names the rule that raised the price ("…since Clean and Polished raises the price"): check, Knowledge and attack cards keep errorCostBy (errorCostSources); a dependable weapon's quality isn't a rule, so the general hint stays for it; smoke: b09-dice, not yet run.

### F-146 · S4 · ux · Item sheet, gear feats — A Possession's sheet shows the printed numbers, not the owner's
- Core and client: v14, GC
- Steps: 1. Carrier holds Electronic Warrior, Trap Master, Mother Hen, Clean and Polished. 2. Open "Radio, base (poss)" (Possession, printed PR 7, 25 miles). 3. Open "Security device (poss)" (PR 4). 4. Set the Glock (Possession) down for 25 hours of game time, pick it up, open it.
- Expected: the sheet's "On this agent" part shows what the item is as this agent uses it: Signal Rating 9 and the 25% longer increment (p199), Power Rating 6 (p200), Damage save +4 more (p199), and that Clean and Polished no longer counts for the Glock until cleaned (p199).
- Got: Power Rating 7, Range 25 miles; "On this agent" lists only Came from, Counts against, Quantity, Carried. The numbers are right where they're used (Pick Up a Signal's dialog starts at 9 / 165,000 ft; Set it up's hint and the bear trap card say PR 6), but nowhere on the item. The lapsed Glock's sheet says nothing (its attacks quietly drop back to price 1).
- Evidence: .smoke/live/c/p10-gear/04-ew-play.js, 06-tm-item.js, 18-cp-away.js · .smoke/live/s/p10-gear/out/*-04-ew-play.json, *-18-cp-away.json
- Suspect: module/sheets/item-facts.js ownedFacts doesn't read item.system.owned (signal, device, saveBonus) or unpolished.
- Also seen (tradecraft): a cover identity raised by Superior Documentation contradicts itself (5 Challenges at DC 35 in one line, 4 at DC 30 in "What it does"); a bug whose range Bug Basics doubles shows the printed 1,000 ft.
- Fixed on claude/nifty-hopper-asl2ut (d177f64): an owned item's read sheet lists its owner's Signal Rating and range, security device Power Rating, Mother Hen save and lapsed Clean and Polished (ownerNumberFacts); smoke: m92-own-gear, layout, not yet run.
- Finished on develop (047f567), 2026-12-18: the read sheet also lists Recoil as the owner fires it where Micro-Miniaturized drops a miniature's +5 (p199, p281); unit test item-facts; smoke: m93-workbench, not yet run.

### F-147 · S4 · text · Attack card, Set Defense — The "Set Defense" button opens a dialog titled "Set DC"
- Core and client: v14, GC
- Steps: 1. Carrier fires the Glock at the Bodyguard. 2. On the attack card press "Set Defense".
- Expected: the dialog says Defense, as the button does.
- Got: the dialog's title is "Set DC" (both times, Glock and M16 cards).
- Evidence: .smoke/live/c/p10-gear/15-cp-errors.js · .smoke/live/s/p10-gear/out/*-15-cp-errors.json
- Fixed on claude/nifty-hopper-asl2ut (c3695b5): an attack card's Set Defense dialog is titled and labelled Defense; smoke: b14-words, not yet run.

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
- Also seen (classesI): the Fatal attack trick is offered, and named on the card, against a target that isn't vulnerable.
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): the attack dialog's Trick select lists only the tricks that go with the action chosen (each option carries its actions; toggleAttackFields hides the rest and falls back to none), so a Kick's or Trip's trick never stands beside a Standard Attack; Fatal Attack needs a vulnerable target (`when.targetVulnerable`); smoke: b04-offers, not yet run.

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
- Also seen (unarmedCombat): Sleeper Hold's and Bar the Gates' save cards say "the condition" too (c/p10-unarmed3/21, 50).
- Fixed on claude/nifty-hopper-asl2ut (25b83ba): a condition consequence names the condition and its rounds (consequenceLabel) on the line and the Apply button; smoke: b14-words, not yet run.

### F-150 · S2 · rules · Mother Hen — its +4 never reaches a Possession's Damage save when a hit lands on the item
- Core and client: v14, GC and player (Pat)
- Steps: 1. Carrier holds Clean and Polished and Mother Hen; its Glock 17 is a Possession (save +10), its Tuxedo liner a worn Possession (save +8). 2. The Bodyguard's Glock attack, "Aim at" the carried item, hits; damage 10. 3. GC presses "Damage the Glock 17, 9mm P"; Pat answers Mother Hen's question.
- Expected: each Possession's Damage save bonus is 4 higher (p199): the Glock saves at +14, the liner at +12.
- Got: the saves roll 1d20 + 10 and 1d20 + 8. It changes results: shielded, the liner rolled 10 against DC 12 and broke (14 would have saved). The item's derived `owned.saveBonus` does say 4. The rest of the feat works: Pat is asked, Reflex DC = the damage, half goes to Carrier (DR 1 taken off for the Glock, none for the worn liner), "No" leaves the item all of it.
- Evidence: .smoke/live/c/p10-gear2/31-mh-attack.js, 34-mh-apply.js, 37-mh-liner.js, 38-mh-apply2.js, 39-mh-no.js · .smoke/live/s/p10-gear2/out/*-36-mh-after.json (`rolls`)
- Suspect: module/actions/repair.js `saveBonusOf` returns the printed save only; item-damage.js, item-defense.js, vehicle-damage.js, body-outcomes.js and repair.js `itemSave` all use it. Only module/actions/gadgets.js adds `owned.saveBonus`.
- Fixed on claude/nifty-hopper-asl2ut (b19d2c0): saveBonusOf adds the owner's owned.saveBonus, so Mother Hen's +4 reaches every Damage save, acid on armor and carried explosives too; smoke: m92-own-gear, not yet run.

### F-151 · S2 · rules · Signature and Trademark Gear — their damage bonuses add up to +3, where the book's total is +2
- Core and client: v14, GC and player
- Steps: 1. Carrier holds Favored, Signature and Trademark Gear, all on the SiG-Sauer P239 (printed damage 1d12). 2. Attack with it; roll damage. 3. Clear Trademark's pick, attack again; clear Signature's, again.
- Expected: Signature Gear's morale bonus is +1, and Trademark Gear makes the total +2 (p199): 1d12 + 2.
- Got: none 1d12, Signature alone 1d12 + 1, both 1d12 + 3 (a d12 of 5 deals 8). Skill checks are right: +3 attribute and +2 morale give 10 + 5 = 15, though the card lists both "Signature Gear (Morale) +1" and "Trademark Gear (Morale) +2" (F-123's kind).
- Evidence: .smoke/live/c/p10-gear2/18-trademark.js, 19-stack-crit.js · .smoke/live/s/p10-gear2/out/*-18-trademark.json, *-19-stack-crit.json
- Suspect: typed damage modifiers are summed without keeping only the best of a type; any two morale damage bonuses would add up.
- Also seen (classesE): the Raptor's Secret Weapon grants both feats, so its damage is +3 too.
- Fixed on claude/nifty-hopper-asl2ut (b19d2c0): feat damage bonuses stack by type (stackModifiers), so Signature and Trademark Gear's morale bonuses make +2; smoke: m92-own-gear, not yet run.

### F-152 · S2 · rules · Signature Gear, critical miss — an attack's critical miss destroys the Signature Gear weapon
- Core and client: v14, GC
- Steps: 1. Signature Gear names Carrier's P239 (error range set to 1–3 on the item so Table 5.4's last row is open). 2. Attack, natural 1, Set Defense 60. 3. GC: Activate error with 4 dice (5 with Clean and Polished held), then "Apply: Chamber explosion".
- Expected: the item can't be destroyed by a critical failure (p199); the 2d6 and the Fortitude save still happen (p332).
- Got: "The SiG-Sauer P239, .40 S&W is destroyed." and the item's condition is Destroyed. Twice. A Repair check's critical failure (3 dice) is handled: "Signature Gear: a critical failure can't destroy …" and the item stays Broken.
- Evidence: .smoke/live/c/p10-gear2/20-crit-destroy.js, 21-chamber.js, 22-repair.js (the one that works), 45-destroy-again.js · .smoke/live/s/p10-gear2/out/*-21-chamber.json, *-45-destroy-again.json
- Suspect: module/actions/critical-miss.js applyMiss, case "destroyed", doesn't ask `unbreakableItem` (only repair.js does). The melee row (destroyed, and the blow lands on the wielder) goes through the same case.
- Fixed on claude/nifty-hopper-asl2ut (b19d2c0): a chamber explosion leaves a Signature Gear item broken, not destroyed; the 2d6 and Fortitude save still come; smoke: m113-costs, not yet run.
- Answered 2026-12-16 (rules as written), e0468df: p199 only bars destruction, so the item is now left as it was (not broken); smoke: m113-costs, not yet run.

### F-153 · S3 · rules · Favored, Signature, Trademark Gear — the pick is a name, so a second item of the same name gets the bonuses and spends the favored die
- Core and client: v14, GC and player
- Steps: 1. All three feats name Carrier's Possession P239. 2. Add a second P239 as mission gear (a pair of pistols, as Two-Weapon fighters carry). 3. Attack with the second, natural 20; Activate threat.
- Expected: the feats cover one specific item, and the favored dice only that item (p199).
- Got: the mission copy's damage is 1d12 + 3 and its threat may be paid with "1 d10 (Favored Gear: SiG-Sauer P239…)"; the die was spent. The other way round, two Favored Gear copies can't name two pistols of one kind: "names … more than once. Each copy needs an item of its own".
- Evidence: .smoke/live/c/p10-gear2/23-twin.js, 02-favored-choose.js · .smoke/live/s/p10-gear2/out/*-23-twin.json
- Suspect: module/rules/own-gear.js matches by `name` (pickedPossession, cardDice), feat-conditions.js and gear-feats.js `unbreakableItem` by a name that holds the pick.
- Fixed on claude/nifty-hopper-asl2ut (b19d2c0): the gear feats' bonuses, favored dice and critical-failure shield cover only a Possession (possession condition, madeWithSource), so mission gear of the same name gets none; two Possessions of one name still share the name; smoke: m92-own-gear, not yet run.
- Answered 2026-12-16 (rules as written), 8a1fd5f: fixed: each pick names one item by id (`pickItem`), so two Possessions of one name are told apart and each may be favored; needs npm run pack; smoke: m92-own-gear, not yet run.

### F-154 · S4 · ux · Agent file, set-aside gear — a favored item set aside for the mission looks ready on the Field and Gear tabs
- Core and client: v14, player (Pat)
- Steps: 1. Favored Gear names the Glock (Caliber II); mission Caliber I; Start session; "Set it aside" while it's drawn. 2. Open the agent's Field tab, then the Gear tab's Owned list.
- Expected: the rows say it's out of reach for the mission (p199), or its attack button is off.
- Got: the Field row reads "In hand", with its +27 attack, Drop and Reload buttons as before; the Gear row says "Carried". Only pressing the attack says "set aside for the rest of the mission", and only the item's own sheet shows it. A new mission brings it back, as it should.
- Evidence: .smoke/live/c/p10-gear2/11-gc-aside.js, 12-pat-aside.js, 13-aside-look.js · .smoke/live/s/p10-gear2/shots/13-field.png, 13-owned.png
- Fixed on claude/nifty-hopper-asl2ut (d177f64): a weapon set aside reads "Set aside" on the agent file's Field and Gear rows, with no In hand, draw, drop, carried button or attack; smoke: m92-own-gear, layout, not yet run.

### F-155 · S4 · ux · Abilities tab, feat rows — a feat's chosen option or item isn't on its row, so two copies read the same
- Core and client: v14, GC and player
- Steps: 1. Carrier takes Favored Gear twice (P239, Glock), or Extra Gear twice (Electronics, Gadgets), and makes the picks on the feats' sheets. 2. Open the Abilities tab.
- Expected: the row names what was chosen, as a class ability's row names its option ("Gun-Fu (vengeance)").
- Got: two rows "Favored Gear · Gear" with the same words; the pick shows only on each feat's own sheet. The same for Signature and Trademark Gear.
- Evidence: .smoke/live/c/p10-gear2/44-readout-rows.js, 02-favored-choose.js; .smoke/live/c/p10-gear/02-extra-gear.js · .smoke/live/s/p10-gear2/out/*-44-readout-rows.json
- Suspect: templates/actor/agent/modern/abilities.hbs and panels/feats.hbs draw neither `choice` nor `pick`.
- Also seen (unarmedCombat): the Martial Arts row doesn't show the chosen attribute (c/p10-unarmed3/53).
- Also seen (advancedSkill): all nine feats that ask a choice; two Advanced Skill Masteries read alike.
- Also seen (classesA): the options chosen for Research Project, Spookshow, Criminal Mind and Ph.D. aren't on their rows either, and cards credit "Research Project" or "Criminal Mind", never the option.
- Also seen (classesB): the rows of It's Elementary, Crash Course and Drivers Only don't name the options chosen, and cards credit the ability, not the option.
- Also seen (classesC2): the Wheelman's box reads "Drivers Only: Your Skill Mastery skill".
- Also seen (classesE): chosen ploys, the Virtuoso's key skill and Versatility's skills aren't on their rows.
- Also seen (classesF): the options chosen for Networks, By Any Means, Small Steps and Masks aren't on their rows.
- Also seen (classesG): the Mad Skillz and Huntsman rows don't name the options chosen, nor Cross-Class Ability's the abilities picked.
- Also seen (classesH): Fight On's and Weapon Specialist's rows don't show what was chosen.
- Also seen (classesI): the Cleaner's Skill Mastery rows don't name the feat they're for.
- Also seen (specialties): Test Subject's row doesn't name the two NPC qualities chosen.
- Fixed on claude/nifty-hopper-asl2ut (79caabc): partly: a feat's row names its option and pick (featChosenLabel), a class ability's its options, cross-class picks, option picks and own picks (chosenChoices), a Talent's or Specialty's its options; chat cards still credit the ability, not the option (see PLAN-live-test-batches.md at 5ff23352); smoke: b02-use, layout, not yet run.
- Finished on claude/nifty-hopper-asl2ut (6d97fe0), 2026-12-17: cards and the Field tab's action groups name the chosen option, "Research Project (Electronics Familiarity)" (expandSourceRules, sourceGrants, chosenName; ruleBaseName for lookups); left: Master's Art's "(same)" option, and an ability picked through Cross-Class Ability on its own cards; smoke: b02-use, layout, not yet run.

### F-156 · S4 · rules · Clean and Polished, Tool Shed — their hour doesn't move the game clock, though other timed abilities' time does
- Core and client: v14, GC and player
- Steps: 1. The Glock away for 25 hours and picked up; Field tab, Clean a Possession. 2. Field tab, Turn up a kit (Tool Shed).
- Expected: each takes 1 hour (p199). The system moves the clock for other abilities with a stated time (Assembly and the surveillance actions call `advanceClockFor`; read in code, not played), so these should too, or say the GC must.
- Got: the first card says Carrier spends 1 hour, the second doesn't mention the hour at all; the world time is unchanged after both.
- Evidence: .smoke/live/c/p10-gear2/41-clean-clock.js, 27-kits.js · .smoke/live/s/p10-gear2/out/*-41-clean-clock.json
- Suspect: module/actions/own-gear.js runClean and the `freePick` action don't call class-dice.js `advanceClockFor`, as workbench.js and surveillance.js do.
- Also seen (classesB): Sources' hour, Global Search's 80 hours and Soup Her Up's 30 minutes each don't move the clock either.
- Also seen (classesC2): Global Search's 160 hours at Sleuth 10 don't move the clock either.
- Also seen (classesF): Behind the Scenes' hour, Cover-Up's 4 hours and Connected's 1d6 move no clock either.
- Also seen (classesJ): Sum Up's hour doesn't move the game clock either (c/p11-classesJ/72-sum-pat.js).
- Fixed on claude/nifty-hopper-asl2ut (3dce7c0): Clean and Polished's, Tool Shed's and Sum Up's hour move the game clock and their cards say so; the other abilities in "Also seen" (Sources, Global Search, Soup Her Up, Behind the Scenes, Cover-Up, Connected) are left; smoke: m92-own-gear, m127-intel-phase, not yet run.
- Finished on claude/nifty-hopper-asl2ut (f960c47), 2026-12-17: Sources (1 hour, p47), Global Search (8 hours a level of the target, 4 from Sleuth 20, p48), Soup Her Up (30 minutes an improvement, p54), Behind the Scenes (1 hour, p32), Cover-Up (4 hours, p33) and Connected (1d6 hours, p34) move the clock out of a fight and their cards say so; Behind the Scenes' rule gains `hours` (rulesVersion up; needs npm run pack); smoke: m109-abilities, m91-back-channels, m44-vehicles, m79-sure-success, b12-people, m138-feats, not yet run.

### F-157 · S4 · text · Gear Check, Tool Shed and Favored Gear dialogs — a box with no amount and a stray colon, a cut-off title, a doubled Caliber
- Core and client: v14, player (Pat)
- Steps: 1. Gear tab, Gear check with Personal Stash. 2. Field tab, Turn up a kit. 3. A Level 1 agent's Favored Gear names a Caliber II Possession.
- Expected: Personal Stash's box says what it adds (+10 with 10 Gear feats); clean words.
- Got: the box reads "Personal Stash : At home: your Gear feats" with no number (the +10 shows only on the card), and the second box's words start on a new line with a colon (F-108's kind). The kit dialog's title is the rule's whole sentence, cut off ("…gone when the m…"), and its entries say "Appraisal Kit III (III)". The sheet's warning says "above Caliber 1" where everything else writes Caliber I. "Discard 1 dice" is F-076's.
- Evidence: .smoke/live/s/p10-gear2/shots/25-gearcheck.png, 27-kit.png · .smoke/live/c/p10-gear2/14-mission2.js
- Also seen (classesC): War Chest's and Trigger-Happy's dialogs have a whole sentence for a title too.
- Fixed on claude/nifty-hopper-asl2ut (50648fa): an effect bonus box shows its amount; rule dialogs titled by label or name with the sentence as hint (ruleTitle: Tool Shed, War Chest, Trigger-Happy, Wildcard Gear's picks); a kit's Caliber not doubled; Favored Gear's warning says Caliber I; smoke: b14-words, not yet run.

### F-158 · S2 · bug · Leap, player — the move through an opponent's square is refused and the attack goes off from the old square
- Core and client: v14, player (Pat); works on the GC's page
- Steps: 1. Carrier (Pat's) with Rolling Moves at 12,9 in a fight, the Bodyguard (not flat-footed) at 14,9, 15,9 empty. 2. On
  Pat's page target the Bodyguard, press the Field tab's "Leap" row, click 15,9 (15 ft., Speed 30). 3. Roll the attack.
- Expected: Leap moves up to Speed, freely through squares beside or occupied by opponents, then attacks (p189): Carrier ends
  at 15,9.
- Got: the warning "Hitman Ten can't end a move in Bodyguard's square.", the token stays at 12,9, and the attack dialog opens
  anyway: the unarmed attack is rolled at a target 10 ft. away ("5 ft. beyond your Reach", CQB Range) and the half action is
  counted. Twice on Pat's page. The GC's same click moves the token to 15,9. A Leap to 14,10 (beside, not through) works for
  Pat. The warning is also wrong: he wasn't ending there. After every Leap that does move, the attack keeps the distance from
  before it (10 ft., CQB Range): F-121.
- Evidence: .smoke/live/c/p10-unarmed2/44-setup-pat-flip.js, 46-leap-row-pat.js, 47-leap-repro-pat.js (Pat), 48-leap-gc.js (GC)
- Suspect: module/actions/map-reading.js `passedThrough` vetoes a player's move unless `passOpponents` or a Tumble is there;
  module/actions/style-moves.js `moveThenAttack` places the token as the player and doesn't look whether it moved. The same
  veto as F-120 (Sword Basics' far side; here Shifting Stance's too); Shadow Walk (Spirit Supremacy) uses the same move.
- Also seen (unarmedCombat): Shadow Walk through an opponent's square is refused for a player and the Pummel goes off from 15 ft. away (c/p10-unarmed3/49).
- Fixed on claude/nifty-hopper-asl2ut (4514022): Leap's and Shadow Walk's move is the system's, so the veto no longer stops it on a player's page; a move that didn't happen stops the attack; a player's own drag through an opponent gets its own words; smoke: b05-moves, not yet run.

### F-159 · S2 · rules · Mud in Your Eye — the +4 is never offered on the Feint it's for
- Core and client: v14, player (Pat) and GC
- Steps: 1. Carrier with Dirty Fighting Moves, in a fight next to the Bodyguard. 2. On Pat's turn panel press Feint. 3. On the
  contest card press "Roll for Carrier" (d20 10).
- Expected: once per opponent a combat the agent may take +4 on the Feint's skill checks (p187): a box or a question before the
  roll.
- Got: the check rolls at once, with no dialog: "Sleight of Hand … Feint against Bodyguard 10 +7 = 15". Nothing offers the +4.
  Three times (twice in part 1 on the GC's page, once here by hand as Pat). Meanwhile every ordinary Sleight of Hand check's
  dialog has the box "Dirty Fighting Moves: Mud in Your Eye (once per opponent a combat) (+4)" (F-087).
- Evidence: .smoke/live/c/p10-unarmed2/52-mud-pat.js, 54-rolling-pat.js ("mud"); c/p10-unarmed/14, 15
- Suspect: the same cause as F-127: packs/src/feats/dirty-fighting-moves.json's `mudInYourEye` is `when: {action: "feint",
  ask: true}`, and a maneuver's contest card rolls without a dialog, so an "ask" rule can't be ticked. Great Sword Basics'
  Trip-resist +2 is written the same way. Unlike Equilibrium Mastery's, this one is a choice, so it needs asking.
- Fixed on claude/nifty-hopper-asl2ut (1293e34): Mud in Your Eye is a Feint trick (+4, once per opponent a combat), picked as the Feint starts and on the contest card; the Street Brawler's copy too; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-160 · S3 · rules · Head Butt — in place of the unarmed damage, not on top of it
- Core and client: v14, GC
- Steps: 1. Carrier with Brawling Basics holds the Bodyguard in a grapple and wins the next grapple check. 2. Resolve: the
  benefit picker lists "Injure opponent" and "Head Butt (Brawling Basics)" apart, one benefit to pick. 3. Pick Head Butt.
- Expected: when unarmed damage is dealt to a held or pinned opponent, the agent may also deal twice the same amount as flash
  (p187): 7 lethal and 14 flash from one benefit, the flash following the damage rolled. It should also be open when an
  ordinary unarmed attack hurts the held opponent.
- Got: Head Butt deals only "(1d4 + 4) * 2" flash (14), with its own die and no unarmed damage; Injure deals only 1d4 + 4. With
  one benefit the agent must choose between them. (The flash itself is right: Fortitude DC 14, blinded 3 rounds, 1 damage.)
- Evidence: .smoke/live/c/p10-unarmed2/58-headbutt.js
- Suspect: packs/src/feats/brawling-basics.json `headButt`: a trick with its own `damage`, not a rider on a damage card.
- Fixed on claude/nifty-hopper-asl2ut (a9a9fba): Head Butt is a `headButt` effect, no longer a benefit of its own: a card of unarmed damage (an attack's or a grapple's Injure) to an opponent its attacker holds offers flash of twice the damage rolled, once; the pinned Head Butt stays a trick; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-161 · S3 · rules · Movement, occupied squares — a player can end a move in a flat-footed character's square
- Core and client: v14, player (Pat)
- Steps: 1. A new fight; Carrier at 5,5, no stance, its turn; the Bodyguard at 6,5 hasn't acted (flat-footed). 2. Pat moves
  Carrier to 6,5.
- Expected: refused: only one character of Medium or greater Size may occupy a square; a flat-footed, stunned, bound, helpless
  or dead occupant may only be moved *through* (p328).
- Got: the move is allowed with no word, both tokens on 6,5. Once the Bodyguard isn't flat-footed the same move is refused
  ("Hitman Ten can't end a move in Bodyguard's square."). So anyone may share a square with a flat-footed opponent at the start
  of a fight, which only Closed Stance should allow (p186). Twice.
- Evidence: .smoke/live/c/p10-unarmed2/24-closed-pat.js ("noStance"), 31a-occ-set.js + 31b-occ-pat.js, 29-occupy-pat.js (refused)
- Suspect: module/actions/map-reading.js `onPreMoveToken` drops every `harmless` token from `others` before the occupancy test,
  not only for passing through.
- Fixed on claude/nifty-hopper-asl2ut (4514022): every occupant fills their square for the end of a move; only able ones bar the way through; smoke: b05-moves, not yet run.

### F-162 · S3 · bug · Brawling Basics, Initiative — the sheet's Initiative leaves out the +2 the roll adds
- Core and client: v14, GC and player
- Steps: 1. Carrier without feats: the sheet's Initiative reads +33. 2. Add Brawling Basics. 3. Roll Initiative (d20 10).
- Expected: +2 with all Initiative checks (p187), so the sheet reads +35, as the card does.
- Got: the sheet still reads +33; the card says "10 +35 = 45 · … · Brawling Basics +2".
- Evidence: .smoke/live/c/p10-unarmed2/08-run-stances.js (init, initWithout, initWith, initCard); shots/stance-sheet.png
- Suspect: packs/src/feats/brawling-basics.json: `roll: "initiative"` is read only by the roll; Martial Arts uses
  `roll: "derived", target: "initiative"`, which the sheet counts.
- Also seen (classesB): the sheet's Initiative leaves out Vehicle Familiarity's +5, which the roll adds.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the agent sheet's Initiative is the roll's own initiativeBonus, so Brawling Basics' +2 and Vehicle Familiarity's +5 show; smoke: b03-totals, not yet run.

### F-163 · S4 · ux · Shatter Weapon — the Smash starts on scenery, the attacker's weapon last in the list
- Core and client: v14, player (Pat)
- Steps: 1. Carrier with Spirit Moves in Total Defense; the adjacent Bodyguard attacks with a switchblade. 2. Pat presses the
  card's "Shatter Weapon: Smash the weapon this adjacent opponent attacked you with". 3. Confirm the dialogs as they open.
- Expected: the Smash targets the weapon used in the attack (p189), with nothing to choose.
- Got: first the general Athletics dialog, with every use in its Check list (Smash chosen); then "Smash", whose list opens on
  "Scenery (a door, part of a wall)", then Carrier's own seven items, then "Knife, switchblade (Bodyguard)" last. Confirming
  as it stands asks the scenery's material and posts "Smashing Hard plastic or wood". Three times.
- Evidence: .smoke/live/c/p10-unarmed2/17-weather-again-pat.js, 18-shatter-pat.js; shots/shatter.png
- Suspect: module/actions/body-outcomes.js `smashSituation` isn't told the weapon by the reaction.
- Fixed on claude/nifty-hopper-asl2ut (590a824): Shatter Weapon names the attacker's weapon to the Smash (cardExtra.smashItem): no list, no scenery, no touch; smoke: m74-strikes, not yet run.

### F-164 · S4 · ux · Fling — the thrown character's token stays where it was
- Core and client: v14, GC
- Steps: 1. Carrier with Wrestling Moves holds the Bodyguard (both tokens on 6,5) and wins the next grapple check. 2. Resolve,
  pick "Fling (Wrestling Moves)". 3. For comparison do the same with "Throw".
- Expected: the opponent lands in an empty square up to 15 ft. away (p191), picked on the map as Throw's is.
- Got: 14 damage ((1d4 + 4) * 2), sprawled and let go, all right; but the token stays on Carrier's square and nothing asks for
  one. The card only repeats "throw them into an empty square up to 15 ft. away". Throw asks "Click the empty square beside the
  grapple that Bodyguard lands in." Twice.
- Evidence: .smoke/live/c/p10-unarmed2/37-fling.js to 40-fling-pick.js, 42-throw.js
- Fixed on claude/nifty-hopper-asl2ut (5052203): Fling's `throwFeet` 15 asks the GC for an empty square up to 15 ft. from the grapple (flingSquares), else the nearest; needs npm run pack; smoke: grapples, not yet run.

### F-165 · S4 · text · Atemi — "Someone's Vital Points Basics"
- Core and client: v14, GC
- Steps: 1. Carrier with Vital Points Basics scores a threat with Atemi on the Bodyguard (d20 20). 2. Roll and apply the damage.
- Expected: the question which attribute loses a point names whose trick it is ("Carrier's Vital Points Basics"), so whoever
  applies the damage can ask that player, whose choice it is (p190).
- Got: the dialog is titled "Someone's Vital Points Basics". Three times. The loss itself is right (−1 until the scene ends, two
  hits add up).
- Evidence: .smoke/live/c/p10-unarmed2/32-vital.js, 33-atemi2.js
- Suspect: module/actions/hit-triggers.js `attributeHit` falls back to "Someone" because the onHit entry's `attacker` is filled
  only for a Cheap Shot.
- Fixed on claude/nifty-hopper-asl2ut (590a824): Atemi's question is named for the hit's attacker; smoke: b14-words, not yet run.

### F-166 · S2 · rules · Candidate — The two lowest attributes are read before the Talent, so the wrong one rises
- Core and client: v14, GC
- Steps: 1. A Level 1 agent with bought scores Str 14, Dex 12, Con 12, Int 12, Wis 13, Cha 9 takes the Fit Talent (+2 Str, −2 Int): Str 16, Dex 12, Con 12, Int 10, Wis 13, Cha 9. 2. Add Candidate from the Feat Tree window.
- Expected: the two lowest attributes, Cha 9 and Int 10, rise to 10 and 11 (p210).
- Got: Cha 10 and **Dex 13**; Int stays 10. The feat's form offers Dex, Con and Int as tied. Same on the Level 20 carrier: bought 18s, its Talent leaves Int at 16 (the lowest), and Candidate raises Str 18 → 19 and Dex 25 → 26.
- Evidence: .smoke/live/c/p10-tradecraft/05-candidate3.js (repro), 03-candidate.js, 04-candidate2.js · .smoke/live/s/p10-tradecraft/shots/05-candidate.png
- Suspect: module/sheets/SpycraftItemSheet.js `#attributeTies` and module/rules/grants.js `extremeTies` read the bought (`base`) scores, "before the Talent applies": right for a Talent's own "lowest" (p19), not for a feat's.
- Also seen (specialties): Test Subject reads the highest and lowest before the Talent too: Str 15 and Dex 14 with Agile become 13 and 16, and then Strength is raised (c/p11-specialties/84-ts-order.js).
- Fixed on claude/nifty-hopper-asl2ut (e29b4ad): a Talent's lowest/highest reads the bought scores, a Specialty's the scores after the Talent, a feat's the scores after both (grants.js stageScores; the agent's tieScores); smoke: b10-picks, not yet run.

### F-167 · S4 · text · Check and save cards, insight — Every insight bonus is labelled "Origin", whatever feat gave it (all 15 Basic Skill feats, Career Agent)
- Core and client: v14, GC
- Steps: 1. An agent with Career Agent rolls any save (a Will save from the sheet, a contagion's Fortitude save).
- Expected: the +1 insight bonus is credited to Career Agent (p210).
- Got: the dialog says "Origin +1" and the card "Origin (Insight) +1". With the feat removed the line goes. The number is right.
- Evidence: .smoke/live/c/p10-tradecraft/41-rest.js, 10-saves2.js
- Suspect: the save's insight part is always named by `languages/en.json`'s "insight": "Origin" label.
- Also seen (basicSkill), and wider than the title: every Basic Skill feat's +2 insight is labelled "Origin" in the skill check dialog and "Origin (Insight)" on the card, for all 30 skills, agents and NPCs alike.
- Also seen (advancedSkill): the Skill Masteries' and Unfair Advantage's bonuses are called "Origin (Insight)" too.
- Also seen (classesC): the Politico's Statesman bonus on Profession is called "Origin" too.
- Also seen (classesI): the Cleaner's Skill Mastery bonus too.
- Also seen (talents): every Talent's insight bonus on saves and Initiative is "Origin (Insight)", never the Talent's name; Brainy's, which isn't insight (F-308), too (c/p11-talents/32-saves.js, 38-ini-pat.js).
- Also seen (classesJ): the Field Analyst's Skill Mastery bonus too (c/p11-classesJ/50-fa-checks.js).
- Also seen (specialties): every Specialty's insight bonus is "Origin (Insight)", and Jack-of-all-Trades' untyped Knowledge bonus too (c/p11-specialties/20-ins.js, 22-ins2.js).
- Fixed on claude/nifty-hopper-asl2ut (c9afe34): grants carry their source's name (namesOf, grantNames), so insight on skills, saves, Initiative and Knowledge is named for its feat, Talent or Specialty, for agents and NPCs; smoke: b14-words, not yet run.

### F-168 · S4 · text · Breaking Points, Hold Out — The round's pace line names both feats, whichever was used
- Core and client: v14, GC and player (Pat)
- Steps: 1. In an interrogation, Carrier (Predator) presses "Halve the round". 2. Reveal and look at the Roll step. Again as Prey with "Double the round".
- Expected: the +1 error range is credited to the feat that was used (p210, p211).
- Got: both times the line reads "Round paced (Breaking Points, Hold Out) … error +1", and the check card's "Error 1–2" has no reason at all. The chat card about the move does name the right feat.
- Evidence: .smoke/live/c/p10-tradecraft/36-npcpick.js, 37-pat-roll.js, 38-holdout.js
- Suspect: languages/en.json, the conflict reasons' `paced`.
- Fixed on claude/nifty-hopper-asl2ut (c9afe34): the pace row is pacedHalve (Breaking Points) or pacedDouble (Hold Out), and a conflict's error rows go on the check card's range notes; smoke: m63-conflicts, not yet run.

### F-169 · S4 · rules · Safe House — It can be declared again and again in one scene, and where the agent is isn't asked
- Core and client: v14, GC and player (Pat)
- Steps: 1. In one scene, in the middle of play, press Safe House on the Field tab. 2. Press it again (and, with three uses, a third time).
- Expected: a safe house is declared as a scene starts, so once a scene; in a city of 10,000 or more it's within 10 miles, otherwise in the nearest such city, where the GC says (p211).
- Got: every press goes through, spends another of the mission's uses and posts the same card, with no word that this scene already has one. The card always says "nearby": it neither asks nor says which of the book's two cases it is, nor that the GC places it. Afterwards the sheet shows only the uses left, not the safe houses held.
- Evidence: .smoke/live/c/p10-tradecraft/30-field.js, 39-gossip.js
- Suspect: module/actions/scenery-stash.js `runSafeHouse` keeps the scene in its flag but never reads it.
- Fixed on claude/nifty-hopper-asl2ut (faef196): partly: a second safe house in one scene is refused before a use is spent; it asks where the agent is, and the card says which case and counts those held this mission; the sheet still shows only the uses left; smoke: b12-people, m126-long-tail, not yet run.
- Answered 2026-12-16 (rules as written), f275f21: declared at the start of a scene (p211), as a `sceneStart` action; still partly: the sheet shows only the uses left; needs npm run pack; smoke: b12-people, m126-long-tail, not yet run.
- Finished on claude/nifty-hopper-asl2ut (9c54b89), 2026-12-17: the safe houses held this mission show beside Safe House's uses on the Field and Abilities tabs and the Classic sheet (safeHousesHeld, a `held` hook on action parts); smoke: b12-people, layout, not yet run.

### F-170 · S4 · ux · Candidate — A tie is settled by itself, with no warning, and the feat always says "not chosen yet"
- Core and client: v14, GC
- Steps: 1. Add Candidate to an agent whose attributes are all 10.
- Expected: the player picks which tied attributes rise (p210), and an open choice is flagged as the sheet flags others.
- Got: Str and Dex rise at once, the first in sheet order. Neither the sheet's warnings nor the Abilities row says a choice is open; it's only on the feat's own form. That form says "+1 Lowest attribute (not chosen yet)" twice even where one of them has no tie to settle. Picking there works (Int instead of Dex).
- Evidence: .smoke/live/c/p10-tradecraft/03-candidate.js, 04-candidate2.js · .smoke/live/s/p10-tradecraft/shots/05-candidate.png
- Also seen (talents): the same silent tie for Reliable and Retired on the builder's Origin step (F-301).
- Fixed on claude/nifty-hopper-asl2ut (e29b4ad): a tie settled by sheet order is flagged (a feat's in the feats' choices, an origin's in the origin's); a grant with no tie names the attribute it lands on; smoke: b10-picks, not yet run.

### F-171 · S4 · ux · Feat Tree window — A tree's count reads as "taken of total": "Basic Skill 15/0" once all 15 are taken
- Core and client: v14, GC
- Steps: 1. Open the Feat Tree window on an agent with no feats: the tab says "Basic Skill 0/15". 2. Take Actor: "1/14". 3. Take all 15: "15/0".
- Expected: a count shaped "a/b" is taken of total, as the sheet's own "15 of 14" beside it is; or the second number says what it is.
- Got: the second number is the feats still open to the agent, so it falls as feats are taken, and a tree whose feats are all locked reads "Style 0/0". Only the tab's hover hint says so ("1 taken, 14 you can take").
- Evidence: .smoke/live/c/p10-basicSkill/22-tooltip.js, 21-contest-gc.js · .smoke/live/s/p10-basicSkill/shots/21-tree.png
- Suspect: module/apps/feat-tree-view.js:142 (`${taken}/${open}`).
- Fixed on claude/nifty-hopper-asl2ut (bc750e5): a tab counts taken of the tree's feats ("1/15"); its hint says how many more are open; smoke: b10-picks, not yet run.

### F-172 · S2 · rules · Berserker rage, aftermath — a rage in a fight always counts as 1 round on v14
- Core and client: v14, GC and player
- Steps: 1. Carrier with Berserker Basics in a fight, round 1: press the Field tab's "Berserker rage" (dice 3, 3: 8 rounds).
  2. Play to round 3. 3. Press "End the rage". Or: a 4-round rage (dice 1, 1) left to run out at round 5.
- Expected: exhausted for as many minutes as the rounds spent enraged (p185): 2 minutes (20 rounds); 4 minutes (40 rounds).
- Got: "Carrier's Enraged ended after 1 rounds: Exhausted for 10 rounds." both times, also when the scene ended it after round 3,
  and fatigued 10 rounds with Berserker Supremacy. Outside a fight it's right (24 seconds on the clock: "after 4 rounds:
  Exhausted for 40 rounds").
- Evidence: .smoke/live/c/p10-unarmed3/04-calm-pat.js, 05-rage-start.js, 06-held-probe.js, 07-rage-natural.js, 09-rage-fight-ends.js
- Suspect: on v14 `effect.start.combat` is the Combat document, not its id (06: ctor SpycraftCombat), so
  module/actions/endurance.js `heldFor`'s `game.combats.get(start.combat)` finds nothing and the count falls back on the world
  clock, which stands still in a fight. Everything read through `heldSince`/`effectStart` (Mental Leap's aftermath, foundry-compat's
  `effectDue`) compares the same field.
- Also seen (classesH): the Schemer's Mental Leap too: after 2 rounds, and after its full 10, "after 1 rounds: Exhausted for 2 rounds". The rage that ended rightly outside a fight proves nothing: there any step of the clock ends a status in rounds, F-292.
- Fixed on claude/nifty-hopper-asl2ut (590cf47): effectStart and currentStart read v14's start fight and combatant as ids (core-compat startWithIds), so a rage's or Mental Leap's rounds held count by the fight; smoke: b08-conditions, not yet run.

### F-173 · S3 · rules · Berserker rage, the fight's end — the bonus goes, the rage stays and can't be ended
- Core and client: v14, GC
- Steps: 1. Carrier rages (10 rounds) in a fight. 2. Two rounds on, end the fight. 3. Read the scores; press "End the rage".
- Expected: the rage goes on with its Strength and Constitution bonus until its rounds are up or the agent calms down (p185); the
  enraged condition itself ends with the scene (p343).
- Got: Strength and Constitution drop back (21 → 18) at once, but the agent stays enraged with a length of "None" on the effect
  and no exhaustion. "End the rage" is still shown and refuses: "Berserker Basics can't be used now: Calm down: end the
  berserker rage". Only the wrap-up card's End scene (or the clock) ends it. The wrap-up then says "As the scene ends, Carrier
  calm down." A rage begun outside a fight keeps its bonus and ends by the clock as it should.
- Evidence: .smoke/live/c/p10-unarmed3/08-rage-count.js, 09-rage-fight-ends.js
- Suspect: the feat's mark `berserk` has `duration: "combat"`, so it lapses with the combat's epoch, and every Berserker rule
  is `when: {mark: "berserk"}`.
- Fixed on claude/nifty-hopper-asl2ut (58215d0): the Berserker feats' mark lasts the scene, so the rage keeps its bonus after the fight and End the rage still works (shown only while enraged); smoke: b08-conditions, not yet run.

### F-174 · S2 · bug · Snap! — the failed save breaks no limb
- Core and client: v14, GC
- Steps: 1. Carrier with Submission Basics pins the Bodyguard and wins the next grapple check; benefit "Snap! (Submission
  Basics)". 2. Damage 8; the Bodyguard's Fortitude save rolls 5 against DC 14 (10 + half the damage). 3. Press the save card's
  "Apply: the condition".
- Expected: the player picks a limb, and the opponent takes a broken limb critical injury (p190, p332).
- Got: nothing is asked; the card changes to "Applied: the condition"; the Bodyguard's injuries stay empty and no effect is added.
  The DC, the damage (one benefit for both) and the trick's own line on the grapple card are right. Twice.
- Evidence: .smoke/live/c/p10-unarmed3/31-snap-fail.js, 35-wrestle.js ("snap")
- Suspect: packs/src/feats/submission-basics.json `snap.save` has `consequence: "featCondition"` and no `condition`, so
  module/rules/feat-rules.js:2351's consequence has nothing to set, and the Apply still marks itself done.
- Fixed on claude/nifty-hopper-asl2ut (fcad2a8): Snap!'s save is an `injury` consequence naming the broken limb: Apply records it with no Ouch roll and asks the limb; rule checks reject a trick save naming no condition; smoke: b08-conditions, not yet run.

### F-175 · S3 · rules · Free-action grapple tricks — only as the benefit of a won grapple check
- Core and client: v14, GC and player
- Steps: 1. Carrier with Brawling Supremacy holds the Bodyguard (or with Submission or Wrestling Supremacy pins him). 2. Look for Sleeper
  Hold, Breathtaking Hold or Back Breaker on the Field tab, the turn panel and the grapple card. 3. Win the next grapple check.
- Expected: each is a free action against an opponent held or pinned now (p187, p190, p191), so it can be used on the agent's count
  without the full-action check, and without giving up that check's benefit. (The other grapple tricks aren't free actions and belong
  in the list.)
- Got: none is offered anywhere until a full-action Athletics check is won, and then each takes the check's one benefit, so
  Back Breaker's "free" Coup de Grace costs a full action and a benefit. The card itself says "(a free action)". (The Coup de Grace
  it opens does cost no time, where Death Grip's counts its full action.)
- Evidence: .smoke/live/c/p10-unarmed3/21-sleeper.js, 33-breath.js, 35-wrestle.js ("rowsFree", "bb"), 32-deathgrip-pat.js
- Suspect: module/actions/grapple.js `takeBenefits` is the only place grapple tricks are offered.
- Fixed on claude/nifty-hopper-asl2ut (b425d48): an action per feat (grappleTrick) uses Sleeper Hold, Breathtaking Hold or Back Breaker as a free action on an opponent held now, its button shown while holding; out of the benefits; smoke: m110-grapple-chance, not yet run.

### F-176 · S4 · text · Prone Stance, Trip card — "is Sprawled" when the agent is made prone
- Core and client: v14, GC
- Steps: 1. Carrier in Prone Stance. 2. The Bodyguard trips them and wins.
- Expected: the card says they're prone (p190: what would make them sprawled makes them prone).
- Got: Carrier is prone and keeps the stance, which is right, but the card says "Bodyguard wins the check. Hitman Ten is Sprawled."
- Evidence: .smoke/live/c/p10-unarmed3/28-prone-sprawl-set.js
- Fixed on claude/nifty-hopper-asl2ut (590a824): the maneuver card names the condition it became (swappedCondition); smoke: m64-maneuvers, not yet run.

### F-177 · S3 · rules · Hand of God — a shot from 20 ft. away is turned back
- Core and client: v14, GC
- Steps: 1. Carrier with Spirit Supremacy in Total Defense at 10,9; the Bodyguard at 14,9 shoots with a Glock and misses. 2. Press the
  attack card's "Hand of God: the adjacent attacker takes their own attack's damage".
- Expected: not offered: only an adjacent opponent's attack can be turned (p189).
- Got: the button is there, and pressed it posts the Glock's damage against the Bodyguard ("Hitman Ten turns Bodyguard's attack back
  on them"). Shatter Weapon, also for adjacent opponents, is rightly missing from the same card. Twice.
- Evidence: .smoke/live/c/p10-unarmed3/44-hand-after.js ("far"), 45-hand-ap.js ("far")
- Suspect: packs/src/feats/spirit-supremacy.json `handOfGodTurn` is `when: {status: "totalDefense"}` with nothing on distance.
- Fixed on claude/nifty-hopper-asl2ut (b4c1e41): Hand of God's reaction needs `adjacent`, as Shatter Weapon's does; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-178 · S3 · rules · Driving Punch — picked in the attack dialog, no move is needed
- Core and client: v14, GC
- Steps: 1. Carrier with Boxing Supremacy beside the Bodyguard, not having moved. 2. Open the Field tab's unarmed attack, Trick "Driving
  Punch", roll.
- Expected: the agent must move at least 10 ft. toward the target right before the attack (p187): the trick refused, or the
  player told to use the "Driving Punch" row, which does check it ("at least 10 ft. of the move must be toward the target").
- Got: the attack rolls from where the agent stands with threat 18–20, with no word in the dialog or on the card. Twice.
- Evidence: .smoke/live/c/p10-unarmed3/17-turning.js ("driveDialog"), 18-miss-onetwo.js ("miss"), 16-boxing.js (the row, "close")
- Suspect: a trick with `moveFirst` is listed in module/actions/attack/roll.js `trickOptions` like any other; Leap and Shadow Walk
  (where the move is the player's choice) and Spear Charge are listed the same way.
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): a trick that moves first (Driving Punch, Spear Charge, Leap, Roll, Shadow Walk) isn't in the dialog's Trick select unless its own button, which checks the move, opened it; smoke: b04-offers, not yet run.

### F-179 · S3 · rules · Warrior's Grace — its extra −2 ends with the round
- Core and client: v14, GC
- Steps: 1. Carrier with Two-Hit Combo and Warrior's Grace acts last in the round (count 10, the Bodyguard 20). 2. Take both final attacks.
  3. Next turn: round 2 starts, on the Bodyguard's count; open an attack or check for Carrier.
- Expected: −4 with attack and skill checks for 1 full round, to Carrier's next count (p190, p191), opposed checks on the
  Bodyguard's count included.
- Got: −4 in round 1; in round 2, before Carrier's count, only "Two-Hit Combo −2". Two-Hit Combo's own −2 does last to his count.
- Evidence: .smoke/live/c/p10-unarmed3/62-grace-next.js ("l0" to "l2")
- Suspect: packs/src/feats/warrior-s-grace.json's mark has `duration: "round"`, Two-Hit Combo's `"fullRound"`.
- Also seen (classesH): the Soldier's Fortunes of War has the same wrong duration in its own data, F-286.
- Fixed on claude/nifty-hopper-asl2ut (dee07cd): Warrior's Grace's mark lasts 1 full round (fullRound); Flashing Weapon, Hail of Fire, Two-Weapon Mastery and Combat Expertise too; smoke: b08-conditions, not yet run.

### F-180 · S4 · ux · Master's Art — the attribute is asked twice
- Core and client: v14, GC
- Steps: 1. Carrier with Martial Arts (Dexterity) adds Master's Art. 2. Read the numbers before and after picking its own option.
- Expected: it uses the attribute chosen for Martial Arts (p189), with nothing more to pick.
- Got: it has its own "Option chosen" list of all six attributes. Until one is picked, Martial Arts' own swap is off as well (attack
  +27 → +24, damage 2d6 + 4), so a new, better feat lowers the attack; the only hint is "1 feat(s) still need their option". With
  another attribute picked the feat does nothing, its row saying "prerequisites are met again: Martial Arts (same)", which doesn't
  say the attributes must match. Once they match, every number is right.
- Evidence: .smoke/live/c/p10-unarmed3/54-martial-num.js, 55-masters.js, 56-masters-sheet.js; shots/masters-item.png
- Fixed on claude/nifty-hopper-asl2ut (41d3145): a feat with no option takes the one its "(same)" prerequisite's single feat chose (sameOption), on adding it and in the derivation; smoke: b10-picks, not yet run.

### F-181 · S4 · ux · Attack dialog, read-out — the words for other actions are cut off
- Core and client: v14, GC and player
- Steps: 1. Open an unarmed attack, Action "Kick" (or Pummel, Coup de Grace). 2. Read the Roll bar.
- Expected: the whole sentence, "Shown for a Standard Attack. This action is counted when you roll."
- Got: "Shown for a Standard Attack. This action is cou", cut at the bar's edge, with no ellipsis or hint (the bar is 424 px, the
  words need 554). The half that's lost is the one that says the numbers will change.
- Evidence: .smoke/live/c/p10-unarmed3/65-readout.js; shots/hurricane-dialog.png, deathgrip.png, readout-kick.png
- Suspect: `.spycraft-check-dialog__odds` is `white-space: nowrap` in `.spycraft-check-dialog__readout` (overflow hidden).
- Fixed on claude/nifty-hopper-asl2ut (205b73b): a note in place of the odds wraps onto a second line (`__odds--note`); smoke: layout, not yet run.

### F-182 · S4 · text · Black Palm — "poisons" after the save shrugged it off
- Core and client: v14, GC
- Steps: 1. Carrier hits with Black Palm and spends the die. 2. The Bodyguard's save against DC 20 is made (d20 20).
- Expected: a note that the target was exposed and resisted.
- Got: "Bodyguard shrugs off Black Palm poison (exotic)." and then "Carrier's Black Palm poisons Bodyguard with Black Palm poison
  (exotic)." Neither card shows the save or its DC.
- Evidence: .smoke/live/c/p10-unarmed3/52-palm-save.js
- Fixed on claude/nifty-hopper-asl2ut (590a824): Black Palm's note says the target is exposed, before the save, which settles it; the shrug-off line still doesn't give the save's DC; smoke: m74-strikes, not yet run.
- Finished on claude/nifty-hopper-asl2ut (d226a21), 2026-12-17: the shrug-off line gives the save's result and DC, rolled on the spot or applied from a save card; smoke: m74-strikes, not yet run.

### F-183 · S2 · rules · Political Clout, Favors, Immunity — Each gives any item of its category, never the one thing it is for
- Core and client: v14, GC
- Steps: 1. Carrier with Bureaucracy 18 and the three feats, Reserve picks in Security and Resources, mission Caliber V.
  2. Gear tab, Request check; choose the feat under the free Requests, its category, the highest Caliber offered (IV); roll.
  3. On the card press "Add the Item". 4. The same at mission Caliber I.
- Expected: Clout brings an invitation, Favors an extradition of Power Rating 6, Immunity a legal immunity of Power Rating 6,
  each once a mission, at once, with no Request check, whatever the mission's Caliber (p206, p290).
- Got: at Caliber V each grants a plain "Caliber IV Security/Resource pick", succeeding "by itself, whatever its DC", and the item
  list is everything in the category: 115 Security items (Dragon Skin vest, riot gear) or 90 Resources (bag full of guns, body
  double, manhunt, guided strike), so the feats are a free top-Caliber pick of anything. Legal immunity isn't in the Resource
  list at all: the gear pack files it under Tradecraft. The pack has no extradition. At Caliber I the pick is Caliber I: no
  invitation is on offer (the first is Caliber II), and a Power Rating 6 immunity is Caliber IV. Each also takes a Reserve pick
  from the pool (2 → 1), which the feats don't mention, and can't be made without one.
- Evidence: .smoke/live/c/p10-lead/11-political-cal5-pick.js, 12-political-cal1-pick.js, 07-political-cal1.js ·
  .smoke/live/s/p10-lead/out/
- Suspect: the three feats' `freeRequest` rules name only a category (`value: ["S"]`, `["R"]`); module/actions/gear.js:539 makes
  the card's pick with no `kinds` or `uuid`, though pick-items.js `choicesFor` can hold a pick to either.
- Fixed on claude/nifty-hopper-asl2ut (ad974bd): the feats' freeRequest rules name their item (grant): Clout the invitations, Immunity the Power Rating 6 legal immunity, Favors a made extradition of Power Rating 6; at once, any Caliber, no check, dice or Reserve pick; smoke: m106-actions, not yet run.

### F-184 · S2 · rules · Mark of a Professional, Skill Mastery — They take the error range to 0: a natural 1 is no longer an error, where the book stops it at 1
- Core and client: v14, GC and player
- Steps: 1. Carrier (Bluff 10 ranks, error range 1) takes Actor, False Start (Actor) and Mark of a Professional (Actor). 2. Roll Bluff, "Other use", DC 70, natural 1.
- Expected: the feat cuts the error range by 1, to 1 at the least (p202), so a natural 1 is still an error, and the GC can activate it.
- Got: the card says "Error —"; natural 1 fails with no "Error" and no "Activate error" button, so no critical failure is possible with the feat's skills at 1 rank or more. At 0 ranks it's right: Impress goes from 1–3 to 1–2. Because the 1 isn't an error, Practice Makes Perfect then also counts it as a 10 (1 +19 = 29) and the Skill Masteries let it be re-rolled.
- Evidence: .smoke/live/c/p10-advancedSkill/08-time-setup.js, 04-pat-rolls.js, 09-time.js, 10-appraise.js · .smoke/live/s/p10-advancedSkill/out/*-08-time-setup.json, *-04-pat-rolls.json
- Also seen (classesA): Skill Mastery, the class option of the Scientist, Intruder, Snoop and Hacker (p39, p41, p44,
  p49), does the same: "Error —" at 10 ranks, though its own box says "at least 1" (c/p11-classesA/12-sci-rest3.js,
  11-sci-rest2.js).
- Suspect: packs/src/feats/mark-of-a-professional.json's `error` modifiers are a plain −1; module/rules/core-tables.js `narrowedError` has the floor, but module/actions/check.js adds `featRules.error` without it (errorRange stops at 0).
- Also seen (classesC2): the Wheelman's Skill Mastery gives "Error —" though its own box says "at least 1" (c/p11-classesC2/90, 91).
- Also seen (classesF): By Any Means, and the Skill Mastery from Masks, too.
- Also seen (classesG): the Skill Mastery from Mad Skillz and Huntsman too.
- Also seen (classesI): A Sucker Born Every Minute takes a Bluff or Manipulate error range of 1 to 0.
- Also seen (classesJ): the Inventor's Mark of a Professional (Techie) takes the Computers and Electronics error range from 1 to 0 (c/p11-classesJ/92-mark.js). Field Test and Breakdown may reach 0, by their own words.
- Fixed on claude/nifty-hopper-asl2ut (e6add67): every book "minimum 1" cut (Mark of a Professional, the Skill Masteries, By Any Means, Bombard, Explosive, Grenade and Guided Weapon Basics) is marked `min: 1` and stops at 1 (feat-rules errorParts → checkRanges/assembleAttack errorToOne); cuts with no minimum (No Worries, One Shot, Meticulous, Breakdown, Field Test, A Sucker Born Every Minute, a favored contact) still reach 0, as p98 allows; needs npm run pack; smoke: b09-dice, not yet run.

### F-185 · S4 · ux · Check card, Re-roll — On an older card the re-roll choice still lists, first, the feat with no uses left; picked, it is refused and nothing is re-rolled
- Core and client: v14, player
- Steps: 1. Pat's Carrier holds Advanced and Perfect Skill Mastery (Actor). Fail three Bluff checks. 2. Re-roll the first with Advanced Skill Mastery (its one use). 3. Press "Re-roll" on the second card and confirm the first choice.
- Expected: the choice lists only feats with a use left, as a card posted afterwards does ("Re-roll: Perfect Skill Mastery").
- Got: the list is "Advanced Skill Mastery, Perfect Skill Mastery" with the spent one chosen; Confirm warns "No uses of Advanced Skill Mastery are left this period." and the press is wasted. Likewise the button stays on older cards when every use is gone.
- Evidence: .smoke/live/c/p10-advancedSkill/05-pat-reroll.js, 06-pat-reroll2.js, 07-pat-reroll3.js
- Fixed on claude/nifty-hopper-asl2ut (7b646a5): the card's Re-roll button and its choice list only rules with a use left today (rerolls.js usableRerolls; a card action's `shown`); smoke: b09-dice, not yet run.

### F-186 · S4 · text · Check dialog, taking 20 — With Attention to Detail the refusal still says an error range of 1–2 is too wide, the very range the feat allows
- Core and client: v14, GC
- Steps: 1. Carrier (Analysis 0 ranks, error range 1–3) with Attention to Detail. 2. Analysis, Appraise, Take 20, Roll.
- Expected: refused, as the feat reaches only 1–2 (p202), with a reason that fits: wider than 1–2.
- Got: "You can't take 20 with an error range of 1–2 or wider."
- Evidence: .smoke/live/c/p10-advancedSkill/10-appraise.js (e3atd)
- Fixed on claude/nifty-hopper-asl2ut (590a824): the refusal says the narrowest range refused (canTake errorLimit): 1–3 with Attention to Detail; smoke: b14-words, not yet run.

### F-187 · S4 · ux · Knowledge dialog — The Skill Masteries' boxes don't say which skills they are about, and two copies read the same
- Core and client: v14, player
- Steps: 1. Carrier with Actor and Observer, Advanced Skill Mastery twice (Actor, Observer) and Grand Skill Mastery (Observer). 2. Press Knowledge.
- Expected: each box says when it counts, as the Basic Skill feats' do ("Actor: A Knowledge check about Bluff or Impress (+2)").
- Got: "Advanced Skill Mastery (+3)" twice and "Grand Skill Mastery (+4)", nothing more, though they give their bonus only for the chosen feat's two skills. The player can't tell which to tick.
- Evidence: .smoke/live/c/p10-advancedSkill/16-pat-after.js, 14-pat-two.js · .smoke/live/s/p10-advancedSkill/shots/16-knowledge.png
- Suspect: the masteries' `…Knowledge` rules carry no `text`; the Basic Skill feats' do.
- Also seen (classesJ): the Field Analyst's boxes in the Knowledge dialog don't say which skills they cover either (c/p11-classesJ/57-plan-know.js).
- Fixed on claude/nifty-hopper-asl2ut (16f2c0a): the Advanced, Grand and Perfect Skill Masteries' Knowledge rules say their feat and skills ("Actor: a Knowledge check about Bluff or Impress"), and the Knowledge dialog hides a box once a skill of its own lends synergy (it applies then); the Field Analyst's boxes weren't traced; smoke: b04-offers, not yet run.

### F-188 · S4 · text · Agent file, ranks over the maximum — The warning names no skill and gives the wrong limit (4) for Unlocked Potential's skill, whose limit is 7
- Core and client: v14, GC
- Steps: 1. A Level 1 agent takes Unlocked Potential and picks Computers on its form (maximum 7, p203). 2. Record 8 ranks in Computers.
- Expected: the warning says which skill is over and its own limit, 7.
- Got: "A skill has more ranks than allowed, now (4) or at the Career Level they were bought."
- Evidence: .smoke/live/c/p10-advancedSkill/18-unlocked.js (max8)
- Suspect: module/rules/agent.js passes `maxRanks`, the Career Level's plain maximum, to `spycraft.warnings.ranksOverMax`.
- Fixed on claude/nifty-hopper-asl2ut (e717c8c): the warning names each skill over with its own maximum; smoke: b10-picks, not yet run.

### F-189 · S4 · ux · Depth of Study — Its extra fortes are shown nowhere: "Free focuses: 0 of 0 left", then "Cultures 4/2"
- Core and client: v14, GC and player
- Steps: 1. A Level 1 agent with Cultures 4 (2 focuses earned) takes Depth of Study and chooses "2 fortes". 2. Open the sheet's "Focuses and fortes". 3. Take 2 Cultures focuses and 2 fortes.
- Expected: the panel says 2 free fortes are to be taken, as it says "Free focuses: 2 of 2 left" for the feat's other option, and counts them apart from the focuses.
- Got: "Free focuses: 0 of 0 left" before and after, and "Cultures 4/2" once they are taken, which reads as 2 too many. The limit itself is right: 2 extra fortes pass, a third warns. An agent who never takes them isn't told.
- Evidence: .smoke/live/c/p10-advancedSkill/22-depth.js, 23-pat-depth.js, 24-fortes.js
- Fixed on claude/nifty-hopper-asl2ut (e717c8c): the focuses panel and the builder show "Free fortes: x of y left", and a skill's count leaves out the fortes they cover; smoke: b10-picks, layout, not yet run.

### F-190 · S3 · bug · I Can Swim, check dialog — Buying a banked rank leaves the read-out and the odds at the old bonus; the card rolls the new one
- Core and client: v14, player
- Steps: 1. A Level 2 agent with I Can Swim and 3 banked points, Athletics 4. 2. Open Athletics from the Field tab; press "Buy a rank (1 pt)". 3. Set DC 15. 4. Roll.
- Expected: the read-out follows at once: 1d20 + 5, 55% against DC 15.
- Got: "1d20 + 4 · Ranks +4", still 4 after 5 seconds and after the DC is typed ("50% against DC 15"); the card rolls "10 +5 = 15 … Ranks +5". A dialog opened afresh says +5. Acrobatics 0 ranks to 1: the read-out stays at +1, synergy only. The notice then says "Acrobatics is now 1 ranks.", and the warning for points left over lacks a space ("I Can Swim:Career Level(s) 1").
- Evidence: .smoke/live/c/p10-advancedSkill/30-uma-bank.js, 31-bank-readout.js · .smoke/live/s/p10-advancedSkill/shots/31-bank.png
- Suspect: module/actions/skill-bank.js calls the dialog's `refresh`, which reads a bonus worked out when the dialog opened.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): a dialog part's refresh works the read-out out afresh (the memo's epoch), so a rank bought shows at once; the notice reads "spends banked skill points on a rank of X (N in all)" and the warning has its space; smoke: b03-totals, not yet run.

### F-191 · S3 · bug · Well-Rounded, Field tab — The sheet's Cap stays at 15 for skills with 0 ranks; the card uses 20
- Core and client: v14, player
- Steps: 1. Carrier with Training and Well-Rounded, Impress 0 ranks. 2. Read the Field tab's Impress row. 3. Roll it: 18 +4.
- Expected: the feat's +5 (p203) shows on the sheet as Talented's does: cap 20.
- Got: the row says "Impress Cha 0 15 +4"; the card says "18 +4 = 20 … Cap 20 · capped".
- Evidence: .smoke/live/c/p10-advancedSkill/36-wr-setup.js, 37-pat-wr.js
- Suspect: the feat's cap is a check `modifier` (`when: ranks 0`), Talented's a `resultCap` grant.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the sheet's skill rows read sheetSkillTotals (the roll's previewCheck with the skill's ranks), so Well-Rounded's cap counts on a skill with 0 ranks; smoke: b03-totals, not yet run.

### F-192 · S4 · rules · Talented — Its +5 result cap stops at 60, a limit the book gives the origins and Well-Rounded but not Talented
- Core and client: v14, GC
- Steps: 1. Carrier with Talented (Actor) and Bluff at 15, 18 or 23 ranks (cap 60 without the feat).
- Expected: cap 65: p203 raises both skills' caps by 5 with no maximum, where Well-Rounded on the same page and the origins' +5 (p21) each say 60 at most.
- Got: 60. At 0, 5, 10 and 12 ranks the +5 is right (20, 35, 55, 55).
- Evidence: .smoke/live/c/p10-advancedSkill/36-wr-setup.js (caps)
- Suspect: module/rules/agent.js holds every cap increase to ORIGIN_RESULT_CAP_LIMIT.
- Fixed on claude/nifty-hopper-asl2ut (e717c8c): only the origin's result cap rise stops at 60; a feat's (Talented's) adds on top; smoke: b10-picks, not yet run.

### F-193 · S3 · bug · Photographic Memory, Field tab — The sheet's Knowledge total leaves out the feat's +2, which every Knowledge check adds
- Core and client: v14, player
- Steps: 1. Carrier (Career Level 20, Int +3) with Photographic Memory. 2. Read the Field tab's Knowledge row. 3. Press it.
- Expected: +25 in both places: the feat's +2 insight is on all Knowledge checks (p202).
- Got: the row says "Knowledge Int +23"; the dialog "1d20 + 25 … Photographic Memory +2" and the card "18 +25 = 43".
- Evidence: .smoke/live/c/p10-advancedSkill/43-pat-photo.js
- Suspect: the bonus is a check `modifier` only, as Brawling Basics' Initiative +2 is (F-162).
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the sheet's Knowledge total is knowledgeCheck's, the roll's own, Photographic Memory's +2 among it; smoke: b03-totals, not yet run.

### F-194 · S4 · text · Photographic Memory, Knowledge dialog — The dialog still says Knowledge checks are passive and seen by the GC, though the feat makes them active
- Core and client: v14, player
- Steps: 1. Carrier with Photographic Memory. 2. Press Knowledge.
- Expected: the line above the fields says the check is active, or is left out.
- Got: "Knowledge checks are passive, so the GC sees the result." The card is then active, seen by the player, with Boost and Activate threat.
- Evidence: .smoke/live/c/p10-advancedSkill/43-pat-photo.js (intro)
- Fixed on claude/nifty-hopper-asl2ut (590a824): the Knowledge dialog's line says the check is active with knowledgeActive; smoke: b14-words, layout, not yet run.

### F-195 · S3 · ux · Training, level window — Nothing says the feat's 5 skill points are there to spend: "4 of 4 skill points spent", and nothing warns that they are left
- Core and client: v14, player
- Steps: 1. An agent takes Training (at Level 1, or in the level window's Feats step). 2. Open the level window's Skills step and spend the level's 4 points.
- Expected: the step says the feat's 5 points are left, and what's left to do lists them, as it does other things left over.
- Got: "Career Level 2: 4 of 4 skill points spent" and no note in the step or in what's left to do. Three cross-class ranks more and the line still says "4 of 4", as Training pays silently; past the 5 it says "5 of 4". The sheet only says "Skill points: 16 of 21 spent". The points themselves work: 1 rank each, cross-class too.
- Evidence: .smoke/live/c/p10-advancedSkill/45-l3-train.js, 46-reg-l2.js · .smoke/live/s/p10-advancedSkill/shots/45-train.png, 46-reg.png
- Suspect: module/apps/agent-builder/steps-skills-to-gear.js builds the line from the level's row alone, without `skillPoints.bonus`.
- Fixed on claude/nifty-hopper-asl2ut (e717c8c): the Skills step shows the bonus points no level owns left to spend, and the level and the build ask about them before finishing; smoke: b10-picks, not yet run.

### F-196 · S3 · rules · Talented, Well-Rounded — Taken after Level 1, they reach back: free ranks for those bought before, and refunded points
- Core and client: v14, player and GC
- Steps: (a) 1. Uma, Career Level 2, Computers 8, Electronics 0, opens the Level 3 window. 2. Feats: Talented, option Techie. (b) Carrier, Career Level 20, with many cross-class ranks, takes Training, then Well-Rounded.
- Expected: Talented gives a rank in the other skill each time one is bought while the feat is held; Well-Rounded changes what ranks 1 to 3 cost when bought (p203). Neither changes ranks already bought.
- Got: (a) Electronics goes from 0 to 6 at once, for nothing. (b) the points spent fall from 141 to 117, so 24 points bought at Levels 1 to 20 come back to spend.
- Evidence: .smoke/live/c/p10-advancedSkill/44-l3-feats.js (sk), 17-gates.js (Well-Rounded)
- Suspect: known to the code: docs/rules/feats.md says the system doesn't record the level a feat was taken at, so both count every rank held.
- Fixed on claude/nifty-hopper-asl2ut (bc750e5): Talented's pairs and Well-Rounded's cheap ranks count only the ranks bought from the level the feat was taken at; feats held from before the level was kept count every rank; smoke: b10-picks, not yet run.

### F-197 · S2 · bug · Eye in the Sky — The button never hands out the spy satellite
- Core and client: v14, player
- Steps: 1. A Snoop at Level 14 or more. 2. Field tab, Eye in the Sky, press Spy satellite.
- Expected: permanent access to a Caliber V keyhole reconnaissance resource, p50
- Got: "The compendium has no Reconnaissance, keyhole to hand out." Nothing is given, the use isn't spent. The pack does hold it.
- Evidence: .smoke/live/c/p11-classesA/21-snoop-pat.js
- Suspect: module/rules/requested-gear.js `freePickFits` returns false for any `reputationOnly` entry before it reads the pick's name; `packs/src/gear/reconnaissance-keyhole-rep.json` is one
- Also seen (classesG): the Hacker's Trap Door never offers the cover identities of Power Rating 9-10 or the dossiers of 6-7, Reputation entries too, though from Level 11 he may take them.
- Fixed on claude/nifty-hopper-asl2ut (a30671a): a free pick that names its item hands out a Reputation-only entry (freePickFits, freePickChoices, a pick's own entry first), and the loadout doesn't warn about one from an origin's or ability's pick; Trap Door's dossiers and cover identities past Caliber V come with it; smoke: b02-use, not yet run.

### F-198 · S2 · rules · Evasion — It works only against blasts: a trap's damage is still halved on a made save
- Core and client: v14, GC
- Steps: 1. Intruder 20, not flat-footed. 2. Place a Spring-loaded blade (Power Rating 4) on him and spring it, d20 = 10. 3. Apply the damage card.
- Expected: any attack or event whose damage a Reflex save cuts does nothing on a made save, and half on a failed one from Level 11, p39
- Got: the save is made (30 against DC 16), then 16 damage (half of 32) is posted and applied. A grenade works: 0 on a made save, half on a failed one at Level 20, all of it on a failed one at Level 2.
- Evidence: .smoke/live/c/p11-classesA/85-trap.js, 86-ud.js; blasts 82-apply2.js
- Suspect: module/actions/security.js `trapSaveDamage`; only module/actions/area.js's blasts read `featEffects.evasion`. By the code, acid's Reflex save (p335) has the same gap; not played
- Fixed on claude/nifty-hopper-asl2ut (8d93489): Evasion read by one rule (rules/damage.js reflexShare) for blasts, traps and acid; an evaded trap or acid hit posts a note; smoke: b08-conditions, not yet run.

### F-199 · S3 · rules · Skill Mastery — Which skill it is for is never asked, and its box is on every skill
- Core and client: v14, player
- Steps: 1. Choose Skill Mastery under Research Project on the class. 2. Open checks with Science, Drive and Bluff.
- Expected: 1 class skill is chosen, and only it benefits, p44 (and p41, p49)
- Got: no skill is asked or kept anywhere. The box is on every skill's check, Bluff (not a Scientist class skill) too, and works on each.
- Evidence: .smoke/live/c/p11-classesA/10-sci-rest.js (mastery, mDrive, mBluff)
- Also seen (classesB): the same for the Sleuth's It's Elementary and the Wheelman's Drivers Only.
- Also seen (classesF): Masks' Skill Mastery is a box on every skill, Computers too.
- Also seen (classesG): the Skill Mastery from Mad Skillz and Huntsman too.
- Fixed on claude/nifty-hopper-asl2ut (16f2c0a): every Skill Mastery option (8 classes, and the Pointman's and Schemer's cross-class copies) asks for 1 of the class's class skills and counts for it alone (`skill: "@optionPicks"`), with no box; a cross-class option's own picks are asked and kept under the picked ability's key (module/rules/ability-picks.js, heldAbilities); needs npm run pack and npm run premades; smoke: b04-offers, not yet run.
- Rules as written (2026-12-16, 94a6c38): a Pointman's or Schemer's Masks Skill Mastery picks from the Faceman's class skills (p37, p42); needs npm run cross-class (run), npm run pack and npm run premades; smoke: b04-offers, not yet run.

### F-200 · S3 · rules · Evasion III — Take 10 is offered only on the sheet's own save, never on a blast's or a trap's
- Core and client: v14, GC
- Steps: 1. Intruder 20. 2. Roll a Reflex save from the sheet: "Take 10" is there and works (26). 3. Catch him in a blast and press Roll saves, or spring a trap on him.
- Expected: he may take 10 with any Reflex save, p39
- Got: the d20 is rolled at once, with no way to take 10, on the saves Evasion is for.
- Evidence: .smoke/live/c/p11-classesA/83-reflex.js, 81-saves2.js, 85-trap.js
- Suspect: the `rollSave` calls in module/actions/area.js and security.js never pass `take10`
- Fixed on claude/nifty-hopper-asl2ut (8d93489): blast, trap, tripwire and acid Reflex saves are taken as 10 where Evasion III allows it and 10 makes the save (takesTenOnSave); smoke: b08-conditions, not yet run.

### F-201 · S3 · rules · Procure — The 2 extra in Reserve may only be Common Items, never gear picks
- Core and client: v14, player
- Steps: 1. Intruder with Wisdom 14 and Procure. 2. Gear tab, Reserve.
- Expected: 2 more Reserve gear picks and/or Common Items, p40
- Got: "0 of 2 held back (Wisdom modifier), with 2 more Common Items from feats and abilities": held picks still stop at the Wisdom modifier.
- Evidence: .smoke/live/c/p11-classesA/41-hat.js (gear), 40-mission.js
- Suspect: module/rules/gear.js, `held` takes only Common Items off against `extraItems`
- Fixed on claude/nifty-hopper-asl2ut (286fc63): Procure's rule is extraReserveHeld: 2 more Reserve picks and/or Common Items held past the Wisdom modifier, with a line on the Gear tab; smoke: m44-wiring, not yet run.

### F-202 · S3 · ux · Gear Picker, Gear Prep — The pick a Caliber higher can't be made there
- Core and client: v14, player
- Steps: 1. Caliber III mission, Intel Phase, an Intruder with Gear Prep. 2. Pick gear, Weapons, Caliber IV.
- Expected: 1 mission pick may be taken as if the Caliber were IV, p39
- Got: with "Only what still fits" on, no row; with it off, every row says "No room" and "It's above Caliber III, the most this pick may reach". The only way is to drop the item on the sheet, set it as a mission pick, switch its own window to edit and choose "1 Caliber higher" under Pick; the warning then clears, and a second such pick is warned. Nothing points there. Spy vs. Spy (p50) uses the same rule.
- Evidence: .smoke/live/c/p11-classesA/43-picker.js, 44-picker2.js, 45-trades.js, 49-up3.js
- Also seen (classesB): Custom Ride and Heavily Armed use the same pick a Caliber higher (checked by data, the picker not opened).
- Also seen (classesE): the Raptor's Cutting Edge uses the same pick (checked by data, the picker not opened).
- Also seen (classesH): the Soldier's Big Stick uses the same pick (given by data, the picker not opened).
- Fixed on claude/nifty-hopper-asl2ut (1b5dc18): the Intel Phase's picker offers "A Caliber higher" on an entry above the mission's Caliber while a feat's or ability's allowance for its category is left (loadout `raised`, raisedPickOpen), taken as a mission pick in mode "up"; the sidebar counts them. The builder's picker isn't changed; smoke: b02-use, not yet run.

### F-203 · S3 · text · Master Thief — Refused on a check with no DC, in another ability's name
- Core and client: v14, player
- Steps: 1. Intruder with Master Thief, Sneak 10 ranks. 2. Sneak, Hide check, no DC, tick Master Thief, roll.
- Expected: the opposed result becomes 1 more than the opponent's, p40; or a refusal that says what to do
- Got: "Long Con sets the result to the DC + 1, so the check needs its DC first." Long Con is the Con Artist's. In a contest (a Feint) it works: 47 against 46.
- Evidence: .smoke/live/c/p11-classesA/52-thief.js; works: 58-feint2.js, 59-gc-roll.js
- Suspect: module/actions/check.js, `longConNeedsDc` for every `declareResult` rule
- Also seen (classesF): Crusade without a DC is refused in Long Con's name.
- Fixed on claude/nifty-hopper-asl2ut (16f2c0a, b56a2ef): a declared result refused for want of a DC names the option ticked (Master Thief, Crusade) and says to type the opponent's result as the DC or roll it as a contest; Long Con keeps its own words; smoke: b04-offers, not yet run.

### F-204 · S3 · bug · Feat Tree, Intense Study — A feat the +2 career levels allow shows as locked
- Core and client: v14, GC
- Steps: 1. Scientist 4 with Scholar. 2. Feat Tree, Advanced Skill Mastery (Career Level 6).
- Expected: the prerequisites count the career level as up to 2 higher, p44
- Got: the node is locked and the panel says "Prerequisites not met". Added anyway, the feat is met with no warning. At Level 20 the node is open.
- Evidence: .smoke/live/c/p11-classesA/10-sci-rest.js (asm4), 11-sci-rest2.js (panel), 12-sci-rest3.js (panel20)
- Fixed on claude/nifty-hopper-asl2ut (bc750e5): the Feat Tree window reads an open Intense Study pick's trees 2 career levels higher, as the builder does; smoke: b10-picks, not yet run.

### F-205 · S3 · rules · Ph.D. — Every skill is offered, not only the class's
- Core and client: v14, player
- Steps: 1. Scientist 2. 2. Open the class, Ph.D.'s choice.
- Expected: 1 Scientist class skill, p44
- Got: all 30 skills are offered (Acrobatics, Bluff, Sneak…), with no warning.
- Evidence: .smoke/live/c/p11-classesA/02-pat-picks.js
- Also seen (classesE): the Virtuoso's Ph.D. too.
- Also seen (classesH): the Soldier's Weapon Specialist offers proficiencies the agent doesn't have, F-289.
- Fixed on claude/nifty-hopper-asl2ut (41d3145): Ph.D.'s options and grants are the class's own skills (Scientist, Virtuoso; the cross-class copies follow); smoke: b10-picks, not yet run.

### F-206 · S3 · bug · Electronics Familiarity — The sheet's Electronics leaves out the +1 the roll adds
- Core and client: v14, player
- Steps: 1. Scientist with Electronics Familiarity, Electronics 10 ranks, Int +6. 2. Compare the Field tab with a check.
- Expected: +1 with every Electronics check, so +17 in both, p44
- Got: the sheet says Int +16; the dialog and card +17. F-162 is the same with Brawling Basics and Initiative.
- Evidence: .smoke/live/c/p11-classesA/11-sci-rest2.js (row, fam)
- Also seen (classesG): the Hacker's Electronics Familiarity, and his Hard-Wired: with Intelligence damage the sheet says Computers +11 and the roll is +13.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the sheet's skill bonuses are the roll's (sheetSkillTotals), Electronics Familiarity's +1 and Hard-Wired's steadied attribute among them; smoke: b03-totals, not yet run.

### F-207 · S3 · rules · Stash It, Wired for Sound — The card charges a half action for a full action
- Core and client: v14, player and GC
- Steps: 1. Sleight of Hand, Stash Item (Person), tick Stash It (or Wired for Sound at a target), roll.
- Expected: either takes a full action, p41, p50
- Got: "Takes 1 half actions". The box's own words say "a full action".
- Evidence: .smoke/live/c/p11-classesA/24-spook.js, 25-search.js
- Fixed on claude/nifty-hopper-asl2ut (50648fa): a stash with Stash It or Wired for Sound takes a full action on the card; smoke: b14-words, not yet run.

### F-208 · S3 · bug · Faculty — The helpers' token is Hostile
- Core and client: v14, player
- Steps: 1. Scientist with Faculty presses its button.
- Expected: assistants on the team's side, p44
- Got: the Academic appears beside the caller with a Hostile token, so whatever reads sides counts them as opponents. F-027 is the same for agents' tokens.
- Evidence: .smoke/live/c/p11-classesA/08-faculty.js
- Suspect: module/actions/companions.js `makeSampleNpc` defaults to Hostile
- Also seen (classesB): the Wheelman's Pit Crew's Tool-Pusher is Hostile too.
- Also seen (classesC): the Politico's Security Detail is Hostile beside him too.
- Also seen (classesD): the Guide's Backup friend is Hostile too.
- Also seen (classesF): the Faceman's Backup friend is Hostile too.
- Fixed on claude/nifty-hopper-asl2ut (fb7f58a): makeCompanion stands an agent's helpers Friendly (a replacement vehicle keeps its own); smoke: m87-friends, not yet run.

### F-209 · S4 · ux · Subvert — A Strategy it bars gives no reason
- Core and client: v14, player and GC
- Steps: 1. Brainwashing, round 2, the Snoop presses Change Strategies.
- Expected: last round's card says why it can't be played, as one short of the Lead does ("Needs Lead 6–9")
- Got: Fluster and Hold Fast are greyed with no word of it; only the chat card tells.
- Evidence: .smoke/live/c/p11-classesA/37-subvert-gc.js, 38-subvert3.js (the card's whole words)
- Also seen (classesB): after Change Strategies (The Game is Afoot, The Truth Will Set You Free) last round's card is greyed under "No requirements", and a second press posts the same card again; That's Impossible! with its uses gone reads "Needs No uses of the ability left" (c/p11-classesB/24-man-hands.js, 30-int-pat.js, 65-chase-r2.js).
- Also seen (classesG): the Strategies Ghost in the Machine closes give no reason.
- Also seen (classesI): the Strategy Shortest Way to the Heart bars gives no reason on its card.
- Fixed on claude/nifty-hopper-asl2ut (4587f7b): a card a lock closes gives the lock's reason (held to last round's Strategy, or must differ from it), covering Subvert, Change Strategies, Ghost in the Machine and Shortest Way to the Heart; spent uses read "No uses of the ability left" without "Needs"; a second Change Strategies in a round is refused; smoke: m44-vehicles, layout, not yet run.

### F-210 · S4 · ux · Flawless Search — The dialog says 0% for a check that can't fail but on an error
- Core and client: v14, GC
- Steps: 1. Snoop 20, Search +13, DC 40.
- Expected: odds that count the sure success, up to class level + 20, p49
- Got: "0% against DC 40"; a 5 then succeeds. Kin to F-050 (odds that ignore the cap).
- Evidence: .smoke/live/c/p11-classesA/20-snoop-skills.js
- Also seen (classesB): the odds leave out the Sleuth's Human Nature ("5% against DC 35" where only an error fails).
- Also seen (classesF): All Over the World's checks say 0% where only an error fails.
- Also seen (classesG): 'L337 is left out of the odds ("0% against DC 40", then a 3 succeeds).
- Also seen (classesH): the attack dialog's odds stay at 95% with One in a Million ticked.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): checkChance counts a sure success (autoSucceed, the card's) as every roll but an error, and a take short of the DC as met; One in a Million's attack odds not changed (hitChance); smoke: b03-totals, not yet run.

### F-211 · S4 · ux · Request Check, Procure — "In a city" is asked twice, and the refusal doesn't name the box
- Core and client: v14, player
- Steps: 1. Intruder with Procure, Caliber III. 2. Request a Caliber IV weapon, "Where the agent is: In a city" as it stands.
- Expected: Procure counts in a city, p40
- Got: the request is refused ("Only a free Request that ignores the mission's Caliber reaches it") until a second box, "Procure: you're in a city", is ticked too. Ticked, it's granted in half the time.
- Evidence: .smoke/live/c/p11-classesA/47-req.js, 50-req2.js
- Fixed on claude/nifty-hopper-asl2ut (286fc63): the Request reads Procure's city from "Where the agent is" where the map doesn't say, with no Procure box, and a refusal for want of a city says so; smoke: m106-actions, not yet run.

### F-212 · S4 · text · Flawless Search — "a Analysis" in its description
- Core and client: v14
- Steps: 1. Read the ability.
- Got: "when you fail a Analysis or Search check"
- Evidence: packs/src/classes/snoop.json
- Fixed on claude/nifty-hopper-asl2ut (50648fa): an Analysis in Flawless Search (Snoop, Surveillance Expert), an Investigation in Human Nature; needs npm run pack; smoke: none (packs test in npm test).

### F-213 · S4 · text · Uncanny Dodge IV — The save's card says the count drops 2 when it drops 1
- Core and client: v14, GC
- Steps: 1. Intruder 20 in a fight. 2. Spring a trap on him, the Reflex save failed.
- Expected: half of what the failed save costs his Initiative Count, rounded down, p40
- Got: the fight takes 1 off, rightly (2 at Level 15), but the save's card says "Initiative at round end: Failed save −2."
- Evidence: .smoke/live/c/p11-classesA/90-fluid.js
- Also seen (classesF): the Explorer's Uncanny Dodge IV too: its card says -2 for -1.
- Fixed on claude/nifty-hopper-asl2ut (25b83ba): the card's count line halves as the fight does (takenFluid); smoke: b14-words, not yet run.

### F-214 · S4 · ux · Check dialog, class options — Ticks with only the ability's name, for rules that apply by themselves
- Core and client: v14, player
- Steps: 1. Intruder with Booby Trap, Mechanics, Sabotage. 2. Scientist with Elbow Grease, Mechanics, Repair.
- Expected: no tick for what is already counted, or words that say what it does
- Got: two ticks both named just "Criminal Mind", and one named "Research Project (+4)" that stands unticked beside a read-out that already adds the +4. Ticked or not, the roll is the same. Beside them, a long box breaks after the name, so its words start on the next line with a colon (": Master Thief: set…"). Kin to F-087.
- Evidence: .smoke/live/c/p11-classesA/94-booby.js, 95-nameless.js, shots/booby-boxes.png
- Also seen (classesB): Trail Signs' nameless box; Drivers Only's "(+4)" beside a read-out that counts Elbow Grease already; Vehicle Familiarity's Maneuver box on a Repair check.
- Also seen (classesD): Friends in Low Places shows eight boxes with only its own name on a Canvass Area check; they apply by themselves.
- Also seen (classesE): the nameless boxes of Ploy and Whatever's Handy.
- Also seen (classesF): "Masks: …", "Crusade: Crusade: …" and "Quick Change: Quick Change: …".
- Also seen (classesG): Trail Signs' box reads only "Huntsman".
- Also seen (classesH): "Hyperconscious" is a bare box on every check.
- Also seen (classesJ): Breakdown shows two boxes on a Disable check, though it applies by itself (c/p11-classesJ/91-break.js).
- Fixed on claude/nifty-hopper-asl2ut (16f2c0a): the same filter as F-087: Booby Trap's, Elbow Grease's, Trail Signs', Friends in Low Places', Breakdown's and Hyperconscious' ticks apply by themselves on their own checks and stand on no other; the box's name and words wrap as one run, so no line starts with a colon; smoke: b04-offers, layout, not yet run.

### F-215 · S4 · text · Global Search — Its name says "2/session" at Level 20; the uses are per mission
- Core and client: v14, GC
- Steps: 1. A Level 20 Sleuth's Abilities tab, or the Field tab's Locate a target.
- Expected: "2/mission": the ability is per mission at Level 20 as at Level 10 (p48; the printed class table's "session", p47, is its slip)
- Got: "Global Search 2/session"; the rule counts per mission, as it should
- Evidence: .smoke/live/c/p11-classesB/01-make.js · shots/slu-field.png
- Suspect: the Sleuth's table row for Level 20 (packs/src/classes/sleuth.json)
- Also seen (classesH): Cunning Plan's and Renaissance Man's rows say "/session" for uses that are a scene's and a mission's.
- Fixed on claude/nifty-hopper-asl2ut (50648fa): Sleuth 20 "global search 2/mission"; Schemer's Cunning plan per scene, Renaissance man per mission; needs npm run pack; smoke: none (packs test in npm test).

### F-216 · S2 · rules · Repair, vehicles — A broken vehicle in play can't be repaired with a Repair check
- Core and client: v14, player (Pat) and GC
- Steps: 1. A car actor with three failed Damage saves ("broken"), its token on the scene, a Wheelman familiar with it. 2. Pat targets it and rolls Mechanics, Repair. The same with nothing targeted.
- Expected: the check is rolled at the vehicle's Complexity and, won, repairs it (p143); Vehicle Familiarity's bonus and Driven's doubled dice are for just this (p52-53)
- Got: "Whl has nothing broken to repair, and no one targeted with anything broken." and no roll. Only items are looked at, so a vehicle that is an actor can only be made whole by the Repair button on its own sheet, which asks no check. The player's way round is "Other use", which gets neither Driven's second die nor the Repair boxes (Vehicle Familiarity, Elbow Grease).
- Evidence: .smoke/live/s/p11-classesB/done/191782867-42-whl-rep.js (the car targeted; c/p11-classesB/42-whl-rep.js is a later version with nothing targeted) · .smoke/live/s/p11-classesB/out/191782867-42-whl-rep.json · module/sheets/VehicleSheet.js #onRepair
- Suspect: module/actions/repair.js `itemsFor` reads the target's items, never the target
- Fixed on claude/nifty-hopper-asl2ut (41677a3): a Mechanics/Repair check offers a broken or harmed vehicle targeted or the one the roller is aboard, at its Complexity; success clears failed saves, harm and critical hits; smoke: repair, not yet run.
- Answered 2026-12-16 (rules as written), e0468df: a Repair critical failure now bars a vehicle's repair as an item's (p143); smoke: repair, not yet run.

### F-217 · S3 · rules · Drivers Only, firmpoints — Gunnery, Most Lethal and Vehicular Instinct pass over a weapon mounted on a firmpoint
- Core and client: v14, player and GC
- Steps: 1. Wheelman 20 with the three options. 2. In a fight, fire a Machine gun, heavy (a vehicle weapon) at a target in range, then an M60 installed on a Truck, light tactical's firmpoint.
- Expected: all three work with any vehicle-mounted weapon (p53-54), and a firmpoint is a vehicle's mount for an ordinary machine gun, grenade or missile launcher (p295)
- Got: the vehicle weapon has them all (+1d4, a critical for 0 dice, a 75mm cannon fired in a half action). The M60, placed on the firmpoint by the sheet's own loadout, has none: 4d4+2 with no 1d4, a critical still 1 die.
- Evidence: .smoke/live/c/p11-classesB/60-pat-gun.js, 61-gc-fmp.js
- Suspect: the rules' `when: {weapon: {category: "vehicle"}}`; `isVehicleWeapon` and `onFirmpoint` already know an installed weapon
- Fixed on claude/nifty-hopper-asl2ut (c67028a): the three options read `vehicleMounted`, which weaponDescriptor sets for a vehicle weapon or one installed on a vehicle; needs npm run pack (the Wheelman premade waits for npm run premades); smoke: b07-bonuses, not yet run.

### F-218 · S3 · bug · Soup Her Up — The car's own unlinked token counts as another vehicle
- Core and client: v14, player and GC
- Steps: 1. A Wheelman 20 drives a car, familiar with it; its token on the scene is unlinked, as a vehicle's is by default. 2. Soup her up with 18 improvements. 3. Press it again to add 2 to Top MPH.
- Expected: 20 in all, the class level, is allowed (p54)
- Got: the dialog says "18 of them on others" and Make the improvements is refused: "That's more improvements than your class level (20), with the 18 on your other familiar vehicles." With the token deleted the same entry goes through. So once made, the improvements can't be changed.
- Evidence: .smoke/live/c/p11-classesB/54-pat-soup2.js, 55-soup3.js
- Suspect: module/actions/vehicle-feats.js `improvementsElsewhere` compares actor objects (`other !== vehicle`); the token's actor is another object that carries the same flag
- Fixed on claude/nifty-hopper-asl2ut (d8a174b): improvementsElsewhere counts a vehicle and its unlinked token as one vehicle; smoke: m76-drivers, not yet run.

### F-219 · S4 · text · Soup Her Up — The card charges 30 minutes for every improvement each time, not for those changed
- Core and client: v14, player and GC
- Steps: 1. Make 18 improvements (540 minutes). 2. Add 2 more.
- Expected: 30 minutes for each one made or changed (p54): 60
- Got: "It takes 600 minutes."
- Evidence: .smoke/live/c/p11-classesB/55-soup3.js
- Suspect: `soupUp` posts `soupTotal(counts) * 30`
- Fixed on claude/nifty-hopper-asl2ut (d8a174b): the card charges 30 minutes for each improvement made or changed (soupMinutes); smoke: m44-vehicles, not yet run.

### F-220 · S2 · rules · Eye of the Storm — The dodge bonus stays while flat-footed or held
- Core and client: v14, GC
- Steps: 1. Triggerman 10 (Defense 24 with Dex +4, Uncanny Dodge). 2. Make him flat-footed, then held. 3. A Bodyguard attacks him from 5 ft. and from 20 ft.
- Expected: a vulnerable character loses every dodge bonus to Defense, p344; Uncanny Dodge keeps only the Dexterity bonus, p86. So 24 at either distance while flat-footed, 20 while held
- Got: flat-footed 30 adjacent and 27 at 20 ft.; held 26 adjacent. Seen in the attack dialog and, at 20 ft., on a card ("Hit (Defense 27)").
- Evidence: .smoke/live/c/p11-classesC/50-storm.js, 56-venge4.js
- Suspect: the rules in packs/src/classes/triggerman.json are plain `roll: "defense"` modifiers with nothing marking them as dodge (Dueling and Equilibrium Supremacy use `target: "dodge"`). By the code, attacks that ignore or halve dodge bonuses (laser p340, flechette p322) would miss them too; not played
- Also seen (classesH): Foibles' +1 stays while flat-footed and while held too.
- Fixed on claude/nifty-hopper-asl2ut (a19ed46): Eye of the Storm's and Foibles' rules are `type: "dodge"` Defense modifiers, joining the dodge bonus that vulnerability, laser and flechette reach (dodgeApart); the premades' Soldier copies too; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-221 · S3 · rules · Trigger-Happy — The final attack can be taken on someone else's Initiative Count
- Core and client: v14, player
- Steps: 1. In a fight, on the Bodyguard's turn, press Trigger-happy shot on the Triggerman's Field tab.
- Expected: only during his own Initiative Count, p85
- Got: the shot is rolled and the die spent (5 to 4). The action's own words say "on your Initiative Count". Once a round and a readied handgun are enforced. Played once.
- Evidence: .smoke/live/c/p11-classesC/34-trig2.js (notMine)
- Suspect: the rule has no `ownCount: true`, which Two-Weapon Basics' action has. F-140 is the same gap in Combat Expertise
- Also seen (classesC2): played a second time, the same: rolled on another agent's Initiative Count and the die spent (c/p11-classesC2/34-trig.js).
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): Trigger-Happy's action has `ownCount`, refused before its die is spent; needs npm run pack; smoke: b06-timing, not yet run.

### F-222 · S3 · rules · No Hard Feelings — Domination's aftermath and the GC's Shift disposition aren't softened
- Core and client: v14, GC
- Steps: 1. Politico 4 wins a quick Domination against a Neutral NPC, the result is applied, the scene is ended. 2. Politico 10: on an Influence card press Shift disposition, −2.
- Expected: each worsening toward him is 1 grade less, and from Level 8 none is permanent, p79. Domination's drop of 1 below the start would be none; the GC's −2 would be −1, until the mission ends, or the dialog would mention it
- Got: 1. Aloof, the same as at Level 3 without the ability. 2. Unfriendly, kept for good, with no word of the ability. A failed Domination, a Coercion and its critical success are softened rightly, and the last is undone at the next mission. Each played once.
- Evidence: .smoke/live/c/p11-classesC/12-dom.js (domWinL3, domWinL4), 13-dispo8.js (shift), 20-undone.js
- Suspect: module/rules/disposition.js `softenedShift` leaves a shift's `after` alone; module/actions/campaign-play.js `onShiftDisposition` never calls `softenedShifts`. By the code, module/actions/conflict/changes.js (a seduction's Disappoint, p389) doesn't either; not played
- Also seen (classesC2): played again at Politico 3, 4 and 10, each Aloof for good, so the Level 8 half fails for Domination too; Shift disposition -2 stays Unfriendly (c/p11-classesC2/44-dispo.js).
- Also seen (classesI): the Con Artist's No Hard Feelings too, and played for a seduction's Disappoint: Neutral to Aloof at Level 10, where nothing should change (c/p11-classesI/76-sed4.js, 77-sed4b.js).
- Fixed on claude/nifty-hopper-asl2ut (faef196): softenedShift softens Domination's after too, from Level 8 for the mission only (missionAfter); the GC's Shift disposition and a seduction's Disappoint are softened; smoke: b12-people, not yet run.

### F-223 · S3 · ux · Gun-Fu — The free final attack is only a line on the card
- Core and client: v14, player and GC
- Steps: 1. Triggerman with one pistol in hand and one hand free disarms an adjacent opponent's pistol; the GC presses Resolve.
- Expected: a button for the free final attack with the taken weapon, p85, as the opponent gets for a Disarm's own follow-ups
- Got: the card says he may fire it back, with no button. The player must open the Beretta's attack, pick Final attack, then "A feat or ability"; what the dialog offers first is "After Cover Fire (1 action die)". With a pistol in each hand the weapon simply falls and the card doesn't mention Gun-Fu or the full hands.
- Evidence: .smoke/live/c/p11-classesC/41-disarm.js, 43-gcroll.js, 44-resolve.js, 45-gunfu-atk.js; two pistols: 46-rearm.js
- Suspect: module/actions/disarm.js `resolveDisarm` (by the code, a critical Disarm, which takes the weapon by itself, loses the Gun-Fu line too; not played)
- Fixed on claude/nifty-hopper-asl2ut (27737e0): Gun-Fu readies the taken firearm, a critical Disarm's too, and the card offers the winner's owners a final attack button that fires it (followUps `gunFuFinal`); with no hand free the card says it falls; smoke: b02-use, not yet run.

### F-224 · S3 · rules · Gun-Fu — A firearm somebody else dropped can't be picked up
- Core and client: v14, player
- Steps: 1. Disarm a Bodyguard with both hands full: his Beretta is "dropped". 2. Look for a way to pick it up on the Triggerman's Field tab and turn panel.
- Expected: any firearm within 5 ft. may be picked up and readied as a free action, p85
- Got: no button: the weapon stays an item of the Bodyguard. Only the agent's own dropped weapons can be picked up (free for the Glock, a half action for the knife, rightly), and their hint says the weapon "must lie in the character's square".
- Evidence: .smoke/live/c/p11-classesC/48-pickup.js, 49-pickup2.js
- Suspect: module/actions/readiness.js `drawWeapon` reads only the actor's own items
- Fixed on claude/nifty-hopper-asl2ut (d92fee4): Gun-Fu has a "Pick up a firearm" action for a firearm someone else dropped within 5 ft.: the GC's client moves it to the Triggerman, readied, free; smoke: m67-weapons-in-hand, not yet run.

### F-225 · S4 · ux · Executive Decision — At Caliber V its upgrades are shown nowhere
- Core and client: v14, player
- Steps: 1. Mission at Caliber V, Politico 10. 2. Gear tab.
- Expected: upgrades equal to his starting action dice (6) for his Resource picks, p79, or a word on why there are none
- Got: no upgrades line at all. No Resource in the packs takes an upgrade, so nothing is lost but the explanation. At Caliber III one Resource pick a Caliber higher works, and a second is warned.
- Evidence: .smoke/live/c/p11-classesC/21-calv.js, 10-exec-gear.js
- Suspect: module/rules/gear.js `raisedPickUpgrades` drops a category outside S, V and W
- Also seen (classesE): Cutting Edge says nothing of gadget upgrades at Caliber V either (read in the code).
- Fixed on claude/nifty-hopper-asl2ut (286fc63): at Caliber V the Gear tab says what each raised pick gives instead, nothing for Executive Decision's Resources (raisedPickNotes); smoke: layout, not yet run.

### F-226 · S4 · text · Gun-Fu — The Disarm and pick-up words contradict themselves
- Core and client: v14
- Steps: 1. Win a Disarm with Gun-Fu. 2. Pick up the agent's own dropped Glock in a fight without having moved.
- Got: 1. The card says the Beretta falls and where to send it, then that the agent takes it. 2. "Tri picks up the Glock 17, 9mm P (free, beside a move)" when it is free by Gun-Fu, and the button's hint says "(half action)".
- Evidence: .smoke/live/c/p11-classesC/44-resolve.js, 49-pickup2.js
- Fixed on claude/nifty-hopper-asl2ut (50648fa): a weapon taken by Gun-Fu doesn't land anywhere; a pick-up free by a feat says "free action" (70e48c7) and the hint names the move's freebie; smoke: b02-use, b14-words, not yet run.

### F-227 · S3 · bug · Cover identity — Given a name of its own it stops being a cover identity
- Core and client: v14, player and GC
- Steps: 1. An Illuminatus's Cover identity item, Edit mode, Name "Dr. Anna Weiss". 2. Perfect cover, then Usual suspects on the Field tab. 3. Set its Works as to Cover identity, keep the name, and start an Infiltration with him as the Predator.
- Expected: the player makes up the identity's details, p288, so a name is the first thing written on it; it stays a cover identity
- Got: 2. "You have no cover identity to strengthen." for both; the sheet's immunity and Use this cover buttons go too. 3. The actions work again, but the conflict finds no cover identity at all (covers none, every Strategy that needs one blocked).
- Evidence: 07-ill-rename2.js, 16-infil.js (named), 11-hunt.js (the Prey's, the same)
- Suspect: module/rules/covert-gear.js `covertKind` reads the name, and the packs' items have no `gearKind`; module/actions/conflict/changes.js `coverItemsOf` tests the item's name and never `pickKind`
- Fixed on claude/nifty-hopper-asl2ut (cdad702): a renamed gear pick keeps the kind its old name gave (GearModel _preUpdate, keptKind), and conflicts find cover identities by kind; smoke: b12-people, not yet run.

### F-228 · S3 · rules · Perfect Cover — A second die replaces the first, and can lower the identity
- Core and client: v14, player
- Steps: 1. Illuminatus 10, a Power Rating 4 identity. Press Perfect cover, the die rolls 7: 10. 2. Press it again in the same scene, the die rolls 3.
- Expected: each die's result is added, p76: still 10. Nothing limits it to one die a scene
- Got: "Power Rating rises by 3 … (now 7, 10 at most)": the second die, paid for, takes it from 10 to 7. At 10 already it isn't refused either.
- Evidence: 05-ill-rename.js (act), 06-ill-perfect.js (p1 to p3); again in a fresh sandbox, 9 to 6, 70-repro.js
- Suspect: module/actions/gear-feats.js `runBoost` sets the flag's entry for the rule's key instead of adding to a live one
- Fixed on claude/nifty-hopper-asl2ut (cdad702): a second Perfect Cover die adds to the scene's first (stackedBoost); an identity already at 10 is refused before a die is spent; smoke: b12-people, not yet run.

### F-229 · S3 · rules · Perfect Cover — A Dramatic Conflict reads the printed Power Rating
- Core and client: v14, GC
- Steps: 1. Perfect cover raises a Power Rating 4 identity to 7. 2. Start an Infiltration with him as the Predator.
- Expected: Murder Scheme and Rush Job (5+) and Rotten Apples (6+) are open, p378, as the identity is 7 until the scene ends, p76
- Got: covers 4; the three are blocked, "Needs Cover identity Power Rating 5+" and "6+"
- Evidence: 16-infil.js (boosted), 70-repro.js (inf)
- Suspect: module/actions/conflict/changes.js `coverItemsOf` parses `system.powerRating`, not `powerValue`
- Fixed on claude/nifty-hopper-asl2ut (cdad702): coverItemsOf reads the worked Power Rating (powerValue); a Shred or Fade moves the printed rating by as much; smoke: b12-people, not yet run.

### F-230 · S3 · rules · Plausible Deniability — Looking into his own cover identity errs no more than usual
- Core and client: v14, GC
- Steps: 1. On the Illuminatus 10's cover identity press Look into it, the Politico looking. 2. On the card press Roll the Challenge, a natural 2.
- Expected: any attempt to research him errs on 4 more, p76: error 1 to 5, as an Investigation check with him targeted does
- Got: error range 1. Only a roller who happens to have his token targeted gets the 4 more (1-3 becomes 1-7 for an untrained one), and nothing says to target him.
- Evidence: 19-ill-unmask.js, 70-repro.js (task, taskAimed); the aimed checks: 17-ill-deny.js, 18-ill-know.js
- Suspect: module/actions/covert-gear.js `lookInto` posts the task without its target
- Fixed on claude/nifty-hopper-asl2ut (cdad702): Look into it aims each Challenge at the identity's owner (the task's subject, rollSkillCheck aimedAt), so Plausible Deniability counts untargeted; smoke: b12-people, not yet run.

### F-231 · S4 · ux · Perfect Cover, Permanent Record — The item shows its printed Power Rating while it is raised
- Core and client: v14, player
- Steps: 1. Perfect cover on a Power Rating 4 identity: 10. Look at the Gear tab and the item's sheet. 2. An Illuminatus 7's Dossier of Power Rating 3.
- Expected: 10 until the scene ends; 4 for the dossier, whose Power Rating goes up by 1, p76
- Got: 1. "PR 4" and "Power Rating 4", beside "a Research Task of 10 Challenges at DC 60". 2. "Power Rating 3"; only Look into it and the conflict box add the 1.
- Evidence: 06-ill-perfect.js, 09-ill-share3.js (dossier), shots/cover-sheet.png
- Also seen (classesG): the Custom 'Ware laptop's sheet heads "Power Rating 5" while it counts as 10.
- Fixed on claude/nifty-hopper-asl2ut (cdad702): the Gear tab's PR and the read sheet's "Power Rating, as yours now" show the boosted rating, and a dossier's Permanent Record +1 (heldPower); smoke: b12-people, not yet run.

### F-232 · S4 · rules · Usual Suspects — The team's identities leave out what Perfect Cover adds
- Core and client: v14, player
- Steps: 1. Perfect cover raises a Power Rating 4 identity to 10. 2. Usual suspects.
- Expected: one less than his own, p76: 9 while his is 10
- Got: 3 each, with nothing to say why. The code's own comment means it so, but the page gives no such exception.
- Evidence: 08-ill-share.js
- Suspect: module/actions/gear-feats.js `linkedPower` reads `basePower`
- Fixed on claude/nifty-hopper-asl2ut (cdad702): Usual Suspects' copies are 1 below the identity's current rating, Perfect Cover included; smoke: b12-people, not yet run.

### F-233 · S3 · rules · Circumstantial Evidence — The immunity is offered by a blown identity, and by one not in use
- Core and client: v14, player and GC
- Steps: 1. Illuminatus 10, a cover identity he isn't using: press Use the Immunity. 2. Mark it blown and open its sheet.
- Expected: the immunity comes with using the identity, p77, and a blown one can't be used for any purpose, p288
- Got: 1. Covered, treason at Power Rating 10, beside the line "Ill isn't using this cover identity now." 2. "Blown: it can't be used for anything." with Use the Immunity still under it, and "Ill is using this cover identity now."
- Evidence: 09-ill-share3.js, 10-gc-look.js (blownSheet), 70-repro.js (blown: the button pressed, "Covered in advance")
- Suspect: module/actions/resources.js `resourceKindOf` checks neither the blown flag nor the identity in use
- Fixed on claude/nifty-hopper-asl2ut (cdad702): Circumstantial Evidence's immunity only for the identity in use and not blown; a blown one shows no in-use line; smoke: b12-people, not yet run.

### F-234 · S3 · ux · Turn panel — It opens over the question a fight's start asks the player who goes first
- Core and client: v14, player, 1280 × 900
- Steps: 1. Every window closed on the player's page. 2. The GC starts a fight in which the player's Grunt goes first. The same with an Illuminatus who goes first.
- Expected: "Pass a die (Hot-Blooded)", which the book allows only as the fight starts, p73, and "Terminally Harmless", asked before anyone acts, p76, can be seen and answered
- Got: the Turn panel opens a moment later, in front and wider and taller on every side (200-1080 by 236-664, the dialog 258-1022 by 370-530), so nothing of the question shows. It times out, as a no, after 2 minutes. Nothing in the panel or a notice says one is waiting.
- Evidence: 72-fight-again.js then 71-behind.js, shots/behind-full.png, hot-pass.png, harmless.png
- Suspect: the panel's own opening on the first turn (M186) doesn't stay behind an open dialog
- Fixed on claude/nifty-hopper-asl2ut (d5957bf): the panel opening on its own at a turn (and the GC's follower) brings the open dialogs back in front; smoke: b05-moves, not yet run.

### F-235 · S3 · text · Interpreter, Trust Me… — The team check's card names the wrong roller
- Core and client: v14, GC and player
- Steps: 1. Group Check, a team Survival check, "everyone must succeed", with a Guide 10 (+14), a Stuntman and a Tactician (+2 each). 2. The same with Acrobatics for the Stuntman.
- Expected: the Guide's bonus may stand in for the lowest (p75, p83, p91–93), so the card says the Guide rolls
- Got: "Everyone must succeed: Stu, Tac rolls for the team", while the only button is "Roll for Gui". Once Gui rolls, the line changes to "Gui rolls for the team". The same with Streetwise, Athletics and Drive.
- Evidence: .smoke/live/c/p11-classesD/25-team.js, 27-team2.js, 28-team-roll2.js
- Suspect: module/chat/group-card.js `postGroupCard` draws the first card from participants without `standIn` (only `participantsOf` sets it)
- Also seen (classesE): with the Virtuoso's Brain Trust too.
- Fixed on claude/nifty-hopper-asl2ut (590a824): the team card works out who may stand in when it posts, so the first card names the Guide as the roller; smoke: b14-words, not yet run.

### F-236 · S2 · rules · No Fear, Iron Will — A raised stress or subdual threshold doesn't change when a save is due
- Core and client: v14, GC
- Steps: 1. Stuntman 10, Wisdom 14: the sheet's stress threshold is 24. 2. Deal 14 stress, then 4 more. 3. From nothing, deal 24, and 25. 4. Bare with Iron Will, Wisdom and Constitution 10 (both thresholds 13): deal 12 stress and 12 subdual.
- Expected: No Fear counts Wisdom as 24 for the thresholds (p83), and a save comes only when the total exceeds a multiple of it (p341): none at 18 or 24, the first at 25. Iron Will: none at 12
- Got: a Will save at 18 and at 24 against DC 12, as for Wisdom 14. Bare saves against both at 12 and fails both. The sheet stays at stress level 0 and shows the raised threshold. Two thresholds exceeded would also give too high a DC.
- Evidence: .smoke/live/c/p11-classesD/33-stu-hits.js, 34-stress.js, 35-ironwill.js
- Suspect: module/actions/damage.js `hitTarget` passes the bare Wisdom and Constitution scores, and module/rules/hits.js (`stressSaves`, and the subdual save) reads those, not `system.stressThreshold` and `subdualThreshold`. By the code, the Advocate's, Pointman's and Schemer's abilities and the Spiritualist and Stranger Specialties, with the same rule, are the same; not played
- Also seen (classesE): the Brawler's Shrug It Off too, played: the sheet's subdual threshold is 25, but 18 subdual asks for a save at DC 12.
- Also seen (classesF): the Advocate's Absolute Certainty too, played: its stress threshold shows 34, and the save came at 15 stress.
- Also seen (specialties): played for the Specialties: Spiritualist and Stranger save at 15 stress with a threshold of 16, Hunter at 17 subdual with 18, all against DC 12 (c/p11-specialties/60-thr-gc.js, 61-thr2-gc.js).
- Fixed on claude/nifty-hopper-asl2ut (c6250c0): a hit's stress and subdual saves read the sheet's stressThreshold and subdualThreshold (hits.js thresholdOf); smoke: b08-conditions, not yet run.

### F-237 · S3 · rules · …I Know What I'm Doing — The bonus d10 is given at any DC
- Core and client: v14, player
- Steps: 1. Stuntman 10, career level 20. 2. Acrobatics, Balance, type DC 15, tick the ability's box, roll.
- Expected: only when the DC is more than 20 over the career level, so 41 or more, p83. With the DC in the dialog the system can tell, and Insane Stunt beside it does refuse a DC too high for it
- Got: the d10 is rolled in (26 to 33) and the scene's use is spent
- Evidence: .smoke/live/c/p11-classesD/43-iknow.js (dc15), 57-iknow2.js (DC 40)
- Suspect: the rule in packs/src/classes/stuntman.json has only `ask: true`; nothing compares the DC
- Fixed on claude/nifty-hopper-asl2ut (e6add67): new effect `freeBoostOver` ("@careerLevel + 20" on the Stuntman's rule): a check with the d10 ticked and its DC unknown or no higher is refused before the use is spent (sure-success.js freeBoostReaches); needs npm run pack; smoke: b09-dice, not yet run.

### F-238 · S3 · rules · Insane Stunt — "That's Impossible!" is open in any vehicle, not only a personal one
- Core and client: v14, GC
- Steps: 1. Start a chase with the Stuntman 10 as Prey, driving a mid-size sedan (standard ground). 2. Look at his Strategies, pick "That's Impossible!", win the round.
- Expected: blocked: the ability lets him choose it only on foot or driving a personal vehicle, p83. On foot and on a motorcycle it is rightly open
- Got: open in the sedan, played, and the use spent. Blocked at Level 4, as it should be
- Evidence: .smoke/live/c/p11-classesD/53-chase.js, 56-chase4.js
- Suspect: module/rules/conflict-strategies.js gives the ability's term `onlyAs` for The Getaway but no condition on the vehicle for Insane Stunt
- Fixed on claude/nifty-hopper-asl2ut (75768b2): the Strategy's ability term opens it to Insane Stunt only in the chase modes foot and personal (`onlyIn`, read from the side's mode), and the card names where; smoke: m108-sure, not yet run.

### F-239 · S4 · rules · Fall Guy — Collision and dealt falling damage is cut off the total, not off each die
- Core and client: v14, GC
- Steps: 1. Stuntman 10. 2. Game Control, Deal damage, 5d6 collision rolled 1, 6, 2, 5, 3. 3. The same as falling. 4. A fall through the Fall tool, dice 1, 6, 2.
- Expected: 2 less on each die, never under 1 a die, p83: 1+4+1+3+1 = 10
- Got: 7 (17 less 10) before his DR, both types. The Fall tool does it by the die: 1+4+1 = 6, where the total's way would give 3. A crash takes the total's way too.
- Evidence: .smoke/live/c/p11-classesD/59-coll.js, 31-stu-fall.js, 61-crash2.js
- Suspect: module/rules/falling.js `cutTotal`, meant for a hit whose dice aren't known; Deal damage's card does know them
- Fixed on claude/nifty-hopper-asl2ut (474e411): the GC's Deal damage keeps each hit's dice on the card, and a cut a die comes off each of them (cutRolled); a crash's or a collision's half of the vehicle's damage still comes off the total (see PLAN-live-test-batches.md at 5ff23352); smoke: b07-bonuses, not yet run.

### F-240 · S4 · text · Crash save card — It says the full damage was taken after Fall Guy cut it
- Core and client: v14, GC
- Steps: 1. Crash a sedan with the Stuntman and the Tactician aboard, both fail the Reflex save, press Apply.
- Expected: the card names what he took, 11
- Got: "Stu is hurt … 11 damage", then "Stu takes 19 from the crash."
- Evidence: .smoke/live/c/p11-classesD/61-crash2.js
- Fixed on claude/nifty-hopper-asl2ut (25b83ba): the crash line names what's left after the character's own cuts (Fall Guy); smoke: b14-words, not yet run.

### F-241 · S3 · rules · Tempo, Surge of Speed — The extra half action is lost when nothing was spent yet, and a teammate may not take theirs on the Tactician's count
- Core and client: v14, player
- Steps: 1. A fight, the budget dial at Enforce, the Tactician's turn. 2. Press Surge of Speed before acting, then Brace, Aim, Anticipate. 3. The next round press it after Brace and Aim. 4. Give the teammate's half action (Level 5 on) to the Stuntman, who acts later; also to him with both half actions spent, then press Anticipate and Brace on his turn panel.
- Expected: a third half action whenever it is pressed, p177; the teammate's extra one taken on the Tactician's Initiative Count, right after his, p83
- Got: 2. Anticipate is refused, no actions left, and the use is gone. After Brace and Aim it works. 4. A teammate who hasn't acted gains nothing, though the card says he did. One who has acted gets it back, but on the Tactician's count every action is refused: "That's for Stu's own turn", with the dial off too.
- Evidence: .smoke/live/c/p11-classesD/84-lost.js, 80-halves2.js, 74-tac-team.js, 86-gift.js, 87-final.js (offturn)
- Suspect: module/actions/feat-rules.js (`extraHalf`) and module/actions/strikes.js `onSurgeQuery` lower `system.spent` by 1, never under 0; nothing raises the round's budget or lets the teammate past `ownTurn`
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): extra half actions raise the round's budget (`extraHalves`) rather than lowering what's spent; Tempo's gift lets the teammate take a non-attack action on the Tactician's count, and lapses with it; smoke: b06-timing, m74-strikes, not yet run.

### F-242 · S3 · rules · Wily, budget dial — With the dial at Enforce, Regroup and Joint Action are refused before Wily can make them free
- Core and client: v14, player
- Steps: 1. The budget dial at Enforce. 2. The Tactician takes Anticipate (or Brace and Aim), then Regroup, or plans a Joint Action.
- Expected: Wily asks to pay 1 action die and the action is free, p83
- Got: "Tac has no actions left for that this round." Pressed before anything else is spent, Wily is asked and works, and with the dial Off too.
- Evidence: .smoke/live/c/p11-classesD/78-after.js, 79-halves.js, 81-joint.js
- Suspect: module/actions/combat-actions.js `actionRefusal` reads the action's own time; the `actionTime` rules are only read later, in `actionTimeFor`. By the code, every feat that makes an action cheaper is refused the same way; not played
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): the budget's gate counts the `actionTime` rules that may apply (`cheaperTimes`), so Wily's free Regroup or Joint Action, and any feat making an action cheaper, isn't refused first; smoke: b06-timing, not yet run.

### F-243 · S3 · bug · Turn panel — It stays open after the fight ends, and still takes presses in the next fight
- Core and client: v14, player
- Steps: 1. A fight on the player's agent's turn: his turn panel opens. 2. The GC ends the combat, answers Yes. 3. The GC starts another: a second panel opens over the first. 4. Press Anticipate, Aim or Regroup on the old one.
- Expected: the panel closes with its fight, or at least refuses
- Got: one dead panel is left for every fight (14 after 14 fights). Pressing on it rolls the check or posts the note, but the new fight counts nothing: no half action spent, no Initiative change. So Seize the Moment, meant for a round's start, was still allowed after it. From the live panel all three are right.
- Evidence: .smoke/live/c/p11-classesD/104-panels.js, 106-enddel.js, 100-acted4.js, 103-antic.js
- Suspect: module/apps/FluidInitiativeApp.js closes panels on `deleteCombatant` only, and nothing listens for `deleteCombat`
- Fixed on claude/nifty-hopper-asl2ut (d5957bf): deleteCombat already closes the panels (2238961, F-040); a panel whose fight is gone now refuses every press and closes, and runAction refuses a gone combatant; smoke: b05-moves, m153-turn, not yet run.

### F-244 · S3 · bug · Field of Expertise — The sheet leaves its bonus out, and so does the dialog when the key skill has focuses
- Core and client: v14, player
- Steps: 1. Virtuoso 10, key skill Science (Engineering), related focus Profession (Architect). 2. Read both skills on the Field tab. 3. Open each check with that focus, then roll. 4. The same with Computers as the key skill.
- Expected: +5 insight and a threat range of 16–20 in all three places (p87; Meticulous takes 2 off the error range)
- Got: the Field tab says Science +15 and Profession +10, as for a focus outside the field, with threat 20 and error 1. The dialog reads "1d20 + 15 … 0% against DC 40"; the card rolls +20, threat 16–20, no error. With Computers (no focuses) the dialog does show +20; the sheet still doesn't. So at every class level from 1.
- Evidence: .smoke/live/c/p11-classesE/05-vir-checks.js, 06-vir-sci.js, 07-vir-levels.js, 13-false.js (`sk`, `row`)
- Suspect: module/actions/check.js `wireCheckDialog` works out its rules (`quickRules`) without the chosen focus, so `when: {field}` stays undecided. F-206 and F-193 are the sheet half for other abilities.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the dialog's rules read the focus picked (chosenRules), and the sheet reads each skill with the focus the dialog starts on (focusedCheck), with the ranges as the roll has them; smoke: b03-totals, not yet run.

### F-245 · S4 · ux · Field of Expertise, Re-roll — Two re-rolls with the same name
- Core and client: v14, player
- Steps: 1. Virtuoso 10 fails a key skill check. 2. Press Re-roll.
- Expected: the choice tells Advanced Skill Mastery's one a session from Perfect Skill Mastery's three (p201–202)
- Got: the list reads "Field of Expertise", "Field of Expertise", "Meticulous (1 action die)". The card's modifiers also print four lines, +2, +3, +4 and +5, as if all counted (F-123's kind).
- Evidence: .smoke/live/c/p11-classesE/08-vir-reroll.js
- Fixed on claude/nifty-hopper-asl2ut (7b646a5): Field of Expertise's two re-rolls carry cardName "Advanced/Perfect Skill Mastery (Field of Expertise)", which the offers use; the four insight lines are F-123's (another batch); needs npm run pack; smoke: b09-dice, not yet run.

### F-246 · S3 · rules · Breakthrough, Bamboozle — The key skill's total leaves out the field's own bonus, and Breakthrough misses checks it is for
- Core and client: v14, player
- Steps: 1. Virtuoso 10, key skill Science (Engineering), press Breakthrough. 2. Roll Notice or Search as "Other use". 3. Roll a Knowledge check. 4. Roll Search, Perception. 5. Press Lecture.
- Expected: once a scene the total bonus with the key skill (+20) may replace the one of any Intelligence- or Wisdom-based skill check or Knowledge check; the lecture's DC is the Profession bonus (+15 with the related focus), p87
- Got: the message offers "Science's bonus of 15", and Search, Perception gets 15, not 20. With Computers as the key skill it is 20. "Other use" checks and Knowledge checks never use it: Notice stays at +12 and the readied use isn't spent. The code says the GC adds it to Knowledge by hand, but nothing on screen does. The lecture's DC is 10, not 15.
- Evidence: .smoke/live/c/p11-classesE/15-threat.js, 16-bt.js, 17-bt2.js, 23-bam.js
- Suspect: module/actions/class-extras.js `keySkillBonus` and sweeps.js `professionBonus` ask for the bonus without the focus; `registerCheckSituation(ANY_CHECK, …)` lacks `untyped: true`
- Also seen (classesF): the Advocate's True Believer misses "Other use" checks for the same want of `untyped`.
- Fixed on claude/nifty-hopper-asl2ut (99de0e8): the key skill's bonus is read with its key focus (focusedCheck), Breakthrough reaches untyped checks (`untyped: true`) and Knowledge checks (registerKnowledgePart), spent as each is rolled; the lecture's DC reads Profession with the related focus; True Believer (classesF) not touched; smoke: b03-totals, not yet run.

### F-247 · S3 · bug · Directed check — One on "Other use" helps nobody and says "spycraft.checks.null"
- Core and client: v14, GC and player
- Steps: 1. Group Check, Directed, Computers (or Science) "Other use", Vir the tutor, Bra watching, DC 15. 2. Vir rolls and succeeds. 3. Bra makes the same check.
- Expected: +2 synergy with the watcher's next identical check (p94), or with Brain Trust the tutor's bonus (p87); or no such choice in the list
- Got: "Bra watched a directed spycraft.checks.null check and gains +2 synergy …", then Bra rolls with neither. With Analysis, Appraise it works: "Brain Trust: Vir's +16 in place of yours", once (that note still says "+2 synergy").
- Evidence: .smoke/live/c/p11-classesE/18a-brain-comp.js, 19a.js, 18b-brain-sci.js, 19b.js, 18c.js, 19c.js
- Fixed on claude/nifty-hopper-asl2ut (e6add67): a directed check's synergy and error penalty are kept as "skill.untyped" for an Other use, the situation counts for untyped checks, and the notes name it "Computers / Other use"; Brain Trust's note says the tutor's bonus may stand in; smoke: b09-dice, not yet run.

### F-248 · S4 · rules · Brain Trust — A key skill with focuses never stands in for a team check
- Core and client: v14, GC
- Steps: 1. Group Check, Team, "everyone must succeed", Science, with Vir (key skill Science (Engineering)) and Bra.
- Expected: the Virtuoso's bonus may be used when the check is in his field (p87), so the GC can say that it is
- Got: only "Roll for Bra" (+2). With Computers as the key skill Vir rolls. A team check asks no focus, and the code leaves it to the GC, who has no way to say so.
- Evidence: .smoke/live/c/p11-classesE/18b-brain-sci.js, 18a-brain-comp.js
- Suspect: module/chat/group-card.js `standsIn`
- Fixed on claude/nifty-hopper-asl2ut (e6add67): on a team check not yet rolled, the GC has "In {name}'s field" for a Brain Trust Virtuoso whose field the check may be (a focus key skill or Profession), and that member then stands in; smoke: b09-dice, not yet run.

### F-249 · S4 · ux · Versatility — It offers and takes skills that are class skills already
- Core and client: v14, player
- Steps: 1. Virtuoso's class window, Versatility. 2. Pick Science and Analysis.
- Expected: it is for cross-class skills (p87), so a class skill isn't offered, or is warned about
- Got: every skill is in the list, and the two picks are taken with no warning, for nothing
- Evidence: .smoke/live/c/p11-classesE/02-pat-picks.js, 23-bam.js (`vwarn`)
- Also seen (classesG): the Pointman's Versatility too.
- Fixed on claude/nifty-hopper-asl2ut (41d3145): Versatility's options and grants are the skills cross-class for its class (Virtuoso, Pointman; the cross-class copies follow); smoke: b10-picks, not yet run.
- Rules as written (2026-12-16, 33e7439): a skill the origin made a class skill isn't offered to Versatility on an agent (p30, p87); smoke: b10-picks, not yet run.

### F-250 · S3 · bug · Attack card, Cheap Shot — Activating the threat after the damage roll wastes the die, and Cheap Shot's benefits stay
- Core and client: v14, player
- Steps: 1. Brawler 7 hits with a natural 20, unarmed. 2. Roll damage. 3. Press Activate threat on the attack card, spend 1 die. 4. Apply the damage.
- Expected: no activation once the damage is rolled, or a critical hit with ordinary damage: Cheap Shot's maximum and the flat-footed condition are for a threat that isn't activated (p68)
- Got: the attack card says "Critical success · dice spent: 1", but the damage card keeps 0 critical dice, so the hit lands as an ordinary one. It keeps the maximum 4 + 3, and the target is flat-footed. Twice.
- Evidence: .smoke/live/c/p11-classesE/38-cheap2.js
- Suspect: module/actions/attack/damage-roll.js settles the critical dice as the damage is rolled; the button stays. Any attack is open to it, not only a Brawler's.
- Fixed on claude/nifty-hopper-asl2ut (7d21039): the card offers no threat activation once the attack's damage is rolled (allowedActions); smoke: b07-bonuses, not yet run.

### F-251 · S2 · rules · Takedown quality — A subdual hit on an agent never asks for the takedown save
- Core and client: v14, GC
- Steps: 1. Carrier hits Bra with a massive club (takedown, subdual), 12 damage. 2. Apply. 3. The same with "Switch lethal and subdual". 4. Bra hits the Bodyguard with a subdual takedown attack.
- Expected: each time a character suffers damage from a takedown weapon, a Fortitude save against the damage or sprawled (p304), lethal or not
- Got: no save for the subdual hit (twice); with the same hit lethal, a Fortitude save against DC 12. The Bodyguard does save against a subdual one. So a massive club, or a Brawler's Backhand with Smack Down, never knocks an agent down.
- Evidence: .smoke/live/c/p11-classesE/59a.js with 61-after.js, 103-tkd.js, 104-tkd.js, 64-sub-tkd.js
- Suspect: module/rules/hits.js: for a special character the subdual branch ends with `continue` before `qualitySaves`
- Fixed on claude/nifty-hopper-asl2ut (c6250c0): a special character's subdual damage asks for the takedown and bleed saves; smoke: b08-conditions, not yet run.

### F-252 · S4 · rules · Strut — It can be taken rounds later, not only with the next half action
- Core and client: v14, player
- Steps: 1. Brawler with Strut scores an unarmed threat. 2. Attack again. 3. Press Strut on the first card, or in the next round.
- Expected: the half action right after the threat or critical hit (p68)
- Got: the bonus die is given in both cases
- Evidence: .smoke/live/c/p11-classesE/52-strut2.js, 54-late.js
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): Strut's reaction is `next`: offered and taken only while the attacker has taken no action since the card (its charge's `after`), in the card's round; needs npm run pack; smoke: b06-timing, not yet run.

### F-253 · S3 · rules · Juggernaut — Half the damage is always converted, without asking
- Core and client: v14, GC
- Steps: 1. Brawler 10 with DR 1 takes 12 lethal damage. 2. Apply.
- Expected: the player may choose to convert, and how much, up to half (p68)
- Got: "5 of it becomes subdual damage instead" at once. Nobody is asked, though near a subdual threshold it can knock the Brawler out.
- Evidence: .smoke/live/c/p11-classesE/59b.js, 61b.js; 104-tkd.js (Level 9: none)
- Suspect: module/rules/hits.js `lethalToSubdual`
- Fixed on claude/nifty-hopper-asl2ut (3fec6cd): the hit asks the Brawler's player how much to turn, 0 to half, starting at half (askAnswerer, 60 s, none turned with no answer); smoke: b07-bonuses, not yet run.

### F-254 · S4 · ux · Nimble, Jump card — The die is spent when the Acrobatics check is closed, and two wrong words on its cards
- Core and client: v14, player
- Steps: 1. Raptor, Nimble Acrobatics. 2. Close the check dialog. 3. Again, and roll. 4. Roll a Jump.
- Expected: nothing spent for no check; the card says a free action (p79)
- Got: 1 action die and the round's use are gone with no card. The rolled card says "Takes 1 half actions", though no time is counted. A Jump card with height limits lifted ends its list "backward 7 ft..".
- Evidence: .smoke/live/c/p11-classesE/102-nim.js, 80-nimble2.js, 86-jump.js
- Fixed on claude/nifty-hopper-asl2ut (48c9c9f): Nimble's Acrobatics check closed gives back the die and the round's use (an action part's undoneOnClose), and its card says a free action; the Jump card's last distance takes the line's one full stop. "1 half actions" was F-025's, fixed already; smoke: b04-offers, not yet run.

### F-255 · S2 · rules · Armor Grace — The bonus only cancels the armor's penalty
- Core and client: v14, player
- Steps: 1. Raptor 6, 6 starting action dice, wears a Class II duty vest (partial, Defense −1). 2. Compare with no armor. 3. The same at Level 10.
- Expected: the armor's Defense modifier rises by the starting action dice (p80): −1 + 6 = +5, so 34 at Level 6 and 37 at Level 10
- Got: 29 and 32, the same as unarmored. At Level 5 it is 1 less, as it should be.
- Evidence: .smoke/live/c/p11-classesE/90-arm.js
- Suspect: module/rules/agent.js `towardZero` stops the modifier at 0, on purpose. The book names no such limit here, so it goes, for this ability (the rules as written, Alex 2026-12-13).
- Fixed on claude/nifty-hopper-asl2ut (5834f31): Armor Grace raises the armor's modifier through a new derived target `armorDefenseRaise`, not capped at 0; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-256 · S3 · rules · Cyclone — The secret weapon's Signature and Trademark Gear damage is left out
- Core and client: v14, player and GC
- Steps: 1. Raptor 10, Str +2, a survival knife (1d6+1) named by Signature and Trademark Gear. 2. Attack with it, then Cyclone.
- Expected: the standard damage with the weapon (p80), the feats' morale bonus of +2 in it: at its maximum 6 + 1 + 2 + 2 = 11
- Got: 9, half of it 4, then 2. The ordinary attack rolls 1d6 + 1 + 5 (F-151's +3).
- Evidence: .smoke/live/c/p11-classesE/75-sec.js, 92-cyc.js
- Suspect: module/actions/attack/damage.js `standardDamage` reads no feat damage
- Fixed on claude/nifty-hopper-asl2ut (c36fbd1): standardDamage takes `feats` for the damage the character's rules certainly add with the weapon, and the cyclone asks for it; a grapple's or a swarm's standard damage is as before; smoke: b07-bonuses, not yet run.

### F-257 · S4 · rules · Secret Weapon, Cyclone — Before Level 5 any melee or hurled weapon will do
- Core and client: v14, player and GC
- Steps: 1. Raptor 4 whose Favored Gear names a survival knife draws a short sword. 2. Cyclone. 3. Name a rifle in Favored Gear.
- Expected: the secret weapon chosen at Level 1 (p80): the sword refused, the rifle warned about
- Got: the sword's cyclone goes off, and the rifle passes without a word. Both are only checked against Signature and Trademark Gear, gained at 5 and 9.
- Evidence: .smoke/live/c/p11-classesE/95-cyc-any.js, 73-pick2.js (`w3`)
- Suspect: module/actions/sweeps.js `cycloneWeapons`; module/rules/gear-feats.js `SECRET_WEAPON_FEATS`
- Fixed on claude/nifty-hopper-asl2ut (6571278): Secret Weapon's Favored Gear names the weapon from Level 1, when it's the only one held, for the cyclone's weapons and the sheet's warning (secretWeaponFeats, secretWeaponNames); smoke: b07-bonuses, not yet run.

### F-258 · S3 · rules · True Believer — The better disposition outlasts its minutes, willing special characters are left out, and "Other use" checks miss the +4
- Core and client: v14, player and GC
- Steps: 1. Advocate 20, Charisma 16, By Any Means with Bluff, Resolve and Sneak. 2. Target 12 Bystanders, a Spy (special) and press Rally a cause. 3. GC: Morale check on a Bystander and on the Spy. 4. Roll Bluff as Deception and as "Other use". 5. Move the clock 17 minutes.
- Expected: p33: for 16 minutes the swayed standard characters are 2 grades friendlier; everyone affected, willing special characters too, is immune to Morale checks and has +4 synergy with every check made with those skills
- Got: the Bystanders are still Friendly after 17 minutes, until the scene ends (the +4 does stop on time). The Spy can't be added and makes the Morale check. "Other use" of Bluff and Resolve gets no +4; Deception and Concentration do. The card keeps saying "10 standard characters" after 4 more are swayed.
- Evidence: .smoke/live/c/p11-classesF/07-rally.js, 08-rally2.js, 09-rally3.js, 10-rally4.js
- Suspect: module/actions/gc-asked-abilities.js: `swayTargets` shifts with `lasts: "scene"` and drops `special`; `rallySituation` is registered for ANY_CHECK without `untyped` (Breakthrough's the same, F-246)
- Fixed on claude/nifty-hopper-asl2ut (faef196): the grades go back as the Cha minutes run out (rallyEnds); targeted special characters join as willing; the +4 counts on an Other use; the card counts everyone swayed; smoke: b12-people, not yet run.
- Answered 2026-12-16 (rules as written), f275f21: the grades now last the Charisma minutes past a scene's end (p33); smoke: b12-people, not yet run.

### F-259 · S3 · rules · Crusade — Never offered when the Advocate resists, and not for a skill By Any Means made a class skill
- Core and client: v14, GC
- Steps: 1. Advocate 20, By Any Means with Sneak and Analysis, Crusade unused. 2. A Spy coerces her, and the GC presses "Roll Ada's Resolve/Resist Intimidate". 3. Open a Sneak check.
- Expected: p33: in place of an opposed check with any Advocate class skill, a result 1 over the opponent's. Resolve is one, and p32 makes a By Any Means skill one too
- Got: the Resist is rolled at once (14 against 24) and nobody is asked. Sneak and Analysis have no Crusade box. A Bluff/Deception with the box ticked is refused without a DC, and the target's own roll comes only after hers (F-203); with the opponent's result typed as the DC it works (26 against 25, one use spent)
- Evidence: .smoke/live/c/p11-classesF/15-cert3.js, 16-crusade.js, 17-crusade2.js, 07-rally.js
- Suspect: module/actions/check.js `rollQuickCheck` asks `askDeclare` only for `extra.contest`, not for a social check's opposition (`opposed`); packs/src/classes/advocate.json lists the 12 class skills by name
- Fixed on claude/nifty-hopper-asl2ut (16f2c0a): Crusade reads the Advocate's class skills (new condition `classSkillOf`, from the agent's levels), By Any Means' skills among them; the target's opposing roll on a social check (Roll X's Resolve/Resist) asks Crusade or Master Thief, and a yes sets its result 1 over the roller's (rollQuickCheck's otherResult). The question is asked on the GC's client, who presses the roll; smoke: b04-offers, not yet run.

### F-260 · S3 · rules · Cover-Up — Search checks can't be made harder
- Core and client: v14, player and GC
- Steps: 1. Advocate 20 covers up an event. 2. Open Investigation, Analysis, Networking, Bureaucracy and Search checks.
- Expected: p33: Analysis, Investigation, Search and Request checks about the event are 20 harder
- Got: the event's box is on all but Search, and the Gear tab's Request check hasn't got it either
- Evidence: .smoke/live/c/p11-classesF/11-cover.js, 21-req.js (its fields)
- Suspect: module/actions/gc-asked-abilities.js `LEARNING_SKILLS` has no `search`
- Fixed on claude/nifty-hopper-asl2ut (faef196): Search takes the Cover-Up box, and the Request dialog a cover-up choice adding to the DC; smoke: b12-people, layout, not yet run.
- Answered 2026-12-16 (rules as written), e8dd132: Networking, Streetwise and Bureaucracy no longer take the box; p32 names only Analysis, Investigation, Search and Request; smoke: b12-people, not yet run.

### F-261 · S3 · rules · Behind the Scenes — The city ability works from more than 500 miles away
- Core and client: v14, GC
- Steps: Advocate, Gear tab, Request check, Free Request: Behind the Scenes, Where the agent is: More than 500 miles from a city, Roll.
- Expected: refused: the ability is a city one (p32, p30), and the dialog has just been told there is none
- Got: granted with no dice and a use spent, "It arrives in 20 hours"
- Evidence: .smoke/live/c/p11-classesF/22-req2.js (remote)
- Suspect: module/actions/gear.js reads the terrain off the map only, not the dialog's `location` (Procure asks twice instead, F-211)
- Fixed on claude/nifty-hopper-asl2ut (faef196): a city free Request is refused when Where the agent is isn't a city and the map doesn't say; smoke: b12-people, not yet run.

### F-262 · S4 · text · Behind the Scenes — Its row says DC 30 at most where it reaches 40
- Core and client: v14, player
- Steps: Advocate at Levels 2, 11 and 20, the Abilities tab.
- Expected: DC 20, 30 and 40, by the book's text (p32), not its class table's 10, 20 and 30: Alex's ruling, 2026-12-13. The rolls
  are right already; only the words on the row change
- Got: the row reads "Behind the Scenes III (DC 30)", its description and the Request check say 40
- Evidence: .smoke/live/c/p11-classesF/01-make.js, 22-req2.js
- Suspect: the `abilities` cells of packs/src/classes/advocate.json
- Fixed on claude/nifty-hopper-asl2ut (50648fa): Behind the Scenes' cells say DC 20, 30 and 40 (Advocate, Crusading Analyst); needs npm run pack; smoke: none (packs test in npm test).

### F-263 · S3 · rules · Convincing — Never offered against a Notice check, the one that spots a disguise
- Core and client: v14, GC and player
- Steps: 1. Faceman with Convincing, a Disguise check, the GC presses Keep the façade. 2. The Spy rolls Notice/Awareness aimed at him and succeeds (36 against 14). 3. The same with Search/Perception.
- Expected: p36: 1 action die makes an opponent roll again any successful check that would see through the disguise or cover
- Got: the Notice check is passive, so its card goes to the GC alone: the player sees "privately rolled some dice", has no button, and neither he nor the GC is told. On the Search card, which is public, Convincing works (16 rolled again as 3, one die and the use spent). Its question says "Use Masks?", not Convincing.
- Evidence: .smoke/live/c/p11-classesF/62-conv2.js, 63-notice.js, 64-patconv.js; works: 65-search.js, 66-patconv2.js
- Suspect: module/actions/sure-success.js puts the button only on the observer's card, and shows it only to the holder. Every secret or passive check against a façade is the same by the code (Detect Search, Authenticate, Detect Lie), not played
- Fixed on claude/nifty-hopper-asl2ut (16f2c0a): on a successful check card only the GC sees (a passive Notice, a secret Search), the GC has a "Convincing (name)" button for each player's agent holding Convincing with a use left, to press when that player asks; it spends that agent's die and use. Convincing's question names Convincing, not Masks; smoke: b04-offers, not yet run.

### F-264 · S3 · rules · Quick Change — It takes a disguise the dialog itself puts at 3d4 + 3d6 minutes
- Core and client: v14, player
- Steps: 1. Faceman, Falsify, Disguise, From the table: Major changes, Sex. 2. Tick Quick Change, roll.
- Expected: only a check that takes 2d4 minutes or less (p36); Table 2.29 (p131) gives this one 3d4 + 3d6
- Got: "Takes a free action", the kit penalty gone and a use spent, on a card that ends "Time: 3d4 minutes +3d6 minutes"
- Evidence: .smoke/live/c/p11-classesF/60-qc3.js, again in 79-more.js
- Suspect: `checkTimeFree` in packs/src/classes/faceman.json has no time limit, and nothing compares the table's
- Fixed on claude/nifty-hopper-asl2ut (924d369): Table 2.29 rows carry their most minutes; Quick Change ticked on picks past 2d4 minutes is refused before anything is spent (quickEnough); smoke: b12-people, m106-actions, not yet run.

### F-265 · S3 · rules · 1,000 Faces — A persona is made with no disguise on
- Core and client: v14, player
- Steps: 1. Faceman who has made no Disguise check this mission. 2. Target the Spy, Add a persona.
- Expected: p36: only a special character the Faceman has successfully disguised himself as. The system keeps the disguise he wears, so it can tell he has none
- Got: "Fay adds Cover identity: Spy as an extra persona", with no question and no word to the GC. Who a disguise is of is asked nowhere, the Disguise dialog included.
- Evidence: .smoke/live/c/p11-classesF/51-fay2.js, again in a new mission in 79-more.js
- Suspect: module/actions/identities.js `prepareTargetPersona` checks only that the target is special and new
- Fixed on claude/nifty-hopper-asl2ut (924d369): a Faceman with 1,000 Faces says whom a disguise of himself mimics; a persona needs a disguise this mission, of that character, or the player's word told to the GC; smoke: b12-people, m109-abilities, m147-doppelganger, not yet run.

### F-266 · S4 · text · Bald-Faced Lie — The card says the NPC believes it, also where a Will save is due, and after it's made
- Core and client: v14, player
- Steps: 1. Faceman at career level 10 lies to a Spy of career level 17. 2. The GC rolls the Will save the system asks for: 28 against DC 20.
- Expected: with a success the Spy sees through the lie as it's told (p37), so the card waits for the save or changes after it
- Got: everyone reads "Spy believes it for 10 minutes" at once, and the card still says so after the save
- Evidence: .smoke/live/c/p11-classesF/55-lie.js, 56-liesave.js
- Suspect: module/actions/class-play.js `runLie`
- Fixed on claude/nifty-hopper-asl2ut (590a824): where a Will save is due, the note says the lie holds unless the save sees through it, with its DC; the note doesn't change after the save; smoke: b14-words, not yet run.
- Finished on claude/nifty-hopper-asl2ut (053893f), 2026-12-17: once the Will save is rolled, the note is rewritten to say the lie is seen through or believed, with the save and DC, and follows boosts; a private GC roll leaves it as it was (lieNoteKey, request card `outcomeNote`); smoke: m109-abilities, not yet run.

### F-267 · S4 · rules · Smooth Operator — Its feats go on working after End mission, until New mission
- Core and client: v14, player and GC
- Steps: 1. In the Intel Phase take Card Shark and Charmer with Smooth Operator. 2. End mission. 3. New mission.
- Expected: held until the end of the mission (p37), as the button and card say; 1,000 Faces' personas and the Doppelganger copy do go at End mission
- Got: both feats are still held and working after End mission, and go at New mission
- Evidence: .smoke/live/c/p11-classesF/75-so2.js, 76-end.js, 78-new.js
- Suspect: module/actions/lent-feats.js clears them when the mission's number changes, which New mission does
- Also seen (classesH): Renaissance Man's feats too.
- Also seen (classesJ): SWAT's temporary feats also go on after End mission (c/p11-classesJ/97-end.js).
- Fixed on claude/nifty-hopper-asl2ut (fb7f58a): End Mission deletes lent feats held for the mission (endsWithMission), SWAT's and Renaissance Man's too; smoke: b12-people, not yet run.

### F-268 · S4 · ux · Cold Read — Refused for a character with no token, where the Faceman's other abilities take a name
- Core and client: v14, player
- Steps: Faceman, nothing targeted: Ask about a stranger, then Doublespeak and Sell a lie.
- Expected: a way to say who, as Doublespeak's dialog gives
- Got: "Target the character you've just met first."
- Evidence: .smoke/live/c/p11-classesF/52-fay3.js (cr0), 51-fay2.js (dsNone)
- Suspect: module/actions/gc-asked-abilities.js registers no `untargeted` part for `questions`
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): Cold Read with nothing targeted asks the stranger's name, and the GC answers and refuses for them; smoke: b12-people, not yet run.

### F-269 · S4 · ux · Abilities tab — An ability with a button has its name cut short by its list of levels
- Core and client: v14, player
- Steps: Advocate 20 with Networks and Small Steps picked, the agent file 1,000 px wide, Abilities tab.
- Expected: the name whole: the column beside it is empty
- Got: "Netw… New contact Level 3, 5, 7, 9, 11, 13, 15, 17, 19" and "Small S…"
- Evidence: .smoke/live/s/p11-classesF/shots/F-Ada-abil.png (77-snap.js)
- Also seen (classesH): "Fortunes of …" beside Double DR.
- Also seen (classesI): "Protect the..." beside its button.
- Also seen (classesJ): "Intercept Communication 2/session" is cut short beside its button.
- Fixed on claude/nifty-hopper-asl2ut (79caabc): a class ability's levels note (spycraft-file-row__levels) gives way before its name, as a feat's tree does; smoke: b02-use, layout, not yet run.

### F-270 · S3 · rules · Traceless — It bars trackers while its holder is still there
- Core and client: v14, player
- Steps: 1. Target a Traceless agent whose token is on the scene. 2. Bare rolls Survival/Tracking, DC 15, without Tracking Basics.
- Expected: Tracking Basics is needed only once the agent is no longer present, and the DC is 20 or more (p198); until then the roll
  goes ahead at the raised DC
- Got: refused at once
- Evidence: .smoke/live/c/p10-covert/34-against.js
- Suspect: module/rules/hiding.js `tracelessBars` takes no presence; module/actions/hiding.js could read it from the quarry's token
- Fixed on claude/nifty-hopper-asl2ut (fb7f58a): tracelessBars takes `present`: the quarry's token shown, not hidden and perceived by the tracker; the check then goes ahead; smoke: m78-hiding, not yet run.

### F-271 · S3 · rules · Berserker Mastery — Its Intimidate checks are refused while raging
- Core and client: v14, player
- Steps: 1. Carrier with Berserker Mastery rages. 2. Intimidate/Coercion, with a demand that needs a weapon, nothing drawn.
- Expected: the feat says its holder may make Intimidate checks in a rage, as if armed with a deadly weapon (p186). It is the narrower
  rule, so it goes before the enraged condition's bar on Language checks (p343), which would leave it nothing to do
- Got: Coercion is barred, as for any enraged character, so the benefit never counts
- Evidence: .smoke/live/c/p10-unarmed3/15-armed.js
- Suspect: the enraged condition's tag bar doesn't look at `armedIntimidate`
- Fixed on claude/nifty-hopper-asl2ut (58215d0): Berserker Mastery's rage gives rageIntimidate, lifting the enraged bar on Language checks for Intimidate alone; smoke: b08-conditions, not yet run.

### F-272 · S3 · rules · Enraged, Berserker Basics — A second rage changes nothing, where it should make the agent frenzied
- Core and client: v14, player
- Steps: 1. Carrier rages. 2. Press the rage again while it lasts.
- Expected: a character enraged a second time becomes frenzied instead (p343), or the button is refused and nothing is spent
- Got: a use and the full action are spent, and Carrier stays enraged
- Evidence: .smoke/live/c/p10-unarmed3/07-rage-natural.js (again, againNow)
- Fixed on claude/nifty-hopper-asl2ut (58215d0): raging while enraged makes the agent frenzied for the new rounds, with a note; smoke: b08-conditions, not yet run.

### F-273 · S3 · rules · Martial Arts, Kick — Only one of the Kick's two Strength modifiers is replaced
- Core and client: v14, player
- Steps: 1. Carrier (Strength +4, Dexterity +7) takes Martial Arts with Dexterity. 2. Kick, and roll the damage.
- Expected: a Kick adds the modifier twice (p360), and Martial Arts puts the chosen attribute's in place of the standard one in unarmed
  damage rolls (p188): 1d6 + 14
- Got: 1d6 + 11
- Evidence: .smoke/live/c/p10-unarmed3/53-martial.js, 54-martial-num.js
- Suspect: module/rules/combat.js `attributeDamage` doubles Strength, and the feat's change is added once after it
- Fixed on claude/nifty-hopper-asl2ut (ef92692): Martial Arts gains a Kick rule for each attribute, max(0, chosen) − max(0, Str), so a Kick doubles the chosen modifier; the Martial Arts Master's copy too; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-274 · S3 · rules · Bounce, Grenade Basics — Grenades are never offered the Bounce trick
- Core and client: v14, GC
- Steps: 1. Carrier with Grenade Basics readies a fragmentation grenade. 2. Open its attack and look at the tricks.
- Expected: Bounce bars only hurled weapons that burst or explode on contact (p356). A grenade doesn't: one may be leapt on while live
  (p345), and Grenade Basics takes 2 off Bounce's penalty (p183). A molotov cocktail still can't
- Got: no Bounce for any hurled weapon with a blast
- Evidence: .smoke/live/c/p10-ranged/41-misc-weapons.js and the FT-grenade-basics ledger line
- Suspect: module/actions/attack/roll.js, the `bounce` filter reads the BLS quality for "on contact"
- Fixed on claude/nifty-hopper-asl2ut (6f88dfc): Bounce is barred only for a hurled weapon with a blast that isn't a grenade or bomb (burstsOnContact): the molotov cocktail; smoke: b07-bonuses, not yet run.

### F-275 · S3 · rules · CQB Supremacy, Sharpshooter Basics — Together they take 1/4 off cover, not 1/2
- Core and client: v14, GC
- Steps: 1. Carrier with both feats shoots at 10 ft. at a target with 3/4 cover.
- Expected: each takes 1/4 off (p183, p184), and neither replaces the other. Where one feat does replace another the book says so
  (Marksmanship Supremacy, p184). So 1/4 cover is left
- Got: 1/2 cover is left
- Evidence: .smoke/live/c/p10-ranged/11-cover-init.js
- Suspect: `withoutFeat` on the cover rule in packs/src/feats/cqb-supremacy.json
- Fixed on claude/nifty-hopper-asl2ut (6bb8602): CQB Supremacy's cover rule no longer gives way to Sharpshooter Basics', so the two take 1/2 off together within CQB Range; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-276 · S4 · rules · Bug Basics — Its Possession is a pack of four bugs, not one
- Core and client: v14, player
- Steps: 1. Carrier takes Bug Basics. 2. Choose the Possession it gives.
- Expected: 1 bug (p210). Only bugs that are requested come in the standard number, doubled
- Got: the pack's entry, four bugs
- Evidence: .smoke/live/c/p10-tradecraft/20-signal.js, 02-gates2.js
- Fixed on claude/nifty-hopper-asl2ut (286fc63): Bug Basics' Possession slot holds 1 bug (fitPossessions), and the builder takes a bug for that slot singly; smoke: m44-wiring, not yet run.

### F-277 · S2 · bug · Cross-Class Ability — A picked ability with a button has none: the player can't use it
- Core and client: v14, player
- Steps: 1. Pointman 20, pick Hacker: Trap Door (then Soldier: Fortunes of War, Sleuth: Sources, Faceman: 1,000 Faces, Snoop: Intuition). 2. Look for the button on the Field and Abilities tabs, and on the Classic sheet.
- Expected: the ability works as it does for its own class, p42
- Got: the actor's rules hold the actions ("Cover or dossier", "Double DR", "Ask your sources", "Add a persona", "Ask for a hint") with their uses, but no sheet shows them; only the Pointman's own three buttons are there. Nor does the Abilities tab say which abilities were picked: the row reads only "Cross-Class Ability". Bonuses, class skills and feat slots from picks do count.
- Evidence: .smoke/live/c/p11-classesG/04-trapdoor.js, 05-cross-acts.js
- Suspect: module/sheets/AgentSheet.js `#classesContext` gives a row only the rules whose ref starts with its own ability's key; a cross-class pick's ref is "ability:<class>:hacker: trap door/…". By the code the Schemer has the same gap (p81)
- Also seen (classesH): the Schemer too, played: Hacker: Trap Door, once picked, has no button, and the row names no pick.
- Fixed on claude/nifty-hopper-asl2ut (79caabc): the Cross-Class Ability's row holds the buttons of the abilities picked with it, on both sheets and the Field tab (AgentSheet ownRefs), and names them (chosenChoices); the Schemer's the same; smoke: b02-use, not yet run.

### F-278 · S2 · rules · Master Key — It doesn't lower the DC of software you write
- Core and client: v14, player
- Steps: 1. Hacker 20. 2. Science, Programming, Write software, Software, Virus (Power Rating 8). 3. Start building.
- Expected: software you create counts as 3 Power Ratings lower for the check's DC, so 8 as 5: DC 30, +2 error range, p38, p228
- Got: the read-out and the task's card both say DC 45, +3 error range, as for anyone. Requests (Caliber III software at DC 10) and encrypted signals (power 8 at DC 25) do count it.
- Evidence: .smoke/live/c/p11-classesG/12-hak-prog2.js, 13-hak-req.js (build), 14-hak-req2.js
- Fixed on claude/nifty-hopper-asl2ut (bfba0e0): a Programming build counts software's Power Rating lower by Master Key's stage for its DC (softwareDc), time and error range as printed; smoke: building, not yet run.

### F-279 · S2 · bug · Synchronized — Whoever was backed in an earlier round stays backed in every later one
- Core and client: v14, player
- Steps: 1. Hacker 10 in a fight with two teammates. 2. Round 1, back up the first. 3. Round 2, back up the second. 4. Each rolls a skill check.
- Expected: 1 teammate at a time below Level 20, and only until the round ends, p39
- Got: in round 2 both have a threat range of 18–20 (round 1: only the first). The Initiative Count rises for the right one alone. By the code the stale teammate is also refused to another Hacker's Synchronized.
- Evidence: .smoke/live/c/p11-classesG/34-gc-new.js, 35-pat-one.js (twice), 33-pat-T.js (the combat's flag)
- Suspect: module/actions/teamwork.js `answerSync` writes `{round, backed}` with setFlag, which merges into last round's `backed` and gives the old entries the new round
- Fixed on claude/nifty-hopper-asl2ut (6dcff05): answerSync replaces the combat's Synchronized flag whole (replacementUpdate) instead of merging into last round's backing; smoke: m94-teamwork, not yet run.

### F-280 · S3 · rules · Complex Substitution — A requested code doesn't get the +5
- Core and client: v14, player
- Steps: 1. Hacker with Complex Substitution takes a Code from the compendium (Power Rating 8). 2. Read the item.
- Expected: the Decipher DC of any code you create or request is 5 higher, p38
- Got: the item keeps its printed Complexity and nothing says +5. A code made with Mathematics does get it (lowest result 27, DC 32).
- Evidence: .smoke/live/c/p11-classesG/15-hak-code.js
- Fixed on claude/nifty-hopper-asl2ut (d177f64): an owned code's read sheet gives its Decipher DC with Complex Substitution's +5; a requested code item still isn't one of the world's codes a Decipher check offers; smoke: item-read (unit-tested), m93-workbench, not yet run.
- Answered 2026-12-16 (rules as written), 8fa9d38: fixed: a requested code the target holds can be cracked by Analysis/Decipher at its Complexity's DC with the holder's +5, the cracker giving its Challenges; smoke: m93-workbench, not yet run.

### F-281 · S4 · rules · Synchronized — It can be declared late in the round, after the others have acted
- Core and client: v14, player
- Steps: 1. A fight where the Hacker's Initiative Count is the lowest. 2. On his turn, with the others done, press Back up a teammate.
- Expected: it's declared at the start of a round, p39
- Got: it's taken; the teammate's count rises 5 after they acted.
- Evidence: .smoke/live/c/p11-classesG/32-gc-mid.js, 31-pat-sync.js
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): Synchronized is refused once anyone in the fight has acted this round (`roundActed`); smoke: b06-timing, not yet run.

### F-282 · S3 · rules · Overrun — It can be declared in any round and in any terrain
- Core and client: v14, player
- Steps: 1. Scout 20 whose Terrain feats cover forest and mountain. 2. In a fight's second round, or in the first on ground with no terrain set, press Opening Overrun.
- Expected: only at the start of a fight's first round, in terrain one of his Terrain feats covers, p46
- Got: it is taken both times, with no warning, and the drops after it offer final attacks. The limits are only in the button's words, though the system reads both the round and the terrain (Silent Rush and Forest Training do).
- Evidence: .smoke/live/c/p11-classesG/88-gc-late.js, 89-pat-late.js (round 2, outside the forest), 93-pat-out.js (round 1, outside it)
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): Overrun's `opening` (the surprise or first standard round, before anyone acts) and `coveredTerrain` (refused on another terrain, asked where the map has none); needs npm run pack; smoke: b06-timing, not yet run.

### F-283 · S4 · rules · Serendipity — The Pointman can't turn the GC's 4 dice down and keep the use
- Core and client: v14, player and GC
- Steps: 1. Pointman 14 or more presses Lucky break. 2. The GC presses Refuse.
- Expected: the GC offers 4 dice; the use counts as spent if the player accepts them, p43
- Got: the dice are added at once and the use is spent as the proposal is posted ("the use is spent either way").
- Evidence: .smoke/live/c/p11-classesG/60-ptm-lucky.js, 62-gc-refuse.js
- Fixed on claude/nifty-hopper-asl2ut (7b646a5): the lucky break spends no use as it's asked; Grant spends it; Refuse offers the dice, which the owner takes (use spent) or turns down (use kept); smoke: b09-dice, not yet run.
- Rules as written (2026-12-16, 1cc3e2d): a lucky break may be asked for once a session, whatever the answer (p43); smoke: b09-dice, not yet run.

### F-284 · S4 · ux · Orders — An order with no words closes without a word and nothing is given
- Core and client: v14, player
- Steps: 1. Pointman, Give orders with two allies targeted. 2. Leave the order empty, press Give the order.
- Expected: a word that the order must be written first
- Got: the dialog closes; no card, no warning, no use spent.
- Evidence: .smoke/live/c/p11-classesG/54-ptm-orders.js
- Fixed on claude/nifty-hopper-asl2ut (590a824): an empty order (or Crowd Control's instructions) is warned of and asked again (askText `required`); smoke: b14-words, not yet run.

### F-285 · S4 · text · Custom 'Ware, Request Check — Two warnings say the wrong thing
- Core and client: v14, player
- Steps: 1. Press Custom 'ware outside the Intel Phase. 2. With Master Key, request an Electronic item with "A code" chosen.
- Got: "Custom 'Ware is used only in the Intel Phase: In the Intel Phase: load a computer…" (said twice, then the whole description). "Codes and software are requested from Tradecraft gear.": only codes are; software is Electronic.
- Evidence: .smoke/live/c/p11-classesG/41-pat-noware.js, 14-hak-req2.js (wrong)
- Fixed on claude/nifty-hopper-asl2ut (50648fa): the Intel Phase refusal names the rule alone; codes and software name their own category; smoke: m111-asks, not yet run.

### F-286 · S2 · rules · Fortunes of War — The doubled DR ends with the round, not at the Soldier's next count
- Core and client: v14, player (Pat) and GC
- Steps: 1. A Level 20 Soldier (DR 3/—) and Carrier in a fight, Carrier at 30, the Soldier at 20. 2. On the Soldier's count press Double DR.
  3. Carrier shoots him for 10 in round 1. 4. Next round; on Carrier's count, before the Soldier's, shoot him for 10 again.
- Expected: doubled for 1 full round (p51), which p348 explains with this very ability: until the start of his Initiative Count in the
  next round. So 6 stopped both times.
- Got: "6 stopped" in round 1, "3 stopped" in round 2. Whoever acts last in the order gets nothing for the use: played a second time with the Soldier last at 10, the same.
- Evidence: .smoke/live/c/p11-classesH/23-fight2.js, 21-dbl.js, 24-shoot.js (twice); 85-fow.js, nextround.js, next.js, 86-fow2.js · out/206434617-24-shoot.json, 206446841-24-shoot.json
- Suspect: packs/src/classes/soldier.json's `fortunesOfWar` mark has `duration: "round"`, where Superior Cover's has `"fullRound"`. The cause of
  F-179 (Warrior's Grace). The Pointman's and Schemer's data also hold a copy of this ability (cross-class).
- Fixed on claude/nifty-hopper-asl2ut (dee07cd): Fortunes of War's mark lasts 1 full round (fullRound); Pointman, Schemer (npm run cross-class) and premade copies follow; smoke: b08-conditions, not yet run.

### F-287 · S3 · rules · Mow Down — The extra final attack is allowed against a special character
- Core and client: v14, player (Pat)
- Steps: 1. A Level 20 Soldier with Weapon Specialist (rifle; Mow Down) in a fight. 2. Target Carrier, a special character. 3. Press Mow down, roll.
- Expected: refused: the final attack is against a standard character only (p52). Contempt (p176) refuses this way.
- Got: the attack dialog opens on Carrier as a final attack, the card hits and the use is spent. A weapon outside the proficiencies is refused
  rightly, and a second use in the round too.
- Evidence: .smoke/live/c/p11-classesH/34-mow.js · out/206706237-34-mow.json
- Suspect: packs/src/classes/soldier.json's `mowDown` has `when: {armed}` without Contempt's `targetSpecial: false`.
- Fixed on claude/nifty-hopper-asl2ut (05ad707): Mow Down's action needs `targetSpecial: false`, as Contempt's does; the premades' Soldier copies too; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-288 · S3 · rules · Big Stick — The pick a Caliber higher can be any weapon, not only one of the chosen proficiencies
- Core and client: v14, GC
- Steps: 1. Caliber III mission; a Soldier with Weapon Specialist (rifle, edged; Big Stick). 2. Give him a Caliber IV grenade launcher (then a rocket
  launcher) as a mission Weapon pick, "1 Caliber higher".
- Expected: only a weapon covered by the chosen proficiencies (p51); the launcher stays above its Caliber.
- Got: the warning "above what their pick allows" clears, as it does for a Caliber IV rifle. A second raised pick is warned, rightly; at Caliber V
  the pick gives 6 Weapon upgrades, rightly. The Gear Picker can't make the pick at all (F-202).
- Evidence: .smoke/live/c/p11-classesH/37-big.js, 38-big2.js · out/206795838-37-big.json
- Suspect: the rule's `caliberUpPicks` entry names only a category, and module/rules/gear.js `raisedPicksOver` compares nothing else.
- Fixed on claude/nifty-hopper-asl2ut (286fc63): Big Stick's caliberUpPicks names the chosen proficiencies, and raisedPicksOver holds a raised pick to a weapon of one of them; smoke: m44-wiring, not yet run.

### F-289 · S3 · rules · Weapon Specialist — A proficiency the agent doesn't have is offered and works
- Core and client: v14, player (Pat)
- Steps: 1. A Soldier with no weapon proficiencies. 2. Career, the class, Weapon Specialist: open the proficiency list. 3. Choose Rifle with Killer
  Instinct and No Worries. 4. Fire the M16.
- Expected: a proficiency the agent possesses (p51): the others not offered, or a warning.
- Got: all 16 proficiencies are in the list, "Rifle" is taken with no warning, and the untrained M16 (−6) gets +1d4 damage and error 1–4 in place of 1–6.
- Evidence: .smoke/live/c/p11-classesH/02-look.js, 03-picks.js, 05-atk-pat.js · out/206090596-05-atk-pat.json
- Kin: F-205 (Ph.D. offers every skill), F-249 (Versatility).
- Fixed on claude/nifty-hopper-asl2ut (286fc63): Weapon Specialist's proficiency picks offer only those the agent holds (any off an agent), a picked one not held counts for nothing, and the agent is warned; smoke: m44-wiring, not yet run.

### F-290 · S3 · rules · Drained — Class ability choices of the drained levels stay
- Core and client: v14, GC
- Steps: 1. A Level 20 Soldier with Fight On (8 feats, 2 × 2 proficiencies) and Weapon Specialist (4 options and a second proficiency). 2. Drain 14
  levels (Level 6).
- Expected: a drained level's benefits, its "other character options" included, are lost (p342): at Level 6 Fight On has 3 choices and Weapon
  Specialist 1.
- Got: the sheet says Level 6, but the class bonus feats allowed stay 8 and all four Weapon Specialist options keep working. "Feats forfeit with them: 0".
  Second play, by dropping class levels: a Sniper back at Level 4 (1 Perfect Killer choice) keeps One Shot's error range, her second choice; a Schemer
  at Level 7 keeps the bonus feat picked at Level 8.
- Evidence: .smoke/live/c/p11-classesH/38-big2.js, 75-sn2.js (L4), 58-cross2.js (L7) · out/206805670-38-big2.json
- Suspect: module/rules/feat-rules.js `heldAbilities` counts and applies every stored pick, whatever number of choices the level gives.
- Fixed on claude/nifty-hopper-asl2ut (41d3145): a drain keeps a class's ability picks to what its remaining levels have room for (picksAtLevel), the record keeping the rest; smoke: b10-picks, not yet run.

### F-291 · S4 · rules · Calculating — Each die spent on one roll is replaced, not only the lowest
- Core and client: v14, player (Pat)
- Steps: 1. A Schemer with Intelligence 18 (+4) makes a Science check, 5 + 9. 2. Boost three times: the dice show 2, 1 and 9.
- Expected: after the dice are rolled, the single lowest one counts as the modifier (p80): 2 + 4 + 9 = 15.
- Got: the first two each count as 4: 4 + 4 + 9 = 17. With one press (Accurate's 2 dice, 1 and 2: 6) only the lowest is replaced, rightly, and a 9
  stays 9. Saves, attacks, damage and Master Plan's d4s replace it too.
- Evidence: .smoke/live/c/p11-classesH/40-calc.js, 55-mp.js
- Suspect: module/actions/action-dice.js:201 asks `calculatedGain` of each boost's own roll, without the boosts already on the card.
- Fixed on claude/nifty-hopper-asl2ut (7b646a5): the card keeps each boost's dice (boostDice) and calculatedGain counts only the lowest of them all, so a later lower die takes the earlier one's place; smoke: b09-dice, not yet run.

### F-292 · S3 · bug · Conditions in rounds, Mental Leap — Outside a fight they end as soon as the clock moves at all
- Core and client: v14, GC
- Steps: 1. No fight. The Schemer raises Dexterity (10 rounds). 2. Move the clock on 6 seconds. Again with 30 seconds. 3. The same with a status set for 5
  rounds (stunned), 6 seconds.
- Expected: 10 rounds are a minute (p81; a round is 6 seconds), so still raised after 6 or 30 seconds; stunned for 24 more seconds.
- Got: gone each time: "ended after 1 rounds: Exhausted for 2 rounds" after 6 seconds, "after 5 rounds" after 30. Both scores drop at once.
- Evidence: .smoke/live/c/p11-classesH/61-leapout2.js, 59-leapout.js, 62-time.js
- Suspect: nothing sets `CONFIG.time.roundTime`, which is core's 0, so v14 counts a round as 0 seconds. The system falls back on 6 for its own sums
  (module/actions/feat-rules.js `roundSeconds`), and docs/plans/m211-foundry-13.md takes it as set. F-172 saw one rage end rightly "by the clock", which
  any step would have ended.
- Also seen (v13): the same cause has the opposite result there, F-323: these conditions never end.
- Fixed on claude/nifty-hopper-asl2ut (f001dc0): the system sets `CONFIG.time.roundTime` to 6 (p367), so a rounds effect outside a fight lasts its rounds by the clock, and a fight's rounds move the clock; smoke: boot, m155-conditions, not yet run.

### F-293 · S4 · rules · Bait and Switch — A teammate's check counts as an opponent's
- Core and client: v14, GC
- Steps: 1. Con (Con Artist 10) and Cle are agents of the same party. 2. Cle targets Con and rolls Sense Motive, then Investigation ("Other use"), DC 5, and succeeds.
- Expected: the d4 and the −2 come from an opponent's success, p70
- Got: "Cle took the bait", Cle's next Intimidate at Con has Bait and Switch −2, and the card offers Con a d4. A teammate can give one at will.
- Evidence: .smoke/live/c/p11-classesI/55-bait-atk.js, 57-rep.js (ally, next)
- Suspect: module/rules/bonus-dice.js `baitEarned` and module/actions/class-options.js ask only whom the check is aimed at, not the side
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): baitEarned takes `allied`: a player agent or a same-side token gives no d4 or −2 (baitAllied); smoke: b12-people, not yet run.

### F-294 · S4 · ux · Bait and Switch, 100 Moves Ahead — The d4 waits on a card the player can't see, and a failed check doesn't say who decides what it tells
- Core and client: v14, GC and player
- Steps: 1. Con at Level 10. Spec (NPC) rolls Investigation at him, succeeds, then fails against DC 60.
- Expected: he gains the d4, p70; on a failure he decides what is learned, p70, also when he doesn't know of the check
- Got: the check is passive from Level 10, so its card is whispered to the GC, and with it the only "take a d4" button. The public note tells of the −2 and not of the die. The failed card has no word that the Con Artist decides: the ability's note is shown only on the Abilities tab.
- Evidence: .smoke/live/c/p11-classesI/51-bait.js (fail10, ok10), 53-bait-pat.js, 54-bait-gc.js
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): the active GC gives the d4 from a card the holder's player can't see, whispering them; a failed check at a 100 Moves Ahead holder says the player decides what it tells; smoke: b12-people, not yet run.

### F-295 · S4 · rules · Cool Customer — It can be used in the middle of a scene
- Core and client: v14, GC and player
- Steps: 1. Start a fight, with Con's turn under way. 2. Press "Mellow the scene".
- Expected: once a session at the beginning of a scene, p70; the button's words or a question would say so
- Got: it's taken at once, in round 1, and the scene turns standard and mellow from there. Neither the button nor its card says when it may be used. Played twice.
- Evidence: .smoke/live/c/p11-classesI/44-cool-pat.js, 57-rep.js (mid)
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): the action rule's `sceneStart`: refused in a fight under way, asked otherwise; the button reads "Mellow a new scene"; needs npm run pack; smoke: b12-people, m109-abilities, not yet run.

### F-296 · S3 · bug · Protect the Package — Named by the player during a fight, the cargo's Initiative Count doesn't rise
- Core and client: v14, player
- Steps: 1. Fight: Tra (Transporter 10) at 30, Cle at 20, adjacent. 2. From Pat's page press "Name your cargo" and pick Cle. 3. Wait 4 s.
- Expected: Cle's count becomes 30, p85
- Got: it stays 20. It rises only once a token of the fight moves or some count changes. Played twice; a cargo named before the fight rises rightly.
- Evidence: .smoke/live/c/p11-classesI/84-ini-gc.js, 85-ini-pat.js, 86-ini-move.js; the right case 83-tra-ini.js
- Suspect: module/actions/guarding.js `runCargo` asks `game.user.isActiveGM` on the client that pressed, and its updateActor hook only clears the index
- Fixed on claude/nifty-hopper-asl2ut (cdad702): the active GC's client raises the cargo's count as the cargo flag lands (updateActor hook), whoever named it; smoke: b12-people, not yet run.

### F-297 · S3 · rules · Protect the Package — An item can't be named as cargo
- Core and client: v14, player
- Steps: 1. Press "Name your cargo".
- Expected: any other character, animal, or item of Medium size or smaller, p85; from Level 5 an item gets false shipping papers
- Got: the list holds only the scene's character tokens, with no item and nowhere to type a name, so a Transporter carrying a briefcase has no cargo and no papers. The description says an item may be named. The Switcheroo does ask for a name ("What was the cargo?") when none is kept.
- Evidence: .smoke/live/c/p11-classesI/81-tra-name.js (d), 115-item.js
- Suspect: module/actions/guarding.js `prepareCargo`; module/actions/identities.js `syncCargoCovers` takes only an actor
- Fixed on claude/nifty-hopper-asl2ut (cdad702): an item the Transporter carries (Medium or smaller) or one named may be the cargo; from Level 5 it gets false shipping papers, held by the Transporter; smoke: b12-people, not yet run.

### F-298 · S4 · rules · You Better Think Again — The free Stand Off doesn't lower the Initiative Count by 5
- Core and client: v14, player and GC
- Steps: 1. Fight: Bodyguard 30, Tra 20, Bare (cargo) 10. 2. Bodyguard attacks Bare; Pat answers Yes. 3. The round ends.
- Expected: the ability makes the Stand Off free of its action die, p85; the action's other cost, 5 off the Initiative Count, p361, isn't waived
- Got: Tra stays at 20, also in the rounds after. docs/rules/feats.md notes it as the system's reading (M80: no Reflex save, no Initiative); the page names only the die, and the cancelled attack
- Evidence: .smoke/live/c/p11-classesI/92-ta-gc.js, 93-ta-pat.js, nextround.js
- Fixed on claude/nifty-hopper-asl2ut (27f5630): accepting the Stand Off takes 5 off the Transporter's count; docs/rules/feats.md's note changed; smoke: b06-timing, not yet run.

### F-299 · S4 · rules · Protect the Package — A new cargo gets the matching cover identity of the old one
- Core and client: v14, GC
- Steps: 1. Tra receives a Cover identity with Cle as cargo: Cle gets the match. 2. Name Bare instead.
- Expected: the cargo gains an identity whenever the Transporter receives one, and that benefit is lost when a new cargo is named, p85; Bare gets one with the next identity received
- Got: Cle loses it, and Bare holds a match of the old identity at once
- Evidence: .smoke/live/c/p11-classesI/87-cover.js (L10, newCargo)
- Suspect: module/actions/identities.js `syncCargoCovers` matches every identity held
- Fixed on claude/nifty-hopper-asl2ut (cdad702): the cargo flag keeps the identities held as it's named; only those received after give a match (cargoCoverFrom); smoke: m86-identities, not yet run.

### F-300 · S3 · rules · The Getaway — A lost round doesn't spend its use
- Core and client: v14, GC
- Steps: 1. Chase, Tra (Level 10, 2 uses a session) the Prey. 2. Pick "That's Impossible!" in rounds 1 to 4; Tra loses rounds 1 and 3 and wins 2 and 4.
- Expected: a use is choosing the Strategy, once a session, twice from Level 8, p85; winning with it only adds Advantages
- Got: rounds 1 and 3 spend nothing, so it's chosen four times in one session. It's barred only after the second win.
- Evidence: .smoke/live/c/p11-classesI/111-get-round.js, 112-get2.js, 113-get3.js (uses)
- Suspect: module/actions/conflict/actions-check.js `spendStrategyUse`, which runs for the winner. The "That's Impossible!" ability itself is spent on a win by p369; The Getaway has its own words
- Fixed on claude/nifty-hopper-asl2ut (75768b2): Insane Stunt's and The Getaway's use is spent at the reveal that shows That's Impossible! (`spendOn: choice`), won or lost, and the round's card says so; a win spends nothing more and keeps The Getaway's extra Advantages; the ability That's Impossible! still spends on a win (p369); smoke: m108-sure, not yet run.

### F-301 · S3 · ux · Reliable, Retired — The lowest and highest attribute choices offer all six, a wrong one is accepted and named on the sheet though another attribute changed, and a tie is settled without a word
- Core and client: v14, player
- Steps: (a) 1. New Agent, Str 13, Dex 14, Con 12, Int 12, Wis 12, Cha 11; Origin step: Reliable. 2. Pick Constitution for the lowest, Strength for the highest. (b) Cha 12 instead, so four attributes tie, and make no choice. (c) The Retired Hitman archetype (Cha 10 alone is lowest), its Talent changed to Reliable, Wisdom and Dexterity picked; Finish; open the Abilities tab.
- Expected: only the lowest and the highest can be picked, the player choosing between them in a tie, p20, p22
- Got: (a) the step reads "+2 Constitution", "−2 Strength", while Charisma goes to 13 and Dexterity to 12. The step's only open matter is the class skill. (b) Constitution rises, the first in sheet order; the step never says a tie is the player's to settle. (c) the finished agent's row says "+2 Wisdom"; Charisma rose. The Talent's own sheet does limit the choice to those tied (its select reads "—"), but still heads it "+2 Wisdom".
- Evidence: .smoke/live/c/p11-talents/04-choices.js (rel1, tie0), 08-builds.js (Reliable), 10-rows.js · .smoke/live/s/p11-talents/shots/10-reliable-item.png, 10-reliable-row.png
- Suspect: module/apps/agent-builder/steps-concept-to-class.js `originContext` offers grantChoiceOptions, not the ties the item sheet's `#attributeTies` gives; module/sheets/grant-labels.js `describeGrant` names the stored choice
- Also seen (specialties): Test Subject's highest and lowest offer all six too, and a wrong pick is named while another attribute changes (c/p11-specialties/83-ts-opts.js).
- Fixed on claude/nifty-hopper-asl2ut (e29b4ad): the Origin step, the Talent's sheet and the agent's row offer only the tied attributes, nothing without a tie, name where the grant lands, and flag an open tie; smoke: b10-picks, layout, not yet run.

### F-302 · S3 · rules · Gifted — Its one skill is asked twice, so the class skill and the raised result cap can go to two different skills
- Core and client: v14, player
- Steps: 1. Origin step: Gifted. 2. Class skill Computers, result cap Medicine, threat range Sneak.
- Expected: one skill is chosen, which is a class skill and has the result cap 5 higher; a second, for the threat range, p22
- Got: the step asks three skills and takes these: Computers a class skill with cap 15, Medicine cross-class with cap 20, and the step is done. Nothing says the first two go together.
- Evidence: .smoke/live/c/p11-talents/06-gifted.js (a), 04-choices.js (kept)
- Suspect: packs/src/talents/gifted.json has two open grants with nothing tying them
- Also seen (specialties): Gifted repeated with the same result. City Dweller's one skill is asked twice as well: Computers took the class skill and Medicine the cap (c/p11-specialties/08-builds2.js).
- Fixed on claude/nifty-hopper-asl2ut (2409c5b): Gifted's and City Dweller's result cap takes the class skill's choice (grant sameAs), so the skill is asked once; smoke: b10-picks, not yet run.

### F-303 · S4 · ux · Disciplined — A choice of focus skill that changes nothing, and the sheet goes on saying it isn't made
- Core and client: v14, player
- Steps: 1. Origin step: Disciplined. 2. Pick Cultures beside "+1 focus or forte: Any (not chosen yet)", or leave it.
- Expected: the focus or forte may go in any focus skill, p21, so there is nothing to choose here, or the choice counts
- Got: with Cultures picked the row reads "+1 focus or forte: Cultures", yet the pool of free focuses holds it and Cultures earns none of its own. Left alone, the step calls itself done, and the finished agent's row says "Any (not chosen yet)" for good.
- Evidence: .smoke/live/c/p11-talents/04-choices.js (disc, disc2), 10-rows.js (Disciplined)
- Fixed on claude/nifty-hopper-asl2ut (2409c5b): a pool grant ("any" focus or forte) asks nothing and reads "in any focus skill"; smoke: b10-picks, not yet run.

### F-304 · S3 · rules · Clever, Vigilant — The surprise bonus can't be added to an Ambush, nor to the Notice or Search check that opposes one
- Core and client: v14, player
- Steps: 1. Tal (Level 20, Vigilant, surprise +6). 2. Open Sneak/Hide, Blend/Stealth, Notice/Awareness, Search/Perception and Tactics/Ambush in turn. The same with Clever.
- Expected: the bonus is for skill checks made to determine surprise, p20, p23. An Ambush is what makes a surprise round, p170, and p209 calls the checks of those ambushed, Notice/Awareness or Search/Perception, checks to determine surprise
- Got: only Blend and Sneak have the box "Made to decide surprise" (there the +6 counts, +2 at Level 4, +1 at Level 1). The other three have none, so a watchful agent walking into an ambush gets nothing from the bonus unless it is typed in as a modifier.
- Evidence: .smoke/live/c/p11-talents/33-surprise.js
- Suspect: module/actions/check-side-rules.js `SURPRISE_SKILLS` holds only blend and sneak. Likely the same for other rules with a surprise bonus
- Fixed on claude/nifty-hopper-asl2ut (8abe459): Notice, Search and Tactics checks get the "Made to decide surprise" box and the surprise bonus; paranoid's hint stays on Blend and Sneak; smoke: b10-picks, not yet run.

### F-305 · S4 · rules · Caustic — The free Cheap Shot works on any attribute or Speed, not only Charisma
- Core and client: v14, player
- Steps: 1. Tal (Caustic) attacks Guard with the Cheap Shot trick, Weakness Strength. 2. Tick "Caustic: Verbal Cheap Shot at Charisma". 3. Roll.
- Expected: only a Cheap Shot aimed at Charisma is freed, p20; with another weakness chosen the box is missing or does nothing
- Got: no −4, error range 1–3 in place of 1–4, and the session's use spent, as for Charisma. The dialog knows the weakness chosen.
- Evidence: .smoke/live/c/p11-talents/42-cheap2.js (cha, str)
- Suspect: packs/src/talents/caustic.json's `when` names the trick alone
- Also seen (specialties): the Cheap Shot at Strength repeated with the same result.
- Fixed on claude/nifty-hopper-asl2ut (8abe459): the attack's rules read the Cheap Shot's weakness, and Caustic's freed trick needs Charisma; smoke: b10-picks, not yet run.

### F-306 · S4 · rules · Persistent — Its use is spent on a retry that had no penalty to waive, when the GC hasn't applied the failed check
- Core and client: v14, player
- Steps: 1. Tal (Persistent) fails Intimidate/Coercion at Guard; the GC doesn't press "Apply the result". 2. Retry without the box. 3. Retry with it.
- Expected: each retry's error range is 2 wider, p136, and the Talent takes that away, p22; a use goes only when there was something to take away (as the code says it means to)
- Got: (2) the card says "Retry after 1 failed try(s)" with Error 1–2, no wider. (3) Error 1–2 again, "free of its Retry penalties", and a use is gone. Once the GC applies a failure both are right (1–4, then 1–2). Security/Hotwire, which keeps no record, is right from the start.
- Evidence: .smoke/live/c/p11-talents/43-retry.js (second, third), 47-retry-applied.js, 45-retry2.js
- Suspect: module/actions/check.js: `freeRetry` asks `refused.errorIncrease` before `retryHandled` sets it aside
- Fixed on claude/nifty-hopper-asl2ut (7b646a5): a social check's situation marks `retryFromCards`, so a failed card the GC hasn't applied counts as a try (the larger of the two counts), widening the range and letting Persistent take it away with its use; smoke: b09-dice, not yet run.

### F-307 · S4 · ux · Caustic, Persistent, Veteran — The once-a-session rule isn't on the Talent's row
- Core and client: v14, player
- Steps: 1. Open the Abilities tab of an agent with one of these Talents.
- Expected: the row names all the Talent gives, as it does for the Talents whose rule is a button
- Got: attributes, skills and numbers only. The free Cheap Shot, the free retries and the free Request, with how many are left, show only in the dialog that can use them, or on the Talent's own sheet.
- Evidence: .smoke/live/c/p11-talents/43-retry.js (row), 48-row-rules.js
- Also seen (specialties): what a Specialty gives without a button isn't on its row either: the free Requests, the Financier's 20%, the free bribe, the thresholds, the attack bonuses, Instructor's, Student's and Tribesman's bonuses (c/p11-specialties/82-rows.js).
- Fixed on claude/nifty-hopper-asl2ut (79caabc): a Talent's or Specialty's row lists what it gives without a button (describeRule), with uses left this period, on both sheets; smoke: b02-use, layout, not yet run.

### F-308 · S2 · rules · Brainy — Its Knowledge bonus is treated as insight, so Photographic Memory's +2 adds nothing or 1
- Core and client: v14, player
- Steps: 1. Tal (Int 14 with Brainy), Level 20, rolls Knowledge: 10 + 28. 2. Photographic Memory added (prerequisites cleared). 3. Roll again. 4. The same at Level 1.
- Expected: Brainy's bonus has no type, p20, so it adds to the feat's +2 insight bonus, p202: 40 at Level 20, 16 at Level 1
- Got: 38 and 15. The card lists "Origin (Insight) +6" and "Photographic Memory (Insight) +2" one under the other, but counts the higher alone. With another Talent the feat's +2 does count (33). The sheet's number is 28, with or without the feat (the feat's part of that is F-193).
- Evidence: .smoke/live/c/p11-talents/72-brainy-stack.js, 73-brainy-l1.js
- Suspect: packs/src/talents/brainy.json rightly uses the untyped `bonus` grant; module/rules/agent.js `ruleInsight("knowledge")` folds it into `knowledgeInsight`, which module/actions/check.js rolls as one insight modifier
- Also seen (specialties): Jack-of-all-Trades' untyped Knowledge bonus too: 37 with Photographic Memory and without it (c/p11-specialties/125-jack.js).
- Fixed on claude/nifty-hopper-asl2ut (f5aed79): knowledgeInsight holds the origin's insight alone; Brainy's and Jack-of-all-Trades' untyped bonus is knowledgeBonus, an "Origin bonus" modifier that stacks with Photographic Memory's insight; smoke: b10-picks, not yet run.

### F-309 · S4 · ux · Classic sheet, Feat abilities — The feat tree icon is drawn over the count
- Core and client: v14, player
- Steps: 1. Open any agent on the Classic sheet, back page, not in edit mode.
- Expected: the heading reads "Feat abilities 0 of 7" with the tree icon beside it
- Got: the icon stands on the count's first figure, so it reads "of 7". The count runs from 1017 to 1055 px, the icon's button from 1009 to 1037. The same on two agents.
- Evidence: .smoke/live/c/p11-talents/74-classic-head.js · .smoke/live/s/p11-talents/shots/72-classic.png, 74-Tal.png
- Fixed on claude/nifty-hopper-asl2ut (0d97182): the Classic banner's feat tree icon is pinned at its right end, left of the add icon while editing; smoke: layout, not yet run.

### F-310 · S2 · rules · Armor Use, legacy abilities — Held from two classes, each class gives the full added-up stage again
- Core and client: v14, GC and player
- Steps: 1. Cnt is a Soldier 10/Counter-Terrorist 10: Armor Use II from each class. 2. Wear a Class IIA duty vest. 3. From Pat's page press both "Free armor" buttons.
- Expected: the numerals of a legacy ability from two classes are added up to one stage, p31: Armor Use IV, so +4 Defense, 1 off the armor check penalty and one free piece of Caliber IV at most, p51, p71
- Got: the stage is worked out right (IV) and then given once per class: Defense 21 to 29 (+8), an EOD suit's penalty of 6 is 4 in place of 5, and two free pieces, each with a use of its own. A Counter-Terrorist 10 over a Snoop gets the right +2, 1 and one piece. The same for the uses of Orders (Pointman 10/Tactician 10: two rows of 4 uses, so 8) and Backup (Faceman 10/Guide 10: 4 and 4). On the Abilities tab both rows still say II.
- Evidence: .smoke/live/c/p11-classesJ/05-armor2.js, 43-legacy.js, 44-legacy-pat.js
- Suspect: module/rules/feat-rules.js `heldAbilities` pushes a source with the legacy stage for each class that holds the ability
- Fixed on claude/nifty-hopper-asl2ut (a832344): a legacy ability shared by two classes comes once, from the first class (legacyOnce), with its added-up stage: one Defense bonus, one armor check cut, one free piece, one row of uses. The Abilities tab rows still show each class's own numeral; smoke: b07-bonuses, not yet run.

### F-311 · S3 · rules · Shoot First — After a surprise round, the first standard round gives no doubled dice
- Core and client: v14, player
- Steps: 1. Cnt wins a surprise round; boost a Notice check and a Reflex save. 2. Next round (the first standard one): the same.
- Expected: 2 dice for each die spent in the surprise round and in the first standard round, p71
- Got: 2 dice in the surprise round, 1 in the round after it. With no surprise round, round 1 is right. Played twice.
- Evidence: .smoke/live/c/p11-classesJ/20-sf-gc.js, 21-sf-pat.js, 41-sf-rep.js
- Suspect: module/actions/feat-rules.js `firstRound` is `round <= 1`, and the surprise round is round 1
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): the fight records its first standard round as it starts (2 after a surprise round); `firstRound()` holds through it; smoke: b06-timing, not yet run.

### F-312 · S3 · rules · Armor Use — The free piece of armor can be taken in the field
- Core and client: v14, player
- Steps: 1. New mission; the GC ends the Intel Phase. 2. As Pat press "Free armor" and pick a tactical vest.
- Expected: it comes as part of the mission gear during the Intel Phase, p71 (the Soldier's the same, p51)
- Got: the vest is there at once, in the field. SWAT's and Field Test's buttons are refused at that moment ("used only in the Intel Phase").
- Evidence: .smoke/live/c/p11-classesJ/09-endphase.js, 10-field-pat.js, r3-pat.js
- Suspect: the rule `gear` of counter-terrorist.json and soldier.json has no `intelPhase`
- Fixed on claude/nifty-hopper-asl2ut (3dce7c0): Armor Use's Free armor (Soldier, Counter-Terrorist) is an Intel Phase action; the premades' Soldier copies follow; smoke: m93-workbench, not yet run.

### F-313 · S4 · rules · Safe Attack — The miss that hits an adjacent character can't be had at any price
- Core and client: v14, GC
- Steps: 1. Cnt attacks with a firearm, error range 1–4, and rolls a 1. 2. The GC adds dice to the error one at a time, to 6.
- Expected: hitting someone beside the target costs 2 dice more, so 4, p71, p332
- Got: 1 die: dud; 2: jam; 3: broken; 4 and 5: only the chamber explosion; 6: the explosion or a hit within 30 ft. The hit on an adjacent character is never offered, since the card offers only the rows of the highest printed price the dice reach.
- Evidence: .smoke/live/c/p11-classesJ/24-err-pat.js, 25-err-gc.js, 26-err-more.js, r4-know.js; at Level 3, without the ability, r6-ctl.js
- Suspect: module/rules/combat.js `criticalMissOptions` filters by `row.dice`, not by the raised price
- Fixed on claude/nifty-hopper-asl2ut (1f4ca00): criticalMissOptions offers the rows at the highest price the dice reach, Safe Attack's raised prices included; the table's open-ended last row stays once reached; smoke: b07-bonuses, not yet run.

### F-314 · S4 · ux · Crowd Control — The GC's reminder leaves out the instructed NPCs who aren't in the fight
- Core and client: v14, GC
- Steps: 1. Fight: Cnt, Civ1. Civ2, a bystander, is on the scene but not in the tracker. 2. Cnt instructs both. 3. Next round.
- Expected: the note as the round starts names everyone who follows the instructions, p71
- Got: "Civ1 follow Cnt's instructions this round", with no Civ2, though the card named both and the flag is on both. A crowd with nobody in the tracker gets no note. The words are plural for one name.
- Evidence: .smoke/live/c/p11-classesJ/11-crowd-gc.js, 12-crowd-pat.js, 13-crowd-post.js, r2-pat.js, r4-know.js
- Suspect: module/actions/class-extras.js `crowdRoundStarts` walks only the combatants
- Fixed on claude/nifty-hopper-asl2ut (a3e70d9): the round note also reads the instructions cards of the fight, naming those not in the tracker; "follows" for one name; smoke: b12-people, not yet run.

### F-315 · S4 · ux · First Strike — The round after, without any action, is only a note
- Core and client: v14, player, default settings
- Steps: 1. Cnt uses First Strike. 2. The next round, on his turn, fire at Bodyguard from the sheet.
- Expected: he may not act in any way in that round, p72; at least a warning, as for a character whose condition allows no actions
- Got: the attack rolls, with no word. The round's two half actions are marked as spent, which shows nowhere while the half-action budget is off (the default); only a chat note says he can't act.
- Evidence: .smoke/live/c/p11-classesJ/36-strike-pat.js, 38-strike-r2.js, r2-pat.js, r3-pat.js
- Fixed on claude/nifty-hopper-asl2ut (6bdc737): First Strike marks the next round idle on the combatant (`idleRound`); the shared gate refuses every action in it, whatever the dials; smoke: b06-timing, not yet run.

### F-316 · S4 · rules · Plan of Action — A Knowledge check's error still costs 1 die
- Core and client: v14, player and GC
- Steps: 1. As Pat, Fa presses "Pricier team errors". 2. Fa rolls a Knowledge check, a 1. 3. The GC presses "Activate error" and spends 1 die.
- Expected: 1 more die to activate any error suffered by him or a teammate for the scene, p72; a Knowledge check errs on a 1, p101
- Got: 1 die does it. Skill checks (a teammate's too), contests and attacks rightly cost 2.
- Evidence: .smoke/live/c/p11-classesJ/55-plan-save.js, 57-plan-know.js, 59-know-act.js; the right ones 54-plan-pat.js, 64-cost.js
- Suspect: the rule's `errorCost` isn't read by the Knowledge check in module/actions/check.js
- Fixed on claude/nifty-hopper-asl2ut (e6add67): the Knowledge card reads the checks' errorCost and errorCostCut effects (Plan of Action's +1) for its price; smoke: b09-dice, not yet run.

### F-317 · S3 · rules · Sum Up — Intel Phase abilities used already this mission stay used
- Core and client: v14, player
- Steps: 1. In the mission's Intel Phase Cnu takes both SWAT feats and Inv uses Field Test. 2. The GC ends the phase. 3. Fa presses "Extra Intel Phase".
- Expected: abilities of the Intel Phase may be used in it, even if they were in the first one, p73
- Got: the card says "Intel Phase abilities work again", yet SWAT stays at 0/2 and Field Test at 0/1, both buttons off.
- Evidence: .smoke/live/c/p11-classesJ/80-sum2.js, 95-sum3.js
- Suspect: module/actions/sum-up.js starts a new session and gives nothing back of the uses kept per mission
- Fixed on claude/nifty-hopper-asl2ut (3dce7c0): Sum Up gives back the uses of the Intel Phase's abilities spent this mission (freshIntelPhaseUses); smoke: m127-intel-phase, not yet run.

### F-318 · S4 · rules · Sum Up — That it needs a city is said nowhere
- Core and client: v14, player
- Steps: 1. Read the ability on the Abilities tab. 2. Press "Extra Intel Phase".
- Expected: it's marked as a city ability, p73: only in a city of 10,000 people or more, p30
- Got: neither the description, the button nor the card names the city, and nothing asks. Behind the Scenes and its like say so.
- Evidence: packs/src/classes/field-analyst.json; .smoke/live/c/p11-classesJ/72-sum-pat.js
- Fixed on claude/nifty-hopper-asl2ut (3dce7c0): Sum Up's description and rule mark it a city ability (when terrain urban), refused where the map shows none; smoke: m127-intel-phase, not yet run.

### F-319 · S2 · rules · Assembly — A tank, a jet fighter or a hotel can be built out of 5 Common Items
- Core and client: v14, player
- Steps: 1. Inv (Inventor 10) has 9 Reserve Common Items. 2. As Pat press "Build from Reserve", choose Heavy Ground Vehicles, then Tank, light. 3. The same with Performance Aircraft, Security and Resources.
- Expected: any pick of Medium or smaller Size on the table, p77. A light tank is Large, p240
- Got: "Inv assembles Tank, light … in 25 minutes. Reserve Common Items spent: 5", and the tank is the agent's for the mission; a Fighter, air superiority too. Every vehicle is offered, whatever its Size. So are things with no Size at all: a 5-star hotel, a cloned body, feat training, a manhunt. At Level 3 a double-decker bus (Huge) comes out of 2 items.
- Evidence: .smoke/live/c/p11-classesJ/87-asm-set.js with 85-asm.js (out/212354999-85-asm.json), 98-asm2.js, 100-l3.js, 86-cat.js (no Size read for any of the vehicles)
- Suspect: module/apps/pack-entries.js `assemblyCatalog` reads the Size with `parseSizeName`, which knows full names only and not a vehicle's "L (2×4)" (`itemSize` in module/rules/gear-codes.js does), and `assemblyRefusal` passes an unknown Size
- Fixed on claude/nifty-hopper-asl2ut (8bf8e94): Assembly reads a vehicle's Size from its "L (2×4)" and refuses a pick with no Size that is a service or a place (Resources, lodging, detention, cover identity, legal help); smoke: m93-workbench, not yet run.

### F-320 · S3 · rules · Assembly — The armor table is split in five, and compendium folders count as gear tables
- Core and client: v14, player
- Steps: 1. As Pat press "Build from Reserve" and read the list of tables.
- Expected: the gear tables of Table 4.7, p225; armor and protective gear is one of them
- Got: armor is five tables, named only "Caliber I" to "Caliber V", so an Inventor who chooses it can build armor of one Caliber for each of the 4 tables he may ever choose. "Included Items" (the helmets and masks that come with other picks) and the four supplements ("Dragon's Fury", "Red Heat", "This Is My Gun", "This Is My Rifle", each a mix of weapon types) count as tables of their own too.
- Evidence: .smoke/live/c/p11-classesJ/85-asm.js (tables), 86-cat.js, 98-asm2.js (Caliber III)
- Suspect: `assemblyCatalog` names a table by the entry's top compendium folder; its comment takes the armor compendium to have none
- Fixed on claude/nifty-hopper-asl2ut (8bf8e94): Assembly's tables are named by the first folder that isn't a Caliber's, Grade's, the Reputation list's or a supplement's (assemblyTable): armor is one table, a supplement's weapons join their category's, included items are on none; smoke: m93-workbench, not yet run.

### F-321 · S2 · compat · Organizations, v13 — No organization can be made, opened or imported on Foundry 13
- Core and client: v13 (13.351) only, GC
- Steps: 1. Actors sidebar, Create Actor, Organization, name it, Create. Or: 2. Open the Organizations compendium and click any of its 4 entries.
- Expected: the organization's sheet opens, as on v14 (p391–397)
- Got: nothing is made and nothing opens. Creating one shows the raw error "Cannot assign to read only property 'parent' of object '#<OrganizationModel>'" as a notification; clicking a
  compendium entry gives no word at all, only the same TypeError in the console. So the whole actor type (membership, Sites, tools, intel on organizations) is out of reach on v13; agents, NPCs,
  fights and chases go on without it, hence S2 and not S1.
- Evidence: .smoke/live/c/p12-v13/08-org-ui.js, 04-org.js; .smoke/live/s/p12-v13/shots/v01-org-create.png
- Suspect: module/data-models/organization.js:101 gives the schema a field called `parent`, the name of DataModel's own read-only property. v14's `_initialize` skips a name the class or instance already
  holds; v13's (`common/abstract/data.mjs`) assigns `this[name] = value` and throws. Reading already goes round it (`parentId`, l.113), so only the field's name is in the way.
- Fixed on claude/nifty-hopper-asl2ut (4ce2a07): the field is `parentOrganization`, with migrateData moving an old `parent`; packs/src updated (needs npm run pack locally); smoke: org, not yet run.

### F-322 · S1 · compat · Conditions, v13 — On Foundry 13 nothing in the system can give a condition: no dying, stunned, prone, flat-footed or anything else
- Core and client: v13 (13.351) only, GC and player
- Steps: any of these in a fight. 1. A player presses "Drop Prone" or "Crouch" on the turn panel. 2. "Add a condition" on the agent's sheet, pick Prone. 3. A hit takes an agent from 7 wounds to −3
  and is applied. 4. A flash/bang's blast is placed and "Apply to everyone" pressed.
- Expected: the condition lands, as on v14: prone, crouched; dying and unconscious below 0 wounds; blinded, stunned, deafened for the rounds the card names
- Got: 1 and 2: nothing, no word. 3: vitality 0, wounds −3, the card "Bodyguard drops Lantern", but no status at all and not defeated: the agent goes on acting, defending and taking turns. A standard NPC that fails its Damage save ("1 failed, 0 shrugged off") isn't taken
  down either (34-pat-attack.js); with the ids patched in, the same Thug went unconscious. 4: the card says
  "Blinded for 3 rounds" and "Stunned for 6 rounds, and deafened for twice that", and the Thug has none of them. No error in any console. Only Foundry's own token HUD still gives conditions. Each was played
  twice or on two characters.
- Evidence: .smoke/live/c/p12-v13/47-pat-prone.js, 48-pat-add.js, 49-gc-kill.js, 50-gc-dying.js, 44-gc-saves.js, 45-fx.js, 46-why.js (addStatuses called by itself: no create hook, no status);
  .smoke/live/s/p12-v13/shots/v03-vera-down.png
- Suspect: module/actions/conditions.js:153 `if (!CONFIG.statusEffects[id]) return null;`. v14's `CONFIG.statusEffects` is a Proxy that also answers to ids (the comment at l.22 says so); v13's is a plain
  array, so the line refuses every id. The same read is at module/apps/FluidInitiativeApp.js:382, 387 (the turn panel lists no conditions) and module/actions/condition-tips.js:243. Core v13 looks entries up
  with `find((e) => e.id === id)`. Not in M211's list of differences. With the ids put on the array by hand on every page the conditions land; the rest of this phase was played that way, and says so.
- Fixed on claude/nifty-hopper-asl2ut (a803b15): statusConfig (foundry-compat.js) finds a status by its id on both cores, in conditions.js, condition-tips.js and the turn panel; ESLint rejects `CONFIG.statusEffects[id]`; smoke: m155-conditions, not yet run.

### F-323 · S3 · compat · Conditions in rounds, v13 — Outside a fight, and once the fight is over, they never end, however far the clock moves
- Core and client: v13 only, GC (the other side of F-292: on v14 the same conditions end at the first step of the clock). Seen with F-322 worked round on the page
- Steps: 1. No fight. Bare is stunned for 5 rounds and shaken for 10 (and blinded for 2 minutes). 2. Move the clock 6, 24, 36, 66, 126 seconds. Or: 1. In a fight a flash/bang stuns Thug 1 for 6 rounds in
  round 2. 2. End the encounter in round 7. 3. Move the clock an hour.
- Expected: 5 rounds are 30 seconds and 10 a minute (a round is 6 seconds, p81); the stun from the fight ends 6 seconds after it
- Got: after 126 seconds still stunned and shaken; the 2-minute blindness ended rightly at 126. An hour after the fight Thug 1 is still stunned and deafened. In the fight the same lengths end at the right
  count (p348).
- Evidence: .smoke/live/c/p12-v13/71-gc-clock.js, 70-gc-end.js, 72-gc-clock2.js; the fight's side that works, 55-expiry.js
- Suspect: F-292's: `CONFIG.time.roundTime` is core's 0 on both cores. foundry-compat.js `effectDue` hands it to `dueByTime` (module/rules/core-compat.js:145), where a round of 0 seconds gives no length, so
  nothing is ever due. module/actions/effect-expiry.js's own comment says the clock half covers these effects (it's F-001's fix), so on v14 too it adds nothing while the round is 0 seconds.
- Fixed on claude/nifty-hopper-asl2ut (f001dc0): F-292's fix (`CONFIG.time.roundTime` 6) gives these a length on the clock, so v13's expiry ends them, after a fight too; smoke: boot, m155-conditions, not yet run.

### F-324 · S3 · compat · Second GC, v13 — Starting or playing a conflict and ending a round are refused to a second GC, in words that say something else
- Core and client: v13 only, a second GC (role 4) while the first GC is logged in. The refusal itself is M211's known limit (a claimed GC id is never believed); this is what they see
- Steps: 1. Log in as the second GC. 2. Game Control, Conflicts, create a chase and press Start. Or pick a Strategy in a running one. 3. In a fight, press Next Turn on the round's last combatant, or Next Round.
- Expected: it works, as on v14, where the asker's role is known; or at least words that say why not and who can do it
- Got: 2: after the whole dialog is filled in, "The GC's client didn't answer. Nothing was changed; try again, or ask the GC.", said to a GC, though the first GC's client did answer, and trying again never
  helps; the console holds "Cannot read properties of null (reading 'isGM')". 3: "Only the GC, or the player whose turn it is, can end the round.", said to a GC; the round stays where it is. Conflicts twice
  (start and pick), the round three times and again later.
- Evidence: .smoke/live/c/p12-v13/91-gc2-conflict.js, 93-gc2-play.js, 97-gc2-hit3.js; what does work for them, 94-gc2-hit.js, 99b-gc2-after.js
- Suspect: foundry-compat.js `queryAsker` gives null for a claimed GC, and module/actions/conflict/run.js `runAction`/`runQueuedAction` read `user.isGM` with no check for null; documents/combat.js
  `onRoundQuery` answers false. The sender could say "only the first GC logged in can do this on Foundry 13" before asking.
- Fixed on claude/nifty-hopper-asl2ut (a26302a): askerUnheard (foundry-compat.js) spots a second GC on v13, who is told before the start dialog, a conflict action or the round's end that only the GC whose client runs the game can do it there; a conflict action from an unnamed asker is refused in words, not a TypeError; smoke: queries, not yet run.

### F-325 · S2 · rules · Serviceman — Its Suppressive Fire bonus never reaches a roll
- Core and client: v14, player and GC
- Steps: 1. Spec (Soldier 20, Serviceman, M16) lays Suppressive Fire into an empty square. 2. The GC moves Guard through it. 3. Pat answers Yes to the final attack and rolls. 4. The same final attack picked in the attack dialog, at Levels 20, 5 and 1.
- Expected: +5 (+2, +1) on the attack, p27. The action's only attack checks are those final attacks, p363
- Got: 10 +14: base attack, attribute, out of melee, final attack −4, and no Serviceman line; the same total as without the Specialty but for the proficiency. The matching bonuses of Soldier of Fortune (Autofire +5, +2, +1) and Warrior (Pummel +5, +2, +1) do count.
- Evidence: .smoke/live/c/p11-specialties/51-supp-pat.js, 52-move-gc.js, 53-supp-ans.js (the whole chain), 50-attack.js (supp20, supp5, supp1)
- Suspect: packs/src/specialties/serviceman.json's `when: {action: "suppressiveFire"}`: laying the fire rolls nothing, and the attack it opens has the action "finalAttack" (`finalFrom` "suppressiveFire"), which no `when` key reads. By the data, the Military Commander NPC has the same rule; not played
- Fixed on claude/nifty-hopper-asl2ut (5695b3d): the rule reads `finalFrom: "suppressiveFire"`, which the attack's context now carries; the Military Commander and the Team Leader premade too; needs npm run pack; smoke: b07-bonuses, not yet run.

### F-326 · S2 · bug · Playboy — The free civilians are always refused
- Core and client: v14, player
- Steps: 1. Pat opens a finished Playboy. 2. Field tab, Free civilians, Use.
- Expected: one gaggle of civilians a mission, with no die and no Request check, p26
- Got: "The compendium has no Civilians, gaggle to hand out." Nothing arrives; the use isn't spent, and each press says the same. The other free picks (Celebrity, Clergyman, Rescuer, Tribesman) arrive.
- Evidence: .smoke/live/c/p11-specialties/30-picks.js (Playboy), 120-repro-pat.js (play)
- Suspect: the entry exists but is marked `reputationOnly`, and module/rules/requested-gear.js `freePickFits` turns every such entry away, also one the rule names
- Fixed on claude/nifty-hopper-asl2ut (a30671a): the same fix as F-197 (a pick that names a Reputation entry brings it); smoke: b02-use, not yet run.

### F-327 · S2 · bug · Test Subject — Natural attack and Alternate identity have no button, so the natural attack can't be had
- Core and client: v14, player and GC
- Steps: 1. Builder: Test Subject with Fleet and Natural attack (claw); Finish. 2. Look at the Field tab, the Specialty's row on the Abilities tab, both agent sheets and the Specialty's own sheet.
- Expected: a button for each, as other Specialties' actions have, p27
- Got: none anywhere; no warning either. The natural attack's weapon is made by its action alone, so the quality gives nothing. Alternate identity can only be switched with the condition tick "In alternate identity". Run by code the two actions do work (a Caliber II claw, 1d6; the identity, with +10 to the DC to see through it).
- Evidence: .smoke/live/c/p11-specialties/120-repro-pat.js (ts), 87-ts-act.js, 89-ts-nobtn.js, 97-identity-gc.js · .smoke/live/s/p11-specialties/shots/89-field.png
- Suspect: module/sheets/AgentSheet.js `#originRows` keeps the rules whose ref starts "origin:<id>/", but a picked option's ref is "origin:<id>:<option>/…". F-277 (a cross-class ability's missing button) looks like its sister
- Fixed on claude/nifty-hopper-asl2ut (79caabc): a picked option's rules (ref origin:<id>:<option>/…) are on the Specialty's row, so its actions are buttons on both sheets and the Field tab; the row names the options picked; smoke: b02-use, not yet run.

### F-328 · S3 · bug · Builder, Origin step — The focus a Specialty names stays ticked when another Specialty is chosen
- Core and client: v14, player
- Steps: 1. New Agent, Origin step: Financier. 2. Change to Grifter, Tradesman, Outdoorsman, Hot Rodder, then Criminal. 3. Open the Skills step.
- Expected: switching takes back all the old one gave, as it does with its proficiencies, numbers and feat
- Got: Science (Economy), Science (Fabrication), Drive (Mounts and Animal-Drawn Vehicles) and Drive (Standard Ground Vehicles) stay ticked. With an archetype the step then says "More focuses and fortes are taken than earned" and doesn't name them. On a fresh build they fill the Level 1 and free focuses without a word, so the player can finish with a focus never picked. Unselecting the Specialty leaves them too.
- Evidence: .smoke/live/c/p11-specialties/04-stale.js, 02-sweep.js (left) · .smoke/live/s/p11-specialties/shots/04-stale-skills.png
- Suspect: module/apps/agent-builder/actions.js `onChooseOrigin` ticks the named focus but nothing unticks the last one's
- Fixed on claude/nifty-hopper-asl2ut (2409c5b): switching or putting back a Specialty takes back the focus it ticked (and a forte in it), unless the new origin names it too; smoke: b10-picks, not yet run.

### F-329 · S3 · rules · Test Subject, Seductive — The +4 counts on checks that don't shift disposition, and not on Slander
- Core and client: v14, player
- Steps: 1. Test Subject with Seductive, an NPC targeted. 2. Roll Streetwise/Haggle, Intimidate/Coercion and Domination, Bluff/Deception, Impress/Influence and Persuasion, Manipulate/Slander.
- Expected: +4 on checks made to shift disposition (Influence, Domination, Slander, Endorsement) and in a seduction, p452
- Got: +4 on all of them but Slander: the bonus goes by the Disposition tag, which marks checks that a disposition influences, p103
- Evidence: .smoke/live/c/p11-specialties/91-ts-more.js (Persuasion, Deception), 92-seductive.js (Haggle, Coercion, Slander)
- Suspect: packs/src/specialties/test-subject.json's `when: {tags: "DSP"}`; module/rules/npc-qualities.js gives the NPC quality the same tag
- Fixed on claude/nifty-hopper-asl2ut (8abe459): Seductive's +4 (Test Subject's rule and an NPC's quality) is for the checks made to shift disposition (disposition.js SHIFT_CHECKS), Slander included, Persuasion and the rest not; smoke: b10-picks, not yet run.

### F-330 · S4 · rules · Contract Professional, Jack-of-all-Trades — The same skill can be chosen again at a later level
- Core and client: v14, player
- Steps: 1. A Contract Professional with Notice as the first skill opens the Level 4 window. 2. Choose Notice again.
- Expected: a different skill each time, p24, p26: Notice isn't offered, or a warning
- Got: Notice is in the list, is taken, and the step is done; its maximum stays 8 and the benefit is lost. Nothing warns on the finished agent. The later class skills of Reliable (p22) take the same skill twice as well.
- Evidence: .smoke/live/c/p11-specialties/100-level4.js (same), 99-maxrank.js (twice), 125-jack.js (twice); c/p11-talents/06-gifted.js (b)
- Fixed on claude/nifty-hopper-asl2ut (2409c5b): a later maximum rank or class skill isn't offered a skill an earlier one took, and a repeat counts as a choice still to make; smoke: b10-picks, not yet run.

### F-331 · S4 · rules · Pilot, Sailor and others — The Specialty's forte can go in any focus
- Core and client: v14, player
- Steps: 1. Builder: Pilot, the Personal Aircraft focus ticked. 2. Put the Specialty's forte on Standard Ground Vehicles. 3. Finish. The same for Sailor, with Personal Watercraft and the forte on Personal Ground Vehicles.
- Expected: the forte is for the focus the Specialty gives, p26
- Got: the Skills step is done and the finished agent has no warning. The limit on the focus itself is held ("The origin grants a focus you don't hold yet"). The forte's is only a line of text on the step. Hot Rodder (forte on Personal Ground Vehicles) and Thrill-Seeker (on Standard Ground Vehicles) leave the step done too. Authority has the same limit; not played wrong.
- Evidence: .smoke/live/c/p11-specialties/08-builds2.js (Pilot), 08-builds9.js (Sailor), 08-builds10.js, 120-repro-pat.js (pilot, sail)
- Fixed on claude/nifty-hopper-asl2ut (2409c5b): a new warning (originForteLimit) while the origin's forte isn't in a focus its focus limit allows; smoke: b10-picks, not yet run.

### F-332 · S4 · rules · Student — His own skills' synergy isn't raised, and the card promises more than counts
- Core and client: v14, GC
- Steps: 1. Stu (Level 20, Student, Falsify 10) leads, then helps with, a cooperative Analysis/Authenticate check, and tutors an Appraise check. 2. He watches a directed Appraise check and makes the next one.
- Expected: each synergy bonus gained during a cooperative or directed check is 4 higher, p27, within the +5 that synergy stops at, p98
- Got: (1) "Synergy from Falsify +2" as for anyone, leading, helping and tutoring. What helpers give him is raised (1 helper: +5). (2) The cards say he "gains +6 synergy" and list +6; the sum counts +5.
- Evidence: .smoke/live/c/p11-specialties/73-student-gc.js, 74-student2-gc.js, 76-helper-gc.js; 75-next-gc.js (the +6)
- Fixed on claude/nifty-hopper-asl2ut (8abe459): Student's rise applies to the check's own synergy when leading, helping, tutoring or watching, and the group cards hold synergy to +5; smoke: b10-picks, not yet run.

### F-333 · S4 · ux · Clergyman — The religion is never asked for, and the reminder to choose it never goes
- Core and client: v14, player
- Steps: 1. Builder: Clergyman; Finish. 2. Open the Abilities tab and the Specialty's sheet.
- Expected: the player names a religion before play, p23, and the agent shows it
- Got: the step lists "Choose 1 organized religion (GC approval required)" with no field, and calls itself done. The finished agent's row says the same words twice for good, and the Specialty's sheet has no field for it.
- Evidence: .smoke/live/c/p11-specialties/02-sweep.js (Clergyman), 82-rows.js, 120-repro-pat.js (clerg)
- Fixed on claude/nifty-hopper-asl2ut (2409c5b): Clergyman's note asks for the religion (grant asks), with a field on the Origin step and the Specialty's sheet, flagged until named; smoke: b10-picks, layout, not yet run.

## Short session (2026-12-22)

A short session played live on `develop` at `a98dc037`, Foundry 14, as the GC and two players (Sam and Casey, three
agents each, the other two test players away): Start session, the Intel Phase, skill checks and a roll request, feat and
ability buttons, a fight, a vehicle chase, a seduction with a player dropping out and back, and a quick-way hack. No
page logged an error. The driver, command files and results are `.smoke/live/c/p14` and `.smoke/live/s/p14-short`.
The findings below were fixed the same day, but for those marked left, and smoke-tested on Foundry 14 on 2026-12-23: the
211 batches the changes reach (`smoke:all --changed`), with the layout batch and the centring measurement at 1×, 1.25× and
1.5× for the new End turn button and Away pills. That run was also the first in Foundry for the fixes ported on
2026-12-18. Two of their tests failed by their own setup and were mended: `m44-against` used a matcher the harness
doesn't have, and `b04-offers`' F-117 agent wasn't proficient with the sword, so it had no finesse box.

| Id | Sev | Kind | Area | Title | State |
|---|---|---|---|---|---|
| F-334 | S3 | bug | Checks, conflicts | A target left from a fight aims later checks at whoever was shot last | fixed |
| F-335 | S3 | ux | Conflicts, GC controls | End picks side A as the winner and asks nothing | fixed |
| F-336 | S3 | ux | Turn panel | No End turn, and the panel stands over the tracker's | fixed |
| F-337 | S3 | ux | Intel Phase | Every player-owned agent is counted, waited for and handed gear, at the table or not | fixed |
| F-338 | S4 | ux | Damage card | Apply on a card whose target's token is gone says to select tokens | fixed |
| F-339 | S4 | ux | Game Control | End scene runs at once, with nothing asked | fixed |
| F-340 | S4 | ux | Conflicts, quick version | A second press opens a second dialog | fixed |
| F-341 | S4 | ux | Intel Phase | Its end tells the table nothing | fixed |
| F-342 | S4 | ux | Roll request | The pop-up has a Later button, where no modal has a Cancel | fixed |
| F-343 | S4 | text | Cards and dialogs | "1 picks", "1 shots" (on a punch too), "Bianca Weller haven't rolled", "1 standard NPCs cleared" | fixed |
| F-344 | S4 | text | Conflicts | A side is named alphabetically, vehicle and all, so whoever rolls isn't first | fixed |
| F-345 | S4 | rules | Attack dialog | "Aim at" offers a Resource pick, which isn't a thing | fixed |
| F-346 | S4 | bug | Cover | A token in the scene's padding is behind total cover from one on the map | fixed |
| F-347 | S4 | ux | Check dialog | "Made to decide surprise" wraps onto two lines, its tick far to the right | fixed |
| F-348 | S4 | ux | Intel Phase, bundle | A kit's category select starts blank, with no word in it | fixed |
| F-349 | S4 | ux | Saves | A special character's failed Takedown save waits for "Apply: sprawled" | left: by design |
| F-350 | S4 | ux | Conflicts | A Lead Advantage taken a fourth time adds nothing, and nothing says so before Apply | left |
| F-351 | S4 | ux | Conflicts, quick version | The task's card is posted before "A Dramatic Conflict begins" | left |
| F-352 | S4 | ux | New conflict | A vehicle's passengers aren't put on its side | left: the GC's choice |
| F-353 | S4 | ux | Attack dialog | A player sees an NPC's Defense in the read-out and on the card | left: Alex to say |

### F-334 · S3 · bug · Checks, conflicts — A target left from a fight aims later checks at whoever was shot last
- Steps: 1. Casey shoots a Bodyguard in a fight; the GC targets Bianca for the Hitman's attack. 2. The fight ends. 3. A chase: Casey rolls Ingrid's Maneuver check, the GC the Hitman's. 4. Later, Casey rolls a quick hack's Challenges.
- Expected: a conflict's check is made against the other side, and a check with no target is aimed at no one
- Got: Casey's Drive check is "Aimed at Bodyguard", with a "Bodyguard is Neutral" tick in the dialog; the Hitman's is "Aimed at Bianca Weller", and its card offers "Shift disposition". The Computers Challenges are aimed at the Bodyguard too.
- Evidence: .smoke/live/c/p14/53-casey-roll.js, 54-gc-roll.js, 76-casey-challenge.js
- Fixed: a fight's end releases every user's targets (module/actions/wrap-up.js), and a conflict's checks are aimed only at a targeted character on the other side, else at no one (module/actions/conflict/rolls.js `aimOf`, `aimedAt: false` in module/actions/check.js); smoke: conflict, m153-turn.

### F-335 · S3 · ux · Conflicts, GC controls — End picks side A as the winner and asks nothing
- Steps: 1. A seduction in round 2, Lead 3. 2. GC controls, End.
- Expected: the GC says who wins, or no one, before the ending is posted
- Got: the unlabelled select beside End starts on side A; one press ends it as the Predator's win and posts "The Prey's disposition toward the Predator becomes Helpful".
- Evidence: .smoke/live/c/p14/71-gc-hack-quick.js; templates/apps/conflict/drawer.hbs
- Fixed: the select starts on Nobody, and End asks first, naming the winner; smoke: conflict, layout.

### F-336 · S3 · ux · Turn panel — No End turn, and the panel stands over the tracker's
- Steps: 1. A 1280×900 window. A player's turn starts and the panel opens. 2. Look for a way to end the turn.
- Expected: the turn ends from where it's played
- Got: the panel has every action but that one. The only End Turn is the Combat Tracker's, which the panel covers.
- Evidence: .smoke/live/c/p14/29-casey-turn.js, 33-casey-end.js; s/p14-short/shots/29-casey-turn.png
- Fixed: End turn on the panel's strip, beside "Acting now", for the combatant's player and the GC; smoke: m153-turn, layout. The panel still opens in the middle of the map.

### F-337 · S3 · ux · Intel Phase — Every player-owned agent is counted, waited for and handed gear, at the table or not
- Steps: 1. Twelve agents of four players; two players logged in. 2. The GC opens the Intel Phase, offers the bundle, and ends the phase.
- Expected: the phase is about the team at the table, as Start session is
- Got: "0 of 12 ready"; the vote reads "12 waiting" and can't settle; the pistol's carrier is an absent player's agent; "Not everyone is ready" lists eleven names.
- Evidence: .smoke/live/c/p14/05-gc-intel.js to 14-gc-end-phase.js
- Fixed: the ready count, the votes that settle the bundle, the default carriers and the end's question read the agents of the players logged in (`teamInPlay`, module/actions/action-dice.js), every player's agent when none is. An absent player's agent keeps its card and its vote row, marked Away; smoke: m127-intel-phase, layout.

### F-338 to F-348, in a line each
- F-338: Apply on a damage card whose target's token the GC deleted warned "Select the tokens to apply the damage to." (.smoke/live/c/p14/40 to 42). Fixed: it says the target is no longer on the scene.
- F-339: Game Control's End scene ran with no question (78-gc-wrap.js), where Start session, End Combat and End the Intel Phase ask. Fixed: it asks; the fight's wrap-up card still ends the scene at a press.
- F-340: "Quick version" pressed twice opened two dialogs (74-gc-quick2.js). Fixed: one question a conflict.
- F-341: ending the Intel Phase posted nothing (14-gc-end-phase.js). Fixed: a card tells the table.
- F-342: the roll request's pop-up had Roll and Later (18-sam-roll.js). Fixed: Later is gone; the ✕ puts it off and the card keeps its button.
- F-343: counted words that didn't agree. Fixed with the strings' "(s)" plurals; a weapon with no ammunition lists its shots only past one; "Still to roll: {names}".
- F-344: "Bianca Weller, Ingrid Ibarra, Car, sports (modern) (Prey)" named a helper first (51-casey-pick.js). Fixed: whoever rolls is first.
- F-345: the Hitman's attack on Bianca could be aimed at "Skill training" and "Medical assistance" (37-gc-cover.js). Fixed: Resource picks aren't offered.
- F-346: tokens placed in a scene's padding read as behind total cover, since core ends sight at the map's inner edge (38-gc-cover-why.js). Fixed: the map's own edges aren't walls to cover, hearing or movement.
- F-347: the surprise box was a form row among tick rows (s/p14-short/shots/15-sam-check-dialog.png). Fixed: a tick row like the others.
- F-348: a bundle kit's category select showed nothing until chosen (05-intel-gc.png). Fixed: it reads "Category".

### Left
- F-349: a failed save's consequence on a special character is a button so its player or the GC may boost the save first, and the round's end asks about cards still waiting. A standard NPC's is applied at once because it has no dice to spend.
- F-350: the book's rule (every 2 picks past the first move the Lead 1 more) is counted right, and the picker's text shows the result as it's stepped.
- F-351: the card order needs the conflict saved twice; only the in-Foundry suite would catch a break, for a cosmetic gain.
- F-352: the dialog says who starts on which side, and who rides along is the GC's call.
- F-353: whether players should see an NPC's Defense is a table rule for Alex.
