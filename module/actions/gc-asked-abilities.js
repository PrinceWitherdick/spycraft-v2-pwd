import { appendControls, flagState, postCard, postNote, renderCard, whisperTo } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { COVER_UP_SKILLS } from "../rules/class-abilities.js";
import { wholeNumber } from "../rules/modifiers.js";
import { SYSTEM_ID } from "../system-id.js";
import { askActiveGm } from "../queries.js";
import { playerAgents, spendGcDice, spendRollerDice } from "./action-dice.js";
import { ANY_CHECK, askFields, askWhom, registerCheckDialogPart, registerCheckSituation, skillChecks } from "./check.js";
import { automaticShift, changeDisposition } from "./disposition.js";
import { DISPOSITION_ORDER, dispositionSteps, undoHeldShift } from "../rules/disposition.js";
import { actorRules, epochs, registerActionPart } from "./feat-rules.js";
import { currentTargets, onClockTick, targetedActor } from "./scene.js";
import { registerMoraleExemption } from "./morale.js";

/**
 * Abilities whose answers are the GC's, given the state to keep (M126):
 * - Cold Read (Faceman, Pointman, Schemer, p36): a card naming the stranger and the questions (as many as the asker's
 *   starting action dice); the target, or the GC for an NPC, may refuse one for 1 action die, which the card counts.
 * - Intercept Communication (Pointman, Schemer, Snoop, p49): the place named, on a card the GC alone sees, whose
 *   Deliver button sends the asker the message and where it came from.
 * - True Believer (Advocate, p33): the targeted standard characters who hold the Advocate at Neutral or better, 10 a
 *   round up to 10 × the class level, are 2 grades friendlier for Cha minutes (or the scene, if it ends first), and
 *   they, the targeted special characters (taken as willing), the Advocate and the team are immune to Morale checks and
 *   take +4 synergy with the Advocate's By Any Means skills for those minutes.
 * - Cover-Up (Advocate, p32): the event named for the session; checks to learn about it take a roll-dialog box adding
 *   the Advocate's class level to the DC.
 */

/** The cards' flag. */
const FLAG = "askedAbility";

/** GM query that counts a Cold Read refusal for a target's player who doesn't own the card. */
const REFUSE_QUERY = `${SYSTEM_ID}.coldReadRefuse`;

/** The flags on an Advocate: a rally ({until, swayed, skills, level}) and this session's cover-ups ([{event, dc, session}]). */
const RALLY_FLAG = "trueBeliever";
const COVER_UP_FLAG = "coverUps";

/** How long the Advocate spends with their supporters to cover an event up, in hours (p33). */
const COVER_UP_HOURS = 4;

/** The grades True Believer improves a disposition by, and its reach a round (p33). */
const RALLY = Object.freeze({ steps: 2, perRound: 10 });

/** The checks Cover-Up's box is offered on: the Analysis, Investigation and Search checks the book names (p32;
 * F-260). Request checks take it in the Request dialog (module/actions/gear.js). */
const LEARNING_SKILLS = COVER_UP_SKILLS;

/* -------------------------------------------- */
/*  Cold Read (p36)                              */
/* -------------------------------------------- */

/**
 * Cold-read the character this user targets: refused with none.
 * @param {Actor} actor
 * @returns {Actor|false}
 */
function prepareColdRead(actor) {
	const target = targetedActor();
	if (!target || target === actor) {
		warn("spycraft.askedAbilities.coldRead.noTarget");
		return false;
	}
	return target;
}

/**
 * @param {Actor} actor
 * @param {object} rule
 * @param {Actor} target
 */
async function runColdRead(actor, rule, target) {
	const questions = wholeNumber(rule.value, { min: 1 });
	const state = { kind: "coldRead", by: actor.uuid, target: target.uuid, questions, refused: 0 };
	// The GCs, the asker and the target's owners: the target's player refuses questions from it (p36).
	return postAskedCard(actor, state, { mode: "gm", whisper: whisperTo({ owners: target }) });
}

