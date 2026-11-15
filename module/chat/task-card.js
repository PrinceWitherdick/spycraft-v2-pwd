import { activeAgents, playerAgents, refundRollerDice, rollRollerDice, spendRollerDice } from "../actions/action-dice.js";
import { activeCampaign } from "../actions/campaign.js";
import { checkGroups, formDialog, parseCheck, rollSkillCheck } from "../actions/check.js";
import { attentionLimits } from "../rules/events.js";
import { applyDamage } from "../actions/damage.js";
import { checkLabel, checkTitle, t, warn } from "../i18n.js";
import { complexChallenges } from "../rules/campaign-qualities.js";
import { cardOutcome } from "../rules/check-card.js";
import {
	CHALLENGES, ERROR_RISES, LIMIT_UNITS, challengeDelta, checkSeconds, cutChallenges, notebookOpen, pressureStress, subplotChallenge, taskProgress
} from "../rules/complex-tasks.js";
import { subplotProgress } from "../rules/subplots.js";
import { taskChallengesWith } from "../rules/check-feats.js";
import { ruleEffects } from "../rules/feat-rules.js";
import { examinedChallenges, persistentLeft, persistentOpen } from "../rules/sure-success.js";
import { actorRules, againstRules, refundRuleUses, spendRuleUses, usesLeftFor } from "../actions/feat-rules.js";
import { taskChallengeShift } from "../actions/check-feats.js";
import { askOrRun } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, flaggedMessages, postCard, postNote, renderCard, toneLine } from "./cards.js";
import { cardState, cardsLinkedTo, watchLinkedChecks } from "./check-card.js";
import { actingActor, onClockTick } from "../actions/scene.js";
import { durationLabel } from "../actions/conflict.js";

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

/** GC query for Persistent's die, rolled by a player for their character's task (p32). */
const PERSISTENT_QUERY = `${SYSTEM_ID}.persistentTask`;

/** GC query for The Notebook's cut, made by a player for their character's task (p35; M107). */
const NOTEBOOK_QUERY = `${SYSTEM_ID}.notebookTask`;

/** @param {ChatMessage|undefined} message @returns {object|null} */
export const taskState = (message) => flagState(message, FLAG);

/**
 * What a kind of task adds to its card: a bomb's build (module/actions/explosives.js), a GC event's task
 * (module/actions/events.js).
 * @typedef {object} TaskKind
 * @property {(state: object) => {text: string, tone?: string}[]} [lines] More lines for the card.
 * @property {(state: object) => number} [error] What it adds to each Challenge's error range.
 * @property {(state: object) => object|null} [investment] The Project Investment each Challenge spends, when the task
 *   sets its own, as an item's build does (module/actions/building.js): its card's `investment`, with the time and money.
 * @property {(state: object, actor: Actor|null) => boolean} [mayPost] Whether a user who isn't the GC may post it.
 * @property {(state: object, actor: Actor|null) => Promise<object|null>} [onComplete] Called on the active GC's client
 *   each time a complete task changes; returns changes to the task's state, which must keep it from acting twice.
 * @property {(state: object, actor: Actor|null, result: object) => Promise<void>} [onError] Called once for each Challenge
 *   whose check scored an error, on the active GC's client (M95: a contagion's maker exposed, p154, p157).
 * @property {(state: object, progress: import("../rules/complex-tasks.js").TaskProgress) => Promise<void>} [onFailed]
 *   Called once, on the active GC's client, when the task fails for good. `progress.late` tells a task that ran out of
 *   time from one a critical failure took below 0 Challenges.
 * @property {(state: object) => string[]} [tags] The skill tags its untyped Challenge checks carry, as a streamlined
 *   manhunt's Investigation checks do (p384).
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
 * What a part of a task's state adds to its card, whatever the task's kind, such as a Cover Up's changes to a
 * Forensics mystery (module/actions/falsify.js), kept under the part's name.
 * @typedef {Pick<TaskKind, "lines"|"error">} TaskPart
 */

/** @type {Map<string, TaskPart>} */
const PARTS = new Map();

/**
 * Add a part a task's state may carry.
 * @param {string} key Its name in the task's state.
 * @param {TaskPart} part
 */
