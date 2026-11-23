import { postDamageCard } from "../chat/damage-card.js";
import { registerCardAction, recordCheckChange } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import {
	FLARE,
	FLASHLIGHT,
	GRAPPLE_GUN,
	acidApplication,
	assemblyProgress,
	flareShot,
	flashlightHits,
	liquidSkinHealing,
	medicalKind,
	reelActions,
	spottable
} from "../rules/field-gear.js";
import { cardOutcome } from "../rules/check-card.js";
import { attackDefense } from "../rules/combat.js";
import { armorSpotDc } from "../rules/hiding.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { pickPoint } from "./area.js";
import { useCharge } from "./battery.js";
import { registerCheckSituation } from "./check.js";
import { healTracks, postResult } from "./check-results.js";
import { addStatus, removeStatuses, stabilize } from "./conditions.js";
import { epochs } from "./feat-rules.js";
import { startLight } from "./hazards.js";
import { combatantOf } from "./initiative.js";
import { sceneDarkness } from "./map-reading.js";
import { targetedActor } from "./scene.js";

/** @param {Item} item @returns {string} A gear item's kind (module/rules/gear-kinds.js), "" for any other item. */
const kindOf = (item) => (item.type === "gear" ? item.system.itemKind ?? "" : "");

/**
 * Gear in the field (M49, module/rules/field-gear.js), from the gear sheet's "In play" part:
 * - medical gear on the character targeted, or the owner: an atropine shot stabilizes the dying, a blood expander
 *   stops bleeding, a liquid skin patch heals vitality, and the antibiotic, antivenin and stimulant shots last on the
 *   patient (module/actions/environment.js; M115) (p285), each 1 half action;
 * - an application of acid makes a damage card for the character targeted (p285);
 * - the grapple gun fires at DC 20, is reeled in, and the winch model hauls (p285);
 * - the flare gun lights the night sky where it's aimed for a minute, and signals (p285);
 * - gear whose rule holds only in use (a parabolic microphone, field glasses) is put to use and away (p279, p288; M145);
 * - a flashlight shone in the eyes of the character targeted: a half-action ranged attack whose hit leaves them
 *   `dazzled` for a round, −1 with Vision-tagged checks (p214; M145);
 * - a mortar is assembled or taken apart a half action at a time (p317);
 * - worn armor says whether it shows, and a Notice or Search check aimed at someone wearing armor that's hidden or
 *   disguised gives the GC a button to see whether the roller spotted it (p227).
 */

/** The GM's side of a player's medical gear used on someone they don't own. */
const QUERY = `${SYSTEM_ID}.fieldGear`;

/** Item flags: a grapple gun anchored, and the full actions left reeling it in. Actor flag: liquid skin this scene. */
const ANCHORED_FLAG = "anchored";
const REELING_FLAG = "reeling";
const SKIN_FLAG = "liquidSkin";

/**
 * Count an action against a character's round, in a started fight only.
 * @param {Actor} actor
 * @param {"free"|"half"|"full"} time
 * @returns {Promise<boolean>} Whether it was counted.
 */
async function spend(actor, time) {
	if (!combatantOf(actor)?.combat?.started) return false;
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, time);
	return true;
}

/**
 * Use one of an item's count up: the quantity drops by 1, and the last one goes.
 * @param {Item} item
 */
async function useOne(item) {
	const left = Math.max(0, (item.system.quantity ?? 1) - 1);
	if (left) await item.update({ "system.quantity": left });
	else await item.delete();
}

/* -------------------------------------------- */
/*  Medical gear                                 */
/* -------------------------------------------- */

/**
 * What a piece of medical gear does to a patient (p285), run by whoever may change them.
 * @param {Actor} patient
 * @param {string} kind A key of MEDICAL_GEAR.
 * @returns {Promise<string[]>} The report's lines.
 */
