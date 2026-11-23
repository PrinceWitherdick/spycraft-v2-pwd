/**
 * M82: recordings, taps and listening gear. What a recording device keeps, how an Examine Media check on it goes, who
 * hears a tap on the line, and what a fiberscope does to the range of a look. Pure functions with no Foundry globals.
 * Page numbers are PDF page indexes (printed page + 2).
 *
 * The items' own rules mark them with "item" effects (module/rules/feat-rules.js EFFECTS):
 * - `records` ({grade, media}): a recording device (the cameras and tape recorders, p288). Its Search/Perception check
 *   makes a recording of Table 2.17's grade ("professional", "commercial" or "consumer") and media ("still", "video"
 *   or "audio"). The device's own Cap column adds to that check's result cap.
 * - `voiceMask`: a voice modulator, which masks its user's voice until 3 clues unmask it (p280).
 * - `mediaSafe` ({user}): a Media-safe Mechanism; with `user`, recording checks of its user take −10 to their result
 *   cap (p230–231, p282).
 * - `tapLine` ({dc, setUpMinutes}): a tap on a phone line; each minute of a call, each caller's Notice/Awareness check
 *   to hear it click is made at the DC (p280). The cellular interceptor's `dc` is null: it can't be heard; its
 *   `setUpMinutes` are the 10 it takes to set up (p279; M145).
 * - `tapDetector` (a number): a tap detector on a caller's phone lowers that DC by it (p280).
 * - `tempestTap`: a TEMPEST interceptor, which shows one computer's screen after an Electronics check (p280; M145).
 * - `laserListen`: a laser microphone, which moves the user's hearing to a surface it's aimed at (p279; M145).
 * The two that take objects do so because a rule's string value is read as a formula. A check effect,
 * `visualIncrement`, sets the visual range increment while its box is ticked (the fiberscope's 5 ft., p288).
 */

import { DC_TABLES } from "./dc-tables.js";

/** The grades of recording gear, as Table 2.17 rows them (p113). */
export const RECORDING_GRADES = Object.freeze(["professional", "commercial", "consumer"]);

/** What a recording holds: pictures, video with its sound, or sound alone (p288). */
export const MEDIA_KINDS = Object.freeze(["still", "video", "audio"]);

/** A Media-safe Mechanism's change to the result cap of recording checks (Table 4.10, p230–231). */
export const MEDIA_SAFE_CAP = -10;

/** The clues from Examine Media checks that unmask a voice modulator's voice (p280). */
export const UNMASK_CLUES = 3;

/** Enhancing media before another try: an Examine Media check at the failed check's DC + 10, with no clue (p113). */
export const ENHANCE_DC = 10;

/** The most clues one Examine Media check gleans: 1, and 1 more per die spent on its critical success (p114). */
export const MAX_CLUES = 5;

/**
 * A recording device's grade and media, from its own `records` effect.
 * @param {object} [effects] The item's "item" effects (module/rules/gear-rules.js upgradeEffects).
 * @returns {{grade: string, media: string}|null}
 */
export function recordingDevice(effects = {}) {
	const value = effects.records;
	if (!value || !RECORDING_GRADES.includes(value.grade) || !MEDIA_KINDS.includes(value.media)) return null;
	return { grade: value.grade, media: value.media };
}

/** Whether a recording carries sound, which a voice modulator masks: video and audio, never stills (p280, p288). */
export const hasSound = (media) => media === "video" || media === "audio";

/**
 * The result cap of an Examine Media check on a recording (p288): the examiner's own cap or the Perception result
 * that made the recording, whichever is lower.
 * @param {number|null} cap The check's cap; null for none.
 * @param {number} result The recording's Perception result.
 * @returns {number}
 */
export const recordingCap = (cap, result) => (cap == null ? result : Math.min(cap, result));

/**
 * @typedef {object} Recording What a recording device keeps of one recording (stored on the device).
 * @property {string} id
 * @property {number} result     The Search/Perception result that made it, which caps the checks on it.
 * @property {string} grade      One of RECORDING_GRADES.
 * @property {string} media      One of MEDIA_KINDS.
 * @property {string} by         Who recorded it.
 * @property {number} made       The world time it was made.
 * @property {{name: string, uuid: string}|null} masked A voice on it a voice modulator masks.
 * @property {number} clues      The clues Examine Media checks have gleaned from it.
 * @property {number|null} enhance The DC of the failed check it must be enhanced past before another try; null when not.
 * @property {boolean} spent     A failed enhancement: nothing more can be learned from it.
 * @property {boolean} unmasked  The masked voice has been unmasked.
 */

