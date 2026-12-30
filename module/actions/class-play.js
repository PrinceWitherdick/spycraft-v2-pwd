import { postNote } from "../chat/cards.js";
import { cardAllows, cardState, recordCheckChange, registerCardControls, registerCardNotes } from "../chat/check-card.js";
import { damageCardState, registerDamageControls, reviseDamageCard } from "../chat/damage-card.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { cardOutcome } from "../rules/check-card.js";
import {
	BATTLE_CRY_MARK, absorbAmount, absorbedHits, battleCryDc, crushedNow, dauntedTypes, firstStrikeRefusal, firstStrikeRise, lieNoteKey,
	lieSaveDc, lieSaveDue
} from "../rules/class-abilities.js";
import { isTactical, unarmedDamage } from "../rules/combat.js";
import { parseDamage } from "../rules/damage.js";
import { markValues } from "../rules/feat-uses.js";
import { wholeNumber } from "../rules/modifiers.js";
import { isSpecialCharacter } from "../rules/sizing-up.js";
import { TIME_UNITS } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { registerAttackBar } from "./attack-bars.js";
import { registerAttackStep } from "./attack-steps.js";
import { heldProficiencies } from "./attack/weapons.js";
import { askWhom, chooseOption, confirm } from "./check.js";
import { refuse } from "./check-results.js";
import { canAct, combatantBudget } from "./combat-actions.js";
import { removeStatuses, statusFocus } from "./conditions.js";
import { applyDamage, isCharacter } from "./damage.js";
import { armedOf, epochs, registerActionPart, ruleWithUse, spendFor } from "./feat-rules.js";
import { tokensAdjacent } from "./grapple.js";
import { combatantOf, onRoundStart } from "./initiative.js";
import { roundActed } from "./fight-timing.js";
import { rollSave } from "./save.js";
import { actorToken, shownName, targetedActor } from "./scene.js";
import { perceivesToken } from "./senses.js";
import { documentOf as resolved } from "./vehicle-feats.js";

/**
 * M109: combat and social class abilities, the Foundry side (module/rules/class-abilities.js).
 * - Dead to Rights (Grunt, p74), a `deadToRights` effect: a damage card from a tactical weapon offers its holder the
 *   stage in d4 straight to 1 target's wounds, once a card, as many times a combat as the starting action dice.
 * - Battle Cry (Grunt, p74), an action rule's `battleCry`: its combat mark keeps the DC, the readied weapon's maximum
 *   damage. Each attack on the Grunt first rolls the attacker's Will save (module/actions/attack/roll.js), and a failure
 *   turns its lethal damage to subdual.
 * - First Strike (Counter-Terrorist, p72), an action rule's `firstStrike`: before anyone has acted this round, the GC's
 *   client raises the count above everyone's for the round and gives the character the turn. Its round mark rolls
 *   attacks and checks twice and keeps hits from ending flat-footed (rule effects); Ready actions aren't triggered in
 *   that turn (module/actions/combat-actions.js triggerReady). As the next round starts, its actions are all spent.
 * - Bald-Faced Lie (Faceman, p37), an action rule's `lie`: the targeted NPC believes the lie for the class level's
 *   minutes, until the time the card gives on the game clock. A special character of equal or higher career level is
 *   sent a Will save request at DC 10 + the class level.
 * - "Abort!" (Snoop, p50), an `abortError` effect: an erring check card offers the Snoop's player, for their own check or
 *   a teammate's who can see or hear them, to take it back before the error is activated.
 * - Spirit Basics (p189), an `absorbLethal` effect: a damage card of lethal damage offers its target to take the base
 *   attack bonus off it, once a combat.
 * - Venomous Dialogue (p207), a `tauntCrush` effect: a won Taunt's card offers the taunter, once a scene, to crush the
 *   target instead (module/actions/maneuvers.js). The target's attacks are barred until someone attacks them or the scene
 *   ends.
 * Cool Customer (p70) is a scene mark that module/actions/cool-customer.js reads; Diplomatic Solution (p79) is in
 * module/actions/class-options.js; 1,000 Faces (p36) in module/actions/identities.js; Final Deduction and Global Search
 * (p48) in module/actions/sizing-up.js.
 */

