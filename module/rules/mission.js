/**
 * Mission design and rewards (p425–442): objectives, complications, the
 * mission bundle, the base XP reward and each character's share of it,
 * Reputation and Net Worth, exposure, and Crossroads Titles. Pure functions
 * with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { THREAT_LEVEL_ADJUSTMENT, awardedDiceXp } from "./action-dice.js";
import { attackKind } from "./combat.js";
import { bundleXpCost, restrictedName } from "./gear.js";
import { bundleXpInput, normalizeBundle } from "./intel-phase.js";
import { normalizeLocation } from "./locator.js";
import { deviceNumbers } from "./security.js";
import { wholeNumber } from "./modifiers.js";

/** XP per objective grade (Table 7.6, p433). */
export const OBJECTIVE_XP_PER_GRADE = 25;

/** Objective grades run 1 to 5 (p433). */
export const OBJECTIVE_GRADES = Object.freeze([1, 2, 3, 4, 5]);

/**
 * An objective's grade as entered, held to 1–5.
 * @param {unknown} grade
 * @returns {number}
 */
export const objectiveGrade = (grade) => wholeNumber(grade, { min: OBJECTIVE_GRADES[0], max: OBJECTIVE_GRADES.at(-1) });

/** Table 7.6's objective types (p433–435). */
export const OBJECTIVE_TYPES = Object.freeze([
	"crucialSkillCheck", "aidAdvise", "acquire", "capture", "confirm", "contain", "defend", "destroy", "distract", "evade",
	"infiltrate", "investigate", "neutralize", "observe", "recruit", "repair", "rescue", "sting", "test", "transport"
]);

/** The base XP a scene should stay under (p440, p442). */
export const SCENE_XP_LIMIT = 750;

/** The base XP an average scene produces (p442). */
export const SCENE_XP_AVERAGE = 500;

/** Secondary objectives shouldn't be more than this share of the objectives' XP (p432). */
export const SECONDARY_SHARE_LIMIT = 0.2;

/**
 * Scripted critical objectives and dramatic scenes (p437): the first of each
 * is free; each one after adds its XP; scripting none takes 50 off.
 */
export const SCRIPTED = Object.freeze({
	criticalObjectives: { each: 25, none: -50 },
	dramaticScenes: { each: 100, none: -50 }
});

/**
 * @param {"criticalObjectives"|"dramaticScenes"} kind
 * @param {number} count
 * @returns {number}
 */
export function scriptedXp(kind, count) {
	const rule = SCRIPTED[kind];
	const n = wholeNumber(count);
	return n === 0 ? rule.none : rule.each * (n - 1);
}

/** A time limit that gets in the way adds 50 (p441). */
export const TIME_LIMIT_XP = 50;

/**
 * Table 7.8: Gear Restrictions (p439). Only the direst missions should have more than one.
 */
export const GEAR_RESTRICTIONS = Object.freeze({
	onePickPlayer: 25,
	onePickGc: 50,
	twoPicksPlayer: 75,
	twoPicksGc: 100,
	threePicksPlayer: 125,
	threePicksGc: 150,
	weapons: 75,
	gadgets: 75
});

/** How many specific weapons or Mechanisms a restricted-options mission allows (Table 7.8). */
export const RESTRICTED_OPTIONS = 12;

/**
 * What each Table 7.8 restriction takes (p439): so many picks from every
 * agent, chosen by the player or the GC, or every weapon or gadget pick
 * limited to the GC's list of 12.
 */
export const RESTRICTION_EFFECTS = Object.freeze({
	onePickPlayer: { picks: 1, by: "player" },
	onePickGc: { picks: 1, by: "gc" },
	twoPicksPlayer: { picks: 2, by: "player" },
	twoPicksGc: { picks: 2, by: "gc" },
	threePicksPlayer: { picks: 3, by: "player" },
	threePicksGc: { picks: 3, by: "gc" },
	weapons: { options: "weapons" },
	gadgets: { options: "gadgets" }
});

/**
 * The mission's gear restrictions as an agent's picks read them (p439): picks
 * the player chooses where to lose, picks the GC has named a category for
 * (a GC's pick still unnamed comes off the total until it is), and the names
 * of the only weapons and Mechanisms allowed, or null when either isn't
 * restricted. An ignored restriction still holds; only its XP is halved.
 * @param {{key: string, categories?: string[], options?: string[]}[]} restrictions The ledger's rows.
 * @returns {{picks: number, categories: Record<string, number>, weapons: string[]|null, gadgets: string[]|null}}
 */
export function gearRestrictionEffects(restrictions) {
	const result = { picks: 0, categories: {}, weapons: null, gadgets: null };
	for (const entry of restrictions ?? []) {
		const effect = RESTRICTION_EFFECTS[entry.key];
		if (!effect) continue;
		if (effect.options) {
			const names = (entry.options ?? []).map(restrictedName).filter(Boolean);
			result[effect.options] = [...new Set([...(result[effect.options] ?? []), ...names])].slice(0, RESTRICTED_OPTIONS);
			continue;
		}
		const named = effect.by === "gc" ? (entry.categories ?? []).filter(Boolean).slice(0, effect.picks) : [];
		for (const key of named) result.categories[key] = (result.categories[key] ?? 0) + 1;
		result.picks += effect.picks - named.length;
	}
	return result;
}

/**
 * Exposure objectives (Table 7.7, p438–439): what each adds to the base XP,
 * and its infractions with their Reputation and Net Worth penalties. Honor
 * code and cooperation are recommended for every mission. The critical
 * objectives group is priced by SCRIPTED instead; its infractions are the
 * failed critical objectives by grade. The book prints −3/−$100,000 for Grade
 * III, which breaks the $50,000-a-point pattern of the rest; it's read as
 * −$150,000.
 */
