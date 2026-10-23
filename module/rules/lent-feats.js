/**
 * Feats a class ability lends to the team as temporary feats (p173): the
 * Scientist's Basic Skill feats and the Scout's Terrain feats for a session
 * (Professor, Trailblazer, p43, p45), and the Grunt's Autofire feats for a
 * combat (Fire Team, p73). A lent feat is a copy on the borrower, held as a
 * temporary feat, stamped with the period it lasts as a mark is
 * (module/rules/feat-uses.js): once that period is over it does nothing, and
 * the GC's client deletes it. Pure functions; page numbers are PDF page indexes
 * (printed page + 2).
 */

import { markInForce } from "./feat-uses.js";

/**
 * @typedef {object} LentStamp
 * @property {"session"|"combat"} per
 * @property {string} until  The period's epoch it was lent in.
 * @property {string} from   The lender's name.
 * @property {string} source The ability's name.
 */

/**
 * Whether a feat counts now: one not lent always does, a lent one only in the period it was lent for. A feat lent
 * for a combat counts while that combat runs, whichever combat is being viewed, when the running ones are given.
 * @param {LentStamp|null|undefined} lent
 * @param {Record<string, string>} now The current epoch of each period.
 * @param {string[]|null} [running] The ids of the combats running now; without them, the viewed combat's.
 * @returns {boolean}
 */
export function lentInForce(lent, now, running = null) {
	if (!lent) return true;
	if (lent.per === "combat" && running) return lent.until !== "" && running.includes(lent.until);
	return markInForce(lent, now);
}

/**
 * The feats a lender may lend from a tree: those held for good, not lent to them, one of each name.
 * @param {{id: string, name: string, tree: string, held?: string, lent?: LentStamp|null}[]} feats
 * @param {string} tree
 * @returns {object[]}
 */
export function lendableFeats(feats, tree) {
	const seen = new Set();
	return (feats ?? []).filter((feat) => {
		const name = String(feat.name).toLowerCase();
		if (feat.tree !== tree || (feat.held ?? "permanent") !== "permanent" || feat.lent || seen.has(name)) return false;
		seen.add(name);
		return true;
	});
}

/**
 * What lending some feats to one borrower does: the names to give, those the borrower already holds in force (which
 * a temporary copy wouldn't add to, p173), and the ids of their lent copies whose period is over.
 * @param {{id: string, name: string, lent?: LentStamp|null}[]} held The borrower's feats.
 * @param {string[]} names The feats lent.
 * @param {Record<string, string>} now
 * @param {string[]|null} [running] The ids of the combats running now (lentInForce).
 * @returns {{give: string[], kept: string[], stale: string[]}}
 */
export function lendPlan(held, names, now, running = null) {
	const inForce = new Set((held ?? []).filter((feat) => lentInForce(feat.lent, now, running)).map((feat) => String(feat.name).toLowerCase()));
	const wanted = [...new Set(names ?? [])];
	return {
		give: wanted.filter((name) => !inForce.has(String(name).toLowerCase())),
		kept: wanted.filter((name) => inForce.has(String(name).toLowerCase())),
		stale: (held ?? []).filter((feat) => feat.lent && !lentInForce(feat.lent, now, running)).map((feat) => feat.id)
	};
}
