/**
 * The state a check's chat card keeps, and the changes it allows (p63–64,
 * p98). Pure functions with no Foundry dependency: the card stores this state
 * in a message flag, and every client works out the same buttons from it.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { moveDc } from "./campaign-qualities.js";
import { resolveCheck } from "./checks.js";
import { coverTakesHit } from "./combat.js";
import { FLUID_EVENTS, failedSaveFluid } from "./initiative.js";
import { stackModifiers, synergyRanges, wholeNumber } from "./modifiers.js";
import { honorablePenalized } from "./standing.js";
import { declaredResult, rescuedOutcome, skippedResult, succeedsAnyway } from "./sure-success.js";
import { whackedOutcome } from "./workshop.js";
import { keptOutcome } from "./kept-results.js";
import { cardChange, cardChanges, d20Face, rolledAgain } from "./card-changes.js";
// The rules modules that register a feature's card changes as they load (module/rules/card-changes.js), imported so
// the changes are there wherever changeCard runs. sure-success.js and workshop.js, imported above, register theirs too.
import "./chance.js";
import "./class-abilities.js";
import "./guarding.js";

/**
 * @typedef {object} CardState
 * @property {number} natural
 * @property {number} bonus
 * @property {number|null} cap
 * @property {number} threat         Lowest natural roll that threatens.
 * @property {number} error          Highest natural roll that errs.
 * @property {number|null} dc
 * @property {0|10|20} take
 * @property {string} mode           "active", "secret" or "passive".
 * @property {boolean} boostable
 * @property {number} threatCost     Dice to activate the threat.
 * @property {number[]} boosts       Each boost's total, in order.
 * @property {number} threatDice     Dice spent activating the threat; 0 if not.
 * @property {number} errorDice      Dice spent activating the error; 0 if not.
 * @property {string} [errorBy]      Who activated the error.
 * @property {string} [errorFrom]    The UUID of the agent who activated it; empty for the GC (Fortune's Fool, p191).
 * @property {object[]} [modifiers]  The stacked modifiers behind `bonus`.
 * @property {number} [perDie=1]     Dice rolled per die spent on a boost: 2 when an ability doubles them.
 * @property {{synergy: number, unnamed: number, ruined: boolean}} [cooperative] What helpers add (p93).
 * @property {{message: string, role: string}} [group] The group check this roll belongs to.
 * @property {{message: string}} [rollRequest] The GC's roll request this roll answers (module/chat/request-card.js).
 * @property {boolean} [noCriticals]  Saves and Initiative checks, which can't threaten or err (p325, p349).
 * @property {boolean} [noCritical]   The roller's threats can't be activated: a standard NPC without the treacherous quality (p331).
 * @property {number} [errorCost=1]   Dice the opponent must spend to activate an error (p303–304).
 * @property {number} [synergyMax]     The check's synergy maximum, when a feat raises it past +5 (p208).
 * @property {number|null} [errorLimit] Most dice that may go into the error in all: 2 under comedy of errors (p408).
 * @property {boolean} [anyError]   An error may be activated though the result succeeds, failing it (All or Nothing, p191).
 * @property {number} [boostCap]     What each boost adds to the result cap, to 60 at most (Well-Rounded, p203).
 * @property {number} [capMax]       The highest the result cap may go, boosts or not (a recording's result, p288).
 * @property {number} [strayCost]    Dice more for an attack's critical misses that hit someone else (Safe Attack, p71).
 * @property {{ref: string, name: string, dice: number, failedOnly: boolean}[]} [rerolls] The roller's re-rolls this
 *   check may take, once (Perfect Skill Mastery, Meticulous, p87, p202; module/actions/rerolls.js).
 * @property {{natural: number, name: string}} [rerolled] The roll a re-roll replaced, and whose it was.
 * @property {boolean} [threatActivated] A threat activated for no dice (a laser, p340).
 * @property {boolean} [errorActivated]  An error activated for no dice (an unreliable weapon, p304).
 * @property {{roll: number, held: boolean}} [errorGuard] Clockwork Action's 1d6 on an error; held (even), the error can't
 *   be activated (p318; M119).
 * @property {{result: number, from: string, until: number}} [kept] An earlier critical success's result, kept without
 *   rolling (p148–170; module/rules/kept-results.js).
 * @property {{by: string}} [grantedThreat] A threat an opponent's Resist error handed this check (p151, p161).
 * @property {object} [attack]        An attack's weapon, target and damage (module/actions/attack.js).
 * @property {object} [save]          A saving throw's save, reason and what failing it does (module/actions/damage.js).
 * @property {object} [initiative]    An Initiative check's combat and combatant.
 * @property {{change: number, minimum: number|null}} [dcShift] How the campaign moves this skill check's DC
 *   (campaignDcShift, p408–409), for a DC the GC sets on the card too.
 * @property {number|null} [dcTyped]  The DC as typed, before composeDc's parts (a build's Size, what's added, the
 *   campaign) moved it.
 * @property {number} [dcMultiplier] What a Large or bigger build multiplies the DC by (p103), a DC set later too.
 * @property {number} [addedDc]      Added to the DC typed, now or set later: what lingers from an earlier check, a rule's
 *   change, an organization's Image (p108, p196, p394).
 * @property {boolean} [autoCritical] Bloodbath: a player or special character's threat on a hit is a critical
 *   unless they pay 1 die (p408).
 * @property {boolean} [criticalDeclined] The attacker paid to keep bloodbath's critical from happening.
 * @property {{bonus: number, rounds: number, used?: boolean}} [catchPhrase] What the roller's catch phrase
 *   gives on a threat, once a session (p408).
 * @property {{uuid: string, name: string}} [target] The character the check is aimed at, for disposition shifts (p457–460).
 * @property {boolean} [triumphShared] The GC has shifted witnesses' dispositions for this Triumph (p99).
 * @property {{dice: number, applied?: boolean}} [honorable] A Bribe's target the GC may make honorable, and at
 *   what price (p123); absent under corrupt (p408).
 * @property {number} [imageDc]       What an organization's Image adds to the DC of a check aimed at it (Table 6.20), on
 *   cards rolled before it joined `addedDc`.
 * @property {number[]} [dcBoosts]    What the GC's dice added to the DC (p399, p426), or to an NPC's Defense against
 *   this attack in a dramatic scene (p426), in order.
 * @property {{organization: string, cost: number, founding: boolean, applied?: boolean}} [economy] An Economy check
 *   building an organization, and whether the GC has applied its outcome (p152).
 * @property {{kind: string, by: "gm"|"owner", applied?: boolean, noDc?: boolean, tiers?: string[]}} [apply] What a settled check does to
 *   the body or a patient (M26: Medicine, R&R, Bind, Escape, the boosts, Concentration), for the GC or the roller's
 *   owner to carry out once. `noDc` lets a check with no DC (Bind) settle on its roll alone. `tiers` limits it to the
 *   result tiers that do something.
 */