/** The query a player's client sends the GC for what it can't do itself. */
const QUERY = `${SYSTEM_ID}.classAbilities`;

/** The flag on a character a Venomous Dialogue crushed: {scene, by, byName} (p207). */
const CRUSHED_FLAG = "crushed";

/** The combat flag naming who used First Strike, and in which round: {round, ids} (p72). */
const FIRST_STRIKE_FLAG = "firstStrike";

/**
 * The game clock at some second, as Foundry's calendar writes it; "" when it can't.
 * @param {number} seconds
 * @returns {string}
 */
export function clockAt(seconds) {
	try {
		return String(game.time.calendar.format(seconds) ?? "");
	} catch {
		return "";
	}
}

/* -------------------------------------------- */
/*  Dead to Rights (p74)                         */
/* -------------------------------------------- */

/**
 * Who a damage card's wound damage may go to: its target, and anyone it was applied to.
 * @param {object} state
 * @returns {{uuid: string, name: string}[]}
 */
function woundTargets(state) {
	const entries = [...(state.target ? [{ uuid: state.target, name: state.targetName }] : []), ...(state.applied ?? [])];
	const seen = new Set();
	return entries.filter((entry) => {
		if (!entry?.uuid || seen.has(entry.uuid)) return false;
		seen.add(entry.uuid);
		return isCharacter(resolved(entry.uuid));
	});
}

/**
 * Dead to Rights' button on a tactical weapon's damage card, for its attacker's owners while a use is left.
 * @param {object} state
 * @param {ChatMessage} message
 * @returns {object[]}
 */
function deadToRightsControls(state, message) {
	if (state.deadToRights || !state.attacker || !isTactical(state.category ?? "")) return [];
	if (!(state.types ?? []).some((type) => type !== "stress")) return [];
	const attacker = resolved(state.attacker);
	if (!attacker?.isOwner) return [];
	const rule = ruleWithUse(attacker, "deadToRights");
	if (!rule?.value || !woundTargets(state).length) return [];
	return [{
		action: "deadToRights", icon: "fa-solid fa-crosshairs", label: t("spycraft.classAbilities.deadToRights.button", { dice: rule.value }),
		run: () => dealDeadToRights(message, attacker)
	}];
}

/**
 * Roll Dead to Rights' dice and have the GC's client deal them straight to the target's wounds (p74). The use goes back
 * if the GC's client refuses it (another press got there first).
 * @param {ChatMessage} message
 * @param {Actor} attacker
 */
async function dealDeadToRights(message, attacker) {
	const state = damageCardState(message);
	const rule = ruleWithUse(attacker, "deadToRights");
	if (!state || state.deadToRights || !rule) return;
	const targets = woundTargets(state);
	const picked = targets.length > 1
		? await chooseOption({ title: rule.name, label: t("spycraft.classAbilities.deadToRights.who"), options: targets.map((entry) => ({ value: entry.uuid, label: entry.name })) })
		: targets[0]?.uuid;
	if (!picked) return;
	const roll = await new Roll(String(rule.value)).evaluate();
	if (!(await spendFor(attacker, rule, () => askOrRun(QUERY, answer, { op: "deadToRights", message: message.id, target: picked, amount: roll.total, name: rule.name })))) return;
	await postNote(attacker, t("spycraft.classAbilities.deadToRights.dealt", { name: attacker.name, amount: roll.total, target: resolved(picked)?.name ?? "" }), { rolls: [roll] });
}

/* -------------------------------------------- */
/*  Spirit Basics' absorb (p189)                 */
/* -------------------------------------------- */

