import { postNote } from "../../chat/cards.js";
import { t } from "../../i18n.js";
import { combatCue } from "../../rules/conflict-play.js";
import { SIDES, sideOf } from "../../rules/conflicts.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { getConflict, groupPairs } from "./reading.js";
import { queued } from "./run.js";
import { HANDLERS } from "./handlers.js";

// ---------- Alongside combat ----------

/**
 * Keep a chase run alongside combat in step with it (p367): a new combat
 * round starts the next Conflict round, and the (first) Predator's
 * Initiative Count reveals the Strategies for the opposed check. Runs on the
 * active GM's client.
 * @param {Combat} combat
 * @param {object} changed
 */
export async function onCombatUpdate(combat, changed) {
	if (game.users.activeGM !== game.user || !combat.started) return;
	const newRound = Object.hasOwn(changed, "round");
	if (!newRound && !Object.hasOwn(changed, "turn")) return;
	const seen = new Set();
	// Read-only here: combatStep takes its own copies.
	const running = Object.values(getSetting(SETTINGS.conflicts) ?? {})
		.filter((conflict) => conflict.status === "active" && conflict.combat === combat.id)
		.sort((a, b) => a.created - b.created);
	for (const conflict of running) {
		const key = conflict.group?.id ?? conflict.id;
		if (seen.has(key)) continue;
		seen.add(key);
		await queued(() => combatStep(combat, conflict, newRound));
	}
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
	const run = (action) => (conflict.group ? HANDLERS[`group${action[0].toUpperCase()}${action.slice(1)}`] : HANDLERS[action]).run(getConflict(conflict.id), { internal: true }, game.user);
	if (combatCue({ step: current.step, newRound, predatorTurn: false, picked: current.picked }) === "nextRound") {
		await run(conflict.group ? "next" : "nextRound");
		current = state();
		await postNote(null, t("spycraft.conflict.combatChoose", { name: conflict.group?.name ?? conflict.name, round: combat.round }), { mode: "public" });
	}
	const predatorTurn = current.predators.has(combat.combatant?.actor?.uuid);
	const cue = combatCue({ step: current.step, newRound: false, predatorTurn, picked: current.picked });
	if (cue === "reveal") await run("reveal");
	else if (cue === "remindPicks") await postNote(null, t("spycraft.conflict.combatPicksMissing", { name: conflict.group?.name ?? conflict.name }), { mode: "gm" });
}
