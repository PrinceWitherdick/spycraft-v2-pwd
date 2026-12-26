import { t, warn } from "../../i18n.js";
import { takesPersonalShifts } from "../campaign-play.js";
import { dispositionShift, endingDisposition, fadeIdentities, limitedShift, personalShiftSign, shredIdentities } from "../../rules/conflict-play.js";
import { memoryDc } from "../../rules/conflict-endings.js";
import { SIDES, advantageNumbers, infiltratedOrganization, otherSide, roleOf, sideOf } from "../../rules/conflicts.js";
import {
	INFILTRATION_WIN,
	INTEL_ADVANTAGES,
	INTEL_NOTES,
	accessPointLeft,
	barredBy,
	conflictBars,
	controlSettled,
	crackedEffect,
	freeTimeDc,
	hackCarryOvers,
	hackControl,
	hackSettled,
	intelKinds,
	intelPieces,
	spurnedCap,
	spurnedEffect,
	wonOverBy
} from "../../rules/intel.js";
import { postNote } from "../../chat/cards.js";
import { CONDITIONING_FLAG } from "../../rules/medicine.js";
import { SILVER_TONGUE, flooredLoss } from "../../rules/standing.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { SYSTEM_ID } from "../../system-id.js";
import { giveRollerDice } from "../action-dice.js";
import { damageAttribute } from "../attribute-damage.js";
import { chooseMany, chooseOption, previewCheck } from "../check.js";
import { setDisposition, setDispositions, softenedShifts } from "../disposition.js";
import { addEffects, intelEffects, relocateIntel, revealIntel, turnedCharacter, writeIntelNote } from "../intel.js";
import { membersOf } from "../membership.js";
import { keepsSeduced, recordSeduced } from "../opponent-facts.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { CARGO_COVER_FLAG } from "../guarding.js";
import { charactersOf, hackParty, knowersOf, legacySystemKey, systemKey } from "./reading.js";
import { sideName } from "./run.js";
import { sourceFor } from "../../rules/books.js";

// ---------- Changes to documents ----------

/**
 * A side's cover identities (p236): gear that works as one, whatever its name (F-227), with a Power Rating, on any of
 * its characters, and not yet blown. The rating is the one it has now, with what Perfect Cover adds for the scene (p76;
 * F-229).
 * @param {object} side
 * @returns {{id: string, rating: number, owner: string}[]}
 */
export function coverItemsOf(side) {
	return charactersOf(side).flatMap((actor) => actor.items
		// An item cargo's false shipping papers are the cargo's, not the Transporter's (p85; F-297).
		.filter((item) => item.type === "gear" && item.system.pickKind === "coverIdentity" && !item.getFlag(SYSTEM_ID, "blown")
			&& item.getFlag(SYSTEM_ID, CARGO_COVER_FLAG)?.guard !== actor.uuid)
		.map((item) => ({ id: item.uuid, rating: item.system.powerValue, owner: actor.uuid }))
		.filter((entry) => Number.isFinite(entry.rating)));
}

/**
 * The cover identity an infiltrator was said to go in under (p377, M200), while it isn't blown.
 * @param {object} side
 * @returns {{id: string, rating: number, owner: string}|null}
 */
export const chosenCover = (side) => (side.using?.cover ? coverItemsOf(side).find((entry) => entry.id === side.using.cover) ?? null : null);

/**
 * The printed Power Rating a cover change leaves (p372, p379–381): the printed one moved by as much as the change moves
 * the rating it read, which held Perfect Cover's boost (F-229). A change stored before it kept `from` sets `to` as before.
 * @param {Item} item
 * @param {{from?: number, to: number}} entry
 * @returns {number}
 */
function printedCover(item, { from, to }) {
	const printed = item.system.basePower;
	if (!Number.isFinite(from) || !Number.isFinite(printed) || to <= 0) return Math.max(0, to);
	return Math.max(0, Math.min(10, printed + to - from));
}

/**
 * A change waiting for the GM.
 * @param {string} kind "cover", "disposition", "personal", "note", "site", "intel", "intelNote", "relocate" or "conditioning".
 * @param {string} text What it does, in words.
 * @param {object} data What applying it needs.
 * @returns {object}
 */
const change = (kind, text, data) => ({ id: foundry.utils.randomID(), kind, text, status: "", ...data });

/**
 * The changes to cover identity items a Shred, Fade or blowing every identity makes (p372, p379–381, p387).
 * @param {object} side
 * @param {object} options
 * @param {number} [options.shred=0]
 * @param {number} [options.shredExtra=0] What the Shred's winner takes off beyond it (Permanent Record, p76).
 * @param {number} [options.fade=0]
 * @param {boolean} [options.blowAll=false]
 * @returns {object[]}
 */
