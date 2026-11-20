import { money, t, warn } from "../i18n.js";
import { batteryStatus, rechargeCost, settleRoll, spendUse, switchOff, switchOn, timedDue, FRESH_POWER } from "../rules/battery.js";
import { caliberNumeral } from "../rules/wealth.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { postResult } from "./check-results.js";
import { onClockTick } from "./scene.js";
import { takeAction } from "./combat-actions.js";

/**
 * Batteries (module/rules/battery.js, p225–226): a timed item is switched on
 * and off from its sheet and runs down with the game clock; an item measured in
 * uses spends one a use. Once its charge is depleted, every further use rolls
 * the GC's d20, and a dry item does nothing until it's recharged.
 */

/**
 * An item's battery, if it has one.
 * @param {Item|null} item
 * @returns {import("../rules/battery.js").Battery|null}
 */
export const batteryOf = (item) => item?.system?.batteryLife ?? null;

/**
 * What an item's battery holds now.
 * @param {Item} item
 * @returns {ReturnType<typeof batteryStatus>}
 */
export const powerStatus = (item) => batteryStatus(batteryOf(item), item.system.power, game.time.worldTime);

/**
 * How long a span of seconds is, for a card or the sheet.
 * @param {number} seconds
 * @returns {string}
 */
export function spanLabel(seconds) {
	const value = Math.max(0, Math.round(seconds));
	if (value >= 3600) return t("spycraft.battery.hours", { count: Math.round((value / 3600) * 10) / 10 });
	if (value >= 60) return t("spycraft.battery.minutes", { count: Math.ceil(value / 60) });
	return t("spycraft.battery.seconds", { count: value });
}

/**
 * Roll the GC's d20 for a use of a depleted item (p225) and save what it leaves.
 * @param {Item} item
 * @param {object} power The stored power the use starts from.
 * @param {number} now The world time the use happens at.
 * @returns {Promise<boolean>} Whether the item still works.
 */
async function rollDrain(item, power, now) {
	const roll = await new Roll("1d20").evaluate();
	const settled = settleRoll(batteryOf(item), power, roll.total, now);
	await item.update({ "system.power": settled.power });
	const key = settled.dry ? "spycraft.battery.ranDry" : "spycraft.battery.stillGoing";
	await postResult(item.parent, item.name, [t(key, { item: item.name, roll: roll.total, most: 2 * settled.rolls, uses: settled.rolls })], [roll]);
	return !settled.dry;
}

/**
 * Switch a timed item on or off. A depleted item rolls the d20 as it's turned
 * on, and a dry one won't turn on until it's recharged (p225).
 * @param {Item} item
 * @param {object} [options]
 * @param {boolean} [options.free=false] Someone else does it, as a grapple benefit (p359): it costs its owner no action.
 * @returns {Promise<boolean>} Whether it's on now.
 */
export async function togglePower(item, { free = false } = {}) {
	const battery = batteryOf(item);
	if (battery?.kind !== "time" || !item.isOwner) return false;
	// A gadget Mechanism takes a half action to switch on or off (p280).
	if (!free && item.type === "mechanism" && item.system.mechanism?.activation && item.parent) await takeAction(item.parent, "half");
	const now = game.time.worldTime;
	if (item.system.power.on) {
		// Shutting it off also ends an Optimize check's boost (p122, p129).
		await item.update({ "system.power": switchOff(item.system.power, now), ...(item.system.optimized ? { "system.optimized": null } : {}) });
		return false;
	}
	// One that recharges by itself comes on with what its rest gave back (the security drone, p233; M120).
	const turned = switchOn(item.system.power, now, battery);
	if (turned.dry) {
		warn("spycraft.battery.dry", { item: item.name });
		return false;
	}
	if (turned.roll) return rollDrain(item, turned.power, now);
	await item.update({ "system.power": turned.power });
	return true;
}

/**
 * Spend one of an item's uses (p226: a use is 1 skill check or action). Once its
 * charge is depleted, the use rolls the d20 first; a dry or empty item can't be used.
 * @param {Item} item
 * @returns {Promise<boolean>} Whether the use went ahead.
 */
