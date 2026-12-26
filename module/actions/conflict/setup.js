import { t, warn } from "../../i18n.js";
import { PURSUITS, PURSUIT_TYPES, pursuitPairs } from "../../rules/conflict-play.js";
import {
	ALONGSIDE_COMBAT,
	CHASE_CLASS_BY_VEHICLE,
	MANHUNT_RADIUS,
	ROLES,
	SIDES,
	brainwashStartingLead,
	chaseModeFor,
	chaseStartingLead,
	footRatings,
	hackStartingLead,
	holdLead,
	iceManRating,
	infiltratedOrganization,
	largePreyCount,
	otherSide,
	infiltrationStartingLead,
	interrogationStartingLead,
	roleOf,
	seductionStartingLead,
	sideOf
} from "../../rules/conflicts.js";
import { accessPointFor, carriedSilhouettes, crackedBefore, priorBackDoor, wonOverFor } from "../../rules/intel.js";
import { terminalPower } from "../../rules/core-commands.js";
import { RATINGS } from "../../rules/organizations.js";
import { bestComputer, isWorkingComputer, programsOn } from "../electronics.js";
import { HACKING_SOFTWARE, hackingSoftware } from "../../rules/electronics.js";
import { customWarePower } from "../gear-feats.js";
import { securityRating } from "../../rules/workbench.js";
import { intelEffects, intelStore, turnedCharacter } from "../intel.js";
import { organizationOf } from "../membership.js";
import { ruleEffects } from "../../rules/feat-rules.js";
import { actorRules, targetContext } from "../feat-rules.js";
import { documentOf as actorOf, sideDriving } from "../vehicle-feats.js";
import { CONFLICT_VERSION, shipsOnly, sideDrivers } from "../../rules/chase-fleet.js";
import { turningOf } from "../vehicle-qualities.js";
import { dialogSetup } from "../../rules/conflict-start.js";
import { USING_NONE } from "../../rules/conflict-using.js";
import { SETUP } from "./constants.js";
import { conflictRoundLength, heldIceMan, knowersOf, levelsOf } from "./reading.js";
import { coverItemsOf, hackParties } from "./changes.js";
import { sideVehicleActors } from "./chases.js";

// ---------- Setting up ----------

/**
 * A side's Ratings as its documents give them now (p366, p373; M158): its leader vehicle's Acceleration, Turning, top
 * MPH, Table 6.2 row and Maneuver skill, with every vehicle's top MPH and row; or on foot the roller's Str and Dex; and
 * the roller's best working computer.
 * @param {Actor[]} vehicles The side's, its leader first.
 * @param {Actor|null} rollerActor
 * @param {string} [using] The computer the side was said to use (M200): its item while it works, "none" for none.
 * @returns {object} The stats, with `computer` the computer item itself (or null).
 */
export function readStats(vehicles, rollerActor, using = "") {
	const stats = { acceleration: null, turning: null, top: null, chaseClass: "foot", mode: "foot", computer: null, tops: [], classes: [] };
	const [vehicle] = vehicles;
	if (vehicle) {
		const system = vehicle.system;
		Object.assign(stats, {
			acceleration: system.acceleration ?? null,
			// Race tires change it by the ground the vehicle stands on (p298; M146).
			turning: turningOf(vehicle),
			top: system.top ?? null,
			chaseClass: chaseClassOf(vehicle),
			// Crewed and capital scale vehicles maneuver with Tactics (p294).
			mode: chaseModeFor(system.vehicleType, (system.qualityList ?? []).some((quality) => quality.code === "CRW" || quality.code === "CAP")),
			tops: vehicles.map((entry) => entry.system.top ?? null),
			classes: vehicles.map(chaseClassOf)
		});
	} else if (rollerActor?.system.attributes) {
		Object.assign(stats, footRatings(rollerActor.system.attributes.str.mod, rollerActor.system.attributes.dex.mod,
			{ rating: rollerActor.system.conditionEffects?.footRatings }));
	}
	// The computer the roller hacks with or defends: their best working one, which a core command acts on (p278, p376).
	const chosen = using && using !== USING_NONE ? actorOf(using) : null;
	const computer = using === USING_NONE ? null : isWorkingComputer(chosen) ? chosen : bestComputer(rollerActor);
	return { ...stats, computer: computer ?? null };
}

