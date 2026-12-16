import { postNote, showDice } from "../chat/cards.js";
import { cardState, commitCheckChange, registerCardControls, registerCardNotes } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { dodgeMisses, forceFailDue, forceMissDue, forgoCriticalDue, misfortuneDiscard } from "../rules/chance.js";
import { cardOutcome } from "../rules/check-card.js";
import { reactionTriggered } from "../rules/feat-rules.js";
import { SYSTEM_ID } from "../system-id.js";
import { adjustAgentDice, adjustGcDice, refundRollerDice, rollActionDice, rollerDice, spendRollerDice } from "./action-dice.js";
import { targetKind } from "./damage.js";
import { actorRules, registerReaction, spendRuleUses, usesLeftFor } from "./feat-rules.js";
import { shownName } from "./scene.js";

/**
 * M110: the Chance feats' reactions on an attack card (p192; module/rules/chance.js holds the pure parts).
 * - Lucky Break (`forceMiss`): the target's reaction to a hit by 1 or less; it misses instead.
 * - Peculiar Dodge (`dodgeRoll`): the target's reaction to a hit, before any threat is activated: 1 action die spent and
 *   rolled without exploding, and an odd face makes the hit a miss.
 * - Misfortune (`discard`): the attacker's reaction to a threat left unactivated on a player or special character: 1
 *   die spent, the threat given up, and the target (or the GC, for an NPC) discards 1.
 * The card changes are made on the GM's client, since the reactor seldom owns the attack card.
 */

/** GM query recording a Chance feat's change on an attack card. */
const CHANCE_QUERY = `${SYSTEM_ID}.chanceReaction`;

/**
 * Whose pool Misfortune's discard comes out of (module/rules/chance.js misfortuneDiscard).
 * @param {Actor|null} target
 * @returns {"agent"|"gc"|null}
 */
const discardFrom = (target) => misfortuneDiscard({
	player: target?.type === "agent" && Boolean(target.hasPlayerOwner),
	special: targetKind(target) === "special"
});

/**
 * Whether a Chance feat's reaction can still change an attack card, as chanceReaction checks when it's pressed.
 * @param {object|null} state The card's.
 * @param {object} rule
 * @returns {boolean}
 */
function chanceAvailable(state, rule) {
	if (!state) return false;
	const outcome = cardOutcome(state);
	if (rule.forceMiss) return state.attack ? forceMissDue(state, outcome) : forceFailDue(state, outcome, rule.by ?? 1);
	if (rule.dodgeRoll) return forceMissDue(state, outcome, { beforeThreat: true });
	if (rule.discard) return forgoCriticalDue(state, outcome) && Boolean(discardFrom(fromUuidSync(state.attack?.target?.uuid ?? "")));
	return true;
}

/**
 * Answer an attack card with a Chance feat's reaction (module/actions/feat-rules.js react).
 * @param {ChatMessage} message
 * @param {Actor} actor The reactor.
 * @param {object} rule
 * @returns {Promise<unknown>}
 */
export async function chanceReaction(message, actor, rule) {
	const state = cardState(message);
	const outcome = state ? cardOutcome(state) : null;
	const name = shownName(actor);
	if (rule.forceMiss && !state?.attack) {
		// A skill check aimed at the holder that succeeded by 1 or less fails instead (p192; M138).
		if (!forceFailDue(state, outcome, rule.by ?? 1)) return warn("spycraft.chance.tooLate", { rule: rule.name });
		if (!(await record(message, actor, rule, [{ type: "forceFail", by: rule.name, within: rule.by ?? 1 }]))) return warn("spycraft.check.changeRefused");
		await spendRuleUses(actor, [rule]);
		return postNote(actor, t("spycraft.chance.luckyFail", { name, rule: rule.name }));
	}
	if (rule.forceMiss) {
		// Still a hit by 1 or less: a boost since the button was drawn can take it past Lucky Break's reach (p192).
		if (!forceMissDue(state, outcome) || !reactionTriggered(rule, outcome, state.dc)) return warn("spycraft.chance.tooLate", { rule: rule.name });
		if (!(await record(message, actor, rule, [{ type: "forceMiss", by: rule.name }]))) return warn("spycraft.check.changeRefused");
		await spendRuleUses(actor, [rule]);
		return postNote(actor, t("spycraft.chance.luckyBreak", { name, rule: rule.name }));
	}
	if (rule.dodgeRoll) {
		if (!forceMissDue(state, outcome, { beforeThreat: true })) return warn("spycraft.chance.tooLate", { rule: rule.name });
		const paid = await spendRollerDice(actor, 1);
		if (paid === false) return null;
		const roll = await rollActionDice({ count: 1, die: rollerDice(actor).die, explode: "none" });
		await showDice(roll, message);
		const misses = dodgeMisses(roll.total);
		if (!(await record(message, actor, rule, misses ? [{ type: "forceMiss", by: rule.name, beforeThreat: true }] : []))) {
			await refundRollerDice(actor, paid);
			return warn("spycraft.check.changeRefused");
		}
		await spendRuleUses(actor, [rule]);
		return postNote(actor, t(misses ? "spycraft.chance.dodged" : "spycraft.chance.notDodged", { name, rule: rule.name, result: roll.total }));
	}
	if (rule.discard) {
		const target = fromUuidSync(state?.attack?.target?.uuid ?? "");
		if (!target) return warn("spycraft.check.gone");
		if (!forgoCriticalDue(state, outcome)) return warn("spycraft.chance.tooLate", { rule: rule.name });
		const from = discardFrom(target);
		if (!from) return warn("spycraft.chance.standardTarget", { rule: rule.name, target: shownName(target) });
		const paid = await spendRollerDice(actor, rule.discard);
		if (paid === false) return null;
		if (!(await record(message, actor, rule, [{ type: "forgoCritical" }]))) {
			await refundRollerDice(actor, paid);
			return warn("spycraft.check.changeRefused");
		}
		await spendRuleUses(actor, [rule]);
		return postNote(actor, t(from === "gc" ? "spycraft.chance.gcDiscards" : "spycraft.chance.discards", {
			name, rule: rule.name, target: shownName(target), count: rule.discard
		}));
	}
	return null;
}

