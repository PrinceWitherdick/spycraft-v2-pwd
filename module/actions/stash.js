import { registerCardControls } from "../chat/check-card.js";
import { GEAR_TYPES } from "../config.js";
import { t, warn } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { cardOutcome } from "../rules/check-card.js";
import { covertResult, stashFinds } from "../rules/detection.js";
import { smallStashable } from "../rules/hiding.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption, registerCheckSituation } from "./check.js";
import { postResult, tierOf } from "./check-results.js";

/**
 * Stashed items as a standing DC (p161–162). A Sleight of Hand/Stash Item (Person) card's roller marks the item they
 * stashed, which keeps the check's result. A Notice/Awareness or Search/Perception check aimed at its carrier then
 * gives the GC a button that compares the result with each stashed item, lowest first, and whispers what's found.
 *
 * Stash It hides an object of 1 lb. or less that a search finds only when it also threatens, and Wired for Sound hides
 * it that way on the character the check is aimed at, the item going to them (p41, p50; M78).
 *
 * Flags: an item's `stashed` ({result, threatOnly}); a stash card's `stashMarked` (the item's id); a search card's
 * `stashSpotted`.
 */

const ITEM_FLAG = "stashed";
const MARKED_FLAG = "stashMarked";
const SPOTTED_FLAG = "stashSpotted";
const STASH_CHECK = "sleightOfHand.stashItemPerson";
const SEARCH_CHECKS = Object.freeze(["notice.awareness", "search.perception"]);

/** GM query that plants a stashed item on someone else (Wired for Sound, p50). */
const PLANT_QUERY = `${SYSTEM_ID}.plantStash`;

/**
 * The items a character has stashed on them, with each one's result.
 * @param {Actor|null} actor
 * @returns {{id: string, name: string, result: number}[]}
 */
export const stashedItems = (actor) => (actor?.items ?? [])
	.filter((item) => Number.isFinite(item.getFlag(SYSTEM_ID, ITEM_FLAG)?.result) && item.system.carried !== false)
	.map((item) => {
		const flag = item.getFlag(SYSTEM_ID, ITEM_FLAG);
		return { id: item.id, name: item.name, result: flag.result, ...(flag.threatOnly ? { threatOnly: true } : {}) };
	});

/**
 * A Stash Item (Person) check under Stash It or Wired for Sound (p41, p50): its object escapes a search that doesn't
 * threaten, and with Wired for Sound it's hidden on the character the check is aimed at, who must be someone else.
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 * @returns {Promise<object|null|false>}
 */
async function hideSituation(actor, { aimedAt, ruleEffects }) {
	const onOther = Boolean(ruleEffects?.stashOnOther);
	if (!onOther && !ruleEffects?.stashUnfound) return null;
	if (onOther && (!aimedAt || aimedAt === actor)) {
		warn("spycraft.stash.needsOther");
		return false;
	}
	return { state: { stashHide: { threatOnly: true, ...(onOther ? { onto: aimedAt.uuid, ontoName: aimedAt.name } : {}) } } };
}

/**
 * Mark which item a Stash Item (Person) check stashed, keeping the check's result as its DC: 0 after an error (p162; M116).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function markStashed(message, state) {
	const actor = fromUuidSync(state.actor);
	const rolled = cardOutcome(state).result;
	if (!actor?.isOwner || rolled == null) return;
	const result = covertResult(`${state.skill}.${state.check}`, rolled, tierOf(state));
	const hide = state.stashHide ?? null;
	// Stash It and Wired for Sound hide 1 object of 1 lb. or less as it's carried, never a vehicle (p41, p50).
	const options = actor.items.filter((item) => item.system.carried !== false && GEAR_TYPES.includes(item.type)
		&& (!hide || smallStashable({ type: item.type, weight: item.system.weight, carriedWeight: item.system.carriedWeight })))
		.map((item) => ({ value: item.id, label: item.name }));
	if (!options.length) {
		if (hide) warn("spycraft.stash.nothingSmall");
		return;
	}
	const label = hide?.onto ? t("spycraft.stash.markOnLabel", { name: hide.ontoName }) : t("spycraft.stash.markLabel");
	const id = await chooseOption({ title: t("spycraft.stash.markTitle"), label, options });
	const item = id ? actor.items.get(id) : null;
	if (!item) return;
	const flag = { result, ...(hide ? { threatOnly: true } : {}) };
	if (hide?.onto) {
		const planted = await askOrPlant({ from: actor.uuid, item: item.id, onto: hide.onto, flag });
		if (!planted) return;
	} else await item.setFlag(SYSTEM_ID, ITEM_FLAG, flag);
	await message.setFlag(SYSTEM_ID, MARKED_FLAG, item.id);
}

/**
 * Move a stashed item onto the character it's hidden on, with its stash (Wired for Sound, p50): the GC's side, or the
 * user's own when they own both.
 * @param {{from: string, item: string, onto: string, flag: object}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function plantStash({ from, item: id, onto, flag }, { user }) {
	const source = fromUuidSync(from);
	const target = fromUuidSync(onto);
	const item = source?.items?.get(id);
	if (!item || !target || target === source || !source.testUserPermission(user, "OWNER")) return false;
	const data = item.toObject();
	delete data._id;
	foundry.utils.setProperty(data, `flags.${SYSTEM_ID}.${ITEM_FLAG}`, flag);
	const [created] = await target.createEmbeddedDocuments("Item", [data]);
	if (!created) return false;
	await item.delete();
	return true;
}

/**
 * Plant the item here when this user owns both characters, or ask the active GC.
 * @param {{from: string, item: string, onto: string, flag: object}} data
 * @returns {Promise<boolean>}
 */
async function askOrPlant(data) {
	if (game.user.isGM || fromUuidSync(data.onto)?.isOwner) return plantStash(data, { user: game.user });
	return Boolean(await askActiveGm(PLANT_QUERY, data));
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
	// Stash It's and Wired for Sound's objects need the search to threaten too (p41, p50).
	const outcome = cardOutcome(state);
	const { found, missed } = stashFinds(spot.items, result, { threat: Boolean(outcome.threat || outcome.critical) });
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
	registerCheckSituation(STASH_CHECK, hideSituation);
	CONFIG.queries[PLANT_QUERY] = plantStash;
	registerCardControls(stashControls);
	Hooks.on("updateItem", (item, changes) => unstashOnUse(item, changes).catch((error) => console.error(error)));
}
