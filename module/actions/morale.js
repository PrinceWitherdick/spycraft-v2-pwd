import { t, warn } from "../i18n.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { DISPOSITION_ORDER } from "../rules/disposition.js";
import {
	MORALE_EFFECTS,
	MORALE_STATUSES,
	MORALE_TRIGGERS,
	milderMorale,
	moraleDc,
	moraleEffect,
	rallyDc,
	rallyEffect,
	worsenMorale
} from "../rules/social.js";
import { SYSTEM_ID } from "../system-id.js";
import { spendRollerDice } from "./action-dice.js";
import { askFields, previewCheck, registerCheckSituation, rollQuickCheck } from "./check.js";
import { actorRef, postResult, registerResult, rollAmount, sceneEpoch } from "./check-results.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { applyDamage } from "./damage.js";
import { answererFor } from "./stand-off.js";

/**
 * Morale and Rally (p149–150, p171). A Resolve/Morale check reads Table
 * 2.38 for its DC and error range: the most severe trigger event, the
 * character's most recent morale effect this scene, and an NPC's disposition
 * toward its leader. Applying a failure gives the morale effect its shortfall
 * earns, as a status that lasts until the combat ends or a Morale check
 * succeeds, unless the character pays action dice to take stress instead.
 * The GC's Morale button rolls for selected NPCs, one check each or one for
 * them all. A Tactics/Rally check reads its targets' effects (Table 2.49), and
 * applying it gives each a bonus Morale check, shrugs the effect off or
 * worsens it.
 *
 * The actor's `morale` flag keeps the scene it describes, the most recent
 * effect, the DC of the check that brought it, the error range a threat or
 * error left, and whether a critical success spared them Morale checks for
 * the scene.
 */

/** Actor flag holding a character's morale record. */
const FLAG = "morale";

/** The query asking a character's owner whether they buy a morale effect off. */
const BUY_OFF_QUERY = `${SYSTEM_ID}.moraleBuyOff`;

/** How long the GC waits for the answer. */
const BUY_OFF_TIMEOUT = 60_000;

/**
 * A character's morale record for the scene now; an earlier scene's counts for nothing but the last DC.
 * @param {Actor} actor
 * @returns {{scene: string, recent: string|null, lastDc: number|null, range: {value: number, endsOn: string}|null,
 *   unflappable: boolean}}
 */
export function moraleOf(actor) {
	const record = actor?.getFlag(SYSTEM_ID, FLAG) ?? {};
	const scene = sceneEpoch();
	const current = record.scene === scene;
	return {
		scene,
		recent: current ? record.recent ?? null : null,
		lastDc: record.lastDc ?? null,
		range: current ? record.range ?? null : null,
		unflappable: current && Boolean(record.unflappable)
	};
}

/** @param {Actor} actor @param {object} record */
const saveMorale = (actor, record) => actor.setFlag(SYSTEM_ID, FLAG, record);

/**
 * The morale effect a character is under, if any.
 * @param {Actor} actor
 * @returns {string|null}
 */
export const moraleEffectOf = (actor) => [...MORALE_STATUSES].reverse().find((id) => actor?.statuses?.has(id)) ?? null;

/** Whether a character makes Morale checks at all: not a construct (p449). */
const makesMorale = (actor) => Boolean(actor?.system?.skills?.resolve) && !actor.system.noMorale;

/**
 * Table 2.38's DC and error range for a character, and what its card's Apply part needs.
 * @param {Actor} actor
 * @param {object} input
 * @param {string} [input.trigger]
 * @param {string|null} [input.leader]
 * @param {number|null} [input.dc] A DC set already, as a Rally's bonus check's.
 * @param {string|null} [input.cap] The worst effect the check may bring (a Rally's bonus check, p171).
 * @param {Actor[]} [input.patients] Those the result applies to: the roller, or all the NPCs one check is made for.
 * @returns {{dc: number, error: number, reason: string, apply: object}}
 */
export function moraleSetup(actor, { trigger = "outnumbered", leader = null, dc = null, cap = null, patients = [actor] } = {}) {
	const record = moraleOf(actor);
	const table = moraleDc({ trigger, recent: record.recent, leader });
	const target = dc ?? table.dc;
	const range = record.range?.value ?? 0;
	const reason = dc != null ? t("spycraft.morale.reasons.bonus", { dc })
		: t("spycraft.morale.reasons.table", {
			trigger: t(`spycraft.morale.triggers.${trigger}`),
			recent: record.recent ? t(`spycraft.morale.recent.${record.recent}`) : t("spycraft.morale.recent.none")
		});
	return {
		dc: target,
		error: (dc != null ? 0 : table.error) + range,
		reason,
		apply: { kind: "morale", by: "gm", patients: patients.map(actorRef), dc: target, ...(cap ? { cap } : {}) }
	};
}

