/**
 * M107: bonus dice, team marks and a few class abilities' numbers, as pure functions with no Foundry dependency
 * (the Foundry side is module/actions/class-dice.js). Page numbers are PDF pages (printed page + 2).
 */
import { ATTRIBUTES } from "../config.js";

/* -------------------------------------------- */
/*  Bonus dice (p81, p84, p191, p193–194)        */
/* -------------------------------------------- */

/** The dice sizes an action's `bonusDice` may give. */
const BONUS_DICE_SIZES = Object.freeze([4, 6, 8, 10, 12]);

/** The spans an action's bonus dice may last. */
const BONUS_DICE_LASTS = Object.freeze(["combat", "scene", "session"]);

/**
 * Why an action's bonus dice can't come now, as a localization key under spycraft.classDice, or "" when they can.
 * @param {object} spec The rule's `bonusDice`, its count worked out: {die, count, crew?, team?}.
 * @param {object} state
 * @param {number|null} [state.crew] The crew the vehicle the character is aboard needs; null when they're aboard none.
 * @param {boolean} [state.combat] A started fight the character is in (Seize the Moment's, p84).
 * @param {boolean} [state.acted] Whether anyone has acted this round yet: a round's flip is declared at its beginning
 *   (Seize the Moment, p84; M138).
 * @returns {string}
 */
export function bonusDiceRefusal(spec, { crew = null, combat = false, acted = false } = {}) {
	if (!(Math.trunc(Number(spec?.count)) > 0)) return "noDice";
	if (spec.crew && !(crew >= spec.crew)) return crew === null ? "notAboard" : "smallCrew";
	if (spec.team && !combat) return "noCombat";
	if (spec.flip && combat && acted) return "lateInRound";
	return "";
}

/**
 * The dice each recipient gains: the holder, and with `team` each teammate who can see or hear them (Seize the Moment,
 * p84).
 * @param {object} spec {die, count, lasts, team?}
 * @param {{holder: string, teammates?: string[]}} who Ids.
 * @returns {{id: string, die: number, count: number, lasts: string}[]}
 */
export function bonusDiceGains(spec, { holder, teammates = [] }) {
	const count = Math.max(0, Math.trunc(Number(spec?.count)) || 0);
	if (!count) return [];
	const die = BONUS_DICE_SIZES.includes(Number(spec.die)) ? Number(spec.die) : 6;
	const lasts = BONUS_DICE_LASTS.includes(spec.lasts) ? spec.lasts : "scene";
	const ids = [holder, ...(spec.team ? teammates : [])].filter((id, index, all) => id && all.indexOf(id) === index);
	return ids.map((id) => ({ id, die, count, lasts }));
}

/**
 * Whether the scene counts as dramatic this round (p426): as it is, unless a Tactician made this round their critical
 * moment, which flips it (Seize the Moment, p84).
 * @param {object} input
 * @param {boolean} input.dramatic The scene's own kind.
 * @param {number|null} [input.flipped] The round a critical moment was declared in, if any.
 * @param {number|null} [input.round] The round now; null outside a fight.
 * @returns {boolean}
 */
export function sceneKindThisRound({ dramatic, flipped = null, round = null }) {
	const flips = Number.isInteger(flipped) && Number.isInteger(round) && flipped === round;
	return flips ? !dramatic : Boolean(dramatic);
}

/* -------------------------------------------- */
/*  Eagle Eye (p82)                              */
/* -------------------------------------------- */

/** Feet each point of Eagle Eye's die adds to a range increment (p82). */
export const EAGLE_EYE_FEET = 10;

/**
 * The feet Eagle Eye adds to each 2-handed firearm's and hurled weapon's range increment for the scene (p82).
 * @param {number} total The action die's roll.
 * @returns {number}
 */
export const eagleEyeFeet = (total) => Math.max(0, Math.trunc(Number(total)) || 0) * EAGLE_EYE_FEET;

/* -------------------------------------------- */
/*  All According to Plan (p81)                  */
/* -------------------------------------------- */