/**
 * Cold Read with nothing targeted: the stranger may have no token, so the player names them (p36; F-268), as
 * Doublespeak's and Bald-Faced Lie's dialogs ask.
 * @param {Actor} _actor
 * @param {object} rule
 * @returns {Promise<{whom: string}|false>}
 */
async function prepareUntargetedColdRead(_actor, rule) {
	const form = await askWhom({ title: rule.label || rule.text, hint: t("spycraft.askedAbilities.coldRead.untargetedHint"), ok: t("spycraft.featRules.take") });
	return form?.whom ? { whom: form.whom } : false;
}

/**
 * The card for a stranger named: the GC answers, and refuses questions for them.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{whom: string}} state
 */
async function runUntargetedColdRead(actor, rule, { whom }) {
	const questions = wholeNumber(rule.value, { min: 1 });
	return postAskedCard(actor, { kind: "coldRead", by: actor.uuid, target: "", whom, questions, refused: 0 }, { mode: "gm" });
}

/**
 * Count one more question refused on a Cold Read card, once its action die is paid.
 * @param {ChatMessage} message
 * @returns {Promise<unknown>}
 */
async function countRefusal(message) {
	const current = flagState(message, FLAG);
	if (current?.kind !== "coldRead" || current.refused >= current.questions) return false;
	return rewriteAskedCard(message, { ...current, refused: current.refused + 1 });
}

/**
 * The GC's side of a refusal from a player who doesn't own the card: only the target's owner may refuse.
 * @param {{messageId: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onRefuseQuery({ messageId }, { user }) {
	const message = game.messages.get(messageId);
	const state = message ? flagState(message, FLAG) : null;
	const target = state?.target ? fromUuidSync(state.target) : null;
	if (!target || !(user.isGM || target.testUserPermission(user, "OWNER"))) return false;
	await countRefusal(message);
	return true;
}

/* -------------------------------------------- */
/*  Intercept Communication (p49)                */
/* -------------------------------------------- */

/**
 * Ask the one line an ability names: the place whose next message is intercepted, the event being covered up.
 * @param {string} kind The ability's key under spycraft.askedAbilities.
 * @param {string} icon
 * @param {string} field The line's name, and its label's key.
 * @returns {() => Promise<string|false>} The prepare step, refused with nothing typed.
 */
const askOneLine = (kind, icon, field) => async () => {
	const words = (key) => t(`spycraft.askedAbilities.${kind}.${key}`);
	const form = await askFields({ title: words("title"), icon, hint: words("hint"), fields: [{ name: field, label: words(field), text: true }] });
	return String(form?.[field] ?? "").trim() || false;
};

/**
 * @param {Actor} actor
 * @param {object} _rule
 * @param {string} place
 */
async function runIntercept(actor, _rule, place) {
	const state = { kind: "intercept", by: actor.uuid, place, delivered: false };
	return postAskedCard(actor, state, { mode: "gm" });
}

/* -------------------------------------------- */
/*  True Believer (p33)                          */
/* -------------------------------------------- */

/**
 * The Advocate's By Any Means skills: the options their ability's rules were chosen for.
 * @param {Actor} actor
 * @returns {string[]}
 */
const byAnyMeansSkills = (actor) => [...new Set(actorRules(actor)
	.filter((rule) => rule.kind === "modifier" && rule.field === "error" && rule.when?.skill && rule.option === rule.when.skill)
	.map((rule) => rule.when.skill))];

/**
 * Sway the targeted standard characters who hold the Advocate at Neutral or better, as many as the round allows.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {number} [options.level=1] The Advocate's class level: 10 × it may be swayed in all.
 * @param {string[]} [options.already] Those swayed before, who count toward the cap.
 * @param {string[]} [options.willing] The special characters who joined before.
 * @returns {Promise<{swayed: string[], moved: {uuid: string, steps: number}[], willing: string[]}>} The UUIDs swayed now,
 *   the steps each was moved, and the special characters who join now.
 */
