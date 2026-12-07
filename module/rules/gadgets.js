/**
 * Gadgets (p280–283): a Housing, which may be any Common Item or gear pick of Nuisance Size or larger, and the
 * Mechanisms built into it, each a Gadget pick. What the Mechanisms do beyond their columns is written as rules on
 * each pack entry (module/rules/gear-rules.js); this file holds what the rules can't say: which Mechanism an entry
 * is, which need switching on, the gadget's Knowledge DC and Damage save, the Mechanisms a failed save loses, the
 * Attack Mechanism's attack, Healing, EMP, Skill check, Incinerator, Burrow, Hidden compartment, Incorporeal, Remote
 * control and the miniature gear pick's changes. Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { parseRange } from "./combat.js";
import { NATURES_FURY } from "./events.js";
import { GADGET_HOUSINGS } from "./gear.js";
import { SIZE_ORDER } from "./gear-codes.js";
import { wholeNumber } from "./modifiers.js";
import { burrowing } from "./npc-qualities.js";
import { miniatureOversize } from "./workbench.js";

/**
 * Each Mechanism of Table 4.10 (p230–231), by the start of its name:
 * - `activation` (†): turned on or off with a half action (p280);
 * - `use`: of those, one that's used rather than left on, its battery counting uses (Attack, Healing, EMP…); every
 *   other † Mechanism does nothing while it's off;
 * - `choice`: what's chosen when the gadget is requested (an attribute, a skill, a damage type, a check, the item
 *   it shields or miniaturizes), kept on the owned Mechanism;
 * - `option`: one of the options a miniature gear pick opens (p282), which works on the pick in the same Housing.
 * - `noOverrun`: it can't be used past its battery life until it's recharged (Table 4.10's ††: the EMP, p230–231; M137).
 * Longer names come first, so "EMP hardening" isn't read as "EMP".
 */
const MECHANISMS = [
	// The Bag Full of Guns supplements' complete gadgets (This Is My Gun p11; module/rules/books.js): each counts as one
	// Gadget pick, with its benefits in its own text and rules.
	["boomerang asds", { key: "boomerangAsds" }],
	["commander's digital assistant", { key: "commandersDigitalAssistant" }],
	["land warrior system", { key: "landWarriorSystem" }],
	["ahead of its time", { key: "aheadOfItsTime", option: true }],
	["ahead of it's time", { key: "aheadOfItsTime", option: true }],
	["attack", { key: "attack", activation: true, use: true, choice: "damageType" }],
	["attribute boost", { key: "attributeBoost", activation: true, choice: "attribute" }],
	["battery life boost", { key: "batteryLifeBoost", option: true }],
	["burrow", { key: "burrow", activation: true, choice: "burrower" }],
	["chemical transfer", { key: "chemicalTransfer", activation: true, use: true }],
	["common item, miniature", { key: "commonItemMiniature", choice: "commonItem" }],
	["damage reduction", { key: "damageReduction" }],
	["damage resistance", { key: "damageResistance", choice: "resistance" }],
	["damage save boost", { key: "damageSaveBoost" }],
	["defense boost", { key: "defenseBoost", activation: true }],
	["disguised gadget", { key: "disguisedGadget" }],
	["durable gadget", { key: "durableGadget" }],
	["emp hardening", { key: "empHardening", choice: "shielded" }],
	["emp", { key: "emp", activation: true, use: true, noOverrun: true }],
	["flight", { key: "flight", activation: true }],
	["gear pick, miniature", { key: "gearPickMiniature", choice: "gearPick" }],
	["healing", { key: "healing", activation: true, use: true }],
	["hidden compartment", { key: "hiddenCompartment", choice: "stored" }],
	["hologram", { key: "hologram", activation: true }],
	["incinerator", { key: "incinerator", activation: true, use: true }],
	["incorporeal", { key: "incorporeal", activation: true }],
	["invisibility", { key: "invisibility", activation: true, choice: "invisible" }],
	["media-safe", { key: "mediaSafe" }],
	["power rating boost", { key: "powerRatingBoost", option: true }],
	["proteus modification", { key: "proteusModification", activation: true, choice: "secondHousing" }],
	["regeneration", { key: "regeneration", activation: true, use: true }],
	["remote control", { key: "remoteControl" }],
	["result cap boost", { key: "resultCapBoost", option: true }],
	["self-destruct", { key: "selfDestruct", activation: true, use: true }],
	["sensor mask", { key: "sensorMask", activation: true, choice: "sensors" }],
	["silence", { key: "silence", activation: true }],
	["skill boost", { key: "skillBoost", activation: true, choice: "skill" }],
	["skill check", { key: "skillCheck", activation: true, use: true, choice: "check" }],
	["speed boost", { key: "speedBoost", activation: true }],
	["turret, hidden", { key: "turretHidden", activation: true }],
	["upgraded", { key: "upgraded", option: true }],
	["vehicle defense system", { key: "vehicleDefenseSystem", activation: true, use: true }],
	["voice control", { key: "voiceControl" }],
	["weather control", { key: "weatherControl", activation: true }],
	["x-ray vision", { key: "xRayVision", activation: true }]
].sort((a, b) => b[0].length - a[0].length);

