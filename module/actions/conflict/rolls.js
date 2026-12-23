import { cardState, checkCardUpdate } from "../../chat/check-card.js";
import { synergyBoost } from "../../chat/group-card.js";
import { t, warn } from "../../i18n.js";
import { cardOutcome } from "../../rules/check-card.js";
import { sideHelp } from "../../rules/conflict-play.js";
import { activeHelpers } from "../../rules/conflict-table.js";
import { PROMPT_TAGS, crisisCheck, otherSide, promptCheck, promptModifiers, roleOf, sidePowerItems } from "../../rules/conflicts.js";
import { rollSkillCheck } from "../check.js";
import { rollSave } from "../save.js";
import { targetedActor } from "../scene.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { helpId } from "./constants.js";
import { controlsSide, sideCheck, sideHelpers, sideModifiers, sideRoller } from "./reading.js";
import { conflictAction } from "./run.js";

// ---------- Linked check cards ----------

/** Check cards linked to a conflict, by "id|round|prompt|side", latest last. */
export const linkedCards = new Map();

/** @param {{id: string, round: number, side: string, prompt?: string|null}} link */
export const linkKey = ({ id, round, side, prompt }) => `${id}|${round}|${prompt ?? ""}|${side}`;

/**
 * Note a message if it's a card linked to a conflict.
 * @param {ChatMessage} message
 * @returns {boolean} Whether it was one.
 */
export function indexMessage(message) {
	const link = cardState(message)?.conflict;
	if (!link?.id) return false;
	linkedCards.set(linkKey(link), message.id);
	return true;
}

/**
 * Where a conflict keeps the card it accepted for a side this round, or for one of its prompts or helpers (M157).
 * @param {{round: number, side: string, prompt?: string|null}} link
 * @returns {string}
 */
export const cardSlot = ({ round, side, prompt }) => `${round}|${prompt ?? ""}|${side}`;

/**
 * The card linked to a side this round, or to one of its prompts or helpers: the one the GC's client accepted and
 * recorded on the conflict (M157), or, for a conflict from before that record, the latest this client saw.
 * @param {object} conflict
 * @param {string} side
 * @param {string|null} [prompt]
 * @returns {ChatMessage|undefined}
 */
export function linkedCard(conflict, side, prompt = null) {
	if (conflict.cards) return game.messages.get(conflict.cards[cardSlot({ round: conflict.round, side, prompt })] ?? "");
	return game.messages.get(linkedCards.get(linkKey({ id: conflict.id, round: conflict.round, side, prompt })));
}

/**
 * Whether a conflict's slot for a card's link is open (M157): the conflict keeps its cards and is active, the link is
 * this round's, and no card still in the log holds the slot (its card deleted frees it).
 * @param {object|null|undefined} conflict
 * @param {{round: number, side: string, prompt?: string|null}|null|undefined} link
 * @returns {boolean}
 */
export function slotOpen(conflict, link) {
	if (!conflict?.cards || conflict.status !== "active" || !link || link.round !== conflict.round) return false;
	const held = conflict.cards[cardSlot(link)];
	return !(held && game.messages.has(held));
}

/**
 * Whether a card may take a conflict's slot (M157): the first for the round's side, prompt or helper, rolled by a user who
 * plays that side, while the slot is free (its card deleted frees it).
 * @param {object} conflict
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export function acceptsCard(conflict, message) {
	const link = cardState(message)?.conflict;
	if (!slotOpen(conflict, link)) return false;
	const author = message.author;
	return Boolean(author) && controlsSide(conflict, link.side, author);
}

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
		attribute: state.attribute,
		// What the sure-success abilities do to the round (module/rules/sure-success.js sureRound): the most the roller
		// succeeds against anyway (p34), Long Con's set result (p70), and Behind Closed Doors' more Advantages (p79).
		error: Boolean(outcome.error),
		...(state.autoSucceed ? { autoSucceed: state.autoSucceed } : {}),
		...(state.declared && state.dc == null ? { declared: true } : {}),
		...(state.moreAdvantages ? { moreAdvantages: state.moreAdvantages } : {})
	};
}

/**
 * The helpers' rolls for a side this round, by helper UUID.
 * @param {object} conflict
 * @param {string} side
 * @returns {Map<string, object|null>}
 */
