import { MISSION_START_ORDER, registerMissionStart } from "./mission-steps.js";
import { postCard, renderCard } from "../chat/cards.js";
import { ATTRIBUTES, ORIGIN_TYPES } from "../config.js";
import { t, warn } from "../i18n.js";
import {
	FACT_KINDS,
	addEffect,
	forgetFact,
	hiddenFacts,
	missionOver,
	parseFact,
	relocateChoices,
	relocateSites,
	revealFacts,
	statBlockAccess,
	statBlockReaders,
	turnedBy
} from "../rules/intel.js";
import { INTEL_HOOK, SETTINGS, getSetting, setSetting } from "../settings.js";
import { npcStatBlock } from "../sheets/NpcSheet.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { chooseMany, chooseOption } from "./check.js";
import { serialQueue } from "../queries.js";
import { membersOf, organizationOf } from "./membership.js";
import { spycraftDialog } from "../dialogs.js";
import { replacementUpdate } from "../foundry-compat.js";

/**
 * What sides learn in Dramatic Conflicts, and what outlasts them
 * (module/rules/intel.js). An organization keeps who knows each of its
 * secrets; the `intel` world setting keeps the log of what was learned, with
 * what the GC wrote down for the free-form Advantages, and the effects that
 * last beyond a conflict. Only the GC writes either; each player reads what
 * their own characters know.
 */

/** @returns {{log: object[], effects: object[]}} A copy of the world's intel. */
export function intelStore() {
	const store = foundry.utils.deepClone(getSetting(SETTINGS.intel) ?? {});
	return { log: store.log ?? [], effects: store.effects ?? [] };
}

/** @returns {object[]} The world's lasting intel effects, uncopied: read them, never change them. */
export const intelEffects = () => getSetting(SETTINGS.intel)?.effects ?? [];

/** Every write to the Intel store, one after another, so two from the same base can't leave a hole (M157). */
const writes = serialQueue();

/**
 * Change the Intel store: read it fresh, in its turn after every write before, and save what `change` gives.
 * @param {(store: {log: object[], effects: object[]}) => object|null|undefined} change The store to save, or nothing.
 * @returns {Promise<void>}
 */
const changeStore = (change) => writes(async () => {
	const next = change(intelStore());
	if (next) await setSetting(SETTINGS.intel, next);
});

/**
 * @param {string} uuid
 * @returns {Actor|null}
 */
const actorOf = (uuid) => (uuid ? fromUuidSync(uuid) : null) ?? null;

/**
 * Who knows what a side learns: its characters, and the organization it
 * speaks for, so every member reads it.
 * @param {Actor[]} characters
 * @param {string} [organization] The side's organization's UUID.
 * @returns {string[]}
 */
export const knowersFrom = (characters, organization = "") => [...new Set([...characters.map((actor) => actor.uuid), ...(organization ? [organization] : [])])];

/**
 * The knowers a user reads for: the characters they own and those characters'
 * organizations. Null for a GC, who reads everything.
 * @param {User} [user=game.user]
 * @returns {string[]|null}
 */
export function userKnowers(user = game.user) {
	if (user.isGM) return null;
	const owned = game.actors.filter((actor) => ["agent", "npc"].includes(actor.type) && actor.testUserPermission(user, "OWNER"));
	return [...new Set([...owned.map((actor) => actor.uuid), ...owned.map((actor) => organizationOf(actor)?.uuid).filter(Boolean)])];
}

/**
 * @param {string[]} knowers
 * @returns {string} Their names, for the GC.
 */
export const knowerNames = (knowers) => (knowers ?? []).map((uuid) => actorOf(uuid)?.name).filter(Boolean).join(", ");

/**
 * An organization's members, as the rules sort them: player characters,
 * special, standard and animal NPCs (p379–381), and whether each leads it, for its Image's public record (p394; M143).
 * @param {Actor} organization
 * @returns {{id: string, kind: string, leader: boolean}[]}
 */
export const memberKinds = (organization) => membersOf(organization)
	.map((actor) => ({ id: actor.id, kind: actor.type === "agent" ? "agent" : actor.system.category, leader: Boolean(actor.system.organization?.leader) }));

/** @param {Actor} organization @returns {object} What the rules read: the stored data, with what's known. */
const orgData = (organization) => organization.system._source;

/**
 * A rival agent's profile (p379): Origin, attributes, classes and feats.
 * @param {Actor} actor
 * @returns {string}
 */
