/**
 * Organizations (p391–397): companies, cults, Factions and the Agency, each
 * described by five Power Ratings. Goals, History, Image, Sites and Tools
 * "unfold" into chosen goals, turning points, public awareness, Sites and
 * gear limits, and each of those does something for the members. Building
 * one with the Science (Economy) check is on p152. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { TIME_UNITS } from "./time.js";

/** The five Power Ratings, in the book's order (p391). */
export const RATINGS = Object.freeze(["goals", "history", "image", "sites", "tools"]);

/** No Rating goes above 10 (p152). */
export const RATING_MAX = 10;

/** A first Economy check founds an organization with 1 in every Rating (p152). */
export const FOUNDING_RATING = 1;

/**
 * Table 6.18: Organizational Goals (p391). Each goal supports one kind of
 * event the GC prompts or check a member makes. `activity` names it for the
 * sheet. `use` says what its dice may pay for: prompting its "event", boosting
 * its "check"s, boosting "opposed" skill checks, activating a "critical"
 * success, or boosting "defense". `checks` lists the Table 2.9 checks a
 * "check" goal covers as "skill.check", or a bare skill for all of that
 * skill's checks.
 */
export const GOALS = Object.freeze({
	anarchy: { activity: "thiefEvents", use: "event" },
	conquest: { activity: "surpriseCombatEvents", use: "event" },
	counter: { activity: "shoddyItemEvents", use: "event" },
	credibility: { activity: "persuasionChecks", use: "check", checks: ["impress.persuasion"] },
	destruction: { activity: "endangeredBystanderEvents", use: "event" },
	enlightenedEvolution: { activity: "criticalSuccesses", use: "critical" },
	genocide: { activity: "hazardEvents", use: "event" },
	grail: { activity: "surpriseChaseEvents", use: "event" },
	greed: { activity: "bribeChecks", use: "check", checks: ["bureaucracy.bribe", "streetwise.bribe"] },
	meddling: { activity: "underReviewEvents", use: "event" },
	megalomania: { activity: "opposedChecks", use: "opposed" },
	protection: { activity: "wantedEvents", use: "event" },
	reconstruction: { activity: "rivalApproachEvents", use: "event" },
	redemption: { activity: "responsibilityEvents", use: "event" },
	revelation: { activity: "undesiredAttentionEvents", use: "event" },
	secrecy: { activity: "falsifyChecks", use: "check", checks: ["falsify"] },
	stability: { activity: "defenseBonuses", use: "defense" },
	takeover: { activity: "intimidateChecks", use: "check", checks: ["intimidate"] },
	terrorism: { activity: "markedForDeathEvents", use: "event" },
	visionaries: { activity: "impressChecks", use: "check", checks: ["impress"] }
});

/** Once a session the leaders may grant one member 2 action dice per goal (p391). */
export const DICE_PER_GOAL = 2;

/**
 * Table 6.19: Turning Points (p393), each with the check its members'
 * boosts gain on, as "skill.check". The table prints Enemies as
 * "Networking/Slander", but Slander is a Manipulate check (p140). Triumphant
 * supports the check of the Triumph that made it, chosen when it's taken.
 */
export const TURNING_POINTS = Object.freeze({
	accomplishment: "resolve.morale",
	allies: "networking.contact",
	betrayal: "senseMotive.detectLie",
	changingOfTheGuard: "networking.mediation",
	coup: "senseMotive.resistManipulate",
	darkDays: "resolve.resistIntimidate",
	decline: "tactics.ambush",
	enemies: "manipulate.slander",
	foolishness: "resolve.resistImpress",
	goldenAge: "profession.accomplishment",
	greatLeader: "tactics.rally",
	growth: "science.economy",
	prophecy: "investigation.research",
	persecuted: "bluff.deception",
	riseFromTheAshes: "resolve.rAndR",
	respected: "impress.influence",
	revolt: "intimidate.domination",
	rivals: "impress.performance",
	triumphant: null,
	victory: "resolve.concentration"
});

