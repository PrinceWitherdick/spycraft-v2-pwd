import { postCheckCard } from "../chat/check-card.js";
import { SAVES } from "../config.js";
import { saveTitle, t } from "../i18n.js";
import { PLAIN_CHECK } from "../rules/check-card.js";
import { COVER } from "../rules/combat.js";
import { REPEAT_RESIST, repeatResistBonus } from "../rules/conditions.js";
import { MODIFIER_TYPES, stackModifiers } from "../rules/modifiers.js";
import { coverOptions, formDialog, num, requestClosed, requestDc, requestDiscretionary, requestNote, underwaterOf } from "./check.js";

/**
 * Saving throws (p349): 1d20 + the save bonus against a DC, with no threat,
 * error or critical result. Action dice may boost one. A save made because
 * of damage carries what failing it does (`consequence`), which the GM
 * applies from the card (module/actions/damage.js).
 */

/**
 * A character's bonus with a save, in parts for the card.
 * @param {Actor} actor An agent or NPC.
 * @param {string} key  A key of SAVES.
 * @returns {{label: string, value: number, type?: string}[]}
 */
export function saveParts(actor, key) {
	const save = actor.system.saves?.[key];
	if (!save) return [];
	return [
		{ label: "save", value: save.base },
		{ label: "attribute", value: save.mod },
		{ label: "insight", type: "insight", value: save.insight ?? 0 },
		{ label: "armor", value: save.armor ?? 0 },
		{ label: "conditions", value: save.conditions ?? 0 }
	];
}

/**
 * Roll a save and post its card.
 * @param {Actor} actor
 * @param {string} key  A key of SAVES.
 * @param {object} [options]
 * @param {number|null} [options.dc]
 * @param {string} [options.reason]       What the save is against, in words.
 * @param {""|"stress"|"explosive"} [options.against] Failing these costs more Initiative (Table 5.2).
 * @param {object|null} [options.consequence] What failing does, for the GM to apply.
 * @param {number} [options.cover=0]      Quarters of cover between the character and the effect (Reflex only, p347).
 * @param {{discretionary?: number, unnamed?: number}} [options.modifiers]
 * @param {{id: string, round: number, side: string, prompt: string}} [options.conflict] The Dramatic Conflict
 *   check this save answers, such as a brainwashing Crisis (module/actions/conflict.js).
 * @param {import("./check.js").RollRequest|null} [options.request] The GC's request this save answers.
 * @param {string[]} [options.resists] Conditions failing the save brings, for the bonus against one already held (p342–343).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollSave(actor, key, {
	dc = null, reason = "", against = "", consequence = null, cover = 0, modifiers = {}, conflict = null, request = null, resists = []
} = {}) {
	if (!(key in SAVES) || !actor?.system.saves) return null;
	const stacked = stackModifiers([
		...saveParts(actor, key),
		// Underwater, Reflex saves take the Athletics-based penalty (p351).
		{ label: "underwater", value: key === "reflex" ? underwaterOf(actor) : 0 },
		{ label: "cover", value: key === "reflex" ? COVER[cover]?.reflex ?? 0 : 0 },
		{ label: "repeat", value: repeatResistBonus(actor.statuses, resists) },
		{ label: "discretionary", type: "discretionary", value: modifiers.discretionary ?? 0 },
		{ label: "unnamed", value: modifiers.unnamed ?? 0 }
	]);
	const roll = await new Roll("1d20").evaluate();
	return postCheckCard(actor, {
		actor: actor.uuid,
		attribute: SAVES[key],
		natural: roll.total,
		bonus: stacked.total,
		modifiers: stacked.modifiers,
		...PLAIN_CHECK,
		dc,
		save: { key, reason: reason || request?.reason || "", against, consequence, applied: false },
		// A save carries the request's reason in save.reason.
		...(request ? { rollRequest: { message: request.message } } : {}),
		...(conflict ? { conflict } : {})
	}, roll);
}

/**
 * Roll a save on the spot for a standard NPC or vehicle, as its damage does.
 * @param {Actor} actor
 * @param {string} key
 * @param {number} dc
 * @param {number} [bonus=0]
 * @returns {Promise<{result: number, success: boolean, margin: number}>}
 */
export async function flatSave(actor, key, dc, bonus = 0) {
	const roll = await new Roll(`1d20 + ${(actor.system.saves?.[key]?.total ?? 0) + bonus}`).evaluate();
	return { result: roll.total, success: roll.total >= dc, margin: dc - roll.total };
}

/**
 * Ask for a save's DC and modifiers, then roll it, from a sheet or a GC's
 * request, which fixes the DC and adds its discretionary modifier (p94).
 * @param {Actor} actor
 * @param {string} key
 * @param {object} [options]
 * @param {import("./check.js").RollRequest} [options.request]
 * @returns {Promise<ChatMessage|null>}
 */
export async function promptSave(actor, key, { request } = {}) {
	const form = await formDialog("save", {
		request: requestNote(request),
		reflex: key === "reflex",
		coverOptions: coverOptions(),
		// A save against a condition the character already has may get a bonus (p342–343).
		resistOptions: [
			{ value: "", label: t("spycraft.save.resistsNone") },
			...Object.keys(REPEAT_RESIST).map((id) => ({ value: id, label: t(`spycraft.conditions.${id}`) }))
		],
		range: MODIFIER_TYPES.discretionary
	}, saveTitle(key), { icon: "fa-solid fa-shield-heart", width: 400 });
	if (!form || requestClosed(request)) return null;
	return rollSave(actor, key, {
		dc: requestDc(request, form.dc),
		cover: num(form.cover),
		modifiers: { discretionary: requestDiscretionary(form, request), unnamed: num(form.unnamed) },
		resists: form.resists ? [form.resists] : [],
		request
	});
}
