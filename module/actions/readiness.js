import { postNote } from "../chat/cards.js";
import { signed, t, warn } from "../i18n.js";
import { IMPROVISED_SEARCH, IMPROVISED_WEAPONS, improvisedChoices } from "../rules/combat.js";
import { isAugmentedItem } from "../rules/npc-qualities.js";
import { canDraw, handsFor, incidentalCharge, incidentalFields, heldInHand, readyWeapon, tooSmallFor } from "../rules/readiness.js";
import { needsMount, readyCountChange } from "../rules/field-gear.js";
import { readiedSingly } from "../rules/weapon-handling.js";
import { JAM_FLAG } from "../rules/critical-misses.js";
import { alwaysReadyFor, appliedNames, ruleEffects, weaponDescriptor } from "../rules/feat-rules.js";
import { SYSTEM_ID } from "../system-id.js";
import { packDocumentByName } from "../apps/pack-entries.js";
import { chooseOption } from "./check.js";
import { postResult } from "./check-results.js";
import { actorSize, refusedInGrapple } from "./grapple.js";
import { weaponJammed } from "./critical-miss.js";
import { combatantOf } from "./initiative.js";
import { spycraftDialog } from "../dialogs.js";
import { systemFields } from "../data-models/fields.js";

/**
 * Weapons in hand (module/rules/readiness.js, p349, p358–359): drawing,
 * holstering and picking up a weapon cost the Draw/Holster/Pick Up action, a
 * half action that's free once a round beside a movement action; dropping one
 * is a free action. Outside a fight they cost nothing. A weapon on the ground
 * isn't carried, so it doesn't weigh on its owner.
 */

/**
 * Whether a weapon is held in the hands: not a vehicle's, an explosive (set, not
 * wielded), or a natural or unarmed attack.
 * @param {Item|null} item
 * @returns {boolean}
 */
export const handHeld = (item) => item?.type === "weapon" && heldInHand(item.system);

/**
 * The weapons an actor has drawn.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export const drawnWeapons = (actor) => actor.items.filter((item) => handHeld(item) && item.system.ready === "drawn");

/**
 * Whether a character has the hands free to take up a weapon (p349): two weapons at most, a 2-handed one taking both
 * only below Medium Size, and one fewer for each arm a broken or maimed limb has cost (Table 5.5, p334).
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {boolean}
 */
export function handsFreeFor(actor, weapon) {
	const drawn = drawnWeapons(actor).map((item) => ({ id: item.id, hands: item.system.hands ?? 1 }));
	return canDraw({ hands: weapon.system.hands ?? 1 }, drawn, actorSize(actor), handsFor(actor.system.injuries));
}

/**
 * Whether a weapon is ready to attack with: drawn, or not held in the hands at all.
 * @param {Item|null} item
 * @returns {boolean}
 */
export const readyToUse = (item) => item?.type !== "weapon" || readyWeapon(item.system);

/**
 * A weapon as feats' rules read it (module/rules/feat-rules.js weaponDescriptor).
 * @param {Item} weapon
 * @returns {object}
 */
export const weaponOf = (weapon) => weaponDescriptor(weapon.system, { name: weapon.name, id: weapon.id });

/**
 * Whether a feat counts a weapon the character carries as readied, so attacking with it draws nothing (Knife Basics'
 * knives, Steel Rain's hurled weapons without a blast increment, p181, p184).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export const alwaysReadied = (actor, weapon) => weapon?.type === "weapon" && handHeld(weapon)
	&& alwaysReadyFor(actor?.system?.rules ?? [], weaponOf(weapon), weapon.system);

/**
 * Whether a weapon is one an augmented NPC or animal has fitted (p448): marked so on the item, or named by an
 * augmented entry; or the one item an augmented agent has built in (Test Subject, p27; M138), marked so on the item. It's
 * readied as a free action, can't be disarmed, and its holder is always proficient with it.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export const fittedWeapon = (actor, weapon) => {
	if (!weapon) return false;
	const marked = Boolean(weapon.getFlag?.(SYSTEM_ID, FITTED_FLAG));
	if (actor?.type === "agent") return marked && Boolean(actor.system.featEffects?.augmentedItem);
	return actor?.type === "npc" && isAugmentedItem(actor.system.qualities ?? [], { name: weapon.name, fitted: marked });
};

/**
 * What a target holds, for a Disarm: a character with nothing drawn can't be disarmed (p358), nor can what an augmented
 * NPC or animal is fitted with (p448).
 * @param {Actor} target
 * @returns {{state: "held"|"unarmed"|"fitted", held: Item[]}} The weapons that can be disarmed, and why when none can.
 */