async function treat(patient, kind) {
	// The shots that last: an antibiotic's or antivenin's days, a stimulant's hours (p285; M115).
	if (["antibiotic", "antivenin", "stimulant"].includes(kind)) {
		const { giveShot } = await import("./environment.js");
		return giveShot(patient, kind);
	}
	if (kind === "atropine") {
		// Stabilized as by a successful Stabilize check: unconscious at 0 wounds (p144).
		await stabilize(patient, 0);
		return [t("spycraft.fieldGear.stabilized", { name: patient.name })];
	}
	if (kind === "bloodExpander") {
		await removeStatuses(patient, ["bleeding"]);
		return [t("spycraft.fieldGear.bleedingStopped", { name: patient.name })];
	}
	// Liquid skin: 1d6 the first patch on a character this scene, 1d4 each one after (p285).
	const scene = epochs().scene;
	const record = patient.getFlag(SYSTEM_ID, SKIN_FLAG);
	const earlier = record?.scene === scene ? record.count ?? 0 : 0;
	const rolls = [];
	const lines = await healTracks(patient, { vitality: liquidSkinHealing(earlier) }, rolls, { lines: "spycraft.gadgets.healed", data: { name: patient.name } });
	await patient.setFlag(SYSTEM_ID, SKIN_FLAG, { scene, count: earlier + 1 });
	return lines;
}

/**
 * Why a piece of medical gear does nothing for a patient, or null when it helps.
 * @param {Actor} patient
 * @param {string} kind
 * @returns {string|null} A localization key.
 */
function useless(patient, kind) {
	if (kind === "atropine" && !patient.statuses.has("dying")) return "spycraft.fieldGear.notDying";
	if (kind === "bloodExpander" && !patient.statuses.has("bleeding")) return "spycraft.fieldGear.notBleeding";
	if (kind === "liquidSkin" && !patient.system.vitality) return "spycraft.fieldGear.noVitality";
	// A shot works on a body: not a construct's, nor anything without saves (p285, p449; M115).
	if (["antibiotic", "antivenin", "stimulant"].includes(kind) && (patient.system.construct || !patient.system.saves)) return "spycraft.fieldGear.noBody";
	return null;
}

/**
 * Apply medical gear to the character targeted, or the owner (p285): 1 half action in a fight, and one used up.
 * @param {Item} item
 * @returns {Promise<void>}
 */
async function applyMedical(item) {
	const actor = item.parent;
	const kind = medicalKind(kindOf(item));
	if (!actor?.isOwner || !kind) return;
	if (!((item.system.quantity ?? 0) > 0)) return warn("spycraft.fieldGear.usedUp", { item: item.name });
	const patient = targetedActor() ?? actor;
	const reason = useless(patient, kind);
	if (reason) return warn(reason, { name: patient.name, item: item.name });
	const lines = await askOrRun(QUERY, answer, { action: "treat", item: item.uuid, patient: patient.uuid, kind }, { local: patient.isOwner });
	if (!lines) return;
	await spend(actor, "half");
	await useOne(item);
	await postResult(actor, item.name, [t("spycraft.fieldGear.applied", { name: actor.name, item: item.name, patient: patient.name }), ...lines]);
}

/**
 * The GM's side of a query: medical gear on a patient the user doesn't own.
 * @param {{action: string, item: string, patient: string, kind: string}} request
 * @param {{user: User}} context
 * @returns {Promise<string[]|null>}
 */
async function answer(request, { user }) {
	const item = request?.item ? await fromUuid(request.item) : null;
	if (!item?.testUserPermission(user, "OWNER")) return null;
	if (request.action === "dazzle") return dazzle(item, request.target);
	if (request.action !== "treat") return null;
	const patient = await fromUuid(request.patient);
	const kind = medicalKind(kindOf(item));
	if (!patient || !kind || kind !== request.kind || useless(patient, kind)) return null;
	return treat(patient, kind);
}

/* -------------------------------------------- */
/*  Acid                                         */
/* -------------------------------------------- */

/** Whether an item is an application of acid (p285). */
const isAcid = (item) => kindOf(item) === "acid";

