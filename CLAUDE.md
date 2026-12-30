# Spycraft 2.0 for Foundry VTT (unofficial)

A Foundry VTT **v13 and v14** game system for Spycraft 2.0. The repo is public (since 2026-12-11); the book-text repo stays private. This folder is the git
checkout, and Foundry loads it from `Data/systems/spycraft-v2-pwd`.

Milestones M1–M53 and M55–M162 of the audits are built (`docs/ROADMAP.md`; briefs in `docs/plans/m137-m147.md`, `m148.md`,
`m149-m156.md` and `m157-m162.md`). M148–M162 also name a second set of milestones, numbered on `develop` at the same
time; the roadmap says which is which. The agent file (`docs/plans/m148-m154-agent-file.md`) has M148 built and approved,
in two themes (green terminal and white paper, paper the default), M149 (the frame, file card and rail), M150 (the Field
tab), M151 (the Abilities tab), M152 (the other tabs) and M153 (pins) built. Weapon effects
(`docs/plans/m155-m163-weapon-effects.md`) has M155–M159 and M161–M163 built and smoke-tested (A-A 7.1.0); M160 (sound) is
dropped. M154 is planned (off hold, after Alex has played on it); its default half, Modern as every agent's sheet, is done in M207. The feat tree view (`docs/plans/m164-m165-feat-tree.md`): M164 and M165 (the tree as its own
window) built and smoke-tested. M166 (Dramatic Conflicts from Game Control, `docs/plans/m166-toolkit-conflicts.md`) is built and
smoke-tested (`gm-toolkit` and `layout` batches, 2026-11-27).
M167–M175 (Alex's UI list of 2026-11-27) are built and smoke-tested. M176–M182 (the agent file's tabs rebuilt as
design A, "Ledger", `PLAN.md` in git history at `c9c7558e`, `docs/design/mockups/agent-file-tabs.html`) are built and
smoke-tested. M183 (more of the
book's pictures from the GC's import, `docs/plans/m183-book-pictures.md`) is built and smoke-tested. M184 (the skill check dialog
as a quick roll with an Advanced fold, `docs/plans/m184-m185-check-dialog.md`, `docs/design/mockups/check-dialog.html` option A) is built
and smoke-tested, and M185 (the Knowledge, save and attack dialogs on the same pattern) is built and smoke-tested.
M186 (the turn panel opening once a fight and drawn in folds, `docs/plans/m186-turn-panel.md`) is built and smoke-tested.
M187 (fewer options in the roll dialogs, shown by the chosen check, and a modifier guide, `PLAN.md` in git history at
`0d003dce`) is built and smoke-tested. M188 (half actions left to the GC by default: the budget dial's off hides the
tracker's dots and the turn panel's pips, `docs/plans/m188-half-actions.md`) is built and smoke-tested. M189 (the NPC
sheets' title-bar menu entries moved onto the Combat and Stat block tabs, `docs/plans/m189-npc-menu.md`) is built and smoke-tested. M190 (the
agent sheets' title-bar menu entries moved under the Classic record's Action Dice and atop the agent file's Field tab)
is built and smoke-tested.
M192 (the vehicle sheets' Start a chase moved from the title-bar menu to the driving buttons) is built and smoke-tested.
M193 (the turn panel wide, in three columns with every fold open, `docs/plans/m193-turn-panel.md`) is built and smoke-tested.
M196 (the roll dialogs' folds beside their fields, and the GC's tall windows in columns) is built and smoke-tested.
M194 (items open to read, with a switch for the form) and M195 (the smoke suite's watchdog, leak fixes and `--changed`)
are built and smoke-tested. M197 (special attacks as buttons on the targeting readout, and out of the turn panel,
`docs/plans/m197-special-attacks.md`) is built and smoke-tested.
M191 (every drain takes a level; an agent's drained levels go by the status, with no buttons) is built and smoke-tested. M198 (small leftovers: dialogs in
their window's colour scheme, night vision sights' magnification, armor upgrades' Notice DC) is built and smoke-tested. M199 (the Dramatic Conflicts window as a workspace and a rail,
`docs/plans/m199-conflict-window.md`) is built and smoke-tested.
M200 (a new conflict asks what each side is using, where that isn't clear) is built and smoke-tested.
M201 (Game Control's first page split into Agents, Conflicts and Campaign, the Campaign Setup window merged into the
Campaign page, and the Threat Level on its banner) is built and smoke-tested. M202 (the Action Dice window merged into
Game Control: its dice controls on the Action dice page, its mission and scene tools on a new Mission page) is built and
smoke-tested.
M203–M207 (the NPC file: the Modern NPC/Animal sheet rebuilt in the agent file's look, sharing its CSS scope
`spycraft-file-sheet`; Modern the default sheet for NPCs and agents, Classic a choice in Configure Sheet) are built.
M208 (a player's build written at once with no GC approval, the GC's client creating it for a player who may not create
actors, and a whisper telling the GC) is built and smoke-tested.
M209 (fixes from the Level 20 live test, `PLAN-level-20-fixes.md` in git history at `6f6075a9`) is built and
smoke-tested, phase 6 included. M211 (Foundry 13 as well as 14, `docs/plans/m211-foundry-13.md`) is built, and
smoke-tested on 14 (full run, 2026-12-16); on 13 only a few batches have run, and the full run is still to do.
M212 (the December 2026 gap audit's fixes) is built and unit-tested; its smoke run is still to do.
M213 (the tutorial's coach), M214 (*The Night Desk*, its mission for one person, `docs/plans/m213-m215-tutorial.md`) and
M215 (the same mission for a GC and up to 6 players) are built and unit-tested; their smoke batches aren't run yet, and
nobody has played it.
M216 (the Dramatic Conflicts audit: each conflict read against the book again) is built and unit-tested; its smoke run is
still to do.
M217 (user-experience fixes: quick rolls, typing kept over a redraw, applying hits, welcome cards and guide buttons) is
built and unit-tested; its smoke run is still to do.
Nothing has been released yet. M54's release tooling is in place, but the rename the Spycraft name needs waits on the
IP owners, and Alex handles that.

## Legal rules (read before touching data)

Full details are in `docs/LEGAL.md`.

- **Never commit the rulebook PDF or anything in `.extract/`.** Every PDF page carries a purchase
  watermark with the buyer's name and order number. `tests/legal/no-book-leaks.test.js` enforces
  this, so don't weaken it.
- **Mechanics are Open Game Content (OGL v1.0a)** and may be committed: numbers, tables,
  prerequisites, formulas, check data.
- **Product Identity may not be committed:**
  - the setting's organizations, Factions, code names, characters and named gadgets;
  - story text, quotes and flavor prose;
  - all art and page layouts.
- **Write descriptions in our own words.** Every compendium entry sets `system.source`, e.g.
  "Spycraft 2.0 Rulebook p174".
- **Test fixtures** are hand-written paraphrases, never pasted book text.

## The rulebook

- **Location:** `Z:\Foundry\Books\Spycraft_2.0_Rulebook_Second_Printing.pdf`. It's outside Foundry's
  `Data/` folder on purpose, because Foundry serves `Data/` to players.
- **Extracting text:** `npm run extract -- --pages a-b [--layout]` writes cleaned page text to
  `.extract/pages/`. See `docs/extraction.md`.
- **Cloud sessions** have no PDF. The cleaned text, already extracted, lives in the private repo
  `PrinceWitherdick/spycraft-v2-pwd-book`, and a SessionStart hook clones it into `.extract/` (`npm run book:pull`).
  If the hook says it couldn't fetch it, the repo isn't in the session's GitHub scope yet: attach it with the
  `add_repo` tool (owner `PrinceWitherdick`, repo `spycraft-v2-pwd-book`), then run `npm run book:pull`. Do this
  before any rules work; don't fall back on the plan's or the packs' numbers. After extracting on the PDF machine,
  run `npm run book:push`. See `docs/extraction.md`.
- **Page numbers:** code and docs cite **PDF page = printed page + 2**.
- **Where to look first:** `docs/rules/` summarizes every chapter with page ranges. Verify numbers
  on the cited page before encoding them.
- **The Bag Full of Guns supplements** (`module/rules/books.js`; M210): four Crafty Games PDFs in
  `Q:\TTRPGs\TTRPG Books\Spycraft\Full\` (the "Full" files; `scripts/extract.js` BOOK_PDFS). Their gear
  is in the gear packs, cited "Bag Full of Guns: Red Heat p6" (PDF page = printed page + 1, Dragon's
  Fury + 0). `npm run extract -- --book bfog-red-heat --table` extracts one to
  `.extract/books/<key>/`; `npm run parse -- --only gear` reads every book extracted, and keeps the
  entries of one that isn't. `node scripts/book-items.js --book <key>` then `node scripts/book-audit.js
  --book <key>` check the importer's read of the real PDF without Foundry.

## Commands

```sh
npm test          # vitest: rules tables, templates/localization, leak guard
npm run smoke     # the in-Foundry suite (tests/foundry) in a throwaway sandbox; see docs/testing.md
npm run smoke:all # every batch, in groups side by side, failures re-run (flaky vs failing)
npm run smoke:all -- --changed [files]  # only the batches a change needs since the last full run (docs/testing.md)
npm run a11y:report  # count the a11y batch's records (npm run smoke -- --batch a11y) into .smoke/ui-audit/summary.md
npm run lint      # eslint flat config
npm run build     # esbuild bundle to dist/ (CI checks it builds)
npm run release   # dist/release laid out for a zip, after build and pack (--version x.y.z)
npm run extract   # rulebook -> .extract/pages (local only)
npm run book:push # .extract -> the private book repo, after checking for the watermark (PDF machine only)
npm run book:pull # the private book repo -> .extract (cloud sessions do this in a SessionStart hook)
npm run parse     # .extract -> packs/src; keeps written descriptions and grants, gear text from packs/text
npm run overlap   # flag descriptions that share long runs of words with the book
npm run icons     # redraw the NPC pictures and campaign quality icons from game-icons.net (needs network; -- qualities for those alone)
npm run globe     # rebuild the mission globe's map in assets/globe from Natural Earth (needs network)
npm run premades  # rebuild packs/src/agents, one agent per archetype, in a sandbox (--check only reports)
npm run cross-class  # copy the cross-class abilities' data into the Pointman and Schemer (--check only reports)
npm run wiki      # wiki/ + the Guides pages -> dist/wiki (HTML site and GitHub-wiki tree; --publish later)
npm run wiki:shots  # the wiki's screenshots (wiki/shots.json) into wiki/images, in a sandbox (--only a,b)
npm run mockup    # the agent file's static mock-up (docs/design/mockups) into .smoke/mockups, no Foundry (--fonts dir)
npm run pack      # packs/src -> packs (run with Foundry closed)
npm run unpack    # packs -> packs/src
```

## Code conventions

These match `../mythic-bastionland-pwd`.

- **System id:** write it only in `module/system-id.js`. Import `SYSTEM_ID`, `templatePath()` and
  `packId()` from there; ESLint rejects the literal anywhere else.
- **Rules code:** `module/rules/` holds pure functions with no Foundry globals. Each one has tests
  in `tests/rules/` and cites the book page in a comment.
- **Data models:** store only what's entered by hand, and derive the rest in `prepareDerivedData`.
- **Sheets:** `HandlebarsApplicationMixin(ActorSheetV2/ItemSheetV2)`. Templates go in
  `templates/`.
- **Naming:** CSS classes use the `spycraft-` prefix, localization keys `spycraft.*`, and every key
  goes in `languages/en.json`. The templates test checks the keys exist.
- **Formatting:** tabs, double quotes, LF (see `.editorconfig`).
- **Core versions:** anything Foundry 13 and 14 spell differently goes through `module/foundry-compat.js` (gated on
  `coreGeneration()`, as in Stonetop); ESLint rejects the raw spellings elsewhere.
- **Archetypes** (`module/archetypes/`) name their Interests, subplots and contacts by key. The words
  live in `languages/en.json` under `spycraft.archetypes.<key>`.
- **Git:** the default branch is `main`, and `git init -b` isn't available on this machine's git
  2.22.

## Layout: words sit in the middle

Off-centre words are bugs: words high or low in a chip, button or table head, beside a checkbox or icon, or
against the next entry in a row. The rules are in `docs/design/classic-style.md`.

- **After adding or restyling any window's markup or CSS,** run `npm run smoke -- --batch layout`. It draws
  the window with real content and measures every chip, tick row, icon row, row of entries and field's buttons
  (`tests/foundry/layout-audit.js`). Fix every finding. Don't raise the limits.
- **Cover what you add.** If a window or step isn't in `tests/foundry/layout.smoke.js` yet, add it, with
  enough content that the new rows are drawn. The batch counts what it measured, so a skipped piece can't pass.
- **Ticks:** `spycraft.css` makes every checkbox a flex box that is exactly its square. It also makes every
  label holding one a centred row. Put a tick and its words in one `label`. Size a tick with `--checkbox-size`,
  never `width`/`height`: Foundry draws the square at `--checkbox-size`, whatever the box.
- **Rows** set `align-items: center` and space entries with `gap`. Zero Foundry's margin under list entries.
- **A field and its buttons stand one height.** A button, chip, select or other control beside a text field in a row
  is exactly the field's height (1px leeway), so the row reads as one bar, like a search box and its filters. A bare icon or link button, with no border or fill,
  is left out. Size both
  from one custom property, and trim the control's words to their capitals so they still sit in its middle. The layout
  audit's `field` check measures it.
- **Scrollers reach the window's foot.** A scrolling tab, rail or form with nothing drawn below it runs to the window's
  bottom edge and pads its own foot; the window's body has no bottom padding. The audit's `foot` check measures it.
  With nothing beside it on the right, it also reaches into the window's right padding (keeping 3px of its own), so its
  scrollbar sits on the window's edge as the agent sheet's does. The audit's `edge` check measures that. A framed
  panel that scrolls (the agent sheet's rail) is the exception: it stands off the foot by the gap it stands under the
  title bar, so its frame is whole. A footer ruled across its top meets the scroller over it, with no blank strip
  between them; the audit's `seam` check measures it.
- **Scrollers never scroll sideways.** Nothing in a scrolling box stands past its content box on the right: not words
  wider than their box, a button's press square, or a fold's caret while it turns. The audit's `sideways` check
  measures it (`docs/design/classic-style.md`).
- **Fields never touch.** A boxed field or control with another under it (two selects in a form's rows, buttons
  stacked in a cell) stands at least 2px above it, the Classic record's thinnest hairline. A dialog whose template wraps
  its parts in one root gets the check dialogs' 0.35rem gap from `spycraft.css`; core spaces only the dialog's own
  children. The audit's `stack` check measures it, and the layout batch draws every template in `templates/dialogs`.
- **No rule hangs over a heading.** A list's rows are ruled between them, not under the last: a list that ends its
  section clears its last row's rule (transparent, so the row keeps its height), and rows in columns are marked by
  `module/apps/rule-ends.js`. The audit's `hang` check measures it (`docs/design/classic-style.md`).
- **A heading's button stands clear of its rule.** A boxed button in a heading with a rule under it sits at least 2px
  above the rule (`spycraft.css` pads such a heading's foot 3px). The audit's `rule` check measures it.
- The batch measures at 1×. For a new chip or button, also run the `text-centring` skill at 1.25× and 1.5×.
- **A hover hint goes on its title's words,** not a row, a field's whole label or a panel: a `span` round the words, or
  the name's button only when it's a box of its own. `module/apps/hint-reach.js` holds every hint to its words at run
  time, and `tests/templates.test.js` ("Hover hints") rejects a hint on a `tr`, a row's `li`, a list, a fold or a label
  holding a field (`docs/design/classic-style.md`, "Hover hints").

## Releases

- A checkout loads the unbundled `spycraft.js`. A release loads `dist/spycraft.js`, and
  `scripts/release.js` writes that into the release's own `system.json`.
- The test macros (`tests/macros`) ship in every release and every GC's world is given them. Don't strip them.
- Pushing a `v*` tag runs `.github/workflows/release.yml`, which drafts a GitHub release. Push a tag
  only when Alex asks for a release. CHANGELOG.md needs a section for the version.
- Before tagging, `npm run smoke -- --bundle --batch boot` checks that the bundle boots.

## Where things are

- `docs/rules/`: the rules reference.
- `docs/design/architecture.md`: how the system fits together.
- `docs/design/classic-style.md`: the Classic sheets' style guide (tokens and shared pieces in `styles/classic.css`).
- `docs/design/ops-style.md`: the ops look's style guide, for the Intel Phase window, the mission globe and the
  Toolkit's Intel files (tokens and shared pieces in `styles/ops.css`).
- `docs/ROADMAP.md`: milestones M0–M217.
- `CHANGELOG.md`: what each release holds.
- `docs/LEGAL.md`: the OGL and Product Identity rules.
