# M213–M215: The Night Desk, a tutorial mission with a coach

Written 2026-12-25 for a session that hasn't seen the conversation. Read `CLAUDE.md` first. Grounded in the tree at
`d5f8e1de`. Built: every step of §7 but 0 and 9, so the coach, the mission for one person and the group's (M213–M215). It has never
been run in Foundry: §7's step 0 and every smoke batch are still to do. Next is step 9, Alex playing it. M215 was built
ahead of that because Alex asked for it.

- **M213:** the coach: the panel, the ring round what it's talking about, and the engine that knows when a step is done.
- **M214:** *The Night Desk* for one person at the GC's browser.
- **M215:** the same mission for a GC and their players.

Each can ship without the next.

These were M212–M214 until 2026-12-25, and the first commits say so. `develop` had given M212 to the December gap audit.

## 1. Goal and constraints

Alex asked for "a Tutorial scenario that kind of ran the gm/player through the rules", "through a very short adventure
with skill checks and combat", with "popups explaining the rules", then chose to have both the solo and the group
version planned. The aim: someone who has never played opens a world, presses one button, and 20 to 30 minutes later has
made checks, spent action dice, fought a guard and healed, using the real sheets, dialogs and cards.

**Rules for the build**

1. **Nothing is faked.** Every roll is the system's own, with no fixed dice and no fixed results. A step has words for
   success and for failure, and a failure changes the story but never ends it.
2. **A step ends when the reader has done the thing,** not when they press Next. Steps with nothing to do have Next. Every
   step has Skip.
3. **It leaves the world as it found it** (§5). A GC may run it in the middle of a campaign.
4. **It never blocks.** The coach doesn't dim the screen or catch clicks meant for something else. Closing it pauses the
   run, and it can be resumed after a reload.
5. **Our words only.** The story is original, and the rules text is paraphrased with its page. No book names, Factions
   or quotes (`docs/LEGAL.md`). "Rulebook p63" is a PDF page, as everywhere else.
6. **Short.** At most 60 words of coaching a step, held by a test. More goes behind "Why?".
7. Foundry 13 and 14 both, with anything they spell differently in `module/foundry-compat.js`.

**Not in scope:** chases, Dramatic Conflicts, gear picks, making an agent, vehicles, special attacks. The coach could
carry short lessons on those later; the engine takes any script, so nothing here should assume *The Night Desk*.

**Why not Foundry's tours.** Core's Tour steps on with its own Next button and lays an overlay over the page, so it can
explain a button but can't wait while the reader opens a dialog, rolls and spends a die. (From knowledge of core, not
checked here: there is no Foundry in a cloud session. Step 0 confirms it.)

## 2. What the code already says

Found while planning. Each of these shapes the design.

| Finding | Where | What it means here |
|---|---|---|
| Bluff/Deception and Security/Disable are **secret**: rolled blind to the GC (p122, p158) | `module/rules/checks-table.js` | Neither can be the first lesson. A secret check may be boosted, but the player never sees the result. |
| Athletics/Climb and Sneak/Hide are **active** (p115, p163) | same | They carry the lessons on boosting, threats and errors. |
| Disable has no DC: its result is damage the lock saves against (p158) | same | Left out. It's the wrong rule to meet first. |
| Noor Castellane (premade Intruder) has 4 ranks in Athletics, a Climbing Kit II, a climbing Interest, and *Burglar*, which makes her Sneak threat range 19–20 | `packs/src/agents` | She suits both checks and has a reason to talk about threat ranges. |
| `gcRuns()` treats an agent **no player owns** as a special NPC the GC runs | `module/actions/action-dice.js:154` | In a solo game Noor would be an NPC to the rules. §4.4 fixes it. |
| `opposingAgent()` lets a player activate an error only with their **assigned character** | `module/chat/check-card.js:845` | In a solo game a guard's error is the GC's to press. In a group the copies must be assigned, or the button is missing. |
| An NPC with Threat Level 0 takes the **team's** | `module/data-models` (`threatLevel \|\| currentThreatLevel()`) | In a Level 10 campaign the guard would be Level 10. The tutorial's guard is stored at Threat Level 1. |
| `startSession()` bumps the session count, deals the GC's dice and clears **every** organization's goal dice | `module/actions/action-dice.js:452` | Never called. The tutorial sets its own agents' dice directly. |
| `endScene()` touches the actors of **every** Foundry scene | `module/actions/scene.js:245` | Never called, and the step on the wrap-up card points away from End scene. |
| `awardMission()` pays the world's mission ledger | `module/actions/mission.js:468` | Never called. The last chapter shows the sum in words. |
| The budget dial is **off** by default (M188), so half actions aren't shown or enforced | `module/actions/dials.js` | The combat steps count half actions in the coach's own words, and don't point at the pips unless `showsBudget()`. |
| A GC may preview a briefing without sending it | `previewBriefing()` | The solo briefing leaves no transmission behind. |

