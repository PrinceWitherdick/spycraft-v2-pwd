# PLAN: live test of the whole system before it goes to players

Written for a fresh Opus 5.5 session. Read `CLAUDE.md` first. Grounded in `develop` at `828ef0bf` (2026-12-11). Alex
approved it on 2026-12-11. It sits beside `PLAN.md`, which holds another plan (the book-text one); leave that file alone.

## Context

Nothing has been released. The smoke suite (203 batches, ~1,800 tests) tests one mechanic at a time, through API
shortcuts, with test-only settings, one GC and one player. No full `smoke:all` has run since 2026-12-02; 65 commits have
landed since (M208–M211 and ~15 refactors of `rollAttack`, `rollSkillCheck`, `deriveOnce`, `deriveNpc`, conflict actions,
sheets and cards). Foundry 13 has never run at all. The one earlier live test (one agent to Level 20, GC only) found 14
bugs the suite missed (`PLAN-level-20-fixes.md`), of three kinds: choices nobody is asked for; the sheet, the dialog's
estimate and the roll disagreeing; things that only show high-level and multiclassed.

This plan plays the system as a GC and as players would, in a real Foundry sandbox, and writes down what is wrong.

## 1. Goal and constraints

**Goal.** Exercise every player-facing and GC-facing feature through the UI on Foundry 14, with real default settings and
real logged-in players, then a short pass on Foundry 13. Output: a findings file with a repro for each finding, and a
ledger saying what was covered.

**Decided by Alex (2026-12-11).**

- **Record only.** Change no system code, test, pack, template, style or doc. No fixes, however small.
- **Foundry 14 in full, Foundry 13 short** (§3, phase 12).
- **Every feat, one by one** (all 314), automated or not.

**Hard rules.**

- Files you may create or change: anything under `.smoke/live/` (git-ignored), and `docs/plans/live-test-findings.md`.
  Nothing else. Don't commit, push or tag.
- **No book text anywhere tracked.** Findings cite the page ("p178") and say the rule in your own words. Screenshots that
  show imported book text stay under `.smoke/` and are never uploaded, sent or attached. Print counts and shapes from the
  importer, never its text.
