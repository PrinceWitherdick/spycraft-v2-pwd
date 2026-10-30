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
- Tricks on Trip, Bull Rush, Threaten, Feint and Pummel (which are contests, not attacks) stay reminders on the card
  or the sheet. Moves before an attack (Roll, Leap, Spear Charge, Driving Punch) are the player's own.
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
  favored by it, which halves the summon time and narrows the error range.
- Feats that work through other characters' rolls (Black Cat, Jinx, Misfortune, Peculiar Dodge, Lucky Break)
  count their uses from the sheet or the card and post what happens; the dice and penalties are the table's.
- Advanced, Grand and Perfect Skill Mastery, Mark of a Professional and Practice Makes Perfect each ask which
  Basic Skill feat they cover, rather than which earlier feat in the chain: the player picks the same one again.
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

## Class ability readings

- Rugged, Brilliant and Perceptive raise the score as grants do, so a higher Int counts for every level's skill
  points, not only those after it was gained.
- Intense Study's feats count as bonus feats, which the old table didn't.
- Menus' Skill Mastery, Pointman's Cross-Class Ability and Weapon Specialist's proficiencies are picked but
  applied by hand: an option can't hold a further pick. Weapon Specialist's options ask whether the weapon is one
  of the chosen proficiencies.
- Fight On, Networks and Crash Course choose anew each time they're gained: a feat counts toward the
  allowance, and 2 proficiencies or 2 Drive focuses go to their pools.
- One in a Million's skill check and attack share one use a session; its Fortitude save is left to the table.
- An ability that grants a skill mastery "(Hustler)" grants the plain feat; choosing the Basic Skill feat is the
  player's, as for any mastery. Glib Explanation's and Statesman's extension of the Basic Skill feat to another
  skill is a +2 insight bonus with it.
- The expert classes' temporary feats (SWAT, Art of War, Outrider, Any Time, Any Place, Renaissance Man) count
  toward the temporary feat allowance as Smooth Operator and Black Hat do.
- An NPC's class ability works at the stage its quality names (Evasion II), and its Threat Level stands in for
  the class level in formulas (All Over the World's class level + 20).
