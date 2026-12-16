import { wholeNumber } from "./modifiers.js";
import { reflexShare, sharedDamage } from "./damage.js";
/**
 * Security devices (Table 7.9, p439–441): locks, sensors and traps, each
 * scaled by its Power Rating (PR). Pure functions with no Foundry dependency.
 * Page numbers are PDF page indexes (printed page + 2).
 *
 * Every device is found with Notice/Awareness or Search/Perception against
 * its Detect DC and made inoperative with Security/Disable against its
 * Disable DC; a device someone hid has the hider's Stash Item (Scenery)
 * result as its Detect DC instead (∆). Attacked, its Defense is its Detect DC.
 */

/**
 * A device's target area (p440–441):
 * - `radius`, `cone`: `feet` × PR;
 * - `line`: `squares` × PR 5-ft. squares in a line;
 * - `squares`: `base` + `squares` × PR 5-ft. squares, in any shape;
 * - `portal`: the one portal, container, window or door it protects;
 * - `lock`: the one lock it's fitted to (a contact plate);
 * - `entry`: one entry point;
 * - `range`: a ranged trap, whose PR × `feet` (at least `min`) is also its range increment (∞∞);
 * - `weapon`, `blast`: as the automated weapon or explosive;
 * - `near`: the same or an adjacent square; `adjacent`: 1 adjacent square;
 * - `room`: a room's full height and width, up to PR squares.
 * @typedef {{kind: string, feet?: number, squares?: number, base?: number, min?: number}} DeviceArea
 */

/**
 * Whether a device's target area is the one door it's fitted to: a lock's, or a sensor's portal or contact plate
 * (p440–441). Moving such a device moves it to another door.
 * @param {DeviceArea|null|undefined} area
 * @returns {boolean}
 */
export const doorBound = (area) => ["portal", "lock"].includes(area?.kind);

/**
 * Whether a device's target area points some way, so placing or moving it asks which: a cone, or a line or block
 * of squares (p440–441).
 * @param {DeviceArea|null|undefined} area
 * @returns {boolean}
 */
export const turnsArea = (area) => ["cone", "line", "squares"].includes(area?.kind);

/**
 * The checks that open a lock (Table 7.9's Open Skill): Security/Disable,
 * with Falsify/Forgery for the readers and scanners an access item fools (††,
 * which a computer used to forge it lends Computers synergy), Bluff/Deception
 * for a voice print, and an untyped Analysis (Int) check for a puzzle box.
 */
const DISABLE = Object.freeze({ skill: "security", check: "disable", attribute: "int" });
const FORGERY = Object.freeze({ skill: "falsify", check: "forgery", attribute: "int", computers: true });
const DECEPTION = Object.freeze({ skill: "bluff", check: "deception", attribute: "cha" });
const ANALYSIS = Object.freeze({ skill: "analysis", check: null, attribute: "int" });
const PORTAL = Object.freeze({ kind: "portal" });

/**
 * A lock's Damage save is +PR × `save`, its Open DC 10 + PR × `open`, its XP
 * PR × `xp`. Breaking a lock marked `breakOnly` (†) doesn't open what it
 * seals: it only stops anyone opening it with a check, and the portal must be
 * forced separately. A lock is found with what it seals, so it has no Detect
 * or Disable DC of its own.
 */