/**
 * Record the reaction on the card, with its changes, on the GM's client.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @param {object} rule
 * @param {object[]} changes
 * @returns {Promise<boolean>}
 */
async function record(message, actor, rule, changes) {
	return Boolean(await askOrRun(CHANCE_QUERY, onChanceQuery, { messageId: message.id, actor: actor.uuid, ref: rule.ref, changes }));
}

/**
 * On the GM's client: the reaction, which must be the asking user's character's and on its side of the card, marked
 * used, its changes made in one update, and Misfortune's dice discarded.
 * @param {{messageId: string, actor: string, ref: string, changes: object[]}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onChanceQuery({ messageId, actor: uuid, ref, changes }, { user }) {
	const message = game.messages.get(messageId);
	const state = cardState(message);
	const actor = fromUuidSync(uuid ?? "");
	if (!state || !actor || !(user.isGM || actor.testUserPermission(user, "OWNER"))) return false;
	const rule = actorRules(actor).find((entry) => entry.ref === ref && entry.kind === "reaction");
	if (!rule) return false;
	// A skill card takes Lucky Break alone, from the check's target (p192; M138); it marks itself with its forced failure.
	if (!state.attack) {
		if (!rule.forceMiss || state.target?.uuid !== actor.uuid) return false;
		const fail = (changes ?? []).filter((entry) => entry?.type === "forceFail");
		return fail.length ? Boolean(await commitCheckChange(message, fail)) : false;
	}
	const side = rule.side ?? "attacker";
	if ((side === "target" ? state.attack.target?.uuid : state.actor) !== actor.uuid) return false;
	// The card as it stands now must still set the reaction off (Lucky Break's hit by 1 or less, p192).
	if (rule.trigger && !reactionTriggered(rule, cardOutcome(state), state.dc)) return false;
	const all = [{ type: "featReaction", ref }, ...(changes ?? []).filter((entry) => ["forceMiss", "forgoCritical"].includes(entry?.type))];
	// Every change must go through, or none is made.
	if (!(await commitCheckChange(message, all))) return false;
	const count = all.some((entry) => entry.type === "forgoCritical") ? Math.max(0, Math.trunc(Number(rule.discard) || 0)) : 0;
	if (count) {
		const target = fromUuidSync(state.attack.target?.uuid ?? "");
		const from = discardFrom(target);
		if (from === "agent") await adjustAgentDice(target, -count);
		else if (from === "gc") await adjustGcDice(-count);
	}
	return true;
}

/**
 * The lines an attack card shows for a Chance feat's change.
 * @param {object} state
 * @returns {string[]}
 */
function chanceNotes(state) {
	const lines = [];
	if (state?.forcedFail) lines.push(t("spycraft.chance.failedNote", { rule: typeof state.forcedFail === "string" ? state.forcedFail : "" }));
	if (state?.attack?.forcedMiss) lines.push(t("spycraft.chance.missedNote", { rule: typeof state.attack.forcedMiss === "string" ? state.attack.forcedMiss : "" }));
	if (state?.attack?.criticalForgone) lines.push(t("spycraft.chance.forgoneNote"));
	return lines;
}

/**
 * Lucky Break's button on a skill card aimed at its holder (p192; M138): offered to the target's owner while the check
 * succeeded by 1 or less and the scene's use is left. Attack cards offer it with the other reactions
 * (module/actions/feat-rules.js reactionControls).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {{action: string, icon: string, label: string, run: () => Promise<unknown>}[]}
 */
function skillLuckControls(message, state) {
	if (!state || state.attack || !state.target?.uuid || !message.isContentVisible) return [];
	const outcome = cardOutcome(state);
	if (!forceFailDue(state, outcome)) return [];
	const target = fromUuidSync(state.target.uuid);
	if (!target?.isOwner) return [];
	const left = usesLeftFor(target);
	return actorRules(target)
		.filter((rule) => rule.kind === "reaction" && rule.forceMiss && rule.side === "target" && forceFailDue(state, outcome, rule.by ?? 1)
			&& !(rule.uses && left(rule) <= 0))
		.map((rule, index) => ({
			action: `luckyFail-${index}`,
			icon: "fa-solid fa-clover",
			label: t("spycraft.chance.luckyFailButton", { name: rule.name }),
			run: () => chanceReaction(message, target, rule)
		}));
}

/** Called during init. */
export function registerChance() {
	CONFIG.queries[CHANCE_QUERY] = onChanceQuery;
	registerCardNotes(chanceNotes);
	registerCardControls(skillLuckControls);
	// The hit misses, a die's odd roll makes it miss, or the target discards a die (Lucky Break, Peculiar Dodge,
	// Misfortune, p192). Each records itself on the card and spends its use once it goes ahead.
	// Its button only while it can still change the card (F-130): Peculiar Dodge before a threat is activated, Misfortune
	// against a player or special character, both while the card still allows them.
	registerReaction({
		fields: ["forceMiss", "dodgeRoll", "discard"], run: (message, actor, rule) => chanceReaction(message, actor, rule),
		available: (message, _actor, rule) => chanceAvailable(cardState(message), rule)
	});
}
