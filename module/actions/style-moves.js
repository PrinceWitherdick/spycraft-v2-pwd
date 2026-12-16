import { ownersAndGms, postNote } from "../chat/cards.js";
import { registerNoteAction } from "../chat/note-actions.js";
import { t, warn } from "../i18n.js";
import { opposedSides } from "../rules/combat.js";
import { matchWhen } from "../rules/feat-conditions.js";
import { trickActionsOf } from "../rules/feat-rules.js";
import { squareKey } from "../rules/grapple.js";
import { cameNear, closeDr, leadInFeet, leadInProblem } from "../rules/style-moves.js";
import { SYSTEM_ID } from "../system-id.js";
import { tokenSquares } from "./area.js";
import { actorRules, featFinalAttack, finalWeapon, registerReaction, rollerContext, spendRuleUses, usesLeftFor } from "./feat-rules.js";
import { tokensAdjacent } from "./grapple.js";
import { moveWalled } from "./map-reading.js";
import { characterMoved, stoppingSquares } from "./exertion.js";
import { actorToken, currentTargets } from "./scene.js";
import { feetBetween, placeTokens, squareCenter, squareOf, takenSquares } from "./token-moves.js";

/**
 * Style moves, third pass (M69; the rules are module/rules/style-moves.js):
 * - Tricks that move before their attack (`moveFirst`: Roll, Leap, Driving Punch, Spear Charge, Shadow Walk; p181,
 *   p187, p189) are buttons on the sheet. The player picks the square, the token goes there as a move the system
 *   makes, and the attack dialog opens with the trick chosen. A closed dialog puts the token back. Cleave Supremacy's
 *   5-ft. move before each cleave attack (p179) is offered the same way by a cleave reaction.
 * - DR against an opponent close by (Closed Stance, Sticky Fingers; p186, p189), worked out as a damage card applies.
 * - An opponent who comes near a character with an `approach` reaction (Striking Stance, p181): the active GM posts a
 *   note to the holder with a button for the final attack, once a round.
 *
 * Flags: an approach note's `approach` ({holder, mover, ref, used}).
 */

/** The query that marks an approach note used. */
export const APPROACH_QUERY = `${SYSTEM_ID}.approach`;

/** An approach note's state. */
const APPROACH_FLAG = "approach";

/**
 * Whether a token stands on a square grid on the scene being viewed, where the player can pick a square.
 * @param {TokenDocument|null} token
 * @returns {boolean}
 */
const pickable = (token) => token?.parent?.grid?.type === CONST.GRID_TYPES.SQUARE && canvas.ready && canvas.scene === token.parent;

/* -------------------------------------------- */
/*  Moving before an attack (p179, p181, p187, p189) */
/* -------------------------------------------- */

/**
 * The weapon a trick that moves first is made with: none for an unarmed trick; for a melee one, a ready melee weapon,
 * asked when there's more than one (finalWeapon).
 * @param {Actor} actor
 * @param {object} rule The trick.
 * @returns {Promise<string|null|false>} The weapon's id, null unarmed, false when there's none or the choice was closed.
 */
async function trickWeapon(actor, rule) {
	if ((rule.group ?? "unarmed") === "unarmed") return null;
	// The weapon the trick names, if it names one (Spear Charge's spear, p182; F-117).
	const picked = await finalWeapon(actor, { text: rule.text, when: { armed: rule.when?.weapon ? { kind: "melee", ...rule.when.weapon } : { kind: "melee" } } });
	if (picked === null) warn("spycraft.styleMoves.noMeleeWeapon", { name: actor.name, trick: rule.text });
	return picked || false;
}

/**
 * Ask the player for the square a move before an attack ends in, and check it (leadInProblem). Escape or a right click
 * makes no move.
 * @param {Actor} actor
 * @param {TokenDocument} token
 * @param {{text: string, moveFirst: object}} rule What moves: a trick, or a cleave's step.
 * @param {number} allowed Feet it may go.
 * @param {{token: TokenDocument}|null} target
 * @returns {Promise<{x: number, y: number}|null|false>} The square, null for no move, false when it can't go there.
 */
async function pickLeadIn(actor, token, rule, allowed, target) {
	const { pickSquare } = await import("./suppression.js");
	const picked = await pickSquare(t("spycraft.styleMoves.pickSquare", { name: token.name, rule: rule.text, feet: allowed }));
	if (!picked) return null;
	const scene = token.parent;
	const from = squareOf(token);
	const to = { x: picked.j, y: picked.i };
	const targetSquare = target?.token?.document ?? target?.token;
	const towardOf = targetSquare?.parent === scene ? { before: feetBetween(scene, from, squareOf(targetSquare)), after: feetBetween(scene, to, squareOf(targetSquare)) } : null;
	const problem = leadInProblem(rule.moveFirst, {
		from, to, feet: feetBetween(scene, from, to), allowed,
		taken: takenSquares(scene, { except: [token] }),
		walled: (a, b) => moveWalled(scene, squareCenter(scene, a), squareCenter(scene, b)),
		// Equilibrium Supremacy passes opponents on any move (p196).
		opponents: actor.system.featEffects?.passOpponents ? [] : stoppingSquares(token),
		target: towardOf
	});
	if (problem) {
		warn(`spycraft.styleMoves.leadIn.${problem}`, { name: token.name, rule: rule.text, feet: allowed, toward: rule.moveFirst.toward ?? 0 });
		return false;
	}
	return to;
}

