# Testing

There are two layers of tests:

- **Unit tests** (`npm test`) run in Node with Vitest. They cover the pure rules in `module/rules/`,
  the templates and localization keys, the pack sources and the leak guard. CI runs them.
- **The smoke suite** (`npm run smoke`) runs in a real Foundry server. It covers the sheets, chat
  cards, hooks, queries, windows and compendiums. It needs Foundry installed, so CI doesn't run it.

## The smoke suite

```sh
npm run smoke                        # every batch
npm run smoke -- --batch combat,npc  # only tests/foundry/combat.smoke.js and npc.smoke.js
npm run smoke -- --grep reload       # tests whose "batch > name" contains the text
npm run smoke -- --full              # the long sweeps over every entry, not a sample (see below)
npm run smoke -- --headed            # watch it in a browser window
npm run smoke -- --keep              # leave the server running afterwards
npm run smoke -- --modules a,b       # run with these of your Foundry's modules enabled
npm run smoke -- --bundle --batch boot   # boot the release bundle (npm run build first)
npm run smoke -- --out .smoke/x      # write the results, log and screenshot there
```

### The whole suite

A single run of every batch crashes Chromium, so run the whole suite with `smoke:all`:

```sh
npm run smoke:all                    # every batch but animations, in groups
npm run smoke:all -- --changed       # only the batches the changes since the last full run need
npm run smoke:all -- --changed module/rules/wealth.js templates/item   # the same, for those files or folders
npm run smoke:all -- --jobs 3        # how many groups at once (by default 1 to 3, as the free memory holds)
npm run smoke:all -- --group 12      # at most 12 batches a group (default 18)
npm run smoke:all -- --no-retry      # skip running the failures again
npm run smoke:all -- --full          # with the long sweeps in full
```

A few tests repeat one flow over a whole list: every archetype built to Level 10, every sample NPC's
sheet, the Classic NPC samples on the NPC file. By default they run a sample chosen to reach what
differs; `--full` runs every entry. Run it before a release, or after changing what the sweeps
cover. A `--grep` registers the whole sweep too, so any one of them can be run by name. Write such a
loop with `sweep(all, pick)` from `harness.js`, which gives every entry under `--full` and otherwise
the ones `pick` keeps.

It copies the system once, as it starts, and every group and retry runs on that copy, so editing the checkout
meanwhile doesn't change what's tested. It splits the batches into groups that take about as long, going by how long
each took last time (`.smoke/times.json`). `smoke.js` runs each group in its own sandbox and server. A group's failures
then run again together in a fresh sandbox, and any that fail there run by themselves. One that passes is reported as
flaky, and only one that fails every time fails the run. Each group's output and results go in `.smoke/all/`. The
runner holds the lock folder `Z:\tmp\spycraft-smoke-lock` while it runs, and waits for it if another session's run
holds it.

**A page that freezes** can't time its own tests out, so `smoke.js` follows the run test by test. If nothing comes for a
test's timeout and a minute, it fails that test as frozen and goes on with the rest in a new sandbox, up to 3 times. A
group whose sandbox broke before any results runs once more.

**`--changed`** (`scripts/smoke-select.js`) runs what your changes need, in place of everything. A full run records
which of the system's functions each batch runs, and keeps the system as it was, in `.smoke/last-full/`. Against that:

- a changed line of `module/` picks the batches that ran the function it's in. One in no function (an import, a
  constant) picks the batches that run something in the file that most batches don't;
- a template picks the batches that run what draws it, through its partials;
- a changed string picks the batches that name it or run or draw what shows it;
- a test file picks itself, a helper the batches that use it, and a pack entry the batches that name it.

`boot`, `documents` and `layout` always run. A change to the harness runs everything. It prints what each changed file
picked. "Changed" is since the last full run, so in a tree other sessions are editing, name your own files. Only the GC's
page is recorded. Use it while building, and the whole suite before calling a wide change done.

**On Foundry 13** (M211): a full run records itself as the baseline `--changed` compares with, so a v13 run must not
replace the v14 one. Either save `.smoke/last-full/` before a v13 `smoke:all` and put it back after, or run v13 batch by
batch with `npm run smoke -- --batch <name>`. The system supports v13 and v14 both; run the batches a change touches on
each.

`--bundle` loads `dist/spycraft.js` in place of the unbundled entry, as a release does. The tests
still import the unbundled modules, so module state the bundle keeps isn't the tests'. Use it to
check that a release boots, not to run the whole suite.