## 3. The mission

*The Night Desk.* An auction house keeps a second set of books. The team wants the ledger from the night desk before the
morning shift. One agent goes in over the back wall. Places and people are named by what they are ("the porter", "the
night guard").

| # | Chapter | What the reader does | What it teaches |
|---|---|---|---|
| 1 | The briefing | Reads the briefing, opens the sheet, finds Athletics | The agent file, the d20 roll, what a DC is, their action dice |
| 2 | Over the wall | Athletics/Climb, DC 20, on a 7 ft. ledge with handholds (Table 2.19, p115) | Bonus and DC, gear bonus, reading a card, **boosting with an action die** |
| 3 | The back hall | Sneak/Hide against the guard, then Bluff/Deception on the porter | **Opposed checks**, threats and errors; then a **secret** check, and why the result is hidden |
| 4 | The night desk | A fight with the night guard | Initiative, the turn, drawing, targeting and the readout, attacking, damage, a standard NPC's Damage save, the guard's own turn |
| 5 | Out the front | Heals with action dice, reads the wrap-up | Vitality and wounds, healing outside combat, how XP is earned, what to open next |

**What failure does**

- **Climb:** the ledge is 7 ft. up because a climb moves ¼ Speed a check (p115), so one check does it at Speed 30 or more,
  and because a fall costs 1d6 per 10 ft. (p338), so this one costs none. A climb can't be retried. The agent goes round
  by the yard door instead, and the guard has heard them: in the next check he is *looking* (Search/Perception), not just
  noticing. That choice is already in the detection window.
- **Hide or Deception:** the guard comes to look, and the fight starts nearer. Otherwise he walks in as the agent lifts
  the ledger, and it starts at 30 ft.
- **The agent drops in the fight:** the coach says what happens at 0 wounds and below (p333), offers "Get back up", which
  restores the copy's health, and goes on to chapter 5.

**The fight's size.** One guard for each agent, one attack on each guard's turn. The guard is the Security Guard sample
(standard, attack +0, Defense 12, Damage save +7 at Threat Level 1) with a SiG-Sauer P220 in .32 ACP (1d6+1). A quick
simulation of Noor (+2 to hit after recoil, 1d12, 10 vitality, 14 wounds) over 40,000 fights:

| Fight | Agent wins | Rounds | Vitality lost | Loses wounds |
|---|---|---|---|---|
| **1 guard, 1 attack a turn** | 100% | 3.0 | 2.9 | 7% |
| 1 guard, 2 attacks | 98% | 3.0 | 4.9 | 22% |
| 2 guards, 1 attack each | 95% | 5.2 | 6.7 | 38% |
| 2 guards, 2 attacks each | 69% | 4.5 | 8.7 | 72% |

So the "two guards" first floated would beat a new player about a third of the time. The simulation left out cover, aim,
criticals, errors and Initiative's changes; check it against the real numbers in step 6.

**Moments.** Threats, errors, criticals, a capped result, a jam or a reeling guard may or may not come up in one honest
run. Each is a *moment*: a short card shown the first time it really happens, over whatever step is open, and then never
again. A threat's moment points at Activate, an error's at the GC's button. Chapter 5 lists the moments that never came
up, each opening to its few lines, so nothing is missed.

**Both seats.** The solo reader mostly plays the agent. A step marked for the GC's seat says so with a tag on the panel
("You're the GC now"): asking for the climb, seeing the porter's hidden result, taking the guard's turn, spending a GC die on
an error.

## 4. Design

### 4.1 Files

| File | Holds |
|---|---|
| `module/rules/tutorial.js` | Pure: the run's state, `advance(run, script, signal)`, matching a signal to a step, moments, chapter gates. No Foundry globals. Header: "the coach's glue, no book page". |
| `module/tutorial/night-desk.js` | The script: chapters and steps as data. Keys, selectors and pages only; the words are in `en.json`. |
| `module/tutorial/scene.js` | The floor plan, tokens and actors as data. |
| `module/actions/tutorial.js` | Turns Foundry's hooks into signals; starts, resumes, stops and clears a run; `registerTutorial()` at init. |
| `module/apps/CoachPanel.js`, `templates/apps/coach.hbs`, `styles/tutorial.css` | The panel and the ring. The stylesheet goes in `system.json`. |
| `languages/en.json` | `spycraft.tutorial.*`, added by hand. |
| `tests/rules/tutorial.test.js`, `tests/tutorial.test.js` | The engine; the script's keys, lengths and pages. |
| `tests/foundry/tutorial.smoke.js` | Plays the mission (§7). |

### 4.2 A step

```js
{
	id: "climb-roll",
	seat: "agent",                     // "agent", "gc" or "both"
	page: 115,                         // shown as "Rulebook p115", opens the reader when there is one
	point: { app: "rollRequest", at: "[data-action=roll]" },   // what the ring goes round; optional
	open: "agentSheet",                // what "Show me" opens when that isn't on screen; optional
	until: { signal: "check", skill: "athletics", check: "climb" },   // none: a Next button
	next: { success: "boost-spare", failure: "boost" }                // or one id
}
```

- `point` names a window by a short key that `actions/tutorial.js` maps to its class, so a renamed class is one edit.
- Words are `spycraft.tutorial.nightDesk.<id>.title`, `.text` and, if there's more to say, `.why`.
- `next` may branch on the signal's outcome. The engine rejects a script with a step nothing reaches or an id that isn't
  there, in a unit test rather than in play.
- Steps lead only forward, inside their chapter, so a script can't loop and a chapter's end is always a gate.

Building it added two things a script needs that this plan had missed:

- **`jumps` on a chapter:** `{ on: { signal: "fightEnd" }, to: "over" }`. The guard may fall to the first shot, before the
  steps on his turn, and the agent may drop at any point. Without a jump the coach would wait for a turn that never comes.
- **`when` on a step:** `{ step: "climb-roll", outcome: "failure" }` (or `not`). `next` can't cross chapters, and the
  back hall reads differently after a fall.

A result stands once it's in: going Back to a step already rolled shows Next, and a second roll doesn't change it.

### 4.3 Signals

The engine sees small plain objects, so it can be tested without Foundry. All of these can be read today; no rules code
needs to announce anything.

| Signal | Read from |
|---|---|
| `check` (skill, check, outcome, natural, threat, error) | `createChatMessage` with the `check` flag, through `cardOutcome` |
| `boost`, `threatSpent`, `errorSpent` | `updateChatMessage`: `boosts`, `threatDice` and `errorDice` on that flag |
| `attack`, `initiative`, `save` | the same flag's `attack`, `initiative` and `save` parts |
| `damage`, `damageApplied` | the damage card's flag and its `applied` list |
| `target` | `targetToken`, this user's |
| `fightStart`, `turn`, `round`, `fightEnd` | `combatStart`, `updateCombat`, `deleteCombat` |
| `healed`, `down` | `updateActor` on `system.vitality` and `system.wounds` |
| `open`, `close` | the render and close hooks of the windows `point` names |

A signal counts only if it comes from the run's own actors, scene, combat or messages. A step also asks "is this already
so?" as it opens (the sheet is open, the target is set), so doing something early isn't punished.

### 4.4 The solo agent counts as a player's

Add one helper beside `gcRuns`: whether a character is played as a player character, which is `hasPlayerOwner` or the
tutorial's flag on the actor. Use it in `gcRuns` and in `isFullSpecialNpc` (`mission.js:291`). Go through the other
`hasPlayerOwner` reads (about 20) and change one only when a step needs it; `documents/combat.js`'s Initiative
grouping is the likely one.

`teamAgent` excludes tutorial actors, as it does a Doppelganger copy, so they never move a campaign's Threat Level or
take a share of its dice.

Two other ways were weighed and dropped: making a player user to own her (it would leave a login with no password on a
hosted world), and setting her default ownership to Owner (it does nothing in a world with no players).

### 4.5 The panel and the ring

- **Panel:** about 360px wide, at the bottom left by default, remembered where it's dragged. From the top: chapter and
  progress ("2 of 5 · Over the wall"), the seat tag, the title, the text, the page. Foot: Back, Why?, Show me, Skip, and Next only
  where there's nothing to do. It moves aside when it would cover what it points at.
- **Above dialogs.** The panel and ring go in the page's top layer (`popover="manual"`), which
  `module/apps/anchored-popover.js` already relies on for popovers. A **modal** dialog is the exception: the browser lets
  nothing outside it be pressed, the top layer included, however late it's shown (seen in Chromium). The panel and ring
  move inside such a dialog while it's open. The conflict picker is the only one here, and *The Night Desk* doesn't open it.
- **Ring:** a border round the element, `pointer-events: none`, following it by `requestAnimationFrame` while shown. If
  the element is off screen or not drawn, there's no ring and Show me opens or scrolls to it. The pulse stops under
  `prefers-reduced-motion`.
- **Accessible:** a new step is announced (`aria-live="polite"`) and focus is never taken from what the reader is doing.
  The panel can be reached and left by keyboard. Escape does nothing to it.
- **Look:** Classic tokens from `styles/classic.css`. Mind the layout rules in `CLAUDE.md`: the foot's buttons are one
  height, and a scrolling body runs to the foot's rule.

### 4.6 Where it starts

- A **Play the tutorial** button on the welcome card, for a GC.
- A button on Game Control's **Mission** page, reading Resume while a run is paused.
- `game.system.api.openTutorial()`.
- A line in the GC's guide ("Setting up a world") and in the Players' Guide ("Start here"), which the wiki build picks up.

A player can't start it: it makes a scene and actors. The Players' Guide says to ask the GC, or to open a world of one's own.

## 5. Leaving no trace

A run makes a folder "Tutorial: The Night Desk" for actors, one for the scene and one for the briefing. Everything made carries the
system's `tutorial` flag with the run's id.

- **Actors are copies.** The premade is imported afresh, and in a group a player's own agent is copied. Nobody's real
  agent takes damage, spends a die or gains XP.
- **The world setting `tutorialRun`** holds the run: its id, mode, chapter, step, moments seen, what it made, and a
  snapshot of what it will change: the GC's dice (`gcActionDice`), the active scene, and in a group each player's assigned
  character.
- **Clear up** deletes the run's combat, messages, scene, actors, briefing and folders, in the smoke harness's order
  (`deleteCreated`: combats, messages, scenes, actors, journal, folders), and puts the snapshot back. If the GC's dice were
  changed by something outside the run, it asks before overwriting them. Only what they come to while the coach is up
  and not at its end is the run's own doing.
- **One run at a time.** A run isn't begun over another GC's, even one begun while the players were choosing. Clear up
  pressed during the set-up stops it and waits for what's on its way; only the GC whose browser is at it can do that.
- **A copy is the GC's.** Duplicate and Import take the run's mark off, so Clear up leaves the copy and it counts in the
  campaign.
- **Chat:** every message whose speaker or flag belongs to the run is deleted. A card about a whole fight names nobody,
  so it carries the combat's id (`ofCombat`): it may be posted by a GC's browser that has no coach. Messages the table typed are left.
- If a session or mission is under way, starting the tutorial asks first, and says what it will and won't touch.
- A test compares the world before and after (§7). The session, mission and scene counts, the ledger and Intel files must
  be the same.

**The scene is built in code,** not shipped in a Scene compendium: v13 and v14 store a scene's background differently, and
a pack would be compiled for one of them. The smoke harness already creates scenes from `{ width, height, grid }` on
both. The floor plan is one SVG we draw (`assets/tutorial/night-desk.svg`, credited as ours), placed as a Tile, with a
few walls. If a Tile proves awkward on either core, use Drawings.

## 6. The group version (M215)

The same script, chapters and words. What changes is who sees what, and when the table moves on.

- **Setting up.** The GC picks who's playing. Each player then chooses a premade agent or a copy of their own. The copies
  are owned by and assigned to their players, which error activation needs. A step names a check, never Noor, and its words use
  the agent's name. An agent with no Climb ranks still rolls it: untrained is a lesson too.
- **Chapters are the gates.** Inside a chapter each person goes at their own pace. The next one opens when everyone is
  done, or when the GC presses Move on. Nobody waits on a step, only at a chapter's end, and the panel says who for.
- **One roller for the porter.** The GC or the players choose who does the talking. The others see why the card is hidden.
- **The fight is shared.** Turn steps follow the combat, not the script: a player's turn steps show on their own turn, and
  the rest see a short "watch for" card. One guard for each agent, up to 6, in one Initiative group.
- **The GC's panel** has its own track: what to read aloud, then what to do (send the briefing, ask for the climb with a
  roll request, run the guards, spend a die on an error). It lists each player's step, with Move on and Help, which shows that
  player the ring again.

