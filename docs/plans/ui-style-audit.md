# Build briefs: the Classic sheets' UI audit (2026-11-21)

A design review of the Classic sheets' markup and CSS, and the work that follows from it. Each brief below can be
handed to a build agent on its own. They are numbered C1–C5 here; Alex assigns milestone numbers in
`docs/ROADMAP.md`.

**Scope: the Classic look only.** That is the agent sheet, its Gear Picks window, and the NPC, organization and
vehicle worksheets. The Modern sheets are ignored. The ops look and the windows with no written look are parked
under "Not in this plan".

**The review read source only.** Foundry wasn't installed where it ran, so nothing was rendered. Counts are greps
and exact. They cover:
- **CSS:** `classic.css`, `agent-sheet.css`, `agent-sheet-sections.css`, `classic-sheet.css`,
  `classic-worksheet.css` and `sheet-extras.css`;
- **Templates:** the 74 under `templates/actor/` outside `agent/modern/` and `gm-toolkit/`, plus
  `apps/gear-picks.hbs`.

Claims about contrast, focus rings and target sizes are read from the CSS and still need measuring: that is C1.

## What the review found

### Is the Classic style used on every Classic sheet? Mostly

The pieces are: `classic-style.test.js` holds colours to tokens and pieces to one definition, and the five windows
build from them. The scales under the pieces drift.

- **Type has no scale.** 28 distinct `font-size` values over 85 declarations. Neighbours that differ by a hair:
  0.6, 0.61, 0.65, 0.68, 0.7, 0.73, 0.75, 0.77rem; 0.85, 0.87, 0.9, 0.95rem. One is in pixels (`8px`).
- **Spacing has no scale.** 34 distinct `gap` values.
- **Radii are half tokens.** `--spycraft-radius` and `--spycraft-chip-radius` are used 5 times; literal radii 18.
- **Weight is said three ways:** `bold` (29), `800` (7), `900` (1).
- **Muted is said seven ways:** `opacity` at 0.4, 0.5, 0.6, 0.7, 0.75, 0.8 and 0.85, over 18 declarations.

### Does it follow good practice? In craft, yes; in accessibility, not yet

What is strong, and must be kept:
- ink and paper as tokens that follow Foundry's theme, so the dark theme needs no rule of its own;
- words centred on their capitals, measured by `layout-audit.js`;
- sizes taken from the printed sheet, with the page cited;
- one tick, one chip, one box, each drawn once.

What falls short:

1. **Keyboard.** 56 controls are `<a data-action>`; 3 have an `href`, `role` or `tabindex`. The other 53 can't be
   reached with Tab or pressed with Enter.
2. **Focus.** `classic.css` rings the rolling chip, the ticks and the add bar. `agent-sheet-sections.css`,
   `classic-sheet.css`, `classic-worksheet.css` and `sheet-extras.css` have no focus rule at all. A field on a rule
   shows focus only as the 6% tint, the same as hover.
3. **Small type.** 23 declarations are under 12px, and 15 of them under 11px, down to 0.575rem (9.2px) and `8px`.
   One `clamp` bottoms out at 0.55rem. The book's sizes are for paper at arm's length.
4. **Low contrast by opacity.** Captions are 0.6rem at 0.8 opacity. Opacity on the smallest text is the likeliest
   place to fall under 4.5:1, and more so in the dark theme.
5. **Small targets.** A tick is 0.7rem (11px). `.spycraft-icon` has 0.25rem of padding at the side and none above.
   WCAG 2.2 asks 24px.
6. **Unnamed icon controls.** Of 25 `a.spycraft-icon`, all have a tooltip, but 15 have no `aria-label`.
7. **Weak affordance.** A chip that rolls and a chip that only labels look the same until hovered, when one fades
   to 0.85. There is no hover on touch.
8. **Ungated motion.** The agent sheet has 8 transitions (`agent-sheet.css`, `agent-sheet-sections.css`), 250ms
   slides among them, and none honours reduced motion.
