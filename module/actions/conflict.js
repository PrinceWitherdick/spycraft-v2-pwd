import { postCard, postNote, renderCard } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { signed, t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { abilityKey } from "../rules/classes.js";
import { findStrategy } from "../rules/conflict-strategies.js";
import {
	CHASE_CLASS_BY_VEHICLE,
	CHASE_MODES,
	CONFLICT_TYPES,
	LEAD_MAX,
	MANHUNT_RADIUS,
	ROLES,
	SIDES,
	SOFTWARE_SKIP,
	advantageNumbers,
	applyAdvantages,
	brainwashStartingLead,
	chaseModeFor,
	chaseStartingLead,
	conflictWinner,
	crisisCheck,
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
	splitDuration,
	strategyOptions
} from "../rules/conflicts.js";
import { RATINGS } from "../rules/organizations.js";
import { askActiveGm } from "../queries.js";
import { CONFLICT_HOOK, SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { giveRollerDice } from "./action-dice.js";
import { rollSkillCheck } from "./check.js";
import { applyDamage } from "./damage.js";
import { organizationOf } from "./membership.js";
import { rollSave } from "./save.js";
import { currentThreatLevel } from "./threat-level.js";

/**
 * Dramatic Conflicts (Chapter 6): the conflicts in play, kept in a world
 * setting by the active GM; each side's secret Strategy; the round's
 * opposed check, rolled as ordinary check cards linked to the conflict;
 * and the Advantages the winner chooses (module/rules/conflicts.js).
 *
 * Everything that changes a conflict runs on the active GM's client. Other
 * users ask through the `conflict` query, which checks they control the
 * side they act for. A Strategy picked but not yet revealed lives only in
 * the GM's own client setting, so no player can read it early (p365).
 */

/** GM query that runs a conflict action for another user. */
const QUERY = `${SYSTEM_ID}.conflict`;

/** The steps of a round (p365), plus a paused round. */
export const STEPS = Object.freeze(["choose", "roll", "advantages", "prompts", "outside", "paused"]);

/** Starting setup for each conflict type: the GC's choices and each type's running state. */
const SETUP = Object.freeze({
	chase: { room: "open", ships: false, smash: { side: null, points: 0 } },
	brainwashing: { approach: "mental" },
	hacking: { access: "external", security: 5, priorBackDoor: null, backDoor: null, silhouettes: 0 },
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
 * Conflicts in the order they began, active ones first.
 * @returns {object[]}
 */
export function conflictList() {
	return Object.values(allConflicts()).sort((a, b) => (a.status === b.status ? a.created - b.created : a.status === "active" ? -1 : 1));
}

/**
 * @param {string} uuid
 * @returns {Actor|null}
 */
const actorOf = (uuid) => (uuid ? fromUuidSync(uuid) : null) ?? null;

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
	const stats = {
		acceleration: side.stats?.acceleration ?? null,
		turning: side.stats?.turning ?? null,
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
	if (agent) abilities = (agent.system.classes ?? []).flatMap((cls) => (cls.abilities ?? []).map((ability) => ability.key));
	else if (actor?.type === "npc") {
		abilities = (actor.system.qualities ?? []).filter((entry) => entry.key === "classAbility").map((entry) => abilityKey(entry.choice));
	}
	return {
		lead: conflict.lead,
		approach: setup.approach,
		stats,
		feats: actor ? actor.items.filter((item) => item.type === "feat").map((item) => item.name) : null,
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
	return strategyOptions(conflict.type, roleOf(conflict, side), sideFacts(conflict, side));
}

/**
 * What a side rolls for the round's opposed check: its Strategy's skill, a
 * Twist's, or the conflict's own (p366–389).
 * @param {object} conflict
 * @param {string} side
 * @param {number|null} [twist] An index into the conflict's Twist skills.
 * @returns {{skill: string, check: string|null, attribute: string|null}}
 */
export function sideCheck(conflict, side, twist = null) {
	const type = CONFLICT_TYPES[conflict.type];
	if (twist != null && type.twist[twist]) {
		const [skill, attribute] = type.twist[twist];
		return { skill, check: null, attribute };
	}
	const strategy = findStrategy(conflict.type, conflict.strategies?.[side]);
	if (strategy?.skill) return { skill: strategy.skill[0], check: null, attribute: strategy.skill[1] };
	if (conflict.type === "chase") {
		const [skill, check] = CHASE_MODES[conflict.sides[side].stats?.mode] ?? CHASE_MODES.foot;
		return { skill, check, attribute: null };
	}
	const role = roleOf(conflict, side);
	const [skill, attribute] = type.checks[role];
	// An interrogator uses Str for physical force and Wis for mental tricks (p382).
	if (conflict.type === "interrogation" && role === "predator") return { skill, check: null, attribute: conflict.setup?.force === "physical" ? "str" : "wis" };
	return { skill, check: null, attribute };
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
 * A side's modifiers this round: its Strategy's and the situation's (p365–390).
 * @param {object} conflict
 * @param {string} side
 * @returns {{modifier: number, error: number, rows: {label: string, value: number, error: number}[]}}
 */
export function sideModifiers(conflict, side) {
	const strategy = findStrategy(conflict.type, conflict.strategies?.[side]);
	const rows = [
		...(strategy ? [{ label: "strategy", value: strategy.modifier, error: 0 }] : []),
		...situationModifiers(conflict, roleOf(conflict, side))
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
 * A roll for a side this round, or for one of its prompts: from its linked
 * check card, or the GM's flat roll.
 * @param {object} conflict
 * @param {string} side
 * @param {object|null} [prompt]
 * @returns {{result: number, bonus: number, natural: number|null, critical: boolean, criticalFailure: boolean, success: boolean|null, hidden: boolean}|null}
 */
export function readRoll(conflict, side, prompt = null) {
	const flat = prompt ? prompt.flat : conflict.flat?.[side];
	if (flat) return { ...flat, hidden: false };
	const message = game.messages.get(linkedCards.get(linkKey({ id: conflict.id, round: conflict.round, side, prompt: prompt?.id })));
	const state = cardState(message);
	if (!state) return null;
	const outcome = cardOutcome(state);
	return {
		result: outcome.result,
		bonus: outcome.bonus,
		natural: state.natural,
		critical: outcome.critical,
		criticalFailure: outcome.criticalFailure,
		success: outcome.success,
		hidden: !message.isContentVisible
	};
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

// ---------- Rolling (any user, for a side they control) ----------

/**
 * Roll a side's opposed check for the round.
 * @param {object} conflict
 * @param {string} side
 * @param {number|null} [twist]
 */
export async function rollForSide(conflict, side, twist = null) {
	const actor = actorOf(conflict.sides[side].roller);
	if (!actor) return conflictAction("flatRoll", { id: conflict.id, side });
	const { skill, check, attribute } = sideCheck(conflict, side, twist);
	const { modifier, error } = sideModifiers(conflict, side);
	return rollSkillCheck(actor, skill, {
		check: check ?? "",
		attribute,
		conflict: { id: conflict.id, round: conflict.round, side, modifier, error }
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
	return rollSkillCheck(actor, skill, { check: check ?? "", attribute, dc: prompt.dc, conflict: link });
}

// ---------- Running an action on the active GM ----------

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

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 */
async function runAction(action, data, user) {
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
 * Save a conflict.
 * @param {object} conflict
 */
async function save(conflict) {
	await setSetting(SETTINGS.conflicts, { ...allConflicts(), [conflict.id]: conflict });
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
		lines: lines.map(({ text, tone }) => ({ text, good: tone === "good", bad: tone === "bad" })),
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
	if (seconds == null) return "—";
	const { count, unit } = splitDuration(seconds);
	return t(`spycraft.conflict.durations.${unit}`, { count });
}

/**
 * An Advantage as the card lists it: its name, how many times, and what that comes to.
 * @param {string} type
 * @param {string} key
 * @param {number} count
 * @returns {{name: string, count: number, text: string}}
 */
export function advantageEntry(type, key, count) {
	const numbers = advantageNumbers(type, key, count);
	const specific = `spycraft.conflict.advantageText.${type}.${key}`;
	const text = game.i18n.has(specific) ? specific : `spycraft.conflict.advantageText.any.${key}`;
	return { name: t(`spycraft.conflict.advantages.${key}`), count, text: t(text, { count, ...numbers }) };
}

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
 * Mark a conflict ended (p365), to be saved with the rest of an action's changes.
 * @param {object} conflict
 * @param {string} winner The winning side, or "none".
 */
function markEnded(conflict, winner) {
	conflict.status = "ended";
	conflict.winner = winner;
	conflict.step = "outside";
}

/**
 * Post the card that ends a conflict.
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
}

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
 * Ratings (p391); it never rolls.
 * @param {string} type
 * @param {object} input {actors, roller, label, bonus}
 * @returns {object}
 */
function buildSide(type, { actors = [], roller = "", label = "", bonus = 0 }) {
	const found = actors.map(actorOf).filter(Boolean);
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
			mode: chaseModeFor(system.vehicleType, (system.qualityList ?? []).some((quality) => quality.code === "CRW"))
		});
	} else if (rollerActor?.system.attributes) {
		Object.assign(stats, footRatings(rollerActor.system.attributes.str.mod, rollerActor.system.attributes.dex.mod));
	}
	// A cover identity is a Tradecraft pick with a Power Rating (p236); a computer is an Electronic one.
	const ratingsNamed = (pattern) => (rollerActor?.items ?? [])
		.filter((item) => pattern.test(item.name) && Number.isFinite(Number.parseInt(item.system.powerRating, 10)))
		.map((item) => Number.parseInt(item.system.powerRating, 10));
	const computers = ratingsNamed(/computer/i);
	if (computers.length) stats.computer = Math.max(...computers);
	return {
		label: label.trim() || found.map((actor) => actor.name).join(", ") || t("spycraft.conflict.gcSide"),
		actors: uuids,
		roller: rollerActor?.uuid ?? "",
		bonus: Math.trunc(Number(bonus) || 0),
		stats,
		software: { trace: 0, probe: 0 },
		covers: ratingsNamed(/cover identity/i),
		org: Object.fromEntries(RATINGS.map((key) => [key, ratings?.[key] ?? null])),
		twist: 0,
		elude: 0
	};
}

/**
 * The starting Lead the rules suggest for a conflict as set up (p365–389),
 * held to 1–9 so the conflict can begin.
 * @param {object} conflict
 * @returns {{lead: number, impervious?: boolean}}
 */
export function suggestedLead(conflict) {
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
		case "interrogation":
			return { lead: interrogationStartingLead(setup.risk, setup.repeat) };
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
 * A new conflict.
 * @param {object} input {type, name, sides: {a, b}} with side a the Predator.
 * @returns {object}
 */
function buildConflict({ type, name, sides }) {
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
		sides: { a: buildSide(type, sides.a), b: buildSide(type, sides.b) },
		setup: foundry.utils.deepClone(SETUP[type] ?? {}),
		...freshRound()
	};
	conflict.lead = suggestedLead(conflict).lead;
	conflict.duration = roundLength(conflict);
	return conflict;
}

/** What a new round starts with. */
function freshRound() {
	return {
		picked: { a: false, b: false },
		strategies: { a: "", b: "" },
		flat: { a: null, b: null },
		rollOff: { a: null, b: null },
		results: null,
		outcome: null,
		applied: null,
		prompts: []
	};
}

// ---------- The actions ----------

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
			const conflict = buildConflict(data);
			await save(conflict);
			await postConflictCard(conflict, {
				title: t("spycraft.conflict.begins"),
				lines: [
					{ text: t("spycraft.conflict.predatorIs", { name: conflict.sides.a.label }) },
					{ text: t("spycraft.conflict.preyIs", { name: conflict.sides.b.label }) },
					{ text: t("spycraft.conflict.startingLead", { lead: conflict.lead }) }
				]
			});
			return { id: conflict.id };
		}
	},

	/** The GM changes a number or choice in the tracker. */
	patch: {
		gm: true,
		async run(conflict, { path, value }) {
			if (!/^(name|lead|setup\.[\w.]+|sides\.[ab]\.(label|bonus|roller|stats\.\w+|software\.\w+|covers|org\.\w+))$/.test(path)) return null;
			foundry.utils.setProperty(conflict, path, value);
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
			const picks = foundry.utils.deepClone(getSetting(SETTINGS.conflictPicks) ?? {});
			picks[conflict.id] = { ...(picks[conflict.id] ?? {}), [side]: { round: conflict.round, strategy } };
			await setSetting(SETTINGS.conflictPicks, picks);
			conflict.picked[side] = true;
			await save(conflict);
			return { picked: true };
		}
	},

	/** Both sides show their Strategies at once (p365). */
	reveal: {
		gm: true,
		async run(conflict) {
			if (conflict.step !== "choose" || !SIDES.every((side) => conflict.picked[side])) return { warning: "spycraft.conflict.notBothPicked" };
			const picks = foundry.utils.deepClone(getSetting(SETTINGS.conflictPicks) ?? {});
			const mine = picks[conflict.id] ?? {};
			const lost = SIDES.filter((side) => mine[side]?.round !== conflict.round || !findStrategy(conflict.type, mine[side]?.strategy));
			if (lost.length) {
				// This client never saw the pick (another GM's browser, say): ask for it again.
				for (const side of lost) conflict.picked[side] = false;
				await save(conflict);
				return { warning: "spycraft.conflict.pickLost" };
			}
			for (const side of SIDES) conflict.strategies[side] = mine[side].strategy;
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

	/** Compare the rolls (p365): the winner, the margin, and critical results' shift to the Lead. */
	resolve: {
		gm: true,
		async run(conflict) {
			if (conflict.step !== "roll") return { warning: "spycraft.conflict.notNow" };
			const rolls = Object.fromEntries(SIDES.map((side) => [side, readRoll(conflict, side)]));
			if (SIDES.some((side) => !rolls[side])) return { warning: "spycraft.conflict.waitingForRolls" };
			const byRole = Object.fromEntries(ROLES.map((role) => {
				const side = sideOf(conflict, role);
				return [role, { ...rolls[side], rollOff: conflict.rollOff[side] }];
			}));
			const round = resolveRound(byRole);
			if (round.needsRollOff) return { warning: "spycraft.conflict.needsRollOff" };
			const winner = sideOf(conflict, round.winner);
			conflict.results = rolls;
			conflict.outcome = { winner, margin: round.margin, advantages: round.advantages, shift: round.shift };
			conflict.lead += round.shift;
			if (conflict.type === "chase") conflict.setup.smash = smashAfter(conflict.setup.smash, winner);
			conflict.step = "advantages";
			await save(conflict);
		}
	},

	/** The winner's Advantages (p365–390). */
	advantages: {
		async run(conflict, { choices = {}, spendSmash = false }, user) {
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
			const result = applyAdvantages(conflict, { winner, choices: counts, spendSmash, levels });
			const next = result.conflict;
			next.applied = { choices: counts, lead: result.lead };
			next.prompts = result.prompts.map((prompt) => ({ ...prompt, id: foundry.utils.randomID(), status: "", flat: null }));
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
			for (const note of result.notes) lines.push({ text: t(`spycraft.conflict.notes.${note}`) });
			const advantages = Object.entries(counts).map(([key, count]) => advantageEntry(conflict.type, key, count));
			await postConflictCard(next, { title: t("spycraft.conflict.resolutionTitle", { round: conflict.round }), lines, advantages });

			// Stress hits everyone but the winner, and can't be recovered until the conflict ends (p369).
			if (result.stress) await stressSide(next, loserSide, result.stress);
			// Revelation's bonus dice (p372, p380).
			if (result.dice) await giveDice(next, winnerSide, result.dice);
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
			let winner = null;
			const crisis = conflict.prompts.filter((prompt) => prompt.kind === "crisis");
			if (crisis.length) {
				const byRole = Object.fromEntries(crisis.map((prompt) => [roleOf(conflict, prompt.side), promptStatus(conflict, prompt)]));
				const settled = resolveCrisis(conflict.type, byRole);
				conflict.lead += settled.shift;
				for (const role of settled.failed) {
					lines.push({ text: t(`spycraft.conflict.crisisFailed.${conflict.type}`, { name: sideName(conflict, sideOf(conflict, role)) }), tone: "bad" });
				}
				if (settled.winner === "none") winner = "none";
				else if (settled.winner) winner = sideOf(conflict, settled.winner);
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
						}
						break;
					}
					case "conspiracy":
						if (status === "fail") conflict.lead += 1;
						lines.push({ text: t(`spycraft.conflict.conspiracy.${status}`, { name }) });
						break;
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
			if (ending) await postEnding(conflict, ending);
		}
	},

	/** On to the next round (p365), or through a paused one (p369). */
	nextRound: {
		gm: true,
		async run(conflict) {
			if (conflict.status !== "active" || !["outside", "paused"].includes(conflict.step)) return { warning: "spycraft.conflict.notNow" };
			const checked = Boolean(conflict.outcome);
			conflict.elapsed += conflict.duration ?? 0;
			for (const side of SIDES) {
				const entry = conflict.sides[side];
				entry.elude = Math.max(0, (entry.elude ?? 0) - 1);
				// A Twist lasts until the side's next opposed check.
				if (checked && entry.twist && entry.twist < conflict.round) entry.twist = 0;
			}
			if (conflict.type === "manhunt") for (const key of DAILY_MODIFIERS) delete conflict.setup.modifiers?.[key];
			if (conflict.type === "infiltration") conflict.setup.contactMinutes = 0;
			Object.assign(conflict, freshRound());
			conflict.round += 1;
			conflict.haste = conflict.hasteNext ?? 0;
			conflict.hasteNext = 0;
			const previous = conflict.duration;
			if (conflict.paused > 0) {
				conflict.paused -= 1;
				conflict.step = "paused";
				conflict.duration = roundLength(conflict) ?? previous;
			} else {
				conflict.step = "choose";
				conflict.duration = roundLength(conflict);
			}
			await save(conflict);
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
	 * A manhunt's Chase Advantage (p387): a chase at the manhunt's Lead,
	 * with 2 bonus dice for the Predator's chase checks.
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
			await save(chase);
			await giveDice(chase, "a", 2);
			await postConflictCard(chase, {
				title: t("spycraft.conflict.begins"),
				lines: [{ text: t("spycraft.conflict.chaseDice", { name: chase.sides.a.label }) }, { text: t("spycraft.conflict.startingLead", { lead: chase.lead }) }]
			});
			return { id: chase.id };
		}
	}
};

/**
 * Roll a Stress Advantage's damage for each character on a side (p369):
 * `dice`d4 stress each. Vehicles and a side with no characters take none.
 * @param {object} conflict
 * @param {string} side
 * @param {number} dice
 */
async function stressSide(conflict, side, dice) {
	for (const uuid of conflict.sides[side].actors) {
		const actor = actorOf(uuid);
		if (!actor?.system.isCharacter) continue;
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
 * Start a conflict (GM).
 * @param {object} input {type, name, sides: {a, b}}; side a is the Predator.
 * @returns {Promise<{id: string}|null>}
 */
export const startConflict = (input) => conflictAction("create", input);

/** Called during init. */
export function registerConflicts() {
	CONFIG.queries[QUERY] = async (data, { user }) => runAction(data?.action, data ?? {}, user);
	const refresh = (message) => {
		if (indexMessage(message)) Hooks.callAll(CONFLICT_HOOK);
	};
	Hooks.on("createChatMessage", refresh);
	Hooks.on("updateChatMessage", refresh);
	Hooks.on("deleteChatMessage", (message) => {
		const link = cardState(message)?.conflict;
		if (!link) return;
		if (linkedCards.get(linkKey(link)) === message.id) linkedCards.delete(linkKey(link));
		Hooks.callAll(CONFLICT_HOOK);
	});
	Hooks.once("ready", () => {
		for (const message of game.messages) indexMessage(message);
	});
}

