import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { checkName, checkTitle, checkUnitWord, t } from "../i18n.js";
import { CHECKS, findCheck } from "../rules/checks-table.js";
import { effectLengthened } from "../foundry-compat.js";
import { CHECK_UNIT_SECONDS, wholeTime } from "../rules/check-time.js";
import {
	CONCENTRATION_ERROR_GROWTH, CONCENTRATION_SITUATION_KINDS, concentrationDc, concentrationSpan, endsWithFight, interruptionCostsRound,
	interruptionCount, interruptionRound, interrupts, multitaskLong, recentDamage, sharesConcentration, weatherDistraction
} from "../rules/concentration.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { CONCENTRATION_TAG } from "../rules/checks.js";
import { SYSTEM_ID } from "../system-id.js";
import { ANY_CHECK, askFields, confirm, registerCheckSituation, rollSkillCheck } from "./check.js";
import { sceneWeather } from "./map-reading.js";
import { actorToken } from "./scene.js";
import { actorRef, postResult, refuse, registerResult, sceneEpoch } from "./check-results.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { onDamaged } from "./damage.js";
import { combatantOf, inCombat } from "./initiative.js";
import { registerMissionEnd, MISSION_END_ORDER } from "./mission-steps.js";

/**
 * Concentration (p103, p149). A check with the Concentration tag holds its
 * maker at it for its time: the `concentrating` status, which leaves them
 * flat-footed. Losing 5 or more vitality or any wounds interrupts the work,
 * and its owner gets a card to roll Resolve/Concentration, whose DC (Table
 * 2.37) the check works out from the hits taken. The GC applies its result:
 * the work goes on, or must start again. The status's flags hold the hits,
 * the interruptions and what a threat or critical success has earned; the
 * actor's `concentrationError` flag holds what errors add until a success or
 * the scene's end. Table 2.37's modifiers add up (M141): each condition
 * family held, and one row of each kind of situation, which the GC picks
 * from the prompt card (the record's `situations`). Until then the
 * Motion/Weather row is read from the scene's weather.
 *
 * How long the status lasts (module/rules/concentration.js concentrationSpan):
 * a check of one action leaves none. In a started fight, a time in minutes is
 * counted in rounds and ends with the fight at the latest, as does a time the
 * GC sets. Any other time, in a fight or out of one, is measured on the game
 * clock (the record's `clock`): the effect ends by itself when the clock
 * passes it, comes into a fight and out of one with what's left, and a card
 * says so, with the GC's buttons to end it or to call for a Concentration
 * check over a distraction (p149). Out of a fight, a time the GC sets holds
 * no one until the GC gives the time, from a card whispered to them. The
 * status also ends with its scene and with the mission, so none stands for
 * good where the clock isn't moved.
 */

/** The status, and the chat flags on the cards that ask for the check, tell of clock-timed work and ask its time. */
const STATUS = "concentrating";
const PROMPT_FLAG = "concentrationPrompt";
const NOTICE_FLAG = "concentrationNotice";
const TIME_FLAG = "concentrationTime";
const ERROR_FLAG = "concentrationError";

/** The units the GC may give a varying time in (askTime), largest last. */
const ASKED_UNITS = Object.freeze(["full", "minute", "hour", "day"]);

/**
 * A character's concentrating effect, if any.
 * @param {Actor} actor
 * @returns {ActiveEffect|null}
 */
const concentrationOf = (actor) => actor?.effects.find((effect) => effect.statuses.has(STATUS) && effect.active) ?? null;

/**
 * What the effect has kept: the hits taken, the last interruption's round and the count of consecutive ones, and
 * whether a threat (blinders) or critical success (immune) applies.
 * @param {ActiveEffect} effect
 * @returns {{message?: string, hits: {time: number, amount: number}[], interrupted?: {round: number|null, count: number},
 *   blinders?: boolean, immune?: boolean}}
 */
const recordOf = (effect) => ({ hits: [], ...(effect?.getFlag(SYSTEM_ID, "concentration") ?? {}) });

/**
 * What errors have added to a character's Concentration checks this scene (p149).
 * @param {Actor} actor
 * @returns {number}
 */