export const EXPOSURE = Object.freeze({
	honorCode: {
		xp: 0,
		recommended: true,
		honor: true,
		infractions: {
			theft: [2, 100000],
			allowHarm: [4, 200000],
			harm: [6, 300000],
			allowBrutality: [8, 400000],
			kill: [10, 500000],
			brutality: [10, 500000]
		}
	},
	incidents: {
		xp: 25,
		infractions: {
			isolated: [1, 50000],
			localized: [2, 100000],
			citywide: [4, 200000],
			national: [6, 300000],
			international: [8, 400000]
		}
	},
	noise: {
		xp: 50,
		infractions: {
			noticed10: [1, 50000],
			noticed100: [2, 100000],
			noticed500: [3, 150000],
			noticed1000: [4, 200000],
			noticedMore: [6, 300000],
			recordedCivilian: [2, 100000],
			recordedLocalNews: [4, 200000],
			recordedNationalNews: [6, 300000],
			drawSmall: [1, 50000],
			drawMedium: [2, 100000],
			drawLarge: [4, 200000],
			attackOneHanded: [0, 0],
			attackTwoHandedOrRanged: [4, 200000],
			attackExplosive: [8, 400000],
			breakVehicle: [4, 200000],
			breakBuilding: [8, 400000]
		}
	},
	critical: {
		xp: null,
		infractions: {
			failedGrade1: [1, 50000],
			failedGrade2: [2, 100000],
			failedGrade3: [3, 150000],
			failedGrade4: [4, 200000],
			failedGrade5: [5, 250000]
		}
	},
	cooperation: {
		xp: 0,
		recommended: true,
		infractions: {
			betrayTeammate: [2, 100000],
			attackTeammate: [4, 200000],
			refuseAssignment: [5, 250000],
			betrayNetwork: [10, 500000],
			attackNetwork: [15, 750000]
		}
	},
	anonymity: {
		xp: 25,
		infractions: {
			identified10: [2, 100000],
			identified100: [4, 200000],
			identified500: [6, 300000],
			identified1000: [8, 400000],
			identifiedMore: [10, 500000],
			identifiedOperative: [12, 600000],
			identifiedOrganization: [15, 750000],
			linkedSuspicious: [4, 200000],
			linkedCriminal: [8, 400000],
			teammateIdentified: [2, 100000],
			teammateSuspicious: [4, 200000],
			teammateCriminal: [6, 300000],
			networkIdentified: [5, 250000],
			networkSuspicious: [10, 500000],
			networkCriminal: [15, 750000],
			prototypeLost: [5, 250000],
			minorEvidence: [2, 100000],
			moderateEvidence: [4, 200000],
			majorEvidence: [8, 400000],
			jailedMinor: [10, 500000],
			jailedFelony: [15, 750000]
		}
	}
});

/** The exposure objectives a GC chooses from; critical objectives are counted from the objectives themselves. */
export const EXPOSURE_OBJECTIVES = Object.freeze(Object.keys(EXPOSURE).filter((key) => key !== "critical"));

/**
 * An infraction's penalty (p437): the table's, changed for honor code
 * breaches by corrupt (half, rounded down) or virtuous (double), then halved
 * (rounded up) when it was committed to stop an infraction at least as bad.
 * @param {string} group A key of EXPOSURE.
 * @param {string} key
 * @param {object} [options]
 * @param {number} [options.honorExposure=1] From campaignEffects.
 * @param {boolean} [options.preventing=false]
 * @param {number} [options.money=1] Historical money's multiplier on Net Worth (Table 7.4, p409), from campaignEffects.
 * @param {boolean} [options.halved=false] The agent suffers half of each, rounded up (Shadow Cabinet, p77).
 * @returns {{reputation: number, netWorth: number}|null} Both as losses (positive numbers).
 */
export function exposurePenalty(group, key, { honorExposure = 1, preventing = false, money = 1, halved = false } = {}) {
	const row = EXPOSURE[group]?.infractions[key];
	if (!row) return null;
	const half = (value) => Math.ceil(value / 2);
	const scale = (value) => {
		let result = value;
		if (EXPOSURE[group].honor && honorExposure !== 1) result = honorExposure < 1 ? Math.floor(result * honorExposure) : result * honorExposure;
		if (preventing) result = half(result);
		return halved ? half(result) : result;
	};
	return { reputation: scale(row[0]), netWorth: Math.round(scale(row[1]) * money) };
}

/** The proficiencies of tactical weapons (p298), which the noise objective counts with explosives. */
const TACTICAL_PROFICIENCIES = Object.freeze(["tactical", "guided", "indirectFire", "explosives"]);

/**
 * The noise infraction drawing a weapon in public is (Table 7.7): Small or
 * smaller, Medium, or Large or bigger.
 * @param {string} size A Size letter (module/rules/gear-codes.js).
 * @param {string[]} order The Size letters from smallest to biggest.
 * @returns {"drawSmall"|"drawMedium"|"drawLarge"}
 */
export function drawInfraction(size, order) {
	const index = order.indexOf(size || "M");
	const medium = order.indexOf("M");
	if (index < 0 || index === medium) return "drawMedium";
	return index < medium ? "drawSmall" : "drawLarge";
}

/**
 * The noise infraction attacking within the public's sight or hearing is
 * (Table 7.7): a 1-handed melee weapon (no penalty); a 2-handed melee weapon
 * or any ranged one; an explosive or tactical weapon.
 * @param {{category?: string, proficiency?: string, hands?: number}} weapon Null for an unarmed attack.
 * @returns {"attackOneHanded"|"attackTwoHandedOrRanged"|"attackExplosive"}
 */
