# Combat

PDF pages:
- order of combat: 325
- movement: 327
- attacks: 329
- injury: 333
- conditions: 342
- special rules: 345
- actions: 354 (Table 5.15)

## Order of combat

1. Flat-footedness.
2. Base encounter distance.
3. Awareness.
4. A surprise round, if any: an opposed team stealth check.
5. **Initiative:** d20 + Initiative bonus. It has no threat or error.

**Each round**, a character gets:
- 1 full action or 2 half actions;
- a bonus 5-ft step, if they don't otherwise move;
- free actions at the GC's discretion.

## Fluid Initiative (Table 5.2)

Each character's Initiative Count **changes every round**, by at most ±10 per round, depending on
what they do.

| Count | Effect |
|---|---|
| 50 or more | The character's next action must be Press. |
| 0 or less | The character is **reeling** and flat-footed. The count goes up by 20 (to a minimum of 1). |

There is an optional static-initiative variant. **Foundry's combat tracker needs a custom
override** for this.

## Actions (Table 5.15, p354)

- Four groups: Attack, Initiative, Movement, Tricks.
- Each action lists its Time, Shots, Fire Modes, error-range modifier and tags (IDL, PRF).

## Attacks (p329–332)

- **The roll:** d20 + attack bonus against Defense. There are no automatic hits or misses. Threat
  range starts at 20 and error range at 1.
- **Criticals:**
  - Spending action dice turns a threat into a **critical hit**.
  - The opponent's dice turn an error into a **critical miss** (effects in Table 5.4).
  - Any negative result counts as an error.
- **Triumph** (75+): see [core-mechanic.md](core-mechanic.md).
- **Penalties:**
  - Untrained: error range +2, and −4 Initiative.
  - Firing into melee: −4, and error range +2.
- **Range bands:** Melee (reach), CQB (up to 30 ft.), Long.

## Damage: special characters (p333+)

- A normal hit reduces **vitality**. A critical hit reduces **wounds**.
- **Wound thresholds:**

| Wounds | State |
|---|---|
| 0 vitality, or wounds below max | Fatigued |
| 0 | Unconscious |
| −1 | Dying |
| −10 | Dead |
| −25 | Body destroyed |

- A single hit of 25–49 or 50+ damage calls for a Fortitude save, or a roll on the **Table of
  Ouch**. Those injuries take whole missions to heal.

## Damage: standard NPCs, animals and objects

- There's no vitality. Instead, the target makes a **Damage save**: d20 + bonus against 10 + ½ of
  the damage it has taken **so far this scene**.
- **On a failure:** dead, or unconscious if the damage is subdual or stress.
- The *tough* quality adds extra failures before that happens.
- **Objects:** they break, then are destroyed. Large and bigger objects need 3/6/…/18 failures.

## Damage reduction and types

- **DR `X/Y`** reduces lethal damage. **AP (n)** reduces DR. If DR brings damage down to 0, the
  target still takes 1 subdual damage.
- **Resistance** applies per damage type, after DR.
- **Damage types:** lethal, acid, bang, cold, collision, contagion, electrical, explosive, falling,
  fire, flash, heat, laser, sneak attack, stress, subdual, vacuum. Each has its own AP, persistence
  and stress-conversion rules.
- **Stress** thresholds are multiples of Wis: Shaken I–IV, then Drained.
- **Subdual** thresholds are multiples of Con, with knockout durations.

## Conditions (p342, ~44)

Baffled, Bleeding, Blinded, Bound, Buried, Crouched, Dazed, Dead, Deafened, Destroyed, Drained,
Dying, Enraged, Entangled, Exhausted, Fatigued, Fixated, Flanked, Flat-Footed, Frenzied,
Frightened, Held, Helpless, Hidden, Incompetent, Invisible, Mute, Nauseated, Paralyzed, Pinned,
Prone, Reeling, Shaken I–IV, Sickened, Sleeping, Sprawled, Stunned, Terrified, Unconscious,
Vulnerable.

These map onto Foundry's `CONFIG.statusEffects` and Active Effects.

## Other rules

- **Cover** (Table 5.10):

| Cover | Defense | Reflex |
|---|---|---|
| ¼ | +2 | +1 |
| ½ | +4 | +2 |
| ¾ | +6 | +3 |
| Total | +8 | +4 |

  A shot that misses only because of cover hits the cover instead.
- **Special rules (p345+):** attacks of opportunity, blast (with blast increments), damage
  conversion, deviation, gas spread, size, suffocation, underwater, vision and hearing, and
  terminal situations.
- **Grapple:** Athletics against Athletics. The target is *held*, and both sides become
  *vulnerable*.
- **Vehicle combat:**
  - A vehicle's Defense adds the driver's Dex, plus any Acceleration/Turning advantage over the
    attacker.
  - A critical hit rolls d20 on Table 4.72 by vehicle class (Controls, Engine, Fuel, Occupant,
    Traction, …).
  - Vehicles have a signature Defense against guided weapons.

## Automation hotspots

1. Fluid Initiative (a combat tracker override).
2. Two damage models: vitality/wounds, and the scene-accumulated Damage save.
3. 17 damage types, each with its own AP, persistence and stress behavior.
4. Stress and subdual thresholds as multiples of attributes.
5. Fire modes, recoil against Str, ammo codes and stockpiles.
