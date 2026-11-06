/**
 * What one character's feat or class ability does for their whole side
 * (p51, p73, p83–84, p176–177): a bonus each member gets from the best
 * holder among them, and cover that reaches the members near a holder.
 * Pure: module/actions/team-rules.js reads the map and the fight. Page
 * numbers are PDF page indexes (printed page + 2).
 */

/** Statuses that take a character out of their side's count and abilities: fallen, not merely caught off guard. */
export const OUT_OF_FIGHT = Object.freeze(["dead", "dying", "unconscious", "helpless"]);

/**
 * Whether a character is still in the fight for their side (p174): flat-footed, stunned or held, they still count.
 * @param {Iterable<string>|undefined} statuses
 * @returns {boolean}
 */
export function inFight(statuses) {
	const held = new Set(statuses ?? []);
	return !OUT_OF_FIGHT.some((status) => held.has(status));
}

/**
 * The bonus each member of a side gets from the best holder on it they're in touch with, as Stratagem's Initiative
 * Count each round (p83): the holders don't add up, and a holder who can't act gives nothing. A holder always reaches
 * themself; another member only when `reaches` says so (a teammate who can see or hear them; M75).
 * @param {{id: string, side: number, value: number, able: boolean}[]} members Every combatant, with their side
 *   (dispositionSide) and their own bonus.
 * @param {(holder: string, member: string) => boolean} [reaches] Whether a holder's bonus reaches a member, by id.
 * @returns {Map<string, {value: number, from: string}>} By member id, only those who get something.
 */
export function sideBonuses(members, reaches = () => true) {
	const holders = (members ?? []).filter((member) => member.able && member.side && member.value > 0);
	const result = new Map();
	for (const member of members ?? []) {
		let best = null;
		for (const holder of holders) {
			if (holder.side !== member.side || (holder.id !== member.id && !reaches(holder.id, member.id))) continue;
			if (!best || holder.value > best.value) best = { value: holder.value, from: holder.id };
		}
		if (best) result.set(member.id, best);
	}
	return result;
}

/**
 * What the holders of one effect on a side give it together (p73, p83–84, p174–177): "any" whether someone holds it at
 * all (Ten Against Ten Thousand), "max" the best holder's, since they don't stack (Tactical Advantage's easier Joint
 * Action), "sum" everyone's added up (Improved Fortune's dice), "set" every holder's entries.
 * @param {unknown[]} values Each holder's value of the effect.
 * @param {"any"|"max"|"sum"|"set"} merge
 * @returns {boolean|number|unknown[]}
 */
export function mergeSide(values, merge) {
	const list = values ?? [];
	switch (merge) {
		case "max": return Math.max(0, ...list.map((value) => Number(value) || 0));
		case "sum": return list.reduce((total, value) => total + (Number(value) || 0), 0);
		case "set": return [...new Set(list.flatMap((value) => (Array.isArray(value) ? value : [value])))];
		default: return list.some(Boolean);
	}
}

/**
 * The cover a side's holders give one member (Horde Basics, Portable Cover, p176, p51), in quarters: the best entry
 * whose reach takes in the member. An entry without `within` reaches the whole side.
 * @param {{steps: number, within?: number|null, feet: number}[]} entries Each holder's entries, with the feet from that
 *   holder to the member (0 for the member's own).
 * @returns {number}
 */
export function sideCoverSteps(entries) {
	let steps = 0;
	for (const entry of entries ?? []) {
		const reaches = entry.within == null || (Number.isFinite(entry.feet) && entry.feet <= entry.within);
		if (reaches) steps = Math.max(steps, Math.max(0, Math.min(4, Number(entry.steps) || 0)));
	}
	return steps;
}
