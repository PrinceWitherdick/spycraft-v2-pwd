/**
 * Vehicle qualities beyond heavy armor (p294–297): chaff and flares, reactive
 * armor, flammable, capital scale, drones, point defense, and the qualities
 * that help the people aboard (ejection seats, hot, luxury, camouflaged),
 * which become rules for them as gear's do (module/rules/gear-rules.js).
 * Pure: no Foundry globals. Page numbers are PDF page indexes (printed page + 2).
 */

import { advantageCount } from "./conflicts.js";
import { MILE, jammingCut, signalReception } from "./electronics.js";
import { hasQuality, plain, qualityParam } from "./gear-codes.js";

/** Chaff and flares widen thermal- and radar-guided missiles' error range until the round ends (p294). */
export const COUNTERMEASURES_ERROR = 2;

/** The self-guidance kinds chaff and flares confuse (module/rules/combat.js selfGuidance). */
export const COUNTERMEASURE_GUIDANCE = Object.freeze(["infrared", "radar"]);

/** Reactive armor's DR/— against each hit from a tactical weapon's HE or HEAT warhead (p296). */
export const REACTIVE_ARMOR_DR = "2d10";

/** Flammable: the Damage save penalty against fire, and the multiple of fire damage taken (p295). */
export const FLAMMABLE = Object.freeze({ save: -5, scale: 2 });

/** A threat range no roll reaches, for attacks that can't score a critical hit. */
export const NO_THREAT = 21;

/** A drone's weapons' attack penalty (p294). */
export const DRONE_ATTACK_PENALTY = -4;

/** Point defense: a d20 per cluster against a missile hit; these destroy it, and a 1 puts the cluster out for the scene (p296). */
export const POINT_DEFENSE = Object.freeze({ destroy: 18, jam: 1 });

/** The weapon categories that fire warheads: the tactical launchers and mortars, and vehicle weapons (p296, p299–300). */
const WARHEAD_CATEGORIES = Object.freeze(["grenadeLauncher", "rocketLauncher", "missileLauncher", "mortar", "vehicle"]);

/**
 * Whether a hit comes from a tactical weapon's HE or HEAT warhead, which
 * reactive armor answers (p296): a launcher, mortar or vehicle weapon firing
 * HE or HEAT rounds, or its standard explosive round.
 * @param {string} category The weapon's category.
 * @param {string} ammoKind  The round's kind (AMMO_KINDS), "standard" for none.
 * @param {string[]} types   The hit's damage types.
 * @returns {boolean}
 */
export function warheadHit(category, ammoKind, types = []) {
	if (!WARHEAD_CATEGORIES.includes(category)) return false;
	return ["highExplosive", "heat"].includes(ammoKind) || (ammoKind === "standard" && types.includes("explosive"));
}

/**
 * Whether chaff and flares launched this round confuse an attack (p294): a
 * thermal- or radar-guided missile at a vehicle that launched them this round.
 * @param {string|null} guidance selfGuidance's.
 * @param {string} launched  The round the vehicle launched them, "<combat>:<round>", or "".
 * @param {string} now       The current round, the same way.
 * @returns {boolean}
 */
export function confusedByCountermeasures(guidance, launched, now) {
	return Boolean(launched) && launched === now && COUNTERMEASURE_GUIDANCE.includes(guidance);
}

/**
 * Whether capital scale stops an attack's critical hit (p294): unarmed attacks, close range (melee) weapons and
 * firearms never score one against it.
 * @param {{code: string}[]} qualities The target vehicle's.
 * @param {string} kind attackKind's: unarmed, melee, hurled, firearm, explosive.
 * @returns {boolean}
 */
export const capitalScaleBlocks = (qualities, kind) => hasQuality(qualities, "CAP") && ["unarmed", "melee", "firearm"].includes(kind);

/**
 * Whether a capital-scale vehicle's driver loses an opposed Maneuver check outright (p294; M146): the vehicle has the
 * quality and the other side's vehicle hasn't. Two capital-scale vehicles roll as usual, and so does one against a
 * side with no vehicle, since the page names "another vehicle".
 * @param {{code: string}[]|null|undefined} mine The side's vehicle's qualities; null for a side with no vehicle.
 * @param {{code: string}[]|null|undefined} theirs The other side's; null for a side with no vehicle.
 * @returns {boolean}
 */
