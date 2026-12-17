/**
 * Initiative and fluid Initiative (p325–327, Table 5.2), with the Press,
 * Delay, Ready and Regroup actions (p358–361) and the static variant
 * (p327). Pure functions with no Foundry dependency. Page numbers are PDF
 * page indexes (printed page + 2).
 *
 * A character's Initiative Count sets when they act this round. Most things
 * they do or suffer add a modifier (Table 5.2) that waits for the end of the
 * round, when the total is applied, held to ±10. Press, Delay and a Ready
 * action change the count on the spot instead: Press is the book's one
 * exception to the limit, and its Delay example moves a count by 12 (p358).
 */

/** The most a count may rise or fall in one round (p326). */
export const FLUID_LIMIT = 10;

/** At 50 or more, a character's first action next round must be Press (p326). */
export const PRESS_AT = 50;

/** At 0 or less a character reels and is flat-footed, and the count rises by 20 or to 1 (p326). */
export const REELING_AT = 0;
export const REELING_RECOVERY = 20;

/** Press: a count of 25 or more may drop by 20 for an extra half action, once a round (p360). */
export const PRESS_MINIMUM = 25;
export const PRESS_COST = 20;

/** Delay may not take a count below 5, nor happen more than Initiative bonus + 10 times a round (p358). */
export const DELAY_FLOOR = 5;
export const DELAY_ALLOWANCE = 10;

/** The static variant keeps counts between 1 and 20 + the Initiative bonus (p327). */
export const STATIC_FLOOR = 1;
export const STATIC_CEILING = 20;

/** Initiative modes: the book's fluid Initiative, or the static variant (p327). */
export const INITIATIVE_MODES = Object.freeze(["fluid", "static"]);

/**
 * Table 5.2: Fluid Initiative Modifiers (p326), with the actions and weapon
 * qualities that also change a count (p303–304, p356–363). A `value` is the
 * modifier; where it depends on the moment, the event notes `per` (each
 * attack or die) or `variable` and the caller works it out.
 * `oncePerWeapon`: counted once per weapon each round. `wounds`: the two
 * injury rows don't stack for one injury.
 */
export const FLUID_EVENTS = Object.freeze({
	aim: { value: 1 },
	brace: { value: 1 },
	calledShot: { value: -5 },
	kick: { value: -2 },
	regroup: { variable: true },
	standOff: { value: -5 },
	terrain: { value: -2 },
	twoHands: { value: -2 },
	tactical: { value: -2 },
	untrained: { value: -4, oncePerWeapon: true },
	finalAttack: { value: -2, per: "attack" },
	criticalMiss: { value: -2, per: "die" },
	triumph: { value: 10 },
	criticalInjury: { value: -10 },
	loseWounds: { value: -2, wounds: true },
	criticalWounds: { value: -5, wounds: true },
	electrical: { variable: true },
	diversion: { variable: true },
	failedSave: { value: -2 },
	failedStressSave: { value: -5 },
	failedExplosiveSave: { value: -5 },
	// Weapon qualities (p304) and the shaken II count penalty (p344).
	slowAttack: { value: -4 },
	manualAction: { variable: true },
	massive: { variable: true },
	shaken: { value: -4 },
	// Readying a weapon from a concealed holster or sheath, or for the first time from a tactical sling or with a custom
	// grip (p318–321, module/rules/field-gear.js).
	ready: { variable: true },
	other: { variable: true }
});

/**
 * The count modifier an injury costs (Table 5.2): −2 for losing wounds, −5
 * instead when a critical hit did it; the two don't stack for one injury.
 * @param {number} lostWounds
 * @param {boolean} critical
 * @returns {{event: string, value: number}|null}
 */
export function woundFluid(lostWounds, critical) {
	if (lostWounds <= 0) return null;
	return critical ? { event: "criticalWounds", value: FLUID_EVENTS.criticalWounds.value }
		: { event: "loseWounds", value: FLUID_EVENTS.loseWounds.value };
}

