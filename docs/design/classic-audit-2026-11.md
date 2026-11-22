# The Classic sheets' accessibility audit, measured (2026-11-21)

C1 of `docs/plans/ui-style-audit.md`: what the rendered Classic sheets measure, in Foundry v14 with the system as it
stood after C3. It covers the agent sheet, its Gear Picks window, the Hitman NPC, the Transnational Intelligence
Service and a crewed schooner. Each was measured on every tab, locked and in edit mode, in Foundry's light and dark
schemes: 58 views in all.

How to get these numbers again:

```sh
npm run smoke -- --batch a11y   # records and screenshots into .smoke/ui-audit/
npm run a11y:report             # .smoke/ui-audit/summary.md
```

Screenshot names below are files in `.smoke/ui-audit/` after that run. They are `<window>-<tab>-<mode>-<scheme>-<what>.png`,
where `<what>` is `w<width>` (the opening width, or the narrowest usable one) or `1366x768`.

## What the first run in Foundry changed

The batch was written without Foundry at hand, and four things broke when it met Foundry. All are fixed:

- **Tab was stuck on the tab rail on every sheet.** This was a real bug, not the audit's. Core's keybindings count
  only a field or a form's button as holding focus (`KeyboardManager#hasFocus`). On anything else, its `cycleView`
  binding takes Tab, so focus never left the rail's open tab, and later a `summary`. `RailSheetMixin` now marks
  whatever takes focus on a sheet `data-keyboard-focus` (`claimKeyboard` in `module/sheets/actor-sheets.js`). The
  batch now fails on a stop Tab can't leave.
- **Focus rings were cut off** at the open tab's left edge (3px), at its bottom where Tab scrolls a control into view,
  and by tables, which core clips. Classic's open tab now reaches 3px into the window's padding and takes it back as
  padding, with 3px of `scroll-padding`. Classic's tables clip with a 3px `overflow-clip-margin` (`classic.css`,
  Focus). Nothing on the sheets moved: the layout batch passes, and the screenshots match the earlier ones (below).
- **Edit mode on the agent sheet:** the smoke helper `setEditMode` waited for a name field to come and go, which the
  Classic agent never does. It now waits on the window's `spycraft-editing` class.
- **Dark views measured half-drawn sheets.** Asking a locked sheet to lock again still redrew it, mid-measure.
  `setEditMode` now does nothing when the sheet is already in that mode.

The audit also starts its Tab walk with the keyboard claimed, as a click into the window would. It dismisses core's
welcome tour and notices before each screenshot.

## Counts

Each count is for one mode and scheme, summed over that window's tabs. Light and dark give the same counts except
where noted. Window headers are left out.

| Finding | Agent | Gear Picks | NPC | Organization | Vehicle |
|---|---:|---:|---:|---:|---:|
| Text under 12px | 523 | 0 | 41–42 | 39–42 | 24 |
| Text under 11px | 177 | 0 | 16–22 | 31 | 20 |
| Text under its contrast ratio | 11 (light), 0 (dark) | 0 | 2 (light), 1 (dark) | 0 | 0 (light), 1 (dark) |
| Text faded by opacity | 250 | 7 | 60–61 | 11 | 10 |
| Actions that can't take focus | 0 | 0 | 0 | 0 | 1 (disabled) |
| Controls Tab doesn't reach | 39 | 0 | 20–22 | 6 | 3 |
| Focused with no ring | 0 | 0 | 0 | 0 | 0 |
| Rings cut off | 0 | 0 | 0 | 0 | 0 |
| Controls with no name | 0 | 0 | 0 | 0 | 0 |
| Targets under 24px | 188–202 | 0 | 9–24 | 7–61 | 5–14 |
| Fields whose focus looks like their hover | 0 | 0 | 0 | 0 | 0 |
| Focus traps | 0 | 0 | 0 | 0 | 0 |
| *Text / controls measured* | 866–873 / 259–276 | 48 / 12 | 208–222 / 49–106 | 127–137 / 19–104 | 89–93 / 38–54 |

Where a cell gives a range, it runs from locked to edit mode.

What the counts hold:

- **Every control Tab doesn't reach is skipped on purpose.** They are the rail's closed tabs (only the open one is a
  stop, and the arrow keys move between them), every radio but one in its group, the agent's ticks that are disabled,
  and the vehicle's Stop button while it stands still. The one action that can't take focus is that Stop button.
- **"Enter or Space can't press" counts only native presses.** It lists the rail's tabs and the portrait, which
  `RailSheetMixin` presses. The batch's test "the rail's tabs and the portrait answer the keyboard" presses them with
  real keys: the arrow keys, Home and End move along the rail, and Enter and Space on the portrait open the file
  picker.