export function attackInfraction(weapon) {
	if (!weapon) return "attackOneHanded";
	if (weapon.category === "explosive" || TACTICAL_PROFICIENCIES.includes(weapon.proficiency)) return "attackExplosive";
	if (["unarmed", "melee"].includes(attackKind(weapon.category)) && (weapon.hands ?? 1) < 2) return "attackOneHanded";
	return "attackTwoHandedOrRanged";
}

/**
 * Whether the ledger has the objective an infraction breaks (Table 7.7): one
 * the GC chose, or for a failed critical objective, any critical objective.
 * @param {{exposure: string[], objectives: {critical?: boolean}[]}} ledger
 * @param {string} group
 * @returns {boolean}
 */
export const exposureInPlay = (ledger, group) => (group === "critical"
	? (ledger.objectives ?? []).some((objective) => objective.critical)
	: (ledger.exposure ?? []).includes(group));

/**
 * The infraction failing a critical objective is, by its grade (Table 7.7).
 * @param {number} grade
 * @returns {string}
 */
export const failedObjectiveInfraction = (grade) => `failedGrade${objectiveGrade(grade)}`;

/**
 * A complication the characters ignored or found a way around counts half,
 * rounded up (p437). Only rewards are halved; a cut stays whole.
 * @param {number} xp
 * @param {boolean} ignored
 * @returns {number}
 */
export const complicationXp = (xp, ignored) => (ignored && xp > 0 ? Math.ceil(xp / 2) : xp);

/**
 * @typedef {object} MissionInput
 * @property {{xp: number, scene?: number}[]} [npcs]   Each NPC type once, at its mission XP (p443).
 * @property {{type?: string, grade: number, scene?: number, critical?: boolean, secondary?: boolean}[]} [objectives]
 * @property {number} [dramaticScenes=1]  Dramatic scenes scripted (p437).
 * @property {string[]} [exposure]        EXPOSURE_OBJECTIVES chosen.
 * @property {{key: string, ignored?: boolean}[]} [gearRestrictions]
 * @property {{key: string, pr: number, dice?: number, scene?: number, ignored?: boolean}[]} [security]
 * @property {{scene?: number, ignored?: boolean}|null} [timeLimit]
 * @property {number} [qualitiesXp=0]     Scripted campaign qualities, the season's included (p407).
 * @property {{calibers: number[], commonItems: number}} [bundle]
 * @property {number} [scenes=3]
 */

/**
 * A mission's base XP reward (p428, p433–442), part by part, with the scenes
 * that go over the 750 guideline.
 * @param {MissionInput} input
 */
export function missionXp(input) {
	const scenes = Math.max(1, Math.trunc(input.scenes) || 3);
	const byScene = new Map();
	const addToScene = (scene, xp) => {
		const key = Math.trunc(scene) || 0;
		if (key > 0) byScene.set(key, (byScene.get(key) ?? 0) + xp);
	};

	let npcs = 0;
	for (const npc of input.npcs ?? []) {
		const xp = wholeNumber(npc.xp);
		npcs += xp;
		addToScene(npc.scene, xp);
	}

	let objectives = 0;
	let secondary = 0;
	let critical = 0;
	for (const objective of input.objectives ?? []) {
		const xp = objectiveGrade(objective.grade) * OBJECTIVE_XP_PER_GRADE;
		objectives += xp;
		if (objective.secondary) secondary += xp;
		if (objective.critical) critical++;
		addToScene(objective.scene, xp);
	}

	const security = (input.security ?? []).reduce((sum, entry) => {
		const device = deviceNumbers(entry.key, entry.pr, { dice: entry.dice });
		const xp = complicationXp(device?.xp ?? 0, entry.ignored);
		addToScene(entry.scene, xp);
		return sum + xp;
	}, 0);
	const timeLimit = input.timeLimit ? complicationXp(TIME_LIMIT_XP, input.timeLimit.ignored) : 0;
	if (input.timeLimit) addToScene(input.timeLimit.scene, timeLimit);
	const gear = (input.gearRestrictions ?? []).reduce((sum, entry) => sum + complicationXp(GEAR_RESTRICTIONS[entry.key] ?? 0, entry.ignored), 0);
	const exposure = [...new Set(input.exposure ?? [])].reduce((sum, key) => sum + (EXPOSURE[key]?.xp ?? 0), 0);
	const complications = {
		criticalObjectives: scriptedXp("criticalObjectives", critical),
		dramaticScenes: scriptedXp("dramaticScenes", input.dramaticScenes ?? 1),
		exposure,
		gear,
		security,
		timeLimit,
		qualities: input.qualitiesXp ?? 0
	};
	const complicationTotal = Object.values(complications).reduce((sum, value) => sum + value, 0);
	const bundle = -bundleXpCost(input.bundle?.calibers ?? [], input.bundle?.commonItems ?? 0);

	const total = Math.max(0, npcs + objectives + complicationTotal + bundle);
	const overScenes = [...byScene].filter(([, xp]) => xp > SCENE_XP_LIMIT).map(([scene, xp]) => ({ scene, xp })).sort((a, b) => a.scene - b.scene);
	return {
		npcs,
		objectives,
		complications,
		complicationTotal,
		bundle,
		total,
		scenes: Object.fromEntries([...byScene].sort(([a], [b]) => a - b)),
		criticalObjectives: critical,
		warnings: {
			overScenes,
			// The average the book balances around: no more than 750 a scene overall.
			overAverage: total > SCENE_XP_LIMIT * scenes,
			secondary: objectives > 0 && secondary / objectives > SECONDARY_SHARE_LIMIT,
			gearRestrictions: (input.gearRestrictions ?? []).length > 1
		}
	};
}

