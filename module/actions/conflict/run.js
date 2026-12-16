import { flaggedMessages, postCard, renderCard, toneLine } from "../../chat/cards.js";
import { localizeMessage, t, warn } from "../../i18n.js";
import { advantageMessage, leadText } from "../../rules/conflict-view.js";
import { SIDES, clampLead, durationMessage, otherSide, roleOf } from "../../rules/conflicts.js";
import { askActiveGm, serialQueue } from "../../queries.js";
import { askerUnheard } from "../../foundry-compat.js";
import { SETTINGS, getSetting, setSetting } from "../../settings.js";
import { SYSTEM_ID } from "../../system-id.js";
import { withSection } from "../../rules/conflict-table.js";
import { QUERY } from "./constants.js";
import { controlsSide, getConflict } from "./reading.js";
import { HANDLERS } from "./handlers.js";
import { withUndo } from "./undo.js";
import { conflictArt } from "../../importer/book-art.js";

// ---------- Running an action on the active GM ----------

/**
 * The core commands an Advantage left a side this round (p375), the computer they're on, and who runs them.
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @param {User} [user=game.user]
 * @returns {{count: number, computer: string, actor: string}}
 */
export function commandsLeft(id, side, grant, user = game.user) {
	const conflict = getConflict(id);
	if (conflict?.type !== "hacking" || conflict.status !== "active" || !SIDES.includes(side) || !controlsSide(conflict, side, user)) {
		return { count: 0, computer: "", actor: "" };
	}
	return { count: conflict.sides[side].commands?.[grant] ?? 0, computer: conflict.sides[otherSide(side)].computer ?? "", actor: conflict.sides[side].roller ?? "" };
}

/**
 * Spend one of a side's core commands, on the active GM's client. GM only.
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @param {User} user Who asked.
 * @returns {Promise<{spent: boolean}>}
 */
export const spendCommand = (id, side, grant, user) => runAction("spendCommand", { id, side, grant }, user);

/**
 * Give back a core command spent on one that didn't run, on the active GM's client (M157).
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @returns {Promise<unknown>}
 */
export const refundCommand = (id, side, grant) => runAction("refundCommand", { id, side, grant }, game.user);

/**
 * Run a conflict action, here if this is the active GM's client, otherwise
 * by asking the active GM.
 * @param {string} action A key of HANDLERS.
 * @param {object} data
 * @returns {Promise<unknown>}
 */
export async function conflictAction(action, data) {
	if (game.users.activeGM === game.user) return runAction(action, data, game.user);
	// A second GC on Foundry 13 would be answered as nobody (F-324): say so, and who can.
	if (secondGcRefused()) return null;
	const answer = await askActiveGm(QUERY, { ...data, action }, "spycraft.conflict.needsGM");
	if (answer?.warning) warn(answer.warning);
	return answer;
}

/**
 * Whether this client is a second GC on Foundry 13, whose conflict actions the active GM's client can't take as a GC's
 * (askerUnheard): if so, it is told so, naming the GC who can, and nothing is asked (F-324).
 * @returns {boolean}
 */
export function secondGcRefused() {
	if (!askerUnheard()) return false;
	warn("spycraft.conflict.secondGc", { name: game.users.activeGM?.name ?? "" });
	return true;
}

/**
 * Run a task after every task queued before it on this client. Handlers read a conflict, await,
 * then save their copy, so two at once would overwrite each other's changes.
 */
export const queued = serialQueue();

/** @returns {Promise<void>} Resolves once what's queued on this client has been saved. */
export const conflictsSettled = async () => void await queued(() => undefined);

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 * @returns {Promise<unknown>}
 */
