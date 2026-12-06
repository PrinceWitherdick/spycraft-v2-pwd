# PLAN: the whole of the GC's imported book text, everywhere it's shown

Written for a fresh Opus 5.5 session. Read `CLAUDE.md` first. Everything below is grounded in the tree at commit
`aed09f8f` on `develop`.

## 1. Goal and constraints

**Goal.** Wherever the game shows the book's own words, read from the GC's PDF by the Rulebook Importer
(`module/importer/book-text.js`), it shows the **whole** passage, not a first paragraph, a truncated run or a text cut off
at a table or sidebar. Where a window shows our paraphrase even though the import holds the book's words for it, read the
import. Alex (the user) found the Campaign Qualities window showing summaries for campaign qualities ("modifiers") and
genres and said: "I don't want to do that."

**Hard rules.**

- **Nothing from the book is ever committed**: not in `languages/en.json`, packs, tests, docs, fixtures or comments.
  Alex's line, 2026-12-01: "we cannot commit anything from the book to the repo but we can use the imported pdf in game."
  `docs/LEGAL.md` and `tests/legal/no-book-leaks.test.js` enforce it. Every vitest fixture is invented wording in the
  book's *shape* (see `tests/rules/quality-text.test.js`, `tests/rules/genre-text.test.js`).
- **The fallback stays our words.** Where there is no import, the en.json summaries remain, with the existing
  "ourWords" notice (`spycraft.campaign.ourWords`). Do not lengthen them towards the book.
- **Readers stay pure.** `module/rules/*.js` has no Foundry globals and every change gets a vitest in `tests/rules/`
  citing the book page in a comment (`CLAUDE.md`, "Rules code").
- **Page numbers are PDF page indexes** (printed page + 2). `.extract/pages/NNN.txt` is already named by that index;
  never add the offset twice.
- **The PDF is on this machine** at `Z:\Foundry\Books\Spycraft_2.0_Rulebook_Second_Printing.pdf`. Use
  `npm run extract -- --pages a-b --layout` to see a page's shape before writing a reader. `.extract/` is gitignored.
  Never paste what you read there into the repo.
- **Formatting**: tabs, double quotes, LF. en.json keys added with Edit, never a JSON rewrite (LF, no BOM, 2-space,
  hand-collapsed lines).
- **Layout rule**: after changing any window's markup or CSS, `npm run smoke -- --batch layout` must pass with no new
  findings; don't raise its limits.

**Non-goals.**

- Don't touch `abilityLayout` (`module/rules/book-text.js:~735`): splitting an ability's first sentence off as flavor
  is layout, not a cut. Every paragraph is kept.
- Don't change the catalog's row summaries (`module/apps/catalog-sources.js:257`, `summarize(system.notes)`): those are
  our own notes, and opening the entry shows the book text in full.
- Don't change the "intro" cut for loosely matched headings (see §5, Q1) unless Alex answers otherwise.
- Don't change the Random Possessions reader (`module/rules/possessions.js:116`): dropping Table 7.16's footnotes is a
  table, not prose.
- No new release, tag or changelog version. Add bullets under `## [Unreleased]` only.

## 2. Architecture and file map

### How imported text flows today

1. `module/importer/book-text.js` `importBookText()` (line ~285) opens the PDF with pdf.js, turns every page into
   `Line[]` with `pageLines`, then:
   - `findEntries(pages, entries)` (`module/rules/book-text.js:~560–640`) finds each compendium entry's start (a heading or
     a bold "Name:" lead-in) and cuts its text with `entryText()` (line ~798).
   - `abilityTexts()` (line ~670) reads each class's abilities, with `inFlow()` (line ~830) dropping smaller type and
     stopping at a sidebar.
   - The `strategies` pack has its own reader (`module/rules/strategy-cards.js`).
   - Tables: `readPossessionText`, `readQualityText` (`module/rules/quality-text.js`), `readGenreText`
     (`module/rules/genre-text.js`).
   - Saves `{entries, tables: {possessions, qualities, genres}, pages, importedAt, systemVersion}` to
     `Data/spycraft-v2-pwd-book/book-text.json` via `saveText()`; the `bookText` world setting points at it.
