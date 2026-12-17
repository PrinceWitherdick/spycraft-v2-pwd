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

All checked on 2026-12-17 on `claude/nifty-hopper-asl2ut`; none of the smoke tests named has run.

- [x] **F-050, the check dialog's odds** (p90, p96). p90 says "The result cap is lifted with a threat (see page 96)".
  We read that as: a threat can still succeed past the cap, so an untrained Acrobatics roll at DC 16 shows 5%, not the
  0% the finding expected. Read p96 to confirm a natural threat beats a cap that's below the DC.
  Code: `module/rules/check-readout.js` `checkChance`.
  Checked 2026-12-17, fixed (0fc7147): p90, p98 (the cite's p96 is the printed page). p98 grants a threat only on a
  check that succeeds, then lifts the cap, so success is judged under the cap: a cap below the DC can't be beaten, and
  the odds read 0%. `resolveCheck` changed; smoke: rolls.
- [x] **F-021, healing and conditions** (p335). We don't remove conditions when vitality or wounds are healed. Check
  whether any condition (staggered, unconscious, dying) ends as health returns.
  Checked 2026-12-17, fixed (8032833, 34874c4): p333, p343–344. Dying is −1 to −9 wounds, so healing to 0 or more by
  any means ends it, as stabilizing does; unconscious (2d4 hours' sleep) and fatigued (8 hours' inactive rest) stay.
  `dyingHealedOut`, and an `updateActor` hook in recovery.js whispers the GC; smoke: body. Keeping fatigue while
  vitality is 0 or wounds are down (`recoveryLocks`) is still our reading.
- [x] **F-033, stress from a hit**. The stress a hit brings is its own save, after the hit's Damage save. Find the rule
  for the weapon or effect involved and confirm the order.
  Checked 2026-12-17, confirmed (7d798c3): p334–341. Damage of two types is applied type by type (p335), each type's
  stress with its own Damage save, and a failed stress save knocks out (p334). Only a comment that quoted the book was
  reworded.
- [x] **F-035, out-of-sight Vision checks** (p342, blinded). Any Vision-tagged check at a token out of sight is made as
  if blinded. Check that the book means this beyond attacks.
  Checked 2026-12-17, confirmed (0005d01): p103 (the Vision tag), p342, p356. The tag needs sight and brings the
  blinded modifiers to any Vision check, not only attacks. The tag's cite moved from p101 to p103.
- [x] **F-036, holds and Cheat Fate** (p400). Holds end when an NPC cheats fate. Confirm.
  Checked 2026-12-17, confirmed (ed5b236): p400, p359. Cheating fate escapes capture or death, and escaping ends a
  hold. Comment cites p400.
- [x] **F-039, attacks past maximum range**. The GC may still attack past maximum range (warned), a player can't.
  Check whether the book forbids it outright.
  Checked 2026-12-17, fixed (f54af03): p349 (p227 has the increments). A weapon can't be used effectively past maximum
  range: a player is refused, the GC warned, as with the other refusals. A Strafe past maximum range was rolled after
  a warning, even for a player; now it's refused before anything is spent. Cites corrected; smoke: queries.
- [x] **F-041, NPC building**. Uncounted grades go to 1; a special NPC is never a group. Check the NPC chapter.
  Checked 2026-12-17, confirmed (7715526): p445, p447, p454, p457. Groups are of standard NPCs (p445), so a special
  NPC is never one; grades the book leaves out (a special NPC's Damage save, an animal's Competence) are stored low,
  our choice. The XP reward cites moved from p452 (the book's printed reference) to p454.
- [x] **F-049, the Lead nudge** (p365). A GC nudge to 0 or 10 ends the conflict only once it's under way.
  Checked 2026-12-17, confirmed: p365, p370. The Lead is checked in Step 3 (0 or lower, 10 or higher); the book has no
  GC nudge, so the same thresholds once under way are consistent.
- [x] **F-054, Twists**. The leader's player rolls a Twist, as they roll the side's check. Find the Twist rule.
  Checked 2026-12-17, confirmed: p93, p369, p372, p388, p390. A Twist is an Advantage on the side's next opposed
  check; in a cooperative check the leader rolls (p93), helpers the same skill untagged. Interrogation, hacking and
  infiltration have none.
- [x] **F-059, liquidating Wealth** (p219). Points granted (Silver Spoon and the like) can't be sold, and the cash
  follows the current score. Check both.
  Checked 2026-12-17, fixed (9942325): p222 (p219 only points to it), p224, p199. Any Wealth point may be liquidated,
  granted ones included, at $10,000 × the current score, never below 1. Bought points go first, then granted
  (`system.wealth.grantedSold`). Also fixed: at the cap of 10 with granted points over it, a sale paid but left the
  score at 10. Smoke: wealth.
- [x] **F-062, untrained reach** (p304, RCH; p351). An untrained wielder takes no reach penalty. Check whether reach
  needs the proficiency.
  Checked 2026-12-17, confirmed: p304, p329. The −5 against an adjacent target comes with the extra Reach a trained
  attack gets; untrained takes neither.
- [x] **F-064, Finesse** (p303). The box starts ticked only when Dexterity gives more damage, compared one-handed.
  Check whether a two-handed Strength bonus should count in that comparison.
  Checked 2026-12-17, confirmed: p303, p349. The two-hands +4 Strength is only for a 1-handed weapon held in both,
  which Finesse gives up; the dialog starts one-handed, so comparing one-handed is right.
- [x] **F-066, the Healing Mechanism** (p281). "1 person": we offer the user first, then targets and the scene's
  agents. Also: `module/actions/gadgets.js` cites the Healing and Regeneration rules as p282–283, but Healing is on
  PDF p281; fix the cites if they're off.
  Checked 2026-12-17, confirmed (6c5d8d3): p280–283. Any 1 person; offering the user first is fine. Cites put right:
  Attack, Attribute Boost and lost Mechanisms p280; Healing, Incinerator, miniature gear p281; Regeneration,
  Invisibility, Sensor mask, Silence, Skill boost p282.
- [x] **F-067, vehicle stat lines**. The read view shows Acceleration/Turning and MPH with upgrades, before harm and a
  boost. Check the vehicle chapter's order.
  Checked 2026-12-17, confirmed: p292–293, p298–299. Upgrades change the Ratings and MPH for good, harm until
  repaired, a boost falls back to standard: upgrades, then harm, then the boost.
- [x] **F-073, resting together** (p335; sleep p116–119). The team's rest shares the time, light activity and sleep; a
  Treatment check and an Interest stay per agent. Confirm nothing in the rest rules is per character.
  Checked 2026-12-17, confirmed: p335, p143–145, p55, p116–119. Nothing in the rest rules is asked per character;
  amounts, a Treatment check's doubling, an Interest's stress and sleep's subdual stay per agent.
- [x] **F-075, mastermind and henchman rules** (p449–450). A check the GC requested aims at no one, so the villain's
  narrower threat range and dearer criticals don't apply. Check those rules cover only checks targeting the villain.
  Checked 2026-12-17, confirmed: p449–450. The narrower threat range and dearer criticals apply only to checks aimed
  at the villain (p450's "henchman" there reads as a slip for mastermind). A GC-requested check may now name a target
  (Request a Roll's "Aimed at", 2026-12-16), so it applies them. Smoke: rolls.
- [x] **F-079, a dramatic scene** (p426). New Mission ends a dramatic scene; the scene count keeps running. Check
  whether a new mission should also start the scene count again.
  Checked 2026-12-17, confirmed: p426. The dramatic rules last the scene; the book has no scene count, and
  `sceneCount` keys once-a-scene uses, so it keeps running. New Mission's dialog now ends the last scene first, unless the
  GC unticks it (2026-12-16).
- [x] **F-046 (e), Table 4.71** (p291). A driver's Maneuver check uses their vehicle's focus, or none if they lack it.
  Check whether a focus they hold in another vehicle category does anything.
  Checked 2026-12-17, fixed (f4856c4): p291, p100. Each category has its own Drive focus and only that one counts; the
  dialog offered any focus held, and checks without it counted any. Now only the vehicle's (`focusesThatCount`).
  Smoke: m44-vehicles. A personal vehicle (driven with Acrobatics) without its Drive focus is untrained (p110): full
  ranks, as p100's halving is for focus skills alone, 2 more error range (p94) and Table 4.71's penalty (2026-12-16).

## 3. Already read against the book (no need to redo)

- F-081, the Rules Quick Reference: p400 (2 GC dice per step of Caliber), p342 (deafened), p377 (Security takes the
  higher of Sites and Tools), p334 (permanent injuries to the highest attribute), p64 (Refresh), p65 (awarded dice per
  serial; p442 says per mission, so the book disagrees with itself), p366 (Lead distance).
- F-080: p56, "possess at any time", so "held".
- F-046 (k): p390 and p460, the personal shift for player characters and villains.
- F-066: p281, Healing treats 1 person.