const LOCKS = {
	badgeReader: { save: 1, open: 2, xp: 2, opens: [DISABLE, FORGERY], breakOnly: true },
	carDoorLock: { save: 2, open: 2, xp: 3, opens: [DISABLE] },
	combinationLock: { save: 2, open: 2, xp: 2, opens: [DISABLE] },
	deadBolt: { save: 3, open: 3, xp: 6, opens: [DISABLE] },
	doorHinge: { save: 2, open: 1, xp: 1, opens: [DISABLE] },
	keypadLock: { save: 1, open: 2, xp: 2, opens: [DISABLE], breakOnly: true },
	printScanner: { save: 1, open: 3, xp: 4, opens: [DISABLE, FORGERY], breakOnly: true },
	maglock: { save: 3, open: 3, xp: 7, opens: [DISABLE] },
	padlock: { save: 2, open: 1, xp: 1, opens: [DISABLE] },
	puzzleBox: { save: 2, open: 4, xp: 6, opens: [ANALYSIS] },
	retinalScanner: { save: 1, open: 5, xp: 8, opens: [DISABLE, FORGERY], breakOnly: true },
	safeLock: { save: 4, open: 3, xp: 7, opens: [DISABLE] },
	signatureAnalyzer: { save: 1, open: 3, xp: 6, opens: [DISABLE, FORGERY], breakOnly: true },
	tumblerLock: { save: 3, open: 2, xp: 3, opens: [DISABLE] },
	vaultLock: { save: 5, open: 5, xp: 10, opens: [DISABLE] },
	voicePrintScanner: { save: 1, open: 4, xp: 6, opens: [DISABLE, DECEPTION], breakOnly: true }
};

/**
 * A sensor's Awareness bonus is +PR × `awareness`; its Detect and Disable DCs
 * 10 + PR × `detect` and `disable` (null for one found automatically). How it's
 * set off (`trips`):
 * - "auto" (∆∆): anyone it can sense trips it unless it's disabled;
 * - "opposed": its Awareness check, never capped, against the character's best
 *   bonus with the `opposed` skills (Dex), which take the Armor Check Penalty (**);
 * - "save" (ΩΩ): a Reflex save against `saveDc` + PR avoids it.
 * A video camera's Awareness is a watcher's own when someone watches the feed (Ω).
 */
const SENSORS = {
	chemicalSniffer: { area: { kind: "radius", feet: 5 }, trips: "auto", awareness: null, detect: 3, disable: 3, xp: 8 },
	circuitWires: { area: PORTAL, trips: "auto", awareness: null, detect: 2, disable: 4, xp: 8 },
	contactPlate: { area: { kind: "lock" }, trips: "auto", awareness: null, detect: 2, disable: 2, xp: 4 },
	heatSensor: { area: { kind: "radius", feet: 5 }, trips: "auto", awareness: null, detect: 4, disable: 3, xp: 10 },
	metalDetector: { area: { kind: "entry" }, trips: "auto", awareness: null, detect: null, disable: 3, xp: 6 },
	motionSensor: { area: { kind: "cone", feet: 25 }, trips: "opposed", opposed: ["acrobatics"], awareness: 2, detect: 4, disable: 3, xp: 8 },
	noiseSensor: { area: { kind: "radius", feet: 10 }, trips: "opposed", opposed: ["blend", "sneak"], awareness: 3, detect: 4, disable: 3, xp: 8 },
	pressurePlate: { area: { kind: "squares", base: 0, squares: 1 }, trips: "auto", awareness: null, detect: 3, disable: 4, xp: 8 },
	tripwire: { area: { kind: "line", squares: 1 }, trips: "save", saveDc: 10, awareness: null, detect: 2, disable: 2, xp: 4 },
	laserTripwire: { area: { kind: "line", squares: 2 }, trips: "save", saveDc: 15, awareness: null, detect: 3, disable: 3, xp: 6 },
	vibrationSensor: { area: { kind: "radius", feet: 5 }, trips: "opposed", opposed: ["blend", "sneak"], awareness: 4, detect: 4, disable: 3, xp: 8 },
	videoCamera: { area: { kind: "cone", feet: 25 }, trips: "opposed", opposed: ["blend", "sneak"], awareness: 2, detect: 2, disable: 3, xp: 6, watched: true },
	xRayCheckpoint: { area: { kind: "entry" }, trips: "auto", awareness: null, detect: null, disable: 3, xp: 6 }
};