**Who writes what.** Only the GC can write a world setting, so:

| State | Written by | Kept in |
|---|---|---|
| Chapter, gates, the GC's own steps | the GC | `tutorialRun` |
| A player's step and moments | that player | a flag on their own User, which the GC's browser can read |
| A player's step that a **blind** roll ends | the GC, whose browser is the one sure to see the roll | `tutorialRun.settled[userId]` |

A player's browser works out where it is from the first two and the third, so a reload or a late arrival needs no query. A player who
leaves is dropped from the gate, and one who joins starts at the current chapter. A coach that's finished, or was put
away in the chapter that's open (`shut`, stored with the place), stays away over a reload and leaves the GC's scene alone.

- The group's briefing is really transmitted (that's the thing to learn), so its record is taken out of the Intel files
  at the end.
- With two GCs only the active one writes, as with the system's other seeding.

## 7. Steps

**Step 0, on the Foundry machine, before M213.** The design rests on these, and none could be checked while planning. On both cores:

1. A `popover="manual"` element shows over a DialogV2 and a popped-out window, and a ring with no pointer events lets
   clicks through.
2. A scene made from code, with one Tile and three walls, looks right.
3. What a player's browser receives when they roll blind (does the message document arrive?). §6 assumes it may not.
4. Core's Tour really can't wait for an action.