2. Clients read it once: `bookText()` (entries by `"<pack>.<id>"`), `bookTable(name)` (a table by name),
   `bookTextFor(item)`. `setBookTextForTests(entries, tables)` / `forgetBookText()` stand in for an import in smoke
   tests. `followBookText(app)` redraws a window on a new import; `registerBookText()` redraws agent and strategy sheets.
3. Consumers:
   - Campaign Qualities window: `module/apps/CampaignQualitiesApp.js:76–111`, template
     `templates/apps/campaign-qualities.hbs` (quality text in `.spycraft-campaign__text`, genre text in
     `<p class="spycraft-campaign__genre-text">`, a quality's whole text as each genre chip's `data-tooltip` via
     `qualityHint` in `module/i18n.js:148`). CSS `styles/game-control.css:238` (genre text) and `:367` (quality text,
     `white-space: pre-line`).
   - Game Control's Campaign page: `module/sheets/toolkit-campaign.js` (quality tooltips).
   - Item sheets: `templates/item/parts/book-text.hbs` (`.spycraft-book-text__body`, `white-space: pre-line`,
     `styles/game-control.css:572`).
   - Agent sheet class abilities and feats/Talents/Specialties: `module/sheets/AgentSheet.js:117,478`,
     `templates/actor/agent/parts/ability-text.hbs`.
   - Strategy cards: `module/apps/strategy-card.js` → `cardWords`/`cardParts`/`cardParagraphs` in
     `module/rules/strategy-cards.js:150–210`, template `templates/apps/conflict/strategy-card.hbs:26–34`.
   - NPC sheets' quality hints: `module/sheets/NpcSheet.js:58`, `module/sheets/ClassicNpcSheet.js:119` — en.json only,
     never the import (`spycraft.npc.qualityHints.<key>`, en.json line ~6469; keys from
     `module/rules/npc-qualities.js` `NPC_QUALITIES`).

### Files to modify

| File | Change |
|---|---|
| `module/rules/genre-text.js` | keep every paragraph up to the "Campaign Qualities:" lead-in or next heading |
| `module/rules/quality-text.js` | skip an inner table's lines and resume the description after it |
| `module/rules/book-text.js` | `entryText`: no character cap; a stop found within a wider window ends the text wherever it is; `inFlow`: skip the sidebar's page remainder, don't stop |
| `module/rules/strategy-cards.js` | `cardParts`: the Special line runs to the end of its sentence group (see §3 step 5 and §5 Q2) |
| `module/rules/npc-quality-text.js` | **new**: `readNpcQualityText(lines)`, `NPC_QUALITY_TEXT_PAGES` |
| `module/importer/book-text.js` | read NPC qualities into `tables.npcQualities`; comments |
| `module/sheets/NpcSheet.js`, `module/sheets/ClassicNpcSheet.js` | quality hints from `bookTable("npcQualities")`, else en.json; follow the book text hook |
| `templates/apps/campaign-qualities.hbs` | genre text as paragraphs |
| `styles/game-control.css` | genre text `white-space: pre-line` (or paragraph list), tooltip width for long hints if needed |
| `tests/rules/genre-text.test.js`, `quality-text.test.js`, `book-text.test.js`, `strategy-cards.test.js` | update and add cases |
| `tests/rules/npc-quality-text.test.js` | **new** |
| `tests/foundry/layout.smoke.js:178`, `tests/foundry/campaign-setup.smoke.js:145`, `tests/foundry/npc.smoke.js` (or the NPC batch that exists) | multi-paragraph stand-ins; NPC hint stand-in |
| `docs/design/architecture.md:~8580–8610` | describe the new reading rules |
| `CHANGELOG.md` `[Unreleased]` | one bullet group |

## 3. Step-by-step tasks

Work in this order. Run `npm test` after each step; it is fast. Commit per step only if Alex asks; otherwise leave the
tree uncommitted (memory: "milestones without commit prompts").

### Step 1 — Genres: the whole opening (`module/rules/genre-text.js`)

