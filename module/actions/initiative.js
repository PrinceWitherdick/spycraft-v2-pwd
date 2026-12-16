import { rollRules, rollerContext } from "./feat-rules.js";
import { postNote } from "../chat/cards.js";
import { cardState, postCheckCard, staleInitiative } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { PLAIN_CHECK, cardFluid, cardOutcome } from "../rules/check-card.js";
import { DRAMATIC_INITIATIVE_MAX } from "../rules/action-dice.js";
import { SHAKEN, costsInitiative } from "../rules/conditions.js";
import { FLUID_EVENTS, delay, press, staleFight } from "../rules/initiative.js";
import { turnUndoRecord, turnUndoRefusal, turnUndoUpdate } from "../rules/turn-panel.js";
import { stackModifiers } from "../rules/modifiers.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { actionNote, canAct, ownTurn } from "./combat-actions.js";
import { lateAction } from "./dials.js";
import { doublesInitiative, initiativeCount } from "./dramatic.js";
import { NOTICE_OPTION, QUIET_OPTION, fluidLabel, fluidList, registerInitiativeNotices } from "./initiative-notices.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * Fluid Initiative in play (p325–327, p358–361). A combatant's count is its
 * `initiative`; the Table 5.2 modifiers it earns during a round wait in its
 * `system.pending`, filed by the source that gave them, until the round ends
 * (module/documents/combat.js). Press and Delay change the count on the
 * spot; a Ready action's trigger changes it when the round ends.
 */

/**
 * An option on creating combatants: they join the fight under way on purpose, so aren't flat-footed (p325; M150), as a
 * recruited NPC does (module/documents/combat.js).
 */
export const JOINED_OPTION = `${SYSTEM_ID}JoinedOnPurpose`;

/** In the static variant only Regroup and character options (entered as "other") move a count (p327). */
const STATIC_EVENTS = Object.freeze(["regroup", "other"]);

// Kept with the notices, which import nothing from here; re-exported for the modules that use them.
export { NOTICE_OPTION, QUIET_OPTION, fluidLabel, fluidList };

/**
 * The modifiers the mode in play counts: all of them, or in the static
 * variant only Regroup and character options (p327).
 * @param {{event: string, value: number, label?: string}[]} entries
 * @returns {{event: string, value: number, label?: string}[]}
 */
function keptFluid(entries) {
	const kept = initiativeMode() === "static" ? entries.filter((entry) => STATIC_EVENTS.includes(entry.event)) : entries;
	return kept.filter((entry) => entry.value);
}

/**
 * The line a card or dialog shows for what a check or action costs or earns a
 * character's count at the round's end; empty outside a combat, or when the
 * mode in play counts none of it.
 * @param {Actor|null} actor
 * @param {{event: string, value: number, label?: string}[]} entries
 * @returns {string}
 */
export function fluidCostLine(actor, entries) {
	const kept = keptFluid(entries ?? []);
	if (!kept.length || !inCombat(actor)) return "";
	// What the count will really lose: Uncanny Dodge IV's halving, as fluidUpdate writes it (F-213).
	return t("spycraft.combat.cardLine", { list: fluidList(kept.map((entry) => ({ ...entry, value: takenFluid(actor, entry) }))) });
}

/** @returns {"fluid"|"static"} */
export function initiativeMode() {
	try {
		return getSetting(SETTINGS.initiativeMode) ?? "fluid";
	} catch {
		return "fluid";
	}
}

/**
 * An actor's combatant in a combat under way: the active one first, then any
 * other that has started. `game.combat` is only the one this client's tracker
 * shows, which may be another.
 * @param {Actor} actor
 * @returns {Combatant|null}
 */
export function combatantOf(actor) {
	if (!actor) return null;
	const combats = [...new Set([game.combats.active, ...game.combats.filter((combat) => combat.started)])].filter(Boolean);
	for (const combat of combats) {
		const combatant = combat.getCombatantsByActor(actor)[0];
		if (combatant) return combatant;
	}
	return null;
}

