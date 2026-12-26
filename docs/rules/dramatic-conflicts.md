# Dramatic Conflicts

PDF pages:
- basics: 365
- Chase: 366
- Brainwash: 370
- Hacking: 373
- Infiltration: 377
- Interrogation: 382
- Manhunt: 384
- Seduction: 389
- Organizations: 391–397
- strategy cards: 478–493

## The shared engine

**The Lead.** Two sides, **Predator** and **Prey**, contest a **Lead** from 0 to 10. The Predator
wins by driving it to 0; the Prey wins by pushing it to 10 or more. The starting Lead depends on
the conflict type.

**Each round:**
1. Each side **secretly** picks a **Strategy**. A Strategy has requirements (a Lead range, Power
   Ratings or feats) and a check modifier.
2. The sides make an **opposed skill check**.
   - A critical success or critical failure shifts the Lead by 1.
   - Ordinary threats and errors are ignored.
3. The winner picks **1 Advantage**, plus 1 more for every 4 points of margin. Choosing the same
   Advantage from one Strategy again can escalate it.
4. Outside actions happen.

**Other rules:**
- Round length varies. Chase rounds are 6 seconds; in other conflicts it depends on the Lead, the
  Strategy or an Approach table.
- Either side may concede.
- A cooperating side gets a Tactics synergy.

**Recurring Advantages:** Lead, Attack, Defense, Crisis, Impact, Pause, Room, Stress, Swap, Twist,
Trace, Victory.

## Conflict types

| Conflict | Predator / Prey skills | Extra state |
|---|---|---|
| Chase | Maneuver (Acrobatics / Athletics / Drive / Survival / Tactics) | Maneuvering Room (Open / Close / Crowded / Tight), feet per Lead point by vehicle type, Smash points (altitude), fuel, crashes, pairwise Leads for chase "chains" |
| Brainwashing | Manipulate vs Resolve | Approach, round duration |
| Hacking | Computers vs Computers | Access (External / Internal), starting Lead = Security PR, round timing from the Lead and PR difference, back doors, trace, core commands |
| Infiltration | Bureaucracy vs the organization's Security (2 × Sites/Tools) | Approach (High / Low Profile), cover identity |
| Interrogation | Intimidate vs Resolve | Starting Lead set by the risk of answering, duress and incentive modifiers |
| Manhunt | Investigation vs Blend | Publicity (capped by authority and notoriety), profiling delay |
| Seduction | Impress vs Sense Motive | — |

## Strategy cards (p478–493)

- There is one card per Strategy. Each gives the type, skill, requirements, modifier and
  Advantages.
- They have a clean text layer, which makes them **the best source for structured Strategy data**.
  Where two cards sit side by side, their Advantages interleave in reading order.
- The card layout is trade dress. Take the data from them, but not the design.
- There are 137 cards: Chase 24, Brainwashing 18, Hacking 17, Infiltration 26, Interrogation 12,
  Manhunt 25 and Seduction 15. They're in `module/rules/conflict-strategies.js`.
- **The compendium.** The "Dramatic Conflict Strategies" pack (`strategies`) holds an item for each
  card, foldered by conflict. It's generated from that table (`npm run parse -- --only strategies`).
  Each item names its conflict and key, and reads its numbers from the table. Its description is a
  short summary in our own words: who may play it, the modifier, the requirements, and the
  Advantages with our effect text. Set Up has an entry in both Chase and Manhunt.
- **The class abilities' Strategies** (That's Impossible!, Master Cracker, Bald-Faced Lie, "Before I Kill You…" and
  "Take Him!") spend 1 use of the ability when they win, for any 1 Advantage but Victory plus 1 per 4 of margin. With
  no use left they can't be chosen (M108). Insane Stunt (p83) and The Getaway (p85, as Prey only) open That's
  Impossible! too, and a Getaway win gains 2 more Advantages, 3 from Level 8.
- **The cards' own text** comes only from Import Book, which reads each card from the GC's PDF and
  shows it under "From the book". It's shown as printed, so the cards below still read as the
  book has them, though the rules use the chapter.
