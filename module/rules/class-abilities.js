/**
 * M109: combat and social class abilities, worked out from what the Foundry side gathers
 * (module/actions/class-play.js). Pure functions, no Foundry globals.
 * - Dead to Rights (Grunt, p74): with a tactical weapon's damage, the stage in d4 goes straight to 1 target's wounds,
 *   once an attack, the starting action dice a combat.
 * - Battle Cry (Grunt, p74): until the combat ends, an attacker first makes a Will save against the readied weapon's
 *   maximum damage, its own dice and numbers only. A failure turns the attack's lethal damage to subdual.
 * - First Strike (Counter-Terrorist, p72): at the start of a round, before anyone has acted, the character takes their
 *   round first, rolling attacks and checks twice. Those checks leave opponents flat-footed and trigger no Ready action,
 *   and the character can't act the round after.
 * - Cool Customer (Con Artist, p70): the scene is mellow (stress halved), or a quarter if the campaign is mellow
 *   already, at least 1; from Level 8 it's standard and can't turn dramatic.
 * - Bald-Faced Lie (Faceman, p37): a special character of equal or higher career level may make a Will save at
 *   DC 10 + the class level.
 * - "Abort!" (Snoop, p50): an error not yet activated as a critical failure is taken back.
 * - Spirit Basics (p189): once a combat, the lethal damage from 1 source drops by the base attack bonus (at least 1).
 * - Venomous Dialogue (p207): a won Taunt's target makes no attacks until attacked or the scene ends.
 */
import { registerCardChange } from "./card-changes.js";

/** The marks Battle Cry and First Strike set (p72, p74), and Cool Customer's scene mark (p70). */
export const BATTLE_CRY_MARK = "battleCry";
export const FIRST_STRIKE_MARK = "firstStrike";
export const COOL_CUSTOMER_MARK = "coolCustomer";

/** Bald-Faced Lie's save DC before the class level (p37). */
export const LIE_SAVE_BASE = 10;

/** The least Spirit Basics takes off (p189). */
export const ABSORB_MINIMUM = 1;

/**
 * The most a damage formula's own dice and numbers can come to (Battle Cry, p74): each die at its highest, plus its
 * flat numbers. Anything that isn't a die or a number, such as a quality code, counts for nothing.
 * @param {string} formula As a weapon's damage reads, "2d6+1".
 * @returns {number}
 */
export function maximumDamage(formula) {
	const text = String(formula ?? "").replace(/\s+/g, "");
	let total = 0;
	for (const [, sign, count, sides, flat] of text.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/gi)) {
		const value = flat !== undefined ? Number(flat) : (Number(count) || 1) * Number(sides);
		total += sign === "-" ? -value : value;
	}
	return Math.max(0, total);
}

/**
 * Battle Cry's Will save DC: the readied weapon's maximum damage, the best of several (p74).
 * @param {string[]} formulas Each readied weapon's damage, or the fist's.
 * @returns {number}
 */
export const battleCryDc = (formulas) => Math.max(0, ...(formulas ?? []).map(maximumDamage));

/**
 * An attack's damage types once a failed Battle Cry save turns its lethal damage to subdual (p74).
 * @param {string[]} types
 * @returns {string[]}
 */
export const dauntedTypes = (types) => [...new Set((types ?? []).map((type) => (type === "lethal" ? "subdual" : type)))];

/**
 * Why First Strike can't be used now, or "" when it can (p72): only in a started combat, by a character with a count
 * who may act, at the start of a round before anyone has acted, and not twice a round.
 * @param {{started: boolean, counted: boolean, able: boolean, acted: boolean, struck?: boolean}} facts
 * @returns {""|"noCombat"|"noCount"|"cantAct"|"acted"|"already"}
 */
export function firstStrikeRefusal({ started, counted, able, acted, struck = false }) {
	if (!started) return "noCombat";
	if (!counted) return "noCount";
	if (!able) return "cantAct";
	if (struck) return "already";
	if (acted) return "acted";
	return "";
}

/**
 * How far First Strike raises a count for the round (p72): to 1 above every other count, or not at all when it's
 * highest already.
 * @param {number} count The character's count.
 * @param {number[]} others Everyone else's counts.
 * @returns {number}
 */
export function firstStrikeRise(count, others) {
	const top = Math.max(-Infinity, ...(others ?? []).filter(Number.isFinite));
	if (!Number.isFinite(count) || !Number.isFinite(top) || count > top) return 0;
	return top - count + 1;
}

/**
 * The stress multiplier a scene takes (p70, p409–410): the campaign's, halved by Cool Customer's mellow scene, or a
 * quarter when the campaign is mellow already. Tense's double is halved back to standard.
 * @param {number} campaign The campaign's multiplier: 0.5 mellow, 2 tense, 1 otherwise.
 * @param {boolean} cool Whether a Cool Customer made this scene mellow.
 * @returns {number}
 */
export function stressScale(campaign, cool) {
	const scale = Number(campaign) > 0 ? Number(campaign) : 1;
	if (!cool) return scale;
	return scale < 1 ? 0.25 : scale / 2;
}

/**
 * Whether a lie's target may make Bald-Faced Lie's Will save (p37): a special character whose career level equals or
 * passes the Faceman's.
 * @param {{special: boolean, targetLevel: number, level: number}} facts
 * @returns {boolean}
 */
export const lieSaveDue = ({ special, targetLevel, level }) => Boolean(special) && (Number(targetLevel) || 0) >= (Number(level) || 0);

