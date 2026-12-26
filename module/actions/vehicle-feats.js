import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { beingPlayed } from "../rules/conflict-play.js";
import { otherSide, roleOf } from "../rules/conflicts.js";
import {
	FAMILIAR_ACTIONS, FAMILIAR_FLAG, SOUPED_FLAG, SOUP_STATS, crewEffects, drivingFacts, familiarize, soupCounts, soupMinutes, soupProblems, soupTotal
} from "../rules/vehicle-feats.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { askFields } from "./check.js";
import { refuse } from "./check-results.js";
import { familiarBonusOf, familiarTo, mayImprove, registerDrivers } from "./drivers.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { actorsInPlay, rederiveActors } from "./scene.js";
import { driverOf, registerAboardIndex, vehicleAboard } from "./vehicle-qualities.js";

/**
 * Vehicles, mounts and chases in the feats and class abilities (M44, module/rules/vehicle-feats.js): what a character
 * operates, for the `driving` condition; what a vehicle's crew does to its Damage saves and the damage it takes; the
 * conflict a skill check belongs to, for the `conflict`, `role` and `conflictPrompt` conditions; and the action rules'
 * parts for conflict moves (Driving Instincts, Photo Finish, Ghost in the Machine, Shortest Way to the Heart), getting
 * the feel of a vehicle (It's All Relative) and improving one (Soup Her Up).
 */

/**
 * The document a uuid names, or null when it names none that can be had at once (an unknown one, one inside a
 * compendium entry, or any before the world is ready).
 * @param {string|null|undefined} uuid
 * @returns {foundry.abstract.Document|null}
 */
export function documentOf(uuid) {
	try {
		return (uuid ? fromUuidSync(uuid) : null) ?? null;
	} catch {
		return null;
	}
}

// ---------- What a character operates ----------

/**
 * What a character operates, as the `driving` condition reads it: the vehicle or mount they drive, or null. It says
 * whether they picked it as familiar (Vehicle Familiarity, p53).
 * @param {Actor|null|undefined} actor
 * @returns {{type: string, movement: string, moving: boolean, familiar: boolean}|null}
 */
export function drivingOf(actor) {
	const aboard = vehicleAboard(actor);
	return aboard?.driver ? drivingFacts(aboard.vehicle.system, { familiar: familiarTo(actor, aboard.vehicle) }) : null;
}

/**
 * What a chase side's roller operates: the side's vehicle, nothing on foot, or undefined when the GC set a vehicle's
 * mode without naming one. The side's roller may have picked its vehicle as familiar (p53).
 * @param {object|undefined} side
 * @returns {object|null|undefined}
 */
export function sideDriving(side) {
	const vehicle = documentOf(side?.vehicle);
	if (vehicle?.type === "vehicle") {
		const roller = documentOf(side?.roller);
		return drivingFacts(vehicle.system, roller ? { familiar: familiarTo(roller, vehicle) } : {});
	}
	return (side?.stats?.mode ?? "foot") === "foot" ? null : undefined;
}

/**
 * What a skill check's rules read of the Dramatic Conflict it belongs to (module/actions/check.js): its type, the
 * roller's role, what the check answers ("crisis", "help", or "" for the round's opposed check) and, in a chase, what
 * the side operates. A check outside any conflict reads `conflict: null`, so rules that need one don't apply.
 * @param {object|null|undefined} link rollSkillCheck's `conflict` option: {id, side, prompt, type}.
 * @returns {{conflict: object|null, driving?: object|null}}
 */
export function conflictRuleContext(link) {
	if (!link) return { conflict: null };
	const stored = safeSetting(SETTINGS.conflicts, {})?.[link.id];
	if (!stored) return { conflict: { type: link.type } };
	const prompt = !link.prompt ? ""
		: String(link.prompt).startsWith("help:") ? "help" : (stored.prompts ?? []).find((entry) => entry.id === link.prompt)?.kind ?? "";
	const driving = stored.type === "chase" ? sideDriving(stored.sides?.[link.side]) : undefined;
	return { conflict: { type: stored.type, role: roleOf(stored, link.side), prompt }, ...(driving !== undefined ? { driving } : {}) };
}

