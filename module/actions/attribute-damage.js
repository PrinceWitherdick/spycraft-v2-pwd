import { ATTRIBUTES } from "../config.js";
import { t } from "../i18n.js";
import { EXPOSURE_TYPES, attributeLossOverflow, zeroAttributeConditions } from "../rules/attribute-damage.js";
import { addStatuses } from "./conditions.js";
import { applyDamage } from "./damage.js";

/**
 * Attribute damage in play (p19): a point of Con or Str that cold or heat
 * takes (p336, p339), or a permanent one from long exposure. The loss goes
 * into the actor's `attributeDamage`, which its data model takes off the
 * score. A score at 0 or below brings its condition, and vitality or wounds
 * the loss takes below 0 turn into subdual or stress (module/rules/attribute-damage.js).
 * Temporary damage and exposure clear at the end of the mission.
 */

/**
 * Damage one of an actor's attributes, and apply what the lower score brings.
 * The caller must be able to update the actor.
 * @param {Actor} actor An agent or NPC.
 * @param {{attribute: string, amount?: number, permanent?: boolean}} loss
 * @returns {Promise<string[]>} Lines for a report.
 */
export async function damageAttribute(actor, { attribute, amount = 1, permanent = false }) {
	const system = actor.system;
	const stored = system.attributeDamage?.[attribute];
	if (!stored || amount <= 0) return [];
	const kind = permanent ? "permanent" : "temporary";
	const before = { vitality: system.vitality?.value, wounds: system.wounds?.value };
	await actor.update({ [`system.attributeDamage.${attribute}.${kind}`]: stored[kind] + amount });
	const label = t(`spycraft.attributes.${attribute}`);
	const score = actor.system.attributes[attribute].value;
	const lines = [t(`spycraft.damage.attributeLoss.${kind}`, { attribute: label, amount, score })];

	// A lower Con can take vitality and wounds with it (p19).
	const overflow = attributeLossOverflow(before, { vitality: actor.system.vitality?.value, wounds: actor.system.wounds?.value });
	const update = {};
	if (overflow.vitality !== null) Object.assign(update, actor.system.healthUpdate("vitality", overflow.vitality));
	if (overflow.wounds !== null) Object.assign(update, actor.system.healthUpdate("wounds", overflow.wounds));
	if (Object.keys(update).length) await actor.update(update);
	// The rest comes as subdual and stress, with the threshold saves they may call for (p341).
	for (const type of ["subdual", "stress"]) {
		if (!overflow[type]) continue;
		await applyDamage(actor, { amounts: [overflow[type]], types: [type], ignoreDr: true, silent: true, reason: label });
		lines.push(t(`spycraft.damage.attributeLoss.${type}`, { amount: overflow[type] }));
	}

	const conditions = [...zeroAttributeConditions(attribute, score), ...(overflow.unconscious ? ["unconscious"] : [])];
	if (conditions.length) {
		const added = await addStatuses(actor, [...new Set(conditions)]);
		for (const condition of added) lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${condition}`) }));
	}
	return lines;
}

/**
 * The update that heals temporary attribute damage and ends exposure, as the
 * end of a mission does (p19).
 * @returns {object}
 */
export function healedAttributes() {
	return {
		...Object.fromEntries(ATTRIBUTES.map((key) => [`system.attributeDamage.${key}.temporary`, 0])),
		...Object.fromEntries(EXPOSURE_TYPES.map((type) => [`system.exposure.${type}`, 0]))
	};
}

/**
 * The character escapes the cold or heat: exposure ends, so its fatigue and
 * attribute damage may heal (p336, p339).
 * @param {Actor} actor
 */
export async function escapeExposure(actor) {
	await actor.update(Object.fromEntries(EXPOSURE_TYPES.map((type) => [`system.exposure.${type}`, 0])));
}
