# Build briefs: the UI style audit (2026-11-21)

A design review of every window's markup and CSS, and the work that follows from it. Each brief below can be handed
to a build agent on its own. They are numbered U1–U7 here; Alex assigns milestone numbers in `docs/ROADMAP.md`.

**The review read source only.** Foundry wasn't installed where it ran, so nothing was rendered. Counts below are
greps over `styles/` and `templates/`, and are exact. Claims about contrast, focus rings and target sizes are read
from the CSS and still need measuring: that is U1.

## What the review found

### Is the style used everywhere? No: two looks are written down, and a third isn't

| Look | Guide and test | Windows |
|---|---|---|
| Classic | `classic-style.md`, `tests/classic-style.test.js` | Agent sheet, Gear Picks, the NPC, organization and vehicle worksheets |
| Ops | `ops-style.md`, `tests/ops-style.test.js` | Intel Phase, mission globe, location form, Intel files page, Transmit dialog |
| **Plain (unnamed)** | **none** | Everything else, about 20 windows: Agent Builder, Catalog, Dramatic Conflicts, Gear Picker, Mission Ledger, Campaign Qualities, Group Check, Request a Roll, Action Dice panel, Fluid Initiative, Crossroads, Respec, Intel, the rulebook reader, setup and importer, the GC Toolkit's other pages, item sheets, the Modern NPC, vehicle and organization sheets, and all 59 dialogs |

Three more surfaces have palettes of their own, also unwritten: chat cards (`rolls.css`, a fixed light palette set by
overriding Classic tokens), the briefing viewer (`briefing.css`, 25 hex colours over four looks) and the targeting
readout on the canvas (`readouts.css`, 14 raw colours, none a token).

Inside the two written looks, discipline is good. The drift is in the plain look and in the scales all three share:

- **Type has no scale.** 50 distinct `font-size` values. Neighbours that differ by a hair: 0.73, 0.75, 0.77rem;
  0.85, 0.87, 0.9rem; 1.02, 1.05rem. Core's size variables are used with five different fallbacks.
- **Spacing has no scale.** 40 distinct `gap` values: 0.3, 0.35, 0.375 and 0.4rem are used 20, 44, 3 and 34 times.
- **Radii are tokens in name only.** `--spycraft-radius` and `--spycraft-chip-radius` are used 5 times; literal
  2px, 3px, 4px and 6px are used 61 times.
- **Weight is said four ways:** `bold` (89), `800` (24), `700` (15), `900` (2).
- **Muted is said seventeen ways:** `opacity` takes 17 values, about 65 declarations between 0.5 and 0.8.
- **Status colours bypass their tokens.** `combat.css`, `combat-rounds.css` and `builder.css` read
  `--color-level-success` and the like directly, and `combat.css`'s warning fallback (`#d68b00`) differs from the
  token's (`#b8860b`). `.spycraft-badge` hard-codes `--color-warm-2` and `white`.
- **Buttons are mostly unstyled core buttons.** In `templates/apps/*.hbs`, 4 of 87 buttons carry `spycraft-button`;
  in `apps/conflict/`, 0 of 32; in `actor/vehicle/`, 0 of 13. There is no written rule for which button a window's
  main action gets, so each window decides.
- **Two sheets for one actor.** The Modern NPC, vehicle and organization sheets are still registered and pickable.
  The Modern agent sheet is on hold. Every fix here costs double while both live.

### Does the style follow good practice? In craft, yes; in accessibility, not yet

What is strong, and must be kept:
- colours as tokens that follow Foundry's theme, with tests that hold the line;
- words centred on their capitals, measured by `layout-audit.js`;
- `aria-pressed` as the one on-state, for the eye and the screen reader alike;
- the ops look's motion gate (`applyOpsMotion`), and its rule that nothing replays on a redraw.

What falls short:

1. **Keyboard.** 113 controls are `<a data-action>`; 3 have an `href`, `role` or `tabindex`. The other 110 can't be
   reached with Tab or pressed with Enter.
2. **Focus.** 15 of the 26 stylesheets have no `:focus` rule. Chips, pills, tabs on the rail, drawer faces and
   icon controls depend on whatever core draws, which the resets (`background: none`, `border: none`,
   `box-shadow: none`) may remove.
3. **Small type.** About 25 declarations are under 0.75rem (12px), down to 0.575rem (9.2px). The record's sizes come
   from the printed sheet, which is read at arm's length on paper, not across a table on a screen.
4. **Low contrast by opacity.** Captions are 0.6rem at 0.8 opacity; `.spycraft-muted` is 0.85em at 0.7. Opacity on
   small text is the likeliest place to fall under 4.5:1, and in the dark theme more so.
5. **Small targets.** A tick is 0.7rem (11px). `.spycraft-icon` has 0.25rem of padding at the side and none above.
   WCAG 2.2 asks 24px.
