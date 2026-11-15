/**
 * Attribute damage (p19), and the cold and heat that deal it (p336, p339).
 * Temporary damage heals at the end of each mission; permanent damage stays
 * until surgery heals it. A score at 0 or below brings a condition of its
 * own, and a Con loss that takes vitality or wounds below 0 turns the rest
 * into subdual or stress. Cold and heat are subdual damage: failing the
 * Fortitude save their subdual calls for also fatigues the character and
 * costs a point of temporary Con (cold) or Str (heat), which can't heal while
 * the exposure lasts. Every 50 points of uninterrupted cold or heat from one
 * source calls for a Fortitude save (DC 15) against a permanent point. Worn
 * armor makes the save against heat's subdual harder. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { ATTRIBUTES } from "../config.js";

/** The attribute each exposure damages (p336, p339). */
export const EXPOSURE = Object.freeze({
	cold: Object.freeze({ attribute: "con" }),
	heat: Object.freeze({ attribute: "str" })
});

/** The attributes a construct takes no damage to (p449; M115). */
export const CONSTRUCT_IMMUNE_ATTRIBUTES = Object.freeze(["int", "wis", "cha"]);

/** The damage types that are exposures. */
export const EXPOSURE_TYPES = Object.freeze(Object.keys(EXPOSURE));

/** Each 50 points of uninterrupted cold or heat from one source call for a Fortitude save against 1 permanent point (p336, p339). */
export const EXPOSURE_INJURY = Object.freeze({ every: 50, dc: 15, loss: 1 });

/** The penalty worn armor gives the Fortitude save against heat's subdual, by armor type (p339). */
export const HEAT_ARMOR_PENALTY = Object.freeze({ P: -2, M: -4, F: -8 });

/**
 * What an attribute at 0 or below does (p19). Wisdom's is either frenzied or
 * terrified, a 50% chance each.
 */
export const ZERO_ATTRIBUTE = Object.freeze({
	str: Object.freeze(["dazed", "sprawled", "helpless"]),
	dex: Object.freeze(["paralyzed"]),
	con: Object.freeze(["dead"]),
	int: Object.freeze(["stunned"]),
	wis: Object.freeze([]),
	cha: Object.freeze(["unconscious"])
});

/**
 * @param {string} key
 * @param {object} [data]
 * @returns {{key: string, data?: object}}
 */
const message = (key, data) => (data ? { key, data } : { key });

/**
 * The heat penalty to the subdual save for the armor worn.
 * @param {string} armorType "P", "M", "F" or "".
 * @returns {number}
 */
export function heatSavePenalty(armorType) {
	return HEAT_ARMOR_PENALTY[armorType] ?? 0;
}

/**
 * An actor's stored attribute damage, with every attribute present.
 * @param {Record<string, {temporary?: number, permanent?: number}>} [damage]
 * @returns {Record<string, {temporary: number, permanent: number}>}
 */
export function attributeDamageOf(damage = {}) {
	return Object.fromEntries(ATTRIBUTES.map((key) => [key, {
		temporary: Math.max(0, Math.trunc(damage?.[key]?.temporary ?? 0)),
		permanent: Math.max(0, Math.trunc(damage?.[key]?.permanent ?? 0))
	}]));
}

/**
 * Points of temporary damage by attribute, to take off the current score.
 * @param {Record<string, {temporary?: number}>} [damage]
 * @returns {Record<string, number>}
 */
export function temporaryLoss(damage) {
	return Object.fromEntries(Object.entries(attributeDamageOf(damage)).map(([key, { temporary }]) => [key, temporary]));
}

/**
 * Points of permanent damage by attribute, to take off the lasting score.
 * @param {Record<string, {permanent?: number}>} [damage]
 * @returns {Record<string, number>}
 */
export function permanentLoss(damage) {
	return Object.fromEntries(Object.entries(attributeDamageOf(damage)).map(([key, { permanent }]) => [key, permanent]));
}

/**
 * The conditions a score at 0 or below brings (p19).
 * @param {string} attribute
 * @param {number} score
 * @param {() => number} [random=Math.random] Wisdom's frenzied-or-terrified coin.
 * @returns {string[]}
 */
export function zeroAttributeConditions(attribute, score, random = Math.random) {
	if (score > 0) return [];
	if (attribute === "wis") return [random() < 0.5 ? "frenzied" : "terrified"];
	return [...(ZERO_ATTRIBUTE[attribute] ?? [])];
}

/** Wisdom at 0 flips its frenzied-or-terrified coin again every 2d10 minutes, twice as long asleep, stunned or
 * unconscious (p19). */
export const WIS_ZERO = Object.freeze({ every: "2d10", doubledBy: Object.freeze(["sleeping", "stunned", "unconscious"]) });

/**
 * The seconds until Wisdom at 0's next flip (p19).
 * @param {number} minutes What WIS_ZERO.every rolled.
 * @param {Iterable<string>} statuses
 * @returns {number}
 */
export function wisZeroSeconds(minutes, statuses) {
	const held = new Set(statuses ?? []);
	return Math.max(1, minutes) * 60 * (WIS_ZERO.doubledBy.some((id) => held.has(id)) ? 2 : 1);
}

/**
 * What happens when attribute damage takes vitality or wounds below 0 (p19):
 * vitality below 0 becomes that much subdual and vitality 0; wounds below 0
 * become that much stress, wounds 0, and the character falls unconscious.
 * Only a track the loss took from 0 or more to below it counts; a dying
 * character's wounds are already below 0.
 * @param {{vitality?: number, wounds?: number}} before
 * @param {{vitality?: number, wounds?: number}} after
 * @returns {{subdual: number, stress: number, vitality: number|null, wounds: number|null, unconscious: boolean}}
 *   `vitality` and `wounds` are the values to set, or null to leave alone.
 */
