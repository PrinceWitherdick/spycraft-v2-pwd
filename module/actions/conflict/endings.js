import { t } from "../../i18n.js";
import { convertBonus, earmarkedDice, grantLasting, romanceEnding, startLasting } from "../../rules/conflict-scenes.js";
import { LEAD_MAX, SIDES, conflictWinner, roleOf, sideOf } from "../../rules/conflicts.js";
import { postEarmarkedDice } from "../conflict-scenes.js";
import { addEffects, settleEffects } from "../intel.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { allConflicts, charactersOf, conflictRoundLength, flatBonus, getConflict, knowersOf } from "./reading.js";
import { postConflictCard, save, sideName } from "./run.js";
import { conflictBarred, endingChanges, endingEffects, hackEffects, hackEndingSettled } from "./changes.js";
import { buildConflict } from "./setup.js";
import { crashBailedOut } from "../drivers.js";

// ---------- Endings ----------

/**
 * @typedef {object} Ending
 * @property {string} winner  The winning side, or "none".
 * @property {string} [reason] A localization key for why.
 */

/**
 * How the conflict ends if the Lead or a manhunt's publicity decides it (p365, p384).
 * @param {object} conflict
 * @returns {Ending|null}
 */
export function leadEnding(conflict) {
	const role = conflictWinner(conflict);
	if (!role) return null;
	const publicity = conflict.type === "manhunt" && role === "prey" && conflict.lead < LEAD_MAX;
	return { winner: sideOf(conflict, role), reason: publicity ? "spycraft.conflict.calledOff" : "spycraft.conflict.leadDecides" };
}

/**
 * Mark a conflict ended (p365), to be saved with the rest of an action's
 * changes, with what the ending does to documents waiting for the GM.
 * @param {object} conflict
 * @param {string} winner The winning side, or "none".
 */
export function markEnded(conflict, winner) {
	conflict.status = "ended";
	conflict.winner = winner;
	conflict.step = "outside";
	conflict.changes = [...(conflict.changes ?? []), ...endingChanges(conflict, winner)];
}

/**
 * Post the card that ends a conflict. A chase a manhunt's Chase started
 * decides the manhunt too (p387).
 * @param {object} conflict
 * @param {Ending} ending
 */
export async function postEnding(conflict, { winner, reason }) {
	const lines = [];
	if (reason) lines.push({ text: t(reason) });
	if (winner === "none") lines.push({ text: t("spycraft.conflict.noWinner") });
	else {
		const role = roleOf(conflict, winner);
		lines.push({ text: t("spycraft.conflict.won", { name: sideName(conflict, winner) }), tone: "good" });
		lines.push({ text: t(`spycraft.conflict.endings.${conflict.type}.${role}`) });
	}
	await postConflictCard(conflict, { title: t("spycraft.conflict.ended"), lines });
	// A chase that ends this round still ends it for a Prey who chose Long Gone through Bail Out! (p193).
	await crashBailedOut(conflict);
	const winnerRole = SIDES.includes(winner) ? roleOf(conflict, winner) : null;
	// A hack's back door and silhouettes outlast it, and those it wiped out are gone (p375). Its winner holds the
	// system, and an Access Point it went through keeps the hours left (p376, p379).
	if (conflict.type === "hacking") await settleEffects((effects) => hackEndingSettled(effects, conflict, winnerRole), [...hackEffects(conflict), ...endingEffects(conflict, winnerRole)]);
	// A Prey who holds out bars the Predator from trying again this mission (p372, p381).
	else await addEffects(endingEffects(conflict, winnerRole));
	const parent = conflict.parent ? getConflict(conflict.parent.id) : null;
	if (parent?.status === "active" && winner !== "none") await finish(parent, conflict.parent.sides[winner], "spycraft.conflict.chaseDecides");
	await endLasting(conflict, winnerRole);
}

// ---------- What an Advantage starts outside the round (M50) ----------

/**
 * The Prey gains action dice as many as the Lead, which only bring a Surprise Chase, Surprise Combat or Wanted event
 * on the Predator (p379–380): a Raid's escape, a lost Showdown, a failed Free Time Bluff. GM only.
 * @param {object} conflict
 * @param {string} reason A localization key for what gave them.
 */
export async function earmarkDice(conflict, reason) {
	const predator = conflict.sides[sideOf(conflict, "predator")];
	await postEarmarkedDice({ dice: earmarkedDice(conflict.lead), target: actorOf(predator.roller), label: predator.label, reason });
}

