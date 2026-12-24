# Feats

PDF pages 172–211. Chapter 3 has 314 feats in 13 trees. They're all in the `feats` compendium.

## Feat anatomy

Each feat has a name, flavor text, **Prerequisites**, **Benefit** and sometimes **Special**. Only the
name, prerequisites and a functional summary of the benefit belong in data. Leave the flavor text
out (see `docs/LEGAL.md`).

**Prerequisites** combine any of: attribute scores, BAB, base Defense bonus, skill ranks, Career
Level, weapon proficiencies, and other feats.

## Trees

| Tree | PDF pages | Feats | Notes |
|---|---|---|---|
| Basic Combat | 174–178 | 43 | |
| Melee Combat | 178–182 | 28 | Stances and tricks |
| Ranged Combat | 182–185 | 27 | |
| Unarmed Combat | 185–191 | 34 | Stances and tricks. The chain is Basics → Moves → Supremacy |
| Chance | 191–193 | 17 | |
| Chase | 193–195 | 24 | Hook into Dramatic Conflicts |
| Covert | 195–198 | 26 | |
| Gear | 198–200 | 15 | Hook into the gear pick system |
| Basic Skill | 200–201 | 15 | One per skill pair, e.g. Actor, Burglar, Techie |
| Advanced Skill | 201–203 | 16 | |
| Style | 203–207 | 37 | |
| Terrain | 208–209 | 16 | |
| Tradecraft | 210–211 | 16 | |

These counts are what the parser found (`npm run parse`), cross-checked against the tree diagrams.
The diagrams list feat names in capitals, but some are merged, missing or misspelled. **The prose
headings are the source of truth for names.**

## Rules that sit outside any one feat

No single feat's description carries these, so the sheet or later milestones have to handle them:
- **Stances and tricks** (p178, p185):
  - A character is in one stance at a time, and entering one takes a half action.
  - Becoming helpless, prone or sprawled drops a character back to their normal stance, and so does
    any attack but a melee one (a Melee Combat stance) or an unarmed one (an Unarmed Combat stance).
    Prone Stance and Dueling Mastery make exceptions (p180, p190).
  - Only one trick from these feats can be in use at once, and only one Melee or Unarmed trick can
    apply to each action.
- **Numerical advantage** (p174): feats that need a "2-to-1 advantage" work only while the
  character's side physically outnumbers the opponents by that ratio.
- **Terrain** (p208): darkness isn't a terrain type and never triggers a Terrain feat.

## Where the book disagrees with itself

For each of these, the feat's own entry is followed over the tree's summary sidebar.
- Local Hero: the sidebar says Networking 4+, the entry 3+.
- "Not the Face!" and Too Ugly To Die: the sidebar leaves out the Charmer and Hard Core
  prerequisites.
- Card Shark: the sidebar gives no prerequisite, the entry Streetwise 3+.
- Vital Points Supremacy: the entry writes "Vital Point Basics/Moves", but the feats are named
  "Vital Points". The parser maps the spelling (`FEAT_ALIASES`).

## Rules that affect data and automation

- **Chains:** most combat trees run **Basics → Mastery → Supremacy**. Store each feat's tree and
  its place in the chain so the sheet can show progress.
- **Stances:** melee and unarmed feats grant stances, and only one stance can be active at a time.
  **Tricks** are extra moves the feats unlock, most of them chosen as an attack is made.
- **Lost prerequisites** (p173): the character keeps the feat but gets nothing from it until they're met again. An
  expert class whose requirements are lost keeps its numbers but loses its abilities (p67).
- **Temporary feats** can't meet prerequisites for permanent or virtual feats, or expert class requirements. One the
  character already holds gives nothing more (p173).
