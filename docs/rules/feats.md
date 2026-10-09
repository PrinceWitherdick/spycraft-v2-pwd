# Feats

PDF pages 172–211. Chapter 3 has 314 feats in 13 trees. They're all in the `feats` compendium.

## Feat anatomy

Each feat has a name, flavor text, **Prerequisites**, **Benefit** and sometimes **Special**. Only the
name, prerequisites and a functional summary of the benefit belong in data. Leave the flavor text
out (see `docs/LEGAL.md`).

**Prerequisites** combine any of: attribute scores, BAB, base Defense bonus, skill ranks, Career
Level, weapon proficiencies, and other feats.

## Trees

| Tree | PDF pages | Feats | Notes |
|---|---|---|---|
| Basic Combat | 174–178 | 43 | |
| Melee Combat | 178–182 | 28 | Stances and tricks |
| Ranged Combat | 182–185 | 27 | |
| Unarmed Combat | 185–191 | 34 | Stances and tricks. The chain is Basics → Moves → Supremacy |
| Chance | 191–193 | 17 | |
| Chase | 193–195 | 24 | Hook into Dramatic Conflicts |
| Covert | 195–198 | 26 | |
| Gear | 198–200 | 15 | Hook into the gear pick system |
| Basic Skill | 200–201 | 15 | One per skill pair, e.g. Actor, Burglar, Techie |
| Advanced Skill | 201–203 | 16 | |
| Style | 203–207 | 37 | |
| Terrain | 208–209 | 16 | |
| Tradecraft | 210–211 | 16 | |

These counts are what the parser found (`npm run parse`), cross-checked against the tree diagrams.
The diagrams list feat names in capitals, but some are merged, missing or misspelled. **The prose
headings are the source of truth for names.**

## Rules that sit outside any one feat

No single feat's description carries these, so the sheet or later milestones have to handle them:
- **Stances and tricks** (p178, p185):
  - A character is in one stance at a time, and entering one takes a half action.
  - Some events drop a character back to their normal stance.
  - Only one trick from these feats can be in use at once, and only one Melee or Unarmed trick can
    apply to each action.
  - This is M5 work.
- **Numerical advantage** (p174): feats that need a "2-to-1 advantage" work only while the
  character's side physically outnumbers the opponents by that ratio.
- **Terrain** (p208): darkness isn't a terrain type and never triggers a Terrain feat.

## Where the book disagrees with itself

For each of these, the feat's own entry is followed over the tree's summary sidebar.
- Local Hero: the sidebar says Networking 4+, the entry 3+.
- "Not the Face!" and Too Ugly To Die: the sidebar leaves out the Charmer and Hard Core
  prerequisites.
- Card Shark: the sidebar gives no prerequisite, the entry Streetwise 3+.
- Vital Points Supremacy: the entry writes "Vital Point Basics/Moves", but the feats are named
  "Vital Points". The parser maps the spelling (`FEAT_ALIASES`).

## Rules that affect data and automation

- **Chains:** most combat trees run **Basics → Mastery → Supremacy**. Store each feat's tree and
  its place in the chain so the sheet can show progress.
- **Stances:** melee and unarmed feats grant stances, and only one stance can be active at a time.
  **Tricks** are special actions the feats unlock.
- **Temporary feats** can't meet prerequisites for permanent feats or classes.
- **Virtual feats** keep their restrictions and can't meet class requirements.
- **Duplicates:** if a class grants a feat the character already has, the character picks another
  feat from the same tree.
- **Prerequisites** are stored as text in the book's shorthand, e.g. `"BAB +3, Intimidate 6,
  Improvised Weapon Basics"`. `module/rules/prerequisites.js` parses and checks them. Expert
  classes use the same format. See "Character options (M3)" in `docs/design/architecture.md`.
  - "At least N **other** X feats" is written `N X feats`. The check never counts the feat being
    checked.
  - A feat granted by name has its prerequisites waived (p173). The owned feat's "Prerequisites
    waived" box records this.

## Automation readings

What the system reads into a feat when it writes it as data (module/rules/feat-rules.js):
- "Skill checks and Knowledge checks with Bluff" (the Basic Skill feats, p200–201): the insight bonus and threat
  range go on every Bluff check; on a Knowledge check, the bonus applies when Bluff gives the synergy and is
  otherwise asked about, since a topic can belong to a skill the character has no synergy from.
- Toughness adds the base Fortitude bonus, which counts Great Fortitude's +3 (both raise the "base" bonus).
- Armor Basics brings armor's penalties toward 0, never past it. Its Defense, check and Speed penalties are the
  armor's together with the load's, since the sheet keeps only the worse of each (p220).
