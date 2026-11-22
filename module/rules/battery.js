/**
 * Batteries (p225–226): an item's Battery column is how long it may stay on,
 * or how many uses it has, before its charge is depleted. After that every use
 * risks the power running dry, and a recharge costs a Common Item or a share of
 * the street value. Pure functions with no Foundry dependency. Page numbers
 * are PDF page indexes (printed page + 2).
 */

import { TIME_UNITS } from "./time.js";

/**
 * What a Battery entry measures:
 * - `time`: seconds the item may stay on ("8 hrs.", "10 min.", "3 rounds");
 * - `uses`: checks or actions, each one use ("3 uses", "1 use each", p226);
 * - `doses`: a supply that's used up, not a charge ("3 doses", "4 shots"), so it
 *   doesn't run dry by chance and isn't recharged.
 * A `noOverrun` battery can't be used past its charge until it's recharged (M137).
 * @typedef {{kind: "time", seconds: number}|{kind: "uses"|"doses", uses: number, noOverrun?: boolean}} Battery
 */

/** The units a timed Battery entry is printed in, as the tables spell them. */
const TIME_WORDS = Object.freeze([
	[/^rounds?$/, "round"],
	[/^min(?:ute)?s?\.?$/, "minute"],
	[/^(?:hrs?|hours?)\.?$/, "hour"],
	[/^days?$/, "day"]
]);

/**
 * Read a Battery column. A gadget's battery life Mechanism prints a multiplier
 * ("×2"), which isn't a battery of its own.
 * @param {string|null|undefined} text
 * @returns {Battery|null}
 */
export function parseBattery(text) {
	const match = String(text ?? "").trim().toLowerCase().match(/^(\d+)\s+([a-z.]+)/);
	if (!match) return null;
	const count = Number(match[1]);
	if (!count) return null;
	const word = match[2];
	if (/^uses?$/.test(word)) return { kind: "uses", uses: count };
	if (/^(?:doses?|shots?)$/.test(word)) return { kind: "doses", uses: count };
	const unit = TIME_WORDS.find(([pattern]) => pattern.test(word))?.[1];
	return unit ? { kind: "time", seconds: count * TIME_UNITS[unit] } : null;
}

/**
 * An item's power as stored (`system.power`):
 * - `on`: a timed item switched on, since `since` (world time, seconds);
 * - `used`: seconds run (timed, not counting the stretch since `since`) or uses spent;
 * - `depleted`: its charge ran out and it hasn't been recharged since;
 * - `rolls`: uses since it was depleted, each of which rolled the d20;
 * - `dry`: the power ran completely dry, so it won't work until recharged;
 * - `offSince`: when a timed item was last switched off (world time, seconds), for one that recharges by itself, or was
 *   plugged in;
 * - `plugged`: plugged into a ready power source, for one that recharges free that way (Table 4.9 †, p229; M140).
 * @typedef {{on: boolean, since: number|null, used: number, depleted: boolean, rolls: number, dry: boolean,
 *   offSince?: number|null}} Power
 */

/** A full charge, as a recharge leaves it (p226). */
export const FRESH_POWER = Object.freeze({ on: false, since: null, used: 0, depleted: false, rolls: 0, dry: false, offSince: null, plugged: false });

/**
 * A battery that recharges by itself while its item is switched off: the security drone's, fully in 8 hours (Table
 * 4.12 **, p233). The item's own `rechargeOff` rule gives the hours.
 * @param {Battery|null} battery
 * @param {number|null|undefined} hours
 * @returns {Battery|null} The battery with `rechargeOff` in seconds; unchanged without hours, or for uses and doses.
 */
export function selfRecharging(battery, hours) {
	const time = Number(hours) || 0;
	return battery?.kind === "time" && time > 0 ? { ...battery, rechargeOff: time * TIME_UNITS.hour } : battery;
}

/**
 * A battery that recharges free from a ready power source (Table 4.9 †, p229; M140): laptops, tactical radios and
 * headsets, receivers and transceivers. Plugged in, a full recharge takes 1/4 of its battery life, rounded up to the
 * hour. The item's own `rechargePlugged` rule says so.
 * @param {Battery|null} battery
 * @param {unknown} plugged The rule's value; truthy for such an item.
 * @returns {Battery|null} The battery with `rechargePlug` in seconds; unchanged for any other, or for uses and doses.
 */