export async function useCharge(item) {
	const battery = batteryOf(item);
	if (!battery || battery.kind === "time" || !item.isOwner) return false;
	const spent = spendUse(battery, item.system.power);
	if (spent.empty) {
		warn(item.system.power.dry ? "spycraft.battery.dry" : "spycraft.battery.empty", { item: item.name });
		return false;
	}
	if (spent.roll) return rollDrain(item, item.system.power, game.time.worldTime);
	await item.update({ "system.power": spent.power });
	return true;
}

/**
 * Recharge an item, or refill its doses: a full charge, and a card with what it
 * costs (p226), for the owner to pay.
 * @param {Item} item
 */
export async function rechargeItem(item) {
	if (!batteryOf(item) || !item.isOwner) return;
	const cost = rechargeCost({ price: item.system.price, caliber: item.system.caliber });
	await item.update({ "system.power": { ...FRESH_POWER } });
	const line = cost.dollars != null
		? t("spycraft.battery.costPrice", { items: cost.commonItems, dollars: money(cost.dollars) })
		: t("spycraft.battery.costPick", { items: cost.commonItems, caliber: caliberNumeral(cost.pickCaliber) });
	await postResult(item.parent, t("spycraft.battery.recharged", { item: item.name }), [line]);
}

/**
 * As the game clock moves, timed items that are on reach the end of their
 * charge, or of the battery life they ran on after a good roll; running on is
 * another use, so each rolls the d20 (p225). The active GC's client.
 * @param {{inPlay: () => Actor[]}} tick Every actor in play on every scene, gathered once for the tick (onClockTick).
 */
async function tickBatteries({ inPlay }) {
	const now = game.time.worldTime;
	for (const actor of inPlay()) {
		for (const item of actor.items) {
			const battery = batteryOf(item);
			if (battery?.kind !== "time" || !item.system.power.on) continue;
			let power = item.system.power;
			// A long jump of the clock may pass several battery lives; each end rolls in turn.
			for (let step = 0; step < 50; step++) {
				const due = timedDue(battery, power, now);
				if (!due.due) break;
				const still = await rollDrain(item, due.power, due.at);
				if (!still) break;
				power = item.system.power;
			}
		}
	}
}

/**
 * What an item's battery holds, in words, for its sheet (p225–226).
 * @param {Item} item
 * @returns {string}
 */
function batteryLine(item) {
	const status = powerStatus(item);
	if (status.dry) return t("spycraft.battery.status.dry");
	if (status.kind === "doses") return t("spycraft.battery.status.doses", { left: status.left, of: status.of });
	if (status.depleted) return t("spycraft.battery.status.depleted", { uses: status.rolls });
	if (status.kind === "uses") return t("spycraft.battery.status.uses", { left: status.left, of: status.of });
	return t(status.on ? "spycraft.battery.status.on" : "spycraft.battery.status.off", { left: spanLabel(status.left) });
}

/**
 * The gear sheet's battery section: what it holds, and switching it on or off, spending a use and recharging.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function batteryPlay(item, { editable, button }) {
	const battery = batteryOf(item);
	if (!battery) return null;
	const buttons = [];
	if (editable && battery.kind === "time") buttons.push(button("power", item.system.power.on ? "spycraft.battery.switchOff" : "spycraft.battery.switchOn", "fa-solid fa-power-off"));
	if (editable && battery.kind !== "time") buttons.push(button("use", "spycraft.battery.use", "fa-solid fa-hand-pointer"));
	if (editable) buttons.push(button("recharge", battery.kind === "doses" ? "spycraft.battery.refill" : "spycraft.battery.recharge", "fa-solid fa-battery-full"));
	const lines = [batteryLine(item)];
	// A battery that recharges by itself while it's off (the security drone's 8 hours, p233; M120).
	if (battery.rechargeOff) lines.push(t("spycraft.battery.rechargesOff", { time: spanLabel(battery.rechargeOff) }));
	return { lines, buttons };
}

/** Called during init. */
export function registerBatteries() {
	onClockTick(tickBatteries);
	registerGearPlay("battery", { order: 10, context: batteryPlay, actions: { power: togglePower, use: useCharge, recharge: rechargeItem } });
}
