/**
 * Action dice for agents and for Game Control (p63–65, p399–400, p425–426). Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

/** Most dice a "doubled" ability may roll for each die spent (p65). */
export const MAX_DICE_PER_SPEND = 2;

/** Dice to turn a threat into a critical; multi-tasking adds one (p64, p100). */
export const THREAT_COST = 1;
export const MULTITASKING_THREAT_COST = 1;

/** XP each awarded die is worth at the end of the serial, up to 25 × Career Level (p65). */
export const AWARD_XP = 25;

/**
 * A die spent boosting Defense adds +2 for as many rounds as it rolls, and
 * only one may boost a character's Defense at a time (p64). The GC boosts an
 * NPC's the same way (p399).
 */
export const DEFENSE_BOOST = 2;

/**
 * The dice formula for spending action dice on a roll: each die explodes on
 * its maximum and keeps exploding (p63), and a bonus to action die results
 * applies to every die rolled (p63).
 * @param {object} options
 * @param {number} options.count     Dice spent.
 * @param {number} options.die       Faces, e.g. 6.
 * @param {number} [options.bonus=0] Bonus to each action die's result.
 * @param {number} [options.perDie=1] Dice rolled per die spent: 2 for a "doubled" ability, never more (p65).
 * @param {boolean} [options.dramatic=false] GC dice in a dramatic scene, which also explode on a 1 (p426).
 * @param {"max"|"both"|"none"|"wide"} [options.explode="max"] How the dice explode: the bleak campaign quality
 *   stops player characters' dice exploding and spirited makes them explode on a 1 as well (p408, p410).
 * @returns {string} e.g. "2d6x + 2".
 */
export function actionDiceFormula({ count, die, bonus = 0, perDie = 1, dramatic = false, explode = "max" }) {
	const rolled = count * Math.min(MAX_DICE_PER_SPEND, Math.max(1, perDie));
	const mode = dramatic ? "both" : explode;
	// Lady Luck's Smile explodes the two highest faces (p192).
	const dice = `${rolled}d${die}${mode === "both" ? DRAMATIC_EXPLODE : mode === "none" ? "" : mode === "wide" ? `x>=${die - 1}` : "x"}`;
	const total = bonus * rolled;
	if (!total) return dice;
	return `${dice} ${total < 0 ? "-" : "+"} ${Math.abs(total)}`;
}

/**
 * The dice modifier the system registers for GC dice in a dramatic scene:
 * they explode on their lowest and highest faces (p426). Foundry's own `x`
 * only takes one target.
 */
export const DRAMATIC_EXPLODE = "xe";

/**
 * Whether a GC die explodes in a dramatic scene (p426).
 * @param {number} result
 * @param {number} faces
 * @returns {boolean}
 */
export function explodesDramatic(result, faces) {
	return result === 1 || result === faces;
}

/** Threat Levels run 1 to 20; the GC may shift the default by up to 2 (p425). */
export const MIN_THREAT_LEVEL = 1;
export const MAX_THREAT_LEVEL = 20;
export const THREAT_LEVEL_ADJUSTMENT = 2;

/**
 * A team's default Threat Level: its Career Levels added up, ÷ 5, rounded
 * up, at least 1 and at most 20 (p425).
 * @param {number[]} careerLevels
 * @returns {number}
 */
export function defaultThreatLevel(careerLevels) {
	const total = careerLevels.reduce((sum, level) => sum + level, 0);
	return Math.min(MAX_THREAT_LEVEL, Math.max(MIN_THREAT_LEVEL, Math.ceil(total / 5)));
}

/**
 * The Threat Levels the GC may set a mission to: the team's default, up to 2
 * either way, within 1–20 (p425).
 * @param {number} defaultLevel
 * @returns {{min: number, max: number}}
 */
export function threatLevelRange(defaultLevel) {
	return {
		min: Math.max(MIN_THREAT_LEVEL, defaultLevel - THREAT_LEVEL_ADJUSTMENT),
		max: Math.min(MAX_THREAT_LEVEL, defaultLevel + THREAT_LEVEL_ADJUSTMENT)
	};
}

/**
 * A mission's Threat Level: the team's default moved by the GC's adjustment, within 1–20 (p425).
 * @param {number} defaultLevel
 * @param {number} adjustment −2 to +2.
 * @returns {number}
 */
export function adjustedThreatLevel(defaultLevel, adjustment) {
	const shift = Math.max(-THREAT_LEVEL_ADJUSTMENT, Math.min(THREAT_LEVEL_ADJUSTMENT, Math.trunc(adjustment) || 0));
	return Math.min(MAX_THREAT_LEVEL, Math.max(MIN_THREAT_LEVEL, defaultLevel + shift));
}

/**
 * Table 7.5's steps (p425): the default decreased or increased by 1 or 2, and the default itself. A step is allowed
 * only if it lands within 1–20, so a move that can't change the Threat Level can't change its rewards either.
 * @param {number} defaultLevel
 * @returns {{adjustment: number, level: number, allowed: boolean}[]}
 */
export function threatAdjustments(defaultLevel) {
	const steps = [];
	for (let adjustment = -THREAT_LEVEL_ADJUSTMENT; adjustment <= THREAT_LEVEL_ADJUSTMENT; adjustment++) {
		const level = defaultLevel + adjustment;
		steps.push({ adjustment, level, allowed: level >= MIN_THREAT_LEVEL && level <= MAX_THREAT_LEVEL });
	}
	return steps;
}

/**
 * Each agent's dice at the start of a session: their Career Level's count
 * plus the bonus for a Threat Level above the team's average level (p63).
 * @param {object} options
 * @param {number} options.count         The agent's own starting dice.
 * @param {number} options.threatLevel
 * @param {number[]} options.teamLevels  Every agent's Career Level.
 * @returns {number}
 */