- **Virtual feats** pass their restrictions to every feat they qualify, and can't meet class requirements.
- How the system reads these (M31):
  - A lapsed feat still counts as held for other feats' prerequisites, since the character keeps it.
  - What a lapsed feat added (a rage's Strength, say) is gone when the others are checked.
  - Each owned feat says how it's held (permanent, temporary or virtual). Temporary and virtual feats take no feat
    choice. A temporary feat's own prerequisites still apply.
  - A virtual feat's restriction isn't applied. The sheet names it on each feat it qualifies.
- **Duplicates:** if a class grants a feat the character already has, the character picks another
  feat from the same tree.
- **Prerequisites** are stored as text in the book's shorthand, e.g. `"BAB +3, Intimidate 6,
  Improvised Weapon Basics"`. `module/rules/prerequisites.js` parses and checks them. Expert
  classes use the same format. See "Character options (M3)" in `docs/design/architecture.md`.
  - "At least N **other** X feats" is written `N X feats`. The check never counts the feat being
    checked.
  - A feat granted by name has its prerequisites waived (p173). The owned feat's "Prerequisites
    waived" box records this.

## Automation readings

What the system reads into a feat when it writes it as data (module/rules/feat-rules.js):
- "Skill checks and Knowledge checks with Bluff" (the Basic Skill feats, p200–201): the insight bonus and threat
  range go on every Bluff check; on a Knowledge check, the bonus applies when Bluff gives the synergy and is
  otherwise asked about, since a topic can belong to a skill the character has no synergy from.
- Toughness adds the base Fortitude bonus, which counts Great Fortitude's +3 (both raise the "base" bonus).
- Armor Basics brings armor's penalties toward 0, never past it. Its Defense, check and Speed penalties are the
  armor's together with the load's, since the sheet keeps only the worse of each (p220).
- "While holding a readied weapon" reads as carrying one: the system doesn't track which weapon is in hand. A
  roll that has a weapon (an attack, the Defense against one) reads that weapon instead.
- A greater feat that "replaces" a lesser one's benefit removes the lesser one's rule outright (Marksmanship
  Supremacy's ranges, Berserker Mastery's rage and +5, Martial Arts' damage under Master's Art).
- CQB Supremacy's and Sharpshooter Basics' "cover counts as ¼ less" don't add up: with both, cover drops one step.
- Cleave and Snap Shot are offered on every hit with the right weapon; the player judges whether the hit
  knocked the target out or killed it.
- Two-Shot Burst is fired in Single-Shot mode for recoil. Rock and Roll!'s 2-shot volleys use ⅔ of the shots,
  and its "volleys up to half the shots left" is the usual limit on half again as many shots.
- This… is my Boom Stick! raises the DC of every Damage save and Fortitude save the shotgun's hit calls for:
  takedown, massive damage and the subdual threshold included.
- Bombard's and Guided Weapon Basics' "roll deviation twice" rolls both and lets the attacker keep either.
- Dueling Basics' +1 dodge against everyone and its +2 against one opponent are actions from the sheet, once a round
  between them; the opponent is the one the user targets (M62).
- "For 1 full round" lasts until the character's Initiative Count comes round again, as an Anticipate does (p356).
- Martial Arts' attribute works as the difference: another attribute's modifier minus Strength's on unarmed
  attacks and damage, or Strength's minus Dexterity's on Defense and Initiative. Master's Art asks for the same
  attribute again and adds it on top.
- Attribute increases from feats (Boxing, Kicking, Spirit and Wrestling Supremacy) raise the score as a rage
  does, so they don't change skill points already spent.
- Every Berserker feat's rages come from one count per session (the starting action dice).
- Grapple tricks are picked in place of a grapple benefit (p178), and since M110 each does what it says: Death Grip
  and Back Breaker open a Coup de Grace on the opponent pinned (Back Breaker's free), Breathtaking Hold suffocates
  them until the pin ends, Sleeper Hold's save grows by 1 each round in a row, Bone Grind takes a temporary Str or
  Dex point, Joint Lock costs −4 on the opponent's grapple checks against the holder, and a pinned Head Butt hits
  the grappler.
  Clobber is the exception: it's picked as the Grapple action's trick in the attack dialog, before the check, since
  its penalty is on the check (M90).
- Tricks on Trip, Bull Rush, Threaten and Feint are picked as the maneuver starts, and do what they say when it's
  resolved (M64): Body Slam, Hip Toss, Double Hurl, Sweep, Torpedo, Fake Out and One Warning. Body Slam's "may become
  sprawled" is chosen by picking the trick, before the roll. One Warning's "uninjured target" is the player's to
  judge, as Threaten's "injured" is: the system doesn't track who hurt whom. Pummel's tricks stay reminders. Moves
  before an attack (Roll, Leap, Spear Charge, Driving Punch) are the player's own.
- CQB Mastery's and CQB Supremacy's Threaten riders read the weapons the character holds ready as the contest is
  resolved. Fake Out's +2 is a plain Defense bonus, so it adds to a dodge bonus.
- An opponent "dropped to 0 or fewer wound points" (Stone Cold, Glint of Madness) is a special character whose wounds
  a hit takes from above 0 to 0 or less, or a standard character the hit knocks out or kills, since standard
  characters have no wound points (M65). Glint of Madness's free Threaten is a reaction on the attack card once its
  damage card drops the opponent (M138); it goes at another opponent the player targets.
- "Counts as armed with a deadly weapon for Intimidate checks" (Martial Arts, a Berserker Mastery rage) counts as
  armed, as Stone Cold's wording does: no table tells a deadly weapon from another.
- Cheap Shot add-ons: Submission Basics doubles the trick's penalty (−4, or −20 ft.), and Crippling Strike's −1 or
  −5 ft. comes on top, undoubled, since it's the feat's own. With Submission Supremacy each Cheap Shot this scene
  takes a different weakness; one successful Fortitude save shakes them all off, at the DC the latest leaves.
- Undermine's rounds count the taunter's Style feats, and its penalty is their Cha modifier (none below +1); the
  target still can't spend action dice.
- Atemi's attribute is picked by whoever applies the hit, for the attacker. Its point lasts the scene and is never
  taken below half the score before any Atemi, rounded up.
- Autofire Mastery's +2 and Brawling Supremacy's final attack are worked out from the attack cards: a boost that
  turns a hit into a miss takes them back.
- Pushes move the target a square straight away from the attacker as the hit is applied. Hurricane Kick pushes each
  opponent once a round, so its hits are applied after the last kick. Moves after an attack are card buttons, and
  the player picks the square unless it's the target's far side (M62).
- Stances that limit movement stop a player's token at their limit in combat: Side and Stalking 20 ft., Power
  10 ft., Striking 5 ft., Rooted not at all.
- Gorgeous, The Look and Simply Irresistible: each greater feat's synergies and penalties replace the lesser
  ones'; the Charisma increases are attribute rises, not "modifiers", and add up.
- Trademark Gear's "another +1 morale (+2 in total)" is a +2 morale bonus with the named item, since morale
  bonuses don't add up; its damage applies by the weapon's name, its skill checks are asked about.
- Favored Gear's "at the start of each session" (M92) is when the GC starts the session. "Lose access to the item"
  sets it aside for the rest of the mission, as if not carried (no attacks, checks, rules or armor DR with it), and later sessions of that mission don't ask again. The dice
  for an item below the Caliber are held apart for the session. "Boost skill checks … using that specific piece of
  favored gear" is a check whose dialog's Made with picks it; an attack isn't a skill check, so an attack with the item only
  spends them on a threat.
- Clean and Polished's "leaves your person" (M92) is the item no longer marked carried. Its clock is the game clock,
  and the hour of cleaning isn't charged to it.
- Mother Hen's "while you're in contact with it" (M92) is a Possession marked carried. "The damage inflicted" is the
  damage before the item's save, which is the save's DC; the item then saves against what's left.
- The Dice are Hot's "no result cap" raises the Gambling cap by 100.
- Fortune Favors the Bold steps the agent's action die up (a d12 stays a d12; the 2 d6 are left to the table).
- Contacts feats leave the contact to the Dossier: the contact item records it was gained from a feat and is
  favored by it, which halves the summon time and narrows the error range. A later Networking contact takes the
  feat's theme on its sheet, which is where the GC's approval comes in, and enters play as an associate while the
  agent holds the feat (M67).
- "Always considered readied" (Knife Basics, Steel Rain) lets the weapon attack from where it's carried, without a
  draw; it stays stowed. Knife Basics covers the KN weapon type and the throwing knife. Steel Rain's "no blast
  increment" is the thrown and bow types (TW, BW), which leaves out grenades and thrown bombs (M67).
- Battle Hardened's "only −1" is +3 against the suppressed status's −4. Cover Fire's and Suppressive Fire's own
  penalty is that status (p358, p363).
- Lucky Break, Peculiar Dodge and Misfortune are buttons on the attack card (M110): the hit misses, an odd die makes it
  miss, or the threat is given up and the target (or the GC, for a special NPC) discards a die. Lucky Break on a skill
  check aimed at its holder is a button on that card too (M138), while the check has a DC and succeeded by 1 or less. Jinx (M126) is offered as its holder activates an opponent's error, for 1 die less.
- Black Cat (M68) curses the opponents the player targets, up to the Chance feats held, and the system applies the
  2 more error range to all their checks, attacks and Knowledge checks included, until the scene ends. Whether they're
  in sight is the GC's call. "No more than 1 Black Cat" spares a target someone else has cursed; the same character's
  curse is renewed. Tough Luck's dearer threats ride on the curse, so they end with it.
- All or Nothing's "even if the result would normally be a success" lets the opponent activate a roll in the error
  range on a success; activated, the check fails or the attack misses.
- Well-Rounded's "each time you spend action dice to boost" lifts the cap 10 for every boost, to 60 at most.
- Moves before an attack (Roll, Leap, Driving Punch, Spear Charge, Shadow Walk; M69) are the trick's, so they don't
  use the round's movement. "At least 10 ft. of that movement toward the target" reads as ending 10 ft. nearer it.
  Cleave Supremacy's 5 ft. does count toward the round's Speed, as it says.
- Closed Stance's DR 2 and Sticky Fingers' DR 5 (M69) add to the character's own DR against that attacker, and the
  better of the two counts. Sharing a square is read from the tokens.
- Whirling Stance (M69) compares career levels; an NPC's is its Threat Level (p454).
- Striking Stance's "moves into a square adjacent to you" (M69) is a move the character makes ending beside the
  holder, from a square that wasn't. A push or a shift doesn't count.
- Perfect Skill Mastery's "may not re-roll a critical failure" refuses a roll in the error range, since the opponent
  may still make it one. Meticulous' "even if the result is an error" re-rolls one, activated or not; the opponent's
  dice stay spent. Either re-roll replaces the roll, so its boosts and activations go too.
- Photographic Memory's and Card Shark's "active checks" make a Knowledge check boostable with action dice.
- Advanced, Grand and Perfect Skill Mastery, Mark of a Professional and Practice Makes Perfect each ask which
  Basic Skill feat they cover, rather than which earlier feat in the chain: the player picks the same one again.
  Their prerequisites check it (M66): Advanced Skill Mastery and False Start need that Basic Skill feat, and the
  later feats the earlier one picked for it, as Master's Art needs Martial Arts' attribute. Until a choice is made,
  as in the builder's list, any such feat meets them.
  The masteries' insight bonuses replace the lesser ones (insight bonuses don't add up) and their threat ranges add.
- Practice Makes Perfect's "natural roll under 10 counts as 10" changes the result only: a 10 that wasn't rolled
  never makes a threat.
- Unfair Advantage's +1 to an insight bonus is a box on the check, since a check doesn't know which bonuses
  among its own are insight.
- Breaking Points' and Hold Out's "pick any Strategy" opens every Strategy of the role in brainwashing and
  interrogation; their Lead moves 1 in the holder's favor (Predator lower, Prey higher), as Jackrabbit Start's
  and Relentless Pursuit's move it 2 in chases and manhunts.
- Dash's 5 × Speed Run is a quarter more than the usual 4 × (so 3¾ × in full armor).
- Maneuvering room counted roomier "for you" (Dash, Lane Dancer, Mount Up, Wave Runner, Wind Rider) is the feats'
  `roomEase` effect: the chase keeps its one room, and the holder's role reads it a grade easier (tight as close,
  close as open) for its top MPH bonus and its Crisis DC (`roomFor` in `module/rules/conflicts.js`; `withRoomEase` in
  `module/actions/conflict/setup.js` works out which roles hold such a feat). The other side reads the room as it is.