/**
 * The Trace, Probe and Security software a computer runs, by Power Rating (p279, p374–376), 0 for none or no computer.
 * @param {Item|null} computer
 * @returns {{trace: number, probe: number, security: number}}
 */
export function softwareOn(computer) {
	const programs = computer?.system?.computer ? programsOn(computer).filter((item) => !item.system.idle) : [];
	return hackingSoftware(programs.map((item) => ({ name: item.name, power: item.system.powerValue ?? 0 })));
}

/**
 * A vehicle's Table 6.2 row.
 * @param {Actor} vehicle
 * @returns {string}
 */
const chaseClassOf = (vehicle) => CHASE_CLASS_BY_VEHICLE[vehicle.system.vehicleType] ?? "standardGround";

/** The Ratings a side reads afresh from its documents (refreshSide). */
const LIVE_STATS = Object.freeze(["acceleration", "turning", "top", "chaseClass", "mode", "tops", "classes", "computer"]);

/**
 * Read a side's Ratings afresh from its vehicles, roller and computer (p366, p292, p298; M158): a boost kit, a hit to
 * Controls or Engine, Soup Her Up or a Virus show at once. What the GC typed in the drawer stands (`typed`), Photo
 * Finish's drop carries over (`shift`), and an invader working from an Access Point's terminal keeps its rating
 * (p379). Each vehicle's driver is read again too; a roller who was the leader's driver follows the wheel.
 * @param {object} conflict Changed in place.
 * @param {string} sideKey
 * @returns {boolean} Whether anything changed.
 */
export function refreshSide(conflict, sideKey) {
	const side = conflict.sides[sideKey];
	if (!side) return false;
	const before = JSON.stringify(side);
	const vehicles = sideVehicleActors(side);
	const oldDrivers = sideDrivers(side);
	if (vehicles.length) {
		const drivers = vehicles.map((vehicle) => vehicle.system.driver ?? "");
		// The leader's new driver takes the wheel's roll from the old one (p366).
		if (drivers[0] && side.roller && side.roller === oldDrivers[0] && drivers[0] !== side.roller) {
			side.helpers = (side.helpers ?? []).filter((uuid) => uuid !== drivers[0]);
			side.roller = drivers[0];
		}
		side.drivers = drivers;
		side.actors = [...new Set([...(side.actors ?? []), ...drivers.filter(Boolean)])];
	}
	const { computer, ...fresh } = readStats(vehicles, actorOf(side.roller), side.using?.computer);
	const typed = side.typed ?? {};
	const shift = side.shift ?? {};
	const hacking = conflict.type === "hacking";
	const internal = hacking && conflict.setup?.access === "internal" && sideKey === conflict.predator;
	const terminal = internal && Boolean(conflict.setup?.accessPoint);
	// A hacker the GC sets at one of the system's own terminals works at its Power Rating less 2 (p374; M159), as does an
	// invader with Internal Access and no computer of their own, who must be at one (F-047).
	const atTerminal = internal && !terminal && (Boolean(conflict.setup?.terminal) || !computer);
	side.stats ??= {};
	for (const stat of LIVE_STATS) {
		if (typed[stat] || (stat === "computer" && (terminal || !hacking))) continue;
		// A character with no computer hacks with none: Power Rating 0, so Strategies that need one are closed (p373; F-047).
		// A flat GC side's stays unknown.
		const value = stat === "computer" ? (computer ? computer.system.powerValue ?? 0 : side.roller ? 0 : null) : fresh[stat];
		side.stats[stat] = Number.isFinite(value) && Number.isFinite(shift[stat]) ? value + shift[stat] : value;
	}
	if (hacking && !terminal && !typed.computer) side.computer = computer?.uuid ?? "";
	// The software the side's computer runs opens its Strategies and sets its ratings (p279, p374–376), unless the GC
	// typed one in the drawer. A flat side with no computer keeps the GC's.
	const running = hacking ? actorOf(side.computer) ?? (terminal ? null : computer) : null;
	if (running || (hacking && side.roller)) {
		const read = softwareOn(running);
		side.software = { ...side.software };
		for (const kind of HACKING_SOFTWARE) if (!typed[`software.${kind}`]) side.software[kind] = read[kind];
	}
	const system = conflict.sides[otherSide(sideKey)]?.stats?.computer;
	if (atTerminal && !typed.computer && Number.isFinite(system)) side.stats.computer = terminalPower(system);
	return JSON.stringify(side) !== before;
}

