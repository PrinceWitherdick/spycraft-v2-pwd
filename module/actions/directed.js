import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { directedHolds, directedLasts } from "../rules/group-checks.js";
import { SYSTEM_ID } from "../system-id.js";
import { ANY_CHECK, registerCheckSituation } from "./check.js";
import { sceneEpoch } from "./check-results.js";
import { keyOf } from "./hazards.js";

/**
 * What a directed check leaves behind (p94). Its success gives each watcher who benefits +2 synergy (more for a
 * Student) with their next identical check, for the scene or the tutor's ranks in minutes; a critical success to the
 * next scene's end or twice that. Its error lets the GC spend action dice for −1 a die with every identical check
 * this scene, by the tutor and those who watched.
 *
 * Flags: an actor's `directed` (by "skill.check": {bonus, scene, until}) and `directedPenalty` (by "skill.check":
 * {value, scene}).
 */

const FLAG = "directed";
const PENALTY_FLAG = "directedPenalty";

/** The scene's number now. */
const sceneNow = () => Number(sceneEpoch());

/**
 * Give a successful directed check's synergy to those who watched it and benefit. The active GC.
 * @param {object} input
 * @param {string} input.skill
 * @param {string} input.check
 * @param {number} input.ranks The tutor's ranks.
 * @param {boolean} input.critical
 * @param {{id: string, bonus: number}[]} input.watchers Those who benefit, with their bonus.
 */
export async function teachWatchers({ skill, check, ranks, critical, watchers }) {
	const lasts = directedLasts({ ranks, critical, scene: sceneNow(), now: game.time.worldTime });
	const taught = watchers.map((watcher) => ({ actor: fromUuidSync(watcher.id), bonus: watcher.bonus })).filter(({ actor }) => actor);
	await Promise.all(taught.map(({ actor, bonus }) => actor.update({ [`flags.${SYSTEM_ID}.${FLAG}.${keyOf(`${skill}.${check}`)}`]: { bonus, ...lasts } })));
	for (const { actor, bonus } of taught) {
		await postNote(actor, t("spycraft.group.directedTaught", { name: actor.name, bonus, check: t(`spycraft.checks.${check}`) }));
	}
}

/**
 * Spend GC dice on a directed check's error: −1 a die with every identical check this scene, for the tutor and those
 * who watched (p94). GM only.
 * @param {{skill: string, check: string, ids: string[]}} input
 * @param {number} dice
 */
export async function punishError({ skill, check, ids }, dice) {
	const count = Math.max(0, Math.trunc(Number(dice)) || 0);
	if (!count) return;
	const { spendGcDice } = await import("./action-dice.js");
	if (!(await spendGcDice(count))) return;
	const penalty = { value: -count, scene: sceneNow() };
	await Promise.all(ids.map((id) => fromUuidSync(id)).filter(Boolean)
		.map((actor) => actor.update({ [`flags.${SYSTEM_ID}.${PENALTY_FLAG}.${keyOf(`${skill}.${check}`)}`]: penalty })));
	await postNote(null, t("spycraft.group.directedPunished", { count, check: t(`spycraft.checks.${check}`) }), { mode: "gm" });
}

/**
 * A check that matches a kept directed synergy takes it, once; one under a directed error's dice takes their penalty.
 * @param {Actor} actor
 * @param {object} _context
 * @param {string} key "skill.check".
 * @returns {Promise<object|null>}
 */
async function directedSituation(actor, _context, key) {
	const at = { scene: sceneNow(), now: game.time.worldTime };
	const kept = actor.getFlag(SYSTEM_ID, FLAG)?.[keyOf(key)];
	const penalty = actor.getFlag(SYSTEM_ID, PENALTY_FLAG)?.[keyOf(key)];
	const bonus = directedHolds(kept, at) ? kept.bonus : 0;
	const punished = penalty?.scene === at.scene ? penalty.value : 0;
	if (!bonus && !punished) return null;
	return {
		...(bonus ? { synergy: bonus } : {}),
		...(punished ? { modifier: punished } : {}),
		reason: [bonus ? t("spycraft.group.directedSynergy", { bonus }) : "", punished ? t("spycraft.group.directedPenalty", { value: punished }) : ""]
			.filter(Boolean).join(" · "),
		// The synergy is for the next identical check alone.
		...(bonus ? { commit: async () => {
			await actor.update({ [`flags.${SYSTEM_ID}.${FLAG}.-=${keyOf(key)}`]: null });
			return true;
		} } : {})
	};
}

/** Hook up the situation, which counts for every check. */
export function registerDirected() {
	registerCheckSituation(ANY_CHECK, directedSituation, { everyRoll: true });
}