/**
 * Regroup's gain: 5 + the Int bonus, if any (p361).
 * @param {number} intMod
 * @returns {number}
 */
export function regroupGain(intMod) {
	return 5 + Math.max(0, intMod);
}

/**
 * The massive quality's count cost for each attack: 4 − the Str modifier, at least 0 (p304).
 * @param {number} strMod
 * @returns {number}
 */
export function massiveFluid(strMod) {
	return Math.min(0, strMod - 4);
}

/**
 * Electrical damage lowers the count by half the damage when its Fortitude
 * save fails (p337). Table 5.2 lists the whole damage instead; the damage
 * type's description wins.
 * @param {number} damage
 * @returns {number}
 */
export function electricalFluid(damage) {
	return -Math.floor(Math.max(0, damage) / 2);
}

/**
 * What an attack costs its attacker's count (Table 5.2, p304, p349, p357,
 * p360): a Kick, a final attack, a Called Shot, a 1-handed weapon in both
 * hands, a tactical weapon, an untrained weapon's first use this round, and
 * the slow, massive and manual-action qualities. Feats may waive some.
 * @param {object} input
 * @param {string} input.action        The attack action's key, e.g. "kick".
 * @param {string} [input.trick="none"]
 * @param {boolean} [input.twoHands=false]
 * @param {boolean} [input.tactical=false]
 * @param {boolean} [input.untrained=false] An untrained weapon's first use this round.
 * @param {boolean} [input.slowAttack=false] The weapon is SLA.
 * @param {number} [input.massive=0]   The MAS cost, from massiveFluid (0 or less).
 * @param {number} [input.manual=0]    The MAC quality's value.
 * @param {{noKickFluid?: boolean, noFinalPenalty?: boolean, noMassiveFluid?: boolean, attackInitiative?: number, attackInitiativeLabel?: string}} [input.effects={}]
 *   attackInitiative: what each attack adds to the count (Furious Stance, p179), named by attackInitiativeLabel (F-125).
 * @returns {{event: string, value: number}[]}
 */
export function attackFluid({ action, trick = "none", twoHands = false, tactical = false, untrained = false, slowAttack = false, massive = 0, manual = 0, effects = {} }) {
	const cost = (event) => ({ event, value: FLUID_EVENTS[event].value });
	const entries = [];
	if (action === "kick" && !effects.noKickFluid) entries.push(cost("kick"));
	if (action === "finalAttack" && !effects.noFinalPenalty) entries.push(cost("finalAttack"));
	if (trick === "calledShot") entries.push(cost("calledShot"));
	if (twoHands) entries.push(cost("twoHands"));
	if (tactical) entries.push(cost("tactical"));
	if (untrained) entries.push(cost("untrained"));
	if (slowAttack) entries.push(cost("slowAttack"));
	if (massive && !effects.noMassiveFluid) entries.push({ event: "massive", value: massive });
	if (manual) entries.push({ event: "manualAction", value: -Math.abs(manual) });
	if (effects.attackInitiative > 0) entries.push({ event: "other", value: Math.trunc(effects.attackInitiative), label: effects.attackInitiativeLabel ?? "" });
	return entries;
}

/**
 * How a source's pending modifiers changed: the entries now there that
 * weren't before, and those gone. Entries match by event, value and label,
 * so a changed value reads as one gone and one new.
 * @param {{event: string, value: number, label?: string}[]} before
 * @param {{event: string, value: number, label?: string}[]} after
 * @returns {{added: object[], removed: object[]}}
 */
export function fluidChanges(before = [], after = []) {
	const key = (entry) => `${entry.event}|${entry.value}|${entry.label ?? ""}`;
	const unmatched = (from, against) => {
		const left = against.map(key);
		return from.filter((entry) => {
			const index = left.indexOf(key(entry));
			if (index < 0) return true;
			left.splice(index, 1);
			return false;
		});
	};
	return { added: unmatched(after, before), removed: unmatched(before, after) };
}

