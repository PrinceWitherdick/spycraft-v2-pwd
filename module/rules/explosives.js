import { blastFeet } from "./areas.js";
import { parseComplexity } from "./gear-codes.js";

/**
 * Explosives (p314–315, Table 4.61 on p271–276): setting a charge, mine or
 * bomb, disarming one, building a bomb from raw explosives, and the
 * detonators and blasting caps that set them off. Page numbers are PDF page
 * indexes (printed page + 2).
 */

/** Seconds in a combat round (p325). */
const ROUND = 6;

/**
 * Setting a charge (p314): a 1-minute attack check against no target, with Int and the
 * Explosives proficiency; −4 gear without a demolitions kit. The disarm DC is its result + 4.
 */
export const SETTING = Object.freeze({ rounds: 60 / ROUND, criticalRounds: 2, noKit: -4, disarmMargin: 4 });

/** The kit whose absence costs a setting check 4 (p314). */
export const DEMOLITIONS_KIT = "Demolitions Kit";

/**
 * How long setting takes after its check (p314): a threat halves it, a critical
 * hit makes it 2 rounds, an error doubles it, and a critical miss sets it off at once.
 * @param {{threat?: boolean, critical?: boolean, error?: boolean, criticalFailure?: boolean}} outcome
 * @returns {{rounds: number|null, detonates: boolean}}
 */
export function settingTime({ threat = false, critical = false, error = false, criticalFailure = false } = {}) {
	if (criticalFailure) return { rounds: null, detonates: true };
	if (critical) return { rounds: SETTING.criticalRounds, detonates: false };
	if (threat) return { rounds: SETTING.rounds / 2, detonates: false };
	return { rounds: error ? SETTING.rounds * 2 : SETTING.rounds, detonates: false };
}

/**
 * The Security/Disable DC to disarm a charge: the setting check's result + 4 (p314).
 * @param {number|null} result
 * @returns {number|null}
 */
export function disarmDc(result) {
	return Number.isFinite(result) ? result + SETTING.disarmMargin : null;
}

/**
 * What an explosive weapon is: a pre-made charge or mine, used as is; a raw
 * explosive, which must be built into a bomb before it's set; or a bomb (p314).
 * @param {string} name
 * @param {string} [stored=""] The form entered on the item, which wins over the name.
 * @returns {"charge"|"raw"|"bomb"}
 */
export function explosiveForm(name, stored = "") {
	if (stored) return stored;
	if (/^\s*bomb\b/i.test(name ?? "")) return "bomb";
	return /^\s*(charge|mine)\b/i.test(name ?? "") ? "charge" : "raw";
}

/**
 * What sets a charge off:
 * - remote: its setter fires it (a radio or an electric blasting cap);
 * - timer: it goes off after a time set (a timer or a fuse);
 * - contact: whoever steps on it or trips its wire sets it off;
 * - removal: lifting it sets it off (a booby trap).
 */
export const TRIGGERS = Object.freeze(["remote", "timer", "contact", "removal"]);

/**
 * @typedef {object} Detonator
 * @property {boolean} cap       A blasting cap, which starts the explosion rather than triggering it.
 * @property {boolean} electric
 * @property {string[]} triggers For a detonator; none for a cap.
 */

/**
 * A detonator or blasting cap of Table 4.61, from its name (p276, p315).
 * @param {string} name
 * @returns {Detonator|null} Null for anything else, det cord included.
 */
export function detonatorOf(name) {
	const text = String(name ?? "").toLowerCase();
	if (!/detonator/.test(text)) return null;
	if (/blasting cap/.test(text)) return { cap: true, electric: !/non-electric/.test(text), triggers: [] };
	const boobyTrap = /booby trap/.test(text);
	if (/radio/.test(text)) return { cap: false, electric: true, triggers: ["remote"] };
	if (/timer/.test(text)) return { cap: false, electric: true, triggers: ["timer"] };
	if (/fuse/.test(text)) return { cap: false, electric: false, triggers: ["timer"] };
	if (/dual-mode/.test(text)) return { cap: false, electric: false, triggers: ["contact"] };
	if (/pressure/.test(text)) return { cap: false, electric: false, triggers: boobyTrap ? ["contact", "removal"] : ["contact"] };
	if (/tripwire/.test(text)) return { cap: false, electric: false, triggers: boobyTrap ? ["removal"] : ["contact"] };
	return null;
}

/**
 * What sets off a pre-made charge or mine, which comes with its own detonator (p314):
 * a breaching charge's electrical detonator, a satchel charge's timer, a mine's
 * pressure plate or tripwire, a directional mine's blasting cap or tripwire.
 * @param {string} name
 * @returns {string[]}
 */
export function chargeTriggers(name) {
	const text = String(name ?? "").toLowerCase();
	if (/satchel/.test(text)) return ["timer"];
	if (/breaching/.test(text)) return ["remote"];
	if (/directional/.test(text)) return ["remote", "contact"];
	if (/^\s*mine\b/.test(text)) return ["contact"];
	return ["remote"];
}

/**
 * A directional mine sprays its blast one way, sparing anyone to its sides or rear (p314).
 * @param {string} name
 * @returns {boolean}
 */
export const directional = (name) => /directional/i.test(name ?? "");

