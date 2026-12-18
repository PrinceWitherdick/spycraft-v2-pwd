import { SCENE_END_ORDER, registerSceneEnd } from "./mission-steps.js";
import { postNote, whisperTo } from "../chat/cards.js";
import { cardState, registerCardControls, registerDiceReserve } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askAnswerer } from "../queries.js";
import { GC_DICE } from "../rules/action-dice.js";
import {
	BAIT_DIE, addExtra, addFleeting, baitEarned, diceIn, expireExtra, expireFleeting, foolMayTrade, gainedDice, leftVehicleDice, mayPassStartDie, spendFleeting,
	takeExtra
} from "../rules/bonus-dice.js";
import { cardOutcome } from "../rules/check-card.js";
import { cardDice } from "../rules/own-gear.js";
import { SYSTEM_ID } from "../system-id.js";
import { adjustAgentDice, canSpendAgentDice, choosePayment, diceHolder, ownsDice, playerAgents, rollerDice } from "./action-dice.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { sameSide } from "../rules/combat.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * M85: action dice that come and go, the Foundry side (module/rules/bonus-dice.js). Here:
 * - gaining dice, of the pool's size or another, for a span (Adrenaline Junkie's scene, Hot-Blooded's fight; p73, p83);
 * - losing what's left of them as a fight or a scene ends;
 * - Hot-Blooded's die passed to a teammate as a fight starts (p73), asked of the Grunt's player;
 * - Bait and Switch's d4, claimed from the card of a successful Investigation or Sense Motive check aimed at the Con
 *   Artist (p70), and Fortune's Fool's trade on a card whose error an opponent activated (p191);
 * - spending dice held apart, a reserve module/chat/check-card.js offers beside the pool.
 * Page numbers are PDF pages (printed page + 2).
 */

/** The query the GM's client asks of a Grunt's player. */
const QUERY = `${SYSTEM_ID}.bonusDice`;

/** The actor flag naming the cards a character has claimed a die from: {bait: string[], fool: string[]}. */
export const CLAIMS_FLAG = "bonusDiceClaims";

/** The combat flag naming who has taken a Grunt's die in the fight (p73). */
export const TAKEN_FLAG = "startDieTaken";

/** How many claimed cards a character remembers; older cards are long out of play. */
const CLAIMS_KEPT = 50;

/** How long a Grunt's player has to pass a die, in ms. */
const PASS_TIMEOUT = 120_000;

/**
 * @param {Actor} actor
 * @returns {{value: number, fleeting: object[], extra: object[]}} The pool and the lists beside it, as stored.
 */
const storedDice = (actor) => actor._source.system.actionDice;

/**
 * The dice an agent holds apart from their pool.
 * @param {Actor} actor
 * @returns {{id: string, die: number, count: number, lasts: string, source: string}[]}
 */
export const extraDice = (actor) => (actor?.type === "agent" ? (actor.system.actionDice.extra ?? []).filter((entry) => entry.count > 0) : []);

/**
 * Add dice of the pool's own size: Fortune Favors the Bold's 2 d6 for each past a d12 (p191), and a span they go at
 * the end of (p73, p83).
 * @param {Actor} actor
 * @param {number} count
 * @param {object} [options]
 * @param {"combat"|"scene"|"session"} [options.lasts="session"]
 * @param {string} [options.source=""] The ability that gave them, which the sheet names.
 * @returns {Promise<number>} The dice gained.
 */
export async function gainPoolDice(actor, count, { lasts = "session", source = "" } = {}) {
	if (actor?.type !== "agent" || !(count > 0)) return 0;
	// The model holds the pool to its ceiling, a personal lieutenant's 1 die (p206; M96; module/data-models/agent.js).
	const total = count * actor.system.actionDice.perGain;
	await addToPool(actor, total, { lasts, source });
	return total;
}

/**
 * Put dice in the pool, noting the span they go at the end of.
 * @param {Actor} actor
 * @param {number} count
 * @param {{lasts: string, source: string}} span
 */
function addToPool(actor, count, { lasts, source }) {
	const stored = storedDice(actor);
	return actor.update({
		"system.actionDice.value": stored.value + count,
		"system.actionDice.fleeting": addFleeting(stored.fleeting, { count, lasts, source })
	});
}

