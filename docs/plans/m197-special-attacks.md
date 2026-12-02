# PLAN: M197, special attacks on the targeting readout, and a turn panel without its duplicates

Written 2026-11-29 for a fresh session that has not seen the conversation. Read `CLAUDE.md` first (conventions, "Layout:
words sit in the middle"), then `docs/testing.md`. Line numbers are hints from 2026-11-29; grep for the named symbol.

The plan this replaces (M193: Phase A built, Phase B not) is kept at `docs/plans/m193-turn-panel.md`. This plan replaces
its Phase B entirely: don't follow that file.

Other Claude sessions are editing this tree. `git status` shows about 150 changed files that aren't yours, including most
files below. Build on the working tree as it stands, leave unrelated hunks alone, never stash, reset or check out a file,
and don't commit unless Alex asks. `docs/ROADMAP.md` ends at M196. If M197 is taken when you start, use the next free
number everywhere this plan says M197.

## 1. Goal and constraints

### What Alex asked for

Alex found the turn panel busy and asked which buttons do nothing mechanical of their own. Seven don't:

- **Grapple, Disarm, Coup de Grace, Cover Fire, Suppressive Fire** (the Special attacks fold): `attackOn` only presets the
  Action field of the attack dialog that a weapon row opens.
- **"Slowed by terrain −2" and "Stand Off −5"** (chips in the Initiative fold): they file by hand what `onMoveToken`
  (`module/actions/exertion.js`) and the stand off's acceptance (`module/actions/stand-off.js`) file themselves, so a
  press can count one twice.

He then asked to move Grapple, Disarm, Coup de Grace and Cover Fire to a context-sensitive popup on a **targeted** token,
and agreed to this design, with these decisions (2026-11-29):

- **Coup de Grace is there, greyed when it can't be made, with its reason on hover.** But if the target **isn't adjacent,
  it isn't shown at all.**
- **Disarm is greyed with its reason** when the target holds nothing to disarm.
- The buttons show in and out of a fight, and on allies too, as the readout's attack rows do.
- **Only the GC files "slowed by terrain" by hand.**

### What we are building

1. **Buttons at the foot of the targeting readout.** Targeting a token already draws a readout beside it
   (`module/actions/targeting.js`) with a row per weapon. Each readout gets a row of buttons:

| Button | Drawn when | Weapon preset |
| --- | --- | --- |
| Grapple | the target is in unarmed reach and at most 1 Size bigger (p359) | unarmed |
| Disarm | the target is in Reach (unarmed, melee) or CQB Range (firearm) (p358); greyed when they hold nothing that can be disarmed | the best weapon that reaches |
| Cover Fire | a firearm has 5 shots, the target is within half its maximum range and not engaged in melee (p358) | the best such firearm |
| Coup de Grace | the target is adjacent (p358); greyed unless they're helpless, or sprawled with Curb Stomp (p187) | the best weapon that reaches |

2. **The turn panel loses** the Special attacks fold and the two chips. The "Offer stand offs" tick moves from that fold
   to the foot of Prepare and defend. Three folds remain: `move`, `prepare`, `initiative`.
3. **The GC's "Slowed by terrain (−2)"**, a GC-only entry in the combat tracker's row menu (right-click a combatant). A
   player can't take it off. Other change and the × keep working for players as now (Alex, 2026-11-29).
4. **Two rules fixes** the buttons need, so that a button never offers what the roll then refuses:
   - Grapple, Clobber and a melee or unarmed Disarm measure to a Large target **edge to edge**, as melee attacks do. Now
     they use the centre distance, so an adjacent Large opponent (centre 10 ft. off) is refused as "not adjacent".
   - The attack dialog's Action list leaves out Coup de Grace when the map says the target isn't adjacent (p358). Now
     nothing checks.

### Hard rules

- **Hidden or greyed.** A button is *hidden* when the target is out of its reach or range, when Size bars a Grapple, or
  when a Cover Fire has no firearm, shots or clear target. A button that's shown is *greyed*, with every reason that
  applies, when the shared gate (`actionRefusal`) refuses it, when a Disarm's target holds nothing to disarm, or when a
  Coup de Grace's target isn't helpless.
- **A greyed button** has `spycraft-barred` and `aria-disabled="true"`, never the `disabled` attribute (it must hover). A
  click on it warns its reasons and opens nothing.
- **A live button opens the attack dialog** on its action and weapon, never `quick`: they need choices (knock out or
  kill, convert, two hands). Shift changes nothing.
- **With several targets**, a button makes its readout's target the only one first, exactly as `onRowClick` does.
- **No buttons at all** when the user doesn't own the attacker, or when attacker or target isn't an `agent` or `npc`.
- **Suppressive Fire gets no button.** It's aimed at a square (p363). It stays in a firearm's dialog.
- Nothing is synced or stored, and no new setting. The client setting `targetReadout` governs the buttons too; a user with
  it off uses the dialog's Action list.
- **The reasons must not leak NPC numbers.** They may name a missing condition, an empty hand or a gate reason; never
  Defense, feats or abilities by name.
- **The readout's rows don't change** in look, order or behaviour. `attack-dialog.js` also calls `estimateTargets`; its
  read-out must not change.
- `standOffAsk` keeps its field, handler (`#onStandOffAsk`), default (`standOffAsked`) and its condition for being drawn
  (a started fight, a combatant with an actor). It's the only way back after "Don't ask me this fight".
- Keep `spycraft.combat.events.terrain` and `.standOff` in `en.json`: `fluidLabel` uses them.
- Hotbar macros made from the five buttons warn `spycraft.turnPanel.unknownAction`. No migration: nothing is released. A
  leftover `folds.attacks` in `turnPanelState` is harmless.
- `languages/en.json`: Edit tool only (LF, no BOM, 2-space, hand-collapsed lines; never rewrite the JSON). Say "GC".
- Tabs, double quotes, LF. System id only via `module/system-id.js`. `module/rules/` has no Foundry globals. Code cites
  PDF pages. Descriptions in our own words.

### Non-goals

Maneuvers (Trip, Feint and so on) on the readout; a click (untargeted) popup; Steel Rain's hurled Cover Fire, a garrote's
or Clobber's grapple, and thrown Disarms (all still in a weapon's dialog); dragging these buttons to the hotbar; buttons on
the vehicle crew card; keybindings; the sheets' Combat tab; removing any other panel button (Ready, Trigger and Cancel
stay); the panel's width or column CSS beyond what deleting the fold needs.