export function registerTaskPart(key, part) {
	PARTS.set(key, part);
}

/** @param {object|null} state @returns {TaskPart[]} The parts the task carries. */
const partsOf = (state) => [...PARTS].filter(([key]) => state?.[key]).map(([, part]) => part);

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
		// The check made, for a task that bars using one twice running (p406).
		check: state.skill ? `${state.skill}.${state.check ?? ""}` : null,
		success: outcome.success,
		critical: outcome.critical && outcome.success !== false,
		criticalFailure: outcome.criticalFailure,
		// An error scored, activated or not, for a kind's onError (a contagion's maker exposed, p154, p157).
		...(outcome.error ? { error: true } : {}),
		errorDice: state.errorDice ?? 0,
		// Behind Closed Doors' success completes 1 more Challenge (p79), and Persistent's take 10 counts against its die (p32).
		...(state.challengeBonus ? { extra: state.challengeBonus } : {}),
		...(state[FLAG].persistent ? { persistent: true } : {}),
		card: card.id,
		// When it was rolled and how long it takes, for a task with a time limit (p102).
		...(Number.isFinite(state[FLAG].at) ? { at: state[FLAG].at } : {}),
		seconds: checkSeconds(state.time)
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
	return { progress: taskProgress(state, results, { now: game.time.worldTime }), results };
}

/**
 * What's left of a task's time limit (p102), from the clock now or when the checks so far are done.
 * @param {number} deadline
 * @param {number|null} [busyUntil]
 * @returns {string}
 */
const timeLeftText = (deadline, busyUntil = null) => t("spycraft.complex.timeLeft", {
	time: durationLabel(Math.max(0, deadline - Math.max(game.time.worldTime, busyUntil ?? -Infinity)))
});

/**
 * A task's time limit line (p102). The time left carries its deadline, so each client counts it down as the clock
 * moves (refreshCountdowns) and the card is only rewritten when the task runs out of time.
 * @param {object} state
 * @param {import("../rules/complex-tasks.js").TaskProgress} progress
 * @returns {{text: string, tone?: string, countdown?: {deadline: number, busy: number|string}}|null}
 */
function limitLine(state, progress) {
	if (!Number.isFinite(state.deadline)) return null;
	if (progress.late) return { text: t("spycraft.complex.late"), tone: "bad" };
	if (progress.complete) return null;
	return {
		text: timeLeftText(state.deadline, progress.busyUntil),
		countdown: { deadline: state.deadline, busy: progress.busyUntil ?? "" }
	};
}

/**
 * Count down the time left on the task cards under a root, from the clock now.
 * @param {HTMLElement|Document} root
 */
function refreshCountdowns(root) {
	for (const element of root.querySelectorAll(".spycraft-task-card [data-deadline]")) {
		const busy = element.dataset.busy === "" ? null : Number(element.dataset.busy);
		element.textContent = timeLeftText(Number(element.dataset.deadline), busy);
	}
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
	const limit = limitLine(state, progress);
	if (limit) lines.push({ ...toneLine(limit.text, limit.tone), countdown: limit.countdown });
	for (const { text, tone } of handlerOf(state).lines?.(state) ?? []) line(text, tone);
	if (progress.errorIncrease) line(t("spycraft.complex.errorUp", { value: progress.errorIncrease }), "bad");
	// A Science retry's rise lingers until the Challenge is done (p154, p157).
	if (state.retryRise && !progress.complete && !progress.failed) line(t("spycraft.complex.retryRise", { rise: state.retryRise }));
	for (const part of partsOf(state)) for (const { text, tone } of part.lines?.(state) ?? []) line(text, tone);
	if (progress.pending) line(t("spycraft.complex.pending", { count: progress.pending }));
	if (state.dcStep) line(t("spycraft.complex.dcStep", { step: state.dcStep }));
	if (state.anyCheck) line(t("spycraft.complex.anyCheckRule"));
	// Persistent's Challenges taken as 10 without the time doubling (p32), and Traceless' 2 more Challenges (p198).
	if (state.persistent) {
		line(t("spycraft.sureSuccess.persistentLeft", {
			name: state.persistent.name ?? "", left: persistentLeft(state.persistent, progress.persistentUsed), count: state.persistent.count
		}));
	}
	if (state.subject?.more) line(t("spycraft.sureSuccess.tracelessMore", { name: state.subject.name, more: state.subject.more }));
	// The Notebook's cuts (p35; M107).
	for (const entry of state.cuts ?? []) line(t("spycraft.complex.notebookCut", { name: entry.name ?? "", count: entry.count }), "good");
	return renderCard("task-card", {
		title: state.name || t("spycraft.complex.title"),
		who: state.team ? t("spycraft.complex.team") : fromUuidSync(state.actor)?.name ?? "—",
		check: state.anyCheck ? t("spycraft.complex.anyCheck") : checkLabel(state.skill, state.check, state.attribute),
		dc: challengeDc(state, progress),
		pressure: state.pressure,
		done: progress.done,
		need: progress.need,
		pips: Array.from({ length: progress.need }, (_, index) => index < progress.done),
		progressText: t("spycraft.complex.progress", { done: progress.done, need: progress.need }),
		lines
	});
}

