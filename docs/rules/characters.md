# Characters

PDF pages:
- creation steps: 13–14
- attributes: 17–19
- origins: 19–28 (Table 1.2 on 21)
- class rules: 28–31 (Table 1.3 on 29)
- base classes: 32–54
- Interests and Subplots: 55–61
- derived values: 61–62
- age, height and weight: 62–63
- multiclassing and expert classes: 66–87

## Creation order (p13–14)

0. **Concept.** Includes choosing a Faction or going Freelance. Faction characters track
   **Reputation**; Freelance characters track **Net Worth**.
1. **Attributes.**
2. **Origin:** one Talent and one Specialty.
3. **Base class.**
4. **Skill points.** At Level 1 the character also gets:
   - 1 free focus in each of Cultures, Drive, Profession and Science;
   - 1 contact at acquaintance grade.
5. **Feats:** 1 for Level 1, plus the Specialty's bonus feat.
6. **Interests.**
7. **Subplots** (optional).
8. **Derived values.**
9. **Description.**
10. **Gear** (Chapter 4).

## Attributes (Table 1.1, p17)

- The six attributes are Str, Dex, Con, Int, Wis and Cha.
- Each starts at 8, and the player spends **36 points**. Buying a score of 9–18 costs 1, 2, 3, 4,
  6, 8, 11, 14, 18 and 22 points. Scores above 18 can't be bought.
- Modifiers follow the standard d20 progression: `floor((score − 10) / 2)`.
- The character gains +1 attribute point at Levels 4, 8, 12, 16 and 20.
- There are no plain attribute checks.
- A score of 0 or less has a specific effect for each attribute; for example, Con 0 is death.

## Derived values (p61–62)

Class values are **summed across every class the character has levels in**.

| Value | Formula |
|---|---|
| Vitality | Career Level 1: the maximum of the class vitality die + Con mod. Each later level: roll the die (d8/d10/d12) + Con mod, minimum 1. |
| Wound points | Con score |
| Stress threshold | Wis score |
| Subdual threshold | Con score |
| Melee and unarmed attack | Total BAB + Str mod |
| Ranged attack | Total BAB + Dex mod |
| Fortitude / Reflex / Will | Class totals + Con / Dex / Wis mod |
| Defense | 10 + class Defense total + Dex mod. Armor adds DR but can cap Defense. |
| Initiative | Class Initiative total + Dex mod |
| Knowledge bonus | Career Level + Int mod |
| Request bonus | Career Level + Cha mod |
| Gear check bonus | Career Level + Wis mod |
| Reputation | Starts at 2 (Faction characters) |
| Net Worth | Starts at $100,000 (Freelance characters) |

- Damage past 0 vitality carries over as subdual damage.
- Damage past 0 wounds carries over as stress damage, and the character falls unconscious.
- Level 0 characters have 6 vitality and only their origin.

## Age, height and weight (p62–63)

- **Random age:** 2d6 + 22, or 4d6 + 16 for a broader spread. The GC signs off on the age.
- **Table 1.17:** each category's modifiers replace the last one's rather than adding to them.

| Age | Category | Modifiers |
|---|---|---|
| 1–11 | Child | −3 Str and Con, −1 Dex, Int, Wis and Cha; Small |
| 12–15 | Young Adult | −1 to every attribute |
| 16–40 | Adult | none |
| 41–59 | Middle Age | −1 Str, Dex and Con, +1 Int, Wis and Cha |
| 60–79 | Old | −2 Str, Dex and Con, +1 Int, Wis and Cha |
| 80+ | Venerable | −3 Str, Dex and Con, +1 Int, Wis and Cha |

- **Table 1.18:** height is a base plus 2d12 inches. Weight is a base plus 2d4 × that height roll,
  in pounds. The bases are 4 ft. 10 in. and 120 lb. for men, and 4 ft. 5 in. and 85 lb. for women.
  Unusual proportions need the GC's approval.
- These are in `module/rules/creation.js`.

## Level-dependent benefits (Table 1.3, p29)

Columns:
- Level
- XP
- Action Dice
- Max Skill Rank
- Bonus Feat
- Attribute Increase
- Bonus Proficiency
- Bonus Interest
- Subplots (the active limit, and the Crossroads title unlocked at that level)

The values are encoded in `module/rules/core-tables.js` and tested.

