/**
 * M147: two class abilities M126 left as counters, worked out from what the Foundry side gathers
 * (module/actions/class-extras.js). Pure functions, no Foundry globals.
 * - The Switcheroo (Transporter, p85): from Level 10, once a session, when the cargo is stolen, killed or otherwise
 *   taken without the Transporter's consent, the Transporter may say it was a decoy all along. Anyone may see through
 *   the decoy with an Analysis (Wis) check at DC 15, but not until 1 minute has passed since the ability was used. The
 *   Transporter spends 1 hour fetching the real cargo from where it was hidden.
 * - Crowd Control (Counter-Terrorist, p71): as a full action, one set of instructions to non-combatant standard NPCs
 *   who can see or hear the Counter-Terrorist, as many as 10 × their Charisma score. The instructions must be clear,
 *   brief, take no more than 1 round and include no attack. The NPCs follow them during the next round. When 2 or more
 *   Counter-Terrorists give the same NPCs contradictory instructions at once, every use is spent and none takes hold.
 */

/** The Switcheroo's decoy check: Analysis (Wis) at DC 15 (p85). */
export const DECOY_CHECK = Object.freeze({ skill: "analysis", attribute: "wis", dc: 15 });

/** Seconds after the Switcheroo before its decoy can be seen through: 1 minute (p85). */
export const DECOY_WAIT = 60;

/** Seconds the Transporter spends fetching the real cargo: 1 hour (p85). */
export const FETCH_TIME = 3600;

/** The flag on a Transporter holding their last Switcheroo: {card, at, cargo, fetched}. */
export const SWITCHEROO_FLAG = "switcheroo";

/**
 * Seconds left before a decoy can be seen through (p85): 0 once a minute has passed since the Switcheroo.
 * @param {number} usedAt The game clock when it was used, in seconds.
 * @param {number} now The game clock now, in seconds.
 * @returns {number}
 */
export function decoyWait(usedAt, now) {
	const passed = (Number(now) || 0) - (Number(usedAt) || 0);
	return Math.max(0, Math.ceil(DECOY_WAIT - passed));
}

/** The flag on an NPC holding the Crowd Control instructions it's following: {by, byName, text, card, combat, round, at, cancelled}. */
export const CROWD_FLAG = "crowdControl";

/** NPCs per point of Charisma score (p71). */
export const CROWD_PER_CHA = 10;

/**
 * How many NPCs one Crowd Control reaches (p71): 10 × the Charisma score.
 * @param {number} cha The Charisma score (not its modifier).
 * @returns {number}
 */
export const crowdLimit = (cha) => CROWD_PER_CHA * Math.max(0, Math.trunc(Number(cha)) || 0);

/**
 * Whether the NPCs a Crowd Control targets can take its instructions (p71), and how many they are. Each must be a
 * standard NPC with the Non-Combatant quality (p450) who can see or hear the Counter-Terrorist; a crowd counts as its
 * members. A problem names the first rule broken: "none" (nobody targeted), "special", "combatant", "unaware" or
 * "many".
 * @param {{special: boolean, nonCombatant: boolean, perceives: boolean, crowd?: number}[]} targets
 * @param {number} cha The Charisma score.
 * @returns {{count: number, limit: number, problem: string}}
 */
export function crowdTargets(targets, cha) {
	const list = targets ?? [];
	const count = list.reduce((sum, target) => sum + Math.max(1, Math.trunc(Number(target.crowd)) || 1), 0);
	const limit = crowdLimit(cha);
	const problem = !list.length ? "none"
		: list.some((target) => target.special) ? "special"
			: list.some((target) => !target.nonCombatant) ? "combatant"
				: list.some((target) => !target.perceives) ? "unaware"
					: count > limit ? "many" : "";
	return { count, limit, problem };
}

/**
 * When a Crowd Control's instructions are followed (p71): the round after the one it's given in. Out of a started
 * combat, the instructions are given at a moment of the game clock and followed over the next round.
 * @param {{combat?: string|null, round?: number|null, at?: number}} given
 * @returns {{combat: string|null, round: number|null, at: number}}
 */
export function crowdRound({ combat = null, round = null, at = 0 } = {}) {
	return combat ? { combat, round: (Math.trunc(Number(round)) || 0) + 1, at: Number(at) || 0 } : { combat: null, round: null, at: Number(at) || 0 };
}

/**
 * Whether two Crowd Control instructions are given at once (p71): by different Counter-Terrorists, in the same round
 * of the same combat, or out of combat at the same moment of the game clock (within a round of each other).
 * @param {{by: string, combat?: string|null, round?: number|null, at?: number, cancelled?: boolean}|null|undefined} held
 * @param {{by: string, combat?: string|null, round?: number|null, at?: number}} fresh
 * @param {number} [roundSeconds=6] Seconds in a round.
 * @returns {boolean}
 */
export function crowdClash(held, fresh, roundSeconds = 6) {
	if (!held || held.cancelled || !fresh || held.by === fresh.by) return false;
	if (held.combat || fresh.combat) return Boolean(held.combat) && held.combat === fresh.combat && Number(held.round) === Number(fresh.round);
	return Math.abs((Number(held.at) || 0) - (Number(fresh.at) || 0)) < roundSeconds;
}

/**
 * Whether an NPC's held instructions are the ones it follows in a combat's round (p71): given in the round before, and
 * not cancelled.
 * @param {{combat?: string|null, round?: number|null, cancelled?: boolean}|null|undefined} held
 * @param {string} combat
 * @param {number} round
 * @returns {boolean}
 */
export const followsCrowdOrders = (held, combat, round) => Boolean(held) && !held.cancelled && Boolean(held.combat)
	&& held.combat === combat && crowdRound(held).round === Number(round);
