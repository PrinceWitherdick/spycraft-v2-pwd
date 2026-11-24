# The feat tree view: M164–M165

A picture of each feat tree, so a player can see what a feat needs and what it opens, and take feats from it. Written
2026-11-24 for a builder who hasn't seen the conversation. The house rules are in `CLAUDE.md`, `docs/LEGAL.md`,
`docs/testing.md` and `docs/design/classic-style.md`; read the last one's "Keyboard and focus", "Targets", "Contrast",
"Layout" and "Motion" sections before writing markup. Line numbers are hints from 2026-11-24, so grep for the named
function.

## 1. What's there now

- **The data.** `packs/src/feats` holds 314 feats in 13 trees (`FEAT_TREES`, `module/config.js`), 15 to 43 a tree.
  Each stores its prerequisites as one line of shorthand in `system.prerequisites`.
- **The rules.** `module/rules/prerequisites.js` reads that line (`parsePrerequisites`) and tests it against an
  agent's `system.prerequisiteFacts` (`checkPrerequisites`, which returns every term's status in `terms`).
  `module/rules/feat-picks.js` adds the tree boosts (`boostedFacts`) and Intense Study's higher career level
  (`prerequisitesWithBoost`).
- **The picker.** The builder's Feats step (`featsContext` in `module/apps/agent-builder/steps-skills-to-gear.js`,
  `templates/apps/builder/feats.hbs`) lists every feat in a table with a search box, a tree select and an "only
  available" tick. Each row already carries `met`, `unmet`, `taken`, `heldId` and `againHint`. `addFeat`
  (`onAddFeat`, `module/apps/agent-builder/actions.js`) and `removeItem` take and put back. Level-up uses the same
  step, so anything built into it serves both.
- **The shape of the graph**, counted from the packs on 2026-11-24:

  | | |
  |---|---|
  | Feat-to-feat links | 135, of which 15 cross to another tree |
  | Feats with no prerequisites at all | 69 |
  | "N feats of a tree" terms (`featCount`) | 12 |
  | "the chosen … feat" terms (`chosenFeat`) | 2 |
  | "A or B" terms | 1 |
  | Feat names that don't resolve to a pack feat | 0 |

  So most trees are several short chains (Basics, Mastery or Moves, Supremacy; see `featChain`) plus many feats that
  link to nothing. A single top-down tree per tab would be mostly empty. The design below draws chains as rows and
  puts unlinked feats in a grid under them.

## 2. The design

One shared piece, used in two places.

- **A tree at a time.** Thirteen tabs, one per feat tree, each with a count of feats taken and feats available.
- **Chains.** Within a tree, feats joined by feat prerequisites form a chain group. Each group is a band: columns are
  steps (a feat sits one column right of its deepest prerequisite), and connector lines run left to right. An "or"
  link is dashed.
- **Stubs.** A prerequisite feat from another tree is drawn as a small stub node at the left of the band, labelled
  with its tree. Clicking it switches to that tree and selects the feat.
- **Loose feats.** Feats with no feat links in either direction go in a plain grid under the bands, A to Z.
- **A node** is a `<button>`: a state icon, the feat's name, and one short line of its non-feat requirements
  ("BAB +6 · Tactics 4"), each unmet one in `spycraft-hint--bad`. A "2 Unarmed Combat feats" or "the chosen Basic
  Skill feat" term is part of that line, not a link.
- **States**, each with its own icon so colour isn't the only signal: taken (`fa-circle-check`), available
  (`fa-circle`), locked (`fa-lock`), and "can't tell" (`fa-circle-question`, when the check is met but has `unknown`
  terms such as sneak attack dice).
- **Hover or focus** on a node marks its whole path: every feat it rests on and every feat it opens, with their
  connectors. Everything else dims.
- **Click** selects a node and fills a detail panel beside the tree: the name, the description (enriched once; see
  `module/apps/enrich-once.js`), every prerequisite term with a met/unmet/unknown mark from `check.terms`, the feats
  it opens, and the same Select / Selected / Take again buttons the table has. Taking stays a deliberate second click.
- **Filters.** The search box and the "only available" tick dim nodes that don't match. They never hide a node,
  because a hidden node would break its chain.
- **Connectors** are one inert SVG per band, drawn behind the nodes after render from the nodes' own boxes, so a name
  that wraps can't push a line off its node. Screen readers get the links as words: each node's `aria-describedby`
  points at its requirements line, and the detail panel lists both directions.