/** A turning point's morale bonus with each action die result boosting its check (p392). */
export const TURNING_POINT_BONUS = 2;

/** The five facets of an organization the public may know about (p394). */
export const IMAGE_FACETS = Object.freeze(["goals", "methods", "leaders", "members", "sites"]);

/**
 * Table 6.20: Image Rating Effects (p395), from most to least known. `cost`
 * is the Image Rating a facet takes to hold there. `canvass` and `research`
 * are the DC and error range modifiers of Investigation/Canvass Area and
 * Investigation/Research checks made targeting that facet. `cover` and
 * `immunity` are the Power Ratings of the bonus cover identity and legal
 * immunity Tradecraft picks, as [leaders, members].
 */
export const IMAGE_LEVELS = Object.freeze({
	renowned: { cost: 2, canvass: { dc: 25, error: 4 }, research: { dc: 0, error: 0 }, cover: [0, 0], immunity: [7, 6] },
	prominent: { cost: 1, canvass: { dc: 15, error: 2 }, research: { dc: 5, error: 0 }, cover: [0, 0], immunity: [3, 2] },
	recorded: { cost: 0, canvass: { dc: 10, error: 0 }, research: { dc: 10, error: 0 }, cover: [0, 0], immunity: [0, 0] },
	secretive: { cost: 1, canvass: { dc: 5, error: 0 }, research: { dc: 15, error: 2 }, cover: [3, 2], immunity: [0, 0] },
	mysterious: { cost: 2, canvass: { dc: 0, error: 0 }, research: { dc: 25, error: 4 }, cover: [7, 5], immunity: [0, 0] }
});

/** Every facet starts On Record (p394). */
export const DEFAULT_IMAGE_LEVEL = "recorded";

/** The checks Table 6.20 changes, by check key (p394). */
export const IMAGE_CHECKS = Object.freeze({ canvassArea: "canvass", research: "research" });

/**
 * Table 6.21: Sites Benefits (p395): the Request checks each Site supports
 * and the gear categories they draw on.
 */
export const SITES = Object.freeze({
	advancedGarage: ["G"],
	advancedLab: ["G"],
	airstrip: ["V"],
	armory: ["S"],
	classroom: ["R"],
	cloningLab: ["R"],
	comsecCenter: ["T"],
	dojo: ["W"],
	firingRange: ["W"],
	harbor: ["V"],
	hospital: ["R"],
	hotLab: ["T"],
	lawOffices: ["T"],
	mediaStudio: ["R"],
	militaryDepot: ["W", "V"],
	motorPool: ["V"],
	prison: ["T"],
	recordsOffice: ["T"],
	satelliteNetwork: ["R"],
	trainingGround: ["R"]
});

/** An operational Site gives members +4 with its Request checks, and halves the time, rounded up (p396). */
export const SITE_REQUEST_BONUS = 4;

/**
 * A delivery time with a Site's help (p396).
 * @param {number} time
 * @returns {number}
 */
export const siteDeliveryTime = (time) => Math.ceil(time / 2);

/** Without its Tools, an organization's members reach Caliber II in every category (p396). */
export const BASE_TOOL_CALIBER = 2;

/** No gear is above Caliber V. */
export const MAX_TOOL_CALIBER = 5;

/** The Calibers a category's Tools can reach. */
export const TOOL_CALIBERS = Object.freeze([2, 3, 4, 5]);

/** Each point of Tools raises the Caliber in 2 categories by 1 each (p396). */
export const RAISES_PER_TOOL = 2;

/**
 * Table 6.22: Agency Rating Pools (p396): what the total of an Agency's
 * Ratings says about the game, from `min` up.
 */
export const AGENCY_POOLS = Object.freeze([
	{ key: "selfStarter", min: 11 },
	{ key: "minorPower", min: 21 },
	{ key: "majorPower", min: 31 },
	{ key: "global", min: 41 }
]);

/** An organization's market value is $20,000 × the sum of its Ratings (p152). */
export const MARKET_VALUE_PER_RATING = 20000;

/** Each Economy check costs $100,000 before any extra investment (p152). */
export const EXPANSION_COST = 100000;