/**
 * Add dice of a size of their own: into the pool when the gainer's steps make it the pool's size, and otherwise held
 * apart (module/rules/bonus-dice.js gainedDice). A die a rule makes takes all the gainer's steps; one handed over from
 * someone else's dice is sized already, so only Fortune Favors the Bold steps it, as it does every die gained (p191).
 * @param {Actor} actor
 * @param {{die: number, count: number, lasts?: string, source?: string, handed?: boolean, vehicle?: string}} gain `vehicle`
 *   ties the dice to a vehicle, lost on leaving it (Crew Dog, p193).
 * @returns {Promise<{die: number, count: number, pool: boolean}|null>}
 */
export async function gainDice(actor, gain) {
	if (actor?.type !== "agent" || !(gain.count > 0)) return null;
	const { gained, dice } = withGain(actor, storedDice(actor), gain);
	await actor.update(diceUpdate(dice));
	return gained;
}

/**
 * An agent's dice with a gain added, as gainDice adds it, for an update that changes more besides.
 * @param {Actor} actor The gainer, whose pool sizes the gain.
 * @param {{value: number, fleeting: object[], extra: object[]}} dice Their dice as they'll be before the gain.
 * @param {{die: number, count: number, lasts?: string, source?: string, handed?: boolean}} gain As for gainDice.
 * @returns {{gained: {die: number, count: number, pool: boolean}, dice: {value: number, fleeting: object[], extra: object[]}}}
 */
function withGain(actor, dice, { die, count, lasts = "session", source = "", handed = false, vehicle = "" }) {
	const gained = gainFor(actor, { die, count, handed });
	return {
		gained,
		dice: gained.pool
			? { ...dice, value: dice.value + gained.count, fleeting: addFleeting(dice.fleeting, { count: gained.count, lasts, source, vehicle }) }
			: { ...dice, extra: addExtra(dice.extra, { id: foundry.utils.randomID(), die: gained.die, count: gained.count, lasts, source, vehicle }) }
	};
}

/**
 * The dice a gain gives an agent, as withGain sizes them, for words that name them before they're gained (a button's,
 * F-132): a die a rule makes takes all the gainer's steps, one handed over only Fortune Favors the Bold's (p191).
 * @param {Actor} actor The gainer.
 * @param {{die: number, count: number, handed?: boolean}} gain
 * @returns {{die: number, count: number, pool: boolean}}
 */
export function gainFor(actor, { die, count, handed = false }) {
	const own = actor.system.actionDice;
	return gainedDice({ die, count, pool: { die: own.die, steps: handed ? own.bold : own.steps, bold: own.bold } });
}

/**
 * The update that stores an agent's dice. It sets `fleeting` itself, so the model's _preUpdate doesn't spend them again.
 * @param {{value: number, fleeting: object[], extra: object[]}} dice
 * @returns {object}
 */
const diceUpdate = (dice) => ({
	"system.actionDice.value": dice.value,
	"system.actionDice.fleeting": dice.fleeting,
	"system.actionDice.extra": dice.extra
});

/**
 * Spend dice held apart, warning when there aren't enough.
 * @param {Actor} actor
 * @param {string} id
 * @param {number} count
 * @returns {Promise<boolean>}
 */
export async function spendExtraDice(actor, id, count) {
	if (!ownsDice(actor)) return false;
	const left = takeExtra(storedDice(actor).extra, id, count);
	if (!left) {
		warn("spycraft.bonusDice.notEnough", { name: actor.name, count });
		return false;
	}
	await actor.update({ "system.actionDice.extra": left });
	return true;
}

/**
 * The GC's dice held apart from their pool, as an agent's are: Fortunate's d4 for the GC or an opponent, lost if unused
 * by the scene's end (p191; F-131). Entries of `{id, die, count, lasts, source}`; an NPC's card offers them.
 * @returns {{id: string, die: number, count: number, lasts: string, source: string}[]}
 */
export const gcHeldDice = () => (getSetting(SETTINGS.gcHeldDice)?.entries ?? []).filter((entry) => entry.count > 0);

/**
 * Hold dice apart for the GC. GM only.
 * @param {{die: number, count: number, lasts?: string, source?: string}} gain
 * @returns {Promise<number>} The dice gained.
 */
