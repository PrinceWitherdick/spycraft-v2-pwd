# Live test fixes, phases 0–9 (for a cloud session)

Fix what the live test found in phases 0–9: **F-001 to F-084** in `docs/plans/live-test-findings.md`. Work on the
branch `live-test-fixes` (cut from `develop` at the findings commit). Don't merge it into `develop`, push a tag or
release anything: Alex reviews the branch and runs the Foundry checks on his machine.

## Scope

- In: every finding F-001…F-084 (83 of them). F-011 sits at the foot of the Summary table, out of order; F-015 doesn't
  exist (withdrawn).
- Out: F-085…F-149 are phase 10 (feats), still being recorded, and so is the "Before phase 13" list in the findings
  file's Coverage status. Leave them, unless a phase 0–9 fix is the same change (for example F-045's dialog read-out and
  F-099's): then say so in both entries.
- Each finding has Steps, Expected, Got, and often a **Suspect** line naming the file and function. Start from the
  Suspect, but confirm it in the code first: some were written from the outside.

## What a cloud session can and can't do here

- **No Foundry.** `npm run smoke`, `smoke:all`, `premades`, `wiki:shots` and the layout batch need a Foundry install
  and licence, which only Alex's machine has. Don't try to install one.
- **Can run:** `npm test` (vitest), `npm run lint`, `npm run build`, `npm run pack` (packs/src → packs, no Foundry
  needed, but don't commit `packs/`; it's ignored).
- **Evidence is local only.** Paths in the findings under `.smoke/live/…` (repro scripts, `out/*.json`, screenshots, the
  ledger) are on Alex's machine, not in git. The finding's own text is meant to be enough; if one isn't, list it under
  "Questions for Alex" below instead of guessing.
- **The rulebook:** the SessionStart hook clones the private book text into `.extract/`. If it says it couldn't, follow
  CLAUDE.md ("Cloud sessions") before any rules work. Cite pages as CLAUDE.md says (PDF page = printed + 2).
- Read CLAUDE.md first: legal rules, system id, `module/rules/` purity, `foundry-compat.js` for v13/v14 differences,
  en.json by hand (2-space, LF, no BOM; add keys with edits, never a JSON rewrite), "GC" not "GM" in words.

## How to work each finding

1. Read the entry and the code it names. Check the book page for any rule (rules as written: where the book restricts
   something the system allowed, enforce the book).
2. Fix it. Pure rules go in `module/rules/` with a vitest test in `tests/rules/` citing the page.
3. **Write the smoke test even though you can't run it.** Add or extend a test in `tests/foundry/` that would have
   caught the finding (follow the harness's helpers and the patterns in neighbouring tests: `createInOrder`,
   `releaseTargets()`, `waitFor` on flags, `withDice`). Note the batch name in the table below.
4. Any markup or CSS change: add the window/step to `tests/foundry/layout.smoke.js` if it isn't there, and list
   `layout` as a batch to run.
5. `npm test` and `npm run lint` pass before each commit.
6. In the findings file, add a line to the entry: `- Fixed on live-test-fixes (<short sha>): <one line>; smoke:
   <batch>, not yet run.` Don't delete entries or change the Summary table's rows.
7. Commit in small groups by area, with a descriptive sentence like the repo's history, and push the branch.

## Suggested order

1. **S1 first:** F-027 (agent tokens: vision off and Hostile), F-028 (the attacker becomes the cover).
2. **S2:** F-010, F-011, F-019, F-024, F-031, F-048, F-060, F-062; F-001 and F-002 are failing smoke tests (fix from
   reading the test and the code; they're confirmed only by a local run).
3. Then by area, so one area's code is read once:
   - Builder, levels, career: F-007, F-009, F-013, F-014, F-016, F-017, F-018, F-020, F-070, F-078
   - Permissions: F-023 (with F-024 above)
   - Combat, damage, turn panel, cards: F-021, F-022, F-025, F-026, F-029, F-030, F-032–F-043, F-074
   - Dramatic Conflicts: F-044–F-047, F-049–F-055, F-069
   - Gear, wealth, vehicles, gadgets: F-056–F-059, F-061, F-063–F-067
   - Game Control and the session: F-068, F-071–F-073, F-075–F-077, F-079, F-080
   - Compat and packs: F-004, F-005, F-006, F-008, F-084 (F-012 too, sheets)
4. **Guides last:** F-081, F-082, F-083, once the fixes above have settled what the Guides should say.
5. **Leave for the local machine:** F-003 (the premades pack is rebuilt by `npm run premades`, which needs a Foundry
   sandbox). Note it in the table as "local".

## Record for the local run

Keep this table up to date as you go, so Alex can run exactly the batches the branch needs
(`npm run smoke:all -- --changed` also works from his side).

| Finding | Commit | Smoke batch(es) to run | Notes |
|---|---|---|---|

## Questions for Alex

Where the book is silent and a fix is a design choice (for example who picks the grapple benefit, F-032), make the
choice that matches the book's wording and nearby system behaviour, note it here, and carry on rather than stopping.

