# M210: The Bag Full of Guns supplements

Written 2026-12-06, as the record of what was built, for a session that has not seen the conversation. Read
`CLAUDE.md` first, then `docs/extraction.md` ("The Bag Full of Guns supplements") and `docs/LEGAL.md` ("The Bag Full of
Guns supplements"). The roadmap entry is `docs/ROADMAP.md` M210.

## What Alex asked for

Four Spycraft 2.0 supplements in `Q:\TTRPGs\TTRPG Books\Spycraft\Full\` (Crafty Games' *Bag Full of Guns* PDFs: *This
Is My Rifle*, *Red Heat*, *This Is My Gun*, *Dragon's Fury*) to be supported "for importing into our system". They
turned out to be Spycraft 2.0 books, so the work went into this system, not spycraft-pwd; Alex chose that, and
chose both compendium entries and the importer (2026-12-06).

## Design

- **One registry for every book:** `module/rules/books.js`. A `source` names its book and PDF page; `sourceBook`
  reads it back, the rulebook when none is named, so nothing already written changes. Books never share a file:
  each supplement's extracted text, pdf.js items, imported text and PDF copy sit under their own key.
- **Parse, don't hand-write stats.** The gear parse reads the books' tables as it reads the rulebook's
  (`scripts/parse/gear.js` BOOK_TABLES, EXPANSION_TABLES), so a re-parse rewrites them and `packs/text/bfog-*.json`
  holds the words. A book that isn't extracted on the machine keeps its entries (`scripts/parse.js keptDocuments`).
- **Folders by book.** Supplement gear sits under its book's name, then the category group and the Caliber, so a
  GC who owns only the rulebook can tell them apart. Entries keep the rulebook's models and item types.
- **Importer per book.** `importBookText(key)` reads one PDF into one file; `mergeBookTexts` joins them for the
  sheets, the rulebook's qualities winning. Only the rulebook is read for art, Strategy cards and the windows' texts.
- **Reader per book.** The world keeps a copy of each PDF (`bookPdfs`); the setup window has a row per book; the
  reader turns to any (`openRulebook({ book })`), and links cross-references only in the rulebook.

## Where things are

| Piece | Files |
|---|---|
| Registry, aliases | `module/rules/books.js`, `module/rules/book-aliases.js` |
| Extraction and node audit | `scripts/extract.js` (BOOK_PDFS, `--book`), `scripts/files.js`, `scripts/book-items.js`, `scripts/book-audit.js`, `scripts/overlap.js`, `scripts/book.js` |
| Parse | `scripts/parse/tables.js` (titled and untitled segments, running head, merged header labels, split cells, two-piece model names, indented rows), `scripts/parse/gear.js` (BOOK_TABLES, EXPANSION_TABLES, WEAPON_KINDS, groupCategory, SUPPLEMENT_FIXES, CATEGORY_FIXES, LINE_FIXES, CELL_FIXES), `scripts/parse/gear-text.js`, `scripts/parse.js` |
| Rules | `module/rules/weapons.js` (nine qualities), `gear-codes.js` (2RB), `gear-quality-text.js`, `gear-fit.js` (Available For phrasings), `gear-rules.js` (factory upgrade phrases), `gadgets.js` (three complete gadgets) |
| Importer and reader | `module/importer/book-text.js`, `BookImportApp.js`, `templates/apps/book-import.hbs`, `templates/dialogs/book-import.hbs`, `module/rulebook/store.js`, `BookReader.js`, `RulebookSetup.js`, `templates/apps/rulebook-setup.hbs`, `module/settings.js` (`bookTexts`, `bookPdfs`), `styles/gc-toolkit.css` |
| Sheets | `module/sheets/SpycraftItemSheet.js`, `templates/item/parts/book-text.hbs` ("From Red Heat (p6)") |
| Words | `languages/en.json` (`spycraft.weaponQualities.*`, `spycraft.importer.*`, `spycraft.rulebook.*`) |
| Legal | `LICENSE-OGL.md` §15, `docs/LEGAL.md`, `README.md` |
| Tests | `tests/rules/books.test.js`, `tests/parse/gear.test.js`, `tests/packs.test.js`, `tests/foundry/layout.smoke.js` |

## Reading a book's tables

Table mode (`npm run extract -- --book <key> --table`) is ragged in these small books. What `tables.js` now mends,
each covered in `tests/parse/gear.test.js`:

- A cell broken on a wide gap ("30  ft.", "4.6  lbs."): SUPPLEMENT_FIXES join a number and its unit first; a line
  with more pieces than columns then joins two pieces inside one column's span, unless the second starts where
  another column does; a shorter line joins only a bracketed second piece ("UPG   (vertical foregrip)"). A line
  with exactly one piece per column is left in order.
- A model name in two pieces ("Tsniitochmash SPP-1M  Underwater Pistol"): a fragment of words without digits in the
  table's left half, with a row under it, is the model.
- Configurations indented under a model ("Standard", "Carbine", *This Is My Rifle*): a row indented past the
  segment's leftmost row is the model's, named "Model, configuration". A Caliber or group heading ends a model.
- Header labels a single space apart ("Wgt Upg Comp Year"): split when every word is a known label.
- The side running head on a line, and a bare page number at the foot: dropped.

What the books misprint is in LINE_FIXES and CELL_FIXES under their table ids (TMR.*, RH.1, TMG.1–5, DF.1–2).

## Open points

- PUN is defined differently in *Dragon's Fury* and *This Is My Gun*; the hint follows the later book.
- Six *Dragon's Fury* rounds (the 35mm HE rounds and the 50mm mortar rounds) have no description in the book, so
  the importer finds no text for them, as for the rulebook's table-only rows.
- The Chylevsky device (Dragon's Fury) has no upgrade row; it is skipped as a factory upgrade and described on the
  Type 77 pistols.
- Smoke batches `layout` and `apps` cover the windows; run `npm run smoke:all` before a release.
