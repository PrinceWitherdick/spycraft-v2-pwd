# The ops look

The Intel Phase window, the mission globe and its form, Game Control's Intel files page, the Transmit dialog and the
agent file (the Modern agent sheet, being rebuilt; `docs/plans/m148-m154-agent-file.md`) are drawn as a
field terminal:
brushed metal around dark green panels, phosphor headings, amber highlights and navy cards. The mood and palette
follow the rulebook's pages. The shapes are our own: the book's page layout is Product Identity
(`docs/LEGAL.md`), so nothing here copies its frames, furniture or art.

The Classic sheets and the rest of Game Control keep the Classic look (`docs/design/classic-style.md`).

`tests/ops-style.test.js` checks the rules below, and that this guide names every token and shared piece.

## Rules

- **Every colour is a token in `styles/ops.css`.** The other ops stylesheets (`styles/intel-phase.css`,
  `styles/intel-files.css`, `styles/locator.css`, `styles/agent-file.css`) name no colour. A new colour is a new token, added to the table
  below. A canvas reads the tokens off its own element (`globeColours` in `module/apps/globe/renderer.js`).
- **Always dark, but for the paper file.** An ops surface carries `spycraft-ops themed theme-dark`, on its window
  (`classes` in `DEFAULT_OPTIONS`) or, for a page inside another window, on the page's own element with
  `spycraft-ops--surface`. Core's dark variables then apply under it in either Foundry theme. A surface that offers the
  paper file (only the agent file) carries `spycraft-ops spycraft-ops--paper themed theme-light` instead.
- **Never set a Classic token** (`--spycraft-ink` and the rest of `styles/classic.css`). The look remaps only
  the plain shared tokens: `--spycraft-rule`, `--spycraft-faint`, `--spycraft-good`, `--spycraft-bad`,
  `--spycraft-warn` and `--spycraft-selected`.
- **Nothing moves unless asked.** `applyOpsMotion(element)` (`module/apps/ops/motion.js`) marks a surface with
  `data-ops-motion` (`full`, `reduced` or `off`), from the Briefing animation setting and the browser's
  reduced-motion choice. Write every `animation` under `[data-ops-motion="full"]`.
- **An animation plays for something the user did, or once as a surface opens.** Parts redraw on hooks, and an
  animation tied to a lasting class would replay each time. Put a one-shot animation on a passing class set in
  code: `bootOps(element)` for a surface's opening, `flashOps(element, className)` for one piece.
  `decodeText(element)` resolves a line of text out of scrambled glyphs. Only a light that breathes
  (`spycraft-ops__led-icon--pulse`) loops.
- **No text shadows.** `styles/spycraft.css` turns them off everywhere. A glow is a `box-shadow`, or a
  `filter: drop-shadow` on a panel.
- **Words sit in the middle** (`CLAUDE.md`). A chip is an `inline-block` trimmed to its capitals. A row sets
  `align-items: center` and spaces its entries with `gap`. Give a chip its 2px corner radius: the layout audit
  only counts a box with rounded corners as a chip (`tests/foundry/layout-audit.js`).
- **A field and its buttons stand one height** (`CLAUDE.md`, "Layout"). The agent file's filter bar sizes its search
  field and its segmented choice (`spycraft-file-seg`) from `--input-height`, each choice padded to that height around its
  trimmed capitals.

## Type

- **Headings and buttons:** the body font (Signika), weight 700–800, uppercase, tracked by
  `--spycraft-ops-track`. In the agent file's tabs, buttons are sentence case at weight 600, untracked
  (`spycraft-file-button`); the rail, the file card and the other ops surfaces keep capitals.
- **Readouts:** `--spycraft-ops-font-readout` (VT323, bundled for briefings), uppercase, at 1rem or larger. Its
  line box is balanced on its capitals (`ascent-override` and `descent-override` in `styles/briefing.css`), so a
  readout centres in a row without trimming.

## Tokens

