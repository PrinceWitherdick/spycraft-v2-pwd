import { appendControls, flagState, postCard, postNotes, renderCard } from "../chat/cards.js";
import { postDamageCard } from "../chat/damage-card.js";
import { localizeMessage, t } from "../i18n.js";
import { damageSaveDc, itemFailedSaves, itemSaveBonus, qualitySaveBonus } from "../rules/damage.js";
import { hasQuality, plain } from "../rules/gear-codes.js";
import { redundantIgnores } from "../rules/vehicle-qualities.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	canApplyVehicleDamage,
	babiedDue,
	harmAdded,
	harmWith,
	harmWithout,
	planVehicleDamage,
	rollVehicleDamage,
	vehicleDamageChoices
} from "../rules/vehicle-damage.js";
import { chooseOption, confirm } from "./check.js";
import { targetKind } from "./damage.js";
import { epochs, ruleWithUse, spendFor } from "./feat-rules.js";
import { askOrRun } from "../queries.js";
import { driverOf } from "./vehicle-qualities.js";
import { saveBonusOf } from "./repair.js";
import { actorsInPlay } from "./scene.js";
import { cargoItemsOf, fittingsOf } from "./vehicles.js";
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
		// The cargo stowed in it as items, and the gear fitted to it: its upgrades and Mechanisms, and the weapons its
		// weapons quality lists, which are no items (p293, p297; M121).
		cargoItems: actor ? standing(cargoItemsOf(actor)).length : undefined,
		gear: actor ? standing(fittingsOf(actor)).length + (hasQuality(system.qualityList ?? [], "WPN") ? 1 : 0) : undefined
	};
}

/**
 * Those of some items that aren't destroyed yet.
 * @param {Item[]} items
 * @returns {Item[]}
 */
const standing = (items) => items.filter((item) => item.system.condition !== "destroyed");

/**
 * The actors inside a vehicle: its driver and its occupants, those that still exist. A drone's driver operates it from
 * afar (p294), so no hit on it reaches them.
 * @param {object} system
 * @returns {Actor[]}
 */
function aboard(system) {
	const drone = hasQuality(system.qualityList ?? [], "DRN");
	return [drone ? "" : system.driver, ...(system.occupants ?? [])].filter(Boolean).map((uuid) => fromUuidSync(uuid)).filter(Boolean);
}

/**
 * One of a list, at random.
 * @template T
 * @param {T[]} pool
 * @returns {T|null}
 */
const randomOf = (pool) => (pool.length ? pool[Math.floor(Math.random() * pool.length)] : null);

/**
 * The occupants an occupant result's damage lands on (p292): each time it's suffered, one of those aboard at random,
 * and with a blast as many more of them as its increment reaches (blastOccupants), no one twice for the one time.
 * @param {Actor[]} riders Those aboard.
 * @param {{count: number, extra?: number}} entry The result's passed-on damage.
 * @returns {Map<Actor, number>} How many times each is hit.
 */
function occupantsHit(riders, { count, extra = 0 }) {
	const hits = new Map();
	for (let time = 0; time < count; time++) {
		const pool = [...riders];
		for (let index = 0; index <= extra && pool.length; index++) {
			const [victim] = pool.splice(Math.floor(Math.random() * pool.length), 1);
			hits.set(victim, (hits.get(victim) ?? 0) + 1);
		}
	}
	return hits;
}

/**
 * A cargo or weapon/secondary gear result's damage lands on the vehicle's own items (p292–293; M121): each time it's
 * suffered, a random piece of its cargo (or of the gear fitted to it) makes a Damage save against the damage passed
 * on, and failing breaks it and then destroys it by Size (p226). Cargo typed in by name, and the weapons a weapons
 * quality lists, are no items: when the die falls on them the damage is reported for the GC.
 * @param {Actor} actor The vehicle.
 * @param {{target: "cargo"|"gear", amount: number, count: number}} entry
 * @param {object} state The card's: its `itemHits` take what each item suffered, so a reroll can give it back.
 * @param {Roll[]} rolls
 * @returns {Promise<string[]>} Lines for the card.
 */
