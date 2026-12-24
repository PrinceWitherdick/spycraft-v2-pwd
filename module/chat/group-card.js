import { spendGcDice } from "../actions/action-dice.js";
import { askNumber, bonusAndRanks, chooseOption, givesCrossCheck, previewCheck, rollKnowledgeCheck, rollSkillCheck } from "../actions/check.js";
import { postResult, sceneEpoch } from "../actions/check-results.js";
import { keyOf } from "../actions/hazards.js";
import { inSight, readsMap } from "../actions/map-reading.js";
import { actorToken, sceneCharacters } from "../actions/scene.js";
import { cardOutcome, resultTier } from "../rules/check-card.js";
import { inField } from "../rules/expertise.js";
import { checkLabel, signed, t, warn } from "../i18n.js";
import { KNOWLEDGE_SKILL } from "../rules/knowledge.js";
import { innuendoReadings, keptInnuendo, keptOutcome } from "../rules/talk.js";
import {
	GROUP_MODE_RULES,
	mayRoll,
	participantDc,
	summarizeCooperative,
	summarizeDirected,
	summarizeOpposed
} from "../rules/group-checks.js";
import { askOrRun } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, flaggedMessages, postCard, postNote, renderCard, toneLine } from "./cards.js";
import { cardState, checkCardUpdate, linkedCheckCards, privateCard, watchLinkedChecks } from "./check-card.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * Group checks (p93–94): a GM posts a card naming who takes part and how;
 * each participant rolls an ordinary check card linked to it; and the active
 * GM's client keeps the group card's summary current as those cards change.
 * For a cooperative check it also passes the helpers' total to the leader's
 * card.
 */

/** Flag holding the group card's state. */
const FLAG = "group";

/** Innuendo exchanges whose report this client has posted. */
const REPORTING = new Set();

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
 * Whether a participant's own bonus may stand in for the team's (standsIn), or the GC has put the check in their field.
 * @param {{actor: string, skill: string}} entry
 * @param {object} state The group card's.
 * @returns {boolean}
 */
const standInOf = (entry, state) => standsIn(fromUuidSync(entry.actor ?? ""), entry.skill) === true || (state.inField ?? []).includes(entry.actor);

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
		// Secret and passive rolls stay the GC's business (p91), and so do rolls whispered to them, and a kept Innuendo result.
		const result = cardData
			? { kept: false, hidden: Boolean(cardData.mode !== "active" || privateCard(card)), outcome: cardOutcome(cardData) }
			: keptFields(entry, state);
		return {
			id: entry.actor,
			name: entry.name,
			role: entry.role,
			skill: entry.skill,
			check: entry.check,
			attribute: entry.attribute,
			bonus: entry.bonus,
			ranks: entry.ranks,
			// Their own bonus may stand in for the team's with this skill (Interpreter, Trust Me…, p75, p83), or with their
			// field's (Brain Trust, p87; M98).
			// A focus key skill's is the GC's call, which the card's button records (F-248).
			standIn: standInOf(entry, state),
			// The focus their card was rolled with, for a focus skill (Brain Trust's directed check, p87; M98).
			focus: cardData?.focus ?? "",
			rollOff: state.rollOffs?.[entry.actor],
			...result,
			tier: result.outcome ? resultTier(result.outcome) : null
		};
	});
	if (state.gcSide) participants.push(gcParticipant(state));
	return { participants, cards };
}

/**
 * Whether a participant's own bonus may stand in for a team check's (p93): a skill their rules name (Interpreter, Trust
 * Me…, p75, p83), or one of their field of expertise under Brain Trust (p87; M98). A team check names no focus, so a
 * focus key skill or the Profession focus may count: that's the GC's call (undefined), made with the card's button (F-248).
 * @param {Actor|null} actor
 * @param {string} skill
 * @returns {boolean|undefined}
 */
function standsIn(actor, skill) {
	const effects = actor?.system?.featEffects ?? {};
	if ((effects.teamStandIn ?? []).includes(skill)) return true;
	if (!effects.brainTrust) return false;
	const field = inField(effects.expertField ?? [], { skill, focus: undefined });
	return field === undefined ? undefined : field === true;
}

/**
 * Brain Trust's tutor's bonus, which those they direct may use in place of the synergy (p87; M98): the bonus their card
 * rolled with, when the check was in their field. Null otherwise.
 * @param {object} tutor A participant.
 * @returns {number|null}
 */