function errorGrowth(actor) {
	const record = actor.getFlag(SYSTEM_ID, ERROR_FLAG);
	return record?.scene === sceneEpoch() ? record.value ?? 0 : 0;
}

/**
 * The round an interruption of a character's work falls in (p149): their started fight's, or the game clock's.
 * @param {Actor} actor
 * @returns {{fight: string|null, round: number|null}}
 */
function roundOf(actor) {
	const combat = combatantOf(actor)?.combat;
	return interruptionRound({ fight: combat?.started ? combat.id : null, round: combat?.round ?? null, worldTime: game.time.worldTime });
}

/**
 * A length of time in words, such as "4 hours".
 * @param {number} seconds
 * @returns {string}
 */
function timeWords(seconds) {
	const { count, unit } = wholeTime(seconds);
	return `${count} ${checkUnitWord(count, unit)}`;
}

/**
 * Who sees a note about a check's work: only those who see the check's card, when that's hidden (p91), since the note
 * names the check and, by being there at all, says it didn't fail.
 * @param {ChatMessage} message The check's card.
 * @returns {{mode?: string, whisper?: string[]}} As for postCard.
 */
function noteAudience(message) {
	if (message.blind) return { mode: "blind" };
	return message.whisper?.length ? { mode: "gm", whisper: [...message.whisper] } : {};
}

/**
 * Whether this client holds a check's maker to its work: the roller's; for a blind check the active GC's, if there is
 * one, since a message's author always sees a note they post.
 * @param {ChatMessage} message The check's card.
 * @param {Actor} actor Its maker.
 * @returns {boolean}
 */
const holdsMaker = (message, actor) => (message.blind && game.users.activeGM ? game.user.isActiveGM : message.isAuthor && actor.isOwner);

/**
 * Hold those a check's card calls on to its work for a span (p103): its maker, and its target where the target must
 * concentrate too (Therapy, p145). Starting another such check abandons the first, since only one may be made at a
 * time; a check that failed leaves no work to keep at (F-038), while one with no DC yet, the GC's to set, may still
 * succeed. Work measured on the clock posts a card saying so (NOTICE_FLAG).
 * @param {ChatMessage} message The check's card.
 * @param {object} state Its state.
 * @param {Actor} actor Its maker.
 * @param {{kind: "rounds"|"clock"|"open", rounds?: number, seconds?: number, left?: number}} span concentrationSpan's.
 * @param {{all?: boolean}} [options] Hold both from this client (the GC's, giving a time), rather than the maker from
 *   the roller's (holdsMaker) and the target from the active GC's.
 */
async function holdFor(message, state, actor, span, { all = false } = {}) {
	const hold = async (held) => {
		if (concentrationOf(held)) await removeStatuses(held, [STATUS]);
		if (cardOutcome(state).success === false) return;
		const record = { message: message.id, hits: [], ...(span.kind === "clock" ? { clock: true } : {}) };
		const length = span.kind === "clock" ? { seconds: span.seconds } : { rounds: span.rounds ?? undefined, prompter: actor };
		if (!(await addStatus(held, STATUS, { ...length, flags: { concentration: record } })) || span.kind !== "clock") return;
		const data = { name: held.name, check: checkTitle(state.skill, state.check), time: timeWords(span.seconds) };
		const lines = [t("spycraft.concentration.held", data), ...(span.left > 0 ? [t("spycraft.concentration.heldSitting", { left: timeWords(span.left) })] : [])];
		// A blind check rolled with no GC on goes unsaid.
		if (message.blind && !game.user.isGM) return;
		await postNote(held, lines.join(" "), { ...noteAudience(message), flags: { [NOTICE_FLAG]: { actor: held.uuid } } });
	};
	if (all || holdsMaker(message, actor)) await hold(actor);
	if ((all || game.user.isActiveGM) && sharesConcentration(state.skill, state.check)) {
		const patient = fromUuidSync(state.apply?.patient?.uuid ?? "");
		if (patient && patient !== actor) await hold(patient);
	}
}