export function disarmable(target) {
	const drawn = drawnWeapons(target);
	const held = drawn.filter((item) => !fittedWeapon(target, item));
	return { state: !drawn.length ? "unarmed" : held.length ? "held" : "fitted", held };
}

/** The item flag marking what an augmented character has built in (p448). */
export const FITTED_FLAG = "fitted";

/**
 * Count a Draw/Holster/Pick Up action against the character's round: free once a round when the character has
 * moved this round (Incidental, p354), otherwise a half action. Readying a grenade, molotov cocktail or thrown bomb
 * always takes its half action (p306). Nothing outside a fight.
 * @param {Actor} actor
 * @param {Item|null} [weapon]
 * @param {object} [options]
 * @param {boolean} [options.readying=false] The weapon is being taken in hand.
 * @param {boolean} [options.stowed=false] It's readied from where it's carried, whose holster, sling or grip counts
 *   (module/rules/field-gear.js, p318–321).
 * @param {boolean} [options.picking=false] It's picked up from the ground (the Pick Up Weapon action, p358).
 * @returns {Promise<"free"|"freeAction"|"half"|"full"|null>} "free" for free beside a move, "freeAction" for free otherwise.
 */
async function chargeHandling(actor, weapon = null, { readying = false, stowed = false, picking = false } = {}) {
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started) return null;
	// An augmented NPC readies what it's fitted with as a free action (p448).
	if (fittedWeapon(actor, weapon)) return "freeAction";
	const system = combatant.system;
	const moving = system.movedHalves > 0 || system.moved > 0;
	// Readying from a holdout holster or sheath or a concealment case takes a full action (p318–321).
	const handling = stowed ? weapon?.system.handling ?? null : null;
	// Incidental: free once a round with a movement action, whichever comes first (p354; M150).
	const incidental = incidentalCharge({ moving, used: system.incidental, owed: system.incidentalOwed });
	// One Draw readies two 1-handed weapons (p358; M150): a second joins the first, for nothing more.
	const oneHanded = readying && !picking && (weapon?.system.hands ?? 1) === 1;
	const joins = oneHanded && system.drawOpen && !handling?.readyTime && !readiedSingly(weapon?.system);
	const full = readying && handling?.readyTime === "full";
	const time = joins ? "free" : readying && readiedSingly(weapon?.system) ? "half" : full ? "full" : incidental.time;
	const { takeAction } = await import("./combat-actions.js");
	// Drawing, picking up or holstering, for the feats that make it cheaper (Quick Draw, Knife Basics, Gun-Fu; p85, p177,
	// p181), which may ask what the weapon is.
	const action = readying ? (picking ? "pickUp" : "draw") : "holster";
	// Snake Strike's draw comes with its free Feint, not here (module/actions/maneuvers.js snakeDraw, p177; F-143).
	const charged = await takeAction(actor, time, { action, weapon: weapon ? weaponOf(weapon) : null });
	const marks = {
		...(!joins && !full && !(readying && readiedSingly(weapon?.system)) ? incidentalFields(incidental, { time, charged }) : {}),
		...(oneHanded ? { drawOpen: !joins } : {})
	};
	const changed = Object.fromEntries(Object.entries(marks).filter(([key, value]) => system[key] !== value));
	if (!foundry.utils.isEmpty(changed) && combatant.isOwner) await combatant.update(systemFields(changed));
	// Only a holster, sling or grip that changes the count needs the readying counted.
	if (charged && (handling?.readyCount || handling?.firstReadyCount)) await readiedCount(actor, combatant, weapon, handling);
	// Free only by the move is said so; free by a feat (Quick Draw, Gun-Fu) or beside the first of two draws is just free
	// (F-144, F-226).
	const byMove = time === "free" && incidental.time === "free" && !joins;
	return charged === "free" && !byMove ? "freeAction" : charged;
}

