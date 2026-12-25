/**
 * Character creation (p13–63): the point buy, age and size, the contacts an
 * origin brings, what each new level brings, and whether a build has met every
 * step's requirements. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

import { ATTRIBUTES, FEAT_TREES } from "../config.js";
import { featFitsChoice } from "./campaign-qualities.js";
import { gradeAt, gradeIndex } from "./contacts.js";
import { fitBonusFeats } from "./feat-picks.js";
import { MAX_LEVEL, XP_BY_LEVEL, pointBuyCost, POINT_BUY_BUDGET } from "./core-tables.js";
import { STARTING_NET_WORTH, STARTING_REPUTATION } from "./wealth.js";

/**
 * @typedef {object} PointBuy
 * @property {number} spent       Points the bought scores cost.
 * @property {number} budget      Points available (36).
 * @property {number} remaining   May go negative when overspent.
 * @property {boolean} spendable  Whether the points remaining raise any score (some can't be spent to the last point).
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
	// Whether what's left buys anything: one attribute raised a point within it (Table 1.1, p17). A 1 left over with
	// every score at 12 or more buys nothing, since each raise from there costs 2 or more.
	const spendable = remaining > 0 && Object.values(scores).some((score) => {
		const now = pointBuyCost(score);
		const next = pointBuyCost(score + 1);
		return now !== null && next !== null && next - now <= remaining;
	});
	return { spent, budget, remaining, spendable, invalid, valid: invalid.length === 0 && remaining >= 0 };
}

/** The Career Levels a game may start at: 1 as a rule, 0 for a game about initial training (p29). */
export const STARTING_LEVELS = Object.freeze([0, 1]);

/**
 * The XP an agent starts with (p29): 1,000 at Career Level 1 and none at 0.
 * A game the GC starts higher gives that level's XP, and the agent reaches
 * it one level at a time. Fast and slow growth scale it (p409–410).
 * @param {number} level The Career Level the game starts at.
 * @param {number} [xpScale=1]
 * @returns {number}
 */
export function startingXp(level, xpScale = 1) {
	if (!(level >= 1)) return 0;
	return Math.floor(XP_BY_LEVEL[Math.min(level, MAX_LEVEL)] * xpScale);
}

/** Why an agent may not gain a Career Level now (levelUpRefusal). */
export const LEVEL_REFUSALS = Object.freeze(["maxLevel", "xp", "betweenMissions"]);

/**
 * Whether an agent may gain a Career Level now (p29): not past Level 20,
 * only once its XP reaches the next level's, and only as many levels
 * between missions as the campaign allows (1, or 2 under fast growth, p409).
 * @param {object} agent
 * @param {number} agent.careerLevel
 * @param {number} agent.xp
 * @param {number|null} agent.nextXp     The next level's XP; null past Level 20.
 * @param {number} agent.levelsLeft      Levels still allowed before the next mission.
 * @returns {typeof LEVEL_REFUSALS[number]|null} Null when it may.
 */
