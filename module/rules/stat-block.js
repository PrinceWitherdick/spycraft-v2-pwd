/**
 * Reading an NPC stat block written the book's way (p445), such as
 *
 *   Guard (Standard NPC — 40 XP): Init IV; Atk V; Def V; Resilience IV;
 *   Damage Save: V; Competence: VI; Skills: Notice VII; Wealth: II;
 *   Weapons: 1 × Caliber II; Gear: None; Vehicle: None;
 *   Qualities: tough (2 saves), feat (Marksmanship Basics).
 *
 * into the NPC's stored fields, and writing one back out. Pure functions
 * with no Foundry dependency. Page numbers are PDF page indexes (printed
 * page + 2).
 */

import { ATTRIBUTES, SKILLS } from "../config.js";
import { EQUIPMENT_KINDS, NPC_CATEGORIES, NPC_GRADES, XP_ADJUSTMENT_LIMIT, countedGrades } from "./npc.js";
import { NATURAL_ATTACKS, NPC_QUALITIES, RESOLVE_STEP, SEEK_TARGETS, TERRAINS, entryRank, extendedTrainingRank } from "./npc-qualities.js";
import { MIN_GRADE, gradeNumeral, numeralGrade } from "./npc-tables.js";
import { DAMAGE_KINDS } from "./damage.js";
import { SIZES, SIZE_ORDER, splitOutside } from "./gear-codes.js";

/**
 * Words as a camelCase key: "Sense Motive" is "senseMotive", "low-light vision" "lowLightVision".
 * @param {string} text
 * @returns {string}
 */
export function camelKey(text) {
	const words = String(text ?? "").toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(Boolean);
	return words.map((word, index) => (index ? word[0].toUpperCase() + word.slice(1) : word)).join("");
}

/** Quality names the samples spell another way. */
const QUALITY_ALIASES = Object.freeze({
	// The polar bear's "Achilles heal (heat)" (p458).
	achillesHeal: "achillesHeel",
	alternateForm: "alternateIdentity",
	alternateIdentityForm: "alternateIdentity",
	strongminded: "strongMinded",
	talent: "talented",
	noncombatant: "nonCombatant",
	lowlightVision: "lowLightVision",
	naturalAttacks: "naturalAttack",
	classAbilities: "classAbility"
});

/**
 * Feats the samples (p456–457) and the martial arts sidebar (p189) name as
 * the first printing did: its weapon "Style" feats are the second printing's
 * "Basics" (p180–182). The Assassin's printed XP matches with them exactly.
 */
export const FEAT_RENAMES = Object.freeze({
	"Fencing Style": "Fencing Basics",
	"Garrote Style": "Garrote Basics",
	"Knife Style": "Knife Basics",
	"Sword Style": "Sword Basics"
});

/**
 * Table 7.12's attack names as stat blocks write them, and the attack each is (p451). Claw, kick, slam and talon
 * share a row but not an attack type, and so do the tail and tentacle slaps, so each keeps its own key.
 */
const ATTACK_WORDS = Object.freeze({
	bite: "bite", claw: "claw", claws: "claw", kick: "kick", kicks: "kick", slam: "slam", talon: "talon", talons: "talon",
	gore: "gore", poison: "poison", squeeze: "squeeze", sting: "sting", swallow: "swallow",
	tail: "tail", tailSlap: "tail", tentacle: "tentacle", tentacles: "tentacle", tentacleSlap: "tentacle", trample: "trample"
});

/** Size words, for hulking and undersized. */
const SIZE_WORDS = Object.freeze(Object.fromEntries(Object.entries(SIZES).map(([letter, { key }]) => [key, letter])));

/**
 * @param {string} text
 * @returns {number[]} Every whole number in it, signs kept ("–16" is -16).
 */
const numbers = (text) => [...String(text).replace(/[–—−]/g, "-").matchAll(/[+-]?\d+/g)].map(([value]) => Number(value));

/**
 * "3 × Caliber II, 1 × Caliber V" as counts per Caliber, or all zeros for "None".
 * @param {string} text
 * @returns {number[]} [Caliber I, …, Caliber V].
 */
export function parseEquipment(text) {
	const counts = [0, 0, 0, 0, 0];
	for (const match of String(text).matchAll(/(\d+)\s*[×x*]\s*Caliber\s+([IVX]+)/gi)) {
		const caliber = numeralGrade(match[2]);
		if (caliber && caliber <= 5) counts[caliber - 1] += Number(match[1]);
	}
	return counts;
}