/**
 * @typedef {object} MechanismKind
 * @property {string} key
 * @property {boolean} activation Turned on and off with a half action (†).
 * @property {boolean} use        Used, not left on.
 * @property {boolean} standing   A † Mechanism left on, which does nothing while it's off.
 * @property {string} choice      What's chosen when it's requested, or "".
 * @property {boolean} option     A miniature gear pick's option (p282).
 */

/**
 * Which Mechanism an entry is, by its name as Table 4.10 prints it.
 * @param {string} name
 * @returns {MechanismKind|null}
 */
export function mechanismKind(name) {
	const value = String(name ?? "").trim().toLowerCase().replace(/[’‘]/g, "'");
	const found = MECHANISMS.find(([start]) => value.startsWith(start))?.[1];
	if (!found) return null;
	const activation = Boolean(found.activation);
	const use = Boolean(found.use);
	return {
		key: found.key, activation, use, standing: activation && !use, choice: found.choice ?? "", option: Boolean(found.option),
		noOverrun: Boolean(found.noOverrun)
	};
}

/** The Mechanisms that build a miniaturized item into the Housing (p281). */
export const MINIATURES = Object.freeze(["commonItemMiniature", "gearPickMiniature"]);

/* -------------------------------------------- */
/*  The gadget                                   */
/* -------------------------------------------- */

/**
 * @typedef {object} GadgetPart A Mechanism as the gadget reads it.
 * @property {string} id
 * @property {string} key       Its MechanismKind key.
 * @property {number|null} power Its Power Rating as worked on.
 * @property {number|null} save  Its Damage save column, e.g. 4 for "+4" (Damage save boost).
 * @property {boolean} lost      Lost to a failed Damage save (p281).
 */

/**
 * A gadget's numbers (p280–281, Table 4.66):
 * - Knowledge DC: the Housing's Size row, less 2 a Mechanism beyond the first, plus each Disguised gadget's Power
 *   Rating; a readied miniature halves it (rounded up);
 * - Damage save: the Housing's listed save when it's a gear item that prints one, else its Size row's, plus each
 *   Durable gadget's Power Rating and each Damage save boost's column;
 * - the most Mechanisms the Housing holds, and how many it has.
 * Lost Mechanisms count toward neither the Knowledge DC nor the save.
 * @param {object} input
 * @param {string} input.size              The Housing's Size letter.
 * @param {number|null} [input.listedSave] A gear item Housing's own Damage save.
 * @param {GadgetPart[]} input.parts
 * @param {boolean} [input.readied=false]  A miniature Common Item or gear pick is out (p281).
 * @returns {{knowledgeDc: number|null, save: number|null, max: number|null, count: number, intact: number, destroyed: boolean}}
 */
export function gadgetNumbers({ size, listedSave = null, parts, readied = false }) {
	const row = GADGET_HOUSINGS[size] ?? null;
	const intact = parts.filter((part) => !part.lost);
	const sum = (key, read) => intact.filter((part) => part.key === key).reduce((total, part) => total + (Number(read(part)) || 0), 0);
	let knowledgeDc = row ? row.knowledgeDc - 2 * Math.max(0, intact.length - 1) + sum("disguisedGadget", (part) => part.power) : null;
	if (knowledgeDc !== null && readied) knowledgeDc = Math.ceil(knowledgeDc / 2);
	const base = listedSave ?? row?.save ?? null;
	const save = base === null ? null : base + sum("durableGadget", (part) => part.power) + sum("damageSaveBoost", (part) => part.save);
	return { knowledgeDc, save, max: row?.mechanisms ?? null, count: parts.length, intact: intact.length, destroyed: parts.length > 0 && !intact.length };
}