/**
 * A check card with the Concentration tag starts the work (p103), for as long as concentrationSpan gives. Runs for the
 * user who rolled it; a check whose target must concentrate too (Therapy, p145) holds them the same way, from the
 * active GC's client, which may change a character the roller doesn't own. Out of a fight, a time the GC sets holds
 * no one yet: the earlier work is given up, and the GC is asked the time (TIME_FLAG).
 * @param {ChatMessage} message
 */
async function onCheckPosted(message) {
	const state = cardState(message);
	if (!state?.skill || !state.check || state.attack || state.save || state.mode === "passive") return;
	const row = findCheck(state.skill, state.check);
	if (!row?.tags.includes(CONCENTRATION_TAG)) return;
	const actor = fromUuidSync(state.actor);
	if (!actor) return;
	const fight = inCombat(actor);
	// The card's own time, with what cut or stretched it; the table's when the card has none.
	const span = concentrationSpan(state.time ?? row.time, { fight });
	if (!span) return;
	if (span.kind !== "open" || fight) return holdFor(message, state, actor, span);
	if (!holdsMaker(message, actor)) return;
	if (concentrationOf(actor)) await removeStatuses(actor, [STATUS]);
	if (cardOutcome(state).success === false) return;
	await postNote(actor, t("spycraft.concentration.askTime", { name: actor.name, check: checkTitle(state.skill, state.check) }), {
		mode: "gm", flags: { [TIME_FLAG]: { message: message.id } }
	});
}

/**
 * The GC gives the time of a check whose time varies, made out of a fight (p103): its maker, and its target where
 * the target concentrates too, are held for it on the game clock. A time of one action holds no one.
 * @param {ChatMessage} asked The card that asks (TIME_FLAG).
 */
async function askTime(asked) {
	const message = game.messages.get(flagState(asked, TIME_FLAG)?.message ?? "");
	const state = message ? cardState(message) : null;
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor) return;
	const form = await askFields({
		title: t("spycraft.concentration.timeTitle", { name: actor.name }), icon: "fa-solid fa-hourglass-half",
		hint: t("spycraft.concentration.timeHint", { check: checkTitle(state.skill, state.check) }),
		fields: [
			{ name: "count", label: t("spycraft.concentration.timeCount"), value: 1, min: 1 },
			{ name: "unit", label: t("spycraft.concentration.timeUnit"), value: "hour", options: ASKED_UNITS.map((unit) => ({ value: unit, label: t(`spycraft.check.timeUnits.${unit}`) })) }
		],
		ok: t("spycraft.concentration.timeOk")
	});
	if (!form || !(form.unit in CHECK_UNIT_SECONDS) || !(Number(form.count) > 0)) return;
	// The card's multiplier on "the usual time" (a Cross-Check made actively, a Priority) is the GC's to count in.
	const span = concentrationSpan({ count: Math.floor(Number(form.count)), unit: form.unit }, { fight: false });
	await asked.update({ [`flags.${SYSTEM_ID}.${TIME_FLAG}.done`]: true });
	if (span) await holdFor(message, state, actor, span, { all: true });
}

/**
 * The check a character is concentrating on, by name, or null when they're concentrating on none: a check that needs
 * its target's attention too asks before it's made (Therapy, p145; module/actions/medicine.js).
 * @param {Actor} actor
 * @returns {string|null}
 */
export function concentratingOn(actor) {
	const effect = concentrationOf(actor);
	return effect ? ongoingName(effect) : null;
}

/**
 * A condition that leaves the character unable to act ends their work however it came (F-038): a hit's, onHurt's, or
 * a sleep gas's or a stun's with no damage. Active GM only.
 * @param {ActiveEffect} effect
 */
async function onCannotAct(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !actor.system.conditionEffects?.noActions || !concentrationOf(actor)) return;
	await removeStatuses(actor, [STATUS]);
}

/**
 * Damage that interrupts the work (p103): note the hit and the interruption, and ask the owner for a Concentration
 * check. Runs where the damage was applied.
 * @param {Actor} actor
 * @param {{vitality: number, wounds: number}} lost
 */
