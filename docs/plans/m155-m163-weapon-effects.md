# Weapon animations and effects, audited: M155–M163

An audit of how the system plays JB2A's animations for weapons, with the work it leaves, written 2026-11-24. It was made
by reading code, not by watching anything play: no Foundry ran in that session. Line numbers are hints, so grep for the
named function.

What was read:

- Ours: `module/actions/animations.js`, `module/rules/animation-preset.js`, the three call sites
  (`attack/roll.js`, `attack/lay-down-fire.js`, `attack/damage-roll.js`), `module/actions/area.js`, and the tests.
- **Automated Animations 7.0.0** (`github.com/theripper93/autoanimations`, Foundry 14 only). This is the maintained
  module. `otigon/automated-jb2a-animations` stopped at Foundry 12; don't read that one, its data shapes are older.
- **Sequencer 10.0.0** (Foundry 13–14) and **JB2A free 0.9.4** (its 1,343 Sequencer paths, `dev/dist/animations_flat.json`).
- **Cyberpunk RED Core** (`gitlab.com/cyberpunk-red-team/fvtt-cyberpunk-red-core`, `master` and `dev`).

The house rules are in `CLAUDE.md`, `docs/LEGAL.md` and `docs/testing.md`. Build the milestones in order; M155 and M156
are fixes to what's there, and the rest add to it. M163 is numbered last but is built after M158 (see its brief).

## 1. What Cyberpunk RED does

The Cyberpunk RED system itself has no animation code at all: no mention of JB2A, Sequencer or Automated Animations in
`src/`, on either branch. What its players see comes from three other places.

- **Automated Animations' own handler for it** (`src/system-support/aa-cyberpunkred.js`). It reads the attack's chat
  card and adds:
  - **Misses that miss.** It works out whether the roll beat the range table's DV, and a miss sends the projectile
    past the target (`forceMiss`, Sequencer's `.missed()`).
  - **Autofire and suppressive fire** repeat the animation 10 times, and suppressive fire always misses.
  - **The loaded ammunition's own animation**, when the magazine's ammo item has one (`ammoItem`).
  - Distance measured with elevation.
- **A community preset** for Automated Animations' menus, shared on JB2A's Discord, that gives each weapon a muzzle
  flash, a shot, an impact and sounds.
- **Add-on modules**, such as Diwako's Cyberpunk RED additions (hit and miss effects through Sequencer and the Patreon
  JB2A, a flash of light at the muzzle) and one for grenades.

So the bar is: a shot that visibly misses, bursts that look like bursts, a muzzle flash and an impact, ammunition that
changes the look, grenades that land and go off where they landed, and sound.

## 2. What we do now

Each attack calls `AutomatedAnimations.playAnimation` with the weapon. Automated Animations (A-A below) picks an entry
by the item's own settings, then the weapon's name, then the weapon's kind (`weaponKind`, 25 kinds), whose entries the
system merges into A-A's menus once (`installAnimationPreset`).

What's right, and stays:

- All 25 kinds' animation keys exist in A-A 7's free and Patreon databases. Checked each one; none is missing.
- The system starts the animation itself and stops A-A's chat-message guess on its cards.
- It waits for Dice So Nice, repeats a burst's rounds, passes a reach weapon's reach, and animates every Strafe target.
- A-A's 33 default entries catch only 21 of the 456 compendium weapons by name (swords, bows, crossbows, spears, a
  maul, a rapier, two daggers, claws), and each catch is the right sort of animation.

## 3. What's wrong or missing

Numbered for the milestones below. "Now" facts were read from the code named.

### Broken

1. **Area attacks aimed at a spot don't animate.** A grenade, rocket or launched grenade aimed with `aimArea` has no
   target token, so `animateAttack` passes an empty list, and A-A ends a ranged animation that has no target
   (`router/traffic-cop.js`, "NO TARGETS"). The "Spycraft Grenade" entry only plays when a token is targeted. This is
   the main gap: the weapons with the most to show, show nothing.
2. **No blast is ever drawn.** Nothing animates when a Region is placed by `placeArea` or `placeBlast`: not an attack's
   blast, a deviated miss, a cluster, a cone, a set charge (`explosives.js`), a demolished building (`building.js`),
   a trap (`security.js`) or the GC's explosion hazard (`events.js`).
