import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState, registerCardNotes } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { baitEarned } from "../rules/bonus-dice.js";
import { cardOutcome } from "../rules/check-card.js";
import {
	BAIT_PENALTY, CROWD_FLAG, DIPLOMACY_FLAG, ORDERS_FLAG, PLACATED_FLAG, STATUS_QUO_TAGS, cardBaited, crowdClashes, crowdOrderNow, crowdRound,
	crowdTargets, diplomacyDc, diplomacyTargets, everyonePlacated, orderAllies, ordersOf, placatedCount, placatedNow, placatedTargets, statusQuoDc,
	statusQuoReading, statusQuoTargets, withBaited, withCrowdOrder, withOrder, withoutOrder
} from "../rules/class-options.js";
import { spentRecords } from "../rules/feat-uses.js";
import { TIME_UNITS } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { refuse } from "./check-results.js";
import { askText, rollSkillCheck } from "./check.js";
import { BAITED_FLAG, epochs, refundRuleUses, registerActionPart } from "./feat-rules.js";
import { registerAttackBar } from "./attack-bars.js";
import { isOpponent } from "./dramatic.js";
import { inCombat } from "./initiative.js";
import { shownName } from "./scene.js";
import { documentOf as resolved } from "./vehicle-feats.js";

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
 *
 * M109 adds Diplomatic Solution (Politico, p79), an action rule's `diplomacy`: once a scene, the user targets standard NPCs,
 * up to the career level × the Charisma modifier of them, and an Impress check is rolled against 10 + their best Will
 * save. On a success the GC's client talks down twice the margin of them, in the order targeted, for the class level's
 * minutes (`placated` flag). Their attacks warn, and an attack on one of them breaks it: the team gains a surprise round
 * and the Politico can't talk that one down again. Once every opponent in a running fight is placated, the GC's note
 * offers to end the combat.
 *
 * M147 adds Crowd Control (Counter-Terrorist, p71), an action rule's `crowd`: a full action; the user targets
 * non-combatant standard NPCs, up to the rule's `max` (10 × the Charisma score) of them, and gives one set of orders. The
 * GC's client keeps the orders on each NPC (`crowdOrders` flag) for the next round, when their attacks warn. Another
 * character's conflicting orders to the same NPCs for the same round cancel both there.
 */

/** The flag on a Crowd Control card: {by, byName, text, targets, combat, round, at}. */
const CROWD_CARD = "crowdCard";

/** The Crowd Control cards still being kept on their NPCs (crowdFrom), each after the one before. */
let crowdQueue = Promise.resolve();

/** The flag on the GC's note offering to end a fight whose opponents were all talked down: {combat}. */
const DIPLOMACY_END = "diplomacyEnd";

/** The flag on an order's card: {holder, id}. */
const ORDER_CARD = "orderCard";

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

/**
 * The characters the user targets for an ability that sways NPCs (Status Quo, Diplomatic Solution, Crowd Control),
 * other than the actor; refused, with `spycraft.classOptions.<key>.npcsOnly`, when one isn't an NPC.
 * @param {Actor} actor
 * @param {object} rule
 * @param {string} key
 * @returns {Actor[]|false}
 */
function targetedNpcs(actor, rule, key) {
	const targets = [...game.user.targets].map((token) => token.actor).filter((other) => other && other !== actor);
	if (targets.some((other) => other.type !== "npc")) return refuse(`spycraft.classOptions.${key}.npcsOnly`, { name: rule.label || rule.text });
	return targets;
}

/**
 * What the target rules (module/rules/class-options.js) read of an NPC: whether it's special, and the people a crowd
 * stands for.
 * @param {Actor} npc
 * @returns {{special: boolean, crowd: number}}
 */
const standingOf = (npc) => ({ special: npc.system.damageKind === "special", crowd: npc.system.crowd });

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
	const targets = targetedNpcs(actor, rule, "statusQuo");
	if (!targets) return false;
	const { problem } = statusQuoTargets(targets.map(standingOf), Number(rule.statusQuo?.standard) || 1);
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
/*  Diplomatic Solution (p79)                    */
/* -------------------------------------------- */