/**
 * Spirit Basics' button on a damage card of lethal damage, for its target's owners before it's applied to them.
 * @param {object} state
 * @param {ChatMessage} message
 * @returns {object[]}
 */
function absorbControls(state, message) {
	if (state.absorbed || !state.target || !(state.types ?? []).includes("lethal")) return [];
	const target = resolved(state.target);
	if (!target?.isOwner || (state.applied ?? []).some((entry) => entry.uuid === target.uuid)) return [];
	if (!(state.hits ?? []).some((hit) => hit.total > 0)) return [];
	const rule = ruleWithUse(target, "absorbLethal");
	if (!rule) return [];
	const amount = absorbAmount(rule.value);
	return [{
		action: "absorbLethal", icon: "fa-solid fa-yin-yang", label: t("spycraft.classAbilities.absorb.button", { amount, rule: rule.name }),
		run: () => absorbHit(message, target)
	}];
}

/**
 * Take the base attack bonus off the card's damage, once a combat (p189).
 * @param {ChatMessage} message
 * @param {Actor} target
 */
async function absorbHit(message, target) {
	const rule = ruleWithUse(target, "absorbLethal");
	if (!rule) return;
	await spendFor(target, rule, () => askOrRun(QUERY, answer, { op: "absorb", message: message.id, target: target.uuid, amount: absorbAmount(rule.value), name: rule.name }));
}

/* -------------------------------------------- */
/*  Battle Cry (p74)                             */
/* -------------------------------------------- */

/**
 * Battle Cry's DC: the most a readied weapon's own damage comes to, or the fist's with none readied (p74). Spends
 * nothing.
 * @param {Actor} actor
 * @returns {{dc: number}}
 */
function prepareBattleCry(actor) {
	const formulas = armedOf(actor).map((entry) => actor.items.get(entry.id)).filter(Boolean)
		.map((weapon) => parseDamage(weapon.system.damageText ?? weapon.system.damage ?? "").formula).filter(Boolean);
	if (!formulas.length) formulas.push(unarmedDamage(actor.type !== "agent" || heldProficiencies(actor).includes("unarmed")).formula);
	return { dc: battleCryDc(formulas) };
}

/**
 * Keep the DC on the combat mark the action set, and say so.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{dc: number}} state
 */
async function runBattleCry(actor, rule, { dc }) {
	const marks = (actor.system.marks ?? []).map((mark) => (mark.key === (rule.mark || BATTLE_CRY_MARK) ? { ...mark, value: dc } : mark));
	await actor.update({ "system.marks": marks });
	await postNote(actor, t("spycraft.classAbilities.battleCry.cried", { name: actor.name, dc }));
}

/**
 * An attack on a character whose Battle Cry is in force: the attacker's Will save first (p74).
 * @param {Actor} attacker
 * @param {Actor|null|undefined} target
 * @returns {Promise<"none"|"closed"|"saved"|"daunted">} "daunted" when the save failed and the attack deals subdual.
 */
export async function battleCryAgainst(attacker, target) {
	if (!target || target === attacker) return "none";
	const dc = markValues(target.system?.marks, epochs())[BATTLE_CRY_MARK];
	if (!(dc > 0)) return "none";
	const card = await rollSave(attacker, "will", { dc, reason: t("spycraft.classAbilities.battleCry.reason", { name: shownName(target) }) });
	if (!card) return "closed";
	return cardOutcome(cardState(card)).success === true ? "saved" : "daunted";
}

/* -------------------------------------------- */
/*  First Strike (p72)                           */
/* -------------------------------------------- */

/**
 * Whether First Strike may be used now, and on what (p72). Spends nothing.
 * @param {Actor} actor
 * @returns {{combat: Combat, combatant: Combatant}|false}
 */
