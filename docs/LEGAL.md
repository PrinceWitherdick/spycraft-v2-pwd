# What we can and can't put in this repo

The short version: **game mechanics yes; the book, its prose, its art and its setting no.**

This is a plain-English working guide, not legal advice. If the project ever goes public, read
the "Before any public release" section first.

## Why mechanics are fine

The *Spycraft 2.0 Rulebook* (AEG, 2005) was published under the Open Game License v1.0a. Its OGL
page (PDF p471) says:

- "Subject to the Product Identity designation above, all portions of the Spycraft 2.0 Rulebook are
  designated as Open Gaming Content."
- AEG's "clear and expressed intent" is "to add all classes, skills, feats, gear, and NPC statistics
  contained in this volume to the canon of Open Game Content".

So class tables, skills and their checks, feats, gear statistics, NPC grades and the rules math are
all Open Game Content (OGC). We may reproduce and adapt them, provided we meet the license terms
below. That is a much better position than Mythic Bastionland, where nothing from the book could be
committed.

## The Bag Full of Guns supplements

Four Crafty Games PDFs for Spycraft 2.0 are in the compendiums too (`module/rules/books.js`): *Bag
Full of Guns: This Is My Rifle* (2006), *Red Heat* (2006), *This Is My Gun* (2008) and *Dragon's
Fury* (2008). Each carries the same OGL v1.0a page as the rulebook, designates "all portions" of
itself Open Game Content subject to its Product Identity, and names as PI the Spycraft marks, trade
dress and product line names, "Bag Full of Guns" among them. So their weapon, ammunition, upgrade,
armor and gadget statistics may be committed, as the rulebook's are; their text may not, and the
importer reads it from the GC's own copy of each book. The product line's name appears in the repo
only where the rulebook's does: in each entry's `source` ("Bag Full of Guns: Red Heat p6"), to
identify the book under OGL §8, and in the importer's and reader's windows. Their §15 notices, and
the copyright line each asks users of its OGC to carry, are in `LICENSE-OGL.md`.

Their PDFs carry no purchase watermark, so the leak checks for the rulebook's watermark find
nothing in their text; the rule that no page's text is committed stands. `.extract/books/<key>/`
is where each is extracted (gitignored with the rest of `.extract/`).

## What is off limits (Product Identity)

The same page reserves these as Product Identity (PI). They must never be committed:

- **Branding:** Spycraft logos, marks, trade dress, and product line names (the Espionage Handbook,
  Control Screen, Agency Guide, Season Books, Decade Books, Living Spycraft, and so on).
- **Setting:** anything from a Spycraft setting, including capitalized names, organization and
  Faction names, project and code names, characters, named gadgets, and historic events.
- **Story:** stories, plots, thematic elements, in-world documents, and quotes and dialogue.
- **Visuals:** all artwork, symbols, designs, illustrations, maps, likenesses and poses. The page
  layout and the strategy-card designs count too.

Two more things are off limits for practical reasons, not license ones:

- **The PDF itself.** It's a purchased copy.
- **Raw extracted text.** Every page carries a purchase watermark with the buyer's name and order
  number. `scripts/extract.js` strips it, and `.extract/` is gitignored here. Raw pages stay local. The
  cleaned pages also live in a separate **private** repo, so cloud sessions can read them
  (`docs/extraction.md`). `npm run book:push` checks them for the watermark, the buyer's name and the
  order number before every push. That repo must never be made public or shared outside the group.

## The hybrid approach