/**
 * What the feats of those aboard do to a vehicle (Demolition Derby, Duct Tape and Bubblegum, Get Radical!, p194), with
 * the Damage save bonus of those who picked it as familiar (Vehicle Familiarity, p53).
 * @param {Actor|null|undefined} vehicle
 * @returns {{save: number, cuts: import("../rules/hits.js").DamageCuts}}
 */
export function vehicleCrewEffects(vehicle) {
	if (vehicle?.type !== "vehicle") return crewEffects(null);
	const aboard = (vehicle.system.occupants ?? []).map(documentOf).filter(Boolean);
	return crewEffects(driverOf(vehicle)?.system?.featEffects, aboard.map((actor) => actor.system?.featEffects), { familiar: familiarBonusOf(vehicle) });
}

/** Work out again, on this client, the characters whose rules read what they operate. */
function rederiveDrivers() {
	rederiveActors(actorsInPlay().filter((actor) => actor.type !== "vehicle"
		&& (actor.system?.rules ?? []).some((rule) => rule.when?.driving !== undefined)));
}

// ---------- Conflict moves (p39, p70, p195) ----------

/**
 * The running Dramatic Conflict a character is on a side of, and that side: one where they're the roller before one
 * where they're only a member, then the newest. It's the world's stored conflict, not a copy: copy it to change it.
 * @param {Actor|null|undefined} actor
 * @param {string|readonly string[]|null} [type] Only conflicts of this type, or of these.
 * @returns {{conflict: object, side: string}|null}
 */
export function conflictSideOf(actor, type = null) {
	const uuid = actor?.uuid;
	if (!uuid) return null;
	let best = null;
	for (const conflict of Object.values(safeSetting(SETTINGS.conflicts, {}) ?? {})) {
		if (!beingPlayed(conflict) || (type && ![type].flat().includes(conflict.type))) continue;
		for (const [side, entry] of Object.entries(conflict.sides ?? {})) {
			const roller = entry?.roller === uuid;
			if (!roller && !(entry?.actors ?? []).includes(uuid)) continue;
			const rank = [Number(roller), conflict.created ?? 0];
			if (!best || rank[0] > best.rank[0] || (rank[0] === best.rank[0] && rank[1] > best.rank[1])) best = { conflict, side, rank };
		}
	}
	return best ? { conflict: best.conflict, side: best.side } : null;
}

/**
 * Before a conflict move is taken: the conflict and side, and the Strategy a call names. Nothing is spent when it
 * can't be made now.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{id: string, side: string, strategy: string}|false>}
 */
async function prepareMove(actor, rule) {
	const { featMoveProblem, moveConflict, sideStrategies } = await import("./conflict.js");
	const type = rule.conflict ?? "";
	const running = conflictSideOf(actor, moveConflict(rule.conflictMove, type));
	if (!running) return refuse("spycraft.vehicleFeats.wrongConflict");
	const found = { conflict: foundry.utils.deepClone(running.conflict), side: running.side };
	const role = rule.conflictRole ?? "";
	const now = featMoveProblem(found.conflict, found.side, rule.conflictMove, "", type, role);
	if (now) return refuse(now);
	let strategy = "";
	if (rule.conflictMove === "call") {
		const options = sideStrategies(found.conflict, otherSide(found.side)).filter((option) => option.met !== false);
		const { chooseOption } = await import("./check.js");
		strategy = await chooseOption({
			title: rule.text, label: t("spycraft.vehicleFeats.callLabel", { name: found.conflict.sides[otherSide(found.side)]?.label ?? "" }),
			options: options.map((option) => ({ value: option.strategy.key, label: t(`spycraft.conflict.strategies.${option.strategy.key}`) }))
		});
		if (!strategy) return false;
	}
	const problem = featMoveProblem(found.conflict, found.side, rule.conflictMove, strategy, type, role);
	if (problem) return refuse(problem);
	return { id: found.conflict.id, side: found.side, strategy };
}

