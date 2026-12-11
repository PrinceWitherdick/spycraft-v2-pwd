import { postNote } from "../chat/cards.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";
import { registerCardNotes } from "../chat/check-card.js";
import { compareText, t } from "../i18n.js";
import { DC_TABLES, cardReading } from "../rules/dc-tables.js";
import { arrivalTime } from "../rules/friends.js";
import { JUMP_ROWS, TRADED_FLAG, TRADE_IN_FAMILIAR, TRADE_IN_HOURS, TRADE_IN_KEPT, jumpRow, tradeInChoices, vehicleJumpFeet } from "../rules/wheels.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption, registerCheckSituation } from "./check.js";
import { refuse } from "./check-results.js";
import { abilityClass, dueCardFlag, sendLater } from "./companions.js";
import { storedTable } from "./dc-tables.js";
import { familiarPicksOf } from "./drivers.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { vehicleAboard } from "./vehicle-qualities.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * M99: spare keys and long jumps, the Foundry side (module/rules/wheels.js).
 * - A vehicle's jump (p127): Table 2.28's stunt group has two jump rows, by the run-up. A Maneuver check made at the
 *   controls of a vehicle or mount with one of them picked keeps the vehicle's MPH and the driver's Get Radical! (p194),
 *   and its card says how far the vehicle clears on a success.
 * - Spare Keys (Wheelman, p54), an action rule's `spareKeys`: the Wheelman picks a familiar vehicle or mount that was
 *   lost, killed or destroyed, and an identical replacement is on its way, 1d4 hours off. It arrives beside them through
 *   module/actions/companions.js (a request's `copy`), familiar in the lost one's place.
 * - It's All Relative's eased focus (p83) is a rule of the vehicle's (module/actions/vehicle-qualities.js).
 */

/** The Maneuver checks made at the controls of a vehicle or mount, which may jump it (p127). */
const VEHICLE_MANEUVERS = Object.freeze(DC_TABLES.maneuver.checks.filter((key) => key !== "athletics.maneuverFoot"));

/** Spare Keys' hours to fetch the replacement (p54). */
const SPARE_KEYS_HOURS = "1d4";

/* -------------------------------------------- */
/*  Jumping a vehicle (p127)                     */
/* -------------------------------------------- */

/**
 * A Maneuver check's jump: with a jump row picked from its table, the speed of the vehicle the roller drives and their
 * Get Radical!, for the card. Nothing on foot, or without a jump.
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 * @returns {object|null}
 */
function jumpSituation(actor, { form, request }) {
	const saved = request ? null : storedTable(form?.dcTable);
	if (saved?.name !== "maneuver" || !jumpRow(saved.picks)) return null;
	const aboard = vehicleAboard(actor);
	if (!aboard?.driver) return null;
	return {
		state: {
			vehicleJump: {
				vehicle: aboard.vehicle.name, speed: aboard.vehicle.system.currentMph ?? 0,
				bonus: Math.max(0, Number(actor.system?.featEffects?.vehicleJumpBonus) || 0)
			}
		}
	};
}

/**
 * The card's line: how far the vehicle clears, on a success.
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function jumpNotes(state, outcome) {
	const jump = state?.vehicleJump;
	const row = jump ? jumpRow(cardReading(state, "maneuver")?.picks) : null;
	if (!row || !outcome?.success || state.dc == null) return [];
	if (!(jump.speed > 0)) return [t("spycraft.wheels.jump.standing", { vehicle: jump.vehicle })];
	const feet = vehicleJumpFeet({ speed: jump.speed, straight: JUMP_ROWS[row], margin: outcome.result - state.dc, bonus: jump.bonus });
	return [t(jump.bonus ? "spycraft.wheels.jump.clearsFarther" : "spycraft.wheels.jump.clears", { vehicle: jump.vehicle, feet, mph: jump.speed, bonus: jump.bonus })];
}

/* -------------------------------------------- */
/*  Spare Keys (p54)                             */
/* -------------------------------------------- */

/**
 * The vehicle a uuid names, if it can be had at once.
 * @param {string} uuid
 * @returns {Actor|null}
 */
function vehicleOf(uuid) {
	try {
		const found = fromUuidSync(uuid);
		return found?.type === "vehicle" ? found : null;
	} catch {
		return null;
	}
}

/**
 * Ask which familiar vehicle or mount was lost, killed or destroyed. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{vehicle: Actor, cls: Item}|false>}
 */
async function prepareSpareKeys(actor, rule) {
	const cls = abilityClass(actor, rule);
	if (!cls) return false;
	const vehicles = familiarPicksOf(actor).map(vehicleOf).filter(Boolean);
	if (!vehicles.length) return refuse("spycraft.wheels.spareKeys.none", { name: actor.name });
	const choice = await chooseOption({
		title: rule.label || rule.name,
		label: t("spycraft.wheels.spareKeys.pick"),
		hint: rule.text,
		options: vehicles.map((vehicle) => ({
			value: vehicle.uuid,
			label: vehicle.system.state === "destroyed" ? t("spycraft.wheels.spareKeys.destroyed", { name: vehicle.name }) : vehicle.name
		}))
	});
	const vehicle = choice ? vehicles.find((entry) => entry.uuid === choice) : null;
	return vehicle ? { vehicle, cls } : false;
}

/**
 * Send for the replacement, 1d4 hours off, and say so.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{vehicle: Actor, cls: Item}} state
 * @returns {Promise<boolean>}
 */
async function runSpareKeys(actor, _rule, { vehicle, cls }) {
	const roll = await new Roll(SPARE_KEYS_HOURS).evaluate();
	const id = foundry.utils.randomID();
	const request = {
		kind: "spareKeys", resource: cls.uuid, owner: actor.uuid, copy: vehicle.uuid, name: vehicle.name, lasts: "kept",
		familiar: { replaces: vehicle.uuid, stage: Math.max(1, Number(actor.system?.featEffects?.familiarBonus) || 1) }
	};
	if (!(await sendLater(request, { id, at: arrivalTime(game.time.worldTime, roll.total), label: vehicle.name }))) {
		await postNote(actor, t("spycraft.wheels.spareKeys.notSent", { name: actor.name, vehicle: vehicle.name }));
		return false;
	}
	await postNote(actor, t("spycraft.wheels.spareKeys.coming", { name: actor.name, vehicle: vehicle.name, hours: roll.total }),
		{ rolls: [roll], flags: dueCardFlag(actor, id) });
	return true;
}

/* -------------------------------------------- */
/*  Trade-In (p54; M126)                         */
/* -------------------------------------------- */

/**
 * The agent's vehicle picks they may trade in: those whose vehicle they picked as familiar this mission, by name.
 * @param {Actor} actor
 * @returns {Item[]}
 */
function tradeable(actor) {
	const familiar = new Set(familiarPicksOf(actor).map(vehicleOf).filter(Boolean).map((vehicle) => vehicle.name));
	return actor.items.filter((item) => item.type === "vehicle" && familiar.has(item.name) && !item.getFlag(SYSTEM_ID, TRADED_FLAG));
}

/**
 * Ask which familiar vehicle goes back, and which vehicle of no higher Caliber replaces it. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{item: Item, replacement: string}|false>}
 */
async function prepareTradeIn(actor, rule) {
	const picks = tradeable(actor);
	if (!picks.length) return refuse("spycraft.wheels.tradeIn.none", { name: actor.name });
	const chosen = picks.length === 1 ? picks[0].id : await chooseOption({
		title: rule.label || rule.name, label: t("spycraft.wheels.tradeIn.pick"), hint: rule.text,
		options: picks.map((item) => ({ value: item.id, label: item.name }))
	});
	const item = chosen ? actor.items.get(chosen) : null;
	if (!item) return false;
	const { packEntries } = await import("../apps/pack-entries.js");
	const entries = (await packEntries("vehicles", ["system.caliber"], ["vehicle"])).map((entry) => ({ ...entry, caliber: entry.system?.caliber }));
	const options = tradeInChoices(entries, item.system.caliber).sort((a, b) => compareText(a.name, b.name));
	if (!options.length) return refuse("spycraft.wheels.tradeIn.noReplacement");
	const replacement = await chooseOption({
		title: rule.label || rule.name, label: t("spycraft.wheels.tradeIn.replacement", { caliber: item.system.caliber }),
		options: options.map((entry) => ({ value: entry.uuid, label: entry.name }))
	});
	return replacement ? { item, replacement } : false;
}

/**
 * Hand the vehicle back and take the replacement (p54): a mission pick goes, its pick regained; the agent's own
 * vehicle is set aside until the mission ends. The replacement is a mission pick, ready in 1 hour where the agent
 * chooses, and familiar to them.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{item: Item, replacement: string}} state
 */
async function runTradeIn(actor, _rule, { item, replacement }) {
	const source = await fromUuid(replacement);
	if (!source) return false;
	const kept = TRADE_IN_KEPT.includes(item.system.pick?.source);
	const mission = epochs().mission;
	const data = source.toObject();
	delete data._id;
	foundry.utils.setProperty(data, "system.pick", { ...(data.system.pick ?? {}), source: "mission", category: item.system.pick?.category ?? "" });
	foundry.utils.setProperty(data, `flags.${SYSTEM_ID}.${TRADED_FLAG}Ready`, game.time.worldTime + TRADE_IN_HOURS * 3600);
	if (kept) await item.update({ [`flags.${SYSTEM_ID}.${TRADED_FLAG}`]: { mission }, "system.carried": false });
	else await item.delete();
	await actor.createEmbeddedDocuments("Item", [data]);
	await actor.setFlag(SYSTEM_ID, TRADE_IN_FAMILIAR, { name: data.name, mission });
	await postNote(actor, t(kept ? "spycraft.wheels.tradeIn.doneKept" : "spycraft.wheels.tradeIn.done", {
		name: actor.name, old: item.name, vehicle: data.name, hours: TRADE_IN_HOURS
	}));
	return true;
}

/**
 * End Mission gives back the vehicles traded in from the agent's own gear (p54).
 * @param {Actor} actor
 * @returns {object[]} Item updates.
 */
export const tradedInReturns = (actor) => actor.items.filter((item) => item.getFlag(SYSTEM_ID, TRADED_FLAG))
	.map((item) => ({ _id: item.id, ...deletionUpdate(`flags.${SYSTEM_ID}.${TRADED_FLAG}`), "system.carried": true }));

/** Called during init. */
export function registerWheels() {
	registerActionPart({ field: "tradeIn", posts: true, prepare: prepareTradeIn, run: runTradeIn });
	// End Mission gives back each agent's traded-in vehicle (Trade-In, p54; M126).
	registerMissionEnd(({ agents }) => Promise.all(agents.map((actor) => {
		const back = tradedInReturns(actor);
		return back.length ? actor.updateEmbeddedDocuments("Item", back) : null;
	})), { order: MISSION_END_ORDER.tradeIns });
	for (const key of VEHICLE_MANEUVERS) registerCheckSituation(key, jumpSituation, { everyRoll: true });
	registerCardNotes(jumpNotes);
	registerActionPart({ field: "spareKeys", posts: true, prepare: prepareSpareKeys, run: runSpareKeys });
}