export async function gainGcHeldDice({ die, count, lasts = "scene", source = "" }) {
	if (!game.user.isGM || !(count > 0)) return 0;
	await setSetting(SETTINGS.gcHeldDice, { entries: addExtra(gcHeldDice(), { id: foundry.utils.randomID(), die, count, lasts, source }) });
	return count;
}

/**
 * Spend the GC's dice held apart, warning when there aren't enough. GM only.
 * @param {string} id
 * @param {number} count
 * @returns {Promise<boolean>}
 */
async function spendGcHeldDice(id, count) {
	if (!game.user.isGM) return false;
	const left = takeExtra(gcHeldDice(), id, count);
	if (!left) {
		warn("spycraft.bonusDice.notEnough", { name: t("spycraft.bonusDice.gcName"), count });
		return false;
	}
	await setSetting(SETTINGS.gcHeldDice, { entries: left });
	return true;
}

/**
 * Hand back the GC's dice held apart that a card refused.
 * @param {{id: string, die: number, lasts: string, source: string}} entry
 * @param {number} count
 */
async function refundGcHeldDice(entry, count) {
	if (!(count > 0) || !game.user.isGM) return;
	await setSetting(SETTINGS.gcHeldDice, { entries: addExtra(gcHeldDice(), { ...entry, count }) });
}

/**
 * Hand back dice held apart that a card refused: to their entry, or a new one like it if it's gone.
 * @param {Actor} actor
 * @param {{id: string, die: number, lasts: string, source: string}} entry
 * @param {number} count
 */
async function refundExtraDice(actor, entry, count) {
	if (!(count > 0)) return;
	await actor.update({ "system.actionDice.extra": addExtra(storedDice(actor).extra, { ...entry, count }) });
}

/**
 * Dice held apart as a reserve on the roller's check cards (module/chat/check-card.js registerDiceReserve): each entry
 * boosts with its own size, and pays for a critical success when it holds enough.
 * @type {object}
 */
const HELD_RESERVE = {
	// A favored item's dice only on the cards of checks and attacks made with it (Favored Gear, p199; M92). An animal
	// partner's card offers its holder's (p203; M96; module/actions/action-dice.js diceHolder).
	available: (state, actor) => cardDice(extraDice(diceHolder(actor)), state).map((entry) => ({ ...entry, key: entry.id })),
	label: (_state, _count, entry) => t("spycraft.bonusDice.boost", { die: entry.die, source: entry.source || t("spycraft.bonusDice.noSource") }),
	payLabel: (_state, _count, entry) => extraLabel(entry),
	spend: (state, count, entry) => spendExtraDice(diceHolder(fromUuidSync(state.actor)), entry.id, count),
	refund: (state, count, entry) => refundExtraDice(diceHolder(fromUuidSync(state.actor)), entry, count)
};

/**
 * The GC's dice held apart (gcHeldDice) as a reserve on the cards of the rolls the GC pays for (rollerDice): an NPC's.
 * They're GC action dice, so they may also activate an agent's error for the GC (`gcErrors`, p191, p400).
 * @type {object}
 */
const GC_HELD_RESERVE = {
	gcErrors: true,
	available: (_state, actor) => (rollerDice(actor).gc ? gcHeldDice().map((entry) => ({ ...entry, key: entry.id })) : []),
	label: (_state, _count, entry) => t("spycraft.bonusDice.boost", { die: entry.die, source: entry.source || t("spycraft.bonusDice.noSource") }),
	payLabel: (_state, _count, entry) => extraLabel(entry),
	spend: (_state, count, entry) => spendGcHeldDice(entry.id, count),
	refund: (_state, count, entry) => refundGcHeldDice(entry, count)
};

/**
 * @param {{die: number, count: number, lasts: string, source: string}} entry
 * @returns {string} e.g. "1 d4 (Bait and Switch, this scene)".
 */
export function extraLabel(entry) {
	return t("spycraft.bonusDice.entry", { count: entry.count, die: entry.die, source: entry.source || t("spycraft.bonusDice.noSource"), lasts: t(`spycraft.bonusDice.lasts.${entry.lasts}`) });
}

/* -------------------------------------------- */
/*  Spans ending                                 */
/* -------------------------------------------- */

/**
 * Take what's left of the dice that go as a fight or a scene ends, and say who lost some. GM only.
 * @param {Iterable<Actor>} actors
 * @param {"combat"|"scene"} ending
 */
