# Spycraft 2.0 for Foundry VTT (Unofficial)

An unofficial, in-progress game system for playing the **Spycraft 2.0** roleplaying game in
Foundry Virtual Tabletop. It isn't affiliated with, endorsed by, or approved by Alderac
Entertainment Group or Crafty Games.

**Requires Foundry VTT v14.**

## Status

**Early foundation (M0).** The system loads, and agents, NPCs, vehicles and items open on
placeholder sheets. The core math tables are encoded and tested. See [docs/ROADMAP.md](docs/ROADMAP.md)
for what comes next.

## Install

The repo is private, so install it by cloning straight into Foundry's systems folder:

```sh
git clone https://github.com/PrinceWitherdick/spycraft-v2-pwd.git "<Foundry data>/Data/systems/spycraft-v2-pwd"
cd "<Foundry data>/Data/systems/spycraft-v2-pwd"
npm install
```

Then restart Foundry and create a world using **Spycraft 2.0 - by PWD**.

## You need the book

This system is a tool for people who own the *Spycraft 2.0 Rulebook*. It includes the game
mechanics, which the book designates as Open Game Content. It doesn't include the book's text, art
or setting.

Keep your PDF **outside** Foundry's `Data` folder, because Foundry serves everything in `Data` to
connected players.

## Development

```sh
npm test          # unit tests, template checks, and the no-book-leaks guard
npm run lint
npm run build     # release bundle in dist/
npm run extract   # your PDF -> .extract/pages (local only, gitignored)
```

- [CLAUDE.md](CLAUDE.md): conventions.
- [docs/](docs/): the rules reference, architecture and extraction pipeline.

## Credits and licensing

- **Code:** MIT (see [LICENSE](LICENSE)).
- **Game mechanics:** Open Game Content under the Open Game License v1.0a (see
  [LICENSE-OGL.md](LICENSE-OGL.md)), derived from the *Spycraft 2.0 Rulebook*, Copyright 2005
  Alderac Entertainment Group, by Alexander Flagg, Scott Gearin and Patrick Kapera.
- **Product Identity:** Spycraft and all related marks are trademarks of Alderac Entertainment
  Group, Inc., used here only to identify the rulebook. See [docs/LEGAL.md](docs/LEGAL.md).