export const capitalScaleLoses = (mine, theirs) => Array.isArray(mine) && Array.isArray(theirs) && hasQuality(mine, "CAP") && !hasQuality(theirs, "CAP");

/**
 * A conflict round's result once capital scale settles it (p294; M146): the role that loses outright loses whatever the
 * totals. If it lost on the rolls too the round stands; otherwise (a win or a tie) the other role wins at the lowest
 * grade, with no margin, no Lead shift and the one Advantage, as a loser who wins anyway does (p34). A round nobody
 * wins (both sides' help went wrong, p93) stays so.
 * @template {{winner: string|null, margin: number, advantages: number, shift: number, needsRollOff?: boolean, noContest?: boolean}} Round
 * @param {Round} round sureRound's.
 * @param {"predator"|"prey"|null} loser The role whose capital-scale vehicle loses, or null.
 * @returns {Round & {capitalLoser?: string}}
 */
export function capitalScaleRound(round, loser) {
	if (!loser || round.noContest) return round;
	const winner = loser === "predator" ? "prey" : "predator";
	if (round.winner === winner) return { ...round, capitalLoser: loser };
	const { rescued: _rescued, moreAdvantages: _more, ...rest } = round;
	return { ...rest, winner, margin: 0, advantages: advantageCount(0), shift: 0, needsRollOff: false, capitalLoser: loser };
}

/**
 * What flammable does to a fire hit on a vehicle (p295): its damage doubled and its Damage save at −5.
 * @param {{code: string}[]} qualities
 * @param {string} type The damage type.
 * @returns {{scale: number, save: number}}
 */
export function flammableFire(qualities, type) {
	return type === "fire" && hasQuality(qualities, "FLM") ? { ...FLAMMABLE } : { scale: 1, save: 0 };
}

/**
 * The rules a vehicle's qualities give the people aboard (p294–297), as a
 * rule source's rules: the driver of a camouflaged vehicle in its terrain
 * gains +2 with Blend/Stealth and Sneak/Hide; an ejection seat's +6 with the
 * Reflex save to escape it as it's destroyed or crashes; hot's +1 gear with
 * Impress while the target sees it; luxury's +2 with Impress inside for its
 * owner. The book gives ejection seats and hot to the crew, but the system
 * can't tell crew from passengers, so everyone aboard is asked about them
 * (docs/rules/gear.md). A drone's −4 with its weapons is hostModifiers'.
 * @param {{code: string, param: string}[]} qualities
 * @param {object} aboard
 * @param {boolean} aboard.driver Driving it.
 * @param {string} aboard.name  The vehicle's name, for the dialog's boxes.
 * @returns {object[]}
 */
export function aboardRules(qualities, { driver, name }) {
	const rules = [];
	const add = (code, rule) => rules.push({ id: `vehicle-${code}`, ...rule });
	const terrain = qualityParam(qualities, "CMF");
	if (driver && hasQuality(qualities, "CMF")) {
		add("CMF", {
			kind: "modifier", roll: "skill", value: 2, when: { check: ["blend.stealth", "sneak.hide"], ask: true },
			text: `${name} is in its terrain${terrain ? ` (${terrain})` : ""}`
		});
	}
	if (hasQuality(qualities, "EJS")) {
		add("EJS", { kind: "modifier", roll: "save", value: 6, when: { save: "reflex", ask: true }, text: `Ejecting from ${name} as it's destroyed or crashes` });
	}
	if (hasQuality(qualities, "HOT")) {
		add("HOT", { kind: "modifier", roll: "skill", type: "gear", value: 1, when: { skill: "impress", ask: true }, text: `The target can see ${name}` });
	}
	if (hasQuality(qualities, "LUX")) {
		add("LUX", { kind: "modifier", roll: "skill", value: 2, when: { skill: "impress", ask: true }, text: `Taken for the owner of ${name}, inside it` });
	}
	return rules;
}

/** Above this speed an ejection seat's damage is lethal (p294: supersonic). */
export const EJECTION_SUPERSONIC_MPH = 750;