/**
 * A side from the actors taking part, with what can be read from them. An
 * organization among them, or else the roller's own, gives the side its
 * Ratings (p391); it never rolls. Every other character helps the one who
 * rolls (p365).
 * @param {string} type
 * @param {object} input {actors, roller, label, bonus}, and what it was said to use (withUsing, M200): {unlisted,
 *   computer, computerPower, cover}
 * @returns {object}
 */
function buildSide(type, { actors = [], roller = "", label = "", bonus = 0, unlisted = null, computer: using = "", computerPower, cover = "" }) {
	const all = actors.map(actorOf).filter(Boolean);
	// A character a Conspiracy turned stays out of any chase on the organization's behalf this mission (p379).
	const effects = type === "chase" ? intelEffects() : [];
	const turned = type === "chase" ? all.filter((actor) => turnedCharacter(actor, effects)) : [];
	for (const actor of turned) warn("spycraft.conflict.turnedOut", { name: actor.name });
	// One a Conspiracy won over joins its Predator's side in a chase (p379; M123).
	const joined = type === "chase" ? wonOverFor(effects, all.map((actor) => actor.uuid)).map(actorOf).filter((actor) => actor && !all.includes(actor)) : [];
	const found = [...all.filter((actor) => !turned.includes(actor)), ...joined];
	// A vehicle's driver rolls for it (p366). A side may hold several vehicles, the first its leader; each driver makes
	// its own Crisis checks and helps the leader (p365, p369; M158).
	const vehicles = found.filter((actor) => actor.type === "vehicle");
	const drivers = vehicles.map((vehicle) => actorOf(vehicle.system.driver));
	const driver = drivers[0] ?? null;
	const uuids = [...new Set([...found.map((actor) => actor.uuid), ...drivers.filter(Boolean).map((actor) => actor.uuid)])];
	const chosen = actorOf(roller);
	const rollerActor = (chosen?.system.isCharacter ? chosen : null) ?? driver ?? found.find((actor) => actor.system.isCharacter) ?? null;
	const organization = found.find((actor) => actor.type === "organization") ?? organizationOf(rollerActor);
	const ratings = organization?.system.ratings;
	const { computer, ...read } = readStats(vehicles, rollerActor, using);
	const stats = { ...read, computer: null, careerLevel: null };
	const helpers = [...new Set([...found.filter((actor) => actor.system.isCharacter), ...drivers.filter(Boolean)].filter((actor) => actor !== rollerActor).map((actor) => actor.uuid))];
	const side = {
		// Whoever rolls is named first, so "Pick a Strategy for …" starts with the one who picks.
		label: label.trim() || [...new Set([rollerActor, ...found].filter(Boolean))].map((actor) => actor.name).join(", ") || t("spycraft.conflict.gcSide"),
		actors: uuids,
		roller: rollerActor?.uuid ?? "",
		helpers,
		vehicle: vehicles[0]?.uuid ?? "",
		vehicles: vehicles.map((vehicle) => vehicle.uuid),
		drivers: drivers.map((actor) => actor?.uuid ?? ""),
		// The Ratings the GC typed in the drawer, which a fresh read keeps, and what Photo Finish took off (M158).
		typed: {},
		shift: {},
		// The computer and the cover identity the side was said to use (M200).
		using: { computer: using, cover },
		computer: computer?.uuid ?? "",
		organization: organization?.uuid ?? "",
		bonus: Math.trunc(Number(bonus) || 0),
		stats,
		// The Trace, Probe and Security software its computer runs (p279, p374–376).
		software: softwareOn(type === "hacking" ? computer : null),
		covers: [],
		org: Object.fromEntries(RATINGS.map((key) => [key, ratings?.[key] ?? null])),
		twist: 0,
		elude: 0,
		reserve: 0,
		favors: [],
		splinter: null
	};
	if (computer) side.stats.computer = computer.system.powerValue ?? 0;
	// A character with no computer hacks with none (p373; F-047).
	else if (type === "hacking" && rollerActor) side.stats.computer = 0;
	// A computer with no item, at the Power Rating the GC gave it.
	if (Number.isFinite(computerPower)) {
		side.computer = "";
		side.stats.computer = computerPower;
		side.typed.computer = true;
	}
	// A vehicle with no sheet: its Table 6.2 row and the Ratings the GC gave it stand as typed in the drawer.
	if (unlisted && !vehicles.length) {
		const given = {
			acceleration: unlisted.acceleration ?? null, turning: unlisted.turning ?? null, top: unlisted.top ?? null,
			chaseClass: unlisted.chaseClass, mode: chaseModeFor(unlisted.chaseClass)
		};
		Object.assign(side.stats, given);
		for (const stat of Object.keys(given)) side.typed[stat] = true;
	}
	side.covers = coverItemsOf(side).map((entry) => entry.rating);
	return side;
}

