import { registerTaskKind, postTaskCard } from "../chat/task-card.js";
import { t, warn } from "../i18n.js";
import { COVERT_KINDS, SECURITY_DRONE, agentDeviceLimit, agentDevices, antidoteWorks, POISON_FLAG, pickPoison, poisonStock, unmaskTask } from "../rules/covert-gear.js";
import { dossierCut } from "../rules/gear-feats.js";
import { BLOWN_FLAG } from "../rules/identities.js";
import { ALTERNATE_IDENTITY } from "../rules/npc-qualities.js";
import { SYSTEM_ID } from "../system-id.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { askOrRun } from "../queries.js";
import { askFields, chooseOption, confirm, registerCheckSituation } from "./check.js";
import { loadWeapon } from "./weapon-contagions.js";
import { DOSABLE_STATUSES } from "../rules/contagions.js";
import { postResult } from "./check-results.js";
import { sendFor, sentBy } from "./companions.js";
import { contagionName, exposeTo, runningContagions, treatContagion } from "./hazards.js";
import { actorToken, targetedActor } from "./scene.js";
import { deviceState, moveDevice, pickDeviceSpot, placeDevice } from "./security.js";
import { unmaskRefused } from "./identities.js";
import { currentThreatLevel } from "./threat-level.js";
import { tokenCenter } from "./area.js";

/**
 * Security and Tradecraft picks in play (module/rules/covert-gear.js, p285–290), from the gear sheet's "In play" part:
 * - a Security Device is set up where its owner stands, any device whose XP reward multiplier is no more than half the
 *   Threat Level, at the pick's Power Rating; it catches NPCs, not the team, and its owner may move it (module/actions/security.js);
 * - a security drone, a Tier III standard NPC, comes to its owner (module/actions/companions.js);
 * - a Poison pick's 3 doses go into the character targeted, and its 3 antidotes cure that poison alone;
 * - the GC looks into a cover identity with a Complex Investigation/Research Task, which blows it once complete.
 * An NPC in its alternate identity raises the DC of checks aimed at it to see through it by 10 (p448).
 */

/**
 * Flags: the device a Security Device pick set up (its card's id) and which device it
 * is. A cover identity blown is BLOWN_FLAG (module/rules/identities.js).
 */
const DEVICE_FLAG = "placedDevice";
const DEVICE_KEY_FLAG = "placedDeviceKey";

/** The GM's side of a player's poison, antidote or device. */
const QUERY = `${SYSTEM_ID}.covertGear`;

/** How a dose may go in (p337). */
const DELIVERIES = Object.freeze(["ingestion", "injury", "contact", "inhalation"]);

/** A dose choice that loads a weapon, followed by its id (M117), and then this when it's a contact dose (M150). */
const WEAPON_CHOICE = "weapon:";
const CONTACT_SUFFIX = ":contact";

/** @param {Item} item @returns {string} The pick's kind, as entered or from its name. */
const kindOf = (item) => (COVERT_KINDS.includes(item?.system?.pickKind) ? item.system.pickKind : "");

/* -------------------------------------------- */
/*  Security Device                              */
/* -------------------------------------------- */

/**
 * Set up a Security Device (p285): one whose XP reward multiplier is no more than half the team's Threat Level,
 * rounded up, at the pick's Power Rating, where the owner's token stands. Its owner moves it later with Move device.
 * @param {Item} item
 */
async function setUpDevice(item) {
	const actor = item.parent;
	const token = actorToken(actor);
	if (!token?.parent) return warn("spycraft.covert.noToken", { name: actor.name });
	const threatLevel = currentThreatLevel();
	const devices = agentDevices(threatLevel);
	const key = await chooseOption({
		title: item.name, label: t("spycraft.covert.device"),
		hint: t("spycraft.covert.deviceHint", { most: agentDeviceLimit(threatLevel), pr: item.system.owned.device.power }),
		options: devices.map((device) => ({
			value: device.key, label: `${t(`spycraft.mission.devices.${device.key}`)} (${t(`spycraft.mission.deviceGroups.${device.group}`)}, ×${device.xp})`
		}))
	});
	if (!key) return null;
	const request = { action: "device", item: item.uuid, key, scene: token.parent.id, point: tokenCenter(token) };
	const id = await askOrRun(QUERY, answer, request);
	if (!id) return null;
	await item.update({ [`flags.${SYSTEM_ID}`]: { [DEVICE_FLAG]: id, [DEVICE_KEY_FLAG]: key } });
	return postResult(actor, item.name, [t("spycraft.covert.deviceSet", { name: actor.name, device: t(`spycraft.mission.devices.${key}`), pr: item.system.owned.device.power })]);
}