function coverChanges(side, { shred = 0, shredExtra = 0, fade = 0, blowAll = false }) {
	const items = coverItemsOf(side);
	const name = (id) => actorOf(items.find((entry) => entry.id === id)?.owner)?.name ?? side.label;
	const entries = [];
	const shredded = blowAll ? items.map((entry) => ({ id: entry.id, from: entry.rating, to: 0, blown: true })) : shred ? shredIdentities(items, shred, shredExtra) : [];
	for (const entry of shredded) {
		const text = entry.blown ? t("spycraft.conflict.changes.coverBlown", { name: name(entry.id), from: entry.from })
			: t("spycraft.conflict.changes.cover", { name: name(entry.id), from: entry.from, to: entry.to });
		entries.push(change("cover", text, { item: entry.id, from: entry.from, to: entry.to, blown: entry.blown }));
	}
	if (fade) {
		const { change: raised, create } = fadeIdentities(items, fade);
		if (raised) entries.push(change("cover", t("spycraft.conflict.changes.cover", { name: name(raised.id), from: raised.from, to: raised.to }), { item: raised.id, from: raised.from, to: raised.to, blown: false }));
		const owner = actorOf(side.roller);
		if (create && owner) entries.push(change("cover", t("spycraft.conflict.changes.coverNew", { name: owner.name, rating: create }), { owner: owner.uuid, to: create, blown: false }));
	}
	return entries;
}

/**
 * The changes to NPCs' dispositions toward the agents of the other side: a
 * shift that stops at a limit, or a grade set outright (p383, p389, p459).
 * A shift that `lasts` only until the scene or mission ends is undone then.
 * @param {object} conflict
 * @param {object} shift {from, toward} roles, and `steps` and `limit`, or `grade`; and `lasts`.
 * @returns {object[]}
 */
function dispositionChanges(conflict, { from, toward, steps = 0, limit = null, grade = null, lasts = null }) {
	const movers = charactersOf(conflict.sides[sideOf(conflict, from)]);
	const others = charactersOf(conflict.sides[sideOf(conflict, toward)]);
	const npcs = movers.filter((actor) => actor.type === "npc" && !actor.system.dispositionImmune);
	const agents = others.filter((actor) => actor.type === "agent");
	// A player character or villain has no disposition: they take a personal shift of one step toward each character of
	// the other side instead, which ends with the scene (p460; M159).
	const sign = personalShiftSign({ steps, grade });
	// A worsening toward someone whose rules soften it shifts less, and from Level 8 lasts only the mission (No Hard
	// Feelings, p69, p79; F-222): a seduction's Disappoint (p389).
	const softened = (other, moved) => (grade ? { steps: moved, lasts } : softenedShifts([{ steps: moved, lasts }], other)[0]);
	const personal = sign ? movers.filter(takesPersonalShifts).flatMap((actor) => others.filter((other) => other !== actor && softened(other, sign).steps).map((other) => change("personal",
		t(sign > 0 ? "spycraft.conflict.changes.personalUp" : "spycraft.conflict.changes.personalDown", { name: actor.name, other: other.name }),
		{ actor: actor.uuid, toward: other.uuid, steps: sign }))) : [];
	return [...personal, ...npcs.flatMap((npc) => agents.flatMap((agent) => {
		const current = npc.system.dispositionToward(agent.id);
		const shift = softened(agent, steps);
		const to = grade ?? limitedShift(current, shift.steps, limit);
		if (to === current) return [];
		return [change("disposition", t("spycraft.conflict.changes.disposition", {
			name: npc.name, agent: agent.name, from: t(`spycraft.disposition.grades.${current}`), to: t(`spycraft.disposition.grades.${to}`)
		}), { npc: npc.uuid, agent: agent.id, to, force: Boolean(grade), lasts: shift.lasts })];
	}))];
}

/**
 * A conditioning episode for a character's record, which Therapy may later clear (Table 2.34, p145; M116).
 * @param {Actor|null} actor
 * @param {"brainwashing"|"seduction"} kind
 * @param {object} conflict
 * @returns {object[]}
 */
function conditioningChange(actor, kind, conflict) {
	if (!actor) return [];
	return [change("conditioning", t("spycraft.conflict.changes.conditioning", {
		name: actor.name, kind: t(`spycraft.medicine.conditioning.${kind}`), conflict: conflict.name
	}), { actor: actor.uuid, conditioning: kind, source: conflict.name })];
}

/**
 * A line for an actor's notes.
 * @param {Actor|null} actor
 * @param {string} key A localization key under spycraft.conflict.changes.
 * @param {object} data
 * @returns {object[]}
 */
function noteChange(actor, key, data) {
	if (!actor) return [];
	const text = t(`spycraft.conflict.changes.${key}`, { name: actor.name, ...data });
	return [change("note", text, { actor: actor.uuid, note: text })];
}

/**
 * @param {string} key An Advantage.
 * @param {number} count
 * @returns {string} "Intelligence ×2".
 */