/**
 * The NPCs the user targets for Diplomatic Solution, and the check's DC. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{dc: number, targets: {uuid: string, name: string, crowd: number}[], minutes: number}|false}
 */
function prepareDiplomacy(actor, rule) {
	const targets = targetedNpcs(actor, rule, "diplomacy");
	if (!targets) return false;
	const kept = actor.getFlag(SYSTEM_ID, DIPLOMACY_FLAG) ?? {};
	if (kept.scene && String(kept.scene) === epochs().scene) return refuse("spycraft.classOptions.diplomacy.onceScene", { name: rule.label || rule.text });
	const burned = targets.filter((other) => (kept.burned ?? []).includes(other.uuid));
	if (burned.length) return refuse("spycraft.classOptions.diplomacy.burned", { names: burned.map(shownName).join(", ") });
	const { problem, limit } = diplomacyTargets(targets.map(standingOf), {
		careerLevel: actor.system.careerLevel, chaMod: actor.system.attributes?.cha?.mod
	});
	if (problem) return refuse(`spycraft.classOptions.diplomacy.${problem}`, { count: limit });
	return {
		dc: diplomacyDc(targets.map((other) => other.system.saves?.will?.total ?? 0)),
		targets: targets.map((other) => ({ uuid: other.uuid, name: shownName(other), crowd: Math.trunc(Number(other.system.crowd)) || 0 })),
		minutes: Math.max(1, Math.trunc(Number(rule.value)) || 1)
	};
}

/**
 * Roll the Impress check, once this scene. Closing its dialog gives back the use.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{dc: number, targets: object[], minutes: number}} state
 */
async function runDiplomacy(actor, rule, { dc, targets, minutes }) {
	const kept = actor.getFlag(SYSTEM_ID, DIPLOMACY_FLAG) ?? {};
	await actor.setFlag(SYSTEM_ID, DIPLOMACY_FLAG, { ...kept, scene: epochs().scene });
	const message = await rollSkillCheck(actor, "impress", { check: "", dc, fresh: true, cardExtra: { diplomacy: { targets, minutes } } });
	if (message) return;
	if (rule.uses) await refundRuleUses(actor, spentRecords(rule, epochs({ actor })));
	await actor.setFlag(SYSTEM_ID, DIPLOMACY_FLAG, kept);
}

/**
 * The card's line for Diplomatic Solution: how many it talks down.
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function diplomacyNotes(state, outcome) {
	if (!state?.diplomacy || outcome?.success !== true) return [];
	const count = placatedCount(outcome, state.dc);
	return [t("spycraft.classOptions.diplomacy.count", { count, minutes: state.diplomacy.minutes })];
}

/**
 * Talk down the targets a Diplomatic Solution card's success reaches, those not placated already, as it's made or
 * boosted. Active GC only. Once every opponent in the running fight is placated, a note offers to end it.
 * @param {ChatMessage} message
 */
async function placateFrom(message) {
	if (!game.users.activeGM?.isSelf) return;
	const state = cardState(message);
	if (!state?.diplomacy || !state.actor) return;
	const outcome = cardOutcome(state);
	const count = placatedCount(outcome, state.dc);
	if (!count) return;
	const holder = resolved(state.actor);
	const until = game.time.worldTime + state.diplomacy.minutes * TIME_UNITS.minute;
	const fresh = placatedTargets(state.diplomacy.targets, count).map(resolved)
		.filter((other) => other && other.getFlag(SYSTEM_ID, PLACATED_FLAG)?.card !== message.id);
	if (!fresh.length) return;
	for (const other of fresh) {
		await other.setFlag(SYSTEM_ID, PLACATED_FLAG, { by: state.actor, byName: holder ? shownName(holder) : "", until, card: message.id });
	}
	await postNote(holder, t("spycraft.classOptions.diplomacy.placated", {
		name: holder ? shownName(holder) : "", names: fresh.map(shownName).join(", "), minutes: state.diplomacy.minutes
	}));
	const combat = game.combats.find((entry) => entry.started && entry.combatants.some((combatant) => fresh.includes(combatant.actor)));
	const opponents = combat?.combatants.filter((combatant) => isOpponent(combatant)) ?? [];
	if (combat && everyonePlacated(opponents.map((combatant) => placatedNow(combatant.actor?.getFlag(SYSTEM_ID, PLACATED_FLAG), game.time.worldTime)))) {
		await postNote(null, t("spycraft.classOptions.diplomacy.allPlacated"), { mode: "gm", flags: { [DIPLOMACY_END]: { combat: combat.id } } });
	}
}

