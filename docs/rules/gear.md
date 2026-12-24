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
    - Lifestyles 5 and 10 may instead take "any two" or "any three" options listed at lower Lifestyles, homes
      and vehicles alike. The options can't be identical, and none may be one that grants options itself, so a
      Lifestyle 10 character can't take Lifestyle 5's "any two" (the table's note, p218).
  - **Possessions** (Table 4.2): permanent personal picks, written as count/Caliber, e.g.
    `1/II, 3/I`.
  - **Spending Cash:** $100 × SC × SC at the start of each mission.
- **Carrying capacity and encumbrance:** Tables 4.3–4.4 (p220). A medium, heavy or extreme load also takes 5, 10
  or 20 ft. off a thrown weapon's range increment; an overloaded character can't throw.
  - **By Size:** the table is a Medium character's. The book gives the Size multipliers twice and they disagree:
    the gear text (p219) lists Small ×1/2 and has no Tiny, while Table 5.13's Encumbrance column (p351) has every
    row, with Tiny ×1/2 and Small ×3/4. We follow the Size table (the text's list reads as having dropped a row):
    Nuisance ×1/16, Fine ×1/8, Diminutive ×1/4, Tiny ×1/2, Small ×3/4, Large ×2 and doubling up to Vast ×64.
    The Small and smaller rows round up to the pound (the table's first note).
- **Lifting (p219):** the heavy load over the head, twice it to the waist (5 ft. a full action, no Dex bonus to
  Defense), 5 × it pushed or dragged (× 2 in good conditions, × ½ in poor ones), and 5 × it of rubble cleared a minute
  by hand, twice that with a shovel. A square holds 1 ton of loose debris.
- **Reputation / Net Worth:** Faction characters start with 2 Reputation; Freelance characters start
  with $100,000. 1 Reputation is worth $50,000.

## Each mission (the Intel Phase)

1. **Optional mission bundle.** Each bundle pick reduces base XP by 10 × Caliber.
2. **Class gear picks.** Add up the class-table codes, e.g. `3T, 2R`.
3. **Charisma adjustment.** The Cha modifier adds or removes picks. Freelance characters take bonus
   picks from E/S/V/W; Faction characters from G/T/V/R, limited by their organization's Tools
   rating.
4. **Team pick.** Once per mission, three characters each give up 1 pick from any category to get 1 pick
   at Caliber + 1, from any of the categories they gave (p221).
5. **Common Items.** Wis score at creation, then ceil(Wis/3) each mission, at least 1. They are
   limited to a ±1 gear modifier.
6. **Reserve picks and Reserve Items.** Held back for use in the field, up to the Wis modifier in
   total. Each rise in Caliber adds 1 Reserve pick (any category) and 3 Reserve Items beyond that
   limit (p223).

The book's own order is: answer the bundle, choose gear picks, choose Common Items, check carrying capacity, then
record the Reserve (p219–221). The Intel Phase window shows each agent's steps in that order (`intelSteps`).

- **The bundle is the team's to accept or refuse**, as one (p219). Accepted, it costs base XP; refused, nothing.
- **Planning time.** After the briefing the team gets a short time to plan and pick gear; the book suggests no more
  than 10 minutes (p425).
- **Only in the Intel Phase:** Feat Training (p283) and Skill Training (p284) are gained then and no later.
- **Delaying the details** (the sidebar on p222). With the GC's leave, gear that has to be "set" before use, such as
  a cover identity or a tap, may have its details left for later.
  - It's declared when the gear is chosen.
  - It can't be gear that isn't prepared in stages, nor gear the agent carries with them.
  - Later the agent contacts their backers to finalize it, and it arrives in half Table 4.5's time, rounded up.

**In the field (p221–224):**
- **Request check.** Spend a Reserve pick and action dice equal to the item's Caliber. Roll d20 +
  Request bonus against **DC 10 × Caliber** (`requestDc`).
  - It has no threat or error.
  - It needs 1 minute of communication.
  - Delivery time comes from Table 4.5.
  - Retrying costs a new pick and new dice.
- **Gear check** (for Reserve Items): d20 + gear check bonus, needing more than 20.
- **Other options (M41):**
  - **Cashing in** (p222):
    - a Wealth point raises $10,000 × the statistic's score;
    - positive Reputation raises $5,000 a point;
    - positive Net Worth raises a tenth of what's given up, rounded up;
    - a Reserve Common Item raises (1d20 + Wis modifier) × $25, already on the agent;
    - a Request for money raises its result × $200;
    - Financier adds 20%, rounded up, to all but Wealth points (p25).
  - **Spending Reputation or Net Worth for picks** (Table 4.6, p223):
    - Caliber I–V costs 2/4/6/8/10 Reputation, or $100k–$500k;
    - no check or dice, and no higher than the mission's Caliber;
    - one agent pays in full, in one currency, and the GC may deny it;
    - it arrives in Table 4.5's time.
  - **Items only Reputation or Net Worth buys** (p227): each pick table ends with a "Reputation/Net Worth Only"
    section, whose items list a cost of their own, such as 15 Reputation or $750,000. The vehicle tables print the
    Reputation before the upgrades ("40/5"), and the Net Worth is that × $50,000 (p242–246). No pick takes them.
  - **Teammates** may pay a Request's dice. Only one rolls (p221).
  - **Selling** with Streetwise/Haggle (p222–223). The starting price drops to 3/4 or 1/4 of street value when the
    sale must close soon:

    | What | 3/4 within | 1/4 within | Costs |
    |---|---|---|---|
    | Home | 1 month | 1 week | 1/3 of the Wealth points in Lifestyle (up) |
    | Personal vehicle | 1 week | 1 day | 1/4 of the Wealth points in Lifestyle (up) |
    | Possession | 1 day | 1 hour | 1 Possessions point for every 3 sold a mission (2 free) |
    | Common Item (≤ $250, GC's value) | 1 hour | 10 minutes | 1 Possessions point for every 5 sold a mission (4 free) |

    Mission gear and Common Items sell the same way, but cost Reputation or Net Worth instead (p224).
    No statistic drops below 1.
  - **The Caliber changing** (p223–224, p400):
    - gear already chosen stays;
    - Reserve picks reach only the new Caliber;
    - each rise gives every agent 1 Reserve pick and 3 Reserve Common Items, and the GC 2 dice;
    - at the end of a scene the Caliber rose in, each piece of mission gear turned in buys a new pick from its
      category, at no cost and with no check, in a Request's delivery time.

**Long-Term Gear** (the sidebar on p224), an optional variant for Freelance characters only (M135):
- gear is kept from mission to mission, up to the Net Worth in street value, not counting what Wealth gives;
- each mission the character brings as many picks as their class and Charisma picks come to, chosen from what they
  own; the book calls this total the variant's only concession to balance;
- mission gear is sold with no Reputation or Net Worth lost;
- Gear checks aren't used, and every Common Item is gained in the Intel Phase;
- cash on hand is kept, growing by Spending Cash at the start of each mission.

**Between missions (p217):** Wealth moves between statistics at 2 points for 1. The point lost stays lost until
levels raise Wealth.

**End of mission:**
- All mission gear is lost. Each item sold costs 1 Reputation per $50,000 of street value or part
  of it, or its street value to the nearest $50,000 (at least $50,000) of Net Worth (p224).
- Reputation below 0 means the character is burned. Below −20 means they're targeted for
  liquidation.

## Gear picks and the loadout (p214–218, p227–246, p285, p288, M120)

- **Sample Common Items (p214):**
  - binoculars ignore the penalties of the 2nd and 4th visual range increments;
  - fatigues give a +1 gear bonus in 1 terrain type, with the checks the camouflaged vehicle quality helps;
  - a flashlight helps in dim light or darkness, and a half-action ranged attack with it may give −1 with
    Vision-tagged actions (played since M145 by its Shine in their eyes button, for 1 round);
  - a basic tactical or headset radio has Signal Power Rating 1, range ¼ mile, battery 4 hours, Damage save +5,
    Complexity 15/+1 and weighs 1 lb.;
  - a torch gives moderate light to 10 ft. and dim light for 10 ft. more, for 30 minutes.
- **The sample list (p215):** about 90 things the book names as Common Items, from altimeters to zip ties, with
  three counted out by the Common Item (matches by the box, torches by 5, zip ties by 20). The Common Items fields
  suggest them (`module/rules/common-items.js`); anything else may still be typed, as the GC rules on each.
- **Gear the tables leave out:** two entries have a description and no table row, so the book gives them no cost,
  time, weight or street value, and the packs leave those blank for the GC:
  - **Optic mount (bows only), p319:** the bow gains any 1 firearm optics upgrade. With it fitted a bow has 1
    optics location, which takes an optics upgrade whatever its Available For says.
  - **Tactical goggles, p287:** other protective gear whose DR counts only against attacks at the eyes. Table 4.14
    lists tactical glasses (DR 2/2, eyes or head) but not the goggles, so they have no DR until the GC gives one;
    it stays out of the wearer's DR and out of a Called Shot's, and the GC applies it to an attack at the eyes.
- **Automatic grenade launchers (Table 4.57 Ω, p272):** the AGS-17 and the Mk. 19 fire only from their own tripod
  (the braced status, as a heavy machine gun does) or mounted on a vehicle; they fire in Single-Shot, Burst or Full
  Auto; and each Autofire volley or square strafed uses 1 shot, not 3. The note changes only what a volley uses,
  so the shots the actions need left and their third-of-the-shots limit stand (p356, p362).
- **Vehicle footnotes (Tables 4.20, 4.24–4.27, p241–246):**
  - a submarine's Size cell prints its maximum depth where a boat's prints its draft, and the submersible sled's
    is in a note (120 ft.): each has a Maximum depth column of its own (`maxDepth`), and the footprint leaves it out;
  - a speed the table gives "per the wind" (the hot-air balloon, the sailboats and sailing ships) or "per the
    Acrobatics/Skydiving check" (the hang glider and the parachutes) shows that pointer in the cell, "Wind/1" or
    "Skydiving", where it showed a blank. Table 4.25 marks the racing yacht's Acceleration with the inflatable
    note's "*"; we read the wind's "**", as the yacht is wind-powered;
  - the assault boat is inflatable: 3 minutes to inflate or deflate (a rule note).
- **Convertible and compatible firearms (p307–311):** rule notes on the weapons. The Steyr AUG converts into its
  carbine, 9mm carbine or squad automatic weapon in 10 minutes; the DSR-1 changes caliber in 1 minute; the Beretta
  93R takes the Beretta 92's 15-shot magazines and the KBU-88 the QBZ-95's 30-shot ones (both already among their
  rows' ammunition choices); the backup Glocks share ammunition and parts with their full-size models (26 with 17
  and 18, 27 with 22 and 24, 29 with 20, 30 with 21, and the 28 with none). The book's last entry repeats
  "Glock 29" for the pistol that pairs with the Glock 31: that's the Glock 33, the table's other .357 SiG.
- **Lodging (p285):** rented in a false name, which an Investigation/Research check (DC 20, Bribe and Language tags)
  spots, unless a character puts up their cover identity.
- **Detention (p288):** the target's Lifestyle may be no more than 2 × the pick's Power Rating, and they're held for
  as many days as the two differ, 1 at least.

How the system reads these:
- An item only Reputation or Net Worth buys has no Caliber, so the mission's Caliber and a Faction's Tools don't
  hold it back: its cost does, and the GC's denial.
- "Identical options" (Table 4.1): a vehicle option is its Caliber, so Lifestyle 5 gives one Caliber II and one
  Caliber I vehicle, and Lifestyle 10 a IV, a III and a II. A home option is a lower Lifestyle's home, taken once.
- A tractor-trailer's option rows give the rig's statistics. Their Range/Fuel cells ("–10" for the sleeper cab,
  "–15", "–20" and "–25" for 1, 2 and 3 trailers) are read as cuts to the cab's 20 hours of fuel, which add up and
  leave at least 1 hour. Options beyond the cab's 2 upgrades are paid for like any other upgrade.
- The drone's 8 hours give a full charge only once they've all passed; a shorter rest gives nothing back.
- An NPC's Lifestyle is their Wealth grade (p445).

## Kits (p213–217)

Kits come in Grades I, II and III and are tied to skills' GER and GRO tags:

| Grade | Effect |
|---|---|
| I | Removes the −4 no-kit penalty |
| II | +1 |
| III | +5 to the result cap |

Every kit lists a Size from Tiny to Large and a weight; the largest don't move (p215–217).

## Upgrades

- Some items come with an upgrade allowance (**Upg**).
- Upgrades don't depend on Caliber and are bound to one item. Each applies once unless its entry says otherwise
  (p214); only the technical conversion does, in a Large or bigger vehicle (p299).
- One pick can be traded for 2 × Caliber upgrades, or for a lower-Caliber item plus 1–2 upgrades. Table 4.13
  lists that trade for armor and protective gear at every Caliber from II up, each with 2 upgrades (p234–235).
- Trauma plates fit only the 11 armors Table 4.13 marks; putting them in takes 30 seconds and no Modify check
  (p235, p288).
- Mounts and animal-drawn vehicles take no upgrades at all (Table 4.17's note, p238).
- A tractor-trailer comes with 2 upgrades. A sleeper cab takes 1, and each trailer towed takes 1; each trailer is
  a box or cooler, a car transport, a flatbed or a tanker (Table 4.19's note, p240).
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
  - **Misprint, 81mm illumination (Table 4.62, p277):** its blast prints "BLS 7550 ft., special)". We read
    750 ft. The launcher rounds' radii rise with their size (40mm 400 ft., 60mm 550 ft., Carl Gustav
    1,000 ft.), so the 60mm's 550 ft. is unlikely twice; and the only other illumination round that burns
    5d6 rounds, the 120mm artillery's (Table 4.29, p248), lights 750 ft. The second printing has no
    erratum for it, so this is our ruling (`CELL_FIXES` in `scripts/parse/gear.js`).
  - Table 4.81 (p318) gives hot-loaded and subsonic damage for pistol and revolver cartridges.
- **Qualities:** three-letter codes, some with a parameter, such as `AP (3)`, `BLS (10 ft.)`,
  `NUL (2R/1U)`, `NFM (S/B/F)`. Weapons have about 40 qualities, vehicles about 45 (such as
  `APP (n)`, `HAR (n)`, `SEN (type PR)`). Some come in mutually exclusive pairs; gaining the
  opposite quality cancels both.
- **Weapon categories** (Table 4.77): 29 categories. Each has a proficiency (16 in total), a key
  attribute, an untrained penalty, a Damage save, and fire modes (single / burst / full auto).
- **Table 4.8 (p226):** a Damage save bonus and Complexity for scenery and unlisted items by material (paper +0 to
  military-grade alloy +15), plus one of Size (Nuisance +0 to Vast +15) or thickness (up to 1 in. +0 to 4+ ft. +15),
  never both. In the system (M118): the scenery form for Smash, buried rubble and a Bull Rush's obstruction.
- **Gadgets:** a **housing**, whose Size sets how many mechanisms it holds, plus **mechanisms**.
  Each mechanism costs 1 Gadget pick and has a Power Rating. Table 4.66 (p280): Nuisance and Fine
  hold 1, and every two Sizes after that hold 1 more, up to 6 for Enormous and Vast.
- **Armor DR** is printed as two numbers: against hurled, melee and unarmed attacks (except
  grenades), then against everything else (Table 4.13 note, p235).
- **Split picks:** some tables let a higher-Caliber pick become several lower-Caliber ones, e.g.
  "Any 2 Caliber I Electronic picks" at Caliber III. The gadget table also lists "Any 3 Caliber I Mechanisms" at
  Caliber IV (p231). These can't be split again.

## Entries in the packs

These were counted from `packs/src` in October 2026 (M55). A Gadget Mechanism has an entry for each Caliber it
comes in.

| Category | Entries | Pack |
|---|---|---|
| Electronic | 74 | gear |
| Resources | 59 | gear |
| Security | 29 | gear |
| Tradecraft | 87 | gear |
| Kits | 48 | gear |
| Common Items with rules (M120) | 5 | gear |
| Gadget Mechanisms | 108 | gadgets |
| Armor | 43 | armor |
| Armor upgrades | 22 | upgrades |
| Vehicles | 205 | vehicles |
| Vehicle upgrades | 33 | upgrades |
| Vehicle weapons | 62 | upgrades |
| Melee and hurled weapons | 100 | weapons |
| Firearms | 292 | weapons |
| Heavy weapons and explosives | 64 | weapons |
| Weapon upgrades | 99 | upgrades |
| Ammunition and detonators | 175 | upgrades |

That's about 1,500 entries, read from the book's tables by `npm run parse` (see `docs/extraction.md`), not entered by
hand.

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
- **Weight and fitted gear (M52):**
  - Upgrades change weight with `weightScale` and `weightRoundUp`.
  - Fitted grips and stocks mark rules `fitted: "owner"` or `"other"`. The upgrade's `fittedTo` is set when it's
    installed.
  - **Made for one wearer (M146, p286–287):** the `fittedWearer` effect. Personal tailoring is fitted as it's installed;
    on anyone else it gives none of its Defense and armor check changes, though its −5% weight (Table 4.14, p235,
    rounded down to the pound) stays, since the armor is lighter whoever wears it. A hobbyist's plate harness is made
    for whoever first has it (armor's own `fittedTo`), and on anyone else it gives no protection, with a warning. The
    book's 5% and 10% of height or weight aren't on record, so "anyone else" is any other character, and the GC may
    clear or change the Fitted to select.
- **Shield bash (M146, p287; Q18):** any worn shield strikes from its In play part as a blunt weapon (the page names
  no proficiency): 1d4 subdual, error 1–2, no threat range, inaccurate (−2). In a fight its DR is then lost for 1 full
  round, to the same turn of the next round; its Defense bonus stays. Out of a fight there are no rounds to count, so
  nothing is lost.
- **Composite (M146, p303):** a metal detector meets someone whose every carried weapon is composite with
  Notice/Awareness at its Power Rating × 2 against their Sleight of Hand/Stash Item (Person), instead of tripping. Anyone
  with another weapon, or none, trips it as before; any other metal they carry is the GC's.
- **Wanted (M146, p285, p319):** the event's dialog names a team weapon that brought it on: a full auto adjustment the
  police know of takes 1 die off the cost (on top of a trigger's), an unmarked weapon adds 1.
- A timed item's on/off state is kept for its battery (M33), but its rules apply whether it's on or off, until its
  power runs dry.
- **How M52 reads fit:**
  - A firearm takes 1 barrel upgrade (Table 4.60's "barrel" location).
  - "Machine gun" takes in SAWs.
  - Bows and crossbows are exotic hurled weapons of the BW sub-category.
  - A name like "Cannon, 75mm" fits only the vehicle weapon of that name, or a personal weapon of that family.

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

## Electronics and the environment (p129–130, p143, p225–226, p278–290, p351, M33)

- **Batteries (p225–226):** the Battery column is how long an item may stay on, or how many uses (1 check or action
  each) it has. Once its charge is spent, the GC rolls 1d20 each time it's used: at or below twice the uses since,
  the power runs dry, the use is lost, and the item won't turn on until it's recharged. Otherwise a timed item runs
  for its battery life again, or until it's turned off. A recharge costs 1 Common Item or 1/100 of the street value,
  rounded up to the dollar; with no street value, 3 Common Items or a gear pick a Caliber lower. The security drone
  recharges fully in 8 hours switched off (Table 4.12's note, p233). Table 4.9's † items (laptops, tactical radios and
  headsets, receivers, transceivers) recharge free from a ready power source, in 1/4 of their battery life, rounded
  up (p229). A pick of one gives one to each team member; since M145 the radios come that many times over as mission
  gear (Q16, M147: the note gives "1 radio" each, so the laptops', receiver's and transceivers' † is the recharging
  alone).
  - In the system (M140): Recharge asks how an agent pays (Common Items, cash on hand, or the GC's waiver; with no
    street value, the GC's gear pick or waiver); anyone else's card just says the cost. A † item's Plug In switches it
    off and charges it; "rounded up" is to the hour, so a 2-hour laptop takes 1 hour and a 10-hour receiver 3.
- **Computers (p278–279):** a computer's Power Rating never adds to a check; its result cap modifier applies to checks
  made with it. At Power Rating 0 or less it's broken until repaired. The programs running on it may total at most
  twice its Power Rating; each runs on one computer at a time; starting or stopping one is a half action. A Virus
  takes its Power Rating (less any Anti-Virus's) off the computer's.
- **Networks (Table 4.63):** a Complex Computers (Int) Task. 2 machines: 1 Challenge, DC 15; 3–10: 2, DC 20; 11–50:
  4, DC 30; 51+: 6, DC 40. The highest Power Rating among them adds +0/+0 (1–2), +1/+5 (3–4), +2/+10 (5–7) or
  +4/+20 (8–10).
- **Signals (p278, Table 4.64):** radar, radio, sonar and thermal, each with a range increment and a Power Rating of
  1–10. Within 5 increments a signal is picked up by a receiver tuned to it (radio) or a sensor of its type. At 6–10
  increments it takes an Electronics (Int) check: DC 30/35/40/50/60 − 2 × its Power Rating. Partial increments
  count. A jamming signal overlapping it takes off its own Power Rating less its increments from its source; at 0 or
  below the signal can't be received. Table 4.65's circumstances jam the same way.
- **Sealed suits (p286):** while a sealed suit holds, the wearer is immune to the damage types its resistances mark
  "all". Losing vitality or wounds to a physical attack breaches it: it loses 1d8 minutes of air as each round
  starts, and its DR is negated against bang, contagion, electric and vacuum damage and halved against the rest,
  until a full-action Resolve (Wis) check against the damage re-seals it.
- **Medical shots (p285):** each 1 half action on the target. An antibiotic or antivenin gives +2 gear with
  Fortitude saves against disease, or poison, for 1d4 days. A stimulant: for 4 hours no fatigue or exhaustion and +2
  gear against sleep deprivation; when it wears off the character is fatigued and saves (Fortitude, DC 15 + 1 per save
  before) at the start of each 4 hours without sleep, or falls unconscious for 2d4+4 hours. Two shots in a row help; a
  third before proper sleep does nothing.
- **Protective gear against contagions (p286–287):** a respirator +2 against inhaled contagions; NBC gear +1, +3, +6
  or +10 (Levels 1–4) against a contagion's Primary Phase; a radiation suit and a space suit +10 against a radiation
  contagion's Primary Phase. M115 reads these from the save (its kind, delivery and phase), so none is asked.
- **Sleep, food and water (p351):** after 24 hours awake a character is fatigued and saves (Fortitude, DC 15 + 1 per
  save before) at the start of each 24 hours without 4 hours' sleep, or falls unconscious for 1d4+4 hours. From the
  start of the 4th day without food, and of each day without fluids, a save (DC 10 + 1 per save before) or 1d6 lethal
  + 1d4 a day gone without, and fatigue that stays until they eat or drink.
- **Complexity (p226):** the DC and error range modifier of checks made on an item (Build, Repair, Modify and so on),
  never of checks made with it.
- **Repair (p129, p143):** a broken item, at its Complexity. A threat or critical success takes 1/2 or 1/4 of the time
  (at least 30 or 15 minutes); an error makes the item save, DC 10 + 3 a Caliber beyond the first; a critical
  failure means it can't be repaired, or with 3 action dice destroys it.
- **Sabotage (p130, p143):** a secret check with no DC: the item saves against the result as damage. Failing by up to
  4, it may be left broken; by 5 or more, checks with it take +1 error range for every 2 (at most +10), the saboteur
  may make its user's errors critical failures with their own dice, even away (a button on the user's check and attack
  cards since M117), and may pick when it stops working. The result is the DC of Notice
  and Search checks to spot it, and Repair reverses it.
- **Disable (p128, p141):** secret, no DC: the item saves against the result as damage, and failing is disabled,
  though not broken. An error spares it the save.
- **Modify (p129, p142):** attaches an upgrade at the item's or the upgrade's Complexity, whichever DC and error range
  are higher. An error costs half the upgrade's cost again, a critical failure all of it, or the GC's dice on it add
  as much error range to the item (at most +4), which then counts as broken though it still works.
  - In the system (M140): the half is paid from cash on hand at the Apply; on a critical failure the GC picks lost
    materials or a faulty item, and lost materials bar the upgrade until paid (its In Play section) or waived. An
    upgrade that came as a gear pick costs its street value as a bought one does (Q5, M147).
- **Optimize (p122, p129, p142):** DC 15 + the original Power Rating × 5 (× 3 for a computer, with Computers). Success
  is +1 Power Rating (at most 10) until the item is shut off, set back or the scene ends; after each check using it
  the item saves, DC 15 + its Power Rating × 3. Beating the DC by 10, or a threat, gives another +1 or no saves after
  its first; a critical success both. A threat that beats the DC by 10 or more also halves the time (p125). An error makes it save at once; a critical failure costs it 2 Power Rating, and
  it counts as broken though it still works.
  An item with more than one Power Rating may have only one optimized at a time (p142): gear items and computers
  hold one, so that binds only for a vehicle, whose Acceleration and Turning Ratings are its Power Ratings (p291,
  p366). Mechanics/Optimize offers each for a targeted vehicle or the one the roller is aboard; the vehicle keeps one
  `system.optimized` record naming the rating, so a second boost replaces the first. Its critical failure is harm to
  that rating, mended by Repair; its Damage save after use and Set Back are buttons on the Optimize card.
- **Viruses (p279):** a Virus takes its Power Rating, less the Anti-Virus's on the computer, from the computer's.
  Removing it takes hours equal to its Power Rating and a Computers (Int) check, DC 5 × its Power Rating.
- **Resources (p283–290):** Skill training gives its Power Rating in ranks, in up to 3 skills, none past 4. Feat
  training lends a temporary feat from its Caliber's list until the mission ends. A Bag Full of Guns gives each
  character a Table 4.67 weapon (2d4+8 at Caliber I to 2d12 at V), 1 error range worse. A Guided/Indirect Strike
  hits a square 1–24 hours later with a Table 4.68 weapon at its Power Rating or below; an immediate strike lands in
  3d10 minutes, a Caliber lower, attacking at 3 × Caliber − 8. A pardon covers Table 4.69's crime at its Power
  Rating, and frees the team in 1d8 hours + its Caliber (or Reputation cost) / 5.

How the system reads these:
- **"Each time it's used"** after a charge runs out: for a timed item, running on past the end of its charge is a use,
  and so is turning it on again. The use being made counts among the uses since the charge ran out, so the first
  use after rolls against 2.
- **Doses and shots** in the Battery column (poisons, a few gadgets) are a supply that's used up, not a charge: they
  never run dry by chance and aren't recharged.
- **Jamming increments** count whole increments from the jammer, so it's at full strength within its first, as a
  city's interference is inside its limits. A jammer reaches the signal at the nearest point of the straight line
  between its two ends.
- **"Physical attack"** is a hit from a damage card of lethal, subdual, sneak attack, explosive, collision, falling,
  acid or laser damage. A sealed suit's halved DR stands in for the book's negation against bang, contagion,
  electric and vacuum, none of which meet a character's armor DR anyway.
- **Keeping contagions out:** a suit that holds, marked "all" against contagion, stops every delivery but ingestion
  and injury. Any sealed suit with air left counts as an air supply for gas and smoke.
- **Air runs down** by the minutes the clock moves, from the first intact, sealed air supply a character wears with
  air left (a SCUBA tank's 90 minutes, a suit's hours). A breached suit loses its 1d8 a round instead.
- **Sleep:** fatigue comes with the first save, at 24 hours awake. Sleep deprivation's knockout counts as sleep.
- **Complexity printed as two DCs** ("20 or 25/+1") takes the first; a Threat Level formula reads the current one.
- **Which skill repairs what:** Electronics for gear picks and Mechanisms, Mechanics for weapons, armor, vehicles,
  upgrades and ammunition, either for kits. Security gear is the Security skill's.
- **A Guided/Indirect Strike's Power Rating** is printed as "—". The pick runs from Caliber II to V, so its Caliber
  is read as its Power Rating, and an immediate strike's "Caliber 1 lower" as a Power Rating 1 lower.
- **Skill training's ranks** count toward a skill's bonus, cap and focuses, not toward ranks bought or feats'
  prerequisites.
- **Modify** is tagged Complex but gives no number of Challenges, so the system rolls it as one check; the GC may run
  it as a Complex Task instead. Either skill may attach any upgrade, since a character mixing electronic and
  mechanical parts uses the better one. A vehicle upgrade's Complexity is the one for the vehicle's kind.
- **"Broken, though it can still be used"** (a Modify or Optimize failure) is a fault on the item: its error range and
  Power Rating suffer and Repair may be made on it, but its rules still apply.
- **A disabled item** stays off until someone sets it working again (a button on its sheet); the book gives no check.
- **Repair** doesn't remove viruses, which only the Computers check does; a computer a virus has taken to 0 stays broken
  until it's gone.

## Resources, NPCs and covert gear (p283–291, p448, p458, M43)

- **The people a pick sends** come from the npcs compendium (module/rules/resource-picks.js `COMPANIONS`): a Trained
  Animal (one of the 26 sample animals within 10 XP a point of Power Rating, trained), Civilians (4d6 × 5 or × 10,
  Tier I), a body double or clone (Tier II bystander), a Translator (Tier I academic, 2 Cultures focuses), Medical
  Assistance (a doctor, Tier = Power Rating) and a Manhunt's police detective (Tier = Caliber). When each leaves is in
  module/actions/companions.js.
- **Hospitalization** heals at least at double the natural rate (p284 points at p335's Treatment rate).
- **Work Group:** a result taken 20 at 5 a point of Power Rating, in twice the time (p285).
- **Smuggling:** an item of the pick's Caliber or less; Restricted counts a Caliber higher (p285).
- **Reconnaissance:** Search/Perception from the photographs at −6 (broad), −3 (narrow) or 0 (keyhole) (p284).
- **Phone Line Trace:** up to 7 Investigation (Int) checks at DC 20, the line open 1 minute, 30 seconds or 1 round
  by Caliber, on a computer of at least the Caliber in Power Rating (p284).
- **Skeleton crews:** first Occupancy − 1 (a Possession) or − the team (mission gear), Tier I (p291).
- **Security Device:** a device whose XP multiplier is at most half the Threat Level, rounded up (p285); an agent's
  device catches NPCs, not the team.
- **Poison:** 3 doses and 3 antidotes for that poison alone (p290). A dose may go on one of the owner's weapons, for
  the next hit with it (p303, p337; M117).
- **Cover identity:** unmasked by a Complex Investigation/Research Task, Challenges = Power Rating, DC 10 + 5 × it,
  less a dossier's Power Rating (p288). The book also gives DC 5 × the Power Rating once; the identity's own text wins.

## Gadgets, vehicles and weapons as data (p247, p280–283, p294–298, p303–304, p314–323, M42)

### Gadget Mechanisms
- **A gadget** is its Housing and the Mechanisms built into it (p280). Knowledge DC: Table 4.66 less 2 a Mechanism
  beyond the first, plus Disguised gadget. Damage save: the Housing's listed save or its Size row's, plus Durable
  gadget and Damage save boost. Each failed save loses 1 random Mechanism, and the Housing goes with the last.
- **† Mechanisms** switch on or off with a half action. Those left on do nothing while off.
- **Attack** (p281): 1d6 a Power Rating of the type chosen (not stress or subdual), with the left Rng number as its
  range increment. A cone blast at 1 less or a radius blast at 2 less, with the right number as the blast increment,
  destroys the gadget.
- **Healing** (p282): Power Rating wounds and 1d8 vitality a Power Rating, in 1 minute. **Regeneration**: 1 critical
  injury. **Skill check** (p283): +4 a Power Rating, no result cap, no gear needed.
- **EMP** (p281): devices with no Power Rating short out, others on a d10 at or above it. **Silence** (p283): unseen
  observers take twice the Power Rating off Notice and Search, and that much error range. **Sensor mask**: a sensor of
  its 2 types loses the mask's Power Rating against its wearer.
- **Miniatures** (p281–282): Complexity +15/+2, weight and battery halved (rounded up), Recoil +5 in a smaller Housing.
  The options in the same Housing boost its battery, Power Rating and result cap. **Upgraded** adds up to 3 upgrades
  to the gear pick, and **Ahead of its Time** lets it come from up to 1 decade a Caliber after the campaign's year.
- **Flight** (p281): 60 ft., 30 ft. climbing, at least 30 ft. a round. A turn past 45° takes Acrobatics/Tumble at DC
  25, and none passes 90°. Dodge bonus halved, no Aim or Brace, Acceleration and Turning 4. Battery 1 hour.
- **Hologram** (p281): seeing through it is Notice/Awareness or Search/Perception at DC 5 × the Power Rating (static
  7, moving 5), which each image beyond the first lowers by 1 Power Rating.
- **X-ray vision** (p283): sees through scenery and people whose Damage saves total up to 8 × the Power Rating
  (+16, +24, +32 at Calibers III–V).
- **Weather control** (p283, p231): any Nature's Fury effect worth up to its Power Rating in action dice (constrained
  3, within 25 miles; apocalyptic 4, within 50 miles). Constrained also makes a flash flood, blizzard or dust storm;
  apocalyptic, anything in the section.
- **Chemical transfer** (p280): puts 1 loaded sample on a character or surface; loading another takes 3 full actions.
- **Proteus modification** (p282): turns the Housing into a second one of its Size and the Mechanism's Caliber
  (Common Items count as I) in 2 full rounds. The second's Complexity +15/+2; damage to either is suffered by both.
- **Voice control** (p283): spoken commands work the Housing and its Mechanisms from afar.

How the system reads these:
- **A gadget's attack** names no proficiency, so it needs none: Dex, and no untrained penalty.
- **EMP's Rng** prints "4d6 blast" from Caliber III up, marked as a flat distance: it's rolled as that many feet.
- **EMP's ††** (Table 4.10, p231; M137): it can't be used past its battery life until it's recharged, so a spent EMP is
  refused rather than rolling the d20 a depleted battery rolls. It's the only Mechanism the table marks so.
- **"Shorts out"** leaves the item broken until it's repaired. "Electronic" means a Mechanism, an Electronic pick, a
  computer or program, or anything that runs on a battery. EMP hardening that names a Housing covers its Mechanisms.
- **Silence's "without line of sight"** counts when walls hide the character from the observer on the map.
- **A Sensor mask** that takes a sensor to Power Rating 0 means it can't find its wearer. The "electric eye" is read
  as the laser tripwire.
- **Halving a weight** rounds up to a whole pound; under a pound, it's halved as it is.
- **Healing and Regeneration** take their minute outside the action count; the card says so.
- **X-ray vision** changes the system's sight on the map, not the canvas's drawn vision. A wall's Damage save is set
  on its sheet; a blank one is drywall 4–7 in. thick, +10.
- **Weather control** spends none of the GC's action dice. **Chemical transfer** loads its samples from Poison picks.
- **A Proteus's second Housing** saves as the gadget: its failed saves lose the gadget's Mechanisms.

### Vehicle upgrades and qualities
- **Upgrades (p298–299):** each changes its vehicle once installed in it, or dropped on a vehicle on the map:
  - Ratings: Acceleration and Control increases; snow tires cost 1 Turning; an emergency package gives a ground
    vehicle 1 Turning.
  - Speed: top speed +10% a stage (rounded up); Acceleration II, Security I and Security II cost 10%, 10% and 5%
    (rounded down).
  - Fuel: Top Speed II cuts 2 hours of fuel range (at least 1).
  - Damage save: Security +4 a stage; a convertible −20% (rounded down).
  - Qualities: stabilized, camouflage (its terrain chosen), uncomfortable, hot and open, comfortable, dependable,
    luxury, off-road, redundant systems, rugged and environmental tolerance (its hazard chosen).
  - A technical conversion adds a firmpoint.
- **Fit (Table 4.28 and its notes, p247, p298–299):** the system warns when an upgrade is N/A for the vehicle's kind,
  or breaks one of these rules:
  - engine modifications in a muscle-, wind- or un-powered vehicle, or a nuclear one;
  - tires outside Large or smaller non-personal ground vehicles without off-road or tracked;
  - ergonomic seating in a personal vehicle or one with ejection seats;
  - an off-road suspension outside standard ground vehicles;
  - an emergency package outside the vehicles it lists;
  - too many technical conversions;
  - a second weatherproofing.
- **Acceleration boost (p298):** a free action from the vehicle's sheet. Acceleration +1d4, falling 1 as each later
  round starts. While it lasts, the vehicle is flammable (no blast) and its Maneuver checks have +1 error range. A
  natural 1 empties it until it's refilled.
- **Weapon mounts (p295–296, p299, p283):** 1 vehicle weapon at Medium, 3 at Large and 3 more a Size after.
  Hardpoints take only hardpoint-mounted weapons. Firmpoints take personal machine guns, grenade launchers and missile
  launchers, mounted with a full action. A hidden turret adds its Power Rating in hidden hardpoints. The system
  refuses a weapon its vehicle has no room for.
- **Qualities (p291, p294–297):**
  - Untrained driver: Table 4.71's penalty, with forgiving −2 and unforgiving +4. Trained only rules the check out.
  - Error costs on Maneuver checks: dependable and forgiving +1 die, unreliable −1.
  - Stabilized: each weather penalty eases by 2.
  - Muscle powered: Ratings and MPH from those aboard.
  - Unpowered: Acceleration 5 at most.
  - VTOL: trade up to 2 between the Ratings.
  - Jamming gear: on and off from the sheet; radar signature grows by half its Power Rating in Sizes.
  - Poor visibility: its penalty on Vision checks for those aboard.
  - Crashes: open adds lethal damage by cover (4d6 to 1d6); uncomfortable adds 5 to the save's DC unless open;
    passenger trap adds 1 a die.
  - Damage results: redundant systems ignore the first result in each location; tracked saves a tire against half
    the damage; ground effect doubles flotation results; run-flat tires cost 1 Turning a tire.
  - Fire suppression: 1d6 a round, as a note.

How the system reads these:
- **Weapon spots** follow the text's "6 at Huge, 9 at Gargantuan", so here the Sizes run in their usual order
  (Gargantuan before Colossal), unlike Table 4.75.
- **Firmpoints'** "machine gun" includes squad automatic weapons; rocket launchers aren't missile launchers.
- **Security Package II** is installed on top of stage I, as its "additional" losses say. Its redundant systems join
  stage I's.
- **A convertible** is open with no cover, since the upgrade lists none.
- **Redundant systems' locations:** crew is the occupant result and steering the controls. Repair makes them whole
  again.
- **"Untrained"** means no ranks in the Maneuver skill, or for Drive (and a personal vehicle's Acrobatics) no Drive
  focus for the vehicle's category. An NPC is judged by its ranks alone, since stat blocks rarely name the focus.
  Table 4.71's penalty adds to the usual untrained one.
- **Jumps** (p127): Table 2.28's two jump rows are moderate stunts, read by the run-up. After a whole round in a
  straight line the vehicle clears 1/5 of its current MPH in feet, plus 1/10 for every 3 the check beat the DC by;
  otherwise 1/10, plus 1/10 for every 5. Each part rounds up (M99).
- **Jamming gear's** half actions are charged as a full action at most in the round it's switched; the card names
  the rest.
- **Race tires** take a traction result at the start of each round after one moving through a terrain type or
  terrain modifier with a penalty.
- **Table 4.28's luxury fittings** rows are kept as the table prints them, although the factory row lists an install
  time.
- **Table 4.28's prices and times (p247; M140):** a percentage is that share of the vehicle's base street value, rounded
  up; "/×N" multiplies the value and the time once for each Size over Large, counted in the usual Size order (Huge,
  Gargantuan, Colossal), as p296 and p299 count them. So $5,000/×2 in a Gargantuan vehicle is $20,000; the table's
  example says $40,000, which only the hazard table's Colossal-before-Gargantuan order would give (Q6: the rule). "Per
  5-ft. sq." multiplies by the footprint's squares; "per tire" stays a price each. A time with no unit ("72/×2") is in
  hours. The Modify card and an installed upgrade's In Play section show the worked figures.
- **Factory upgrades (††, p247; M140):** a factory upgrade in an agent's vehicle that wasn't requested this mission (a
  Possession, Lifestyle or kept vehicle) is warned on the sheet and on the Modify card. A vehicle with no pick source,
  or a vehicle actor, isn't judged.
- **Fuel (Table 4.28 ∆, p247; M140):** a full load costs $10 an hour of range on the ground, $250 in the air and $25 on
  the water, a range in days counted in hours (a 5-day dirigible is $30,000). Refuel spends a fuel upgrade's 2 loads
  first, then the driver's or the user's agent's cash, or the GC waives it; the GC's refuel with no agent to pay is free.

Still left to the GC: race tires' Turning by surface, snow tires' off-road in snow,
convertibles' car types, Rough-field capability (the book prints no description), dual controls,
life support, living quarters, permanent weapons, a firmpoint gunner's 1/2 cover and
when a hidden hardpoint gives itself away. Overland comfort, sensors and wind power came in M121 (below), and
gliding's multiplier (8×, a service aircraft 6×, a performance aircraft 4×, Wind Rider +2; p297, p195) in M145.

### Weapon qualities, ammunition and thrown weapons
- **Anti-aircraft (AIR, p303):** an air vehicle's Defense gets nothing from its Acceleration lead over the attacker
  (p291); its Turning lead still counts.
- **Hardpoint-mounted (HDM, p303):** 1 hardpoint, and 1 more for each full reload installed with the weapon.
- **Threaded barrel (TBR, p304):** an upgrade made for "any firearm with the TBR quality" (muzzle brakes,
  suppressors) installed in a weapon without it is a warning. A threaded barrel upgrade gives the quality.
- **Towable (TOW) and tripod-mountable (TPD, p304):** towed or trailer-mounted costs 25% more, a tripod 10% more,
  rounded up: in upgrades and street value. Table 4.29 gives TOW to the light flamethrower and TPD to nothing.
- **Launchers (p299–300, p316–317):** a Standard Attack with a missile or rocket launcher, or a vehicle's artillery
  gun, bomb, cannon, torpedo, missile or rocket launcher, takes a full action. Mortars and rocket launchers take −3
  an increment past the first.
- **Grenades, molotov cocktails and thrown bombs (p306):** readying one is a half action; once thrown, the next isn't
  in hand.
- **Darts and shuriken (p306–307):** 2 or 3 Standard Attacks in a half action, no Strength to damage, sneak attack
  damage 1 point a die.
- **Nets and bolas (p307):** a net's hit leaves the target held. A bola's hit deals its damage and the effects of a
  Trip with the attack result as the thrower's check.
- **Caltrops (p307):** a set attacks a square, deviating on a miss. Entering it is a Reflex save (DC 12), or 1d4
  lethal and −5 ft. Speed to the end of the scene. A second set in the square adds nothing. Gathering a square's set takes
  5 full rounds (M119).
- **Ammunition (p322–323):** low-explosive fails a Damage save once at most; an erring non-lethal attack may be made
  lethal for 2 action dice; shot gives Sharpshooter Basics for the attack; a flash-bang round deals its printed flash
  and bang damage.

How the system reads these:
- **A towed or tripod-mounted weapon** is chosen on the owned weapon's sheet; the book prints no rule beyond its price.
- **"Ready each grenade"** is the Draw action, but never free as an Incidental one. An agent's stack loses one with
  each throw and is gone with the last; an NPC's isn't counted. Deleting the attack card doesn't give the grenade back.
- **A flurry** puts all its attacks on the target the dialog names; the GC moves a card to another target.
  Deadly Precision still adds its points to each flat sneak attack die.
- **The bola's Trip** is a Trip contest whose acting side is the attack result, with the bigger character's +4 a Size
  category. The book's "Athletics result" is read as the Trip check (Acrobatics, p363).
- **"An opponent"** of a non-lethal attack is the target: a player's character pays from its own dice, anyone else from
  the GC's.
- **Shot's "Sharpshooting Basics"** is Sharpshooter Basics, the feat's ranged rules for that attack; an attacker who
  has the feat gains nothing more.
- **Low-explosive** is read as its hit not being a blast for Damage saves: 1 failure, however badly.
- **Caltrops'** Speed penalty lasts the story's scene (the GC's End Scene). The square they cover is where the throw
  lands. Its attack card gathers it again: a full action of the thrower's a round in a fight, all at once outside one;
  done, the square is clear and the set is back in their stack (M119).
- **Backblast** (p317) has no rule beyond giving the position away, so it stays a note on the card.

## One-off weapon rules (p304, p307, p310–315, M81)

- **The Reutech Striker (p312):** each reload unwinds its spring, and it can't fire until it's wound again: 1 full
  action, or 2 below Strength 11, from the weapon's sheet.
- **The SPAS-12 and SPAS-15 (p312):** a half action while held ready switches them to pump action: manual action (−2)
  and 1 less error range.
- **Manual action (p304):** the first attack since the weapon was reloaded costs no Initiative.
- **The Browning M2hB (p313):** Single-Shot once every other round; Burst and Full Auto any time.
- **The Hecate II (p310–311):** a round that isn't subsonic destroys its removable suppressor.
- **Thermite (p307, p315):** its fire's damage never drops but by 1 on a 4 on 1d4, rolled at each round's end, and
  nothing puts it out. **White phosphorus (p307):** dropping and rolling doesn't lower its fire.

How the system reads these:
- **Switching back** to semi-automatic takes a half action with the weapon ready too; the book only names the switch
  to pump action.
- **A Single-Shot attack** is a Standard or final attack with no Burst, Autofire or Strafe; Cover Fire and Suppressive
  Fire lay down fire, so they don't count. One fired in a round bars another that round and the next. Outside a fight
  no rounds are counted.
- **"The first attack since it was reloaded"** follows the magazine each reload gives the weapon. A weapon never fired
  counts as just loaded, so an NPC's weapon, which isn't reloaded, pays from its second attack on.
- **The Hecate II's suppressor** is any suppressor upgrade fitted to it. A round is subsonic when subsonic ammunition
  is loaded, or the weapon is the .50 BMG Subsonic entry. Rounds fired as Cover Fire or Suppressive Fire destroy it
  too.
- **"Nothing can reduce" thermite's fire damage** is read as the fire's damage itself: no water, blanket, extinguisher
  or rolling lowers it, and the 1d4 replaces the fire's Damage save at the round's end, so it neither burns down nor
  spreads. DR still counts against the damage, less its armor-piercing.
- **Left to the GC:** the Neostead's two magazines, the Hawk's and Milkor's loading order, the Sten's magazine, the
  DShK's carriage, the boomerang's return, the combo chain and white phosphorus' hot casing. The Masterkey's mount, the
  LAW's collapsed Size and the SR25's quieter suppressor are M119's (below).

## Weapons in the packs (p272–323, M119)

- **Factory upgrades (UPG, p304):** a weapon that comes with upgrades already installed has each one's rules as its
  own: the L85A1's 4× scope, the HK33SG1's 6× scope and bipod, the M4 SOPMOD's kit. A sight's magnification picks its
  band (p321): 6× is 4.1–8×, 9× and 10× are 8.1–16×. The G36 comes with its buyer's choice of an advanced combat sight
  or a 6× telescopic sight (p310); the AI AW Covert with a concealment case that has the composite quality (p310).
  The book's unknown codes ACS (the Javelin's and Carl Gustav's sights) and NAP (the AGS-17's and Mk. 19's "1 optic")
  are read as UPG and NUL; those two launchers take an optics upgrade.
- **Vehicle weapons' fire modes (p299–300, p303):** machine guns fire Burst and Full Auto, Gatlings Full Auto only;
  rocket launchers Single-Shot, Burst or Full Auto; flamethrowers and grenade launchers as the personal ones; artillery,
  bombs, cannons, missiles and torpedoes Single-Shot only, whatever else allows. A bomb's range increment in feet is the
  carrying aircraft's current MPH (p299).
- **Underbarrel launchers (p272, p312, p316):** the M203, M203PI, AG36, BS-1, GP-25 and the Masterkey shotgun fire only
  mounted on a rifle that takes them (the M16 family, a Large assault rifle, the AKS-74U-UBN, the AK-47 family, any
  rifle), in its underbarrel location. Mounted, they cut its Recoil by their weight in pounds, rounded up (the
  Masterkey's 6), and share its grip, stock, recoil pad, sling, optics, rail and underbarrel upgrades. The M203PI and
  AG36 fire alone with their detachable stock fitted (5 minutes to fit or remove).
- **Reloads (p251, p272–273):** extra missiles cost 2 upgrades a stockpile; each missile weighs the launcher's second
  weight (Javelin 25.1, Milan 14.8, FIM-92 23, SA-7 22 lbs.), the PIAT's and M9A1's rockets 3 lbs., the BS-1's grenades
  0.4 lbs. and 1 upgrade (or R$80) each. A vehicle weapon with no ammunition listed: 1 upgrade and 10% of its street
  value (rounded up) a stockpile.
- **How loud a shot is (p121, p303, p311, p321):** a suppressed shot counts as normal speech for detection, or a
  whisper with subsonic rounds; subsonic rounds alone are a scream. An integral suppressor gives −10 to Notice and
  Search checks to hear it (−15 subsonic), the SR25's −3 (−5).
- **How easy a weapon is to spot (p303, p318, p321):** an extended barrel −2 to the Stash Item check, a fitted
  suppressor −4, an extended collapsible stock −2.
- **Tracers (p323):** every Notice or Search check to locate the shooter succeeds, that round.
- **Clockwork Action (p318):** an error with the weapon rolls 1d6; even, it can't be activated as a critical failure.
- **A duckbill (p318):** any round but shot, flechette or rock salt fails the attack, destroys the duckbill and makes
  the shotgun save against the round's most damage.
- **Retractable (p306, p320):** folding or unfolding takes a half action, and folded the weapon is 1 Size smaller. The
  switchblade is retractable. The LAW collapsed is Medium, and readying it takes a half action (p317).
- **Flamethrowers (p315–316):** gasoline or another field fuel gives +1 error range (not the Hydroar's) and half the
  range increment, rounded down to 5 ft. A threat against someone carrying one may spend 4 action dice to put the
  critical on the flamethrower; destroyed, it explodes for explosive damage equal to the shots in its tank, 10-ft.
  blast increment, and its wearer gets no Reflex save.

How the system reads these:
- **A factory upgrade's columns:** the printed Recoil, range and weight stand, and the upgrade's own rules are added on
  top (a factory ported barrel's −3 Recoil, say). Only "loses a quality" is left out, since it describes taking a part
  off. An integral suppressor named among them is the weapon's INS quality.
- **The G36's choice** is its weapon switch, made outside a fight for no action; the G36C and G36K have the advanced
  combat sight alone.
- **The Javelin's sights** are the table's 4× telescopic and 9× night vision sight (p273); its description gives the
  control unit night-vision optics without magnification (p316).
- **A shot "this round"** is one in the fight's round, or outside a fight one less than a round of world time ago. The
  Stealth or Hide dialog starts from the loudest shot's row at the nearest other character's distance, and autofire's
  for a burst, Autofire or Strafe. The integral suppressor's penalty is an `against` modifier on the shooter, so it
  reaches every check made to hear them.
- **The spotting penalties** come off every Stash Item check the carrier makes while the barrel or suppressor is
  fitted, since the check names its item only after it's rolled. The extended stock's is asked, as the extension is.
- **The duckbill's round fired** isn't counted off the weapon; the attack makes no card.
- **A flamethrower's tank** is the shots loaded, not the fuel carried for refills.

## Recordings, taps and listening gear (p113–114, p279–282, p288, M82)

- **Recording devices (p288):** recording is a Search/Perception check, with the device's Cap column (+5
  commercial-grade, +10 professional-grade). An Examine Media check on the recording is capped at the examiner's own
  cap or that Perception result, whichever is lower.
- **Examine Media (p113–114):** Table 2.17 sets the DC and error range by the recording gear's grade: professional 15,
  commercial 20, consumer 30 with +1. A success gleans 1 clue; a critical success 1 more per die spent on it, 5 at most.
  Retrying needs an enhancement first: a check at the original DC + 10 that gleans no clue. A failed enhancement leaves
  nothing more to learn.
- **Voice modulator (p280):** unmasking the voice takes 3 clues from Examine Media checks.
- **Media-safe (p230–231, p282):** recording checks of the gadget's user take −10 to their result cap.
- **Taps (p279–280):** each minute of a call, each caller may make a Notice/Awareness check to hear it click: DC 20 for
  a physical tap, 30 for a wireless one. A tap detector on the phone lowers it by 5. The cellular interceptor's tap
  can't be detected, and takes 10 minutes to set up (on the clock since M145).
- **TEMPEST interceptor (p280; M145):** a 1-minute Electronics (Int) check at DC 30, with the Concentration and Gear
  tags, shows one computer's screen within its range; EMP-hardened devices and vehicles are immune.
- **Laser microphone (p279; M145):** aimed at a surface up to 1 in. thick with a Damage save of +6 or less, the user
  hears from there while they keep still and concentrate.
- **Fiberscope (p288):** looking through it, Notice and Search checks take −5 to the result cap, and their range
  penalties count in 5-ft. increments.

How the system reads these:
- **The recording** is kept on the device by the card's button, with whatever result the card shows then. The Record
  button is the one way to make it, so the device's Cap column is no longer a box of its own.
- **A masked voice** is read from the character the recording check is aimed at: one carrying a voice modulator that's
  switched on. Only video and sound recordings keep it. Each recording counts its own clues toward the 3.
- **An error** on Examine Media gleans an inaccurate clue, which the GC gives and the system doesn't count; like a
  failure, it calls for the enhancement.
- **Examine Media is Secret,** so the GC counts what its card gleaned, and a player's view of the device shows the
  recordings but not their clues or an enhancement owed. The cap the recording sets holds even when Well-Rounded's
  boosts would lift it.
- **Looking through the fiberscope,** a Notice or Search check is made by sight alone, so hearing's better range doesn't
  stand in for it.
- **Callers** are picked from the tokens on the scene; a tap detector counts when it's carried and switched on.
- **Left to the GC:** which clues a recording holds, film loads, the Media-safe gadget model and the SATCOM relays.
  Since M145 the field glasses set up make the visual increment Wis × 100 ft. (read as the parabolic microphone's
  Wis × 30 is), and the TEMPEST interceptor and laser microphone play (above).

## Vehicle, gadget and gear leftovers (p227, p278–282, p291–297, p336–337, p359, M53)

- **Fuel (p227):** the R/F column is hours of fuel at cruising speed; each hour above cruising uses 2. A combat or
  chase round uses a minute.
- **Drones (p294, p297, p127):** a drone is run by cable or by radio with a Signal Rating, out to its maximum range
  (recon 3 mi., close-range UAV 15 mi., mid-range 40 mi., high-endurance 100 mi., tilt-rotor 7 mi., ROV 2,500 ft., EOD
  500 ft.). A lost signal stops it. Its Maneuver checks have +1 error range and a result cap 10 lower.
- **Collisions (p336–337), firmpoints (p295), open vehicles (p296), skeleton crews (p291):** see "How the system reads
  these" below.
- **Gadgets (p280–282):** Burrow gives the burrow quality to its user or the Housing (whose Strength is its Damage save);
  a Hidden compartment holds 1 item a Size smaller, found at DC 25; an Incinerator destroys or breaks what's inside by
  Damage save and grade, and a character inside saves at DC 18 or 24 or is destroyed; Incorporeal lets physical attacks
  pass through, walks through solid matter and ignores falls; a Remote control works the gadget from afar.
- **Manipulate Opponent's Gear (p359):** 1 piece of the loser's non-weapon gear that isn't concealed, covered or
  stashed is readied, switched on or off, or used. Unbuckled armor has ½ its DR until a half action outside a grapple.
- **Radio encryption (p279):** an Analysis/Decipher check at DC 5 × the radio's Power Rating translates the signal.

How the system reads these:
- **Fuel above cruising** is a rate: time above cruising burns twice as fast, to the second, not in whole hours. Any
  vehicle marked moving burns as the clock moves, except one in a chase or on a scene whose combat has started, which
  burns by the round instead. Days are 24 hours, years 365 days, and "r" is rounds, a minute each; N/A, PD and a
  trailer's negative entry have no tank to track.
- **A drone's range** is a flat limit: the table gives no increment, so there's no degraded band. A radio link is lost
  when jamming takes its Signal Rating to 0 or below (p278), a vehicle's jamming gear reaching in 5-mile increments
  (p296). A cable can't be jammed. A lost signal stops the drone (an aircraft hovers or circles, not a forced landing),
  and finding it again doesn't restart it. The Signal Rating and range come from the drone's name, or a number in its
  quality ("DRN (radio 4)"). Simulator Jockey's "standard penalty" is read as both the error range and the result cap.
- **A collision** does nothing the book names to the people inside a vehicle. It's read as a crash for them: a Reflex
  save at half the damage their vehicle took, and half of it on a failure, with Bail Out!, passenger traps and advanced
  passenger protection as for a crash. An open vehicle's extra dice and the forced stop stay a crash's. A drone's
  driver is its operator, working it from afar, so neither a crash nor a collision throws them about.
- **The firmpoint gunner's ½ cover** lasts until the start of their next Initiative Count, as Smash Defense does,
  whatever the vehicle. Outside a started combat there's no count to end it, so it isn't given. **An open vehicle's**
  occupants have its listed cover against attacks; attacks on an enclosed vehicle's occupants stay the GC's.
- **A skeleton crew** boards the vehicle its owner is aboard, else the one vehicle in play with the pick's name, else
  waits for the gear sheet's button. Nothing else ties an agent's vehicle pick to a vehicle on the map.
- **Burrow** left unchosen means its user, as Invisibility's "Yourself" does.
- **Physical attacks** against an incorporeal character are read as these damage types: lethal, subdual, collision,
  falling, explosive, acid and sneak attack. Fire, heat, cold, electrical, laser, flash, bang, vacuum, stress and
  contagion need no physical connection. A fall's stress is falling damage too. Harm from within that no DR stops
  (dying, bleeding, smoke, hunger, exertion) isn't an attack, so it still lands. The book's "touch attack" is defined
  nowhere, so it stays the GC's.
- **An Incinerator's murder** is a victim who wasn't already dead destroyed on a failed save; the Reputation or Net
  Worth follows the user's allegiance. A destroyed body takes −25 wounds and is dead, and the head or torso left inside
  an object as Incorporeal ends is −20 wounds and dead at every Size. It burns what its user ticks: their own items and
  one targeted character; the Housing is fireproofed.
- **A Hidden compartment** can be found only in a carried Housing or a Common Item.
- **Away from its Housing,** a gadget's buttons work only through an intact Remote control. A Common Item Housing is
  always to hand.
- **"Ready … non-weapon gear":** non-weapon gear has no ready state, so Manipulate Gear acts on what's out: power,
  uses and buckles, with "something else" for the GC. Covered is armor under its layer, concealed a miniature not out,
  stashed an upgrade installed in something or gear not carried. Disguised armor is worn openly, so it counts.
- **Unbuckled DR** is the armor as worn, built-in upgrades included, halved once and rounded down.
- **Radio encryption** is a code, so Cryptographer counts its Power Rating 2 lower. It's one Decipher check by whoever
  picked the signal up, not a Complex Task. Only items named "encrypted" count, and only a radio signal: radar, sonar
  and thermal signals aren't asked to be deciphered.
- **Moving a security device** has no rule: it's installing it again, so the area moves (to another scene too) while
  the Installation check, time and cost stay the GC's. A lock unlocks its old door unless another working lock holds it.

## Vehicles: seats, cargo, sensors and the wind (p100, p226–227, p278, p292–297, p299, p304, p367, M121)

- **Seats (p227):** Occupancy is crew, then passengers. A passenger space holds 100 lbs. of cargo, or 200 lbs. with
  its seat taken out.
- **Cargo (p226):** the Cargo column is the weight carried. Nothing the vehicle's own Size or bigger rides as cargo. A
  cargo space takes passenger seats at 1 seat per 200 lbs. of its capacity.
- **Cargo and W/G results (p292–293):** a random cargo item, or a random weapon or piece of vehicle gear, takes the
  attack's damage less the vehicle's Damage save bonus (1 at least), armor-piercing lowering that bonus first.
- **A blast's occupant result (p292):** 1 more random occupant per 5 ft. of blast increment, to half those aboard.
- **Hot, luxury, ornamented (p296, p304):** a vehicle loses hot to any critical hit and luxury to 2 or more; a weapon
  loses ornamented to any. A Mechanics/Repair check restores the quality.
- **Sensors (p293, p296, p278):** finding a vehicle with a sensor is an Electronics (Int) check against its signature
  DC, with Search's synergy and the Gear Only, Hearing and Vision tags. A vehicle's sensors have a Power Rating by
  kind and a 10-mile range increment, under the signal rules: reached within 5 increments, degraded at 6–10 (Table
  4.64), and cut by jamming.
- **Comfort (p294, p296):** in an uncomfortable vehicle, 1 subdual damage to each occupant for every hour of
  continuous overland movement after the first; in a comfortable one, each character recovers vitality as if resting.
- **Wind power (p297):** the wind's speed with the wind, a quarter (rounded down) against it, one and a half times
  (rounded up) across it; Acceleration Rating the wind's speed ÷ 15, rounded down. Winds: light 5–15 MPH, moderate
  16–30, strong 31–50, severe 51–75, a tornado 100 or more, when only going with it is possible.
- **Vehicle weapons in a chase (p299, p367, p100):** whoever pilots has 1 half action a round, and fires a vehicle
  weapon that needs a full action by multi-tasking: −5 synergy (1 less per 5 Resolve ranks, −2 at best), error range
  +3, and 1 more action die to activate a threat.

How the system reads these:
- **Who sits where:** those aboard fill the crew positions first, the driver first of all, as a muscle-powered
  vehicle counts them; the passenger seats left empty each carry 100 lbs. A crowd or a skeleton crew takes a seat a
  head. A drone's operator works it from afar and takes no seat.
- **A cargo column that isn't a weight** (a mount's "NPC", a bicycle's "PD", the tanker's 7,000) sets no limit, and
  an Occupancy that isn't on record seats anyone. A vehicle with neither typed in has nothing on record, and holds
  whatever is stowed in it; a blank Cargo column beside a known Occupancy is the tables' dash, no capacity.
- **Sizes** compare in their usual order (Gargantuan below Colossal), as Table 4.8 lists them on the same page as the
  rule, not in Table 4.75's.
- **"Vehicle gear"** is what's fitted to a vehicle on the map: its upgrades and Mechanisms. The weapons its weapons
  quality lists are no items, and neither is cargo typed in as words: when the die falls on them the card gives the
  damage and the DC, and the GC rolls.
- **A cargo or gear item's save** is its own Damage save against the damage passed on (p226): armor-piercing lowers
  its bonus too, and a blast adds a failed save for each 10 it fails by. The critical hit was the vehicle's, so the
  item's failures aren't doubled.
- **"Up to a maximum of ½ the vehicle's current occupants"** is read of the additional occupants, rounded down: with
  4 aboard a 15-ft. blast reaches 2 more, 3 in all.
- **A blast weapon's critical hit** reaches the vehicle it was scored on through the blast's area card (p226's own
  example is a rocket's critical hit on an item). A character's critical hit from a blast is still the GC's.
- **"Suffers a critical hit"** is any hit with a critical activated, whether or not the Damage save holds. A weapon
  suffers one only when the attack was aimed at it.
- **A degraded sensor signal** takes two checks, as the book has two rules: one to pick the signal up (Table 4.64),
  then the search against the signature DC.
- **What a sweep may look for:** the GC picks among every vehicle in play. A player picks among the vehicles they may
  see (one whose sheet they may open, or with a token in view on the scene), and for anything else, a structure
  included, types the signature DC the GC gives.
- **Overland movement** is a moving vehicle while the game clock runs outside a fight or a chase. "Continuous" ends
  when the vehicle stops, and its hours count only while its fuel lasts: one that ran dry has stopped, whatever its
  sheet says. Uncomfortable's subdual is dealt in an open vehicle too: open spares only the crash save.
  The rest a comfortable vehicle gives is vitality alone, at the rate a rest would give that character that day.
- **A sailing vehicle** never goes past the top MPH it prints, as no vehicle does (p227), and until the GC gives a
  wind speed its printed Acceleration stands. On a scene whose wind has a direction (M144), its heading follows the way
  its token travels: within 45° of the way the wind blows is with it, within 45° of straight into it against it, and
  across it otherwise. Off the map, or with no direction set, the GC sets it on the sheet. A wind of 76–99 MPH, which the book doesn't name, is a tornado's.
- **"A vehicle weapon that requires 1 full action to use"** is any attack with one that costs a full action: the
  heavy weapons' Standard Attack, and Autofire or Strafe with a machine gun. The pilot's Maneuver checks later in the
  same round are multi-tasked too, as p100 says of every check made while multi-tasking.

Still left to the GC: which vehicles are "bulk cargo vehicles" (any that lists a weight takes seats); cargo and seats
in an agent's own vehicle pick, which isn't the vehicle on the map; a Mechanics/Repair check on a vehicle on the map
(the sheet's Repair button follows it); a submarine's dive against radar and thermal sensors; structures' signatures;
the multi-role fighter's sensors, which print no Power Rating (the sweep asks for one); a rest taken with the clock
moved on while riding a comfortable vehicle, which would heal twice; and a
pilot's Maneuver check rolled before the shot in the same round.