function agentProfile(actor) {
	const system = actor.system;
	const names = (types) => actor.items.filter((item) => types.includes(item.type)).map((item) => item.name);
	const attributes = ATTRIBUTES.map((key) => `${t(`spycraft.attributesAbbr.${key}`)} ${system.attributes[key].permanent ?? system.attributes[key].base}`).join(", ");
	const classes = (system.classes ?? []).filter((cls) => cls.level > 0).map((cls) => `${cls.name} ${cls.level}`).join(" / ");
	return t("spycraft.intel.agentProfile", {
		name: actor.name,
		origin: names(ORIGIN_TYPES).join(", ") || "—",
		attributes,
		classes: classes || "—",
		feats: names(["feat"]).join(", ") || "—"
	});
}

/**
 * A character's profile or stat block, as the knowers get it.
 * @param {Actor|undefined} actor
 * @returns {string}
 */
function characterSheet(actor) {
	if (!actor) return "";
	if (actor.type === "agent") return agentProfile(actor);
	try {
		return npcStatBlock(actor);
	} catch {
		return actor.name;
	}
}

/**
 * A fact in words: what it is, and what it tells the knowers.
 * @param {Actor} organization
 * @param {string} id A fact id (module/rules/intel.js).
 * @param {object} [options]
 * @param {boolean} [options.located=true] Whether a Site's place is known too.
 * @returns {{label: string, detail: string, block: boolean}|null}
 */
export function describeFact(organization, id, { located = true } = {}) {
	const fact = parseFact(id);
	const system = organization.system;
	if (!fact) return null;
	const site = fact.index != null ? system.sites[fact.index] : null;
	switch (fact.kind) {
		case "goal": {
			const goal = system.goals[fact.index];
			return goal ? { label: t("spycraft.intel.facts.goal", { goal: t(`spycraft.organization.goals.${goal.key}`) }), detail: goal.means, block: false } : null;
		}
		case "history":
			return {
				label: t("spycraft.intel.facts.history"),
				detail: system.turningPoints.slice(0, system.ratings.history)
					.map((point) => [t(`spycraft.organization.turningPoints.${point.key}`), point.details].filter(Boolean).join(": ")).join("; "),
				block: false
			};
		case "rating":
			return { label: t("spycraft.intel.facts.rating", { rating: t(`spycraft.organization.ratings.${fact.rating}`) }), detail: String(system.ratings[fact.rating]), block: false };
		case "site":
		case "location":
			if (!site) return null;
			return {
				label: t("spycraft.intel.facts.site", { site: t(`spycraft.organization.sites.${site.key}`) }),
				detail: located ? (site.name || t("spycraft.intel.facts.located")) : t("spycraft.intel.facts.unlocated"),
				block: false
			};
		case "hq":
			return { label: t("spycraft.intel.facts.hq"), detail: system.headquarters || t("spycraft.intel.facts.located"), block: false };
		case "codeName": {
			const actor = game.actors.get(fact.actor);
			return actor ? { label: t("spycraft.intel.facts.codeName"), detail: actor.name, block: false } : null;
		}
		default: {
			const actor = game.actors.get(fact.actor);
			if (!actor) return null;
			// A known stat block opens the NPC's sheet to those who know it (shareStatBlocks).
			const sheet = fact.kind === "stats" && actor.type === "npc" && actor.testUserPermission(game.user, "LIMITED") ? actor.uuid : "";
			return { label: t(`spycraft.intel.facts.${fact.kind}`, { name: actor.name }), detail: characterSheet(actor), block: true, sheet };
		}
	}
}

/**
 * A fact as the picker lists it, without giving away its detail beyond what it is.
 * @param {Actor} organization
 * @param {{id: string, kind: string}} fact
 * @returns {string}
 */
function pickerLabel(organization, fact) {
	const described = describeFact(organization, fact.id, { located: false });
	if (!described) return fact.id;
	if (fact.kind === "location") return t("spycraft.intel.pick.location", { site: described.label });
	if (fact.kind === "codeName") return t("spycraft.intel.pick.codeName", { name: described.detail });
	if (["goal", "site", "profile", "stats"].includes(fact.kind)) {
		const name = fact.kind === "site" && organization.system.sites[fact.index]?.name ? ` (${organization.system.sites[fact.index].name})` : "";
		return `${described.label}${name}`;
	}
	return described.label;
}

/**
 * Whisper a card of what was learned to the GC and the knowers' owners.
 * @param {object} card {title, subtitle, lines: {label, detail, block}[], text}
 * @param {string[]} knowers
 */