/**
 * The parts of a card with no threat, error or critical result that action
 * dice may still boost: saves and Initiative checks (p325, p349).
 */
export const PLAIN_CHECK = Object.freeze({
	cap: null,
	threat: 21,
	error: 0,
	take: 0,
	mode: "active",
	boostable: true,
	noCriticals: true,
	threatCost: 1
});

/**
 * The modifiers with a cooperative check's helpers added: their synergy
 * doesn't stack with the leader's own, and each critical adds an unnamed +1
 * (p93).
 * @param {CardState} state
 * @returns {{bonus: number, modifiers: import("./modifiers.js").StackedModifier[]}}
 */
export function cardModifiers(state) {
	const help = state.cooperative;
	if (!help) return { bonus: state.bonus, modifiers: state.modifiers };
	const { total, modifiers } = stackModifiers([
		...state.modifiers,
		{ label: "helpers", type: "synergy", value: help.synergy },
		{ label: "helperCriticals", value: help.unnamed }
	], synergyRanges(state.synergyMax));
	return { bonus: total, modifiers };
}

/**
 * An honorable NPC (p123): the GC spends 1 die for a special character or 2
 * for a standard one, and bribing them is 15 harder with 2 more error range.
 */
export const HONORABLE = Object.freeze({ dc: 15, error: 2, dice: { special: 1, standard: 2 } });

/**
 * @param {CardState} state
 * @returns {number} What the GC's dice have added to the card's DC or Defense (p399, p426).
 */
export const dcBoostTotal = (state) => (state.dcBoosts ?? []).reduce((sum, value) => sum + value, 0);

/**
 * A card's DC from the DC typed for it (the dialog's, the GC's on the card, or a situation's), in the one order the
 * roll and the card's Set DC both use: a Large or bigger build multiplies it (p103), what lingers or a rule adds comes
 * on (`addedDc`: a Balance error's +5, Equilibrium Mastery's −5, an organization's Image, p108, p196, p394; `imageDc` on
 * cards rolled before the Image joined `addedDc`), the campaign moves it (`dcShift`, p408–409), then an honorable bribe's
 * +15 (p123) and the GC's dice (p399, p426).
 * @param {number|null} typed
 * @param {object} [parts] As the card holds them.
 * @param {number} [parts.dcMultiplier=1]
 * @param {number} [parts.addedDc=0]
 * @param {number} [parts.imageDc=0]
 * @param {{change: number, minimum: number|null}|null} [parts.dcShift]
 * @param {{dice: number, applied?: boolean, waived?: boolean}|null} [parts.honorable]
 * @param {number[]} [parts.dcBoosts]
 * @returns {number|null} Null while there's no DC.
 */
export function composeDc(typed, { dcMultiplier = 1, addedDc = 0, imageDc = 0, dcShift = null, honorable = null, dcBoosts = [] } = {}) {
	if (typed == null) return null;
	return moveDc(typed * (dcMultiplier || 1) + (addedDc ?? 0) + (imageDc ?? 0), dcShift)
		+ (honorablePenalized(honorable) ? HONORABLE.dc : 0) + dcBoostTotal({ dcBoosts });
}

/**
 * The DC as the GC typed it, to show again in Set DC/Defense. A card that
 * never stored one (an attack, a quick check) has what composeDc adds without
 * a campaign shift taken back off (what lingers, an Image, an honorable target
 * and the GC's dice), since changeCard adds them again.
 * @param {CardState} state
 * @returns {number|null}
 */
export function typedDc(state) {
	if (state.dcTyped !== undefined) return state.dcTyped;
	if (state.dc == null) return null;
	return state.dc - (state.addedDc ?? 0) - (state.imageDc ?? 0) - (honorablePenalized(state.honorable) ? HONORABLE.dc : 0) - dcBoostTotal(state);
}

