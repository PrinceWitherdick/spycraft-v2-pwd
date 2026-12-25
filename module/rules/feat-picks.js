/**
 * Feat picks that class abilities limit or widen. Pure functions with no
 * Foundry globals. Page numbers are PDF pages.
 *
 * - A class's Bonus Feat gives feats from named trees only, such as the
 *   Hacker's Gear or Advanced Skill feats (p38): an ability's `bonusFeats`
 *   effect with `trees`. The agent doesn't say which feat fills which pick;
 *   the picks are fitted to the feats held (fitBonusFeats), and only feats
 *   that fit no pick and are past the free choices are warned about.
 * - Intense Study's picks read the career level 2 higher for their
 *   prerequisites (p44): the effect's `prereqCareerLevel`.
 * - A tree's prerequisites may read the base attack bonus or career level
 *   higher: the Mark feats (p192) and Magic Touch (p82), `prereqBoost`
 *   ({tree, value, on?: "bab"|"careerLevel"}).
 * - Glib Explanation and Statesman extend the Hustler and Diplomat feats to
 *   another skill (p68, p78): the `featCovers` effect ({option, skill}) widens
 *   that Basic Skill feat and every Skill Mastery feat chosen for it.
 */

import { checkPrerequisites, optionKeyOf } from "./prerequisites.js";

/**
 * @typedef {object} BonusFeatSlot
 * @property {string} ref          The ability rule's ref.
 * @property {string} name         The ability's name.
 * @property {string} className
 * @property {string[]} trees      The trees its feats come from.
 * @property {number} count        How many feats it gives.
 * @property {number} careerLevel  How much higher its feats read the career level for their prerequisites.
 */

/**
 * The class bonus feats limited to trees, from the agent's rules.
 * @param {object[]} rules From sourceRules, their values worked out.
 * @param {Record<string, string>} [classNames] Class names by class id.
 * @returns {BonusFeatSlot[]}
 */
export function bonusFeatSlots(rules, classNames = {}) {
	const slots = [];
	for (const rule of rules ?? []) {
		if (rule.kind !== "effect" || rule.key !== "bonusFeats" || !rule.trees?.length) continue;
		const count = Math.max(0, Math.trunc(Number(rule.value) || 0));
		if (!count) continue;
		// A class ability's ref is "ability:<classId>:<key>/<id>".
		const classId = String(rule.ref ?? "").split(":")[1] ?? "";
		slots.push({
			ref: rule.ref, name: rule.name ?? "", className: classNames[classId] ?? "", trees: [...rule.trees], count,
			careerLevel: Math.max(0, Number(rule.prereqCareerLevel) || 0)
		});
	}
	return slots;
}

/**
 * The picks a class ability gives in place of a feat it names that the agent held already (p173): 1 feat of the same
 * tree, its prerequisites met as any chosen feat's are. The agent "already possesses" the feat when it was taken at a
 * Career Level before the one the ability came at (`takenAt`); a feat with no level kept, or taken as the agent was
 * made, is read as the grant's own, since nothing says otherwise.
 * @param {object} input
 * @param {{type: string, text?: string, source?: string, sourceName?: string}[]} input.grants From sourceGrants.
 * @param {{id: string, name: string, tree: string, takenAt?: number|null, held?: string}[]} input.feats The feats held.
 * @param {(grant: object) => {classId: string, careerLevel: number}|null} input.arrival When a grant came
 *   (module/rules/ability-class-skills.js abilityGrantArrival).
 * @param {Record<string, string>} [input.classNames] Class names by class id.
 * @returns {(BonusFeatSlot & {replaces: string})[]} `replaces` is the id of the feat held already, which never fills
 *   its own replacement.
 */
