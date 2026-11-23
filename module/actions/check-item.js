import { t } from "../i18n.js";
import { weaponDescriptor } from "../rules/feat-rules.js";
import { favoredItems } from "./own-gear.js";
import { optimizedBoost } from "../rules/repair.js";
import { sceneEpoch } from "./check-results.js";

/**
 * The item a skill check is made with (M92–M93), as an attack has its weapon. The check dialog's Made with offers the
 * agent's items that change a check made with them, and the check's rule context carries the one picked as `item`
 * (the `madeWith` condition, module/rules/feat-conditions.js):
 * - Favored Gear's dice held apart for the item (p199): the card's `madeWith` names it (module/rules/own-gear.js
 *   cardDice). Signature and Trademark Gear's morale bonus and doubled boosts (p199) are `madeWith: {name: "@pick"}`.
 * - Clean and Polished's dearer error (p199): `madeWith: {possession: true, polished: true}`.
 * - Field Test's cut and an assembled pick's +2 (p77): the check adds the item's `addedError`, as a kit's and a
 *   weapon's attacks do (module/data-models/gear.js).
 * - An item optimized this scene (p122, p129, p142; M141): a check made with it at the boosted Power Rating calls for
 *   its Damage save (module/actions/repair.js).
 * A favored item set aside for the mission (`system.setAside`) is out of reach, so it isn't offered.
 */

/** The item types a skill check may be made with. */
const CHECK_ITEM_TYPES = Object.freeze(["weapon", "armor", "gear", "kit", "mechanism", "vehicle"]);

/**
 * The agent's items whose use changes a skill check: favored items, Possessions Clean and Polished still covers, and
 * items under test or assembled. None for anyone else.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function checkItemChoices(actor) {
	if (actor?.type !== "agent") return [];
	const favored = new Set(favoredItems(actor).map((item) => item.id));
	const polished = Boolean(actor.system.featEffects?.polishedPossessions);
	return actor.items.filter((item) => CHECK_ITEM_TYPES.includes(item.type) && !item.system.setAside && item.system.condition !== "destroyed"
		&& (favored.has(item.id) || item.system.underTest > 0 || Boolean(item.system.assembled)
			|| (polished && item.system.pick?.source === "possession" && !item.system.unpolished)
			|| optimizedBoost(item.system.optimized, sceneEpoch()) > 0));
}

/**
 * The Made with drop-down's options: none, then each item.
 * @param {Item[]} items checkItemChoices'.
 * @returns {{value: string, label: string}[]}
 */
export const checkItemOptions = (items) => [
	{ value: "", label: t("spycraft.check.madeWithNone") },
	...items.map((item) => ({ value: item.id, label: item.name }))
];

/**
 * The item as the check's rule context carries it (`item`), read as a weapon is; null for none.
 * @param {Item|null} item
 * @returns {object|null}
 */
export const checkItemContext = (item) => (item ? weaponDescriptor(item.system, { name: item.name, id: item.id }) : null);
