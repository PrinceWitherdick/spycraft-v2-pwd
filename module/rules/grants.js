/**
 * Origin benefits as data (p19–28). A Talent or Specialty carries a list of
 * grants, each a small record such as
 * `{type: "insight", key: "reflex", value: 1, levels: "4/8/12/16/20"}`; see
 * GRANT_TYPES in module/config.js for the kinds. This module turns a list of
 * them into totals the agent's derived values add in. Page numbers are PDF
 * page indexes (printed page + 2).
 */

import { ATTRIBUTES, DRIVE_FOCUS_KINDS, FOCUS_OPTIONS, GRANT_TYPES, INSIGHT_TARGETS, PROFICIENCIES, SKILLS } from "../config.js";

/** A `levels` value meaning "+1 at every Career Level after the first" (e.g. Brainy's skill points, p20). */
export const EVERY_LEVEL = "each";

/** Keys that leave the choice to the player; `choice` on the grant holds it. */
export const OPEN_KEYS = Object.freeze(["any", "lowest", "highest"]);

/** The keys each kind of grant key (GRANT_TYPES `keys`) may take, open ones last. */
const KEY_SETS = Object.freeze({
	attribute: [...ATTRIBUTES, ...OPEN_KEYS],
	insight: [...INSIGHT_TARGETS, ...Object.keys(SKILLS)],
	skill: [...Object.keys(SKILLS), "any"],
	focusSkill: [...Object.keys(FOCUS_OPTIONS), "any"],
	// A named proficiency's key (GRANT_TYPES `named`), which may be left blank for one of the player's choosing.
	proficiency: [...PROFICIENCIES]
});

/**
 * The keys a grant type may take.
 * @param {string} type One of GRANT_TYPES.
 * @returns {string[]} Empty for a type without keys.
 */
export function grantKeys(type) {
	const config = GRANT_TYPES[type];
	return KEY_SETS[config?.keys ?? config?.named] ?? [];
}

/**
 * Read a grant's breakpoints, written as "4/8/12/16/20" (commas and spaces
 * work too) or as "each".
 * @param {string} levels
 * @returns {number[]|"each"}
 */
export function parseLevels(levels) {
	const text = String(levels ?? "").trim().toLowerCase();
	if (text === EVERY_LEVEL) return EVERY_LEVEL;
	return text.split(/[\s,/]+/).filter(Boolean).map(Number).filter((level) => Number.isInteger(level) && level >= 0);
}

/**
 * A scaling grant's size at a Career Level. Origins that grow do so by 1 at
 * each breakpoint (Table 1.2, p21): "a +1 insight bonus ... increases by an
 * additional +1 at Career Levels 4, 8, 12, 16, and 20".
 * @param {{value: number, levels?: string}} grant
 * @param {number} careerLevel
 * @returns {number}
 */
export function scaledValue({ value, levels }, careerLevel) {
	const breakpoints = parseLevels(levels);
	if (breakpoints === EVERY_LEVEL) return value + Math.max(0, careerLevel - 1);
	return value + breakpoints.filter((level) => level <= careerLevel).length;
}

/**
 * What a grant applies to once the player's choice is taken into account.
 * @param {{key: string, choice?: string}} grant
 * @returns {string|null} Null while an open choice is still unmade.
 */
export function grantTarget({ key, choice }) {
	if (!OPEN_KEYS.includes(key)) return key || null;
	return choice || null;
}

/**
 * Every attribute tied for the lowest or highest score, in sheet order: those a "lowest" or "highest" adjustment
 * may land on, the player choosing among them (p19; Candidate, p210). With no choice, the first is taken.
 * @param {"lowest"|"highest"} which
 * @param {Record<string, number>} scores Scores before the Talent applies.
 * @param {Set<string>} [taken] Attributes left out: those another grant of the same feat already raised (Candidate's
 *   2 lowest, p210).
 * @returns {string[]}
 */
