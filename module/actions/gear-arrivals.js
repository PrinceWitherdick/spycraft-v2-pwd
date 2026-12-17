import { appendControls, flagState, postNote } from "../chat/cards.js";
import { GEAR_TYPES } from "../config.js";
import { t, warn } from "../i18n.js";
import { packEntries } from "../apps/pack-entries.js";
import { includedMatch, parseIncludes } from "../rules/gear-fit.js";
import { MISSION_SOURCES } from "../rules/gear.js";
import { chosenAmmo, stockpileReloads } from "../rules/ammo.js";
import { DART_POISON, DART_POISON_FLAG, DART_POISON_TEXT, POISON_FLAG, dartPoisonOptions, poisonStock } from "../rules/covert-gear.js";
import { EFFECTS, appliedNames, ruleEffects, weaponDescriptor } from "../rules/feat-rules.js";
import { prizeGained } from "../rules/events.js";
import { REQUESTED_FLAG, REQUESTED_SOURCES, requestedChanges, requestedContext } from "../rules/requested-gear.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { chooseOption } from "./check.js";
import { ownedCopy } from "./pick-items.js";

/**
 * What comes with a piece of gear as it reaches an agent (M52):
 * - the other entries it comes with (`includes`), taken from the compendiums. They cost no pick of their own
 *   (`includedWith`) and go back with it. A vehicle upgrade among them goes in the vehicle. What no compendium holds,
 *   such as Common Items or a choice of poison, is named on a card so it can be added by hand;
 * - a pick marked one per team member (`perTeam`: bicycles, mopeds, parachutes, p238; tactical radios, receivers and
 *   transceivers, Table 4.9 †, p229, M145) comes as many times over as the team has agents.
 * - a dart gun's 12 doses of any Caliber I poison (p257, p265; M145): a note whose Choose the poison button makes the
 *   stock, linked to the gun;
 * - what the character's feats add to gear they requested (module/rules/requested-gear.js, M71): more shots, grenades,
 *   bugs or doses, or a higher Power Rating. It's given when the item arrives as requested gear, or when its pick source
 *   is set to one later, as when gear dragged onto the sheet is marked as mission gear; ammunition waits until it's
 *   loaded into a weapon, whose kind decides it.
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
	const requested = await requestedUpdates(actor, items);
	const hosts = items.filter((item) => item.system.includes?.length && !item.getFlag(SYSTEM_ID, INCLUDED_FLAG) && !item.system.includedWith);
	const teams = items.filter((item) => item.system.perTeam && !item.getFlag(SYSTEM_ID, TEAM_FLAG)
		&& MISSION_SOURCES.includes(item.system.pick?.source));
	if (!requested.updates.length && !hosts.length && !teams.length) return [];
	// Marked first, so a second pass can't give them twice. Each item gets one update, what its request brings included.
	const marks = new Map(requested.updates.map((update) => [update._id, update]));
	const mark = (item, changes) => marks.set(item.id, { ...(marks.get(item.id) ?? { _id: item.id }), ...changes });
	for (const item of hosts) mark(item, { [`flags.${SYSTEM_ID}.${INCLUDED_FLAG}`]: true });
	const team = Math.max(1, playerAgents().length);
	const quantityOf = (item) => Math.max(1, marks.get(item.id)?.["system.quantity"] ?? item.system.quantity);
	for (const item of teams) mark(item, { [`flags.${SYSTEM_ID}.${TEAM_FLAG}`]: true, "system.quantity": quantityOf(item) * team });
	// The count in all, once the team's share is counted out.
	const lines = [...requested.lines, ...teams.map((item) => t("spycraft.included.perTeam", { item: item.name, count: quantityOf(item) }))];
	await actor.updateEmbeddedDocuments("Item", [...marks.values()]);

	const data = [];
	const darts = [];
	if (hosts.length) {
		const entries = await catalog();
		for (const host of hosts) {
			const given = [];
			const missing = [];
			for (const part of parseIncludes(host.system.includes)) {
				// A dart gun's poison is chosen from its note's button (p257, p265; M145).
				if (host.type === "weapon" && DART_POISON_TEXT.test(part.text)) {
					darts.push(host);
					continue;
				}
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
	for (const weapon of darts) {
		await postNote(actor, t("spycraft.dartPoison.note", { weapon: weapon.name, doses: DART_POISON.doses }), {
			flags: { [DART_NOTE_FLAG]: { actor: actor.uuid, weapon: weapon.id } }
		});
	}
	return created;
}

/* -------------------------------------------- */
/*  A dart gun's poison (M145)                   */
/* -------------------------------------------- */