/**
 * Put an application of acid on the character targeted (p285): a damage card for 1d6 acid damage per Power Rating,
 * armor-piercing twice that, for the GC to apply. Getting it onto them is the GC's call.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
async function applyAcid(item) {
	const actor = item.parent;
	if (!actor?.isOwner) return null;
	const acid = acidApplication(item.system.powerValue ?? item.system.basePower ?? 0);
	if (!acid) return warn("spycraft.fieldGear.noPower", { item: item.name });
	const target = targetedActor();
	if (!target) return warn("spycraft.fieldGear.pickTarget");
	const roll = await new Roll(acid.formula).evaluate();
	const card = await postDamageCard(actor, {
		target: target.uuid, targetName: target.name, weapon: item.name, formula: acid.formula,
		hits: [{ total: roll.total, boosted: false }], types: acid.types, ap: acid.ap, against: "melee"
	}, [roll]);
	await useOne(item);
	return card;
}

/* -------------------------------------------- */
/*  Grapple gun                                  */
/* -------------------------------------------- */

/** Whether an item is a grapple gun, standard or winch (p285). */
const isGrappleGun = (item) => ["grappleGun", "grappleWinch"].includes(kindOf(item));

/**
 * A character's standing bonus with a ranged attack that isn't a weapon's: base attack, Dexterity and Size (p331).
 * @param {Actor} actor
 * @returns {number}
 */
function rangedBonus(actor) {
	const combat = actor.system.combat ?? {};
	return (combat.baseAttack ?? 0) + (actor.system.attributes?.dex?.mod ?? 0) + (combat.sizeModifier ?? 0);
}

/**
 * Fire a grapple gun at a ledge or protrusion (p285): 1 full action and a standard ranged attack against DC 20.
 * @param {Item} item
 */
async function fireGrapple(item) {
	const actor = item.parent;
	if (!actor?.isOwner) return;
	await spend(actor, "full");
	const roll = await new Roll(`1d20 + ${rangedBonus(actor)}`).evaluate();
	const anchored = roll.total >= GRAPPLE_GUN.dc;
	await item.update({ [`flags.${SYSTEM_ID}.${ANCHORED_FLAG}`]: anchored, [`flags.${SYSTEM_ID}.${REELING_FLAG}`]: 0 });
	const lines = [t("spycraft.fieldGear.grappleRoll", { name: actor.name, total: roll.total, dc: GRAPPLE_GUN.dc })];
	lines.push(anchored ? t("spycraft.fieldGear.grappleAnchored", GRAPPLE_GUN) : t("spycraft.fieldGear.grappleMissed"));
	await postResult(actor, item.name, lines, [roll]);
}

/**
 * Reel a grapple gun's rope in (p285): 2 full actions, or 1 for the winch model, counted one at a time in a fight.
 * @param {Item} item
 */
async function reelGrapple(item) {
	const actor = item.parent;
	if (!actor?.isOwner) return;
	const fighting = await spend(actor, "full");
	const left = fighting ? Math.max(0, (item.getFlag(SYSTEM_ID, REELING_FLAG) || reelActions(kindOf(item))) - 1) : 0;
	await item.update({ [`flags.${SYSTEM_ID}.${REELING_FLAG}`]: left, [`flags.${SYSTEM_ID}.${ANCHORED_FLAG}`]: left > 0 });
	await postResult(actor, item.name, [left
		? t("spycraft.fieldGear.reeling", { name: actor.name, left })
		: t("spycraft.fieldGear.reeledIn", { name: actor.name })]);
}

/**
 * The winch model hauls 1 character 25 ft. toward the grapple a round, switched on as a free action (p285).
 * @param {Item} item
 */
async function runWinch(item) {
	const actor = item.parent;
	if (!actor?.isOwner) return;
	await spend(actor, "free");
	await postResult(actor, item.name, [t("spycraft.fieldGear.winch", { name: actor.name, feet: GRAPPLE_GUN.winchFeet })]);
}

/* -------------------------------------------- */
/*  Flare gun                                    */
/* -------------------------------------------- */

/** Whether an item is a flare gun (p285). */
const isFlareGun = (item) => kindOf(item) === "flareGun";

/**
 * Fire a flare (p285): one of its shots spent; at night it lights a 250 ft. × 250 ft. area as daylight for a minute
 * where it's aimed, and day or night it signals those within 5 miles who pass a Notice or Search check.
 * @param {Item} item
 */
