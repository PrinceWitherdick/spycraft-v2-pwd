# Core mechanic

PDF pages: action dice 63–65, skill check specials 98–99, combat criticals 331–332, GC dice 399–400.

## The check

**d20 + bonus against a DC.** DCs usually run from 10 to 60.

- **No automatic results.** A natural 20 doesn't succeed automatically, and a natural 1 doesn't fail
  automatically.
- **Result cap.** Skill checks can't exceed a cap set by the character's ranks: 15 / 20 / 30 / 40 /
  50 / 60 (see `resultCap` in `module/rules/core-tables.js`). A threat (which needs a success under the cap, p98) lifts it. Action dice
  spent on a capped roll are added on top of the cap, not the raw total.
  The third exception (p90): a total of 75 or more is a Triumph whatever the rank. The total is the one the page's
  Example 2 works out, the capped result plus the action dice ("to 40, not 41 … if the total breaks 75"), so
  `resolveCheck` judges a Triumph on the result after the cap. What a roll stood over its cap doesn't count toward
  the 75 (audited 2026-12-24; no errata found).

## Threats and errors

**Threat.** The check succeeds and the natural roll is within the threat range, which starts at 20.
- The roller may spend 1 or more action dice to turn it into a **critical success**, or a
  **critical hit** in combat.
- Some options widen the threat range. Others push it "beyond 20", which means no threat is
  possible.

**Error.** The check fails and the natural roll is within the error range, which starts at 1 and
can't drop below 0.
- The **opponent**, usually the GC, may spend action dice to turn it into a **critical failure**
  or **critical miss**.
- Untrained checks widen the error range by 2.
- Any negative result counts as an error.

**Triumph.** A result of 75 or more on a check that succeeds (`TRIUMPH_RESULT`; p99), whatever the rank (p90).
- The team gains +10% XP, once per mission.
- For skills, disposition shifts (p99). For attacks, a free 1-die critical hit, stress on witnesses
  and a morale check (p332–333).
- In an opposed check, only the winning side can score a Triumph.

**Standard NPCs** can only turn threats into criticals if they have the *prodigy* quality (skills)
or *treacherous* quality (attacks).

## Action dice (player characters)

**Pool.** Set by Career Level, via `actionDice(level)` (Table 1.3):

| Level | Pool |
|---|---|
| 0 | 2d4 |
| 1–5 | 3d4 |
| 6–10 | 4d6 |
| 11–15 | 5d8 |
| 16–20 | 6d10 |

- The team gets +1 die for every 2 points by which the mission's Threat Level exceeds the team's
  average level.
- Dice **explode**: roll again on the maximum and add.
- Unspent dice are lost at the end of the session.

**Uses:**
1. **Boost a roll.** Add dice to a check after rolling, until the outcome has been described.
   - Damage rolls: at most 1 die.
   - Can't boost attribute or vitality rolls, or take 10/20.
2. **Defense.** +2 Defense for as many rounds as the die shows. Only one at a time.
3. **Activate your own threat** as a critical.
4. **Activate an opponent's error**, if the opponent is in line of sight. More dice give a bigger
   critical-miss effect.
5. **Heal.** Outside combat, each die heals vitality equal to its roll, or 2 wounds. In combat this
   needs the Refresh action.
6. **Request check** for gear. Spend dice equal to the item's Caliber (see [gear.md](gear.md)).
7. **Hail Mary:**
   - 1 die cancels the untrained error penalty;
   - 3 dice remove the result cap;
   - 4 dice make a passive or secret check active.

**Restrictions:**
- Dice are spent only on yourself.
- **Doubled** abilities roll 2 dice for each die spent, and never more than 2.
- **Bonus action dice** granted by abilities use the character's current die type.

**Earning.** The GC awards dice during play. Each awarded die is also worth 25 XP, up to 25 × Career
Level per serial.

## Action dice (Game Control)

**Pool.** Number of PCs present + 2 × mission Caliber, each session. The GC gains more dice for:
- each hint given;
- each Caliber increase;
- each Subplot activated;
- each die awarded to a player.

**Die size** depends on the NPC:

| NPC | Die |
|---|---|
| Standard | d4 |
| Minion | d6 |
| Henchman | d8 |
| Mastermind | d10 |
| Boosting a DC | d12 |

- Being story-critical raises the die one step.
- In dramatic scenes, GC dice explode on both 1 and the maximum.

**Uses:**
- Boost an NPC's roll or Defense. Defense works as an agent's does: +2 for as many rounds as the die
  rolls, one die at a time (p64).
- Boost a DC (1 d12 per check), before the check is made.
- Activate an NPC's threat, or an error by an NPC's opponent.
- Heal an NPC.
- Promote a standard NPC (2 dice).
- Save a special NPC from death or capture (4 dice). It escapes, its XP counts as if defeated, and it
  can't return that mission.
- Add a campaign quality.
- Make a scene dramatic (4 dice).
- Trigger events (1–4 dice).

## Automation notes

- A threat is activated by the **roller**, but an error is activated by the **opponent**. The chat
  card needs buttons for both sides, with permission checks. It should also stop further boosts
  once an error has been activated. See `docs/design/architecture.md`.
- Passive and secret checks are rolled blind by the GC (p91).
  - Passive checks can't be boosted and get no synergy.
  - Secret checks get synergy and can be boosted, at the roller's own risk, since they can't see the
    result.