/**
 * Table 2.39: Organization Expansion (p152). By the organization's current
 * market value: the DC and error range increase, up to `upTo`. The book's
 * brackets skip $260,000 and $760,000, which market values can reach; a
 * value above one bracket's top falls in the next.
 */
export const EXPANSION_BRACKETS = Object.freeze([
	{ upTo: 250000, dc: 20, error: 1 },
	{ upTo: 500000, dc: 30, error: 2 },
	{ upTo: 750000, dc: 40, error: 3 },
	{ upTo: Infinity, dc: 50, error: 4 }
]);

/** A new organization's first Economy check (Table 2.39). */
export const FOUNDING_CHECK = Object.freeze({ dc: 15, error: 0 });

/** Table 2.39's extra investment and the check modifier each buys. */
export const EXPANSION_INVESTMENTS = Object.freeze({ 0: 0, 25000: 4, 50000: 6, 75000: 8, 100000: 10 });

/** A subsidiary may be spun off once every Rating is 5 or more; it costs each 2 (p152). */
export const SPIN_OFF_MINIMUM = 5;
export const SPIN_OFF_COST = 2;

/**
 * @param {Record<string, number>} ratings
 * @returns {number} The sum of the five Ratings.
 */
export const ratingsTotal = (ratings) => RATINGS.reduce((sum, key) => sum + (ratings?.[key] ?? 0), 0);

/**
 * @param {Record<string, number>} ratings
 * @returns {number} The organization's market (street) value (p152).
 */
export const marketValue = (ratings) => MARKET_VALUE_PER_RATING * ratingsTotal(ratings);

/**
 * @param {number} total The sum of an Agency's Ratings.
 * @returns {string|null} Its Table 6.22 row, or null below 11.
 */
export function agencyPool(total) {
	return AGENCY_POOLS.findLast((pool) => total >= pool.min)?.key ?? null;
}

/**
 * @param {string} level
 * @returns {string} The awareness level, or On Record for anything unknown.
 */
export const imageLevelOrDefault = (level) => (Object.hasOwn(IMAGE_LEVELS, level) ? level : DEFAULT_IMAGE_LEVEL);

/**
 * @param {Record<string, string>} image Each facet's awareness level.
 * @returns {number} The Image Rating the facets take (Table 6.20).
 */
export const imageSpent = (image) => IMAGE_FACETS.reduce((sum, facet) => sum + IMAGE_LEVELS[imageLevelOrDefault(image?.[facet])].cost, 0);

/**
 * What an organization's Image does to a check made targeting one of its
 * facets (Table 6.20, p394–395).
 * @param {Record<string, string>} image
 * @param {string} facet One of IMAGE_FACETS.
 * @param {string|null} check A Table 2.9 check key.
 * @returns {{dc: number, error: number}|null} Null for a check the table doesn't change.
 */
export function imageCheck(image, facet, check) {
	const column = IMAGE_CHECKS[check];
	if (!column || !IMAGE_FACETS.includes(facet)) return null;
	return { ...IMAGE_LEVELS[imageLevelOrDefault(image?.[facet])][column] };
}

/**
 * The bonus Tradecraft picks a leader or member gets from the organization's
 * Image (Table 6.20, p394). The Leaders facet sets the leaders' Power Ratings
 * and the Members facet the members'. A 0 is no pick.
 * @param {Record<string, string>} image
 * @param {boolean} [leader=false]
 * @returns {{coverIdentity: number, legalImmunity: number}}
 */
export function memberPicks(image, leader = false) {
	const row = IMAGE_LEVELS[imageLevelOrDefault(image?.[leader ? "leaders" : "members"])];
	const index = leader ? 0 : 1;
	return { coverIdentity: row.cover[index], legalImmunity: row.immunity[index] };
}

/** The bonus picks an organization gives, as the items a member holds (p394). */
export const MEMBER_PICKS = Object.freeze(["coverIdentity", "legalImmunity"]);