/**
 * The DC of the task's next Challenge: its own, or for an event's task (p401, p406) 2 higher for each Challenge done.
 * @param {object} state
 * @param {{done: number}} progress
 * @returns {number|null}
 */
const challengeDc = (state, progress) => (state.dc == null ? null : state.dc + (state.dcStep ?? 0) * (progress?.done ?? 0));

/**
 * The character whose actions a task examines, and the Challenges their rules add to it (Traceless' 2 on an Analysis
 * task, p198).
 * @param {string|null} uuid
 * @param {{skill: string, check?: string|null, attribute: string}} task
 * @returns {{uuid: string, name: string, more: number}|null}
 */
function subjectOf(uuid, { skill, check = null, attribute }) {
	const subject = uuid ? fromUuidSync(uuid) : null;
	if (!subject) return null;
	const more = Number(againstRules(subject, { skill, check: check ?? "", attribute }).effects.aimedChallenges) || 0;
	return { uuid: subject.uuid, name: subject.name, more };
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
 * @param {number} [input.retryRise=0] What each failed try adds to the error range until its Challenge is done
 *   (module/rules/complex-tasks.js taskProgress): a Genetics, Pharmacology or Super-Science task's 2 (p154, p157).
 * @param {string} [input.name]
 * @param {object|null} [input.bomb] A bomb being built (module/actions/explosives.js buildBomb): its builder may post
 *   the task, each Challenge takes the complexity's error range, and the bomb is made once it's complete (p315).
 * @param {number} [input.dcStep=0] What each Challenge done adds to the next one's DC, as an event's task does (p401, p406).
 * @param {boolean} [input.team=false] Anyone on the team may roll its Challenges, each with their own agent.
 * @param {boolean} [input.anyCheck=false] Each Challenge may be any check the GC allows, but never the one before it nor
 *   one already made for half the Challenges (Undesired Attention, p406).
 * @param {{key: string, dice: number}|null} [input.event] The GC event it comes from (module/actions/events.js), whose
 *   fallout comes if it fails.
 * @param {string|null} [input.kind] Another kind of task registered with registerTaskKind, such as networking
 *   computers (module/actions/electronics.js), with what it keeps in `data`.
 * @param {object|null} [input.data] The kind's own state, kept on the card under the kind's name.
 * @param {number} [input.limit=0] Its time limit in seconds from now (p102); 0 for none.
 * @param {string|null} [input.subject] The character whose actions it examines, by UUID (Traceless, p198).
 * @returns {Promise<ChatMessage|null>}
 */
export async function postTaskCard({
	actor, skill, check = null, attribute, dc = null, challenges, pressure = false, errorRise = 0, retryRise = 0, name = "", bomb = null, dcStep = 0, team = false,
	anyCheck = false, event = null, kind: named = null, data = null, limit = 0, subject = null
}) {
	const kind = named ?? (bomb ? "bomb" : event ? "event" : null);
	const examined = subjectOf(subject, { skill, check, attribute });
	// Speed-frame takes a Challenge off and thriller adds one (p101, p410); the character's rules may take more off (p211),
	// and the rules of the character whose actions it examines may add some, to 10 at most (Traceless, p198). The card
	// says how many that added, which the cap may cut short.
	const own = Math.min(CHALLENGES.most, taskChallengesWith(complexChallenges(activeCampaign(), Math.max(1, Math.trunc(challenges) || CHALLENGES.min)),
		taskChallengeShift(fromUuidSync(actor), { skill, check, attribute, subject: examined ? fromUuidSync(examined.uuid) : null })));
	const need = Math.min(CHALLENGES.most, examinedChallenges(own, examined?.more ?? 0));
	const state = {
		...(kind ? { kind } : {}),
		...(named && data ? { [named]: data } : {}),
		// The game clock its time limit runs out at (p102).
		...(limit > 0 ? { deadline: game.time.worldTime + limit } : {}),
		actor, skill, check, attribute, dc, name, pressure: Boolean(pressure),
		...(dcStep ? { dcStep } : {}), ...(team ? { team: true } : {}), ...(anyCheck ? { anyCheck: true } : {}), ...(event ? { event } : {}),
		errorRise: ERROR_RISES.includes(errorRise) ? errorRise : 0,
		...(retryRise > 0 ? { retryRise: Math.trunc(retryRise) } : {}),
		need,
		...(examined ? { subject: { ...examined, more: need - own } } : {}),
		stressed: [],
		...(bomb ? { bomb } : {})
	};
	if (!game.user.isGM && !handlerOf(state).mayPost?.(state, fromUuidSync(actor))) return null;
	const progress = taskProgress(state, [], { now: game.time.worldTime });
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
		limit: preset.limit ?? "",
		limitUnit: preset.limitUnit ?? "minute",
		limitUnits: Object.keys(LIMIT_UNITS).map((value) => ({ value, label: t(`spycraft.complex.limitUnits.${value}`) })),
		pressure: Boolean(preset.pressure),
		subject: preset.subject ?? "",
		subjectOptions: [{ value: "", label: t("spycraft.complex.noSubject") }, ...candidates.map((actor) => ({ value: actor.uuid, label: actor.name }))]
	}, t("spycraft.complex.start"), { label: t("spycraft.complex.post"), icon: "fa-solid fa-list-check", okIcon: "fa-solid fa-list-check" });
	if (!form) return null;
	const parsed = parseCheck(form.check);
	if (!parsed) return warn("spycraft.group.noCheck");
	const dc = form.dc === "" || form.dc == null ? null : Math.trunc(Number(form.dc));
	// A time limit the last Challenge must beat (p102), counted on the game clock.
	const limit = Math.max(0, Math.trunc(Number(form.limit)) || 0) * (LIMIT_UNITS[form.limitUnit] ?? LIMIT_UNITS.minute);
	return postTaskCard({
		actor: form.actor, ...parsed, dc: Number.isFinite(dc) ? dc : null, challenges: Number(form.challenges),
		pressure: Boolean(form.pressure), errorRise: Number(form.errorRise) || 0, name: String(form.name ?? "").trim(), limit,
		subject: form.subject || null
	});
}

