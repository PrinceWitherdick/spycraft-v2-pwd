# The Classic sheets' style guide

Every Classic sheet uses the same look, taken from the Classic agent sheet:
- the agent sheet itself, and its Gear Picks window;
- the NPC, organization and vehicle worksheets.

The look follows the book's printed record sheets (p495, p496, p501–502), drawn in our own type and shapes:
- solid ink banners over bordered panels;
- ink label chips butted to boxed numbers;
- small uppercase captions;
- square ink ticks;
- ruled rows.

This guide names the pieces and the rules for using them. Use it when adding a Classic sheet, or a panel to one.

`tests/classic-style.test.js` holds the line:
- every token is set in one place;
- every piece is drawn in one place;
- no stylesheet names a raw colour;
- this guide names every token and piece.

## Where the styles live

| File | What it holds |
|---|---|
| `styles/spycraft.css` | What every window shares, Classic or not: the pill, tag, plain button, `.spycraft-list` and the panel's margin reset, all without specificity. |
| `styles/classic.css` | The tokens, and every shared Classic piece below. Loaded straight after `spycraft.css`, so the files after it can adjust a piece in context. |
| `styles/agent-sheet.css`, `agent-sheet-sections.css`, `classic-sheet.css` | The agent sheet's own layout: the record grid, the attribute table, the weapon and armor boxes, the skills, Wealth and contacts. |
| `styles/classic-worksheet.css` | The worksheets' own layout: their identity panels, ruled tables, label tables, column widths, and each sheet's section. |

Every Classic window carries the class `spycraft-classic`, beside its family's class:
- `spycraft-agent-classic` for the agent sheet and Gear Picks;
- `spycraft-worksheet-sheet` for the worksheets, plus each sheet's own class (`spycraft-npc-classic` and the like).

Shared Classic pieces are scoped to `.spycraft-classic`. A family's layout is scoped to its family's class.

## Principles

- **Ink is the theme's text colour,** and paper is the window's background. The dark theme then inverts the whole sheet without any rule of its own.
  - Never write a colour. Use a token, or a theme variable with a fallback: `var(--color-text-primary, #191813)`.
- **Sizes come from the printed sheet.** The agent's record measures its boxes against the book's: 18pt there, 2.1rem here.
  - Signika's capitals are about 0.67em tall. So capitals *h* pt tall on the sheet take a font size of *h* × 2.1 / 18 / 0.67 rem (see `agent-sheet.css`, at the record).
  - Cite the page in the rule's comment.
- **Words sit on the middle of their capitals,** not on their line box. A chip, box or banner trims its text with `text-box: trim-both cap alphabetic`, inside `@supports`.
  - The trim only reaches block containers, so a trimmed piece is `display: block` or `inline-block`, never flex or grid. `align-content: center` then centres the trimmed line.
  - A trimmed piece sets its height with `height` or `min-height`, never with `line-height`. The trim throws the line's leading away.
- **Pieces are styled once, in `classic.css`.** A sheet may adjust a piece in context: a size the book gives, a width its column needs, a margin. It doesn't draw the piece again from scratch.
- **Text is in our own words.** See `docs/LEGAL.md`.

## Tokens

All are set on the window in `classic.css`.
- The first group is on `.spycraft-agent, .spycraft-builder, .spycraft-fluid-app, .spycraft-classic`, since the builder and the Modern agent sheet draw ticks and add bars too, and the Fluid window's turn panel is spaced and sized on its scales.
- The rest are on `.spycraft-classic`.

| Token | Value | Use |
|---|---|---|
| `--spycraft-ink` | `var(--color-text-primary)` | Banners, chips, borders, rules, ticks. |
| `--spycraft-on-ink` | `var(--background)` | Words on ink. |
| `--spycraft-tint` | ink at 6% | A hover, a zebra stripe, a focused field. |
| `--spycraft-tint-strong` | ink at 15% | A stronger wash, like the load carried now. |
| `--spycraft-focus` | ink; paper on an ink banner or head | The keyboard's focus ring (Keyboard and focus, below). |
| `--spycraft-target` | 24px | The least box a press lands in, however small the control is drawn (Targets, below). |
| `--spycraft-box-fill` | the paper, a little lighter | A box's fill. |
| `--spycraft-box-height` | 1.9rem | A chip's and a box's height. |
| `--spycraft-row-height` | 1.7rem | A ruled worksheet row. |
| `--spycraft-rule-width` | 1.5px | A panel's, box's or tick's border. |
| `--spycraft-record-line` | 2px | The agent's weapon and armor boxes' rules (p501). |
| `--spycraft-radius` | 4px | Panels and boxes. |
| `--spycraft-chip-radius` | 3px | Chips, boxes in banners. |
| `--spycraft-temp-band` | `#939598` | The grey band behind the temporary attribute boxes (p501). |
| `--spycraft-panel-gap` | 0.9rem | Between stacked panels. |
| `--spycraft-book-pt` | 2.1rem / 18 / 0.67 | The font size of capitals 1pt tall on the book's record sheet (Type, below). |