/**
 * A trap's damage: (PR × `per` + `add`) dice of `die`, of `types`. Traps
 * attack in one of four ways: an attack bonus of +PR × `attack`; a Reflex save
 * against `save` + PR, which halves the damage (rounded down); an automatic hit
 * (`auto`); or neither (`none`), leaving what it does to the GC. Others:
 * - `repeats` (§): it attacks 1 character in its area each round until disabled or out of shots, PR × 5 of them;
 * - `delayed` (∞): its effect comes 1d4+1 rounds after it's set off;
 * - `increment` (∞∞): its area's feet are its range increment, and its threat range is half its PR (rounded up);
 * - `perDie` (§§): an automated explosive's XP is multiplied by its damage dice, at most 10;
 * - `wild` (◊): rarely linked to locks or sensors; set to catch animals, and sometimes people;
 * - `cage` (◊◊): the caught character is inside a cage with a Damage save of +PR × 3 and a Disable DC of 10 + PR × 2;
 * - `condition`: what a hit leaves them with;
 * - `special`: its damage is per the explosive, the weapon, drowning or a contagion, which the GC supplies.
 */
const TRAPS = {
	acidJet: { area: { kind: "range", feet: 1, min: 5 }, save: 10, damage: { per: 1, add: 0, die: 6, types: ["acid"] }, increment: true, detect: 4, disable: 2, xp: 10 },
	explosive: { area: { kind: "blast" }, special: "explosive", detect: 3, disable: 3, xp: 8, perDie: true },
	handgun: { area: { kind: "weapon" }, attack: 2, special: "weapon", repeats: true, detect: 4, disable: 3, xp: 5 },
	rifle: { area: { kind: "weapon" }, attack: 2, special: "weapon", repeats: true, detect: 3, disable: 3, xp: 8 },
	tactical: { area: { kind: "weapon" }, attack: 2, special: "weapon", repeats: true, detect: 2, disable: 3, xp: 10 },
	bearTrap: { area: { kind: "squares", base: 1, squares: 0 }, save: 10, damage: { per: 1, add: 0, die: 4, types: ["lethal"] }, wild: true, detect: 2, disable: 2, xp: 6 },
	cageTrap: { area: { kind: "squares", base: 1, squares: 0 }, save: 10, cage: true, wild: true, detect: 2, disable: 2, xp: 4 },
	crushingWall: { area: { kind: "squares", base: 10, squares: 1 }, auto: true, delayed: true, damage: { per: 2, add: 0, die: 6, types: ["lethal"] }, detect: 3, disable: 2, xp: 4 },
	spikedCrushingWall: { area: { kind: "squares", base: 10, squares: 1 }, auto: true, delayed: true, damage: { per: 2, add: 0, die: 8, types: ["lethal"] }, detect: 3, disable: 2, xp: 4 },
	electrifiedSurface: { area: { kind: "squares", base: 10, squares: 1 }, auto: true, damage: { per: 1, add: 0, die: 10, types: ["electric"] }, detect: 3, disable: 3, xp: 4 },
	fireJet: { area: { kind: "range", feet: 1, min: 5 }, save: 10, damage: { per: 1, add: 0, die: 6, types: ["fire"] }, increment: true, detect: 4, disable: 2, xp: 10 },
	floodingChamber: { area: { kind: "squares", base: 10, squares: 1 }, none: true, delayed: true, special: "drowning", detect: 2, disable: 2, xp: 4 },
	gasVent: { area: { kind: "radius", feet: 5 }, none: true, special: "contagion", detect: 4, disable: 2, xp: 4 },
	buzzSaw: { area: { kind: "near" }, attack: 2, repeats: true, damage: { per: 1, add: 2, die: 6, types: ["lethal"] }, detect: 3, disable: 3, xp: 6 },
	klaxon: { area: { kind: "radius", feet: 10 }, none: true, alarm: true, detect: 3, disable: 2, xp: 6 },
	laserMesh: { area: { kind: "room" }, save: 12, damage: { per: 2, add: 0, die: 6, types: ["laser"] }, detect: 3, disable: 3, xp: 10 },
	laserTurret: { area: { kind: "range", feet: 25 }, attack: 2, repeats: true, damage: { per: 1, add: 0, die: 6, types: ["laser"] }, increment: true, detect: 3, disable: 4, xp: 10 },
	netGun: { area: { kind: "range", feet: 10 }, attack: 3, condition: "entangled", increment: true, detect: 2, disable: 3, xp: 6 },
	pit: { area: { kind: "squares", base: 0, squares: 1 }, save: 12, damage: { per: 1, add: 0, die: 6, types: ["falling"] }, detect: 3, disable: 3, xp: 4 },
	spikedPit: { area: { kind: "squares", base: 0, squares: 1 }, save: 12, damage: { per: 1, add: 0, die: 8, types: ["falling"] }, detect: 3, disable: 3, xp: 4 },
	poisonDart: { area: { kind: "range", feet: 5 }, attack: 2, repeats: true, special: "contagion", increment: true, detect: 3, disable: 2, xp: 6 },
	springBlade: { area: { kind: "adjacent" }, save: 12, damage: { per: 1, add: 0, die: 8, types: ["lethal"] }, detect: 2, disable: 2, xp: 4 },
	springRam: { area: { kind: "adjacent" }, save: 12, damage: { per: 1, add: 0, die: 8, types: ["subdual"] }, detect: 2, disable: 2, xp: 4 },
	steamJet: { area: { kind: "near" }, save: 10, damage: { per: 1, add: 0, die: 4, types: ["heat"] }, detect: 4, disable: 2, xp: 6 },
	strobeFlash: { area: { kind: "radius", feet: 5 }, save: 12, damage: { per: 1, add: 0, die: 6, types: ["flash"] }, detect: 2, disable: 3, xp: 8 },
	ultrasonicSiren: { area: { kind: "radius", feet: 5 }, auto: true, damage: { per: 1, add: 0, die: 6, types: ["bang"] }, detect: 2, disable: 3, xp: 8 }
};

