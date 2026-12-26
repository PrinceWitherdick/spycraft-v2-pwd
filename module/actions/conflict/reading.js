import { SKILLS } from "../../config.js";
import { findCheck } from "../../rules/checks-table.js";
import { abilityKey } from "../../rules/classes.js";
import { pairOrder, splinterRoller } from "../../rules/conflict-play.js";
import { STRATEGIES, findStrategy } from "../../rules/conflict-strategies.js";
import {
	CHASE_MODES,
	CONFLICT_TYPES,
	PACE_ERROR,
	ROLES,
	SIDES,
	conflictTags,
	iceManRating,
	infiltratedOrganization,
	moveConflict,
	offeredAdvantages,
	organizationSecurity,
	otherSide,
	pacedThisRound,
	roleOf,
	roundLength,
	sideOf,
	situationModifiers,
	splintered,
	strategyModifier,
	strategyOptions,
	strategyUseKeys
} from "../../rules/conflicts.js";
import { flightSuitTieBonus } from "../../rules/field-gear.js";
import { lockedOptions, otherStrategyOpen } from "../../rules/vehicle-feats.js";
import { bailOutOptions } from "../../rules/drivers.js";
import { SETTINGS, getSetting, setSetting } from "../../settings.js";
import { previewCheck } from "../check.js";
import { bribeMinimum } from "../../rules/social.js";
import { knowersFrom } from "../intel.js";
import { actorRules, perRun, usesLeftFor, workingFeatNames } from "../feat-rules.js";
import { currentThreatLevel } from "../threat-level.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { conflictEffects, preySecurity, withRoomEase } from "./setup.js";
import { flies } from "./chases.js";
import { upgradeConflict } from "../../rules/chase-fleet.js";
import { inTheDark } from "../../rules/conflict-start.js";
import { coverRating } from "../../rules/conflict-using.js";
import { chosenCover } from "./changes.js";

// ---------- Reading conflicts ----------

/**
 * @returns {Record<string, object>} Every conflict, by id, each in this version's shape (upgradeConflict; M158).
 */
export const allConflicts = () => Object.fromEntries(Object.entries(foundry.utils.deepClone(getSetting(SETTINGS.conflicts) ?? {}))
	.map(([id, conflict]) => [id, upgradeConflict(conflict)]));

/**
 * @returns {object[]} The active conflicts, each in this version's shape: only these are copied, not the ended ones
 *   kept with their records until they're cleared.
 */
export const activeConflicts = () => Object.values(getSetting(SETTINGS.conflicts) ?? {}).filter((conflict) => conflict?.status === "active")
	.map((conflict) => upgradeConflict(foundry.utils.deepClone(conflict)));

/**
 * @param {string} id
 * @returns {object|null} A copy of the conflict, in this version's shape (upgradeConflict; M158).
 */
export function getConflict(id) {
	const conflict = getSetting(SETTINGS.conflicts)?.[id];
	return conflict ? upgradeConflict(foundry.utils.deepClone(conflict)) : null;
}

/**
 * Remember a side's pick on this client, in the conflictPicks setting: the
 * active GC's holds every side's until the reveal, anyone else's only the
 * picks they made. Picks for conflicts no longer running are let go.
 * @param {object} conflict
 * @param {string} side
 * @param {string} strategy
 * @param {string} pick The pick's id, which the world keeps in `picked`.
 */
export async function rememberPick(conflict, side, strategy, pick) {
	const conflicts = allConflicts();
	const picks = Object.fromEntries(Object.entries(getSetting(SETTINGS.conflictPicks) ?? {})
		.filter(([id]) => conflicts[id]?.status === "active"));
	picks[conflict.id] = { ...(picks[conflict.id] ?? {}), [side]: { round: conflict.round, strategy, pick } };
	await setSetting(SETTINGS.conflictPicks, picks);
}

/**
 * @param {object} conflict
 * @param {string} side
 * @returns {string} The Strategy this client remembers the side picking, or "" when
 * it doesn't, or someone has picked for the side since.
 */
export function rememberedPick(conflict, side) {
	const pick = getSetting(SETTINGS.conflictPicks)?.[conflict.id]?.[side];
	return pick?.round === conflict.round && pick.pick === conflict.picked[side] ? pick.strategy : "";
}