async function swayTargets(actor, { level = 1, already = [], willing = [] } = {}) {
	const room = Math.max(0, Math.min(RALLY.perRound, Math.max(1, level) * RALLY.perRound - already.length));
	const neutral = DISPOSITION_ORDER.indexOf("neutral");
	// Its stored grade toward the Advocate, or its starting disposition without one.
	const gradeOf = (npc) => npc.system.dispositionToward?.(actor.id) ?? "neutral";
	const targeted = currentTargets().map(({ actor: npc }) => npc).filter((npc) => npc?.type === "npc");
	const targets = targeted.filter((npc) => !npc.system.special
		&& !already.includes(npc.uuid) && DISPOSITION_ORDER.indexOf(gradeOf(npc)) <= neutral).slice(0, room);
	const swayed = [];
	// [{uuid, steps}]: a flag keyed by uuid would split at its dots.
	const moved = [];
	for (const npc of targets) {
		const before = gradeOf(npc);
		// For the Cha minutes, undone as they run out (rallyEnds), whatever scenes end meanwhile: the book gives only the
		// minutes (p33; F-258). Kept as the mission's, so a mission ending first takes it back too.
		if (await automaticShift(npc, actor, RALLY.steps, { lasts: "mission" })) {
			swayed.push(npc.uuid);
			moved.push({ uuid: npc.uuid, steps: dispositionSteps(before, gradeOf(npc)) });
		}
	}
	// The special characters targeted are taken as willing: no disposition moves, and none count toward the 10 (p33; F-258).
	const joined = targeted.filter((npc) => npc.system.special && !willing.includes(npc.uuid)).map((npc) => npc.uuid);
	return { swayed, moved, willing: joined };
}

/**
 * The rally: the targeted standard characters swayed, and the rally kept on the Advocate for Cha minutes.
 * @param {Actor} actor
 * @param {object} rule Its `value` is the class level.
 */
async function runTrueBeliever(actor, rule) {
	const level = wholeNumber(rule.value, { min: 1 });
	const { swayed, moved, willing } = await swayTargets(actor, { level });
	const minutes = Math.max(1, Number(actor.system.attributes?.cha?.value) || 10);
	const rally = { until: game.time.worldTime + minutes * 60, swayed, moved, willing, skills: byAnyMeansSkills(actor), level };
	await actor.setFlag(SYSTEM_ID, RALLY_FLAG, rally);
	const state = { kind: "trueBeliever", by: actor.uuid, minutes, count: swayed.length, willing: willing.length };
	return postAskedCard(actor, state, {}, swayed);
}

/**
 * As a rally's minutes run out, the swayed characters' dispositions go back by what it moved them, if the mission's end
 * hasn't already undone it (p33; F-258). Active GC, on the clock's tick.
 */
async function rallyEnds() {
	const now = game.time.worldTime;
	for (const advocate of game.actors.filter((entry) => entry.type === "agent")) {
		const rally = advocate.getFlag(SYSTEM_ID, RALLY_FLAG);
		if (!rally || rally.ended || rally.until >= now) continue;
		for (const { uuid, steps } of Array.isArray(rally.moved) ? rally.moved : []) {
			const npc = fromUuidSync(uuid);
			if (!npc || !steps) continue;
			// Only what the mission still holds of it: a mission that ended took it back already.
			await changeDisposition(npc, advocate.id, (entry) => undoHeldShift(entry, steps, "mission"));
		}
		await advocate.setFlag(SYSTEM_ID, RALLY_FLAG, { ...rally, ended: true });
	}
}

/**
 * The rally a character is caught up in now: the Advocate's own, a teammate's, or a swayed character's.
 * @param {Actor} actor
 * @returns {{advocate: Actor, rally: object}|null}
 */
