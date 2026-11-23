# The ops look

The Intel Phase window, the mission globe and its form, the GC Toolkit's Intel files page and the Transmit dialog are
drawn as a field terminal:
brushed metal around dark green panels, phosphor headings, amber highlights and navy cards. The mood and palette
follow the rulebook's pages. The shapes are our own: the book's page layout is Product Identity
(`docs/LEGAL.md`), so nothing here copies its frames, furniture or art.

The agent sheets and the rest of the GC Toolkit keep the Classic look (`docs/design/classic-style.md`).

`tests/ops-style.test.js` checks the rules below, and that this guide names every token and shared piece.

## Rules

- **Every colour is a token in `styles/ops.css`.** The other ops stylesheets (`styles/intel-phase.css`,
  `styles/intel-files.css`, `styles/locator.css`) name no colour. A new colour is a new token, added to the table
  below. A canvas reads the tokens off its own element (`globeColours` in `module/apps/globe/renderer.js`).
- **Always dark.** An ops surface carries `spycraft-ops themed theme-dark`, on its window
  (`classes` in `DEFAULT_OPTIONS`) or, for a page inside another window, on the page's own element with
  `spycraft-ops--surface`. Core's dark variables then apply under it in either Foundry theme.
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

## Type

- **Headings and buttons:** the body font (Signika), weight 700–800, uppercase, tracked by
  `--spycraft-ops-track`.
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
| `--spycraft-ops-amber` | Values, the chosen state, warnings |
| `--spycraft-ops-alert` | "Bad", danger |
| `--spycraft-ops-cyan` | Links |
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
| `--spycraft-ops-chamfer` | A panel's cut corner |
| `--spycraft-ops-chamfer-small` | A card's cut corner |
| `--spycraft-ops-font-readout` | The terminal's type |
| `--spycraft-ops-track` | Letter-spacing for headings |
| `--spycraft-ops-fast` | A hover's transition |
| `--spycraft-ops-slide` | A drawer's slide |
| `--spycraft-ops-ease` | The easing for both |
| `--spycraft-ops-cut` | Set on a panel: how deep its corners are cut |
| `--spycraft-ops-panel-edge` | Set on a panel: its edge colour |
| `--spycraft-ops-panel-fill` | Set on a panel: its fill |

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
| `spycraft-ops__row` | A centred row of entries with a dotted rule under it. |
| `spycraft-ops__bar` | A wrapping row of buttons or chips, centred, spaced with a gap. |
| `spycraft-ops__grow` | The entry of a row that takes the spare room, and trims with an ellipsis. |
| `spycraft-ops__fact` | A name, a dotted leader and a value. |
| `spycraft-ops__fact-name`, `spycraft-ops__leader`, `spycraft-ops__fact-value` | Its three parts. |
| `spycraft-ops__led-icon` | A status light beside words, with `--on`, `--amber`, `--alert` and `--pulse`. Its name holds "icon" so the layout audit measures its row. |
| `spycraft-ops__readout` | A line in the terminal's type. |
| `spycraft-ops__stamp` | A rubber stamp, struck askew. Turned, so the layout audit leaves it out. |
| `spycraft-ops__countdown` | A countdown's digits on a dark plate, a chip trimmed to its capitals. |
| `spycraft-ops__countdown--urgent`, `spycraft-ops__countdown--over` | Its last minute, in amber and beating; run out, in red and blinking. |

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
2. `npm run smoke -- --batch layout` measures every chip, tick row, icon row and row of entries in the ops
   windows, the globe's among them. Add what you build to `tests/foundry/layout.smoke.js`, with enough content that it is drawn.
3. For a new chip or button, run the `text-centring` skill at 1.25× and 1.5× as well.
