/**
 * Long-Term Gear (the sidebar on p224): an optional variant, for Freelance characters only, for tables that want to
 * itemize what their agents own over a career. Under it:
 *  - an agent keeps gear from mission to mission, up to their Net Worth in street value, not counting what Wealth
 *    gives (Possessions and the Lifestyle vehicle);
 *  - each mission they bring as many picks as their class and Charisma picks come to, chosen from what they own, and
 *    that total is the only limit;
 *  - selling mission gear costs no Reputation or Net Worth;
 *  - Gear checks aren't used, and every Common Item is gained in the Intel Phase;
 *  - cash on hand is kept, growing by Spending Cash at the start of each mission.
 * Pure: module/rules/gear.js deriveLoadout and the gear and cash actions read it. Off unless the world's setting is on.
 */

import { wholeNumber } from "./modifiers.js";

/** The pick source of gear an agent owns under the variant and has left behind this mission. */
export const KEPT_SOURCE = "kept";

/**
 * The mission sources whose gear an agent keeps when a mission ends under the variant: what they chose, were sent or
 * built. The mission bundle is the team's on loan, and an origin's gear comes afresh each mission, so those go back.
 */
export const KEEPABLE_SOURCES = Object.freeze(["mission", "team", "request", "reputation", "assembly"]);

/**
 * Whether the variant holds for a character: the world has it on, and they're Freelance (p224).
 * @param {object} input
 * @param {boolean} input.setting The world's Long-Term Gear setting.
 * @param {string} input.allegiance "faction" or "freelance".
 * @returns {boolean}
 */
export const longTermGearApplies = ({ setting, allegiance }) => Boolean(setting) && allegiance === "freelance";

/**
 * What becomes of an item at a mission's end under the variant.
 * @param {string} source Its pick source.
 * @returns {"keep"|"return"|"stay"} Kept from now on; given back, as any mission gear is; or left as it is (it was
 *   kept already, or is the agent's by Wealth, or was found).
 */
export function atMissionEnd(source) {
	if (KEEPABLE_SOURCES.includes(source)) return "keep";
	if (source === "bundle" || source === "origin") return "return";
	return "stay";
}

/**
 * Whether an item counts against the Net Worth an agent may keep in gear: what they keep and what they've brought,
 * not what Wealth gave them nor what they found.
 * @param {string} source
 * @returns {boolean}
 */
export const countsAsKept = (source) => source === KEPT_SOURCE || KEEPABLE_SOURCES.includes(source);

/**
 * The street value of the gear an agent keeps (p224).
 * @param {{source: string, price?: number|null, quantity?: number}[]} items
 * @returns {number} Dollars. An item with no street value counts for nothing.
 */
export function keptGearValue(items) {
	return (items ?? []).filter((item) => countsAsKept(item.source))
		.reduce((sum, item) => sum + Math.max(0, Number(item.price) || 0) * wholeNumber(item.quantity, { min: 1 }), 0);
}

/**
 * The cash an agent carries into a new mission (p224): what was on hand as the last one ended. The new mission's
 * Spending Cash is added to it.
 * @param {number} onHand Cash on hand as the last mission ended.
 * @returns {number}
 */
export const carriedCash = (onHand) => wholeNumber(onHand);
