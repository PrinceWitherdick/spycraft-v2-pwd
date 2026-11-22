/**
 * Subplots (p55–61): the sample kinds and what each one tracks, the Subplot's
 * own Threat Level, the GC's activation limits and dice, Crossroads Subplots
 * (Table 1.16, p56) and what the mission ledger reads from them. Pure
 * functions with no Foundry dependency; page numbers are PDF page indexes
 * (printed page + 2).
 */

import { CROSSROADS_ORDER, CROSSROADS_TITLES } from "./mission.js";
import { TIME_UNITS } from "./time.js";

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
 * @param {number} [money=1] Historical money's multiplier (Table 7.4).
 * @returns {number} What a Debt Subplot's character owes (p57).
 */
export const debtOwed = (careerLevel, money = 1) => Math.round(Math.max(0, careerLevel) * DEBT.perLevel * money);

/**
 * The collectors a Debt sends to "check in" (p57): 2 Tier II thugs, 1 more
 * per die the GC spends (at most 5) or every thug 1 Tier higher per die (at
 * most Tier IV), with no more than 4 dice on both.
 * @param {object} [input]
 * @param {number} [input.moreThugs=0]  Dice on more thugs.
 * @param {number} [input.higherTier=0] Dice on a higher Tier.
 * @returns {{count: number, tier: number, dice: number, allowed: boolean}}
 */
export function debtCollectors({ moreThugs = 0, higherTier = 0 } = {}) {
	const whole = (value, most) => Math.min(most, Math.max(0, Math.trunc(Number(value)) || 0));
	const more = whole(moreThugs, DEBT.maxThugs - DEBT.thugs);
	const up = whole(higherTier, DEBT.maxTier - DEBT.tier);
	const dice = more + up;
	return { count: DEBT.thugs + more, tier: DEBT.tier + up, dice, allowed: dice <= DEBT.maxDice };
}

/**
 * Whether a Discredited Subplot's drop is one the book allows (p57): at
 * least 10 Reputation, or $500,000 of Net Worth in $50,000 steps (scaled by
 * historical money).
 * @param {"reputation"|"netWorth"} key
 * @param {number} amount
 * @param {number} [money=1]
 * @returns {{amount: number, min: number, step: number, valid: boolean}}
 */
export function discreditedDrop(key, amount, money = 1) {
	const value = Math.trunc(Number(amount)) || 0;
	if (key === "reputation") return { amount: value, min: DISCREDITED.reputation, step: 1, valid: value >= DISCREDITED.reputation };
	const step = Math.max(1, Math.round(DISCREDITED.step * money));
	const min = Math.max(step, Math.round(DISCREDITED.netWorth * money));
	return { amount: value, min, step, valid: value >= min && value % step === 0 };
}

/**
 * Compulsion and Fear's Will saves threaten and err as a skill check does
 * (p56–57), though saves otherwise can't (p349): the Subplot names their
 * critical successes and failures, so its own rule stands.
 */
export const SAVE_RANGES = Object.freeze({ threat: 20, error: 1 });

/**
 * What one Compulsion or Fear save counts for (p56–57): a success is 1 of the
 * 10 needed; a critical success is one too, and makes the character immune
 * until the mission ends, which stops any more saves.
 * @param {{success: boolean|null, critical?: boolean}} outcome
 * @returns {{counts: number, immune: boolean}}
 */
export function subplotSaveCount(outcome) {
	const success = outcome?.success === true;
	return { counts: success ? 1 : 0, immune: success && Boolean(outcome.critical) };
}

/**
 * What failing a Compulsion or Fear save does (p56–57). Fear frightens, or
 * terrifies on a critical failure. A Compulsion holds the character to its
 * focus for at least as many rounds as the save missed the DC by, or minutes
 * on a critical failure: they act only for it, and those actions take twice
 * as long.
 * @param {string} kind
 * @param {{margin: number, criticalFailure?: boolean}} failure The DC less the result.
 * @returns {{condition?: string, compelled?: {count: number, unit: "round"|"minute"}}}
 */
