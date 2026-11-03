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

## Class ability readings

- Rugged, Brilliant and Perceptive raise the score as grants do, so a higher Int counts for every level's skill
  points, not only those after it was gained.
- Intense Study's feats count as bonus feats, which the old table didn't.
- A Bonus Feat's feats come from its two trees (M66). The player doesn't say which feat fills it: the system fits the
  feats held to the picks, and warns only when a feat past the free choices fits none. Intense Study's "career
  level counts as up to 2 higher" reads 2 higher, for one feat a pick; a feat met only that way fills that pick.
- Menus' Skill Mastery, Pointman's Cross-Class Ability and Weapon Specialist's proficiencies are picked but
  applied by hand: an option can't hold a further pick. Weapon Specialist's options ask whether the weapon is one
  of the chosen proficiencies.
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
