/**
 * Making a check: threat and error ranges, the result cap, take 10 and 20,
 * and the outcome of a roll with its action dice (Chapter 2, p91–101). Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

import { MULTITASKING_THREAT_COST, THREAT_COST } from "./action-dice.js";
import { campaignPenalty } from "./campaign-qualities.js";
import { DEFAULT_TIME_MIN, cutTime } from "./check-time.js";
import { TRIUMPH_RESULT, narrowedError } from "./core-tables.js";
import { stackModifiers, synergyBonus, synergyRanges } from "./modifiers.js";
import { raisedInsight } from "./opponent-facts.js";
import { BASE_ERROR, BASE_THREAT, UNTRAINED_ERROR } from "./skills.js";

/** Multi-tasking widens the error range by 3 (p100). */
export const MULTITASKING_ERROR = 3;

/** Taking 10 or 20 isn't allowed once the error range reaches 1–2 (p99). */
export const TAKE_ERROR_LIMIT = 2;

/** The Concentration tag rules out taking 10 or 20 (p99). */
export const CONCENTRATION_TAG = "CNC";

/**
 * Action dice spent before the roll for a "Hail Mary" (p65): one cancels the
 * untrained error penalty, three lift the result cap, four make a passive or
 * secret check active.
 */
export const HAIL_MARY = Object.freeze({ untrained: 1, noCap: 3, active: 4 });

/** Result every helper in a cooperative check needs at least (p93). */
export const HELPER_DC = 15;

/** Most synergy a leader gains from helpers (p93). */
export const MAX_HELPER_SYNERGY = 5;

/** The lowest result cap a check may be made with (p90): below it, the character can't make the check. */
export const MIN_USABLE_CAP = 5;

/**
 * Whether a result cap bars the check (p90): one below 5 does, until it's 5 or more again. No cap at all (a Knowledge
 * check, a Hail Mary's) never does.
 * @param {number|null|undefined} cap
 * @returns {boolean}
 */
export const capTooLow = (cap) => cap != null && cap < MIN_USABLE_CAP;

/**
 * @typedef {object} RangeOptions
 * @property {number} [threatIncrease=0] How far feats and origins widen the threat range. Negative narrows it.
 * @property {number} [errorIncrease=0]  How far other rules widen the error range. Negative narrows it.
 * @property {number} [errorToOne=0]     A cut that never takes the range below 1 (a "minimum 1" in the book: Mark of a
 *   Professional, the Skill Masteries, By Any Means, p32–53, p202), taken from the range the rest leaves.
 * @property {boolean} [untrained=false] 0 ranks, or a focus skill without the focus (p94, p100).
 * @property {boolean} [hailMary=false]  An action die spent to cancel the untrained penalty (p65).
 * @property {number} [untrainedError]   What being untrained adds, if not 2: 1 for a missing focus It's All Relative
 *   eases (p83; M99).
 * @property {boolean} [multitasking=false]
 * @property {number} [baseError]        The check's own base error range, if not 1 (Table 2.9).
 * @property {number} [baseThreat]       Its own base threat range, if not 20 (a squeeze's or swallow's, p451).
 */

/**
 * A check's threat and error ranges.
 * @param {RangeOptions} [options]
 * @returns {{threat: number, error: number}} `threat` is the lowest natural
 *   roll that threatens; above 20 there's no threat at all (p98). `error` is
 *   the highest natural roll that errs, never below 0 (p98).
 */
export function checkRanges({
	threatIncrease = 0, errorIncrease = 0, errorToOne = 0, untrained = false, hailMary = false, untrainedError = UNTRAINED_ERROR,
	multitasking = false, baseError = BASE_ERROR, baseThreat = BASE_THREAT
} = {}) {
	const error = baseError + errorIncrease
		+ (untrained && !hailMary ? untrainedError : 0)
		+ (multitasking ? MULTITASKING_ERROR : 0);
	return { threat: baseThreat - threatIncrease, error: Math.max(0, narrowedError(error, Math.max(0, errorToOne))) };
}

/**
 * A range written the book's way: "19–20", "20", "1–3", "1", or "—" for none.
 * @param {number} low
 * @param {number} high
 * @returns {string}
 */
export function formatRange(low, high) {
	if (low > high) return "—";
	return low === high ? String(low) : `${low}–${high}`;
}

/**
 * A check's threat and error ranges written the book's way, over a d20.
 * @param {{threat: number, error: number}} ranges From checkRanges.
 * @returns {{threat: string, error: string}}
 */
export function formatRanges({ threat, error }) {
	return { threat: formatRange(threat, 20), error: formatRange(1, error) };
}

/**
 * The penalty for multi-tasking: −5, less 1 for every 5 ranks of Resolve, and
 * never better than −2 (p100). It's a synergy penalty.
 * @param {number} resolveRanks
 * @returns {number}
 */
