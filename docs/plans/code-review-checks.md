# Possible bugs to check with /code-review

Found during `/simplify` on the live test fixes (2026-12-14). They were checked with `/code-review` the same day.
All three were real and have been fixed. Each section below says what was done.

## 1. A teammate's conflict pick wasn't shared on Foundry 13 (F-055): fixed

- **Where:** `module/actions/conflict/actions-check.js` `shareSidePick`, and its handler `rememberTeammatePick` in
  `module/actions/conflict/register.js`.
- **The bug:** `shareSidePick` was the only `user.query(...)` that left out `askerData`. On v13 the handler also
  refused unless its asker was a GM, and `queryAsker` never accepts a claimed GM without `allowGm`. So sharing the
  pick silently did nothing on v13.
- **Done:**
  - Every system query is now sent through `queryUser(user, query, data, options)` in `module/queries.js`, which adds
    `askerData`. ESLint rejects a bare `.query(` anywhere in `module/` but `queries.js`.
  - `rememberTeammatePick` reads its sender itself, with `queryAsker(..., { allowGm: true })`, and is marked
    `withAsker` so `registerQueryAskers` leaves it alone. Taking the GC's claimed id is safe here: the pick only
    shows a card on the receiving client and changes nothing in the world.
  - Tests: `tests/query-askers.test.js` covers `queryUser` and a handler that reads its own sender.

## 2. planPossessions kept a feat slot's undone pick out of the plain pass: fixed

- **Where:** `module/rules/archetypes.js` `planPossessions`.
- **The bug:** When a wish taken for a feat's slot of one kind landed in a plain slot, it was taken back, but its
  catalogue entry stayed in `taken`. The plain pass then couldn't choose it.
- **Done:** The undo now also takes the entry out of `taken`. The test in `tests/rules/archetypes.test.js` ("still
  offers a wish the feat's slot gave back") uses a full cover identity slot with one catalogue match. It failed before
  the fix.

## 3. A submersible weapon (SUB) read differently on the targeting readout than on the roll (F-063): fixed

- **Where:** `module/actions/attack-estimate.js`, `module/actions/attack/roll.js`, `module/actions/attack/options.js`
  and `module/actions/attack/weapons.js`.
- **The bugs:**
  - The readout marked a submersible gun as barred underwater.
  - The readout didn't cap its range at 5 increments underwater.
  - The roll's underwater bar and the condition penalty read SUB from the weapon's own qualities. The range cap and
    the action and trick filters read it from the loaded qualities (the round and feats included).
- **Done:**
  - `barredUnderwater(underwater, kind, qualities)` reads SUB itself.
  - `weaponRange(..., { submerged })` applies `SUBMERSIBLE.increments` beside its `most` cap.
  - `attackOptions` takes the loaded `qualities` for the SUB penalty.
  - The roll and the estimate both pass the loaded qualities.
  - The SUB smoke test (`tests/foundry/combat-rules.smoke.js`) checks the readout too. It hasn't been run yet.
- **Not a bug:** roll.js's two "underwater" reads, `underwaterOf(actor)` and `standing.underwater`, are the same
  value: `attackerStanding` sets the latter from the former.
- **Left as it is:** Cover Fire and Suppressive Fire (`lay-down-fire.js`) aren't barred underwater, and they don't
  cap a SUB weapon's range. p351 bars underwater "attack checks", and these make none, so the rules don't call for a
  change.
