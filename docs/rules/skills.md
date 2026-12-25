# Skills

PDF pages:
- rules: 89–104
- class skills: Table 2.1 on p90 (base classes), Table 2.2 on p91 (expert classes)
- checks per skill: Table 2.3, p92
- result caps: Table 2.4, p93
- synergies: Table 2.5, p95–97
- Knowledge DCs: Table 2.6, p101
- crowds and project investment: Tables 2.7–2.8, p104
- per-check data: Table 2.9, p105–107
- skill descriptions: p108–171

## The 30 skills

The key attributes are listed in `module/config.js` (`SKILLS`). Four are **focus skills**:
Cultures, Drive, Profession and Science.

Acrobatics, Analysis, Athletics, Blend, Bluff, Bureaucracy, Computers, Cultures*, Drive*,
Electronics, Falsify, Impress, Intimidate, Investigation, Manipulate, Mechanics, Medicine,
Networking, Notice, Profession*, Resolve, Science*, Search, Security, Sense Motive, Sleight of Hand,
Sneak, Streetwise, Survival, Tactics.

**Focus lists:**
- **Cultures:** 11 regions.
- **Drive:** 12 vehicle categories.
- **Science:** Chemistry, Economy, Engineering, Fabrication, Genetics, Mathematics, Pharmacology,
  Programming, Super-Science.
- **Profession:** free-form.

## Skills contain checks

**This is the key modeling fact.** Each skill is split into named **checks**, about 100 across the
book (Table 2.3). **Each check has its own key attribute**, so a skill with two attributes shows two
bonuses on the sheet, for example "+4/+3".

**Per-check data (Table 2.9 columns):**
- key attribute;
- Active / Passive / Secret;
- time;
- whether take 10 is allowed (Y / N / conditional);
- whether take 20 is allowed;
- base error range (1, 1–2, 1–3, 1–4, or "per X");
- tags;
- whether it can be cooperative (Y / N / max N);
- whether it can be retried.

**Each check description also gives:** Synergy Skills, Threat, Critical Success, Error and Critical
Failure effects.

**Tags:** ACP, BRB, CMT, CNC, XCK, CWD, DSP, FLT, GER (kit), GRO (kit), GSP, HDO, HER, LNG, PJI
(Low / Med / High), RMT, VIS. They are defined around p92.

## Ranks and points

- A rank costs 1 point in a class skill and 2 points cross-class.
- Maximum ranks = Career Level + 3, class or not (`maxSkillRank`).
- The result cap depends on ranks (`resultCap`, Table 2.4). Gear (+5) and origins (+5, to a maximum
  of 60) can raise it.
- A cap below 5 bars the check until it's 5 or more again (p90; `capTooLow`). An untrained Language check with no
  shared tongue (15 − 20) is one.

## Check rules

- **Untrained:** the error range widens by 2.
- **Missing focus:** use half ranks and count as untrained. The result cap still uses full ranks.
- **Forte:** +1. Only one forte applies per check.
- **Focuses gained:** 1 in each focus skill at Level 1, plus as many as the Int modifier, plus 1
  for every 4 ranks bought in that skill.
- **Take 10 / Take 20:**
  - They take 2× and 20× the normal time.
  - Not allowed when distracted, when the error range is 1–2 or wider, or when the check has the
    CNC tag.
  - They can't score a threat and can't be boosted.
- **Opposed checks:** the highest result wins. Ties go to the higher bonus, then to a d20 roll-off.
  No take 10 or 20.
- **Cooperative checks:**
  - Each helper needs DC 15, or the leader's result − 10 if there's no DC.
  - The leader gets +1 per helper who succeeds (maximum +5), plus +1 per helper critical.
  - A helper's critical failure ruins the task.
  - Smash, Build, Disable, Modify, Repair, Sabotage and Installation take helpers only on an item of Small Size or
    larger (Table 2.9 †). In the system (M116): the Group Check window asks the item's Size.
  - No cooperative, team or other group rule may apply to a Profession/Accomplishment check (p442).
- **Team checks:** one person rolls for the team, using either the highest or the lowest bonus,
  depending on the situation.
- **Directed checks:** take 10× the time. Watchers get +2 if the tutor has 4 or more ranks more
  than them.
- **Synergy:**
  - +1 for every 5 ranks in the related skill, to a maximum of +5.
  - Only the best synergy applies, and some are conditional.
  - Passive checks never get synergy.
- **Multi-tasking:** −5, reduced by Resolve ranks, and the error range widens by 3. A threat costs 1 more die to
  activate. One of the two checks must take a full round or more (p100).
- **Concentration tag (CNC, p103):** for the check's whole time its maker can't take 10 or 20, is flat-footed, and
  is interrupted by losing 5 vitality or any wounds; a Resolve/Concentration check (p149) then keeps the work or
  loses it, and the interrupted round doesn't count toward the time. A check over 8 hours takes at least 8 hours a
  day. No more than one such check at a time, even by multi-tasking. Therapy's patient must concentrate too (p145).
  - In the system (M116): the roll dialog refuses a multi-tasked one while concentrating, and asks before giving the
    first up.
  - The `concentrating` status lasts the check's time in a fight (rounds) and out of one (the game clock), for
    Therapy's patient too. A one-action check leaves none, and a time the GC sets is asked of the GC out of a
    fight. It ends with the scene at the latest. See "Concentration" in `docs/design/architecture.md`.
