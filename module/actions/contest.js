import { appendControls, flagState, flaggedMessages, postCard, renderCard } from "../chat/cards.js";
import { cardState, postCheckCard } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { cardOutcome } from "../rules/check-card.js";
import { doublesDice } from "../rules/classes.js";
import { contestWinner } from "../rules/grapple.js";
import { SYSTEM_ID } from "../system-id.js";
import { defaultCheck } from "./check.js";

/**
 * Contests: opposed checks between two sides in combat, such as a grapple's
 * Athletics checks (p359) or a stand off's Resolve checks (p362). A contest
 * card names the sides; each side's roller rolls an ordinary check card
 * linked to it, which they may boost and whose threats and errors work as
 * usual; the active GM's client keeps the contest card's results current and
 * the GM resolves it once both sides have rolled. What resolving does belongs
 * to the kind of contest, which registers a handler here.
 */

/** Flag holding the contest card's state. */
const FLAG = "contest";

/** GM query for a player's choice on a contest card they don't own. */
const CONTEST_QUERY = `${SYSTEM_ID}.contest`;

/**
 * @typedef {object} ContestMember
 * @property {string} uuid
 * @property {string} name
 * @property {boolean} [out] Has left the contest, such as by surrendering.
 */

/**
 * @typedef {object} ContestSide
 * @property {string} key
 * @property {string} name
 * @property {ContestMember[]} members
 * @property {{label: string, value: number}[]} [modifiers] Added to the side's check.
 */

/**
 * @typedef {object} ContestKind
 * @property {(state: object) => string} title
 * @property {(state: object, side: ContestSide) => {skill: string, attribute: string, tags: string[], reason: string}} check
 * @property {(state: object, side: ContestSide) => string|null} roller The member who rolls for a side.
 * @property {(message: ChatMessage, state: object, summary: object) => Promise<object|null>} resolve
 *   Applies the outcome; returns the changes to the state, or null to leave it.
 * @property {(state: object) => string[]} [tags]
 * @property {(state: object) => boolean} [waiting] Holds the rolls back, as a stand off does between rounds.
 * @property {(state: object, user: User) => object[]} [controls] More buttons: `{action, label, icon, data}`.
 * @property {Record<string, (message: ChatMessage, state: object, data: object, user: User) => Promise<object|null>>} [actions]
 *   What those buttons do, on the GM's client; each returns changes to the state.
 */

/** @type {Map<string, ContestKind>} */
const KINDS = new Map();

/**
 * Add a kind of contest.
 * @param {string} kind
 * @param {ContestKind} handler
 */
export function registerContestKind(kind, handler) {
	KINDS.set(kind, handler);
}

/**
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
export const contestState = (message) => flagState(message, FLAG);

/**
 * The check cards rolled for a contest's current round, the latest per side.
 * They come after the contest card, so the search walks back from the newest
 * message and stops there.
 * @param {string} contestId
 * @param {number} round
 * @returns {Map<string, ChatMessage>} By side key.
 */
function linkedCards(contestId, round) {
	const cards = new Map();
	const messages = game.messages.contents;
	for (let index = messages.length - 1; index >= 0 && messages[index].id !== contestId; index--) {
		const link = cardState(messages[index])?.contest;
		if (link?.message === contestId && (link.round ?? 1) === round && !cards.has(link.side)) cards.set(link.side, messages[index]);
	}
	return cards;
}

/**
 * Each side with its roll so far.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function sidesOf(message, state) {
	const cards = linkedCards(message.id, state.round ?? 1);
	return state.sides.map((side) => {
		const card = cards.get(side.key);
		const data = cardState(card);
		const outcome = data ? cardOutcome(data) : null;
		return {
			...side,
			card: card?.id ?? null,
			hidden: Boolean(data && data.mode !== "active"),
			outcome: outcome && {
				result: outcome.result, bonus: outcome.bonus, critical: outcome.critical, criticalFailure: outcome.criticalFailure
			}
		};
	});
}

/**
 * The winner so far, once both sides have rolled.
 * @param {object} state
 * @param {object[]} sides From sidesOf.
 * @returns {{complete: boolean, winner: string|null, loser: string|null, critical: boolean, needsRollOff: boolean}}
 */
function summarize(state, sides) {
	const rolled = sides.filter((side) => side.outcome);
	const complete = rolled.length === sides.length && sides.length > 1;
	if (!complete) return { complete, winner: null, loser: null, critical: false, needsRollOff: false };
	const result = contestWinner(rolled.map((side) => ({ id: side.key, ...side.outcome, rollOff: state.rollOffs?.[side.key] })));
	return { complete, winner: result.winner?.id ?? null, loser: result.loser?.id ?? null, critical: result.critical, needsRollOff: result.needsRollOff };
}

/**
 * The contest card's HTML.
 * @param {ChatMessage|null} message Null for a new card.
 * @param {object} state
 * @returns {Promise<string>}
 */