9. **Narrow windows.** The agent's record and the NPC record have container queries. The organization and vehicle
   worksheets, the agent's Back and Gear Picks have none.

## Decided

- **The Modern sheets are out of scope.** Don't fix a finding that shows only on a Modern sheet. Some templates
  serve both (`npc/build.hbs`, `npc/combat.hbs`, `organization/members.hbs` and others): change them for Classic,
  and keep the Modern sheets' smoke batches passing, no more.
- **The type floor.** Nothing under 0.6875rem (11px). Nothing under 0.75rem (12px) that a player must read to play:
  a label, a caption naming a box, a column head, a value. Only repeated furniture may sit between the two, such as
  a "/" between boxes or a unit after a number. The record's boxes keep the book's proportions; its captions grow.

## How to work a brief

Read first: `CLAUDE.md`, `docs/design/classic-style.md`, `docs/testing.md`.

- Change no rules code, data model or pack. These briefs touch `styles/`, `templates/`, `tests/`,
  `docs/design/classic-style.md` and, for C3 only, the sheets' action wiring.
- After any markup or CSS change: `npm test`, `npm run lint`, `npm run smoke -- --batch layout`, and the sheet's
  own batch. Fix every layout finding; raise no limit. New or resized chips and buttons also get the
  `text-centring` audit at 1.25× and 1.5×.
- Never weaken `classic-style.test.js`. A brief that changes a rule changes the guide and the test together.
- A visual change needs before and after screenshots of each sheet touched, in both Foundry themes, in the brief's
  report. Rerun `npm run wiki:shots` when a sheet in `wiki/shots.json` changes.
- One brief, one branch, one commit per sheet. Report what was measured, not what was intended.

## C1. Measure the rendered sheets

Nothing after this is trustworthy without it. No fixes in this brief.

**Status: done (2026-11-21).** The batch runs in Foundry over 58 views, and the write-up is
`docs/design/classic-audit-2026-11.md`. Its first run found a real keyboard bug: core's Tab keybinding trapped focus
on the rail. That is fixed under C3 below. `axe-core` wasn't used: it doesn't resolve opacity, and it would have to be
served into the sandbox.

- **Build** `tests/foundry/a11y-audit.js` beside `layout-audit.js`, and an `a11y` smoke batch. It opens each
  Classic sheet with real content, on every tab, locked and in edit mode, in both themes: the agent's Front and
  Back, Gear Picks, the NPC's tabs, the organization's and the vehicle's. Use a premade agent and the sample NPCs,
  as the layout batch does. For each, record:
  - contrast of every text node against its real background, with opacity resolved (`axe-core` may be used; pin it
    as a dev dependency);
  - computed font size of every text node, flagging any under 12px and under 11px;
  - every element with `data-action` or a click handler: whether it takes focus, whether Enter or Space presses it,
    whether a focus ring is drawn (computed outline and box-shadow, focused and not), its box in pixels, and its
    accessible name;
  - every field: whether its focused look differs from its hovered look.
- **Screenshot** each at its opening size (agent 1240px, NPC and organization 760px, vehicle 640px), at its
  narrowest usable width, and with the browser at 1366×768, both themes, into `.smoke/ui-audit/`.
- **Write** `docs/design/classic-audit-2026-11.md`: a table per sheet of counts by finding, the twenty worst cases
  with their screenshots' file names, and a correction of any count in this document that rendering disproves.
- **Done when** the batch runs clean as a report (it fails nothing yet) and the write-up covers every sheet and tab.

## C2. One set of scales

Do after C1, so the type scale starts from measured sizes.

