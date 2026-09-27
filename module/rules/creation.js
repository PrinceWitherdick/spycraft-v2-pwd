/**
 * Character creation (p13–63): the point buy, age and size, the contacts an
 * origin brings, what each new level brings, and whether a build has met every
 * step's requirements. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

import { CLASS_TIERS, FEAT_TREES } from "../config.js";
import { NO_CAMPAIGN } from "./campaign-qualities.js";
import { tierRules } from "./classes.js";
import { gradeAt, gradeIndex } from "./contacts.js";
import { XP_BY_LEVEL, actionDice, maxSkillRank, pointBuyCost, POINT_BUY_BUDGET, subplotLimit } from "./core-tables.js";

/**
 * @typedef {object} PointBuy
 * @property {number} spent       Points the bought scores cost.
 * @property {number} budget      Points available (36).
 * @property {number} remaining   May go negative when overspent.
 * @property {string[]} invalid   Attributes whose score can't be bought (below 8 or above 18).
 * @property {boolean} valid
 */

/**
 * Check the scores bought at creation against the point-buy table (Table 1.1,
 * p17). These are the scores before the Talent's adjustment and before any
 * Career Level increases. The small screen campaign quality spends only 32
 * (p410).
 * @param {Record<string, number>} scores
 * @param {number} [budget=36]
 * @returns {PointBuy}
 */
export function checkPointBuy(scores, budget = POINT_BUY_BUDGET) {
	let spent = 0;
	const invalid = [];
	for (const [key, score] of Object.entries(scores)) {
		const cost = pointBuyCost(score);
		if (cost === null) invalid.push(key);
		else spent += cost;
	}
	const remaining = budget - spent;
	return { spent, budget, remaining, invalid, valid: invalid.length === 0 && remaining >= 0 };
}

/** The Career Levels a game may start at: 1 as a rule, 0 for a game about initial training (p29). */
export const STARTING_LEVELS = Object.freeze([0, 1]);

/**
 * Table 1.17 (p63): each age category's attribute modifiers, which replace
 * rather than add to the last category's. Children are also Small (p347).
 */
export const AGE_CATEGORIES = Object.freeze([
	{ key: "child", from: 1, modifiers: { str: -3, dex: -1, con: -3, int: -1, wis: -1, cha: -1 }, size: "S" },
	{ key: "youngAdult", from: 12, modifiers: { str: -1, dex: -1, con: -1, int: -1, wis: -1, cha: -1 } },
	{ key: "adult", from: 16, modifiers: {} },
	{ key: "middleAge", from: 41, modifiers: { str: -1, dex: -1, con: -1, int: 1, wis: 1, cha: 1 } },
	{ key: "old", from: 60, modifiers: { str: -2, dex: -2, con: -2, int: 1, wis: 1, cha: 1 } },
	{ key: "venerable", from: 80, modifiers: { str: -3, dex: -3, con: -3, int: 1, wis: 1, cha: 1 } }
]);

/** Random starting ages (p62): 2d6 + 22, or 4d6 + 16 for a broader spread. */
export const RANDOM_AGE = Object.freeze({ standard: "2d6 + 22", broad: "4d6 + 16" });

/**
 * The age in years an agent's free-text age gives, when it's plainly one:
 * "34", "about 45", "52 years old". Anything else, such as "born 1962" or
 * "30s", is a note Table 1.17 doesn't read.
 * @param {string|number|null|undefined} text
 * @returns {number|null} Null when there's no age to read.
 */
export function ageYears(text) {
	const match = /^(?:about |around |c\. ?|~ ?)?(\d{1,3})(?: ?(?:years?|yrs?\.?)(?: old)?| ?y\.?o\.?)?$/i
		.exec(String(text ?? "").trim());
	return match ? Number(match[1]) : null;
}

/**
 * @param {number|null} age In years.
 * @returns {typeof AGE_CATEGORIES[number]|null} Table 1.17's row, or null for no age.
 */
export function ageCategory(age) {
	if (!Number.isFinite(age) || age < 1) return null;
	return AGE_CATEGORIES.findLast((category) => age >= category.from);
}

/**
 * Table 1.17's attribute modifiers at an age (p62–63).
 * @param {number|null} age
 * @returns {Record<string, number>} Only the attributes that change.
 */
export function agingModifiers(age) {
	return { ...(ageCategory(age)?.modifiers ?? {}) };
}

/**
 * The Size an agent has once a new age is set: children are Small (Table
 * 1.17's note, p63), and one who stops being a child goes back to Medium.
 * Any other Size is left as it is.
 * @param {number|null} age In years.
 * @param {string} size The Size letter held now.
 * @returns {string}
 */
