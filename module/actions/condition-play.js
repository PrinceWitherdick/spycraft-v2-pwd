import { SCENE_END_ORDER, registerSceneEnd } from "./mission-steps.js";
import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { opposedSides } from "../rules/combat.js";
import {
	BURIED,
	CALMED_BY,
	CALMING_TAGS,
	OUT_OF_SIGHT,
	RAGE_IGNORES,
	SCENE_ENDS,
	buriedAirMinutes,
	calmingCheck,
	fixationMissed,
	invisibleHides,
	invisibleRevealed,
	rageAttackProblem,
	rageMissed,
	rageTargets,
	sightCount
} from "../rules/condition-play.js";
import { SCENE_END_STATUSES, conditionModifiers } from "../rules/conditions.js";
import { TAUNTER_DROPS, tauntProblem } from "../rules/maneuvers.js";
import { SYSTEM_ID } from "../system-id.js";
import { BURIED_FLAG, addStatus, addStatuses, hasCondition, heldConditions, hiddenFrom, hideFrom, ownStatuses, removeStatuses, statusFocus } from "./conditions.js";
import { combatantOf, onRoundStart, spendInFight } from "./initiative.js";
import { tokenCenter } from "./area.js";
import { inSight, readsMap, sceneWeather } from "./map-reading.js";
import { disarmable, dropWeapon } from "./readiness.js";
import { actingActor, actorToken, actorsInPlay, distanceBetween, onClockTick, shownName } from "./scene.js";
import { deletionEntry, deletionUpdate } from "../foundry-compat.js";

/**
 * Conditions in play, second pass (M46, p342–344; the rules are in module/rules/condition-play.js):
 * - a card as an enraged, frenzied, fixated, frightened or terrified character gains the condition, whose button rolls
 *   the check that calms, distracts or pacifies them; its success ends the condition;
 * - sleeping ends with any damage or a passed Notice/Awareness check, fixated with any damage;
 * - stunned and terrified characters drop what they hold;
 * - a buried character's air lasts 2 × Con minutes, then they hold their breath (module/actions/hazards.js);
 * - an invisible character whose last action of the round was a move of 5 ft. or more is hidden as the next starts;
 * - with the map's sight read, enraged, fixated and frightened characters count the rounds without sight of what
 *   keeps them so, and the condition ends when it's been long enough;
 * - enraged, fixated, frightened and terrified end with the scene;
 * - an enraged character's attacks, and a nauseated one's final attacks, are checked (module/actions/attack.js).
 *
 * Flags: a calm card's `calm` ({actor, kind}); an actor's `unseen` (rounds without sight, by OUT_OF_SIGHT key) and
 * `buried` (module/actions/conditions.js).
 */


/**
 * Whether an enraged character passes another by entirely (p343).
 * @param {Actor} actor The other.
 * @returns {boolean}
 */
const ragesPast = (actor) => {
	const held = heldConditions(actor);
	return RAGE_IGNORES.some((id) => held.has(id));
};

const CALM_FLAG = "calm";
const UNSEEN_FLAG = "unseen";

/** The damage-taken fields an update can raise: any rise is damage (p343–344). */
const HARM_PATHS = Object.freeze(["system.vitality.damage", "system.wounds.damage", "system.subdual", "system.stress", "system.sceneDamage"]);

/** Update option marking an update that hurt the actor, set before it and read after it on the same client. */
const HURT_OPTION = `${SYSTEM_ID}Hurt`;

/** Statuses any damage ends: sleeping (p344) and fixated (p343). */
const ENDED_BY_HARM = Object.freeze(["sleeping", "fixated"]);

/* -------------------------------------------- */
/*  Calming, distracting and pacifying           */
/* -------------------------------------------- */

/**
 * Post the card for a condition another character can talk someone out of (p343–344), with what it does and its
 * check. Active GM, as the status arrives.
 * @param {ActiveEffect} effect
 */
async function offerCalming(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor)) return;
	for (const status of effect.statuses) {
		const kind = CALMED_BY[status];
		const check = kind ? calmingCheck(kind, ownStatuses(actor)) : null;
		if (!check) continue;
		const name = shownName(actor);
		const text = t(`spycraft.conditions.play.offer.${status}`, { name, dc: check.dc });
		await postNote(actor, text, { flags: { [CALM_FLAG]: { actor: actor.uuid, kind } } });
	}
}