The scales, in the first group, so the builder and both agent sheets can use them:

| Token | Value | Use |
|---|---|---|
| `--spycraft-font-2xs` | 0.6875rem (11px) | The floor. Only repeated furniture: a "/" between boxes, a unit after a number. |
| `--spycraft-font-xs` | 0.75rem (12px) | The least a player reads to play: a tick label, an add bar, a small head. |
| `--spycraft-font-sm` | 0.85rem | A chip, a worksheet's rows, warnings. |
| `--spycraft-font-md` | 0.95rem | A box's figure, a field on a line. |
| `--spycraft-font-base` | 1rem | A banner. |
| `--spycraft-font-lg` | 1.1rem | A medium banner, a total, a worksheet's name. |
| `--spycraft-font-xl` | 1.35rem | The agent's name. |
| `--spycraft-font-2xl` | 1.5rem | A large banner. |
| `--spycraft-space-xs` | 0.2rem | Gaps, and padding where a value is a step. |
| `--spycraft-space-sm` | 0.35rem | |
| `--spycraft-space-md` | 0.5rem | |
| `--spycraft-space-lg` | 0.75rem | |
| `--spycraft-space-xl` | 1rem | |
| `--spycraft-space-2xl` | 1.5rem | |
| `--spycraft-weight-bold` | bold | Boxes, heads, names. |
| `--spycraft-weight-heavy` | 800 | Banners and chips. Signika's heaviest face is 700, so it draws as bold. |
| `--spycraft-soft` | the text's colour at 80% | A caption, a hint, a label beside its value. |
| `--spycraft-muted` | the text's colour at 70% | A count, a muted note, an untrained skill, a grade not reached. |

How the scales are used:
- **Every size, gap, radius and weight on a Classic rule is a token,** never a number. `tests/classic-style.test.js`
  reads every rule whose selectors all start in a Classic window, in the five stylesheets below and `sheet-extras.css`.
  Rules for every window (`.spycraft …`) are spycraft.css's look and aren't held to it.
- **The exceptions are listed in the test with their reasons** (`OFF_SCALE`). None may be a size under the floor.
- **A size may follow its context, floored:** `max(var(--spycraft-font-xs), 0.85em)`, or a `clamp()` between two steps.
  The test takes those as on the scale.
- **A gap in whole pixels, 4px or less, stays in pixels.** It is a hairline the record measures between ruled pieces.
- **Muted words are a colour, not opacity.** The two levels are `currentColor` faded, so they fade ink on paper and
  paper on an ink banner alike, and hold 4.5:1 in both themes (`docs/design/classic-audit-2026-11.md`). A Classic
  window fades spycraft.css's `.spycraft-muted`, `.spycraft-placeholder`, `.spycraft-hint` and `.spycraft-stat__label`
  this way too (`classic.css`, Muted words). Opacity fades only a whole control: on hover, or disabled.

`spycraft.css` holds the tokens every sheet shares:
- `--spycraft-rule`, `--spycraft-faint`, `--spycraft-bad`, `--spycraft-paper`, and so on;
- the edit switch's colours (`--spycraft-toggle-*`);
- `--spycraft-shadow` and `--spycraft-shadow-strong`;
- `--spycraft-icon-tile`, the tile behind core's white icons.

A sheet may set a token again only for a reason the test lists:
- The agent's record sets `--spycraft-box-height` to 2.1rem, so a total like +23 fits.
- Chat cards (`rolls.css`) set their own fixed `--spycraft-ink` and `--spycraft-on-ink`. They aren't sheets.

`--spycraft-panel-inset` is a panel's own setting, not a token. It's 0.5rem, and 0 on bare, open and worksheet box panels.

## Type

All lettering is the body font (Signika), never Foundry's serif heading face. Chips, banners and heads are uppercase.

| What | Size | Weight | Letter spacing |
|---|---|---|---|
| Banner | base; `--medium` lg; `--large` 2xl | heavy | 0.08em |
| Chip | sm; `--compact` xs | heavy | 0.05em |
| Box | md; `--total` lg | bold | — |
| Ink column head | xs | bold | 0.04em |
| Tick label | xs | bold | 0.04em |
| Add bar | xs | normal | 0.04em |
| Caption under or over a box | xs, soft | normal | 0.04em |
| Muted note (`.spycraft-muted`) | 0.85em, never under xs | normal | — |

**The type floor.** Nothing is under 2xs (11px), and nothing a player must read to play is under xs (12px): a label,
a caption naming a box, a column head, a value. Only repeated furniture may sit between the two, a "/" between boxes
or a unit after a number. `a11y.smoke.js` fails on a word drawn smaller (`expectReadable`, and its `FURNITURE` list).