/**
 * A readying that's part of another action paid for already (Snake Strike's Feint, p177): it charges nothing, but a
 * holster's, sheath's, sling's or grip's change to the Initiative Count comes with every readying from it, whatever
 * action takes it (p318–321; F-143).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {object} [options]
 * @param {boolean} [options.stowed=false] It's readied from where it's carried.
 * @returns {Promise<"free"|null>} Null outside a fight.
 */
async function freeReadying(actor, weapon, { stowed = false } = {}) {
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started) return null;
	const handling = stowed ? weapon?.system.handling ?? null : null;
	if (handling?.readyCount || handling?.firstReadyCount) await readiedCount(actor, combatant, weapon, handling);
	return "free";
}

/**
 * What readying a weapon from where it's carried does to the Initiative Count (p318–321): a concealed holster or
 * sheath's −2 each time, a tactical sling's +4 or a custom grip's +2 the first time each combat.
 * @param {Actor} actor
 * @param {Combatant} combatant
 * @param {Item} weapon
 * @param {ReturnType<typeof import("../rules/field-gear.js").weaponHandling>} handling
 */
async function readiedCount(actor, combatant, weapon, handling) {
	const first = !combatant.system.readied?.has(weapon.id);
	const change = readyCountChange(handling, first);
	if (first && combatant.isOwner) await combatant.update({ "system.readied": [...(combatant.system.readied ?? []), weapon.id] });
	if (!change) return;
	const { addFluid } = await import("./initiative.js");
	await addFluid(actor, "ready", change, weapon.name, { combatant });
}

/**
 * Say in chat what a character did with a weapon, during a fight.
 * @param {Actor} actor
 * @param {string} key Under spycraft.readiness.
 * @param {Item} weapon
 * @param {"free"|"freeAction"|"half"|"full"|null} time
 */
async function announce(actor, key, weapon, time) {
	if (!time) return;
	await postNote(actor, t(`spycraft.readiness.${key}`, { name: actor.name, weapon: weapon.name, time: t(`spycraft.readiness.times.${time}`) }));
}

/**
 * Whether a character stands on the scene being viewed, so has a square a dropped weapon may lie in (p358).
 * @param {Actor} actor
 * @returns {boolean}
 */
const onTheMap = (actor) => actor.getActiveTokens?.().length > 0;

/**
 * Draw a stowed weapon, or pick up a dropped one, as the Draw/Holster/Pick Up action (p358). A character's hands
 * hold two weapons at most; a 2-handed weapon takes both only below Medium Size (p349).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {object} [options]
 * @param {boolean} [options.quiet=false] Leave the chat note out (the attack that drew it says so).
 * @param {boolean} [options.attack=false] For an attack that may be made (it checked the grapple itself).
 * @param {boolean} [options.free=false] Part of another action that's paid for already (Snake Strike's Feint, p177):
 *   it charges nothing, though a holster's or sling's Initiative change still comes with it (freeReadying).
 * @returns {Promise<boolean>} Whether it's in hand now.
 */
export async function drawWeapon(actor, weapon, { quiet = false, attack = false, free = false } = {}) {
	if (!actor?.isOwner || !handHeld(weapon)) return false;
	if (weapon.system.ready === "drawn") return true;
	// In a grapple a weapon is drawn only as a grapple benefit (p359; F-031).
	if (!attack && refusedInGrapple(actor)) return false;
	// Stunned and terrified characters hold nothing (p344).
	if (actor.system.conditionEffects?.noHold) {
		warn("spycraft.conditions.play.handsEmpty", { name: actor.name });
		return false;
	}
	// A Small character can't use a 2-handed weapon (Table 5.13 †, p351).
	if (tooSmallFor({ hands: weapon.system.hands ?? 1 }, actorSize(actor))) {
		warn("spycraft.readiness.tooSmall", { name: actor.name, weapon: weapon.name });
		return false;
	}
	if (!handsFreeFor(actor, weapon)) {
		warn("spycraft.readiness.handsFull", { name: actor.name, weapon: weapon.name });
		return false;
	}
	const picking = weapon.system.ready === "dropped";
	// A weapon must be in the character's square to pick it up (p358); the map doesn't know where it fell, so on a map
	// the player is reminded. Off the map there's no square to stand in, and the pick-up simply goes ahead (F-022).
	if (picking && onTheMap(actor)) ui.notifications.info(t("spycraft.readiness.pickUpHint", { weapon: weapon.name }));
	await weapon.update({ "system.ready": "drawn", "system.carried": true });
	const time = free ? await freeReadying(actor, weapon, { stowed: !picking }) : await chargeHandling(actor, weapon, { readying: true, stowed: !picking, picking });
	if (!quiet) await announce(actor, picking ? "pickedUp" : "drew", weapon, time);
	return true;
}

