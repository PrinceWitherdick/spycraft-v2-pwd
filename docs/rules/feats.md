# Feats

PDF pages 172–211. Chapter 3 has about 310 feats in 13 trees.

## Feat anatomy

Each feat has a name, flavor text, **Prerequisites**, **Benefit** and sometimes **Special**. Only the
name, prerequisites and a functional summary of the benefit belong in data. Leave the flavor text
out (see `docs/LEGAL.md`).

**Prerequisites** combine any of: attribute scores, BAB, base Defense bonus, skill ranks, Career
Level, weapon proficiencies, and other feats.

## Trees

| Tree | PDF pages | Approx. count | Notes |
|---|---|---|---|
| Basic Combat | 174–178 | 42 | |
| Melee Combat | 178–182 | 29 | Stances and tricks |
| Ranged Combat | 182–185 | 27 | |
| Unarmed Combat | 185–191 | 34 | Stances and tricks. The chain is Basics → Moves → Supremacy |
| Chance | 191–193 | 17 | |
| Chase | 193–195 | 24 | Hook into Dramatic Conflicts |
| Covert | 195–198 | 20 | |
| Gear | 198–200 | 19 | Hook into the gear pick system |
| Basic Skill | 200–201 | 15 | One per skill pair, e.g. Actor, Burglar, Techie |
| Advanced Skill | 201–203 | 18 | |
| Style | 203–207 | 37 | |
| Terrain | 208–209 | 16 | |
| Tradecraft | 210–211 | 16 | |

The counts come from counting "Benefit" entries, so they are approximate. The tree diagrams list
feat names in capitals, but some are merged or missing in the diagrams. **Use the prose headings as
the source of truth for names.**

## Rules that affect data and automation

- **Chains:** most combat trees run **Basics → Mastery → Supremacy**. Store each feat's tree and
  its place in the chain so the sheet can show progress.
- **Stances:** melee and unarmed feats grant stances, and only one stance can be active at a time.
  **Tricks** are special actions the feats unlock.
- **Temporary feats** can't meet prerequisites for permanent feats or classes.
- **Virtual feats** keep their restrictions and can't meet class requirements.
- **Duplicates:** if a class grants a feat the character already has, the character picks another
  feat from the same tree.
- **Prerequisite checking** wants a small expression format in data, such as
  `{ bab: 3, skills: { intimidate: 6 }, feats: ["Improvised Weapon Basics"] }`. A pure validator in
  `module/rules/` can then check it. Expert classes use the same shape.
