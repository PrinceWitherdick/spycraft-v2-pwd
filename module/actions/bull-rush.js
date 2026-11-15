import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { deviationStep } from "../rules/areas.js";
import { cardOutcome } from "../rules/check-card.js";
import { damageSaveDc } from "../rules/damage.js";
import { squareKey } from "../rules/grapple.js";
import { obstructionSquare } from "../rules/maneuvers.js";
import { pushSquare } from "../rules/stance-moves.js";
import { SYSTEM_ID } from "../system-id.js";
import { tokenSquares } from "./area.js";
import { addStatus } from "./conditions.js";
import { actorToken, shownName } from "./scene.js";
import { blockedAround, placeTokens, squareOf } from "./token-moves.js";

/**
 * A Bull Rush through what's in the way (p356; M114). When the push meets an obstruction before its squares run out, the
 * target takes the actor's unarmed damage (module/actions/maneuvers.js bullRushPush), and a card asks what the
 * obstruction does:
 * - scenery or a wall: the GC gives its Damage save bonus, and it saves against the actor's Athletics result. Failing,
 *   the target smashes through and the push goes on;
 * - a character: they take the actor's unarmed damage too, and make an Athletics (Str) check against the actor's
 *   result. Failing, they're sprawled in a random square beside them (the Deviation Diagram, taken squares rolled
 *   again) and the push goes on past them.
 * The actor follows the target as before.
 *
 * Flags: the card's `bullRushBlock` ({actor, target, blocker, remaining, result, source, settled}) and
 * `bullRushRolled`; the obstructing
 * character's check card's state `bullRushStand` ({message}).
 */

const FLAG = "bullRushBlock";

/** The obstruction card's flag once the obstructing character has rolled. */
const ROLLED_FLAG = "bullRushRolled";

/**
 * Push a token away from the actor's and bring the actor's after it, side by side as they began (p357).
 * @param {TokenDocument} token The target's.
 * @param {TokenDocument|null} from The actor's.
 * @param {number} feet
 * @param {object} [options]
 * @param {boolean} [options.throughWall=false] The first step smashes through a wall (pushAway).
 * @returns {Promise<{moved: number, blocked: boolean, onGrid: boolean, square?: {x: number, y: number}}>}
 */
export async function pushAndFollow(token, from, feet, { throughWall = false } = {}) {
	const { pushAway } = await import("./stance-moves.js");
	const before = squareOf(token);
	const push = await pushAway(token, from, feet, "push", { throughWall });
	if (push.moved && from && push.square) {
		const start = squareOf(from);
		await placeTokens(token.parent, [{ token: from, square: { x: start.x + push.square.x - before.x, y: start.y + push.square.y - before.y } }], "bullRush");
	}
	return push;
}

/**
 * The token in the square a push goes into next, if a character's.
 * @param {TokenDocument} token The pushed token.
 * @param {TokenDocument} from The pusher's.
 * @returns {TokenDocument|null}
 */
function nextOccupant(token, from) {
	const next = pushSquare(squareOf(from), squareOf(token));
	if (!next) return null;
	return token.parent.tokens.find((other) => other !== token && other !== from && other.actor
		&& tokenSquares(other).some((square) => square.x === next.x && square.y === next.y)) ?? null;
}

/**
 * A push stopped short: post the card for what's in the way, and deal an obstructing character the actor's unarmed damage.
 * @param {Actor} actor
 * @param {Actor} target
 * @param {object} input
 * @param {number} input.remaining Squares of the push left.
 * @param {number} input.result The actor's Athletics result.
 * @param {string} input.source
 * @returns {Promise<string[]>} Lines for the maneuver's card.
 */