/**
 * The Mechanisms a gadget loses to failed Damage saves (p281): 1 random Mechanism a failure, from those it still has.
 * The Housing is destroyed with the last.
 * @param {string[]} intact The ids of the Mechanisms it still has.
 * @param {number} failures
 * @param {() => number} [random=Math.random] A number in [0, 1).
 * @returns {{lost: string[], destroyed: boolean}}
 */
export function loseMechanisms(intact, failures, random = Math.random) {
	const left = [...intact];
	const lost = [];
	for (let count = 0; count < failures && left.length; count++) {
		const index = Math.min(left.length - 1, Math.floor(random() * left.length));
		lost.push(...left.splice(index, 1));
	}
	return { lost, destroyed: intact.length > 0 && !left.length };
}

/* -------------------------------------------- */
/*  Attack (p281)                                */
/* -------------------------------------------- */

/** The damage types an Attack Mechanism may deal: any but stress and subdual (p281). */
export const ATTACK_TYPES = Object.freeze(["lethal", "acid", "bang", "cold", "electric", "explosive", "fire", "flash", "heat", "laser", "vacuum"]);

/** What a cone or radius blast costs the Attack Mechanism's Power Rating (p281). */
export const BLAST_COST = Object.freeze({ cone: 1, radius: 2 });

/**
 * The Attack Mechanism's attack (p281): 1d6 a Power Rating of the type chosen, as a ranged attack with the left
 * number of its Rng column as its range increment; or, chosen when the gadget is requested, a cone or radius blast
 * with the right number as its blast increment, at 1 or 2 less Power Rating, which destroys the gadget.
 * @param {object} input
 * @param {number|null} input.power
 * @param {string} input.range The Rng column, e.g. "20 ft./10 ft.".
 * @param {"direct"|"cone"|"radius"} [input.mode="direct"]
 * @param {string} [input.type="lethal"]
 * @returns {{dice: number, damage: string, increment: number|null, blastFeet: number|null, destroys: boolean}|null} Null
 *   when the mode isn't open to it: a blast needs a blast increment and at least 1d6 left.
 */
export function gadgetAttack({ power, range, mode = "direct", type = "lethal" }) {
	const [direct, blast] = String(range ?? "").split("/").map((part) => parseRange(part).increment ?? NaN);
	const dice = (Math.trunc(Number(power)) || 0) - (BLAST_COST[mode] ?? 0);
	if (dice < 1) return null;
	const kind = ATTACK_TYPES.includes(type) ? type : "lethal";
	const damage = kind === "lethal" ? `${dice}d6` : `${dice}d6 ${kind}`;
	if (mode === "direct") return { dice, damage, increment: Number.isFinite(direct) ? direct : null, blastFeet: null, destroys: false };
	if (!Number.isFinite(blast)) return null;
	return { dice, damage, increment: null, blastFeet: blast, destroys: true };
}

/**
 * The attack modes an Attack Mechanism offers: direct always, and each blast its Power Rating and Rng allow.
 * @param {number|null} power
 * @param {string} range
 * @returns {string[]}
 */
export const attackModes = (power, range) => ["direct", "cone", "radius"].filter((mode) => gadgetAttack({ power, range, mode }));

/* -------------------------------------------- */
/*  Healing, EMP, Skill check, Incinerator       */
/* -------------------------------------------- */

/**
 * What Healing gives 1 person (p282): wound points equal to its Power Rating, and 1d8 vitality points a Power Rating.
 * @param {number|null} power
 * @returns {{wounds: number, vitality: string}|null}
 */
export function healingAmount(power) {
	const rating = Math.trunc(Number(power)) || 0;
	return rating > 0 ? { wounds: rating, vitality: `${rating}d8` } : null;
}

/**
 * An EMP's reach (p281, Table 4.10): a flat distance ("5 ft.") or dice of feet ("4d6 blast"), never an increment.
 * @param {string} range
 * @returns {{feet: number|null, formula: string|null}}
 */