/**
 * What using an ejection seat does to whoever rides it out (p294; M146): 2d6 subdual damage, or 3d6 lethal damage
 * when the vehicle travels faster than 750 MPH.
 * @param {number} mph The vehicle's speed.
 * @returns {{formula: string, type: "subdual"|"lethal"}}
 */
export function ejectionDamage(mph) {
	return Number(mph) > EJECTION_SUPERSONIC_MPH ? { formula: "3d6", type: "lethal" } : { formula: "2d6", type: "subdual" };
}

/**
 * The attack modifiers a weapon takes from the item it's installed in: a drone's −4 (p294).
 * @param {{id: string, name: string, type: string, qualityList?: {code: string}[]}|null} host
 *   The host as the gear rules read it (module/rules/gear-rules.js gearEntryOf).
 * @returns {{label: string, name: string, value: number, ref: string}[]}
 */
export function hostModifiers(host) {
	if (host?.type !== "vehicle" || !hasQuality(host.qualityList, "DRN")) return [];
	return [{ label: "feat", name: host.name, value: DRONE_ATTACK_PENALTY, ref: `gear:${host.id}/drone` }];
}

// ---------- The rest of the vehicle qualities (p291, p294–297, M42) ----------

/**
 * Table 4.71 (p291): each vehicle category's Drive focus, and the extra penalty an untrained check to control one
 * takes.
 */
export const VEHICLE_CATEGORIES = Object.freeze({
	personalGround: { focus: "Personal Ground Vehicles", untrained: -6 },
	standardGround: { focus: "Standard Ground Vehicles", untrained: -4 },
	heavyGround: { focus: "Heavy Ground Vehicles", untrained: -6 },
	mount: { focus: "Mounts and Animal-Drawn Vehicles", untrained: -6 },
	personalAir: { focus: "Personal Aircraft", untrained: -8 },
	performanceAir: { focus: "Performance Aircraft", untrained: -10 },
	serviceAir: { focus: "Service Aircraft", untrained: -8 },
	rotaryWing: { focus: "Rotary-Wing Aircraft", untrained: -12 },
	personalWater: { focus: "Personal Watercraft", untrained: -4 },
	standardWater: { focus: "Standard Watercraft", untrained: -4 },
	ship: { focus: "Ships", untrained: -8 },
	submarine: { focus: "Submarines", untrained: -6 }
});

/** Forgiving eases the untrained penalty by this much (p295). */
export const FORGIVING_EASE = 2;

/** Unforgiving deepens the untrained penalty by this much (p296). */
export const UNFORGIVING_DEEPEN = 4;

/**
 * The penalty an untrained Maneuver check with a vehicle takes (Table 4.71, p291, p295–296): its category's, eased by
 * 2 for forgiving (never above 0) and deepened by 4 for unforgiving. Trained only makes the check impossible.
 * @param {string} vehicleType
 * @param {{code: string}[]} [qualities]
 * @returns {{penalty: number, allowed: boolean}}
 */
export function untrainedManeuver(vehicleType, qualities = []) {
	const base = VEHICLE_CATEGORIES[vehicleType]?.untrained ?? 0;
	const eased = Math.min(0, base + (hasQuality(qualities, "FOR") ? FORGIVING_EASE : 0));
	return { penalty: eased - (hasQuality(qualities, "UNF") ? UNFORGIVING_DEEPEN : 0), allowed: !hasQuality(qualities, "TRO") };
}

/**
 * Whether a driver is untrained with a vehicle (Table 4.71, p291): no ranks in its Maneuver skill, or, for Drive and
 * a personal vehicle's Acrobatics (whose focuses come from Drive), no Drive focus for its category.
 * @param {{skill: string}} check maneuverCheck's.
 * @param {string} vehicleType
 * @param {Record<string, {ranks?: number, focuses?: Iterable<string>}>|undefined} skills The driver's.
 * @param {object} [options]
 * @param {boolean} [options.focus=true] Judge the Drive focus too. An NPC's focuses come from its stat block, which
 *   rarely names one, so only its ranks count.
 * @returns {boolean|null} Null when the driver's skills can't be read.
 */
