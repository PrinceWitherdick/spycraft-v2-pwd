import { postTaskCard } from "../../chat/task-card.js";
import { t } from "../../i18n.js";
import { JUMP_DC } from "../../rules/athletics.js";
import { QUICK_VERSIONS, endingMovesFor, quickCancellable, quickOpen, quickWinner } from "../../rules/conflict-endings.js";
import { SIDES, crisisDc, promptModifiers, roleOf, sideOf } from "../../rules/conflicts.js";
import { sideVehicles } from "../../rules/chase-fleet.js";
import { maneuverCheck } from "../../rules/vehicles.js";
import { grantSurprise } from "../ambush.js";
import { postChaseChecks, topSpeedPart } from "../chase-checks.js";
import { rollEncounterDistance } from "../encounters.js";
import { postContest } from "../contest.js";
import { aboardOf, stopVehicle } from "../vehicles.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { charactersOf, levelsOf, sideCheck } from "./reading.js";
import { postBegins, postConflictCard, save, sideName, startsNow } from "./run.js";
import { dealImpact, impactLeap } from "./actions-advantages.js";
import { finish } from "./endings.js";
import { chaseSpeedOf } from "./chases.js";
import { readRoll } from "./rolls.js";
import { HANDLERS } from "./handlers.js";

// ---------- The actions: a chase's ending, Impact's leap and the quick versions (M60) ----------

/**
 * The chase's winner, as a role, once it's over.
 * @param {object} conflict
 * @returns {"predator"|"prey"|null}
 */
const winnerRoleOf = (conflict) => (SIDES.includes(conflict.winner) ? roleOf(conflict, conflict.winner) : null);

/**
 * The ending moves still open to a finished conflict's winner (p369, p372, p381, p388; M123).
 * @param {object} conflict
 * @returns {string[]}
 */
export const endingMoves = (conflict) => endingMovesFor({ type: conflict.type, status: conflict.status, winnerRole: winnerRoleOf(conflict), ending: conflict.ending });

/**
 * Claim one of a finished conflict's ending moves, if it's still open: mark it taken (with a value, such as a card's
 * id). A pick-one type's other moves close with it.
 * @param {object} conflict
 * @param {string} move
 * @param {*} [value=true]
 * @returns {boolean} Whether the move was open.
 */
export function claimEnding(conflict, move, value = true) {
	if (!endingMoves(conflict).includes(move)) return false;
	conflict.ending = { ...(conflict.ending ?? {}), [move]: value };
	// The winner's ask is answered (M160 item 8).
	delete conflict.endingAsk;
	return true;
}

/**
 * Everyone a chase side stands for who can act: its characters, and those driving or riding in its vehicle.
 * @param {object} side
 * @returns {Actor[]}
 */
function teamOf(side) {
	const aboard = sideVehicles(side).map(actorOf).filter((vehicle) => vehicle?.type === "vehicle").flatMap(aboardOf);
	return [...new Set([...charactersOf(side), actorOf(side.roller), ...aboard].filter((actor) => actor?.system?.isCharacter))];
}

/**
 * The speed everyone in a chase goes (Table 6.1).
 * @param {object} conflict
 * @returns {number}
 */
export const speedOf = (conflict) => chaseSpeedOf(conflict) ?? 0;

/**
 * The fastest vehicle's bonus on a Maneuver check its pilot makes in a chase (Table 6.1 **; M158), as a check's part.
 * @param {object} conflict
 * @param {string} sideKey
 * @param {string} pilot
 * @returns {number}
 */
const fastestBonus = (conflict, sideKey, pilot) => promptModifiers(conflict, roleOf(conflict, sideKey), { maneuver: true, pilot }).value;

/**
 * Who in a side rolls a Maneuver check for it, and the vehicle that crashes with them (p367): its leader's driver, or
 * its roller on foot, with the fastest vehicle's bonus when it's theirs (Table 6.1 **; M158).
 * @param {object} conflict
 * @param {string} sideKey
 * @returns {import("../chase-checks.js").ChaseCheckTarget}
 */
export function maneuverTarget(conflict, sideKey) {
	const side = conflict.sides[sideKey];
	const vehicle = actorOf(side.vehicle);
	const roller = actorOf(vehicle?.system?.driver) ?? actorOf(side.roller);
	const { skill, check } = sideCheck({ ...conflict, strategies: {} }, sideKey);
	return {
		actor: roller?.uuid ?? "",
		name: roller?.name ?? vehicle?.name ?? side.label,
		vehicle: vehicle?.type === "vehicle" ? vehicle.uuid : "",
		skill, check: check ?? "",
		modifier: fastestBonus(conflict, sideKey, roller?.uuid ?? "")
	};
}

/**
 * Each of a side's vehicles' drivers, who each make a Crisis's Maneuver check (p369; M158), each with their own
 * vehicle's check (Table 4.71); on foot, the side's one target.
 * @param {object} conflict
 * @param {string} sideKey
 * @returns {import("../chase-checks.js").ChaseCheckTarget[]}
 */