## 2. Architecture and file map

| File | Change |
| --- | --- |
| `module/rules/target-actions.js` | **New.** Pure: which buttons, with which weapon, greyed why. |
| `module/actions/target-actions.js` | **New.** Reads the actors and the estimate into the pure function's input. |
| `module/actions/attack/coup.js` | **New.** `coupDeGraceAllowed`, `coupOnSprawled`, `coupOnPinned`, moved unchanged from `roll.js` (lines 127–162) and exported. |
| `module/actions/attack/situation.js` | New export `measuredFeet`, taken out of `inReach`. |
| `module/actions/attack/roll.js` | Imports `coup.js`; `measuredFeet` for Grapple, Clobber, Disarm; Coup de Grace listed only when adjacent. |
| `module/apps/CombatTracker.js` | The row menu's GC-only "Slowed by terrain (−2)". |
| `module/actions/attack-estimate.js` | Estimates gain `kind` and `maxFeet`; entries gain `situation`. |
| `module/actions/targeting.js` | Builds, draws and clicks the buttons; `targetReadouts()` gains `actions`. |
| `templates/hud/target-readout.hbs`, `styles/readouts.css` | The row of buttons. |
| `module/rules/turn-panel.js`, `module/apps/FluidInitiativeApp.js`, `templates/apps/fluid-initiative.hbs`, `styles/combat.css`, `styles/combat-rounds.css` | The removals; the tick moves. |
| `languages/en.json` | New keys; two deleted. |
| `tests/rules/target-actions.test.js` | **New.** |
| `tests/rules/m153-turn.test.js`, `tests/templates.test.js`, `tests/foundry/{targeting,m153-turn,combat,layout}.smoke.js` | Updated. |
| Docs | Step 9. |

### Interfaces

**`module/rules/target-actions.js`**

```js
/** The special attacks a targeting readout offers, in the order it draws them (p358–359; M197). */
export const TARGET_ACTIONS = Object.freeze(["grapple", "disarm", "coverFire", "coupDeGrace"]);

/**
 * @typedef {object} ReadyWeapon
 * @property {string} id        "" unarmed.
 * @property {string} kind      attackKindOf: "unarmed"|"melee"|"hurled"|"firearm"|"explosive".
 * @property {boolean} usable   No blocking flag on its readout row: in reach, in range, loaded, allowed.
 * @property {boolean} ready    In hand or needing no hand (readyToUse).
 * @property {boolean} starred  The primary weapon (weaponSlots).
 * @property {boolean} plain    Not a gadget, explosive or vehicle weapon, nor one installed in a vehicle.
 * @property {number} loaded    Shots; Infinity when they aren't counted.
 * @property {number|null} maxFeet Maximum range; null when it has none.
 */

/** Best first: ready before unarmed before stowed, the starred one first among equals, then as listed. */
export function byReadiness(weapons) // → a sorted copy

/**
 * @param {object} facts
 * @param {number|null} facts.feet      As the attack measures it; null unknown.
 * @param {number|null} facts.edge      Edge to edge; null on a gridless scene or in a chase.
 * @param {ReadyWeapon[]} facts.weapons As the readout lists them, unarmed last.
 * @param {boolean} facts.sizeOk        canGrapple.
 * @param {"held"|"unarmed"|"fitted"} facts.holds The target holds a weapon that can be disarmed; has none drawn; or only
 *   what they're fitted with (p448).
 * @param {number} facts.cqb
 * @param {boolean} facts.intoMelee     The target is engaged in melee.
 * @param {number} facts.coverShots     shotsUsed({ action: "coverFire" }).
 * @param {"open"|"sprawled"|"helpless"|"closed"} facts.coup
 *   "open": helpless enough; "sprawled": only by Curb Stomp; "helpless": helpless, but their guard asks for more (p86);
 *   "closed": not helpless.
 * @param {string|null} facts.coupTrick The trick's key, when `coup` is "sprawled".
 * @returns {{action: string, weapon: string, trick: string|null, reasons: ("unarmed"|"fitted"|"notHelpless"|"stillGuarded")[]}[]}
 */
export function targetActions(facts)
```