export function sessionDice({ count, threatLevel, teamLevels }) {
	if (!teamLevels.length) return count;
	const average = teamLevels.reduce((sum, level) => sum + level, 0) / teamLevels.length;
	return count + threatLevelDice(threatLevel, average);
}

/**
 * A count of the dice spent this session typed on the record sheet (p501):
 * raising it takes the difference from the agent's pool, and lowering it gives
 * the dice back. No more is spent than the pool holds.
 * @param {{value: number, spent: number}} current  The stored pool and tally.
 * @param {number} spent  The typed count.
 * @returns {{value: number, spent: number}} The values to store.
 */
export function tallySpentDice(current, spent) {
	const paid = Math.min(spent - current.spent, current.value);
	return { value: current.value - paid, spent: current.spent + paid };
}

/**
 * Every action die a character holds now (The Dice are Hot, p191; F-137): the pool, the dice held apart and the goal
 * dice an organization's leaders granted, which are action dice too, only spent on their goal (p391).
 * @param {{pool?: number, apart?: number, goalDice?: {count?: number}[]}} held
 * @returns {number}
 */
export const actionDiceHeld = ({ pool = 0, apart = 0, goalDice = [] } = {}) => (Number(pool) || 0) + (Number(apart) || 0)
	+ (goalDice ?? []).reduce((sum, entry) => sum + Math.max(0, Number(entry?.count) || 0), 0);

/**
 * Extra dice for each agent when the mission's Threat Level is above the
 * team's average Career Level: 1 per 2 points of difference (p63).
 * @param {number} threatLevel
 * @param {number} averageLevel
 * @returns {number}
 */
export function threatLevelDice(threatLevel, averageLevel) {
	return Math.max(0, Math.floor((threatLevel - averageLevel) / 2));
}

/**
 * XP an agent earns at the end of a serial for dice awarded during it:
 * 25 each, at most 25 × Career Level (p65).
 * @param {number} awarded
 * @param {number} careerLevel
 * @returns {number}
 */
export function awardedDiceXp(awarded, careerLevel) {
	return Math.min(AWARD_XP * Math.max(0, awarded), AWARD_XP * Math.max(0, careerLevel));
}

/**
 * The GC's dice at the start of a session: 1 per player character present
 * plus 2 per point of mission Caliber (p399).
 * @param {object} options
 * @param {number} options.characters
 * @param {number} options.caliber     1–5.
 * @returns {number}
 */
export function gcSessionDice({ characters, caliber }) {
	return Math.max(0, characters) + 2 * Math.max(0, caliber);
}

/**
 * What the GC gains during play (p399–400): 1 die per hint, 2 per point of
 * Caliber increase, and 1 each time they award a die to a player. Subplots
 * grant dice by their own rules.
 */
export const GC_GAINS = Object.freeze({ hint: 1, caliberStep: 2, award: 1 });

/** The GC's die types (p399, p454): by NPC type, and a d12 to boost a DC. */
export const GC_DICE = Object.freeze({ standard: 4, minion: 6, henchman: 8, mastermind: 10, dc: 12 });

/** Die sizes in order, for stepping a die up. */
export const DIE_STEPS = Object.freeze([4, 6, 8, 10, 12]);

/**
 * The GC's die for an NPC: by type, one step larger each time the
 * story-critical quality is applied, at most d12 (p453–454).
 * @param {"standard"|"minion"|"henchman"|"mastermind"} type
 * @param {number} [storyCritical=0] Times the quality is applied.
 * @returns {number}
 */
export function gcDie(type, storyCritical = 0) {
	const start = DIE_STEPS.indexOf(GC_DICE[type] ?? GC_DICE.standard);
	return DIE_STEPS[Math.min(DIE_STEPS.length - 1, start + Math.max(0, storyCritical))];
}

/**
 * What the GC can spend dice on without rolling them, and the price (p399–400).
 * Adding campaign qualities and triggering events cost what the GC decides.
 */
export const GC_COSTS = Object.freeze({ promote: 2, cheatFate: 4, dramaticScene: 4 });

/** How much cheaper a villain rank makes saving the NPC from death (henchman p449, mastermind p450). */
export const CHEAT_FATE_DISCOUNT = Object.freeze({ henchman: 1, mastermind: 2 });

/**
 * What it costs the GC to have a special NPC cheat fate (p400): 4 action dice, 1 less for a henchman and 2 less for
 * a mastermind (p449–450).
 * @param {string} [villain="standard"] The NPC's villain rank.
 * @returns {number}
 */
export function cheatFateCost(villain = "standard") {
	return Math.max(0, GC_COSTS.cheatFate - (CHEAT_FATE_DISCOUNT[villain] ?? 0));
}

/** The d12s the GC may spend boosting one DC: 1, or 3 in a dramatic scene (p399, p426). */
export const DC_BOOSTS = Object.freeze({ standard: 1, dramatic: 3 });

/**
 * @param {boolean} dramatic
 * @returns {number} The d12s the GC may spend boosting one DC (p399, p426).
 */
export const dcBoostLimit = (dramatic) => (dramatic ? DC_BOOSTS.dramatic : DC_BOOSTS.standard);

/** The most a dramatic scene's doubling takes an opponent's Initiative to (p426). */
export const DRAMATIC_INITIATIVE_MAX = 50;

/**
 * An opponent's Initiative in a dramatic scene: doubled, at most 50 (p426).
 * The cap never lowers a count already above it, and a count of 0 or less
 * stays as it is.
 * @param {number} count
 * @returns {number}
 */
export function dramaticInitiative(count) {
	if (!Number.isFinite(count) || count <= 0) return count;
	return Math.max(count, Math.min(DRAMATIC_INITIATIVE_MAX, count * 2));
}