export function extremeTies(which, scores, taken = new Set()) {
	const open = Object.entries(scores).filter(([key]) => !taken.has(key));
	if (!open.length) return [];
	const values = open.map(([, score]) => score);
	const extreme = which === "lowest" ? Math.min(...values) : Math.max(...values);
	return open.filter(([, score]) => score === extreme).map(([key]) => key);
}

/**
 * The attribute a "lowest" or "highest" grant lands on: the player's choice when it's among those tied, else the
 * first in sheet order (p19, p210).
 * @param {string[]} ties extremeTies'.
 * @param {string} [choice]
 * @returns {string|null}
 */
export const tieTarget = (ties, choice) => (ties.includes(choice) ? choice : ties[0] ?? null);

/**
 * The attributes each of one feat's "lowest" or "highest" grants may land on, in turn: those tied for it once its
 * earlier grants have taken theirs (Candidate's 2 lowest, p210). A grant's choice counts only among its ties.
 * @param {object[]} grants One feat's or ability's.
 * @param {Record<string, number>} scores
 * @returns {Map<number, string[]>} By the grant's index; only "lowest" and "highest" attribute grants.
 */
export function extremeChoices(grants, scores) {
	const result = new Map();
	const taken = new Set();
	(grants ?? []).forEach((grant, index) => {
		if (GRANT_TYPES[grant.type]?.keys !== "attribute" || !["lowest", "highest"].includes(grant.key)) return;
		const ties = extremeTies(grant.key, scores, taken);
		result.set(index, ties);
		const target = tieTarget(ties, grant.choice);
		if (target) taken.add(target);
	});
	return result;
}

/**
 * When a grant's "lowest" or "highest" reads the scores: a Talent's before any origin applies (p19), a Specialty's once
 * the Talent has (Test Subject, p27), and a feat's or class ability's once both have (Candidate, p210). An origin's
 * grant carries `origin`, its item's type; a feat's or ability's carries `source`.
 * @param {{source?: string, origin?: string}} grant
 * @returns {"talent"|"specialty"|"feat"}
 */
export const grantStage = (grant) => (grant?.source ? "feat" : grant?.origin === "specialty" ? "specialty" : "talent");

/** The stages in the order they apply. */
const STAGES = Object.freeze(["talent", "specialty", "feat"]);

/**
 * The attribute scores each stage's "lowest" and "highest" grants read (grantStage): the bought scores with every
 * attribute grant of the stages before it applied.
 * @param {object[]} grants
 * @param {number} careerLevel
 * @param {Record<string, number>} scores The bought scores.
 * @returns {{talent: Record<string, number>, specialty: Record<string, number>, feat: Record<string, number>}}
 */
export function stageScores(grants, careerLevel, scores) {
	const result = {};
	let running = { ...scores };
	for (const stage of STAGES) {
		result[stage] = running;
		const own = (grants ?? []).filter((grant) => GRANT_TYPES[grant.type]?.keys === "attribute" && grantStage(grant) === stage);
		if (!own.length) continue;
		const { attributes } = totalGrants(own, careerLevel, { scores: running, stages: { [stage]: running } });
		running = Object.fromEntries(Object.entries(running).map(([key, score]) => [key, score + (attributes[key] ?? 0)]));
	}
	return result;
}

/**
 * Whether a grant leaves its target to the player, such as "+1 to any
 * attribute" (p19); its `choice` holds what they pick.
 * @param {{type: string, key: string}} grant
 * @returns {boolean}
 */
export function isOpenGrant({ type, key, sameAs }) {
	const config = GRANT_TYPES[type];
	// "Any" for a pool is no choice: Disciplined's focus or forte goes in any focus skill (p21; F-303).
	if (config?.anyPool && key === "any") return false;
	return Boolean(config?.keys) && OPEN_KEYS.includes(key) && !(sameAs > 0);
}

/**
 * Give each grant that shares another's choice (`sameAs`, the other counted from 1) that choice, so one pick serves
 * both: Gifted's and City Dweller's skill is a class skill and has its result cap raised (p22, p23; F-302).
 * @param {object[]} grants One origin's, changed in place.
 * @returns {object[]} The same list.
 */
