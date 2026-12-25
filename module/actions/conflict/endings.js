import { t } from "../../i18n.js";
import { clearedOnNewMission } from "../../rules/conflict-start.js";
import { convertBonus, earmarkedDice, grantLasting, romanceEnding, startLasting } from "../../rules/conflict-scenes.js";
import { LEAD_MAX, SIDES, conflictWinner, roleOf, sideOf } from "../../rules/conflicts.js";
import { postEarmarkedDice } from "../conflict-scenes.js";
import { CALLED_OFF } from "../../rules/intel.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { addEffects, settleEffects } from "../intel.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { activeConflicts, allConflicts, charactersOf, conflictRoundLength, flatBonus, getConflict, knowersOf } from "./reading.js";
import { advantageEntry, postConflictCard, save, sideName } from "./run.js";
import { hasRoundRecord, leadPath, roundRecord, turningAdvantages, withRecord } from "../../rules/conflict-record.js";
import { conflictBarred, endingChanges, endingEffects, hackEffects, hackEndingSettled } from "./changes.js";
import { buildConflict } from "./setup.js";
import { crashBailedOut } from "../drivers.js";
import { sideVehicles } from "../../rules/chase-fleet.js";
import { noteLeftover } from "./undo-notes.js";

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
	return { winner: sideOf(conflict, role), reason: publicity ? CALLED_OFF : "spycraft.conflict.leadDecides" };
}

/**
 * Stop the Prey's vehicles in a chase the Predator won, unable to move this scene (p369).
 * @param {object} conflict
 */
async function trapPreyVehicles(conflict) {
	const { trapVehicle } = await import("../vehicles.js");
	for (const uuid of sideVehicles(conflict.sides[sideOf(conflict, "prey")])) await trapVehicle(actorOf(uuid));
}

/** The group rounds whose time has passed on this client, as "groupId:round". */
const GROUP_ROUNDS_PASSED = new Set();

/**
 * A conflict round's time passes on the game clock (p367–389; M123), behind the conflictAdvancesTime setting: its
 * length in seconds, unless a combat runs alongside, whose rounds keep the time. A group's pairs share their rounds
 * (p366, p385), so a group's round passes once, whichever pair ends or moves on first. The GC's client.
 * @param {object} conflict
 */
export async function passRoundTime(conflict) {
	const seconds = Number(conflict.duration) || 0;
	if (!game.user.isGM || conflict.combat || seconds <= 0 || !getSetting(SETTINGS.conflictAdvancesTime)) return;
	if (conflict.group?.id) {
		const key = `${conflict.group.id}:${conflict.round}`;
		if (GROUP_ROUNDS_PASSED.has(key)) return;
		GROUP_ROUNDS_PASSED.add(key);
	}
	noteLeftover("time");
	await game.time.advance(seconds);
}

/**
 * Mark a conflict ended (p365), to be saved with the rest of an action's
 * changes, with what the ending does to documents waiting for the GM.
 * @param {object} conflict
 * @param {string} winner The winning side, or "none".
 */
export function markEnded(conflict, winner) {
	// A round resolved but ended before its record was written (in its Advantages step, say) still goes in the story
	// (M162 item 1).
	if (conflict.outcome && !hasRoundRecord(conflict.history, conflict.round)) {
		conflict.history = withRecord(conflict.history, roundRecord(conflict));
	}
	conflict.status = "ended";
	conflict.winner = winner;
	conflict.step = "outside";
	// Each is marked as the ending's, so an ending move that reopens the conflict can take back those still waiting (M157).
	conflict.changes = [...(conflict.changes ?? []), ...endingChanges(conflict, winner).map((entry) => ({ ...entry, ending: true }))];
}

/**
 * Whether a conflict's Prey, who won it, were opponents fleeing the team (p405; M125): no agent among them, and one
 * among the Predators.
 * @param {object} conflict
 * @returns {boolean}
 */
function fledFromAgents(conflict) {
	const agents = (key) => charactersOf(conflict.sides[sideOf(conflict, key)]).some((actor) => actor.type === "agent");
	return !agents("prey") && agents("predator");
}

