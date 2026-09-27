import { appendControls, flagState, flaggedMessages, postNote } from "../chat/cards.js";
import { postCheckCard } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { SQUARE_DEFENSE, guidanceModifier } from "../rules/combat.js";
import { SYSTEM_ID } from "../system-id.js";
import { AMMO_FLAG } from "./ammo.js";
import { combatantOf, setFluid } from "./initiative.js";
import { answererFor } from "./stand-off.js";

/**
 * Hang time (p302). A weapon with hang time fired at a square 2 or more
 * range increments away doesn't make its attack check until the attacker's
 * Initiative Count in the round the hang time ends, with the modifiers of
 * the round it was fired. The attack is worked out when it's fired (the
 * shots and fluid Initiative go then) and kept on a note (`hangTime` flag);
 * when the attacker's turn comes round in the right round, their player's
 * client rolls it. A terminal-guided attack waits for that round's Aim
 * first, which then rolls it. The note also has a button to roll it by
 * hand, for use outside a combat.
 */

/** Message flag holding an attack waiting out its hang time. */
const FLAG = "hangTime";

/**
 * Hold an attack back for its hang time: post the note that keeps it.
 * @param {Actor} actor
 * @param {object} card   The attack card's state, without the d20.
 * @param {object} input
 * @param {number} input.rounds
 * @param {string} input.weapon The weapon's name.
 * @param {{aimed: boolean, range: number}|null} [input.guided] A terminal-guided attack: whether it was aimed, and its
 *   range penalty, which each Aim during the hang time eats into (p302).
 * @returns {Promise<ChatMessage>}
 */
export async function delayAttack(actor, card, { rounds, weapon, guided = null }) {
	const combatant = combatantOf(actor);
	const combat = combatant?.combat?.started ? combatant.combat : null;
	// Each attack with hang time targets a square, whose Defense is 15 (p302, p331).
	const state = {
		...card,
		dc: SQUARE_DEFENSE,
		attack: { ...card.attack, target: card.attack.target ? { ...card.attack.target, cover: 0 } : null, fluid: [], fired: null }
	};
	const due = combat ? combat.round + rounds : null;
	const text = t("spycraft.attack.hangTimeNote", { name: actor.name, weapon, rounds, round: due ?? "—" })
		+ (guided ? ` ${t("spycraft.attack.guidanceNote", { name: actor.name, rounds })}` : "");
	const note = await postNote(actor, text, {
		flags: {
			[FLAG]: {
				state, combat: combat?.id ?? null, combatant: combatant?.id ?? null, round: due, rolled: false,
				// The rounds of hang time the operator took an Aim in (null outside a combat).
				...(guided ? { guided: { aimed: guided.aimed, range: guided.range, rounds, aims: [] } } : {})
			},
			// Deleting the note gives the shots back (module/actions/ammo.js).
			...(card.attack.fired ? { [AMMO_FLAG]: card.attack.fired } : {})
		}
	});
	// Its fluid Initiative belongs to the round it was fired in (p302).
	await setFluid(actor, note.id, card.attack.fluid ?? []);
	return note;
}

/**
 * Roll a held attack now and post its card.
 * @param {ChatMessage} message The hang time note.
 */
async function rollHeld(message) {
	const pending = flagState(message, FLAG);
	const actor = pending && fromUuidSync(pending.state.actor);
	if (!actor || pending.rolled) return;
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	// The shots now belong to the attack card, so deleting the spent note gives none back.
	const fired = message.isOwner ? flagState(message, AMMO_FLAG) : null;
	if (message.isOwner) {
		await message.update({
			[`flags.${SYSTEM_ID}.${FLAG}.rolled`]: true,
			...(fired ? { [`flags.${SYSTEM_ID}.${AMMO_FLAG}`]: new foundry.data.operators.ForcedDeletion() } : {})
		});
	}
	const roll = await new Roll("1d20").evaluate();
	let state = fired ? { ...pending.state, attack: { ...pending.state.attack, fired } } : pending.state;
	// A terminal-guided attack not aimed through its flight takes −20; each Aim takes off an increment's range penalty (p302).
	if (pending.guided) {
		const value = guidanceModifier({ ...pending.guided, aims: pending.guided.aims.length });
		if (value) state = { ...state, bonus: state.bonus + value, modifiers: [...state.modifiers, { label: "guidance", value, applied: true }] };
	}
	await postCheckCard(actor, { ...state, natural: roll.total }, roll);
}