/**
 * How the mission's XP is handed out (p442): split among the antagonists and
 * objectives, each share paid once it's met (the book's recommendation); each
 * antagonist's and objective's own XP as it's defeated or met; or the whole
 * reward at the end. In every case it's paid when the mission ends.
 */
export const XP_DISTRIBUTIONS = Object.freeze(["split", "defeated", "lump"]);

/**
 * Each antagonist's and objective's share of the whole base reward (p442):
 * the share the GC set, or else in proportion to its own XP. Shares left to
 * the proportion take whatever the set ones leave, largest remainders first,
 * so the shares always add up to the reward.
 * @param {number} total The mission's base XP reward.
 * @param {{xp: number, share?: number|null}[]} entries NPCs and objectives, in order.
 * @returns {number[]}
 */
export function xpShares(total, entries) {
	const set = entries.map((entry) => (Number.isFinite(entry.share) ? Math.max(0, Math.trunc(entry.share)) : null));
	const left = Math.max(0, total - set.reduce((sum, share) => sum + (share ?? 0), 0));
	const open = entries.map((entry, index) => (set[index] == null ? Math.max(0, entry.xp) : 0));
	const weight = open.reduce((sum, xp) => sum + xp, 0);
	const openCount = set.filter((share) => share == null).length;
	const exact = set.map((share, index) => {
		if (share != null) return share;
		return weight > 0 ? (left * open[index]) / weight : openCount ? left / openCount : 0;
	});
	const shares = exact.map(Math.floor);
	let remainder = set.some((share) => share == null) ? left - shares.reduce((sum, share, index) => sum + (set[index] == null ? share : 0), 0) : 0;
	const order = exact.map((value, index) => ({ index, fraction: value - Math.floor(value) }))
		.filter(({ index }) => set[index] == null)
		.sort((a, b) => b.fraction - a.fraction || a.index - b.index);
	for (const { index } of order) {
		if (remainder <= 0) break;
		shares[index]++;
		remainder--;
	}
	return shares;
}

/**
 * The base reward actually earned under the ledger's distribution (p442).
 * @param {ReturnType<typeof missionXp>} xp
 * @param {object} ledger
 * @param {"split"|"defeated"|"lump"} [ledger.distribution="lump"]
 * @param {{xp: number, share?: number|null, done?: boolean}[]} ledger.npcs  Each type's mission XP.
 * @param {{grade: number, share?: number|null, done?: boolean}[]} ledger.objectives
 * @returns {{earned: number, shares: {npcs: number[], objectives: number[]}}} The shares each NPC and objective carries.
 */
export function distributedXp(xp, { distribution = "lump", npcs = [], objectives = [] }) {
	const npcXp = npcs.map((npc) => wholeNumber(npc.xp));
	const objectiveXp = objectives.map((objective) => objectiveGrade(objective.grade) * OBJECTIVE_XP_PER_GRADE);
	if (distribution === "split") {
		const all = [...npcs.map((npc, index) => ({ xp: npcXp[index], share: npc.share })),
			...objectives.map((objective, index) => ({ xp: objectiveXp[index], share: objective.share }))];
		const shares = xpShares(xp.total, all);
		const done = [...npcs, ...objectives].map((entry) => Boolean(entry.done));
		return {
			earned: shares.reduce((sum, share, index) => sum + (done[index] ? share : 0), 0),
			shares: { npcs: shares.slice(0, npcs.length), objectives: shares.slice(npcs.length) }
		};
	}
	if (distribution === "defeated") {
		// Complications and the bundle count as they stand; antagonists and objectives only once beaten or met.
		const beaten = npcXp.reduce((sum, value, index) => sum + (npcs[index].done ? value : 0), 0)
			+ objectiveXp.reduce((sum, value, index) => sum + (objectives[index].done ? value : 0), 0);
		return { earned: Math.max(0, beaten + xp.complicationTotal + xp.bundle), shares: { npcs: npcXp, objectives: objectiveXp } };
	}
	return { earned: xp.total, shares: { npcs: npcXp, objectives: objectiveXp } };
}

/**
 * Table 1.16: Crossroads Titles (p56). Each is earned in order; the XP and
 * dice benefits of a later one replace an earlier one's in the same column.
 */
export const CROSSROADS_TITLES = Object.freeze({
	seasoned: { level: 2, subplots: 2, threat: 2, xp: 0, dice: 1 },
	weathered: { level: 7, subplots: 4, threat: 3, xp: 0.05, dice: 0 },
	hardened: { level: 13, subplots: 8, threat: 4, xp: 0, dice: 2 },
	crafty: { level: 19, subplots: 16, threat: 5, xp: 0.1, dice: 0 }
});

/** The titles in the order they're earned. */
export const CROSSROADS_ORDER = Object.freeze(Object.keys(CROSSROADS_TITLES));

/**
 * What a character's highest Crossroads Title gives them (p56): a share of
 * extra XP each mission and bonus action dice each session.
 * @param {string} title "" for none.
 * @returns {{xp: number, dice: number}}
 */
export function crossroadsBenefits(title) {
	const reached = CROSSROADS_ORDER.slice(0, CROSSROADS_ORDER.indexOf(title) + 1);
	const best = (column) => reached.reduce((value, key) => (CROSSROADS_TITLES[key][column] || value), 0);
	return { xp: best("xp"), dice: best("dice") };
}

/** XP per Threat Level for an active Subplot, and for one completed this mission (p55). */
export const SUBPLOT_XP = Object.freeze({ active: 25, completed: 100 });

