# Roadmap

Each milestone should leave the system playable at its level and fully tested. Design notes for
each one are in `docs/design/architecture.md`; the rules are in `docs/rules/`.

## M0: Foundation ✅
- Private repo, v14 skeleton, tooling copied from Mythic Bastionland (lint, vitest, esbuild bundle,
  pack scripts, CI).
- Legal files and the no-leak test.
- Rules reference, and the `npm run extract` pipeline stage.
- Core tables encoded and tested: attributes, Table 1.3, result caps, Request DC.

## M1: Agent sheet (built; to be checked in a Foundry world)
- Class items with per-level tables. Derived BAB, saves, Defense, Initiative, vitality, wounds and
  Wealth.
- Talent and specialty grants applied as data.
- Skills: ranks, focuses, fortes, class/cross-class cost, max ranks, result caps.
- Character-creation helpers: point-buy validation, skill-point budget.
- Faction (Reputation) or Freelance (Net Worth), and Lifestyle / Possessions / Spending Cash.

The simplifications left for later are listed under "Derived stats (M1)" in
`docs/design/architecture.md`.

## M2: Rolls and action dice (built; to be checked in a Foundry world)
- Check roll with the modifier-stacking engine and result caps.
- Chat card with Boost, Activate threat and Activate error. Exploding action dice.
- Agent action-die pool, and the GC pool with a GM panel.
- Skill checks table (100 rows) as data. Knowledge checks.
- Cooperative, opposed, team and directed checks, from a GM's Group Check window.
- Threat Level (default or set by the GM) and its bonus dice. Dramatic-scene GC dice. Doubled
  action dice.

## M3: Character compendiums (built; to be checked in a Foundry world)
- Compendiums: 30 classes (12 base, 18 expert) with every ability described, 28 Talents and 40
  Specialties with their benefits as grants, and 314 feats in 13 trees.
- Prerequisites for feats and expert classes, checked on the agent sheet.
- Legacy abilities stack across classes.
- The parse stage (`npm run parse`), which reads `.extract/` into `packs/src/`, keeps written text
  on re-runs. `npm run overlap` checks the descriptions are in our own words.

## M4: Gear (built; to be checked in a Foundry world)
- Pick allocation per mission on a Gear tab: class codes, the Charisma adjustment, Reserve picks
  and Items, team picks, upgrade trades, Common Items, and Possessions against Table 4.2.
- Weapons, armor, vehicles and gear compendiums from Tables 4.9–4.62, with parsers for qualities,
  ammo codes and the other table codes. Descriptions in our own words.
- Kits, upgrades, ammunition, and gadget housings with Mechanisms.
- Kits and the Gear tags on skill checks; armor and load on Defense, Reflex, Speed and ACP checks.
- Request and Gear checks. New mission, Caliber rises and end of mission on the GC's panel.

The simplifications left for later are listed under "Gear (M4)" in `docs/design/architecture.md`.

## M5: Combat
- Fluid Initiative combat tracker.
- Attack rolls, damage types, DR and resistance.
- Vitality and wounds, the standard-NPC Damage save, stress and subdual.
- Conditions as status effects. Cover.

## M6: NPCs
- NPC sheet built from grades × Threat Level (Tables 7.11 and 7.13), Tier offsets, qualities, and
  an XP value.

## M7: Dramatic Conflicts
- Tracker app for Lead, Strategies, Advantages and each conflict type's extra state.
- Strategy data from the cards.

## M8: Game Control tools and importer
- Mission XP ledger, campaign qualities as world settings, disposition tracking.
- Optional in-app PDF importer for flavor text and art (the Mythic Bastionland pattern).

## Before going public
See "Before any public release" in `docs/LEGAL.md`. The Spycraft name is Product Identity.