- Bail Out!'s "attempt the Long Gone strategy at any time" (M76) opens Long Gone whatever the Prey's ratings. The crash
  comes only when the feat was needed to choose it; a Prey who meets Long Gone's ratings anyway doesn't crash. "The end
  of the current Conflict round" is when the GC moves on to the next round, or the chase's end that round.
- One Hand on the Wheel's "operating a vehicle with only one hand" (M76) drops the Hands-On tag from the Maneuver
  checks that drive a vehicle or ride a mount, so the one-hand box costs nothing. A Maneuver check on foot isn't one.
  Its free Maneuver checks (M108) are an asked box on every Maneuver check, foot included, as many a scene as the Chase
  feats held.
- Defensive Driving's "force 1 opponent to suffer the effects of a Crisis Advantage" (M108) is a lone Crisis check for
  the opponent between rounds, settled as any Crisis: failing it in a chase crashes them and ends the chase. Offensive
  Driving's ignored Crisis counts as passed.
- Baby It's "until the end of the current scene" (M108) holds the result's harm off the vehicle until the scene count
  moves on. The damage the hit passed on to anyone aboard goes with it and isn't dealt again.
- Mount Up's "Defense ... become equal to your own" (M76) compares the mount's Defense, with the rider's Dex while it
  moves and its Ratings against the attacker, to the rider's own Defense against the same attack (so a laser ignores
  their dodge bonus), and keeps the higher. A mount's Reflex save stays the GC's, since the system rolls none for a
  vehicle.
- Simulator Jockey's "you may take the Regroup action while operating a drone" (M76) lifts the drone quality's own bar
  (p294): the driver of a vehicle with the drone quality can't Regroup without the feat.
- Terrain trainings read the terrain a Region or the scene names (M22). They ask whether the character is in their
  terrain only where neither names one, the GC has turned that reading off, or the character has no token.
- A Terrain Training's −2 to opponents determining surprise against an ambush planned in its terrain lowers the
  Ambush check's DC by 2, since the GC sets that DC from the targets' Notice/Awareness or Search/Perception.
- Ambush Supremacy readies "a 1-hour ambush in 1 minute", but p170 has no 1-hour ambush: the slow 10-minute
  ambush, the longest, is the one rushed. Ambush Mastery's synergy from Sense Motive needs no rule, since Sense
  Motive is already on the Ambush check's synergy list and only the best synergy counts (p94).
- Ambush Basics' CrossCheck tag also reaches a cooperative Ambush check whose helper has the feat: the leader's
  dialog offers the Cross-Check.
- Spider Mastery's and Supremacy's climbing speeds (M70) go on the Climb card beside the check's own ¼ Speed (½ on a
  critical success); the better counts. Going across stays at the check's speed, since the feats name only up and
  down.
- Spider Supremacy's "when you possess a climbing kit" and Equilibrium Mastery's "narrow or uneven surface" are boxes
  on the check (M70): one box takes the DC down 5 and the error range down 1 together.
- Arctic Training's "Acrobatics/Climb checks to retain your footing" has no such check: the box shows on
  Acrobatics/Balance and Athletics/Climb, whichever keeps the footing (M70).
- Jungle Training's "any non-urban terrain" holds wherever the map names another terrain, and is asked where it names
  none (M70).
- Each Terrain Training's +2 insight "with checks made to navigate" is a box on Knowledge checks in its terrain, as
  Overland Shortcut's navigation is a Knowledge check (M70).
- A Terrain feat's overland speed goes on a Forced March's card, the only place overland travel is worked out
  (M70). Aquatic and Urban Training name no overland speed, and Table 2.22 has no column for those terrains.
- Dash's "running jumps go 25% farther (rounded up)" counts after Wuxia's percent and before the height limit (M70).
- Equilibrium Supremacy's "move through squares adjacent to or occupied by opponents" lets a player's move pass any
  opponent, the M69 lead-in moves too (M70).
- "Request" (M71) is gaining gear as mission gear, the team pick, a Request check or a Reputation pick, as p225's
  example says Kevin "requests" his M16. Possessions, mission bundles and an origin's gear aren't requested, and nor
  is what comes with a requested item: only the item itself gains.
- "The number of shots you gain is doubled" (Guided Weapon Basics, Rock and Roll!, Style Over Caliber; M71) doubles
  the reloads the ammo code supplies, which p225 counts as the magazines: a 15M4 pistol comes with 8. Ammunition
  bought as more stockpiles doubles its reloads too, once it's loaded into the weapon its kind is read from. Two such
  feats on one weapon double it once. "A pistol" is a Handgun-proficiency weapon, as Style Over Caliber's other
  rules read it, and "may be used in Autofire mode" is a weapon with the Full Auto fire mode, after its upgrades.
- Grenade Basics' extra grenade (M71) is for hand grenades (the HG hurled weapons). Molotovs and pipe bombs aren't
  grenades, and a grenade launcher's grenades are its ammunition stockpiles.
- Bug Basics' "range increment of each bug you plant" (M71) is every bug the character holds, whatever its source.
- Superior Documentation's +1 Power Rating (M71) is kept beside the printed one, so the cover's own notes still print
  the old Lifestyle and DC; the Power Rating the system reads is the higher.
- Well-Rounded's ranks 1–3 and Talented's paired ranks (M72) count the ranks bought from the Career Level the feat was
  taken at (F-196): a feat records it as it's added to an agent (`flags.<system>.takenAt`, 0 for one taken as the agent
  was made). One held from before that was kept counts every rank held. Talented's pair gives ranks for those bought,
  not for those it gave. The same level settles "Career level 1 only" (F-134).
- I Can Swim (M72) banks only the latest level's points: an earlier level's had to be spent before the next level, so
  points left there are a warning, not a bank. Training's bonus points, which no level owns, may be banked too.
- Plausible Deniability's "1 additional skill point per level" (M72) is a point per Illuminatus level, as Field of
  Expertise's is per Virtuoso level. Both pay a point of the skill's cost, so a cross-class rank takes 2.
- Candidate's "you choose which of them rise" (M72) is a choice among the attributes tied for the lowest; a choice
  that isn't tied falls back to the first in sheet order. An origin's "lowest" and "highest" choice reads the same.