/**
 * An attack on a placated NPC breaks it (p79): the team gains a surprise round, and the Politico may never talk that
 * one down again. Active GC only, as the attack card is made.
 * @param {ChatMessage} message
 */
async function breakPlacated(message) {
	if (!game.users.activeGM?.isSelf) return;
	const attack = cardState(message)?.attack;
	if (!attack) return;
	const uuids = [attack.target?.uuid, ...(attack.targets ?? []).map((entry) => entry.uuid)].filter(Boolean);
	for (const target of uuids.map(resolved)) {
		const flag = target?.getFlag(SYSTEM_ID, PLACATED_FLAG);
		if (!placatedNow(flag, game.time.worldTime)) continue;
		await target.setFlag(SYSTEM_ID, PLACATED_FLAG, { ...flag, broken: true });
		const holder = resolved(flag.by);
		if (holder) {
			const kept = holder.getFlag(SYSTEM_ID, DIPLOMACY_FLAG) ?? {};
			await holder.setFlag(SYSTEM_ID, DIPLOMACY_FLAG, { ...kept, burned: [...new Set([...(kept.burned ?? []), target.uuid])] });
		}
		await postNote(null, t("spycraft.classOptions.diplomacy.broken", { name: shownName(target), politico: flag.byName || "" }));
	}
}

/**
 * The GC's button ending a fight whose opponents were all talked down (p79).
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDiplomacyEnd(message, html) {
	const state = flagState(message, DIPLOMACY_END);
	const combat = state?.combat ? game.combats.get(state.combat) : null;
	if (!combat || !game.user.isGM) return;
	appendControls(html, [{ action: "end", icon: "fa-solid fa-dove", label: t("spycraft.classOptions.diplomacy.endCombat") }], "diplomacyEnd", () => combat.delete());
}

/* -------------------------------------------- */
/*  Crowd Control (p71; M147)                    */
/* -------------------------------------------- */

/**
 * The game's moment for crowd orders: the running fight and its round, and the game clock.
 * @returns {{combat: string|null, round: number, time: number}}
 */
function crowdNow() {
	const combat = game.combat?.started ? game.combat : null;
	return { combat: combat?.id ?? null, round: combat?.round ?? 0, time: game.time.worldTime };
}

/**
 * The NPCs the user targets for Crowd Control, and the orders. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{targets: {uuid: string, name: string}[], text: string, count: number}|false>}
 */
async function prepareCrowd(actor, rule) {
	const targets = targetedNpcs(actor, rule, "crowd");
	if (!targets) return false;
	const max = Math.trunc(Number(rule.crowd?.max)) || 0;
	const { problem, count } = crowdTargets(targets.map((other) => ({ ...standingOf(other), fighting: inCombat(other) })), max);
	if (problem) return refuse(`spycraft.classOptions.crowd.${problem}`, { count: max });
	const text = await askText({
		title: rule.label || rule.text, label: t("spycraft.classOptions.crowd.ask"), hint: t("spycraft.classOptions.crowd.hint"),
		icon: "fa-solid fa-bullhorn", ok: { label: t("spycraft.classOptions.orders.give"), icon: "fa-solid fa-check" }
	});
	if (!text) return false;
	return { targets: targets.map((other) => ({ uuid: other.uuid, name: shownName(other) })), text, count };
}

/**
 * Shout the orders: the card the GC's client keeps them from.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{targets: {uuid: string, name: string}[], text: string, count: number}} state
 */