/**
 * The character a user rolls a calming check with: the token they control, else their own character; never the one
 * being calmed.
 * @param {Actor} target
 * @returns {Actor|null}
 */
const calmer = (target) => actingActor((actor) => actor !== target);

/**
 * Roll the check that ends a condition (p343–344), aimed at the character under it. In a fight it takes its round.
 * @param {Actor} target
 * @param {string} kind A key of CALMING.
 */
export async function rollCalming(target, kind) {
	const check = calmingCheck(kind, ownStatuses(target));
	if (!check) return warn("spycraft.conditions.play.calmGone", { name: target.name });
	const actor = calmer(target);
	if (!actor) return warn("spycraft.conditions.play.calmNoRoller");
	const { canAct } = await import("./combat-actions.js");
	if (!canAct(actor)) return null;
	if (check.time === "round") await spendInFight(actor, "round");
	const { rollQuickCheck } = await import("./check.js");
	return rollQuickCheck(actor, {
		skill: check.skill, attribute: check.attribute, tags: [...CALMING_TAGS], dc: check.dc, aimedAt: target,
		reason: t(`spycraft.conditions.play.reason.${kind}`, { name: shownName(target) }),
		extra: { calm: { target: target.uuid, kind } }
	});
}

/**
 * The calm card's button, for anyone while the character is still under the condition.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCalming(message, html) {
	const state = flagState(message, CALM_FLAG);
	const target = state ? fromUuidSync(state.actor) : null;
	if (!target || !calmingCheck(state.kind, ownStatuses(target))) return;
	appendControls(html, [{ action: state.kind, icon: "fa-solid fa-hand-holding-heart", label: t(`spycraft.conditions.play.button.${state.kind}`) }],
		"calmAction", () => rollCalming(target, state.kind));
}

/** Calming cards already settled on this client, so a later change to one doesn't post its note again. */
const settled = new Set();

/**
 * A calming check's success ends the condition (p343–344). Active GM.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function settleCalming(message, state) {
	if (settled.has(message.id) || cardOutcome(state).success !== true) return;
	const target = fromUuidSync(state.calm.target);
	const check = target ? calmingCheck(state.calm.kind, ownStatuses(target)) : null;
	if (!check) return;
	settled.add(message.id);
	await removeStatuses(target, check.ends);
	await postNote(target, t(`spycraft.conditions.play.calmed.${state.calm.kind}`, { name: shownName(target) }));
}

/* -------------------------------------------- */
/*  Waking                                       */
/* -------------------------------------------- */

/**
 * A passed Notice/Awareness check wakes a sleeper (p344). Active GM.
 * @param {object} state
 */
async function wakeOnNotice(state) {
	if (state.skill !== "notice" || state.check !== "awareness" || cardOutcome(state).success !== true) return;
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor?.statuses?.has("sleeping")) return;
	await removeStatuses(actor, ["sleeping"]);
	await postNote(actor, t("spycraft.conditions.play.wakes", { name: shownName(actor) }));
}

/**
 * Keep what check cards do to conditions in step with them, on the active GM's client.
 * @param {ChatMessage} message
 */
async function watchCards(message) {
	if (!game.user.isActiveGM) return;
	const state = cardState(message);
	if (!state) return;
	try {
		if (state.calm) await settleCalming(message, state);
		await wakeOnNotice(state);
	} catch (error) {
		console.error(error);
	}
}

/**
 * Whether an update raises any of an actor's damage taken.
 * @param {Actor} actor
 * @param {object} changes
 * @returns {boolean}
 */
function hurts(actor, changes) {
	return HARM_PATHS.some((path) => {
		const next = Object.hasOwn(changes, path) ? changes[path] : foundry.utils.getProperty(changes, path);
		return Number.isFinite(next) && next > (foundry.utils.getProperty(actor, path) ?? 0);
	});
}

/**
 * Mark an update that damages a sleeping or fixated character, on the client making it.
 * @param {Actor} actor
 * @param {object} changes
 * @param {object} options
 * @param {string} userId
 */
