import { safeSetting } from "../settings.js";
import { t } from "../i18n.js";
import { DAILY_NEEDS, NEEDS, NEED_RULES, daysWithout, fluidQuarts, hungerDamage, mayShedFatigue, needMet, restfulSleep, savesDue, sleepFatigued } from "../rules/needs.js";
import { TIME_UNITS } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { postResult, rollAmount } from "./check-results.js";
import { addStatus, gainConditionOn, removeStatuses } from "./conditions.js";
import { applyDamage, registerSaveConsequence } from "./damage.js";
import { heatOf } from "./environment.js";
import { registerRestPart } from "./rest.js";
import { rollSave } from "./save.js";
import { onClockTick } from "./scene.js";
import { needHazards } from "../rules/known-boxes.js";

/**
 * Sleep, food and water (module/rules/needs.js, p351). With the world's
 * `needsClock` setting on, the active GC's client keeps each agent's count
 * against the game clock from when the setting first sees them: hours awake,
 * days without food, days without fluids. As saves come due it posts the
 * Fortitude save cards; failing one knocks the agent out for 1d4+4 hours, or
 * deals 1d6 + 1d4 a day without and fatigues them until they eat or drink.
 * Resting with sleep, a meal or a drink starts that count over.
 */

/** The world setting that turns the clock on. */
const NEEDS_SETTING = "needsClock";

/** Flag holding an agent's needs. */
const FLAG = "needs";

/** @returns {boolean} Whether the world keeps sleep, food and water. */
export const trackingNeeds = () => safeSetting(NEEDS_SETTING, false);

/**
 * An agent's needs as stored: each need's count, its fatigue, and when sleep
 * deprivation's knockout ends.
 * @param {Actor} actor
 * @returns {{sleep: object, food: object, water: object, waking: number|null}}
 */
export function needsOf(actor) {
	const stored = actor?.flags?.[SYSTEM_ID]?.[FLAG] ?? {};
	return {
		...Object.fromEntries(NEEDS.map((need) => [need, { since: null, saves: 0, fatigued: false, ...(stored[need] ?? {}) }])),
		waking: stored.waking ?? null
	};
}

/**
 * Where an agent stands, in words, for the Rest dialog: hours awake and days without food and fluids.
 * @param {Actor} actor
 * @returns {string}
 */
export function needsSummary(actor) {
	if (!trackingNeeds()) return "";
	const needs = needsOf(actor);
	const now = game.time.worldTime;
	if (needs.sleep.since == null) return "";
	return t("spycraft.needs.summary", {
		hours: Math.floor(Math.max(0, now - needs.sleep.since) / TIME_UNITS.hour),
		food: daysWithout(needs.food, now),
		water: daysWithout(needs.water, now)
	});
}

/**
 * Whether going without still fatigues an agent: sleep, or starving or thirst until they've eaten or drunk (p351).
 * @param {object} needs
 * @returns {boolean}
 */
const tired = (needs) => needs.sleep.fatigued || !mayShedFatigue(needs);

/**
 * Whether going without sleep, food or water still fatigues an agent (p351), so a rest doesn't end it (M142), and
 * whether sleep deprivation's knockout, which its own clock ends, holds them unconscious.
 * @param {Actor} actor
 * @returns {{fatigue: boolean, knockout: boolean}}
 */
export function needsHold(actor) {
	if (actor?.type !== "agent" || !trackingNeeds()) return { fatigue: false, knockout: false };
	const needs = needsOf(actor);
	return { fatigue: tired(needs), knockout: needs.waking != null };
}

/**
 * Meet some of an agent's needs: sleep (4 hours or more of it), a day's food, or a day's fluids (p351). Their count
 * starts over, and the fatigue going without gave goes once nothing else holds it.
 * @param {Actor} actor
 * @param {object} met
 * @param {number} [met.slept=0] Seconds slept.
 * @param {boolean} [met.ate=false]
 * @param {boolean} [met.drank=false]
 * @param {number} [met.at] The world time they were met.
 * @returns {{update: object, after: () => Promise<string[]>}|null} The flag to write, then what follows it, with lines
 *   for a card; null when nothing was met.
 */
