import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { sameSide } from "../rules/combat.js";
import { contagion } from "../rules/contagions.js";
import { poisonImmune, splitAttacks, usedOnThisScene, withTargetUsed } from "../rules/strikes.js";
import { SYSTEM_ID } from "../system-id.js";
import { refundRollerDice, spendRollerDice } from "./action-dice.js";
import { registerAttackStep } from "./attack-steps.js";
import { healTracks } from "./check-results.js";
import { contagionName, exposeTo, hazardsOf, settleContagions } from "./hazards.js";
import { epochs, registerActionPart, registerReaction } from "./feat-rules.js";
import { combatantOf } from "./initiative.js";
import { actorToken, shownName } from "./scene.js";
import { teammatesInSight } from "./team-rules.js";

/**
 * M74: final attacks and special strikes (module/rules/strikes.js holds the pure parts).
 * - Actions: `ownCount` makes any action wait for the character's own Initiative Count in a fight (Darting Weapon and
 *   the other count-start final attacks, p178–190), and `surge` marks Surge of Speed's extra action, which Tempo lets
 *   give a teammate a half action too, or become a final attack (p83).
 * - Hurricane Kick's kicks may go to other adjacent opponents the user targets (p188): `splitKicks`, which the attack
 *   dialog asks after it closes (module/actions/attack/roll.js).
 * - Reactions on an attack card that make no attack: `poison` (Black Palm's, for an action die, p190), `heal`
 *   (Vitalize, once a scene each teammate, p189) and `smash` (Shatter Weapon's Smash at the attacker's weapon, p189).
 */

/** Queries the active GM answers for a player: a poison or healing given to someone else, a teammate's half action. */
export const POISON_QUERY = `${SYSTEM_ID}.strikePoison`;
export const HEAL_QUERY = `${SYSTEM_ID}.strikeHeal`;
export const SURGE_QUERY = `${SYSTEM_ID}.surgeTeammate`;

/** Flags: the poisons that strike once a character has suffered (by id, with the damage they had as it struck), and the targets a
 * once-a-scene reaction met. */
const POISONED_FLAG = "strikePoisons";
const USED_ON_FLAG = "reactionTargets";

/* -------------------------------------------- */
/*  Teammates                                    */
/* -------------------------------------------- */

/**
 * Whether a token is the character's teammate: on the same side by the tokens' dispositions (module/rules/combat.js
 * sameSide), neutral being no side.
 * @param {Actor} actor
 * @param {Token|TokenDocument} token
 * @returns {boolean}
 */
export function isTeammate(actor, token) {
	return sameSide(actorToken(actor)?.disposition, (token?.document ?? token)?.disposition);
}

/* -------------------------------------------- */
/*  Actions                                      */
/* -------------------------------------------- */

/**
 * An action taken on the character's own count, in a fight that's started (Darting Weapon "when your Initiative Count
 * begins", p180). Before the fight starts, or out of one, anyone may.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
async function prepareOwnCount(actor) {
	const combatant = combatantOf(actor);
	if (!combatant) return true;
	const { ownTurn } = await import("./combat-actions.js");
	return ownTurn(combatant);
}

/**
 * Surge of Speed with Tempo from Level 9 (p83): the extra action may be a final attack instead.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{finalAttack: boolean}|false>}
 */
async function prepareSurge(actor, rule) {
	if (!actor.system.featEffects?.surgeFinal) return { finalAttack: false };
	const { chooseOption } = await import("./check.js");
	const picked = await chooseOption({
		title: rule.text, label: t("spycraft.strikes.surgeAs"),
		options: [{ value: "half", label: t("spycraft.strikes.surgeHalf") }, { value: "final", label: t("spycraft.strikes.surgeFinal") }]
	});
	if (!picked) return false;
	return { finalAttack: picked === "final" };
}

/**
 * Surge of Speed with Tempo from Level 5 (p83): a teammate in the fight who can see or hear the character gains a
 * non-attack half action, taken on the character's count. The player picks them from those who can, as the map shows
 * it (module/actions/senses.js; M75).
 * @param {Actor} actor
 */