/**
 * How a member's granted pick items must change to match its organization
 * (p394): a pick at a Power Rating the table now gives is made, one whose
 * table Power Rating changed is set to the new one, and one from another
 * organization, a pick no longer given, or a second copy goes. A pick keeps
 * whatever play has done to its Power Rating until the table's own changes.
 * @param {{id: string, organization: string, pick: string, rating: number}[]} held The granted items.
 * @param {string|null} organization The member's organization id, or null for none.
 * @param {{coverIdentity: number, legalImmunity: number}|null} picks What it gives now.
 * @returns {{create: {pick: string, rating: number}[], update: {id: string, rating: number}[], remove: string[]}}
 */
export function pickChanges(held, organization, picks) {
	const changes = { create: [], update: [], remove: [] };
	const kept = new Set();
	for (const item of held ?? []) {
		const rating = organization && picks ? picks[item.pick] ?? 0 : 0;
		if (item.organization !== organization || !rating || kept.has(item.pick)) {
			changes.remove.push(item.id);
			continue;
		}
		kept.add(item.pick);
		if (item.rating !== rating) changes.update.push({ id: item.id, rating });
	}
	if (organization && picks) {
		for (const pick of MEMBER_PICKS) if (picks[pick] && !kept.has(pick)) changes.create.push({ pick, rating: picks[pick] });
	}
	return changes;
}

/**
 * @param {Record<string, number>} tools Each gear category's highest Caliber.
 * @returns {number} Caliber raises the Tools distribution uses (p396).
 */
export const toolsSpent = (tools) => Object.values(tools ?? {}).reduce((sum, caliber) => sum + Math.max(0, caliber - BASE_TOOL_CALIBER), 0);

/**
 * Once the Tools Rating is distributed it can't be changed (p396). A new
 * point of Tools may still raise a category, but a Caliber once given stays.
 * @param {Record<string, number>} tools The Calibers asked for.
 * @param {Record<string, number>|null} fixed The Calibers distributed so far, or null when unlocked.
 * @returns {Record<string, number>} The Calibers held to at least what's fixed.
 */
export function holdTools(tools, fixed) {
	if (!fixed) return { ...tools };
	return Object.fromEntries(Object.entries(tools ?? {}).map(([letter, caliber]) => [letter, Math.max(caliber, fixed[letter] ?? BASE_TOOL_CALIBER)]));
}

/**
 * Whether the Tools Rating is all distributed, which fixes it (p396).
 * @param {Record<string, number>} tools
 * @param {number} rating The Tools Rating.
 * @returns {boolean}
 */
export const toolsDistributed = (tools, rating) => rating > 0 && toolsSpent(tools) >= RAISES_PER_TOOL * rating;

/**
 * The best Caliber a Faction member may have in a gear category (p221, p396).
 * @param {Record<string, number>|null} tools
 * @param {string} category A gear category letter.
 * @returns {number} MAX_TOOL_CALIBER when there's no organization.
 */
export function toolLimit(tools, category) {
	if (!tools) return MAX_TOOL_CALIBER;
	return Math.min(MAX_TOOL_CALIBER, Math.max(BASE_TOOL_CALIBER, tools[category] ?? BASE_TOOL_CALIBER));
}

/**
 * The bonus a member's action dice get boosting a check the organization's
 * turning points support (p392). It's a morale bonus, so two turning points
 * on the same check don't stack.
 * @param {{key: string, check?: string}[]} turningPoints
 * @param {string} skill
 * @param {string|null} check
 * @returns {number} Per action die result.
 */
export function turningPointBonus(turningPoints, skill, check) {
	if (!check) return 0;
	const key = `${skill}.${check}`;
	return (turningPoints ?? []).some((point) => (TURNING_POINTS[point.key] ?? point.check) === key) ? TURNING_POINT_BONUS : 0;
}

/**
 * The operational Sites that help a Request check in a gear category (p396).
 * @param {{key: string, operational?: boolean}[]} sites
 * @param {string} category A gear category letter.
 * @returns {object[]} The Sites that count.
 */
