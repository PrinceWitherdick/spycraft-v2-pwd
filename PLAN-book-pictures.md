# PLAN: more of the book's pictures

Written 2026-11-27 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (legal rules,
conventions, layout rules), then `docs/LEGAL.md`, `docs/testing.md` and `docs/design/classic-style.md`. Line numbers
are hints from 2026-11-27; grep for the named symbol. `PLAN.md` in the root is a different, unrelated plan (the agent
file's ledger tabs): do not edit it and do not follow it.

## 1. Goal & constraints

Alex wants the system to use more pictures from the rulebook. Today the GC's optional import
(`module/importer/book-text.js`) reads their own PDF in the browser and saves, in the world's Data folder, each class's
portrait and the record sheet's logo. This plan adds a general store of named pictures to that import and shows them
in four places:

| # | Pictures | Count | Shown in |
|---|---|---|---|
| A | One per Dramatic Conflict type | 7 | Conflict tracker's header, the New Conflict dialog, the conflict chat card |
| B | The combat rule diagrams (line of sight, range, blast, deviation, size and others) | 9 | A button on area chat cards and the blast dialog; a Diagrams list on the GC Toolkit |
| C | One per kind of weapon | 10 pictures over 17 categories | A weapon's "From the book" fold and the Gear Picker's detail pane |
| D | The class portrait as an agent's portrait | none new | A button on the builder's description step |

Everything else in the book was looked at and left out; §6 lists why, with the data for a later milestone.

### What the book holds (survey result, so you need not repeat it)

The PDF has 502 pages and about 435 pictures used on one page only. Most are not usable:

- Table and sidebar frames (green or blue panels, 508pt or 247pt wide) and empty bevelled frames.
- Pale pencil sketches printed behind the text as decoration.
- Advertisements (p498–500), the cover (p1–3), a thumbnail of the record sheet (p15).

About 90 are real colour art. Most are cut-outs with a soft mask, so they lift with a transparent background. A few are
rectangles with no mask. The diagrams are a picture with the labels set over it as text, so they must be drawn from the
page, not lifted.

### Hard rules

- **No picture, crop, thumbnail or screenshot of book art is ever committed**, and none goes in `wiki/`, `docs/` or
  `assets/`. The repository gets only page numbers, boxes in points and our own key names (as `RECORD_LOGO` already
  is). `tests/legal/no-book-leaks.test.js` must stay as strict as it is.
- **Pictures are saved only by the GC's import**, to `ART_DIR` (`<SYSTEM_ID>-book/art`) through `uploadToData`. Nothing
  is fetched, bundled or generated otherwise.
- **Every use works with no import.** With no picture, draw no `<img>` and no empty box, and the window looks exactly
  as it does today. Smoke tests, the wiki's screenshots and the premade agents run with no import.
- **The watermark.** Every page of a bought PDF carries the buyer's name and order number as text at the page's foot:
  x 5–98pt, y 773–779pt measured from the top, on a page 609.45 × 782.36pt. Players are served the Data folder. A
  lifted picture never holds it (it is text, not part of any picture). A **drawn** box could: no drawn box may reach
  below y = 765pt. Enforce this in the pure code (clamp) and in a test.
- **Tests and smoke use stand-in pictures**: `test-only.svg` as `tests/foundry/layout.smoke.js` does near line 171, or a
  data URL. Never the real PDF.
- **Our own words.** New strings are `spycraft.*` keys in `languages/en.json`. Say "GC", never "GM". A caption for a
  weapon picture says it shows a kind of weapon, not that model.
- **Conventions:** tabs, double quotes, LF; `SYSTEM_ID`, `templatePath()`, `packId()` only from
  `module/system-id.js`; pure rules code in `module/rules/` with a test in `tests/rules/` and the page cited in a
  comment; dialogs through `spycraftDialog`.
- **Words sit in the middle** (both CLAUDE.md files). Every new button, chip or icon row gets the layout batch and the
  `text-centring` skill at 1×, 1.25× and 1.5×. Do not raise an audit limit.
- **Other sessions may be editing this tree.** Uncommitted work is in it now, including `module/importer/book-text.js`,
  `templates/apps/book-import.hbs`, `templates/apps/rulebook-setup.hbs`, `languages/en.json`, `styles/spycraft.css`,
  `styles/builder.css`, `tests/foundry/layout.smoke.js` and the untracked `module/apps/image-preview.js`. Re-read a
  shared file just before editing it, never revert a hunk you did not write, and build on what is on disk. Smoke runs
  take the lock folder `Z:\tmp\spycraft-smoke-lock`; if it exists, wait.
- **Do not commit or push** unless Alex asks, and do not ask to commit before starting.

### Non-goals

Pictures for skills, feats, NPCs, organizations, campaign qualities or builder steps; compendium banners; changing the
class portraits or the record logo; any change to the Modern agent sheet; the wiki; showing a picture in the ops-look
windows (Intel Phase, briefing, globe: the book's comic art does not suit that look).

## 2. Architecture & file map

### New files

| File | What |
|---|---|
| `module/rules/book-art.js` | Pure. The list of pictures (`BOOK_ART`), the matcher that finds one among a page's painted pictures, the box clamp, the trim helper, the weapon-category map. |
| `tests/rules/book-art.test.js` | Its tests (§4). |
| `module/importer/book-art.js` | Foundry side: `saveBookArt(pdf)` (called by the import), `bookArt(key)`, `bookArtAll()`, `setBookArtForTests(map)`, `showBookArt(key)`. |
| `templates/apps/book-art.hbs` | Only if `ImagePopout` cannot be used (Phase 3, step 1). |

### Files to modify

| File | What changes |
|---|---|
| `module/importer/book-text.js` | `importBookText` calls `saveBookArt` and writes its result as `art` in the saved file; `bookData()` returns `art`; `forgetBookText` already drops it (same cache). The done notice counts pictures. |
| `module/importer/pdf.js` | `pictureBlob` takes options `{ clear, trim }`; `drawnBlob` takes `{ clear }`; export the page height helper if needed. |
| `module/importer/BookImportApp.js`, `templates/apps/book-import.hbs` | Show "n of m pictures" and, when fewer than `BOOK_ART.length`, a hint to read the book again. |
| `module/apps/ConflictTracker.js`, `templates/apps/conflict/board.hbs` | Picture in the board's header (Phase 2). |
| `module/apps/conflict-start.js`, `templates/dialogs/new-conflict.hbs` | Picture beside the type select, swapped on change (Phase 2). |
| `module/actions/conflict/run.js`, `templates/chat/conflict-card.hbs` | Small picture in the card's header (Phase 2). |
| `module/actions/area.js`, `templates/chat/area-card.hbs`, `templates/dialogs/area.hbs` | Diagram buttons (Phase 3). |
| `module/sheets/GmToolkitSheet.js`, `templates/actor/gm-toolkit/main.hbs` | Diagrams list (Phase 3). |
| `module/sheets/SpycraftItemSheet.js`, `templates/item/description.hbs` | A weapon's fold falls back to its category's picture (Phase 4). |
| `module/apps/GearPicker.js`, `templates/apps/gear-picker/detail.hbs` | The same picture in the detail pane (Phase 4). |
| `module/apps/agent-builder/` (the description step's context and handler), `templates/apps/builder/description.hbs`, `module/apps/agent-builder/finish.js` | Portrait button (Phase 5). |
| `languages/en.json` | New keys under `spycraft.importer.*`, `spycraft.bookArt.*`. |
| The CSS file that styles each touched template | Find it by grepping the template's class (`.spycraft-conflict__board`, `.spycraft-card__header`, `.spycraft-book-text__art` in `styles/game-control.css`, `.spycraft-gear-picker__detail-img`). No new CSS file. |
| `tests/foundry/layout.smoke.js` and the batch that owns each window | §4. |
| `docs/LEGAL.md` (the Art row near line 51), `docs/design/architecture.md` (the importer's section near "Most of the book's pictures can't be tied to an entry"), `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md` | Phase 6. |

### Data structures

```js
// module/rules/book-art.js
/**
 * @typedef {object} BookPicture
 * @property {string} key      "conflict.chase", "diagram.blast", "weapon.smg"
 * @property {number} page     PDF page (printed page + 2)
 * @property {number[]} box    [left, top, width, height] in points from the page's top left
 * @property {"lift"|"draw"} mode  lift: the picture as embedded. draw: render that part of the page.
 * @property {boolean} [clear] lift: turn the white paper around it transparent (clearPaper). Default false.
 * @property {number} [scale]  draw: pixels per point. Default 2.
 */
export const BOOK_ART = Object.freeze([...]);         // the tables in §3
export const WATERMARK_TOP = 765;                      // no drawn box goes below this
export const MATCH_OVERLAP = 0.9;                      // least overlap (intersection over union) to accept a lift

export function topLeftBox(image, pageHeight) {}       // PaintedImage.box [l, b, r, t] -> [left, top, w, h]
export function overlap(a, b) {}                       // intersection over union of two [left, top, w, h]
export function pictureAt(images, box, pageHeight) {}  // the painted image that best overlaps box, or null under MATCH_OVERLAP
export function drawBox(box) {}                        // clamped inside the page and above WATERMARK_TOP
export function opaqueBounds(pixels, width, height) {} // [x, y, w, h] of pixels with alpha > 8, or null if none
export const WEAPON_ART = Object.freeze({ ... });      // WEAPON_CATEGORIES key -> BOOK_ART key (§3 Phase 4)
export function weaponArtKey(category) {}              // or null
```

`paintedImages` (`module/rules/book-text.js`) gives each picture's `box` as `[left, bottom, right, top]` in PDF space,
origin bottom left. `pageHeight` is `page.view[3] - page.view[1]` from pdf.js (782.36 here). The boxes in §3 were
measured with PyMuPDF, top-left origin, rounded to 1pt. The 0.9 threshold matters: on several pages a bevelled frame
sits around the art and overlaps it by about 0.83, so a lower threshold could save the empty frame.

Saved file (`book-text.json`) gains one top-level member; nothing else changes:

```json
{ "entries": { }, "tables": { }, "art": { "conflict.chase": "spycraft-…-book/art/conflict.chase.webp?v=1764…" } }
```

```js
// module/importer/book-art.js
export async function saveBookArt(pdf) {}        // -> Record<key, path>; a picture not found or not saved is skipped and logged
export async function bookArt(key) {}            // -> path or null
export async function bookArtAll() {}            // -> Record<key, path>
export function setBookArtForTests(map) {}       // as setBookTextForTests; cleared by forgetBookText()
export async function showBookArt(key, { title, page } = {}) {}  // open the picture large; see Phase 3
```

File names are `<key>.webp` (or `.png`), so a re-import overwrites; the `?v=` query busts caches as the portraits do.

## 3. Step-by-step tasks

Build in order. Each phase ends green on its checks in §4.

### Phase 0: baseline

1. Run `npm test` and `npm run lint`. With the lock free, run
   `npm run smoke -- --batch layout,conflict,areas,apps,builder,gear` (check the batch names in `tests/foundry/`
   first; use the ones that own the tracker, area cards, the import window, the builder and the Gear Picker). Note
   failures that exist before you start.
2. Read `module/importer/book-text.js`, `module/importer/pdf.js` and `module/rules/book-text.js` from "Pictures."
   (about line 849) to the end.

### Phase 1: the picture store

1. `module/rules/book-art.js`: the typedef, constants and helpers above, with `BOOK_ART` holding every row of the
   three tables below (Phases 2–4 only use them). Comment each group with its pages.
2. `module/importer/pdf.js`:
   - `pictureBlob(page, image, { clear = false, trim = true } = {})`: after `rgbaPixels`, run `clearPaper` when
     `clear`; when `trim`, crop the canvas to `opaqueBounds` (skip if null or the whole picture). Existing callers
     (`savePortraits`) must behave as before: pass `{ trim: false }` there.
   - `drawnBlob(pdf, number, box, scale, { clear = true } = {})`: diagrams pass `clear: true` (the paper around the
     frame goes transparent; the dark frame stops the flood).
3. `module/importer/book-art.js`, `saveBookArt(pdf)`: group `BOOK_ART` by page; for each page call `pagePictures` once;
   for a lift entry `pictureAt(images, entry.box, pageHeight)` then `pictureBlob`; for a draw entry
   `drawnBlob(pdf, page, drawBox(entry.box), entry.scale ?? 2)`; upload to `ART_DIR` as `savePortraits` does
   (`makeDataFolder` both folders first, `page.cleanup()` in `finally`). Skip pages past `pdf.numPages`. Log a miss
   with `console.warn` naming the key. Update the import's progress notice while it runs (a new key
   `spycraft.importer.pictures`).
4. `importBookText`: call `saveBookArt` after `savePortraits`; add `art` to the object given to `saveText`; the done
   notice (`spycraft.importer.done`) also gives `{pictures}`. `bookData()` returns `art: data.art ?? {}`, and the empty
   value has `art: {}`. `setBookTextForTests` keeps `art: {}`; `setBookArtForTests` replaces only `art`, keeping
   whatever entries are loaded (await the current promise).
5. `BookImportApp` and `book-import.hbs`: a line "Pictures: n of m" from `bookArtAll()` and `BOOK_ART.length`; when
   the text is imported but n < m, a hint "Read the book again to add the newer pictures." Update
   `spycraft.importer.intro` so it says the import also saves the pictures listed in this plan's table (conflicts,
   diagrams, weapons). The file is modified by another session: add lines, do not rewrite it.
6. Check against the real book (this machine has the PDF and Python with PyMuPDF; a cloud session skips this and says
   so). In the session's scratch folder, never in the repo, write a script that for each `BOOK_ART` row prints the best
   overlap among `page.get_image_info()` boxes on that page, and renders `page.get_pixmap(clip=box)` to a PNG in the
   scratch folder to look at. Every lift row must reach 0.9 and every picture must be what its row says. Fix a box
   that misses; do not lower the threshold. Delete the PNGs when done.

### Phase 2: Dramatic Conflict pictures

Rows for `BOOK_ART` (all `mode: "lift"`). Keys are `conflict.<key>` for each of `CONFLICT_KEYS`
(`module/rules/conflicts.js`).

| Key | Page | Box | What it shows |
|---|---|---|---|
| `conflict.chase` | 177 | `[99, 132, 360, 324]` | A rider on a motorcycle, cut out. The Chases section has no art of its own; this is from the chase feats. |
| `conflict.brainwashing` | 370 | `[337, 309, 214, 314]` | A face in a machine, a plain rectangle (its frame is a separate picture at `[328, 296, 233, 337]`: do not take that). |
| `conflict.hacking` | 375 | `[118, 67, 333, 612]` | A tall collage of hackers, cut out. |
| `conflict.infiltration` | 380 | `[5, 154, 302, 594]` | A small figure on a large clear canvas: trim matters here. |
| `conflict.interrogation` | 137 | `[-1, 288, 594, 482]` | A man held in a choke hold, cut out. The Interrogation section has no art; this is from the skills chapter. |
| `conflict.manhunt` | 385 | `[245, 131, 299, 359]` | A man held back by two others, cut out with its frame. |
| `conflict.seduction` | 390 | `[167, 63, 410, 432]` | A figure in a swimsuit by a pool rail, cut out. |

1. **Tracker.** `ConflictTracker.#boardContext` adds `art: await bookArt(\`conflict.${type key}\`)` (make the context
   builder async if it is not; the type key is beside `type` near line 742). `board.hbs`: when `board.art`, an
   `<img class="spycraft-conflict__art" src alt="" data-preview-name="{{board.type}}" loading="lazy">` at the header's
   end. CSS: the header becomes a row (`align-items: center`, `gap`), the picture 64px tall, `width: auto`,
   `max-width: 96px`, `object-fit: contain`. The header's height must not change between a conflict with a picture
   and one without by more than the picture needs; test both.
2. **New Conflict dialog.** `askNewConflict` passes `art: await bookArtAll()` filtered to the conflict keys.
   `new-conflict.hbs`: when any exists, an `<img class="spycraft-conflict__art spycraft-conflict__art--pick">` beside
   the type `<select>`; a `change` listener on the select swaps `src` and hides the image (`hidden`) for a type with
   no picture. 96px tall. The select and its label must still pass the layout audit's `field` check.
3. **Chat card.** `cardContent` in `module/actions/conflict/run.js` adds `art`; `conflict-card.hbs` draws it in the
   header at 40px tall, at the header's end, with `data-preview-name`. Hovering it already enlarges it
   (`module/apps/image-preview.js` covers `.chat-message .spycraft-card img`). Check `tests/foundry` for tests that
   count the card header's children before adding one.
4. No picture on the Toolkit's conflict pills (they are text pills; leave them).

### Phase 3: rule diagrams

Rows for `BOOK_ART` (all `mode: "draw"`, default scale 2). The box is the diagram's own placed box; `drawBox` clamps
it. The labels inside are page text and are drawn with it.

| Key | Page | Box | The book's name for it |
|---|---|---|---|
| `diagram.lineOfSight` | 328 | `[71, 381, 508, 374]` | Line of sight diagram |
| `diagram.range` | 329 | `[-1, 174, 584, 609]` | The range diagram (runs to the page's foot: the clamp cuts it at 765) |
| `diagram.melee` | 330 | `[47, 433, 540, 300]` | Firing into or out of melee diagram |
| `diagram.flanking` | 343 | `[289, 359, 247, 351]` | Flanking diagram |
| `diagram.blast` | 346 | `[73, 75, 497, 667]` | Blast diagrams |
| `diagram.blastObstructed` | 347 | `[41, 76, 497, 227]` | Blast diagrams continued |
| `diagram.deviation` | 348 | `[73, 377, 247, 374]` | Deviation diagram |
| `diagram.size` | 350 | `[5, 55, 604, 728]` | Size comparison chart (clamped at 765) |
| `diagram.strafe` | 362 | `[48, 348, 540, 378]` | Strafe diagram |

Our labels for them are new keys `spycraft.bookArt.diagrams.<name>`, in our own words (for example "Blast damage",
"Where a miss lands").

1. `showBookArt(key, { title, page })`: with a picture, open it large. Use Foundry v14's image viewer
   (`foundry.applications.apps.ImagePopout`; confirm the class and its options in Foundry's own source under the
   install's `resources/app/client/applications/apps/` before relying on it), with `window.title` the label and no
   share-to-players control unless it comes free. If it is not usable, write a small `ApplicationV2` window with
   `templates/apps/book-art.hbs` (one `<img>`, `data-no-preview`). With no picture but a kept rulebook and a GC user,
   call `openRulebook({ page })` (`module/rulebook/`), which already opens the reader at a page. With neither, do
   nothing; the buttons below are not drawn in that case.
2. A context helper `diagramLink(key, page)` in `module/importer/book-art.js` returning
   `{ key, page, label, art: boolean } | null`: null when there is no picture and (no rulebook or the user is not a
   GC). Buttons carry `data-action="showBookArt"`, `data-key`, `data-page`.
3. **Area chat card** (`renderAreaCard`, `area-card.hbs`): when the card has a deviation, a quiet button
   "Deviation diagram" beside the deviation line; on every blast card, "Blast diagram". Chat cards are stored HTML
   and every user sees them, so decide the button at click time, not render time: always render the button, and in
   the click handler (find where the area card's buttons are bound, near line 1653, or the system's chat-card click
   listener) call `showBookArt`; when it can show nothing, `ui.notifications.info` with a new key saying the GC has
   not imported the book's pictures. The button is an icon and words in a flex row with the words in a trimmed span.
4. **Blast dialog** (`askBlast`, `templates/dialogs/area.hbs`): the same "Blast diagram" button when `diagramLink`
   is not null.
5. **GC Toolkit** (`main.hbs`, after the conflicts section): a section "Diagrams" listing one button per diagram that
   `diagramLink` returns, in the table's order. No section when the list is empty. Follow the conflict pills' markup
   and classes so the row passes the audit.
6. Other diagrams (line of sight, range, melee, flanking, size, strafe) have no card of their own: they are reached
   from the Toolkit list only.

### Phase 4: weapon pictures

Rows for `BOOK_ART` (`mode: "lift"`). These pictures have no caption in the book and do not sit beside their own
table, so the mapping is by what each one shows.

| Key | Page | Box | Shows | Options |
|---|---|---|---|---|
| `weapon.blade` | 255 | `[99, 497, 315, 310]` | A sheathed sword | |
| `weapon.compactPistol` | 256 | `[112, 614, 173, 115]` | A small pistol | |
| `weapon.pistol` | 256 | `[352, 581, 167, 159]` | A pistol with a suppressor and a magazine | |
| `weapon.smg` | 263 | `[137, 83, 292, 207]` | A submachine gun | |
| `weapon.boltRifle` | 264 | `[178, 558, 267, 164]` | A scoped rifle on a bipod, on white with no mask | `clear: true` |
| `weapon.pumpShotgun` | 267 | `[250, 567, 283, 162]` | A pump shotgun with a sling | |
| `weapon.autoShotgun` | 267 | `[58, 513, 243, 160]` | A bullpup shotgun | |
| `weapon.assaultRifle` | 271 | `[132, 349, 302, 133]` | A rifle with a grenade launcher under it | |
| `weapon.launcher` | 272 | `[224, 71, 169, 154]` | A shoulder-fired launcher | |
| `weapon.machineGun` | 275 | `[166, 593, 252, 145]` | A belt-fed machine gun on a bipod | |

`WEAPON_ART` (keys from `WEAPON_CATEGORIES`, `module/rules/weapons.js`):

| Categories | Picture |
|---|---|
| `edged`, `exoticEdged` | `weapon.blade` |
| `backupPistol`, `holdoutPistol` | `weapon.compactPistol` |
| `servicePistol` | `weapon.pistol` |
| `lightSmg`, `heavySmg` | `weapon.smg` |
| `boltActionRifle` | `weapon.boltRifle` |
| `pumpActionShotgun` | `weapon.pumpShotgun` |
| `semiAutoShotgun` | `weapon.autoShotgun` |
| `assaultRifle` | `weapon.assaultRifle` |
| `rocketLauncher`, `missileLauncher` | `weapon.launcher` |
| `saw`, `gpmg`, `hmg` | `weapon.machineGun` |

Every other category has no picture (revolvers, blunt and hurled weapons, semi-automatic rifles, break-action
shotguns, flamethrowers, explosives, mortars, grenade launchers, vehicle weapons, gadgets).

1. `SpycraftItemSheet._prepareContext`: for a weapon, `kindArt = await bookArt(weaponArtKey(system.category))`.
   `description.hbs`: inside the existing "From the book" fold, when `bookText.art` is absent and `kindArt` is
   present, draw it with the existing class `spycraft-book-text__art` and a caption line under it (new key
   `spycraft.bookArt.kind`, "A {category} as the book draws one", category from `spycraft.weaponCategories.*`). When
   the weapon has no book text at all but has `kindArt`, still draw the fold with the picture only; its summary uses
   a new key without a page number.
2. Gear Picker: the detail pane's context (find what feeds `templates/apps/gear-picker/detail.hbs`) adds `kindArt`
   the same way; draw it under the item's own image block at up to 160px wide, `object-fit: contain`, with the same
   caption as `data-preview-name`. The item's own icon stays where it is. Do not put it in the list rows.
3. Never write the picture to an item's `img`: a compendium entry or an owned weapon keeps its icon.

### Phase 5: the class picture as an agent's portrait

Nothing sets an actor's `img` from the class art today; a new agent gets `assets/icons/actors/agent.svg` from
`SpycraftActor.getDefaultArtwork` (`module/documents/actor.js`).

1. Builder, description step (`templates/apps/builder/description.hbs` and its context in
   `module/apps/agent-builder/`): when `classArt(firstClass)` (`class-art.js`) returns a path, show the picture at the
   class header's size (`spycraft-builder__art`, 96px wide) with a tick in one `label`: "Use this picture as the
   agent's portrait". Off by default (see Q2). Store the choice on the draft (find how the draft keeps the
   description step's fields and add one boolean; if the draft is a data model, add the field there).
2. `finish.js`: `createAgent` passes `img` and `prototypeToken.texture.src` set to the picture's path without its
   `?v=` query when the tick is on. `writeBuild` for an existing actor sets them only when the tick is on and the
   actor's `img` is still the default (`DEFAULT_IMAGES.agent`).
3. Level-up runs (`LEVEL_STEPS`) do not show the tick.

### Phase 6: docs

1. `docs/LEGAL.md`: rewrite the Art row (near line 51) to list what the import now saves (class portraits, the record
   logo, seven conflict pictures, nine diagrams, ten weapon pictures), still "never committed", and drop "no other
   picture is extracted". Add the watermark rule for drawn boxes.
2. `docs/design/architecture.md`: in the importer's section, describe `BOOK_ART`, lift and draw, the 0.9 overlap
   rule, the `art` member of the saved file and where each group is shown. Correct the sentence that says the weapon
   pictures cannot be used: they are used by kind, not by entry.
3. `docs/ROADMAP.md`: add this as the next free milestone numbers (read the file first: another plan may have taken
   numbers after M175), marked built, and update the "M0–M…" range there and in `CLAUDE.md`. `CHANGELOG.md`: a line
   under the unreleased section, saying a GC must run the import again to get the pictures.
4. Delete `PLAN-book-pictures.md` only if Alex says so.

## 4. Verification & acceptance

After every phase:

```sh
npm test
npm run lint
npm run smoke -- --batch layout
```

plus the batch that owns what the phase touched (conflict tracker and cards for Phase 2; areas and the Toolkit for
Phase 3; gear and item sheets for Phase 4; builder for Phase 5; apps for the import window). A solo batch failure not
in the Phase 0 baseline is a regression. Re-run a timeout once alone with `--grep` before calling it a flake.

**Unit tests** (`tests/rules/book-art.test.js`):

- `BOOK_ART` keys are unique and match `/^(conflict|diagram|weapon)\.[A-Za-z]+$/`; pages are 1–502; boxes have
  positive width and height.
- Every `CONFLICT_KEYS` entry has a `conflict.<key>` row. Every `WEAPON_ART` key is in `WEAPON_CATEGORIES` and every
  value is a `BOOK_ART` key.
- `drawBox` of every draw row ends at or above `WATERMARK_TOP` and starts at or after 0 on both axes; `diagram.range`
  and `diagram.size` are the two it shortens.
- `topLeftBox` converts a bottom-origin box correctly for a 782.36pt page.
- `pictureAt`: picks the exact picture among several; picks the art, not a frame overlapping it by 0.83; returns null
  when only the frame is there; ignores nothing because of a `g_` key (a lift row names one page's own picture, but
  the matcher goes by place alone).
- `opaqueBounds`: a clear border is cut; a fully clear picture gives null; a fully opaque one gives the whole.
- `tests/legal/no-book-leaks.test.js` passes unchanged. `git status` shows no image file added anywhere.

**Smoke** (stand-in pictures through `setBookArtForTests`, `forgetBookText()` in `finally`):

- The tracker's header draws the picture for the conflict's type and none for a type without one; the dialog swaps
  the picture when the type changes; the chat card holds it.
- An area card with a deviation has both diagram buttons; clicking one with a picture opens the viewer; with no
  picture and no rulebook it shows the notice and opens nothing. The Toolkit lists only the diagrams it can show and
  no section when it can show none.
- A weapon sheet of a mapped category shows the picture and caption in its fold; one of an unmapped category does not;
  a class's own portrait still shows as before.
- The builder's tick sets `img` and the token's texture on a new agent, and leaves both alone when off.
- The import window shows "0 of 26" with text imported and no pictures, with the hint.
- With no import at all, every one of these windows has no new element (assert the selector is absent).

**Layout batch:** add the tracker's header with a picture, the New Conflict dialog with one, an area card with its
buttons, the Toolkit's Diagrams row, a weapon sheet's fold with the caption and the builder's tick row to
`tests/foundry/layout.smoke.js`, with their "measured" counts. Run the `text-centring` skill at 1×, 1.25× and 1.5×
on the new buttons and the tick row, and prove they were measured.

**Against the real book** (Phase 1 step 6, PDF machine only): every lift row overlaps 0.9 or more; every picture is
what its row says; no drawn picture shows the page's foot. Then ask Alex to run the import in his world and look at
each place; say plainly in the report that this last check is his.

**Done when:** all commands pass; with a stand-in import every place in §1's table shows its picture; with no import
nothing changed; no art is in git; the docs say what is saved.

Final report to Alex: what is shown where, the pictures chosen by hand where a section has no art of its own (chase,
interrogation, every weapon), what was left out (§6), test results with any failure's output, and the open questions.

## 5. Open questions

Defaults are chosen so work is not blocked.

1. **Chase and interrogation.** Their sections have no art, so the plan borrows the motorcycle rider (p177) and the
   choke hold (p137). Other candidates for chase: the jeep on p251 `[108, 78, 361, 313]`, the car-and-gunfire strip on
   p453 `[36, 589, 506, 167]`. Default: as tabled.
2. **Portrait tick: on or off by default?** The core classes' pictures are cards with the class's name printed on
   them, and the expert classes' are small (about 110pt wide), so as a token they are rough. Default: off.
3. **Weapon pictures by kind.** A service pistol's sheet would show the book's pistol whatever the model. If Alex
   finds that misleading, drop Phase 4; nothing else depends on it. Default: build it, with the caption.
4. **The seduction picture** is a swimsuit pin-up. Default: use it, as it is the section's own art.
5. **Diagram buttons for players.** A player can open a diagram only when the GC imported the pictures; the page
   fallback is GC only, since only a GC may open the rulebook. Default: as planned.
6. **Milestone numbers.** The other plan in `PLAN.md` also takes numbers after M175. Default: take the next free ones
   when Phase 6 is reached.

## 6. Looked at and left out

Kept here so a later milestone can pick them up without a new survey. Boxes are `[left, top, width, height]`.

| Pictures | Where | Why not now |
|---|---|---|
| Skill art for 13 of about 30 skills: Acrobatics p109 `[184,262,426,324]`, Analysis p114 `[286,287,294,417]`, Athletics p118 `[66,-1,544,337]`, Computers p124 `[76,371,235,340]`, p130 `[156,147,357,516]` (by the Sabotage check), Medicine p144 `[79,90,237,275]`, p148 `[76,161,235,120]` (by the Awareness check), Science p152 `[256,89,354,504]` and p153 `[-1,89,368,504]`, p159 `[-1,-1,543,388]` (by the Hotwire and Installation checks), Streetwise p164 `[24,164,319,238]`, Survival p167 `[332,265,275,486]`, Tactics p171 `[0,240,604,504]` | Skills chapter | Under half the skills have one, so a check dialog or card would show a picture for some skills and not others. Confirm each skill on its page before use. |
| Chapter openers: p12, p88, p172, p212, p324, p364, p398, each one whole-page picture `[-1,-1,611,784]` with the chapter's title printed in it | Chapter starts | Full pages with titles; would need cropping to the figure, and the builder's steps have no picture slot today (`templates/apps/builder/step.hbs`). |
| Wide strips: p102 `[68,72,542,108]`, p228 `[77,607,489,123]`, p229 `[44,57,489,144]`, p243 `[51,89,482,116]`, p401 `[-1,543,540,224]`, p453 `[36,589,506,167]` | Skills, gear, game control | Right shape for compendium banners, but that writes a core world setting; needs its own design. |
| NPC and villain art: p443 `[166,221,271,493]`, p445 `[117,387,356,356]`, p452 `[26,62,336,530]`, p456 `[17,287,351,465]`, p416 `[253,192,357,547]`, p437 `[132,260,359,474]` | Game control | No caption ties any to an NPC entry. |
| Organization scenes: p392 `[330,163,238,217]`, p393 `[36,196,247,225]`, p394 `[88,413,215,314]` and `[336,413,216,314]`, p397 `[50,352,477,333]` | Organizations | Scenes, not tied to any organization. |
| Gear and combat scenes: p251, p287, p300, p306, p310, p315, p319, p320, p338–339, p345, p352, p357, p360 | Gear and combat | Scenes about no one entry. |
| Feat art: p177 (also a helicopter drawing), p185, p197 | Feats | Three pictures for hundreds of feats. |
| Pencil sketches, table frames, the cover, the ads, the record sheet thumbnails, the "2.0" badge on p8 | Throughout | Decoration, trade dress or advertising. |
