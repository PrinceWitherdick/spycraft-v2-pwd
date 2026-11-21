import { t, warn } from "../i18n.js";
import { fieldParts } from "../rules/expertise.js";
import { SKILLS } from "../config.js";
import { SYSTEM_ID } from "../system-id.js";
import { ANY_CHECK, defaultCheck, previewCheck, registerCheckSituation, rollSkillCheck, skillChecks } from "./check.js";
import { epochs, registerActionPart } from "./feat-rules.js";

/**
 * Two class abilities M126 gives handlers (module/rules/class-extras.js):
 * - Breakthrough (Virtuoso, p86): once a scene, the action readies the key skill's total bonus, and the next Int- or
 *   Wis-based skill check this scene takes the difference from its own as a modifier. Knowledge checks roll apart from
 *   skill checks, so the GC adds it to one by hand.
 * - Nimble's Acrobatics (Raptor, p79): for 1 action die, once a round, a half-action Acrobatics check as a free action.
 *   The action pays the die and opens the check.
 */

/** The flag holding a readied Breakthrough: {scene}. */
const BREAKTHROUGH_FLAG = "breakthrough";

/** The attributes a check must be based on for Breakthrough (p86). */
const BREAKTHROUGH_ATTRIBUTES = Object.freeze(["int", "wis"]);

/**
 * The Virtuoso's key skill total bonus: the best of its attributes (p86).
 * @param {Actor} actor
 * @returns {{skill: string, bonus: number}|null}
 */
function keySkillBonus(actor) {
	const field = (actor.system.featEffects?.expertField ?? []).map(fieldParts).find((entry) => SKILLS[entry.skill]);
	if (!field) return null;
	const bonus = Math.max(...SKILLS[field.skill].attributes.map((attribute) => defaultCheck(actor, field.skill, null, attribute).bonus));
	return { skill: field.skill, bonus };
}

/**
 * Breakthrough readies the key skill's bonus for the scene's next Int- or Wis-based check. Refused with no key skill.
 * @param {Actor} actor
 * @returns {object|false}
 */
function prepareBreakthrough(actor) {
	const key = keySkillBonus(actor);
	if (!key) {
		warn("spycraft.classAbilities.breakthrough.noKey", { name: actor.name });
		return false;
	}
	return key;
}

/**
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{skill: string, bonus: number}} key
 */
async function runBreakthrough(actor, _rule, key) {
	await actor.setFlag(SYSTEM_ID, BREAKTHROUGH_FLAG, { scene: epochs().scene });
	ui.notifications.info(t("spycraft.classAbilities.breakthrough.ready", { name: actor.name, skill: t(`spycraft.skills.${key.skill}`), bonus: key.bonus }));
}

/**
 * A readied Breakthrough on an Int- or Wis-based check this scene (p86): the key skill's total bonus in place of the
 * check's own, as a modifier of the difference, when it's higher; the readiness is spent as the check is made.
 * @param {Actor} actor
 * @param {{skill: string, check: string, attribute: string}} context
 * @returns {object|null}
 */
function breakthroughSituation(actor, { skill, check, attribute }) {
	const ready = actor?.getFlag?.(SYSTEM_ID, BREAKTHROUGH_FLAG);
	if (!ready || ready.scene !== epochs().scene || !BREAKTHROUGH_ATTRIBUTES.includes(attribute)) return null;
	const key = keySkillBonus(actor);
	if (!key || key.skill === skill) return null;
	const own = previewCheck(actor, skill, check || null, attribute).bonus;
	const value = key.bonus - own;
	return {
		...(value > 0 ? { modifiers: [{ label: "breakthrough", name: t("spycraft.classAbilities.breakthrough.name"), value }] } : {}),
		commit: async () => {
			await actor.unsetFlag(SYSTEM_ID, BREAKTHROUGH_FLAG);
			return true;
		}
	};
}

/**
 * Nimble's Acrobatics check as a free action (p79): the action paid its die; this opens the check.
 * @param {Actor} actor
 */
async function runNimbleAcrobatics(actor) {
	return rollSkillCheck(actor, "acrobatics");
}

/**
 * Spider Supremacy (p198; M126): a climber holding it as a combat starts gives each opponent a morale penalty on the
 * checks made to decide the surprise round, as many as the climber's Covert feats. Those checks are the Blend and
 * Sneak checks with the roll dialog's surprise box ticked (module/actions/check-side-rules.js).
 * @param {Actor} actor The roller.
 * @param {{form?: object}} context
 * @returns {object|null}
 */
function spiderSurpriseSituation(actor, { form }) {
	if (!form?.surprise || !canvas?.ready) return null;
	const own = canvas.tokens.placeables.find((token) => token.actor === actor)?.document;
	if (!own) return null;
	const climbers = canvas.tokens.placeables.map((token) => token.document)
		.filter((token) => token.actor && token.actor !== actor && token.disposition !== own.disposition
			&& Number(token.actor.system?.featEffects?.climbSurprise) > 0 && token.actor.statuses?.has("climbing"));
	const value = Math.max(0, ...climbers.map((token) => Number(token.actor.system.featEffects.climbSurprise) || 0));
	return value ? { modifiers: [{ label: "spiderSurprise", name: t("spycraft.classAbilities.spiderSurprise"), type: "morale", value: -value }] } : null;
}

/** Called during init. */
export function registerClassExtras() {
	for (const skill of ["blend", "sneak"]) registerCheckSituation(skillChecks(skill), spiderSurpriseSituation, { everyRoll: true });
	registerActionPart({ field: "breakthrough", prepare: prepareBreakthrough, run: runBreakthrough });
	registerCheckSituation(ANY_CHECK, breakthroughSituation);
	registerActionPart({ field: "acrobaticsCheck", posts: true, run: runNimbleAcrobatics });
}