/**
 * Whether a bomb's detonators can fire it: at least 1 detonator, and a blasting cap
 * of the same kind (electric or non-electric) for each (p314).
 * @param {Detonator[]} parts
 * @returns {{ok: boolean, detonators: number, caps: number, unpaired: number}}
 */
export function wiring(parts) {
	const count = (cap, electric) => parts.filter((part) => part && part.cap === cap && part.electric === electric).length;
	const unpaired = Math.max(0, count(false, true) - count(true, true)) + Math.max(0, count(false, false) - count(true, false));
	const detonators = parts.filter((part) => part && !part.cap).length;
	const caps = parts.filter((part) => part?.cap).length;
	return { ok: detonators > 0 && unpaired === 0, detonators, caps, unpaired };
}

/** Damage dice, smallest first, for a bomb's growing dice (p315). */
const DICE = Object.freeze([4, 6, 8, 10, 12]);

/** The most dice, and the biggest die, a bomb's damage grows to (p315). */
export const BOMB_LIMITS = Object.freeze({ dice: 10, die: 12, flat: 2, unitsPerSquare: 3 });

/**
 * A bomb's damage from its units of raw explosive (p315): each unit after the
 * first adds a die (to 10 dice), then steps the die up (to d12), then adds +2.
 * @param {string} formula One unit's damage, such as "5d6".
 * @param {number} units
 * @returns {string} The formula, unchanged if it isn't plain dice.
 */
export function bombDamage(formula, units) {
	const match = String(formula ?? "").trim().match(/^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/);
	if (!match) return formula;
	let count = Number(match[1]);
	let die = Number(match[2]);
	let flat = Number(match[3] ?? 0);
	for (let extra = 1; extra < Math.max(1, Math.trunc(units)); extra++) {
		if (count < BOMB_LIMITS.dice) count++;
		else if (die < BOMB_LIMITS.die) die = DICE.find((size) => size > die) ?? BOMB_LIMITS.die;
		else flat += BOMB_LIMITS.flat;
	}
	return flat ? `${count}d${die} + ${flat}` : `${count}d${die}`;
}

/**
 * A bomb's blast increment in feet: 1 square more per 3 full units after the first (p315).
 * @param {string} param The blast quality's parameter, such as "15 ft.".
 * @param {number} units
 * @returns {number|null}
 */
export function bombBlastFeet(param, units) {
	const feet = blastFeet(param);
	if (feet == null) return null;
	return feet + 5 * Math.floor(Math.max(0, Math.trunc(units) - 1) / BOMB_LIMITS.unitsPerSquare);
}

/**
 * Building a bomb (p315, p151, p141): a Science/Chemistry Complex Task with the
 * components' highest Caliber, Complexity DC and complexity error range, the DC
 * 1 higher per detonator, blasting cap and unit of raw explosive, and twice the
 * Caliber in Challenges.
 * @param {object} input
 * @param {{complexity: string, caliber?: number}} input.explosive
 * @param {{complexity: string, caliber?: number}[]} input.parts Detonators and blasting caps.
 * @param {number} input.units
 * @returns {{dc: number|null, error: number, caliber: number, challenges: number}}
 */
export function bombBuild({ explosive, parts, units }) {
	const all = [explosive, ...parts].filter(Boolean);
	const complexities = all.map((entry) => parseComplexity(entry.complexity));
	const dcs = complexities.map((entry) => entry.dc).filter(Number.isFinite);
	const caliber = Math.max(1, ...all.map((entry) => entry.caliber ?? 0));
	return {
		dc: dcs.length ? Math.max(...dcs) + parts.length + Math.max(1, Math.trunc(units)) : null,
		error: Math.max(0, ...complexities.map((entry) => entry.error ?? 0)),
		caliber,
		challenges: caliber * 2
	};
}

/**
 * Whether a blasting cap someone carries must make a Damage save against a hit,
 * and against how much: an electric cap against electrical damage; a non-electric
 * one against fire, and against half of any collision or falling damage, rounded
 * down (p315).
 * @param {Detonator} cap
 * @param {string[]} types The hit's damage types.
 * @param {number} amount
 * @returns {number|null} The damage it saves against, or null when it needn't save.
 */
export function capExposure(cap, types, amount) {
	if (!cap?.cap) return null;
	if (cap.electric) return types.includes("electric") ? amount : null;
	if (types.includes("fire")) return amount;
	if (types.includes("collision") || types.includes("falling")) return Math.floor(amount / 2);
	return null;
}

/**
 * The damage types a susceptible explosive goes off from (SUS, p304).
 * @param {{code: string, param?: string}[]} qualities
 * @returns {string[]}
 */
export function susceptibleTypes(qualities) {
	const quality = (qualities ?? []).find((entry) => entry.code === "SUS");
	return quality?.param ? String(quality.param).toLowerCase().split(/[,/]|\band\b/).map((word) => word.trim()).filter(Boolean)
		.map((word) => (word === "electrical" ? "electric" : word)) : [];
}

/** A blasting cap's Damage save bonus: an explosive's (Table 4.77). */
export const CAP_SAVE = 2;

/** The ways a directional mine may face, as canvas angles (0° east, 90° south): N, NE, E, SE, S, SW, W, NW. */
export const COMPASS = Object.freeze([270, 315, 0, 45, 90, 135, 180, 225]);