export function subplotSaveFailure(kind, { margin, criticalFailure = false }) {
	if (kind === "fear") return { condition: criticalFailure ? "terrified" : "frightened" };
	if (kind === "compulsion") return { compelled: { count: Math.max(1, Math.trunc(margin) || 0), unit: criticalFailure ? "minute" : "round" } };
	return {};
}

/**
 * The Subplots whose completion the mission's end checks for itself (p57): a
 * Debt paid from cash on hand, a Discredited character's standing won back.
 * @param {string} kind
 * @returns {boolean}
 */
export const completesAtAward = (kind) => ["debt", "standing"].includes(SUBPLOT_KINDS[kind]?.progress);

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
 * Whether a Discredited Subplot's fall is charged (p57): what it cost recorded, or a target to win back entered by hand.
 * @param {{drop?: number, target?: number}} subplot
 * @returns {boolean}
 */
export const discreditedCharged = ({ drop = 0, target = 0 } = {}) => Boolean(drop || target);

/**
 * How far a Subplot has come, for the sheet (p56–61). An uncharged Discredited Subplot has nothing to win back yet.
 * @param {object} subplot
 * @param {string} subplot.kind
 * @param {number} [subplot.progress=0]   Challenges or saves won.
 * @param {number} [subplot.challenges=0] The Complex Task's length.
 * @param {number} [subplot.target=0]     A Discredited Subplot's Reputation or Net Worth to win back.
 * @param {number} [subplot.drop=0]       What its fall cost.
 * @param {object} [context]
 * @param {number} [context.careerLevel=0]
 * @param {number} [context.standing=0]   The agent's Reputation or Net Worth now.
 * @param {number|null} [context.cash=null] Cash on hand, which pays a Debt off (p57).
 * @param {number} [context.money=1]      Historical money's multiplier.
 * @returns {{done: number|null, need: number|null, met: boolean}}
 */