async function renderContest(message, state) {
	const kind = KINDS.get(state.kind);
	const sides = message ? sidesOf(message, state) : state.sides.map((side) => ({ ...side, outcome: null }));
	const summary = summarize(state, sides);
	const lines = (state.lines ?? []).map((text) => ({ text }));
	if (!state.over && !kind?.waiting?.(state)) {
		if (summary.needsRollOff) lines.push({ text: t("spycraft.contest.tie"), bad: true });
		else if (summary.winner) lines.push({ text: t("spycraft.contest.leads", { name: sides.find((side) => side.key === summary.winner)?.name }), good: true });
	}
	return renderCard("contest-card", {
		title: kind?.title(state) ?? "",
		tags: kind?.tags?.(state) ?? [],
		sides: sides.map((side) => {
			const check = kind && !state.over ? kind.check(state, side) : null;
			const active = side.members.filter((member) => !member.out);
			return {
				name: side.name,
				members: side.members.length > 1 || active.length !== side.members.length
					? side.members.map((member) => (member.out ? `(${member.name})` : member.name)).join(", ")
					: "",
				check: check ? `${t(`spycraft.skills.${check.skill}`)} (${t(`spycraft.attributesAbbr.${check.attribute}`)})` : "",
				result: state.over ? "" : side.outcome ? (side.hidden ? t("spycraft.group.rolledHidden") : side.outcome.result) : t("spycraft.group.waiting"),
				rollOff: state.rollOffs?.[side.key]
			};
		}),
		lines
	});
}

/**
 * Post a new contest card.
 * @param {object} state `kind`, `sides` and whatever the kind keeps.
 * @returns {Promise<ChatMessage>}
 */
export async function postContest(state) {
	const full = { round: 1, rollOffs: {}, lines: [], over: false, ...state };
	return postCard(null, await renderContest(null, full), { mode: "public", flags: { [FLAG]: full } });
}

/**
 * Save changes to a contest card and redraw it. GM (or author) only.
 * @param {ChatMessage} message
 * @param {object} [change]
 */
export async function updateContest(message, change = {}) {
	const state = { ...contestState(message), ...change };
	const content = await renderContest(message, state);
	await message.update({ content, [`flags.${SYSTEM_ID}.${FLAG}`]: state });
}

/**
 * Roll one side's check (p98): the skill, its attribute and the kind's tags,
 * put together as any check without a dialog is (module/actions/check.js),
 * plus the side's own modifiers, posted as a check card linked to the
 * contest. Action dice may still boost it from the card. Nobody takes 10 or
 * 20 in an opposed check (p93).
 * @param {Actor} actor
 * @param {object} input
 * @param {string} input.skill
 * @param {string} input.attribute
 * @param {string[]} [input.tags]
 * @param {{label: string, value: number}[]} [input.modifiers]
 * @param {string} [input.reason]
 * @param {{message: string, side: string, round: number}} input.link
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollContestCheck(actor, { skill, attribute, tags = [], modifiers = [], reason = "", link }) {
	if (!actor.system.skills?.[skill]) return warn("spycraft.contest.noSkill", { name: actor.name });
	const assembled = defaultCheck(actor, skill, null, attribute, { tags });
	const extra = modifiers.filter((modifier) => modifier.value);
	const roll = await new Roll("1d20").evaluate();
	return postCheckCard(actor, {
		actor: actor.uuid,
		skill,
		check: null,
		attribute,
		focus: "",
		...assembled,
		bonus: assembled.bonus + extra.reduce((sum, modifier) => sum + modifier.value, 0),
		modifiers: [...assembled.modifiers, ...extra.map((modifier) => ({ ...modifier, applied: true }))],
		hailMaryCost: 0,
		natural: roll.total,
		take: 0,
		dc: null,
		perDie: doublesDice(actor.system.doubledDice, { attribute, skill }) ? 2 : 1,
		noCritical: actor.type === "npc" && !actor.system.special && !actor.system.prodigy,
		reason,
		contest: link
	}, roll);
}

/**
 * Roll for a side from its contest card, as the side's roller.
 * @param {ChatMessage} message
 * @param {string} sideKey
 */
async function rollFor(message, sideKey) {
	const state = contestState(message);
	const kind = KINDS.get(state?.kind);
	const side = state?.sides.find((entry) => entry.key === sideKey);
	const actor = side && fromUuidSync(kind.roller(state, side));
	if (!actor) return warn("spycraft.check.gone");
	const check = kind.check(state, side);
	await rollContestCheck(actor, { ...check, modifiers: side.modifiers ?? [], link: { message: message.id, side: sideKey, round: state.round ?? 1 } });
}

/**
 * Resolve the contest's current round, on the GM's client: break a tie that
 * bonuses couldn't with a d20 each (p93), then let the kind apply it.
 * @param {ChatMessage} message
 */