function markHurt(actor, changes, options, userId) {
	if (userId !== game.user.id || !ENDED_BY_HARM.some((id) => actor.statuses?.has(id))) return;
	if (hurts(actor, changes)) options[HURT_OPTION] = true;
}

/**
 * Any damage wakes a sleeper and breaks a fixation (p343–344).
 * @param {Actor} actor
 * @param {object} _changes
 * @param {object} options
 * @param {string} userId
 */
async function endOnHurt(actor, _changes, options, userId) {
	if (userId !== game.user.id || !options[HURT_OPTION]) return;
	const ended = ENDED_BY_HARM.filter((id) => actor.statuses?.has(id));
	if (!ended.length) return;
	await removeStatuses(actor, ended);
	const name = shownName(actor);
	for (const id of ended) await postNote(actor, t(`spycraft.conditions.play.hurtEnds.${id}`, { name }));
}

/* -------------------------------------------- */
/*  Hands, air and hiding                        */
/* -------------------------------------------- */

/**
 * Stunned and terrified characters may hold nothing (p344): what they have drawn falls in their square. A fitted
 * weapon (augmented, p448) is part of them and stays. Active GM.
 * @param {ActiveEffect} effect
 */
async function dropHeld(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !conditionModifiers(effect.statuses).noHold) return;
	const { held } = disarmable(actor);
	if (!held.length) return;
	for (const weapon of held) await dropWeapon(actor, weapon, { reason: "condition" });
	await postNote(actor, t("spycraft.conditions.play.drops", { name: shownName(actor), items: held.map((weapon) => weapon.name).join(", ") }));
}

/**
 * A buried character's air pocket (p342): it lasts 2 × Con minutes from now. Active GM.
 * @param {ActiveEffect} effect
 */
async function startBuried(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses.has("buried")) return;
	const minutes = buriedAirMinutes(actor.system.attributes?.con?.value ?? 10);
	await actor.setFlag(SYSTEM_ID, BURIED_FLAG, { airUntil: game.time.worldTime + minutes * 60, out: false });
	await postNote(actor, t("spycraft.conditions.play.buried", { name: shownName(actor), minutes, penalty: BURIED.freeSelf }));
}

/**
 * Dug out, a character breathes again: the air pocket's record goes, and the held breath it forced with it. Active GM.
 * @param {ActiveEffect} effect
 */
async function endBuried(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses.has("buried")) return;
	const air = actor.getFlag(SYSTEM_ID, BURIED_FLAG);
	if (!air) return;
	await actor.unsetFlag(SYSTEM_ID, BURIED_FLAG);
	if (air.out && actor.statuses.has("holdingBreath")) await removeStatuses(actor, ["holdingBreath"]);
}

/**
 * The clock moves: a buried character whose air has run out holds their breath, and suffocates in time (p342, p351).
 * @param {{inPlay: () => Actor[]}} tick
 */
async function tickBuried({ inPlay }) {
	const now = game.time.worldTime;
	for (const actor of inPlay()) {
		const air = actor.statuses?.has("buried") ? actor.getFlag(SYSTEM_ID, BURIED_FLAG) : null;
		if (!air || air.out || now < air.airUntil) continue;
		await actor.setFlag(SYSTEM_ID, BURIED_FLAG, { ...air, out: true });
		await addStatus(actor, "holdingBreath");
		await postNote(actor, t("spycraft.conditions.play.airOut", { name: shownName(actor) }));
	}
}

/**
 * How far a combatant's last round's movement took them from where it began, in feet; null for none.
 * @param {Combatant} combatant
 * @returns {number|null}
 */
function lastMoveFeet(combatant) {
	const { from, to } = combatant.system.lastMove ?? {};
	const grid = combatant.token?.parent?.grid;
	if (!from || !to || !grid?.size) return null;
	return (Math.hypot(to.x - from.x, to.y - from.y) / grid.size) * grid.distance;
}

/**
 * An invisible character whose last action of the round was a move of 5 ft. or more from where they began becomes
 * hidden, from everyone, as the next round starts (p344).
 * @param {Combat} combat
 */
