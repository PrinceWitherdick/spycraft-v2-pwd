import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { postDamageCard } from "../chat/damage-card.js";
import { localizeMessage, t } from "../i18n.js";
import { hasQuality } from "../rules/gear-codes.js";
import { redundantIgnores } from "../rules/vehicle-qualities.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	canApplyVehicleDamage,
	babiedDue,
	harmOf,
	harmWith,
	planVehicleDamage,
	rollVehicleDamage,
	vehicleDamageChoices
} from "../rules/vehicle-damage.js";
import { chooseOption, confirm } from "./check.js";
import { targetKind } from "./damage.js";
import { actorRules, epochs, refundRuleUses, spendRuleUses, usesLeftFor } from "./feat-rules.js";
import { askOrRun } from "../queries.js";
import { PERIOD_HOOK } from "../settings.js";

/**
 * Vehicle damage in play (p291–293). A critical hit that makes a vehicle fail
 * Damage saves rolls on Table 4.72 (module/rules/vehicle-damage.js), rolling
 * again for results the vehicle can't take; a vehicle Called Shot picks the
 * result instead. The result's harm goes onto the vehicle at once, and a card
 * reports it. Damage it passes on to an occupant or draft animal, and a fuel
 * explosion, come as damage cards for the GM to apply to the tokens hit. The
 * GM may reroll a result the system couldn't tell was impossible (no cargo
 * aboard, no one inside): the card takes back what the result did and rolls
 * again without it.
 */

/** Flag holding the card's state. */
const FLAG = "vehicleDamage";

/** Flag on a vehicle holding the critical hits Baby It holds off it (p193; M108). */
const BABIED_FLAG = "babied";

/** GM query that holds a critical hit off for a driver with Baby It. */
const BABY_QUERY = `${SYSTEM_ID}.babyIt`;

/**
 * A vehicle's numbers now, as its data model worked them out, with its cargo column.
 * @param {object} system
 * @param {Actor|null} [actor] The vehicle, for the gear fitted to it. A vehicle actor's system data.
 * @returns {import("../rules/vehicle-damage.js").VehicleState & {cargo: string}}
 */
function vehicleNow(system, actor = null) {
	return {
		acceleration: system.acceleration, turning: system.turning, cruise: system.cruise, top: system.top,
		fuelHours: system.fuelHours, liftError: system.liftError, immobilized: system.immobilized,
		rotorsShattered: system.rotorsShattered, cargo: system.cargo,
		// Who and what is aboard, for the results that need them (p291).
		cargoAboard: system.cargoAboard ?? "", occupants: aboard(system).length, draftAnimals: system.draftAnimals ?? null,
		gear: actor ? actor.items.filter((item) => ["weapon", "gear", "gadget"].includes(item.type)).length : undefined
	};
}

/**
 * The actors aboard a vehicle: its driver and its occupants, those that still exist.
 * @param {object} system
 * @returns {Actor[]}
 */
function aboard(system) {
	return [system.driver, ...(system.occupants ?? [])].filter(Boolean).map((uuid) => fromUuidSync(uuid)).filter(Boolean);
}

/**
 * Someone aboard of the kind a passed-on hit is for (special or standard, or anyone), at random.
 * @param {object} system
 * @param {string} who "special", "standard" or "".
 * @returns {Actor|null}
 */