/**
 * @param {string} text "Notice VII, Science (Chemistry) VI"
 * @returns {{skilled: {skill: string, grade: number, focus: string}[], unknown: string[]}}
 */
export function parseSkills(text) {
	const skilled = [];
	const unknown = [];
	if (/^none\.?$/i.test(text.trim())) return { skilled, unknown };
	for (const part of splitOutside(text, ",")) {
		const match = part.match(/^(.+?)\s*(?:\(([^)]*)\))?\s+([IVX]+)$/i);
		const skill = match ? camelKey(match[1]) : null;
		const grade = match ? numeralGrade(match[3]) : null;
		if (!skill || !SKILLS[skill] || !grade) {
			unknown.push(part);
			continue;
		}
		skilled.push({ skill, grade, focus: match[2]?.trim() ?? "" });
	}
	return { skilled, unknown };
}

/**
 * @typedef {object} ParsedQualities
 * @property {{key: string, rank: number, choice: string}[]} qualities
 * @property {string[]} feats         Feat names.
 * @property {string} specialty       A Specialty's name.
 * @property {string} talent          A Talent's name.
 * @property {Record<string, number>} attributes Scores named by superior and inferior attribute.
 * @property {string[]} unknown       Parts not understood.
 * @property {string[]} review        Parts read with a guess the GC should check (a class ability's level).
 */

/**
 * The movement mode a fleet or sluggish quality names after its feet: "on foot", "when flying" or "when swimming".
 * @param {string} inner "+30 ft. when swimming"
 * @returns {string} The words after the feet, or "" for every mode.
 */
function movementMode(inner) {
	return String(inner ?? "").replace(/[+–—−-]?\s*\d+\s*ft\.?/i, "").replace(/^[\s,]+|[\s,]+$/g, "").trim();
}

/**
 * @param {string} text "tough (2 saves), feat (Ambush Basics), damage reduction 2"
 * @returns {ParsedQualities}
 */
