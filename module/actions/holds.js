import { postNote } from "../chat/cards.js";
import { cardState, registerCardControls } from "../chat/check-card.js";
import { holdInsteadOfDamage } from "../chat/damage-card.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { SHOT_HOLD, addClobberBar, addShotHold, clobberBars, clubOffered, clubbedShotgun, isShotgun, shotHoldAllowed } from "../rules/holds.js";
import { SYSTEM_ID } from "../system-id.js";
import { attackBarOn, registerAttackBar } from "./attack-bars.js";
import { actorRef, patientOf, registerResult } from "./check-results.js";
import { chooseOption } from "./check.js";
import { addStatuses, hasCondition, heldByAnother, removeStatuses } from "./conditions.js";
import { grappleOf } from "./grapple.js";

/**
 * M90: holds, chokes and clubbing, the Foundry side (module/rules/holds.js).
 *
 * - Clobber (Battering Blows, p178): module/actions/grapple.js's "clobber" contest deals it; here, the bar on the
 *   clobbering character's attacks on that opponent for the rest of the round, kept on the combat.
 * - Trick Shot (p185): an attack card's hold in place of its lethal damage, kept on the held character with the DC
 *   that breaks it, and the half-action Athletics (Str) check that does.
 * - This… is my Boom Stick! (p185): a readied shotgun clubbing as a heavy club, a weapon made for the one attack.
 *
 * Garrote Basics' mute and Tighten the Noose are module/actions/grapple.js's and module/actions/hazards.js's.
 */

/** Combat flag: Clobber's bars (module/rules/holds.js ClobberBar). */
const CLOBBER_FLAG = "clobbered";

/** Actor flag: the Trick Shot holds on a character (module/rules/holds.js ShotHold). */
const SHOT_HOLD_FLAG = "shotHold";

/** Message flag on an attack card: its Trick Shot hold was taken. */
const SHOT_TAKEN_FLAG = "shotHeld";

/** GM query that keeps a Trick Shot hold on a target the user doesn't own. */
const SHOT_QUERY = `${SYSTEM_ID}.shotHold`;

/** The status a Trick Shot hold gives (p185). */
const SHOT_STATUSES = Object.freeze(["held"]);

/* -------------------------------------------- */
/*  Clobber (p178)                               */
/* -------------------------------------------- */

/**
 * The fights a character is in that have started.
 * @param {Actor} actor
 * @returns {Combat[]}
 */
const fightsOf = (actor) => game.combats.filter((combat) => combat.started && combat.getCombatantsByActor(actor).length > 0);

/**
 * Bar a character's attack actions on the opponent they clobbered, for the rest of the round (p178). Outside a fight
 * there's no round to bar. Active GM's client, as the grapple check resolves.
 * @param {Actor} attacker
 * @param {Actor} target
 */
export async function barClobbered(attacker, target) {
	for (const combat of fightsOf(attacker)) {
		const bars = addClobberBar(combat.getFlag(SYSTEM_ID, CLOBBER_FLAG) ?? [], { attacker: attacker.uuid, target: target.uuid, round: combat.round });
		await combat.setFlag(SYSTEM_ID, CLOBBER_FLAG, bars);
	}
}

/**
 * Whether a Clobber bars this attacker's attack actions on this target now (p178).
 * @param {Actor} attacker
 * @param {Actor|null|undefined} target
 * @returns {boolean}
 */
export const clobberBarred = (attacker, target) => Boolean(attackBarOn(attacker, target, "clobber"));

/* -------------------------------------------- */
/*  Trick Shot (p185)                            */
/* -------------------------------------------- */

/**
 * A character's Trick Shot holds, or null.
 * @param {Actor|null} actor
 * @returns {import("../rules/holds.js").ShotHold|null}
 */
export const shotHoldOf = (actor) => actor?.getFlag(SYSTEM_ID, SHOT_HOLD_FLAG) ?? null;

/**
 * The round a hold counts in: the running fight's, or none outside one.
 * @param {Actor} actor
 * @returns {{round: number, combat: string}}
 */
function holdRound(actor) {
	const combat = fightsOf(actor)[0] ?? null;
	return { round: combat?.round ?? 0, combat: combat?.id ?? "" };
}

/**
 * Hold a Trick Shot's target (p185): the attack card's damage is the DC, added to the round's other holds, and is no
 * longer applied. The query a player sends the GM when they don't own the target or the damage card, and run directly
 * when they do. Only for a hit on a card the asking user owns, not held or applied yet.
 * @param {{card: string}} data The attack card's id.
 * @param {{user: User}} context
 * @returns {Promise<{dc?: number, applied?: boolean}|false>} The DC now, or `applied` when the damage was applied already.
 */