/**
 * Count an action against a character's round, in a started fight only.
 * @param {Actor} actor
 * @param {"free"|"half"|"full"|"round"} time
 * @returns {Promise<boolean>} Whether it was counted.
 */
export async function spendInFight(actor, time) {
	if (!combatantOf(actor)?.combat?.started) return false;
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, time);
	return true;
}

/**
 * When it is for a character's shots (M119, module/rules/weapon-quirks.js firedThisRound): their own started fight
 * and its round, which isn't always the one a client is viewing, or "" outside one; and the world and real clocks.
 * @param {Actor|null|undefined} actor
 * @returns {{combat: string, round: number, time: number, at: number}}
 */
export function shotClock(actor) {
	const combat = combatantOf(actor)?.combat;
	const started = Boolean(combat?.started);
	return { combat: started ? combat.id : "", round: started ? combat.round : 0, time: game.time?.worldTime ?? 0, at: Date.now() };
}

/**
 * The round of a combatant's combat once it has started, or 0.
 * @param {Combatant|null|undefined} combatant
 * @returns {number}
 */
export const combatRound = (combatant) => (combatant?.combat?.started ? combatant.combat.round : 0);

/**
 * Whether a character is in any combat that has started.
 * @param {Actor|null} actor
 * @returns {boolean}
 */
export const inCombat = (actor) => Boolean(actor) && game.combats.some((combat) => combat.started && combat.getCombatantsByActor(actor).length > 0);

/**
 * An actor's Initiative bonus and its parts, for the check and for ties.
 * Vehicles have none of their own.
 * @param {Actor|null} actor
 * @returns {{total: number, parts: {label: string, value: number, type?: string}[]}}
 */
export function initiativeBonus(actor) {
	const initiative = actor?.system?.initiative;
	if (!initiative || typeof initiative !== "object") return { total: 0, parts: [] };
	// Feats', abilities' and an ambush's modifiers that certainly apply, since Initiative has no dialog.
	const extra = rollRules(actor, "initiative", rollerContext(actor)).modifiers;
	const parts = [
		{ label: "initiative", value: initiative.base },
		{ label: "attribute", value: initiative.mod },
		// Named for whose it is, not "Origin" (F-167).
		{ label: "insight", type: "insight", value: initiative.insight ?? 0, ...(initiative.insightName ? { name: initiative.insightName } : {}) },
		{ label: "conditions", value: initiative.conditions ?? 0 },
		...extra
	];
	return { total: initiative.total + extra.reduce((sum, part) => sum + (Number(part.value) || 0), 0), parts };
}

/**
 * Update a combatant this user owns; anyone else's is left alone. The
 * changes that reach other people's combatants (damage, failed saves) run on
 * the GM's client or the owner's.
 * @param {Combatant} combatant
 * @param {object} update
 * @param {object} [options] Passed to the update, e.g. `combatTurn`.
 * @returns {Promise<boolean>}
 */
async function updateCombatant(combatant, update, options = {}) {
	if (!combatant.isOwner) return false;
	await combatant.update(update, options);
	return true;
}

/**
 * The key a source's modifiers are filed under: no dots, which would read as a path.
 * @param {string} source
 * @returns {string}
 */
const fluidKey = (source) => String(source).replace(/[^\w-]/g, "-");

/**
 * The count changes others' attacks and effects bring, which Uncanny Dodge IV halves (p86). An "other" change counts
 * only when its entry says it came from someone else (`byOthers`, as Brush's does), never a cost the character chose.
 */
const OTHERS_FLUID = new Set(["criticalInjury", "loseWounds", "criticalWounds", "electrical", "diversion", "failedSave", "failedStressSave",
	"failedExplosiveSave"]);

/**
 * What a count change is once it lands: Uncanny Dodge IV halves what others' attacks and effects take off (p86).
 * @param {Actor|null} actor
 * @param {{event: string, value: number, byOthers?: boolean}} entry
 * @returns {number}
 */