export async function expireBonusDice(actors, ending) {
	if (!game.user.isGM) return;
	const losers = [];
	const updates = [];
	for (const actor of new Set(actors)) {
		if (actor?.type !== "agent") continue;
		const stored = storedDice(actor);
		if (!stored.fleeting.length && !stored.extra.length) continue;
		const pool = expireFleeting(stored.fleeting, stored.value, ending);
		const held = expireExtra(stored.extra, ending);
		if (diceIn(pool.fleeting) === diceIn(stored.fleeting) && held.lost === 0) continue;
		updates.push(actor.update({
			"system.actionDice.value": Math.max(0, stored.value - pool.lost),
			"system.actionDice.fleeting": pool.fleeting,
			"system.actionDice.extra": held.extra
		}));
		if (pool.lost + held.lost > 0) losers.push(t("spycraft.bonusDice.lostOne", { name: actor.name, count: pool.lost + held.lost }));
	}
	await Promise.all(updates);
	// The GC's own, Fortunate's d4 (p191; F-131).
	const gc = expireExtra(gcHeldDice(), ending);
	if (gc.lost > 0) {
		await setSetting(SETTINGS.gcHeldDice, { entries: gc.extra });
		losers.push(t("spycraft.bonusDice.lostOne", { name: t("spycraft.bonusDice.gcName"), count: gc.lost }));
	}
	if (losers.length) await postNote(null, t(`spycraft.bonusDice.lost.${ending}`, { names: losers.join(", ") }));
}

/**
 * Take the dice tied to a vehicle from each agent no longer aboard it, and say who lost some (Crew Dog's die, p193;
 * F-090). GM only.
 * @param {Actor} vehicle
 * @param {boolean} [gone=false] The vehicle is deleted: everyone has left it.
 */
export async function leaveVehicleDice(vehicle, gone = false) {
	if (!game.user.isActiveGM || !vehicle?.uuid) return;
	const aboard = gone ? [] : [vehicle.system.driver, ...(vehicle.system.occupants ?? [])].filter(Boolean);
	const losers = [];
	const updates = [];
	for (const actor of game.actors.filter((entry) => entry.type === "agent" && !aboard.includes(entry.uuid))) {
		const stored = storedDice(actor);
		const tied = (entry) => entry.vehicle === vehicle.uuid;
		if (!stored.fleeting.some(tied) && !stored.extra.some(tied)) continue;
		const left = leftVehicleDice(stored, vehicle.uuid);
		updates.push(actor.update({
			"system.actionDice.value": left.value,
			"system.actionDice.fleeting": left.fleeting,
			"system.actionDice.extra": left.extra
		}));
		if (left.lost > 0) losers.push(t("spycraft.bonusDice.lostOne", { name: actor.name, count: left.lost }));
	}
	await Promise.all(updates);
	if (losers.length) await postNote(null, t("spycraft.bonusDice.lost.vehicle", { names: losers.join(", "), vehicle: vehicle.name }));
}

/* -------------------------------------------- */
/*  Hot-Blooded's pass (p73)                     */
/* -------------------------------------------- */

/**
 * As a fight starts, ask each agent whose ability lets them pass one of its dice which teammate takes it. GM's client;
 * the fight goes on while they choose.
 * @param {Combat} combat
 * @param {{actor: Actor, count: number, source: string}[]} grants The dice the fight's start gave.
 */
export async function offerStartDicePass(combat, grants) {
	if (!game.user.isActiveGM) return;
	for (const grant of grants) {
		const giver = grant.actor;
		if (giver.type !== "agent" || !giver.system.featEffects?.passStartDie) continue;
		const choices = teammatesFor(combat, giver);
		if (!choices.length) continue;
		const taker = await askAnswerer(giver, QUERY, answerPass, {
			giver: giver.uuid, source: grant.source, choices: choices.map((actor) => ({ uuid: actor.uuid, name: actor.name }))
		}, { timeout: PASS_TIMEOUT, fallback: null });
		if (taker) await passStartDie(combat, giver, taker, grant.source);
	}
}

/**
 * The teammates in a fight who may take a Grunt's die (p73).
 * @param {Combat} combat
 * @param {Actor} giver
 * @returns {Actor[]}
 */
