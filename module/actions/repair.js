import { ownersAndGms, postNote } from "../chat/cards.js";
import { cardState, registerCardControls, registerErrorActivators } from "../chat/check-card.js";
import { checkTitle, money, t } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { breakingPoint, damageSaveDc } from "../rules/damage.js";
import { ARMOR_SAVES } from "../rules/gear.js";
import { unbreakableItem } from "../rules/gear-feats.js";
import {
	SPOT_CHECKS,
	MODIFY_MAX_ERROR,
	SPOT_REACH,
	chemistryItem,
	complexityOf,
	disableOutcome,
	itemSkills,
	modifyCharge,
	modifyComplexity,
	modifyOutcome,
	optimizeDc,
	optimizeOutcome,
	optimizeSaveDc,
	VEHICLE_POWER_RATINGS,
	optimizedBoost,
	optimizedRating,
	optimizedSaveDue,
	repairOutcome,
	repairable,
	sabotageOutcome,
	tamperTell,
	vehicleRepairable
} from "../rules/repair.js";
import { harmOf } from "../rules/vehicle-damage.js";
import { movementOf } from "../rules/vehicles.js";
import { printedDollars, vehicleUpgradeTerms } from "../rules/vehicle-upgrades.js";
import { LIMITED_SOURCES } from "../rules/gear.js";
import { fitHost, hostFits, installTime, locationsOverfilled } from "../rules/gear-fit.js";
import { PERIOD_HOOK } from "../settings.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { chooseItem, chooseOption, registerCheckSituation } from "./check.js";
import { postResult, refuse, registerResult, sceneEpoch } from "./check-results.js";
import { actorToken, actorsInPlay, distanceBetween, rederiveActors } from "./scene.js";
import { currentThreatLevel } from "./threat-level.js";
import { vehicleAboard } from "./vehicle-qualities.js";
import { weaponFocusDc } from "./workshop.js";
import { graspTouch } from "./item-defense.js";
import { spycraftDialog } from "../dialogs.js";
import { recordCash } from "./cash.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Repair and Sabotage checks aimed at items (module/rules/repair.js, p129–130,
 * p143, p226). Each asks which item it's for, among the roller's and a targeted
 * character's: Electronics for electronic gear, Mechanics for weapons, armor and
 * vehicles. A Repair check's DC and error range are the item's Complexity, and
 * its card's Apply fixes it, or on an error or critical failure harms it.
 * Sabotage is secret and has no DC: the GC's Apply makes the item save against
 * the result and records what took. Sabotage taken widens the error range of
 * what's made with the item, until someone spots it with a Notice/Awareness or
 * Search/Perception check at the Sabotage result and reverses it with Repair.
 *
 * Each check or attack made with an item (M141): an optimized one makes its Damage save (p122, p129, p142), and a
 * Sabotage error's tell shows the next opponent who uses it (p130, p143). A critical failure of Sabotage or Disable
 * whispers the roller that it seems to have worked (p128, p130, p141, p143).
 */

/**
 * An item's Damage save bonus: its own, or armor's by type (p286), with what its owner's feats add (Mother Hen's +4 to a
 * Possession, p199; the item's derived `owned.saveBonus`).
 * @param {Item} item
 * @returns {number}
 */
export const saveBonusOf = (item) => (item.system.save ?? ARMOR_SAVES[item.system.armorType] ?? 0)
	+ (Number(item.system.owned?.saveBonus) || 0);

/**
 * The items a check may work on: the roller's own, and a targeted character's.
 * @param {Actor} actor
 * @param {Actor|null} aimedAt
 * @param {string} skill
 * @param {(item: Item) => boolean} wanted
 * @returns {Item[]}
 */
function itemsFor(actor, aimedAt, skill, wanted) {
	const owners = [actor, ...(aimedAt && aimedAt !== actor ? [aimedAt] : [])];
	return owners.flatMap((owner) => owner.items.filter((item) => itemSkills(item).includes(skill) && wanted(item)));
}

/**
 * The vehicles a check may work on: one targeted, and the one the roller is aboard.
 * @param {Actor} actor
 * @param {Actor|null} aimedAt
 * @param {(vehicle: Actor) => boolean} wanted
 * @returns {Actor[]}
 */
function vehiclesFor(actor, aimedAt, wanted) {
	const found = [aimedAt, vehicleAboard(actor)?.vehicle].filter((vehicle) => vehicle?.type === "vehicle" && wanted(vehicle));
	return [...new Map(found.map((vehicle) => [vehicle.uuid, vehicle])).values()];
}

/**
 * The vehicles a Mechanics/Repair check may mend (p143; F-216): a broken or harmed vehicle targeted, and the one the
 * roller is aboard, as Vehicle Familiarity's and Driven's repairs are for (p52–53). A vehicle is an actor, so its own
 * Repair check is made at its Complexity, as an item's is.
 * @param {Actor} actor
 * @param {Actor|null} aimedAt
 * @returns {Actor[]}
 */
const repairableVehicles = (actor, aimedAt) => vehiclesFor(actor, aimedAt, ({ system }) => vehicleRepairable({
	state: system.state, harm: system.harm, criticalsTaken: system.criticalsTaken ?? 0, repairBarred: Boolean(system.repairBarred)
}));

/**
 * A skill's name for a picker's title: Science (Chemistry) works on acids and explosives (p151) as "chemistry".
 * @param {string} skill
 * @returns {string}
 */
const skillName = (skill) => (skill === "chemistry" ? checkTitle("science", "chemistry") : t(`spycraft.skills.${skill}`));

/**
 * Ask which item a check works on, or take the only one.
 * @param {string} title
 * @param {Item[]} items
 * @param {Actor} actor The roller, whose own items are named plainly.
 * @returns {Promise<Item|null>}
 */
const pickItem = (title, items, actor) => chooseItem({ title, label: t("spycraft.repair.item"), items, actor });

/**
 * A check aimed at one item: refused when none qualifies, otherwise the chosen item's situation.
 * @param {object} input
 * @param {string} input.skill
 * @param {(actor: Actor, aimedAt: Actor|null) => Item[]} input.items The items it may work on.
 * @param {string} input.nothing  The warning when there's none.
 * @param {string} input.title    The picker's title.
 * @param {(item: Item, actor: Actor) => object} input.situation
 * @param {boolean} [input.grasp=false] The check has the Grasp tag: another's item needs a touch attack first (p103).
 */
function itemSituation({ skill, items, nothing, title, situation, grasp = false }) {
	return async (actor, { aimedAt = null } = {}) => {
		const choices = items(actor, aimedAt);
		if (!choices.length) return refuse(nothing, { name: actor.name });
		const item = await pickItem(t(title, { skill: skillName(skill) }), choices, actor);
		if (!item) return false;
		// Grasp: another's item needs a touch attack first, whose time adds to the check's (p103; M117).
		const touched = grasp && item.parent !== actor;
		if (touched && !(await graspTouch(actor, item))) return false;
		const part = situation(item, actor);
		return touched && part ? { ...part, reason: [part.reason, t("spycraft.itemDefense.touchTime")].filter(Boolean).join(" ") } : part;
	};
}

/**
 * A check against a thing's Complexity at the mission's Threat Level (p129, p159): its DC, when it sets one, and its
 * error range.
 * @param {string} complexity
 * @returns {{dc?: number, error: number}}
 */