- Personal Stash's "while in your home" (M71) is a box on the Gear check; its once-a-session free check is a second
  box, so a Common Item is still spent when only the bonus applies.
- Improvised Weapon Mastery's "choose the improvised weapon type found" (M71) offers every type on Table 5.12,
  whatever the result, since a search always finds something outside a barren place. Its free search is taken by
  itself in a started combat, the only place "once per combat" counts.
- Signature Gear's "a critical failure can't destroy the item" (M71) reaches the Repair check, the only critical
  failure the system lets destroy an item. The item is the one whose name holds the feat's pick.
- A berserker rage's "exhausted for a number of minutes equal to the number of rounds you were enraged" (M73) is
  gained as the condition is: a rage that ends while fatigued leaves the character exhausted, and one that ends while
  exhausted knocks them out (p343). Berserker Supremacy's fatigue lasts the same minutes. The rounds are counted
  however the rage ends, by the scene's end too.
- Guts' "ignore all fatigued condition penalties" (M73) is the −2 Str and Dex and the −3 fluid Initiative. Not being
  able to Run is a limit, not a penalty, so it stays.
- "When your Initiative Count begins" (Darting Weapon, Follow-Up Shot, Two-Hit Combo, Two-Weapon Basics; M74) is the
  character's own count in a started fight; out of one, the button works any time. "For 1 full round" lasts until
  the count comes round again in a later round, as elsewhere, so the −2 covers the rest of this round and the start of
  the next. "A firearm or heavy weapon" (Follow-Up Shot) is any weapon the system attacks with as a firearm.
- Two-Weapon Basics' "two different 1-handed weapons" (M74) is two 1-handed weapons held ready, of any kind; two
  knives count. "Attacked with fewer times this round" counts the round's attacks with each, final attacks included.
- Contempt's "once per round" (M74) is a second limit beside its uses per combat, and the target is the one the user
  aims at when the button is pressed. Surge of Speed's "once per round" is a limit the feat's uses and Tempo's extra
  uses share. Outside a fight neither counts a round.
- Hurricane Kick's "split among adjacent opponents however you like" (M74) goes to the opponents the user targets that
  stand within the kicker's reach; the first target takes at least 1 kick. The kicks' attack bonus is the first's.
  "Once per round" needs no count of its own, since the trick takes a full action.
- Black Palm's "until they heal all its damage" (M74) is its Con damage and the drained levels a character has: while
  either is left after a Black Palm, another can't poison them. Its primary onset is instant, so a special
  character's save comes at once; a standard character's is rolled for them, as other contagions' are.
- Vitalize's "make an unarmed Standard Attack against that teammate" (M74) is aimed at a token on the attacker's side;
  at anyone else the dialog stops a player, and warns the GC. Its once a scene is counted per teammate, by the
  attacker.
- Shatter Weapon's "the weapon an adjacent opponent just used to attack you" (M74) is the weapon on the attack card,
  whose attacker stood within 5 ft. The Smash check lists the attacker's items, and the player picks the weapon.
- Dueling Basics' "up to 5 ft. beyond your Reach" (M74) is measured edge to edge on the map, as Reach is (p329). The
  box is offered only when the target stands past Reach, and its use is spent only when ticked.
