# M211: Foundry VTT v13 as well as v14, the way Stonetop does it

Written for a fresh Opus 5.5 session. Read `CLAUDE.md` first. Grounded in the tree on `develop` at `86c7a97a`
(line numbers checked again at `5dc02a0b`; the `scripts/sandbox.js` change below is committed with this plan), measured
2026-12-11.

**In a cloud session** (no Foundry, no `Z:` drive, no Stonetop checkout):
- Do steps 1–7's code, `npm test` and `npm run lint`. Every smoke run (V13/V14 in §4), the bundle boot and step 8's
  triage need the Foundry machine: leave them, and say so in the ROADMAP entry ("smoke not run") as M208–M210 did.
- The core sources and Stonetop are not there. This plan quotes what it needs from them. For anything more, read
  Foundry's public API docs (`https://foundryvtt.com/api/v13/` and `/api/v14/`). Stonetop is the public repo
  `PrinceWitherdick/stonetop-pwd`: read `module/utils/foundry-compat.js` and `tests/utils/foundry-compat*.test.js` there
  (`gh api repos/PrinceWitherdick/stonetop-pwd/contents/<path>` or a shallow clone outside this checkout).
- The book text is in `.extract/` via the SessionStart hook (CLAUDE.md, "Cloud sessions"); p345, p347 and p348 are
  quoted in §1.
- Don't push to `main`; work on `develop` or a branch from it, and commit as CLAUDE.md says.

## 1. Goal and constraints

