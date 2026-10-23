import { rollSkillCheck } from "../actions/check.js";
import { cardOutcome } from "../rules/check-card.js";
import { checkLabel, signed, t, warn } from "../i18n.js";
import {
	mayRoll,
	participantDc,
	summarizeCooperative,
	summarizeDirected,
	summarizeOpposed
} from "../rules/group-checks.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, postCard, postNote, renderCard, toneLine } from "./cards.js";
import { cardState, checkCardUpdate, linkedCheckCards, privateCard, watchLinkedChecks } from "./check-card.js";

/**
 * Group checks (p93–94): a GM posts a card naming who takes part and how;
 * each participant rolls an ordinary check card linked to it; and the active
 * GM's client keeps the group card's summary current as those cards change.
 * For a cooperative check it also passes the helpers' total to the leader's
 * card.
 */

/** Flag holding the group card's state. */
const FLAG = "group";

/** Id standing for the GC's side in an opposed check. */
const GC_SIDE = "gc";

/**
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
const groupState = (message) => flagState(message, FLAG);

/**
 * The GC's side of an opposed check, as a participant.
 * @param {object} state The group card's state.
 * @returns {object}
 */
function gcParticipant(state) {
	const { label, bonus, result } = state.gcSide;
	return {
		id: GC_SIDE,
		name: label,
		role: "side",
		bonus,
		rollOff: state.rollOffs?.[GC_SIDE],
		hidden: false,
		outcome: result == null ? null : { result, bonus }
	};
}

/**
 * The participants with their rolls, in the shape module/rules/group-checks.js expects.
 * @param {ChatMessage} message The group card.
 * @param {object} [state]      The card's state, if it's about to change.
 * @returns {{participants: object[], cards: Map<string, ChatMessage>}}
 */
function participantsOf(message, state = groupState(message)) {
	const cards = linkedCheckCards(message.id, "group");
	const participants = state.participants.map((entry) => {
		const card = cards.get(entry.actor);
		const cardData = cardState(card);
		const outcome = cardData ? cardOutcome(cardData) : null;
		return {
			id: entry.actor,
			name: entry.name,
			role: entry.role,
			skill: entry.skill,
			check: entry.check,
			attribute: entry.attribute,
			bonus: entry.bonus,
			ranks: entry.ranks,
			// Their own bonus may stand in for the team's with this skill (Interpreter, Trust Me…, p75, p83).
			standIn: (fromUuidSync(entry.actor ?? "")?.system?.featEffects?.teamStandIn ?? []).includes(entry.skill),
			rollOff: state.rollOffs?.[entry.actor],
			// Secret and passive rolls stay the GC's business (p91), and so do rolls whispered to them.
			hidden: Boolean(cardData && (cardData.mode !== "active" || privateCard(card))),
			outcome
		};
	});
	if (state.gcSide) participants.push(gcParticipant(state));
	return { participants, cards };
}

/** @param {object[]} list @returns {string} Their names, joined. */
const names = (list) => list.map((p) => p.name).join(", ");

/**
 * What each mode shows: its summary from module/rules/group-checks.js, and
 * the lines that summary puts on the card. `line(text, tone)` adds one;
 * `tone` is "good" or "bad" for a highlighted line.
 */
const MODE_VIEWS = {
	team: {
		summarize: () => null,
		lines({ state, participants, line }) {
			const ready = mayRoll({ ...state, participants });
			const rollers = participants.filter((p) => ready.has(p.id) || p.outcome);
			if (state.npcRule) line(t(`spycraft.group.npcRule.${state.npcRule}`));
			line(t(`spycraft.group.teamRoller.${state.need}`, { names: names(rollers) || "—" }));
		}
	},
	cooperative: {
		summarize: (state, participants) => summarizeCooperative({
			participants: withSynergyBoosts(participants), dc: state.dc, cooperative: state.cooperative, leaderChaMod: state.leaderChaMod
		}),
		lines({ summary, line }) {
			if (summary.helperDc != null) line(t("spycraft.group.helperDc", { dc: summary.helperDc }));
			line(t("spycraft.group.helpTotal", { synergy: signed(summary.synergy), criticals: signed(summary.unnamed) }));
			if (summary.maxHelpers != null && Number.isFinite(summary.maxHelpers)) line(t("spycraft.group.maxHelpers", { max: summary.maxHelpers }));
			if (summary.tooMany) line(t("spycraft.group.tooManyHelpers"), "bad");
			if (summary.ruined) line(t("spycraft.group.ruined"), "bad");
		}
	},
	opposed: {
		summarize: (state, participants) => summarizeOpposed(participants, { breakTies: state.breakTies }),
		lines({ summary, participants, line }) {
			const revealed = participants.every((p) => !p.hidden);
			if (!revealed) line(t("spycraft.group.hiddenResults"));
			else if (summary.needsRollOff) line(t("spycraft.group.needsRollOff"), "bad");
			else if (summary.winner) line(t("spycraft.group.winner", { name: participants.find((p) => p.id === summary.winner)?.name }), "good");
			else if (summary.complete) line(t("spycraft.group.tie", { names: names(summary.places[0]) }));
			if (revealed && summary.complete) line(t("spycraft.group.triumphWinnerOnly"));
		}
	},
	directed: {
		summarize: (_state, participants) => summarizeDirected(withSynergyBoosts(participants)),
		lines({ summary, line }) {
			// A Student who watches gains more (p27), shown beside their name.
			const benefiting = summary.watchers.filter((w) => w.benefits)
				.map((w) => ({ ...w, name: w.bonus !== summary.benefit ? `${w.name} (${signed(w.bonus)})` : w.name }));
			line(t("spycraft.group.directedWatchers", { names: names(benefiting) || "—", bonus: signed(summary.benefit) }));
			line(t("spycraft.group.directedSecretResult"));
		}
	}
};