/**
 * The sum of a round's pending modifiers, held to ±10 (p326).
 * @param {number[]} values
 * @returns {number}
 */
export function limitFluid(values) {
	const total = values.reduce((sum, value) => sum + value, 0);
	return Math.max(-FLUID_LIMIT, Math.min(FLUID_LIMIT, total));
}

/**
 * What moved a count at a round's end, for the round-end card's line (p326; F-125): each source once, its entries
 * summed, in the order first met, leaving out any that came to nothing. Furious Stance's +1 for each of two attacks
 * reads as Furious Stance +2.
 * @param {{name: string, value: number}[]} entries
 * @returns {{name: string, value: number}[]}
 */
export function roundSources(entries) {
	const sums = new Map();
	for (const { name, value } of entries ?? []) if (value) sums.set(name, (sums.get(name) ?? 0) + value);
	return [...sums].filter(([, value]) => value).map(([name, value]) => ({ name, value }));
}

/**
 * @typedef {object} RoundEnd
 * @property {number} count       The count for next round.
 * @property {number} change      What the round's modifiers came to, after the limit.
 * @property {boolean} reeling    Sent reeling and made flat-footed (p326).
 * @property {boolean} mustPress  Next round's first action must be Press.
 * @property {number} knockout    Minutes knocked out instead of reeling, by electrical damage (p337); 0 if not.
 */

/**
 * A count at the end of a round (p326).
 * Fluid: add the round's modifiers, held to ±10. A count of 0 or less reels
 * the character, makes them flat-footed and rises by 20, or to 1. A count of
 * 50 or more means Press next round. Electrical damage that would send them
 * reeling knocks them out instead (p337).
 * Static: only Regroup and character options move the count, it stays
 * between 1 and 20 + the Initiative bonus, and there's no Press or reeling (p327).
 * @param {object} input
 * @param {number} input.count
 * @param {number[]} [input.modifiers=[]] The round's pending modifiers.
 * @param {number} [input.bonus=0]        The Initiative bonus, for the static ceiling.
 * @param {boolean} [input.electrical=false] Electrical damage is among the modifiers.
 * @param {"fluid"|"static"} [input.mode="fluid"]
 * @returns {RoundEnd}
 */
export function endRound({ count, modifiers = [], bonus = 0, electrical = false, mode = "fluid" }) {
	const change = limitFluid(modifiers);
	if (mode === "static") {
		const next = staticCount(count + change, bonus);
		return { count: next, change: next - count, reeling: false, mustPress: false, knockout: 0 };
	}
	const low = count + change;
	const reeling = low <= REELING_AT;
	const next = reeling ? Math.max(low + REELING_RECOVERY, 1) : low;
	// The knockout is measured from the count before reeling lifts it.
	const knockout = reeling && electrical ? electricalKnockout(low) : 0;
	return { count: next, change, reeling: reeling && !knockout, mustPress: next >= PRESS_AT, knockout };
}

/**
 * What a combatant's record loses as a round ends. What bleeding looks back
 * on starts afresh each round (p342), as do the round's actions (p325), and
 * a Joint Action lasts the round it was for (p360). A combatant with a count
 * also loses the round's Press, Delay and untrained weapons (p358, p360,
 * Table 5.2), and the count a readied action's trigger set; a Ready action
 * whose trigger never came lasts until the character's count next round (p361).
 * @param {object} record The combatant's data.
 * @param {number|null} record.jointRound
 * @param {number|null} record.readyAt
 * @param {string} [record.moveKind] The round's movement, as module/rules/areas.js moveKind names it.
 * @param {{x: number, y: number}|null} [record.moveFrom] Where that movement began.
 * @param {{x: number, y: number}|null} [record.moveTo] Where it ended.
 * @param {boolean} [record.movedLast] The round's last action was a move (p344).
 * @param {number} round The round ending.
 * @param {object} [options]
 * @param {boolean} [options.counted=true] The combatant has a count.
 * @returns {object} The fields to set, by name.
 */
