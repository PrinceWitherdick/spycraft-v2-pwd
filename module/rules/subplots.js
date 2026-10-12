/**
 * Subplots (p55–61): the sample kinds and what each one tracks, the Subplot's
 * own Threat Level, the GC's activation limits and dice, Crossroads Subplots
 * (Table 1.16, p56) and what the mission ledger reads from them. Pure
 * functions with no Foundry dependency; page numbers are PDF page indexes
 * (printed page + 2).
 */

import { CROSSROADS_ORDER, CROSSROADS_TITLES } from "./mission.js";

/** A Complex Task Subplot takes 3–7 Challenges, set by the GC (p56, p59). */
export const CHALLENGES = Object.freeze({ min: 3, max: 7 });

/** Compulsion and Fear end after 10 successful Will saves (p57). */
export const SAVES_TO_COMPLETE = 10;

/**
 * The sample Subplots (p56–61), and "custom" for one the player and GC make
 * up (p56, p61). Each says how it progresses:
 * - `challenges`: a Complex Task, with the check each Challenge rolls and its
 *   DC as the Threat Level plus `dc` (null when the GC sets it);
 * - `saves`: Will saves against 10 + the Threat Level, 10 to complete; the GC
 *   doesn't activate it, meeting its focus does (`encounter`);
 * - `debt`, `standing`: money owed, and Reputation or Net Worth to win back;
 * - `climax`: scenes each active mission, until the GC's plan or a 1d20
 *   roll brings the finale;
 * - `nemesis`: the nemesis' Tier climbs with the missions it's been active;
 * - `conflict`: a seduction Dramatic Conflict, a round each active mission;
 * - nothing: the GC plays it out.
 */
export const SUBPLOT_KINDS = Object.freeze({
	amnesia: { page: 56, progress: "challenges", check: { skill: "resolve", check: "", attribute: "wis", dc: 15 } },
	compulsion: { page: 56, progress: "saves", encounter: true },
	debt: { page: 57, progress: "debt" },
	discredited: { page: 57, progress: "standing" },
	fear: { page: 57, progress: "saves", encounter: true },
	fiat: { page: 57 },
	impendingDoom: { page: 57, progress: "climax", surprise: true },
	liaison: { page: 59, progress: "challenges", check: { skill: "networking", check: "mediation", dc: null } },
	longTermMission: { page: 59, progress: "climax" },
	mistakenIdentity: { page: 59, progress: "challenges", check: { skill: "impress", check: "persuasion", dc: 15 } },
	mystery: { page: 60 },
	nemesis: { page: 60, progress: "nemesis", surprise: true },
	personalMission: { page: 60, progress: "climax" },
	romance: { page: 60, progress: "conflict" },
	wanted: { page: 61 },
	custom: {}
});

/** Before a mission the GC may raise an active Subplot's Threat Level by up to 2, for 1 more die each (p55). */
export const MAX_RAISE = 2;

/** The GC activates at most 1 Subplot per character and 3 per mission, for 1 die each (p55). */
export const ACTIVATION_LIMITS = Object.freeze({ character: 1, mission: 3 });

/** An Impending Doom's finale raises its Threat Level by 1 (p58). */
export const FINALE_RAISE = 1;

/** A Will save against a Compulsion or Fear is DC 10 + the Threat Level (p56–57). */
export const SAVE_DC = 10;

/** Debt (p57): career level × $50,000 owed, 2d4 stress a scene, and 2 Tier II thugs the GC may add to with up to 4 dice. */
export const DEBT = Object.freeze({ perLevel: 50000, stress: "2d4", thugs: 2, tier: 2, maxThugs: 5, maxTier: 4, maxDice: 4 });

/** Discredited (p57): at least 10 Reputation or $500,000 of Net Worth lost, Net Worth in $50,000 steps. */
export const DISCREDITED = Object.freeze({ reputation: 10, netWorth: 500000, step: 50000 });

/** A nemesis from the sample NPCs starts at Tier III and rises 1 Tier per 3 missions active, to Tier V (p60). */
export const NEMESIS = Object.freeze({ tier: 3, every: 3, maxTier: 5 });