function brainTrustBonus(tutor) {
	const effects = fromUuidSync(tutor?.id ?? "")?.system?.featEffects ?? {};
	if (!effects.brainTrust || !Number.isFinite(tutor?.outcome?.bonus)) return null;
	return inField(effects.expertField ?? [], { skill: tutor.skill, focus: tutor.focus ?? "" }) === true ? tutor.outcome.bonus : null;
}

/**
 * A participant's Innuendo result kept from earlier, which stands in for a roll and stays the GC's business (p161).
 * @param {object} entry A participant in the card's state.
 * @param {object} state The card's state.
 * @returns {{kept: boolean, hidden: boolean, outcome: object|null}}
 */
function keptFields(entry, state) {
	const kept = state.kept?.[keyOf(entry.actor)] ?? null;
	return { kept: Boolean(kept), hidden: Boolean(kept), outcome: kept ? keptOutcome(kept, state.dc) : null };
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
			// The GC ruled the check in a Brain Trust Virtuoso's field (p87; F-248).
			const ruled = participants.filter((p) => (state.inField ?? []).includes(p.id));
			if (ruled.length) line(t("spycraft.group.inFieldRuled", { names: names(ruled) }));
			// A Pointman's Lead named the roller (p42; M138).
			if (state.roller && rollers.some((p) => p.id === state.roller)) line(t("spycraft.group.teamRoller.lead", { names: names(rollers), by: state.rollerBy ?? "" }));
			else line(t(`spycraft.group.teamRoller.${state.need}`, { names: names(rollers) || "—" }));
		}
	},
	cooperative: {
		summarize: (state, participants) => summarizeCooperative({
			participants: withSynergyBoosts(participants), dc: state.dc, cooperative: state.cooperative, leaderChaMod: state.leaderChaMod,
			size: state.itemSize ?? null
		}),
		lines({ summary, line }) {
			if (summary.helperDc != null) line(t("spycraft.group.helperDc", { dc: summary.helperDc }));
			line(t("spycraft.group.helpTotal", { synergy: signed(summary.synergy), criticals: signed(summary.unnamed) }));
			if (summary.maxHelpers != null && Number.isFinite(summary.maxHelpers)) line(t("spycraft.group.maxHelpers", { max: summary.maxHelpers }));
			if (summary.tooSmall) line(t("spycraft.group.itemSize.noHelpers"), "bad");
			else if (summary.tooMany) line(t("spycraft.group.tooManyHelpers"), "bad");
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
	},
	// What each character made of the message is the GC's to know: the card says only that it's settled (p160–161).
	innuendo: {
		summarize: (_state, participants) => innuendoReadings(participants.map((p) => ({ id: p.id, role: p.role, tier: p.tier }))),
		lines({ state, summary, line }) {
			if (state.grade) line(t("spycraft.talk.innuendo.message", { grade: t(`spycraft.dcTables.innuendo.groups.message.rows.${state.grade}`), time: t(`spycraft.dcTables.innuendo.times.${state.grade}`) }));
			if (state.error) line(t("spycraft.talk.innuendo.error", { error: signed(state.error) }));
			line(t(summary.complete ? "spycraft.talk.innuendo.settled" : "spycraft.talk.innuendo.secret"));
		}
	}
};

/**
 * The GC's report of an Innuendo exchange once everyone has rolled (p160–161): who understood, who only noticed,
 * who missed it, how a garbled message came out, and who keeps their result.
 * @param {object} state
 * @param {object[]} participants
 * @param {ReturnType<typeof innuendoReadings>} summary
 * @returns {string[]}
 */
function innuendoReport(state, participants, summary) {
	const name = (id) => participants.find((p) => p.id === id)?.name ?? "";
	const sender = participants.find((p) => p.role === "sender");
	const lines = [t(`spycraft.talk.innuendo.sent.${summary.sent ? "yes" : "no"}`, { name: sender?.name ?? "" })];
	for (const { id, reading } of summary.readings) lines.push(t(`spycraft.talk.innuendo.readings.${reading}`, { name: name(id) }));
	if (summary.garble) lines.push(t(`spycraft.talk.garble.${summary.garble}`));
	for (const p of participants.filter((entry) => !entry.kept && ["threat", "criticalSuccess"].includes(entry.tier))) {
		lines.push(t(`spycraft.talk.innuendo.keeps.${p.tier}`, { name: p.name, result: p.outcome.result }));
	}
	return lines;
}

