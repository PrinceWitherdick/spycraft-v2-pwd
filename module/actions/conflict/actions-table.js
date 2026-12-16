import { postNote } from "../../chat/cards.js";
import { t } from "../../i18n.js";
import { AUTO_COUNT, autoStep, groupAutoStep, heldStep } from "../../rules/conflict-table.js";
import { stageOf } from "../../rules/conflict-view.js";
import { SIDES } from "../../rules/conflicts.js";
import { CONFLICT_HOOK, SETTINGS, getSetting } from "../../settings.js";
import { SYSTEM_ID } from "../../system-id.js";
import { endingMoves } from "./actions-closing.js";
import { activeConflicts, activePairs, controlsSide, getConflict, groupPairs, sideHelpers, sidesToCall } from "./reading.js";
import { helperRolls, readRoll } from "./rolls.js";
import { conflictAction, save, sideName } from "./run.js";
import { HANDLERS } from "./handlers.js";

// ---------- The round at the table (M160) ----------

/** Fired on this client as a count to reveal or resolve starts, stops or ticks (`{tick: true}`), so the window shows it. */
export const AUTO_HOOK = `${SYSTEM_ID}.conflictAuto`;

/**
 * The helpers of a side still to roll this round, not sitting it out.
 * @param {object} conflict
 * @param {string} side
 * @returns {string[]} UUIDs.
 */
export const missingHelpers = (conflict, side) => [...helperRolls(conflict, side).entries()].filter(([, roll]) => !roll).map(([uuid]) => uuid);

/**
 * Whether the two rolls are level on result and bonus with no roll-off to settle it (p93).
 * @param {object} conflict
 * @returns {boolean}
 */
export function rollsTied(conflict) {
	const [a, b] = SIDES.map((side) => readRoll(conflict, side));
	return Boolean(a && b && a.result === b.result && a.bonus === b.bonus && conflict.rollOff?.a === conflict.rollOff?.b);
}

/**
 * A pair's facts for autoStep.
 * @param {object} conflict
 * @param {boolean} [held=true] Whether a step held for its button counts (heldStep).
 * @returns {object}
 */
const autoFacts = (conflict, held = true) => ({
	combat: Boolean(conflict.combat),
	stage: stageOf(conflict),
	rolled: SIDES.every((side) => readRoll(conflict, side)),
	helpersMissing: SIDES.reduce((sum, side) => sum + missingHelpers(conflict, side).length, 0),
	tied: rollsTied(conflict),
	held: held ? heldStep(conflict) : "",
	// A side holding Driving Instincts' call keeps the reveal for the GC's button until it's made (F-085).
	calling: sidesToCall(conflict).length > 0
});

/** The counts running on the active GM's client, by conflict or group id: `{key, step, at, timer, id}`. */
const counts = new Map();

/** The counts the GC stopped or that already ran, by `key`, so they don't start again. */
const spent = new Set();

/** The tick that redraws the counts in the window. */
let ticker = null;

/**
 * The step a conflict, or its group, takes by itself now.
 * @param {object} conflict
 * @param {object[]} pairs Its group's active pairs; none for a conflict alone.
 * @param {boolean} held Whether a step held for its button counts.
 * @returns {"reveal"|"resolve"|null}
 */
function stepDue(conflict, pairs, held) {
	const auto = getSetting(SETTINGS.conflictAutoAdvance) !== false;
	return conflict.group
		? groupAutoStep(auto, pairs.map((pair) => autoFacts(pair, held)))
		: autoStep({ auto, ...autoFacts(conflict, held) });
}

/**
 * The step a conflict, or its group, takes by itself now, and the key of that count.
 * @param {object} conflict
 * @returns {{step: string, key: string, unit: string}|null}
 */
function dueStep(conflict) {
	const unit = conflict.group?.id ?? conflict.id;
	const step = stepDue(conflict, conflict.group ? activePairs(conflict) : [], true);
	return step ? { step, unit, key: `${unit}|${conflict.round}|${step}` } : null;
}

/**
 * Keep the tick going while a count runs.
 * @param {boolean} [changed=true] Whether a count started or stopped, which redraws the window's board.
 */
function tick(changed = true) {
	// The second's tick only counts down; a count starting, stopping or running out redraws the window's board.
	if (counts.size && !ticker) ticker = setInterval(() => Hooks.callAll(AUTO_HOOK, { tick: true }), 1000);
	if (!counts.size && ticker) {
		clearInterval(ticker);
		ticker = null;
	}
	if (changed) Hooks.callAll(AUTO_HOOK);
}

/**
 * Start, keep or drop the counts, from the conflicts as they are now. Runs on the active GM's client, as conflicts
 * and their linked cards change.
 */
function watchAuto() {
	if (game.users.activeGM !== game.user) return;
	const due = new Map();
	let changed = false;
	for (const conflict of activeConflicts()) {
		const next = dueStep(conflict);
		if (next && !due.has(next.unit)) due.set(next.unit, { ...next, id: conflict.id });
	}
	// A count whose step no longer waits (taken by hand, or a pick changed) stops.
	for (const [unit, entry] of counts) {
		if (due.get(unit)?.key === entry.key) continue;
		clearTimeout(entry.timer);
		counts.delete(unit);
		changed = true;
	}
	for (const [unit, next] of due) {
		if (counts.has(unit) || spent.has(next.key)) continue;
		const seconds = AUTO_COUNT[next.step];
		const timer = setTimeout(() => fire(unit, next.key), seconds * 1000);
		counts.set(unit, { ...next, at: Date.now() + seconds * 1000, timer });
		changed = true;
	}
	// The conflict's own change has redrawn the window already (ConflictTracker.refresh); only a count's start or stop
	// redraws it again.
	tick(changed);
}