- Rule pages: `.extract/pages/NNN.txt`, where NNN is the page as cited in `system.source` (already PDF page = printed + 2;
  don't add the offset again). Missing page: `npm run extract -- --pages a-b`. Supplements: `.extract/books/<key>/`.
  `docs/rules/` summarises each chapter. **The book is the oracle**, not the pack text and not the Guides.
- GC, never GM, in everything you write.
- Don't import `tests/foundry/harness.js` or `helpers.js` into a live page: the harness answers every dialog itself and
  forces test settings (`harness.js:395–412`: Classic NPC sheets, `turnPanelOpens` off, `conflictAutoAdvance` off). The
  live test runs on the **real defaults**; that is half its value. `tests/foundry/dom.js` is safe to import.
- Sandboxes: `SMOKE_ROOT=Z:/tmp/spycraft-live`, `SMOKE_PORT=31500` (a second one at once: 31600). Never touch
  `Z:\tmp\foundry-verify` (another project's live server, port 30001) or the real worlds in `Z:\Foundry\FoundryVTT\Data`.
  Don't create `Z:\tmp\spycraft-smoke-lock` by hand; `smoke:all` takes it itself. Don't run a smoke run and a live
  sandbox at once (they starve each other).
- At most two sandboxes at a time. Other Claude sessions may edit this tree: a sandbox copies the checkout when it is
  built, so write `git rev-parse --short HEAD` and the dirty-file count in the ledger at each sandbox start.
- Shell: PowerShell for commands (Bash mangles `$vars` here). Run the driver with `run_in_background`.

**Non-goals.** Fixing anything. A fix plan (Alex asks for that afterwards). M211's steps 8–9 (a full v13 `smoke:all`).
Master classes (not in the book's core; none in the packs). The rename the Spycraft name needs. Retaking wiki pictures.

## 2. Architecture and file map

```
.smoke/live/
  live.mjs            the driver: one sandbox, several logged-in pages, runs command files
  run.mjs             queue one command file, wait, print its result
  lib/*.js            page-side helpers, run on every page after it joins (sorted by name)
  c/<phase>/NN-x.js   command files, kept as the repro for findings
  s/<phase>/          a session: in/ out/ done/ shots/
  ledger.jsonl        one line per case
  feats.json          the feat worksheet (step 1.3)
docs/plans/live-test-findings.md   the deliverable (tracked location, left uncommitted)
```

### 2.1 `live.mjs`

Reuses `scripts/sandbox.js` (`withSandbox`, `joinGame`, `describe`, `GM_ID`, `PLAYER_ID`). The sandbox world has a
password-less Gamemaster (role 4) and "Player" (role 1). Each start is a **fresh world**, deleted at the end: every phase
stages itself.

```js
// node .smoke/live/live.mjs <session dir> [--modules a,b] [--headed]
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { SYSTEM_ID } from "../../module/system-id.js";
import { GM_ID, PLAYER_ID, describe, joinGame, withSandbox } from "../../scripts/sandbox.js";

const here = import.meta.dirname;
const dir = resolve(process.argv[2]);
const option = (name) => { const at = process.argv.indexOf(`--${name}`); return at > 0 ? process.argv[at + 1] : null; };
const modules = option("modules")?.split(",") ?? [];
for (const sub of ["in", "out", "done", "shots"]) mkdirSync(join(dir, sub), { recursive: true });
const lib = readdirSync(join(here, "lib")).filter((file) => file.endsWith(".js")).sort()
	.map((file) => readFileSync(join(here, "lib", file), "utf8"));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const AsyncRun = ({ source }) => new (Object.getPrototypeOf(async () => {}).constructor)("L", source)(globalThis.L);

await withSandbox({ headless: !process.argv.includes("--headed"), modules, consoleErrors: false }, async ({ page: gc, browser, port }) => {
	const pages = new Map();
	// Once per page: what Node does for it.
	async function wire(page, who, userId) {
		const entry = { page, who, userId, logged: [] };
		page.on("pageerror", (error) => entry.logged.push(`page: ${error.stack ?? error.message}`));
		page.on("console", (message) => { if (["error", "warning"].includes(message.type())) entry.logged.push(`${message.type()}: ${describe(message)}`); });
		await page.exposeFunction("shot", async (name, clip) => { await page.screenshot({ path: join(dir, "shots", `${name}.png`), ...(clip ? { clip } : {}) }); return `${name}.png`; });
		await page.exposeFunction("viewport", (width, height) => page.setViewportSize({ width, height }));
		await page.exposeFunction("realKey", (key) => page.keyboard.press(key));
		await page.exposeFunction("realClick", (x, y, options) => page.mouse.click(x, y, options ?? {}));
		await page.exposeFunction("realType", (text) => page.keyboard.type(text));
		await page.exposeFunction("setFiles", (selector, path) => page.setInputFiles(selector, path));
		pages.set(who, entry);
		return entry;
	}
	// After every join or reload: the page's own L, then the library.
	async function prime(entry) {
		await entry.page.evaluate(async ({ id, who }) => {
			const dom = await import(`/systems/${id}/tests/foundry/dom.js`);
			const L = globalThis.L = { ...dom, id, who, notes: [], errors: [] };
			for (const kind of ["info", "warn", "error"]) {
				const original = ui.notifications[kind].bind(ui.notifications);
				ui.notifications[kind] = (message, ...rest) => { L.notes.push(`${kind}: ${message}`); return original(message, ...rest); };
			}
			addEventListener("error", (event) => L.errors.push(String(event.error?.stack ?? event.message)));
			addEventListener("unhandledrejection", (event) => L.errors.push(String(event.reason?.stack ?? event.reason)));
			for (const node of document.querySelectorAll("[class*=tour]")) node.remove();
		}, { id: SYSTEM_ID, who: entry.who });
		for (const source of lib) await entry.page.evaluate(AsyncRun, { source });
	}
	async function pageFor(who) {
		if (pages.has(who)) return pages.get(who);
		const userId = who === "player" ? PLAYER_ID : await gc.evaluate((name) => game.users.getName(name)?.id ?? null, who);
		if (!userId) throw new Error(`No user named ${who}`);
		const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		const entry = await wire(await context.newPage(), who, userId);
		await joinGame(entry.page, port, userId);
		await prime(entry);
		return entry;
	}
	await prime(await wire(gc, "gc", GM_ID));
	writeFileSync(join(dir, "out", "ready.json"), JSON.stringify({ port }));
	console.log(`READY on port ${port}`);
	for (;;) {
		const next = readdirSync(join(dir, "in")).sort()[0];
		if (!next) { await sleep(200); continue; }
		if (next === "quit") break;
		const source = readFileSync(join(dir, "in", next), "utf8");
		const [, verb = "as", who = "gc"] = /^\/\/ @(as|leave|join|reload) (.+?)\s*$/.exec(source.split("\n")[0]) ?? [];
		const started = Date.now();
		let result;
		try {
			const entry = await pageFor(who);
			if (verb === "leave") await entry.page.goto(`http://localhost:${port}/join`);
			else if (verb === "join") { await joinGame(entry.page, port, entry.userId); await prime(entry); }
			else if (verb === "reload") { await entry.page.reload(); await entry.page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120_000 }); await prime(entry); }
			const value = verb === "leave" ? "left" : await Promise.race([entry.page.evaluate(AsyncRun, { source }), sleep(15 * 60_000).then(() => { throw new Error("no result after 15 minutes"); })]);
			result = { ok: true, value };
		} catch (error) {
			result = { ok: false, error: String(error.stack ?? error) };
		}
		const entry = pages.get(who);
		const seen = verb === "leave" || !entry ? { notes: [], errors: [] }
			: await entry.page.evaluate(() => ({ notes: L.notes.splice(0), errors: L.errors.splice(0) })).catch(() => ({ notes: [], errors: ["the page didn't answer"] }));
		writeFileSync(join(dir, "out", next.replace(/\.js$/, ".json")), JSON.stringify({ ...result, who, ...seen, console: entry?.logged.splice(0) ?? [], ms: Date.now() - started }, null, 1));
		renameSync(join(dir, "in", next), join(dir, "done", next));
	}
});
```

A command file is an async function body that gets `L` and returns plain data. Its first line may be a directive:
`// @as <who>` (default `gc`; `player` is the seeded player; any other name is a world user's name, logged in on first
use in a browser context of its own), `// @leave <who>` (the page goes to `/join`: that user is offline),
`// @join <who>` (logs back in, then runs the body), `// @reload <who>` (F5, then runs the body).

