/**
 * Rewrite the book's prerequisite phrasing in the shorthand that
 * module/rules/prerequisites.js reads: "Base attack bonus +6 or higher,
 * Cleave Basics." becomes "BAB +6, Cleave Basics".
 */
import { FEAT_TREES } from "../../module/config.js";
import { ATTRIBUTE_NAMES, words } from "../../module/rules/prerequisites.js";

/** Tree names as the book writes them, lower case. */
const TREE_NAMES = FEAT_TREES.map(words);

/** "strength" to "Str". */
const ATTRIBUTE_ABBREVIATIONS = Object.fromEntries(Object.entries(ATTRIBUTE_NAMES)
	.map(([key, name]) => [name, key[0].toUpperCase() + key.slice(1)]));

/**
 * Feat names the book spells two ways. The key is the variant; the value is
 * the name the feat's own heading uses.
 */
export const FEAT_ALIASES = Object.freeze({
	"Vital Point Basics": "Vital Points Basics",
	"Vital Point Moves": "Vital Points Moves"
});

/**
 * Rewrite one comma-separated term.
 * @param {string} term
 * @returns {string}
 */
function normalizeTerm(term) {
	let text = term.trim().replace(/\.$/, "").replace(/\s+/g, " ");
	text = text.replace(/^(at least|any) /i, "").replace(/ other /i, " ");
	let match;
	if ((match = /^base attack bonus:? \+?(\d+)( or higher)?$/i.exec(text))) return `BAB +${match[1]}`;
	if ((match = /^base defense bonus:? \+?(\d+)( or higher)?$/i.exec(text))) return `BDB +${match[1]}`;
	if ((match = /^career level (\d+) only\b/i.exec(text))) return `Career Level ${match[1]} only`;
	if ((match = /^career level (\d+)\+?$/i.exec(text))) return `Career Level ${match[1]}`;
	if ((match = /^(strength|dexterity|constitution|intelligence|wisdom|charisma):? (\d+)\+?$/i.exec(text))) {
		return `${ATTRIBUTE_ABBREVIATIONS[match[1].toLowerCase()]} ${match[2]}`;
	}
	if ((match = /^(Str|Dex|Con|Int|Wis|Cha) (\d+)\+?$/.exec(text))) return `${match[1]} ${match[2]}`;
	if ((match = /^lifestyle (\d+)\+?$/i.exec(text))) return `Lifestyle ${match[1]}`;
	if ((match = /^ability to inflict (\d+) dic?e of sneak attack damage$/i.exec(text))) return `Sneak Attack ${match[1]}`;
	if ((match = /^weapon proficiency:? \(?(.+?)\)?$/i.exec(text))) {
		return match[1].split(/ or /i).map((name) => `Proficiency (${proficiencyName(name)})`).join(" or ");
	}
	if ((match = /^(.+) proficiency$/i.exec(text))) return `Proficiency (${proficiencyName(match[1])})`;
	if ((match = /^(\w+) skill focus \(any 1 (\w+)\)$/i.exec(text))) return `${match[1]} focus (${match[2]})`;
	if ((match = /^(.+?)(?: skill)?:? (\d+)\+ ranks$/i.exec(text))) {
		return match[1].split(/ or /i).map((skill) => `${skill} ${match[2]}`).join(" or ");
	}
	if ((match = /^(\d+) (.+?) feats?$/i.exec(text)) || (match = /^()(.+?) feats?$/i.exec(text))) {
		const [, count, name] = match;
		if (TREE_NAMES.includes(name.toLowerCase())) return `${count || 1} ${titleWords(name)} feat${Number(count || 1) > 1 ? "s" : ""}`;
		return `${name} (any)`;
	}
	return FEAT_ALIASES[text] ?? text;
}

/** "Exotic (Edged)" to "Exotic Edged"; "Indirect" to "Indirect Fire". */
function proficiencyName(name) {
	const bare = name.trim().replace(/^Exotic \((\w+)\)$/i, "Exotic $1");
	return /^indirect$/i.test(bare) ? "Indirect Fire" : titleWords(bare);
}

function titleWords(text) {
	return text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/**
 * Feats whose Benefit builds on a feat the character chose with the same
 * option ("Choose 1 Advanced Skill Mastery feat you possess"), by name: the
 * feat or tree their prerequisite names. A tree becomes "the chosen … feat",
 * a feat "… (same)" (Master's Art p189, the Skill Mastery feats p201–202).
 */
export const SAME_CHOICE = Object.freeze({
	"Advanced Skill Mastery": "Basic Skill",
	"False Start": "Basic Skill",
	"Grand Skill Mastery": "Advanced Skill Mastery",
	"Perfect Skill Mastery": "Grand Skill Mastery",
	"Mark of a Professional": "False Start",
	"Practice Makes Perfect": "Mark of a Professional",
	"Master's Art": "Martial Arts"
});

/** Straight quotes, so "Master’s Art" finds its entry. */
const plainName = (name) => String(name ?? "").replace(/[‘’]/g, "'");

/**
 * @param {string} text The book's prerequisites, e.g. "Str 13+, Base attack bonus +3 or higher."
 * @param {string} [name] The feat's name, for those that build on the same choice (SAME_CHOICE).
 * @returns {string} e.g. "Str 13, BAB +3"
 */
export function normalizePrerequisites(text, name = "") {
	const base = SAME_CHOICE[plainName(name)];
	return String(text ?? "")
		.replace(/\s+/g, " ")
		.split(/,(?![^(]*\))/)
		.map(normalizeTerm)
		.filter(Boolean)
		.map((term) => {
			if (!base) return term;
			if (TREE_NAMES.includes(base.toLowerCase()) && term === `1 ${base} feat`) return `the chosen ${base} feat`;
			return term === base || term === `${base} (any)` ? `${base} (same)` : term;
		})
		.join(", ");
}

/**
 * An expert class's REQUIREMENTS block (p66–87) reads "Falsify: 6+ ranks.
 * Manipulate: 4+ ranks. Feats: Hustler." Turn it into the same shorthand.
 * @param {string} text
 * @returns {string}
 */
export function normalizeRequirements(text) {
	const parts = String(text ?? "").replace(/\s+/g, " ").split(/\.\s+(?=[A-Z])|\.$/).map((part) => part.trim()).filter(Boolean);
	return parts.flatMap((part) => {
		const feats = /^Feats?: (.+)$/i.exec(part);
		if (feats) return feats[1].split(/,(?![^(]*\))| and /).map((name) => name.trim());
		return [part.replace(/: /, " ")];
	}).map(normalizeTerm).join(", ");
}