/**
 * Move the device a Security Device pick set up somewhere else (M53): its owner picks the spot, and the GC's client
 * moves it (module/actions/security.js moveDevice). Reinstalling it is the GC's to judge, as the book has no rule.
 * @param {Item} item
 */
async function moveOwnDevice(item) {
	const actor = item.parent;
	const id = item.getFlag(SYSTEM_ID, DEVICE_FLAG);
	if (!id) return null;
	const key = item.getFlag(SYSTEM_ID, DEVICE_KEY_FLAG) ?? "";
	const device = key ? t(`spycraft.mission.devices.${key}`) : item.name;
	const spot = await pickDeviceSpot({ key, name: device, rotation: 0 });
	if (!spot) return null;
	const moved = await askOrRun(QUERY, answer, { action: "move", item: item.uuid, message: id, ...spot });
	if (moved === "gone") {
		await item.unsetFlag(SYSTEM_ID, DEVICE_FLAG);
		return warn("spycraft.covert.deviceGone");
	}
	if (!moved) return null;
	return postResult(actor, item.name, [t("spycraft.covert.deviceMoved", { name: actor.name, device })]);
}

/* -------------------------------------------- */
/*  Poison                                       */
/* -------------------------------------------- */

/**
 * The poison a pick holds: an invented poison's from its `contagion` flag (p156), else the one its name gives.
 * @param {Item} item
 * @returns {string|null}
 */
const poisonFor = (item) => pickPoison(item.name, item.getFlag(SYSTEM_ID, "contagion"));

/** @param {Item} item @returns {{doses: number, antidotes: number}} */
const stockOf = (item) => poisonStock(item.getFlag(SYSTEM_ID, POISON_FLAG));

/**
 * Give a dose of a Poison pick to the character targeted (p290, p337): it starts its primary onset, or another dose
 * of one running makes its saves harder.
 * @param {Item} item
 */
async function dose(item) {
	const actor = item.parent;
	const poison = poisonFor(item);
	const stock = stockOf(item);
	if (!poison) return warn("spycraft.covert.unknownPoison", { item: item.name });
	if (!stock.doses) return warn("spycraft.covert.noDoses", { item: item.name });
	// A dose may go on one of the owner's weapons instead, for the next hit with it to carry (p303, p337; M117).
	const weapons = actor?.items.filter((other) => other.type === "weapon") ?? [];
	const target = targetedActor();
	if (!target && !weapons.length) return warn("spycraft.covert.pickTarget");
	const delivery = await chooseOption({
		title: item.name, label: t("spycraft.covert.delivery"),
		options: [
			...(target ? DELIVERIES.map((value) => ({ value, label: t(`spycraft.covert.deliveries.${value}`) })) : []),
			...weapons.flatMap((weapon) => [
				{ value: `${WEAPON_CHOICE}${weapon.id}`, label: t("spycraft.weaponContagion.loadOn", { weapon: weapon.name }) },
				// A contact poison on a blade or glove, which any melee or unarmed hit delivers (p337; M150).
				{ value: `${WEAPON_CHOICE}${weapon.id}${CONTACT_SUFFIX}`, label: t("spycraft.weaponContagion.loadOnContact", { weapon: weapon.name }) }
			])
		]
	});
	if (!delivery) return null;
	if (delivery.startsWith(WEAPON_CHOICE)) {
		const contact = delivery.endsWith(CONTACT_SUFFIX);
		const weapon = actor.items.get(delivery.slice(WEAPON_CHOICE.length, contact ? -CONTACT_SUFFIX.length : undefined));
		if (!weapon) return null;
		await loadWeapon(weapon, { contagion: poison, name: item.name, item: item.uuid, delivery: contact ? "contact" : "injury" });
		await item.setFlag(SYSTEM_ID, POISON_FLAG, { ...stock, doses: stock.doses - 1 });
		return postResult(actor, item.name, [t("spycraft.weaponContagion.loaded", { weapon: weapon.name, contagion: contagionName(poison) }), t("spycraft.covert.left", { ...stockOf(item) })]);
	}
	// In a wound, a dose needs a held, helpless, sleeping or unconscious target (1 half action), or a Called Shot with
	// a syringe (p337). On contact, an unwilling target needs a successful melee or unarmed attack (p337; M150).
	if (delivery === "injury" && !DOSABLE_STATUSES.some((id) => target.statuses?.has(id))
		&& !(await confirm(item.name, t("spycraft.weaponContagion.calledShotAsk", { name: target.name })))) return null;
	if (delivery === "contact" && !DOSABLE_STATUSES.some((id) => target.statuses?.has(id))
		&& !(await confirm(item.name, t("spycraft.weaponContagion.contactAsk", { name: target.name })))) return null;
	const request = { action: "dose", item: item.uuid, target: target.uuid, delivery };
	const line = await askOrRun(QUERY, answer, request, { local: target.isOwner });
	if (line === null || line === undefined) return null;
	await item.setFlag(SYSTEM_ID, POISON_FLAG, { ...stock, doses: stock.doses - 1 });
	return postResult(actor, item.name, [line || t("spycraft.covert.shrugged", { name: target.name }), t("spycraft.covert.left", { ...stockOf(item) })]);
}