function randomOccupant(system, who) {
	const pool = aboard(system).filter((actor) => !who || targetKind(actor) === who);
	return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

/**
 * Ask which result a vehicle Called Shot picks (p292).
 * @param {Actor} actor
 * @returns {Promise<string|null>}
 */
function chooseResult(actor) {
	return chooseOption({
		title: t("spycraft.vehicleDamage.choose", { name: actor.name }),
		options: vehicleDamageChoices(actor.system.vehicleType).map((result) => ({ value: result, label: t(`spycraft.vehicleDamage.results.${result}`) }))
	});
}

/**
 * The harm a result added, so a reroll can take it back.
 * @param {object} before
 * @param {object} after
 * @returns {object}
 */
function harmAdded(before, after) {
	const from = harmOf(before);
	const to = harmOf(after);
	return Object.fromEntries(Object.keys(to).map((key) => [key, key === "rotors" ? to.rotors && !from.rotors : to[key] - from[key]]));
}

/**
 * Take a result's harm back off a vehicle.
 * @param {object} harm   The vehicle's harm now.
 * @param {object} added  What the result added.
 * @returns {object}
 */
function harmWithout(harm, added) {
	const now = harmOf(harm);
	return Object.fromEntries(Object.keys(now).map((key) => [key, key === "rotors"
		? now.rotors && !added.rotors
		: Math.max(0, now[key] - (added[key] ?? 0))]));
}

/**
 * Roll (or take the chosen) result, apply its harm, and post the damage cards it passes on.
 * @param {Actor} actor
 * @param {object} state The card's state; `result`, `roll`, `rolls`, `added`, `lines` and `followUps` are filled in.
 * @returns {Promise<Roll[]>}
 */
async function applyResult(actor, state) {
	const system = actor.system;
	const rolls = [];
	const roll = async (formula) => {
		const result = await new Roll(formula).evaluate();
		rolls.push(result);
		return result.total;
	};
	const now = vehicleNow(system, actor);
	const picked = state.chosen
		? { result: state.chosen, roll: null, rolls: [], applies: true }
		: await rollVehicleDamage(system.vehicleType, (result) => canApplyVehicleDamage(result, now), () => roll("1d20"), state.excluded);
	const qualities = system.qualityList ?? [];
	// Redundant systems ignore the first result in each location they list (p296).
	if (picked.applies && redundantIgnores(picked.result, qualities, system.redundantSpent ?? [])) {
		state.redundant = picked.result;
		state.added = {};
		await actor.update({ "system.redundantSpent": [...(system.redundantSpent ?? []), picked.result] });
		Object.assign(state, { result: picked.result, roll: picked.roll, rolls: picked.rolls, followUps: [] });
		state.lines = [t("spycraft.vehicleUpgrades.redundantIgnores", { name: actor.name })];
		return rolls;
	}
	state.redundant = "";
	const plan = await planVehicleDamage({
		result: picked.result, failures: state.failures, vehicle: now, harm: system.harm, damage: state.damage, ap: state.ap,
		saveBonus: state.saveBonus, size: system.sizeCategory, fuel: system.fuel, onFire: system.onFire || state.fire, blast: state.blast,
		// Run-flat tires, tracks and a ground effect skirt (p295–296, p299).
		tireTurning: system.tireTurning,
		tracked: hasQuality(qualities, "TRK"), groundEffect: hasQuality(qualities, "GEV")
	}, roll);
	state.added = harmAdded(system.harm, plan.harm);
	await actor.update({ "system.harm": plan.harm });

	state.result = picked.result;
	state.roll = picked.roll;
	state.rolls = picked.rolls;
	state.lines = [
		...(picked.applies ? [] : [t("spycraft.vehicleDamage.nothingApplies")]),
		...plan.lines.map(localizeMessage),
		...(plan.crashed ? [t("spycraft.vehicleDamage.crashes")] : [])
	];
	state.followUps = [];

	// Damage passed on to someone aboard or pulling it, for the GM to apply to the tokens hit.
	for (const entry of plan.passedOn.filter((passed) => passed.target === "occupant" || passed.target === "animal")) {
		const amounts = entry.standard === undefined ? [["", entry.amount]] : [["special", entry.amount], ["standard", entry.standard]];
		for (const [who, amount] of amounts) {
			const label = t(`spycraft.vehicleDamage.card.${entry.target}.${who || "all"}`, { name: actor.name, count: entry.count });
			// A random occupant of the right kind takes it, when the vehicle knows who's aboard (p293).
			const victim = entry.target === "occupant" ? randomOccupant(system, who) : null;
			const message = await postDamageCard(null, {
				...damageState({ label, amount, types: state.types, ap: state.ap }),
				...(victim ? { target: victim.uuid, targetName: victim.name } : {})
			});
			state.followUps.push(message.id);
		}
	}
	// What's left in the tank goes up, times the hours left (Table 4.73, p293).
	if (plan.explosion) {
		const blast = await new Roll(plan.explosion.formula).evaluate();
		rolls.push(blast);
		const message = await postDamageCard(null, damageState({
			label: t("spycraft.vehicleDamage.card.explosion", { name: actor.name, squares: plan.explosion.blast, hours: plan.explosion.multiplier }),
			amount: blast.total * plan.explosion.multiplier,
			formula: `(${plan.explosion.formula}) × ${plan.explosion.multiplier}`,
			types: ["explosive", "fire"],
			ap: plan.explosion.ap,
			blast: true
		}), [blast]);
		state.followUps.push(message.id);
	}
	return rolls;
}

/**
 * A damage card's state for damage a vehicle hit passes on (module/chat/damage-card.js).
 * @param {object} input
 * @returns {object}
 */
function damageState({ label, amount, formula = String(amount), types, ap = null, blast = false }) {
	return { weapon: label, formula, hits: [{ total: Math.max(0, amount), boosted: true }], types: types?.length ? types : ["lethal"], ap, blast };
}

/**
 * @param {Actor} actor
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderVehicleCard(actor, state) {
	const result = t(`spycraft.vehicleDamage.results.${state.result}`);
	return renderCard("vehicle-damage", {
		title: t("spycraft.vehicleDamage.title", { name: actor.name }),
		subtitle: state.chosen
			? t("spycraft.vehicleDamage.chosen", { result, count: state.failures })
			: t("spycraft.vehicleDamage.rolled", { rolls: state.rolls.join(", "), result, count: state.failures }),
		lines: state.lines
	});
}

/**
 * A critical hit, or a vehicle Called Shot, lands on a vehicle that failed
 * Damage saves (p291–292): roll or pick the result, apply it and report it.
 * @param {Actor} actor A vehicle.
 * @param {object} input
 * @param {number} input.failures  Damage saves the hit made it fail.
 * @param {boolean} [input.called=false] A vehicle Called Shot, which picks the result.
 * @param {string|null} [input.result=null] A result that's already decided, such as race tires' traction (p298).
 * @param {number} input.damage    The attack's damage.
 * @param {number} input.saveBonus The vehicle's Damage save bonus.
 * @param {import("./damage.js").Hit} input.hit
 * @returns {Promise<ChatMessage|null>}
 */
export async function vehicleCritical(actor, { failures, called = false, result = null, damage, saveBonus, hit }) {
	const chosen = result ?? (called ? await chooseResult(actor) : null);
	if (called && !chosen) return null;
	const types = hit.types?.length ? hit.types : ["lethal"];
	const state = {
		actor: actor.uuid, failures, chosen, damage, saveBonus, ap: hit.ap ?? null, blast: Boolean(hit.blast), types,
		fire: types.includes("fire"), excluded: []
	};
	const rolls = await applyResult(actor, state);
	return postCard(actor, await renderVehicleCard(actor, state), { rolls, flags: { [FLAG]: state } });
}

/**
 * Take a result back and roll another in its place (GM only): its harm comes
 * off the vehicle, its damage cards go, and the result is left out of the
 * new roll. A Called Shot picks again instead.
 * @param {ChatMessage} message
 */
async function reroll(message) {
	const state = foundry.utils.deepClone(flagState(message, FLAG));
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor || !game.user.isGM) return;
	// Pick first, so closing the chooser leaves the old result standing.
	if (state.chosen) {
		const chosen = await chooseResult(actor);
		if (!chosen) return;
		state.chosen = chosen;
	} else {
		state.excluded = [...new Set([...state.excluded, state.result])];
	}
	await actor.update({
		"system.harm": harmWithout(actor.system.harm, state.added ?? {}),
		// A result redundant systems ignored is theirs to ignore again.
		...(state.redundant ? { "system.redundantSpent": (actor.system.redundantSpent ?? []).filter((entry) => entry !== state.redundant) } : {})
	});
	const stale = (state.followUps ?? []).map((id) => game.messages.get(id)).filter(Boolean);
	if (stale.length) await ChatMessage.implementation.deleteDocuments(stale.map((entry) => entry.id));
	const rolls = await applyResult(actor, state);
	await message.update({
		content: await renderVehicleCard(actor, state),
		rolls: [...message.rolls, ...rolls].map((entry) => entry.toJSON()),
		[`flags.${SYSTEM_ID}.${FLAG}`]: state
	});
}