export function replacementFeatSlots({ grants, feats, arrival, classNames = {} }) {
	const slots = [];
	const used = new Set();
	for (const grant of grants ?? []) {
		if (grant.type !== "feat" || !grant.text || /^any /i.test(grant.text)) continue;
		const name = grant.text.toLowerCase();
		const held = (feats ?? []).filter((entry) => !used.has(entry.id) && (entry.held ?? "permanent") === "permanent"
			&& entry.name.toLowerCase() === name && Number.isFinite(entry.takenAt) && entry.takenAt >= 1);
		// When a grant came is read off the class's table, so only where such a feat is held.
		const came = held.length ? arrival(grant) : null;
		if (!came || !Number.isFinite(came.careerLevel)) continue;
		const feat = held.find((entry) => entry.takenAt < came.careerLevel);
		if (!feat?.tree) continue;
		used.add(feat.id);
		slots.push({
			ref: grant.source, name: grant.sourceName ?? "", className: classNames[came.classId] ?? "", trees: [feat.tree], count: 1,
			careerLevel: 0, replaces: feat.id
		});
	}
	return slots;
}

/**
 * Fit the feats held to the class bonus feats: as many as can go, each pick
 * taking one feat of its trees. A feat that needs a pick's higher career
 * level for its prerequisites (`boosted`) may go only in such a pick, and is
 * fitted first.
 * @param {object} input
 * @param {BonusFeatSlot[]} input.slots
 * @param {{id: string, tree: string, boosted?: boolean}[]} input.feats The feats that may fill a pick.
 * @param {(tree: string, slotTree: string) => boolean} [input.fits] Whether a feat of a tree fills a pick of
 *   another; campaign qualities may open trees (featFitsChoice).
 * @returns {{fills: Record<string, number>, taken: number[]}} The slot each fitted feat fills, by feat id, and how
 *   many each slot holds.
 */
export function fitBonusFeats({ slots, feats, fits = (tree, slotTree) => tree === slotTree }) {
	const units = (slots ?? []).flatMap((slot, index) => Array.from({ length: slot.count }, () => index));
	const owner = units.map(() => null);
	const fitsUnit = (feat, unit) => {
		const slot = slots[units[unit]];
		return (!feat.boosted || slot.careerLevel > 0) && slot.trees.some((tree) => fits(feat.tree, tree));
	};
	// Each feat takes a free pick or moves the one holding a pick it wants to another (Kuhn's matching).
	const place = (index, seen) => {
		for (let unit = 0; unit < units.length; unit++) {
			if (seen.has(unit) || !fitsUnit(feats[index], unit)) continue;
			seen.add(unit);
			if (owner[unit] === null || place(owner[unit], seen)) {
				owner[unit] = index;
				return true;
			}
		}
		return false;
	};
	const order = (feats ?? []).map((_, index) => index).sort((a, b) => Number(Boolean(feats[b].boosted)) - Number(Boolean(feats[a].boosted)));
	for (const index of order) place(index, new Set());
	const fills = {};
	const taken = (slots ?? []).map(() => 0);
	owner.forEach((index, unit) => {
		if (index === null) return;
		fills[feats[index].id] = units[unit];
		taken[units[unit]] += 1;
	});
	return { fills, taken };
}

/**
 * Prerequisite facts for a feat of a tree, with the boosts to that tree's
 * base attack bonus and career level added.
 * @param {object} facts PrerequisiteFacts (module/rules/prerequisites.js).
 * @param {string} tree
 * @param {{tree: string, value: number, on?: string}[]} [boosts] The `prereqBoost` effects.
 * @returns {object}
 */
export function boostedFacts(facts, tree, boosts = []) {
	let bab = 0;
	let careerLevel = 0;
	for (const boost of boosts ?? []) {
		if (!tree || boost?.tree !== tree) continue;
		const value = Number(boost.value) || 0;
		if (boost.on !== "careerLevel") bab += value;
		if (boost.on !== "bab") careerLevel += value;
	}
	if (!bab && !careerLevel) return facts;
	return { ...facts, bab: (facts.bab ?? 0) + bab, careerLevel: (facts.careerLevel ?? 0) + careerLevel };
}