const advantageTitle = (key, count) => `${t(`spycraft.conflict.advantages.${key}`)} ×${count}`;

/**
 * What every change an information Advantage makes carries: the pieces learned, by whom, and where from.
 * @param {object} conflict
 * @param {string} key
 * @param {number} count
 * @param {string} learner The side that learns.
 * @returns {{advantage: string, pieces: number, knowers: string[], title: string, source: string, who: string}}
 */
function intelBase(conflict, key, count, learner) {
	return {
		advantage: key, pieces: intelPieces(conflict.type, key, count), knowers: knowersOf(conflict.sides[learner]),
		title: advantageTitle(key, count), source: conflict.name, who: sideName(conflict, learner)
	};
}

/**
 * What an information Advantage reveals, waiting for the GC to pick the
 * facts (p372, p379–381): an organization's secrets, from the side whose
 * organization it's about to the other side. Without an organization to
 * read, the GC writes down what was learned.
 * @param {object} conflict
 * @param {string} key
 * @param {number} count
 * @param {string} sourceSide The side whose organization gives the secrets away.
 * @returns {object}
 */
function intelChange(conflict, key, count, sourceSide) {
	const organization = actorOf(conflict.sides[sourceSide].organization);
	// Revelation's winner gains a die for each fact it gives away, once it's given (p372, p380): the roller's.
	const base = intelBase(conflict, key, count, otherSide(sourceSide));
	if (key === "revelation") base.diceTo = conflict.sides[sourceSide].roller ?? "";
	const { pieces, title, who } = base;
	if (organization?.type !== "organization") {
		const about = conflict.sides[sourceSide].label;
		return change("intelNote", t("spycraft.intel.changes.note", { title, name: who, count: pieces }), {
			...base, hint: t("spycraft.intel.note.secrets", { name: who, count: pieces, about })
		});
	}
	return change("intel", t("spycraft.intel.changes.reveal", { title, name: who, count: pieces, organization: organization.name }), {
		...base, organization: organization.uuid, kinds: intelKinds(conflict.type, key)
	});
}

/**
 * What the winner of a free-form information Advantage learned, for the GC
 * to write down: Slip's clues and secrets (p372, p384, p388) or the files
 * Extract File copied (p375).
 * @param {object} conflict
 * @param {string} key
 * @param {number} count
 * @param {string} winnerSide
 * @returns {object}
 */
function noteIntelChange(conflict, key, count, winnerSide) {
	const base = intelBase(conflict, key, count, winnerSide);
	const { pieces, title, who } = base;
	return change("intelNote", t("spycraft.intel.changes.note", { title, name: who, count: pieces }), {
		...base, hint: t(`spycraft.intel.note.${key}`, { ...advantageNumbers(conflict.type, key, count), count: pieces, from: conflict.sides[otherSide(winnerSide)].label })
	});
}

/**
 * What a round's Advantages change beyond the tracker (p369–390): cover
 * identities, dispositions, memories noted on the characters, what a side
 * learns (module/actions/intel.js), and an infiltrated organization's Sites.
 * @param {object} conflict The conflict the round was fought in.
 * @param {string} winnerSide
 * @param {Record<string, number>} counts
 * @param {object} [options]
 * @param {number} [options.coverCut=0] What the winner's Shred takes off beyond it (Permanent Record, p76; M93).
 * @returns {object[]}
 */
export function advantageChanges(conflict, winnerSide, counts, { coverCut = 0 } = {}) {
	const winner = roleOf(conflict, winnerSide);
	const loserSide = otherSide(winnerSide);
	const entries = [];
	if (counts.shred) entries.push(...coverChanges(conflict.sides[loserSide], { shred: counts.shred, shredExtra: coverCut }));
	if (counts.fade) entries.push(...coverChanges(conflict.sides[winnerSide], { fade: counts.fade }));
	for (const key of ["charm", "disappoint"]) {
		const shift = dispositionShift(conflict.type, key, counts[key] ?? 0, winner);
		if (shift) entries.push(...dispositionChanges(conflict, shift));
	}
	const preySide = conflict.sides[sideOf(conflict, "prey")];
	const predatorSide = conflict.sides[sideOf(conflict, "predator")];
	if (counts.alterMemory) {
		for (const actor of charactersOf(preySide)) entries.push(...noteChange(actor, "memory", { count: counts.alterMemory, conflict: conflict.name }));
	}
	for (const [key, { about }] of Object.entries(INTEL_ADVANTAGES)) {
		if (counts[key] && intelKinds(conflict.type, key).length) entries.push(intelChange(conflict, key, counts[key], about === "winner" ? winnerSide : loserSide));
	}
	for (const key of Object.keys(INTEL_NOTES)) if (counts[key]) entries.push(noteIntelChange(conflict, key, counts[key], winnerSide));
	const organization = actorOf(preySide.organization);
	if (organization) {
		if (counts.raid) entries.push(change("site", t("spycraft.conflict.changes.raid", { name: organization.name }), { organization: organization.uuid }));
		if (counts.relocate) {
			const pieces = advantageNumbers(conflict.type, "relocate", counts.relocate).sites;
			entries.push(change("relocate", t("spycraft.conflict.changes.relocate", { name: organization.name, count: pieces, from: predatorSide.label }), {
				organization: organization.uuid, knowers: knowersOf(predatorSide), owners: knowersOf(preySide), pieces,
				title: advantageTitle("relocate", counts.relocate), source: conflict.name
			}));
		}
	}
	return entries;
}