// ---------- Baby It (p193; M108) ----------

/**
 * The driver of a card's vehicle who may hold its critical hit off with Baby It, and the rule with a use left: while the
 * result's harm is still on the vehicle, and only for a user who owns the driver.
 * @param {object} state The card's.
 * @returns {{driver: Actor, rule: object}|null}
 */
function babyItDriver(state) {
	if (!state || state.babied || state.redundant || !Object.values(state.added ?? {}).some(Boolean)) return null;
	const vehicle = fromUuidSync(state.actor);
	const driver = vehicle?.system?.driver ? fromUuidSync(vehicle.system.driver) : null;
	if (!driver?.isOwner) return null;
	const left = usesLeftFor(driver);
	const rule = actorRules(driver).find((entry) => entry.kind === "effect" && entry.key === "babyIt" && left(entry) > 0);
	return rule ? { driver, rule } : null;
}

/**
 * Baby It (p193): the driver's use spent, the result's harm comes off the vehicle until the next scene, and the damage
 * it passed on goes with it.
 * @param {ChatMessage} message
 */
async function babyIt(message) {
	const found = babyItDriver(flagState(message, FLAG));
	if (!found) return;
	if (!(await confirm(found.rule.name, t("spycraft.vehicleDamage.babyIt.ask", { name: found.rule.name })))) return;
	const spent = await spendRuleUses(found.driver, [found.rule]);
	const done = await askOrRun(BABY_QUERY, onBabyQuery, { messageId: message.id, by: found.rule.name });
	if (!done) await refundRuleUses(found.driver, spent);
}

