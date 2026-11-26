import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { moveKind } from "../rules/areas.js";
import { MOVEMENT_STATUSES, afterMovementAction, exerted, squaresMoved } from "../rules/bleeding.js";
import { movementBlock } from "../rules/conditions.js";
import { FLUID_EVENTS } from "../rules/initiative.js";
import { balanceChecks, runPath, runProblem, runTurnsAllowed } from "../rules/running.js";
import {
	SURFACES, adjacencyStop, betweenOpponents, blendedSpeed, flightManeuver, flightTurns, gadgetFlightTurns, movementAction, standardReachFor, stopsAdjacent,
	terrainPenalties, surfaceRoll, terrainSpeedBonus, walkedSquares, withdrawStartClear
} from "../rules/movement.js";
import { GADGET_FLIGHT } from "../rules/gadgets.js";
import { spendTumble, tumbleFeetLeft } from "./body-outcomes.js";
import { combatantOf, fluidUpdate } from "./initiative.js";
import { tokenCenter } from "./area.js";
import { hiddenFrom } from "./conditions.js";
import { revealInvisible } from "./condition-play.js";
import { currentStance } from "./feat-rules.js";
import { isGrappling } from "./grapple.js";
import { moveSurfaces, readsMap, terrainAtPoint } from "./map-reading.js";
import { speedInSight } from "./senses.js";
import { forcedMove } from "./token-moves.js";
import { bonusSteps, stanceMoveBlock } from "../rules/style-moves.js";
import { bonusStepFeet, stanceAction, standUpMoves } from "../rules/close-combat.js";
import { ACTIONS } from "../rules/combat.js";
import { incidentalRefund } from "../rules/readiness.js";
import { stepPinned } from "./close-combat.js";
import { dial, tick } from "./dials.js";
import { dialVerdict, offTurnFree } from "../rules/dials.js";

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
 * config, nor a move the system made, such as a drunk's stagger (p343) or a grapple's (p359), which doesn't count as
 * their movement.
 * @param {object} movement The TokenMovementOperation.
 * @param {object} [operation] The update's options.
 * @returns {boolean}
 */
export const characterMoved = (movement, operation) => !IGNORED_METHODS.includes(movement?.method) && !forcedMove(operation);

/**
 * The squares a token's move's waypoints stand in, its starting one first: the waypoints it has passed and, before
 * it's made, those still pending. walkedSquares fills in the squares between them, the path the move walks through;
 * the legs between them are what a Run's straight line is read from (module/rules/running.js). Square grids only.
 * @param {TokenDocument} token
 * @param {object} movement The TokenMovementOperation.
 * @param {object} [options]
 * @param {boolean} [options.pending=false] Take in the waypoints still to come.
 * @returns {{x: number, y: number}[]|null}
 */
function moveSquares(token, movement, { pending = false } = {}) {
	const grid = token.parent?.grid;
	if (!grid || grid.type !== CONST.GRID_TYPES.SQUARE) return null;
	const waypoints = [movement.origin ?? token, ...(movement.passed?.waypoints ?? []), ...(pending ? movement.pending?.waypoints ?? [] : [])];
	return waypoints.filter(Boolean).map((point) => ({ x: Math.floor(point.x / grid.size), y: Math.floor(point.y / grid.size) }));
}

/**
 * The round's path once a move's legs are added (module/rules/running.js runPath), from what the combatant holds.
 * @param {Combatant} combatant
 * @param {{x: number, y: number}[]} squares The move's waypoints as squares (moveSquares).
 * @returns {ReturnType<typeof runPath>}
 */
const roundRunPath = (combatant, squares) => runPath(squares, {
	heading: combatant.system.runHeading, turns: combatant.system.runTurns, sharp: combatant.system.runSharp
});

/**
 * A combatant's fields as update paths.
 * @param {object} fields
 * @returns {object}
 */
const systemPaths = (fields) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [`system.${key}`, value]));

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
 * Whether a combatant's move now is free of the round's movement (offTurnFree; M156).
 * @param {Combatant} combatant
 * @returns {boolean}
 */