- **The cards and the chapter disagree in six places**, and the chapter wins:
  - "Go, Go, Go!" is Lead/Crisis and Parting Shot is Attack/Crisis; the cards swap them.
  - Attack Run is Attack/Lead and Close In is Pause/Stress; the cards swap them too.
  - Detour and Double Back need Acceleration *and* Turning; the cards say "or".
  - Fluster gives Lead and Shred; the card says Stress.
  - Show of Strength needs Goals 5+; the card says Lead 4–6.
  - The infiltration **Crisis**. The chapter (p379) has the Predator roll Impress (Cha) against 25 + the
    organization's two highest Ratings, and the Prey roll Security (Int) against 25 + the Predator's career level.
    The three cards that offer it (Risky Declaration, p485; Mantrap and Inner Circle Trial, p486) have the Prey roll
    Sense Motive (Wis), and give both checks a DC of 25 + the opponent's career level. The rest agrees: the winner's
    DC drops 4 for each extra pick, to 20 at least, and skipping costs 3 Lead. The code follows the chapter
    (`crisisDc` and `crisisCheck` in `module/rules/conflicts.js`).
- **Inner Circle Trial's requirement** is read as plain Lead 1–3. Table 6.9 (p378) prints "Lead 1–3**", where ** is the
  table's pointer to the organization's Ratings (p389); a Lead isn't a Rating, so the mark adds nothing to test, and the
  card (p486) prints plain "Lead 1–3". The table and the card agree on the requirement itself
  (`requires: [lead(1, 3)]` in `module/rules/conflict-strategies.js`).

## Organizations (p391–397)

- An organization has five **Power Ratings**: Goals, History, Image, Sites and Tools, each up to 10
  (p152). A character or team belongs to, and benefits from, one organization at a time (p396).
- **Goals** (p391, Table 6.18): up to the Goals Rating, from 20. Each supports one kind of GC event
  or member check. Once a session the leaders may grant one member 2 action dice per goal, spent
  only on those events and checks.
- **History** (p392–393, Table 6.19): up to the History Rating turning points, from 20. Each gives
  members +2 morale with each action die boosting one check. The table prints Enemies as
  "Networking/Slander"; Slander is a Manipulate check (p140). Triumphant takes the check of the
  Triumph that made it.
- **Image** (p394–395, Table 6.20): each of 5 facets (goals, methods, leaders, members, Sites) is
  Renowned, Prominent, On Record, Secretive or Mysterious, costing 2/1/0/1/2 Image. The level sets
  the DC and error range modifiers of Canvass Area and Research checks aimed at the facet, and the
  Power Rating of a bonus cover identity or legal immunity for leaders and members. A facet On Record or more
  public is known to anyone with an interest: the goals, the Sites and where they are, and who the leaders and members
  are (p394–395; M143). Secret and mysterious leaders and members go by code names and proxies.
- **Sites** (p395–396, Table 6.21): up to the Sites Rating, from 20. While operational, a Site gives
  members +4 with its own kind of Request only (a Prison's detention, a Firing Range's firearms) and halves the time.
  The Media Studio's invitations are Security picks, though the table lists Resources.
- **Tools** (p396): members reach Caliber II in each of the 7 categories, and each point raises 2
  categories by one. A Faction character can't have gear outside it (p221).
- **Table 6.22** (p396): an Agency's total Ratings, 11–20, 21–30, 31–40 or 41+, describe its reach.
  The four sample Agencies (p396–397) total 18, 25, 32 and 43.
- **Growth** (p397): the GC should consider raising one of the Agency's Ratings by 1 every three to six months of game
  time; an organization with a player's agent asks the GC at three months (M143).
- **Building one** (p152, Table 2.39): the Science (Economy) check. $100,000 a check plus up to
  $100,000 extra for +4 to +10. The DC and error range come from the market value ($20,000 × the
  total Ratings): 15 to found one, then 20/30/40/50. Success adds 1 to a Rating. At 5 in every
  Rating a subsidiary spins off, costing each Rating 2.
- Infiltration opposes the organization's Security.
- **PI caution:** the rules for organizations are OGC. The book's named example organizations and
  Factions are not.

## Other tables encoded

`module/rules/conflicts.js` holds these tables:
- 6.1 Maneuvering Room (p366);
- 6.2 Chase Lead (p367);
- 6.4 and 6.8 Approaches (p370, p377);
- 6.6 Hack Timing (p373);
- 6.10 and 6.11 Interrogation (p382–383);
- 6.13 and 6.14 Publicity and Manhunt Modifiers (p385–386);
- 6.15 Profiling Delay (p387).

Each conflict's Crisis DCs, skip costs and Twist skills are there too. The Organizations tables
(6.18–6.22) are in `module/rules/organizations.js` (M9). A side's Ratings come from its organization
and can be changed by hand.