6. **Unnamed icon controls.** Of 66 `a.spycraft-icon`, 23 have no `aria-label` and 11 no tooltip.
7. **State by colour alone.** `--good` and `--bad` tags differ only in red and green. Predator and prey differ only
   in hue.
8. **Weak affordance.** A chip that rolls and a chip that only labels look the same until hovered. Hover is the only
   signal on most rows, and there is none on touch.
9. **Motion is gated four ways.** Ops uses `data-ops-motion`; briefings have their own block; `conflicts.css` uses
   `prefers-reduced-motion`; the agent sheet's transitions (`agent-sheet.css`, 250ms slides) aren't gated.
10. **Narrow windows.** Four stylesheets use container queries. The rest assume their opening width.

## Decisions for Alex before the build

Each brief says which decision it waits on. The recommendation is first.

- **D1. The third look.** *Recommended:* name it, and write its guide and test, as U3 does. It suits wizards,
  trackers and browsers, which the printed forms don't cover. The other choice is to move those windows into Classic.
- **D2. The Modern NPC, vehicle and organization sheets.** *Recommended:* put them on hold with the Modern agent
  sheet (unregistered as pickable, kept for the smoke suite). The other choice is to keep them, and bring them under
  U3's guide.
- **D3. A floor for type.** *Recommended:* nothing under 0.6875rem (11px), and nothing under 0.75rem that a player
  must read to play. The record's captions grow and its boxes keep the book's proportions. The other choice is to
  keep the book's sizes and accept the audit's findings there.

## How to work a brief

Read first: `CLAUDE.md`, `docs/design/classic-style.md`, `docs/design/ops-style.md`, `docs/testing.md`.

- Change no rules code, data model or pack. These briefs touch `styles/`, `templates/`, `tests/`, `docs/design/`
  and, for U4 only, the sheets' and apps' action wiring.
- After any markup or CSS change: `npm test`, `npm run lint`, `npm run smoke -- --batch layout`, and the window's
  own batch. Fix every layout finding; raise no limit. New chips and buttons also get the `text-centring` audit at
  1.25× and 1.5×.
- Never weaken `classic-style.test.js` or `ops-style.test.js`. A brief that changes a rule changes the guide and
  the test together.
- A visual change needs before and after screenshots of each window touched, in both Foundry themes, in the brief's
  report. Rerun `npm run wiki:shots` when a window in `wiki/shots.json` changes.
- One brief, one branch, small commits per window. Report what was measured, not what was intended.

## U1. Measure the rendered UI

Nothing after this is trustworthy without it. No fixes in this brief.

- **Build** `tests/foundry/a11y-audit.js` beside `layout-audit.js`, and an `a11y` smoke batch that opens every
  window `layout.smoke.js` opens, plus every window in the table above that it doesn't (list those it had to add).
  In both themes, record per window:
  - contrast of every text node against its real background, with opacity resolved (`axe-core` may be used for
    this; pin it as a dev dependency);
  - computed font size of every text node, flagging any under 12px and under 11px;
  - every element with `data-action` or a click handler: whether it takes focus, whether Enter or Space presses it,
    whether a focus ring is drawn (compare screenshots or computed outline and box-shadow, focused and not), its
    box in pixels, and its accessible name;
  - every state shown by colour alone (`--good`, `--bad`, `--warn`, predator and prey, selected).
- **Screenshot** every window at its opening size and at 1366×768, both themes, into `.smoke/ui-audit/`.
- **Write** `docs/design/ui-audit-2026-11.md`: a table per window of counts by finding, the twenty worst cases with
  screenshots' file names, and a correction of any count in this document that rendering disproves.
- **Done when** the batch runs clean as a report (it fails nothing yet), and the write-up names every window.

## U2. One set of scales

Waits on D3. Do after U1, so the type floor uses measured sizes.

- **Add to `spycraft.css`,** on `.spycraft`: a type scale (propose seven steps from the 50 values in use, and show
  the mapping), a spacing scale (propose six from the 40 gaps), weights (`--spycraft-weight-bold`,
  `--spycraft-weight-heavy`), and muted levels as colours, not opacity
  (`color-mix(in srgb, currentColor N%, transparent)`, two or three levels).
- **Move** `--spycraft-radius` and `--spycraft-chip-radius` up to `.spycraft`, and replace the 61 literals. Ops
  keeps its 2px chip radius by setting the token, which `ops-style.md` must then allow.
- **Replace** every literal with its token, one stylesheet per commit. A value that maps to no step is either
  snapped to the nearest (say which, with a screenshot) or kept with a comment giving its reason, as the record's
  book-derived sizes are.
- **Route** status colours through `--spycraft-good`, `--spycraft-bad` and `--spycraft-warn` in `combat.css`,
  `combat-rounds.css`, `builder.css` and `.spycraft-badge`.
- **Test:** extend `tests/styles.test.js` so no stylesheet outside the token files writes a raw `font-size`, `gap`,
  `border-radius`, `font-weight` number or text `opacity`, but for an allow-list where each entry gives its reason.
