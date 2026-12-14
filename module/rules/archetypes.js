/**
 * Archetypes: ready-made agent concepts the builder fills a draft from, one
 * Career Level at a time, as a player following Chapter 1 would (p13–66).
 * Each archetype is data (module/archetypes/): a point buy, a Talent and a
 * Specialty, the class of each Career Level up to ARCHETYPE_LEVELS, and
 * wishlists of skills, feats, proficiencies and gear in the order the
 * character wants them. These pure functions turn the wishlists into choices
 * the rules allow at the level being made; the builder checks the result with
 * the same steps a hand-made build goes through. No Foundry globals.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { ATTRIBUTES, CATEGORY_LETTERS, FEAT_TREES, PROFICIENCIES, SKILLS } from "../config.js";
import { abilityKey, abilityLevels, optionSlots, optionsDiffer } from "./classes.js";
import { checkPrerequisites } from "./prerequisites.js";
import { boostedFacts } from "./feat-picks.js";
import { fitPossessions, possessionRoom } from "./gear.js";
import { kindFromName } from "./gear-kinds.js";
import { WEALTH_STATS, WEALTH_STAT_MAX, WEALTH_STAT_MIN } from "./wealth.js";

/** The Career Levels an archetype plans: up to 10, so a game started higher builds the rest by hand. */
export const ARCHETYPE_LEVELS = 10;

/** How each Wealth statistic is weighed when an archetype doesn't say: evenly. */
const EVEN_WEALTH = Object.freeze({ lifestyle: 1, possessions: 1, spendingCash: 1 });

/**
 * The class an archetype takes a Career Level in, by name.
 * @param {{classes: string[]}} archetype
 * @param {number} level 1 to ARCHETYPE_LEVELS.
 * @returns {string|null} Null past the plan.
 */
export function archetypeClassAt(archetype, level) {
	return archetype.classes[level - 1] ?? null;
}

/**
 * The attribute an archetype raises at an attribute level (Table 1.3, p29):
 * the next of its raises, by how many attribute levels came before.
 * @param {{raises: string[]}} archetype
 * @param {number} level The Career Level.
 * @param {number[]} attributeLevels The campaign's attribute levels, e.g. [4, 8, 12, 16, 20].
 * @returns {string} An attribute key, or "" when the level brings none.
 */
export function archetypeRaiseAt(archetype, level, attributeLevels) {
	const index = attributeLevels.indexOf(level);
	if (index < 0) return "";
	const raises = archetype.raises ?? [];
	return raises[index] ?? raises.at(-1) ?? ATTRIBUTES[0];
}

/**
 * Ranks to buy at one Career Level (p30, p66): the skills an archetype wants
 * most, each raised to its maximum while the points last, class skills at 1
 * a rank and the others at 2. Skills the archetype doesn't list stay as they
 * are, so a point left over is only confirmed, as the builder allows (p17).
 * @param {object} input
 * @param {string[]} input.priorities Skill keys, most wanted first.
 * @param {number} input.budget The level's skill points left.
 * @param {Record<string, {held: number, max: number, classSkill: boolean}>} input.skills Each skill's ranks so
 *   far and the most it may hold at this level.
 * @returns {Record<string, number>} Ranks bought at this level, by skill.
 */
export function planRanks({ priorities, budget, skills }) {
	const bought = {};
	let left = budget;
	for (const key of priorities) {
		const skill = skills[key];
		if (!skill) continue;
		const cost = skill.classSkill ? 1 : 2;
		const room = Math.max(0, skill.max - skill.held);
		const ranks = Math.min(room, Math.floor(left / cost));
		if (ranks <= 0) continue;
		bought[key] = ranks;
		left -= ranks * cost;
	}
	return bought;
}

/**
 * Wealth points spread over Lifestyle, Possessions and Spending Cash (p217):
 * each new point to the statistic furthest below its share by the
 * archetype's weights, none above 10.
 * @param {object} input
 * @param {Record<string, number>} input.current The statistics now, each at least 1.
 * @param {number} input.unspent Wealth points to place.
 * @param {Record<string, number>} [input.weights] Each statistic's share.
 * @returns {Record<string, number>} The statistics after.
 */
export function splitWealth({ current, unspent, weights = EVEN_WEALTH }) {
	const wealth = Object.fromEntries(WEALTH_STATS.map((key) => [key, Math.max(WEALTH_STAT_MIN, current[key] ?? WEALTH_STAT_MIN)]));
	const share = (key) => Math.max(0, weights[key] ?? 0);
	for (let point = 0; point < unspent; point++) {
		const open = WEALTH_STATS.filter((key) => wealth[key] < WEALTH_STAT_MAX && share(key) > 0);
		if (!open.length) break;
		const [next] = open.sort((a, b) => wealth[a] / share(a) - wealth[b] / share(b) || WEALTH_STATS.indexOf(a) - WEALTH_STATS.indexOf(b));
		wealth[next]++;
	}
	return wealth;
}