3. **"Play on damage" can't be switched on.** `playsOnDamage` reads A-A's `playonDamage` setting. A-A registers that
   only for sfrpg and sw5e (`src/settings.js systemSettings`), so for us the read throws, is caught, and is always
   false. `animateHits` never runs, and `docs/design/architecture.md` describes a setting the GC can't find.
4. **A miss looks like a hit.** `playOnMiss: false` makes every target count as hit, so a shot that missed still lands
   on the target.
5. **Suppressive Fire shows nothing** (it goes into a square), and neither does a Strafe's empty squares.
6. **Improving an entry doesn't reach a world that has it.** `mergeMenus` skips any label the menus already hold, so
   raising `PRESET_VERSION` only ever adds kinds. No fix below can reach a world that loaded version 1.
7. **The preset isn't in A-A 7's shape.** `entry()` copies the old module's menu output:
   - `meleeSwitch.options.returning` should be `isReturning`.
   - `macro.name`, `macro.args`, `macro.playWhen` and `sound.file` are `undefined`; the schema wants strings and
     `playWhen: "0"`.
   - Entries lack `advanced`, `motion` and `screenShake`, and `primary.options` lacks `hue`, `randomOffset`, `reverse`
     and `animationSource`.
   - `mergeMenus` runs each entry through `readEntry`, which fills and cleans it, so it works. But nothing tests our
     entries against A-A's models, and a strict check (`AutomatedAnimations.DataModels.validateEntry`) may throw.
8. **Version check is fragile.** `parseImport` refuses a menu whose `version` isn't exactly `SCHEMA_VERSION` (5 now).
   We pass back the world's stored version, which works only because A-A's `checkVersion` runs first. On a refusal
   A-A shows an error and returns; we then record the preset as installed although nothing was added.

### Wrong animation for the weapon

9. Every hurled grenade ends in the same orange explosion: **smoke, tear gas and flash/bang** included. A **Molotov**
   and a pipe bomb are the same grenade.
