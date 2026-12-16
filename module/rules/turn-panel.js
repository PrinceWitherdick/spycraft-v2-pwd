/**
 * The turn panel (M153): what a combatant's turn shows before they act. How far the round's movement has gone and
 * what's left of each movement action (p327–328, p361), the band a move would land in for the drag ruler, what each
 * held condition bars (p342–344), the reminders a turn carries, whether a Press or Delay may still be taken back
 * (p358, p360), and whether an attacked character is asked about a stand off (p361). Pure functions; page numbers are
 * PDF pages (printed page + 2).
 */
import { STAND_UP_STATUSES } from "./close-combat.js";
import { movementAction } from "./movement.js";

/**
 * The feet each movement action reaches in a round (p327–328, p361): the bonus step, a Standard Move, two of them
 * (or a Withdraw), and a Run.
 * @param {object} input As movementAction's, without `feet`.
 * @param {number} input.speed
 * @param {number} [input.step=5]
 * @param {boolean} [input.fullArmor=false]
 * @param {number} [input.runScale=1]
 * @param {number} [input.standardReach=1]
 * @returns {{step: number, standard: number, second: number, run: number}}
 */
export function moveBands({ speed, step = 5, fullArmor = false, runScale = 1, standardReach = 1 }) {
	const pace = Math.max(0, Number(speed) || 0);
	const { max } = movementAction({ feet: 0, speed: pace, step, fullArmor, runScale });
	const standard = pace * Math.max(1, Number(standardReach) || 1);
	return { step, standard, second: Math.max(standard, 2 * pace), run: Math.max(max, 2 * pace) };
}

/** Which band each of movementAction's actions falls in, for the drag ruler's colours. */
const BANDS = Object.freeze({
	none: "step", step: "step", standardMove: "standard", twoMoves: "second", withdraw: "second", run: "run", over: "over"
});

/** The bands in the order a move reaches them. */
export const MOVE_BANDS = Object.freeze(["step", "standard", "second", "run", "over"]);

/**
 * The band a round's movement lands in: the bonus step, a Standard Move, the second, a Run, or too far (p327–328,
 * p361). A Withdraw counts as the second move's band, its full action.
 * @param {number} feet The round's movement in all, this move included.
 * @param {object} pace As movementAction's input, without `feet`.
 * @returns {"step"|"standard"|"second"|"run"|"over"}
 */
export function moveBand(feet, pace) {
	return BANDS[movementAction({ ...pace, feet }).action];
}

/**
 * What the round's movement has used, and the feet left before the next band (p327–328, p361).
 * @param {number} travelled Feet moved this round.
 * @param {object} pace As movementAction's input, without `feet`.
 * @returns {{moved: number, band: string, standardLeft: number, runLeft: number, halves: number}}
 *   `standardLeft` is what's left of the Standard Move the round is in (0 once past two), `runLeft` what's left of a Run.
 */
export function movementLeft(travelled, pace) {
	const moved = Math.max(0, Number(travelled) || 0);
	const bands = moveBands(pace);
	const { halves, action } = movementAction({ ...pace, feet: moved });
	const band = BANDS[action];
	const standardLeft = moved <= bands.standard ? bands.standard - moved : moved <= bands.second ? bands.second - moved : 0;
	return { moved, band, standardLeft, runLeft: Math.max(0, bands.run - moved), halves };
}

/**
 * What a condition's effects bar, as keys under spycraft.turnPanel.bars (p342–344): every action, movement, a Run,
 * attacks or all but some, and the combat actions ruled out by name.
 * @param {object|undefined} effects A CONDITIONS entry's `effects`.
 * @returns {{key: string, actions?: string[]}[]}
 */
export function conditionBars(effects) {
	if (!effects) return [];
	if (effects.noActions) return [{ key: "noActions" }];
	const bars = [];
	if (effects.immobile) bars.push({ key: "immobile" });
	else if (effects.crawl) bars.push({ key: "crawl" });
	else if (effects.noRun) bars.push({ key: "noRun" });
	for (const limit of effects.attackLimits ?? []) {
		bars.push(limit.only.length ? { key: "attacksOnly", actions: [...limit.only] } : { key: limit.trapped ? "attacksTrapped" : "noAttacks" });
	}
	if (effects.barredActions?.length) bars.push({ key: "barredActions", actions: [...effects.barredActions] });
	return bars;
}