export async function runAction(action, data, user) {
	const handler = HANDLERS[action];
	// An asker Foundry 13 can't name (a second GC's claimed id, F-324) may do nothing.
	if (!user) return { warning: "spycraft.conflict.askerUnknown" };
	// What a handler asks the GC comes from its own `ask`, never from the request (M157).
	const { asked: _sent, ...input } = data ?? {};
	if (!handler?.ask || (handler.gm && !user.isGM)) return queued(() => runQueuedAction(action, input, user));
	// A handler that asks the GC something asks before it joins the queue, so the other conflicts' actions don't wait
	// behind its dialog; its run checks again once its turn comes (M157).
	const conflict = getConflict(input.id);
	if (!conflict) return { warning: "spycraft.conflict.gone" };
	const asked = await handler.ask(conflict, input, user);
	if (asked == null) return null;
	if (asked.warning) {
		if (user === game.user) warn(asked.warning);
		return asked;
	}
	return queued(() => runQueuedAction(action, { ...input, asked }, user));
}

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 */
async function runQueuedAction(action, data, user) {
	const handler = HANDLERS[action];
	if (!handler) return null;
	if (!user) return { warning: "spycraft.conflict.askerUnknown" };
	if (handler.gm && !user.isGM) return { warning: "spycraft.conflict.gmOnly" };
	const conflict = handler.create ? null : getConflict(data.id);
	if (!handler.create && !conflict) return { warning: "spycraft.conflict.gone" };
	// The round's steps keep what the conflict was before them, for Undo last step (M162 item 2).
	const answer = await withUndo(action, conflict, () => handler.run(conflict, data, user));
	if (answer?.warning && user === game.user) warn(answer.warning);
	return answer ?? null;
}

/**
 * Save conflicts, in one write.
 * @param {...object} conflicts
 */
export async function save(...conflicts) {
	// The Room's ease is worked out afresh for each copy read (withRoomEase), never kept.
	const stored = (conflict) => {
		// The Lead stays a whole number from 0 to 10, however it was moved, here and in what the action reads after (M157).
		if (Object.hasOwn(conflict, "lead")) conflict.lead = clampLead(conflict.lead) ?? 5;
		const copy = { ...conflict };
		delete copy.roomEase;
		return copy;
	};
	// The others go back as stored: every read brings them up to this version's shape (allConflicts, getConflict).
	await setSetting(SETTINGS.conflicts, { ...(getSetting(SETTINGS.conflicts) ?? {}), ...Object.fromEntries(conflicts.map((conflict) => [conflict.id, stored(conflict)])) });
}

/**
 * A conflict card's content: its title, then each section's heading, lines and Advantages. Every card has "Open the
 * conflict" (M160 item 9).
 * @param {object} conflict
 * @param {string} title
 * @param {{heading?: string, lines?: {text: string, tone?: string}[], advantages?: object[]}[]} sections
 * @returns {Promise<string>}
 */
const cardContent = async (conflict, title, sections) => renderCard("conflict-card", {
	id: conflict.id,
	name: conflict.name,
	type: t(`spycraft.conflict.types.${conflict.type}`),
	// The book's picture for the type, when the GC imported it (module/importer/book-art.js).
	...(await conflictArt(conflict.type)),
	title,
	sections: sections.map(({ heading = "", lines = [], advantages = [] }) => ({ heading, lines: lines.map(({ text, tone }) => toneLine(text, tone)), advantages }))
});

/**
 * Post a conflict card.
 * @param {object} conflict
 * @param {object} context title and lines ({text, tone}), and `sections` after them ({heading, lines, advantages}).
 */
export async function postConflictCard(conflict, { title, lines = [], advantages = [], sections = [] }) {
	const content = await cardContent(conflict, title, [{ lines, advantages }, ...sections]);
	return postCard(null, content, { mode: cardMode(conflict), flags: { conflictCard: { id: conflict.id } } });
}

/**
 * Who a conflict's cards go to: everyone, or the GC alone while its Prey is kept in the dark (M161 item 6).
 * @param {object} conflict
 * @returns {"public"|"gm"}
 */
const cardMode = (conflict) => (conflict.quiet && conflict.status === "active" ? "gm" : "public");

/**
 * Whether the conflict's "begins" card is due now (M161 item 2): a conflict from the dialog posts it with its first
 * reveal or quick version, once the setup and the Lead are settled. Marks it posted, for the caller to save.
 * @param {object} conflict Changed in place.
 * @returns {boolean}
 */
export function startsNow(conflict) {
	if (conflict.announced !== false) return false;
	conflict.announced = true;
	return true;
}

/**
 * Save a conflict, then post its "begins" card if that is due now (startsNow).
 * @param {object} conflict Changed in place.
 */
export async function saveAndBegin(conflict) {
	const begins = startsNow(conflict);
	await save(conflict);
	if (begins) await postBegins(conflict);
}

