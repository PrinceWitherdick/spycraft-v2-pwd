import { flagState, postNote } from "../chat/cards.js";
import { registerNoteAction } from "../chat/note-actions.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { timeOverrides } from "../rules/action-time.js";
import { cardOutcome } from "../rules/check-card.js";
import { ACTIONS } from "../rules/combat.js";
import {
	ATEMI_ATTRIBUTES, BACKHAND, atemiLoss, backhandAgainst, dropBonus, droppedBy, overrunLeft, secondHitCard, teamMarkBonus,
	vengeanceWeapon, withBackhand, withTeamMark, withUnarmedHit, withVengeance
} from "../rules/hit-triggers.js";
import { SYSTEM_ID } from "../system-id.js";
import { registerAttackStep } from "./attack-steps.js";
import { registerCheckSituation, skillChecks } from "./check.js";
import { addStatusWithAdds, statusAdds } from "./conditions.js";
import { activeMarks, actorRules, armedOf, featFinalAttack, registerReaction } from "./feat-rules.js";
import { combatRound, combatantOf } from "./initiative.js";
import { currentTargets, shownName } from "./scene.js";
import { sideOf } from "./team-rules.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * Hits, threats and drops (M65; the rules are module/rules/hit-triggers.js).
 * - A damage card's Apply notices when its hit drops the target (droppedBy) and asks the active GM to settle it: Stone
 *   Cold's +1 Intimidate for the combat (p207), and a note on the drop with Overrun's final attack for the attacker,
 *   while a Scout on their side is overrunning (p46). Glint of Madness's and Stare Down's free Threaten stay the box
 *   they were (p68, p205); the note reminds the attacker of them.
 * - Gun-Fu from Level 7 (p86): a hit on the Triggerman records its damage against its attacker, and their next attack
 *   on that opponent carries it; a hit with an unarmed strike or a handgun offers it on the damage card.
 * - Attack cards, kept in step on the active GM's client as M62's dodges are: Autofire Mastery's mark for teammates'
 *   ranged attacks (p182), Brawling Supremacy's count of unarmed hits (p187), and Backhand's Intimidate bonus (p68).
 * - Strut's bonus action die after a threat, a reaction's `gainDice` (p68); an Atemi's attribute point (p190).
 * - Every Intimidate check, typed or not, rolled from its dialog or not (a Threaten's, p363) and in the dialog's odds,
 *   takes Stone Cold's drops and a Backhand on whom it's aimed at or against (intimidateModifiers, a check situation).
 *
 * Flags: an actor's `backhand` ([{opponent, until}]) and `vengeance` ([{opponent, amount}]); a damage card's `drops`
 * (the targets it dropped, settled once each); a drop note's `drop` ({attacker, target, weapon, card, overrun, used}).
 */

/** The query that settles a drop on the active GM's client. */
export const DROP_QUERY = `${SYSTEM_ID}.drop`;

/** The query that counts an Overrun final attack against its Scout's total. */
export const OVERRUN_QUERY = `${SYSTEM_ID}.overrun`;

/** An actor's Backhand bonuses, and its vengeance records. */
const BACKHAND_FLAG = "backhand";
const VENGEANCE_FLAG = "vengeance";

/** An attack card that is its attacker's second unarmed hit on its target this round (Brawling Supremacy, p187). */
const SECOND_HIT_FLAG = "secondHit";

/** A damage card's targets dropped already, and a drop note's state. */
const DROPS_FLAG = "drops";
const DROP_FLAG = "drop";

/* -------------------------------------------- */
/*  Intimidate (p68, p207)                      */
/* -------------------------------------------- */

/**
 * The modifiers an Intimidate check takes from the character's hits and drops: Stone Cold's +1 for each opponent
 * dropped this combat, at most +4 (p207), and Backhand's +4 morale against an opponent hit with subdual in the last
 * minute (p68).
 * @param {Actor} actor
 * @param {Actor|null} [opponent] The one the check is aimed at.
 * @returns {{label: string, name: string, value: number, type?: string}[]}
 */
export function intimidateModifiers(actor, opponent = null) {
	const modifiers = [];
	const max = Number(actor?.system?.featEffects?.dropIntimidate) || 0;
	const combatant = max > 0 ? combatantOf(actor) : null;
	const bonus = combatant?.combat?.started ? dropBonus(combatant.system.drops, max) : 0;
	if (bonus) modifiers.push({ label: "feat", name: t("spycraft.hitTriggers.stoneCold"), value: bonus });
	if (opponent && opponent !== actor && backhandAgainst(actor.getFlag(SYSTEM_ID, BACKHAND_FLAG), opponent.uuid, game.time.worldTime)) {
		modifiers.push({ label: "feat", type: "morale", name: t("spycraft.hitTriggers.backhand"), value: BACKHAND.value });
	}
	return modifiers;
}

/**
 * Whether a character is armed for an Intimidate check (Table 2.31's demands that need a weapon): a weapon held ready,
 * or a feat that counts them as armed (Stone Cold, Martial Arts, a Berserker Mastery rage; p186, p188, p207).
 * @param {Actor} actor
 * @returns {boolean}
 */
export function armedForIntimidate(actor) {
	if (actor?.system?.featEffects?.armedIntimidate) return true;
	return armedOf(actor).length > 0;
}

/* -------------------------------------------- */
/*  Drops (p46, p68, p205, p207)                */
/* -------------------------------------------- */

/**
 * What a damage card's hit on one target leaves, once it's applied (module/chat/damage-card.js applyTo): a record of
 * the hit for a Triggerman's vengeance, and a drop for the GC to settle. On the applier's client, who owns the target.
 * @param {ChatMessage} message The damage card.
 * @param {object} state Its state.
 * @param {Actor} target
 * @param {{wounds: number, statuses: string[], total: number}} before The target before the hit, and what it dealt.
 */
export async function afterDamageApplied(message, state, target, before) {
	const attacker = state.attacker ? fromUuidSync(state.attacker) : null;
	if (!attacker || attacker === target) return;
	// Gun-Fu's vengeance: the opponent's hit, for the Triggerman's next attack on them (p86).
	if (target.system?.featEffects?.vengeance && before.total > 0 && target.isOwner) {
		await target.setFlag(SYSTEM_ID, VENGEANCE_FLAG, withVengeance(target.getFlag(SYSTEM_ID, VENGEANCE_FLAG), attacker.uuid, before.total));
	}
	const after = { wounds: target.system.wounds?.value ?? 0, statuses: [...target.statuses] };
	if (!droppedBy({ kind: target.system.damageKind ?? null, before, after })) return;
	await askOrRun(DROP_QUERY, onDropQuery, { messageId: message.id, target: target.uuid }, { warning: "" });
}

/**
 * The Scouts on an attacker's side who are overrunning (p46), with the final attacks they have left.
 * @param {Actor} attacker
 * @returns {{actor: Actor, combatant: Combatant, left: number}[]}
 */
function overrunners(attacker) {
	const own = combatantOf(attacker);
	if (!own?.combat?.started) return [];
	return sideOf(own, { able: false }).filter((combatant) => combatant.actor).flatMap((combatant) => {
		const actor = combatant.actor;
		const limit = Number(actor.system.featEffects?.overrunAttacks) || 0;
		if (!limit || !activeMarks(actor).includes("overrun")) return [];
		const left = overrunLeft(combatant.system.overrunUsed, limit);
		return left > 0 ? [{ actor, combatant, left }] : [];
	});
}

/**
 * The GC's side of a drop: the damage card must have been applied to the target, who is down now, and each target is
 * settled once a card. Stone Cold counts it (p207); the note names what else the drop gives, with Overrun's button.
 * @param {{messageId: string, target: string}} data
 * @returns {Promise<boolean>}
 */
export async function onDropQuery({ messageId, target: targetUuid }) {
	const message = game.messages.get(messageId);
	const state = flagState(message, "damage");
	const target = fromUuidSync(targetUuid);
	const attacker = state?.attacker ? fromUuidSync(state.attacker) : null;
	if (!state || !target || !attacker || !state.applied?.some((entry) => entry.uuid === targetUuid)) return false;
	const settled = message.getFlag(SYSTEM_ID, DROPS_FLAG) ?? [];
	if (settled.includes(targetUuid)) return false;
	await message.setFlag(SYSTEM_ID, DROPS_FLAG, [...settled, targetUuid]);
	const names = { attacker: shownName(attacker), target: shownName(target) };
	const lines = [t("spycraft.hitTriggers.dropped", names)];
	// Stone Cold: +1 with Intimidate for the combat, at most +4 (p207).
	const combatant = combatantOf(attacker);
	const max = Number(attacker.system.featEffects?.dropIntimidate) || 0;
	if (combatant?.combat?.started) {
		const drops = (combatant.system.drops ?? 0) + 1;
		// The drop's round too, which Stare Down's free Threaten reads and spends (p68; M151).
		await combatant.update({ "system.drops": drops, "system.dropRound": combatant.combat.round }, { turnEvents: false });
		if (max > 0) lines.push(t("spycraft.hitTriggers.stoneColdNow", { name: names.attacker, value: dropBonus(drops, max) }));
	}
	const card = state.source && game.messages.get(state.source);
	// The attack card that dropped them, whose `drop` reactions now show (Glint of Madness' free Threaten, p205; M138).
	if (card?.flags?.[SYSTEM_ID]?.check?.attack && !isDropCard(card)) await card.setFlag(SYSTEM_ID, DROPPED_FLAG, true);
	// Every one the drop sets off, Cleave's and Snap Shot's among them (p179, p184; F-113, F-118).
	const dropReactions = [...new Set(actorRules(attacker).filter((rule) => rule.kind === "reaction" && rule.trigger === "drop").map((rule) => rule.name))];
	if (dropReactions.length) lines.push(t("spycraft.hitTriggers.dropReaction", { name: names.attacker, rule: dropReactions.join(", ") }));
	// Stare Down: a free Threaten this round, taken without asking once the drop is noted (p68; M151).
	const [freeThreaten] = timeOverrides(actorRules(attacker), "threaten", ACTIONS.threaten?.time ?? "half");
	if (freeThreaten) lines.push(t("spycraft.hitTriggers.freeThreaten", { name: names.attacker, rule: freeThreaten.name }));
	// Overrun: a final attack on another opponent with the same weapon, while a Scout on the attacker's side is
	// overrunning (p46). Seeing or hearing the Scout is the GC's call.
	const [scout] = overrunners(attacker);
	const weapon = card?.flags?.[SYSTEM_ID]?.check?.attack?.weapon?.id ?? null;
	if (scout) lines.push(t("spycraft.hitTriggers.overrunOffered", { name: names.attacker, scout: shownName(scout.actor), left: scout.left }));
	await postNote(attacker, lines.join(" "), {
		flags: { [DROP_FLAG]: { attacker: attacker.uuid, target: targetUuid, weapon, overrun: scout ? scout.actor.uuid : null, used: false } }
	});
	return true;
}

/**
 * Make Overrun's final attack from a drop note: the attacker's user targets another opponent, the dialog opens with the
 * weapon that made the drop, and the GC counts it against the Scout's total once it's made (p46).
 * @param {ChatMessage} _message
 * @param {object} drop
 * @returns {Promise<ChatMessage|null>}
 */
async function overrunAttack(_message, drop) {
	const attacker = fromUuidSync(drop.attacker);
	if (!attacker || drop.used) return warn("spycraft.check.gone");
	const [target] = currentTargets();
	if (!target || target.actor.uuid === drop.target || target.actor === attacker) return warn("spycraft.hitTriggers.overrunAnother");
	const owned = drop.weapon && attacker.items.get(drop.weapon);
	return featFinalAttack(attacker, { weapon: owned ? drop.weapon : null });
}

/**
 * The GC's side of an Overrun final attack once the note is spent: the Scout's total counts it.
 * @param {object} drop
 */
async function countOverrun(drop) {
	const scout = combatantOf(fromUuidSync(drop.overrun));
	if (scout) await scout.update({ "system.overrunUsed": (scout.system.overrunUsed ?? 0) + 1 }, { turnEvents: false });
}

/* -------------------------------------------- */
/*  Gun-Fu's vengeance (p86)                    */
/* -------------------------------------------- */

/**
 * The damage a character's next attack on an opponent may deal back (Gun-Fu from Level 7, p86), used up by the
 * attack: the amount when the attack is made with an unarmed strike or a handgun, 0 with anything else, or when there's
 * none to deal.
 * @param {Actor} actor
 * @param {Actor|null} opponent
 * @param {object} weapon The attack's featWeapon.
 * @returns {Promise<number>}
 */
export async function takeVengeance(actor, opponent, weapon) {
	if (!opponent || !actor?.system?.featEffects?.vengeance) return 0;
	const entries = actor.getFlag(SYSTEM_ID, VENGEANCE_FLAG) ?? [];
	const entry = entries.find((item) => item.opponent === opponent.uuid);
	if (!entry) return 0;
	// "Your next attack against that opponent": it's used whatever the attack is made with.
	if (actor.isOwner) await actor.setFlag(SYSTEM_ID, VENGEANCE_FLAG, withVengeance(entries, opponent.uuid, 0));
	return vengeanceWeapon(weapon) ? entry.amount : 0;
}

/* -------------------------------------------- */
/*  Attack cards (p68, p182, p187)              */
/* -------------------------------------------- */

/**
 * Keep what an attack card's hit gives in step with it, on the active GM's client: Autofire Mastery's mark for
 * teammates (p182), the unarmed hits Brawling Supremacy counts (p187), Backhand's Intimidate bonus (p68), and the
 * Snake Strike die a hit uses (p177; M151). A card
 * whose outcome a boost turns around takes its mark and its hit back. Called by watchCards (module/actions/combat-actions.js)
 * when the card's outcome changes. Calls run one at a time, so two cards handled close together don't each read the
 * combatant's lists before the other's update lands and drop its entry.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {Promise<void>}
 */
export function syncHitCard(message, state) {
	const run = hitQueue.then(() => syncHit(message, state));
	hitQueue = run.catch(() => {});
	return run;
}

/** The syncHitCard call running last, which the next one waits for. */
let hitQueue = Promise.resolve();

/**
 * One syncHitCard pass.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function syncHit(message, state) {
	const attack = state.attack;
	if (!attack || attack.purpose !== "attack" || attack.targets?.length || !attack.target) return;
	if (!(attack.teamMark > 0 || attack.countHits || attack.backhand || attack.snakeStrike)) return;
	const outcome = cardOutcome(state);
	const attacker = fromUuidSync(state.actor ?? "");
	const combatant = combatantOf(attacker);
	const hit = outcome.success === true;
	const round = combatRound(combatant);
	if (combatant && round) {
		const update = {};
		if (attack.teamMark > 0) {
			const before = combatant.system.teamMarks ?? [];
			// Once a round per opponent: a second hit on them this round marks nothing more.
			const after = hit ? withTeamMark(before, { source: message.id, opponent: attack.target.uuid, value: attack.teamMark, round }) ?? before
				: before.filter((mark) => mark.source !== message.id);
			if (!deepEquals(after, before)) update["system.teamMarks"] = after;
		}
		let seconds = null;
		if (attack.countHits) {
			const before = combatant.system.unarmedHits ?? [];
			const after = withUnarmedHit(before, { card: message.id, opponent: attack.target.uuid, round }, hit);
			if (!deepEquals(after, before)) update["system.unarmedHits"] = after;
			seconds = [secondHitCard(before, attack.target.uuid, round), secondHitCard(after, attack.target.uuid, round)];
		}
		if (Object.keys(update).length) await combatant.update(update, { turnEvents: false });
		// The card that is now the second hit carries the mark its reaction reads; one that no longer is loses it. The
		// update renders it again for everyone, with Brawling Supremacy's button.
		if (seconds && seconds[0] !== seconds[1]) {
			const old = seconds[0] && game.messages.get(seconds[0]);
			const now = seconds[1] && game.messages.get(seconds[1]);
			await Promise.all([
				old?.getFlag(SYSTEM_ID, SECOND_HIT_FLAG) ? old.unsetFlag(SYSTEM_ID, SECOND_HIT_FLAG) : null,
				now ? now.setFlag(SYSTEM_ID, SECOND_HIT_FLAG, true) : null
			]);
		}
	}
	// Backhand: a subdual unarmed hit gives +4 morale with Intimidate against the target for 1 minute (p68).
	if (attack.backhand && hit && attacker) {
		await attacker.setFlag(SYSTEM_ID, BACKHAND_FLAG, withBackhand(attacker.getFlag(SYSTEM_ID, BACKHAND_FLAG), attack.target.uuid, game.time.worldTime));
	}
	// Snake Strike: the first hit with the drawn weapon takes the sneak attack die, and a hit turned to a miss gives it back
	// (p177; M151).
	if (attack.snakeStrike && attacker) {
		const { markSnakeSpent } = await import("./opponent-facts.js");
		await markSnakeSpent(attacker, attack.target.uuid, hit);
	}
}

/**
 * Whether an attack card is its attacker's second non-final unarmed hit on its target this round, which Brawling
 * Supremacy's reaction answers with a final attack (p187). The GC's client marks it as the hits are counted.
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export const isSecondHit = (message) => Boolean(message?.getFlag(SYSTEM_ID, SECOND_HIT_FLAG));

/** The flag on an attack card whose damage dropped an opponent (M138). */
const DROPPED_FLAG = "dropped";

/**
 * Whether an attack card's damage dropped an opponent to 0 wound points or less, which a `drop` reaction answers
 * (Glint of Madness' free Threaten, p205; M138). The GC's client marks it as the drop is settled (onDropQuery).
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export const isDropCard = (message) => Boolean(message?.getFlag(SYSTEM_ID, DROPPED_FLAG));

/**
 * The bonus a ranged attack on an opponent gains from a teammate's Autofire Mastery hit this round (p182): the best of
 * the marks other combatants on the attacker's side hold on them.
 * @param {Actor} actor
 * @param {Actor|null} opponent
 * @returns {{label: string, name: string, value: number}[]}
 */
export function teamMarkModifiers(actor, opponent) {
	const own = combatantOf(actor);
	if (!opponent || !own?.combat?.started) return [];
	const teammates = sideOf(own, { able: false }).filter((combatant) => combatant !== own && combatant.actor !== actor);
	const value = teamMarkBonus(teammates.map((combatant) => combatant.system.teamMarks ?? []), opponent.uuid);
	return value ? [{ label: "feat", name: t("spycraft.hitTriggers.teamMark"), value }] : [];
}

/* -------------------------------------------- */
/*  Strut and Atemi (p68, p190)                 */
/* -------------------------------------------- */

/**
 * A reaction that earns bonus action dice, taking its time (Strut's half action after a threat, p68). The die is the
 * combat's: the note says it goes if it's unspent when the combat ends, and it brings no XP.
 * @param {Actor} actor
 * @param {object} rule
 */
export async function gainReactionDice(actor, rule) {
	if (rule.time && rule.time !== "free") {
		const { takeAction } = await import("./combat-actions.js");
		await takeAction(actor, rule.time);
	}
	const { giveRollerDice } = await import("./action-dice.js");
	// Strut's die goes if it's unspent when the combat ends (p68).
	await giveRollerDice(actor, rule.gainDice, { lasts: rule.lasts ?? "combat", source: rule.name ?? "" });
	await postNote(actor, t("spycraft.hitTriggers.gainedDice", { name: shownName(actor), count: rule.gainDice, rule: rule.name }));
}

/**
 * An Atemi's hit on a threat or critical (p190): 1 temporary point off the Str, Dex or Wis the attacker picks, until
 * the scene ends, never below half the score before any Atemi, rounded up. Asked of whoever applies the hit, for the
 * attacker.
 * @param {Actor} target
 * @param {{attributeHit: {choose: string[], amount?: number}, name: string, attacker?: string}} entry
 * @returns {Promise<void>}
 */
export async function attributeHit(target, entry) {
	const choices = (entry.attributeHit.choose ?? ATEMI_ATTRIBUTES).filter((key) => target.system.attributes?.[key]);
	if (!choices.length) return;
	const { chooseOption } = await import("./check.js");
	const attribute = choices.length === 1 ? choices[0] : await chooseOption({
		title: t("spycraft.hitTriggers.atemiTitle", { rule: entry.name, attacker: entry.attacker || t("spycraft.cheapShot.someone") }),
		label: t("spycraft.hitTriggers.atemiPick", { name: shownName(target) }),
		options: choices.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) }))
	});
	if (!attribute) return;
	const already = -(statusAdds(target, "atemi")?.attributes?.[attribute] ?? 0);
	const loss = atemiLoss({ score: target.system.attributes[attribute].value, already, amount: Number(entry.attributeHit.amount) || 1 });
	const name = shownName(target);
	if (!loss) {
		await postNote(target, t("spycraft.hitTriggers.atemiFloor", { name, attribute: t(`spycraft.attributes.${attribute}`), rule: entry.name }));
		return;
	}
	await addStatusWithAdds(target, "atemi", { attributes: { [attribute]: -loss } }, { sum: true });
	await postNote(target, t("spycraft.hitTriggers.atemiHit", { name, amount: loss, attribute: t(`spycraft.attributes.${attribute}`), rule: entry.name }));
}

