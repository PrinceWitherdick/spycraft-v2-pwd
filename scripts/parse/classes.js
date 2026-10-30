/**
 * Parse stage for the base classes (p32–54) and expert classes (p66–87).
 * Class tables come from xpdf's table mode (`npm run extract -- --table`),
 * which keeps each row on one line; everything else comes from the
 * reading-order text. Only mechanics leave this module: numbers, skill lists,
 * requirements and ability names. The prose passed along for each ability is
 * for an author to summarize and stays in .extract/ (docs/LEGAL.md).
 */
import { abilityLevels } from "../../module/rules/classes.js";
import { SKILL_KEYS } from "../../module/rules/prerequisites.js";
import { normalizeRequirements } from "./prerequisites.js";
import { normalize, titleCase } from "./text.js";

/**
 * Every class, in book order: its abbreviation from Tables 2.1 and 2.2
 * (p90–91), the page its entry starts on and the page its table is printed
 * on. Expert classes open with a REQUIREMENTS block.
 */
export const CLASS_PAGES = Object.freeze([
	{ name: "Advocate", abbreviation: "Adv", tier: "base", page: 32, tablePage: 33 },
	{ name: "Explorer", abbreviation: "Exp", tier: "base", page: 33, tablePage: 34 },
	{ name: "Faceman", abbreviation: "Fac", tier: "base", page: 35, tablePage: 36 },
	{ name: "Hacker", abbreviation: "Hak", tier: "base", page: 37, tablePage: 38 },
	{ name: "Intruder", abbreviation: "Itr", tier: "base", page: 39, tablePage: 40 },
	{ name: "Pointman", abbreviation: "Ptm", tier: "base", page: 41, tablePage: 41 },
	{ name: "Scientist", abbreviation: "Sci", tier: "base", page: 43, tablePage: 44 },
	{ name: "Scout", abbreviation: "Sco", tier: "base", page: 45, tablePage: 46 },
	{ name: "Sleuth", abbreviation: "Slu", tier: "base", page: 46, tablePage: 47 },
	{ name: "Snoop", abbreviation: "Snp", tier: "base", page: 48, tablePage: 50 },
	{ name: "Soldier", abbreviation: "Sol", tier: "base", page: 51, tablePage: 52 },
	{ name: "Wheelman", abbreviation: "Whl", tier: "base", page: 52, tablePage: 54 },
	{ name: "Brawler", abbreviation: "Brwl", tier: "expert", page: 67, tablePage: 67 },
	{ name: "Cleaner", abbreviation: "Clnr", tier: "expert", page: 68, tablePage: 69 },
	{ name: "Con Artist", abbreviation: "Cona", tier: "expert", page: 69, tablePage: 70 },
	{ name: "Counter-Terrorist", abbreviation: "Cntr", tier: "expert", page: 71, tablePage: 71 },
	{ name: "Field Analyst", abbreviation: "Flda", tier: "expert", page: 72, tablePage: 72 },
	{ name: "Grunt", abbreviation: "Grnt", tier: "expert", page: 73, tablePage: 73 },
	{ name: "Guide", abbreviation: "Guid", tier: "expert", page: 74, tablePage: 75 },
	{ name: "Illuminatus", abbreviation: "Ilum", tier: "expert", page: 76, tablePage: 76 },
	{ name: "Inventor", abbreviation: "Invt", tier: "expert", page: 77, tablePage: 77 },
	{ name: "Politico", abbreviation: "Pltc", tier: "expert", page: 78, tablePage: 78 },
	{ name: "Raptor", abbreviation: "Rptr", tier: "expert", page: 79, tablePage: 80 },
	{ name: "Schemer", abbreviation: "Schm", tier: "expert", page: 80, tablePage: 81 },
	{ name: "Sniper", abbreviation: "Snpr", tier: "expert", page: 81, tablePage: 81 },
	{ name: "Stuntman", abbreviation: "Stnt", tier: "expert", page: 82, tablePage: 82 },
	{ name: "Tactician", abbreviation: "Tact", tier: "expert", page: 83, tablePage: 84 },
	{ name: "Transporter", abbreviation: "Trns", tier: "expert", page: 84, tablePage: 84 },
	{ name: "Triggerman", abbreviation: "Trgr", tier: "expert", page: 85, tablePage: 86 },
	{ name: "Virtuoso", abbreviation: "Vrtu", tier: "expert", page: 86, tablePage: 86 }
]);

/**
 * Corrections the parser can't make on its own. Virtuoso's key skill depends
 * on a choice made in the class (Field of Expertise, p86), so it can't be a
 * checkable term; the class description covers it.
 */
export const CLASS_OVERRIDES = Object.freeze({
	Virtuoso: { prerequisites: "Int 15, 1 Advanced Skill feat" }
});

/**
 * Ability names whose punctuation the parser loses, by ability key. Keys
 * ignore punctuation, so descriptions still match (abilityKey).
 */
export const ABILITY_NAMES = Object.freeze({
	"1000 faces": "1,000 Faces",
	abort: "\"Abort!\"",
	"any time any place": "Any Time, Any Place",
	"put your backs into it": "\"Put Your Backs Into It!\"",
	"that's impossible": "That's Impossible!",
	"trust me": "Trust Me…",
	"i know what i'm doing": "…I Know What I'm Doing"
});

/** A class table row: level, six signed numbers, Wealth, then gear and abilities. */
const ROW = /^\s*(\d{1,2})\s+([+-]\d+)\s+([+-]\d+)\s+([+-]\d+)\s+([+-]\d+)\s+([+-]\d+)\s+([+-]\d+)\s+(\d+)\s*(.*)$/;

/**
 * Split what follows Wealth into gear codes and abilities: gear is a run of
 * codes such as "3W, 2S, 1V, 1R".
 */