export function complexityParts(complexity) {
	const { dc, error } = complexityOf(complexity, currentThreatLevel());
	return { ...(dc != null ? { dc } : {}), error };
}

/**
 * A situation's DC and reason on a weapon Weapon Focus covers: 10 easier, never under DC 5 (p178; M84). Table 2.8's
 * time and money still go by the item's Complexity (p103–104), so the DC it had stays as `investmentDc`.
 * @param {Actor} actor
 * @param {Item} item
 * @param {{dc?: number}} parts The situation's DC, if it sets one.
 * @param {string} reason
 * @returns {{dc?: number, investmentDc?: number, reason: string}}
 */
function focusedParts(actor, item, parts, reason) {
	const focus = weaponFocusDc(actor, item, parts.dc ?? null);
	if (!focus.focused) return { ...(parts.dc != null ? { dc: parts.dc } : {}), reason };
	return { dc: focus.dc, investmentDc: parts.dc, reason: `${reason} ${t("spycraft.workshop.weaponFocus", { dc: focus.dc })}` };
}

/**
 * The Complexity DC a check's time is read at (Table 2.8, p104) when the check sets no DC of its own: Disable and
 * Sabotage (p128–130, p141–143; M84).
 * @param {Item} item
 * @returns {{timeDc?: number}}
 */
function timeParts(item) {
	const { dc } = complexityParts(item.system.complexity);
	return dc != null ? { timeDc: dc } : {};
}

/**
 * The Complexity DC Table 2.8 reads a check's time and money at when the check's DC is set some other way: Optimize's,
 * by the item's Power Rating (p124, p129, p142; M140).
 * @param {Item} item
 * @returns {{investmentDc?: number}}
 */
function investmentParts(item) {
	const { dc } = complexityParts(item.system.complexity);
	return dc != null ? { investmentDc: dc } : {};
}

/**
 * A Repair check (p129, p143): a broken item, or one whose sabotage was spotted,
 * at its Complexity's DC and error range; a weapon Weapon Focus covers, 10 easier (p178).
 * @param {"electronics"|"mechanics"} skill
 */
function repairSituation(skill) {
	return itemSituation({
		skill, nothing: "spycraft.repair.nothing", title: "spycraft.repair.title",
		items: (actor, aimedAt) => [
			...itemsFor(actor, aimedAt, skill, (item) => repairable({
				condition: item.system.condition, sabotage: item.system.sabotage, repairBarred: item.system.repairBarred, fault: item.system.fault,
				// A weapon a critical hit cost its ornament (p304; M121).
				scarred: Boolean(item.system.lostQualities?.length)
			})),
			...(skill === "mechanics" ? repairableVehicles(actor, aimedAt) : [])
		],
		situation: (item, actor) => {
			const parts = complexityParts(item.system.complexity);
			return {
				...parts,
				...focusedParts(actor, item, parts, t("spycraft.repair.reason", { item: item.name, complexity: item.system.complexity || "—" })),
				state: { apply: { kind: "repair", by: item.isOwner ? "owner" : "gm", item: item.uuid } }
			};
		}
	});
}

/**
 * Sabotage (p130, p143): any item of the skill's kind not already sabotaged,
 * at its Complexity's error range. There's no DC; the result is the damage it
 * saves against, which the GC's Apply rolls. Chemistry's check has no Grasp tag (p151), so it needs no touch first.
 * @param {"electronics"|"mechanics"|"chemistry"} skill
 */
function sabotageSituation(skill) {
	return itemSituation({
		skill, nothing: "spycraft.repair.nothingToSabotage", title: "spycraft.repair.sabotageTitle", grasp: skill !== "chemistry",
		items: (actor, aimedAt) => itemsFor(actor, aimedAt, skill, (item) => item.system.condition !== "destroyed" && !item.system.sabotage),
		situation: (item, actor) => ({
			error: complexityParts(item.system.complexity).error,
			...timeParts(item),
			reason: t("spycraft.repair.sabotageReason", { item: item.name }),
			state: { apply: { kind: "sabotage", by: "gm", noDc: true, item: item.uuid, saboteur: actor.uuid } }
		})
	});
}

/**
 * Roll an item's Damage save against a DC.
 * @param {Item} item
 * @param {number} dc
 * @returns {Promise<{roll: Roll, total: number, failed: boolean}>}
 */
export async function itemSave(item, dc) {
	const roll = await new Roll(`1d20 + ${saveBonusOf(item)}`).evaluate();
	return { roll, total: roll.total, failed: roll.total < dc };
}

/**
 * The failed Damage saves that break an item, or destroy it (p226).
 * @param {Item} item
 * @param {"broken"|"destroyed"} condition
 * @returns {number}
 */
const failuresFor = (item, condition) => breakingPoint(item.system.sizeCategory || "M") * (condition === "destroyed" ? 2 : 1);

/**
 * The update that leaves an item broken until repaired, if it isn't already worse (p226).
 * @param {Item} item
 * @returns {object}
 */
export const brokenUpdate = (item) => ({ "system.failedSaves": Math.max(item.system.failedSaves ?? 0, failuresFor(item, "broken")) });

/**
 * The update that destroys an item (p226).
 * @param {Item} item
 * @returns {object}
 */
export const destroyedUpdate = (item) => ({ "system.failedSaves": failuresFor(item, "destroyed") });

/**
 * The update for one more failed Damage save: broken or destroyed at its Size's count (p226).
 * @param {Item} item
 * @returns {object}
 */
export const failedSaveUpdate = (item) => ({ "system.failedSaves": (item.system.failedSaves ?? 0) + 1 });

