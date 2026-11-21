import { registerErrorActivators } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { EXAMINE_CHECKS, RED_HERRING_DC, SPOIL_REACH, nearestSpoil } from "../rules/red-herrings.js";
import { SYSTEM_ID } from "../system-id.js";
import { createSquareRegion, pickPoint, squareMiddle, tokenCenter } from "./area.js";
import { registerCheckDialogPart, registerCheckSituation } from "./check.js";
import { registerActionPart } from "./feat-rules.js";
import { actorToken } from "./scene.js";

/**
 * Red Herrings (the Cleaner, p69; M126). The ability's action picks a 5-ft. square, which becomes a Region only the GC
 * sees, flagged with the Cleaner. A check that examines an area or looks for clues (EXAMINE_CHECKS) offers a box for
 * the spoiled square, ticked when one lies within 30 ft. of the roller; ticked, it adds 15 to the DC and names the
 * Cleaner on the card, who may then activate its error with their own dice, wherever they are.
 */

/** The flag on a spoiled square's Region: {by: the Cleaner's UUID}. */
const FLAG = "redHerring";

/**
 * The spoiled squares on the roller's scene, each with its Cleaner and its distance in feet from the roller's token.
 * @param {Actor} actor
 * @returns {{by: string, distance: number}[]}
 */
function spoilsNear(actor) {
	const token = actorToken(actor);
	const scene = token?.parent ?? canvas?.scene ?? null;
	if (!scene) return [];
	const from = token ? tokenCenter(token) : null;
	return scene.regions.filter((region) => region.getFlag(SYSTEM_ID, FLAG)?.by).map((region) => {
		const middle = squareMiddle(region);
		const distance = from && middle ? scene.grid.measurePath([from, middle]).distance : Infinity;
		return { by: region.getFlag(SYSTEM_ID, FLAG).by, distance };
	});
}

/**
 * Spoil a square: the Cleaner picks it on the map. Refused off the map.
 * @returns {Promise<{x: number, y: number}|false>}
 */
async function prepareSpoil() {
	if (!canvas.ready || !canvas.scene) {
		warn("spycraft.redHerrings.noMap");
		return false;
	}
	const point = await pickPoint(t("spycraft.redHerrings.square"), 0.5, "blast", "spycraft.redHerrings.placeHint");
	return point ?? false;
}

/**
 * The spoiled square, as a Region only the GC sees (p69).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{x: number, y: number}} point
 */
async function runSpoil(actor, _rule, point) {
	await createSquareRegion(canvas.scene, point, {
		name: t("spycraft.redHerrings.regionName", { name: actor.name }),
		color: "#8a6d3b",
		flags: { [SYSTEM_ID]: { [FLAG]: { by: actor.uuid } } }
	});
}

/** The roll dialog's box for a spoiled square, on the checks that examine one. */
const SPOIL_BOX = {
	applies: ({ actor, skill, checks }) => checks.some((row) => EXAMINE_CHECKS.includes(`${skill}.${row.key}`)) && spoilsNear(actor).length > 0,
	section: "dialogs/red-herring.hbs",
	context: ({ actor }) => ({ likely: Boolean(nearestSpoil(spoilsNear(actor))), dc: RED_HERRING_DC, reach: SPOIL_REACH })
};

/**
 * A check examining a spoiled square (p69): +15 to its DC, and the Cleaner named on the card. The box decides, or,
 * rolled without the dialog, whether one lies within reach.
 * @param {Actor} actor
 * @param {{form?: object, quick?: boolean}} context
 * @returns {object|null}
 */
function spoilSituation(actor, { form, quick }) {
	const spoils = spoilsNear(actor);
	const nearest = nearestSpoil(spoils) ?? spoils.sort((a, b) => a.distance - b.distance)[0] ?? null;
	const ticked = form ? Boolean(form.redHerring) : quick && Boolean(nearestSpoil(spoils));
	if (!ticked || !nearest) return null;
	return {
		addedDc: RED_HERRING_DC,
		reason: t("spycraft.redHerrings.reason", { dc: RED_HERRING_DC }),
		state: { redHerring: { by: nearest.by } }
	};
}

/**
 * The Cleaner who spoiled the square a check examines, who may activate its error with their own dice (p69).
 * @param {object} state
 * @param {Actor} roller
 * @returns {{actor: Actor, label: string}[]}
 */
function cleanerOf(state, roller) {
	const cleaner = state.redHerring?.by ? fromUuidSync(state.redHerring.by) : null;
	if (!cleaner || cleaner === roller) return [];
	return [{ actor: cleaner, label: t("spycraft.redHerrings.activate", { name: cleaner.name }) }];
}

/** Called during init. */
export function registerRedHerrings() {
	registerActionPart({ field: "spoil", prepare: prepareSpoil, run: runSpoil });
	registerCheckDialogPart(SPOIL_BOX);
	for (const key of EXAMINE_CHECKS) registerCheckSituation(key, spoilSituation, { quick: true });
	registerErrorActivators(cleanerOf);
}