/**
 * Conflicts in the order they began, active ones first, a group's pairs together.
 * @param {object} [options]
 * @param {boolean} [options.active=false] Only the active ones (activeConflicts).
 * @returns {object[]}
 */
export function conflictList({ active = false } = {}) {
	// A quiet start is hidden from all but the GC and the Predator's players, until the GC tells the Prey (M161 item 6).
	const shown = (conflict) => !inTheDark(conflict, otherSide(conflict.predator)) || controlsSide(conflict, conflict.predator);
	return (active ? activeConflicts() : Object.values(allConflicts())).filter(shown).sort((a, b) => (a.status === b.status ? a.created - b.created || (a.group?.order ?? 0) - (b.group?.order ?? 0)
		: a.status === "active" ? -1 : 1));
}

/**
 * The pairs of a conflict's group, in the order they resolve a step (p366, p385); just the conflict if it has no group.
 * @param {object} conflict
 * @returns {object[]}
 */
export function groupPairs(conflict) {
	if (!conflict.group) return [conflict];
	const pairs = Object.values(getSetting(SETTINGS.conflicts) ?? {}).filter((entry) => entry.group?.id === conflict.group.id);
	return pairOrder(foundry.utils.deepClone(pairs));
}

/**
 * The pairs of a conflict's group still running, in the order they resolve a step (groupPairs).
 * @param {object} conflict
 * @returns {object[]}
 */
export const activePairs = (conflict) => groupPairs(conflict).filter((pair) => pair.status === "active");

/**
 * The least an interrogation's money offer may be: a bribe's minimum for the Prey (Table 6.11 ††, p383, p123; M159).
 * @param {object} conflict
 * @returns {number}
 */
export function bribeFloor(conflict) {
	const prey = actorOf(conflict.sides[sideOf(conflict, "prey")]?.roller);
	const system = prey?.system ?? {};
	return bribeMinimum({ special: Boolean(system.special), wealth: system.grades?.wealth ?? 0, careerLevel: system.careerLevel ?? 1 });
}

/**
 * The characters on a side: those who can roll.
 * @param {object} side
 * @returns {Actor[]}
 */
export const charactersOf = (side) => (side.actors ?? []).map(actorOf).filter((actor) => actor?.system?.isCharacter);

/**
 * Who learns what a side learns: its characters and its organization (module/actions/intel.js).
 * @param {object} side
 * @returns {string[]}
 */
export const knowersOf = (side) => knowersFrom(charactersOf(side), side.organization);

/**
 * The computer a hack's Prey defends, which a back door is left in and opens alone (p371, p375): the computer item the
 * side defends with, else its roller's, else its organization's (a side with no character), else one known by the side's
 * name. Each character's system stands apart from their organization's other members' (F-052).
 * @param {object} side
 * @returns {string}
 */
export const systemKey = (side) => side.computer || side.roller || side.organization || `label:${side.label}`;

/**
 * The key a hack's system went by before sides named their computer item, which back doors left then still use.
 * @param {object} side
 * @returns {string}
 */
export const legacySystemKey = (side) => side.organization || side.roller || `label:${side.label}`;

/**
 * The side and Rating a tracker path sets that the GC can type over its documents (M158): a side's stat or computer.
 * @param {unknown} path
 * @returns {{side: string, stat: string}|null}
 */
export function typedStat(path) {
	const match = /^sides\.([ab])\.(?:stats\.(\w+)|(computer|software\.\w+))$/.exec(String(path ?? ""));
	return match ? { side: match[1], stat: match[2] ?? match[3] } : null;
}

/**
 * Who a back door or a silhouette belongs to, or is of (p375): a side's
 * characters, or for a side with none the computer it hacks from.
 * @param {object} side
 * @returns {string[]}
 */
export function hackParty(side) {
	const characters = charactersOf(side).map((actor) => actor.uuid);
	return characters.length ? characters : [systemKey(side)];
}

/**
 * Whether a user speaks for a side: the GM always; a player who owns one of its actors.
 * @param {object} conflict
 * @param {string} side
 * @param {User} [user=game.user]
 * @returns {boolean}
 */