/**
 * The reminders a turn carries, in the order the panel lists them (p326, p342, p356, p358–363): each a key under
 * spycraft.turnPanel.reminders and its data.
 * @param {object} state
 * @param {boolean} [state.mustPress]  A count of 50 or more makes Press the first action (p326, p360).
 * @param {boolean} [state.readied]    A Ready action waits for its trigger (p361).
 * @param {string} [state.aimTarget]   The name Aim is trained on (p356).
 * @param {boolean} [state.aimLost]    The target has moved more than 5 ft. since.
 * @param {boolean} [state.refreshing] A Refresh waits to be taken (p361).
 * @param {boolean} [state.bleeding]   Bleeding: attacking or moving makes it worse (p342).
 * @param {boolean} [state.burning]    On fire (p339).
 * @param {boolean} [state.holdingBreath] Holding breath (p339).
 * @param {string} [state.taunted]     The taunter this character must attack (p363).
 * @param {boolean} [state.splitCheck] A full-action check split across the round's end, to finish (p325–326).
 * @returns {{key: string, data?: object, bad?: boolean}[]}
 */
export function turnReminders(state = {}) {
	const list = [];
	if (state.mustPress) list.push({ key: "mustPress", bad: true });
	if (state.splitCheck) list.push({ key: "splitCheck" });
	if (state.taunted) list.push({ key: "taunted", data: { name: state.taunted }, bad: true });
	if (state.readied) list.push({ key: "readied" });
	if (state.aimTarget) list.push(state.aimLost ? { key: "aimLost", data: { name: state.aimTarget }, bad: true } : { key: "aiming", data: { name: state.aimTarget } });
	if (state.refreshing) list.push({ key: "refreshing" });
	if (state.bleeding) list.push({ key: "bleeding", bad: true });
	if (state.burning) list.push({ key: "burning", bad: true });
	if (state.holdingBreath) list.push({ key: "holdingBreath" });
	return list;
}

/** How far Aim's target may move before the Aim is lost (p356). */
const AIM_DRIFT = 5;

/**
 * Whether an Aim's target has moved too far for it (p356): more than 5 ft. since the Aim.
 * @param {number} moved Feet the target has moved since.
 * @returns {boolean}
 */
export const aimLost = (moved) => Number(moved) > AIM_DRIFT;

/**
 * What a Press or Delay changed, kept so it can be taken back until the character acts again (M153).
 * @param {"press"|"delay"} kind
 * @param {object} before
 * @param {number} before.round The combat's round.
 * @param {number} before.turn The combat's turn index, which stays where it was as the count moves (keepTurn).
 * @param {number} before.initiative
 * @param {object} before.system The combatant's `pressed`, `mustPress`, `delayed`, `spent` and `actions`.
 * @returns {object}
 */
export function turnUndoRecord(kind, { round, turn, initiative, system }) {
	return {
		kind, round, turn, initiative,
		pressed: Boolean(system.pressed), mustPress: Boolean(system.mustPress), delayed: system.delayed ?? 0,
		spent: system.spent ?? 0, actions: system.actions ?? 0
	};
}

/**
 * Why a Press or Delay can no longer be taken back, or null if it can: it's gone once the round or turn has moved on,
 * or the character has taken an action or spent a half action since (M153).
 * @param {object|null} record turnUndoRecord().
 * @param {{round: number, turn: number, spent: number, actions: number}} now
 * @returns {"none"|"moved"|"acted"|null}
 */
export function turnUndoRefusal(record, { round, turn, spent, actions }) {
	if (!record) return "none";
	if (record.round !== round || record.turn !== turn) return "moved";
	// A Press gives a half action at once (p360); spending it, or any other, is acting.
	if ((actions ?? 0) !== record.actions || (spent ?? 0) !== record.spent) return "acted";
	return null;
}

/**
 * The combatant's update that takes a Press or Delay back, and the turn index to keep (M153).
 * @param {object} record turnUndoRecord().
 * @returns {{update: object, turn: number}}
 */
export function turnUndoUpdate(record) {
	return {
		update: {
			initiative: record.initiative,
			"system.pressed": record.pressed,
			"system.mustPress": record.mustPress,
			"system.delayed": record.delayed,
			"system.turnUndo": null
		},
		turn: record.turn
	};
}

/** The prefix of a modifier's source that its owner typed in by hand, which they may remove themselves (M153). */
export const HAND_SOURCE = "hand-";

/**
 * Whether a pending modifier was typed in by hand from the panel, so its owner may remove it (M153); the GC may remove any.
 * @param {string} source
 * @returns {boolean}
 */
export const handEntered = (source) => String(source ?? "").startsWith(HAND_SOURCE);

