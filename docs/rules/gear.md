# Gear

PDF pages:
- basics, Common Items and kits: 213–217
- using the gear system: 217–224
- column key and Table 4.8: 225–227
- pick tables 4.9–4.62: 228–277
- item descriptions: 278–323 (weapon qualities on 303–304, upgrades around 317, ammo on 321–323)

## Picks, not purchases

Characters don't buy gear with money. They **pick** it. There are seven categories, each with a
letter code (`GEAR_CATEGORIES` in `module/config.js`):

| Code | Category |
|---|---|
| E | Electronic |
| G | Gadget |
| R | Resource |
| S | Security |
| T | Tradecraft |
| V | Vehicle |
| W | Weapon |

- Every pick table is divided into **Caliber I–V**.
- A pick may be any item at or below the mission's Caliber.

## Wealth (p217–220)

- **Wealth** = the class Wealth total + Cha modifier (if positive).
- It is split across three pools, each 1–10. Moving points between them later costs 2 for 1.
  - Each pool starts at 1, and Wealth points raise it: the first example on p217 turns Wealth 3
    into 2/2/2. The second example (Wealth 12 as 4/4/4) doesn't fit that. The system follows the
    first example.
  - **Lifestyle** (Table 4.1): home, how many people it houses, a personal vehicle Caliber, and an
    **Appearance modifier** (−2 to +4). The modifier applies to Cultures, Impress, Networking and
    Profession checks.
  - **Possessions** (Table 4.2): permanent personal picks, written as count/Caliber, e.g.
    `1/II, 3/I`.
  - **Spending Cash:** $100 × SC × SC at the start of each mission.
- **Carrying capacity and encumbrance:** Tables 4.3–4.4 (p220).
- **Reputation / Net Worth:** Faction characters start with 2 Reputation; Freelance characters start
  with $100,000. 1 Reputation is worth $50,000.

## Each mission (the Intel Phase)

1. **Optional mission bundle.** Each bundle pick reduces base XP by 10 × Caliber.
2. **Class gear picks.** Add up the class-table codes, e.g. `3T, 2R`.
3. **Charisma adjustment.** The Cha modifier adds or removes picks. Freelance characters take bonus
   picks from E/S/V/W; Faction characters from G/T/V/R, limited by their organization's Tools
   rating.
4. **Team pick.** Three players each give up 1 pick to get 1 pick at Caliber + 1.
5. **Common Items.** Wis score at creation, then ceil(Wis/3) each mission, at least 1. They are
   limited to a ±1 gear modifier.
6. **Reserve picks and Reserve Items.** Held back for use in the field, up to the Wis modifier in
   total. Each rise in Caliber adds 1 Reserve pick (any category) and 3 Reserve Items beyond that
   limit (p223).

**In the field (p221–224):**
- **Request check.** Spend a Reserve pick and action dice equal to the item's Caliber. Roll d20 +
  Request bonus against **DC 10 × Caliber** (`requestDc`).
  - It has no threat or error.
  - It needs 1 minute of communication.
  - Delivery time comes from Table 4.5.
  - Retrying costs a new pick and new dice.
- **Gear check** (for Reserve Items): d20 + gear check bonus, needing more than 20.
- **Other options:**
  - liquidating Wealth;
  - spending Reputation or Net Worth for picks: Caliber I–V costs 2/4/6/8/10 Reputation, or
    $100k–$500k;
  - trading picks in for others from the same category;
  - the mission's Caliber changing.

**End of mission:**
- All mission gear is lost. Selling it off costs Reputation or Net Worth.
- Reputation below 0 means the character is burned. Below −20 means they're targeted for
  liquidation.

## Kits (p213–217)

Kits come in Grades I, II and III and are tied to skills' GER and GRO tags:

| Grade | Effect |
|---|---|
| I | Removes the −4 no-kit penalty |
| II | +1 |
| III | +5 to the result cap |

## Upgrades

- Some items come with an upgrade allowance (**Upg**).
- Upgrades don't depend on Caliber and are bound to one item.
- One pick can be traded for 2 × Caliber upgrades, or for a lower-Caliber item plus 1–2 upgrades.
- Firearms have three upgrade locations: optics, rail and underbarrel (Table 4.80).

## Table columns (key on p225–227)