`--modules` links the named folders from your Foundry's `Data/modules` into the sandbox, rather than
copying them (JB2A alone is gigabytes), and enables them in the world. The links are removed before
the sandbox is deleted. `animations.smoke.js` needs Sequencer and a JB2A, and has nothing to test
without them. Run it twice, once with Automated Animations (its entries, and A-A playing the attacks) and once
without (the system's own layer playing them, M163); the blasts, flashes and marks run in both:

```sh
npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e
npm run smoke -- --batch animations --modules sequencer,socketlib,JB2A_DnD5e
```

Last run 2026-11-28 with Automated Animations 7.1.0, Sequencer 4.2.3, socketlib 1.1.4 and JB2A_DnD5e 0.9.3.

The unit tests check the Sequencer paths the entries name against `tests/fixtures/jb2a-free-paths.json`, the free
JB2A's path list with the stretched files' range suffixes folded. To refresh it for a new JB2A, save the module's
`dev/dist/animations_flat.json` and run, then update the version in the file and in
`tests/rules/animation-preset.test.js`:

```sh
node -e 'const f=require(process.argv[1]);const p=[...new Set(f.map((s)=>s.replace(/\.\d+ft$/,"")))].sort();require("fs").writeFileSync("tests/fixtures/jb2a-free-paths.json",JSON.stringify({jb2a:"x.y.z",read:new Date().toISOString().slice(0,10),paths:p},null,"\t")+"\n")' ./animations_flat.json
```

Each run builds a throwaway sandbox under `Z:\tmp\spycraft-smoke\p<port>`, so your own worlds are
never touched and Foundry can stay open. The sandbox holds:

- a copy of the system, with its packs compiled from `packs/src`;
- a fresh world with a Gamemaster who has no password;
- the license, copied from your Foundry's `Config/license.json`.

The script starts Foundry headless on a free port, joins as the Gamemaster in Chromium, and runs
the batches in the page. It prints the results, writes `.smoke/results.json`, `.smoke/foundry.log`
and `.smoke/final.png`, and deletes the sandbox.

The defaults can be overridden with these environment variables:

- `FOUNDRY_APP`: Foundry's `resources/app` folder. Point it at another install to test on that core: the sandbox world
  is built for whichever Foundry it names (its `package.json`'s version), so `FOUNDRY_APP="Z:/Foundry/Foundry VTT 13"`
  runs the suite on Foundry 13 (M211).
- `FOUNDRY_DATA`: the dataPath that holds `Config/license.json`.
- `SMOKE_ROOT`: where sandboxes go.
- `SMOKE_SYSTEM`: a copy of the system to run in place of the checkout (`smoke:all` sets it).
- `SMOKE_GPU`: `0` to draw the canvas on the CPU. By default Chromium is told to use the GPU,
  since headless Chromium otherwise draws WebGL in software (SwiftShader). Canvas tests then run
  about 5 times slower, and runs side by side starve each other of CPU.

### Writing tests

Batches are `tests/foundry/<name>.smoke.js`. The `.smoke.js` suffix keeps them out of Vitest.
Import the system's modules relatively (`../../module/actions/check.js`), which gives the same live
instances the system uses.

`tests/foundry/harness.js` provides `describe`, `it` and `expect`, and cleans up after every test:

- it deletes the world documents the test created;
- it puts the system's world settings, its client's settings and the store back;
- it closes the windows the test opened;
- it aims at no one, as a target left on would be every later check's;
- it answers each dialog with its default button, unless the test queued an answer with
  `answerDialog()`.

`DialogV2.confirm` defaults to "no", so a test that means yes queues `answerDialog(() => "yes")`.

A test has 60 seconds and `waitFor` 10. Call `stage("label")` as a test goes, so a timeout says
where it stuck. A test that times out is abandoned at its next `stage` or `waitFor`, so it can't
run on into the next one. The chat sidebar is opened before each test and scrolling status text is off while
the suite runs, since both make Foundry throw during short tests.

Several documents made in one `createEmbeddedDocuments` call don't always come back in the order given: Foundry's
server makes them side by side and returns each as its id comes back. A test that takes them by position uses
`createInOrder(parent, type, data, key)` from `harness.js`, which matches each to its entry by name (or `key`), as
`giveItems` does.

Any console error during a test fails it. `tests/foundry/sheet-checks.js` renders a sheet, visits
every tab, and fails on unlocalized keys, `NaN`, `undefined` or `[object Object]` in the text.

`tests/foundry/helpers.js` holds the helpers the batches share. Use them rather than writing your
own, and keep helpers only one batch needs in that batch. The ones that only wait on the page
(`waitFor`, `renderSheet`, `openWindow`, `openTab`, `sheetOn`, `dialogButton`, `pressDefault`) live in
`tests/foundry/dom.js`, which does nothing when imported, so the wiki's screenshot script can use them
without the harness's dialog answering; `harness.js` and `helpers.js` re-export them.

- `withDice(dice, body)`: fixes the dice rolled inside `body`. Pass `[[face, sides], ...]` for the
  next dice in order (random again after), or `everyDie(n, sides)` to land every die on that face.
- `change(field, value)`: sets a field or checkbox and fires its change event.
- `fill(element, values)`: changes a form's fields by name, and fails if one is missing.
- `fillNext(values, action)`: answers the next dialog by filling it, then pressing `action` or its
  default button.
- `find(app, selector)`: one element in a window or element, and fails if it's missing.
- `click(app, selector)`: waits for an enabled element in a window or element, then clicks it.
- `openTab(sheet, id)` and `sheetOn(document, tab)`: show a sheet's tab, or render a sheet on one.
- `redraw(sheet, act)`: runs `act` and waits for the sheet to finish redrawing.
- `onModern(actor)`: puts an agent, organization, NPC or vehicle on its Modern sheet (the agent file, the NPC file).
  Organizations and vehicles open Classic. Agents and NPCs open their files in a new world (M207), but the harness makes
  the Modern agent sheet this browser's (the `agentSheet` setting) and the Classic NPC sheet the world's default
  (`CLASSIC_NPC_SHEET`, core's `sheetClasses`) for its run, since the NPC tests were written on Classic. A test that
  changes the world's default puts the harness's back, naming the registered default first: core skips an empty value.
- `editToggle(sheet)` and `setEditMode(sheet, on)`: a sheet's title-bar edit switch, and flipping
  it and waiting for the fields (or the text) to show. A sheet whose actor has anything in it opens
  locked, so a test that types into its build fields turns edit mode on first.
- `inked(element)` and `expectPairsLevel(root)`: whether an element has an ink fill, and a Classic
  sheet's chips and boxes standing level and butted, with each banner box halfway down its banner.
- `expectNamesOnce(sheet, where)`: no field name twice in a sheet's form (radio groups excepted).
- `expectClassicDefault(actor, tabs, { blank })`: the actor opens its Classic sheet with these tabs (for an NPC, the
  suite's pinned default), Configure Sheet offers Classic and Modern, and (with `blank`) a blank one opens unlocked.
- `expectScrollsUnsquashed(sheet, tab, height)`: a sheet made short scrolls its tab rather than
  squashing its boxes.
- `openWindow(id)`: waits for an application to render.
- `drop(element, document)`: drops a document on an element.
- `cardElement(message)`, `rendered(message, until)` and `clickCard(message, selector)`: a card in
  the chat log, waiting for it (optionally until it passes a check), and clicking a button on it.
- `newMessage(count, predicate)` and `cardWith(text, count)`: wait for a message posted since
  `count` that matches, or whose content holds the text.
- `flagOf(message, key)`: a system flag on a message.
- `setting(key)` and `setSetting(key, value)`: read or change a system setting. `setSetting("threatLevel", n)`
  fixes the Threat Level at `n`, whatever the team's default. The GC's controls store a step from the default in
  `threatAdjustment` instead, and clear a fixed level.
- `makePlayer()`: a player user.
- `tokenOf(actor)` and `fight(tokens, counts)`: an actor's token, and a combat of tokens.
- `tokensDrawn(...actors)`: waits for the actors' tokens to draw their target arrows. Call it before
  `setTarget` on a newly viewed scene, or core's `_drawTargetArrows` throws.
- `warningKeys(actor)`, `loc(key, data)`, `pause(ms)` and `SLOW`: an actor's warning keys, a
  localized string, a short wait, and the options for a test that needs 90 seconds.
- `warnedBy(act)`: runs `act` and waits for the warning it shows, returning the warnings. A test that
  checks an action was refused waits on this rather than a `pause`. Keep `pause` for a check that
  nothing happened when nothing shows that the action gave up.

### The layout batch

`layout.smoke.js` draws windows with real content and runs `auditLayout(root)` from
`tests/foundry/layout-audit.js` over them. The audit finds words that sit off their middle, centred on
their capitals from the font's own metrics:

- **chip**: a one-line box with a border or fill and rounded corners, against the inside of its box (1px);
- **tick**: a checkbox or radio beside its words, against the drawn square (1.5px);
- **row**: an icon beside its words, against the icon (1.5px);
- **line**: the entries of a flex or grid row whose words share a line, against each other (1px).

`auditLayout(root, { all: true })` returns every measurement, not just the findings. The batch counts
those, so a piece the audit skipped can't pass unnoticed. It measures at the harness's 1×. The
`text-centring` skill covers 1.25× and 1.5×.

### The accessibility batch

`a11y.smoke.js` is C1 of `docs/plans/ui-style-audit.md`. It measures the Classic sheets and reports. It fails on
a view it couldn't measure, and, since C3, on a keyboard finding: an action that takes no focus, or, pressed with real
keys, a stop Tab can't leave, or one that shows no focus ring or has its ring cut off (`expectKeyboard`). Since C4 it
also fails on a reading or pressing finding (`expectReadable`): a word under 12px (11px for the furniture its
`FURNITURE` list names), a word under its contrast ratio, or a control that takes a press over less than 24px square.
Its own test presses the rail's arrow keys, Home and End, and Enter and Space on the portrait. Since C5 its narrowest
width counts only what the layout clips (`overflows(root, { layout: true })`) and stops at the window's minimum width;
the layout batch draws every Classic window at that minimum ("the Classic windows at their minimum widths"). The write-up of its runs
is `docs/design/classic-audit-2026-11.md`. `smoke:all` leaves it out, because it writes hundreds of screenshots. Run it
on its own (about a minute), then count what it found:

```sh
npm run smoke -- --batch a11y        # records and screenshots into .smoke/ui-audit/
npm run a11y:report                  # .smoke/ui-audit/*.json -> .smoke/ui-audit/summary.md
```

It opens each Classic window with real content: a premade agent, its Gear Picks, the Hitman, a sample agency
and a crewed vehicle. It measures every tab, locked and in edit mode, in both of Foundry's schemes. For each view,
`tests/foundry/a11y-audit.js` records:

- every piece of text, with its computed size and its contrast against what's really under it. Opacity is resolved
  as the browser paints it: each faded ancestor is an isolated group. A gradient or a see-through ground under the
  text marks the ratio uncertain. Only ancestors are seen, so a banner placed over a box from beside it isn't;
- every control (anything with `data-action`, a link, button, field, tab, `tabindex`, or the top of a pointer
  cursor's area): its box, the box that takes the press, its accessible name, its tooltip, and whether Enter or Space
  would press it natively. The press box is measured by the page's hit test, out from the control's middle to each
  side, so a `::before` reaching past a small control counts, and so does a tick's label (`pressBox`);
- text for a screen reader alone (`.sr-only`) isn't drawn, so it isn't counted;
- the Tab order, pressed with a real key so `:focus-visible` matches. For each stop it records whether an outline
  or box-shadow is drawn, and whether a clipping box cuts that ring off. It also notes a focus that won't move on;
- every field's look hovered (the real mouse) against its look focused;
- the narrowest width, in 40px steps, before anything clips or spills that didn't at the opening width.

Screenshots are taken at the opening width, at the narrowest, and with the browser at 1366×768. The runner gives
the page `smokeKey`, `smokeMouse`, `smokeViewport`, `smokeShot` and `smokeSave` for this (`scripts/smoke.js`).
Without them, the batch focuses by script, skips hovers and screenshots, and leaves its records on
`globalThis.spycraftA11y`.

### Briefings in tests

A briefing's viewer plays for seconds. A test finishes it with `viewer.skip()` and then awaits `viewer.finished`, or
opens it already finished with `BriefingViewer.show(record, { animate: false })`. Setting the client setting
`briefingMotion` to `"off"` does the same for everything that opens. The harness puts the GC's client settings
back after the test, as it does world settings and the store; a player's page's are the test's own to put back. `m128-briefings.smoke.js` drives the player's
viewer through `asPlayer`.

The layout audit leaves out turned elements (a dossier's stamps): a rotated box's bounds aren't its edges.

## Checking by hand

Some things the suite can't judge. Check these in a real world after a big change:

- **Layout:** check each of these in both light and dark themes:
  - the Classic agent sheet and its Gear Picks window against the record sheet (p501–502);
  - the Modern agent sheet's plain tiles and tables, at its default width and at its narrowest;
  - the Classic organization sheet against the Organization Record Worksheet (p496);
  - the Classic NPC sheet against the NPC/Animal Record Sheet (p495), and the Classic vehicle sheet
    against the record sheet's Vehicle box (p502);
  - the Modern NPC, vehicle and organization sheets, locked and unlocked.

  Chat cards and windows shouldn't overflow at the default sizes.
- **Drag and drop:**
  - a class, Talent, Specialty, feat and gear from the compendiums onto an agent;
  - an NPC onto the mission ledger;
  - an agent or NPC onto an organization;
  - an actor onto a vehicle as its driver.
- **More than one player:** the suite logs in one player (`queries.smoke.js` drives the flows that
  go through `CONFIG.queries` from their side, and `builder-launch.smoke.js` a player's build, which
  the GC's client creates for them), so check what depends on several players at once,
  such as a Dramatic Conflict with an agent from each.
- **The importer:** reading the second printing's PDF (the suite has no book to feed it).

### Test macros

Each script in `tests/macros/` becomes a GC-only macro in the Macro Directory's "For Testing
Purposes" folder (`module/test-macros.js`). Every world's GC is given them; there is no setting.
They delete and rebuild actors, so players can't see or run them. They never go on the hotbar. Each time the world loads,
the macro's script is copied from its file, so edit the file and not the macro. If a GC deletes one,
it stays deleted. To add another test macro, put its script in `tests/macros/` and add an entry to
`TEST_MACROS`. Releases ship `tests/macros/` (`scripts/release.js`), so release worlds get them too.

- **(TEST ONLY) Level 5 Agents** (`level-5-agents.js`) builds one Level 5 agent per base class into
  the "Level 5 test agents" folder, replacing those from the last run, and whispers each sheet's
  remaining warnings. Each agent gets a made-up name and code name, and is equipped from the gear
  compendiums: Possessions, the Lifestyle's vehicle, a full set of mission picks at the current
  mission Caliber, and personal Common Items. Each one leads with its base class and multiclasses into
  one or two others, with the splits varying from agent to agent (3/2, 4/1, 2/3, 3/1/1, 2/2/1). Each
  agent is owned by one of four test players, "Sam (test)", "Jordan (test)" and so on, which fills its
  Player Name. The first run creates those users, and later runs reuse them. The same run also makes
  an example of each other actor sheet, tied to the agents: the Transnational Intelligence Service
  from the compendium, which every agent joins (the first leads it and holds its goal dice), an
  Isolated Cell under it, five NPCs (Crime Lord, Hitman and Bodyguard join the cell; Cyborg and a
  work dog don't), and four vehicles: a sedan, a helicopter and a recon drone crewed by agents, and an
  uncrewed motorcycle. The whisper links each of them too. It also arms **McGunz**, a Level 5 Soldier
  owned by the GC and proficient in everything, with one weapon of each kind that animates differently
  (`EFFECT_ROWS` in `module/rules/effect-catalogue.js`): a slug and a shot shotgun, every kind of
  grenade, a launcher, a rocket, a set charge, each melee and hurled kind. Put his token on a scene
  with a target and attack with each in turn to watch the animations. The whisper lists his weapons by
  kind. He stays out of the Agency and the vehicles.

  It also stages a test mission for the Intel Phase: Operation Glass Harbor in the mission ledger, with
  Lisbon set for the mission globe, four objectives (three told to the team, one kept back), the Bodyguard,
  Hitman and Crime Lord, a gear restriction, security, a time limit and a draft bundle (two pieces of gear,
  a pick to choose later and two Common Items), with the Intel Phase started. A ledger holding some other
  mission is replaced only if the GC says yes. Four briefings go with it, one in each look: three in the
  "Level 5 test briefings" Journal folder and one unfiled, so the Intel files have two drawers. The
  terminal and cipher briefings are transmitted to the test players only, with read receipts as if some had
  read them. They're sent quietly, so they don't play on the GC's screen as the macro runs; a test player
  logging in still has the newest open by itself. The typewriter memo is marked shown by hand, and the dossier
  isn't shown. A run replaces the last run's briefings and their transmissions. Run with a `scope` of
  `{ replaceMission: true }`, it replaces the ledger without asking.