async function answerShotHold(data, { user } = {}) {
	const card = data?.card ? game.messages.get(data.card) : null;
	const state = card ? cardState(card) : null;
	const attack = state?.attack;
	if (!attack?.shotHold || !user || card.getFlag(SYSTEM_ID, SHOT_TAKEN_FLAG)) return false;
	const attacker = fromUuidSync(state.actor ?? "");
	if (!card.testUserPermission(user, "OWNER") || !(user.isGM || attacker?.testUserPermission(user, "OWNER"))) return false;
	if (cardOutcome(state).success !== true || !shotHoldAllowed(attack.damage?.types)) return false;
	const target = attack.target?.uuid ? fromUuidSync(attack.target.uuid) : null;
	if (!target) return false;
	const damage = await holdInsteadOfDamage(attack.damageMessage ? game.messages.get(attack.damageMessage) : null);
	if (damage === null) return { applied: true };
	await addStatuses(target, SHOT_STATUSES);
	const record = addShotHold(shotHoldOf(target), { damage, ...holdRound(target) });
	await target.setFlag(SYSTEM_ID, SHOT_HOLD_FLAG, record);
	await card.setFlag(SYSTEM_ID, SHOT_TAKEN_FLAG, true);
	return { dc: record.dc };
}

/**
 * Roll a Trick Shot hit's damage if it wasn't yet (p185), on the attacker's client, so it can become the hold's DC.
 * @param {ChatMessage} message The attack card.
 * @returns {Promise<ChatMessage|null>} The damage card.
 */
async function damageForHold(message) {
	const damageOf = () => cardState(game.messages.get(message.id))?.attack?.damageMessage ?? null;
	if (!damageOf()) {
		// The GC's client may record the damage card on the attack card; wait up to 3 seconds for that update.
		let done;
		const recorded = new Promise((resolve) => {
			const hook = Hooks.on("updateChatMessage", (updated) => {
				if (updated.id === message.id && damageOf()) done();
			});
			const timer = setTimeout(() => done(), 3000);
			done = () => {
				Hooks.off("updateChatMessage", hook);
				clearTimeout(timer);
				resolve();
			};
		});
		const { rollDamage } = await import("./attack/damage-roll.js");
		await rollDamage(message, cardState(message));
		if (damageOf()) done();
		await recorded;
	}
	const id = damageOf();
	return id ? game.messages.get(id) ?? null : null;
}

/**
 * Break free of Trick Shot holds (p185): a half-action Athletics (Str) check against their DC. Its card's Apply frees
 * the character on a success.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
async function breakShotHold(actor) {
	const record = shotHoldOf(actor);
	if (!record || !hasCondition(actor, "held")) return null;
	const { rollSkillCheck } = await import("./check.js");
	const message = await rollSkillCheck(actor, SHOT_HOLD.skill, {
		check: "", attribute: SHOT_HOLD.attribute, dc: record.dc,
		cardExtra: { apply: { kind: "shotHold", by: "owner", patient: actorRef(actor) } }
	});
	if (message) {
		const { takeAction } = await import("./combat-actions.js");
		await takeAction(actor, SHOT_HOLD.time);
	}
	return message ?? null;
}

/**
 * The break-free check's result (p185): a success ends the holds.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applyShotHold(_message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	const freed = succeeded(tier);
	if (freed) {
		await actor.unsetFlag(SYSTEM_ID, SHOT_HOLD_FLAG);
		// A grapple holds with the same status, which stays while anyone still grapples them (p359).
		if (!grappleOf(actor).heldBy.length) await removeStatuses(actor, ["held"]);
	}
	await postNote(actor, t(freed ? "spycraft.holds.shotFreed" : "spycraft.holds.shotStillHeld", { name: actor.name }));
}

/**
 * A character no longer held has no Trick Shot hold left to break (p185). Active GM's client.
 * @param {ActiveEffect} effect
 */
async function onEffectDeleted(effect) {
	if (!game.user.isActiveGM || !effect.statuses?.has("held")) return;
	const actor = effect.parent;
	if (!(actor instanceof Actor) || !shotHoldOf(actor)) return;
	if (heldByAnother(actor, effect)) return;
	await actor.unsetFlag(SYSTEM_ID, SHOT_HOLD_FLAG);
}