## The tracker (M7)

The window shows one step of the round at a time: **Choose → Reveal → Roll → Advantages → Checks →
Next round**.
- **The board**, always in view, holds:
  - the Lead bar, from the Predator's goal (0) to the Prey's (10);
  - the round and its length;
  - facts such as distance or publicity;
  - the step strip;
  - one line telling each user what to do now.
- **Choose:** each user sees only the hand of the side they play, as cards. Cards whose
  requirements fail are dimmed and say why. Both sides show face down as Picked or Choosing.
- **Roll:** a face-off of the two revealed cards, each side's modifiers and its roll.
- **Advantages:** a card per Advantage with a − / + counter. The text changes to the escalated
  amount as the count rises.
- **The GC's drawer**, collapsed, holds the setup, each side's fields, pending document changes,
  End and Delete.

See "Dramatic Conflicts (M7)" in `docs/design/architecture.md` for how the window runs a round, and
for the readings and simplifications.

## Intel: what a side learns, and what outlasts a conflict

- **Organization secrets** (p372, p379–381):
  - Intelligence reveals a goal, the full history, or a player or special character's profile.
  - Reconnaissance reveals a Site (where it is and what it is), a Rating, or a standard character's
    stat block.
  - Transfer finds where a known Site is, and the HQ once every Site is found.
  - Revelation gives away the winner's own organization's history, goals, Ratings and Sites, and in
    an infiltration its characters too.
  - Pieces: 1, and 1 more for every 2 picks beyond the first. Transfer adds 1 for every 3 beyond the
    first, and Revelation gives 1 a pick.
  - An infiltrator who wins learns every Rating and goal, the standard characters' statistics and
    the special characters' code names (p381).
- **Relocate** (p380) moves Sites somewhere the Predator doesn't know. They still know the Sites
  exist.
- **Free-form:** Slip draws out clues or secrets (p372, p384, p388), and Extract File copies files
  (p375). The GC writes down which.
- **Effects that outlast a conflict:**
  - A back door: a later hack of that computer starts 1 above it (p371, p375). It lasts until purged
    (p376).
  - Silhouettes: +1 each with hacking checks against that invader for the rest of the mission (p375).
  - Access Point: up to 4 hours of hacking with Internal Access (p379), from a terminal at the
    system's Power Rating − 2 (p374).
  - Free Time: up to 3 unobserved hours. Coming back late takes a Bluff check against DC 20 + 4 ×
    Goals (p379).
  - Conspiracy: the characters turned stay neutral and out of the organization's fights for the
    mission (p379).
  - Control: a hacker who wins owns the system and its core commands until it's hacked back (p376).
  - A Prey who holds out bars trying again this mission: the brainwasher and their group from that
    Prey (p372), the hacker from that system (p376), the infiltrator from that organization (p381),
    the interrogator or seducer from that Prey (p384, p390).
  - An interrogator who cracks the Prey starts a later interrogation of them 2 lower, at least 1 (p384).
  - Converted: an infiltrator a Convert's seduction won over serves the organization until the
    mission ends, with a Will save against its Impress bonus at each scene's end (p379).

## Played out beyond the round (M50)

- Chase Attack and Defense count in combat against the other participants for 1 full round (p369).
- A brainwashing Crisis save failed snaps: 1d3 temporary Wis and Cha (p372).
- Convert and Romance are seductions that play only the rounds given to them (p60, p379).
- Showdown and Confront are fights whose end decides the conflict (p380, p387).
- Raid, a lost Showdown and a failed late return give the Prey dice as many as the Lead, for a
  Surprise Chase, Surprise Combat or Wanted event on the Predator (p379–380).
- A Raid's Predator must then escape: the infiltration waits for the GC's Escaped (nobody wins, no cover blown) or
  Caught (the Prey wins) (p380; M143).
- A Profile's Predator rolls Investigation/Canvass Area or Search/Perception on arriving (p387).
- A seduction favor won with a Strategy Table 6.17 marks ** adds the time it takes to that round (p390).
- Smash comes from altitude: a powered aircraft 200 ft. above holds a point for each Lead point's
  distance (p367). In Step 4, drivers, pilots and runners take 1 half action (p367).

## Core commands (p376)