| Content | Where it goes |
|---|---|
| Mechanics: numbers, tables, prerequisites, formulas, check data | Committed as data (`packs/src/`, `module/rules/`) |
| Short functional rules text describing what a feat or ability *does* | Committed, rewritten in our own words where practical |
| Flavor text, sidebars, examples, setting prose | Never committed. The optional in-app importer (M8) reads each compendium entry's own text from the user's PDF, in their browser, and saves it in their Data folder outside `systems/` (`module/importer/`) |
| Art | Never committed, and never in `wiki/`, `docs/` or `assets/`. The GC's import saves, from their own PDF and beside the text outside `systems/`: each class's portrait, the record sheet's logo, the seven Dramatic Conflict pictures, nine combat diagrams and ten weapon pictures (`module/rules/book-art.js`). The repository holds only page numbers, boxes in points and our own key names. A drawn picture (the logo, the diagrams) never reaches below 765pt from the page's top, so it can't hold the purchase watermark printed at the page's foot (`drawBox`, tested in `tests/rules/book-art.test.js`) |
| The PDF itself | Never committed or shipped. The importer keeps a copy of the GC's own PDF in the same Data folder (as does the Rulebook PDF setup), and Game Control's book button opens it in Foundry's bundled PDF viewer (`module/rulebook/`). Only its path is stored in the world |

Strictly, the OGC designation covers the book's rules text as well. We still prefer our own wording.
It keeps the repo well clear of PI mixed into the prose, and it reads better on a sheet anyway.

## Checklist for every data entry or PR

- [ ] No Faction, organization, agency, project or code names from the setting.
- [ ] No named characters, NPCs from sample missions, or named gadgets. Generic gear such as
      "Laser microphone" is fine; a gadget with a code name is not.
- [ ] No flavor text, quotes, sidebars or example prose copied from the book.
- [ ] No art, icons or page images from the book.
- [ ] The entry's `source` field names the book and page, e.g. `Spycraft 2.0 Rulebook p174`.
- [ ] Nothing contains the purchase watermark. `npm test` checks this.
- [ ] `npm run overlap` flags no sentences shared with the book, only lists of names and stock
      phrases (`docs/extraction.md`).

## Fonts

The briefing viewer's fonts are bundled in `assets/fonts/` under the SIL Open Font License 1.1, each with its license
beside it: VT323 (`VT323-OFL.txt`) and Courier Prime (`CourierPrime-OFL.txt`). The OFL lets us bundle and ship them
with the system, but not sell them on their own. We converted them to WOFF, which the OFL allows, and kept their names.

## The mission globe's map and pictures

- **The map** in `assets/globe/` is Natural Earth's, which is in the public domain: its authors ask no credit, and we
  give one (`assets/globe/CREDITS.md`, and a line in the globe's window). `npm run globe` rebuilds it. It holds real
  countries and cities only, so none of the setting's places: Product Identity doesn't come into it.
- **Pictures aren't bundled.** A location stores the address of each picture, never the picture. The lookup offers
  only what Wikipedia's API marks as freely licensed, and keeps each one's maker, licence and page, which the globe
  shows beside the picture when it's enlarged. A picture the GC adds by address is the GC's to answer for.
- **Don't commit a location's pictures, or a world's data.** Test fixtures name core Foundry icons.

## The tutorial

*The Night Desk* (M214) is our own: its story, its words and its floor plan (`assets/tutorial/night-desk.svg`, drawn for
this system). Its people and places are named by what they are, so none of the setting's Product Identity comes into it.

## License obligations we meet

- **Full license text:** `LICENSE-OGL.md` includes the complete OGL v1.0a.
- **§15 copyright notice:** `LICENSE-OGL.md` repeats every entry from the book's §15. It adds
  "Spycraft Copyright 2005, Alderac Entertainment Group.", which the book asks for separately, and
  our own line.
- **§8 identification:** `LICENSE-OGL.md` says which parts of the repo are OGC. Each compendium
  entry carries a `source`.
- **Attribution:** AEG asks users of the OGC to credit the *Spycraft 2.0 Rulebook* as the source.
  The README and every `source` field do this.

## Before any public release

OGL §7 forbids using Product Identity "as an indication as to compatibility". **"Spycraft" is PI.**
Calling a public system "Spycraft 2.0" advertises compatibility with a trademark. While the repo is
private and used by one group, this doesn't matter in practice. Before publishing:

1. Rename the public-facing title and id to something that isn't a trademark. Many OGL products use
   a phrase like "a d20 espionage system".
2. Or get written permission from the current rights holder, Crafty Games, which licenses
   Spycraft from AEG. The book's credits page lists crafty-games.com.

Don't make the repo public without doing one of these.