/**
 * Holster or sling a drawn weapon, as the Draw/Holster/Pick Up action (p358).
 * @param {Actor} actor
 * @param {Item} weapon
 */
async function holsterWeapon(actor, weapon) {
	if (!actor?.isOwner || !handHeld(weapon) || weapon.system.ready !== "drawn") return;
	if (refusedInGrapple(actor)) return;
	await weapon.update({ "system.ready": "stowed" });
	await announce(actor, "holstered", weapon, await chargeHandling(actor, weapon));
}

/**
 * Drop a ready weapon in the character's square, a free action (p358). It's no longer carried.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {object} [options]
 * @param {string} [options.reason] What made them drop it, such as a Disarm; nothing is charged then.
 */
export async function dropWeapon(actor, weapon, { reason } = {}) {
	if (!handHeld(weapon) || weapon.system.ready === "dropped") return;
	if (weapon.isOwner) await weapon.update({ "system.ready": "dropped", "system.carried": false });
	if (reason) return;
	await announce(actor, "dropped", weapon, combatantOf(actor)?.combat?.started ? "freeAction" : null);
}

/**
 * The sheet button's step for a weapon: draw a stowed one, holster a drawn one, pick up a dropped one.
 * @param {Actor} actor
 * @param {Item} weapon
 */
export async function cycleReady(actor, weapon) {
	if (weapon?.system.ready === "drawn") return holsterWeapon(actor, weapon);
	return drawWeapon(actor, weapon);
}

/**
 * Find an improvised weapon (Table 5.12, p349): anywhere not barren, 1 action die and a Gear check turn up
 * something within 4 squares, with the statistics of a weapon from the result's line or a lower one, the
 * player's choice. It lies where it was found until picked up, and an error with it destroys it. The
 * "improvised" rules add to the check (Improvised Weapon Basics' +3, p181), and let the player pick any type, found
 * in an adjacent square, and search once a combat without the die (Improvised Weapon Mastery, p181).
 * @param {Actor} actor
 * @returns {Promise<Item|null>}
 */
