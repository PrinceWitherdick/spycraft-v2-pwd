import { postNote } from "../chat/cards.js";
import { postResult } from "./check-results.js";
import { checkCardUpdate, registerCardControls } from "../chat/check-card.js";
import { cardOutcome } from "../rules/check-card.js";
import { SQUARE_FEET, blastArea } from "../rules/areas.js";
import { FLAMETHROWER_STRIKE, flamethrowerBlast } from "../rules/weapon-quirks.js";
import { SYSTEM_ID } from "../system-id.js";
import { actorToken } from "./scene.js";
import { t, warn } from "../i18n.js";
import { itemDefense } from "../rules/combat.js";
import { itemSaveBonus, qualitySaveBonus } from "../rules/damage.js";
import { defenseAgainst } from "./attack/defense.js";
import { attackBonus } from "./attack/weapons.js";
import { damageCarriedItem } from "./item-damage.js";
import { saveBonusOf } from "./repair.js";

/**
 * An item's Defense in play (module/rules/combat.js itemDefense, p103, p331; M117):
 * - Grasp (p103): a Smash, Disable or Sabotage check at an item another character carries needs an unarmed touch
 *   attack first, against the holder's Defense + the item's Size modifier. It deals no damage, and a miss calls the
 *   check off. Its half action adds to the check's time.
 * - Attacks (p331): the attack dialog may aim at an item the target carries, at the same Defense. The damage card
 *   then makes the item save against the hit, at its Damage save bonus as a hit sets it (itemSaveBonus), and the
 *   holder takes nothing.
 */

/** The item types a character carries that an attack or a touch may aim at. */
const CARRIED_TYPES = Object.freeze(["weapon", "gear", "armor"]);

/** The gear category letter of Resource picks (p283), which aren't things. */
const RESOURCE_CATEGORY = "R";

/**
 * The items a character carries that may be aimed at, not yet destroyed.
 * @param {Actor|null} holder
 * @returns {Item[]}
 */
export function carriedItems(holder) {
	if (!["agent", "npc"].includes(holder?.type)) return [];
	// A Resource pick is a service or a favor (medical assistance, skill training), with nothing to hit.
	return holder.items.filter((item) => CARRIED_TYPES.includes(item.type) && item.system.condition !== "destroyed"
		&& !(item.type === "gear" && item.system.category === RESOURCE_CATEGORY));
}

/**
 * A carried item's Defense against an attacker (p103, p331): its holder's Defense against them + the item's Size modifier.
 * @param {Item} item
 * @param {Actor} attacker
 * @param {number|null} [holderDefense] The holder's Defense as the attack reads it, when known.
 * @returns {number}
 */
export function carriedDefense(item, attacker, holderDefense = null) {
	const holder = item.parent;
	const defense = holderDefense ?? defenseAgainst(holder, { attacker });
	return itemDefense({ size: item.system.sizeCategory || "M", state: "carried", holderDefense: defense });
}

/**
 * Grasp's touch attack at an item another character carries (p103): an unarmed attack, no damage, against the item's
 * Defense. Posts the roll. An item of the roller's own, or one no character holds, needs none.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {Promise<boolean>} Whether the check may go on.
 */
export async function graspTouch(actor, item) {
	const holder = item?.parent;
	if (!holder || holder === actor || !["agent", "npc"].includes(holder.type)) return true;
	const defense = carriedDefense(item, actor);
	const roll = await new Roll(`1d20 + ${attackBonus(actor, null)}`).evaluate();
	const hit = roll.total >= defense;
	await postNote(actor, t(hit ? "spycraft.itemDefense.touchHit" : "spycraft.itemDefense.touchMiss", {
		name: actor.name, item: item.name, holder: holder.name, result: roll.total, defense
	}), { rolls: [roll] });
	return hit;
}

/**
 * A hit on an item its target carries (p331): the item saves against each shot's damage, a critical doubling the
 * failures, and its failures break it and then destroy it by Size. The holder takes nothing. Posts what happened.
 * @param {Item} item
 * @param {object} state The damage card's state.
 * @returns {Promise<string[]>} The report's lines.
 */
