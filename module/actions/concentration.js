import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { checkName, checkTitle, t } from "../i18n.js";
import { CHECKS, findCheck } from "../rules/checks-table.js";
import {
	CONCENTRATION_ERROR_GROWTH, CONCENTRATION_SITUATION_KINDS, concentrationDc, concentrationRounds, interrupts, multitaskLong, recentDamage,
	sharesConcentration, weatherDistraction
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

/**
 * Concentration (p103, p149). A check with the Concentration tag rolled in a
 * fight that has started holds its maker at it for its time: the
 * `concentrating` status, which leaves them flat-footed. Losing 5 or more
 * vitality or any wounds interrupts the work, and its owner gets a card to
 * roll Resolve/Concentration, whose DC (Table 2.37) the check works out from
 * the hits taken. The GC applies its result: the work goes on, or must start
 * again. The status's flags hold the hits, the interruptions and what a
 * threat or critical success has earned; the actor's `concentrationError`
 * flag holds what errors add until a success or the scene's end. Table 2.37's
 * modifiers add up (M141): each condition family held, and one row of each
 * kind of situation, which the GC picks from the prompt card (the record's
 * `situations`). Until then the Motion/Weather row is read from the scene's
 * weather.
 */

/** The status, and the chat flag on the card that asks for the check. */
const STATUS = "concentrating";
const PROMPT_FLAG = "concentrationPrompt";
const ERROR_FLAG = "concentrationError";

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
 * The round of the fight a character is in, or null.
 * @param {Actor} actor
 * @returns {number|null}
 */
const roundOf = (actor) => combatantOf(actor)?.combat?.round ?? null;

/**
 * A check card with the Concentration tag starts the work, in a fight that has started (p103). Runs for the user who
 * rolled it. Starting another such check abandons the first, since only one may be made at a time. A check whose
 * target must concentrate too (Therapy, p145) holds them the same way, from the active GC's client, which may change
 * a character the roller doesn't own.
 * @param {ChatMessage} message
 */
async function onCheckPosted(message) {
	const state = cardState(message);
	if (!state?.skill || !state.check || state.attack || state.save || state.mode === "passive") return;
	const row = findCheck(state.skill, state.check);
	if (!row?.tags.includes(CONCENTRATION_TAG)) return;
	const actor = fromUuidSync(state.actor);
	if (!actor || !inCombat(actor)) return;
	const rounds = concentrationRounds(row.time);
	if (rounds === 0) return;
	const hold = async (held) => {
		if (concentrationOf(held)) await removeStatuses(held, [STATUS]);
		// A check that failed leaves no work to keep at (F-038); one with no DC yet, the GC's to set, may still succeed.
		if (cardOutcome(state).success === false) return;
		await addStatus(held, STATUS, { rounds: rounds ?? undefined, prompter: actor, flags: { concentration: { message: message.id, hits: [] } } });
	};
	if (message.isAuthor && actor.isOwner) await hold(actor);
	if (game.user.isActiveGM && sharesConcentration(state.skill, state.check)) {
		const patient = fromUuidSync(state.apply?.patient?.uuid ?? "");
		if (patient && patient !== actor) await hold(patient);
	}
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
	// Consecutive rounds of interruption raise the DC (p149); a second hit in the same round doesn't add a round.
	const round = roundOf(actor);
	const last = record.interrupted;
	const count = !last || round === null || last.round === null ? 0 : last.round === round ? last.count : last.round === round - 1 ? last.count + 1 : 0;
	record.interrupted = { round, count };
	await effect.setFlag(SYSTEM_ID, "concentration", record);
	const { dc } = concentrationNow(actor, effect);
	await postNote(actor, t("spycraft.concentration.interrupted", { name: actor.name, dc }), {
		flags: { [PROMPT_FLAG]: { actor: actor.uuid } }
	});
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
 * A fight's end ends work held to it. The active GC's client.
 * @param {Combat} combat
 */
async function onCombatEnds(combat) {
	if (!game.user.isActiveGM) return;
	for (const combatant of combat.combatants) {
		if (combatant.actor && concentrationOf(combatant.actor)) await removeStatuses(combatant.actor, [STATUS]);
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
	Hooks.on("deleteCombat", (combat) => onCombatEnds(combat).catch((error) => console.error(error)));
	Hooks.on("createActiveEffect", (effect) => onCannotAct(effect).catch((error) => console.error(error)));
}