// ---------- It's All Relative (p83) ----------

/**
 * A full action with the controls of the vehicle the character drives. The third this mission halves its untrained
 * Maneuver penalty for them (module/actions/vehicle-qualities.js aboardVehicleRules).
 * @param {Actor} actor
 * @param {Actor} vehicle
 */
async function familiarizeWith(actor, vehicle) {
	const { records, count } = familiarize(actor.getFlag(SYSTEM_ID, FAMILIAR_FLAG) ?? [], vehicle.uuid, epochs().mission);
	await actor.setFlag(SYSTEM_ID, FAMILIAR_FLAG, records);
	await postNote(actor, t(count >= FAMILIAR_ACTIONS ? "spycraft.vehicleFeats.familiar" : "spycraft.vehicleFeats.familiarizing", {
		name: actor.name, vehicle: vehicle.name, count, of: FAMILIAR_ACTIONS
	}));
}

// ---------- Soup Her Up (p54) ----------

/**
 * The improvements a character has made to their other familiar vehicles: the class level caps those "to all familiar
 * vehicles" (p54), so a vehicle no longer familiar, from an earlier mission, doesn't hold any of them.
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @returns {number}
 */
export function improvementsElsewhere(actor, vehicle) {
	// A vehicle's unlinked token reads its improvements from the vehicle in the sidebar, so the two are one vehicle
	// (F-218): each counts once, and neither is "another" vehicle of the one being improved.
	const own = soupKey(vehicle);
	const counted = new Map();
	for (const other of actorsInPlay({ type: "vehicle", allScenes: true })) {
		const key = soupKey(other);
		if (key === own || counted.has(key) || other.getFlag(SYSTEM_ID, SOUPED_FLAG)?.by !== actor.uuid || !familiarTo(actor, other)) continue;
		counted.set(key, soupTotal(soupCounts(other.getFlag(SYSTEM_ID, SOUPED_FLAG))));
	}
	return [...counted.values()].reduce((sum, count) => sum + count, 0);
}

/**
 * Which vehicle an actor's improvements are on: an unlinked token whose own changes hold none reads them from the
 * vehicle in the sidebar, so it's that vehicle; a linked one is it anyway; a token improved itself is its own.
 * @param {Actor} vehicle
 * @returns {string}
 */
function soupKey(vehicle) {
	if (!vehicle?.isToken) return vehicle?.uuid ?? "";
	const own = vehicle.token?.delta?.flags?.[SYSTEM_ID]?.[SOUPED_FLAG];
	return own ? vehicle.uuid : game.actors.get(vehicle.id)?.uuid ?? vehicle.uuid;
}

/**
 * Ask a Wheelman's improvements to the vehicle they drive, and check them against the class level.
 * @param {Actor} actor
 * @param {object} rule Its `value` is the class level.
 * @returns {Promise<{vehicle: Actor, counts: Record<string, number>}|false>}
 */