export function multitaskingPenalty(resolveRanks) {
	return -Math.max(2, 5 - Math.floor(Math.max(0, resolveRanks) / 5));
}

/**
 * The ranks that count toward a focus skill's bonus: all of them with the
 * right focus, half (rounded down) without, which also counts as untrained.
 * The result cap still uses full ranks (p100).
 *
 * Eased (It's All Relative, p83, with a vehicle the character has the feel of; M99), the ranks lost are halved,
 * rounded down, and so is the error range the missing focus adds: `eased` says so.
 * @param {number} ranks
 * @param {boolean} hasFocus
 * @param {object} [options]
 * @param {boolean} [options.eased=false]
 * @returns {{ranks: number, untrained: boolean, eased?: boolean}}
 */
export function focusRanks(ranks, hasFocus, { eased = false } = {}) {
	if (hasFocus) return { ranks, untrained: ranks === 0 };
	const lost = ranks - Math.floor(ranks / 2);
	if (!eased || ranks <= 0) return { ranks: ranks - lost, untrained: true };
	return { ranks: ranks - Math.floor(lost / 2), untrained: true, eased: true };
}

/**
 * The ranks that count toward a check made with a skill that isn't a focus skill but takes its focus from one: a
 * personal vehicle's Maneuver check, made with Acrobatics with the Drive focus for its category (Table 4.71's footnote,
 * p291, p110). p100's half ranks are written for focus skills alone, so the ranks all count; but a check made without
 * the focus is untrained (p110), which widens the error range (p94). Eased (It's All Relative, p83), that error range is
 * halved, as a focus skill's is.
 * @param {number} ranks
 * @param {boolean} hasFocus
 * @param {object} [options]
 * @param {boolean} [options.eased=false]
 * @returns {{ranks: number, untrained: boolean, eased?: boolean}}
 */
export function borrowedFocusRanks(ranks, hasFocus, { eased = false } = {}) {
	if (hasFocus || ranks <= 0) return { ranks, untrained: ranks <= 0 };
	return { ranks, untrained: true, ...(eased ? { eased: true } : {}) };
}

/**
 * The focuses a focus skill's check may be made with (p100): the GC names the one that fits it, and only that one
 * counts. Where the check names its own, such as a driver's Maneuver check and the vehicle's category (Table 4.71,
 * p291), that's the only one, if held: a focus in another category does nothing. Otherwise any held.
 * @param {Iterable<string>} held The character's focuses in the skill.
 * @param {string|null} [required] The focus the check must be made with, if it names one.
 * @returns {string[]} As the character spells them.
 */
export function focusesThatCount(held, required = null) {
	const focuses = [...(held ?? [])];
	if (!required) return focuses;
	const wanted = String(required).toLowerCase();
	return focuses.filter((focus) => String(focus).toLowerCase() === wanted);
}

/**
 * The best synergy a check gets from the skills listed for it: +1 per 5 ranks,
 * at most +5, and only the best one counts (p94). Passive checks never get
 * synergy (p91).
 * @param {Record<string, number>} ranksBySkill Ranks in each skill that could lend synergy.
 * @param {string[]} synergySkills              The check's synergy skills.
 * @returns {{skill: string|null, value: number}}
 */
export function bestSynergy(ranksBySkill, synergySkills) {
	let best = { skill: null, value: 0 };
	for (const skill of synergySkills) {
		const value = synergyBonus(ranksBySkill[skill] ?? 0);
		if (value > best.value) best = { skill, value };
	}
	return best;
}

/**
 * The synergy a check gets without the player choosing: the best of the
 * skills it lists that always apply (p94). One with a condition is the
 * player's pick; one limited to certain focuses applies only with one of them.
 * @param {{synergy?: string[], synergyWhen?: Record<string, string>, synergyFocus?: Record<string, string[]>}|null} row The Table 2.9 row.
 * @param {Record<string, number>} ranksBySkill
 * @param {Record<string, string[]>} [focusesBySkill] The character's focuses in each focus skill.
 * @returns {string|null} The skill lending synergy.
 */
export function automaticSynergy(row, ranksBySkill, focusesBySkill = {}) {
	const applies = (key) => !row.synergyWhen?.[key]
		&& (!row.synergyFocus?.[key] || row.synergyFocus[key].some((focus) => (focusesBySkill[key] ?? []).includes(focus)));
	return bestSynergy(ranksBySkill, (row?.synergy ?? []).filter(applies)).skill;
}

/**
 * The mode a check is made in: the one chosen if the check allows it,
 * otherwise the first it lists (Table 2.9). An untyped check takes any mode.
 * @param {{modes?: string[]}|null} row
 * @param {string} [chosen]
 * @returns {"active"|"secret"|"passive"}
 */
export function checkMode(row, chosen) {
	const modes = row?.modes ?? [];
	if (!modes.length) return chosen ?? "active";
	return modes.includes(chosen) ? chosen : modes[0];
}