async function runSurge(actor) {
	if (!actor.system.featEffects?.surgeTeammate) return;
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started) return;
	// Those out of the fight are offered too (able: false).
	const teammates = teammatesInSight(combatant, { able: false });
	if (!teammates.length) return;
	const { chooseOption } = await import("./check.js");
	const picked = await chooseOption({
		title: t("spycraft.strikes.surgeTeammateTitle"), label: t("spycraft.strikes.surgeTeammate"),
		options: [{ value: "", label: t("spycraft.strikes.surgeNobody") }, ...teammates.map((other) => ({ value: other.id, label: other.name }))]
	});
	if (!picked) return;
	const given = await askOrRun(SURGE_QUERY, onSurgeQuery, { combat: combatant.combat.id, combatant: picked, from: combatant.id });
	if (given) await postNote(actor, t("spycraft.strikes.surgeGiven", { name: actor.name, teammate: combatant.combat.combatants.get(picked)?.name ?? "" }));
}

/**
 * On the GM's client (or the owner's): give a teammate a half action this round, beyond their budget, taken on the
 * giver's count (p83; F-241): module/actions/fight-timing.js lets them act then, and takes it back as that count ends
 * if it's still unused.
 * @param {{combat: string, combatant: string, from?: string}} data
 * @returns {Promise<boolean>}
 */
async function onSurgeQuery({ combat: combatId, combatant: id, from = "" }) {
	const combat = game.combats.get(combatId);
	const combatant = combat?.combatants.get(id);
	if (!combatant?.isOwner || !combat.started) return false;
	await combatant.update({
		"system.extraHalves": (combatant.system.extraHalves ?? 0) + 1,
		...(from && from !== id ? { "system.surgeFrom": from, "system.surgeRound": combat.round } : {})
	});
	return true;
}

/* -------------------------------------------- */
/*  Hurricane Kick                               */
/* -------------------------------------------- */

/**
 * Hurricane Kick's split (p188): the other adjacent opponents the user targets may take some of the kicks. Asked once
 * the attack dialog closes; the first target takes the rest, at least 1.
 * @param {object} rule The trick.
 * @param {{token: Token, actor: Actor}} first The opponent the attack is aimed at.
 * @param {{token: Token, actor: Actor}[]} others The other targeted opponents within reach.
 * @param {object} [options]
 * @param {string} [options.hint] The question's hint, a localization key: a dart's or shuriken's attacks (M151) ask
 *   the same way.
 * @param {string} [options.tooMany] The warning's key when the first opponent is left none.
 * @returns {Promise<({token: Token, actor: Actor}[])|false>} The opponent of each attack after the first, in order;
 *   false when the player closed the question or asked for too many.
 */
export async function splitKicks(rule, first, others, { hint = "spycraft.strikes.splitHint", tooMany = "spycraft.strikes.splitTooMany" } = {}) {
	const total = Math.max(1, Number(rule.attacks) || 1);
	if (!others.length) return Array(total - 1).fill(first);
	const { askFields } = await import("./check.js");
	const answer = await askFields({
		title: rule.text,
		hint: t(hint, { count: total, name: first.token.name }),
		fields: others.map((entry, index) => ({ name: `kicks-${index}`, label: entry.token.name, type: "number", value: 0, min: 0, max: total - 1 }))
	});
	if (!answer) return false;
	const counts = splitAttacks(total, others.map((_entry, index) => answer[`kicks-${index}`]));
	if (!counts) {
		warn(tooMany, { count: total, name: first.token.name });
		return false;
	}
	const order = [first, ...others].flatMap((entry, index) => Array(counts[index]).fill(entry));
	return order.slice(1);
}

/* -------------------------------------------- */
/*  Reactions that make no attack                */
/* -------------------------------------------- */

/**
 * Answer an attack card with a reaction that poisons, heals or smashes (module/actions/feat-rules.js react): what it
 * costs is paid, and its use spent (`commit`), only once it can go ahead.
 * @param {ChatMessage} message
 * @param {object} state The card's state.
 * @param {Actor} actor The reactor.
 * @param {object} rule
 * @param {() => Promise<unknown>} commit Marks the reaction used on the card and spends its use.
 * @returns {Promise<unknown>}
 */
export async function strikeReaction(message, state, actor, rule, commit) {
	if (rule.smash) return shatterWeapon(state, actor, commit);
	const target = fromUuidSync(state.attack?.target?.uuid ?? "");
	if (!target) return warn("spycraft.check.gone");
	const trick = state.attack.trickName || rule.name;
	if (rule.heal) return healTeammate(actor, target, rule, commit, trick);
	if (rule.poison) return poisonTarget(actor, target, rule, commit, trick);
	return null;
}

/**
 * Black Palm (p190): spending the reaction's action dice poisons the target hit, unless they're still immune.
 * @param {Actor} actor
 * @param {Actor} target
 * @param {object} rule
 * @param {() => Promise<unknown>} commit
 * @param {string} trick The trick's name, for the note.
 */
