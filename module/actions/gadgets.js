import { postCheckCard } from "../chat/check-card.js";
import { postNote } from "../chat/cards.js";
import { ATTRIBUTES, SKILLS } from "../config.js";
import { checkTitle, t, warn } from "../i18n.js";
import { THREAT_COST } from "../rules/action-dice.js";
import { checkRanges } from "../rules/checks.js";
import { CHECKS, findCheck } from "../rules/checks-table.js";
import { RESISTANCE_TARGETS } from "../rules/feat-rules.js";
import { housingMax } from "../rules/gear-feats.js";
import {
	ATTACK_TYPES,
	MASKED_SENSORS,
	MINIATURES,
	attackModes,
	empReach,
	empShorts,
	gadgetAttack,
	gadgetNumbers,
	healingAmount,
	loseMechanisms,
	miniatureChanges,
	silenced,
	skillCheckBonus
} from "../rules/gadgets.js";
import { askOrRun } from "../queries.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { feetBetween, tokenCenter } from "./area.js";
import { useCharge } from "./battery.js";
import { chooseOption, confirm, registerCheckSituation } from "./check.js";
import { healTracks, postResult, rollAmount } from "./check-results.js";
import { takeAction } from "./combat-actions.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { wallCover } from "./map-reading.js";
import { cureInjury } from "./medicine.js";
import { brokenUpdate, destroyedUpdate } from "./repair.js";
import { actorToken, targetedActor } from "./scene.js";

/**
 * Gadgets in play (module/rules/gadgets.js, p280–283), from the gear sheet's "In play" part:
 * - each Mechanism shows its gadget's Knowledge DC and Damage save, and a Housing shows its gadget's;
 * - a † Mechanism with no battery is switched on and off here, with a half action (a timed one by its battery);
 * - the Attack Mechanism fires through the attack dialog as a gadget weapon of its own, Healing heals, Regeneration
 *   cures a critical injury, EMP shorts out the devices in reach, Skill check rolls its check, Self-destruct wrecks
 *   the gadget, and a miniature is readied or concealed;
 * - a failed Damage save loses a random Mechanism instead of breaking the gadget, and the Housing goes with the last;
 * - Invisibility makes its wearer invisible while it's on, Silence costs unseen observers' Notice and Search checks,
 *   and a Sensor mask lowers the security sensors of its types (module/actions/security.js).
 */

/** The GM's side of a player's gadget acting on someone else's character or gear. */
const QUERY = `${SYSTEM_ID}.gadgets`;

/** Flags: the weapon an Attack Mechanism fires as, and a miniature that's out (p281). */
const WEAPON_FLAG = "gadget";
const READIED_FLAG = "miniatureOut";

/** An update option: the change is the gadget rules' own, so a failed save isn't taken as the gadget's again. */
const DIRECT = "gadgetDirect";

/* -------------------------------------------- */
/*  The gadget                                   */
/* -------------------------------------------- */

/** @param {Item} item @returns {import("../rules/gadgets.js").MechanismKind|null} */
const kindOf = (item) => (item?.type === "mechanism" ? item.system.mechanism ?? null : null);

/**
 * The Mechanisms built into a Housing.
 * @param {Actor} actor
 * @param {string} key The Housing: an owned item's id, or a Common Item's name.
 * @returns {Item[]}
 */
const mechanismsIn = (actor, key) => (key ? actor.items.filter((item) => item.type === "mechanism" && item.system.housing === key) : []);

/**
 * The gadget an owned item belongs to: a Mechanism's, or the one a Housing holds (p280).
 * @param {Item} item
 * @returns {{key: string, housing: Item|null, name: string, mechanisms: Item[], knowledgeDc: number|null,
 *   save: number|null, max: number|null, count: number, intact: number, destroyed: boolean}|null} Null for an item that
 *   is neither, or a Mechanism in no Housing yet.
 */
export function gadgetOf(item) {
	const actor = item?.parent;
	if (!actor) return null;
	const key = item.type === "mechanism" ? item.system.housing : item.id;
	const mechanisms = mechanismsIn(actor, key);
	if (!mechanisms.length) return null;
	const housing = actor.items.get(key) ?? null;
	const size = mechanisms.map((entry) => entry.system.housingSize).find(Boolean) || housing?.system.sizeCategory || "";
	const listedSave = housing && Number.isFinite(housing.system.save) ? housing.system.save : null;
	const parts = mechanisms.map((entry) => ({
		id: entry.id, key: kindOf(entry)?.key ?? "", power: entry.system.powerValue, save: entry.system.saveBoost, lost: entry.system.lost
	}));
	const readied = mechanisms.some((entry) => MINIATURES.includes(kindOf(entry)?.key) && entry.getFlag(SYSTEM_ID, READIED_FLAG));
	const numbers = gadgetNumbers({ size, listedSave, parts, readied });
	// Micro-Miniaturized fits 1 more Mechanism in each Housing (p199).
	return { key, housing, name: housing?.name ?? key, mechanisms, ...numbers, max: housingMax(numbers.max, actor.system.featEffects ?? {}) };
}

