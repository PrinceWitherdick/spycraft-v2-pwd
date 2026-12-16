/**
 * The round at the table (M160): what tells a user it's their move, when a round reveals and resolves by itself, the
 * Advantage picker's counts, a hand's filters and the GC's picks for an NPC side, and one card for a round. Pure, with
 * no Foundry globals.
 */

/** The seconds the count runs before a round reveals or resolves by itself, which the GC may stop (M160 item 2). */
export const AUTO_COUNT = Object.freeze({ reveal: 5, resolve: 3 });

/**
 * A call to action as one string, so a change of it can be told.
 * @param {{key: string, data?: object, tone: string}|null} cta
 * @returns {string}
 */
export const ctaSignature = (cta) => (cta ? `${cta.tone}|${cta.key}|${JSON.stringify(cta.data ?? {})}` : "");

/**
 * The conflicts whose call to action has just become one asking something of this user (M160 item 1).
 * A conflict seen for the first time nudges only when `fresh` is set (it was started, or reached, after the user came).
 * @param {Map<string, string>} seen Each conflict's last signature, by id. Not changed.
 * @param {{id: string, cta: object}[]} current
 * @param {{fresh?: boolean}} [options]
 * @returns {{nudge: string[], seen: Map<string, string>}}
 */
export function nudges(seen, current, { fresh = true } = {}) {
	const next = new Map();
	const nudge = [];
	for (const { id, cta } of current) {
		const signature = ctaSignature(cta);
		next.set(id, signature);
		if (cta?.tone !== "act") continue;
		const before = seen.get(id);
		if (before === undefined ? fresh : before !== signature) nudge.push(id);
	}
	return { nudge, seen: next };
}

/**
 * The step a conflict holds for its button this round (M162 item 2): one an undo took back doesn't run again by itself.
 * @param {{round?: number, autoHeld?: {round: number, step: string}|null}|null|undefined} conflict
 * @returns {string} The step, or "".
 */
export const heldStep = (conflict) => (conflict?.autoHeld && conflict.autoHeld.round === conflict.round ? conflict.autoHeld.step ?? "" : "");

/**
 * Which step a conflict takes by itself (M160 item 2): reveal once both sides have picked, resolve once every roll and
 * help is in with no tie to break. Never alongside a combat, which reveals on the Predator's Initiative Count (p367),
 * nor a step held for its button this round (heldStep).
 * @param {object} facts
 * @param {boolean} facts.auto The world setting.
 * @param {boolean} [facts.combat] The conflict runs alongside a combat.
 * @param {string} facts.stage stageOf()
 * @param {boolean} [facts.rolled] Both sides have rolled.
 * @param {number} [facts.helpersMissing] Helpers still to roll, not sitting out.
 * @param {boolean} [facts.tied] Level rolls with no roll-off.
 * @param {string} [facts.held] heldStep()
 * @param {boolean} [facts.calling] A side may still call the other's Strategy, which comes after both have chosen and
 *   before the reveal (Driving Instincts, p194): the reveal waits for it, or for the GC's button (F-085).
 * @returns {"reveal"|"resolve"|null}
 */
export function autoStep({ auto, combat = false, stage, rolled = false, helpersMissing = 0, tied = false, held = "", calling = false }) {
	if (!auto || combat) return null;
	const step = stage === "reveal" ? (calling ? null : "reveal") : stage === "roll" && rolled && helpersMissing === 0 && !tied ? "resolve" : null;
	return step && step !== held ? step : null;
}

/**
 * A group's step taken by itself (p366, p385): every pair's, or none. A step any pair holds waits for its button.
 * @param {boolean} auto
 * @param {object[]} pairs Each active pair's autoStep facts, without `auto`.
 * @returns {"reveal"|"resolve"|null}
 */
export function groupAutoStep(auto, pairs) {
	if (!auto || !pairs.length || pairs.some((pair) => pair.combat)) return null;
	if (pairs.every((pair) => pair.stage === "reveal")) return pairs.some((pair) => pair.held === "reveal" || pair.calling) ? null : "reveal";
	const steps = pairs.map((pair) => autoStep({ ...pair, auto }));
	if (pairs.every((pair) => pair.stage === "roll") && steps.every((step) => step === "resolve")) return "resolve";
	return null;
}

/**
 * The counts the winner had set in the picker, kept across a render (M160 item 3): only Advantages still offered, whole,
 * and no more in all than earned.
 * @param {Record<string, number>|null|undefined} saved
 * @param {string[]} offered
 * @param {number} earned
 * @returns {Record<string, number>}
 */