/** Each task card's syncs in turn, by the message's id: two at once would both see an erred Challenge or a failed pressure check as new. */
const syncQueue = new Map();

/**
 * Bring a task card up to date with its checks, after any sync of the same card still under way. Active GM only.
 * @param {ChatMessage} message
 * @returns {Promise<void>}
 */
function syncTask(message) {
	const id = message?.id;
	if (!id) return Promise.resolve();
	const next = (syncQueue.get(id) ?? Promise.resolve()).then(() => syncTaskNow(message)).catch((error) => console.error(error));
	syncQueue.set(id, next);
	next.then(() => syncQueue.get(id) === next && syncQueue.delete(id));
	return next;
}

/**
 * Bring a task card up to date with its checks: its progress, and the stress
 * a newly failed pressure check costs. Active GM only.
 * @param {ChatMessage} message
 */
async function syncTaskNow(message) {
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
	// What the task's kind does once for each Challenge that errs, such as a contagion's maker exposed (p154, p157).
	if (handler.onError) {
		const erred = new Set(state.erred ?? []);
		for (const result of results) {
			if (!result.error || result.kind !== "challenge" || erred.has(result.card)) continue;
			erred.add(result.card);
			await handler.onError(state, actor, result);
		}
		if (erred.size !== (state.erred ?? []).length) update[`flags.${SYSTEM_ID}.${FLAG}.erred`] = [...erred];
	}
	// What the task's kind brings once, when it fails for good, such as an event's fallout (p402, p406).
	if (handler.onFailed && progress.failed && !state.fallout) {
		await handler.onFailed(state, progress);
		update[`flags.${SYSTEM_ID}.${FLAG}.fallout`] = true;
	}
	const content = await renderTaskCard(state, progress);
	if (content !== message.content) update.content = content;
	if (!foundry.utils.equals(progress, state.progress)) update[`flags.${SYSTEM_ID}.${FLAG}.progress`] = progress;
	if (stressed.size !== (state.stressed ?? []).length) update[`flags.${SYSTEM_ID}.${FLAG}.stressed`] = [...stressed];
	if (!foundry.utils.isEmpty(update)) await message.update(update);
}