/**
 * Wait for a token's move on the map to finish drawing, so what's read of it next (the attack's distance, F-121) reads
 * where it went.
 * @param {TokenDocument} token
 * @returns {Promise<void>}
 */
async function settled(token) {
	await token.object?.movementAnimationPromise;
}

/**
 * Make a trick's move before its attack, then the attack (p181, p187, p189): the player picks the square on the map, or
 * none to attack from where they stand, and the attack dialog opens with the trick and its action chosen. The move is
 * the trick's, so it isn't the character's movement this round. Closing the dialog puts the token back. Off a square
 * grid, or on a scene not being viewed, the move is left to the table and the attack opens at once.
 * @param {Actor} actor
 * @param {string} ref The trick rule's ref.
 * @returns {Promise<ChatMessage|null>}
 */
export async function moveThenAttack(actor, ref) {
	if (!actor?.isOwner) return warn("spycraft.dice.notOwner", { name: actor?.name ?? "" });
	const rule = actorRules(actor).find((entry) => entry.ref === ref && entry.kind === "trick" && entry.moveFirst);
	if (!rule) return null;
	const [target] = currentTargets();
	if (rule.moveFirst.toward && !target) return warn("spycraft.styleMoves.pickTarget", { rule: rule.text });
	const weapon = await trickWeapon(actor, rule);
	if (weapon === false) return null;
	const token = actorToken(actor);
	let back = null;
	if (pickable(token)) {
		const square = await pickLeadIn(actor, token, rule, leadInFeet(rule.moveFirst, actor.system.speed), target);
		if (square === false) return null;
		if (square) {
			const from = squareOf(token);
			// The attack goes off from the square moved to, or not at all (F-158).
			if (!(await placeTokens(token.parent, [{ token, square }], "leadIn"))) return warn("spycraft.styleMoves.notMoved", { name: token.name, rule: rule.text });
			back = from;
			await settled(token);
		}
	} else if (token) await postNote(actor, t("spycraft.styleMoves.moveByHand", { name: token.name, rule: rule.text }));
	const { rollAttack } = await import("./attack.js");
	const posted = await rollAttack(actor, { weapon, preset: { action: trickActionsOf(rule)[0] ?? "standardAttack", trick: rule.key } });
	if (!posted && back) await placeTokens(token.parent, [{ token, square: back }], "leadInBack");
	return posted;
}

/**
 * Cleave Supremacy (p179): before a cleave attack, a 5-ft. move, as long as the round's movement stays within the
 * character's Speed. The move counts toward it. Escape makes none.
 * @param {Actor} actor
 * @returns {Promise<boolean>} False when the step can't be made where asked, so the attack waits.
 */
export async function cleaveStep(actor) {
	const token = actorToken(actor);
	if (!actor.system.featEffects?.cleaveStep || !pickable(token)) return true;
	const { combatantOf } = await import("./initiative.js");
	const combatant = combatantOf(actor);
	const step = token.parent.grid.distance;
	const travelled = combatant?.combat?.started ? combatant.system.travelled ?? 0 : 0;
	if (travelled + step > (actor.system.speed ?? 0)) return true;
	const square = await pickLeadIn(actor, token, { text: t("spycraft.styleMoves.cleaveStep"), moveFirst: { feet: step } }, step, null);
	if (square === false) return false;
	if (!square) return true;
	if (!(await placeTokens(token.parent, [{ token, square }], "cleaveStep"))) {
		warn("spycraft.styleMoves.notMoved", { name: token.name, rule: t("spycraft.styleMoves.cleaveStep") });
		return false;
	}
	await settled(token);
	if (combatant?.combat?.started && combatant.isOwner) await combatant.update({ "system.travelled": travelled + step }, { turnEvents: false });
	return true;
}

/* -------------------------------------------- */
/*  DR against opponents close by (p186, p189)  */
/* -------------------------------------------- */

/**
 * The DR a character's feats give against an attacker by where the two stand (Closed Stance's 2 in a shared square,
 * Sticky Fingers' 5 beside them under Total Defense; p186, p189). Both must stand on the same square grid.
 * @param {Actor} target
 * @param {Actor|null} attacker
 * @returns {number}
 */
