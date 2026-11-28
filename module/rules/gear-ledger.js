/**
 * The agent file's Gear tab as a ledger (design A): which filter a gear row falls under, the picks left unspent and
 * overspent, and the load bar's zones. Pure: no Foundry globals.
 */

/**
 * Which filter a gear row falls under: "mission" for the gear this mission gave the agent, or gear with no source yet
 * (the record sheet's Mission Gear lines, p502), else "owned".
 * @param {{id: string}} row An inventory row.
 * @param {Set<string>} [missionIds] The ids of the Mission Gear rows.
 * @returns {"mission"|"owned"}
 */
export function gearScope(row, missionIds) {
	return missionIds?.has(row?.id) ? "mission" : "owned";
}

/**
 * Whether a gear pick category has no pick to its name: none from the class, none spent and none in reserve (p220–221).
 * @param {{class?: number, spent?: number, reserve?: number}} category
 * @returns {boolean}
 */
export const emptyPickCategory = (category) => !category.class && !category.spent && !category.reserve;

/**
 * How many gear picks are spent past what's allowed (p220–221): the total's overrun, or else the categories' added up.
 * @param {{total: {spent: number, allowed: number}, categories: {over: number}[]}} picks
 * @returns {number}
 */
export function picksOverrun(picks) {
	return Math.max(picks.total.spent - picks.total.allowed, 0) || picks.categories.reduce((sum, category) => sum + Math.max(category.over, 0), 0);
}

/**
 * The load bar: Table 4.3's light, medium and heavy limits for the agent's Strength (p220) as three zones across the bar,
 * each its share of the heavy limit, and a marker at the weight carried, as a share of the same, clamped to the bar.
 * Past the heavy limit the marker stays at the bar's end and `over` says so.
 * @param {{light: number, medium: number, heavy: number}} capacity
 * @param {number} weight Pounds carried.
 * @returns {{zones: {key: string, to: number, share: number}[], marker: number, over: boolean}}
 */
export function loadZones(capacity, weight) {
	const light = Math.max(0, Number(capacity?.light) || 0);
	const medium = Math.max(light, Number(capacity?.medium) || 0);
	const heavy = Math.max(medium, Number(capacity?.heavy) || 0);
	const carried = Math.max(0, Number(weight) || 0);
	const share = (from, to) => (heavy > 0 ? (to - from) / heavy : 0);
	return {
		zones: [
			{ key: "light", to: light, share: share(0, light) },
			{ key: "medium", to: medium, share: share(light, medium) },
			{ key: "heavy", to: heavy, share: share(medium, heavy) }
		],
		marker: heavy > 0 ? Math.min(1, carried / heavy) : (carried > 0 ? 1 : 0),
		over: carried > heavy
	};
}
