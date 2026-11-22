import { TIME_UNITS } from "./time.js";

/**
 * Cutting a skill check's time (p31, p35, p42, p70, p202, p207): what's left of a time once an option shortens it,
 * and which option does. Pure, with no Foundry dependency. module/rules/checks.js checkTime calls cutTime for any
 * multiplier under 1, and module/actions/check.js reads the effects (timeScale, timeMin, timeRoundUp) and the boxes.
 *
 * Every cut in the book rounds down to a minimum, most often 1 round (Short Con, All the Right Questions, Simply
 * Irresistible, Mark of a Professional), sometimes longer (Bookworm's 5 minutes, Friends in Low Places' 10 minutes
 * and 1 hour) or shorter (Booby Trap's half action). The Pointman's Assistance alone rounds up (p42).
 */

/** Seconds in each unit a check's time is listed in (Table 2.9): a full action is a round. */
export const CHECK_UNIT_SECONDS = Object.freeze({
	free: 0, half: TIME_UNITS.round / 2, full: TIME_UNITS.round,
	minute: TIME_UNITS.minute, hour: TIME_UNITS.hour, day: TIME_UNITS.day, month: TIME_UNITS.month
});

/** A long check's day of work: 8 hours (p104; M126). */
export const CHECK_DAY_HOURS = 8;

/**
 * A check longer than 8 hours (p104; M126): it's done in 8-hour increments, one a day, and a second or later increment
 * in one day counts as a day without sleep (p349). Days are counted for a time in hours or days; a day's listed time is
 * read as a full 24 hours of work.
 * @param {{count: number|null, unit: string}|null|undefined} time
 * @returns {{days: number}|null} Null for a time of 8 hours or less, or none.
 */
export function longCheckDays(time) {
	const seconds = Number(time?.count) * (CHECK_UNIT_SECONDS[time?.unit] ?? 0);
	const day = CHECK_DAY_HOURS * TIME_UNITS.hour;
	return Number.isFinite(seconds) && seconds > day ? { days: Math.ceil(seconds / day) } : null;
}

/** The shortest a cut time is unless a rule says otherwise: 1 round. */
export const DEFAULT_TIME_MIN = TIME_UNITS.round;

/**
 * The units a cut time is told in, largest first. A full action (a round) divides every time a cut leaves, except
 * a minimum under a round (Booby Trap's half action).
 */
const CUT_UNITS = Object.freeze(["month", "day", "hour", "minute", "full", "half"]);

/**
 * A time in seconds told in the largest unit that holds it whole.
 * @param {number} seconds A whole number of rounds, or of half actions.
 * @returns {{count: number, unit: string}}
 */
export function wholeTime(seconds) {
	const unit = CUT_UNITS.find((key) => seconds >= CHECK_UNIT_SECONDS[key] && seconds % CHECK_UNIT_SECONDS[key] === 0)
		?? (seconds < CHECK_UNIT_SECONDS.full ? "half" : "full");
	return { count: Math.max(1, Math.round(seconds / CHECK_UNIT_SECONDS[unit])), unit };
}

/**
 * What's left of a check's time after a cut (p31, p42, p70): worked out in rounds, rounded down (or up), and never
 * under the minimum, nor longer than the time was. A time of a round or less can't be cut, unless the minimum is
 * shorter than a round: Booby Trap takes a full action down to a half (p40).
 * @param {{count: number|null, unit: string}|null|undefined} time The listed time, already multiplied by anything
 *   else that doesn't cut it.
 * @param {number} multiplier What the time is multiplied by, under 1.
 * @param {object} [options]
 * @param {boolean} [options.up=false] Round up rather than down (Assistance, p42).
 * @param {number} [options.min=DEFAULT_TIME_MIN] The shortest it may become, in seconds.
 * @returns {{count: number, unit: string}|null} Null when the time can't be cut this way: none listed, one that varies,
 *   or a multiplier of 1 or more.
 */
export function cutTime(time, multiplier, { up = false, min = DEFAULT_TIME_MIN } = {}) {
	if (time?.count == null || !(time.unit in CHECK_UNIT_SECONDS) || !(multiplier < 1)) return null;
	const seconds = time.count * CHECK_UNIT_SECONDS[time.unit];
	if (seconds <= Math.min(min, TIME_UNITS.round)) return { count: time.count, unit: time.unit };
	// Rounds, with float noise trimmed so that 1/10 of 10 rounds is 1 round, not 0.999….
	const rounds = Math.round((seconds * multiplier / TIME_UNITS.round) * 1e6) / 1e6;
	const kept = (up ? Math.ceil(rounds) : Math.floor(rounds)) * TIME_UNITS.round;
	return wholeTime(Math.max(kept, Math.min(min, seconds)));
}

/**
 * A check made as a free action (Quick Change's disguise or hide, p36; M106): the time it would take becomes 1 free
 * action, when there's a time to replace; otherwise the time is kept as it was.
 * @param {{count: number|null, unit: string, multiplier: number}|null} time checkTime's.
 * @param {boolean} free Whether a `checkTimeFree` effect applies.
 * @returns {{count: number|null, unit: string, multiplier: number, free?: boolean}|null}
 */
export function freeCheckTime(time, free) {
	if (!free || !time?.unit) return time;
	return { count: 1, unit: "free", multiplier: 1, free: true };
}