### 2.2 `run.mjs`

`node .smoke/live/run.mjs <session dir> <command file> [maxChars=24000]`: copies the file to `in/` as
`<9 digits of Date.now()>-<name>.js`, polls `out/<same>.json` every 200 ms for 16 minutes, prints `value` (or
`FAILED: <error>`), then `[notes]`, `[errors]`, `[console]` and the milliseconds. Exit 1 on no result.

### 2.3 `lib/` (page-side helpers on `L`)

`dom.js` already gives `waitFor`, `openWindow`, `renderSheet`, `openTab`, `sheetOn`, `dialogButton`, `pressDefault`,
`releaseTargets`, `quickMoves`. Write these on top (the earlier live test's versions may still be at
`C:\Users\NCG-User\AppData\Local\Temp\claude\s\909151319914\scratchpad\c\boot.js`, `lib-level.js`, `lib-auto.js`,
`33-attacks.js`; copy them if there, else write from this list):

| Helper | Does |
|---|---|
| `pause(ms=300)` | waits |
| `text(element)` | text, whitespace collapsed |
| `change(field, value)` | sets a field (checkbox: `checked`), dispatches a bubbling `change` |
| `redraw(app, act)` | marks every `[data-application-part]` stale, runs `act`, waits until none is stale and the parts stop changing for 150 ms |
| `snap(name, app?)` | clears `#notifications`, calls `shot` clipped to the window's rect (whole page with no app) |
| `dialogs()` | open DialogV2s as `{id, title, text, buttons: ["action:label"]}` |
| `answer(action, fill={})` | waits for the newest dialog, fills `[name]` fields, clicks `button[data-action]`, waits for it to close, returns `{title, text}` |
| `withDice(dice, body)` | swaps `CONFIG.Dice.randomUniform` for `body`: `[[face, sides], …]` in order (`1 - (face - 0.5)/sides`), then the original. **Put the click and the wait for its card inside `body`.** |
| `card(count, pred)` | waits for a chat message after index `count` matching `pred`; returns `{id, text, state}` with `state` from `cardState` (`module/chat/check-card.js`) |
| `warnings(actor)` | `actor.system.warnings` localized |
| `numbers(actor)` | one flat object of every derived number: saves, Defense, Initiative, Speed, vitality, wounds, BAB, each skill's total, each weapon row's attack and error/threat, proficiencies, action dice, DR. Used to diff before/after. |
| `macro(file, scope)` | fetches `/systems/<id>/tests/macros/<file>` and runs it as `tests/foundry/test-macros.smoke.js:16–19` does |
| `scene(entries)` | a 3000×2000 scene, 100 px grid, tokens at grid squares, viewed; waits until every token is drawn (the `tokensDrawn` rule: never `setTarget` before that) |

Import system modules in a page with ``await import(`/systems/${L.id}/module/...`)``.

**Traps already met** (not bugs): an NPC's token is unlinked, so read and set statuses on `token.actor`; flat-footed ends
when the target is hit (p344); a rifle and a pistol both drawn roll the rifle one-handed (−4); a melee attack out of
Reach warns, then asks the target about a Stand off; a multi-create returns in any order (never destructure by position);
`createInOrder`-style ordering matters for item lists.

### 2.4 Ledger and findings

`ledger.jsonl`, one line per case: `{"id":"C-03","phase":2,"core":14,"status":"pass|fail|blocked|skipped","finding":"F-012","note":"…","sha":"828ef0bf"}`.
**Resume rule:** on any restart or after a context summary, read the ledger and the findings file, and carry on from the
first case of §3 with no line.

`docs/plans/live-test-findings.md`:

```
# Live test findings (2026-12)
Summary table: id, severity, area, title. Then coverage: per phase, cases run / passed / failed / blocked.

### F-012 · S2 · rules · Combat — <title in a sentence>
- Core and client: v14, player
- Steps: 1. … 2. … (the fewest that show it)
- Expected: <own words>, p178
- Got: <numbers, labels, the warning's words>
- Evidence: .smoke/live/s/p5-combat/shots/f012.png · .smoke/live/c/p5-combat/14-allout.js
- Suspect: module/actions/attack/…js (only if ten minutes of reading finds it; don't fix)
```

Severity: **S1** blocks play, loses data, or a player can't do what the game needs; **S2** a wrong number, rule or
permission; **S3** confusing, misleading or wrong words; **S4** polish. Kinds: `bug`, `rules`, `ux`, `text`, `docs`,
`compat` (v13 or a module), `smoke` (a suite failure). Before writing a finding, reproduce it once more from a clean
actor. Check it against the traps above and the book page first.

### 2.5 What to watch on every command (the standing checks)

1. `errors` and `console` are empty on **every** page. Any console error is a finding, whatever else passed.
2. `notes` holds only warnings the step should raise.
3. **Three-way agreement:** the sheet's number, the dialog's read-out, and the chat card's total are equal, and equal
   your own sum from the book. Read the card through `cardState`.
4. Every modifier line on a card names its true source.
5. On a player's page: they can do what a player must (roll, pick, apply their own hits) with no permission error, and
   see nothing GC-only (GC buttons, NPC numbers the settings hide, secret results).