export function controlsSide(conflict, side, user = game.user) {
	if (user.isGM) return true;
	// A quiet start's Prey is the GC's to play until they're told (M161 item 6).
	if (inTheDark(conflict, side)) return false;
	return (conflict.sides[side]?.actors ?? []).some((uuid) => actorOf(uuid)?.testUserPermission(user, "OWNER"));
}

/**
 * A character's Career Level. An NPC's is the Threat Level it meets (p371,
 * p454), which its own data works out: the mission's, or one it's held at,
 * shifted by its Tier and command.
 * @param {Actor|null} actor
 * @returns {number}
 */
function careerLevelOf(actor) {
	return actor?.system?.careerLevel ?? (actor?.type === "agent" ? 0 : currentThreatLevel());
}

/**
 * Each role's Career Level, for Crisis DCs and a seduction's starting Lead.
 * @param {object} conflict
 * @returns {{predator: number, prey: number}}
 */
export function levelsOf(conflict) {
	return Object.fromEntries(ROLES.map((role) => {
		const side = conflict.sides[sideOf(conflict, role)];
		const actor = actorOf(side.roller);
		return [role, actor ? careerLevelOf(actor) : (side.stats?.careerLevel ?? currentThreatLevel())];
	}));
}

/**
 * The facts a side's Strategy requirements are checked against (module/rules/conflicts.js termMet).
 * @param {object} conflict
 * @param {string} sideKey
 * @returns {object}
 */
export function sideFacts(conflict, sideKey) {
	const side = conflict.sides[sideKey];
	const role = roleOf(conflict, sideKey);
	const actor = actorOf(side.roller);
	const setup = conflict.setup ?? {};
	const saves = actor?.system.saves;
	const clues = conflict.type === "interrogation" && role === "predator" ? (setup.clues ?? 0) : 0;
	const will = Number.isFinite(saves?.will?.base) ? saves.will.base : null;
	const fortitude = saves?.fortitude?.base ?? null;
	const covers = side.covers ?? [];
	const agent = actor?.type === "agent" ? actor : null;
	const orgRating = (key) => (Number.isFinite(side.org?.[key]) ? side.org[key] : null);
	// Daredevil counts the ratings 2 higher when choosing chase Strategies (p194).
	const effects = conflictEffects(conflict, sideKey);
	const ratingBonus = effects.strategyRatings ?? 0;
	const rating = (value) => (Number.isFinite(value) ? value + ratingBonus : value ?? null);
	const hackingPrey = role === "prey" && conflict.type === "hacking";
	const iceMan = hackingPrey ? heldIceMan(conflict, effects) : null;
	const stats = {
		acceleration: rating(side.stats?.acceleration),
		turning: rating(side.stats?.turning),
		will,
		approachSave: setup.approach === "physical" ? fortitude : will,
		// Ice Man raises the hacking Prey's Computer or Security Power Rating by 2, to at most 10 (p39).
		computer: hackingPrey ? iceManRating(side.stats?.computer, "computer", iceMan) : side.stats?.computer ?? null,
		// Custom 'Ware's computer runs security software of its own Power Rating (p38; M93).
		security: hackingPrey ? iceManRating(preySecurity(conflict), "security", iceMan) : null,
		coverIdentity: coverRating(covers, chosenCover(side)?.rating),
		goals: orgRating("goals"),
		history: orgRating("history"),
		image: orgRating("image"),
		tools: orgRating("tools"),
		spendingCash: agent ? agent.system.wealth.spendingCash : null,
		lifestyle: agent ? agent.system.wealth.lifestyleTotal ?? agent.system.wealth.lifestyle : null
	};
	let abilities = null;
	// A class whose requirements lapsed lends none of its abilities (p67).
	if (agent) abilities = (agent.system.classes ?? []).filter((cls) => !cls.lapsed).flatMap((cls) => (cls.abilities ?? []).map((ability) => ability.key));
	else if (actor?.type === "npc") {
		abilities = (actor.system.qualities ?? []).filter((entry) => entry.key === "classAbility").map((entry) => abilityKey(entry.choice));
	}
	return {
		lead: conflict.lead,
		approach: setup.approach,
		role,
		// A chase side's mode, for Insane Stunt, open on foot or in a personal vehicle alone (p83; F-238).
		mode: conflict.type === "chase" ? side.stats?.mode ?? "foot" : null,
		// The uses left of the rules the class abilities' Strategies spend (M108).
		// Once for the code running now: a render reads both sides many times.
		ruleUses: agent ? perRun(`strategyRuleUses:${agent.uuid}`, () => strategyRuleUses(agent)) : null,
		stats,
		// The Predator's clues raise its base Will for the † requirements only (Table 6.12, p383).
		clues,
		feats: actor ? workingFeatNames(actor) : null,
		abilities,
		software: side.software ?? {}
	};
}