/**
 * Take the step a count waited for, if it still waits.
 * @param {string} unit
 * @param {string} key
 */
async function fire(unit, key) {
	const entry = counts.get(unit);
	if (entry?.key !== key) return;
	counts.delete(unit);
	spent.add(key);
	tick();
	const conflict = getConflict(entry.id);
	if (!conflict || dueStep(conflict)?.key !== key) return;
	const action = conflict.group ? `group${entry.step[0].toUpperCase()}${entry.step.slice(1)}` : entry.step;
	await conflictAction(action, { id: conflict.id });
}

/**
 * The count running for a conflict, for the GC's window.
 * @param {object} conflict
 * @returns {{step: string, left: number}|null}
 */
export function autoCountdown(conflict) {
	const entry = counts.get(conflict?.group?.id ?? conflict?.id);
	return entry ? { step: entry.step, left: Math.max(0, Math.ceil((entry.at - Date.now()) / 1000)) } : null;
}

/**
 * The GC stops a count: the step waits for its button, this round.
 * @param {object} conflict
 */
export function stopAuto(conflict) {
	const unit = conflict?.group?.id ?? conflict?.id;
	const entry = counts.get(unit);
	if (!entry) return;
	clearTimeout(entry.timer);
	counts.delete(unit);
	spent.add(entry.key);
	tick();
}

/**
 * Hold the step each conflict would take by itself for its button, this round: an undone step doesn't run again by
 * itself (M162 item 2). Marks them in place (`autoHeld`, read by heldStep), so the one save that restores them holds it
 * too, and stops any count running for them now, so none fires while that save is under way.
 * @param {object[]} restored The conflicts about to be saved: one, or a group's pairs.
 */
export function holdAuto(restored) {
	for (const conflict of restored) {
		stopAuto(conflict);
		if (conflict.status !== "active") continue;
		// A group's step reads every active pair, as each will stand once saved.
		const pairs = conflict.group
			? groupPairs(conflict).map((pair) => restored.find((each) => each.id === pair.id) ?? pair).filter((pair) => pair.status === "active")
			: [];
		const step = stepDue(conflict, pairs, false);
		if (step) conflict.autoHeld = { round: conflict.round, step };
	}
}

/** Called during init: watch the conflicts on the active GM's client. */
export function registerAuto() {
	Hooks.on(CONFLICT_HOOK, () => {
		try {
			watchAuto();
		} catch (error) {
			console.error(error);
		}
	});
}

Object.assign(HANDLERS, {
	/** A helper sits this round out, or comes back to it, before rolling (M160 item 4). */
	sitOut: {
		async run(conflict, { side, helper, out = true }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active" || !["choose", "roll"].includes(conflict.step)) return { warning: "spycraft.conflict.notNow" };
			if (!sideHelpers(conflict, side).some((actor) => actor.uuid === helper)) return null;
			// One who has rolled has helped.
			if (out && helperRolls(conflict, side).get(helper)) return { warning: "spycraft.conflict.table.helpedAlready" };
			const list = (conflict.sitOut?.[side] ?? []).filter((uuid) => uuid !== helper);
			conflict.sitOut = { a: [], b: [], ...(conflict.sitOut ?? {}), [side]: out ? [...list, helper] : list };
			await save(conflict);
			return null;
		}
	},

	/** Resolve goes on without the helpers still to roll: they sit the round out (M160 item 4). */
	sitOutMissing: {
		gm: true,
		async run(conflict) {
			const pairs = groupPairs(conflict).filter((pair) => pair.status === "active" && pair.step === "roll");
			const changed = pairs.filter((pair) => SIDES.some((side) => missingHelpers(pair, side).length));
			for (const pair of changed) {
				pair.sitOut = Object.fromEntries(SIDES.map((side) => [side, [...(pair.sitOut?.[side] ?? []), ...missingHelpers(pair, side)]]));
			}
			if (changed.length) await save(...changed);
			return null;
		}
	},

	/** The winner's player asks for one of the ending's moves, which the GC confirms (M160 item 8). */
	askEnding: {
		async run(conflict, { move }, user) {
			if (!SIDES.includes(conflict.winner) || !controlsSide(conflict, conflict.winner, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (!endingMoves(conflict).includes(move)) return { warning: "spycraft.conflict.notNow" };
			conflict.endingAsk = { move, user: user.id };
			await save(conflict);
			await postNote(null, t("spycraft.conflict.table.endingAsked", {
				user: user.name, name: sideName(conflict, conflict.winner), move: t(`spycraft.conflict.endingMoves.${move}`)
			}), { mode: "gm" });
			return null;
		}
	},

	/** The GC turns the winner's ask down; they may ask again (M160 item 8). */
	declineEnding: {
		gm: true,
		async run(conflict) {
			if (!conflict.endingAsk) return null;
			delete conflict.endingAsk;
			await save(conflict);
			return null;
		}
	},

	/** The winner, or the GC, passes on the ending's moves: the conflict is settled (M160 item 8). */
	passEnding: {
		async run(conflict, _data, user) {
			if (!user.isGM && !(SIDES.includes(conflict.winner) && controlsSide(conflict, conflict.winner, user))) return { warning: "spycraft.conflict.notYourSide" };
			if (!endingMoves(conflict).length) return null;
			conflict.ending = { ...(conflict.ending ?? {}), passed: true };
			delete conflict.endingAsk;
			await save(conflict);
			return null;
		}
	}
});
