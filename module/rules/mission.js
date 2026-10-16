/**
 * Mission design and rewards (p425–442): objectives, complications, the
 * mission bundle, the base XP reward and each character's share of it,
 * Reputation and Net Worth, exposure, and Crossroads Titles. Pure functions
 * with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { awardedDiceXp } from "./action-dice.js";
import { attackKind } from "./combat.js";
import { bundleXpCost, restrictedName } from "./gear.js";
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
 * @returns {{reputation: number, netWorth: number}|null} Both as losses (positive numbers).
 */
export function exposurePenalty(group, key, { honorExposure = 1, preventing = false, money = 1 } = {}) {
	const row = EXPOSURE[group]?.infractions[key];
	if (!row) return null;
	const scale = (value) => {
		let result = value;
		if (EXPOSURE[group].honor && honorExposure !== 1) result = honorExposure < 1 ? Math.floor(result * honorExposure) : result * honorExposure;
		return preventing ? Math.ceil(result / 2) : result;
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
 * Table 7.9: Security Options (p440–441). Each device's Detect DC, Disable DC
 * and, for locks, Open DC is 10 + PR × the listed multiplier (null for a
 * sensor found automatically); its XP is PR × `xp`. A lock's Damage save is
 * +PR × `save`; a sensor's Awareness bonus +PR × `awareness`. Traps' other
 * columns vary too much to be worth the GC's while here.
 */
export const SECURITY_DEVICES = Object.freeze({
	locks: {
		badgeReader: { save: 1, open: 2, xp: 2 },
		carDoorLock: { save: 2, open: 2, xp: 3 },
		combinationLock: { save: 2, open: 2, xp: 2 },
		deadBolt: { save: 3, open: 3, xp: 6 },
		doorHinge: { save: 2, open: 1, xp: 1 },
		keypadLock: { save: 1, open: 2, xp: 2 },
		printScanner: { save: 1, open: 3, xp: 4 },
		maglock: { save: 3, open: 3, xp: 7 },
		padlock: { save: 2, open: 1, xp: 1 },
		puzzleBox: { save: 2, open: 4, xp: 6 },
		retinalScanner: { save: 1, open: 5, xp: 8 },
		safeLock: { save: 4, open: 3, xp: 7 },
		signatureAnalyzer: { save: 1, open: 3, xp: 6 },
		tumblerLock: { save: 3, open: 2, xp: 3 },
		vaultLock: { save: 5, open: 5, xp: 10 },
		voicePrintScanner: { save: 1, open: 4, xp: 6 }
	},
	sensors: {
		chemicalSniffer: { awareness: null, detect: 3, disable: 3, xp: 8 },
		circuitWires: { awareness: null, detect: 2, disable: 4, xp: 8 },
		contactPlate: { awareness: null, detect: 2, disable: 2, xp: 4 },
		heatSensor: { awareness: null, detect: 4, disable: 3, xp: 10 },
		metalDetector: { awareness: null, detect: null, disable: 3, xp: 6 },
		motionSensor: { awareness: 2, detect: 4, disable: 3, xp: 8 },
		noiseSensor: { awareness: 3, detect: 4, disable: 3, xp: 8 },
		pressurePlate: { awareness: null, detect: 3, disable: 4, xp: 8 },
		tripwire: { awareness: null, detect: 2, disable: 2, xp: 4 },
		laserTripwire: { awareness: null, detect: 3, disable: 3, xp: 6 },
		vibrationSensor: { awareness: 4, detect: 4, disable: 3, xp: 8 },
		videoCamera: { awareness: 2, detect: 2, disable: 3, xp: 6 },
		xRayCheckpoint: { awareness: null, detect: null, disable: 3, xp: 6 }
	},
	traps: {
		acidJet: { detect: 4, disable: 2, xp: 10 },
		explosive: { detect: 3, disable: 3, xp: 8, perDie: true },
		handgun: { detect: 4, disable: 3, xp: 5 },
		rifle: { detect: 3, disable: 3, xp: 8 },
		tactical: { detect: 2, disable: 3, xp: 10 },
		bearTrap: { detect: 2, disable: 2, xp: 6 },
		cageTrap: { detect: 2, disable: 2, xp: 4 },
		crushingWall: { detect: 3, disable: 2, xp: 4 },
		spikedCrushingWall: { detect: 3, disable: 2, xp: 4 },
		electrifiedSurface: { detect: 3, disable: 3, xp: 4 },
		fireJet: { detect: 4, disable: 2, xp: 10 },
		floodingChamber: { detect: 2, disable: 2, xp: 4 },
		gasVent: { detect: 4, disable: 2, xp: 4 },
		buzzSaw: { detect: 3, disable: 3, xp: 6 },
		klaxon: { detect: 3, disable: 2, xp: 6 },
		laserMesh: { detect: 3, disable: 3, xp: 10 },
		laserTurret: { detect: 3, disable: 4, xp: 10 },
		netGun: { detect: 2, disable: 3, xp: 6 },
		pit: { detect: 3, disable: 3, xp: 4 },
		spikedPit: { detect: 3, disable: 3, xp: 4 },
		poisonDart: { detect: 3, disable: 2, xp: 6 },
		springBlade: { detect: 2, disable: 2, xp: 4 },
		springRam: { detect: 2, disable: 2, xp: 4 },
		steamJet: { detect: 4, disable: 2, xp: 6 },
		strobeFlash: { detect: 2, disable: 3, xp: 8 },
		ultrasonicSiren: { detect: 2, disable: 3, xp: 8 }
	}
});

/** The most an automated explosive's XP grows by its dice (Table 7.9 §§). */
export const EXPLOSIVE_DICE_LIMIT = 10;

/**
 * @param {string} key A device key in any SECURITY_DEVICES group.
 * @returns {{group: string, device: object}|null}
 */
export function findDevice(key) {
	for (const [group, devices] of Object.entries(SECURITY_DEVICES)) {
		if (Object.hasOwn(devices, key)) return { group, device: devices[key] };
	}
	return null;
}

/**
 * A security device's numbers at a Power Rating (Table 7.9).
 * @param {string} key
 * @param {number} pr
 * @param {object} [options]
 * @param {number} [options.dice=1] An automated explosive's damage dice, which multiply its XP (at most 10).
 * @returns {{group: string, xp: number, detect: number|null, disable: number|null, open?: number, save?: number, awareness?: number|null}|null}
 */
export function securityDevice(key, pr, { dice = 1 } = {}) {
	const found = findDevice(key);
	if (!found) return null;
	const { group, device } = found;
	const rating = Math.max(0, Math.trunc(pr) || 0);
	const dc = (multiplier) => (multiplier == null ? null : 10 + rating * multiplier);
	const perDie = device.perDie ? Math.min(EXPLOSIVE_DICE_LIMIT, Math.max(1, Math.trunc(dice) || 1)) : 1;
	const result = { group, xp: rating * device.xp * perDie, detect: dc(device.detect), disable: dc(device.disable) };
	if (group === "locks") {
		// A lock is found with its door, so its only DC to beat is opening it.
		Object.assign(result, { open: dc(device.open), save: rating * device.save, detect: null, disable: null });
	}
	if (group === "sensors") result.awareness = device.awareness == null ? null : rating * device.awareness;
	return result;
}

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
		const device = securityDevice(entry.key, entry.pr, { dice: entry.dice });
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
	// A Level 0 character is read as multiplying by 1, so they can reach Level 1 at all.
	const multiplier = Math.max(1, Math.min(careerLevel, threatLevel));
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
 * @returns {{key: "reputation"|"netWorth", base: number, shift: number, accomplishment: number, total: number}}
 */
export function standingReward({ allegiance, caliber, threatShift = 0, accomplishment = "none", money = 1 }) {
	const key = standingKey(allegiance);
	const scale = (value) => (key === "netWorth" ? Math.round(value * money) : value);
	const base = CALIBER_REWARDS[key][Math.min(5, Math.max(1, Math.trunc(caliber) || 1))];
	const shift = Math.max(-2, Math.min(2, Math.trunc(threatShift) || 0)) * THREAT_SHIFT_REWARD[key];
	const check = (ACCOMPLISHMENT[accomplishment] ?? ACCOMPLISHMENT.none)[key];
	return { key, base: scale(base), shift: scale(shift), accomplishment: scale(check), total: scale(base + shift + check) };
}

/**
 * @typedef {object} Ledger What the mission ledger stores in its world setting.
 * @property {string} name
 * @property {number} scenes
 * @property {number} dramaticScenes
 * @property {{id: string, uuid: string, name: string, xp: number, scene: number}[]} npcs
 * @property {{id: string, type: string, grade: number, scene: number, critical: boolean, secondary: boolean, label: string}[]} objectives
 * @property {string[]} exposure
 * @property {{id: string, key: string, ignored: boolean, categories?: string[], options?: string[]}[]} gearRestrictions
 *   Table 7.8's; a GC's-choice row names the category of each pick it takes, a restricted-options row the weapons or
 *   Mechanisms allowed.
 * @property {{id: string, key: string, pr: number, dice: number, scene: number, ignored: boolean}[]} security
 * @property {{scene: number, ignored: boolean}|null} timeLimit
 * @property {{key: string, scripted: boolean}[]} qualities Scripted into the mission (XP counts), or added in play (p400).
 * @property {{calibers: number[], commonItems: number}} bundle
 * @property {boolean} triumph Someone on the team scored a Triumph this mission (p99).
 * @property {"split"|"defeated"|"lump"} distribution How the XP is handed out (p442); NPCs and objectives carry
 *   `done` (defeated or met) and, when split, a `share` the GC may set.
 * @property {Record<string, {accomplishment: string, active: number, completed: number, adjustment: number}>} agents
 */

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
		bundle: { calibers: [], commonItems: 0 },
		triumph: false,
		distribution: "lump",
		agents: {}
	};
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
		bundle: { ...base.bundle, ...(value.bundle ?? {}) },
		distribution: XP_DISTRIBUTIONS.includes(value.distribution) ? value.distribution : base.distribution,
		agents: value.agents && typeof value.agents === "object" ? value.agents : {}
	};
}

/**
 * The ledger as missionXp reads it.
 * @param {Ledger} ledger
 * @param {object} [options]
 * @param {number} [options.qualitiesXp=0] The scripted qualities' XP, the season's included.
 * @returns {MissionInput}
 */
export function ledgerInput(ledger, { qualitiesXp = 0 } = {}) {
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
		bundle: ledger.bundle
	};
}

/** Below this a character is targeted for liquidation (p442). */
export const LIQUIDATION = Object.freeze({ reputation: -20, netWorth: -1000000 });

/**
 * Where a character stands with their Faction or network (p442): burned below
 * 0, targeted for liquidation below −20 or −$1,000,000.
 * @param {number} value Reputation or Net Worth.
 * @param {"reputation"|"netWorth"} key
 * @returns {"good"|"burned"|"targeted"}
 */
export function standing(value, key) {
	if (value < LIQUIDATION[key]) return "targeted";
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