function prepareFirstStrike(actor) {
	const combatant = combatantOf(actor);
	const combat = combatant?.combat;
	const kept = combat?.getFlag(SYSTEM_ID, FIRST_STRIKE_FLAG);
	// Those First Strike left without actions this round haven't acted.
	const idle = [...(kept?.round === (combat?.round ?? 0) - 1 ? kept.ids ?? [] : []),
		...(combat?.combatants.filter((member) => member.system?.idleRound === combat.round).map((member) => member.id) ?? [])];
	const refusal = firstStrikeRefusal({
		started: Boolean(combat?.started), counted: Number.isFinite(combatant?.initiative), able: Boolean(combatant) && canAct(actor),
		acted: roundActed(combat, { except: idle }),
		struck: kept?.round === combat?.round && (kept.ids ?? []).includes(combatant?.id)
	});
	if (refusal) return refuse(`spycraft.classAbilities.firstStrike.${refusal}`, { name: actor.name });
	return { combat, combatant };
}

/**
 * Take the round first: the GC's client raises the count and hands over the turn (p72).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{combat: Combat, combatant: Combatant}} state
 */
async function runFirstStrike(actor, _rule, { combat, combatant }) {
	const done = await askOrRun(QUERY, answer, { op: "firstStrike", combat: combat.id, combatant: combatant.id });
	if (!done) return warn("spycraft.check.changeRefused");
	await postNote(actor, t("spycraft.classAbilities.firstStrike.struck", { name: actor.name }));
}

/**
 * As a round starts, whoever used First Strike in the round before has no actions in it (p72). Active GC.
 * @param {Combat} combat
 */
async function firstStrikeAfter(combat) {
	if (!game.users.activeGM?.isSelf) return;
	const kept = combat.getFlag(SYSTEM_ID, FIRST_STRIKE_FLAG);
	if (!kept || kept.round !== combat.round - 1) return;
	for (const combatant of (kept.ids ?? []).map((id) => combat.combatants.get(id)).filter(Boolean)) {
		await combatant.update({ "system.spent": combatantBudget(combatant).halves });
		await postNote(combatant.actor, t("spycraft.classAbilities.firstStrike.spent", { name: combatant.name }));
	}
}

/* -------------------------------------------- */
/*  Bald-Faced Lie (p37)                         */
/* -------------------------------------------- */

/**
 * The NPC the lie is told to, targeted. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{target: Actor}|false}
 */
function prepareLie(actor, rule) {
	const target = targetedActor();
	if (target === actor || target.type !== "npc") return refuse("spycraft.classAbilities.lie.notNpc", { action: rule.label || rule.text });
	return { target };
}

/**
 * The lie with nothing targeted: the NPC may have no actor, so the player names them if they like. Spends nothing.
 * @param {Actor} _actor
 * @param {object} rule
 * @returns {Promise<{whom: string}|false>}
 */
async function prepareUntargetedLie(_actor, rule) {
	const form = await askWhom({ title: rule.label || rule.text, hint: t("spycraft.classAbilities.lie.untargetedHint"), ok: t("spycraft.featRules.take") });
	return form ? { whom: form.whom } : false;
}

/**
 * How long the lie holds, on the game clock, and its Will save's DC (p37).
 * @param {Actor} actor
 * @param {object} rule
 * @param {string} target Who it's told to.
 * @param {{saving?: boolean}} [options] Whether the target may make the Will save to see through it.
 * @returns {{told: string, dc: number, minutes: number}}
 */
function lieTold(actor, rule, target, { saving = false } = {}) {
	const minutes = wholeNumber(rule.value, { min: 1 });
	const clock = clockAt(game.time.worldTime + minutes * TIME_UNITS.minute);
	const dc = lieSaveDc(minutes);
	// Where a Will save is due, the lie holds only if it fails (p37; F-266).
	const told = t(`spycraft.classAbilities.lie.${lieNoteKey({ saving, clock: Boolean(clock) })}`, { name: actor.name, target, minutes, clock, dc });
	return { told, dc, minutes };
}

/**
 * Say how long the lie holds, and send the GC a Will save request when the target may make one. The note is rewritten
 * with the save's outcome once it's rolled (F-266).
 * @param {Actor} actor
 * @param {object} rule
 * @param {{target: Actor}} state
 */
