import { registerCardControls } from "../chat/check-card.js";
import { GEAR_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { stashFinds } from "../rules/detection.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption, registerCheckSituation } from "./check.js";
import { postResult } from "./check-results.js";

/**
 * Stashed items as a standing DC (p161–162). A Sleight of Hand/Stash Item (Person) card's roller marks the item they
 * stashed, which keeps the check's result. A Notice/Awareness or Search/Perception check aimed at its carrier then
 * gives the GC a button that compares the result with each stashed item, lowest first, and whispers what's found.
 *
 * Flags: an item's `stashed` ({result}); a stash card's `stashMarked` (the item's id); a search card's `stashSpotted`.
 */

const ITEM_FLAG = "stashed";
const MARKED_FLAG = "stashMarked";
const SPOTTED_FLAG = "stashSpotted";
const STASH_CHECK = "sleightOfHand.stashItemPerson";
const SEARCH_CHECKS = Object.freeze(["notice.awareness", "search.perception"]);

/**
 * The items a character has stashed on them, with each one's result.
 * @param {Actor|null} actor
 * @returns {{id: string, name: string, result: number}[]}
 */
export const stashedItems = (actor) => (actor?.items ?? [])
	.filter((item) => Number.isFinite(item.getFlag(SYSTEM_ID, ITEM_FLAG)?.result) && item.system.carried !== false)
	.map((item) => ({ id: item.id, name: item.name, result: item.getFlag(SYSTEM_ID, ITEM_FLAG).result }));

/**
 * Mark which item a Stash Item (Person) check stashed, keeping the check's result as its DC.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function markStashed(message, state) {
	const actor = fromUuidSync(state.actor);
	const result = cardOutcome(state).result;
	if (!actor?.isOwner || result == null) return;
	const options = actor.items.filter((item) => item.system.carried !== false && GEAR_TYPES.includes(item.type))
		.map((item) => ({ value: item.id, label: item.name }));
	if (!options.length) return;
	const id = await chooseOption({ title: t("spycraft.stash.markTitle"), label: t("spycraft.stash.markLabel"), options });
	const item = id ? actor.items.get(id) : null;
	if (!item) return;
	await item.setFlag(SYSTEM_ID, ITEM_FLAG, { result });
	await message.setFlag(SYSTEM_ID, MARKED_FLAG, item.id);
}

/**
 * A Notice or Search check aimed at someone with stashed items: the card keeps them for the GC's button, saying
 * nothing the roller doesn't know.
 * @param {Actor} _actor
 * @param {{aimedAt: Actor|null}} context
 */
async function stashSituation(_actor, { aimedAt }) {
	const items = stashedItems(aimedAt);
	if (!items.length) return null;
	return { state: { stashSpot: { target: aimedAt.uuid, targetName: aimedAt.name, items } } };
}

/**
 * Compare a search's result with each stashed item, lowest first (p161–162), and tell the GC alone.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function spotStashed(message, state) {
	await message.setFlag(SYSTEM_ID, SPOTTED_FLAG, true);
	const result = cardOutcome(state).result;
	const roller = fromUuidSync(state.actor);
	const spot = state.stashSpot;
	const { found, missed } = stashFinds(spot.items, result);
	const lines = [
		...found.map((entry) => t("spycraft.stash.found", { name: roller?.name ?? "", target: spot.targetName, item: entry.name, dc: entry.result, result })),
		...(missed.length ? [t("spycraft.stash.missed", { name: roller?.name ?? "", target: spot.targetName, count: missed.length, result })] : [])
	];
	if (found.length) lines.push(t("spycraft.stash.drawing"));
	await postResult(roller ?? null, t("spycraft.stash.title", { target: spot.targetName }), lines, [], { mode: "gm" });
}

/**
 * The buttons: the stasher's mark on a Stash Item card, and the GC's comparison on a search aimed at a carrier.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function stashControls(message, state) {
	if (!state || cardOutcome(state).result == null) return [];
	const controls = [];
	if (`${state.skill}.${state.check}` === STASH_CHECK && !message.getFlag(SYSTEM_ID, MARKED_FLAG) && fromUuidSync(state.actor)?.isOwner) {
		controls.push({ action: "stashMark", icon: "fa-solid fa-hand-holding", label: t("spycraft.stash.mark"), run: () => markStashed(message, state) });
	}
	if (game.user.isGM && state.stashSpot?.items?.length && !message.getFlag(SYSTEM_ID, SPOTTED_FLAG)) {
		controls.push({
			action: "stashSpot", icon: "fa-solid fa-magnifying-glass",
			label: t("spycraft.stash.button", { target: state.stashSpot.targetName }), run: () => spotStashed(message, state)
		});
	}
	return controls;
}

/**
 * Take an item's stash off once it's readied or dropped: it's no longer hidden on its carrier.
 * @param {Item} item
 * @param {object} changes
 */
async function unstashOnUse(item, changes) {
	if (!game.user.isActiveGM || !item.getFlag(SYSTEM_ID, ITEM_FLAG)) return;
	const ready = foundry.utils.getProperty(changes, "system.ready");
	const carried = foundry.utils.getProperty(changes, "system.carried");
	if ((ready && ready !== "stowed") || carried === false) await item.unsetFlag(SYSTEM_ID, ITEM_FLAG);
}

/** Hook up the situations and the buttons. */
export function registerStash() {
	for (const key of SEARCH_CHECKS) registerCheckSituation(key, stashSituation, { everyRoll: true, quick: true });
	registerCardControls(stashControls);
	Hooks.on("updateItem", (item, changes) => unstashOnUse(item, changes).catch((error) => console.error(error)));
}