async function runCrowd(actor, _rule, { targets, text, count }) {
	const order = { id: foundry.utils.randomID(), by: actor.uuid, byName: shownName(actor), text, targets: targets.map((entry) => entry.uuid), ...crowdRound(crowdNow()) };
	await postNote(actor, t("spycraft.classOptions.crowd.given", { name: shownName(actor), order: text, names: targets.map((entry) => entry.name).join(", "), count }), {
		flags: { [CROWD_CARD]: order }
	});
}

/**
 * Keep a Crowd Control card's orders on its NPCs. Active GC only, as the card is made. Where another character's
 * conflicting orders already stand for the same round, both are cancelled on those NPCs (p71). Cards are taken one at a
 * time (crowdQueue), since each reads an NPC's orders before writing them back.
 * @param {ChatMessage} message
 */
async function crowdFrom(message) {
	if (!game.users.activeGM?.isSelf) return;
	const order = flagState(message, CROWD_CARD);
	if (!order?.by) return;
	const now = crowdNow();
	const { targets: _targets, ...entry } = order;
	const clashed = [];
	const npcs = [...new Set((order.targets ?? []).map(resolved).filter(Boolean))];
	// Each NPC's orders are its own, so the writes go out together.
	await Promise.all(npcs.map((npc) => {
		const kept = npc.getFlag(SYSTEM_ID, CROWD_FLAG) ?? [];
		const clashes = crowdClashes(kept, entry);
		const ids = new Set(clashes.map((other) => other.id));
		const marked = kept.map((other) => (ids.has(other.id) ? { ...other, cancelled: true } : other));
		if (clashes.length) clashed.push({ npc, by: clashes.map((other) => other.byName) });
		return npc.setFlag(SYSTEM_ID, CROWD_FLAG, withCrowdOrder(marked, { ...entry, cancelled: clashes.length > 0 }, now));
	}));
	if (!clashed.length) return;
	const others = [...new Set(clashed.flatMap((entry) => entry.by))].join(", ");
	await postNote(null, t("spycraft.classOptions.crowd.cancelled", { name: order.byName, others, names: clashed.map((entry) => shownName(entry.npc)).join(", ") }));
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
	// Diplomatic Solution (p79; M109).
	registerCardNotes(diplomacyNotes);
	registerActionPart({ field: "diplomacy", posts: true, prepare: prepareDiplomacy, run: runDiplomacy });
	Hooks.on("createChatMessage", (message) => {
		placateFrom(message).catch((error) => console.error(error));
		breakPlacated(message).catch((error) => console.error(error));
	});
	Hooks.on("updateChatMessage", (message) => {
		placateFrom(message).catch((error) => console.error(error));
	});
	Hooks.on("renderChatMessageHTML", activateDiplomacyEnd);
	// Crowd Control (p71; M147): an NPC following orders this round makes no attack, as its orders may hold none.
	registerActionPart({ field: "crowd", posts: true, prepare: prepareCrowd, run: runCrowd });
	Hooks.on("createChatMessage", (message) => {
		crowdQueue = crowdQueue.then(() => crowdFrom(message)).catch((error) => console.error(error));
	});
	registerAttackBar("crowdOrders", {
		standing: (attacker) => Boolean(crowdOrderNow(attacker.getFlag?.(SYSTEM_ID, CROWD_FLAG), crowdNow())),
		warning: "spycraft.classOptions.crowd.barred",
		warningData: (attacker) => ({ name: shownName(attacker), by: crowdOrderNow(attacker.getFlag(SYSTEM_ID, CROWD_FLAG), crowdNow())?.byName ?? "" })
	});
	// A placated NPC starts nothing new against the Politico's side; the GC may still go on.
	registerAttackBar("placated", {
		standing: (attacker) => placatedNow(attacker.getFlag?.(SYSTEM_ID, PLACATED_FLAG), game.time.worldTime),
		warning: "spycraft.classOptions.diplomacy.barred",
		warningData: (attacker) => ({ name: shownName(attacker), politico: attacker.getFlag(SYSTEM_ID, PLACATED_FLAG)?.byName ?? "" })
	});
}
