/**
 * M89: cover that's better than it looks. Pure parts; module/actions/cover-feats.js is the Foundry side.
 *
 * - Personal and scenery cover add up (p347): the best cover in the character's square (a hostage, Horde Basics' cover)
 *   plus the best between them and the attacker (walls, the vehicle they ride, Portable Cover's scenery cover), at most
 *   total cover.
 * - Aquatic Training (p208) and Home Turf (p209): cover of ¼ to ¾ is ¼ better while it comes from being partly
 *   submerged, or while the character is on their home turf. Each is a `coverRise` effect whose `when` says when
 *   (module/rules/feat-rules.js); raisedCover applies them.
 * - Superior Cover (p177): the DR lasts 1 full round, or until the character no longer has any cover.
 */
import { stackCover } from "./combat.js";

/** Home Turf's mark while the character says they're on their home turf, for the scene (p209). */
export const HOME_TURF_MARK = "homeTurf";

/** Superior Cover's mark while its DR lasts (p177). */
export const HUNKER_MARK = "superiorCover";

/**
 * The best cover a side's entries give a member (Horde Basics, Portable Cover, p176, p51), split into personal cover
 * (in their square) and scenery cover (between them and the attacker). An entry marked `scenery` is scenery cover;
 * any other is personal. An entry without `within` reaches the whole side.
 * @param {{steps: number, within?: number|null, feet: number, scenery?: boolean}[]} entries
 * @returns {{personal: number, scenery: number}} Both in quarters.
 */
export function sideCoverKinds(entries) {
	const best = { personal: 0, scenery: 0 };
	for (const entry of entries ?? []) {
		const reaches = entry?.within == null || (Number.isFinite(entry.feet) && entry.feet <= entry.within);
		if (!reaches) continue;
		const kind = entry.scenery ? "scenery" : "personal";
		best[kind] = Math.max(best[kind], Math.max(0, Math.min(4, Number(entry.steps) || 0)));
	}
	return best;
}

/**
 * A target's cover from everything the map and their side say (p347): the best personal cover and the best scenery
 * cover, added together.
 * @param {object} input All in quarters.
 * @param {number} [input.hostage=0]      A hostage held (personal, p344).
 * @param {number} [input.sidePersonal=0] Their side's personal cover (Horde Basics, p176).
 * @param {number} [input.walls=0]        Walls between the two (scenery).
 * @param {number} [input.sideScenery=0]  Their side's scenery cover (Portable Cover, p51).
 * @param {number} [input.aboard=0]       The vehicle they ride (scenery, p295–296).
 * @returns {{personal: number, scenery: number, steps: number}}
 */
export function stackedCover({ hostage = 0, sidePersonal = 0, walls = 0, sideScenery = 0, aboard = 0 } = {}) {
	const personal = Math.max(0, hostage || 0, sidePersonal || 0);
	const scenery = Math.max(0, walls || 0, sideScenery || 0, aboard || 0);
	return { personal, scenery, steps: stackCover(personal, scenery) };
}

/**
 * Cover made better by the rises that apply (Aquatic Training, Home Turf, p208–209): each takes cover of ¼ to ¾ up a
 * quarter. No cover stays none, and total cover can't rise.
 * @param {number} steps Cover in quarters, 0–4.
 * @param {number} rises How many rises apply.
 * @returns {number}
 */
export function raisedCover(steps, rises) {
	const base = Math.max(0, Math.min(4, Math.trunc(Number(steps) || 0)));
	const count = Math.max(0, Math.trunc(Number(rises) || 0));
	return base >= 1 && base <= 3 ? Math.min(4, base + count) : base;
}

/**
 * Whether Superior Cover's DR still holds (p177): while the character has any cover. Cover read from the map or their
 * side when they hunkered down is read again; cover the player set by hand, with none read, is taken to hold until
 * the character moves, unless the map then shows some.
 * @param {object} input
 * @param {number} input.read  The cover read when they hunkered down, in quarters.
 * @param {number} input.now   The cover read now, in quarters.
 * @param {boolean} input.moved The character's token has moved since.
 * @returns {boolean}
 */
export function hunkerHolds({ read, now, moved }) {
	if (now > 0) return true;
	return !(read > 0) && !moved;
}
