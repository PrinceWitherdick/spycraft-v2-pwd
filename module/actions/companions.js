import { packDocumentByName } from "../apps/pack-entries.js";
import { postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { DOWN_STATUSES } from "../rules/hit-triggers.js";
import { MEDICAL_HOURS } from "../rules/resource-picks.js";
import { calledInDispositions } from "../rules/standing.js";
import { TIME_UNITS } from "../rules/time.js";
import { SETTINGS } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { sceneEpoch } from "./check-results.js";
import { askOrRun } from "../queries.js";
import { actorToken, onClockTick } from "./scene.js";
import { registerActionPart } from "./feat-rules.js";

/**
 * The NPCs that come with gear and resource picks (module/rules/resource-picks.js, p283–285, p291): made from the
 * npcs compendium's sample NPC or animal for its owner, beside the owner's token, and gone again when the pick says.
 * - "scene": at the scene's end, or for one that leaves hurt, once it goes down, fails a Morale check or takes a
 *   critical injury (civilians, a translator, p283–285).
 * - "day": 24 hours on, or when the team's next combat starts (a doctor, p284).
 * - "mission": with the pick that sent it, as it goes back at the mission's end (a trained animal, a body double, a
 *   drone, a manhunt's detective, a skeleton crew), or as the mission ends when a class ability sent it (Security
 *   Detail's bodyguards, p79).
 * - "nextScene": through the scene after the one it came in, then as that one ends (Faculty, Friends on the Force,
 *   Pit Crew, p44, p48, p53).
 *
 * A class ability's helpers (the action rule's `callIn`) come from its class item, as many as the rule's `max`, as
 * one NPC standing for them all.
 *
 * The flag `companion` on the actor says where it came from: {kind, resource, owner, lasts, leavesHurt, scene, until}.
 * A player's request goes to the active GC, who makes the actor.
 */

/** Flag on the actor. */
const FLAG = "companion";

/** The GM's side of a player's request. */
const QUERY = `${SYSTEM_ID}.companion`;

/** The item types that send companions: support picks and drones (gear), and crews (vehicles). */
const SENDER_TYPES = Object.freeze(["gear", "vehicle"]);

/** The world folder companions are kept in. */
const FOLDER = "Sent by Gear";

/**
 * @typedef {object} CompanionRequest
 * @property {string} kind     The pick's kind (resource-picks.js SUPPORT_KINDS), or "drone" or "crew".
 * @property {string} resource The UUID of the item that sends it.
 * @property {string} npc      The sample's name in the npcs compendium, or its UUID.
 * @property {string} [name]   A name of its own.
 * @property {number|null} [tier]
 * @property {number} [crowd]  How many people it stands for.
 * @property {"scene"|"nextScene"|"day"|"mission"} lasts
 * @property {boolean} [leavesHurt]
 * @property {object} [system] More for its data: skills, qualities, attributes, a trainer.
 * @property {string} [owner]  The UUID of the character it serves, beside whose token it's placed.
 * @property {boolean} [ownerControls=true] The owner's players may control it.
 * @property {string} [board]  The UUID of a vehicle on the map it gets into once made (a skeleton crew, p291).
 */

/**
 * A sample NPC from the npcs compendium, by name or UUID.
 * @param {string} npc
 * @returns {Promise<Actor|null>}
 */
export async function sampleNpc(npc) {
	return (String(npc).startsWith("Compendium.") ? await fromUuid(npc) : await packDocumentByName("npcs", npc)) ?? null;
}

/**
 * A sample NPC's data from the npcs compendium, by name or UUID.
 * @param {string} npc
 * @returns {Promise<object|null>}
 */
async function sampleData(npc) {
	return (await sampleNpc(npc))?.toObject() ?? null;
}

/**
 * The id of a world Actor folder the system keeps NPCs in, found by its flag and made when missing. GM only.
 * @param {string} name The folder's name, when it's made.
 * @param {string} flag
 * @returns {Promise<string|null>}
 */
export async function npcFolderId(name, flag) {
	const found = game.folders.find((folder) => folder.type === "Actor" && folder.getFlag(SYSTEM_ID, flag));
	if (found) return found.id;
	const folder = await foundry.documents.Folder.implementation.create({ name, type: "Actor", flags: { [SYSTEM_ID]: { [flag]: true } } });
	return folder?.id ?? null;
}

/**
 * Make a companion and place it beside its owner. GM only.
 * @param {CompanionRequest} request
 * @param {User} user Whose request it is.
 * @returns {Promise<Actor|null>}
 */
async function makeCompanion(request, user) {
	const [resource, data, named] = await Promise.all([
		fromUuid(request.resource), sampleData(request.npc), request.owner ? fromUuid(request.owner) : null
	]);
	if (!resource) return null;
	if (!data) {
		ui.notifications.warn(t("spycraft.companions.noSample", { name: request.npc }));
		return null;
	}
	const owner = request.owner ? named : resource.parent;
	const until = request.lasts === "day" ? game.time.worldTime + MEDICAL_HOURS * TIME_UNITS.hour : null;
	const players = request.ownerControls === false ? [] : game.users.filter((other) => !other.isGM
		&& (other.id === user.id || owner?.testUserPermission?.(other, "OWNER")));
	data.name = request.name || data.name;
	data.folder = await npcFolderId(FOLDER, "companions");
	data.system = foundry.utils.mergeObject(data.system ?? {}, {
		...(request.tier ? { tier: request.tier } : {}),
		...(request.crowd ? { crowd: request.crowd } : {}),
		...(request.system ?? {})
	});
	data.ownership = { default: 0, ...Object.fromEntries(players.map((other) => [other.id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER])) };
	data.prototypeToken = { ...(data.prototypeToken ?? {}), name: data.name, actorLink: true };
	data.flags = foundry.utils.mergeObject(data.flags ?? {}, {
		[SYSTEM_ID]: {
			[FLAG]: {
				kind: request.kind, resource: request.resource, owner: owner?.uuid ?? "", lasts: request.lasts,
				leavesHurt: Boolean(request.leavesHurt), scene: sceneEpoch(), until
			}
		}
	});
	data._stats = { compendiumSource: request.npc.startsWith?.("Compendium.") ? request.npc : null };
	const actor = await Actor.implementation.create(data);
	if (!actor) return null;
	await placeBeside(actor, owner);
	// A skeleton crew takes its place in the vehicle: its driver if it has none (p291).
	const vehicle = request.board ? await fromUuid(request.board) : null;
	if (vehicle?.type === "vehicle" && mayBoard(vehicle, { user, owner, resource })) {
		const { boardVehicle } = await import("./vehicles.js");
		await boardVehicle(vehicle, actor);
	}
	return actor;
}

/**
 * Whether a companion may be put into a vehicle for a request: one the asking user owns, the one its owner is
 * aboard, or one named as the item that sends it is (module/rules/resource-picks.js crewVehicleFor).
 * @param {Actor} vehicle
 * @param {{user: User, owner: Actor|null, resource: Item}} request
 * @returns {boolean}
 */
export function mayBoard(vehicle, { user, owner, resource }) {
	const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
	return vehicle.testUserPermission(user, "OWNER") || same(vehicle.name, resource?.name)
		|| (Boolean(owner) && [vehicle.system.driver, ...(vehicle.system.occupants ?? [])].includes(owner.uuid));
}

/**
 * Put a companion's token beside its owner's, on the owner's scene.
 * @param {Actor} actor
 * @param {Actor|null} owner
 */
async function placeBeside(actor, owner) {
	const token = owner ? actorToken(owner) : null;
	const scene = token?.parent ?? null;
	if (!scene) return;
	const size = scene.grid.size;
	const data = await actor.getTokenDocument({ x: token.x + size * Math.max(1, token.width ?? 1), y: token.y });
	await scene.createEmbeddedDocuments("Token", [data.toObject()]);
}

/**
 * Send for a companion: the GC makes it at once, a player asks the active GC.
 * @param {CompanionRequest} request
 * @returns {Promise<Actor|null>}
 */
export async function sendFor(request) {
	const id = await askOrRun(QUERY, answerQuery, request);
	return id ? game.actors.get(id) ?? null : null;
}

/**
 * The GM's side of a player's request: only for an item the player owns.
 * @param {CompanionRequest} request
 * @param {{user: User}} options
 * @returns {Promise<string|null>} The new actor's id.
 */
async function answerQuery(request, { user }) {
	const resource = request?.resource ? await fromUuid(request.resource) : null;
	if (!resource?.testUserPermission?.(user, "OWNER")) return null;
	return (await makeCompanion(request, user))?.id ?? null;
}

/**
 * Companions in the world, of a pick or all.
 * @param {(flag: object, actor: Actor) => boolean} [keep]
 * @returns {Actor[]}
 */
export const companions = (keep = () => true) => game.actors.filter((actor) => {
	const flag = actor.getFlag(SYSTEM_ID, FLAG);
	return flag && keep(flag, actor);
});

/**
 * The companions an item sent.
 * @param {Item} item
 * @returns {Actor[]}
 */
export const sentBy = (item) => companions((flag) => flag.resource === item.uuid);

/**
 * A companion goes: its tokens and actor are removed, and the GC is told why. Active GM only.
 * @param {Actor} actor The world actor.
 * @param {string} reason A key under spycraft.companions.leaves.
 */
async function withdraw(actor, reason) {
	if (!actor || !game.users.activeGM?.isSelf) return;
	const name = actor.name;
	for (const scene of game.scenes) {
		const ids = scene.tokens.filter((token) => token.actorId === actor.id).map((token) => token.id);
		if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
	}
	await actor.delete();
	await postNote(null, t(`spycraft.companions.leaves.${reason}`, { name }));
}

/**
 * The world actor a companion's token or actor stands for.
 * @param {Actor|null} actor
 * @returns {Actor|null}
 */
const worldActor = (actor) => (actor?.isToken ? game.actors.get(actor.id) ?? null : actor);

/**
 * Something happened to a companion that leaves when hurt (p283–285): for civilians and a translator, a failed Damage
 * save (a standard NPC goes down) or Morale check, or a critical injury.
 * @param {Actor|null} actor
 * @param {{down?: boolean, moraleFailed?: boolean, injured?: boolean}} event
 */
async function shaken(actor, event) {
	const world = worldActor(actor);
	const flag = world?.getFlag(SYSTEM_ID, FLAG);
	if (!flag?.leavesHurt) return;
	await withdraw(world, event.injured ? "injured" : event.moraleFailed ? "morale" : "down");
}

/**
 * The class item an ability's rule comes from: its ref is "ability:<class item id>:<key>/<rule>".
 * @param {Actor} actor
 * @param {{ref: string}} rule
 * @returns {Item|null}
 */
function abilityClass(actor, rule) {
	const [source, id] = String(rule.ref ?? "").split("/")[0].split(":");
	const item = source === "ability" ? actor.items.get(id) : null;
	return item?.type === "class" ? item : null;
}

/**
 * Call in a class ability's helpers (Faculty, Friends on the Force, Pit Crew, Security Detail; p44, p48, p53, p79):
 * the sample its `callIn` names, at its Tier, standing for `max` people, beside the caller.
 * @param {Actor} actor
 * @param {object} rule
 * @param {Item} cls
 * @returns {Promise<Actor|null>}
 */
async function callIn(actor, rule, cls) {
	const { npc, tier = null, lasts = "nextScene", leavesHurt = false, dispositions = null } = rule.callIn;
	const count = Math.max(1, Math.trunc(Number(rule.max)) || 1);
	// The helpers' feelings toward the caller and their teammates (Security Detail's Supportive and Friendly, p79).
	const team = dispositions ? playerAgents().map((agent) => agent.id) : [];
	const system = dispositions ? { dispositions: calledInDispositions(actor.id, team, dispositions) } : null;
	const made = await sendFor({ kind: "ability", resource: cls.uuid, owner: actor.uuid, npc, tier, crowd: count, lasts, leavesHurt, ...(system ? { system } : {}) });
	await postNote(actor, t(made ? `spycraft.companions.calledIn.${lasts}` : "spycraft.companions.calledIn.failed", {
		name: actor.name, count, npc: made?.name ?? npc, source: rule.name
	}));
	return made;
}

/** Called during init. */
export function registerCompanions() {
	CONFIG.queries[QUERY] = answerQuery;
	// A class ability's helpers (the action rule's `callIn`).
	registerActionPart({
		field: "callIn",
		posts: true,
		prepare: (actor, rule) => abilityClass(actor, rule) ?? false,
		run: (actor, rule, cls) => callIn(actor, rule, cls)
	});
	// The scene's end sends the scene's companions away (p283–285); those who stay into the next scene leave as it ends.
	// A mission's end sends away those a class ability brought for it (Security Detail, p79).
	const sceneEnded = (setting) => {
		if (!game.users.activeGM?.isSelf) return;
		if (setting.key === `${SYSTEM_ID}.${SETTINGS.missionCount}`) {
			for (const actor of companions((flag) => flag.lasts === "mission" && flag.kind === "ability")) withdraw(actor, "mission").catch((error) => console.error(error));
			return;
		}
		if (setting.key !== `${SYSTEM_ID}.${SETTINGS.sceneCount}`) return;
		// The scene count only goes up by 1 (End Scene), so a scene they came in 2 or more back has ended after them.
		const now = Number(sceneEpoch());
		const leaving = (flag) => flag.lasts === "scene" || (flag.lasts === "nextScene" && Number(flag.scene) <= now - 2);
		for (const actor of companions(leaving)) withdraw(actor, "scene").catch((error) => console.error(error));
	};
	// The scene count's first change creates its setting; later ones update it.
	Hooks.on("createSetting", sceneEnded);
	Hooks.on("updateSetting", sceneEnded);
	// A doctor withdraws when the team's next combat starts (p284).
	Hooks.on("combatStart", (combat) => {
		if (!game.users.activeGM?.isSelf) return;
		const team = new Set(playerAgents().map((actor) => actor.id));
		if (!combat.combatants.some((combatant) => team.has(combatant.actorId))) return;
		for (const actor of companions((flag) => flag.lasts === "day")) withdraw(actor, "combat").catch((error) => console.error(error));
	});
	// ... and after 24 hours.
	onClockTick(async () => {
		const now = game.time.worldTime;
		for (const actor of companions((flag) => flag.lasts === "day" && Number.isFinite(flag.until) && flag.until <= now)) await withdraw(actor, "time");
	});
	// The pick that sent it is gone, at the mission's end or by hand. Only gear (a support pick, a drone) and vehicles (a
	// crew) send any.
	Hooks.on("deleteItem", (item) => {
		if (!game.users.activeGM?.isSelf || !SENDER_TYPES.includes(item.type)) return;
		for (const actor of companions((flag) => flag.resource === item.uuid)) withdraw(actor, "pick").catch((error) => console.error(error));
	});
	// Civilians and a translator leave once one goes down, fails a Morale check, or takes a critical injury.
	Hooks.on("createActiveEffect", (effect) => {
		if (!game.users.activeGM?.isSelf || !(effect.parent instanceof Actor)) return;
		if (DOWN_STATUSES.some((status) => effect.statuses?.has(status))) shaken(effect.parent, { down: true }).catch((error) => console.error(error));
	});
	// A critical injury is added on the GC's client, as damage is applied there; how many there were is read first.
	Hooks.on("preUpdateActor", (actor, change, options) => {
		if (change.system?.injuries && actor.getFlag(SYSTEM_ID, FLAG)) options[`${SYSTEM_ID}Injuries`] = actor.system.injuries?.length ?? 0;
	});
	Hooks.on("updateActor", (actor, change, options) => {
		const before = options[`${SYSTEM_ID}Injuries`];
		if (!game.user.isGM || !Number.isFinite(before)) return;
		if ((actor.system.injuries?.length ?? 0) > before) shaken(actor, { injured: true }).catch((error) => console.error(error));
	});
	Hooks.on("createChatMessage", (message) => {
		if (!game.users.activeGM?.isSelf) return;
		const state = cardState(message);
		if (state?.skill !== "resolve" || state.check !== "morale" || cardOutcome(state).success !== false) return;
		shaken(fromUuidSync(state.actor), { moraleFailed: true }).catch((error) => console.error(error));
	});
}