/**
 * What saves when harm makes a character's carried items save (p224): each intact item at its own Damage save, and a
 * gadget once, as its Housing or, in a Common Item, as its first Mechanism, at the gadget's save (p281).
 * @param {Actor} actor
 * @returns {{item: Item, name: string, save: number}[]}
 */
export function saveUnits(actor) {
	const seen = new Set();
	const units = [];
	for (const item of actor.items) {
		if (!("failedSaves" in item.system) || item.system.carried === false || item.system.condition === "destroyed") continue;
		const housing = item.type === "mechanism" ? item.system.housing : "";
		if (housing && (actor.items.has(housing) || seen.has(housing))) continue;
		if (housing) seen.add(housing);
		// Mother Hen raises a Possession's save (p199).
		const save = (gadgetOf(item)?.save ?? (Number(item.system.save) || 0)) + item.system.owned.saveBonus;
		units.push({ item, name: housing ? t("spycraft.gadgets.gadgetIn", { housing }) : item.name, save });
	}
	return units;
}

/* -------------------------------------------- */
/*  Choices made when it's requested             */
/* -------------------------------------------- */

/**
 * The selects an owned Mechanism's sheet shows for what was chosen when it was requested (p281–283).
 * @param {Item} item
 * @returns {{name: string, label: string, hint?: string, value: string, options: {value: string, label: string}[]}[]}
 */
export function mechanismChoices(item) {
	const kind = kindOf(item);
	const actor = item.parent;
	if (!kind?.choice || !actor) return [];
	const none = { value: "", label: t("spycraft.gadgets.chooseNone") };
	const owned = (filter) => actor.items.filter((other) => other.id !== item.id && filter(other)).map((other) => ({ value: other.id, label: other.name }));
	const select = (options, { name = "system.choice", label = "spycraft.gadgets.choice", first = none } = {}) => {
		const value = name === "system.choice" ? item.system.choice : item.system.secondChoice;
		const list = [first, ...options];
		if (value && !list.some((option) => option.value === value)) list.push({ value, label: value });
		return { name, label, hint: `spycraft.gadgets.choiceHints.${kind.choice}`, value, options: list };
	};
	switch (kind.choice) {
		case "attribute": return [select(ATTRIBUTES.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) })))];
		case "skill": return [select(Object.keys(SKILLS).map((key) => ({ value: key, label: t(`spycraft.skills.${key}`) })))];
		case "damageType": return [select(ATTACK_TYPES.map((type) => ({ value: type, label: t(`spycraft.damageTypes.${type}`) })))];
		case "resistance": return [select(Object.entries(RESISTANCE_TARGETS).map(([value, type]) => ({ value, label: t(`spycraft.damageTypes.${type}`) })))];
		case "check": return [select(CHECKS.map((row) => ({ value: `${row.skill}.${row.key}`, label: checkTitle(row.skill, row.key) })))];
		case "shielded": {
			const vehicle = item.name.toLowerCase().includes("vehicle");
			return [select(owned((other) => (vehicle ? other.type === "vehicle" : other.type !== "vehicle")))];
		}
		case "gearPick": return [select(owned((other) => !["vehicle", "mechanism", "upgrade", "ammunition"].includes(other.type)))];
		case "commonItem": {
			const names = [...(actor.system.gear?.commonItems ?? []), ...(actor.system.gear?.missionItems ?? [])];
			return [select(names.map((name) => ({ value: name, label: name })))];
		}
		case "invisible": return [select(owned((other) => other.type !== "mechanism"), { first: { value: "", label: t("spycraft.gadgets.yourself") } })];
		case "sensors": {
			const sensors = Object.keys(MASKED_SENSORS).map((key) => ({ value: key, label: t(`spycraft.gadgets.sensors.${key}`) }));
			return [select(sensors), select(sensors, { name: "system.secondChoice", label: "spycraft.gadgets.secondChoice" })];
		}
		default: return [];
	}
}