/**
 * The Subplots a mission's XP counts for one agent (p55), from the agent's own
 * list: those named and still open are active, and those completed whose XP
 * hasn't been paid yet were completed this mission. One the GC left inactive
 * this mission earns nothing, nor does one that ended in failure (p55–61).
 * `raised` adds up how many levels each counted Subplot's own Threat Level
 * stands above the mission's (ledgerEntry in module/rules/subplots.js), since
 * its XP is at its own level. A number the GC typed into the ledger stands
 * instead, for a Subplot that wasn't in play, at the mission's level.
 * @param {{name?: string, completed?: boolean, awarded?: boolean, active?: boolean, failed?: boolean, raise?: number}[]} subplots
 * @param {{active?: number|null, completed?: number|null}} [typed]
 * @returns {{active: number, completed: number, raised: {active: number, completed: number}}}
 */
export function subplotCounts(subplots, typed = {}) {
	const list = (subplots ?? []).filter((subplot) => subplot.active !== false && !subplot.failed);
	const active = list.filter((subplot) => subplot.name && !subplot.completed);
	const completed = list.filter((subplot) => subplot.completed && !subplot.awarded);
	const raised = (entries) => entries.reduce((sum, subplot) => sum + Math.max(0, subplot.raise ?? 0), 0);
	return {
		active: typed.active ?? active.length,
		completed: typed.completed ?? completed.length,
		raised: { active: typed.active == null ? raised(active) : 0, completed: typed.completed == null ? raised(completed) : 0 }
	};
}

/**
 * What a character's mission XP is multiplied by: the lower of their Career Level and the Threat Level (p425, p442).
 * A Level 0 character is read as multiplying by 1, so they can reach Level 1 at all.
 * @param {number} careerLevel
 * @param {number} threatLevel
 * @returns {number}
 */
export const xpMultiplier = (careerLevel, threatLevel) => Math.max(1, Math.min(careerLevel, threatLevel));

/**
 * One character's XP for a mission (p55, p99, p442): the base reward plus 25
 * per die the GC awarded them (at most 25 × Career Level), times the lower of
 * Career Level and Threat Level; then a Triumph's bonus and a Crossroads
 * Title's, added together and rounded up; then Subplot XP, at the mission's
 * Threat Level.
 * @param {object} input
 * @param {number} input.base          The mission's base XP reward.
 * @param {number} input.careerLevel
 * @param {number} input.threatLevel
 * @param {number} [input.awardedDice=0]
 * @param {boolean} [input.triumph=false] Someone on the team scored a Triumph this mission.
 * @param {number} [input.triumphXp=0.1]  A Triumph's bonus (common spectacle makes it 5%).
 * @param {number} [input.crossroads=0]   From crossroadsBenefits.
 * @param {{active?: number, completed?: number, raised?: {active?: number, completed?: number}}} [input.subplots] From subplotCounts.
 * @param {number} [input.adjustment=0]   Anything else the GC adds or takes off at the end.
 */
export function characterXp({
	base, careerLevel, threatLevel, awardedDice = 0, triumph = false, triumphXp = 0.1, crossroads = 0, subplots = {}, adjustment = 0
}) {
	const dice = awardedDiceXp(awardedDice, careerLevel);
	const multiplier = xpMultiplier(careerLevel, threatLevel);
	const multiplied = Math.max(0, base + dice) * multiplier;
	const share = (triumph ? triumphXp : 0) + crossroads;
	const bonus = Math.ceil(multiplied * share);
	// Each Subplot pays at its own Threat Level when that's higher than the mission's (p55).
	const levels = (key) => threatLevel * Math.max(0, subplots[key] ?? 0) + Math.max(0, subplots.raised?.[key] ?? 0);
	const subplotXp = SUBPLOT_XP.active * levels("active") + SUBPLOT_XP.completed * levels("completed");
	return {
		dice,
		multiplier,
		multiplied,
		bonus,
		subplots: subplotXp,
		adjustment,
		total: Math.max(0, multiplied + bonus + subplotXp + adjustment)
	};
}

/** Table 7.10: Reputation and Net Worth rewards by Caliber I–V (p442). */
export const CALIBER_REWARDS = Object.freeze({
	reputation: [0, 2, 5, 10, 15, 20],
	netWorth: [0, 100000, 250000, 500000, 750000, 1000000]
});

/** Table 7.5 (p425): each point the Threat Level is moved from the team's default. */
export const THREAT_SHIFT_REWARD = Object.freeze({ reputation: 1, netWorth: 50000 });

/**
 * A reward with historical money's multiplier (Table 7.4, p409), which only Net Worth feels.
 * @param {"reputation"|"netWorth"} key
 * @param {number} value
 * @param {number} money
 * @returns {number}
 */
const scaledReward = (key, value, money) => (key === "netWorth" ? Math.round(value * money) : value);

/**
 * A cost or gain in whichever of Reputation or Net Worth an agent keeps, Net Worth scaled by the campaign's money
 * (Table 7.4, p409).
 * @param {"reputation"|"netWorth"} key
 * @param {{reputation: number, netWorth: number}} amounts
 * @param {number} [money=1] The campaign's money multiplier; anything that isn't a number counts as 1.
 * @returns {number}
 */
export const standingValue = (key, amounts, money = 1) => scaledReward(key, amounts[key], Number(money) || 1);

/**
 * Table 7.5's change to a mission's Reputation or Net Worth reward (p425).
 * @param {"reputation"|"netWorth"} key
 * @param {number} threatShift The mission's Threat Level less the team's default; held to −2…+2.
 * @param {number} [money=1] Historical money's multiplier on Net Worth (Table 7.4, p409).
 * @returns {number}
 */
export const threatShiftReward = (key, threatShift, money = 1) => scaledReward(
	key, wholeNumber(threatShift, { min: -THREAT_LEVEL_ADJUSTMENT, max: THREAT_LEVEL_ADJUSTMENT }) * THREAT_SHIFT_REWARD[key], money
);

