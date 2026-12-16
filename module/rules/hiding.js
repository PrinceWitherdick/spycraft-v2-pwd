/**
 * M78: hiding things and finding them. Pure parts; module/actions/hiding.js is the Foundry side, and
 * module/actions/stash.js, module/actions/field-gear.js, module/actions/explosives.js and module/actions/electronics.js
 * read what's here. Page numbers are PDF pages (printed page + 2).
 * - An object of 1 lb. or less stashed with Stash It on the character, or with Wired for Sound on someone else, is
 *   missed by a successful search unless the search also threatens (p41, p50).
 * - Big Brother's bugged area: up to 4,000 cubic ft. a class level, DC class level + 30 to find the bugs, and a +2
 *   gear bonus through the feed, +4 at Level 20 (p50).
 * - Partial armor under Armor Basics is 4 harder to spot (p174); Reflex saves against the explosives an Explosive
 *   Basics holder places are 2 harder (p176).
 * - Master Key counts an encrypted signal's Power Rating lower by its stage for the Decipher DC (p38).
 * - Trails: Traceless lets only a Tracking Basics holder follow once its feats take the DC to 20 or more (p198);
 *   Tracking Basics tells whether the quarry was hurt and what conditions it had (p209); Zeroed's proof of life
 *   turns up only on a threat or critical success (p198).
 */

/** The most an object hidden by Stash It or Wired for Sound may weigh, in pounds (p41, p50). */
export const SMALL_STASH_WEIGHT = 1;

/**
 * Whether an item is light enough for Stash It or Wired for Sound (p41, p50). An item that lists no weight counts as
 * light enough: the book's small gear often has none.
 * @param {number|string|null|undefined} weight In pounds.
 * @returns {boolean}
 */
export const fitsSmallStash = (weight) => !(Number(weight) > SMALL_STASH_WEIGHT);

/**
 * Whether Stash It or Wired for Sound may hide an item (p41, p50): one of 1 lb. or less as it's carried (a miniature
 * weighs half, p281), never a vehicle, which lists no weight.
 * @param {{type: string, weight?: number|null, carriedWeight?: number|null}} item
 * @returns {boolean}
 */
export const smallStashable = ({ type, weight, carriedWeight }) => type !== "vehicle" && fitsSmallStash(carriedWeight ?? weight);

/**
 * Whether one search finds one stashed item (p162, p41, p50): its result must reach the item's, and an item hidden
 * by Stash It or Wired for Sound needs the search to threaten as well.
 * @param {{result: number, threatOnly?: boolean}} item
 * @param {number} result The search's result.
 * @param {boolean} [threat=false] The search threatened, or scored a critical success.
 * @returns {boolean}
 */
export const stashFound = (item, result, threat = false) => item.result <= result && (!item.threatOnly || Boolean(threat));

/** Big Brother's numbers (p50): the area's cubic feet a class level, the bugs' DC over the class level, setup times. */
export const BIG_BROTHER = Object.freeze({ volumePerLevel: 4000, findDcOver: 30, insideMinutes: 1, outsideMinutes: 15, zoneFeet: 10 });

/**
 * A Big Brother area's limits at a class level (p50): its most cubic feet and the Notice or Search DC to find its bugs.
 * @param {number} classLevel
 * @returns {{volume: number, dc: number}}
 */
export function bugArea(classLevel) {
	const level = Math.max(0, Math.trunc(Number(classLevel)) || 0);
	return { volume: BIG_BROTHER.volumePerLevel * level, dc: level + BIG_BROTHER.findDcOver };
}

/**
 * The feed's gear bonus to Investigation, Search, Security and Sense Motive checks through it (p50): +2, +4 at Level 20.
 * The pack writes it as "2 + 2 * floor(@classLevel / 20)".
 * @param {number} classLevel
 * @returns {number}
 */
export const feedBonus = (classLevel) => ((Number(classLevel) || 0) >= 20 ? 4 : 2);

/** How much harder partial armor is to spot under Armor Basics (p174). */
export const ARMOR_BASICS_SPOT = 4;

/**
 * Worn armor's Notice/Search DC to spot, raised for the armor types the wearer's `armorSpotDc` effect names (Armor
 * Basics' partial armor, and every type under Armor Supremacy, p174).
 * @param {number} dc The armor's own DC.
 * @param {string} type Its armor type: P, M or F.
 * @param {string[]|undefined} harder The types the wearer's rules make harder to spot.
 * @returns {number}
 */
export const armorSpotDc = (dc, type, harder) => dc + ((harder ?? []).includes(type) ? ARMOR_BASICS_SPOT : 0);

/** How much harder the Reflex saves against an Explosive Basics holder's placed explosives are (p176). */
export const EXPLOSIVE_BASICS_SAVE = 2;