/**
 * Change a task's numbers once it's posted, such as a Cover Up's Challenges, DC and error range on a Forensics mystery
 * (module/actions/falsify.js, p131), and bring the card up to date. GM only.
 * @param {ChatMessage} message The task card.
 * @param {{need?: number, dc?: number|null, coverUp?: object}} changes
 */
export async function amendTask(message, changes) {
	if (!taskState(message) || !game.user.isGM) return;
	await message.update(Object.fromEntries(Object.entries(changes).map(([key, value]) => [`flags.${SYSTEM_ID}.${FLAG}.${key}`, value])));
	await syncTask(message);
}

/** Each Subplot's cards in turn, by the Subplot's UUID: two changes to one card mustn't both count it. */
const subplotQueue = new Map();

/**
 * Work a card out for its Subplot after any earlier card for the same Subplot. Active GM only.
 * @param {string|undefined} uuid The Subplot's.
 * @param {() => Promise<void>} task
 * @returns {Promise<void>}
 */
export function queueSubplotCard(uuid, task) {
	if (!uuid || game.user !== game.users.activeGM) return Promise.resolve();
	const next = (subplotQueue.get(uuid) ?? Promise.resolve()).then(() => task().catch((error) => console.error(error)));
	subplotQueue.set(uuid, next);
	next.then(() => subplotQueue.get(uuid) === next && subplotQueue.delete(uuid));
	return next;
}

/**
 * The Subplot update a Challenge or save card makes as it now counts `after` (p56–59): the count moves by the
 * difference from what the card last moved it by, which the 0 and need limits may have cut short. The Subplot
 * completes at `need` and fails below 0.
 * @param {object} system The Subplot's.
 * @param {string} card The card's message id.
 * @param {object} input
 * @param {number} input.after
 * @param {number} input.need
 * @param {boolean} [input.deleted=false]
 * @param {object} [input.entry] More to record with the card.
 * @returns {object}
 */
export function subplotCardUpdate(system, card, { after, need, deleted = false, entry = {} }) {
	const recorded = system.challengeCards.find((row) => row.card === card);
	const before = recorded ? recorded.applied ?? recorded.delta : 0;
	const next = subplotChallenge({ progress: system.progress, need, before, after });
	const cards = system.challengeCards.filter((row) => row.card !== card);
	return {
		"system.progress": next.progress,
		"system.challengeCards": deleted ? cards : [...cards, { card, delta: after, applied: next.applied, ...entry }],
		...(next.completed && !system.completed ? { "system.completed": true } : {}),
		...(next.failed && !system.failed ? { "system.failed": true } : {})
	};
}

/**
 * A Subplot's Challenge card moves its count by the difference it makes now
 * (p56–59): a boost or an activated error later changes it, and deleting the
 * card takes it back. Active GM only.
 * @param {ChatMessage} message The check card.
 * @param {boolean} [deleted=false]
 * @returns {Promise<void>}
 */
