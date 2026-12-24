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
by ±2, or let the players choose, but never above 20 (p425). The adjusted TL changes the mission's difficulty and
XP by itself. Its Reputation and Net Worth rewards change by **Table 7.5**:

| TL adjustment | Reputation reward | Net Worth reward |
| --- | --- | --- |
| Decreased by 2 | −2 | −$100,000 |
| Decreased by 1 | −1 | −$50,000 |
| Increased by 1 | +1 | +$50,000 |
| Increased by 2 | +2 | +$100,000 |

Each character's XP and rewards use the lower of the adjusted TL and their Career Level (p425, p440). Game Control's
Threat Level panel stores the step, and shows what it changes before applying it.

**Mission structure:** an **Intel Phase**, then 2 or more **scenes**, each standard or dramatic.
Dramatic scenes change the math (p426):
- GC dice explode on both 1 and the maximum.
- Each opponent's starting or current Initiative doubles, to at most 50, and the GC may spend dice
  to raise an opponent's Initiative Count at any time.
- After an attack hits an NPC, the GC may spend dice to raise its Defense against that attack by
  their roll, which may make it a miss.
- The GC may put up to 3 dice on a DC, not 1.
- Anyone who dies in one can't return, even with revolving door, so no special NPC cheats fate
  from death there.
- A dramatic scene scripted ahead is a complication that adds XP (p435). Prompting one in play costs
  4 GC dice and adds none (p400).
- A Tactician's Seize the Moment (p84) makes one round of a fight count as the other kind of scene. The system's
  dramatic-scene readers see that round flipped (M107).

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

**Rewards:** Reputation or Net Worth by Caliber (Table 7.10), plus a Profession/Accomplishment check. A failed
critical objective withholds the Caliber's base reward (p441); the system still pays the Threat Level shift and the
Accomplishment check (M125).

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
- **Ammunition (p447):** a standard NPC carries 1 stockpile per weapon and a special NPC 3. The system counts NPCs'
  shots by default (the `npcAmmo` setting); extra stockpiles bought with XP go to every weapon (M125).
- **Big budget and shoe string** (p408, p410) move NPCs' gear a Caliber up or down, as they do agents' picks.

**PI caution:** the sample NPCs on p455+ are setting material. Their statistics are OGC under AEG's
designation, but give them generic names if they're ever shipped.

## Disposition (Table 7.14)

- Each NPC has a **disposition** toward each PC. From best to worst: Helpful, Supportive, Friendly,
  Intrigued, Neutral, Aloof, Unfriendly, Hostile, Adversarial. All start Neutral.
- Each grade sets check modifiers (Intimacy / Fondness), Loyalty, Combat entry and Priority.
  - **Intimacy checks** take the modifier and an error range increase: Blend/Stealth,
    Bluff/Deception, Impress/Influence and Performance, Intimidate/Coercion and Domination,
    Networking/Endorsement. Oddly, a friendly target is *harder* to deceive (−4 at Friendly).
  - **Fondness checks** take the modifier and a threat range increase (good grades) or an error
    range increase (bad): the Bribe checks, Cultures/Communication, Impress/Persuasion,
    Medicine/Therapy, Networking/Mediation, Sense Motive/Innuendo, Streetwise/Haggle, Tactics/Rally.
  - **Loyalty** is a d20 target to side with someone. **Combat** is an Impress/Persuasion DC to
    recruit the NPC into a fight, and a d20 target for it to join on its own. **Priority**
    multiplies the time of Disposition-tagged checks.
- Disposition shifts by at most 2 grades per mission, and no NPC takes more than one automatic
  shift from an ability each mission.