export function empReach(range) {
	const text = String(range ?? "");
	const dice = text.match(/(\d+d\d+)/i)?.[1];
	if (dice) return { feet: null, formula: dice.toLowerCase() };
	return { feet: parseRange(text).increment, formula: null };
}

/**
 * Whether an EMP shorts out a device (p281): always without a Power Rating, else on a d10 at or above it. An
 * EMP-hardened device or vehicle is never touched (p281).
 * @param {object} input
 * @param {number|null} input.power The device's Power Rating, null for none.
 * @param {number} [input.roll]     The d10, for a device with one.
 * @param {boolean} [input.hardened=false]
 * @returns {boolean}
 */
export function empShorts({ power, roll, hardened = false }) {
	if (hardened) return false;
	if (power === null || power === undefined) return true;
	return Number(roll) >= Number(power);
}

/**
 * The Skill check Mechanism's bonus (p283): 4 a Power Rating, with no result cap, and its check's Gear and Gear Only
 * tags ignored.
 * @param {number|null} power
 * @returns {number}
 */
export const skillCheckBonus = (power) => 4 * (Math.trunc(Number(power)) || 0);

/**
 * An Incinerator's grades (p282): objects destroyed and broken by their Damage save bonus, the Fortitude save a
 * character or animal inside makes, and the fire damage they take on a success.
 */
export const INCINERATORS = Object.freeze({
	low: Object.freeze({ destroys: 5, breaks: 10, dc: 18, damage: "5d6" }),
	high: Object.freeze({ destroys: 10, breaks: 20, dc: 24, damage: "10d6" })
});

/**
 * What an Incinerator does to an object (p282).
 * @param {"low"|"high"} grade
 * @param {number} save The object's Damage save bonus.
 * @returns {"destroyed"|"broken"|"intact"}
 */
export function incinerated(grade, save) {
	const row = INCINERATORS[grade] ?? INCINERATORS.low;
	if (save <= row.destroys) return "destroyed";
	return save <= row.breaks ? "broken" : "intact";
}

/**
 * An Incinerator's grade, by its name as Table 4.10 prints it ("Incinerator, high-grade").
 * @param {string} name
 * @returns {"low"|"high"}
 */
export const incineratorGrade = (name) => (/high/i.test(String(name ?? "")) ? "high" : "low");

/**
 * Incinerating a living character or animal is murder (p281): 10 Reputation, or $500,000 Net Worth, in whichever the
 * character who did it keeps (rules/mission.js standingValue).
 */
export const INCINERATOR_MURDER = Object.freeze({ reputation: 10, netWorth: 500000 });

/* -------------------------------------------- */
/*  Burrow, Hidden compartment (p280–281)        */
/* -------------------------------------------- */

/**
 * What a Burrow Mechanism lets its user tunnel through (p280, p448), from the actor effects its rules make: each
 * Burrow switched on adds who it was requested for, "housing" for the Housing and anything else (its "@pick" left
 * unchosen) for the user.
 * @param {string[]|undefined} burrowers The `burrow` actor effect.
 * @param {number} strength The user's Strength score.
 * @returns {{through: number, sealedUpTo: number}|null}
 */
export function userBurrow(burrowers, strength) {
	return (burrowers ?? []).some((who) => who !== "housing") ? burrowing(strength) : null;
}

/**
 * What a Housing with Burrow tunnels through (p280): its Strength is its Damage save bonus.
 * @param {number|null} save The gadget's Damage save.
 * @returns {{through: number, sealedUpTo: number}|null}
 */
export const housingBurrow = (save) => (save === null || save === undefined ? null : burrowing(save));

/** Finding a gadget's hidden compartment: Notice/Awareness or Search/Perception, DC 25, with the Vision tag (p281). */
export const HIDDEN_COMPARTMENT = Object.freeze({ dc: 25, checks: Object.freeze(["notice.awareness", "search.perception"]) });

/**
 * Whether an item fits a hidden compartment (p281): at least 1 Size category smaller than the Housing. An unknown
 * Size can't be told, so it isn't held against the item.
 * @param {string} housingSize Size letters.
 * @param {string} itemSize
 * @returns {boolean|null} Null when either Size is unknown.
 */