10. **Exotic hurled weapons (TW) all fly as a thrown dagger**: blowgun, bola, boomerang, atlatl, rock, dart, javelin,
    throwing axe, and the two crossbows (which A-A's default "Crossbow" entry happens to rescue, until a GC deletes it).
11. **Personal defense (PD) is all a punch**: pepper spray, a stun gun, a garrote.
12. Chainsaws swing as swords, a scythe as an axe, a whip as a mace. The dart pistol fires a bullet.
13. **Shot and slug look the same**, and a shotgun is a rifle bullet played twice.
14. **A flamethrower** stretches one fire jet to the target; the weapon fills a cone.
15. **Rockets and missiles** are a fire bolt spell. JB2A's free set has `jb2a.throwable.launch.missile` and
    `jb2a.pack_hound_missile`; A-A's database lists neither, so they need a custom path.
16. **Set explosives and vehicle bombs** play an explosion on the target token, one size, whatever the charge.
17. **A melee weapon past reach** switches to a thrown one only if A-A's range list has its animation: on the free
    JB2A that's the dagger alone. Our `meleeSwitch.video` (an arrow) is never used, since `switchType` is "on".

### Missing against the bar in section 1

18. **No muzzle flash, no impact.** Every entry leaves `source` and `target` off. The free JB2A has
    `jb2a.muzzle_flash.single.01.yellow` and 29 `jb2a.impact.*`.
19. **No movement.** A-A 7 can lunge, recoil, shake, knock back and flash a token, and shake the screen
    (`motion`, `screenShake`; target motion has `onlyOnHit`). Unused.
20. **No sound.** Every `sound.enable` is false. JB2A ships no sounds, so this needs files we may ship.
21. **Ammunition doesn't change anything.** A-A looks up the loaded ammo's name before the weapon's (`ammoItem`).
22. **Nothing for a critical hit or an error.** The free JB2A has `jb2a.ui.critical.red`, `jb2a.ui.critical_miss.red`
    and `jb2a.ui.miss.white`.
23. **What a blast leaves behind isn't drawn.** Fire, smoke and gas Regions (`hazards.js`) are flat colour.
24. **The GC can't tune it from our settings**, and the wiki doesn't say how to tune it in A-A.

## 4. The approach

Alex's call (2026-11-24): **support both setups.** With A-A, token-to-token attacks play through it, since GCs know
its menus and can edit our entries there. Without A-A, but with Sequencer and a JB2A, the same attacks play through
**a small Sequencer layer of our own** (M163). That layer also does, in either setup, what A-A can't aim at or can't be
told: a point on the map, a Region the system already drew, a miss's deviation, an outcome mark.

- **One table, two outputs.** So the two setups can't drift apart, each weapon kind is one row in
  `module/rules/effect-catalogue.js` holding both its A-A database key and its Sequencer path. `animation-preset.js`
  builds A-A's entries from the rows, and `effects.js` plays from the same rows. Set this up in M156, when the kinds are
  being rewritten anyway, even though M163 is what first plays from them.
- **Never both at once.** One function decides who plays an attack: A-A when it's active, ours otherwise. The parts
  A-A never does (blasts, cones, marks, lingering effects) are always ours.

- A-A 7 does take a Region as its "template" (`templateData`, and a `proToTemp` preset: projectile, explosion,
  after-image). Don't route blasts through it. Our blast is a polygon outlined along the grid with its origin at
  Ground Zero, a miss moves it, and a GM query may create it; A-A's sizing reads the shape's bounds and its
  `removeTemplate` would delete our Region. One Sequencer call at a known point is simpler and can be tested.
- All Sequencer use goes in one new file, `module/actions/effects.js`, behind `game.modules.get("sequencer")?.active`.
  Nothing else imports `Sequence`. Without Sequencer and a JB2A, every function returns at once.
- Which file plays for what is **pure data** in `module/rules/effect-catalogue.js`: no Foundry globals, with tests.
  Each row gives a Sequencer database path for the free JB2A and, where better, one for the Patreon. A test checks
  every free path against a list of the free JB2A's paths (see M155 item 4).
- A failure is logged and never thrown, as `play` does now.
- The order of work is fixes, then blasts (the biggest gap), then flash and impact, then attacks without A-A, then
  the rest.

Things to know about the modules:

- A-A's `playAnimation(token, item, options)` passes `options` straight through. The ones that matter:
  `targets`, `hitTargets` (tokens; matched by `id`), `playOnMiss`, `forceMiss`, `overrideRepeat`, `reach`,
  `extraNames`, `overrideNames` (tried **before** the item's name), `ammoItem`, `templateData`.
- With `playOnMiss: true`, a target not in `hitTargets` gets Sequencer's `.missed()`, and target motion marked
  `onlyOnHit` is skipped.
- Sequencer effects are sent to every client by Sequencer; play them once, from the client that made the attack.
- Sequencer's paths end in a range for stretched files (`.05ft` … `.90ft`); give the path without it and
  `stretchTo` picks one.

## 5. Verification

After every item: `npm test` and `npm run lint`.

After every milestone:

```sh
npm test
npm run lint
npm run build
npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e
npm run smoke -- --batch layout        # if any markup or CSS changed
```

The animations batch only tests anything with the modules linked in, which needs Alex's machine. A cloud session
writes the smoke tests and says plainly that they haven't run.

**Acceptance for a milestone:** every item is built or reported skipped with the reason; each has a unit test, and a
smoke test that plays it and reads what Sequencer or A-A was given (`aa.preAnimationStart`,
`Sequencer.EffectManager.effects`); the three commands pass; ROADMAP and `docs/design/architecture.md` are updated.
Then ask Alex to watch each kind once, because no test can say whether it looks right.

## 6. The milestones

Each item gives **Now**, **Build**, **Test** and a size: S under half a day, M about a day, L more.

### M155: Fix what's there

1. **Entries in A-A 7's shape** (finding 7). S.
   - **Build:** rewrite `entry()` in `animation-preset.js` to the schema in A-A's `src/data/entries.js` and
     `fields.js`: every key present with the right type, `isReturning`, empty strings for unset text, `playWhen: "0"`,
     `advanced`, `motion`, `screenShake`. Drop the copied `levels3d` particle block down to what the schema lists.
   - **Test:** unit: every entry has exactly the schema's keys (keep a hand-written key list in the test, with the
     A-A version it was read from). Smoke: each entry passes `AutomatedAnimations.DataModels.validateEntry` unchanged.
2. **Entries that can be updated** (finding 6). M.
   - **Build:** stop using `mergeMenus`. Use `AutorecManager.getMenu(menu)` and `setMenu(menu, entries)`. For each of
     our entries: add it if its label is missing; replace it if the one there has `metaData.name === "Spycraft"`, an
     older `metaData.version`, and is unchanged from what that version shipped; otherwise leave it.
   - To tell "unchanged", store a hash of each entry as shipped in `metaData.hash` and compare it with the hash of
     the entry found (without `id` and `metaData`). Version 1 entries have no hash: treat one as unchanged when it
     equals version 1's output run through `readEntry`. Keep version 1's builder in a small frozen file for that.
   - One the GC deleted stays deleted, as now: record the labels added in the `animationPreset` setting (make it an
     object `{version, labels}`; migrate the number).
   - **Test:** unit: add, replace-unedited, keep-edited, keep-deleted, and the setting's migration.
3. **Don't claim an install that failed** (finding 8). S.
   - **Build:** item 2 removes `parseImport`. Still read `getAutorecEntries().version`; if it isn't the version the
     preset was written for (a constant, 5), log one warning and install nothing, leaving the setting alone.
   - **Test:** unit.
4. **A list of the free JB2A's paths, for tests.** S.
   - **Build:** `tests/fixtures/jb2a-free-paths.json`: the path list from the free module's
     `dev/dist/animations_flat.json` with the range suffixes folded. It's a list of names, not assets. Put the JB2A
     version and the date at the top of the test that reads it, and a script line in `docs/testing.md` to refresh it.
   - **Test:** every custom path in the preset and (later) the catalogue is in the list.
5. **Our own "when to animate" setting** (finding 3). S.
   - **Build:** a world setting `animateOn`: "attack" (default) or "damage". `playsOnDamage` reads it. Words in
     `languages/en.json`. Fix the architecture note.
   - **Test:** unit both ways; the existing `animateHits` tests move to the new setting.
6. **Misses miss** (finding 4). M.
   - **Now:** the attack card's outcome is known when `animateAttack` is called (`cardOutcome(cardState(message))`),
     per target for a Strafe.
   - **Build:** pass `playOnMiss: true` and `hitTargets` (the tokens hit). A held check, Cover Fire and anything with
     no attack roll count as hits. Extra attacks from one action (flurry, a kick at another opponent) each have their
     own card: animate each against its own outcome instead of once for the lot.
   - When a later spend turns a miss into a hit or back (a boost, a Chance feat), don't replay.
   - **Test:** unit: `hitTargets` for hit, miss, Strafe with both. Smoke: a missed pistol shot's effect has
     `missed` set (read the data on `aa.preAnimationStart`).

### M156: The right animation for each weapon

Findings 9–17. All data, in `animation-preset.js`, shipped as preset version 2 through M155's updater. M in all.

1. **New kinds**, with `weaponKind` reading the weapon's name-independent data only (category, sub-category,
   qualities, damage types; check `module/rules/weapons.js` for what each weapon carries):
   - `crossbow` (bolt), `blowgun` and `dartGun` (a dart on Patreon, the bolt on free), `sling`/`rock` (boulder toss,
     small), `boomerang` (a returning throw where the Patreon has one), `javelin` (spear on Patreon),
     `throwingAxe` (hand axe on Patreon), `spray` (pepper spray: a short cone of mist), `stunGun`
     (`jb2a.static_electricity` on the target), `garrote` (no projectile; a brief mark on the target), `chainsaw`,
     `whip`.
   - If the data can't tell two weapons apart (a blowgun from a bola), add an optional `system.animation` key to the
     weapon model, set it in `packs/src`, and let it override the kind. Run `npm run pack` rules as usual.
