/**
 * The Pointman's and Schemer's cross-class abilities (p42, p81): base class abilities picked from a list, each
 * counted at the lowest class level that grants it in the class emulated. Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 *
 * Their data is copied from the classes emulated into the Cross-Class Ability's `crossClass` entries
 * (scripts/cross-class.js writes them; tests/rules/feats/m72-cross-class.test.js checks they're current), so an
 * agent needs no levels in those classes: module/rules/feat-rules.js heldAbilities makes a rule source of each pick.
 */

import { abilityKey, abilityLevels, countPicks, optionSlots, readAbility } from "./classes.js";

/**
 * The list (p42): each class, the ability's name as its class lists it, and the table entry the pick counts as,
 * with the grade the list gives (Trap Door 1/session, Rough Living +1, Sneak Attack 1 die). `grades` is how many
 * times it may be picked ("×1, ×2"). The list's "driving school" is the Wheelman's Crash Course, which it was
 * called before print (2 Drive focuses or a Chase feat, p53).
 */
export const CROSS_CLASS_LIST = Object.freeze([
	{ className: "Advocate", name: "Absolute Certainty", cell: "Absolute certainty" },
	{ className: "Advocate", name: "Behind the Scenes", cell: "Behind the scenes I" },
	{ className: "Advocate", name: "Networks", cell: "Networks" },
	{ className: "Advocate", name: "By Any Means", cell: "By any means" },
	{ className: "Explorer", name: "All Over the World", cell: "All over the world" },
	{ className: "Explorer", name: "Bookworm", cell: "Bookworm I" },
	{ className: "Explorer", name: "Bonus Feat", cell: "Bonus feat" },
	{ className: "Explorer", name: "Uncanny Dodge", cell: "Uncanny dodge I" },
	{ className: "Faceman", name: "1,000 Faces", cell: "1,000 faces" },
	{ className: "Faceman", name: "Cold Read", cell: "Cold read 1/session" },
	{ className: "Faceman", name: "Quick Change", cell: "Quick change 2/session" },
	{ className: "Faceman", name: "Masks", cell: "Masks" },
	{ className: "Hacker", name: "'L337", cell: "'L337" },
	{ className: "Hacker", name: "Master Key", cell: "Master key I" },
	{ className: "Hacker", name: "Trap Door", cell: "Trap door 1/session" },
	{ className: "Hacker", name: "Bonus Feat", cell: "Bonus feat" },
	{ className: "Intruder", name: "Gear Prep", cell: "Gear prep" },
	{ className: "Intruder", name: "Evasion", cell: "Evasion I" },
	{ className: "Intruder", name: "Bonus Feat", cell: "Bonus feat" },
	{ className: "Intruder", name: "Uncanny Dodge", cell: "Uncanny dodge I" },
	{ className: "Scientist", name: "Intense Study", cell: "Intense study", grades: 2 },
	{ className: "Scientist", name: "Ph.D.", cell: "Ph.D. (1 skill)" },
	{ className: "Scientist", name: "Bright Idea", cell: "Bright idea 1/session" },
	{ className: "Scout", name: "Stalker", cell: "Stalker" },
	{ className: "Scout", name: "Rough Living", cell: "Rough living +1" },
	{ className: "Scout", name: "Bonus Feat", cell: "Bonus feat" },
	{ className: "Scout", name: "Sneak Attack", cell: "Sneak attack +1d6" },
	{ className: "Sleuth", name: "Human Nature", cell: "Human nature" },
	{ className: "Sleuth", name: "Sources", cell: "Sources I" },
	{ className: "Sleuth", name: "Little Details", cell: "Little details 1/session" },
	{ className: "Sleuth", name: "Bonus Feat", cell: "Bonus feat" },
	{ className: "Snoop", name: "Flawless Search", cell: "Flawless search" },
	{ className: "Snoop", name: "Intuition", cell: "Intuition I" },
	{ className: "Snoop", name: "Intercept Communication", cell: "Intercept communication 1/session" },
	{ className: "Snoop", name: "Bonus Feat", cell: "Bonus feat" },
	{ className: "Soldier", name: "Fight On", cell: "Fight on", grades: 2 },
	{ className: "Soldier", name: "Fortunes of War", cell: "Fortunes of war I" },
	{ className: "Soldier", name: "Armor Use", cell: "Armor use I" },
	{ className: "Wheelman", name: "Custom Ride", cell: "Custom ride" },
	{ className: "Wheelman", name: "Manual Adjustment", cell: "Manual adjustment I" },
	{ className: "Wheelman", name: "Crash Course", cell: "Crash course", label: "Driving School (Crash Course)" },
	{ className: "Wheelman", name: "Vehicle Familiarity", cell: "Vehicle familiarity I" }
]);