export function fitsCompartment(housingSize, itemSize) {
	const housing = SIZE_ORDER.indexOf(housingSize);
	const item = SIZE_ORDER.indexOf(itemSize);
	if (housing < 0 || item < 0) return null;
	return item < housing;
}

/* -------------------------------------------- */
/*  Incorporeal, Remote control (p281–282)       */
/* -------------------------------------------- */

/**
 * The damage types an incorporeal character lets pass through (p281): those of physical attacks — weapons, blows,
 * collisions and falls, a blast's concussion and fragments, and acid, a substance that must touch. Energy and
 * whatever needs no physical connection (fire, heat, cold, electricity, lasers, flash, bang, vacuum, stress,
 * contagion) affects them normally.
 */
export const PHYSICAL_DAMAGE = Object.freeze(["lethal", "subdual", "collision", "falling", "explosive", "acid", "sneakAttack"]);

/**
 * What an incorporeal character takes of a hit (p281–282): its physical types pass through, unless an incorporeal
 * attacker dealt it (they affect each other normally); falling damage ignored sinks them that many feet into what
 * they land on. A hit mixing physical and other types keeps the others. Harm from within that no DR stops (dying,
 * bleeding, smoke, hunger, exertion) isn't an attack, so it still lands.
 * @param {{amounts: number[], types?: string[], ignoreDr?: boolean, toWounds?: boolean}} hit
 * @param {object} input
 * @param {boolean} input.incorporeal       The character hit is incorporeal.
 * @param {boolean} [input.fromIncorporeal] An incorporeal attacker dealt it.
 * @returns {{hit: object|null, passed: string[], sunk: number}} The hit left (null for none), the types that passed,
 *   and the feet sunk.
 */
export function incorporealHit(hit, { incorporeal, fromIncorporeal = false }) {
	const types = hit.types?.length ? hit.types : ["lethal"];
	if (!incorporeal || fromIncorporeal || hit.ignoreDr || hit.toWounds) return { hit, passed: [], sunk: 0 };
	const passed = types.filter((type) => PHYSICAL_DAMAGE.includes(type));
	if (!passed.length) return { hit, passed, sunk: 0 };
	const kept = types.filter((type) => !PHYSICAL_DAMAGE.includes(type));
	const sunk = passed.includes("falling") ? (hit.amounts ?? []).reduce((total, amount) => total + (Number(amount) || 0), 0) : 0;
	return { hit: kept.length ? { ...hit, types: kept } : null, passed, sunk };
}

/** A formerly incorporeal character whose head or torso is inside an object drops to −20 wound points (p282). */
export const SOLID_AGAIN_WOUNDS = -20;

/** The Caliber III Remote control gives the Housing a 20-ft. walking Speed (p282). */
export const REMOTE_WALK = Object.freeze({ caliber: 3, speed: 20 });

/**
 * The walking Speed a Remote control gives its Housing (p282).
 * @param {number} caliber
 * @returns {number|null}
 */
export const remoteWalk = (caliber) => (Number(caliber) >= REMOTE_WALK.caliber ? REMOTE_WALK.speed : null);

/* -------------------------------------------- */
/*  Sensor mask and Silence                      */
/* -------------------------------------------- */

/**
 * The security sensors a Sensor mask may name (p283, p437), and the Table 7.9 sensor each is. The book's "electric
 * eye" is read as the laser tripwire, its beam.
 */
export const MASKED_SENSORS = Object.freeze({
	chemicalSniffer: "chemicalSniffer",
	electricEye: "laserTripwire",
	heatSensor: "heatSensor",
	metalDetector: "metalDetector",
	motionSensor: "motionSensor",
	noiseSensor: "noiseSensor",
	pressurePlate: "pressurePlate",
	vibrationSensor: "vibrationSensor",
	xRaySensor: "xRayCheckpoint"
});

/**
 * A security sensor's Power Rating against a masked character (p283): less the mask's Power Rating, at least 0.
 * @param {number} device
 * @param {number} mask
 * @returns {number}
 */
export const maskedPower = (device, mask) => Math.max(0, (Number(device) || 0) - (Number(mask) || 0));

/**
 * Silence against an observer who can't see the character (p283): a penalty to Notice and Search checks of twice the
 * Power Rating, and that much error range.
 * @param {number|null} power
 * @returns {{modifier: number, error: number}}
 */
