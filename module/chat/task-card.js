import { activeAgents } from "../actions/action-dice.js";
import { activeCampaign } from "../actions/campaign.js";
import { checkGroups, formDialog, parseCheck, rollSkillCheck } from "../actions/check.js";
import { applyDamage } from "../actions/damage.js";
import { checkLabel, t, warn } from "../i18n.js";
import { complexChallenges } from "../rules/campaign-qualities.js";
import { cardOutcome } from "../rules/check-card.js";
import { CHALLENGES, ERROR_RISES, challengeDelta, pressureStress, subplotChallenge, taskProgress } from "../rules/complex-tasks.js";
import { subplotProgress } from "../rules/subplots.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, postCard, renderCard, toneLine } from "./cards.js";
import { cardState, cardsLinkedTo, watchLinkedChecks } from "./check-card.js";

/**
 * Complex Tasks (p101–102) as a chat card: the GC posts one for a character,
 * naming the check, its DC, the Challenges it needs and whether it's under
 * pressure. The character rolls each Challenge (and, under pressure, the
 * Resolve (Con) check before it) from the card, as ordinary check cards that
 * name it. The active GC's client works the progress out again from those
 * cards whenever one changes, and deals the stress a failed pressure check
 * costs. A Subplot's Challenges come one a mission, so their count lives on
 * the Subplot item instead, moved by each Challenge card as it changes.
 */

/** Flag holding the task card's state, and the part of a check card's state that names it. */
const FLAG = "complexTask";

/** @param {ChatMessage|undefined} message @returns {object|null} */
const taskState = (message) => flagState(message, FLAG);

/**
 * What a kind of task adds to its card, such as a bomb's build (module/actions/explosives.js).
 * @typedef {object} TaskKind
 * @property {(state: object) => {text: string, tone?: string}[]} [lines] More lines for the card.
 * @property {(state: object) => number} [error] What it adds to each Challenge's error range.
 * @property {(state: object, actor: Actor|null) => boolean} [mayPost] Whether a user who isn't the GC may post it.
 * @property {(state: object, actor: Actor|null) => Promise<object|null>} [onComplete] Called on the active GC's client
 *   each time a complete task changes; returns changes to the task's state, which must keep it from acting twice.
 * @property {(state: object) => Promise<void>} [onFailed] Called once, on the active GC's client, when the task fails
 *   for good.
 */

/** @type {Map<string, TaskKind>} */
const KINDS = new Map();

/**
 * Add a kind of task.
 * @param {string} kind
 * @param {TaskKind} handler
 */
export function registerTaskKind(kind, handler) {
	KINDS.set(kind, handler);
}

/**
 * A task's kind: the one its state names, or for a card posted before it named one, the part of its state that says.
 * @param {object|null} state
 * @returns {string|null}
 */
const kindOf = (state) => state?.kind ?? (state?.bomb ? "bomb" : state?.event ? "event" : null);

/** @param {object|null} state @returns {TaskKind} */
const handlerOf = (state) => KINDS.get(kindOf(state)) ?? {};

/**
 * The check cards rolled for a task, oldest first.
 * @param {ChatMessage} message The task card.
 * @returns {ChatMessage[]}
 */
const taskCards = (message) => cardsLinkedTo(message.id, FLAG).reverse();

/**
 * A check card's result, as module/rules/complex-tasks.js reads it.
 * @param {ChatMessage} card
 * @returns {import("../rules/complex-tasks.js").TaskResult}
 */
function resultOf(card) {
	const state = cardState(card);
	const outcome = cardOutcome(state);
	return {
		kind: state[FLAG].kind,
		success: outcome.success,
		critical: outcome.critical && outcome.success !== false,
		criticalFailure: outcome.criticalFailure,
		errorDice: state.errorDice ?? 0,
		card: card.id
	};
}

/**
 * Where a task card's task stands.
 * @param {ChatMessage} message
 * @param {object} [state]
 * @returns {{progress: import("../rules/complex-tasks.js").TaskProgress, results: object[]}}
 */
function progressOf(message, state = taskState(message)) {
	const results = taskCards(message).map(resultOf);
	return { progress: taskProgress(state, results), results };
}

/**
 * The task card's HTML.
 * @param {object} state
 * @param {import("../rules/complex-tasks.js").TaskProgress} progress
 * @returns {Promise<string>}
 */