async function postIntelCard(card, knowers) {
	const owners = game.users.filter((user) => user.isGM || knowers.some((uuid) => actorOf(uuid)?.testUserPermission(user, "OWNER")));
	const content = await renderCard("intel-card", card);
	return postCard(null, content, { whisper: owners.map((user) => user.id), flags: { intelCard: true } });
}

/**
 * Add a log entry. GC only.
 * @param {object} entry {title, source, organization, knowers, lines, text}
 */
export async function addLog(entry) {
	await changeStore((store) => {
		store.log.push({ id: foundry.utils.randomID(), created: Date.now(), lines: [], text: "", ...entry });
		return store;
	});
}

/**
 * Record effects that outlast a conflict. GC only.
 * @param {object[]} effects
 */
export async function addEffects(effects) {
	if (effects.length) await settleEffects((list) => list, effects);
}

/**
 * Keep only the effects `keep` passes, then add more, in one write. GC only.
 * @param {(effects: object[]) => object[]} keep
 * @param {object[]} [effects]
 */
export async function settleEffects(keep, effects = []) {
	await changeStore((store) => {
		store.effects = keep(store.effects);
		for (const effect of effects) store.effects = addEffect(store.effects, { id: foundry.utils.randomID(), created: Date.now(), ...effect });
		return store;
	});
}

/**
 * Drop a log entry or an effect. GC only.
 * @param {"log"|"effects"} list
 * @param {string} id
 */
export async function removeIntel(list, id) {
	await changeStore((store) => {
		if (!store[list]) return null;
		store[list] = store[list].filter((entry) => entry.id !== id);
		return store;
	});
}

/**
 * Whether any of an organization's facts of these kinds are still hidden from the knowers.
 * @param {Actor} organization
 * @param {string[]} knowers
 * @param {string[]} kinds
 * @returns {boolean}
 */
export const hasHiddenIntel = (organization, knowers, kinds) => hiddenFacts(orgData(organization), memberKinds(organization), knowers, kinds).length > 0;

/**
 * The GC picks which of an organization's hidden facts the knowers learn,
 * up to `pieces` of them, from the kinds the Advantage allows; or with `all`,
 * they learn every one. The organization records it, the log keeps it, and
 * the knowers' owners get a card of it.
 * @param {Actor} organization
 * @param {string[]} knowers
 * @param {object} options
 * @param {string[]} options.kinds
 * @param {number} [options.pieces=Infinity]
 * @param {boolean} [options.all=false]
 * @param {string} options.title  What it came from, e.g. "Intelligence ×2".
 * @param {string} [options.source] The conflict's name.
 * @param {string} [options.who]   The knowers' side, in words.
 * @returns {Promise<number|false>} How many facts were revealed, or false for none.
 */
export async function revealIntel(organization, knowers, { kinds, pieces = Infinity, all = false, title, source = "", who = "" }) {
	const facts = hiddenFacts(orgData(organization), memberKinds(organization), knowers, kinds);
	if (!facts.length) {
		warn("spycraft.intel.nothingHidden", { name: organization.name });
		return false;
	}
	let chosen = facts.map((fact) => fact.id);
	if (!all) {
		const limit = Number.isFinite(pieces) ? pieces : facts.length;
		const picked = await chooseMany({
			title: t("spycraft.intel.pick.title", { title }),
			icon: "fa-solid fa-user-secret",
			hint: t("spycraft.intel.pick.hint", { name: who || knowerNames(knowers), count: limit, organization: organization.name }),
			entries: facts.map((fact) => ({ id: fact.id, label: pickerLabel(organization, fact) })),
			ok: t("spycraft.intel.pick.ok")
		});
		if (!picked?.size) return false;
		if (picked.size > limit) {
			warn("spycraft.intel.pick.tooMany", { count: limit });
			return false;
		}
		chosen = [...picked];
	}
	await organization.update({ system: revealFacts(orgData(organization), knowers, chosen) });
	await shareStatBlocks(organization);
	const lines = chosen.map((id) => describeFact(organization, id)).filter(Boolean);
	const entry = { title, source, organization: { uuid: organization.uuid, name: organization.name }, knowers, who, lines };
	await addLog(entry);
	await postIntelCard({ title: t("spycraft.intel.card.title", { name: organization.name }), subtitle: title, who, lines }, knowers);
	// How many facts were given away, for Revelation's dice, one a fact (p372, p380).
	return chosen.length;
}

