import { postNote } from "../chat/cards.js";
import { postTaskCard, registerTaskKind } from "../chat/task-card.js";
import { t, warn } from "../i18n.js";
import { MEMORY_TASK, mayRestoreMemories } from "../rules/conflict-endings.js";
import { activeAgents } from "./action-dice.js";
import { chooseOption } from "./check.js";
import { missionEpoch } from "./check-results.js";
import { registerChaseChecks } from "./chase-checks.js";
import { registerContestKind } from "./contest.js";
import { removeIntel, settleEffects } from "./intel.js";
import { getConflict } from "./conflict/reading.js";
import { conflictAction } from "./conflict/run.js";

/**
 * Conflict endings and quick versions (M60, module/rules/conflict-endings.js): what settles a conflict outside its
 * rounds. The tracker's actions are in module/actions/conflict/actions-closing.js; this module registers what they
 * post: a quick version's Complex Task, a mismatched chase's opposed check, the chase checks card, and the Medicine/
 * Therapy task that brings back altered memories.
 */

/**
 * A quick version's Complex Task (p373, p384): the hacker's Computers checks or the hunter's Investigation checks,
 * whose success or failure decides the conflict.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const QUICK_TASK = {
	lines: (state) => {
		const data = state.quickConflict;
		const conflict = data ? getConflict(data.conflict) : null;
		return conflict ? [{ text: t("spycraft.conflictEndings.quickTask.line", { name: conflict.name }) }] : [];
	},
	// A streamlined manhunt's Investigation checks carry the Bribe and Language tags (p384).
	tags: (state) => state.quickConflict?.tags ?? [],
	async onComplete(state) {
		const data = state.quickConflict;
		if (!data || data.done) return null;
		await conflictAction("quickSettle", { id: data.conflict, success: true });
		return { quickConflict: { ...data, done: true } };
	},
	async onFailed(state) {
		const data = state.quickConflict;
		if (data) await conflictAction("quickSettle", { id: data.conflict, success: false });
	}
};

/**
 * Bringing back altered memories (p370): 5 Medicine/Therapy Challenges of 1 hour each. Success restores them and ends
 * the record; failure means no more such tasks for them this mission.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const MEMORY_TASK_KIND = {
	lines: (state) => {
		const data = state.restoreMemories;
		if (!data) return [];
		const lines = [{ text: t("spycraft.conflictEndings.memoryLine", { name: data.name, hours: MEMORY_TASK.hours }) }];
		if (data.done) lines.push({ text: t("spycraft.conflictEndings.memoryRestored", { name: data.name }), tone: "good" });
		return lines;
	},
	async onComplete(state) {
		const data = state.restoreMemories;
		if (!data || data.done) return null;
		await removeIntel("effects", data.effect);
		await postNote(null, t("spycraft.conflictEndings.memoryRestored", { name: data.name }));
		return { restoreMemories: { ...data, done: true } };
	},
	async onFailed(state) {
		const data = state.restoreMemories;
		if (!data) return;
		const mission = missionEpoch();
		await settleEffects((effects) => effects.map((effect) => (effect.id === data.effect ? { ...effect, failedMission: mission } : effect)));
		await postNote(null, t("spycraft.conflictEndings.memoryElude", { name: data.name }));
	}
};

/**
 * The GC starts the Medicine/Therapy Complex Task for a brainwashed character's altered memories (p370), picking who
 * makes it: the character or a teammate.
 * @param {object} effect The "altered" intel effect.
 * @returns {Promise<ChatMessage|null>}
 */
export async function restoreMemories(effect) {
	if (!game.user.isGM || effect?.kind !== "altered") return null;
	// A failed task bars another try this mission (p370).
	if (!mayRestoreMemories(effect, missionEpoch())) return warn("spycraft.conflictEndings.restoreBarred");
	const patients = (effect.against ?? []).map((uuid) => fromUuidSync(uuid)).filter(Boolean);
	const name = patients.map((actor) => actor.name).join(", ") || effect.labels?.against || "";
	const candidates = [...new Set([...patients.filter((actor) => actor.type === "agent"), ...activeAgents()])];
	if (!candidates.length) return warn("spycraft.complex.noActors");
	const therapist = await chooseOption({
		title: t("spycraft.conflictEndings.restore"),
		label: t("spycraft.conflictEndings.therapist"),
		options: candidates.map((actor) => ({ value: actor.uuid, label: actor.name }))
	});
	if (!therapist) return null;
	return postTaskCard({
		actor: therapist, skill: MEMORY_TASK.skill, check: MEMORY_TASK.check, attribute: MEMORY_TASK.attribute, dc: effect.dc,
		challenges: MEMORY_TASK.challenges, name: t("spycraft.conflictEndings.memoryTask", { name }),
		kind: "restoreMemories", data: { effect: effect.id, name, done: false }
	});
}

/**
 * A mismatched chase's one opposed check (p366): each side's Maneuver check, and the winner wins the chase.
 * @type {import("./contest.js").ContestKind}
 */
const MISMATCHED_CHASE = {
	title: () => t("spycraft.conflictEndings.singleTitle"),
	roller: (_state, side) => side.members[0]?.uuid ?? null,
	check: (state, side) => ({ ...state.checks[side.key], reason: t("spycraft.conflictEndings.singleReason") }),
	async resolve(_message, state, summary) {
		const winner = state.sides.find((side) => side.key === summary.winner);
		if (!winner) return null;
		await conflictAction("quickSettle", { id: state.conflict, winner: winner.key });
		return { over: true, lines: [t("spycraft.contest.won", { name: winner.name })] };
	}
};

/** Called during init. */
export function registerConflictEndings() {
	registerTaskKind("quickConflict", QUICK_TASK);
	registerTaskKind("restoreMemories", MEMORY_TASK_KIND);
	registerContestKind("mismatchedChase", MISMATCHED_CHASE);
	registerChaseChecks();
}