Levelling rules:
- Characters level only **between missions**, and at most one level per mission. Extra XP carries
  over.
- **Crossroads titles** (Table 1.16, p56), with the minimum level and the number of completed
  Subplots each needs:

| Title | Min. level | Completed Subplots |
|---|---|---|
| Seasoned | 2 | 2 |
| Weathered | 7 | 4 |
| Hardened | 13 | 8 |
| Crafty | 19 | 16 |

  Each grants bonus XP% or bonus action dice.

## Origins (p19–28)

A character has one **Talent** (an adjective) and one **Specialty** (a noun). Neither ever changes.

**Talent grants:**
- An attribute adjustment. It takes one of these forms:
  - fixed, such as +2 to one attribute and −2 to another;
  - any/any;
  - +2 to the lowest attribute and −2 to the highest;
  - none.
- Plus 2–3 benefits of these kinds:
  - a skill that is always a class skill, with its result cap raised by 5 (maximum 60);
  - threat range +1 with one skill, rising at Career Levels 5/10/15/20;
  - a +1 insight bonus (to saves, Initiative, Knowledge, surprise or action dice), rising at
    4/8/12/16/20;
  - extra Interests;
  - extra wound points, at Level 1 and at 4/8/12/16/20;
  - skill points: +4 at Level 1, then +1 per level;
  - contacts that improve at 6/12/18;
  - +5 ft. Speed, +1 or +2 base Defense, +1 Wealth, an extra focus, or an extra proficiency;
  - once-per-session abilities.

**Specialty grants:**
- A bonus feat. Either a named feat, whose prerequisites are waived, or "any feat from tree X",
  which still needs its prerequisites.
