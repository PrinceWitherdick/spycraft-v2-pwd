import { appendControls, flagState, postCard, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";
import { askActiveGm } from "../queries.js";
import { playerAgents, spendGcDice, spendRollerDice } from "./action-dice.js";
import { ANY_CHECK, askFields, registerCheckDialogPart, registerCheckSituation } from "./check.js";
import { automaticShift } from "./disposition.js";
import { DISPOSITION_ORDER } from "../rules/disposition.js";
import { actorRules, epochs, registerActionPart } from "./feat-rules.js";
import { targetedActor } from "./scene.js";

/**
 * Abilities whose answers are the GC's, given the state to keep (M126):
 * - Cold Read (Faceman, Pointman, Schemer, p36): a card naming the stranger and the questions (as many as the asker's
 *   starting action dice); the target, or the GC for an NPC, may refuse one for 1 action die, which the card counts.
 * - Intercept Communication (Pointman, Schemer, Snoop, p49): the place named, on a card the GC alone sees, whose
 *   Deliver button sends the asker the message and where it came from.
 * - True Believer (Advocate, p33): the targeted standard characters who hold the Advocate at Neutral or better, 10 a
 *   round up to 10 × the class level, are 2 grades friendlier for the scene, and they, the Advocate and the team are
 *   immune to Morale checks and take +4 synergy with the Advocate's By Any Means skills for Cha minutes.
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

/** The grades True Believer improves a disposition by, and its reach a round (p33). */
const RALLY = Object.freeze({ steps: 2, perRound: 10 });

/** The checks Cover-Up's box is offered on: those that learn about an event (p32). */
const LEARNING_SKILLS = Object.freeze(["investigation", "analysis", "networking", "streetwise", "bureaucracy"]);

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
	const questions = Math.max(1, Math.trunc(Number(rule.value)) || 1);
	const state = { kind: "coldRead", by: actor.uuid, target: target.uuid, questions, refused: 0 };
	// The GCs, the asker and the target's owners: the target's player refuses questions from it (p36).
	const whisper = [...new Set([game.user.id, ...game.users.filter((user) => user.isGM || target.testUserPermission(user, "OWNER")).map((user) => user.id)])];
	return postCard(actor, await renderCard("tagged-card", askedCard(state)), { mode: "gm", whisper, flags: { [FLAG]: state } });
}

/**
 * Count one more question refused on a Cold Read card, once its action die is paid.
 * @param {ChatMessage} message
 * @returns {Promise<unknown>}
 */