export function untrainedDriver(check, vehicleType, skills, { focus = true } = {}) {
	const own = skills?.[check.skill];
	if (!own || own.ranks === undefined) return null;
	if (!(own.ranks > 0)) return true;
	const needsFocus = check.skill === "drive" || (check.skill === "acrobatics" && vehicleType.startsWith("personal"));
	if (!needsFocus || !focus) return false;
	const focuses = [...(skills.drive?.focuses ?? [])].map((focus) => String(focus).toLowerCase());
	return !focuses.includes(String(VEHICLE_CATEGORIES[vehicleType]?.focus ?? "").toLowerCase());
}

/**
 * The action dice it costs to activate an error on a Maneuver check made with a vehicle, beyond the usual 1
 * (p294–297): dependable +1, unreliable −1, forgiving +1.
 * @param {{code: string}[]} [qualities]
 * @returns {number}
 */
export const maneuverErrorCost = (qualities = []) => (hasQuality(qualities, "DEP") ? 1 : 0) - (hasQuality(qualities, "UNR") ? 1 : 0)
	+ (hasQuality(qualities, "FOR") ? 1 : 0);

/**
 * A muscle-powered vehicle's numbers (p296): its Acceleration Rating the crew's average Strength modifier, top MPH
 * their average Constitution and cruising MPH half that, all rounded down. A crew position nobody fills counts as
 * Strength and Constitution 0 (a −5 modifier).
 * @param {{strMod: number, con: number}[]} crew Those aboard, driver first.
 * @param {number|null} positions Its crew positions (the first Occupancy number).
 * @returns {{acceleration: number, top: number, cruise: number}}
 */
export function musclePower(crew, positions) {
	const count = Math.max(1, Math.trunc(positions ?? 0) || crew.length || 1);
	const seats = Array.from({ length: count }, (_, index) => crew[index] ?? { strMod: -5, con: 0 });
	const average = (key) => seats.reduce((sum, seat) => sum + (Number(seat[key]) || 0), 0) / count;
	const top = Math.max(0, Math.floor(average("con")));
	return { acceleration: Math.max(0, Math.floor(average("strMod"))), top, cruise: Math.floor(top / 2) };
}

/** Vertical takeoff and landing: up to this much of one Rating may be traded for the other, a half action (p297). */
export const VTL_SHIFT = 2;

/**
 * A VTOL aircraft's Ratings with up to 2 traded from one to the other (p297).
 * @param {{acceleration: number|null, turning: number|null}} ratings
 * @param {number} shift Positive raises Acceleration and lowers Turning.
 * @returns {{acceleration: number|null, turning: number|null}}
 */
export function vtlRatings({ acceleration, turning }, shift) {
	const step = Math.max(-VTL_SHIFT, Math.min(VTL_SHIFT, Math.trunc(shift) || 0));
	if (!step || acceleration === null || acceleration === undefined || turning === null || turning === undefined) return { acceleration, turning };
	return { acceleration: Math.max(0, acceleration + step), turning: Math.max(0, turning - step) };
}

/** Open: the extra lethal damage each occupant takes in a crash, by the cover it gives (p296). */
export const OPEN_CRASH_DAMAGE = Object.freeze({ none: "4d6", quarter: "3d6", half: "2d6", threeQuarters: "1d6" });

/**
 * The cover an open vehicle's occupants have (p296), from its parameter: "no cover", "1/4 cover"…
 * @param {{code: string, param?: string}[]} [qualities]
 * @returns {"none"|"quarter"|"half"|"threeQuarters"|null} Null when it isn't open.
 */
export function openCover(qualities = []) {
	const quality = qualities.find((entry) => entry.code === "OPN");
	if (!quality) return null;
	const text = String(quality.param ?? "").replace(/\s+/g, "");
	if (text.startsWith("3/4")) return "threeQuarters";
	if (text.startsWith("1/2")) return "half";
	if (text.startsWith("1/4")) return "quarter";
	return "none";
}

/** Uncomfortable: the crash save's DC rises this much unless the vehicle is also open (p296). */
export const UNCOMFORTABLE_CRASH_DC = 5;

/**
 * A crash's Reflex save DC for those aboard (p296, p367): 5 more in an uncomfortable vehicle that isn't open.
 * @param {number} dc The crash's own: half the damage.
 * @param {{code: string}[]} [qualities]
 * @returns {number}
 */