/**
 * Post the card saying a conflict begins: its sides, its starting Lead and what it runs through or alongside.
 * @param {object} conflict
 * @param {{lead?: number, told?: boolean}} [options] The Lead it started at; `told` when a quiet start's Prey learns of it.
 * @returns {Promise<ChatMessage|undefined>}
 */
export function postBegins(conflict, { lead = conflict.lead, told = false } = {}) {
	return postConflictCard(conflict, {
		title: t("spycraft.conflict.begins"),
		lines: [
			...(told ? [{ text: t("spycraft.conflict.starting.toldPrey", { name: conflict.sides[otherSide(conflict.predator)].label }) }] : []),
			{ text: t("spycraft.conflict.predatorIs", { name: conflict.sides[conflict.predator].label }) },
			{ text: t("spycraft.conflict.preyIs", { name: conflict.sides[otherSide(conflict.predator)].label }) },
			{ text: t(told ? "spycraft.conflict.starting.leadNow" : "spycraft.conflict.startingLead", { lead }) },
			...(conflict.setup?.accessPoint ? [{ text: t("spycraft.conflict.throughAccessPoint", { hours: conflict.setup.accessPoint.hours }) }] : []),
			...(conflict.combat ? [{ text: t("spycraft.conflict.withCombat") }] : [])
		]
	});
}

/**
 * The card of a conflict's round, as the active GM posted it (M160 item 9).
 * @param {object} conflict
 * @returns {ChatMessage|undefined}
 */
function roundCardOf(conflict) {
	return flaggedMessages("conflictCard").findLast((message) => {
		const flag = message.flags[SYSTEM_ID].conflictCard;
		return flag.id === conflict.id && flag.round === conflict.round && Array.isArray(flag.sections);
	});
}

/**
 * One card a round (M160 item 9): the reveal posts it, and the result, the Advantages and the checks they called for go
 * on it in place of cards of their own. A part posted again (a round resolved again) replaces its section. With the
 * round's card gone, or none posted, the part starts one.
 * @param {object} conflict
 * @param {string} part "reveal", "resolve", "result" or "checks".
 * @param {{heading?: string, lines?: {text: string, tone?: string}[], advantages?: object[]}} section
 * @returns {Promise<ChatMessage|undefined>}
 */
export async function postRoundCard(conflict, part, section) {
	const title = t("spycraft.conflict.roundTitle", { round: conflict.round });
	const stored = { part, heading: section.heading ?? "", lines: (section.lines ?? []).map(({ text, tone }) => ({ text, tone: tone ?? "" })), advantages: section.advantages ?? [] };
	const message = part === "reveal" ? null : roundCardOf(conflict);
	if (message?.isOwner) {
		const flag = message.flags[SYSTEM_ID].conflictCard;
		const sections = withSection(flag.sections, stored);
		await message.update({ content: await cardContent(conflict, title, sections), [`flags.${SYSTEM_ID}.conflictCard.sections`]: sections });
		return message;
	}
	const content = await cardContent(conflict, title, [stored]);
	return postCard(null, content, { mode: cardMode(conflict), flags: { conflictCard: { id: conflict.id, round: conflict.round, sections: [stored] } } });
}

/**
 * A side's name with its role: "Kevin (Predator)".
 * @param {object} conflict
 * @param {string} side
 * @returns {string}
 */
export function sideName(conflict, side) {
	return t("spycraft.conflict.sideName", { name: conflict.sides[side].label, role: t(`spycraft.conflict.roles.${roleOf(conflict, side)}`) });
}

/**
 * A round's length as words.
 * @param {number|null} seconds
 * @returns {string}
 */
export function durationLabel(seconds) {
	return seconds == null ? "—" : localizeMessage(durationMessage(seconds));
}

/**
 * An Advantage as the card lists it: its name, how many times, and what that comes to.
 * @param {string} type
 * @param {string} key
 * @param {number} count
 * @returns {{name: string, count: number, text: string, lead: string, rest: string}} The text whole, and as leadText splits it.
 */
export function advantageEntry(type, key, count) {
	const message = advantageMessage(type, key, count, (entry) => game.i18n.has(entry));
	const text = t(message.text, message.data);
	return { name: t(message.name), count, text, ...leadText(message.text, text) };
}