const freeMove = (combatant) => offTurnFree({
	free: tick("offTurnFree"), started: Boolean(combatant?.combat?.started), ownTurn: combatant?.combat?.combatant?.id === combatant?.id
});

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
	// Special surfaces use more Speed than the distance walked (Table 5.3, p327).
	const squares = combatant || token.actor?.statuses?.has("invisible") ? moveSquares(token, movement) : null;
	const walked = squares && walkedSquares(squares);
	const surfaces = squares ? moveSurfaces(token, walked) : null;
	// An invisible character moving through rain, snowfall or deep snow loses the condition, in a fight or not (p344; M142).
	await revealInvisible(token, { feet: Math.round(movement.passed?.distance ?? 0), surfaces: surfaces?.surfaces ?? [] });
	if (!combatant) return;
	// With "off-turn moves are free" ticked, a move off the character's own turn isn't the round's movement (M156).
	if (freeMove(combatant)) return;
	const covered = Math.max(0, Math.round((movement.passed?.distance ?? 0) + (surfaces?.extra ?? 0)));
	// A successful Tumble's feet are its own half action's, not the round's movement (p111).
	const tumbled = Math.min(covered, tumbleFeetLeft(token.actor, combatant.combat));
	if (tumbled) await spendTumble(token.actor, tumbled);
	const feet = covered - tumbled;
	// A move is the round's latest action until another is taken, for an invisible character (p344).
	const update = feet ? { "system.travelled": combatant.system.travelled + feet, ...(combatant.system.movedLast ? {} : { "system.movedLast": true }) } : {};
	// The round's path, which a Run must keep straight (p361) or turn only as Combat Mobility allows (p174).
	if (squares) {
		const run = roundRunPath(combatant, squares);
		const heading = combatant.system.runHeading;
		if (run.heading && !(heading && heading.x === run.heading.x && heading.y === run.heading.y)) update["system.runHeading"] = run.heading;
		if (run.turns !== combatant.system.runTurns) update["system.runTurns"] = run.turns;
		if (run.sharp !== combatant.system.runSharp) update["system.runSharp"] = run.sharp;
	}
	// Flight (p449): anything but straight, level flight costs 1 subdual as the round ends, and a turn sharper than 45°
	// per 15 ft. is warned of.
	const flight = flightPath(token, movement);
	// A Flight Mechanism flies on its own terms (p281): a turn past 45° takes a Tumble check, and none passes 90°.
	if (flight && token.actor?.system?.featEffects?.gadgetFlight) await noteGadgetTurns(token, flight);
	else if (flight) {
		const { level, straight } = flightManeuver(flight);
		if (!(level && straight) && !combatant.system.flightManeuver) update["system.flightManeuver"] = true;
		if (!flightTurns(flight).ok) await noteFlightTurn(token);
	}
	// What the round's movement amounts to now (p327–328, p361): charge the half actions it adds, and a Run leaves
	// the runner flat-footed unless a feat says otherwise (Mobile Defense, p177).
	const [travelled, speed] = [combatant.system.travelled + feet, moveSpeed(token, walked)];
	const moved = moveFor(token, combatant, travelled, {
		speed, from: combatant.system.moveFrom ?? tokenCenter(token, movement.origin ?? token)
	});
	if (moved.halves > combatant.system.movedHalves) {
		update["system.movedHalves"] = moved.halves;
		update["system.spent"] = combatant.system.spent + moved.halves - combatant.system.movedHalves;
		// An Incidental action taken before this movement goes free now (p354; M150).
		Object.assign(update, systemPaths(incidentalRefund({ ...combatant.system, spent: update["system.spent"] })));
	}
	// Half or full action moves, and where they began and ended, for an explosion's saves (p338).
	const kind = moveKind(moved.action);
	if (kind !== combatant.system.moveKind) update["system.moveKind"] = kind;
	if (feet && token.parent?.grid) {
		if (!combatant.system.moveFrom) update["system.moveFrom"] = tokenCenter(token, movement.origin ?? token);
		update["system.moveTo"] = tokenCenter(token, movement.destination ?? token);
	}
	// Each move a surface slows costs −2 Initiative, up to one for each movement action the round takes (Table 5.2, p326).
	// A later move on plain ground may still add a movement action that lets an earlier slowed move count.
	const slowedMoves = combatant.system.slowedMoves + (surfaces?.slowed ? 1 : 0);
	if (slowedMoves) {
		if (surfaces?.slowed) update["system.slowedMoves"] = slowedMoves;
		const penalty = { event: "terrain", value: FLUID_EVENTS.terrain.value, label: t("spycraft.mapReading.slowedLabel") };
		Object.assign(update, fluidUpdate(combatant, "surfaces", Array.from({ length: terrainPenalties(slowedMoves, moved.action) }, () => penalty)) ?? {});
	}
	if (surfaces?.effects.length) {
		await noteSurfaces(token, surfaces.effects, { feet: travelled, speed });
	}
	if (moved.action === "run" && !runnerKeepsFooting(token.actor)) {
		const { addStatus } = await import("./conditions.js");
		await addStatus(token.actor, "flatFooted");
	}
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
 * A flier's move, in feet, when it flies (p449): a character with a flying Speed whose move flies or is off the ground.
 * Null otherwise, or when the GC doesn't let the system read flight from the map.
 * @param {TokenDocument} token
 * @param {object} movement The TokenMovementOperation.
 * @returns {{x: number, y: number, elevation: number}[]|null} The waypoints passed, the start first.
 */
