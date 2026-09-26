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
npm run smoke -- --headed            # watch it in a browser window
npm run smoke -- --keep              # leave the server running afterwards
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

- `FOUNDRY_APP`: Foundry's `resources/app` folder.
- `FOUNDRY_DATA`: the dataPath that holds `Config/license.json`.
- `SMOKE_ROOT`: where sandboxes go.

### Writing tests

Batches are `tests/foundry/<name>.smoke.js`. The `.smoke.js` suffix keeps them out of Vitest.
Import the system's modules relatively (`../../module/actions/check.js`), which gives the same live
instances the system uses.

`tests/foundry/harness.js` provides `describe`, `it` and `expect`, and cleans up after every test:

- it deletes the world documents the test created;
- it puts the system's world settings back;
- it closes the windows the test opened;
- it answers each dialog with its default button, unless the test queued an answer with
  `answerDialog()`.

`DialogV2.confirm` defaults to "no", so a test that means yes queues `answerDialog(() => "yes")`.

A test has 60 seconds and `waitFor` 10. Call `stage("label")` as a test goes, so a timeout says
where it stuck. A test that times out is abandoned at its next `stage` or `waitFor`, so it can't
run on into the next one. The chat sidebar is kept open and scrolling status text is off while the
suite runs, since both make Foundry throw during short tests.

Any console error during a test fails it. `tests/foundry/sheet-checks.js` renders a sheet, visits
every tab, and fails on unlocalized keys, `NaN`, `undefined` or `[object Object]` in the text.

## Checking by hand

Some things the suite can't judge. Check these in a real world after a big change:

- **Layout:** the agent sheet against the record sheet (p501–502) in both light and dark themes,
  plus the NPC, vehicle and organization sheets. Chat cards and windows shouldn't overflow at the
  default sizes.
- **Drag and drop:**
  - a class, Talent, Specialty, feat and gear from the compendiums onto an agent;
  - an NPC onto the mission ledger;
  - an agent or NPC onto an organization;
  - an actor onto a vehicle as its driver.
- **Two clients:** a player and the GM together, for the flows that go through `CONFIG.queries`:
  - a stand off;
  - Strategies picked in a Dramatic Conflict;
  - suppressive fire and Cover Fire saves;
  - an area's saves;
  - changing a check from its card;
  - Fluid Initiative's next round.
- **The importer:** reading the second printing's PDF (the suite has no book to feed it).
