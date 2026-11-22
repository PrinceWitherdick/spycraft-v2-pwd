/**
 * The numbers agents and NPCs work out the same way: temporary attribute
 * changes, Defense, saves, Initiative, skill bonuses, and what an actor
 * brings to combat. `deriveAgent` and `deriveNpc` both build on these, so a
 * rule changed here reaches both. Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { ATTRIBUTES, SAVES } from "../config.js";
import { temporaryLoss } from "./attribute-damage.js";
import { TABLE_OF_OUCH, limbsLost } from "./damage.js";

/** Defense starts at 10 (p62). */
export const BASE_DEFENSE = 10;

/** The Speed a broken or maimed leg costs, in feet (Table 5.5, p334). */
export const LEG_INJURY_SPEED = 20;

/**
 * The Speed a character's broken or maimed legs cost them while they heal (Table 5.5, p334): 20 ft. for each.
 * @param {{key: string, limb?: string}[]|null|undefined} injuries
 * @returns {number} Feet to take off, 0 or more.
 */
export const injurySpeed = (injuries) => LEG_INJURY_SPEED * limbsLost(injuries, "leg");

/**
 * What conditions (p342–344), critical injuries still healing (Table 5.5,
 * p334) and temporary attribute damage (p19) do to each attribute score for now.
 * @param {import("./conditions.js").ConditionModifiers} conditions
 * @param {{key: string, attribute?: string}[]} [injuries]
 * @param {Record<string, {temporary?: number}>} [damage] Attribute damage (module/rules/attribute-damage.js).
 * @returns {Record<string, number>}
 */
export function temporaryAttributes(conditions, injuries = [], damage = {}) {
	const lost = temporaryLoss(damage);
	const changes = Object.fromEntries(ATTRIBUTES.map((key) => [key, (conditions?.attributes?.[key] ?? 0) - lost[key]]));
	for (const injury of injuries) {
		const rule = TABLE_OF_OUCH.find((row) => row.key === injury.key)?.attribute;
		if (rule && rule.from.includes(injury.attribute)) changes[injury.attribute] += rule.value;
	}
	return changes;
}

/**
 * Defense and its parts (p62, p331). A vulnerable character loses a positive
 * Dex bonus and every dodge bonus (p344); the defensive stances give dodge
 * bonuses (p359, p363), which `dodge` keeps apart for attacks that ignore them.
 * @param {object} input
 * @param {number} input.classBonus
 * @param {number} input.dexMod
 * @param {number} input.origin
 * @param {number} input.armor
 * @param {import("./conditions.js").ConditionModifiers} input.conditions
 * @param {number} [input.size=0]  The Size modifier (Table 5.13).
 * @param {number} [input.base=BASE_DEFENSE]
 * @param {boolean} [input.keepDex=false] The Dex bonus stays though vulnerable (Uncanny Dodge while only flat-footed, p86).
 * @param {boolean} [input.loseDex=false] The Dex bonus goes though not vulnerable: off-balance, climbing or swimming
 *   without the ranks (p108, p115, p120). Dodge bonuses stay.
 * @param {number} [input.dodge=0] Dodge bonuses from feats and abilities (Combat Expertise p174, Dueling Supremacy p180,
 *   Equilibrium Basics and Supremacy p196): joined with the stances' and lost with them when vulnerable.
 * @returns {{base: number, class: number, mod: number, origin: number, armor: number, size: number, dodge: number, conditions: number, total: number}}
 */
export function defenseParts({ classBonus, dexMod, origin = 0, armor = 0, conditions, size = 0, base = BASE_DEFENSE, keepDex = false, loseDex = false, dodge: ruleDodge = 0 }) {
	const vulnerable = conditions?.vulnerable ?? false;
	const dodge = vulnerable ? 0 : (conditions?.dodge ?? 0) + (Number(ruleDodge) || 0);
	// Uncanny Dodge keeps the Dex bonus while flat-footed (p86): the caller says when that's all that's wrong.
	const lostDex = ((vulnerable && !keepDex) || loseDex) && dexMod > 0 ? -dexMod : 0;
	// An action die's +2 isn't a dodge bonus, so being vulnerable leaves it (p64).
	const boost = conditions?.defense ?? 0;
	return {
		base, class: classBonus, mod: dexMod, origin, armor, size, dodge, conditions: lostDex + dodge + boost,
		total: base + classBonus + dexMod + origin + armor + size + lostDex + dodge + boost
	};
}

