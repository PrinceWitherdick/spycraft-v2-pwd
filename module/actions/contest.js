import { appendControls, cardData, flagState, flaggedMessages, renderCard } from "../chat/cards.js";
import { cardState, checkCardUpdate } from "../chat/check-card.js";
import { checkLabel, skillLabel, t, warn } from "../i18n.js";
import { askActiveGm, noteNoGm } from "../queries.js";
import { cardOutcome } from "../rules/check-card.js";
import { findCheck } from "../rules/checks-table.js";
import { sideHelp } from "../rules/conflict-play.js";
import { synergyBoost } from "../chat/group-card.js";
import { contestWinner } from "../rules/grapple.js";
import { declareOpposed, rescueContest } from "../rules/sure-success.js";
import { SYSTEM_ID } from "../system-id.js";
import { rollQuickCheck } from "./check.js";
import { homeTurfSwap, recordCertainty } from "./opponent-facts.js";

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
 * @property {{label: string, value: number}[]} [modifiers] Added to their check when they help the side's roller.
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
 * @property {(state: object, side: ContestSide) => {skill?: string, attribute?: string, tags?: string[], reason?: string, label?: string}} check
 *   What a side rolls; `label` names it on the card in place of the skill.
 * @property {(state: object, side: ContestSide, actor: Actor, contest: {message: string, side: string, round: number}) => Promise<unknown>} [roll]
 *   Rolls a side's check itself, linked to the contest, instead of the skill check `check` names.
 * @property {(state: object, side: ContestSide) => string|null} roller The member who rolls for a side.
 * @property {(message: ChatMessage, state: object, summary: object) => Promise<object|null>} resolve
 *   Applies the outcome; returns the changes to the state, or null to leave it.
 * @property {(state: object) => string[]} [tags]
 * @property {(state: object) => boolean} [waiting] Holds the rolls back, as a stand off does between rounds.
 * @property {(state: object, user: User) => object[]} [controls] More buttons: `{action, label, icon, data}`.
 * @property {(state: object, user: User) => object[]} [afterControls] Buttons once the contest is over, such as a
 *   maneuver's final attack (module/actions/maneuvers.js). Each is pressed on the user's own client: `after` runs it.
 * @property {(message: ChatMessage, state: object, action: string, data: object) => Promise<unknown>} [after]
 * @property {string[]} [afterActions] Those of `actions` that may still run, on the GM's client, once it's over.
 * @property {Record<string, (message: ChatMessage, state: object, data: object, user: User) => Promise<object|null>>} [actions]
 *   What those buttons do, on the GM's client; each returns changes to the state.
 * @property {boolean} [cooperative] A side's other members help its roller with a cooperative check (p93), as those
 *   grappling one target together do (p359).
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
 * The check cards rolled for a contest's current round, the latest per side,
 * or per side and helper. They come after the contest card, so the search
 * walks back from the newest message and stops there.
 * @param {string} contestId
 * @param {number} round
 * @param {object} [options]
 * @param {boolean} [options.helpers=false] Helpers' cards, keyed "side|uuid", instead of the sides' own.
 * @param {{id: string, side: string}|null} [options.sweep] The sweep the contest is part of (M88): that side's card is
 *   the one rolled for the whole sweep, from whichever of its contests.
 * @returns {Map<string, ChatMessage>} By side key.
 */
function linkedCards(contestId, round, { helpers = false, sweep = null } = {}) {
	const cards = new Map();
	const messages = game.messages.contents;
	for (let index = messages.length - 1; index >= 0 && messages[index].id !== contestId; index--) {
		const link = cardState(messages[index])?.contest;
		const swept = Boolean(sweep?.id) && link?.sweep === sweep.id && link.side === sweep.side;
		if ((link?.message !== contestId && !swept) || (link.round ?? 1) !== round || Boolean(link.helper) !== helpers) continue;
		const key = helpers ? `${link.side}|${link.helper}` : link.side;
		if (!cards.has(key)) cards.set(key, messages[index]);
	}
	return cards;
}