/**
 * What an infiltrator's Steal or destroy ending changes (p381; M123): 1 of the organization's Site benefits, shut as a
 * Raid's is, and the cover identity they're in blown: the one they went in under (M200), or their highest-rated one standing.
 * @param {object} conflict
 * @returns {object[]}
 */
export function stealChanges(conflict) {
	const predator = conflict.sides[sideOf(conflict, "predator")];
	const organization = actorOf(conflict.sides[sideOf(conflict, "prey")].organization);
	const entries = organization ? [change("site", t("spycraft.conflict.changes.stolen", { name: predator.label, organization: organization.name }), {
		organization: organization.uuid,
		// The dialog that asks which Site is named for this ending, not the Raid Advantage (F-046).
		title: "spycraft.conflict.endingMoves.stealBenefit"
	})] : [];
	const current = chosenCover(predator) ?? coverItemsOf(predator).sort((a, b) => b.rating - a.rating)[0];
	if (current) {
		entries.push(change("cover", t("spycraft.conflict.changes.coverBlown", { name: actorOf(current.owner)?.name ?? predator.label, from: current.rating }), {
			item: current.id, to: 0, blown: true
		}));
	}
	return entries;
}

/**
 * A note for each character of a side's records (p372; M123): a brainwashed Prey's lost event.
 * @param {object} side
 * @param {string} key A localization key under spycraft.conflict.changes.
 * @param {object} data
 * @returns {object[]}
 */
export const sideNotes = (side, key, data) => charactersOf(side).flatMap((actor) => noteChange(actor, key, data));

/**
 * What every effect a side wins carries: who holds it, the conflict it came from, and the names to show.
 * @param {object} conflict
 * @param {string} sideKey
 * @returns {{by: string[], source: string, labels: {by: string, organization: string}}}
 */
export function effectBase(conflict, sideKey) {
	const side = conflict.sides[sideKey];
	const other = conflict.sides[otherSide(sideKey)];
	return {
		by: knowersOf(side), organization: other.organization ?? "", source: conflict.name,
		labels: { by: side.label, organization: actorOf(other.organization)?.name ?? other.label }
	};
}

/**
 * What an Advantage leaves behind for the rest of the mission (p379): an
 * infiltrator's hours at an unwatched terminal, or unobserved.
 * @param {object} conflict
 * @param {string} winnerSide
 * @param {Record<string, number>} counts
 * @returns {object[]}
 */
export function lastingEffects(conflict, winnerSide, counts) {
	const base = effectBase(conflict, winnerSide);
	const effects = [];
	if (counts.accessPoint) effects.push({ kind: "accessPoint", hours: advantageNumbers(conflict.type, "accessPoint", counts.accessPoint).hours, ...base });
	if (counts.freeTime) {
		effects.push({
			kind: "freeTime",
			hours: advantageNumbers(conflict.type, "freeTime", counts.freeTime).hours,
			dc: freeTimeDc(infiltratedOrganization(conflict).goals),
			// A late return that fails unmasks the infiltrator in this infiltration (p379).
			conflictId: conflict.id,
			...base
		});
	}
	// Altered memories may be brought back by a Medicine/Therapy Complex Task against the brainwasher (p370).
	if (counts.alterMemory && conflict.type === "brainwashing" && roleOf(conflict, winnerSide) === "predator") {
		const altered = alteredEffect(conflict);
		if (altered) effects.push(altered);
	}
	return effects;
}

/**
 * The record that a brainwashing altered its Prey's memories (p370, p372): its brainwasher, whose Manipulate bonus
 * sets the DC of the Medicine/Therapy Complex Task that brings them back. Only the GC sees it.
 * @param {object} conflict
 * @returns {object|null}
 */
export function alteredEffect(conflict) {
	const predator = conflict.sides[sideOf(conflict, "predator")];
	const prey = conflict.sides[sideOf(conflict, "prey")];
	const against = charactersOf(prey).map((actor) => actor.uuid);
	if (!against.length) return null;
	const brainwasher = actorOf(predator.roller);
	const manipulate = manipulateBonus(brainwasher) ?? predator.bonus ?? 0;
	return {
		kind: "altered", by: charactersOf(predator).map((actor) => actor.uuid), against, dc: memoryDc(manipulate), source: conflict.name,
		labels: { by: brainwasher?.name ?? predator.label, against: prey.label }
	};
}

