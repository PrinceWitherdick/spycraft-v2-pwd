import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { emptyBeside } from "../rules/known-boxes.js";
import { PUSH_BLOCKED, dodgeAgainst, plainDefenseAgainst, pushOutcome, shiftSquares, stanceInitiative, stanceKept, withDodge } from "../rules/stance-moves.js";
import { registerAttackStep } from "./attack-steps.js";
import { currentStance, epochs, leaveStance, registerActionPart, registerReaction } from "./feat-rules.js";
import { combatantOf, setFluid } from "./initiative.js";
import { actorToken, currentTargets, shownName } from "./scene.js";
import { blockedAround, placeTokens, squareOf, takenSquares } from "./token-moves.js";
import { deepEquals } from "../foundry-compat.js";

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

/**
 * Whether a square next to a character is empty to step into (Circling Stance's "at least 1 square adjacent to you is
 * unoccupied", p181; M151), read as its shift after the attack reads it: on a square grid, no token there and no wall
 * between. Unknown, so asked, off a square grid or without a token.
 * @param {Actor} actor
 * @param {Token|TokenDocument|null} [token] The token attacking, when it isn't the actor's first.
 * @returns {boolean|undefined}
 */
export function emptyBesideOf(actor, token = null) {
	const own = token?.document ?? token ?? actorToken(actor);
	if (!onSquares(own)) return undefined;
	const square = squareOf(own);
	return emptyBeside(square, blockedAround(own.parent, square, { except: [own] }));
}

/* -------------------------------------------- */
/*  Dodge for 1 full round                      */
/* -------------------------------------------- */

/**
 * What a character holds against an attacker for 1 full round: the dodge bonus their hits and feats give (p187, p189),
 * and a feat's plain Defense bonus (Fake Out, p187).
 * @param {Actor} target
 * @param {Actor|null} attacker
 * @returns {{dodge: number, plain: number}}
 */
export function roundDefenses(target, attacker) {
	const dodges = combatantOf(target)?.system.dodges;
	const opponent = attacker?.uuid ?? "";
	return { dodge: dodgeAgainst(dodges, opponent), plain: plainDefenseAgainst(dodges, opponent) };
}

/**
 * The dodge bonus a character holds against an attacker for 1 full round (roundDefenses).
 * @param {Actor} target
 * @param {Actor|null} attacker
 * @returns {number}
 */
export const roundDodge = (target, attacker) => roundDefenses(target, attacker).dodge;

/**
 * The plain Defense bonus a character holds against an attacker for 1 full round (roundDefenses).
 * @param {Actor} target
 * @param {Actor|null} attacker
 * @returns {number}
 */
export const roundDefense = (target, attacker) => roundDefenses(target, attacker).plain;

/**
 * Put in, or take out with null, the dodge bonus one source gives a character until their count comes round. Only in a
 * started combat, by whoever may change the combatant.
 * @param {Actor} actor
 * @param {string} source
 * @param {{opponent?: string, dodge: number, plain?: boolean}|null} entry
 * @returns {Promise<boolean>} Whether the combatant holds it now.
 */
export async function setRoundDodge(actor, source, entry) {
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started || !combatant.isOwner) return false;
	const before = combatant.system.dodges ?? [];
	const next = withDodge(before, source, entry && entry.dodge > 0 ? entry : null);
	if (!deepEquals(next, before)) await combatant.update({ "system.dodges": next }, { turnEvents: false });
	return true;
}

/**
 * Keep what an attack card's outcome gives in step with it, on the active GM's client: a hit's dodge bonus for the
 * attacker (Back Flip, Sway; p187, p189), and the count an adjacent opponent's miss costs them against a character
 * with Dueling Mastery (p180; the card's `missedInitiative`). Each is filed under the card, so a boost that turns the
 * outcome around takes it back. Called by watchCards (module/actions/combat-actions.js) when the card's outcome changes.
 * @param {ChatMessage} message
 * @param {object} state
 */
