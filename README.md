# Spycraft 2.0 for Foundry VTT (Unofficial)

An unofficial game system for playing the **Spycraft 2.0** roleplaying game in Foundry Virtual
Tabletop. It isn't affiliated with, endorsed by, or approved by Alderac Entertainment Group or Crafty
Games.

**Requires Foundry VTT v13 or v14.**

## Status

Roadmap milestones M1–M53 and M55 are built, and almost all of them are smoke-tested in a live
Foundry world. Nothing has been released yet. [CHANGELOG.md](CHANGELOG.md) summarizes what's in the
system, and [docs/ROADMAP.md](docs/ROADMAP.md) gives the details. The system has:

- **Agents:** Classic and Modern sheets, a character builder that follows Chapter 1, 14 archetypes
  that fill it in, Premade Agents, and levelling up with the GC's approval. Feats, class abilities,
  Talents and Specialties apply themselves.
- **Checks and conflicts:** skill checks, saves and contests with action dice, what each skill check
  does, Complex Tasks, Dramatic Conflicts, conditions, Subplots and the Intel Phase.
- **Combat:** Initiative, attacks, damage, cover, grapples, areas and explosives. The rules read the
  map for reach, light, sight and hearing.
- **Gear:** gear, weapons, armor, vehicles, gadgets, upgrades and ammunition compendiums, with their
  rules as data. That includes fit, the loadout, gear in the field, fuel and drone links.
- **For the GC:** NPCs, organizations and vehicles, each with a Classic sheet after the book's record
  sheets and a Modern one, Game Control (campaign qualities, the mission ledger, mission
  tools, disposition, GC action dice), a Guides compendium, and an optional rulebook importer.

## Install

The repo is private, so install it by cloning straight into Foundry's systems folder:

```sh
git clone https://github.com/PrinceWitherdick/spycraft-v2-pwd.git "<Foundry data>/Data/systems/spycraft-v2-pwd"
cd "<Foundry data>/Data/systems/spycraft-v2-pwd"
npm install
npm run pack
```

`npm run pack` builds the compendiums from `packs/src`. Run it with Foundry closed. Then restart
Foundry and create a world using **Spycraft 2.0 - by PWD**.

Once releases exist, Foundry can also install the system from its manifest URL:
`https://github.com/PrinceWitherdick/spycraft-v2-pwd/releases/latest/download/system.json`. While
the repo is private, Foundry can't download from it, so this works only once the repo is public.

## You need the book

This system is a tool for people who own the *Spycraft 2.0 Rulebook*. It includes the game
mechanics, which the book designates as Open Game Content. It doesn't include the book's text, art
or setting. The weapons, ammunition, upgrades, armor and gadgets of four Crafty Games supplements,
the *Bag Full of Guns* PDFs (*This Is My Rifle*, *Red Heat*, *This Is My Gun* and *Dragon's Fury*),
are in the compendiums too, in folders named for each book, on the same terms.

Keep your PDF **outside** Foundry's `Data` folder, because Foundry serves everything in `Data` to
connected players.

If you like, the optional importer (the **Import Book** macro in a GC's hotbar slot 0, or
**Game Settings → Rulebook importer**) reads your PDF in the
browser and saves each compendium entry's text from the book under `Data/spycraft-v2-pwd-book/`.
Item sheets then show it under "From the book". The same window reads each *Bag Full of Guns*
supplement you own, from its own PDF. The PDFs are never uploaded. The saved text is
yours: it's served like anything else in `Data`, so keep it to your own table.

## Development

```sh
npm test          # unit tests, template checks, and the no-book-leaks guard
npm run lint
npm run smoke     # the in-Foundry suite in a throwaway sandbox (docs/testing.md)
npm run build     # the release bundle in dist/
npm run pack      # packs/src -> packs (with Foundry closed)
npm run release -- --version 0.1.0   # lay out a release in dist/release (after build and pack)
npm run extract   # your PDF -> .extract/pages (local only, gitignored)
```

- [CLAUDE.md](CLAUDE.md): conventions.
- [docs/](docs/): the rules reference, architecture and extraction pipeline.

## Wiki

The wiki is ready for when the repo goes public. `npm run wiki` builds it from the hand-written
pages in [wiki/](wiki/) and the Guides compendium's pages, so the wiki and the guides inside
Foundry say the same thing. Open `dist/wiki/site/index.html` to read it now. `dist/wiki/github/`
holds the same pages in the GitHub wiki's layout, and `npm run wiki -- --publish` pushes them there
once GitHub has made the wiki repo (see [scripts/wiki.js](scripts/wiki.js)).

`npm run wiki:shots` takes the screenshots in a throwaway Foundry, as the smoke suite does (hold the
smoke lock). [wiki/shots.json](wiki/shots.json) says which picture goes on which page and under
which heading, and [tests/foundry/wiki-shots.js](tests/foundry/wiki-shots.js) sets each one up.
Each is taken in Foundry's light and dark schemes, and the wiki shows whichever matches the reader's
browser. The pictures land in `wiki/images/`, which git ignores; a picture not taken yet is left out
of the wiki.

## Releasing

A checkout loads the unbundled `spycraft.js`. A release loads the bundle from `npm run build`,
ships the compiled packs and the test macros, and leaves out the smoke suite and the pack sources.

1. Rename CHANGELOG.md's "Unreleased" section to the version, and set `version` in system.json.
2. Commit, then push a tag such as `v0.1.0`.
3. `.github/workflows/release.yml` tests and builds it, then drafts a GitHub release with
   `system.zip` and `system.json`. Publish the draft on GitHub when it looks right.

To check that a release boots before tagging, run `npm run build`, then
`npm run smoke -- --bundle --batch boot`.

## Credits and licensing

- **Code:** MIT (see [LICENSE](LICENSE)).
- **Game mechanics:** Open Game Content under the Open Game License v1.0a (see
  [LICENSE-OGL.md](LICENSE-OGL.md)), derived from the *Spycraft 2.0 Rulebook*, Copyright 2005
  Alderac Entertainment Group, by Alexander Flagg, Scott Gearin and Patrick Kapera, and from the
  *Bag Full of Guns* supplements, Copyright 2006 and 2008 Crafty Games, by Alex Flagg, Marcin
  Aleksander Skupnik and Hannu Vilppula.
- **Product Identity:** Spycraft and all related marks are trademarks of Alderac Entertainment
  Group, Inc., used here only to identify the rulebook. See [docs/LEGAL.md](docs/LEGAL.md).