/**
 * What a participant's rules add to each synergy bonus a cooperative or directed check gives them (Student, p27).
 * @param {string} uuid The participant's actor.
 * @returns {number}
 */
export function synergyBoost(uuid) {
	try {
		return Number(fromUuidSync(uuid ?? "")?.system?.featEffects?.synergyBoost) || 0;
	} catch {
		return 0;
	}
}

/**
 * Participants with what their rules add to synergy (synergyBoost), for the summaries (module/rules/group-checks.js).
 * @param {object[]} participants
 * @returns {object[]}
 */
const withSynergyBoosts = (participants) => participants.map((p) => ({ ...p, synergyBoost: synergyBoost(p.id) }));

/**
 * The summary for the group's mode.
 * @param {object} state
 * @param {object[]} participants
 */
function summarize(state, participants) {
	return MODE_VIEWS[state.mode]?.summarize(state, participants) ?? null;
}


/**
 * The group card's HTML.
 * @param {object} state
 * @param {object[]} participants
 * @param {object} [summary] The mode's summary, if it's already worked out.
 * @returns {Promise<string>}
 */
function renderGroupCard(state, participants, summary = summarize(state, participants)) {
	const lines = [];
	const line = (text, tone) => lines.push(toneLine(text, tone));
	MODE_VIEWS[state.mode]?.lines({ state, participants, summary, line });

	return renderCard("group-card", {
		title: t(`spycraft.group.modes.${state.mode}`),
		dc: state.dc,
		lines,
		participants: participants.map((p) => ({
			name: p.name,
			role: t(`spycraft.group.roles.${p.role}`),
			check: p.id === GC_SIDE ? "" : checkLabel(p.skill, p.check, p.attribute),
			bonus: state.mode === "team" ? signed(p.bonus) : "",
			result: p.outcome ? (p.hidden ? t("spycraft.group.rolledHidden") : p.outcome.result) : t("spycraft.group.waiting"),
			rollOff: p.rollOff
		}))
	});
}

/**
 * Post a group card. GM only.
 * @param {object} state
 * @returns {Promise<ChatMessage|null>}
 */
export async function postGroupCard(state) {
	if (!game.user.isGM) return null;
	const participants = state.participants.map((entry) => ({ ...entry, id: entry.actor, outcome: null }));
	if (state.gcSide) participants.push(gcParticipant(state));
	return postCard(null, await renderGroupCard(state, participants), { mode: "public", flags: { [FLAG]: state } });
}

/**
 * Bring a group card up to date with its rolls, and a cooperative leader's
 * card up to date with its helpers, in one update. Runs on the active GM's
 * client.
 * @param {ChatMessage} message The group card.
 * @param {object} [change] Changes to the card's state, saved in the same update.
 */
async function syncGroup(message, change = {}) {
	if (!groupState(message)) return;
	const state = { ...groupState(message), ...change };
	const { participants, cards } = participantsOf(message, state);
	const summary = summarize(state, participants);
	const content = await renderGroupCard(state, participants, summary);
	const updates = [];
	const group = Object.fromEntries(Object.entries(change).map(([key, value]) => [`flags.${SYSTEM_ID}.${FLAG}.${key}`, value]));
	if (content !== message.content) group.content = content;
	if (!foundry.utils.isEmpty(group)) updates.push({ _id: message.id, ...group });
	const leader = await leaderUpdate(state, participants, cards, summary);
	if (leader) updates.push(leader);
	if (updates.length) await ChatMessage.implementation.updateDocuments(updates);
}