function teammatesFor(combat, giver) {
	const fighting = [...new Set(combat.combatants.map((combatant) => combatant.actor).filter((actor) => actor?.type === "agent"))];
	const taken = combat.getFlag(SYSTEM_ID, TAKEN_FLAG) ?? [];
	return fighting.filter((actor) => mayPassStartDie({ giver: giver.uuid, taker: actor.uuid, fighting: fighting.map((each) => each.uuid), taken }));
}

/**
 * Move one of the fight's dice from a Grunt to a teammate. GM only.
 * @param {Combat} combat
 * @param {Actor} giver
 * @param {string} takerUuid
 * @param {string} source
 */
async function passStartDie(combat, giver, takerUuid, source) {
	const taker = fromUuidSync(takerUuid);
	if (!taker || !teammatesFor(combat, giver).includes(taker) || storedDice(giver).value < 1) return;
	await combat.setFlag(SYSTEM_ID, TAKEN_FLAG, [...(combat.getFlag(SYSTEM_ID, TAKEN_FLAG) ?? []), taker.uuid]);
	// The pool's fight dice are spent first, so the die that goes is one the fight gave. It's passed, not spent, so the
	// session's tally of dice spent doesn't count it (p501).
	await Promise.all([
		adjustAgentDice(giver, -1),
		gainDice(taker, { die: giver.system.actionDice.die, count: 1, lasts: "combat", source, handed: true })
	]);
	await postNote(giver, t("spycraft.bonusDice.passed", { name: giver.name, taker: taker.name, source }));
}

/**
 * On the Grunt's player's client: which teammate takes the die, if any.
 * @param {{source: string, choices: {uuid: string, name: string}[]}} data
 * @returns {Promise<string|null>}
 */
async function answerPass(data) {
	const choice = await spycraftDialog.wait({
		window: { title: t("spycraft.bonusDice.passTitle", { source: data.source }), icon: "fa-solid fa-hand-holding-heart" },
		content: `<p>${t("spycraft.bonusDice.passHint")}</p>`,
		buttons: [
			...data.choices.map((choice) => ({ action: choice.uuid, label: choice.name, icon: "fa-solid fa-user" })),
			{ action: "keep", label: t("spycraft.bonusDice.keep"), icon: "fa-solid fa-xmark", default: true }
		],
		rejectClose: false
	});
	return choice && choice !== "keep" ? choice : null;
}

/* -------------------------------------------- */
/*  Bait and Switch (p70), Fortune's Fool (p191) */
/* -------------------------------------------- */

/**
 * @param {Actor} actor
 * @returns {{bait: string[], fool: string[]}} The cards the character has claimed a die from.
 */
const claimsOf = (actor) => ({ bait: [], fool: [], ...(actor.getFlag(SYSTEM_ID, CLAIMS_FLAG) ?? {}) });

/**
 * Note a card a die was claimed from in the same update as the dice it changes, and draw the card again without its
 * button.
 * @param {Actor} actor
 * @param {"bait"|"fool"} kind
 * @param {string} card
 * @param {{value: number, fleeting: object[], extra: object[]}} dice The claimer's dice once the claim's made.
 */
async function claim(actor, kind, card, dice) {
	const claims = claimsOf(actor);
	await actor.update({
		...diceUpdate(dice),
		[`flags.${SYSTEM_ID}.${CLAIMS_FLAG}`]: { ...claims, [kind]: [...claims[kind], card].slice(-CLAIMS_KEPT) }
	});
	// The card itself hasn't changed, so draw it again here to drop the button.
	const message = game.messages.get(card);
	if (message) await ui.chat?.updateMessage(message);
}

/**
 * The size of the die an opponent spent activating an error (p191): an opposing agent's own. The GC's dice have no size
 * until they're rolled, and then their use sets it (p399), so the GC's takes the size of the NPC the check or attack is
 * aimed at, by its type (p454), as a die boosting that NPC's rolls would. With no NPC named it has none, and there's no
 * trade to offer.
 * @param {object} state The check card's.
 * @returns {number|null}
 */
export function opponentDie(state) {
	const by = state?.errorFrom ? fromUuidSync(state.errorFrom) : null;
	if (by?.type === "agent") return by.system.actionDice.die;
	const aimed = state?.attack?.target?.uuid ?? state?.target?.uuid ?? state?.against;
	const npc = typeof aimed === "string" && aimed ? fromUuidSync(aimed) : null;
	return npc?.type === "npc" ? npc.system?.gcDie ?? GC_DICE.standard : null;
}

