/**
 * Prerequisites for feats (p173) and expert classes (p66), written as a short
 * comma-separated list in the book's own shorthand, e.g.
 * "BAB +6, Tactics 4, Cleave Basics". Compendium entries store that text;
 * `parsePrerequisites` turns it into records and `checkPrerequisites` tests
 * them against an agent. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 *
 * The terms:
 * - `Str 13`: an attribute score, by abbreviation or full name.
 * - `BAB +3`: base attack bonus. `BDB +2`: base Defense bonus (the class
 *   tables' Defense total).
 * - `Career Level 6`, or `Career Level 1 only` for a feat that must be taken
 *   at creation.
 * - `Tactics 4`: skill ranks. `Science (Genetics) 3` also needs that focus.
 * - `Any skill 6`: that many ranks in some skill, whichever (the Virtuoso's key skill, which may be any skill with
 *   6 ranks and is picked only once the class is entered, p86–87).
 * - `Drive focus (air)`: a focus, here any air vehicle one.
 * - `Proficiency (Exotic Edged)`: a weapon proficiency.
 * - `Lifestyle 3`: the Wealth statistic (p217).
 * - `2 Unarmed Combat feats`: feats from a tree, not counting the one being
 *   checked.
 * - `Sneak Attack 3`: dice of sneak attack damage, which the sheet can't
 *   count yet.
 * - Anything else names a feat. `Grand Skill Mastery (any)` matches any feat
 *   of that name whatever its parenthetical.
 * - `Martial Arts (same)`: that feat, with the same option chosen as the feat
 *   being checked (Master's Art, p189; the Skill Mastery feats, p201–202).
 * - `the chosen Basic Skill feat`: the feat of that tree the feat being
 *   checked chose, its option being the feat's name ("private-eye" for
 *   Private Eye; Advanced Skill Mastery, False Start, p201–202).
 * - `A or B` is met by either.
 *
 * The last two read the checked feat's option from the facts' `choice`. With
 * none yet, as for a feat not yet taken, they're met by any feat of that name
 * or tree.
 */

import { ATTRIBUTES, DRIVE_FOCUS_KINDS, FEAT_TREES, PROFICIENCIES, SKILLS } from "../config.js";

/** "senseMotive" to "sense motive". */
export const words = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase();

/** Each attribute's full name, lower case. */
export const ATTRIBUTE_NAMES = Object.freeze({
	str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma"
});

/** Lower-case name to key, for skills, proficiencies and trees. */
const lookup = (keys, extra = {}) => Object.fromEntries([...keys.map((key) => [words(key), key]), ...Object.entries(extra)]);
/** Skill names, lower case, to keys: "sense motive" to "senseMotive". */
export const SKILL_KEYS = lookup(Object.keys(SKILLS));
const PROFICIENCY_KEYS = lookup(PROFICIENCIES, { "exotic (blunt)": "exoticBlunt", "exotic (edged)": "exoticEdged", "exotic (hurled)": "exoticHurled", indirect: "indirectFire" });
const TREE_KEYS = lookup(FEAT_TREES);
const ATTRIBUTE_KEYS = Object.fromEntries([
	...ATTRIBUTES.map((key) => [key, key]),
	...Object.entries(ATTRIBUTE_NAMES).map(([key, name]) => [name, key])
]);

/** A parenthetical that matches any other. */
const ANY = "(any)";
/** A parenthetical asking for the same option as the feat being checked. */
const SAME = "(same)";

/**
 * A feat's name as its option key: "Private Eye" to "private-eye", as the
 * Skill Mastery feats name the Basic Skill feat they build on (p201).
 * @param {string} name
 * @returns {string}
 */