- **The small-text counts include screen-reader text** (`span.sr-only`, 10.4px and invisible): 16 on the agent and 8
  on the organization.
- **95 texts on the agent have a ground the audit can't read** (an "image"). They sit in the record's ruled tables and
  its ammo bands, whose ink rules are drawn as gradients. In the screenshots they are ink on paper.

## By finding

### Type

The rendered sizes on the Classic sheets, light scheme: 9.2, 9.6, 9.76, 10.4, 10.88, 11.2, 11.56, 11.68, 11.9, 12,
12.8, 12.92, 13.6, 13.92, 14, 14.4, 14.96, 15.2, 16, 17.6, 19.2, 20.8, 21.6 and 24px. That is 24 sizes, 7 of them under
the 12px floor. Under 11px, by piece:

| Size | Piece | Where |
|---:|---|---|
| 9.2px | `.spycraft-cell__caption` (136), the attribute table's caption, the health captions, a sum's title | agent Front |
| 9.6px | `.spycraft-line__caption` (96), `small` | agent Front and Back; organization |
| 9.76px | the record's `th` (152), `.spycraft-ammo-band__head` (80), `.spycraft-skills__head` (80) | agent Front |
| 10.4px | the ink heads' `th` | every sheet |
| 10.88px | `.spycraft-npc-record__label` (40), `.spycraft-muted` | NPC record; agent |

The `8px` rule and the `clamp` that reaches 0.55rem never drew under 9.2px at these widths.

### Contrast

Five cases. All are faded text or a coloured warning, which is the plan's guess:

| Ratio | Needs | Text | Where | Scheme |
|---:|---:|---|---|---|
| 3.15 | 4.5 | a contact's unreached levels ("Associate", "Partner"…), `#8f8f8e` at opacity 0.5, 11.2px | agent Back, `tr.spycraft-contact__unreached > th` | light |
| 3.45 | 4.5 | "Lost to critical hits…", `#ce0707` on `#0a0911` | vehicle record, `p.spycraft-hint--bad` | dark |
| 4.09 | 4.5 | the conditions search's placeholder | NPC Combat, `input.spycraft-conditions__search` | dark |
| 4.23 | 4.5 | "No critical injuries.", "No player owns an agent yet.", at opacity 0.6 | NPC, `p.spycraft-placeholder` | light |

The dark scheme passes the faded text the light one fails, because its paper is darker against light ink.
`--spycraft-temp-band` under the temporary boxes reported no failure.

### Opacity

The ways text is faded, with how often, on the agent: 0.7 on `td.spycraft-strong` (184), `.spycraft-skill-name` (92)
and `.spycraft-muted` (68); 0.8 on `.spycraft-sum__op` (140), `.spycraft-cell__caption` (136), `.spycraft-line__caption`
(96), `.spycraft-hint` (80) and `.spycraft-settings__table` (40); 0.75 on `dt` and some `th`; 0.5 on the contact's
unreached rows (44). The NPC adds 0.75 on `.spycraft-stat__label` (80) and 0.6 on `.spycraft-placeholder`. C2's two
muted levels must cover these. At the record's 9.2–9.76px caption size, opacity 0.8 still passes in both schemes; 0.5
doesn't.

### Targets

The smallest controls that can be pressed. A tick's label counts as its hit box.

| Box | Count | Control | Screenshot |
|---|---:|---|---|
| 11.2×11.2px | 78 | the agent's focus ticks (Known, Forte) | `agent-front-locked-light-w1240.png` |
| 11.2×11.2px | 64 | the agent's proficiency ticks | `agent-back-locked-light-w1240.png` |
| 11.2×11.2px | 32 | the organization's tick cells | `organization-worksheet-locked-light-w760.png` |
| 35.9×9.3px | 1 | an NPC skill's name, which rolls it | `npc-record-locked-light-w760.png` |
| 11.5×20.2px | 2 | the agent's shots-loaded field | `agent-front-locked-light-w1240.png` |
| 16×13px | 2 | the open-or-close-all toggle over a class's abilities | `agent-back-locked-light-w1240.png` |
| 22.6×14.6px | 3 | the agent's forte delete and add icons | `agent-front-edit-light-w1240.png` |
| 25.5×17.5px | 6 | a feat row's Edit icon | `agent-back-edit-light-w1240.png` |
| 31.3×14.6px | 60 | a skill name on the agent, which rolls it | `agent-front-locked-light-w1240.png` |
| 28×22.4px | 60 | a skill's Misc field | `agent-front-locked-light-w1240.png` |
| 31.8×15.4px | 6 | the NPC record's grade selects | `npc-record-edit-light-w760.png` |
| 60.5×11.2px | 9 | the tick labels on the NPC and vehicle records | `vehicle-record-locked-light-w640.png` |