function meetNeeds(actor, { slept = 0, ate = false, drank = false, at }) {
	if (!actor?.isOwner || actor.type !== "agent") return null;
	const needs = needsOf(actor);
	const met = [];
	if (restfulSleep(slept)) met.push("sleep");
	if (ate) met.push("food");
	if (drank) met.push("water");
	if (!met.length) return null;
	const wasTired = tired(needs);
	for (const need of met) needs[need] = { ...needMet(at), fatigued: false };
	return {
		update: { [`flags.${SYSTEM_ID}.${FLAG}`]: needs },
		after: async () => {
			const lines = met.map((need) => t(`spycraft.needs.met.${need}`, { name: actor.name }));
			if (wasTired && !tired(needs) && actor.statuses.has("fatigued")) {
				await removeStatuses(actor, ["fatigued"]);
				lines.push(t("spycraft.needs.rested", { name: actor.name }));
			}
			return lines;
		}
	};
}

/**
 * What the party's foraging does to an agent's needs (p168), for the caller to write with the rest of its update:
 * each day it feeds them counts as a day's food, so the count starts over from the last of them; three hungry days
 * running start them starving, the days without food counting from far enough back that the first save is due now,
 * unless they've gone longer already.
 * @param {Actor} actor
 * @param {object} foraged
 * @param {number|null} foraged.fedFrom The world time the last day fed begins, or null when it fed no one.
 * @param {boolean} foraged.starving
 * @param {number} foraged.now
 * @returns {{update: object, after: () => Promise<string[]>}} The flag to write, then what follows it, with lines for a card.
 */
export function foragingNeeds(actor, { fedFrom, starving, now }) {
	const none = { update: {}, after: async () => [] };
	if (!trackingNeeds() || actor.type !== "agent" || !actor.isOwner) return none;
	if (fedFrom !== null) return meetNeeds(actor, { ate: true, at: fedFrom }) ?? none;
	if (!starving) return none;
	const needs = needsOf(actor);
	const since = now - NEED_RULES.food.grace * TIME_UNITS.day;
	if (needs.food.since != null && needs.food.since <= since) return none;
	return { update: { [`flags.${SYSTEM_ID}.${FLAG}`]: { ...needs, food: { ...needs.food, since } } }, after: none.after };
}

/**
 * Bring one agent's needs up to the clock: start counting if this is the first
 * look, wake them from sleep deprivation's knockout, fatigue them after 24 hours
 * awake, and post every save that has come due.
 * @param {Actor} actor
 * @param {number} now
 */
async function tickAgent(actor, now) {
	const needs = needsOf(actor);
	let changed = false;
	for (const need of NEEDS) {
		if (needs[need].since != null) continue;
		needs[need] = { ...needs[need], ...needMet(now) };
		changed = true;
	}
	// The knockout counts as sleep: they wake rested, hours later (p351).
	if (needs.waking != null && needs.waking <= now) {
		needs.sleep = { ...needMet(needs.waking), fatigued: false };
		needs.waking = null;
		changed = true;
		await removeStatuses(actor, ["unconscious"]);
		await postResult(actor, t("spycraft.needs.title"), [t("spycraft.needs.woke", { name: actor.name })]);
	}
	const saves = [];
	if (needs.waking == null) {
		if (sleepFatigued(needs.sleep, now) && !needs.sleep.fatigued) {
			needs.sleep.fatigued = true;
			changed = true;
			await gainConditionOn(actor, "fatigued");
			await postResult(actor, t("spycraft.needs.title"), [t("spycraft.needs.tired", { name: actor.name })]);
		}
		for (const need of NEEDS) {
			const due = savesDue(need, needs[need], now);
			saves.push(...due.map((save) => ({ need, ...save })));
			needs[need].saves += due.length;
		}
	}
	if (saves.length) changed = true;
	if (changed) await actor.setFlag(SYSTEM_ID, FLAG, needs);
	for (const save of saves.sort((a, b) => a.at - b.at)) {
		await rollSave(actor, "fortitude", {
			dc: save.dc,
			reason: t(`spycraft.needs.saves.${save.need}`, { days: save.days }),
			// Starvation and thirst, which Rough Living reads (p45, p351; M151).
			against: needHazards(save.need),
			consequence: { type: "needs", need: save.need, days: save.days }
		});
	}
}