Rules, all over `byReadiness(weapons)` and only weapons that are `plain`; "near" is `(edge ?? feet) <= 5`, false when both
are null:

- `grapple`: the unarmed weapon is `usable` and `sizeOk`. Weapon `""`.
- `disarm`: the first weapon that is `usable` with kind `melee` or `unarmed`, or `usable` with kind `firearm`
  and `feet !== null && feet <= cqb`. No such weapon: not returned. `holds` other than `held` is its reason.
- `coverFire`: `!intoMelee`, and the first weapon `usable`, kind `firearm`, `loaded >= coverShots`, and (`maxFeet === null`
  or `feet !== null && feet <= maxFeet / 2`). That's `layDownFire`'s own comparison. None: not returned.
- `coupDeGrace`: near, else not returned. Reason: `notHelpless` if `coup` is `closed`, `stillGuarded` if `helpless`.
  Weapon: with `coup === "sprawled"`, `""` and `trick: coupTrick`; else the first weapon `usable` of kind melee, unarmed
  or firearm, or `""` when none is.

**`module/actions/target-actions.js`**

```js
/**
 * @param {Actor} actor  The attacker.
 * @param {Token} from   Their token.
 * @param {object} entry An estimateTargets entry, with its situation.
 * @param {{facts: object, cornered: boolean, rules: object[], starred: Item|undefined}} shared attackerFacts(actor).
 * @returns {{action: string, label: string, weapon: string, trick: string|null, barred: boolean, reasons: string[], tip: string}[]}
 *   Empty unless the user owns the attacker and both are agents or NPCs.
 */
export function readoutActions(actor, from, entry, shared)

/** What every target's buttons share, read once a rebuild. */
export const attackerFacts = (actor) => ({
	facts: refusalFacts(actor), cornered: isCornered(actor), rules: actorRules(actor), starred: weaponSlots(actor).primary
});
```

How each input is read:

- `target = entry.token.actor`; `situation = entry.situation`; `feet = situation.distance`; `edge = situation.edge`.
- Each `ReadyWeapon` from an estimate: `item = actor.items.get(estimate.id)`; `kind` and `maxFeet` from the estimate;
  `usable = readoutRow(estimate).usable`; `ready = !item ? false : readyToUse(item)`; `starred = item === shared.starred`;
  `plain = !item || !(["explosive", "gadget", "vehicle"].includes(item.system.category) || item.system.installedIn)`;
  `loaded = item && tracksAmmo(actor, item) ? item.system.ammoState.loaded : Infinity`. Unarmed (`id === ""`) has no item.
- `sizeOk = canGrapple(actorSize(actor), actorSize(target))` (`module/rules/grapple.js`, `module/actions/grapple.js`).
- `holds`: with `drawn = drawnWeapons(target)` (`module/actions/readiness.js`), none → `unarmed`; every one
  `fittedWeapon(target, item)` → `fitted`; else `held`. That's what `startDisarm` asks.
- `cqb = cqbRangeOf(actor)`.
- `coupTrick = availableTricks(rules, { kind: "unarmed", action: "coupDeGrace" }).find((rule) => rule.coupSprawled && coupOnSprawled(rule, target))?.key ?? null`.
- `coup`: `coupDeGraceAllowed(target)` → `open`; else `coupTrick` → `sprawled`; else `hasCondition(target, "helpless")` →
  `helpless`; else `closed`.
- Gate: `actionRefusal(actor, action, { turn: false, facts: shared.facts, cornered: shared.cornered })`, per button. Its
  text `t(refusal.key, refusal.data)` goes first in `reasons`.
- `label = actionName(action)`. `barred = reasons.length > 0`. `tip` is `reasons.join(" ")` when barred, else
  `t("spycraft.targeting.actions.hint", { weapon: item?.name ?? t("spycraft.attack.unarmed") })`.
- Reason texts, `data = { name: entry.token.name }`: `notHelpless` → `spycraft.targeting.actions.notHelpless`,
  `stillGuarded` → `…stillGuarded`, `unarmed` → `spycraft.disarm.unarmed`, `fitted` → `spycraft.disarm.fitted` (both
  exist). Keep them in a frozen map of written-out keys, so the templates test finds them.

**Markup**, last in the template's `section`, after the rows' `</ol>`:

```hbs
{{#if actions.length}}
<div class="spycraft-target-readout__actions" role="group" aria-label="{{localize 'spycraft.targeting.actions.label'}}">
	{{#each actions}}
	<button type="button" class="spycraft-target-readout__action{{#if barred}} spycraft-barred{{/if}}" data-target-action="{{action}}"{{#if barred}} aria-disabled="true"{{/if}} data-tooltip="{{tip}}">{{label}}</button>
	{{/each}}
</div>
{{/if}}
```