export function linkGrantChoices(grants) {
	for (const grant of grants ?? []) {
		const from = grant.sameAs > 0 ? grants[grant.sameAs - 1] : null;
		if (from && from !== grant) grant.choice = from.choice ?? "";
	}
	return grants;
}

/**
 * The grant types whose choices, made again and again at later Career Levels, must each be a different skill:
 * Contract Professional's and Jack-of-all-Trades' maximum ranks (p24, p26) and Reliable's class skills (p22).
 */
const DIFFERENT_EACH_TIME = Object.freeze(["classSkill", "maxRank"]);

/**
 * What the other grants of one origin's (or feat's) kind have chosen, which a grant of the same kind may not choose
 * again (DIFFERENT_EACH_TIME; F-330).
 * @param {object[]} grants One origin's.
 * @param {number} index The grant choosing.
 * @returns {Set<string>}
 */
export function choicesTaken(grants, index) {
	const grant = grants?.[index];
	if (!grant || !DIFFERENT_EACH_TIME.includes(grant.type)) return new Set();
	return new Set(grants.filter((other, at) => at !== index && other.type === grant.type && OPEN_KEYS.includes(other.key) && other.choice)
		.map((other) => other.choice));
}

/**
 * A grant with every field its record stores.
 * @param {object} fields
 * @returns {{type: string, key: string, choice: string, value: number, levels: string, text: string}}
 */
const grantRecord = ({ type, key = "", value = 0, levels = "", text = "" }) => ({ type, key, choice: "", value, levels, text });

/**
 * Origin benefits that were once written as notes, and the typed grants that
 * replace them (p20–28): origin contacts, Spending Cash, fortes, and the
 * raised maximum rank of Contract Professional and Jack-of-all-Trades (p24–25).
 */
const NOTE_UPGRADES = Object.freeze([
	{
		pattern: /^(\d+) acquaintance-grade contacts? \((?:each )?\+1 grade at Career Levels 6, 12, 18\)$/,
		grants: (count) => [grantRecord({ type: "contact", value: Number(count) })]
	},
	{
		pattern: /^\+(\d+) Spending Cash \(\+1 more at Career Levels ([\d, ]+)\)$/,
		grants: (value, levels) => [grantRecord({ type: "spendingCash", value: Number(value), levels: parseLevels(levels).join("/") })]
	},
	{
		// What follows "in" limits which part of the skill the forte goes in, such as Pilot's air vehicles.
		pattern: /^1 forte in (.*\b(Cultures|Drive|Profession|Science)\b.*)$/,
		grants: (limit, skill) => [grantRecord({ type: "forte", key: skill.toLowerCase(), value: 1, text: limit })]
	},
	{
		pattern: /^1 skill's maximum rank = career level \+ 4 .*; 1 more skill at Career Levels ([\d, ]+)$/,
		grants: (levels) => [
			grantRecord({ type: "maxRank", key: "any", value: 1 }),
			...parseLevels(levels).map((level) => grantRecord({ type: "maxRank", key: "any", value: 0, levels: String(level) }))
		]
	},
	{
		// Reliable's and Rowdy's later class skills, each chosen at its Career Level (p22).
		pattern: /^Choose 1 more permanent class skill at Career Levels ([\d, ]+)$/,
		grants: (levels) => parseLevels(levels).map((level) => grantRecord({ type: "classSkill", key: "any", levels: String(level) }))
	}
]);

/**
 * The Career Level a grant that's gained later comes at: a class skill whose
 * `levels` names one (Reliable, p22), or a grant worth nothing until its first
 * breakpoint (Contract Professional's later skills, p24). Other grants grow
 * with their levels instead.
 * @param {{type: string, value?: number, levels?: string}} grant
 * @returns {number} 0 for a grant held from the start.
 */
export function grantArrives(grant) {
	const config = GRANT_TYPES[grant.type];
	if (!config || (config.add !== "set" && (!config.value || (grant.value ?? 0) !== 0))) return 0;
	const breakpoints = parseLevels(grant.levels);
	return Array.isArray(breakpoints) && breakpoints.length ? Math.min(...breakpoints) : 0;
}