function flightPath(token, movement) {
	const grid = token.parent?.grid;
	if (!grid || !(token.actor?.system?.flightSpeed > 0) || !readsMap("flight")) return null;
	const waypoints = [movement.origin ?? token, ...(movement.passed?.waypoints ?? [])].filter(Boolean);
	if (!waypoints.some((point) => point.action === "fly" || (point.elevation ?? 0) > 0)) return null;
	const feet = grid.distance / grid.size;
	return waypoints.map((point) => ({ x: point.x * feet, y: point.y * feet, elevation: point.elevation ?? 0 }));
}

/**
 * Warn of a turn sharper than flight allows (p449), and tell the GC when a player made it. It's a warning only.
 * @param {TokenDocument} token
 */
async function noteFlightTurn(token) {
	const text = t("spycraft.npc.flightTurn", { name: token.name });
	ui.notifications.warn(text);
	if (!game.user.isGM) await postNote(token.actor, text, { whisper: game.users.filter((user) => user.isGM).map((user) => user.id) });
}

/**
 * A Flight Mechanism's turns (p281): a turn past 90° isn't allowed, and each past 45° needs a successful
 * Acrobatics/Tumble check (DC 25), which the Flight Mechanism's Turn sharply button rolls (module/actions/gadgets.js).
 * Both are warnings, told to the GC when a player made the move.
 * @param {TokenDocument} token
 * @param {{x: number, y: number}[]} flight The move's waypoints, in feet.
 */
async function noteGadgetTurns(token, flight) {
	const { sharp, tooSharp } = gadgetFlightTurns(flight, GADGET_FLIGHT);
	if (!sharp && !tooSharp) return;
	const text = tooSharp
		? t("spycraft.gadgets.flight.tooSharp", { name: token.name, most: GADGET_FLIGHT.maxTurn })
		: t("spycraft.gadgets.flight.sharp", { name: token.name, count: sharp, dc: GADGET_FLIGHT.dc, turn: GADGET_FLIGHT.sharpTurn });
	ui.notifications.warn(text);
	await postNote(token.actor, text, game.user.isGM ? {} : { whisper: [game.user.id, ...game.users.filter((user) => user.isGM).map((user) => user.id)] });
}

/**
 * Tell the mover and the GC what the special surfaces a move crossed call for (Table 5.3, p327): razor wire's Reflex
 * save, an Acrobatics/Balance or Athletics/Climb check, a small window's Acrobatics/Tumble check, or a ladder or stairs
 * climbed as diagonal movement. The Balance and Climb checks open from the note's buttons (M142).
 * A precarious surface crossed faster than half the Speed takes two Balance checks, or one with Equilibrium Basics
 * (p108, p196).
 * @param {TokenDocument} token
 * @param {string[]} surfaces SURFACES keys with an effect.
 * @param {{feet: number, speed: number}} pace The round's movement in feet, and the Speed it went at.
 */