**CSS** (`styles/readouts.css`, after the flags' rules). A chip that trims its words is a block, never a flex box, and
core's buttons are flex, so `display` is set. Check the computed values: core or `spycraft.css` may set height, width,
margin, line-height or a shadow on `button`.

```css
/* The special attacks (M197): the labels' layer lets clicks through everywhere else. */
.spycraft-targeting .spycraft-target-readout__actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.3rem;
	margin-top: 0.4rem;
}

/* A 24px press square (WCAG 2.2) with its words' capitals in the middle. */
.spycraft-targeting .spycraft-target-readout__action {
	display: inline-block;
	flex: none;
	width: auto;
	height: auto;
	min-height: 0;
	margin: 0;
	padding: calc((24px - 1cap) / 2 - 1px) 0.5rem;
	border: 1px solid rgba(255, 255, 255, 0.35);
	border-radius: 4px;
	background: rgba(255, 255, 255, 0.08);
	color: inherit;
	font: inherit;
	line-height: 1;
	white-space: nowrap;
	text-box: trim-both cap alphabetic;
	pointer-events: auto;
	cursor: pointer;
}

.spycraft-targeting .spycraft-target-readout__action:hover,
.spycraft-targeting .spycraft-target-readout__action:focus-visible {
	background: rgba(255, 255, 255, 0.2);
	outline: none;
}

.spycraft-targeting .spycraft-target-readout__action.spycraft-barred {
	opacity: 0.5;
	cursor: help;
}
```

**New strings.** Under `spycraft.targeting`, after `flags`:

```json
      "actions": {
        "label": "Special attacks",
        "hint": "Opens the attack window on this. Weapon: {weapon}.",
        "notHelpless": "{name} isn't helpless, and a Coup de Grace needs a helpless opponent (p358).",
        "stillGuarded": "{name} is helpless but not held, paralyzed or unconscious, and still too wary for a Coup de Grace (p86)."
      }
```

Under `spycraft.combat`, beside the tracker's other strings:

```json
      "slowedByTerrain": "Slowed by terrain ({value})",
```

## 3. Steps

Do them in order. Each leaves the tree passing `npm run lint` and `npm test`.

### Step 1: prove the panel's five buttons are shortcuts (`tests/foundry/m153-turn.smoke.js`)

Before removing anything, add "a weapon row's dialog offers every special attack the panel used to (M197)". It stays as
the regression test.

- Set up with the file's `agentsTurn()`. Read the dialog's options as `tests/foundry/m110-grapple-chance.smoke.js` does
  (about line 134): `answerDialog((_dialog, element) => { offered = [...element.querySelectorAll("[name=action] option")].map((option) => option.value); return null; })`.
- Open with `FluidInitiativeApp.runAction(combatant, "attackWith", { weapon: "" })` and then `{ weapon: rifle.id }`.
- Expect unarmed to offer `grapple` and `disarm`; the rifle `disarm`, `coverFire` and `suppressiveFire` (check it holds at
  least 5 shots; load it if not). With `canvas.tokens.setTargets([])` first, unarmed offers `coupDeGrace`.
- Run `npm run smoke -- --batch m153-turn --grep "special attack"`. **If it fails, stop and report to Alex**: the claim
  this plan rests on is wrong.

### Step 2: the rules fixes (`situation.js`, `coup.js`, `roll.js`, `en.json`)

1. `module/actions/attack/situation.js`: export

   ```js
   /**
    * A distance as Melee Range measures it (p329): the map's own is taken edge to edge, so a Large or bigger target next
    * to the attacker is adjacent; one the player typed is taken as given.
    */
   export const measuredFeet = (feet, situation) => (feet === situation.distance && situation.edge != null ? situation.edge : feet);
   ```

   `inReach` uses it for `measured`; its behaviour must not change. `roll.js`'s `gapAt` has the same expression: use it
   there too.
2. `module/actions/attack/coup.js`: move the three Coup de Grace helpers with their doc comments; export them; import them
   in `roll.js`. Drop imports `roll.js` no longer needs (lint says which). Import `pinning` and `actorRules` from the same
   modules `roll.js` does.
3. `roll.js`, the Grapple and Clobber call (`const grappling = …`, about line 738):
   `distance: measuredFeet(feet > 0 ? feet : distance, situation)`.
4. `roll.js`, the Disarm (`disarmInRange`, about line 803): `feet: ranged ? (feet > 0 ? feet : distance) : measuredFeet(feet > 0 ? feet : distance, situation)`.
   A ranged Disarm's CQB Range keeps the plain distance, as `rangeBand` does.
5. `roll.js`, the `actions` filter's `coupDeGrace` case (about line 447): with a target whose distance the map knows, it's
   listed only when adjacent. Keep the rest of the condition:

   ```js
   if (action === "coupDeGrace") {
   	// Only on an adjacent opponent (p358; M197), as the map stands.
   	if (target && situation.distance !== null && measuredFeet(situation.distance, situation) > SQUARE) return false;
   	return !target || …as now…;
   }
   ```

   `SQUARE` is exported from `situation.js`. Don't use `inReach` here: it calls a firearm at 0 ft. out of reach, and a
   pinned opponent shares the square. Add no refusal after the dialog; a `preset.action` that isn't listed falls back to
   Standard Attack, as now.

Tests, in `tests/foundry/targeting.smoke.js` (its `aiming()` helper and its Large-target test show how):
- a 2×2 target beside the agent: `rollAttack(agent, { weapon: null, preset: { action: "grapple" } })` with the dialog's
  defaults posts a contest, where before it warned. Delete the contest's message after.
- a helpless Thug 10 ft. off isn't offered `coupDeGrace` (read the options as step 1 does); beside the agent, they are; a
  2×2 one beside the agent, they are.

Then run the batches that cover the area: `targeting`, `combat-rules`, `m69-styles`, `m80-guarding`,
`m110-grapple-chance`, `m51`, `covert-gear`, `explosives`. If a test there makes a Coup de Grace from afar, move its
tokens adjacent; don't weaken the filter.

### Step 3: the pure rules (`module/rules/target-actions.js`, `tests/rules/target-actions.test.js`)

As section 2. Test at least:

- `byReadiness`: ready starred, ready, unarmed, stowed starred, stowed; ties keep their order; the input isn't mutated.
- Grapple: in reach and `sizeOk`; not when too big; not when the unarmed row is unusable.
- Disarm: `holds` of `unarmed` and `fitted` returned with that reason and a weapon, `held` with none; unarmed in reach; a
  ready rifle at `feet === cqb` and not at `cqb + 5`; a stowed rifle only when nothing else reaches; never a hurled weapon;
  never one that isn't `plain`.
- Cover Fire: exactly `coverShots` and one fewer; `feet === maxFeet / 2` and 5 ft. more; `maxFeet: null`; not when
  `intoMelee`; not with `feet: null` and a `maxFeet`.
- Coup de Grace: with each of `open`, `sprawled` (trick and unarmed), `helpless`, `closed` when near, with the right
  reason; not returned when not near; `edge: 0` and `edge: 5` near, `edge: 10` not; `edge: null` falls back on `feet`;
  both null isn't near.
- The order returned is `TARGET_ACTIONS`' order.

Check: `npx vitest run tests/rules/target-actions.test.js`.

### Step 4: the estimate (`module/actions/attack-estimate.js`)

- `estimateAttack`: `base` gains `kind` and `maxFeet: null`. In the final return, after `...base`:
  `maxFeet: ranged && increment ? increment * limit : null`.
- `estimateTargets`: each entry gains `situation`. Update its `@returns` and `AttackEstimate`'s typedef in
  `module/rules/targeting.js`. `readoutRow` is unchanged and must not copy the new fields.
- `attack-dialog.js` and `tests/foundry/m51.smoke.js`, `weapon-qualities.smoke.js` destructure entries: extra fields are
  harmless. Change nothing there.

### Step 5: the buttons (`module/actions/target-actions.js`, `targeting.js`, the template, CSS, `en.json`)

`module/actions/target-actions.js` as section 2. It imports statically, as `attack-estimate.js` does, and must not import
`targeting.js` or `attack/roll.js`.

`module/actions/targeting.js`:

- `rebuild`: work out `attackerFacts(from.actor)` once, and for each estimated entry
  `actions: readoutActions(from.actor, from, entry, shared)`, inside the existing `try`. Only if `from.actor.isOwner`; skip
  the facts otherwise. Keep `actions` on the built entry, pass it to the template, and carry it into `entries`. Add it to
  the `TargetEntry` typedef and to `targetReadouts()`.
- `labels()`: the root's click listener calls a new `onClick(event)`:

  ```js
  /** A click in the readout: one of its special attacks, or a weapon's row. */
  async function onClick(event) {
  	const button = event.target.closest?.("[data-target-action]");
  	return button ? onActionClick(button) : onRowClick(event);
  }
  ```

  The keydown listener keeps calling `onRowClick` only. **A real `button` already fires click on Enter and Space**, and
  `onRowClick` finds no row around it, so a key doesn't run it twice. Test that.
- `onActionClick(button)`: the target's id from `button.closest(".spycraft-target")`; its entry in `entries`; the action
  in `entry.actions`. No `attacker?.actor?.isOwner`, no entry or no action: return. Barred: one
  `ui.notifications.warn` of `reasons.join(" ")` and return. Else share `onRowClick`'s code that makes the row's target
  the only one (take it out as `aimOnlyAt(tokenId)` and use it in both), import `rollAttack` dynamically as `onRowClick`
  does, and
  `await rollAttack(attacker.actor, { weapon: item.weapon || null, preset: { action: item.action, ...(item.trick ? { trick: item.trick } : {}) } })`.
  Take `attacker.actor` before awaiting: a rebuild may clear it.
- No new hook is needed: the readout already rebuilds on targets, control, movement, items, conditions and the fight.
- Update the file head's comment.

`en.json`: the `targeting.actions` group. `tests/templates.test.js`: beside `under("targeting.flags", TARGET_FLAGS)`, add
the group's four keys if the quoted-key scan doesn't find them itself.

### Step 6: the buttons' tests

`tests/foundry/targeting.smoke.js`, a new `describe` part using `aiming()`. `weaponItem.system.ready` starts `"stowed"`,
so set it to `"drawn"` where a case needs it. Read buttons from
`document.querySelector("#hud .spycraft-target-readout__action[data-target-action=…]")`, after `refreshTargeting()`.

1. **At 10 ft.** with the rifle drawn and the Thug unarmed: Cover Fire live; Disarm barred, its `data-tooltip` the
   `spycraft.disarm.unarmed` text, with `aria-disabled="true"` and no `disabled` attribute; no Grapple and no Coup de
   Grace.
2. **Greyed click:** `warnedBy(() => button.click())` gives that reason; `dialogLog.length` doesn't change.
3. **The Thug's weapon drawn** (update its `system.ready`): Disarm goes live without another step (`waitFor`, no
   `refreshTargeting`).