/**
 * The open grants a level gaining a Career Level asks for (p15): those that
 * come at that level, and any still unchosen from before. A "lowest" or
 * "highest" attribute settles itself, its choice only breaking a tie (p19),
 * so it isn't asked.
 * @param {object[]} grants An origin's.
 * @param {number} careerLevel The level being gained.
 * @returns {number[]} Their indexes.
 */
export function grantsToChoose(grants, careerLevel) {
	return (grants ?? []).flatMap((grant, index) => {
		const arrives = grantArrives(grant);
		if (!isOpenGrant(grant) || grant.key === "lowest" || grant.key === "highest" || arrives > careerLevel) return [];
		return !grant.choice || (arrives && arrives === careerLevel) ? [index] : [];
	});
}

/**
 * Replace the notes a typed grant now covers. Anything else is kept as it is,
 * so this is safe to run on grants already upgraded.
 * @param {object[]} grants
 * @returns {object[]} A new list, or the same one when nothing changed.
 */
export function upgradeOriginGrants(grants) {
	let changed = false;
	const upgraded = grants.flatMap((grant) => {
		if (grant?.type !== "note") return [grant];
		for (const { pattern, grants: make } of NOTE_UPGRADES) {
			const match = pattern.exec(String(grant.text ?? "").trim());
			if (!match) continue;
			changed = true;
			return make(...match.slice(1));
		}
		return [grant];
	});
	return changed ? upgraded : grants;
}

/**
 * A compendium entry's grants for an owned Talent or Specialty, keeping the
 * player's choices: each grant takes the choice of the owned grant it matches
 * (same type, key, levels and text), each owned grant matched once, in order.
 * Notes the entry no longer has, now written as rules, drop out.
 * @param {object[]} owned The owned copy's grants.
 * @param {object[]} theirs The compendium entry's.
 * @returns {object[]}
 */
export function keepGrantChoices(owned, theirs) {
	const same = (a, b) => a.type === b.type && (a.key ?? "") === (b.key ?? "") && (a.levels ?? "") === (b.levels ?? "") && (a.text ?? "") === (b.text ?? "");
	const used = new Set();
	return (theirs ?? []).map((grant) => {
		const index = (owned ?? []).findIndex((entry, at) => !used.has(at) && same(entry, grant));
		if (index < 0) return { ...grant };
		used.add(index);
		return { ...grant, choice: owned[index].choice ?? "" };
	});
}

/**
 * @typedef {object} GrantTotals
 * @property {Record<string, number>} attributes   Adjustment per attribute.
 * @property {Record<string, number>} insight      Best insight bonus per target (a skill key or an INSIGHT_TARGETS entry).
 * @property {Record<string, number>} bonus        Untyped bonuses per target, which stack.
 * @property {Record<string, string[]>} namesOf    By "insight.reflex", "bonus.notice" and the like, the names of the
 *   sources whose grants count there: the best insight bonus's, every untyped bonus's (F-167).
 * @property {Set<string>} classSkills             Skills that are always class skills.
 * @property {Record<string, number>} resultCap    Result cap increase per skill.
 * @property {Record<string, number>} threat       Threat range increase per skill.
 * @property {Record<string, number>} focuses      Extra focuses per focus skill, or "any".
 * @property {Record<string, number>} fortes       Fortes given per focus skill, which take none of its focuses.
 * @property {Record<string, string[]>} forteLimits Which part of each focus skill those fortes must go in, as written.
 * @property {Record<string, string[]>} focusLimits Which focus each focus skill's granted focuses must be, as written:
 *   a focus's name, or the vehicles it covers (focusLimitMatches).
 * @property {Record<string, number>} maxRank      Maximum rank increase per skill; only the best counts.
 * @property {number} proficiencies              Weapon proficiencies added to the allowance.
 * @property {string[]} proficiencyGrants          Those named, held outright, in order (a key twice when two grants name it).
 * @property {number} defense
 * @property {number} speed
 * @property {number} wounds
 * @property {number} vitality
 * @property {number} skillPoints
 * @property {number} interests
 * @property {number} wealth
 * @property {number} lifestyle                    Bonus to the Lifestyle statistic (p217).
 * @property {number} possessions                  Bonus to the Possessions statistic (p217).
 * @property {number} spendingCash                 Bonus to the Spending Cash statistic (p217).
 * @property {number} contacts                     Acquaintance-grade contacts the origin brings (p20).
 * @property {number} actionDice
 * @property {string[]} feats                      Bonus feats, by name or tree.
 * @property {string[]} notes                      Benefits the sheet lists but doesn't apply.
 * @property {number} unchosen                     Grants still waiting on the player's choice, or whose choice repeats
 *   another's that must differ (DIFFERENT_EACH_TIME).
 * @property {number} ties                         Origin "lowest" or "highest" grants tied with no choice among the ties,
 *   which land on the first in sheet order until one is made (p19).
 * @property {Set<string>} tiedSources             The feats and abilities (`source`) with such a grant (Candidate, p210).
 */