async function poisonTarget(actor, target, rule, commit, trick) {
	const entry = contagion(rule.poison);
	if (!entry) return null;
	if (entry.strikesOnce && strikePoisonImmune(target, rule.poison)) {
		return warn("spycraft.strikes.poisonImmune", { name: shownName(target), poison: contagionName(rule.poison) });
	}
	const dice = Math.max(0, Number(rule.dice) || 0);
	const paid = dice ? await spendRollerDice(actor, dice) : 0;
	if (paid === false) return null;
	// The exposure is said before its save, whose outcome follows on its own card (F-182).
	const done = await askOrRun(POISON_QUERY, onPoisonQuery, { target: target.uuid, poison: rule.poison, by: actor.uuid, trick });
	if (!done) {
		if (paid) await refundRollerDice(actor, paid);
		return null;
	}
	await commit();
	return done;
}

/**
 * Whether a character is still immune to a poison that strikes once at a time (module/rules/strikes.js poisonImmune).
 * @param {Actor} target
 * @param {string} id The contagion's id.
 * @returns {boolean}
 */
function strikePoisonImmune(target, id) {
	const mark = target.getFlag(SYSTEM_ID, POISONED_FLAG)?.[id.replace(".", "-")];
	return poisonImmune({
		running: hazardsOf(target).contagions.some((record) => record.contagion === id),
		marked: Boolean(mark),
		...poisonedState(target, id),
		// An older mark is `true`, with nothing recorded before it.
		before: typeof mark === "object" ? mark : {}
	});
}

/**
 * What a poison that strikes once at a time reads of a character: the temporary damage to the attribute it hurts, and
 * their drained levels. Recorded as it strikes, so damage from elsewhere they already had isn't taken for its.
 * @param {Actor} target
 * @param {string} id The contagion's id.
 * @returns {{attributeDamage: number, drained: number}}
 */
function poisonedState(target, id) {
	const attribute = contagion(id)?.attribute;
	return {
		attributeDamage: attribute ? target.system.attributeDamage?.[attribute]?.temporary ?? 0 : 0,
		drained: target.system.drained ?? 0
	};
}

/**
 * On the GM's client (or the target's owner's): expose the target to the poison, mark that they've suffered it, and
 * roll the save an instant onset calls for at once.
 * @param {{target: string, poison: string, by: string}} data
 * @returns {Promise<boolean>}
 */
async function onPoisonQuery({ target: uuid, poison, by, trick = "" }) {
	const target = fromUuidSync(uuid);
	if (!target?.isOwner || !contagion(poison)) return false;
	if (contagion(poison).strikesOnce && strikePoisonImmune(target, poison)) return false;
	const before = poisonedState(target, poison);
	const striker = fromUuidSync(by);
	const line = await exposeTo(target, poison, striker?.name ?? "", "injury");
	if (!line) return false;
	await target.setFlag(SYSTEM_ID, POISONED_FLAG, { ...(target.getFlag(SYSTEM_ID, POISONED_FLAG) ?? {}), [poison.replace(".", "-")]: before });
	// Exposed, not yet poisoned: the save that follows says whether it takes (F-182).
	if (striker) await postNote(striker, t("spycraft.strikes.poisoned", { name: striker.name, trick: trick || contagionName(poison), target: shownName(target), poison: contagionName(poison) }));
	await settleContagions([target]);
	return true;
}

/**
 * Vitalize (p189): an unarmed hit on a teammate restores wounds and vitality in place of hurting, once a scene for
 * each teammate.
 * @param {Actor} actor
 * @param {Actor} target
 * @param {object} rule
 * @param {() => Promise<unknown>} commit
 * @param {string} trick The trick's name, for the note.
 */
async function healTeammate(actor, target, rule, commit, trick) {
	const scene = epochs().scene;
	const key = `${rule.ref}`.replace(/\./g, "-");
	const record = actor.getFlag(SYSTEM_ID, USED_ON_FLAG)?.[key];
	if (rule.oncePerTarget === "scene" && usedOnThisScene(record, scene, target.uuid)) {
		return warn("spycraft.strikes.usedOnThisScene", { name: shownName(target), trick });
	}
	// A character with none of the tracks it heals (a standard NPC) takes nothing, and the reaction isn't spent.
	if (!healsAny(target, rule.heal)) return warn("spycraft.strikes.nothingToHeal", { name: shownName(target), trick });
	// Marked used before the healing, so a second press can't heal again while the first is under way.
	if (rule.oncePerTarget) await actor.setFlag(SYSTEM_ID, USED_ON_FLAG, { [key]: withTargetUsed(record, scene, target.uuid) });
	const healed = await askOrRun(HEAL_QUERY, onHealQuery, { target: target.uuid, heal: rule.heal });
	if (!healed) {
		if (rule.oncePerTarget) await actor.setFlag(SYSTEM_ID, USED_ON_FLAG, { [key]: record ?? { scene, targets: [] } });
		return null;
	}
	await commit();
	return postNote(actor, [t("spycraft.strikes.healed", { name: actor.name, trick, target: shownName(target) }), ...healed.lines].join(" "),
		{ rolls: (healed.rolls ?? []).map((data) => Roll.fromData(data)) });
}