/**
 * A new recording, as a Search/Perception check with the device makes it (p288).
 * @param {object} input
 * @param {string} input.id
 * @param {number} input.result
 * @param {string} input.grade
 * @param {string} input.media
 * @param {string} [input.by]
 * @param {number} [input.made]
 * @param {{name: string, uuid: string}|null} [input.masked] Only a recording with sound keeps a masked voice.
 * @returns {Recording}
 */
export function makeRecording({ id, result, grade, media, by = "", made = 0, masked = null }) {
	return {
		id, result: Math.trunc(Number(result) || 0), grade, media, by, made,
		masked: masked && hasSound(media) ? { name: masked.name, uuid: masked.uuid } : null,
		clues: 0, enhance: null, spent: false, unmasked: false
	};
}

/**
 * Table 2.17's row for a grade of recording gear (p113): the DC and error range a genuine recording sets.
 * @param {string} grade
 * @returns {{dc: number, error: number}|null}
 */
export function gradeRow(grade) {
	const rows = DC_TABLES.examineMedia.groups.find((group) => group.key === "quality").rows;
	const row = rows.find((entry) => entry.key === grade);
	return row ? { dc: row.dc, error: row.error ?? 0 } : null;
}

/**
 * How the next Examine Media check on a recording is made (p113–114): at its grade's DC and error range, or, after a
 * failure, as the enhancement that must come first, at that check's DC + 10, which gleans no clue. A recording whose
 * enhancement failed can't be examined again.
 * @param {Recording} recording
 * @returns {{dc: number, error: number, enhancement: boolean}|null} Null when nothing more can be learned from it.
 */
export function examineSetup(recording) {
	if (!recording || recording.spent) return null;
	const row = gradeRow(recording.grade) ?? { dc: null, error: 0 };
	if (Number.isFinite(recording.enhance)) return { dc: recording.enhance + ENHANCE_DC, error: row.error, enhancement: true };
	return { dc: row.dc, error: row.error, enhancement: false };
}

/** The tiers that succeed (module/rules/check-card.js resultTier). */
const SUCCESS = new Set(["success", "threat", "criticalSuccess"]);

/**
 * What an Examine Media check on a recording leaves (p113–114):
 * - an enhancement that succeeds lets it be examined again; one that fails leaves nothing more to learn;
 * - otherwise a success gleans 1 clue, and a critical success 1 more per die spent on it, 5 at most;
 * - a failure gleans nothing, and the next try must enhance it first; an error or critical failure gleans an
 *   inaccurate clue, which is the GC's and isn't counted.
 * A masked voice is unmasked once the recording has given 3 clues (p280).
 * @param {Recording} recording
 * @param {object} input
 * @param {string} input.tier The check's tier.
 * @param {number|null} input.dc The check's DC.
 * @param {number} [input.threatDice=0] The action dice spent on its critical success.
 * @returns {{recording: Recording, gained: number, outcome: "clues"|"none"|"inaccurate"|"enhanced"|"spent", unmasked: boolean}}
 */
export function examineResult(recording, { tier, dc, threatDice = 0 }) {
	const next = { ...recording };
	const success = SUCCESS.has(tier);
	if (Number.isFinite(recording.enhance)) {
		if (success) next.enhance = null;
		else next.spent = true;
		return { recording: next, gained: 0, outcome: success ? "enhanced" : "spent", unmasked: false };
	}
	if (!success) {
		next.enhance = Number.isFinite(dc) ? dc : gradeRow(recording.grade)?.dc ?? 0;
		return { recording: next, gained: 0, outcome: tier === "error" || tier === "criticalFailure" ? "inaccurate" : "none", unmasked: false };
	}
	const gained = tier === "criticalSuccess" ? Math.min(MAX_CLUES, 1 + Math.max(0, Math.trunc(Number(threatDice) || 0))) : 1;
	next.clues = (recording.clues ?? 0) + gained;
	const unmasked = Boolean(recording.masked && !recording.unmasked && next.clues >= UNMASK_CLUES);
	if (unmasked) next.unmasked = true;
	return { recording: next, gained, outcome: "clues", unmasked };
}

/**
 * What a recording's line on its device's sheet shows. Examine Media is a Secret check (p113), so a player sees only
 * whether more can be learned from it: the clues counted and an enhancement owed are the GC's, since they would tell
 * an error's inaccurate clue from a real one.
 * @param {Recording} recording
 * @param {{gc: boolean}} viewer
 * @returns {{clues: number|null, enhanceDc: number|null, spent: boolean}}
 */
export function recordingView(recording, { gc }) {
	const owed = !recording.spent && Number.isFinite(recording.enhance) ? recording.enhance + ENHANCE_DC : null;
	return { clues: gc ? recording.clues ?? 0 : null, enhanceDc: gc ? owed : null, spent: Boolean(recording.spent) };
}

