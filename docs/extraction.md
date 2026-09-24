# Getting data out of the rulebook

The pipeline turns your own copy of the PDF into reviewed, OGC-only JSON in `packs/src/`. **Raw
text never leaves your machine.**

```
PDF (outside Foundry's Data folder)
  └─ npm run extract ─→ .extract/pages/NNN.txt   (gitignored; watermark stripped)
        └─ parse stage (per chapter, to come) ─→ reviewed JSON ─→ packs/src/<pack>/
              └─ npm run pack ─→ packs/<pack>   (gitignored build output)
```

## Where the PDF lives

Keep it **outside `Data/`**. Foundry serves everything under its Data folder to connected players.
On the development machine it's at:

```
Z:\Foundry\Books\Spycraft_2.0_Rulebook_Second_Printing.pdf
```

`scripts/extract.js` looks for the PDF in this order: `--pdf <path>`, then the `SPYCRAFT_PDF`
environment variable, then that default path.

## Running it

It needs poppler (`pdftotext` and `pdfinfo`) on the PATH.

```sh
npm run extract                              # all 502 pages, reading order
npm run extract -- --pages 172-211           # one chapter
npm run extract -- --pages 29-29 --layout    # a table, keeping its columns
```

## What the extractor does

- Writes one UTF-8 file per PDF page.
- **Strips the purchase watermark.** Every page has a line with the buyer's name and order number.
- Strips the `PAGE` / number footer. Other bare-number lines are kept, because outside layout mode
  table cells appear one to a line.
- `tests/legal/no-book-leaks.test.js` fails if a PDF, anything in `.extract/`, or a
  watermark-shaped line is ever committed.

## Page numbers

**PDF page = printed page + 2**, throughout the book. The docs and code cite PDF pages.

## pdftotext tips

- **Always use `-enc UTF-8`.** Without it, minus signs, en dashes and "×" come out as `?` or `�`.
- **Prose:** the default (non-layout) mode reads the two-column text in the right order. `-layout`
  interleaves the columns.
- **Tables:** `-layout` keeps each row on one line. Cut the table's region by character column
  where it shares a page with prose.
- **Known breakages:**
  - Table 1.2 (origin benefits, p21): in layout mode, talent names are **one row off** from their
    data.
  - Class tables: the Gear and Abilities columns wrap into doubled rows in layout mode. In raw mode
    each column comes out as a separate block.
  - Table 2.9 (p105–107): tags wrap across lines and drift away from their row.
  - Feat tree diagrams: names are in capitals and some are merged or missing. Use the prose headings.
- **Clean sources:** the Dramatic Conflict strategy cards (p478–493) have a clean text layer and a
  regular shape, which makes them the easiest structured data in the book.
- **No text layer:** the record sheets (p494–497).

## Writing a parse stage

1. Put the parser in `module/rules/` or `scripts/parse/` as **pure functions over page text**.
2. Test it with **short hand-written fixtures in our own words**. Never paste book text into a
   fixture.
3. Have it write JSON with `system.source` set on every entry.
4. Review the output against the PI checklist in `docs/LEGAL.md` before committing it to
   `packs/src/`.
