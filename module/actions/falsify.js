import { flaggedMessages, ownersAndGms, postNote } from "../chat/cards.js";
import { registerNoteAction } from "../chat/note-actions.js";
import { registerCardControls } from "../chat/check-card.js";
import { checkTitle, signed, t, warn } from "../i18n.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { DC_TABLES, cardReading } from "../rules/dc-tables.js";
import {
	COVER_UP,
	COVER_UP_EFFECTS,
	FACADES,
	OBSERVER_GROUPS,
	SEE_THROUGH,
	authenticateResult,
	coverTask,
	coverUpEffects,
	facadeEdge,
	facadeObserver,
	forgeryForm,
	observerRows,
	recheckAfter,
	recheckDue,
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
import { coverIdentityInUse } from "./feat-rules.js";
import { professionPoseInPlay } from "../rules/skills.js";
import { actorsInPlay, onClockTick, sceneCharacters } from "./scene.js";
import { isSpecialCharacter } from "../rules/sizing-up.js";

import { actorRef, missionEpoch, patientOf, postResult, refuse, registerResult } from "./check-results.js";
import { keyOf } from "./hazards.js";
import { replacementUpdate } from "../foundry-compat.js";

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
 * - Authenticate against something genuine reads Table 2.15's DC, and its Apply tells the examiner the verdict they
 *   believe, reversed on an error, with a threat's and critical success's questions about the maker (p112; M141). A
 *   player's check leaves the GC to say, on Apply, whether it was a forgery after all.
 * - An observer who bought a façade is due to look again after 1, 2, 4… hours (days for a forgery) on the clock: the GC
 *   is whispered a prompt with the "Someone checks it" button set to them (p132; M141).
 * - inDisguise tells module/actions/check-side-rules.js whether a check is made in or against a disguise, for the
 *   Profession bonus in its place (p148; M141).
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
 * @property {{uuid: string, name: string}|null} [as] Whom a disguise mimics, when its wearer said (1,000 Faces, p36).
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
 * The disguise a character wears now, with where it's kept.
 * @param {Actor|null} actor
 * @returns {{ref: FacadeRef, facade: Facade, holder: Actor}|null}
 */
function wornDisguise(actor) {
	const facade = actor?.getFlag?.(SYSTEM_ID, DISGUISE_FLAG);
	const ref = facade ? { kind: "disguise", holder: actor.uuid, id: facade.id } : null;
	const found = facadeAt(ref);
	return found ? { ref, ...found } : null;
}

/**
 * The disguise a character wears now.
 * @param {Actor|null} actor
 * @returns {FacadeRef|null}
 */
const disguiseOn = (actor) => wornDisguise(actor)?.ref ?? null;

/**
 * Every forgery in the world of a form a check may see through.
 * @param {string} key "skill.check".
 * @param {Actor[]} [characters] Every character that may keep one: the world's actors and every scene's unlinked
 *   tokens' own.
 * @returns {{ref: FacadeRef, facade: Facade, holder: Actor}[]}
 */
function forgeriesFor(key, characters = actorsInPlay({ allScenes: true })) {
	return characters.flatMap((actor) => Object.values(actor.getFlag(SYSTEM_ID, FORGERIES_FLAG) ?? {})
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
	if (ref.kind === "disguise") await holder.update(replacementUpdate(`flags.${SYSTEM_ID}.${DISGUISE_FLAG}`, facade));
	else await holder.update({ [`flags.${SYSTEM_ID}.${FORGERIES_FLAG}.${ref.id}`]: facade });
}

/** A façade's name for a line: "Mara's disguise" or the forged thing's own. */
const facadeName = (facade, holder) => (facade.kind === "disguise"
	? t("spycraft.facade.disguiseOf", { name: holder.name })
	: t("spycraft.facade.forgeryOf", { label: facade.label || t("spycraft.facade.unnamed"), name: fromUuidSync(facade.by)?.name ?? holder.name }));

/**
 * The disguise a character wears now, as 1,000 Faces reads it (p36; F-265): whom it mimics, if that was said.
 * @param {Actor|null} actor
 * @returns {{as: {uuid: string, name: string}|null}|null} Null when they wear none this mission.
 */
export function disguiseWorn(actor) {
	const worn = wornDisguise(actor);
	return worn ? { as: worn.facade.as ?? null } : null;
}

/** Whether a character holds 1,000 Faces, which takes a persona from a special character they've disguised themselves as (p36). */
const mimics = (actor) => (actor?.system?.rules ?? []).some((rule) => rule.kind === "action" && rule.newPersona?.from === "target");

/**
 * Disguise (p131): the one disguised, the roller or the character aimed at. It has no DC. A Faceman with 1,000 Faces
 * disguising themself says whom they mimic, if anyone on the scene, so the persona can be taken from them (p36; F-265).
 */
async function disguiseSituation(actor, { aimedAt }) {
	const patient = aimedAt && aimedAt !== actor && ["agent", "npc"].includes(aimedAt.type) ? aimedAt : actor;
	let as = null;
	if (patient === actor && mimics(actor)) {
		const people = [...new Map(sceneCharacters((token) => token.actor !== actor && isSpecialCharacter(token.actor))
			.map((token) => [token.actor.uuid, token])).values()];
		if (people.length) {
			const picked = await chooseOption({
				title: t("spycraft.facade.mimicTitle"), label: t("spycraft.facade.mimic"), hint: t("spycraft.facade.mimicHint"),
				options: [{ value: "", label: t("spycraft.facade.mimicNone") }, ...people.map((token) => ({ value: token.actor.uuid, label: token.name }))]
			});
			if (picked === null || picked === undefined) return false;
			const token = people.find((entry) => entry.actor.uuid === picked);
			as = token ? { uuid: token.actor.uuid, name: token.name } : null;
		}
	}
	return {
		reason: t("spycraft.facade.disguiseReason", { name: patient.name }),
		state: { apply: { kind: "facade", by: "gm", noDc: true, facade: "disguise", patient: actorRef(patient), ...(as ? { as } : {}) } }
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
		...(kind === "forgery" ? { form: state.apply.form } : { mission: missionEpoch(), as: state.apply.as ?? null }),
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
 * Ask the GC which forgery a check is made against, or none: the thing is genuine.
 * @param {{facade: Facade, holder: Actor, ref: FacadeRef}[]} forgeries
 * @param {string} check The check's title.
 * @returns {Promise<FacadeRef|null|undefined>} Null for something genuine; undefined when the picker was closed.
 */
async function pickForgery(forgeries, check) {
	const choice = await chooseOption({
		title: t("spycraft.facade.pickTitle", { check }), label: t("spycraft.facade.pick"),
		options: [
			{ value: "", label: t("spycraft.facade.genuine") },
			...forgeries.map((entry) => ({ value: entry.ref.id, label: facadeName(entry.facade, entry.holder) }))
		]
	});
	if (choice === null) return undefined;
	return forgeries.find((entry) => entry.ref.id === choice)?.ref ?? null;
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
	const picked = await pickForgery(forgeries, checkTitle(...key.split(".")));
	return picked === undefined ? false : picked;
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
		// Authenticate against something genuine, or against what a player can't know: Table 2.15's DC, and the verdict
		// on Apply, where the GC says whether a player's item was a forgery (p112; M141).
		if (!found) return key === AUTHENTICATE ? { state: { apply: { kind: "authenticate", by: "gm", patient: actorRef(actor), ...(game.user.isGM ? {} : { askFake: true }) } } } : null;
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

/**
 * An observer's check against a façade (p132; M141): whether they saw through, recorded with when they look again if
 * not, and the tier they read it at. One who bought a forgery reads a success as a failure to find anything wrong.
 * @param {object} state The check card's state.
 * @param {FacadeRef} ref
 * @param {{facade: Facade, holder: Actor}} found
 * @param {Actor} observer
 * @param {string} tier
 * @returns {Promise<{lines: string[], read: string}>}
 */
async function checkFacade(state, ref, found, observer, tier) {
	const outcome = cardOutcome(state);
	const seen = seesThrough({ result: outcome.result, bonus: outcome.bonus }, found.facade);
	const lines = await watchFacade(ref, found, observer, { tier, seen });
	return { lines, read: seen ? tier : succeeded(tier) ? "failure" : tier };
}

/** Whether the observer saw through, and when they look again if not (p132). */
async function applySeeThrough(message, state, tier) {
	const observer = patientOf(state);
	const found = facadeAt(state.apply.facade);
	if (!observer) return;
	if (!found) return warn("spycraft.facade.gone");
	const { lines, read } = await checkFacade(state, state.apply.facade, found, observer, tier);
	// An Authenticate check tells the examiner what they believe of it (p112; M141).
	if (`${state.skill}.${state.check}` === AUTHENTICATE) lines.push(...(await tellVerdict(observer, state, read, true)));
	await postResult(observer, t(`spycraft.facade.checkTitle.${found.facade.kind}`, { name: observer.name }), lines, [], { mode: "gm" });
}

/**
 * Record an observer's check against a façade, with when they're due to look again (p132; M141).
 * @param {FacadeRef} ref
 * @param {{facade: Facade, holder: Actor}} found
 * @param {Actor} observer
 * @param {{tier: string, seen: boolean}} check
 * @returns {Promise<string[]>} The GC's lines.
 */
async function watchFacade(ref, { facade, holder }, observer, { tier, seen }) {
	const unit = FACADES[facade.kind].unit;
	// The observer's UUID is kept with the record, since a token actor's key can't be turned back into one.
	const watch = { ...watchAfter(facade.watches?.[keyOf(observer.uuid)] ?? null, { tier, seen, now: game.time.worldTime, unit }), observer: observer.uuid };
	await saveFacade(ref, holder, { ...facade, watches: { ...(facade.watches ?? {}), [keyOf(observer.uuid)]: watch } });
	const name = facadeName(facade, holder);
	if (seen) return [t("spycraft.facade.seen", { name: observer.name, facade: name })];
	if (watch.fooled) return [t("spycraft.facade.fooled", { name: observer.name, facade: name })];
	return [t("spycraft.facade.bought", { name: observer.name, facade: name }), t(`spycraft.facade.recheck.${unit}`, { count: recheckAfter(watch.checks) })];
}

/* -------------------------------------------- */
/*  Authenticate (p112)                          */
/* -------------------------------------------- */

const AUTHENTICATE = "analysis.authenticate";

/**
 * Whisper an Authenticate check's examiner the verdict they believe, and give the GC the truth and the questions
 * (p112; M141). The examiner's owners never learn that an error reversed it.
 * @param {Actor} examiner
 * @param {object} state The card's.
 * @param {string} tier The tier to read the verdict at: a success that didn't see through a forgery as a failure.
 * @param {boolean} fake
 * @returns {Promise<string[]>} The GC's lines.
 */
async function tellVerdict(examiner, state, tier, fake) {
	const result = authenticateResult(tier, { fake, dice: state.threatDice ?? 0 });
	if (!result) return [];
	const believed = result.verdict ?? "unsure";
	const whisper = ownersAndGms(examiner);
	await postNote(examiner, t(`spycraft.authenticate.believes.${believed}`, { name: examiner.name }), { whisper });
	const lines = [t(fake ? "spycraft.authenticate.truth.fake" : "spycraft.authenticate.truth.genuine", { name: examiner.name, believes: t(`spycraft.authenticate.verdicts.${believed}`) })];
	if (result.wrong) lines.push(t("spycraft.authenticate.wrong"));
	if (result.questions) lines.push(t("spycraft.authenticate.questions", { name: examiner.name, count: result.questions }));
	return lines;
}

/**
 * For a player's Authenticate check, the GC says what was examined: something genuine, or one of the forgeries this
 * check may see through (p112). The GC's own check asked before it was rolled.
 * @returns {Promise<{facade: FacadeRef|null}|null>}
 */
async function askAuthenticate(message, state) {
	const examiner = fromUuidSync(state.apply.patient?.uuid ?? "");
	if (!state.apply.askFake || !examiner) return { facade: null };
	const forgeries = forgeriesFor(AUTHENTICATE).filter((entry) => entry.facade.by !== examiner.uuid);
	if (!forgeries.length) return { facade: null };
	const picked = await pickForgery(forgeries, checkTitle("analysis", "authenticate"));
	return picked === undefined ? null : { facade: picked };
}

/**
 * Authenticate's Apply against something genuine, or what the GC says a player examined (p112; M141): against a
 * forgery the check's result opposes the forger's, ties going to the higher bonus.
 */
async function applyAuthenticate(message, state, tier, { facade: ref }) {
	const examiner = patientOf(state);
	if (!examiner) return;
	const found = ref ? facadeAt(ref) : null;
	const { lines, read } = found ? await checkFacade(state, ref, found, examiner, tier) : { lines: [], read: tier };
	lines.push(...(await tellVerdict(examiner, state, read, Boolean(found))));
	await postResult(examiner, t("spycraft.authenticate.cardTitle", { name: examiner.name }), lines, [], { mode: "gm" });
}

/* -------------------------------------------- */
/*  A façade's next look (p132)                  */
/* -------------------------------------------- */

/** The flag on the GC's prompt that an observer is due to look at a façade again. */
const RECHECK_FLAG = "facadeRecheck";

/**
 * Every façade kept in the world, with where it's kept.
 * @param {Actor[]} characters Every character that may keep one.
 * @returns {{ref: FacadeRef, facade: Facade, holder: Actor}[]}
 */
function everyFacade(characters) {
	const disguises = characters.map(wornDisguise).filter(Boolean);
	// Notice/Awareness may see through any forgery, so it lists them all.
	return [...disguises, ...forgeriesFor("notice.awareness", characters)];
}

/**
 * Each clock tick, whisper the GC about each observer due to look at a façade again (p132; M141): a prompt, since
 * whether they spent the time in its presence is the GC's call.
 * @param {{inPlay: () => Actor[]}} tick The tick's one sweep of the characters in play, on every scene.
 */
async function promptRechecks({ inPlay }) {
	const now = game.time.worldTime;
	for (const { ref, facade, holder } of everyFacade(inPlay())) {
		const due = Object.entries(facade.watches ?? {}).filter(([, watch]) => recheckDue(watch, now));
		if (!due.length) continue;
		const watches = { ...facade.watches };
		for (const [key, watch] of due) {
			watches[key] = { ...watch, prompted: true };
			const observer = (watch.observer ? fromUuidSync(watch.observer) : null)
				?? game.actors.contents.find((actor) => keyOf(actor.uuid) === key) ?? null;
			await postNote(holder, t(`spycraft.facade.due.${FACADES[facade.kind].unit}`, { name: observer?.name ?? "—", facade: facadeName(facade, holder) }), {
				mode: "gm", flags: { [RECHECK_FLAG]: { ref, observer: observer?.uuid ?? "", used: false } }
			});
		}
		await saveFacade(ref, holder, { ...facade, watches });
	}
}

/**
 * Whether a check is made in, or against, a disguise or cover identity, for Profession to stand in for its bonus
 * (p148; M141): the Disguise check itself; Deception by someone in a disguise or cover identity; an observer's check
 * started from a disguise's card, or aimed at someone in one.
 * @param {Actor} actor
 * @param {string} key "skill.check".
 * @param {{aimedAt?: Actor|null, cardExtra?: object|null}} context
 * @returns {boolean}
 */
export function inDisguise(actor, key, { aimedAt = null, cardExtra = null } = {}) {
	const other = aimedAt && aimedAt !== actor ? aimedAt : null;
	return professionPoseInPlay(key, {
		wearing: Boolean(disguiseOn(actor)) || coverIdentityInUse(actor),
		facing: cardExtra?.facade?.kind === "disguise" || Boolean(other && (disguiseOn(other) || coverIdentityInUse(other)))
	});
}

/** The checks a façade may be seen through with, as options. */
const seeThroughOptions = (facade) => Object.keys(SEE_THROUGH)
	.filter((key) => SEE_THROUGH[key].includes(facade.kind) && (facade.kind === "disguise" || seesThroughForm(key, facade.form)))
	.map((key) => ({ value: key, label: checkTitle(...key.split(".")) }));

/**
 * The façade card's GC button: pick an observer on the scene and the check, and roll it against the façade.
 * @param {FacadeRef} ref
 */
async function startSeeThrough(ref, { observer: preset = "" } = {}) {
	const found = facadeAt(ref);
	if (!found) return warn("spycraft.facade.gone");
	const { facade, holder } = found;
	const tokens = sceneCharacters((token) => token.actor.uuid !== holder.uuid && token.actor.uuid !== facade.by);
	// One due to look again may be off this scene: they're offered all the same (p132; M141).
	const options = tokens.map((token) => ({ value: token.actor.uuid, label: token.name }));
	const due = preset && !options.some((option) => option.value === preset) ? fromUuidSync(preset) : null;
	if (due) options.unshift({ value: due.uuid, label: due.name });
	if (!options.length) return warn("spycraft.facade.noObservers");
	const form = await askFields({
		title: t("spycraft.facade.startTitle", { facade: facadeName(facade, holder) }), icon: "fa-solid fa-eye",
		fields: [
			{ name: "observer", label: t("spycraft.facade.observer"), options, value: preset || options[0].value },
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
	registerResult("authenticate", { label: "spycraft.authenticate.apply", ask: askAuthenticate, run: applyAuthenticate });
	// An observer due to look at a façade again: the GC's prompt, and its button (p132; M141).
	onClockTick(promptRechecks);
	registerNoteAction({
		flag: RECHECK_FLAG, query: `${SYSTEM_ID}.facadeRecheck`, owner: (state) => state.ref?.holder ?? "",
		offered: () => game.user.isGM,
		button: { action: "seeThrough", icon: "fa-solid fa-eye", label: () => t("spycraft.facade.start") },
		run: async (_message, state) => Boolean(await startSeeThrough(state.ref, { observer: state.observer }))
	});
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