async function hideInvisible(combat) {
	if (!game.user.isActiveGM) return;
	for (const combatant of combat.combatants) {
		const actor = combatant.actor;
		if (!actor || !hasCondition(actor, "invisible")) continue;
		const step = combatant.token?.parent?.grid?.distance ?? 5;
		if (!invisibleHides({ movedLast: combatant.system.lastMove?.last, feet: lastMoveFeet(combatant), step })) continue;
		if (actor.statuses.has("hidden") && !statusFocus(actor, "hidden", "from")?.length) continue;
		await hideFrom(actor, []);
		await postNote(actor, t("spycraft.conditions.play.invisibleHides", { name: combatant.name }), { mode: "gm" });
	}
}

/* -------------------------------------------- */
/*  Out of sight                                 */
/* -------------------------------------------- */

/**
 * Whether one token sees another on the canvas, for the out-of-sight endings: nothing walls the way, and the other
 * isn't hidden from the watcher.
 * @param {TokenDocument} token
 * @param {TokenDocument} other
 * @returns {boolean}
 */
const seesToken = (token, other) => !hiddenFrom(other.actor, token.actor) && !hasCondition(other.actor, "invisible") && inSight(token, other);

/**
 * What a combatant's condition watches for, by OUT_OF_SIGHT key: the opponents an enraged character doesn't
 * ignore, or the source of a fixation or fear. Null when there's nothing to watch (no source known).
 * @param {TokenDocument} token
 * @param {string} kind
 * @returns {TokenDocument[]|null}
 */
function watched(token, kind) {
	const others = token.parent.tokens.filter((other) => other !== token && other.actor);
	if (OUT_OF_SIGHT[kind].of === "opponent") {
		return others.filter((other) => opposedSides(token.disposition, other.disposition)
			&& !ragesPast(other.actor));
	}
	const source = statusFocus(token.actor, kind, "source");
	return source ? others.filter((other) => other.actor.uuid === source) : null;
}

/**
 * Count a round toward the out-of-sight endings (p343–344), as a new round starts, while the map's sight is read.
 * Active GM.
 * @param {Combat} combat
 */
async function countOutOfSight(combat) {
	if (!game.user.isActiveGM || !readsMap("sight") || !canvas.ready || combat.round <= 1) return;
	for (const combatant of combat.combatants) {
		const token = combatant.token;
		const actor = combatant.actor;
		if (!token || token.parent !== canvas.scene || !actor) continue;
		const counts = actor.getFlag(SYSTEM_ID, UNSEEN_FLAG) ?? {};
		const update = {};
		for (const [kind, rule] of Object.entries(OUT_OF_SIGHT)) {
			if (!hasCondition(actor, kind)) continue;
			const list = watched(token, kind);
			if (!list) continue;
			const { count, over } = sightCount(counts[kind] ?? 0, list.some((other) => seesToken(token, other)), rule.rounds);
			if (over) {
				await removeStatuses(actor, rule.ends);
				for (const id of rule.then) await addStatus(actor, id);
				await postNote(actor, t(`spycraft.conditions.play.outOfSight.${kind}`, { name: combatant.name, rounds: rule.rounds }));
				if (kind in counts) Object.assign(update, deletionUpdate(unseenPath(kind)));
			} else if (count !== (counts[kind] ?? 0)) update[unseenPath(kind)] = count;
		}
		if (!foundry.utils.isEmpty(update)) await actor.update(update);
	}
}

/**
 * The flag path of one condition's out-of-sight count.
 * @param {string} kind
 * @returns {string}
 */
const unseenPath = (kind) => `flags.${SYSTEM_ID}.${UNSEEN_FLAG}.${kind}`;

/**
 * A condition gone takes its out-of-sight count with it. Active GM.
 * @param {ActiveEffect} effect
 */
async function clearUnseen(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor)) return;
	const gone = Object.keys(actor.getFlag(SYSTEM_ID, UNSEEN_FLAG) ?? {}).filter((kind) => !hasCondition(actor, kind));
	if (!gone.length) return;
	await actor.update(Object.fromEntries(gone.map((kind) => deletionEntry(unseenPath(kind)))));
}

/**
 * The scene's end ends enraged, frenzied, fixated, frightened and terrified (p343–344). GM only.
 * @param {Actor[]} actors Every actor in play, as endScene (module/actions/scene.js) has gathered them.
 * @returns {Promise<string[]>} The names of those calmed.
 */