/**
 * A cross-class pick's option key: the class and the ability, e.g. "advocate: by any means". Free of dots, so it
 * may stand in a form field's name.
 * @param {string} className
 * @param {string} name The ability's name.
 * @returns {string}
 */
export const crossClassKey = (className, name) => `${String(className).toLowerCase()}: ${abilityKey(name).replace(/\./g, "")}`;

/**
 * The Cross-Class Ability's entries, from the classes emulated: each pick's option key and label, the class
 * level it counts at (the lowest the class gains it at, p42), the table entry it counts as, how many times it may
 * be picked, and the ability's own rule data.
 * @param {{name: string, system: {table: {abilities: string}[], abilities: object[]}}[]} classes The class documents.
 * @returns {object[]}
 * @throws {Error} When a class or ability on the list is missing.
 */
export function buildCrossClass(classes) {
	return CROSS_CLASS_LIST.map(({ className, name, cell, grades = 1, label }) => {
		const doc = classes.find((entry) => entry.name === className);
		const key = abilityKey(name);
		const ability = doc?.system.abilities.find((entry) => abilityKey(entry.name) === key);
		const level = abilityLevels(doc?.system.table ?? []).find((entry) => entry.key === key)?.levels[0];
		if (!ability || !level) throw new Error(`Cross-class ability not found: ${className} ${name}`);
		return {
			key: crossClassKey(className, name),
			label: `${className}: ${label ?? ability.name}`,
			className,
			name: ability.name,
			cell,
			level,
			grades,
			grants: ability.grants ?? [],
			rules: ability.rules ?? [],
			options: ability.options ?? [],
			slots: ability.slots ?? "",
			// An option that picks "your <class> class skills" (Masks' Skill Mastery, p37) picks the emulated class's,
			// not the Pointman's or Schemer's (p42; F-199).
			...((ability.options ?? []).some((option) => option.picks?.kind === "classSkill") ? { classSkills: [...(doc.system.classSkills ?? [])] } : {})
		};
	});
}

/**
 * The options the Cross-Class Ability offers, from its entries.
 * @param {object[]} entries buildCrossClass's.
 * @returns {{key: string, label: string}[]}
 */
export const crossClassOptions = (entries) => (entries ?? []).map(({ key, label }) => ({ key, label }));

/**
 * How many of a cross-class pick's own options it asks for (By Any Means' skill, Ph.D.'s 1 skill, Fight On's
 * choice each time it's picked): none for an ability without options.
 * @param {object} entry One of buildCrossClass's.
 * @param {number} times How many times it was picked.
 * @returns {number}
 */
export const crossClassSlots = (entry, times) => optionSlots(entry, times, entry?.cell);

/** The ability on the Pointman and the Schemer that picks cross-class abilities (p42, p81). */
export const CROSS_CLASS_ABILITY = "cross-class ability";

/**
 * A class document with its Cross-Class Ability's options and entries brought up to date from the classes it
 * emulates, its rules version raised; null when it has none, or it's current.
 * @param {object} doc A class document, as packs/src holds it.
 * @param {object[]} classes Every class document.
 * @returns {object|null}
 */