export function levelUpRefusal({ careerLevel, xp, nextXp, levelsLeft }) {
	if (careerLevel >= MAX_LEVEL || nextXp == null) return "maxLevel";
	if (xp < nextXp) return "xp";
	if (levelsLeft <= 0) return "betweenMissions";
	return null;
}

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
 * The height typed on the sheet, in feet, when it can be read (Table 2.11's jump limits, p109; Q7, M147): "5 ft. 11
 * in." as the builder writes it, 5'11", 71 in., 1.8 m or 180 cm.
 * @param {string} text
 * @returns {number|null}
 */
export function heightFeet(text) {
	const value = String(text ?? "").trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, "\"");
	const imperial = /^(?:(\d+(?:\.\d+)?) ?(?:ft\.?|feet|foot|'))? ?(?:(\d+(?:\.\d+)?) ?(?:in\.?|inches|inch|"|''))?$/.exec(value);
	if (imperial && (imperial[1] || imperial[2])) return Number(imperial[1] ?? 0) + Number(imperial[2] ?? 0) / 12;
	const metric = /^(\d+(?:\.\d+)?) ?(m|cm)\.?$/.exec(value);
	if (metric) return (Number(metric[1]) / (metric[2] === "cm" ? 100 : 1)) / 0.3048;
	return null;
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
 * A Specialty's open feat choice, such as "any Style feat" (p22–28): the tree it's limited to and the words naming it.
 * @param {string} text The grant's text.
 * @returns {{tree: string, name: string}|null} A FEAT_TREES key and "Style"; null for a feat named outright.
 */
export function originFeatChoice(text) {
	const match = /^any (.+?) feat$/i.exec(String(text ?? "").trim());
	if (!match) return null;
	const tree = match[1].toLowerCase().replace(/\s+(\w)/g, (_, letter) => letter.toUpperCase());
	return FEAT_TREES.includes(tree) ? { tree, name: match[1] } : null;
}

/**
 * The tree a Specialty's open feat choice is limited to (originFeatChoice).
 * @param {string} text The grant's text.
 * @returns {string|null} A FEAT_TREES key, or null for a feat named outright.
 */
export const originFeatTree = (text) => originFeatChoice(text)?.tree ?? null;

/**
 * A Specialty's open feat choices ("any Ranged Combat feat") by tree, and how many of each the feats held for good fill
 * (p22–28, p408–410). A feat marked for the tree (`choiceTree`) fills it. The rest are filled by unmarked feats that fit
 * the tree, since agents filled in by hand never mark one, but only by those the class bonus feats don't need: the
 * unmarked feats are fitted to the bonus feats' picks first and then to the Specialty's choices left
 * (module/rules/feat-picks.js fitBonusFeats), so one feat never counts for both. A feat granted by name is the grant's,
 * never a choice, nor is one the GC waived in. The agent's warning and the builder both read it, so they agree.
 * @param {string[]} texts The origin's feat grants.
 * @param {{name?: string, tree: string, choiceTree?: string, held?: string, waived?: boolean, boosted?: boolean}[]} feats The feats held;
 *   temporary and virtual ones count for nothing (p173).
 * @param {import("./campaign-qualities.js").CampaignEffects} campaign
 * @param {object} [options]
 * @param {import("./feat-picks.js").BonusFeatSlot[]} [options.slots] The class bonus feats' picks.
 * @param {string[]} [options.named] The feats the origin and class abilities grant by name.
 * @returns {{tree: string, name: string, count: number, marked: number, filled: number}[]} `marked` and `filled` are at
 *   most `count`, and `filled` is at least `marked`.
 */
export function originFeatChoices(texts, feats, campaign, { slots = [], named = [] } = {}) {
	const permanent = (feats ?? []).filter((feat) => (feat.held || "permanent") === "permanent");
	const wanted = new Map();
	for (const choice of (texts ?? []).map(originFeatChoice).filter(Boolean)) {
		wanted.set(choice.tree, { count: (wanted.get(choice.tree)?.count ?? 0) + 1, name: choice.name });
	}
	const choices = [...wanted].map(([tree, { count, name }]) => {
		const marked = Math.min(count, permanent.filter((feat) => feat.choiceTree === tree).length);
		return { tree, name, count, marked, filled: marked };
	});
	const left = choices.filter((choice) => choice.filled < choice.count);
	if (!left.length) return choices;
	const grantedByName = new Set((named ?? []).map((text) => String(text).toLowerCase()));
	// A feat the GC waived in is no choice either, as the agent's count of feats taken has it.
	const free = permanent.filter((feat) => !feat.choiceTree && !feat.waived && !grantedByName.has(String(feat.name ?? "").toLowerCase()));
	// The bonus feats' picks come first, so each takes a feat before a Specialty's choice does: the fitting keeps a pick
	// once filled, and tries the picks in order.
	const bonus = (slots ?? []).map(({ trees, count, careerLevel }) => ({ trees, count, careerLevel }));
	const { taken } = fitBonusFeats({
		slots: [...bonus, ...left.map((choice) => ({ trees: [choice.tree], count: choice.count - choice.filled, careerLevel: 0 }))],
		feats: free.map((feat, index) => ({ id: String(index), tree: feat.tree, boosted: feat.boosted })),
		fits: (tree, slotTree) => featFitsChoice(campaign, tree, slotTree)
	});
	left.forEach((choice, index) => { choice.filled += taken[bonus.length + index]; });
	return choices;
}

/**
 * The trees of a Specialty's open feat choices still unfilled, once for each choice left (originFeatChoices).
 * @param {ReturnType<typeof originFeatChoices>} choices
 * @returns {string[]}
 */
export const openOriginTrees = (choices) => choices.flatMap(({ tree, count, filled }) => Array(count - filled).fill(tree));

/**
 * The builder's steps, in the book's order (p14). The book's Step 8, the
 * derived values (p61–62), has no step of its own: the rail shows them
 * throughout.
 */
export const CREATION_STEPS = Object.freeze([
	"concept", "attributes", "origin", "class", "skills", "feats", "interests", "subplots", "description", "gear"
]);

/**
 * The step each of the agent's warnings belongs to. Each stops the build
 * being finished (p14), except those in CONFIRMED_WARNINGS. Warnings not
 * listed here are about play, not creation: they only ask for confirmation, on
 * the gear step at creation and the review step in level mode.
 */
export const WARNING_STEPS = Object.freeze({
	allegianceCampaign: "concept",
	// The Level 1 Cultures focus must be the homeland (p100; M126).
	homeland: "skills",
	pointBuyRange: "attributes",
	pointBuyOver: "attributes",
	startingScoreOver: "attributes",
	increaseUnchosen: "attributes",
	grantsUnchosen: "origin",
	// Test Subject's NPC qualities (p27; M112).
	originPicksOpen: "origin",
	originPicksBad: "origin",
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
	maxFirst: "skills",
	bankedUnspent: "skills",
	proficienciesOver: "skills",
	// A focus the origin names, or the vehicles it must cover (p24–28; M112).
	originFocusLimit: "skills",
	// The forte it gives goes in that focus (p26; F-331).
	originForteLimit: "skills",
	contactsOver: "skills",
	contactPeople: "skills",
	originContactsOver: "skills",
	featPrerequisites: "feats",
	featOutsideTree: "feats",
	featsOver: "feats",
	originFeatMissing: "feats",
	classFeatMissing: "feats",
	originFeatTree: "feats",
	abilityPicksOpen: "class",
	// Left out of the campaign by the GC (p43, p67, p210): one held before stays, as any warning the agent had does.
	classBanned: "class",
	crossClassBanned: "class",
	featBanned: "feats",
	// A feat's own option or pick, made on the Feats step (M209).
	featChoice: "feats",
	interestsOver: "interests",
	subplotRequired: "subplots",
	wealthOver: "gear",
	possessionsOver: "gear",
	lifestyleVehicleOver: "gear",
	commonItemsOver: "gear"
});

/**
 * Warnings that are only confirmed at their step: ranks a Level 0 agent has
 * recorded for Level 1 are allowed, and count once it's taken; I Can Swim's
 * points left from an earlier level are spent on the sheet, which the level
 * being gained can't do (p202).
 */
export const CONFIRMED_WARNINGS = Object.freeze(["ranksWaiting", "bankedUnspent"]);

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
 * @param {{allowed?: number, taken?: number}} [allowance]
 * @returns {number} How many of an allowance are still to take.
 */
const open = (allowance) => Math.max(0, (allowance?.allowed ?? 0) - (allowance?.taken ?? 0));

/**
 * The choices a level brings that are still to make, with the step each
 * belongs to (p15): focuses, the origin's fortes, weapon proficiencies,
 * contacts and feats block; open Interests are only confirmed, since a player
 * may give one up (p55).
 * @param {object} agent The agent's derived values.
 * @returns {(CreationIssue & {step: string})[]}
 */
export function openChoices(agent) {
	const issues = [];
	const add = (step, key, count, blocking = true) => {
		if (count > 0) issues.push({ step, key: `spycraft.builder.issues.${key}`, data: { count }, blocking });
	};
	const skills = Object.values(agent.skills ?? {});
	add("skills", "focusesUnchosen", skills.reduce((sum, skill) => sum + Math.max(0, (skill.focusesEarned ?? 0) - (skill.focusesUsed ?? 0)), 0)
		+ Math.max(0, agent.focusPool?.remaining ?? 0));
	add("skills", "fortesUnchosen", skills.reduce((sum, skill) => sum + (skill.fortesOpen ?? 0), 0));
	const allowances = agent.allowances ?? {};
	add("skills", "proficienciesUnchosen", open(allowances.proficiencies));
	add("skills", "contactsUnchosen", open({ allowed: agent.contactAllowance?.allowed, taken: agent.contactAllowance?.spent }));
	add("skills", "originContactsUnchosen", open({ allowed: agent.originContacts?.granted, taken: agent.originContacts?.held }));
	add("feats", "featsUnchosen", open(allowances.feats));
	add("interests", "interestsOpen", open(allowances.interests), false);
	return issues;
}

/**
 * Wealth and Possession picks left to use, which are only confirmed: gear not
 * chosen before play is lost only for the first mission (p218), and new
 * Wealth may go to any statistic later (p224).
 * @param {object} agent The agent's derived values.
 * @returns {(CreationIssue & {step: string})[]}
 */
function wealthLeft(agent) {
	const issues = [];
	const unspent = agent.wealth?.unspent ?? 0;
	if (unspent > 0) issues.push({ step: "gear", key: "spycraft.builder.issues.wealthUnspent", data: { count: unspent }, blocking: false });
	const possessions = (agent.loadout?.possessions?.slots ?? []).reduce((sum, slot) => sum + Math.max(0, slot.count - slot.used), 0);
	if (possessions) issues.push({ step: "gear", key: "spycraft.builder.issues.possessionsOpen", data: { count: possessions }, blocking: false });
	return issues;
}

/**
 * Level mode's steps (p15, p29, p224): the class the level goes to, the
 * attribute point, skills, feats, Interests, the Wealth it brings, and a
 * review. Only those the level brings something to are shown.
 */
export const LEVEL_STEPS = Object.freeze(["class", "attributes", "skills", "feats", "interests", "gear", "review"]);

/**
 * Warnings level mode checks for the new level itself (levelSteps), so the
 * agent's own warnings of these kinds are about earlier levels.
 */
const LEVEL_CHECKED = Object.freeze(["missingClass", "classTooEarly", "vitalityUnrolled", "increaseUnchosen", "skillPointsOver"]);

/**
 * The skill points no level owns left to spend, such as Training's (p203; F-195); none with I Can Swim, whose points
 * may wait for a check (p202).
 * @param {object} agent The agent's derived values.
 * @returns {number}
 */
const bonusPointsLeft = (agent) => (agent.skillPoints?.banked != null ? 0
	: Math.max(0, (agent.skillPoints?.bonus?.total ?? 0) - (agent.skillPoints?.bonus?.used ?? 0)));

/** Warnings that name what the GC left out of the campaign, so level mode reads them name by name. */
const BAN_WARNINGS = Object.freeze(["classBanned", "crossClassBanned", "featBanned"]);

/**
 * A warning naming what the GC left out (p43, p67, p210), split into what the level brings, which blocks it, and what
 * the agent held before, which stays and is only confirmed.
 * @param {{key: string, data: {names: string}}} warning
 * @param {{key: string, data: {names: string}}|undefined} earlier The agent's own before the level.
 * @param {string[]} added The names of the feats and classes the level adds: another copy of a feat held is new too.
 * @returns {{warning: object, old: boolean}[]}
 */
function splitBanWarning(warning, earlier, added) {
	const list = (entry) => (entry?.data?.names ?? "").split(", ").filter(Boolean);
	const before = list(earlier);
	const part = (names, old) => (names.length ? [{ warning: { ...warning, data: { ...warning.data, names: names.join(", ") } }, old }] : []);
	const isOld = (name) => before.includes(name);
	return [
		...part(list(warning).filter((name) => !isOld(name) || added.includes(name)), false),
		...part(list(warning).filter((name) => isOld(name) && !added.includes(name)), true)
	];
}

/** Where level mode puts a warning whose creation step it doesn't have (WARNING_STEPS). */
const LEVEL_WARNING_STEPS = Object.freeze({ grantsUnchosen: "skills" });

/**
 * Where a level being gained stands, step by step (p15): every choice it
 * brings is made before the level is taken. Level mode blocks on:
 * - no class, or one the agent may not enter (`entry`, checked against the
 *   agent before the level, since an expert class's own benefits can't
 *   qualify for it, p67);
 * - the vitality die not rolled, the attribute point not placed, or the
 *   level's skill points overspent;
 * - the choices still open (openChoices), an earlier level's too, since all
 *   of a level's facets are assigned before the next (p15);
 * - any other warning the level brings. Warnings the agent already had are
 *   the sheet's business, so they're only confirmed. One naming what the GC left out goes by name (splitBanWarning).
 * Skill points, Interests and Wealth left unspent are only confirmed.
 * @param {object} input
 * @param {object} input.agent   The agent's derived values with the new level.
 * @param {object} input.before  Its derived values before it.
 * @param {{allowed: boolean, unmet?: string[], name?: string}} [input.entry] Whether the class chosen may take the level.
 * @param {string[]} [input.added] The names of the feats and classes the level adds.
 * @returns {{order: string[], steps: Record<string, CreationStep>, blocking: number, confirm: CreationIssue[]}}
 *   `order` lists the steps shown, in LEVEL_STEPS' order.
 */
export function levelSteps({ agent, before, entry = { allowed: true }, added = [] }) {
	const { issues, block, confirm } = stepIssues(LEVEL_STEPS);
	const level = agent.careerLevel;
	const row = agent.levels?.[level - 1];

	const nameOf = (warning) => warning.key.split(".").at(-1);
	const had = new Map((before.warnings ?? []).map((warning) => [nameOf(warning), warning]));
	const warnings = (agent.warnings ?? []).flatMap((warning) => (BAN_WARNINGS.includes(nameOf(warning))
		? splitBanWarning(warning, had.get(nameOf(warning)), added) : [{ warning, old: had.has(nameOf(warning)) }]));
	for (const { warning, old } of warnings) {
		const name = nameOf(warning);
		if (LEVEL_CHECKED.includes(name) && !old) continue;
		// One from a step level mode doesn't have is made on the sheet. An origin choice the level opens is made in its
		// skills step, since it may price the level's ranks (Reliable, p22).
		const step = LEVEL_WARNING_STEPS[name] ?? WARNING_STEPS[name];
		const own = LEVEL_STEPS.includes(step);
		issues[own ? step : "review"].push({ ...warning, blocking: own && !old && !CONFIRMED_WARNINGS.includes(name) });
	}

	if (!row || row.missing) block("class", "spycraft.builder.issues.levelClassMissing", { level });
	else {
		if (!entry.allowed) block("class", "spycraft.builder.issues.classNotAllowed", { name: entry.name ?? row.className, list: (entry.unmet ?? []).join(", ") });
		if (row.vitality == null) block("class", "spycraft.builder.issues.vitalityMissing", { level });
		if (row.skillRemaining < 0) block("skills", "spycraft.builder.issues.levelSkillPointsOver", { level });
		// I Can Swim's points may wait for a check, until the next level (p202).
		else if (row.skillRemaining > 0 && agent.skillPoints?.banked == null) confirm("skills", "spycraft.builder.issues.levelSkillPointsUnspent", { count: row.skillRemaining, level });
	}
	if (row?.increase && !ATTRIBUTES.includes(row.attribute)) block("attributes", "spycraft.builder.issues.increaseMissing");
	// Points no level owns, such as Training's, left to spend (p203; F-195).
	const bonusLeft = bonusPointsLeft(agent);
	if (bonusLeft > 0) confirm("skills", "spycraft.builder.issues.bonusSkillPointsUnspent", { count: bonusLeft });
	for (const { step, ...issue } of [...openChoices(agent), ...wealthLeft(agent)]) issues[step].push(issue);

	// A step is shown when the level brings it something, or while it blocks the level. What's only to
	// confirm in a step the level brings nothing to (Wealth left from before, say) is left to the sheet.
	const grew = (read) => (read(agent) ?? 0) > (read(before) ?? 0);
	const brings = {
		class: true,
		attributes: Boolean(row?.increase),
		skills: true,
		feats: grew((values) => values.allowances?.feats?.allowed),
		interests: grew((values) => values.allowances?.interests?.allowed),
		gear: grew((values) => values.wealth?.total),
		review: true
	};
	const order = LEVEL_STEPS.filter((step) => brings[step] || issues[step].some((issue) => issue.blocking));
	return { order, ...summarizeSteps(order, issues) };
}

/**
 * An empty list of issues for each step, with helpers that add to them.
 * @param {readonly string[]} names The steps.
 */
function stepIssues(names) {
	const issues = Object.fromEntries(names.map((step) => [step, []]));
	return {
		issues,
		block: (step, key, data = {}) => issues[step].push({ key, data, blocking: true }),
		confirm: (step, key, data = {}) => issues[step].push({ key, data, blocking: false })
	};
}

/**
 * Each step's status from its issues, and the totals over the steps shown.
 * @param {readonly string[]} order
 * @param {Record<string, CreationIssue[]>} issues
 * @returns {{steps: Record<string, CreationStep>, blocking: number, confirm: CreationIssue[]}}
 */
function summarizeSteps(order, issues) {
	const steps = Object.fromEntries(order.map((step) => {
		const list = issues[step];
		const status = list.some((issue) => issue.blocking) ? "blocked" : list.length ? "confirm" : "done";
		return [step, { status, issues: list }];
	}));
	const all = order.flatMap((step) => issues[step]);
	return { steps, blocking: all.filter((issue) => issue.blocking).length, confirm: all.filter((issue) => !issue.blocking) };
}

/**
 * Where a build stands, step by step (p14–15). Every step's requirements must
 * be met before the character is finished, and every choice a level brings
 * made before the next: an unchosen feat, focus, proficiency or contact
 * blocks. Points left unspent only ask for confirmation, since the book lets
 * a player spend them ("may spend", p17) and some can't be spent to the last
 * point. Interests left open are confirmed too, since a player may give one up
 * (p55); Subplots are optional. So are Possessions and Common Items left
 * unchosen, which are only lost for the first mission (p218), and a starting
 * Reputation or Net Worth other than the book's (p219).
 * @param {object} input
 * @param {object} input.agent        The agent's derived values, as its data model holds them.
 * @param {string} input.name
 * @param {boolean} input.talent      Whether a Talent is chosen.
 * @param {boolean} input.specialty   Whether a Specialty is chosen.
 * @param {number} [input.startingLevel=1] The Career Level the build is for.
 * @param {boolean|null} [input.debt=null] Under shoe string, whether the build has its Debt Subplot (p410); null otherwise.
 * @param {number} [input.netWorthStart] The starting Net Worth at the GC's Net Worth scale (p442), the book's by default.
 * @param {{name: string, valid: boolean, min: string}[]} [input.discredited] Each Discredited Subplot's fall, as entered
 *   (p57; M139): whether it's one the book allows (discreditedDrop), and the least it may be, in words.
 * @returns {{steps: Record<string, CreationStep>, blocking: number, confirm: CreationIssue[]}}
 */
export function creationSteps({ agent, name, talent, specialty, startingLevel = 1, debt = null, netWorthStart = STARTING_NET_WORTH, discredited = [] }) {
	const { issues, block, confirm } = stepIssues(CREATION_STEPS);

	for (const warning of agent.warnings ?? []) {
		const name = warning.key.split(".").at(-1);
		const step = WARNING_STEPS[name];
		issues[step ?? "gear"].push({ ...warning, blocking: Boolean(step) && !CONFIRMED_WARNINGS.includes(name) });
	}

	if (!String(name ?? "").trim()) block("concept", "spycraft.builder.issues.nameMissing");
	if (!talent) block("origin", "spycraft.builder.issues.talentMissing");
	if (!specialty) block("origin", "spycraft.builder.issues.specialtyMissing");
	if (agent.careerLevel < startingLevel) block("class", "spycraft.builder.issues.classMissing", { level: startingLevel });

	// Points that buy nothing aren't asked about (F-009): an archetype's spread may leave 1 no raise costs.
	const unspentPoints = agent.pointBuy?.spendable === false ? 0 : agent.pointBuy?.remaining ?? 0;
	if (unspentPoints > 0) confirm("attributes", "spycraft.builder.issues.pointsUnspent", { count: unspentPoints });
	// I Can Swim's points may wait for a check (p202).
	const unspentSkillPoints = agent.skillPoints?.banked != null ? 0 : agent.skillPoints?.remaining ?? 0;
	if (unspentSkillPoints > 0) confirm("skills", "spycraft.builder.issues.skillPointsUnspent", { count: unspentSkillPoints });
	else if (bonusPointsLeft(agent) > 0) confirm("skills", "spycraft.builder.issues.bonusSkillPointsUnspent", { count: bonusPointsLeft(agent) });
	for (const { step, ...issue } of openChoices(agent)) issues[step].push(issue);
	const allowances = agent.allowances ?? {};
	if ((agent.subplotsOpen ?? 0) > (allowances.subplots ?? 0)) {
		block("subplots", "spycraft.builder.issues.subplotsOver", { allowed: allowances.subplots ?? 0 });
	}
	// Shoe string: every player character begins with a Debt Subplot (p410).
	if (debt === false) block("subplots", "spycraft.builder.issues.debtMissing");
	// Discredited costs at least 10 Reputation or $500,000 of Net Worth on taking it (p57; M139).
	for (const fall of discredited) if (!fall.valid) block("subplots", "spycraft.builder.issues.discreditedDrop", { name: fall.name, min: fall.min });
	for (const { step, ...issue } of wealthLeft(agent)) issues[step].push(issue);
	const loadout = agent.loadout;
	const itemsOpen = open({ allowed: loadout?.commonItems?.allowed.creation, taken: loadout?.commonItems?.taken.creation });
	if (itemsOpen) confirm("gear", "spycraft.builder.issues.commonItemsOpen", { count: itemsOpen });
	// Every agent starts with 2 Reputation or $100,000 Net Worth, at any level (p219).
	const standing = agent.allegiance === "freelance"
		? { key: "netWorth", value: agent.netWorth, start: netWorthStart }
		: { key: "reputation", value: agent.reputation, start: STARTING_REPUTATION };
	if (typeof standing.value === "number" && standing.value !== standing.start) {
		confirm("gear", `spycraft.builder.issues.${standing.key}Changed`, { value: standing.value, start: standing.start });
	}
	return summarizeSteps(CREATION_STEPS, issues);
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