async function fireFlare(item) {
	const actor = item.parent;
	if (!actor?.isOwner) return;
	const shot = flareShot(sceneDarkness());
	let point = null;
	if (shot.lights && canvas.ready) {
		point = await pickPoint(item.name, shot.radius / 5, "light");
		if (!point) return;
	}
	if ((await useCharge(item)) === false) return;
	const lines = [t("spycraft.fieldGear.flareSignal", { name: actor.name, miles: shot.miles, dc: shot.signalDc })];
	if (!shot.lights) lines.push(t("spycraft.fieldGear.flareDay"));
	await postResult(actor, item.name, lines);
	if (point) await startLight({ scene: canvas.scene, name: item.name, point, feet: shot.radius, rounds: shot.rounds });
}

/* -------------------------------------------- */
/*  Gear in use (M145)                           */
/* -------------------------------------------- */

/** @param {Item} item @returns {boolean} Gear with a rule that holds only while it's in use (a rule marked `drawn`). */
const usedInHand = (item) => item.type === "gear" && (item.system.rules ?? []).some((rule) => rule.drawn);

/**
 * Put gear to use, or away (a parabolic microphone in hand, field glasses set up, p279, p288; M145): a half action in a
 * fight. While it's in use, its rules marked `drawn` hold.
 * @param {Item} item
 */
async function useGear(item) {
	const actor = item.parent;
	if (!actor?.isOwner || !usedInHand(item)) return;
	const inUse = item.system.ready === "drawn";
	await spend(actor, "half");
	await item.update({ "system.ready": inUse ? "stowed" : "drawn" });
	await postResult(actor, item.name, [t(inUse ? "spycraft.fieldGear.putAwayDone" : "spycraft.fieldGear.inUseDone", { name: actor.name, item: item.name })]);
}

/* -------------------------------------------- */
/*  Flashlight (M145)                            */
/* -------------------------------------------- */

/** @param {Item} item @returns {boolean} Whether it's a flashlight (p214). */
const isFlashlight = (item) => kindOf(item) === "flashlight";

/**
 * Leave a flashlight's target dazzled for its round (p214; M145): on the GC's client for a target the user doesn't own.
 * @param {Item} item The flashlight.
 * @param {string} targetUuid
 * @returns {Promise<string[]|null>}
 */
async function dazzle(item, targetUuid) {
	const target = targetUuid ? await fromUuid(targetUuid) : null;
	if (!isFlashlight(item) || !target) return null;
	await addStatus(target, "dazzled", { rounds: FLASHLIGHT.rounds });
	return [t("spycraft.fieldGear.dazzled", { name: target.name, penalty: FLASHLIGHT.vision, rounds: FLASHLIGHT.rounds })];
}

/**
 * Shine a flashlight in the eyes of the character targeted (p214; M145): 1 half action and a ranged attack against
 * their Defense. A hit leaves them dazzled.
 * @param {Item} item
 */
async function shineFlashlight(item) {
	const actor = item.parent;
	if (!actor?.isOwner || !isFlashlight(item)) return;
	const target = targetedActor();
	if (!target?.system.defense || target === actor) return warn("spycraft.fieldGear.shineTarget");
	await spend(actor, FLASHLIGHT.time);
	const roll = await new Roll(`1d20 + ${rangedBonus(actor)}`).evaluate();
	const defense = attackDefense(target.system.defense);
	const hits = flashlightHits({ natural: roll.dice[0]?.total ?? 0, total: roll.total, defense });
	const lines = [t(hits ? "spycraft.fieldGear.shineHit" : "spycraft.fieldGear.shineMiss", { name: actor.name, target: target.name, total: roll.total, defense })];
	if (hits) {
		const result = await askOrRun(QUERY, answer, { action: "dazzle", item: item.uuid, target: target.uuid }, { local: target.isOwner });
		if (result) lines.push(...result);
	}
	await postResult(actor, item.name, lines, [roll]);
}

/* -------------------------------------------- */
/*  Weapons that come apart                      */
/* -------------------------------------------- */