export const crashDcFor = (dc, qualities = []) => dc + (hasQuality(qualities, "UNC") && !hasQuality(qualities, "OPN") ? UNCOMFORTABLE_CRASH_DC : 0);

/** Redundant systems' locations as Table 4.72's results (p296): the crew's is the occupant result, steering the controls. */
const REDUNDANT_RESULTS = Object.freeze({
	crew: "occupant", occupant: "occupant", engine: "engine", fuel: "fuel", steering: "controls", controls: "controls",
	traction: "traction", lift: "lift", rotors: "rotors", flotation: "flotation", cargo: "cargo"
});

/**
 * The Table 4.72 results a vehicle's redundant systems cover (p296).
 * @param {{code: string, param?: string}[]} [qualities]
 * @returns {string[]}
 */
export function redundantResults(qualities = []) {
	return qualities.filter((entry) => entry.code === "RDD")
		.flatMap((entry) => String(entry.param ?? "").split(","))
		.map((part) => REDUNDANT_RESULTS[part.trim().toLowerCase()])
		.filter(Boolean);
}

/**
 * Whether redundant systems ignore a damage result (p296): the first one in each location they list.
 * @param {string} result A Table 4.72 result.
 * @param {{code: string, param?: string}[]} qualities
 * @param {string[]} [spent] Results already ignored since the vehicle was last repaired.
 * @returns {boolean}
 */
export const redundantIgnores = (result, qualities, spent = []) => redundantResults(qualities).includes(result) && !spent.includes(result);

/** Fire suppression: the fire damage it takes off at the start of each round the vehicle burns (p294). */
export const FIRE_SUPPRESSION = "1d6";

/**
 * A vehicle's jamming gear's Power Rating (p296): switching it on or off takes that many half actions.
 * @param {{code: string, param?: string}[]} [qualities]
 * @returns {number} 0 without the quality.
 */
export function jammingPower(qualities = []) {
	const quality = qualities.find((entry) => entry.code === "JAM");
	return quality ? Math.max(0, Number.parseInt(quality.param, 10) || 0) : 0;
}

/**
 * Size categories active jamming gear adds to its vehicle's radar signature (p296): half its Power Rating, rounded down.
 * @param {number} power
 * @returns {number}
 */
export const jammingGrowth = (power) => Math.floor(Math.max(0, power) / 2);

/**
 * The rules poor visibility gives those aboard (p296): its penalty with checks that need sight (the Vision tag). The
 * vehicle's own weapons aren't hurt. With "X" there are no windows at all, which is the GC's to rule on.
 * @param {{code: string, param?: string}[]} [qualities]
 * @param {string} [name] The vehicle's.
 * @returns {object[]}
 */
export function visibilityRules(qualities = [], name = "") {
	const quality = qualities.find((entry) => entry.code === "PVI");
	if (!quality) return [];
	const value = Number.parseInt(String(quality.param ?? "").replace("–", "-"), 10);
	if (!Number.isFinite(value)) return [{ id: "vehicle-PVI", kind: "note", text: `${name}: no windows; nobody aboard can see out` }];
	return [{ id: "vehicle-PVI", kind: "modifier", roll: "skill", value: Math.min(0, value), when: { tags: ["VIS"] }, text: `${name}: poor visibility` }];
}

/** All vehicle jamming gear has a range increment of 5 miles (p296). */
export const VEHICLE_JAMMING_INCREMENT = 5 * MILE;

// ---------- Drone links (p294, p297, p278) ----------

/**
 * How each drone in the vehicle tables is controlled (p297): by cable or by radio with a Signal Rating, out to a
 * maximum range in feet. The tables' quality says only "DRN (radio)" or "DRN (cable)". Keyed by the drone's name.
 */
export const DRONE_LINKS = Object.freeze({
	"drone, recon": Object.freeze({ kind: "radio", signal: 4, feet: 3 * MILE }),
	"drone, rov": Object.freeze({ kind: "cable", signal: null, feet: 2500 }),
	"drone, eod": Object.freeze({ kind: "cable", signal: null, feet: 500 }),
	"uav, close-range": Object.freeze({ kind: "radio", signal: 3, feet: 15 * MILE }),
	"uav, mid-range": Object.freeze({ kind: "radio", signal: 4, feet: 40 * MILE }),
	"uav, high-endurance": Object.freeze({ kind: "radio", signal: 5, feet: 100 * MILE }),
	"uav, tilt-rotor": Object.freeze({ kind: "radio", signal: 3, feet: 7 * MILE })
});