/**
 * Those in an Innuendo exchange who rolled, with their results, for the results they keep (p161).
 * @param {object[]} participants participantsOf's.
 * @returns {{id: string, tier: string, result: number, bonus: number}[]}
 */
const innuendoTakers = (participants) => participants.filter((p) => p.outcome && !p.kept)
	.map((p) => ({ id: p.id, tier: p.tier, result: p.outcome.result, bonus: p.outcome.bonus }));

/**
 * The earlier Innuendo exchanges this scene, for the results their takers keep (p161). Each card keeps its takers as
 * they roll (syncGroup); one from before it did reads its rolls.
 * @param {string} [except] A group card to leave out.
 * @returns {import("../rules/talk.js").EarlierInnuendo[]}
 */
function earlierInnuendos(except = "") {
	const scene = sceneEpoch();
	const ofScene = (message) => message.id !== except && groupState(message)?.mode === "innuendo" && groupState(message).scene === scene;
	return flaggedMessages(FLAG).filter(ofScene).map((message) => {
		const state = groupState(message);
		return { at: state.at ?? 0, scene: state.scene ?? null, takers: state.takers ?? innuendoTakers(participantsOf(message).participants) };
	});
}

/**
 * The results the takers of a new Innuendo exchange keep from earlier ones (p161), by actor UUID.
 * @param {string[]} ids Everyone in it.
 * @param {string} [except] The exchange's own card, once posted.
 * @returns {Record<string, {result: number, bonus: number, lasts: string}>} By keyOf(uuid), as flag keys may hold no dots.
 */
function keptResults(ids, except = "") {
	const earlier = earlierInnuendos(except);
	const now = { at: game.time.worldTime, scene: sceneEpoch(), others: ids };
	return Object.fromEntries(ids.map((id) => [keyOf(id), keptInnuendo(id, earlier, now)]).filter(([, kept]) => kept));
}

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
			result: p.outcome ? (p.kept ? t("spycraft.talk.innuendo.kept") : p.hidden ? t("spycraft.group.rolledHidden") : p.outcome.result) : t("spycraft.group.waiting"),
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
	// An Innuendo exchange notes when and where it began, and the results its takers keep from earlier ones (p161).
	if (state.mode === "innuendo") {
		state = { ...state, at: game.time.worldTime, scene: sceneEpoch(), kept: keptResults(state.participants.map((entry) => entry.actor)), takers: [] };
	}
	// Who may stand in for the team is known from the start, so the first card names the right roller (F-235).
	const participants = state.participants.map((entry) => {
		const kept = keptFields(entry, state);
		return { ...entry, id: entry.actor, standIn: standInOf(entry, state), ...kept, tier: kept.outcome ? resultTier(kept.outcome) : null };
	});
	if (state.gcSide) participants.push(gcParticipant(state));
	const message = await postCard(null, await renderGroupCard(state, participants), { mode: "public", flags: { [FLAG]: state } });
	// When every taker kept a result, nobody rolls, so the exchange is settled as it posts.
	if (state.mode === "innuendo" && participants.every((p) => p.kept)) await syncGroup(message);
	return message;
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
	let state = { ...groupState(message), ...change };
	const { participants, cards } = participantsOf(message, state);
	const summary = summarize(state, participants);
	// An Innuendo exchange keeps its takers' results, so later exchanges needn't read its rolls (earlierInnuendos).
	if (state.mode === "innuendo") {
		const takers = innuendoTakers(participants);
		if (!deepEquals(takers, state.takers ?? null)) {
			change = { ...change, takers };
			state = { ...state, takers };
		}
	}
	// A settled Innuendo exchange is reported to the GC alone, once (p160–161).
	if (state.mode === "innuendo" && summary?.complete && !state.reported && !REPORTING.has(message.id)) {
		// Two card changes close together could both find it unreported before the flag is saved.
		REPORTING.add(message.id);
		change = { ...change, reported: true };
		state = { ...state, reported: true };
		await postResult(null, t("spycraft.talk.innuendo.reportTitle"), innuendoReport(state, participants, summary), [], { mode: "gm" });
	}
	// A directed check's success teaches those who watched, once, and again if a threat becomes a critical (p94).
	if (state.mode === "directed") {
		const taught = await settleDirected(state, participants, summary);
		if (taught) {
			change = { ...change, taught };
			state = { ...state, taught };
		}
	}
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
 * Teach a directed check's watchers once the tutor's result is in (p94): the tier it was settled at, or null when
 * nothing new happened. Teaching runs again only if a threat turned into a critical success.
 * @param {object} state
 * @param {object[]} participants
 * @param {object|null} summary
 * @returns {Promise<string|null>}
 */
