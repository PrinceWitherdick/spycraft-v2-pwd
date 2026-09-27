/**
 * Origin benefits as data (p19–28). A Talent or Specialty carries a list of
 * grants, each a small record such as
 * `{type: "insight", key: "reflex", value: 1, levels: "4/8/12/16/20"}`; see
 * GRANT_TYPES in module/config.js for the kinds. This module turns a list of
 * them into totals the agent's derived values add in. Page numbers are PDF
 * page indexes (printed page + 2).
 */

import { ATTRIBUTES, FOCUS_OPTIONS, GRANT_TYPES, INSIGHT_TARGETS, SKILLS } from "../config.js";

/** A `levels` value meaning "+1 at every Career Level after the first" (e.g. Brainy's skill points, p20). */
export const EVERY_LEVEL = "each";

/** Keys that leave the choice to the player; `choice` on the grant holds it. */
export const OPEN_KEYS = Object.freeze(["any", "lowest", "highest"]);

/** The keys each kind of grant key (GRANT_TYPES `keys`) may take, open ones last. */
const KEY_SETS = Object.freeze({
	attribute: [...ATTRIBUTES, ...OPEN_KEYS],
	insight: [...INSIGHT_TARGETS, ...Object.keys(SKILLS)],
	skill: [...Object.keys(SKILLS), "any"],
	focusSkill: [...Object.keys(FOCUS_OPTIONS), "any"]
});

/**
 * The keys a grant type may take.
 * @param {string} type One of GRANT_TYPES.
 * @returns {string[]} Empty for a type without keys.
 */
export function grantKeys(type) {
	return KEY_SETS[GRANT_TYPES[type]?.keys] ?? [];
}

/**
 * Read a grant's breakpoints, written as "4/8/12/16/20" (commas and spaces
 * work too) or as "each".
 * @param {string} levels
 * @returns {number[]|"each"}
 */
export function parseLevels(levels) {
	const text = String(levels ?? "").trim().toLowerCase();
	if (text === EVERY_LEVEL) return EVERY_LEVEL;
	return text.split(/[\s,/]+/).filter(Boolean).map(Number).filter((level) => Number.isInteger(level) && level >= 0);
}

/**
 * A scaling grant's size at a Career Level. Origins that grow do so by 1 at
 * each breakpoint (Table 1.2, p21): "a +1 insight bonus ... increases by an
 * additional +1 at Career Levels 4, 8, 12, 16, and 20".
 * @param {{value: number, levels?: string}} grant
 * @param {number} careerLevel
 * @returns {number}
 */
export function scaledValue({ value, levels }, careerLevel) {
	const breakpoints = parseLevels(levels);
	if (breakpoints === EVERY_LEVEL) return value + Math.max(0, careerLevel - 1);
	return value + breakpoints.filter((level) => level <= careerLevel).length;
}

/**
 * What a grant applies to once the player's choice is taken into account.
 * @param {{key: string, choice?: string}} grant
 * @returns {string|null} Null while an open choice is still unmade.
 */
export function grantTarget({ key, choice }) {
	if (!OPEN_KEYS.includes(key)) return key || null;
	return choice || null;
}

/**
 * The attribute a "lowest" or "highest" adjustment lands on when the player
 * hasn't picked one. Ties go to the first in sheet order; the player may
 * choose otherwise (p19).
 * @param {"lowest"|"highest"} which
 * @param {Record<string, number>} scores Scores before the Talent applies.
 * @returns {string|null}
 */
export function extremeAttribute(which, scores) {
	let best = null;
	for (const [key, score] of Object.entries(scores)) {
		if (best === null) best = key;
		else if (which === "lowest" ? score < scores[best] : score > scores[best]) best = key;
	}
	return best;
}

/**
 * Whether a grant leaves its target to the player, such as "+1 to any
 * attribute" (p19); its `choice` holds what they pick.
 * @param {{type: string, key: string}} grant
 * @returns {boolean}
 */
export function isOpenGrant({ type, key }) {
	return Boolean(GRANT_TYPES[type]?.keys) && OPEN_KEYS.includes(key);
}

/**
 * A grant with every field its record stores.
 * @param {object} fields
 * @returns {{type: string, key: string, choice: string, value: number, levels: string, text: string}}
 */
const grantRecord = ({ type, key = "", value = 0, levels = "", text = "" }) => ({ type, key, choice: "", value, levels, text });

/**
 * Origin benefits that were once written as notes, and the typed grants that
 * replace them (p20–28): origin contacts, Spending Cash, fortes, and the
 * raised maximum rank of Contract Professional and Jack-of-all-Trades (p24–25).
 */