/**
 * @typedef {object} DroneLink  How a drone is controlled (p294, p297).
 * @property {"radio"|"cable"} kind
 * @property {number|null} signal Its radio Signal Rating; null for a cable, or when it isn't known.
 * @property {number|null} feet   Its maximum range; null when it isn't known.
 */

/**
 * A drone's control link (p294, p297): DRONE_LINKS' entry for its name, else what its quality says ("DRN (radio 4)"
 * gives the Signal Rating; a bare "DRN" is taken as radio). A name that contains a table drone's name is read as it.
 * Null for a vehicle that isn't a drone.
 * @param {object} input
 * @param {{code: string, param?: string}[]} [input.qualityList]
 * @param {string} [input.name]
 * @returns {DroneLink|null}
 */
export function droneLink({ qualityList = [], name = "" }) {
	const quality = qualityList.find((entry) => entry.code === "DRN");
	if (!quality) return null;
	const key = plain(name).toLowerCase();
	const listed = DRONE_LINKS[key] ?? Object.entries(DRONE_LINKS).find(([entry]) => key.includes(entry))?.[1] ?? null;
	const param = plain(quality.param ?? "").toLowerCase();
	const kind = param.includes("cable") ? "cable" : param.includes("radio") ? "radio" : listed?.kind ?? "radio";
	const rating = Number.parseInt(param.match(/\d+/)?.[0] ?? "", 10);
	const signal = kind === "cable" ? null : Number.isFinite(rating) ? rating : listed?.kind === "radio" ? listed.signal : null;
	return { kind, signal, feet: listed && listed.kind === kind ? listed.feet : null };
}

/**
 * Whether a drone still has its control signal (p294, p278). Its maximum range is a flat limit: beyond it, the link
 * is lost. A radio link is jammed once the jamming signals overlapping it take its Signal Rating to 0 or below (each
 * jammer's Power Rating less its whole range increments to the path, jammingCut); a cable can't be jammed. With no
 * distance to measure (the two on different scenes), the GC judges it.
 * @param {object} input
 * @param {DroneLink|null} input.link
 * @param {number|null} input.feet The distance between the operator and the drone.
 * @param {{power: number, increment: number|null, feet: number}[]} [input.jammers]
 * @returns {{status: "linked"|"outOfRange"|"jammed"|"unknown", signal: number|null}|null} `signal` is what's left of
 *   a radio link's Signal Rating.
 */
export function droneLinkStatus({ link, feet, jammers = [] }) {
	if (!link) return null;
	const signal = link.kind === "radio" && Number.isFinite(link.signal) ? link.signal - jammers.reduce((sum, jammer) => sum + jammingCut(jammer), 0) : null;
	if (signal !== null && signal <= 0) return { status: "jammed", signal };
	if (!Number.isFinite(feet)) return { status: "unknown", signal };
	if (Number.isFinite(link.feet) && feet > link.feet) return { status: "outOfRange", signal };
	return { status: "linked", signal };
}

// ---------- Cover aboard (p295, p296) ----------

/** Cover in quarters, as the attack dialog counts it (module/rules/combat.js COVER). */
const COVER_STEPS = Object.freeze({ none: 0, quarter: 1, half: 2, threeQuarters: 3 });

/** Whoever fires a weapon on a firmpoint is exposed at ½ cover (p295). */
export const FIRMPOINT_COVER = COVER_STEPS.half;

/** A passenger shooting out through firing ports keeps "near-total cover" (p297), read as ¾ (Q20; M146). */
export const FIRING_PORT_COVER = COVER_STEPS.threeQuarters;

/**
 * The cover a character aboard a vehicle has against an attack (p295–296), in quarters: ½ while they're exposed
 * firing a firmpoint's weapon, which is the cover they have whatever the vehicle; otherwise an open vehicle's cover
 * (openCover's bracket); a passenger who has shot out through a vehicle's firing ports keeps near-total cover, read as
 * ¾ (p297; M146, Q20), or the open vehicle's when that's better. 0 for anyone else: an enclosed vehicle's occupants are
 * attacked through it, which the GC rules.
 * @param {object} input
 * @param {boolean} [input.gunner=false] Fired a firmpoint's weapon since their last Initiative Count.
 * @param {"none"|"quarter"|"half"|"threeQuarters"|null} [input.open=null] openCover's for their vehicle.
 * @param {boolean} [input.port=false] Attacked out through its firing ports since their last Initiative Count.
 * @returns {number}
 */