/** The rule keys the class abilities' Strategies spend (conflict-strategies.js). */
const STRATEGY_USE_KEYS = strategyUseKeys(STRATEGIES);

/**
 * An agent's uses left of each rule a class ability's Strategy spends, by rule id (M108): the most any of its rules with the id
 * has, or null when it holds none, so a Strategy it's open to some other way isn't closed.
 * @param {Actor} agent
 * @returns {Record<string, number|null>}
 */
export function strategyRuleUses(agent) {
	const left = usesLeftFor(agent);
	const rules = actorRules(agent).filter((rule) => rule.uses && STRATEGY_USE_KEYS.includes(rule.id));
	return Object.fromEntries(STRATEGY_USE_KEYS.map((key) => {
		const own = rules.filter((rule) => rule.id === key);
		return [key, own.length ? Math.max(...own.map(left)) : null];
	}));
}

/**
 * The rating Ice Man raises for a hacking conflict's Prey, as the GC set it (`setup.iceMan`), while its roller holds
 * Ice Man (p39); null otherwise.
 * @param {object} conflict
 * @param {object|null} [effects] The Prey's conflictEffects, when already worked out.
 * @returns {"computer"|"security"|null}
 */
export function heldIceMan(conflict, effects = null) {
	const choice = conflict.setup?.iceMan;
	if (conflict.type !== "hacking" || !["computer", "security"].includes(choice)) return null;
	return (effects ?? conflictEffects(conflict, sideOf(conflict, "prey"))).iceMan ? choice : null;
}

/**
 * How long this round of a conflict takes (roundLength), with Ice Man's raise only while the Prey holds it (p39).
 * @param {object} conflict
 * @param {{predatorStrategy?: string|null}} [options]
 * @returns {number|null}
 */
export const conflictRoundLength = (conflict, options = {}) => roundLength(conflict, { ...options, iceMan: heldIceMan(conflict) });

/**
 * Whether a hacking conflict's Prey rolls with Ice Man (p39).
 * @param {object} conflict
 * @returns {boolean}
 */
export const holdsIceMan = (conflict) => conflict.type === "hacking" && Boolean(conflictEffects(conflict, sideOf(conflict, "prey")).iceMan);

/**
 * The Strategies a side may consider this round, each with whether it may pick it.
 * @param {object} conflict
 * @param {string} side
 */
export function sideStrategies(conflict, side) {
	const role = roleOf(conflict, side);
	const options = strategyOptions(conflict.type, role, sideFacts(conflict, side));
	const effects = conflictEffects(conflict, side);
	// Breaking Points and Hold Out open every Strategy of their role (p210–211); Bail Out! opens Long Gone to a chase's
	// Prey, at the price of a crash as the round ends (p193).
	// A card opened this way says so (F-088).
	const opened = effects.anyStrategy ? options.map((option) => ({ ...option, met: true, ...(option.met === false ? { opened: "anyStrategy" } : {}) }))
		: bailOutOptions(options, { type: conflict.type, role, bailOut: Boolean(effects.bailOut) });
	// Ghost in the Machine holds a side to last round's Strategy, Shortest Way to the Heart bars it (p39, p70).
	return lockedOptions(opened, conflict.locks?.[side], conflict.previous?.[side]);
}

/**
 * The Advantages a side's winning Strategy offers it this round (offeredAdvantages), the Lead Advantage among them when
 * its feats make every Strategy offer it (Jackrabbit Start, Relentless Pursuit, p194–195).
 * @param {object} conflict
 * @param {string} side
 * @returns {string[]}
 */
export function sideAdvantages(conflict, side) {
	const strategy = findStrategy(conflict.type, conflict.strategies?.[side]);
	return offeredAdvantages(conflict.type, strategy, roleOf(conflict, side), { offersLead: Boolean(conflictEffects(conflict, side).offersLead) });
}