What a computer's legitimate users do without a check, and a hacker who owns it does at will:
- Alter/Delete Records (per Falsify/Forgery), Authorize/Restrict User, Change Network Structure,
  Delete Program, Execute Program, Power Down, Use Peripheral (each 1 full action, or per device
  use; a remote skill check is −4), View File (1 half action to call up, then pages a round by Int
  and Wis above 10), Search System (Table 2.33's time, no check).
- Extract File and Upload Program take full rounds equal to the Complexity DC over the lower Power
  Rating of the two computers, rounded down, at least 1. With no known Complexity, the GC sets a DC
  from 10 to 60.
- Initiate System Purge clears foreign programs, viruses and back doors. It takes 1 minute + 1 per
  foreign program of a higher Power Rating than the system's.
- During a hack, the Core Command Advantage gives 1 command a pick, but no purge, power down or
  lock-out. Seize Control runs or stops 1 program, or takes 1 device until Step 2 of the next round.
  A failed Probe check gives its winner 1 command at once.
- The Intel window lists what each side knows, the effects and the log. See "Intel" in
  `docs/design/architecture.md`.

## Endings and quick versions (M60)

- **A chase's end** (p369):
  - The Predator's win halts the leaders adjacent to each other, and everyone else at Table 5.1's distance. The
    Predator's team gets a half-action surprise round, the Prey's vehicle can't move, and the Predator may apply 1
    Impact Advantage first.
  - The Prey's win lets them escape for the scene and apply 1 Crisis Advantage to the Predator.
- **Impact's leap** (p369): with the GC's permission, those in the winner's vehicle may leap onto the target. It's an
  Acrobatics/Jump check that must clear 5 ft. Falling short means falling damage plus 1d6 collision damage for each
  10 MPH. The system reads it as a standing long jump at −4 (p109).
- **Stress** from a conflict's Advantages can't be recovered until it ends (p369, p384, and each conflict's
  Stress).
- **Quick versions:**
  - Hack (p373): a Complex Task with Challenges equal to the system's Power Rating, at Computers (Int) against a
    Sys-Op's Computers + 10, or Threat Level + 15.
  - Interrogation (p382): one Intimidate (Str or Wis) check against the Prey's Bluff + 10, with Table 6.11.
  - Manhunt (p384): a Complex Task with Challenges equal to the starting Lead, at Investigation (Wis) against the
    Prey's Blend + 10, with Bribe and Language.
  - Mismatched chase (p366): one opposed check.
- **Altered memories** (p370): a Medicine/Therapy Complex Task with 5 Challenges of 1 hour, at DC 20 + the
  brainwasher's Manipulate bonus. Failure bars further tries this mission.
- **The vehicle defense system** (p283): outside a chase, it catches moving vehicles behind within 25 ft. × its Power
  Rating. In a chase, it catches the Predators when the Prey's Lead is no greater than its Power Rating. Either way,
  each makes a Maneuver check against the Crisis DC or crashes.
- **4 or more legs** carry 50% more at each load, rounded up (p349).

## The endings a winner picks, and their locks (M123)

- **An infiltration** (p381). The Predator's win, beyond the intel, gives one of: stay inside (no rounds until they seek
  a new benefit, when it goes on at Lead 2; meanwhile they learn the new goals, henchmen and Site benefits, make outside
  contact freely, Request with the organization's Tools, and may slip away at any time); steal or destroy 1 Site
  benefit and escape for the scene, their cover blown; or a quick ambush on the mastermind or a slow one on another
  special NPC. The Prey's win, beyond the blown covers and the bar, gives one of: eject (with legal protection, legal
  action costs 4 Reputation or $200,000); string along (Lead 8, +1 error range on the Predator's checks and 2 defence
  dice for the Prey, cumulative each time); or a slow ambush with 4 free action dice.
- **A manhunt** (p388). The Predator's win: move in with a slow ambush's edge, or keep tabs (Lead 1, the next day).
  Called off for publicity (p384), it bars that Predator from any manhunt this mission.
- **A brainwashing** (p372). The Predator's win: the Prey forgets 1 event of up to 24 hours for good, or performs 1
  compelled act as a Persuasion success at up to −18, never one that exposes them.
- **A spurned seduction** (p390): the Prey's disposition toward the Predator can't rise in any way this mission.
- **Conspiracy's second stage** (p379): an extra pick may win over a character already neutral to both sides, now
  Friendly to the Predator, Unfriendly to the organization, and joining the Predator in combats and chases.