Nothing here adds book text. Node names are feat names already in the packs, and band and stub labels are tree names
from `spycraft.featTrees.*`. Don't write descriptions; the panel shows the pack's own.

## 3. Verification

After every item: `npm test` and `npm run lint`.

After each milestone:

```sh
npm test
npm run lint
npm run build
npm run smoke -- --batch feat-tree,builder,feats
npm run smoke -- --batch layout
npm run smoke -- --batch a11y
```

Then run the `text-centring` skill at 1×, 1.25× and 1.5× on the new node buttons, tabs and panel buttons. No pack
entry changes, so `overlap`, `premades` and `pack` aren't needed; say so in the ROADMAP entry.

**Acceptance for a milestone:** every item built or reported skipped with the reason; the unit tests and the smoke
batch pass; the layout batch measures the new pieces (its counts go up) with no findings and no raised limits; `npm
test`, `lint` and `build` pass; the ROADMAP and `docs/design/architecture.md` entries are written; `CLAUDE.md`'s
milestone line and `docs/ROADMAP.md`'s range are moved on.

## 4. M164: The feat graph, and a tree view in the builder

Size L. Items 1–2 are pure rules and can be finished and tested before any markup.

1. **The graph (`module/rules/feat-tree.js`, new; no Foundry globals).** S, high confidence.
   - `featGraph(feats)` takes `[{id, name, tree, requirements}]` (requirements from `parsePrerequisites`) and returns
     `{nodes: Map<id, {id, name, tree, gates, parents, children}>, edges: [{from, to, alt}]}`.
   - A `feat` term makes an edge from the feat it names. Resolve the name with `featMatches` after dropping a
     trailing `(any)` or `(same)`; for a term with `base` and `option` ("Extra Gear (Electronics)"), fall back to
     `base` when the full name isn't a feat. Add an exported helper for this to `prerequisites.js` beside
     `referencedFeats` rather than re-parsing text.
   - Terms inside an `any` make edges with `alt: true`.
   - Every other term (`bab`, `skill`, `careerLevel`, `featCount`, `chosenFeat`, …) goes in the node's `gates` as
     its `text`, in order.
   - A name that resolves to nothing is kept as a gate, not dropped.
   - `featPath(graph, id)` returns `{needs: id[], opens: id[]}`: all ancestors and all descendants.
   - **Test** (`tests/rules/feat-tree.test.js`, hand-written fixtures): a three-step chain; a cross-tree parent; an
     "or" of a feat and a skill; `(any)`, `(same)` and an option name; a `featCount` term becomes a gate; an unknown
     name becomes a gate; `featPath` both ways.