export async function damageAimedItem(item, state) {
	const base = saveBonusOf(item) + qualitySaveBonus(item.system.qualityList ?? [], item.system.sizeCategory || "M");
	const bonus = itemSaveBonus({ bonus: base, ap: state.ap ?? 0, muscle: Boolean(state.muscle), strength: state.strength });
	const saves = [];
	for (const [index, hit] of (state.hits ?? []).entries()) {
		saves.push(await damageCarriedItem(item, hit.total, { types: state.types, bonus, critical: index === 0 && (state.criticalDice ?? 0) > 0 }));
	}
	const failures = saves.reduce((sum, save) => sum + save.failures, 0);
	const before = item.system.condition;
	// A critical hit a weapon suffers is counted until it's repaired: it costs the weapon its ornament (p304; M121).
	const struck = (state.criticalDice ?? 0) > 0 && "criticalsTaken" in item.system;
	const lostBefore = struck ? item.system.lostQualities ?? [] : [];
	if (failures || struck) {
		await item.update({
			...(failures ? { "system.failedSaves": (item.system.failedSaves ?? 0) + failures } : {}),
			...(struck ? { "system.criticalsTaken": (item.system.criticalsTaken ?? 0) + 1 } : {})
		});
	}
	const condition = t(`spycraft.gear.conditions.${item.system.condition}`);
	const lines = [
		t("spycraft.itemDefense.hitItem", { item: item.name, holder: item.parent?.name ?? "—" }),
		...saves.map((save) => (save.spared ? t("spycraft.ownGear.itemSpared", { name: item.name })
			: t(save.failures ? "spycraft.damage.itemFails" : "spycraft.damage.itemHolds", { name: item.name, result: save.total, dc: save.dc, condition }))),
		...(struck ? (item.system.lostQualities ?? []).filter((code) => !lostBefore.includes(code)) : [])
			.map((code) => t("spycraft.itemDefense.qualityLost", { item: item.name, quality: t(`spycraft.weaponQualities.${code}.name`) }))
	];
	// A flamethrower destroyed explodes with the fuel in its tank, its wearer getting no Reflex save (p316; M119).
	const blast = item.type === "weapon" && item.system.category === "flamethrower" && before !== "destroyed" && item.system.condition === "destroyed"
		? flamethrowerBlast(item.system.ammoState) : null;
	if (blast) lines.push(t("spycraft.itemDefense.flamethrowerExplodes", { item: item.name, damage: blast.damage, feet: blast.feet, holder: item.parent?.name ?? "—" }));
	await postResult(item.parent, t("spycraft.damage.reportTitle", { name: item.name }), lines, saves.map((save) => save.roll).filter(Boolean));
	const point = blast ? actorToken(item.parent)?.object?.center : null;
	if (point) {
		const { placeArea } = await import("./area.js");
		await placeArea({
			actor: null, area: blastArea(blast.feet / SQUARE_FEET), damage: { formula: String(blast.damage), types: ["explosive"], ap: null, qualities: [] },
			amount: blast.damage, name: item.name, point, fixed: true, noReflex: [item.parent.uuid]
		});
	}
	return lines;
}

/* -------------------------------------------- */
/*  A flamethrower struck instead (p316; M119)   */
/* -------------------------------------------- */

/**
 * The flamethrower a character carries or wears that a critical may be put on, if any.
 * @param {Actor|null} holder
 * @returns {Item|null}
 */
const carriedFlamethrower = (holder) => carriedItems(holder).find((item) => item.type === "weapon" && item.system.category === "flamethrower"
	&& item.system.carried !== false) ?? null;

/**
 * Put an attack's threat on the target's flamethrower (p316): 4 of the attacker's action dice activate the critical,
 * paid and handed back as the card's own threat activation is (spendRollerDice: the GC's for an NPC, an animal
 * partner's holder's, shaken's surcharge on top), and the attack is aimed at the flamethrower, so its damage card
 * damages that instead of the target.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @param {Item} flamethrower
 */
async function strikeFlamethrower(message, actor, flamethrower) {
	const dice = FLAMETHROWER_STRIKE.dice;
	const { refundRollerDice, spendRollerDice } = await import("./action-dice.js");
	const paid = await spendRollerDice(actor, dice);
	if (paid === false) return;
	const update = await checkCardUpdate(message, { type: "threat", dice });
	if (!update) {
		await refundRollerDice(actor, paid);
		return warn("spycraft.check.changeRefused");
	}
	update[`flags.${SYSTEM_ID}.check`].attack.aimItem = { uuid: flamethrower.uuid, name: flamethrower.name };
	await message.update(update);
	await postNote(actor, t("spycraft.itemDefense.flamethrowerStruck", { name: actor.name, item: flamethrower.name, holder: flamethrower.parent?.name ?? "—", dice }));
}

/**
 * An attack card's button for a threat against someone carrying a flamethrower (p316), until the critical is activated
 * or the damage rolled.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function flamethrowerControls(message, state) {
	const attack = state?.attack;
	if (attack?.purpose !== "attack" || attack.aimItem || !attack.target || attack.damageMessage || !message.isOwner) return [];
	const outcome = cardOutcome(state);
	if (!outcome.threat || outcome.critical || !outcome.canActivateThreat || outcome.success !== true) return [];
	const flamethrower = carriedFlamethrower(fromUuidSync(attack.target.uuid));
	if (!flamethrower) return [];
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor) return [];
	return [{
		action: "strikeFlamethrower", icon: "fa-solid fa-fire",
		label: t("spycraft.itemDefense.flamethrowerStrike", { item: flamethrower.name, dice: FLAMETHROWER_STRIKE.dice }),
		run: () => strikeFlamethrower(message, actor, flamethrower)
	}];
}

/** Called during init. */
export function registerItemDefense() {
	registerCardControls(flamethrowerControls);
}