export function helperRolls(conflict, side) {
	// A helper sitting the round out doesn't hold it (M160 item 4).
	const helpers = activeHelpers(sideHelpers(conflict, side).map((actor) => actor.uuid), conflict.sitOut?.[side]);
	return new Map(helpers.map((uuid) => [uuid, readRoll(conflict, side, { id: helpId(uuid) })]));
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
export async function syncHelp(conflict, side) {
	const message = linkedCard(conflict, side);
	const state = cardState(message);
	if (!state || conflict.flat?.[side]) return;
	const rolled = [...helperRolls(conflict, side).values()].filter(Boolean);
	if (!rolled.length && !state.cooperative) return;
	const { synergy, unnamed, ruined } = sideHelp({ leaderResult: cardOutcome(state).baseResult, helpers: rolled, boost: synergyBoost(state.actor), max: state.synergyMax });
	const current = state.cooperative;
	if (current?.synergy === synergy && current?.unnamed === unnamed && current?.ruined === ruined) return;
	const update = await checkCardUpdate(message, { type: "cooperative", cooperative: { synergy, unnamed, ruined } });
	if (update) await ChatMessage.implementation.updateDocuments([update]);
}

// ---------- Rolling (any user, for a side they control) ----------

/**
 * Whom a side's check in the conflict is aimed at: the character this user has targeted when they're on the other
 * side, and otherwise no one. A target left over from a fight, or anyone outside the conflict, isn't whom the check is
 * made against, so their disposition, conditions and rules stay off it.
 * @param {object} conflict
 * @param {string} side The side rolling.
 * @returns {Actor|false} False for no one, which rollSkillCheck doesn't fill in from the targets.
 */
function aimOf(conflict, side) {
	const target = targetedActor();
	if (!target) return false;
	const other = conflict.sides[otherSide(side)];
	const against = new Set([...(other?.actors ?? []), other?.roller].filter(Boolean));
	// A side may hold an NPC by its world actor while the map shows its unlinked token.
	const base = target.isToken ? target.token?.baseActor?.uuid : null;
	return against.has(target.uuid) || (base && against.has(base)) ? target : false;
}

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
	// Only the leader's own player, or the GC, rolls the side's check: a teammate helps (p93; F-054).
	if (!game.user.isGM && !actor.isOwner) return warn("spycraft.conflict.notYourLeader", { name: actor.name });
	const { skill, check, attribute, tags } = sideCheck(conflict, side, twist);
	// A Twist's Bluff check isn't a Maneuver check, so the fastest vehicle's bonus stays off it (Table 6.1 **; M158).
	const { modifier, error, rows } = sideModifiers(conflict, side, { twist });
	const called = calledOf(rows);
	const powerItems = sidePowerItems(conflict, side);
	return rollSkillCheck(actor, skill, {
		check: check ?? "",
		attribute,
		aimedAt: aimOf(conflict, side),
		conflict: {
			id: conflict.id, round: conflict.round, side, modifier: modifier - called, called, error, tags,
			// What widened the error range, named on the card (a paced round's Breaking Points or Hold Out, F-168).
			errorNotes: rows.filter((row) => row.error).map((row) => ({ name: t(`spycraft.conflict.modifiers.${row.label}`), part: "error", value: row.error })),
			// A seductive NPC's +4 in a seduction (p452).
			type: conflict.type,
			synergy: sideHelpers(conflict, side).length ? ["tactics"] : []
		},
		// A hacking side's computer, whose Power Rating the check uses: an optimized one saves after it (p129; M141).
		...(powerItems.length ? { cardExtra: { powerItems } } : {})
	});
}

/**
 * What a called Strategy costs the side's check (Driving Instincts, p194–195), apart from the rest of the round's
 * modifiers, so the check's card names it on its own line (F-085).
 * @param {{label: string, value: number}[]} rows sideModifiers' rows.
 * @returns {number}
 */