/**
 * The starting Lead the rules suggest for a conflict as set up (p365–389),
 * held to 1–9 so the conflict can begin.
 * @param {object} conflict
 * @returns {{lead: number, impervious?: boolean}}
 */
export function suggestedLead(conflict) {
	const suggested = rulesLead(conflict);
	// Feats that move the start for their holder's role (Jackrabbit Start, Breaking Points, p194, p210).
	const shift = ROLES.reduce((sum, role) => sum + (conflictEffects(conflict, sideOf(conflict, role)).leadShift ?? 0), 0);
	return shift ? { ...suggested, lead: holdLead(suggested.lead + shift) } : suggested;
}

/**
 * The hacking Prey's Security Power Rating (p374): the Security software its computer runs, else the GC's; or the
 * security software the Prey's Custom 'Ware computer runs at its own Power Rating (p38; M93), whichever is higher.
 * @param {object} conflict
 * @param {number|null} [fallback=null] With none set by the GC.
 * @returns {number|null}
 */
export function preySecurity(conflict, fallback = null) {
	const prey = conflict.sides?.[sideOf(conflict, "prey")];
	const computer = actorOf(prey?.computer);
	// Security software the system runs is its Security Power Rating (p279, p374); the GC's stands for one with none.
	const software = Number(prey?.software?.security) || 0;
	return securityRating(software > 0 ? software : conflict.setup?.security ?? fallback, customWarePower(computer));
}

/**
 * The effects a side's roller's feats and abilities have in this conflict, for their role in it (module/rules/feat-rules.js).
 * @param {object} conflict
 * @param {string} sideKey
 * @returns {object}
 */
export function conflictEffects(conflict, sideKey) {
	const actor = actorOf(conflict.sides[sideKey]?.roller);
	// The other side's roller, whom Long Con reads as seduced or not (p70; M111).
	const other = actorOf(conflict.sides[SIDES.find((key) => key !== sideKey)]?.roller);
	return ruleEffects(actorRules(actor), "actor", {
		conflict: { type: conflict.type, role: roleOf(conflict, sideKey) },
		...(actor && other ? { target: targetContext(other, actor) } : {}),
		// A chase side's vehicle, or none on foot, for rules that need one (Lane Dancer, Dash, p194).
		...(conflict.type === "chase" ? { driving: sideDriving(conflict.sides[sideKey]) } : {})
	}).effects;
}

/**
 * A chase with the roles whose feats ease its Maneuvering Room as `roomEase`, for their top MPH bonus and Crisis DC
 * (roomFor, module/rules/conflicts.js; Dash, Lane Dancer, p194). It's worked out once for this copy of the conflict,
 * so once for each render or action, which read their own copies; save() leaves it out.
 * @param {object} conflict Given its `roomEase`.
 * @returns {object} The conflict.
 */
export function withRoomEase(conflict) {
	if (conflict.type === "chase" && !conflict.roomEase) {
		conflict.roomEase = Object.fromEntries(ROLES.map((role) => [role, Boolean(conflictEffects(conflict, sideOf(conflict, role)).roomEase)]));
	}
	return conflict;
}

/**
 * The starting Lead the conflict's own rules suggest, before feats.
 * @param {object} conflict
 * @returns {{lead: number, impervious?: boolean}}
 */
