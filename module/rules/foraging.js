/**
 * Foraging (Survival, p168): living off the land at the end of a day's travel without food and shelter. The party fed
 * heals at the standard rate; one that goes hungry heals at half, and three such days running start them starving
 * (p351). Pure: module/actions/foraging.js keeps each character's record and the healing reads it.
 */

/**
 * The numbers (p168): the days a success feeds the party (2 on a threat, 7 on a critical success), the healing rate of a
 * hungry day, the hungry days running before starving, and what an error or critical failure leaves of the overland
 * travel.
 */
export const FORAGING = Object.freeze({
	fedDays: Object.freeze({ success: 1, threat: 2, criticalSuccess: 7 }),
	hungryRate: 0.5,
	starveAfter: 3,
	travel: Object.freeze({ error: 0.5, criticalFailure: 0.25 })
});

/**
 * What a Foraging check's tier does (p168).
 * @param {string} tier
 * @returns {{fedDays: number, travel: number}} No days fed leaves the party hungry; `travel` is the share of the
 *   overland rate left.
 */
export const foragingOutcome = (tier) => ({ fedDays: FORAGING.fedDays[tier] ?? 0, travel: FORAGING.travel[tier] ?? 1 });

/**
 * @typedef {object} ForageRecord A character's record of the party's foraging.
 * @property {number} day          The game day of the last Foraging check for them.
 * @property {number} streak       Hungry days running, 0 when they're fed that day: on a hungry day they heal at half.
 * @property {number} [fedThrough] The last game day a success feeds them.
 */

/**
 * A character's record after a Foraging check on a day. A failure while an earlier success still feeds them leaves
 * them fed.
 * @param {ForageRecord|null} previous
 * @param {{day: number, tier: string}} check
 * @returns {ForageRecord}
 */
export function forageRecord(previous, { day, tier }) {
	const { fedDays } = foragingOutcome(tier);
	const before = previous?.streak ?? 0;
	const stillFed = previous?.fedThrough != null && previous.fedThrough >= day;
	let streak = 0;
	if (!fedDays && !stillFed) streak = previous?.day === day ? Math.max(1, before) : previous?.day === day - 1 ? before + 1 : 1;
	return {
		day, streak,
		...(fedDays ? { fedThrough: day + fedDays - 1 } : previous?.fedThrough != null ? { fedThrough: previous.fedThrough } : {})
	};
}

/**
 * Whether a run of hungry days has started the character starving (p168).
 * @param {ForageRecord|null} record
 * @returns {boolean}
 */
export const starving = (record) => (record?.streak ?? 0) >= FORAGING.starveAfter;

/**
 * The healing rate a character's foraging leaves for a day: half on a hungry day nothing else fed them (p168).
 * @param {ForageRecord|null} record
 * @param {number} day
 * @returns {number}
 */
export const forageRate = (record, day) => (record?.streak && record.day === day ? FORAGING.hungryRate : 1);