async function countRefusal(message) {
	const current = flagState(message, FLAG);
	if (current?.kind !== "coldRead" || current.refused >= current.questions) return false;
	const next = { ...current, refused: current.refused + 1 };
	return message.update({ content: await renderCard("tagged-card", askedCard(next)), [`flags.${SYSTEM_ID}.${FLAG}`]: next });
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
 * Ask the place whose next message is intercepted.
 * @returns {Promise<string|false>}
 */
async function prepareIntercept() {
	const form = await askFields({
		title: t("spycraft.askedAbilities.intercept.title"), icon: "fa-solid fa-tower-broadcast", hint: t("spycraft.askedAbilities.intercept.hint"),
		fields: [{ name: "place", label: t("spycraft.askedAbilities.intercept.place"), text: true }]
	});
	const place = String(form?.place ?? "").trim();
	return place || false;
}

/**
 * @param {Actor} actor
 * @param {object} _rule
 * @param {string} place
 */
async function runIntercept(actor, _rule, place) {
	const state = { kind: "intercept", by: actor.uuid, place, delivered: false };
	return postCard(actor, await renderCard("tagged-card", askedCard(state)), { mode: "gm", flags: { [FLAG]: state } });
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
 * @returns {Promise<string[]>} The UUIDs swayed now.
 */
async function swayTargets(actor, { level = 1, already = [] } = {}) {
	const room = Math.max(0, Math.min(RALLY.perRound, Math.max(1, level) * RALLY.perRound - already.length));
	const neutral = DISPOSITION_ORDER.indexOf("neutral");
	// Its stored grade toward the Advocate, or its starting disposition without one.
	const gradeOf = (npc) => npc.system.dispositionToward?.(actor.id) ?? "neutral";
	const targets = [...(game.user.targets ?? [])].map((token) => token.actor).filter((npc) => npc?.type === "npc" && !npc.system.special
		&& !already.includes(npc.uuid) && DISPOSITION_ORDER.indexOf(gradeOf(npc)) <= neutral).slice(0, room);
	const swayed = [];
	for (const npc of targets) if (await automaticShift(npc, actor, RALLY.steps, { lasts: "scene" })) swayed.push(npc.uuid);
	return swayed;
}

/**
 * The rally: the targeted standard characters swayed, and the rally kept on the Advocate for Cha minutes.
 * @param {Actor} actor
 * @param {object} rule Its `value` is the class level.
 */
async function runTrueBeliever(actor, rule) {
	const level = Math.max(1, Math.trunc(Number(rule.value)) || 1);
	const swayed = await swayTargets(actor, { level });
	const minutes = Math.max(1, Number(actor.system.attributes?.cha?.value) || 10);
	const rally = { until: game.time.worldTime + minutes * 60, swayed, skills: byAnyMeansSkills(actor), level };
	await actor.setFlag(SYSTEM_ID, RALLY_FLAG, rally);
	const state = { kind: "trueBeliever", by: actor.uuid, minutes };
	return postCard(actor, await renderCard("tagged-card", askedCard(state, swayed)), { flags: { [FLAG]: state } });
}

/**
 * The rally a character is caught up in now: the Advocate's own, a teammate's, or a swayed character's.
 * @param {Actor} actor
 * @returns {{advocate: Actor, rally: object}|null}
 */
function rallyOf(actor) {
	const now = game.time.worldTime;
	for (const advocate of game.actors.filter((entry) => entry.type === "agent")) {
		const rally = advocate.getFlag(SYSTEM_ID, RALLY_FLAG);
		if (!rally || rally.until < now) continue;
		const team = playerAgents().includes(actor) && playerAgents().includes(advocate);
		if (actor === advocate || team || rally.swayed?.includes(actor.uuid) || rally.swayed?.includes(actor.token?.baseActor?.uuid)) return { advocate, rally };
	}
	return null;
}

/**
 * A rallied character is immune to Morale checks and takes +4 synergy with the By Any Means skills (p33).
 * @param {Actor} actor
 * @param {{skill: string, check: string}} context
 * @returns {object|false|null}
 */
function rallySituation(actor, { skill, check }) {
	const caught = rallyOf(actor);
	if (!caught) return null;
	if (skill === "resolve" && check === "morale") {
		warn("spycraft.askedAbilities.trueBeliever.immune", { name: actor.name, by: caught.advocate.name });
		return false;
	}
	return caught.rally.skills?.includes(skill) ? { synergy: 4, reason: t("spycraft.askedAbilities.trueBeliever.synergy", { by: caught.advocate.name }) } : null;
}

/* -------------------------------------------- */
/*  Cover-Up (p32)                               */
/* -------------------------------------------- */

/**
 * Ask the event being covered up.
 * @returns {Promise<string|false>}
 */
async function prepareCoverUp() {
	const form = await askFields({
		title: t("spycraft.askedAbilities.coverUp.title"), icon: "fa-solid fa-user-secret", hint: t("spycraft.askedAbilities.coverUp.hint"),
		fields: [{ name: "event", label: t("spycraft.askedAbilities.coverUp.event"), text: true }]
	});
	const event = String(form?.event ?? "").trim();
	return event || false;
}

/**
 * @param {Actor} actor
 * @param {object} rule Its `value` is the class level, the DC it adds.
 * @param {string} event
 */
async function runCoverUp(actor, rule, event) {
	const dc = Math.max(1, Math.trunc(Number(rule.value)) || 1);
	const session = epochs().session;
	const kept = (actor.getFlag(SYSTEM_ID, COVER_UP_FLAG) ?? []).filter((entry) => entry.session === session);
	await actor.setFlag(SYSTEM_ID, COVER_UP_FLAG, [...kept, { event, dc, session }]);
	const state = { kind: "coverUp", by: actor.uuid, event, dc };
	return postCard(actor, await renderCard("tagged-card", askedCard(state)), { mode: "gm", flags: { [FLAG]: state } });
}

/** This session's cover-ups, everyone's: [{event, dc, by}]. */
function coverUpsNow() {
	const session = epochs().session;
	return game.actors.filter((actor) => actor.type === "agent").flatMap((actor) => (actor.getFlag(SYSTEM_ID, COVER_UP_FLAG) ?? [])
		.filter((entry) => entry.session === session).map((entry) => ({ ...entry, by: actor.name })));
}

/** The roll dialog's box for a covered-up event, on checks that learn about one (p32). */
const COVER_UP_BOX = {
	applies: ({ skill }) => LEARNING_SKILLS.includes(skill) && coverUpsNow().length > 0,
	section: "dialogs/cover-up.hbs",
	context: () => ({ options: [{ value: "", label: t("spycraft.askedAbilities.coverUp.none") }, ...coverUpsNow().map((entry, index) => ({
		value: String(index), label: t("spycraft.askedAbilities.coverUp.option", { event: entry.event, dc: entry.dc, by: entry.by })
	}))] })
};

/**
 * A check learning about a covered-up event: the Advocate's class level added to the DC (p32).
 * @param {Actor} _actor
 * @param {{form?: object}} context
 * @returns {object|null}
 */
function coverUpSituation(_actor, { form }) {
	const entry = form?.coverUp !== undefined && form.coverUp !== "" ? coverUpsNow()[Number(form.coverUp)] : null;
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
			t("spycraft.askedAbilities.coldRead.line", { name: by?.name ?? "", target: target?.name ?? "", questions: state.questions }),
			...(state.refused ? [t("spycraft.askedAbilities.coldRead.refused", { count: state.refused, left: state.questions - state.refused })] : [])
		],
		intercept: () => [t(state.delivered ? "spycraft.askedAbilities.intercept.delivered" : "spycraft.askedAbilities.intercept.line", { name: by?.name ?? "", place: state.place })],
		trueBeliever: () => [t("spycraft.askedAbilities.trueBeliever.line", { name: by?.name ?? "", count: swayed.length, minutes: state.minutes })],
		coverUp: () => [t("spycraft.askedAbilities.coverUp.line", { name: by?.name ?? "", event: state.event, dc: state.dc })]
	}[state.kind]?.() ?? [];
	return {
		kind: "asked", icon: "fa-solid fa-comment-dots", title: t(`spycraft.askedAbilities.${state.kind}.name`), tags: [],
		lines: lines.map((text) => ({ text }))
	};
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
				const owners = game.users.filter((user) => by && by.testUserPermission(user, "OWNER")).map((user) => user.id);
				await ChatMessage.implementation.create({
					content: `<p>${foundry.utils.escapeHTML(t("spycraft.askedAbilities.intercept.received", { place: current.place, text: form.text, from: form.from }))}</p>`,
					whisper: [...new Set([...owners, ...game.users.filter((user) => user.isGM).map((user) => user.id)])]
				});
				const next = { ...current, delivered: true };
				return message.update({ content: await renderCard("tagged-card", askedCard(next)), [`flags.${SYSTEM_ID}.${FLAG}`]: next });
			}
			case "speak": {
				const rally = by.getFlag(SYSTEM_ID, RALLY_FLAG);
				const swayed = await swayTargets(by, { level: rally.level ?? 1, already: rally.swayed ?? [] });
				if (!swayed.length) return warn("spycraft.askedAbilities.trueBeliever.noneMore");
				return by.setFlag(SYSTEM_ID, RALLY_FLAG, { ...rally, swayed: [...(rally.swayed ?? []), ...swayed] });
			}
			default:
				return null;
		}
	});
}

/** Called during init. */
export function registerAskedAbilities() {
	registerActionPart({ field: "questions", posts: true, prepare: prepareColdRead, run: runColdRead });
	registerActionPart({ field: "intercept", posts: true, prepare: prepareIntercept, run: runIntercept });
	registerActionPart({ field: "rally", posts: true, run: runTrueBeliever });
	registerActionPart({ field: "coverUp", posts: true, prepare: prepareCoverUp, run: runCoverUp });
	registerCheckSituation(ANY_CHECK, rallySituation);
	registerCheckDialogPart(COVER_UP_BOX);
	for (const skill of LEARNING_SKILLS) registerCheckSituation(`${skill}.*`, coverUpSituation);
	CONFIG.queries[REFUSE_QUERY] = onRefuseQuery;
	Hooks.on("renderChatMessageHTML", activateAskedCard);
}