/**
 * A Repair card's Apply (p129, p143): success fixes the item and reverses any
 * sabotage spotted on it, and a computer gets back the Power Rating past
 * viruses took, though one still infecting it keeps it broken until a
 * Computers check removes it (p278–279); an error makes it save; a critical failure bars its repair, or with 3
 * action dice destroys it.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applyRepair(_message, state, tier) {
	const item = await fromUuid(state.apply.item);
	if (!item) return;
	const outcome = repairOutcome(tier, { caliber: item.system.caliber, errorDice: state.errorDice ?? 0 });
	const lines = [];
	const rolls = [];
	if (outcome.fixed && item.documentName === "Actor") {
		// A vehicle is whole again: its failed saves, Table 4.72's harm and its critical hits go (p143, p292–293, p296).
		await item.update({ "system.failedSaves": 0, "system.harm": harmOf(), "system.redundantSpent": [], "system.criticalsTaken": 0 });
		lines.push(t("spycraft.repair.fixed", { item: item.name }));
		if (outcome.minimumMinutes) lines.push(t("spycraft.repair.faster", { share: outcome.time === 0.5 ? "½" : "¼", minutes: outcome.minimumMinutes }));
	} else if (outcome.fixed) {
		await item.update({
			"system.failedSaves": 0,
			// A fault from a failed Modify or Optimize goes, and its error range and Power Rating come back (p129, p142).
			"system.fault": null,
			// And a weapon has back the ornament a critical hit cost it (p304; M121).
			...("criticalsTaken" in item.system ? { "system.criticalsTaken": 0 } : {}),
			...(item.type === "gear" ? { "system.powerLost": 0 } : {}),
			...(item.system.sabotage?.spotted ? { "system.sabotage": null } : {})
		});
		lines.push(t(item.system.powerBroken ? "spycraft.repair.stillInfected" : "spycraft.repair.fixed", { item: item.name }));
		if (outcome.minimumMinutes) lines.push(t("spycraft.repair.faster", { share: outcome.time === 0.5 ? "½" : "¼", minutes: outcome.minimumMinutes }));
	} else if (outcome.saveDc != null) {
		const save = await itemSave(item, outcome.saveDc);
		rolls.push(save.roll);
		if (save.failed) await item.update(failedSaveUpdate(item));
		lines.push(t(save.failed ? "spycraft.repair.errorFailed" : "spycraft.repair.errorSaved", { item: item.name, dc: outcome.saveDc, result: save.total }));
	} else if (outcome.barred) {
		// A critical failure can't destroy a Signature Gear item (p199).
		const spared = outcome.destroyed && unbreakableItem(item.name, item.parent?.system?.featEffects, item.system.pick?.source ?? "", item.id);
		const destroyed = outcome.destroyed && !spared;
		await item.update({ "system.repairBarred": true, ...(destroyed ? destroyedUpdate(item) : {}) });
		lines.push(t(destroyed ? "spycraft.repair.destroyed" : "spycraft.repair.barred", { item: item.name }));
		if (spared) lines.push(t("spycraft.repair.spared", { item: item.name }));
	} else {
		lines.push(t("spycraft.repair.notFixed", { item: item.name }));
	}
	await postResult(item.documentName === "Actor" ? item : item.parent, t("spycraft.repair.cardTitle", { item: item.name }), lines, rolls);
}

/**
 * A Sabotage card's Apply, for the GC (p130, p143): the item saves against the
 * result. Saved, nothing takes. Failed by up to 4, the saboteur may leave it
 * broken. Failed by 5 or more, the sabotage takes. An error makes the attempt
 * obvious to whoever uses the item next; a critical failure fails, though the
 * saboteur's own tests say it worked. Reported to the GC alone.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applySabotage(_message, state, tier) {
	const item = await fromUuid(state.apply.item);
	if (!item) return;
	const saboteur = fromUuidSync(state.apply.saboteur ?? "");
	const { result } = cardOutcome(state);
	const lines = [];
	const rolls = [];
	if (tier === "criticalFailure") {
		lines.push(t("spycraft.repair.sabotageCritical", { item: item.name }));
		if (saboteur) await fooledLine(saboteur, item, "sabotage");
	} else if (tier === "error") {
		lines.push(t("spycraft.repair.sabotageError", { item: item.name }));
		// The next opponent who uses it sees what was tried (p130, p143; M141).
		if (tamperTell("sabotage", tier) === "opponent") await item.setFlag(SYSTEM_ID, TAMPER_FLAG, { by: saboteur?.uuid ?? "", name: saboteur?.name ?? "" });
	} else {
		const save = await itemSave(item, damageSaveDc(result));
		rolls.push(save.roll);
		const outcome = sabotageOutcome({ result, save: save.total });
		lines.push(t(`spycraft.repair.sabotage.${outcome.outcome}`, { item: item.name, dc: outcome.dc, save: save.total, by: outcome.failedBy, error: outcome.error }));
		if (outcome.outcome === "sabotaged") {
			await item.update({ "system.sabotage": { by: saboteur?.uuid ?? "", name: saboteur?.name ?? "", result, error: outcome.error, spotted: false } });
			lines.push(t("spycraft.repair.spotDc", { dc: outcome.spotDc }));
		} else if (outcome.outcome === "disable") {
			// The saboteur's choice: the GC asks them (p130).
			const disable = await spycraftDialog.confirm({
				window: { title: t("spycraft.repair.disableTitle") },
				content: `<p>${t("spycraft.repair.disableAsk", { item: item.name, name: saboteur?.name ?? "—" })}</p>`,
				rejectClose: false
			});
			if (disable) {
				await item.update(brokenUpdate(item));
				lines.push(t("spycraft.repair.disabled", { item: item.name }));
			}
		}
		if (tier === "threat" || tier === "criticalSuccess") lines.push(t("spycraft.repair.sabotageFaster", { share: tier === "threat" ? "½" : "¼" }));
	}
	await postResult(item.parent, t("spycraft.repair.sabotageCard", { item: item.name }), lines, rolls, { mode: "gm" });
}

/**
 * Shut a sabotaged item down at the time its saboteur chose (p130): it's broken until repaired. The GC's, from the item.
 * @param {Item} item
 */
export async function shutDownSabotaged(item) {
	if (!game.user.isGM || !item.system.sabotage) return;
	await item.update(brokenUpdate(item));
	await postResult(item.parent, t("spycraft.repair.sabotageCard", { item: item.name }), [t("spycraft.repair.shutDown", { item: item.name })], [], { mode: "gm" });
}

/**
 * A Notice/Awareness or Search/Perception check at the Sabotage result spots
 * sabotage on the roller's own gear, or on that of anyone within 30 ft. (p130,
 * p143). Active GC's client.
 * @param {ChatMessage} message
 */
async function spotSabotage(message) {
	if (game.user !== game.users.activeGM) return;
	const state = cardState(message);
	if (!state?.skill || state.attack || state.save || !SPOT_CHECKS.some(({ skill, check }) => state.skill === skill && state.check === check)) return;
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor) return;
	let result;
	try {
		result = cardOutcome(state).result;
	} catch {
		return;
	}
	const token = actorToken(actor)?.object ?? null;
	const near = (other) => other === actor || (token && actorToken(other)?.object && (distanceBetween(token, actorToken(other).object) ?? Infinity) <= SPOT_REACH);
	const owners = new Set([actor, ...(canvas.ready ? canvas.tokens.placeables.map((placed) => placed.actor).filter(Boolean) : [])]);
	for (const owner of owners) {
		if (!near(owner)) continue;
		for (const item of owner.items) {
			const sabotage = item.system?.sabotage;
			if (!sabotage || sabotage.spotted || result < sabotage.result) continue;
			await item.update({ "system.sabotage": { ...sabotage, spotted: true } });
			await postNote(actor, t("spycraft.repair.spotted", { name: actor.name, item: item.name }));
		}
	}
}

/* -------------------------------------------- */
/*  Disable, Modify and Optimize                 */
/* -------------------------------------------- */

/**
 * Disable (p128, p141): any item of the skill's kind still working. Like Sabotage it's secret and has no DC; the GC's
 * Apply makes the item save against the result.
 * @param {"electronics"|"mechanics"} skill
 */
function disableSituation(skill) {
	return itemSituation({
		skill, nothing: "spycraft.repair.nothingToDisable", title: "spycraft.repair.disableCheckTitle", grasp: true,
		items: (actor, aimedAt) => itemsFor(actor, aimedAt, skill, (item) => item.system.condition !== "destroyed" && !item.system.disabled),
		situation: (item) => ({
			error: complexityParts(item.system.complexity).error,
			...timeParts(item),
			reason: t("spycraft.repair.disableReason", { item: item.name }),
			state: { apply: { kind: "disable", by: "gm", noDc: true, item: item.uuid } }
		})
	});
}

