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
import { checkPrerequisites } from "./prerequisites.js";

/**
 * @typedef {object} LentStamp
 * @property {"session"|"combat"|"mission"} per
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
 * Whether a lent feat goes as the mission ends (End Mission), before a new one starts (p31, p37; F-267): one held for
 * the mission, a class ability's temporary feat (SWAT, Smooth Operator, Renaissance Man).
 * @param {LentStamp|null|undefined} lent
 * @returns {boolean}
 */
export const endsWithMission = (lent) => lent?.per === "mission";

/**
 * The feats a lender may lend from a tree, or from any of several (Fight Club's Melee or Unarmed Combat feats, p68;
 * M106): those held for good, not lent to them, one of each name.
 * @param {{id: string, name: string, tree: string, held?: string, lent?: LentStamp|null}[]} feats
 * @param {string|string[]} tree
 * @returns {object[]}
 */
export function lendableFeats(feats, tree) {
	const trees = [tree].flat();
	const seen = new Set();
	return (feats ?? []).filter((feat) => {
		const name = String(feat.name).toLowerCase();
		if (!trees.includes(feat.tree) || (feat.held ?? "permanent") !== "permanent" || feat.lent || seen.has(name)) return false;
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

/**
 * The feats a class ability's temporary feat for the mission may be (SWAT, Smooth Operator, Art of War…, p31): those
 * of its tree the agent doesn't hold, whose prerequisites aren't known to fail (p173). A temporary feat may meet
 * another's prerequisites, so the facts count every feat held. One of each name, by name; `unknown` when some term
 * can't be checked.
 * @param {object} input
 * @param {{uuid: string, name: string, system: {tree: string}, requirements: object[]}[]} input.catalog
 * @param {string} input.tree
 * @param {import("./prerequisites.js").PrerequisiteFacts} input.facts
 * @param {string[]} input.held The names of the feats the agent holds now.
 * @returns {{uuid: string, name: string, unknown: boolean}[]}
 */
export function temporaryFeatChoices({ catalog, tree, facts, held }) {
	const taken = new Set((held ?? []).map((name) => String(name).toLowerCase()));
	const choices = [];
	for (const entry of catalog ?? []) {
		const name = String(entry.name).toLowerCase();
		if (entry.system?.tree !== tree || taken.has(name)) continue;
		const check = checkPrerequisites(entry.requirements ?? [], facts);
		if (!check.met) continue;
		taken.add(name);
		choices.push({ uuid: entry.uuid, name: entry.name, unknown: check.unknown.length > 0 });
	}
	return choices.sort((a, b) => a.name.localeCompare(b.name));
}