/**
 * Whether the GC may spend another die raising a card's DC (p399, p426).
 * A skill check's DC takes up to `limit` d12s, before the roller does anything
 * with the roll, as the book has the GC decide before the check. In a dramatic
 * scene an attack that hit an NPC may have its Defense raised by any number of
 * dice, until it misses or its damage is rolled; the caller gives Infinity
 * then, and 0 for an attack it may not.
 * @param {CardState} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @param {number} limit
 * @returns {boolean}
 */
export function canBoostDc(state, outcome, limit) {
	if (!(limit > 0) || state.save || state.initiative) return false;
	if (state.attack) return outcome.success === true && !state.attack.damageMessage && !state.attack.targets?.length && state.dc != null;
	const untouched = !state.boosts.length && !state.threatDice && !state.errorDice && !state.threatActivated && !state.errorActivated;
	return untouched && (state.dcBoosts?.length ?? 0) < limit;
}

/**
 * How many more dice may go into a card's error (comedy of errors, p408).
 * @param {CardState} state
 * @returns {number} Infinity with no limit.
 */
export const errorDiceLeft = (state) => (state.errorLimit == null ? Infinity : Math.max(0, state.errorLimit - state.errorDice));

/** The highest result cap Well-Rounded's boosts may lift a check's to (p203). */
export const BOOST_CAP_MAX = 60;

/**
 * A card's result cap, lifted by each boost when the roller's rules say so (Well-Rounded's 10 a boost, at most 60,
 * p203). A cap already past 60 stays, and none goes past the card's `capMax` (a recording's result, p288).
 * @param {CardState} state
 * @returns {number|null}
 */
export function boostedCap(state) {
	if (state.cap == null || !(state.boostCap > 0) || !state.boosts?.length) return state.cap;
	const highest = Number.isFinite(state.capMax) ? Math.min(BOOST_CAP_MAX, state.capMax) : BOOST_CAP_MAX;
	return Math.max(state.cap, Math.min(highest, state.cap + state.boostCap * state.boosts.length));
}

/**
 * A card's outcome and what may happen next.
 * @param {CardState} state
 */
export function cardOutcome(state) {
	const outcome = forcedOutcome(state);
	// A conflict's opposed check whose round has been settled takes no more boosts (M157).
	return state.conflict?.settled ? { ...outcome, canBoost: false } : outcome;
}

/**
 * A card's outcome with what's been forced on it: a forgone threat, an Abort, a Chance feat's miss.
 * @param {CardState} state
 */
function forcedOutcome(state) {
	const rolled = rolledOutcome(state);
	// A threat given up for Misfortune is no longer activated (p192; M110).
	const outcome = state.attack?.criticalForgone && !rolled.critical ? { ...rolled, canActivateThreat: false } : rolled;
	// A check "Abort!" took back (p50; M109): its error can't be activated, and nothing more is spent on it.
	if (state.aborted) return { ...outcome, canBoost: false, canActivateThreat: false, canActivateError: false };
	// A hit a Chance feat turned into a miss (Lucky Break, Peculiar Dodge, p192; M110): no hit, threat or critical, and
	// nothing more to spend on it.
	// So is a skill check aimed at the holder that Lucky Break made fail (p192; M138).
	if (!state.attack?.forcedMiss && !state.forcedFail) return outcome;
	return {
		...outcome, success: false, threat: false, triumph: false, critical: false, criticalDice: 0, autoCritical: false, canDecline: false,
		canBoost: false, canActivateThreat: false
	};
}

/**
 * A card's outcome as its roll and what was spent on it make it (cardOutcome).
 * @param {CardState} state
 */
