# PLAN: the skill check dialog as a quick roll with an Advanced fold

Written 2026-11-28 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (legal rules,
conventions, "Layout: words sit in the middle"), then `docs/testing.md` and the "Hover hints" section of
`docs/design/classic-style.md`. Line numbers are hints from 2026-11-28; grep for the named symbol.

This file is `PLAN-check-dialog.md`, not `PLAN.md`: `PLAN.md` holds the M176–M182 plan with uncommitted edits, and
`CLAUDE.md` cites it. Leave `PLAN.md` alone.

## 1. Goal & constraints

Alex finds the skill check dialog too tall and disorganized for a plain roll. He reviewed three layouts in
`docs/design/mockups/check-dialog.html` and chose **option A, "Quick roll, with an Advanced fold"**.

Today `templates/dialogs/check.hbs` stacks 10 form groups and 5 hint paragraphs on every roll, and up to 23 groups. The
rebuild shows four things (the check, the DC, one modifier, a read-out of the roll) and folds the rest under
"Advanced", in named groups.

**The reference is option A in `docs/design/mockups/check-dialog.html`** (open the file in a browser; it is the first
of the three windows, and it works). Copy its layout and behaviour, not its class names, colours, fonts or markup.
Options B and C in that file are not being built. Where this plan and the mock-up differ, this plan wins. The known
differences:

| Mock-up | Build |
|---|---|
| Roll button inside the body | DialogV2's own footer button, as now |
| Check type and Roll-or-take as segmented bars | They stay `<select>`s (hard rule 1) |
| An invented breakdown and odds | The real ones (§2.4) |
| Its own paper and ink colours | The dialog's theme, via the system's tokens |

### Hard rules

1. **Every field keeps its `name`, element type and values.** 36 smoke files fill this dialog with
   `fillNext({ take: 10, mode: "secret", multitasking: true, ... })`, which finds `[name="…"]` and sets `.value` or
   `.checked` (`tests/foundry/helpers.js` `fill`, `change`). A select turned into radios or buttons breaks them. The
   form's values as `rollSkillCheck` reads them (`form.check`, `form.take`, `form.featRules.N`, …) must not change.
   Nothing after `formDialog("check", …)` returns in `rollSkillCheck` changes.
2. **A field in a closed fold still submits.** `<details>` keeps its fields in the DOM, so this holds; don't render
   the fold's content lazily.
3. **Nothing the game set is hidden.** See §2.3: live rows sit above the fold, and the fold opens itself when a
   control inside it starts off its standard value.
4. **Only `check.hbs` changes its layout.** `attack.hbs`, `save.hbs`, `knowledge.hbs`, `gear-check.hbs`,
   `task-check.hbs` and others share the class `spycraft-check-dialog` and the partials. Scope every new CSS rule to
   the new modifier class (§2.2) or to new element classes. Don't edit `feat-toggles.hbs`, `request-note.hbs` or the
   parts' `section` templates.
5. **Keep these hooks,** which code and tests reach for: `.spycraft-check-dialog` (root, `wireCheckDialog`),
   `.spycraft-check-dialog__odds` (`tests/foundry/tables.smoke.js` expects a `%` in it), `.spycraft-check-dialog__table`
   (the DC table part's hint line, `module/actions/dc-tables.js`), `[data-check-tag]`, `[data-dc-table]`,
   `[data-skill-bank]`, and `.form-group` around each part's section (`tests/foundry/layout.smoke.js` audits
   `[name=redHerring]` and `[name=coverUp]` by `.closest(".form-group")`).
6. **Project conventions:** tabs, double quotes, LF; `spycraft-` classes; every string in `languages/en.json` under
   `spycraft.check.*`, added by hand with Edit (never a JSON rewrite: the file is hand-collapsed, 2-space, LF, no
   BOM); pure rules in `module/rules/` with tests in `tests/rules/`; `SYSTEM_ID` only from `module/system-id.js`.