export function roundEndReset({ jointRound, readyAt, moveKind = "none", moveFrom = null, moveTo = null, movedLast = false }, round, { counted = true } = {}) {
	return {
		attacked: false, moved: 0, travelled: 0, runHeading: null, runTurns: 0, runSharp: false, counted: false, spent: 0, actions: 0, movedHalves: 0, withdrawing: false, incidental: false, incidentalOwed: false, drawOpen: false,
		// The round's movement is kept a round longer, for an explosion before the character's next count (p338).
		moveKind: "none", moveFrom: null, moveTo: null, lastMove: { kind: moveKind, from: moveFrom, to: moveTo, last: Boolean(movedLast) }, slowedMoves: 0, flightManeuver: false,
		movedLast: false, finalAttacks: 0, weaponAttacks: [], roundRise: 0,
		// Half actions gained beyond the budget last only the round (p83, p177; F-241).
		extraHalves: 0,
		...(jointRound !== null && jointRound <= round ? { jointLeader: "", jointRound: null } : {}),
		...(counted ? { pressed: false, delayed: 0, readyAt: null, untrained: [], ...(readyAt !== null ? { readyRound: null } : {}) } : {})
	};
}

/**
 * What a combatant's record loses as their count comes round (p356, p361):
 * a Ready action left from last round ends, an Anticipate's bonus (1 full
 * round) runs out, as do the dodge bonuses hits and feats gave for 1 full round
 * (p187, p189) and the marks Autofire Mastery gave teammates (p182), and a
 * Refresh taken last round pays out, unless an attack spoiled it first.
 * @param {object} record The combatant's data.
 * @param {boolean} record.counted Their count has come this round.
 * @param {number|null} record.readyRound
 * @param {object[]} record.anticipated
 * @param {object[]} [record.dodges]
 * @param {object[]} [record.teamMarks]
 * @param {number|null} record.refreshRound
 * @param {boolean} record.refreshSpoiled
 * @param {number} round The round under way.
 * @returns {{fields: object, refresh: {spoiled: boolean}|null}} The fields to set, by name, and the Refresh to pay out.
 */
export function turnStartReset({ counted, readyRound, anticipated, dodges = [], teamMarks = [], refreshRound, refreshSpoiled, actions = 0, countActions = 0, countStarts = [] }, round) {
	const fields = {};
	if (!counted) fields.counted = true;
	// Where the count starts: the actions taken so far this round, off the count, and no count-start action yet
	// (module/rules/fight-timing.js countStartRefusal, p178–190; F-111).
	if (countActions !== actions) fields.countActions = actions;
	if (countStarts.length) fields.countStarts = [];
	if (readyRound !== null && readyRound < round) fields.readyRound = null;
	if (anticipated.length) fields.anticipated = [];
	if (dodges.length) fields.dodges = [];
	// A mark given this round, after the count came round, lasts to the next count (once a round per opponent).
	const marksKept = teamMarks.filter((mark) => mark.round >= round);
	if (marksKept.length !== teamMarks.length) fields.teamMarks = marksKept;
	const refresh = refreshRound !== null && refreshRound < round ? { spoiled: refreshSpoiled } : null;
	if (refresh) Object.assign(fields, { refreshRound: null, refreshSpoiled: false });
	return { fields, refresh };
}

/**
 * What a failed save costs the count (Table 5.2, p326): −5 against stress or to reduce explosive damage, −2 for any
 * other. A blast's Fortitude save against being stunned is posted against the explosion, for the feats that read that,
 * but it isn't one to reduce its damage, so it costs −2 (M150).
 * @param {string|string[]} [against] What the save was against: a word, or several.
 * @param {{type?: string}|null} [consequence] What failing it does.
 * @returns {{event: string, value: number}}
 */