async function noteSurfaces(token, surfaces, { feet, speed }) {
	const once = Boolean(token.actor?.system.featEffects?.balanceOnce);
	// Over half the Speed (balanceChecks' two), the note says how many checks the pace takes.
	const balance = balanceChecks({ feet, speed }) === 2 ? `spycraft.running.${once ? "balanceOnce" : "balanceTwice"}` : null;
	const text = surfaces.map((key) => {
		const effect = SURFACES[key].effect;
		const path = effect === "balance" && balance ? balance : `spycraft.mapReading.surfaceEffects.${effect}`;
		return t(path, { name: token.name, surface: t(`spycraft.mapReading.surfaces.${key}`) });
	}).join(" ");
	const whisper = [...new Set([game.user.id, ...game.users.filter((user) => user.isGM).map((user) => user.id)])];
	// The checks the GC would call for (ice, knee-deep water, a high step) open from the note's buttons (M142).
	const checks = surfaces.map((key) => ({ surface: key, roll: surfaceRoll(key) })).filter(({ roll }) => roll?.kind === "check")
		.map(({ surface, roll }) => ({ surface, skill: roll.skill, check: roll.check }));
	const flags = checks.length && token.actor ? { [SURFACE_CHECK_FLAG]: { actor: token.actor.uuid, checks } } : undefined;
	await postNote(token.actor, text, { whisper, ...(flags ? { flags } : {}) });
	await rollSurfaces(token, surfaces);
}

/** Note flag: the checks a move's surfaces call for, each opened by a button (Table 5.3, p327; M142). */
const SURFACE_CHECK_FLAG = "surfaceChecks";

/**
 * A surface note's buttons, for the mover's owners: each opens the check the surface calls for, its DC and outcomes
 * the check's own (p106, p113).
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateSurfaceChecks(message, html) {
	const state = flagState(message, SURFACE_CHECK_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor?.isOwner || !state.checks?.length) return;
	const checks = [...new Map(state.checks.map((entry) => [`${entry.skill}.${entry.check}`, entry])).values()];
	appendControls(html, checks.map((entry) => ({
		action: `${entry.skill}.${entry.check}`, icon: "fa-solid fa-dice-d20",
		label: t("spycraft.mapReading.surfaceCheck", { check: t(`spycraft.checks.${entry.check}`), surface: t(`spycraft.mapReading.surfaces.${entry.surface}`) })
	})), "surfaceCheck", async (button) => {
		const entry = checks.find((each) => `${each.skill}.${each.check}` === button.dataset.surfaceCheck);
		const roller = fromUuidSync(state.actor);
		if (!entry || !roller) return warn("spycraft.check.gone");
		const { rollSkillCheck } = await import("./check.js");
		return rollSkillCheck(roller, entry.skill, { check: entry.check, fresh: true });
	});
}

/**
 * Roll what razor wire and windows call for (Table 5.3, p327; surfaceRoll): the Reflex save against razor wire's 1d6
 * lethal, and a window's free Tumble check at DC 15, whose card's Apply gives back 5 ft. of a small window's Speed or
 * deals a closed window's 1d2 lethal (module/actions/body-outcomes.js applyWindow). The mover's client.
 * @param {TokenDocument} token
 * @param {string[]} surfaces SURFACES keys with an effect.
 */
async function rollSurfaces(token, surfaces) {
	const actor = token.actor;
	if (!actor?.isOwner) return;
	for (const key of surfaces) {
		const roll = surfaceRoll(key);
		// A Balance or Climb check is opened from the note's button, at the DC its table gives (activateSurfaceChecks).
		if (!roll || roll.kind === "check") continue;
		const reason = t(`spycraft.mapReading.surfaces.${key}`);
		if (roll.kind === "save") {
			const { rollSave } = await import("./save.js");
			await rollSave(actor, roll.save, { dc: roll.dc, reason, consequence: { type: "surfaceHarm", harm: roll.harm, reason } });
			continue;
		}
		const { rollQuickCheck } = await import("./check.js");
		await rollQuickCheck(actor, {
			skill: "acrobatics", check: "tumble", attribute: "dex", dc: roll.dc, reason,
			extra: { apply: { kind: "window", by: "owner", patient: { uuid: actor.uuid, name: actor.name }, surface: key, refund: roll.refund, harm: roll.harm } }
		});
	}
}

/**
 * Stop a player moving a token their character's conditions won't let move
 * (p342–344): not at all while held, pinned, bound, buried, paralyzed,
 * sprawled or unable to act, nor while holding someone in a grapple, whose only
 * action is the grapple check (p359); only the bonus 5-ft. step while prone;
 * and no Run while fatigued, exhausted or entangled. The GC may move anyone.
 * @param {TokenDocument} token
 * @param {object} movement The pending TokenMovementOperation.
 * @param {object} [operation] The update's options.
 * @returns {boolean|void} False to stop the move.
 */