/**
 * A feat's prerequisites checked as they stand, and, when they aren't met, again at a career level so much higher
 * (Intense Study's picks, p44).
 * @param {object[]} requirements
 * @param {object} facts PrerequisiteFacts.
 * @param {number} boost Career levels higher; 0 checks once.
 * @returns {{result: object, base: object, boosted: boolean}} What counts, the check as things stand, and whether the
 *   boost was needed.
 */
export function prerequisitesWithBoost(requirements, facts, boost) {
	const base = checkPrerequisites(requirements, facts);
	if (base.met || !boost) return { result: base, base, boosted: false };
	const higher = checkPrerequisites(requirements, { ...facts, careerLevel: (facts.careerLevel ?? 0) + boost });
	return higher.met ? { result: higher, base, boosted: true } : { result: base, base, boosted: false };
}

/**
 * The skills Basic Skill feats are extended to, from the class abilities'
 * rules as written (Glib Explanation's Intimidate for Hustler, p70).
 * @param {import("./feat-rules.js").RuleSource[]} sources Class ability sources.
 * @returns {{option: string, skill: string}[]}
 */
export function featCovers(sources) {
	const covers = [];
	for (const source of sources ?? []) {
		for (const rule of source.rules ?? []) {
			if (rule.kind !== "effect" || rule.key !== "featCovers") continue;
			const { option, skill } = rule.value ?? {};
			if (option && skill) covers.push({ option, skill });
		}
	}
	return covers;
}

/** A `when.skill` or `when.topic` with the skill added once any of the feat's skills is there. */
function widened(list, skills, skill) {
	const entries = [list].flat();
	return entries.some((entry) => skills.has(entry)) && !entries.includes(skill) ? [...entries, skill] : list;
}

/**
 * A feat source extended to more skills: the Basic Skill feat the cover names
 * ("Hustler" for "hustler"), and any feat with that option chosen (Advanced
 * Skill Mastery (Hustler) and the rest). Each grant on one of its skills
 * gains a copy on the new skill, and each rule on its skills gains that skill.
 * @param {import("./feat-rules.js").RuleSource} source
 * @param {{option: string, skill: string}[]} covers
 * @returns {import("./feat-rules.js").RuleSource}
 */
export function widenFeatSource(source, covers) {
	if (source.source !== "feat" || !covers?.length) return source;
	let { grants, rules } = source;
	for (const { option, skill } of covers) {
		const bare = !source.options?.length && optionKeyOf(source.name) === option;
		if (!bare && !(source.options ?? []).includes(option)) continue;
		const ours = (entry) => !entry.option || entry.option === option;
		const skills = new Set([
			...grants.filter((grant) => ours(grant) && grant.key && grant.type !== "classSkill").map((grant) => grant.key),
			...rules.filter(ours).flatMap((rule) => [rule.when?.skill ?? [], rule.when?.topic ?? []].flat())
		]);
		skills.delete(skill);
		if (!skills.size) continue;
		const added = new Map();
		for (const grant of grants) {
			if (!ours(grant) || !skills.has(grant.key)) continue;
			const key = `${grant.type}:${grant.option ?? ""}`;
			if (!added.has(key) && !grants.some((other) => other.key === skill && other.type === grant.type && ours(other))) added.set(key, { ...grant, key: skill });
		}
		grants = [...grants, ...added.values()];
		rules = rules.map((rule) => {
			if (!ours(rule) || !rule.when) return rule;
			const when = { ...rule.when };
			if (when.skill !== undefined) when.skill = widened(when.skill, skills, skill);
			if (when.topic !== undefined) when.topic = widened(when.topic, skills, skill);
			return when.skill === rule.when.skill && when.topic === rule.when.topic ? rule : { ...rule, when };
		});
	}
	return grants === source.grants && rules === source.rules ? source : { ...source, grants, rules };
}
