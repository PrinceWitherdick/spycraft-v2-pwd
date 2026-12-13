import { SYSTEM_ID } from "../../system-id.js";

// ---------- Shared constants ----------

/** GM query that runs a conflict action for another user. */
export const QUERY = `${SYSTEM_ID}.conflict`;

/** The query that tells a side's other players which Strategy a teammate picked for it (F-055). */
export const SIDE_PICK_QUERY = `${SYSTEM_ID}.conflictSidePick`;

/** The steps of a round (p365), plus a paused round and a lasting seduction waiting for its next (p60, p379). */
export const STEPS = Object.freeze(["choose", "roll", "advantages", "prompts", "outside", "paused", "held"]);

/** Starting setup for each conflict type: the GC's choices and each type's running state. */
export const SETUP = Object.freeze({
	// Each side's altitude in feet, which gives Smash to a powered aircraft above the rest (p367).
	chase: { room: "open", ships: false, smash: { side: null, points: 0 }, altitude: { a: null, b: null } },
	brainwashing: { approach: "mental" },
	// `terminal`: Internal Access from one of the system's own terminals, at its Power Rating less 2 (p374; M159).
	hacking: { access: "external", security: 5, priorBackDoor: null, backDoor: null, silhouettes: 0, accessPoint: null, terminal: false },
	// Where a Transfer has posted the infiltrator: only at the HQ may a Showdown be with the mastermind (p380–381; M123).
	infiltration: { approach: "low", contactMinutes: 0, posting: "site" },
	interrogation: {
		// Incentives stack, as ticks by key (Table 6.11, p383; M124).
		force: "mental", risk: "moderate", repeat: false, situation: "imprisoned", hope: "none", duress: "none", incentives: {},
		// The money offered, which sets the doublings by the Prey's bribe minimum, and what's been paid (Table 6.11 ††; M159).
		moneyDoublings: 0, moneyOffer: null, moneyShort: false, moneyPaid: 0, clues: 0
	},
	manhunt: { radius: "city", authority: "littleKnown", notoriety: "interesting", publicity: 0, modifiers: {}, clues: 0, fakeOuts: 0 },
	seduction: {}
});

/** A manhunt's Prey-actions rows cover the last 24 hours, so they clear each round (Table 6.14). */
export const DAILY_MODIFIERS = Object.freeze([
	"publicTransport", "traceableCalls", "traceableId", "medical", "spentThousands", "spentTensOfThousands", "spentFiftyThousandsPlus", "traveled"
]);

/** A manhunt's Chase gives the Predator 2 dice for the chase's checks alone (p387). */
export const CHASE_RESERVE = 2;

/** The prompt id a helper's cooperative check is linked by. */
export const helpId = (uuid) => `help:${uuid}`;