7. **Legal:** every new string is our own words. No book text.
8. **UI words:** "GC", never "GM".

### Non-goals

- The other roll dialogs (knowledge, save, attack, gear check, group check).
- Converting the parts' own `<p class="hint">` lines (surprise, red herring, cover-up, image target, pose) to hover
  hints. They move into the fold as they are.
- Segmented bars, chips or any new control type.
- Changing what a roll does, its card, or `quickForm`.

## 2. Architecture & file map

### 2.1 Files

| File | Change |
|---|---|
| `templates/dialogs/check.hbs` | Rewritten to §2.2 |
| `module/actions/check.js` | `rollSkillCheck`'s template context (§3 step 3); `wireCheckDialog` (step 5); `previewCheck` and `defaultCheck` options (step 4); `CheckDialogPart` typedef gains `slot` |
| `module/actions/check-dialog.js` | **New.** DOM wiring for the fold and the read-out, called from `wireCheckDialog` |
| `module/rules/check-readout.js` | **New.** Pure functions (§2.5) |
| `tests/rules/check-readout.test.js` | **New.** |
| `module/actions/check-tags.js`, `module/actions/medicine.js` | `TAG_BOXES` and `R_AND_R_BOX` gain `slot: "options"` |
| `module/settings.js` | One client setting, `checkAdvancedOpen` |
| `styles/rolls.css` | New rules beside the existing `.spycraft-check-dialog` block (line ~18) |
| `languages/en.json` | New keys under `spycraft.check` (§2.6) |
| `tests/foundry/layout.smoke.js` | A new test for the dialog, closed and open |
| `tests/foundry/rolls.smoke.js` | A new test for the fold's and the read-out's behaviour |
| `docs/ROADMAP.md`, `CHANGELOG.md`, `CLAUDE.md` | The milestone (step 9) |

### 2.2 The template's structure

Root: `<div class="spycraft-check-dialog spycraft-check-dialog--quick">`. Rows stay core's `.form-group` >
`label` + `.form-fields`, with the same ids and `for`s as now. In order:

1. `{{> spycraft-request-note}}`, then `{{#if forceMode}}<p class="hint">{{forceModeHint}}</p>{{/if}}` (visible
   text; it is information, not a control).
2. **Check** (`name="check"`).
3. **Focus** (`name="focus"`), only `{{#if focusSkill}}`. Its hint becomes a hover hint.
4. **DC**: the existing block, both the `request` and the typed branch, with `{{{fields}}}` of the parts whose slot is
   the DC's (the table button, the skill bank button). Under it stay `campaignDc`'s `p.hint` and each part's hint line
   (`<p class="hint {{hint}}">`). The odds `p` leaves this group (it moves to the read-out).
5. **Modifier**: one number field, `name="unnamed"`, labelled `spycraft.check.modifier`, with a hover hint
   (`spycraft.check.modifierHint`). It is the `unnamed` entry of `modifierFields`, with the same `value="0" step="1"`.
6. **Live rows**, a `div.spycraft-check-dialog__live` per row, each only when it applies:
   - Retry (`{{#if retry}}`): one `label` holding the tick (`name="retry"`, `checked` as now) and its words, then
     `retry.hint` as visible small text. The hint stays visible because it names the failed check.
   - Disposition (`{{#if target}}`): one `label` holding the tick (`name="useDisposition"`, checked) and
     `spycraft.disposition.useOnCheck`; `useOnCheckHint` becomes a hover hint on the words.