function rallyOf(actor) {
	const now = game.time.worldTime;
	let team = null;
	for (const advocate of game.actors.filter((entry) => entry.type === "agent")) {
		const rally = advocate.getFlag(SYSTEM_ID, RALLY_FLAG);
		if (!rally || rally.until < now) continue;
		team ??= new Set(playerAgents());
		const among = (list) => list?.includes(actor.uuid) || list?.includes(actor.token?.baseActor?.uuid);
		if (actor === advocate || (team.has(actor) && team.has(advocate)) || among(rally.swayed) || among(rally.willing)) return { advocate, rally };
	}
	return null;
}

/**
 * A rallied character is immune to Morale checks (p33), however the check is rolled (module/actions/morale.js).
 * @param {Actor} actor
 * @returns {import("./morale.js").MoraleExemption|null}
 */
function rallyExemption(actor) {
	const caught = rallyOf(actor);
	return caught ? { key: "spycraft.askedAbilities.trueBeliever.immune", data: { name: actor.name, by: caught.advocate.name } } : null;
}

/**
 * A rallied character takes +4 synergy with the By Any Means skills (p33).
 * @param {Actor} actor
 * @param {{skill: string}} context
 * @returns {object|null}
 */
function rallySituation(actor, { skill }) {
	const caught = rallyOf(actor);
	return caught?.rally.skills?.includes(skill) ? { synergy: 4, reason: t("spycraft.askedAbilities.trueBeliever.synergy", { by: caught.advocate.name }) } : null;
}

/* -------------------------------------------- */
/*  Cover-Up (p32)                               */
/* -------------------------------------------- */

/**
 * @param {Actor} actor
 * @param {object} rule Its `value` is the class level, the DC it adds.
 * @param {string} event
 */
async function runCoverUp(actor, rule, event) {
	const dc = wholeNumber(rule.value, { min: 1 });
	const session = epochs().session;
	const kept = (actor.getFlag(SYSTEM_ID, COVER_UP_FLAG) ?? []).filter((entry) => entry.session === session);
	await actor.setFlag(SYSTEM_ID, COVER_UP_FLAG, [...kept, { event, dc, session }]);
	// The 4 hours with the supporters pass on the game clock (p33; F-156).
	const { clockHoursLine } = await import("./own-gear.js");
	const state = { kind: "coverUp", by: actor.uuid, event, dc, clock: await clockHoursLine(actor, COVER_UP_HOURS) };
	return postAskedCard(actor, state, { mode: "gm" });
}

/** This session's cover-ups, everyone's: [{event, dc, by}]. */
function coverUpsNow() {
	const session = epochs().session;
	return game.actors.filter((actor) => actor.type === "agent").flatMap((actor) => (actor.getFlag(SYSTEM_ID, COVER_UP_FLAG) ?? [])
		.filter((entry) => entry.session === session).map((entry) => ({ ...entry, by: actor.name })));
}

/**
 * The choice of a covered-up event, for a check or Request that may learn about one (p32): none, then this session's.
 * @returns {{value: string, label: string}[]|null} Null with none covered up.
 */
export function coverUpOptions() {
	const entries = coverUpsNow();
	return entries.length ? [{ value: "", label: t("spycraft.askedAbilities.coverUp.none") }, ...entries.map((entry, index) => ({
		value: String(index), label: t("spycraft.askedAbilities.coverUp.option", { event: entry.event, dc: entry.dc, by: entry.by })
	}))] : null;
}

/**
 * The cover-up a dialog's choice names (coverUpOptions), or null.
 * @param {unknown} value
 * @returns {{event: string, dc: number, by: string}|null}
 */
export const coverUpChosen = (value) => (value !== undefined && value !== null && value !== "" ? coverUpsNow()[Number(value)] ?? null : null);

/** The roll dialog's box for a covered-up event, on checks that learn about one (p32). */
const COVER_UP_BOX = {
	applies: ({ skill }) => LEARNING_SKILLS.includes(skill) && coverUpsNow().length > 0,
	section: "dialogs/cover-up.hbs",
	context: () => ({ options: coverUpOptions() ?? [] })
};