/** Called during init. */
export function registerHitTriggers() {
	CONFIG.queries[DROP_QUERY] = onDropQuery;
	// Stone Cold's "+1 bonus with Intimidate checks" and Backhand's "+4 morale bonus with Intimidate checks against that
	// opponent" name no kind of check (p68, p207): every Intimidate check, a contest's against its other side.
	registerCheckSituation(skillChecks("intimidate"), (actor, { aimedAt, opponent }) => {
		const modifiers = intimidateModifiers(actor, aimedAt ?? opponent ?? null);
		return modifiers.length ? { modifiers } : null;
	}, { everyRoll: true, quick: true, preview: true });
	registerNoteAction({
		flag: DROP_FLAG, query: OVERRUN_QUERY, owner: (drop) => drop.attacker, offered: (drop) => Boolean(drop.overrun),
		button: { action: "overrun", icon: "fa-solid fa-person-running", label: () => t("spycraft.hitTriggers.overrunButton") },
		run: overrunAttack, spend: countOverrun
	});
	// Bonus action dice for its time, Strut's after a threat (p68).
	registerReaction({
		fields: ["gainDice"],
		run: async (message, actor, rule, { commit }) => {
			if (!(await commit())) return null;
			return gainReactionDice(actor, rule);
		}
	});
	// The attack's step (module/actions/attack-steps.js), Gun-Fu: the target's last hit on the attacker, which this
	// attack may deal back with an unarmed strike or a handgun (p86). Taken once the attack's costs are paid; it goes
	// with the first target alone, so a split trick's cards at others leave it off.
	registerAttackStep("vengeance", {
		targetBound: true,
		card: async ({ actor, target, purpose, action, featWeapon }) => {
			if (!target || purpose !== "attack" || action === "strafe") return undefined;
			const vengeance = await takeVengeance(actor, target.actor, featWeapon);
			return vengeance > 0 ? { vengeance } : undefined;
		}
	});
	// Snake Strike's die went with the attack, which its first hit uses (p177; M151; syncHitCard): the opponent
	// was Feinted with it for this weapon (module/actions/feat-rules.js targetContext) and a rule read so. The first
	// target's alone.
	registerAttackStep("snakeStrike", {
		targetBound: true,
		card: ({ featTarget, applied = [] }) => (featTarget?.snakeFeinted === true && applied.some((rule) => rule.when?.targetFeinted === "snake")
			? { snakeStrike: true } : undefined)
	});
}