- **Done when** the test passes, the layout batch is clean, and no window's screenshot differs by more than the
  snapping the report lists.

## U3. Write down the third look, and bring its windows to it

Waits on D1 and D2. Do after U2.

- **Write `docs/design/plain-style.md`** (pick a better name with Alex), in the form of the other two guides: where
  its styles live, its tokens, its type, and its pieces. It must settle what each window now decides alone:
  - the window's parts: header, body, footer bar, and where the main action sits;
  - buttons: one primary per window, secondary, quiet, danger, and icon-only; sizes; where each goes;
  - headings, by level;
  - form rows: label, field, hint, error; and dialogs built from them;
  - tables and lists: head, row, zebra, selected row, empty state;
  - tabs and the tab rail;
  - states every control has: rest, hover, focus, pressed, disabled.
- **Add `tests/plain-style.test.js`** on the model of the other two: every window not Classic or Ops carries the
  look's class; pieces are drawn once; the guide names every token and piece.
- **Bring windows over** in this order, one commit each, adding any the layout batch lacks: the 59 dialogs (shared
  form rows first), Dramatic Conflicts, Agent Builder, Catalog and Gear Picker, the GC's windows (Ledger, Campaign
  Qualities, Group Check, Request a Roll, Action Dice, Fluid Initiative), the Toolkit's plain pages, item sheets,
  then the rest.
- **Chat cards, the briefing viewer and the targeting readout** each get a short section in the guide: their
  palette as named tokens in one place, and why they don't follow the theme. `readouts.css` names no raw colour
  afterwards.
- **Done when** the three tests between them claim every stylesheet in `system.json`, and every window is in the
  layout batch.

## U4. Keyboard and names

Independent of U2 and U3; needs U1's list.

- **Every action control is a `<button type="button">`,** or, where it navigates, an `<a href>`. Convert the 110
  bare anchors, using `.spycraft-plain-button` or `.spycraft-icon` for the look so nothing moves. Check each
  action still fires: ApplicationV2 actions read `data-action` from any element, but a button inside a form submits
  unless it has `type="button"`.
- **Every icon-only control has an `aria-label` and a `data-tooltip`,** both localized in `languages/en.json`.
- **One focus ring,** defined once in `spycraft.css` as a `:focus-visible` rule over every interactive piece, in a
  token each look sets (ink for Classic, phosphor for Ops). 2px, offset so it isn't clipped by a panel.
- **Tabs and rails** follow the tabs pattern: arrow keys move, `aria-selected` marks. Drawers and folders on the
  Intel files page carry `aria-expanded`.
- **Test:** extend `tests/templates.test.js`: no `data-action` on an `<a>` without `href`; no icon-only control
  without a name. Make U1's batch fail on an action control that can't be focused or shows no ring.
- **Done when** every window can be worked end to end without a mouse; say which were tried by hand.

## U5. Reading and pressing

Waits on D3. Do after U2.

- **Type floor** from D3, applied through U2's scale. On the agent's record, grow captions and heads to the floor
  and re-measure the boxes; the layout batch must stay clean.
- **Contrast:** every text and its background at 4.5:1, and 3:1 for 18px bold and for a control's edge, in both
  themes and in Ops. Fix by changing U2's muted levels, not case by case.
- **Targets:** every control's pressable box is at least 24px square. Enlarge with padding or a `::before` hit
  area, so the drawn tick and icon stay their size and the layout audit's measurements don't move.
- **State not by colour alone:** `--good`, `--bad` and `--warn` tags and hints lead with an icon; predator and prey
  carry a label or a shape; the chosen row has more than a tint.
- **Affordance:** a chip or name that rolls is told from one that doesn't at rest (propose one mark, such as a die
  glyph or an underline, show it on the agent sheet's Front, and get Alex's yes before applying it everywhere).
- **Done when** U1's batch reports no contrast, size or target finding, and now fails on a new one.

## U6. One motion gate

Small. Independent.

- Move `applyOpsMotion`'s reading of the setting and of `prefers-reduced-motion` to one shared helper, and mark
  every `.spycraft` window with the same attribute.
- Put every `transition` and `animation` in `agent-sheet.css`, `agent-sheet-sections.css`, `conflicts.css`,
  `gc-toolkit.css` and `briefing.css` under it. Under `reduced`, slides and scales become none, fades stay.
- Generalize `ops-style.test.js`'s motion test to all stylesheets.

## U7. Narrow and short windows

Do last; needs U1's 1366×768 screenshots.

- Give every resizable window a minimum size at which nothing overlaps or clips, and set it in `DEFAULT_OPTIONS`.
- Where U1's screenshots show a window cut off at 1366×768, add a container query or a scrolling region. The main
  action stays in view without scrolling.
- Add those sizes to the layout batch for the agent sheet, Builder, Dramatic Conflicts and Intel Phase.

## Order

U1 first. Then U4 and U6 can run beside U2. U3 and U5 follow U2. U7 last.
