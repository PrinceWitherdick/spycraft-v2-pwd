import { appendControls, flagState, flaggedMessages, postNote } from "../chat/cards.js";
import { postCheckCard } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { SQUARE_DEFENSE } from "../rules/combat.js";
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
 * client rolls it. The note also has a button to roll it by hand, for use
 * outside a combat.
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
 * @returns {Promise<ChatMessage>}
 */
export async function delayAttack(actor, card, { rounds, weapon }) {
	const combatant = combatantOf(actor);
	const combat = combatant?.combat?.started ? combatant.combat : null;
	// Each attack with hang time targets a square, whose Defense is 15 (p302, p331).
	const state = {
		...card,
		dc: SQUARE_DEFENSE,
		attack: { ...card.attack, target: card.attack.target ? { ...card.attack.target, cover: 0 } : null, fluid: [], fired: null }
	};
	const due = combat ? combat.round + rounds : null;
	const note = await postNote(actor, t("spycraft.attack.hangTimeNote", { name: actor.name, weapon, rounds, round: due ?? "—" }), {
		flags: {
			[FLAG]: { state, combat: combat?.id ?? null, combatant: combatant?.id ?? null, round: due, rolled: false },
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
	const state = fired ? { ...pending.state, attack: { ...pending.state.attack, fired } } : pending.state;
	await postCheckCard(actor, { ...state, natural: roll.total }, roll);
}

/**
 * A turn starts: the attacker's held attacks whose hang time ends this round
 * land now, rolled on their player's client.
 * @param {Combat} combat
 */
async function onTurn(combat) {
	const combatant = combat.combatant;
	if (!combat.started || !combatant) return;
	for (const message of flaggedMessages(FLAG)) {
		const pending = flagState(message, FLAG);
		if (pending.rolled || pending.combat !== combat.id || pending.combatant !== combatant.id || combat.round < pending.round) continue;
		const actor = fromUuidSync(pending.state.actor);
		if (actor && answererFor(actor) === game.user) await rollHeld(message);
	}
}

/**
 * A "Roll the attack" button on a held attack's note for its owners.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateNote(message, html) {
	const pending = flagState(message, FLAG);
	if (!pending || pending.rolled || !fromUuidSync(pending.state.actor)?.isOwner) return;
	appendControls(html, [{ action: "roll", icon: "fa-solid fa-dice-d20", label: t("spycraft.attack.hangTimeRoll") }], "hangTime",
		() => rollHeld(game.messages.get(message.id) ?? message));
}

/** Called during init. */
export function registerHangTime() {
	Hooks.on("combatTurnChange", onTurn);
	Hooks.on("renderChatMessageHTML", activateNote);
}