export function closeDrAgainst(target, attacker) {
	const effects = target?.system?.featEffects ?? {};
	if (!attacker || attacker === target || !(effects.sharedSquareDr || effects.adjacentDr)) return 0;
	const own = actorToken(target);
	const theirs = actorToken(attacker);
	if (!own || theirs?.parent !== own.parent || own.parent?.grid?.type !== CONST.GRID_TYPES.SQUARE) return 0;
	const keys = new Set(tokenSquares(own).map(squareKey));
	const shared = tokenSquares(theirs).some((square) => keys.has(squareKey(square)));
	return closeDr(effects, { shared, adjacent: tokensAdjacent(own, theirs) });
}

/* -------------------------------------------- */
/*  An opponent coming near (p181)              */
/* -------------------------------------------- */

/**
 * The approach reactions a character may take now: their `when` holds and they have uses left.
 * @param {Actor} actor
 * @returns {object[]}
 */
function approachReactions(actor) {
	const rules = actorRules(actor).filter((rule) => rule.kind === "reaction" && rule.trigger === "approach");
	if (!rules.length) return [];
	const left = usesLeftFor(actor);
	const context = rollerContext(actor);
	return rules.filter((rule) => (!rule.uses || left(rule) > 0) && matchWhen(rule.when, context) !== false);
}

/**
 * A character's move brings them beside an opponent holding an approach reaction (Striking Stance, p181): the active GM
 * posts a note to that opponent, whose button makes the final attack. Only a move the character makes counts, in a
 * started combat, on a square grid.
 * @param {TokenDocument} token
 * @param {object} movement The TokenMovementOperation.
 * @param {object} operation
 */
async function onMoveToken(token, movement, operation) {
	if (!game.users.activeGM?.isSelf || !token.actor || token.parent?.grid?.type !== CONST.GRID_TYPES.SQUARE) return;
	if (!characterMoved(movement, operation) || !game.combat?.started) return;
	const size = token.parent.grid.size;
	const at = (point) => ({ x: Math.round(point.x / size), y: Math.round(point.y / size) });
	const before = at(movement.origin ?? token);
	const after = at(movement.destination ?? token);
	if (before.x === after.x && before.y === after.y) return;
	for (const other of token.parent.tokens) {
		const holder = other.actor;
		if (!holder || other === token || !opposedSides(other.disposition, token.disposition)) continue;
		// The derived rules say cheaply whether there's an approach reaction to work out at all.
		if (!(holder.system?.rules ?? []).some((entry) => entry.trigger === "approach")) continue;
		if (!cameNear(before, after, squareOf(other))) continue;
		const [rule] = approachReactions(holder);
		if (!rule) continue;
		const owners = ownersAndGms(holder);
		await postNote(holder, t("spycraft.styleMoves.approached", { name: other.name, mover: token.name, rule: rule.text }), {
			whisper: owners,
			flags: { [APPROACH_FLAG]: { holder: holder.uuid, mover: token.actor.uuid, token: token.uuid, ref: rule.ref, used: false } }
		});
	}
}

/**
 * The approach note's final attack: the holder's user targets the opponent who came near, picks the ready melee weapon,
 * and makes the attack; its use is spent once the card posts, and the note is marked used.
 * @param {ChatMessage} _message
 * @param {object} approach
 * @returns {Promise<ChatMessage|null>}
 */
async function approachAttack(_message, approach) {
	const holder = fromUuidSync(approach.holder);
	const rule = holder ? actorRules(holder).find((entry) => entry.ref === approach.ref) : null;
	if (!holder || !rule || approach.used) return warn("spycraft.check.gone");
	if (rule.uses && usesLeftFor(holder)(rule) <= 0) return warn("spycraft.styleMoves.usedUp", { rule: rule.text });
	const mover = fromUuidSync(approach.token)?.object;
	if (!mover) return warn("spycraft.check.gone");
	const weapon = await finalWeapon(holder, rule);
	if (weapon === false) return null;
	mover.setTarget(true, { releaseOthers: true });
	const posted = await featFinalAttack(holder, { weapon });
	if (!posted) return null;
	await spendRuleUses(holder, [rule]);
	return posted;
}

/** Called during init. */
export function registerStyleMoves() {
	Hooks.on("moveToken", onMoveToken);
	registerNoteAction({
		flag: APPROACH_FLAG, query: APPROACH_QUERY, owner: (approach) => approach.holder,
		button: { action: "approach", icon: "fa-solid fa-khanda", label: () => t("spycraft.styleMoves.approachButton") },
		run: approachAttack
	});
	// Cleave Supremacy: a 5-ft. move before each cleave attack, within the round's Speed (p179; M69). A square it can't
	// reach spends nothing.
	registerReaction({
		fields: ["cleave"], applies: (rule) => Boolean(rule.cleave) && rule.attack !== false,
		run: async (message, actor, rule, { finish }) => ((await cleaveStep(actor)) ? finish() : null)
	});
}