/**
 * Whether a check card's roller is on the Con Artist's side, so their success baits nobody (Bait and Switch, p70;
 * F-293): two of the players' agents, or two tokens of one side on the scene.
 * @param {object} state The check card's.
 * @param {Actor} holder
 * @returns {boolean}
 */
export function baitAllied(state, holder) {
	const roller = fromUuidSync(state?.actor ?? "");
	if (!roller || !holder || roller === holder) return false;
	const team = playerAgents();
	if (team.includes(roller) && team.includes(holder)) return true;
	const side = (actor) => (actor.token ?? actor.getActiveTokens?.(false, true)[0])?.disposition ?? null;
	return sameSide(side(roller), side(holder));
}

/**
 * The card's buttons for Bait and Switch's die and Fortune's Fool's trade, for whoever owns the holder.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {{action: string, icon: string, label: string, run: () => Promise<unknown>}[]}
 */
function claimControls(message, state) {
	if (!state || !message.isContentVisible) return [];
	const controls = [];
	const aimed = state.target?.uuid ?? state.against;
	const target = typeof aimed === "string" && aimed ? fromUuidSync(aimed) : null;
	if (target?.type === "agent" && target.isOwner && target.system.featEffects?.baitAndSwitch && !claimsOf(target).bait.includes(message.id)
		&& baitEarned(state, cardOutcome(state), target.uuid, { allied: baitAllied(state, target) })) {
		controls.push({
			// The die as it will come, a step larger with Fortune Favors the Bold (p70, p191; F-132).
			action: "baitAndSwitch", icon: "fa-solid fa-masks-theater", label: t("spycraft.bonusDice.bait", { die: gainFor(target, { die: BAIT_DIE, count: 1 }).die }),
			run: () => claimBait(message, target)
		});
	}
	const roller = fromUuidSync(state.actor ?? "");
	const traded = roller?.type === "agent" && roller.isOwner && roller.system.featEffects?.fortunesFool
		&& foolMayTrade(state, roller.uuid, message.id, claimsOf(roller).fool) ? opponentDie(state) : null;
	if (traded) {
		controls.push({
			// The die as it will come, a step larger with Fortune Favors the Bold (p191; F-132).
			action: "fortunesFool", icon: "fa-solid fa-right-left", label: t("spycraft.bonusDice.fool", { die: gainFor(roller, { die: traded, count: 1, handed: true }).die }),
			run: () => tradeDie(message, roller)
		});
	}
	return controls;
}

/**
 * Claim Bait and Switch's d4 for the scene from a card (p70).
 * @param {ChatMessage} message
 * @param {Actor} holder
 */
async function claimBait(message, holder, { whisper = false } = {}) {
	// One claim of a card at a time on this client: the card's create and update hooks (baitUnseen) and a button press may
	// all come before the first claim is saved, and each would give the die again.
	const key = `${holder.uuid}/${message.id}`;
	if (CLAIMING.has(key)) return;
	CLAIMING.add(key);
	try {
		const state = cardState(message);
		if (claimsOf(holder).bait.includes(message.id) || !baitEarned(state, cardOutcome(state), holder.uuid, { allied: baitAllied(state, holder) })) return;
		const { gained, dice } = withGain(holder, storedDice(holder), { die: BAIT_DIE, count: 1, lasts: "scene", source: t("spycraft.bonusDice.baitSource") });
		await claim(holder, "bait", message.id, dice);
		// From a card the holder's player can't see, the note goes to them and the GC alone, so the check stays hidden.
		await postNote(holder, t("spycraft.bonusDice.baitNote", { name: holder.name, count: gained.count, die: gained.die }),
			whisper ? { whisper: whisperTo({ owners: holder }) } : {});
	} finally {
		CLAIMING.delete(key);
	}
}

/** The Bait and Switch claims under way on this client, by holder and card (claimBait). */
const CLAIMING = new Set();

/**
 * Whether a player who owns a character sees a card: it isn't blind, and isn't whispered past them.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @returns {boolean}
 */
const seenByOwners = (message, actor) => !message.blind && (!message.whisper?.length
	|| message.whisper.some((id) => { const user = game.users.get(id); return user && !user.isGM && actor.testUserPermission(user, "OWNER"); }));