| Token | Use |
|---|---|
| `--spycraft-ops-void` | Behind everything; inputs' fill |
| `--spycraft-ops-panel` | A panel's fill, at its foot |
| `--spycraft-ops-panel-raised` | A panel's fill, at its head |
| `--spycraft-ops-row-alt` | The amber band on every other row |
| `--spycraft-ops-navy` | A navy panel's fill, at its foot |
| `--spycraft-ops-navy-raised` | A navy panel's fill, at its head |
| `--spycraft-ops-navy-edge` | A navy panel's edge |
| `--spycraft-ops-text` | Body text |
| `--spycraft-ops-dim` | Hints, labels, placeholders |
| `--spycraft-ops-phosphor` | Headings, lit edges, "good" |
| `--spycraft-ops-amber` | The chosen state, warnings; values on the terminal |
| `--spycraft-ops-value` | A number read off a sheet or panel: amber on the terminal, ink on paper |
| `--spycraft-ops-alert` | "Bad", danger |
| `--spycraft-ops-cyan` | Links |
| `--spycraft-ops-green` | Green in either theme: the vitality meter |
| `--spycraft-ops-on-bright` | Text on a lit button, on metal, on a tick |
| `--spycraft-ops-chrome-hi` | The frame's metal, lightest; a name in a panel |
| `--spycraft-ops-chrome` | The frame's metal |
| `--spycraft-ops-chrome-lo` | The frame's metal, darkest; the window's border |
| `--spycraft-ops-edge` | A chip's or button's edge; a heading's rule |
| `--spycraft-ops-edge-dim` | A panel's edge; a row's rule |
| `--spycraft-ops-glow` | Phosphor light |
| `--spycraft-ops-glow-amber` | Amber light |
| `--spycraft-ops-scan` | The scanlines over a panel |
| `--spycraft-ops-grid` | The grid ruled on the void |
| `--spycraft-ops-tint` | A chip's or button's plate |
| `--spycraft-ops-tint-strong` | The plate, hovered |
| `--spycraft-ops-manila` | A folder's card |
| `--spycraft-ops-manila-lo` | A folder's card, in shade |
| `--spycraft-ops-manila-ink` | Writing on a folder |
| `--spycraft-ops-stamp` | A rubber stamp's ink |
| `--spycraft-ops-stamp-card` | A stamp's ink on a manila card, deep enough to read on it |
| `--spycraft-ops-chamfer` | A panel's cut corner |
| `--spycraft-ops-chamfer-small` | A card's cut corner |
| `--spycraft-ops-font-readout` | The terminal's type; the body font on paper |
| `--spycraft-ops-font-typed` | A typewriter's type, for writing on manila |
| `--spycraft-ops-track` | Letter-spacing for headings |
| `--spycraft-ops-fast` | A hover's transition |
| `--spycraft-ops-slide` | A drawer's slide |
| `--spycraft-ops-ease` | The easing for both |
| `--spycraft-ops-cut` | Set on a panel: how deep its corners are cut |
| `--spycraft-ops-panel-edge` | Set on a panel: its edge colour |
| `--spycraft-ops-panel-fill` | Set on a panel: its fill |
| `--spycraft-ops-meter-fill` | Set on a meter: its bar's and value's colour |
| `--spycraft-ops-meter-glow` | Set on a meter: its bar's light |

## Shared pieces

Inside an ops surface the plain shared classes are restyled, so existing markup needs no new classes:
`spycraft-panel`, `spycraft-heading`, `spycraft-button`, `spycraft-pill spycraft-tag` (with `--good`, `--bad`
and `--muted`), `spycraft-muted`, `spycraft-placeholder` and `spycraft-icon`.

New markup uses the look's own pieces:

| Class | What it is |
|---|---|
| `spycraft-ops__panel` | A panel with two cut corners. Its edge and fill are two layers behind its content, so it clips nothing. |
| `spycraft-ops__panel--navy` | The navy panel: an agent's card, a file laid open. |
| `spycraft-ops__panel--lit` | A panel with a phosphor edge and glow. |
| `spycraft-ops__head` | A surface's head: a lit panel laid out as a wrapping row. |
| `spycraft-ops__ident` | Its title and status lines, stacked at its start. |
| `spycraft-ops__title` | The surface's name in the lightest metal, trimmed to its capitals. |
| `spycraft-ops__chip` | A readout chip. Also a `button`, for a filter or a step. |
| `spycraft-ops__chip--good`, `spycraft-ops__chip--bad`, `spycraft-ops__chip--amber`, `spycraft-ops__chip--muted` | Its states. A pressed chip button (`aria-pressed="true"`) turns amber. |
| `spycraft-ops__button` | A button: an icon and its words. |
| `spycraft-ops__button--primary` | The one the panel wants pressed, lit. |
| `spycraft-ops__button--danger` | One that takes something away. |
| `spycraft-ops__rows` | A list whose even rows carry the amber band. |
| `spycraft-ops__row` | A centred row of entries with a dotted rule under it; a `spycraft-ops__rows` list that ends its section clears its last row's. |
| `spycraft-ops__bar` | A wrapping row of buttons or chips, centred, spaced with a gap. |
| `spycraft-ops__grow` | The entry of a row that takes the spare room, and trims with an ellipsis. |
| `spycraft-ops__fact` | A name, a dotted leader and a value. |
| `spycraft-ops__fact-name`, `spycraft-ops__leader`, `spycraft-ops__fact-value` | Its three parts. |
| `spycraft-ops__led-icon` | A status light beside words, with `--on`, `--amber`, `--alert` and `--pulse`. Its name holds "icon" so the layout audit measures its row. |
| `spycraft-ops__readout` | A line in the terminal's type. |
| `spycraft-ops__stamp` | A rubber stamp, standing straight, so the layout audit measures it like any chip. The agent file's stamp is turned 3°. |
| `spycraft-ops__countdown` | A countdown's digits on a dark plate, a chip trimmed to its capitals. |
| `spycraft-ops__countdown--urgent`, `spycraft-ops__countdown--over` | Its last minute, in amber and beating; run out, in red and blinking. |
| `spycraft-ops__meter` | A track: its name and its value over its maximum on one line (`spycraft-ops__meter-head`, `spycraft-ops__meter-label`, `spycraft-ops__meter-value`), a segmented bar under them (`spycraft-ops__meter-bar`). The bar fills to `--meter` (0 to 1); `--meter-extra` adds a cyan slice past it. The value may be a field that reads as a readout. Give it `role="meter"` and its `aria-value*`. |
| `spycraft-ops__meter--green`, `spycraft-ops__meter--amber`, `spycraft-ops__meter--alert`, `spycraft-ops__meter--thin`, `spycraft-ops__meter--quiet` | Its fill in green, amber or the alert colour; a lower bar for a track that matters now and then; dimmed, with nothing on it. |
| `spycraft-ops--paper` | The paper file: the look on white (above). |
| `spycraft-ops__tile` | A small label over a big readout (`spycraft-ops__tile-label`, `spycraft-ops__tile-value`, a smaller `spycraft-ops__tile-sub` under it). A `button` tile rolls what it shows (the agent file's Initiative and saves). |

## The paper file

`spycraft-ops--paper` beside `spycraft-ops` draws the same pieces on white: a second set of values for the tokens
above, in `styles/ops.css`, and nothing else changes in the markup. It's one of the agent file's two looks, and the
default: each browser picks with the `agentFileTheme` setting (`module/sheets/agent-file-theme.js`), which puts
`theme-light spycraft-ops--paper` or `theme-dark` on the window whatever Foundry's own theme.

- Graphite metal for the frame (`--spycraft-ops-chrome-*`), so `--spycraft-ops-on-bright` stays white, on the metal and
  on a lit button alike.
- Ink text and values (`--spycraft-ops-value`), steel-blue headings and "good" (`--spycraft-ops-phosphor`), ochre for the
  chosen state (`--spycraft-ops-amber`).
- No light: the glows, scanlines and grid are `transparent`.
- Numbers in the body font: on paper `--spycraft-ops-font-readout` is the body font, in even-width digits
  (`tabular-nums`) and its bold face, so a column of numbers still lines up. Only manila is typed: the file card and the
  Dossier's profile set the readout token to `--spycraft-ops-font-typed` (Spycraft Courier Prime). A chip's words are
  the body font's capitals.
- Every pair checked at 4.5:1 or better on white and on the panel.

A new token needs a value in both sets.

## On a sheet

The agent file is read for hours, not glanced at, so it keeps the terminal to its frame and its numbers. Its own
pieces are in `styles/agent-file.css`, every rule under `.spycraft-file-sheet.spycraft-ops`
(`docs/design/mockups/agent-file.html` draws them without Foundry; `npm run mockup` takes its pictures). Two windows
carry that scope: the agent file (`spycraft-agent-modern`) and the NPC file (`spycraft-npc-modern`, M203–M207), which
draws its rail, card and Field tab from the same pieces. What the NPC file alone needs is in `styles/npc-file.css`,
every rule under `.spycraft-npc-modern`.

- **Body text is the body font** in `--spycraft-ops-text`, at 0.75rem or larger. Phosphor is for headings and lit
  edges only; amber for values.
- **Numbers that are rolled or tracked are readouts:** the terminal's type, amber, 1rem or larger. Anything smaller
  is the body font.
- **The file card is typed** in Spycraft Courier Prime, in `--spycraft-ops-manila-ink` on the manila. Only the card,
  its stamp and the Dossier's profile use manila. The stamp's words are our own, and only for trouble
  (Critical, Deceased, Pending approval; an agent in good standing has none): `--spycraft-ops-stamp-card`, at 1.25rem so
  it's large text at 3:1 or better.
- **No ink bars and no filled table heads.** A section head is tracked phosphor capitals over a 1px rule. A list's
  captions are one dim line, drawn once; its rows are split by 1px `--spycraft-ops-edge-dim` rules.
- **One accent per state:** amber is chosen or held (a stance on, a condition held, a die in the pool); phosphor is
  good or ready; the alert colour is bad.

| Class | What it is |
|---|---|
| `spycraft-file-rail` | The rail down the left, on every tab: meters, readouts, dice, saves, conditions, pins. A strip over the card under 760px of window. |
| `spycraft-file-card` | The manila card: the clipped photo, the code name large, the name and class line typed, and a stamp. |
| `spycraft-file-head` | A section head: phosphor capitals over a rule, with an optional dim end (`spycraft-file-head__end`). |
| `spycraft-dice-tray` | Action dice as dice, lit while in the pool; the live count; the three buttons that spend one. |
| `spycraft-file-warnings` | The sheet's warnings folded to one line under the card: how many, then the first, cut short; opened, the whole list (`spycraft-warnings`). |
| `spycraft-file-attrs` | The six attributes as one strip across the Field tab, hairlines between the cells, each a line: the name, the modifier big, the score dim. |
| `spycraft-list` | A light list: `spycraft-list__head` (the caption line), `spycraft-list__row`, `spycraft-list__name` (a `button` when it rolls), `spycraft-list__cell` and `spycraft-list__more` (a row's text, opened). |
| `spycraft-list-tools` | A search field and its segmented choice (`spycraft-file-seg`) over a list. |
| `spycraft-weapon-card` | A weapon as a ledger row in the Attacks list (`spycraft-weapons`, a grid; the caption line and each row a subgrid of it): the name, which opens the item and wraps rather than being cut, its pin just after it, then the mount; then the attack as a roll pill (`spycraft-roll spycraft-file-roll`, its own markup, not the shared `attack-button.hbs`), damage, error and threat, and range in columns. Under it, one dim 12px line as the mockup's: its ammunition, the shots field, reloads and qualities run together with dots (`spycraft-weapon-card__ammo-text`), an In hand chip, the draw and drop buttons (`spycraft-weapon-card__tools`, their room kept at rest, shown on hover or focus or while dropped) and a ghost Reload. |
| `spycraft-file-actions` | The Field tab's actions, a `spycraft-list` row each (`spycraft-file-actions__item`, dragged onto the rail to pin it; it has no pin toggle): its name, where it's from as a dim note, then its control (`action-button.hbs`) and the fold's arrow. An action's name is the button that takes it (`spycraft-file-row-name`, faded once spent), with only its uses after the note; a stance's name is words, its switch after the note. An action two sources give (Witty's and Playboy's charm) is one row with both counts, named for both (`module/rules/action-groups.js`). |
| `spycraft-armor-line` | Armor worn, a list row: its name, then its facts as one dim note with the values bold. |
| `spycraft-file-roll` | The roll pill: a value pressed to roll it, tinted, phosphor words, filled phosphor while hovered or focused. A trimmed block, 26px tall. `--bad` in the alert colour (an untrained attack); `__cap` is the attribute it's rolled with (STR +3). Never drawn on something that doesn't roll. A skill with one key attribute draws its pill as the name's twin, out of the Tab order; with two, each pill is a button that starts the dialog on its attribute. |
| `spycraft-file-button` | A tab's button in sentence case, 28px, its words a trimmed span: `--primary` (filled, one to a group at most), `--quiet` (the default, tinted) or `--ghost` (bare until hovered). The shared panels' `spycraft-button` in a tab takes the quiet rank. |
| `spycraft-file-switch` | A stance's on and off: a track and thumb, phosphor while `aria-pressed`. The button is 24px tall to press; the track is drawn. |
| `spycraft-file-uses` | Uses left as dots, filled for each left (`role="img"`, "n of m left"); past six, `--text` says "n/m". |
| `spycraft-file-seg` | A segmented choice beside a search (Trained / All), one bordered box the field's height, the chosen one raised. Its buttons carry `aria-pressed`. |
| `spycraft-file-band` | A raised bar across a tab's top holding a few facts (`spycraft-file-fact`, a tracked caption over a bold value) and controls. |
| `spycraft-file-cols` | A tab's two columns (`__col`), weighted by `--spycraft-file-cols`, one under 900px of window. |
| `spycraft-file-note` | A row's dim note, at 0.8125rem, its values bold. |
| `spycraft-file-more` | A section that opens, its summary a dim capital row. |
| `spycraft-file-subhead` | A group's head inside a section (a class, a feat tree): dim capitals, no rule. |
| `spycraft-file-row` | A list row that opens (an `li`): its line, its text while open, the hairline under both. Its stances and actions (`spycraft-file-row__controls`) are on its line, before its dim note (a feat's tree, a class ability's levels). A line that holds buttons (a feat's, `spycraft-feat__over`; a class ability's with an action, `spycraft-file-row__over`) lies over its fold's empty summary, both one height, and a press between its buttons falls through to the fold. Its name (`spycraft-file-row-name`) is a button only as wide as its words. |
| `spycraft-file-pills` | A row of chips: the proficiencies held, a forte in amber. |
| `spycraft-file-ticks` | Every proficiency to tick, in edit mode: its name, then Proficient and Forte, each tick in its label. |
| `spycraft-file-fold` | A section that opens as a ledger row (in `spycraft-file-folds`, the Gear tab's More): its summary (`spycraft-file-fold__line`) the name (`__name`) and a dim line at the right, closed until opened and kept the way it was left (`data-keep-open`). Common Items, the Reserve, the team pick and trades, Possessions and carrying capacity. A shared panel inside one has its own heading hidden: the summary stands for it. |
| `spycraft-file-gear-row` | A row of the Gear tab's one Gear list (`spycraft-file-gear__list`, a grid; each row a subgrid of it, `data-scope` "mission" or "owned" for the filter): the name, quantity, In hand and Worn chips and the draw and drop buttons (`__main`), then Caliber, where it came from (a chip; "No source" in the alert colour), weight, and a `⋮` button that opens core's context menu (Edit, Delete, where it came from). Its details under it (worn armor's facts, a vehicle's record), or at the end of `__main` when there's room (`--one-line`). Edit mode swaps the menu and chip for the worn and carried ticks, the source dropdown and Delete. |
| `spycraft-file-table` | A table on the file: dim captions over a rule, hairline rows, the name at the left and the numbers in the terminal's type. `spycraft-file-table--even` spreads its columns evenly (Table 4.3's row). |
| `spycraft-file-pins` | The rail's pins (M153): each `spycraft-file-pin` a one-line plate button (`spycraft-file-pin__do`) with its icon, its words (`__label`) and its readout (`__value`), both trimmed to their capitals, then its pin. A stance that's on is amber. With none, an owner sees a dashed well that says how to pin; the narrow strip leaves the well out. |
| `spycraft-pin-toggle` | The pin beside each of the rail's pins, which takes it off: a bare icon, a full press, `aria-pressed`, shown amber. The Field tab's skill rows, weapon cards and action rows have none: each is pinned by dragging it onto the rail. |

**The NPC file** (`ModernNpcSheet`, M203–M207) draws the pieces above: its rail holds a special NPC's vitality and
wounds, or a standard NPC's damage this scene, as meters, then subdual and stress, Defense, Initiative and Speed (with DR,
the Damage save and Tough when it has them), the saves, the GC's dice (the tray's buttons, with no pool: an NPC spends the
GC's), the conditions and the injuries, with the attribute damage folded under them. It has no pins. Its card says what
kind of file it is, the name, type, Threat Level and XP reward, and the motivation and appearance typed. Its Field tab
leads with a `spycraft-file-band` of the statistics the rail doesn't show; its tabs are Field, Stat block, Disposition and
Notes, the last three the shared templates restyled. Its own pieces, in `styles/npc-file.css`:

| Class | What it is |
|---|---|
| `spycraft-npc-file__about` | The NPC's motivation and appearance, typed on the card under its name; gone off the Field tab, where the card is one line. |
| `spycraft-npc-file__toggles` | The In play section's live ticks and fields (alternate form, in its terrain, moved this round, the trainer and riders, a construct's failed saves): a wrapping row, each tick or field with its words in one `label`. |
| `spycraft-npc-file__pick` | One of those fields with its words before it. A multiple select (the riders) sets its words at its top. |
| `spycraft-npc-file__notes` | What the NPC's qualities let it do, as dim notes, and the Reputation it has spent, each row with its delete button. |