function renderTaskCard(state, progress) {
	const lines = [];
	const line = (text, tone) => lines.push(toneLine(text, tone));
	if (progress.complete) line(t("spycraft.complex.complete"), "good");
	else if (progress.failed) line(t("spycraft.complex.failed"), "bad");
	else line(t(progress.next === "pressure" ? "spycraft.complex.nextPressure" : "spycraft.complex.nextChallenge"));
	if (progress.immune) line(t("spycraft.complex.immune"), "good");
	for (const { text, tone } of handlerOf(state).lines?.(state) ?? []) line(text, tone);
	if (progress.errorIncrease) line(t("spycraft.complex.errorUp", { value: progress.errorIncrease }), "bad");
	if (progress.pending) line(t("spycraft.complex.pending", { count: progress.pending }));
	return renderCard("task-card", {
		title: state.name || t("spycraft.complex.title"),
		who: fromUuidSync(state.actor)?.name ?? "—",
		check: checkLabel(state.skill, state.check, state.attribute),
		dc: state.dc,
		pressure: state.pressure,
		done: progress.done,
		need: progress.need,
		pips: Array.from({ length: progress.need }, (_, index) => index < progress.done),
		progressText: t("spycraft.complex.progress", { done: progress.done, need: progress.need }),
		lines
	});
}

/**
 * Post a task card. GM only.
 * @param {object} input
 * @param {string} input.actor      The character's UUID.
 * @param {string} input.skill
 * @param {string|null} [input.check]
 * @param {string} input.attribute
 * @param {number|null} [input.dc]
 * @param {number} input.challenges Before the campaign's change (speed-frame, thriller; p410).
 * @param {boolean} [input.pressure=false]
 * @param {number} [input.errorRise=0]
 * @param {string} [input.name]
 * @param {object|null} [input.bomb] A bomb being built (module/actions/explosives.js buildBomb): its builder may post
 *   the task, each Challenge takes the complexity's error range, and the bomb is made once it's complete (p315).
 * @returns {Promise<ChatMessage|null>}
 */
export async function postTaskCard({
	actor, skill, check = null, attribute, dc = null, challenges, pressure = false, errorRise = 0, name = "", bomb = null
}) {
	const kind = bomb ? "bomb" : null;
	const state = {
		...(kind ? { kind } : {}),
		actor, skill, check, attribute, dc, name, pressure: Boolean(pressure),
		errorRise: ERROR_RISES.includes(errorRise) ? errorRise : 0,
		// Speed-frame takes a Challenge off and thriller adds one (p101, p410).
		need: Math.min(CHALLENGES.most, complexChallenges(activeCampaign(), Math.max(1, Math.trunc(challenges) || CHALLENGES.min))),
		stressed: [],
		...(bomb ? { bomb } : {})
	};
	if (!game.user.isGM && !handlerOf(state).mayPost?.(state, fromUuidSync(actor))) return null;
	const progress = taskProgress(state, []);
	return postCard(fromUuidSync(actor), await renderTaskCard(state, progress), { mode: "public", flags: { [FLAG]: { ...state, progress } } });
}

/**
 * Ask the GC for a Complex Task and post its card.
 * @param {object} [preset] Values to start the dialog from.
 * @returns {Promise<ChatMessage|null>}
 */
export async function startComplexTask(preset = {}) {
	if (!game.user.isGM) return null;
	const agents = activeAgents();
	const candidates = [...agents, ...game.actors.filter((actor) => ["agent", "npc"].includes(actor.type) && !agents.includes(actor))];
	if (!candidates.length) return warn("spycraft.complex.noActors");
	const shift = activeCampaign().complexChallenges;
	const form = await formDialog("complex-task", {
		name: preset.name ?? "",
		actor: preset.actor ?? candidates[0].uuid,
		actorOptions: candidates.map((actor) => ({ value: actor.uuid, label: actor.name })),
		checkGroups: checkGroups(),
		check: preset.check ?? "",
		dc: preset.dc ?? "",
		challenges: preset.challenges ?? 5,
		most: CHALLENGES.most,
		shift: shift ? t("spycraft.complex.shift", { change: shift > 0 ? `+${shift}` : String(shift) }) : "",
		riseOptions: ERROR_RISES.map((value) => ({ value, label: t(`spycraft.complex.rises.${value}`) })),
		pressure: Boolean(preset.pressure)
	}, t("spycraft.complex.start"), { label: t("spycraft.complex.post"), icon: "fa-solid fa-list-check", okIcon: "fa-solid fa-list-check" });
	if (!form) return null;
	const parsed = parseCheck(form.check);
	if (!parsed) return warn("spycraft.group.noCheck");
	const dc = form.dc === "" || form.dc == null ? null : Math.trunc(Number(form.dc));
	return postTaskCard({
		actor: form.actor, ...parsed, dc: Number.isFinite(dc) ? dc : null, challenges: Number(form.challenges),
		pressure: Boolean(form.pressure), errorRise: Number(form.errorRise) || 0, name: String(form.name ?? "").trim()
	});
}

/**
 * Bring a task card up to date with its checks: its progress, and the stress
 * a newly failed pressure check costs. Active GM only.
 * @param {ChatMessage} message
 */