6. Look at each screenshot (Read tool). Clipped or overlapping words, words off-centre in a chip or button, a scroller
   scrolling sideways, unreadable contrast in either theme: `ux` findings.

## 3. Phases

Each phase: start a sandbox in the background, wait for `out/ready.json`, run its commands, queue a `quit` file, check
`Z:/tmp/spycraft-live` is empty.

```powershell
$env:SMOKE_PORT="31500"; $env:SMOKE_ROOT="Z:/tmp/spycraft-live"; node .smoke/live/live.mjs .smoke/live/s/p2-create
```

Phases 0–9 are the core, in priority order. 10–11 are the sweeps. 12 is Foundry 13.

### Phase 0: preflight (no sandbox of ours)

- 0.1 `npm test`, `npm run lint`. Record failures (`smoke` kind); carry on.
- 0.2 `npm run smoke:all` on v14 (~10 minutes; takes its own lock). A failure: re-run it alone with
  `npm run smoke -- --batch <b> --grep "<name>"`. Passes alone and is in the memory index's flake list: note, no finding.
  Fails alone: an S2 `smoke` finding with the test's name and message. This also runs M208–M210's unrun tests.
- 0.3 `npm run premades -- --check`.
- 0.4 Foundry 13 gate: `$env:FOUNDRY_APP="Z:/Foundry/Foundry VTT 13"; npm run smoke -- --batch boot`. Don't run
  `smoke:all` on v13 (it would replace `.smoke/last-full`). A failed boot: S1 `compat` finding; phase 12 is then blocked.
- **Stop and tell Alex** only if v14's `boot` batch fails. Anything else: record and go on.

### Phase 1: the driver

- 1.1 Write `live.mjs`, `run.mjs`, `lib/`.
- 1.2 Self-check in a sandbox: a GC command returns `game.system.id`; `// @as player` returns `game.user.name`; a
  screenshot lands in `shots/`; `withDice([[20,20]])` makes a skill check roll a natural 20; `answer` closes a dialog;
  `// @reload player` comes back with `L` set; `// @leave gc` then `// @join gc` works; `quit` leaves no sandbox folder
  and no `node` process on the port.
- 1.3 `feats.json`: a Node script reads `packs/src/feats/*.json` (skip folder documents, `type !== "feat"`) into
  `{file, name, tree, page, prerequisites, kinds: [rule.kind…], rules}`. Expect **314** in 13 trees: basicCombat 43,
  style 37, unarmedCombat 34, meleeCombat 28, rangedCombat 27, covert 26, chase 24, chance 17, advancedSkill 16,
  terrain 16, tradecraft 16, basicSkill 15, gear 15. A different count is itself a note in the ledger.

### Phase 2: agent creation (`C-`)

World: defaults. Users: GC, "Player" (role 1, **no** actor-create permission by default). Create through the GC's page
`Trusty` (role 2) and `Second` (role 1) with `User.create({name, role, password: ""})`.

The builder (`module/apps/AgentBuilder.js`, steps Concept, Attributes, Origin, Class, Skills, Feats, Interests,
Subplots, Description, Gear) is driven by clicking and changing its fields, never by writing `builder.draft`.

- **C-01 A player builds from scratch.** `// @as player`: the "New Agent" macro in hotbar slot 1 opens the builder. Walk
  all ten steps. At each step first try to go wrong and check the block: point-buy overspend; ranks over the cap; too
  many skill points; a focus or forte beyond the allowance; a missing homeland Cultures focus; a proficiency too many; a
  feat whose prerequisites aren't met; a Specialty "any X feat" filled from another tree; a class ability choice left
  open (Finish must be blocked); Wealth split over the total; more Common Items than Wisdom. Then do it right. The
  summary's derived numbers must equal your own sums (vitality, wounds, Defense, Initiative, saves, BAB, skill totals).
  "Finish": the agent exists, is the player's, is their character, its sheet opens on the Modern file; every GC gets the
  whisper "{user} made {name}." with "Open the agent". The player has no create permission, so this is the
  `createAgent` query path. Class: **Snoop** (least tested). Keep this agent as build B1.
- **C-02 The draft is kept.** Midway through a second build, `// @reload player`; the macro reopens the same draft at
  the same step.
- **C-03 No GC online.** Player at the Finish step; `// @leave gc`; Finish warns that no GC is logged in and keeps the
  build; `// @join gc`; Finish again makes exactly one agent.
- **C-04 A player with create permission.** As GC set `core.permissions` so role 2 has `ACTOR_CREATE`. `// @as Trusty`:
  sidebar Create Actor goes straight to the builder; Finish creates it on their own client; the GC is still whispered.
- **C-05 The GC builds for a player.** Create Actor, "Agent", "Whose agent?" a player: title "{user}'s agent: {name}";
  ownership and character land on that player; the player's page sees it without a reload.
- **C-06 Archetype.** "Start from an archetype" for each of the 14 (`module/archetypes/`): every step ticks, no
  warnings, Finish. One of them (not Gentleman Spy) is kept as build B3.
- **C-07 Level 0 start.** World "Starting Career Level" 0: the Concept step shows "Level 0 (initial training)" locked;
  build; then the level window takes it to 1. Class: **Scientist**. Kept as build B2.