export function parseQualities(text) {
	const result = { qualities: [], feats: [], specialty: "", talent: "", attributes: {}, unknown: [], review: [] };
	if (/^none\.?$/i.test(text.trim())) return result;
	const add = (key, rank = 1, choice = "") => result.qualities.push({ key, rank, choice });
	for (const part of splitOutside(text, ",")) {
		const match = part.match(/^([^(]+?)\s*(?:\((.*)\))?\s*$/);
		const head = match?.[1] ?? part;
		const inner = (match?.[2] ?? "").trim();
		// A rank may follow the name: "damage reduction 5".
		const trailing = head.match(/^(.*?)\s+([+-]?\d+)$/);
		const name = trailing ? trailing[1] : head;
		let key = camelKey(name);
		key = QUALITY_ALIASES[key] ?? key;
		const def = NPC_QUALITIES[key];
		if (!def) {
			result.unknown.push(part);
			continue;
		}
		const [first] = numbers(inner);
		const rank = trailing ? Math.abs(Number(trailing[2])) : Math.abs(first ?? 1);
		// A quality taken more than once prints "×2" after its choice, as formatQuality writes it.
		const times = def.rank === "times" ? inner.match(/(?:^|,\s*)[×x](\d+)$/i) : null;
		const listed = times ? inner.slice(0, times.index).trim() : inner;
		switch (key) {
			case "feat":
				result.feats.push(...splitOutside(inner, ",").filter(Boolean).map((feat) => FEAT_RENAMES[feat] ?? feat));
				break;
			case "specialty":
				result.specialty = inner;
				break;
			case "talented":
				result.talent = inner;
				break;
			case "superiorAttribute":
			case "inferiorAttribute":
				for (const [, abbr, score] of inner.matchAll(/([A-Za-z]{3})\s+(\d+)/g)) {
					const attribute = abbr.toLowerCase();
					if (ATTRIBUTES.includes(attribute)) result.attributes[attribute] = Number(score);
				}
				break;
			case "fearless":
			case "meek":
			case "strongMinded":
				// Printed as the bonus: +4 per grade (p449–453).
				add(key, Math.max(1, Math.round(rank / RESOLVE_STEP)));
				break;
			case "fleet":
			case "sluggish":
				// "+30 ft. when swimming" or "–20 ft. on foot" limits it to that movement mode (p449, p452).
				add(key, Math.max(1, Math.round(rank / 10)), movementMode(inner));
				break;
			case "flight":
				add(key, Math.max(1, Math.round(rank / 20)));
				break;
			case "foil":
				add(key, first ?? 0);
				break;
			case "hulking":
			case "undersized": {
				const letter = SIZE_WORDS[camelKey(inner)];
				const steps = letter ? Math.abs(SIZE_ORDER.indexOf(letter) - SIZE_ORDER.indexOf("M")) : rank;
				add(key, Math.max(1, steps));
				break;
			}
			case "augmented":
				for (const [, count, numeral] of inner.matchAll(/(\d+)\s*[×x*]\s*Caliber\s+([IVX]+)/gi)) {
					for (let index = 0; index < Number(count); index++) add(key, numeralGrade(numeral) ?? 1);
				}
				if (!/Caliber/i.test(inner)) add(key, rank);
				break;
			case "naturalAttack":
				for (const attack of splitOutside(inner, ",")) {
					const [, word, numeral] = attack.match(/^(.+?)\s+([IVX]+)$/i) ?? [];
					const row = ATTACK_WORDS[camelKey(word)];
					if (row && NATURAL_ATTACKS[row]) add(key, numeralGrade(numeral) ?? 1, row);
					else result.unknown.push(`${name} (${attack})`);
				}
				break;
			case "classAbility":
				for (const ability of splitOutside(inner, ",")) {
					add(key, 1, ability);
					result.review.push(`${name} (${ability})`);
				}
				break;
			case "extendedTraining":
				// Each application is 1 proficiency and 1 Drive focus together, so the rank is the larger count (p449; M144).
				add(key, times ? Number(times[1]) : extendedTrainingRank(listed), listed);
				break;
			case "camouflaged": {
				// "forest or jungle" is one terrain of the GC's choosing.
				const terrains = TERRAINS.filter((terrain) => new RegExp(`\\b${terrain}\\b`, "i").test(inner));
				const chosen = /\bor\b/i.test(inner) ? terrains.slice(0, 1) : terrains;
				for (const terrain of chosen.length ? chosen : [inner]) add(key, 1, terrain);
				break;
			}
			case "seekOnCommand": {
				// +2 XP per target (p452). A block that names none (the work dog's, p458) still has the quality, which
				// trains it to seek at least 1: one entry is kept with its target left for the GC to name.
				const targets = SEEK_TARGETS.filter((entry) => new RegExp(`\\b${entry}\\b`, "i").test(inner));
				for (const target of targets) add(key, 1, target);
				if (!targets.length) {
					add(key, 1, "");
					result.review.push(part);
				}
				break;
			}
			case "achillesHeel":
			case "damageResistance": {
				// A plain damage type is applied; anything longer stays as written for the GC.
				const type = camelKey(inner.replace(/[\d+–—−-]/g, " ").replace(/\bdamage\b/i, " "));
				add(key, def.rank ? rank : 1, DAMAGE_KINDS[type] ? type : inner);
				break;
			}
			default:
				// A "times" rank is only ever the ×N; a number in the choice ("9mm pistol") isn't one.
				if (def.rank === "times") add(key, times ? Number(times[1]) : 1, def.choice ? listed : "");
				else add(key, def.rank ? rank : 1, def.choice ? inner : "");
		}
	}
	return result;
}

/** Stat block labels and the field each fills. */
const FIELDS = Object.freeze({
	init: "initiative", initiative: "initiative",
	atk: "attack", attack: "attack",
	def: "defense", defense: "defense",
	resilience: "resilience",
	damageSave: "damageSave",
	vWp: "vitality", vitality: "vitality",
	competence: "competence",
	wealth: "wealth",
	skills: "skills",
	weapons: "weapon", weapon: "weapon",
	gear: "gear",
	vehicle: "vehicle", vehicles: "vehicle",
	qualities: "qualities"
});

/**
 * @typedef {object} ParsedStatBlock
 * @property {string} name
 * @property {"standard"|"special"|"animal"} category
 * @property {number|null} xp          The XP the block prints, for comparison.
 * @property {Record<string, number>} grades
 * @property {{skill: string, grade: number, focus: string}[]} skilled
 * @property {Record<string, number[]>} equipment
 * @property {ParsedQualities["qualities"]} qualities
 * @property {string[]} feats
 * @property {string} specialty
 * @property {string} talent
 * @property {Record<string, number>} attributes
 * @property {string[]} unknown
 * @property {string[]} review
 */

/**
 * Read a stat block (p445). Labels may or may not take a colon; fields are
 * separated by semicolons; anything not understood is listed in `unknown`.
 * @param {string} text
 * @returns {ParsedStatBlock}
 */
export function parseStatBlock(text) {
	const flat = String(text ?? "").replace(/\s+/g, " ").trim().replace(/\.$/, "");
	const result = {
		name: "", category: "standard", xp: null, grades: {}, skilled: [], equipment: {},
		qualities: [], feats: [], specialty: "", talent: "", attributes: {}, unknown: [], review: []
	};
	// The heading: "Name (Special NPC — 78 XP):", or with no reward, as the security drone prints it (p285).
	const heading = flat.match(/^(.*?)\s*\(([^)]*?)\s*[—–-]+\s*(\d+)\s*XP\)\s*:?\s*/i)
		?? flat.match(/^(.*?)\s*\(((?:standard|special) npc|animal)\)\s*:\s*/i);
	let body = flat;
	if (heading) {
		result.name = heading[1].trim();
		const type = camelKey(heading[2]).replace(/Npc$/, "");
		result.category = NPC_CATEGORIES.includes(type) ? type : "standard";
		result.xp = heading[3] === undefined ? null : Number(heading[3]);
		body = flat.slice(heading[0].length);
	}
	for (const field of splitOutside(body, ";")) {
		// "Damage Save: V" names its field before the colon; "Init IV" before the last word.
		const colon = field.indexOf(":");
		const [label, value] = colon > 0
			? [field.slice(0, colon), field.slice(colon + 1).trim()]
			: [field.replace(/\s+\S+$/, ""), field.match(/\S+$/)?.[0] ?? ""];
		const target = FIELDS[camelKey(label)];
		if (!target) {
			result.unknown.push(field);
			continue;
		}
		if (target === "skills") {
			const { skilled, unknown } = parseSkills(value);
			result.skilled = skilled;
			result.unknown.push(...unknown);
		} else if (target === "qualities") {
			const parsed = parseQualities(value);
			for (const key of ["qualities", "feats", "unknown", "review"]) result[key].push(...parsed[key]);
			result.specialty = parsed.specialty;
			result.talent = parsed.talent;
			Object.assign(result.attributes, parsed.attributes);
		} else if (EQUIPMENT_KINDS.includes(target)) {
			result.equipment[target] = parseEquipment(value);
		} else {
			const grade = numeralGrade(value.split(/\s/)[0]);
			if (grade) result.grades[target] = grade;
			else if (target === "wealth" && /^(none|[—–-])/i.test(value)) result.grades.wealth = 0;
			// "Competence: —" (the security drone, p285): none at all, held at the lowest grade.
			else if (target === "competence" && /^(none|[—–-])$/i.test(value)) result.grades.competence = 1;
			else result.unknown.push(field);
		}
	}
	return result;
}