export async function findImprovised(actor) {
	if (!actor?.isOwner) return null;
	const { spendRollerDice } = await import("./action-dice.js");
	const { actorRules, spendRuleUses, usesLeftFor } = await import("./feat-rules.js");
	const rules = actorRules(actor);
	const usesLeft = usesLeftFor(actor);
	const own = ruleEffects(rules, "improvised", {}, { usesLeft });
	// A free search, once a combat, with uses left is always the better buy, so it's taken without asking.
	const offer = combatantOf(actor)?.combat?.started ? own.offered.find((entry) => entry.rule.key === "improvisedFree") ?? null : null;
	const free = offer?.rule ?? null;
	const { effects, applied } = ruleEffects(rules, "improvised", {}, { usesLeft, ticked: new Set(offer ? [offer.ref] : []) });
	const adjacent = Boolean(effects.improvisedAnyType);
	const ok = await spycraftDialog.confirm({
		window: { title: t("spycraft.improvised.title"), icon: "fa-solid fa-chair" },
		content: `<p>${free
			? t("spycraft.improvised.confirmFree", { name: free.name, squares: IMPROVISED_SEARCH.squares })
			: t("spycraft.improvised.confirm", { dice: IMPROVISED_SEARCH.dice, squares: IMPROVISED_SEARCH.squares })}</p>`,
		rejectClose: false
	});
	if (!ok) return null;
	if (!free && (await spendRollerDice(actor, IMPROVISED_SEARCH.dice)) === false) return null;
	await spendRuleUses(actor, applied);
	const bonus = Math.trunc(Number(effects.improvisedBonus) || 0);
	const { rollGearCheck } = await import("./gear.js");
	const { roll, lines } = await rollGearCheck(actor, { bonus, title: t("spycraft.improvised.title") });
	// Improvised Weapon Mastery picks the type found, whatever the line, once the check succeeds (p181).
	const byLine = improvisedChoices(roll.total);
	const choices = adjacent && byLine.length ? [...IMPROVISED_WEAPONS].reverse().flatMap((line) => line.weapons) : byLine;
	const named = (key) => appliedNames(applied, key);
	await postResult(actor, t("spycraft.improvised.title"), [
		t("spycraft.improvised.result", { name: actor.name, total: roll.total }),
		...(bonus ? [t("spycraft.improvised.bonus", { names: named("improvisedBonus"), bonus: signed(bonus) })] : []),
		...lines,
		...(free ? [t("spycraft.improvised.free", { names: free.name })] : []),
		!choices.length ? t("spycraft.improvised.nothing")
			: adjacent ? t("spycraft.improvised.adjacent", { names: named("improvisedAnyType") })
				: t("spycraft.improvised.within", { squares: IMPROVISED_SEARCH.squares })
	], [roll]);
	if (!choices.length) return null;
	const picked = await chooseOption({
		title: t("spycraft.improvised.choose"), options: choices.map((name) => ({ value: name, label: t("spycraft.improvised.as", { weapon: name }) }))
	});
	if (!picked) return null;
	const source = (await packDocumentByName("weapons", picked))?.toObject() ?? null;
	if (!source) return null;
	const [found] = await actor.createEmbeddedDocuments("Item", [{
		...source, _id: undefined, name: t("spycraft.improvised.named", { weapon: picked }),
		system: { ...source.system, ready: "dropped", carried: false, pick: { source: "", category: "", mode: "" } },
		flags: { [SYSTEM_ID]: { improvised: true } }
	}]);
	return found ?? null;
}

/**
 * Whether a weapon is improvised (Table 5.12): one found with findImprovised.
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export const isImprovised = (weapon) => Boolean(weapon?.flags?.[SYSTEM_ID]?.improvised);

/**
 * Get a weapon ready for an attack: one that isn't drawn is drawn first, which takes its own action (p358).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {Promise<boolean>} Whether the attack may go on.
 */
export async function readyForAttack(actor, weapon) {
	// A worthless weapon can't be used at all (p405).
	if (weapon?.system?.worthless) {
		ui.notifications.warn(t("spycraft.events.worthlessWeapon", { item: weapon.name }));
		return false;
	}
	// A heavy machine gun fires only set on its tripod (the braced status) or mounted on a vehicle (p313).
	if (needsMount(weapon?.system) && !actor.statuses?.has("braced")) {
		warn("spycraft.fieldGear.mountFirst", { weapon: weapon.name });
		return false;
	}
	// A mortar taken apart can't be fired (p317).
	if (weapon?.system?.apart) {
		warn("spycraft.fieldGear.apart", { weapon: weapon.name });
		return false;
	}
	// A critical miss's jam, dud or stuck weapon attacks again only once cleared; a broken or destroyed one is useless
	// until repaired (Table 5.4, p332).
	if (weaponJammed(weapon)) {
		warn("spycraft.criticalMiss.stillJammed", { weapon: weapon.name, time: t(`spycraft.readiness.times.${weapon.flags[SYSTEM_ID][JAM_FLAG].clear}`) });
		return false;
	}
	if (["broken", "destroyed"].includes(weapon?.system?.condition)) {
		warn("spycraft.criticalMiss.useless", { weapon: weapon.name, condition: t(`spycraft.damage.item.${weapon.system.condition}`) });
		return false;
	}
	if (readyToUse(weapon) || alwaysReadied(actor, weapon)) return true;
	return drawWeapon(actor, weapon, { attack: true });
}