/**
 * Ask the GC for a few lines of text.
 * @param {object} input
 * @param {string} input.title
 * @param {string} input.hint
 * @param {string} input.ok
 * @returns {Promise<string|null>}
 */
async function askText({ title, hint, ok }) {
	const form = await spycraftDialog.input({
		window: { title, icon: "fa-solid fa-user-secret" },
		content: `<p class="hint">${foundry.utils.escapeHTML(hint)}</p><textarea name="text" rows="5" class="spycraft-intel__textarea"></textarea>`,
		ok: { label: ok, icon: "fa-solid fa-check" },
		rejectClose: false
	});
	const text = String(form?.text ?? "").trim();
	return text || null;
}

/**
 * The GC writes down what a free-form Advantage gave the knowers: Slip's
 * clues and secrets, the files Extract File copied, or an organization's
 * secrets the system doesn't hold. The log keeps it and the knowers get a card.
 * @param {object} input
 * @param {string[]} input.knowers
 * @param {string} input.title
 * @param {string} input.hint    What to write down.
 * @param {string} [input.source]
 * @param {string} [input.who]
 * @returns {Promise<boolean>}
 */
export async function writeIntelNote({ knowers, title, hint, source = "", who = "" }) {
	const text = await askText({ title, hint, ok: t("spycraft.intel.note.ok") });
	if (!text) return false;
	await addLog({ title, source, knowers, who, text });
	await postIntelCard({ title: t("spycraft.intel.card.noteTitle"), subtitle: title, who, text }, knowers);
	return true;
}

/**
 * Relocate (p380): the organization moves Sites somewhere the knowers don't
 * know. The GC picks them, those the knowers have found first. The log
 * keeps it for the organization's side.
 * @param {Actor} organization
 * @param {string[]} knowers Who loses track of them.
 * @param {number} pieces
 * @param {object} input
 * @param {string} input.title
 * @param {string[]} input.owners The organization's side, who knows it moved them.
 * @param {string} [input.source]
 * @returns {Promise<boolean>}
 */
export async function relocateIntel(organization, knowers, pieces, { title, owners, source = "" }) {
	const indexes = relocateChoices(orgData(organization), knowers);
	if (!indexes.length) {
		warn("spycraft.conflict.noSites", { name: organization.name });
		return false;
	}
	const picked = await chooseMany({
		title,
		icon: "fa-solid fa-truck-moving",
		hint: t("spycraft.intel.relocateHint", { name: organization.name, count: pieces }),
		entries: indexes.map((index) => ({ id: `site-${index}`, label: pickerLabel(organization, { id: `site-${index}`, kind: "site", index }) })),
		ok: t("spycraft.conflict.applyChange")
	});
	if (!picked?.size) return false;
	if (picked.size > pieces) {
		warn("spycraft.intel.pick.tooMany", { count: pieces });
		return false;
	}
	const moved = [...picked].map((id) => parseFact(id).index);
	await organization.update({ "system.sites": relocateSites(orgData(organization).sites, knowers, moved) });
	const lines = moved.map((index) => describeFact(organization, `site-${index}`)).filter(Boolean);
	await addLog({ title, source, organization: { uuid: organization.uuid, name: organization.name }, knowers: owners, lines });
	return true;
}

/**
 * The GC wipes a fact from everyone's knowledge.
 * @param {Actor} organization
 * @param {string} id
 */
export async function forgetIntel(organization, id) {
	await organization.update({ system: forgetFact(orgData(organization), id) });
	await shareStatBlocks(organization);
}

/** The flag on an NPC recording the players its sheet was opened to by a known stat block. */
const READERS_FLAG = "intelReaders";

/**
 * Let the players who know a character's stat block open its sheet, and
 * close it again to those who've forgotten it (p379–381). Limited ownership
 * opens the sheet without sharing the token's sight. GC only.
 * @param {Actor} organization
 */