/**
 * The feat an archetype takes next (p172): the first on its wishlist it may
 * take now, then the feats of the trees its wishlist draws on, then any. A
 * feat already held, with a prerequisite unmet or one the sheet can't check,
 * isn't taken; a Specialty's "any … feat" asks for its tree (p22–28).
 * @param {object} input
 * @param {string[]} input.wishlist Feat names, most wanted first.
 * @param {{name: string, system: {tree: string}, requirements: object[]}[]} input.catalog Every feat, with its
 *   prerequisites parsed.
 * @param {object} input.facts The agent's prerequisite facts.
 * @param {Iterable<string>} input.owned Names of the feats held.
 * @param {string} [input.tree] A tree the feat must come from.
 * @param {string[]} [input.trees] Trees one of which it must come from: a class bonus feat's (the Hacker's, p38).
 * @param {object[]} [input.boosts] The trees whose prerequisites read higher (`prereqBoost`; Magic Touch, p82).
 * @param {number} [input.careerLevelBoost] How much higher the career level reads (Intense Study's picks, p44).
 * @returns {{feat: object|null, fallback: boolean}} `fallback` when it isn't from the wishlist.
 */
export function pickFeat({ wishlist, catalog, facts, owned, tree = "", trees: from = [], boosts = [], careerLevelBoost = 0 }) {
	const held = new Set([...owned].map((name) => name.toLowerCase()));
	const byName = new Map(catalog.map((entry) => [entry.name.toLowerCase(), entry]));
	const allowed = [...new Set([tree, ...from].filter(Boolean))];
	const takes = (entry) => {
		if (!entry || held.has(entry.name.toLowerCase()) || (allowed.length && !allowed.includes(entry.system.tree))) return false;
		const own = boostedFacts(facts, entry.system.tree, boosts);
		const check = checkPrerequisites(entry.requirements ?? [], careerLevelBoost ? { ...own, careerLevel: (own.careerLevel ?? 0) + careerLevelBoost } : own);
		return check.met && !check.unknown.length;
	};
	for (const name of wishlist) {
		const entry = byName.get(name.toLowerCase());
		if (takes(entry)) return { feat: entry, fallback: false };
	}
	const trees = [...new Set([...allowed, ...wishlist.map((name) => byName.get(name.toLowerCase())?.system.tree)].filter(Boolean))];
	const sorted = [...catalog].sort((a, b) => a.name.localeCompare(b.name));
	for (const key of [...trees, ...FEAT_TREES]) {
		const entry = sorted.find((other) => other.system.tree === key && takes(other));
		if (entry) return { feat: entry, fallback: true };
	}
	return { feat: null, fallback: true };
}

/**
 * Whether a gear entry answers to a wishlist name: the name itself, or a kit's
 * name without its grade ("Disguise Kit" for "Disguise Kit II").
 * @param {string} wanted
 * @param {string} name
 * @returns {boolean}
 */
export function gearMatches(wanted, name) {
	const a = wanted.toLowerCase();
	const b = name.toLowerCase();
	return a === b || (b.startsWith(`${a} `) && /^[ivx]+$/.test(b.slice(a.length + 1)));
}

/**
 * The best entry for a wishlist name at a Caliber or below: the highest
 * Caliber that fits, the first found among equals.
 * @param {string} wanted
 * @param {{name: string, caliber: number}[]} catalog
 * @param {number} limit
 * @param {Set<object>} [taken] Entries already chosen, which aren't chosen again.
 * @returns {object|null}
 */
export function bestGear(wanted, catalog, limit, taken = new Set()) {
	let best = null;
	for (const entry of catalog) {
		if (taken.has(entry) || entry.caliber > limit || !gearMatches(wanted, entry.name)) continue;
		if (!best || entry.caliber > best.caliber) best = entry;
	}
	return best;
}

/**
 * Whether one of the names held is a wishlist entry.
 * @param {string[]} owned
 * @param {string} wanted
 * @returns {boolean}
 */
const holds = (owned, wanted) => owned.some((name) => gearMatches(wanted, name));