- **C-08 Starting level 3.** After Finish the next level's window opens by itself, then the next.
- **C-09 Other doors.** "Blank agent" start page ("Create an Agent" / "Go to the sheet"), the sheet's "Build" button
  while no class is set, "Premade agent", all 14 premades open clean on both sheets with no warnings.
- **C-10 GC override.** A blocked build as GC: "As GC you may finish anyway." asks, then finishes.
- **C-11 Two builders at once.** Player and Second each mid-build at the same time; neither sees or disturbs the other.
- **C-12 The Gear step in depth.** Gear Picker: search, categories, a pick over budget refused, a personal vehicle,
  removing a pick refunds it.

### Phase 3: levelling to 20 (`L-`)

Level window (`LEVEL_STEPS`: Class with the vitality roll, Attribute point, Skills, Feats, Interests, Gear, Review). One
level at a time, by clicking. Expert class prerequisites: the table in `docs/rules/characters.md`
(`module/rules/prerequisites.js`); pick legal splits from it.

- **L-01 XP the real way.** As GC, Mission Ledger "Award" pays B1 enough for Level 2. The player's sheet shows the XP,
  "Level up" lights; before that it is greyed with "The next Career Level needs {xp} XP.". Two levels of XP at once:
  "Only {count} Career Level(s) may be gained between missions." Then the GC's override.
- **L-02 B1 on the player's page, 2→20:** Snoop to 5, then an expert class from the weak list it can qualify for (Field
  Analyst, Illuminatus or Politico), to 10 in it, then a second base class (no second core ability, p30), on to 20.
- **L-03 B2 as the GC, 1→20:** Scientist 20 straight: every level of one base class.
- **L-04 B3, the archetype:** "Apply levels to 10" stops only at real blocks; 11→20 by hand into **Triggerman** or
  **Grunt** if it qualifies; the window says the archetype's plan has ended.
- **L-05 A fourth build to 20** from the classes still unused, with a different expert class (Guide, Stuntman,
  Tactician, Brawler, Raptor or Virtuoso).
- At **every level** of every build: only the steps that level brings are shown; the vitality roll matches the die
  (fixed dice); skill points, the feat slot, the attribute point (4, 8, 12, 16, 20) and the Interest arrive at the
  levels the book gives (Table 1.x pages cited in `docs/rules/characters.md`); class abilities gained are listed and any
  choice is asked; expert classes are refused before Career Level 5 and before their prerequisites; `warnings` is
  empty after Review; §2.5 check 3 for saves, BAB, Defense, Initiative.
- **L-06** A level begun and closed resumes ("Continue Level {level}"). `// @reload` mid-level keeps it.
- **L-07** "Undo this level" asks, lists what goes and what stays, and the numbers return exactly (`numbers` diff).
  Level again.
- **L-08** "Respec ranks" (`RespecApp`): re-buy every level's ranks; totals and caps hold.
- **L-09** At 20: "Career Level 20 is the highest."; every derived number recomputed by hand for all four builds.
- **L-10** The 14 M209 fixes still hold (`PLAN-level-20-fixes.md`, table at lines 25–46).

### Phase 4: sheets, items and rolls (`S-`, `R-`)