**Goal.** One codebase that installs and plays on **Foundry 13 and Foundry 14**, built the way Alex's other system,
**Stonetop** (`Z:/Foundry/FoundryVTT/Data/systems/stonetop-pwd`), does it:
- `system.json`: `"compatibility": { "minimum": "13", "verified": "14.363" }` (Stonetop: `"13"`/`"14"`).
- README "Requires" line: **"Foundry VTT v13 or v14"** (Stonetop's README l.82 wording).
- **One compat module** that every other file imports for anything the two cores spell differently, modelled on
  Stonetop's `module/utils/foundry-compat.js` (624 lines; read it whole before step 1) and its tests
  `tests/utils/foundry-compat.test.js`, `tests/utils/foundry-compat-fight.test.js`.
- **Gate on the running generation**, Stonetop's `coreGeneration()` (`Number(globalThis.game?.release?.generation) ||
  0`), not on whether a class exists: Stonetop found v13 can expose `ForcedDeletion` yet silently not apply it to a
  nested flag update (its `deletionEntry` doc comment). Feature-check (`typeof x === "function"`) only for a *method*
  that one core lacks (Stonetop's `displaceTokens` checks `scene.moveTokens`), and read it at call time (tests stub
  `canvas.regions.placeRegion`).
- Done = the whole smoke suite passes on v13 (13.351) and still on v14 (14.363), known flakes aside. This repo tests in
  Foundry, which Stonetop doesn't: unit tests that stub `game.release.generation` for 13 and 14 (as Stonetop's do) **and**
  the smoke suite on both installs.

**Where things stand.** On v13 the world launches but the system dies on import: `module/actions/agent-reset.js:7`
destructures `foundry.data.operators` (absent on 13.351), so `init` never runs. A live check of all 109 `foundry.*`/
`CONFIG.*` paths the code names (destructured ones too) on both installs, plus reading both cores and Stonetop, gives this
list of differences. It is the whole known gap; step 8 finds the rest.

| # | Difference | v14 (what the code does now) | v13 | Sites here |
|---|---|---|---|---|
| A | Delete a key in an update | `[path]: new ForcedDeletion()` | `"…-=leaf": null` | 19 operator sites, 11 files; 15 legacy `-=` sites (v14 warns on them) |
| B | Replace a value whole | `[path]: ForcedReplacement.create(v)` | `"…==leaf": v` | `agent-reset.js:33`, `falsify.js:145`, `intel.js:434` |
| C | Read a deletion back from `changed` | the plain key, value `instanceof ForcedDeletion` | `-=key` with `null` | `guarding.js:120`, `identities.js:759`, `builder-launch.js:24` (they look for `-=` only: **already wrong on v14**) |
| D | Deep equality | `foundry.utils.equals` | `foundry.utils.objectsEqual` | `check-dcs.js:199`, `codes.js:155,163`, `chat/task-card.js:423` |
| E | Who sent a query | handler's 2nd arg `{user}` | 2nd arg is only `{timeout}` | 76 `CONFIG.queries[...] =` registrations; senders in `module/queries.js`, `briefing.js:242`, `agent-builder/finish.js:251`, `chat/request-card.js:160` |
| F | Chat visibility mode | `ChatMessage.applyMode(data, mode)`, setting `core.messageMode`, modes `public/gm/blind/self` | `applyRollMode(data, mode)`, setting `core.rollMode`, modes `publicroll/gmroll/blindroll/selfroll` | `chat/cards.js:135`, `check-card.js:548–565` ("blind"), `initiative.js:392–410` ("gm"), `documents/combat.js:193–198` |
| G | Context-menu entries | `label`/`visible`/`onClick(event, target)` | `name`/`condition`/`callback(target)` | `apps/CombatTracker.js:47–115` (6 entries) |
| H | Effect duration fields | `duration {value, units, expiry, expired}` + top-level `start {time, combat, combatant, initiative, round, turn}`; prepared `remaining`, `secondsRemaining` | `duration {startTime, seconds, combat, rounds, turns, startRound, startTurn}`; prepared `type`, `remaining`; **`isTemporary` true for any effect with a status** | writers `conditions.js:146–148,179,182`, `condition-tips.js:311`, `subplot-play.js:199–200`; readers `conditions.js:112–114,135`, `condition-tips.js:95,310`, `recovery.js:82` |
| I | Expiry of timed effects | core does it (`ActiveEffect.registry`, `CONFIG.ActiveEffect.expiryAction = "delete"`) | **nothing ever expires** | `conditions.js:32`, `effect-registry.js` |
| J | Region shapes | `cone`, `ring`, `line`, … ; polygon `origin`; Region `displayMeasurements` | only `rectangle`, `circle`, `ellipse`, `polygon` (no `origin`); no `displayMeasurements` | cone writers `area.js:208`, `security.js:330` (both become squares, see "Rules as written"); origin `area.js:233`; readers `area.js:147,158,298,1060`, `area-rings.js:49`, `effects.js:569–600`, `hazards.js:997,1159`; creators in step 6 |
| K | Pick a spot for a Region | `canvas.regions.placeRegion(data, {create:false, …})` | no such method | `area.js:362` (`pickPoint`), `:386` (`pickBlast`, uses `onMove`) |
| L | A status effect by its id (found in the live test, F-322) | `CONFIG.statusEffects[id]` (a Proxy that also answers to ids) | a plain array: `[id]` is always undefined | `statusConfig` in `conditions.js`, `condition-tips.js`, `FluidInitiativeApp.js` |

Checked and the same on both: every core method the system overrides (`_configureFilterEffect`, `_getTooltipText`,
`_refreshState`, `_getSegmentStyle`, `_getGridHighlightStyle`, `_getCombatContextOptions`, `_getEntryContextOptions`,
`_onStartTurn`/`_onEndTurn`/`_onStartRound`, `_sortCombatants`, `EDIT_PARTS`, `getDefaultArtwork`, `_prepareSubmitData`,
`JournalEntryPageProseMirrorSheet`); typed Combatant `system`; `ImagePopout({src, window})`; `_stats.compendiumSource`;
DialogV2 button `callback`; `CONFIG.queries`; `RegionDocument#testPoint`. No `Scene#moveTokens` or `teleport` here.

**Core sources** (read, don't guess): v14 `Z:/Foundry/Foundry Virtual Tabletop/resources/app/{client,common}`, v13
`Z:/Foundry/Foundry VTT 13/{client,common}`. Key: `client/documents/active-effect.mjs` (both; v14 l.892–960 expiry +
`getEffectStart`, v13 l.190–260 `_prepareDuration`, l.303 `isTemporary`, l.614–646 `getInitialDuration`/`_preCreate`),
v14 `client/helpers/active-effect-registry.mjs` (`refresh`, l.107–150), v14 `client/documents/combat.mjs` (refresh calls
l.212–1077), v14 `client/canvas/layers/regions.mjs` (`placeRegion`), `common/data/data.mjs` (shapes), v13
`common/utils/helpers.mjs` l.283, 911–974 (`-=`/`==`), v13 `dist/sessions.mjs` (login: PBKDF2).

**Hard rules.**
- Only `module/foundry-compat.js` (and the v13 expiry engine it drives) names a v14-only or v13-only API. ESLint enforces
  it (step 1).
- **v14 output stays byte-for-byte what it is now**, except: row A/B/C's legacy spellings, which move to the v14 operators
  (that removes v14 deprecation warnings, as Stonetop did); and the two rules below, which change both cores.
- **Rules as written (Alex, 2026-12-11: "follow the rules as closely as written").** Where the cores leave a rules
  matter open, the book decides, on both cores:
  - **Round durations, p348 "Full-Round Effects"** (`.extract/pages/348.txt`): a span of rounds runs "from the start of
    the prompting character's Initiative Count during the current round to the start of the prompting character's
    Initiative Count during the following round". The *prompting* character is whoever's action brought the effect
    (the attacker whose trick sickened the target), not the bearer and not whoever is acting when a button is
    clicked. Initiative Counts move every round in Spycraft (`docs/rules/combat.md:33`), so the end is tied to the
    prompter's **combatant**, never to a turn index. v14's `turnStart` expiry already ends at the turn of
    `start.combatant` (v14 `active-effect.mjs:903–918`), which `getEffectStart()` fills with whoever is acting now;
    M211 fills it with the prompter instead, when the code knows one.
  - **Cones, p345–347** (`.extract/pages/345.txt` l.32–34, the "Standard Cone Area" diagram on 347): a blast is "a
    circle or a 90-degree cone" of grid squares, and the damage code already counts squares (`module/rules/areas.js:197`
    `coneRing`). A cone Region is drawn as the squares it reaches, outlined along the grid lines, as blasts already are
    (`area.js:229–234` `blastShape`, p346), on both cores. No Region uses core's `cone` shape any more.
  - Where the book says nothing, keep v14's present behaviour on both: a rounds effect outside a fight ends once the
    clock passes `value × CONFIG.time.roundTime` s (the system sets `roundTime` to 6, p367; core's is 0, F-292/F-323); v13 Regions show no on-map measurements (`displayMeasurements` is
    v14-only and not a rule).
- Project conventions (CLAUDE.md): tabs, double quotes, LF; system id only via `module/system-id.js`; CSS `spycraft-`;
  new strings in `languages/en.json` by hand (memory "en.json hand format"); pure code in `module/rules/` with tests in
  `tests/rules/` (the pure compat helpers' header says "core-version glue, no book page"); layout rules apply to anything
  drawn (the v13 picker draws on the canvas only, no DOM).
- A claimed user id in query data is **the sender's own word**: never take it for a GM's (Stonetop's `queryAsker`).
- **Parallel sessions** may be editing this tree (`git status` showed others' uncommitted edits in
  `module/actions/condition-play.js`, `module/actions/scene.js`, `tests/foundry/*.smoke.js`). Re-read a file right before
  editing; never revert edits you didn't make. Smoke runs take `Z:\tmp\spycraft-smoke-lock` (smoke:all takes it itself;
  by hand only round `npm run smoke`; never mkdir it before `smoke:all`).
- Don't commit unless Alex asks; don't push, tag or publish the wiki.

**Non-goals.** v12 or older; v13- or v14-only features; changing any rule; a v13 job in CI (CI runs no Foundry).

**Already done (uncommitted, keep).** `scripts/sandbox.js` builds the sandbox world for whichever Foundry `FOUNDRY_APP`
points at (`coreVersion`/`compatibility` from its `package.json`) and, on v13, stores the test users' empty password as
v13 checks it (`pbkdf2Sync("", "spycraftsmoke", 1000, 64, "sha512")` + `passwordSalt`). The v14 boot batch passes with it
(7/7).

## 2. File map

### New
- **`module/foundry-compat.js`**: everything below that touches Foundry globals, each read through `globalThis` so a
  vitest run with stubbed globals works (Stonetop's pattern). Port Stonetop's functions where they fit (same names, our
  conventions, our doc comments; keep their reasons):
  - `coreGeneration()`.
  - A/B/C: `deletionEntry(path)` → `[key, value]`, `deletionUpdate(path)` → `{key: value}`, `replacementEntry(path,
    value)`, `replacementUpdate(path, value)`, `isForcedDeletion(value)`, `deletionTarget(key, value)`,
    `changedKeys(changes)`, plus `deletedIn(changes, path)`: whether an update's `changes` delete `path` in either
    spelling (for row C's three hooks).
  - D: `deepEquals(a, b)`.
  - E: `queryAsker(data, context, users, {allowGm})` (Stonetop's), `withAsker(handler)` → `(data, context) =>
    handler(data, {...context, user: queryAsker(data, context)})`, and `askerData(data)` → `{...data, userId:
    game.user.id}` for senders.
  - F: `currentChatMode()`, `chatModeIsPublic()`, `applyChatMode(data, mode)` (v14 `ChatMessage.implementation.applyMode`;
    v13 `applyRollMode` with the mode translated), `chatMode(name)` mapping the code's v14 names (`"public"`, `"gm"`,
    `"blind"`, `"self"`) to v13's (`"publicroll"`, `"gmroll"`, `"blindroll"`, `"selfroll"`), and `rollMessageOptions(mode)`
    → `{messageMode}` or `{rollMode}` for `Roll#toMessage`.
  - G: `contextMenuEntry({label, icon, visible, run})` (Stonetop's, both spellings on one entry).
  - H: `effectTiming(value, units, {prompter} = {})` (fields to write), `effectDuration(effect)` (v14-shaped read),
    `effectStart(effect)`, `isTimed(effect)` (v13: has a finite duration, so a bare status isn't "temporary", as on v14).
    `prompter` is an Actor or token document (or uuid) whose action brought the effect (p348). The start is
    `promptedStart(prompter)`: in a started combat where the prompter has a combatant, `{time: worldTime, combat,
    combatant: <prompter's combatant id>, initiative: <its initiative>, round: combat.round, turn: <its turn index this
    round>}`; with no prompter, or none in the fight, `ActiveEffect.getEffectStart()` (v14) / the same fields from the
    current combatant (v13). Before writing it for v14, read v14 `_prepareDuration` for rounds and confirm `remaining`
    counts from `start.round`/`start.turn` so that a start whose turn has already passed this round still runs to the
    prompter's count next round; adjust `round`/`turn` if not. v14 writes it to `start`; v13 writes
    `duration.{startTime, startRound, startTurn, combat}` plus `flags.<id>.start` (the whole object: v13 has no field for
    the combatant).
  - I: `hasCoreExpiry()` → `coreGeneration() >= 14`.
  - J: `regionData(data)` (v14 unchanged; v13: each polygon `origin` → `flags.<id>.shapes[i].origin`; drop
    `displayMeasurements`), `regionShape(region, i = 0)` (the shape as v14 holds it, the origin merged back on v13).
  - K: `placeRegion(data, options)`: `canvas.regions.placeRegion` when it's a function, else the v13 picker.
- **`module/rules/core-compat.js`** (pure): `deletionKey`/`replacementKey` string helpers; `toV13Duration(duration,
  start)` (`rounds`→`rounds`, `turns`→`turns`, `seconds|minutes|hours|days`→`seconds` ×1/60/3600/86400, null value → no
  end); `fromV13Duration(source, prepared)` → `{value, units, expiry, remaining, secondsRemaining}` (rounds → `units:
  "rounds"`, `expiry: "turnStart"`; seconds → the largest of days/hours/minutes/seconds that divides it); `roundsElapsed`;
  `dueAtTurnStart({value, start}, {round, combatantId})` (p348: due when the combatant starting its turn is
  `start.combatant` and `round - start.round >= value`) and `dueByTime(effect, worldTime, roundTime)` (out of a fight,
  or for minutes/hours: due once the clock passes the end), mirroring v14's registry `refresh` + `isExpiryEvent`.
- **`module/rules/areas.js`** gains `coneSquares({origin, direction, increment, rings, fromEdge})`: every square whose
  `coneRing` is `0..rings`, cited p345–347, tested in `tests/rules/` beside `coneRing`'s tests, so the drawn cone and the
  damage read the same squares. (Check `squaresOutline` takes any set of squares, holes and all; if it assumes a blast's
  convex block, extend it and test it.)
- **`module/actions/effect-expiry.js`**: v13's expiry, idle when `hasCoreExpiry()`. The active GM
  (`game.users.activeGM?.isSelf`) deletes due effects from `SpycraftCombat#_onStartTurn` (`module/documents/combat.js:663`,
  same moment as v14's `turnStart` refresh): on **every** actor in the scene, the effects whose
  `flags.<id>.start.combatant` is the combatant starting its turn (p348; a missing start combatant falls back to the
  bearer's, as v14 does for a start in another combat), and on `updateWorldTime` for actors not in a started combat, with
  `deleteEmbeddedDocuments("ActiveEffect", ids)` and no `replacedOptions()`, so the system's "condition ended" handling
  runs as on v14.
- **v13 picker** (inside `foundry-compat.js`, or `module/apps/region-picker.js` if over ~80 lines): `PIXI.Graphics`
  preview on `canvas.controls` drawn from the data's shapes; `pointermove` on `canvas.stage` moves it (snap with
  `canvas.grid.getSnappedPoint(p, {mode: CONST.GRID_SNAPPING_MODES.CENTER})`); with `onMove`, call `onMove({shape,
  position})` where `shape.updateSource(next)` replaces the preview's shape; left click resolves `{shapes: [shape]}`;
  right click or Escape resolves `null`; always removes its listeners and graphics.
- **`tests/foundry-compat.test.js`**: every function on generation 13 and 14 with stubbed globals (Stonetop's style:
  "uses the `-=leaf`/null form on v13 even though the operator class exists", both spellings read back, `queryAsker`
  never takes a claimed GM, context-menu entry answers both cores, chat-mode mapping both ways).
- **`tests/rules/core-compat.test.js`**: the pure functions (duration both ways and round trip; expiry in a fight, out of
  one, started before the fight; cone polygon closes and spans its angle).

### Modified
`system.json`; `eslint.config.js`; `spycraft.js`; `module/queries.js`; `module/actions/{agent-reset,body-checks,
condition-play,conditions,falsify,hang-time,initiative,intel,npc-play,resource-picks,check-dcs,codes,condition-tips,
recovery,subplot-play,effect-registry,area,area-rings,effects,hazards,security,explosives,weapon-handling,guarding,
identities,combat-actions,conflict-scenes,cover-feats,directed,environment,events,scenery-stash,wheels,briefing}.js`;
`module/apps/{CombatTracker,builder-launch}.js`; `module/apps/agent-builder/finish.js`; `module/chat/{cards,check-card,
task-card,request-card}.js`; `module/documents/combat.js`; `module/world-store.js`; tests in step 7; docs in step 10.

## 3. Steps

**Step 0: manifest + harness.** `system.json` minimum `"13"` (verified stays `"14.363"`). Check `git diff
scripts/sandbox.js` shows the change above. Run the V13 boot (§4): it must fail only on the dead import (`"spycraft-v2-pwd.agentSheet"
is not a registered game setting`).

**Step 1: the compat module, its tests, the lint rule.** Write `module/foundry-compat.js`, `module/rules/core-compat.js`
and both test files (no call sites yet). In `eslint.config.js`, for `module/**/*.js` except `module/foundry-compat.js`
and `module/actions/effect-expiry.js`, add `no-restricted-properties` / `no-restricted-syntax` entries (beside
`bareDialog`) that reject: `.operators`, `.ForcedDeletion`, `.ForcedReplacement`, `utils.equals`, `.getEffectStart`,
`.getInitialDuration`, `ActiveEffect.registry`, `.placeRegion`, `.applyMode`, `.applyRollMode`, string literals
`"messageMode"` and `"rollMode"`, an object key `"-="`-prefixed or a template literal containing `.-=` or `-=` (legacy
deletion), `Property[key.name="type"][value.value="cone"]`, `Property[key.name="displayMeasurements"]`, and member reads
`.duration.value`, `.duration.units`, `.start.round`. Each message names the compat function to use. Run `npm run lint`:
it now lists every site steps 2–6 must fix (expected; keep the list as the to-do).

**Step 2: rows A–D.**
- `[path]: new …ForcedDeletion()` → `...deletionUpdate(path)`; `Object.fromEntries(xs.map((k) => [p(k), new
  …ForcedDeletion()]))` → `Object.fromEntries(xs.map((k) => deletionEntry(p(k))))`; a value that's data *or* a deletion
  (`next ?? new ForcedDeletion()`) → `next != null ? { [path]: next } : deletionUpdate(path)` keeping the old truthiness
  (`conditions.js:283` `??`; `initiative.js:199,356` `.length`). Sites: `agent-reset.js:7,33,34`, `body-checks.js:86,96`,
  `condition-play.js:369,392`, `conditions.js:283`, `hang-time.js:110,350`, `initiative.js:199,356`, `npc-play.js:465`,
  `resource-picks.js:281`, `documents/combat.js:562`.
- `module/world-store.js:168` hands `storeChanges(before, after, remove)` a factory for the deleting *value* (l.75). Make
  it a factory for the *entry* (`(path) => deletionEntry(path)`) and build the update from entries; update any tests of
  `storeChanges` (grep `tests/`).
- Legacy `-=` writes → `deletionUpdate`: `combat-actions.js:715`, `conflict-scenes.js:245`, `cover-feats.js:144`,
  `directed.js:94`, `environment.js:499,626`, `events.js:1391`, `hazards.js:117,119` (keys inside a nested object: rebuild
  as dotted paths), `hazards.js:1427,1459`, `scenery-stash.js:155`, `wheels.js:213`.
- B: `agent-reset.js:33` `system: …create(system)` → `...replacementUpdate("system", system)`; `falsify.js:145`;
  `intel.js:434` (`ownership`).
- C: `guarding.js:120`, `identities.js:759`, `builder-launch.js:24` → `deletedIn(changes, path)` / `changedKeys`.
- D: `deepEquals` at `check-dcs.js:199`, `codes.js:155,163`, `chat/task-card.js:423`.

**Step 3: row E, queries.** Senders send who's asking: `askActiveGm` and `askAnswerer` (`module/queries.js:23,80`),
`briefing.js:242`, `agent-builder/finish.js:251`, `chat/request-card.js:160` pass `askerData(data)`. Handlers: rather
than editing 76 registrations, wrap them once. In `spycraft.js`, at `ready` (after every `init` registration), replace
each `CONFIG.queries` entry whose key starts with `${SYSTEM_ID}.` with `withAsker(handler)` and log (`console.warn`) any
system query registered later (none expected; `rg "CONFIG\.queries\[" module` and check each registers in `init`).
`askOrRun` (`queries.js:41`) already passes `{user: game.user}` locally: leave it. Any handler that trusts `user.isGM`
keeps working: `queryAsker` never yields a claimed GM.

**Step 4: rows F–G.**
- `chat/cards.js:135` → `applyChatMode(data, mode ?? currentChatMode())`; the `mode`/`messageMode` options callers pass
  stay in v14 names (`check-card.js:565` "blind", `initiative.js:410` "gm"), translated inside `applyChatMode` /
  `rollMessageOptions`. `initiative.js:410` passes options to a roll post: if it's `Roll#toMessage`, use
  `rollMessageOptions`.
- `apps/CombatTracker.js:47–115`: each entry → `contextMenuEntry({label, icon, visible, run})`. Read v13's
  `_getEntryContextOptions` target (`HTMLElement` with `dataset.combatantId`, Stonetop's `jQuery: false` note) and make
  `combatantOf(...args)` read it on both.

**Step 5: rows H–I, effects.**
- Writers → `effectTiming`: `conditions.js:179` (`duration: durationOf(rounds), start: ActiveEffect.getEffectStart()` →
  `...effectTiming(rounds)`), `conditions.js:182` and `condition-tips.js:311` (pre-create `updateSource`: check v14's
  `_preCreate` sets `start` itself and keep v14's output identical), `subplot-play.js:199–200`. `durationOf`
  (`conditions.js:146–148`) stays the v14-shape builder `effectTiming` uses.
- Readers → `effectDuration`/`effectStart`/`isTimed`: `conditions.js:112–114` (`outlasts`), `:135` (`heldSince`),
  `condition-tips.js:95` (`effectRounds`), `:310`, `recovery.js:82`.
- **The prompter (p348).** `addStatuses`, `addStatus`, `addStatusFor`, `addStatusWithAdds`, `gainConditionOn` and
  `statusEffectChange` (`conditions.js:159–375`) take an optional `prompter` and pass it to `effectTiming`, including
  when a held status is lengthened (`conditions.js:179`: the longer length restarts from the new prompter's count).
  Then go through the 33 calls that give a length in rounds (`rg "(addStatus|addStatuses|addStatusFor|addStatusWithAdds|gainConditionOn)\(" module`,
  those with `rounds`) and pass the character whose action brought it wherever the call site knows one: an attack,
  trick or damage card's attacker (the card's flags), a save card's source, a feat's or class ability's user, a
  hazard's or gadget's owner. Where the effect has no prompting character (a GC's hand-applied status, the environment),
  pass nothing. Keep a list of each call and what it passes for the ROADMAP entry.
- `effect-registry.js`: return 0 unless `hasCoreExpiry()`; reach the registry through compat.
- `module/actions/effect-expiry.js`, called from `SpycraftCombat#_onStartTurn` and an `updateWorldTime` hook; register
  it in `spycraft.js` beside `registerEffectRegistry`. `CONFIG.ActiveEffect.expiryAction = "delete"` stays.

**Step 6: rows J–K, Regions.**
- **Cones as squares (p345–347), both cores.** `regionData` in `area.js:204–217` with a `rotation` (a cone) and
  `security.js:330` build a `polygon` from `squaresOutline(coneSquares(...))` (×`grid.size`, as `blastShape` does), with
  the cone's own numbers in `flags.<id>.cone = {origin, direction, increment, rings, fromEdge}` (squares) and the
  polygon's `origin` at the cone's origin. `areaShape` (`area.js:157–167`) and `effects.js:578` (the cone look) read the
  flag, not `shape.type === "cone"`. The cone follows the mouse in `pickPoint`'s preview the same way `pickBlast` redraws
  its squares (`onMove`). A cone placed on a v14 world before M211 still reads: keep a fallback in `areaShape` for an
  old `type: "cone"` shape.
- Every create and shape update goes through `regionData(...)`: `area.js:266` (`createRegion`), `area.js:347`
  (`onRegionQuery`, **after** `safeRegionData`), `hazards.js:319,353,1160`, `security.js:169` (via `createRegion`) and
  `:204` (`region.update({shapes})` → `region.update(regionData({shapes, flags}))`), `explosives.js:134`,
  `weapon-handling.js:236` (via `createRegion`). Players send v14-shaped data; only the client that calls
  `createEmbeddedDocuments` adapts it, so `module/rules/areas.js` `safeRegionData` (l.876–890, pure, v14-shaped) is
  unchanged.
- Readers → `regionShape(region)`: `area.js:147,158,298,1060`, `area-rings.js:49`, `effects.js:569–600` (incl. the cone
  look at `:578`), `hazards.js:997` and `:1159` (clones `_source.shapes[0]`: read through `regionShape`, write through
  `regionData`), and any `security.js` reader of a device shape.
- `pickPoint` (`area.js:359–367`) and `pickBlast` (`:380–397`) → `placeRegion` from compat; write the v13 picker.

**Step 7: tests that read v14 shapes.**
- `duration.value`/`duration.units` → `effectDuration(effect)`: `combat.smoke.js:436,438`,
  `m155-conditions.smoke.js:64,65,125,146`, `m47-subplots.smoke.js:90,91`.
- `canvas.regions.placeRegion` stubs (`field-gear.smoke.js:215–224`, `m126-long-tail.smoke.js:42–47`,
  `m145-gear.smoke.js:163–169`, `m53-gear.smoke.js:27–28`) work on both, because compat checks for the method at call time.
- `tests/foundry/helpers.js:519–526` (`advanceClock`): say both cores.
- New smoke tests (both cores, nearest batch: `m155-conditions`, `areas`, `npc`/`m47`, `combat`):
  a 2-round condition a shooter's trick gives a target ends at the start of the **shooter's** Initiative Count 2 rounds
  later, not the target's (p348); the same condition applied by an Apply click after the shooter's turn has passed still
  ends at the shooter's count; with counts moved between rounds (fluid Initiative), it still ends at the shooter's
  turn; lengthening a held status restarts it from the new prompter; out of a fight,
  advancing the clock `3 × CONFIG.time.roundTime` s ends a 3-round condition; a subplot's minutes-long effect ends when
  the clock passes it; a cone area's Region covers exactly the squares `coneSquares` gives and hits the same tokens on
both cores, and an old v14 `type: "cone"` Region still reads; a blast's rings find
  Ground Zero; agent reset empties `system` and the system's flags; a **player's** region query (Place the blast as the
  Player user) is answered (row E); a combat tracker menu entry runs (row G); a check posted "blind" is whispered to the
  GC (row F).

**Step 8: whole suite on v13, then triage.** V13 full (§4). Each failure: run its batch alone on v13 and on v14. Fails on
v13 only → a version difference: add a compat function (and an ESLint entry if it's a spelling), a row to the table in
`docs/design/architecture.md`, and a unit test. Fails on both → not M211's; note it. Likely places: Token HUD, ruler and
tooltip overrides (`architecture.md:7443,7532` call them "Unsure"), ProseMirror journal sheet, core-themed CSS. Repeat until
only the known flakes (MEMORY.md list) remain, each passing alone.

**Step 9: v14 regression.** `npm test`, `npm run lint`, `npm run build`, V14 full, and the bundle boot on both
(`npm run smoke -- --bundle --batch boot`, with and without `FOUNDRY_APP`). Nothing may newly fail on v14, and the v14 run
must log no new deprecation warnings (the legacy `-=` ones should be gone).

**Step 10: docs.**
- `README.md:7` → "Requires Foundry VTT v13 or v14." Same in `wiki/Installing.md:3` and `wiki/Home.md:3`; `npm run
  wiki` builds clean (don't publish).
- `CLAUDE.md`: l.3 "A Foundry VTT **v14** game system" → "v13 and v14"; add M211 to the milestone paragraph; under
  "Code conventions" a line: "**Core versions:** anything Foundry 13 and 14 spell differently goes through
  `module/foundry-compat.js` (gated on `coreGeneration()`, as in Stonetop); ESLint rejects the raw spellings elsewhere."
- `docs/design/architecture.md`: a "Core versions" section (the table, gating rule, query wrapping, v13 expiry, v13
  Regions, picker); fix l.1059 ("v14 Regions"), l.4904 (registry is v14's), l.7443 and l.7532.
- `docs/testing.md`: running on v13 (`FOUNDRY_APP`), and `--changed` (V13 note below).
- `docs/ROADMAP.md`: `## M211: Foundry 13 as well as 14 (built …)` after M210: what was run on each core, the counts,
  what failed and why.
- `CHANGELOG.md` `[Unreleased]`: "Runs on Foundry VTT v13 as well as v14 (M211)." and, under the combat heading, that a
  condition lasting rounds now ends at the start of the prompting character's Initiative Count (p348) and cone blasts
  are drawn as the squares they reach (p345–347).
- `docs/rules/combat.md`, Conditions section: a line on p348's full-round span and the prompter, beside "the longer of
  the two durations applies".

## 4. Verification

PowerShell, repo root. Hold the lock by hand only around `npm run smoke`.

```powershell
# V14 batch
New-Item -ItemType Directory Z:\tmp\spycraft-smoke-lock | Out-Null
try { npm run smoke -- --batch boot } finally { Remove-Item Z:\tmp\spycraft-smoke-lock -Recurse -Force -Confirm:$false }

# V13 batch: the same with the v13 app
New-Item -ItemType Directory Z:\tmp\spycraft-smoke-lock | Out-Null
try { $env:FOUNDRY_APP = "Z:/Foundry/Foundry VTT 13"; npm run smoke -- --batch boot }
finally { Remove-Item Env:FOUNDRY_APP; Remove-Item Z:\tmp\spycraft-smoke-lock -Recurse -Force -Confirm:$false }

# V13 full / V14 full (smoke:all takes the lock itself)
$env:FOUNDRY_APP = "Z:/Foundry/Foundry VTT 13"; npm run smoke:all; Remove-Item Env:FOUNDRY_APP
npm run smoke:all
```

**V13 note:** before the first V13 full run, read `docs/testing.md` on `--changed`. If a full run records itself as the
baseline `--changed` compares with, a v13 run must not replace the v14 one (save and restore that record, or run v13 batch
by batch with `npm run smoke -- --batch <name>`).

**API re-check:** the scratch script
`C:\Users\NCG-User\AppData\Local\Temp\claude\s\051387288048\scratchpad\api-gap.mjs` checks every `foundry.*`/`CONFIG.*`
path the code names against a running core. If the scratchpad was cleared, rebuild it: walk `module/**/*.js` and
`spycraft.js`, collect dotted paths and destructured names, `withSandbox` from `scripts/sandbox.js`, evaluate each path
in the page. On v13 it may report only paths inside `module/foundry-compat.js` and `CONFIG.ActiveEffect.expiryAction`.

| After | Must hold |
|---|---|
| 0 | V13 boot fails only on the unregistered setting; V14 boot 7/7. |
| 1 | `npm test -- tests/foundry-compat.test.js tests/rules/core-compat.test.js` passes; `npm run lint` lists only the sites steps 2–6 fix. |
| 2–6 | After each: `npm run lint` has none of that step's sites left; `npm test`; V14 `npm run smoke:all -- --changed <files>`. |
| 5 | V13 boot 7/7, 0 page errors, 0 invalid documents. Then V13 `--batch layout` passes. |
| 7 | The new smoke tests pass on both cores. |
| 8 | V13 full: only the known flakes, each passing alone. Record counts in the ROADMAP. |
| 9 | `npm test`, `npm run lint`, `npm run build` clean; V14 full as before M211; bundle boot on both. |
| 10 | `npm test` (templates/localization) and `npm run wiki` clean. |

## 5. Decisions

Decided (Alex, 2026-12-11): work as Stonetop does (full support on both, generation-gated, one compat module, "v13 or
v14"), and where a choice is a rules matter, follow the book as closely as written (§1 "Rules as written": p348 for
durations, p345–347 for cones). Both rules change v14 too; record that in the ROADMAP and CHANGELOG entries.

Also decided (Alex, 2026-12-11), so nothing is open:
1. **Animation-module batches** (`--modules sequencer,socketlib,autoanimations,JB2A_DnD5e`, Dice So Nice) run on v13
   only if the installed modules' `module.json` allows 13; otherwise the ROADMAP says they're untested on 13.
2. **A call with no clear prompter** (step 5's list): if a call site's prompting character is arguable (an ally's aid, a
   chain of effects), pick the character whose action the book's text for that rule names, cite the page in a comment,
   and list it in the ROADMAP entry for Alex to check.
