/**
 * What an attack with a weapon always comes to, for the sheets' weapon rows (M209, phase 6.1): the bonus, error range
 * and threat range the roll starts from before the target, the map or the dialog's choices change anything. The roll
 * itself is put together in module/rules/combat.js assembleAttack; this adds up the same pieces that never depend on
 * the attack's circumstances. Page numbers are PDF pages.
 */

import { matchWhen } from "./feat-conditions.js";
import { stackModifiers } from "./modifiers.js";
import { BASE_ERROR, BASE_THREAT } from "./skills.js";

/**
 * Whether one of a character's rules changes every attack with a weapon it fits, whatever else is true: an attack
 * modifier asked about nothing but the weapon (Magic Touch's +1 with a two-handed firearm, p82; One Shot's narrower
 * error range, p82; Weapon Focus's forte, p178). A rule with uses is always the player's choice, so it's left out.
 * @param {object} rule A resolved rule (module/rules/feat-rules.js).
 * @returns {boolean}
 */
export function weaponOnlyRule(rule) {
	if (rule?.kind !== "modifier" || rule.roll !== "attack" || rule.uses) return false;
	return Object.keys(rule.when ?? {}).every((key) => key === "weapon");
}

/**
 * The bonus, error range and threat range an attack with a weapon starts from (p30, p301, p330–332).
 * @param {object} input
 * @param {number} input.bonus       Base attack, the key attribute, any untrained penalty and Size (Table 4.77, p301).
 * @param {number} [input.forte=0]   A forte with the weapon's proficiency: +1, typed so a second forte doesn't add (p30, p178).
 * @param {object[]} [input.rules=[]] The character's resolved rules.
 * @param {object} input.weapon      The weapon as rules read it (weaponDescriptor).
 * @param {object[]} [input.extra=[]] Other modifiers every attack with it takes (special ammunition's, p323).
 * @param {number|null} [input.error] The weapon's error range, or its loaded round's; null for the usual 1.
 * @param {number|null} [input.threat] The weapon's threat range, or its loaded round's; null for the usual 20.
 * @param {number} [input.errorIncrease=0] What always widens the error range: untrained use (p330), a hot load (p319).
 * @returns {{bonus: number, error: number, threat: number, modifiers: object[]}}
 */
export function standingAttack({ bonus, forte = 0, rules = [], weapon, extra = [], error = null, threat = null, errorIncrease = 0 }) {
	const held = rules.filter((rule) => weaponOnlyRule(rule) && matchWhen(rule.when, { roll: "attack", weapon }) === true);
	const field = (name) => held.filter((rule) => (rule.field ?? "bonus") === name);
	const sum = (list) => list.reduce((total, rule) => total + (Number(rule.value) || 0), 0);
	const stacked = stackModifiers([
		{ label: "standing", value: bonus },
		{ label: "forte", type: "forte", value: forte },
		...extra,
		...field("bonus").map((rule) => ({ label: "feat", name: rule.name, ...(rule.type ? { type: rule.type } : {}), value: Number(rule.value) || 0 }))
	]);
	return {
		bonus: stacked.total,
		// As the roll widens and narrows it, never below 0 (p330).
		error: Math.max(0, (error ?? BASE_ERROR) + errorIncrease + sum(field("error"))),
		// A rule's threat value widens the range, as the roll counts it.
		threat: (threat ?? BASE_THREAT) - sum(field("threat")),
		modifiers: stacked.modifiers
	};
}

/**
 * An error and threat range as the book prints them (p301): "1–2/19–20", "1/20"; an error range narrowed to nothing
 * is "0".
 * @param {number} error
 * @param {number} threat
 * @returns {string}
 */
export function errorThreatLabel(error, threat) {
	const errorText = error <= 0 ? "0" : error === 1 ? "1" : `1–${error}`;
	const threatText = threat >= BASE_THREAT ? String(BASE_THREAT) : `${Math.max(1, threat)}–${BASE_THREAT}`;
	return `${errorText}/${threatText}`;
}
