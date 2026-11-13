import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState, registerCardNotes } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { baitEarned } from "../rules/bonus-dice.js";
import { cardOutcome } from "../rules/check-card.js";
import {
	BAIT_PENALTY, ORDERS_FLAG, STATUS_QUO_TAGS, cardBaited, orderAllies, statusQuoDc, statusQuoReading, statusQuoTargets, withBaited, withOrder,
	ordersOf, withoutOrder
} from "../rules/class-options.js";
import { spentRecords } from "../rules/feat-uses.js";
import { SYSTEM_ID } from "../system-id.js";
import { refuse } from "./check-results.js";
import { askText, rollSkillCheck } from "./check.js";
import { BAITED_FLAG, epochs, refundRuleUses, registerActionPart } from "./feat-rules.js";
import { shownName } from "./scene.js";

/**
 * M104: class ability options that were notes, the Foundry side (module/rules/class-options.js).
 * - Bait and Switch (Con Artist, p70): from Level 9 (the `baitPenalty` effect), a check card on which an opponent's
 *   Investigation or Sense Motive check against the Con Artist succeeds baits that opponent for the scene. The GC's
 *   client keeps them on the Con Artist (`baited` flag), and the ability's `against` and `defense` rules give their
 *   checks and attacks against the Con Artist −2 (module/actions/feat-rules.js baitedBy).
 * - Status Quo (Cleaner, p69), an action rule's `statusQuo`: the user targets 1 special NPC or up to the career level
 *   in standard NPCs, and a Manipulate (Int) check with the Bribe, Crowd, Disposition and Language tags is rolled
 *   against their highest Wisdom score. Its card says what a success or a critical success does.
 * - Orders (Pointman, p42–43), an action rule's `orders`: the player gives the order, to as many targeted allies as the
 *   rule's `max`. It's kept on the Pointman until their player or the GC marks it carried out on its card; meanwhile
 *   checks offer its synergy (module/actions/check-assist.js orderRules).
 * Friends on the Force's officers leaving when hurt is module/actions/companions.js's (`leavesWounded`).
 */


/** The flag on an order's card: {holder, id}. */
const ORDER_CARD = "orderCard";

/**
 * The document a UUID names, if it can be had at once.
 * @param {unknown} uuid
 * @returns {foundry.abstract.Document|null}
 */
function resolved(uuid) {
	if (typeof uuid !== "string" || !uuid) return null;
	try {
		return fromUuidSync(uuid);
	} catch {
		return null;
	}
}

/* -------------------------------------------- */
/*  Bait and Switch (p70)                        */
/* -------------------------------------------- */

/**
 * Keep the opponent a check card baits, once a card. Active GC only, as the card is made or settled.
 * @param {ChatMessage} message
 */
async function baitFrom(message) {
	if (!game.users.activeGM?.isSelf) return;
	const state = cardState(message);
	if (!state?.actor) return;
	const holder = resolved(state.target?.uuid ?? state.against);
	if (!holder?.system?.featEffects?.baitPenalty) return;
	const kept = holder.getFlag(SYSTEM_ID, BAITED_FLAG);
	if (cardBaited(kept, message.id) || !baitEarned(state, cardOutcome(state), holder.uuid)) return;
	await holder.setFlag(SYSTEM_ID, BAITED_FLAG, withBaited(kept, epochs().scene, state.actor, message.id));
	const opponent = resolved(state.actor);
	await postNote(holder, t("spycraft.classOptions.bait.baited", {
		name: shownName(holder), opponent: opponent ? shownName(opponent) : t("spycraft.classOptions.bait.someone"), penalty: BAIT_PENALTY
	}));
}

/* -------------------------------------------- */
/*  Status Quo (p69)                             */
/* -------------------------------------------- */

/**
 * The characters the user targets for Status Quo, and the check's DC. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{dc: number, names: string[]}|false}
 */
function prepareStatusQuo(actor, rule) {
	const targets = [...game.user.targets].map((token) => token.actor).filter((other) => other && other !== actor);
	if (targets.some((other) => other.type !== "npc")) return refuse("spycraft.classOptions.statusQuo.npcsOnly", { name: rule.label || rule.text });
	const { problem } = statusQuoTargets(targets.map((other) => ({ special: other.system.damageKind === "special", crowd: other.system.crowd })),
		Number(rule.statusQuo?.standard) || 1);
	if (problem) return refuse(`spycraft.classOptions.statusQuo.${problem}`, { count: Number(rule.statusQuo?.standard) || 1 });
	return {
		dc: statusQuoDc(targets.map((other) => other.system.attributes?.wis?.value ?? 0)),
		names: targets.map(shownName)
	};
}

/**
 * Roll the check. Closing its dialog gives back the use.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{dc: number, names: string[]}} state
 */