/**
 * What a Mechanism's choice reads as, for its sheet.
 * @param {Item} item
 * @returns {string}
 */
function choiceLabel(item) {
	const value = item.system.choice;
	const kind = kindOf(item);
	if (!kind?.choice) return "";
	if (!value) return kind.choice === "invisible" ? t("spycraft.gadgets.yourself") : t("spycraft.gadgets.notChosen");
	const labels = [choiceText(item, kind.choice, value) ?? value];
	if (kind.choice === "sensors" && item.system.secondChoice) labels.push(t(`spycraft.gadgets.sensors.${item.system.secondChoice}`));
	return labels.join(", ");
}

/**
 * The label mechanismChoices gives a chosen value, looked up alone.
 * @param {Item} item
 * @param {string} choice The Mechanism's kind of choice.
 * @param {string} value
 * @returns {string|undefined} Undefined when it isn't one of the options.
 */
function choiceText(item, choice, value) {
	switch (choice) {
		case "attribute": return ATTRIBUTES.includes(value) ? t(`spycraft.attributes.${value}`) : undefined;
		case "skill": return value in SKILLS ? t(`spycraft.skills.${value}`) : undefined;
		case "damageType": return ATTACK_TYPES.includes(value) ? t(`spycraft.damageTypes.${value}`) : undefined;
		case "resistance": return value in RESISTANCE_TARGETS ? t(`spycraft.damageTypes.${RESISTANCE_TARGETS[value]}`) : undefined;
		case "check": {
			const [skill, key] = value.split(".");
			return findCheck(skill, key) ? checkTitle(skill, key) : undefined;
		}
		case "sensors": return value in MASKED_SENSORS ? t(`spycraft.gadgets.sensors.${value}`) : undefined;
		case "commonItem": return value;
		default: return item.parent?.items.get(value)?.name;
	}
}

/* -------------------------------------------- */
/*  The sheet's "In play" part                   */
/* -------------------------------------------- */

/**
 * The gadget section: the gadget's numbers, and each Mechanism's buttons.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function gadgetPlay(item, { editable, button }) {
	const gadget = gadgetOf(item);
	const kind = kindOf(item);
	if (!gadget && !kind) return null;
	const lines = [];
	const buttons = [];
	if (gadget) {
		lines.push(t("spycraft.gadgets.summary", {
			housing: gadget.name, count: gadget.intact, max: gadget.max ?? "?",
			dc: gadget.knowledgeDc ?? "—", save: gadget.save === null ? "—" : `+${gadget.save}`
		}));
		if (gadget.destroyed) lines.push(t("spycraft.gadgets.destroyedLine"));
	} else if (kind) lines.push(t("spycraft.gadgets.noHousing"));
	if (!kind) return { lines, buttons };
	if (item.system.lost) {
		lines.push(t("spycraft.gadgets.lostLine"));
		if (game.user.isGM) buttons.push(button("restoreMechanism", "spycraft.gadgets.restore", "fa-solid fa-rotate-left"));
		return { lines, buttons };
	}
	if (kind.choice) lines.push(t("spycraft.gadgets.chosen", { choice: choiceLabel(item) }));
	const working = editable && item.system.condition === "intact" && !item.system.disabled;
	// A † Mechanism with a timed battery switches with it (module/actions/battery.js); one with none, here.
	if (kind.standing && !item.system.batteryLife) {
		lines.push(t(item.system.power.on ? "spycraft.gadgets.on" : "spycraft.gadgets.off"));
		if (working) buttons.push(button("switchGadget", item.system.power.on ? "spycraft.gadgets.switchOff" : "spycraft.gadgets.switchOn", "fa-solid fa-power-off"));
	}
	if (!working) return { lines, buttons };
	switch (kind.key) {
		case "attack":
			for (const mode of attackModes(item.system.powerValue, item.system.range)) {
				buttons.push(button("fireGadget", `spycraft.gadgets.fire.${mode}`, mode === "direct" ? "fa-solid fa-crosshairs" : "fa-solid fa-burst", { value: mode }));
			}
			break;
		case "healing": buttons.push(button("healGadget", "spycraft.gadgets.heal", "fa-solid fa-kit-medical")); break;
		case "regeneration": buttons.push(button("regenerateGadget", "spycraft.gadgets.regenerate", "fa-solid fa-dna")); break;
		case "emp": buttons.push(button("pulseGadget", "spycraft.gadgets.pulse", "fa-solid fa-bolt")); break;
		case "skillCheck": buttons.push(button("gadgetCheck", "spycraft.gadgets.makeCheck", "fa-solid fa-dice-d20")); break;
		case "selfDestruct": buttons.push(button("selfDestruct", "spycraft.gadgets.selfDestruct", "fa-solid fa-explosion")); break;
		case "commonItemMiniature":
		case "gearPickMiniature": {
			const out = Boolean(item.getFlag(SYSTEM_ID, READIED_FLAG));
			lines.push(t(out ? "spycraft.gadgets.miniatureOut" : "spycraft.gadgets.miniatureIn"));
			buttons.push(button("readyMiniature", out ? "spycraft.gadgets.conceal" : "spycraft.gadgets.ready", "fa-solid fa-up-right-and-down-left-from-center"));
			break;
		}
	}
	return { lines, buttons };
}

/**
 * Switch a † Mechanism with no battery on or off: a half action (p280).
 * @param {Item} item
 */