async function resolve(message) {
	let state = contestState(message);
	const kind = KINDS.get(state?.kind);
	if (!kind || state.over) return;
	let sides = sidesOf(message, state);
	let summary = summarize(state, sides);
	if (!summary.complete) return warn("spycraft.contest.waiting");
	if (summary.needsRollOff) {
		const rollOffs = { ...(state.rollOffs ?? {}) };
		for (const side of sides) rollOffs[side.key] = (await new Roll("1d20").evaluate()).total;
		state = { ...state, rollOffs };
		sides = sidesOf(message, state);
		summary = summarize(state, sides);
		if (summary.needsRollOff) return updateContest(message, { rollOffs });
	}
	const change = await kind.resolve(message, state, { ...summary, sides });
	if (change) await updateContest(message, { rollOffs: {}, ...change });
}

/**
 * The GM's side of a player's choice on a contest card.
 * @param {{messageId: string, action: string, data: object}} input
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onContestQuery({ messageId, action, data }, { user }) {
	const message = game.messages.get(messageId);
	const state = contestState(message);
	const run = KINDS.get(state?.kind)?.actions?.[action];
	if (!run || state.over) return false;
	const change = await run(message, state, data ?? {}, user);
	if (change) await updateContest(message, change);
	return Boolean(change);
}

/**
 * Run a kind's action: here for the GM, or by asking the GM.
 * @param {ChatMessage} message
 * @param {string} action
 * @param {object} data
 */
async function runAction(message, action, data) {
	if (game.user.isGM) return onContestQuery({ messageId: message.id, action, data }, { user: game.user });
	const done = await askActiveGm(CONTEST_QUERY, { messageId: message.id, action, data });
	if (done === false) warn("spycraft.check.changeRefused");
	return done;
}

/**
 * Add this user's buttons to a rendered contest card: a roll for each side
 * they roll for, Resolve for the GM once both have rolled, and the kind's own.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateContest(message, html) {
	const state = contestState(message);
	const kind = KINDS.get(state?.kind);
	if (!kind || state.over) return;
	const sides = sidesOf(message, state);
	const controls = [];
	// A kind may hold the rolls back, as a stand off does until the round starts.
	const waiting = Boolean(kind.waiting?.(state));
	for (const side of waiting ? [] : sides) {
		if (side.outcome) continue;
		const roller = fromUuidSync(kind.roller(state, side));
		if (!roller?.isOwner) continue;
		controls.push({ action: "roll", data: { side: side.key }, icon: "fa-solid fa-dice-d20", label: t("spycraft.group.rollFor", { name: roller.name }) });
	}
	if (game.user.isGM && !waiting && summarize(state, sides).complete) {
		controls.push({ action: "resolve", icon: "fa-solid fa-gavel", label: t("spycraft.contest.resolve") });
	}
	for (const control of kind.controls?.(state, game.user) ?? []) controls.push({ ...control, action: `kind:${control.action}` });
	if (!controls.length) return;
	appendControls(html, controls, "contestAction", async (button) => {
		const action = button.dataset.contestAction;
		const current = game.messages.get(message.id) ?? message;
		if (action === "roll") return rollFor(current, button.dataset.side);
		if (action === "resolve") return resolve(current);
		if (action.startsWith("kind:")) return runAction(current, action.slice(5), { ...button.dataset });
	});
}

/** Contest ids waiting to redraw, so a burst of updates redraws once. */
const pending = new Map();

/**
 * Redraw a contest card soon, on the active GM's client, as its check cards change.
 * @param {string|undefined} contestId
 */
function scheduleSync(contestId) {
	if (!contestId || game.user !== game.users.activeGM) return;
	clearTimeout(pending.get(contestId));
	pending.set(contestId, setTimeout(async () => {
		pending.delete(contestId);
		const message = game.messages.get(contestId);
		if (!contestState(message)) return;
		const content = await renderContest(message, contestState(message));
		if (content !== message.content) await message.update({ content });
	}, 100));
}

/**
 * The contest cards still going.
 * @param {string} [kind]
 * @returns {ChatMessage[]}
 */
export function openContests(kind) {
	return flaggedMessages(FLAG).filter((message) => {
		const state = contestState(message);
		return !state.over && (!kind || state.kind === kind);
	});
}

/**
 * The contest cards still going that a character takes part in.
 * @param {string} uuid
 * @param {string} [kind]
 * @returns {ChatMessage[]}
 */
export function contestsOf(uuid, kind) {
	return openContests(kind).filter((message) => contestState(message).sides
		.some((side) => side.members.some((member) => member.uuid === uuid && !member.out)));
}

/** Called during init. */
export function registerContests() {
	CONFIG.queries[CONTEST_QUERY] = onContestQuery;
	Hooks.on("renderChatMessageHTML", activateContest);
	const onCheck = (message) => scheduleSync(cardState(message)?.contest?.message);
	Hooks.on("createChatMessage", onCheck);
	Hooks.on("updateChatMessage", onCheck);
	Hooks.on("deleteChatMessage", onCheck);
}
