import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { attackKindOf } from "../rules/combat.js";
import { GUN_FU_REACH, pickUpRefusal } from "../rules/gun-fu.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseItem } from "./check.js";
import { refuse } from "./check-results.js";
import { registerActionPart } from "./feat-rules.js";
import { handHeld, handsFreeFor } from "./readiness.js";
import { distanceBetween } from "./scene.js";

/**
 * Gun-Fu's pick-up (Triggerman, p85; F-224): any firearm within 5 ft. may be picked up and readied as a free action,
 * not only one of the character's own. A weapon someone else dropped is still their item, lying where it fell, so the
 * GC's client hands it over: it leaves its owner and joins the Triggerman, in hand, as gear found in the field.
 */

export { GUN_FU_REACH };

/** The query the Triggerman's player reaches the GC by: the weapon's owner is someone else's to change. */
export const GUN_FU_QUERY = `${SYSTEM_ID}.gunFuPickUp`;

/**
 * The firearms others dropped within 5 ft. of the character, on the scene being viewed.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function firearmsNearby(actor) {
	if (!canvas.ready) return [];
	const token = actor.getActiveTokens?.()[0] ?? null;
	if (!token) return [];
	return canvas.tokens.placeables.filter((other) => other.actor && other.actor !== actor && other.id !== token.id)
		.filter((other) => (distanceBetween(token, other) ?? Infinity) <= GUN_FU_REACH)
		.flatMap((other) => other.actor.items.filter((item) => handHeld(item) && item.system.ready === "dropped" && attackKindOf(item.system) === "firearm"));
}

/**
 * Ask which firearm to take up. Spends nothing.
 * @param {Actor} actor
 * @returns {Promise<{weapon: Item}|false>}
 */
async function preparePickUp(actor) {
	const nearby = firearmsNearby(actor);
	if (!nearby.length) return refuse("spycraft.gunFu.noneNearby", { name: actor.name, feet: GUN_FU_REACH });
	const weapon = await chooseItem({ title: t("spycraft.gunFu.title", { name: actor.name }), label: t("spycraft.gunFu.which"), items: nearby, actor });
	if (!weapon) return false;
	if (!handsFreeFor(actor, weapon)) {
		warn("spycraft.readiness.handsFull", { name: actor.name, weapon: weapon.name });
		return false;
	}
	return { weapon };
}

/**
 * On the GC's client: move a dropped firearm from its owner to the Triggerman, drawn, as gear found in the field.
 * @param {{actor: string, weapon: string}} data UUIDs.
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
export async function answerPickUp({ actor: actorUuid, weapon: weaponUuid }, { user }) {
	const actor = fromUuidSync(actorUuid);
	const weapon = fromUuidSync(weaponUuid);
	if (!game.user.isGM || !actor?.testUserPermission(user, "OWNER") || weapon?.documentName !== "Item" || !weapon.parent || weapon.parent === actor) return false;
	// Held again to the ability's terms, as a request may name any item: a dropped firearm within 5 ft. (p85).
	if (!handHeld(weapon) || pickUpRefusal({
		kind: attackKindOf(weapon.system), dropped: weapon.system.ready === "dropped", feet: feetApart(actor, weapon.parent)
	})) return false;
	const data = weapon.toObject();
	delete data._id;
	data.system.ready = "drawn";
	data.system.carried = true;
	// It's not the Triggerman's own: found in the field, it's mission gear of no pick (p224).
	data.system.pick = { ...(data.system.pick ?? {}), source: "", category: "", mode: "" };
	const [taken] = await actor.createEmbeddedDocuments("Item", [data]);
	if (!taken) return false;
	await weapon.parent.deleteEmbeddedDocuments("Item", [weapon.id]);
	return true;
}

/**
 * Feet between two characters' nearest tokens on a scene they share, as the grid measures centre to centre (as
 * firearmsNearby does on the scene being viewed), whichever scene this client is viewing; null when they share none.
 * @param {Actor} a
 * @param {Actor} b
 * @returns {number|null}
 */
function feetApart(a, b) {
	for (const scene of game.scenes) {
		const own = scene.tokens.filter((doc) => doc.actor?.uuid === a.uuid);
		const theirs = scene.tokens.filter((doc) => doc.actor?.uuid === b.uuid);
		if (!own.length || !theirs.length) continue;
		const size = scene.grid.size;
		const centre = (doc) => ({ x: doc.x + (doc.width * size) / 2, y: doc.y + (doc.height * size) / 2 });
		return Math.min(...own.flatMap((mine) => theirs.map((other) => Math.round(scene.grid.measurePath([centre(mine), centre(other)]).distance))));
	}
	return null;
}

/**
 * Take the chosen firearm up and ready it, a free action (p85).
 * @param {Actor} actor
 * @param {object} rule
 * @param {{weapon: Item}} state
 */
async function runPickUp(actor, rule, { weapon }) {
	const owner = weapon.parent?.name ?? "";
	const name = weapon.name;
	const done = await askOrRun(GUN_FU_QUERY, answerPickUp, { actor: actor.uuid, weapon: weapon.uuid });
	if (!done) return refuse("spycraft.gunFu.failed", { name: actor.name, weapon: name });
	return postNote(actor, t("spycraft.gunFu.taken", { name: actor.name, weapon: name, owner, ability: rule.name }));
}

/** Hook up Gun-Fu's pick-up. Called during init. */
export function registerGunFu() {
	CONFIG.queries[GUN_FU_QUERY] = answerPickUp;
	registerActionPart({ field: "pickUpNear", posts: true, prepare: preparePickUp, run: runPickUp });
}