/**
 * The update that passes a cooperative check's help to the leader's card,
 * if it has changed.
 * @param {object} state
 * @param {object[]} participants
 * @param {Map<string, ChatMessage>} cards
 * @param {object|null} summary
 * @returns {Promise<object|null>}
 */
async function leaderUpdate(state, participants, cards, summary) {
	if (state.mode !== "cooperative") return null;
	const leader = participants.find((p) => p.role === "leader");
	const leaderCard = leader && cards.get(leader.id);
	if (!leaderCard) return null;
	const { synergy, unnamed, ruined } = summary;
	const current = cardState(leaderCard).cooperative;
	if (current?.synergy === synergy && current?.unnamed === unnamed && current?.ruined === ruined) return null;
	return checkCardUpdate(leaderCard, { type: "cooperative", cooperative: { synergy, unnamed, ruined } });
}

/**
 * Roll a participant's check from the group card.
 * @param {ChatMessage} message
 * @param {string} actorUuid
 */
async function rollFor(message, actorUuid) {
	const state = groupState(message);
	const { participants } = participantsOf(message);
	const participant = participants.find((p) => p.id === actorUuid);
	const actor = fromUuidSync(actorUuid);
	if (!participant || !actor) return warn("spycraft.check.gone");
	if (!mayRoll({ ...state, participants }).has(actorUuid)) return warn("spycraft.group.notYourTurn");
	await rollSkillCheck(actor, participant.skill, {
		check: participant.check ?? "",
		attribute: participant.attribute,
		dc: participantDc(state, participant, participants),
		group: { message: message.id, role: participant.role }
	});
}

/**
 * The GC's side of an opposed check: a d20 plus the bonus the GM gave it.
 * @param {ChatMessage} message
 */
async function rollGcSide(message) {
	const state = groupState(message);
	const roll = await new Roll(`1d20 + ${state.gcSide.bonus}`).evaluate();
	await postNote(null, t("spycraft.group.gcRolled", { name: state.gcSide.label, total: roll.total }), { rolls: [roll], mode: "gm" });
	await syncGroup(message, { gcSide: { ...state.gcSide, result: roll.total } });
}

/**
 * Break a tie that bonuses couldn't: each tied side rolls a d20 (p93).
 * @param {ChatMessage} message
 */
async function rollOff(message) {
	const state = groupState(message);
	const { participants } = participantsOf(message);
	const summary = summarizeOpposed(participants, { breakTies: state.breakTies });
	const rollOffs = { ...(state.rollOffs ?? {}) };
	const results = [];
	for (const side of summary.places[0] ?? []) {
		const roll = await new Roll("1d20").evaluate();
		rollOffs[side.id] = roll.total;
		results.push(`${side.name} ${roll.total}`);
	}
	await postNote(null, t("spycraft.group.rolledOff", { results: results.join(", ") }), { mode: "public" });
	await syncGroup(message, { rollOffs });
}

/**
 * Add this user's buttons to a rendered group card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateGroupCard(message, html) {
	const state = groupState(message);
	if (!state) return;
	const { participants } = participantsOf(message);
	const ready = mayRoll({ ...state, participants });
	const controls = [];
	for (const participant of participants) {
		if (participant.id === GC_SIDE || !ready.has(participant.id)) continue;
		if (!fromUuidSync(participant.id)?.isOwner) continue;
		controls.push({ action: "roll", data: { actor: participant.id }, icon: "fa-solid fa-dice-d20", label: t("spycraft.group.rollFor", { name: participant.name }) });
	}
	if (game.user.isGM && ready.has(GC_SIDE)) {
		controls.push({ action: "gc", icon: "fa-solid fa-dice-d20", label: t("spycraft.group.rollFor", { name: state.gcSide.label }) });
	}
	if (game.user.isGM && state.mode === "opposed" && summarizeOpposed(participants, { breakTies: state.breakTies }).needsRollOff) {
		controls.push({ action: "rollOff", icon: "fa-solid fa-scale-balanced", label: t("spycraft.group.rollOff") });
	}
	if (!controls.length) return;
	appendControls(html, controls, "groupAction", (button) => {
		if (button.dataset.groupAction === "roll") return rollFor(message, button.dataset.actor);
		if (button.dataset.groupAction === "gc") return rollGcSide(message);
		return rollOff(message);
	});
}

/** Called during init. */
export function registerGroupCard() {
	Hooks.on("renderChatMessageHTML", activateGroupCard);
	watchLinkedChecks("group", syncGroup);
}
