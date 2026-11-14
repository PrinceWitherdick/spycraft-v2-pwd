import { limbsLost } from "./damage.js";
import { sizeSteps } from "./grapple.js";

/**
 * Weapons in hand (p349, p358–359). A weapon is stowed (holstered, slung or
 * packed), drawn, or dropped on the ground. The Draw/Holster/Pick Up a Weapon
 * action is a half action that handles one 2-handed weapon or two 1-handed
 * ones. It's Incidental, so once a round a character also taking a movement
 * action may take it as a free action (p354). Dropping a ready item is a free
 * action. Page numbers are PDF page indexes (printed page + 2).
 */

/** The states a carried weapon is in. */
export const READINESS = Object.freeze(["stowed", "drawn", "dropped"]);

/** Hands a character has to hold weapons in (p349). */
export const HANDS = 2;

/**
 * The hands a character has to hold weapons in (p349): two, less one for each arm a broken or maimed limb has cost the
 * use of while it heals (Table 5.5, p334).
 * @param {{key: string, limb?: string}[]|null|undefined} injuries
 * @returns {number}
 */
export const handsFor = (injuries) => Math.max(0, HANDS - limbsLost(injuries, "arm"));

/**
 * Weapon categories never held in the hands: explosives are set, vehicle weapons mounted, natural attacks part of the
 * body, and a gadget's Attack Mechanism fired from the gadget (p281).
 */
const NOT_HELD = Object.freeze(["explosive", "vehicle", "unarmed", "gadget"]);

/**
 * Whether a weapon is held in the hands, so it must be drawn to attack with (p358).
 * @param {{category?: string, installedIn?: string}} system The weapon's system data.
 * @returns {boolean}
 */
export function heldInHand(system) {
	return Boolean(system) && !NOT_HELD.includes(system.category) && !system.installedIn;
}

/**
 * Whether a weapon is ready to attack with: drawn, or not held in the hands at all.
 * @param {{category?: string, installedIn?: string, ready?: string}} system
 * @returns {boolean}
 */
export function readyWeapon(system) {
	return !heldInHand(system) || system.ready === "drawn";
}

/**
 * Whether a character is too small for a weapon (Table 5.13 †, p351): a Small character can't use a 2-handed weapon
 * at all. Smaller characters are held to the same.
 * @param {{hands?: number}} weapon
 * @param {string} [size="M"] The holder's Size.
 * @returns {boolean}
 */
export const tooSmallFor = (weapon, size = "M") => (weapon?.hands ?? 1) >= 2 && sizeSteps("M", size) < 0;

/**
 * The hands a drawn weapon fills. A 2-handed weapon may be held in one hand by a
 * character of Medium Size or bigger, who then takes −4 attacking with it (p349). A Small
 * character uses a 1-handed weapon as a 2-handed one, in both hands (Table 5.13 †, p351).
 * @param {{hands?: number}} weapon
 * @param {string} [size="M"] The holder's Size.
 * @returns {number}
 */
export function handsFilled(_weapon, size = "M") {
	return sizeSteps("M", size) < 0 ? 2 : 1;
}

/**
 * The hands left free beside the weapons drawn.
 * @param {{hands?: number}[]} drawn
 * @param {string} [size="M"]
 * @param {number} [hands=HANDS] The hands the character has (handsFor).
 * @returns {number}
 */
export function handsFree(drawn, size = "M", hands = HANDS) {
	return Math.max(0, hands - (drawn ?? []).reduce((sum, weapon) => sum + handsFilled(weapon, size), 0));
}

/**
 * Whether a weapon may be drawn beside those already drawn. With one hand, a 2-handed weapon a character of Medium
 * Size or bigger may hold one-handed still fits (p349). A Small character can't draw a 2-handed weapon at all (tooSmallFor).
 * @param {{hands?: number}} weapon
 * @param {{hands?: number}[]} drawn
 * @param {string} [size="M"]
 * @param {number} [hands=HANDS] The hands the character has (handsFor).
 * @returns {boolean}
 */
export function canDraw(weapon, drawn, size = "M", hands = HANDS) {
	return !tooSmallFor(weapon, size) && handsFree(drawn, size, hands) >= handsFilled(weapon, size);
}

/**
 * Whether a 2-handed weapon must be used one-handed because another weapon is drawn
 * beside it, or the character has only one hand to hold it in (a broken or maimed arm, Table 5.5, p334), at −4 to
 * attack with it (p349).
 * @param {{id?: string, hands?: number}} weapon
 * @param {{id?: string, hands?: number}[]} drawn
 * @param {number} [hands=HANDS] The hands the character has (handsFor).
 * @returns {boolean}
 */
export function heldOneHanded(weapon, drawn, hands = HANDS) {
	return (weapon?.hands ?? 1) >= 2 && (hands < 2 || (drawn ?? []).some((other) => other.id !== weapon.id));
}

/**
 * How many Draw/Holster/Pick Up actions a set of weapons takes: one for each
 * 2-handed weapon, one for each pair of 1-handed ones (p358).
 * @param {{hands?: number}[]} weapons
 * @returns {number}
 */
export function handlingActions(weapons) {
	const list = weapons ?? [];
	const twoHanded = list.filter((weapon) => (weapon.hands ?? 1) >= 2).length;
	return twoHanded + Math.ceil((list.length - twoHanded) / 2);
}

/**
 * What a Draw/Holster/Pick Up action costs a combatant: free once a round
 * alongside a movement action (Incidental, p354), otherwise a half action.
 * @param {object} input
 * @param {boolean} input.moving   The character takes a movement action this round.
 * @param {boolean} input.incidentalUsed An Incidental action already went free this round.
 * @returns {"free"|"half"}
 */
export function handlingTime({ moving, incidentalUsed }) {
	return moving && !incidentalUsed ? "free" : "half";
}