/**
 * The doses a Poison pick has left to give, 0 for an item that isn't one.
 * @param {Item} item
 * @returns {number}
 */
export const dosesLeft = (item) => (poisonFor(item) ? stockOf(item).doses : 0);

/**
 * Take a Poison pick's dose to load into something else, as a Chemical transfer's sample (p280; M122).
 * @param {Item} item
 * @returns {Promise<string|null>} The poison taken, or null when the pick has none left.
 */
export async function takeDose(item) {
	const poison = poisonFor(item);
	const stock = stockOf(item);
	if (!poison || !stock.doses) return null;
	await item.setFlag(SYSTEM_ID, POISON_FLAG, { ...stock, doses: stock.doses - 1 });
	return poison;
}

/**
 * Give one of a Poison pick's antidotes (p290) to the character targeted, or the owner: it cures that poison alone.
 * @param {Item} item
 */
async function antidote(item) {
	const actor = item.parent;
	const poison = poisonFor(item);
	const stock = stockOf(item);
	if (!stock.antidotes) return warn("spycraft.covert.noAntidotes", { item: item.name });
	const patient = targetedActor() ?? actor;
	const running = runningContagions(patient).find((entry) => antidoteWorks(poison, entry.contagion));
	if (!running) return warn("spycraft.covert.notPoisoned", { name: patient.name, poison: contagionName(poison ?? "") });
	const request = { action: "antidote", item: item.uuid, target: patient.uuid, entry: running.id };
	const lines = await askOrRun(QUERY, answer, request, { local: patient.isOwner });
	if (!lines) return null;
	await item.setFlag(SYSTEM_ID, POISON_FLAG, { ...stock, antidotes: stock.antidotes - 1 });
	return postResult(actor, item.name, [...lines, t("spycraft.covert.left", { ...stockOf(item) })]);
}

/* -------------------------------------------- */
/*  Cover identity                               */
/* -------------------------------------------- */

/**
 * The GC looks into a cover identity (p288): a Complex Investigation/Research Task, its Challenges the identity's
 * Power Rating and its DC 10 + 5 × that, less a dossier's Power Rating if the one looking holds one on its owner.
 * Completing it blows the identity.
 * @param {Item} item
 */
async function lookInto(item) {
	if (!game.user.isGM) return null;
	// While its owner is in it as an alternate identity, only brainwashing uncovers them (Flawless Identity, p211; M86).
	if (unmaskRefused(item)) return null;
	const owner = item.parent;
	const people = game.actors.filter((actor) => ["agent", "npc"].includes(actor.type) && actor !== owner);
	if (!people.length) return warn("spycraft.complex.noActors");
	const form = await askFields({
		title: t("spycraft.covert.lookTitle", { name: item.name }), hint: t("spycraft.covert.lookHint"),
		fields: [
			{ name: "investigator", label: t("spycraft.covert.investigator"), options: people.map((actor) => ({ value: actor.uuid, label: actor.name })) },
			{ name: "dossier", label: t("spycraft.covert.dossier"), value: 0, min: 0 }
		]
	});
	if (!form) return null;
	// The investigator's Permanent Record takes more off with their dossier (p76).
	const investigator = fromUuidSync(form.investigator);
	const task = unmaskTask(item.system.powerValue ?? 0, dossierCut(Number(form.dossier) || 0, investigator?.system?.featEffects ?? {}));
	return postTaskCard({
		actor: form.investigator, skill: "investigation", check: "research", attribute: "int", dc: task.dc, challenges: task.challenges,
		name: t("spycraft.covert.unmaskName", { name: owner?.name ?? "—" }), kind: "unmask",
		data: { item: item.uuid, power: task.power, owner: owner?.name ?? "" },
		// Research into the identity's owner, whose rules against it count on each Challenge (Plausible Deniability, p76; F-230).
		subject: owner?.uuid ?? null
	});
}