/** A Profession/Accomplishment check's effect on the reward (p148). */
export const ACCOMPLISHMENT = Object.freeze({
	none: { reputation: 0, netWorth: 0 },
	success: { reputation: 1, netWorth: 50000 },
	threat: { reputation: 2, netWorth: 100000 },
	critical: { reputation: 4, netWorth: 200000 },
	error: { reputation: -2, netWorth: -100000 }
});

/** The Accomplishment check's DC: 15 + twice the Threat Level (p148). */
export const accomplishmentDc = (threatLevel) => 15 + 2 * threatLevel;

/**
 * Pushing Your Luck (p148): before an Accomplishment check, the threat range may rise by up to the Charisma bonus (at
 * least 1), and the error range rises as much.
 * @param {number} chaMod
 * @returns {number} The most it may rise.
 */
export const pushLimit = (chaMod) => Math.max(1, Math.trunc(chaMod) || 0);

/**
 * The ledger's Accomplishment entry a settled check's tier gives (p148; M116): a failure earns nothing, and an error,
 * activated or not, costs the error's penalty (its critical failure adds nothing more).
 * @param {string|null} tier
 * @returns {keyof typeof ACCOMPLISHMENT|null} Null while the check is unsettled.
 */
export function accomplishmentOf(tier) {
	const keys = { criticalSuccess: "critical", threat: "threat", success: "success", failure: "none", error: "error", criticalFailure: "error" };
	return keys[tier] ?? null;
}

/**
 * When a character makes the Accomplishment check (p148; M116): a freelancer at the mission's start, to negotiate the
 * contract, and anyone else at its end. The Intel Phase stands for the start.
 * @param {string} allegiance
 * @returns {"start"|"end"}
 */
export const accomplishmentWhen = (allegiance) => (allegiance === "freelance" ? "start" : "end");
/**
 * Which standing a character's rewards and penalties go to: a freelancer's Net Worth, anyone else's Reputation (p441–442).
 * @param {string} allegiance
 * @returns {"reputation"|"netWorth"}
 */
export const standingKey = (allegiance) => (allegiance === "freelance" ? "netWorth" : "reputation");

/**
 * A character's Reputation or Net Worth reward for a mission (p425, p441–442, p148).
 * @param {object} input
 * @param {"faction"|"freelance"} input.allegiance
 * @param {number} input.caliber
 * @param {number} [input.threatShift=0] The mission's Threat Level less the team's default (−2 to +2).
 * @param {string} [input.accomplishment="none"] A key of ACCOMPLISHMENT.
 * @param {number} [input.money=1] Historical money's multiplier on Net Worth (Table 7.4, p409), from campaignEffects.
 * @param {number} [input.career=0] Career Agent's extra rewards (module/rules/gear-feats.js missionFeatures, p210).
 * @param {boolean} [input.withheld=false] A critical objective failed, so the Caliber's base reward isn't paid (p441,
 *   p437; M125). The page names only the base, so the Threat Level shift, the Accomplishment check and Career Agent
 *   still pay, and exposure is charged as ever.
 * @returns {{key: "reputation"|"netWorth", base: number, shift: number, accomplishment: number, career: number, total: number,
 *   withheld: boolean}}
 */
export function standingReward({ allegiance, caliber, threatShift = 0, accomplishment = "none", money = 1, career = 0, withheld = false }) {
	const key = standingKey(allegiance);
	const scale = (value) => scaledReward(key, value, money);
	const base = withheld ? 0 : CALIBER_REWARDS[key][wholeNumber(caliber, { min: 1, max: 5 })];
	const shift = threatShiftReward(key, threatShift);
	const check = (ACCOMPLISHMENT[accomplishment] ?? ACCOMPLISHMENT.none)[key];
	const extra = wholeNumber(career) * CAREER_REWARD[key];
	return {
		key, base: scale(base), shift: scale(shift), accomplishment: scale(check), career: scale(extra), total: scale(base + shift + check + extra),
		withheld: Boolean(withheld)
	};
}

/**
 * Whether the mission's base reward is withheld (p441): an objective marked critical failed.
 * @param {{critical?: boolean, failed?: boolean}[]} objectives
 * @returns {boolean}
 */
export const rewardWithheld = (objectives = []) => objectives.some((objective) => objective.critical === true && objective.failed === true);

/** Career Agent's extra reward at each mission's end: +1 Reputation or +$50,000 Net Worth (p210). */
export const CAREER_REWARD = Object.freeze({ reputation: 1, netWorth: 50000 });