/**
 * The members helping a side's roller (p93): its others still in, when the kind is cooperative.
 * @param {ContestKind} kind
 * @param {object} state
 * @param {ContestSide} side
 * @returns {ContestMember[]}
 */
function helpersOf(kind, state, side) {
	if (!kind?.cooperative) return [];
	const roller = kind.roller(state, side);
	return side.members.filter((member) => !member.out && member.uuid !== roller);
}

/**
 * Each side with its roll so far.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function sidesOf(message, state) {
	const cards = linkedCards(message.id, state.round ?? 1, { sweep: state.sweep ?? null });
	const sides = state.sides.map((side) => {
		const card = cards.get(side.key);
		const data = cardState(card);
		const outcome = data ? cardOutcome(data) : null;
		return {
			...side,
			card: card?.id ?? null,
			hidden: Boolean(data && data.mode !== "active"),
			outcome: outcome && {
				result: outcome.result, bonus: outcome.bonus, critical: outcome.critical, criticalFailure: outcome.criticalFailure,
				threat: outcome.threat, error: outcome.error, baseResult: outcome.baseResult, ruined: outcome.ruined,
				// The most the roller succeeds against anyway (All Over the World and its kin, p34).
				...(data.autoSucceed ? { autoSucceed: data.autoSucceed } : {}),
				// A result set to the other side's + 1 (Crusade, Master Thief, p33, p40; M108).
				...(data.declared && data.dc == null ? { declared: true } : {})
			}
		};
	});
	return declaredSides(sides);
}

/**
 * The sides once a result set to the other's + 1 is worked out (Crusade, Master Thief, p33, p40; M108), as a
 * conflict round's Long Con is (declareOpposed): with no error, threat or critical. Both setting theirs, neither does.
 * @param {object[]} sides From sidesOf.
 * @returns {object[]}
 */
function declaredSides(sides) {
	if (sides.length !== 2 || !sides.every((side) => side.outcome) || !sides.some((side) => side.outcome.declared)) return sides;
	const set = declareOpposed(Object.fromEntries(sides.map((side) => [side.key, side.outcome])));
	return set.declared ? sides.map((side) => ({ ...side, outcome: set.rolls[side.key], ...(side.key === set.declared ? { declared: true } : {}) })) : sides;
}

/**
 * The winner so far, once both sides have rolled.
 * @param {object} state
 * @param {object[]} sides From sidesOf.
 * @returns {{complete: boolean, winner: string|null, loser: string|null, critical: boolean, needsRollOff: boolean, margin: number,
 *   rescued?: boolean}}
 *   `margin`: how far the winner's result beat the loser's (0 when a ruined check lost it, or the loser won anyway).
 *   `rescued`: the side that rolled lower won anyway, at the lowest grade (All Over the World and its kin, p34).
 */
function summarize(state, sides) {
	const rolled = sides.filter((side) => side.outcome);
	const complete = rolled.length === sides.length && sides.length > 1;
	if (!complete) return { complete, winner: null, loser: null, critical: false, needsRollOff: false, margin: 0 };
	const result = rescueContest(contestWinner(rolled.map((side) => ({ id: side.key, ...side.outcome, rollOff: state.rollOffs?.[side.key] }))));
	const margin = result.winner && result.loser && !result.loser.ruined && !result.rescued
		? Math.max(0, (result.winner.result ?? 0) - (result.loser.result ?? 0)) : 0;
	return {
		complete, winner: result.winner?.id ?? null, loser: result.loser?.id ?? null, critical: result.critical, needsRollOff: result.needsRollOff, margin,
		...(result.rescued ? { rescued: true } : {})
	};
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
		else if (summary.winner) {
			const name = sides.find((side) => side.key === summary.winner)?.name;
			lines.push({ text: t(summary.rescued ? "spycraft.sureSuccess.contestRescued" : "spycraft.contest.leads", { name }), good: true });
		}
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
				check: check ? check.label ?? contestCheckLabel(check) : "",
				result: state.over ? "" : side.outcome ? (side.hidden ? t("spycraft.group.rolledHidden") : side.outcome.result) : t("spycraft.group.waiting"),
				rollOff: state.rollOffs?.[side.key]
			};
		}),
		lines
	});
}