/** Table 7.9, by group. */
export const SECURITY_DEVICES = Object.freeze({
	locks: Object.freeze(LOCKS),
	sensors: Object.freeze(SENSORS),
	traps: Object.freeze(TRAPS)
});

/** The groups, in the table's order. */
export const DEVICE_GROUPS = Object.freeze(Object.keys(SECURITY_DEVICES));

/** The most an automated explosive's XP grows by its dice (Table 7.9 §§). */
export const EXPLOSIVE_DICE_LIMIT = 10;

/** Shots a repeating trap fires before it runs dry: PR × 5 (§). */
export const SHOTS_PER_PR = 5;

/** A delayed trap's effect comes this long after it's set off (∞). */
export const DELAY = "1d4+1";

/** A trap's error range; its threat range is 20 but for the ranged traps that take half their PR (p439, ∞∞). */
export const TRAP_ERROR = 1;

/** The checks that find any device (p439). */
export const DETECT_CHECKS = Object.freeze([
	Object.freeze({ skill: "notice", check: "awareness", attribute: "wis" }),
	Object.freeze({ skill: "search", check: "perception", attribute: "int" })
]);

/** The check that makes a device inoperative (p439). */
export const DISABLE_CHECK = DISABLE;

/** A caged character's cage (◊◊): its Damage save is +PR × 3 and Security/Disable opens it against 10 + PR × 2. */
export const CAGE = Object.freeze({ save: 3, disable: 2 });

/**
 * @param {string} key A device key in any group.
 * @returns {{group: string, device: object}|null}
 */
export function findDevice(key) {
	for (const [group, devices] of Object.entries(SECURITY_DEVICES)) {
		if (Object.hasOwn(devices, key)) return { group, device: devices[key] };
	}
	return null;
}

/** @param {unknown} pr @returns {number} A Power Rating, a whole number of 0 or more. */
const rating = (pr) => wholeNumber(Number(pr));

/**
 * A trap's threat range at a Power Rating: 20 only, or half its PR (rounded up)
 * for a ranged trap whose PR doubles as its range increment (∞∞). A PR 5 laser
 * turret threatens on 18–20.
 * @param {object} device
 * @param {number} pr
 * @returns {number} How many numbers threaten, counting down from 20.
 */
