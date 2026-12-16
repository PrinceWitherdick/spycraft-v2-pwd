/**
 * M92: gear you call your own. Pure parts; module/actions/own-gear.js is the Foundry side.
 *
 * - Favored Gear (p199): each copy of the feat names one Possession, of Caliber ⅓ the career level at most (rounded
 *   up). As each session starts, an item above the mission's Caliber costs the difference in action dice, or the
 *   item for the rest of the mission; one below it gives the difference in dice that boost only skill checks made
 *   with it and activate only threats made with it.
 * - Signature Gear names one favored item, and Trademark Gear one Signature Gear item (p199). Trademark Gear's boosts
 *   roll 2 dice a die.
 * - Clean and Polished (p199): a Possession away from its owner for more than 24 hours loses the feat's benefit until
 *   they spend 1 hour cleaning and readjusting it.
 * - Mother Hen (p199): when a Possession the character is touching takes damage, a Reflex save against the damage
 *   moves half of it, rounded up, to the character. Their DR counts against it unless the item is armor they wear.
 *
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { caliberNumeral } from "./wealth.js";

/**
 * The feats whose picks name the character's own items (p199), each known by a rule key only its own rules carry
 * (packs/src/feats), so a renamed or translated copy still counts.
 */
const OWN_GEAR_KEYS = Object.freeze({ favored: "favoredGear", signature: "unbreakable", trademark: "damageDoubleBoost" });

/** How long a Possession may be away before Clean and Polished lapses on it, in seconds (p199). */
export const AWAY_LIMIT = 24 * 3600;

/** How long cleaning and readjusting a Possession takes, in hours (p199). */
export const CLEAN_HOURS = 1;

/**
 * What a favored item does as a session starts (p199): the action dice it costs when its Caliber is above the
 * mission's, or the dice it gives when below. Never both.
 * @param {number} itemCaliber
 * @param {number} missionCaliber
 * @returns {{owe: number, gain: number}}
 */
export function favoredSessionDice(itemCaliber, missionCaliber) {
	const difference = (Math.trunc(itemCaliber) || 0) - (Math.trunc(missionCaliber) || 0);
	return { owe: Math.max(0, difference), gain: Math.max(0, -difference) };
}

/**
 * Each own-gear feat's copy's pick, in order (blank and unpicked copies left out): its name, and the one item it names
 * (`pickItem`, the item's id; "" for a pick only typed, or made before the feats named an item, F-153).
 * @param {{rules?: {key?: string}[], pick?: string, pickItem?: string}[]} feats
 * @param {"favored"|"signature"|"trademark"} which
 * @returns {{pick: string, item: string}[]}
 */
export const ownGearPickEntries = (feats, which) => (feats ?? [])
	.filter((feat) => (feat.rules ?? []).some((rule) => rule?.key === OWN_GEAR_KEYS[which]) && String(feat.pick ?? "").trim())
	.map((feat) => ({ pick: String(feat.pick).trim(), item: String(feat.pickItem ?? "").trim() }));

/**
 * The names each own-gear feat's copies pick, in order (blank and unpicked copies left out).
 * @param {{rules?: {key?: string}[], pick?: string}[]} feats
 * @param {"favored"|"signature"|"trademark"} which
 * @returns {string[]}
 */
export const ownGearPicks = (feats, which) => ownGearPickEntries(feats, which).map((entry) => entry.pick);

/**
 * The Possession a feat's pick names (p199): the one item it names by id, where it names one the inventory holds;
 * otherwise the first Possession of its exact name (case aside), as a pick typed or made before F-153 reads.
 * @template {{id?: string, name: string, source: string}} T
 * @param {T[]} inventory
 * @param {string} pick
 * @param {string} [item] The pick's item id (`pickItem`).
 * @returns {T|null}
 */
export function pickedPossession(inventory, pick, item = "") {
	const possessions = (inventory ?? []).filter((entry) => entry.source === "possession");
	if (item) {
		const named = possessions.find((entry) => entry.id === item);
		if (named) return named;
	}
	return possessions.find((entry) => String(entry.name).toLowerCase() === String(pick).toLowerCase()) ?? null;
}