/** Flag on a dart gun's arrival note: {actor, weapon}. */
const DART_NOTE_FLAG = "dartPoisonNote";

/**
 * Choose a dart gun's poison (p257, p265; M145): any Caliber I Poison pick, or a Caliber II one for the gun's upgrade.
 * It arrives as the gun's, with its 12 doses and no antidotes, and the gun records the Caliber its upgrade went to.
 * @param {Item} weapon A dart gun an agent owns.
 * @returns {Promise<Item|null>} The poison created, or null when none was chosen.
 */
export async function chooseDartPoison(weapon) {
	const actor = weapon.parent;
	if (weapon.getFlag(SYSTEM_ID, DART_POISON_FLAG)) return null;
	const entries = await packEntries("gear", ["system.caliber"], ["gear"]);
	const options = dartPoisonOptions(entries.map((entry) => ({ uuid: entry.uuid, name: entry.name, caliber: entry.system?.caliber })));
	if (!options.length) return void warn("spycraft.dartPoison.none");
	const uuid = await chooseOption({
		title: weapon.name, label: t("spycraft.dartPoison.label"), hint: t("spycraft.dartPoison.hint", { doses: DART_POISON.doses }),
		options: options.map((option) => ({ value: option.uuid, label: option.upgrade ? t("spycraft.dartPoison.upgraded", { name: option.name }) : option.name }))
	});
	const document = uuid ? await fromUuid(uuid) : null;
	if (!document || !actor.items.has(weapon.id) || weapon.getFlag(SYSTEM_ID, DART_POISON_FLAG)) return null;
	const data = ownedCopy(document, { source: weapon.system.pick?.source ?? "" });
	data._stats = { ...data._stats, compendiumSource: document.uuid };
	data.system.quantity = 1;
	data.system.includedWith = weapon.id;
	data.flags ??= {};
	data.flags[SYSTEM_ID] = {
		...(data.flags[SYSTEM_ID] ?? {}), [INCLUDED_FLAG]: true, [POISON_FLAG]: { doses: DART_POISON.doses, antidotes: DART_POISON.antidotes }
	};
	// Marked first, so a second click can't make two.
	await weapon.setFlag(SYSTEM_ID, DART_POISON_FLAG, { caliber: Number(document.system.caliber) || DART_POISON.caliber });
	const [poison] = await actor.createEmbeddedDocuments("Item", [data]);
	await postNote(actor, t("spycraft.dartPoison.chosen", { weapon: weapon.name, poison: document.name, doses: DART_POISON.doses }));
	return poison ?? null;
}

/**
 * A dart gun's arrival note's button, for its owner, until the poison is chosen.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDartNote(message, html) {
	const state = flagState(message, DART_NOTE_FLAG);
	if (!state) return;
	const actor = fromUuidSync(state.actor);
	const weapon = actor?.items.get(state.weapon);
	if (!weapon?.isOwner || weapon.getFlag(SYSTEM_ID, DART_POISON_FLAG)) return;
	appendControls(html, [{ action: "choose", icon: "fa-solid fa-syringe", label: t("spycraft.dartPoison.button") }], "dartPoison", async (button) => {
		const poison = await chooseDartPoison(weapon);
		if (poison) button.closest(".spycraft-card-controls")?.remove();
		return poison;
	});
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
	const data = ownedCopy(document, { source: host.system.pick?.source ?? "" });
	// Linked to where it came from even when that's a world item, so its source can be matched (feat-rules.js sourceOf).
	data._stats = { ...data._stats, compendiumSource: document.uuid };
	data.system.quantity = Math.max(1, count);
	data.system.includedWith = host.id;
	if (data.type === "upgrade" && data.system.target === host.type) data.system.installedIn = host.id;
	data.flags ??= {};
	data.flags[SYSTEM_ID] = { ...(data.flags[SYSTEM_ID] ?? {}), [INCLUDED_FLAG]: true };
	return data;
}

/* -------------------------------------------- */
/*  Requested gear (M71)                         */
/* -------------------------------------------- */