/**
 * A check learning about a covered-up event: the Advocate's class level added to the DC (p32).
 * @param {Actor} _actor
 * @param {{form?: object}} context
 * @returns {object|null}
 */
function coverUpSituation(_actor, { form }) {
	const entry = coverUpChosen(form?.coverUp);
	return entry ? { addedDc: entry.dc, reason: t("spycraft.askedAbilities.coverUp.reason", { event: entry.event, dc: entry.dc, by: entry.by }) } : null;
}

/* -------------------------------------------- */
/*  The cards                                    */
/* -------------------------------------------- */

/**
 * A card's data for the tagged card.
 * @param {object} state
 * @param {string[]} [swayed]
 * @returns {object}
 */
function askedCard(state, swayed = []) {
	const by = fromUuidSync(state.by);
	const target = state.target ? fromUuidSync(state.target) : null;
	const lines = {
		coldRead: () => [
			t("spycraft.askedAbilities.coldRead.line", { name: by?.name ?? "", target: target?.name ?? state.whom ?? "", questions: state.questions }),
			...(state.refused ? [t("spycraft.askedAbilities.coldRead.refused", { count: state.refused, left: state.questions - state.refused })] : [])
		],
		intercept: () => [t(state.delivered ? "spycraft.askedAbilities.intercept.delivered" : "spycraft.askedAbilities.intercept.line", { name: by?.name ?? "", place: state.place })],
		trueBeliever: () => [
			t("spycraft.askedAbilities.trueBeliever.line", { name: by?.name ?? "", count: state.count ?? swayed.length, minutes: state.minutes }),
			...(state.willing ? [t("spycraft.askedAbilities.trueBeliever.willing", { count: state.willing })] : [])
		],
		coverUp: () => [t("spycraft.askedAbilities.coverUp.line", { name: by?.name ?? "", event: state.event, dc: state.dc }), state.clock].filter(Boolean)
	}[state.kind]?.() ?? [];
	return {
		kind: "asked", icon: "fa-solid fa-comment-dots", title: t(`spycraft.askedAbilities.${state.kind}.name`), tags: [],
		lines: lines.map((text) => ({ text }))
	};
}

/**
 * Post a card, keeping its state.
 * @param {Actor} actor
 * @param {object} state
 * @param {object} [options] As for postCard.
 * @param {string[]} [swayed]
 * @returns {Promise<ChatMessage>}
 */
async function postAskedCard(actor, state, options = {}, swayed = []) {
	return postCard(actor, await renderCard("tagged-card", askedCard(state, swayed)), { ...options, flags: { [FLAG]: state } });
}

/**
 * Draw a card again with its new state.
 * @param {ChatMessage} message
 * @param {object} next
 * @returns {Promise<ChatMessage>}
 */
async function rewriteAskedCard(message, next) {
	return message.update({ content: await renderCard("tagged-card", askedCard(next)), [`flags.${SYSTEM_ID}.${FLAG}`]: next });
}

