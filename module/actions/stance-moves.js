import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { PUSH_BLOCKED, dodgeAgainst, pushOutcome, shiftSquares, stanceInitiative, stanceKept, withDodge } from "../rules/stance-moves.js";
import { currentStance, epochs, leaveStance, registerActionPart } from "./feat-rules.js";
import { combatantOf, setFluid } from "./initiative.js";
import { actorToken, currentTargets, shownName } from "./scene.js";
import { blockedAround, placeTokens, squareOf } from "./token-moves.js";

/**
 * Stances and tricks, second pass (M62, p178–191): pushes, shifts after an attack, the dodge bonuses a hit gives for
 * 1 full round, the Initiative a stance or an opponent's miss moves, the stance an attack ends, and the reactions that
 * make a free maneuver or turn an attack's damage back. Squares are read on a square grid, a character's top-left
 * one; off a square grid, a push or a shift is left to the table.
 */

/** Pushes already made this round by a once-a-round rule (Hurricane Kick's, p187), on this client. */
const PUSHED = new Set();

/**
 * Whether a token stands on a square grid, where pushes and shifts are worked out.
 * @param {TokenDocument|null} token
 * @returns {boolean}
 */
const onSquares = (token) => token?.parent?.grid?.type === CONST.GRID_TYPES.SQUARE;

/* -------------------------------------------- */
/*  Dodge for 1 full round                      */
/* -------------------------------------------- */

/**
 * The dodge bonus a character's hits and feats give them against an attacker for 1 full round (p187, p189).
 * @param {Actor} target
 * @param {Actor|null} attacker
 * @returns {number}
 */
export const roundDodge = (target, attacker) => dodgeAgainst(combatantOf(target)?.system.dodges, attacker?.uuid ?? "");

/**
 * Put in, or take out with null, the dodge bonus one source gives a character until their count comes round. Only in a
 * started combat, by whoever may change the combatant.
 * @param {Actor} actor
 * @param {string} source
 * @param {{opponent?: string, dodge: number}|null} entry
 * @returns {Promise<boolean>} Whether the combatant holds it now.
 */
async function setRoundDodge(actor, source, entry) {
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started || !combatant.isOwner) return false;
	const before = combatant.system.dodges ?? [];
	const next = withDodge(before, source, entry && entry.dodge > 0 ? entry : null);
	if (JSON.stringify(next) !== JSON.stringify(before)) await combatant.update({ "system.dodges": next }, { turnEvents: false });
	return true;
}

/** The outcome each attack card was last kept in step with, by message id (syncStanceCard). */
const SYNCED = new Map();

/**
 * Keep what an attack card's outcome gives in step with it, on the active GM's client: a hit's dodge bonus for the
 * attacker (Back Flip, Sway; p187, p189), and the count an adjacent opponent's miss costs them against a character
 * with Dueling Mastery (p180; the card's `missedInitiative`). Each is filed under the card, so a boost that turns the
 * outcome around takes it back. A card updated with the same outcome changes nothing.
 * @param {ChatMessage} message
 * @param {object} state
 */
export async function syncStanceCard(message, state) {
	const attack = state.attack;
	if (!attack || attack.targets?.length || !(attack.hitDodge || attack.missedInitiative)) return;
	const outcome = cardOutcome(state);
	if (SYNCED.has(message.id) && SYNCED.get(message.id) === outcome.success) return;
	SYNCED.set(message.id, outcome.success);
	const attacker = fromUuidSync(state.actor ?? "");
	if (attacker && attack.hitDodge) {
		const hit = outcome.success === true;
		await setRoundDodge(attacker, message.id, hit ? {
			opponent: attack.hitDodge.against === "target" ? attack.target?.uuid ?? "" : "", dodge: attack.hitDodge.value
		} : null);
	}
	const cost = attack.missedInitiative;
	if (attacker && cost) {
		const missed = outcome.success === false;
		await setFluid(attacker, `${message.id}-missed`, missed ? [{ event: "other", value: cost.value, label: cost.label, byOthers: true }] : []);
	}
}

/**
 * An action's dodge bonus for 1 full round (the action rule's `dodge`: {value, against: "target"|"all"}): Dueling
 * Basics' +2 against the opponent the user targets, or its +1 against everyone (p180), Mobile Defense's +2 (p177). An
 * action against a target needs one. Only in a started combat; outside one, nothing lasts "1 full round".
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{opponent: string}|false}
 */
function prepareDodge(actor, rule) {
	if (rule.dodge.against !== "target") return { opponent: "" };
	const [target] = currentTargets();
	if (!target || target.actor === actor) {
		warn("spycraft.stanceMoves.pickOpponent", { name: rule.text });
		return false;
	}
	return { opponent: target.actor.uuid };
}