export function aboardCoverStep({ gunner = false, open = null, port = false }) {
	if (gunner) return FIRMPOINT_COVER;
	const vehicle = COVER_STEPS[open] ?? 0;
	return port ? Math.max(vehicle, FIRING_PORT_COVER) : vehicle;
}

/**
 * Vehicle qualities the GC runs, listed on the vehicle sheet as reminders (p294–297). Comfortable, uncomfortable,
 * sensors and wind power play themselves (M121).
 */
export const REMINDER_QUALITIES = Object.freeze(["DUC", "FMP", "GEV", "LSP", "LVQ", "UNP", "WPN"]);

// ---------- Gliding (p297, p195; M145) ----------

/** The qualities of a vehicle with no engine: unpowered (gliders, parachutes) and wind powered (a balloon) (p297–298). */
export const UNPOWERED_QUALITIES = Object.freeze(["UNP", "WND"]);

/**
 * Whether a vehicle has an engine: only a powered aircraft's pilot gains Smash in a chase, not a skydiver or a balloon
 * pilot (p367).
 * @param {{code: string}[]} [qualities]
 * @returns {boolean}
 */
export const enginePowered = (qualities = []) => !UNPOWERED_QUALITIES.some((code) => hasQuality(qualities, code));

/**
 * How far an unpowered air vehicle glides sideways for each foot it descends (p297): 8 times, 6 for a service aircraft
 * and 4 for a performance aircraft.
 */
export const GLIDE_MULTIPLIERS = Object.freeze({ serviceAir: 6, performanceAir: 4, air: 8 });

/** The air vehicle types (Tables 4.21–4.24). */
const AIR_TYPES = Object.freeze(["personalAir", "rotaryWing", "performanceAir", "serviceAir"]);

/**
 * An unpowered air vehicle's gliding multiplier (p297), with what its pilot's options add (Wind Rider's 2, p195). Null
 * for a vehicle that doesn't glide: one with an engine, or not an air vehicle.
 * @param {object} input
 * @param {{code: string}[]} [input.qualities] The vehicle's qualities.
 * @param {string} input.vehicleType
 * @param {number} [input.bonus=0] The pilot's `glideMultiplier`.
 * @returns {number|null}
 */
export function glideMultiplier({ qualities = [], vehicleType, bonus = 0 }) {
	if (!hasQuality(qualities, "UNP") || !AIR_TYPES.includes(vehicleType)) return null;
	return (GLIDE_MULTIPLIERS[vehicleType] ?? GLIDE_MULTIPLIERS.air) + Math.max(0, Math.trunc(Number(bonus) || 0));
}

/**
 * How far a glide carries sideways (p297): up to the height lost times the multiplier.
 * @param {number} feet Height lost.
 * @param {number|null} multiplier glideMultiplier's.
 * @returns {number}
 */
export const glideDistance = (feet, multiplier) => (multiplier ? Math.max(0, Number(feet) || 0) * multiplier : 0);

// ---------- Sensors (p278, p293, p296; M121) ----------

/** All vehicle sensors have a range increment of 10 miles (p296). */
export const VEHICLE_SENSOR_INCREMENT = 10 * MILE;

/** The signature each sensor a vehicle lists reads (p293, p296): the tables print a thermal sensor as "heat" once. */
const SENSOR_KINDS = Object.freeze({ radar: "radar", sonar: "sonar", thermal: "thermal", heat: "thermal" });

/** The tags of the check that finds a vehicle with a sensor (p293): Gear Only (the sensor), Hearing and Vision. */
export const SENSOR_SWEEP_TAGS = Object.freeze(["GRO", "HER", "VIS"]);

