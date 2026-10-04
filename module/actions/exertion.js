import { t } from "../i18n.js";
import { MOVEMENT_STATUSES, afterMovementAction, exerted, squaresMoved } from "../rules/bleeding.js";
import { movementBlock } from "../rules/conditions.js";
import { combatantOf } from "./initiative.js";

/**
 * What a combatant did this round that makes bleeding worse (p342): an
 * attack, or movement past the bonus 5-ft. step. Attacks mark it as their
 * card posts; token moves in a started combat add up the squares, and so do
 * Crouch, Drop Prone and Stand Up on the combatant's turn. The end of
 * the round reads and clears both (module/documents/combat.js), and the GM
 * or owner can set it by hand in the Fluid Initiative window.
 */

/** Moves that aren't the character moving: undoing one, pasting, or setting the position in the token's config. */
const IGNORED_METHODS = Object.freeze(["undo", "paste", "config"]);

/**
 * Whether a token's move is its character moving: not an undo, a paste or a position typed into the token's
 * config, nor a drunk's stagger, which doesn't count as their movement (p343).
 * @param {object} movement The TokenMovementOperation.
 * @param {object} [operation] The update's options.
 * @returns {boolean}
 */
export const characterMoved = (movement, operation) => !IGNORED_METHODS.includes(movement?.method) && !operation?.spycraftDrift;

/**
 * An actor's combatant in a started combat that this user may update.
 * @param {Actor|null} actor
 * @returns {Combatant|null}
 */
function ownCombatant(actor) {
	const combatant = combatantOf(actor);
	return combatant?.combat?.started && combatant.isOwner ? combatant : null;
}

/**
 * Set by hand whether a combatant attacked or moved this round: on counts as
 * an attack, off clears both.
 * @param {Combatant} combatant
 * @param {boolean} value
 */
export async function setExerted(combatant, value) {
	if (!combatant?.isOwner) return;
	await combatant.update(value ? { "system.attacked": true } : { "system.attacked": false, "system.moved": 0 });
}

/**
 * Whether a combatant attacked or moved past the bonus step this round.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
export function combatantExerted(combatant) {
	return exerted({ attacked: combatant?.system?.attacked, moved: combatant?.system?.moved });
}

/**
 * Add up the squares a combatant's token moves. Runs on the client of the
 * user who moved it, who owns the token and so its combatant.
 * @param {TokenDocument} token
 * @param {object} movement The TokenMovementOperation.
 * @param {object} _operation
 * @param {User} user
 */
async function onMoveToken(token, movement, operation, user) {
	if (!user?.isSelf || !characterMoved(movement, operation)) return;
	const combatant = ownCombatant(token.actor);
	if (!combatant) return;
	const feet = Math.max(0, Math.round(movement.passed?.distance ?? 0));
	const update = feet ? { "system.travelled": combatant.system.travelled + feet } : {};
	// Only moving past the bonus step counts for bleeding (p342), so once it has, later moves change nothing there.
	if (!combatantExerted(combatant)) {
		const squares = squaresMoved({
			spaces: movement.passed?.spaces,
			distance: movement.passed?.distance,
			gridDistance: token.parent?.grid?.distance
		});
		if (squares) update["system.moved"] = combatant.system.moved + squares;
	}
	if (!foundry.utils.isEmpty(update)) await combatant.update(update);
}

/**
 * Stop a player moving a token their character's conditions won't let move
 * (p342–344): not at all while held, pinned, bound, buried, paralyzed,
 * sprawled or unable to act; only the bonus 5-ft. step while prone; and no
 * Run while fatigued, exhausted or entangled. The GC may move anyone.
 * @param {TokenDocument} token
 * @param {object} movement The pending TokenMovementOperation.
 * @returns {boolean|void} False to stop the move.
 */
function onPreMoveToken(token, movement) {
	if (game.user.isGM || !characterMoved(movement)) return;
	const combatant = combatantOf(token.actor);
	if (!combatant?.combat?.started) return;
	const feet = (movement.passed?.distance ?? 0) + (movement.pending?.distance ?? 0);
	const reason = movementBlock(token.actor.system.conditionEffects, {
		feet, movedFeet: combatant.system.travelled, speed: token.actor.system.speed ?? 0, step: token.parent?.grid?.distance ?? 5
	});
	if (!reason) return;
	ui.notifications.warn(t(`spycraft.combat.cantMove.${reason}`, { name: token.name }));
	return false;
}

/**
 * Crouch, Drop Prone and Stand Up are movement actions that leave the token
 * where it stands (p358, p362): gaining crouched or prone, or losing crouched,
 * prone or sprawled, on the combatant's own turn counts as moving. Runs on
 * the client of the user who changed the status.
 * @param {ActiveEffect} effect
 * @param {string} userId
 * @param {"gained"|"lost"} change
 */
async function onStatusChange(effect, userId, change) {
	if (userId !== game.user.id || !(effect.parent instanceof Actor)) return;
	if (![...(effect.statuses ?? [])].some((id) => MOVEMENT_STATUSES[change].includes(id))) return;
	const combatant = ownCombatant(effect.parent);
	if (!combatant || combatant.combat.combatant?.id !== combatant.id || combatantExerted(combatant)) return;
	await combatant.update({ "system.moved": afterMovementAction(combatant.system.moved) });
}

/** Called during init. */
export function registerExertion() {
	Hooks.on("preMoveToken", onPreMoveToken);
	Hooks.on("moveToken", onMoveToken);
	Hooks.on("createActiveEffect", (effect, _options, userId) => onStatusChange(effect, userId, "gained"));
	Hooks.on("deleteActiveEffect", (effect, _options, userId) => onStatusChange(effect, userId, "lost"));
}