export function requestSites(sites, category) {
	return (sites ?? []).filter((site) => site.operational !== false && (SITES[site.key] ?? []).includes(category));
}

/**
 * The action dice the leaders may grant one member this session (p391).
 * @param {{key: string}[]} goals
 * @param {number} rating The Goals Rating.
 * @returns {number}
 */
export const goalDice = (goals, rating) => DICE_PER_GOAL * Math.min((goals ?? []).length, rating);

/**
 * @typedef {{goal: string, count: number}} GoalDice  Dice a member holds from one of its organization's goals.
 */

/**
 * The goal dice a grant gives the chosen member (p391): 2 for each goal the
 * Goals Rating covers, kept by goal, since each goal's dice may only be
 * spent on what it supports.
 * @param {{key: string}[]} goals
 * @param {number} rating The Goals Rating.
 * @returns {GoalDice[]}
 */
export function goalDiceGrant(goals, rating) {
	const granted = [];
	for (const { key } of (goals ?? []).slice(0, rating)) {
		const entry = granted.find((other) => other.goal === key);
		if (entry) entry.count += DICE_PER_GOAL;
		else granted.push({ goal: key, count: DICE_PER_GOAL });
	}
	return granted;
}

/**
 * Whether a goal's dice may pay for something (p391, Table 6.18).
 * @param {string} goal A key of GOALS.
 * @param {object} spend
 * @param {"boost"|"threat"|"defense"|"event"} spend.use A boost to a check, activating a threat
 *   as a critical success, a Defense boost, or prompting an event.
 * @param {string|null} [spend.skill] The check's skill; null for an attack, save or Initiative check.
 * @param {string|null} [spend.check]
 * @param {boolean} [spend.opposed=false] Whether it's an opposed skill check.
 * @returns {boolean}
 */
export function goalServes(goal, { use, skill = null, check = null, opposed = false }) {
	const row = GOALS[goal];
	if (!row) return false;
	switch (use) {
		case "boost":
			if (!skill) return false;
			if (row.use === "opposed") return opposed;
			return row.use === "check" && row.checks.some((key) => key === skill || key === `${skill}.${check}`);
		case "threat":
			return row.use === "critical";
		case "defense":
			return row.use === "defense";
		case "event":
			return row.use === "event";
		default:
			return false;
	}
}

/**
 * Take goal dice from one goal's stack.
 * @param {GoalDice[]} held
 * @param {string} goal
 * @param {number} count
 * @returns {GoalDice[]|null} What's left, or null if that goal hasn't that many.
 */
export function takeGoalDice(held, goal, count) {
	const entry = (held ?? []).find((other) => other.goal === goal);
	if (!Number.isInteger(count) || count < 0 || !entry || entry.count < count) return null;
	return held.map((other) => (other === entry ? { ...other, count: other.count - count } : { ...other }))
		.filter((other) => other.count > 0);
}

/**
 * Give goal dice back to one goal's stack, as when a card refuses a boost.
 * @param {GoalDice[]} held
 * @param {string} goal
 * @param {number} count
 * @returns {GoalDice[]}
 */
export function returnGoalDice(held, goal, count) {
	const list = (held ?? []).map((other) => ({ ...other }));
	if (count <= 0) return list;
	const entry = list.find((other) => other.goal === goal);
	if (entry) entry.count += count;
	else list.push({ goal, count });
	return list;
}

/**
 * An Economy check to found or expand an organization (Table 2.39, p152).
 * @param {object} input
 * @param {Record<string, number>|null} input.ratings The organization's Ratings, or null to found one.
 * @param {number} [input.investment=0] The extra investment, a key of EXPANSION_INVESTMENTS.
 * @returns {{dc: number, modifier: number, error: number, cost: number}}
 */
export function expansionCheck({ ratings, investment = 0 }) {
	const extra = Object.hasOwn(EXPANSION_INVESTMENTS, investment) ? Number(investment) : 0;
	const value = ratings ? marketValue(ratings) : 0;
	const { dc, error } = ratings ? EXPANSION_BRACKETS.find((bracket) => value <= bracket.upTo) : FOUNDING_CHECK;
	return { dc, modifier: EXPANSION_INVESTMENTS[extra], error, cost: EXPANSION_COST + extra };
}