export const trapThreat = (device, pr) => (device.increment ? Math.max(1, Math.ceil(rating(pr) / 2)) : 1);

/**
 * How big a device's target area is at a Power Rating, in feet for a radius,
 * cone or range increment, or in 5-ft. squares for a line or a set of squares.
 * @param {DeviceArea} area
 * @param {number} pr
 * @returns {{kind: string, feet?: number, squares?: number}}
 */
export function areaSize(area, pr) {
	const p = rating(pr);
	switch (area.kind) {
		case "radius":
		case "cone":
			return { kind: area.kind, feet: p * area.feet };
		case "range":
			return { kind: area.kind, feet: Math.max(area.min ?? 0, p * area.feet) };
		case "line":
			return { kind: area.kind, squares: p * area.squares };
		case "squares":
			return { kind: area.kind, squares: (area.base ?? 0) + p * area.squares };
		case "room":
			return { kind: area.kind, squares: p };
		case "near":
		case "adjacent":
			return { kind: area.kind, squares: 1 };
		default:
			return { kind: area.kind };
	}
}

/**
 * A trap's damage dice at a Power Rating, as a roll formula, e.g. "4d6".
 * @param {{per: number, add: number, die: number}|undefined} damage
 * @param {number} pr
 * @param {number} [perDie=0] Points more a die, from whoever installed it (Trap Master's 1, p200).
 * @returns {string} "" when it deals none of its own.
 */
export function trapDamage(damage, pr, perDie = 0) {
	if (!damage) return "";
	const count = rating(pr) * damage.per + damage.add;
	if (count <= 0) return "";
	const extra = Math.max(0, Math.trunc(perDie) || 0) * count;
	return extra ? `${count}d${damage.die} + ${extra}` : `${count}d${damage.die}`;
}

/**
 * @typedef {object} DeviceNumbers A device's statistics at a Power Rating (Table 7.9).
 * @property {string} group "locks", "sensors" or "traps".
 * @property {number} pr
 * @property {number} xp
 * @property {number|null} detect   Null for a lock, found with what it seals, or a sensor found automatically.
 * @property {number|null} disable  Null for a lock, which is opened rather than disabled.
 * @property {number|null} defense  Its Defense when attacked: its Detect DC (p439).
 * @property {{kind: string, feet?: number, squares?: number}} [area]
 * @property {number} [open]        A lock's Open DC.
 * @property {number} [save]        A lock's Damage save bonus.
 * @property {object[]} [opens]     The checks that open a lock.
 * @property {boolean} [breakOnly]  Breaking the lock doesn't open its portal (†).
 * @property {number|null} [awareness] A sensor's Awareness bonus; null for one tripped automatically.
 * @property {"auto"|"opposed"|"save"} [trips]
 * @property {string[]} [opposed]   The skills a character opposes it with.
 * @property {number} [saveDc]      The Reflex save that avoids a tripwire, or a trap's.
 * @property {number|null} [attack] A trap's attack bonus.
 * @property {boolean} [auto]       A trap that hits automatically.
 * @property {string} [damage]      A trap's damage dice.
 * @property {string[]} [types]
 * @property {number} [threat]      How many numbers a trap threatens on, counting down from 20.
 * @property {number} [shots]       A repeating trap's shots.
 * @property {boolean} [repeats]
 * @property {boolean} [delayed]
 * @property {string} [special]
 * @property {string} [condition]
 * @property {{save: number, disable: number}} [cage]
 */

/**
 * A device's numbers at a Power Rating (Table 7.9).
 * @param {string} key
 * @param {number} pr
 * @param {object} [options]
 * @param {number} [options.dice=1]        An automated explosive's damage dice, which multiply its XP (at most 10, §§).
 * @param {number|null} [options.hidden]   A hider's Stash Item (Scenery) result, which is its Detect DC instead (∆).
 * @param {number} [options.perDie=0]      A trap's damage more a die (trapDamage).
 * @returns {DeviceNumbers|null}
 */