7. **The read-out** (§2.4).
8. **The fold**: `<details class="spycraft-check-dialog__advanced">` with
   `<summary><span class="spycraft-check-dialog__advanced-title">…</span><span class="spycraft-check-dialog__advanced-count"></span></summary>`
   and four groups, each `<div class="spycraft-check-dialog__group" data-group="…">` opening with
   `<h4 class="spycraft-check-dialog__group-title">`:

   | Group (`data-group`, title key) | Fields, in order, each under the `{{#if}}` it has today |
   |---|---|
   | `made`, `groups.made` | `mode` (unless `forceMode`), `take` (unless `noTake`), `crossCheck`, `multitasking`, `opposed`, `doubled` |
   | `bonuses`, `groups.bonuses` | `forte`, `synergy`, `gearGrade`, `madeWith`, the fieldset of typed modifiers (`discretionary`, `gear`, `morale`, `extraSynergy`, in the existing `.spycraft-check-dialog__modifiers` markup), `interests` + `interestUse` |
   | `thisCheck`, `groups.thisCheck` | `bribeInstead`, `buildSize`, each part's `{{{section}}}`, a row `div.spycraft-check-dialog__tags` holding the `{{{options}}}` of the parts whose slot is `options`, `{{> "spycraft-feat-toggles"}}` |
   | `hailMary`, `spycraft.check.hailMary` + the `dice` text | `hailMaryUntrained` (if `untrained`), `hailMaryNoCap`, `hailMaryActive`, in the existing `.spycraft-check-dialog__hail-mary` fieldset without its legend |

**Hints.** Each of check.hbs's own `<p class="hint">` under a field becomes `data-tooltip="{{localize '…'}}"` on a
`<span>` round the label's words (`focusHint`, `modeHint`, `crossCheckHint`, `bribeInsteadHint`, `gearHint`,
`madeWithHint`, `useOnCheckHint`, `sizeHint`, `doubledHint`, `multitaskingHint`, `opposedHint`). Never on the `label`,
the `summary`, a `fieldset` or the `details`: `tests/templates.test.js` ("Hover hints") rejects those. `interests.hint`
is worked out per roll, so it stays a visible `p.hint`. `retry.hint`, `forceModeHint`, `campaignDc` and the parts' hint
lines stay visible too.

### 2.3 The fold's behaviour