4. **Moved adjacent:** Grapple appears, Cover Fire goes (engaged in melee), and Coup de Grace appears, barred, its tooltip
   saying the Thug isn't helpless. Moved back: it's gone again.
5. **Helpless and adjacent:** Coup de Grace is live; clicking opens the dialog with `[name=action]` at `coupDeGrace`
   (`answerDialog`, as step 1, returning null). Remove the status: greyed again.
6. **Each live button opens its own action:** Grapple (unarmed), Disarm and Cover Fire (the drawn rifle): the dialog's
   `[name=action]` is the button's action, and the dialog's title names the weapon.
7. **Two targets:** with the Thug and a second Thug targeted, clicking the second's button leaves it the only target.
8. **Sprawled and adjacent without Curb Stomp:** greyed. With Dirty Fighting Supremacy (the feat that has it; see
   `m69-styles.smoke.js` about line 120 for the set-up): live, and the dialog opens with `[name=trick]` on Curb Stomp.
9. **The gate:** with the agent `stunned` (or any status `actionBlock` refuses), the buttons that fit are greyed with the
   gate's text.
10. **Not the user's:** through `asPlayer` as in the Defense-secret test, a player who doesn't own the attacking token has
    no buttons; one who does has them.
11. **A vehicle targeted:** no buttons, and its rows as before.
12. **Enter on a focused button** opens one dialog, not two.
13. Extend "leaves nothing behind" with `.spycraft-target-readout__action`.