const NOTE_UPGRADES = Object.freeze([
	{
		pattern: /^(\d+) acquaintance-grade contacts? \((?:each )?\+1 grade at Career Levels 6, 12, 18\)$/,
		grants: (count) => [grantRecord({ type: "contact", value: Number(count) })]
	},
	{
		pattern: /^\+(\d+) Spending Cash \(\+1 more at Career Levels ([\d, ]+)\)$/,
		grants: (value, levels) => [grantRecord({ type: "spendingCash", value: Number(value), levels: parseLevels(levels).join("/") })]
	},
	{
		// What follows "in" limits which part of the skill the forte goes in, such as Pilot's air vehicles.
		pattern: /^1 forte in (.*\b(Cultures|Drive|Profession|Science)\b.*)$/,
		grants: (limit, skill) => [grantRecord({ type: "forte", key: skill.toLowerCase(), value: 1, text: limit })]
	},
	{
		pattern: /^1 skill's maximum rank = career level \+ 4 .*; 1 more skill at Career Levels ([\d, ]+)$/,
		grants: (levels) => [
			grantRecord({ type: "maxRank", key: "any", value: 1 }),
			...parseLevels(levels).map((level) => grantRecord({ type: "maxRank", key: "any", value: 0, levels: String(level) }))
		]
	}
]);

/**
 * Replace the notes a typed grant now covers. Anything else is kept as it is,
 * so this is safe to run on grants already upgraded.
 * @param {object[]} grants
 * @returns {object[]} A new list, or the same one when nothing changed.
 */
export function upgradeOriginGrants(grants) {
	let changed = false;
	const upgraded = grants.flatMap((grant) => {
		if (grant?.type !== "note") return [grant];
		for (const { pattern, grants: make } of NOTE_UPGRADES) {
			const match = pattern.exec(String(grant.text ?? "").trim());
			if (!match) continue;
			changed = true;
			return make(...match.slice(1));
		}
		return [grant];
	});
	return changed ? upgraded : grants;
}

/**
 * @typedef {object} GrantTotals
 * @property {Record<string, number>} attributes   Adjustment per attribute.
 * @property {Record<string, number>} insight      Best insight bonus per target (a skill key or an INSIGHT_TARGETS entry).
 * @property {Record<string, number>} bonus        Untyped bonuses per target, which stack.
 * @property {Set<string>} classSkills             Skills that are always class skills.
 * @property {Record<string, number>} resultCap    Result cap increase per skill.
 * @property {Record<string, number>} threat       Threat range increase per skill.
 * @property {Record<string, number>} focuses      Extra focuses per focus skill, or "any".
 * @property {Record<string, number>} fortes       Fortes given per focus skill, which take none of its focuses.
 * @property {Record<string, string[]>} forteLimits Which part of each focus skill those fortes must go in, as written.
 * @property {Record<string, number>} maxRank      Maximum rank increase per skill; only the best counts.
 * @property {number} proficiencies
 * @property {number} defense
 * @property {number} speed
 * @property {number} wounds
 * @property {number} vitality
 * @property {number} skillPoints
 * @property {number} interests
 * @property {number} wealth
 * @property {number} lifestyle                    Bonus to the Lifestyle statistic (p217).
 * @property {number} possessions                  Bonus to the Possessions statistic (p217).
 * @property {number} spendingCash                 Bonus to the Spending Cash statistic (p217).
 * @property {number} contacts                     Acquaintance-grade contacts the origin brings (p20).
 * @property {number} actionDice
 * @property {string[]} feats                      Bonus feats, by name or tree.
 * @property {string[]} notes                      Benefits the sheet lists but doesn't apply.
 * @property {number} unchosen                     Grants still waiting on the player's choice.
 */

/**
 * Add up a character's origin grants at a Career Level.
 * @param {object[]} grants Every grant from the Talent and the Specialty.
 * @param {number} careerLevel
 * @param {object} [options]
 * @param {Record<string, number>} [options.scores] Attribute scores before the Talent, for "lowest" and "highest".
 * @returns {GrantTotals}
 */
export function totalGrants(grants, careerLevel, { scores = {} } = {}) {
	const totals = { unchosen: 0, forteLimits: {} };
	for (const { into, add, keys } of Object.values(GRANT_TYPES)) {
		totals[into] ??= add === "list" ? [] : add === "set" ? new Set() : keys ? {} : 0;
	}

	for (const grant of grants) {
		const config = GRANT_TYPES[grant.type];
		if (!config) continue;
		const total = totals[config.into];
		if (config.add === "list") {
			if (grant.text) total.push(grant.text);
			continue;
		}
		const amount = scaledValue({ value: grant.value ?? 0, levels: grant.levels }, careerLevel);
		if (!config.keys) {
			totals[config.into] += amount;
			continue;
		}

		let target = config.anyPool && grant.key === "any" ? "any" : grantTarget(grant);
		if (config.keys === "attribute" && !target && (grant.key === "lowest" || grant.key === "highest")) {
			target = extremeAttribute(grant.key, scores);
		}
		// A choice that brings nothing until a later Career Level can wait until then.
		if (!target) {
			if (!config.value || amount !== 0) totals.unchosen++;
		} else if (config.add === "set") total.add(target);
		else if (config.add === "best") total[target] = Math.max(total[target] ?? 0, amount);
		else total[target] = (total[target] ?? 0) + amount;
		if (config.limit && target && grant.text) (totals.forteLimits[target] ??= []).push(grant.text);
	}
	return totals;
}