/**
 * The operator takes an Aim during a terminal-guided attack's hang time
 * (p302), once a round in a combat: in each round after the one it was
 * fired in, up to the one it lands in. The landing round's Aim comes at the
 * attacker's count, before the check, so taking it rolls the attack.
 * @param {ChatMessage} message The hang time note.
 */
async function aimHeld(message) {
	const pending = flagState(message, FLAG);
	if (!pending?.guided || pending.rolled) return;
	if (!message.isOwner) return warn("spycraft.dice.notOwner", { name: message.speaker?.alias ?? "" });
	const combat = pending.combat ? game.combats.get(pending.combat) : null;
	const round = combat?.started ? combat.round : null;
	const { aims, rounds } = pending.guided;
	if (aims.length >= rounds) return warn("spycraft.attack.guidanceDone");
	if (round != null && aims.includes(round)) return warn("spycraft.attack.guidanceTwice", { round });
	if (round != null && round <= pending.round - rounds) return warn("spycraft.attack.guidanceEarly");
	await message.update({ [`flags.${SYSTEM_ID}.${FLAG}.guided.aims`]: [...aims, round] });
	if (round != null && round >= pending.round) await rollHeld(game.messages.get(message.id) ?? message);
}

/**
 * Whether a terminal-guided attack landing this round still waits for the
 * round's Aim (p302).
 * @param {object} pending The note's flag.
 * @param {number} round
 * @returns {boolean}
 */
function awaitsAim(pending, round) {
	const guided = pending.guided;
	return Boolean(guided) && guided.aims.length < guided.rounds && !guided.aims.includes(round);
}

/**
 * A turn starts: the attacker's held attacks whose hang time ends this round
 * land now, rolled on their player's client. A terminal-guided one waits
 * for the round's Aim.
 * @param {Combat} combat
 */
async function onTurn(combat) {
	const combatant = combat.combatant;
	if (!combat.started || !combatant) return;
	for (const message of flaggedMessages(FLAG)) {
		const pending = flagState(message, FLAG);
		if (pending.rolled || pending.combat !== combat.id || pending.combatant !== combatant.id || combat.round < pending.round) continue;
		const actor = fromUuidSync(pending.state.actor);
		if (!actor || answererFor(actor) !== game.user) continue;
		if (awaitsAim(pending, combat.round)) ui.notifications.info(t("spycraft.attack.guidanceLast", { name: actor.name }));
		else await rollHeld(message);
	}
}

/**
 * A "Roll the attack" button on a held attack's note for its owners.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateNote(message, html) {
	const pending = flagState(message, FLAG);
	if (!pending) return;
	const guided = pending.guided;
	if (guided) {
		const line = document.createElement("p");
		line.className = "hint";
		line.textContent = t("spycraft.attack.guidanceAimed", { aims: guided.aims.length, rounds: guided.rounds });
		(html.querySelector(".message-content") ?? html).append(line);
	}
	if (pending.rolled || !fromUuidSync(pending.state.actor)?.isOwner) return;
	const controls = [{ action: "roll", icon: "fa-solid fa-dice-d20", label: t("spycraft.attack.hangTimeRoll") }];
	if (guided && guided.aims.length < guided.rounds) controls.unshift({ action: "aim", icon: "fa-solid fa-crosshairs", label: t("spycraft.attack.guidanceAim") });
	appendControls(html, controls, "hangTime", (button) => {
		const current = game.messages.get(message.id) ?? message;
		return button.dataset.hangTime === "aim" ? aimHeld(current) : rollHeld(current);
	});
}

/** Called during init. */
export function registerHangTime() {
	Hooks.on("combatTurnChange", onTurn);
	Hooks.on("renderChatMessageHTML", activateNote);
}