- Plus 2–3 of:
  - a focus or forte, often a named one (Financier's Science (Economy));
  - a weapon proficiency, usually named (Criminal's Handgun). One the agent already has gives a forte
    in it instead (p20);
  - a contact;
  - a skill that is always a class skill;
  - a free gear pick per mission;
  - a scaling +1 bonus;
  - bonus vitality.

**Talents (28):** Adaptable, Agile, Brainy, Burly, Caustic, Clever, Convincing, Cunning, Daring,
Disciplined, Fierce, Fit, Gifted, Gonzo, Graceful, Grizzled, Mysterious, Orphaned, Persistent,
Privileged, Reliable, Resolute, Retired, Rowdy, Shrewd, Veteran, Vigilant, Witty.

**Specialties (40):** Authority, Celebrity, City Dweller, Clergyman, Contract Professional,
Criminal, Doctor, Entertainer, Financier, Geek, Grifter, Hot Rodder, Hunter, Icon, Instructor,
Investigator, Jack-of-all-Trades, Journalist, Motorhead, Operative, Outdoorsman, Pickpocket, Pilot,
Playboy, Rescuer, Researcher, Sailor, Serviceman, Soldier of Fortune, Special Ops, Spiritualist,
Stranger, Student, Suit, Test Subject, Thrill-Seeker, Tradesman, Tribesman, Wanderer, Warrior.

> Extraction warning: in `-layout` mode, Table 1.2's talent names sit one row off from their data
> (see `docs/extraction.md`).

## Classes (p28–54, 66–87)

**Class table columns:** Level, BAB, Fort, Ref, Will, Def, Init, Wealth, Gear (pick codes such as
`2W, 1S, 1V`), Abilities. Base classes have 20 levels; expert classes have 10.

**Each class entry has:**
- a vitality die;
- starting weapon proficiencies (2–6, at Level 1 only);
- a class skill list (Table 2.1 for base classes, Table 2.2 for expert classes, on p90–91);
- skill points per level: (N + Int) × 4 at Career Level 1, then N + Int per level (minimum 1);
- one **core ability**;
- class abilities by level.

**Base classes (12):**

| Class | Abbr. | Vitality die | Starting proficiencies | Skill points N |
|---|---|---|---|---|
| Advocate | Adv | d10 | 4 | 6 |
| Explorer | Exp | d10 | 4 | 6 |
| Faceman | Fac | d10 | 4 | 6 |
| Hacker | Hak | d8 | 2 | 8 |
| Intruder | Itr | d8 | 3 | 8 |
| Pointman | Ptm | d10 | 4 | 6 |
| Scientist | Sci | d8 | 2 | 8 |
| Scout | Sco | d12 | 5 | 4 |
| Sleuth | Slu | d8 | 3 | 8 |
| Snoop | Snp | d8 | 2 | 8 |
| Soldier | Sol | d12 | 6 | 4 |
| Wheelman | Whl | d10 | 5 | 6 |

All twelve rows match what `npm run parse` reads from the class pages. The `classes` compendium
holds every class table as printed. That includes the Soldier's saves: Fort +1, Ref +0 and Will +2
at Level 1, rising to +9/+6/+12 at Level 20.

### Where class tables and ability text disagree

The mechanics always follow the ability's own text, which is the specific rule. The table row then
goes one of two ways:

- **The cell holds the text's value** where the cell says how often the ability works, over what
  period, or to what DC. A cell is the ability's name on the sheet, and its uses are counted from it
  (`@cell.uses`, `@numeral`), so a cell that kept the table's slip would mislead (live-test findings
  F-215 and F-262; Alex's ruling of 2026-12-13 on Behind the Scenes). These are listed in
  `scripts/parse/classes.js` (`TABLE_CELL_FIXES`), which puts them right on every parse, and
  `tests/parse/class-cells.test.js` holds the pack to them.
- **The cell keeps what the table prints** where its wording is only a label the mechanics don't
  read.

| Class | Ability | The table prints | The ability's text says | The pack's cell |
|---|---|---|---|---|
| Advocate | Behind the Scenes (p32; Table 1.4, p33) | DC 10 / 20 / 30 at Levels 2 / 11 / 19 | Request checks of DC 20 or less, 30 at Level 11, 40 at Level 19 | the text's: DC 20 / 30 / 40 (the rule's limit is `10 + 10 × numeral`) |
| Schemer | Cunning Plan (p81) | 1/session, 2/session | once per scene, twice at Level 7 | the text's: 1/scene, 2/scene |
| Schemer | Renaissance Man (p81) | 1/session, 2/session | once per mission, twice at Level 7 | the text's: 1/mission, 2/mission |
| Sleuth | Global Search (p48; Table 1.12, p47) | 1/mission at Level 10, 2/session at Level 20 | once per mission, twice per mission at Level 20 | the text's: 2/mission |
| Snoop | Big Brother (p50) | 1/mission at Level 10, 2/session at Level 20 | once per mission, twice per mission at Level 20 | the text's: 2/mission |
| Hacker | Trap Door (p38) | 1/mission to 5/mission | once per mission, then "1 additional time per session" at Levels 7, 11, 15 and 19 | the table's, which the text's first sentence agrees with; uses are counted per mission |
| Triggerman | Eye of the Storm (p86) | ×2, ×3 | +3 dodge bonus against adjacent opponents; at Level 8, +6 against them and +3 against everyone else | the table's; the bonuses come from the text |

Other oddities:
- The Guide's "Any Time, Any Place" is one ability whose name contains a comma.
- The Inventor's table says "Smartgun" where its text says "Smart Gun".
- The Pointman's Cross-Class Ability menu lists "Trap door 1/session", but the Hacker's own
  ability counts uses per mission.

**Expert classes (18).** A character can enter one from Career Level 5, once the prerequisites
are met:

| Expert class | Prerequisites |
|---|---|
| Brawler | BAB +3, Intimidate 6, Improvised Weapon Basics |
| Cleaner | Falsify 6, Manipulate 4, Hustler |
| Con Artist | Bluff 6, Mark, any Style feat |
| Counter-Terrorist | BAB +3, Ambush Basics, CQB Basics |
| Field Analyst | Analysis 6, Investigation 4, Examiner |
| Grunt | Str 15, Tactical proficiency, BAB +4 |
| Guide | Cultures 6, Streetwise 4, Safe House |
| Illuminatus | Blend 6, Bureaucracy 4, Superior Documentation |
| Inventor | Int 15, Mechanics or Science 4, Techie |
| Politico | Cha 13, Diplomat, Political Clout |
| Raptor | Sneak 6, Burglar, any Melee feat |
| Schemer | Int 15, Tactics 4, I Can Swim |
| Sniper | Dex 15, BAB +3, Marksmanship Basics |
| Stuntman | Athletics 6, Equilibrium Basics, any Chance feat |
| Tactician | Tactics 4, Surge of Speed, Tactical Advantage |
| Transporter | Wis 13, Drive 6, Defensive Driving |
| Triggerman | Handgun proficiency, Combat Expertise, Two-Weapon Basics |
| Virtuoso | Int 15, key skill 6, any Advanced Skill feat |


- The Virtuoso's "Key Skill: 6+ ranks" (p86) names no skill: the key skill is any skill with 6 ranks, picked with
  Field of Expertise once the class is entered (p87). Entry asks for 6 ranks in some skill (the prerequisite term
  `Any skill 6`), and the agent's warning then holds the skill picked to its 6 ranks (`module/rules/expertise.js`).
- **Classes and feats the GC leaves out** (p43, p67, p210; `module/rules/campaign-bans.js`). Expert classes are
  optional, and the GC may leave out some or all classes; one left out for the agents is left out for NPCs too,
  unless the setting or the story gives a reason. A base class ruled out takes its entries off the Pointman's (and so
  the Schemer's) Cross-Class Ability list. The Tradecraft feats, or any tree or feat, may be left out the same way.
  Game Control's Campaign page holds the ticks. A class left out isn't offered in the builder or at a new level; a
  feat left out reads as barred in the feat table and both feat trees; a cross-class entry left out isn't in the pick
  list. Whatever a character already holds stays and still works, with a warning (an NPC's class ability quality too,
  when every class that has the ability is left out).
- **A class that names a feat the agent already has** (p173) gives 1 feat of the same tree in its place, its
  prerequisites met. The agent "already has" it when the feat was taken at an earlier Career Level than the ability
  came (the feat's `takenAt`); the pick is then held to that tree like a class bonus feat
  (`replacementFeatSlots` in `module/rules/feat-picks.js`). A feat taken as the agent was made carries no level, so
  an agent built above Level 1 in one go isn't held to it.

**Expert class rules:**
- Bonuses gained inside the class can't be used to meet its prerequisites.
- If a character loses a prerequisite, they keep the numbers but lose the class abilities until
  it's met again.
- **Master classes** (Career Level 10+) are mentioned on p87 but left to a later book.

**Ability rules:**
- **Core abilities:** a character only ever gets the core ability of their first base class and of
  their first expert class.
- **Legacy abilities** carry Roman numerals, such as uncanny dodge I and II. The numerals add up
  across classes. A Pointman's or Schemer's cross-class pick counts as the class it emulates, and real
  levels in that class take over once they give as much (p42–43).
- **Other abilities with the same name** don't stack, and their uses are tracked separately.
- **"Starting action dice" as a use count:** many abilities get that many uses per session: 3, 4,
  5 or 6 by level band.
- **Feats from classes:** a "Bonus feat" entry in a class table is 1 more feat, from the trees the
  ability names (e.g. the Explorer's, p35). The Faceman's smooth operator (p37), the Snoop's
  black hat (p50) and five more (SWAT, any time, any place, outrider, renaissance man, art of war)
  instead give a temporary feat of a tree for the mission. A temporary feat's prerequisites must
  be met; it may meet another temporary feat's, never a permanent one's (p173).

## Multiclassing (p66)

- There's no XP penalty.
- BAB, saves, Defense, Initiative, Wealth and gear picks **sum across classes**.
- Feats, attribute increases and action dice come from **Career Level**.
- Vitality is rolled for every new class level, including the first level of each extra class. Only
  Career Level 1 gets the maximum.
- The ×4 skill points apply only at Career Level 1.
- Cross-class ranks cost 2 points each. Whether a skill is cross-class depends on the class the
  points came from.

## Interests (p55)

- A character has 2 Interests at Level 0, plus more from Table 1.3 and from origins.
- A relevant Interest gives:
  - +1 to Knowledge checks;
  - +1 to action dice boosting a related check;
  - +1 to disposition checks with NPCs who share it.
- Indulging an Interest heals stress at double rate.
- Limits: at most +2 per check, and a number of uses per session equal to the character's starting
  action dice.

## Subplots (p55–61)

- **Limits:** the active limit comes from Table 1.3. The GC activates at most 1 per character and 3
  per mission, and gains an action die for each.
- **XP per mission:** 25 × Threat Level while a Subplot is in progress, 100 × Threat Level when it
  completes.
- **Types:** Amnesia, Compulsion, Debt, Discredited, Fear, Game Control Fiat, Liaison, Long-Term
  Mission, Mistaken/True Identity, Mystery, Nemesis, Personal Mission, Romance/Relationship,
  Wanted.