**Status: done (2026-11-21).** The scales are tokens in `classic.css`, written up in the guide (Tokens, Type), and
`classic-style.test.js` fails on a raw size, gap, radius or weight, or on opacity on text, in any Classic rule of the
six stylesheets. What was decided along the way:
- **What counts as Classic.** A rule whose every selector starts in a Classic window: `.spycraft-classic`, the agent's
  and worksheets' classes, `.spycraft-agent` and `.spycraft-builder`. Rules for every window (`.spycraft …`) and the GC
  Toolkit's rules in `sheet-extras.css` are left alone, so the GC Toolkit's raw values, the summary arrow's
  Font Awesome 900 and the edit switch's `8px` stay. The scale tokens sit with the ink tokens, on the agent, builder
  and Classic windows, so both agent sheets can use them.
- **Sizes under the floor were not raised here.** C4 expects the record's 0.575rem captions and the rest still in
  place, and raising them is C4's work (the attribute table's heads break). Each is an exception in the test
  (`OFF_SCALE`), saying "C4". C4 is done when none is left.
- **Type: eight steps,** 2xs 0.6875, xs 0.75, sm 0.85, md 0.95, base 1, lg 1.1, xl 1.35, 2xl 1.5rem. Mapped: 0.7, 0.73
  and 0.77 to xs; 0.8 to sm (the NPC's grade picker to xs, to keep a line of four); 0.935 (a large banner's count) to
  md; 1.3 to its book formula. The record's book sizes are `calc(h * var(--spycraft-book-pt))` with the page cited,
  within 0.2px of the old literals.
- **Spacing: six steps,** xs 0.2, sm 0.35, md 0.5, lg 0.75, xl 1, 2xl 1.5rem. Snapped: 0.15 and 0.25 to xs; 0.3 and
  0.4 to sm; 0.45 and 0.6 to md; 0.9 and 1.25 to xl. Hairline gaps of 1–4px stay in pixels. The sum chip's negative
  margin and the agent portrait's height follow their gaps' tokens.
- **Radii:** every 3px is the chip radius. **Weights:** bold and heavy (800); Signika has no face over 700.
- **Muted:** `--spycraft-soft` (80%) and `--spycraft-muted` (70%) of `currentColor`, so they work on ink banners too.
  Opacity 0.8 and 0.75 became soft, 0.7, 0.6 and 0.5 muted, never fainter. A Classic window also fades spycraft.css's
  `.spycraft-muted`, `.spycraft-placeholder`, `.spycraft-hint`, `.spycraft-stat__label`, `.spycraft-stat__of` and plain
  table heads by colour.