async function settleDirected(state, participants, summary) {
	const tutor = participants.find((p) => p.role === "tutor");
	const tier = tutor?.tier ?? null;
	if (!tier || tier === state.taught || (state.taught && tier !== "criticalSuccess")) return null;
	if (["success", "threat", "criticalSuccess"].includes(tier)) {
		const { teachWatchers } = await import("../actions/directed.js");
		await teachWatchers({
			skill: tutor.skill, check: tutor.check, ranks: tutor.ranks ?? 0, critical: tier === "criticalSuccess",
			tutor: { name: tutor.name, bonus: brainTrustBonus(tutor) },
			watchers: (summary?.watchers ?? []).filter((w) => w.benefits).map((w) => ({ id: w.id, bonus: w.bonus }))
		});
	}
	return tier;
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
	// A task-based Knowledge check, which may be any kind of group check (p101): the group sets what it's for and its DC.
	if (participant.skill === KNOWLEDGE_SKILL) {
		await rollKnowledgeCheck(actor, {
			kind: participant.check,
			dc: participantDc(state, participant, participants),
			group: { message: message.id, role: participant.role, ...(state.error ? { error: state.error } : {}) }
		});
		return;
	}
	// A helper with Ambush Basics gives the leader's Tactics/Ambush check the CrossCheck tag too (p195).
	const crossCheck = participant.role === "leader" && participants
		.some((p) => p.role === "helper" && givesCrossCheck(fromUuidSync(p.id), participant.skill, participant.check ?? ""));
	await rollSkillCheck(actor, participant.skill, {
		check: participant.check ?? "",
		attribute: participant.attribute,
		dc: participantDc(state, participant, participants),
		// Innuendo's takers share the table's error range as well as its DC (p160).
		group: { message: message.id, role: participant.role, ...(state.error ? { error: state.error } : {}), ...(crossCheck ? { crossCheck } : {}) },
		// Sending an Innuendo message adds the Hands-On tag; receiving it doesn't (p160; M116).
		...(participant.role === "sender" ? { extraTags: ["HDO"] } : {})
	});
}

/**
 * The GC spends an action die to have an NPC with line of sight to the sender make an Innuendo check too (p160): it
 * notices and understands the message with a success.
 * @param {ChatMessage} message
 */