The plan's guesses hold: a tick is 0.7rem (11.2px), and icons have almost no padding top and bottom. Many of the rest
are names and fields that are wide enough but 14–18px tall. WCAG 2.2's spacing exception may excuse some of them.

### Keyboard order

The agent's Front reads down the record a column at a time, as the printed page does: the header, Level up, the
health boxes, Initiative and the three checks, action dice, the saves, the attacks, the weapon, each skill and its
Misc field, the focuses, then Add a condition. The Back runs from the profile, through Interests, contacts, gear picks
and proficiencies, to the class abilities, wealth and possessions. Neither has a jump that reads out of order.

One oddity: a class ability's `summary` holds its Edit and Delete buttons, so it is named "Lane Dancer Chase Edit
Delete" and has buttons nested inside it. Moving the buttons out of the `summary` would fix both. That belongs to C4.
(It was in fact a feat's row, not a class ability's; C4 moved its name and buttons out.)

### Narrowest usable width

| Window | Tab | Opens at | Narrowest | What breaks next |
|---|---|---:|---:|---|
| Agent | Front | 1240px | 1120px | the weapon slot's heads clip |
| Agent | Back, locked | 1240px | 1040px | the profile's narrow lines clip |
| Agent | Back, edit | 1240px | 1240px | the wealth row's chip clips at once |
| NPC | Record | 760px | 400px | the identity panel |
| NPC | Build, edit | 760px | 440px | the tab itself |
| Organization | Worksheet, locked / edit | 760px | 440px / 600px | the identity panel; a table's field |
| Organization | Notes, edit | 760px | 440px | a wide line's field |
| Vehicle | Record | 640px | 400–440px | the box panel and its table |
| Gear Picks | | 600px | 360px or less | nothing |

The agent's Back in edit mode already clips something at its opening width of 1240px. That is C5's first case.

## Before and after C3

The same views were drawn on the tree before C3 (`cdbfb51f`) and compared pixel by pixel with today's. Light and dark,
every tab, opening and narrow widths: the sheets match apart from these.

- **Anti-aliasing:** about 20 pixels at a window's edges.
- **Core's notice and tour:** these covered the earlier shots, before the audit dismissed them.
- **The agent's Settings tab** reflows, because the M137–M138 work changes its settings.
- **One hint line on the NPC record in edit mode** ("Edit on the Stat block tab") is new content.

The anchors that became buttons, the focus ring's room in the tab, and the tables' clip margin moved nothing.

## After C4 (2026-11-21)

C4 raised the type to the floor, fixed the last contrast misses and gave every control a 24px target. The same 58
views, after it (`.smoke/c4/summary.md`):

| Finding | Agent | Gear Picks | NPC | Organization | Vehicle |
|---|---:|---:|---:|---:|---:|
| Text under 12px | 0 (was 505) | 0 | 0 (37–38) | 0 (39) | 0 (21) |
| Text under 11px | 0 (173) | 0 | 0 (16–22) | 0 (31) | 0 (20) |
| Text under its contrast ratio | 0 | 0 | 0 (1, dark) | 0 | 0 (1, dark) |
| Targets under 24px | 0 (186–200) | 0 | 0 (9–22) | 0 (7–58) | 0 (5–14) |

The earlier figures are C2's run. The batch now fails on any of these (`expectReadable`), and was seen to: with the
record's captions put back at 0.6rem it listed every one of them.

What changed in the measuring:
- **Targets are measured by the hit test,** out from each control's middle (`pressBox`), not by its box. A `::before`
  that reaches past a small control counts, and a neighbour over it doesn't. A tick's `::before` was tried first and
  measured 18px: Chrome cuts a field's pseudo-element off. So a lone tick sits in a label instead
  (`.spycraft-tick-target`).
- **Screen-reader text is left out** of the sizes. It isn't drawn.

What it cost the sheets, from screenshots before (`.smoke/ui-audit-preC4/`) and after (`.smoke/c4/ui-audit/`), both
themes:
- The agent's captions, heads, skills and focuses are 12px. The Front's top block is about 14px taller. The focus rows
  are 26px apart, were 21px (each tick's label is 24px, and Foundry's margin under a list entry is gone), the
  proficiency rows 25px, were 23px, and the skills rows unchanged at 26px (the Misc field grew to 24px, its padding
  shrank).
