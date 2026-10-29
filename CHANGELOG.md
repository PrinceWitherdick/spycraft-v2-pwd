# Changelog

Each release has a section here. To make one, rename "Unreleased" to the version, set `version` in
system.json to match, and push a tag such as `v0.1.0`. The release workflow refuses a tag with no section,
and drafts the release with that section as its notes.

## [Unreleased]

Nothing has been released yet. This is everything built so far, by roadmap milestone (docs/ROADMAP.md).

### Characters
- Agent sheets (Classic and Modern) with attributes, skills, saves, Defense, vitality and wounds, action dice
  and Career Levels; level up from the sheet, with the GC's approval (M1, M10, Record sheet pass, M55).
- Compendiums of classes, Talents, Specialties and feats, with their abilities and prerequisites as rules
  data (M3, M13, M40, M44).
- A character builder that follows Chapter 1's steps, 14 archetypes that fill it in, and a Premade Agents
  compendium with one Level 1 agent per archetype (M10, M35, M55).
- Feats and class abilities that apply themselves: stances, tricks, combat, style, chance, covert, gear,
  skill, tradecraft, chase and terrain feats, base and expert class abilities (M14–M20, M31, M44).
- Wealth, Lifestyle, Possessions and standing (M41).

### Checks and conflicts
- Skill checks, saves and contests as chat cards with action dice, threats and errors (M2).
- What skill checks do: Medicine and recovery, social checks, morale and crowds, bluffing and cheating,
  lingering results, skill tags, the body, vehicles and deception, and talking across lines (M26, M27, M36–M38,
  M48).
- Complex Tasks, building things, inventions and money (M12, M34, M39).
- Dramatic Conflicts: chases, seductions, interrogations, manhunts and the rest, with their strategies and
  leftovers (M7, M45, M50).
- Conditions, a second pass on them, Subplots in play and the Intel Phase (M46, M47).

### Combat
- Initiative, attacks, damage, cover, conditions and grapples; rules read from the map: reach, areas, light,
  sight and hearing (M5, M15, M21–M24, M53).
- Explosives, Disarm, drawn weapons, Size and reach, villain checks and drain (M29, M51).
- Players are told when their Initiative Count changes or will change at the round's end. Attack, save and
  check cards and damage reports say what they cost or earn the count, the attack dialog shows an action's
  cost before it's made, and each player gets their own end-of-round result.

### Gear
- Gear, weapons, armor, vehicles, gadget mechanisms, upgrades and ammunition compendiums, with their rules
  as data (M4, M28, M42).
- Gear in the field: readying weapons, night vision and thermal optics, armor under clothes, field medicine,
  grapple and flare guns (M49).
- Fit and the loadout: what goes on what, scaled melee weapons, items that come with an item, weight (M52).
- Vehicles outside chases, fuel on the game clock, drone links, gadgets such as Burrow and Incorporeal,
  electronics, security devices and the environment (M30, M33, M43, M53).

### For the GC
- NPCs, organizations and sample agencies (M6, M9, M43). Organization, NPC and vehicle sheets read as
  text until the edit switch in their title bar, like the agent sheet's, shows their fields; what
  changes in play, such as damage and who's aboard, stays live.
- Organization, NPC and vehicle sheets in Classic and Modern; Classic is the default, and Modern is
  picked in Configure Sheet.
  - The Classic organization sheet is the book's Organization Record Worksheet (p496), with each
    Rating in its box's banner. Organizations gain a concept line and a note on each Image facet.
  - The Classic NPC sheet is the NPC/Animal Record Sheet (p495): statistics, skills that roll,
    Wealth, qualities and gear with attack buttons on its Record, then the Combat, Stat block,
    Disposition and Notes tabs. NPCs gain a motivation and an appearance line.
  - The Classic vehicle sheet takes the record sheet's Vehicle box (p502), with the crew, damage and
    upgrades boxed under it.
- The vehicle sheet's MPH field shows the vehicle table's MPH rather than the speed it's going, so
  saving the sheet no longer overwrites it.
- The GC Toolkit: campaign qualities, the mission ledger, mission tools, disposition, GC action dice and
  dramatic scenes, and an optional importer that reads your own copy of the rulebook (M8, M25, M32).
- A Guides compendium: a Player's Guide, a GC's Guide and a Rules Quick Reference (M55).
- Test macros, which a world setting turns on, ship with every release. The Level 5 Agents macro also makes
  an example organization, subsidiary, NPCs and vehicles, tied to the agents it builds.

### Under the hood
- Conflicts, intel, the mission ledger and log, codes and inventions are kept in one hidden journal entry
  rather than world settings; an older world's settings move there when the GC loads it (M55).
- Releases load one bundled script, and the system's manifest carries its project, issue and changelog links
  (M54).
- A wiki, built from the Guides compendium and a few pages of its own, as a local HTML site and ready for
  GitHub's wiki (`npm run wiki`), with screenshots taken in a throwaway Foundry (`npm run wiki:shots`).