/**
 * A side's check on the contest card: its skill, check and attribute. A kind that names a check and no attribute, such as a
 * mismatched chase's Maneuver check (p366), shows the attribute the roll starts on, its row's first (F-051).
 * @param {{skill: string, check?: string, attribute?: string}} check
 * @returns {string}
 */
function contestCheckLabel({ skill, check, attribute }) {
	const shown = attribute || (check ? findCheck(skill, check)?.attributes?.[0] : null);
	return check ? checkLabel(skill, check, shown) : skillLabel(skill, shown);
}

/**
 * Post a new contest card.
 * @param {object} state `kind`, `sides` and whatever the kind keeps.
 * @returns {Promise<ChatMessage>}
 */
export async function postContest(state) {
	return ChatMessage.implementation.create(await contestData(state));
}

/**
 * A new contest card's message data, as postContest posts it.
 * @param {object} state
 * @returns {Promise<object>}
 */
async function contestData(state) {
	const full = { round: 1, rollOffs: {}, lines: [], over: false, ...state };
	return cardData(null, await renderContest(null, full), { mode: "public", flags: { [FLAG]: full } });
}

/**
 * Post a sweep (M88): one contest card for each opponent, whose acting side rolls a single check for them all
 * (Quake Strike, p68; Fan Service, p205). Each opponent resists on their own card, and each card resolves as its own
 * contest. The acting side (a)'s roll, from any of the cards, links to the sweep, and every card reads it.
 * @param {{uuid: string, name: string}} self The acting side's member.
 * @param {{actor: Actor, token: TokenDocument}[]} opponents
 * @param {object} options
 * @param {object} options.state What every card's state keeps besides (its `kind`, a maneuver's key).
 * @param {string} options.name What the sweep is, for the cards' titles (the rule's name).
 * @param {number} options.combatRound
 * @param {object|null} [options.swap] The acting side's check in place of its skill's (impressSwap).
 * @param {(entry: {actor: Actor, token: TokenDocument}) => object[]} [options.modifiers] Each opponent's own.
 * @returns {Promise<ChatMessage[]>}
 */
export async function postSweep(self, opponents, { state, name, combatRound, swap = null, modifiers = () => [] }) {
	const sweep = { id: foundry.utils.randomID(), side: "a" };
	const names = opponents.map((entry) => entry.token.name);
	// One create for all the cards, in order.
	const data = await Promise.all(opponents.map((entry) => contestData({
		...state, round: 1, combatRound, sweep, sweepName: name, sweepNames: names,
		lines: [t("spycraft.sweeps.oneRoll", { count: names.length })],
		sides: [
			{ key: "a", name: self.name, members: [self], modifiers: [], ...(swap ? { swap } : {}) },
			{ key: "b", name: entry.token.name, members: [{ uuid: entry.actor.uuid, name: entry.token.name }], modifiers: modifiers(entry) }
		]
	})));
	return ChatMessage.implementation.createDocuments(data);
}

/**
 * A sweep card's title: the rule's name and the action's, when it's one (postSweep).
 * @param {object} state
 * @param {string} action The action's own title.
 * @returns {string|null} Null for a card that isn't one of a sweep's.
 */
export const sweepTitle = (state, action) => (state.sweepName ? t("spycraft.sweeps.title", { name: state.sweepName, maneuver: action }) : null);

/**
 * The other open contest cards of a sweep.
 * @param {string} id The sweep's.
 * @returns {ChatMessage[]}
 */
const sweepContests = (id) => openContests().filter((message) => contestState(message).sweep?.id === id);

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
 * Roll for a side from its contest card, as the side's roller (p98): the
 * kind's skill, attribute and tags with the side's own modifiers, as a check
 * card linked to the contest.
 * @param {ChatMessage} message
 * @param {string} sideKey
 */
