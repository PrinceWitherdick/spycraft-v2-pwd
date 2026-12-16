/**
 * M93: the workbench. Pure parts; module/actions/workbench.js is the Foundry side.
 *
 * - Field Test (Inventor, p77): in the Intel Phase, 1 requested pick goes under test, and attacks and skill checks
 *   made with it have 1 less error range (at least 0). From Level 7, 2 picks at 1 less, or 1 pick at 2 less.
 * - Assembly (Inventor, p77–78): once a session, a pick of Medium or smaller Size from one of the chosen gear tables,
 *   of Caliber ½ the class level at most (rounded up), out of as many Reserve Common Items as its Caliber, in as many
 *   minutes as its Request DC. Its attacks and skill checks have 2 more error range. Stripping it for parts takes as
 *   long, and gives back ½ its Caliber in Reserve Common Items (rounded down, at least 1). One table at Level 3, and 1
 *   more at Levels 5, 7 and 9.
 * - Edison (Inventor, p78): Assembly takes ½ the time (rounded down, at least 1 minute).
 * - Smartgun (Inventor, p78): with a Medium or smaller non-tactical weapon assembled or under test, the base attack
 *   bonus counts as the career level.
 * - Cryptographer (p210): a code written counts its Power Rating 2 lower, so a critical success's second Challenge is
 *   held to a computer 2 higher (p156).
 * - Micro-Miniaturized (p199): each Mechanism is 1 Size category smaller, so a miniature gear pick may be 2 Sizes
 *   bigger than its Housing (p281), and adds Recoil only when it's still bigger once counted 1 smaller.
 * - Custom 'Ware (Hacker, p37–38): the loaded computer runs security software of its own Power Rating.
 *
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { MAX_POWER_RATING } from "./check-dcs.js";
import { requestDc } from "./core-tables.js";
import { markedIn } from "./epochs.js";
import { SIZE_ORDER } from "./gear-codes.js";
import { MAX_CHALLENGES } from "./inventions.js";

/* -------------------------------------------- */
/*  Field Test                                   */
/* -------------------------------------------- */

/** The flag on an item under test: {mission, cut}. */
export const FIELD_TEST_FLAG = "fieldTest";

/** The Inventor level from which Field Test offers 2 picks, or 1 at −2 (p77). */
const FIELD_TEST_WIDER = 7;

/**
 * The ways an Inventor may put picks under test (p77): 1 pick at −1 error range; from Level 7, 2 picks at −1, or 1 at
 * −2.
 * @param {number} classLevel
 * @returns {{key: "one"|"two"|"deep", picks: number, cut: number}[]}
 */
export function fieldTestOptions(classLevel) {
	if ((Math.trunc(classLevel) || 0) < FIELD_TEST_WIDER) return [{ key: "one", picks: 1, cut: 1 }];
	return [{ key: "two", picks: 2, cut: 1 }, { key: "deep", picks: 1, cut: 2 }];
}

/**
 * The error range a pick under test takes off, for the mission it was put under test in (p77): 0 in any other.
 * @param {{mission: string, cut: number}|null|undefined} mark The item's.
 * @param {string} mission The current mission's count.
 * @returns {number}
 */
export const testCut = (mark, mission) => (markedIn(mark, mission) ? Math.max(0, Math.trunc(mark.cut) || 0) : 0);

/* -------------------------------------------- */
/*  Assembly and Edison                          */
/* -------------------------------------------- */

/** What an assembled pick adds to the error range of the attacks and skill checks made with it (p77). */
export const ASSEMBLED_ERROR = 2;

/** The largest Size Assembly builds (p77). */
const ASSEMBLY_MAX_SIZE = "M";

/** The Inventor levels at which Assembly gains a gear table (p77–78). */
const ASSEMBLY_TABLE_LEVELS = Object.freeze([3, 5, 7, 9]);

/**
 * How many gear tables an Inventor's Assembly reaches (p77–78).
 * @param {number} classLevel
 * @returns {number}
 */
export const assemblyTableCount = (classLevel) => ASSEMBLY_TABLE_LEVELS.filter((level) => (Math.trunc(classLevel) || 0) >= level).length;