/**
 * Possessions from a wishlist (Table 4.2, p219): each wanted item at the best
 * Caliber the slots still have room for, in the wishlist's order, until the
 * slots are full or the list runs out. Each name is taken once. A slot of one
 * kind (a feat's bug or cover identity, p210–211) takes only that kind, read
 * from the wanted name; a feat's injector slot takes an item with the INJ
 * quality, read from the catalog entries of that name.
 * @param {object} input
 * @param {{caliber: number, count: number, kind?: string}[]} input.slots The Possession slots.
 * @param {(number|{caliber: number, gearKind?: string, qualities?: string[]})[]} input.held The Possessions already
 *   held: Calibers, or Calibers, gear kinds and quality codes.
 * @param {string[]} input.wishlist
 * @param {string[]} [input.owned] Names already held, which aren't taken again.
 * @param {{name: string, caliber: number, qualities?: string[]}[]} input.catalog
 * @returns {object[]} The entries to take.
 */
export function planPossessions({ slots, held, wishlist, owned = [], catalog }) {
	const placed = [...held];
	const chosen = [];
	const taken = new Set();
	const done = new Set();
	const kindOf = (wanted) => kindFromName(wanted) ?? "";
	const isInjector = (wanted) => catalog.some((entry) => gearMatches(wanted, entry.name) && entry.qualities?.includes("INJ"));
	const take = (wanted, room) => {
		const entry = bestGear(wanted, catalog, room, taken);
		if (!entry) return false;
		taken.add(entry);
		chosen.push(entry);
		done.add(wanted);
		placed.push({ caliber: entry.caliber, gearKind: kindOf(wanted), qualities: entry.qualities ?? [] });
		return true;
	};
	// A feat's Possession of one kind first, at its own Caliber, so a wish of that kind doesn't take a plain slot and
	// leave the feat's empty (F-009: Superior Documentation's cover identity, p211).
	for (const slot of slots.filter((entry) => entry.kind)) {
		let left = slot.count;
		for (const wanted of wishlist) {
			if (left <= 0) break;
			if (done.has(wanted) || holds(owned, wanted)) continue;
			const injector = isInjector(wanted);
			if (slot.kind === "injector" ? !injector : kindOf(wanted) !== slot.kind) continue;
			const before = fitPossessions(slots, placed);
			const room = Math.min(slot.caliber, possessionRoom(slots, placed, kindOf(wanted), injector ? ["INJ"] : []));
			if (!room) break;
			// Taken only if it goes in the feat's slot, not a plain one.
			const kindSlot = (fit) => fit.slots.find((entry) => entry.kind === slot.kind && entry.caliber === slot.caliber)?.used ?? 0;
			if (!take(wanted, room)) continue;
			if (kindSlot(fitPossessions(slots, placed)) <= kindSlot(before)) {
				// Given back whole, so the plain pass may still choose it.
				taken.delete(chosen.pop());
				placed.pop();
				done.delete(wanted);
				break;
			}
			left--;
		}
	}
	for (const wanted of wishlist) {
		if (done.has(wanted) || holds(owned, wanted)) continue;
		const gearKind = kindOf(wanted);
		const injector = isInjector(wanted);
		const room = possessionRoom(slots, placed, gearKind, injector ? ["INJ"] : []);
		if (!room) {
			// Full up, unless a slot of one kind is left for a later wish of that kind.
			if (!slots.some((slot) => slot.kind)) break;
			continue;
		}
		take(wanted, room);
	}
	// In the wishlist's order, whichever pass took them.
	const order = (entry) => wishlist.findIndex((wanted) => done.has(wanted) && gearMatches(wanted, entry.name));
	return chosen.sort((a, b) => order(a) - order(b));
}

/**
 * Mission picks from a wishlist (p220–221): for each category with picks
 * left, the wanted items of that category at the best Caliber allowed there,
 * one pick each, in the wishlist's order. Charisma's extra picks go to the
 * wanted items of the categories it may draw on.
 * @param {object} input
 * @param {Record<string, number>} input.open Picks left by category letter.
 * @param {{count: number, categories: readonly string[]}} [input.charisma] Charisma picks left and where they may go.
 * @param {(category: string) => number} input.limit The highest Caliber a category's pick may take.
 * @param {string[]} input.wishlist
 * @param {string[]} [input.owned] Names already held, which aren't taken again.
 * @param {{name: string, caliber: number, category: string}[]} input.catalog
 * @param {number} [input.total=Infinity] The picks left in all, which a gear restriction lowers (p439, Table 7.8; F-056).
 * @returns {{entry: object, category: string}[]}
 */