/**
 * The mode a check is made in once the roller's rules have their say (p91): the GC's or a group's forced mode stands;
 * then a target's rules may make it passive (100 Moves Ahead, p69); a Cross-Check made actively is active (p103), and
 * Two-Faced and Keen make every Bluff or Notice check active (p69, p72); else checkMode with the mode chosen.
 * @param {{aimedPassive?: boolean, activeMode?: boolean}} effects The check's rule effects.
 * @param {object} [input]
 * @param {string|null} [input.forced]      The mode the GC or a group forces, if any.
 * @param {boolean} [input.crossCheck=false] A Cross-Check made actively.
 * @param {{modes?: string[]}|null} [input.row]
 * @param {string} [input.chosen]           The mode picked in the dialog.
 * @returns {"active"|"secret"|"passive"}
 */
export function checkModeFor(effects, { forced = null, crossCheck = false, row = null, chosen } = {}) {
	if (forced) return forced;
	if (effects?.aimedPassive) return "passive";
	if (crossCheck || effects?.activeMode) return "active";
	return checkMode(row, chosen);
}

/**
 * @typedef {object} TakeOptions
 * @property {10|20} take
 * @property {boolean|"gc"} allowed         The check's take 10 or take 20 entry (Table 2.9); "gc" needs the GC's approval.
 * @property {number} error                 The error range after every modifier.
 * @property {string[]} [tags]
 * @property {string} [mode]                "active", "secret" or "passive".
 * @property {boolean} [opposed=false]
 * @property {boolean} [cooperative=false]
 * @property {boolean} [noTake10=false]     The tense campaign quality forbids taking 10 (p410).
 * @property {number} [take10Error=0]       The highest error range a feat lets taking 10 go with (Well-Funded's Bribe, p200).
 * @property {number} [take20Error=0]       The same for taking 20 (Attention to Detail's 1–2, p202).
 */

/**
 * Whether a character may take 10 or 20 (p99–100). Being distracted or in danger
 * also rules it out, but that's the GC's call.
 * @param {TakeOptions} options
 * @returns {{allowed: boolean, reason: string|null, needsApproval: boolean, errorLimit?: number}}
 *   `reason` is one of "check", "error", "concentration", "passive", "opposed", "cooperative", "campaign"; with "error",
 *   `errorLimit` is the top of the narrowest error range refused (2 for 1–2, 3 with Attention to Detail).
 */
export function canTake({ take, allowed, error, tags = [], mode = "active", opposed = false, cooperative = false, noTake10 = false, take10Error = 0, take20Error = 0 }) {
	const refuse = (reason) => ({ allowed: false, reason, needsApproval: false });
	if (take !== 10 && take !== 20) return refuse("check");
	if (!allowed) return refuse("check");
	if (take === 10 && noTake10) return refuse("campaign");
	if (mode === "passive") return refuse("passive");
	if (opposed) return refuse("opposed");
	if (cooperative) return refuse("cooperative");
	if (tags.includes(CONCENTRATION_TAG)) return refuse("concentration");
	// A feat may let taking 10 or 20 go with a wider error range (Well-Funded's any, Attention to Detail's 1–2, p200, p202).
	// The refusal says the range that's too wide, as the feat leaves it (F-186).
	const widest = Math.max(TAKE_ERROR_LIMIT, (take === 20 ? take20Error : take10Error) + 1);
	if (error >= widest) return { ...refuse("error"), errorLimit: widest };
	return { allowed: true, reason: null, needsApproval: allowed === "gc" };
}

/**
 * How many times the check's usual time taking 10 or 20 takes: double and
 * twenty times. A forte spares taking 10 the doubling (p99–100).
 * @param {0|10|20} take
 * @param {boolean} [forte=false]
 * @param {number} [take10Time=2] Comedy of errors makes taking 10 take 4 times as long (p408).
 * @param {number} [take20Time=20] False Start makes taking 20 take 15 times as long (p202).
 * @returns {number}
 */
export function takeTimeMultiplier(take, forte = false, take10Time = 2, take20Time = 20) {
	if (take === 20) return take20Time;
	if (take === 10) return forte ? 1 : take10Time;
	return 1;
}