/**
 * The highest Caliber Assembly builds (p77): ½ the class level, rounded up.
 * @param {number} classLevel
 * @returns {number}
 */
export const assemblyCaliberMax = (classLevel) => Math.ceil(Math.max(0, Math.trunc(classLevel) || 0) / 2);

/**
 * What a pick costs to build (p77): a Reserve Common Item for each Caliber, at least 1.
 * @param {number} caliber
 * @returns {number}
 */
export const assemblyCost = (caliber) => Math.max(1, Math.trunc(caliber) || 1);

/**
 * How long building a pick takes (p77): its Request DC in minutes; with Edison, half that, rounded down, at least 1
 * minute (p78).
 * @param {number} caliber
 * @param {object} [options]
 * @param {boolean} [options.half=false] Edison.
 * @returns {number} Minutes.
 */
export function assemblyMinutes(caliber, { half = false } = {}) {
	const minutes = requestDc(assemblyCost(caliber));
	return half ? Math.max(1, Math.floor(minutes / 2)) : minutes;
}

/**
 * Whether Assembly can build a pick (p77): Medium or smaller, of Caliber ½ the class level at most, with a Reserve
 * Common Item for each Caliber. A pick with no Size printed is held small enough when it's a thing one makes (armor,
 * ammunition, an upgrade, software, a poison), but never a service or a place with no Size at all (`service`, F-319):
 * a Resource, lodging, a manhunt, a cloned body, training.
 * @param {{caliber: number, size?: string, service?: boolean}} entry
 * @param {{classLevel: number, items: number}} builder The Inventor's class level and Reserve Common Items.
 * @returns {"size"|"caliber"|"items"|null} Why it can't be, or null.
 */
export function assemblyRefusal(entry, { classLevel, items }) {
	const caliber = assemblyCost(entry.caliber);
	const size = SIZE_ORDER.indexOf(entry.size ?? "");
	if (size > SIZE_ORDER.indexOf(ASSEMBLY_MAX_SIZE) || (size < 0 && entry.service)) return "size";
	if (caliber > assemblyCaliberMax(classLevel)) return "caliber";
	return caliber > (Math.trunc(items) || 0) ? "items" : null;
}

/**
 * Whether a pick with no Size of its own is a service or a place rather than a thing Assembly can make (p77; F-319): any
 * Resource (p282–290), and the Security and Tradecraft picks that are help, a place or paperwork arranged rather than
 * an object (lodging, detention, a manhunt, bodies, a cover identity, legal help).
 * @param {{type: string, category?: string, resourceKind?: string|null, pickKind?: string|null}} entry `resourceKind`
 *   and `pickKind` as module/rules/gear-kinds.js gearKindOf gives them.
 * @returns {boolean}
 */
export function assemblyService({ type, category = "", resourceKind = null, pickKind = null }) {
	if (type !== "gear") return false;
	return category === "R" || Boolean(resourceKind) || (Boolean(pickKind) && !ASSEMBLY_OBJECT_KINDS.includes(pickKind));
}

/** The M43 pick kinds that are objects Assembly can make: the rest are services, places and paperwork. */
const ASSEMBLY_OBJECT_KINDS = Object.freeze(["securityDevice", "drone", "poison", "bug", "diseaseSample"]);

/** The armor compendium's one gear table (Table 4.7, p225). */
export const ARMOR_TABLE = "Armor and Protective Gear";

/** Folder names in the gear compendiums that sort a table's entries, not tables of their own (Table 4.7, p225). */
const SORTING_FOLDER = /^(Caliber [IV]+|Grade [IV]+|Reputation\/Net Worth Only|Trailers)$/i;

/** The compendium folders that hold what comes with other picks: not a gear table (p225). */
const INCLUDED_FOLDER = /^Included Items$/i;

/**
 * The gear table of Table 4.7 an entry is listed on, from the compendium folders it sits in, outermost first (p225;
 * F-320). A supplement's folder (Bag Full of Guns, module/rules/books.js) and a Caliber's, a kit Grade's or the
 * Reputation-only list's only sort the entries, so the table is the first folder that's none of those, its
 * abbreviation dropped ("Squad Automatic Weapons (SAW)"). With none, the compendium's own table (`fallback`: the
 * armor's "Armor and Protective Gear", a weapon's category's table); what comes with other picks is on no table (null).
 * @param {string[]} folders
 * @param {object} [options]
 * @param {string[]} [options.supplements] The supplements' folder names.
 * @param {string} [options.fallback=""]
 * @returns {string|null}
 */