/**
 * Whether a user may count what an Examine Media check on a recording gleaned (p113–114): only one who sees the card,
 * which for its Secret check is the GC, and a player only once the GC can no longer turn it into an error (p64), as
 * with a check's other results.
 * @param {{isGM: boolean, seesCard: boolean, canActivateError: boolean}} input
 * @returns {boolean}
 */
export const mayCountMedia = ({ isGM, seesCard, canActivateError }) => Boolean(seesCard && (isGM || !canActivateError));

/**
 * The DC of a caller's Notice/Awareness check to hear a tap click, each minute of a call (p280): the tap's, 5 lower
 * with a tap detector on the caller's phone. Null for a tap that can't be heard (the cellular interceptor, p279).
 * @param {number|null|undefined} dc The tap's.
 * @param {number} [detector=0] What a detector takes off.
 * @returns {number|null}
 */
export function tapHearingDc(dc, detector = 0) {
	if (!Number.isFinite(dc)) return null;
	return Math.max(0, dc - Math.max(0, Number(detector) || 0));
}

/**
 * A character's range increments while they look through a device that sets its own visual increment (a fiberscope's
 * Range column, p288). Pitch black still leaves no visual increment.
 * @param {{visual: number|null, hearing: number}} increments
 * @param {number|null|undefined} visualIncrement In feet.
 * @returns {{visual: number|null, hearing: number}}
 */
export function lookingThrough(increments, visualIncrement) {
	if (!(visualIncrement > 0) || increments.visual === null) return increments;
	return { ...increments, visual: visualIncrement };
}

/* -------------------------------------------- */
/*  M145: interceptors and the laser microphone   */
/* -------------------------------------------- */

/**
 * The seconds a tap takes to set up (the cellular interceptor's 10 minutes, p279; M145): 0 for one ready at once.
 * @param {{setUpMinutes?: number}|null|undefined} tap The item's `tapLine`.
 * @returns {number}
 */
export const tapSetUpSeconds = (tap) => Math.max(0, Math.trunc(Number(tap?.setUpMinutes) || 0)) * 60;

/**
 * Tuning a TEMPEST interceptor into a computer in range (p280; M145): a 1-minute Electronics (Int) check at DC 30,
 * with the Concentration and Gear (TEMPEST Interceptor) tags.
 */
export const TEMPEST = Object.freeze({ skill: "electronics", attribute: "int", dc: 30, seconds: 60, tags: Object.freeze(["CNC", "GER"]) });

/**
 * Why a TEMPEST interceptor can't tune into a computer (p280; M145), or null when it can.
 * @param {object} input
 * @param {boolean} [input.hardened=false] The computer, or the vehicle it's in, is EMP-hardened: it can't be targeted.
 * @param {number|null} [input.feet] How far off it is; null when it isn't known.
 * @param {number|null} [input.range] The interceptor's range in feet (its Range column's 500 ft.).
 * @returns {"hardened"|"far"|null}
 */
export function tempestRefusal({ hardened = false, feet = null, range = null } = {}) {
	if (hardened) return "hardened";
	if (Number.isFinite(feet) && Number.isFinite(range) && feet > range) return "far";
	return null;
}

/** The actor flag holding a laser microphone's listening point: {scene, point: {x, y}, at: {x, y}, item} (M145). */
export const LISTEN_FLAG = "listeningPoint";

/** The surfaces a laser microphone may be aimed at (p279; M145): up to 1 in. thick, with a Damage save of +6 or less. */
export const LASER_MIC = Object.freeze({ inches: 1, save: 6 });

/**
 * Whether a laser microphone may be aimed at a surface (p279; M145).
 * @param {{inches: number, save: number}} surface Its thickness in inches and its Damage save bonus.
 * @returns {boolean}
 */
export const laserMicFits = ({ inches, save }) => Number(inches) > 0 && Number(inches) <= LASER_MIC.inches && Number(save) <= LASER_MIC.save;

/**
 * Whether a laser microphone's listening point still holds (p279; M145): its user stays still, so their token is where
 * it was when they aimed, and in a fight they're still concentrating.
 * @param {{scene: string, at: {x: number, y: number}}|null} point The actor's listening point.
 * @param {{scene: string|null, x: number, y: number}|null} token Where the user's token stands now.
 * @param {{fighting: boolean, concentrating: boolean}} state
 * @returns {boolean}
 */
export function listeningHolds(point, token, { fighting = false, concentrating = false } = {}) {
	if (!point || !token || point.scene !== token.scene) return false;
	if (point.at?.x !== token.x || point.at?.y !== token.y) return false;
	return !fighting || concentrating;
}