**The agent's record sets its own sizes from the book** where they come out at xs or more. Its boxes are 18pt on the
record sheet (p501–502) and 2.1rem here, and Signika's capitals are about 0.67 of its size. So capitals *h* pt tall take
`calc(h * var(--spycraft-book-pt))`, with the page cited: chips at 6.3pt, the long chips and Contact bars at 5pt, the
banners at 8.6pt. The book's smaller sizes (captions at 3.3pt, heads at 3.5pt, the skills and focuses at 4.2pt) come
out under 12px, so they take xs instead, and the comment says so. The boxes keep the book's proportions; the captions
grow.

**Where a caption no longer fits over its box,** its words are shortened first, with the whole words in its tooltip
and for a screen reader (`aria-hidden` on the short words, `sr-only` the long ones), and its column widened second:
- the attribute table says "Mod" and "Temp mod" for "Modifier" and "Temp modifier";
- the check bonuses say "Level" and "Int" for "Career level" and "Int mod", one line each, so a check row's captions
  clear the row above (the parts' `caption`, `AgentSheet.js`);
- a caption over a box is the box's width, and a longer word hangs past it evenly on both sides, so the boxes keep their
  places; over Vitality and Subdual, "Total" and "Threshold" end at their box's right edge and "Current" starts a little
  in from its box's left, so the two words keep a space between them.

## Pieces

### Panel and banner

```html
<section class="spycraft-panel">
	<h2 class="spycraft-heading">Feat Abilities <span class="spycraft-muted">2 of 4</span>
		<button type="button" class="spycraft-plain-button spycraft-icon spycraft-edit-only" data-action="createItem"
			data-tooltip="Add a feat" aria-label="Add a feat"><i class="fa-solid fa-plus" inert></i></button></h2>
	…
</section>
```

- `.spycraft-panel`: a 1.5px ink border at the 4px radius, with a 0.5rem inset.
- The banner, `.spycraft-panel > .spycraft-heading`:
  - a solid ink block reaching across the inset, with paper capitals centred on their capitals;
  - a count (`.spycraft-muted`) sits just right of the title without moving it;
  - a trailing `.spycraft-icon` is pinned to the right end.
- Outside the Classic banners, a plain `.spycraft-heading` ending in a `.spycraft-icon`, a `.spycraft-icon-button` or words marked `.spycraft-heading__end` puts that at its far end and centres the row on it, a title in a `<span>` trimmed to its capitals.
- Variants:
  - `.spycraft-heading--medium` and `.spycraft-heading--large` for bigger banners, and for a worksheet's title bar.
  - `.spycraft-panel--bare`: no border or banner, like the record's unboxed lines.
  - `.spycraft-panel--open`: the banner without the box around it, so the content runs to the banner's edges.
  - `.spycraft-panel--flush`: the first line sits 1px under the banner.
  - `.spycraft-panel--headless`: boxed with no banner, its first row off the border above by the gap kept at its foot.
- On the worksheets, `.spycraft-worksheet__box-panel` runs the banner and rows out to the border with nothing between, as the book's boxes do.

### A box in a banner

```html
<span class="spycraft-heading__box"><small>Rating</small><span>7</span></span>
```

`.spycraft-heading__box` is a paper box at the banner's right end, halfway down: Max Ranks, an organization's Rating, an NPC's Wealth grade.
- It is 1.2rem tall whether it shows a figure or a field.
- Holding a field, it is a `<label>`, so a press anywhere on it reaches the field, and its `::before` takes presses
  over a target's height above and below (Targets, below).
- A worksheet banner holding one gets 6.5rem of room either side, so the title stays clear of it.

### Chip, box and pair

```html
<span class="spycraft-pair">
	<span class="spycraft-chip">Vitality</span>
	<span class="spycraft-box spycraft-box--input"><input type="number" …></span>
	<span class="spycraft-box">/ 12</span>
</span>
```

**`.spycraft-chip`** is an ink label:
- an `inline-block`, at least the box height;
- its words trimmed to their capitals and centred both ways;
- a one-line label stays on one line.

A chip that rolls is a `<button class="spycraft-chip">`. It says so at rest with a small die in its top-right corner
(`::after`), in the chip's padding over the capitals, so no label moves or wraps; there's no hover on a touch screen. It
shows a pointer, and fades to 0.85 on hover. A chip that only labels is a `<span>` and has no die.

`.spycraft-chip--compact` is for a long label in a narrow column: xs capitals that wrap.

**`.spycraft-box`** is a boxed number:
- a 1.5px ink border, the 4px radius, the box fill;
- the box height, at least 2.4rem wide;
- bold figures trimmed to their capitals.

Box variants:
- `.spycraft-box--total`: a 2px border and 1.1rem figures.
- `.spycraft-box--temp`: a dashed border.
- `.spycraft-box--wide`: at least 7rem wide.
- `.spycraft-box--input`: a typed number fills the box. A `<select>` in a box fills it the same way.
- On the agent's record, boxes are squares (`.spycraft-record .spycraft-box`), and attribute scores are `.spycraft-box--score`.

**`.spycraft-pair`** butts a chip to its boxes as one piece:
- the corners where they meet are squared;
- a second box shares the first one's rule.

`.spycraft-pairs` lays pairs in a wrapping row.

The agent's record joins chips and boxes the same way inside its own rows (`.spycraft-sum`, `.spycraft-health` and the attribute table), with captions over the boxes (`.spycraft-cell`).

### Ticks

```html
<span class="spycraft-tick spycraft-tick--on"></span>
<label class="spycraft-tick-label"><input type="checkbox" name="system.moving"> <span>Moving</span></label>
```

**`.spycraft-tick`** is a square ink tick: 0.7rem, with a 1.5px border. `.spycraft-tick--on` fills it.

Every other checkbox is the system's lock-on (`styles/spycraft.css`): four corner brackets that close on a lit centre
when ticked, coloured by the `--spycraft-tick-*` tokens. Checkboxes in Classic tables are drawn as the same square
instead, like the printed sheet:
- the agent's tick tables and focus boxes;
- worksheet tables;
- `.spycraft-tick-label`.

**`.spycraft-tick-label`** is a tick and its label in a row. The box sits on the middle of the label's capitals.

**`.spycraft-tick-target`** is the label around a tick with no words of its own, in a table or a row of boxes: the
focuses' Known and Forte, the proficiencies, a site's Operational.

```html
<td><label class="spycraft-tick-target"><input type="checkbox" … aria-label="Blunt: Proficient"></label></td>
```

It is at least a target square, the tick drawn in its middle, and in a table it fills its cell, so a press anywhere in
the cell ticks it. Don't reach past a tick with its own `::before`: Chrome cuts a field's pseudo-element off short of
the square.

Every other checkbox and radio in the system takes its colours from three tokens in `styles/spycraft.css`:
`--spycraft-tick-bg` (the square), `--spycraft-tick-checked` (ticked) and `--spycraft-tick-mark` (the mark). Each theme
sets them at no specificity. A look or a panel gives its ticks other colours by setting the tokens on itself, as
`.spycraft-ops` does, never with a longer selector on the input.

### Buttons

A plain button in any of the system's windows or dialogs is a blue-grey plate (a faint blue fill, a slate edge, dark
words) in place of core's grey, the same as the agent file's paper buttons, and turns blue under the pointer. The dark
theme has its own blue-grey. The colours are six tokens in `styles/spycraft.css`, `--spycraft-button-bg`, `-edge`,
`-text` and their `-hover-` three, set at no specificity for each theme; the ops look sets them to its own plate, so the
terminal look's plain buttons are green. The rule that hands them to core's `--button-*` variables sits in the
`variables.spycraft` cascade layer, after core's themes, so core's transparent buttons (header controls, inline
controls) and any rule of a window's own still win. Disabled and `bright` buttons keep core's.

