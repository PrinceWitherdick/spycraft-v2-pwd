import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState, registerCardNotes } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { baitEarned } from "../rules/bonus-dice.js";
import { cardOutcome } from "../rules/check-card.js";
import { CROWD_FLAG, crowdFollowed, crowdOrdersNow, crowdRivals, crowdTargets, withCrowdOrders } from "../rules/class-extras.js";
import {
	BAIT_PENALTY, DIPLOMACY_FLAG, ORDERS_FLAG, PLACATED_FLAG, STATUS_QUO_TAGS, cardBaited, diplomacyDc, diplomacyTargets, everyonePlacated, orderAllies,
	ordersOf, placatedCount, placatedNow, placatedTargets, statusQuoDc, statusQuoReading, statusQuoTargets, withBaited, withOrder, withoutOrder
} from "../rules/class-options.js";
import { spentRecords } from "../rules/feat-uses.js";
import { TIME_UNITS } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { refuse } from "./check-results.js";
import { askText, confirm, rollSkillCheck } from "./check.js";
import { BAITED_FLAG, epochs, refundRuleUses, registerActionPart } from "./feat-rules.js";
import { registerAttackBar } from "./attack-bars.js";
import { isOpponent } from "./dramatic.js";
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
 * M147 adds Crowd Control (Counter-Terrorist, p71), an action rule's `crowd`: a full action shouting one set of orders
 * at the targeted standard NPCs who aren't in a started fight, up to 10 × the Charisma score of them. Its card (`crowd`
 * flag) has the GC's client keep the orders on each NPC (`crowdOrders` flag) for the round after (outside a fight, the
 * scene). An NPC following them warns as it attacks in that round, since the orders may hold no attack. Orders given to
 * NPCs another character ordered for the same round are asked about: when the player says they conflict, every one of
 * those sets is cancelled, the new one too, and their uses stay spent.
 */


/** The flag on the GC's note offering to end a fight whose opponents were all talked down: {combat}. */
const DIPLOMACY_END = "diplomacyEnd";

/** The flag on an order's card: {holder, id}. */
const ORDER_CARD = "orderCard";

/** The flag on Crowd Control's card: {by, byName, order, targets, conflicts, combat, round, scene}. */
const CROWD_CARD = "crowd";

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
/*  Diplomatic Solution (p79)                    */
/* -------------------------------------------- */

/**
 * The NPCs the user targets for Diplomatic Solution, and the check's DC. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{dc: number, targets: {uuid: string, name: string, crowd: number}[], minutes: number}|false}
 */
