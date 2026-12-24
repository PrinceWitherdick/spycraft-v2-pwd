# Getting data out of the rulebook

The pipeline turns your own copy of the PDF into reviewed, OGC-only JSON in `packs/src/`. **Raw
text never leaves your machine.**

```
PDF (outside Foundry's Data folder)
  └─ npm run extract ─→ .extract/pages|layout|table/NNN.txt   (gitignored; watermark stripped)
        └─ npm run parse ─→ packs/src/<pack>/*.json            (parsed fields; written text kept)
        │                 └→ .extract/drafts/*.json             (book text for authors; local only)
        └─ npm run overlap ─→ report: descriptions that share long runs of words with the book
              └─ npm run pack ─→ packs/<pack>                   (gitignored build output)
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

It needs `pdftotext` and `pdfinfo` on the PATH. The development machine has the **xpdf** build
(4.x). `--table` uses xpdf's table mode, which poppler's `pdftotext` doesn't have.

```sh
npm run extract                              # all 502 pages, reading order → .extract/pages/
npm run extract -- --pages 172-211           # one chapter
npm run extract -- --pages 29-29 --layout    # keep columns → .extract/layout/
npm run extract -- --pages 32-87 --table     # one table row per line → .extract/table/
```

## What the extractor does

- Writes one UTF-8 file per PDF page.
- **Strips the purchase watermark.** Every page has a line with the buyer's name and order number.
- Strips the `PAGE` / number footer. Other bare-number lines are kept, because outside layout mode
  table cells appear one to a line.
- `tests/legal/no-book-leaks.test.js` fails if a PDF, anything in `.extract/`, or a
  watermark-shaped line is ever committed.

## The text in cloud sessions

Cloud sessions have no PDF. They get the extracted text from a **private** repo of its own,
`<owner>/<system id>-book`. `.extract/` is a checkout of it, and this repo's `.gitignore` still keeps
`.extract/` out of here.

- **Updating it:** after `npm run extract` on the machine with the PDF, run `npm run book:push`. It
  reads the watermark from the PDF, then refuses to push if any file holds the `(Order #…)` shape, the
  buyer's name or the order number, or is anything but `.txt`, `.json` or `.md`.
- **Getting it:** `.claude/settings.json` has a SessionStart hook that runs
  `node scripts/book.js pull --cloud`. It does nothing unless `CLAUDE_CODE_REMOTE` is `true`, so local
  sessions skip it. In a cloud session it clones the text into `.extract/`, or pulls if a resumed
  session already has it. A failure prints one line and doesn't stop the session. `npm run book:pull`
  does the same by hand anywhere.
- **Access:** the book repo is `PrinceWitherdick/spycraft-v2-pwd-book`. A cloud session's GitHub scope may
  hold only this repo, and then the hook's clone fails. Attach the book repo with the session's `add_repo` tool
  (owner `PrinceWitherdick`, repo `spycraft-v2-pwd-book`) and run `npm run book:pull`, which clones into
  `.extract/` where the scripts look for it (not the separate folder `add_repo` suggests). The pull tries a plain
  clone first, which the cloud's GitHub proxy allows if the Claude GitHub App is installed on the book repo. Failing that, it sends `SPYCRAFT_BOOK_TOKEN` from the cloud
  environment's variables: a fine-grained GitHub token with read-only Contents on the book repo alone.
  The token goes in a one-off header, never in `.git/config`, and error messages leave it out. The
  environment's setup script can't do this, because the environment's variables aren't set yet when it
  runs.
- **Cost:** a page is about 1–1.5k tokens, and nothing is read until a session opens a page. Find the
  page in `docs/rules/` first instead of grepping the whole folder.

## Page numbers

**PDF page = printed page + 2**, throughout the book. The docs and code cite PDF pages.

## The Bag Full of Guns supplements (M210)

Four Crafty Games PDFs join the gear packs (`module/rules/books.js`, which names each book, its page
count, the text that identifies it, and where its text and PDF copy go): *This Is My Rifle*
(`bfog-rifle`, 7 pages), *Red Heat* (`bfog-red-heat`, 8), *This Is My Gun* (`bfog-gun`, 12) and
*Dragon's Fury* (`bfog-dragons-fury`, 11), the "Full" files in
`Q:\TTRPGs\TTRPG Books\Spycraft\Full\` (`scripts/extract.js` BOOK_PDFS). Their PDF page is the
printed page + 1 (Dragon's Fury + 0), and entries cite them as "Bag Full of Guns: Red Heat p6".

```sh
npm run extract -- --book bfog-red-heat            # reading order → .extract/books/bfog-red-heat/pages/
npm run extract -- --book bfog-red-heat --table    # → .extract/books/bfog-red-heat/table/, which the parse reads
npm run parse -- --only gear                       # every book extracted here; one that isn't keeps its entries
node scripts/book-items.js --book bfog-red-heat    # pdf.js's text items → .extract/books/bfog-red-heat/items/
node scripts/book-audit.js --book bfog-red-heat    # the importer's read of them: what it finds and misses
```

How the parse reads them (`scripts/parse/gear.js` BOOK_TABLES, EXPANSION_TABLES): each book's
weapons are one table under category group headings ("Backup Pistols", "Assault Rifles"), from
which each row takes its category, folder, noun and icon; its ammunition, upgrades, armor and
gadgets are tables of their own in the rulebook's columns. The tables are titled "Table 1: Weapons"
(ids "RH.1", "TMG.2", "DF.1"), or, in *This Is My Rifle*, not at all, so there a segment starts at
each header line ("TMR.weapons", "TMR.upgrades", "TMR.ammunition"). Table mode breaks a cell on a
wide gap ("30  ft."), prints the side running head on a line, splits a two-word model name
("Tsniitochmash SPP-1M  Underwater Pistol") and indents a model's configurations ("Standard",
"Carbine"); `tables.js` mends each, and LINE_FIXES, CELL_FIXES and CATEGORY_FIXES hold what it can't.
Entries go in a folder named for the book, then the group and the Caliber. Descriptions are written
in `packs/text/bfog-<key>.json`, keyed by the model as the table prints it. The nine new weapon
qualities (CMF, LUG, MIN, MOD, NSP, PUN, SPL, SUB, 2RB) are in `module/rules/weapons.js` and
`languages/en.json`.

The importer reads each book the same way as the rulebook, from the GC's own PDF, into a file of its
own (`book-text-<key>.json`), looking only for the entries that cite it, by their names and the
headings `module/rules/book-aliases.js` says a book writes them up under; the Rulebook Importer window
has a row per book. The books' PDFs carry no watermark, and `npm run book:push` sends their extracted
pages to the private book repo with the rulebook's.

## pdftotext tips

- **Always use `-enc UTF-8`.** Without it, minus signs, en dashes and "×" come out as `?` or `�`.
- **Prose:** the default (reading-order) mode reads the two-column text in the right order.
  `-layout` interleaves the columns.
- **Tables:**
  - `-table` keeps each row on one line with its cells in order. This is best for class tables.
  - `-layout` also keeps rows, but the Gear and Abilities columns fold into doubled rows.
- **Known breakages:**
  - Table 1.2 (origin benefits, p21): in layout mode, talent names are **one row off** from their
    data.
  - Table 2.9 (p105–107): tags wrap across lines and drift away from their row.
  - Feat tree diagrams: names are in capitals and some are merged or missing. Use the prose
    headings. The diagrams spell "Wolfpack" and "Wind Runner", but the headings say "Wolf Pack" and
    "Wind Rider".
  - Sidebars, running heads and tree intros land in the middle of feat text. The parser takes a
    feat's prerequisites from their first sentence only. Its drafts still carry that noise, so
    authors check each draft against the page.
- **Clean sources:** the Dramatic Conflict strategy cards (p478–493) have a clean text layer and a
  regular shape, which makes them the easiest structured data in the book.
- **No text layer:** the record sheets (p494–497).

## The character parse stage (M3)

`npm run parse` needs these extracts:

```sh
npm run extract -- --pages 20-92
npm run extract -- --pages 172-211
npm run extract -- --pages 32-87 --table
```

What each parser in `scripts/parse/` does:

| Parser | Reads | Finds |
|---|---|---|
| `feats.js` | p174–211 | Each feat's name, tree, page and prerequisites. Trees are anchored on their first feat (`FEAT_TREES`), since the section headings are split and repeated as running heads. Sentences may wrap over lines. Where two columns' feats start level, the page gives both names and then their text; the parser pairs them, and `SPLIT_NAMES`, `FEAT_FIXES` and `PRINTED_LAST` hold what it can't read. Feats are ordered by tree and name, as the book prints them. |
| `prerequisites.js` | the feats' and expert classes' prerequisites | Rewrites the book's phrasing ("Base attack bonus +6 or higher") in the shorthand `module/rules/prerequisites.js` reads ("BAB +6"). |
| `classes.js` | tables from table mode, the rest from reading order | Each class's table, vitality die, proficiencies, skill points, class skills, core ability, REQUIREMENTS and ability names. The Class Skills block is found by the sentence naming the class, since a heading can come out under it. `CLASS_PAGES`, `CLASS_OVERRIDES`, `TABLE_CELL_FIXES` and `ABILITY_NAMES` hold the corrections the parser can't make. |
| `origins.js` | p20–28 | Each Talent's and Specialty's page and bullets, in the order of its `TALENTS` and `SPECIALTIES` lists. |

`scripts/parse.js` then does three things:
- **Merges into `packs/src`** (`documents.js`):
  - Parsed fields are rewritten on every run.
  - Written fields are kept: `description`, class ability descriptions (matched by ability key),
    origin `grants`, and the rule data written by hand (a feat's or ability's rules, options and picks; a
    Specialty's options).
  - Files for entries the parser no longer finds are removed.
  - `--check` reports changes without writing.
  - `--only classes`, `talents`, `specialties` or `feats` syncs one of these packs alone (as `--only gear`,
    `npcs` and `strategies` do theirs).
- **Writes drafts** to `.extract/drafts/`, carrying the book text for each entry. They stay local.
- **Reports entries still missing a description.**

**Don't hand-edit parsed fields in `packs/src`.** The next parse overwrites them. Fix the parser, or
add an override next to it. `tests/parse/pack-agreement.test.js` runs `--check` wherever `.extract/` is
present and fails when any pack differs from what the parse writes.

## The gear parse stage (M4)

It also needs the gear chapter, in reading order and in table mode:

```sh
npm run extract -- --pages 213-323
npm run extract -- --pages 213-323 --table
```

| Parser | Reads | Finds |
|---|---|---|
| `tables.js` | any table-mode page | A generic table reader. It splits each table into sections ("Caliber I", "Reputation/Net Worth Only" or named groups), rows and footnotes. It learns column positions from the rows that split cleanly and places short rows by position. It joins names and cells that wrap onto another line, and attaches "+" sub-rows to the row above. |
| `gear.js` | Tables 4.9–4.62 (p228–277), kits (p215–217) | One entry per row for the gear, gadgets, armor, weapons, vehicles and upgrades packs. Cells are stored as printed, without footnote marks. `LINE_FIXES`, `NAME_FIXES` and `CELL_FIXES` hold the misprints and merged cells the reader can't handle alone. |
| `gear-text.js` | `packs/text/*.json` | Each entry's description, matched to the book's description heading by name. `DESCRIPTION_OVERRIDES` covers headings that name an item differently. Rules sections (`"§ …"`) are appended where they apply. An entry with no text gets a generated sentence, and the parse lists it. |

Gear descriptions aren't kept between runs like the M3 ones. They're rebuilt from `packs/text` on
every parse, so edit the text there. `packs/text/<section>.json` maps the book's description
headings to text in our own words; many rows share one heading (every Caliber of "Bugs", say).
The weapon and vehicle qualities' rules are tooltips, so they live in `languages/en.json`
(`spycraft.weaponQualities`, `spycraft.vehicleQualities`). `npm run overlap` checks both. The parse reports skipped rows, unplaced lines, qualities that
don't parse, entries without text and footnotes that no field records.

What `gear.js` reads beyond the columns (M120):
- **Reputation/Net Worth Only sections** set `reputationOnly`, with the cost in `reputation`: the Street Value
  column's on Tables 4.9–4.15, and the Reputation before the slash of a vehicle's Upg cell on Tables 4.22–4.27.
- **Table 4.13's \*\*** sets an armor's `traumaPlates`.
- **Table 4.19's option rows** (the tractor-trailer's sleeper cab and trailers) are kept on the tractor as
  `optionRows`, not as entries of their own; the trailers listed under its notes are Caliber 0.
- **The sample Common Items** (p214) aren't in a table. `COMMON_ITEMS` lists them, their text is in
  `packs/text/common-items.json`, and their rules are written by hand in `packs/src/gear` like any entry's.

The table-mode pages must come from the xpdf build. On 2026-11-19 `pdftotext` on the development machine's PATH was
poppler's, which has no `-table`, and a copy of p232 extracted some other way split "Unmarked weapon (melee,
handgun, hurled)" into two cells, so the parse renamed the entry. If a re-parse renames or drops entries you didn't
touch, look at the page's extraction before the parser.

## The NPC parse stage (M6)

```sh
npm run extract -- --pages 455-457
```

`scripts/parse/npcs.js` splits the sample pages into stat blocks and reads each with
`module/rules/stat-block.js`, the reader the NPC sheet's import uses. Feats, Specialties and
Talents are copied from the item packs by name, and class abilities cost the level the class
tables give them, so this stage runs after the others. The parse lists names it can't find in the
packs and anything the reader didn't understand. NPC qualities' hints are in `languages/en.json`
(`spycraft.npc.qualityHints`), which `npm run overlap` checks too.

## The Strategy cards (M7)

`npm run parse -- --only strategies` writes the `strategies` pack from
`module/rules/conflict-strategies.js` and `languages/en.json`. It needs no extracted pages. A full
`npm run parse` writes it first, too. Its descriptions are generated, so they're rewritten every
run. The cards' own text is left to Import Book (`module/rules/strategy-cards.js`).

## Writing the text

Descriptions, class ability descriptions and origin grants are written by hand from the drafts and
pages. Follow the PI checklist in `docs/LEGAL.md`, then run the check:

```sh
npm run overlap              # texts sharing 12+ consecutive words with the extracted pages
npm run overlap -- --min 15
```

It prints the matching runs to your terminal only.
- Runs through lists of names are expected, such as the Pointman's menu of other classes'
  abilities, Test Subject's NPC qualities, or a list of levels.
- A stock phrase such as "a number of times per session equal to your starting action dice" is
  expected too.
- Sentences should be restructured.

## Writing a parse stage

1. Put the parser in `module/rules/` or `scripts/parse/` as **pure functions over page text**.
2. Test it with **short hand-written fixtures in our own words** (see `tests/parse/`). Never paste
   book text into a fixture.
3. Have it write JSON with `system.source` set on every entry.
4. Review the output against the PI checklist in `docs/LEGAL.md` before committing it to
   `packs/src/`.
