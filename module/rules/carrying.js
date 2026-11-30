/**
 * Where an agent's item is: carried, worn, or left behind. Only what's carried counts toward the load (p219–220), and
 * armor and protective gear protect only while worn (p286–288), which is carried too. One tap steps an item on:
 * carried, then worn if it can be, then left behind, then carried again. Page numbers are PDF page indexes (printed
 * page + 2).
 */

/**
 * Where an item is now. Worn wins over carried: armor worn but marked not carried (older data) reads as worn.
 * @param {{carried?: boolean, worn?: boolean, wearable?: boolean}} item
 * @returns {"carried"|"worn"|"leftBehind"}
 */
export function carryState({ carried, worn, wearable }) {
	if (wearable && worn) return "worn";
	return carried === false ? "leftBehind" : "carried";
}

/**
 * The state after one tap: carried goes to worn when it can be worn, else left behind; worn goes to left behind; left
 * behind is carried again.
 * @param {{carried?: boolean, worn?: boolean, wearable?: boolean}} item
 * @returns {"carried"|"worn"|"leftBehind"}
 */
export function nextCarryState(item) {
	const state = carryState(item);
	if (state === "carried") return item.wearable ? "worn" : "leftBehind";
	return state === "worn" ? "leftBehind" : "carried";
}

/**
 * The item's system changes for a state. What else follows from them is carryConsequences'.
 * @param {"carried"|"worn"|"leftBehind"} state
 * @param {{wearable?: boolean}} item
 * @returns {Record<string, unknown>}
 */
export const carryChanges = (state, { wearable } = {}) => ({ "system.carried": state !== "leftBehind", ...(wearable ? { "system.worn": state === "worn" } : {}) });

/**
 * Whether an item can be worn: armor, and Table 4.14's helmets, shields and other protective gear. The rest of Table
 * 4.14 is installed in another piece (p286–288).
 * @param {{type?: string, target?: string, slot?: string}} item
 * @returns {boolean}
 */
export const wearableGear = ({ type, target, slot }) => type === "armor" || (type === "upgrade" && target === "armor" && Boolean(slot));

/**
 * What else changes as an item is put on or left behind, whatever changed it (a sheet's tick, a button, gear kept for
 * another mission): worn is carried too, and an item left behind is taken off and out of hand, so a drawn weapon is
 * stowed with it. A field the change sets itself stands, such as a dropped weapon's `ready`; one sent as it already
 * was, as a form sends every field, doesn't count as set.
 * @param {{carried?: boolean, worn?: boolean, ready?: string}} changes The change to the item's system data.
 * @param {{carried?: boolean, worn?: boolean, ready?: string}} before Its system data before.
 * @param {{wearable?: boolean}} [item]
 * @returns {{carried?: boolean, worn?: boolean, ready?: string}} What to add to the change.
 */
export function carryConsequences(changes, before, { wearable = false } = {}) {
	const sets = (key) => changes[key] !== undefined && changes[key] !== before[key];
	if (wearable && sets("worn") && changes.worn) return before.carried === false || changes.carried === false ? { carried: true } : {};
	if (!sets("carried") || changes.carried !== false) return {};
	return {
		...(wearable && before.worn && !sets("worn") ? { worn: false } : {}),
		...(before.ready === "drawn" && !sets("ready") ? { ready: "stowed" } : {})
	};
}

/** The slots one piece fills: a suit of armor, a helmet, a shield (p286–288). Other protective gear is worn together. */
export const ONE_A_SLOT = Object.freeze(["armor", "helmet", "shield"]);

/**
 * Whether a piece of armor or protective gear just added to an agent starts worn: it does, unless something worn
 * already takes its slot (p286–288), so the agent never starts wearing two suits, helmets or shields. Other protective
 * gear (a gas mask, a flotation vest) is worn alongside whatever else.
 * @param {string} slot Its slot: armor, helmet, shield or other.
 * @param {string[]} wornSlots The slots of what the agent wears already.
 * @returns {boolean}
 */
export const startsWorn = (slot, wornSlots) => Boolean(slot) && !(ONE_A_SLOT.includes(slot) && wornSlots.includes(slot));
