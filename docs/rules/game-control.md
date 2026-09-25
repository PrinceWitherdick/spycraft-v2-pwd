# Game Control

PDF pages:
- GC action dice: 399
- events: 401
- campaign qualities: 407
- missions: 425
- mission design: 428
- NPC design: 443
- sample NPCs: 455
- disposition, contacts and snitches: 459–463
- advice: 464

## Threat Level and missions

**Threat Level (TL)** = total Career Levels of the team ÷ 5, rounded up (1–20). The GC may adjust it
by ±2.

**Mission structure:** an **Intel Phase**, then 2 or more **scenes**, each standard or dramatic.
Dramatic scenes change the math:
- GC dice explode on both 1 and the maximum.
- NPC Initiative doubles.
- …and more.

**Mission design, in five steps:**
1. **Plot.**
2. **Motivation:** Caliber I–V, and the mission bundle.
3. **Objectives:** XP per Table 7.6.
4. **Complications:**
   - dramatic scenes;
   - security devices (Table 7.9), with detect/disable DCs and XP;
   - a time limit (+50 XP);
   - exposure;
   - campaign qualities.
5. **Rewards.**

Base XP is capped at 750 per scene.

## XP

1. **Base XP** = NPC XP + objective XP + complication XP.
2. **Action dice:** each character also gets +25 XP per action die awarded to them, capped at 25 ×
   Career Level.
3. **Multiplier:** the total is multiplied by the **lower of Career Level and TL**.
4. **Adjustments:**
   - Triumphs and Crossroads titles add percentages.
   - Each mission bundle pick subtracts 10 × Caliber.

**Rewards:** Reputation or Net Worth by Caliber (Table 7.10), plus a Profession/Accomplishment check.

## NPCs (p443–458)

**Types:** Standard, Special and Animal.

**Grades instead of numbers.** Each statistic is graded **I–X** and looked up by TL in **Table 7.11**.
The graded statistics are:
- Initiative, Attack, Defense;
- Resilience (all saves);
- Damage Save;
- vitality/wounds (special NPCs only);
- Competence (the default skill bonus).

Skilled skills use Table 7.13.

**Stat block shape** (not a real NPC):

```
Name (Standard NPC — 33 XP): Init IV; Atk V; Def VI; Resilience V; Damage Save VI;
Competence VI; Skills: …; Wealth III; Weapons: 1 × Caliber I; Gear: …; Vehicle: …;
Qualities: …
```

**Other NPC rules:**
- **Defaults:** attributes default to 10, and Career Level = TL.
- **Tier I–V** shifts the TL used for lookups: I is TL−4, II TL−2, III TL, IV TL+2, V TL+4, held
  to 1–20 (p454). The commander quality builds one minion at TL+2 (p449).
- **XP:**
  - the sum of the grades (Wealth included), plus the cost of each quality (about 70, each with an
    XP cost), plus gear adjustments: +1 per extra item or Caliber raise, −2 per starting item given
    up, +1 per 2 extra ammo stockpiles (p447);
  - qualities can't take it below half the grades, rounded up; it's never negative (p448, p452);
  - the GC may nudge it by up to 10 either way (p457);
  - special NPCs count ×4, and "full" special NPCs add 300 per scene;
  - each NPC type counts once per mission.
- **Criticals:** standard NPCs can only activate criticals if they have *prodigy* or *treacherous*.

**PI caution:** the sample NPCs on p455+ are setting material. Their statistics are OGC under AEG's
designation, but give them generic names if they're ever shipped.

## Disposition (Table 7.14)

- Each NPC has a **disposition** toward each PC. From best to worst: Helpful, Supportive, Friendly,
  Neutral, Aloof, Unfriendly, Hostile.
- Each grade sets check modifiers (Intimacy / Fondness), Loyalty, Combat entry and Priority.
- Disposition shifts by at most 2 grades per mission.
- Contacts and snitches build on this system.

## Campaign qualities (p407+)

- There are about 60. Each can carry an XP modifier (±), a GC action-dice cost, and/or a "Seasons
  Only" restriction.
- They change core values: critical injury thresholds, DCs, action dice, feat and attribute
  progression, Caliber shifts, CQB range, historical cost multipliers, and so on.
- **So core thresholds must be data-driven world settings, not constants.**

## Automation notes

- **NPC builder:** grade × TL lookups, Tier offsets, and an XP calculator (milestone M6).
- **Mission ledger:** bundle deductions, complications halved when ignored, the 750-per-scene cap,
  and the per-character multiplier.
- **GC action-die pool:** its size and die type vary by NPC type.