export function failedSaveFluid(against = "", consequence = null) {
	// What it's against may be several words, a hazard's beside its damage (M151).
	const words = [against ?? []].flat();
	const event = words.includes("stress") ? "failedStressSave"
		: words.includes("explosive") && consequence?.type !== "blastStun" ? "failedExplosiveSave" : "failedSave";
	return { event, value: FLUID_EVENTS[event].value };
}

/**
 * Whether a round's end or start, or a combatant's turn, has already run for a round. Stepping the tracker back and on
 * again reaches the same round twice, and its bleeding, condition costs and hazards mustn't come twice (M149).
 * @param {number|null|undefined} stamp The last round it ran for, if any.
 * @param {number} round
 * @returns {boolean}
 */
export function alreadyRun(stamp, round) {
	return Number.isInteger(stamp) && Number.isInteger(round) && round <= stamp;
}

/**
 * Whether a check card belongs to another fight or round than the roller's now (M149). A card's Table 5.2 cost is
 * filed for the round it was rolled in; boosted or resolved later, in a later round or another fight, it would be filed
 * again after that round's end had already counted it. A card with no stamp predates the stamp and is let through.
 * @param {{combat: string, round: number}|null|undefined} stamp Where the card was rolled.
 * @param {{combat: string, round: number}} now Where the roller is now ("" and 0 outside a started fight).
 * @returns {boolean}
 */
export function staleFight(stamp, now) {
	if (!stamp) return false;
	return (stamp.combat ?? "") !== (now.combat ?? "") || (stamp.round ?? 0) !== (now.round ?? 0);
}

/**
 * What an attack card charged its attacker's round, as recordAttack made it, for giving it back if the card is
 * deleted (M149).
 * @typedef {object} AttackCharge
 * @property {string} combat    The fight's id.
 * @property {number} round     The round it was charged in.
 * @property {string} combatant The attacker's combatant id.
 * @property {number} spent     Half actions spent.
 * @property {number} actions   Actions counted.
 * @property {number} [after]   The actions taken this round once it was counted (Strut's next action, p68; F-252).
 * @property {string} [turnOf]  The combatant whose turn it was, for what answers the attack at once (F-114).
 * @property {boolean} attacked Whether it first marked the round as one with an attack (bleeding, p342).
 * @property {string} weapon    The weapon's id, or "".
 * @property {boolean} finalAttack
 * @property {string} untrained The untrained weapon it first marked this round, or "".
 */

/**
 * The combatant fields that give back an attack's charge (M149): its half actions and action, a final attack, its
 * weapon's entry, and an untrained mark it made. The round stays one with an attack unless nothing else was done in it,
 * since a later attack may have leaned on the mark.
 * @param {object} record The combatant's data.
 * @param {number} record.spent
 * @param {number} record.actions
 * @param {number} [record.finalAttacks]
 * @param {string[]} [record.weaponAttacks]
 * @param {Iterable<string>} [record.untrained]
 * @param {AttackCharge} charge
 * @returns {object} The fields to set, by name; empty when there's nothing to give back.
 */
export function refundCharge({ spent, actions, finalAttacks = 0, weaponAttacks = [], untrained = [] }, charge) {
	const fields = {};
	if (charge.spent) fields.spent = Math.max(0, spent - charge.spent);
	const actionsLeft = Math.max(0, actions - (charge.actions ?? 0));
	if (charge.actions) fields.actions = actionsLeft;
	if (charge.attacked && actionsLeft === 0) fields.attacked = false;
	if (charge.finalAttack && finalAttacks > 0) fields.finalAttacks = finalAttacks - 1;
	const index = charge.weapon ? weaponAttacks.lastIndexOf(charge.weapon) : -1;
	if (index >= 0) fields.weaponAttacks = weaponAttacks.filter((_, at) => at !== index);
	const marked = [...untrained];
	if (charge.untrained && marked.includes(charge.untrained)) fields.untrained = marked.filter((key) => key !== charge.untrained);
	return fields;
}