export function attributeLossOverflow(before, after) {
	const below = (track) => (before[track] ?? 0) >= 0 && (after[track] ?? 0) < 0;
	const vitality = below("vitality");
	const wounds = below("wounds");
	return {
		subdual: vitality ? -after.vitality : 0,
		stress: wounds ? -after.wounds : 0,
		vitality: vitality ? 0 : null,
		wounds: wounds ? 0 : null,
		unconscious: wounds
	};
}

/**
 * A character's uninterrupted exposure to cold and heat, with every type present.
 * @param {Record<string, number>} [exposure]
 * @returns {Record<string, number>}
 */
export function exposureOf(exposure = {}) {
	return Object.fromEntries(EXPOSURE_TYPES.map((type) => [type, Math.max(0, Math.trunc(exposure?.[type] ?? 0))]));
}

/**
 * Cold or heat a hit adds to the character's exposure, and the saves against
 * permanent attribute damage each 50 points passed calls for (p336, p339).
 * @param {Record<string, number>} [exposure] The exposure so far.
 * @param {Record<string, number>} gained     Cold and heat damage this hit dealt.
 * @returns {{exposure: Record<string, number>, changed: boolean, saves: object[]}}
 *   `saves` are SaveRequests (module/rules/hits.js).
 */
export function exposureInjuries(exposure, gained) {
	const before = exposureOf(exposure);
	const after = { ...before };
	const saves = [];
	for (const type of EXPOSURE_TYPES) {
		const added = Math.max(0, Math.trunc(gained?.[type] ?? 0));
		if (!added) continue;
		after[type] = before[type] + added;
		const passed = Math.floor(after[type] / EXPOSURE_INJURY.every) - Math.floor(before[type] / EXPOSURE_INJURY.every);
		for (let index = 0; index < passed; index++) {
			saves.push({
				key: "fortitude",
				dc: EXPOSURE_INJURY.dc,
				reason: message("spycraft.damage.exposureInjury", { type: message(`spycraft.damageTypes.${type}`), total: after[type] }),
				consequence: { type: "attribute", attribute: EXPOSURE[type].attribute, amount: EXPOSURE_INJURY.loss, permanent: true }
			});
		}
	}
	return { exposure: after, changed: EXPOSURE_TYPES.some((type) => after[type] !== before[type]), saves };
}

/* -------------------------------------------- */
/*  Exposure on the clock (p336, p340; M115)     */
/* -------------------------------------------- */

/**
 * How often cold and heat deal their damage, by what carries it and how far the temperature goes (p336, p340). Each
 * row is a band of °F, coldest or hottest last, and its interval in seconds. Cold air: hourly from 1° to 30°, every
 * 10 minutes from 0° to −49°, every 5 minutes at −50° or below. Freezing liquid: each minute from 40° to 60°, each
 * round at 39° or below. Sweltering air: hourly from 90° to 109°, every 10 minutes from 110° to 139°, every 5 minutes
 * at 140° or above. Hot liquid: each minute from 110° to 200°, each round above 200°. `from` is where a band starts
 * (the mildest temperature in it), so a temperature milder than a kind's first band does no damage at all.
 */
export const EXPOSURE_INTERVALS = Object.freeze({
	cold: Object.freeze({
		air: Object.freeze([{ from: 30, every: 3600 }, { from: 0, every: 600 }, { from: -50, every: 300 }]),
		liquid: Object.freeze([{ from: 60, every: 60 }, { from: 39, every: 6 }])
	}),
	heat: Object.freeze({
		air: Object.freeze([{ from: 90, every: 3600 }, { from: 110, every: 600 }, { from: 140, every: 300 }]),
		liquid: Object.freeze([{ from: 110, every: 60 }, { from: 201, every: 6 }])
	})
});

/** The mediums exposure comes through. */
export const EXPOSURE_MEDIUMS = Object.freeze(["air", "liquid"]);

/**
 * The Survival (Wis) check against exposure (p336, p340): once each damage increment, while not fatigued, DC 20; a
 * success doubles the time before the next damage. It's never retried.
 */
export const EXPOSURE_SURVIVAL = Object.freeze({ dc: 20, factor: 2 });

/**
 * How often cold or heat deals its damage at a temperature (p336, p340), or null when it's too mild to harm. Between
 * whole degrees a band runs until the next one starts: 0.5°F in cold air is still hourly.
 * @param {"cold"|"heat"} kind
 * @param {"air"|"liquid"} medium
 * @param {number} degrees °F.
 * @returns {number|null} Seconds between doses.
 */
export function exposureInterval(kind, medium, degrees) {
	const bands = EXPOSURE_INTERVALS[kind]?.[medium];
	const value = Number(degrees);
	if (!bands || !Number.isFinite(value)) return null;
	// Cold bands run downward from their start, heat bands upward.
	const reaches = kind === "cold" ? (band) => value <= band.from : (band) => value >= band.from;
	return bands.filter(reaches).at(-1)?.every ?? null;
}

/**
 * When an exposure's next dose comes (p336, p340): one interval after the last, twice that after a successful Survival
 * check, and twice again for a character who saves against it half as often (Firefighter Training against heat, p208).
 * @param {number} last The world time of the last dose (or of the exposure's start).
 * @param {number} every exposureInterval's seconds.
 * @param {object} [options]
 * @param {boolean} [options.survived=false] This increment's Survival check succeeded.
 * @param {boolean} [options.slower=false] The character's saves come half as often.
 * @returns {number}
 */
export function nextExposure(last, every, { survived = false, slower = false } = {}) {
	return last + every * (survived ? EXPOSURE_SURVIVAL.factor : 1) * (slower ? 2 : 1);
}