const calledOf = (rows) => rows.filter((row) => row.label === "called").reduce((sum, row) => sum + row.value, 0);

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
	const { modifier, error, rows } = sideModifiers(conflict, side, { maneuver: String(leader.check ?? "").startsWith("maneuver") });
	const called = calledOf(rows);
	const help = sideHelp({ leaderResult: leader.baseResult ?? leader.result, helpers: [] });
	return rollSkillCheck(actor, leader.skill, {
		check: leader.check ?? "",
		attribute: leader.attribute,
		dc: help.helperDc,
		aimedAt: aimOf(conflict, side),
		conflict: { id: conflict.id, round: conflict.round, side, prompt: helpId(uuid), role: "helper", modifier: modifier - called, called, error, tags }
	});
}

/**
 * Roll the check a prompt calls for: a Crisis check or save, or a Trace,
 * Probe, Conspiracy or Profile check, at its DC.
 * @param {object} conflict
 * @param {object} prompt
 * @param {string} [save] For a brainwashing Crisis: "fortitude" or "will".
 * @param {number|string} [pick] For a prompt with a choice of checks (a Profile's): its index in PROMPT_CHECKS.
 */
export async function rollForPrompt(conflict, prompt, save, pick = 0) {
	// A Crisis is each participant's own (p369, p372; M123); the rest, the side's roller's.
	const actor = actorOf((prompt.kind === "crisis" && prompt.actor) || conflict.sides[prompt.side].roller);
	if (!actor) return conflictAction("promptFlat", { id: conflict.id, prompt: prompt.id });
	const role = roleOf(conflict, prompt.side);
	// What covers every check of the conflict, not just the opposed one: the fastest pilot's Room bonus on a chase's
	// Maneuver checks, a manhunt's clues, a strung-along infiltrator's error range (p366, p381, p387; M137).
	// The fastest vehicle's bonus is its own pilot's (M158).
	const every = (maneuver) => {
		const { value, error } = promptModifiers(conflict, role, { maneuver, pilot: actor.uuid });
		return value || error ? { modifier: value, error } : {};
	};
	const link = { id: conflict.id, round: conflict.round, side: prompt.side, prompt: prompt.id };
	const reason = t(`spycraft.conflict.prompts.${prompt.kind}`);
	if (prompt.kind === "crisis") {
		const rolled = crisisCheck(conflict, role);
		if (rolled.saves) return rollSave(actor, save ?? "will", { dc: prompt.dc, reason, conflict: link });
		const { skill, check, attribute } = rolled.maneuver ? sideCheck({ ...conflict, strategies: {} }, prompt.side) : rolled;
		return rollSkillCheck(actor, skill, { check: check ?? "", attribute, dc: prompt.dc, aimedAt: aimOf(conflict, prompt.side), conflict: { ...link, ...every(Boolean(rolled.maneuver)) } });
	}
	// A streamlined interrogation's one Intimidate check (p382), with Table 6.11's modifiers fixed as the GC set them.
	if (prompt.kind === "quick") {
		const { tags } = sideCheck({ ...conflict, strategies: {} }, prompt.side);
		const request = { message: "", dc: prompt.dc, hideDc: false, threat: 0, error: prompt.error ?? 0, modifier: prompt.modifier ?? 0, mode: "", reason };
		return rollSkillCheck(actor, prompt.skill, { check: "", attribute: prompt.attribute, dc: prompt.dc, conflict: { ...link, tags }, request });
	}
	// A Profile's check is Canvass Area or Perception, the roller's pick (p387; M143).
	const { skill, check, attribute } = promptCheck(prompt.kind, pick);
	return rollSkillCheck(actor, skill, { check: check ?? "", attribute, dc: prompt.dc, aimedAt: aimOf(conflict, prompt.side), conflict: { ...link, tags: PROMPT_TAGS[prompt.kind] ?? null, ...every(false) } });
}