/**
 * A count held to the static variant's range (p327).
 * @param {number} count
 * @param {number} bonus
 * @returns {number}
 */
export function staticCount(count, bonus) {
	return Math.max(STATIC_FLOOR, Math.min(STATIC_CEILING + bonus, count));
}

/**
 * Whether a character may Press now, and the count it leaves (p360).
 * @param {object} input
 * @param {number} input.count
 * @param {boolean} [input.pressed=false] Already pressed this round.
 * @param {"fluid"|"static"} [input.mode="fluid"]
 * @returns {{allowed: boolean, count: number, reason: string|null}} `reason`: "static", "pressed" or "count".
 */
export function press({ count, pressed = false, mode = "fluid" }) {
	if (mode === "static") return { allowed: false, count, reason: "static" };
	if (pressed) return { allowed: false, count, reason: "pressed" };
	if (count < PRESS_MINIMUM) return { allowed: false, count, reason: "count" };
	return { allowed: true, count: count - PRESS_COST, reason: null };
}

/**
 * The count a Delay can reach: at most Initiative bonus + 10 steps down this
 * round, and never below 5 (p358).
 * @param {object} input
 * @param {number} input.count    The count now.
 * @param {number} input.bonus    The Initiative bonus.
 * @param {number} [input.delayed=0] Steps already delayed this round.
 * @returns {number}
 */
export function delayFloor({ count, bonus, delayed = 0 }) {
	const steps = Math.max(0, bonus + DELAY_ALLOWANCE - delayed);
	return Math.min(count, Math.max(DELAY_FLOOR, count - steps));
}

/**
 * Delay to a lower count (p358).
 * @param {object} input As for delayFloor, plus `to`.
 * @param {number} input.to
 * @returns {{allowed: boolean, count: number, steps: number}}
 */
export function delay({ count, bonus, delayed = 0, to }) {
	const floor = delayFloor({ count, bonus, delayed });
	const target = Math.trunc(to);
	if (!Number.isFinite(target) || target >= count || target < floor) return { allowed: false, count, steps: 0 };
	return { allowed: true, count: target, steps: count - target };
}

/**
 * A Ready action's trigger at a lower count drops the character's count to
 * it; a higher one leaves the count alone (p361).
 * @param {number} count
 * @param {number} triggerCount
 * @returns {number}
 */
export function readyCount(count, triggerCount) {
	return Math.min(count, triggerCount);
}

/**
 * Initiative order (p325): the higher count first, then the higher
 * Initiative bonus, then a d20 roll-off. Characters who delayed to the same
 * count act first among it, in the usual order (p358). A Joint Action's
 * members carry its leader's place and follow the leader (p360); `joint` is
 * 0 for the leader and 1 for the others.
 * @param {{count: number|null, bonus?: number, rollOff?: number, delayed?: boolean, joint?: number}} a
 * @param {{count: number|null, bonus?: number, rollOff?: number, delayed?: boolean, joint?: number}} b
 * @returns {number} Negative when `a` acts first.
 */
export function compareInitiative(a, b) {
	const count = (entry) => (Number.isFinite(entry.count) ? entry.count : -Infinity);
	return (count(b) - count(a))
		|| (Number(Boolean(b.delayed)) - Number(Boolean(a.delayed)))
		|| ((b.bonus ?? 0) - (a.bonus ?? 0))
		|| ((b.rollOff ?? 0) - (a.rollOff ?? 0))
		|| ((a.joint ?? 0) - (b.joint ?? 0));
}

/**
 * Half actions each action takes (Table 5.15, p354): a full action is two,
 * and a full-round action takes the whole round.
 */
export const ACTION_HALVES = Object.freeze({ free: 0, half: 1, full: 2, round: 2 });