async function runLie(actor, rule, { target }) {
	const due = lieSaveDue({ special: isSpecialCharacter(target), targetLevel: target.system?.careerLevel ?? 0, level: actor.system.careerLevel ?? 0 });
	const { told, dc, minutes } = lieTold(actor, rule, shownName(target), { saving: due });
	const note = await postNote(actor, told);
	if (due) await askOrRun(QUERY, answer, { op: "lieSave", target: target.uuid, dc, name: rule.name, note: note?.id ?? "", teller: actor.uuid, minutes });
}

/**
 * The lie told to an NPC with no actor: the note says when the save is due, for the GC to call for it (p37).
 * @param {Actor} actor
 * @param {object} rule
 * @param {{whom: string}} state
 */
async function runUntargetedLie(actor, rule, { whom }) {
	const { told, dc } = lieTold(actor, rule, whom || t("spycraft.untargeted.theNpc"));
	await postNote(actor, `${told} ${t("spycraft.classAbilities.lie.untargetedSave", { level: actor.system.careerLevel ?? 0, dc })}`);
}

/* -------------------------------------------- */
/*  "Abort!" (p50)                               */
/* -------------------------------------------- */

/**
 * The agent this user plays who may take a card's error back with "Abort!" (p50): the roller, or a teammate the roller
 * can see or hear, holding an `abortError` rule with a use left.
 * @param {Actor|null} roller
 * @returns {{actor: Actor, rule: object}|null}
 */
function abortHolder(roller) {
	if (!roller) return null;
	// The GC owns every character, so takes back only the roller's own error, for a Snoop they run.
	if (game.user.isGM) {
		const own = ruleWithUse(roller, "abortError");
		return own ? { actor: roller, rule: own } : null;
	}
	for (const actor of game.actors.filter((entry) => entry.type === "agent" && entry.isOwner)) {
		const rule = ruleWithUse(actor, "abortError");
		if (!rule) continue;
		if (actor === roller) return { actor, rule };
		if (roller.type !== "agent") continue;
		const [own, theirs] = [actorToken(actor), actorToken(roller)];
		if (!own || !theirs || perceivesToken(theirs, own)) return { actor, rule };
	}
	return null;
}

/**
 * Take the check back (p50): the Snoop's player confirms, the use is spent and the card records it.
 * @param {ChatMessage} message
 * @param {Actor} actor The Snoop.
 * @param {object} rule
 * @returns {Promise<boolean>}
 */
async function abortCheck(message, actor, rule) {
	if (!(await confirm(rule.name, t("spycraft.classAbilities.abort.ask", { name: rule.name })))) return false;
	return spendFor(actor, rule, () => recordCheckChange(message, { type: "abort", by: actor.name }));
}

/**
 * The card's line once "Abort!" took it back.
 * @param {object} state
 * @returns {string[]}
 */
const abortNotes = (state) => (state?.aborted ? [t("spycraft.classAbilities.abort.done", { name: state.aborted.by || "" })] : []);

/* -------------------------------------------- */
/*  Venomous Dialogue (p207)                     */
/* -------------------------------------------- */

/**
 * The taunter's Venomous Dialogue rule with a use left this scene, for a won Taunt's follow-up (p207).
 * @param {Actor|null|undefined} actor
 * @returns {object|null}
 */
export const venomousRule = (actor) => ruleWithUse(actor, "tauntCrush");

/**
 * Crush a Taunted target in place of the Taunt's own result (p207): the use is spent, and the GC's client bars their
 * attacks and takes back a critical Taunt's rage.
 * @param {Actor} by The taunter.
 * @param {Actor} target
 * @returns {Promise<boolean>}
 */