export function assemblyTable(folders, { supplements = [], fallback = "" } = {}) {
	if (INCLUDED_FOLDER.test(String(folders?.[0] ?? "").trim())) return null;
	const named = (folders ?? []).map((name) => String(name ?? "").trim())
		.find((name) => name && !SORTING_FOLDER.test(name) && !supplements.includes(name));
	return named ? named.replace(/\s*\([A-Z]+\)$/, "") : fallback || null;
}

/**
 * What stripping an assembled pick for parts gives back (p78): ½ its Caliber in Reserve Common Items, rounded down, at
 * least 1, after as many minutes as its Request DC.
 * @param {number} caliber
 * @returns {{items: number, minutes: number}}
 */
export function stripParts(caliber) {
	const value = assemblyCost(caliber);
	return { items: Math.max(1, Math.floor(value / 2)), minutes: requestDc(value) };
}

/* -------------------------------------------- */
/*  Codes                                        */
/* -------------------------------------------- */

/**
 * The most Challenges a critical success's second Challenge reaches while writing a code (p156): 10, or the computer's
 * Power Rating, whichever is lower. Cryptographer counts the code's Power Rating 2 lower (p210), so it reaches 2
 * Challenges past the computer, 10 at most.
 * @param {number|null} power The computer's Power Rating, null for none known.
 * @param {number} [cut=0] How much lower the code's Power Rating counts.
 * @returns {number|null} Null for no computer known, which only 10 holds to.
 */
export function codeWriteLimit(power, cut = 0) {
	if (power == null || !Number.isFinite(Number(power))) return power ?? null;
	return Math.min(MAX_CHALLENGES, Number(power) + Math.max(0, Math.trunc(cut) || 0));
}

/* -------------------------------------------- */
/*  Micro-Miniaturized                           */
/* -------------------------------------------- */

/** How many Size categories bigger than its Housing a miniature gear pick may be (p281). */
export const MINIATURE_OVERSIZE = 1;

/**
 * How many Size categories a miniature is bigger than its Housing, once its Mechanism counts some smaller
 * (Micro-Miniaturized's 1, p199). Null when either Size is unknown.
 * @param {string} housingSize
 * @param {string} itemSize
 * @param {number} [cut=0]
 * @returns {number|null}
 */
export function miniatureOversize(housingSize, itemSize, cut = 0) {
	const housing = SIZE_ORDER.indexOf(housingSize ?? "");
	const item = SIZE_ORDER.indexOf(itemSize ?? "");
	if (housing < 0 || item < 0) return null;
	return item - Math.max(0, Math.trunc(cut) || 0) - housing;
}

/**
 * Whether a miniature gear pick fits its Housing (p281): no more than 1 Size category bigger, counted 1 smaller with
 * Micro-Miniaturized (p199). An unknown Size isn't held against it.
 * @param {string} housingSize
 * @param {string} itemSize
 * @param {number} [cut=0]
 * @returns {boolean}
 */
export function miniatureFits(housingSize, itemSize, cut = 0) {
	const over = miniatureOversize(housingSize, itemSize, cut);
	return over === null || over <= MINIATURE_OVERSIZE;
}

/* -------------------------------------------- */
/*  Custom 'Ware                                 */
/* -------------------------------------------- */

/**
 * The Security Power Rating a computer defends with in a hacking conflict (p374): what the GC set, or the security
 * software Custom 'Ware gives the loaded computer, at its own Power Rating (p38), whichever is higher.
 * @param {number|null|undefined} set The GC's.
 * @param {number|null} [loaded] The Custom 'Ware computer's Power Rating, null for none.
 * @returns {number|null}
 */
export function securityRating(set, loaded = null) {
	const own = Number.isFinite(Number(loaded)) && loaded !== null ? Math.min(MAX_POWER_RATING, Math.max(0, Math.trunc(loaded))) : null;
	if (set == null) return own;
	return own === null ? set : Math.max(set, own);
}