/**
 * What a character may do this round (p325, p342–344, p360): 1 full action
 * or 2 half actions, 1 more half action after a Press, none while reeling
 * (it costs the next 2), and only 1 half action while nauseated, or while
 * driving, piloting or running in a chase run alongside the fight (p367). In
 * a surprise round a character takes a single action: a free, half or full
 * one, which can't be split. An Ambush critical success gives the ambushers
 * 2 free or half actions in it instead (p170; M141).
 * @param {object} [input]
 * @param {boolean} [input.pressed=false]
 * @param {boolean} [input.reeling=false]
 * @param {boolean} [input.nauseated=false]
 * @param {boolean} [input.surprise=false]
 * @param {boolean} [input.chasing=false] A chase participant operating a vehicle or on foot (p367).
 * @param {number} [input.extra=0] Half actions gained beyond the budget this round (Surge of Speed, p177; F-241).
 * @param {number} [input.surpriseActions=1] The actions the character takes in a surprise round: 2 from an Ambush
 *   critical success's edge.
 * @returns {{halves: number, oneAction: boolean, surpriseActions: number}} `surpriseActions` is 0 outside a surprise
 *   round.
 */
export function actionBudget({ pressed = false, reeling = false, nauseated = false, surprise = false, chasing = false, surpriseActions = 1, extra = 0 } = {}) {
	let halves = 2 + (pressed ? 1 : 0);
	if (reeling) halves = Math.max(0, halves - 2);
	if (nauseated || chasing) halves = Math.min(1, halves);
	// Half actions gained beyond it, such as Surge of Speed's, come on top whatever limits the rest (p177; F-241).
	halves += Math.max(0, Math.trunc(Number(extra)) || 0);
	const actions = surprise ? Math.max(1, Math.trunc(Number(surpriseActions)) || 1) : 0;
	return { halves, oneAction: surprise && actions === 1, surpriseActions: actions };
}

/**
 * Spend an action from a round's budget (p325). It's never refused here: the
 * GC rules on the edge cases (final attacks, readied actions, character
 * options that grant more), so `over` only says it went past the budget.
 * @param {object} input
 * @param {number} input.spent    Half actions spent this round.
 * @param {number} [input.actions=0] Actions taken this round, for a surprise round's one.
 * @param {"free"|"half"|"full"|"round"} input.time
 * @param {{halves: number, oneAction: boolean, surpriseActions?: number}} input.budget
 * @returns {{spent: number, actions: number, over: boolean}}
 */
export function spendAction({ spent, actions = 0, time, budget }) {
	const halves = ACTION_HALVES[time] ?? 0;
	const next = spent + halves;
	// Two surprise round actions are each free or half (p170): a second after a full one, or a full one second, is over.
	const many = (budget.surpriseActions ?? 0) > 1;
	const pairOver = many && (actions >= budget.surpriseActions || (actions >= 1 && (halves > 1 || spent > 1)));
	const over = next > budget.halves || (budget.oneAction && actions >= 1) || pairOver || (time === "round" && spent > 0);
	return { spent: next, actions: actions + 1, over };
}

/** Joint Action: up to the Cha modifier + 1 others, at least 1, against DC 10 per one (p360). */
export const JOINT_ACTION_DC = 10;

/**
 * How many teammates a Joint Action may take along (p360).
 * @param {number} chaMod
 * @returns {number}
 */
export function jointActionLimit(chaMod) {
	return Math.max(1, chaMod + 1);
}

/**
 * What a Joint Action asks of its leader (p360): a Tactics check, with at most jointActionLimit's teammates. Tactical
 * Commander's use takes any number along with no check (p72; M106).
 * @param {object} input
 * @param {number} input.members The teammates taken along.
 * @param {number} input.cha The leader's Charisma modifier.
 * @param {boolean} [input.command=false] Whether Tactical Commander's use is spent on it.
 * @returns {{limit: number, check: boolean, allowed: boolean}}
 */
export function jointActionPlan({ members, cha, command = false }) {
	const limit = command ? Infinity : jointActionLimit(Number(cha) || 0);
	return { limit, check: !command, allowed: members >= 1 && members <= limit };
}