### Pill and tag

```html
<button type="button" class="spycraft-pill spycraft-catalog__chip" aria-pressed="true">Pistols</button>
<li class="spycraft-pill spycraft-tag spycraft-tag--good">Ready</li>
```

These are for every window, so they live in `spycraft.css`, written with `:where`. Foundry's styles sit in cascade layers, so a rule with no specificity still beats them, and a window's plain class rule beats it in turn.

**`.spycraft-pill`** is a round-ended chip, as a button or a label:
- an `inline-block`, never core's flex button, with core's button sizing, margin and fill reset;
- a 1px rule and fully round ends;
- one line, trimmed to its capitals inside `@supports`.

Each use sets only its padding and font size. **`[aria-pressed="true"]` is the on state**, and the only one: don't add a class for it. The same look marks a pressed `.spycraft-button--toggle`, a `.spycraft-button` that opts in, as the gear picker's and the Intel Phase's vote buttons do.

**`.spycraft-tag`** is a small outlined label. It's a button only where it does something, as a Subplot's standing does for the GC: core's button is then undone, and the tag keeps its padding and rule. `--muted` dashes and fades it; `--good` and `--bad` colour it. With `.spycraft-pill` it takes the round ends and the trim, as the Intel Phase's chips do.

**`.spycraft-plain-button`** is the same reset for a button drawn as nothing but its words, like a sortable column head, or as nothing but its icon, with `.spycraft-icon`.

**`.spycraft-link-button`**, with `.spycraft-plain-button`, is a name that opens its item's or actor's sheet. A button is always an inline block, so it cuts a long name short itself, with an ellipsis, and hangs from the line's top.

### Add bar

```html
<button type="button" class="spycraft-add-row" data-action="addEntry"><i class="fa-solid fa-plus" inert></i> Add a goal</button>
```

