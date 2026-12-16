/**
 * Dramatic Conflicts (Chapter 6): the conflicts in play, kept in a world
 * setting by the active GM; each side's secret Strategy; the round's
 * opposed check, rolled as ordinary check cards linked to the conflict,
 * with any helpers' cooperative checks; and the Advantages the winner
 * chooses (module/rules/conflicts.js, module/rules/conflict-play.js).
 *
 * Everything that changes a conflict runs on the active GM's client. Other
 * users ask through the `conflict` query, which checks they control the
 * side they act for. A Strategy picked but not yet revealed lives only in
 * the GM's own client setting, so no player can read it early (p365).
 *
 * A chase chain or a manhunt with several hunters is one conflict made of
 * pairs (p366, p385): each pair is a conflict of its own, sharing a `group`,
 * and the GM runs each step for all of them at once, in the book's order.
 * What an Advantage or ending does to items, dispositions, notes and Sites
 * waits in the conflict's `changes` until the GM applies it.
 *
 * The code is split by topic in module/actions/conflict/; this module re-exports what the rest of the system
 * uses from it.
 */

// Each family of actions adds its own to HANDLERS (conflict/handlers.js).
import "./conflict/actions-check.js";
import "./conflict/actions-advantages.js";
import "./conflict/actions-next.js";
import "./conflict/actions-endings.js";
import "./conflict/actions-closing.js";
import "./conflict/actions-cards.js";
import "./conflict/actions-fleet.js";
import "./conflict/actions-table.js";
import "./conflict/actions-undo.js";

export { STEPS } from "./conflict/constants.js";
export {
	activeConflicts,
	activePairs,
	allConflicts,
	bribeFloor,
	moveConflict,
	canTwist,
	conflictList,
	controlsSide,
	featMoveProblem,
	flatBonus,
	getConflict,
	groupPairs,
	heldIceMan,
	holdsIceMan,
	rememberPick,
	rememberedPick,
	sideCheck,
	sideFacts,
	sideAdvantages,
	sideHelpers,
	sideModifiers,
	sideRoller,
	sideStrategies,
	sidesToCall
} from "./conflict/reading.js";
export { helperRolls, promptStatus, readRoll, rollForHelper, rollForPrompt, rollForSide } from "./conflict/rolls.js";
export { advantageEntry, commandsLeft, conflictAction, durationLabel, refundCommand, secondGcRefused, sideName, spendCommand } from "./conflict/run.js";
export { buildConflict, suggestedLead } from "./conflict/setup.js";
export { undoFor } from "./conflict/undo.js";
export { recordLine } from "./conflict/endings.js";
export { chaseMotion, chaseOperators, chasePilotOf, chasePilotRound, chaseRange, chaseVehicles, chasingVehicles } from "./conflict/chases.js";
export { leaveChases } from "./conflict/actions-fleet.js";
export { registerConflicts, startConflict } from "./conflict/register.js";
export { clearEndedConflicts, endRunningConflicts } from "./conflict/endings.js";
export { AUTO_HOOK, autoCountdown, missingHelpers, rollsTied, stopAuto } from "./conflict/actions-table.js";
export { endingMoves } from "./conflict/actions-closing.js";