function rulesLead(conflict) {
	const setup = conflict.setup ?? {};
	const side = (role) => conflict.sides[sideOf(conflict, role)];
	const hold = (lead) => holdLead(lead ?? 5);
	switch (conflict.type) {
		case "chase":
			return { lead: chaseStartingLead(setup.room, side("predator").stats, side("prey").stats) };
		case "brainwashing": {
			const saves = actorOf(side("prey").roller)?.system.saves;
			if (!saves) return { lead: 5 };
			const result = brainwashStartingLead(saves.fortitude.base, saves.will.base);
			return { lead: hold(result.lead), impervious: result.impervious };
		}
		case "hacking":
			// Ice Man's raise to the Security Power Rating counts in the starting Lead too (p39, p374).
			return { lead: hackStartingLead(iceManRating(preySecurity(conflict, 5), "security", heldIceMan(conflict)), setup.priorBackDoor ?? null) };
		case "infiltration":
			return { lead: hold(infiltrationStartingLead(setup.approach, infiltratedOrganization(conflict))) };
		case "interrogation": {
			// A Prey the same Predator cracked earlier this mission starts 2 lower (p384), once: from the recorded effect, or
			// the GC's box for a win the system didn't record.
			const cracked = crackedBefore(intelEffects(), hackParties(conflict));
			return { lead: interrogationStartingLead(setup.risk, cracked || setup.repeat) };
		}
		case "manhunt":
			return { lead: MANHUNT_RADIUS[setup.radius] ?? 5 };
		case "seduction": {
			const levels = levelsOf(conflict);
			return { lead: seductionStartingLead(levels.predator, levels.prey) };
		}
		default:
			return { lead: 5 };
	}
}

/**
 * The combat a new chase or hack runs alongside (p367, p373): the one under way that any of its actors fights in.
 * @param {object} conflict
 * @returns {string} The combat's id, or "".
 */
function combatFor(conflict) {
	// A chase (p367) or a hack (p373; M124) may run alongside a combat.
	if (!ALONGSIDE_COMBAT.includes(conflict.type)) return "";
	const actors = new Set(SIDES.flatMap((side) => conflict.sides[side].actors));
	const combat = game.combats.find((entry) => entry.started && entry.combatants.some((combatant) => actors.has(combatant.actor?.uuid)));
	return combat?.id ?? "";
}

/**
 * A new conflict.
 * @param {object} input {type, name, sides: {a, b}} with side a the Predator, and a `group` if it's one pair of several.
 *   From the new-conflict dialog (M161) also `setup` (the type's few fields), `combat` (a chase out of a fight),
 *   `quiet` (the Prey doesn't know yet) and `dialog`, which holds the "begins" card for the first reveal and lets the
 *   Lead follow the setup until then.
 * @returns {object}
 */
export function buildConflict({ type, name, sides, group = null, setup = null, combat = "", quiet = false, dialog = false }) {
	const conflict = {
		id: foundry.utils.randomID(),
		// The stored shape, for reading conflicts saved before a change to it (module/rules/chase-fleet.js; M158).
		version: CONFLICT_VERSION,
		type,
		name: String(name ?? "").trim() || t(`spycraft.conflict.types.${type}`),
		status: "active",
		winner: "",
		created: Date.now(),
		lead: 5,
		round: 1,
		step: "choose",
		predator: "a",
		paused: 0,
		haste: 0,
		hasteNext: 0,
		elapsed: 0,
		duration: null,
		combat: "",
		group,
		parent: null,
		changes: [],
		sides: { a: buildSide(type, sides.a), b: buildSide(type, sides.b) },
		setup: foundry.utils.deepClone(SETUP[type] ?? {}),
		...freshRound()
	};
	// The type's own setup, asked in the dialog before the Lead is worked out from it (M161 item 2).
	if (setup) Object.assign(conflict.setup, dialogSetup(type, setup, SETUP[type] ?? {}));
	if (dialog) {
		// The "begins" card waits for the first reveal, and the Lead follows the setup until then or until the GC sets it.
		conflict.announced = false;
		conflict.leadFollows = true;
		// A manhunt may start with its Prey in the dark (M161 item 6).
		if (quiet && type === "manhunt") conflict.quiet = true;
	}
	// When this round started on the game clock, for a slow conflict's next round (M161 item 5).
	conflict.roundStarted = game.time?.worldTime ?? 0;
	if (type === "hacking") carryIntoHack(conflict);
	// An invader with Internal Access and no computer of their own works at one of the system's terminals (p374; F-047).
	if (type === "hacking" && conflict.setup.access === "internal" && !conflict.setup.accessPoint) refreshSide(conflict, conflict.predator);
	// Table 6.14's large Prey group, each member above 3 (p386; M123); the GC may change it.
	if (type === "manhunt") {
		const count = largePreyCount(conflict.sides[sideOf(conflict, "prey")].actors.filter((uuid) => actorOf(uuid)?.system?.isCharacter).length);
		if (count) conflict.setup.modifiers = { ...conflict.setup.modifiers, largePreyGroup: count };
	}
	// Ship against Ship: every vehicle in the chase a ship, and each round takes 2 minutes (Table 6.2 **; M158). The GC
	// may still change it in the setup.
	if (type === "chase") conflict.setup.ships = shipsOnly(conflict);
	conflict.lead = suggestedLead(conflict).lead;
	conflict.duration = conflictRoundLength(conflict);
	// A chase started from a fight runs alongside it (M161 item 4).
	const given = combat && ALONGSIDE_COMBAT.includes(type) ? game.combats.get(combat) : null;
	conflict.combat = given?.started ? given.id : combatFor(conflict);
	return conflict;
}

