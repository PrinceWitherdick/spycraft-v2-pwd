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

**Status: the batch is built and not yet run.** `tests/foundry/a11y-audit.js`, `tests/foundry/a11y.smoke.js` and
`npm run a11y:report` are in place (docs/testing.md, "The accessibility batch"). The audit's measurements were
checked in Chromium against a hand-made page: opacity, see-through grounds, placeholders, Tab order, rings,
clipping and hover. It hasn't met Foundry yet. Still to do, on a machine with Foundry: run
`npm run smoke -- --batch a11y`, fix whatever breaks there, then run `npm run a11y:report` and write
`docs/design/classic-audit-2026-11.md` from its summary. `axe-core` wasn't used: it doesn't resolve opacity, and it
would have to be served into the sandbox.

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
  (the GC's toggle with `aria-pressed`), the NPC's gear bar as an add bar. The scope is the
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

Still to do, in Foundry:
- `npm run smoke -- --batch layout`, the sheets' own batches and the `a11y` batch. Nothing here has been drawn: the
  buttons were written to look as the anchors did, but core's button styles weren't at hand to check against.
- Check each action still fires, and that Enter and Space press the portrait and the rail's tabs.
- Tab order against the printed sheet's reading order, on each tab. It follows the markup; the agent's record is a
  named grid, so its order may not be its reading order.
- Fill in and roll each sheet without a mouse, and say which were tried.
- Before and after screenshots, both themes.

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