export async function endSceneConditions(actors) {
	// One at a time, as the scene's own statuses are (registerConditionPlay): an unlinked token's actor shares its world
	// actor's effects, so removing both side by side would delete one effect twice.
	const calmed = [];
	for (const actor of new Set(actors)) {
		const held = SCENE_ENDS.filter((id) => actor.statuses?.has(id));
		if (!held.length) continue;
		await removeStatuses(actor, held);
		calmed.push(actor.name);
	}
	return calmed;
}

/* -------------------------------------------- */
/*  Attacks                                      */
/* -------------------------------------------- */

/**
 * What an enraged or frenzied character's attack breaks, if anything (p343–344): turning lethal damage to subdual,
 * an option that costs the attack check, or a target other than the nearest opponent (nearest character, frenzied),
 * as the map measures it while its sight is read.
 * @param {Actor} actor
 * @param {object} attack
 * @param {{token: Token, actor: Actor}|null} attack.target
 * @param {boolean} attack.subdual
 * @param {string} attack.trick
 * @param {boolean} attack.penalty
 * @returns {{key: string, data: object}|null}
 */
export function rageBlock(actor, { target = null, subdual = false, trick = "none", penalty = false } = {}) {
	if (!hasCondition(actor, "enraged")) return null;
	const name = shownName(actor);
	const problem = rageAttackProblem({ subdual, trick, penalty });
	if (problem) return { key: `spycraft.conditions.play.${problem}`, data: { name } };
	const own = actorToken(actor);
	if (!target || !own || !readsMap("sight") || own.parent !== canvas.scene) return null;
	const others = own.parent.tokens.filter((other) => other !== own && other.actor && other.actor !== actor);
	// Frenzied, the nearest character of any side; else the nearest opponent (p344).
	const rage = actor.system.conditionEffects?.rage ?? "opponent";
	const allowed = rageTargets(others.map((other) => ({
		id: other.id,
		distance: distanceBetween(own.object ?? own, other.object ?? other),
		opponent: opposedSides(own.disposition, other.disposition),
		ignored: ragesPast(other.actor) || hiddenFrom(other.actor, actor)
	})), rage);
	const targetId = target.token?.document?.id ?? target.token?.id;
	if (!allowed || allowed.has(targetId)) return null;
	const nearest = others.filter((other) => allowed.has(other.id)).map((other) => other.name).join(", ");
	return { key: `spycraft.conditions.play.${rage === "character" ? "frenziedNearest" : "rageNearest"}`, data: { name, nearest } };
}

/**
 * Whether a character's conditions leave them no final attack this round (p344): nauseated, only 1 a round.
 * @param {Actor} actor
 * @param {string} action
 * @returns {{key: string, data: object}|null}
 */
export function finalAttackBlock(actor, action) {
	if (action !== "finalAttack") return null;
	const limit = actor.system.conditionEffects?.finalAttacks;
	const combatant = combatantOf(actor);
	if (!Number.isFinite(limit) || !combatant?.combat?.started || (combatant.system.finalAttacks ?? 0) < limit) return null;
	return { key: "spycraft.conditions.play.finalAttackSpent", data: { name: shownName(actor), count: limit } };
}

/* -------------------------------------------- */
/*  Taunted (p363; M142)                         */
/* -------------------------------------------- */

/**
 * The taunter a taunted character must attack, while they can still be attacked (p363): null when the status names
 * no one, or the taunter has dropped.
 * @param {Actor} actor
 * @returns {Actor|null}
 */
export function taunterOf(actor) {
	if (!actor?.statuses?.has("taunted")) return null;
	const source = statusFocus(actor, "taunted", "source");
	const taunter = source ? fromUuidSync(source) : null;
	return taunter && !TAUNTER_DROPS.some((id) => hasCondition(taunter, id)) ? taunter : null;
}

/**
 * A won Taunt: the loser must attack the taunter with their next available action (p363). One taunter at a time; the
 * latest takes the place of any before.
 * @param {Actor} target The loser.
 * @param {Actor} taunter
 */
