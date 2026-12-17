import { postNote } from "../chat/cards.js";
import { registerCardControls } from "../chat/check-card.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";
import { GEAR_TYPES } from "../config.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { stashFinds } from "../rules/detection.js";
import { STASH_FINDERS, safeHousesHeld, stashesReached } from "../rules/scenery-stash.js";
import { lifestyleBenefits } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { createSquareRegion, flaggedSquares, pickPoint, tokenCenter } from "./area.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { chooseItem, chooseOption, registerCheckSituation } from "./check.js";
import { postResult } from "./check-results.js";
import { sightWalled } from "./map-reading.js";
import { actorToken } from "./scene.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * Scenery stashes (p163–164; M126). A Sneak/Stash Item (Scenery) card's roller hides an item they carry in a square
 * they pick: a Region only the GC sees, keeping the check's result, and the item is no longer carried. A Notice/Awareness
 * check reaches the stashes in the roller's line of sight, and a Search/Perception check those within its 30-ft. area;
 * either gives the GC a button that compares its result with each stash, lowest first, and shows the ones found.
 *
 * Flags: a stash Region's `sceneryStash` ({result, name, item, by}); the item's `inStash` (the Region's UUID); a
 * Stash Item card's `sceneryStashed`; a search card's `stashesChecked`.
 */

const STASH_CHECK = "sneak.stashItemScenery";
const REGION_FLAG = "sceneryStash";
const ITEM_FLAG = "inStash";
const STASHED_FLAG = "sceneryStashed";
const CHECKED_FLAG = "stashesChecked";

/**
 * The scenery stashes on a character's scene, with each one's distance in feet and whether it's in their line of sight.
 * @param {Actor} actor
 * @returns {{uuid: string, name: string, result: number, distance: number, seen: boolean}[]}
 */
function stashesAround(actor) {
	const token = actorToken(actor);
	const scene = token?.parent;
	if (!scene) return [];
	const from = tokenCenter(token);
	return flaggedSquares(scene, from, REGION_FLAG, (flag) => Number.isFinite(flag.result)).map(({ region, flag, to, distance }) => ({
		uuid: region.uuid, name: flag.name, result: flag.result, distance, seen: !sightWalled(scene, from, to)
	}));
}

/**
 * Hide an item in the scenery with a Stash Item (Scenery) result (p163): the item, then its square.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function stashInScenery(message, state) {
	const actor = fromUuidSync(state.actor);
	const scene = actorToken(actor)?.parent ?? canvas.scene;
	if (!actor || !scene || !canvas.ready) return warn("spycraft.sceneryStash.noMap");
	const items = actor.items.filter((item) => GEAR_TYPES.includes(item.type) && item.system.carried !== false);
	if (!items.length) return warn("spycraft.sceneryStash.nothing", { name: actor.name });
	const item = await chooseItem({ title: t("spycraft.sceneryStash.title"), label: t("spycraft.sceneryStash.item"), items, actor });
	if (!item) return null;
	const point = await pickPoint(t("spycraft.sceneryStash.title"), 0.5, "blast", "spycraft.sceneryStash.placeHint");
	if (!point) return null;
	const result = cardOutcome(state).result;
	const uuid = await createSquareRegion(scene, point, {
		name: t("spycraft.sceneryStash.regionName", { item: item.name }),
		color: "#4b6b3a",
		flags: { [SYSTEM_ID]: { [REGION_FLAG]: { result, name: item.name, item: item.uuid, by: actor.uuid } } }
	});
	if (!uuid) return null;
	await item.update({ "system.carried": false, [`flags.${SYSTEM_ID}.${ITEM_FLAG}`]: uuid });
	await message.setFlag(SYSTEM_ID, STASHED_FLAG, true);
	ui.notifications.info(t("spycraft.sceneryStash.hidden", { item: item.name, result }));
	return uuid;
}

/**
 * A Notice/Awareness or Search/Perception check: the stashes it reaches, for the GC's button (p163).
 * @param {Actor} actor
 * @param {object} _context
 * @param {string} key
 * @returns {object|null}
 */
function finderSituation(actor, _context, key) {
	const reached = stashesReached(STASH_FINDERS[key], stashesAround(actor));
	if (!reached.length) return null;
	return { state: { sceneryStashes: reached.map(({ uuid, name, result }) => ({ uuid, name, result })) } };
}

/**
 * Compare a search's result with each stash it reaches, lowest first (p163), show the GC those found, and reveal them.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function checkStashes(message, state) {
	await message.setFlag(SYSTEM_ID, CHECKED_FLAG, true);
	const roller = fromUuidSync(state.actor);
	const result = cardOutcome(state).result;
	const { found, missed } = stashFinds(state.sceneryStashes, result, { threat: false });
	for (const entry of found) {
		const region = fromUuidSync(entry.uuid);
		if (region) await region.update({ visibility: CONST.REGION_VISIBILITY.ALWAYS });
	}
	const lines = [
		...found.map((entry) => t("spycraft.sceneryStash.found", { name: roller?.name ?? "", item: entry.name, dc: entry.result, result })),
		...(missed.length ? [t("spycraft.sceneryStash.missed", { name: roller?.name ?? "", count: missed.length, result })] : [])
	];
	await postResult(roller ?? null, t("spycraft.sceneryStash.checkTitle"), lines, [], { mode: "gm" });
}

/**
 * The buttons: the stasher's Hide it here, and the GC's comparison on a search that reaches a stash.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function stashControls(message, state) {
	if (!state || cardOutcome(state).result == null) return [];
	const controls = [];
	if (`${state.skill}.${state.check}` === STASH_CHECK && !message.getFlag(SYSTEM_ID, STASHED_FLAG) && fromUuidSync(state.actor)?.isOwner) {
		controls.push({ action: "sceneryStash", icon: "fa-solid fa-tree", label: t("spycraft.sceneryStash.button"), run: () => stashInScenery(message, state) });
	}
	if (game.user.isGM && state.sceneryStashes?.length && !message.getFlag(SYSTEM_ID, CHECKED_FLAG)) {
		controls.push({ action: "sceneryCheck", icon: "fa-solid fa-magnifying-glass-location", label: t("spycraft.sceneryStash.check", { count: state.sceneryStashes.length }), run: () => checkStashes(message, state) });
	}
	return controls;
}

/* -------------------------------------------- */
/*  Safe House (p211; M126)                      */
/* -------------------------------------------- */

/** The flag on an agent holding this mission's safe houses: [{mission, scene, lifestyle}]. */
const SAFE_HOUSE_FLAG = "safeHouses";

/**
 * Before a safe house is declared (p211; F-169): one a scene, as the scene begins, so a second this scene is refused
 * before a use is spent; and where the agent is, which says where the house is.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{city: boolean}|false>}
 */
async function prepareSafeHouse(actor, rule) {
	const { mission, scene } = epochs();
	if ((actor.getFlag(SYSTEM_ID, SAFE_HOUSE_FLAG) ?? []).some((entry) => entry.mission === mission && entry.scene === scene)) {
		warn("spycraft.safeHouse.thisScene", { name: actor.name });
		return false;
	}
	const where = await chooseOption({
		title: rule.label || rule.text, label: t("spycraft.safeHouse.where"), hint: t("spycraft.safeHouse.whereHint"),
		options: ["city", "elsewhere"].map((value) => ({ value, label: t(`spycraft.safeHouse.places.${value}`) }))
	});
	return where ? { city: where === "city" } : false;
}

/**
 * A safe house nearby as the scene begins (Safe House, p211): a home at the agent's Lifestyle − 2, within 10 miles in a
 * city of 10,000 or more, or in the nearest such city where the GC says. It's kept on the agent for the mission, and
 * every one is gone once the mission ends (End Mission's clearSafeHouses).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{city: boolean}} state
 */
async function runSafeHouse(actor, _rule, { city = true } = {}) {
	const lifestyle = Math.max(1, (Number(actor.system.wealth?.lifestyle?.value ?? actor.system.wealth?.lifestyle) || 1) - 2);
	const { mission, scene } = epochs();
	const kept = (actor.getFlag(SYSTEM_ID, SAFE_HOUSE_FLAG) ?? []).filter((entry) => entry.mission === mission);
	await actor.setFlag(SYSTEM_ID, SAFE_HOUSE_FLAG, [...kept, { mission, scene, lifestyle, city }]);
	await postNote(actor, t(city ? "spycraft.safeHouse.card" : "spycraft.safeHouse.cardFar", {
		name: actor.name, lifestyle, housing: lifestyleBenefits(lifestyle).housing, count: kept.length + 1
	}));
}

/**
 * The sheets' words beside Safe House's uses left: the safe houses held this mission, as its card counts them (F-169).
 * @param {Actor} actor
 * @returns {{text: string, hint: string}|null} Null with none held.
 */
function safeHousesLine(actor) {
	const count = safeHousesHeld(actor.getFlag(SYSTEM_ID, SAFE_HOUSE_FLAG), epochs().mission);
	return count ? { text: t("spycraft.safeHouse.held", { count }), hint: t("spycraft.safeHouse.heldHint", { count }) } : null;
}

/**
 * End Mission's update for an agent's safe houses: every one is gone (p211).
 * @param {Actor} actor
 * @returns {object|null}
 */
const clearSafeHouses = (actor) => (actor.getFlag(SYSTEM_ID, SAFE_HOUSE_FLAG)?.length ? deletionUpdate(`flags.${SYSTEM_ID}.${SAFE_HOUSE_FLAG}`) : null);

/** Called during init. */
export function registerSceneryStash() {
	registerActionPart({ field: "safeHouse", posts: true, prepare: prepareSafeHouse, run: runSafeHouse, held: safeHousesLine });
	// Every safe house is gone once the mission ends (Safe House, p211; M126).
	registerMissionEnd(async ({ agents }) => {
		const updates = agents.flatMap((actor) => {
			const cleared = clearSafeHouses(actor);
			return cleared ? [{ _id: actor.id, ...cleared }] : [];
		});
		if (updates.length) await Actor.implementation.updateDocuments(updates);
	}, { order: MISSION_END_ORDER.safeHouses });
	for (const key of Object.keys(STASH_FINDERS)) registerCheckSituation(key, finderSituation, { everyRoll: true, quick: true });
	registerCardControls(stashControls);
}