/**
 * How long a check takes (p90, p99–100, p460): its listed time, times what
 * taking 10 or 20 costs and a target's disposition Priority, rounded up. A
 * time cut short (a multiplier under 1) is worked out in rounds, rounded down
 * to its minimum, as every option that shortens one says (cutTime, p31, p70).
 * @param {{count: number|null, unit: string}|null|undefined} time The check's row time.
 * @param {object} [options]
 * @param {0|10|20} [options.take=0]
 * @param {boolean} [options.forte=false]
 * @param {number} [options.take10Time=2]
 * @param {number} [options.take20Time=20]
 * @param {number} [options.priority=1] The disposition's time multiplier (Table 7.14, p460).
 * @param {number} [options.factor=1] Anything else that multiplies it, such as a Cross-Check made actively (×3, p103).
 * @param {number} [options.min=DEFAULT_TIME_MIN] The shortest a cut time may become, in seconds (Bookworm's 5
 *   minutes, p35).
 * @param {boolean} [options.up=false] A cut time rounds up instead (Assistance, p42), as a Priority's cut does (p460).
 * @returns {{count: number|null, unit: string, multiplier: number, atLeast?: number}|null} Null with no time listed.
 *   A time that varies has no count, only the multiplier on whatever it turns out to be, and when cut, the minimum
 *   (`atLeast`, in seconds) if a rule sets one.
 */
export function checkTime(time, { take = 0, forte = false, take10Time = 2, take20Time = 20, priority = 1, factor = 1, min = DEFAULT_TIME_MIN, up = false } = {}) {
	if (!time?.unit) return null;
	const multiplier = takeTimeMultiplier(take, forte, take10Time, take20Time) * priority * factor;
	if (multiplier < 1) {
		// A disposition's Priority cuts round up (p460).
		const cut = cutTime(time, multiplier, { min, up: up || priority < 1 });
		if (cut) return { ...cut, multiplier };
		if (time.count == null && min !== DEFAULT_TIME_MIN) return { count: null, unit: time.unit, multiplier, atLeast: min };
	}
	const count = time.count == null ? null : Math.ceil(time.count * multiplier);
	return { count, unit: time.unit, multiplier };
}

/** A forte adds +1, and only one applies to a check (p100). */
export const FORTE_BONUS = 1;

/** What each modifier on a check stands for; the chat card names them. Saves and Initiative checks share them. */
export const CHECK_MODIFIER_LABELS = Object.freeze([
	"ranks", "careerLevel", "attribute", "insight", "originBonus", "misc", "appearance", "forte", "synergy", "extraSynergy",
	"multitasking", "discretionary", "gear", "kit", "armor", "morale", "quality", "unnamed", "helpers", "helperCriticals",
	"conditions", "save", "initiative", "cover", "conflict", "disposition", "campaign", "organization", "interest", "consultant"
]);

/** Reasons canTake gives for refusing, and "shaken", which the roll dialog checks itself (p344). */
export const TAKE_REFUSALS = Object.freeze(["check", "error", "concentration", "passive", "opposed", "cooperative", "shaken", "campaign"]);

/**
 * @typedef {object} SkillInput
 * @property {number} ranks
 * @property {number} [misc=0]       The sheet's misc modifier (unnamed).
 * @property {number} [insight=0]    The origin's insight bonus with the skill.
 * @property {string} [insightName]  Whose it is, for the card (F-167).
 * @property {number} [appearance=0] Lifestyle Appearance, for the skills it touches (p218).
 * @property {number} resultCap      The cap at full ranks, origins included.
 * @property {number} [threatIncrease=0]
 * @property {boolean} [focusSkill=false]
 */

/**
 * @typedef {object} CheckChoices  What the roll dialog asks.
 * @property {"active"|"secret"|"passive"} [mode="active"]
 * @property {boolean} [hasFocus=true]     A focus skill's check with the right focus.
 * @property {boolean} [focusEase=false]   A missing focus costs half as much (It's All Relative, p83; M99).
 * @property {boolean} [forte=false]
 * @property {string|null} [synergy]       The skill lending synergy; its bonus comes from ranksBySkill.
 * @property {number} [discretionary=0]
 * @property {number} [gear=0]
 * @property {number} [kit=0]             The gear modifier from a kit, or the no-gear penalty (p103, p215).
 * @property {number} [capBonus=0]        A Grade III kit raises the result cap by 5 (p215).
 * @property {number} [armor=0]           The armor check penalty, on checks with the ACP tag, and a helmet's, on checks with the Vision tag (p103, p225, p235).
 * @property {number} [morale=0]
 * @property {number} [quality=0]         An NPC quality's bonus with the check (p449–453).
 * @property {number} [errorIncrease=0]   Widens the error range, as the all thumbs quality does (p448).
 * @property {number} [errorToOne=0]      Narrows it, never below 1 (checkRanges).
 * @property {number} [extraSynergy=0]     Synergy from elsewhere, such as helpers or a directed check.
 * @property {number} [synergyMax]        A synergy maximum a feat raises past +5 (Always Get Your Man, p208).
 * @property {number} [synergyBoost]      What the roller's rules add to the check's own synergy in a cooperative or
 *   directed check (Student, p27).
 * @property {number} [unnamed=0]
 * @property {number} [insightUp=0]      What Unfair Advantage adds to each insight bonus among the feat modifiers (p203).
 * @property {number} [conflict=0]        A Dramatic Conflict's Strategy and situation modifiers, which are unnamed (p365).
 * @property {number} [organization=0]    The extra investment in an organization's Economy check (Table 2.39, p152).
 * @property {{type?: string, value: number}[]} [campaignModifiers] Campaign qualities' modifiers with the check (p408–410).
 * @property {number} [interest=0]        Interests' bonus: related to a Knowledge check, or shared with the NPC a check would win over (p55).
 * @property {boolean} [multitasking=false]
 * @property {number} [resolveRanks=0]     For the multi-tasking penalty.
 * @property {{untrained?: boolean, noCap?: boolean, active?: boolean}} [hailMary]
 * @property {0|10|20} [take=0]
 * @property {{error: number, threat: number}|null} [baseRanges] The ranges the check starts from in place of a skill
 *   check's (a grapple made with a squeeze or swallow, p451); everything that widens or narrows them still counts.
 * @property {number} [conditions=0]   Conditions' penalties with the check (checkConditions in module/rules/conditions.js).
 * @property {number} [capPenalty=0]   Conditions lowering the result cap, never below 0 (p342).
 * @property {"zero"|"half"|null} [skillRule] Incompetent drops the bonus to +0, baffled halves it rounding up (p342, p344).
 * @property {boolean} [noCap] A rule lifts the result cap (The Dice are Hot, p191).
 * @property {{noCap?: boolean, allActive?: boolean, halvePenalties?: boolean}} [campaign] What the omni-competent
 *   campaign quality does (p410): no result caps, every check active, and each penalty halved.
 */