/**
 * Take a Trick Shot hold in place of a hit's damage (p185), on the attacker's client.
 * @param {ChatMessage} message The attack card.
 * @param {Actor|null} actor The attacker.
 * @param {Actor} target
 * @param {string} name The target's, as the card shows it.
 */
async function takeShotHold(message, actor, target, name) {
	const damageCard = await damageForHold(message);
	if (!damageCard) return void warn("spycraft.holds.shotApplied");
	// The GC answers when this user can't write the target or the damage card, as when the GC rolled the damage.
	const local = game.user.isGM || (target.isOwner && damageCard.isOwner);
	const answer = await askOrRun(SHOT_QUERY, answerShotHold, { card: message.id }, { local });
	if (answer?.applied) return void warn("spycraft.holds.shotApplied");
	if (!answer?.dc) return;
	await postNote(actor, t("spycraft.holds.shotHeld", { name, dc: answer.dc }));
}

/**
 * A Trick Shot attack card's buttons (p185): its hold in place of a hit's lethal damage, for the attacker, and once
 * it's taken, breaking free, for whoever owns the held character.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function shotControls(message, state) {
	const attack = state?.attack;
	if (!attack?.shotHold || attack.purpose !== "attack" || !message.isContentVisible) return [];
	const target = attack.target ? fromUuidSync(attack.target.uuid) : null;
	if (!target) return [];
	if (message.getFlag(SYSTEM_ID, SHOT_TAKEN_FLAG)) {
		const record = target.isOwner ? shotHoldOf(target) : null;
		return record ? [{
			action: "shotBreak", icon: "fa-solid fa-person-running",
			label: t("spycraft.holds.breakFree", { name: attack.target.name ?? target.name, dc: record.dc }),
			run: () => breakShotHold(target)
		}] : [];
	}
	const actor = fromUuidSync(state.actor ?? "");
	const mine = message.isOwner && (actor?.isOwner || game.user.isGM);
	if (!mine || cardOutcome(state).success !== true || !shotHoldAllowed(attack.damage?.types)) return [];
	return [{
		action: "shotHold", icon: "fa-solid fa-network-wired",
		label: t("spycraft.holds.shotHold"),
		run: () => takeShotHold(message, actor, target, attack.target.name)
	}];
}

/* -------------------------------------------- */
/*  This… is my Boom Stick! (p185)               */
/* -------------------------------------------- */

/**
 * A shotgun as it clubs (p185): a weapon of the actor's made for the one attack, never saved, with the heavy club's
 * statistics. It keeps the shotgun's id, so its readiness, hands and upgrades are the shotgun's, and counts as trained
 * with Shotgun proficiency (module/actions/attack/weapons.js basicsFor).
 * @param {Actor} actor
 * @param {Item} shotgun
 * @returns {Item}
 */
export function clubStandIn(actor, shotgun) {
	const source = shotgun.toObject();
	const club = new CONFIG.Item.documentClass({
		...source, name: t("spycraft.holds.clubName", { weapon: shotgun.name }), system: { ...source.system, ...clubbedShotgun(source.system), rules: [] }
	}, { parent: actor });
	club.clubbing = { shotgun: shotgun.id };
	return club;
}

/**
 * Whether to club with a shotgun rather than fire it (p185): the character has the feat, the shotgun is held ready,
 * and the target is in reach or no one is targeted. Asks the player.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {() => {targeted: boolean, inReach: boolean}} rangeOf Where the target stands, read only when it matters.
 * @returns {Promise<"club"|"fire"|null>} Null when the player closed the question.
 */
export async function fireOrClub(actor, weapon, rangeOf) {
	if (!weapon || !actor.system.featEffects?.shotgunClub || !isShotgun(weapon.system.category)) return "fire";
	if (!clubOffered({ readied: weapon.system.ready === "drawn", ...rangeOf() })) return "fire";
	const choice = await chooseOption({
		title: t("spycraft.holds.fireOrClub", { weapon: weapon.name }),
		options: [{ value: "fire", label: t("spycraft.holds.fire") }, { value: "club", label: t("spycraft.holds.club") }]
	});
	return choice || null;
}

/** Called during init. */
export function registerHolds() {
	CONFIG.queries[SHOT_QUERY] = answerShotHold;
	registerAttackBar("clobber", { flag: CLOBBER_FLAG, bars: clobberBars, warning: "spycraft.holds.clobberBarredAttack" });
	registerCardControls(shotControls);
	registerResult("shotHold", { label: "spycraft.holds.breakApply", run: applyShotHold });
	Hooks.on("deleteActiveEffect", onEffectDeleted);
}