2. **The layout (same module).** M, medium confidence: this is where the design can go wrong, so look at real trees
   early.
   - `layoutFeatTree(graph, tree)` returns `{bands: [{nodes: [{id, col, row, stub}], edges, cols, rows}], loose:
     id[]}` for one tree.
   - A band is a connected group of that tree's feats, following edges inside the tree. A parent from another tree
     joins the band as a stub and doesn't pull its own tree's feats in.
   - `col` is 0 for a feat with no feat parents, else 1 + the largest `col` among its parents. A stub sits one column
     left of its leftmost child, and the band shifts right by one when that would be −1.
   - Order rows within a column by the average row of the node's parents, then by name, so chains run straight where
     they can. No two nodes of a band share a cell.
   - Order bands by size, largest first, then by their first feat's name. `loose` is A to Z.
   - `nodeState({met, unknown, taken})` returns `"taken" | "available" | "unknown" | "locked"`.
   - **Test:** fixtures for the column rule, the stub rule, row order and state. Then a packs test
     (`tests/rules/packs/feat-tree.test.js`) over all of `packs/src/feats`: every feat lands in exactly one band or
     in `loose` of its own tree; no cell is shared; every edge runs from a lower `col` to a higher one (which also
     proves there's no cycle); the link counts match section 1's table. If a count differs, the pack has changed
     since this plan: update the expected numbers after checking the difference by hand.

3. **The view switch.** S.
   - Add `view: "list" | "tree"` and `node: ""` (the selected feat's uuid) to the builder's `#featFilter`
     (`module/apps/AgentBuilder.js`). Remember `view` in a client setting registered beside the others in
     `module/settings.js` (grep `scope: "client"`), default `"list"` (Q1).
   - Two pressed-state buttons, List and Tree, at the head of the "Add feat" panel in
     `templates/apps/builder/feats.hbs`. In tree view the tree select is replaced by the tabs, and a tree is always
     chosen: the filter's tree if set, else the first tree an open bonus slot takes, else `basicCombat`.

4. **The context.** M.
   - In `featsContext`, add `terms: check.terms` and `unknown: check.unknown.length > 0` to each catalog row. Build
     the tree view from those same rows, so the tree and the table can never disagree about what's available:
     boosts, Intense Study and campaign qualities are already in them.
   - Build the graph once per catalog load (cache it on the kit beside `featsByName`, in `#loadCatalog` near
     `AgentBuilder.js:656`), and lay out only the shown tree on each render.
   - Put the view's context in a new `module/apps/feat-tree-view.js`: `featTreeContext({rows, graph, tree, filter,
     selected})` returns tabs, bands, loose nodes and the detail panel's data. M165's window calls it too, so it must
     not reach into the builder.

5. **The markup and styles.** L.
   - A partial `templates/apps/feat-tree.hbs`, registered where the builder's shared partials are (`STEP_TEMPLATES`
     / `SHARED` in `AgentBuilder.js`; `module/sheets/actor-sheets.js:104` shows the other registry). Styles in a new
     `styles/feat-tree.css`, added wherever `styles/builder.css` is listed, using the tokens in `styles/classic.css`.
     Classes are `spycraft-feat-tree__*`.
   - A band is a CSS grid (`grid-column`/`grid-row` from the layout, set as inline custom properties). Nodes are
     buttons with `data-action="pickFeatNode"`, `data-uuid`, `data-state`, `aria-pressed` for the selected one, and
     `aria-describedby` on the requirements line. Rows use `align-items: center` and `gap`, as CLAUDE.md's Layout
     section asks.
   - Tabs follow the pattern the builder or Catalog Browser already uses for a row of choices (see
     `templates/apps/catalog.hbs`'s sources); don't invent a second tab look.
   - The detail panel reuses the `addFeat`, `removeItem` and `viewItem` actions unchanged.
   - The window is narrow: bands scroll sideways inside their own box, and the detail panel drops under the tree
     below the builder's existing narrow breakpoint.

6. **Connectors and highlighting (`module/apps/feat-tree-view.js`).** M.
   - `drawConnectors(root)`, called from the builder's `_onRender` when the tree shows, and from a `ResizeObserver`
     on the tree's box (disconnect it on close). For each band, size the `<svg inert aria-hidden="true">` to the
     band and draw one elbow path per edge from the parent's right middle to the child's left middle, using offsets
     inside the band. `alt` edges get a dashed class.
   - `pointerenter`/`focusin` on a node add a class to the nodes and paths in its `featPath`, and a dimming class on
     the tree; `pointerleave`/`focusout` clear them. Do it in place, with no render. Any transition honours
     `prefers-reduced-motion` as "Motion" in the style guide says.
   - Search and "only available" set a `data-dim` attribute in place, as `onFilterInput` does for rows now.
   - Selecting a node re-renders only the Feats step's part and keeps the tree's scroll position.

7. **Words.** S. Every new string goes in `languages/en.json` under `spycraft.featTree.*`: the two view names, the
   four states, "Needs", "Opens", "From {tree}", the loose grid's heading, the tab counts' tooltip. The templates
   test checks they exist.

8. **Tests.** M.
   - **Smoke** (`tests/foundry/feat-tree.smoke.js`, a new batch; copy the setup from `builder.smoke.js` and use
     `tests/foundry/helpers.js`): open the builder on the Feats step, switch to Tree, and check that
     - the tab for a tree shows its feats, with a taken feat marked taken;
     - a feat whose prerequisites aren't met is locked and its panel names the unmet term;
     - selecting a chain's first feat and pressing Select puts it in the draft, turns the node taken, and turns its
       child from locked to available when the child's other terms are met;
     - pressing Selected puts it back;
     - a stub switches tree and selects its feat;
     - every edge of the shown tree has a drawn path with a non-zero length;
     - the view survives closing and reopening the builder; and the same in level-up mode.
   - **Layout:** add the tree view to `tests/foundry/layout.smoke.js` with a tree that draws bands, a stub, loose
     feats, a selected node and the panel's buttons, and make sure the batch's counts include the nodes and tabs.
   - **a11y:** add the view to `a11y.smoke.js`'s windows. Every node must have a name, be reachable by Tab in band
     order, and show focus.

9. **Docs.** S. A ROADMAP entry in the house form (what was built, judgement calls, test counts); a paragraph in
   `docs/design/architecture.md`; a "Feat tree" piece in `docs/design/classic-style.md`'s Pieces section; a
   CHANGELOG line under the unreleased heading.

## 5. M165: The feat tree as its own window

Size M. Build only after M164 passes. It lets a player or GC look at the trees without a builder open.

1. **`module/apps/FeatTreeApp.js`** on `SingletonApp`, id `spycraft-feat-tree`, with an optional actor (`open({actor,
   tree, feat})`). It loads feats the way `CatalogBrowser` does (`loadRows` / `module/apps/pack-entries.js`, so world
   feats count too) and builds rows with the same shape as M164 item 4: with an actor, from `boostedFacts(actor
   .system.prerequisiteFacts, tree, actor.system.prerequisiteBoosts)` and the actor's feats; with none, every node is
   plain, with no state. Move the row-building out of `featsContext` into a shared function first if that keeps the
   two from drifting.
2. **Ways in.** A button in the agent sheet's Feats panel head (`templates/actor/agent/panels/feats.hbs`, beside the
   add button), opening on that agent, and the same button wherever else feats are listed by then (grep the
   `templates/actor/agent` folder for the feats panel; the agent file of `docs/plans/m148-m154-agent-file.md` plans
   an Abilities tab); a "Tree" button in the Catalog Browser when the Feats source shows; and a
   line in each feat item sheet's prerequisites ("Show in tree") that opens on that feat.
3. **Taking a feat from it.** Nodes are draggable with the standard `{type: "Item", uuid}` drag data, so they drop
   on a sheet as a compendium row does. The panel's "Add to {name}" button, shown to an owner of the actor, must go
   through whatever the sheet's own drop does (find the agent sheet's item-drop path and the duplicate warning from
   M138), never a bare `createEmbeddedDocuments`. It doesn't offer level-up picks: the panel says to use Level Up
   for those when the agent has no feat choice open (Q3).
4. **Staying current.** Re-render on the actor's updates and on its items' create/update/delete, and close with the
   actor's deletion, as other actor-bound windows here do (grep `#onWorldChange` in `CatalogBrowser.js`).