/** Modifiers that are penalties when negative, which omni-competent halves (p410); a low attribute isn't one. */
const PENALTY_LABELS = Object.freeze(["multitasking", "discretionary", "gear", "kit", "armor", "morale", "quality", "unnamed", "conflict", "conditions"]);

/**
 * Put a skill check together: the modifiers and how they stack, the ranges,
 * the cap, and what the Hail Maries cost (p65, p91–100).
 * @param {object} input
 * @param {SkillInput} input.skill
 * @param {number} input.attributeMod
 * @param {{error?: number|null}} [input.check] The Table 2.9 row, if any; checkMode resolves its modes.
 * @param {Record<string, number>} [input.ranksBySkill]           For synergy.
 * @param {CheckChoices} [input.choices]
 * @returns {{
 *   mode: string, untrained: boolean, bonus: number,
 *   modifiers: import("./modifiers.js").StackedModifier[],
 *   cap: number|null, threat: number, error: number, hailMaryCost: number,
 *   boostable: boolean, threatCost: number
 * }}
 */
export function assembleCheck({ skill, attributeMod, check = {}, ranksBySkill = {}, choices = {} }) {
	const hailMary = choices.hailMary ?? {};
	const campaign = choices.campaign ?? {};
	const chosenMode = campaign.allActive ? "active" : (choices.mode ?? "active");
	// Four dice make a passive or secret check active (p65); an active check has nothing to buy.
	const buyActive = Boolean(hailMary.active) && chosenMode !== "active";
	const mode = buyActive ? "active" : chosenMode;
	const focus = skill.focusSkill ? focusRanks(skill.ranks, choices.hasFocus ?? true, { eased: Boolean(choices.focusEase) })
		: choices.borrowedFocus ? borrowedFocusRanks(skill.ranks, choices.hasFocus ?? true, { eased: Boolean(choices.focusEase) })
			: { ranks: skill.ranks, untrained: skill.ranks === 0 };
	// The one-die Hail Mary only does something on an untrained check.
	const buyUntrained = Boolean(hailMary.untrained) && focus.untrained;

	// Student's rise to each synergy bonus gained in a cooperative or directed check, his own skill's too (p27; F-332).
	const ownSynergy = mode === "passive" || !choices.synergy ? 0 : synergyBonus(ranksBySkill[choices.synergy] ?? 0);
	const synergy = ownSynergy > 0 ? ownSynergy + Math.max(0, choices.synergyBoost ?? 0) : ownSynergy;
	// Omni-competent halves the check's penalties (p410).
	const halve = (modifier) => (PENALTY_LABELS.includes(modifier.label)
		? { ...modifier, value: campaignPenalty(modifier.value, campaign) }
		: modifier);
	const stacked = stackModifiers([
		{ label: "ranks", value: focus.ranks },
		{ label: "attribute", value: attributeMod },
		// Named for whose it is, a Basic Skill feat's or a Talent's, not "Origin" (F-167).
		{ label: "insight", type: "insight", value: skill.insight ?? 0, ...(skill.insightName ? { name: skill.insightName } : {}) },
		{ label: "misc", value: skill.misc ?? 0 },
		{ label: "appearance", value: skill.appearance ?? 0 },
		{ label: "forte", value: choices.forte ? FORTE_BONUS : 0 },
		{ label: "synergy", type: "synergy", value: synergy, skill: choices.synergy },
		{ label: "extraSynergy", type: "synergy", value: mode === "passive" ? 0 : (choices.extraSynergy ?? 0) },
		{ label: "multitasking", type: "synergy", value: choices.multitasking ? multitaskingPenalty(choices.resolveRanks ?? 0) : 0 },
		{ label: "discretionary", type: "discretionary", value: choices.discretionary ?? 0 },
		{ label: "gear", type: "gear", value: choices.gear ?? 0 },
		{ label: "kit", type: "gear", value: choices.kit ?? 0 },
		{ label: "armor", value: choices.armor ?? 0 },
		{ label: "morale", type: "morale", value: choices.morale ?? 0 },
		// An NPC quality's bonus with the check, such as fearless with Morale (p449).
		{ label: "quality", value: choices.quality ?? 0 },
		{ label: "unnamed", value: choices.unnamed ?? 0 },
		{ label: "conflict", value: choices.conflict ?? 0 },
		{ label: "conditions", value: choices.conditions ?? 0 },
		// A target's disposition (p459), diplomatic's +1 included.
		{ label: "disposition", value: choices.disposition ?? 0 },
		// Campaign qualities' own modifiers, each with its type (black and white, catch phrase, paranoid; p408–410).
		...(choices.campaignModifiers ?? []).filter((modifier) => modifier.value).map((modifier) => ({ label: "campaign", ...modifier })),
		{ label: "organization", value: choices.organization ?? 0 },
		// An Interest shared with the NPC the check would win over (p55).
		{ label: "interest", value: choices.interest ?? 0 },
		// Feats' and class abilities' modifiers, each with its source's name (module/rules/feat-rules.js), every insight bonus
		// among them raised by Unfair Advantage (p203; M111). A synergy bonus is never granted to a passive check (p94),
		// a feat's no more than a skill's (F-100), unless it's granted to that check by name (`passive`: Mingling Basics'
		// crowd with Stealth, which is always passive, p197).
		...raisedInsight((choices.featModifiers ?? []).filter((modifier) => !(mode === "passive" && modifier.type === "synergy" && modifier.value > 0 && !modifier.passive)), choices.insightUp)
	].map(halve), synergyRanges(choices.synergyMax));
	// Incompetent and baffled act on the whole bonus, after everything else (p342, p344).
	let bonus = stacked.total;
	let modifiers = stacked.modifiers;
	const target = choices.skillRule === "zero" ? 0 : choices.skillRule === "half" ? Math.ceil(bonus / 2) : bonus;
	if (target !== bonus) {
		modifiers = [...modifiers, { label: "conditions", value: target - bonus, applied: true }];
		bonus = target;
	}

	const { threat, error } = checkRanges({
		threatIncrease: (skill.threatIncrease ?? 0) + (choices.threatIncrease ?? 0),
		errorIncrease: choices.errorIncrease ?? 0,
		errorToOne: choices.errorToOne ?? 0,
		untrained: focus.untrained,
		hailMary: buyUntrained,
		...(focus.eased ? { untrainedError: Math.floor(UNTRAINED_ERROR / 2) } : {}),
		multitasking: Boolean(choices.multitasking),
		baseError: choices.baseRanges?.error ?? check.error ?? BASE_ERROR,
		baseThreat: choices.baseRanges?.threat ?? BASE_THREAT
	});
	const hailMaryCost = (buyUntrained ? HAIL_MARY.untrained : 0)
		+ (hailMary.noCap ? HAIL_MARY.noCap : 0)
		+ (buyActive ? HAIL_MARY.active : 0);

	return {
		mode,
		untrained: focus.untrained,
		bonus,
		modifiers,
		cap: hailMary.noCap || campaign.noCap || choices.noCap ? null : Math.max(0, skill.resultCap + (choices.capBonus ?? 0) + (choices.capPenalty ?? 0)),
		threat,
		error,
		hailMaryCost,
		// Passive checks and taking 10 or 20 can't be boosted (p91, p99–100).
		boostable: mode !== "passive" && !choices.take,
		// A check whose critical success needs more dice (Accomplishment's 2, p148; M116), and multi-tasking's one more (p100).
		threatCost: Math.max(THREAT_COST, check.criticalMinDice ?? 0) + (choices.multitasking ? MULTITASKING_THREAT_COST : 0)
	};
}