export function keptCounts(saved, offered, earned) {
	let left = Math.max(0, Math.trunc(Number(earned) || 0));
	const counts = {};
	for (const key of offered) {
		const value = Math.min(left, Math.max(0, Math.trunc(Number(saved?.[key]) || 0)));
		if (value > 0) counts[key] = value;
		left -= value;
	}
	return counts;
}

/**
 * The picker's extra choices that show, each only while its Advantage has a count (M160 item 3): the Room's grade, the
 * Lead taken off Smash, Impact's target, and a hack's wipes.
 * @param {Record<string, number>} counts
 * @returns {{roomGrade: boolean, smashInstead: boolean, impactTarget: boolean, wipes: boolean}}
 */
export function pickerExtras(counts) {
	const has = (key) => (counts?.[key] ?? 0) > 0;
	return { roomGrade: has("room"), smashInstead: has("lead"), impactTarget: has("impact"), wipes: has("backDoor") || has("silhouette") };
}

/**
 * How many earned Advantages the picks leave untaken (M160 item 3).
 * @param {Record<string, number>} counts
 * @param {number} earned
 * @returns {number}
 */
export const untaken = (counts, earned) => Math.max(0, (Number(earned) || 0) - Object.values(counts ?? {}).reduce((sum, value) => sum + (Number(value) || 0), 0));

/**
 * A side's helpers this round, less those sitting it out (M160 item 4).
 * @param {string[]} helpers UUIDs.
 * @param {string[]|undefined} sittingOut
 * @returns {string[]}
 */
export const activeHelpers = (helpers, sittingOut) => helpers.filter((uuid) => !(sittingOut ?? []).includes(uuid));

/**
 * The Advantages a hand's cards give, for its filter (M160 item 6), in the order first met. A card giving any of them
 * adds none.
 * @param {{advantages: string[]|"any"}[]} cards
 * @returns {string[]}
 */
export function handAdvantages(cards) {
	const keys = [];
	for (const card of cards) {
		if (!Array.isArray(card.advantages)) continue;
		for (const key of card.advantages) if (!keys.includes(key)) keys.push(key);
	}
	return keys;
}

/**
 * Whether a card shows under a hand's filters (M160 item 6): blocked cards hidden if asked, and only those giving the
 * Advantage picked (a card giving any of them always does).
 * @param {{blocked: boolean, advantages: string[]|"any"}} card
 * @param {{hideBlocked?: boolean, advantage?: string}} filters
 * @returns {boolean}
 */
export function cardShown(card, { hideBlocked = false, advantage = "" } = {}) {
	if (hideBlocked && card.blocked) return false;
	if (!advantage) return true;
	return card.advantages === "any" || (Array.isArray(card.advantages) && card.advantages.includes(advantage));
}

/**
 * The legal cards with the best modifier this round, for the GC's NPC hand (M160 item 7). A card is legal unless its
 * requirements fail; one the window can't check counts as legal, as a pick allows it.
 * @param {{key: string, blocked: boolean, total: number}[]} cards
 * @returns {string[]} Their keys.
 */
export function bestCards(cards) {
	const legal = cards.filter((card) => !card.blocked);
	if (!legal.length) return [];
	const best = Math.max(...legal.map((card) => card.total));
	return legal.filter((card) => card.total === best).map((card) => card.key);
}

/**
 * A legal card at random, for the GC's NPC hand (M160 item 7).
 * @param {{key: string, blocked: boolean}[]} cards
 * @param {() => number} [random=Math.random] A number from 0 up to 1.
 * @returns {string|null}
 */
export function randomCard(cards, random = Math.random) {
	const legal = cards.filter((card) => !card.blocked);
	if (!legal.length) return null;
	return legal[Math.min(legal.length - 1, Math.floor(random() * legal.length))].key;
}

/**
 * A round's card with a new section (M160 item 9): the reveal's card takes the result and the Advantages in place of
 * cards of their own. A section with the same `part` as one already there replaces it, so a round resolved again shows
 * its result once.
 * @param {{part: string}[]} sections
 * @param {{part: string}} section
 * @returns {{part: string}[]}
 */
export function withSection(sections, section) {
	const at = (sections ?? []).findIndex((entry) => entry.part === section.part);
	if (at < 0) return [...(sections ?? []), section];
	return sections.map((entry, index) => (index === at ? section : entry));
}

/**
 * Whether a finished conflict's ending waits on its winner (M160 item 8): moves still open that nobody passed.
 * @param {{status: string, ending?: object}} conflict
 * @param {string[]} moves endingMoves()
 * @returns {boolean}
 */
export const endingUnsettled = (conflict, moves) => conflict.status === "ended" && moves.length > 0 && !conflict.ending?.passed;