export async function obstructed(actor, target, { remaining, result, source }) {
	const token = actorToken(target);
	const from = actorToken(actor);
	if (!token || !from || !(remaining > 0)) return [];
	const blocker = nextOccupant(token, from);
	const lines = [];
	if (blocker?.actor) {
		const { dealTrickDamage } = await import("./grapple.js");
		const dealt = await dealTrickDamage(actor, blocker.actor, { title: t("spycraft.maneuvers.names.bullRush"), source: `${source}-obstruction-${blocker.id}` });
		lines.push(t("spycraft.bullRush.hitsBlocker", { blocker: blocker.name, amount: dealt }));
	}
	const state = { actor: actor.uuid, target: target.uuid, blocker: blocker?.actor?.uuid ?? null, blockerName: blocker?.name ?? "", remaining, result, source };
	const text = blocker
		? t("spycraft.bullRush.characterInWay", { target: shownName(target), blocker: blocker.name, result, squares: remaining })
		: t("spycraft.bullRush.sceneryInWay", { target: shownName(target), dc: damageSaveDc(result), squares: remaining });
	await postNote(actor, text, { flags: { [FLAG]: state } });
	return lines;
}

/**
 * Go on with the push past an obstruction that gave way.
 * @param {ChatMessage} message The obstruction card.
 * @param {object} state
 * @param {{throughWall?: boolean}} [options]
 */
async function pushOn(message, state, { throughWall = false } = {}) {
	await message.setFlag(SYSTEM_ID, FLAG, { ...state, settled: true });
	const actor = fromUuidSync(state.actor);
	const target = fromUuidSync(state.target);
	const token = actorToken(target);
	const from = actorToken(actor);
	if (!token || !from) return;
	const distance = token.parent.grid.distance;
	const push = await pushAndFollow(token, from, state.remaining * distance, { throughWall });
	const moved = Math.round(push.moved / distance);
	await postNote(actor, t("spycraft.bullRush.pushedOn", { target: shownName(target), squares: moved }));
	if (push.blocked && state.remaining - moved > 0) {
		const { dealTrickDamage } = await import("./grapple.js");
		await dealTrickDamage(actor, target, { title: t("spycraft.maneuvers.names.bullRush"), source: `${state.source}-blocked-${message.id}` });
		await obstructed(actor, target, { remaining: state.remaining - moved, result: state.result, source: `${state.source}-${message.id}` });
	}
}

/**
 * The GC's Damage save for scenery in the way (p356): its bonus from Table 4.8's material and thickness (p226; M118),
 * against the actor's result.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function sceneryCheck(message, state) {
	const { askScenery } = await import("./scenery.js");
	const dc = damageSaveDc(state.result);
	const scenery = await askScenery({ title: t("spycraft.bullRush.sceneryTitle"), hint: t("spycraft.bullRush.sceneryHint", { dc }), material: "drywall", measure: "thickness:inch4" });
	if (!scenery) return;
	const roll = await new Roll(`1d20 + ${scenery.bonus}`).evaluate();
	const actor = fromUuidSync(state.actor);
	const target = fromUuidSync(state.target);
	const broke = roll.total < dc;
	await postNote(actor, t(broke ? "spycraft.bullRush.smashesThrough" : "spycraft.bullRush.sceneryHolds", { target: target ? shownName(target) : "", dc, result: roll.total }), { rolls: [roll] });
	if (broke) await pushOn(message, state, { throughWall: true });
	else await message.setFlag(SYSTEM_ID, FLAG, { ...state, settled: true });
}

/**
 * Whether the obstructing character has rolled their check against an obstruction card already: the card's own flag
 * (set when its owner rolled), or a check card linked to it, which a player who doesn't own the card leaves.
 * @param {ChatMessage} message
 * @returns {boolean}
 */
const standRolled = (message) => Boolean(message.getFlag(SYSTEM_ID, ROLLED_FLAG))
	|| game.messages.contents.some((each) => cardState(each)?.bullRushStand?.message === message.id);

