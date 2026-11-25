import { t, warn } from "../i18n.js";
import { succeeded } from "../rules/check-card.js";
import { AIR_LOSS, breachDamage, keepsOut, worseBreach } from "../rules/sealed.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { rollSkillCheck } from "./check.js";
import { postResult, registerResult } from "./check-results.js";
import { takeAction } from "./combat-actions.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { onHitLanded } from "./damage.js";
import { combatantOf, onRoundStart } from "./initiative.js";
import { onClockTick } from "./scene.js";

/**
 * Sealed armor in play (module/rules/sealed.js, p286): a physical attack that
 * costs the wearer vitality or wounds breaches the suit they wear. A breached
 * suit loses 1d8 minutes of air as each combat round starts, and protects less
 * until a full-action Resolve (Wis) check against the damage re-seals it. While
 * it holds with air left, its wearer breathes from it, and a suit marked against
 * contagion keeps them out, and its air runs down as the clock moves.
 */

/**
 * The sealed suit a character wears, if any.
 * @param {Actor|null} actor
 * @returns {Item|null}
 */
export const wornSuit = (actor) => actor?.items?.find((item) => item.type === "armor" && item.system.worn && item.system.sealed) ?? null;

/**
 * Whether a character breathes from what they wear: armor with an `airSupply` effect (a sealed suit, a SCUBA tank,
 * p234, p286) that's intact, not breached, and has air left.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function onWornAir(actor) {
	return Boolean(wornAir(actor));
}

/**
 * The air supply a character breathes from (onWornAir), the first they wear with air left.
 * @param {Actor} actor
 * @returns {Item|null}
 */
const wornAir = (actor) => actor?.items?.find((item) => item.type === "armor" && item.system.worn && item.system.airMinutes != null
	&& !item.system.breach && item.system.condition === "intact" && item.system.airLeft > 0
	// An emergency bottle is drawn on only while its wearer breathes from a mask or air supply (p287; M148).
	&& (!item.system.airOnDemand || actor.statuses?.has("airSupply"))) ?? null;

/**
 * As the game clock moves, the air supply each character breathes from runs down by the minutes passed: a SCUBA
 * tank's 90 minutes, a sealed suit's hours (p286–287). The active GC's client.
 * @param {{inPlay: () => Actor[], elapsed: number}} tick
 */
async function tickWornAir({ inPlay, elapsed }) {
	if (!(elapsed > 0)) return;
	for (const actor of inPlay()) {
		const item = wornAir(actor);
		if (!item?.isOwner) continue;
		const airUsed = Math.min(item.system.airMinutes, (item.system.airUsed ?? 0) + elapsed / 60);
		await item.update({ "system.airUsed": airUsed });
		if (item.system.airLeft > 0) continue;
		await postResult(actor, item.name, [t("spycraft.sealed.airOut", { name: actor.name, suit: item.name })]);
		// An emptied emergency bottle leaves its wearer breathing what's around them again.
		if (item.system.airOnDemand) await removeStatuses(actor, ["airSupply"]);
	}
}

/**
 * Whether a character's protection keeps a contagion out (p286, p337): a sealed
 * suit's "all" against contagion, or a resistance of their own.
 * @param {Actor} actor
 * @param {string} [delivery=""]
 * @returns {boolean}
 */
export const contagionKeptOut = (actor, delivery = "") => keepsOut(actor.system.combat?.resistances, delivery);

/**
 * A hit that costs the wearer vitality or wounds, from an attack (a damage card) of a physical kind, breaches their
 * sealed suit (p286). Several breaches leave the worst to re-seal.
 * @param {Actor} actor
 * @param {import("../rules/hits.js").Hit} hit
 * @param {{vitality: number, wounds: number}} lost
 */
async function breachOnHit(actor, hit, lost) {
	const suit = wornSuit(actor);
	if (!suit?.isOwner) return;
	const damage = breachDamage({ lost: (lost?.vitality ?? 0) + (lost?.wounds ?? 0), types: hit.types, attack: Boolean(hit.source) });
	if (!damage) return;
	const breach = worseBreach(suit.system.breach, damage);
	if (breach === suit.system.breach) return;
	await suit.update({ "system.breach": breach });
	await postResult(actor, suit.name, [t("spycraft.sealed.breached", { name: actor.name, suit: suit.name, dc: breach })]);
}