export { moveConflict } from "../../rules/conflicts.js";

/**
 * A side's Crisis still to be made this round, if any: one not yet settled, with no check rolled for it (p369; M108).
 * @param {object} conflict
 * @param {string} side
 * @returns {object|null}
 */
export function pendingCrisis(conflict, side) {
	if (conflict.step !== "prompts") return null;
	return (conflict.prompts ?? []).find((prompt) => prompt.kind === "crisis" && prompt.side === side && !prompt.status && !prompt.flat) ?? null;
}
/**
 * Why a side can't make a feat's move now, as a localization key, or "" when it can (p39, p70, p195): a call once
 * both sides have picked and before the reveal, once a round; a lock by the round's winner once it's settled; a change
 * before anyone picks, when both sides have another Strategy than last round's.
 * @param {object} conflict
 * @param {string} side
 * @param {string} move A key of MOVE_CONFLICTS.
 * @param {string} [strategy] The Strategy called.
 * @param {string} [type] The conflict the move's rule names (moveConflict).
 * @param {string} [role] The one role the move is made in, if any: Breaking Points' pace the Predator's, Hold Out's the
 *   Prey's (the rule's conflictRole, p210–211).
 * @returns {string}
 */
export function featMoveProblem(conflict, side, move, strategy = "", type = "", role = "") {
	if (conflict.status !== "active" || !moveConflict(move, type).includes(conflict.type)) return "spycraft.vehicleFeats.wrongConflict";
	if (role && roleOf(conflict, side) !== role) return `spycraft.vehicleFeats.wrongRole.${role}`;
	const other = otherSide(side);
	switch (move) {
		case "call":
			if (conflict.step !== "choose" || !SIDES.every((key) => conflict.picked[key])) return "spycraft.vehicleFeats.callWhen";
			if (conflict.calls?.[side]) return "spycraft.vehicleFeats.calledAlready";
			if (strategy && !sideStrategies(conflict, other).some((option) => option.strategy.key === strategy)) return "spycraft.conflict.badStrategy";
			return "";
		case "lock":
			if (!["advantages", "prompts", "outside"].includes(conflict.step) || conflict.outcome?.winner !== side) return "spycraft.vehicleFeats.lockWhen";
			return conflict.lockNext?.[other] ? "spycraft.vehicleFeats.lockedAlready" : "";
		case "change": {
			if (conflict.step !== "choose" || SIDES.some((key) => conflict.picked[key])) return "spycraft.vehicleFeats.changeWhen";
			// Once a round: a second press would only post the same card again (F-209).
			if (SIDES.every((key) => conflict.locks?.[key] === "different")) return "spycraft.vehicleFeats.changedAlready";
			if (!conflict.previous?.[other] || !conflict.previous?.[side]) return "spycraft.vehicleFeats.changeFirstRound";
			const open = (key) => otherStrategyOpen(sideStrategies({ ...conflict, locks: {} }, key), conflict.previous[key]);
			return SIDES.every(open) ? "" : "spycraft.vehicleFeats.noOtherStrategy";
		}
		// Defensive Driving puts a Crisis on the opponent between rounds, once nothing else is waiting (p194; M108).
		case "giveCrisis":
			return conflict.step === "outside" && !conflict.prompts?.some((prompt) => !prompt.status) ? "" : "spycraft.vehicleFeats.giveCrisisWhen";
		// Offensive Driving ignores a Crisis the side has still to make (p194; M108).
		case "skipCrisis":
			return pendingCrisis(conflict, side) ? "" : "spycraft.vehicleFeats.skipCrisisWhen";
		// A pace goes with the side's check, so before it's rolled: while Strategies are picked or once they're shown.
		case "photoFinish":
			return conflict.photoFinish?.[side] === conflict.round ? "spycraft.vehicleFeats.photoFinishedAlready" : "";
		case "pace":
			if (!["choose", "roll"].includes(conflict.step)) return "spycraft.conflict.pace.when";
			return pacedThisRound(conflict, side) ? "spycraft.conflict.pace.already" : "";
		default:
			return "";
	}
}

/**
 * Whether a character on a side holds a call of the other side's Strategy (Driving Instincts' move).
 * @param {object} [entry] The side.
 * @returns {boolean}
 */