- "Within your line of sight" (Containment Supremacy, Horde Supremacy, Tac-Squad Supremacy; M75) is no wall that
  blocks sight between the holder's token and the opponent's, the holder not blinded. Containment Supremacy's half
  Speed counts in the moves the system charges and limits; Horde Supremacy's half rise is the count's whole rise as
  the round ends (or as Stratagem raises it at a fight's start), rounded down. Both still need the 2-to-1 advantage
  the map shows.
- Night Training's "visual range penalties for dawn, dusk, and night" (M75) are Table 5.14's visual increment
  changes for dim and faint light, −30 and −60 ft., which become −15 and −30. Pitch black has no number to halve.
  "Never considered blinded when targeting any character within 10 ft." takes away blinded's +8 Defense, an
  invisible target's, and pitch black's, for attacks at a target within 10 ft.; a deafened character loses it.
- Wind Rider's "Notice check penalty due to visual range" (M75) is the −2 an increment past the first on Notice
  checks aimed at someone, which becomes −1 an increment. Search checks and the hearing side keep theirs.
- Firefighter Training's "visual range penalty due to smoke" (M75) is the smoke cloud's visual increment change
  (−10, −20 or −40 ft.), halved; a scene's fog isn't smoke and stays whole. Its half stress from fire is fire's
  equal share of the vitality and wounds lost (p339), rounded down.
- The Marks' "starting disposition toward you ... worsens by 2 grades" (M77) counts the NPC's own feat items in the
  Mark's tree: 2 or more Ranged, Unarmed or Melee Combat feats start it 2 grades below Neutral toward the holder. A
  friendlier start (Professional Courtesy, Hacker Culture) counts against it. Agents have no dispositions (p459).
- Threaten's "lost 5 or more vitality points, or 1 or more wound points, to one of his attacks" (p363, M77) is counted
  per hit, in the fight it came in, from the damage card or an area attack's card. A standard character, who has
  neither, counts once a hit deals it 5 or more damage. Glint of Madness's "an opponent you have not injured" lifts
  only the hurt; the opponent must still be within CQB Range. CQB Mastery's "uninjured target" lifts it while a
  ranged weapon is readied, and One Warning's only for a Threaten made with the trick.
- Silver Tongue's "each time you win a seduction Conflict" (M77) is the holder's side winning, whatever its role: the
  GC's change deals each character on the losing side 1 temporary Wisdom damage, never taking it below 6.
- Armor Basics' partial "Notice/Search DC increases by 4" (M78) raises the DC to spot worn partial armor hidden under
  clothes or disguised as clothing (p227). Armor Mastery gives it when its added type is partial, and Armor Supremacy
  always, since it grants Basics with every type.
- Explosive Basics' "Reflex saves made to avoid damage from mines and other explosives you place" (M78) are those
  against a charge, mine or bomb the holder set; one that goes off on whoever carries it isn't placed.
- Traceless' "if you're no longer present" (M78) is any Tracking check aimed at the holder: following a trail means
  they've gone. Its DC is the one the tables or the roller set, plus the holder's Covert feats.
- Tracking Basics' "conditions he possessed when he made the trail" (M78) reads the quarry as the check is made, which
  the GC corrects when the trail is old.
- Zeroed's "resulting in a threat or critical success" (M78) is a threat rolled on a check that doesn't fail, or a
  critical success; the card says which way it went.

## Class ability readings

- Rugged, Brilliant and Perceptive raise the score as grants do, so a higher Int counts for every level's skill
  points, not only those after it was gained.
- Intense Study's feats count as bonus feats, which the old table didn't.
- A Bonus Feat's feats come from its two trees (M66). The player doesn't say which feat fills it: the system fits the
  feats held to the picks, and warns only when a feat past the free choices fits none. Intense Study's "career
  level counts as up to 2 higher" reads 2 higher, for one feat a pick; a feat met only that way fills that pick.
- Menus' Skill Mastery and Pointman's Cross-Class Ability are picked but applied by hand. Weapon Specialist's
  proficiencies are picked on the class sheet (M80), 1 and 1 more for each "Another proficiency" option, and its
  options read the weapon's proficiency from then on; until one is picked, none of them applies.
- Fight On, Networks and Crash Course choose anew each time they're gained: a feat counts toward the
  allowance, and 2 proficiencies or 2 Drive focuses go to their pools.
- One in a Million's skill check, attack and Fortitude save share one use a session; the save is a box in its
  dialog (M68).
- Safe Attack's "make one of your attacks hit anyone other than your intended target" is the critical miss rows that
  hit someone adjacent or nearby: each costs 2 more dice (M68).
- Meticulous' re-roll is asked with its key skill box, since the key skill isn't stored, and the card offers it on a
  check rolled with the box ticked (M68).
- An ability that grants a skill mastery "(Hustler)" grants the feat with that choice made, prerequisites waived
  (CSI, Glib Explanation, Statesman). Glib Explanation's and Statesman's extension of the Basic Skill feat to another
  skill (M66) gives that skill everything the feat, and each Skill Mastery feat chosen for it, gives its own skills:
  insight, threat range and the rest. Without the Basic Skill feat itself, only the masteries' parts apply.
- The expert classes' temporary feats (SWAT, Art of War, Outrider, Any Time, Any Place, Renaissance Man) count
  toward the temporary feat allowance as Smooth Operator and Black Hat do.
- An NPC's class ability works at the stage its quality names (Evasion II), and its Threat Level stands in for
  the class level in formulas (All Over the World's class level + 20).
- Silent Rush's +10 ft. Speed "while you move through terrain covered by one of your Terrain feats" (M70) holds only
  for the part of a move through covered terrain: each square the move enters uses its share of the Speed there, so
  a move partly through covered terrain goes at a Speed between the two (`blendedSpeed`). Off a square grid it reads
  the terrain where the token stands, and only where the GC lets the map say the terrain. Night Training,
  Firefighter Training and Wind Rider name no terrain.
- Woodcraft's +1 (M70) goes on each insight bonus a Terrain feat gives, since insight bonuses don't add up. NPCs'
  Terrain feats aren't raised.
- Trail Signs (M70) waives the +2 error range Tracking's text sets for following faster than ½ the Speed (p169), up
  to the full Speed. The Tracking table gains a pace group for it, which Table 2.48 leaves to the text.
- Overland Shortcut's "your team" travels a grade easier on the Guide's own Forced March card; the GC applies it to
  the rest (M70).
- Procure's "Reserve gear picks arrive in half the standard delivery time (rounded up)" (M71) halves the time a Site
  already halved, rounding up each time. A Request for money isn't a pick, so it isn't halved.
- Mental Leap's exhaustion (M73) counts the rounds the boost lasted, so ending it in round 3 exhausts for 6 rounds.
  Its "free action during your Initiative Count" holds only in a fight.
- Hard-Wired's "ability damage, stress, or the fatigued condition" and Tunnel Vision's "attribute and stress damage"
  (M73) read attribute damage as temporary and permanent damage alike, and stress as the shaken numerals stress
  brings (p333). Both still count exhaustion, injuries and other conditions. Tunnel Vision's fatigue is off
  Strength for recoil too.
- Must Complete the Mission's "do not fall unconscious when reduced to 0 or fewer wound points" (M73) holds while
  dying and after being stabilized.
- Tempo's teammate "who can see or hear you" (M74) is a combatant on the Tactician's side the player picks. Since M75
  the list offers only those the map shows can see or hear the Tactician. The extra action spent on a final attack
  from Level 9 gives no extra half action besides.
- A teammate "who can see or hear you" (Stratagem, Ten Against Ten Thousand, Generous, Tempo; M75) is one whose token
  can see or hear the holder's, as docs/rules/combat.md reads sight and hearing. Generous asks it of the teammate
  who rolled, when the button is offered and pressed rather than when the roll was made. Ten Against Ten Thousand's
  "never outnumbered" still covers the whole side, since the numerical advantage is counted for a side, not a person.
- Vehicle Familiarity's pick (M76) is any vehicle or mount in play, taken from a button and kept for the mission; a
  new mission asks again. The hours a mission gear vehicle needs at the controls first are counted on the game clock
  (M126); a Lifestyle or Favored Gear vehicle, which needs none, is the player's to say. The
  vehicle's +1 to +5 to Defense and Damage saves holds wherever the Wheelman is, and the best bonus counts when
  several are familiar with it. The bonus to repairing or healing it stays a box, since a repair check doesn't name a
  vehicle. Soup Her Up's "any vehicle with which you're familiar" is the vehicles picked this way, and its cap "to
  all familiar vehicles" counts only the improvements on those, so a car from an earlier mission holds none of it.
- Rough Riding's "considered to have the off-road quality" (M76) reads Table 4.76's off-road column, and the speeds it
  sets, while the character drives: the Scout's personal, standard and heavy ground vehicles, and the Wheelman's
  mounts and animal-drawn vehicles too. A tracked vehicle keeps its own column.
- Hostile Negotiator's "substitute your Intimidate skill bonus" (M77) is a box on Manipulate and Networking checks
  against a target Neutral or worse toward the Counter-Terrorist, asked when no NPC is targeted. The check takes the
  best Intimidate bonus in place of its own with the attribute chosen.
- Favor for a Favor's "bribe honorable characters without penalty" (M77) is a box on Bribe checks that waives the
  DC +15, the +2 error range and the disposition a failure costs (p165). It spends a use only when the target is
  honorable already; one the GC makes honorable on the card later takes the penalty.
- Follow My Lead's "present with a teammate who's in disguise" (M77) reads as the Faceman seeing or hearing the
  teammate making the Falsify/Disguise check. Cleaning Crew's teammates "within 30 ft." are measured between the
  tokens. Without both tokens on the scene, neither counts, and the GC adds it.
- Security Detail's bodyguards (M77) start Supportive toward the Politico and Friendly toward each agent a player
  owns.
- Stash It's and Wired for Sound's "even a successful inspection ... fails to find this object unless the inspector
  also scores a threat" (M78) is the search's own threat, or a critical success; Sleight of Hand/Conceal Item is the
  system's Stash Item (Person) check. Wired for Sound moves the object to the character it's hidden on.
- Big Brother's feed bonus (M78) is a box, since the system doesn't know which checks go through the feed.
- Nest's "at least 1/2 cover" (M78) is the player's to tick: the Hide check doesn't read the map's cover.
- Master Key's "for the purpose of determining skill and Request check DCs" (M78) reaches the Decipher DC of an
  encrypted signal (5 × its Power Rating) and the Request DCs of codes and software. A code's own Decipher DC is the
  lowest Mathematics result, and software's build DC is its complexity, so neither reads a Power Rating.
- All Over the World's and its kin's "only the lowest possible positive result" (M79) counts the rescued result as the
  DC, so whatever reads how far a check got past its DC finds nothing more. "Your opponent's check result" is a
  contest's or a Dramatic Conflict round's other side: the loser who failed without an error wins anyway when the
  winner's result is no higher than the class levels + 20, with no margin and no critical, so a conflict round gives
  1 Advantage and no shift. An opposed check settled outside a contest or a conflict reads the opposing result as its
  DC already.
- "Put Your Backs Into It!" (p74, M79) covers only Athletics/Power Lifting and Athletics/Forced March checks, as its
  text says; the system had it on every Athletics check. It names no opposing result and no grades, so it never wins
  a contest or a conflict round anyway, and beside All Over the World on the same check the higher of the two holds
  (they're different abilities, so their levels don't add). Its teammate
  half, making the same check beside an adjacent teammate, is the GC's.
- Long Con's "set your result to the check's DC + 1" (M79) in a conflict round's opposed check is the other side's
  result + 1, set when the round is settled; when both sides set theirs, both stand as rolled. Its uses are counted
  per Complex Task and per Dramatic Conflict apart.
- Behind Closed Doors' "you complete 2 Challenges instead of 1" (M79) is 1 more Challenge than the success would
  complete, so a critical success completes 3. Its box outside a conflict still asks whether the check is opposed. In
  a conflict its own box widens only the error range, and "successful" is winning the round.
- Persistent's "take 10 with a number of Challenges" (M79) lets those Challenges take 10 even when the check's own
  entry doesn't allow it; the rest of what keeps a check from taking 10 still does. The die is rolled from the task's
  card before its first Challenge; pressure checks aren't Challenges.
- The Notebook's "reduce the number of Challenges remaining" (M107) cuts the task's target, so a later critical failure
  still takes Challenges back from what's done. It's used from the task card by whoever rolls the task, once a task.
- All According to Plan's "substitute your Intelligence" (M107) is offered as each check's Int choice in the dialog. The
  check then reads as Int-based for other rules, such as Bright Idea's.
- Traceless' "Complex Analysis Task undertaken to examine your actions" (M79) is a task card on an Analysis check
  whose "Examining" is the holder, as the GC sets it.
- Behind the Scenes' "1 Request check with a DC of 20 or less" (M79) is the Request's DC as the system works it out,
  after a code's lower Power Rating. Money has no DC, and costs no dice anyway, so it spends no use.
- Protect the Package's cargo (M80) is a character or animal on the scene; "within 15 ft." is measured between the
  tokens, and a cargo without a token there gains nothing. "Before cover and other effects" is the sheet's Reflex save
  and Defense. Its Initiative Count rises whenever a count in the fight changes, or a token in it moves, and leaves
  it lower.
- Take the Hit's "adjacent" (M80) is a token beside the target's, and the hit is offered until its damage is rolled.
  The Transporter takes the hit whatever their own Defense, and the two tokens trade places. Each Transporter gets
  one save an attack: a failed save can't be tried again on the same hit.
- You Better Think Again's "take a Stand Off action ... (thus canceling the attack)" (M80) makes no Reflex save: the
  attack is cancelled outright, and the action die is waived. The Stand Off's other cost, 5 off the Initiative Count
  (p361), isn't waived (F-298).
- Weapon Specialist's Killer Instinct (M80) counts a hurled melee weapon's attack as ranged, so it too needs CQB Range.
- Horde Basics' "any attack that hits this cover is ignored" (M80) holds when the side's cover is all the cover the
  attack met; beside a wall or a hostage, the GC rolls which cover was hit (p347).
- Armor Mastery's +1 Defense (M80) counts only in the types chosen with Armor Basics and Armor Mastery, as the book
  says; the system gave it in any armor. Its "may not be targeted with a Coup de Grace unless you're helpless" bars
  Curb Stomp's sprawled target; a helpless wearer is still open to one.
- Bludgeon's "when converting lethal damage to subdual damage, you may also convert sneak attack damage" (M83) keeps
  the dice on a lethal attack converted to subdual, as subdual damage. Subdual converted to lethal loses them, as p341
  says of any converted attack.
- Ranged Sneak Attack's "a number of range increments equal to your class level" (M83) counts the increment the target
  stands in, with a 2-handed firearm or a hurled weapon, past CQB Range.
- Snake Strike's "once per opponent per combat" (M83) is spent on the opponent when the free Feint is settled, won or
  lost. Feint's own "once a round against a target it beat" still holds.
- Tricky's "misses you by 5 or more" (M83) is an attack card that falls 5 or more short of the Intruder's Defense; the
  Tire is the Intruder's free maneuver, made with Acrobatics (Dex).
- Open Stance's "an opponent within your Reach" (M83) is measured square to square from the holder's token, against
  the holder's Reach by Size. The attacker is drawn into the holder's square before the free Grapple or Trip.
- Closed Stance's "the opponent may not take bonus 5-ft. steps" (M83) holds while an opponent token shares the boxer's
  square where its round's movement began. Beside an opponent who can act, that leaves only a Withdraw (p328).
- Rolling Basics' "Stand Up action is a free action" (M83) means standing up isn't counted as a move this round.
- Manual Adjustment's "a Mechanics check that may be re-tried" (M84) is a check whose row allows a retry, against a DC;
  a check with no DC, such as Disable, has nothing for the whack to beat. Its "declare its use before action dice are
  spent to activate a critical failure" means the card's button goes once the error is activated, and after a whack
  there's no error left to activate. A cross-class pick counts as Level 2, so on its own it never reaches Electronics or
  Security, but "add together your levels in all classes" counts its 2 on a Wheelman's Electronics and Security whacks
  too, each class once.
- Weapon Focus' "Build, Modify, and Repair checks made targeting weapons covered by the proficiency" (M84) reads the
  weapon's proficiency off its category (Table 4.77), or a vehicle weapon's off its type (p299–300). The cut comes
  after a Large build's Size multiplies the DC, and a DC already under 5 stays as it is. It lowers the DC, not the
  item's Complexity, so a Repair or Modify check's Table 2.8 time and money stay those of the Complexity (p103–104).
- Breakdown's "Complexity is considered 10 lower for the purpose of determining the time" (M84) reads Table 2.8's Low
  column 10 lower, so a Complexity under 25 takes Table 2.8's first row, 1 round.
- False Start's "requires longer than 1 round" (M84) needs a time the card knows: a Table 2.8 time rolled from dice and
  a Complex Task's Challenges are left to the GC. "Unopposed" leaves out a check marked opposed and a contest's or a
  Dramatic Conflict's.
- Fortune Favors the Bold's "Each time you gain action dice from any source" (M85) steps every die gained, the pool's
  and any of another size held apart, by the feat's steps; past a d12 each is 2 d6. A die handed over from someone
  else's dice (Hot-Blooded's pass, Fortune's Fool's trade) is already sized, so only the feat steps it, not the
  campaign's quality again.
- Fortune's Fool's "trade 1 of your action dice of any type for 1 of the action dice your opponent just spent" (M85)
  is a trade with the spent die: the holder's die is given up and the opponent gets nothing back. The book doesn't say
  where the die goes, and handing it to the opponent would give the GC the activation back for free, which works
  against the feat's holder (Alex's ruling, 2026-11-06). The GC's dice have no size until they're rolled, and then their
  use sets it (p399), so the die taken is the size of the NPC the check or attack was aimed at, by its type (p454), as
  a die boosting that NPC would be. With no NPC named the spent die has no size, and the system offers no trade.