export async function tauntBy(target, taunter) {
	if (target.statuses.has("taunted") && statusFocus(target, "taunted", "source") !== taunter.uuid) await removeStatuses(target, ["taunted"]);
	await addStatuses(target, ["taunted"], { flags: { source: taunter.uuid }, swap: false });
}

/**
 * What a taunted character's action breaks, if anything (p363): an attack on anyone but the taunter, or another kind of
 * action. A taunter who has dropped frees them.
 * @param {Actor} actor
 * @param {object} action
 * @param {boolean} action.attack It's an attack (or an attack action such as a maneuver).
 * @param {Actor|null} [action.target] Whom it's aimed at.
 * @returns {{problem: "tauntedTarget"|"tauntedAction", key: string, data: object}|null}
 */
export function tauntBlock(actor, { attack, target = null }) {
	const taunter = taunterOf(actor);
	if (!taunter) return null;
	const problem = tauntProblem({ attack, atTaunter: Boolean(target) && target.uuid === taunter.uuid });
	return problem ? { problem, key: `spycraft.conditions.play.${problem}`, data: { name: shownName(actor), taunter: shownName(taunter) } } : null;
}

/**
 * Hold a taunted character to their Taunt as an attack or maneuver begins (p363; M142): what it breaks is warned of,
 * and a player is stopped; the GC may go on, as for a character who physically can't.
 * @param {Actor} actor
 * @param {{attack: boolean, target?: Actor|null}} action As for tauntBlock.
 * @returns {boolean} Whether the action may go on.
 */
export function tauntAllows(actor, action) {
	const taunted = tauntBlock(actor, action);
	if (!taunted) return true;
	warn(taunted.key, taunted.data);
	return game.user.isGM;
}

/**
 * The first attack at the taunter answers the Taunt (p363): the status goes.
 * @param {Actor} actor
 * @param {Actor|null} target
 */
export async function answerTaunt(actor, target) {
	if (!actor?.statuses?.has("taunted") || !target || statusFocus(actor, "taunted", "source") !== target.uuid) return;
	await removeStatuses(actor, ["taunted"]);
}

/**
 * A taunter who drops frees everyone they taunted (p363). Active GM.
 * @param {ActiveEffect} effect
 */
async function freeTaunted(effect) {
	const taunter = effect.parent;
	if (!game.user.isActiveGM || !(taunter instanceof Actor) || !TAUNTER_DROPS.some((id) => effect.statuses.has(id))) return;
	for (const actor of actorsInPlay()) {
		if (actor.statuses?.has("taunted") && statusFocus(actor, "taunted", "source") === taunter.uuid) await removeStatuses(actor, ["taunted"]);
	}
}

/**
 * A combat's end ends every Taunt in it (p363). Active GM.
 * @param {Combat} combat
 */
async function endTaunts(combat) {
	if (!game.user.isActiveGM) return;
	for (const actor of new Set(combat.combatants.map((combatant) => combatant.actor).filter(Boolean))) {
		if (actor.statuses?.has("taunted")) await removeStatuses(actor, ["taunted"]);
	}
}

/* -------------------------------------------- */
/*  Compulsions (p343–344; M142)                 */
/* -------------------------------------------- */

/**
 * As a character's count ends, the GC is told what an enraged, frenzied or fixated condition had them do and they
 * didn't (p343–344): an attack (or a Run toward the nearest opponent), or a Standard Move toward the source. A note, not
 * a forced move. Active GM.
 * @param {Combatant} combatant
 */
export async function noteCompulsions(combatant) {
	const actor = combatant?.actor;
	if (!game.user.isActiveGM || !actor || !combatant.combat?.started) return;
	const system = combatant.system;
	const lines = [];
	const name = shownName(actor);
	if (hasCondition(actor, "enraged") && rageMissed({ attacked: system.attacked, moveKind: system.moveKind })) {
		lines.push(t(`spycraft.conditions.play.compulsion.${hasCondition(actor, "frenzied") ? "frenzied" : "enraged"}`, { name }));
	}
	if (hasCondition(actor, "fixated") && fixationMissed({ moveKind: system.moveKind, closer: closerToSource(actor, combatant) })) {
		lines.push(t("spycraft.conditions.play.compulsion.fixated", { name }));
	}
	for (const line of lines) await postNote(actor, line, { mode: "gm" });
}