- **Standard values.** A control in the fold is *off standard* when: a checkbox is ticked; a number field is not 0
  or empty; a select's value is not its first option's. (Every select there opens on its first option by default:
  `mode` active, `take` 0, `synergy` auto, `gearGrade` auto, `interests` 0, `buildSize` M, `forte` "", `bribeInstead`
  "", `madeWith` "". Check the option order of each in `rollSkillCheck`'s context and keep it so.) A control inside a
  `[hidden]` ancestor doesn't count. Hidden inputs don't count.
- **The count.** The summary's count span reads `spycraft.check.advancedCount` (`{count} changed`) when any are off
  standard, else `spycraft.check.advancedStandard`. It updates on every `change` and `input` in the root, and after the
  parts' `refresh`.
- **Opening.** On first render: open if any control in the fold is off standard (the game pre-set it: a likely feat
  box, an auto-ticked One hand, a preset Made with), else open as the client setting `checkAdvancedOpen` says.
- **Remembering.** When the user toggles the fold, save `open` to `checkAdvancedOpen`. The opening done by code on
  first render must not save: set a flag before assigning `details.open` and clear it in the `toggle` listener.
- **Empty groups.** After each update, a group is `hidden` when it holds no `[name]` field outside a `[hidden]`
  ancestor. The `thisCheck` group is often empty; `made` is empty with `forceMode` and `noTake` only if nothing else
  remained, which can't happen (`multitasking` and `doubled` always show).
- **Window height.** The dialog must grow and shrink with the fold. If DialogV2 doesn't resize on its own, call
  `dialog.setPosition({ height: "auto" })` in the `toggle` listener (`quickForm`'s stand-in has a no-op `setPosition`).
  With the fold open on a 768px-high screen the Roll button must stay reachable: confirm core's `.window-content`
  scrolls, and don't add a scroller of our own.

### 2.4 The read-out

```
<div class="spycraft-check-dialog__readout">
	<span class="spycraft-check-dialog__readout-chip">{{localize "spycraft.check.readout.label"}}</span>
	<span class="spycraft-check-dialog__formula"></span>
	<span class="spycraft-check-dialog__breakdown"></span>
	<span class="spycraft-check-dialog__odds"></span>
</div>
```

An ink chip butted to a bordered box, like the record sheet's label chips. Filled by `wireCheckDialog` on every update:

- **Formula:** `1d20 + 10`, or `10 + 10` / `20 + 10` when `take` is 10 or 20, or `1d20 − 2`. Just `1d20` when the
  bonus is null (no attribute chosen).
- **Breakdown:** the assembled check's non-zero modifiers as `Label +n`, joined with ` · `. Label them exactly as the
  check card does: find how `module/chat/check-card.js` (or its template `templates/chat/check-card.hbs`) turns a
  modifier's `label` into words and reuse that function; don't write a second labeller. One line; CSS ends it with an
  ellipsis, and the full text is the span's `data-tooltip`.
- **Odds:** with a DC and the die rolled, `spycraft.check.readout.odds` (`{chance}% against DC {dc}`), `chance` from
  the existing `chanceOfSuccess(dc, bonus)`. With a DC and take 10 or 20, `readout.meets` or `readout.short`. Empty
  without a DC, and for a GC's request (the `{{#unless request}}` the odds have today: render the odds span only then).
- **What the bonus counts:** the chosen check and attribute, the parts' modifiers (as now), the `synergy` and
  `gearGrade` selects (step 4), and the typed modifier fields (step 4, with its fallback). The chip's words carry a
  hover hint, `readout.hint`, saying what it leaves out.
- **Cost.** Today the bonus is worked out only with a DC typed, because it's costly (`wireCheckDialog`'s comment). Now
  it's worked out whenever the dialog opens. Keep the memo, skip all read-out work when `!root.isConnected` (a form
  built off the page by `quickForm`), and compare `npm run smoke -- --batch rolls` wall time before and after; a rise
  over 10% is a finding to report, not to hide.
- No `aria-live` on it: it changes on every keystroke.

### 2.5 `module/rules/check-readout.js` (pure, no Foundry globals)

```js
/** @returns {string} "1d20 + 10", "10 + 10", "1d20 − 2", or "1d20" with a null bonus. */
export function readoutFormula({ take = 0, bonus = null }) {}

/** @param {{type: string, value: string, checked: boolean, first: string|null, hidden: boolean}[]} fields
 *  @returns {number} How many are off standard (§2.3). */
export function offStandard(fields) {}

/** @returns {"meets"|"short"|null} Null when the die is rolled or there's no DC. */
export function takeOutcome({ take, bonus, dc }) {}
```

Use a real minus sign (U+2212), as the system's `signed` helper does; check what it emits and match it.

### 2.6 New `languages/en.json` keys, under `spycraft.check`