/**
 * Put a Knowledge check together (p101): Career Level + Int modifier, with
 * a synergy bonus from whichever one skill the GC picks. It's passive, has
 * the usual ranges unless the GC moves them and, with no ranks behind it, no
 * result cap.
 * @param {object} input
 * @param {number} input.careerLevel
 * @param {number} input.intMod
 * @param {number} [input.insight=0]      Origin insight to Knowledge checks.
 * @param {string} [input.insightName]    Whose it is, for the card (F-167).
 * @param {number} [input.bonus=0]        Origin bonuses with no type (Brainy, Jack-of-all-Trades, p20, p25), which stack
 *   with an insight bonus such as Photographic Memory's (p202).
 * @param {number} [input.synergyRanks=0] Ranks in the skill the GC picked.
 * @param {CheckChoices} [input.choices]  Only the modifiers and the threat and error increases are used.
 */
export function assembleKnowledgeCheck({ careerLevel, intMod, insight = 0, insightName = "", bonus = 0, synergyRanks = 0, choices = {} }) {
	const stacked = stackModifiers([
		{ label: "careerLevel", value: careerLevel },
		{ label: "attribute", value: intMod },
		{ label: "insight", type: "insight", value: insight, ...(insightName ? { name: insightName } : {}) },
		{ label: "originBonus", value: bonus },
		{ label: "synergy", type: "synergy", value: synergyBonus(synergyRanks), skill: choices.synergy },
		{ label: "discretionary", type: "discretionary", value: choices.discretionary ?? 0 },
		{ label: "unnamed", value: choices.unnamed ?? 0 },
		// Interests related to the topic, +1 each (p55).
		{ label: "interest", value: choices.interest ?? 0 },
		// Feats' and class abilities' modifiers (module/rules/feat-rules.js).
		...(choices.featModifiers ?? [])
	]);
	const { threat, error } = checkRanges({
		threatIncrease: choices.threatIncrease ?? 0, errorIncrease: choices.errorIncrease ?? 0, errorToOne: choices.errorToOne ?? 0
	});
	return {
		mode: "passive",
		untrained: false,
		bonus: stacked.total,
		modifiers: stacked.modifiers,
		cap: null,
		threat,
		error,
		hailMaryCost: 0,
		boostable: false,
		threatCost: THREAT_COST
	};
}