/**
 * @typedef {object} Ledger What the mission ledger stores in its world setting.
 * @property {string} name
 * @property {number} scenes
 * @property {number} dramaticScenes
 * @property {{id: string, uuid: string, name: string, xp: number, scene: number}[]} npcs
 * @property {{id: string, type: string, grade: number, scene: number, critical: boolean, secondary: boolean, label: string, briefed?: boolean}[]} objectives
 *   `briefed`: the GC has told the team of it, so the Intel Phase window shows it to the players.
 * @property {string[]} exposure
 * @property {{id: string, key: string, ignored: boolean, categories?: string[], options?: string[]}[]} gearRestrictions
 *   Table 7.8's; a GC's-choice row names the category of each pick it takes, a restricted-options row the weapons or
 *   Mechanisms allowed.
 * @property {{id: string, key: string, pr: number, dice: number, scene: number, ignored: boolean}[]} security
 * @property {{scene: number, ignored: boolean}|null} timeLimit
 * @property {{key: string, scripted: boolean}[]} qualities Scripted into the mission (XP counts), or added in play (p400).
 * @property {import("./intel-phase.js").Bundle} bundle The mission bundle the GC offers in the Intel Phase (p219, p431).
 * @property {boolean} triumph Someone on the team scored a Triumph this mission (p99).
 * @property {"split"|"defeated"|"lump"} distribution How the XP is handed out (p442); NPCs and objectives carry
 *   `done` (defeated or met) and, when split, a `share` the GC may set.
 * @property {Record<string, {accomplishment: string, active: number, completed: number, adjustment: number}>} agents
 * @property {import("./intel-phase.js").SumUp|null} sumUp The Field Analyst's extra Intel Phase (p73), while it lasts.
 * @property {number|null} fieldSince The world's scene count when the mission's Intel Phase first ended: its first
 *   scene in the field. Null until then.
 * @property {import("./locator.js").MissionLocation|null} location Where the mission is, for the globe the GC shows
 *   the team in the Intel Phase (module/actions/locator.js). Null until the GC sets one.
 * @property {string} plot The GC's plot (p428), in their own words.
 * @property {string} motivation What draws the team in (p430).
 * @property {{id: string, name: string, dramatic: boolean, notes: string}[]} sceneList The scenes as scripted (p432);
 *   one ticked dramatic starts dramatic, free, when play reaches it.
 * @property {{id: string, event: string, when: string, note: string}[]} reserveEvents Events held back (p432).
 * @property {boolean} intelPhase Whether the mission is still in its Intel Phase (p219, p400): from New Mission until
 *   the GC ends it or the first scene ends. Some rules apply only then: adding qualities for dice, Under Review, Subplot
 *   activations and raises, gear and cakewalk picks.
 */

/**
 * The objectives the team has been told of: the mission's briefing names what they're sent to do (p425–426), and the GC
 * keeps the rest to spring on them. The Intel Phase window shows these to the players.
 * @param {Ledger} ledger
 * @returns {Ledger["objectives"]}
 */
export const briefedObjectives = (ledger) => (ledger?.objectives ?? []).filter((objective) => objective.briefed === true);

/** @returns {Ledger} A new mission, with the exposure objectives the book recommends for every one (p439). */
export function emptyMission() {
	return {
		name: "",
		scenes: 3,
		dramaticScenes: 1,
		npcs: [],
		objectives: [],
		exposure: EXPOSURE_OBJECTIVES.filter((key) => EXPOSURE[key].recommended),
		gearRestrictions: [],
		security: [],
		timeLimit: null,
		qualities: [],
		bundle: { items: [], status: "draft", votes: {} },
		triumph: false,
		distribution: "lump",
		agents: {},
		fieldSince: null,
		sumUp: null,
		location: null,
		intelPhase: false,
		// The Mission Design worksheet's own fields (p428–432, p494; M125): the GC's words, never sample text.
		plot: "",
		motivation: "",
		sceneList: [],
		reserveEvents: []
	};
}

/** When a reserve event comes in (p432): at a set time, when something triggers it, or whenever it's needed. */
export const RESERVE_TIMINGS = Object.freeze(["time", "trigger", "needed"]);

/**
 * A scene list entry as stored, with anything missing filled in (p432; M125).
 * @param {object} entry
 * @returns {{id: string, name: string, dramatic: boolean, notes: string}}
 */
export const sceneEntry = (entry = {}) => ({
	id: String(entry.id ?? ""), name: String(entry.name ?? ""), dramatic: entry.dramatic === true, notes: String(entry.notes ?? "")
});

/**
 * A reserve event as stored (p432; M125): which GC event, when it comes in, and the GC's note.
 * @param {object} entry
 * @returns {{id: string, event: string, when: string, note: string}}
 */
export const reserveEntry = (entry = {}) => ({
	id: String(entry.id ?? ""), event: String(entry.event ?? ""),
	when: RESERVE_TIMINGS.includes(entry.when) ? entry.when : "needed", note: String(entry.note ?? "")
});

/**
 * Whether the mission's scene so numbered is scripted dramatic in the ledger's scene list (p426, p432; M125), so it
 * starts dramatic for free when play reaches it.
 * @param {{sceneList?: object[]}} ledger
 * @param {number|null} scene The mission's scene, from 1 (missionScene).
 * @returns {boolean}
 */
export function scriptedDramatic(ledger, scene) {
	if (!Number.isInteger(scene) || scene < 1) return false;
	return ledger?.sceneList?.[scene - 1]?.dramatic === true;
}

/**
 * Table 7.6's crucial skill check objectives (p433): by grade, the standard check's DC and the Complex Task's
 * Challenges and DC (each before the Threat Level), the opposed check's skill bonus against the team's best ("half":
 * up to half of it; "best": over half, up to it; "upTo": up to it; "over": more than it), and the Dramatic Conflict's Lead, whose
 * opponent's bonus is up to the team's best or more than it.
 */
export const CRUCIAL_CHECKS = Object.freeze({
	1: { check: 10, task: null, opposed: "half", conflict: null },
	2: { check: 15, task: null, opposed: "best", conflict: null },
	3: { check: 20, task: { min: 2, max: 4, dc: 10 }, opposed: "over", conflict: null },
	4: { check: 25, task: { min: 5, max: 7, dc: 15 }, opposed: null, conflict: { min: 2, max: 6, opposed: "upTo" } },
	5: { check: null, task: { min: 8, max: 10, dc: 20 }, opposed: null, conflict: { min: 7, max: 10, opposed: "over" } }
});

/**
 * A crucial skill check objective's numbers at a Threat Level (Table 7.6, p433).
 * @param {number} grade 1–5.
 * @param {number} threatLevel
 * @returns {{grade: number, check: number|null, task: {min: number, max: number, dc: number}|null, opposed: string|null,
 *   conflict: {min: number, max: number, opposed: string}|null}}
 */