- **Results that linger (p108–170):** many checks' threats, errors and critical failures carry on to later checks of
  the kind, until a success, a failure or the scene ends (M37–M38, M116). A critical success with Awareness,
  Perception, Detect Lie, a Resist check or Conceal Action keeps its result for the next minute without a roll; Hide
  keeps it 1 minute a die moving or 1 hour a die standing still (4 dice at most); Tracking keeps it for 10 miles. A
  Resist error counts as a threat for the opponent (p151, p161).
  - In the system: module/rules/kept-results.js and module/rules/check-tags.js; M116 in
    `docs/design/architecture.md`.
- **Knowledge checks:**
  - There is no Knowledge skill. The bonus is Career Level + Int.
  - They are passive checks against DC 10/20/30/40/50 (Table 2.6).
  - The GC picks one synergy skill.
- **Complex Tasks:**
  - A task needs 2–10 **Challenges**.
  - A critical success completes 2 Challenges.
  - A critical failure undoes as many completed Challenges as the dice spent.
  - Under pressure, each Challenge first needs a Resolve (Con) check.
  - In the system: the task card ("Complex Tasks (M12)" in `docs/design/architecture.md`).
- **Crowds (Table 2.7, p104):**
  - A check with the Crowd tag may target 10 or more standard NPCs as one.
  - A crowd has one skill bonus (+5 to +50 by size) and an error range modifier (+0 to +3). The modifier counts
    with checks it makes and with checks aimed at it.
  - A crowd also has a minimum bribe per average Career Level.
  - In the system: an NPC's `crowd` count ("What social checks do (M27)" in `docs/design/architecture.md`).
- **Retries (p104):** each check's Retry entry says whether a failed check may be tried again. Unless it says
  otherwise, a retry waits until the previous try's time is up. Many grow harder after a failure, and many can't be
  tried again after a critical failure.
  - In the system (M31): the roll dialog counts this scene's failed tries at the check against the same target.
    "Grows harder" is +2 error range a try (`retryRules: ["errorGrows"]`). Waiting out the time is the GC's.
- **Bribe tag (BRB, p103):** a Bribe check may stand in for the check, with Bureaucracy in a corporate or government
  setting, otherwise Streetwise.
- **Cross-Check tag (XCK, p103):** usually secret, but active if the character takes triple the time.
- **Project Investment tag (PJI, Table 2.8, p103–104):** time and money by the check's DC, at the check's low,
  medium or high investment. A Large or bigger item multiplies the DC, time and money by 2 for each Size step past
  Medium (×64 for Vast). A Complex Task spends them for each Challenge. They're lost unless the result says
  otherwise.
  - In the system: a DC between the table's rows reads the row below it.
  - In the system (M140): a single check's money (Optimize at Low, Repair and Installation at Medium, all at the item's
    Complexity, not the check's DC) is paid from an agent's cash on hand once the roll is sure, and a roll without it is
    refused. Disable and Sabotage spend time only; a task's Challenges pay their own. An NPC's card shows the cost.
  - In the system (M212): an Optimize check's result replaces an earlier boost on the same item, a failure's, an
    error's or a critical failure's too (p142, Retry), and an error's Damage save is for the rating the check was on.
  - A Canvass Area's money (Table 2.32, p138) must be on hand to roll; the GC's Apply pays it. Each extra spend is the
    base cost as the risk leaves it, as the page's example counts it (narrow, extreme, 1 extra: $400 at DC 35). The
    example's own $1,000 base disagrees with the table's $100 × 2, and the table is followed.
  - Selling Restricted items (p167; M140): before the Haggle, the team makes an Impress (Cha) check against the
    targeted buyer's Resolve/Resist Impress, at −5 a Caliber of the highest-Caliber restricted item (−5 at least). The GC
    rolls the buyer's side from the card. A success lets every player agent haggle with that buyer this mission; a
    failure bars the roller, whose teammates may still try theirs, as a team check needs only one success.
- **Social checks and morale (p121–171):**
  - Deception, Influence, Performance, Persuasion, Coercion, Domination and Slander shift dispositions for a
    scene, a mission or for good. Harassment deals stress. Bribes have minimums (p123).
  - Morale checks (Table 2.38) bring reservation, extraction, retreat, rout or surrender. Rally (Table 2.49)
    gives a bonus Morale check.
  - A Morale check is due at the start of each round a trigger applies, and only the worst trigger counts: being
    outnumbered (under 2 to 1, 2, 3, 4, 5 or more to 1), ¼, ½ or ¾ of the group incapacitated (rounded down), the
    superior incapacitated, and the rest of Table 2.38 (p149–150). A Rally reaches everyone in hearing who isn't an
    opponent, all or none; opponents may be picked out (p171).
  - An Ambush may be made during a fight only by those hidden, and a success adds a surprise round at the start of the
    next round (p170).
  - In the system: M27 and M117 in `docs/design/architecture.md`.