/**
 * Add up a character's origin grants at a Career Level.
 * @param {object[]} grants Every grant from the Talent and the Specialty.
 * @param {number} careerLevel
 * @param {object} [options]
 * @param {Record<string, number>} [options.scores] The bought attribute scores, for "lowest" and "highest".
 * @param {object} [options.stages] The scores each stage reads (stageScores), when already worked out.
 * @returns {GrantTotals}
 */
export function totalGrants(grants, careerLevel, { scores = {}, stages = null } = {}) {
	// `namesOf`: by "into.target", the names of the sources whose grants count there, for a card to name (F-167).
	const totals = { unchosen: 0, ties: 0, tiedSources: new Set(), forteLimits: {}, focusLimits: {}, namesOf: {} };
	// What each origin's or feat's choices of a kind that must differ each time have taken (F-330).
	const chosenOnce = new Map();
	// Each stage's "lowest" and "highest" read the scores with the stages before it applied (grantStage).
	const extremeGrant = (grant) => GRANT_TYPES[grant.type]?.keys === "attribute" && (grant.key === "lowest" || grant.key === "highest");
	const staged = stages ?? ((grants ?? []).some((grant) => extremeGrant(grant) && grantStage(grant) !== "talent")
		? stageScores(grants, careerLevel, scores) : { talent: scores });
	// The attributes each feat's or ability's "lowest" and "highest" grants have raised, so a second takes the next one.
	const extremes = new Map();
	for (const { into, add, keys, namedInto } of Object.values(GRANT_TYPES)) {
		totals[into] ??= add === "list" ? [] : add === "set" ? new Set() : keys ? {} : 0;
		if (namedInto) totals[namedInto] ??= [];
	}

	for (const grant of grants) {
		const config = GRANT_TYPES[grant.type];
		if (!config) continue;
		// A class skill picked at a later Career Level is neither held nor waiting to be chosen before then.
		if (careerLevel < grantArrives(grant)) continue;
		// A grant that comes at a later Career Level (Burly's first wound point at Level 1, p20–22).
		if (careerLevel < (grant.minLevel ?? 0)) continue;
		const total = totals[config.into];
		if (config.add === "list") {
			// A note that asks the player to name something waits on its answer (Clergyman's religion, p23; F-333).
			if (grant.asks && !String(grant.choice ?? "").trim()) totals.unchosen++;
			if (grant.text) total.push(grant.text);
			continue;
		}
		// A proficiency the origin names is held, not counted toward the allowance (p20; M112).
		if (config.named && grant.key) {
			totals[config.namedInto].push(grant.key);
			continue;
		}
		const amount = scaledValue({ value: grant.value ?? 0, levels: grant.levels }, careerLevel);
		if (!config.keys) {
			totals[config.into] += amount;
			continue;
		}

		let target = config.anyPool && grant.key === "any" ? "any" : grantTarget(grant);
		let read = scores;
		if (extremeGrant(grant)) {
			// The player's choice only breaks a tie: one no longer tied for the score falls back to sheet order (p19, p210).
			read = staged[grantStage(grant)] ?? scores;
			const taken = grant.source ? extremes.get(grant.source) ?? new Set() : new Set();
			const ties = extremeTies(grant.key, read, taken);
			target = tieTarget(ties, grant.choice);
			// A tie left to sheet order is the player's to settle (p19, p210): it counts, and is flagged.
			if (ties.length > 1 && !ties.includes(grant.choice)) {
				if (grant.source) totals.tiedSources.add(grant.source);
				else totals.ties++;
			}
			if (grant.source && target) extremes.set(grant.source, taken.add(target));
		}
		// A skill chosen again where each choice must be another skill brings nothing, and is asked again (p22, p24, p26).
		if (target && DIFFERENT_EACH_TIME.includes(grant.type) && OPEN_KEYS.includes(grant.key)) {
			const kind = `${grant.source ?? grant.origin ?? ""}:${grant.type}`;
			const taken = chosenOnce.get(kind) ?? new Set();
			chosenOnce.set(kind, taken);
			if (taken.has(target)) {
				totals.unchosen++;
				continue;
			}
			taken.add(target);
		}
		// A choice that brings nothing until a later Career Level can wait until then.
		if (!target) {
			if (!config.value || amount !== 0) totals.unchosen++;
		} else if (config.add === "set") total.add(target);
		else if (config.keys === "attribute" && grant.max > 0 && amount > 0 && Number.isFinite(read[target])) {
			// A rise that may not take the score past its ceiling (Test Subject's 20, p27), from the score it reads.
			total[target] = (total[target] ?? 0) + Math.min(amount, Math.max(0, grant.max - read[target] - (read === scores ? total[target] ?? 0 : 0)));
		}
		else if (config.add === "best") {
			const names = `${config.into}.${target}`;
			if (grant.sourceName && amount > 0 && amount > (total[target] ?? 0)) totals.namesOf[names] = [grant.sourceName];
			else if (grant.sourceName && amount > 0 && amount === total[target]) totals.namesOf[names] = [...new Set([...(totals.namesOf[names] ?? []), grant.sourceName])];
			total[target] = Math.max(total[target] ?? 0, amount);
		} else {
			if (grant.sourceName && target && amount) {
				const names = `${config.into}.${target}`;
				totals.namesOf[names] = [...new Set([...(totals.namesOf[names] ?? []), grant.sourceName])];
			}
			total[target] = (total[target] ?? 0) + amount;
		}
		if (config.limit && target && grant.text) (totals[config.limitInto ?? "forteLimits"][target] ??= []).push(grant.text);
	}
	return totals;
}