/**
 * The ending card's line for the winner's role. A seduction's Prey who is a player character or villain has no
 * disposition to set: the card names the personal shift for the scene they take instead (p390, p460; F-046).
 * @param {object} conflict
 * @param {string} role
 * @returns {string} A localization key.
 */
function endingLineKey(conflict, role) {
	const base = `spycraft.conflict.endings.${conflict.type}.${role}`;
	if (conflict.type !== "seduction") return base;
	const prey = charactersOf(conflict.sides[sideOf(conflict, "prey")]);
	const personal = prey.length > 0 && prey.every((actor) => actor?.type === "agent" || (actor?.type === "npc" && Boolean(actor.system.dispositionImmune)));
	return personal ? `${base}Personal` : base;
}

/**
 * Post the card that ends a conflict. A chase a manhunt's Chase started
 * decides the manhunt too (p387).
 * @param {object} conflict
 * @param {Ending} ending
 */
export async function postEnding(conflict, { winner, reason }) {
	// The last round's time passes as it ends (p367–389; M123).
	await passRoundTime(conflict);
	const lines = [];
	if (reason) lines.push({ text: t(reason) });
	if (winner === "none") lines.push({ text: t("spycraft.conflict.noWinner") });
	else {
		const role = roleOf(conflict, winner);
		lines.push({ text: t("spycraft.conflict.won", { name: sideName(conflict, winner) }), tone: "good" });
		lines.push({ text: t(endingLineKey(conflict, role)) });
	}
	// Favors still owed outlast the seduction: they may be called in after it (p389, p492).
	for (const side of SIDES) {
		const owed = (conflict.sides[side]?.favors ?? []).length;
		if (owed) lines.push({ text: t("spycraft.conflict.favorsOwedAfter", { name: sideName(conflict, side), count: owed }) });
	}
	await postConflictCard(conflict, { title: t("spycraft.conflict.ended"), lines, sections: storySections(conflict, winner) });
	// A chase that ends this round still ends it for a Prey who chose Long Gone through Bail Out! (p193).
	await crashBailedOut(conflict);
	const winnerRole = SIDES.includes(winner) ? roleOf(conflict, winner) : null;
	// The Predator's win leaves the Prey's vehicles where they are, broken or hemmed in, for the scene (p369).
	if (conflict.type === "chase" && winnerRole === "predator") await trapPreyVehicles(conflict);
	// A hack's back door and silhouettes outlast it, and those it wiped out are gone (p375). Its winner holds the
	// system, and an Access Point it went through keeps the hours left (p376, p379).
	if (conflict.type === "hacking") await settleEffects((effects) => hackEndingSettled(effects, conflict, winnerRole), [...hackEffects(conflict), ...endingEffects(conflict, winnerRole, reason)]);
	// A Prey who holds out bars the Predator from trying again this mission (p372, p381).
	// Marked as this conflict's, so an ending move that reopens it can take them back (M157).
	else await addEffects(endingEffects(conflict, winnerRole, reason).map((effect) => ({ ...effect, endedConflict: conflict.id })));
	// An opponent who got away from the team, which a Surprise Chase or Combat may follow (p405; M125).
	if (winnerRole === "prey" && ["chase", "manhunt"].includes(conflict.type) && fledFromAgents(conflict)) {
		const { logEvent } = await import("../events.js");
		await logEvent("escapes", { name: conflict.sides[sideOf(conflict, "prey")].label });
	}
	const parent = conflict.parent ? getConflict(conflict.parent.id) : null;
	if (parent?.status === "active" && winner !== "none") await finish(parent, conflict.parent.sides[winner], "spycraft.conflict.chaseDecides");
	// A chase nobody wins, both sides crashed out, frees the manhunt to go on (M157).
	else if (parent?.status === "active") await postConflictCard(parent, { title: t("spycraft.conflict.ended"), lines: [{ text: t("spycraft.conflict.chaseNoWinner") }] });
	await endLasting(conflict, winnerRole);
}

/**
 * The story at the end (M162 item 3): the rounds as they went, the Lead's path, and the Advantages that turned it.
 * @param {object} conflict
 * @param {string} winner
 * @returns {{heading: string, lines: {text: string, tone?: string}[], advantages?: object[]}[]}
 */