function rolledOutcome(state) {
	const boost = state.boosts.reduce((sum, value) => sum + value, 0);
	const { bonus } = cardModifiers(state);
	// Long Con sets the result to the DC + 1, with no error or threat (p70); against an opposing result, the conflict
	// sets it (module/rules/sure-success.js sureRound).
	// Its result can't be an error or a threat, even before the round sets it, and boosting it does nothing.
	// A skipped check succeeds with its result counted as the DC, and no die (Master Cracker and its kin; M108).
	const skipped = state.skipped && !state.attack ? skippedResult(state.dc) : null;
	// A kept result stands as it was, with no die (an earlier critical success, p148–170; M116).
	const kept = state.kept && !state.attack && !skipped ? keptOutcome(state.kept.result, state.dc) : null;
	const longCon = Boolean((state.declared || skipped || kept) && !state.attack);
	const declared = skipped ?? kept ?? (longCon ? declaredResult(state.dc) : null);
	// Threats do nothing in a Dramatic Conflict's opposed check, so they don't lift its cap either (p365, p90).
	const threatLiftsCap = !(state.conflict && !state.conflict.prompt);
	const rolled = declared ?? resolveCheck({ ...state, cap: boostedCap(state), bonus, boost, threatLiftsCap });
	// An opponent's Resist error counts as a threat on this check (p151, p161; M116).
	const resolved = state.grantedThreat && !longCon && rolled.success !== false ? { ...rolled, threat: true } : rolled;
	// All or Nothing: a roll in the error range errs even when the result succeeds (p191), though not a set result.
	const erred = !longCon && state.anyError && !state.take && state.natural <= state.error ? { ...resolved, error: true } : resolved;
	// Saves and Initiative checks never threaten or err (p325, p349).
	const plain = state.noCriticals || longCon ? { ...erred, threat: false, error: false, triumph: false } : erred;
	// All Over the World and its kin: a failure without an error succeeds when the DC is low enough, at the lowest grade
	// of success, its result counted as the DC (p34, p38); "Put Your Backs Into It!" against a DC only (p74).
	const rescued = succeedsAnyway({
		autoSucceed: Math.max(Number(state.autoSucceed) || 0, Number(state.autoSucceedDc) || 0), success: plain.success, error: plain.error, against: state.dc
	});
	// Manual Adjustment's whack reverses a failure, even an error not yet activated, at the lowest grade (p52–53; M84).
	const whacked = Boolean(state.whacked) && plain.success === false && state.dc != null && Number(state.dc) <= Number(state.manualAdjustment);
	const outcome = whacked ? whackedOutcome(plain, state.dc) : rescued ? rescuedOutcome(plain, state.dc) : plain;
	// Bloodbath turns a player or special character's threat on a hit into a critical unless they pay (p408).
	const bloodbath = Boolean(state.attack && state.autoCritical && outcome.threat && outcome.success === true && !state.noCritical);
	const autoCritical = bloodbath && !state.criticalDeclined;
	// A Triumph with an attack counts as a 1-die critical hit, and more dice may follow (p333).
	// A Coup de Grace's critical comes free on a hit (p358).
	const freeDice = state.attack && (outcome.triumph || autoCritical || (state.attack.freeCritical && outcome.success === true)) ? 1 : 0;
	const critical = state.threatDice > 0 || Boolean(state.threatActivated) || freeDice > 0;
	const criticalFailure = state.errorDice > 0 || Boolean(state.errorActivated);
	// An error activated on a success makes it a critical failure or miss after all (All or Nothing, p191).
	const failedAnyway = criticalFailure && state.anyError && outcome.success === true;
	return {
		...outcome,
		...(failedAnyway ? { success: false, threat: false, triumph: false } : {}),
		bonus,
		// The result before any helpers joined in, which sets their DC (p93).
		baseResult: state.cooperative ? resolveCheck({ ...state, boost, threatLiftsCap }).result : outcome.result,
		ruined: Boolean(state.cooperative?.ruined),
		boost,
		critical,
		criticalDice: state.threatDice + freeDice,
		autoCritical,
		// The attacker may still pay 1 die to hold bloodbath's critical back, before adding dice of their own.
		canDecline: autoCritical && !outcome.triumph && state.threatDice === 0,
		criticalFailure,
		// Boosting stops once an error has been activated (p64), and a check taken as 10 or 20 is never boosted (p91).
		canBoost: state.boostable && !state.take && !longCon && !criticalFailure,
		// The roller turns a threat into a critical with 1 die or more (p64, p98), and may add more after. A
		// standard NPC's threats stay threats unless it's treacherous (p331).
		canActivateThreat: (outcome.threat || freeDice > 0) && !criticalFailure && !state.noCritical,
		// The opponent decides on an error before the roller boosts (p64), and may add more after, up to any limit.
		// Clockwork Action's even die keeps an error from being activated at all (p318; M119).
		canActivateError: criticalFailure ? errorDiceLeft(state) > 0
			: outcome.error && !critical && !state.boosts.length && errorDiceLeft(state) >= (state.errorCost ?? 1) && !state.errorGuard?.held
	};
}

/**
 * The fluid Initiative a card has earned its roller (Table 5.2, p326): an
 * attack's own costs (Kick, a Called Shot, an untrained weapon…), +10 for a
 * Triumph and −2 per die the opponent spent on a critical miss, or on any
 * other check's critical failure; a failed save's −2, or −5 against stress
 * or explosive damage. Each is worked out again whenever the card changes,
 * since a boost can turn a failure around.
 * @param {CardState} state
 * @param {object} [outcome] The card's outcome, when the caller has it already.
 * @returns {{event: string, value: number}[]}
 */
export function cardFluid(state, outcome = state ? cardOutcome(state) : null) {
	if (!state || state.initiative) return [];
	if (state.save) {
		if (outcome.success !== false) return [];
		return [failedSaveFluid(state.save.against, state.save.consequence)];
	}
	const entries = [...(state.attack?.fluid ?? [])];
	if (state.attack && outcome.triumph) entries.push({ event: "triumph", value: FLUID_EVENTS.triumph.value });
	// A hit that raises the attacker's count (Gunplay, p85).
	if (state.hitFluid?.value && outcome.success === true) entries.push({ event: "other", value: state.hitFluid.value, label: state.hitFluid.label ?? "" });
	if (state.errorDice > 0) entries.push({ event: "criticalMiss", value: FLUID_EVENTS.criticalMiss.value * state.errorDice });
	return entries;
}

/**
 * Whether an attack card's attack lands on its target's cover (p347): it
 * missed only because of the cover, or the target is behind total cover.
 * @param {CardState} state
 * @param {ReturnType<typeof cardOutcome>} [outcome]
 * @returns {boolean}
 */
export function coverHitOf(state, outcome = cardOutcome(state)) {
	const cover = state?.attack?.target?.cover ?? 0;
	if (!cover || state.dc == null || state.attack.targets?.length) return false;
	return coverTakesHit({ result: outcome.result, defense: state.dc - cover, cover, hit: outcome.success });
}