async function switchGadget(item) {
	await takeAction(item.parent, "half");
	await item.update({ "system.power.on": !item.system.power.on });
}

/**
 * Put a lost Mechanism back, the GC's undo.
 * @param {Item} item
 */
async function restoreMechanism(item) {
	if (!game.user.isGM) return;
	await item.update({ "system.lost": false }, { [DIRECT]: true });
}

/* -------------------------------------------- */
/*  Attack (p281)                                */
/* -------------------------------------------- */

/**
 * The weapon an Attack Mechanism fires as, made or brought up to date for the mode: a gadget weapon (no proficiency
 * needed, Dex) dealing its dice of the chosen type at its range increment, or a cone or radius blast.
 * @param {Item} item The Mechanism.
 * @param {"direct"|"cone"|"radius"} mode
 * @returns {Promise<Item|null>}
 */
async function attackWeapon(item, mode) {
	const actor = item.parent;
	const attack = gadgetAttack({ power: item.system.powerValue, range: item.system.range, mode, type: item.system.choice || "lethal" });
	if (!attack) return null;
	const system = {
		category: "gadget", damage: attack.damage, range: attack.increment ? `${attack.increment} ft.` : "",
		qualities: attack.blastFeet ? `BLS (${attack.blastFeet} ft.)` : "", caliber: item.system.caliber, carried: true, sizeHands: "", ready: "drawn",
		source: item.system.source,
		// A cone blast spreads from the attacker, as beehive rounds do (module/actions/area.js attackArea).
		rules: mode === "cone" ? [{ kind: "effect", key: "coneBlast", value: true, when: { item: true } }] : []
	};
	const flags = { [SYSTEM_ID]: { [WEAPON_FLAG]: { mechanism: item.id, mode } } };
	const name = t("spycraft.gadgets.weaponName", { name: item.name });
	const existing = actor.items.find((other) => other.type === "weapon" && other.getFlag(SYSTEM_ID, WEAPON_FLAG)?.mechanism === item.id);
	if (existing) {
		await existing.update({ name, system, flags });
		return existing;
	}
	const [created] = await actor.createEmbeddedDocuments("Item", [{ name, type: "weapon", img: item.img, system, flags }]);
	return created ?? null;
}

/**
 * Fire an Attack Mechanism (p281): the damage type must be chosen, its use is spent (and given back if the attack is
 * called off), and a blast destroys the gadget.
 * @param {Item} item The Mechanism.
 * @param {string} [mode="direct"]
 * @returns {Promise<ChatMessage|null>}
 */
async function fireGadget(item, mode = "direct") {
	if (!item.system.choice) return warn("spycraft.gadgets.chooseFirst", { item: item.name });
	const weapon = await attackWeapon(item, mode || "direct");
	if (!weapon) return null;
	const { rollAttack } = await import("./attack.js");
	return fireGadgetWeapon(item.parent, weapon, rollAttack);
}

/**
 * The attack dialog's side of a gadget weapon (module/actions/attack.js rollAttack): its Mechanism's use first, then
 * the attack, and a blast's gadget destroyed after.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {Function} rollAttack
 * @returns {Promise<ChatMessage|null>}
 */
export async function fireGadgetWeapon(actor, weapon, rollAttack) {
	const link = weapon.getFlag(SYSTEM_ID, WEAPON_FLAG);
	const item = actor.items.get(link?.mechanism);
	if (!item || item.system.condition !== "intact") return warn("spycraft.gadgets.gone", { item: weapon.name });
	const before = foundry.utils.deepClone(item.system.power);
	if (!(await useCharge(item))) return null;
	const message = await rollAttack(actor, { weapon: weapon.id, gadget: true });
	if (!message) {
		await item.update({ "system.power": before });
		return null;
	}
	if (link.mode && link.mode !== "direct") await destroyGadget(item, t("spycraft.gadgets.blastSpent"));
	return message;
}