export function storySections(conflict, winner) {
	const history = conflict.history ?? [];
	if (!history.length) return [];
	const path = leadPath(history, conflict.startLead);
	const lines = [];
	if (path.length > 1) lines.push({ text: t("spycraft.conflict.record.path", { path: path.join(" → ") }) });
	for (const entry of history) lines.push({ text: recordLine(conflict, entry) });
	const sections = [{ heading: t("spycraft.conflict.record.story"), lines }];
	const turning = turningAdvantages(history, winner);
	if (turning.length) {
		// A pick taken in several rounds says how many, each round's on its own (F-046).
		sections.push({
			heading: t("spycraft.conflict.record.turned"),
			advantages: turning.map(({ key, count, rounds }) => {
				const entry = advantageEntry(conflict.type, key, count);
				return rounds > 1 ? { ...entry, text: t("spycraft.conflict.record.inRounds", { text: entry.text, rounds }) } : entry;
			})
		});
	}
	return sections;
}

/**
 * One entry of a conflict's history as words: a round's Strategies, winner and Lead, the GC's nudge, or an ending
 * move's reset of the Lead.
 * @param {object} conflict
 * @param {object} entry
 * @returns {string}
 */
export function recordLine(conflict, entry) {
	if (entry.kind === "nudge") return t("spycraft.conflict.record.nudge", { round: entry.round, from: entry.from, to: entry.to });
	// An ending move that set the Lead and played on: Keep tabs (p388; F-046).
	if (entry.kind === "reset") {
		return t("spycraft.conflict.record.reset", { round: entry.round, move: t(`spycraft.conflict.endingMoves.${entry.move}`), from: entry.from, to: entry.to });
	}
	const lead = entry.from === entry.to ? t("spycraft.conflict.record.leadStayed", { lead: entry.to }) : t("spycraft.conflict.record.leadMoved", { from: entry.from, to: entry.to });
	if (entry.noContest || !entry.winner) return t("spycraft.conflict.record.noContest", { round: entry.round, lead });
	const strategy = (side) => (entry.strategies?.[side] ? t(`spycraft.conflict.strategies.${entry.strategies[side]}`) : "—");
	return t("spycraft.conflict.record.round", {
		round: entry.round,
		name: conflict.sides?.[entry.winner]?.label ?? "",
		strategy: strategy(entry.winner),
		other: strategy(entry.winner === "a" ? "b" : "a"),
		margin: entry.margin,
		lead
	});
}

/**
 * Offer to end each conflict still running, with no winner (M157): New Mission asks first. GM only.
 * @returns {Promise<void>}
 */
export async function endRunningConflicts() {
	if (!game.user.isGM) return;
	const running = activeConflicts().sort((a, b) => a.created - b.created);
	if (!running.length) return;
	const { askFields } = await import("../check.js");
	const options = ["end", "keep"].map((value) => ({ value, label: t(`spycraft.conflict.leftRunning.${value}`) }));
	const form = await askFields({
		title: t("spycraft.conflict.leftRunning.title"),
		icon: "fa-solid fa-flag-checkered",
		hint: t("spycraft.conflict.leftRunning.hint"),
		fields: running.map((conflict) => ({ name: conflict.id, label: conflict.name, options, value: "end" })),
		ok: t("spycraft.conflict.leftRunning.ok")
	});
	if (!form) return;
	const { conflictAction } = await import("./run.js");
	for (const conflict of running) if (form[conflict.id] === "end") await conflictAction("end", { id: conflict.id, winner: "none" });
}

/**
 * New Mission clears the ended conflicts (M161 item 5), all but those with changes still waiting for the GC. GC only.
 * @returns {Promise<void>}
 */
export async function clearEndedConflicts() {
	if (!game.user.isGM) return;
	const ids = clearedOnNewMission(Object.values(allConflicts()));
	if (!ids.length) return;
	const { conflictAction } = await import("./run.js");
	await conflictAction("clearEnded", { ids });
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
	noteLeftover("dice");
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