export async function shareStatBlocks(organization) {
	if (!game.user.isGM) return;
	const knowersByUser = Object.fromEntries(game.users.filter((user) => !user.isGM).map((user) => [user.id, userKnowers(user) ?? []]));
	const readers = statBlockReaders(orgData(organization).known?.characters ?? [], knowersByUser);
	const level = CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED;
	const updates = [];
	for (const [id, users] of Object.entries(readers)) {
		const actor = game.actors.get(id);
		if (!actor || actor.type !== "npc") continue;
		const access = statBlockAccess(actor._source.ownership, actor.getFlag(SYSTEM_ID, READERS_FLAG) ?? [], users, level);
		if (!access) continue;
		// A null level drops the user's entry, so the whole mapping is replaced.
		const ownership = { ...actor._source.ownership };
		for (const [user, value] of Object.entries(access.ownership)) {
			if (value === null) delete ownership[user];
			else ownership[user] = value;
		}
		updates.push({
			_id: actor.id,
			...replacementUpdate("ownership", ownership),
			[`flags.${SYSTEM_ID}.${READERS_FLAG}`]: access.shared
		});
	}
	if (updates.length) await Actor.implementation.updateDocuments(updates);
}

/**
 * Pick knowers from the world's agents and organizations: the GC's own
 * reveals and notes, for what agents learn outside a conflict (Research, a
 * contact, a Canvass Area).
 * @param {string} title
 * @returns {Promise<string[]|null>}
 */
async function chooseKnowers(title) {
	const candidates = game.actors.filter((actor) => ["agent", "organization"].includes(actor.type))
		.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, game.i18n.lang));
	if (!candidates.length) {
		warn("spycraft.intel.noKnowers");
		return null;
	}
	const team = playerAgents();
	const picked = await chooseMany({
		title,
		icon: "fa-solid fa-users",
		hint: t("spycraft.intel.knowersHint"),
		entries: candidates.map((actor) => ({ id: actor.id, label: `${actor.name} (${t(`TYPES.Actor.${actor.type}`)})`, checked: team.includes(actor) })),
		ok: t("spycraft.intel.next")
	});
	if (!picked?.size) return null;
	return [...picked].map((id) => game.actors.get(id)?.uuid).filter(Boolean);
}

/** The GC reveals an organization's facts by hand, any kind and as many as they like. */
export async function manualReveal() {
	const organizations = game.actors.filter((actor) => actor.type === "organization");
	if (!organizations.length) return warn("spycraft.intel.noOrganizations");
	const title = t("spycraft.intel.reveal");
	const choice = await chooseOption({
		title,
		label: t("spycraft.intel.organization"),
		options: organizations.map((actor) => ({ value: actor.id, label: actor.name })),
		ok: t("spycraft.intel.next")
	});
	const organization = choice ? game.actors.get(choice) : null;
	if (!organization) return null;
	const knowers = await chooseKnowers(title);
	if (!knowers) return null;
	return revealIntel(organization, knowers, { kinds: FACT_KINDS, title, who: knowerNames(knowers) });
}

/** The GC writes down something agents learned, by hand. */
export async function manualNote() {
	const title = t("spycraft.intel.addNote");
	const knowers = await chooseKnowers(title);
	if (!knowers) return null;
	return writeIntelNote({ knowers, title, hint: t("spycraft.intel.note.hint"), who: knowerNames(knowers) });
}

/**
 * The Conspiracy that turned a character this mission, if one did (p379): read for a token's actor by the actor it
 * comes from as well.
 * @param {Actor} actor
 * @param {object[]} [effects] The world's intel effects, when the caller already has them.
 * @returns {object|null}
 */
export function turnedCharacter(actor, effects = null) {
	if (actor?.type !== "npc") return null;
	effects ??= intelEffects();
	return turnedBy(effects, actor.uuid) ?? (actor.isToken && actor.id ? turnedBy(effects, `Actor.${actor.id}`) : null);
}

/** A new mission clears the effects that last a mission (p375, p379). GC only. */
export async function startMissionIntel() {
	await changeStore((store) => {
		const effects = missionOver(store.effects);
		return effects.length === store.effects.length ? null : { ...store, effects };
	});
}

/** Called during init: what's known changes with the organizations, and who's in them. */
export function registerIntel() {
	// Silhouettes, Conspiracies, Access Points and Free Time last a mission (p375, p379).
	registerMissionStart(() => startMissionIntel(), { order: MISSION_START_ORDER.resets });
	Hooks.on("updateActor", (actor, changes) => {
		if (actor.type === "organization" || foundry.utils.hasProperty(changes, "system.organization")) Hooks.callAll(INTEL_HOOK);
	});
	// A character a Conspiracy turned won't fight on the organization's behalf this mission (p379). The GC can lift
	// it in the Intel window.
	Hooks.on("preCreateCombatant", (combatant) => {
		const actor = combatant.actor;
		if (!turnedCharacter(actor)) return true;
		warn("spycraft.intel.turnedRefuses", { name: actor.name });
		return false;
	});
}