async function onHurt(actor, lost) {
	const effect = concentrationOf(actor);
	if (!effect) return;
	// Knocked out, dying or otherwise unable to act, the character's work simply ends (p340; F-038): no check is offered.
	if (actor.system.conditionEffects?.noActions) return removeStatuses(actor, [STATUS]);
	const record = recordOf(effect);
	const now = game.time.worldTime;
	record.hits = [...record.hits, { time: now, amount: lost.vitality + lost.wounds }].filter((hit) => now - hit.time <= 60);
	if (record.immune || !interrupts(lost)) return effect.setFlag(SYSTEM_ID, "concentration", record);
	await interrupt(actor, effect, record);
}

/**
 * The work is interrupted, by a hit or a distraction (p103, p149): note the round, make the work a round longer where
 * this is the round's first interruption, and ask the owner for a Concentration check.
 * @param {Actor} actor
 * @param {ActiveEffect} effect Their concentrating effect.
 * @param {object} record Its record, with any hit just taken.
 */
async function interrupt(actor, effect, record) {
	// Consecutive rounds of interruption raise the DC (p149); a second in the same round doesn't add a round. Out of a
	// fight the rounds are the game clock's.
	const at = roundOf(actor);
	const last = record.interrupted;
	record.interrupted = { ...at, count: interruptionCount(last, at) };
	// The interrupted round doesn't count toward the check's time (p103).
	const longer = interruptionCostsRound(last, at) ? effectLengthened(effect, 1) : {};
	await effect.update({ ...longer, [`flags.${SYSTEM_ID}.concentration`]: record });
	const { dc } = concentrationNow(actor, effect);
	await postNote(actor, t("spycraft.concentration.interrupted", { name: actor.name, dc }), {
		flags: { [PROMPT_FLAG]: { actor: actor.uuid } }
	});
}

/**
 * The GC calls for a Concentration check over a distraction, with no damage done (p149): an interruption like a hit's,
 * unless a critical success has put the character past them.
 * @param {Actor} actor
 */
async function distract(actor) {
	const effect = concentrationOf(actor);
	if (!effect) return;
	const record = recordOf(effect);
	if (record.immune) return postNote(actor, t("spycraft.concentration.immune", { name: actor.name }), { mode: "gm" });
	await interrupt(actor, effect, record);
}

/**
 * The situations a concentrating character's check counts (Table 2.37, p149; M141): the GC's picks, or with none yet
 * the Motion/Weather row the scene's weather reads as.
 * @param {Actor} actor
 * @param {ActiveEffect} effect
 * @returns {{motion: string, shouting: string, blast: string}}
 */
function situationsOf(actor, effect) {
	const picked = recordOf(effect).situations;
	if (picked) return { motion: "none", shouting: "none", blast: "none", ...picked };
	const scene = actorToken(actor)?.parent ?? canvas?.scene ?? null;
	return { motion: weatherDistraction(sceneWeather(scene)), shouting: "none", blast: "none" };
}

/**
 * A concentrating character's Concentration DC and error range now (p149, Table 2.37).
 * @param {Actor} actor
 * @param {ActiveEffect} effect
 * @returns {{dc: number, error: number}}
 */
function concentrationNow(actor, effect) {
	const record = recordOf(effect);
	const { dc, error } = concentrationDc({
		rounds: record.interrupted?.count ?? 0,
		damage: recentDamage(record.hits, game.time.worldTime, Boolean(record.blinders)),
		statuses: actor.statuses,
		situations: Object.values(situationsOf(actor, effect))
	});
	return { dc, error: error + errorGrowth(actor) };
}

/** Resolve/Concentration (p149): with the work interrupted, its DC and error range come from the hits taken. */
async function concentrationSituation(actor) {
	const effect = concentrationOf(actor);
	if (!effect) return null;
	const { dc, error } = concentrationNow(actor, effect);
	const named = Object.values(situationsOf(actor, effect)).filter((key) => key !== "none")
		.map((key) => t(`spycraft.concentration.situations.${key}`));
	const reason = [t("spycraft.concentration.reason"), ...(named.length ? [t("spycraft.concentration.situationLine", { situations: named.join(", ") })] : [])].join(" · ");
	return { dc, error, reason, state: { apply: { kind: "concentration", by: "gm", patient: actorRef(actor) } } };
}