export function subplotProgress({ kind, progress = 0, challenges = 0, target = 0, drop = 0 }, { careerLevel = 0, standing = 0, cash = null, money = 1 } = {}) {
	switch (SUBPLOT_KINDS[kind]?.progress) {
		case "challenges": {
			const need = Math.min(CHALLENGES.max, Math.max(CHALLENGES.min, challenges || CHALLENGES.min));
			return { done: progress, need, met: progress >= need };
		}
		case "saves": return { done: progress, need: SAVES_TO_COMPLETE, met: progress >= SAVES_TO_COMPLETE };
		case "debt": {
			const need = debtOwed(careerLevel, money);
			return { done: cash, need, met: cash != null && cash >= need };
		}
		case "standing": return discreditedCharged({ drop, target })
			? { done: standing, need: target, met: standing >= target }
			: { done: standing, need: null, met: false };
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

/**
 * How often a Subplot's Challenges may be tried (p56, p59; M126): Amnesia's and Liaison's once each mission, at its
 * end or when the GC calls for it; Mistaken Identity's any time, but after a failure not again until the next scene,
 * and after a success not again this mission.
 */
export const SUBPLOT_PACING = Object.freeze({ amnesia: "mission", liaison: "mission", mistakenIdentity: "scene" });

/** Liaison's bonus against any party whose goal was met this mission (p59). */
export const LIAISON_GOAL_BONUS = 4;

/**
 * Why a Subplot's next Challenge can't be tried now, or null when it can (p56, p59).
 * @param {string} kind
 * @param {{mission: string, scene: string, success: boolean|null}[]} attempts Its earlier tries, with their outcomes.
 * @param {{mission: string, scene: string}} now
 * @returns {"oncePerMission"|"convinced"|"nextScene"|null}
 */
export function challengeRefusal(kind, attempts, now) {
	const pace = SUBPLOT_PACING[kind];
	if (!pace) return null;
	const thisMission = (attempts ?? []).filter((attempt) => attempt.mission === now.mission);
	if (pace === "mission") return thisMission.length ? "oncePerMission" : null;
	if (thisMission.some((attempt) => attempt.success === true)) return "convinced";
	if (thisMission.some((attempt) => attempt.success === false && attempt.scene === now.scene)) return "nextScene";
	return null;
}

/* -------------------------------------------- */
/*  Impending Doom's forms (p57–58; M139)        */
/* -------------------------------------------- */

/**
 * The forms an Impending Doom's threat takes (p57): an enemy force hunting the character, a contagion threatening
 * their health, or a time limit before they lose something. A time limit may also sit on a contagion.
 */
export const DOOM_FORMS = Object.freeze(["force", "contagion", "deadline"]);

/**
 * What a time limit or a failed finale costs (p57–58): 1 Wealth point, 1 of the Faction's Ratings, a contact (out of
 * play until saved, dead if not), death (a timed contagion's), or something the GC plays out.
 */
export const DOOM_STAKES = Object.freeze(["wealth", "faction", "contact", "death", "other"]);

/** A contagion an Impending Doom brings has a Complexity DC of at most 50 + 3 × the Threat Level (p57). */
export const DOOM_COMPLEXITY = Object.freeze({ base: 50, perThreat: 3 });

/**
 * @param {number} threatLevel The current one.
 * @returns {number} The highest Complexity DC an Impending Doom's contagion may have (p57).
 */
export const doomComplexityMax = (threatLevel) => DOOM_COMPLEXITY.base + DOOM_COMPLEXITY.perThreat * Math.max(0, Number(threatLevel) || 0);

/**
 * A contagion's Complexity DC, from its printed complexity ("50/+3", Table 4.70).
 * @param {{complexity?: string|number}} entry
 * @returns {number|null} Null when it prints none.
 */
export function complexityDc(entry) {
	const dc = Number.parseInt(String(entry?.complexity ?? ""), 10);
	return Number.isFinite(dc) ? dc : null;
}

/**
 * Whether a contagion may be an Impending Doom's (p57): its Complexity DC is within 50 + 3 × the Threat Level. One
 * with no Complexity DC (a feat's poison) is the GC's to allow.
 * @param {{complexity?: string|number}} entry
 * @param {number} threatLevel
 * @returns {boolean}
 */
export function doomContagionFits(entry, threatLevel) {
	const dc = complexityDc(entry);
	return dc !== null && dc <= doomComplexityMax(threatLevel);
}

/**
 * Whether a Subplot gives the GC surprise dice as it activates (p57, p60): a nemesis always, an Impending Doom only
 * as an enemy force.
 * @param {{kind: string, doom?: {form?: string}}} subplot
 * @returns {boolean}
 */
export function bringsSurprise(subplot) {
	if (!SUBPLOT_KINDS[subplot?.kind]?.surprise) return false;
	return subplot.kind !== "impendingDoom" || (subplot.doom?.form ?? "force") === "force";
}

/**
 * Whether an Impending Doom's contagion holds the character (p57): a contagion form with one chosen, while the
 * Subplot is open. Its save comes at each active mission's end, not on the clock, and nothing recovers its effects.
 * @param {{kind: string, doom?: {form?: string, contagion?: string}, completed?: boolean, failed?: boolean}} subplot
 * @returns {boolean}
 */
export const doomContagionHolds = (subplot) => subplot?.kind === "impendingDoom" && subplot.doom?.form === "contagion"
	&& Boolean(subplot.doom?.contagion) && !subplot.completed && !subplot.failed;

/**
 * Whether an Impending Doom's time limit has run out (p57).
 * @param {{kind: string, doom?: {deadline?: number|null}, completed?: boolean, failed?: boolean}} subplot
 * @param {number} now The world time.
 * @returns {boolean}
 */
export function doomTimeUp(subplot, now) {
	const deadline = subplot?.doom?.deadline;
	return subplot?.kind === "impendingDoom" && Number.isFinite(deadline) && now >= deadline;
}

/**
 * What marking an Impending Doom's finale failed does (p58): it still pays its completion XP, so it completes, and its
 * stake is lost. Any other Subplot that fails ends without XP.
 * @param {string} kind
 * @returns {boolean} Whether failing completes it.
 */
export const failurePays = (kind) => kind === "impendingDoom";

/* -------------------------------------------- */
/*  Amnesia's hidden Subplot (p56; M139)         */
/* -------------------------------------------- */

/**
 * Why a Subplot can't complete now, or null when it can (p56): one an open Amnesia hides waits for its memory.
 * @param {{hidden?: boolean}} subplot
 * @returns {"hidden"|null}
 */
export const completionRefusal = (subplot) => (subplot?.hidden ? "hidden" : null);

/**
 * What an Amnesia's end does to the Subplot it hides (p56): won, the memory comes back and the second Subplot is
 * revealed; lost, it's dropped or kept for later, as the GC chooses.
 * @param {{completed?: boolean, failed?: boolean}} amnesia
 * @returns {"reveal"|"ask"|null} Null while it's open.
 */
export function amnesiaOutcome(amnesia) {
	if (amnesia?.failed) return "ask";
	if (amnesia?.completed) return "reveal";
	return null;
}

/* -------------------------------------------- */
/*  Debt's collectors (p57; M139)                */
/* -------------------------------------------- */

/**
 * Whether a Debt's collectors withdraw (p57): unpaid, they attack until the character falls unconscious or takes 1 or
 * more wounds or critical injuries.
 * @param {{wounds?: number, unconscious?: boolean, injuries?: number}} before
 * @param {{wounds?: number, unconscious?: boolean, injuries?: number}} after Wounds as the points left.
 * @returns {boolean}
 */
export function collectorsWithdraw(before, after) {
	const lost = (Number(before?.wounds) || 0) - (Number(after?.wounds) || 0);
	return lost >= 1 || (Boolean(after?.unconscious) && !before?.unconscious) || (Number(after?.injuries) || 0) > (Number(before?.injuries) || 0);
}

/**
 * How long an Impending Doom's time limit has left, in its largest whole unit of days, hours or minutes (p57).
 * @param {number|null} deadline The world time it runs out.
 * @param {number} now
 * @returns {{count: number, unit: "day"|"hour"|"minute"}|null} Null without one, or once it's run out.
 */
export function doomTimeLeft(deadline, now) {
	if (!Number.isFinite(deadline) || now >= deadline) return null;
	const left = deadline - now;
	for (const unit of ["day", "hour", "minute"]) {
		if (left >= TIME_UNITS[unit]) return { count: Math.floor(left / TIME_UNITS[unit]), unit };
	}
	return { count: 1, unit: "minute" };
}

/**
 * The Discredited Subplots a new build takes, and the fall each costs (p57; M139): what the builder entered, or the
 * least the book allows when nothing was, checked by discreditedDrop. Finish charges them.
 * @param {{_id: string, name: string, type: string, system?: object}[]} items The draft's.
 * @param {"reputation"|"netWorth"} key
 * @param {number} [money=1]
 * @returns {{id: string, name: string, amount: number, min: number, valid: boolean}[]}
 */
export function draftDiscredited(items, key, money = 1) {
	return (items ?? []).filter((item) => item.type === "subplot" && item.system?.kind === "discredited" && !discreditedCharged({
		drop: 0, target: item.system?.target ?? 0
	})).map((item) => {
		const least = discreditedDrop(key, 0, money).min;
		const drop = discreditedDrop(key, Number(item.system?.drop) || least, money);
		return { id: item._id, name: item.name, amount: drop.amount, min: drop.min, valid: drop.valid };
	});
}