/**
 * Give an action's dodge bonus, and its count change (the rule's `initiative`, Mobile Defense's −2, p177).
 * @param {Actor} actor
 * @param {object} rule
 * @param {{opponent: string}} state
 */
async function runDodge(actor, rule, state) {
	const held = await setRoundDodge(actor, rule.ref, { opponent: state.opponent, dodge: Number(rule.dodge.value) || 0 });
	if (!held) warn("spycraft.stanceMoves.notInCombat", { name: rule.text });
	if (held && rule.initiative) await setFluid(actor, `dodge-${rule.ref}`, [{ event: "other", value: Math.trunc(rule.initiative), label: rule.name }]);
}

/** Called during init. */
export function registerStanceMoves() {
	registerActionPart({ field: "dodge", prepare: prepareDodge, run: runDodge });
	// Forget cards once they go, and every card once a combat ends: what they give lasts only in a started combat.
	Hooks.on("deleteChatMessage", (message) => SYNCED.delete(message.id));
	Hooks.on("deleteCombat", () => SYNCED.clear());
}

/* -------------------------------------------- */
/*  Stances                                     */
/* -------------------------------------------- */

/**
 * What entering a stance gives at once: Power Stance's Strength score on the count (p180), once a round however often
 * it's entered.
 * @param {Actor} actor
 * @param {object} stance
 */
export async function stanceEntered(actor, stance) {
	const gain = stanceInitiative(stance);
	if (gain) await setFluid(actor, `stance-${stance.ref}`, [{ event: "other", value: gain, label: stance.text }]);
}

/**
 * An attack of the wrong kind ends a stance (p178, p185): any but a melee attack ends a Melee Combat stance, any but an
 * unarmed one an Unarmed Combat stance.
 * @param {Actor} actor
 * @param {string} kind The attack's kind.
 */
export async function stanceAfterAttack(actor, kind) {
	const stance = currentStance(actor);
	if (stance && !stanceKept(stance, kind, actor.system.featEffects ?? {})) await leaveStance(actor);
}

/* -------------------------------------------- */
/*  Pushes                                      */
/* -------------------------------------------- */

/**
 * Push a hit's target away from the attacker (Driving Stance, Palm Strike, Hurricane Kick, This… is my Boom Stick!;
 * p180, p185, p187, p190): a square on at a time, straight away; a taken or walled-off square stops it, and the target
 * takes 1d4 subdual instead. Whoever applies the hit, who may move the target's token.
 * @param {Actor} target
 * @param {{name: string, push: number, pushOnce?: boolean}} entry
 * @param {string} [attackerUuid]
 */
export async function pushFromHit(target, entry, attackerUuid = "") {
	const attacker = fromUuidSync(attackerUuid);
	const name = shownName(target);
	const token = actorToken(target);
	const from = actorToken(attacker);
	if (!onSquares(token) || from?.parent !== token.parent) {
		await postNote(target, t("spycraft.stanceMoves.pushByHand", { name, feet: entry.push, rule: entry.name }));
		return;
	}
	if (entry.pushOnce) {
		const once = `${epochs().round}|${attackerUuid}|${target.uuid}|${entry.name}`;
		if (PUSHED.has(once)) return;
		PUSHED.add(once);
	}
	const scene = token.parent;
	let square = squareOf(token);
	let moved = 0;
	for (let feet = 0; feet < entry.push; feet += scene.grid.distance) {
		const outcome = pushOutcome(squareOf(from), square, blockedAround(scene, square, { except: [token] }));
		if (outcome.blocked) break;
		square = outcome.square;
		moved += scene.grid.distance;
	}
	if (moved) {
		await placeTokens(scene, [{ token, square }], "push");
		await postNote(target, t("spycraft.stanceMoves.pushed", { name, feet: moved, rule: entry.name }));
		return;
	}
	const roll = await new Roll(PUSH_BLOCKED.formula).evaluate();
	const { applyDamage } = await import("./damage.js");
	await applyDamage(target, { amounts: [roll.total], types: [...PUSH_BLOCKED.types], reason: entry.name, source: `push-${foundry.utils.randomID()}` });
	await postNote(target, t("spycraft.stanceMoves.pushBlocked", { name, amount: roll.total, rule: entry.name }));
}

/* -------------------------------------------- */
/*  Reactions                                   */
/* -------------------------------------------- */

/**
 * The squares a shift may end in, and the scene, or why there are none.
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state The attack card's.
 * @returns {{scene: Scene, token: TokenDocument, squares: {x: number, y: number}[]}|{reason: string}}
 */