async function addEavesdropper(message) {
	const state = groupState(message);
	const sender = fromUuidSync(state.participants.find((entry) => entry.role === "sender")?.actor ?? "");
	const senderToken = actorToken(sender);
	const taking = new Set(state.participants.map((entry) => entry.actor));
	// With walls read for sight, only an NPC who can see the sender (module/actions/map-reading.js).
	const sees = (token) => !readsMap("sight") || !senderToken || inSight(senderToken, token);
	const npcs = sceneCharacters((token) => token.actor?.type === "npc" && !taking.has(token.actor.uuid) && sees(token));
	if (!npcs.length) return warn("spycraft.talk.innuendo.noEavesdropper");
	const choice = await chooseOption({
		title: t("spycraft.talk.innuendo.eavesdrop"),
		label: t("spycraft.talk.innuendo.eavesdropper"),
		hint: t("spycraft.talk.innuendo.eavesdropHint"),
		options: npcs.map((token) => ({ value: token.actor.uuid, label: token.name }))
	});
	const actor = choice ? fromUuidSync(choice) : null;
	if (!actor) return;
	if (!(await spendGcDice(1))) return;
	const entry = { actor: actor.uuid, name: actorToken(actor)?.name ?? actor.name, role: "eavesdropper", ...GROUP_MODE_RULES.innuendo.check };
	const kept = keptResults([...taking, actor.uuid], message.id)[keyOf(actor.uuid)];
	await syncGroup(message, {
		participants: [...state.participants, { ...entry, ...bonusAndRanks(previewCheck(actor, entry.skill, entry.check, entry.attribute)) }],
		...(kept ? { kept: { ...(state.kept ?? {}), [keyOf(actor.uuid)]: kept } } : {})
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
	// A team check names no focus, so whether it's in a Brain Trust Virtuoso's focus key skill or Profession field is the
	// GC's to say, before anyone rolls (p87; F-248).
	if (game.user.isGM && state.mode === "team" && !participants.some((p) => p.outcome)) {
		for (const participant of participants) {
			if ((state.inField ?? []).includes(participant.id) || standsIn(fromUuidSync(participant.id ?? ""), participant.skill) !== undefined) continue;
			controls.push({ action: "inField", data: { actor: participant.id }, icon: "fa-solid fa-graduation-cap", label: t("spycraft.group.inField", { name: participant.name }) });
		}
	}
	// A directed check's error lets the GC spend dice for −1 a die with identical checks this scene, once (p94).
	if (game.user.isGM && state.mode === "directed" && ["error", "criticalFailure"].includes(state.taught) && !state.punished) {
		controls.push({ action: "punish", icon: "fa-solid fa-dice", label: t("spycraft.group.directedPunish") });
	}
	// Until it's settled, the GC may pay for an NPC to catch an Innuendo message (p160).
	if (game.user.isGM && state.mode === "innuendo" && !state.reported) {
		controls.push({ action: "eavesdrop", icon: "fa-solid fa-user-secret", label: t("spycraft.talk.innuendo.eavesdrop") });
	}
	if (!controls.length) return;
	appendControls(html, controls, "groupAction", (button) => {
		if (button.dataset.groupAction === "roll") return rollFor(message, button.dataset.actor);
		if (button.dataset.groupAction === "gc") return rollGcSide(message);
		if (button.dataset.groupAction === "eavesdrop") return addEavesdropper(message);
		if (button.dataset.groupAction === "punish") return punishDirected(message);
		if (button.dataset.groupAction === "inField") return syncGroup(message, { inField: [...(groupState(message).inField ?? []), button.dataset.actor] });
		return rollOff(message);
	});
}

/**
 * The GC's spend on a directed check's error (p94): how many dice, then the penalty on the tutor and watchers.
 * @param {ChatMessage} message
 */
async function punishDirected(message) {
	const state = groupState(message);
	const tutor = state?.participants.find((p) => p.role === "tutor");
	if (!tutor) return;
	const dice = await askNumber({ title: t("spycraft.group.directedPunish"), label: t("spycraft.group.directedPunishDice"), value: 1, min: 1 });
	if (!dice) return;
	const { punishError } = await import("../actions/directed.js");
	await punishError({ skill: tutor.skill, check: tutor.check, ids: state.participants.map((p) => p.actor) }, dice);
	await message.update({ [`flags.${SYSTEM_ID}.${FLAG}.punished`]: true });
}

/**
 * The team checks still waiting for their roll, newest first, whose roller a Pointman's Lead may choose (p42; M138).
 * @returns {{message: ChatMessage, participants: {id: string, name: string}[]}[]}
 */
export function openTeamChecks() {
	return flaggedMessages(FLAG).filter((message) => {
		const state = groupState(message);
		return state?.mode === "team" && !state.roller && !participantsOf(message).participants.some((p) => p.outcome);
	}).reverse().map((message) => ({ message, participants: groupState(message).participants.map((p) => ({ id: p.actor, name: p.name })) }));
}

/** GM query naming a team check's roller. */
const ROLLER_QUERY = `${SYSTEM_ID}.teamRoller`;

/**
 * Name the participant who rolls a team check (Lead, p42; M138), on the GM's client.
 * @param {string} messageId
 * @param {string} actorUuid
 * @param {string} by Who chose them.
 * @returns {Promise<boolean>}
 */
export async function chooseTeamRoller(messageId, actorUuid, by) {
	return Boolean(await askOrRun(ROLLER_QUERY, onRollerQuery, { messageId, actor: actorUuid, by }));
}

/**
 * @param {{messageId: string, actor: string, by: string}} data
 * @returns {Promise<boolean>}
 */
async function onRollerQuery({ messageId, actor, by }) {
	const message = game.messages.get(messageId);
	const state = groupState(message);
	if (state?.mode !== "team" || state.roller || !state.participants.some((p) => p.actor === actor)) return false;
	if (participantsOf(message).participants.some((p) => p.outcome)) return false;
	await syncGroup(message, { roller: actor, rollerBy: String(by ?? "") });
	return true;
}

/** Called during init. */
export function registerGroupCard() {
	CONFIG.queries[ROLLER_QUERY] = onRollerQuery;
	Hooks.on("renderChatMessageHTML", activateGroupCard);
	watchLinkedChecks("group", syncGroup);
}