/**
 * @param {number[]} counts Items per Caliber.
 * @returns {string} "1 × Caliber II, 3 × Caliber I" or "None".
 */
function formatEquipment(counts) {
	const parts = (counts ?? []).map((count, index) => (count ? `${count} × Caliber ${gradeNumeral(index + 1)}` : "")).filter(Boolean);
	return parts.length ? parts.reverse().join(", ") : "None";
}

/**
 * The grades an imported stat block sets: those it prints, those of its
 * category it leaves out at their old values (Wealth at None), and those its
 * category doesn't have at the lowest grade, as the compendium's NPCs store
 * them (a special NPC has no Damage Save, standard NPCs and animals no
 * vitality, animals no Competence; p445, p447).
 * @param {"standard"|"special"|"animal"} category
 * @param {Record<string, number>} printed The grades the block prints.
 * @param {Record<string, number>} current The NPC's grades before.
 * @returns {Record<string, number>}
 */
export function importedGrades(category, printed, current) {
	const counted = new Set(countedGrades(category));
	return Object.fromEntries(NPC_GRADES.map((key) => {
		if (printed[key] !== undefined) return [key, printed[key]];
		if (key === "wealth") return [key, 0];
		return [key, counted.has(key) ? current?.[key] ?? MIN_GRADE : MIN_GRADE];
	}));
}

/**
 * The group setting and XP adjustment that bring an imported NPC's reward to
 * the XP its stat block prints (p454, p457), so a copied block reads back as
 * the same NPC. A block doesn't say whether the type comes as a group, so the
 * one that matches is taken, the NPC's own setting first; a special NPC is
 * one person, never a group (p445). The rest of the gap is the GC's nudge,
 * which goes no further than ±10.
 * @param {number|null} printed       The block's XP, or null when it prints none.
 * @param {Map<boolean, number>} totals The NPC's reward with no adjustment, by group setting.
 * @param {boolean} preferred         The group setting tried first.
 * @returns {{group: boolean, adjustment: number}|null} Null when no setting comes within ±10.
 */