function onPreMoveToken(token, movement, operation) {
	if (!characterMoved(movement, operation)) return;
	const waypoints = [...(movement.passed?.waypoints ?? []), ...(movement.pending?.waypoints ?? [])];
	const burrowing = waypoints.some((waypoint) => waypoint.action === "burrow");
	// The GC is only ever told about a burrow, so any other move of theirs needs no combat lookup.
	if (game.user.isGM && !burrowing) return;
	const combatant = combatantOf(token.actor);
	if (!combatant?.combat?.started) return;
	// The movement dial (M156): at off a player's moves aren't checked, at warn they're told and not stopped.
	const level = game.user.isGM ? "enforce" : dial("movement");
	if (level === "off") return;
	const stops = dialVerdict(level, true) === "refuse";
	// Burrowing (p448): only with the quality, and never as a Run. The GC is told, not stopped.
	const burrow = burrowing ? burrowLimit(token, combatant, movement) : null;
	if (burrow) {
		ui.notifications.warn(t(`spycraft.combat.cantMove.${burrow}`, { name: token.name }));
		if (!game.user.isGM && stops) return false;
	}
	if (game.user.isGM) return;
	// A free move off the character's turn is held only by their conditions, as if it were the round's first (M156).
	const free = freeMove(combatant);
	const squares = moveSquares(token, movement, { pending: true });
	const path = squares && walkedSquares(squares);
	const feet = (movement.passed?.distance ?? 0) + (movement.pending?.distance ?? 0) + (moveSurfaces(token, path)?.extra ?? 0);
	const speed = moveSpeed(token, path);
	const reason = movementBlock(token.actor.system.conditionEffects, {
		feet, movedFeet: free ? 0 : combatant.system.travelled, speed, step: token.parent?.grid?.distance ?? 5,
		grappling: isGrappling(token.actor)
	}) ?? (free ? null : moveLimit(token, combatant, { path, squares }, feet, speed));
	if (!reason) return;
	ui.notifications.warn(t(`spycraft.combat.cantMove.${reason}`, { name: token.name }));
	if (stops) return false;
}

/**
 * Why a move made burrowing can't be (p448): the mover lacks the burrow quality, or the round's movement comes to a
 * Run, which a burrowing animal can't take. Only called for a move with a burrow waypoint.
 * @param {TokenDocument} token
 * @param {Combatant} combatant
 * @param {object} movement The TokenMovementOperation.
 * @returns {"noBurrow"|"burrowRun"|null} A key under spycraft.combat.cantMove.
 */
function burrowLimit(token, combatant, movement) {
	if (!token.actor?.system?.burrow) return "noBurrow";
	const feet = (movement.passed?.distance ?? 0) + (movement.pending?.distance ?? 0);
	const { action } = moveFor(token, combatant, combatant.system.travelled + feet);
	return action === "run" || action === "over" ? "burrowRun" : null;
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
	if (combatant && change === "lost" && ["prone", "sprawled", "crouched"].some((id) => effect.statuses.has(id))
		&& !effect.parent.system.featEffects?.standUpFooting) {
		const { addStatus } = await import("./conditions.js");
		await addStatus(effect.parent, "flatFooted");
	}
	// Only on the character's own turn: a GC changing someone's stance off their turn charges nothing.
	if (!combatant || combatant.combat.combatant?.id !== combatant.id) return;
	// Rolling Basics' Stand Up is a free action, not a move (p189).
	if (change === "lost" && !standUpMoves(effect.statuses, Boolean(effect.parent.system.featEffects?.standUpFree))) return;
	// Crouch, Drop Prone and Stand Up are each a half action (p355, p358, p362; M150), and a movement action for bleeding.
	const action = stanceAction(change, effect.statuses);
	const { actionUpdate } = await import("./combat-actions.js");
	const update = { ...(action ? actionUpdate(combatant, ACTIONS[action].time) : {}) };
	// A movement action: an Incidental action taken before it goes free (p354; M150).
	if (action) Object.assign(update, systemPaths(incidentalRefund({ ...combatant.system, spent: update["system.spent"] ?? combatant.system.spent })));
	if (!combatantExerted(combatant)) update["system.moved"] = afterMovementAction(combatant.system.moved);
	if (!foundry.utils.isEmpty(update)) await combatant.update(update);
}

/**
 * The movement action a combatant's round of movement amounts to.
 * @param {TokenDocument} token
 * @param {Combatant} combatant
 * @param {number} feet The round's movement in all.
 * @param {object} [known] What the caller has worked out already.
 * @param {object|null} [known.stance] The character's stance (currentStance).
 * @param {number} [known.speed] The token's Speed (moveSpeed).
 * @param {{x: number, y: number}|null} [known.from] Where the round's movement began (the combatant's moveFrom).
 * @returns {ReturnType<typeof movementAction>}
 */