function takenFluid(actor, entry) {
	const halved = Boolean(actor?.system?.featEffects?.halfFluidLoss);
	const fromOthers = OTHERS_FLUID.has(entry.event) || Boolean(entry.byOthers);
	return (halved && entry.value < 0 && fromOthers ? Math.trunc(entry.value / 2) : Math.trunc(entry.value)) || 0;
}

/**
 * The update that replaces the modifiers a source has given a combatant this
 * round, leaving out events the static variant ignores; null if nothing changes.
 * @param {Combatant} combatant
 * @param {string} source
 * @param {{event: string, value: number, label?: string, byOthers?: boolean}[]} entries `byOthers` marks a change
 *   someone else's attack or effect brings.
 * @returns {object|null}
 */
export function fluidUpdate(combatant, source, entries) {
	const key = fluidKey(source);
	const next = keptFluid(entries).map((entry) => ({
		event: entry.event in FLUID_EVENTS ? entry.event : "other",
		value: takenFluid(combatant.actor, entry),
		label: entry.label ?? ""
	}));
	const current = combatant.system.pending[key] ?? [];
	const same = (list) => list.map(({ event, value }) => `${event}|${value}`).join();
	if (same(current) === same(next)) return null;
	return next.length ? { [`system.pending.${key}`]: next } : deletionUpdate(`system.pending.${key}`);
}

/**
 * Replace the modifiers a source has given an actor's combatant this round.
 * Nothing happens outside a started combat, or in the static variant for events it ignores.
 * @param {Actor} actor
 * @param {string} source  A chat message id, or another key that marks the origin.
 * @param {{event: string, value: number, label?: string}[]} entries
 * @param {object} [options]
 * @param {Combatant} [options.combatant] The combatant, when the caller already has it.
 * @param {boolean} [options.quiet=false] The caller shows the change itself (fluidCostLine), so the owners get no notice.
 * @returns {Promise<boolean>}
 */
export async function setFluid(actor, source, entries, { combatant = combatantOf(actor), quiet = false } = {}) {
	if (!combatant?.combat?.started) return false;
	const update = fluidUpdate(combatant, source, entries);
	return update ? updateCombatant(combatant, update, quiet ? { [QUIET_OPTION]: true } : {}) : true;
}

/**
 * Add one modifier to an actor's combatant, under a source of its own.
 * @param {Actor} actor
 * @param {string} event A key of FLUID_EVENTS.
 * @param {number} value
 * @param {string} [label]
 * @param {object} [options] As for setFluid.
 * @returns {Promise<boolean>}
 */
export function addFluid(actor, event, value, label = "", options = {}) {
	return setFluid(actor, `${event}-${foundry.utils.randomID()}`, [{ event, value, label }], options);
}

/**
 * Note that a weapon has been used untrained this round, which costs −4
 * once per weapon (Table 5.2 *).
 * @param {Actor} actor
 * @param {string} weapon A weapon's id, or "unarmed".
 * @returns {boolean} Whether this is its first untrained use this round.
 */
export function firstUntrainedUse(actor, weapon) {
	return !combatantOf(actor)?.system.untrained.has(weapon);
}

/**
 * Change the count of the combatant whose turn it is, and hand the turn to
 * whoever now stands where they stood: they act later this round (p358, p360).
 * Left alone, the tracker would follow the combatant down the order and skip
 * everyone they passed.
 * @param {Combatant} combatant
 * @param {object} update
 * @param {object} [options] More update options.
 */
function moveOnTurn(combatant, update, options = {}) {
	const combat = combatant.combat;
	return updateCombatant(combatant, update, { ...options, ...(combat?.started ? { combatTurn: combat.turn } : {}) });
}

/**
 * Press: 20 off the count for an extra half action now, once a round, from a
 * count of 25 or more (p360). The half action comes at once; the
 * character's other actions wait for the new count.
 * @param {Combatant} combatant
 */
