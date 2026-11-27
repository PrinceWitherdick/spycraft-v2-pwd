import { t, warn } from "../../i18n.js";
import { PURSUITS, PURSUIT_TYPES, pursuitPairs } from "../../rules/conflict-play.js";
import { crackedLead } from "../../rules/conflict-scenes.js";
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
	infiltrationStartingLead,
	interrogationStartingLead,
	roleOf,
	seductionStartingLead,
	sideOf
} from "../../rules/conflicts.js";
import { accessPointFor, carriedSilhouettes, crackedBefore, priorBackDoor, wonOverFor } from "../../rules/intel.js";
import { terminalPower } from "../../rules/core-commands.js";
import { RATINGS } from "../../rules/organizations.js";
import { bestComputer } from "../electronics.js";
import { customWarePower } from "../gear-feats.js";
import { securityRating } from "../../rules/workbench.js";
import { intelEffects, intelStore, turnedCharacter } from "../intel.js";
import { organizationOf } from "../membership.js";
import { ruleEffects } from "../../rules/feat-rules.js";
import { actorRules, targetContext } from "../feat-rules.js";
import { documentOf as actorOf, sideDriving } from "../vehicle-feats.js";
import { turningOf } from "../vehicle-qualities.js";
import { SETUP } from "./constants.js";
import { conflictRoundLength, heldIceMan, knowersOf, levelsOf } from "./reading.js";
import { coverItemsOf, hackParties } from "./changes.js";

// ---------- Setting up ----------

/**
 * A side from the actors taking part, with what can be read from them. An
 * organization among them, or else the roller's own, gives the side its
 * Ratings (p391); it never rolls. Every other character helps the one who
 * rolls (p365).
 * @param {string} type
 * @param {object} input {actors, roller, label, bonus}
 * @returns {object}
 */