function moveFor(token, combatant, feet, known = {}) {
	return movementAction({ ...roundPace(token, combatant, known), feet });
}

/**
 * What a combatant's round of movement goes at: movementAction's input without the feet, for moveFor, the turn panel
 * and the drag ruler (M153).
 * @param {TokenDocument} token
 * @param {Combatant} combatant
 * @param {object} [known] As for moveFor.
 * @returns {{speed: number, step: number, fullArmor: boolean, withdrawing: boolean, runScale: number, standardReach: number}}
 */
export function roundPace(token, combatant, { stance = currentStance(token.actor), speed = moveSpeed(token), from = combatant.system.moveFrom ?? null } = {}) {
	const actor = token.actor;
	return {
		// Coiled Stance gives a second bonus 5-ft. step each round (p187); an opponent's Closed Stance in the square the
		// round's movement began in gives none (p186).
		speed, step: bonusStepFeet({ grid: token.parent?.grid?.distance ?? 5, steps: bonusSteps(stance), pinned: stepPinned(token, from) }),
		fullArmor: actor.system.combat?.armorType === "F", withdrawing: Boolean(combatant.system.withdrawing),
		runScale: actor.system.featEffects?.runScale ?? 1,
		// Combat Mobility's Standard Move under Total Defense reaches twice the Speed (p174).
		standardReach: standardReachFor(actor.system.featEffects, actor.statuses)
	};
}

/**
 * The Speed a token moves at: its character's, and Silent Rush's 10 ft. more in a terrain one of their Terrain feats
 * covers (p46), where the GC lets the map say the terrain. The bonus holds only while moving through such terrain, so
 * each square the move enters counts at the Speed there (blendedSpeed); off a square grid, the terrain where the
 * token stands. An opponent's Containment Supremacy halves it, rounded up to 5 ft., while they see the token with a
 * 2-to-1 advantage (p176; module/actions/senses.js).
 * @param {TokenDocument} token
 * @param {{x: number, y: number}[]|null} [path] The squares the move walks through, its start first (walkedSquares of moveSquares).
 * @returns {number}
 */
function moveSpeed(token, path = null) {
	const actor = token.actor;
	const effects = actor?.system.featEffects ?? {};
	const speed = actor?.system.speed ?? 0;
	if (!effects.terrainSpeed || !token.parent || !readsMap("terrain")) return speedInSight(token, speed);
	const size = token.parent.grid?.size;
	const entered = path?.length > 1 ? path.slice(1) : path ?? [];
	const points = entered.length && size
		? entered.map((square) => ({ x: (square.x + (token.width ?? 1) / 2) * size, y: (square.y + (token.height ?? 1) / 2) * size }))
		: [tokenCenter(token)];
	return speedInSight(token, blendedSpeed(speed, points.map((point) => terrainSpeedBonus(effects, terrainAtPoint(token.parent, point)))));
}

/**
 * Whether a feat keeps a runner from becoming flat-footed (Mobile Defense, p177).
 * @param {Actor} actor
 * @returns {boolean}
 */
const runnerKeepsFooting = (actor) => Boolean(actor.system.featEffects?.runFooting);

/**
 * Why a player's move goes too far: past a Run's reach (p361), off a Run's straight line (p361) or past the turns
 * Combat Mobility allows it (p174), or on past an opponent able to act, beside whom a character must stop and may then
 * only take the bonus step or Withdraw (p328). Anyone may move through the squares around a grapple (p359), so those in
 * one stop no one. The straight line and opponents are read on square grids only.
 * @param {TokenDocument} token
 * @param {Combatant} combatant
 * @param {object} move
 * @param {{x: number, y: number}[]|null} move.path The squares the move walks through (walkedSquares of moveSquares), null off a square grid.
 * @param {{x: number, y: number}[]|null} move.squares The squares its waypoints stand in (moveSquares).
 * @param {number} feet
 * @param {number} speed The token's Speed (moveSpeed).
 * @returns {string|null} A key under spycraft.combat.cantMove, or null.
 */
