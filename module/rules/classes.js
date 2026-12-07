/**
 * Classes and how their levels add up (p28–31, p61–62, p66). Pure functions
 * with no Foundry dependency. Page numbers are PDF page indexes (printed
 * page + 2).
 *
 * A character's levels are kept as an ordered list, one entry per Career
 * Level, naming the class that level went to. Order matters: the first level
 * gets maximum vitality and four times the skill points, and only the first
 * base and first expert class give their core ability.
 */

import { GEAR_CATEGORIES } from "../config.js";
import { MAX_LEVEL } from "./core-tables.js";

/**
 * What each tier of class allows (Table 1.3 notes, p29; p30, p66, p87):
 * - `maxLevel`: base classes have 20 levels, expert classes 10.
 * - `minCareerLevel`: the Career Level at which a character may first take one.
 * - `canBeFirst`: only a base class may be a character's first.
 * - `coreAbility`: the first base and first expert class give their core ability.
 * - `hasPrerequisites`: a class the character must qualify for before entering.
 * Master classes are left to a later book (p87), so theirs is a guess.
 */
export const CLASS_TIER_RULES = Object.freeze({
	base: { maxLevel: 20, minCareerLevel: 1, canBeFirst: true, coreAbility: true, hasPrerequisites: false },
	expert: { maxLevel: 10, minCareerLevel: 5, canBeFirst: false, coreAbility: true, hasPrerequisites: true },
	master: { maxLevel: 10, minCareerLevel: 10, canBeFirst: false, coreAbility: false, hasPrerequisites: true }
});

/**
 * @param {string} tier
 * @returns {typeof CLASS_TIER_RULES.base} The tier's rules; an unknown tier counts as base.
 */
export function tierRules(tier) {
	return CLASS_TIER_RULES[tier] ?? CLASS_TIER_RULES.base;
}

/** The per-level columns of a class table (p31), all of them cumulative totals at that class level. */
export const CLASS_TABLE_NUMBERS = Object.freeze(["bab", "fortitude", "reflex", "will", "defense", "initiative", "wealth"]);

/**
 * An empty class table row, as a new class starts with.
 * @returns {object}
 */
export function blankClassRow() {
	return { ...Object.fromEntries(CLASS_TABLE_NUMBERS.map((key) => [key, 0])), gear: "", abilities: "" };
}

/**
 * @param {string} tier
 * @returns {number}
 */
export function maxClassLevel(tier) {
	return tierRules(tier).maxLevel;
}

/**
 * Whether a character may take another level in a class: not past Career
 * Level 20, nor past the class's last level (p29).
 * @param {{class: string}[]} advancement
 * @param {string} classId
 * @param {string} tier
 * @returns {{allowed: boolean, reason: "careerLevel"|"classLevel"|null, max: number}}
 *   `max` is the limit that stopped it, or the class's last level.
 */
export function canGainLevel(advancement, classId, tier) {
	if (advancement.length >= MAX_LEVEL) return { allowed: false, reason: "careerLevel", max: MAX_LEVEL };
	const max = maxClassLevel(tier);
	if (advancement.filter((entry) => entry.class === classId).length >= max) return { allowed: false, reason: "classLevel", max };
	return { allowed: true, reason: null, max };
}

/**
 * Count how many levels each class has.
 * @param {{class: string}[]} advancement One entry per Career Level, in order.
 * @returns {Map<string, number>} Class id to class level.
 */
export function classLevels(advancement) {
	const levels = new Map();
	for (const { class: id } of advancement) levels.set(id, (levels.get(id) ?? 0) + 1);
	return levels;
}

/**
 * Read a gear pick code such as "3G, 2E, 1S" (p31).
 * @param {string} code
 * @returns {Record<string, number>} Picks per category letter.
 */
export function parseGearPicks(code) {
	const picks = {};
	for (const [, count, letter] of String(code ?? "").toUpperCase().matchAll(/(\d+)\s*([A-Z])/g)) {
		if (letter in GEAR_CATEGORIES) picks[letter] = (picks[letter] ?? 0) + Number(count);
	}
	return picks;
}