/**
 * Whether a character has any of the tracks a healing names: vitality and wounds only where they're kept, as
 * check-results.js healTracks reads them.
 * @param {Actor} target
 * @param {Record<string, string|number>} heal
 * @returns {boolean}
 */
function healsAny(target, heal) {
	const system = target.system;
	return Object.keys(heal ?? {}).some((track) => (track === "vitality" || track === "wounds" ? Boolean(system[track])
		: (track === "subdual" || track === "stress") && system[track] !== undefined));
}

/**
 * On the GM's client (or the target's owner's): give the healing.
 * @param {{target: string, heal: Record<string, string|number>}} data
 * @returns {Promise<{lines: string[], rolls: object[]}|null>} The report's lines and the dice rolled, as data to cross
 *   the query; null when nothing could be healed.
 */
async function onHealQuery({ target: uuid, heal }) {
	const target = fromUuidSync(uuid);
	if (!target?.isOwner || !healsAny(target, heal)) return null;
	const rolls = [];
	const lines = await healTracks(target, heal, rolls, { data: { name: target.name } });
	return lines.length ? { lines, rolls: rolls.map((roll) => roll.toJSON()) } : null;
}

/**
 * Shatter Weapon (p189): a Smash check at the weapon the attacker just used, after the attack. The Smash dialog lists
 * the attacker's items once they're targeted.
 * @param {object} state The attack card's state.
 * @param {Actor} actor The one attacked.
 * @param {() => Promise<unknown>} commit
 */
async function shatterWeapon(state, actor, commit) {
	const attacker = fromUuidSync(state.actor ?? "");
	const token = attacker ? actorToken(attacker)?.object : null;
	if (!attacker || !state.attack?.weapon?.id) return warn("spycraft.strikes.noWeaponToSmash");
	token?.setTarget(true, { releaseOthers: true, groupSelection: false });
	const { rollSkillCheck } = await import("./check.js");
	// The weapon named, so the Smash needs no choosing (F-163).
	const weapon = attacker.items.get(state.attack.weapon.id);
	const posted = await rollSkillCheck(actor, "athletics", { check: "smash", ...(weapon ? { cardExtra: { smashItem: weapon.uuid } } : {}) });
	if (posted) await commit();
	return posted;
}

/** Called during init. */
export function registerStrikes() {
	CONFIG.queries[POISON_QUERY] = onPoisonQuery;
	CONFIG.queries[HEAL_QUERY] = onHealQuery;
	CONFIG.queries[SURGE_QUERY] = onSurgeQuery;
	// The count-start final attacks wait for the character's own count (p178–190); a status-ending action's own check is
	// endurance.js's.
	registerActionPart({ field: "ownCount", applies: (rule) => Boolean(rule.ownCount) && !rule.ends, prepare: prepareOwnCount, run: async () => {} });
	registerActionPart({ field: "surge", prepare: prepareSurge, run: (actor) => runSurge(actor) });
	// A poison, healing or Smash in place of an attack (Black Palm, Vitalize, Shatter Weapon, p189–190; M74).
	registerReaction({
		fields: ["poison", "heal", "smash"],
		run: (message, actor, rule, { state, commit }) => strikeReaction(message, state, actor, rule, commit)
	});
	// The attack's step (module/actions/attack-steps.js): a trick made on a teammate rather than an opponent (Vitalize,
	// p189; M74). The GC may go on. Before a weapon quirk's refusal (module/actions/weapon-quirks.js).
	registerAttackStep("teammateTrick", {
		order: 10,
		chosen: ({ actor, target, featTrick }) => {
			if (!featTrick?.allies || !target || isTeammate(actor, target.token)) return undefined;
			warn("spycraft.strikes.teammateOnly", { trick: featTrick.text, name: target.token.name });
			return game.user.isGM ? undefined : { stop: true };
		}
	});
}