/**
 * A Subplot's Threat Level this mission (p55–58): the mission's, plus the
 * GC's raise (up to 2), a Crossroads Subplot's increase (Table 1.16) and an
 * Impending Doom's finale.
 * @param {object} input
 * @param {number} input.threatLevel The mission's.
 * @param {number} [input.raise=0]
 * @param {string} [input.crossroads=""] The Title a Crossroads Subplot earns.
 * @param {boolean} [input.finale=false]
 * @returns {number}
 */
export function subplotThreatLevel({ threatLevel, raise = 0, crossroads = "", finale = false }) {
	const crossroadsRaise = CROSSROADS_TITLES[crossroads]?.threat ?? 0;
	return threatLevel + Math.min(MAX_RAISE, Math.max(0, raise)) + crossroadsRaise + (finale ? FINALE_RAISE : 0);
}

/**
 * The GC's dice for activating a Subplot (p55): 1, and 1 per level raised.
 * @param {number} [raise=0]
 * @returns {number}
 */
export const activationDice = (raise = 0) => 1 + Math.min(MAX_RAISE, Math.max(0, raise));

/**
 * Whether the active Subplots break the GC's limits (p55).
 * @param {Record<string, number>} activeByCharacter Active Subplots per character.
 * @returns {{characters: string[], mission: boolean, total: number}} Those over 1, and whether the team is over 3.
 */
export function activationCheck(activeByCharacter) {
	const entries = Object.entries(activeByCharacter);
	const total = entries.reduce((sum, [, count]) => sum + count, 0);
	return {
		characters: entries.filter(([, count]) => count > ACTIVATION_LIMITS.character).map(([id]) => id),
		mission: total > ACTIVATION_LIMITS.mission,
		total
	};
}

/**
 * The Surprise Chase and Combat dice an Impending Doom's ongoing threat or a
 * nemesis' guest appearance gives the GC (p57, p60): 1, plus 1 per mission
 * it's been active since the first.
 * @param {number} missionsActive Including this one.
 * @returns {number}
 */
export const surpriseDice = (missionsActive) => Math.max(1, missionsActive);

/**
 * Whether a 1d20 at the start of an active mission makes it the climax
 * (p58): a roll of twice the missions it's been active, or less. The book's
 * example has a second appearance end on 1–4.
 * @param {number} roll
 * @param {number} missionsActive Including this one.
 * @returns {boolean}
 */
export const climaxReached = (roll, missionsActive) => roll <= 2 * missionsActive;

/**
 * A nemesis drawn from the sample NPCs (p60).
 * @param {number} missionsActive
 * @returns {number} Its Tier, 3 to 5.
 */
export const nemesisTier = (missionsActive) => Math.min(NEMESIS.maxTier, NEMESIS.tier + Math.floor(Math.max(0, missionsActive) / NEMESIS.every));

/**
 * @param {number} careerLevel
 * @returns {number} What a Debt Subplot's character owes (p57).
 */
export const debtOwed = (careerLevel) => Math.max(0, careerLevel) * DEBT.perLevel;

/**
 * A Challenge or save DC for a Subplot kind, at its Threat Level (p56–59).
 * @param {string} kind
 * @param {number} threatLevel The Subplot's.
 * @returns {number|null} Null when the GC sets it.
 */
export function subplotDc(kind, threatLevel) {
	const def = SUBPLOT_KINDS[kind] ?? {};
	if (def.progress === "saves") return SAVE_DC + threatLevel;
	const dc = def.check?.dc;
	return dc == null ? null : dc + threatLevel;
}

/**
 * How far a Subplot has come, for the sheet (p56–61).
 * @param {object} subplot
 * @param {string} subplot.kind
 * @param {number} [subplot.progress=0]   Challenges or saves won.
 * @param {number} [subplot.challenges=0] The Complex Task's length.
 * @param {number} [subplot.target=0]     A Discredited Subplot's Reputation or Net Worth to win back.
 * @param {object} [context]
 * @param {number} [context.careerLevel=0]
 * @param {number} [context.standing=0]   The agent's Reputation or Net Worth now.
 * @returns {{done: number|null, need: number|null, met: boolean}}
 */