| Category | Columns |
|---|---|
| Electronic / Gadget / Security / Tradecraft | Name, PR (Power Rating), Cap, Rng, SZ/Hand, Battery, Save, Wgt, Comp, Year, SV (Street Value) |
| Resources | PR, Year, Reputation/Net Worth, SV |
| Armor (4.13) | Armor Type (P/M/F), DR, Resistances, DP, ACP, Speed, Notice/Search DC, Upg, Wgt, Comp, Year, SV |
| Armor upgrades (4.14) | Cost, DR, Resistances, DP, ACP, Speed, N/S DC, Wgt, Comp, Year, SV |
| Vehicles (4.16–4.27) | Size, Occ, A/T (Acceleration/Turning), MPH (cruise/max), D/S (Defense/Save), Upg, Comp, Cargo, R/F (range/fuel), Qualities, Year, SV |
| Vehicle upgrades (4.28) | Cost, then SV/Time/Comp for each of ground, air and water |
| Vehicle weapons (4.29) | Cost, Dmg, E/T (error/threat), Ammo, Rng, Qualities, Time, Comp, Year, SV |
| Melee / Hurled (4.30–4.35) | Dmg, E/T, Ammo, Rec (recoil), Rng, SZ/H, Qualities, Wgt, SC (sub-category), Comp, Year, SV |
| Firearms / Heavy (4.36–4.59) | Dmg, E/T, Ammo, Rec, Rng, SZ/H, Qualities, Wgt, Upg, Comp, Year, SV |
| Weapon upgrades (4.60) | Available For, Location, Cost, SV (may be a % of the weapon's price), Time, Comp, Wgt |
| Ammunition (4.62) | Available For, Dmg, E/T, Qualities, Wgt, Comp, Cost, SV |

**Code formats to parse:**
- **SV:** an `R` prefix means restricted.
- **Ammo:** `<shots><M|S|B|D><reloads>`, e.g. `30M5`. Ammunition comes in "stockpiles".
  - For a magazine, belt or drum, each reload refills the weapon. For an internal supply (`S`) the
    reloads are loose shots: a revolver's `6S36` holds 6 and comes with 36 more.
  - Two tubes add up (`6+6S40`), and a belt may print a thousands comma (`1,000B1`).
  - Reload (p361) is a half action: a magazine, belt or drum fills the weapon, and a single-fed
    weapon takes up to 3 shots.
  - Special ammunition (p322–323): AP +3 (or +2 to existing AP), sabot bullets AP 10 (or +5);
    blank, frangible and JHP lose AP; frangible and JHP double the target's DR, and JHP adds 1d4;
    frangible's maximum range is 2 increments shorter; non-lethal is subdual with takedown over 10;
    a blank deals full damage in the same square, half adjacent, a quarter within 10 ft.; shot is
    +1 to attack and loses 1d4 per increment after the second; flechette halves dodge and Size
    bonuses to Defense; rock salt is lethal + 1d10 stress within 10 ft., else subdual + 1d6 stress;
    sabot shells add 50% to the range increment; illumination halves it; a tracer gives +2 gear with
    Autofire; match grade's calculated shot adds the Wis modifier to an aimed, braced attack.
  - Table 4.81 (p318) gives hot-loaded and subsonic damage for pistol and revolver cartridges.
- **Qualities:** three-letter codes, some with a parameter, such as `AP (3)`, `BLS (10 ft.)`,
  `NUL (2R/1U)`, `NFM (S/B/F)`. Weapons have about 40 qualities, vehicles about 45 (such as
  `APP (n)`, `HAR (n)`, `SEN (type PR)`). Some come in mutually exclusive pairs; gaining the
  opposite quality cancels both.
- **Weapon categories** (Table 4.77): 29 categories. Each has a proficiency (16 in total), a key
  attribute, an untrained penalty, a Damage save, and fire modes (single / burst / full auto).
- **Gadgets:** a **housing**, whose Size sets how many mechanisms it holds, plus **mechanisms**.
  Each mechanism costs 1 Gadget pick and has a Power Rating. Table 4.66 (p280): Nuisance and Fine
  hold 1, and every two Sizes after that hold 1 more, up to 6 for Enormous and Vast.
- **Armor DR** is printed as two numbers: against hurled, melee and unarmed attacks (except
  grenades), then against everything else (Table 4.13 note, p235).
- **Split picks:** some tables let a higher-Caliber pick become several lower-Caliber ones, e.g.
  "Any 2 Caliber I Electronic picks" at Caliber III, or 2–3 lower Mechanisms on the gadget table.
  These can't be split again.

## Approximate row counts

| Category | Rows |
|---|---|
| Electronic | ~70 |
| Gadget mechanisms | ~40 |
| Resources | ~30 |
| Security | ~30 |
| Armor + upgrades | ~60 |
| Tradecraft | ~60 |
| Vehicles | ~200 |
| Vehicle upgrades | ~20 |
| Vehicle weapons | ~70 |
| Melee / Hurled | ~95 |
| Firearms | ~250–300 |
| Heavy / explosive | ~50 |
| Weapon upgrades | ~75 |
| Detonators + ammo | ~70 |

That's more than 1,000 rows. They need a table parser, not hand entry (see `docs/extraction.md`).

**PI caution:** generic real-world items and models are fine. Named setting gadgets are not.

## Gear rules in play (M28)

What gear does beyond its columns is written as rules on each entry (`docs/design/architecture.md`, "Gear rules
as data"). These are how the system reads the book:
- **Overheat (p304):** "left unused for 10 minutes" is read as a new scene, or 100 rounds of the same combat.
- **Precision Upgrade and Reworked Action (p319–320)** apply once for each one installed, in turn.
- **Rugged** takes away fragile, or adds rugged, but never both.
- **Telescopic sights (p321)** ignore the listed increments' share of the range penalty on an aimed shot. A night
  vision or thermal sight with magnification works as the same sight. A day/night sight does too.
- **The crew's qualities:** the system can't tell crew from passengers, so a vehicle's ejection seats and hot are
  offered to everyone aboard as a box in the roll dialog, which a passenger leaves off (p294–295).
- **Not applied:** weight changes from upgrades, the "anyone else using it" penalties of fitted grips and stocks,
  and an activated mechanism's on/off state. They're reminders.

## Vehicles outside chases (p291–295, p336, p367, M30)

- **Getting in or out** is a move action using 5 ft. (personal), 60 ft. (capital scale) or 10 ft. of movement.
  **Bailing out** is a Reflex save (DC 15) that takes the bonus 5-ft. step next count either way.
- **Losing control:** outside a chase, a moving vehicle that breaks, or a moving air vehicle immobilized or out of
  its last hour of fuel, needs a Maneuver check: DC 20 at or below cruising MPH, 35 above. Success stops it safely;
  failure crashes it. Destroyed while moving, it crashes outright.
- **Crashes:** the vehicle takes collision damage for its Size at its speed (a chase's speed in a chase). Everyone
  aboard makes a Reflex save, DC half that damage, and takes half on a failure. Someone on foot takes 1d4.
- **Signature (Table 4.75):** 50 for Fine down to 5 for Vast, by the HOB/LOB signature Size if listed. −5 above
  cruising; +5 Open, −5 Crowded, −10 Tight Room. Self-guided weapons attack it instead of Defense.
- **Hazards (Table 4.76):** all cumulative. Ground and air vehicles widen their error range by a third of the
  total penalty.
- **Fuel:** each combat or chase round burns a minute.

How the system reads these:
- **Table 4.74** lists fractions of top MPH. The system reads them as the speed gained that round, from a
  standstill in the first round and after it in later ones.
- **Bail Out! (p193)** says a successful crash save leaves 1 point a die. The crash rule already leaves nothing on
  a success, so the feat only helps a failure: 1 off each die, to no less than 1 a die, and never more than the
  half it replaces.
- **Advanced passenger protection's** DR/— comes off the occupant's share before their own armor.
- **"1 Damage result"** in †† terrain is read as a Table 4.72 result with one failed save. The hazards follow where
  the vehicle's token stands: the map's terrain, a Region's or the scene's ground, and the scene's weather (Configure
  Scene).
- **Rain, snow and wind (∆∆)** ease by 1 a Size above Large, counting Colossal before Gargantuan as the vehicle
  chapter does. Only penalties ease.
- **Environmental tolerance** drops the row its parameter names: a terrain, ground or kind of weather.
- **Table 4.75** has no Diminutive row: Diminutive reads as Tiny.
- **Out of the water,** a vehicle has no sonar signature. Radar-guided weapons can't target ground vehicles; the
  attack warns (the GC may go on).
- **Smash and range:** an attack between opposite sides of an active chase starts at the Lead's distance (Table
  6.2's shortest per point), with the target's Smash points added to the Lead.

## Explosives (p314–315, M29)

- **Setting** a charge, mine or bomb is a 1-minute attack check against no target, with Int and Explosives; −4
  gear without a demolitions kit. A threat halves the time, a critical hit makes it 2 rounds, an error doubles it,
  and a critical miss sets it off at once with the setter at Ground Zero.
- **Disarming** it is a Security/Disable check against the setting result + 4. If the disarmer suffers an error,
  the setter may spend 1 action die to make it a critical failure, even when absent. A character may always disarm
  their own explosives without a check.
- **Bombs:** at least 1 detonator, 1 blasting cap and 1 unit of raw explosive. Each detonator/cap pair is electric
  or non-electric. Building one is a Science/Chemistry check run as the Mechanics Build check (p141, p151): a
  Complex Task with twice the highest Caliber in Challenges, at the parts' highest Complexity DC and error range,
  the DC 1 higher per detonator, cap and unit. Each unit after the first adds a damage die (to 10), then steps the
  die up (to d12), then adds +2. Every 3 full extra units add a square of blast increment.
- **Blasting caps** someone carries save against electrical damage (electric caps), or fire and half of any
  collision or falling damage (non-electric), and go off on the carrier when they fail.
- **Susceptible (SUS, p304):** an explosive exposed to a listed damage type makes a Damage save or goes off, and
  its carrier gets no Reflex save against it.

How the system reads these:
- The book's second bomb example puts the 5th square "at 6 units"; the rule says every 3 full extra units, which
  gives it at 7. The rule is followed, and both agree an 8-unit bomb has 5 squares.
- "A character may always disarm his own explosives" sits under bombs; it's applied to every charge.
- A blasting cap has no Damage save of its own on its table row, so it saves as an explosive does (+2, Table 4.77).
- Raw explosives must be built into a bomb before they're set, as the text requires.