/**
 * The names of the sources whose insight and untyped bonuses count toward a target (a skill, a save, Initiative), for
 * the card and the roll dialog to name in place of "Origin" (F-167): a Basic Skill feat, Career Agent, a Talent.
 * @param {GrantTotals} grants The insight's.
 * @param {string} target
 * @param {GrantTotals} [bonuses] The untyped bonuses', when they come from other totals (a save's
 *   are the origin's alone).
 * @returns {string} Empty when no source is named.
 */
export function grantNames(grants, target, bonuses = grants) {
	return [...new Set([...(grants.namesOf?.[`insight.${target}`] ?? []), ...(bonuses.namesOf?.[`bonus.${target}`] ?? [])])].join(", ");
}

/**
 * The weapon proficiencies an origin names (p20–28; M112): each held outright, beside those the agent picks with the
 * allowance. One named a second time, as Burly and Warrior both name Unarmed, brings a forte in it instead, as an
 * origin's proficiency already held does (p20).
 * @param {object[]} grants The Talent's and Specialty's.
 * @returns {{held: string[], fortes: string[]}}
 */
export function grantedProficiencies(grants) {
	const held = [];
	const fortes = [];
	for (const grant of grants ?? []) {
		if (grant?.type !== "proficiency" || !PROFICIENCIES.includes(grant.key)) continue;
		if (!held.includes(grant.key)) held.push(grant.key);
		else if (!fortes.includes(grant.key)) fortes.push(grant.key);
	}
	return { held, fortes };
}