export const optionKeyOf = (name) => String(name ?? "").toLowerCase().replace(/[‘’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Read one term (no "or").
 * @param {string} text
 * @returns {object}
 */
function parseTerm(text) {
	let match;
	const lower = text.toLowerCase();
	if ((match = /^([a-z]+) (\d+)$/.exec(lower)) && match[1] in ATTRIBUTE_KEYS) {
		return { type: "attribute", key: ATTRIBUTE_KEYS[match[1]], value: Number(match[2]), text };
	}
	if ((match = /^bab \+?(\d+)$/.exec(lower))) return { type: "bab", value: Number(match[1]), text };
	if ((match = /^bdb \+?(\d+)$/.exec(lower))) return { type: "defense", value: Number(match[1]), text };
	if ((match = /^career level (\d+)( only)?$/.exec(lower))) {
		return { type: "careerLevel", value: Number(match[1]), only: Boolean(match[2]), text };
	}
	if ((match = /^lifestyle (\d+)$/.exec(lower))) return { type: "lifestyle", value: Number(match[1]), text };
	if ((match = /^sneak attack (\d+)$/.exec(lower))) return { type: "sneakAttack", value: Number(match[1]), text };
	if ((match = /^proficiency \((.+)\)$/.exec(lower)) && match[1] in PROFICIENCY_KEYS) {
		return { type: "proficiency", key: PROFICIENCY_KEYS[match[1]], text };
	}
	if ((match = /^any skill (\d+)$/.exec(lower))) return { type: "anySkill", value: Number(match[1]), text };
	if ((match = /^([a-z ]+) focus \((.+)\)$/.exec(lower)) && match[1] in SKILL_KEYS) {
		return { type: "focus", key: SKILL_KEYS[match[1]], value: text.slice(-match[2].length - 1, -1), text };
	}
	if ((match = /^([a-z ]+?)(?: \((.+)\))? (\d+)$/.exec(lower)) && match[1] in SKILL_KEYS) {
		const focus = match[2] ? text.slice(text.indexOf("(") + 1, text.lastIndexOf(")")) : "";
		return { type: "skill", key: SKILL_KEYS[match[1]], value: Number(match[3]), ...(focus ? { focus } : {}), text };
	}
	if ((match = /^(\d+) ([a-z ]+?) feats?$/.exec(lower)) && match[2] in TREE_KEYS) {
		return { type: "featCount", key: TREE_KEYS[match[2]], value: Number(match[1]), text };
	}
	if ((match = /^the chosen ([a-z ]+?) feat$/.exec(lower)) && match[1] in TREE_KEYS) {
		return { type: "chosenFeat", key: TREE_KEYS[match[1]], text };
	}
	if (lower.endsWith(` ${SAME}`)) return { type: "feat", name: text.slice(0, -SAME.length - 1), same: true, text };
	// "Extra Gear (Electronics)" also names a feat and the option held with it.
	const named = /^(.*\S)\s*\(([^)]+)\)$/.exec(text);
	const held = named && ![ANY, SAME].includes(`(${named[2].toLowerCase()})`) ? { base: named[1], option: optionKeyOf(named[2]) } : {};
	return { type: "feat", name: text, ...held, text };
}

/**
 * Read a prerequisite list.
 * @param {string} text e.g. "BAB +12, Rolling Basics, Rolling Moves"
 * @returns {object[]} One record per comma-separated term; "A or B" becomes
 *   `{type: "any", options: [A, B]}`.
 */
export function parsePrerequisites(text) {
	return String(text ?? "")
		.split(",")
		.map((term) => term.trim().replace(/\s+/g, " "))
		.filter(Boolean)
		.map((term) => {
			const options = term.split(/ or (?![^(]*\))/).map((option) => parseTerm(option.trim()));
			// "All or Nothing" is one feat: only a split that finds some other kind of term is a choice.
			if (options.length < 2 || options.every((option) => option.type === "feat")) return parseTerm(term);
			return { type: "any", options, text: term };
		});
}

/** Feat names compare without case or curly quotes. */
export const featKey = (name) => String(name).toLowerCase().replace(/[‘’]/g, "'").trim();

/**
 * Whether an owned feat satisfies a named one: the same name, or for "Name
 * (any)", any feat called Name, bare or with some parenthetical. A feat held
 * keeps its option apart from its name, so it's usually bare.
 * @param {string} wanted
 * @param {string} owned
 * @returns {boolean}
 */
export function featMatches(wanted, owned) {
	const want = featKey(wanted);
	const have = featKey(owned);
	if (want.endsWith(` ${ANY}`)) {
		const bare = want.slice(0, -ANY.length - 1);
		return have === bare || have.startsWith(`${bare} (`);
	}
	return want === have;
}

/**
 * Whether a feat held satisfies a named one, option and all. A held feat keeps
 * its option apart from its name, so "Extra Gear (Electronics)" is met by Extra
 * Gear with Electronics chosen (Electronic Warrior, p199), as well as by a feat
 * that carries the option in its name.
 * @param {{name: string, base?: string, option?: string}} term From parseTerm.
 * @param {{name: string, choice?: string}} feat
 * @returns {boolean}
 */
function featHeld(term, feat) {
	if (featMatches(term.name, feat.name)) return true;
	return Boolean(term.option && feat.choice) && featMatches(term.base, feat.name) && optionKeyOf(feat.choice) === term.option;
}

/**
 * @typedef {object} PrerequisiteFacts
 * @property {Record<string, number>} attributes          Scores by key.
 * @property {number} bab
 * @property {number} defense                             Base Defense bonus from classes.
 * @property {number} careerLevel
 * @property {Record<string, {ranks: number, focuses?: string[]}>} skills
 * @property {Iterable<string>} proficiencies
 * @property {number} lifestyle
 * @property {number} [sneakAttack]                    Sneak attack dice the feats and class abilities give.
 * @property {number|null} [takenAt]                   The Career Level the feat being checked was (or is being) taken
 *                                                     at, 0 as the agent was made; null when it isn't known.
 * @property {{name: string, tree: string, choice?: string}[]} feats Feats that count, without the one being checked.
 * @property {string} [choice]                         The option the feat being checked has chosen, for `(same)` and
 *                                                     `the chosen … feat`.
 */

/**
 * Test one record.
 * @param {object} term
 * @param {PrerequisiteFacts} facts
 * @returns {boolean|null} Null when the sheet can't tell.
 */
function checkTerm(term, facts) {
	switch (term.type) {
		case "attribute": return (facts.attributes?.[term.key] ?? 0) >= term.value;
		case "bab": return (facts.bab ?? 0) >= term.value;
		case "defense": return (facts.defense ?? 0) >= term.value;
		// A feat for Career Level 1 only goes by the level it was taken at (p192, p210; F-134); with that unknown, one held
		// later may have been taken then.
		case "careerLevel": {
			if (!term.only) return (facts.careerLevel ?? 0) >= term.value;
			if (Number.isFinite(facts.takenAt)) return Math.max(1, facts.takenAt) <= term.value;
			return (facts.careerLevel ?? 0) <= term.value ? true : null;
		}
		case "lifestyle": return (facts.lifestyle ?? 0) >= term.value;
		// The agent's sneak attack dice, from feats and class abilities alike (p195; F-128).
		case "sneakAttack": return (facts.sneakAttack ?? 0) >= term.value;
		case "proficiency": return new Set(facts.proficiencies ?? []).has(term.key);
		case "skill": {
			const skill = facts.skills?.[term.key];
			if ((skill?.ranks ?? 0) < term.value) return false;
			return !term.focus || (skill.focuses ?? []).some((focus) => featKey(focus) === featKey(term.focus));
		}
		case "anySkill": return Object.values(facts.skills ?? {}).some((skill) => (skill?.ranks ?? 0) >= term.value);
		case "focus": {
			const focuses = facts.skills?.[term.key]?.focuses ?? [];
			const kind = DRIVE_FOCUS_KINDS[term.value.toLowerCase()];
			if (term.key === "drive" && kind) return focuses.some((focus) => kind.includes(focus));
			return focuses.some((focus) => featKey(focus) === featKey(term.value));
		}
		case "featCount": return (facts.feats ?? []).filter((feat) => feat.tree === term.key).length >= term.value;
		case "chosenFeat": return (facts.feats ?? []).some((feat) => feat.tree === term.key && (!facts.choice || optionKeyOf(feat.name) === facts.choice));
		case "feat": return (facts.feats ?? []).some((feat) => (term.same ? featMatches(`${term.name} ${ANY}`, feat.name) && (!facts.choice || feat.choice === facts.choice)
			: featHeld(term, feat)));
		case "any": {
			const results = term.options.map((option) => checkTerm(option, facts));
			if (results.includes(true)) return true;
			return results.includes(null) ? null : false;
		}
		default: return null;
	}
}

/**
 * Test a prerequisite list against an agent.
 * @param {object[]} requirements From parsePrerequisites.
 * @param {PrerequisiteFacts} facts
 * @returns {{met: boolean, unmet: string[], unknown: string[], terms: {text: string, status: "met"|"unmet"|"unknown"}[]}}
 *   `met` is false only when a term is known to fail; `unknown` lists terms
 *   the sheet can't check, such as sneak attack dice; `terms` gives every
 *   term's status, in order.
 */
export function checkPrerequisites(requirements, facts) {
	const terms = requirements.map((term) => {
		const result = checkTerm(term, facts);
		return { text: term.text, status: result === true ? "met" : result === false ? "unmet" : "unknown" };
	});
	const textsWith = (status) => terms.filter((term) => term.status === status).map(({ text }) => text);
	const unmet = textsWith("unmet");
	return { met: unmet.length === 0, unmet, unknown: textsWith("unknown"), terms };
}

/**
 * The option a feat takes from the one its "(same)" prerequisite names, when it has none of its own and the agent
 * holds exactly one such feat with an option: Master's Art uses the attribute chosen for Martial Arts, so it asks
 * nothing more (p189; F-180).
 * @param {{requirements?: object[], choice?: string}} feat
 * @param {{name: string, choice?: string}[]} held The agent's feats, this one among them or not.
 * @returns {string} The option, or "" when there's none to follow.
 */
export function sameOption(feat, held) {
	if (feat?.choice) return feat.choice;
	const term = (feat?.requirements ?? []).find((entry) => entry.type === "feat" && entry.same);
	if (!term) return "";
	const matches = (held ?? []).filter((other) => other !== feat && other.choice && featMatches(`${term.name} ${ANY}`, other.name));
	return matches.length === 1 ? matches[0].choice : "";
}

/**
 * The feat names a prerequisite list refers to, including inside "or" terms.
 * @param {object[]} terms
 * @returns {string[]}
 */
export function referencedFeats(terms) {
	return terms.flatMap((term) => (term.type === "any" ? referencedFeats(term.options) : term.type === "feat" ? [term.name] : []));
}

/**
 * The feat a `feat` term names, among those given: the name with a trailing "(any)" dropped (the `(same)` one is
 * already dropped by parseTerm), else for a name with an option ("Extra Gear (Electronics)"), the bare feat.
 * @param {{type: string, name: string, base?: string}} term From parsePrerequisites.
 * @param {{name: string}[]} feats
 * @returns {object|null} The first feat that matches, or null for a name that isn't one of them.
 */
export function featNamed(term, feats) {
	if (term?.type !== "feat") return null;
	const name = String(term.name).trim();
	const bare = name.toLowerCase().endsWith(` ${ANY}`) ? name.slice(0, -ANY.length - 1) : name;
	const find = (wanted) => feats.find((feat) => featMatches(wanted, feat.name)) ?? null;
	return find(bare) ?? (term.base ? find(term.base) : null);
}

/**
 * The trees a prerequisite list counts feats from ("2 Unarmed Combat feats"), including inside "or" terms.
 * @param {object[]} terms
 * @returns {string[]}
 */
function countedTrees(terms) {
	return terms.flatMap((term) => (term.type === "any" ? countedTrees(term.options) : ["featCount", "chosenFeat"].includes(term.type) ? [term.key] : []));
}

/**
 * The feats among those given that a prerequisite list could rest on: named
 * by it, or of a tree it counts.
 * @param {object[]} terms From parsePrerequisites.
 * @param {{name: string, tree: string}[]} feats
 * @returns {{name: string, tree: string}[]}
 */
export function featsReferenced(terms, feats) {
	const names = referencedFeats(terms);
	const trees = countedTrees(terms);
	return feats.filter((feat) => trees.includes(feat.tree) || names.some((name) => featMatches(name, feat.name)));
}

/**
 * A feat's chain and its step in it: "Cleave Mastery" is step 2 of Cleave.
 * Combat trees run Basics, then Mastery (Moves in the unarmed tree), then
 * Supremacy (p173).
 * @param {string} name
 * @returns {{chain: string, step: number}|null}
 */
export function featChain(name) {
	const match = /^(.+) (Basics|Mastery|Moves|Supremacy)$/.exec(String(name ?? "").trim());
	// The Skill Mastery feats form a chain of their own, named differently (p201).
	if (!match || match[1].endsWith(" Skill")) return null;
	return { chain: match[1], step: { Basics: 1, Mastery: 2, Moves: 2, Supremacy: 3 }[match[2]] };
}