`.spycraft-add-row` is a quiet dashed bar under a list. It adds a row to the list.
- A block, not core's flex button, its line trimmed to the capitals and centred in core's button height. Signika's
  untrimmed line box puts the words a pixel or two high at some sizes. The icon is inline, so keep a space after it.
- Its hover is the tint.
- It's a `<button type="button">`, even when it switches tabs.
- Under a worksheet box's rows it is inset from the border.

### Ink column heads and ruled tables

- **Ink column heads.** Heads over the agent's grid tables (`.spycraft-grid-table`), a worksheet's ruled table (`.spycraft-worksheet__table`), the Members list and the builder's tables (`.spycraft-builder__table`) are ink, with paper capitals at 0.65rem.
  - On a worksheet they run on from the banner as one black block, and trim to their capitals.
- **Ruled rows.**
  - A worksheet row is `--spycraft-row-height` tall, ruled in 1px ink.
  - The panel's border stands for the outer rules.
  - Blank rows (`.spycraft-worksheet__blank`) fill a box out to its Rating.
- **Label tables.** `.spycraft-worksheet__labels` puts an ink label cell beside an underlined line: name, concept, headquarters.
- **Labelled lines.** Where the form prints a label in plain capitals with a line after it, the sheet does too, with no chip or box. The NPC record's Statistics and Wealth (`.spycraft-npc-record__lines`, p495) lay label and line columns in a grid, so a column's lines start level.
- **Fields.** A field on a rule, or in a box, has no box, fill or shadow of its own. It takes the tint on hover and focus, and number fields drop their spin buttons. The labelled lines' fields share this piece; a sheet's own stylesheet sets only their size.

### Warnings

`.spycraft-warnings` is a list with a red rule down its left and the faint fill, each line led by a warning icon.

### Portrait

```html
<header class="spycraft-header spycraft-worksheet__top">
	<img class="spycraft-header__img" src="…" alt="" data-action="editImage" data-edit="img"
		role="button" tabindex="0" aria-label="Change the portrait">
	<section class="spycraft-panel spycraft-worksheet__identity">…</section>
</header>
```

`.spycraft-header__img` is the actor's portrait, in its own column at the page's top left, with the top box beside it.
- A square of `--spycraft-portrait`, in a 1.5px ink border at the 4px radius, its top level with the box's.
- Each sheet sets `--spycraft-portrait` to its top box's height:
  - the agent's three top lines;
  - the NPC's identity box;
  - the organization's banner, name, concept and totals;
  - the vehicle's whole Vehicle box.
- On the worksheets, `.spycraft-worksheet__top` holds the row, and the box takes the rest of the width.
- It stays an `img` when it can be changed, since core's `editImage` action takes only an image. It's a button to the keyboard and a screen reader through its role, its Tab stop and its name, and Enter or Space presses it (`keyboardRail`, `actor-sheets.js`).

### Feat tree

```html
<button type="button" class="spycraft-feat-tree__node" data-feat-node data-action="pickFeatNode" data-state="locked"
	aria-pressed="false" aria-label="Armor Mastery: Prerequisites not met" aria-describedby="…-line-3"
	style="--spycraft-feat-col: 2; --spycraft-feat-row: 1">
	<span class="spycraft-feat-tree__words"><span class="spycraft-feat-tree__name-line">
		<i class="fa-solid fa-lock spycraft-feat-tree__state" inert></i><span class="spycraft-feat-tree__name">Armor Mastery</span></span>
		<span class="spycraft-feat-tree__gates" id="…-line-3"><span class="spycraft-hint--bad">BDB +3</span></span></span>
</button>
```

The builder's Feats step in its tree view (M164; `templates/apps/feat-tree.hbs`, `styles/feat-tree.css`).
- A tree's chains are bands, each a grid of fixed-width nodes (`--spycraft-feat-node-width`) placed by inline
  `--spycraft-feat-col` and `--spycraft-feat-row`. A band never scrolls sideways: a chain too wide for the column
  narrows its steps toward `--spycraft-feat-node-min` and wraps their names, so the tree grows taller. Only a window
  dragged narrower than the widest chain (three steps) scrolls, and then the whole tree. A band keeps 3px of padding for
  the focus ring.
- A node is a pill (`border-radius: 999px`), with more padding on the sides than above so the words keep clear of
  its round ends. It is a button: a state icon (taken, available, can't tell, locked: each its own icon, so colour isn't the only
  sign) beside the name, centred on its words, and under the name its other prerequisites in `--spycraft-muted`, each
  unmet one `.spycraft-hint--bad`, starting where the name does. Its accessible name is the name and state, and the
  requirements line describes it.
- Taken has the good colour's border on a light tint of it, selected (`aria-pressed`) the selected colour's border
  at twice the weight, drawn inside, and a stub from another tree a dashed border on `--spycraft-faint`. Available is
  an open ring (`fa-regular`), so the eye goes to what's taken and what's locked.