async function prepareSoup(actor, rule) {
	const aboard = vehicleAboard(actor);
	const vehicle = aboard?.driver ? aboard.vehicle : null;
	if (!vehicle) return refuse("spycraft.vehicleFeats.driveFirst");
	if (vehicle.system.vehicleType === "mount") return refuse("spycraft.vehicleFeats.soup.mount");
	// Only a vehicle the Wheelman picked as familiar (p54).
	if (!mayImprove(actor, vehicle)) return refuse("spycraft.vehicleFeats.soup.notFamiliar", { name: vehicle.name });
	if (!vehicle.isOwner) return refuse("spycraft.vehicleFeats.soup.owner", { name: vehicle.name });
	const classLevel = Math.max(0, Number(rule.value) || 0);
	const elsewhere = improvementsElsewhere(actor, vehicle);
	const flag = vehicle.getFlag(SYSTEM_ID, SOUPED_FLAG);
	const current = soupCounts(flag?.by === actor.uuid ? flag : {});
	const form = await askFields({
		title: rule.text,
		icon: "fa-solid fa-wrench",
		hint: t("spycraft.vehicleFeats.soup.hint", { vehicle: vehicle.name, level: classLevel, elsewhere }),
		fields: SOUP_STATS.map((key) => ({ name: key, label: t(`spycraft.vehicleFeats.soup.stats.${key}`), value: current[key], min: 0 })),
		ok: t("spycraft.vehicleFeats.soup.ok")
	});
	if (!form) return false;
	const counts = soupCounts(form);
	const problems = soupProblems(counts, { classLevel, elsewhere });
	if (problems.length) return refuse(`spycraft.vehicleFeats.soup.${problems[0]}`, { level: classLevel, elsewhere });
	return { vehicle, counts, before: current };
}


/**
 * Keep a Wheelman's improvements on the vehicle; they count while that Wheelman drives it (module/data-models/vehicle.js).
 * @param {Actor} actor
 * @param {{vehicle: Actor, counts: Record<string, number>}} state
 */
async function soupUp(actor, { vehicle, counts, before = {} }) {
	await vehicle.setFlag(SYSTEM_ID, SOUPED_FLAG, { by: actor.uuid, ...counts });
	const list = SOUP_STATS.filter((key) => counts[key]).map((key) => `${t(`spycraft.vehicleFeats.soup.stats.${key}`)} ×${counts[key]}`).join(", ");
	// Only the improvements made or changed take time (F-219), and it passes on the game clock (F-156).
	const minutes = soupMinutes(before, counts);
	const { clockMinutesLine } = await import("./own-gear.js");
	const clock = minutes ? ` ${await clockMinutesLine(actor, minutes)}` : "";
	await postNote(actor, `${t("spycraft.vehicleFeats.soup.done", { name: actor.name, vehicle: vehicle.name, list: list || "—", minutes })}${clock}`);
}

/** Called during init. */
export function registerVehicleFeats() {
	// First, so the drivers below are worked out again from a fresh index.
	registerAboardIndex();
	registerDrivers();
	// The GC's client reads the move from the character's rule by its ref and spends its use there (M157).
	registerActionPart({ field: "conflictMove", posts: true, spendsUse: true, prepare: prepareMove, run: async (actor, rule, state) => {
		const { conflictAction } = await import("./conflict.js");
		await conflictAction("featMove", { ...state, actor: actor.uuid, ref: rule.ref });
	} });
	registerActionPart({
		field: "familiarize",
		posts: true,
		prepare: (actor) => {
			const aboard = vehicleAboard(actor);
			return aboard?.driver ? aboard.vehicle : refuse("spycraft.vehicleFeats.driveFirst");
		},
		run: (actor, _rule, vehicle) => familiarizeWith(actor, vehicle)
	});
	registerActionPart({ field: "soupUp", posts: true, prepare: prepareSoup, run: (actor, _rule, state) => soupUp(actor, state) });
	// What a character operates changes their rules (Death Ride's DR, Lane Dancer's tables, p194).
	Hooks.on("updateActor", (actor, changed) => {
		if (actor.type !== "vehicle") return;
		if (["driver", "occupants", "moving", "vehicleType"].some((key) => key in (changed.system ?? {}))) rederiveDrivers();
	});
	for (const hook of ["createActor", "deleteActor"]) {
		Hooks.on(hook, (actor) => {
			if (actor.type === "vehicle" && actor.system.driver) rederiveDrivers();
		});
	}
	Hooks.once("ready", rederiveDrivers);
}