/**
 * A character's Manipulate bonus, or null when it can't be read.
 * @param {Actor|null} actor
 * @returns {number|null}
 */
function manipulateBonus(actor) {
	if (!actor?.system?.skills?.manipulate) return null;
	try {
		return previewCheck(actor, "manipulate", null, "wis").bonus;
	} catch (error) {
		console.error(error);
		return null;
	}
}

/**
 * A hack's invader, defender and the defender's computer, as intel effects key them.
 * @param {object} conflict
 * @returns {{predator: string[], prey: string[], system: string}}
 */
export function hackParties(conflict) {
	const prey = conflict.sides[sideOf(conflict, "prey")];
	return {
		predator: hackParty(conflict.sides[sideOf(conflict, "predator")]), prey: hackParty(prey), system: systemKey(prey),
		legacy: legacySystemKey(prey), computer: prey.computer ?? "", organization: prey.organization ?? ""
	};
}

/**
 * Whether a new conflict is barred: its Prey won one like it against this Predator this mission (p372, p376, p381).
 * @param {object} conflict
 * @returns {object|null} The bar.
 */
export const conflictBarred = (conflict) => barredBy(intelEffects(), conflict.type, hackParties(conflict), { scene: sceneNow() });

/**
 * The warning a barred conflict is refused with: a manhunt called off for its publicity bars its hunter against any
 * Prey (p384), others a Prey who held out (F-046).
 * @param {object|null} bar conflictBarred's.
 * @returns {string|null}
 */
const barredWarning = (bar) => (!bar ? null : bar.any ? "spycraft.conflict.barredPublicity" : "spycraft.conflict.barred");

/**
 * A handler's refusal of new conflicts when any is barred (conflictBarred), else null.
 * @param {...object} conflicts
 * @returns {{warning: string}|null}
 */
export function barredRefusal(...conflicts) {
	const bar = conflicts.map(conflictBarred).find(Boolean);
	return bar ? { warning: barredWarning(bar) } : null;
}

/** @returns {number} The scene now, as the scene count has it, which a manhunt's escape lasts for (p388; M159). */
const sceneNow = () => Number(getSetting(SETTINGS.sceneCount)) || 1;

/**
 * What a finished hack does to the effects that outlast it (p375–376, p379): the winner's control of the system, and
 * the hours of an Access Point it was hacked through, less those spent.
 * @param {object[]} effects
 * @param {object} conflict
 * @param {"predator"|"prey"|null} winner
 * @returns {object[]}
 */
export function hackEndingSettled(effects, conflict, winner) {
	const parties = hackParties(conflict);
	const point = conflict.setup?.accessPoint;
	const spent = (conflict.elapsed ?? 0) + (conflict.duration ?? 0);
	return controlSettled(hackSettled(effects, conflict.setup, parties), winner, parties).flatMap((entry) => {
		if (!point || entry.id !== point.id) return [entry];
		const hours = accessPointLeft(point.hours, spent);
		return hours > 0 ? [{ ...entry, hours }] : [];
	});
}

/**
 * The effects a finished conflict's winner sets (p372, p376, p381): a hacker's control of the system, and a Prey's
 * bar on the Predator trying again this mission.
 * @param {object} conflict
 * @param {"predator"|"prey"|null} winner
 * @param {string} [reason] Why it ended, which a called-off manhunt's bar reads (p384).
 * @returns {object[]}
 */
export function endingEffects(conflict, winner, reason = "") {
	const parties = hackParties(conflict);
	const predator = conflict.sides[sideOf(conflict, "predator")];
	const prey = conflict.sides[sideOf(conflict, "prey")];
	const target = conflict.type === "infiltration" ? actorOf(prey.organization)?.name ?? prey.label : prey.label;
	const effects = [];
	const control = conflict.type === "hacking" ? hackControl(winner, parties) : null;
	if (control) {
		const computer = actorOf(control.computer);
		effects.push({ ...control, source: conflict.name, labels: { by: predator.label, system: computer ? `${computer.name} (${prey.label})` : prey.label } });
	}
	// An interrogator who cracks the Prey starts 2 lower against them later this mission (p384).
	const cracked = crackedEffect(conflict.type, winner, parties);
	if (cracked) effects.push({ ...cracked, source: conflict.name, labels: { by: predator.label, against: prey.label } });
	// A Prey who spurns a seduction never warms to its Predator again this mission (p390; M123).
	const spurned = spurnedEffect(conflict.type, winner, parties);
	if (spurned) effects.push({ ...spurned, source: conflict.name, labels: { by: prey.label, against: predator.label } });
	// A brainwashed Prey loses all memory of it (p372), which a Medicine/Therapy task may bring back (p370).
	const altered = conflict.type === "brainwashing" && winner === "predator" ? alteredEffect(conflict) : null;
	if (altered) effects.push(altered);
	for (const bar of conflictBars(conflict.type, winner, parties, reason, { scene: sceneNow() })) {
		effects.push({
			...bar, source: conflict.name,
			labels: { by: prey.label, against: predator.label, target: bar.any ? t("spycraft.intel.anyPrey") : target, conflict: t(`spycraft.conflict.types.${conflict.type}`) }
		});
	}
	return effects;
}

