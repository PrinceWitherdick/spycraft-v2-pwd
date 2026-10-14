/**
 * Vehicle qualities beyond heavy armor (p294–297): chaff and flares, reactive
 * armor, flammable, capital scale, drones, point defense, and the qualities
 * that help the people aboard (ejection seats, hot, luxury, camouflaged),
 * which become rules for them as gear's do (module/rules/gear-rules.js).
 * Pure: no Foundry globals. Page numbers are PDF page indexes (printed page + 2).
 */

import { hasQuality } from "./gear-codes.js";

/** Chaff and flares widen thermal- and radar-guided missiles' error range until the round ends (p294). */
export const COUNTERMEASURES_ERROR = 2;

/** The self-guidance kinds chaff and flares confuse (module/rules/combat.js selfGuidance). */
export const COUNTERMEASURE_GUIDANCE = Object.freeze(["infrared", "radar"]);

/** Reactive armor's DR/— against each hit from a tactical weapon's HE or HEAT warhead (p296). */
export const REACTIVE_ARMOR_DR = "2d10";

/** Flammable: the Damage save penalty against fire, and the multiple of fire damage taken (p295). */
export const FLAMMABLE = Object.freeze({ save: -5, scale: 2 });

/** A threat range no roll reaches, for attacks that can't score a critical hit. */
export const NO_THREAT = 21;

/** A drone's weapons' attack penalty (p294). */
export const DRONE_ATTACK_PENALTY = -4;

/** Point defense: a d20 per cluster against a missile hit; these destroy it, and a 1 puts the cluster out for the scene (p296). */
export const POINT_DEFENSE = Object.freeze({ destroy: 18, jam: 1 });

/** The weapon categories that fire warheads: the tactical launchers and mortars, and vehicle weapons (p296, p299–300). */
const WARHEAD_CATEGORIES = Object.freeze(["grenadeLauncher", "rocketLauncher", "missileLauncher", "mortar", "vehicle"]);

/**
 * Whether a hit comes from a tactical weapon's HE or HEAT warhead, which
 * reactive armor answers (p296): a launcher, mortar or vehicle weapon firing
 * HE or HEAT rounds, or its standard explosive round.
 * @param {string} category The weapon's category.
 * @param {string} ammoKind  The round's kind (AMMO_KINDS), "standard" for none.
 * @param {string[]} types   The hit's damage types.
 * @returns {boolean}
 */
export function warheadHit(category, ammoKind, types = []) {
	if (!WARHEAD_CATEGORIES.includes(category)) return false;
	return ["highExplosive", "heat"].includes(ammoKind) || (ammoKind === "standard" && types.includes("explosive"));
}

/**
 * Whether chaff and flares launched this round confuse an attack (p294): a
 * thermal- or radar-guided missile at a vehicle that launched them this round.
 * @param {string|null} guidance selfGuidance's.
 * @param {string} launched  The round the vehicle launched them, "<combat>:<round>", or "".
 * @param {string} now       The current round, the same way.
 * @returns {boolean}
 */
export function confusedByCountermeasures(guidance, launched, now) {
	return Boolean(launched) && launched === now && COUNTERMEASURE_GUIDANCE.includes(guidance);
}

/**
 * Whether capital scale stops an attack's critical hit (p294): unarmed attacks, close range (melee) weapons and
 * firearms never score one against it.
 * @param {{code: string}[]} qualities The target vehicle's.
 * @param {string} kind attackKind's: unarmed, melee, hurled, firearm, explosive.
 * @returns {boolean}
 */
export const capitalScaleBlocks = (qualities, kind) => hasQuality(qualities, "CAP") && ["unarmed", "melee", "firearm"].includes(kind);

/**
 * What flammable does to a fire hit on a vehicle (p295): its damage doubled and its Damage save at −5.
 * @param {{code: string}[]} qualities
 * @param {string} type The damage type.
 * @returns {{scale: number, save: number}}
 */
export function flammableFire(qualities, type) {
	return type === "fire" && hasQuality(qualities, "FLM") ? { ...FLAMMABLE } : { scale: 1, save: 0 };
}

/**
 * The rules a vehicle's qualities give the people aboard (p294–297), as a
 * rule source's rules: the driver of a camouflaged vehicle in its terrain
 * gains +2 with Blend/Stealth and Sneak/Hide; an ejection seat's +6 with the
 * Reflex save to escape it as it's destroyed or crashes; hot's +1 gear with
 * Impress while the target sees it; luxury's +2 with Impress inside for its
 * owner. The book gives ejection seats and hot to the crew, but the system
 * can't tell crew from passengers, so everyone aboard is asked about them
 * (docs/rules/gear.md). A drone's −4 with its weapons is hostModifiers'.
 * @param {{code: string, param: string}[]} qualities
 * @param {object} aboard
 * @param {boolean} aboard.driver Driving it.
 * @param {string} aboard.name  The vehicle's name, for the dialog's boxes.
 * @returns {object[]}
 */
export function aboardRules(qualities, { driver, name }) {
	const rules = [];
	const add = (code, rule) => rules.push({ id: `vehicle-${code}`, ...rule });
	const terrain = (qualities ?? []).find((quality) => quality.code === "CMF")?.param ?? "";
	if (driver && hasQuality(qualities, "CMF")) {
		add("CMF", {
			kind: "modifier", roll: "skill", value: 2, when: { check: ["blend.stealth", "sneak.hide"], ask: true },
			text: `${name} is in its terrain${terrain ? ` (${terrain})` : ""}`
		});
	}
	if (hasQuality(qualities, "EJS")) {
		add("EJS", { kind: "modifier", roll: "save", value: 6, when: { save: "reflex", ask: true }, text: `Ejecting from ${name} as it's destroyed or crashes` });
	}
	if (hasQuality(qualities, "HOT")) {
		add("HOT", { kind: "modifier", roll: "skill", type: "gear", value: 1, when: { skill: "impress", ask: true }, text: `The target can see ${name}` });
	}
	if (hasQuality(qualities, "LUX")) {
		add("LUX", { kind: "modifier", roll: "skill", value: 2, when: { skill: "impress", ask: true }, text: `Taken for the owner of ${name}, inside it` });
	}
	return rules;
}

/**
 * The attack modifiers a weapon takes from the item it's installed in: a drone's −4 (p294).
 * @param {{id: string, name: string, type: string, qualityList?: {code: string}[]}|null} host
 *   The host as the gear rules read it (module/rules/gear-rules.js gearEntryOf).
 * @returns {{label: string, name: string, value: number, ref: string}[]}
 */
export function hostModifiers(host) {
	if (host?.type !== "vehicle" || !hasQuality(host.qualityList, "DRN")) return [];
	return [{ label: "feat", name: host.name, value: DRONE_ATTACK_PENALTY, ref: `gear:${host.id}/drone` }];
}