/* -------------------------------------------- */
/*  Healing and Regeneration (p282–283)          */
/* -------------------------------------------- */

/** @param {Actor} actor @returns {Actor} The character targeted, or the user. */
const patientFor = (actor) => targetedActor() ?? actor;

/**
 * Heal the character targeted, or the user (p282): wound points equal to the Power Rating and 1d8 vitality points a
 * Power Rating. It takes 1 minute and has the Concentration tag.
 * @param {Item} item
 */
async function healGadget(item) {
	const amount = healingAmount(item.system.powerValue);
	if (!amount) return null;
	const patient = patientFor(item.parent);
	if (!(await useCharge(item))) return null;
	const rolls = [];
	const vitality = await rollAmount(amount.vitality, rolls);
	const request = { action: "heal", actor: patient.uuid, vitality, wounds: amount.wounds };
	const lines = await askOrRun(QUERY, answer, request, { local: game.user.isGM || patient.isOwner });
	return postResult(item.parent, item.name, [t("spycraft.gadgets.healTime"), ...(lines ?? [])], rolls);
}

/**
 * Cure 1 of the targeted character's critical injuries, or the user's (p283). It takes 1 minute and concentration.
 * @param {Item} item
 */
async function regenerateGadget(item) {
	const patient = patientFor(item.parent);
	const injuries = patient.system.injuries ?? [];
	if (!injuries.length) return warn("spycraft.gadgets.noInjuries", { name: patient.name });
	const choice = injuries.length === 1 ? "0" : await chooseOption({
		title: item.name, label: t("spycraft.gadgets.injury"),
		options: injuries.map((injury, index) => ({ value: String(index), label: t(`spycraft.injuries.${injury.key}`) }))
	});
	if (choice === null || choice === undefined || choice === "") return null;
	if (!(await useCharge(item))) return null;
	const request = { action: "regenerate", actor: patient.uuid, index: Number(choice), key: injuries[Number(choice)]?.key };
	const lines = await askOrRun(QUERY, answer, request, { local: game.user.isGM || patient.isOwner });
	return postResult(item.parent, item.name, [t("spycraft.gadgets.healTime"), ...(lines ?? [])]);
}

/* -------------------------------------------- */
/*  EMP (p281)                                   */
/* -------------------------------------------- */

/**
 * Whether an item is an electronic device or magnetic media an EMP reaches: a Mechanism, a computer or program, an
 * Electronic pick, or anything that runs on a battery.
 * @param {Item} item
 * @returns {boolean}
 */
const electronic = (item) => item.type === "mechanism"
	|| (item.type === "gear" && (item.system.pickCategory === "E" || item.system.category === "E" || item.system.computer || item.system.software))
	|| Boolean(item.system?.batteryLife);

/**
 * The ids of an actor's items an EMP hardening Mechanism shields, with every Mechanism of a shielded Housing (p281).
 * @param {Actor} actor
 * @returns {Set<string>}
 */
function hardenedOn(actor) {
	const shielded = new Set(actor.items.filter((item) => kindOf(item)?.key === "empHardening" && item.system.condition === "intact" && item.system.choice)
		.map((item) => item.system.choice));
	for (const item of actor.items) if (item.type === "mechanism" && shielded.has(item.system.housing)) shielded.add(item.id);
	return shielded;
}

/**
 * Set off an EMP (p281): within its reach, every electronic device and magnetic media without a Power Rating shorts
 * out, and each with one on a d10 at or above it, unless EMP-hardened. Shorted items are broken until repaired.
 * Vehicles in reach are left to the GC.
 * @param {Item} item
 */