export async function crushTaunted(by, target) {
	const rule = venomousRule(by);
	if (!rule) {
		warn("spycraft.featRules.noUses", { name: t("spycraft.classAbilities.venomous.name") });
		return false;
	}
	return spendFor(by, rule, () => askOrRun(QUERY, answer, { op: "crush", by: by.uuid, target: target.uuid }));
}

/**
 * Someone attacked a crushed character: they may attack again (p207). Active GC only, as the attack card is made.
 * @param {ChatMessage} message
 */
async function freeCrushed(message) {
	if (!game.users.activeGM?.isSelf) return;
	const state = cardState(message);
	const attack = state?.attack;
	if (!attack) return;
	const uuids = [attack.target?.uuid, ...(attack.targets ?? []).map((entry) => entry.uuid)].filter((uuid) => uuid && uuid !== state.actor);
	for (const target of uuids.map(resolved)) {
		if (!crushedNow(target?.getFlag(SYSTEM_ID, CRUSHED_FLAG), epochs().scene)) continue;
		await target.unsetFlag(SYSTEM_ID, CRUSHED_FLAG);
		await postNote(target, t("spycraft.classAbilities.venomous.freed", { name: shownName(target) }));
	}
}

/* -------------------------------------------- */
/*  The GC's side                                */
/* -------------------------------------------- */

/**
 * What the GC's client does for a player's client (QUERY), or runs itself.
 * @param {{op: string}} data
 * @returns {Promise<boolean>}
 */
async function answer(data) {
	switch (data?.op) {
		case "deadToRights": {
			const message = game.messages.get(data.message);
			const state = damageCardState(message);
			const target = resolved(data.target);
			if (!state || state.deadToRights || !target || !(Number(data.amount) > 0)) return false;
			if (!(await reviseDamageCard(message, { deadToRights: { uuid: target.uuid, amount: Number(data.amount) } }))) return false;
			await applyDamage(target, {
				amounts: [Number(data.amount)], types: ["lethal"], toWounds: true, reason: data.name ?? "", source: `${message.id}-deadToRights`
			});
			return true;
		}
		case "absorb": {
			const message = game.messages.get(data.message);
			const state = damageCardState(message);
			if (!state || state.absorbed || state.target !== data.target || (state.applied ?? []).some((entry) => entry.uuid === data.target)) return false;
			const { hits, taken } = absorbedHits(state.hits, data.amount);
			if (!(await reviseDamageCard(message, { hits, absorbed: { uuid: data.target, amount: taken } }))) return false;
			const target = resolved(data.target);
			await postNote(target, t("spycraft.classAbilities.absorb.done", { name: target ? shownName(target) : "", amount: taken, rule: data.name ?? "" }));
			return true;
		}
		case "firstStrike": {
			const combat = game.combats.get(data.combat);
			const combatant = combat?.combatants.get(data.combatant);
			if (!combat?.started || !combatant || !Number.isFinite(combatant.initiative)) return false;
			const others = combat.combatants.filter((member) => member !== combatant).map((member) => member.initiative);
			const rise = firstStrikeRise(combatant.initiative, others);
			// The next round is one they can't act in at all (p72; F-315): the shared gate refuses every action in it.
			await combat.updateEmbeddedDocuments("Combatant", [{
				_id: combatant.id, "system.idleRound": combat.round + 1,
				...(rise ? { initiative: combatant.initiative + rise, "system.roundRise": combatant.system.roundRise + rise } : {})
			}], { turnEvents: false });
			const turn = combat.turns.findIndex((entry) => entry.id === combatant.id);
			const kept = combat.getFlag(SYSTEM_ID, FIRST_STRIKE_FLAG);
			const ids = kept?.round === combat.round ? [...new Set([...(kept.ids ?? []), combatant.id])] : [combatant.id];
			await combat.update({
				...(turn >= 0 && turn !== combat.turn ? { turn } : {}),
				[`flags.${SYSTEM_ID}.${FIRST_STRIKE_FLAG}`]: { round: combat.round, ids }
			});
			return true;
		}
		case "lieSave": {
			const target = resolved(data.target);
			if (!target) return false;
			const { postRequestCard } = await import("../chat/request-card.js");
			// The lie's note, rewritten once the save is rolled: seen through, or believed for its minutes (F-266).
			const teller = resolved(data.teller);
			const note = game.messages.get(data.note);
			const minutes = wholeNumber(data.minutes, { min: 1 });
			const clock = clockAt(game.time.worldTime + minutes * TIME_UNITS.minute);
			const key = (saved) => `spycraft.classAbilities.lie.${lieNoteKey({ saving: true, saved, clock: Boolean(clock) })}`;
			const outcomeNote = note && teller ? {
				message: note.id, saved: key(true), failed: key(false),
				data: { name: teller.name, target: shownName(target), minutes, clock, dc: Number(data.dc) || 0 }
			} : null;
			await postRequestCard({
				kind: "save", save: "will", dc: Number(data.dc) || null, hideDc: false, threat: 0, error: 0, modifier: 0, mode: "",
				participants: [{ actor: target.uuid, name: target.name }], ...(outcomeNote ? { outcomeNote } : {})
			}, { whisper: true, popup: false });
			await postNote(null, t("spycraft.classAbilities.lie.saveDue", { target: target.name, dc: data.dc, rule: data.name ?? "" }), { mode: "gm" });
			return true;
		}
		case "crush": {
			const by = resolved(data.by);
			const target = resolved(data.target);
			if (!by || !target) return false;
			await target.setFlag(SYSTEM_ID, CRUSHED_FLAG, { scene: epochs().scene, by: by.uuid, byName: shownName(by) });
			// The Taunt's own result gives way: a critical Taunt's rage goes (p207, p363), and so does its "must attack the
			// taunter", the taunted status this taunter gave (F-094).
			if (target.statuses?.has("enraged")) await removeStatuses(target, ["enraged"]);
			if (target.statuses?.has("taunted") && statusFocus(target, "taunted", "source") === by.uuid) await removeStatuses(target, ["taunted"]);
			await postNote(by, t("spycraft.classAbilities.venomous.crushed", { name: shownName(by), target: shownName(target) }));
			return true;
		}
		default:
			return false;
	}
}