Stage with `L.macro("level-5-agents.js")`: 12 Level 5 agents (one per base class), an agency, 5 NPCs, 4 vehicles,
"McGunz" with one weapon of each kind, a mission with the Intel Phase begun, and four players ("Sam (test)", "Jordan
(test)", "Riley (test)", "Casey (test)"). Log two of them in.

- **S-01..07 Modern agent file**, each tab (Field, Abilities, Gear, Dossier, Wealth, Career, Notes) as owner player and
  as GC, paper and terminal looks, at 920 and at 720 px wide (rail turns into a strip): every button pressed once.
  Rail: meters take "+5", "-7", "=-3"; saves and Initiative roll; action dice tray ("Heal vitality", "Heal wounds",
  "Boost Defense with a die"); conditions picker; pins (pin 12, the 13th refused; drag a skill and a weapon to the rail;
  a non-owner can't pin). Edit switch. Warnings fold.
- **S-08 Classic sheet** (Front, Back, Notes, Settings and its search) via Configure Sheet and via the "Agent Sheet"
  client setting.
- **S-09 A player looking at an agent they don't own** (limited and observer ownership): nothing rolls, nothing edits,
  no error.
- **S-10 Item sheets:** one of each of the 15 item types: read view, the live fields (shots, carried, worn, a feat's
  option, a class's picks), the form switch, "Show in chat", "Show in the feat tree", "Animates as".
- **S-11 Vehicle, organization, NPC (Modern and Classic) and Game Control sheets** open clean for GC; what a player sees
  of each.
- **R-01 Skill checks:** for **every skill**, one check from the sheet with fixed dice: DC from the table where there is
  one, focus, forte, synergy, gear, "Take 10"/"Take 20", Multi-tasking, "Hail Mary", untrained refusal, the modifier
  guide, retries (a failed retry counts; a no-retry check is refused second time), threat and error with "Activate
  threat"/"Activate error", "Boost (d{die})" spending an action die that explodes on its top face (and on a 1 in a
  dramatic scene).
- **R-02** Knowledge (the GC sees the result, the player doesn't), each save, Initiative.
- **R-03 GC tools:** Request a Roll to one and to all players (secret and passive), Group Check (Team, Cooperative,
  Opposed, Directed, Innuendo), Complex Task card, "Set DC", "GC: boost the DC".
- **R-04 Action dice economy:** "Start session" refills; award a die; the GC's pool spend; counts on both clients agree.

### Phase 5: combat (`F-`)

Scene with walls (cover), a difficult-terrain region, a dark corner. Sides: three macro agents, two of them driven from
two players' pages and one by the GC; against one special NPC, four standard NPCs of one kind and one animal.
**Real defaults**: the turn panel opens itself, the combat window pops out, budget dial Off.

- **F-01 A whole fight, six rounds or to the end, all through the UI:** start combat; each rolls Initiative from their
  own client; surprise round; the turn panel opens once on each player's first turn; every Move/stance, Prepare/defend
  and Initiative button once (Aim, Brace, Anticipate, Diversion, Ready/Trigger/Cancel, Regroup, Refresh, Press, Delay,
  Joint Action); target readout rows and its Grapple, Disarm, Cover Fire, Coup de Grace buttons (greyed with a reason
  when not possible); attack dialog: Standard, Autofire, Burst, Strafe, Called Shot, Suppressive Fire (a zone), Kick,
  Pummel, Bounce; shift-click quick roll; Alt+A, Alt+E, Alt+T; reload and ammunition; draw/holster/drop; damage card:
  "Apply to {name}", "Apply to selected", "Half to selected", critical injury, "Boost damage", cover saves, "Undo";
  vitality then wounds; subdual and stress; standard NPCs' damage saves; a squad's "Attack with all of them"; grapple
  through to a pin; a thrown grenade and a set charge (blast placement, scatter, saves by the map); fire and smoke from
  the Hazards tool; a cone; dying (d% each round), stabilising, First Aid, death; "End scene" and the wrap-up card.
  After every attack: §2.5 check 3, and the target's client sees what it should.
- **F-02 Timed conditions** end on the prompting character's Initiative Count (p348), not the victim's; each of a
  dozen common conditions shows its effect on the next roll.
- **F-03 Settings matrix**, a short exchange each: budget Warn and Enforce (pips, late action refused); "Players apply
  hits" three ways; "What players see of an NPC's health" three ways (check the **player's** page); "Show Targets' DC"
  off; Static initiative; "Pass over those who can't act" off; players' movement limits.
- **F-04 Vehicles in a fight:** crew seats, driving buttons, a collision, a crash, vehicle weapons, damage to a vehicle.
- **F-05 Interruptions:** a player reloads mid-turn (windows reopen, turn intact); a player leaves and the GC acts for
  them; the combat deleted mid-round; two players acting at once.
- **F-06 NPC sheets in play:** Modern NPC file's Field tab (promote, cheat fate, GC dice, quality buttons), Stat block
  copy and import round trip, "Drain a level"/"Recover a drained level"; an agent drained by the status.

### Phase 6: Dramatic Conflicts (`D-`)

Default "Conflicts reveal and resolve by themselves" **on** (the suite never runs it on). Each of the **7 types**
(Chase, Brainwashing, Hacking, Infiltration, Interrogation, Manhunt, Seduction) twice through the Conflicts window, the
player picking Strategies from their own page (the sheet's "Strategies" button and the window):

- **D-01..07** Start from Game Control's Conflicts page ("Create Dramatic Conflict"), the "What each side is using"
  questions where they apply (a chase's vehicle or driver, a hack's computer, an infiltration's cover), suggested Lead;
  rounds Choose → Reveal → Roll → Advantages → prompts → Next round, until the Lead reaches 10 (Predator wins); the
  ending's buttons and effects; the Intel window afterwards. Each Strategy's numbers against its page.
- **D-08..14** The same type again ending the other way (Lead 0, or "Concede"), with "The Prey doesn't know yet" where
  it applies, and once each "Settle it the quick way".
- **D-15** A chase from the vehicle sheet's "Start a chase" and from the combat tracker's encounter menu; a foot chase;
  fuel running out; a crash check.
- **D-16** Two players on one side, each choosing from their own client; "Undo last step" at every step; the GC's
  controls ("End", "Delete", pending changes); auto-advance off; a reload mid-round on each client; watch for the
  `ConflictTracker` `#sideContext` error ("reading 'a'").
- **D-17** All 137 Strategies appear in the right type's hand and read sensibly (bulk check by type counts: chase 24,
  brainwashing 18, hacking 17, infiltration 26, interrogation 12, manhunt 25, seduction 15).

### Phase 7: gear, wealth, vehicles, gadgets (`G-`)

- **G-01** Gear Picks window: mission picks by Caliber, team pick, picks traded for upgrades, Reserve, Common Items,
  "Signature kit"; the GC's Caliber "Raise"/"Lower" and the swap at scene end; "End mission" takes mission gear back;
  Long-Term Gear on.
- **G-02** Request check and Gear check in the field; arrivals.
- **G-03** Wealth tab: Lifestyle, Possessions, Spending Cash, Move wealth, Liquidate, Sell, the cash ledger; Net Worth
  scales.
- **G-04** Weapons: every weapon kind on "McGunz" attacks once; **each of the 57 weapon qualities** acts as its page says
  on one weapon that has it (the 9 from Bag Full of Guns included); upgrades fitted and removed; each ammunition type's
  effect; armor worn, DR by damage type, armor upgrades' Notice DC.
- **G-05** Gadgets: a mechanism's buttons under "In play", charges, self-destruct, healing; an invention.
- **G-06** Vehicles: every driving button on `templates/actor/vehicle/motion.hbs`; vehicle upgrades; the crew card.
- **G-07** Catalog ("Browse Spycraft"): every list opens, search, drag onto a sheet as GC and as a player; compendium
  drag and drop.
- **G-08** Every pack opens and a sample of 10 entries per pack reads right against its page.

### Phase 8: Game Control and a whole session (`M-`)

One continuous session, GC plus two players, in order: Campaign page (organization, qualities via "Choose qualities…",
starting level) → "Start session" → Mission Ledger: a new mission with antagonists, objectives, a bundle, XP → Intel
Phase window: location on the globe ("Set location", "Show the team"), briefings written and "Transmit"ted (four styles,
@Redact, read receipts on the Intel files page), bundle offered and voted on by the players, "Pick gear", "Ready",
countdown → the mission: a scene with checks, a fight, a conflict; "Dramatic scene"; each Scene tool on the Mission page
("End scene", "Deal damage", "Fall", "Morale", "Terminal situation", "Complex Task", "Event", "Security", "Encounter",
"Odds", "Pockets", "Repair a structure"); Threat Level steps from the banner → objectives marked → "Award": XP and
rewards reach both players → a player levels up → Crossroads "Award Title" → "End mission" → "New mission". Subplots
through a full arc. Every Settings-page entry toggled once and back; every world and client setting in
`module/settings.js` changes what it says it changes. Windows the layout batch doesn't draw: Respec, Crossroads, the
image popout.

### Phase 9: the importer, the Guides and modules (`I-`, `X-`)

- **I-01** "Import Book" macro, then `setFiles("#spycraft-book-pdf", "Z:/Foundry/Books/Spycraft_2.0_Rulebook_Second_Printing.pdf")`
  and the dialog's `button[data-action=ok]` (~15 s). Counts per kind of entry; then in play: "From the book (p…)" folds
  on a class, a feat, a weapon and a quality hold whole passages and tables (lengths, not text); Campaign Qualities' By
  genre tab; the 26 pictures and the record logo; the reader opens from Game Control's banner and jumps to a page; a
  **player's** page sees the folds too; "Forget the text" restores our words.
- **I-02** The four Bag Full of Guns PDFs (`scripts/extract.js` `BOOK_PDFS`, on `Q:\`; skip with a `blocked` line if the
  drive is absent): "Import this book" each; their items' folds.
- **I-03 The Guides** (`packs/src/journal/`: GC's Guide 11 pages, Player's Guide 8, Quick Reference 8): follow every
  instruction as written. Each that no longer matches is a `docs` finding. Known already, confirm and list: agents and
  NPCs said to open on Classic; Strategies "in the header menu"; "the Settings tab" on Modern; the NPC "Skills tab"; the
  drain droplets on Game Control's agent cards; test macros needing a setting.
- **X-01** `--modules dice-so-nice`: 3D dice show for a check, an attack, damage, and for **Boost** (known suspect:
  `diceSoNice()`/`showForRoll` in `module/chat/cards.js:266–276`).
- **X-02** `--modules autoanimations,sequencer,<JB2A id from docs/testing.md>`: each weapon kind on "McGunz", a blast, a
  condition animation, "Reset entries"; no console errors.

### Phase 10: every feat (`FT-<file>`)

Order: style, chase, terrain, rangedCombat, meleeCombat, covert, chance, basicCombat, unarmedCombat, gear, tradecraft,
basicSkill, advancedSkill. One sandbox per tree. Trees may be handed to subagents, two sandboxes at most (ports 31500 and
31600, session dirs of their own); give each this section, §1's rules, §2.3–2.5 and its rows of `feats.json`.

Fixtures per tree: a **bare** agent (Level 1, every attribute 10, no feats) and a **carrier** (attributes 18, class
levels enough for BAB and ranks, drawn pistol, rifle, melee weapon, unarmed), a target NPC on a scene.

For each feat:

1. **Desk check.** Read its JSON and its page. Our description, prerequisites and `rules` say what the book says:
   numbers, conditions, limits per round, scene or session. A difference is a `rules` finding.
2. **Gate.** Add it to the bare agent through the Feat Tree window or by drag: the unmet prerequisites are warned, each
   named. On the carrier (prerequisite feats added first): no warning for it.
3. **Shown.** Abilities tab under its tree; read view opens; its option or pick can be made and is remembered; the tree
   window shows it Taken.
4. **Each rule works.** `numbers(carrier)` before and after gives the passive changes. Then by kind
   (`module/rules/feat-rules.js`, `module/actions/feat-rules.js`):

   | `kind` | Play it |
   |---|---|
   | `effect` | the derived value moved by the book's amount, nothing else moved |
   | `modifier`, `insight`, `synergy`, `morale`, `gear` | roll what it touches with fixed dice: a line with the feat's name and amount on the card; the total moves by exactly that; not applied when `when` is false |
   | `when` the system can't decide | a tick box in "This check"/"This attack"; ticked adds it, unticked doesn't |
   | `trick` | offered in the attack dialog only for the right weapons; rolled, its effect lands |
   | `action` | its button on the Field tab's Actions and the turn panel; pressed, it costs and does what the page says |
   | `reaction` | provoke it (an NPC attacks, a miss, an adjacent foe…): the owner is asked, **on the player's page when a player owns the agent**; yes and no both resolve |
   | `stance` | on the turn panel; entering costs a half action; one stance at a time |
   | `onHit` | land a hit with fixed dice: the effect is applied or offered |
   | `tradeoff` | the dialog offers it up to its `max`; bonus and penalty as the page says; a miss's price |
   | `note` | the reminder shows where it claims |
   | uses (`module/rules/feat-uses.js`) | use it up; the next use is refused with a warning; it returns at the scene's or session's end |

5. Ledger line per feat: `pass`, or `fail` with a finding per broken rule.

Chase feats need a running chase; Contacts feats a contact; Terrain feats a region of that terrain; team feats a second
agent with a player.

### Phase 11: every class ability, Talent and Specialty (`A-`, `O-`)

Same method as phase 10. Classes: 12 base (20 levels), 18 expert (10 levels); 272 abilities. Fixture: an agent with the
class at its top level set through the level window's GC override where quick, else by data with `system.prerequisites`
cleared (an expert class gives nothing until then). For each ability: desk check, shown on the Abilities tab at the right
level with its numeral, its choice asked, each rule played by the table above. Do first the abilities no test names:
Scientist (Intense Study, Ph.D., Brilliant, 10-Second Solution), Snoop (Astute, Flawless Search, Intuition, Spookshow,
Black Hat, Eye in the Sky), Intruder (Dexterous, Gear Prep, Wildcard Gear), Sleuth (Sympathetic, Little Details,
Perceptive), Wheelman (Custom Ride, Daredevil, Crash Course), Grunt, Politico, Triggerman, Illuminatus, Guide, Stuntman,
Tactician, Brawler, Raptor, Virtuoso. Scan every class for a `@numeral` with no table numeral (the Magic Touch bug).
Then the 28 Talents and 40 Specialties: each set on the builder's Origin step once, its grants and choices against its
page (`numbers` diff).

### Phase 12: Foundry 13, short (`V13-`)

`$env:FOUNDRY_APP="Z:/Foundry/Foundry VTT 13"` before the driver (the folder holds `main.js` itself). Needs 0.4 passed.
If a user made with `User.create` can't log in on v13, note it and use the seeded "Player" only.

- V13-01 Boot clean; every sheet type and Game Control open; both looks.
- V13-02 C-01 again (a player's build, the query path), then levels 2–4.
- V13-03 A three-round fight: tracker right-click menus (encounter and row), chat/roll modes (public, private, blind,
  self) on a check card, a player applying their own hit, timed conditions ending at the prompting character's count,
  a cone and a blast placed with the v13 picker, hazards.
- V13-04 One chase to its end from a player's client.
- V13-05 The importer's window opens; one import.
- V13-06 A second GC (role 4, not the active GM) rolls and applies: the known limit is that their queries are refused;
  record what the user sees.
- V13-07 Deprecation warnings in `console`: list each once.

### Phase 13: close

- Findings file: summary table sorted by severity, coverage table from the ledger, a "Not covered" list with reasons,
  and findings grouped into suggested fix batches by area.
- `npm test -- tests/legal` passes with the findings file in the tree.
- `git status --short`: nothing new or changed except `docs/plans/live-test-findings.md` (and whatever was dirty at the
  start: `scripts/wiki-shots.js`, `scripts/wiki.js`, `tests/foundry/wiki-shots.js`, `tests/wiki/wiki.test.js`).
- `Z:/tmp/spycraft-live` empty; no Foundry `node` left on 31500/31600.
- Tell Alex: counts by severity, the five worst findings, what wasn't covered.

## 4. Verification and acceptance

After **each phase**:

- Every case id of that phase has a ledger line; none is silently missing. `blocked` and `skipped` carry a reason.
- Every `fail` names a finding; every finding has steps, expected with a page, got, and evidence that exists on disk.
- Each finding reproduced twice.
- The sandbox was quit and its folder is gone.
- `git status --short` shows no change outside the two allowed places.

Whole plan: the phase 13 list. Counts to match: 314 feat lines, 272 ability lines, 68 origin lines, 14 archetypes, 7
conflict types × 2, 4 builds at Level 20.

## 5. Open questions

1. **The driver's home.** Assumed git-ignored under `.smoke/live/`. Should it instead be committed (`scripts/live.js`,
   `npm run live`, a section in `docs/testing.md`) for the re-test after fixes? That would be code in the repo, so it
   waits for Alex's word.
2. **Class abilities, Talents and Specialties one by one** (phase 11) is assumed from "every feat, one by one". If only
   feats were meant, phase 11 drops to the untested list.
3. **Size.** Phases 10–11 are ~650 items; the whole plan is several sessions. Is there a date to stop at, with whatever
   is covered by then? Phases are in priority order for that reason.
4. **Foundry 13 logins** for users made in-game are unverified; the fallback is the one seeded player.
5. **`Q:\` drive** for the Bag Full of Guns PDFs: there on this machine during the run?
6. **A full v13 `smoke:all`** (M211 steps 8–9) is left out. Run it as part of phase 0 instead?
7. **`PLAN.md`** (the book-text plan): built or still to do? This plan is saved beside it either way.