async function pulseGadget(item) {
	const actor = item.parent;
	const token = actorToken(actor);
	if (!token?.parent) return warn("spycraft.gadgets.noToken", { name: actor.name });
	const reach = empReach(item.system.range);
	const rolls = [];
	let feet = reach.feet;
	if (reach.formula) {
		const roll = await new Roll(reach.formula).evaluate();
		rolls.push(roll);
		feet = roll.total;
	}
	if (!(await useCharge(item))) return null;
	await takeAction(actor, "half");
	const scene = token.parent;
	const from = tokenCenter(token);
	const within = scene.tokens.filter((other) => other.actor && feetBetween(scene, from, tokenCenter(other)) <= (feet ?? 0) + 1e-6);
	const lines = [t("spycraft.gadgets.empReach", { feet })];
	const shorted = [];
	const vehicles = [];
	for (const other of within) {
		const target = other.actor;
		if (target.type === "vehicle") {
			vehicles.push(target.name);
			continue;
		}
		const hardened = hardenedOn(target);
		for (const device of target.items.filter((entry) => entry.id !== item.id && electronic(entry) && entry.system.condition === "intact")) {
			const power = Number.isFinite(device.system.powerValue) ? device.system.powerValue : null;
			let roll;
			if (power !== null && !hardened.has(device.id)) {
				const die = await new Roll("1d10").evaluate();
				rolls.push(die);
				roll = die.total;
			}
			const shorts = empShorts({ power, roll, hardened: hardened.has(device.id) });
			if (shorts) shorted.push(device.uuid);
			lines.push(t(hardened.has(device.id) ? "spycraft.gadgets.empHardened" : shorts ? "spycraft.gadgets.empShorted" : "spycraft.gadgets.empHolds", {
				name: target.name, item: device.name, roll: roll ?? "—", pr: power ?? "—"
			}));
		}
	}
	if (vehicles.length) lines.push(t("spycraft.gadgets.empVehicles", { names: vehicles.join(", ") }));
	if (shorted.length) await askOrRun(QUERY, answer, { action: "short", items: shorted });
	return postResult(actor, item.name, lines, rolls);
}

/* -------------------------------------------- */
/*  Skill check (p283)                           */
/* -------------------------------------------- */

/**
 * The Skill check Mechanism's check (p283): its own bonus of 4 a Power Rating rather than the user's, no result cap,
 * and its Gear and Gear Only tags ignored.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
async function gadgetCheck(item) {
	const [skill, check] = String(item.system.choice ?? "").split(".");
	const row = skill && check ? findCheck(skill, check) : null;
	if (!row) return warn("spycraft.gadgets.chooseFirst", { item: item.name });
	if (!(await useCharge(item))) return null;
	const bonus = skillCheckBonus(item.system.powerValue);
	const ranges = checkRanges({ baseError: row.error ?? undefined });
	const roll = await new Roll("1d20").evaluate();
	return postCheckCard(item.parent, {
		actor: item.parent.uuid, skill, check, attribute: "", focus: "", mode: "active", untrained: false,
		bonus, modifiers: [{ label: "gear", name: item.name, value: bonus, applied: true }], cap: null,
		threat: ranges.threat, error: ranges.error, hailMaryCost: 0, boostable: true, threatCost: THREAT_COST,
		natural: roll.total, take: 0, dc: null, reason: t("spycraft.gadgets.checkReason", { item: item.name })
	}, roll);
}

/* -------------------------------------------- */
/*  Self-destruct, lost Mechanisms               */
/* -------------------------------------------- */

/**
 * Destroy a gadget: every Mechanism lost and the Housing destroyed (p281, p283).
 * @param {Item} item One of its Mechanisms.
 * @param {string} [why]
 */
async function destroyGadget(item, why = "") {
	const actor = item.parent;
	const gadget = gadgetOf(item);
	const mechanisms = gadget?.mechanisms ?? [item];
	await actor.updateEmbeddedDocuments("Item", [...mechanisms.map((entry) => ({ _id: entry.id, "system.lost": true })), ...housingDestroyed(gadget?.housing)],
		{ [DIRECT]: true });
	if (why) await postNote(actor, why);
}

/**
 * The update that destroys a gadget's Housing with its last Mechanism (p281), as a list of 0 or 1.
 * @param {Item|null|undefined} housing
 * @returns {object[]}
 */
const housingDestroyed = (housing) => (housing && "failedSaves" in housing.system ? [{ _id: housing.id, ...destroyedUpdate(housing) }] : []);

/**
 * Set off a Self-destruct Mechanism (p283): the Housing and every Mechanism are destroyed. The remnants model's flash
 * is obvious within 30 ft., and working out the gadget from what's left is a 3-Challenge Complex Analysis/Forensics
 * Task against the Housing's Notice/Search DC; the traceless model leaves nothing.
 * @param {Item} item
 */
async function selfDestruct(item) {
	if (!(await confirm(item.name, t("spycraft.gadgets.selfDestructConfirm")))) return null;
	const traceless = item.name.toLowerCase().includes("traceless");
	const gadget = gadgetOf(item);
	await destroyGadget(item);
	return postResult(item.parent, item.name, [
		t("spycraft.gadgets.selfDestructed", { housing: gadget?.name ?? item.name }),
		t(traceless ? "spycraft.gadgets.traceless" : "spycraft.gadgets.remnants")
	]);
}