- Bands draw no box of their own; the space between them groups them. They wrap side by side where they fit.
- A band whose feats share a chain (`bandChain`) is labelled with it once, in small capitals, and its feats show
  only their step ("Basics", "Mastery"); the full name stays in `data-name` and the accessible name.
- Nodes are as wide as their words, between `--spycraft-feat-node-min` and `--spycraft-feat-node-width`.
- A feat an open bonus pick can take carries a Bonus tag beside its name, ink on a tint of `--spycraft-selected`; its
  tree's tab carries a dot in that colour, and both say so in words to a screen reader.
- The detail panel is sections parted by rules: the head (name, tree and state, the buttons), then Needs, Rests on
  and Opens under small capitals, each mark in a column of its own, then the description.
- Connectors are smooth S-curves in an inert SVG behind the nodes, 1.5px of `--spycraft-rule`, dashed for an "or",
  2px of `--spycraft-good` from a feat taken, and faded into a feat still locked. A trace fades what's
  off the path to 45% and draws the path in `--spycraft-selected`. A filter fades a node the same way and never hides
  it. Both only fade, so neither needs the Motion gate.
- The tabs are the Catalog Browser's (`spycraft-catalog__source`). The detail panel sits beside the tree and drops
  under it below 44rem (a container query).
- The feat tree window (M165, `.spycraft-feat-tree-app`) takes the builder's tokens from `classic.css`. Its body has no
  padding; one scroller runs to the window's foot and right edge and pads itself, 3px on the right. A line over the tree
  names the agent and the feats taken, with the drag hint at its far end. With no agent the tree is plain
  (`.spycraft-feat-tree--plain`): no state icons, so the lines under a name start with it, and the panel's terms take a
  bare `fa-angle-right` mark. The panel's one button is "Add to {name}"; when there's none to offer, a hint says why.
- Its ways in: a bare `fa-sitemap` icon button in each agent sheet's Feats heading, a Tree button beside the Catalog
  Browser's search box (the Clear button's class, so the field's height), and a bare link button with its icon under a
  feat sheet's prerequisites.

## Keyboard and focus

Every control on a Classic sheet can be reached with Tab and pressed with Enter or Space. `tests/templates.test.js` ("Classic controls") holds the line over the Classic templates.

- **An action is a `<button type="button">`,** or an `<a href>` where it truly goes somewhere. Never an `<a>` without `href`, a `span` or a cell: none of them takes focus or a key.
  - The type matters: a button in the sheet's form submits it otherwise.
  - The look comes from a piece: `.spycraft-plain-button` with `.spycraft-icon` or `.spycraft-link-button`, a chip, a tag, an add bar.
  - The two exceptions are keyboard widgets that say so with a role and a Tab stop: a tab on the rail, and the portrait.
- **A control drawn as an icon alone has an `aria-label`,** the same words as its tooltip, from `languages/en.json`.
- **One focus ring,** in `classic.css` under Focus: 2px of `--spycraft-focus`, 1px clear of the control, shown only for the keyboard (`:focus-visible`).
  - It rings every piece: a chip, an icon, a name, a tick, an add bar, a pill, a tab on the rail, the portrait.
  - A field draws it 2px inside its edge, since a field fills its box or stands on its rule. It keeps its hover tint, so focus and hover differ.
  - On an ink banner or an ink head the ring is paper.
  - Don't give a piece a focus look of its own. A hover look that also marks focus may stay beside the ring, as the rail's tabs and the add bar do.
  - Nothing may cut the ring off. The open tab scrolls, so it clips: it reaches 3px past its left edge and takes the
    3px back as padding, and `scroll-padding` keeps a control Tab scrolls to 3px clear of the edge. Core clips every
    table; Classic's tables clip with a 3px `overflow-clip-margin` instead. A box of your own that clips does the same.
- **Tab must move on from every stop.** Core's keybindings treat only a field or a form's button as holding focus
  (`KeyboardManager#hasFocus`). On anything else, such as a rail tab, the portrait or a `summary`, its Tab binding
  (`cycleView`) takes the key, and focus is stuck. `RailSheetMixin` marks whatever takes focus on a sheet
  `data-keyboard-focus` (`claimKeyboard`), so a Classic sheet needn't think about it. A window without the mixin must.
- **The tab rail is a tab list** (`tab-rail.hbs`). Only the open tab is a Tab stop. The arrow keys, Home and End open the next tab, the one before, the first or the last, and `aria-selected` marks the open one (`RailSheetMixin`, `actor-sheets.js`).
- **Tab order is reading order.** It follows the markup, so a tab's markup runs in the printed sheet's order. Never set a positive `tabindex`.

## Hover hints

A hint (`data-tooltip`) explains a title, so it shows over the title's words, not over a whole row.