/**
 * As the game clock moves, keep every agent's needs (p351). The active GC's client, with the setting on.
 * @param {{inPlay: (options?: object) => Actor[]}} tick
 */
async function tickNeeds({ inPlay }) {
	if (!trackingNeeds()) return;
	const now = game.time.worldTime;
	for (const actor of inPlay({ type: "agent" })) {
		if (actor.system.vitality?.max == null || actor.statuses.has("dead")) continue;
		await tickAgent(actor, now);
	}
}

/**
 * A failed needs save (p351): sleep deprivation knocks the agent out for 1d4+4
 * hours; starving or thirst deals 1d6 lethal and 1d4 more for each day gone
 * without, and fatigues them until they eat or drink.
 * @param {Actor} actor
 * @param {{need: string, days: number}} consequence
 * @param {{lines: string[], rolls: Roll[]}} report
 */
async function resolveNeeds(actor, consequence, { lines, rolls }) {
	const needs = needsOf(actor);
	if (consequence.need === "sleep") {
		const hours = await rollAmount(NEED_RULES.sleep.out, rolls);
		await addStatus(actor, "unconscious");
		needs.waking = game.time.worldTime + hours * TIME_UNITS.hour;
		await actor.setFlag(SYSTEM_ID, FLAG, needs);
		lines.push(t("spycraft.needs.passedOut", { name: actor.name, hours }));
		return;
	}
	const damage = await rollAmount(hungerDamage(consequence.days), rolls);
	await applyDamage(actor, { amounts: [damage], types: ["lethal"], ignoreDr: true, reason: t(`spycraft.needs.saves.${consequence.need}`, { days: consequence.days }) });
	await gainConditionOn(actor, "fatigued");
	needs[consequence.need].fatigued = true;
	await actor.setFlag(SYSTEM_ID, FLAG, needs);
	lines.push(t(`spycraft.needs.suffered.${consequence.need}`, { name: actor.name, damage }));
}

/**
 * The fluids box's hint: the day's quarts (p351), 2 for a character exposed to heat over 90°F.
 * @param {Actor} actor
 * @returns {string}
 */
function drankHint(actor) {
	const degrees = heatOf(actor);
	const quarts = fluidQuarts(degrees);
	return quarts > DAILY_NEEDS.quarts ? t("spycraft.needs.drankHintHot", { name: actor.name, quarts, degrees }) : t("spycraft.needs.drankHint");
}

/** Called during init. */
export function registerNeeds() {
	game.settings.register(SYSTEM_ID, NEEDS_SETTING, {
		name: "spycraft.settings.needsClock.name",
		hint: "spycraft.settings.needsClock.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: false
	});
	registerSaveConsequence("needs", resolveNeeds);
	// Resting with 4 hours' sleep, a meal or a drink starts their counts over. The Rest dialog's own sleep box is
	// only an hour or more, so the needs ask for the 4 hours apart.
	registerRestPart({
		dialog: (actor) => (actor.type === "agent" && trackingNeeds() ? {
			boxes: [
				{ name: "sleptFull", label: t("spycraft.needs.sleptFull"), hint: t("spycraft.needs.sleptFullHint") },
				{ name: "ate", label: t("spycraft.needs.ate"), hint: t("spycraft.needs.ateHint") },
				// A day's fluids are 2 quarts in heat over 90°F (p351): said outright for a character the Hazards tool has in it.
				{ name: "drank", label: t("spycraft.needs.drank"), hint: drankHint(actor) }
			],
			hint: needsSummary(actor)
		} : null),
		rested: (actor, { seconds, choices, endsAt }) => (trackingNeeds()
			? meetNeeds(actor, { slept: choices.sleptFull ? seconds : 0, ate: choices.ate, drank: choices.drank, at: endsAt })
			: null)
	});
	onClockTick(tickNeeds);
}