/**
 * As a combat round starts, every breached suit worn by a combatant loses 1d8 minutes of air (p286).
 * @param {Combat} combat
 */
export async function suitsRound(combat) {
	if (!game.user.isActiveGM) return;
	for (const combatant of combat.combatants) {
		const actor = combatant.actor;
		const suit = wornSuit(actor);
		if (!suit?.system.breach || suit.system.airMinutes == null || !(suit.system.airLeft > 0)) continue;
		const roll = await new Roll(AIR_LOSS).evaluate();
		const airUsed = Math.min(suit.system.airMinutes, (suit.system.airUsed ?? 0) + roll.total);
		await suit.update({ "system.airUsed": airUsed });
		const left = suit.system.airLeft;
		await postResult(actor, suit.name, [t(left ? "spycraft.sealed.airLost" : "spycraft.sealed.airGone", { suit: suit.name, lost: roll.total, left })], [roll]);
	}
}

/**
 * Re-seal a breached suit (p286): a full action and a Resolve (Wis) check
 * against the damage that breached it, which leaves the wearer flat-footed. It
 * also needs materials at hand (duct tape or a field patch), and has the
 * Concentration, Grasp and Hands-On tags, which are the GC's to apply.
 * @param {Item} suit
 * @returns {Promise<ChatMessage|null>}
 */
export async function resealSuit(suit) {
	const actor = suit?.parent;
	if (!actor?.isOwner || !suit.system.breach) return null;
	if (!suit.system.worn) return warn("spycraft.sealed.notWorn", { suit: suit.name });
	const message = await rollSkillCheck(actor, "resolve", {
		check: "", attribute: "wis", dc: suit.system.breach,
		cardExtra: { reason: t("spycraft.sealed.resealReason", { suit: suit.name }), apply: { kind: "reseal", by: "owner", suit: suit.uuid } }
	});
	if (!message) return null;
	if (combatantOf(actor)?.combat?.started) {
		await takeAction(actor, "full");
		await addStatus(actor, "flatFooted");
	}
	return message;
}

/**
 * The re-seal card's Apply: a success seals the suit again, with what air it has left.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applyReseal(_message, state, tier) {
	const suit = await fromUuid(state.apply.suit);
	if (!suit) return;
	const sealed = succeeded(tier);
	if (sealed) await suit.update({ "system.breach": 0 });
	await postResult(suit.parent, suit.name, [t(sealed ? "spycraft.sealed.resealed" : "spycraft.sealed.stillBreached", { suit: suit.name })]);
}

/**
 * The gear sheet's sealed suit section (p286): its air and whether it's breached, re-sealing it and refilling its air.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function sealedPlay(item, { editable, button }) {
	const system = item.system;
	if (item.type !== "armor" || !system.sealed) return null;
	const lines = [];
	const buttons = [];
	if (system.airMinutes != null) lines.push(t("spycraft.sealed.air", { left: Math.round(system.airLeft), of: system.airMinutes }));
	lines.push(system.breach ? t("spycraft.sealed.breachedLine", { dc: system.breach }) : t("spycraft.sealed.sealedLine"));
	if (editable && system.breach) buttons.push(button("reseal", "spycraft.sealed.reseal", "fa-solid fa-tape"));
	if (editable && system.airUsed) buttons.push(button("refillAir", "spycraft.sealed.refill", "fa-solid fa-wind"));
	return { lines, buttons };
}

/** Called during init. */
export function registerSealed() {
	// Breached sealed suits lose 1d8 minutes of air as each round starts (p286).
	onRoundStart(suitsRound);
	onClockTick(tickWornAir);
	onHitLanded(breachOnHit);
	registerResult("reseal", { label: "spycraft.sealed.apply", run: applyReseal });
	registerGearPlay("sealed", {
		order: 30, context: sealedPlay,
		actions: { reseal: resealSuit, refillAir: (item) => item.update({ "system.airUsed": 0 }) }
	});
}