export function silenced(power) {
	const rating = wholeNumber(power);
	return { modifier: -2 * rating, error: rating };
}

/* -------------------------------------------- */
/*  Flight, Hologram, X-ray vision (p281–283)    */
/* -------------------------------------------- */

/**
 * The Flight Mechanism (p281): a flying Speed of 60 ft., 30 ft. climbing, never less than 30 ft. a round, since it
 * can't hover; a turn past 45° takes an Acrobatics/Tumble check at DC 25 and none passes 90°; the dodge bonus is
 * halved (rounded down); no Aim or Brace; Acceleration and Turning Ratings of 4.
 */
export const GADGET_FLIGHT = Object.freeze({
	speed: 60, climbing: 30, minimum: 30, sharpTurn: 45, maxTurn: 90, dc: 25, ratings: 4,
	check: Object.freeze({ skill: "acrobatics", check: "tumble" }),
	barred: Object.freeze(["aim", "brace"])
});

/**
 * A Flight Mechanism flier's condition effects (p281): the actions it rules out, with the warning that names the
 * gadget, the halved dodge bonus and the fixed foot ratings. Combat reads these generic fields, as it does a
 * condition's, rather than asking about the gadget.
 * @param {object} mods The character's conditionModifiers().
 * @param {{gadgetFlight?: boolean}} [effects] The character's feat effects.
 * @returns {object} The same mods when not flying on one.
 */
export function withGadgetFlight(mods, effects = {}) {
	if (!effects?.gadgetFlight || !mods) return mods;
	const barredWhy = { ...mods.barredWhy };
	for (const action of GADGET_FLIGHT.barred) barredWhy[action] ??= "spycraft.gadgets.flight.barred";
	return {
		...mods, barredActions: [...new Set([...(mods.barredActions ?? []), ...GADGET_FLIGHT.barred])], barredWhy,
		halveDodge: true, footRatings: GADGET_FLIGHT.ratings
	};
}

/**
 * The DC of the Notice/Awareness or Search/Perception check that sees through a Hologram (p281): 5 × its Power Rating,
 * which each image recorded beyond the first lowers by 1.
 * @param {object} input
 * @param {number|null} input.power The Mechanism's Power Rating.
 * @param {number} [input.images=1] The images it holds.
 * @returns {number}
 */
export function hologramDc({ power, images = 1 }) {
	const rating = Math.max(0, (Math.trunc(Number(power)) || 0) - Math.max(0, (Math.trunc(Number(images)) || 1) - 1));
	return 5 * rating;
}

/** An X-ray vision Mechanism sees through scenery and people whose Damage saves total up to 8 a Power Rating (p283). */
export const XRAY_PER_POWER = 8;

/**
 * The most Damage save bonus an X-ray vision Mechanism sees through (p283).
 * @param {number|null} power
 * @returns {number}
 */
export const xRayLimit = (power) => XRAY_PER_POWER * wholeNumber(power);

/**
 * Whether X-ray vision sees through what stands in the way (p283): the scenery and people between, their Damage save
 * bonuses added together, are no more than its limit. The holder may choose not to see through some of it.
 * @param {number} limit xRayLimit's, or the `xRaySees` effect.
 * @param {number[]} saves The Damage save bonus of each wall or person between.
 * @returns {boolean}
 */
export function xRaySees(limit, saves) {
	const total = (saves ?? []).reduce((sum, save) => sum + (Number(save) || 0), 0);
	return total <= (Number(limit) || 0);
}

/**
 * A wall's Damage save when the GC hasn't set one: drywall 4–7 in. thick (Table 4.8, p226; module/rules/damage.js),
 * the same scenery Bull Rush starts from.
 */
export const DEFAULT_WALL_SAVE = 10;

/* -------------------------------------------- */
/*  Weather control (p283)                       */
/* -------------------------------------------- */

/** What the two Weather control models reach, beyond the Nature's Fury effects their Power Rating's dice pay for (p231, p283). */
export const WEATHER_CONTROL = Object.freeze({
	constrained: Object.freeze({ miles: 25, extra: Object.freeze(["rainSnow.flashFlood", "rainSnow.blizzard", "wind.dustStorm"]) }),
	apocalyptic: Object.freeze({ miles: 50, extra: null })
});

