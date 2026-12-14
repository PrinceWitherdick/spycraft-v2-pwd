/**
 * What each side of a new conflict uses, asked when the sides don't say (M200): a chase's vehicles and who drives them
 * (p366), a hack's computers (p373), an infiltrator's cover identity and the organization infiltrated (p377). Pure,
 * with no Foundry globals. Page numbers are PDF page indexes (printed page + 2).
 */

import { parseCount } from "./modifiers.js";

/** The vehicle answers that name no vehicle: on foot, and one with no sheet. */
export const ON_FOOT = "foot";
export const UNLISTED = "unlisted";

/** The computer answer for one with no item, whose Power Rating is typed. */
export const OTHER_COMPUTER = "other";

/** The answer for using none of those listed. */
export const USING_NONE = "none";

/**
 * Whether a computer needs asking about (p373): a side with more than one, or whose only one isn't its roller's, or
 * with none at all. One computer, in the roller's hands, is clear.
 * @param {{roller?: boolean}[]} computers The working ones the side's characters hold.
 * @returns {boolean}
 */
export const computerUnclear = (computers) => !(computers.length === 1 && computers[0].roller);

/**
 * Who a vehicle's driver is asked to be at first: its driver now when they're on the side, else the first of the side's
 * characters driving nothing, else whoever drives it now, else no one. A driver from off the side stays a choice, but
 * the GC's side comes first (F-044).
 * @param {{driver?: string}} vehicle
 * @param {{uuid: string}[]} characters The side's.
 * @param {Iterable<string>} [busy] Who already drives one of its vehicles.
 * @returns {string} A UUID, or "".
 */
export function firstDriver(vehicle, characters, busy = []) {
	const driving = new Set(busy);
	const driver = vehicle?.driver ?? "";
	if (driver && characters.some(({ uuid }) => uuid === driver)) return driver;
	return characters.find(({ uuid }) => !driving.has(uuid))?.uuid ?? driver;
}

/**
 * The vehicle a side with none listed is asked about first: the one a character of it drives, else one they ride in,
 * else none (on foot). One another side already took is passed over.
 * @param {{uuid: string, driver?: string, occupants?: string[]}[]} vehicles
 * @param {{uuid: string}[]} characters
 * @param {Iterable<string>} [taken]
 * @returns {string} A UUID, or ON_FOOT.
 */
export function firstVehicle(vehicles, characters, taken = []) {
	const gone = new Set(taken);
	const members = new Set(characters.map(({ uuid }) => uuid));
	const free = vehicles.filter(({ uuid }) => !gone.has(uuid));
	// A drone is flown from outside it, so its pilot isn't in it: it's no one's ride by default (F-046).
	const rides = free.filter(({ drone }) => !drone);
	return (rides.find(({ driver }) => members.has(driver)) ?? rides.find(({ occupants }) => (occupants ?? []).some((uuid) => members.has(uuid))))?.uuid ?? ON_FOOT;
}

/**
 * What to ask of each side, in the order they're given; a side with nothing to ask is left out.
 * - A chase's side with no vehicle listed: what it travels in. Each vehicle listed with no driver, while the side has a
 *   character driving none: who drives it.
 * - A hack's side whose computer isn't clear. An invader with Internal Access and no computer of their own works at one
 *   of the system's terminals, so there's nothing to ask (p374).
 * - An infiltration's Predator with 2 or more cover identities: which they go in under; its Prey with no organization:
 *   which one it is, if there are any.
 * @param {string} type
 * @param {{key: string, role: "predator"|"prey", characters: object[], vehicles: object[], computers: object[], covers: object[],
 *   organization: string}[]} groups
 * @param {{access?: string, organizations?: object[]}} [options]
 * @returns {{key: string, asks: ("vehicle"|"driver"|"computer"|"cover"|"organization")[], drivers: object[]}[]} `drivers`,
 *   the vehicles whose driver is asked for.
 */
export function usingQuestions(type, groups, { access = "", organizations = [] } = {}) {
	const questions = [];
	for (const group of groups) {
		const asks = [];
		let drivers = [];
		if (type === "chase") {
			const driving = new Set(group.vehicles.map(({ driver }) => driver).filter(Boolean));
			const members = new Set(group.characters.map(({ uuid }) => uuid));
			const free = group.characters.filter(({ uuid }) => !driving.has(uuid));
			if (!group.vehicles.length) asks.push("vehicle");
			// A vehicle with no driver, or driven by someone off the side, is asked about: an outsider doesn't join unasked
			// (F-044).
			else drivers = free.length ? group.vehicles.filter(({ driver }) => !driver || !members.has(driver)) : [];
			if (drivers.length) asks.push("driver");
		} else if (type === "hacking") {
			const terminal = group.role === "predator" && access === "internal" && !group.computers.length;
			if (!terminal && computerUnclear(group.computers)) asks.push("computer");
		} else if (type === "infiltration") {
			if (group.role === "predator" && group.covers.length > 1) asks.push("cover");
			if (group.role === "prey" && !group.organization && organizations.length) asks.push("organization");
		}
		if (asks.length) questions.push({ key: group.key, asks, drivers });
	}
	return questions;
}

/**
 * A side as it goes to startConflict, with what it was said to use: a listed vehicle or organization joins its actors,
 * and one with no sheet, a chosen computer or cover identity goes beside them (buildSide reads them).
 * @param {{actors?: string[], roller?: string}} input
 * @param {object} [answer] The form's fields for the side.
 * @returns {object} A new input.
 */
export function withUsing(input, answer = {}) {
	const next = { ...input, actors: [...(input.actors ?? [])] };
	const join = (uuid) => {
		if (!next.actors.includes(uuid)) next.actors.push(uuid);
	};
	if (answer.vehicle === UNLISTED) {
		next.unlisted = {
			chaseClass: answer.chaseClass || "standardGround",
			acceleration: parseCount(answer.acceleration), turning: parseCount(answer.turning), top: parseCount(answer.top)
		};
	} else if (answer.vehicle && answer.vehicle !== ON_FOOT) {
		join(answer.vehicle);
		// Whoever is at its wheel rolls for it (p366).
		next.roller = "";
	}
	if (answer.organization) join(answer.organization);
	if (answer.cover) next.cover = answer.cover;
	if (answer.computer === OTHER_COMPUTER) {
		// Left blank, it's as if none was named: the side's best computer is read.
		const power = parseCount(answer.power);
		if (Number.isFinite(power)) next.computerPower = power;
	} else if (answer.computer) next.computer = answer.computer;
	return next;
}

/**
 * The Power Rating of the cover identity an infiltrator goes in under (p377), while their side still has one of that
 * Rating; otherwise the highest they have left.
 * @param {number[]} covers The side's, as they stand.
 * @param {number|null} [chosen] The chosen one's Rating, while it isn't blown.
 * @returns {number}
 */
export function coverRating(covers, chosen = null) {
	if (!covers.length) return 0;
	return covers.includes(chosen) ? chosen : Math.max(...covers);
}

/**
 * How a chase's fuel reads (p367): each round over has burned a minute of it, the combat's rounds when it runs alongside
 * one. Null when nothing in the chase burns any.
 * @param {{round: number, combat?: string}} conflict
 * @param {boolean} burns Whether a vehicle in it has fuel on record.
 * @returns {{key: "fuel"|"fuelCombat", minutes: number}|null}
 */
export function fuelLine(conflict, burns) {
	if (!burns) return null;
	return { key: conflict.combat ? "fuelCombat" : "fuel", minutes: Math.max(0, conflict.round - 1) };
}
