import { flagState, onCardClick, postCard, postNote, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { isDown, wrapUpSummary } from "../rules/bookends.js";
import { isTutorialMade } from "../rules/tutorial-run.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { releaseTargets } from "./scene.js";

/**
 * The fight's wrap-up card (M156): as a fight ends, the active GC gets a card of who fell, the rounds fought and any
 * hazard still burning on the scene, with End scene (otherwise on Game Control's Mission page), Rest for the fight's special
 * characters, and a reload of everyone's weapons from their stockpiles. M149's deleteCombat handler takes the fight's
 * own statuses off (module/documents/combat.js); hazard Regions stay on the scene, as before.
 */

/** Message flag: the fight's former combatants, by actor UUID. */
const WRAP_UP_FLAG = "wrapUp";

/** Passed as a fight is deleted that should leave no card: the tutorial's, as it's cleared up. */
export const NO_WRAP_UP = "spycraftNoWrapUp";

/**
 * Each of a fight's actors once, with the combatant that stood for it.
 * @param {Combat} combat
 * @returns {{actor: Actor, combatant: Combatant}[]}
 */
function fightersOf(combat) {
	const seen = new Map();
	for (const combatant of combat.combatants) {
		const actor = combatant.actor;
		if (actor && !seen.has(actor.uuid)) seen.set(actor.uuid, { actor, combatant });
	}
	return [...seen.values()];
}

/**
 * Post the wrap-up card for a fight that ended. Active GM; a fight that never started, or never reached a round, has
 * nothing to wrap up.
 * @param {Combat} combat
 * @returns {Promise<ChatMessage|null>}
 */
export async function postWrapUp(combat) {
	if (game.users.activeGM?.isSelf !== true || !combat?.started || !(combat.round >= 1)) return null;
	const fighters = fightersOf(combat);
	if (!fighters.length) return null;
	const { hazardsOnScene } = await import("./hazards.js");
	const summary = wrapUpSummary({
		round: combat.round,
		combatants: fighters.map(({ actor, combatant }) => ({ name: combatant.name, down: isDown(actor.statuses), defeated: combatant.isDefeated })),
		hazards: hazardsOnScene(combat.scene ?? game.scenes?.get(combat._source?.scene ?? "") ?? null)
	});
	const content = await renderCard("wrap-up", {
		rounds: summary.rounds,
		fell: summary.fell.join(", "),
		burning: summary.burning.join(", "),
		// The tutorial's fight is no part of the campaign's scene, so its card can't end that (M214).
		endsScene: !fighters.some(({ actor }) => isTutorialMade(actor.flags?.[SYSTEM_ID]))
	});
	return postCard(null, content, { mode: "gm", flags: { [WRAP_UP_FLAG]: { actors: fighters.map(({ actor }) => actor.uuid), scene: getSetting(SETTINGS.sceneCount) ?? 1 } } });
}

/**
 * The card's actors that still exist.
 * @param {object} state The card's flag.
 * @returns {Actor[]}
 */
const actorsOf = (state) => (state?.actors ?? []).map((uuid) => fromUuidSync(uuid)).filter((actor) => actor instanceof Actor);

/**
 * Rest the fight's special characters together, with one question for the time (F-073); standard characters lose
 * their damage with the scene instead (p335).
 * @param {Actor[]} actors
 */
async function restAll(actors) {
	const { restTeam, restable } = await import("./rest.js");
	const special = actors.filter((actor) => restable(actor) && !actor.statuses.has("dead"));
	if (!special.length) return warn("spycraft.bookends.wrapUp.noneToRest");
	await restTeam(special);
}

/**
 * Reload every weapon of the fight's characters from their stockpiles, and say what was loaded.
 * @param {Actor[]} actors
 */
async function reloadAll(actors) {
	const { reloadFromStockpiles } = await import("./ammo.js");
	// Each character reloads from their own stockpiles, so all at once; the lines keep the characters' order.
	const unique = [...new Set(actors)];
	const loaded = await Promise.all(unique.map((actor) => reloadFromStockpiles(actor)));
	const lines = unique.flatMap((actor, index) => loaded[index].map((entry) => t("spycraft.bookends.wrapUp.reloaded", { name: actor.name, ...entry })));
	if (!lines.length) return warn("spycraft.bookends.wrapUp.nothingToReload");
	await postNote(null, lines.join(" "), { mode: "gm" });
}

/**
 * End the scene the fight was in, unless it's over already: pressed twice, or on a card from an earlier scene, it would
 * heal and charge everyone for a scene they're still in (M217).
 * @param {object} state The card's flag.
 */
async function endFightScene(state) {
	if (Number.isInteger(state.scene) && state.scene !== (getSetting(SETTINGS.sceneCount) ?? 1)) return warn("spycraft.bookends.wrapUp.sceneOver");
	const { endScene } = await import("./scene.js");
	await endScene();
	return ui.notifications.info(t("spycraft.bookends.wrapUp.sceneEnded"));
}

/**
 * The wrap-up card's buttons, for the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateWrapUp(message, html) {
	const state = flagState(message, WRAP_UP_FLAG);
	if (!state) return;
	const controls = html.querySelector(".spycraft-wrap-up .spycraft-card-controls");
	if (!game.user.isGM) {
		controls?.remove();
		return;
	}
	if (!controls) return;
	onCardClick(controls, "[data-wrap-up-action]", async (button) => {
		const action = button.dataset.wrapUpAction;
		if (action === "endScene") return endFightScene(state);
		if (action === "rest") return restAll(actorsOf(state));
		if (action === "reload") return reloadAll(actorsOf(state));
		return null;
	});
}

/** Called during init. */
export function registerWrapUp() {
	Hooks.on("deleteCombat", (combat, options) => {
		if (!options?.[NO_WRAP_UP]) postWrapUp(combat).catch((error) => console.error(error));
	});
	// On every client: a fight that was fought leaves no one targeted.
	Hooks.on("deleteCombat", (combat) => {
		if (combat.round > 0) releaseTargets();
	});
	Hooks.on("renderChatMessageHTML", activateWrapUp);
}