export function crossClassUpdate(doc, classes) {
	const index = (doc.system?.abilities ?? []).findIndex((ability) => abilityKey(ability.name) === CROSS_CLASS_ABILITY);
	if (doc.type !== "class" || index < 0) return null;
	const entries = buildCrossClass(classes);
	const current = doc.system.abilities[index];
	const wanted = {
		...current,
		// The picks themselves are rules now; what's left is the GC's.
		rules: (current.rules ?? []).filter((rule) => rule.id !== "note"),
		options: crossClassOptions(entries),
		crossClass: entries
	};
	if (JSON.stringify(wanted) === JSON.stringify(current)) return null;
	const updated = structuredClone(doc);
	updated.system.abilities[index] = wanted;
	updated.system.rulesVersion = (updated.system.rulesVersion ?? 0) + 1;
	return updated;
}

/**
 * What's wrong with a character's cross-class picks (p42): one picked more times than its grades allow, and one
 * the character already has from the class it emulates, which needs another pick in its place.
 * @param {object[]} entries buildCrossClass's, as the Cross-Class Ability holds them.
 * @param {string[]} chosen The option keys picked, once each time.
 * @param {Set<string>} native Option keys of the abilities the character holds from those classes' own levels.
 * @returns {{repeated: string[], held: string[]}} The picks' labels.
 */
export function crossClassProblems(entries, chosen, native) {
	const repeated = [];
	const held = [];
	for (const [key, count] of Object.entries(countPicks(chosen))) {
		const entry = (entries ?? []).find((item) => item.key === key);
		if (!entry) continue;
		if (count > (entry.grades ?? 1)) repeated.push(entry.label);
		if (native?.has(key)) held.push(entry.label);
	}
	return { repeated, held };
}

/**
 * The cross-class picks of legacy abilities, as legacyAbilities' sources (p31, p42–43; M112): each named for the class
 * it emulates, at the class level it counts at, its table that one entry. Its numeral adds to the same ability from the
 * character's other classes, and real levels in the emulated class take over once they give as much. A pick held
 * already from the emulated class's own levels brings nothing (p42).
 * @param {{level: number, abilities: {key: string}[], definitions: object[], picks: {ability: string, option: string}[]}[]} classes
 *   Each class with its abilities reached (abilityLevels), its ability list and its picks.
 * @param {Set<string>} [native] Cross-class keys of the abilities held from classes' own levels.
 * @returns {{name: string, level: number, table: {abilities: string}[], key: string, ability: string}[]}
 *   `key` is the pick's option key, `ability` the ability's key.
 */
export function crossClassLegacy(classes, native = new Set()) {
	const sources = [];
	for (const cls of classes ?? []) {
		if (!(cls.level > 0) || !cls.abilities?.some((ability) => ability.key === CROSS_CLASS_ABILITY)) continue;
		const definition = (cls.definitions ?? []).find((ability) => abilityKey(ability.name) === CROSS_CLASS_ABILITY);
		const chosen = new Set((cls.picks ?? []).filter((pick) => pick.ability === CROSS_CLASS_ABILITY).map((pick) => pick.option));
		for (const entry of definition?.crossClass ?? []) {
			if (!chosen.has(entry.key) || native.has(entry.key) || !readAbility(entry.cell).numeral) continue;
			const table = Array.from({ length: entry.level }, (_, index) => ({ abilities: index === entry.level - 1 ? entry.cell : "" }));
			sources.push({ name: entry.className, level: entry.level, table, key: entry.key, ability: abilityKey(entry.name) });
		}
	}
	return sources;
}

/**
 * The cross-class picks whose legacy ability is held already (p31; M112): from a class's own levels, or from an earlier
 * pick. Their numeral counts in that ability's stage (legacyAbilities), so they aren't a rule source of their own.
 * @param {ReturnType<typeof crossClassLegacy>} picks
 * @param {Iterable<string>} held The ability keys held from classes' own levels.
 * @returns {Set<string>} The picks' option keys.
 */
export function foldedCrossClass(picks, held) {
	const sourced = new Set(held);
	const folded = new Set();
	for (const pick of picks ?? []) {
		if (sourced.has(pick.ability)) folded.add(pick.key);
		sourced.add(pick.ability);
	}
	return folded;
}