/**
 * A gadget's failed Damage saves lose it Mechanisms instead (p281): 1 at random a failure, the Housing destroyed with
 * the last. Run on the client that made the update.
 * @param {Actor} actor
 * @param {Item[]} mechanisms The gadget's.
 * @param {number} failures
 * @param {Item|null} housing
 */
async function loseTo(actor, mechanisms, failures, housing) {
	const intact = mechanisms.filter((entry) => !entry.system.lost);
	const { lost, destroyed } = loseMechanisms(intact.map((entry) => entry.id), failures);
	if (!lost.length) return;
	await actor.updateEmbeddedDocuments("Item", [...lost.map((id) => ({ _id: id, "system.lost": true })), ...(destroyed ? housingDestroyed(housing) : [])],
		{ [DIRECT]: true });
	const names = lost.map((id) => actor.items.get(id)?.name ?? id).join(", ");
	await postNote(actor, t(destroyed ? "spycraft.gadgets.lostAll" : "spycraft.gadgets.lostSome", {
		housing: housing?.name ?? mechanisms[0]?.system.housing ?? "", names
	}));
}

/**
 * A failed Damage save on a Housing that holds Mechanisms, or on a Mechanism, is the gadget's (p281): the save's
 * failures are taken off the update and lose Mechanisms instead.
 * @param {Item} item
 * @param {object} changes
 * @param {object} options
 */
function onPreUpdateItem(item, changes, options) {
	if (options?.[DIRECT] || !item.parent || !("failedSaves" in (item.system ?? {}))) return;
	const next = foundry.utils.getProperty(changes, "system.failedSaves");
	if (next === undefined) return;
	const failures = Number(next) - (item.system.failedSaves ?? 0);
	if (!(failures > 0)) return;
	const actor = item.parent;
	// A Mechanism built into no Housing yet isn't a gadget, and saves as any item does.
	const key = item.type === "mechanism" ? item.system.housing : item.id;
	const mechanisms = mechanismsIn(actor, key);
	if (!mechanisms.some((entry) => !entry.system.lost)) return;
	foundry.utils.setProperty(changes, "system.failedSaves", item.system.failedSaves ?? 0);
	const housing = actor.items.get(key) ?? null;
	loseTo(actor, mechanisms, failures, housing).catch((error) => console.error(error));
}

/* -------------------------------------------- */
/*  Miniatures (p281)                            */
/* -------------------------------------------- */

/**
 * Ready or conceal a miniature Common Item or gear pick: 1 full action, or a full action a Caliber for a gear pick
 * (p281). While it's out the Housing can't be used and the Knowledge DC is halved.
 * @param {Item} item
 */
async function readyMiniature(item) {
	const out = Boolean(item.getFlag(SYSTEM_ID, READIED_FLAG));
	const picked = item.parent.items.get(item.system.choice);
	const { readyActions: actions } = miniatureChanges({ key: kindOf(item)?.key, caliber: picked?.system.caliber ?? item.system.caliber ?? 1 });
	// More than a full action takes the whole round, a round at a time, as setting a charge does; the card says how many.
	await takeAction(item.parent, actions > 1 ? "round" : "full");
	await item.setFlag(SYSTEM_ID, READIED_FLAG, !out);
	return postResult(item.parent, item.name, [t(out ? "spycraft.gadgets.concealed" : "spycraft.gadgets.readied", {
		item: picked?.name ?? (item.system.choice || item.name), actions
	})]);
}

/* -------------------------------------------- */
/*  Invisibility, Silence and Sensor mask        */
/* -------------------------------------------- */

/**
 * The active † Mechanisms of a kind a character carries, switched on and working.
 * @param {Actor|null} actor
 * @param {string} key
 * @returns {Item[]}
 */
function activeMechanisms(actor, key) {
	return (actor?.items ?? []).filter((item) => kindOf(item)?.key === key && item.system.condition === "intact" && !item.system.idle
		&& item.system.carried !== false);
}

/**
 * Keep a wearer's invisible status in step with their Invisibility Mechanism (p283, p344): on while one aimed at
 * themselves is on, off once none is. Run on the client that changed the Mechanism.
 * @param {Item} item
 */