async function runStatusQuo(actor, rule, { dc, names }) {
	const message = await rollSkillCheck(actor, "manipulate", {
		check: "", attribute: "int", dc, tags: [...STATUS_QUO_TAGS], fresh: true, cardExtra: { statusQuo: { names } }
	});
	if (!message && rule.uses) await refundRuleUses(actor, spentRecords(rule, epochs({ actor })));
}

/**
 * The card's line for Status Quo: how long the witnesses keep quiet.
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function statusQuoNotes(state, outcome) {
	if (!state?.statusQuo) return [];
	const reading = statusQuoReading(outcome, state.dc);
	if (!reading) return [];
	const names = (state.statusQuo.names ?? []).join(", ");
	return [reading.overlooked ? t("spycraft.classOptions.statusQuo.overlooked", { names })
		: t("spycraft.classOptions.statusQuo.days", { names, days: reading.days })];
}

/* -------------------------------------------- */
/*  Orders (p42–43)                              */
/* -------------------------------------------- */

/**
 * The allies the order goes to, no more than the rule's `max`, and the order itself. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{allies: Actor[], text: string}|false>}
 */
async function prepareOrders(actor, rule) {
	const allies = [...game.user.targets].map((token) => token.actor).filter((other) => other && other !== actor);
	const max = Number.isFinite(Number(rule.max)) ? Math.max(1, Math.trunc(Number(rule.max))) : orderAllies(actor.system.attributes?.cha?.mod);
	if (allies.length > max) return refuse("spycraft.classOptions.orders.tooMany", { count: max });
	const text = await askText({
		title: rule.label || rule.text, label: t("spycraft.classOptions.orders.ask"), icon: "fa-solid fa-bullhorn",
		ok: { label: t("spycraft.classOptions.orders.give"), icon: "fa-solid fa-check" }
	});
	if (!text) return false;
	return { allies, text };
}

/**
 * Keep the order and post it, with its button for marking it carried out.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{allies: Actor[], text: string}} state
 */
async function runOrders(actor, rule, { allies, text }) {
	const bonus = Math.max(1, Math.trunc(Number(rule.orders?.bonus)) || 1);
	const order = { id: foundry.utils.randomID(), text, allies: allies.map((ally) => ally.uuid), bonus, session: epochs().session };
	await actor.setFlag(SYSTEM_ID, ORDERS_FLAG, withOrder(actor.getFlag(SYSTEM_ID, ORDERS_FLAG), order));
	const key = allies.length ? "spycraft.classOptions.orders.given" : "spycraft.classOptions.orders.givenSelf";
	await postNote(actor, t(key, { name: actor.name, order: text, allies: allies.map(shownName).join(", "), bonus }), {
		flags: { [ORDER_CARD]: { holder: actor.uuid, id: order.id } }
	});
}

/**
 * Mark an order carried out: it no longer gives its synergy.
 * @param {Actor} holder
 * @param {string} id
 */
async function orderCarriedOut(holder, id) {
	const kept = holder.getFlag(SYSTEM_ID, ORDERS_FLAG) ?? [];
	if (!kept.some((order) => order?.id === id)) return;
	await holder.setFlag(SYSTEM_ID, ORDERS_FLAG, withoutOrder(kept, id));
	await postNote(holder, t("spycraft.classOptions.orders.done", { name: holder.name }));
	for (const message of game.messages.filter((entry) => flagState(entry, ORDER_CARD)?.id === id)) ui.chat?.updateMessage?.(message);
}

/**
 * An order card's button, while the order is in force, for the Pointman's owners and the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateOrderCard(message, html) {
	const state = flagState(message, ORDER_CARD);
	if (!state?.holder) return;
	const holder = resolved(state.holder);
	const inForce = ordersOf(holder?.getFlag(SYSTEM_ID, ORDERS_FLAG), epochs().session);
	if (!holder?.isOwner || !inForce.some((order) => order.id === state.id)) return;
	appendControls(html, [{ action: "done", icon: "fa-solid fa-flag-checkered", label: t("spycraft.classOptions.orders.markDone") }],
		"orderDone", () => orderCarriedOut(holder, state.id));
}

/* -------------------------------------------- */

/** Called during init. */
export function registerClassOptions() {
	Hooks.on("createChatMessage", (message) => {
		baitFrom(message).catch((error) => console.error(error));
	});
	Hooks.on("updateChatMessage", (message) => {
		baitFrom(message).catch((error) => console.error(error));
	});
	registerCardNotes(statusQuoNotes);
	registerActionPart({ field: "statusQuo", posts: true, prepare: prepareStatusQuo, run: runStatusQuo });
	registerActionPart({ field: "orders", posts: true, prepare: prepareOrders, run: runOrders });
	Hooks.on("renderChatMessageHTML", activateOrderCard);
}