/**
 * @typedef {object} CheckInput
 * @property {number} natural       The d20, or 10 or 20 when taking it.
 * @property {number} bonus         Every modifier, already stacked.
 * @property {number|null} cap      Result cap; null for none, as with Knowledge checks.
 * @property {number} threat        Lowest natural roll that threatens (see checkRanges).
 * @property {number} error         Highest natural roll that errs.
 * @property {number|null} [dc]     Null while the DC is unknown.
 * @property {number} [boost=0]     Action dice added after the roll.
 * @property {0|10|20} [take=0]
 * @property {boolean} [noCap=false] A Hail Mary lifted the cap (p65).
 * @property {boolean} [threatLiftsCap=true] Whether a threat lifts the cap (p90). Not in a Dramatic Conflict's opposed
 *   check, where threats have no effect (p365).
 * @property {number} [triumphAt=75] The result that makes a Triumph; common and rare spectacle move it (p408, p410).
 */

/**
 * @typedef {object} CheckOutcome
 * @property {number} raw          natural + bonus.
 * @property {boolean} capped      Whether the cap cut the result down.
 * @property {number} result       The final result, action dice included.
 * @property {boolean|null} success Null while the DC is unknown.
 * @property {boolean} threat      A threat was rolled and the check didn't fail.
 * @property {boolean} error       An error: the check failed on a roll in the
 *   error range, or the result is negative. Also true while the DC is unknown,
 *   since a roll in the error range errs if it fails.
 * @property {boolean} triumph     A result of 75 or more that didn't fail (p99).
 */

/**
 * Work out a check's outcome (p91, p98–99).
 *
 * - A roll in the threat range lifts the cap only once the check succeeds
 *   under it (p98), so a cap below the DC can't be beaten.
 * - Action dice go on after the cap. The book says so for a result that
 *   started above the cap (p91); we read it as true for every boosted result,
 *   so boosting never lowers the total.
 * - Taking 10 or 20 can't threaten (p99).
 * - A total of 75 or more is a Triumph whatever the skill rank (p90's third
 *   exception to the cap), on a check that succeeds (p99). The total is the
 *   one the page's Example 2 works out: the capped result plus the action
 *   dice ("to 40, not 41"). So ranks never bar a Triumph, but what a roll
 *   stood over its cap doesn't count toward the 75.
 * @param {CheckInput} input
 * @returns {CheckOutcome}
 */
export function resolveCheck({
	natural, bonus, cap, threat, error, dc = null, boost = 0, take = 0, noCap = false, triumphAt = TRIUMPH_RESULT, naturalFloor = 0, threatLiftsCap = true
}) {
	// A feat may count a low roll as higher, but never an error, and it never makes a threat (Practice Makes Perfect, p202).
	const raw = (naturalFloor && !take && natural > error ? Math.max(natural, naturalFloor) : natural) + bonus;
	const threatRolled = !take && natural >= threat;
	// Success is judged under the cap; a threat lifts it only on a check that succeeds (p98; F-050). While the DC is
	// unknown, a rolled threat shows the uncapped result and the GC judges it.
	const cut = cap != null && !noCap && raw > cap;
	const success = dc == null ? null : (cut ? cap : raw) + boost >= dc;
	const capped = cut && !(threatRolled && threatLiftsCap && success !== false);
	const result = (capped ? cap : raw) + boost;
	return {
		raw,
		capped,
		result,
		success,
		threat: threatRolled && success !== false,
		error: success !== true && (natural <= error || result < 0),
		triumph: result >= triumphAt && success !== false
	};
}

