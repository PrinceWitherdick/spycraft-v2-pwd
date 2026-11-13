/**
 * Gear the character requests, and the Possessions feats add (M71). "Requesting" is choosing gear as mission gear in the
 * Intel Phase, or gaining it with a Request check or a Reputation pick (p221–225: Kevin "requests" his M16). What the
 * feats add comes once, as the item reaches the agent:
 * - doubled shots, the reloads its stockpile comes with (Guided Weapon Basics, Rock and Roll!, Style Over Caliber,
 *   p183–185);
 * - 1 more grenade (Grenade Basics, p183), twice the bugs (Bug Basics, p210);
 * - 1 more dose of a poison (Poison Basics, p211);
 * - a cover identity's Power Rating 1 higher, 10 at most (Superior Documentation, p211).
 * Bug Basics, Poison Basics and Superior Documentation each give 1 Possession of one kind, its Caliber ⅓ the career
 * level at most (rounded up). Pure functions with no Foundry dependency. Page numbers are PDF page indexes (printed
 * page + 2).
 */
import { MAX_POWER_RATING } from "./check-dcs.js";

/** The pick sources of gear the character requested: mission gear, the team pick, a Request, a Reputation pick (p221–224). */
export const REQUESTED_SOURCES = Object.freeze(["mission", "team", "request", "reputation"]);

/**
 * The item flag that records what an item gained as it was requested ({power}), and that it was given: it comes once
 * (module/actions/gear-arrivals.js).
 */
export const REQUESTED_FLAG = "requested";

/** The kinds of item a feat's Possession may be (p210–211). */
export const POSSESSION_KINDS = Object.freeze(["bug", "injector", "coverIdentity", "diseaseSample"]);

/**
 * What a requested item is, for the "requested" rules' circumstances: a weapon's descriptor (module/rules/feat-rules.js
 * weaponDescriptor) with whether it fires on full auto, and the gear kind it is. Ammunition reads as the weapon it's for.
 * @param {object} input
 * @param {object|null} [input.weapon] The weapon's descriptor, or the one the ammunition is for; null for other gear.
 * @param {string[]} [input.fireModes] That weapon's fire modes ("S", "B", "F").
 * @param {string} [input.gearKind] module/rules/gear-kinds.js's `itemKind`.
 * @returns {{weapon: object|null, gearKind: string}}
 */
export function requestedContext({ weapon = null, fireModes = [], gearKind = "" } = {}) {
	return {
		weapon: weapon ? { ...weapon, autofire: (fireModes ?? []).includes("F") } : null,
		gearKind: gearKind ?? ""
	};
}

/**
 * @typedef {object} RequestedItem What an arriving item holds that the feats may add to.
 * @property {string} type         The item's type.
 * @property {number} quantity
 * @property {number|null} reloads The reloads its stockpile comes with (a weapon's code's, or its ammunition's stockpiles'); null for none.
 * @property {number|null} doses   A Poison pick's doses; null for none.
 * @property {number|null} power   Its Power Rating; null for none.
 */

/**
 * What the character's "requested" effects add to an item they requested.
 * @param {RequestedItem} item
 * @param {object} effects ruleEffects(rules, "requested", requestedContext(...)).effects.
 * @returns {{quantity?: number, reloads?: number, doses?: number, power?: number}} Only what changes: the new quantity,
 *   reloads and doses, and how much the Power Rating rises.
 */
export function requestedChanges(item, effects = {}) {
	const changes = {};
	const count = (value) => Math.max(0, Math.trunc(Number(value)) || 0);
	const scale = Math.max(1, Number(effects.requestQuantityScale) || 1);
	const extra = count(effects.requestExtra);
	if (scale > 1 || extra) changes.quantity = Math.max(1, count(item.quantity)) * scale + extra;
	const shots = Math.max(1, Number(effects.requestShotScale) || 1);
	if (shots > 1 && item.reloads != null) changes.reloads = count(item.reloads) * shots;
	const doses = count(effects.requestDoses);
	if (doses && item.doses != null) changes.doses = count(item.doses) + doses;
	const power = count(effects.requestPower);
	// The rise, which the item keeps beside its printed Power Rating.
	const rise = power && item.power != null ? Math.max(0, Math.min(MAX_POWER_RATING, item.power + power) - item.power) : 0;
	if (rise) changes.power = rise;
	return changes;
}

/**
 * Whether an item is the kind a feat's Possession must be (p210–211): a bug, an item with the injector quality, a cover
 * identity.
 * @param {string} kind One of POSSESSION_KINDS.
 * @param {{gearKind?: string, qualities?: string[]}} item
 * @returns {boolean}
 */
export function possessionKindOf(kind, item) {
	if (kind === "injector") return (item?.qualities ?? []).includes("INJ");
	return POSSESSION_KINDS.includes(kind) && item?.gearKind === kind;
}

/**
 * The Possessions the feats give of one kind each (Bug Basics, Poison Basics, Superior Documentation), as Table 4.2's
 * slots: Caliber ⅓ the career level at most, rounded up (p210–211), which module/rules/gear.js withFavoredGear caps.
 * @param {{kind: string}[]|object} [entries] The "picks" effect `kindPossession`'s values.
 * @param {number} [caliber=1] gear-feats.js pickFeatures' `favoredCaliber`.
 * @returns {{count: number, caliber: number, kind: string}[]}
 */
export function kindPossessions(entries, caliber = 1) {
	const counts = new Map();
	for (const entry of [entries ?? []].flat()) {
		if (POSSESSION_KINDS.includes(entry?.kind)) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
	}
	return [...counts].map(([kind, count]) => ({ count, caliber, kind }));
}

/**
 * The range increment of a bug the character plants (Bug Basics, p210): twice as long.
 * @param {number|null} increment Feet.
 * @param {number} [scale=1] The owner's `bugRangeScale`.
 * @returns {number|null}
 */
export const bugIncrement = (increment, scale = 1) => (increment ? Math.ceil(increment * Math.max(1, Number(scale) || 1)) : increment);