/**
 * Roll a character's Morale check with no dialog, as the GC's button and a Triumph do.
 * @param {Actor} actor
 * @param {Parameters<typeof moraleSetup>[1] & {reason?: string}} [input]
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollMorale(actor, input = {}) {
	if (!makesMorale(actor)) return null;
	if (moraleOf(actor).unflappable) return warn("spycraft.morale.unflappable", { name: actor.name });
	const setup = moraleSetup(actor, input);
	return rollQuickCheck(actor, {
		skill: "resolve", check: "morale", attribute: "wis", dc: setup.dc, errorIncrease: setup.error,
		reason: [input.reason, setup.reason].filter(Boolean).join(" · "), extra: { apply: setup.apply }
	});
}

/** Options for Table 2.38's trigger events and leaders. */
const triggerOptions = () => Object.keys(MORALE_TRIGGERS).map((key) => ({
	value: key, label: `${t(`spycraft.morale.triggers.${key}`)} (DC ${MORALE_TRIGGERS[key].dc})`
}));
const leaderOptions = () => DISPOSITION_ORDER.map((grade) => ({ value: grade, label: t(`spycraft.disposition.grades.${grade}`) }));

/**
 * Ask for the trigger event and, for NPCs, their disposition toward their leader.
 * @param {object} input
 * @param {boolean} input.npcs
 * @param {boolean} [input.together] Offer one check for all.
 * @returns {Promise<{trigger: string, leader: string|null, together: boolean}|null>}
 */
async function askMorale({ npcs, together = false }) {
	const form = await askFields({
		title: t("spycraft.morale.title"),
		icon: "fa-solid fa-person-running",
		hint: t("spycraft.morale.hint"),
		fields: [
			{ name: "trigger", label: t("spycraft.morale.trigger"), options: triggerOptions(), value: "outnumbered" },
			...(npcs ? [{ name: "leader", label: t("spycraft.morale.leader"), options: leaderOptions(), value: "neutral" }] : []),
			...(together ? [{ name: "together", label: t("spycraft.morale.together"), value: "each", options: [
				{ value: "each", label: t("spycraft.morale.each") }, { value: "one", label: t("spycraft.morale.one") }
			] }] : [])
		],
		ok: t("spycraft.check.roll")
	});
	if (!form) return null;
	return { trigger: form.trigger, leader: npcs ? form.leader : null, together: form.together === "one" };
}

/** The Morale check's situation, when a character rolls it from their sheet (registerCheckSituation). */
async function moraleSituation(actor) {
	if (moraleOf(actor).unflappable) {
		warn("spycraft.morale.unflappable", { name: actor.name });
		return false;
	}
	const asked = await askMorale({ npcs: actor.type === "npc" });
	if (!asked) return false;
	const setup = moraleSetup(actor, asked);
	return { dc: setup.dc, error: setup.error, reason: setup.reason, state: { apply: setup.apply } };
}

/**
 * The GC's Morale button: a check for each selected character who makes them, or one for all the NPCs, applied to
 * each (p150). GM only.
 */
export async function moraleSelected() {
	if (!game.user.isGM) return;
	const actors = [...new Set((canvas.tokens?.controlled ?? []).map((token) => token.actor))].filter(makesMorale);
	if (!actors.length) return warn("spycraft.morale.selectTokens");
	const npcs = actors.every((actor) => actor.type === "npc");
	const asked = await askMorale({ npcs, together: npcs && actors.length > 1 });
	if (!asked) return;
	const steady = actors.filter((actor) => !moraleOf(actor).unflappable);
	if (asked.together && steady.length) return rollMorale(steady[0], { ...asked, patients: steady });
	for (const actor of actors) await rollMorale(actor, asked);
}

/**
 * Ask whether a character pays action dice to take stress instead of a morale
 * effect (p150). It's their choice, so the player who owns them answers, or
 * the GC if none is logged in.
 * @param {Actor} actor
 * @param {typeof MORALE_EFFECTS[number]} effect
 * @returns {Promise<boolean>}
 */