/**
 * The cards' buttons: refusing a question, delivering an intercept, and keeping on speaking.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateAskedCard(message, html) {
	const state = flagState(message, FLAG);
	if (!state) return;
	const by = fromUuidSync(state.by);
	const target = state.target ? fromUuidSync(state.target) : null;
	const controls = [];
	// The target's player for an agent, the GC for an NPC: 1 action die a question ignored (p36).
	if (state.kind === "coldRead" && state.refused < state.questions && ((target?.type === "agent" && target.isOwner) || (target?.type !== "agent" && game.user.isGM))) {
		controls.push({ action: "refuse", icon: "fa-solid fa-hand", label: t("spycraft.askedAbilities.coldRead.refuse") });
	}
	if (state.kind === "intercept" && !state.delivered && game.user.isGM) controls.push({ action: "deliver", icon: "fa-solid fa-envelope-open-text", label: t("spycraft.askedAbilities.intercept.deliver") });
	if (state.kind === "trueBeliever" && by?.isOwner && (by.getFlag(SYSTEM_ID, RALLY_FLAG)?.until ?? 0) >= game.time.worldTime) {
		controls.push({ action: "speak", icon: "fa-solid fa-bullhorn", label: t("spycraft.askedAbilities.trueBeliever.speak") });
	}
	if (!controls.length) return;
	appendControls(html, controls, "askedAction", async (button) => {
		const current = flagState(game.messages.get(message.id) ?? message, FLAG);
		switch (button.dataset.askedAction) {
			case "refuse": {
				const paid = target?.type === "agent" ? await spendRollerDice(target, 1) : await spendGcDice(1);
				if (paid === false) return null;
				const card = game.messages.get(message.id) ?? message;
				return card.isOwner ? countRefusal(card) : askActiveGm(REFUSE_QUERY, { messageId: card.id });
			}
			case "deliver": {
				const form = await askFields({
					title: t("spycraft.askedAbilities.intercept.name"), icon: "fa-solid fa-envelope-open-text",
					fields: [{ name: "text", label: t("spycraft.askedAbilities.intercept.message"), text: true }, { name: "from", label: t("spycraft.askedAbilities.intercept.from"), text: true }]
				});
				if (!form) return null;
				await postNote(null, t("spycraft.askedAbilities.intercept.received", { place: current.place, text: form.text, from: form.from }), {
					whisper: whisperTo({ self: false, owners: by })
				});
				return rewriteAskedCard(message, { ...current, delivered: true });
			}
			case "speak": {
				const rally = by.getFlag(SYSTEM_ID, RALLY_FLAG);
				const { swayed, moved, willing } = await swayTargets(by, { level: rally.level ?? 1, already: rally.swayed ?? [], willing: rally.willing ?? [] });
				if (!swayed.length && !willing.length) return warn("spycraft.askedAbilities.trueBeliever.noneMore");
				const next = {
					...rally, swayed: [...(rally.swayed ?? []), ...swayed], moved: [...(Array.isArray(rally.moved) ? rally.moved : []), ...moved], willing: [...(rally.willing ?? []), ...willing]
				};
				await by.setFlag(SYSTEM_ID, RALLY_FLAG, next);
				// The card counts everyone swayed so far (F-258).
				const card = game.messages.get(message.id) ?? message;
				if (!card.isOwner) return null;
				return rewriteAskedCard(card, { ...current, count: next.swayed.length, willing: next.willing.length });
			}
			default:
				return null;
		}
	});
}

/** Called during init. */
export function registerAskedAbilities() {
	registerActionPart({
		field: "questions", posts: true, prepare: prepareColdRead, run: runColdRead,
		untargeted: { prepare: prepareUntargetedColdRead, run: runUntargetedColdRead }
	});
	registerActionPart({ field: "intercept", posts: true, prepare: askOneLine("intercept", "fa-solid fa-tower-broadcast", "place"), run: runIntercept });
	registerActionPart({ field: "rally", posts: true, run: runTrueBeliever });
	registerActionPart({ field: "coverUp", posts: true, prepare: askOneLine("coverUp", "fa-solid fa-user-secret", "event"), run: runCoverUp });
	registerMoraleExemption(rallyExemption);
	// Every check with the skills, an "Other use" too (p33; F-258).
	registerCheckSituation(ANY_CHECK, rallySituation, { quick: true, untyped: true });
	onClockTick(rallyEnds);
	registerCheckDialogPart(COVER_UP_BOX);
	for (const skill of LEARNING_SKILLS) registerCheckSituation(skillChecks(skill), coverUpSituation);
	CONFIG.queries[REFUSE_QUERY] = onRefuseQuery;
	Hooks.on("renderChatMessageHTML", activateAskedCard);
}