/**
 * A check made as a half action (Tac-Squad Basics' Intimidate/Coercion, p177; M138): a time of a full action or more
 * becomes 1 half action. A free or half action, or a time that varies, is kept as it was.
 * @param {{count: number|null, unit: string, multiplier: number}|null} time checkTime's.
 * @param {boolean} half Whether a `checkTimeHalf` effect applies.
 * @returns {{count: number|null, unit: string, multiplier: number, half?: boolean}|null}
 */
export function halfCheckTime(time, half) {
	if (!half || time?.count == null || !(time.unit in CHECK_UNIT_SECONDS)) return time;
	if (time.count * CHECK_UNIT_SECONDS[time.unit] <= CHECK_UNIT_SECONDS.half) return time;
	return { count: 1, unit: "half", multiplier: 1, half: true };
}

/**
 * What a check's rules do to its time, as module/rules/checks.js checkTime takes it: taking 10 without doubling it
 * (Tracking Basics, p209), taking 20 in fewer times it (False Start's 15, p202), and a fraction of it (Bookworm, Short
 * Con, p35, p70), down to a minimum and rounded up or down (cutTime; Bookworm's 5 minutes, Assistance's rounding up,
 * p35, p42). The target's rules may lengthen it too (Faceless' ×3, p197).
 * @param {object} effects The check's rule effects.
 * @param {{take10Time: number, factor: number}} base The campaign's take-10 multiple and the time's other factor.
 * @returns {{take10Time: number, take20Time: number, factor: number, min?: number, up: boolean}}
 */
export const ruleTimes = (effects, { take10Time, factor }) => ({
	take10Time: effects.take10NoDouble ? 1 : take10Time,
	take20Time: Number.isFinite(effects.take20Time) ? effects.take20Time : 20,
	factor: factor * (effects.timeScale ?? 1) * (effects.aimedTime ?? 1),
	...(Number.isFinite(effects.timeMin) ? { min: effects.timeMin } : {}),
	up: Boolean(effects.timeRoundUp)
});

/**
 * The boxes ticked once only one option cuts the time (p31): of the ticked boxes whose rules shorten the check's time
 * (a `timeScale` effect under 1), only the one cutting it most stays ticked, and the ranges it costs with it; the
 * others, and their wider error ranges, drop (Short Con's and All the Right Questions' stages, a Pointman's
 * Assistance beside them). A cut that applies unasked is the bestSource merge's to settle.
 * @param {Set<string>} ticked The refs of the boxes ticked.
 * @param {object[]} rules The rules the dialog asked about, each with its `ref`, `box` and `kind`.
 * @param {(rule: object) => string} boxRef The ref of the box a rule is asked in (module/rules/feat-rules.js boxRef).
 * @returns {Set<string>}
 */
export function oneTimeCut(ticked, rules, boxRef) {
	const cuts = new Map();
	for (const rule of rules ?? []) {
		if (rule.kind !== "effect" || rule.key !== "timeScale" || !(Number(rule.value) < 1)) continue;
		const ref = boxRef(rule);
		if (ticked.has(ref)) cuts.set(ref, (cuts.get(ref) ?? 1) * Number(rule.value));
	}
	if (cuts.size < 2) return ticked;
	const [best] = [...cuts].reduce((low, entry) => (entry[1] < low[1] ? entry : low));
	return new Set([...ticked].filter((ref) => !cuts.has(ref) || ref === best));
}

/**
 * What a Pointman's Assistance offers a teammate's check, stage by stage (p42): +1 error range for 1/2 the time
 * (rounded up, at least 5 minutes), +2 for 1/4 (the same) and +3 for 1/10 (at least 1 round). Never a Dramatic
 * Conflict's check.
 */
export const ASSISTANCE_STAGES = Object.freeze([
	Object.freeze({ stage: 1, error: 1, scale: 0.5, min: 5 * TIME_UNITS.minute }),
	Object.freeze({ stage: 2, error: 2, scale: 0.25, min: 5 * TIME_UNITS.minute }),
	Object.freeze({ stage: 3, error: 3, scale: 0.1, min: TIME_UNITS.round })
]);

/**
 * The rules a teammate's Assistance brings a check, as boxes of the holder's (p42): each stage up to theirs is one
 * box of a wider error range, a cut time, rounding up and its minimum.
 * @param {number} stage The holder's best stage (the `assistance` effect).
 * @param {{id: string, uuid?: string, name: string, text: (entry: object) => string}} holder Who assists: an id for the
 *   refs, their uuid (`holder` on each rule, so a fight can mark them assisting; M138), a name for the box, and the box's
 *   words for a stage.
 * @returns {object[]} Resolved rules, as module/rules/feat-rules.js sourceRules gives them.
 */
export function assistanceRules(stage, { id, uuid = "", name, text }) {
	return ASSISTANCE_STAGES.filter((entry) => entry.stage <= stage).flatMap((entry) => {
		const box = `s${entry.stage}`;
		const base = { box, name, source: "assistance", when: { ask: true }, text: text(entry), ...(uuid ? { holder: uuid } : {}) };
		const rule = (part, extra) => ({ ...base, id: `${box}${part}`, ref: `assist:${id}/${box}${part}`, ...extra });
		return [
			rule("Error", { kind: "modifier", roll: "skill", field: "error", value: entry.error }),
			rule("Time", { kind: "effect", key: "timeScale", value: entry.scale }),
			rule("Up", { kind: "effect", key: "timeRoundUp", value: true }),
			rule("Min", { kind: "effect", key: "timeMin", value: entry.min })
		];
	});
}