function buildSide(type, { actors = [], roller = "", label = "", bonus = 0 }) {
	const all = actors.map(actorOf).filter(Boolean);
	// A character a Conspiracy turned stays out of any chase on the organization's behalf this mission (p379).
	const effects = type === "chase" ? intelEffects() : [];
	const turned = type === "chase" ? all.filter((actor) => turnedCharacter(actor, effects)) : [];
	for (const actor of turned) warn("spycraft.conflict.turnedOut", { name: actor.name });
	// One a Conspiracy won over joins its Predator's side in a chase (p379; M123).
	const joined = type === "chase" ? wonOverFor(effects, all.map((actor) => actor.uuid)).map(actorOf).filter((actor) => actor && !all.includes(actor)) : [];
	const found = [...all.filter((actor) => !turned.includes(actor)), ...joined];
	// A vehicle's driver rolls for it (p366).
	const vehicle = found.find((actor) => actor.type === "vehicle") ?? null;
	const driver = vehicle ? actorOf(vehicle.system.driver) : null;
	const uuids = [...new Set([...found.map((actor) => actor.uuid), ...(driver ? [driver.uuid] : [])])];
	const chosen = actorOf(roller);
	const rollerActor = (chosen?.system.isCharacter ? chosen : null) ?? driver ?? found.find((actor) => actor.system.isCharacter) ?? null;
	const organization = found.find((actor) => actor.type === "organization") ?? organizationOf(rollerActor);
	const ratings = organization?.system.ratings;
	const stats = { acceleration: null, turning: null, top: null, chaseClass: "foot", mode: "foot", computer: null, careerLevel: null };
	if (vehicle) {
		const system = vehicle.system;
		Object.assign(stats, {
			acceleration: system.acceleration ?? null,
			// Race tires change it by the ground the vehicle stands on as the chase begins (p298; M146).
			turning: turningOf(vehicle),
			top: system.top ?? null,
			chaseClass: CHASE_CLASS_BY_VEHICLE[system.vehicleType] ?? "standardGround",
			// Crewed and capital scale vehicles maneuver with Tactics (p294).
			mode: chaseModeFor(system.vehicleType, (system.qualityList ?? []).some((quality) => quality.code === "CRW" || quality.code === "CAP"))
		});
	} else if (rollerActor?.system.attributes) {
		Object.assign(stats, footRatings(rollerActor.system.attributes.str.mod, rollerActor.system.attributes.dex.mod,
			{ rating: rollerActor.system.conditionEffects?.footRatings }));
	}
	// The computer the roller hacks with or defends: their best working one, which a core command acts on (p278, p376).
	const computer = bestComputer(rollerActor);
	if (computer) stats.computer = computer.system.powerValue ?? 0;
	const side = {
		label: label.trim() || found.map((actor) => actor.name).join(", ") || t("spycraft.conflict.gcSide"),
		actors: uuids,
		roller: rollerActor?.uuid ?? "",
		helpers: found.filter((actor) => actor.system.isCharacter && actor !== rollerActor).map((actor) => actor.uuid),
		vehicle: vehicle?.uuid ?? "",
		computer: computer?.uuid ?? "",
		organization: organization?.uuid ?? "",
		bonus: Math.trunc(Number(bonus) || 0),
		stats,
		software: { trace: 0, probe: 0 },
		covers: [],
		org: Object.fromEntries(RATINGS.map((key) => [key, ratings?.[key] ?? null])),
		twist: 0,
		elude: 0,
		reserve: 0,
		favors: [],
		splinter: null
	};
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
 * The hacking Prey's Security Power Rating (p374): the GC's, or the security software the Prey's Custom 'Ware computer
 * runs at its own Power Rating (p38; M93), whichever is higher.
 * @param {object} conflict
 * @param {number|null} [fallback=null] With none set by the GC.
 * @returns {number|null}
 */
export function preySecurity(conflict, fallback = null) {
	const prey = conflict.sides?.[sideOf(conflict, "prey")];
	const computer = actorOf(prey?.computer);
	return securityRating(conflict.setup?.security ?? fallback, customWarePower(computer));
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
			// A Prey the same Predator cracked earlier this mission starts 2 lower (p384).
			const lead = interrogationStartingLead(setup.risk, setup.repeat);
			return { lead: crackedBefore(intelEffects(), hackParties(conflict)) ? crackedLead(lead) : lead };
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
 * @returns {object}
 */
export function buildConflict({ type, name, sides, group = null }) {
	const conflict = {
		id: foundry.utils.randomID(),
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
	if (type === "hacking") carryIntoHack(conflict);
	// Table 6.14's large Prey group, each member above 3 (p386; M123); the GC may change it.
	if (type === "manhunt") {
		const count = largePreyCount(conflict.sides[sideOf(conflict, "prey")].actors.filter((uuid) => actorOf(uuid)?.system?.isCharacter).length);
		if (count) conflict.setup.modifiers = { ...conflict.setup.modifiers, largePreyGroup: count };
	}
	conflict.lead = suggestedLead(conflict).lead;
	conflict.duration = conflictRoundLength(conflict);
	conflict.combat = combatFor(conflict);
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
		rolled: null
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
	if (pairs.length === 1) return [buildConflict({ type: data.type, name: data.name, sides: data.sides })];
	const group = { id: foundry.utils.randomID(), kind: pursuit, size: pairs.length };
	const name = String(data.name ?? "").trim() || t(`spycraft.conflict.types.${data.type}`);
	const label = (input) => buildSide(data.type, input).label;
	return pairs.map((pair, order) => {
		const prey = pair.prey === "prey" ? data.sides.b : hunters[pair.prey];
		return buildConflict({
			type: data.type,
			name: t("spycraft.conflict.pairName", { name, predator: label(hunters[pair.predator]), prey: label(prey) }),
			sides: { a: hunters[pair.predator], b: prey },
			group: { ...group, order, name }
		});
	});
}