const holdsCall = (entry) => [...new Set([entry?.roller, ...(entry?.actors ?? [])])].filter(Boolean).map(actorOf)
	.some((actor) => (actor?.system?.rules ?? []).some((rule) => rule.kind === "action" && rule.conflictMove === "call"));

/**
 * The sides that may still call the other's Strategy this round (Driving Instincts, p194): after both have chosen and
 * before the reveal, a character on the side holds the call and it isn't made yet. The reveal waits for them, or for
 * the GC's button (F-085).
 * @param {object} conflict
 * @returns {string[]} Side keys.
 */
export function sidesToCall(conflict) {
	if (!moveConflict("call").includes(conflict?.type)) return [];
	return SIDES.filter((side) => !featMoveProblem(conflict, side, "call") && holdsCall(conflict.sides?.[side]));
}

/**
 * What a side rolls for the round's opposed check: its Strategy's skill, a
 * Twist's, or the conflict's own (p366–389), and the skill tags it carries.
 * @param {object} conflict
 * @param {string} side
 * @param {number|null} [twist] An index into the conflict's Twist skills.
 * @returns {{skill: string, check: string|null, attribute: string|null, tags: string[]|null}}
 */
export function sideCheck(conflict, side, twist = null) {
	const type = CONFLICT_TYPES[conflict.type];
	const role = roleOf(conflict, side);
	// A Strategy's or a Twist's other skill carries no tags (Tables 6.5–6.17 *, p369).
	const alternate = { tags: conflictTags(conflict.type, role, { alternate: true }) };
	if (twist != null && type.twist[twist]) {
		const [skill, attribute] = type.twist[twist];
		return { skill, check: null, attribute, ...alternate };
	}
	const strategy = findStrategy(conflict.type, conflict.strategies?.[side]);
	if (strategy?.skill) return { skill: strategy.skill[0], check: null, attribute: strategy.skill[1], ...alternate };
	if (conflict.type === "chase") {
		const [skill, check] = CHASE_MODES[conflict.sides[side].stats?.mode] ?? CHASE_MODES.foot;
		return { skill, check, attribute: null, tags: null };
	}
	const [skill, attribute] = type.checks[role];
	const tags = conflictTags(conflict.type, role);
	// An interrogator uses Str for physical force and Wis for mental tricks (p382).
	if (conflict.type === "interrogation" && role === "predator") return { skill, check: null, attribute: conflict.setup?.force === "physical" ? "str" : "wis", tags };
	return { skill, check: null, attribute, tags };
}

/**
 * Whether a side may use its Twist skills this round: won in an earlier round and not used yet.
 * @param {object} conflict
 * @param {string} side
 * @returns {boolean}
 */
export const canTwist = (conflict, side) => {
	const won = conflict.sides[side].twist ?? 0;
	return won > 0 && won < conflict.round && CONFLICT_TYPES[conflict.type].twist.length > 0;
};

/**
 * Whether a side's opposed check this round is a Maneuver check (a chase's, without a Strategy's other skill).
 * @param {object} conflict
 * @param {string} side
 * @returns {boolean}
 */
export const isManeuverCheck = (conflict, side) => String(sideCheck(conflict, side).check ?? "").startsWith("maneuver");

/**
 * A side's modifiers this round: its Strategy's and the situation's (p365–390).
 * @param {object} conflict
 * @param {string} side
 * @param {object} [options]
 * @param {number|null} [options.twist] The Twist skill the check uses instead, whose check isn't a Maneuver check.
 * @param {boolean} [options.maneuver] Whether the check is a Maneuver check, when the caller knows (a helper's follows
 *   the leader's card). The fastest vehicle's bonus counts only on one (Table 6.1 **; M158).
 * @returns {{modifier: number, error: number, rows: {label: string, value: number, error: number}[]}}
 */