/**
 * A Disable card's Apply, for the GC (p128, p141): the item saves against the result, and failing is disabled, though
 * not broken. An error spares it the save; a critical failure can't disable it, though the character's own tests say it
 * did. Reported to the GC alone.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applyDisable(_message, state, tier) {
	const item = await fromUuid(state.apply.item);
	if (!item) return;
	const { result } = cardOutcome(state);
	const rolls = [];
	let save = null;
	if (tier !== "error" && tier !== "criticalFailure") {
		const rolled = await itemSave(item, damageSaveDc(result));
		rolls.push(rolled.roll);
		save = rolled.total;
	}
	const outcome = disableOutcome({ tier, result, save });
	if (outcome.disabled) await item.update({ "system.disabled": true });
	const key = tier === "criticalFailure" ? "disableCritical" : tier === "error" ? "disableError" : outcome.disabled ? "disabledBy" : "disableSaved";
	await postResult(item.parent, t("spycraft.repair.disableCard", { item: item.name }), [t(`spycraft.repair.${key}`, { item: item.name, dc: outcome.dc, save: save ?? "—" })], rolls, { mode: "gm" });
	// A critical failure's own tests say it worked (p128, p141; M141).
	const roller = fromUuidSync(state.actor ?? "");
	if (roller && tamperTell("disable", tier) === "fooled") await fooledLine(roller, item, "disable");
}

/** An item flag: a Sabotage error left plain to the next opponent who uses the item (p130, p143; M141). */
const TAMPER_FLAG = "tamperTell";

/**
 * After a Sabotage or Disable critical failure, the character's own tests say it worked (p128, p130, p141, p143;
 * M141): their owners and the GC are whispered so, as a placed device's Disable is (module/actions/security.js).
 * @param {Actor} actor
 * @param {Item} item
 * @param {"sabotage"|"disable"} kind
 */
async function fooledLine(actor, item, kind) {
	const whisper = ownersAndGms(actor);
	await postNote(actor, t(`spycraft.repair.looksDone.${kind}`, { name: actor.name, item: item.name }), { mode: "gm", whisper });
}

/**
 * The items a check or attack card was made with: the attack's weapon, the check's kit or the item it was made with,
 * and any whose Power Rating fed it (`powerItems`).
 * @param {object} state
 * @param {Actor} roller
 * @returns {Item[]}
 */
function itemsUsed(state, roller) {
	const ids = [state.attack?.weapon?.id, state.kitItem, state.madeWithId, ...(state.powerItems ?? [])].filter(Boolean);
	// `powerItems` may name an item by UUID, one the roller doesn't own: a hacking side's computer (M141).
	const itemOf = (id) => (id.includes(".") ? fromUuidSync(id) : roller.items.get(id));
	// A check made on the item itself (its Repair, Optimize or Sabotage) isn't one made with it.
	return [...new Map([...new Set(ids)].map(itemOf).filter((item) => item?.documentName === "Item").map((item) => [item.uuid, item])).values()]
		.filter((item) => item.uuid !== state.apply?.item);
}

/**
 * Once an optimized item has been used at its boosted Power Rating, its Damage save (p122, p129, p142; M141), on its
 * owner's client. Uses that aren't a check card (a code made with a computer, a defense system deployed) call this.
 * @param {Item|null} item
 * @returns {Promise<boolean|null>} Whether it saved, or null when no save was due.
 */
export async function afterOptimizedUse(item) {
	if (!item?.isOwner || !optimizedSaveDue(item.system?.optimized, sceneEpoch())) return null;
	return optimizedSave(item);
}

/**
 * What a check or attack made with an item sets off, once per card on the active GC's client (M141): an optimized
 * item's Damage save, and a Sabotage error's tell to the opponent who uses the item, which is then spent.
 * @param {ChatMessage} message
 */
async function afterItemUse(message) {
	if (game.user !== game.users.activeGM) return;
	const state = cardState(message);
	if (!state || state.save || (!state.skill && !state.attack)) return;
	const roller = fromUuidSync(state.actor ?? "");
	if (!roller?.items) return;
	for (const item of itemsUsed(state, roller)) {
		const tell = item.getFlag(SYSTEM_ID, TAMPER_FLAG);
		if (tell && tell.by !== roller.uuid) {
			await item.unsetFlag(SYSTEM_ID, TAMPER_FLAG);
			const whisper = ownersAndGms(roller);
			await postNote(roller, t("spycraft.repair.tampered", { name: roller.name, item: item.name }), { whisper });
		}
		await afterOptimizedUse(item);
	}
}

/**
 * Whether an upgrade fits on an item, by what it's for (Tables 4.14, 4.28, 4.60): on a weapon, also what its Available
 * For allows, no explosive or launcher (p317), and a location left for it (Table 4.80).
 * @param {Item} upgrade
 * @param {Item} item
 * @returns {boolean}
 */
function fitsOn(upgrade, item) {
	if (item.type !== upgrade.system.target || item.id === upgrade.id) return false;
	if (item.type !== "weapon") return true;
	const system = item.system;
	// Its Available For, no explosive or launcher but one whose quality names locations (M119), and no rail, optic or
	// underbarrel on a limited upgrades weapon (LUG; F-063): the item sheet's test.
	const { availableFor, detonator, location, includedWith } = upgrade.system;
	if (!hostFits({ type: "upgrade", target: "weapon", availableFor, detonator: Boolean(detonator), location, includedWith }, fitHost(item))) return false;
	const placed = item.parent.items.filter((other) => other.type === "upgrade" && other.system.installedIn === item.id).map((other) => other.system.location);
	const flexibleUnderbarrel = (system.qualityList ?? []).some((quality) => quality.code === "NUL" && /U/i.test(quality.param ?? ""));
	return !locationsOverfilled(system.locations, [...placed, upgrade.system.location], { flexibleUnderbarrel }).length;
}

/**
 * What a vehicle upgrade costs and takes in a vehicle, an agent's vehicle item or a vehicle actor (Table 4.28's notes,
 * p247; M140): its value and time worked out for the vehicle's Size, footprint and street value.
 * @param {Item} upgrade
 * @param {Item|Actor} vehicle
 * @returns {import("../rules/vehicle-upgrades.js").UpgradeTerms}
 */
export function upgradeTerms(upgrade, vehicle) {
	const system = vehicle.system;
	return vehicleUpgradeTerms(
		{ name: upgrade.name, ground: upgrade.system.ground, air: upgrade.system.air, water: upgrade.system.water },
		{
			vehicleType: system.vehicleType, size: system.sizeCategory ?? "", footprint: system.footprint ?? "",
			value: printedDollars(system.streetValue ?? ""), range: system.range ?? ""
		}
	);
}

/**
 * A vehicle upgrade's worked value as a card or sheet says it: "$1,500", "$500 a tire", "15% of the vehicle's street
 * value" when the vehicle has none on record.
 * @param {import("../rules/vehicle-upgrades.js").UpgradeTerms} terms
 * @returns {string}
 */
export function termsValueText(terms) {
	if (terms.value == null) {
		return terms.percent != null ? t("spycraft.vehicleUpgrades.valuePercent", { percent: terms.percent }) : t("spycraft.vehicleUpgrades.valueUnknown");
	}
	if (terms.per === "tire") return t("spycraft.vehicleUpgrades.valueEach", { value: money(terms.value) });
	if (terms.per === "square") return t("spycraft.vehicleUpgrades.valueSquare", { value: money(terms.value) });
	return money(terms.value);
}