/**
 * Spend a half action assembling a weapon that comes apart, or taking it apart (p317). Outside a fight the whole job
 * is done at once.
 * @param {Item} weapon
 */
async function workAssembly(weapon) {
	const actor = weapon.parent;
	const needed = weapon.system.handling?.assembly ?? 0;
	if (!actor?.isOwner || !needed) return;
	const fighting = await spend(actor, "half");
	const progress = assemblyProgress(needed, fighting ? (weapon.system.assemblySpent ?? 0) + 1 : needed);
	const assembling = Boolean(weapon.system.apart);
	if (progress.done) {
		await weapon.update({ "system.apart": !assembling, "system.assemblySpent": 0 });
		return postResult(actor, weapon.name, [t(assembling ? "spycraft.fieldGear.assembled" : "spycraft.fieldGear.takenApart", { name: actor.name, weapon: weapon.name })]);
	}
	await weapon.update({ "system.assemblySpent": progress.spent });
	return postResult(actor, weapon.name, [t(assembling ? "spycraft.fieldGear.assembling" : "spycraft.fieldGear.takingApart", {
		name: actor.name, weapon: weapon.name, spent: progress.spent, needed
	})]);
}

/* -------------------------------------------- */
/*  Armor under clothes                          */
/* -------------------------------------------- */

/**
 * The worn armor a Notice or Search check could find on a character: hidden under clothes or disguised as clothing
 * (p227), with its DC, 4 higher for the armor types the wearer's Armor Basics or Armor Supremacy names (p174, M78).
 * @param {Actor|null} actor
 * @returns {{name: string, dc: number, disguised: boolean}[]}
 */
export function hiddenArmor(actor) {
	const harder = actor?.system?.featEffects?.armorSpotDc ?? [];
	return (actor?.items ?? []).filter((item) => item.type === "armor" && item.system.worn && spottable(item.system.concealment))
		.map((item) => ({
			name: item.name, dc: armorSpotDc(item.system.concealment.dc, item.system.armorType, harder),
			disguised: item.system.concealment.state === "disguised"
		}));
}

/**
 * A Notice or Search check aimed at someone wearing hidden or disguised armor: the card keeps what's there, for the
 * GC's button (armorSpot), and says nothing the roller doesn't know.
 * @param {Actor} _actor
 * @param {{aimedAt: Actor|null}} context
 */
async function armorSituation(_actor, { aimedAt }) {
	const armor = hiddenArmor(aimedAt);
	if (!armor.length) return null;
	return { state: { armorSpot: { target: aimedAt.uuid, targetName: aimedAt.name, armor, done: false } } };
}

/**
 * The GC's button: which of the armor the check's result spots (p227), told to the GC alone.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function spotArmor(message, state) {
	if (!(await recordCheckChange(message, { type: "armorSpot" }))) return;
	const result = cardOutcome(state).result;
	const roller = fromUuidSync(state.actor);
	const spot = state.armorSpot;
	const lines = spot.armor.map((entry) => t(result >= entry.dc
		? entry.disguised ? "spycraft.fieldGear.recognized" : "spycraft.fieldGear.spotted"
		: "spycraft.fieldGear.missed", { name: roller?.name ?? "", target: spot.targetName, armor: entry.name, dc: entry.dc, result }));
	await postResult(roller ?? null, t("spycraft.fieldGear.spotTitle", { target: spot.targetName }), lines, [], { mode: "gm" });
}

/* -------------------------------------------- */
/*  The gear sheet                               */
/* -------------------------------------------- */