/**
 * What a finished hack leaves (p375): the invader's back door in the
 * defender's computer, and the defender's silhouettes of the invader.
 * @param {object} conflict
 * @returns {object[]}
 */
export function hackEffects(conflict) {
	if (conflict.type !== "hacking") return [];
	const predator = conflict.sides[sideOf(conflict, "predator")];
	const prey = conflict.sides[sideOf(conflict, "prey")];
	return hackCarryOvers(conflict.setup, hackParties(conflict)).map((effect) => ({
		...effect,
		source: conflict.name,
		labels: { by: (effect.kind === "backDoor" ? predator : prey).label, against: predator.label, system: prey.label }
	}));
}

/**
 * What an ending changes beyond the tracker (p372, p381, p389): a seduction's
 * final disposition, a brainwashed Prey's lost memory of it, and an unmasked
 * infiltrator's blown cover identities.
 * @param {object} conflict
 * @param {string} winnerSide The winning side, or "none".
 * @returns {object[]}
 */
export function endingChanges(conflict, winnerSide) {
	if (!SIDES.includes(winnerSide)) return [];
	const winner = roleOf(conflict, winnerSide);
	const entries = [];
	const grade = endingDisposition(conflict.type, winner);
	if (grade) entries.push(...dispositionChanges(conflict, { from: "prey", toward: "predator", grade }));
	if (conflict.type === "brainwashing" && winner === "predator") {
		for (const actor of charactersOf(conflict.sides[sideOf(conflict, "prey")])) {
			entries.push(...noteChange(actor, "brainwashed", { conflict: conflict.name }), ...conditioningChange(actor, "brainwashing", conflict));
		}
	}
	// A seduced Prey carries the seduction as conditioning Therapy may clear (Table 2.34, p145; M116).
	if (conflict.type === "seduction" && winner === "predator") {
		for (const actor of charactersOf(conflict.sides[sideOf(conflict, "prey")])) entries.push(...conditioningChange(actor, "seduction", conflict));
	}
	if (conflict.type === "infiltration" && winner === "prey") entries.push(...coverChanges(conflict.sides[sideOf(conflict, "predator")], { blowAll: true }));
	if (conflict.type === "seduction") entries.push(...seductionTolls(conflict, winnerSide));
	if (conflict.type === "seduction" && winner === "predator") entries.push(...seducedChanges(conflict, winnerSide));
	// A successful infiltrator learns every Rating and goal, the standard characters' statistics and the special ones' code names (p381).
	const organization = conflict.type === "infiltration" && winner === "predator" ? actorOf(conflict.sides[otherSide(winnerSide)].organization) : null;
	if (organization?.type === "organization") {
		const who = sideName(conflict, winnerSide);
		entries.push(change("intel", t("spycraft.intel.changes.infiltrated", { name: who, organization: organization.name }), {
			organization: organization.uuid, knowers: knowersOf(conflict.sides[winnerSide]), kinds: INFILTRATION_WIN, all: true,
			title: t("spycraft.intel.infiltratedTitle"), source: conflict.name, who
		}));
	}
	return entries;
}

/**
 * What winning a seduction costs the loser (Silver Tongue, p207): each character on the winning side with the feat
 * deals each character on the losing side 1 temporary Wisdom damage, never taking it below 6.
 * @param {object} conflict
 * @param {string} winnerSide
 * @returns {object[]}
 */
function seductionTolls(conflict, winnerSide) {
	const winners = charactersOf(conflict.sides[winnerSide]).filter((actor) => Number(actor.system?.featEffects?.seductionToll) > 0);
	if (!winners.length) return [];
	const losers = charactersOf(conflict.sides[otherSide(winnerSide)]);
	return winners.flatMap((winner) => losers.map((loser) => change("attributeDamage", t("spycraft.dealings.silverTongue", { name: loser.name, by: winner.name }), {
		actor: loser.uuid, attribute: SILVER_TONGUE.attribute, amount: Math.trunc(Number(winner.system.featEffects.seductionToll)), floor: SILVER_TONGUE.floor
	})));
}

/**
 * Whom a won seduction leaves seduced (Long Con, p70; M111): each character on the Predator's side whose rules read it
 * keeps each on the Prey's, once the GC applies the change.
 * @param {object} conflict
 * @param {string} winnerSide The Predator's.
 * @returns {object[]}
 */