/**
 * How long an upgrade takes to install on an item (Tables 4.14, 4.28, 4.60): a vehicle upgrade's for the vehicle's kind,
 * with its "/×N" worked out for the vehicle's Size (p247; M140).
 * @param {Item} upgrade
 * @param {Item} item
 * @returns {string}
 */
const upgradeTime = (upgrade, item) => (item.type === "vehicle" && upgrade.system.target === "vehicle"
	? upgradeTerms(upgrade, item).time || String(upgrade.system.time ?? "").trim()
	: installTime({ target: upgrade.system.target, time: upgrade.system.time }, ""));

/**
 * What an upgrade cost, for a Modify error's or critical failure's money (p129, p142; M140): its street value, a vehicle
 * upgrade's worked out for the vehicle (Table 4.28), whether it was bought or came as a gear pick (Q5: the page charges
 * half "the cost of the upgrade", which a pick has too). Null for a price per tire, or none on record.
 * @param {Item} upgrade
 * @param {Item} item
 * @returns {number|null}
 */
function upgradePrice(upgrade, item) {
	if (upgrade.system.target === "vehicle" && item.type === "vehicle") {
		const terms = upgradeTerms(upgrade, item);
		return terms.per === "tire" ? null : terms.value;
	}
	return Number.isFinite(upgrade.system.price) ? upgrade.system.price : null;
}

/**
 * An upgrade's Complexity; for a vehicle upgrade, the one for the vehicle's kind (Table 4.28).
 * @param {Item} upgrade
 * @param {Item} item
 * @returns {string}
 */
function upgradeComplexity(upgrade, item) {
	if (upgrade.system.target !== "vehicle") return upgrade.system.complexity;
	return upgrade.system[movementOf(item.system.vehicleType)]?.complexity || upgrade.system.complexity;
}

/**
 * Modify (p129, p142): attach one of the roller's upgrades not yet installed to one of their items it fits, at the
 * higher of the two Complexities' DCs and error ranges. Electronics and Mechanics may each work on either kind, since
 * a character mixing the two uses the better skill. Acids and explosives are Science (Chemistry)'s alone (p139, p151).
 * @param {"electronics"|"mechanics"|"chemistry"} skill
 */
function modifySituation(skill) {
	return async (actor, context) => {
		// A modular weapon's rebuild brings its own DC and reason (module/actions/modular.js; F-063).
		if (context?.cardExtra?.reconfigure) return null;
		const waiting = actor.items.filter((item) => item.type === "upgrade" && !item.system.installedIn && !item.system.slot && item.system.condition === "intact");
		// One whose materials a critical failure destroyed waits until they're paid for again (p129, p142; M140).
		const upgrades = waiting.filter((item) => item.system.materialsLost == null);
		const chemistry = skill === "chemistry";
		const pairs = upgrades.flatMap((upgrade) => actor.items.filter((item) => chemistryItem(item) === chemistry && fitsOn(upgrade, item))
			.map((item) => ({ upgrade, item })));
		const lost = waiting.find((item) => item.system.materialsLost != null);
		if (!pairs.length && lost) return refuse("spycraft.repair.materialsBarred", { upgrade: lost.name });
		if (!pairs.length) return refuse("spycraft.repair.nothingToModify", { name: actor.name });
		const value = pairs.length === 1 ? "0" : await chooseOption({
			title: t("spycraft.repair.modifyTitle", { skill: skillName(skill) }), label: t("spycraft.repair.upgrade"),
			options: pairs.map(({ upgrade, item }, index) => ({ value: String(index), label: t("spycraft.repair.upgradeOn", { upgrade: upgrade.name, item: item.name }) }))
		});
		if (value == null) return false;
		const { upgrade, item } = pairs[Number(value)];
		const level = currentThreatLevel();
		const complexity = modifyComplexity(complexityOf(item.system.complexity, level), complexityOf(upgradeComplexity(upgrade, item), level));
		// A vehicle upgrade's worked value, and a factory upgrade in a vehicle that wasn't requested (Table 4.28, p247; M140).
		const vehicle = upgrade.system.target === "vehicle" && item.type === "vehicle";
		const extras = vehicle ? [
			t("spycraft.repair.modifyPrice", { value: termsValueText(upgradeTerms(upgrade, item)) }),
			...(/factory/i.test(upgrade.name) && item.system.pick?.source && !LIMITED_SOURCES.includes(item.system.pick.source)
				? [t("spycraft.vehicleUpgrades.misfit.factory")] : [])
		] : [];
		const time = upgradeTime(upgrade, item);
		const named = time ? t("spycraft.repair.modifyReasonTime", { upgrade: upgrade.name, item: item.name, time })
			: t("spycraft.repair.modifyReason", { upgrade: upgrade.name, item: item.name });
		// Weapon Focus makes a weapon's Modify check 10 easier, never under DC 5 (p178; M84).
		return {
			...focusedParts(actor, item, complexity.dc != null ? { dc: complexity.dc } : {}, [named, ...extras].join(" ")),
			error: complexity.error,
			state: { apply: { kind: "modify", by: "owner", item: item.uuid, upgrade: upgrade.uuid } }
		};
	};
}

/**
 * Before a Modify critical failure is applied, the GC says which it is (p129, p142; M140): the materials destroyed, to be
 * paid for again in full, or, for the action dice spent on it, the item faulty, its error range worse until repaired.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 * @returns {Promise<{choice?: string}|null>}
 */
async function askModify(_message, state, tier) {
	const dice = state.errorDice ?? 0;
	if (tier !== "criticalFailure" || !dice) return {};
	if (!game.user.isGM) {
		refuse("spycraft.repair.modifyCriticalGc");
		return null;
	}
	const choice = await chooseOption({
		title: t("spycraft.repair.modifyCriticalTitle"), label: t("spycraft.repair.modifyCriticalLabel"),
		options: [
			{ value: "lost", label: t("spycraft.repair.modifyCriticalLost") },
			{ value: "fault", label: t("spycraft.repair.modifyCriticalFault", { error: Math.min(MODIFY_MAX_ERROR, dice) }) }
		]
	});
	return choice ? { choice } : null;
}

/**
 * A Modify card's Apply (p129, p142): success installs the upgrade; an error or critical failure costs materials; the
 * GC's dice on the critical failure may leave the item faulty instead, its error range worse until repaired.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 * @param {{choice?: string}} [answers] The GC's pick for a critical failure (askModify).
 */