export function crucialCheck(grade, threatLevel) {
	const held = objectiveGrade(grade);
	const row = CRUCIAL_CHECKS[held];
	const tl = wholeNumber(threatLevel);
	return {
		grade: held,
		check: row.check === null ? null : row.check + tl,
		task: row.task ? { ...row.task, dc: row.task.dc + tl } : null,
		opposed: row.opposed,
		conflict: row.conflict ? { ...row.conflict } : null
	};
}

/**
 * Which of the mission's scenes is being played: 1 for the first in the field, and so on. Null during the Intel Phase
 * of a mission that hasn't left it yet.
 * @param {object} input
 * @param {number|null} input.fieldSince The world's scene count when the mission's Intel Phase first ended.
 * @param {number} input.sceneNow The world's scene count now.
 * @returns {number|null}
 */
export function missionScene({ fieldSince, sceneNow }) {
	if (!Number.isFinite(fieldSince) || fieldSince === null) return null;
	return Math.max(1, Math.trunc(sceneNow) - Math.trunc(fieldSince) + 1);
}

/**
 * Whether the mission looks to be in its last scene: the GC may raise its Caliber during any scene but that one
 * (p400). The ledger's count of scenes is the GC's plan, and missions run long or short, so this is for a warning the
 * GC may overrule, not a bar.
 * @param {object} input
 * @param {number} input.scenes The scenes the ledger plans.
 * @param {number|null} input.fieldSince
 * @param {number} input.sceneNow
 * @returns {boolean}
 */
export function inLastScene({ scenes, fieldSince, sceneNow }) {
	const scene = missionScene({ fieldSince, sceneNow });
	return scene !== null && scene >= wholeNumber(scenes, { min: 1 });
}

/**
 * A stored ledger with anything missing filled in, as settings saved by an
 * older version may lack fields.
 * @param {object} stored
 * @returns {Ledger}
 */
export function normalizeMission(stored) {
	const base = emptyMission();
	const value = stored && typeof stored === "object" ? stored : {};
	const list = (key) => (Array.isArray(value[key]) ? value[key] : base[key]);
	return {
		...base,
		...value,
		npcs: list("npcs"),
		objectives: list("objectives"),
		exposure: list("exposure"),
		gearRestrictions: list("gearRestrictions"),
		security: list("security"),
		qualities: list("qualities"),
		bundle: normalizeBundle(value.bundle),
		distribution: XP_DISTRIBUTIONS.includes(value.distribution) ? value.distribution : base.distribution,
		agents: value.agents && typeof value.agents === "object" ? value.agents : {},
		sumUp: value.sumUp && typeof value.sumUp === "object" && value.sumUp.by
			? { by: String(value.sumUp.by), held: wholeNumber(value.sumUp.held) } : null,
		location: normalizeLocation(value.location),
		// A ledger saved before the worksheet's fields (M125) has none of them.
		plot: typeof value.plot === "string" ? value.plot : base.plot,
		motivation: typeof value.motivation === "string" ? value.motivation : base.motivation,
		sceneList: list("sceneList").map(sceneEntry),
		reserveEvents: list("reserveEvents").map(reserveEntry),
		// A ledger saved before the Intel Phase was tracked, or none at all, counts as in it, so nothing it gates is
		// locked until the GC or the first scene's end closes it.
		intelPhase: "intelPhase" in value ? value.intelPhase === true : true
	};
}

/**
 * The ledger as missionXp reads it.
 * @param {Ledger} ledger
 * @param {object} [options]
 * @param {number} [options.qualitiesXp=0] The scripted qualities' XP, the season's included.
 * @param {boolean} [options.projected=false] Count a bundle not yet accepted, to show what it would cost.
 * @returns {MissionInput}
 */
export function ledgerInput(ledger, { qualitiesXp = 0, projected = false } = {}) {
	return {
		scenes: ledger.scenes,
		npcs: ledger.npcs,
		objectives: ledger.objectives,
		dramaticScenes: ledger.dramaticScenes,
		exposure: ledger.exposure,
		gearRestrictions: ledger.gearRestrictions,
		security: ledger.security,
		timeLimit: ledger.timeLimit,
		qualitiesXp,
		bundle: bundleXpInput(ledger.bundle, { projected })
	};
}

/** Below this a character is targeted for liquidation (p442). */
export const LIQUIDATION = Object.freeze({ reputation: -20, netWorth: -1000000 });

/**
 * Where a character stands with their Faction or network (p442): burned below
 * 0, targeted for liquidation below −20 or −$1,000,000.
 * @param {number} value Reputation or Net Worth.
 * @param {"reputation"|"netWorth"} key
 * @param {number} [money=1] The campaign's multiplier on Net Worth amounts, which the liquidation line moves with (p442).
 * @returns {"good"|"burned"|"targeted"}
 */
export function standing(value, key, money = 1) {
	if (value < (key === "netWorth" ? LIQUIDATION.netWorth * money : LIQUIDATION[key])) return "targeted";
	if (value < 0) return "burned";
	return "good";
}

/** The standings from best to worst (p442). */
export const STANDINGS = Object.freeze(["good", "burned", "targeted"]);

/**
 * Whether a character's standing fell (p442): from good to burned or targeted,
 * or from burned to targeted.
 * @param {string} was The standing before.
 * @param {string} now The standing after.
 * @returns {boolean}
 */
export const standingWorsened = (was, now) => STANDINGS.includes(was) && STANDINGS.indexOf(now) > STANDINGS.indexOf(was);

/**
 * The chance a Marked for Death event comes for a character targeted for
 * liquidation at the start of a mission (p442): 1d20 of 4 + 1 per consecutive
 * mission targeted, this one included, or less.
 * @param {number} missions Consecutive missions targeted, at least 1.
 * @returns {number} The highest d20 roll that brings the event.
 */
export const liquidationTarget = (missions) => 4 + Math.max(1, Math.trunc(missions) || 1);