/**
 * Whether an attack card's hit on the cover is ignored: the cover is Horde Basics' personal cover (p176; M80).
 * @param {CardState} state
 * @param {ReturnType<typeof cardOutcome>} [outcome]
 * @returns {boolean}
 */
export const coverHitIgnoredOf = (state, outcome = cardOutcome(state)) => Boolean(state?.attack?.target?.coverIgnored) && coverHitOf(state, outcome);

/**
 * Whether damage may be rolled from an attack card: a hit, or a hit on the
 * cover, which takes the damage first (p347), unless the cover ignores it (Horde Basics, p176).
 * @param {CardState} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {boolean}
 */
const damageDue = (state, outcome) => Boolean(state?.attack) && !state.attack.lockOn && !state.attack.noDamage
	&& (outcome.success === true || (coverHitOf(state, outcome) && !state.attack.target?.coverIgnored));

/** A 1-minute Medicine/First Aid check against this stops bleeding (p342). */
export const FIRST_AID_BLEEDING_DC = 20;

/**
 * Whether a check card can still stop a character bleeding: a First Aid
 * check of 20 or more (p342).
 * @param {CardState|null} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {boolean}
 */
export function stopsBleeding(state, outcome) {
	return state?.skill === "medicine" && state.check === "firstAid" && !state.bleedingStopped && outcome.result >= FIRST_AID_BLEEDING_DC;
}

/**
 * Whether a Notice or Search check aimed at someone wearing hidden or disguised armor is still to be compared with
 * its DCs (p227, module/actions/field-gear.js): once rolled, and only once.
 * @param {CardState|null} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {boolean}
 */
export function armorSpotDue(state, outcome) {
	return Boolean(state?.armorSpot?.armor?.length) && !state.armorSpot.done && outcome.result != null;
}

/**
 * Whether a check's result is still to be carried out (the `apply` part): once it has settled, or at once for a
 * check with no DC.
 * @param {CardState|null} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {boolean}
 */
export function applyDue(state, outcome) {
	if (!state?.apply || state.apply.applied) return false;
	// Some results only matter when the check fails, such as a Jump's skid (p110).
	if (state.apply.onFailure && outcome.success !== false && !outcome.criticalFailure) return false;
	// Some matter only at some tiers, such as a build Challenge's threat or error (module/actions/building.js).
	if (state.apply.tiers && !state.apply.tiers.includes(resultTier(outcome, { noDc: Boolean(state.apply.noDc) }))) return false;
	return outcome.success !== null || Boolean(state.apply.noDc);
}

/**
 * The cheaper critical successes a card still offers (Shill, p70; M106): its `threatCuts`, once the check has
 * succeeded, until one is taken.
 * @param {CardState|null} state
 * @param {{success: boolean|null}} outcome
 * @returns {{ref: string, name: string, value: number}[]}
 */
export function threatCutsLeft(state, outcome) {
	if (!state?.threatCuts?.length || state.threatCut || outcome?.success !== true) return [];
	return state.threatCuts;
}

/**
 * The card's own changes a player may ask the GM to record on a card they don't own, such as one the GM rolled for
 * their agent; setting the DC and applying a failed save are the GM's own business. A feature's registered change says
 * so itself (`player`, module/rules/card-changes.js).
 */
export const PLAYER_CHANGES = Object.freeze([
	"boost", "threat", "error", "damage", "contact", "declineCritical", "catchPhrase", "featReaction", "applyResult", "flatFooted", "reroll"
]);

/**
 * Whether a player may ask the GM to record a change: one of the card's own `PLAYER_CHANGES`, or a registered
 * change marked `player`.
 * @param {string} type
 * @returns {boolean}
 */
export const isPlayerChange = (type) => PLAYER_CHANGES.includes(type) || Boolean(cardChange(type)?.player);

/**
 * Whether rolling an attack's damage now would settle a threat its roller could still make critical (p331; M217).
 * @param {CardState|null} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {boolean}
 */
export const forgoesCritical = (state, outcome) => Boolean(state?.attack) && Boolean(outcome.canActivateThreat) && !outcome.critical
	&& !state.attack.damageMessage;

/**
 * Whether a Flat-Footed-tagged check made in a fight should still leave its maker flat-footed: it failed, erred or
 * critically failed (p103), an error counting before the DC is known. The roll marks the card (`flatFootedTag`) when
 * it counts.
 * @param {CardState|null} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {boolean}
 */
export function flatFootedDue(state, outcome) {
	if (!state?.flatFootedTag || state.flatFootedSet) return false;
	return outcome.success === false || Boolean(outcome.error) || Boolean(outcome.criticalFailure);
}

/**
 * Whether a save's result is still to be applied: a failure, or a success
 * when making the save does something too (`consequence.onSuccess`), as
 * fearsome's stress or captivating's lost half action (p448–450).
 * @param {CardState|null} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {boolean}
 */
export function saveResolvable(state, outcome) {
	if (!state?.save?.consequence || state.save.applied) return false;
	return outcome.success === false || (outcome.success === true && Boolean(state.save.consequence.onSuccess));
}