async function applyModify(_message, state, tier, { choice } = {}) {
	const [item, upgrade] = await Promise.all([fromUuid(state.apply.item), fromUuid(state.apply.upgrade)]);
	if (!item || !upgrade) return;
	const outcome = modifyOutcome(tier, { errorDice: choice === "lost" ? 0 : state.errorDice ?? 0 });
	const lines = [];
	if (outcome.installed) {
		await upgrade.update({ "system.installedIn": item.id });
		lines.push(t("spycraft.repair.installed", { upgrade: upgrade.name, item: item.name }));
		// The table's install time (Tables 4.14, 4.28, 4.60), and a better result's share of it.
		const time = upgradeTime(upgrade, item);
		if (time) lines.push(t("spycraft.repair.installTime", { time }));
		if (outcome.time < 1) lines.push(t("spycraft.repair.sabotageFaster", { share: outcome.time === 0.5 ? "½" : "¼" }));
	} else if (outcome.fault) {
		await item.update({ "system.fault": { ...(item.system.fault ?? {}), error: Math.max(item.system.fault?.error ?? 0, outcome.fault) } });
		lines.push(t("spycraft.repair.modifyFault", { item: item.name, error: outcome.fault }));
	} else if (outcome.cost) {
		lines.push(t(outcome.cost === 1 ? "spycraft.repair.modifyLost" : "spycraft.repair.modifyHalf", { upgrade: upgrade.name }));
		// The money (p129, p142; M140): half the cost paid at once to go on; all of it owed before a retry.
		const charge = modifyCharge(upgradePrice(upgrade, item), outcome.cost);
		if (outcome.cost === 1) {
			await upgrade.update({ "system.materialsLost": charge ?? 0 });
			if (charge) lines.push(t("spycraft.repair.materialsOwed", { cost: money(charge), upgrade: upgrade.name }));
		} else if (charge) {
			const paid = await recordCash(item.parent, -charge, t("spycraft.repair.modifyLedger", { upgrade: upgrade.name }));
			lines.push(t(paid ? "spycraft.repair.modifyPaid" : "spycraft.repair.modifyOwed", { cost: money(charge) }));
		}
		if (!charge) lines.push(t("spycraft.repair.modifyNoPrice", { upgrade: upgrade.name }));
	} else {
		lines.push(t("spycraft.repair.notInstalled", { upgrade: upgrade.name }));
	}
	await postResult(item.parent, t("spycraft.repair.modifyCard", { item: item.name }), lines);
}

/**
 * Optimize (p122, p129, p142): one of the roller's items of the skill's kind with a Power Rating, or for Computers one
 * of their computers, at DC 15 + its printed Power Rating × 5 (× 3 for a computer). Electronics leaves computers to
 * the Computers check.
 * @param {"electronics"|"mechanics"|"computers"} skill
 */
function optimizeSituation(skill) {
	const forItems = optimizeItemSituation(skill);
	// A vehicle is a mechanical item too, and the one with two Power Ratings (p142).
	if (skill !== "mechanics") return forItems;
	return async (actor, context = {}) => {
		const vehicles = optimizableVehicles(actor, context.aimedAt ?? null);
		if (!vehicles.length) return forItems(actor, context);
		const items = optimizableItems(actor, skill);
		// Each of a vehicle's Power Ratings is a choice of its own: only one may be optimized at any time (p142).
		const choice = await chooseOption({
			title: t("spycraft.repair.optimizeTitle", { skill: skillName(skill) }), label: t("spycraft.repair.optimizeWhat"),
			hint: t("spycraft.repair.optimizeVehicleHint"),
			options: [
				...vehicles.flatMap((vehicle) => VEHICLE_POWER_RATINGS.map((rating) => ({
					value: `${vehicle.uuid}|${rating}`,
					label: t("spycraft.repair.optimizeVehicleRating", {
						vehicle: vehicle.name, rating: t(`spycraft.repair.vehicleRatings.${rating}`), power: optimizeSubject(vehicle, rating).original
					})
				}))),
				...(items.length ? [{ value: "item", label: t("spycraft.repair.optimizeAnItem") }] : [])
			]
		});
		if (!choice) return false;
		if (choice === "item") return forItems(actor, context);
		const [uuid, rating] = choice.split("|");
		const vehicle = vehicles.find((entry) => entry.uuid === uuid);
		if (!vehicle || !VEHICLE_POWER_RATINGS.includes(rating)) return false;
		return optimizeCheck(vehicle, { rating });
	};
}

/**
 * An Optimize check on an item, or on one of a vehicle's ratings. Its DC is the Power Rating's, but its time and money
 * go by the item's Complexity (Table 2.8; p124, p129, p142). The GC applies one on a vehicle the roller doesn't own.
 * @param {Item|Actor} item
 * @param {object} [options]
 * @param {string} [options.rating] A vehicle's rating (VEHICLE_POWER_RATINGS).
 * @param {boolean} [options.computer=false]
 * @returns {object} The check's situation.
 */
function optimizeCheck(item, { rating, computer = false } = {}) {
	const { name, original, mark } = optimizeSubject(item, rating);
	return {
		dc: optimizeDc(original, { computer }),
		...investmentParts(item),
		reason: t("spycraft.repair.optimizeReason", { item: name, power: original }),
		state: { apply: { kind: "optimize", by: item.isOwner ? "owner" : "gm", item: item.uuid, ...mark } }
	};
}

/**
 * The roller's items an Optimize check may boost (p122, p129, p142): intact, with a Power Rating, of the skill's kind.
 * Each holds one Power Rating, so the rule that only one of an item's ratings is optimized at a time never binds here.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {Item[]}
 */
const optimizableItems = (actor, skill) => actor.items.filter((item) => item.system.basePower != null && item.system.condition === "intact"
	&& (skill === "computers" ? item.system.computer : !item.system.computer && itemSkills(item).includes(skill)));

/**
 * The vehicles a Mechanics/Optimize check may boost (p142): one targeted, and the one the roller is aboard, while it's
 * whole. A mount is an animal, with nothing to tune.
 * @param {Actor} actor
 * @param {Actor|null} aimedAt
 * @returns {Actor[]}
 */
const optimizableVehicles = (actor, aimedAt) => vehiclesFor(actor, aimedAt, ({ system }) => system.vehicleType !== "mount" && system.state === "intact");

/**
 * The Power Rating an Optimize check works on (p122, p129, p142), an item's own or the one of a vehicle's two it names:
 * - `name`: what it's called, a vehicle's with its rating, such as "Sedan (Turning Rating)";
 * - `original`: the printed rating, which the check's DC and the Damage saves read;
 * - `mark`: what the check's card and the boost keep, a vehicle's rating;
 * - `current`: the rating as it stands;
 * - `loss`: the update that takes some of it away until repaired. A vehicle's is harm, as Table 4.72's is (p292).
 * @param {Item|Actor} item
 * @param {string|null} [rating] A vehicle's rating (VEHICLE_POWER_RATINGS); an item has only one.
 * @returns {{name: string, original: number, mark: object, current: () => number, loss: (lost: number) => object}}
 */
function optimizeSubject(item, rating) {
	const { system } = item;
	if (item.documentName === "Actor") {
		return {
			name: `${item.name} (${t(`spycraft.repair.vehicleRatings.${rating}`)})`,
			original: system.printed?.[rating] ?? 0,
			mark: { rating },
			current: () => item.system[rating] ?? 0,
			loss: (lost) => ({ [`system.harm.${rating}`]: (item.system.harm?.[rating] ?? 0) + lost })
		};
	}
	return {
		name: item.name,
		original: system.basePower ?? 0,
		mark: {},
		current: () => item.system.powerValue ?? 0,
		loss: (lost) => ({ "system.fault": { ...(item.system.fault ?? {}), power: (item.system.fault?.power ?? 0) + lost } })
	};
}

/** optimizeSituation for the roller's own items. */
function optimizeItemSituation(skill) {
	const computer = skill === "computers";
	return itemSituation({
		skill, nothing: computer ? "spycraft.repair.noComputer" : "spycraft.repair.nothingToOptimize", title: "spycraft.repair.optimizeTitle",
		items: (actor) => optimizableItems(actor, skill),
		situation: (item) => optimizeCheck(item, { computer })
	});
}