- **A failed Trace** (p376) is enough to start a manhunt on the one it located.
- **A Transfer's posting** (p380–381): a Showdown is with the mastermind only once the infiltrator is posted to the HQ.
- **A Confront** (p387): both sides carry only their Possessions.
- **A team chase's end** (p369): everyone but the leaders is at Table 5.1's distance.
- **Profiling delay** (Table 6.15, p387): 1d4 hours before, about the same time, 4d4 minutes, 2d4 × 10 minutes, 1d6
  hours or 4d6 hours after the Prey, by Lead 0–5.
- **Manhunt modifiers** (Table 6.14, p386): −1 to the Prey's check for each member of its group above 3.
- **A performance aircraft** (Table 6.2 *, p367) may close to 200 ft. a Lead point to engage other aircraft.
- **Each participant makes the Crisis** (p369, p372): each who fails crashes or snaps; a side fails only when every
  participant did. In a chase, each vehicle's driver makes it for the vehicle.
- **Time** (p367–389): each round takes its length on the game clock unless a combat runs alongside (the
  `conflictAdvancesTime` world setting, on by default).
- **Being there** (p370–389; M143): a brainwashing's Predator gives at least half of each round (its Prey all of it);
  a hack's sides half, rounded down, 1 combat round at least; an infiltration's Predator all of it, its Prey half; an
  interrogation's and a seduction's sides half, rounded up; a manhunt's sides 4 hours a day. The board says so.

## Hacking and interrogation (M124)

- **A hack alongside a combat** (p373): Step 1 before the first Initiative Count, Steps 2–3 at the Predator's, Step 4
  across the round. A hack round lasts its Table 6.6 time in combat rounds, rounded up.
- **File transfers** (p375–376): full rounds by the Complexity DC over the lower Power Rating, after any Research for
  an unknown file; −4 on the hacker's check while it outlasts the round.
- **Violence and torture** (p382): an act of violence needs at least 5 lethal damage or 1/4 the target's wounds,
  whichever is lower; torture a critical injury, or 10 or 1/3. Most such acts expose (p437–438): torture is brutal
  force under an honor code, and violence against a bystander is harm, flagged for the GC (M143).
- **Incentives stack** (Table 6.11, p383). Duress is one choice. A Prey free to leave refuses the daggered acts and,
  as the dagger stands on the Incentive heading, every incentive.

## The audit of December 2026 (M216)

Each conflict read against its chapter again. What changed:
- **All conflicts:** a Crisis is rolled before the Lead ends the round's conflict (p365 Step 3). A threat doesn't lift
  a conflict round's result cap (p365, p90). A flat side's natural 20 is a critical only once the GC spends a die on
  it, and its natural 1 only once the other side does (p98).
- **Chase:** gliders, parachutes and balloons (UNP, WND) hold no Smash (p367). Insane Stunt opens That's Impossible! on
  foot or in a personal vehicle only (p83). Bail Out!'s Long Gone crash takes the side out of the chase (p193, p367).
  The Predator's win traps the Prey's vehicles for the scene (p369). A mismatched chase can't be played in rounds
  (p366).
- **Hacking:** the Trace, Probe and Security software a side's computer runs is read into the conflict; Security
  software is the system's Security Power Rating (p279, p374). The quick hack keeps hacking's tags (p373).
- **Interrogation:** an act of violence never lowers a worse duress (Table 6.11). The 2-lower start against a Prey
  cracked before counts once (p384).
- **Infiltration:** stringing the Predator along a second time grants 4 dice (p381).
- **Brainwashing:** Breaking Points halves rounds as the Predator only, Hold Out doubles them as the Prey only
  (p210–211). A failed memory task bars another this mission (p370).
- **Manhunt:** the Wanted event's police have no publicity limit (Table 6.13, p406). A GC's publicity edit at the
  limit calls the hunt off at once, and a called-off hunt also hides the Prey for the scene (p384, p388). Only one
  Table 6.14 money-spent row counts.
- **Seduction:** favors owed outlast the seduction, called in with no Lead cost (p389, p492).
- **Revelation's dice** come one a fact given away, as the GC applies them (p372, p380).
- **Therapy and R&R** wait while the character or their patient is in a running conflict (p145, p151).

Readings kept, with reasons, in `docs/design/architecture.md` ("Dramatic Conflicts (M7)" and "The Dramatic Conflicts
audit (M216)"): Stress hits the losing side; the Core Command Advantage can't restrict a user; a mismatched chase
stays `>` double, as the helicopter example needs (the motorcycle example reads Table 6.2's personal ground as 50
ft.); Relentless Pursuit's and Jackrabbit Start's extra Lead Advantage in either role, as printed.