/**
 * Write picks back as a code, in category order.
 * @param {Record<string, number>} picks
 * @returns {string}
 */
export function formatGearPicks(picks) {
	return Object.keys(GEAR_CATEGORIES)
		.filter((letter) => picks[letter] > 0)
		.map((letter) => `${picks[letter]}${letter}`)
		.join(", ");
}

/**
 * @typedef {object} ClassTotals
 * @property {number} bab
 * @property {number} fortitude
 * @property {number} reflex
 * @property {number} will
 * @property {number} defense
 * @property {number} initiative
 * @property {number} wealth
 * @property {Record<string, number>} gear Picks per category letter.
 */

/**
 * Add up every class's table row at its class level. BAB, saves, Defense,
 * Initiative, Wealth and gear picks all simply sum across classes (p66).
 * @param {{table: object[]}[]} classes Each with its class level as `level`.
 * @returns {ClassTotals}
 */
export function classTotals(classes) {
	const totals = { ...Object.fromEntries(CLASS_TABLE_NUMBERS.map((key) => [key, 0])), gear: {} };
	for (const { table, level } of classes) {
		const row = table?.[Math.min(level, table.length) - 1];
		if (!row) continue;
		for (const key of CLASS_TABLE_NUMBERS) totals[key] += row[key] ?? 0;
		for (const [letter, count] of Object.entries(parseGearPicks(row.gear))) {
			totals.gear[letter] = (totals.gear[letter] ?? 0) + count;
		}
	}
	return totals;
}

/**
 * Vitality from one Career Level (p61). The first level takes the die's
 * maximum; every later one takes the roll. Each adds the Con modifier, and
 * never gives less than 1.
 * @param {object} level
 * @param {number} level.die       The class's vitality die, e.g. 10 for d10.
 * @param {number} level.roll      What the die rolled; 0 while not yet rolled.
 * @param {number} level.conMod
 * @param {boolean} level.first    Whether this is Career Level 1.
 * @param {number|null} [level.fixed] What a later level gives instead of the roll, as the fragile campaign
 *   quality sets (p409). The Con modifier still adds.
 * @returns {number|null} Null for a later level whose die hasn't been rolled.
 */
export function vitalityForLevel({ die, roll, conMod, first, fixed = null }) {
	if (first) return Math.max(1, die + conMod);
	if (fixed != null) return Math.max(1, fixed + conMod);
	if (!roll) return null;
	return Math.max(1, Math.min(roll, die) + conMod);
}

/** Vitality of a Career Level 0 character, who has no class yet (Table 1.3 notes, p29). */
export const LEVEL_ZERO_VITALITY = 6;

/**
 * Skill points from one Career Level (p30, p66): the class's number plus the
 * Int modifier, at least 1, and four times that at Career Level 1.
 * @param {object} level
 * @param {number} level.perLevel  The class's skill points per level, e.g. 6.
 * @param {number} level.intMod    Int modifier when the level was gained.
 * @param {boolean} level.first    Whether this is Career Level 1.
 * @returns {number}
 */
export function skillPointsForLevel({ perLevel, intMod, first }) {
	return Math.max(1, perLevel + intMod) * (first ? 4 : 1);
}

const ROMAN = Object.freeze({ I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 });

/**
 * Split a class table's abilities cell into entries, on commas outside
 * parentheses: "Fight on, fortunes of war II" gives two.
 * @param {string} cell
 * @returns {string[]}
 */