function moveLimit(token, combatant, { path, squares }, feet, speed) {
	// A successful Tumble's feet this round are the Tumble's own half action, and pass through occupied squares and
	// beside enemies without stopping (p111; module/actions/body-outcomes.js).
	const tumble = tumbleFeetLeft(token.actor, combatant.combat);
	const total = combatant.system.travelled + Math.max(0, feet - tumble);
	const stance = currentStance(token.actor);
	const { action } = moveFor(token, combatant, total, { stance, speed });
	if (action === "over") return "tooFar";
	// A stance may hold its holder to so many feet a round (Side Stance's 20 ft., Forward Stance's bonus step, p180, p189),
	// or rule out a Run (Guard Stance, Open Stance, p190–191).
	const stanceBlock = stanceMoveBlock(stance, { feet: total, action });
	if (stanceBlock) return stanceBlock;
	// Total Defense takes in 1 Standard Move and no more (p363), as far as Combat Mobility lets it reach (p174).
	if (token.actor.statuses?.has("totalDefense") && !["none", "step", "standardMove"].includes(action)) return "totalDefense";
	if (!path) return null;
	// Once the round's movement is a Run, all of it keeps one straight line, or turns as Combat Mobility allows.
	if (action === "run") {
		const turned = runProblem(roundRunPath(combatant, squares), runTurnsAllowed(token.actor.system.featEffects));
		if (turned) return turned;
	}
	// Equilibrium Supremacy passes beside and through opponents (p196), and so does a tumble while its feet last (p111).
	if (token.actor.system.featEffects?.passOpponents || (tumble > 0 && feet <= tumble)) return null;
	const opponents = stoppingSquares(token);
	// A Withdraw's first 5 ft. may not stay beside an opponent, or its first 10 ft. when it starts between two (p363).
	// Only the move the Withdraw's movement starts with is read: later moves have left the start behind.
	if (combatant.system.withdrawing && !combatant.system.travelled
		&& !withdrawStartClear(path, opponents, betweenOpponents(path[0], opponents))) return "withdrawStart";
	// A feat may let a Standard Move leave the opponents beside its start (Combat Mobility, p174).
	const moveAway = Boolean(token.actor.system.featEffects?.moveAway)
		&& ["step", "standardMove"].includes(action);
	// An opponent in Closed Stance in the mover's square leaves them no bonus step, so beside it only a Withdraw (p186,
	// p328), or Combat Mobility's Standard Move away. A boxer who can't stop the mover (flat-footed, stunned and so on)
	// bars only the bonus step.
	if (!combatant.system.withdrawing && !moveAway && stepPinned(token, null, opponents)) return "closedStance";
	const { stop, pinned } = adjacencyStop({ path, opponents, withdrawing: Boolean(combatant.system.withdrawing), moveAway });
	if (pinned) return "adjacent";
	return stop === null ? null : "mustStop";
}

/**
 * Every square filled by an opponent who stops a character moving beside them (p328): not a neutral token, nor one
 * harmless to the mover, nor one in a grapple (p359). A token larger than a square fills each of its squares.
 * @param {TokenDocument} token The mover's.
 * @returns {{x: number, y: number}[]}
 */
export function stoppingSquares(token) {
	const grid = token.parent.grid;
	const square = (point) => ({ x: Math.floor(point.x / grid.size), y: Math.floor(point.y / grid.size) });
	const side = token.disposition;
	return token.parent.tokens.filter((other) => other !== token && other.actor && other.disposition !== side
		&& other.disposition !== CONST.TOKEN_DISPOSITIONS.NEUTRAL
		&& stopsAdjacent(other.actor, { grappling: isGrappling(other.actor), hidden: hiddenFrom(other.actor, token.actor) }))
		.flatMap((other) => {
			const corner = square(other);
			const across = Math.max(1, Math.round(other.width));
			const down = Math.max(1, Math.round(other.height));
			return Array.from({ length: across * down }, (_, index) => ({ x: corner.x + (index % across), y: corner.y + Math.floor(index / across) }));
		});
}

/** Called during init. */
export function registerExertion() {
	Hooks.on("preMoveToken", onPreMoveToken);
	Hooks.on("moveToken", onMoveToken);
	Hooks.on("renderChatMessageHTML", activateSurfaceChecks);
	Hooks.on("createActiveEffect", (effect, _options, userId) => onStatusChange(effect, userId, "gained"));
	Hooks.on("deleteActiveEffect", (effect, _options, userId) => onStatusChange(effect, userId, "lost"));
}