export function maneuverTargets(conflict, sideKey) {
	const vehicles = sideVehicles(conflict.sides[sideKey]).map(actorOf).filter((vehicle) => vehicle?.type === "vehicle");
	if (vehicles.length < 2) return [maneuverTarget(conflict, sideKey)];
	return vehicles.map((vehicle, index) => {
		if (index === 0) return maneuverTarget(conflict, sideKey);
		const driver = actorOf(vehicle.system.driver);
		const { skill, check } = maneuverCheck(vehicle.system.vehicleType, vehicle.system.qualityList ?? []);
		return {
			actor: driver?.uuid ?? "", name: driver?.name ?? vehicle.name, vehicle: vehicle.uuid, skill, check: check ?? "",
			modifier: fastestBonus(conflict, sideKey, driver?.uuid ?? "")
		};
	});
}

Object.assign(HANDLERS, {
	/**
	 * The Predator's team has a half-action surprise round (p369): the next fight this scene opens with one for them.
	 * The Prey's vehicle, if any, can't move: broken, or trapped by the Predator or the terrain.
	 */
	endSurprise: {
		gm: true,
		async run(conflict) {
			if (!claimEnding(conflict, "surprise")) return { warning: "spycraft.conflict.notNow" };
			const team = teamOf(conflict.sides[sideOf(conflict, "predator")]);
			await grantSurprise(team);
			const prey = conflict.sides[sideOf(conflict, "prey")];
			const vehicle = actorOf(prey.vehicle);
			if (vehicle?.type === "vehicle") await stopVehicle(vehicle);
			await save(conflict);
			const lines = [
				{ text: t("spycraft.conflictEndings.surprise", { names: team.map((actor) => actor.name).join(", ") || sideName(conflict, sideOf(conflict, "predator")) }), tone: "good" },
				{ text: t("spycraft.conflictEndings.adjacent") }
			];
			if (vehicle?.type === "vehicle") lines.push({ text: t("spycraft.conflictEndings.trapped", { name: vehicle.name }), tone: "bad" });
			await postConflictCard(conflict, { title: t("spycraft.conflictEndings.surpriseTitle"), lines });
			// A team chase: everyone but the leaders starts at Table 5.1's encounter distance (p369, p323; M123).
			const everyone = [...team, ...teamOf(prey)];
			if (everyone.length > 2) await rollEncounterDistance();
		}
	},

	/** Before the surprise round, the Predator may apply 1 Impact Advantage to the Prey (p369). */
	endImpact: {
		gm: true,
		async run(conflict) {
			if (!claimEnding(conflict, "impact")) return { warning: "spycraft.conflict.notNow" };
			const predator = sideOf(conflict, "predator");
			conflict.leap = impactLeap(conflict, predator);
			await save(conflict);
			await postConflictCard(conflict, { title: t("spycraft.conflictEndings.impactTitle"), lines: [{ text: t("spycraft.conflictEndings.impact", { name: sideName(conflict, predator) }) }] });
			await dealImpact(conflict, predator, 1);
		}
	},

	/** The Prey may apply 1 Crisis Advantage to the Predator as they get away (p369): the Predator's Maneuver check or a crash. */
	endCrisis: {
		gm: true,
		async run(conflict) {
			if (!claimEnding(conflict, "crisis")) return { warning: "spycraft.conflict.notNow" };
			const predator = sideOf(conflict, "predator");
			const message = await postChaseChecks({
				kind: "crash",
				title: t("spycraft.conflictEndings.crisisTitle", { name: conflict.name }),
				reason: t("spycraft.conflictEndings.crisis", { name: sideName(conflict, sideOf(conflict, "prey")) }),
				dc: crisisDc(conflict, "predator", levelsOf(conflict)),
				mph: speedOf(conflict),
				skip: true,
				// Each of the Predator's vehicles (p369; M158).
				targets: maneuverTargets(conflict, predator)
			});
			conflict.ending.crisis = message?.id ?? true;
			await save(conflict);
		}
	},

	/**
	 * With the GC's permission, those in the Impact winner's vehicle leap onto the vehicle it struck (p369): each an
	 * Acrobatics/Jump check that must clear 5 ft., or a fall between them.
	 */
	leapAboard: {
		gm: true,
		async run(conflict, { actors = [] }) {
			const leap = conflict.leap;
			if (!leap) return { warning: "spycraft.conflict.notNow" };
			const leapers = actors.map(actorOf).filter((actor) => actor?.system?.isCharacter);
			conflict.leap = null;
			await save(conflict);
			if (!leapers.length) return null;
			const target = actorOf(leap.target);
			await postChaseChecks({
				kind: "leap",
				title: t("spycraft.chaseChecks.leap.title", { name: target?.name ?? "" }),
				dc: JUMP_DC,
				mph: speedOf(conflict),
				targets: leapers.map((actor) => ({ actor: actor.uuid, name: actor.name, skill: "acrobatics", check: "jump" }))
			});
		}
	},

	/**
	 * Settle the conflict the quick way, before its first round is under way (p373, p382, p384): a hack or manhunt
	 * becomes a Complex Task for the Predator's roller, an interrogation one Intimidate check.
	 */
	quickVersion: {
		gm: true,
		async run(conflict, { dc, challenges, modifier = 0, error = 0, attribute = "wis" }) {
			const version = QUICK_VERSIONS[conflict.type];
			if (!version || !quickOpen(conflict)) return { warning: "spycraft.conflict.notNow" };
			const { how, skill, tags } = version;
			const predator = sideOf(conflict, "predator");
			const roller = actorOf(conflict.sides[predator].roller);
			if (!roller) return { warning: "spycraft.conflictEndings.needsRoller" };
			const target = Math.trunc(Number(dc));
			if (!Number.isFinite(target)) return null;
			if (how === "check") {
				conflict.prompts = [{
					id: foundry.utils.randomID(), kind: "quick", side: predator, dc: target, status: "", flat: null,
					skill, attribute, modifier: Math.trunc(Number(modifier)) || 0, error: Math.trunc(Number(error)) || 0
				}];
				conflict.step = "prompts";
				conflict.quick = { kind: how };
				const begins = startsNow(conflict);
				await save(conflict);
				if (begins) await postBegins(conflict);
				await postConflictCard(conflict, { title: t("spycraft.conflictEndings.quickTitle"), lines: [{ text: t("spycraft.conflictEndings.quickCheck", { name: roller.name, dc: target }) }] });
				return null;
			}
			const message = await postTaskCard({
				actor: roller.uuid,
				skill,
				attribute: version.attribute,
				check: null,
				dc: target,
				challenges: Math.max(1, Math.trunc(Number(challenges)) || 1),
				name: t(`spycraft.conflictEndings.quickTask.${conflict.type}`, { name: conflict.name }),
				kind: "quickConflict",
				data: { conflict: conflict.id, done: false, ...(tags ? { tags: [...tags] } : {}) }
			});
			conflict.step = "quick";
			conflict.quick = { kind: how, message: message?.id ?? "" };
			const begins = startsNow(conflict);
			await save(conflict);
			if (begins) await postBegins(conflict);
			await postConflictCard(conflict, { title: t("spycraft.conflictEndings.quickTitle"), lines: [{ text: t("spycraft.conflictEndings.quickTask.posted", { name: roller.name, dc: target }) }] });
			return null;
		}
	},

	/**
	 * A chase whose vehicles are more than twice as far apart a Lead point as each other's is one opposed check (p366):
	 * each side's Maneuver check, with all their action dice and abilities, on a contest card.
	 */
	singleCheck: {
		gm: true,
		async run(conflict) {
			if (conflict.type !== "chase" || !quickOpen(conflict)) return { warning: "spycraft.conflict.notNow" };
			const targets = Object.fromEntries(SIDES.map((key) => [key, maneuverTarget(conflict, key)]));
			const missing = SIDES.find((key) => !targets[key].actor);
			if (missing) return { warning: "spycraft.conflictEndings.needsRoller" };
			const message = await postContest({
				kind: "mismatchedChase",
				conflict: conflict.id,
				checks: Object.fromEntries(SIDES.map((key) => [key, { skill: targets[key].skill, check: targets[key].check }])),
				sides: SIDES.map((key) => ({
					key, name: sideName(conflict, key), members: [{ uuid: targets[key].actor, name: targets[key].name }],
					// The fastest vehicle's bonus counts with every Maneuver check of the chase, this one too (Table 6.1 **; M158).
					modifiers: targets[key].modifier ? [topSpeedPart(targets[key].modifier)] : []
				}))
			});
			conflict.step = "quick";
			conflict.quick = { kind: "contest", message: message?.id ?? "" };
			const begins = startsNow(conflict);
			await save(conflict);
			if (begins) await postBegins(conflict);
		}
	},

	/**
	 * Take a quick version back (M157): its task or contest card may be gone, or its check not yet rolled. The conflict
	 * returns to its first round's picks.
	 */
	cancelQuick: {
		gm: true,
		async run(conflict) {
			const check = (conflict.prompts ?? []).find((prompt) => prompt.kind === "quick");
			if (!quickCancellable(conflict, { rolled: Boolean(check && readRoll(conflict, check.side, check)) })) return { warning: "spycraft.conflict.notNow" };
			delete conflict.quick;
			conflict.prompts = [];
			conflict.step = "choose";
			await save(conflict);
			await postConflictCard(conflict, { title: t("spycraft.conflictEndings.quickTitle"), lines: [{ text: t("spycraft.conflictEndings.quickCancelled") }] });
			return null;
		}
	},

	/**
	 * A quick version decides the conflict: a Complex Task's success gives it to the Predator and its failure to the
	 * Prey; a mismatched chase's opposed check names its winner.
	 */
	quickSettle: {
		gm: true,
		async run(conflict, { success, winner = null }) {
			if (conflict.status !== "active" || !conflict.quick) return null;
			const side = SIDES.includes(winner) ? winner : sideOf(conflict, quickWinner(Boolean(success)));
			return finish(conflict, side, "spycraft.conflictEndings.quickDecides");
		}
	}
});