export function deviceNumbers(key, pr, { dice = 1, hidden = null, perDie: extraPerDie = 0 } = {}) {
	const found = findDevice(key);
	if (!found) return null;
	const { group, device } = found;
	const p = rating(pr);
	const dc = (multiplier) => (multiplier == null ? null : 10 + p * multiplier);
	const perDie = device.perDie ? Math.min(EXPLOSIVE_DICE_LIMIT, Math.max(1, Math.trunc(dice) || 1)) : 1;
	const hiddenDc = Number.isFinite(hidden) && hidden !== null ? Math.trunc(hidden) : null;
	if (group === "locks") {
		// A lock is found with its door, so its only DC to beat is opening it.
		return {
			group, pr: p, xp: p * device.xp, detect: null, disable: null, defense: null, area: { kind: "portal" },
			open: dc(device.open), save: p * device.save, opens: device.opens, breakOnly: Boolean(device.breakOnly)
		};
	}
	const detect = hiddenDc ?? dc(device.detect);
	const base = { group, pr: p, xp: p * device.xp * perDie, detect, disable: dc(device.disable), defense: detect, area: areaSize(device.area, p) };
	if (group === "sensors") {
		return {
			...base,
			awareness: device.awareness == null ? null : p * device.awareness,
			trips: device.trips,
			opposed: device.opposed ?? [],
			...(device.trips === "save" ? { saveDc: device.saveDc + p } : {}),
			watched: Boolean(device.watched)
		};
	}
	return {
		...base,
		attack: device.attack == null ? null : p * device.attack,
		...(device.save != null ? { saveDc: device.save + p } : {}),
		auto: Boolean(device.auto),
		none: Boolean(device.none),
		damage: trapDamage(device.damage, p, extraPerDie),
		types: device.damage?.types ?? [],
		threat: trapThreat(device, p),
		repeats: Boolean(device.repeats),
		shots: device.repeats ? p * SHOTS_PER_PR : 0,
		delayed: Boolean(device.delayed),
		special: device.special ?? "",
		condition: device.condition ?? "",
		alarm: Boolean(device.alarm),
		wild: Boolean(device.wild),
		...(device.cage ? { cage: { save: p * CAGE.save, disable: 10 + p * CAGE.disable } } : {})
	};
}

/**
 * Whether a sensor senses a character (p439): its Awareness result against
 * the character's result with the skill they oppose it with. The higher
 * result wins; equal results go to the higher bonus (p91); still equal, it's
 * rolled again.
 * @param {{result: number, bonus: number}} sensor
 * @param {{result: number, bonus: number}} character
 * @returns {"tripped"|"evaded"|"again"}
 */
export function sensorContest(sensor, character) {
	if (sensor.result !== character.result) return sensor.result > character.result ? "tripped" : "evaded";
	if (sensor.bonus !== character.bonus) return sensor.bonus > character.bonus ? "tripped" : "evaded";
	return "again";
}

/**
 * A metal detector against composite weapons (p303; M146): it doesn't spot them automatically, but makes a
 * Notice/Awareness check with a bonus of its Power Rating × 2, opposed by the carrier's Sleight of Hand/Stash Item
 * (Person) check; on the carrier's success the weapon slips through.
 */
export const COMPOSITE_SENSING = Object.freeze({ awareness: 2, skill: "sleightOfHand", check: "stashItemPerson", attribute: "dex" });

/**
 * Whether a metal detector meets a character only with its composite check (p303; M146): every weapon they carry has
 * the composite quality, as their upgrades leave it. Anyone carrying another weapon, or none, trips it as Table 7.9's
 * ∆∆ has it; what other metal someone carries is the GC's.
 * @param {string} key The device's key.
 * @param {{code: string}[][]} weapons Each carried weapon's qualities.
 * @returns {boolean}
 */