- "Modifier" and "Temp modifier" over the attributes are "Mod" and "Temp mod". The check bonuses' captions are "Level"
  and "Int" (or Cha, Wis), one line each: at 12px two lines ran Request's captions into Knowledge's boxes and Gear's
  into Request's. The whole words are their tooltips and what a screen reader says.
- Over Vitality and Subdual, "Total Current" and "Threshold Current" ran together at 12px. "Total" and "Threshold" now
  end at their box's edge and "Current" starts a little in.
- The worksheets' ink heads and row labels, the NPC's line labels and the banner boxes' labels are 12px.
- The narrowest usable widths are unchanged, but for the vehicle record in edit mode: 440px, was 400px.
- In the dark theme the vehicle's red warning is lighter (`--spycraft-bad`), and placeholders are muted ink.

Centring: the `text-centring` audit ran in Foundry over every tab of the four sheets, locked and in edit mode, at
device scales 1, 1.25 and 1.5: 221 chips, 62 icon rows and 57 rows of entries each, the worst 0.5px. It flagged a 4px
nudge put in to prove it could. The layout batch passes.

## After C5 (2026-11-21)

C5 gave each window a minimum size and gated the agent sheet's moving transitions. The same 58 views, after it
(`.smoke/c5/ui-audit/`):

| Window | Opens at | Narrowest before C5 | Minimum now | What clips under it |
|---|---:|---:|---:|---|
| Agent | 1240px | 1240px (Back, edit) | 740px | the Front's record, in two columns |
| Gear Picks | 600px | held at 600px by the agent's `min-width` | 360px | nothing down to 260px |
| NPC | 760px | 760px (Record, edit) | 420px | the Build tab's Equipment table |
| Organization | 760px | 600px (Worksheet, edit) | 420px | the top box |
| Vehicle | 640px | 400–440px | 440px | the Vehicle box, locked |

Every tab, locked and in edit mode, now holds at its window's minimum with nothing clipped or spilled. The earlier
narrowest widths counted content as well as layout: a long weapon name the record cuts short by design, or a value
longer than its field. The batch now leaves those out (`overflows(root, { layout: true })`), so the two columns
aren't the same measure. The organization's 600px came from its long name in its field, for instance.

What clipped, and was fixed:
- **The agent's Wealth row in edit mode** cut all five labels short at the opening width ("TOT…", "LIFESTY…"). It now
  wraps Liquidated to a line of its own.
- **The agent's skills** overran the tab by 9px in a 980px window: since C4's 12px heads a skills column needs 30rem,
  not 29.5rem, and two columns were still allowed at 29.5rem each. The Front now holds from 1240px down to 730px.
- **The NPC record in edit mode** clipped its Statistics 20px under the opening width: with a grade picker beside its
  figures, a line of four needs about 1.25rem more. Statistics fold to two a line below 45.25rem in edit mode (44rem
  locked). At the opening width they stay four a line.
- **The vehicle record in edit mode** squeezed the Vehicle box's fields to 16px beside the portrait at 440px. Below
  37rem in edit mode the box drops under the portrait and takes the full width.

At the opening widths the sheets match C4's screenshots, apart from the agent's Back in edit mode (Liquidated's line)
and a few pixels at window edges. The `text-centring` audit at 1, 1.25 and 1.5 measured the Wealth panel's 9 chips in
edit mode within 0.4px (Liquidated −0.4px; a 4px nudge read +1.6px), and the NPC and vehicle records at their
minimums in edit mode within 0.5px.

## Corrections to the plan's source counts

| The plan said | Rendered |
|---|---|
| 53 `<a data-action>` without `href`, `role` or `tabindex` | 0 (C3 made them buttons) |
| 15 `a.spycraft-icon` with no `aria-label` | 0 (C3) |
| 11 actions on a `span`, `img`, `li` or the like | 4: the portrait on each sheet, an `img` with `role="button"`, kept on purpose |
| 28 distinct `font-size` values | 24 distinct rendered sizes; some declarations draw the same size, and some never draw on these sheets |
| 23 declarations under 12px, down to 0.575rem and `8px` | 7 rendered sizes under 12px, down to 9.2px (0.575rem); `8px` never drew |
| A tick is 0.7rem (11px) | 11.2px, as said |
| Narrow windows: the organization, vehicle, agent's Back and Gear Picks have no container query | Gear Picks holds to 360px. The agent's Back clips at its opening width in edit mode. |