- **The checks' own tables (Tables 2.10–2.48):** most checks set their DC, error range and time from a table of
  situations. Some sides' modifiers go to an observer instead, as with Disguise, Forgery and the detection tables
  (Tables 2.25 and 2.43). Inventions are Complex Tasks: structures (Table 2.40), and new diseases and poisons (Table
  2.41).
  - In the system (M34): the roll dialog's "From the table" button. Stealth, Hide, Conceal Action and Stash Item
    roll against each observer and set hidden; a Stealth or Hide dialog starts from the row of a gun the character
    fired this round, and a shooter who fired tracers is found by every check (M119, p121, p323; `docs/rules/gear.md`).
    Engineering, Genetics and Pharmacology post invention tasks. Haggle,
    Gambling, Black Market and Bribe checks pay from cash on hand. See M34 in `docs/design/architecture.md`.
  - In the system (M36): bluffing (Bluff/Deception) and cheating (Sleight of Hand/Conceal Action) in place of a
    Gambling check (p166). Gambling's hot and cold streaks last the scene at the table. A Black Market threat,
    error or critical failure lasts the mission in the area searched (p165). See M36 in
    `docs/design/architecture.md`.
- **Building (p128, p141, p154, p157):** Electronics and Mechanics Build, Fabrication, Programming and Super-Science
  build an item as a Complex Task of 2 Challenges a Caliber at its Complexity. Each Challenge spends Table 2.8's time
  and money. Super-Science starts at DC 20 and takes its Complexity from the gadget's highest Mechanism (p280).
  Mathematics sets a code's Challenges up with no DC, and Decipher cracks it at the lowest result (p113, p155–156).
  A Mathematics critical success may also spend 2 more action dice to add 1 action die to the code's lowest result,
  and the maker may spend 1 die to make a codebreaker's Decipher error a critical failure, even away (p156; M117).
  - In the system (M39): the checks offer to build from the catalog or start a code, and each Challenge pays from
    cash on hand. See M39 in `docs/design/architecture.md`.
- **Science leftovers (p151–157):**
  - Chemistry builds, modifies, repairs and sabotages acids and explosives by the Mechanics rules, which leave them to
    it; a critical failure that takes the Challenges below 0 spills the acid or sets the explosive off on the builder.
  - A slow structure's threat gives back ¼ of its total cost (at least $1,000), an error costs ¼ more, and a critical
    failure below 0 loses the materials. A repair takes no check: $250 and 4 hours a broken 5-ft. square; with every
    square broken, the structure is destroyed.
  - Genetics, Pharmacology and Super-Science retries add 2 to the error range until that Challenge is done, not for the
    scene.
  - Genetics also grows food: a month with no DC, the result in man-days (a threat 2 weeks, an error 2 months, a
    critical success twice, a critical failure none).
  - A created disease, poison or code joins the Tradecraft gear of its maker and their team at ½ its Challenges'
    Caliber, rounded up; a teammate's poison from a pick comes with 3 uses.
  - A vaccine is a Pharmacology task with its disease's Genetics DC, error range and Challenges. Its error exposes the
    maker to the disease's mildest secondary effect; using it cures the disease.
  - R&R: the GC may allow +1 from an Interest on each check (p151).
  - In the system (M118): see "Inventions and building leftovers (M118)" in `docs/design/architecture.md`.

## Modifier stacking

- **Named types don't stack.** For each type, only the best bonus and the worst penalty apply. The
  types are:
  - Discretionary ±4 (only one per check)
  - Insight +1 to +6
  - Gear ±4
  - Morale ±4
  - Size
  - Synergy ±5
- **Unnamed modifiers stack.**

## Automation notes

- **Model checks, not just skills.** Ship the ~100 checks as data (a JSON table, or a compendium),
  keyed to their skill. The roll dialog picks a check, and the check brings its attribute, error
  range, tags and take-10/20 rules with it.
- **Modifier stacking needs a small engine:** best-of per type, one discretionary modifier, and
  conditional synergies. Write it as a pure function in `module/rules/`.

- **Checks aimed at items:** Electronics and Mechanics Repair and Sabotage ask for the item they work on, and read
  its Complexity (p129–130, p143, p226). See `gear.md`, "Electronics and the environment".
  - Grasp (p103): when the item may be out of reach, such as one another character carries, an unarmed attack that
    deals no damage must hit it first, against the item's Defense (5 + Size stationary, 10 + Size moving, the holder's
    Defense + Size carried), and its time adds to the check's. The system makes Smash, Disable and Sabotage on
    another's item roll it (M117).
  - Security/Disable on a placed device (p158–159): Power Rating 2 or more makes it a Complex Task of that many
    Challenges. An error sets off the security system the device is linked to; a critical failure does that too and
    bars the character from disabling it, though their own tests say they did.

> Extraction warning: Table 2.9's tags wrap across lines and drift away from their row (see
> `docs/extraction.md`).
