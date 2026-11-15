import { flaggedMessages } from "../chat/cards.js";
import { registerCardControls } from "../chat/check-card.js";
import { checkTitle, signed, t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { DC_TABLES, cardReading } from "../rules/dc-tables.js";
import {
	COVER_UP,
	COVER_UP_EFFECTS,
	FACADES,
	OBSERVER_GROUPS,
	SEE_THROUGH,
	coverTask,
	coverUpEffects,
	facadeEdge,
	facadeObserver,
	forgeryForm,
	observerRows,
	recheckAfter,
	seesThrough,
	seesThroughForm,
	watchAfter
} from "../rules/falsify.js";
import { findCheck } from "../rules/checks-table.js";
import { OBSERVER_CHECKS } from "../rules/detection.js";
import { wholeNumber } from "../rules/modifiers.js";
import { SYSTEM_ID } from "../system-id.js";
import { amendTask, registerTaskPart, taskState } from "../chat/task-card.js";
import { askFields, chooseOption, registerCheckSituation, rollSkillCheck } from "./check.js";
import { storedTable } from "./dc-tables.js";
import { sceneCharacters } from "./scene.js";
import { actorRef, missionEpoch, patientOf, postResult, refuse, registerResult } from "./check-results.js";
import { keyOf } from "./hazards.js";

/**
 * Falsify's results that others check against (module/rules/falsify.js, p131–132):
 * - A Disguise or Forgery (other than a cover identity) has no DC. Its Apply keeps the result as a façade, and the
 *   checks that see through it roll against that result, with Tables 2.29–2.30's observer modifiers and the
 *   critical success's error range or the critical failure's threat range. The GC starts one from the façade's card,
 *   or rolls Notice/Awareness or Search/Perception aimed at the disguised character, or Authenticate or Examine
 *   Media with a forgery picked. The players never see the prompt.
 * - A Cover Up against an open Forensics task (module/chat/task-card.js) spends its margin on more Challenges, a
 *   higher DC or a wider error range there, and an error's sloppy effects take them away.
 *
 * Flags: a character's `disguise` (the façade they wear, for the mission), and a forger's `forgeries`, by the id of
 * the card that made each. Each façade keeps a record of the observers who've checked it.
 */

const DISGUISE_FLAG = "disguise";
const FORGERIES_FLAG = "forgeries";

/* -------------------------------------------- */
/*  Façades                                      */
/* -------------------------------------------- */

/**
 * @typedef {object} Facade What a Disguise or Forgery card left.
 * @property {string} id          The card's id.
 * @property {"disguise"|"forgery"} kind
 * @property {"item"|"media"} [form] A forgery's: a document or item, or doctored media.
 * @property {string} label       What's disguised or forged.
 * @property {string} by          The faker's UUID.
 * @property {string} [mission]   A disguise's mission: it comes off when the mission ends.
 * @property {number} result
 * @property {number} bonus       The faker's check bonus, for ties (p91).
 * @property {{group: string, row: string, count?: number}[]} picks The card's Table 2.29 or 2.30 rows: what they give each
 *   observer (facadeObserver), and the faker's own picks for an observer, to start from.
 * @property {string} tier         The card's, for its change to every check to see through it (facadeEdge, p132).
 * @property {Record<string, import("../rules/falsify.js").Watch>} watches By observer UUID, as a flag key (keyOf).
 */

/**
 * @typedef {{kind: "disguise"|"forgery", holder: string, id: string}} FacadeRef Where a façade is kept: on the disguised
 *   character, or the forger's list.
 */

/**
 * The façade a reference names, if it's still there.
 * @param {FacadeRef|null} ref
 * @returns {{facade: Facade, holder: Actor}|null}
 */
function facadeAt(ref) {
	const holder = ref ? fromUuidSync(ref.holder) : null;
	if (!holder) return null;
	const facade = ref.kind === "disguise" ? holder.getFlag(SYSTEM_ID, DISGUISE_FLAG) : holder.getFlag(SYSTEM_ID, FORGERIES_FLAG)?.[ref.id];
	if (!facade || facade.id !== ref.id) return null;
	// A disguise is worn for the mission it was made in.
	if (facade.kind === "disguise" && facade.mission && facade.mission !== missionEpoch()) return null;
	return { facade, holder };
}

/**
 * The disguise a character wears now.
 * @param {Actor|null} actor
 * @returns {FacadeRef|null}
 */
function disguiseOn(actor) {
	const facade = actor?.getFlag?.(SYSTEM_ID, DISGUISE_FLAG);
	const ref = facade ? { kind: "disguise", holder: actor.uuid, id: facade.id } : null;
	return facadeAt(ref) ? ref : null;
}

/**
 * Every forgery in the world of a form a check may see through.
 * @param {string} key "skill.check".
 * @returns {{ref: FacadeRef, facade: Facade, holder: Actor}[]}
 */
function forgeriesFor(key) {
	return game.actors.contents.flatMap((actor) => Object.values(actor.getFlag(SYSTEM_ID, FORGERIES_FLAG) ?? {})
		.filter((facade) => facade?.id && seesThroughForm(key, facade.form))
		.map((facade) => ({ ref: { kind: "forgery", holder: actor.uuid, id: facade.id }, facade, holder: actor })));
}

/**
 * Write a façade back where it's kept.
 * @param {FacadeRef} ref
 * @param {Actor} holder
 * @param {Facade} facade
 */
async function saveFacade(ref, holder, facade) {
	// A disguise is replaced whole, so a new one drops the old one's watches.
	if (ref.kind === "disguise") await holder.update({ [`flags.${SYSTEM_ID}.${DISGUISE_FLAG}`]: foundry.data.operators.ForcedReplacement.create(facade) });
	else await holder.update({ [`flags.${SYSTEM_ID}.${FORGERIES_FLAG}.${ref.id}`]: facade });
}

/** A façade's name for a line: "Mara's disguise" or the forged thing's own. */
const facadeName = (facade, holder) => (facade.kind === "disguise"
	? t("spycraft.facade.disguiseOf", { name: holder.name })
	: t("spycraft.facade.forgeryOf", { label: facade.label || t("spycraft.facade.unnamed"), name: fromUuidSync(facade.by)?.name ?? holder.name }));

/** Disguise (p131): the one disguised, the roller or the character aimed at. It has no DC. */
async function disguiseSituation(actor, { aimedAt }) {
	const patient = aimedAt && aimedAt !== actor && ["agent", "npc"].includes(aimedAt.type) ? aimedAt : actor;
	return {
		reason: t("spycraft.facade.disguiseReason", { name: patient.name }),
		state: { apply: { kind: "facade", by: "gm", noDc: true, facade: "disguise", patient: actorRef(patient) } }
	};
}

/** Forgery (p132): no DC but for a cover identity, whose Power Rating sets one; otherwise what's forged. */
async function forgerySituation(actor, { form }) {
	const picks = storedTable(form?.dcTable)?.picks ?? [];
	const row = picks.find((pick) => pick.group === "forgery")?.row ?? null;
	const kind = forgeryForm(row);
	// A cover identity's DC comes from Table 2.30; its unmasking is the GC's.
	if (!kind) return null;
	const asked = await askFields({
		title: t("spycraft.facade.forgeryTitle"), icon: "fa-solid fa-stamp",
		fields: [{ name: "label", label: t("spycraft.facade.forged"), text: true, value: "" }],
		ok: t("spycraft.check.roll")
	});
	if (!asked) return false;
	const label = asked.label.trim();
	return {
		reason: t("spycraft.facade.forgeryReason", { label: label || t("spycraft.facade.unnamed") }),
		state: { apply: { kind: "facade", by: "gm", noDc: true, facade: "forgery", form: kind, label, patient: actorRef(actor) } }
	};
}

/** Keep a Disguise or Forgery result as the DC to see through it (p131–132). */
async function applyFacade(message, state, tier) {
	const patient = patientOf(state);
	const faker = fromUuidSync(state.actor);
	if (!patient || !faker) return;
	const kind = state.apply.facade;
	const outcome = cardOutcome(state);
	/** @type {Facade} */
	const facade = {
		id: message.id, kind, label: state.apply.label ?? "", by: faker.uuid,
		...(kind === "forgery" ? { form: state.apply.form } : { mission: missionEpoch() }),
		result: outcome.result, bonus: outcome.bonus, picks: cardReading(state, kind)?.picks ?? [], tier,
		watches: {}
	};
	await saveFacade({ kind, holder: patient.uuid, id: message.id }, patient, facade);
	const name = facadeName(facade, patient);
	const observer = facadeObserver(kind, facade.picks);
	const edge = facadeEdge(tier);
	const lines = [t(`spycraft.facade.stands.${kind}`, { facade: name, result: facade.result })];
	if (observer.modifier || observer.error) lines.push(t("spycraft.tables.observerLine", { modifier: signed(observer.modifier), error: signed(observer.error) }));
	if (edge.error) lines.push(t("spycraft.facade.convincing", { error: edge.error }));
	if (edge.threat) lines.push(t("spycraft.facade.suspect", { threat: edge.threat }));
	if (edge.exposed) lines.push(t("spycraft.facade.exposed"));
	lines.push(t(`spycraft.facade.until.${kind}`));
	await postResult(patient, t(`spycraft.facade.title.${kind}`), lines, [], { mode: "gm" });
}

/**
 * The façade a check to see through one is made against: the one the GC started it from, the disguise the GC aimed
 * at, or for Authenticate and Examine Media a forgery the GC picks. Never on a player's client, which would give it
 * away.
 * @returns {Promise<FacadeRef|null|false>} False when the picker was closed.
 */
async function facadeFor(actor, key, { aimedAt, cardExtra }) {
	if (cardExtra?.facade) return cardExtra.facade;
	if (!game.user.isGM) return null;
	if (Object.values(OBSERVER_CHECKS).includes(key)) return aimedAt && aimedAt !== actor ? disguiseOn(aimedAt) : null;
	const forgeries = forgeriesFor(key).filter((entry) => entry.facade.by !== actor.uuid);
	if (!forgeries.length) return null;
	const choice = await chooseOption({
		title: t("spycraft.facade.pickTitle", { check: checkTitle(...key.split(".")) }), label: t("spycraft.facade.pick"),
		options: [
			{ value: "", label: t("spycraft.facade.genuine") },
			...forgeries.map((entry) => ({ value: entry.ref.id, label: facadeName(entry.facade, entry.holder) }))
		]
	});
	if (choice === null) return false;
	return forgeries.find((entry) => entry.ref.id === choice)?.ref ?? null;
}

/** Options for one of Tables 2.29–2.30's observer groups, with "none" first for the attitude. */
function groupOptions(table, group) {
	const rows = DC_TABLES[table].groups.find((entry) => entry.key === group)?.rows ?? [];
	return [
		...(group === "attitude" ? [{ value: "", label: t("spycraft.facade.noAttitude") }] : []),
		...rows.map((row) => ({ value: row.key, label: t(`spycraft.dcTables.${table}.groups.${group}.rows.${row.key}`) }))
	];
}

/**
 * A check to see through a façade (p132, p148, p158): its result is the DC, with the façade's and this observer's
 * modifiers. One who saw through it already knows; one it fooled with a critical failure never checks again.
 * @param {string} key
 */
function seeThroughSituation(key) {
	return async (actor, context) => {
		const ref = await facadeFor(actor, key, context);
		if (ref === false) return false;
		const found = facadeAt(ref);
		if (!found) return null;
		const { facade, holder } = found;
		const name = facadeName(facade, holder);
		const watch = facade.watches?.[keyOf(actor.uuid)];
		if (watch?.fooled) return refuse("spycraft.facade.fooledForGood", { name: actor.name, facade: name });
		if (watch?.seen) return refuse("spycraft.facade.alreadySeen", { name: actor.name, facade: name });
		const table = facade.kind;
		const rows = await askFields({
			title: t("spycraft.facade.observerTitle", { name: actor.name, facade: name }), icon: "fa-solid fa-eye",
			hint: t("spycraft.facade.observerHint"),
			fields: OBSERVER_GROUPS.map((group) => ({
				name: group, label: t(`spycraft.dcTables.${table}.groups.${group}.label`),
				options: groupOptions(table, group), value: facade.picks.find((pick) => pick.group === group)?.row ?? ""
			})),
			ok: t("spycraft.check.roll")
		});
		if (!rows) return false;
		const own = observerRows(facade.kind, rows);
		const picked = facadeObserver(facade.kind, facade.picks);
		const edge = facadeEdge(facade.tier);
		const modifier = own.modifier + picked.modifier;
		const error = own.error + picked.error + edge.error;
		const lines = [t("spycraft.facade.against", { facade: name, result: facade.result })];
		if (modifier || error) lines.push(t("spycraft.tables.observerLine", { modifier: signed(modifier), error: signed(error) }));
		if (edge.threat) lines.push(t("spycraft.facade.threatLine", { threat: signed(edge.threat) }));
		return {
			dc: facade.result,
			modifier,
			error,
			threat: edge.threat,
			reason: lines.join(" · "),
			state: { apply: { kind: "seeThrough", by: "gm", facade: ref, patient: actorRef(actor) } }
		};
	};
}

/** Whether the observer saw through, and when they look again if not (p132). */
async function applySeeThrough(message, state, tier) {
	const observer = patientOf(state);
	const found = facadeAt(state.apply.facade);
	if (!observer) return;
	if (!found) return warn("spycraft.facade.gone");
	const { facade, holder } = found;
	const outcome = cardOutcome(state);
	const seen = seesThrough({ result: outcome.result, bonus: outcome.bonus }, facade);
	const watch = watchAfter(facade.watches?.[keyOf(observer.uuid)] ?? null, { tier, seen });
	await saveFacade(state.apply.facade, holder, { ...facade, watches: { ...(facade.watches ?? {}), [keyOf(observer.uuid)]: watch } });
	const name = facadeName(facade, holder);
	const lines = [];
	if (seen) lines.push(t("spycraft.facade.seen", { name: observer.name, facade: name }));
	else if (watch.fooled) lines.push(t("spycraft.facade.fooled", { name: observer.name, facade: name }));
	else {
		const after = recheckAfter(watch.checks);
		lines.push(t("spycraft.facade.bought", { name: observer.name, facade: name }));
		lines.push(t(`spycraft.facade.recheck.${FACADES[facade.kind].unit}`, { count: after }));
	}
	await postResult(observer, t(`spycraft.facade.checkTitle.${facade.kind}`, { name: observer.name }), lines, [], { mode: "gm" });
}

/** The checks a façade may be seen through with, as options. */
const seeThroughOptions = (facade) => Object.keys(SEE_THROUGH)
	.filter((key) => SEE_THROUGH[key].includes(facade.kind) && (facade.kind === "disguise" || seesThroughForm(key, facade.form)))
	.map((key) => ({ value: key, label: checkTitle(...key.split(".")) }));

/**
 * The façade card's GC button: pick an observer on the scene and the check, and roll it against the façade.
 * @param {FacadeRef} ref
 */
async function startSeeThrough(ref) {
	const found = facadeAt(ref);
	if (!found) return warn("spycraft.facade.gone");
	const { facade, holder } = found;
	const tokens = sceneCharacters((token) => token.actor.uuid !== holder.uuid && token.actor.uuid !== facade.by);
	if (!tokens.length) return warn("spycraft.facade.noObservers");
	const form = await askFields({
		title: t("spycraft.facade.startTitle", { facade: facadeName(facade, holder) }), icon: "fa-solid fa-eye",
		fields: [
			{ name: "observer", label: t("spycraft.facade.observer"), options: tokens.map((token) => ({ value: token.actor.uuid, label: token.name })) },
			{ name: "check", label: t("spycraft.facade.check"), options: seeThroughOptions(facade) }
		],
		ok: t("spycraft.check.roll")
	});
	const observer = form ? fromUuidSync(form.observer) : null;
	if (!observer || !form.check) return;
	const [skill, check] = form.check.split(".");
	return rollSkillCheck(observer, skill, { check, attribute: findCheck(skill, check).attributes[0], cardExtra: { facade: ref } });
}

/* -------------------------------------------- */
/*  Cover Up (p131)                              */
/* -------------------------------------------- */

/**
 * The Forensics tasks still open in the chat log.
 * @returns {ChatMessage[]}
 */
const openForensics = () => flaggedMessages("complexTask").filter((message) => {
	const task = taskState(message);
	return task && task.skill === "analysis" && task.check === "forensics" && task.progress?.next;
}).reverse();

/** The Cover Up prompt's choices besides a Forensics task: covering tracks, and anything else. */
const TRACKS = "tracks";
const OTHER = "other";

/**
 * Cover Up: against an open Forensics task's Challenge DC, or covering the character's own tracks, whose result then
 * opposes the Tracking checks after them (p131, p169; M116); otherwise it's the GC's to settle.
 */
async function coverUpSituation() {
	const tasks = openForensics();
	const label = (message) => taskState(message).name || t("spycraft.complex.title");
	const id = await chooseOption({
		title: t("spycraft.coverUp.title"), label: t("spycraft.coverUp.task"),
		// The first is the default: the first open task, or with none, tampering the GC settles.
		options: [
			...tasks.map((message) => ({ value: message.id, label: label(message) })),
			...(tasks.length ? [] : [{ value: OTHER, label: t("spycraft.coverUp.other") }]),
			{ value: TRACKS, label: t("spycraft.coverUp.tracks") }
		]
	});
	if (!id) return false;
	if (id === TRACKS) return { reason: t("spycraft.coverUp.tracksReason"), state: { coveringTracks: true } };
	if (id === OTHER) return null;
	const task = taskState(game.messages.get(id));
	return {
		...(task.dc != null ? { dc: task.dc } : {}),
		reason: t("spycraft.coverUp.reason", { task: label(game.messages.get(id)) }),
		state: { apply: { kind: "coverUp", by: "gm", task: id } }
	};
}

/**
 * Ask how a cover-up's effects are spent: up to `count` steps between the three, each within its limits.
 * @param {string} title
 * @param {number} count
 * @param {string} hint
 * @returns {Promise<{challenges: number, dc: number, error: number}|null>}
 */
async function askSteps(title, count, hint) {
	const form = await askFields({
		title, icon: "fa-solid fa-broom", hint,
		fields: COVER_UP_EFFECTS.map((effect, index) => ({ name: effect, label: t(`spycraft.coverUp.effects.${effect}`), value: index < count ? 1 : 0, min: 0 })),
		ok: t("spycraft.coverUp.ok")
	});
	if (!form) return null;
	const steps = Object.fromEntries(COVER_UP_EFFECTS.map((effect) => [effect, wholeNumber(form[effect])]));
	if (COVER_UP_EFFECTS.reduce((sum, effect) => sum + steps[effect], 0) > count) {
		warn("spycraft.coverUp.tooMany", { count });
		return askSteps(title, count, hint);
	}
	return steps;
}

/**
 * A Cover Up's tampering or sloppy steps, from its result.
 * @param {object} state
 * @param {string} tier
 * @returns {{tampering: number, sloppy: number}}
 */
const coverUpSteps = (state, tier) => coverUpEffects(tier, { result: cardOutcome(state).result, dc: state.dc ?? 0, errorDice: state.errorDice ?? 0 });

/** How the margin is spent on the mystery, or the steps the GC takes off it after an error (p131). */
async function askCoverUp(message, state, tier) {
	const { tampering, sloppy } = coverUpSteps(state, tier);
	const count = tampering || sloppy;
	if (!count || !game.messages.get(state.apply.task ?? "")) return { steps: null };
	const steps = await askSteps(
		t(tampering ? "spycraft.coverUp.tamperTitle" : "spycraft.coverUp.sloppyTitle"), count,
		t(tampering ? "spycraft.coverUp.tamperHint" : "spycraft.coverUp.sloppyHint", { count })
	);
	return steps ? { steps } : null;
}

/** Spend the margin on the mystery, or take the GC's steps off it after an error (p131). */
async function applyCoverUp(message, state, tier, { steps }) {
	const roller = fromUuidSync(state.actor);
	const taskCard = game.messages.get(state.apply.task ?? "");
	const task = taskCard ? taskState(taskCard) : null;
	if (!roller || !task) return warn("spycraft.coverUp.gone");
	const outcome = cardOutcome(state);
	const { tampering, sloppy } = coverUpSteps(state, tier);
	const lines = [t("spycraft.coverUp.spotDc", { result: outcome.result })];
	const count = tampering || sloppy;
	if (count) {
		if (steps) {
			const sign = tampering ? 1 : -1;
			const baseError = findCheck("analysis", "forensics")?.error ?? 1;
			const covered = coverTask({ need: task.need, dc: task.dc, baseError, coverUp: task.coverUp }, {
				challenges: sign * steps.challenges, dc: sign * steps.dc, error: sign * steps.error
			});
			await amendTask(taskCard, { need: covered.need, dc: covered.dc, coverUp: covered.coverUp });
			const before = { challenges: 0, dc: 0, error: 0, ...(task.coverUp ?? {}) };
			for (const effect of COVER_UP_EFFECTS) {
				const change = covered.coverUp[effect] - before[effect];
				if (change) lines.push(t(`spycraft.coverUp.changed.${effect}`, { change: signed(change) }));
			}
		}
	}
	if (count && lines.length === 1) lines.push(t("spycraft.coverUp.unchanged"));
	if (!count) lines.push(t("spycraft.coverUp.nothing"));
	lines.push(t("spycraft.coverUp.limits", { challenges: COVER_UP.challenges.max, dc: COVER_UP.dc.max, error: COVER_UP.error.max }));
	await postResult(roller, t("spycraft.coverUp.cardTitle", { name: roller.name }), lines, [], { mode: "gm" });
}

/** Called during init. */
export function registerFalsify() {
	registerCheckSituation("falsify.disguise", disguiseSituation);
	registerCheckSituation("falsify.forgery", forgerySituation);
	registerCheckSituation("falsify.coverUp", coverUpSituation);
	for (const key of Object.keys(SEE_THROUGH)) registerCheckSituation(key, seeThroughSituation(key));
	registerResult("facade", { label: "spycraft.facade.apply", run: applyFacade });
	registerResult("seeThrough", { label: "spycraft.facade.applySee", run: applySeeThrough });
	registerResult("coverUp", { label: "spycraft.coverUp.apply", ask: askCoverUp, run: applyCoverUp });
	// A Cover Up's changes to a Forensics mystery: a line on its card, and the wider error range on its Challenges (p131).
	registerTaskPart("coverUp", {
		lines: ({ coverUp: { challenges = 0, dc = 0, error = 0 } }) => (challenges || dc || error
			? [{ text: t("spycraft.coverUp.taskLine", { challenges: signed(challenges), dc: signed(dc), error: signed(error) }) }] : []),
		error: (state) => state.coverUp.error ?? 0
	});
	// Once a façade is kept, the GC rolls an observer's check against it from its card.
	registerCardControls((message, state) => {
		const apply = state?.apply;
		if (!game.user.isGM || apply?.kind !== "facade" || !apply.applied) return [];
		const ref = { kind: apply.facade, holder: apply.patient?.uuid ?? "", id: message.id };
		if (!facadeAt(ref)) return [];
		return [{ action: "seeThrough", icon: "fa-solid fa-eye", label: t("spycraft.facade.start"), run: () => startSeeThrough(ref) }];
	});
}