/**
 * Whether a character attacked from CQB Range is asked about a stand off (p361; M153): as their combatant's tick says,
 * or by default a player's character and not the GC's NPCs.
 * @param {boolean|null|undefined} ask The combatant's `standOffAsk`.
 * @param {boolean} playerOwned A player owns the character.
 * @returns {boolean}
 */
export const standOffAsked = (ask, playerOwned) => (typeof ask === "boolean" ? ask : Boolean(playerOwned));

/** The stance changes the panel offers, and the status each gains or loses (p355, p358, p362). */
export const PANEL_STANCES = Object.freeze({
	crouch: { gain: "crouched" },
	dropProne: { gain: "prone" },
	standUp: { lose: STAND_UP_STATUSES }
});

/**
 * Which stance changes make sense from the statuses held: Crouch when not crouched or down, Drop Prone when not prone,
 * Stand Up when crouched, prone or sprawled.
 * @param {Iterable<string>} statuses
 * @returns {string[]} Keys of PANEL_STANCES.
 */
export function stanceChoices(statuses) {
	const held = new Set(statuses ?? []);
	const down = held.has("prone") || held.has("sprawled");
	return [
		...(!held.has("crouched") && !down ? ["crouch"] : []),
		...(!held.has("prone") ? ["dropProne"] : []),
		...(held.has("crouched") || down ? ["standUp"] : [])
	];
}

/**
 * What the turn panel does by itself as a turn starts (M186): it opens once in a fight, on the first turn that's the
 * user's, and after that only keeps up while it's open. Each fight under way is counted on its own, so turns that
 * alternate between two don't open it again.
 * @param {{opened: string[]}} state The fights (combat ids) in which this client's panel has opened itself.
 * @param {object} turn
 * @param {string} turn.combatId
 * @param {boolean} turn.mine The turn is this user's to take.
 * @param {boolean} turn.enabled The client setting turnPanelOpens.
 * @param {boolean} turn.panelOpen A panel that would show this turn is on screen (minimized counts).
 * @returns {{state: {opened: string[]}, action: "open"|"follow"|"none", cue: boolean}}
 */
export function turnPanelStep(state, turn) {
	const before = Array.isArray(state?.opened) ? state.opened : [];
	const opened = before.includes(turn.combatId);
	const mine = Boolean(turn.mine);
	let action = "none";
	if (mine && turn.panelOpen) action = "follow";
	else if (mine && turn.enabled && !opened) action = "open";
	return { state: { opened: opened || action === "none" ? before : [...before, turn.combatId] }, action, cue: mine };
}

/** The turn panel's folds, in the order it draws them (M186). */
export const TURN_FOLDS = Object.freeze(["move", "prepare", "abilities", "initiative"]);

/**
 * Each of the turn panel's folds' one-line state, and whether the turn needs it open (M186): a Ready waits on Trigger
 * or Cancel inside Prepare, and a Press owed (p326, p360) on Press inside Initiative.
 * @param {object} facts
 * @param {"prone"|"crouched"|null} [facts.stance]
 * @param {boolean} [facts.readied]
 * @param {string} [facts.aimTarget] The aimed-at target's name, or "".
 * @param {boolean} [facts.refreshing]
 * @param {boolean} [facts.mustPress]
 * @param {number} [facts.pendingTotal] The round's modifiers, within ±10.
 * @param {string} [facts.featStance] The name of the feat's or ability's stance held (F-104), or "".
 * @returns {Record<"move"|"prepare"|"abilities"|"initiative", {state: {key: string, data?: object}|null, needed: boolean}>}
 *   Keys under spycraft.turnPanel.
 */
export function foldStates(facts = {}) {
	const prepare = facts.readied ? { key: "foldState.readied" }
		: facts.aimTarget ? { key: "foldState.aiming", data: { name: facts.aimTarget } }
			: facts.refreshing ? { key: "foldState.refreshing" } : null;
	const total = Number(facts.pendingTotal) || 0;
	const initiative = facts.mustPress ? { key: "foldState.mustPress" } : total !== 0 ? { key: "foldState.pending", data: { total } } : null;
	return {
		move: { state: facts.stance === "prone" || facts.stance === "crouched" ? { key: `foldState.${facts.stance}` } : null, needed: false },
		prepare: { state: prepare, needed: Boolean(facts.readied) },
		// The feats' and class abilities' stances and actions (F-104): the stance a feat holds the character in.
		abilities: { state: facts.featStance ? { key: "foldState.featStance", data: { name: facts.featStance } } : null, needed: false },
		initiative: { state: initiative, needed: Boolean(facts.mustPress) }
	};
}