/**
 * Raise one Rating by 1, as a successful Economy check does (p152).
 * @param {Record<string, number>} ratings
 * @param {string} key
 * @returns {Record<string, number>|null} Null if it's already at 10.
 */
export function raiseRating(ratings, key) {
	if (!RATINGS.includes(key) || (ratings[key] ?? 0) >= RATING_MAX) return null;
	return { ...ratings, [key]: (ratings[key] ?? 0) + 1 };
}

/** Seconds in a day of game time. */
/**
 * How often the GC is asked to grow the Agency (p397; M143): one Rating by 1 every three to six months of game time,
 * asked at the shorter, three months of 30 days.
 */
export const GROWTH_DAYS = 90;

/**
 * Whether an organization the players belong to is due to grow (p397; M143): three months of game time since it last
 * grew, or since the clock first saw it. A clock turned back before then isn't time passed.
 * @param {number|null|undefined} grownAt World time, in seconds, it last grew (or was first seen); null for never.
 * @param {number} now World time, in seconds.
 * @returns {boolean}
 */
export function growthDue(grownAt, now) {
	if (!Number.isFinite(grownAt) || !Number.isFinite(now)) return false;
	return now - grownAt >= GROWTH_DAYS * TIME_UNITS.day;
}

/**
 * The Ratings the GC may raise as the Agency grows (p397): any below 10.
 * @param {Record<string, number>} ratings
 * @returns {string[]}
 */
export const growableRatings = (ratings) => RATINGS.filter((key) => raiseRating(ratings ?? {}, key));

/**
 * Raise different Ratings by 1 each, as a successful (1) or critically
 * successful (2) Economy check does (p152). No Rating goes up by 2.
 * @param {Record<string, number>} ratings
 * @param {string[]} keys
 * @returns {Record<string, number>|null} Null if a key repeats, isn't a Rating, or is at 10 already.
 */
export function raiseRatings(ratings, keys) {
	if (new Set(keys).size !== keys.length) return null;
	let next = { ...ratings };
	for (const key of keys) {
		next = raiseRating(next, key);
		if (!next) return null;
	}
	return next;
}

/**
 * @param {Record<string, number>} ratings
 * @returns {string[]} The Ratings tied for highest, which a critical failure may cost (p152).
 */
export function highestRatings(ratings) {
	const top = Math.max(...RATINGS.map((key) => ratings?.[key] ?? 0));
	return top > 0 ? RATINGS.filter((key) => (ratings?.[key] ?? 0) === top) : [];
}

/** A threat's cost-cutting never spends less than this (p152). */
export const THREAT_MINIMUM_SPEND = 50000;

/**
 * What an Economy check's result does (p152). A threat spends half the
 * investment (rounded down, at least $50,000); a critical success overrides
 * the threat and raises two different Ratings. Failure gets half the money
 * back, an error a quarter (rounded down); a critical failure loses it all
 * and costs the highest Rating 1. Founding an organization sets every Rating
 * to 1 instead of raising one, and a critical failure then has no Rating to
 * cost.
 * @param {object} input
 * @param {boolean} input.success
 * @param {boolean} [input.threat=false]   A threat not activated as a critical.
 * @param {boolean} [input.critical=false]
 * @param {boolean} [input.error=false]    An error not activated as a critical failure.
 * @param {boolean} [input.criticalFailure=false]
 * @param {number} input.cost               The money put into the check.
 * @param {boolean} [input.founding=false]
 * @returns {{result: string, found: boolean, raises: number, lower: boolean, spent: number, recovered: number}}
 */