/**
 * A vehicle's sensors (p296): each kind its sensors quality lists with its Power Rating, as "SEN (radar 7, sonar 4)".
 * One listed with no number has no Power Rating on record (Table 4.22's multi-role fighter prints "heat, radar").
 * @param {{code: string, param?: string}[]} [qualities]
 * @returns {{kind: "radar"|"sonar"|"thermal", power: number|null}[]}
 */
export function vehicleSensors(qualities = []) {
	const sensors = new Map();
	for (const quality of qualities.filter((entry) => entry.code === "SEN")) {
		for (const part of plain(quality.param ?? "").split(",")) {
			const match = part.trim().toLowerCase().match(/^(radar|sonar|thermal|heat)(?:\s+(\d+))?$/);
			if (!match) continue;
			const kind = SENSOR_KINDS[match[1]];
			const power = match[2] === undefined ? null : Number(match[2]);
			// The better of two of a kind.
			if (!sensors.has(kind) || (power ?? -1) > (sensors.get(kind) ?? -1)) sensors.set(kind, power);
		}
	}
	return [...sensors].map(([kind, power]) => ({ kind, power }));
}

/**
 * A sensor sweep for a vehicle (p278, p293, p296). The sensor's signal has its Power Rating and a 10-mile range
 * increment: within 5 increments it reaches the target; at 6 to 10 it's degraded, and an Electronics (Int) check
 * against Table 4.64's DC picks it up first; past 10 it's lost; and jamming that takes its Power Rating to 0 or below
 * blinds it. A signal that reaches the target finds it with an Electronics (Int) check against its signature DC for
 * that kind of sensor (Table 4.75). A target with no such signature (sonar out of the water) can't be found by it.
 * @param {object} input
 * @param {number} input.power  The sensor's Power Rating.
 * @param {number} input.feet   From the sensor to the target.
 * @param {number|null} input.signature The target's signature DC for the sensor's kind (signatureDefense); null for none.
 * @param {{power: number, increment: number|null, feet: number}[]} [input.jammers]
 * @returns {{status: "clear"|"degraded"|"lost"|"jammed"|"blind", increments: number, power: number, signalDc: number|null,
 *   dc: number|null}} `signalDc` is the degraded signal's DC, `dc` the signature DC once the signal reaches.
 */
export function sensorSweep({ power, feet, signature, jammers = [] }) {
	const reception = signalReception({ power, increment: VEHICLE_SENSOR_INCREMENT, feet, jammers });
	if (signature === null || signature === undefined) return { status: "blind", increments: reception.increments, power: reception.power, signalDc: null, dc: null };
	const reaches = reception.status === "clear" || reception.status === "degraded";
	return { status: reception.status, increments: reception.increments, power: reception.power, signalDc: reception.dc, dc: reaches ? signature : null };
}

// ---------- Comfort on a long trip (p294, p296; M121) ----------

/** Seconds in an hour. */
const HOUR = 3600;

/**
 * The whole hours in some continuous overland travel.
 * @param {number} seconds
 * @returns {number}
 */
export const travelHours = (seconds) => Math.floor(Math.max(0, Number(seconds) || 0) / HOUR);

/**
 * The subdual damage an uncomfortable vehicle has dealt each of those aboard over some continuous overland travel
 * (p296): 1 point for each hour after the first.
 * @param {number} seconds How long it has travelled without stopping.
 * @returns {number}
 */
export const uncomfortableSubdual = (seconds) => Math.max(0, travelHours(seconds) - 1);

/**
 * What a stretch of continuous overland travel does to those aboard (p294, p296): the subdual damage an uncomfortable
 * vehicle deals each of them for the hours it completes, and the whole hours a comfortable one lets them recover
 * vitality for as if resting. A vehicle with both qualities has neither (p294).
 * @param {{code: string}[]} qualities
 * @param {number} before Seconds travelled without stopping before this stretch.
 * @param {number} after  And after it.
 * @returns {{subdual: number, restHours: number}}
 */
export function travelComfort(qualities, before, after) {
	const uncomfortable = hasQuality(qualities, "UNC");
	const comfortable = hasQuality(qualities, "COM");
	return {
		subdual: uncomfortable && !comfortable ? Math.max(0, uncomfortableSubdual(after) - uncomfortableSubdual(before)) : 0,
		restHours: comfortable && !uncomfortable ? Math.max(0, travelHours(after) - travelHours(before)) : 0
	};
}