`tests/foundry/layout.smoke.js`, "the turn panel and the readout's buttons (M153)": before `audit("readout", readout)`
draw the fullest readout: the Thug adjacent, not engaged by anyone else, its weapon drawn. Expect at least 3
`.spycraft-target-readout__action` (Grapple, Disarm, Coup de Grace), Coup de Grace barred, then audit; then move it to 10 ft. with the rifle drawn (Cover
Fire) and audit again. Moving the token must not break the panel parts before it: do this at the end, where the readout
already is. The test makes the agent `enraged` and `bleeding`, which is fine.

Run `npm run smoke -- --batch targeting` and `--batch layout`. Then the `text-centring` skill at 1×, 1.25× and 1.5× on the
readout with live and barred buttons, at `--ui-scale` 1 and 2. Fix every finding in CSS. Don't raise a limit.

### Step 7: the turn panel's removals

`module/rules/turn-panel.js`:
- delete `PANEL_ATTACKS` with its comment; `TURN_FOLDS = ["move", "prepare", "initiative"]`; `foldStates` loses `attacks`
  in its body and `@returns`.

`module/apps/FluidInitiativeApp.js`:
- delete `QUICK_EVENTS` (and doc), `PANEL_ACTIONS.attackAction`, `attackOn` (and doc), `attacks:` in `#turnContext`'s
  return, `events:` in the context, `#onEvent` and its `event:` entry in `DEFAULT_OPTIONS.actions`;
- drop `PANEL_ATTACKS` from the import. `rollAttack`, `weaponSlots`, `actionName`, `FLUID_EVENTS` and `addByHand` stay in
  use; let lint find any import left over;
- fix `#turnContext`'s doc ("weapons, and the attack dialog's actions and stance changes" → "weapons and stance changes").

`templates/apps/fluid-initiative.hbs`:
- delete the `<details … data-fold="attacks">` block and the `{{#if events.length}}` block;
- add to `foldPrepare`, last in its body, after the `readyAt` hint:

  ```hbs
  {{!-- Whether an attack from CQB Range asks this character about a stand off (p361; M153), with the defences (M197). --}}
  {{#if turn}}
  <label class="spycraft-fluid__exerted">
  	<input type="checkbox" data-action="standOffAsk" {{checked turn.standOffAsk}}> <span data-tooltip="{{localize 'spycraft.turnPanel.standOffAskHint'}}">{{localize "spycraft.turnPanel.standOffAsk"}}</span>
  </label>
  {{/if}}
  ```

  `foldPrepare` is drawn before the fight too, with no `turn`, so the guard hides the tick there as now. In a started
  fight `foldPrepare` needs `rolled`; the tick used to need only `turn`. **That would hide it for a combatant with no
  count**, so draw it under the weapons in that one case: after `turn.weapons`' list,
  `{{#unless rolled}}…the same label…{{/unless}}`. Make the label one inline partial, used in both.