- **Which checks shift a disposition: the book says it two ways.** "Shifting Disposition" (p459)
  lists Impress/Influence, Impress/Persuasion, Impress/Seduction, Intimidate/Domination,
  Manipulate/Slander and Networking/Endorsement. The skill chapter's own check text (p134–147)
  moves a disposition with Influence, Performance (a crowd's), Domination, Slander and
  Endorsement; Persuasion's text (p135) moves none, and Seduction is a Dramatic Conflict (p387),
  not a check. The system counts a check either place names (`SHIFT_CHECKS` in
  `module/rules/disposition.js`): Influence, Performance, Persuasion, Domination, Slander and
  Endorsement. Seductive's +4 (p452, "all skill checks made to shift disposition, and as part of
  any seduction Dramatic Conflict") goes by that list and the seduction conflict, for an NPC's
  quality and for a Test Subject's. It doesn't go by the Disposition tag, which marks every check
  a disposition changes (F-329).
- Villains are immune. PCs and villains have no disposition; shifting one gives the shifter ±2 or
  ±4 with Intimacy and Fondness checks against them until the scene ends (p460).
- In the system, the social checks shift dispositions themselves (M27). Persuasion recruits against the
  Combat DC once a combat for each side (p460).
- Contacts and snitches build on this system: Table 7.15 caps what a snitch knows by the check's
  margin and their Competence: grade III for anyone but a villain, VII for a minion, X for a henchman or
  mastermind. The GC may spend 1 die (2 for a special NPC or henchman) so the NPC knows nothing; never a mastermind
  (p461–462). Cheating fate costs 4 GC dice, 3 for a henchman and 2 for a mastermind (p400, p449–450).

## Campaign qualities (p407+)

- There are about 60. Each can carry an XP modifier (±), a GC action-dice cost, and/or a "Seasons
  Only" restriction.
- They change core values: critical injury thresholds, DCs, action dice, feat and attribute
  progression, Caliber shifts, CQB range, historical cost multipliers, and so on.
- **So core thresholds must be data-driven world settings, not constants.**
- There are 60 in all: 16 on p408, 19 on p409 and 25 on p410. Scripted into a mission or season,
  a quality changes the base XP by its listed amount. Added during the Intel Phase for its GC dice
  (only those with a price, never seasons-only ones), it changes nothing.
- Each genre (p411–424) suggests a handful: apocalyptic, martial arts ("chop sockey"), conspiracy,
  espionage, horror, light-hearted, military, near future, pulp, street, western.
- The system's list, with what each does and whether it applies itself, is
  `module/rules/campaign-qualities.js`. The architecture notes list the readings and the
  reminders.

## Mission rewards in detail (p437–442)

- **Complications:** the first critical objective and the first dramatic scene are free; each
  more adds 25 or 100, and none of either takes 50 off. Exposure objectives add +0 (honor code,
  cooperation), +25 (incidents, anonymity) or +50 (noise). Gear restrictions add 25–150. Table
  7.9 security devices add PR × a multiplier. A time limit adds 50. An ignored complication counts
  half, rounded up.
- **Bundle:** −10 × Caliber per pick, −1 per Common Item.
- **Net Worth scale (p223, p442):** the GC may divide every Net Worth value by the same number: the Net Worth sidebar
  suggests 5, 10, 100 or 1,000 (p223), and the rewards' note 1/100 or 1/1,000 (p442); rewards and modifiers fall
  by the same fraction. The setting offers exactly those five scales. The system's `netWorthScale` setting scales every Net Worth amount it works out, and new
  agents' start, but leaves what agents hold.
- **Exposure (Table 7.7):** each infraction costs Reputation or $50,000 of Net Worth per point,
  at once; half, rounded up, if committed to stop something at least as bad.
- **Standing (p442):** below 0 is burned (no mission gear). Below −20 or −$1,000,000 is targeted
  for liquidation: at each mission's start, 1d20 ≤ 4 + consecutive missions brings Marked for
  Death.
- **Accomplishment (p148):** DC 15 + 2 × TL. It adds +1/+2/+4 Reputation or
  $50,000/$100,000/$200,000 (success, threat, critical), or −2 / −$100,000 on an error.
- **Triumph (p99):** +10% XP to the whole team, once a mission, after the multiplier.
  **Crossroads Titles (Table 1.16, p56):** Weathered +5%, Crafty +10% XP. Seasoned +1 and
  Hardened +2 action dice a session.
- **Subplots (p55):** each active Subplot adds 25 XP × TL, and each completed one 100 × TL.

## Automation notes

- **NPC builder:** grade × TL lookups, Tier offsets, and an XP calculator (milestone M6).
- **Mission ledger:** bundle deductions, complications halved when ignored, the 750-per-scene cap,
  and the per-character multiplier.
- **GC action-die pool:** its size and die type vary by NPC type.
- **Events, security, exposure (M32):** the GC events and Tables 7.2–7.3 are `module/rules/events.js`, Table 7.9
  is `module/rules/security.js`, and the architecture notes say what the system carries out and what it flags.
  Events cost 1–4 dice (contagion up to 8), 1 fewer after a trigger, nothing when another rule prompts them.