export async function syncStanceCard(message, state) {
	const attack = state.attack;
	if (!attack || attack.targets?.length || !(attack.hitDodge || attack.missedInitiative)) return;
	const outcome = cardOutcome(state);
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
	// A shift, a free maneuver or the attack's damage turned back, paid for only once it can go ahead (M62).
	registerReaction({
		fields: ["shift", "maneuver", "turnDamage"],
		run: (message, actor, rule, { state, commit }) => reactWith(message, state, actor, rule, commit)
	});
	// The attack's step (module/actions/attack-steps.js): an attack of the wrong kind ends a stance (p178, p185). After
	// a Feint is used up (module/actions/maneuvers.js), before a weapon quirk's record.
	registerAttackStep("stance", {
		order: 20,
		after: async ({ actor, purpose, kind }) => {
			if (purpose !== "charge") await stanceAfterAttack(actor, kind);
		}
	});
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
 * Move a token straight away from another, a square at a time, up to so many feet: a push (p180, p356) or a step back.
 * A taken or walled-off square stops it. Both tokens must stand on the same square grid.
 * @param {TokenDocument} token
 * @param {TokenDocument} from
 * @param {number} feet
 * @param {string} [reason="push"] What placeTokens records the move as.
 * @param {object} [options]
 * @param {boolean} [options.throughWall=false] The first step goes through a wall in the way, as a Bull Rush's target
 *   does once it smashes through an obstruction (p356); only a token stops it.
 * @returns {Promise<{moved: number, blocked: boolean, onGrid: boolean, square?: {x: number, y: number}}>} Feet moved,
 *   whether something stopped it short, and on the grid, the square it ends in.
 */
export async function pushAway(token, from, feet, reason = "push", { throughWall = false } = {}) {
	if (!onSquares(token) || from?.parent !== token.parent) return { moved: 0, blocked: false, onGrid: false };
	const scene = token.parent;
	let square = squareOf(token);
	let moved = 0;
	let blocked = false;
	for (let step = 0; step < feet; step += scene.grid.distance) {
		const around = throughWall && !step ? takenSquares(scene, { except: [token] }) : blockedAround(scene, square, { except: [token] });
		const outcome = pushOutcome(squareOf(from), square, around);
		if (outcome.blocked) {
			blocked = true;
			break;
		}
		square = outcome.square;
		moved += scene.grid.distance;
	}
	if (moved) await placeTokens(scene, [{ token, square }], reason);
	return { moved, blocked, onGrid: true, square };
}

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
	const { moved } = await pushAway(token, from, entry.push);
	if (moved) {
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
	if (rule.maneuver) return freeManeuver(message, state, actor, rule, commit);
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
	// The move first: one refused posts nothing and spends nothing (F-120).
	if (!(await placeTokens(scene, [{ token, square }], "shift"))) {
		warn("spycraft.styleMoves.notMoved", { name: token.name, rule: rule.name });
		return false;
	}
	await commit();
	await postNote(actor, t("spycraft.stanceMoves.shifted", { name: token.name, rule: rule.name }));
	return true;
}

/**
 * A free maneuver from a reaction: Thrust Kick's Bull Rush against the target it hit, Weather the Storm's Tire against
 * whoever attacked (p187), Tricky's Tire with Acrobatics (p41) and Open Stance's after drawing the attacker in (p191).
 * It takes no action.
 * @param {ChatMessage} message The attack card it answers.
 * @param {object} state
 * @param {Actor} actor
 * @param {object} rule
 * @param {() => Promise<boolean>} commit
 * @returns {Promise<boolean>}
 */
async function freeManeuver(message, state, actor, rule, commit) {
	// Glint of Madness' free Threaten goes at an opponent the player targets, not the one just dropped (p205; M138).
	const chosen = rule.against === "chosen"
		? [...game.user.targets].map((entry) => entry.actor).find((entry) => entry && entry !== actor && entry.uuid !== state.attack.target?.uuid)
		: null;
	if (rule.against === "chosen" && !chosen) {
		warn("spycraft.stanceMoves.targetFirst", { rule: rule.name });
		return false;
	}
	const otherUuid = chosen?.uuid ?? ((rule.side ?? "attacker") === "target" ? state.actor : state.attack.target?.uuid);
	const other = fromUuidSync(otherUuid ?? "");
	const token = actorToken(other);
	if (!other || !token) {
		warn("spycraft.stanceMoves.noTarget", { name: actor.name });
		return false;
	}
	// Open Stance draws an attacker within the holder's Reach into their square first (p191; module/actions/close-combat.js).
	if (rule.pull) {
		const { pullInto } = await import("./close-combat.js");
		if (!(await pullInto(actor, other))) return false;
	}
	// A Grapple is its own contest (p359), started without its action: Open Stance's after a miss (p191).
	if (rule.maneuver === "grapple") {
		const { startGrapple } = await import("./grapple.js");
		const posted = await startGrapple(actor, { target: { actor: other, token }, weapon: null });
		if (posted) await commit();
		return Boolean(posted);
	}
	// The reaction is spent only once the maneuver is posted: its trick picker may be closed, or One Warning refused.
	const { startManeuver } = await import("./maneuvers.js");
	// Its own skill in place of the maneuver's, such as Tricky's Acrobatics (Dex) for a Tire (p41).
	const posted = await startManeuver(actor, rule.maneuver, { free: true, against: { actor: other, token }, swap: rule.swap ?? null });
	if (!posted) return false;
	if (await commit()) return true;
	// The card wouldn't mark it used: taken from another client while this one was set up, or no GC answered for a
	// player. The maneuver is withdrawn, so one drop never leaves two Threatens standing, nor one beside a button still
	// live to start another (Glint of Madness, p205; F-095).
	if (posted.isOwner) await posted.delete();
	const { cardState } = await import("../chat/check-card.js");
	const taken = (cardState(game.messages.get(message.id))?.attack?.reactionsUsed ?? []).includes(rule.ref);
	if (taken) warn("spycraft.featRules.reactionTaken", { name: rule.name ?? rule.text });
	return false;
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
	// Marked used first, so a second press of a player's (one card, one Hand of God) turns nothing (F-139).
	if (!(await commit())) return false;
	const { turnDamage } = await import("./attack/damage-roll.js");
	await turnDamage(message, state, actor);
	await postNote(actor, t("spycraft.stanceMoves.turned", { name: shownName(actor), attacker: shownName(fromUuidSync(state.actor)), rule: rule.name }));
	return true;
}