export function subplotProgress({ kind, progress = 0, challenges = 0, target = 0 }, { careerLevel = 0, standing = 0 } = {}) {
	switch (SUBPLOT_KINDS[kind]?.progress) {
		case "challenges": {
			const need = Math.min(CHALLENGES.max, Math.max(CHALLENGES.min, challenges || CHALLENGES.min));
			return { done: progress, need, met: progress >= need };
		}
		case "saves": return { done: progress, need: SAVES_TO_COMPLETE, met: progress >= SAVES_TO_COMPLETE };
		case "debt": return { done: null, need: debtOwed(careerLevel), met: false };
		case "standing": return { done: standing, need: target, met: standing >= target };
		default: return { done: null, need: null, met: false };
	}
}

/**
 * Whether a character may take a Crossroads Subplot for a Title (Table 1.16,
 * p55–56): the minimum Career Level, enough standard Subplots completed, and
 * every lower Title already held.
 * @param {string} title
 * @param {object} input
 * @param {number} input.careerLevel
 * @param {number} input.completed Subplots completed so far.
 * @param {string} [input.held=""] The highest Title held.
 * @returns {{allowed: boolean, level: boolean, completed: boolean, order: boolean}}
 */
export function crossroadsAllowed(title, { careerLevel, completed, held = "" }) {
	const row = CROSSROADS_TITLES[title];
	if (!row) return { allowed: false, level: false, completed: false, order: false };
	const level = careerLevel >= row.level;
	const enough = completed >= row.subplots;
	const order = CROSSROADS_ORDER.indexOf(held) + 1 >= CROSSROADS_ORDER.indexOf(title);
	return { allowed: level && enough && order, level, completed: enough, order };
}

/**
 * Where a character stands on each Crossroads Title (Table 1.16, p55–56),
 * lowest first: "earned" below the Title held; the Title held is "held", or
 * "unearned" without its Career Level or Subplots (a Title set by hand); the
 * next is "ready" once they may take it; the rest are "locked".
 * @param {object} input
 * @param {number} input.careerLevel
 * @param {number} input.completed Subplots completed so far.
 * @param {string} [input.held=""] The highest Title held.
 * @returns {{title: string, status: string, allowed: boolean, level: boolean, completed: boolean, order: boolean}[]}
 */
export function crossroadsStanding({ careerLevel, completed, held = "" }) {
	const heldIndex = CROSSROADS_ORDER.indexOf(held);
	return CROSSROADS_ORDER.map((title, index) => {
		const check = crossroadsAllowed(title, { careerLevel, completed, held });
		let status = "locked";
		if (index === heldIndex) status = check.level && check.completed ? "held" : "unearned";
		else if (index < heldIndex) status = "earned";
		else if (check.allowed) status = "ready";
		return { title, status, ...check };
	});
}

/**
 * A Subplot item's data from a Dossier row of before Subplots were items.
 * The ledger counted every open row as active, so a moved one stays active
 * until the next payout.
 * @param {{name?: string, completed?: boolean, awarded?: boolean}} row
 * @returns {{name: string, system: object}}
 */
export function legacySubplot(row = {}) {
	return {
		name: String(row.name ?? "").trim(),
		system: { kind: "custom", active: !row.completed, completed: Boolean(row.completed), awarded: Boolean(row.awarded) }
	};
}

/**
 * What the mission ledger reads from one Subplot (subplotCounts in
 * module/rules/mission.js): whether it's named, active this mission,
 * completed, failed (ended without XP) and paid, and how many levels its
 * Threat Level stands above the mission's.
 * @param {object} subplot
 * @returns {{name: string, active: boolean, completed: boolean, failed: boolean, awarded: boolean, raise: number}}
 */
export function ledgerEntry(subplot) {
	return {
		name: subplot.name ?? "",
		active: subplot.active !== false,
		completed: Boolean(subplot.completed),
		failed: Boolean(subplot.failed),
		awarded: Boolean(subplot.awarded),
		raise: subplotThreatLevel({ threatLevel: 0, raise: subplot.raise ?? 0, crossroads: subplot.crossroads ?? "", finale: Boolean(subplot.finale) })
	};
}
