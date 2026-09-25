import { commitCheckChange, registerCardAction } from "../chat/check-card.js";
import { postCard, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { COVER_FIRE } from "../rules/combat.js";
import {
	DAMAGE_KINDS,
	SUBDUAL_THRESHOLDS,
	damageSaveDc,
	itemCondition,
	itemFailedSaves,
	itemSaveBonus,
	knockoutTime,
	reduceDamage,
	ruggedBonus
} from "../rules/damage.js";
import { planDazzle, planInjury, planSpecialHit, planStandardHit, shotAmount } from "../rules/hits.js";
import { electricalFluid } from "../rules/initiative.js";
import { activeCampaign } from "./campaign.js";
import { addStatus, addStatuses, gainConditionOn, removeStatuses } from "./conditions.js";
import { setFluid } from "./initiative.js";
import { rollSave } from "./save.js";

/**
 * Applying damage (p331–342). A hit is a list of per-shot totals with their
 * damage types, armor-piercing and whatever else the attack brings
 * (module/rules/hits.js). module/rules/hits.js works out what it does to an
 * agent or NPC as a plan, and this file applies the plan in one update:
 * - special characters (agents, special NPCs) lose vitality or wounds, build
 *   up stress and subdual, and make the saves big hits call for, as check
 *   cards the GM settles once the save stands;
 * - standard NPCs make their Damage save, and any other save, on the spot;
 * - vehicles make an item's Damage save and break or are destroyed.
 * The caller must be able to update the actor (the GM, or its owner).
 */

/**
 * @typedef {import("../rules/hits.js").Hit & {
 *   strength?: number, muscle?: boolean, reason?: string, source?: string, silent?: boolean
 * }} Hit `strength` and `muscle` are for an item's save; `source` keys the fluid
 *   Initiative the hit costs; `silent` posts no report.
 */

/**
 * How an actor takes damage, as its data model says.
 * @param {Actor} actor
 * @returns {"special"|"standard"|"item"|null} Null for one that can't be hurt, such as an organization.
 */
export const targetKind = (actor) => actor?.system?.damageKind ?? null;

/**
 * What a hit needs to know about an agent or NPC.
 * @param {Actor} actor
 * @returns {import("../rules/hits.js").HitTarget}
 */
function hitTarget(actor) {
	const system = actor.system;
	return {
		statuses: [...actor.statuses],
		combat: system.combat,
		scores: Object.fromEntries(Object.entries(system.attributes).map(([key, attribute]) => [key, attribute.value])),
		saves: Object.fromEntries(Object.entries(system.saves ?? {}).map(([key, save]) => [key, save.total])),
		construct: Boolean(system.construct),
		susceptible: system.susceptible ?? [],
		animal: Boolean(system.animal),
		vitality: system.vitality?.value,
		wounds: system.wounds?.value,
		woundsMax: system.wounds?.max,
		size: system.size ?? "M",
		stress: system.stress,
		subdual: system.subdual,
		injuries: system.injuries ?? [],
		sceneDamage: system.sceneDamage,
		toughUsed: system.toughUsed,
		tough: system.tough,
		damageSave: system.damageSaveTotal,
		// Campaign qualities (p408–410): mellow and tense, bulletproof and gritty.
		stressScale: activeCampaign().stress,
		massiveDamage: activeCampaign().massiveDamage
	};
}

/**
 * A roller for module/rules/hits.js that keeps its rolls for the report.
 * @returns {{roll: (formula: string) => Promise<number>, rolls: Roll[]}}
 */
function foundryDice() {
	const rolls = [];
	return {
		rolls,
		async roll(formula) {
			const roll = await new Roll(formula).evaluate();
			rolls.push(roll);
			return roll.total;
		}
	};
}

/**
 * Localize a plan's message, and any messages in its data.
 * @param {import("../rules/hits.js").Message} entry
 * @returns {string}
 */
function localize(entry) {
	const data = entry.data && Object.fromEntries(Object.entries(entry.data)
		.map(([key, value]) => [key, value?.key ? localize(value) : value]));
	return t(entry.key, data);
}

/**
 * Post a damage report.
 * @param {Actor} actor
 * @param {object} report
 * @param {string} report.title
 * @param {string} [report.reason]
 * @param {string[]} report.lines
 * @param {Roll[]} [report.rolls]
 */
async function postReport(actor, { title, reason = "", lines, rolls = [] }) {
	if (!lines.length) return;
	const content = await renderCard("damage-report", { title, reason, lines });
	await postCard(actor, content, { rolls });
}

/**
 * Apply a plan from module/rules/hits.js: one update for the actor's
 * numbers, then its conditions, fluid Initiative, a report and the saves it
 * calls for.
 * @param {Actor} actor
 * @param {import("../rules/hits.js").HitPlan} plan
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.reason]
 * @param {string} [options.source] Keys the fluid Initiative the plan costs.
 * @param {boolean} [options.silent=false]
 * @param {Roll[]} [options.rolls]
 */
async function applyPlan(actor, plan, { title, reason = "", source = foundry.utils.randomID(), silent = false, rolls = [] }) {
	const system = actor.system;
	const update = {};
	for (const [key, value] of Object.entries(plan.update)) {
		if (key === "vitality" || key === "wounds") Object.assign(update, system.healthUpdate(key, value));
		else update[`system.${key}`] = value;
	}
	if (!foundry.utils.isEmpty(update)) await actor.update(update);
	if (plan.remove.length) await removeStatuses(actor, plan.remove);

	const lines = plan.lines.map(localize);
	// Statuses that last as long go on together; the report already says how long timed ones last.
	const added = [];
	const byRounds = Map.groupBy(plan.add, (entry) => entry.rounds ?? 0);
	for (const [rounds, entries] of byRounds) {
		const ids = await addStatuses(actor, entries.map((entry) => entry.id), { rounds: rounds || undefined });
		if (!rounds) added.push(...ids);
	}
	for (const id of plan.gain) added.push(...(await gainConditionOn(actor, id)));
	for (const condition of added) lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${condition}`) }));

	if (plan.fluid.length) await setFluid(actor, `${source}.hurt`, plan.fluid);
	if (!silent) await postReport(actor, { title, reason, lines, rolls });
	for (const request of plan.saves) await rollSave(actor, request.key, { ...request, reason: localize(request.reason) });
}

/**
 * Apply a hit to an actor and report what happened.
 * @param {Actor} actor
 * @param {Hit} hit
 */
export async function applyDamage(actor, hit) {
	const kind = targetKind(actor);
	if (!kind) return warn("spycraft.damage.cantBeHurt", { name: actor.name });
	const title = t("spycraft.damage.reportTitle", { name: actor.name });
	if (kind === "item") {
		const report = await damageItem(actor, hit);
		if (!hit.silent) await postReport(actor, { title, reason: hit.reason, ...report });
		return;
	}
	const dice = foundryDice();
	const target = hitTarget(actor);
	const plan = kind === "standard" ? await planStandardHit(target, hit, dice) : await planSpecialHit(target, hit, dice);
	await applyPlan(actor, plan, { title, reason: hit.reason, source: hit.source, silent: hit.silent, rolls: dice.rolls });
}

/**
 * A vehicle (or other item) takes a hit: a Damage save per shot against 10 +
 * half its damage, which doesn't linger; failures break it and then destroy
 * it by Size (p226, p289). A critical hit doubles the failures, and each
 * then calls for a roll on Table 4.72, left to the GM.
 * @param {Actor} actor
 * @param {Hit} hit
 * @returns {Promise<{lines: string[], rolls: Roll[]}>}
 */
async function damageItem(actor, hit) {
	const system = actor.system;
	const types = (hit.types?.length ? hit.types : ["lethal"])
		.filter((type) => DAMAGE_KINDS[type]?.track === "health" || type === "electric");
	const size = system.sizeCategory ?? "";
	const rugged = system.qualityList?.some((quality) => quality.code === "RGD") ? ruggedBonus(size) : 0;
	const bonus = itemSaveBonus({ bonus: (system.save ?? 0) + rugged, ap: hit.ap, muscle: hit.muscle, strength: hit.strength });
	let failures = system.failedSaves;
	const lines = [];
	const rolls = [];
	for (const [index, raw] of hit.amounts.entries()) {
		const amount = shotAmount(raw, hit.half);
		for (const type of types) {
			const reduction = reduceDamage({ amount, type, ap: hit.ap, character: false });
			if (!reduction.amount) continue;
			const dc = damageSaveDc(reduction.amount);
			const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
			rolls.push(roll);
			const critical = index === 0 && (hit.criticalDice ?? 0) > 0;
			const failed = itemFailedSaves({ dc, result: roll.total, blast: hit.blast, critical });
			failures += failed;
			lines.push(t("spycraft.damage.itemSaveLine", { amount: reduction.amount, result: roll.total, dc, failures: failed }));
			if (critical && failed) lines.push(t("spycraft.damage.vehicleCritical", { count: failed }));
		}
	}
	await actor.update({ "system.failedSaves": failures });
	const condition = itemCondition(failures, size);
	if (condition !== "intact") lines.push(t(`spycraft.damage.item.${condition}`));
	return { lines, rolls };
}

/**
 * Apply what a failed save does (the save card's "Apply" button, GM only).
 * @param {ChatMessage} message
 * @param {object} state The check card's state.
 */
async function resolveSave(message, state) {
	const actor = fromUuidSync(state.actor);
	const outcome = cardOutcome(state);
	if (!actor || outcome.success !== false) return;
	const consequence = state.save.consequence;
	const margin = Math.max(1, (state.dc ?? 0) - outcome.result);
	const lines = [];
	switch (consequence.type) {
		case "ouch": {
			// A critical injury, and for a severe one wounds at −9 and the dying that brings (p333).
			const dice = foundryDice();
			const plan = await planInjury(hitTarget(actor), consequence, dice);
			await applyPlan(actor, plan, { title: t("spycraft.damage.injuryTitle", { name: actor.name }), rolls: dice.rolls });
			break;
		}
		case "knockout": {
			const time = knockoutTime(SUBDUAL_THRESHOLDS.find((row) => row.knockout === consequence.knockout), state.dc, outcome.result);
			await addStatus(actor, "unconscious", { rounds: time.unit === "round" ? time.count : undefined });
			lines.push(t("spycraft.damage.knockedOut", { count: time.count, unit: t(`spycraft.time.${time.unit}`) }));
			if (consequence.fatigue) await gainConditionOn(actor, "fatigued");
			if (consequence.electric) {
				await addStatus(actor, "nauseated", { rounds: (await new Roll("1d6").evaluate()).total });
				await setFluid(actor, `${message.id}.electric`, [{ event: "electrical", value: electricalFluid(consequence.electric) }]);
			}
			break;
		}
		case "shaken":
			await gainConditionOn(actor, consequence.condition);
			lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${consequence.condition}`) }));
			break;
		case "takedown":
			await gainConditionOn(actor, "sprawled");
			break;
		case "bleed":
			await gainConditionOn(actor, "bleeding");
			break;
		case "coverFire":
			// −4 with attacks and skills for a round; failing by 5 or more opens a final attack (p358).
			await addStatus(actor, "suppressed", { rounds: 1 });
			lines.push(t("spycraft.damage.nowCondition", { condition: t("spycraft.conditions.suppressed") }));
			if (margin >= COVER_FIRE.failBy) lines.push(t("spycraft.attack.coverFireFinal", { name: consequence.name ?? "" }));
			break;
		case "stun":
		case "blind": {
			// Stunned and deafened by bang, or blinded by flash, and 1d4 stress (p336, p340).
			const dice = foundryDice();
			const plan = await planDazzle(hitTarget(actor), consequence.type, margin, dice);
			await applyPlan(actor, plan, { title: actor.name, rolls: dice.rolls });
			break;
		}
	}
	await commitCheckChange(message, { type: "resolve" });
	await postReport(actor, { title: actor.name, lines });
}

/** Called during init. */
export function registerDamage() {
	registerCardAction("resolve", {
		icon: "fa-solid fa-gavel",
		label: (state) => t("spycraft.save.apply", { consequence: t(`spycraft.save.consequences.${state.save.consequence.type}`) }),
		run: resolveSave
	});
}