async function syncInvisible(item) {
	const actor = item.parent;
	if (!actor || kindOf(item)?.key !== "invisibility" || !actor.isOwner) return;
	const on = activeMechanisms(actor, "invisibility").some((entry) => !entry.system.choice);
	const has = actor.statuses.has("invisible");
	if (on && !has) await addStatus(actor, "invisible");
	else if (!on && has && item.system.choice === "") await removeStatuses(actor, ["invisible"]);
}

/**
 * Silence against an observer's Notice or Search check (p283): when walls hide the silenced character from the
 * observer, twice its Power Rating off the check and that much error range.
 * @param {Actor} actor The observer.
 * @param {{aimedAt: Actor|null}} context
 */
async function silenceSituation(actor, { aimedAt }) {
	const silencers = activeMechanisms(aimedAt, "silence").filter((item) => !item.system.choice);
	if (!silencers.length || aimedAt === actor) return null;
	const cover = wallCover(actorToken(actor), actorToken(aimedAt));
	if (cover !== 4) return null;
	const best = Math.max(...silencers.map((item) => item.system.powerValue ?? 0));
	const { modifier, error } = silenced(best);
	return { modifier, error, reason: t("spycraft.gadgets.silenced", { name: aimedAt.name }) };
}

/**
 * The Power Rating a character's Sensor mask takes off a security sensor of one of its types (p283), the best of
 * those switched on; 0 for none.
 * @param {Actor|null} actor
 * @param {string} sensor A Table 7.9 sensor key (module/rules/security.js).
 * @returns {number}
 */
export function sensorMaskAgainst(actor, sensor) {
	const masks = activeMechanisms(actor, "sensorMask")
		.filter((item) => [item.system.choice, item.system.secondChoice].some((type) => type && MASKED_SENSORS[type] === sensor));
	return masks.length ? Math.max(...masks.map((item) => item.system.powerValue ?? 0)) : 0;
}

/* -------------------------------------------- */
/*  The GM's side                                */
/* -------------------------------------------- */

/**
 * Do what a player's gadget does to someone else's character or gear, on the GM's client.
 * @param {object} data
 * @param {{user: User}} _context
 * @returns {Promise<string[]|boolean>}
 */
async function answer(data, _context) {
	switch (data?.action) {
		case "heal": {
			const patient = await fromUuid(data.actor);
			if (!patient) return [];
			return healTracks(patient, { vitality: data.vitality, wounds: data.wounds }, [], { lines: "spycraft.gadgets.healed", data: { name: patient.name } });
		}
		case "regenerate": {
			const patient = await fromUuid(data.actor);
			if (patient?.system.injuries?.[data.index]?.key !== data.key) return [];
			await cureInjury(patient, data.index);
			return [t("spycraft.gadgets.regenerated", { name: patient.name, injury: t(`spycraft.injuries.${data.key}`) })];
		}
		case "short": {
			// One update an actor, all at once.
			const devices = (await Promise.all((data.items ?? []).map((uuid) => fromUuid(uuid))))
				.filter((device) => device && "failedSaves" in device.system);
			const byActor = Map.groupBy(devices, (device) => device.parent);
			await Promise.all([...byActor].map(([actor, items]) => (actor
				? actor.updateEmbeddedDocuments("Item", items.map((device) => ({ _id: device.id, ...brokenUpdate(device) })), { [DIRECT]: true })
				: Promise.all(items.map((device) => device.update(brokenUpdate(device), { [DIRECT]: true }))))));
			return true;
		}
		default: return false;
	}
}

/** Called during init. */
export function registerGadgets() {
	CONFIG.queries[QUERY] = answer;
	registerGearPlay("gadget", {
		order: 5, context: gadgetPlay,
		actions: { switchGadget, restoreMechanism, fireGadget, healGadget, regenerateGadget, pulseGadget, gadgetCheck, selfDestruct, readyMiniature }
	});
	for (const row of CHECKS.filter((entry) => ["notice", "search"].includes(entry.skill))) {
		registerCheckSituation(`${row.skill}.${row.key}`, silenceSituation, { quick: true });
	}
	Hooks.on("preUpdateItem", onPreUpdateItem);
	Hooks.on("updateItem", (item, changes, _options, userId) => {
		if (userId !== game.user.id || item.type !== "mechanism") return;
		if (foundry.utils.hasProperty(changes, "system.power") || foundry.utils.hasProperty(changes, "system.lost") || foundry.utils.hasProperty(changes, "system.choice")
			|| "carried" in (changes.system ?? {})) syncInvisible(item).catch((error) => console.error(error));
	});
}