/**
 * The GC's pick of Table 2.37's situations for a concentrating character (p149; M141): one row of each kind, the
 * Motion/Weather row starting from the scene's weather.
 * @param {Actor} actor
 */
async function pickSituations(actor) {
	const effect = concentrationOf(actor);
	if (!effect) return;
	const now = situationsOf(actor, effect);
	const form = await askFields({
		title: t("spycraft.concentration.situationsTitle", { name: actor.name }), icon: "fa-solid fa-wind",
		hint: t("spycraft.concentration.situationsHint"),
		fields: Object.entries(CONCENTRATION_SITUATION_KINDS).map(([kind, rows]) => ({
			name: kind, label: t(`spycraft.concentration.kinds.${kind}`), value: now[kind],
			options: [{ value: "none", label: t("spycraft.concentration.situations.none") }, ...rows.map((key) => ({ value: key, label: t(`spycraft.concentration.situations.${key}`) }))]
		})),
		ok: t("spycraft.concentration.situationsOk")
	});
	if (!form) return;
	const situations = Object.fromEntries(Object.entries(CONCENTRATION_SITUATION_KINDS).map(([kind, rows]) => [kind, rows.includes(form[kind]) ? form[kind] : "none"]));
	await effect.setFlag(SYSTEM_ID, "concentration", { ...recordOf(effect), situations });
}

/** The work goes on, or must start again (p149). */
async function applyConcentration(message, state, tier) {
	const actor = fromUuidSync(state.apply.patient?.uuid ?? "");
	const effect = concentrationOf(actor);
	if (!actor) return;
	const lines = [];
	if (succeeded(tier)) {
		if (effect) {
			const record = recordOf(effect);
			if (tier === "threat") record.blinders = true;
			if (tier === "criticalSuccess") record.immune = true;
			await effect.setFlag(SYSTEM_ID, "concentration", record);
		}
		if (errorGrowth(actor)) await actor.unsetFlag(SYSTEM_ID, ERROR_FLAG);
		lines.push(t(`spycraft.concentration.results.${tier}`, { name: actor.name }));
	} else {
		if (effect) await removeStatuses(actor, [STATUS]);
		if (tier === "error") await actor.setFlag(SYSTEM_ID, ERROR_FLAG, { scene: sceneEpoch(), value: errorGrowth(actor) + CONCENTRATION_ERROR_GROWTH });
		lines.push(t(`spycraft.concentration.results.${tier}`, { name: actor.name }));
	}
	await postResult(actor, t("spycraft.concentration.title", { name: actor.name }), lines);
}

/**
 * The prompt card's button: its owner rolls the Concentration check.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activatePrompt(message, html) {
	const state = flagState(message, PROMPT_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor?.isOwner || !concentrationOf(actor)) return;
	// The GC picks Table 2.37's situations before the roll (M141).
	const controls = [
		{ action: "roll", icon: "fa-solid fa-brain", label: t("spycraft.concentration.roll") },
		...(game.user.isGM ? [{ action: "situations", icon: "fa-solid fa-wind", label: t("spycraft.concentration.situationsButton") }] : [])
	];
	appendControls(html, controls, "concentrationAction",
		(button) => (button.dataset.concentrationAction === "situations" ? pickSituations(actor) : rollSkillCheck(actor, "resolve", { check: "concentration" })));
}

/**
 * The GC's buttons on the card that tells of work measured on the clock: end it, or call for a Concentration check
 * over a distraction (p149). Gone once the character is no longer concentrating.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateNotice(message, html) {
	const state = flagState(message, NOTICE_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!game.user.isGM || !actor || !concentrationOf(actor)) return;
	appendControls(html, [
		{ action: "distract", icon: "fa-solid fa-bolt", label: t("spycraft.concentration.distract") },
		{ action: "end", icon: "fa-solid fa-xmark", label: t("spycraft.concentration.end") }
	], "concentrationNotice", (button) => (button.dataset.concentrationNotice === "end" ? removeStatuses(actor, [STATUS]) : distract(actor)));
}

/**
 * The GC's button on the card that asks a varying check's time (askTime), until it's answered.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateTime(message, html) {
	const state = flagState(message, TIME_FLAG);
	if (!game.user.isGM || !state || state.done) return;
	appendControls(html, [{ action: "time", icon: "fa-solid fa-hourglass-half", label: t("spycraft.concentration.timeButton") }], "concentrationTime",
		() => askTime(message));
}

/**
 * A fight's end ends work held to it: work counted in its rounds, or with no end set. Work measured on the clock
 * goes on with what's left (endsWithFight). The active GC's client.
 * @param {Combat} combat
 */