- Flawless Identity's "alternate identities equal to your starting action dice" (M86) are cover identity items at Power
  Rating 6 that aren't gear picks, so they cost no pick and come with no Lifestyle of their own. "You define the
  identities when you take this feat" lets one be made whenever fewer than the limit are held, and "replace them only
  during a mission's Intel Phase" covers swapping one and redefining a defined one's focus and Interests. "Which you
  can use only while you're in that identity" means the check dialog's focus list, synergy and Interest claims read
  the identity's only while the agent is in it; the sheet's own fields never take them. "Only a successful
  brainwashing attempt can uncover your true personality" refuses the GC's Look into it on the identity while the agent
  is in it. Out of character it's an ordinary cover identity. The 1 minute in character isn't timed.
- Usual Suspects' "enjoy the benefit of the Flawless Identity feat with the identity this ability gives them" (M86)
  makes each linked identity an alternate identity of the teammate's from Level 7, with no Profession focus or
  Interests until the teammate picks them, which they may do at any time until then. Getting into it costs the feat's
  1 action die. "Adds this persona to their usual choices" means it doesn't count against a teammate's own Flawless
  Identity limit.
- Protect the Package's "any cover identity you receive comes with a matching one for your cargo" (M86) gives a
  character cargo a copy of each cover identity the Transporter holds, other than an alternate identity or a match
  itself, including one held before the cargo was named. A cargo named once a session would otherwise rarely see one.
  The match has the same Power Rating and goes when the Transporter's is blown or lost, or a new cargo is named.