/**
 * The buttons a user may press on a card (p63–64): the roller boosts and
 * activates threats; the GC, or another player spending their own agent's
 * dice, activates errors; the GC sets the DC.
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @param {object} user
 * @param {boolean} user.isGM
 * @param {boolean} user.ownsRoller   Whether the user owns the rolling agent.
 * @param {boolean} user.hasOpponent  Whether the user has an agent of their own, other than the roller, to spend dice from.
 * @param {boolean} user.seesCard     False for a blind roll's "???", which still lets the roller boost (p91).
 * @param {number} [user.dcBoostLimit=0] The GC's dice this card's DC may take (canBoostDc).
 * @param {CardState} [state]           For attacks and saves: rolling damage after a hit, and applying a
 *   failed save's result, which is the GM's to do.
 * @returns {string[]} The card's own ("boost", "threat", "error", "dc", "dcBoost", "damage", "resolve", "economy",
 *   "applyResult", "flatFooted", …), and the registered changes whose `allowed` lets this user make them.
 */
export function allowedActions(outcome, { isGM, ownsRoller, hasOpponent, seesCard, dcBoostLimit }, state = null) {
	const actions = [];
	if (outcome.canBoost && ownsRoller) actions.push("boost");
	if (!seesCard) return actions;
	// Not once an attack's damage is rolled: its critical dice were settled with it, and a threat left unactivated is what
	// Cheap Shot's benefits are for (p68, p331; F-250).
	if (outcome.canActivateThreat && ownsRoller && !state?.attack?.damageMessage) actions.push("threat");
	if (outcome.canActivateError && (isGM || (hasOpponent && !ownsRoller))) actions.push("error");
	if (damageDue(state, outcome) && !state.attack.damageMessage && ownsRoller) actions.push("damage");
	// A Triumph's stress and Morale checks for the opponents who saw it (p333).
	if (state?.attack && outcome.triumph && !state.triumphWitnessed && isGM) actions.push("triumphWitnesses");
	// A First Aid check of 20 or more stops bleeding (p342).
	if (stopsBleeding(state, outcome) && isGM) actions.push("stopBleeding");
	if (saveResolvable(state, outcome) && isGM) actions.push("resolve");
	if (state?.economy && outcome.success !== null && !state.economy.applied && isGM) actions.push("economy");
	// What a Medicine, Athletics or Resolve check does to the body or a patient (p103–151). The roller may carry out
	// their own only once the GC can no longer turn an error into a critical failure (p64).
	if (applyDue(state, outcome) && (isGM || (state.apply.by === "owner" && ownsRoller && !outcome.canActivateError))) actions.push("applyResult");
	// A Flat-Footed check's failure or error, on the same terms (p103).
	if (flatFootedDue(state, outcome) && (isGM || (ownsRoller && !outcome.canActivateError))) actions.push("flatFooted");
	// A Networking/Contact check's result goes to the contact once the roller settles it (p146).
	if (state?.contact && outcome.success !== null && !state.contact.settled && ownsRoller) actions.push("contact");
	// Campaign qualities and disposition (p99, p123, p408, p457–460).
	if (outcome.canDecline && ownsRoller) actions.push("declineCritical");
	if (state?.catchPhrase && !state.catchPhrase.used && outcome.threat && !outcome.criticalFailure && ownsRoller) actions.push("catchPhrase");
	if (state?.target && !state.attack && !state.save && isGM) actions.push("shiftDisposition");
	if (outcome.triumph && !state?.attack && !state?.save && !state?.triumphShared && isGM) actions.push("triumphDispositions");
	if (state?.honorable && !state.honorable.applied && isGM) actions.push("honorable");
	// A re-roll the roller's rules allow, once a card (Perfect Skill Mastery, Meticulous, p87, p202).
	if (state && ownsRoller && rerollsLeft(state, outcome).length) actions.push("reroll");
	// A feature's own changes, each registered beside its rules (module/rules/card-changes.js): Manual Adjustment's
	// whack, Cheat Death, Convincing's forced re-roll and "Abort!" (p52–53, p83, p36, p50).
	if (state) {
		const user = { isGM, ownsRoller, hasOpponent, seesCard, dcBoostLimit };
		for (const entry of cardChanges()) if (entry.allowed?.(state, outcome, user)) actions.push(entry.type);
	}
	// Armor hidden under the target's clothes, which this Notice or Search check may spot (p227, M49).
	if (armorSpotDue(state, outcome) && isGM) actions.push("armorSpot");
	// The GC's d12 on a DC, or dice on an NPC's Defense against a hit in a dramatic scene (p399, p426).
	if (isGM && state && canBoostDc(state, outcome, dcBoostLimit ?? 0)) actions.push("dcBoost");
	if (isGM && !state?.initiative) actions.push("dc");
	return actions;
}

/**
 * The card's own changes. A feature's changes are registered beside its rules instead (module/rules/card-changes.js):
 * "whack" (workshop.js), "cheatDeath" and "forceReroll" (sure-success.js), "abort" (class-abilities.js),
 * "forceMiss" and "forgoCritical" (chance.js), "takeHit" (guarding.js).
 * @typedef {{type: "boost", total: number}
 *   | {type: "threat", dice: number}
 *   | {type: "error", dice: number, by?: string}
 *   | {type: "dc", dc: number|null}
 *   | {type: "dcBoost", total: number, limit: number}
 *   | {type: "damage", message: string}
 *   | {type: "resolve"}
 *   | {type: "economy"}
 *   | {type: "contact"}
 *   | {type: "applyResult"}
 *   | {type: "flatFooted"}
 *   | {type: "declineCritical"}
 *   | {type: "catchPhrase"}
 *   | {type: "triumphDispositions"}
 *   | {type: "honorable"}
 *   | {type: "reroll", ref: string, natural: number}
 *   | {type: "featReaction", ref: string}
 *   | {type: "grantedThreat", by?: string}
 *   | {type: "cooperative", cooperative: {synergy: number, unnamed: number, ruined: boolean}}
 *   | {type: string}} CardChange
 */