`tests/spikes/m213-coach-checks.js` checks all four: paste it into a Script macro, run it as a player in a second browser,
then as the GC, on each core, and copy the reports. It was dry-run in Chromium against stand-ins for Foundry's API only.
Record the answers here. The script can go once M213 is built.

**M213, the coach**

1. **Done 2026-12-25.** `module/rules/tutorial.js` and its tests: advance, branch, already-so, moments once each, gates,
   resuming, a bad script refused.
2. **Built 2026-12-25, not yet run in Foundry.** `CoachPanel` and the ring, driven by a three-step practice script used
   only by tests (`tests/foundry/practice-script.js`, `coach.smoke.js`). See "What step 2 settled" below.
3. **Built 2026-12-25, not yet run in Foundry.** The signals: `module/rules/tutorial-signals.js` (pure) and
   `module/tutorial/watch.js` (the hooks), with a smoke test for each row of §4.3 (`tutorial-signals`).
4. **Built 2026-12-25, not yet run in Foundry.** The panel in the `layout`, `a11y` and `hints` batches. Still to do: the
   `text-centring` skill at 1.25× and 1.5×.

What step 2 settled, where it differs from §4 or adds to it:

- **Not an ApplicationV2.** The panel is a plain popover, so Escape, minimizing and raising windows never touch it. It
  still carries core's `application` class, for the themes.