async function buyOff(actor, effect) {
	const user = answererFor(actor);
	if (!user || user === game.user) return answerBuyOff({ actor: actor.uuid, effect: effect.key });
	ui.notifications.info(t("spycraft.morale.buyOffWaiting", { name: actor.name }));
	try {
		return Boolean(await user.query(BUY_OFF_QUERY, { actor: actor.uuid, effect: effect.key }, { timeout: BUY_OFF_TIMEOUT }));
	} catch (error) {
		console.warn(error);
		return false;
	}
}

/**
 * Ask and, on a yes, spend the dice. Runs on the answering user's client.
 * @param {{actor: string, effect: string}} data
 * @returns {Promise<boolean>}
 */
async function answerBuyOff({ actor: uuid, effect: key }) {
	const actor = fromUuidSync(uuid);
	const effect = MORALE_EFFECTS.find((entry) => entry.key === key);
	if (!actor?.isOwner || !effect) return false;
	const yes = await foundry.applications.api.DialogV2.confirm({
		window: { title: t("spycraft.morale.buyOffTitle", { name: actor.name }) },
		content: `<p>${t("spycraft.morale.buyOff", {
			name: foundry.utils.escapeHTML(actor.name), effect: t(`spycraft.conditions.${effect.key}`), dice: effect.dice, stress: effect.stress
		})}</p>`,
		rejectClose: false
	});
	return Boolean(yes) && (await spendRollerDice(actor, effect.dice)) !== false;
}

/**
 * Take a character's morale effect away, or put one on.
 * @param {Actor} actor
 * @param {string|null} key
 */
async function setMoraleStatus(actor, key) {
	await removeStatuses(actor, MORALE_STATUSES.filter((id) => id !== key));
	if (key && MORALE_STATUSES.includes(key) && !actor.statuses.has(key)) await addStatus(actor, key);
}

/**
 * Deal a morale effect's stress.
 * @param {Actor} actor
 * @param {string} formula
 * @param {Roll[]} rolls
 * @returns {Promise<number>}
 */
async function moraleStress(actor, formula, rolls) {
	const amount = await rollAmount(formula, rolls);
	await applyDamage(actor, { amounts: [amount], types: ["stress"], ignoreDr: true, reason: t("spycraft.morale.stressReason") });
	return amount;
}

/**
 * What a settled Morale check does to one character (p150).
 * @param {Actor} actor
 * @param {string} tier
 * @param {{shortBy: number, cap?: string, dc: number}} result
 * @param {Roll[]} rolls
 * @returns {Promise<string[]>}
 */
async function settleMorale(actor, tier, { shortBy, cap, dc }, rolls) {
	const record = moraleOf(actor);
	const won = succeeded(tier);
	// A success ends an error's wider range, a failure a threat's narrower one.
	let range = record.range && record.range.endsOn === (won ? "succeed" : "fail") ? null : record.range;
	const lines = [];
	let recent;
	let unflappable = record.unflappable;
	if (won) {
		await setMoraleStatus(actor, null);
		recent = "success";
		if (tier === "threat") range = { value: -1, endsOn: "fail" };
		if (tier === "criticalSuccess") unflappable = true;
		lines.push(t(`spycraft.morale.steady.${tier}`, { name: actor.name }));
	} else {
		const earned = moraleEffect(Math.max(1, shortBy));
		// A Rally's bonus check can't leave them worse off than they were (p171).
		const effect = cap ? MORALE_EFFECTS.find((entry) => entry.key === milderMorale(earned.key, cap)) : earned;
		if (tier === "error") range = { value: 2, endsOn: "succeed" };
		const critical = tier === "criticalFailure";
		const bought = effect.dice > 0 && !critical && (await buyOff(actor, effect));
		if (!effect.dice || bought || critical) {
			const amount = await moraleStress(actor, effect.stress, rolls);
			lines.push(t("spycraft.morale.stressed", { name: actor.name, amount }));
		}
		if (!bought) await setMoraleStatus(actor, effect.key);
		recent = effect.key;
		lines.push(t(bought ? "spycraft.morale.boughtOff" : `spycraft.morale.effects.${effect.key}`, { name: actor.name }));
	}
	await saveMorale(actor, { scene: record.scene, recent, lastDc: won ? record.lastDc : dc, range, unflappable });
	return lines;
}