export async function pressCombatant(combatant) {
	const result = press({ count: combatant.initiative ?? 0, pressed: combatant.system.pressed, mode: initiativeMode() });
	if (!result.allowed) return warn(`spycraft.combat.cantPress.${result.reason}`);
	if (!ownTurn(combatant) || !canAct(combatant.actor, { press: true })) return;
	// Press's note says where the count went, so it needs no notice of its own.
	await moveOnTurn(combatant, {
		initiative: result.count, "system.pressed": true, "system.mustPress": false, "system.turnUndo": undoRecord("press", combatant)
	}, { [QUIET_OPTION]: true });
	await actionNote(combatant.actor, t("spycraft.combat.pressed", { name: combatant.name, count: result.count }));
}

/**
 * Delay to a lower count this round (p358). The static variant only lets
 * Regroup and character options move a count (p327).
 * @param {Combatant} combatant
 * @param {number} to
 */
export async function delayCombatant(combatant, to) {
	if (initiativeMode() === "static") return warn("spycraft.combat.staticOnly");
	const bonus = initiativeBonus(combatant.actor).total;
	const result = delay({ count: combatant.initiative ?? 0, bonus, delayed: combatant.system.delayed, to });
	if (!result.allowed) return warn("spycraft.combat.cantDelay");
	if (!ownTurn(combatant) || !canAct(combatant.actor)) return;
	await moveOnTurn(combatant, {
		initiative: result.count, "system.delayed": combatant.system.delayed + result.steps, "system.turnUndo": undoRecord("delay", combatant)
	});
}

/**
 * What a Press or Delay is about to change, to take it back with (M153).
 * @param {"press"|"delay"} kind
 * @param {Combatant} combatant
 * @returns {object|null} Null outside a started fight.
 */
function undoRecord(kind, combatant) {
	const combat = combatant.combat;
	if (!combat?.started) return null;
	return turnUndoRecord(kind, { round: combat.round, turn: combat.turn, initiative: combatant.initiative, system: combatant.system });
}

/**
 * Why a combatant's last Press or Delay can't be taken back now, or null if it can (M153).
 * @param {Combatant} combatant
 * @returns {string|null} A key under spycraft.turnPanel.undoRefused.
 */
function turnUndoBlock(combatant) {
	const combat = combatant.combat;
	if (!combat?.started) return "none";
	return turnUndoRefusal(combatant.system.turnUndo, { round: combat.round, turn: combat.turn, spent: combatant.system.spent, actions: combatant.system.actions });
}

/**
 * Whether what refuses taking a Press or Delay back is only that the character has acted, with the budget dial not
 * enforcing (M188): it's warned of and done.
 * @param {string|null} refused turnUndoBlock's.
 */
const undoAnyway = (refused) => refused === "acted" && lateAction(true) === "warn";

/**
 * Whether the turn panel offers to take back a combatant's last Press or Delay (M153): while nothing refuses it, and
 * after the character has acted too unless the budget dial enforces (M188), when undoTurnChange warns.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
export function turnUndoOffered(combatant) {
	const refused = turnUndoBlock(combatant);
	return !refused || undoAnyway(refused);
}

/**
 * Take back a combatant's last Press or Delay (M153): the count, Press's once a round and the steps delayed go back,
 * and the turn stays theirs. After the character has acted it's refused with the budget dial at enforce, else warned of
 * and done, the GC's call (M188); once the round or turn has moved on, or with nothing to take back, always refused.
 * @param {Combatant} combatant
 */
export async function undoTurnChange(combatant) {
	const refused = turnUndoBlock(combatant);
	if (undoAnyway(refused)) warn("spycraft.turnPanel.undoAnyway", { name: combatant.name });
	else if (refused) return warn(`spycraft.turnPanel.undoRefused.${refused}`, { name: combatant.name });
	const record = combatant.system.turnUndo;
	const { update, turn } = turnUndoUpdate(record);
	if (!(await updateCombatant(combatant, update, { combatTurn: turn }))) return;
	await postNote(combatant.actor, t(`spycraft.turnPanel.undone.${record.kind}`, { name: combatant.name, count: record.initiative }));
}