/**
 * The GM's side of Baby It: the harm taken back and kept on the vehicle, with the scene it was held in, for a vehicle
 * whose driver the asking user owns.
 * @param {{messageId: string, by: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onBabyQuery({ messageId, by }, { user } = {}) {
	const message = game.messages.get(messageId);
	const state = foundry.utils.deepClone(flagState(message, FLAG));
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor || state.babied || state.redundant) return false;
	const driver = actor.system?.driver ? fromUuidSync(actor.system.driver) : null;
	if (!user || !driver?.testUserPermission(user, "OWNER")) return false;
	const held = [...(actor.getFlag(SYSTEM_ID, BABIED_FLAG) ?? []), { message: message.id, result: state.result, added: state.added ?? {}, scene: epochs().scene }];
	await actor.update({ "system.harm": harmWithout(actor.system.harm, state.added ?? {}), [`flags.${SYSTEM_ID}.${BABIED_FLAG}`]: held });
	const stale = (state.followUps ?? []).map((id) => game.messages.get(id)).filter(Boolean);
	if (stale.length) await ChatMessage.implementation.deleteDocuments(stale.map((entry) => entry.id));
	state.babied = { by: String(by ?? ""), landed: false };
	state.followUps = [];
	state.lines = [...(state.lines ?? []), t("spycraft.vehicleDamage.babyIt.held", { name: actor.name, by: state.babied.by })];
	await message.update({ content: await renderVehicleCard(actor, state), [`flags.${SYSTEM_ID}.${FLAG}`]: state });
	return true;
}

/**
 * The GC repaired what a held-off critical hit did before it landed (p193): it never does.
 * @param {ChatMessage} message
 */
async function babiedRepaired(message) {
	const state = foundry.utils.deepClone(flagState(message, FLAG));
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor || !game.user.isGM || !state.babied || state.babied.landed) return;
	await actor.setFlag(SYSTEM_ID, BABIED_FLAG, (actor.getFlag(SYSTEM_ID, BABIED_FLAG) ?? []).filter((entry) => entry.message !== message.id));
	state.babied = { ...state.babied, landed: true, repaired: true };
	state.lines = [...(state.lines ?? []), t("spycraft.vehicleDamage.babyIt.repaired", { name: actor.name })];
	await message.update({ content: await renderVehicleCard(actor, state), [`flags.${SYSTEM_ID}.${FLAG}`]: state });
}

/**
 * At a new scene, the critical hits held off since an earlier one land (p193), on the active GM's client.
 */
async function landBabied() {
	if (game.user !== game.users.activeGM) return;
	const scene = epochs().scene;
	for (const vehicle of game.actors.filter((actor) => actor.type === "vehicle" && actor.getFlag(SYSTEM_ID, BABIED_FLAG)?.length)) {
		const { due, kept } = babiedDue(vehicle.getFlag(SYSTEM_ID, BABIED_FLAG), scene);
		if (!due.length) continue;
		const harm = due.reduce((total, entry) => harmWith(total, entry.added), vehicle.system.harm);
		await vehicle.update({ "system.harm": harm, [`flags.${SYSTEM_ID}.${BABIED_FLAG}`]: kept });
		for (const entry of due) {
			const message = game.messages.get(entry.message);
			const state = foundry.utils.deepClone(flagState(message, FLAG));
			if (state?.babied) await message.update({ [`flags.${SYSTEM_ID}.${FLAG}.babied`]: { ...state.babied, landed: true } });
			await postNote(vehicle, t("spycraft.vehicleDamage.babyIt.lands", {
				name: vehicle.name, result: t(`spycraft.vehicleDamage.results.${entry.result}`)
			}), { mode: "public" });
		}
	}
}

/**
 * Add the buttons to a rendered vehicle damage card: the GM's reroll and Repaired, and the driver's Baby It.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateVehicleCard(message, html) {
	const state = flagState(message, FLAG);
	if (!state) return;
	const controls = [];
	if (game.user.isGM && !state.babied) controls.push({ action: "reroll", icon: "fa-solid fa-rotate", label: t("spycraft.vehicleDamage.reroll") });
	if (game.user.isGM && state.babied && !state.babied.landed) {
		controls.push({ action: "repaired", icon: "fa-solid fa-screwdriver-wrench", label: t("spycraft.vehicleDamage.babyIt.repairedButton") });
	}
	if (babyItDriver(state)) controls.push({ action: "babyIt", icon: "fa-solid fa-car-burst", label: t("spycraft.vehicleDamage.babyIt.button") });
	if (!controls.length) return;
	appendControls(html, controls, "vehicleAction", (button) => {
		const action = button.dataset.vehicleAction;
		if (action === "babyIt") return babyIt(message);
		if (action === "repaired") return babiedRepaired(message);
		return reroll(message);
	});
}

/** Called during init. */
export function registerVehicleDamage() {
	CONFIG.queries[BABY_QUERY] = onBabyQuery;
	Hooks.on("renderChatMessageHTML", activateVehicleCard);
	Hooks.on(PERIOD_HOOK, landBabied);
}