`styles/combat.css`: delete both `.spycraft-fluid__events` rules. `styles/combat-rounds.css` about line 163: "four folds"
→ "three folds".

`languages/en.json`: delete `turnPanel.folds.attacks` and `turnPanel.attackActionHint`; add `combat.slowedByTerrain`.

**The GC's "Slowed by terrain".** Other change, the ×, `addByHand`, `handEntered` and `HAND_SOURCE` don't change: players
keep typing their own modifiers and taking those off. The new entry is filed with `addFluid`, whose source doesn't start
with `hand-`, so only the GC may remove it. Don't use `addByHand` for it.

- `module/apps/CombatTracker.js`, `_getEntryContextOptions`, after `attackAllOf`, in the same shape:

  ```js
  // Table 5.2's −2, where no Region or scene surface files it (p326–327; M197): the GC's call.
  {
  	label: t("spycraft.combat.slowedByTerrain", { value: signed(FLUID_EVENTS.terrain.value) }),
  	icon: "fa-solid fa-person-hiking",
  	visible: (...args) => game.user.isGM && Boolean(this.viewed?.started) && initiativeMode() === "fluid" && Boolean(combatantOf(...args)?.actor),
  	onClick: (...args) => {
  		const combatant = combatantOf(...args);
  		if (combatant) return addFluid(combatant.actor, "terrain", FLUID_EVENTS.terrain.value, "", { combatant });
  	}
  },
  ```

  Check that a label already localized is drawn as it is (core calls `localize` on it, which leaves an unknown string
  alone). The row's badge shows the −2 at once, its tooltip names it, the owner gets the usual notice, and the GC takes it
  off in the panel.

Then grep the repo (not `node_modules`, `dist`, `.smoke`, `.extract`, `docs/plans`, `PLAN*.md`) for `PANEL_ATTACKS`,
`attackAction`, `attackOn`, `QUICK_EVENTS`, `fluid__events`, `data-event=terrain`, `data-fold="attacks"`, `folds.attacks`.
Only tests (step 8) and history in `docs/ROADMAP.md` and `CHANGELOG.md` may remain.

### Step 8: the panel's tests

- `tests/rules/m153-turn.test.js`: `[null, null, null]`; keys `["move", "prepare", "initiative"]`, equal to
  `[...TURN_FOLDS]`; delete "never hold Special attacks open".
- `tests/templates.test.js`, beside the turn panel's other checks: the panel template has no `data-action="attackAction"`,
  `data-action="event"` or `data-fold="attacks"`; the readout template has no ` disabled` attribute on its buttons.
- `tests/foundry/m153-turn.smoke.js`:
  - "the panel's folds keep what they hold" (about line 109): three keys, `[false, false, false]`, and fix the comment.
  - "the panel stands wide and short" (about line 213): three folds.
  - New, "special attacks are the readout's, and the stand-off tick is with the defences (M197)": no
    `[data-action=attackAction]`, `[data-action=event]` or `.spycraft-fluid__events`; exactly one
    `[data-action=standOffAsk]`, inside `details[data-fold=prepare]`; ticking it sets
    `combatant.system.standOffAsk === true`; with the combatant's initiative null in the started fight there is still
    exactly one; before the fight there's none.
  - New, "the GC's Slowed by terrain, in the tracker's row menu (M197)": the entry is visible for the GC in a started fluid
    fight, and not before it starts, in the static variant or for a player. Its `onClick` leaves one `terrain` entry of −2
    pending, which the GC's panel shows with an ×. Through `asPlayer`, the owner's panel lists it with no ×, still has
    `[name=otherLabel]`, and has an × on a modifier the player adds there. No test calls `_getEntryContextOptions` yet:
    build its arguments from how `combatantOf` there reads them (the row's element).
- `tests/foundry/combat.smoke.js` (about line 474): `[data-action=event]` proves nothing now; replace with
  `expect(app.element.querySelector("[data-action=delay]"), "no Delay").toBe(null);`.
- `tests/foundry/layout.smoke.js` (about line 3333): make the modifier pending from the Other row (set
  `[name=otherLabel]` to "Layout" and `[name=otherValue]` to "-2", click `[data-action=other]`); "three folds", `toBe(3)`;
  the "all four open" comment; expect `details[data-fold=prepare] [data-action=standOffAsk]` before auditing the open
  folds. If `open > closed` or `> 10` fails, lower nothing: find what stopped being measured.

### Step 9: docs

- `docs/design/architecture.md`:
  - "Targeting readout" (about line 1336): the buttons, `target-actions.js` (both), what's hidden and what's greyed, the
    click, and that `estimateTargets` entries carry `situation`, and estimates `kind` and `maxFeet`.
  - "Your turn (M153)" (about line 7427): "The panel." loses the attack dialog's actions; "Once a fight, and folds (M186)."
    has three folds; "Wide (M193)." loses `attacks`; "Stand offs." says where the tick is.
  - Say where `measuredFeet` is used, that a Coup de Grace is listed only when adjacent, and that the GC's "Slowed by
    terrain" is in the tracker's row menu, filed outside the `hand-` source so its owner can't remove it.
- `docs/ROADMAP.md`: "## M197: Special attacks on the targeting readout (built, <date>)" after the last entry and before
  "Before going public", in M193–M196's form: what Alex asked, the buttons, the greying, the removals, the GC's
  Slowed by terrain, the two rules fixes, old macros, tests, smoke results. M193's last line becomes "The removals were built in M197.", and its `PLAN.md`
  citation `docs/plans/m193-turn-panel.md`. Leave M196's `@@SMOKE@@` alone (another session's).