/**
 * Take a modifier off a combatant (the GM correcting the tracker).
 * @param {Combatant} combatant
 * @param {string} source The key it's filed under.
 * @param {number} index
 */
export async function removeFluid(combatant, source, index) {
	const entries = (combatant.system.pending[source] ?? []).filter((_, other) => other !== index);
	await updateCombatant(combatant, entries.length ? { [`system.pending.${source}`]: entries } : deletionUpdate(`system.pending.${source}`));
}

/**
 * @typedef {object} InitiativeCheck
 * @property {Combatant} combatant
 * @property {Roll} roll
 * @property {{total: number, modifiers: object[]}} stacked The Initiative bonus.
 * @property {{kept: number, other: number, by: string}|null} [rolledTwice] Lightning Reflexes' two rolls (p176).
 * @property {object} update The combatant's new count and tie-breaking roll.
 */

/**
 * Roll a combatant's Initiative check (p325): 1d20 + the Initiative bonus,
 * with no threat or error, and a hidden d20 to break ties the bonus doesn't.
 * The combat saves every count at once, then posts the cards.
 * @param {Combatant} combatant
 * @returns {Promise<InitiativeCheck>}
 */
export async function rollInitiativeCheck(combatant) {
	const stacked = stackModifiers(initiativeBonus(combatant.actor).parts);
	// Lightning Reflexes rolls twice and keeps the better (p176).
	const twice = Boolean(combatant.actor?.system.featEffects?.initiativeTwice);
	const [first, rollOff, second] = await Promise.all([new Roll("1d20").evaluate(), new Roll("1d20").evaluate(), twice ? new Roll("1d20").evaluate() : null]);
	const roll = second && second.total > first.total ? second : first;
	// An opponent's count is doubled in a dramatic scene (p426).
	const count = initiativeCount(combatant, roll.total + stacked.total);
	// Both rolls and the feat named on the card (F-144).
	const rolledTwice = second ? {
		kept: roll.total, other: (roll === second ? first : second).total,
		by: combatant.actor.system.rules?.find((rule) => rule.key === "initiativeTwice")?.name ?? ""
	} : null;
	return { combatant, roll, stacked, rolledTwice, update: { _id: combatant.id, initiative: count, "system.rollOff": rollOff.total } };
}

/**
 * Post an Initiative check's card, which the roller may boost with action
 * dice to move the count (p325's special note). A group's card moves all of
 * its members.
 * @param {InitiativeCheck & {group?: string[]}} check
 * @param {object} [options]
 * @param {string} [options.messageMode]
 * @returns {Promise<ChatMessage|null>}
 */
export async function postInitiativeCheck({ combatant, roll, stacked, group, rolledTwice = null }, { messageMode } = {}) {
	const actor = combatant.actor;
	if (!actor) return null;
	const combat = combatant.parent;
	const grouped = group?.length > 1;
	const names = grouped ? group.map((id) => combat.combatants.get(id)?.name).filter(Boolean).join(", ") : "";
	// An opponent's count in a dramatic scene is the result doubled (p426), which the card says (F-074).
	const reason = [
		names ? t("spycraft.combat.groupInitiative", { names }) : "",
		doublesInitiative(combatant) ? t("spycraft.combat.dramaticDoubled", { most: DRAMATIC_INITIATIVE_MAX }) : ""
	].filter(Boolean).join(". ");
	return postCheckCard(actor, {
		actor: actor.uuid,
		natural: roll.total,
		bonus: stacked.total,
		modifiers: stacked.modifiers,
		...(rolledTwice ? { rolledTwice } : {}),
		...PLAIN_CHECK,
		dc: null,
		...(reason ? { reason } : {}),
		initiative: { combat: combat.id, combatant: combatant.id, round: combat.round, ...(grouped ? { group } : {}) }
	}, roll, { messageMode: messageMode ?? (combatant.hidden ? "gm" : undefined) });
}