async function rollFor(message, sideKey) {
	noteNoGm();
	const state = contestState(message);
	const kind = KINDS.get(state?.kind);
	const side = state?.sides.find((entry) => entry.key === sideKey);
	const actor = side && fromUuidSync(kind.roller(state, side));
	if (!actor) return warn("spycraft.check.gone");
	// A sweep's single roll is linked to the whole sweep (M88).
	const contest = { message: message.id, side: sideKey, round: state.round ?? 1, ...(state.sweep?.side === sideKey ? { sweep: state.sweep.id } : {}) };
	// A kind that rolls something besides a skill check, such as a Disarm's attack checks (module/actions/disarm.js).
	if (kind.roll) return kind.roll(state, side, actor, contest);
	const check = kind.check(state, side);
	// The other side's roller, whom the rules read as the check's target (Absolute Certainty, p32; M111).
	const other = state.sides.find((entry) => entry.key !== sideKey);
	const opponent = other ? fromUuidSync(kind.roller(state, other) ?? "") : null;
	// Local Hero may oppose their check with Networking on home turf (p209; M111).
	const swap = other ? await homeTurfSwap(actor, kind.check(state, other)?.skill) : null;
	await rollQuickCheck(actor, {
		// A kind may set fields of the roller's card, such as a squeeze's own error and threat ranges (p451).
		...check, ...(swap ?? {}), modifiers: [...(check.modifiers ?? []), ...(side.modifiers ?? [])], extra: { ...(check.extra ?? {}), contest }, opponent: opponent ?? null
	});
}

/**
 * Keep whom a contest's winner beat with a Resolve check, for Absolute Certainty (p32; M111): the skill their card was
 * rolled with, against the other side's roller.
 * @param {ContestKind} kind
 * @param {object} state
 * @param {object[]} sides From sidesOf.
 * @param {{winner: string|null, loser: string|null}} summary
 */
async function keepCertainty(kind, state, sides, summary) {
	const won = sides.find((side) => side.key === summary.winner);
	const lost = sides.find((side) => side.key === summary.loser);
	if (!won?.card || !lost) return;
	const skill = cardState(game.messages.get(won.card))?.skill ?? "";
	await recordCertainty(fromUuidSync(kind.roller(state, won) ?? ""), fromUuidSync(kind.roller(state, lost) ?? ""), skill);
}

/**
 * Roll a helper's cooperative check for a side (p93): the side's check, with the helper's own modifiers, against the
 * roller's result − 10 (at least 15), once the roller has rolled.
 * @param {ChatMessage} message
 * @param {string} sideKey
 * @param {string} uuid The helper.
 */
async function rollHelp(message, sideKey, uuid) {
	const state = contestState(message);
	const kind = KINDS.get(state?.kind);
	const side = state?.sides.find((entry) => entry.key === sideKey);
	const member = side && helpersOf(kind, state, side).find((entry) => entry.uuid === uuid);
	const actor = member && fromUuidSync(uuid);
	if (!actor) return warn("spycraft.check.gone");
	const leader = sidesOf(message, state).find((entry) => entry.key === sideKey)?.outcome;
	if (!leader) return warn("spycraft.contest.leaderFirst");
	const check = kind.check(state, side);
	await rollQuickCheck(actor, {
		...check,
		modifiers: [...(check.modifiers ?? []), ...(member.modifiers ?? [])],
		dc: sideHelp({ leaderResult: leader.baseResult ?? leader.result, helpers: [] }).helperDc,
		extra: { contest: { message: message.id, side: sideKey, round: state.round ?? 1, helper: uuid } }
	});
}