export function compositeOnly(key, weapons) {
	if (key !== "metalDetector" || !weapons?.length) return false;
	return weapons.every((qualities) => (qualities ?? []).some((quality) => quality.code === "CMP"));
}

/**
 * A metal detector's Awareness bonus against composite weapons (p303): its Power Rating × 2.
 * @param {number} pr
 * @returns {number}
 */
export const compositeAwareness = (pr) => rating(pr) * COMPOSITE_SENSING.awareness;

/**
 * A trap's attack (p439): a Standard Attack whose error range is 1 and whose
 * threat range is 20, or half its PR for a ranged trap (∞∞). It hits on its
 * Defense or more, never on an error; a threat that hits is a threat.
 * @param {object} input
 * @param {number} input.natural The d20.
 * @param {number} input.bonus   The trap's attack bonus.
 * @param {number} input.defense The target's Defense.
 * @param {number} [input.threat=1]
 * @returns {{total: number, hit: boolean, threat: boolean, error: boolean}}
 */
export function trapAttack({ natural, bonus, defense, threat = 1 }) {
	const total = natural + bonus;
	const error = natural <= TRAP_ERROR;
	const hit = !error && total >= defense;
	return { total, hit, threat: hit && natural > 20 - Math.max(1, threat), error };
}

/**
 * The damage a trap's Reflex save leaves (p439): half, rounded down, on a success; with Evasion none on a success, and
 * half on a failure from Evasion II, unless flat-footed (p39; F-198).
 * @param {number} amount
 * @param {boolean} saved
 * @param {{evasion?: number, flatFooted?: boolean}} [evading]
 * @returns {number}
 */
export const trapSaveDamage = (amount, saved, { evasion = 0, flatFooted = false } = {}) => sharedDamage(amount, reflexShare({ saved, evasion, flatFooted }));

/**
 * A lock against damage (p439): its Damage save, against the usual DC for the
 * damage. Failing breaks it; that opens what it seals unless the lock is one
 * whose breaking only stops it being opened with a check (†).
 * @param {object} input
 * @param {number} input.result   The Damage save's result.
 * @param {number} input.dc
 * @param {boolean} input.breakOnly
 * @returns {{broken: boolean, opens: boolean}}
 */
export function lockDamage({ result, dc, breakOnly }) {
	const broken = result < dc;
	return { broken, opens: broken && !breakOnly };
}

/** A Disable check against a device of this Power Rating or more is a Complex Task, a Challenge a point (p158). */
export const DISABLE_TASK_POWER = 2;

/**
 * The Challenges a Disable check against a device takes as a Complex Task (p158): its Power Rating, from 2 up.
 * @param {number} pr
 * @returns {number} 0 when a single check does.
 */
export const disableChallenges = (pr) => (rating(pr) >= DISABLE_TASK_POWER ? rating(pr) : 0);

/**
 * What a Security/Disable check does to a placed device (p158–159). It disables at the device's Disable DC. An error
 * leaves it working and, when it's linked to a security system, sets the system off. A critical failure does that
 * too, and the character can't disable it at all, though their own tests say they did, until an opponent uses it or
 * the scene ends. A threat takes ½ the time, a critical success ¼. A character barred already only fools themself.
 * @param {object} input
 * @param {string|null} input.tier The check's resultTier.
 * @param {number} input.result
 * @param {number} input.dc
 * @param {boolean} [input.barred=false] A critical failure barred this character this scene.
 * @returns {{disabled: boolean, trips: boolean, bars: boolean, fooled: boolean, time: number}}
 */
export function deviceDisable({ tier, result, dc, barred = false }) {
	const none = { disabled: false, trips: false, bars: false, fooled: false, time: 1 };
	if (barred) return { ...none, fooled: true };
	if (tier === "criticalFailure") return { ...none, trips: true, bars: true, fooled: true };
	if (tier === "error") return { ...none, trips: true };
	return { ...none, disabled: result >= dc, time: tier === "criticalSuccess" ? 1 / 4 : tier === "threat" ? 1 / 2 : 1 };
}