/**
 * The obstruction card's button: the GC's Damage save for scenery, or the obstructing character's Athletics (Str)
 * check, for the GC and their owners.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, FLAG);
	if (!state || state.settled) return;
	const blocker = state.blocker ? fromUuidSync(state.blocker) : null;
	if (state.blocker) {
		if (!blocker?.isOwner || standRolled(message)) return;
		appendControls(html, [{ action: "stand", icon: "fa-solid fa-shield-halved", label: t("spycraft.bullRush.standButton", { name: state.blockerName, dc: state.result }) }],
			"bullRushAction", async () => {
				if (standRolled(message)) return;
				const { rollQuickCheck } = await import("./check.js");
				const card = await rollQuickCheck(blocker, {
					skill: "athletics", attribute: "str", tags: ["ACP"], dc: state.result, reason: t("spycraft.bullRush.standReason"),
					extra: { bullRushStand: { message: message.id } }
				});
				if (card && message.isOwner) await message.setFlag(SYSTEM_ID, ROLLED_FLAG, true);
			});
		return;
	}
	if (!game.user.isGM) return;
	appendControls(html, [{ action: "save", icon: "fa-solid fa-dungeon", label: t("spycraft.bullRush.saveButton", { dc: damageSaveDc(state.result) }) }],
		"bullRushAction", () => sceneryCheck(message, state));
}

/**
 * Settle an obstructing character's check once it's known (p356): failing, they're sprawled aside and the push goes
 * on; succeeding, they stand their ground. The active GC.
 * @param {ChatMessage} check
 */
async function settleStand(check) {
	if (!game.user.isActiveGM) return;
	const link = cardState(check)?.bullRushStand;
	const message = link ? game.messages.get(link.message) : null;
	const state = message ? flagState(message, FLAG) : null;
	if (!state || state.settled) return;
	// The check is rolled: the GC marks the card, so its button goes for a player who doesn't own it too.
	if (!message.getFlag(SYSTEM_ID, ROLLED_FLAG)) await message.setFlag(SYSTEM_ID, ROLLED_FLAG, true);
	const outcome = cardOutcome(cardState(check));
	if (outcome.success == null || SETTLING.has(message.id)) return;
	SETTLING.add(message.id);
	try {
		await settleBlock(message, state, outcome);
	} finally {
		SETTLING.delete(message.id);
	}
}

/** Obstruction cards being settled on this client, so a create and an update don't settle one twice. */
const SETTLING = new Set();

/**
 * Settle an obstruction card from its character's check.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {{success: boolean|null}} outcome
 */
async function settleBlock(message, state, outcome) {
	const actor = fromUuidSync(state.actor);
	const blocker = fromUuidSync(state.blocker);
	const blockerToken = actorToken(blocker);
	if (outcome.success || !blockerToken) {
		await message.setFlag(SYSTEM_ID, FLAG, { ...state, settled: true });
		return postNote(actor, t("spycraft.bullRush.standsFirm", { blocker: state.blockerName }));
	}
	// Sprawled in a random square beside them, rolled again onto a taken one or the push's path (p356, p346).
	const target = actorToken(fromUuidSync(state.target));
	const from = actorToken(actor);
	const at = squareOf(blockerToken);
	const blocked = blockedAround(blockerToken.parent, at, { except: [blockerToken] });
	if (target) blocked.add(squareKey(squareOf(target)));
	const ahead = target && from ? pushSquare(squareOf(from), squareOf(target)) : null;
	const along = ahead ? pushSquare(squareOf(target), ahead) : null;
	if (along) blocked.add(squareKey(along));
	const angle = target && from ? Math.atan2(squareOf(target).y - squareOf(from).y, squareOf(target).x - squareOf(from).x) * 180 / Math.PI : -90;
	const rolls = [];
	for (let index = 0; index < 16; index++) rolls.push((await new Roll("1d8").evaluate()).total);
	const square = obstructionSquare(at, rolls, { stepFor: (roll) => deviationStep(roll, angle), blocked });
	if (square) await placeTokens(blockerToken.parent, [{ token: blockerToken, square }], "bullRush");
	await addStatus(blocker, "sprawled");
	await postNote(actor, t(square ? "spycraft.bullRush.knockedAside" : "spycraft.bullRush.knockedDown", { blocker: state.blockerName }));
	if (square) await pushOn(message, state);
	else await message.setFlag(SYSTEM_ID, FLAG, { ...state, settled: true });
}

/** Called during init. */
export function registerBullRush() {
	Hooks.on("renderChatMessageHTML", activateCard);
	Hooks.on("createChatMessage", (message) => settleStand(message).catch((error) => console.error(error)));
	Hooks.on("updateChatMessage", (message) => settleStand(message).catch((error) => console.error(error)));
}