function seducedChanges(conflict, winnerSide) {
	const winners = charactersOf(conflict.sides[winnerSide]).filter(keepsSeduced);
	const losers = charactersOf(conflict.sides[otherSide(winnerSide)]);
	return winners.flatMap((winner) => losers.filter((loser) => loser !== winner).map((loser) => change("seduced",
		t("spycraft.opponentFacts.seduced", { name: winner.name, target: loser.name }), { actor: winner.uuid, target: loser.uuid })));
}

/**
 * Revelation's bonus dice (p372, p380): the book sets no limit on spending them, and the GC gains none for them. They
 * go to the winner's agent's pool, or the GC's for an NPC or a side with no character.
 * @param {string} uuid The winner's roller, "" for none.
 * @param {number} count
 */
async function revelationDice(uuid, count) {
	if (count > 0) await giveRollerDice(actorOf(uuid) ?? null, count);
}

/**
 * Apply one waiting change. GM only.
 * @param {object} entry
 * @returns {Promise<boolean>} Whether it was applied.
 */
export async function applyChange(entry) {
	switch (entry.kind) {
		case "cover": {
			if (entry.owner) {
				const owner = actorOf(entry.owner);
				if (!owner) return false;
				await owner.createEmbeddedDocuments("Item", [{
					name: t("spycraft.conflict.coverName"), type: "gear", img: "icons/tools/navigation/spyglass-telescope-brass.webp",
					system: { category: "T", gearKind: "coverIdentity", powerRating: String(entry.to), source: sourceFor(236) }
				}]);
				return true;
			}
			const item = actorOf(entry.item);
			if (!item) return false;
			// The rating read was the one it had then, a scene's Perfect Cover with it (F-229): the printed one moves by as much.
			await item.update({ "system.powerRating": String(printedCover(item, entry)), ...(entry.blown ? { [`flags.${SYSTEM_ID}.blown`]: true } : {}) });
			return true;
		}
		case "disposition": {
			const npc = actorOf(entry.npc);
			if (!npc) return false;
			await setDisposition(npc, entry.agent, entry.to, { force: entry.force, lasts: entry.lasts ?? null });
			return true;
		}
		// A player character's or villain's personal shift (p460; M159); a spurned Prey's never rises (p390).
		case "personal": {
			const actor = actorOf(entry.actor);
			const other = actorOf(entry.toward);
			if (!actor || !other) return false;
			if (entry.steps > 0 && spurnedCap(intelEffects(), actor.uuid, other.uuid)) return false;
			const { shiftPersonalDisposition } = await import("../campaign-play.js");
			await shiftPersonalDisposition(actor, other.id, entry.steps);
			return true;
		}
		case "note": {
			const actor = actorOf(entry.actor);
			if (!actor) return false;
			const escaped = foundry.utils.escapeHTML(entry.note);
			await actor.update({ "system.notes": `${actor.system.notes ?? ""}<p>${escaped}</p>` });
			return true;
		}
		case "site": {
			const organization = actorOf(entry.organization);
			const sites = foundry.utils.deepClone(organization?.system._source.sites ?? []);
			const open = sites.map((site, index) => ({ site, index })).filter(({ site }) => site.operational);
			if (!open.length) {
				warn("spycraft.conflict.noSites", { name: organization?.name ?? "" });
				return false;
			}
			const choice = await chooseOption({
				title: t(entry.title ?? "spycraft.conflict.advantages.raid"),
				label: t("spycraft.conflict.siteToLose"),
				options: open.map(({ site, index }) => ({ value: index, label: site.name || t(`spycraft.organization.sites.${site.key}`) })),
				ok: t("spycraft.conflict.applyChange")
			});
			if (choice === null) return false;
			sites[Number(choice)].operational = false;
			await organization.update({ "system.sites": sites });
			return true;
		}
		// The GC picks the facts an information Advantage or an infiltrator's win reveals (module/actions/intel.js).
		case "intel": {
			const organization = actorOf(entry.organization);
			if (!organization) return false;
			const revealed = await revealIntel(organization, entry.knowers ?? [], {
				kinds: entry.kinds ?? [], pieces: entry.pieces ?? 1, all: Boolean(entry.all), title: entry.title, source: entry.source, who: entry.who
			});
			// Revelation's dice, one a fact given away (p372, p380); none when nothing was.
			if (revealed && entry.diceTo != null) await revelationDice(entry.diceTo, revealed);
			return Boolean(revealed);
		}
		case "intelNote": {
			const written = await writeIntelNote({ knowers: entry.knowers ?? [], title: entry.title, hint: entry.hint, source: entry.source, who: entry.who });
			// With no organization on record, the GC's note is what was given away: a die for each piece.
			if (written && entry.diceTo != null) await revelationDice(entry.diceTo, entry.pieces ?? 1);
			return written;
		}
		case "relocate": {
			const organization = actorOf(entry.organization);
			if (!organization) return false;
			return relocateIntel(organization, entry.knowers ?? [], entry.pieces ?? 1, { title: entry.title, owners: entry.owners ?? [], source: entry.source });
		}
		case "conspiracy":
			return applyConspiracy(entry);
		// Temporary attribute damage that stops at a floor (Silver Tongue's Wisdom, never below 6, p207).
		case "attributeDamage": {
			const actor = actorOf(entry.actor);
			if (!actor) return false;
			const amount = flooredLoss(actor.system.attributes?.[entry.attribute]?.value ?? 0, entry.amount, entry.floor ?? 0);
			if (amount > 0) await damageAttribute(actor, { attribute: entry.attribute, amount });
			return true;
		}
		// A conditioning episode on the character's record, for Therapy (p145; M116).
		case "conditioning": {
			const actor = actorOf(entry.actor);
			if (!actor) return false;
			const episodes = actor.getFlag(SYSTEM_ID, CONDITIONING_FLAG) ?? [];
			await actor.setFlag(SYSTEM_ID, CONDITIONING_FLAG, [
				...episodes, { id: foundry.utils.randomID(), kind: entry.conditioning, source: entry.source ?? "", at: game.time.worldTime }
			]);
			return true;
		}
		// Someone a Con Artist has seduced, for Long Con (p70; M111).
		case "seduced": {
			const actor = actorOf(entry.actor);
			return actor ? recordSeduced(actor, entry.target) : false;
		}
		default:
			return false;
	}
}