/**
 * A Weather control Mechanism's model, by its name as Table 4.10 prints it ("Weather control, apocalyptic").
 * @param {string} name
 * @returns {"constrained"|"apocalyptic"}
 */
export const weatherGrade = (name) => (/apocalyptic/i.test(String(name ?? "")) ? "apocalyptic" : "constrained");

/**
 * The Nature's Fury effects a Weather control Mechanism may make (p283, Table 7.3): any whose action dice cost is no
 * more than its Power Rating; the constrained model may also make a flash flood, blizzard or dust storm, and the
 * apocalyptic one any effect the table lists. It spends no dice of the GC's.
 * @param {"constrained"|"apocalyptic"} grade
 * @param {number|null} power
 * @returns {{kind: string, key: string, dice: number|null}[]}
 */
export function weatherOptions(grade, power) {
	const rating = wholeNumber(power);
	const extra = WEATHER_CONTROL[grade]?.extra;
	// The apocalyptic model (extra null) reaches every row, whatever its dice cost.
	return Object.entries(NATURES_FURY).flatMap(([kind, rows]) => rows
		.filter((row) => extra === null || (row.dice != null ? row.dice <= rating : Boolean(extra?.includes(`${kind}.${row.key}`))))
		.map((row) => ({ kind, key: row.key, dice: row.dice })));
}

/* -------------------------------------------- */
/*  Chemical transfer, Proteus (p280, p282)      */
/* -------------------------------------------- */

/** Loading a new chemical sample into a Chemical transfer takes 3 full actions (p280). */
export const CHEMICAL_RELOAD = Object.freeze({ actions: 3 });

/**
 * A Proteus modification (p282): its second Housing, of the Housing's Size and the Mechanism's Caliber (a Common Item
 * counts as Caliber I), keeps its own numbers but its Complexity rises by 15/+2; switching takes 2 full rounds, and
 * damage to either Housing is suffered by both.
 */
export const PROTEUS = Object.freeze({ complexity: Object.freeze({ dc: 15, error: 2 }), rounds: 2, commonItemCaliber: 1 });

/**
 * What's wrong with a Proteus modification's second Housing (p282), if anything.
 * @param {object} input
 * @param {string} input.housingSize  The first Housing's Size letter.
 * @param {string} input.secondSize   The second's.
 * @param {number} input.caliber      The Mechanism's Caliber.
 * @param {number|null} input.secondCaliber The second Housing's Caliber; null for a Common Item.
 * @returns {("size"|"caliber")[]} Empty when it fits, or when a Size is unknown.
 */
export function proteusMisfits({ housingSize, secondSize, caliber, secondCaliber }) {
	const problems = [];
	if (housingSize && secondSize && housingSize !== secondSize) problems.push("size");
	if ((secondCaliber ?? PROTEUS.commonItemCaliber) !== (Math.trunc(Number(caliber)) || 1)) problems.push("caliber");
	return problems;
}

/* -------------------------------------------- */
/*  Miniatures and their options (p281–282)      */
/* -------------------------------------------- */

/** A miniaturized item's Complexity goes up by 15/+2 (p281). */
export const MINIATURE_COMPLEXITY = Object.freeze({ dc: 15, error: 2 });

/** A miniature gear pick in a Housing smaller than itself adds 5 to its Recoil (p281). */
export const MINIATURE_RECOIL = 5;

/**
 * A miniature gear pick's Recoil (p281): +5 while it's bigger than its Housing, its Mechanism counted `cut` Sizes
 * smaller (Micro-Miniaturized, p199; module/rules/workbench.js miniatureOversize). None when a Size is unknown.
 * @param {string} housingSize
 * @param {string} itemSize
 * @param {number} [cut=0]
 * @returns {number}
 */
export const miniatureRecoil = (housingSize, itemSize, cut = 0) => ((miniatureOversize(housingSize, itemSize, cut) ?? 0) > 0 ? MINIATURE_RECOIL : 0);