2. **Grenades by what they do.** Split `grenade` using the area the weapon makes (`attackArea`: `kind`, `fire`,
   `smoke`, `contagion`): fragmentation, concussion, flash/bang, smoke, gas, incendiary (Molotov: the flask throw).
   The thrown object differs here; what happens where it lands is M157's.
3. **Shot against slug.** Shot: three or four `bullet` tracks with `randomOffset` on. Slug: one heavy bullet.
4. **Rockets and missiles**: custom paths to the missile launches, with the fire bolt kept as the fallback when the
   path isn't in the installed JB2A (`Sequencer.Database.entryExists`), chosen at install time as `patreon` is now.
5. **Melee switch**: set `switchType: "custom"` with a real thrown animation for knives, axes, hammers and spears, and
   `"off"` for the rest, so a club never becomes an arrow.
6. **Test:** unit: `weaponKind` for one weapon of every category and sub-category pair in `packs/src` (50 today, vehicle weapons included;
   list them from the packs so a new pair fails the test), every kind's free-path check from M155 item 4, and that no
   weapon in the packs has a null kind.

### M157: Blasts, cones and things that land

Findings 1, 2, 5, 14, 16. The biggest piece. L.

1. **`module/rules/effect-catalogue.js` and `module/actions/effects.js`** as section 4 describes. S.
   - `effects.js` exports small verbs, each taking pixels and squares, never a Region: `projectile(from, to, row)`,
     `burst(at, radiusSquares, row)`, `cone(from, rotation, lengthSquares, row)`, `linger(regionUuid, row)`,
     `mark(token, row)`.
   - **Test:** unit with a fake `Sequence` that records its calls.