/**
 * Whether a fixated character's move this round ended nearer the source of the fixation than it began, as the map
 * shows it; null when it can't tell.
 * @param {Actor} actor
 * @param {Combatant} combatant
 * @returns {boolean|null}
 */
function closerToSource(actor, combatant) {
	const source = statusFocus(actor, "fixated", "source");
	const { moveFrom: from, moveTo: to } = combatant.system;
	const sourceActor = source ? fromUuidSync(source) : null;
	const sourceToken = sourceActor ? actorToken(sourceActor) : null;
	if (!from || !to || !sourceToken || sourceToken.parent !== combatant.token?.parent) return null;
	const centre = tokenCenter(sourceToken);
	return Math.hypot(to.x - centre.x, to.y - centre.y) < Math.hypot(from.x - centre.x, from.y - centre.y);
}

/* -------------------------------------------- */
/*  Invisibility disturbed (p344; M142)          */
/* -------------------------------------------- */

/**
 * An invisible character moving more than 5 ft. through surroundings their passing disturbs (moderate or heavier rain
 * or snowfall, or deep snow) loses the condition (p344): the invisible status comes off, and they stay visible until
 * something makes them invisible again. Being hidden is a condition of its own, so it stays. The mover's client, in a
 * fight or not.
 * @param {TokenDocument} token
 * @param {object} move
 * @param {number} move.feet Feet moved.
 * @param {string[]} move.surfaces The surfaces it entered.
 * @returns {Promise<boolean>} Whether they lost it.
 */
export async function revealInvisible(token, { feet, surfaces }) {
	const actor = token?.actor;
	if (!actor?.isOwner || !actor.statuses.has("invisible")) return false;
	if (!invisibleRevealed({ feet, weather: sceneWeather(token.parent), surfaces })) return false;
	await removeStatuses(actor, ["invisible"]);
	await postNote(actor, t("spycraft.conditions.play.invisibleRevealed", { name: shownName(actor) }));
	return true;
}

/** Called during init. */
export function registerConditionPlay() {
	registerSceneEnd(async ({ actors }) => {
		// Rage, fixation and fear end with the scene (p343–344).
		const calmed = await endSceneConditions(actors);
		// One name takes "calms", two or more "calm" (B8's F-173 left this to B14).
		if (calmed.length) await postNote(null, t(calmed.length === 1 ? "spycraft.conditions.play.sceneEndsOne" : "spycraft.conditions.play.sceneEnds", { names: calmed.join(", ") }), { mode: "gm" });
		// So do the statuses that last a scene, such as a Cheap Shot's weakness (p357). An actor may be listed once per token.
		// One at a time: an unlinked token's actor holds its world actor's effects too, so side by side both would delete
		// the same effect, and the second fails. In turn, the second finds it gone.
		for (const actor of new Set(actors)) {
			const held = SCENE_END_STATUSES.filter((id) => actor.statuses?.has(id));
			if (held.length) await removeStatuses(actor, held);
		}
	}, { order: SCENE_END_ORDER.conditions });
	Hooks.on("createActiveEffect", (effect) => {
		offerCalming(effect).catch((error) => console.error(error));
		dropHeld(effect).catch((error) => console.error(error));
		startBuried(effect).catch((error) => console.error(error));
		freeTaunted(effect).catch((error) => console.error(error));
	});
	Hooks.on("deleteCombat", (combat) => endTaunts(combat).catch((error) => console.error(error)));
	Hooks.on("deleteActiveEffect", (effect) => {
		endBuried(effect).catch((error) => console.error(error));
		clearUnseen(effect).catch((error) => console.error(error));
	});
	Hooks.on("renderChatMessageHTML", activateCalming);
	Hooks.on("createChatMessage", watchCards);
	Hooks.on("updateChatMessage", watchCards);
	Hooks.on("preUpdateActor", markHurt);
	Hooks.on("updateActor", (actor, changes, options, userId) => endOnHurt(actor, changes, options, userId).catch((error) => console.error(error)));
	onClockTick(tickBuried);
	onRoundStart(hideInvisible);
	onRoundStart(countOutOfSight);
}