- **It's told, and tells.** `signal()` takes what happened, `onProgress` hands back each new place to store, `holds`
  answers "is this already so?", and `windows` maps a script's short keys to `{ element, front, open }`. Step 3 supplies all
  of them from `actions/tutorial.js`.
- **Next or Skip, never both:** on a card with Next they'd do the same thing. Back isn't drawn where there's nowhere to go.
- **No ring over a window in front.** If another window covers the thing, the ring hides, and Show me raises the right one.
  Show me also opens a shut fold and scrolls within the window.
- **Where it stands** is kept in the client setting `coachPlace`. It moves the shortest way clear of the ring, and stays
  where it's dragged until the next card.
- **A moment may point** at something, as a step does.

**M214, solo**

Steps 5 to 8 were built on 2026-12-25 and unit-tested; nothing in them has been run in Foundry. See "What M214 settled".

5. §4.4's helper, with tests that `gcRuns` is unchanged for every other actor.
6. The floor plan, the actors, start and clear up. Check the fight against §3's table.
7. Chapters 1 to 5 and the moments. Read every cited page in `.extract/pages/` before writing its words, then `npm run
   overlap` on them.
8. Entry points, guide pages, a wiki shot, CHANGELOG and ROADMAP.
9. **Alex plays it.** Better still, someone who has never played. Fix what they stumble on before M215.

