# Roadmap

Each milestone should leave the system playable at its level and fully tested. Design notes for
each one are in `docs/design/architecture.md`; the rules are in `docs/rules/`.

## M0: Foundation ✅
- Private repo, v14 skeleton, tooling copied from Mythic Bastionland (lint, vitest, esbuild bundle,
  pack scripts, CI).
- Legal files and the no-leak test.
- Rules reference, and the `npm run extract` pipeline stage.
- Core tables encoded and tested: attributes, Table 1.3, result caps, Request DC.

## M1: Agent sheet
- Class items with per-level tables. Derived BAB, saves, Defense, Initiative, vitality, wounds and
  Wealth.
- Talent and specialty grants applied as data.
- Skills: ranks, focuses, fortes, class/cross-class cost, max ranks, result caps.
- Character-creation helpers: point-buy validation, skill-point budget.
- Faction (Reputation) or Freelance (Net Worth), and Lifestyle / Possessions / Spending Cash.

## M2: Rolls and action dice
- Check roll with the modifier-stacking engine and result caps.
- Chat card with Boost, Activate threat and Activate error. Exploding action dice.
- Agent action-die pool, and the GC pool with a GM panel.
- Skill checks table (~100 checks) as data. Knowledge, cooperative, opposed and team checks.

## M3: Character compendiums
- Classes (12 base, 18 expert), 28 talents, 40 specialties, ~310 feats with structured
  prerequisites.
- A parsing stage from `.extract/` to reviewed JSON in `packs/src/`, following the PI checklist in
  `docs/LEGAL.md`.

## M4: Gear
- Pick allocation per mission (class codes, Charisma adjustment, Reserve picks, team picks).
- Weapons, armor, vehicles and gear compendiums from Tables 4.9–4.62, with quality and ammo-code
  parsers.
- Kits, upgrades, and gadget housings with mechanisms.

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
