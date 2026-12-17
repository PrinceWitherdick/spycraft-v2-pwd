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
import { attackKind } from "./combat.js";
import { defaultPickCategory } from "./gear.js";
import { SIZE_ORDER, itemSize } from "./gear-codes.js";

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
 * How many of a kind one of the feats' Possessions is, where the gear table sells them in packs: Bug Basics gives 1 bug,
 * where a bug pick is 4 (p210, p228; F-276).
 */
export const KIND_QUANTITY = Object.freeze({ bug: 1 });

/**
 * The Possessions the feats give of one kind each (Bug Basics, Poison Basics, Superior Documentation), as Table 4.2's
 * slots: Caliber ⅓ the career level at most, rounded up (p210–211), which module/rules/gear.js withFavoredGear caps.
 * A kind given singly (KIND_QUANTITY) holds only so many of it: Bug Basics' slot takes 1 bug, not a pack of 4.
 * @param {{kind: string}[]|object} [entries] The "picks" effect `kindPossession`'s values.
 * @param {number} [caliber=1] gear-feats.js pickFeatures' `favoredCaliber`.
 * @returns {{count: number, caliber: number, kind: string, quantity?: number}[]}
 */
export function kindPossessions(entries, caliber = 1) {
	const counts = new Map();
	for (const entry of [entries ?? []].flat()) {
		if (POSSESSION_KINDS.includes(entry?.kind)) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
	}
	return [...counts].map(([kind, count]) => ({ count, caliber, kind, ...(KIND_QUANTITY[kind] ? { quantity: KIND_QUANTITY[kind] } : {}) }));
}

/**
 * The quantity a new Possession comes in when it fills one of the feats' slots of one kind that holds only so many
 * (Bug Basics' 1 bug, p210; F-276): an open slot of its kind and Caliber, else null for the item's own.
 * @param {{kind?: string, caliber: number, count: number, used: number, quantity?: number}[]} slots fitPossessions's.
 * @param {string} kind The new item's gear kind.
 * @param {number} caliber Its Caliber.
 * @returns {number|null}
 */
export function kindSlotQuantity(slots, kind, caliber) {
	return openKindSlot(slots, kind, caliber)?.quantity ?? null;
}

/** fitPossessions's open slot of a kind given singly that an item of the kind and Caliber goes in, if any. */
const openKindSlot = (slots, kind, caliber) => (slots ?? []).find((entry) => entry.kind === kind && entry.quantity && entry.used < entry.count && entry.caliber >= caliber);

/**
 * A new Possession's data as it comes when it fills one of the feats' slots of one kind given singly (kindSlotQuantity):
 * that many, its pack's "(×4)" off its name, and the slot marked used, so the next of its kind goes elsewhere. The
 * builder's picker and an archetype's Possessions both take Bug Basics' bug so (p210; F-276).
 * @param {{name: string, system: {quantity?: number, caliber?: number}}} data Changed in place.
 * @param {object[]} slots fitPossessions's, changed in place.
 * @param {string} kind The item's gear kind (module/rules/gear-kinds.js gearKindOf).
 * @returns {boolean} Whether it fills such a slot.
 */
export function takeSingly(data, slots, kind) {
	const slot = openKindSlot(slots, kind, Number(data.system.caliber) || 1);
	if (!slot) return false;
	slot.used += 1;
	if ((Number(data.system.quantity) || 1) > slot.quantity) {
		data.system.quantity = slot.quantity;
		data.name = data.name.replace(/\s*\(×\d+\)/, "");
	}
	return true;
}

/**
 * The range increment of a bug the character plants (Bug Basics, p210): twice as long.
 * @param {number|null} increment Feet.
 * @param {number} [scale=1] The owner's `bugRangeScale`.
 * @returns {number|null}
 */
export const bugIncrement = (increment, scale = 1) => (increment ? Math.ceil(increment * Math.max(1, Number(scale) || 1)) : increment);

/* -------------------------------------------- */
/*  Free picks (M107)                            */
/* -------------------------------------------- */

/**
 * The biggest Size a free pick allows at a stage: Wildcard Gear's Tiny, Small at Level 20 (p41), Wildcard Gadget's Tiny
 * Housing, Small at Level 10 (p78). `maxSize` is one letter, or one for each stage.
 * @param {string|string[]|undefined} maxSize
 * @param {number} [stage=1]
 * @returns {string} "" for no limit.
 */