5. **Tests.** Extend `feat-tree.smoke.js`: open from the sheet button, states match the agent's `featChecks`, drag a
   node to the sheet, "Add to" adds once and warns on a second non-repeatable copy, the window updates when the
   feat is deleted from the sheet. Add the window to the layout and a11y batches. Add one screenshot to
   `wiki/shots.json` if the Guides have a feats page.

## 6. Open questions

Each has a default so the builder isn't blocked. Alex's answer overrides it.

| # | Question | Default |
|---|---|---|
| Q1 | Which view opens first on the Feats step, the list or the tree? | The list, until the tree has been played with; the choice is remembered per player. |
| Q2 | Should a click on an available node take the feat at once, with no panel step? | No. Click selects, the panel's button takes. |
| Q3 | May the M165 window add feats to an agent outside the builder, or only show them? | Add, for owners, by the sheet's own drop path. |
| Q4 | Expert and master classes have prerequisites too (`cls.requirements`, some naming feats). Draw a "path to this class" view from the same graph? | Not in these milestones. Record it as M166 if Alex wants it. |
| Q5 | Feats with no links fill a grid under the bands. Hide them behind a "Show unlinked feats" tick instead? | Show them; they're a fifth of all feats and still need picking. |

## 7. Risks

- **Crowded trees.** Basic Combat has 43 feats. If its bands don't fit, shrink node width before adding zoom or pan;
  those are out of scope.
- **Connector drift.** Lines are drawn from measured boxes, so anything that moves nodes without a render (a font
  loading late, the panel opening) must call `drawConnectors` again. The `ResizeObserver` covers most of it; the
  smoke test's path check catches the rest.
- **Two sources of truth.** If the tree works out "available" itself, it will drift from the table. Item 4's rule,
  one set of rows for both views, is the guard; don't call `checkPrerequisites` from the view.
- **Repeatable feats** (Advanced Skill Mastery and the like) stay one node. "Take again" in the panel covers the
  second copy, as the table's button does.
