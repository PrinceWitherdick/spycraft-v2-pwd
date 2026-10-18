/**
 * Lengths of time the rules count in, as seconds of the game clock.
 */

/** Seconds in each unit an onset, effect or duration is timed in; a round is 6 seconds (p314). */
export const TIME_UNITS = Object.freeze({
	round: 6, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2592000, year: 31536000
});