/**
 * The re-rolls a card may still take (M68): once a card, never one taken as 10 or 20, a save, an attack or a Knowledge
 * check, nor once what it settles has been carried out. Perfect Skill Mastery's needs a failure that isn't an error,
 * since an error may be a critical failure (p202); Meticulous' takes any key skill check, even an error, activated or
 * not (p87).
 * @param {CardState} state
 * @param {ReturnType<typeof cardOutcome>} [outcome]
 * @returns {{ref: string, name: string, dice: number, failedOnly: boolean}[]}
 */
export function rerollsLeft(state, outcome = state ? cardOutcome(state) : null) {
	if (!state?.rerolls?.length || state.rerolled || state.take || state.attack || state.save || state.knowledge || state.initiative) return [];
	if (state.apply?.applied || state.contact?.settled || state.economy?.applied || state.flatFootedSet) return [];
	const failedClean = outcome.success === false && !outcome.error && !outcome.criticalFailure;
	return state.rerolls.filter((entry) => !entry.failedOnly || failedClean);
}

/**
 * The dice an error's activation may take off (Jinx's 1, p192; M126): what the player's side claimed, no more than the
 * most the activator's rules give (their action rules' `errorDiscount`), as the GC's side reads them.
 * @param {unknown} claimed
 * @param {number[]} allowed Each held rule's errorDiscount.
 * @returns {number}
 */
export const errorDiscount = (claimed, allowed) => Math.min(wholeNumber(claimed), Math.max(0, ...allowed.map((value) => wholeNumber(value))));

/**
 * Apply a change to a card, if the card still allows it: one of the card's own, or one a feature registered
 * (module/rules/card-changes.js).
 * @param {CardState} state
 * @param {CardChange} change
 * @returns {CardState|null} Null if the change isn't allowed.
 */
