import { cardState, checkCardUpdate } from "../../chat/check-card.js";
import { synergyBoost } from "../../chat/group-card.js";
import { t, warn } from "../../i18n.js";
import { cardOutcome } from "../../rules/check-card.js";
import { sideHelp } from "../../rules/conflict-play.js";
import { PROMPT_TAGS, crisisCheck, promptModifiers, roleOf, sidePowerItems } from "../../rules/conflicts.js";
import { rollSkillCheck } from "../check.js";
import { rollSave } from "../save.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { helpId } from "./constants.js";
import { sideCheck, sideHelpers, sideModifiers, sideRoller } from "./reading.js";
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
		},
		// A hacking side's computer, whose Power Rating the check uses: an optimized one saves after it (p129; M141).
		...(sidePowerItems(conflict, side).length ? { cardExtra: { powerItems: sidePowerItems(conflict, side) } } : {})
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
	// A Crisis is each participant's own (p369, p372; M123); the rest, the side's roller's.
	const actor = actorOf((prompt.kind === "crisis" && prompt.actor) || conflict.sides[prompt.side].roller);
	if (!actor) return conflictAction("promptFlat", { id: conflict.id, prompt: prompt.id });
	const role = roleOf(conflict, prompt.side);
	// What covers every check of the conflict, not just the opposed one: the fastest pilot's Room bonus on a chase's
	// Maneuver checks, a manhunt's clues, a strung-along infiltrator's error range (p366, p381, p387; M137).
	const every = (maneuver) => {
		const { value, error } = promptModifiers(conflict, role, { maneuver });
		return value || error ? { modifier: value, error } : {};
	};
	const link = { id: conflict.id, round: conflict.round, side: prompt.side, prompt: prompt.id };
	const reason = t(`spycraft.conflict.prompts.${prompt.kind}`);
	if (prompt.kind === "crisis") {
		const rolled = crisisCheck(conflict, role);
		if (rolled.saves) return rollSave(actor, save ?? "will", { dc: prompt.dc, reason, conflict: link });
		const { skill, check, attribute } = rolled.maneuver ? sideCheck({ ...conflict, strategies: {} }, prompt.side) : rolled;
		return rollSkillCheck(actor, skill, { check: check ?? "", attribute, dc: prompt.dc, conflict: { ...link, ...every(Boolean(rolled.maneuver)) } });
	}
	// A streamlined interrogation's one Intimidate check (p382), with Table 6.11's modifiers fixed as the GC set them.
	if (prompt.kind === "quick") {
		const { tags } = sideCheck({ ...conflict, strategies: {} }, prompt.side);
		const request = { message: "", dc: prompt.dc, hideDc: false, threat: 0, error: prompt.error ?? 0, modifier: prompt.modifier ?? 0, mode: "", reason };
		return rollSkillCheck(actor, prompt.skill, { check: "", attribute: prompt.attribute, dc: prompt.dc, conflict: { ...link, tags }, request });
	}
	const checks = {
		trace: { skill: "computers", attribute: "int" },
		probe: { skill: "computers", attribute: "int" },
		conspiracy: { skill: "impress", attribute: "cha" },
		profile: { skill: "investigation", check: "canvassArea", attribute: null }
	};
	const { skill, check = null, attribute } = checks[prompt.kind];
	return rollSkillCheck(actor, skill, { check: check ?? "", attribute, dc: prompt.dc, conflict: { ...link, tags: PROMPT_TAGS[prompt.kind] ?? null, ...every(false) } });
}
