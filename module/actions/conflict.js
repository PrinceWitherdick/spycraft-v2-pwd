import { postCard, postNote, renderCard, toneLine } from "../chat/cards.js";
import { cardState, checkCardUpdate, registerDiceReserve } from "../chat/check-card.js";
import { postDamageCard } from "../chat/damage-card.js";
import { synergyBoost } from "../chat/group-card.js";
import { SKILLS } from "../config.js";
import { localizeMessage, signed, t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { findCheck } from "../rules/checks-table.js";
import { abilityKey } from "../rules/classes.js";
import {
	PURSUITS,
	PURSUIT_TYPES,
	combatCue,
	dispositionShift,
	endingDisposition,
	fadeIdentities,
	impactDamage,
	limitedShift,
	pairOrder,
	pairsReached,
	pursuitPairs,
	shredIdentities,
	sideHelp,
	splinterRoller
} from "../rules/conflict-play.js";
import {
	FIGHTS,
	altitudeAfter,
	altitudeSmash,
	chaseEdge,
	convertBonus,
	crackedLead,
	earmarkedDice,
	edgeBetween,
	edgeLapsed,
	fightOutcome,
	grantLasting,
	nextLasting,
	romanceDue,
	romanceEnding,
	startLasting
} from "../rules/conflict-scenes.js";
import { findStrategy } from "../rules/conflict-strategies.js";
import { advantageMessage } from "../rules/conflict-view.js";
import {
	CHASE_CLASS_BY_VEHICLE,
	CHASE_MODES,
	CONFLICT_TYPES,
	LEAD_MAX,
	MANHUNT_RADIUS,
	PROMPT_TAGS,
	ROLES,
	SIDES,
	SOFTWARE_SKIP,
	advantageNumbers,
	applyAdvantages,
	brainwashStartingLead,
	chaseDistance,
	chaseModeFor,
	chaseSpeed,
	chaseStartingLead,
	conflictTags,
	conflictWinner,
	crisisCheck,
	demandFavor,
	durationMessage,
	footRatings,
	hackStartingLead,
	holdLead,
	inFavorOf,
	infiltratedOrganization,
	infiltrationStartingLead,
	interrogationStartingLead,
	offeredAdvantages,
	organizationSecurity,
	otherSide,
	resolveCrisis,
	resolveRound,
	roleOf,
	roundLength,
	seductionStartingLead,
	sideOf,
	situationModifiers,
	smashAfter,
	splintered,
	strategyOptions
} from "../rules/conflicts.js";
import {
	INFILTRATION_WIN,
	INTEL_ADVANTAGES,
	INTEL_NOTES,
	accessPointFor,
	accessPointLeft,
	barredBy,
	carriedSilhouettes,
	conflictBar,
	controlSettled,
	crackedBefore,
	crackedEffect,
	freeTimeDc,
	hackCarryOvers,
	hackControl,
	hackSettled,
	intelKinds,
	intelPieces,
	priorBackDoor
} from "../rules/intel.js";
import { terminalPower } from "../rules/core-commands.js";
import { RATINGS } from "../rules/organizations.js";
import { AIR_VEHICLES, chaseRangeFeet } from "../rules/vehicles.js";
import { flightSuitTieBonus } from "../rules/field-gear.js";
import { PHOTO_FINISH, calledPenalty, greatEscape, lockedOptions, otherStrategyOpen, photoFinished } from "../rules/vehicle-feats.js";
import { askActiveGm } from "../queries.js";
import { CONFLICT_HOOK, SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { giveRollerDice } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { chooseMany, chooseOption, previewCheck, rollSkillCheck } from "./check.js";
import { chooseFighters, fightStanding, postEarmarkedDice, snap, startFightCombat } from "./conflict-scenes.js";
import { addStatuses, removeStatuses } from "./conditions.js";
import { applyDamage } from "./damage.js";
import { setDisposition, setDispositions } from "./disposition.js";
import { bestComputer } from "./electronics.js";
import { addEffects, intelEffects, intelStore, knowersFrom, relocateIntel, removeIntel, revealIntel, settleEffects, turnedCharacter, writeIntelNote } from "./intel.js";
import { membersOf, organizationOf } from "./membership.js";
import { rollSave } from "./save.js";
import { ruleEffects } from "../rules/feat-rules.js";
import { actorRules, workingFeatNames } from "./feat-rules.js";
import { currentThreatLevel } from "./threat-level.js";
import { burnFuel, crashOnFoot, crashVehicle } from "./vehicles.js";
import { documentOf as actorOf, sideDriving } from "./vehicle-feats.js";

/**
 * Dramatic Conflicts (Chapter 6): the conflicts in play, kept in a world
 * setting by the active GM; each side's secret Strategy; the round's
 * opposed check, rolled as ordinary check cards linked to the conflict,
 * with any helpers' cooperative checks; and the Advantages the winner
 * chooses (module/rules/conflicts.js, module/rules/conflict-play.js).
 *
 * Everything that changes a conflict runs on the active GM's client. Other
 * users ask through the `conflict` query, which checks they control the
 * side they act for. A Strategy picked but not yet revealed lives only in
 * the GM's own client setting, so no player can read it early (p365).
 *
 * A chase chain or a manhunt with several hunters is one conflict made of
 * pairs (p366, p385): each pair is a conflict of its own, sharing a `group`,
 * and the GM runs each step for all of them at once, in the book's order.
 * What an Advantage or ending does to items, dispositions, notes and Sites
 * waits in the conflict's `changes` until the GM applies it.
 */

/** GM query that runs a conflict action for another user. */
const QUERY = `${SYSTEM_ID}.conflict`;

/** The steps of a round (p365), plus a paused round and a lasting seduction waiting for its next (p60, p379). */
export const STEPS = Object.freeze(["choose", "roll", "advantages", "prompts", "outside", "paused", "held"]);

/** Starting setup for each conflict type: the GC's choices and each type's running state. */
const SETUP = Object.freeze({
	// Each side's altitude in feet, which gives Smash to a powered aircraft above the rest (p367).
	chase: { room: "open", ships: false, smash: { side: null, points: 0 }, altitude: { a: null, b: null } },
	brainwashing: { approach: "mental" },
	hacking: { access: "external", security: 5, priorBackDoor: null, backDoor: null, silhouettes: 0, accessPoint: null },
	infiltration: { approach: "low", contactMinutes: 0 },
	interrogation: {
		force: "mental", risk: "moderate", repeat: false, situation: "imprisoned", hope: "none", duress: "none", incentive: "none",
		moneyDoublings: 0, clues: 0
	},
	manhunt: { radius: "city", authority: "littleKnown", notoriety: "interesting", publicity: 0, modifiers: {}, clues: 0, fakeOuts: 0 },
	seduction: {}
});

/** A manhunt's Prey-actions rows cover the last 24 hours, so they clear each round (Table 6.14). */
const DAILY_MODIFIERS = Object.freeze([
	"publicTransport", "traceableCalls", "traceableId", "medical", "spentThousands", "spentTensOfThousands", "spentFiftyThousandsPlus", "traveled"
]);

/** A manhunt's Chase gives the Predator 2 dice for the chase's checks alone (p387). */
const CHASE_RESERVE = 2;

/** The prompt id a helper's cooperative check is linked by. */
const helpId = (uuid) => `help:${uuid}`;

// ---------- Reading conflicts ----------

/** @returns {Record<string, object>} Every conflict, by id. */
export const allConflicts = () => foundry.utils.deepClone(getSetting(SETTINGS.conflicts) ?? {});

/**
 * @param {string} id
 * @returns {object|null} A copy of the conflict.
 */
export function getConflict(id) {
	const conflict = getSetting(SETTINGS.conflicts)?.[id];
	return conflict ? foundry.utils.deepClone(conflict) : null;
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
 * @returns {object[]}
 */
export function conflictList() {
	return Object.values(allConflicts()).sort((a, b) => (a.status === b.status ? a.created - b.created || (a.group?.order ?? 0) - (b.group?.order ?? 0)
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
 * The characters on a side: those who can roll.
 * @param {object} side
 * @returns {Actor[]}
 */
const charactersOf = (side) => (side.actors ?? []).map(actorOf).filter((actor) => actor?.system?.isCharacter);

/**
 * Who learns what a side learns: its characters and its organization (module/actions/intel.js).
 * @param {object} side
 * @returns {string[]}
 */
const knowersOf = (side) => knowersFrom(charactersOf(side), side.organization);

/**
 * The computer a hack's Prey defends, which a back door is left in (p375):
 * the computer item the side defends with, else its organization's, else its
 * roller's, else one known by the side's name.
 * @param {object} side
 * @returns {string}
 */
const systemKey = (side) => side.computer || legacySystemKey(side);

/**
 * The key a hack's system went by before sides named their computer item, which back doors left then still use.
 * @param {object} side
 * @returns {string}
 */
const legacySystemKey = (side) => side.organization || side.roller || `label:${side.label}`;

/**
 * Who a back door or a silhouette belongs to, or is of (p375): a side's
 * characters, or for a side with none the computer it hacks from.
 * @param {object} side
 * @returns {string[]}
 */
function hackParty(side) {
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
function levelsOf(conflict) {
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
	const will = Number.isFinite(saves?.will?.base) ? saves.will.base + clues : null;
	const fortitude = saves?.fortitude?.base ?? null;
	const covers = side.covers ?? [];
	const agent = actor?.type === "agent" ? actor : null;
	const orgRating = (key) => (Number.isFinite(side.org?.[key]) ? side.org[key] : null);
	// Daredevil counts the ratings 2 higher when choosing chase Strategies (p194).
	const ratingBonus = conflictEffects(conflict, sideKey).strategyRatings ?? 0;
	const rating = (value) => (Number.isFinite(value) ? value + ratingBonus : value ?? null);
	const stats = {
		acceleration: rating(side.stats?.acceleration),
		turning: rating(side.stats?.turning),
		will,
		approachSave: setup.approach === "physical" ? fortitude : will,
		computer: side.stats?.computer ?? null,
		security: role === "prey" && conflict.type === "hacking" ? setup.security ?? null : null,
		coverIdentity: covers.length ? Math.max(...covers) : 0,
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
		stats,
		feats: actor ? workingFeatNames(actor) : null,
		abilities,
		software: side.software ?? {}
	};
}

/**
 * The Strategies a side may consider this round, each with whether it may pick it.
 * @param {object} conflict
 * @param {string} side
 */
export function sideStrategies(conflict, side) {
	const role = roleOf(conflict, side);
	const options = strategyOptions(conflict.type, role, sideFacts(conflict, side));
	// Breaking Points and Hold Out open every Strategy of their role (p210–211).
	const open = Boolean(conflictEffects(conflict, side).anyStrategy);
	// Ghost in the Machine holds a side to last round's Strategy, Shortest Way to the Heart bars it (p39, p70).
	return lockedOptions(open ? options.map((option) => ({ ...option, met: true })) : options, conflict.locks?.[side], conflict.previous?.[side]);
}

/** The conflict each feat move belongs to (featMove). */
export const MOVE_CONFLICTS = Object.freeze({ call: "chase", photoFinish: "chase", lock: "hacking", change: "seduction" });

/**
 * Why a side can't make a feat's move now, as a localization key, or "" when it can (p39, p70, p195): a call once
 * both sides have picked and before the reveal, once a round; a lock by the round's winner once it's settled; a change
 * before anyone picks, when both sides have another Strategy than last round's.
 * @param {object} conflict
 * @param {string} side
 * @param {string} move A key of MOVE_CONFLICTS.
 * @param {string} [strategy] The Strategy called.
 * @returns {string}
 */
export function featMoveProblem(conflict, side, move, strategy = "") {
	if (conflict.status !== "active" || MOVE_CONFLICTS[move] !== conflict.type) return "spycraft.vehicleFeats.wrongConflict";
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
			if (!conflict.previous?.[other] || !conflict.previous?.[side]) return "spycraft.vehicleFeats.changeFirstRound";
			const open = (key) => otherStrategyOpen(sideStrategies({ ...conflict, locks: {} }, key), conflict.previous[key]);
			return SIDES.every(open) ? "" : "spycraft.vehicleFeats.noOtherStrategy";
		}
		default:
			return "";
	}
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
const isManeuverCheck = (conflict, side) => String(sideCheck(conflict, side).check ?? "").startsWith("maneuver");

/**
 * A side's modifiers this round: its Strategy's and the situation's (p365–390).
 * @param {object} conflict
 * @param {string} side
 * @returns {{modifier: number, error: number, rows: {label: string, value: number, error: number}[]}}
 */
export function sideModifiers(conflict, side) {
	const strategy = findStrategy(conflict.type, conflict.strategies?.[side]);
	// A Strategy the opponent called right costs the side's next Maneuver check (Driving Instincts, p194–195).
	const called = isManeuverCheck(conflict, side) ? Math.min(0, conflict.sides[side]?.called ?? 0) : 0;
	const rows = [
		...(strategy ? [{ label: "strategy", value: strategy.modifier, error: 0 }] : []),
		...situationModifiers(withRoomEase(conflict), roleOf(conflict, side)),
		...(called ? [{ label: "called", value: called, error: 0 }] : [])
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
function flightTieBonus(conflict, side, roll) {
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

// ---------- Linked check cards ----------

/** Check cards linked to a conflict, by "id|round|prompt|side", latest last. */
const linkedCards = new Map();

/** @param {{id: string, round: number, side: string, prompt?: string|null}} link */
const linkKey = ({ id, round, side, prompt }) => `${id}|${round}|${prompt ?? ""}|${side}`;

/**
 * Note a message if it's a card linked to a conflict.
 * @param {ChatMessage} message
 * @returns {boolean} Whether it was one.
 */
function indexMessage(message) {
	const link = cardState(message)?.conflict;
	if (!link?.id) return false;
	linkedCards.set(linkKey(link), message.id);
	return true;
}

/**
 * The card linked to a side this round, or to one of its prompts or helpers.
 * @param {object} conflict
 * @param {string} side
 * @param {string|null} [prompt]
 * @returns {ChatMessage|undefined}
 */
const linkedCard = (conflict, side, prompt = null) => game.messages.get(linkedCards.get(linkKey({ id: conflict.id, round: conflict.round, side, prompt })));

/**
 * A roll for a side this round, or for one of its prompts or helpers: from
 * its linked check card, or the GM's flat roll.
 * @param {object} conflict
 * @param {string} side
 * @param {object|null} [prompt]
 * @returns {{result: number, bonus: number, natural: number|null, critical: boolean, criticalFailure: boolean, threat: boolean,
 *   success: boolean|null, ruined: boolean, hidden: boolean, check: string|null}|null}
 */
export function readRoll(conflict, side, prompt = null) {
	const flat = prompt ? prompt.flat : conflict.flat?.[side];
	if (flat) return { threat: flat.natural === 20, ruined: false, check: null, ...flat, hidden: false };
	const message = linkedCard(conflict, side, prompt?.id);
	const state = cardState(message);
	if (!state) return null;
	const outcome = cardOutcome(state);
	return {
		result: outcome.result,
		bonus: outcome.bonus,
		baseResult: outcome.baseResult,
		natural: state.natural,
		critical: outcome.critical,
		criticalFailure: outcome.criticalFailure,
		threat: Boolean(outcome.threat),
		success: outcome.success,
		ruined: Boolean(outcome.ruined),
		hidden: !message.isContentVisible,
		skill: state.skill,
		check: state.check ?? null,
		attribute: state.attribute
	};
}

/**
 * The helpers' rolls for a side this round, by helper UUID.
 * @param {object} conflict
 * @param {string} side
 * @returns {Map<string, object|null>}
 */
export function helperRolls(conflict, side) {
	return new Map(sideHelpers(conflict, side).map((actor) => [actor.uuid, readRoll(conflict, side, { id: helpId(actor.uuid) })]));
}

/**
 * A prompt's outcome: the GM's say-so, or the linked roll against its DC.
 * @param {object} conflict
 * @param {object} prompt
 * @returns {"pass"|"fail"|"skip"|null}
 */
export function promptStatus(conflict, prompt) {
	if (prompt.status) return prompt.status;
	const roll = readRoll(conflict, prompt.side, prompt);
	if (!roll) return null;
	return roll.result >= prompt.dc ? "pass" : "fail";
}

/**
 * Pass a cooperating side's help to its leader's card (p93), if it has
 * changed. Runs on the active GM's client.
 * @param {object} conflict
 * @param {string} side
 */
async function syncHelp(conflict, side) {
	const message = linkedCard(conflict, side);
	const state = cardState(message);
	if (!state || conflict.flat?.[side]) return;
	const rolled = [...helperRolls(conflict, side).values()].filter(Boolean);
	if (!rolled.length && !state.cooperative) return;
	const { synergy, unnamed, ruined } = sideHelp({ leaderResult: cardOutcome(state).baseResult, helpers: rolled, boost: synergyBoost(state.actor) });
	const current = state.cooperative;
	if (current?.synergy === synergy && current?.unnamed === unnamed && current?.ruined === ruined) return;
	const update = await checkCardUpdate(message, { type: "cooperative", cooperative: { synergy, unnamed, ruined } });
	if (update) await ChatMessage.implementation.updateDocuments([update]);
}

// ---------- Rolling (any user, for a side they control) ----------

/**
 * Roll a side's opposed check for the round. A cooperating side's leader
 * may take Tactics synergy (p365).
 * @param {object} conflict
 * @param {string} side
 * @param {number|null} [twist]
 */
export async function rollForSide(conflict, side, twist = null) {
	const actor = sideRoller(conflict, side);
	if (!actor) return conflictAction("flatRoll", { id: conflict.id, side });
	const { skill, check, attribute, tags } = sideCheck(conflict, side, twist);
	const { modifier, error } = sideModifiers(conflict, side);
	return rollSkillCheck(actor, skill, {
		check: check ?? "",
		attribute,
		conflict: {
			id: conflict.id, round: conflict.round, side, modifier, error, tags,
			// A seductive NPC's +4 in a seduction (p452).
			type: conflict.type,
			synergy: sideHelpers(conflict, side).length ? ["tactics"] : []
		}
	});
}

/**
 * Roll a helper's cooperative check (p93): the leader's own check, with the
 * round's modifiers, against the leader's result − 10 (at least 15).
 * @param {object} conflict
 * @param {string} side
 * @param {string} uuid The helper.
 */
export async function rollForHelper(conflict, side, uuid) {
	const actor = actorOf(uuid);
	const leader = readRoll(conflict, side);
	if (!actor || !leader) return warn("spycraft.conflict.leaderFirst");
	// The leader's own skill carries the conflict's tags; a Strategy's or Twist's other skill carries none.
	const own = sideCheck(conflict, side);
	const tags = leader.check ? null : (leader.skill === own.skill ? own.tags : []);
	const { modifier, error } = sideModifiers(conflict, side);
	const help = sideHelp({ leaderResult: leader.baseResult ?? leader.result, helpers: [] });
	return rollSkillCheck(actor, leader.skill, {
		check: leader.check ?? "",
		attribute: leader.attribute,
		dc: help.helperDc,
		conflict: { id: conflict.id, round: conflict.round, side, prompt: helpId(uuid), role: "helper", modifier, error, tags }
	});
}

/**
 * Roll the check a prompt calls for: a Crisis check or save, or a Trace,
 * Probe, Conspiracy or Profile check, at its DC.
 * @param {object} conflict
 * @param {object} prompt
 * @param {string} [save] For a brainwashing Crisis: "fortitude" or "will".
 */
export async function rollForPrompt(conflict, prompt, save) {
	const actor = actorOf(conflict.sides[prompt.side].roller);
	if (!actor) return conflictAction("promptFlat", { id: conflict.id, prompt: prompt.id });
	const link = { id: conflict.id, round: conflict.round, side: prompt.side, prompt: prompt.id };
	const reason = t(`spycraft.conflict.prompts.${prompt.kind}`);
	if (prompt.kind === "crisis") {
		const rolled = crisisCheck(conflict, roleOf(conflict, prompt.side));
		if (rolled.saves) return rollSave(actor, save ?? "will", { dc: prompt.dc, reason, conflict: link });
		const { skill, check, attribute } = rolled.maneuver ? sideCheck({ ...conflict, strategies: {} }, prompt.side) : rolled;
		return rollSkillCheck(actor, skill, { check: check ?? "", attribute, dc: prompt.dc, conflict: link });
	}
	const checks = {
		trace: { skill: "computers", attribute: "int" },
		probe: { skill: "computers", attribute: "int" },
		conspiracy: { skill: "impress", attribute: "cha" },
		profile: { skill: "investigation", check: "canvassArea", attribute: null }
	};
	const { skill, check = null, attribute } = checks[prompt.kind];
	return rollSkillCheck(actor, skill, { check: check ?? "", attribute, dc: prompt.dc, conflict: { ...link, tags: PROMPT_TAGS[prompt.kind] ?? null } });
}

// ---------- Running an action on the active GM ----------

/**
 * The core commands an Advantage left a side this round (p375), the computer they're on, and who runs them.
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @param {User} [user=game.user]
 * @returns {{count: number, computer: string, actor: string}}
 */
export function commandsLeft(id, side, grant, user = game.user) {
	const conflict = getConflict(id);
	if (conflict?.type !== "hacking" || conflict.status !== "active" || !SIDES.includes(side) || !controlsSide(conflict, side, user)) {
		return { count: 0, computer: "", actor: "" };
	}
	return { count: conflict.sides[side].commands?.[grant] ?? 0, computer: conflict.sides[otherSide(side)].computer ?? "", actor: conflict.sides[side].roller ?? "" };
}

/**
 * Spend one of a side's core commands, on the active GM's client. GM only.
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @param {User} user Who asked.
 * @returns {Promise<{spent: boolean}>}
 */
export const spendCommand = (id, side, grant, user) => runAction("spendCommand", { id, side, grant }, user);

/**
 * Run a conflict action, here if this is the active GM's client, otherwise
 * by asking the active GM.
 * @param {string} action A key of HANDLERS.
 * @param {object} data
 * @returns {Promise<unknown>}
 */
export async function conflictAction(action, data) {
	if (game.users.activeGM === game.user) return runAction(action, data, game.user);
	const answer = await askActiveGm(QUERY, { ...data, action }, "spycraft.conflict.needsGM");
	if (answer?.warning) warn(answer.warning);
	return answer;
}

/** The last action queued on this client: each one waits for the one before. */
let actionQueue = Promise.resolve();

/**
 * Run a task after every task queued before it. Handlers read a conflict, await,
 * then save their copy, so two at once would overwrite each other's changes.
 * @param {() => Promise<unknown>} task
 * @returns {Promise<unknown>}
 */
function queued(task) {
	const run = actionQueue.then(task);
	actionQueue = run.catch(() => {});
	return run;
}

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 */
const runAction = (action, data, user) => queued(() => runQueuedAction(action, data, user));

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 */
async function runQueuedAction(action, data, user) {
	const handler = HANDLERS[action];
	if (!handler) return null;
	if (handler.gm && !user.isGM) return { warning: "spycraft.conflict.gmOnly" };
	const conflict = handler.create ? null : getConflict(data.id);
	if (!handler.create && !conflict) return { warning: "spycraft.conflict.gone" };
	const answer = await handler.run(conflict, data, user);
	if (answer?.warning && user === game.user) warn(answer.warning);
	return answer ?? null;
}

/**
 * Save conflicts, in one write.
 * @param {...object} conflicts
 */
async function save(...conflicts) {
	// The Room's ease is worked out afresh for each copy read (withRoomEase), never kept.
	const stored = (conflict) => {
		const copy = { ...conflict };
		delete copy.roomEase;
		return copy;
	};
	await setSetting(SETTINGS.conflicts, { ...allConflicts(), ...Object.fromEntries(conflicts.map((conflict) => [conflict.id, stored(conflict)])) });
}

/**
 * Post a conflict card.
 * @param {object} conflict
 * @param {object} context title and lines ({text, tone}).
 */
async function postConflictCard(conflict, { title, lines = [], advantages = [] }) {
	const content = await renderCard("conflict-card", {
		name: conflict.name,
		type: t(`spycraft.conflict.types.${conflict.type}`),
		title,
		lines: lines.map(({ text, tone }) => toneLine(text, tone)),
		advantages
	});
	return postCard(null, content, { mode: "public", flags: { conflictCard: { id: conflict.id } } });
}

/**
 * A side's name with its role: "Kevin (Predator)".
 * @param {object} conflict
 * @param {string} side
 * @returns {string}
 */
export function sideName(conflict, side) {
	return t("spycraft.conflict.sideName", { name: conflict.sides[side].label, role: t(`spycraft.conflict.roles.${roleOf(conflict, side)}`) });
}

/**
 * A round's length as words.
 * @param {number|null} seconds
 * @returns {string}
 */
export function durationLabel(seconds) {
	return seconds == null ? "—" : localizeMessage(durationMessage(seconds));
}

/**
 * An Advantage as the card lists it: its name, how many times, and what that comes to.
 * @param {string} type
 * @param {string} key
 * @param {number} count
 * @returns {{name: string, count: number, text: string}}
 */
export function advantageEntry(type, key, count) {
	const message = advantageMessage(type, key, count, (entry) => game.i18n.has(entry));
	return { name: t(message.name), count, text: t(message.text, message.data) };
}

// ---------- Changes to documents ----------

/**
 * A side's cover identities (p236): gear named as one, with a Power Rating,
 * on any of its characters, and not yet blown.
 * @param {object} side
 * @returns {{id: string, rating: number, owner: string}[]}
 */
function coverItemsOf(side) {
	return charactersOf(side).flatMap((actor) => actor.items
		.filter((item) => /cover identity/i.test(item.name) && !item.getFlag(SYSTEM_ID, "blown"))
		.map((item) => ({ id: item.uuid, rating: Number.parseInt(item.system.powerRating, 10), owner: actor.uuid }))
		.filter((entry) => Number.isFinite(entry.rating)));
}

/**
 * A change waiting for the GM.
 * @param {string} kind "cover", "disposition", "note", "site", "intel", "intelNote" or "relocate".
 * @param {string} text What it does, in words.
 * @param {object} data What applying it needs.
 * @returns {object}
 */
const change = (kind, text, data) => ({ id: foundry.utils.randomID(), kind, text, status: "", ...data });

/**
 * The changes to cover identity items a Shred, Fade or blowing every identity makes (p372, p379–381, p387).
 * @param {object} side
 * @param {object} options
 * @param {number} [options.shred=0]
 * @param {number} [options.fade=0]
 * @param {boolean} [options.blowAll=false]
 * @returns {object[]}
 */
function coverChanges(side, { shred = 0, fade = 0, blowAll = false }) {
	const items = coverItemsOf(side);
	const name = (id) => actorOf(items.find((entry) => entry.id === id)?.owner)?.name ?? side.label;
	const entries = [];
	const shredded = blowAll ? items.map((entry) => ({ id: entry.id, from: entry.rating, to: 0, blown: true })) : shred ? shredIdentities(items, shred) : [];
	for (const entry of shredded) {
		const text = entry.blown ? t("spycraft.conflict.changes.coverBlown", { name: name(entry.id), from: entry.from })
			: t("spycraft.conflict.changes.cover", { name: name(entry.id), from: entry.from, to: entry.to });
		entries.push(change("cover", text, { item: entry.id, to: entry.to, blown: entry.blown }));
	}
	if (fade) {
		const { change: raised, create } = fadeIdentities(items, fade);
		if (raised) entries.push(change("cover", t("spycraft.conflict.changes.cover", { name: name(raised.id), from: raised.from, to: raised.to }), { item: raised.id, to: raised.to, blown: false }));
		const owner = actorOf(side.roller);
		if (create && owner) entries.push(change("cover", t("spycraft.conflict.changes.coverNew", { name: owner.name, rating: create }), { owner: owner.uuid, to: create, blown: false }));
	}
	return entries;
}

/**
 * The changes to NPCs' dispositions toward the agents of the other side: a
 * shift that stops at a limit, or a grade set outright (p383, p389, p459).
 * A shift that `lasts` only until the scene or mission ends is undone then.
 * @param {object} conflict
 * @param {object} shift {from, toward} roles, and `steps` and `limit`, or `grade`; and `lasts`.
 * @returns {object[]}
 */
function dispositionChanges(conflict, { from, toward, steps = 0, limit = null, grade = null, lasts = null }) {
	const npcs = charactersOf(conflict.sides[sideOf(conflict, from)]).filter((actor) => actor.type === "npc" && !actor.system.dispositionImmune);
	const agents = charactersOf(conflict.sides[sideOf(conflict, toward)]).filter((actor) => actor.type === "agent");
	return npcs.flatMap((npc) => agents.flatMap((agent) => {
		const current = npc.system.dispositionToward(agent.id);
		const to = grade ?? limitedShift(current, steps, limit);
		if (to === current) return [];
		return [change("disposition", t("spycraft.conflict.changes.disposition", {
			name: npc.name, agent: agent.name, from: t(`spycraft.disposition.grades.${current}`), to: t(`spycraft.disposition.grades.${to}`)
		}), { npc: npc.uuid, agent: agent.id, to, force: Boolean(grade), lasts })];
	}));
}

/**
 * A line for an actor's notes.
 * @param {Actor|null} actor
 * @param {string} key A localization key under spycraft.conflict.changes.
 * @param {object} data
 * @returns {object[]}
 */
function noteChange(actor, key, data) {
	if (!actor) return [];
	const text = t(`spycraft.conflict.changes.${key}`, { name: actor.name, ...data });
	return [change("note", text, { actor: actor.uuid, note: text })];
}

/**
 * @param {string} key An Advantage.
 * @param {number} count
 * @returns {string} "Intelligence ×2".
 */
const advantageTitle = (key, count) => `${t(`spycraft.conflict.advantages.${key}`)} ×${count}`;

/**
 * What every change an information Advantage makes carries: the pieces learned, by whom, and where from.
 * @param {object} conflict
 * @param {string} key
 * @param {number} count
 * @param {string} learner The side that learns.
 * @returns {{advantage: string, pieces: number, knowers: string[], title: string, source: string, who: string}}
 */
function intelBase(conflict, key, count, learner) {
	return {
		advantage: key, pieces: intelPieces(conflict.type, key, count), knowers: knowersOf(conflict.sides[learner]),
		title: advantageTitle(key, count), source: conflict.name, who: sideName(conflict, learner)
	};
}

/**
 * What an information Advantage reveals, waiting for the GC to pick the
 * facts (p372, p379–381): an organization's secrets, from the side whose
 * organization it's about to the other side. Without an organization to
 * read, the GC writes down what was learned.
 * @param {object} conflict
 * @param {string} key
 * @param {number} count
 * @param {string} sourceSide The side whose organization gives the secrets away.
 * @returns {object}
 */
function intelChange(conflict, key, count, sourceSide) {
	const organization = actorOf(conflict.sides[sourceSide].organization);
	const base = intelBase(conflict, key, count, otherSide(sourceSide));
	const { pieces, title, who } = base;
	if (organization?.type !== "organization") {
		const about = conflict.sides[sourceSide].label;
		return change("intelNote", t("spycraft.intel.changes.note", { title, name: who, count: pieces }), {
			...base, hint: t("spycraft.intel.note.secrets", { name: who, count: pieces, about })
		});
	}
	return change("intel", t("spycraft.intel.changes.reveal", { title, name: who, count: pieces, organization: organization.name }), {
		...base, organization: organization.uuid, kinds: intelKinds(conflict.type, key)
	});
}

/**
 * What the winner of a free-form information Advantage learned, for the GC
 * to write down: Slip's clues and secrets (p372, p384, p388) or the files
 * Extract File copied (p375).
 * @param {object} conflict
 * @param {string} key
 * @param {number} count
 * @param {string} winnerSide
 * @returns {object}
 */
function noteIntelChange(conflict, key, count, winnerSide) {
	const base = intelBase(conflict, key, count, winnerSide);
	const { pieces, title, who } = base;
	return change("intelNote", t("spycraft.intel.changes.note", { title, name: who, count: pieces }), {
		...base, hint: t(`spycraft.intel.note.${key}`, { ...advantageNumbers(conflict.type, key, count), count: pieces, from: conflict.sides[otherSide(winnerSide)].label })
	});
}

/**
 * What a round's Advantages change beyond the tracker (p369–390): cover
 * identities, dispositions, memories noted on the characters, what a side
 * learns (module/actions/intel.js), and an infiltrated organization's Sites.
 * @param {object} conflict The conflict the round was fought in.
 * @param {string} winnerSide
 * @param {Record<string, number>} counts
 * @returns {object[]}
 */
function advantageChanges(conflict, winnerSide, counts) {
	const winner = roleOf(conflict, winnerSide);
	const loserSide = otherSide(winnerSide);
	const entries = [];
	if (counts.shred) entries.push(...coverChanges(conflict.sides[loserSide], { shred: counts.shred }));
	if (counts.fade) entries.push(...coverChanges(conflict.sides[winnerSide], { fade: counts.fade }));
	for (const key of ["charm", "disappoint"]) {
		const shift = dispositionShift(conflict.type, key, counts[key] ?? 0, winner);
		if (shift) entries.push(...dispositionChanges(conflict, shift));
	}
	const preySide = conflict.sides[sideOf(conflict, "prey")];
	const predatorSide = conflict.sides[sideOf(conflict, "predator")];
	if (counts.alterMemory) {
		for (const actor of charactersOf(preySide)) entries.push(...noteChange(actor, "memory", { count: counts.alterMemory, conflict: conflict.name }));
	}
	for (const [key, { about }] of Object.entries(INTEL_ADVANTAGES)) {
		if (counts[key] && intelKinds(conflict.type, key).length) entries.push(intelChange(conflict, key, counts[key], about === "winner" ? winnerSide : loserSide));
	}
	for (const key of Object.keys(INTEL_NOTES)) if (counts[key]) entries.push(noteIntelChange(conflict, key, counts[key], winnerSide));
	const organization = actorOf(preySide.organization);
	if (organization) {
		if (counts.raid) entries.push(change("site", t("spycraft.conflict.changes.raid", { name: organization.name }), { organization: organization.uuid }));
		if (counts.relocate) {
			const pieces = advantageNumbers(conflict.type, "relocate", counts.relocate).sites;
			entries.push(change("relocate", t("spycraft.conflict.changes.relocate", { name: organization.name, count: pieces, from: predatorSide.label }), {
				organization: organization.uuid, knowers: knowersOf(predatorSide), owners: knowersOf(preySide), pieces,
				title: advantageTitle("relocate", counts.relocate), source: conflict.name
			}));
		}
	}
	return entries;
}

/**
 * What every effect a side wins carries: who holds it, the conflict it came from, and the names to show.
 * @param {object} conflict
 * @param {string} sideKey
 * @returns {{by: string[], source: string, labels: {by: string, organization: string}}}
 */
function effectBase(conflict, sideKey) {
	const side = conflict.sides[sideKey];
	const other = conflict.sides[otherSide(sideKey)];
	return {
		by: knowersOf(side), organization: other.organization ?? "", source: conflict.name,
		labels: { by: side.label, organization: actorOf(other.organization)?.name ?? other.label }
	};
}

/**
 * What an Advantage leaves behind for the rest of the mission (p379): an
 * infiltrator's hours at an unwatched terminal, or unobserved.
 * @param {object} conflict
 * @param {string} winnerSide
 * @param {Record<string, number>} counts
 * @returns {object[]}
 */
function lastingEffects(conflict, winnerSide, counts) {
	const base = effectBase(conflict, winnerSide);
	const effects = [];
	if (counts.accessPoint) effects.push({ kind: "accessPoint", hours: advantageNumbers(conflict.type, "accessPoint", counts.accessPoint).hours, ...base });
	if (counts.freeTime) {
		effects.push({
			kind: "freeTime",
			hours: advantageNumbers(conflict.type, "freeTime", counts.freeTime).hours,
			dc: freeTimeDc(infiltratedOrganization(conflict).goals),
			// A late return that fails unmasks the infiltrator in this infiltration (p379).
			conflictId: conflict.id,
			...base
		});
	}
	return effects;
}

/**
 * A hack's invader, defender and the defender's computer, as intel effects key them.
 * @param {object} conflict
 * @returns {{predator: string[], prey: string[], system: string}}
 */
function hackParties(conflict) {
	const prey = conflict.sides[sideOf(conflict, "prey")];
	return {
		predator: hackParty(conflict.sides[sideOf(conflict, "predator")]), prey: hackParty(prey), system: systemKey(prey),
		legacy: legacySystemKey(prey), computer: prey.computer ?? "", organization: prey.organization ?? ""
	};
}

/**
 * Whether a new conflict is barred: its Prey won one like it against this Predator this mission (p372, p376, p381).
 * @param {object} conflict
 * @returns {object|null} The bar.
 */
const conflictBarred = (conflict) => barredBy(intelEffects(), conflict.type, hackParties(conflict));

/**
 * What a finished hack does to the effects that outlast it (p375–376, p379): the winner's control of the system, and
 * the hours of an Access Point it was hacked through, less those spent.
 * @param {object[]} effects
 * @param {object} conflict
 * @param {"predator"|"prey"|null} winner
 * @returns {object[]}
 */
function hackEndingSettled(effects, conflict, winner) {
	const parties = hackParties(conflict);
	const point = conflict.setup?.accessPoint;
	const spent = (conflict.elapsed ?? 0) + (conflict.duration ?? 0);
	return controlSettled(hackSettled(effects, conflict.setup, parties), winner, parties).flatMap((entry) => {
		if (!point || entry.id !== point.id) return [entry];
		const hours = accessPointLeft(point.hours, spent);
		return hours > 0 ? [{ ...entry, hours }] : [];
	});
}

/**
 * The effects a finished conflict's winner sets (p372, p376, p381): a hacker's control of the system, and a Prey's
 * bar on the Predator trying again this mission.
 * @param {object} conflict
 * @param {"predator"|"prey"|null} winner
 * @returns {object[]}
 */
function endingEffects(conflict, winner) {
	const parties = hackParties(conflict);
	const predator = conflict.sides[sideOf(conflict, "predator")];
	const prey = conflict.sides[sideOf(conflict, "prey")];
	const target = conflict.type === "infiltration" ? actorOf(prey.organization)?.name ?? prey.label : prey.label;
	const effects = [];
	const control = conflict.type === "hacking" ? hackControl(winner, parties) : null;
	if (control) {
		const computer = actorOf(control.computer);
		effects.push({ ...control, source: conflict.name, labels: { by: predator.label, system: computer ? `${computer.name} (${prey.label})` : prey.label } });
	}
	// An interrogator who cracks the Prey starts 2 lower against them later this mission (p384).
	const cracked = crackedEffect(conflict.type, winner, parties);
	if (cracked) effects.push({ ...cracked, source: conflict.name, labels: { by: predator.label, against: prey.label } });
	const bar = conflictBar(conflict.type, winner, parties);
	if (bar) {
		effects.push({
			...bar, source: conflict.name,
			labels: { by: prey.label, against: predator.label, target, conflict: t(`spycraft.conflict.types.${conflict.type}`) }
		});
	}
	return effects;
}

/**
 * What a finished hack leaves (p375): the invader's back door in the
 * defender's computer, and the defender's silhouettes of the invader.
 * @param {object} conflict
 * @returns {object[]}
 */
function hackEffects(conflict) {
	if (conflict.type !== "hacking") return [];
	const predator = conflict.sides[sideOf(conflict, "predator")];
	const prey = conflict.sides[sideOf(conflict, "prey")];
	return hackCarryOvers(conflict.setup, hackParties(conflict)).map((effect) => ({
		...effect,
		source: conflict.name,
		labels: { by: (effect.kind === "backDoor" ? predator : prey).label, against: predator.label, system: prey.label }
	}));
}

/**
 * What an ending changes beyond the tracker (p372, p381, p389): a seduction's
 * final disposition, a brainwashed Prey's lost memory of it, and an unmasked
 * infiltrator's blown cover identities.
 * @param {object} conflict
 * @param {string} winnerSide The winning side, or "none".
 * @returns {object[]}
 */
function endingChanges(conflict, winnerSide) {
	if (!SIDES.includes(winnerSide)) return [];
	const winner = roleOf(conflict, winnerSide);
	const entries = [];
	const grade = endingDisposition(conflict.type, winner);
	if (grade) entries.push(...dispositionChanges(conflict, { from: "prey", toward: "predator", grade }));
	if (conflict.type === "brainwashing" && winner === "predator") {
		for (const actor of charactersOf(conflict.sides[sideOf(conflict, "prey")])) entries.push(...noteChange(actor, "brainwashed", { conflict: conflict.name }));
	}
	if (conflict.type === "infiltration" && winner === "prey") entries.push(...coverChanges(conflict.sides[sideOf(conflict, "predator")], { blowAll: true }));
	// A successful infiltrator learns every Rating and goal, the standard characters' statistics and the special ones' code names (p381).
	const organization = conflict.type === "infiltration" && winner === "predator" ? actorOf(conflict.sides[otherSide(winnerSide)].organization) : null;
	if (organization?.type === "organization") {
		const who = sideName(conflict, winnerSide);
		entries.push(change("intel", t("spycraft.intel.changes.infiltrated", { name: who, organization: organization.name }), {
			organization: organization.uuid, knowers: knowersOf(conflict.sides[winnerSide]), kinds: INFILTRATION_WIN, all: true,
			title: t("spycraft.intel.infiltratedTitle"), source: conflict.name, who
		}));
	}
	return entries;
}

/**
 * Apply one waiting change. GM only.
 * @param {object} entry
 * @returns {Promise<boolean>} Whether it was applied.
 */
async function applyChange(entry) {
	switch (entry.kind) {
		case "cover": {
			if (entry.owner) {
				const owner = actorOf(entry.owner);
				if (!owner) return false;
				await owner.createEmbeddedDocuments("Item", [{
					name: t("spycraft.conflict.coverName"), type: "gear", img: "icons/tools/tech/camera.webp",
					system: { category: "T", powerRating: String(entry.to), source: "Spycraft 2.0 Rulebook p236" }
				}]);
				return true;
			}
			const item = actorOf(entry.item);
			if (!item) return false;
			await item.update({ "system.powerRating": String(Math.max(0, entry.to)), ...(entry.blown ? { [`flags.${SYSTEM_ID}.blown`]: true } : {}) });
			return true;
		}
		case "disposition": {
			const npc = actorOf(entry.npc);
			if (!npc) return false;
			await setDisposition(npc, entry.agent, entry.to, { force: entry.force, lasts: entry.lasts ?? null });
			return true;
		}
		case "note": {
			const actor = actorOf(entry.actor);
			if (!actor) return false;
			const escaped = foundry.utils.escapeHTML(entry.note);
			await actor.update({ "system.notes": `${actor.system.notes ?? ""}<p>${escaped}</p>` });
			return true;
		}
		case "site": {
			const organization = actorOf(entry.organization);
			const sites = foundry.utils.deepClone(organization?.system._source.sites ?? []);
			const open = sites.map((site, index) => ({ site, index })).filter(({ site }) => site.operational);
			if (!open.length) {
				warn("spycraft.conflict.noSites", { name: organization?.name ?? "" });
				return false;
			}
			const choice = await chooseOption({
				title: t("spycraft.conflict.advantages.raid"),
				label: t("spycraft.conflict.siteToLose"),
				options: open.map(({ site, index }) => ({ value: index, label: site.name || t(`spycraft.organization.sites.${site.key}`) })),
				ok: t("spycraft.conflict.applyChange")
			});
			if (choice === null) return false;
			sites[Number(choice)].operational = false;
			await organization.update({ "system.sites": sites });
			return true;
		}
		// The GC picks the facts an information Advantage or an infiltrator's win reveals (module/actions/intel.js).
		case "intel": {
			const organization = actorOf(entry.organization);
			if (!organization) return false;
			return revealIntel(organization, entry.knowers ?? [], {
				kinds: entry.kinds ?? [], pieces: entry.pieces ?? 1, all: Boolean(entry.all), title: entry.title, source: entry.source, who: entry.who
			});
		}
		case "intelNote":
			return writeIntelNote({ knowers: entry.knowers ?? [], title: entry.title, hint: entry.hint, source: entry.source, who: entry.who });
		case "relocate": {
			const organization = actorOf(entry.organization);
			if (!organization) return false;
			return relocateIntel(organization, entry.knowers ?? [], entry.pieces ?? 1, { title: entry.title, owners: entry.owners ?? [], source: entry.source });
		}
		case "conspiracy":
			return applyConspiracy(entry);
		default:
			return false;
	}
}

/**
 * The change a passed Conspiracy check waits on (p379): the GC picks which of the organization's standard characters
 * or squads of minions the Predator turned, 1 for each Conspiracy.
 * @param {object} conflict
 * @param {object} prompt The Conspiracy's prompt.
 * @param {Actor} organization
 * @returns {object}
 */
function conspiracyChange(conflict, prompt, organization) {
	const side = conflict.sides[prompt.side];
	const targets = prompt.targets ?? 1;
	return change("conspiracy", t("spycraft.conflict.changes.conspiracy", { name: side.label, count: targets, organization: organization.name }), {
		organization: organization.uuid, targets, agents: charactersOf(side).filter((actor) => actor.type === "agent").map((actor) => actor.id),
		effect: effectBase(conflict, prompt.side)
	});
}

/**
 * Turn the characters the GC picks (p379): their disposition toward the Predator's agents becomes neutral, and they
 * stay out of the organization's fights and chases for the mission.
 * @param {object} entry The change.
 * @returns {Promise<boolean>}
 */
async function applyConspiracy(entry) {
	const organization = actorOf(entry.organization);
	if (!organization) return false;
	const effects = intelEffects();
	const candidates = membersOf(organization).filter((actor) => actor.type === "npc" && !actor.system.special && !turnedCharacter(actor, effects));
	if (!candidates.length) {
		warn("spycraft.conflict.noneToTurn", { name: organization.name });
		return false;
	}
	const picked = await chooseMany({
		title: t("spycraft.conflict.advantages.conspiracy"),
		icon: "fa-solid fa-user-secret",
		hint: t("spycraft.conflict.turnHint", { count: entry.targets, organization: organization.name }),
		entries: candidates.map((actor) => ({ id: actor.id, label: actor.name })),
		ok: t("spycraft.conflict.applyChange")
	});
	if (!picked?.size) return false;
	if (picked.size > entry.targets) {
		warn("spycraft.conflict.turnTooMany", { count: entry.targets });
		return false;
	}
	const turned = candidates.filter((actor) => picked.has(actor.id));
	// One update per NPC, toward every agent.
	await Promise.all(turned.map((npc) => setDispositions(npc, entry.agents ?? [], "neutral", { force: true })));
	await addEffects([{
		kind: "conspiracy", targets: turned.length, turned: turned.map((actor) => actor.uuid), ...entry.effect,
		labels: { ...entry.effect?.labels, names: turned.map((actor) => actor.name).join(", ") }
	}]);
	return true;
}

// ---------- Endings ----------

/**
 * @typedef {object} Ending
 * @property {string} winner  The winning side, or "none".
 * @property {string} [reason] A localization key for why.
 */

/**
 * How the conflict ends if the Lead or a manhunt's publicity decides it (p365, p384).
 * @param {object} conflict
 * @returns {Ending|null}
 */
function leadEnding(conflict) {
	const role = conflictWinner(conflict);
	if (!role) return null;
	const publicity = conflict.type === "manhunt" && role === "prey" && conflict.lead < LEAD_MAX;
	return { winner: sideOf(conflict, role), reason: publicity ? "spycraft.conflict.calledOff" : "spycraft.conflict.leadDecides" };
}

/**
 * Mark a conflict ended (p365), to be saved with the rest of an action's
 * changes, with what the ending does to documents waiting for the GM.
 * @param {object} conflict
 * @param {string} winner The winning side, or "none".
 */
function markEnded(conflict, winner) {
	conflict.status = "ended";
	conflict.winner = winner;
	conflict.step = "outside";
	conflict.changes = [...(conflict.changes ?? []), ...endingChanges(conflict, winner)];
}

/**
 * Post the card that ends a conflict. A chase a manhunt's Chase started
 * decides the manhunt too (p387).
 * @param {object} conflict
 * @param {Ending} ending
 */
async function postEnding(conflict, { winner, reason }) {
	const lines = [];
	if (reason) lines.push({ text: t(reason) });
	if (winner === "none") lines.push({ text: t("spycraft.conflict.noWinner") });
	else {
		const role = roleOf(conflict, winner);
		lines.push({ text: t("spycraft.conflict.won", { name: sideName(conflict, winner) }), tone: "good" });
		lines.push({ text: t(`spycraft.conflict.endings.${conflict.type}.${role}`) });
	}
	await postConflictCard(conflict, { title: t("spycraft.conflict.ended"), lines });
	const winnerRole = SIDES.includes(winner) ? roleOf(conflict, winner) : null;
	// A hack's back door and silhouettes outlast it, and those it wiped out are gone (p375). Its winner holds the
	// system, and an Access Point it went through keeps the hours left (p376, p379).
	if (conflict.type === "hacking") await settleEffects((effects) => hackEndingSettled(effects, conflict, winnerRole), [...hackEffects(conflict), ...endingEffects(conflict, winnerRole)]);
	// A Prey who holds out bars the Predator from trying again this mission (p372, p381).
	else await addEffects(endingEffects(conflict, winnerRole));
	const parent = conflict.parent ? getConflict(conflict.parent.id) : null;
	if (parent?.status === "active" && winner !== "none") await finish(parent, conflict.parent.sides[winner], "spycraft.conflict.chaseDecides");
	await endLasting(conflict, winnerRole);
}

// ---------- What an Advantage starts outside the round (M50) ----------

/**
 * The Prey gains action dice as many as the Lead, which only bring a Surprise Chase, Surprise Combat or Wanted event
 * on the Predator (p379–380): a Raid's escape, a lost Showdown, a failed Free Time Bluff. GM only.
 * @param {object} conflict
 * @param {string} reason A localization key for what gave them.
 */
async function earmarkDice(conflict, reason) {
	const predator = conflict.sides[sideOf(conflict, "predator")];
	await postEarmarkedDice({ dice: earmarkedDice(conflict.lead), target: actorOf(predator.roller), label: predator.label, reason });
}

/**
 * Give a lasting seduction more rounds (p60, p379): one waiting starts the first of them.
 * @param {object} conflict
 * @param {number} count
 */
async function giveRounds(conflict, count) {
	const { lasting, start } = grantLasting(conflict.lasting, count, conflict.step === "held");
	conflict.lasting = lasting;
	if (start) {
		conflict.step = "choose";
		conflict.duration = roundLength(conflict);
	}
	await save(conflict);
	await postConflictCard(conflict, { title: t("spycraft.conflict.roundTitle", { round: conflict.round }), lines: [{ text: t("spycraft.conflictScenes.roundsGiven", { count }) }] });
}

/**
 * Each Convert begins or continues the organization's seduction of the infiltrator, a round each (p379). The
 * organization rolls 2 × its Image or Tools Rating, whichever is higher, for Impress and every other skill.
 * @param {object} infiltration
 * @param {number} count
 */
async function convertRounds(infiltration, count) {
	const running = convertOf(infiltration.id);
	if (running) return giveRounds(running, count);
	const prey = infiltration.sides[sideOf(infiltration, "prey")];
	const predator = infiltration.sides[sideOf(infiltration, "predator")];
	const organization = actorOf(prey.organization);
	const seduction = buildConflict({
		type: "seduction",
		name: t("spycraft.conflictScenes.convertName", { name: infiltration.name }),
		sides: {
			a: { actors: organization ? [organization.uuid] : [], label: organization?.name ?? prey.label, bonus: convertBonus(prey.org) },
			b: { actors: predator.actors, roller: predator.roller, label: predator.label }
		}
	});
	// A Prey who saw through one seduction can't be seduced by the same Predator again this mission (p390).
	if (conflictBarred(seduction)) {
		await postConflictCard(infiltration, { title: t("spycraft.conflict.advantages.convert"), lines: [{ text: t("spycraft.conflictScenes.convertBarred"), tone: "bad" }] });
		return null;
	}
	seduction.lasting = startLasting("convert", count, { parent: infiltration.id });
	await save(seduction);
	await postConflictCard(seduction, {
		title: t("spycraft.conflict.begins"),
		lines: [
			{ text: t("spycraft.conflictScenes.convertBegins", { name: seduction.sides.a.label, target: predator.label, bonus: seduction.sides.a.bonus }) },
			{ text: t("spycraft.conflict.startingLead", { lead: seduction.lead }) }
		]
	});
	return null;
}

/**
 * What a lasting seduction's end, or its source's, does (p60–61, p379): a Romance completes or fails its Subplot, a
 * Convert the organization wins leaves the infiltrator its servant for the mission, and an infiltration's end ends
 * the Convert it started.
 * @param {object} conflict The conflict that ended.
 * @param {"predator"|"prey"|null} winnerRole
 */
async function endLasting(conflict, winnerRole) {
	const lasting = conflict.lasting;
	if (lasting?.kind === "romance") {
		const result = romanceEnding(winnerRole);
		const item = result ? fromUuidSync(lasting.subplot) : null;
		if (item) await item.update({ [`system.${result}`]: true });
	}
	if (lasting?.kind === "convert" && winnerRole === "predator") {
		const organization = conflict.sides[sideOf(conflict, "predator")];
		const servant = conflict.sides[sideOf(conflict, "prey")];
		await addEffects([{
			kind: "converted", by: knowersOf(organization), against: charactersOf(servant).map((actor) => actor.uuid),
			dc: flatBonus(conflict, sideOf(conflict, "predator")), source: conflict.name,
			labels: { by: organization.label, against: servant.label }
		}]);
	}
	// The Convert an infiltration started can't go on without it (p379).
	const convert = convertOf(conflict.id);
	if (convert) await finish(convert, "none", "spycraft.conflictScenes.convertOver");
}

/**
 * The active Convert an infiltration started (p379). It starts only one.
 * @param {string} parentId
 * @returns {object|undefined}
 */
const convertOf = (parentId) => Object.values(allConflicts())
	.find((entry) => entry.status === "active" && entry.lasting?.kind === "convert" && entry.lasting.parent === parentId);

/**
 * End a conflict now.
 * @param {object} conflict
 * @param {string} winner The winning side, or "none".
 * @param {string} [reason] A localization key for why.
 */
async function finish(conflict, winner, reason) {
	markEnded(conflict, winner);
	await save(conflict);
	await postEnding(conflict, { winner, reason });
}

// ---------- Setting up ----------

/**
 * A side from the actors taking part, with what can be read from them. An
 * organization among them, or else the roller's own, gives the side its
 * Ratings (p391); it never rolls. Every other character helps the one who
 * rolls (p365).
 * @param {string} type
 * @param {object} input {actors, roller, label, bonus}
 * @returns {object}
 */
function buildSide(type, { actors = [], roller = "", label = "", bonus = 0 }) {
	const all = actors.map(actorOf).filter(Boolean);
	// A character a Conspiracy turned stays out of any chase on the organization's behalf this mission (p379).
	const effects = type === "chase" ? intelEffects() : [];
	const turned = type === "chase" ? all.filter((actor) => turnedCharacter(actor, effects)) : [];
	for (const actor of turned) warn("spycraft.conflict.turnedOut", { name: actor.name });
	const found = all.filter((actor) => !turned.includes(actor));
	// A vehicle's driver rolls for it (p366).
	const vehicle = found.find((actor) => actor.type === "vehicle") ?? null;
	const driver = vehicle ? actorOf(vehicle.system.driver) : null;
	const uuids = [...new Set([...found.map((actor) => actor.uuid), ...(driver ? [driver.uuid] : [])])];
	const chosen = actorOf(roller);
	const rollerActor = (chosen?.system.isCharacter ? chosen : null) ?? driver ?? found.find((actor) => actor.system.isCharacter) ?? null;
	const organization = found.find((actor) => actor.type === "organization") ?? organizationOf(rollerActor);
	const ratings = organization?.system.ratings;
	const stats = { acceleration: null, turning: null, top: null, chaseClass: "foot", mode: "foot", computer: null, careerLevel: null };
	if (vehicle) {
		const system = vehicle.system;
		Object.assign(stats, {
			acceleration: system.acceleration ?? null,
			turning: system.turning ?? null,
			top: system.top ?? null,
			chaseClass: CHASE_CLASS_BY_VEHICLE[system.vehicleType] ?? "standardGround",
			// Crewed and capital scale vehicles maneuver with Tactics (p294).
			mode: chaseModeFor(system.vehicleType, (system.qualityList ?? []).some((quality) => quality.code === "CRW" || quality.code === "CAP"))
		});
	} else if (rollerActor?.system.attributes) {
		Object.assign(stats, footRatings(rollerActor.system.attributes.str.mod, rollerActor.system.attributes.dex.mod));
	}
	// The computer the roller hacks with or defends: their best working one, which a core command acts on (p278, p376).
	const computer = bestComputer(rollerActor);
	if (computer) stats.computer = computer.system.powerValue ?? 0;
	const side = {
		label: label.trim() || found.map((actor) => actor.name).join(", ") || t("spycraft.conflict.gcSide"),
		actors: uuids,
		roller: rollerActor?.uuid ?? "",
		helpers: found.filter((actor) => actor.system.isCharacter && actor !== rollerActor).map((actor) => actor.uuid),
		vehicle: vehicle?.uuid ?? "",
		computer: computer?.uuid ?? "",
		organization: organization?.uuid ?? "",
		bonus: Math.trunc(Number(bonus) || 0),
		stats,
		software: { trace: 0, probe: 0 },
		covers: [],
		org: Object.fromEntries(RATINGS.map((key) => [key, ratings?.[key] ?? null])),
		twist: 0,
		elude: 0,
		reserve: 0,
		favors: [],
		splinter: null
	};
	side.covers = coverItemsOf(side).map((entry) => entry.rating);
	return side;
}

/**
 * The starting Lead the rules suggest for a conflict as set up (p365–389),
 * held to 1–9 so the conflict can begin.
 * @param {object} conflict
 * @returns {{lead: number, impervious?: boolean}}
 */
export function suggestedLead(conflict) {
	const suggested = rulesLead(conflict);
	// Feats that move the start for their holder's role (Jackrabbit Start, Breaking Points, p194, p210).
	const shift = ROLES.reduce((sum, role) => sum + (conflictEffects(conflict, sideOf(conflict, role)).leadShift ?? 0), 0);
	return shift ? { ...suggested, lead: holdLead(suggested.lead + shift) } : suggested;
}

/**
 * The effects a side's roller's feats and abilities have in this conflict, for their role in it (module/rules/feat-rules.js).
 * @param {object} conflict
 * @param {string} sideKey
 * @returns {object}
 */
function conflictEffects(conflict, sideKey) {
	const actor = actorOf(conflict.sides[sideKey]?.roller);
	return ruleEffects(actorRules(actor), "actor", {
		conflict: { type: conflict.type, role: roleOf(conflict, sideKey) },
		// A chase side's vehicle, or none on foot, for rules that need one (Lane Dancer, Dash, p194).
		...(conflict.type === "chase" ? { driving: sideDriving(conflict.sides[sideKey]) } : {})
	}).effects;
}

/**
 * A chase with the roles whose feats ease its Maneuvering Room as `roomEase`, for their top MPH bonus and Crisis DC
 * (roomFor, module/rules/conflicts.js; Dash, Lane Dancer, p194). It's worked out once for this copy of the conflict,
 * so once for each render or action, which read their own copies; save() leaves it out.
 * @param {object} conflict Given its `roomEase`.
 * @returns {object} The conflict.
 */
function withRoomEase(conflict) {
	if (conflict.type === "chase" && !conflict.roomEase) {
		conflict.roomEase = Object.fromEntries(ROLES.map((role) => [role, Boolean(conflictEffects(conflict, sideOf(conflict, role)).roomEase)]));
	}
	return conflict;
}

/**
 * The starting Lead the conflict's own rules suggest, before feats.
 * @param {object} conflict
 * @returns {{lead: number, impervious?: boolean}}
 */
function rulesLead(conflict) {
	const setup = conflict.setup ?? {};
	const side = (role) => conflict.sides[sideOf(conflict, role)];
	const hold = (lead) => holdLead(lead ?? 5);
	switch (conflict.type) {
		case "chase":
			return { lead: chaseStartingLead(setup.room, side("predator").stats, side("prey").stats) };
		case "brainwashing": {
			const saves = actorOf(side("prey").roller)?.system.saves;
			if (!saves) return { lead: 5 };
			const result = brainwashStartingLead(saves.fortitude.base, saves.will.base);
			return { lead: hold(result.lead), impervious: result.impervious };
		}
		case "hacking":
			return { lead: hackStartingLead(setup.security ?? 5, setup.priorBackDoor ?? null) };
		case "infiltration":
			return { lead: hold(infiltrationStartingLead(setup.approach, infiltratedOrganization(conflict))) };
		case "interrogation": {
			// A Prey the same Predator cracked earlier this mission starts 2 lower (p384).
			const lead = interrogationStartingLead(setup.risk, setup.repeat);
			return { lead: crackedBefore(intelEffects(), hackParties(conflict)) ? crackedLead(lead) : lead };
		}
		case "manhunt":
			return { lead: MANHUNT_RADIUS[setup.radius] ?? 5 };
		case "seduction": {
			const levels = levelsOf(conflict);
			return { lead: seductionStartingLead(levels.predator, levels.prey) };
		}
		default:
			return { lead: 5 };
	}
}

/**
 * The combat a new chase runs alongside (p367): the one under way that any of its actors fights in.
 * @param {object} conflict
 * @returns {string} The combat's id, or "".
 */
function combatFor(conflict) {
	if (conflict.type !== "chase") return "";
	const actors = new Set(SIDES.flatMap((side) => conflict.sides[side].actors));
	const combat = game.combats.find((entry) => entry.started && entry.combatants.some((combatant) => actors.has(combatant.actor?.uuid)));
	return combat?.id ?? "";
}

/**
 * A new conflict.
 * @param {object} input {type, name, sides: {a, b}} with side a the Predator, and a `group` if it's one pair of several.
 * @returns {object}
 */
function buildConflict({ type, name, sides, group = null }) {
	const conflict = {
		id: foundry.utils.randomID(),
		type,
		name: String(name ?? "").trim() || t(`spycraft.conflict.types.${type}`),
		status: "active",
		winner: "",
		created: Date.now(),
		lead: 5,
		round: 1,
		step: "choose",
		predator: "a",
		paused: 0,
		haste: 0,
		hasteNext: 0,
		elapsed: 0,
		duration: null,
		combat: "",
		group,
		parent: null,
		changes: [],
		sides: { a: buildSide(type, sides.a), b: buildSide(type, sides.b) },
		setup: foundry.utils.deepClone(SETUP[type] ?? {}),
		...freshRound()
	};
	if (type === "hacking") carryIntoHack(conflict);
	conflict.lead = suggestedLead(conflict).lead;
	conflict.duration = roundLength(conflict);
	conflict.combat = combatFor(conflict);
	return conflict;
}

/**
 * A new hack starts from what earlier ones left (p371, p375): the invader's
 * back door in this computer, and the defender's silhouettes of the invader
 * this mission. The GC can change either in the setup.
 * @param {object} conflict
 */
function carryIntoHack(conflict) {
	const { effects } = intelStore();
	const { predator, prey, system, legacy } = hackParties(conflict);
	const backDoor = priorBackDoor(effects, predator, system) ?? (legacy !== system ? priorBackDoor(effects, predator, legacy) : null);
	if (backDoor != null) conflict.setup.priorBackDoor = backDoor;
	conflict.setup.silhouettes = carriedSilhouettes(effects, prey, predator);
	// An infiltrator's Access Point into the defender's organization is Internal Access from one of its terminals, at
	// the system's Power Rating less 2, for the hours it has left (p374, p379).
	const invader = conflict.sides[sideOf(conflict, "predator")];
	const defender = conflict.sides[sideOf(conflict, "prey")];
	const point = accessPointFor(effects, knowersOf(invader), defender.organization);
	if (!point) return;
	conflict.setup.access = "internal";
	conflict.setup.accessPoint = { id: point.id, hours: point.hours, own: invader.stats.computer ?? null };
	if (Number.isFinite(defender.stats.computer)) invader.stats.computer = terminalPower(defender.stats.computer);
}

/** What a new round starts with. */
function freshRound() {
	return {
		picked: { a: false, b: false },
		strategies: { a: "", b: "" },
		// Strategies called before the reveal (Driving Instincts, p195), by the calling side.
		calls: {},
		flat: { a: null, b: null },
		rollOff: { a: null, b: null },
		results: null,
		outcome: null,
		applied: null,
		prompts: []
	};
}

/**
 * The conflicts a new conflict's groups make (p366, p385): one, or a pair for
 * each hunting group in a chain or a hunt with several hunters.
 * @param {object} data {type, name, pursuit, sides: {a, b}, hunters: side inputs for the second hunter on}
 * @returns {object[]}
 */
function buildPairs(data) {
	const hunters = [data.sides.a, ...(data.hunters ?? []).filter((entry) => entry?.actors?.length)];
	const pursuit = PURSUIT_TYPES.includes(data.type) && PURSUITS.includes(data.pursuit) && hunters.length > 1 ? data.pursuit : "single";
	const pairs = pursuitPairs(pursuit, hunters.length);
	if (pairs.length === 1) return [buildConflict({ type: data.type, name: data.name, sides: data.sides })];
	const group = { id: foundry.utils.randomID(), kind: pursuit, size: pairs.length };
	const name = String(data.name ?? "").trim() || t(`spycraft.conflict.types.${data.type}`);
	const label = (input) => buildSide(data.type, input).label;
	return pairs.map((pair, order) => {
		const prey = pair.prey === "prey" ? data.sides.b : hunters[pair.prey];
		return buildConflict({
			type: data.type,
			name: t("spycraft.conflict.pairName", { name, predator: label(hunters[pair.predator]), prey: label(prey) }),
			sides: { a: hunters[pair.predator], b: prey },
			group: { ...group, order, name }
		});
	});
}

// ---------- The actions ----------

/**
 * Whether a step may run on its own: a group's pairs run each step together (p366, p385).
 * @param {object} conflict
 * @param {object} data
 * @returns {object|null} A warning, or null.
 */
const needsGroup = (conflict, data) => (conflict.group && !data?.internal ? { warning: "spycraft.conflict.useGroup" } : null);

/**
 * What each action does, and who may ask for it. `gm` actions are the GM's
 * alone; the rest check the side themselves.
 */
const HANDLERS = {
	create: {
		gm: true,
		create: true,
		async run(_conflict, data) {
			if (!CONFLICT_TYPES[data.type]) return null;
			const pairs = buildPairs(data);
			// A Prey who held out bars the Predator from trying again this mission; the GC can lift it in the Intel window.
			if (pairs.some(conflictBarred)) return { warning: "spycraft.conflict.barred" };
			for (const conflict of pairs) await save(conflict);
			for (const conflict of pairs) {
				await postConflictCard(conflict, {
					title: t("spycraft.conflict.begins"),
					lines: [
						{ text: t("spycraft.conflict.predatorIs", { name: conflict.sides.a.label }) },
						{ text: t("spycraft.conflict.preyIs", { name: conflict.sides.b.label }) },
						{ text: t("spycraft.conflict.startingLead", { lead: conflict.lead }) },
						...(conflict.setup.accessPoint ? [{ text: t("spycraft.conflict.throughAccessPoint", { hours: conflict.setup.accessPoint.hours }) }] : []),
						...(conflict.combat ? [{ text: t("spycraft.conflict.withCombat") }] : [])
					]
				});
			}
			return { id: pairs[0].id };
		}
	},

	/** The GM changes a number or choice in the tracker. */
	patch: {
		gm: true,
		async run(conflict, { path, value }) {
			if (!/^(name|lead|combat|setup\.[\w.]+|sides\.[ab]\.(label|bonus|roller|helpers|reserve|computer|stats\.\w+|software\.\w+|covers|org\.\w+))$/.test(path)) return null;
			foundry.utils.setProperty(conflict, path, value);
			PATCH_RULES[conflict.type]?.(conflict, path, value);
			// A side's computer gives it its Power Rating (Table 6.6, p373).
			const computer = /^sides\.[ab]\.computer$/.test(path) && value ? actorOf(value) : null;
			if (computer?.system?.computer) foundry.utils.setProperty(conflict, path.replace(/computer$/, "stats.computer"), computer.system.powerValue ?? 0);
			// Before anyone has rolled, the first round's length follows the setup.
			if (conflict.step === "choose" || conflict.step === "paused") conflict.duration = roundLength(conflict);
			await save(conflict);
			return null;
		}
	},

	useSuggestedLead: {
		gm: true,
		async run(conflict) {
			conflict.lead = suggestedLead(conflict).lead;
			await save(conflict);
		}
	},

	/** A side picks its Strategy in secret (p365). */
	pick: {
		async run(conflict, { side, strategy }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active" || conflict.step !== "choose") return { warning: "spycraft.conflict.notNow" };
			const option = sideStrategies(conflict, side).find((entry) => entry.strategy.key === strategy);
			if (!option) return { warning: "spycraft.conflict.badStrategy" };
			if (option.met === false) return { warning: "spycraft.conflict.requirementsUnmet" };
			// A fresh id each time, so a client holding an older pick for this side can tell.
			const pick = foundry.utils.randomID();
			await rememberPick(conflict, side, strategy, pick);
			conflict.picked[side] = pick;
			await save(conflict);
			return { picked: pick };
		}
	},

	/**
	 * A feat's or class ability's move in a conflict (module/actions/vehicle-feats.js): call the opponent's Strategy
	 * (Driving Instincts, p195), lower every chase participant's ratings (Photo Finish, p195), hold a beaten opponent to
	 * their Strategy (Ghost in the Machine, p39), or make both sides change theirs (Shortest Way to the Heart, p70).
	 */
	featMove: {
		async run(conflict, { side, move, strategy = "", value = 0 }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			const problem = featMoveProblem(conflict, side, move, strategy);
			if (problem) return { warning: problem };
			const other = otherSide(side);
			const words = { name: sideName(conflict, side), other: sideName(conflict, other) };
			if (move === "photoFinish") {
				// Every participant of every pair, the mover's side included (p195).
				const pairs = groupPairs(conflict);
				for (const pair of pairs) for (const key of SIDES) pair.sides[key].stats = photoFinished(pair.sides[key].stats);
				await save(...pairs);
			} else {
				if (move === "call") conflict.calls = { ...(conflict.calls ?? {}), [side]: { strategy, value: Math.max(0, Math.trunc(Number(value) || 0)) } };
				if (move === "lock") conflict.lockNext = { ...(conflict.lockNext ?? {}), [other]: "same" };
				if (move === "change") conflict.locks = { ...(conflict.locks ?? {}), [side]: "different", [other]: "different" };
				await save(conflict);
			}
			const strategyName = strategy ? t(`spycraft.conflict.strategies.${strategy}`) : "";
			await postConflictCard(conflict, { title: t("spycraft.vehicleFeats.moveTitle"), lines: [{ text: t(`spycraft.vehicleFeats.moves.${move}`, { ...words, strategy: strategyName, by: PHOTO_FINISH }) }] });
			return { done: true };
		}
	},

	/** Both sides show their Strategies at once (p365). */
	reveal: {
		gm: true,
		async run(conflict, data) {
			const grouped = needsGroup(conflict, data);
			if (grouped) return grouped;
			if (conflict.step !== "choose" || !SIDES.every((side) => conflict.picked[side])) return { warning: "spycraft.conflict.notBothPicked" };
			const picks = foundry.utils.deepClone(getSetting(SETTINGS.conflictPicks) ?? {});
			const mine = picks[conflict.id] ?? {};
			const lost = SIDES.filter((side) => mine[side]?.round !== conflict.round || mine[side]?.pick !== conflict.picked[side]
				|| !findStrategy(conflict.type, mine[side]?.strategy));
			if (lost.length) {
				// This client never saw the pick (another GM's browser, say): ask for it again.
				for (const side of lost) conflict.picked[side] = false;
				await save(conflict);
				return { warning: "spycraft.conflict.pickLost" };
			}
			for (const side of SIDES) conflict.strategies[side] = mine[side].strategy;
			// Driving Instincts: a right call costs the opponent the caller's Chase feats on their next Maneuver check (p195).
			const calls = SIDES.filter((side) => conflict.calls?.[side]).map((side) => {
				const penalty = calledPenalty(conflict.calls[side], conflict.strategies[otherSide(side)]);
				if (penalty) conflict.sides[otherSide(side)].called = Math.min(conflict.sides[otherSide(side)].called ?? 0, penalty);
				return { text: t(penalty ? "spycraft.vehicleFeats.calledRight" : "spycraft.vehicleFeats.calledWrong", { name: sideName(conflict, side), other: sideName(conflict, otherSide(side)), penalty: signed(penalty) }) };
			});
			delete picks[conflict.id];
			await setSetting(SETTINGS.conflictPicks, picks);

			conflict.duration = roundLength(conflict, { predatorStrategy: conflict.strategies[conflict.predator] });
			// Some manhunt Strategies stir up publicity whatever the result (Table 6.16 †† and ∆).
			if (conflict.type === "manhunt") {
				for (const side of SIDES) {
					const change = findStrategy("manhunt", conflict.strategies[side])?.publicity ?? 0;
					conflict.setup.publicity = Math.max(0, (conflict.setup.publicity ?? 0) + change);
				}
			}
			conflict.step = "roll";
			const ending = leadEnding(conflict);
			if (ending) markEnded(conflict, ending.winner);
			await save(conflict);
			const lines = SIDES.map((side) => {
				const strategy = findStrategy(conflict.type, conflict.strategies[side]);
				return {
					text: t("spycraft.conflict.chose", {
						name: sideName(conflict, side),
						strategy: t(`spycraft.conflict.strategies.${strategy.key}`),
						modifier: signed(sideModifiers(conflict, side).modifier)
					})
				};
			});
			lines.push(...calls);
			lines.push({ text: t("spycraft.conflict.roundLength", { length: durationLabel(conflict.duration) }) });
			await postConflictCard(conflict, { title: t("spycraft.conflict.roundTitle", { round: conflict.round }), lines });
			if (ending) await postEnding(conflict, ending);
		}
	},

	/** The GC rolls for a side with no character: d20 + its bonus and the round's modifiers. */
	flatRoll: {
		gm: true,
		async run(conflict, { side }) {
			if (conflict.step !== "roll" || !SIDES.includes(side)) return { warning: "spycraft.conflict.notNow" };
			const bonus = flatBonus(conflict, side) + sideModifiers(conflict, side).modifier;
			const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
			const natural = roll.dice[0]?.total ?? roll.total - bonus;
			// A flat side's natural 20 counts as a critical success and a natural 1 as a critical failure.
			conflict.flat[side] = { result: roll.total, bonus, natural, critical: natural === 20, criticalFailure: natural === 1, success: null };
			await save(conflict);
			await postNote(null, t("spycraft.conflict.flatRolled", { name: sideName(conflict, side), total: roll.total }), { rolls: [roll], mode: "public" });
		}
	},

	/** Equal results and bonuses: each side rolls a d20, again until they differ (p93). */
	rollOff: {
		gm: true,
		async run(conflict) {
			const rolls = [];
			do {
				for (const side of SIDES) {
					const roll = await new Roll("1d20").evaluate();
					rolls.push(roll);
					conflict.rollOff[side] = roll.total;
				}
			} while (conflict.rollOff.a === conflict.rollOff.b);
			await save(conflict);
			await postNote(null, t("spycraft.conflict.rolledOff", {
				a: sideName(conflict, "a"), b: sideName(conflict, "b"), aRoll: conflict.rollOff.a, bRoll: conflict.rollOff.b
			}), { rolls, mode: "public" });
		}
	},

	/**
	 * Compare the rolls (p365): the winner, the margin, and critical results'
	 * shift to the Lead. Helpers must have rolled, and their help reaches the
	 * leaders' cards first (p93). A chase's Smash follows the Maneuver threats
	 * and the winner (p367).
	 */
	resolve: {
		gm: true,
		async run(conflict, data) {
			const grouped = needsGroup(conflict, data);
			if (grouped) return grouped;
			if (conflict.step !== "roll") return { warning: "spycraft.conflict.notNow" };
			if (SIDES.some((side) => [...helperRolls(conflict, side).values()].some((roll) => !roll))) return { warning: "spycraft.conflict.waitingForHelpers" };
			for (const side of SIDES) await syncHelp(conflict, side);
			const rolls = Object.fromEntries(SIDES.map((side) => [side, readRoll(conflict, side)]));
			if (SIDES.some((side) => !rolls[side])) return { warning: "spycraft.conflict.waitingForRolls" };
			const byRole = Object.fromEntries(ROLES.map((role) => {
				const side = sideOf(conflict, role);
				return [role, { ...rolls[side], rollOff: conflict.rollOff[side], tieBonus: flightTieBonus(conflict, side, rolls[side]) }];
			}));
			const round = resolveRound(byRole);
			if (round.needsRollOff) return { warning: "spycraft.conflict.needsRollOff" };
			conflict.results = rolls;
			if (conflict.type === "chase") {
				const threats = SIDES.filter((side) => rolls[side].threat && (conflict.flat?.[side] || String(rolls[side].check ?? "").startsWith("maneuver")));
				const before = conflict.setup.smash;
				conflict.setup.smash = smashAfter(conflict.setup.smash, round.winner ? sideOf(conflict, round.winner) : null, threats);
				altitudeWithSmash(conflict, before);
				// Last round's Attack and Defense have had their full round once this opposed check is settled (p369).
				for (const side of SIDES) if (edgeLapsed(conflict.sides[side].edge, conflict.round, true)) delete conflict.sides[side].edge;
			}
			if (round.noContest) {
				// Both sides' help went wrong: nobody wins the round (p93).
				conflict.outcome = null;
				conflict.step = "outside";
				await save(conflict);
				await postConflictCard(conflict, { title: t("spycraft.conflict.resolutionTitle", { round: conflict.round }), lines: [{ text: t("spycraft.conflict.noContest"), tone: "bad" }] });
				return null;
			}
			const winner = sideOf(conflict, round.winner);
			conflict.outcome = { winner, margin: round.margin, advantages: round.advantages, shift: round.shift, ruined: SIDES.filter((side) => rolls[side].ruined) };
			conflict.lead += round.shift;
			conflict.step = "advantages";
			// A called Strategy's penalty lasts until the side's next Maneuver check, this one (Driving Instincts, p195).
			for (const side of SIDES) {
				if (conflict.sides[side].called && isManeuverCheck(conflict, side)) delete conflict.sides[side].called;
			}
			// The Great Escape: a Prey who wins a chase round by 4 or more gets away, as with Victory (p41).
			const escaped = conflict.type === "chase" && round.winner === "prey" && greatEscape(round.margin, conflictEffects(conflict, winner).preyEscape);
			if (escaped) markEnded(conflict, winner);
			await save(conflict);
			if (escaped) await postEnding(conflict, { winner, reason: "spycraft.conflict.greatEscape" });
		}
	},

	/** The winner's Advantages (p365–390). */
	advantages: {
		async run(conflict, { choices = {}, spendSmash = false, room = null, smashInstead = 0, impactTarget = "", wipes = 0 }, user) {
			if (conflict.step !== "advantages" || !conflict.outcome) return { warning: "spycraft.conflict.notNow" };
			const winnerSide = conflict.outcome.winner;
			if (!controlsSide(conflict, winnerSide, user)) return { warning: "spycraft.conflict.notYourSide" };
			const winner = roleOf(conflict, winnerSide);
			const loserSide = otherSide(winnerSide);
			const offered = offeredAdvantages(conflict.type, findStrategy(conflict.type, conflict.strategies[winnerSide]), winner);
			const counts = Object.fromEntries(Object.entries(choices)
				.map(([key, value]) => [key, Math.max(0, Math.trunc(Number(value) || 0))])
				.filter(([key, value]) => value > 0 && offered.includes(key)));
			const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
			if (total > conflict.outcome.advantages) return { warning: "spycraft.conflict.tooManyAdvantages" };

			const levels = levelsOf(conflict);
			// Speed-frame and thriller move each Lead Advantage (p410).
			const result = applyAdvantages(withRoomEase(conflict), {
				winner, choices: counts, spendSmash, levels, room, smashInstead, wipes, leadShift: activeCampaign().leadAdvantage
			});
			const next = result.conflict;
			next.applied = { choices: counts, lead: result.lead };
			// Core Command and Seize Control give the winner commands on the opponent's computer this round (p375).
			if (conflict.type === "hacking" && (counts.coreCommand || counts.seizeControl)) {
				next.sides[winnerSide].commands = { advantage: counts.coreCommand ?? 0, seize: counts.seizeControl ?? 0 };
			}
			next.prompts = result.prompts.map((prompt) => ({ ...prompt, id: foundry.utils.randomID(), status: "", flat: null }));
			next.changes = [...(next.changes ?? []), ...advantageChanges(conflict, winnerSide, counts)];
			if (conflict.type === "chase") {
				altitudeWithSmash(next, conflict.setup.smash);
				// Attack and Defense give their bonus against the other chase participants for 1 full round (p369).
				const edge = chaseEdge(counts, conflict.round);
				if (edge) next.sides[winnerSide].edge = edge;
			}
			// A Showdown or Confront becomes a fight that decides the conflict (p380, p387).
			const fight = Object.keys(FIGHTS).find((key) => counts[key] && FIGHTS[key].conflict === conflict.type);
			if (fight) next.fight = { kind: fight, status: "pending", combat: "", fighters: null, round: conflict.round };
			next.step = next.prompts.length ? "prompts" : "outside";
			const ending = result.ended ? { winner: result.ended, reason: "spycraft.conflict.advantageEnds" } : leadEnding(next);
			if (ending) markEnded(next, ending.winner);
			await save(next);

			const lines = [{
				text: t("spycraft.conflict.wonRound", { name: sideName(conflict, winnerSide), margin: conflict.outcome.margin }),
				tone: "good"
			}];
			if (conflict.outcome.shift) lines.push({ text: t("spycraft.conflict.criticalShift", { shift: signed(conflict.outcome.shift) }) });
			if (result.lead.from !== result.lead.to) lines.push({ text: t("spycraft.conflict.leadMoved", result.lead) });
			if (next.predator !== conflict.predator) lines.push({ text: t("spycraft.conflict.swapped"), tone: "bad" });
			if (next.setup.room !== conflict.setup.room) lines.push({ text: t("spycraft.conflict.roomNow", { room: t(`spycraft.conflict.room.${next.setup.room}`) }) });
			for (const note of result.notes) lines.push({ text: t(`spycraft.conflict.notes.${note}`) });
			if (next.sides[winnerSide].commands && !actorOf(next.sides[loserSide].computer)) lines.push({ text: t("spycraft.coreCommand.noTarget") });
			const advantages = Object.entries(counts).map(([key, count]) => advantageEntry(conflict.type, key, count));
			await postConflictCard(next, { title: t("spycraft.conflict.resolutionTitle", { round: conflict.round }), lines, advantages });

			// Stress hits everyone but the winner, and can't be recovered until the conflict ends (p369).
			if (result.stress) await stressSide(next, loserSide, result.stress);
			// Revelation's bonus dice (p372, p380): the book sets no limit on spending them, and the GC gains none for them.
			if (result.dice) await giveDice(next, winnerSide, result.dice);
			if (counts.impact && conflict.type === "chase") await dealImpact(conflict, winnerSide, counts.impact, impactTarget);
			if (result.notes.includes("smashDefense")) await grantSmashDefense(next, winnerSide);
			await addEffects(lastingEffects(next, winnerSide, counts));
			// A Raid's escape gives the Prey dice as many as the Lead, for the Predator alone (p380).
			if (counts.raid && conflict.type === "infiltration") await earmarkDice(next, "spycraft.conflictScenes.fromRaid");
			// Each Convert plays a round of the organization's seduction of the infiltrator (p379).
			if (counts.convert && conflict.type === "infiltration" && !ending) await convertRounds(next, counts.convert);
			if (ending) await postEnding(next, ending);
		}
	},

	/** A controller skips a Crisis, Trace or Probe check, giving up Lead instead (p369, p375). */
	promptSkip: {
		async run(conflict, { prompt: promptId }, user) {
			const prompt = conflict.prompts.find((entry) => entry.id === promptId);
			if (!prompt || !["crisis", "trace", "probe"].includes(prompt.kind)) return null;
			if (!controlsSide(conflict, prompt.side, user)) return { warning: "spycraft.conflict.notYourSide" };
			prompt.status = "skip";
			await save(conflict);
		}
	},

	/** The GM sets a prompt's result, for a check rolled some other way. */
	promptSet: {
		gm: true,
		async run(conflict, { prompt: promptId, status }) {
			const prompt = conflict.prompts.find((entry) => entry.id === promptId);
			if (!prompt || !["pass", "fail", "skip", ""].includes(status)) return null;
			prompt.status = status;
			await save(conflict);
		}
	},

	/** The GC rolls a prompt for a side with no character. */
	promptFlat: {
		gm: true,
		async run(conflict, { prompt: promptId }) {
			const prompt = conflict.prompts.find((entry) => entry.id === promptId);
			if (!prompt) return null;
			const bonus = flatBonus(conflict, prompt.side);
			const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
			prompt.flat = { result: roll.total, bonus, natural: roll.total - bonus, critical: false, criticalFailure: false, success: roll.total >= prompt.dc };
			await save(conflict);
			await postNote(null, t("spycraft.conflict.promptRolled", { name: sideName(conflict, prompt.side), total: roll.total, dc: prompt.dc }), {
				rolls: [roll], mode: "public"
			});
		}
	},

	/** Settle the checks the Advantages called for (p369–387). */
	resolvePrompts: {
		gm: true,
		async run(conflict) {
			if (conflict.step !== "prompts") return { warning: "spycraft.conflict.notNow" };
			const statuses = conflict.prompts.map((prompt) => promptStatus(conflict, prompt));
			if (statuses.some((status) => !status)) return { warning: "spycraft.conflict.waitingForPrompts" };
			const lines = [];
			const effects = [];
			let winner = null;
			let crashed = [];
			const snapped = [];
			const crisis = conflict.prompts.filter((prompt) => prompt.kind === "crisis");
			if (crisis.length) {
				const byRole = Object.fromEntries(crisis.map((prompt) => [roleOf(conflict, prompt.side), promptStatus(conflict, prompt)]));
				const settled = resolveCrisis(conflict.type, byRole);
				conflict.lead += settled.shift;
				for (const role of settled.failed) {
					lines.push({ text: t(`spycraft.conflict.crisisFailed.${conflict.type}`, { name: sideName(conflict, sideOf(conflict, role)) }), tone: "bad" });
				}
				// Failing a brainwashing's Crisis save snaps the one who made it (p372).
				if (conflict.type === "brainwashing") snapped.push(...settled.failed.map((role) => actorOf(conflict.sides[sideOf(conflict, role)].roller)).filter(Boolean));
				crashed = conflict.type === "chase" ? settled.failed.map((role) => sideOf(conflict, role)) : [];
				if (settled.winner === "none") winner = "none";
				else if (settled.winner) winner = sideOf(conflict, settled.winner);
				// A threat with a Crisis's Maneuver check moves Smash too (p367).
				if (conflict.type === "chase") {
					const threats = crisis.filter((prompt) => readRoll(conflict, prompt.side, prompt)?.threat).map((prompt) => prompt.side);
					conflict.setup.smash = smashAfter(conflict.setup.smash, null, threats);
				}
			}
			for (const prompt of conflict.prompts.filter((entry) => entry.kind !== "crisis")) {
				const status = promptStatus(conflict, prompt);
				const name = sideName(conflict, prompt.side);
				switch (prompt.kind) {
					case "trace":
					case "probe": {
						const winnerRole = roleOf(conflict, prompt.winner);
						if (status === "skip") conflict.lead += inFavorOf(winnerRole, SOFTWARE_SKIP);
						if (status === "fail") {
							lines.push({ text: t(`spycraft.conflict.promptFailed.${prompt.kind}`, { name }), tone: "bad" });
							// A traced invader loses the hack if the defender chooses (p376), which they always would.
							if (prompt.kind === "trace" && winnerRole === "prey") winner = prompt.winner;
							// A failed Probe lets its winner run a core command at once (p375).
							if (prompt.kind === "probe") {
								const commands = conflict.sides[prompt.winner].commands ?? {};
								conflict.sides[prompt.winner].commands = { ...commands, probe: (commands.probe ?? 0) + 1 };
							}
						}
						break;
					}
					case "conspiracy": {
						if (status === "fail") conflict.lead += 1;
						lines.push({ text: t(`spycraft.conflict.conspiracy.${status}`, { name }) });
						// The turned characters stay neutral and out of the organization's fights for the mission (p379): the GC
						// picks them from the organization's members, or without one notes how many.
						if (status === "pass") {
							const organization = actorOf(conflict.sides[otherSide(prompt.side)].organization);
							if (organization?.type === "organization") conflict.changes = [...(conflict.changes ?? []), conspiracyChange(conflict, prompt, organization)];
							else effects.push({ kind: "conspiracy", targets: prompt.targets ?? 1, ...effectBase(conflict, prompt.side) });
						}
						break;
					}
					case "profile":
						if (status === "pass") conflict.setup.clues = (conflict.setup.clues ?? 0) + 1;
						lines.push({ text: t(`spycraft.conflict.profile.${status === "pass" ? "pass" : "fail"}`, { name }) });
						break;
				}
			}
			conflict.prompts = conflict.prompts.map((prompt, index) => ({ ...prompt, status: statuses[index] }));
			conflict.step = "outside";
			const ending = winner ? { winner, reason: "spycraft.conflict.checkDecides" } : leadEnding(conflict);
			if (ending) markEnded(conflict, ending.winner);
			await save(conflict);
			if (lines.length) await postConflictCard(conflict, { title: t("spycraft.conflict.promptsTitle"), lines });
			for (const side of crashed) await crashSide(conflict, side);
			for (const actor of snapped) {
				const { lines: hurt, rolls } = await snap(actor);
				await postNote(actor, [t("spycraft.conflictScenes.snapped", { name: actor.name }), ...hurt].join(" "), { rolls, mode: "public" });
			}
			await addEffects(effects);
			if (ending) await postEnding(conflict, ending);
		}
	},

	/** On to the next round (p365), or through a paused one (p369). */
	nextRound: {
		gm: true,
		async run(conflict, data) {
			const grouped = needsGroup(conflict, data);
			if (grouped) return grouped;
			if (conflict.status !== "active" || !["outside", "paused"].includes(conflict.step)) return { warning: "spycraft.conflict.notNow" };
			// A Showdown or Confront is fought out before the conflict goes on (p380, p387).
			if (conflict.fight && ["pending", "running"].includes(conflict.fight.status)) return { warning: "spycraft.conflictScenes.fightFirst" };
			const checked = Boolean(conflict.outcome);
			conflict.elapsed += conflict.duration ?? 0;
			for (const side of SIDES) {
				const entry = conflict.sides[side];
				delete entry.commands;
				entry.elude = Math.max(0, (entry.elude ?? 0) - 1);
				// A Twist lasts until the side's next opposed check.
				if (checked && entry.twist && entry.twist < conflict.round) entry.twist = 0;
			}
			if (conflict.type === "manhunt") for (const key of DAILY_MODIFIERS) delete conflict.setup.modifiers?.[key];
			// A chase round on its own burns a minute of fuel, and ends a Smash Defense bonus; alongside a combat, the
			// combat's rounds see to both (p367).
			if (conflict.type === "chase" && !conflict.combat) {
				await burnFuel(chaseSideVehicles(conflict));
				for (const side of SIDES) {
					const holder = smashHolder(conflict.sides[side]);
					if (holder?.statuses.has("smashDefense")) await removeStatuses(holder, ["smashDefense"]);
				}
			}
			if (conflict.type === "infiltration") conflict.setup.contactMinutes = 0;
			// An Access Point gives only so many hours at the terminal; then the hacker goes on from their own computer
			// with External Access (p379).
			const point = conflict.type === "hacking" && conflict.setup.access === "internal" ? conflict.setup.accessPoint : null;
			const lapsed = Boolean(point) && accessPointLeft(point.hours, conflict.elapsed) <= 0;
			if (lapsed) {
				conflict.setup.access = "external";
				conflict.sides[conflict.predator].stats.computer = point.own ?? null;
			}
			// Last round's Strategies, and the locks on this one's (Ghost in the Machine, Shortest Way to the Heart, p39, p70).
			if (checked) conflict.previous = { ...conflict.strategies };
			conflict.locks = conflict.lockNext ?? {};
			conflict.lockNext = {};
			Object.assign(conflict, freshRound());
			conflict.round += 1;
			conflict.haste = conflict.hasteNext ?? 0;
			conflict.hasteNext = 0;
			const previous = conflict.duration;
			// Attack and Defense from before a Pause have had their round (p369).
			for (const side of SIDES) if (edgeLapsed(conflict.sides[side].edge, conflict.round)) delete conflict.sides[side].edge;
			// A Convert's or a Romance's seduction plays only the rounds given to it (p60, p379).
			const lasting = conflict.lasting && !(conflict.paused > 0) ? nextLasting(conflict.lasting) : null;
			if (lasting) conflict.lasting = lasting.lasting;
			if (lasting?.held) {
				conflict.step = "held";
				conflict.duration = roundLength(conflict);
			} else if (conflict.paused > 0) {
				conflict.paused -= 1;
				conflict.step = "paused";
				conflict.duration = roundLength(conflict) ?? previous;
			} else {
				conflict.step = "choose";
				conflict.duration = roundLength(conflict);
			}
			await save(conflict);
			if (lapsed) await postConflictCard(conflict, { title: t("spycraft.conflict.roundTitle", { round: conflict.round }), lines: [{ text: t("spycraft.conflict.accessPointOver") }] });
		}
	},

	/** Spend one of the core commands an Advantage gave a side this round (module/actions/core-commands.js, p375). */
	spendCommand: {
		async run(conflict, { side, grant }, user) {
			const left = commandsLeft(conflict.id, side, grant, user);
			if (left.count < 1) return { spent: false };
			conflict.sides[side].commands = { ...conflict.sides[side].commands, [grant]: left.count - 1 };
			await save(conflict);
			return { spent: true };
		}
	},

	/** Reveal every pair's Strategies, in the group's order (p366, p385). */
	groupReveal: {
		gm: true,
		async run(conflict) {
			const pairs = groupPairs(conflict).filter((pair) => pair.status === "active");
			if (pairs.some((pair) => pair.step !== "choose" || !SIDES.every((side) => pair.picked[side]))) return { warning: "spycraft.conflict.groupNotPicked" };
			return runPairs(pairs, "reveal");
		}
	},

	/** Resolve every pair's opposed check, in the group's order (p366, p385). */
	groupResolve: {
		gm: true,
		async run(conflict) {
			const pairs = groupPairs(conflict).filter((pair) => pair.status === "active");
			if (!pairsReached(pairs, "roll")) return { warning: "spycraft.conflict.groupBehind" };
			return runPairs(pairs.filter((pair) => pair.step === "roll"), "resolve");
		}
	},

	/** Start the next round for every pair, once all have finished this one (p366, p385). */
	groupNext: {
		gm: true,
		async run(conflict) {
			const pairs = groupPairs(conflict).filter((pair) => pair.status === "active");
			if (pairs.some((pair) => !["outside", "paused"].includes(pair.step))) return { warning: "spycraft.conflict.groupBehind" };
			return runPairs(pairs, "nextRound");
		}
	},

	/** A side calls in a Favor it's owed, giving its opponent a point of Lead (p389). */
	demandFavor: {
		async run(conflict, { side }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active") return { warning: "spycraft.conflict.notNow" };
			const result = demandFavor(conflict, side);
			if (!result) return null;
			const next = result.conflict;
			const ending = leadEnding(next);
			if (ending) markEnded(next, ending.winner);
			await save(next);
			await postConflictCard(next, {
				title: t("spycraft.conflict.favorTitle"),
				lines: [
					{ text: t("spycraft.conflict.favorCalled", { name: sideName(next, side), penalty: result.favor.penalty }) },
					{ text: t("spycraft.conflict.leadMoved", { from: conflict.lead, to: next.lead }) }
				]
			});
			if (ending) await postEnding(next, ending);
		}
	},

	/** Spend dice set aside for a side's checks in this conflict (p387). */
	spendReserve: {
		async run(conflict, { side, count }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			const amount = Math.max(0, Math.trunc(Number(count) || 0));
			if (conflict.status !== "active" || (conflict.sides[side].reserve ?? 0) < amount) return { warning: "spycraft.conflict.noReserve" };
			conflict.sides[side].reserve -= amount;
			await save(conflict);
			return { spent: true };
		}
	},

	/** Hand back reserved dice a card refused. */
	refundReserve: {
		async run(conflict, { side, count }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return null;
			conflict.sides[side].reserve = (conflict.sides[side].reserve ?? 0) + Math.max(0, Math.trunc(Number(count) || 0));
			await save(conflict);
		}
	},

	/** The GM applies a waiting change to its document, or sets it aside. */
	settleChange: {
		gm: true,
		async run(conflict, { change: changeId, apply = true }) {
			const entry = (conflict.changes ?? []).find((item) => item.id === changeId && !item.status);
			if (!entry) return null;
			if (apply && !(await applyChange(entry))) return null;
			const fresh = getConflict(conflict.id) ?? conflict;
			fresh.changes = (fresh.changes ?? []).map((item) => (item.id === changeId ? { ...item, status: apply ? "applied" : "dismissed" } : item));
			await save(fresh);
		}
	},

	/** A side gives in, and the other wins (p365). */
	concede: {
		async run(conflict, { side }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active") return null;
			return finish(conflict, otherSide(side), "spycraft.conflict.conceded");
		}
	},

	end: {
		gm: true,
		async run(conflict, { winner }) {
			if (![...SIDES, "none"].includes(winner)) return null;
			return finish(conflict, winner, "spycraft.conflict.gcEnds");
		}
	},

	delete: {
		gm: true,
		async run(conflict) {
			const conflicts = allConflicts();
			delete conflicts[conflict.id];
			await setSetting(SETTINGS.conflicts, conflicts);
		}
	},

	/**
	 * A Romance's round this mission (p60): the first starts the seduction of the Subplot's NPC by its agent, and
	 * each mission the Subplot is active after gives it one more.
	 */
	romance: {
		gm: true,
		create: true,
		async run(_conflict, { subplot, npc }) {
			const item = fromUuidSync(subplot);
			const agent = item?.parent;
			if (!agent || !actorOf(npc)) return { warning: "spycraft.conflictScenes.noRomanceNpc" };
			const missions = item.system.missionsActive;
			const running = Object.values(allConflicts()).find((entry) => entry.status === "active" && entry.lasting?.subplot === subplot);
			if (running) {
				if (!romanceDue(running.lasting, missions)) return { warning: "spycraft.conflictScenes.romanceDone" };
				running.lasting = { ...running.lasting, granted: missions };
				await giveRounds(running, 1);
				return { id: running.id };
			}
			const seduction = buildConflict({
				type: "seduction", name: t("spycraft.conflictScenes.romanceName", { name: item.name }), sides: { a: { actors: [agent.uuid] }, b: { actors: [npc] } }
			});
			if (conflictBarred(seduction)) return { warning: "spycraft.conflict.barred" };
			seduction.lasting = startLasting("romance", 1, { subplot, granted: missions });
			await save(seduction);
			await postConflictCard(seduction, {
				title: t("spycraft.conflict.begins"),
				lines: [{ text: t("spycraft.conflictScenes.romanceBegins", { name: agent.name, target: seduction.sides.b.label }) }, { text: t("spycraft.conflict.startingLead", { lead: seduction.lead }) }]
			});
			return { id: seduction.id };
		}
	},

	/** Set up a Showdown's or Confront's fight (p380, p387): the GC picks who fights, and a combat starts for it. */
	startFight: {
		gm: true,
		async run(conflict) {
			const fight = conflict.fight;
			if (conflict.status !== "active" || fight?.status !== "pending") return { warning: "spycraft.conflict.notNow" };
			const fighters = await chooseFighters(conflict, fight.kind);
			if (!fighters) return null;
			const combat = await startFightCombat(fight.kind, fighters);
			const fresh = getConflict(conflict.id) ?? conflict;
			fresh.fight = { ...fight, fighters, status: "running", combat: combat?.id ?? "" };
			await save(fresh);
			const names = (list) => list.map((uuid) => actorOf(uuid)?.name).filter(Boolean).join(", ");
			const lines = [{ text: t(`spycraft.conflictScenes.fightBegins.${fight.kind}`, { predator: names(fighters.predator), prey: names(fighters.prey) }) }];
			if (FIGHTS[fight.kind].ambush) lines.push({ text: t("spycraft.conflictScenes.confrontAmbush", { name: names(fighters.prey) }) });
			lines.push({ text: t(combat ? "spycraft.conflictScenes.fightCombat" : "spycraft.conflictScenes.fightByHand") });
			await postConflictCard(fresh, { title: t(`spycraft.conflict.advantages.${fight.kind}`), lines });
			return null;
		}
	},

	/**
	 * A fight's end decides the conflict (p380, p387): from its combat's end, or the GC's word. Whether each role's
	 * fighters are all out says who won it.
	 */
	settleFight: {
		gm: true,
		async run(conflict, { predatorOut = false, preyOut = false, read = false }) {
			const fight = conflict.fight;
			if (conflict.status !== "active" || !["pending", "running"].includes(fight?.status)) return null;
			// "As it stands" reads the fighters where they are now.
			const standing = read && fight.fighters ? fightStanding(fight.fighters, game.combats.get(fight.combat) ?? null) : { predatorOut: Boolean(predatorOut), preyOut: Boolean(preyOut) };
			const outcome = fightOutcome(fight.kind, standing);
			conflict.fight = { ...fight, status: "over", outcome };
			conflict.lead += outcome.lead;
			const ending = outcome.winner ? { winner: sideOf(conflict, outcome.winner), reason: "spycraft.conflictScenes.fightDecides" } : leadEnding(conflict);
			if (ending) markEnded(conflict, ending.winner);
			await save(conflict);
			const key = outcome.winner ? `${fight.kind}.${outcome.winner}` : `${fight.kind}.none`;
			const lines = [{ text: t(`spycraft.conflictScenes.fightOver.${key}`, { lead: conflict.lead }) }];
			await postConflictCard(conflict, { title: t(`spycraft.conflict.advantages.${fight.kind}`), lines });
			if (outcome.dice) await earmarkDice(conflict, "spycraft.conflictScenes.fromShowdown");
			if (ending) await postEnding(conflict, ending);
			return null;
		}
	},

	/**
	 * Settle a Free Time's late return (p379): a failed Bluff unmasks the infiltrator, so the Prey wins the
	 * infiltration and gains dice as many as its Lead for the Predator alone. Either way the Free Time is spent.
	 */
	lateReturn: {
		gm: true,
		create: true,
		async run(_conflict, { effect: effectId, failed }) {
			const effect = intelEffects().find((entry) => entry.id === effectId && entry.kind === "freeTime");
			if (!effect) return null;
			await removeIntel("effects", effect.id);
			const who = effect.labels?.by ?? "";
			if (!failed) {
				await postNote(null, t("spycraft.conflictScenes.backInTime", { name: who }), { mode: "public" });
				return null;
			}
			const conflict = effect.conflictId ? getConflict(effect.conflictId) : null;
			await postNote(null, t("spycraft.conflictScenes.lateUnmasked", { name: who, organization: effect.labels?.organization ?? "" }), { mode: "public" });
			// An infiltration already over can't be won again, and its final Lead gives the Prey nothing (p379).
			if (conflict?.status !== "active") return null;
			await finish(conflict, sideOf(conflict, "prey"), "spycraft.conflictScenes.unmasked");
			await earmarkDice(getConflict(conflict.id) ?? conflict, "spycraft.conflictScenes.fromFreeTime");
			return null;
		}
	},

	/**
	 * A manhunt's Chase Advantage (p387): a chase at the manhunt's Lead, with
	 * 2 bonus dice the Predator may spend only on the chase's checks. Whoever
	 * wins the chase wins the manhunt.
	 */
	startChase: {
		gm: true,
		async run(conflict) {
			const sides = Object.fromEntries(ROLES.map((role, index) => {
				const side = conflict.sides[sideOf(conflict, role)];
				return [SIDES[index], { actors: side.actors, roller: side.roller, label: side.label, bonus: side.bonus }];
			}));
			const chase = buildConflict({ type: "chase", name: t("spycraft.conflict.chaseFrom", { name: conflict.name }), sides });
			chase.lead = holdLead(conflict.lead);
			chase.sides.a.reserve = CHASE_RESERVE;
			chase.parent = { id: conflict.id, sides: { a: sideOf(conflict, "predator"), b: sideOf(conflict, "prey") } };
			await save(chase);
			await postConflictCard(chase, {
				title: t("spycraft.conflict.begins"),
				lines: [
					{ text: t("spycraft.conflict.chaseDice", { name: chase.sides.a.label, count: CHASE_RESERVE }) },
					{ text: t("spycraft.conflict.startingLead", { lead: chase.lead }) }
				]
			});
			return { id: chase.id };
		}
	}
};

/**
 * Run one step for each of a group's pairs in turn, stopping at the first that can't.
 * @param {object[]} pairs In the order they resolve.
 * @param {string} action A key of HANDLERS.
 * @returns {Promise<object|null>} The first warning, if any.
 */
async function runPairs(pairs, action) {
	for (const pair of pairs) {
		const fresh = getConflict(pair.id);
		if (!fresh || fresh.status !== "active") continue;
		const answer = await HANDLERS[action].run(fresh, { internal: true }, game.user);
		if (answer?.warning) return answer;
	}
	return null;
}

/**
 * Roll a Stress Advantage's damage for each character on a side (p369):
 * `dice`d4 stress each. Vehicles and a side with no characters take none.
 * @param {object} conflict
 * @param {string} side
 * @param {number} dice
 */
async function stressSide(conflict, side, dice) {
	for (const actor of charactersOf(conflict.sides[side])) {
		const roll = await new Roll(`${dice}d4`).evaluate();
		await applyDamage(actor, { amounts: [roll.total], types: ["stress"], reason: t("spycraft.conflict.stressReason", { name: conflict.name }) });
	}
}

/**
 * Bonus action dice for a side (p372, p387): its agent's pool, or the GC's
 * for an NPC or a side with no character.
 * @param {object} conflict
 * @param {string} side
 * @param {number} count
 */
async function giveDice(conflict, side, count) {
	await giveRollerDice(actorOf(conflict.sides[side].roller), count);
}

/**
 * Who in a chase an Impact strikes on a side (p369): the one chosen, else its
 * vehicle, else the character who rolls.
 * @param {object} side
 * @param {string} [chosen]
 * @returns {Actor|null}
 */
function impactTargetOf(side, chosen = "") {
	return (side.actors.includes(chosen) ? actorOf(chosen) : null) ?? actorOf(side.vehicle) ?? actorOf(side.roller);
}

/**
 * Post Impact's collision damage (p369) as damage cards, one for the winner
 * and one for the opponent they struck, for the GM or owners to apply
 * (module/chat/damage-card.js).
 * @param {object} conflict The chase as the round was fought.
 * @param {string} winnerSide
 * @param {number} count
 * @param {string} [chosen] The opponent struck, by UUID.
 */
async function dealImpact(conflict, winnerSide, count, chosen = "") {
	const loserSide = otherSide(winnerSide);
	const targets = { [winnerSide]: impactTargetOf(conflict.sides[winnerSide]), [loserSide]: impactTargetOf(conflict.sides[loserSide], chosen) };
	const participant = (side) => {
		const target = targets[side];
		const foot = target?.type !== "vehicle";
		return { foot, size: (foot ? target?.system?.size : target?.system?.sizeCategory) || "M", result: conflict.results?.[side]?.result ?? 0 };
	};
	const speed = chaseSpeed(conflict.setup.room, SIDES.map((side) => conflict.sides[side].stats?.top));
	const damage = impactDamage({ count, speed, winner: participant(winnerSide), loser: participant(loserSide) });
	for (const [side, hit] of [[winnerSide, damage.winner], [loserSide, damage.loser]]) {
		const target = targets[side];
		if (!hit || !target) continue;
		const rolls = hit.formula ? [await new Roll(hit.formula).evaluate()] : [];
		const total = Math.max(0, (rolls[0]?.total ?? hit.amount) - hit.minus);
		await postDamageCard(null, {
			target: target.uuid,
			targetName: target.name,
			weapon: t("spycraft.conflict.impactTitle", { name: conflict.name }),
			formula: hit.formula ?? String(hit.amount),
			hits: [{ total, boosted: true }],
			types: hit.types,
			ap: hit.ap || null,
			against: "melee",
			qualities: hit.takedown ? ["TKD"] : []
		}, rolls);
	}
}

// ---------- Chases and vehicles ----------

/**
 * The vehicles a chase's sides ride in.
 * @param {object} conflict
 * @returns {Actor[]}
 */
const chaseSideVehicles = (conflict) => SIDES.map((side) => actorOf(conflict.sides[side]?.vehicle)).filter((actor) => actor?.type === "vehicle");

/**
 * The vehicles in the chases run alongside a combat, which burn fuel with its rounds (p367).
 * @param {Combat} combat
 * @returns {Actor[]}
 */
export function chaseVehicles(combat) {
	return chasesIn(combat).flatMap(chaseSideVehicles);
}

/**
 * The active chases run alongside a combat.
 * @param {Combat} combat
 * @returns {object[]}
 */
const chasesIn = (combat) => Object.values(getSetting(SETTINGS.conflicts) ?? {})
	.filter((conflict) => conflict.type === "chase" && conflict.status === "active" && conflict.combat === combat.id);

/**
 * Who holds a side's Smash Defense: its vehicle, or its roller on foot (p367).
 * @param {object} side
 * @returns {Actor|null}
 */
const smashHolder = (side) => actorOf(side?.vehicle) ?? actorOf(side?.roller);

/**
 * A Prey who spends a Smash point gains +4 Defense until the start of their next Initiative Count (p367): on their
 * vehicle, or themselves on foot. The combat ends it as that count comes round (module/documents/combat.js); a chase
 * on its own, as its next round begins.
 * @param {object} conflict
 * @param {string} sideKey
 */
async function grantSmashDefense(conflict, sideKey) {
	const holder = smashHolder(conflict.sides[sideKey]);
	const combat = conflict.combat ? game.combats.get(conflict.combat) : null;
	if (holder) await addStatuses(holder, ["smashDefense"], { flags: { round: combat?.round ?? 0 } });
}

/**
 * A side that failed a chase's Crisis check crashes (p367): its vehicle at the chase's speed (Table 6.1), or each
 * participant on foot for 1d4 lethal collision damage.
 * @param {object} conflict
 * @param {string} sideKey
 */
async function crashSide(conflict, sideKey) {
	const side = conflict.sides[sideKey];
	const vehicle = actorOf(side.vehicle);
	const reason = t("spycraft.conflict.crisisFailed.chase", { name: sideName(conflict, sideKey) });
	if (vehicle) {
		const speed = chaseSpeed(conflict.setup.room, SIDES.map((key) => conflict.sides[key].stats?.top)) ?? vehicle.system.mph;
		await crashVehicle(vehicle, { mph: speed, reason });
		return;
	}
	for (const actor of side.actors.map(actorOf).filter((entry) => entry?.system.isCharacter)) await crashOnFoot(actor, reason);
}

/**
 * Everyone a chase side stands for: its actors, its vehicle, and those aboard the vehicle.
 * @param {object} side
 * @returns {Set<string>} UUIDs.
 */
function sideMembers(side) {
	const vehicle = actorOf(side.vehicle);
	return new Set([...(side.actors ?? []), side.roller, side.vehicle, vehicle?.system.driver, ...(vehicle?.system.occupants ?? [])].filter(Boolean));
}

/**
 * How far an attack between two sides of an active chase reaches (p367): the Lead in feet, by Table 6.2's shortest
 * distance a point, with the target pilot's Smash points added to the Lead. With them, what each side's Attack and
 * Defense Advantages give the attack (p369).
 * @param {Actor} attacker
 * @param {Actor} target
 * @returns {{feet: number, lead: number, smash: number, per: number, room: string, edge: object}|null} Null when they
 *   aren't on opposite sides.
 */
export function chaseRange(attacker, target) {
	if (!attacker || !target) return null;
	for (const conflict of Object.values(getSetting(SETTINGS.conflicts) ?? {})) {
		if (conflict.type !== "chase" || conflict.status !== "active") continue;
		const [a, b] = SIDES.map((side) => sideMembers(conflict.sides[side]));
		const targetSide = a.has(attacker.uuid) && b.has(target.uuid) ? SIDES[1] : b.has(attacker.uuid) && a.has(target.uuid) ? SIDES[0] : null;
		if (!targetSide) continue;
		const per = perLeadOf(conflict);
		const smash = conflict.setup?.smash?.side === targetSide ? conflict.setup.smash.points : 0;
		const edge = edgeBetween(conflict.sides[otherSide(targetSide)].edge, conflict.sides[targetSide].edge);
		return { feet: chaseRangeFeet({ lead: conflict.lead, perLead: per, smash }), lead: Math.max(0, conflict.lead), smash, per, room: conflict.setup?.room ?? "open", edge };
	}
	return null;
}

/**
 * Those in a chase run alongside a combat who drive, pilot or run, and so have 1 half action in its Step 4 (p367): each
 * side's driver, or on foot its characters. Passengers act as standard.
 * @param {Combat|null} combat
 * @returns {Set<string>} UUIDs.
 */
export function chaseOperators(combat) {
	const operators = new Set();
	if (!combat) return operators;
	for (const conflict of chasesIn(combat)) {
		for (const key of SIDES) {
			const side = conflict.sides[key];
			const vehicle = actorOf(side.vehicle);
			if (vehicle) {
				if (vehicle.system.driver) operators.add(vehicle.system.driver);
			} else for (const uuid of side.actors ?? []) if (actorOf(uuid)?.system?.isCharacter) operators.add(uuid);
		}
	}
	return operators;
}

/**
 * Whether a chase side flies a powered air vehicle, the only kind to gain Smash (p367).
 * @param {object} side
 * @returns {boolean}
 */
const flies = (side) => AIR_VEHICLES.includes(actorOf(side?.vehicle)?.system?.vehicleType);

/**
 * Table 6.2's feet a Lead point for a chase.
 * @param {object} conflict
 * @returns {number}
 */
const perLeadOf = (conflict) => chaseDistance(SIDES.map((side) => conflict.sides[side].stats?.chaseClass)).feet;

/**
 * Smash from the sides' altitudes (p367), set on the chase, when the GC changes one.
 * @param {object} conflict
 */
function smashFromAltitude(conflict) {
	const altitude = conflict.setup.altitude ?? {};
	// Until both altitudes are known they say nothing, so Smash set by hand or earned in play stays.
	if (!SIDES.every((side) => Number.isFinite(altitude[side]))) return;
	conflict.setup.smash = altitudeSmash({
		altitude, powered: Object.fromEntries(SIDES.map((side) => [side, flies(conflict.sides[side])])), per: perLeadOf(conflict)
	});
}

/**
 * What a conflict type does after the GC changes a value in the tracker, by type.
 * @type {Record<string, (conflict: object, path: string, value: unknown) => void>}
 */
const PATCH_RULES = {
	chase(conflict, path, value) {
		// Only a powered aircraft gains Smash (p367), and altitude decides who holds it, and how much.
		if (path === "setup.smash.side" && value && !flies(conflict.sides[value])) {
			conflict.setup.smash = { side: null, points: 0 };
			warn("spycraft.conflictScenes.smashNeedsAircraft");
		}
		if (/^setup\.altitude\.[ab]$/.test(path)) {
			foundry.utils.setProperty(conflict, path, value === "" || value == null || !Number.isFinite(Number(value)) ? null : Number(value));
			smashFromAltitude(conflict);
		}
	}
};

/**
 * Keep the altitudes in step with Smash changed in play (p367): the holder climbs or dives with each point.
 * @param {object} conflict
 * @param {{side: string|null, points: number}} before
 */
function altitudeWithSmash(conflict, before) {
	if (conflict.type !== "chase" || !conflict.setup.altitude) return;
	conflict.setup.altitude = altitudeAfter(conflict.setup.altitude, before, conflict.setup.smash, perLeadOf(conflict));
}

// ---------- Alongside combat ----------

/**
 * Keep a chase run alongside combat in step with it (p367): a new combat
 * round starts the next Conflict round, and the (first) Predator's
 * Initiative Count reveals the Strategies for the opposed check. Runs on the
 * active GM's client.
 * @param {Combat} combat
 * @param {object} changed
 */
async function onCombatUpdate(combat, changed) {
	if (game.users.activeGM !== game.user || !combat.started) return;
	const newRound = Object.hasOwn(changed, "round");
	if (!newRound && !Object.hasOwn(changed, "turn")) return;
	const seen = new Set();
	// Read-only here: combatStep takes its own copies.
	const running = Object.values(getSetting(SETTINGS.conflicts) ?? {})
		.filter((conflict) => conflict.status === "active" && conflict.combat === combat.id)
		.sort((a, b) => a.created - b.created);
	for (const conflict of running) {
		const key = conflict.group?.id ?? conflict.id;
		if (seen.has(key)) continue;
		seen.add(key);
		await queued(() => combatStep(combat, conflict, newRound));
	}
}

/**
 * One cue from the combat for a conflict and its group.
 * @param {Combat} combat
 * @param {object} conflict
 * @param {boolean} newRound
 */
async function combatStep(combat, conflict, newRound) {
	const state = () => {
		const pairs = groupPairs(getConflict(conflict.id) ?? conflict).filter((pair) => pair.status === "active");
		const step = pairs.every((pair) => ["outside", "paused"].includes(pair.step)) ? "outside" : pairs.every((pair) => pair.step === "choose") ? "choose" : "mixed";
		const predators = new Set(pairs.flatMap((pair) => pair.sides[sideOf(pair, "predator")].actors));
		return { pairs, step, picked: pairs.every((pair) => SIDES.every((side) => pair.picked[side])), predators };
	};
	let current = state();
	if (!current.pairs.length) return;
	const run = (action) => (conflict.group ? HANDLERS[`group${action[0].toUpperCase()}${action.slice(1)}`] : HANDLERS[action]).run(getConflict(conflict.id), { internal: true }, game.user);
	if (combatCue({ step: current.step, newRound, predatorTurn: false, picked: current.picked }) === "nextRound") {
		await run(conflict.group ? "next" : "nextRound");
		current = state();
		await postNote(null, t("spycraft.conflict.combatChoose", { name: conflict.group?.name ?? conflict.name, round: combat.round }), { mode: "public" });
	}
	const predatorTurn = current.predators.has(combat.combatant?.actor?.uuid);
	const cue = combatCue({ step: current.step, newRound: false, predatorTurn, picked: current.picked });
	if (cue === "reveal") await run("reveal");
	else if (cue === "remindPicks") await postNote(null, t("spycraft.conflict.combatPicksMissing", { name: conflict.group?.name ?? conflict.name }), { mode: "gm" });
}

/**
 * Start a conflict (GM).
 * @param {object} input {type, name, pursuit, sides: {a, b}, hunters}; side a is the Predator.
 * @returns {Promise<{id: string}|null>}
 */
export const startConflict = (input) => conflictAction("create", input);

/** Conflicts whose helpers' cards wait to reach their leaders, so a burst of updates syncs once. */
const pendingHelp = new Map();

/**
 * Pass a helper's card to its leader soon, on the active GM's client only.
 * @param {{id: string, side: string, prompt?: string|null}} link
 */
function scheduleHelp(link) {
	if (!String(link.prompt ?? "").startsWith("help:") || game.users.activeGM !== game.user) return;
	const key = `${link.id}|${link.side}`;
	clearTimeout(pendingHelp.get(key));
	pendingHelp.set(key, setTimeout(() => {
		pendingHelp.delete(key);
		const conflict = getConflict(link.id);
		if (conflict?.step === "roll") syncHelp(conflict, link.side);
	}, 100));
}

/** Called during init. */
export function registerConflicts() {
	CONFIG.queries[QUERY] = async (data, { user }) => runAction(data?.action, data ?? {}, user);
	const refresh = (message) => {
		if (!indexMessage(message)) return;
		scheduleHelp(cardState(message).conflict);
		Hooks.callAll(CONFLICT_HOOK);
	};
	Hooks.on("createChatMessage", refresh);
	Hooks.on("updateChatMessage", refresh);
	Hooks.on("deleteChatMessage", (message) => {
		const link = cardState(message)?.conflict;
		if (!link) return;
		if (linkedCards.get(linkKey(link)) === message.id) linkedCards.delete(linkKey(link));
		Hooks.callAll(CONFLICT_HOOK);
	});
	Hooks.on("updateCombat", onCombatUpdate);
	Hooks.once("ready", () => {
		for (const message of game.messages) indexMessage(message);
	});
	// A manhunt's Chase dice boost only the chase's own checks (p387).
	registerDiceReserve("conflict", {
		available(state) {
			const link = state?.conflict;
			const conflict = link?.id ? getSetting(SETTINGS.conflicts)?.[link.id] : null;
			return conflict?.status === "active" ? (conflict.sides[link.side]?.reserve ?? 0) : 0;
		},
		label: (_state, count) => t("spycraft.conflict.reserveBoost", { count }),
		async spend(state, count) {
			const answer = await conflictAction("spendReserve", { id: state.conflict.id, side: state.conflict.side, count });
			return Boolean(answer?.spent);
		},
		refund: (state, count) => conflictAction("refundReserve", { id: state.conflict.id, side: state.conflict.side, count })
	});
}