/**
 * The gear sheet's field gear section.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function fieldPlay(item, { editable, button }) {
	const lines = [];
	const buttons = [];
	const medical = medicalKind(kindOf(item));
	if (medical) {
		lines.push(t("spycraft.fieldGear.medicalLine", { count: item.system.quantity ?? 0 }));
		if (editable && item.system.quantity > 0) buttons.push(button("applyMedical", "spycraft.fieldGear.apply", "fa-solid fa-syringe"));
	}
	if (isAcid(item)) {
		const acid = acidApplication(item.system.powerValue ?? 0);
		if (acid) lines.push(t("spycraft.fieldGear.acidLine", acid));
		if (editable && acid) buttons.push(button("applyAcid", "spycraft.fieldGear.applyAcid", "fa-solid fa-flask"));
	}
	if (isGrappleGun(item)) {
		const anchored = Boolean(item.getFlag(SYSTEM_ID, ANCHORED_FLAG));
		lines.push(anchored ? t("spycraft.fieldGear.anchoredLine", GRAPPLE_GUN) : t("spycraft.fieldGear.grappleLine", { dc: GRAPPLE_GUN.dc }));
		if (editable) buttons.push(button("fireGrapple", "spycraft.fieldGear.fireGrapple", "fa-solid fa-anchor"));
		if (editable && anchored) buttons.push(button("reelGrapple", "spycraft.fieldGear.reel", "fa-solid fa-rotate-left", { data: { actions: reelActions(kindOf(item)) } }));
		if (editable && anchored && kindOf(item) === "grappleWinch") buttons.push(button("runWinch", "spycraft.fieldGear.runWinch", "fa-solid fa-gears"));
	}
	if (isFlareGun(item)) {
		lines.push(t("spycraft.fieldGear.flareLine", { side: FLARE.side, miles: FLARE.signalMiles, day: FLARE.signalDc.day, night: FLARE.signalDc.night }));
		if (editable) buttons.push(button("fireFlare", "spycraft.fieldGear.fireFlare", "fa-solid fa-fire-flame-curved"));
	}
	// Gear whose rule holds only while it's in use: a parabolic microphone in hand, field glasses on their tripod (p279,
	// p288; M145).
	if (usedInHand(item)) {
		const inUse = item.system.ready === "drawn";
		lines.push(t(inUse ? "spycraft.fieldGear.inUseLine" : "spycraft.fieldGear.putAwayLine"));
		if (editable) buttons.push(button("useGear", inUse ? "spycraft.fieldGear.putAway" : "spycraft.fieldGear.use", inUse ? "fa-solid fa-box" : "fa-solid fa-hand"));
	}
	if (isFlashlight(item)) {
		lines.push(t("spycraft.fieldGear.flashlightLine", { penalty: FLASHLIGHT.vision, rounds: FLASHLIGHT.rounds }));
		if (editable) buttons.push(button("shineFlashlight", "spycraft.fieldGear.shine", "fa-solid fa-lightbulb"));
	}
	if (item.type === "weapon" && item.system.handling?.assembly) {
		const needed = item.system.handling.assembly;
		lines.push(t(item.system.apart ? "spycraft.fieldGear.apartLine" : "spycraft.fieldGear.assembledLine", { needed }));
		if (item.system.assemblySpent) lines.push(t("spycraft.fieldGear.progressLine", { spent: item.system.assemblySpent, needed }));
		if (editable) buttons.push(button("workAssembly", item.system.apart ? "spycraft.fieldGear.assemble" : "spycraft.fieldGear.takeApart", "fa-solid fa-screwdriver-wrench"));
	}
	if (item.type === "armor" && item.system.worn && item.system.concealment) {
		const concealment = item.system.concealment;
		if (concealment.state !== "none") lines.push(t(`spycraft.fieldGear.concealment.${concealment.state}`, { dc: concealment.dc ?? "" }));
	}
	return lines.length || buttons.length ? { lines, buttons } : null;
}

/** Called during init. */
export function registerFieldGear() {
	CONFIG.queries[QUERY] = answer;
	registerGearPlay("fieldGear", {
		order: 80, context: fieldPlay,
		actions: { applyMedical, applyAcid, fireGrapple, reelGrapple, runWinch, fireFlare, shineFlashlight, useGear, workAssembly }
	});
	for (const key of ["notice.awareness", "search.perception"]) registerCheckSituation(key, armorSituation, { everyRoll: true, quick: true });
	registerCardAction("armorSpot", {
		icon: "fa-solid fa-shirt",
		label: (state) => t("spycraft.fieldGear.spotButton", { target: state.armorSpot?.targetName ?? "" }),
		run: spotArmor
	});
}