async function passOnToItems(actor, entry, state, rolls) {
	const system = actor.system;
	const cargo = entry.target === "cargo";
	// What the GC keeps in words stands in the draw beside the items, as one piece.
	const loose = cargo ? plain(system.cargoAboard ?? "") : (system.qualityList ?? []).find((quality) => quality.code === "WPN")?.param ?? "";
	const hasLoose = cargo ? loose !== "" : hasQuality(system.qualityList ?? [], "WPN");
	const dc = damageSaveDc(entry.amount);
	const lines = [];
	for (let time = 0; time < entry.count; time++) {
		const items = standing(cargo ? cargoItemsOf(actor) : fittingsOf(actor));
		const drawn = randomOf([...items.map((item) => ({ item })), ...(hasLoose ? [{ item: null }] : [])]);
		if (!drawn) break;
		const pick = drawn.item;
		if (!pick) {
			lines.push(t(`spycraft.vehicleDamage.items.loose.${entry.target}`, { what: loose || t("spycraft.vehicleDamage.items.weapons"), amount: entry.amount, dc }));
			continue;
		}
		const bonus = itemSaveBonus({ bonus: saveBonusOf(pick) + qualitySaveBonus(pick.system.qualityList ?? [], pick.system.sizeCategory || "M"), ap: state.ap ?? 0 });
		const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
		rolls.push(roll);
		const failures = itemFailedSaves({ dc, result: roll.total, blast: Boolean(state.blast) });
		if (failures) {
			await pick.update({ "system.failedSaves": (pick.system.failedSaves ?? 0) + failures });
			state.itemHits.push({ uuid: pick.uuid, failures });
		}
		lines.push(t(failures ? "spycraft.vehicleDamage.items.fails" : "spycraft.vehicleDamage.items.holds", {
			item: pick.name, amount: entry.amount, result: roll.total, dc, condition: t(`spycraft.gear.conditions.${pick.system.condition}`)
		}));
	}
	return lines;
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
		tracked: hasQuality(qualities, "TRK"), groundEffect: hasQuality(qualities, "GEV"),
		// A blast's increment and who's inside, for the occupants it reaches besides the first (p292; M121).
		blastFeet: Number.isFinite(state.blastFeet) ? state.blastFeet : null, aboard: aboard(system).length || null
	}, roll);
	state.added = harmAdded(system.harm, plan.harm);
	await actor.update({ "system.harm": plan.harm });

	state.result = picked.result;
	state.roll = picked.roll;
	state.rolls = picked.rolls;
	state.followUps = [];
	state.itemHits = [];
	// A cargo or gear result makes the vehicle's own items save (p292–293; M121).
	const itemLines = [];
	for (const entry of plan.passedOn.filter((passed) => passed.target === "cargo" || passed.target === "gear")) {
		itemLines.push(...await passOnToItems(actor, entry, state, rolls));
	}
	state.lines = [
		...(picked.applies ? [] : [t("spycraft.vehicleDamage.nothingApplies")]),
		...plan.lines.map(localizeMessage),
		...itemLines,
		...(plan.crashed ? [t("spycraft.vehicleDamage.crashes")] : [])
	];

	// Damage passed on to someone aboard or pulling it, for the GM to apply to the tokens hit.
	for (const entry of plan.passedOn.filter((passed) => passed.target === "occupant" || passed.target === "animal")) {
		// Each time an occupant result is suffered it finds one of those aboard at random, and a blast more of them
		// (p292): a card for each of them, with a hit for each time they were found.
		const riders = entry.target === "occupant" ? aboard(system) : [];
		for (const [victim, times] of occupantsHit(riders, entry)) {
			const amount = entry.standard !== undefined && targetKind(victim) === "standard" ? entry.standard : entry.amount;
			const message = await postDamageCard(null, {
				...damageState({ label: t("spycraft.vehicleDamage.card.occupant.named", { name: actor.name }), amount, types: state.types, ap: state.ap, hits: times }),
				target: victim.uuid, targetName: victim.name
			});
			state.followUps.push(message.id);
		}
		if (riders.length) continue;
		// With nobody on record aboard, or for a draft animal, a card for the GC to apply to whoever it is.
		const amounts = entry.standard === undefined ? [["", entry.amount]] : [["special", entry.amount], ["standard", entry.standard]];
		for (const [who, amount] of amounts) {
			const label = t(`spycraft.vehicleDamage.card.${entry.target}.${who || "all"}`, { name: actor.name, count: entry.count });
			const message = await postDamageCard(null, damageState({ label, amount, types: state.types, ap: state.ap }));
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
function damageState({ label, amount, formula = String(amount), types, ap = null, blast = false, hits = 1 }) {
	return {
		weapon: label, formula, hits: Array.from({ length: Math.max(1, hits) }, () => ({ total: Math.max(0, amount), boosted: true })),
		types: types?.length ? types : ["lethal"], ap, blast
	};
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
		// The blast's increment in feet, when the hit knows it (an area card's does), for the occupants it reaches (p292).
		blastFeet: Number.isFinite(hit.blastFeet) ? hit.blastFeet : null,
		fire: types.includes("fire"), excluded: [], itemHits: []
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
	// A held-off result's harm is already off the vehicle, so there's nothing to take back.
	if (!actor || !game.user.isGM || state.babied) return;
	// Pick first, so closing the chooser leaves the old result standing.
	if (state.chosen) {
		const chosen = await chooseResult(actor);
		if (!chosen) return;
		state.chosen = chosen;
	} else {
		state.excluded = [...new Set([...state.excluded, state.result])];
	}
	await takeBack(actor, state);
	await rewriteCard(message, actor, state, { rolls: await applyResult(actor, state) });
}

/**
 * Take what a card's result did back: its harm comes off the vehicle (a result redundant systems ignored is theirs to
 * ignore again), and the damage cards it passed on go.
 * @param {Actor} actor The vehicle.
 * @param {object} state The card's, whose `followUps` are emptied.
 * @param {object} [update] More for the vehicle's update.
 */
async function takeBack(actor, state, update = {}) {
	await actor.update({
		"system.harm": harmWithout(actor.system.harm, state.added ?? {}),
		...(state.redundant ? { "system.redundantSpent": (actor.system.redundantSpent ?? []).filter((entry) => entry !== state.redundant) } : {}),
		...update
	});
	const stale = (state.followUps ?? []).filter((id) => game.messages.has(id));
	if (stale.length) await ChatMessage.implementation.deleteDocuments(stale);
	state.followUps = [];
	// The Damage saves its cargo and gear failed to the result are theirs again (M121).
	for (const { uuid, failures } of state.itemHits ?? []) {
		const item = fromUuidSync(uuid);
		if (item) await item.update({ "system.failedSaves": Math.max(0, (item.system.failedSaves ?? 0) - failures) });
	}
	state.itemHits = [];
}

/**
 * Write a card again from its state, with a line and rolls added.
 * @param {ChatMessage} message
 * @param {Actor} actor The vehicle.
 * @param {object} state The card's.
 * @param {object} [options]
 * @param {string} [options.line] A line to add.
 * @param {Roll[]} [options.rolls] Rolls to add.
 */
async function rewriteCard(message, actor, state, { line = "", rolls = [] } = {}) {
	if (line) state.lines = [...(state.lines ?? []), line];
	await message.update({
		content: await renderVehicleCard(actor, state),
		...(rolls.length ? { rolls: [...message.rolls, ...rolls].map((entry) => entry.toJSON()) } : {}),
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
	const driver = driverOf(vehicle);
	if (!driver?.isOwner) return null;
	const rule = ruleWithUse(driver, "babyIt");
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
	await spendFor(found.driver, found.rule, () => askOrRun(BABY_QUERY, onBabyQuery, { messageId: message.id, by: found.rule.name }), { refused: null });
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
	const driver = driverOf(actor);
	if (!user || !driver?.testUserPermission(user, "OWNER")) return false;
	const held = [...(actor.getFlag(SYSTEM_ID, BABIED_FLAG) ?? []), { message: message.id, result: state.result, added: state.added ?? {}, scene: epochs().scene }];
	await takeBack(actor, state, { [`flags.${SYSTEM_ID}.${BABIED_FLAG}`]: held });
	state.babied = { by: String(by ?? ""), landed: false };
	await rewriteCard(message, actor, state, { line: t("spycraft.vehicleDamage.babyIt.held", { name: actor.name, by: state.babied.by }) });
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
	await rewriteCard(message, actor, state, { line: t("spycraft.vehicleDamage.babyIt.repaired", { name: actor.name }) });
}

/**
 * At a new scene, the critical hits held off since an earlier one land (p193), on the active GM's client.
 */
async function landBabied() {
	if (game.user !== game.users.activeGM) return;
	const scene = epochs().scene;
	// The cards marked landed and the notes saying so, sent together once every vehicle has its harm back.
	const cards = [];
	const notes = [];
	// An unlinked vehicle token keeps its held-off hits on its own actor.
	for (const vehicle of actorsInPlay({ allScenes: true, type: "vehicle" }).filter((actor) => actor.getFlag(SYSTEM_ID, BABIED_FLAG)?.length)) {
		const { due, kept } = babiedDue(vehicle.getFlag(SYSTEM_ID, BABIED_FLAG), scene);
		if (!due.length) continue;
		const harm = due.reduce((total, entry) => harmWith(total, entry.added), vehicle.system.harm);
		await vehicle.update({ "system.harm": harm, [`flags.${SYSTEM_ID}.${BABIED_FLAG}`]: kept });
		for (const entry of due) {
			const babied = flagState(game.messages.get(entry.message), FLAG)?.babied;
			if (babied) cards.push({ _id: entry.message, [`flags.${SYSTEM_ID}.${FLAG}.babied`]: { ...babied, landed: true } });
			notes.push({
				actor: vehicle,
				text: t("spycraft.vehicleDamage.babyIt.lands", { name: vehicle.name, result: t(`spycraft.vehicleDamage.results.${entry.result}`) }),
				options: { mode: "public" }
			});
		}
	}
	if (cards.length) await ChatMessage.implementation.updateDocuments(cards);
	await postNotes(notes);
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
