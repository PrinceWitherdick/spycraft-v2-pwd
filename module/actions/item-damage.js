import { damageSaveDc, itemFailedSaves } from "../rules/damage.js";
import { shieldPossession } from "./own-gear.js";
import { saveBonusOf } from "./repair.js";
import { shockedItem } from "../rules/repair.js";

/**
 * Damage reaching an item a character carries or wears, by every path that makes one save against it: a Smash
 * (module/actions/body-outcomes.js), a hit that may set off a carried explosive (module/actions/explosives.js), and a
 * damage card's acid on armor and fire or acid item saves (module/chat/damage-card.js). Its owner may first take half
 * of it with Mother Hen (p199; module/actions/own-gear.js), and the item saves against the rest (p226): 10 + half the
 * damage, a critical hit doubling its failures. What a failure does is the caller's.
 */

/**
 * @typedef {object} ItemDamageResult
 * @property {number} damage       What's left for the item once its owner took their half.
 * @property {number} dc           Its Damage save's DC against that.
 * @property {boolean} spared      Its owner took all of it, so it made no save.
 * @property {Roll|null} roll      Its Damage save, unless spared or failed outright.
 * @property {number|null} total   That roll's total.
 * @property {number} failures     The Damage saves it failed (1 when it fails outright).
 * @property {boolean} failed
 */

/**
 * An item takes damage: Mother Hen, then its Damage save.
 * @param {Item|null} item Null for an item that isn't in the world, which saves with `bonus` alone.
 * @param {number} damage
 * @param {object} [options]
 * @param {string[]} [options.types=["lethal"]] The damage's types, as an owner shielding it takes them.
 * @param {number} [options.bonus] Its Damage save bonus; the item's own (or its armor type's) by default.
 * @param {boolean} [options.critical=false] A critical hit doubles the failures (p226).
 * @param {boolean} [options.autoFail=false] It fails without a save or a shield, as a Smash's best result (p118).
 * @param {boolean} [options.setOff=false] The damage's types are what set the item off, so it saves whatever it's
 *   repaired with: an electric blasting cap against electrical damage, a susceptible explosive against its types (p304, p314).
 * @returns {Promise<ItemDamageResult>}
 */
export async function damageCarriedItem(item, damage, { types = ["lethal"], bonus, critical = false, autoFail = false, setOff = false } = {}) {
	if (autoFail) return { damage, dc: damageSaveDc(damage), spared: false, roll: null, total: null, failures: 1, failed: true };
	// Electrical damage harms only an item repaired with Electronics (p338; M150), but one it sets off saves anyway.
	if (item && !setOff && types.length && types.every((type) => type === "electric") && !shockedItem(item)) {
		return { damage: 0, dc: damageSaveDc(0), spared: true, roll: null, total: null, failures: 0, failed: false };
	}
	const left = await shieldPossession(item, damage, { types });
	const dc = damageSaveDc(left);
	// Damage that was 0 to begin with still calls for the save, as half of a point's collision does a blasting cap (p315).
	if (damage > 0 && left <= 0) return { damage: 0, dc, spared: true, roll: null, total: null, failures: 0, failed: false };
	const roll = await new Roll(`1d20 + ${Math.trunc(bonus ?? (item ? saveBonusOf(item) : 0)) || 0}`).evaluate();
	const failures = itemFailedSaves({ dc, result: roll.total, critical });
	return { damage: left, dc, spared: false, roll, total: roll.total, failures, failed: failures > 0 };
}