| Key | Text |
|---|---|
| `advanced` | Advanced |
| `advancedCount` | {count} changed |
| `advancedStandard` | all standard |
| `groups.made` | How it's made |
| `groups.bonuses` | Bonuses |
| `groups.thisCheck` | This check |
| `modifier` | Modifier |
| `modifierHint` | An unnamed modifier. The named ones (GC's call, gear, morale) are under Advanced. |
| `readout.label` | Roll |
| `readout.odds` | {chance}% against DC {dc} |
| `readout.meets` | Meets DC {dc} |
| `readout.short` | Short of DC {dc} |
| `readout.hint` | The check as it stands in this window. Boxes ticked under Advanced, and what the roll asks as it's made, are added on the card. |

`spycraft.check.groups` may clash with an existing key: grep first, and rename to `dialogGroups` if so. After step 5,
grep for `spycraft.tables.chanceHint` and `oddsHint`; delete both if nothing else uses them.

## 3. Steps

Do them in order. Run `npm run lint` and `npm test` after every step.

**Step 1. Baseline.** Before any edit: `npm test`, `npm run lint`, then
`npm run smoke -- --batch rolls,tables,check-fields,check-tags,check-dcs,layout` and note failures and the `rolls`
wall time. A failure here is not yours; the project memory lists known flakes (re-run a failing test alone with
`--grep`). Smoke runs take the lock folder `Z:\tmp\spycraft-smoke-lock`; other sessions may hold it.

**Step 2. Pure rules.** Create `module/rules/check-readout.js` (§2.5) and `tests/rules/check-readout.test.js`: the
four formula shapes; `offStandard` for each control type, a hidden one, a select on and off its first option;
`takeOutcome` at, above and below the DC, with take 0 and with a null DC.

**Step 3. The template and its context.**
- `module/actions/check.js`, `CheckDialogPart` typedef (~line 387): add
  `@property {"dc"|"options"} [slot="dc"]` — where its `template` is drawn: beside the DC, or with the fold's ticks.
- `rollSkillCheck`, `partFields` (~line 1777): give each entry `fields` (the rendered `template` when the slot is the
  DC's, else `""`) and `options` (the rendered `template` when the slot is `options`, else `""`); `section` and `hint`
  as now.
- `module/actions/check-tags.js` `TAG_BOXES` and `module/actions/medicine.js` `R_AND_R_BOX`: add `slot: "options"`.
  Their `render` functions find their boxes by name and by `[data-check-tag]`, so they need no other change; confirm.
- The context passed to `formDialog("check", …)` (~line 1809): replace `modifierFields` with
  `quickModifier: modifierFields(["unnamed"])[0]` and
  `modifierFields: modifierFields(["discretionary", "gear", "morale", "extraSynergy"])`.
- Rewrite `templates/dialogs/check.hbs` to §2.2. Add the §2.6 keys.
- Don't wire the fold yet; it works as a plain `<details>`.

  Check: `npm test` (the templates and localization tests), then
  `npm run smoke -- --batch rolls,tables,check-fields,check-tags,check-dcs,m141-checks,m44-checks,medicine`. All that
  passed in step 1 still pass, bar `tables`' odds check, which step 5 restores if the odds span isn't filled yet.

**Step 4. The preview's inputs.**
- `defaultCheck` (~line 1472): add options `synergy` (`undefined` = automatic, as now; `null` = none; a skill key) and
  `gearChoice` (default `"auto"`), forwarded to the `synergy:` choice and to `baseCheckChoices`' `gearChoice`. No
  caller's result changes when neither is passed.
- `previewCheck` (~line 1606): return `modifiers` (the assembled check's) beside `bonus` and `ranks`.
- Typed modifiers: read how `rollSkillCheck` hands `form.discretionary` (via `requestDiscretionary`), `form.gear`,
  `form.morale`, `form.extraSynergy` and `form.unnamed` to `assembleCheck`'s choices (grep `extraSynergy` below the
  `formDialog` call). If they are plain choice keys, give `defaultCheck` an optional `typed` object that forwards the
  same keys, so the preview stacks them as the roll does. **Fallback:** if that needs more than forwarding existing
  keys, count only `unnamed` (added to the bonus) and leave the rest out; `readout.hint` already says so.
- Add cases to the existing tests of `defaultCheck`/`previewCheck` if `tests/` has any (grep); otherwise the smoke
  test in step 7 covers it.

**Step 5. Wiring.** Create `module/actions/check-dialog.js` exporting
`wireAdvancedFold(root, dialog)` → `{ refresh() }` and `fillReadout(root, { take, bonus, modifiers, dc })`. In
`wireCheckDialog`:
- Extend the memo key (`memoByChoice`) with the `synergy` and `gearGrade` values and the typed values, or wrap it, so
  a change to any of them works the bonus out again. `rulesOf` stays keyed by check and attribute.
- Replace the `liveSummary(root, ".spycraft-check-dialog__odds", …)` body: still call every part's `refresh` first,
  then fill the read-out (§2.4) and call the fold's `refresh` (§2.3). `helpers.refresh` must still run all of it: the
  DC table part calls it after filling the DC.
- Skip read-out work when `!root.isConnected`.
- `module/settings.js`: add `checkAdvancedOpen` to `SETTINGS` and register it as `featView` is (~line 229):
  `{ scope: "client", config: false, type: Boolean, default: false }`.

**Step 6. CSS** in `styles/rolls.css`, all under `.spycraft-check-dialog--quick` or the new element classes. The
dialog is `.spycraft.spycraft-dialog`, not `.spycraft-classic`, so the Classic tokens aren't set: use `.spycraft`'s
(`--spycraft-rule`, `--spycraft-faint`, `--spycraft-warn`, the `--spycraft-button-*` set) and `currentColor`. For the
read-out's ink chip, see how `styles/classic.css` defines `--spycraft-ink` and `--spycraft-on-ink` (line ~16) and set
the same pair on `.spycraft-check-dialog--quick`; confirm the chip reads at 4.5:1 in both themes.
- **Read-out:** a flex row, `align-items: center`, bordered box; the chip its full height at the left; the formula
  bold with `font-variant-numeric: tabular-nums`; the breakdown one line with an ellipsis and `min-width: 0`; the odds
  at the right in `--spycraft-good`.
- **Live rows:** a 3px `--spycraft-warn` left border on `--spycraft-faint`, as `.spycraft-request-note` has.
- **Fold:** a rule above the summary; the summary a centred flex row with the count at the right, muted; a caret
  that turns when open, no transition under `prefers-reduced-motion`; a visible focus ring.
- **Group titles:** small capitals with a hairline to the right; `margin: 0`.
- **`.spycraft-check-dialog__tags`:** a wrapping flex row with `gap`.
- **Centring (CLAUDE.md, account-wide and project rules):** every row sets `align-items: center` and spaces with
  `gap`. The chip, the summary's words, the count and the group titles trim to their capitals
  (`text-box: trim-both cap alphabetic`) and each trimmed box is a block (`inline-block`), never flex or grid. A tick
  and its words are one `label`. The DC field and its buttons stand one height from one custom property (the audit's
  `field` check). Don't raise any audit limit.

**Step 7. Smoke tests.**
- `tests/foundry/layout.smoke.js`: a new test, "the roll dialog, quick and with Advanced open", modelled on the M126
  test at ~line 1357 (`answerDialog` + `auditLayout(element)` + a measured count). Give it content that draws every
  row: an agent with ranks in a focus skill, a targeted NPC (the disposition row), a failed try this scene (the retry
  row), a check with the Hands-On tag (the tag ticks), a class agent with a feat box, and a check with a Chapter 2
  table (the DC button). Audit once with the fold closed and once open (set `details.open = true`, then wait a
  frame). Expect no findings and a measured count well above what the closed dialog alone gives; assert both counts.
- `tests/foundry/rolls.smoke.js`: a new test covering §2.3 and §2.4: (a) a plain roll opens with the fold closed and
  the count reading "all standard"; (b) changing `take` to 10 in the closed fold makes the count "1 changed", the
  formula start with `10`, and the roll's card show take 10; (c) a check that pre-ticks a box inside the fold opens
  with the fold open; (d) the user opening the fold saves `checkAdvancedOpen`, and the next dialog opens open; reset
  the setting in the test's cleanup; (e) the formula and odds change when `unnamed` and `synergy` change; (f) with a GC
  request there is no odds text.
- Use the helpers in `tests/foundry/helpers.js` (`fillNext`, `change`, `withDice`, `releaseTargets`, `createInOrder`);
  wait for flags, not only statuses.

**Step 8. Verify the whole thing** (§4).

**Step 9. Docs.**
- `docs/ROADMAP.md`: a new milestone after the last one, numbered one above the highest there (M184 on 2026-11-28;
  check), "built", saying what changed and which batches were run.
- `CHANGELOG.md`, `[Unreleased]`: one entry in our own words.
- `CLAUDE.md`: the milestones line and "Where things are" (`docs/ROADMAP.md: milestones M0–M184`).
- `docs/design/architecture.md` if it describes the roll dialog or `registerCheckDialogPart` (grep): add `slot`.
- `wiki/` and `wiki/shots.json`: grep for the dialog (`check dialog`, `Check type`, `Roll or take`). Update the words
  and re-shoot with `npm run wiki:shots -- --only <names>` if any shot shows it.
- Don't commit unless Alex asks.

## 4. Verification & acceptance criteria

Commands, all must pass:

```sh
npm run lint
npm test
npm run build
npm run smoke -- --batch layout
npm run smoke -- --batch rolls,tables,check-fields,check-tags,check-dcs,m141-checks,m44-checks,hints
npm run smoke:all        # 36 batches fill this dialog; a failure re-run alone tells flaky from failing
```

Then the `text-centring` skill's measurement at 1×, 1.25× and 1.5× on the dialog, fold closed and open, in both
themes (the layout batch measures at 1× only).

Acceptance:

1. A plain roll (an Athletics check, no target, no failed try, no feats) shows the check, the DC, the modifier, the
   read-out and a closed "Advanced · all standard", and is under half the old dialog's height. Record both heights
   (old from `git stash` or the step 1 baseline screenshot) in the roadmap entry.
2. Every field the old dialog had exists with the same `name` and type; a roll made with the fold never opened gives
   the same card as before for the same dice (`withDice`).
3. No `<p class="hint">` remains in `check.hbs` except `forceModeHint`, `campaignDc`, `interests.hint`, the parts'
   hint lines and `retry.hint`'s text; each removed hint shows on hovering its label's words.
4. The retry and disposition rows show above the fold when they apply, with their amber edge.
5. The fold opens itself when something inside starts off standard, remembers the user's own toggle per client, and
   its count is right after every change, including changes the parts make (a tag tick hidden by a change of check
   stops counting).
6. The read-out's formula matches the card's bonus for a roll with only the check, synergy, gear and typed modifiers
   changed.
7. The layout batch reports no finding and measures the new rows; the centring measurement passes at all three
   scales; no audit limit was raised.
8. `attack.hbs`, `save.hbs` and `knowledge.hbs` dialogs look as they did (screenshot before and after, as the
   project memory's "Sheet screenshots" note describes).
9. Both themes read: screenshot the dialog light and dark, closed and open.

Report honestly: list every smoke failure with whether it failed alone, and the `rolls` wall-time comparison.

## 5. Open questions

Each has a default, so none blocks the build. Alex may overrule.

1. **Selects, not segmented bars.** The mock-up drew Check type and Roll-or-take as segmented bars. The plan keeps
   selects, because the smoke suite fills them by name as selects. Default: selects.
2. **Likely feat boxes.** A feat box ticked "likely" sits in the fold and opens it. An agent with many such feats
   sees the fold open on most rolls. The alternative is to draw pre-ticked boxes above the fold as live rows.
   Default: in the fold, which opens itself.
3. **What the read-out counts.** It leaves out boxes ticked under Advanced (multi-tasking, feat boxes, Interests,
   tags) and anything the roll asks as it's made. Counting them means running the roll's full assembly on every
   keystroke. Default: leave them out and say so in the hover hint.
4. **Odds on a GC's request.** Today a requested roll shows no odds, even when the DC isn't hidden. Default: keep.
5. **The other roll dialogs** (Knowledge, save, attack) keep the old layout. Should they follow in a later milestone?
6. **The plan's file name.** `PLAN.md` was left alone (uncommitted, cited by `CLAUDE.md`). Rename this file if wanted.