/* -------------------------------------------- */

/**
 * The Grunts this user plays who may roll beside a teammate's Power Lifting or Forced March check ("Put Your Backs Into
 * It!", p74; M126): agents holding the rule, adjacent to the roller, other than the roller.
 * @param {Actor} roller
 * @returns {Actor[]}
 */
function backsBeside(roller) {
	const token = actorToken(roller);
	if (!token?.parent) return [];
	return game.actors.filter((actor) => actor.type === "agent" && actor.isOwner && actor !== roller && actor.system.featEffects?.backsInto)
		.filter((actor) => {
			// tokensAdjacent leaves tokens apart from each other's scene to the table; here they must share the map.
			const other = actorToken(actor);
			return other?.parent === token.parent && tokensAdjacent(token, other);
		});
}

/**
 * The Grunt makes the same check beside the teammate, and a higher result stands in its place (p74).
 * @param {ChatMessage} message The teammate's card.
 * @param {Actor} grunt
 */
async function rollBeside(message, grunt) {
	const state = cardState(message);
	const { rollSkillCheck } = await import("./check.js");
	const card = await rollSkillCheck(grunt, state.skill, { check: state.check, attribute: state.attribute, dc: state.dc ?? null });
	const own = card ? cardState(card) : null;
	if (!own) return;
	const result = Number(cardOutcome(own).result) || 0;
	const theirs = Number(cardOutcome(cardState(game.messages.get(message.id) ?? message)).result) || 0;
	const roller = resolved(state.actor);
	if (result <= theirs) {
		await postNote(grunt, t("spycraft.classAbilities.backsInto.lower", { name: grunt.name, other: roller?.name ?? "", result, theirs }));
		return;
	}
	if (await recordCheckChange(message, { type: "backsInto", result, by: grunt.name })) {
		await postNote(grunt, t("spycraft.classAbilities.backsInto.taken", { name: grunt.name, other: roller?.name ?? "", result }));
	} else warn("spycraft.check.changeRefused");
}