function prepareDiplomacy(actor, rule) {
	const targets = [...game.user.targets].map((token) => token.actor).filter((other) => other && other !== actor);
	if (targets.some((other) => other.type !== "npc")) return refuse("spycraft.classOptions.diplomacy.npcsOnly", { name: rule.label || rule.text });
	const kept = actor.getFlag(SYSTEM_ID, DIPLOMACY_FLAG) ?? {};
	if (kept.scene && String(kept.scene) === epochs().scene) return refuse("spycraft.classOptions.diplomacy.onceScene", { name: rule.label || rule.text });
	const burned = targets.filter((other) => (kept.burned ?? []).includes(other.uuid));
	if (burned.length) return refuse("spycraft.classOptions.diplomacy.burned", { names: burned.map(shownName).join(", ") });
	const { problem, limit } = diplomacyTargets(targets.map((other) => ({ special: other.system.damageKind === "special", crowd: other.system.crowd })), {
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
/*  Crowd Control (p71; M147)                    */
/* -------------------------------------------- */

/**
 * The fight and round now, and the scene, for when orders are followed.
 * @returns {{combat: string|null, round: number, scene: string}}
 */
function crowdNow() {
	const combat = game.combat?.started ? game.combat : null;
	return { combat: combat?.id ?? null, round: combat?.round ?? 0, scene: epochs().scene };
}

/**
 * Whether a character is in a fight that has started: Crowd Control commands only non-combatants (p71).
 * @param {Actor} actor
 * @returns {boolean}
 */
const fighting = (actor) => game.combats.some((combat) => combat.started && combat.combatants.some((combatant) => combatant.actor === actor));

/**
 * The NPCs the user targets, the orders, and whose orders they conflict with. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareCrowd(actor, rule) {
	const targets = [...game.user.targets].map((token) => token.actor).filter((other) => other && other !== actor);
	const { count, limit, problem } = crowdTargets(targets.map((other) => ({
		npc: other.type === "npc", special: other.system.damageKind === "special", fighting: fighting(other), crowd: other.system.crowd
	})), actor.system.attributes?.cha?.value);
	if (problem) return refuse(`spycraft.classOptions.crowd.${problem}`, { count: limit, name: rule.label || rule.text });
	const order = await askText({
		title: rule.label || rule.text, label: t("spycraft.classOptions.crowd.ask"), hint: t("spycraft.classOptions.crowd.hint"),
		icon: "fa-solid fa-bullhorn", ok: { label: t("spycraft.classOptions.crowd.give"), icon: "fa-solid fa-check" }
	});
	if (!order) return false;
	// Orders another character gave the same NPCs for the same round: the player says whether these conflict (p71).
	const now = crowdNow();
	const followed = crowdFollowed(now);
	const rivals = targets.flatMap((other) => crowdRivals(other.getFlag(SYSTEM_ID, CROWD_FLAG), actor.uuid, now))
		.filter((entry) => (entry.combat ?? null) === followed.combat && (followed.combat ? entry.round === followed.round : true));
	const givers = [...new Map(rivals.map((entry) => [entry.by, entry])).values()];
	let conflicts = [];
	if (givers.length) {
		const said = givers.map((entry) => t("spycraft.classOptions.crowd.said", { name: entry.byName, order: entry.order })).join(" ");
		if (await confirm(rule.label || rule.text, t("spycraft.classOptions.crowd.conflictAsk", { said, order }))) conflicts = givers.map((entry) => entry.by);
	}
	return { order, count, conflicts, conflictNames: givers.filter((entry) => conflicts.includes(entry.by)).map((entry) => entry.byName), followed,
		targets: targets.map((other) => ({ uuid: other.uuid, name: shownName(other) })) };
}

/**
 * Post the orders, which the GC's client keeps on the NPCs.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {object} state
 */
async function runCrowd(actor, _rule, { order, count, conflicts, conflictNames, followed, targets }) {
	const names = targets.map((entry) => entry.name).join(", ");
	const when = t(followed.combat ? "spycraft.classOptions.crowd.nextRound" : "spycraft.classOptions.crowd.thisScene");
	const lines = [t("spycraft.classOptions.crowd.given", { name: actor.name, count, names, order, when })];
	if (conflicts.length) lines.push(t("spycraft.classOptions.crowd.cancelled", { others: conflictNames.join(", ") }));
	await postNote(actor, lines.join(" "), {
		flags: { [CROWD_CARD]: { by: actor.uuid, byName: actor.name, order, targets: targets.map((entry) => entry.uuid), conflicts, ...followed } }
	});
}

/**
 * Keep a Crowd Control card's orders on its NPCs, once a card, cancelling those they conflict with. Active GC only, as
 * the card is made.
 * @param {ChatMessage} message
 */
async function crowdFrom(message) {
	if (!game.users.activeGM?.isSelf) return;
	const state = flagState(message, CROWD_CARD);
	if (!state?.by) return;
	const entry = { by: state.by, byName: state.byName, order: state.order, combat: state.combat ?? null, round: state.round ?? null, scene: String(state.scene), card: message.id };
	for (const target of (state.targets ?? []).map(resolved).filter(Boolean)) {
		const kept = target.getFlag(SYSTEM_ID, CROWD_FLAG) ?? [];
		if (kept.some((other) => other?.card === message.id)) continue;
		// Only what's still to be followed is kept, so the list doesn't grow.
		const current = crowdOrdersNow(kept, crowdNow());
		await target.setFlag(SYSTEM_ID, CROWD_FLAG, withCrowdOrders(current, entry, { conflicts: state.conflicts ?? [] }));
	}
}

/**
 * The orders an NPC follows in the round of a started fight now, if any (p71).
 * @param {Actor} actor
 * @returns {object|null}
 */
function followingNow(actor) {
	const combat = game.combat?.started ? game.combat : null;
	if (!combat) return null;
	return (actor?.getFlag?.(SYSTEM_ID, CROWD_FLAG) ?? []).find((entry) => entry && !entry.cancelled && entry.combat === combat.id && entry.round === combat.round) ?? null;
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
	// A placated NPC starts nothing new against the Politico's side; the GC may still go on.
	registerAttackBar("placated", {
		standing: (attacker) => placatedNow(attacker.getFlag?.(SYSTEM_ID, PLACATED_FLAG), game.time.worldTime),
		warning: "spycraft.classOptions.diplomacy.barred",
		warningData: (attacker) => ({ name: shownName(attacker), politico: attacker.getFlag(SYSTEM_ID, PLACATED_FLAG)?.byName ?? "" })
	});
	// Crowd Control (p71; M147).
	registerActionPart({ field: "crowd", posts: true, prepare: prepareCrowd, run: runCrowd });
	Hooks.on("createChatMessage", (message) => {
		crowdFrom(message).catch((error) => console.error(error));
	});
	// Orders followed this round hold no attack (p71); the GC may still go on.
	registerAttackBar("crowd", {
		standing: (attacker) => Boolean(followingNow(attacker)),
		warning: "spycraft.classOptions.crowd.barred",
		warningData: (attacker) => ({ name: shownName(attacker), by: followingNow(attacker)?.byName ?? "", order: followingNow(attacker)?.order ?? "" })
	});
}