/**
 * An encrypted signal's Power Rating as its decipherer counts it for the Decipher DC: Cryptographer's 2 lower (p210)
 * and Master Key's lower by its stage (p38), never below 0. Only the DC: Master Key doesn't change a code's time.
 * @param {number} power
 * @param {object} [effects] The decipherer's: codePowerCut and codeDcCut.
 * @returns {number}
 */
export function codeDcPower(power, effects = {}) {
	const cut = (Number(effects.codePowerCut) || 0) + (Number(effects.codeDcCut) || 0);
	return Math.max(0, (Math.trunc(Number(power)) || 0) - cut);
}

/** The DC from which Traceless lets only a Tracking Basics holder follow (p198). */
export const TRACELESS_DC = 20;

/**
 * Whether a tracker can't follow a Traceless quarry's trail (p198): the quarry's Covert feats raise the DC, and once
 * that reaches 20 or more only a tracker with Tracking Basics may follow, once the quarry is no longer present (F-270).
 * @param {object} input
 * @param {number|null} input.dc The Tracking check's DC before Traceless.
 * @param {number} input.covert The quarry's Covert feats.
 * @param {boolean} input.follower The tracker has Tracking Basics.
 * @param {boolean} [input.present=false] The quarry is still there: the check goes ahead at the raised DC.
 * @returns {boolean}
 */
export function tracelessBars({ dc, covert, follower, present = false }) {
	if (follower || present || dc == null || !Number.isFinite(Number(dc))) return false;
	return Number(dc) + Math.max(0, Number(covert) || 0) >= TRACELESS_DC;
}

/**
 * What a successful Tracking check tells a Tracking Basics holder about the quarry (p209): whether it had lost any
 * vitality or wound points, and its conditions. A standard character has neither track, so damage taken stands in.
 * @param {object} quarry
 * @param {"standard"|"special"|string|null} [quarry.kind]
 * @param {{value: number, max: number}} [quarry.vitality]
 * @param {{value: number, max: number}} [quarry.wounds]
 * @param {number} [quarry.damage=0] A standard character's damage this scene.
 * @param {string[]} [quarry.conditions]
 * @returns {{hurt: boolean, conditions: string[]}}
 */
export function trailReading({ kind = null, vitality, wounds, damage = 0, conditions = [] }) {
	const short = (track) => Boolean(track) && Number(track.value) < Number(track.max);
	const hurt = kind === "standard" ? (Number(damage) || 0) > 0 : short(vitality) || short(wounds);
	return { hurt, conditions: [...(conditions ?? [])] };
}

/** The checks that may turn up proof a Zeroed character is alive (p198). */
export const ZEROED_CHECKS = Object.freeze(["analysis.examineMedia", "analysis.forensics", "investigation.canvassArea", "investigation.research"]);

/**
 * Whether a check turns up physical proof a Zeroed character is alive (p198): only a threat or a critical success.
 * @param {{threat?: boolean, critical?: boolean, triumph?: boolean, success?: boolean|null}} outcome cardOutcome's.
 * @returns {boolean}
 */
export const zeroedProof = (outcome) => outcome?.success !== false && Boolean(outcome?.threat || outcome?.critical || outcome?.triumph);

/** Tracking failures in a row that lose the quarry for good, and opposed ones against covered tracks (p169–170; M116). */
export const TRAIL_LOST = Object.freeze({ failures: 3, opposedFailures: 2 });

/** The extra searching a Tracking retry needs, in minutes: outdoors and indoors (p169; M116). */
export const TRAIL_RETRY_MINUTES = Object.freeze({ outdoors: 60, indoors: 10 });

/**
 * A tracker's run of failures against one quarry (p169–170; M116): three Tracking failures in a row lose the quarry for
 * good, and so do two failed checks in a row against tracks covered with Falsify/Cover Up. A success ends a run.
 * @param {{tier: string|null, opposed?: boolean}[]} checks The tracker's checks against the quarry, oldest first; an
 *   unsettled one (null tier) doesn't count.
 * @returns {{failures: number, opposedFailures: number, lost: boolean}}
 */
export function trailStreak(checks) {
	let failures = 0;
	let opposedFailures = 0;
	for (const { tier, opposed = false } of checks ?? []) {
		if (!tier) continue;
		if (["success", "threat", "criticalSuccess"].includes(tier)) {
			failures = 0;
			opposedFailures = 0;
			continue;
		}
		failures += 1;
		opposedFailures = opposed ? opposedFailures + 1 : 0;
	}
	return { failures, opposedFailures, lost: failures >= TRAIL_LOST.failures || opposedFailures >= TRAIL_LOST.opposedFailures };
}
