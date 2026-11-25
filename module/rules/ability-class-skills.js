/**
 * Class skills that a class ability gives, and the levels whose skill points they price.
 *
 * Skill points are spent at the prices of the class that gave them (p66), so a skill an ability makes "a Pointman
 * class skill" (Versatility, p41) or "an Advocate class skill" (By Any Means, p32) is a class skill for that class's
 * levels only, and only from the class level at which the ability or the pick came: a Soldier 1–4 / Pointman 5 pays
 * 2 points a rank for a Versatility skill with the Soldier levels' points, and 1 with the Pointman level's.
 *
 * A grant marked `everyClass` says "class skills for you" without naming a class (the Virtuoso's Field of Expertise
 * and Versatility, p87), so it counts for every class's levels, from the Career Level at which it came.
 *
 * Origin and feat grants aren't class abilities, and stay with module/rules/grants.js (Reliable, p22).
 */
import { abilityKey, abilityLevels, cellCount, splitAbilities } from "./classes.js";

/** The prefix of a class ability's rule source ref: "ability:<classId>:<abilityKey>" (feat-rules.js heldAbilities). */
const ABILITY_REF = "ability:";

/**
 * Whether a grant is a named class skill from a class ability (sourceGrants' `source`). One left to the player's
 * choice ("any") stays with the other grants, which count it as unchosen.
 * @param {object} grant
 * @returns {boolean}
 */
export const isAbilityClassSkill = (grant) => grant?.type === "classSkill" && Boolean(grant.key) && grant.key !== "any"
	&& String(grant.source ?? "").startsWith(ABILITY_REF);

/**
 * The class id and ability key in a class ability's ref. A cross-class key holds a colon of its own
 * ("advocate: by any means"), so only the first two split.
 * @param {string} ref
 * @returns {{classId: string, key: string}}
 */
function readRef(ref) {
	const rest = String(ref).slice(ABILITY_REF.length);
	const at = rest.indexOf(":");
	return at < 0 ? { classId: rest, key: "" } : { classId: rest.slice(0, at), key: rest.slice(at + 1) };
}

/**
 * The class level at which the nth pick (from 0) of an ability came: for a table entry that counts its picks
 * ("versatility (5 skills)", `slots: "cell"`, p41, p87), the first level whose count covers it; for one pick for good
 * (`"once"`, Field of Expertise, p87), the ability's first level; otherwise the nth time the ability was gained
 * (By Any Means at 4, 8, 12, 16 and 20, p32; a Cross-Class Ability at 6, 9, 12, 15 and 18, p42).
 * @param {{slots?: string}} definition
 * @param {{key: string, levels: number[]}} held From abilityLevels.
 * @param {{abilities: string}[]} table The class's table.
 * @param {number} slot
 * @returns {number} Infinity for a pick the levels held don't allow yet.
 */
function slotLevel(definition, held, table, slot) {
	const { levels } = held;
	if (slot <= 0) return levels[0];
	// A pick past what the levels held allow hasn't come yet.
	if (definition?.slots === "once") return Infinity;
	if (definition?.slots === "cell") {
		return levels.find((level) => {
			const cell = splitAbilities(table[level - 1]?.abilities).find((entry) => abilityKey(entry) === held.key);
			return cellCount(cell) > slot;
		}) ?? Infinity;
	}
	return levels[slot] ?? Infinity;
}

/**
 * Where a pick sits among an ability's picks, by slot; 0 when it can't be found.
 * @param {{ability: string, option: string}[]} picks
 * @param {string} key
 * @param {string} option
 * @returns {number}
 */
function pickSlot(picks, key, option) {
	const index = (picks ?? []).filter((entry) => entry.ability === key).findIndex((entry) => entry.option === option);
	return Math.max(0, index);
}

/**
 * When each class ability's class skill comes.
 * @param {object[]} grants From sourceGrants; only class abilities' classSkill grants count (isAbilityClassSkill).
 * @param {Record<string, {table?: object[], abilities?: object[], picks?: {ability: string, option: string}[]}>} classes
 *   deriveAgent's `input.classes`.
 * @param {{class: string}[]} advancement One entry a Career Level, the class it went to.
 * @returns {{skill: string, classId: string, classLevel: number, careerLevel: number, everyClass: boolean}[]}
 *   `classLevel` is the level of the giving class it comes at, and `careerLevel` the Career Level that was.
 */
export function abilityClassSkills(grants, classes, advancement) {
	const levelsIn = new Map();
	for (const entry of advancement ?? []) levelsIn.set(entry.class, (levelsIn.get(entry.class) ?? 0) + 1);
	/** The Career Level at which a class reached a class level. */
	const careerLevelOf = (classId, classLevel) => {
		let seen = 0;
		const index = (advancement ?? []).findIndex((entry) => entry.class === classId && ++seen === classLevel);
		return index < 0 ? Infinity : index + 1;
	};
	const found = [];
	for (const grant of grants ?? []) {
		if (!isAbilityClassSkill(grant)) continue;
		const { classId, key } = readRef(grant.source);
		const cls = classes?.[classId];
		if (!cls) continue;
		const table = cls.table ?? [];
		const held = abilityLevels(table.slice(0, levelsIn.get(classId) ?? 0));
		const definitionOf = (wanted) => (cls.abilities ?? []).find((entry) => abilityKey(entry.name) === wanted);
		// An option's grant names its option; one copy for each option chosen has the option as its key (p87).
		const option = grant.option || grant.key;
		let classLevel;
		const own = held.find((entry) => entry.key === key);
		if (own) classLevel = slotLevel(definitionOf(key), own, table, pickSlot(cls.picks, key, option));
		else {
			// A cross-class pick (By Any Means taken by a Pointman, p42): it comes with the Cross-Class Ability's pick
			// that took it, and is a class skill of the class that took it.
			const host = held.find((entry) => (definitionOf(entry.key)?.crossClass ?? []).some((cross) => cross.key === key));
			if (!host) continue;
			classLevel = slotLevel(definitionOf(host.key), host, table, pickSlot(cls.picks, host.key, key));
		}
		classLevel = Math.max(classLevel ?? 1, grant.minLevel ?? 0);
		found.push({ skill: grant.key, classId, classLevel, careerLevel: careerLevelOf(classId, classLevel), everyClass: Boolean(grant.everyClass) });
	}
	return found;
}

/**
 * The class skills class abilities give a Career Level's skill points (p66).
 * @param {ReturnType<typeof abilityClassSkills>} skills
 * @param {{careerLevel: number, classId: string, classLevel: number}} level The level whose points are spent; a level
 *   of a class not known has no classLevel, and takes only those for every class.
 * @returns {string[]}
 */
export function abilityClassSkillsAt(skills, { careerLevel, classId, classLevel = 0 }) {
	return [...new Set((skills ?? []).filter((entry) => (entry.everyClass
		? careerLevel >= entry.careerLevel
		: entry.classId === classId && classLevel >= entry.classLevel)).map((entry) => entry.skill))];
}