export function splitAbilities(cell) {
	// A comma inside closing quotes ends the name before it ("…I know what I'm doing," school of hard knocks, p82).
	const text = String(cell ?? "").replace(/,(["”])/g, "$1,");
	// Not inside parentheses, and not a thousands comma as in "1,000 faces".
	// Some first rows open with the gear column's dash ("— Ferocious").
	const parts = text.split(/,(?!\d)(?![^(]*\))/).map((entry) => entry.replace(/^—\s*/, "").trim()).filter(Boolean);
	const entries = [];
	for (const part of parts) {
		const joined = entries.length ? `${entries.at(-1)}, ${part}` : "";
		if (COMMA_ABILITIES.includes(joined.toLowerCase().replace(/["“”]/g, ""))) entries[entries.length - 1] = joined;
		else entries.push(part);
	}
	return entries;
}

/** Ability names with a comma in them (the Guide's, p74). */
const COMMA_ABILITIES = Object.freeze(["any time, any place"]);

/**
 * Read one table entry, such as "Fortunes of war II", "Mental leap
 * 1/session", "Ranged sneak attack +1d6" or "Portable cover (1/4 cover)".
 * @param {string} entry
 * @returns {{key: string, numeral: number}} `key` is the ability's name in
 *   lower case, without its numeral, uses, bonus or note; it matches the
 *   class's ability list. `numeral` is the legacy stage, or 0.
 */
export function readAbility(entry) {
	let text = String(entry ?? "").replace(/[‘’]/g, "'").trim();
	text = text.replace(/\s*\([^)]*\)/g, "").replace(/\s+\d+\/(session|mission|scene|round|combat)$/i, "")
		.replace(/\s+[+-]\d+(d\d+)?$/i, "").replace(/\s*×\d+$/, "").trim();
	const numeral = / ((?:I|II|III|IV|V|VI|VII|VIII|IX|X))$/.exec(text)?.[1];
	if (numeral) text = text.slice(0, -numeral.length - 1);
	// Quotes, ellipses and exclamation marks vary between the table and the prose.
	const key = text.toLowerCase().replace(/[^\p{L}\p{N}' .-]/gu, "").replace(/\s+/g, " ").trim();
	return { key, numeral: numeral ? ROMAN[numeral] : 0 };
}

/**
 * The number in a table entry's parentheses: "Versatility (4 skills)" gives 4.
 * @param {string} entry
 * @returns {number} 0 if there's none.
 */
export function cellCount(entry) {
	return Number(/\((\d+)/.exec(String(entry ?? ""))?.[1]) || 0;
}

/**
 * How many times each option was picked (an ability gained again, Fight On, p51; a cross-class pick, p42).
 * @param {string[]} [keys] The options picked.
 * @returns {Record<string, number>}
 */
export function countPicks(keys) {
	const counts = {};
	for (const key of keys ?? []) counts[key] = (counts[key] ?? 0) + 1;
	return counts;
}

/**
 * How many options an ability with options asks for: as many as its table entry's parentheses say (`slots: "cell"`,
 * Versatility's skills, p41), one for good (`"once"`, Field of Expertise's key skill, p86), or one each time it was
 * gained. None without options.
 * @param {{options?: object[], slots?: string}} ability
 * @param {number} times How many times it was gained (or picked, for a cross-class pick).
 * @param {string} [cell] Its latest table entry.
 * @returns {number}
 */
export function optionSlots(ability, times, cell = "") {
	if (!ability?.options?.length) return 0;
	if (ability.slots === "cell") return cellCount(cell);
	if (ability.slots === "once") return Math.min(1, times);
	return times;
}

/**
 * Whether an ability's picks must differ: a table entry's several choices (`slots: "cell"`), or a list the book allows
 * each entry of only once (`slots: "distinct"`: Mad Skillz, p38; Huntsman, p45). Others may repeat (Fight On, p51).
 * @param {{slots?: string}} ability
 * @returns {boolean}
 */
export const optionsDiffer = (ability) => ability?.slots === "cell" || ability?.slots === "distinct";

/**
 * The options one of an ability's picks may take: those the other picks leave open, and always its own, so a pick made
 * before the limit is kept. A cross-class pick with grades may be taken once a grade (p42).
 * @template {{key: string}} T
 * @param {{options?: T[], slots?: string, crossClass?: {key: string, grades?: number}[]}} ability
 * @param {string[]} chosen The options picked, by slot.
 * @param {number} slot
 * @returns {T[]}
 */
export function optionsForSlot(ability, chosen, slot) {
	const options = ability?.options ?? [];
	if (!optionsDiffer(ability)) return options;
	const taken = countPicks(chosen.filter((_key, index) => index !== slot));
	const allowed = (key) => ability.crossClass?.find((entry) => entry.key === key)?.grades ?? 1;
	return options.filter(({ key }) => key === chosen[slot] || (taken[key] ?? 0) < allowed(key));
}

/** Short words a title keeps in lower case unless first or last: "Fortunes of War", "One in a Million", "Fight On". */
const TITLE_SMALL_WORDS = new Set(["a", "an", "and", "at", "by", "for", "in", "of", "on", "or", "the", "to"]);

/**
 * A class ability's name with each word capitalized, as sheets show it: the
 * tables print "Fight on, fortunes of war II". Short words stay lower case
 * unless first or last ("Fortunes of War II", "Fight On"). A bracketed note and a
 * "1/session" stay as they are: "Portable Cover (1/4 cover)".
 * @param {string} entry
 * @returns {string}
 */
export function abilityTitle(entry) {
	const text = String(entry ?? "");
	// The first word and the last are found once: the last is followed by nothing but a stage numeral, uses or a
	// bracketed note, so those are blanked out first.
	const blank = (match) => " ".repeat(match.length);
	const plain = text.replace(/\([^)]*\)/g, blank).replace(/\d+\/\p{L}+/gu, blank).replace(/\b[IVX]+\b/g, blank);
	const first = text.search(/\p{L}/u);
	const last = Math.max(-1, ...[...plain.matchAll(/\p{L}/gu)].map((match) => match.index));
	return text.replace(/\([^)]*\)|[^()]+/g, (part, at) => (part.startsWith("(")
		? part
		: part.replace(/(^|[\s\-–])([“"'‘’]*)(\p{Ll})(\p{L}*)/gu, (match, before, quote, letter, rest, offset) => {
			const start = at + offset + before.length;
			const inside = start > first && start + quote.length + 1 + rest.length <= last;
			const small = inside && before.trim() === "" && !quote && TITLE_SMALL_WORDS.has(letter + rest);
			return small ? match : `${before}${quote}${letter.toUpperCase()}${rest}`;
		})));
}

/**
 * A class table's abilities cell with each ability's name capitalized.
 * @param {string} cell
 * @param {(key: string) => boolean} [keep] Which abilities to list, by key (givesAbility).
 * @returns {string}
 */
export function abilityTitles(cell, keep = () => true) {
	return splitAbilities(cell).filter((entry) => keep(abilityKey(entry))).map(abilityTitle).join(", ");
}

/**
 * Which of a class's abilities a holder has from it: all but its core ability, which comes only with the first base
 * class and the first expert class taken (p30; M209).
 * @param {string} coreAbility The class's core ability's name, if it has one.
 * @param {boolean} core Whether the holder has the class's core ability.
 * @returns {(key: string) => boolean} By abilityKey.
 */
export function givesAbility(coreAbility, core) {
	const coreKey = abilityKey(coreAbility ?? "");
	return (key) => core || !coreKey || key !== coreKey;
}

/**
 * @param {string} entry
 * @returns {string} The key an ability's description is filed under.
 */
export function abilityKey(entry) {
	return readAbility(entry).key;
}

/**
 * The abilities a class table names, once each in the order first gained:
 * the key, the latest stage's text, and the class levels that name it (p31).
 * @param {{abilities: string}[]} rows The table from class level 1.
 * @returns {{key: string, text: string, levels: number[]}[]}
 */
export function abilityLevels(rows) {
	const found = new Map();
	rows.forEach((row, index) => {
		for (const text of splitAbilities(row?.abilities)) {
			const key = abilityKey(text);
			if (!key) continue;
			const ability = found.get(key) ?? { key, text, levels: [] };
			ability.text = text;
			ability.levels.push(index + 1);
			found.set(key, ability);
		}
	});
	return [...found.values()];
}

/**
 * The lowest class level any class gains each ability at, which is what the
 * NPC class ability quality costs (p448).
 * @param {{system: {table: {abilities: string}[]}}[]} classes Class items or their sources.
 * @returns {Map<string, number>} By ability key.
 */
export function classAbilityLevels(classes) {
	const lowest = new Map();
	for (const cls of classes) {
		for (const { key, levels } of abilityLevels(cls.system?.table ?? [])) {
			lowest.set(key, Math.min(lowest.get(key) ?? Infinity, levels[0]));
		}
	}
	return lowest;
}

/**
 * Legacy abilities (p31): abilities with a Roman numeral that more than one
 * class grants. The numerals gained from each class add together, up to the
 * highest numeral any of the character's classes offers.
 *
 * A cross-class pick (p42–43; M112) comes in as a source named for the class it emulates, its table only the pick's
 * entry at the class level it counts at (module/rules/cross-class.js crossClassLegacy). Sources of one name count as one
 * class, the highest numeral of them: real levels in the emulated class take over once they give as much, and never
 * add to the pick (p42).
 * @param {{name: string, level: number, table: {abilities: string}[]}[]} classes
 *   Each class the character has levels in, with its whole table, and the cross-class picks.
 * @returns {Record<string, {stage: number, cap: number, classes: string[]}>} By ability key.
 */
export function legacyAbilities(classes) {
	const legacy = {};
	const byName = new Map();
	for (const { name, level, table } of classes) {
		if (!(level > 0)) continue;
		const gained = byName.get(name) ?? byName.set(name, {}).get(name);
		(table ?? []).forEach((row, index) => {
			for (const entry of splitAbilities(row?.abilities)) {
				const { key, numeral } = readAbility(entry);
				if (!numeral) continue;
				legacy[key] ??= { stage: 0, cap: 0, classes: [] };
				legacy[key].cap = Math.max(legacy[key].cap, numeral);
				if (index < level) gained[key] = Math.max(gained[key] ?? 0, numeral);
			}
		});
	}
	for (const [name, gained] of byName) {
		for (const [key, numeral] of Object.entries(gained)) {
			legacy[key].stage += numeral;
			legacy[key].classes.push(name);
		}
	}
	for (const [key, entry] of Object.entries(legacy)) {
		if (!entry.stage) delete legacy[key];
		else entry.stage = Math.min(entry.stage, entry.cap);
	}
	return legacy;
}

/**
 * @typedef {object} DoubledDice
 * @property {string[]} abilities   The keys of the abilities that give them.
 * @property {boolean} attack       Attack checks.
 * @property {string[]} attributes  Skill checks with these key attributes.
 * @property {string[]} checks      Skill checks by key, or "skill.check" for one skill's.
 * @property {string[]} [damage]    Damage rolls with these attack kinds, or "improvised" (Ferocious, p67).
 * @property {boolean} [firstRound] Every roll in a combat's surprise or first round (Shoot First, p71).
 */

/**
 * Whether a roll gets doubled action dice (p65). Two abilities that apply
 * still give only 2 dice a die.
 * @param {DoubledDice|null|undefined} doubled
 * @param {object} roll
 * @param {boolean} [roll.attack=false]
 * @param {string} [roll.attribute]
 * @param {string} [roll.skill]
 * @param {string|null} [roll.check]
 * @param {string|null} [roll.damage] A damage roll's attack kind, or "improvised".
 * @param {boolean} [roll.firstRound=false] Rolled in a combat's surprise or first round.
 * @returns {boolean}
 */
export function doublesDice(doubled, { attack = false, attribute, skill, check, damage = null, firstRound = false } = {}) {
	if (!doubled) return false;
	if (firstRound && doubled.firstRound) return true;
	if (damage) return (doubled.damage ?? []).includes(damage);
	if (attack) return doubled.attack;
	if (attribute && doubled.attributes.includes(attribute)) return true;
	return Boolean(check) && (doubled.checks.includes(check) || doubled.checks.includes(`${skill}.${check}`));
}

/**
 * Which classes give their core ability: only the first base class and the
 * first expert class the character took (p30).
 * @param {{class: string}[]} advancement
 * @param {(id: string) => string|undefined} tierOf Looks up a class's tier.
 * @returns {Set<string>} Class ids.
 */
export function coreAbilityClasses(advancement, tierOf) {
	const firsts = new Map();
	for (const { class: id } of advancement) {
		const tier = tierOf(id);
		if (tier && tierRules(tier).coreAbility && !firsts.has(tier)) firsts.set(tier, id);
	}
	return new Set(firsts.values());
}