export function pluggedRecharging(battery, plugged) {
	if (!plugged || battery?.kind !== "time") return battery;
	return { ...battery, rechargePlug: Math.ceil(battery.seconds / 4 / TIME_UNITS.hour) * TIME_UNITS.hour };
}

/**
 * An item's stored power once its time switched off is counted (p233): a battery that recharges by itself is full
 * again, and no longer dry, when it has been off for its whole recharge time. So is one plugged into a ready power
 * source for 1/4 of its battery life (Table 4.9 †, p229; M140), which stays plugged in. The book gives only the full
 * recharge, so a shorter rest gives nothing back.
 * @param {Battery|null} battery
 * @param {Partial<Power>|null|undefined} stored
 * @param {number} now World time, seconds.
 * @returns {Power}
 */
export function restedPower(battery, stored, now) {
	const power = powerOf(stored);
	if (power.on || power.offSince == null) return power;
	if (battery?.rechargePlug && power.plugged && now - power.offSince >= battery.rechargePlug) {
		return { ...FRESH_POWER, plugged: true, offSince: power.offSince };
	}
	if (!battery?.rechargeOff || now - power.offSince < battery.rechargeOff) return power;
	return { ...FRESH_POWER };
}

/**
 * Plug an item into a ready power source (Table 4.9 †, p229; M140): it's switched off, banking the time it ran, and
 * charges from now.
 * @param {Partial<Power>} stored
 * @param {number} now
 * @returns {Power}
 */
export function plugIn(stored, now) {
	return { ...switchOff(stored, now), plugged: true, offSince: now };
}

/**
 * Unplug an item, keeping what the charging gave back.
 * @param {Battery|null} battery
 * @param {Partial<Power>} stored
 * @param {number} now
 * @returns {Power}
 */
export function unplug(battery, stored, now) {
	return { ...restedPower(battery, stored, now), plugged: false };
}

/**
 * Power as stored, with anything missing filled in.
 * @param {Partial<Power>|null|undefined} power
 * @returns {Power}
 */
export const powerOf = (power) => ({ ...FRESH_POWER, ...(power ?? {}) });

/**
 * What a battery holds now.
 * @param {Battery|null} battery
 * @param {Partial<Power>|null|undefined} stored
 * @param {number} now World time, seconds.
 * @returns {{left: number|null, of: number|null, kind: string|null, on: boolean, depleted: boolean, dry: boolean, rolls: number}}
 *   `left` is seconds (timed) or uses until the charge is gone, or until the next d20 roll once depleted.
 */
export function batteryStatus(battery, stored, now) {
	const power = restedPower(battery, stored, now);
	if (!battery) return { left: null, of: null, kind: null, on: false, depleted: false, dry: false, rolls: 0 };
	const of = battery.kind === "time" ? battery.seconds : battery.uses;
	const used = power.used + (battery.kind === "time" && power.on && power.since != null ? Math.max(0, now - power.since) : 0);
	return { left: Math.max(0, of - used), of, kind: battery.kind, on: battery.kind === "time" && power.on, depleted: power.depleted, dry: power.dry, rolls: power.rolls };
}

/**
 * Whether a use of a depleted item finds the power gone (p225): the GC's d20
 * at or below twice the uses since the charge was depleted, this one counted.
 * @param {number} roll The d20.
 * @param {number} rolls Uses since it was depleted, this one included.
 * @returns {boolean}
 */
export const runsDry = (roll, rolls) => roll <= 2 * rolls;

/**
 * Settle a d20 rolled for a use of a depleted item (p225). Dry, the use is
 * aborted and the item stays off until it's recharged. Otherwise it works: a
 * timed item runs for its battery life again, or until it's turned off.
 * @param {Battery} battery
 * @param {Partial<Power>} stored
 * @param {number} roll
 * @param {number} now
 * @returns {{power: Power, dry: boolean, rolls: number}}
 */
export function settleRoll(battery, stored, roll, now) {
	const power = powerOf(stored);
	const rolls = power.rolls + 1;
	const dry = runsDry(roll, rolls);
	// Dry, it's off from now on, which is when one that recharges by itself starts to (p233).
	if (dry) return { power: { ...power, on: false, since: null, depleted: true, rolls, dry: true, offSince: now }, dry, rolls };
	if (battery.kind === "time") return { power: { ...power, depleted: true, rolls, used: 0, since: power.on ? now : power.since }, dry, rolls };
	return { power: { ...power, depleted: true, rolls }, dry, rolls };
}