/**
 * A new hack starts from what earlier ones left (p371, p375): the invader's
 * back door in this computer, and the defender's silhouettes of the invader
 * this mission. The GC can change either in the setup.
 * @param {object} conflict
 */
function carryIntoHack(conflict) {
	const { effects } = intelStore();
	const { predator, prey, system, legacy } = hackParties(conflict);
	const backDoor = priorBackDoor(effects, predator, system) ?? (legacy !== system ? priorBackDoor(effects, predator, legacy) : null);
	if (backDoor != null) conflict.setup.priorBackDoor = backDoor;
	conflict.setup.silhouettes = carriedSilhouettes(effects, prey, predator);
	// An infiltrator's Access Point into the defender's organization is Internal Access from one of its terminals, at
	// the system's Power Rating less 2, for the hours it has left (p374, p379).
	const invader = conflict.sides[sideOf(conflict, "predator")];
	const defender = conflict.sides[sideOf(conflict, "prey")];
	const point = accessPointFor(effects, knowersOf(invader), defender.organization);
	if (!point) return;
	conflict.setup.access = "internal";
	conflict.setup.accessPoint = { id: point.id, hours: point.hours, own: invader.stats.computer ?? null };
	if (Number.isFinite(defender.stats.computer)) invader.stats.computer = terminalPower(defender.stats.computer);
}

/** What a new round starts with. */
export function freshRound() {
	return {
		picked: { a: false, b: false },
		strategies: { a: "", b: "" },
		// Strategies called before the reveal (Driving Instincts, p195), by the calling side.
		calls: {},
		flat: { a: null, b: null },
		rollOff: { a: null, b: null },
		results: null,
		outcome: null,
		applied: null,
		prompts: [],
		// The check cards accepted for the round's slots, and what it was before it was resolved (actions-cards.js; M157).
		cards: {},
		unresolved: null,
		rolled: null,
		// The helpers sitting the round out, and who picked for each side (M160).
		sitOut: { a: [], b: [] },
		pickedBy: {}
	};
}

/**
 * The conflicts a new conflict's groups make (p366, p385): one, or a pair for
 * each hunting group in a chain or a hunt with several hunters.
 * @param {object} data {type, name, pursuit, sides: {a, b}, hunters: side inputs for the second hunter on}
 * @returns {object[]}
 */
export function buildPairs(data) {
	const hunters = [data.sides.a, ...(data.hunters ?? []).filter((entry) => entry?.actors?.length)];
	const pursuit = PURSUIT_TYPES.includes(data.type) && PURSUITS.includes(data.pursuit) && hunters.length > 1 ? data.pursuit : "single";
	const pairs = pursuitPairs(pursuit, hunters.length);
	// What the dialog adds (M161): each pair takes the same setup, combat and quiet start.
	const extra = { setup: data.setup ?? null, combat: String(data.combat ?? ""), quiet: Boolean(data.quiet), dialog: Boolean(data.dialog) };
	if (pairs.length === 1) return [buildConflict({ type: data.type, name: data.name, sides: data.sides, ...extra })];
	const group = { id: foundry.utils.randomID(), kind: pursuit, size: pairs.length };
	const name = String(data.name ?? "").trim() || t(`spycraft.conflict.types.${data.type}`);
	const label = (input) => buildSide(data.type, input).label;
	return pairs.map((pair, order) => {
		const prey = pair.prey === "prey" ? data.sides.b : hunters[pair.prey];
		return buildConflict({
			type: data.type,
			name: t("spycraft.conflict.pairName", { name, predator: label(hunters[pair.predator]), prey: label(prey) }),
			sides: { a: hunters[pair.predator], b: prey },
			group: { ...group, order, name },
			...extra
		});
	});
}