- `CHANGELOG.md`, `[Unreleased]`, beside the M186/M193 turn panel entry, in plain words: the buttons beside a targeted
  token and why Coup de Grace is greyed; the panel without Special attacks, Slowed by terrain and Stand Off (the system
  records both); the GC's "Slowed by terrain" in the tracker's row menu; Suppressive Fire is in a firearm's attack window; Offer stand offs is
  under Prepare and defend; grapples and disarms reach an adjacent Large opponent. Amend the M186 and M193 bullets only
  where they'd mislead.
- `CLAUDE.md`: M193's sentence cites `docs/plans/m193-turn-panel.md`, without "Phase B's removals wait on Alex"; add
  "M197 (special attacks as buttons on the targeting readout, and out of the turn panel, `PLAN.md`) is built and
  smoke-tested."; the milestone range and "milestones M0–M…" lines take in M197. Another session may have changed these.
- Guides: grep `packs/src/journal/*.json` and `wiki/` for the targeting readout, the turn panel, Grapple, Disarm, Coup de
  Grace and Cover Fire, and add or fix a sentence where a reader is told how to start one. Edit `packs/src` only; don't
  run `npm run pack` (Foundry may be open) or `npm run wiki:shots`. Note any out-of-date shot in the roadmap entry.

## 4. Verification and acceptance

Smoke runs take the lock folder `Z:\tmp\spycraft-smoke-lock`; if another session holds it, wait. Known flakes are in the
session's memory index; a failure that passes alone with `--grep` is a flake, anything else is yours.

| After | Run |
| --- | --- |
| Step 1 | `npm run smoke -- --batch m153-turn --grep "special attack"` |
| Step 2 | `npm run lint`, `npm test`, the eight batches step 2 lists, each with `npm run smoke -- --batch <name>` |
| Step 3 | `npx vitest run tests/rules/target-actions.test.js`, `npm run lint` |
| Steps 4–5 | `npm run lint`, `npm test`, `npm run smoke -- --batch targeting`, `--batch m51`, `--batch weapon-qualities` |
| Step 6 | `--batch targeting`, `--batch layout`, the `text-centring` skill at 1×, 1.25×, 1.5× on the readout |
| Steps 7–8 | `npm run lint`, `npm test`, `--batch m153-turn`, `combat`, `layout`, `a11y`, `queries`; the `text-centring` skill on the open Prepare fold's tick row |
| End | `npm run lint`, `npm test`, `npm run build`, `npm run smoke:all` |

Look at a screenshot of the panel and of a readout with all four buttons (a patched copy of `smoke.js` in `.smoke/` with a
`page.screenshot` hook): nothing clipped, the buttons wrap inside the readout's 22rem, and the panel's first column ends
cleanly under the weapons.

**Accepted when:**

1. Lint, unit tests and build pass; `smoke:all` has no failure beyond known flakes, each passing alone.
2. The layout batch has no finding, limits unchanged; the centring runs find nothing off-centre.
3. Targeting a token with your own token controlled shows the buttons of section 1's table, and nothing else new.
4. Coup de Grace is on every readout of an adjacent agent or NPC, and on no other. Greyed, its hover says why, and a click
   warns the same and opens nothing; helpless, it opens the dialog on Coup de Grace. Disarm is greyed the same way on a
   target with nothing drawn.
5. Every live button opens a dialog whose Action is its own, and rolling from that dialog isn't refused for reach, range,
   Size, shots or state. That includes an adjacent Large target.
6. The GC files "Slowed by terrain" from the tracker's row menu and can take it off; its owner can't. Players keep Other
   change and the × on what they typed. The panel has three folds, no Special attacks and no chips; the tick is under Prepare and defend and still works. A
   stand off accepted still files −5 once and a slowing move −2.
7. Readout rows, the attack dialog's read-out and quick attacks are unchanged (`targeting`, `m51`, `weapon-qualities` and
   `m153-turn` pass without loosened expectations).
8. `git diff` from this work touches only section 2's files and step 9's docs.

Stop there and report to Alex. Don't commit.

## 5. Open questions

None: Alex has settled them (section 1). Also settled (2026-11-29): no Stand Off entry in the tracker's menu, since accepting
one files the −5 itself; a stand off played out at the table goes in Other change.
