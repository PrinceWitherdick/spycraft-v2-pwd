/**
 * When in a fight something may be done, and how often (B6 of the live test's fixes). Pure parts; the Foundry side is
 * module/actions/fight-timing.js, the cards' reactions module/actions/feat-rules.js.
 *
 * Every rule here reads the same record: a combatant's `actions`, the actions it has taken this round (Table 5.15,
 * p325), which the round's end sets back to 0 (roundEndReset). What happened before or since a moment is told by the
 * count then and now.
 *
 * - The start of the character's Initiative Count (Follow-Up Shot, Darting Weapon, Two-Hit Combo, Two-Weapon Basics,
 *   p178–190): their own count, before they've done anything else in it, and once a count. The count's actions as it
 *   came round are kept (`countActions`, set as the turn starts), and each count-start action taken moves that mark on
 *   past its own final attack, so a second count-start action may follow it (Hail of Fire's second shot, p184).
 * - The start of a round (Synchronized, p39; First Strike, p72; Overrun, p46): before anyone in the fight has acted.
 * - The surprise round and the fight's first standard round (Shoot First, p71; Overrun, p46).
 * - What answers an attack card does so in the round the card was made (Snap Shot's "immediately", p184), and a
 *   reaction that's the character's next half action (Strut, p68) only while they've taken no action since the card.
 *
 * Page numbers are PDF page indexes (printed page + 2).
 */

/**
 * Why an action taken "at the start of your Initiative Count" can't be taken now, or "" when it can (p178–190).
 * Out of a fight, or before it starts, anyone may.
 * @param {object} input
 * @param {boolean} input.started The fight has started and the character is in it.
 * @param {boolean} input.ownTurn It's the character's count.
 * @param {number} input.round The round under way.
 * @param {number|null} [input.turnStarted] The round the character's count last came round in.
 * @param {number} [input.actions=0] Actions they've taken this round.
 * @param {number} [input.countActions=0] Their actions as the count came round, moved on by count-start actions.
 * @param {string[]} [input.taken] The count-start actions taken this count, by key.
 * @param {string} [input.key] This action's key.
 * @returns {""|"notYourTurn"|"late"|"already"}
 */
export function countStartRefusal({ started, ownTurn, round, turnStarted = null, actions = 0, countActions = 0, taken = [], key = "" }) {
	if (!started) return "";
	if (!ownTurn) return "notYourTurn";
	// A count whose start hasn't been recorded yet (the GC's client is still starting it) is taken to be at its start.
	if (turnStarted !== round) return "";
	if (key && (taken ?? []).includes(key)) return "already";
	if ((Number(actions) || 0) > (Number(countActions) || 0)) return "late";
	return "";
}

/**
 * Whether anyone in a fight has acted yet this round: the round is under way once they have (p39, p72).
 * @param {{id?: string, spent?: number, actions?: number}[]} members Each combatant's record.
 * @param {object} [options]
 * @param {string[]} [options.except] Combatants whose round counts as untouched anyway: those First Strike left
 *   without actions, whose half actions are marked spent (p72).
 * @returns {boolean}
 */
export function roundUnderWay(members, { except = [] } = {}) {
	return (members ?? []).some((member) => !except.includes(member.id) && ((Number(member.spent) || 0) > 0 || (Number(member.actions) || 0) > 0));
}

/**
 * The fight's first standard round: the one after an opening surprise round, else the first (p325).
 * @param {object} input
 * @param {number|null|undefined} [input.recorded] The round the fight recorded as it started.
 * @param {number|null|undefined} [input.surpriseRound] The round that is, or was, the surprise round.
 * @returns {number}
 */
export function firstStandardRound({ recorded = null, surpriseRound = null } = {}) {
	if (Number.isInteger(recorded) && recorded > 0) return recorded;
	return surpriseRound === 1 ? 2 : 1;
}

/**
 * Whether a round is the surprise round or the fight's first standard round (Shoot First, p71; Overrun, p46).
 * @param {object} input
 * @param {number} input.round
 * @param {boolean} [input.surprise=false] It's a surprise round, an Ambush's later one included (p170).
 * @param {number} [input.firstStandard=1] firstStandardRound.
 * @returns {boolean}
 */
export function openingRound({ round, surprise = false, firstStandard = 1 }) {
	if (!Number.isInteger(round) || round < 1) return false;
	return Boolean(surprise) || round <= firstStandard;
}

/**
 * Whether Overrun may be declared now (p46): only at the start of the fight's first round, and never after, so in its
 * first round (an opening surprise round, if there was one, for it's the fight's first seconds) before anyone has acted.
 * A later round, an Ambush's later surprise round among them (p170), is too late.
 * @param {object} input
 * @param {number} input.round The fight's round under way.
 * @param {boolean} [input.acted=false] Someone has acted in it (roundUnderWay).
 * @returns {boolean}
 */
export const overrunMoment = ({ round, acted = false }) => round === 1 && !acted;

/**
 * Whether an attack card is stale for what answers it. The book's reactions all answer the attack at once: "immediately"
 * (Snap Shot, p184; Cleave, p179; Combat Instincts, p174), "when he misses you" (Hand of God, p189), "before any threat is
 * activated" (Peculiar Dodge, p192), and none may be kept for later. So a card is stale once its fight is gone, its round
 * is over, or the turn it was made in has passed to another combatant. A card made outside a fight never is, nor one
 * from before the turn was kept on it (no `turnOf`), past its round.
 * @param {{combat?: string, round?: number, turnOf?: string}|null|undefined} charge What the card charged its attacker's
 *   round (module/actions/combat-actions.js recordAttack), with the combatant whose turn it was.
 * @param {{id: string, round: number, started: boolean, turnOf?: string|null}|null} combat The card's fight now, if it's
 *   still there, with the combatant whose turn it is.
 * @returns {boolean}
 */
export function staleCard(charge, combat) {
	if (!charge?.combat) return false;
	if (!combat?.started || combat.id !== charge.combat) return true;
	if (combat.round !== charge.round) return true;
	return Boolean(charge.turnOf) && combat.turnOf !== undefined && (combat.turnOf ?? "") !== charge.turnOf;
}

/**
 * Whether the attacker's next action is still to come since a card, for a reaction that is that action (Strut's
 * "your next half action", p68): no action taken since in the card's round, or, the round over, none yet in the next.
 * Unknown (an older card, made before the count was kept on it) counts as open in the card's round.
 * @param {{round?: number, after?: number}|null|undefined} charge As staleCard's, with `after`: the attacker's actions
 *   once the attack was counted.
 * @param {{round: number, actions: number}|null} now The attacker's round and actions now.
 * @returns {boolean}
 */
export function nextActionOpen(charge, now) {
	if (!charge || !now) return true;
	const actions = Number(now.actions) || 0;
	if (now.round === (charge.round ?? 0) + 1) return actions === 0;
	if (charge.round !== now.round) return false;
	if (!Number.isInteger(charge.after)) return true;
	return actions <= charge.after;
}