export function changeCard(state, change) {
	if (!state) return null;
	const outcome = cardOutcome(state);
	switch (change.type) {
		case "boost":
			if (!outcome.canBoost || !Number.isFinite(change.total)) return null;
			// A teammate's own die boosts a roll only once, however many Pointmen are on the team (Generous, p41; M148).
			if (change.helper && (state.helpers ?? []).length) return null;
			return {
				...state, boosts: [...state.boosts, change.total], ...(change.helper ? { helpers: [...(state.helpers ?? []), change.helper] } : {}),
				// The roller's own dice, for Calculating's single lowest die across the roll's boosts (p80; F-291).
				...(Array.isArray(change.dice) ? { boostDice: [...(state.boostDice ?? []), ...change.dice] } : {})
			};
		case "threat": {
			if (!outcome.canActivateThreat || !Number.isInteger(change.dice)) return null;
			// A cheaper first activation, once (Shill, p70; M106).
			const cut = change.cut ? threatCutsLeft(state, outcome).find((entry) => entry.ref === change.cut) : null;
			if (change.cut && (!cut || outcome.critical)) return null;
			const price = Math.max(0, state.threatCost - (cut?.value ?? 0));
			// The first activation costs the full price, which may be nothing; more dice can follow for a bigger effect.
			if (outcome.critical ? change.dice <= 0 : change.dice < price || change.dice < 0) return null;
			return { ...state, threatDice: state.threatDice + change.dice, threatActivated: true, ...(cut ? { threatCut: cut.name } : {}) };
		}
		case "error": {
			if (!outcome.canActivateError || !Number.isInteger(change.dice) || change.dice > errorDiceLeft(state)) return null;
			if (outcome.criticalFailure) return change.dice > 0 ? { ...state, errorDice: state.errorDice + change.dice } : null;
			// A rule's dice off the first activation, to no less than 0, as the GC's side kept it (errorDiscount; Jinx, p192).
			if (change.dice < Math.max(0, (state.errorCost ?? 1) - wholeNumber(change.discount)) || change.dice < 0) return null;
			return { ...state, errorDice: change.dice, errorActivated: true, errorBy: change.by ?? "", errorFrom: change.from ?? "" };
		}
		case "dc":
			if (change.dc !== null && !Number.isInteger(change.dc)) return null;
			// A DC set later is put together as the roll's was (composeDc): a build's Size, what lingers or a rule adds (an
			// organization's Image among it, Table 6.20, p394), the campaign's shift (p408–409), an honorable target, the GC's dice.
			return { ...state, dc: composeDc(change.dc, state), dcTyped: change.dc };
		case "dcBoost":
			// A boost on a card with no DC yet waits for the GC to set one.
			if (!Number.isFinite(change.total) || !canBoostDc(state, outcome, change.limit)) return null;
			return { ...state, dcBoosts: [...(state.dcBoosts ?? []), change.total], dc: state.dc == null ? null : state.dc + change.total };
		case "declineCritical":
			if (!outcome.canDecline) return null;
			return { ...state, criticalDeclined: true };
		case "catchPhrase":
			if (!state.catchPhrase || state.catchPhrase.used || !outcome.threat) return null;
			return { ...state, catchPhrase: { ...state.catchPhrase, used: true } };
		case "triumphDispositions":
			if (!outcome.triumph || state.triumphShared) return null;
			return { ...state, triumphShared: true };
		case "honorable":
			// An honorable target makes the bribe 15 harder and widens its error range by 2 (p123).
			if (!state.honorable || state.honorable.applied) return null;
			return {
				...state,
				honorable: { ...state.honorable, applied: true },
				dc: state.dc == null ? null : state.dc + HONORABLE.dc,
				error: state.error + HONORABLE.error
			};
		case "damage":
			if (!damageDue(state, outcome) || state.attack.damageMessage || !change.message) return null;
			return { ...state, attack: { ...state.attack, damageMessage: change.message } };
		case "damageGone":
			// The GC deleted the damage card before any of it was applied: it may be rolled again (M217).
			if (!change.message || state.attack?.damageMessage !== change.message || state.attack.damageUsed) return null;
			return { ...state, attack: { ...state.attack, damageMessage: null } };
		case "damageUsed":
			// A damage card of this roll's was deleted after it was used, so deleting the rest doesn't give the roll back.
			if (!state.attack?.damageMessage || state.attack.damageUsed) return null;
			return { ...state, attack: { ...state.attack, damageUsed: true } };
		case "triumphWitnesses":
			if (!state.attack || !outcome.triumph || state.triumphWitnessed) return null;
			return { ...state, triumphWitnessed: true };
		case "stopBleeding":
			if (!stopsBleeding(state, outcome)) return null;
			return { ...state, bleedingStopped: true };
		case "armorSpot":
			if (!armorSpotDue(state, outcome)) return null;
			return { ...state, armorSpot: { ...state.armorSpot, done: true } };
		case "resolve":
			if (!saveResolvable(state, outcome)) return null;
			return { ...state, save: { ...state.save, applied: true } };
		case "economy":
			if (!state.economy || state.economy.applied || outcome.success === null) return null;
			return { ...state, economy: { ...state.economy, applied: true } };
		case "contact":
			if (!state.contact || state.contact.settled || outcome.success === null) return null;
			return { ...state, contact: { ...state.contact, settled: true } };
		case "applyResult":
			if (!applyDue(state, outcome)) return null;
			return { ...state, apply: { ...state.apply, applied: true } };
		case "flatFooted":
			if (!flatFootedDue(state, outcome)) return null;
			return { ...state, flatFootedSet: true };
		// A feat's or ability's reaction to this attack, used once (module/actions/feat-rules.js).
		case "featReaction": {
			const used = state.attack?.reactionsUsed ?? [];
			if (!state.attack || !change.ref || used.includes(change.ref)) return null;
			return { ...state, attack: { ...state.attack, reactionsUsed: [...used, change.ref] } };
		}
		// A new d20 in place of the roll: what was spent on the old one is gone, boosts and activations with it (M68).
		case "reroll": {
			const entry = rerollsLeft(state, outcome).find((option) => option.ref === change.ref);
			if (!entry || !d20Face(change.natural)) return null;
			return { ...rolledAgain(state, change.natural), rerolled: { natural: state.natural, name: entry.name } };
		}
		// A Resist check's error hands this check a threat, which its roller may activate as usual (p151, p161; M116).
		case "grantedThreat":
			if (state.grantedThreat || state.attack || state.save || outcome.criticalFailure) return null;
			return { ...state, grantedThreat: { by: String(change.by ?? "") } };
		case "cooperative": {
			const help = change.cooperative;
			if (!help || !Number.isInteger(help.synergy) || !Number.isInteger(help.unnamed)) return null;
			return { ...state, cooperative: { synergy: help.synergy, unnamed: help.unnamed, ruined: Boolean(help.ruined) } };
		}
		// A feature's change, registered beside its rules (module/rules/card-changes.js).
		default:
			return cardChange(change.type)?.apply(state, change, outcome) ?? null;
	}
}

/**
 * How a settled check came out, for the "Threat:", "Error:" and critical
 * entries every check description has (p98): a threat and an error have
 * their own effects, and activating one replaces them.
 * A check with no DC (Bind) counts as a success unless it erred.
 * @param {{success: boolean|null, threat: boolean, error: boolean, critical: boolean, criticalFailure: boolean}} outcome
 * @param {object} [options]
 * @param {boolean} [options.noDc=false] The check has no DC, so its roll alone settles it.
 * @returns {"criticalSuccess"|"threat"|"success"|"failure"|"error"|"criticalFailure"|null} Null while the DC is unknown.
 */
export function resultTier(outcome, { noDc = false } = {}) {
	if (!outcome) return null;
	if (outcome.criticalFailure) return "criticalFailure";
	const success = outcome.success ?? (noDc ? !outcome.error : null);
	if (success == null) return null;
	if (success) return outcome.critical ? "criticalSuccess" : outcome.threat ? "threat" : "success";
	return outcome.error ? "error" : "failure";
}

/** Whether a tier succeeded. */
export const succeeded = (tier) => ["success", "threat", "criticalSuccess"].includes(tier);