**The tabs are a ledger** (design A, `docs/design/mockups/agent-file-tabs.html`, built 2026-11-27): one-line rows on
hairlines, numbers in columns, a roll pill the one thing pressed to roll, at most one filled button to a group. The Field,
Abilities, Gear, Career and Wealth tabs draw their own markup. A few of the Classic sheet's shared panels
(`templates/actor/agent/panels/`) remain: the Dossier's profile and organization, the Gear tab's Common Items and
carrying capacity, and the point buy, skill spending and focuses in edit mode. On the file a `spycraft-panel` has no box
and its `spycraft-heading` is a section head over a rule; a `spycraft-subheading` is a group head. Every `spycraft-table`
there has the light caption line. A panel's plain buttons take the quiet rank. The Dossier's profile is typed on a second
manila card (`spycraft-file-dossier__card`), its fields lines on the card's rule; a Subplot's tags are small chips. The
notes are a well edged like a field.

## The Intel Phase window

`styles/intel-phase.css` adds the window's own pieces. Its head is `spycraft-ops__head` and its lists are
`spycraft-ops__rows` of `spycraft-ops__row`. Its own are `spycraft-intel-card` (an agent's navy card),
`spycraft-intel-steps` and `spycraft-intel-step` (the six step chips; `--now` rings the one the agent is on, `--skip`
strikes one that isn't theirs), and the card's Reserve fields (`spycraft-intel-card__editor`).

## The mission globe

`styles/locator.css` styles the globe's window (`module/apps/LocatorViewer.js`), the GC's form for the place
(`module/apps/LocationEditor.js`) and the Intel Phase window's location line. The globe is a canvas, drawn in the
tokens; what's laid over it is the page's own.

| Class | What it is |
|---|---|
| `spycraft-locator__stage` | The canvas and all that's laid over it. `--shots` moves the globe's middle left, for pictures down the right. |
| `spycraft-locator__hud`, `spycraft-locator__status` | The readout, top left: a light or an icon and a line in the terminal's type. |
| `spycraft-locator__enhance` | The word across the globe while a view resolves. It blinks only while `--on`. |
| `spycraft-locator__label` | A name on a dark plate with an amber edge: `spycraft-locator__region` in the terminal's type, `spycraft-locator__place` large. |
| `spycraft-locator__lock` | The Located stamp (`spycraft-ops__stamp`, in the alert colour). |
| `spycraft-locator__shots`, `spycraft-locator__shot` | The pictures, sharing the stage's height; each a button that enlarges it, under a caption. |
| `spycraft-locator__large` | A picture put up large on a navy panel, with its caption, credit and Close. |
| `spycraft-location-editor__field` | A field of the form: its name, then what's typed. |
| `spycraft-location-editor__result` | A city a search found: a button the width of the panel. |

- **In place from the start.** A name, the stamp or a picture is hidden with `visibility` until its `--on` class,
  so nothing moves as the show plays. Its flourish (`--flash`, `--strike`, the decode) is a passing class or call
  made as it comes up, never for a redraw.
- **The canvas's motion isn't CSS.** The viewer plays the show only when `applyOpsMotion` gives `full` or `reduced`,
  and a reduced show has no turn and no glitch (`locatorTimeline`).

## The filing cabinet

The Intel files page (`styles/intel-files.css`, `templates/actor/gm-toolkit/intel.hbs`) adds its own pieces:

| Class | What it is |
|---|---|
| `spycraft-cabinet` | The stack of drawers. |
| `spycraft-drawer` | A drawer: one folder of the Journal. `spycraft-drawer--closed` shuts it. |
| `spycraft-drawer__face` | Its metal face, a button: the label card, the handle and the count. |
| `spycraft-drawer__label`, `spycraft-drawer__count` | Chips on the face, trimmed to their capitals. |
| `spycraft-file` | A manila folder: one briefing. `spycraft-file--open` lays it open. |
| `spycraft-file__tab` | Its tab, a button, at one of three places along its edge (`--spycraft-file-slot`). |
| `spycraft-file__front` | Its front: classification, subject, the Shown stamp, the read count and the Shown tick. |
| `spycraft-file__detail`, `spycraft-file__inside` | The folder laid open, on a navy panel. |

A drawer's body and a folder's detail are grid rows that run from `0fr` to `1fr`. They open in place, by a class
set in the click handler, so the slide plays; the page's code notes what's open and draws it that way on the next
redraw (`GmToolkitSheet`).

## Checking a change

1. `npm test` runs `tests/ops-style.test.js`.
2. `npm run smoke -- --batch layout` measures every chip, tick row, icon row, row of entries and field's buttons in the ops
   windows, the globe's among them. Add what you build to `tests/foundry/layout.smoke.js`, with enough content that it is drawn.
3. For a new chip or button, run the `text-centring` skill at 1.25× and 1.5× as well.
4. For the agent file's mock-up, `npm run mockup` runs the same audit on every picture, in both themes, and fails on a
   finding.
