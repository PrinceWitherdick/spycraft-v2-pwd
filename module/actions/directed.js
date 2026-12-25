import { postNote } from "../chat/cards.js";
import { checkTitle, signed, t } from "../i18n.js";
import { directedBenefit } from "../rules/expertise.js";
import { directedHolds, directedLasts } from "../rules/group-checks.js";
import { SYSTEM_ID } from "../system-id.js";
import { KNOWLEDGE_GROUP_KINDS, KNOWLEDGE_SKILL } from "../rules/knowledge.js";
import { ANY_CHECK, registerCheckSituation, registerKnowledgePart, skillBonusWith } from "./check.js";
import { sceneEpoch } from "./check-results.js";
import { keyOf } from "./hazards.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * What a directed check leaves behind (p94). Its success gives each watcher who benefits +2 synergy (more for a
 * Student) with their next identical check, for the scene or the tutor's ranks in minutes; a critical success to the
 * next scene's end or twice that. Its error lets the GC spend action dice for −1 a die with every identical check
 * this scene, by the tutor and those who watched.
 *
 * Brain Trust (p87; M98): a tutor whose check was in their field of expertise lends their bonus, which each watcher's
 * next identical check may use in place of the synergy. It takes whichever is better.
 *
 * Flags: an actor's `directed` (by "skill.check": {bonus, scene, until, tutorBonus?, tutor?}) and `directedPenalty`
 * (by "skill.check": {value, scene}).
 */

const FLAG = "directed";
const PENALTY_FLAG = "directedPenalty";

/** The scene's number now. */
const sceneNow = () => Number(sceneEpoch());

/**
 * The key a directed check is kept under: "skill.check", or "skill.untyped" for an Other use, which is identical to
 * another Other use of the skill (p94; F-247).
 * @param {string} skill
 * @param {string|null|undefined} check
 * @returns {string}
 */
const directedKey = (skill, check) => `${skill}.${check || "untyped"}`;

/**
 * A directed check's name in a note: its check's, or the skill's and Other use for an untyped one (F-247).
 * @param {string} skill
 * @param {string|null|undefined} check
 * @returns {string}
 */
const directedName = (skill, check) => (skill === KNOWLEDGE_SKILL ? checkTitle(skill, check) : check ? t(`spycraft.checks.${check}`) : checkTitle(skill, null));

/**
 * Give a successful directed check's synergy to those who watched it and benefit. The active GC.
 * @param {object} input
 * @param {string} input.skill
 * @param {string} input.check
 * @param {number} input.ranks The tutor's ranks.
 * @param {boolean} input.critical
 * @param {{id: string, bonus: number}[]} input.watchers Those who benefit, with their bonus.
 * @param {{name: string, bonus: number|null}} [input.tutor] The tutor, and the bonus Brain Trust lends (null for none).
 */
export async function teachWatchers({ skill, check, ranks, critical, watchers, tutor = null }) {
	const lasts = directedLasts({ ranks, critical, scene: sceneNow(), now: game.time.worldTime });
	const lent = Number.isFinite(tutor?.bonus) ? { tutorBonus: tutor.bonus, tutor: tutor.name ?? "" } : {};
	const taught = watchers.map((watcher) => ({ actor: fromUuidSync(watcher.id), bonus: watcher.bonus })).filter(({ actor }) => actor);
	await Promise.all(taught.map(({ actor, bonus }) => actor.update({ [`flags.${SYSTEM_ID}.${FLAG}.${keyOf(directedKey(skill, check))}`]: { bonus, ...lasts, ...lent } })));
	// Brain Trust's tutor lends their bonus too, which the check takes when it's better (p87).
	for (const { actor, bonus } of taught) {
		await postNote(actor, lent.tutorBonus !== undefined
			? t("spycraft.group.directedTaughtLent", { name: actor.name, bonus, check: directedName(skill, check), tutor: lent.tutor, tutorBonus: signed(lent.tutorBonus) })
			: t("spycraft.group.directedTaught", { name: actor.name, bonus, check: directedName(skill, check) }));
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
		.map((actor) => actor.update({ [`flags.${SYSTEM_ID}.${PENALTY_FLAG}.${keyOf(directedKey(skill, check))}`]: penalty })));
	await postNote(null, t("spycraft.group.directedPunished", { count, check: directedName(skill, check) }), { mode: "gm" });
}