export function sizeForAge(age, size) {
	const child = AGE_CATEGORIES[0];
	const isChild = ageCategory(age)?.key === child.key;
	if (isChild && size === "M") return child.size;
	if (!isChild && size === child.size) return "M";
	return size;
}

/**
 * Table 1.18 (p63): the base height in inches and base weight in pounds. The
 * height roll (2d12 inches) is added to the height, and the weight roll (2d4)
 * times the height roll to the weight.
 */
export const HEIGHT_WEIGHT = Object.freeze({
	male: { height: 58, weight: 120 },
	female: { height: 53, weight: 85 }
});

/** The dice Table 1.18 rolls (p63). */
export const HEIGHT_DICE = "2d12";
export const WEIGHT_DICE = "2d4";

/**
 * A random height and weight from Table 1.18's rolls (p63).
 * @param {"male"|"female"} gender
 * @param {number} heightRoll The 2d12.
 * @param {number} weightRoll The 2d4.
 * @returns {{inches: number, pounds: number}|null} Null for a row the table doesn't have.
 */
export function heightAndWeight(gender, heightRoll, weightRoll) {
	const row = HEIGHT_WEIGHT[gender];
	if (!row) return null;
	return { inches: row.height + heightRoll, pounds: row.weight + weightRoll * heightRoll };
}

/**
 * The contact made by merging acquaintance-grade contacts at creation (p20):
 * each contact merged in raises the grade by 1, so two make an associate and
 * three a confederate. Origin contacts cost nothing and rise at Career Levels
 * 6, 12 and 18; Networking's (the Level 1 contact, and 1 per 4 ranks) each
 * count against Networking, so one merged into an origin contact is recorded
 * as an improvement bought with it.
 * @param {object} parts
 * @param {number} [parts.origin=0]     Origin contacts merged.
 * @param {number} [parts.networking=0] Networking contacts merged.
 * @returns {{gainedFrom: "origin"|"networking", base: string, improvements: number}|null}
 *   What the contact item stores, or null when nothing is merged.
 */
export function mergedContact({ origin = 0, networking = 0 }) {
	if (origin > 0) return { gainedFrom: "origin", base: gradeAt(origin - 1), improvements: Math.max(0, networking) };
	if (networking > 0) return { gainedFrom: "networking", base: "acquaintance", improvements: networking - 1 };
	return null;
}

/**
 * The contacts merged into one made at creation: `mergedContact` read
 * backwards (p20), so the builder can show and change them.
 * @param {{gainedFrom?: string, base?: string, improvements?: number}} contact
 * @returns {{origin: number, networking: number}}
 */
export function contactMerges({ gainedFrom, base, improvements = 0 }) {
	if (gainedFrom === "origin") return { origin: gradeIndex(base) + 1, networking: Math.max(0, improvements) };
	if (gainedFrom === "networking") return { origin: 0, networking: Math.max(0, improvements) + 1 };
	return { origin: 0, networking: 0 };
}

/**
 * The tree a Specialty's open feat choice is limited to, such as "any Style
 * feat" (p22–28).
 * @param {string} text The grant's text.
 * @returns {string|null} A FEAT_TREES key, or null for a feat named outright.
 */
export function originFeatTree(text) {
	const match = /^any (.+?) feat$/i.exec(String(text ?? "").trim());
	if (!match) return null;
	const key = match[1].toLowerCase().replace(/\s+(\w)/g, (_, letter) => letter.toUpperCase());
	return FEAT_TREES.includes(key) ? key : null;
}

/**
 * @typedef {object} LevelGains  What gaining a Career Level brings (Table 1.3, p29).
 * @property {number} level
 * @property {number|null} xp            XP the level needs, at the campaign's pace; null past Level 20.
 * @property {boolean} feat              A feat of any tree.
 * @property {boolean} attribute         1 attribute point.
 * @property {boolean} proficiency       1 weapon proficiency (Level 1's come from the base class, p30).
 * @property {boolean} interest          1 Interest.
 * @property {number} maxRanks
 * @property {{count: number, die: number}} actionDice
 * @property {number} subplots           Subplots that may be open at once.
 * @property {string[]} tiers            The class tiers the level may go to (p29).
 */

/**
 * What a Career Level brings, at the campaign's pace (p29, p409–410). Level 0
 * brings the origin only.
 * @param {number} level
 * @param {import("./campaign-qualities.js").CampaignEffects} [campaign]
 * @returns {LevelGains}
 */
