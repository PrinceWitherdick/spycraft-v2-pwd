import { askDice, healWithDice } from "../actions/action-dice.js";
import { attackLabel, rollAttack, weaponsOf } from "../actions/attack.js";
import { escapeExposure } from "../actions/attribute-damage.js";
import { addStatus, ownStatuses, removeStatuses } from "../actions/conditions.js";
import { rest } from "../actions/rest.js";
import { promptSave } from "../actions/save.js";
import { SAVES } from "../config.js";
import { signed, t } from "../i18n.js";
import { EXPOSURE, attributeDamageOf, exposureOf } from "../rules/attribute-damage.js";
import { CONDITIONS, SHAKEN, expandConditions } from "../rules/conditions.js";
import { STRESS_THRESHOLDS, SUBDUAL_THRESHOLDS, TABLE_OF_OUCH } from "../rules/damage.js";

/**
 * The combat an NPC's Combat tab shows (templates/actor/combat.hbs):
 * attacks with each weapon, saves, stress and subdual, conditions and
 * critical injuries. An agent's Main tab shows its own attacks and saves,
 * with the same conditions and injuries. Sheets route the buttons to
 * `combatActions`.
 */

/**
 * A track that builds up against a score: its total, the thresholds passed and the next one.
 * @param {number} value
 * @param {number} score
 * @param {number} level
 * @param {object[]} table
 * @returns {{value: number, level: number, next: number, label: string}}
 */
function buildUp(value, score, level, table) {
	const row = level ? table[level - 1] : null;
	return {
		value,
		level,
		next: score * (level + 1),
		label: row ? t("spycraft.combat.thresholdPassed", { level, dc: row.dc }) : t("spycraft.combat.thresholdNone")
	};
}

/**
 * A weapon's row in an attacks table: its attack bonus, or why it can't be used.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {{id: string, name: string, img: string, attack: string, allowed: boolean, rollable: boolean, untrained: boolean}}
 */
export function weaponRow(actor, item) {
	const attack = attackLabel(actor, item);
	return {
		id: item.id,
		name: item.name,
		img: item.img,
		attack: attack.allowed ? attack.label : t("spycraft.loadout.cannotAttack"),
		allowed: attack.allowed,
		// Only the actor's owners attack with it; an observer sees the button greyed out.
		rollable: attack.allowed && actor.isOwner,
		untrained: !attack.trained
	};
}

/**
 * The combat section's context.
 * @param {Actor} actor An agent or NPC.
 * @returns {object}
 */
export function combatContext(actor) {
	const system = actor.system;
	return {
		weapons: weaponsOf(actor).map((item) => ({
			...weaponRow(actor, item),
			details: [item.system.damage, item.system.errorThreat, item.system.range, item.system.qualities].filter(Boolean).join(" · ")
		})),
		unarmed: attackLabel(actor, null).label,
		owner: actor.isOwner,
		// Special characters heal over time; standard ones at the end of each scene (p335).
		rests: actor.isOwner && system.damageKind === "special",
		saves: Object.keys(SAVES).map((key) => ({ key, label: t(`spycraft.saves.${key}`), total: signed(system.saves[key].total) })),
		...statusContext(actor)
	};
}

/**
 * Stress and subdual, conditions and critical injuries (templates/actor/conditions.hbs and injuries.hbs).
 * @param {Actor} actor An agent or NPC.
 * @returns {object}
 */
export function statusContext(actor) {
	const system = actor.system;
	const own = ownStatuses(actor);
	// actor.statuses holds only the effects' own statuses; what they imply (flat-footed → vulnerable) comes from the rules.
	const held = expandConditions(actor.statuses);
	return {
		stress: buildUp(system.stress, system.stressThreshold, system.stressLevel, STRESS_THRESHOLDS),
		subdual: buildUp(system.subdual, system.subdualThreshold, system.subdualLevel, SUBDUAL_THRESHOLDS),
		conditions: Object.entries(CONDITIONS).map(([id, { img }]) => ({
			id,
			img,
			label: t(`spycraft.conditions.${id}`),
			// Held through its own effect, or only because another condition implies it.
			own: own.has(id),
			implied: held.has(id) && !own.has(id)
		})),
		injuries: (system.injuries ?? []).map((injury, index) => ({
			index,
			label: t(`spycraft.injuries.${injury.key}`),
			missions: injury.missions,
			attribute: injury.attribute ? t(`spycraft.attributes.${injury.attribute}`) : "",
			penalty: signed(TABLE_OF_OUCH.find((row) => row.key === injury.key)?.attribute?.value ?? 0)
		})),
		// Attribute damage (p19), and the cold or heat still being endured (p336, p339).
		attributeDamage: Object.entries(attributeDamageOf(system.attributeDamage)).map(([key, damage]) => ({
			key, label: t(`spycraft.attributesAbbr.${key}`), ...damage
		})),
		attributeDamaged: Object.values(attributeDamageOf(system.attributeDamage)).some((damage) => damage.temporary || damage.permanent),
		exposure: Object.entries(exposureOf(system.exposure)).filter(([, amount]) => amount > 0)
			.map(([type, amount]) => ({ type, amount, label: t(`spycraft.damageTypes.${type}`), attribute: t(`spycraft.attributesAbbr.${EXPOSURE[type].attribute}`) }))
	};
}

/**
 * Handlers for the section's buttons, for a sheet's DEFAULT_OPTIONS.actions.
 * Each is called with the sheet as `this`.
 */
export const combatActions = {
	/** Attack with a weapon, or unarmed. */
	async rollAttack(_event, target) {
		await rollAttack(this.actor, { weapon: target.closest("[data-item-id]")?.dataset.itemId ?? null });
	},

	/** Roll a save. */
	async rollSave(_event, target) {
		await promptSave(this.actor, target.dataset.save);
	},

	/** Toggle a condition (p342–344); shaken numerals replace each other. */
	async toggleCondition(_event, target) {
		const id = target.dataset.condition;
		if (ownStatuses(this.actor).has(id)) return removeStatuses(this.actor, [id]);
		if (SHAKEN.includes(id)) await removeStatuses(this.actor, SHAKEN);
		await addStatus(this.actor, id);
	},

	/** Take a healed critical injury off the list. */
	async removeInjury(_event, target) {
		const index = Number(target.dataset.index);
		await this.actor.update({ "system.injuries": this.actor.system.injuries.filter((_, other) => other !== index) });
	},

	/** The character escapes the cold or heat, so its fatigue and attribute damage may heal (p336, p339). */
	async escapeExposure() {
		await escapeExposure(this.actor);
	},

	/** Spend action dice on vitality or wounds (p335). */
	async healDice(_event, target) {
		const track = target.dataset.track === "wounds" ? "wounds" : "vitality";
		const count = await askDice({
			title: t(`spycraft.dice.heal${track === "wounds" ? "Wounds" : ""}`),
			hint: t(`spycraft.dice.heal${track === "wounds" ? "Wounds" : ""}Hint`),
			ok: { label: t("spycraft.dice.heal"), icon: "fa-solid fa-heart-pulse" }
		});
		if (count) await healWithDice(this.actor, count, track);
	},

	/** Let time pass: natural healing, and stress and subdual wearing off (p335, p341–342). */
	async rest() {
		await rest(this.actor);
	}
};