export function importedXpFit(printed, totals, preferred) {
	if (printed === null || printed === undefined || !Number.isFinite(Number(printed))) return null;
	const order = [preferred, !preferred].filter((group) => totals.has(group));
	let best = null;
	for (const group of order) {
		const adjustment = Math.trunc(Number(printed)) - totals.get(group);
		if (Math.abs(adjustment) > XP_ADJUSTMENT_LIMIT) continue;
		if (!best || Math.abs(adjustment) < Math.abs(best.adjustment)) best = { group, adjustment };
	}
	return best;
}

/**
 * An NPC as a stat block in the book's shape (p445), for pasting into notes
 * or a mission document.
 * @param {object} npc
 * @param {string} npc.name
 * @param {"standard"|"special"|"animal"} npc.category
 * @param {number} npc.xp
 * @param {Record<string, number>} npc.grades
 * @param {{skill: string, grade: number, focus?: string}[]} npc.skilled
 * @param {Record<string, number[]>} npc.equipment
 * @param {string[]} npc.qualities  Qualities already written out, e.g. "tough (2 saves)".
 * @param {object} labels
 * @param {Record<string, string>} labels.skills     Skill names by key.
 * @param {Record<string, string>} labels.categories "Standard NPC" and so on, by category.
 * @returns {string}
 */
export function formatStatBlock(npc, labels) {
	const grades = countedGrades(npc.category);
	const grade = (key) => gradeNumeral(npc.grades[key]) || "None";
	const parts = [
		`Init ${grade("initiative")}`,
		`Atk ${grade("attack")}`,
		`Def ${grade("defense")}`,
		`Resilience ${grade("resilience")}`,
		grades.includes("vitality") ? `v/wp: ${grade("vitality")}` : `Damage Save: ${grade("damageSave")}`,
		...(grades.includes("competence") ? [`Competence: ${grade("competence")}`] : []),
		`Skills: ${npc.skilled.length ? npc.skilled.map((entry) => `${labels.skills[entry.skill]}${entry.focus ? ` (${entry.focus})` : ""} ${gradeNumeral(entry.grade)}`).join(", ") : "None"}`,
		`Wealth: ${grade("wealth")}`,
		`Weapons: ${formatEquipment(npc.equipment.weapon)}`,
		`Gear: ${formatEquipment(npc.equipment.gear)}`,
		`Vehicle: ${formatEquipment(npc.equipment.vehicle)}`,
		`Qualities: ${npc.qualities.length ? npc.qualities.join(", ") : "None"}`
	];
	return `${npc.name} (${labels.categories[npc.category]} — ${npc.xp} XP): ${parts.join("; ")}.`;
}

/**
 * One quality entry written the way stat blocks do.
 * @param {{key: string, rank?: number, choice?: string}} entry
 * @param {string} label The quality's name.
 * @returns {string}
 */
export function formatQuality(entry, label) {
	const def = NPC_QUALITIES[entry.key];
	const rank = entryRank(entry);
	const choice = String(entry.choice ?? "").trim();
	const signed = (value) => (value < 0 ? `–${-value}` : `+${value}`);
	// Stat blocks print what the rank amounts to (p455–457).
	const amount = {
		fearless: () => signed(rank * RESOLVE_STEP),
		meek: () => signed(-rank * RESOLVE_STEP),
		strongMinded: () => signed(rank * RESOLVE_STEP),
		fleet: () => `+${rank * 10} ft.`,
		sluggish: () => `–${rank * 10} ft.`,
		flight: () => `${rank * 20} ft.`,
		unnerving: () => `+${rank}d4`,
		foil: () => signed(rank),
		tough: () => `${rank} ${rank === 1 ? "save" : "saves"}`
	}[entry.key];
	if (def?.rank === "points" && !choice) return `${label} ${rank}`;
	const inner = [];
	if (def?.rank === "caliber") inner.push(`${choice ? `${choice} ` : ""}${gradeNumeral(rank)}`);
	else {
		if (choice) inner.push(choice);
		if (amount) inner.push(amount());
		else if (def?.rank && def.rank !== "times") inner.push(String(rank));
		else if (def?.rank === "times" && rank > 1) inner.push(`×${rank}`);
	}
	return inner.length ? `${label} (${inner.join(", ")})` : label;
}