/**
 * What a requested item is and holds, for module/rules/requested-gear.js: null when it's nothing the feats change yet,
 * as ammunition not loaded into a weapon.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {{context: object, item: import("../rules/requested-gear.js").RequestedItem}|null}
 */
function requestedFacts(actor, item) {
	const system = item.system;
	const base = { type: item.type, quantity: system.quantity ?? 1, reloads: null, doses: null, power: null };
	if (item.type === "weapon") {
		const reloads = system.ammoState?.tracked && system.reloads == null ? system.ammoState.reloads : null;
		return {
			context: requestedContext({ weapon: weaponDescriptor(system, { name: item.name, id: item.id }), fireModes: system.fireModes }),
			item: { ...base, reloads }
		};
	}
	if (item.type === "ammunition") {
		const weapon = actor.items.get(system.weapon);
		if (weapon?.type !== "weapon") return null;
		const option = chosenAmmo(weapon.system.ammoOptions, weapon.system.ammoChoice);
		const reloads = option && system.reloads == null ? stockpileReloads(option, system.stockpiles) : null;
		return {
			context: requestedContext({ weapon: weaponDescriptor(weapon.system, { name: weapon.name, id: weapon.id }), fireModes: weapon.system.fireModes }),
			item: { ...base, reloads }
		};
	}
	const kind = system.itemKind ?? "";
	return {
		context: requestedContext({ gearKind: kind }),
		item: {
			...base,
			doses: kind === "poison" ? poisonStock(item.getFlag(SYSTEM_ID, POISON_FLAG)).doses : null,
			// The rise is worked from the printed Power, not one a scene or mission boost raises for a while (Perfect
			// Cover, p76): it's kept, and added to whatever the Power is then, to 10 at most.
			power: kind === "coverIdentity" && Number.isFinite(system.basePower) ? system.basePower : null
		}
	};
}

/**
 * What the character's feats add to gear they requested (p183–185, p210–211), once an item: the item updates, and the
 * lines that say so.
 * @param {Actor} actor
 * @param {Item[]} items
 * @returns {Promise<{updates: object[], lines: string[]}>}
 */
async function requestedUpdates(actor, items) {
	const updates = [];
	const lines = [];
	const waiting = items.filter((item) => REQUESTED_SOURCES.includes(item.system.pick?.source) && !item.system.includedWith
		&& !item.getFlag(SYSTEM_ID, REQUESTED_FLAG));
	if (!waiting.length) return { updates, lines };
	const { actorRules } = await import("./feat-rules.js");
	const rules = actorRules(actor).filter((rule) => rule.kind === "effect" && EFFECTS[rule.key]?.scope === "requested");
	if (!rules.length) return { updates, lines };
	for (const item of waiting) {
		const facts = requestedFacts(actor, item);
		if (!facts) continue;
		const { effects, applied } = ruleEffects(rules, "requested", facts.context);
		const changes = requestedChanges(facts.item, effects);
		if (!Object.keys(changes).length) continue;
		const names = appliedNames(applied);
		const update = { _id: item.id, [`flags.${SYSTEM_ID}.${REQUESTED_FLAG}`]: { given: true, power: changes.power ?? 0 } };
		if ("quantity" in changes) {
			update["system.quantity"] = changes.quantity;
			lines.push(t("spycraft.requested.quantity", { item: item.name, count: changes.quantity, names }));
		}
		if ("reloads" in changes) {
			update["system.reloads"] = changes.reloads;
			lines.push(t("spycraft.requested.reloads", { item: item.name, count: changes.reloads, names }));
		}
		if ("doses" in changes) {
			update[`flags.${SYSTEM_ID}.${POISON_FLAG}`] = { ...poisonStock(item.getFlag(SYSTEM_ID, POISON_FLAG)), doses: changes.doses };
			lines.push(t("spycraft.requested.doses", { item: item.name, count: changes.doses, names }));
		}
		if ("power" in changes) lines.push(t("spycraft.requested.power", { item: item.name, power: facts.item.power + changes.power, names }));
		updates.push(update);
	}
	return { updates, lines };
}