/**
 * Rank the sides of an opposed check (p93): highest result first; when a tie
 * needs breaking, the higher bonus, then a d20 roll-off.
 * @template {{result: number, bonus: number, rollOff?: number}} Side
 * @param {Side[]} sides
 * @param {object} [options]
 * @param {boolean} [options.breakTies=true] False where equal results can simply tie, as in a race.
 * @returns {Side[][]} Places, best first; each place holds the sides tied there.
 */
export function rankOpposed(sides, { breakTies = true } = {}) {
	const keys = breakTies ? ["result", "bonus", "rollOff"] : ["result"];
	const compare = (a, b) => {
		for (const key of keys) {
			const diff = (b[key] ?? 0) - (a[key] ?? 0);
			if (diff) return diff;
		}
		return 0;
	};
	const places = [];
	for (const side of [...sides].sort(compare)) {
		const last = places.at(-1);
		if (last && compare(last[0], side) === 0) last.push(side);
		else places.push([side]);
	}
	return places;
}

/**
 * The DC each helper in a cooperative check needs (p93): 15 if the task has
 * a DC, otherwise the leader's result − 10, but never below 15.
 * @param {object} options
 * @param {number|null} options.dc
 * @param {number} options.leaderResult
 * @returns {number}
 */
export function helperDc({ dc, leaderResult }) {
	return dc == null ? Math.max(HELPER_DC, leaderResult - 10) : HELPER_DC;
}

/**
 * What the helpers in a cooperative check add to the leader's result (p93):
 * a synergy bonus of 1 per helper who succeeds (at most +5), and an unnamed +1
 * for each critical success. One critical failure ruins the task. A feat may raise the leader's synergy maximum (p208).
 * @param {{success: boolean, critical?: boolean, criticalFailure?: boolean}[]} helpers
 * @param {number} [max=MAX_HELPER_SYNERGY]
 * @returns {{synergy: number, unnamed: number, ruined: boolean}}
 */
export function cooperativeBonus(helpers, max = MAX_HELPER_SYNERGY) {
	return {
		synergy: Math.min(Math.max(MAX_HELPER_SYNERGY, max), helpers.filter((helper) => helper.success).length),
		unnamed: helpers.filter((helper) => helper.critical).length,
		ruined: helpers.some((helper) => helper.criticalFailure)
	};
}

/**
 * How many helpers a check allows (Table 2.9, p105–107).
 * @param {boolean|number|string} cooperative The check's entry: false, true, a number, "cha" or "special".
 * @param {number} leaderChaMod
 * @returns {number|null} Infinity for no limit; null when the check's description decides.
 */
export function maxHelpers(cooperative, leaderChaMod) {
	if (cooperative === false) return 0;
	if (cooperative === true) return Infinity;
	if (typeof cooperative === "number") return cooperative;
	if (cooperative === "cha") return Math.max(0, leaderChaMod);
	return null;
}

/**
 * Who rolls a team check (p93): the highest bonus when one success is enough
 * for everyone, the lowest when everyone must succeed. Ties are the team's
 * choice, so every tied member is returned. A member whose own bonus may stand
 * in for the team's (`standIn`: Interpreter, Trust Me…, p75, p83) rolls in its
 * place when theirs is higher; with several, the highest of them (p75).
 * @template {{bonus: number, standIn?: boolean}} Member
 * @param {Member[]} members
 * @param {"best"|"worst"} need
 * @returns {Member[]}
 */
export function teamRollers(members, need) {
	if (!members.length) return [];
	const pick = need === "worst" ? Math.min : Math.max;
	const target = pick(...members.map((member) => member.bonus));
	const standing = members.filter((member) => member.standIn && member.bonus > target);
	if (standing.length) {
		const best = Math.max(...standing.map((member) => member.bonus));
		return standing.filter((member) => member.bonus === best);
	}
	return members.filter((member) => member.bonus === target);
}

/**
 * Whether a watcher gains from a directed check: the tutor needs at least 4
 * more ranks (p94). The watcher gains a +2 synergy bonus.
 * @param {number} tutorRanks
 * @param {number} watcherRanks
 * @returns {boolean}
 */
export function benefitsFromDirected(tutorRanks, watcherRanks) {
	return tutorRanks - watcherRanks >= 4;
}

/** A successful directed check's synergy bonus (p94). */
export const DIRECTED_SYNERGY = 2;