/** The unmasking task: its line, and once complete the identity is blown (p288). */
const UNMASK_TASK = {
	lines: (state) => {
		const data = state.unmask;
		if (!data) return [];
		return [
			{ text: t("spycraft.covert.unmaskLine", { name: data.owner, power: data.power }) },
			...(data.done ? [{ text: t("spycraft.covert.unmasked", { name: data.owner }), tone: "bad" }] : [])
		];
	},
	async onComplete(state) {
		const data = state.unmask;
		if (!data || data.done) return null;
		const item = await fromUuid(data.item);
		if (item) await item.setFlag(SYSTEM_ID, BLOWN_FLAG, true);
		await postResult(item?.parent ?? null, item?.name ?? t("spycraft.gearKinds.coverIdentity"), [t("spycraft.covert.unmasked", { name: data.owner })]);
		return { unmask: { ...data, done: true } };
	}
};

/* -------------------------------------------- */
/*  The GC's side                                */
/* -------------------------------------------- */

/**
 * What a dose, an antidote or a device needs done by someone able to: the GC for another's character or the map.
 * Only for an item the asking user owns.
 * @param {object} request
 * @param {{user: User}} options
 * @returns {Promise<unknown>}
 */
async function answer(request, { user }) {
	const item = request?.item ? await fromUuid(request.item) : null;
	if (!item?.testUserPermission(user, "OWNER")) return null;
	switch (request.action) {
		case "dose": {
			const target = await fromUuid(request.target);
			if (!target) return null;
			return exposeTo(target, poisonFor(item), item.name, DELIVERIES.includes(request.delivery) ? request.delivery : "");
		}
		// Only the poison the pick holds (p290).
		case "antidote": return cureFromItem(request, user, (owned, entry) => antidoteWorks(poisonFor(owned), entry.contagion));
		case "device": {
			if (!game.user.isGM) return null;
			// Its Power Rating as its owner sets it up, and what a trap of theirs deals more a die: Trap Master's +2 and +1 (p200).
			const { power, perDie } = item.system.owned.device;
			const message = await placeDevice({ key: request.key, pr: power, dice: 1, perDie }, {
				values: { hidden: "", label: "", damage: "", increment: 1, contagion: "", rotation: 0, links: [] },
				point: request.point, owner: item.parent?.uuid ?? null
			});
			return message?.id ?? null;
		}
		case "move": {
			// Only the device this pick set up, and only while it's on the map.
			if (!game.user.isGM || request.message !== item.getFlag(SYSTEM_ID, DEVICE_FLAG)) return null;
			const message = game.messages.get(request.message);
			const state = deviceState(message);
			if (!state || state.removed) return "gone";
			if (state.placedBy !== item.parent?.uuid) return null;
			const moved = await moveDevice(message, { point: request.point, rotation: request.rotation, scene: request.scene });
			return moved ? true : null;
		}
		default:
			return null;
	}
}

/**
 * The GC's side of a cure from an item, an antidote (p290) or a vaccine (p156; module/actions/inventions.js): for an
 * item the asking user owns, the target's running contagion the request names is cured, if the item cures that one.
 * @param {{item: string, target: string, entry: string}} request
 * @param {User} user
 * @param {(item: Item, entry: {id: string, contagion: string}) => boolean} cures Whether the item cures the contagion.
 * @returns {Promise<string[]|null>} The treatment's lines (module/actions/hazards.js treatContagion), or null if refused.
 */
export async function cureFromItem(request, user, cures) {
	const item = request?.item ? await fromUuid(request.item) : null;
	const target = request?.target ? await fromUuid(request.target) : null;
	if (!item?.testUserPermission(user, "OWNER") || !target) return null;
	const entry = runningContagions(target).find((running) => running.id === request.entry);
	if (!entry || !cures(item, entry)) return null;
	return treatContagion(target, entry.id, { cured: true }, null);
}