async function onCombatEnds(combat) {
	if (!game.user.isActiveGM) return;
	for (const combatant of combat.combatants) {
		const effect = combatant.actor ? concentrationOf(combatant.actor) : null;
		if (effect && endsWithFight(recordOf(effect))) await removeStatuses(combatant.actor, [STATUS]);
	}
}

/**
 * The mission's end: no agent is still at a Concentration check. The scene's end clears the rest (the status's
 * `endsWithScene`, module/actions/condition-play.js).
 * @param {{agents: Actor[]}} context
 */
async function endMissionWork({ agents }) {
	for (const actor of new Set(agents)) {
		if (actor.statuses?.has(STATUS)) await removeStatuses(actor, [STATUS]);
	}
}

/**
 * The check a character is concentrating on, by its card, for the words.
 * @param {ActiveEffect} effect
 * @returns {string}
 */
function ongoingName(effect) {
	const state = cardState(game.messages.get(recordOf(effect).message ?? ""));
	return state?.skill ? checkTitle(state.skill, state.check) : t("spycraft.concentration.ongoingUnknown");
}

/**
 * One Concentration check at a time (p103; M116): while concentrating, another check with the tag can't be made by
 * multi-tasking, and making one otherwise gives up the first, which the player confirms.
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 * @param {string} key
 * @returns {Promise<false|null>}
 */
async function oneAtATime(actor, { form, tags }, key) {
	const effect = concentrationOf(actor);
	if (!effect || !(tags ?? findCheck(...key.split("."))?.tags ?? []).includes(CONCENTRATION_TAG)) return null;
	const data = { name: actor.name, check: checkName(key), ongoing: ongoingName(effect) };
	if (form?.multitasking) return refuse("spycraft.concentration.oneAtATime", data);
	return (await confirm(t("spycraft.concentration.dropTitle", data), t("spycraft.concentration.drop", data))) ? null : false;
}

/**
 * Multi-tasking needs one of the two checks to take a full round or more (p100; M116): a shorter check made by
 * multi-tasking asks whether the other one does, unless the character is concentrating on one that long.
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 * @param {string} key
 * @returns {Promise<false|null>}
 */
async function multitaskSituation(actor, { form }, key) {
	if (!form?.multitasking || multitaskLong(findCheck(...key.split("."))?.time) || concentrationOf(actor)) return null;
	const data = { name: actor.name, check: checkName(key) };
	return (await confirm(t("spycraft.concentration.multitaskTitle", data), t("spycraft.concentration.multitask", data))) ? null : false;
}

/** Called during init. */
export function registerConcentration() {
	for (const row of CHECKS.filter((entry) => entry.tags.includes(CONCENTRATION_TAG))) {
		registerCheckSituation(`${row.skill}.${row.key}`, oneAtATime, { order: -1 });
	}
	registerCheckSituation(ANY_CHECK, multitaskSituation, { order: -1 });
	registerCheckSituation("resolve.concentration", concentrationSituation);
	registerResult("concentration", { label: "spycraft.concentration.apply", run: applyConcentration });
	onDamaged(onHurt);
	Hooks.on("createChatMessage", (message) => onCheckPosted(message).catch((error) => console.error(error)));
	Hooks.on("renderChatMessageHTML", activatePrompt);
	Hooks.on("renderChatMessageHTML", activateNotice);
	Hooks.on("renderChatMessageHTML", activateTime);
	registerMissionEnd(endMissionWork, { order: MISSION_END_ORDER.concentration });
	Hooks.on("deleteCombat", (combat) => onCombatEnds(combat).catch((error) => console.error(error)));
	Hooks.on("createActiveEffect", (effect) => onCannotAct(effect).catch((error) => console.error(error)));
}
