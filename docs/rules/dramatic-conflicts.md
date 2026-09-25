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
- **The cards and tables disagree in five places**, and the chapter's tables win:
  - "Go, Go, Go!" is Lead/Crisis and Parting Shot is Attack/Crisis; the cards swap them.
  - Attack Run is Attack/Lead and Close In is Pause/Stress; the cards swap them too.
  - Detour and Double Back need Acceleration *and* Turning; the cards say "or".
  - Fluster gives Lead and Shred; the card says Stress.
  - Show of Strength needs Goals 5+; the card says Lead 4–6.

## Organizations (p391–397)

- An organization has five **Power Ratings**: Goals, History, Image, Sites and Tools.
- **Tools** raises per-category Caliber limits above II for Faction gear picks.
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
(6.18–6.22) aren't encoded: a side's Ratings are entered by hand.

## The tracker (M7)

See "Dramatic Conflicts (M7)" in `docs/design/architecture.md` for how the window runs a round, and
for the readings and simplifications.