/** Words in a focus limit that name the vehicles a Drive focus covers (p126): DRIVE_FOCUS_KINDS', and "personal". */
const VEHICLE_WORDS = Object.freeze(["ground", "air", "water", "personal"]);

/**
 * Whether a focus fits what an origin's focus grant names (p24–28; M112): the focus by name, or a Drive focus of the
 * vehicles named, such as Pilot's "any air vehicle category" or Thrill-Seeker's personal one (p126).
 * @param {string} limit The grant's text.
 * @param {string} focus
 * @returns {boolean}
 */
export function focusLimitMatches(limit, focus) {
	const want = String(limit ?? "").trim().toLowerCase();
	const name = String(focus ?? "").trim().toLowerCase();
	if (!want) return true;
	if (want === name) return true;
	// A limit that is a focus's name takes that focus alone (Hot Rodder's Standard Ground Vehicles, p25).
	if (Object.values(FOCUS_OPTIONS).flat().some((entry) => entry.toLowerCase() === want)) return false;
	const said = want.split(/[^a-z]+/);
	const words = VEHICLE_WORDS.filter((word) => said.includes(word));
	if (!words.length) return false;
	return words.every((word) => (word === "personal"
		? name.startsWith("personal ")
		: (DRIVE_FOCUS_KINDS[word] ?? []).some((entry) => entry.toLowerCase() === name)));
}

/**
 * The origin's focus limits that no focus held meets (p24–28; M112), each met by a focus of its own: a limit naming
 * one focus is matched first, then those naming a kind of vehicle.
 * @param {Record<string, string[]>} limits GrantTotals' focusLimits.
 * @param {Record<string, string[]>} focuses The focuses held, by skill.
 * @returns {{skill: string, limit: string}[]}
 */
export function unmetFocusLimits(limits, focuses) {
	const unmet = [];
	for (const [skill, list] of Object.entries(limits ?? {})) {
		const left = [...(focuses?.[skill] ?? [])];
		const named = (limit) => left.some((focus) => focus.toLowerCase() === limit.trim().toLowerCase()) ? 0 : 1;
		for (const limit of [...list].sort((a, b) => named(a) - named(b))) {
			const index = left.findIndex((focus) => focusLimitMatches(limit, focus));
			if (index < 0) unmet.push({ skill, limit });
			else left.splice(index, 1);
		}
	}
	return unmet;
}

/**
 * The focus an origin's focus grant names outright, which the builder takes for the agent (Financier's Economy,
 * p25; M112): the grant's text when it's one of the skill's focuses.
 * @param {{type: string, key: string, text?: string}} grant
 * @returns {string|null}
 */
export function namedFocus(grant) {
	if (grant?.type !== "focus" || !(grant.key in FOCUS_OPTIONS) || !grant.text) return null;
	const text = grant.text.trim().toLowerCase();
	return FOCUS_OPTIONS[grant.key].find((focus) => focus.toLowerCase() === text) ?? null;
}

/**
 * The origin fortes not in the focus their Specialty gives (Pilot's in its air vehicle focus, p26; F-331): for each
 * skill with fortes and a focus limit from the origin, as many fortes as it gives must be in a focus that meets the
 * limit. Fortes whose focus isn't recorded aren't judged.
 * @param {GrantTotals} totals
 * @param {Record<string, {focus: string}[]>} fortes The fortes held, by skill.
 * @returns {{skill: string, limit: string}[]}
 */
export function unmetForteLimits(totals, fortes) {
	const unmet = [];
	for (const [skill, count] of Object.entries(totals?.fortes ?? {})) {
		const limits = totals.focusLimits?.[skill] ?? [];
		const texts = totals.forteLimits?.[skill] ?? [];
		if (skill === "any" || !count || !limits.length || !texts.length) continue;
		const placed = (fortes?.[skill] ?? []).map((forte) => forte?.focus).filter(Boolean);
		const fitting = placed.filter((focus) => limits.some((limit) => focusLimitMatches(limit, focus))).length;
		if (fitting < Math.min(count, placed.length)) unmet.push({ skill, limit: texts.join("; ") });
	}
	return unmet;
}