- Shadow Cabinet's "lower 1 teammate's exposure penalty" (M86) is offered as the GC charges another agent with an
  infraction (a flagged one or one picked on the mission panel), before it lands. "Can't drop below 1 Reputation or
  $50,000" means the cut is the most that leaves that much: a penalty of 1 Reputation can't be cut, and one of $75,000
  drops to $50,000. A failed Undesired Attention task's exposure isn't charged that way.
- Terminally Harmless' "at the start of each combat and before Initiative is rolled" (M86) is as the GC starts the
  fight; the opponents are its combatants on the other side. "Blend/Stealth" is rolled with Dex or Cha, whichever is
  better. An opposed check's tie goes to the higher bonus (p93); one the bonuses don't break fools no one, and the GC
  may roll it off. "Until a number of rounds equal to your class level pass" counts the round it's applied in. "Can't
  choose you as the target" refuses a player's attack with the Illuminatus targeted; an area attack or a Strafe square
  chooses no target. "Ready a weapon" is drawing one, "an attack action" any attack card or attack contest, and any
  Intimidate check counts.
- Backup's "a Tier I standard NPC of any type, chosen when you summon him" (M87) is one of the npcs compendium's
  standard samples, made at the stage's Tier. "A Grade VIII skill of your choice" raises the sample's own entry for
  that skill to Grade VIII, or adds one, and "1 Caliber I gear pick of your choice" is 1 more gear pick of the stage's
  Caliber in the stat block, named on the card if the player names it. "Shows up 1d6 hours after he's summoned" counts
  on the game clock; the card's GC button brings him in sooner. "Helps with 1 task that may be completed by the end of
  the current scene" is left to the table: he leaves, with his item, as the scene he arrives in ends.
- Faculty's, Friends on the Force's and Pit Crew's "(city)" (M87) refuses the call in a scene, or a Region at the
  caller's token, whose terrain is set and isn't urban. With no terrain set, the call goes ahead and the GC judges.
  "Assumed to have 1 suitable grade I kit" needs nothing more: an NPC's check takes it to have the gear it needs.
- Security Detail's "should you dismiss your bodyguards, or should they all be killed or captured" (M87) asks the
  player, when bodyguards still stand, whether to dismiss them; the answer comes before the Request check, and they go
  whether it succeeds or not. Downed bodyguards go with them. Captured ones are the GC's to remove. "A Request check"
  is d20 + the Request bonus, with no Reserve pick or action dice spent, since it brings people, not gear. "+10 per
  time you've summoned a new squad during the current mission" counts the checks that succeeded, and the first
  detail of the mission must have come before a new one is asked for.
- Quake Strike's "you roll once for this action, while each opponent rolls to resist separately" (M88) is one contest
  card per adjacent opponent, all reading the Brawler's single check, each resolved with Trip's usual outcome against
  its opponent. "Adjacent opponents" are the tokens beside the Brawler's on the other side, shown and still in the
  fight. "If you suffer a critical failure or any opponent scores a critical success" is checked on each card, so any
  card can sprawl the Brawler. Trip is sized, but a single roll can't carry a Size bonus that changes with each
  opponent, so the difference goes on the opponent's side of their card as a bonus or penalty. Only the difference
  decides who wins.
- Fan Service's "target all opponents within the action's listed range" (M88): a Feint's range is the adjacent
  opponents (p359). A Diversion lists none, but needs line of sight both ways (p358), so it's those the character and
  they see each other. Those already beaten by a Feint, or diverted, this round are left out. "You must target all or
  only 1" is asked only when more than one is in range: No makes the ordinary half action against the target.
- Cyclone's "armed with one of your signature weapons" (M88) is a readied melee or hurled weapon, the kinds Secret
  Weapon may choose (p80). Once Signature Gear or Trademark Gear names one, only that one counts. "Inflicts your
  standard damage with the weapon" is the weapon's damage as a Standard Attack deals it, with no attack check, since the
  blast is centered on the Raptor's own square. "Neither you nor any of your teammates" spares every token on the
  Raptor's side, while neutral bystanders are caught. With no explosive damage there's no Reflex save for half
  (p338). Cyclone II's "maximum possible damage within the first and second blast increments" counts Ground Zero (the
  Raptor's square) as the first increment, so the ring around the Raptor takes the maximum. "Damage decreases as
  standard outside this area" halves it for each increment farther out.
- Bamboozle's "each willing listener" (M88) is the user's targets, so the GC and player agree on who listens. "DC
  equal to your Profession skill bonus" is the best of its bonuses. "Your Intelligence bonus" is the modifier, and
  with none the lecture fixates no one. The Bluff synergy is a box on the Bluff check, since the system can't tell
  what the agent has been talking about.
- Aquatic Training's and Home Turf's "if you benefit from up to 3/4 cover … your cover increases by 1/4" (M89) takes
  ¼, ½ or ¾ cover up a quarter, so ¾ becomes total cover, and no cover stays none. "From being partially submerged"
  can't be read from the map, so the box is asked, ticked to start with in aquatic terrain; underwater (wholly
  submerged) or in other terrain the map reads, there's no box. "In your home turf" is the character's word for the
  scene, given with the On home turf button, which settles the box; without it the box is asked.
  Both feats on one cover raise it twice, since each applies while the cover is still ¾ or less.
- Superior Cover's "for 1 full round or until you no longer benefit from cover" (M89) lasts until the character's
  next count. "No longer benefit" is no cover against any opponent on the map, nor from a hostage or their side.
  Cover the player sets by hand, with none on the map, counts until the character moves.
- Portable Cover's "1/4 scenery cover" (M89) adds to personal cover and not to walls, by Stacking Cover (p347).
- Clobber's "make an Athletics (Str) check" (M90) is the grapple check itself, made with the Grapple action, since
  it's a grapple trick. It may start a grapple or be made in one. "With success" is winning the check, and then the
  trick takes the place of the hold and every benefit. "Moved into any adjacent unoccupied square" is a square beside
  the opponent's own, the GC's pick. "May not target the same opponent with attack actions" covers every attack
  action, a grapple included, until the round ends; outside a fight there's no round to bar. A 2-handed weapon may
  grapple to Clobber, since the feat names its penalty.
- Garrote Basics' "each opponent you successfully hold automatically becomes mute" (M90) is each opponent the
  character takes hold of while a readied garrote is in hand, by its name, until that hold ends. It isn't the Mute
  benefit, so it costs none of the −2 a hand over the mouth does, and winning a check doesn't end it.
- Tighten the Noose's "if you score a threat or critical hit against one of your held opponents" (M90) is a grapple
  check against an opponent the character holds that rolls within its threat range. It's offered in place of a
  benefit, as other grapple tricks are. "As if he'd already held his breath for a number of rounds equal to twice his
  Constitution score" starts the opponent's held breath at that count, so the first save comes with the next round.
  While it lasts the opponent can't breathe again, even after a failed save.
- Trick Shot's "cause an opponent to become held instead of inflicting damage" (M90) rolls the damage anyway, as the DC,
  and the damage card then applies nothing. "During the same round" is a fight's round; outside a fight every hold
  adds to the one DC until it's broken. The escape is a check of its own, not a grapple's Escape Hold.