/**
 * The three saves and their parts (p349): the base, the key attribute's
 * modifier, origin bonuses, armor (the check penalty on Reflex, p225) and
 * conditions.
 * @param {object} input
 * @param {Record<string, number>} input.base        By save key.
 * @param {(attribute: string) => number} input.mod
 * @param {(target: string) => number} input.insight
 * @param {import("./conditions.js").ConditionModifiers} input.conditions
 * @param {Record<string, number>} [input.armor]     By save key.
 * @returns {Record<string, {base: number, mod: number, insight: number, armor: number, conditions: number, total: number}>}
 */
export function saveParts({ base, mod, insight, conditions, armor = {} }) {
	return Object.fromEntries(Object.entries(SAVES).map(([key, attribute]) => {
		const parts = {
			base: base[key] ?? 0, mod: mod(attribute), insight: insight(key), armor: armor[key] ?? 0,
			conditions: conditions.save + (conditions.saves[key] ?? 0)
		};
		return [key, { ...parts, total: parts.base + parts.mod + parts.insight + parts.armor + parts.conditions }];
	}));
}

/**
 * Initiative and its parts (p325): the base, Dex, origin bonuses and conditions.
 * @param {object} input
 * @param {number} input.base
 * @param {number} input.dexMod
 * @param {number} input.insight
 * @param {import("./conditions.js").ConditionModifiers} input.conditions
 * @returns {{base: number, mod: number, insight: number, conditions: number, total: number}}
 */
export function initiativeParts({ base, dexMod, insight, conditions }) {
	return { base, mod: dexMod, insight, conditions: conditions.initiative, total: base + dexMod + insight + conditions.initiative };
}

/**
 * A skill's total bonus with each of its key attributes (p94).
 * @param {object} input
 * @param {string[]} input.attributes The skill's key attributes.
 * @param {number} input.flat         Ranks and every bonus that doesn't depend on the attribute.
 * @param {(attribute: string) => number} input.mod
 * @param {import("./conditions.js").ConditionModifiers} input.conditions
 * @returns {{attribute: string, total: number}[]}
 */
export function skillBonuses({ attributes, flat, mod, conditions }) {
	return attributes.map((attribute) => ({
		attribute,
		total: flat + mod(attribute) + conditions.skill + (conditions.skillAttributes[attribute] ?? 0)
	}));
}

/**
 * @typedef {object} CombatProfile  What an actor brings to an attack or a hit, the same for every actor type.
 * @property {number} baseAttack     BAB for an agent, the stat block's Attack for an NPC.
 * @property {number} sizeModifier   Table 5.13's combat modifier.
 * @property {{melee: number, ranged: number}} dr  DR from armor and other gear, which a Called Shot ignores (p357).
 * @property {number} naturalDr      DR of the character's own, such as an NPC's damage reduction quality (p449).
 * @property {Record<string, number|"all">} resistances By table code or damage type.
 * @property {string} armorType      The worn armor's type, P, M or F, or "".
 * @property {boolean} helmet        A helmet is worn.
 */

/**
 * An actor's combat profile. Anything not given is none.
 * @param {Partial<CombatProfile>} [input]
 * @returns {CombatProfile}
 */
export function combatProfile({
	baseAttack = 0, sizeModifier = 0, dr = { melee: 0, ranged: 0 }, naturalDr = 0, resistances = {}, armorType = "", helmet = false,
	calledShotDr = { melee: 0, ranged: 0 }
} = {}) {
	// `calledShotDr`: worn gear whose DR counts only against attacks at the eyes or head, which a Called Shot meets in place of
	// the rest (tactical glasses, p235, p287; M137).
	return { baseAttack, sizeModifier, dr, naturalDr, resistances, armorType, helmet, calledShotDr };
}