/**
 * What a Possession pick keeps (F-153, p199: each of these feats chooses 1 item): a value that is one of the agent's
 * Possessions' ids, as the pick's select offers them, keeps that item's name as the pick and its id as `pickItem`;
 * anything else is a typed name, which names no one item.
 * @param {string} value
 * @param {{id: string, name: string}[]} possessions The agent's Possessions.
 * @returns {{pick: string, pickItem: string}}
 */
export function possessionPick(value, possessions) {
	const text = String(value ?? "").trim();
	const item = (possessions ?? []).find((entry) => entry.id === text);
	return item ? { pick: item.name, pickItem: item.id } : { pick: text, pickItem: "" };
}

/**
 * A Possession pick's select (F-153): each of the agent's Possessions by id, two of one name told apart by a count, and
 * which is chosen: the item the pick names, else the first Possession of its name (a pick made before F-153), else the
 * typed name, kept as an option of its own so opening the feat doesn't lose it.
 * @param {{id: string, name: string}[]} possessions
 * @param {{pick?: string, pickItem?: string}} feat
 * @returns {{options: {value: string, label: string}[], selected: string}}
 */
export function possessionPickChoices(possessions, { pick = "", pickItem = "" } = {}) {
	const sorted = [...(possessions ?? [])].sort((a, b) => a.name.localeCompare(b.name));
	const counts = new Map();
	for (const entry of sorted) counts.set(entry.name.toLowerCase(), (counts.get(entry.name.toLowerCase()) ?? 0) + 1);
	const seen = new Map();
	const options = sorted.map((entry) => {
		const key = entry.name.toLowerCase();
		if (counts.get(key) < 2) return { value: entry.id, label: entry.name };
		seen.set(key, (seen.get(key) ?? 0) + 1);
		return { value: entry.id, label: `${entry.name} (${seen.get(key)})` };
	});
	const chosen = pickedPossession(sorted.map((entry) => ({ ...entry, source: "possession" })), pick, pickItem);
	if (chosen) return { options, selected: chosen.id };
	return { options: pick ? [...options, { value: pick, label: pick }] : options, selected: pick };
}

/**
 * Whether the own-gear feats' picks hold together (p199): each Favored Gear copy names a Possession no higher than
 * its Caliber limit, no two name the same item, each Signature Gear copy names a favored item, and Trademark Gear
 * names a Signature Gear item. Each problem is a warning key and its data.
 * @param {object} input
 * @param {{rules?: {key?: string}[], pick?: string}[]} input.feats
 * @param {{name: string, source: string, caliber: number}[]} input.inventory
 * @param {number} input.favoredCaliber The highest Caliber a favored item may have (⅓ the career level, rounded up).
 * @returns {{key: string, data: object}[]}
 */
export function ownGearWarnings({ feats, inventory, favoredCaliber }) {
	const warnings = [];
	// Each pick as the item it names (F-153): two Possessions of one name are two items, so each may be favored.
	const identity = (entry) => {
		const item = pickedPossession(inventory, entry.pick, entry.item);
		return item ? `item:${item.id ?? item.name.toLowerCase()}` : `name:${entry.pick.toLowerCase()}`;
	};
	const favored = ownGearPickEntries(feats, "favored");
	for (const { pick, item: id } of favored) {
		const item = pickedPossession(inventory, pick, id);
		if (!item) warnings.push({ key: "spycraft.warnings.favoredNotPossession", data: { name: pick } });
		// Caliber I, as the rest of the system writes it (F-157).
		else if (item.caliber > favoredCaliber) warnings.push({ key: "spycraft.warnings.favoredCaliber", data: { name: pick, caliber: caliberNumeral(favoredCaliber) } });
	}
	const favoredKeys = favored.map(identity);
	const repeated = favored.filter((entry, index) => favoredKeys.indexOf(favoredKeys[index]) !== index).map((entry) => entry.pick);
	if (repeated.length) warnings.push({ key: "spycraft.warnings.favoredRepeated", data: { names: [...new Set(repeated)].join(", ") } });
	const signature = ownGearPickEntries(feats, "signature");
	const favoredSet = new Set(favoredKeys);
	for (const entry of signature) {
		if (!favoredSet.has(identity(entry))) warnings.push({ key: "spycraft.warnings.signatureNotFavored", data: { name: entry.pick } });
	}
	const signatureSet = new Set(signature.map(identity));
	for (const entry of ownGearPickEntries(feats, "trademark")) {
		if (!signatureSet.has(identity(entry))) warnings.push({ key: "spycraft.warnings.trademarkNotSignature", data: { name: entry.pick } });
	}
	return warnings;
}

