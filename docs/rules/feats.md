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
  **Tricks** are special actions the feats unlock.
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
- Grapple tricks are picked in place of a grapple benefit (p178). Those the system can't carry out post their
  text on the grapple card (Bone Grind, Joint Lock, Sleeper Hold, Death Grip, Breathtaking Hold, Back Breaker);
  Clobber and Tighten the Noose stay reminders.
- Tricks on Trip, Bull Rush, Threaten and Feint are picked as the maneuver starts, and do what they say when it's
  resolved (M64): Body Slam, Hip Toss, Double Hurl, Sweep, Torpedo, Fake Out and One Warning. Body Slam's "may become
  sprawled" is chosen by picking the trick, before the roll. One Warning's "uninjured target" is the player's to
  judge, as Threaten's "injured" is: the system doesn't track who hurt whom. Pummel's tricks stay reminders. Moves
  before an attack (Roll, Leap, Spear Charge, Driving Punch) are the player's own.
- CQB Mastery's and CQB Supremacy's Threaten riders read the weapons the character holds ready as the contest is
  resolved. Fake Out's +2 is a plain Defense bonus, so it adds to a dodge bonus.
- An opponent "dropped to 0 or fewer wound points" (Stone Cold, Glint of Madness) is a special character whose wounds
  a hit takes from above 0 to 0 or less, or a standard character the hit knocks out or kills, since standard
  characters have no wound points (M65). Glint of Madness's free Threaten stays a box; the drop's note reminds the
  player.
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
- Feats that work through other characters' rolls (Jinx, Misfortune, Peculiar Dodge, Lucky Break) count their uses
  from the sheet or the card and post what happens; the dice and penalties are the table's.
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
- Maneuvering room counted roomier "for you" (Dash, Lane Dancer, Mount Up, Wave Runner, Wind Rider) stays a
  reminder: a chase has one room for both sides.
- Bail Out!'s "attempt the Long Gone strategy at any time" (M76) opens Long Gone whatever the Prey's ratings. The crash
  comes only when the feat was needed to choose it; a Prey who meets Long Gone's ratings anyway doesn't crash. "The end
  of the current Conflict round" is when the GC moves on to the next round, or the chase's end that round.
- One Hand on the Wheel's "operating a vehicle with only one hand" (M76) drops the Hands-On tag from the Maneuver
  checks that drive a vehicle or ride a mount, so the one-hand box costs nothing. A Maneuver check on foot isn't one.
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
- Well-Rounded's ranks 1–3 and Talented's paired ranks (M72) count for every rank held, since the system doesn't
  record the level a feat was taken at. Talented's pair gives ranks for those bought, not for those it gave.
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
  new mission asks again. The hours a mission gear vehicle needs at the controls first are the GC's to check. The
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
- You Better Think Again's "take a Stand Off action ... (thus canceling the attack)" (M80) makes no Reflex save and
  costs no Initiative: the attack is cancelled outright, and the action die is waived.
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