- **The add bar is now a trimmed block.** At xs, Chromium's rounding of Signika's untrimmed line put its words 1.9px
  high (0.2px at 0.73rem), and the layout batch failed on every sheet. Trimmed to its capitals: −0.4px at 1×, 1.25× and
  1.5× (the `text-centring` audit, outside Foundry with Foundry's CSS).

Checked in Foundry (2026-11-21): `npm test`, lint, the layout batch (21 of 21), the `a11y` batch, and `classic-sheet`,
`npc`, `org`, `vehicles`, `m121-vehicles`, `gm-toolkit`, `documents`, `builder` and `builder-review` all pass. The
`a11y` counts against C1's:
- **Text faded by opacity:** 0 on every sheet (agent 250, NPC 60–61, organization 11, vehicle 10, Gear Picks 7).
- **Contrast:** the light theme's 11 on the agent and 2 on the NPC are gone, with the unreached contacts and the
  placeholders. Left: the NPC's conditions search placeholder and the vehicle's red warning, dark theme only (C4).
- **Under 12px:** agent 523 to 505, NPC 41–42 to 37–38, vehicle 24 to 21: the tick labels, contact grades and
  qualities reached xs. Under 11px: agent 177 to 173.

Screenshots: `.smoke/ui-audit-preC2/` against `.smoke/ui-audit/`, with changed pixels marked in `.smoke/c2-diff/`. The
sheets match apart from the snapping above: the agent's header lines and sums 1–3px apart, the Back's columns 2px
closer, larger tick labels, contact grades and add bars, the NPC's statistics rows 0.8px apart, and faded words a
little darker. The tick labels' growth was measured by the layout batch at 1× only: the `text-centring` audit doesn't
count a checkbox as an icon.

- **Type scale.** Add tokens to `classic.css` beside the others. Propose the steps from the 28 values in use and
  show the mapping in the report; expect about eight. The lowest step is 0.6875rem, and the next 0.75rem. Sizes the
  book gives for the agent's record stay as their formula (*h* × 2.1 / 18 / 0.67rem), with the page cited, where
  the result is at or over the floor; under it, the size snaps up to the floor and the comment says so.
- **Spacing scale.** Propose six steps from the 34 gaps, and use them for `gap`, and for padding where a value
  matches a step.
- **Radii.** Replace the 18 literals with `--spycraft-radius` or `--spycraft-chip-radius`. A third radius, if one
  is truly needed, is a new token in the guide's table.
- **Weights.** `--spycraft-weight-bold` and `--spycraft-weight-heavy` (800). Drop the lone 900 unless the
  screenshot shows it earns its place.
- **Muted.** Two levels, as colours, not opacity: `color-mix(in srgb, var(--spycraft-ink) N%, transparent)`.
  Choose the two values from C1's contrast numbers so both pass 4.5:1 on paper and on the box fill, in both themes.
  Opacity stays only where a whole control fades (hover, disabled).
- **Replace** every literal with its token, one stylesheet per commit. A value that maps to no step is snapped to
  the nearest (say which, with a screenshot) or kept with a comment giving its reason.
- **Guide and test.** Add the scales to the guide's Tokens and Type tables. Extend `classic-style.test.js`: the
  six Classic stylesheets write no raw `font-size`, `gap`, `border-radius` or `font-weight` number, and no
  `opacity` on text, but for an allow-list where each entry gives its reason.
- **Done when** the test passes, the layout batch is clean, and no sheet's screenshot differs by more than the
  snapping the report lists.

## C3. Keyboard, names and focus

Independent of C2; needs C1's list.

**Status: built from the review's list, not yet run in Foundry.** C1 hasn't run, so the review's greps stood in for
its list. Done:
- The 54 bare `<a data-action>` on the Classic templates are `<button type="button">`: icons as
  `.spycraft-plain-button.spycraft-icon`, names as the new `.spycraft-link-button`, a Subplot's tags as button tags
  (the GC's toggle with `aria-pressed` and a fixed name), the NPC's gear bar as an add bar. The scope is the
  review's 74 templates, less the Modern vehicle sheet's.
- The portraits stay `img`, since core's `editImage` takes only an image, with `role="button"`, a Tab stop and a
  name. `RailSheetMixin` presses them with Enter or Space.
- Every icon-only control has an `aria-label`, its tooltip's words.
- One ring in `classic.css` (Focus) with `--spycraft-focus`. A field draws it 2px inside its edge instead of 1px
  outside, so a box or rule can't cut it off. The chip's and ticks' own focus looks are gone.
- The tab rail is a tab list: `aria-selected`, the open tab the one Tab stop, the arrow keys, Home and End.
- `tests/templates.test.js` ("Classic controls") fails on an action off a button, a button without a type, or an
  icon-only control without a name. `a11y.smoke.js` fails on an action that takes no focus and a stop with no ring
  or a cut-off ring (`expectKeyboard`); `ringClipped` no longer counts an inset ring as reaching outside.

Checked in Foundry (2026-11-21):
- The layout batch, the `a11y` batch and the sheets' own batches pass: `classic-sheet`, `npc`, `org`, `vehicles`,
  `m121-vehicles`, `gm-toolkit` and `documents`. One org test still looked for the subsidiary's old `a`, and now
  looks for its button.
- **Tab was stuck on the rail on every sheet,** and on a `summary`. Core's `cycleView` keybinding takes Tab from
  anything but a field or a form's button. `RailSheetMixin` now marks what takes focus `data-keyboard-focus`
  (`claimKeyboard`), and the batch fails on a trap.
- **Rings were cut off** by the scrolling tab and by tables, which core clips. Fixed in `classic.css` (Focus) with
  3px of room, and the guide says how.
- The rail's arrow keys, Home and End, and Enter and Space on the portrait were pressed with real keys, in their own
  test in the `a11y` batch.
- Tab order was read on the agent's Front and Back against the printed sheet (the write-up, "Keyboard order"). It
  follows the page.
- Before and after screenshots in both themes, against `cdbfb51f`: the sheets match apart from content (the
  write-up, "Before and after C3").

Not done: filling in and rolling a whole sheet without a mouse, by hand. The batch reaches and rings every control,
and presses the rail and the portrait, but no one has played a sheet by keyboard alone.

- **Every action control is a `<button type="button">`,** or an `<a href>` where it navigates. Convert the 53 bare
  anchors, using `.spycraft-plain-button` or `.spycraft-icon` for the look so nothing moves. Check each action
  still fires: ApplicationV2 reads `data-action` from any element, but a button in a form submits unless it has
  `type="button"`. The 11 actions on a `span`, `img`, `li` or the like across the templates get the same treatment
  where they are on a Classic sheet (the portrait's `editImage` among them).
- **Every icon-only control has an `aria-label`** matching its tooltip, localized in `languages/en.json`. 15 lack
  one.
- **One focus ring,** defined once in `classic.css` as a `:focus-visible` rule over every interactive Classic
  piece: chip button, icon, tick, add bar, pill, tab on the rail, portrait, field. A new token,
  `--spycraft-focus`, in ink; 2px, offset 1px, and never clipped by a panel or a banner. On an ink banner the ring
  is paper. A field on a rule keeps its tint and gains the ring, so focus and hover differ.
- **Tab order** follows the printed sheet's reading order on each tab. The tab rail takes arrow keys and
  `aria-selected`.
- **Test.** Extend `tests/templates.test.js` for the Classic templates: no `data-action` on an `<a>` without
  `href`; no icon-only control without a name. Make C1's batch fail on an action control that can't be focused or
  shows no ring.
- **Done when** each sheet can be filled in and rolled from end to end without a mouse; say which were tried by
  hand.

## C4. Reading and pressing

Do after C2.

**Status: done (2026-11-21).** The `a11y` batch reports no size, contrast or target finding on any of the 58 views, and
now fails on one (`expectReadable`; seen to fail with the captions put back). The write-up's "After C4" has the counts
and what moved. Done:
- **Type.** Every size under the floor is xs, and `OFF_SCALE` holds no size. The book sizes that came out under 12px
  (3.3, 3.5 and 4.2pt) are xs, with the comment saying so; the test now holds a book size to xs, and takes a floored
  `max()` or `clamp()` of steps. A muted note is never under xs. Wealth's labels clamp from xs to sm. The `8px` stays:
  it is the edit switch's lock glyph, in core's window header, not words.
- **What didn't fit,** as the brief guessed and one more: the attribute heads say "Mod" and "Temp mod"; the check
  bonuses' captions say "Level" and "Int" (two lines ran Request's captions into Knowledge's boxes); "Total Current"
  and "Threshold Current" over the health boxes ran together and now keep a space. The whole words are tooltips and
  screen-reader text. The weapon, armor and skills heads fit at 12px without a second line.
- **Contrast.** The NPC's search placeholder and the vehicle's red warning, both dark-only: placeholders take
  `--spycraft-muted`, and `--spycraft-bad` is lightened in the dark theme. `--spycraft-temp-band` holds in both.
- **Targets.** `--spycraft-target` (24px) and a Targets section in `classic.css`: small buttons reach out with a
  `::before`, link buttons with padding given back as margin, ticks without words sit in a `.spycraft-tick-target`
  label, fields and summaries are 24px tall, and a banner's box holding a field is a label (the NPC's Wealth grade
  became one). The audit measures a press with the hit test (`pressBox`), so these count and overlaps don't.
- The layout batch, `classic-sheet`, `npc`, `org`, `vehicles`, `m121-vehicles`, `gm-toolkit`, `documents`, `builder` and
  `builder-review` pass, but for `npc`'s known feral-NPC failure. The `text-centring` audit ran in Foundry at 1, 1.25
  and 1.5 over every tab: worst 0.5px. The wiki's five Classic screenshots were taken again.

- **Affordance,** with Alex's yes: a small die in the top-right corner of every chip that rolls, in the chip's padding
  over the capitals, so no label reflows (a die after the words, tried first, wrapped "Fortitude"). Only the agent
  record's chips roll today. In the guide's Chip section.
- **A feat's row was its `summary`,** holding the name that opens the feat and its Edit and Delete, so a screen reader
  heard one button, "Lane Dancer Chase Edit Delete", with buttons inside it. With Alex's choice the real row now lies
  over the fold from outside it, in the same grid cell, and the summary holds the name for a screen reader and a hidden
  copy of the row for its height. It looks and works as before: the name opens the feat, a press elsewhere folds it.
  `classic-sheet.smoke.js` tests it.

Not done: on the two-line check chips (Knowledge, Request, Gear) the die sits close after the first line's last letter.

- **Type floor.** Apply the floor through C2's scale. On the agent's record, captions (0.575rem), heads (0.61rem)
  and compact chips (0.6rem) grow to 0.75rem, so re-measure every row they sit in. Where a caption no longer fits
  over its box, shorten the caption's words first, widen the column second, and never shrink below the floor. The
  `8px` rule and the `clamp` that reaches 0.55rem go too. A trial drawing of the record's rows from the real
  stylesheets, outside Foundry, found this much; check each in Foundry:
  - **The attribute table's head breaks.** Its boxes are 33.6px wide, and "MODIFIER" is 43px today and 57px at
    0.75rem, so "Score", "Modifier", "Temp score" and "Temp modifier" run into each other. Reword to "Mod" and
    "Temp mod" in `languages/en.json` (the saves table already says "Attr mod"), keeping the full words in the
    tooltip and for screen readers.
  - **The saves, base attacks and action dice only grow.** Their two-line captions still fit; each block is
    about 6px taller, and the Front about 19px in all.
  - **`--spycraft-attribute-head` is written out from 0.575rem** (`agent-sheet.css`, at `.spycraft-record__top`).
    Derive it from the caption's token, or Vitality and the rows beside the attributes drift off their lines.
  - **The weapon, armor, vehicle and skills heads are about 23–25% wider** ("Defense penalty" 87px to 108px,
    "Attribute mod" 75px to 94px). Whether they fit wasn't drawn. Where one doesn't, give the head two lines
    before abbreviating it.
- **Contrast.** Every text against its background at 4.5:1, and 3:1 for 18px bold and for a box's or tick's edge,
  in both themes. Fix by C2's muted levels, not case by case. Check `--spycraft-temp-band` (`#939598`) under the
  temporary boxes' figures in both themes.
- **Targets.** Every control's pressable box is at least 24px square. Enlarge with padding or a `::before` hit
  area, so the drawn tick and icon keep their size and the layout audit's measurements don't move. Ticks packed in
  a table (the tick tables, the focus boxes) may share edges but not overlap.
- **Affordance.** A chip or name that rolls is told from one that doesn't, at rest. Propose one mark, show it on
  the agent's Front in both themes, and get Alex's yes before applying it across the sheets. Add it to the guide's
  Chip section.
- **Done when** C1's batch reports no contrast, size or target finding on a Classic sheet, and now fails on a new
  one.

## C5. Motion and narrow windows

Small. Independent of C2–C4; needs C1's screenshots.

**Status: done (2026-11-21).** In the guide (Layout, window sizes; Motion) and the write-up's "After C5". Done:
- **Motion.** The three moving transitions (the abilities toggle's and a `details` arrow's turn, the edit switch's
  slide) sit under `prefers-reduced-motion: no-preference`; the five colour fades stay. Under the media query, not
  `applyOpsMotion`: the Briefing animation setting stays the ops look's. `classic-style.test.js` fails on a moving
  transition or an animation outside the gate (seen to fail with the arrow's put back).
- **Minimum sizes,** in CSS on each window's class, since core and the rail's clamp read a window's minimum from its
  CSS and `DEFAULT_OPTIONS` has no field for it. Agent 740 × 300px, Gear Picks 360 × 200px, NPC 420 × 320px,
  organization 420 × 260px, vehicle 440 × 220px. Each is the narrowest width at which no tab, locked or in edit mode,
  clips or spills, found in Foundry in 10–20px steps; the height keeps the tab rail beside the window.
  `classic-style.test.js` holds each under its opening width.
- **What clipped, and was fixed:** the agent's Wealth row cut all five labels short in edit mode at its opening width
  ("TOT…") and now wraps a pair; the skills' two columns overran a 980px agent by 9px (C4's heads made a column need
  30rem, not 29.5rem); the NPC record's Statistics clipped in edit mode 20px under the opening width and now fold
  sooner there; the vehicle's Vehicle box squeezed its fields to 16px in edit mode and now drops under the portrait
  below 37rem. No container query was needed for the organization, the agent's Back or Gear Picks: the Back holds to
  560px and Gear Picks to 260px.
- **Measuring.** `overflows(root, { layout: true })` (`a11y-audit.js`) leaves out content: a value longer than a field
  48px or wider, a weapon's or armor's name the record cuts short, screen-reader text and the tab rail. The `a11y`
  batch's narrowest width uses it and stops at the minimum. The layout batch's new test, "the Classic windows at their
  minimum widths", draws every tab of every window at its minimum in both modes and fails on a clip or spill the
  opening width hasn't (seen to fail with the vehicle at 380px) and on a centring finding.

Not done: a value longer than its field still scrolls in it at the minimum (the organization's name, a goal's select),
as at the opening width.

- **Motion.** Put the agent sheet's 8 transitions under `@media (prefers-reduced-motion: no-preference)`, or under
  the same attribute `applyOpsMotion` sets if Alex wants the Briefing animation setting to cover sheets. Colour
  fades may stay under reduced motion; slides and turns don't.
- **Narrow.** Give each sheet a minimum size at which nothing overlaps or clips, set in `DEFAULT_OPTIONS`. Where
  C1's narrowest-width and 1366×768 screenshots show a cut or an overlap on the organization or vehicle worksheet,
  the agent's Back or Gear Picks, add a container query on the model of the record's.
- **Layout batch.** Add each sheet at its minimum width to `tests/foundry/layout.smoke.js`.

## Order

C1 first. Then C3 can run beside C2. C4 follows C2. C5 any time after C1.

## Not in this plan

Parked, not forgotten. Each wants a decision before it's briefed.

- **The Modern sheets:** the agent's, on hold, and the NPC's, vehicle's and organization's, still pickable.
- **The ops look:** the same audit for Intel Phase, the globe and the Intel files page.
- **The windows with no written look:** about 20 windows and all 59 dialogs draw from `spycraft.css` alone, with
  no guide and no test: the Agent Builder, Catalog, Dramatic Conflicts, Gear Picker, Mission Ledger, the GC's
  windows, the Toolkit's plain pages and item sheets. Across all stylesheets there are 50 font sizes and 40 gaps.
  The open question is whether to write that look down as a third guide, or move those windows into Classic.
- **Chat cards, the briefing viewer and the targeting readout,** each with a palette of its own. Chat cards borrow
  Classic's tokens with fixed values, so C2's new tokens need values there too: check `rolls.css` after C2.