/**
 * Keep a combatant and its round's modifiers in step with a card after it's
 * posted or changed: an Initiative check's boosts move the count (or a
 * group's counts), and an attack's, save's or skill check's outcome earns
 * what cardFluid says. Runs on the client that made the change: the card's
 * owner, who owns the roller, or the GM recording a player's change
 * (module/chat/check-card.js).
 * @param {ChatMessage} message
 * @param {object} data
 * @param {string} userId
 */
async function syncCard(message, data, userId) {
	if (userId !== game.user.id) return;
	const state = cardState(message);
	if (!state) return;
	const actor = fromUuidSync(state.actor);
	if (!actor) return;
	if (state.initiative) {
		// A count can't be boosted once its round has passed (p325).
		if (staleInitiative(state)) return;
		const combat = game.combats.get(state.initiative.combat);
		const result = cardOutcome(state).result;
		const updates = (state.initiative.group ?? [state.initiative.combatant]).map((id) => combat?.combatants.get(id))
			.filter(Boolean).map((combatant) => ({ combatant, count: initiativeCount(combatant, result) }))
			.filter(({ combatant, count }) => combatant.isOwner && combatant.initiative !== count)
			.map(({ combatant, count }) => ({ _id: combatant.id, initiative: count }));
		// The card shows the count, so the boost needs no notice.
		if (updates.length) await combat.keepTurn(() => combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false, [QUIET_OPTION]: true }));
		return;
	}
	// A card from an earlier round, or another fight, was counted as its round ended (M149).
	const { combat, round } = shotClock(actor);
	if (staleFight(state.fight, { combat, round })) return;
	// A critical failure on any check costs the count too (Table 5.2). The card shows it, so it needs no notice.
	await setFluid(actor, message.id, cardFluid(state), { quiet: true });
}

/**
 * At the start of a round, and whenever a combatant gains one during it,
 * remember the conditions that cost Initiative (Table 5.2 †). GM only.
 * @param {ActiveEffect} effect
 */
async function noteCondition(effect) {
	if (!game.user.isActiveGM) return;
	const actor = effect.parent;
	if (!(actor instanceof Actor)) return;
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started) return;
	const fresh = [...effect.statuses].filter((id) => costsInitiative(id) && !combatant.system.seen.has(id));
	if (!fresh.length) return;
	// Shaken II or worse also costs 4 from the count when it arrives (p344). Worsening
	// to III or IV works as shaken II does, so costs nothing more if II or worse was already held.
	const worse = (id) => SHAKEN.indexOf(id) > 0;
	const shaken = fresh.some(worse) && ![...combatant.system.seen].some(worse)
		? fluidUpdate(combatant, "shaken", [{ event: "shaken", value: FLUID_EVENTS.shaken.value }])
		: null;
	await combatant.update({ "system.seen": [...combatant.system.seen, ...fresh], ...shaken });
}

/** What each combat round's start does beyond the core's (module/documents/combat.js), in the order added. */
const ROUND_START = [];

/**
 * Add something every combat round's start does.
 * @param {(combat: Combat) => Promise<void>} listener
 */
export function onRoundStart(listener) {
	ROUND_START.push(listener);
}

/**
 * Run what each round's start does, in turn; one failing doesn't stop the rest.
 * @param {Combat} combat
 */
export async function startRound(combat) {
	for (const listener of ROUND_START) {
		try {
			await listener(combat);
		} catch (error) {
			console.error(error);
		}
	}
}

/** Called during init. */
export function registerInitiative() {
	registerInitiativeNotices();
	Hooks.on("createChatMessage", (message, options, userId) => syncCard(message, options, userId));
	Hooks.on("updateChatMessage", (message, changed, options, userId) => syncCard(message, changed, userId));
	Hooks.on("createActiveEffect", (effect) => noteCondition(effect));
}