/**
 * An action taken as a scene begins (`sceneStart`; Cool Customer, p70; F-295): refused in a fight under way, and asked
 * otherwise, so it isn't taken in the middle of a scene by mistake. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<boolean>}
 */
async function prepareSceneStart(actor, rule) {
	if (combatantOf(actor)?.combat?.started) return refuse("spycraft.classAbilities.sceneStart.inFight", { name: rule.name });
	return confirm(rule.label || rule.text, t("spycraft.classAbilities.sceneStart.ask", { name: rule.name }));
}

export function registerClassPlay() {
	CONFIG.queries[QUERY] = answer;
	registerActionPart({ field: "sceneStart", prepare: prepareSceneStart, run: async () => {} });
	// "Put Your Backs Into It!"'s button on an adjacent teammate's Power Lifting or Forced March card (p74; M126).
	registerCardControls((message, state) => {
		if (!cardAllows(message, state, "backsInto")) return [];
		const roller = resolved(state.actor);
		if (!roller) return [];
		return backsBeside(roller).map((grunt) => ({
			action: `backsInto.${grunt.id}`, icon: "fa-solid fa-people-carry-box", label: t("spycraft.classAbilities.backsInto.button", { name: grunt.name }),
			run: () => rollBeside(message, grunt)
		}));
	});
	registerDamageControls(deadToRightsControls);
	registerDamageControls(absorbControls, { beforeApply: true });
	registerActionPart({ field: "battleCry", posts: true, prepare: prepareBattleCry, run: runBattleCry });
	registerActionPart({ field: "firstStrike", posts: true, prepare: prepareFirstStrike, run: runFirstStrike });
	registerActionPart({ field: "lie", posts: true, prepare: prepareLie, run: runLie, untargeted: { prepare: prepareUntargetedLie, run: runUntargetedLie } });
	onRoundStart(firstStrikeAfter);
	registerCardNotes(abortNotes);
	// "Abort!"'s button, where the card allows this user to take the error back, as the GC checks when recording it (the
	// change's `allowed`, module/rules/class-abilities.js), and they play the Snoop holding it.
	registerCardControls((message, state) => {
		if (!cardAllows(message, state, "abort")) return [];
		const holder = abortHolder(resolved(state.actor));
		if (!holder) return [];
		return [{
			action: "abort", icon: "fa-solid fa-rotate-left", label: t("spycraft.classAbilities.abort.button"),
			run: () => abortCheck(message, holder.actor, holder.rule)
		}];
	});
	registerAttackBar("venomous", {
		standing: (attacker) => crushedNow(attacker.getFlag?.(SYSTEM_ID, CRUSHED_FLAG), epochs().scene),
		warning: "spycraft.classAbilities.venomous.barred",
		warningData: (attacker) => ({ name: shownName(attacker), by: attacker.getFlag(SYSTEM_ID, CRUSHED_FLAG)?.byName ?? "" })
	});
	// The attack's step (module/actions/attack-steps.js): an attack on a Grunt who let a Battle Cry loose this combat
	// waits on the attacker's Will save first, and a failure turns its lethal damage to subdual (p74; M109). Closing the
	// save's dialog makes no attack.
	registerAttackStep("battleCry", {
		ruled: async ({ actor, target, purpose, effects, damageTypes }) => {
			if (!target || purpose !== "attack") return undefined;
			const cried = await battleCryAgainst(actor, target.actor);
			if (cried === "closed") return { stop: true };
			if (cried === "daunted") effects.damageTypes = dauntedTypes(damageTypes());
			return undefined;
		}
	});
	Hooks.on("createChatMessage", (message) => {
		freeCrushed(message).catch((error) => console.error(error));
	});
}