/**
 * What miniaturizing does to an item, and what the options in the same Housing add (p281–282):
 * - its Complexity +15/+2, its weight and battery life halved (rounded up);
 * - Battery life boost multiplies the halved battery life (its Battery column, "×2");
 * - Power Rating boost adds to its Power Rating, and Result cap boost to its result cap modifier;
 * - Recoil +5 when the Housing is a smaller Size than the item;
 * - readying or concealing it takes 1 full action (a Common Item) or a full action a Caliber (a gear pick);
 * - each Upgraded adds up to 3 upgrades for the gear pick (UPGRADED_UPGRADES), on top of its own;
 * - each Ahead of its Time lets the gear pick come from up to 1 decade a Caliber after the campaign's year
 *   (AHEAD_YEARS), which a historical season otherwise counts 1 Caliber higher (p409).
 * @param {object} input
 * @param {"commonItemMiniature"|"gearPickMiniature"} input.key
 * @param {number} [input.caliber=1]  The gear pick's Caliber.
 * @param {string} [input.housingSize] Size letters.
 * @param {string} [input.itemSize]
 * @param {{key: string, battery?: string, powerRating?: string, cap?: string, caliber?: number}[]} [input.options] The
 *   option Mechanisms in the Housing, with their columns and Calibers.
 * @returns {{complexity: {dc: number, error: number}, weightScale: number, batteryScale: number, power: number,
 *   cap: number, recoil: number, housingSize: string, itemSize: string, readyActions: number, upgrades: number,
 *   aheadYears: number}}
 */
export function miniatureChanges({ key, caliber = 1, housingSize = "", itemSize = "", options = [] }) {
	const number = (text) => Number(String(text ?? "").replace(/[–−]/g, "-").match(/[+-]?\d+/)?.[0] ?? 0) || 0;
	const sum = (option, column) => options.filter((entry) => entry.key === option).reduce((total, entry) => total + number(entry[column]), 0);
	const batteryBoost = options.filter((entry) => entry.key === "batteryLifeBoost").reduce((scale, entry) => scale * (number(entry.battery) || 1), 1);
	const pick = key === "gearPickMiniature";
	return {
		complexity: { ...MINIATURE_COMPLEXITY },
		weightScale: 0.5,
		batteryScale: 0.5 * batteryBoost,
		power: sum("powerRatingBoost", "powerRating"),
		cap: sum("resultCapBoost", "cap"),
		recoil: pick ? miniatureRecoil(housingSize, itemSize) : 0,
		// The Sizes it was worked out from, which the owner's Micro-Miniaturized reads again (p199; M93).
		housingSize, itemSize,
		readyActions: pick ? wholeNumber(caliber, { min: 1 }) : 1,
		upgrades: pick ? UPGRADED_UPGRADES * options.filter((entry) => entry.key === "upgraded").length : 0,
		aheadYears: pick ? options.filter((entry) => entry.key === "aheadOfItsTime")
			.reduce((total, entry) => total + aheadYears(entry.caliber), 0) : 0
	};
}

/** The upgrades each Upgraded Mechanism builds into a miniature gear pick in its Housing, at most (p281). */
export const UPGRADED_UPGRADES = 3;

/** The years past the campaign's that each Caliber of an Ahead of its Time Mechanism reaches (p281). */
export const AHEAD_YEARS = 10;

/**
 * How far past the campaign's year an Ahead of its Time Mechanism reaches (p281): a decade a Caliber.
 * @param {number} caliber
 * @returns {number}
 */
export const aheadYears = (caliber) => AHEAD_YEARS * wholeNumber(caliber, { min: 1 });

/**
 * Half a weight, rounded up to a whole pound (p281); a weight under a pound is halved as it is.
 * @param {number} weight
 * @param {number} [scale=0.5]
 * @returns {number}
 */
export function miniatureWeight(weight, scale = 0.5) {
	const value = Number(weight) || 0;
	const scaled = value * scale;
	return value >= 1 ? Math.ceil(scaled) : scaled;
}

/**
 * A battery scaled by a miniature (p281): its seconds or uses times the scale, rounded up; a dose supply is left alone.
 * @param {import("./battery.js").Battery|null} battery
 * @param {number} scale
 * @returns {import("./battery.js").Battery|null}
 */
export function scaledBattery(battery, scale) {
	if (!battery || battery.kind === "doses" || scale === 1) return battery;
	if (battery.kind === "time") return { ...battery, seconds: Math.max(1, Math.ceil(battery.seconds * scale)) };
	return { ...battery, uses: Math.max(1, Math.ceil(battery.uses * scale)) };
}