export function freePickSize(maxSize, stage = 1) {
	if (!maxSize) return "";
	const sizes = [maxSize].flat();
	return sizes[Math.min(sizes.length, Math.max(1, Math.trunc(stage) || 1)) - 1] ?? "";
}

/**
 * Whether a compendium entry may be what a free pick brings (module/actions/origin-rules.js freePickEntries). A pick:
 * - names one item (`name` and `caliber`, or `atMission` for the mission's Caliber: Bag Full of Guns, p86);
 * - or lets the player choose, up to `maxCaliber` (or the mission's with `upToMission`), among a weapon `kind` or
 *   "armor" (p20, p51), the `categories` of gear pick (Wildcard Gear's Combat, Electronic and Tradecraft gear and
 *   1-Mechanism gadgets, p41: Combat read as the weapons), the items it `names` (Trap Door's dossier or cover identity,
 *   p38) or the kits of a `kitGrade` (Tool Shed's Grade III, p199);
 * - and may cap their Size (`maxSize`, freePickSize) and Power Rating (`maxPower`). An entry with no Size of its own
 *   passes the Size cap, the GC judging what it fits in.
 * What only Reputation or Net Worth buys is no pick's to bring, free or not (p227; M120): its table lists it past
 * Caliber V, under the same name as picks a Caliber or two lower. Only a pick that names it brings it: Eye in the Sky's
 * keyhole reconnaissance (p50), the Playboy's gaggle of civilians (p26) and Trap Door's dossiers and cover identities
 * past Caliber V's Power Rating (p38) are Reputation entries the rule itself hands out (F-197, F-326). Where the name
 * is a pick's too, the pick's comes first (freePickChoices).
 * @param {{name: string, type: string, system?: object}} entry
 * @param {object} pick The rule's `freePick`, its counts worked out.
 * @param {{missionCaliber?: number}} [now]
 * @returns {boolean}
 */
export function freePickFits(entry, pick, { missionCaliber = 1 } = {}) {
	const system = entry?.system ?? {};
	if (system.reputationOnly && !pick.name && !pick.names) return false;
	const caliber = Number(system.caliber) || 0;
	const name = String(entry?.name ?? "").toLowerCase();
	if (pick.name) return name === String(pick.name).toLowerCase() && caliber === (pick.atMission ? missionCaliber : Number(pick.caliber));
	const top = pick.upToMission ? missionCaliber : Number(pick.maxCaliber);
	if (!(caliber >= 1) || (Number.isFinite(top) && top >= 1 && caliber > top)) return false;
	if (pick.names && ![pick.names].flat().some((wanted) => String(wanted).toLowerCase() === name)) return false;
	if (pick.kitGrade && !(entry.type === "kit" && Number(system.grade) === Number(pick.kitGrade))) return false;
	if (pick.kind && (pick.kind === "armor" ? entry.type !== "armor" : attackKind(system.category) !== pick.kind)) return false;
	if (pick.categories && ![pick.categories].flat().includes(defaultPickCategory(entry.type, system.category ?? ""))) return false;
	const size = freePickSize(pick.maxSize, pick.stage);
	// A Mechanism has no Size: its gadget takes its Housing's.
	const own = entry.type === "mechanism" ? "" : itemSize({ type: entry.type, system });
	if (size && own && SIZE_ORDER.indexOf(own) > SIZE_ORDER.indexOf(size)) return false;
	if (pick.maxPower != null) {
		const power = Number.parseInt(system.powerRating, 10);
		if (!Number.isFinite(power) || power > Number(pick.maxPower)) return false;
	}
	return true;
}

/**
 * The entries a free pick may bring, of those given (freePickFits): a pick naming one item finds the one a pick buys
 * before its namesake only Reputation or Net Worth buys (Bag Full of Guns' Smuggling at Caliber V, p86), and that
 * namesake only when it's all there is (Eye in the Sky's keyhole reconnaissance, p50; F-197).
 * @template {{name: string, type: string, system?: object}} T
 * @param {T[]} entries
 * @param {object} pick
 * @param {{missionCaliber?: number}} [now]
 * @returns {T[]}
 */
export function freePickChoices(entries, pick, now) {
	const fits = (entries ?? []).filter((entry) => freePickFits(entry, pick, now));
	if (!pick.name) return fits;
	const bought = fits.filter((entry) => !entry.system?.reputationOnly);
	return bought.length ? bought : fits;
}