/**
 * Bald-Faced Lie's save DC: 10 + the Faceman's class level (p37).
 * @param {number} classLevel
 * @returns {number}
 */
export const lieSaveDc = (classLevel) => LIE_SAVE_BASE + Math.max(0, Math.trunc(Number(classLevel)) || 0);

/**
 * Which of Bald-Faced Lie's notes to show (p37; F-266): believed outright; believed unless the Will save sees through it,
 * while that save is due; seen through once it's made; believed once it's failed. Each believed one comes with the game
 * clock's time it holds to, or without where the clock can't be read.
 * @param {{saving?: boolean, saved?: boolean|null, clock?: boolean}} facts `saved`: the save's outcome, null until it's rolled.
 * @returns {"told"|"toldNoClock"|"toldUnlessSaved"|"toldUnlessSavedNoClock"|"toldSaved"|"toldFailed"|"toldFailedNoClock"}
 */
export function lieNoteKey({ saving = false, saved = null, clock = false } = {}) {
	if (saved === true) return "toldSaved";
	const key = saved === false ? "toldFailed" : saving ? "toldUnlessSaved" : "told";
	return clock ? key : `${key}NoClock`;
}

/**
 * Whether "Abort!" may take a card's check back (p50): an error that hasn't been activated as a critical failure,
 * on a check rather than a save or an Initiative check, not taken back already.
 * @param {object|null} state A check card's.
 * @param {{error?: boolean, criticalFailure?: boolean}|null} outcome
 * @returns {boolean}
 */
export function abortDue(state, outcome) {
	if (!state || state.aborted || state.save || state.initiative) return false;
	return Boolean(outcome?.error) && !outcome.criticalFailure && !state.errorActivated && !(state.errorDice > 0);
}

// "Abort!": the error is taken back before anyone activates it, once (p50; M109), by the roller or a teammate. The same
// `allowed` lets the GC record it and shows the Snoop's button (module/actions/class-play.js).
registerCardChange({
	type: "abort",
	player: true,
	order: 40,
	allowed: (state, outcome, { ownsRoller, hasOpponent }) => (ownsRoller || hasOpponent) && abortDue(state, outcome),
	apply: (state, change, outcome) => (abortDue(state, outcome) ? { ...state, aborted: { by: String(change.by ?? "") } } : null)
});

/**
 * How much Spirit Basics takes off (p189): the base attack bonus, at least 1.
 * @param {number} bab
 * @returns {number}
 */
export const absorbAmount = (bab) => Math.max(ABSORB_MINIMUM, Math.trunc(Number(bab)) || 0);

/**
 * A damage card's hits once Spirit Basics takes an amount off the whole (p189): from the first hit on, none below 0.
 * @param {{total: number}[]} hits
 * @param {number} amount
 * @returns {{hits: {total: number}[], taken: number}}
 */
export function absorbedHits(hits, amount) {
	let left = Math.max(0, Math.trunc(Number(amount)) || 0);
	let taken = 0;
	const after = (hits ?? []).map((hit) => {
		const off = Math.min(left, Math.max(0, Number(hit.total) || 0));
		left -= off;
		taken += off;
		return { ...hit, total: (Number(hit.total) || 0) - off };
	});
	return { hits: after, taken };
}

/**
 * Whether Venomous Dialogue still keeps a character from attacking (p207): crushed this scene, and not attacked since.
 * @param {{scene: string, by?: string}|null|undefined} flag The character's.
 * @param {string} scene The scene now.
 * @returns {boolean}
 */
export const crushedNow = (flag, scene) => Boolean(flag?.scene) && String(flag.scene) === String(scene);

/** The checks a Grunt may make beside an adjacent teammate ("Put Your Backs Into It!", p74; M126). */
export const BACKS_INTO_CHECKS = Object.freeze(["athletics.powerLifting", "athletics.forcedMarch"]);

/**
 * Whether a check card can take a Grunt's result beside it (p74): a Power Lifting or Forced March check not already
 * given another's result, nor a save, an attack or a result kept from before.
 * @param {object|null} state
 * @returns {boolean}
 */
export const backsIntoDue = (state) => Boolean(state) && !state.kept && !state.attack && !state.save && !state.backedBy
	&& BACKS_INTO_CHECKS.includes(`${state.skill}.${state.check}`);

// "Put Your Backs Into It!": an adjacent Grunt makes the same check, and a higher result stands in the teammate's place
// (p74; M126). The Grunt's button asks for it (module/actions/class-play.js), so no action is offered here.
registerCardChange({
	type: "backsInto",
	player: true,
	allowed: (state, _outcome, { seesCard }) => Boolean(seesCard) && backsIntoDue(state),
	apply: (state, change, outcome) => {
		const result = Math.trunc(Number(change.result));
		if (!backsIntoDue(state) || !Number.isFinite(result) || result <= (Number(outcome.result) || 0)) return null;
		return { ...state, kept: { result }, backedBy: String(change.by ?? "") };
	}
});

/**
 * The skill checks a Cover-Up makes harder (Advocate, p32): Analysis, Investigation and Search checks made to collect
 * information about the event (and Request checks, which the Request dialog asks about). The book names no others,
 * so Networking, Streetwise and Bureaucracy aren't among them (F-260, rules as written).
 */
export const COVER_UP_SKILLS = Object.freeze(["analysis", "investigation", "search"]);