/**
 * What a directed check left an actor for a check: the synergy kept for it, the penalty of a directed error's dice, and
 * the `commit` that spends the synergy, since it's for the next identical check alone.
 * @param {Actor} actor
 * @param {string} key The flags' key for the check (keyOf).
 * @returns {{kept: object|undefined, bonus: number, punished: number, spend: {commit?: () => Promise<boolean>}}|null} Null
 *   when there's neither.
 */
function keptDirected(actor, key) {
	const at = { scene: sceneNow(), now: game.time.worldTime };
	const kept = actor.getFlag(SYSTEM_ID, FLAG)?.[key];
	const penalty = actor.getFlag(SYSTEM_ID, PENALTY_FLAG)?.[key];
	const bonus = directedHolds(kept, at) ? kept.bonus : 0;
	const punished = penalty?.scene === at.scene ? penalty.value : 0;
	if (!bonus && !punished) return null;
	const commit = async () => {
		await actor.update(deletionUpdate(`flags.${SYSTEM_ID}.${FLAG}.${key}`));
		return true;
	};
	return { kept, bonus, punished, spend: bonus ? { commit } : {} };
}

/**
 * A check that matches a kept directed synergy takes it, once; one under a directed error's dice takes their penalty.
 * @param {Actor} actor
 * @param {object} _context
 * @param {string|null} key "skill.check", or null for an untyped check, kept as "skill.untyped" (F-247).
 * @returns {Promise<object|null>}
 */
async function directedSituation(actor, context, key) {
	if (!key && !context?.skill) return null;
	key = key ?? directedKey(context.skill, null);
	const directed = keptDirected(actor, keyOf(key));
	if (!directed) return null;
	const { kept, bonus, punished, spend } = directed;
	// Brain Trust's tutor's bonus in place of the synergy, when it's better than the watcher's own with the check (p87).
	const benefit = bonus ? directedBenefit({ synergy: bonus, tutorBonus: kept.tutorBonus, own: skillBonusWith(actor, key.split(".")[0], context?.attribute) }) : {};
	const lentBonus = benefit.modifier ?? 0;
	const modifier = lentBonus + punished;
	return {
		...(benefit.synergy ? { synergy: benefit.synergy } : {}),
		...(modifier ? { modifier } : {}),
		reason: [
			benefit.synergy ? t("spycraft.group.directedSynergy", { bonus: benefit.synergy }) : "",
			lentBonus ? t("spycraft.expertise.brainTrustLent", { name: kept.tutor ?? "", bonus: signed(kept.tutorBonus), value: signed(lentBonus) }) : "",
			punished ? t("spycraft.group.directedPenalty", { value: punished }) : ""
		].filter(Boolean).join(" · "),
		...spend
	};
}

/**
 * A task-based Knowledge check may be directed too (p101): the next Knowledge check for the same kind of task takes a
 * kept directed synergy, once, and one under a directed error's dice takes their penalty. Brain Trust lends no bonus
 * here, a Knowledge check being in no field's key skill (p87).
 * @param {Actor} actor
 * @param {object} _assembled
 * @param {{kind?: string}} [made]
 * @returns {{modifiers: object[], commit?: () => Promise<boolean>}|null}
 */
function directedKnowledge(actor, _assembled, { kind } = {}) {
	if (!KNOWLEDGE_GROUP_KINDS.includes(kind)) return null;
	const directed = keptDirected(actor, keyOf(directedKey(KNOWLEDGE_SKILL, kind)));
	if (!directed) return null;
	const { bonus, punished, spend } = directed;
	return {
		modifiers: [
			...(bonus ? [{ label: "feat", name: t("spycraft.group.directedSynergy", { bonus }), type: "synergy", value: bonus }] : []),
			...(punished ? [{ label: "feat", name: t("spycraft.group.directedPenalty", { value: punished }), value: punished }] : [])
		],
		...spend
	};
}

/** Hook up the situation, which counts for every check. */
export function registerDirected() {
	// An Other use is directed too, and counts for the next Other use of the skill (p94; F-247).
	registerCheckSituation(ANY_CHECK, directedSituation, { everyRoll: true, untyped: true });
	registerKnowledgePart(directedKnowledge);
}