/**
 * What a use of an item costs its battery (p226: each use is 1 check or action).
 * A charge that's left is spent; once depleted, the use rolls the d20 first.
 * Doses run out for good, and so does the charge of a battery marked `noOverrun` (the EMP, p231; M137) until it's
 * recharged: it never rolls on.
 * @param {Battery} battery A `uses` or `doses` battery.
 * @param {Partial<Power>} stored
 * @returns {{power: Power|null, roll: boolean, empty: boolean}}
 *   `power` is the stored power after a use that needs no roll; `roll` asks for the d20 first;
 *   `empty` says there's nothing to use.
 */
export function spendUse(battery, stored) {
	const power = powerOf(stored);
	if (power.dry) return { power: null, roll: false, empty: true };
	if (battery.kind === "doses") {
		if (power.used >= battery.uses) return { power: null, roll: false, empty: true };
		return { power: { ...power, used: power.used + 1 }, roll: false, empty: false };
	}
	if (battery.noOverrun && (power.depleted || power.used >= battery.uses)) return { power: null, roll: false, empty: true };
	if (power.depleted || power.used >= battery.uses) return { power: null, roll: true, empty: false };
	const used = power.used + 1;
	return { power: { ...power, used, depleted: used >= battery.uses }, roll: false, empty: false };
}

/**
 * Switch a timed item on. A dry one won't; a depleted one rolls the d20 first,
 * since turning it on is a use (p225). One that recharges by itself comes on with whatever its rest gave back (p233).
 * @param {Partial<Power>} stored
 * @param {number} now
 * @param {Battery|null} [battery] The item's battery, for one that recharges while it's off.
 * @returns {{power: Power|null, roll: boolean, dry: boolean}}
 */
export function switchOn(stored, now, battery = null) {
	const power = restedPower(battery, stored, now);
	if (power.dry) return { power: null, roll: false, dry: true };
	if (power.on) return { power, roll: false, dry: false };
	// Switched on, it's unplugged (Table 4.9 †; M140).
	return { power: { ...power, on: true, since: now, offSince: null, plugged: false }, roll: power.depleted, dry: false };
}

/**
 * Switch a timed item off, banking the time it ran.
 * @param {Partial<Power>} stored
 * @param {number} now
 * @returns {Power}
 */
export function switchOff(stored, now) {
	const power = powerOf(stored);
	if (!power.on) return power;
	return { ...power, on: false, since: null, used: power.used + Math.max(0, now - (power.since ?? now)), offSince: now };
}

/**
 * Whether a timed item that's on has reached the end of its charge, or the end
 * of the battery life it ran on after a good roll, by `now`. Running on past
 * that is another use, so it rolls the d20 (p225). Its power is moved to that
 * moment, depleted.
 * @param {Battery} battery
 * @param {Partial<Power>} stored
 * @param {number} now
 * @returns {{due: boolean, at: number|null, power: Power}}
 */
export function timedDue(battery, stored, now) {
	const power = powerOf(stored);
	if (battery?.kind !== "time" || !power.on || power.since == null) return { due: false, at: null, power };
	const at = power.since + Math.max(0, battery.seconds - power.used);
	if (at > now) return { due: false, at, power };
	return { due: true, at, power: { ...power, used: battery.seconds, depleted: true } };
}

/**
 * What a recharge costs (p226): 1 Common Item or 1/100 of the street value,
 * rounded up to the dollar. With no street value, 3 Common Items or a gear pick
 * 1 Caliber lower than the item's (at least Caliber I).
 * @param {object} item
 * @param {number|null} item.price The street value in dollars, if it has one.
 * @param {number} [item.caliber=1]
 * @returns {{commonItems: number, dollars: number|null, pickCaliber: number|null}}
 */
export function rechargeCost({ price, caliber = 1 }) {
	if (price > 0) return { commonItems: 1, dollars: Math.ceil(price / 100), pickCaliber: null };
	return { commonItems: 3, dollars: null, pickCaliber: Math.max(1, (caliber || 1) - 1) };
}
