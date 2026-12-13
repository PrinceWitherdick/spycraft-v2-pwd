import { flagState, postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import {
	AMMO_KINDS,
	SHOT_FEAT,
	ammoColumns,
	ammoState,
	cartridgeOf,
	chosenAmmo,
	loadCylinder,
	loadDamage,
	loadError,
	reload,
	reloadHalves,
	roundEffects,
	sourceShots,
	stockpileReloads
} from "../rules/ammo.js";
import { bottomlessClip } from "../rules/campaign-qualities.js";
import { hasQuality, parseQualities } from "../rules/gear-codes.js";
import { hostFits } from "../rules/gear-fit.js";
import { punishingSubdual } from "../rules/combat.js";
import { incidentalCharge } from "../rules/readiness.js";
import { SETTINGS, getSetting } from "../settings.js";
import { registerAttackStep } from "./attack-steps.js";
import { activeCampaign } from "./campaign.js";
import { formDialog } from "./check.js";
import { refusedInGrapple } from "./grapple.js";
import { takeAction } from "./combat-actions.js";
import { addStatus } from "./conditions.js";
import { workingFeatNames } from "./feat-rules.js";
import { combatantOf, inCombat } from "./initiative.js";
import { reloadQuirks } from "./weapon-quirks.js";
import { shownReminders } from "../rules/known-boxes.js";
import { systemFields } from "../data-models/fields.js";

/**
 * An agent's ammunition in play (module/rules/ammo.js): the shots in each
 * weapon, reloading from the stockpile it came with or from ammunition items
 * linked to it, the shots given back when an attack's card is deleted,
 * refilling at the end of a mission, and what the round loaded does to an
 * attack. NPCs count shots too, behind the npcAmmo setting (p447; M125): their
 * stockpiles come from module/rules/ammo.js npcStockpiles.
 */

/** Flag on a note for shots fired without an attack card (Cover Fire, Suppressive Fire). */
export const AMMO_FLAG = "ammo";

/**
 * Whether an attack with this weapon counts shots.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export function tracksAmmo(actor, weapon) {
	if (!weapon?.system.ammoState?.tracked) return false;
	// NPCs count shots too, behind the npcAmmo setting (p447; M125).
	if (actor?.type !== "agent" && !(actor?.type === "npc" && getSetting(SETTINGS.npcAmmo))) return false;
	// Bottomless clip: a weapon whose stockpile holds 5 shots or more never runs out (p408).
	return !bottomlessClip(activeCampaign(), chosenAmmo(weapon.system.ammoOptions, weapon.system.ammoChoice));
}

/**
 * @param {Item} weapon
 * @returns {import("../rules/ammo.js").AmmoOption|null}
 */
const optionOf = (weapon) => chosenAmmo(weapon.system.ammoOptions, weapon.system.ammoChoice);

/**
 * An owned ammunition item as a stockpile: its stored reloads, or all its
 * stockpiles' worth of the linked weapon's code (p322), and its part-used magazines.
 * @param {Item} ammunition
 * @param {Item} weapon
 * @returns {import("../rules/ammo.js").AmmoSource}
 */
function ammunitionSource(ammunition, weapon) {
	const stored = ammunition.system.reloads;
	return {
		reloads: stored ?? stockpileReloads(optionOf(weapon), ammunition.system.stockpiles),
		partials: [...(ammunition.system.partials ?? [])]
	};
}

/**
 * The name of the stockpile a weapon came with: the ammunition item saying
 * what it is, or plain "stockpile it came with".
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {string}
 */
function includedName(actor, weapon) {
	const described = weapon.system.stockpileAmmo ? actor.items.get(weapon.system.stockpileAmmo) : null;
	return described ? t("spycraft.ammo.includedAs", { name: described.name }) : t("spycraft.ammo.included");
}

/**
 * Whether ammunition tied to no weapon may be loaded in this one: its Available For allows it (Table 4.62, p322; F-065).
 * One tied to a weapon that's gone counts as tied to none.
 * @param {Actor} actor
 * @param {Item} ammunition
 * @param {Item} weapon
 * @returns {boolean}
 */
function looseFits(actor, ammunition, weapon) {
	if (ammunition.type !== "ammunition" || (ammunition.system.weapon && actor.items.has(ammunition.system.weapon))) return false;
	const system = weapon.system;
	return hostFits({ type: "ammunition", availableFor: ammunition.system.availableFor }, {
		type: "weapon", name: weapon.name, category: system.category, subCategory: system.subCategory, qualityList: system.qualityList, hands: system.hands,
		sizeCategory: system.sizeCategory, fireModes: system.fireModes, ammoOptions: system.ammoOptions, errorRange: system.errorRange
	});
}

/**
 * Where a weapon can reload from: the stockpile that came with it, then each
 * ammunition item linked to it, and with `loose`, the ammunition tied to no weapon that fits it (F-065).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {{loose?: boolean}} [options]
 * @returns {{id: string, name: string, source: import("../rules/ammo.js").AmmoSource, shots: number, loose?: boolean}[]}
 *   `id` is "" for the first stockpile; `shots` counts loose shots and those in magazines.
 */
export function reloadSources(actor, weapon, { loose = false } = {}) {
	const state = weapon.system.ammoState;
	const entry = (id, name, source) => ({ id, name, source, shots: sourceShots(state, source) });
	const linked = actor.items.filter((item) => (item.type === "ammunition") && (item.system.weapon === weapon.id))
		.map((item) => entry(item.id, item.name, ammunitionSource(item, weapon)));
	const untied = loose ? actor.items.filter((item) => looseFits(actor, item, weapon))
		.map((item) => ({ ...entry(item.id, item.name, ammunitionSource(item, weapon)), loose: true })) : [];
	return [entry("", includedName(actor, weapon), { reloads: state.reloads, partials: state.partials }), ...linked, ...untied];
}

/**
 * The ammunition item a weapon fires now: the one loaded, or the one saying
 * what its first stockpile is.
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {Item|null}
 */
export function loadedAmmoItem(actor, weapon) {
	// A cylinder fires its rounds in the order they were loaded (p316; M146).
	const next = weapon?.system.cylinder?.length ? weapon.system.cylinder[0] : weapon?.system.loadedAmmo;
	const id = next || weapon?.system.stockpileAmmo;
	const item = id ? actor?.items.get(id) : null;
	return item?.type === "ammunition" ? item : null;
}

/**
 * The name of what a weapon has loaded, or "" for plain rounds.
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {string}
 */
export function loadedAmmoName(actor, weapon) {
	return loadedAmmoItem(actor, weapon)?.name ?? "";
}

/**
 * The update that saves a stockpile: the weapon's own, or an ammunition item's.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {string} id
 * @param {import("../rules/ammo.js").AmmoSource} source
 * @returns {object|null} An embedded Item update, or null for an item that's gone.
 */
function sourceUpdate(actor, weapon, id, source) {
	if (id && !actor.items.has(id)) return null;
	return { _id: id || weapon.id, "system.reloads": source.reloads, "system.partials": source.partials };
}

/**
 * Load a weapon from a stockpile, putting what came out back in its own (p361), with no action taken or note posted.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {{id: string, name: string, source: import("../rules/ammo.js").AmmoSource}} chosen One of reloadSources.
 * @param {ReturnType<typeof reloadSources>} all Every source, for the one now loaded.
 * @returns {Promise<{loaded: number}|null>} Null when the weapon is already full.
 */
async function loadFrom(actor, weapon, chosen, all) {
	const state = weapon.system.ammoState;
	const currentId = weapon.system.loadedAmmo;
	// A revolving launcher's cylinder takes another kind behind what's in it, in a set order (p316; M146).
	const rounds = weapon.system.cylinder;
	const same = chosen.id === currentId || Boolean(rounds);
	// What's loaded goes back to its own stockpile; one that's gone takes it with it.
	const current = same ? null : (all.find((entry) => entry.id === currentId)?.source ?? { reloads: 0, partials: [] });
	const result = reload({ feed: state.feed, capacity: state.capacity, loaded: state.loaded, from: chosen.source, current, speedloader: Boolean(weapon.system.speedloader) });
	if (!result) return null;

	// A spring-driven weapon must be wound again before it fires (the Striker, p312; M81).
	const updates = new Map([[weapon.id, {
		_id: weapon.id, "system.shots": result.loaded, "system.loadedAmmo": chosen.id, "system.magazine": foundry.utils.randomID(), ...reloadQuirks(weapon),
		...(rounds ? { "system.chambers": loadCylinder(rounds, chosen.id, result.loaded - state.loaded) } : {})
	}]]);
	const merge = (update) => {
		if (update) updates.set(update._id, { ...(updates.get(update._id) ?? {}), ...update });
	};
	merge(sourceUpdate(actor, weapon, chosen.id, result.from));
	// Ammunition tied to no weapon is tied to this one as it's loaded (F-065).
	if (chosen.loose) merge({ _id: chosen.id, "system.weapon": weapon.id });
	if (result.current) merge(sourceUpdate(actor, weapon, currentId, result.current));
	await actor.updateEmbeddedDocuments("Item", [...updates.values()]);
	return result;
}

/**
 * Reload every weapon a character carries that isn't full, each from what it has loaded or else its first stockpile
 * with shots, as a fight ends (the wrap-up card, M156). No action is taken, since the fight is over, and nothing asks:
 * a weapon with a choice keeps to the kind it fires. One-shot weapons are left (p304).
 * @param {Actor} actor
 * @returns {Promise<{weapon: string, count: number, ammo: string}[]>} What was loaded.
 */
export async function reloadFromStockpiles(actor) {
	if (!actor?.isOwner) return [];
	const done = [];
	for (const weapon of actor.items.filter((item) => item.type === "weapon")) {
		if (!tracksAmmo(actor, weapon) || hasQuality(weapon.system.qualityList, "ONE")) continue;
		const state = weapon.system.ammoState;
		if (state.loaded >= state.capacity) continue;
		const all = reloadSources(actor, weapon);
		const sources = all.filter((entry) => entry.shots > 0);
		const chosen = sources.find((entry) => entry.id === weapon.system.loadedAmmo) ?? sources[0];
		if (!chosen) continue;
		const result = await loadFrom(actor, weapon, chosen, all).catch((error) => {
			console.error(error);
			return null;
		});
		if (result) done.push({ weapon: weapon.name, count: result.loaded, ammo: chosen.name });
	}
	return done;
}

/**
 * Take the Reload action (p361) with a weapon: pick what to load when there's
 * a choice, reload it, put what came out back in its stockpile, and note it
 * in the chat log.
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {Promise<void>}
 */
export async function reloadWeapon(actor, weapon) {
	if (!weapon?.isOwner) return warn("spycraft.dice.notOwner", { name: weapon?.name ?? actor.name });
	// A Reload is no grapple check, the only action a grapple participant takes (p359; F-031).
	if (refusedInGrapple(actor)) return;
	if (!tracksAmmo(actor, weapon)) return;
	// A one-shot weapon is thrown away once fired (p304).
	if (hasQuality(weapon.system.qualityList, "ONE")) return warn("spycraft.ammo.oneShot", { weapon: weapon.name });
	const all = reloadSources(actor, weapon, { loose: true });
	const sources = all.filter((entry) => entry.shots > 0);
	if (!sources.length) return warn("spycraft.ammo.noReloads", { weapon: weapon.name });
	const currentId = weapon.system.loadedAmmo;
	let chosen = sources[0];
	if (sources.length > 1) {
		const form = await formDialog("reload", {
			sources: sources.map(({ id, name, shots }) => ({ value: id, label: t("spycraft.ammo.source", { name, shots }) })),
			selected: sources.some((entry) => entry.id === currentId) ? currentId : sources[0].id
		}, t("spycraft.ammo.reloadTitle", { weapon: weapon.name }), { label: t("spycraft.ammo.reload"), icon: "fa-solid fa-rotate", okIcon: "fa-solid fa-rotate", width: 360 });
		if (!form) return;
		chosen = sources.find((entry) => entry.id === (form.source ?? "")) ?? sources[0];
	}

	const result = await loadFrom(actor, weapon, chosen, all);
	if (!result) return warn("spycraft.ammo.full", { weapon: weapon.name });
	// A Reload is a half action, or as many as slow loading says (p304, p361).
	// The Reload as one action, for the feats that make it cheaper (Quick Draw, p177).
	// Reload has the Proficiency tag: without the weapon's proficiency each part takes twice as long, and no feat
	// shortens it (Table 5.15, p354).
	const halves = reloadHalves(weapon.system.qualityList);
	const { basicsFor } = await import("./attack/weapons.js");
	const untrained = !basicsFor(actor, weapon).trained;
	// A one-half Reload is Incidental (p354, p361; M150): free once a round with a movement action, whichever comes first.
	const combatant = halves === 1 ? combatantOf(actor) : null;
	const incidental = combatant?.combat?.started ? incidentalCharge({
		moving: combatant.system.movedHalves > 0 || combatant.system.moved > 0, used: combatant.system.incidental, owed: combatant.system.incidentalOwed
	}) : null;
	if (halves > 0) await takeAction(actor, incidental?.time ?? (halves > 1 ? "full" : "half"), { action: "reload", untrained });
	if (incidental && !foundry.utils.isEmpty(incidental.fields) && combatant.isOwner) {
		await combatant.update(systemFields(incidental.fields));
	}
	for (let half = 2; half < halves; half++) await takeAction(actor, "half", { untrained });
	await postNote(actor, t("spycraft.ammo.reloaded", { name: actor.name, weapon: weapon.name, count: result.loaded, ammo: chosen.name }));
	if (untrained && halves > 0 && game.combat?.started && game.combat.getCombatantsByActor(actor).length) await postNote(actor, t("spycraft.combat.untrainedDoubled", { name: actor.name, action: t("spycraft.ammo.reload") }));
}

/**
 * What an attack card or note records about the shots it fired, so deleting
 * it gives them back.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {number} shots
 * @returns {{actor: string, weapon: string, source: string, magazine: string, shots: number}}
 */
export function firedRecord(actor, weapon, shots) {
	return { actor: actor.uuid, weapon: weapon.id, source: weapon.system.loadedAmmo, magazine: weapon.system.magazine, shots };
}

/**
 * Give an attack's shots back when its card is deleted, as long as the weapon
 * still has the same magazine in it: once it's been reloaded, the magazine
 * the shots came from is in the stockpile, and topping up the new one would
 * make shots from nothing. Clearing the whole chat log keeps them spent.
 * Runs for the user who deleted the card.
 * @param {ChatMessage} message
 * @param {object} options
 * @param {string} userId
 */
async function onDeleteMessage(message, options, userId) {
	if (userId !== game.user.id || options?.deleteAll) return;
	const record = flagState(message, "check")?.attack?.fired ?? flagState(message, AMMO_FLAG);
	if (!record?.shots) return;
	const actor = fromUuidSync(record.actor);
	const weapon = actor?.items.get(record.weapon);
	if (!weapon?.isOwner || !tracksAmmo(actor, weapon) || weapon.system.loadedAmmo !== record.source) return;
	if ((weapon.system.magazine ?? "") !== (record.magazine ?? "")) return;
	const state = weapon.system.ammoState;
	const shots = Math.min(state.capacity, state.loaded + record.shots);
	if (shots === state.loaded) return;
	await weapon.update({ "system.shots": shots });
	ui.notifications.info(t("spycraft.ammo.refunded", { weapon: weapon.name, count: shots - state.loaded }));
}

/**
 * The item updates that refill an agent's weapons and ammunition for the next
 * mission, and let go of ammunition that's gone.
 * @param {Actor} actor
 * @param {Set<string>} [deleted] Ids of items just deleted.
 * @returns {object[]}
 */
export function refillUpdates(actor, deleted = new Set()) {
	return actor.items.filter((item) => !deleted.has(item.id)).flatMap((item) => {
		const system = item.system;
		// A twin-magazine weapon's other magazine and a cylinder's order are refilled too (M146).
		const extra = (system.secondShots ?? null) !== null || system.secondAmmo || system.chambers?.length;
		if (item.type === "weapon" && ((system.shots !== null) || (system.reloads !== null) || system.loadedAmmo || system.partials.length || extra)) {
			return [{
				_id: item.id, "system.shots": null, "system.reloads": null, "system.partials": [], "system.loadedAmmo": "", "system.magazine": foundry.utils.randomID(),
				...(extra ? { "system.secondShots": null, "system.secondAmmo": "", "system.secondMagazine": "", "system.chambers": [] } : {})
			}];
		}
		if (item.type === "ammunition" && (system.reloads !== null || system.partials.length)) {
			return [{ _id: item.id, "system.reloads": null, "system.partials": [] }];
		}
		return [];
	});
}

/**
 * What's left in a weapon, for a sheet: "12/30", or "" for one that isn't tracked.
 * @param {Item} weapon
 * @returns {string}
 */
export function shotsLabel(weapon) {
	const state = weapon.system.ammoState ?? ammoState(null);
	return state.tracked ? `${state.loaded}/${state.capacity}` : "";
}

/**
 * @typedef {object} AmmoProfile  What the round in a weapon does to an attack with it (p322–323).
 * @property {Item|null} item        The ammunition item, if the round isn't plain.
 * @property {string} kind           A key of AMMO_KINDS.
 * @property {string} load           "", "hot" or "subsonic".
 * @property {object} effects        The AMMO_KINDS entry.
 * @property {string|null} damage    Damage in place of the weapon's: the round's own column, or Table 4.81's.
 * @property {string|null} errorThreat The round's own error/threat column.
 * @property {number} error          What the round's load adds to the error range: 1 hot-loaded (p319; M146).
 * @property {string|null} qualities The round's own qualities column, added to the weapon's.
 * @property {string[]} reminders    Rules left to the table, as keys of spycraft.ammo.reminders.
 */

/**
 * A weapon's qualities with its loaded round's own added (p322–323), as every attack with it reads them.
 * @param {Item|null} weapon
 * @param {AmmoProfile} profile ammoProfile(actor, weapon).
 * @returns {object[]}
 */
export const loadedQualities = (weapon, profile) => [...(weapon?.system.qualityList ?? []), ...parseQualities(profile.qualities ?? "")];

/**
 * What the round an agent's weapon has loaded does to an attack.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {AmmoProfile}
 */
export function ammoProfile(actor, weapon) {
	const item = actor?.type === "agent" ? loadedAmmoItem(actor, weapon) : null;
	const kind = item?.system.ammoKind ?? "standard";
	const load = item?.system.ammoLoad ?? "";
	// Shot lends Sharpshooter Basics to an attacker without it (p323).
	const holdsFeat = workingFeatNames(actor).includes(SHOT_FEAT.name);
	const effects = roundEffects(AMMO_KINDS[kind] ?? AMMO_KINDS.standard, holdsFeat);
	const columns = ammoColumns(item?.system);
	const loaded = loadDamage(load, cartridgeOf(weapon?.name));
	// A tracer's line goes in a fight, where the attack's step gives the shooter away itself (p323; M151).
	const reminders = shownReminders([effects.reminder, loaded.allowed ? null : `${load}Unavailable`].filter(Boolean), { inCombat: inCombat(actor) });
	return {
		item,
		kind,
		load,
		effects,
		// A round that prints its own damage wins; then a hot-load or subsonic one from Table 4.81.
		damage: columns.damage ?? loaded.damage,
		errorThreat: columns.errorThreat,
		// Hot-loaded rounds widen the error range by 1 (p319; M146).
		error: loadError(load, { allowed: loaded.allowed }),
		qualities: columns.qualities,
		reminders
	};
}

/** Called during init. */
export function registerAmmo() {
	Hooks.on("deleteChatMessage", onDeleteMessage);
	// The attack's step (module/actions/attack-steps.js): tracers give the shooter away, so every Notice or Search check
	// to locate them this round succeeds (p323; M119). After a weapon quirk's record, before a thrown grenade is gone.
	// A punishing weapon's recoil deals its shooter subdual damage for each shot it fired (PUN; F-063).
	registerAttackStep("punishing", {
		order: 45,
		after: async ({ actor, weapon, purpose, message }) => {
			if (purpose !== "attack" || !hasQuality(weapon?.system?.qualityList ?? [], "PUN") || !message) return;
			const { cardState } = await import("../chat/check-card.js");
			const shots = cardState(message)?.attack?.shots ?? 0;
			const amount = punishingSubdual(actor.system.attributes?.str?.mod ?? 0, shots);
			if (!amount) return;
			const { applyDamage } = await import("./damage.js");
			await applyDamage(actor, { amounts: [amount], types: ["subdual"], ignoreDr: true, reason: t("spycraft.ammo.punishing", { weapon: weapon.name }) });
		}
	});
	registerAttackStep("tracer", {
		order: 40,
		after: async ({ actor, purpose, profile }) => {
			if (purpose === "attack" && profile.kind === "tracer" && inCombat(actor)) await addStatus(actor, "revealedShooter");
		}
	});
}
