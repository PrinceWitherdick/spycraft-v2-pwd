import { packDocumentByName } from "../apps/pack-entries.js";
import { appendControls, flagState, flaggedMessages, postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { FAMILIAR_PICKS_FLAG, familiarLimit } from "../rules/drivers.js";
import { arrivals } from "../rules/friends.js";
import { DOWN_STATUSES } from "../rules/hit-triggers.js";
import { MEDICAL_HOURS } from "../rules/resource-picks.js";
import { woundedOut } from "../rules/class-options.js";
import { calledInDispositions } from "../rules/standing.js";
import { replacementData, swapFamiliar } from "../rules/wheels.js";
import { ruleSourceRef } from "../rules/feat-rules.js";
import { TIME_UNITS } from "../rules/time.js";
import { SETTINGS } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { sceneEpoch } from "./check-results.js";
import { askOrRun } from "../queries.js";
import { actorToken, onClockTick } from "./scene.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { watchUpdate } from "./update-before.js";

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
 * one NPC standing for them all. A city's helpers (Faculty, Friends on the Force, Pit Crew) have the action's
 * `when: {terrain: "urban"}`, so they're refused where the map shows terrain that isn't urban (M87).
 *
 * The flag `companion` on the actor says where it came from: {kind, resource, owner, lasts, leavesHurt, scene, until,
 * key}, `key` being the action rule's that called it in. A player's request goes to the active GC, who makes the actor.
 *
 * Someone on their way (M87: Backup's friend, a new security detail) waits in the owner's `companionsDue` flag
 * ({id, at, user, request, label}[]) until the game clock reaches `at`, or the GC brings them in from the card that
 * announced them (its `companionDue` flag: {owner, id}).
 */

/** Flag on the actor. */
const FLAG = "companion";

/** The GM's side of a player's request. */
const QUERY = `${SYSTEM_ID}.companion`;

/** The item types that send companions: support picks and drones (gear), and crews (vehicles). */
const SENDER_TYPES = Object.freeze(["gear", "vehicle"]);

/** The world folder companions are kept in. */
const FOLDER = "Sent by Gear";

/** The owner's flag listing who is on their way, and the announcing card's flag. */
const DUE_FLAG = "companionsDue";
const DUE_CARD = "companionDue";

/**
 * A compendium item as one an NPC carries. Its own stats are kept, with only its source set: data with no
 * `_stats.exportSource` has Foundry 14 migrate the old `flags.exportSource` and warn (F-008). A compendium item's folder
 * is the compendium's, which an owned item has none of.
 * @param {Item} item
 * @param {string} uuid
 * @returns {object}
 */
function itemCopy(item, uuid) {
	const data = item.toObject();
	return { ...data, _id: foundry.utils.randomID(), folder: null, _stats: { ...data._stats, compendiumSource: uuid } };
}

/**
 * @typedef {object} CompanionRequest
 * @property {string} kind     The pick's kind (resource-picks.js SUPPORT_KINDS), or "drone" or "crew".
 * @property {string} resource The UUID of the item that sends it.
 * @property {string} npc      The sample's name in the npcs compendium, or its UUID.
 * @property {string} [name]   A name of its own.
 * @property {number|null} [tier]
 * @property {number} [crowd]  How many people it stands for.
 * @property {"scene"|"nextScene"|"day"|"mission"|"partner"|"kept"} lasts "partner" never leaves on its own: an animal
 *   partner (p203; module/actions/partners.js). Nor does "kept": a vehicle Spare Keys replaced (p54).
 * @property {boolean} [leavesHurt]
 * @property {boolean} [leavesWounded] It also leaves once it loses a wound point or more than half its vitality (Friends
 *   on the Force, p48; M104).
 * @property {object} [system] More for its data: skills, qualities, attributes, a trainer.
 * @property {string[]} [items] Compendium UUIDs of items it gains, such as an animal partner's Wolf Pack Mastery (p203).
 * @property {string} [owner]  The UUID of the character it serves, beside whose token it's placed.
 * @property {boolean} [ownerControls=true] The owner's players may control it.
 * @property {string} [board]  The UUID of a vehicle on the map it gets into once made (a skeleton crew, p291).
 * @property {string} [key]    The action rule's key that called it in (Security Detail's, p79).
 * @property {string} [copy]   The UUID of an actor it's an identical replacement of, in place of a sample: a vehicle
 *   Spare Keys replaces (p54; M99, module/rules/wheels.js replacementData).
 * @property {{replaces: string, stage: number}} [familiar] The owner is familiar with it in place of the vehicle it
 *   replaces, at their Vehicle Familiarity stage (p53–54).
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
 * Make an NPC from the npcs compendium's sample at a Tier, for a rule that brings one (a GC event's cast, p401–406;
 * M125), and put its tokens beside a character if they're on the scene the GC is viewing. GM only.
 * @param {object} input
 * @param {string} input.npc   The sample's name or UUID.
 * @param {string} [input.name] Its name, the sample's if left out.
 * @param {number} input.tier
 * @param {Actor|null} [input.near] Whose token the new tokens stand beside.
 * @param {number} [input.count=0] Tokens to place; 0 places none.
 * @param {string} input.folder The world folder's name.
 * @param {string} input.flag   The system flag that marks the folder.
 * @param {object} [input.flags] More flags for the NPC, under the system's.
 * @param {number} [input.disposition] The tokens' disposition, hostile by default.
 * @returns {Promise<Actor|null>}
 */
export async function makeSampleNpc({ npc, name = "", tier, near = null, count = 0, folder, flag, flags = {}, disposition = CONST.TOKEN_DISPOSITIONS.HOSTILE, items = [] }) {
	const sample = await sampleNpc(npc);
	if (!sample) {
		warn("spycraft.companions.noSample", { name: npc });
		return null;
	}
	const data = sample.toObject();
	// What it carries besides the sample's own, such as a Debt collector's weapon (p57).
	if (items.length) data.items = [...(data.items ?? []), ...items.map(({ _id, ...rest }) => rest)];
	data.name = name || data.name;
	data.folder = await npcFolderId(folder, flag);
	data.system = foundry.utils.mergeObject(data.system ?? {}, { tier });
	data.prototypeToken = { ...(data.prototypeToken ?? {}), name: data.name, actorLink: false, disposition };
	data.flags = foundry.utils.mergeObject(data.flags ?? {}, { [SYSTEM_ID]: flags });
	data._stats = { ...data._stats, compendiumSource: sample.uuid };
	const actor = await Actor.implementation.create(data);
	if (actor && count && near) await placeRow(actor, near, count);
	return actor;
}

/**
 * Put an NPC's tokens in a row beside a character's, on that character's scene, if the GC is viewing it.
 * @param {Actor} actor
 * @param {Actor} near
 * @param {number} count
 */
async function placeRow(actor, near, count) {
	const token = actorToken(near);
	const scene = token?.parent ?? null;
	if (!scene || scene !== canvas.scene) return;
	const size = scene.grid.size;
	const tokens = await Promise.all(Array.from({ length: count }, (_, index) => actor.getTokenDocument({
		x: token.x + size * (Math.max(1, token.width ?? 1) + index), y: token.y + size
	})));
	await scene.createEmbeddedDocuments("Token", tokens.map((document) => document.toObject()));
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
 * @param {object|null} [copied] The replacement's data, as the GC read it when it was sent for (scheduleArrival).
 * @returns {Promise<Actor|null>}
 */
async function makeCompanion(request, user, copied = null) {
	const [resource, data, named] = await Promise.all([
		fromUuid(request.resource),
		request.copy ? (copied ? structuredClone(copied) : copyData(request.copy)) : sampleData(request.npc), request.owner ? fromUuid(request.owner) : null
	]);
	if (!resource) return null;
	if (!data) {
		ui.notifications.warn(t(request.copy ? "spycraft.wheels.spareKeys.gone" : "spycraft.companions.noSample", { name: request.copy ? request.name : request.npc }));
		return null;
	}
	const owner = request.owner ? named : resource.parent;
	const until = request.lasts === "day" ? game.time.worldTime + MEDICAL_HOURS * TIME_UNITS.hour : null;
	const players = request.ownerControls === false ? [] : game.users.filter((other) => !other.isGM
		&& (other.id === user.id || owner?.testUserPermission?.(other, "OWNER")));
	data.name = request.name || data.name;
	data.folder = request.copy ? data.folder ?? null : await npcFolderId(FOLDER, "companions");
	data.system = foundry.utils.mergeObject(data.system ?? {}, {
		...(request.tier ? { tier: request.tier } : {}),
		...(request.crowd ? { crowd: request.crowd } : {}),
		...(request.system ?? {})
	});
	for (const uuid of request.items ?? []) {
		const item = await fromUuid(uuid);
		if (item?.documentName === "Item") data.items = [...(data.items ?? []), itemCopy(item, uuid)];
	}
	data.ownership = { default: 0, ...Object.fromEntries(players.map((other) => [other.id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER])) };
	// On the side of whoever called them: an agent's helpers stand Friendly, whatever the sample's token says (F-208, p44).
	// A replacement vehicle keeps the lost one's.
	const side = request.copy ? data.prototypeToken?.disposition
		: owner?.type === "agent" ? CONST.TOKEN_DISPOSITIONS.FRIENDLY : owner?.prototypeToken?.disposition ?? data.prototypeToken?.disposition;
	data.prototypeToken = { ...(data.prototypeToken ?? {}), name: data.name, actorLink: true, ...(side === undefined ? {} : { disposition: side }) };
	data.flags = foundry.utils.mergeObject(data.flags ?? {}, {
		[SYSTEM_ID]: {
			[FLAG]: {
				kind: request.kind, resource: request.resource, owner: owner?.uuid ?? "", lasts: request.lasts,
				leavesHurt: Boolean(request.leavesHurt), leavesWounded: Boolean(request.leavesWounded), scene: sceneEpoch(), until,
				key: request.key ?? ""
			}
		}
	});
	data._stats = { ...data._stats, compendiumSource: request.npc?.startsWith?.("Compendium.") ? request.npc : null };
	const actor = await Actor.implementation.create(data);
	if (!actor) return null;
	await placeBeside(actor, owner);
	if (request.familiar && owner) await takeOverFamiliar(owner, request.familiar, actor);
	// A skeleton crew takes its place in the vehicle: its driver if it has none (p291).
	const vehicle = request.board ? await fromUuid(request.board) : null;
	if (vehicle?.type === "vehicle" && mayBoard(vehicle, { user, owner, resource })) {
		const { boardVehicle } = await import("./vehicles.js");
		await boardVehicle(vehicle, actor);
	}
	return actor;
}

/**
 * An actor's data as its identical replacement, kept in the lost one's folder (Spare Keys, p54).
 * @param {string} uuid
 * @returns {Promise<object|null>}
 */
async function copyData(uuid) {
	const lost = await fromUuid(uuid).catch(() => null);
	if (lost?.documentName !== "Actor") return null;
	return { ...replacementData(lost.toObject(), SYSTEM_ID), folder: worldActor(lost)?.folder?.id ?? null };
}

/**
 * The owner is familiar with a replacement in place of the vehicle it replaced (Spare Keys, p54). GM only.
 * @param {Actor} owner
 * @param {{replaces: string, stage: number}} familiar
 * @param {Actor} made
 */
async function takeOverFamiliar(owner, { replaces, stage }, made) {
	const holder = worldActor(owner);
	const picks = swapFamiliar(holder.getFlag(SYSTEM_ID, FAMILIAR_PICKS_FLAG), {
		mission: epochs().mission, replaces, made: made.uuid, limit: familiarLimit(Number(stage) || 1)
	});
	await holder.setFlag(SYSTEM_ID, FAMILIAR_PICKS_FLAG, picks);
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
	if (request?.op === "later") return scheduleArrival(request, user);
	if (request?.op === "dismiss") return dismissFor(request, user);
	const resource = request?.resource ? await fromUuid(request.resource) : null;
	if (!resource?.testUserPermission?.(user, "OWNER")) return null;
	return (await makeCompanion(request, user))?.id ?? null;
}

/* -------------------------------------------- */
/*  On their way (M87)                           */
/* -------------------------------------------- */

/**
 * Who is on their way to an actor.
 * @param {Actor|null} owner
 * @returns {{id: string, at: number, user: string, request: CompanionRequest, label: string}[]}
 */
export const comingTo = (owner) => [...(worldActor(owner)?.getFlag(SYSTEM_ID, DUE_FLAG) ?? [])];

/**
 * Send for a companion who arrives later: at a game time, or when the GC brings them in from the card announcing them.
 * The caller posts that card with `dueCardFlag`.
 * @param {CompanionRequest} request Its `owner` is who they come to.
 * @param {{id: string, at: number, label?: string}} arrival The arrival's id, game time, and a name for it on the GC's button.
 * @returns {Promise<boolean>} Whether they're on their way.
 */
export async function sendLater(request, { id, at, label = "" }) {
	return Boolean(await askOrRun(QUERY, answerQuery, { op: "later", id, at, label, request }));
}

/**
 * The system flags of the card announcing someone on their way, as postCard's `flags` takes them.
 * @param {Actor} owner
 * @param {string} id
 * @returns {object}
 */
export const dueCardFlag = (owner, id) => ({ [DUE_CARD]: { owner: worldActor(owner)?.uuid ?? owner.uuid, id } });

/**
 * The GM's side of sendLater: only for an item the player owns. Kept on the owner, whose own sheet needn't change.
 * @param {{id: string, at: number, label: string, request: CompanionRequest}} data
 * @param {User} user
 * @returns {Promise<boolean>}
 */
async function scheduleArrival({ id, at, label, request }, user) {
	const resource = request?.resource ? await fromUuid(request.resource) : null;
	if (!id || !Number.isFinite(Number(at)) || !resource?.testUserPermission?.(user, "OWNER")) return false;
	const owner = worldActor(request.owner ? await fromUuid(request.owner) : resource.parent);
	if (!owner) return false;
	const coming = comingTo(owner);
	const others = coming.filter((entry) => entry.id !== id);
	const entry = { id, at: Number(at), user: user.id, request, label: String(label ?? "") };
	// A replacement is read as the vehicle is now, so it still comes should the lost one be deleted meanwhile (p54). The
	// GC reads it, never the asking client, so a request can't bring in data of its own.
	if (request.copy) {
		const copied = await copyData(request.copy);
		if (!copied) return false;
		entry.copied = copied;
	}
	if (entry.at > game.time.worldTime) {
		await owner.setFlag(SYSTEM_ID, DUE_FLAG, [...others, entry]);
		return true;
	}
	// Due already, as with a clock that's moved on meanwhile: brought in at once, never listed.
	if (others.length !== coming.length) await owner.setFlag(SYSTEM_ID, DUE_FLAG, others);
	await bringIn(owner, entry);
	return true;
}

/**
 * Bring someone on their way in now: taken off the owner's list first, so a second click or tick can't bring them twice.
 * GM only.
 * @param {Actor} owner
 * @param {string} id
 * @returns {Promise<Actor|null>}
 */
export async function arriveNow(owner, id) {
	const world = worldActor(owner);
	const due = comingTo(world);
	const entry = due.find((item) => item.id === id);
	if (!game.user.isGM || !entry) return null;
	await world.setFlag(SYSTEM_ID, DUE_FLAG, due.filter((item) => item.id !== id));
	return bringIn(world, entry);
}

/**
 * Make someone who was on their way, once they're off the owner's list, and say so. GM only.
 * @param {Actor} world The owner's world actor.
 * @param {{id: string, user: string, request: CompanionRequest, label: string, copied?: object}} entry
 * @returns {Promise<Actor|null>}
 */
async function bringIn(world, entry) {
	const { id } = entry;
	const made = await makeCompanion(entry.request, game.users.get(entry.user) ?? game.user, entry.copied ?? null);
	// A replacement vehicle has its own words (Spare Keys, p54).
	const [arrived, failed] = entry.request?.copy ? ["spycraft.wheels.spareKeys.arrived", "spycraft.wheels.spareKeys.arrivalFailed"]
		: ["spycraft.friends.arrived", "spycraft.friends.arrivalFailed"];
	await postNote(world, t(made ? arrived : failed, {
		name: made?.name ?? entry.label ?? "", owner: world.name
	}));
	// The card announcing them loses its button.
	for (const message of flaggedMessages(DUE_CARD)) {
		if (flagState(message, DUE_CARD)?.id === id) ui.chat?.updateMessage?.(message);
	}
	return made;
}

/**
 * Bring in everyone whose time has come. Active GM only, as the clock moves.
 */
async function arriveDue() {
	const now = game.time.worldTime;
	for (const owner of game.actors) {
		const coming = comingTo(owner);
		if (!coming.length) continue;
		for (const entry of arrivals(coming, now).due) await arriveNow(owner, entry.id);
	}
}

/**
 * The announcing card's button, for the GC while they're still on their way.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDueCard(message, html) {
	const state = flagState(message, DUE_CARD);
	if (!state || !game.user.isGM) return;
	const owner = fromUuidSync(state.owner);
	if (!comingTo(owner).some((entry) => entry.id === state.id)) return;
	appendControls(html, [{ action: "arrive", icon: "fa-solid fa-door-open", label: t("spycraft.friends.arriveNow") }],
		"companionArrive", () => arriveNow(owner, state.id));
}

/**
 * Send a class ability's helpers away, as their caller dismisses them (Security Detail, p79).
 * @param {Actor} actor A companion.
 * @returns {Promise<boolean>}
 */
export async function dismiss(actor) {
	return Boolean(await askOrRun(QUERY, answerQuery, { op: "dismiss", actor: worldActor(actor)?.uuid ?? "" }));
}

/**
 * The GM's side of dismiss: only for a companion sent by an item the user owns.
 * @param {{actor: string}} data
 * @param {User} user
 * @returns {Promise<boolean>}
 */
async function dismissFor({ actor }, user) {
	const companion = worldActor(actor ? await fromUuid(actor) : null);
	const flag = companion?.getFlag(SYSTEM_ID, FLAG);
	const resource = flag?.resource ? await fromUuid(flag.resource) : null;
	if (!resource?.testUserPermission?.(user, "OWNER")) return false;
	await withdraw(companion, "dismissed");
	return true;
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
export const worldActor = (actor) => (actor?.isToken ? game.actors.get(actor.id) ?? null : actor);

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
 * The actor's item a rule comes from, when its ref names that kind of source: "<source>:<item id>[:<key>]/<rule>".
 * @param {Actor} actor
 * @param {{ref: string}} rule
 * @param {"ability"|"feat"} source "ability" for a class's ability, "feat" for a feat's.
 * @returns {Item|null}
 */
export function ruleItem(actor, rule, source) {
	const [from, id] = ruleSourceRef(rule).split(":");
	return from === source ? actor.items.get(id) ?? null : null;
}

/**
 * The class item an ability's rule comes from: its ref is "ability:<class item id>:<key>/<rule>".
 * @param {Actor} actor
 * @param {{ref: string}} rule
 * @returns {Item|null}
 */
export function abilityClass(actor, rule) {
	const item = ruleItem(actor, rule, "ability");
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
	const request = callInRequest(actor, rule, cls);
	const made = await sendFor(request);
	await postNote(actor, t(made ? `spycraft.companions.calledIn.${request.lasts}` : "spycraft.companions.calledIn.failed", {
		name: actor.name, count: request.crowd, npc: made?.name ?? request.npc, source: rule.name
	}));
	return made;
}

/**
 * What a class ability's `callIn` sends for: the sample at its Tier, standing for the rule's `max` people, with their
 * feelings toward the caller and their teammates (Security Detail's Supportive and Friendly, p79).
 * @param {Actor} actor
 * @param {{key?: string, max?: number, callIn: object}} rule
 * @param {Item} cls
 * @returns {CompanionRequest}
 */
export function callInRequest(actor, rule, cls) {
	const { npc, tier = null, lasts = "nextScene", leavesHurt = false, leavesWounded = false, dispositions = null } = rule.callIn;
	const count = Math.max(1, Math.trunc(Number(rule.max)) || 1);
	const team = dispositions ? playerAgents().map((agent) => agent.id) : [];
	const system = dispositions ? { dispositions: calledInDispositions(actor.id, team, dispositions) } : null;
	return {
		kind: "ability", resource: cls.uuid, owner: actor.uuid, npc, tier, crowd: count, lasts, leavesHurt, ...(leavesWounded ? { leavesWounded } : {}),
		key: rule.key ?? "", ...(system ? { system } : {})
	};
}

/**
 * Whether a class ability's helpers may be called in: only from its class. A city's helpers (p44, p48, p53) carry
 * `when: {terrain: "urban"}`, which useFeatAction holds them to.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Item|false}
 */
const prepareCallIn = (actor, rule) => abilityClass(actor, rule) ?? false;

/** Called during init. */
export function registerCompanions() {
	CONFIG.queries[QUERY] = answerQuery;
	// A class ability's helpers (the action rule's `callIn`).
	registerActionPart({
		field: "callIn",
		posts: true,
		prepare: prepareCallIn,
		run: (actor, rule, cls) => callIn(actor, rule, cls)
	});
	// Someone on their way arrives as the clock reaches their time, or as the GC brings them in from their card (M87).
	onClockTick(() => arriveDue());
	Hooks.on("renderChatMessageHTML", activateDueCard);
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
	const injuriesBefore = (actor, change) => (change.system?.injuries && actor.getFlag(SYSTEM_ID, FLAG) ? actor.system.injuries?.length ?? 0 : undefined);
	watchUpdate("Actor", "injuries", injuriesBefore, (actor, before) => {
		if (!game.user.isGM || !Number.isFinite(before)) return;
		if ((actor.system.injuries?.length ?? 0) > before) shaken(actor, { injured: true }).catch((error) => console.error(error));
	});
	// Friends on the Force's officers leave once one loses a wound point (p48; M104): how many were lost is read first ...
	// or more than half their vitality (p48; M104).
	const hurt = (actor, change) => (change.system?.wounds || change.system?.vitality) && actor.getFlag(SYSTEM_ID, FLAG)?.leavesWounded;
	const woundsBefore = (actor, change) => (hurt(actor, change) ? Number(actor.system.wounds?.damage) || 0 : undefined);
	watchUpdate("Actor", "wounds", woundsBefore, (actor, before, _userId, change) => {
		if (!game.users.activeGM?.isSelf || !hurt(actor, change)) return;
		const { wounds, vitality } = actor.system;
		if (woundedOut({ woundsBefore: before, wounds: wounds?.damage, vitality: vitality?.damage, vitalityMax: vitality?.max })) {
			withdraw(worldActor(actor), "wounded").catch((error) => console.error(error));
		}
	});
	Hooks.on("createChatMessage", (message) => {
		if (!game.users.activeGM?.isSelf) return;
		const state = cardState(message);
		if (state?.skill !== "resolve" || state.check !== "morale" || cardOutcome(state).success !== false) return;
		shaken(fromUuidSync(state.actor), { moraleFailed: true }).catch((error) => console.error(error));
	});
}
