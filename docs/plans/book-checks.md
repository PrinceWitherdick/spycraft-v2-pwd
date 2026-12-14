# Book checks left from the live test fixes

Things the cloud session built or decided without being able to read the rule in full. Check each against the PDF, fix
what's wrong, and tick it off. Page numbers are PDF pages (CLAUDE.md): the core rulebook is printed + 2. In the
supplements, This Is My Rifle, Red Heat and This Is My Gun are printed + 1, and Dragon's Fury is + 0
(`module/rules/books.js`).

The commits are on `claude/zealous-bohr-xgb60d`. "Code" names where to change it.

## 1. Bag Full of Guns qualities (F-063): not read from the books at all

The supplements' text isn't in the book repo (`.extract/books/` is empty in the cloud), so all nine were built from our
own hover hints in `languages/en.json` (`spycraft.weaponQualities.<code>.hint`). Where those hints came from is the
first thing to confirm. Quality pages, from `module/rules/weapons.js`: This Is My Rifle p4 (LUG, MOD, NSP), Red Heat p3
(SUB), This Is My Gun p3 (CMF, MIN, MOD, PUN, SPL, 2RB), Dragon's Fury p3 (PUN, SPL).

To get the text into `.extract/` on the PDF machine: `npm run extract -- --book <key>`, then `npm run book:push`.

- [ ] **2RB, Two-Round Burst** (This Is My Gun p3). We do: Burst spends 1 extra round (2 in all), and lands a second
  hit at margin 5 but never a third. Check: whether Burst needs any other change (its −4, error range, recoil);
  whether the hit thresholds are 5 and nothing else; whether it affects Autofire.
  Code: `module/rules/combat.js` `shotsUsed`, `hitsFor` (`twoRound`).
- [ ] **PUN, Punishing** (This Is My Gun p3; Dragon's Fury p3). We do: each shot fired deals the shooter 4 − Str
  modifier subdual (never below 0), past armor. Check: per shot or per attack (a 3-round Burst deals 3× now); "Strength
  bonus" as the modifier; the two books differ (Dragon's Fury: 4 subdual unless Strength 16+), so which one wins, or
  whether each book's weapons follow their own book.
  Code: `combat.js` `punishingSubdual`; the `punishing` attack step in `module/actions/ammo.js`.
- [ ] **MIN, Minimum Range** (This Is My Gun p3). We do: a target closer than the bracketed distance takes half damage,
  rounded down, at least 1; an unknown distance doesn't count. Check: "at least 1" (it's in our hint); whether exactly
  at the distance counts as inside (we say no); whether a miss or blast is affected. In the packs it's on the Frag-12
  rounds, so check it belongs on the round.
  Code: `combat.js` `insideMinimumRange`; `module/actions/attack/damage.js`.