/**
 * A settled Morale check's Apply button. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyMorale(message, state, tier) {
	const outcome = cardOutcome(state);
	const rolls = [];
	const lines = [];
	for (const ref of state.apply.patients ?? []) {
		const actor = fromUuidSync(ref.uuid);
		if (actor) lines.push(...(await settleMorale(actor, tier, { shortBy: state.dc - outcome.result, cap: state.apply.cap, dc: state.apply.dc ?? state.dc }, rolls)));
	}
	await postResult(null, t("spycraft.morale.reportTitle"), lines, rolls);
}

/* -------------------------------------------- */
/*  Rally (p171)                                 */
/* -------------------------------------------- */

/**
 * Rally's situation: only someone free of morale effects rallies, and the targets are the user's targeted characters
 * under one. Each has its own DC (10 + their Morale bonus, a crowd's Table 2.7 bonus, plus Table 2.49 for their
 * effect); the card shows the lowest, and applying it compares the result with each.
 */
async function rallySituation(actor) {
	if (moraleEffectOf(actor)) {
		warn("spycraft.morale.rallyShaken", { name: actor.name });
		return false;
	}
	const targets = [...game.user.targets].map((token) => token.actor).filter((target) => target && target !== actor && moraleEffectOf(target));
	if (!targets.length) {
		warn("spycraft.morale.rallyNoTargets");
		return false;
	}
	const rows = [...new Set(targets)].map((target) => {
		const effect = moraleEffectOf(target);
		const { dc, error } = rallyDc({ bonus: previewCheck(target, "resolve", "morale", "wis").bonus, effect });
		return { ...actorRef(target), effect, dc, error };
	});
	return {
		dc: Math.min(...rows.map((row) => row.dc)),
		error: Math.max(...rows.map((row) => row.error)),
		reason: t("spycraft.morale.reasons.rally", { targets: rows.map((row) => `${row.name} (DC ${row.dc})`).join(", ") }),
		state: { apply: { kind: "rally", by: "gm", targets: rows } }
	};
}

/**
 * A settled Rally's Apply button (p171). GM only.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyRally(message, state, tier) {
	const result = cardOutcome(state).result;
	const lines = [];
	for (const row of state.apply.targets ?? []) {
		const target = fromUuidSync(row.uuid);
		if (!target) continue;
		const effect = rallyEffect(tier, result - row.dc);
		const current = moraleEffectOf(target) ?? row.effect;
		const record = moraleOf(target);
		if (effect.kind === "bonusCheck") {
			// The bonus check's DC is the one that brought the effect, less the Rally's cut.
			const dc = Math.max(0, (record.lastDc ?? MORALE_TRIGGERS.outnumbered.dc) - effect.cut);
			lines.push(t("spycraft.morale.rally.bonus", { name: target.name, dc }));
			await rollMorale(target, { dc, cap: current, reason: t("spycraft.morale.rally.reason") });
		} else if (effect.kind === "shrugOff") {
			await setMoraleStatus(target, null);
			await saveMorale(target, { ...record, recent: "success" });
			lines.push(t("spycraft.morale.rally.shrugOff", { name: target.name }));
		} else if (effect.kind === "worsen") {
			const worse = worsenMorale(current);
			await setMoraleStatus(target, worse);
			await saveMorale(target, { ...record, recent: worse });
			lines.push(t(`spycraft.morale.effects.${worse}`, { name: target.name }));
		} else if (effect.kind === "error") {
			// Their Morale checks' error range is 2 wider until the scene ends or one succeeds.
			await saveMorale(target, { ...record, range: { value: 2, endsOn: "succeed" } });
			lines.push(t("spycraft.morale.rally.error", { name: target.name }));
		} else {
			lines.push(t("spycraft.morale.rally.none", { name: target.name }));
		}
	}
	await postResult(null, t("spycraft.morale.rally.title"), lines);
}

/**
 * The combat's end ends its morale effects (p150). The active GC's client.
 * @param {Combat} combat
 */
async function onCombatEnds(combat) {
	if (game.users.activeGM?.isSelf !== true) return;
	const actors = new Set(combat.combatants.map((combatant) => combatant.actor).filter(Boolean));
	for (const actor of actors) if (moraleEffectOf(actor)) await setMoraleStatus(actor, null);
}

/** Called during init. */
export function registerMorale() {
	registerCheckSituation("resolve.morale", moraleSituation);
	registerCheckSituation("tactics.rally", rallySituation);
	registerResult("morale", { label: "spycraft.morale.apply", run: applyMorale });
	registerResult("rally", { label: "spycraft.morale.rally.apply", run: applyRally });
	CONFIG.queries[BUY_OFF_QUERY] = answerBuyOff;
	Hooks.on("deleteCombat", (combat) => onCombatEnds(combat).catch((error) => console.error(error)));
}