export function planMissionKit({ open, charisma = { count: 0, categories: [] }, limit, wishlist, owned = [], catalog, total = Infinity }) {
	const left = { ...open };
	let extra = charisma.count;
	const chosen = [];
	const taken = new Set();
	for (const wanted of wishlist) {
		if (chosen.length >= total) break;
		if (holds(owned, wanted)) continue;
		const candidates = catalog.filter((entry) => !taken.has(entry) && gearMatches(wanted, entry.name));
		// A kit has no category of its own and may come from any (p217).
		const categories = [...new Set(candidates.flatMap((entry) => (entry.category ? [entry.category] : CATEGORY_LETTERS)))];
		let placed = null;
		for (const category of categories) {
			const fromClass = (left[category] ?? 0) > 0;
			const fromCharisma = !fromClass && extra > 0 && charisma.categories.includes(category);
			if (!fromClass && !fromCharisma) continue;
			const fits = candidates.filter((other) => !other.category || other.category === category);
			const entry = bestGear(wanted, fits, limit(category), taken);
			if (!entry) continue;
			if (fromClass) left[category]--;
			else extra--;
			placed = { entry, category };
			break;
		}
		if (!placed) continue;
		taken.add(placed.entry);
		chosen.push(placed);
	}
	return chosen;
}

/**
 * A class's picks with the options its abilities still ask for at a class
 * level added: one each time an ability with options was gained, or as many
 * as its table entry's parentheses say (Versatility's skills, p41), each the
 * archetype's next choice for it or else the ability's first option.
 * @param {object} input
 * @param {{name: string, options?: {key: string}[], slots?: string}[]} input.abilities The class's abilities.
 * @param {{abilities: string}[]} input.rows Its table, from class level 1.
 * @param {number} input.classLevel
 * @param {{ability: string, option: string}[]} input.picks The picks held.
 * @param {Record<string, string[]>} [input.wanted] Option keys in the order gained, by ability name.
 * @returns {{ability: string, option: string}[]} The picks after.
 */
export function abilityPicks({ abilities, rows, classLevel, picks, wanted = {} }) {
	const gained = new Map(abilityLevels(rows.slice(0, classLevel)).map((entry) => [entry.key, entry]));
	const result = [...picks];
	for (const ability of abilities) {
		const options = ability.options ?? [];
		if (!options.length) continue;
		const key = abilityKey(ability.name);
		const entry = gained.get(key);
		if (!entry) continue;
		const slots = optionSlots(ability, entry.levels.length, entry.text);
		const choices = (wanted[ability.name] ?? []).filter((option) => options.some((other) => other.key === option));
		// A two-way choice gained again may take the same option again (Fight On's feat or proficiencies, p51).
		const distinct = optionsDiffer(ability);
		for (let slot = result.filter((pick) => pick.ability === key).length; slot < slots; slot++) {
			const taken = new Set(result.filter((pick) => pick.ability === key).map((pick) => pick.option));
			const fresh = options.find((option) => !taken.has(option.key))?.key;
			const wish = distinct && taken.has(choices[slot]) ? undefined : choices[slot];
			const option = wish ?? (distinct ? fresh : choices.at(-1) ?? options[0].key);
			if (!option) break;
			result.push({ ability: key, option });
		}
	}
	return result;
}

/**
 * Wishlist entries to fill an allowance with: the first `count` not held.
 * @param {string[]} wishlist
 * @param {Iterable<string>} held
 * @param {number} count
 * @returns {string[]}
 */
export function nextWanted(wishlist, held, count) {
	const have = new Set(held);
	return wishlist.filter((entry) => !have.has(entry)).slice(0, Math.max(0, count));
}

/**
 * What's wrong with an archetype's data, for the tests: keys the system
 * doesn't know and a plan the book doesn't allow, before any compendium is read.
 * @param {object} archetype
 * @param {object} context
 * @param {(scores: Record<string, number>) => {valid: boolean, remaining: number}} context.pointBuy
 * @returns {string[]}
 */
export function archetypeProblems(archetype, { pointBuy }) {
	const problems = [];
	const scores = archetype.attributes ?? {};
	if (ATTRIBUTES.some((key) => typeof scores[key] !== "number")) problems.push("attributes: all six needed");
	const check = pointBuy(scores);
	if (!check.valid) problems.push(`attributes: not a valid point buy (${check.remaining} left)`);
	if ((archetype.classes ?? []).length !== ARCHETYPE_LEVELS) problems.push(`classes: ${ARCHETYPE_LEVELS} Career Levels needed`);
	for (const key of archetype.raises ?? []) if (!ATTRIBUTES.includes(key)) problems.push(`raises: unknown attribute ${key}`);
	for (const key of archetype.skills ?? []) if (!(key in SKILLS)) problems.push(`skills: unknown skill ${key}`);
	for (const key of archetype.proficiencies ?? []) if (!PROFICIENCIES.includes(key)) problems.push(`proficiencies: unknown ${key}`);
	for (const key of Object.keys(archetype.focuses ?? {})) if (!SKILLS[key]?.focus) problems.push(`focuses: ${key} takes none`);
	for (const key of Object.keys(archetype.wealth ?? {})) if (!WEALTH_STATS.includes(key)) problems.push(`wealth: unknown ${key}`);
	return problems;
}