What M214 settled, where it differs from §4 and §5 or adds to it:

- **More signals:** `settled` (a card whose DC or observers are only known after the roll), `request` (a roll asked for)
  and `condition` (a status put on). The fight's start is read from `updateCombat`: `combatStart` fires only for whoever pressed the button.
- **More on a step:** `stage` puts the tokens where the step wants them, `offer` is something the coach can do for the
  reader (get back up, clear up), and `lists: "missed"` draws the moments that never came up. `point` may be a list, and the
  last one drawn is ringed, so a ring goes from a button to the dialog it opens.
- **What things are called:** `module/tutorial/windows.js` holds every window, card and token the script's short names stand
  for. `module/actions/tutorial.js` starts, resumes and clears a run; `module/rules/tutorial-run.js` holds its pure rules.
- **The scene is viewed, not activated,** so a table's players stay where they are.
- **The tokens are moved by the coach** between steps. The reader moves nothing until the fight.
- **The GC starts with 3 dice** (p399: one character, and 2 for Caliber 1), put back at the end.
- **No wrap-up card on clearing up,** and none of its End scene button on the tutorial's own fight.
- **What it does leave:** the fight moves the world clock on by its rounds. Turning the clock back would upset whatever
  watches it, so it stays, and the GC's guide says so.
- **The fight, simulated again** over 40,000 fights at each distance, with the guard's numbers in §3: attacking twice a turn
  the agent wins 99.9% from 30 ft. and 100% from 15 ft., in 2.7 and 2.3 rounds; attacking once, 98% in 4.1. The smoke test
  checks that the guard in Foundry has those numbers.
- **Core's own buttons** on the combat tracker (`rollNPC`, `startCombat`, `nextTurn`, `endCombat`) were written from memory.
  The `tutorial` batch presses each, so a wrong name fails there.

**M215, group**

10. **Built 2026-12-25.** `module/rules/tutorial-group.js` and its tests. See "What step 10 settled".
11. **Built 2026-12-25, not yet run in Foundry.** Setting up, the GC's track, the shared fight. See "What step 11 settled".
12. **Written 2026-12-25, not yet run.** The smoke test with a GC and a player (`tutorial-group`) (`tests/foundry/player.js` has the second client). Two players can only be
    checked by hand.

What step 10 settled, for step 11:

- **Someone else's result isn't guessed.** Alone, a reader does every step. In a group they pass over the other seat's, and
  the engine used to follow such a step's default way, so a player would read "He believes you" whatever the porter made of
  it. Now a passed step leads by its result once the GC's record has it, and until then to where its ways meet, past the
  cards that would tell. The GC says it aloud. Nobody waits for anything but a chapter's end.
- **The record never holds how a secret check went,** only that it was made: every player can read a world setting.
- **Stages need another rule in a group.** The cards that set the map after the climb (`over`, `short`) follow the climb, which
  is each player's own, so the GC's place passes them by. Step 11 sets the map from the chapter that opens.

What step 11 settled, where it differs from §6 or adds to it:

- **A script of its own,** `module/tutorial/night-desk-group.js`, made from the solo steps where they do for both. Words that
  differ are under `spycraft.tutorial.nightDesk.group`. The back hall is two chapters, so everyone's figure moves on together.
- **The GC's browser** makes the world, keeps the run's record and sets the map as each chapter opens (`scene.js`
  `groupPlaces`). It's the one that started the run, not the active GC's: another GC can take it on once that one has left.
- **`settled` holds a result as well,** for the check to hide: it rests on the guard's roll, which a player's browser may not
  see. For a secret roll it still says only that it was made. A player's browser drops everything about how one went.
- **The guards are tokens of one character,** unlinked, so each has his own health and they roll Initiative together.
  "The guard is down" is said once, when the last is.
- **A fallen agent is a moment, not a step,** since it can happen at any point and more than once: moments may now have an
  `offer`, and `again`.
- **The scene is activated,** and the one that was active is activated again at the end. Players get their own characters
  back, and the briefing comes off the Intel Phase's board.
- **Closing a coach only puts it away.** It goes on hearing, and comes back with the next chapter or at the GC's Help. The
  GC's comes back from Game Control's Resume.
- **A player with no answer after 2 minutes** is given the first agent on their list. A late arrival is brought in with Add.
- **With every player gone at once,** a chapter stays shut until someone's back or the GC moves on.
- **A copy of a player's own agent** starts unhurt with a session's dice. The guards are built at the agents' average level.
  Only the first level's fight was weighed (§3), so a high-level group's may be lopsided.

A cloud session can do 1, 5, 7 and 10, and the code for the rest, with `npm test` and lint. Everything on screen waits
for the Foundry machine.

**Verification**

```sh
npm test
npm run lint
npm run smoke -- --batch tutorial,tutorial-group
npm run smoke -- --batch layout,a11y,hints
npm run smoke -- --batch combat,rolls,players,queries
npm run smoke:all
```

Run the tutorial batch on Foundry 13 too (`FOUNDRY_APP`, see `docs/testing.md`).

**Accepted when**

1. The smoke test plays all five chapters twice by clicking what the ring points at, once with every check passed and
   once with every check failed. (The test may stub dice. The tutorial may not.)
2. After Clear up, the world's documents, settings and world store match what they were before the run.
3. A reload in each chapter resumes at the same step.
4. Every step's `point` finds an element on both cores, so a moved button fails the suite, not a new player.
5. No step has more than 60 words, and every rules step cites a page.
6. In a group: a player's blind roll ends their step, a player who leaves doesn't hold the table up, and the GC can always
   move on.

## 8. Risks

- **Upkeep.** Any change to a sheet may move what a step points at. Acceptance 4 is the guard; keep `point` selectors on
  `data-action` names, not CSS classes.
- **Too many words.** The likeliest way for this to fail. Step 9 is there to find out.
- **Modules** that replace the combat tracker or the chat log may hide what's pointed at. Show me says so in words when it
  finds nothing, and Skip always works.

## 9. Choices made, for Alex to overrule

1. **Noor is the solo agent, with no choice.** The steps can then be written round what she's good at.
2. **One guard per agent,** for the reasons in §3.
3. **No sound or voice.**
4. **The solo reader takes the GC's seat now and then,** since they're at the GC's browser and probably about to run a game.
5. **Clear up is offered at the end,** not done unasked, so a GC may keep the map to play with.