/**
 * A card that earns Bait and Switch's die where the holder's player can't see it, such as a check 100 Moves Ahead made
 * passive (p70; F-294): the active GC gives the die, as the book has it gained, and tells the player alone. Cards they
 * see keep their button.
 * @param {ChatMessage} message
 */
async function baitUnseen(message) {
	if (!game.user.isActiveGM) return;
	const state = cardState(message);
	const aimed = state?.target?.uuid ?? state?.against;
	const holder = typeof aimed === "string" && aimed ? fromUuidSync(aimed) : null;
	if (holder?.type !== "agent" || !holder.hasPlayerOwner || !holder.system.featEffects?.baitAndSwitch || seenByOwners(message, holder)) return;
	await claimBait(message, holder, { whisper: true });
}

/**
 * Fortune's Fool's trade (p191): the holder gives up 1 of their dice, of any type, and takes back 1 of the size the
 * opponent spent. The die given up is gone; the opponent gets nothing back.
 * @param {ChatMessage} message
 * @param {Actor} holder
 */
async function tradeDie(message, holder) {
	const state = cardState(message);
	const die = opponentDie(state);
	if (!die || !foolMayTrade(state, holder.uuid, message.id, claimsOf(holder).fool)) return;
	// A favored item's dice are only for its own rolls (p199), so they aren't traded.
	const pick = await choosePayment(holder, extraDice(holder).filter((entry) => !entry.item)
		.map((entry) => ({ action: entry.id, label: extraLabel(entry), icon: "fa-solid fa-dice-d6", entry })));
	if (pick === undefined) return;
	// The die given up, from the pool (its fight's and scene's dice first) or held apart. It isn't spent, so the
	// session's tally (p501) doesn't count it.
	const stored = storedDice(holder);
	let paid;
	if (pick) {
		const extra = takeExtra(stored.extra, pick.entry.id, 1);
		if (!extra) return warn("spycraft.bonusDice.notEnough", { name: holder.name, count: 1 });
		paid = { ...stored, extra };
	} else {
		if (!canSpendAgentDice(holder, 1)) return;
		paid = { ...stored, value: stored.value - 1, fleeting: spendFleeting(stored.fleeting, 1) };
	}
	const { gained, dice } = withGain(holder, paid, { die, count: 1, source: t("spycraft.bonusDice.foolSource"), handed: true });
	await claim(holder, "fool", message.id, dice);
	await postNote(holder, t("spycraft.bonusDice.foolNote", { name: holder.name, given: pick ? pick.entry.die : holder.system.actionDice.die, die: gained.die }));
}

/* -------------------------------------------- */
/*  The query                                    */
/* -------------------------------------------- */

/** Hook up the query (a Grunt's pass asked of their player), the card's buttons and a fight's end. Called during init. */
export function registerBonusDice() {
	// Bonus dice that last the scene, or a fight in it, are gone (Adrenaline Junkie, Bait and Switch, p70, p83).
	registerSceneEnd(({ actors }) => expireBonusDice(actors, "scene"), { order: SCENE_END_ORDER.bonusDice });
	CONFIG.queries[QUERY] = answerPass;
	registerCardControls(claimControls);
	for (const hook of ["createChatMessage", "updateChatMessage"]) Hooks.on(hook, (message) => baitUnseen(message).catch((error) => console.error(error)));
	registerDiceReserve("held", HELD_RESERVE);
	registerDiceReserve("gcHeld", GC_HELD_RESERVE);
	Hooks.on("deleteCombat", (combat) => {
		if (!game.user.isActiveGM) return;
		const actors = combat.combatants.map((combatant) => combatant.actor).filter(Boolean);
		expireBonusDice(actors, "combat").catch((error) => console.error(error));
	});
	// Dice tied to a vehicle go when their holder leaves it, or it's gone (Crew Dog, p193; F-090).
	Hooks.on("updateActor", (actor, changed) => {
		if (actor.type !== "vehicle" || !["driver", "occupants"].some((key) => key in (changed?.system ?? {}))) return;
		leaveVehicleDice(actor).catch((error) => console.error(error));
	});
	Hooks.on("deleteActor", (actor) => {
		if (actor.type === "vehicle") leaveVehicleDice(actor, true).catch((error) => console.error(error));
	});
}