export function levelGains(level, campaign = NO_CAMPAIGN) {
	const xp = XP_BY_LEVEL[level];
	return {
		level,
		xp: xp == null ? null : Math.floor(xp * campaign.xpScale),
		feat: campaign.levels.feats.includes(level),
		attribute: campaign.levels.attributes.includes(level),
		proficiency: campaign.levels.proficiencies.includes(level),
		interest: campaign.levels.interests.includes(level),
		maxRanks: maxSkillRank(level),
		actionDice: actionDice(level),
		subplots: subplotLimit(level) + (level > 0 ? campaign.subplots : 0),
		tiers: level < 1 ? [] : CLASS_TIERS.filter((tier) => level >= tierRules(tier).minCareerLevel)
	};
}

/** The builder's steps, in the book's order (p14). */
export const CREATION_STEPS = Object.freeze([
	"concept", "attributes", "origin", "class", "skills", "feats", "interests", "subplots", "derived", "description", "gear"
]);

/**
 * The step each of the agent's warnings belongs to. Each stops the build
 * being finished (p14), except those in CONFIRMED_WARNINGS. Warnings not
 * listed here are about play, not creation, and only show on the review step.
 */
export const WARNING_STEPS = Object.freeze({
	allegianceCampaign: "concept",
	pointBuyRange: "attributes",
	pointBuyOver: "attributes",
	startingScoreOver: "attributes",
	increaseUnchosen: "attributes",
	grantsUnchosen: "origin",
	missingClass: "class",
	classTooEarly: "class",
	classOverMax: "class",
	firstClassNotBase: "class",
	classPrerequisites: "class",
	vitalityUnrolled: "class",
	skillPointsOver: "skills",
	ranksOverMax: "skills",
	ranksStale: "skills",
	ranksWaiting: "skills",
	focusesOver: "skills",
	proficienciesOver: "skills",
	contactsOver: "skills",
	contactPeople: "skills",
	originContactsOver: "skills",
	featPrerequisites: "feats",
	featOutsideTree: "feats",
	featsOver: "feats",
	originFeatMissing: "feats",
	interestsOver: "interests",
	wealthOver: "gear",
	possessionsOver: "gear",
	commonItemsOver: "gear"
});

/**
 * Warnings that are only confirmed at their step: ranks a Level 0 agent has
 * recorded for Level 1 are allowed, and count once it's taken.
 */
export const CONFIRMED_WARNINGS = Object.freeze(["ranksWaiting"]);

/**
 * @typedef {object} CreationIssue
 * @property {string} key        A localization key.
 * @property {object} data       Its data.
 * @property {boolean} blocking  Whether it stops the build being finished; otherwise it's only confirmed.
 */

/**
 * @typedef {object} CreationStep
 * @property {"done"|"confirm"|"blocked"} status
 * @property {CreationIssue[]} issues
 */

/**
 * Where a build stands, step by step (p14–15). Every step's requirements must
 * be met before the character is finished, and every choice a level brings
 * made before the next: an unchosen feat, focus, proficiency or contact
 * blocks. Points left unspent only ask for confirmation, since the book lets
 * a player spend them ("may spend", p17) and some can't be spent to the last
 * point. Interests left open are confirmed too, since a player may give one up
 * (p55); Subplots are optional.
 * @param {object} input
 * @param {object} input.agent        The agent's derived values, as its data model holds them.
 * @param {string} input.name
 * @param {boolean} input.talent      Whether a Talent is chosen.
 * @param {boolean} input.specialty   Whether a Specialty is chosen.
 * @param {number} [input.startingLevel=1] The Career Level the build is for.
 * @returns {{steps: Record<string, CreationStep>, blocking: number, confirm: CreationIssue[]}}
 */