- [ ] **SPL, Splash** (This Is My Gun p3; Dragon's Fury p3). We do: once the target is hit, the GC presses Splash; each
  character in a square next to the target (diagonals count, the target's own square doesn't) rolls Reflex DC 15, and
  each who fails takes half of each hit, rounded down (a 1-point hit splashes nothing). Check: the DC; "half the damage
  dealt" (rolled, or what the target actually took after DR); rounding; whether a miss splashes; whether characters in
  the target's own square are caught.
  Code: `combat.js` `footprintAdjacent`, `SPLASH`, `splashDamage`; `module/chat/damage-card.js` `applySplash`.
- [ ] **SUB, Submersible** (Red Heat p3). We do: underwater, the weapon fires whatever its kind, at half the underwater
  attack penalty rounded down (−4 → −2, −2 → −1), out to 5 range increments, with no Autofire, Strafe or Burst. The
  depth in brackets isn't used (the map holds no depth). Check: the rounding direction; whether range is 5 increments
  or something else, and how the half increments below the depth work; whether the Reflex save and skill penalties are
  halved too, or only attacks.
  Code: `combat.js` `SUBMERSIBLE`, `submersiblePenalty`; `module/actions/attack/options.js`, `attack/roll.js`.
- [ ] **CMF, Camouflaged** (This Is My Gun p3). We do: a carried weapon gives a box (+1, untyped) on Sneak/Stash Item
  (Scenery) and Tactics/Ambush, ticked when in its terrain. Check: the bonus, its type and which checks; whether hiding
  oneself (Blend/Sneak Hide) counts too. Our vehicle CMF gives +2 to Blend/Stealth and Sneak/Hide
  (`module/rules/vehicle-qualities.js` `aboardRules`), so check the two don't contradict.
  Code: `module/rules/weapons.js` `camouflagedRules`; `module/actions/vehicle-qualities.js` `camouflagedWeaponRules`.
- [ ] **LUG, Limited Upgrades** (This Is My Rifle p4). We do: no upgrade needing a rail, optics or underbarrel location
  unless it came with the weapon (its UPG list); barrel and other upgrades are fine. Check: which locations; whether
  barrel upgrades or mounted underbarrel launchers are barred too.
  Code: `module/rules/gear-fit.js` `limitedUpgradeBarred`, `LIMITED_LOCATIONS`; `module/rules/gear.js` warnings;
  `module/actions/repair.js` `fitsOn`.
- [ ] **MOD, Modular** (This Is My Gun p3; This Is My Rifle p4). We do: Reconfigure picks another configuration (the
  catalog entry with the same name up to the last ", "), rolls Mechanics/Modify against the weapon's Complexity, and on
  a success swaps in that stat line, keeping pick, carrying and shots. The bracketed time is only shown on the card.
  Check: the check and DC; what a failure or error does; whether the time is a fixed cost or a check time; whether
  installed upgrades survive the switch.
  Code: `module/actions/modular.js`; `weapons.js` `modularName`, `modularConfigurations`.
- [ ] **NSP, Non-Standard Proficiencies** (This Is My Rifle p4). We do: the weapon takes the proficiency, attribute and
  untrained penalty of the first Table 4.77 category with the named proficiency; a second name is the out-of-sight
  proficiency. So the XM8 SAW's "tactical" is a GPMG (−8 untrained), and "tactical/indirect" is a grenade launcher.
  Check: which category's penalty the book means (−8 machine gun, or −6 like the grenade launcher); the "category's
  special rules" (suppressive fire and so on) aren't applied.
  Code: `weapons.js` `nonStandardCategory`, `attackBasics`.

## 2. Core rulebook: choices made where the rule was unclear or not read in full

- [ ] **F-050, the check dialog's odds** (p90, p96). p90 says "The result cap is lifted with a threat (see page 96)".
  We read that as: a threat can still succeed past the cap, so an untrained Acrobatics roll at DC 16 shows 5%, not the
  0% the finding expected. Read p96 to confirm a natural threat beats a cap that's below the DC.
  Code: `module/rules/check-readout.js` `checkChance`.
- [ ] **F-021, healing and conditions** (p335). We don't remove conditions when vitality or wounds are healed. Check
  whether any condition (staggered, unconscious, dying) ends as health returns.
- [ ] **F-033, stress from a hit**. The stress a hit brings is its own save, after the hit's Damage save. Find the rule
  for the weapon or effect involved and confirm the order.
- [ ] **F-035, out-of-sight Vision checks** (p342, blinded). Any Vision-tagged check at a token out of sight is made as
  if blinded. Check that the book means this beyond attacks.
- [ ] **F-036, holds and Cheat Fate** (p400). Holds end when an NPC cheats fate. Confirm.
- [ ] **F-039, attacks past maximum range**. The GC may still attack past maximum range (warned), a player can't.
  Check whether the book forbids it outright.
- [ ] **F-041, NPC building**. Uncounted grades go to 1; a special NPC is never a group. Check the NPC chapter.
- [ ] **F-049, the Lead nudge** (p365). A GC nudge to 0 or 10 ends the conflict only once it's under way.
- [ ] **F-054, Twists**. The leader's player rolls a Twist, as they roll the side's check. Find the Twist rule.
- [ ] **F-059, liquidating Wealth** (p219). Points granted (Silver Spoon and the like) can't be sold, and the cash
  follows the current score. Check both.
- [ ] **F-062, untrained reach** (p304, RCH; p351). An untrained wielder takes no reach penalty. Check whether reach
  needs the proficiency.
- [ ] **F-064, Finesse** (p303). The box starts ticked only when Dexterity gives more damage, compared one-handed.
  Check whether a two-handed Strength bonus should count in that comparison.
- [ ] **F-066, the Healing Mechanism** (p281). "1 person": we offer the user first, then targets and the scene's
  agents. Also: `module/actions/gadgets.js` cites the Healing and Regeneration rules as p282–283, but Healing is on
  PDF p281; fix the cites if they're off.
- [ ] **F-067, vehicle stat lines**. The read view shows Acceleration/Turning and MPH with upgrades, before harm and a
  boost. Check the vehicle chapter's order.
- [ ] **F-073, resting together** (p335; sleep p116–119). The team's rest shares the time, light activity and sleep; a
  Treatment check and an Interest stay per agent. Confirm nothing in the rest rules is per character.
- [ ] **F-075, mastermind and henchman rules** (p449–450). A check the GC requested aims at no one, so the villain's
  narrower threat range and dearer criticals don't apply. Check those rules cover only checks targeting the villain.
- [ ] **F-079, a dramatic scene** (p426). New Mission ends a dramatic scene; the scene count keeps running. Check
  whether a new mission should also start the scene count again.
- [ ] **F-046 (e), Table 4.71** (p291). A driver's Maneuver check uses their vehicle's focus, or none if they lack it.
  Check whether a focus they hold in another vehicle category does anything.

## 3. Already read against the book (no need to redo)

- F-081, the Rules Quick Reference: p400 (2 GC dice per step of Caliber), p342 (deafened), p377 (Security takes the
  higher of Sites and Tools), p334 (permanent injuries to the highest attribute), p64 (Refresh), p65 (awarded dice per
  serial; p442 says per mission, so the book disagrees with itself), p366 (Lead distance).
- F-080: p56, "possess at any time", so "held".
- F-046 (k): p390 and p460, the personal shift for player characters and villains.
- F-066: p281, Healing treats 1 person.