Today `readGenreText` collects lines from a genre's heading to the next heading or lead-in, then keeps
`linesToText(body).split("\n\n")[0]` — the first paragraph only (line ~43). Change `close()` to keep
`linesToText(body).trim()` whole. Keep the stop rules as they are: a heading (any heading, including a sidebar's title)
or a `lead` line (the "Campaign Qualities:" lead-in) ends the body.

- Check with `npm run extract -- --pages 411-424 --layout` that a genre's prose never has a table or smaller-type aside
  between its heading and its "Campaign Qualities:" lead-in. If one does (an aside box read mid-flow), add the same
  smaller-type skip as Step 2 uses, by `line.size` against the genre's body size.
- Update the module's header comment (lines 2–8: "Only the first paragraph is kept") and `GENRE_TEXT_PAGES` stays.
- Test `tests/rules/genre-text.test.js`: the existing case must now expect
  `"Spies slip on bananas, and everyone laughs.\n\nA second paragraph, indented. Its second line."` for `lightHearted`.
  Add a case where a second indented paragraph and a bulleted line both precede the lead-in and are kept, and one where a
  heading-sized sidebar title ends the text.
- Template: `templates/apps/campaign-qualities.hbs:81` renders `{{text}}` in one `<p>`. Either give
  `.spycraft-campaign__genre-text` `white-space: pre-line` in `styles/game-control.css:238` (matches how
  `.spycraft-campaign__text` already does it at `:367`), or split into paragraphs in `_prepareContext`
  (`CampaignQualitiesApp.js:~100`: `paragraphs: text.split(/\n\n+/)`) and render `{{#each}}<p>`. Prefer `pre-line`:
  smallest change, and the quality text already does it.
- Also update `docs/design/architecture.md:8607` ("each genre's first paragraph").

### Step 2 — Qualities: resume after an inner table (`module/rules/quality-text.js`)

Today a table caption (`TABLE`) or a line set `SMALLER` than the description's size calls `close()`, which also sets
`key = null`, so everything after Table 7.4 in Historical is lost (lines ~59–63). Change to **skip, not close**:

```js
if (TABLE.test(text) || (size && Number(line.size) && line.size < size - SMALLER)) continue; // a table's caption, rows or footnote
if (key) body.push(line);
```

- Verify on `npm run extract -- --pages 408-410 --layout` that Historical's prose resumes after the table at the
  description's size, and that the table's footnote is set smaller (so it's skipped). If the footnote is set at body
  size, add a footnote rule: a line starting with `*` while a table has been seen in this description is skipped.
- Paragraph break: the line after the table resumes mid-description. `linesToText` makes a new paragraph when x jumps
  or on a y gap > 30 (`book-text.js:301–306`), which the table's height will usually trigger. Accept that; a paragraph
  break at the table's place is right.
- Tests `tests/rules/quality-text.test.js:31–50`: change the two "ends a description at …" cases to "skips a table
  inside a description and goes on after it": add a body-size line after the table rows and expect it joined on
  (`"Pick a year, and money changes (see below).\n\nThe rest of the rule."` or with a space, depending on the fixture's
  x/y; set the fixture so the expectation is deliberate). Keep a case proving the next quality's head still closes the
  previous one.
- Header comment lines 6–8 ("A table set inside one … ends it") → describe the skip.

### Step 3 — Compendium entries: no cap, and run to the real end (`module/rules/book-text.js` `entryText`)

Current cuts, all at `entryText` (line ~798–818):

1. `MAX_ENTRY_CHARS = 6000` (line 38): text over it is cut at a word and given " …" (line 818). **Remove** the cap and
   the constant. Grep first: `grep -rn MAX_ENTRY_CHARS module tests scripts docs` — update any reference (there is
   none in tests at the time of writing; check anyway).
2. `MAX_EXTRA_PAGES = 2` (line 41) bounds both *how far ahead a stop is looked for* and *how many pages are read*. An
   entry whose stop is 3+ pages on (a long class, a gear category) is cut at the page boundary with no marker. Change
   to two constants:
   - `STOP_PAGES = 6`: how far ahead `stops()` looks for the next start that ends this one.
   - `MAX_EXTRA_PAGES = 2` stays as the **fallback** when no stop is found within `STOP_PAGES`: read to the end of
     `from.page + MAX_EXTRA_PAGES` as now.
   In `entryText`: `const stop = starts.slice(index + 1).find((next) => stops(next) && next.page <= from.page + STOP_PAGES);`
   and the page loop's upper bound becomes `stop ? stop.page : from.page + MAX_EXTRA_PAGES`.
   `listItem()` (line ~507) also uses `MAX_EXTRA_PAGES` for walking sub-items; leave it.
3. Don't change `intro` (`!exact`, line 626): see §5 Q1.

- Tests `tests/rules/book-text.test.js` ("findEntries", line 107+): add
  - "reads an entry whole across more pages than the fallback allows, to its stop" — a heading on page 10, filler
    lines on pages 10–13, next same-size heading on page 14; expect every filler paragraph present and no " …".
  - "reads only the fallback pages when nothing ends the entry" — no later heading; expect pages 10–12 only.
  - "never cuts a long entry's text" — a heading followed by 300 lines of 40 characters; expect the full joined length
    and no trailing "…".
  Use the existing `page()`/line builders in that file (see how `FEATS` and the gear fixtures at lines 133–190 are
  built).
- Architecture doc lines ~8585–8595 describe the cut rules; update.

### Step 4 — Class abilities and item entries read in flow: skip the sidebar's page, don't stop (`inFlow`)

`inFlow(lines, size)` (line ~830) `break`s when a line sits in an earlier column and higher than the previous one on the
same page: that's a sidebar read after the columns (the Pointman's, p43). Since the sidebar is read **last** on its
page, everything after it in the lines array is on later pages, so stopping loses the following pages. Change `break`
to skipping the rest of that page:

```js
let skipping = null;
for (const line of lines) {
	if (skipping === line.page) continue;
	skipping = null;
	if (line.size < size - 0.4) continue;
	const previous = kept.at(-1);
	if (previous && line.page === previous.page && line.x < previous.x - COLUMN_GAP && line.y > previous.y) { skipping = line.page; continue; }
	kept.push(line);
}
```

Keep dropping smaller type (tables): their rows read badly as prose and the mechanics are in our data. **Check** on
`npm run extract -- --pages 41-45 --layout` (the Pointman/Intruder spread) and `--pages 65-69` (Brawler) whether any
ability's own text runs on past the sidebar's page; if the sidebar is the last thing on the page in every case,
behaviour is unchanged for the second printing and the test below still documents the intent.

- Tests: `tests/rules/book-text.test.js` "class abilities" (line 408+) has "finds each ability's stages under its class's
  core ability, past a table and short of an aside" (line 415). Keep the aside case and **add** a case where an
  ability's lead-in is on page N, a sidebar sits on page N after the columns, and the ability's text continues on page
  N+1 before the next lead-in: expect the N+1 lines in the text.
- Update the `inFlow` doc comment and architecture doc (~8595–8597: "a sidebar … ends the text").

### Step 5 — Strategy cards: the Special line whole (`module/rules/strategy-cards.js` `cardParts`)

Line ~158: `/^Special:\s*(.*?[.!?])(?:\s+|$)(.*)$/` takes **one sentence** as Special and gives the rest of the head to
flavor. A two-sentence Special loses its second sentence to the flavor paragraph (shown, but under the wrong label).
Check the cards on p478–493 (`npm run extract -- --pages 478-493 --layout`, or read a few through the importer in a
sandbox) for how a Special is set: if it's always its own line/paragraph in the raw card text **before** the head's
lines are run together, split Special from flavor on the raw paragraph break instead of on the first sentence end.
If the raw text doesn't keep the break, leave the regex and note it in §5 Q2 for Alex.

Also **keep** the rule at line ~175 that drops a lead-in the Strategy doesn't offer (Fluster's card prints a paragraph
against Table 6.5 that isn't an Advantage the card offers). Alex hasn't been asked about it; it's listed in §5 Q3.

- Tests `tests/rules/strategy-cards.test.js:148` ("takes the Special line off the flavor") — extend with a two-sentence
  Special if the split rule changes.

### Step 6 — NPC qualities' rules from the import (new reader)

NPC qualities are described on p448–453 (`module/rules/npc-qualities.js` header). The NPC sheets' hints
(`NpcSheet.js:58`, `ClassicNpcSheet.js:119`) read only en.json. Add a reader on the pattern of
`module/rules/quality-text.js`:

1. `npm run extract -- --pages 448-453 --layout` to learn the shape. Expect each quality as a bold lead-in
   ("Name (cost): text" or "Name: text") in two columns, some with a table (Table 7.12 natural attacks, p451) inside
   the run.
2. **New** `module/rules/npc-quality-text.js`:
   - `export const NPC_QUALITY_TEXT_PAGES = Object.freeze({ first: 448, last: 453 });`
   - `export function readNpcQualityText(lines)` → `Record<string, string>` by `NPC_QUALITIES` key. Match the printed
     name with `normalizeName` (import from `./book-text.js`) against each key's printed name. The printed names are
     the localized labels `spycraft.npc.qualities.<key>` (confirm the exact en.json path with
     `grep -n '"qualities": {' languages/en.json` under `"npc"`); a pure module can't call `game.i18n`, so pass a
     `names: Record<key, string>` map in as a second argument from the importer, which reads
     `t(\`spycraft.npc.qualities.${key}\`)` for each key. Qualities whose printed name carries a parameter
     ("Damage Immunity (type)") strip the bracket before matching, as `normalizeName` already does for trailing notes
     (`book-text.test.js:60`).
   - Skip smaller-type lines (tables) and resume, as Step 2.
3. `module/importer/book-text.js` `importBookText()` (~line 341–347): read
   `npcQualities = readNpcQualityText(linesIn(pages, NPC_QUALITY_TEXT_PAGES), names)` and save it under `tables`.
   Update the `loaded` typedef comment (line ~100) and the architecture doc's `tables:` line (~8606).
4. `NpcSheet.js` and `ClassicNpcSheet.js`: in `_prepareContext`, `const book = (await bookTable("npcQualities")) ?? {};`
   and `hint: book[key] || t(...)`. Add `followBookText(this)` on first render and release it on close, as
   `CampaignQualitiesApp.js:116–134` does (or add `"npc"` to `registerBookText`'s redraw list at
   `module/importer/book-text.js:82` — simpler, and matches how agent sheets follow; prefer this).
5. Hints are tooltips (`data-tooltip`). A long description in a tooltip is what Alex asked for on the Campaign page
   (`qualityHint`), so it's consistent; check `styles/` for a tooltip max-width rule on NPC sheets and widen if the text
   wraps absurdly narrow (the campaign window's is `styles/game-control.css`; grep `data-tooltip` / `.tooltip`).
6. Tests: **new** `tests/rules/npc-quality-text.test.js` with invented lines (two qualities, one with a smaller-type
   table between its paragraphs, an unknown name running on in the previous one, and the page constant). Smoke: in the
   NPC batch (`grep -ln "NpcSheet\|npc" tests/foundry/*.smoke.js` to pick the file), add a stage that
   `setBookTextForTests({}, { npcQualities: { <aKey>: "Stand-in words for a test." } })`, calls
   `Hooks.callAll(BOOK_TEXT_HOOK)`, and waits for the quality's hint to carry the stand-in; `forgetBookText()` in
   `finally`. Pattern: `tests/foundry/campaign-setup.smoke.js:138–155`.

### Step 7 — Smoke stand-ins and docs

- `tests/foundry/layout.smoke.js:178–182`: give `genres.horror` a two-paragraph stand-in; the layout audit then
  measures the genre text with a paragraph break.
- `tests/foundry/campaign-setup.smoke.js:145`: unchanged unless the quality text's shape changed.
- `CHANGELOG.md` `[Unreleased]`: under the fitting heading (there is a "Game Control" or "Campaign" group; grep
  `Campaign Qualities`), add: the Campaign Qualities window shows each genre's whole opening and each quality's whole
  description from the import, resuming after a table; imported entries are no longer cut at 6000 characters or two
  pages, and class abilities carry on past a sidebar's page; NPC quality hints show the book's rule from the import.
  No book text in the changelog.
- `docs/design/architecture.md` lines ~8580–8610: update as noted in each step. Keep the "Legal" framing: text is read
  from the GC's PDF and saved outside `systems/`.

## 4. Verification and acceptance

After **every** step:

```sh
npm test            # vitest: must be green, including tests/legal/no-book-leaks.test.js
npm run lint
```

After Steps 1–2 and 7 (markup/CSS of the campaign window changed):

```sh
npm run smoke -- --batch layout
```

No new findings on "campaign qualities" paths; don't raise limits.

After Step 6 (NPC sheets changed): the NPC batches, and the layout batch again:

```sh
npm run smoke:all -- --changed module/sheets/NpcSheet.js module/sheets/ClassicNpcSheet.js module/importer/book-text.js
```

**Real import check (this machine has the PDF).** Start a sandbox (`npm run smoke -- --batch boot` boots one; or
`scripts/sandbox.js`, see `docs/testing.md`), or in Alex's live world, run the Rulebook Importer on
`Z:\Foundry\Books\Spycraft_2.0_Rulebook_Second_Printing.pdf`, then open `Data/spycraft-v2-pwd-book/book-text.json`
**without copying anything out of it** and check:

- `tables.genres.*`: every genre has more than one paragraph (`\n\n` present) and ends just before its "Campaign
  Qualities" list.
- `tables.qualities.historical`: text continues after where Table 7.4 sits (contains prose about the year's effect
  after the table) and no table row ("× 0.5"-style) is in it.
- No `entries.*.text` ends with " …". Count entries with `text.length > 6000` (expect a handful: classes).
- The Pointman (`classes.<id>.abilities`) and Brawler abilities have no ability text ending mid-sentence at the page
  with the sidebar/table.
- `tables.npcQualities` has one key per `ENTRY_QUALITIES` entry that's printed in the book (report any missing; those
  may be printed under a different name — add an alias map in the reader, invented-key only, no book text).
- Open the Campaign Qualities window (Game Control → Campaign → the qualities button): the Historical and genre texts
  read whole. Open an NPC with qualities: hover a quality; the tooltip is the book's rule.

A one-off Node script that runs `readGenreText`/`readQualityText` over `.extract/pages/408..424.txt` is **not**
equivalent (the readers need `Line` objects with x/y/size from pdf.js), so the in-Foundry check above is the acceptance
test. Memory notes that Foundry's pdf.js runs in Node, so a scratch script under the scratchpad directory that calls
`pageItems`/`pageLines` on the PDF is possible if the sandbox is awkward; keep it out of the repo.

**Acceptance.**

1. `npm test` and `npm run lint` green; `no-book-leaks` green.
2. `npm run smoke -- --batch layout` green with no new findings.
3. The real-import checks above hold.
4. No book text anywhere in `git diff` — grep the diff for any sentence you remember from the PDF before finishing.

## 5. Open questions for Alex (proceed on the defaults in brackets)

- **Q1. Loosely matched headings.** When an item's exact name isn't printed and it's found under a category heading
  ("Computers", "Missile Launchers"), `entryText(…, intro = true)` keeps only the heading's opening words, up to the
  first lead-in (`book-text.js:626`, test at `book-text.test.js:218`). Taking the whole section would show the whole
  Computers section on every computer item. [Default: leave as is.] Alex, 2026-12-03: show the whole section. Done:
  the intro cut is gone; on the second printing it changes 29 vehicle weapons (p313–317), the longest 4,000 characters.
- **Q2. Strategy cards' Special.** The reader takes one sentence as the Special and hands any further sentence to the
  flavor paragraph. Whether any card prints a two-sentence Special needs the PDF; if none does, nothing changes.
  [Default: fix only if the raw card text keeps the paragraph break.] Checked on a real import, 2026-12-03: all 14
  Specials are one sentence (3 wrap over three lines), and `cardParts` reads each whole. No change.
- **Q3. Strategy cards' off-card paragraphs.** A paragraph under a lead-in the Strategy doesn't offer (Fluster's, against
  Table 6.5) is dropped on purpose (`strategy-cards.js:~175`). Should it be shown anyway, as plain text under the
  Advantages? [Default: keep dropping it.] Alex, 2026-12-03: show it. Done: `cardParts`' `others`, drawn after the
  Advantages (only Fluster's card has one).
- **Q4. Tables inside prose.** Tables are still dropped from class abilities, qualities and entries (their rows read as
  broken prose, and the mechanics are already in the packs). If Alex wants the rows too, that's a separate reader that
  keeps them as a `<table>`. [Default: drop tables, keep all prose around them.] Alex, 2026-12-03: keep them. Done:
  `module/rules/book-tables.js` reads 190 single-page tables; each goes after the text that names it, and a class's
  level table after its text. Pick tables over several pages are left out; hover hints leave tables out.
- **Q5. Weapon/vehicle quality tooltips** on item sheets (`module/sheets/quality-tags.js`, from `WEAPON_QUALITIES` /
  `VEHICLE_QUALITIES` in `module/rules/weapons.js`) show our rule text; the book describes them on p303–304
  (`docs/rules/gear.md:8`). Same pattern as Step 6 if wanted. [Default: not in this pass; list it for Alex.] Alex,
  2026-12-03: do it. Done: `module/rules/gear-quality-text.js`, `tables.gearQualities`; all 48 weapon and 45 vehicle
  qualities found.