/**
 * Give what the character's feats add to gear they requested, and say so: for gear marked as requested after it
 * arrived, or ammunition loaded into the weapon it was requested for.
 * @param {Actor} actor
 * @param {Item[]} items
 * @returns {Promise<void>}
 */
export async function giveRequested(actor, items) {
	const { updates, lines } = await requestedUpdates(actor, items);
	if (!updates.length) return;
	await actor.updateEmbeddedDocuments("Item", updates);
	await postNote(actor, lines.join(" "));
}

/** Items just added, by agent, waiting to be given what they bring together. */
const ARRIVING = new Map();

/** Arrival work queued or under way. */
const PENDING = new Set();

/**
 * Keep track of a piece of arrival work until it ends. An error is logged, as the hooks always have.
 * @param {Promise} work
 */
function track(work) {
	const promise = work.catch((error) => console.error(error)).finally(() => PENDING.delete(promise));
	PENDING.add(promise);
}

/**
 * Wait until what new gear brings has all been given, including what arrives along the way (included gear brings
 * its own). Code that copies an agent just after adding gear, such as the premades build, waits on this.
 * @returns {Promise<void>}
 */
export async function arrivalsSettled() {
	while (PENDING.size) await Promise.all([...PENDING]);
}

/**
 * Gather the items one creation adds to an agent, so giveArrivals takes them in one go: one update, one note.
 * @param {Item} item
 */
function queueArrival(item) {
	const actor = item.parent;
	const queued = ARRIVING.get(actor);
	if (queued) {
		queued.push(item);
		return;
	}
	ARRIVING.set(actor, [item]);
	// The hooks for one creation's items all run before this.
	track(new Promise((resolve) => setTimeout(resolve, 0)).then(() => {
		const items = ARRIVING.get(actor) ?? [];
		ARRIVING.delete(actor);
		return giveArrivals(actor, items.filter((entry) => actor.items.has(entry.id)));
	}));
}

/**
 * Log an item a player's agent just gained, if it's a Thief's prize gained outside the Intel Phase (p405; M137): not the
 * mission bundle's.
 * @param {Item} item
 */
async function logPrize(item) {
	if (!playerAgents().includes(item.parent)) return;
	const { inIntelPhase } = await import("./campaign.js");
	// The mission bundle's gear never counts, even handed out after the phase (p219, p431).
	if (!prizeGained({ caliber: item.system.caliber, price: item.system.price, source: item.system.pick?.source ?? "" }, inIntelPhase())) return;
	const { logEvent } = await import("./events.js");
	await logEvent("prizes", { name: item.name, caliber: Number(item.system.caliber) || 0, price: Number(item.system.price) || 0 });
}

/** Called during init: the user who adds the gear gives what comes with it. */
export function registerGearArrivals() {
	Hooks.on("renderChatMessageHTML", activateDartNote);
	Hooks.on("createItem", (item, _options, userId) => {
		if (userId !== game.user.id || item.parent?.type !== "agent" || !GEAR_TYPES.includes(item.type)) return;
		queueArrival(item);
	});
	// A prize a player's agent gains outside the Intel Phase, for the Thief's trigger (p405; M137): a field Request, a
	// Reserve pick, a Caliber-rise swap or a hand-off. Logged on the active GC's client, which keeps the event log.
	Hooks.on("createItem", (item) => {
		if (!game.user.isActiveGM || item.parent?.type !== "agent" || !GEAR_TYPES.includes(item.type) || item.system.includedWith) return;
		track(logPrize(item));
	});
	// An agent made with its gear, as the builder makes one, brings it in one go.
	Hooks.on("createActor", (actor, _options, userId) => {
		if (userId !== game.user.id || actor.type !== "agent") return;
		track(giveArrivals(actor, actor.items.filter((item) => GEAR_TYPES.includes(item.type))));
	});
	// Gear marked as requested after it arrived, or ammunition loaded into the weapon it was requested for.
	Hooks.on("updateItem", (item, changes, _options, userId) => {
		if (userId !== game.user.id || item.parent?.type !== "agent") return;
		const source = foundry.utils.getProperty(changes, "system.pick.source");
		const loaded = item.type === "ammunition" && foundry.utils.hasProperty(changes, "system.weapon");
		if (REQUESTED_SOURCES.includes(source) || loaded) track(giveRequested(item.parent, [item]));
	});
}