export function economyOutcome({ success, threat = false, critical = false, error = false, criticalFailure = false, cost, founding = false }) {
	const outcome = (result, { raises = 0, lower = false, recovered = 0, spent = cost - recovered } = {}) => ({
		result,
		found: Boolean(success) && founding,
		raises,
		lower: lower && !founding,
		spent,
		recovered: cost - spent
	});
	if (success && critical) return outcome("critical", { raises: 2 });
	if (success && threat) return outcome("threat", { raises: founding ? 0 : 1, spent: Math.max(THREAT_MINIMUM_SPEND, Math.floor(cost / 2)) });
	if (success) return outcome("success", { raises: founding ? 0 : 1 });
	if (criticalFailure) return outcome("criticalFailure", { lower: true });
	if (error) return outcome("error", { recovered: Math.floor(cost / 4) });
	return outcome("failure", { recovered: Math.floor(cost / 2) });
}

/**
 * Spin off a subsidiary (p152): the parent loses 2 from every Rating, and
 * the new organization starts at 1 in each.
 * @param {Record<string, number>} ratings The parent's.
 * @returns {{parent: Record<string, number>, child: Record<string, number>}|null} Null if any Rating is under 5.
 */
export function spinOff(ratings) {
	if (RATINGS.some((key) => (ratings?.[key] ?? 0) < SPIN_OFF_MINIMUM)) return null;
	return {
		parent: Object.fromEntries(RATINGS.map((key) => [key, ratings[key] - SPIN_OFF_COST])),
		child: Object.fromEntries(RATINGS.map((key) => [key, FOUNDING_RATING]))
	};
}

/**
 * @typedef {object} OrganizationInput  What the GC records about an organization.
 * @property {Record<string, number>} ratings
 * @property {{key: string, means?: string}[]} goals
 * @property {{key: string, check?: string, details?: string}[]} turningPoints
 * @property {Record<string, string>} image   Each facet's awareness level.
 * @property {{key: string, name?: string, operational?: boolean}[]} sites
 * @property {Record<string, number>} tools   Each gear category's highest Caliber.
 */

/**
 * Everything the organization's sheet shows, and what doesn't add up: more
 * goals, turning points or Sites than the Ratings allow, Image or Tools
 * spent past their Rating, a goal or turning point chosen twice, and a
 * Triumphant turning point with no check (p391–396).
 * @param {OrganizationInput} input
 */
export function deriveOrganization({ ratings, goals = [], turningPoints = [], image = {}, sites = [], tools = {} }) {
	const warnings = [];
	const warning = (key, data = {}) => warnings.push({ key, data });
	const repeated = (keys) => keys.filter((key, index) => keys.indexOf(key) !== index);

	if (goals.length > ratings.goals) warning("spycraft.organization.warnings.goals", { count: goals.length, rating: ratings.goals });
	if (repeated(goals.map((goal) => goal.key)).length) warning("spycraft.organization.warnings.goalTwice");
	if (turningPoints.length > ratings.history) {
		warning("spycraft.organization.warnings.history", { count: turningPoints.length, rating: ratings.history });
	}
	if (repeated(turningPoints.filter((point) => point.key !== "triumphant").map((point) => point.key)).length) {
		warning("spycraft.organization.warnings.turningPointTwice");
	}
	if (turningPoints.some((point) => point.key === "triumphant" && !point.check)) warning("spycraft.organization.warnings.triumphantCheck");
	const imageUsed = imageSpent(image);
	if (imageUsed > ratings.image) warning("spycraft.organization.warnings.image", { spent: imageUsed, rating: ratings.image });
	if (sites.length > ratings.sites) warning("spycraft.organization.warnings.sites", { count: sites.length, rating: ratings.sites });
	const toolsUsed = toolsSpent(tools);
	const toolsAllowed = RAISES_PER_TOOL * ratings.tools;
	if (toolsUsed > toolsAllowed) warning("spycraft.organization.warnings.tools", { spent: toolsUsed, allowed: toolsAllowed });

	const total = ratingsTotal(ratings);
	return {
		total,
		marketValue: marketValue(ratings),
		agencyPool: agencyPool(total),
		imageSpent: imageUsed,
		toolsSpent: toolsUsed,
		toolsAllowed,
		goalDice: goalDice(goals, ratings.goals),
		canSpinOff: spinOff(ratings) !== null,
		warnings
	};
}