export function creationSteps({ agent, name, talent, specialty, startingLevel = 1 }) {
	const issues = Object.fromEntries(CREATION_STEPS.map((step) => [step, []]));
	const block = (step, key, data = {}) => issues[step].push({ key, data, blocking: true });
	const confirm = (step, key, data = {}) => issues[step].push({ key, data, blocking: false });

	for (const warning of agent.warnings ?? []) {
		const name = warning.key.split(".").at(-1);
		const step = WARNING_STEPS[name];
		issues[step ?? "derived"].push({ ...warning, blocking: Boolean(step) && !CONFIRMED_WARNINGS.includes(name) });
	}

	if (!String(name ?? "").trim()) block("concept", "spycraft.builder.issues.nameMissing");
	if (!talent) block("origin", "spycraft.builder.issues.talentMissing");
	if (!specialty) block("origin", "spycraft.builder.issues.specialtyMissing");
	if (agent.careerLevel < startingLevel) block("class", "spycraft.builder.issues.classMissing", { level: startingLevel });

	const unspentPoints = agent.pointBuy?.remaining ?? 0;
	if (unspentPoints > 0) confirm("attributes", "spycraft.builder.issues.pointsUnspent", { count: unspentPoints });
	const unspentSkillPoints = agent.skillPoints?.remaining ?? 0;
	if (unspentSkillPoints > 0) confirm("skills", "spycraft.builder.issues.skillPointsUnspent", { count: unspentSkillPoints });
	const skills = Object.values(agent.skills ?? {});
	const focusesOpen = skills.reduce((sum, skill) => sum + Math.max(0, (skill.focusesEarned ?? 0) - (skill.focusesUsed ?? 0)), 0)
		+ Math.max(0, agent.focusPool?.remaining ?? 0);
	if (focusesOpen > 0) block("skills", "spycraft.builder.issues.focusesUnchosen", { count: focusesOpen });
	const fortesOpen = skills.reduce((sum, skill) => sum + (skill.fortesOpen ?? 0), 0);
	if (fortesOpen > 0) block("skills", "spycraft.builder.issues.fortesUnchosen", { count: fortesOpen });
	const open = (allowance) => Math.max(0, (allowance?.allowed ?? 0) - (allowance?.taken ?? 0));
	const allowances = agent.allowances ?? {};
	const proficiencies = open(allowances.proficiencies);
	if (proficiencies) block("skills", "spycraft.builder.issues.proficienciesUnchosen", { count: proficiencies });
	const contacts = open({ allowed: agent.contactAllowance?.allowed, taken: agent.contactAllowance?.spent });
	if (contacts) block("skills", "spycraft.builder.issues.contactsUnchosen", { count: contacts });
	const originContacts = open({ allowed: agent.originContacts?.granted, taken: agent.originContacts?.held });
	if (originContacts) block("skills", "spycraft.builder.issues.originContactsUnchosen", { count: originContacts });
	const feats = open(allowances.feats);
	if (feats) block("feats", "spycraft.builder.issues.featsUnchosen", { count: feats });
	const interests = open(allowances.interests);
	if (interests) confirm("interests", "spycraft.builder.issues.interestsOpen", { count: interests });
	if ((agent.subplotsOpen ?? 0) > (allowances.subplots ?? 0)) {
		block("subplots", "spycraft.builder.issues.subplotsOver", { allowed: allowances.subplots ?? 0 });
	}
	const unspentWealth = agent.wealth?.unspent ?? 0;
	if (unspentWealth > 0) confirm("gear", "spycraft.builder.issues.wealthUnspent", { count: unspentWealth });

	const steps = Object.fromEntries(CREATION_STEPS.map((step) => {
		const list = issues[step];
		const status = list.some((issue) => issue.blocking) ? "blocked" : list.length ? "confirm" : "done";
		return [step, { status, issues: list }];
	}));
	const all = Object.values(issues).flat();
	return { steps, blocking: all.filter((issue) => issue.blocking).length, confirm: all.filter((issue) => !issue.blocking) };
}

/**
 * @param {unknown} value
 * @returns {boolean} Whether a value is an object the diff looks inside, rather than one value.
 */
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * What a build changed in some data, as [path, value] pairs: every value that
 * differs, looking inside objects but taking each array as one value. The
 * builder keeps these rather than the whole agent, so what's changed on the
 * sheet in the meantime isn't undone.
 * @param {object} before
 * @param {object} after
 * @returns {[string[], unknown][]}
 */
export function draftChanges(before, after) {
	const changes = [];
	const walk = (old, now, path) => {
		for (const [key, value] of Object.entries(now ?? {})) {
			if (isRecord(value) && isRecord(old?.[key])) walk(old[key], value, [...path, key]);
			else if (JSON.stringify(old?.[key]) !== JSON.stringify(value)) changes.push([[...path, key], value]);
		}
	};
	walk(before, after, []);
	return changes;
}

/**
 * Put a build's changes back onto some data (draftChanges read backwards).
 * @param {object} target Changed in place.
 * @param {[string[], unknown][]} changes
 * @returns {object} The target.
 */
export function applyDraftChanges(target, changes) {
	for (const [path, value] of changes ?? []) {
		let node = target;
		for (const key of path.slice(0, -1)) {
			if (!isRecord(node[key])) node[key] = {};
			node = node[key];
		}
		node[path.at(-1)] = structuredClone(value);
	}
	return target;
}