function splitGear(rest) {
	// A dash stands for no gear. It's tried first: the codes' run also matches nothing, which would leave the dash
	// in the abilities.
	const match = /^(—|(?:\d+[A-Z](?:,\s*)?)*)\s*(.*)$/.exec(rest.trim());
	if (match[1] === "—") return { gear: "", abilities: match[2].trim() };
	return { gear: match[1].replace(/,\s*$/, "").replace(/,\s*/g, ", ").trim(), abilities: match[2].trim() };
}

/**
 * Every class table on a page of table-mode text, in the order printed.
 * A line that isn't a row but sits under a table continues the abilities of
 * the row above it (long entries wrap).
 * @param {string} text
 * @returns {object[][]} One array of rows per table.
 */
export function parseClassTables(text) {
	const tables = [];
	let rows = null;
	let abilitiesColumn = Infinity;
	for (const raw of normalize(text).split(/\r?\n/)) {
		if (/^\s*Level\s+BAB\s+Fort/.test(raw)) {
			rows = [];
			tables.push(rows);
			abilitiesColumn = raw.indexOf("Abilities");
			continue;
		}
		if (!rows) continue;
		const match = ROW.exec(raw);
		if (match) {
			const [, level, bab, fortitude, reflex, will, defense, initiative, wealth, rest] = match;
			rows.push({
				level: Number(level),
				bab: Number(bab), fortitude: Number(fortitude), reflex: Number(reflex), will: Number(will),
				defense: Number(defense), initiative: Number(initiative), wealth: Number(wealth),
				...splitGear(rest)
			});
			continue;
		}
		if (!raw.trim()) continue;
		const last = rows.at(-1);
		if (last && raw.search(/\S/) >= abilitiesColumn - 2) {
			last.abilities = `${last.abilities} ${raw.trim()}`.trim();
		} else if (rows.length >= 10) {
			// Prose or a caption after at least an expert class's worth of rows ends the table.
			rows = null;
		}
	}
	return tables.filter((table) => table.length);
}

/**
 * The class's entry in reading-order text: everything from its name to the
 * next class's name.
 * @param {string} text Reading-order text covering the class.
 * @param {string} name
 * @param {string|null} next The following class's name.
 * @returns {string}
 */
export function classSection(text, name, next) {
	const lines = normalize(text).split(/\r?\n/);
	const heading = (line, wanted) => line.trim().toLowerCase() === wanted.toLowerCase();
	const start = lines.findIndex((line) => heading(line, name));
	if (start < 0) return "";
	const end = next ? lines.findIndex((line, index) => index > start && heading(line, next)) : -1;
	return lines.slice(start, end < 0 ? undefined : end).join("\n");
}

/**
 * The mechanics a class entry states in prose.
 * @param {string} section From classSection.
 * @param {string} name
 * @returns {object}
 */
export function parseClassProse(section, name) {
	const text = section.replace(/\s*\n\s*/g, "\n");
	const flat = text.replace(/\n/g, " ");
	const number = (pattern) => {
		const match = pattern.exec(flat);
		return match ? Number(match[1]) : null;
	};
	// "The Soldier's class skills are Athletics, Drive, ..., and Tactics." Other sentences mention class skills too.
	const skillsMatch = /class skills are ((?:[A-Z][A-Za-z ]+,\s*)+(?:and )?[A-Z][A-Za-z ]+)\./.exec(flat);
	const classSkills = (skillsMatch?.[1] ?? "")
		.replace(/\band\b/g, ",")
		.split(",")
		.map((skill) => SKILL_KEYS[skill.trim().toLowerCase()])
		.filter(Boolean);
	const requirements = requirementsBlock(text);
	const core = /Core Ability\n([^:\n]+):/.exec(text)?.[1]?.trim() ?? "";
	return {
		name,
		vitalityDie: number(/Vitality: 1d(\d+)/),
		proficiencies: number(/Starting Weapon Proficiencies: (\d+)/),
		skillPoints: number(/Each Additional Level: (\d+) \+ Int/),
		classSkills,
		coreAbility: core,
		prerequisites: requirements ? normalizeRequirements(requirements) : "",
		requirementsText: requirements
	};
}

/**
 * An expert class's REQUIREMENTS block. It wraps over a few lines of
 * "Label: value." entries and ends where the class's introduction begins.
 * @param {string} text
 * @returns {string}
 */
function requirementsBlock(text) {
	const lines = text.split("\n");
	const start = lines.findIndex((line) => line.trim() === "REQUIREMENTS");
	if (start < 0) return "";
	let block = "";
	for (const line of lines.slice(start + 1)) {
		const label = /^[A-Z][A-Za-z ]*: /.test(line);
		if (block.endsWith(".") && !label) break;
		block = `${block} ${line.trim()}`.trim();
	}
	return block;
}

/**
 * The abilities a class table names, each once, in the order first gained,
 * with the book's capitalization where the prose has the ability's heading.
 * @param {object[]} rows From class level 1.
 * @param {string} section The class's prose, to find each ability's heading.
 * @returns {{name: string, key: string, levels: number[]}[]}
 */
export function tableAbilities(rows, section) {
	return abilityLevels(rows).map(({ key, levels }) => ({ name: ABILITY_NAMES[key] ?? headingFor(key, section), key, levels }));
}

/** An ability's name as its prose heading prints it, e.g. "Fortunes of War". */
function headingFor(key, section) {
	const flat = normalize(section).replace(/\s+/g, " ");
	const pattern = new RegExp(`(?:^|[.!"] |\\n| )("?${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"?)(?: [IVX]+)?(?: \\([^)]*\\))?:`, "i");
	const match = pattern.exec(flat);
	return match ? match[1].replace(/"/g, "") : titleCase(key);
}
