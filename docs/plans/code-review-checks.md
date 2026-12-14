# Possible bugs to check with /code-review

Found during `/simplify` on the live test fixes (2026-12-14). These aren't cleanups. Each may be a real bug and wants a
correctness review (`/code-review`) before it's changed. Lines are as of the simplify commits on
`claude/zealous-bohr-xgb60d`.

## 1. A teammate's conflict pick isn't shared on Foundry 13 (F-055)

- **Where:** `module/actions/conflict/actions-check.js` `shareSidePick`, and its handler `rememberTeammatePick` in
  `module/actions/conflict/register.js`.
- **What:** `shareSidePick` is the only `user.query(...)` that doesn't wrap its data in `askerData` (foundry-compat.js).
  On v13 the handler's context then names no asker. The handler also refuses unless `user?.isGM`, and on v13
  `queryAsker` never accepts a claimed GM unless `allowGm` is set. So even with `askerData`, sharing the pick
  would silently do nothing on v13. On v14 core names the asker, so it works there.
- **To check:**
  - Who should be allowed to share a pick: the GM only, or any user who controls the side?
  - Whether the handler should check `controlsSide(conflict, side, asker)` rather than `asker.isGM`.
  - Add `askerData`, and cover both cores.
  - A deeper fix: one sending wrapper, such as `queryUser(user, key, data, options)` in queries.js, that always adds
    `askerData`, so no new `.query(` can leave it out. It would sit beside `registerQueryAskers` on the receiving side.

## 2. planPossessions keeps a feat slot's undone pick out of the plain pass

- **Where:** `module/rules/archetypes.js` `planPossessions`, in the loop over feats' kind slots.
- **What:** When a wish taken for a feat's slot lands in a plain slot instead, the code takes it back:
  `chosen.pop()`, `placed.pop()` and `done.delete(wanted)`. But the catalogue entry stays in `taken`. The plain pass
  that follows calls `bestGear(..., taken)`, which skips anything in `taken`. That entry, often the best match for the
  wish, can't be chosen there, and the plan picks a worse match or none.
- **To check:** Write a unit test where the undone entry is the only match. The likely fix is `taken.delete(entry)`
  beside the other three.

## 3. A submersible weapon (SUB) reads differently on the targeting readout than on the roll (F-063)

- **Where:** `module/actions/attack-estimate.js`, about lines 143 and 193, against `module/actions/attack/roll.js`
  (about lines 386–413, 757 and 948) and `module/actions/attack/options.js` (about line 143).
- **What:**
  - The readout calls `barredUnderwater(standing.underwater, kind)` without the SUB flag, so it flags a submersible
    gun as barred underwater when the roll allows it.
  - The readout's range uses `weaponRange` with no SUB cap of 5 increments, so its range differs from the roll's.
  - roll.js also reads "underwater" from two sources: `underwaterOf(actor)` and `standing.underwater`.
- **To check:** Confirm the mismatch in a smoke test. A deeper fix:
  - `barredUnderwater(underwater, kind, qualities)` reads SUB itself.
  - `weaponRange(..., { underwater })` applies `SUBMERSIBLE.increments` beside its `most` cap.
  - The action and trick filters use `standing.underwater`.

  The roll and the estimate then share one answer.