async function syncTask(message) {
	const state = taskState(message);
	if (!state) return;
	const { progress, results } = progressOf(message, state);
	const actor = fromUuidSync(state.actor);
	// A failed pressure check costs 1d6 stress, once for each card (p102).
	const stressed = new Set(state.stressed ?? []);
	for (const result of results) {
		const dice = pressureStress(result);
		if (!dice || stressed.has(result.card) || !actor) continue;
		stressed.add(result.card);
		const roll = await new Roll(dice).evaluate();
		await applyDamage(actor, { amounts: [roll.total], types: ["stress"], reason: t("spycraft.complex.stressReason", { name: state.name || t("spycraft.complex.title") }) });
	}
	const update = {};
	const handler = handlerOf(state);
	// What the task's kind does once it's complete, such as a bomb's build making the bomb (p315).
	if (handler.onComplete && progress.complete) {
		const changes = await handler.onComplete(state, actor);
		for (const [key, value] of Object.entries(changes ?? {})) {
			state[key] = value;
			update[`flags.${SYSTEM_ID}.${FLAG}.${key}`] = value;
		}
	}
	const content = await renderTaskCard(state, progress);
	if (content !== message.content) update.content = content;
	if (!foundry.utils.equals(progress, state.progress)) update[`flags.${SYSTEM_ID}.${FLAG}.progress`] = progress;
	if (stressed.size !== (state.stressed ?? []).length) update[`flags.${SYSTEM_ID}.${FLAG}.stressed`] = [...stressed];
	if (!foundry.utils.isEmpty(update)) await message.update(update);
}

/**
 * A Subplot's Challenge card moves its count by the difference it makes now
 * (p56–59): a boost or an activated error later changes it, and deleting the
 * card takes it back. The Subplot completes at its last Challenge and fails
 * below 0. Active GM only.
 * @param {ChatMessage} message The check card.
 * @param {boolean} [deleted=false]
 */
async function syncSubplotCard(message, deleted = false) {
	const link = cardState(message)?.[FLAG];
	if (!link?.subplot || game.user !== game.users.activeGM) return;
	const subplot = fromUuidSync(link.subplot);
	if (subplot?.type !== "subplot") return;
	const system = subplot.system;
	const recorded = system.challengeCards.find((entry) => entry.card === message.id);
	const after = deleted ? 0 : challengeDelta(resultOf(message));
	if (after === (recorded?.delta ?? 0) && (recorded || deleted)) return;
	const need = subplotProgress(system).need;
	// What the card really moved the count by, which the 0 and need limits may have cut short.
	const before = recorded ? recorded.applied ?? recorded.delta : 0;
	const next = subplotChallenge({ progress: system.progress, need, before, after });
	const cards = system.challengeCards.filter((entry) => entry.card !== message.id);
	await subplot.update({
		"system.progress": next.progress,
		"system.challengeCards": deleted ? cards : [...cards, { card: message.id, delta: after, applied: next.applied }],
		...(next.completed && !system.completed ? { "system.completed": true } : {}),
		...(next.failed && !system.failed ? { "system.failed": true } : {})
	});
}

/**
 * Roll the task's next check for its character: the pressure check, a
 * Resolve (Con) check against the Challenge DC (p102), or the Challenge with
 * the error range its failures have raised.
 * @param {ChatMessage} message
 */
async function rollNext(message) {
	const state = taskState(message);
	const actor = fromUuidSync(state?.actor ?? "");
	if (!state || !actor) return warn("spycraft.check.gone");
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	const { progress } = progressOf(message, state);
	if (!progress.next) return warn("spycraft.complex.over");
	if (progress.next === "pressure") {
		return rollSkillCheck(actor, "resolve", { attribute: "con", dc: state.dc, complexTask: { message: message.id, kind: "pressure" } });
	}
	// The task's kind may widen each Challenge's error range, as a bomb's components do (p315).
	const complexTask = { message: message.id, kind: "challenge", error: progress.errorIncrease + (handlerOf(state).error?.(state) ?? 0) };
	return rollSkillCheck(actor, state.skill, { check: state.check ?? "", attribute: state.attribute, dc: state.dc, complexTask });
}

/**
 * Add the roll button for the task's character to a rendered task card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateTaskCard(message, html) {
	const state = taskState(message);
	if (!state?.progress?.next || !fromUuidSync(state.actor)?.isOwner) return;
	const pressure = state.progress.next === "pressure";
	appendControls(html, [{
		action: "roll",
		icon: pressure ? "fa-solid fa-heart-pulse" : "fa-solid fa-dice-d20",
		label: t(pressure ? "spycraft.complex.rollPressure" : "spycraft.complex.rollChallenge")
	}], "taskAction", () => rollNext(message));
}

/** Called during init. */
export function registerTaskCard() {
	Hooks.on("renderChatMessageHTML", activateTaskCard);
	watchLinkedChecks(FLAG, syncTask);
	Hooks.on("createChatMessage", (message) => syncSubplotCard(message));
	Hooks.on("updateChatMessage", (message) => syncSubplotCard(message));
	Hooks.on("deleteChatMessage", (message) => syncSubplotCard(message, true));
}