function shiftChoices(actor, rule, state) {
	const token = actorToken(actor);
	if (!onSquares(token)) return { reason: "spycraft.stanceMoves.noGrid" };
	const scene = token.parent;
	const targetToken = actorToken(fromUuidSync(state.attack.target?.uuid ?? ""));
	const target = targetToken?.parent === scene ? squareOf(targetToken) : null;
	if (rule.shift !== "step" && !target) return { reason: "spycraft.stanceMoves.noTarget" };
	const around = rule.shift === "step" ? squareOf(token) : target;
	const squares = shiftSquares(rule.shift, { mover: squareOf(token), target, blocked: blockedAround(scene, around, { except: [token] }) });
	return squares.length ? { scene, token, squares } : { reason: "spycraft.stanceMoves.noSquare" };
}

/**
 * Take a reaction that shifts the reactor, makes a free maneuver or turns the attack's damage on the attacker
 * (module/actions/feat-rules.js react). `commit` marks it used on the card and spends its use, once it's sure to go
 * ahead; nothing is spent when it can't.
 * @param {ChatMessage} message The attack card.
 * @param {object} state Its state.
 * @param {Actor} actor The reactor.
 * @param {object} rule
 * @param {() => Promise<unknown>} commit
 * @returns {Promise<boolean>}
 */
export async function reactWith(message, state, actor, rule, commit) {
	if (rule.shift) return shiftAfter(state, actor, rule, commit);
	if (rule.maneuver) return freeManeuver(state, actor, rule, commit);
	if (rule.turnDamage) return turnBack(message, state, actor, rule, commit);
	return false;
}

/**
 * Move after an attack (Sword Basics, Shifting and Circling Stance, Back Flip, Circle, Fend, Driving Stance's follow;
 * p180–181, p187, p189): the square across the target at once, or a free square the player picks on the map. The move
 * is the trick's, so it isn't the character's movement this round.
 * @param {object} state
 * @param {Actor} actor
 * @param {object} rule
 * @param {() => Promise<unknown>} commit
 * @returns {Promise<boolean>}
 */
async function shiftAfter(state, actor, rule, commit) {
	const choices = shiftChoices(actor, rule, state);
	if (choices.reason) {
		warn(choices.reason, { name: actor.name });
		return false;
	}
	const { scene, token, squares } = choices;
	let square = squares.length === 1 && rule.shift === "farSide" ? squares[0] : null;
	if (!square) {
		if (canvas.scene !== scene) {
			warn("spycraft.stanceMoves.viewScene");
			return false;
		}
		const { pickSquare } = await import("./suppression.js");
		const picked = await pickSquare(t("spycraft.stanceMoves.pickSquare", { name: token.name, rule: rule.name }));
		if (!picked) return false;
		square = squares.find((entry) => entry.x === picked.j && entry.y === picked.i) ?? null;
		if (!square) {
			warn("spycraft.stanceMoves.badSquare");
			return false;
		}
	}
	await commit();
	await placeTokens(scene, [{ token, square }], "shift");
	await postNote(actor, t("spycraft.stanceMoves.shifted", { name: token.name, rule: rule.name }));
	return true;
}

/**
 * A free maneuver from a reaction: Thrust Kick's Bull Rush against the target it hit, Weather the Storm's Tire against
 * whoever attacked (p187). It takes no action.
 * @param {object} state
 * @param {Actor} actor
 * @param {object} rule
 * @param {() => Promise<unknown>} commit
 * @returns {Promise<boolean>}
 */
async function freeManeuver(state, actor, rule, commit) {
	const otherUuid = (rule.side ?? "attacker") === "target" ? state.actor : state.attack.target?.uuid;
	const other = fromUuidSync(otherUuid ?? "");
	const token = actorToken(other);
	if (!other || !token) {
		warn("spycraft.stanceMoves.noTarget", { name: actor.name });
		return false;
	}
	await commit();
	const { startManeuver } = await import("./maneuvers.js");
	await startManeuver(actor, rule.maneuver, { free: true, against: { actor: other, token } });
	return true;
}

/**
 * Hand of God (p190): an opponent who misses turns their attack's damage on themselves, rolled again as a damage card
 * against them.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {Actor} actor
 * @param {object} rule
 * @param {() => Promise<unknown>} commit
 * @returns {Promise<boolean>}
 */
async function turnBack(message, state, actor, rule, commit) {
	if (!state.attack.damage?.formula) {
		warn("spycraft.stanceMoves.noDamage");
		return false;
	}
	await commit();
	const { turnDamage } = await import("./attack/damage-roll.js");
	await turnDamage(message, state, actor);
	await postNote(actor, t("spycraft.stanceMoves.turned", { name: shownName(actor), attacker: shownName(fromUuidSync(state.actor)), rule: rule.name }));
	return true;
}