/**
 * The change a passed Conspiracy check waits on (p379): the GC picks which of the organization's standard characters
 * or squads of minions the Predator turned, 1 for each Conspiracy.
 * @param {object} conflict
 * @param {object} prompt The Conspiracy's prompt.
 * @param {Actor} organization
 * @returns {object}
 */
export function conspiracyChange(conflict, prompt, organization) {
	const side = conflict.sides[prompt.side];
	const targets = prompt.targets ?? 1;
	return change("conspiracy", t("spycraft.conflict.changes.conspiracy", { name: side.label, count: targets, organization: organization.name }), {
		organization: organization.uuid, targets, agents: charactersOf(side).filter((actor) => actor.type === "agent").map((actor) => actor.id),
		effect: effectBase(conflict, prompt.side)
	});
}

/**
 * Turn the characters the GC picks (p379): their disposition toward the Predator's agents becomes neutral, and they
 * stay out of the organization's fights and chases for the mission.
 * @param {object} entry The change.
 * @returns {Promise<boolean>}
 */
async function applyConspiracy(entry) {
	const organization = actorOf(entry.organization);
	if (!organization) return false;
	const effects = intelEffects();
	const members = membersOf(organization).filter((actor) => actor.type === "npc" && !actor.system.special && !wonOverBy(effects, actor.uuid));
	// A pick may instead win over one already neutral to both (p379; M123): one an earlier Conspiracy turned.
	const candidates = members.filter((actor) => !turnedCharacter(actor, effects));
	const winnable = members.filter((actor) => turnedCharacter(actor, effects));
	if (!candidates.length && !winnable.length) {
		warn("spycraft.conflict.noneToTurn", { name: organization.name });
		return false;
	}
	const picked = await chooseMany({
		title: t("spycraft.conflict.advantages.conspiracy"),
		icon: "fa-solid fa-user-secret",
		hint: t("spycraft.conflict.turnHint", { count: entry.targets, organization: organization.name }),
		entries: [
			...candidates.map((actor) => ({ id: actor.id, label: actor.name })),
			...winnable.map((actor) => ({ id: actor.id, label: t("spycraft.conflict.winOver", { name: actor.name }) }))
		],
		ok: t("spycraft.conflict.applyChange")
	});
	if (!picked?.size) return false;
	if (picked.size > entry.targets) {
		warn("spycraft.conflict.turnTooMany", { count: entry.targets });
		return false;
	}
	const turned = candidates.filter((actor) => picked.has(actor.id));
	const won = winnable.filter((actor) => picked.has(actor.id));
	// One update per NPC, toward every agent: neutral when turned, Friendly when won over (p379).
	await Promise.all([
		...turned.map((npc) => setDispositions(npc, entry.agents ?? [], "neutral", { force: true })),
		...won.map((npc) => setDispositions(npc, entry.agents ?? [], "friendly", { force: true })),
		...won.map((npc) => setDispositions(npc, [organization.id], "unfriendly", { force: true }))
	]);
	await addEffects([{
		kind: "conspiracy", targets: turned.length + won.length, turned: turned.map((actor) => actor.uuid), won: won.map((actor) => actor.uuid), ...entry.effect,
		labels: { ...entry.effect?.labels, names: [...turned, ...won].map((actor) => actor.name).join(", ") }
	}]);
	if (won.length) await postNote(null, t("spycraft.conflict.wonOver", { names: won.map((actor) => actor.name).join(", "), organization: organization.name }), { mode: "gm" });
	return true;
}