export function sideModifiers(conflict, side, { twist = null, maneuver = null } = {}) {
	const strategy = findStrategy(conflict.type, conflict.strategies?.[side]);
	const isManeuver = maneuver ?? String(sideCheck(conflict, side, twist).check ?? "").startsWith("maneuver");
	// A Strategy the opponent called right costs the side's next Maneuver check (Driving Instincts, p194–195).
	const called = isManeuver ? Math.min(0, conflict.sides[side]?.called ?? 0) : 0;
	// Defensive and Offensive Driving halve the Maneuver penalties of the Prey's and the Predator's Strategies (p194).
	const halved = strategy?.conflict === "chase" && strategy.modifier < 0 ? conflictEffects(conflict, side).halveStrategyPenalty ?? [] : [];
	const rows = [
		...(strategy ? [{ label: "strategy", value: strategyModifier(strategy, halved), error: 0 }] : []),
		...situationModifiers(withRoomEase(conflict), roleOf(conflict, side)).filter((row) => isManeuver || row.label !== "topSpeed"),
		...(called ? [{ label: "called", value: called, error: 0 }] : []),
		// Breaking Points and Hold Out: +1 error range for a round half or twice as long (p210–211).
		// Named for the feat that set it: halving is Breaking Points', doubling Hold Out's (F-168).
		...(pacedThisRound(conflict, side) ? [{ label: conflict.paced[side].pace === "double" ? "pacedDouble" : "pacedHalve", value: 0, error: PACE_ERROR }] : [])
	];
	return {
		modifier: rows.reduce((sum, row) => sum + row.value, 0),
		error: rows.reduce((sum, row) => sum + row.error, 0),
		rows
	};
}

/**
 * The flat bonus a side without a rolling character uses: the GC's number,
 * or for an infiltrated organization its Security (p377).
 * @param {object} conflict
 * @param {string} side
 * @returns {number}
 */
export function flatBonus(conflict, side) {
	if (conflict.type === "infiltration" && roleOf(conflict, side) === "prey" && !conflict.sides[side].bonus) {
		return organizationSecurity(infiltratedOrganization(conflict));
	}
	return conflict.sides[side].bonus ?? 0;
}

/**
 * A character's bonus with a check before rolling, for a splintered side's team check (p93).
 * @param {Actor} actor
 * @param {{skill: string, check: string|null, attribute: string|null}} check
 * @returns {number}
 */
function bonusWith(actor, { skill, check, attribute }) {
	const chosen = attribute ?? (check ? findCheck(skill, check)?.attributes[0] : null) ?? SKILLS[skill]?.attributes[0];
	try {
		return previewCheck(actor, skill, check, chosen).bonus;
	} catch {
		return 0;
	}
}

/**
 * Who rolls a side's opposed check this round: its leader, or while a
 * Splinter lasts the member with the lowest bonus, making a team check (p372).
 * @param {object} conflict
 * @param {string} side
 * @returns {Actor|null}
 */
export function sideRoller(conflict, side) {
	const entry = conflict.sides[side];
	const leader = actorOf(entry.roller);
	if (!leader || !splintered(conflict, side)) return leader;
	const check = sideCheck(conflict, side);
	const members = charactersOf(entry).map((actor) => ({ id: actor.uuid, actor, bonus: bonusWith(actor, check) }));
	return splinterRoller(members)?.actor ?? leader;
}

/**
 * What a military flight suit adds to a side's tied opposed Maneuver check in a chase (p286): the Constitution
 * modifier, if positive, of a wearer piloting an aircraft.
 * @param {object} conflict
 * @param {string} side
 * @param {object|null} roll readRoll's.
 * @returns {number}
 */
export function flightTieBonus(conflict, side, roll) {
	if (conflict.type !== "chase" || !String(roll?.check ?? "").startsWith("maneuver")) return 0;
	if (!flies(conflict.sides[side])) return 0;
	const pilot = sideRoller(conflict, side);
	if (!pilot?.system.featEffects?.aircraftTieCon) return 0;
	return flightSuitTieBonus(pilot.system.attributes?.con?.mod);
}

/**
 * The characters helping a side's leader this round (p93, p365): those the
 * side names, while they're still on it. A splintered side has none (p372).
 * @param {object} conflict
 * @param {string} side
 * @returns {Actor[]}
 */
export function sideHelpers(conflict, side) {
	const entry = conflict.sides[side];
	if (splintered(conflict, side) || !actorOf(entry.roller)) return [];
	return (entry.helpers ?? []).filter((uuid) => uuid !== entry.roller && entry.actors.includes(uuid)).map(actorOf).filter((actor) => actor?.system?.isCharacter);
}