- **Put the hint on the title's words,** never on a `tr`, an `li` row, a `section`, a `summary` or a list. A field's
  label puts it on its words (a `span`), not on the `label` that also holds the box or tick. A row's name that fills the
  row to roll puts it on a `span` inside the button (`.spycraft-list__name-text`). `tests/templates.test.js` ("Hover
  hints") holds the line.
- **A box that's its own title may carry it whole:** a button with an edge or a fill, a chip, a pill, a tag, a tile, an
  icon.
- **Elsewhere the hint waits for the words.** A column head, a caption stretched across a grid cell or a line of text set
  as a block is wider than its words. `module/apps/hint-reach.js` opens such a hint only while the pointer is over its
  words or icons, so markup needn't shrink to fit. `tests/foundry/hints.smoke.js` checks it with the real mouse.

## Targets

Everything pressed on a Classic sheet takes the press over at least a `--spycraft-target` square (24px, WCAG 2.2),
however small it's drawn. What's drawn keeps its size, so nothing on the sheet moves; the rest is a box drawn nowhere
(`classic.css`, Targets).

- **A small button** (an icon, a skill's name, a toggle) reaches out to the square with its `::before`.
- **A name that opens its sheet** (`.spycraft-link-button`) clips its words, and would clip a `::before`, so it takes
  padding above and below and gives it back as negative margin.
- **A tick** is pressed over its label: `.spycraft-tick-label` with its words, `.spycraft-tick-target` without. Every
  label holding a tick is at least the square tall.
- **A field and a `summary`** are at least the square tall. A field in a banner's box is reached through the box's label.
- **Nothing pressable inside a `summary`.** A summary is a button itself. A feat's row, whose name opens the feat and
  which has Edit and Delete, lies over its fold from outside, in the same grid cell; the summary holds the feat's name
  for a screen reader and a hidden copy of the row for its height (`feats.hbs`, `.spycraft-feat__over`).
- **Rows of targets stand at least the square apart,** so their squares meet without overlapping. A thin bar whose
  button reaches past it doesn't clip (the Contact bars).

`a11y.smoke.js` measures what a press really lands in: from a control's middle out to each side, as far as the
page's hit test still answers with the control or its label (`pressBox`, `a11y-audit.js`). So a `::before` counts, and
a neighbour laid over a control takes its share back. It fails on a control under the square (`expectReadable`).

## Contrast

Every word holds 4.5:1 against what's really under it, 3:1 when large (24px, or 18.66px bold), in both themes,
opacity resolved. Fade words with `--spycraft-soft` or `--spycraft-muted`; a field's placeholder takes `--spycraft-muted`
too. `--spycraft-bad` is core's error red, lightened in the dark theme (`spycraft.css`), where core's own falls to 3.5:1.
`a11y.smoke.js` fails on a word under its ratio (`expectReadable`).

## Layout

- Panels stack with `--spycraft-panel-gap` between them.
- The agent's record lays out as a named grid. It drops its third column below 60rem (`@container`).
- Window sizes. A window opens at its width in `DEFAULT_OPTIONS` and can't be dragged under its minimum, a CSS
  `min-width` and `min-height` on its window class (`agent-sheet.css`, and `classic-worksheet.css` under Window sizes).
  Core and the rail's clamp (`actor-sheets.js`) read them from the CSS. The minimum is the narrowest width at which
  nothing clips or spills on any tab, locked or in edit mode; the height keeps the tab rail beside the window.

  | Window | Opens at | Minimum |
  |---|---|---|
  | Agent | 1240px | 740 × 300px: under it the Front's record, in two columns, clips |
  | Gear Picks | 600px | 360 × 200px |
  | NPC | 760px | 420 × 320px: under it the Build tab's Equipment table clips |
  | Organization | 760px | 420 × 260px: under it the top box clips |
  | Vehicle | 640px | 440 × 220px: under it the Vehicle box clips |

  A narrower window gets more lines, never a sideways scroll: the NPC record's Statistics fold to two pairs a line
  below 44rem (46rem in edit mode, where each holds a grade picker), the vehicle's Vehicle box drops under the portrait
  in edit mode below 37rem, and the agent's Wealth row wraps a pair rather than cut its labels short. A value longer
  than its field, and a weapon's or armor's name the record cuts short, are content, not layout.
  `classic-style.test.js` holds each minimum under its opening width, and the layout batch draws every tab of every
  window at its minimum ("the Classic windows at their minimum widths").

- The worksheets' boxes keep their full height and the tab scrolls, so a short window never clips a box's rows.
- Rows laid out across use `gap`, never margins.
- A field and the controls beside it in a row stand one height: a button, chip or select on a text field's line is
  the field's height, within 1px. Size both from one custom property; trim the control's words to their capitals so
  they stay in its middle. The layout audit's `field` check measures it.
- A window's scrolling part with nothing below it (an open tab, a rail, a form) runs to the window's bottom edge: the
  window's body has no bottom padding, and the scroller pads its own foot, so what scrolls isn't cut off a strip above
  the edge. Beside a part that keeps the foot, reach into it with a negative margin and pad it back. The layout audit's
  `foot` check measures it.
- A footer ruled across its top meets the scroller above it: the rule stands on the scroller's bottom edge, so what
  scrolls is cut off at the rule, not a strip of blank window above it. Take back the window's gap with a negative
  margin on the footer and keep the footer's own top padding (the campaign qualities window). The layout audit's
  `seam` check measures it.
- A panel's direct children have no block margin of their own, so its gap alone spaces them. A class rule can still give one a margin.
- Fields never touch: a boxed field or control with another under it stands at least 2px above it, the record's
  thinnest hairline. Core spaces a dialog's own children and gives a form group no margin, so a dialog template that
  wraps its parts in one root stacks them with the check dialogs' 0.35rem gap (`spycraft.css`, in `:where()`, so a
  dialog's own layout wins). The layout audit's `stack` check measures it, and the layout batch draws every dialog
  template.
- A scroller never scrolls sideways. A box set to scroll up and down scrolls sideways too, and counts its end padding
  after its rows, so anything past its content box on the right draws a sideways scrollbar. That includes words wider
  than their box, a button's press square (its `::before`), and a fold's turned caret. Give a fold's caret a square box
  and its summary `0.2em` of end padding, so it stays inside while it turns (`rolls.css`, `combat-rounds.css`). Don't
  scroll a `fieldset`: Chrome lays out its rows without room for its scrollbar. Scroll a `div` inside it instead. The
  layout audit's `sideways` check measures it.
- No rule hangs over a heading. Rows ruled underneath go between rows: a list that ends its section clears its last
  row's rule (`:last-child`), with `border-bottom-color: transparent` so the row keeps its height. Rows laid out in
  columns (the Settings page's two, a grid of as many as fit) can't be picked out in CSS; mark the container
  `data-ruled-columns` in its template, and `module/apps/rule-ends.js` marks each part with nothing under it in its
  column `data-rule-end`; clear that. The layout audit's `hang` check measures it, dotted rules (the ops look's rows)
  included.
- A list the system lays out takes `.spycraft-list`: no bullets, and no framework margin under its entries. Lists in rich text (descriptions, journals, briefings) never carry it and keep their margins.

## Motion

Nothing on a Classic sheet slides or turns for someone whose system asks for less motion. A transition that moves
something (a transform, a rotate, a margin, a size) sits under `@media (prefers-reduced-motion: no-preference)`: the
arrows that open a class's abilities and a `details`, and the edit switch's thumb. A fade of colour or opacity moves
nothing and stays: the rail's tabs, the tab's scrollbar, the edit switch's track and glyph. `classic-style.test.js`
fails on a moving transition or an animation outside the gate. The Briefing animation setting (`applyOpsMotion`) is
the ops look's and doesn't reach the sheets.

## Edit mode

Both families take the title bar's edit switch (`addEditToggle`, `actor-sheets.js`). It sets `spycraft-editing` on the window.

- **The agent sheet** hides edit-only controls with CSS:
  - controls are marked `.spycraft-edit-only`;
  - its fields stay live in play.
- **The worksheets** re-render through `EditModeMixin` (`module/sheets/edit-mode.js`):
  - templates branch on `editMode`, showing fields when unlocked and text when locked;
  - only what changes in play stays live when locked.

A new worksheet uses `EditModeMixin`.

## Checklist for a new Classic sheet

1. Give the window `spycraft-classic`, its family's class and its own class.
2. Build it from the pieces above. Add a piece to `classic.css`, and to this guide, only when no existing one fits.
3. Put the sheet's layout in its family's file, under its own class. Adjust pieces only in context: sizes, widths, margins.
4. Use tokens for colours, borders, radii and heights, and the scales for sizes, gaps and weights. Fade words with
   `--spycraft-soft` or `--spycraft-muted`, never opacity.
5. Run `npm test` and `npm run lint`.
6. Add the sheet to `tests/foundry/layout.smoke.js` and run `npm run smoke -- --batch layout`. The batch measures chips, tick rows, icon rows, rows of entries and the controls beside a field at 1× (`tests/foundry/layout-audit.js`).
   - No chip or row of entries may sit more than 1px off its middle, and no control beside a field may stand more than 1px off its height.
   - No tick row or icon row may be more than 1.5px off.
   - Then run the `text-centring` audit at 1.25× and 1.5× on the new markup.
7. Run the sheet's smoke batch. The worksheets' smoke tests check chips and boxes stand level (`expectPairsLevel`, `tests/foundry/helpers.js`).
8. Give the window a minimum size (Layout, Window sizes): find the narrowest width at which nothing clips on any tab
   in either mode, set it on the window's class, and add the window to the layout batch's minimum-width test and to
   `classic-style.test.js`'s list. Gate any transition that moves something (Motion).
