/**
 * Ambush (Tactics, p170): a quick or slow ambush prepared against an enemy's
 * Notice/Awareness or Search/Perception. Pure: module/actions/ambush.js marks
 * those it favors, and the fight reads them.
 */

/**
 * The two ways to prepare one (p170). A quick ambush takes 1 minute and 2 more error range for +2 Initiative and 1d6
 * sneak attack; a slow one takes 10 minutes for +5 and 2d6. Either gives a half action surprise round.
 */
export const AMBUSH_SPEEDS = Object.freeze({
	quick: Object.freeze({ minutes: 1, error: 2, initiative: 2, sneak: 1 }),
	slow: Object.freeze({ minutes: 10, error: 0, initiative: 5, sneak: 2 })
});

/** A critical failure's Initiative bonus for the enemy (p170). */
export const AMBUSH_TURNED_INITIATIVE = 5;

/**
 * @typedef {object} AmbushEdge What an Ambush gives one side for the fight it opens.
 * @property {"ambushers"|"targets"} side Who gets it: the ambusher and helpers, or the target group.
 * @property {number} initiative       Initiative bonus.
 * @property {number} sneak            Sneak attack dice (d6) on each attack in the surprise round.
 * @property {number} actions          Free or half actions in the surprise round.
 */

/**
 * What an Ambush check's tier gives (p170). Success: the ambushers' surprise round, Initiative bonus and sneak attack
 * dice. A threat doubles the bonus; a critical success gives 2 actions in the surprise round. Failure: combat as
 * standard. An error gives the target group a half action surprise round; a critical failure gives them +5
 * Initiative as well.
 * @param {string} tier
 * @param {"quick"|"slow"} speed
 * @returns {AmbushEdge|null}
 */
export function ambushEdge(tier, speed) {
	const row = AMBUSH_SPEEDS[speed] ?? AMBUSH_SPEEDS.quick;
	switch (tier) {
		case "success": return { side: "ambushers", initiative: row.initiative, sneak: row.sneak, actions: 1 };
		case "threat": return { side: "ambushers", initiative: row.initiative * 2, sneak: row.sneak, actions: 1 };
		case "criticalSuccess": return { side: "ambushers", initiative: row.initiative, sneak: row.sneak, actions: 2 };
		case "error": return { side: "targets", initiative: 0, sneak: 0, actions: 1 };
		case "criticalFailure": return { side: "targets", initiative: AMBUSH_TURNED_INITIATIVE, sneak: 0, actions: 1 };
		default: return null;
	}
}

/**
 * Whether a character's ambush edge still holds (module/actions/ambush.js): from the scene it was set in, until the
 * fight it opens has had its surprise round.
 * @param {{scene: string, combat?: string|null}|null} edge
 * @param {{scene: string, combat: string|null, started: boolean, surprise: boolean, after?: number|null, extra?: number}} now
 *   Where things stand: the scene, and the character's fight, if any; with `after`, the rounds since its surprise round
 *   (0 in it), and `extra`, the rounds past it a feat makes the edge last (Containment Basics' 3, p174).
 * @returns {boolean}
 */
export function ambushHolds(edge, now) {
	if (!edge || edge.scene !== now.scene) return false;
	if (!edge.combat) return !now.started || now.combat === null;
	return edge.combat === now.combat && (!now.started || now.surprise || ambushExtended(now));
}

/**
 * Whether a fight is within the rounds past its surprise round that a feat makes an ambush's edge last (p174).
 * @param {{after?: number|null, extra?: number}} now
 * @returns {boolean}
 */
export const ambushExtended = ({ after = null, extra = 0 } = {}) => after !== null && after >= 0 && after <= extra && extra > 0;