/** A synchronized NPC group's Joint Action DC per teammate (p453). */
export const SYNCHRONIZED_JOINT_DC = 5;

/**
 * The Tactics check's DC for a Joint Action with some teammates (p360): 10
 * each, or 5 for a synchronized NPC group (p453).
 * @param {number} teammates
 * @param {object} [options]
 * @param {boolean} [options.synchronized=false]
 * @returns {number}
 */
export function jointActionDc(teammates, { synchronized = false } = {}) {
	return (synchronized ? SYNCHRONIZED_JOINT_DC : JOINT_ACTION_DC) * Math.max(1, teammates);
}

/**
 * Anticipate (p356): the Sense Motive check's DC against an opponent, the
 * dodge bonus it buys, and on a critical success how much the opponent's
 * threat range shrinks (never past 20).
 * @param {number} wisMod     The anticipating character's.
 * @param {number} targetBab  The opponent's base attack bonus.
 * @returns {{dc: number, dodge: number, threatCut: number}}
 */
export function anticipate(wisMod, targetBab) {
	return { dc: 10 + Math.max(0, targetBab), dodge: Math.max(1, wisMod), threatCut: Math.max(0, wisMod) };
}

/**
 * A threat range after an opponent's critical Anticipate: shrunk by the cut,
 * but never past 20 (p356).
 * @param {number} threat The lowest natural roll that threatens.
 * @param {number} cut
 * @returns {number}
 */
export function anticipatedThreat(threat, cut) {
	if (threat > 20) return threat;
	return Math.min(20, threat + Math.max(0, cut));
}

/**
 * Whether an Anticipate still stands (p356): it lasts 1 full round, until
 * the character's count comes round again in the next.
 * @param {object} input
 * @param {number} input.taken The round it was taken in.
 * @param {number} input.round The round under way.
 * @param {boolean} input.counted The character's count has come this round.
 * @returns {boolean}
 */
export function anticipateStands({ taken, round, counted }) {
	return round === taken || (round === taken + 1 && !counted);
}

/**
 * Diversion's drop: 1d4 + 1, or 2d4 + 2 on a critical (p358). A backfire, the opponent's critical win or the diverter's
 * critical failure, gives the opponent +2 with their next attack on the diverter, until the end of the following round.
 */
export const DIVERSION = Object.freeze({ standard: "1d4 + 1", critical: "2d4 + 2", backfire: Object.freeze({ value: 2, lasts: "nextRound" }) });

/**
 * Refresh's healing for 1 action die's roll (p361): a standard character's
 * damage this scene drops by it; a special character gains it as vitality,
 * or recovers 2 wounds instead.
 * @param {object} input
 * @param {"standard"|"special"} input.kind
 * @param {number} input.die The action die's result.
 * @param {"vitality"|"wounds"} [input.choice="vitality"]
 * @returns {{sceneDamage?: number, vitality?: number, wounds?: number}} What to take off or add.
 */
export function refreshHealing({ kind, die, choice = "vitality" }) {
	if (kind === "standard") return { sceneDamage: -Math.max(0, die) };
	return choice === "wounds" ? { wounds: 2 } : { vitality: Math.max(0, die) };
}

/**
 * The one Initiative check the GC may make for a group of opponents (p325),
 * which uses the best Initiative bonus among them.
 * @param {number[]} bonuses
 * @returns {number}
 */
export function groupInitiativeBonus(bonuses) {
	return bonuses.length ? Math.max(...bonuses) : 0;
}

/**
 * Electrical damage that would send a character reeling knocks them out
 * instead, for as many minutes as the count falls below 0 (p337).
 * @param {number} count The count once the round's modifiers are in.
 * @returns {number} Minutes unconscious; at least 1.
 */
export function electricalKnockout(count) {
	return Math.max(1, -Math.min(0, count));
}