function syncSubplotCard(message, deleted = false) {
	const uuid = cardState(message)?.[FLAG]?.subplot;
	return queueSubplotCard(uuid, async () => {
		const subplot = fromUuidSync(uuid);
		if (subplot?.type !== "subplot") return;
		const system = subplot.system;
		const recorded = system.challengeCards.find((entry) => entry.card === message.id);
		const after = deleted ? 0 : challengeDelta(resultOf(message));
		if (after === (recorded?.delta ?? 0) && (recorded || deleted)) return;
		await subplot.update(subplotCardUpdate(system, message.id, { after, need: subplotProgress(system).need, deleted }));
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
	const actor = state?.team ? teamRoller() : fromUuidSync(state?.actor ?? "");
	if (!state || !actor) return warn(state?.team ? "spycraft.complex.noTeamRoller" : "spycraft.check.gone");
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	const { progress, results } = progressOf(message, state);
	if (!progress.next) return warn("spycraft.complex.over");
	const dc = challengeDc(state, progress);
	// A timed task's checks note the clock as they're rolled (p102).
	const at = Number.isFinite(state.deadline) ? { at: game.time.worldTime } : {};
	if (progress.next === "pressure") {
		return rollSkillCheck(actor, "resolve", { attribute: "con", dc, complexTask: { message: message.id, kind: "pressure", ...at } });
	}
	// The task's kind may widen each Challenge's error range, as a bomb's components do (p315), and so may the parts it
	// carries, as a Cover Up on a Forensics mystery does (p131).
	const extraError = [handlerOf(state), ...partsOf(state)].reduce((sum, handler) => sum + (handler.error?.(state) ?? 0), 0);
	const investment = handlerOf(state).investment?.(state) ?? null;
	const tags = handlerOf(state).tags?.(state) ?? [];
	// Persistent's holder may take 10 on so many Challenges, without the time doubling (p32).
	const persistent = state.persistent?.by === actor.uuid && persistentLeft(state.persistent, progress.persistentUsed) > 0;
	const complexTask = {
		message: message.id, kind: "challenge", error: progress.errorIncrease + extraError, ...(investment ? { investment } : {}), ...(tags.length ? { tags } : {}), ...at,
		...(persistent ? { persistent: true } : {})
	};
	if (state.anyCheck) {
		const picked = await pickAnyCheck(state, results);
		if (!picked) return null;
		return rollSkillCheck(actor, picked.skill, { check: picked.check ?? "", attribute: picked.attribute, dc, complexTask });
	}
	return rollSkillCheck(actor, state.skill, { check: state.check ?? "", attribute: state.attribute, dc, complexTask });
}

/**
 * Who rolls a team task's next Challenge from this client: the user's selected agent, or their own character.
 * @returns {Actor|null}
 */
function teamRoller() {
	const agents = new Set(playerAgents());
	const own = actingActor((actor) => agents.has(actor));
	if (own) return own;
	return game.user.isGM ? null : [...agents].find((actor) => actor.isOwner) ?? null;
}

/**
 * Pick the check for a task whose Challenges may be any check (p406): never the one before, nor one already used for
 * half the Challenges.
 * @param {object} state
 * @param {object[]} results The Challenges rolled so far.
 * @returns {Promise<{skill: string, check: string|null, attribute: string}|null>}
 */
async function pickAnyCheck(state, results) {
	const used = results.filter((result) => result.kind === "challenge" && result.check).map((result) => result.check);
	const limits = attentionLimits(used, state.need);
	const label = (key) => {
		const [skill, check] = key.split(".");
		return checkTitle(skill, check || null);
	};
	const form = await formDialog("task-check", {
		checkGroups: checkGroups(),
		barred: [limits.last, ...limits.spent].filter(Boolean).map(label).join(", ")
	}, state.name || t("spycraft.complex.title"), { label: t("spycraft.complex.rollChallenge") });
	const picked = parseCheck(form?.check);
	if (!picked) return null;
	const key = `${picked.skill}.${picked.check ?? ""}`;
	if (key === limits.last || limits.spent.includes(key)) {
		warn(key === limits.last ? "spycraft.complex.sameCheckTwice" : "spycraft.complex.checkTooOften");
		return null;
	}
	return picked;
}

/**
 * Add the roll button for the task's character to a rendered task card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateTaskCard(message, html) {
	const state = taskState(message);
	if (!state?.progress?.next) return;
	if (Number.isFinite(state.deadline)) refreshCountdowns(html);
	if (state.team ? !playerAgents().some((actor) => actor.isOwner) : !fromUuidSync(state.actor)?.isOwner) return;
	const pressure = state.progress.next === "pressure";
	const controls = [{
		action: "roll",
		icon: pressure ? "fa-solid fa-heart-pulse" : "fa-solid fa-dice-d20",
		label: t(pressure ? "spycraft.complex.rollPressure" : "spycraft.complex.rollChallenge")
	}];
	// Persistent's die, before the first Challenge (p32).
	const holder = state.team ? null : fromUuidSync(state.actor);
	if (holder?.system?.featEffects?.persistentTask && persistentOpen(state, state.progress.challenges ?? 0)) {
		controls.push({ action: "persistent", icon: "fa-solid fa-hourglass-half", label: t("spycraft.sureSuccess.persistentButton") });
	}
	// The Notebook's cut, for whoever rolls the task with a use left, once each a task (p35; M107).
	const noter = state.team ? teamRoller() : holder;
	const notebook = noter ? notebookOf(noter) : null;
	if (notebook && notebookOpen(state, state.progress, noter.uuid)) {
		controls.push({ action: "notebook", icon: "fa-solid fa-book-open", label: t("spycraft.complex.notebookButton", { count: notebook.count }) });
	}
	const actions = { persistent: () => usePersistent(message), notebook: () => useNotebook(message, noter) };
	appendControls(html, controls, "taskAction", (button) => (actions[button.dataset.taskAction] ?? (() => rollNext(message)))());
}

/**
 * The Notebook a character may consult now (p35; M107): its cut, the starting action dice, while a use is left.
 * @param {Actor} actor
 * @returns {{count: number, rules: object[]}|null}
 */
function notebookOf(actor) {
	if (actor?.type !== "agent" || !actor.isOwner) return null;
	const rules = actorRules(actor).filter((rule) => rule.kind === "effect" && rule.key === "notebookCut");
	if (!rules.length) return null;
	// A rule with uses is always asked (module/rules/feat-rules.js splitRules): those offered have a use left.
	const offered = ruleEffects(rules, "complexTask", {}, { usesLeft: usesLeftFor(actor) }).offered.map((entry) => entry.rule);
	const best = offered.reduce((top, rule) => (Number(rule.value) > Number(top?.value ?? 0) ? rule : top), null);
	const count = Math.max(0, Math.trunc(Number(best?.value)) || 0);
	return count ? { count, rules: [best] } : null;
}

/**
 * The Notebook (p35; M107): as a full action, the holder cuts the task's remaining Challenges by their starting action
 * dice, and at 0 or fewer it's complete. Once a task; the GC records the cut on the card.
 * @param {ChatMessage} message The task card.
 * @param {Actor|null} actor
 * @returns {Promise<boolean>}
 */
async function useNotebook(message, actor) {
	const state = taskState(message);
	const notebook = actor ? notebookOf(actor) : null;
	if (!state || !notebook) return false;
	const { progress } = progressOf(message, state);
	if (!notebookOpen(state, progress, actor.uuid)) {
		warn("spycraft.complex.notebookClosed");
		return false;
	}
	const spent = await spendRuleUses(actor, notebook.rules);
	const done = await askOrRun(NOTEBOOK_QUERY, onNotebookQuery, { messageId: message.id, actor: actor.uuid, count: notebook.count });
	if (!done) {
		await refundRuleUses(actor, spent);
		warn("spycraft.complex.notebookClosed");
		return false;
	}
	const { takeAction } = await import("../actions/combat-actions.js");
	await takeAction(actor, "full");
	const after = cutChallenges(progress.need - progress.done - (progress.cut ?? 0), notebook.count);
	await postNote(actor, t(after.complete ? "spycraft.complex.notebookDone" : "spycraft.complex.notebookUsed", {
		name: actor.name, count: notebook.count, left: after.remaining, task: state.name || t("spycraft.complex.title")
	}));
	return true;
}

/**
 * The GC's side of The Notebook: record the cut while the task's still going, once for each holder. Active GC.
 * @param {{messageId: string, actor: string, count: number}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onNotebookQuery({ messageId, actor, count }, { user }) {
	const message = game.messages.get(messageId);
	const state = taskState(message);
	const holder = fromUuidSync(actor ?? "");
	if (!state || !holder?.testUserPermission(user, "OWNER")) return false;
	if (!notebookOpen(state, progressOf(message, state).progress, holder.uuid)) return false;
	const cut = cutChallenges(0, count).cut;
	if (!cut) return false;
	await amendTask(message, { cuts: [...(state.cuts ?? []), { by: holder.uuid, name: holder.name, count: cut }] });
	return true;
}

/**
 * Persistent (p32): before a Complex Task's first Challenge, its holder spends and rolls 1 action die, and may take 10
 * on that many of its Challenges without the time doubling. Once a task. The GC records the die on the task's card.
 * @param {ChatMessage} message The task card.
 * @returns {Promise<boolean>}
 */
async function usePersistent(message) {
	const state = taskState(message);
	const actor = fromUuidSync(state?.actor ?? "");
	if (!state || !actor?.isOwner || !actor.system?.featEffects?.persistentTask) return false;
	if (!persistentOpen(state, progressOf(message, state).progress.challenges)) {
		warn("spycraft.sureSuccess.persistentClosed");
		return false;
	}
	const spent = await spendRollerDice(actor, 1);
	if (spent === false) return false;
	const roll = await rollRollerDice(actor, 1);
	const recorded = await askOrRun(PERSISTENT_QUERY, onPersistentQuery, { messageId: message.id, actor: actor.uuid, count: roll.total });
	if (!recorded) {
		await refundRollerDice(actor, spent);
		warn("spycraft.sureSuccess.persistentClosed");
		return false;
	}
	await postNote(actor, t("spycraft.sureSuccess.persistentRolled", { name: actor.name, count: roll.total, task: state.name || t("spycraft.complex.title") }), { rolls: [roll] });
	return true;
}

/**
 * The GC's side of Persistent: record the die on the task while it's still before the first Challenge. Active GC.
 * @param {{messageId: string, actor: string, count: number}} data
 * @returns {Promise<boolean>}
 */
async function onPersistentQuery({ messageId, actor, count }) {
	const message = game.messages.get(messageId);
	const state = taskState(message);
	const holder = fromUuidSync(actor ?? "");
	if (!state || !holder || state.actor !== holder.uuid || !holder.system?.featEffects?.persistentTask) return false;
	if (!persistentOpen(state, progressOf(message, state).progress.challenges)) return false;
	await amendTask(message, { persistent: { by: holder.uuid, name: holder.name, count: Math.max(0, Math.trunc(Number(count)) || 0) } });
	return true;
}

/**
 * The clock passing a timed task's limit with the task still going fails it (p102). Active GC. Each client counts the
 * time left down itself (refreshCountdowns), so the card is written once, as the limit passes.
 */
async function tickTimedTasks() {
	const now = game.time.worldTime;
	for (const message of flaggedMessages(FLAG)) {
		const state = taskState(message);
		if (Number.isFinite(state?.deadline) && state.progress?.next && now > state.deadline) await syncTask(message);
	}
}

/** Called during init. */
export function registerTaskCard() {
	CONFIG.queries[PERSISTENT_QUERY] = onPersistentQuery;
	CONFIG.queries[NOTEBOOK_QUERY] = onNotebookQuery;
	Hooks.on("renderChatMessageHTML", activateTaskCard);
	watchLinkedChecks(FLAG, syncTask);
	onClockTick(tickTimedTasks);
	Hooks.on("updateWorldTime", () => refreshCountdowns(document));
	Hooks.on("createChatMessage", (message) => syncSubplotCard(message));
	Hooks.on("updateChatMessage", (message) => syncSubplotCard(message));
	Hooks.on("deleteChatMessage", (message) => syncSubplotCard(message, true));
}