/** The flag on a favored item set aside for the mission, {mission} (p199): the gear data model's `setAside` reads it. */
export const ASIDE_FLAG = "favoredAside";

/**
 * The flag on an item left behind for a Confront's fight, the fight's combat id (p387; M123): only Possessions are
 * carried there, so the item is set aside while that combat lasts.
 */
export const CONFRONT_FLAG = "confrontAside";

/** The item types a Confront leaves behind unless they're Possessions (p387): weapons and armor. */
export const CONFRONT_TYPES = Object.freeze(["weapon", "armor"]);

/**
 * Whether a Confront leaves an agent's item behind (p387): a weapon or armor that isn't one of their Possessions, as a
 * pick source the agent keeps says (module/rules/gear.js PERSONAL_SOURCES).
 * @param {string} type The item's type.
 * @param {string} source Its pick source.
 * @param {string[]} personal The sources that are Possessions.
 * @returns {boolean}
 */
export const leftForConfront = (type, source, personal) => CONFRONT_TYPES.includes(type) && !personal.includes(source);

/**
 * Dice held apart that a check card may spend (p199): those that aren't tied to an item, and those tied to the item
 * the check was made with (the card's `madeWith`: a skill check's Made with pick, an attack's weapon). On an attack
 * check a favored item's dice only activate threats, since an attack isn't a skill check, so they're marked
 * `threatOnly`. The favored item is a Possession, so an item of its name that isn't one (mission gear, say) is passed over
 * (F-153): the card's `madeWithSource` names its pick source (a card from before it was kept has none, and counts).
 * @template {{item?: string}} T
 * @param {T[]} extra The roller's dice held apart.
 * Dice kept with the item's id (`itemId`) go only to a card made with that very item (its `madeWithId`; F-153).
 * @param {{madeWith?: string, madeWithId?: string, madeWithSource?: string, attack?: object}} state The card's.
 * @returns {(T & {threatOnly?: boolean})[]}
 */
export function cardDice(extra, state) {
	const possession = state?.madeWithSource === undefined || state.madeWithSource === "possession";
	const used = possession ? String(state?.madeWith ?? "").toLowerCase() : "";
	return (extra ?? []).flatMap((entry) => {
		if (!entry.item) return [entry];
		if (!used || String(entry.item).toLowerCase() !== used) return [];
		// The one item the dice are for, where both say which (F-153): another item of its name gets none.
		if (entry.itemId && state.madeWithId && entry.itemId !== state.madeWithId) return [];
		return [state.attack ? { ...entry, threatOnly: true } : entry];
	});
}

/**
 * Whether Clean and Polished has lapsed on a Possession (p199): it's been away from its owner for more than 24 hours,
 * and hasn't been cleaned since. The item keeps only when it was set down (awayRecord): a carried item still holding
 * it was picked up too late.
 * @param {{awaySince?: number|null, carried?: boolean}} item
 * @param {number} now The world time, in seconds.
 * @returns {boolean}
 */
export function polishLapsed({ awaySince = null, carried = true }, now) {
	if (!Number.isFinite(awaySince)) return false;
	return carried || now - awaySince > AWAY_LIMIT;
}

/**
 * What a change to whether a Possession is carried does to when it was set down (p199): set down, it's away from now
 * (or still from when it lapsed); picked up within 24 hours, it was never away; picked up later, it keeps the time, so
 * its benefit stays lapsed until it's cleaned.
 * @param {number|null} awaySince
 * @param {boolean} carried Whether it's carried after the change.
 * @param {number} now The world time, in seconds.
 * @returns {number|null}
 */
export function awayRecord(awaySince, carried, now) {
	const away = Number.isFinite(awaySince);
	if (!carried) return away ? awaySince : now;
	return away && now - awaySince > AWAY_LIMIT ? awaySince : null;
}

/**
 * How Mother Hen splits damage to a Possession once the Reflex save succeeds (p199): half to the character, rounded
 * up, and the rest to the item.
 * @param {number} damage
 * @returns {{owner: number, item: number}}
 */
export function motherHenSplit(damage) {
	const total = Math.max(0, Math.trunc(damage) || 0);
	const owner = Math.ceil(total / 2);
	return { owner, item: total - owner };
}
