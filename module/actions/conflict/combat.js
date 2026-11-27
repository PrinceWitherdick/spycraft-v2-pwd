import { postNote } from "../../chat/cards.js";
import { t } from "../../i18n.js";
import { combatCue } from "../../rules/conflict-play.js";
import { SIDES, combatRoundsFor, sideOf } from "../../rules/conflicts.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { getConflict, groupPairs } from "./reading.js";
import { queued, save } from "./run.js";
import { HANDLERS } from "./handlers.js";

// ---------- Alongside combat ----------

/**
 * Keep a chase or hack run alongside combat in step with it (p367, p373): a
 * new combat round starts the next Conflict round (a hack's after as many
 * combat rounds as its round lasts), and the (first) Predator's Initiative
 * Count reveals the Strategies for the opposed check. Runs on the active GM's
 * client.
 * @param {Combat} combat
 * @param {object} changed
 */
export async function onCombatUpdate(combat, changed) {
	if (game.users.activeGM !== game.user || !combat.started) return;
	if (!Object.hasOwn(changed, "round") && !Object.hasOwn(changed, "turn")) return;
	const seen = new Set();
	// Read-only here: combatStep takes its own copies.
	const running = Object.values(getSetting(SETTINGS.conflicts) ?? {})
		.filter((conflict) => conflict.status === "active" && conflict.combat === combat.id)
		.sort((a, b) => a.created - b.created);
	for (const conflict of running) {
		const key = conflict.group?.id ?? conflict.id;
		if (seen.has(key)) continue;
		seen.add(key);
		// Only a round later than the last acted on starts the next Conflict round: stepping the combat back doesn't (M157).
		const newRound = Object.hasOwn(changed, "round") && combat.round > (conflict.combatRound ?? 0);
		await queued(() => combatStep(combat, conflict, newRound));
	}
}

/**
 * A combat deleted under a chase or hack: the conflict goes on by itself, its own rounds keeping time, fuel and Smash
 * Defense again (M157). Runs on the active GM's client.
 * @param {Combat} combat
 */
export async function onCombatDelete(combat) {
	if (game.users.activeGM !== game.user) return;
	await queued(async () => {
		const running = Object.values(getSetting(SETTINGS.conflicts) ?? {}).filter((conflict) => conflict.combat === combat.id);
		if (!running.length) return;
		const copies = running.map((conflict) => ({ ...foundry.utils.deepClone(conflict), combat: "", combatRound: 0, combatRounds: 0 }));
		await save(...copies);
		const names = copies.filter((conflict) => conflict.status === "active").map((conflict) => conflict.group?.name ?? conflict.name);
		if (names.length) await postNote(null, t("spycraft.conflict.combatGone", { names: [...new Set(names)].join(", ") }), { mode: "gm" });
	});
}

/**
 * One cue from the combat for a conflict and its group.
 * @param {Combat} combat
 * @param {object} conflict
 * @param {boolean} newRound
 */
async function combatStep(combat, conflict, newRound) {
	const state = () => {
		const pairs = groupPairs(getConflict(conflict.id) ?? conflict).filter((pair) => pair.status === "active");
		const step = pairs.every((pair) => ["outside", "paused"].includes(pair.step)) ? "outside" : pairs.every((pair) => pair.step === "choose") ? "choose" : "mixed";
		const predators = new Set(pairs.flatMap((pair) => pair.sides[sideOf(pair, "predator")].actors));
		return { pairs, step, picked: pairs.every((pair) => SIDES.every((side) => pair.picked[side])), predators };
	};
	let current = state();
	if (!current.pairs.length) return;
	// The combat round now acted on, for every pair (M157).
	if (newRound) {
		const pairs = groupPairs(getConflict(conflict.id) ?? conflict).map((pair) => ({ ...pair, combatRound: combat.round }));
		await save(...pairs);
	}
	// A hack's round spans as many combat rounds as its length in 6-second rounds (p373, Table 6.6; M124): only the
	// last of them starts the next hack round.
	if (newRound && conflict.type === "hacking") {
		const fresh = getConflict(conflict.id);
		const spent = (fresh.combatRounds ?? 0) + 1;
		const due = spent >= combatRoundsFor(fresh.duration) && ["outside", "paused"].includes(fresh.step);
		fresh.combatRounds = due ? 0 : spent;
		await save(fresh);
		if (!due) newRound = false;
	}
	const run = (action) => (conflict.group ? HANDLERS[`group${action[0].toUpperCase()}${action.slice(1)}`] : HANDLERS[action]).run(getConflict(conflict.id), { internal: true }, game.user);
	if (combatCue({ step: current.step, newRound, predatorTurn: false, picked: current.picked }) === "nextRound") {
		await run(conflict.group ? "next" : "nextRound");
		current = state();
		await postNote(null, t("spycraft.conflict.combatChoose", { name: conflict.group?.name ?? conflict.name, round: combat.round }), { mode: "public" });
	}
	const predatorTurn = current.predators.has(combat.combatant?.actor?.uuid);
	const cue = combatCue({ step: current.step, newRound: false, predatorTurn, picked: current.picked });
	// A pick this client never saw is passed on to the GC, not dropped (M157).
	if (cue === "reveal") {
		const answer = await run("reveal");
		if (answer?.warning) await postNote(null, t(answer.warning), { mode: "gm" });
	}
	else if (cue === "remindPicks") await postNote(null, t("spycraft.conflict.combatPicksMissing", { name: conflict.group?.name ?? conflict.name }), { mode: "gm" });
}