/**
 * Make an optimized item's Damage save: after a check that used the boost, or at once on an Optimize error (p122,
 * p129, p142). DC 15 + its printed Power Rating × 3; a failure counts against it as damage does. Once it has saved
 * with the benefit that spares it further saves, it makes no more this scene.
 * @param {Item|Actor} item The item, or a vehicle.
 * @param {string|null} [rating] A vehicle's rating the save is for, where no boost names it: an Optimize error's (p142).
 * @returns {Promise<boolean>} Whether it saved.
 */
export async function optimizedSave(item, rating) {
	if (!item?.isOwner) return false;
	const optimized = item.system.optimized;
	const dc = optimizeSaveDc(optimizeSubject(item, optimized?.rating ?? rating).original);
	const save = await itemSave(item, dc);
	await item.update({
		...(save.failed ? { "system.failedSaves": (item.system.failedSaves ?? 0) + 1 } : {}),
		...(!save.failed && optimized?.noSaves ? { "system.optimized": { ...optimized, saved: true } } : {})
	});
	await postResult(item.parent ?? item, t("spycraft.repair.optimizeCard", { item: item.name }),
		[t(save.failed ? "spycraft.repair.errorFailed" : "spycraft.repair.errorSaved", { item: item.name, dc, result: save.total })], [save.roll]);
	return !save.failed;
}

/**
 * An optimized vehicle's buttons on its Optimize card, while the boost stands (p142): its Damage save after a check
 * that used the boosted rating, which is the table's to call, and setting it back to standard. A gear item has these
 * on its sheet (itemFacts).
 * @param {ChatMessage} _message
 * @param {object} state
 * @returns {object[]}
 */
function optimizedVehicleControls(_message, state) {
	if (state?.apply?.kind !== "optimize" || !state.apply.rating) return [];
	const vehicle = fromUuidSync(state.apply.item ?? "");
	const optimized = vehicle?.system?.optimized;
	if (!vehicle?.isOwner || vehicle.documentName !== "Actor" || optimizedRating(optimized, sceneEpoch()) !== state.apply.rating) return [];
	return [
		...(optimizedSaveDue(optimized, sceneEpoch())
			? [{ action: "optimizedSave", icon: "fa-solid fa-dice-d20", label: t("spycraft.repair.saveAfterUse"), run: () => optimizedSave(vehicle) }] : []),
		{ action: "optimizedRestore", icon: "fa-solid fa-rotate-left", label: t("spycraft.repair.restore"), run: () => vehicle.update({ "system.optimized": null }) }
	];
}

/** A single benefit's choice for an Optimize success: another +1, or no saves after the first (p129). */
async function askOptimize(_message, state, tier) {
	const item = fromUuidSync(state.apply.item);
	if (!item || optimizeOutcome(tier, { result: cardOutcome(state).result, dc: state.dc ?? 0 }).benefits !== 1) return { choice: null };
	const choice = await chooseOption({
		title: t("spycraft.repair.optimizeCard", { item: item.name }), label: t("spycraft.repair.benefit"),
		options: [{ value: "extra", label: t("spycraft.repair.benefitExtra") }, { value: "noSaves", label: t("spycraft.repair.benefitNoSaves") }]
	});
	return choice ? { choice } : null;
}

/**
 * An Optimize card's Apply (p122, p129, p142): success boosts the item's Power Rating by 1 for the scene, replacing any
 * boost before. A benefit adds another +1 or spares it saves after the first it makes, the owner's choice; a critical
 * success gives both. An error makes it save at once; a critical failure costs it 2 Power Rating and leaves it faulty.
 * Whatever comes of the check, a boost from an earlier one is over: the new outcome takes its place, even a worse one
 * (p142, Retry).
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 * @param {{choice: string|null}} answers The benefit the owner chose, when there's one to choose (askOptimize).
 */
async function applyOptimize(_message, state, tier, { choice }) {
	const item = await fromUuid(state.apply.item);
	if (!item) return;
	const outcome = optimizeOutcome(tier, { result: cardOutcome(state).result, dc: state.dc ?? 0 });
	const title = t("spycraft.repair.optimizeCard", { item: item.name });
	const owner = item.parent ?? item;
	const { name, original, mark, current, loss } = optimizeSubject(item, state.apply.rating);
	if (!outcome.boosted) {
		// An earlier boost still running is told as it goes; one from a scene that's over goes unsaid.
		const ended = optimizedBoost(item.system.optimized, sceneEpoch()) > 0 ? [t("spycraft.repair.boostEnded")] : [];
		const update = { ...(item.system.optimized ? { "system.optimized": null } : {}), ...(outcome.lost ? loss(outcome.lost) : {}) };
		if (Object.keys(update).length) await item.update(update);
		if (outcome.save) {
			if (ended.length) await postResult(owner, title, ended);
			// With no boost left, the save is for the rating this check was on.
			await optimizedSave(item, state.apply.rating);
			return;
		}
		await postResult(owner, title, [
			outcome.lost ? t("spycraft.repair.optimizeFault", { item: name, lost: outcome.lost }) : t("spycraft.repair.notOptimized", { item: name }), ...ended
		]);
		return;
	}
	const extra = outcome.benefits >= 2 || choice === "extra";
	const noSaves = outcome.benefits >= 2 || choice === "noSaves";
	const boost = 1 + (extra ? 1 : 0);
	// One record: a new boost replaces the last, a vehicle's other rating's too, so only one is optimized (p142).
	await item.update({ "system.optimized": { ...mark, boost, noSaves, saved: false, scene: sceneEpoch() } });
	await postResult(owner, title, [
		t("spycraft.repair.optimized", { item: name, power: current(), boost }),
		noSaves ? t("spycraft.repair.optimizedNoSaves") : t("spycraft.repair.optimizedSaves", { dc: optimizeSaveDc(original) }),
		// A threat beating the DC by 10 or more halves the time too (p125).
		...(outcome.time < 1 ? [t("spycraft.repair.sabotageFaster", { share: "½" })] : [])
	]);
}