/**
 * Give a lasting seduction more rounds (p60, p379): one waiting starts the first of them.
 * @param {object} conflict
 * @param {number} count
 */
export async function giveRounds(conflict, count) {
	const { lasting, start } = grantLasting(conflict.lasting, count, conflict.step === "held");
	conflict.lasting = lasting;
	if (start) {
		conflict.step = "choose";
		conflict.duration = conflictRoundLength(conflict);
	}
	await save(conflict);
	await postConflictCard(conflict, { title: t("spycraft.conflict.roundTitle", { round: conflict.round }), lines: [{ text: t("spycraft.conflictScenes.roundsGiven", { count }) }] });
}

/**
 * Each Convert begins or continues the organization's seduction of the infiltrator, a round each (p379). The
 * organization rolls 2 × its Image or Tools Rating, whichever is higher, for Impress and every other skill.
 * @param {object} infiltration
 * @param {number} count
 */
export async function convertRounds(infiltration, count) {
	const running = convertOf(infiltration.id);
	if (running) return giveRounds(running, count);
	const prey = infiltration.sides[sideOf(infiltration, "prey")];
	const predator = infiltration.sides[sideOf(infiltration, "predator")];
	const organization = actorOf(prey.organization);
	const seduction = buildConflict({
		type: "seduction",
		name: t("spycraft.conflictScenes.convertName", { name: infiltration.name }),
		sides: {
			a: { actors: organization ? [organization.uuid] : [], label: organization?.name ?? prey.label, bonus: convertBonus(prey.org) },
			b: { actors: predator.actors, roller: predator.roller, label: predator.label }
		}
	});
	// A Prey who saw through one seduction can't be seduced by the same Predator again this mission (p390).
	if (conflictBarred(seduction)) {
		await postConflictCard(infiltration, { title: t("spycraft.conflict.advantages.convert"), lines: [{ text: t("spycraft.conflictScenes.convertBarred"), tone: "bad" }] });
		return null;
	}
	seduction.lasting = startLasting("convert", count, { parent: infiltration.id });
	await save(seduction);
	await postConflictCard(seduction, {
		title: t("spycraft.conflict.begins"),
		lines: [
			{ text: t("spycraft.conflictScenes.convertBegins", { name: seduction.sides.a.label, target: predator.label, bonus: seduction.sides.a.bonus }) },
			{ text: t("spycraft.conflict.startingLead", { lead: seduction.lead }) }
		]
	});
	return null;
}

/**
 * What a lasting seduction's end, or its source's, does (p60–61, p379): a Romance completes or fails its Subplot, a
 * Convert the organization wins leaves the infiltrator its servant for the mission, and an infiltration's end ends
 * the Convert it started.
 * @param {object} conflict The conflict that ended.
 * @param {"predator"|"prey"|null} winnerRole
 */
async function endLasting(conflict, winnerRole) {
	const lasting = conflict.lasting;
	if (lasting?.kind === "romance") {
		const result = romanceEnding(winnerRole);
		const item = result ? fromUuidSync(lasting.subplot) : null;
		if (item) await item.update({ [`system.${result}`]: true });
	}
	if (lasting?.kind === "convert" && winnerRole === "predator") {
		const organization = conflict.sides[sideOf(conflict, "predator")];
		const servant = conflict.sides[sideOf(conflict, "prey")];
		await addEffects([{
			kind: "converted", by: knowersOf(organization), against: charactersOf(servant).map((actor) => actor.uuid),
			dc: flatBonus(conflict, sideOf(conflict, "predator")), source: conflict.name,
			labels: { by: organization.label, against: servant.label }
		}]);
	}
	// The Convert an infiltration started can't go on without it (p379).
	const convert = convertOf(conflict.id);
	if (convert) await finish(convert, "none", "spycraft.conflictScenes.convertOver");
}

/**
 * The active Convert an infiltration started (p379). It starts only one.
 * @param {string} parentId
 * @returns {object|undefined}
 */
const convertOf = (parentId) => Object.values(allConflicts())
	.find((entry) => entry.status === "active" && entry.lasting?.kind === "convert" && entry.lasting.parent === parentId);

/**
 * End a conflict now.
 * @param {object} conflict
 * @param {string} winner The winning side, or "none".
 * @param {string} [reason] A localization key for why.
 */
export async function finish(conflict, winner, reason) {
	markEnded(conflict, winner);
	await save(conflict);
	await postEnding(conflict, { winner, reason });
}