- This… is my Boom Stick!'s "make a melee attack with it using the heavy club statistics" (M90) uses the heavy club's
  row of Table 4.9: damage, error and threat ranges, qualities and Blunt proficiency. The shotgun's hands, weight,
  readiness and upgrades stay its own. The character is trained with it through Shotgun proficiency, the feat's
  prerequisite. "Your shotgun attacks" and "each time you hit with a shotgun" are its shots, so a club attack has
  neither the +4 save DCs nor the push.
- Total Control's "one member of your team may choose to discard 2 action dice at the start of every session until
  the end of the mission" (M91) is once a mission for the whole team, chosen in the Intel Phase. That member discards
  2 dice at once, for the session under way, and 2 at each later session's start. The rise is a Caliber increase, so
  each agent gains its Reserve pick and Common Items (p223), but not the GC's dice, which p400 gives for the GC's own
  rises.
- Sources' "make a Request check for a dossier without spending action dice" (Sleuth, M91) still spends a Reserve
  pick, as every Request check does (p221): a Tradecraft one for a dossier or legal immunity, a Resources one for
  skill training. "Outside Faction channels" drops the Tools Rating and the organization's Sites; the mission's
  Caliber still caps it, since that limit isn't a Faction's. A cross-class Sources is Sources I, at Level 2.
- Cryptographer's "write any code as if its Power Rating were 2 lower" (M93): writing a code meets its Power Rating only
  where a critical success's second Challenge is held to the computer's Power Rating (p156). Counted 2 lower, the code
  may reach 2 Challenges past the computer, 10 at most. Its "request any code" counts only codes, not software, which
  only Master Key counts lower.
- Micro-Miniaturized's "each Mechanism is 1 Size category smaller" (M93) is read where a Mechanism's Size matters: a
  miniature gear pick, which may be at most 1 Size bigger than its Housing (p281), may be 2 bigger, and its Recoil +5
  for a smaller Housing applies only while it's still bigger once counted 1 smaller. A miniature Common Item has no
  Size, and a hidden compartment is measured against the Housing, so neither changes.
- Custom 'Ware's "security software with a Power Rating equal to the computer's" (Hacker, M93) is the hacking Prey's
  Security Power Rating when the Prey defends with that computer, or the GC's if the GC's is higher. It runs outside
  the software limit, so it isn't a program on the computer. Loading it is refused outside the Intel Phase.
- Permanent Record's "each time one of your Advantages ... decreases a cover identity's Power Rating" (Illuminatus, M93)
  is a Shred the Illuminatus's side wins: it takes the Wisdom modifier (at least 1) more, from the lowest identity
  first, as the Shred's own points do. A dossier's reduction already counted it (M44).
- Field Test's "a single pick" (Inventor, M93) is one requested in the Intel Phase: a mission, team, Request,
  Reputation or bundle pick. Its error range cut counts on every attack with it and on checks made with it as their kit
  by itself; other skill checks take it when the dialog's Made with picks the item, as an assembled pick's +2 does.
- Assembly's "choose 1 gear table" (Inventor, M93) is a gear compendium's top folder, which holds one table (the
  armor compendium is one table by itself). A table is chosen as it's first built from, and stays the Inventor's. The
  pick comes as mission gear of its own source, lost at the mission's end, outside the Caliber and Tools limits, which
  Assembly sets itself. The time moves the game clock on (M138), but in a started fight, where it's only posted;
  stripping for parts takes its Request DC in minutes too, which Edison doesn't halve. Edison's half is rounded down to 1 minute at least.
- Smartgun's "built or modified using your assembly ability" (Inventor, M93) is an assembled pick; a weapon the
  Inventor modified otherwise isn't marked, so it doesn't count. "Non-tactical" is any weapon outside Tactical
  proficiency.
- Blood of Heroes' "temporary vitality points" (Tactician, M94) are the book's only temporary vitality, and it says
  nothing more of them, so the system reads them as d20 games do: a hit's vitality damage takes them first (never a
  critical's wounds), healing doesn't bring them back, and a second grant doesn't add to the first (the better counts).
  "At the beginning of each combat" gives them as the fight starts, and they go when it ends. Only characters with
  vitality take them, agents and special NPCs.
- Horde Mastery's and Horde Supremacy's "you and each of your teammates" (M94) reaches every member of the holder's
  side still in the fight, as Horde Basics' cover does, while the side has its 2-to-1 advantage. A teammate's
  half-action Pummel is once a round on their own count. Horde Supremacy's halved rises stay the holder's, since they
  hang on the holder's line of sight.
- Synchronized's "at the start of any round" (Hacker, M94) is before the Hacker has spent or taken an action that
  round. "You may not perform any non-free actions" charges the Hacker the whole round, so the tracker shows none left
  and any further one warns. "Until the end of the current round" takes the +5 back off the count as the round ends,
  before the round's own changes. A character backed by one Synchronized can't be backed by another that round.
- Improved Fortune's "improves any of a target character's class abilities that are affected by starting action dice"
  (Pointman, M94) counts the dice it gave each agent this session, whatever their size, toward the agent's starting
  action dice wherever a rule counts them, 3 at most.
- Bandage's "if you do possess a first aid kit when you succeed" (M95) is read as the check is made, from the healer's
  owned kits; an NPC's gear isn't items, so an NPC healer has one. Of First Aid and Stabilize, only First Aid gives
  back vitality, so only it adds the career level. "1/2 the standard amount" is +1 for First Aid and Stabilize and +3
  for Surgery, as the feat itself says.
- Disease Basics' and Poison Basics' "you cannot accidentally expose yourself" (M95) is the Genetics and Pharmacology
  error's exposure (p154, p157), for the feat's own kind only. "Its lowest secondary damage effect" is the attribute or
  lethal damage with the lowest average, the first listed on a tie; a secondary phase that only brings conditions brings
  its lowest-grade one, since a slip with a knockout poison should still knock its maker out.
- Disease Basics' disease sample (M95) is one at a time: the button refuses while the agent holds one, and a new one
  may be taken once it's used or gone. Table 3.2's rows are open from their career level on, so a Level 7 agent may
  still take a cold.
- Animal Partner's "considered a special character" (M96) makes it one animal, not a group, taking damage as a
  special NPC, with its vitality and wounds read from the NPC table at its raised vitality grade. "Threat Level equal to
  your career level minus 2" is held to the table's lowest, 1, for a holder below Level 3, and its Tier is ignored.
  "You may spend your action dice on its behalf" makes the holder's pool its pool everywhere, so dice it gains go there
  too. Its 2 'trained' qualities are any of the qualities that can be taught to an animal, but not skilled, whose
  grades are a stat block's own, and not one it already has.
- Personal Lieutenant's career level (M96) is half the holder's when they took the feat, and 1 more for each 2 levels
  they gain after, so a feat taken at an odd level gives a lieutenant a level less than half the holder's current one
  until the next 2. "Gains no Wealth" is a Wealth score of 0 to spend, whatever its classes or origin would give.
  "Always starts with 1 action die and may never gain additional action dice" is 1 at each session's start, and no
  award, Improved Fortune or other gain. "Never shift mission Caliber" removes its options' Caliber effects (a raised
  pick, a Request's higher Caliber, the team's rise). It's one of the team for every rule that reads teammates, but it
  isn't one of the player characters the Threat Level's default and the GC's session dice count.
- The deaths' cost (M96) is charged as the dead condition is first set; "replaced at the start of the following
  mission" lets a new one be made from the next mission on, not in the one it died in.