/**
 * The gear sheet's Disable, Optimize, faults, Repair and Sabotage (p122, p128–130, p141–143): setting a disabled
 * item working again, an Optimize boost's save and ending it, a fault, a critical failure that barred repairs, and
 * for the GC alone, since it's secret, sabotage, shutting the item down and clearing it.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function repairPlay(item, { editable, button }) {
	const system = item.system;
	const lines = [];
	const buttons = [];
	if (system.disabled) {
		lines.push(t("spycraft.repair.disabledLine"));
		if (editable) buttons.push(button("enable", "spycraft.repair.enable", "fa-solid fa-plug-circle-check"));
	}
	const boost = optimizedBoost(system.optimized, sceneEpoch());
	if (boost) {
		lines.push(t("spycraft.repair.optimizedLine", { power: system.powerValue ?? 0, boost }));
		const spared = system.optimized.noSaves && system.optimized.saved;
		if (editable && !spared) buttons.push(button("optimizedSave", "spycraft.repair.saveAfterUse", "fa-solid fa-dice-d20"));
		if (editable) buttons.push(button("restore", "spycraft.repair.restore", "fa-solid fa-rotate-left"));
	}
	if (system.fault) lines.push(t("spycraft.repair.faultLine", { error: system.fault.error ?? 0, power: system.fault.power ?? 0 }));
	// A quality a critical hit cost it, until a Repair check restores it (p304; M121).
	if (system.lostQualities?.length) {
		lines.push(t("spycraft.repair.scarredLine", { qualities: system.lostQualities.map((code) => t(`spycraft.weaponQualities.${code}.name`)).join(", ") }));
	}
	if (system.repairBarred) lines.push(t("spycraft.repair.barredLine"));
	// A Modify critical failure's lost materials, owed before the upgrade is tried again (p129, p142; M140): its owner pays
	// them, or replaces them when it has no price on record; the GC may waive them.
	if (item.type === "upgrade" && system.materialsLost != null) {
		const cost = system.materialsLost;
		lines.push(cost ? t("spycraft.repair.materialsLostLine", { cost: money(cost) }) : t("spycraft.repair.materialsLostNoPrice"));
		if (editable) {
			buttons.push(cost ? button("payMaterials", "spycraft.repair.materialsPay", "fa-solid fa-wallet", { data: { cost: money(cost) } })
				: button("replaceMaterials", "spycraft.repair.materialsReplaced", "fa-solid fa-box-open"));
		}
		if (game.user.isGM && cost) buttons.push(button("waiveMaterials", "spycraft.repair.materialsWaive", "fa-solid fa-hand"));
	}
	// A vehicle upgrade's worked value and time in the vehicle it's installed in (Table 4.28's notes, p247; M140).
	const host = item.type === "upgrade" && system.target === "vehicle" && system.installedIn ? item.parent?.items?.get(system.installedIn) : null;
	if (host?.type === "vehicle") {
		const terms = upgradeTerms(item, host);
		const time = upgradeTime(item, host);
		lines.push(t(time ? "spycraft.vehicleUpgrades.terms" : "spycraft.vehicleUpgrades.termsNoTime", { vehicle: host.name, value: termsValueText(terms), time }));
	}
	if (system.sabotage && game.user.isGM) {
		const sabotage = system.sabotage;
		lines.push(t(sabotage.spotted ? "spycraft.repair.sabotagedSpotted" : "spycraft.repair.sabotagedLine", {
			name: sabotage.name || "—", error: sabotage.error ?? 0, dc: sabotage.result ?? 0
		}));
		buttons.push(button("shutDown", "spycraft.repair.shutDownButton", "fa-solid fa-plug-circle-xmark"));
		buttons.push(button("clearSabotage", "spycraft.repair.clear", "fa-solid fa-eraser"));
	}
	return { lines, buttons };
}

/**
 * Pay for an upgrade's lost materials from its owner's cash on hand, so it may be tried again (p129, p142; M140).
 * @param {Item} upgrade
 */
async function payMaterials(upgrade) {
	const cost = upgrade.system.materialsLost ?? 0;
	const owner = upgrade.parent;
	if (!owner || !cost) return;
	if (!(await recordCash(owner, -cost, t("spycraft.repair.modifyLedger", { upgrade: upgrade.name })))) return;
	await upgrade.update({ "system.materialsLost": null });
	await postNote(owner, t("spycraft.repair.materialsPaid", { name: owner.name, cost: money(cost), upgrade: upgrade.name }));
}

/**
 * The GC waives an upgrade's lost materials (p129, p142; M140).
 * @param {Item} upgrade
 */
async function waiveMaterials(upgrade) {
	if (!game.user.isGM) return;
	await upgrade.update({ "system.materialsLost": null });
	await postNote(upgrade.parent, t("spycraft.repair.materialsWaived", { upgrade: upgrade.name }));
}

/**
 * The saboteur of the item a check or attack was made with (p130, p143; M117): once sabotage takes, any error its user
 * rolls with it may be made a critical failure with the saboteur's own dice, even when they aren't there. The item is the
 * attack's weapon, or the check's kit or the item it was made with.
 * @param {object} state A check or attack card's state.
 * @param {Actor} roller
 * @returns {{actor: Actor, label: string}[]}
 */
export function saboteursOf(state, roller) {
	const ids = [state.attack?.weapon?.id, state.kitItem, state.madeWithId].filter(Boolean);
	return [...new Set(ids)].flatMap((id) => {
		const item = roller?.items?.get(id);
		const saboteur = item?.system?.sabotage?.by ? fromUuidSync(item.system.sabotage.by) : null;
		return saboteur ? [{ actor: saboteur, label: t("spycraft.repair.saboteurActivate", { name: saboteur.name, item: item.name }) }] : [];
	});
}

/**
 * What Science (Chemistry) does to an acid or explosive besides building it (p151): Modify, Repair and Sabotage by the
 * Mechanics checks' rules. Chemistry is one check, so module/actions/building.js's Chemistry offer lists these beside
 * building and runs the one picked.
 * @type {Record<string, (actor: Actor, context: object) => Promise<object|false|null>>}
 */
export const CHEMISTRY_WORK = Object.freeze({
	modify: modifySituation("chemistry"),
	repair: repairSituation("chemistry"),
	sabotage: sabotageSituation("chemistry")
});

/** Called during init. */
export function registerRepair() {
	registerErrorActivators(saboteursOf);
	registerGearPlay("repair", {
		order: 50, context: repairPlay,
		actions: {
			enable: (item) => item.update({ "system.disabled": false }),
			optimizedSave,
			restore: (item) => item.update({ "system.optimized": null }),
			shutDown: shutDownSabotaged,
			clearSabotage: (item) => (game.user.isGM ? item.update({ "system.sabotage": null }) : null),
			payMaterials,
			replaceMaterials: (item) => item.update({ "system.materialsLost": null }),
			waiveMaterials
		}
	});
	for (const skill of ["electronics", "mechanics"]) {
		registerCheckSituation(`${skill}.repair`, repairSituation(skill));
		registerCheckSituation(`${skill}.sabotage`, sabotageSituation(skill));
		registerCheckSituation(`${skill}.disable`, disableSituation(skill));
		registerCheckSituation(`${skill}.modify`, modifySituation(skill));
		registerCheckSituation(`${skill}.optimize`, optimizeSituation(skill));
	}
	registerCheckSituation("computers.optimize", optimizeSituation("computers"));
	registerResult("repair", { label: "spycraft.repair.apply", run: applyRepair });
	registerResult("sabotage", { label: "spycraft.repair.applySabotage", run: applySabotage });
	registerResult("disable", { label: "spycraft.repair.applyDisable", run: applyDisable });
	registerResult("modify", { label: "spycraft.repair.applyModify", ask: askModify, run: applyModify });
	registerResult("optimize", { label: "spycraft.repair.applyOptimize", ask: askOptimize, run: applyOptimize });
	Hooks.on("createChatMessage", (message) => spotSabotage(message).catch((error) => console.error(error)));
	Hooks.on("createChatMessage", (message) => afterItemUse(message).catch((error) => console.error(error)));
	// An Optimize boost lasts the scene (p129): when a new one starts, work out the items holding one again.
	Hooks.on(PERIOD_HOOK, () => rederiveActors(actorsInPlay({ allScenes: true })
		.filter((actor) => actor.system.optimized || actor.items.some((item) => item.system.optimized))));
	registerCardControls(optimizedVehicleControls);
}