/**
 * Pass each cooperating side's help to its roller's card (p93), if it has changed. Active GM's client.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function syncHelp(message, state) {
	const kind = KINDS.get(state.kind);
	if (!kind?.cooperative) return;
	const round = state.round ?? 1;
	const leaders = linkedCards(message.id, round);
	const helpers = linkedCards(message.id, round, { helpers: true });
	const updates = [];
	for (const side of state.sides) {
		const card = leaders.get(side.key);
		const data = cardState(card);
		if (!data) continue;
		const rolled = helpersOf(kind, state, side).map((member) => cardState(helpers.get(`${side.key}|${member.uuid}`))).filter(Boolean).map(cardOutcome);
		if (!rolled.length && !data.cooperative) continue;
		// The leader's Student boost adds to the synergy their helpers give (p27), as in a conflict.
		const help = sideHelp({ leaderResult: cardOutcome(data).baseResult, helpers: rolled, boost: synergyBoost(data.actor) });
		const current = data.cooperative;
		if (current?.synergy === help.synergy && current?.unnamed === help.unnamed && current?.ruined === help.ruined) continue;
		const update = await checkCardUpdate(card, { type: "cooperative", cooperative: { synergy: help.synergy, unnamed: help.unnamed, ruined: help.ruined } });
		if (update) updates.push(update);
	}
	if (updates.length) await ChatMessage.implementation.updateDocuments(updates);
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
	if (change) {
		await keepCertainty(kind, state, sides, summary).catch((error) => console.error(error));
		await updateContest(message, { rollOffs: {}, ...change });
	}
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
	const kind = KINDS.get(state?.kind);
	const run = kind?.actions?.[action];
	if (!run || (state.over && !kind.afterActions?.includes(action))) return false;
	const change = await run(message, state, data ?? {}, user);
	if (change) await updateContest(message, change);
	return Boolean(change);
}

/**
 * Run a kind's action: here for the GM, or by asking the GM.
 * @param {ChatMessage} message
 * @param {string} action
 * @param {object} data
 * @returns {Promise<boolean>}
 */
export async function runAction(message, action, data) {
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
	if (!kind) return;
	if (state.over) {
		const after = kind.afterControls?.(state, game.user) ?? [];
		if (after.length) {
			appendControls(html, after, "contestAction", (button) => {
				const current = game.messages.get(message.id) ?? message;
				return kind.after?.(current, contestState(current), button.dataset.contestAction, { ...button.dataset });
			});
		}
		return;
	}
	const sides = sidesOf(message, state);
	const controls = [];
	// A kind may hold the rolls back, as a stand off does until the round starts.
	const waiting = Boolean(kind.waiting?.(state));
	const helped = linkedCards(message.id, state.round ?? 1, { helpers: true });
	for (const side of waiting ? [] : sides) {
		// Once the side's roller has rolled, those helping them may (p93).
		if (side.outcome) {
			for (const member of helpersOf(kind, state, side)) {
				if (helped.has(`${side.key}|${member.uuid}`) || !fromUuidSync(member.uuid)?.isOwner) continue;
				controls.push({
					action: "help", data: { side: side.key, uuid: member.uuid }, icon: "fa-solid fa-handshake-angle",
					label: t("spycraft.contest.help", { name: member.name })
				});
			}
			continue;
		}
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
		if (action === "help") return rollHelp(current, button.dataset.side, button.dataset.uuid);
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
		await syncHelp(message, contestState(message));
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
 * What a contest card still waits on, for the combat window's waiting list (M152): whether it's still going, the names
 * of the sides' rollers who haven't rolled this round, and whether one of them is this user's to roll.
 * @param {ChatMessage} message
 * @returns {{pending: boolean, who: string[], mine: boolean, title: string}|null} Null for a message that isn't one.
 */
export function contestWaiting(message) {
	const state = contestState(message);
	if (!state) return null;
	const kind = KINDS.get(state.kind);
	const title = kind?.title(state) ?? "";
	if (state.over) return { pending: false, who: [], mine: false, title };
	const held = Boolean(kind?.waiting?.(state));
	const unrolled = held ? [] : sidesOf(message, state).filter((side) => !side.outcome);
	const rollers = unrolled.map((side) => fromUuidSync(kind?.roller(state, side) ?? "") ?? null);
	return {
		pending: true,
		who: unrolled.map((side, index) => rollers[index]?.name ?? side.name),
		mine: rollers.some((actor) => Boolean(actor?.isOwner) && !game.user.isGM),
		title
	};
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
	const onCheck = (message) => {
		const link = cardState(message)?.contest;
		scheduleSync(link?.message);
		// A sweep's single roll changes every card of it (M88).
		if (link?.sweep && game.user === game.users.activeGM) for (const other of sweepContests(link.sweep)) scheduleSync(other.id);
	};
	Hooks.on("createChatMessage", onCheck);
	Hooks.on("updateChatMessage", onCheck);
	Hooks.on("deleteChatMessage", onCheck);
}
