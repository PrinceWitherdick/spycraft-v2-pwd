import { postNote } from "../chat/cards.js";
import { GEAR_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { packEntries } from "../apps/pack-entries.js";
import { includedMatch, parseIncludes } from "../rules/gear-fit.js";
import { MISSION_SOURCES } from "../rules/gear.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";

/**
 * What comes with a piece of gear as it reaches an agent (M52):
 * - the other entries it comes with (`includes`), taken from the compendiums. They cost no pick of their own
 *   (`includedWith`) and go back with it. A vehicle upgrade among them goes in the vehicle. What no compendium holds,
 *   such as Common Items or a choice of poison, is named on a card so it can be added by hand;
 * - a vehicle pick marked one per team member (`perTeam`: bicycles, mopeds, parachutes, p238) comes as many times
 *   over as the team has agents.
 * Each item is marked once it's done, so a copy of it made later brings nothing more.
 */

/** Flags on an item whose inclusions were given, and on a per-team pick already counted out. */
const INCLUDED_FLAG = "includesGiven";
const TEAM_FLAG = "teamSized";

/** The compendiums an item's inclusions come from. */
const PACKS = Object.freeze(["gear", "gadgets", "armor", "weapons", "vehicles", "upgrades"]);

/** @returns {Promise<{uuid: string, name: string, type: string}[]>} Every gear entry the compendiums hold. */
async function catalog() {
	return (await Promise.all(PACKS.map((name) => packEntries(name, [], GEAR_TYPES)))).flat();
}

/**
 * Give an agent what its new items come with, and count out per-team picks.
 * @param {Actor} actor An agent.
 * @param {Item[]} items Its items just added.
 * @returns {Promise<Item[]>} The items created.
 */
export async function giveArrivals(actor, items) {
	const hosts = items.filter((item) => item.system.includes?.length && !item.getFlag(SYSTEM_ID, INCLUDED_FLAG) && !item.system.includedWith);
	const teams = items.filter((item) => item.type === "vehicle" && item.system.perTeam && !item.getFlag(SYSTEM_ID, TEAM_FLAG)
		&& MISSION_SOURCES.includes(item.system.pick?.source));
	if (!hosts.length && !teams.length) return [];
	// Marked first, so a second pass can't give them twice.
	const marks = new Map();
	for (const item of hosts) marks.set(item.id, { _id: item.id, [`flags.${SYSTEM_ID}.${INCLUDED_FLAG}`]: true });
	const team = Math.max(1, playerAgents().length);
	for (const item of teams) {
		marks.set(item.id, {
			...(marks.get(item.id) ?? { _id: item.id }),
			[`flags.${SYSTEM_ID}.${TEAM_FLAG}`]: true,
			"system.quantity": Math.max(1, item.system.quantity) * team
		});
	}
	await actor.updateEmbeddedDocuments("Item", [...marks.values()]);

	const lines = teams.map((item) => t("spycraft.included.perTeam", { item: item.name, count: Math.max(1, item.system.quantity) }));
	const data = [];
	if (hosts.length) {
		const entries = await catalog();
		for (const host of hosts) {
			const given = [];
			const missing = [];
			for (const part of parseIncludes(host.system.includes)) {
				const entry = includedMatch(part.name, entries);
				const document = entry ? await fromUuid(entry.uuid) : null;
				if (!document) {
					missing.push(part.text);
					continue;
				}
				data.push(includedData(document, host, part.count));
				given.push(part.count > 1 ? `${document.name} ×${part.count}` : document.name);
			}
			if (given.length) lines.push(t("spycraft.included.given", { item: host.name, items: given.join(", ") }));
			if (missing.length) lines.push(t("spycraft.included.byHand", { item: host.name, items: missing.join(", ") }));
		}
	}
	const created = data.length ? await actor.createEmbeddedDocuments("Item", data) : [];
	if (lines.length) await postNote(actor, lines.join(" "));
	return created;
}

/**
 * An included entry as an owned item: as many as it comes with, from the same source as its host, and installed in it
 * when it's an upgrade for it (an emergency service package in its vehicle).
 * @param {Item} document The compendium's entry.
 * @param {Item} host
 * @param {number} count
 * @returns {object}
 */
function includedData(document, host, count) {
	const data = document.toObject();
	delete data._id;
	data.system.quantity = Math.max(1, count);
	data.system.pick = { ...(data.system.pick ?? {}), source: host.system.pick?.source ?? "", category: "", mode: "" };
	data.system.includedWith = host.id;
	if (data.type === "upgrade" && data.system.target === host.type) data.system.installedIn = host.id;
	data.flags ??= {};
	data.flags[SYSTEM_ID] = { ...(data.flags[SYSTEM_ID] ?? {}), [INCLUDED_FLAG]: true };
	data._stats = { compendiumSource: document.uuid };
	return data;
}

/** Called during init: the user who adds the gear gives what comes with it. */
export function registerGearArrivals() {
	Hooks.on("createItem", (item, _options, userId) => {
		if (userId !== game.user.id || item.parent?.type !== "agent" || !GEAR_TYPES.includes(item.type)) return;
		giveArrivals(item.parent, [item]);
	});
	// An agent made with its gear, as the builder makes one, brings it in one go.
	Hooks.on("createActor", (actor, _options, userId) => {
		if (userId !== game.user.id || actor.type !== "agent") return;
		giveArrivals(actor, actor.items.filter((item) => GEAR_TYPES.includes(item.type)));
	});
}