2. **A thrown or launched charge flies to where it was aimed.** M.
   - **Now:** `roll.js` holds `aimSpot` and calls `animateAttack` with no target.
   - **Build:** when there's an aim spot and no target token, play `projectile` from the attacker to the spot, with
     the weapon kind's row (grenade arc, launched grenade, rocket, mortar shell with its hang time when it has one).
     Indirect fire arcs; a rocket flies flat.
   - **Test:** smoke: throw a fragmentation grenade at a square with no token there; one effect starts at the
     thrower and ends at the spot.
3. **The blast goes off where the Region is placed.** M.
   - **Now:** `placeArea` and `placeBlast` create the Region after the damage roll, or after `deviateMiss` moves it.
   - **Build:** at the one place a blast Region is created (`createRegion`'s callers in `area.js`; do it by the
     Region's flags, not per caller), play `burst` at Ground Zero. Size it to the outermost ring
     (`increment × rings` squares) so the picture matches the shading. Pick the row by the area: explosive, fire,
     smoke, gas, flash (a white flash and nothing left behind), cluster (several small bursts across the radius).
   - A deviated miss: the projectile from item 2 already flew to the aimed spot. Play a second, short hop from there
     to where it went off, then the burst, so the table sees it bounce. The Region's `aimed` flag has the first point.
   - Scale by damage: a pipe bomb and a 1,000-lb. bomb shouldn't differ only in radius. Three rows by the dice's
     maximum (small, large, huge), the huge one with scorched earth (`jb2a.scorched_earth.black`) left for a few
     seconds and a screen shake (item 5).
   - Play it from the client that created the Region. Where a GM query created it for a player, the GM's client
     plays it. Don't play for a Region moved or redrawn later.
   - **Test:** smoke: a hit grenade bursts at the aimed spot at the ring's size; a missed one bursts where the Region
     went; `placeBlast` from the Demolitions flow bursts; a moved Region doesn't burst again.
4. **Cones.** S.
   - **Build:** a flamethrower's or beehive round's cone plays `cone` along the Region's rotation and length. Change
     the "Spycraft Flamethrower" A-A entry to a short muzzle effect only, so the two don't double.
   - **Test:** smoke.
5. **Screen shake, with a way out.** S.
   - **Build:** large and huge bursts shake the canvas (Sequencer's `canvasPan().shake`). A client setting turns
     shaking and flashes off, and Foundry's `core.photosensitiveMode` turns them off whatever ours says.
   - **Test:** unit: neither is added in photosensitive mode.
6. **Suppressive Fire and a Strafe's empty squares.** S.
   - **Build:** `lay-down-fire.js`: play the weapon's bullets from the shooter across the zone's squares, a few
     rounds spread over them. A Strafe: the same across the squares between its targets.
   - **Test:** smoke: suppressive fire starts effects that end inside the zone.
7. **What's left behind** (finding 23). M.
   - **Build:** when `hazards.js` starts a fire, smoke or gas Region, attach a looping effect to it with `linger`
     (`jb2a.flames.04.loop.orange`, `jb2a.smoke.plumes_loop.01.grey`, `jb2a.fog_cloud.01.white` tinted for gas),
     persisted, named by the Region's id, and ended when the Region is deleted or the hazard burns out
     (`Sequencer.EffectManager.endEffects({ name })`). Mask it to the Region's shape. A world setting turns lingering
     effects off, for slow machines.
   - **Test:** smoke: the effect exists while the Region does, and is gone after it's deleted.

### M158: Flash, impact and movement

Findings 18, 19. Preset version 3. M.

1. **Muzzle flash** on every firearm kind: the `source` section with `jb2a.muzzle_flash.single.01.yellow` as a custom
   path, small, at the barrel end (anchor it toward the target; A-A's `rotateSource`), not waited for. A weapon with
   a suppressor fitted gets none: pass `overrideNames: ["Spycraft <Kind>, suppressed"]` and ship those entries.
   Check how the system records a fitted suppressor before choosing the test.
2. **Impact** on the target for bullets (`jb2a.impact.*`, small), with `onlyOnHit`-style behaviour: A-A's target
   section plays on a miss too, so if it can't be limited to hits, play the impact from `effects.js` for the tokens
   hit instead.
3. **Motion**: recoil for long guns and heavy weapons, a lunge for melee, a shake on a target hit (`onlyOnHit`).
   Keep distances small (a tenth of a square). These need `Sequencer.MotionManager`; A-A skips them without it.
4. **Critical hits and errors** (finding 22): `mark` the target with `jb2a.ui.critical.red` when a critical is
   activated, and the attacker with `jb2a.ui.critical_miss.red` on an activated error. These happen after the roll,
   from the card's buttons; find where the card records each (`check-card.js`, `critical-miss.js`). A world setting
   turns marks off.
5. **Test:** unit for the entries; smoke: a pistol's data has `source.enable` and the custom path; a suppressed one
   doesn't; an activated critical starts one effect on the target.

### M159: Ammunition

Finding 21. M.

- **Now:** `module/rules/ammo.js` gives each attack an ammo profile (the round loaded).
- **Build:** map round types to a look in the catalogue, not to names: tracer (a brighter, coloured track),
  incendiary (a small fire impact), armor-piercing (a spark impact), rubber or baton (no blood-coloured impact),
  dart or tranquilizer, flare and illumination (a light that hangs), a shotgun's shot and slug (M156 item 3 moves
  here if the round, not the weapon entry, decides it).
- Pass the look as `overrideNames` so it wins over the weapon's kind but a GC's entry for the weapon's exact name
  can still be set to exact-match and win. Ship the entries.
- Only what the book's ammunition tables list. Verify each round's page before adding its row, and cite it.
- **Test:** unit: profile to names. Smoke: a tracer round's data differs from ball.

### M160: Sound

Finding 20. This needs a decision from Alex first, so ask before building.

- **The question:** JB2A has no sounds, and the system ships none. Options:
  1. Ship a small set of our own (about a dozen: pistol, rifle, shotgun, automatic burst, suppressed shot, blade,
     blunt, punch, explosion small and large, fire, grenade bounce). Each file needs a licence we can ship under
     (CC0, or CC BY with a credits file) and a line in `docs/LEGAL.md`. Recommended, if Alex will pick the files.
  2. Ship none, and give each entry an empty sound slot with a wiki page on filling them from a sound module.
- **Build (option 1):** `assets/sounds/`, credits in `docs/LEGAL.md` and the release notes; `sound` set on each
  entry's primary section and on the catalogue's rows; a burst repeats the shot's sound with the animation; one
  world volume setting and a client mute.
- **Test:** unit: every sound path in the preset exists on disk. The leak guard already scans assets; keep it green.

### M161: The GC's controls, and the wiki

Finding 24. S–M.

1. A "Weapon effects" settings group: when to animate (M155), marks (M158), lingering effects and shake (M157),
   sounds (M160), and a button, "Reset the system's Automated Animations entries", that puts back the shipped set
   after asking.
2. The welcome card's animations row says what's working at each level: nothing without Sequencer and a JB2A;
   everything with those two; and with A-A as well, weapon attacks play through its menus, where the GC can edit them.
   A-A stops being required for the feature to read "Working".
   `module/rules/recommended-modules.js` holds the feature rows.
3. `wiki/`: a page on animations. What plays when, the modules, the free and Patreon differences, how to change one
   weapon's animation in A-A (the item's header button), how to change a whole kind (the "Spycraft …" entries), how
   to turn pieces off.
4. Layout: any new settings markup goes through the layout batch (`CLAUDE.md`, "Layout: words sit in the middle").

### M162: Everything else that could animate

Lower value; do it last, and only the rows Alex wants. Each is one `mark`, `burst` or `linger` call at a place the
system already has. S each.

- Healing (First Aid, a medkit): `jb2a.healing_generic` on the patient.
- A stun or flash/bang's effect on those who failed the save: `jb2a.dizzy_stars` while the condition lasts.
- On fire (the condition): flames on the token while it lasts.
- A gadget's attack mechanism by its damage type (a laser: `jb2a.lasershot`; electricity: `jb2a.electric_arc`).
- Vehicle hits, crashes and a destroyed vehicle (explosion, then smoke plumes left on the wreck).
- A set charge's countdown: a blinking marker on its square for those who can see it.
- Falling damage on landing; breaking a door or scenery (`jb2a.impact.ground_crack`).

### M163: Attacks without Automated Animations

Alex's call: both setups are supported. Build this **after M158**, so the flash, impact and movement rows exist, and
before M159, whose ammunition looks then have to work in both. L.

1. **Who plays.** S.
   - **Build:** in `animations.js`, `play` chooses: A-A active → as now; else Sequencer and a JB2A active →
     `effects.js`; else nothing. Unit-test all three, and that an attack never reaches both.
2. **Ranged attacks.** M.
   - **Build:** `shot(from, targets, row, { rounds, hits })` in `effects.js`: the row's projectile from the attacker's
     token, `stretchTo` each target, `repeats` for a burst (same cap of 6), `.missed()` for a target not hit, random
     mirror, the entry's delay between rounds. Then the row's explosion at the target where the kind has one and no
     blast Region will be drawn (M157 draws those).
3. **Melee attacks.** M.
   - **Build:** `swing(from, targets, row, { reach, hits })`: the row's melee file at the attacker, rotated toward the
     target, sized by the attacker's token as A-A does (token width in squares × 5 for weapon swings). Past reach,
     the row's thrown file if it has one, else the swing moved toward the target. Read A-A's `meleeAnimation.js` for
     the anchor and size it uses, so a swing looks the same in both setups.
4. **Flash, impact, movement, marks.** S.
   - **Build:** the same rows M158 put into A-A's `source`, `target` and `motion` sections, played by `effects.js`.
     Motion needs `Sequencer.MotionManager`; skip it when it's absent.
5. **What the GC loses without A-A, said plainly.** S.
   - No menu to change one weapon's or one kind's animation. Give one escape hatch: a weapon's optional
     `system.animation` key (M156 item 1) may name any kind, set from the item sheet. Say so on the wiki page (M161).
   - Per-item A-A settings on a weapon are ignored in this setup; that's expected.
6. **Test.** M.
   - Unit: a fake `Sequence` records the calls for one kind of each sort (bullet, burst, thrown, launched with
     explosion, melee in reach, melee past reach, unarmed), hits and misses.
   - Unit: every row has both an A-A key and a free Sequencer path, and the path is in the fixture (M155 item 4).
   - Smoke: a second run of the animations batch **without** `autoanimations` in `--modules`
     (`--modules sequencer,socketlib,JB2A_DnD5e`). Split `animations.smoke.js` so each test says which setup it needs;
     today the whole file returns early without A-A. The pistol, knife, unarmed, burst and miss tests each get a
     twin that reads `Sequencer.EffectManager.effects` instead of `aa.preAnimationStart`.
   - Add both runs to `docs/testing.md`.

## 7. Open questions for Alex

1. **Sound** (M160): ship our own files, or leave slots empty?
2. ~~Is a JB2A plus Sequencer, with no A-A, a setup worth supporting?~~ **Answered: yes, support both** (M163).
3. **Lingering fire and smoke loops** cost frames on a big map. Default on or off?
4. **Where "Spycraft" shows in A-A's menus**: the labels carry the name M54's rename will change. The updater from
   M155 item 2 can relabel them then; say if they should be neutral now ("Agent Pistol"?) instead.

## 8. Not checked

- Nothing was run in Foundry. Whether A-A 7's `validateEntry` accepts today's entries, whether `animations.smoke.js`
  passes on A-A 7, and how any of it looks are unknown until the batch runs on Alex's machine. Run it before M155
  starts, so the baseline is known:
  `npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e`.
- The Patreon JB2A's Sequencer paths weren't read (the module is private). Patreon rows here come from A-A's Patreon
  database only; anything addressed by a custom path needs checking on a machine that has it.
- The community Cyberpunk RED preset and the add-on modules in section 1 were described from their listings, not
  read.