/**
 * The attributes a check may use: its own, and those a `keyAttribute` effect lets stand in for its key attribute (All
 * According to Plan's Intelligence, p81), each marked as the effect's so its use is spent when it's picked.
 * @param {string[]} attributes The check's (or the skill's) own.
 * @param {string[]|string|undefined} substitutes The `keyAttribute` effect's values.
 * @returns {{attribute: string, substitute: boolean}[]}
 */
export function attributeChoices(attributes, substitutes) {
	const own = [...new Set(attributes ?? [])];
	const extra = [substitutes ?? []].flat().filter((key) => ATTRIBUTES.includes(key) && !own.includes(key));
	return [...own.map((attribute) => ({ attribute, substitute: false })), ...[...new Set(extra)].map((attribute) => ({ attribute, substitute: true }))];
}

/* -------------------------------------------- */
/*  Lead (p42)                                   */
/* -------------------------------------------- */

/** The actor flag that holds the training lent to them (LentTraining[]). */
export const LENT_TRAINING_FLAG = "lentTraining";

/**
 * @typedef {object} LentTraining A focus or weapon proficiency a Pointman shared for the session (Lead, p42).
 * @property {"proficiency"|"focus"} kind
 * @property {string} key       The proficiency, or the focus skill.
 * @property {string} [focus]   The focus, for a focus skill.
 * @property {string} from      The lender's name.
 * @property {string} until     The session's epoch.
 */

/**
 * The training a character holds from a Lead that's still in force: lent this session.
 * @param {LentTraining[]|undefined} entries The actor's flag.
 * @param {string} session The session's epoch now.
 * @returns {{proficiencies: string[], focuses: Record<string, string[]>}}
 */
export function lentTrainingInForce(entries, session) {
	const proficiencies = new Set();
	const focuses = {};
	for (const entry of entries ?? []) {
		if (!entry || String(entry.until) !== String(session)) continue;
		if (entry.kind === "proficiency" && entry.key) proficiencies.add(entry.key);
		if (entry.kind === "focus" && entry.key && entry.focus) focuses[entry.key] = [...new Set([...(focuses[entry.key] ?? []), entry.focus])];
	}
	return { proficiencies: [...proficiencies], focuses };
}

/**
 * The flag after a Lead adds an entry: those lapsed are dropped, and the same training isn't held twice.
 * @param {LentTraining[]|undefined} entries
 * @param {LentTraining} entry
 * @returns {LentTraining[]}
 */
export function withLentTraining(entries, entry) {
	const same = (other) => other.kind === entry.kind && other.key === entry.key && (other.focus ?? "") === (entry.focus ?? "");
	return [...(entries ?? []).filter((other) => String(other.until) === String(entry.until) && !same(other)), entry];
}

/* -------------------------------------------- */
/*  Special Ops (p27)                            */
/* -------------------------------------------- */

/** How much of an overland trip's time Special Ops leaves (p27). */
export const SPECIAL_OPS_TRIP = 0.75;

/**
 * An overland trip's time cut short (Special Ops, p27): ¾ of it, rounded down to the minute.
 * @param {number} seconds The trip's standard time.
 * @param {number} [scale=SPECIAL_OPS_TRIP]
 * @returns {number} Seconds.
 */
export function shorterTrip(seconds, scale = SPECIAL_OPS_TRIP) {
	const minutes = Math.max(0, Number(seconds) || 0) / 60;
	return Math.floor(minutes * Math.max(0, Number(scale) || 0)) * 60;
}

/* -------------------------------------------- */
/*  Well-Funded (p200)                           */
/* -------------------------------------------- */

/** Dollars Well-Funded produces for each point of Wealth (p200). */
export const WELL_FUNDED_PER_WEALTH = 200;

/**
 * The cash Well-Funded comes up with (p200).
 * @param {number} wealth
 * @param {number} [per=WELL_FUNDED_PER_WEALTH]
 * @returns {number}
 */
export const homeCash = (wealth, per = WELL_FUNDED_PER_WEALTH) => Math.max(0, Math.trunc(Number(wealth)) || 0) * Math.max(0, Number(per) || 0);