/* -------------------------------------------- */
/*  The gear sheet                               */
/* -------------------------------------------- */

/**
 * The gear sheet's lines and buttons for these picks.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function covertPlay(item, { editable, button }) {
	const kind = kindOf(item);
	if (!kind) return null;
	const lines = [];
	const buttons = [];
	if (kind === "securityDevice") {
		// The device's card is whispered to the GC, so a player's client goes by the flag alone.
		const id = item.getFlag(SYSTEM_ID, DEVICE_FLAG) ?? "";
		const card = game.messages.get(id);
		const placed = Boolean(id) && (!card || !deviceState(card)?.removed);
		lines.push(placed ? t("spycraft.covert.devicePlaced") : t("spycraft.covert.deviceLine", { most: agentDeviceLimit(currentThreatLevel()), pr: item.system.owned.device.power }));
		if (editable && !placed) buttons.push(button("setUpDevice", "spycraft.covert.setUp", "fa-solid fa-shield-halved"));
		if (editable && placed) buttons.push(button("moveDevice", "spycraft.covert.moveDevice", "fa-solid fa-arrows-up-down-left-right"));
	}
	if (kind === "drone") {
		const sent = sentBy(item);
		lines.push(sent.length ? t("spycraft.support.here", { names: sent.map((actor) => actor.name).join(", ") }) : t("spycraft.covert.droneLine"));
		if (editable && !sent.length) buttons.push(button("deployDrone", "spycraft.covert.deploy", "fa-solid fa-robot"));
	}
	if (kind === "poison") {
		const poison = poisonFor(item);
		const stock = stockOf(item);
		lines.push(poison ? t("spycraft.covert.poisonLine", { poison: contagionName(poison), ...stock }) : t("spycraft.covert.unknownPoison", { item: item.name }));
		if (editable && poison && stock.doses) buttons.push(button("dose", "spycraft.covert.dose", "fa-solid fa-syringe"));
		if (editable && poison && stock.antidotes) buttons.push(button("antidote", "spycraft.covert.antidote", "fa-solid fa-kit-medical"));
	}
	if (kind === "coverIdentity") {
		const blown = item.getFlag(SYSTEM_ID, BLOWN_FLAG);
		const task = unmaskTask(item.system.powerValue ?? 0);
		lines.push(blown ? t("spycraft.covert.blownLine") : t("spycraft.covert.coverLine", { challenges: task.challenges, dc: task.dc }));
		if (game.user.isGM && !blown) buttons.push(button("lookInto", "spycraft.covert.lookInto", "fa-solid fa-magnifying-glass"));
	}
	return { lines, buttons };
}

/**
 * A security drone comes to its owner (p285).
 * @param {Item} item
 */
async function deployDrone(item) {
	const drone = await sendFor({
		kind: "drone", resource: item.uuid, npc: SECURITY_DRONE.npc, tier: SECURITY_DRONE.tier, lasts: "mission", owner: item.parent.uuid
	});
	if (drone) await postResult(item.parent, item.name, [t("spycraft.support.came", { name: drone.name })]);
	return drone;
}

/**
 * An NPC in its alternate identity or form raises the DC of a check aimed at it to see through it by 10 (p448):
 * Notice/Awareness, Search/Perception and Investigation/Research.
 * @param {Actor} _actor
 * @param {{aimedAt: Actor|null}} context
 */
async function seeThroughSituation(_actor, { aimedAt }) {
	const added = aimedAt?.type === "npc" ? aimedAt.system.seeThroughDc ?? 0 : 0;
	return added ? { addedDc: added, reason: t("spycraft.covert.seeThrough", { dc: ALTERNATE_IDENTITY.dc }) } : null;
}

/** Called during init. */
export function registerCovertGear() {
	CONFIG.queries[QUERY] = answer;
	registerGearPlay("covert", { order: 70, context: covertPlay, actions: { setUpDevice, moveDevice: moveOwnDevice, deployDrone, dose, antidote, lookInto } });
	registerTaskKind("unmask", UNMASK_TASK);
	for (const key of ["notice.awareness", "search.perception", "investigation.research"]) {
		registerCheckSituation(key, seeThroughSituation, { everyRoll: true, quick: true });
	}
}
