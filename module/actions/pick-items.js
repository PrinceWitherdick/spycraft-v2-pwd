import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { pickCatalog } from "../apps/pack-entries.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { categoryLabel } from "../sheets/gear-labels.js";
import { chooseOption } from "./check.js";
import { refuse } from "./check-results.js";

/**
 * The item a granted Request, a Reputation or Net Worth pick, or a gear swap brings (p221–224), added to the agent's
 * sheet from its card: the agent's owner picks it from the gear compendiums and the world's own items, in the pick's
 * category (a kit from any category, p217) and no higher than its Caliber. It comes as gear from that source, so it goes
 * back at the mission's end like the rest.
 */

/** The flag on a delivery card whose item is still to be added. */
export const PICK_ITEM_FLAG = "pickItem";

/**
 * The flag a delivery card carries for its item.
 * @param {Actor} actor
 * @param {{category: string, caliber: number, source: string}} pick The category letter ("" for any), the Caliber, and
 *   the pick source the item comes from.
 * @returns {object} For postCard's `flags`.
 */
export function pickItemFlag(actor, { category, caliber, source }) {
	return { [PICK_ITEM_FLAG]: { actor: actor.uuid, category: category ?? "", caliber, source, item: "" } };
}

/**
 * What a pick may bring: gear of its category (a kit from any) at its Caliber or lower, the highest Calibers first.
 * @param {{category: string, caliber: number}} pick
 * @returns {Promise<{uuid: string, name: string, caliber: number}[]>}
 */
async function choicesFor({ category, caliber }) {
	const catalog = await pickCatalog({ world: true });
	return catalog.filter((entry) => entry.caliber <= caliber && (!category || entry.category === category || entry.type === "kit"))
		.sort((a, b) => b.caliber - a.caliber || a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * Add a delivery card's item to its agent's sheet (p221–224).
 * @param {ChatMessage} message
 * @returns {Promise<Item|null>}
 */
export async function addPickItem(message) {
	const state = flagState(message, PICK_ITEM_FLAG);
	if (!state || state.item) return null;
	const actor = fromUuidSync(state.actor);
	if (!actor) return refuse("spycraft.check.gone") || null;
	if (!actor.isOwner) return null;
	const choices = await choicesFor(state);
	if (!choices.length) {
		warn("spycraft.pickItem.none");
		return null;
	}
	const uuid = await chooseOption({
		title: t("spycraft.pickItem.title", { name: actor.name }),
		label: t("spycraft.pickItem.label", {
			category: state.category ? categoryLabel(state.category) : t("spycraft.swap.anyCategory"), caliber: caliberNumeral(state.caliber)
		}),
		options: choices.map((entry) => ({ value: entry.uuid, label: `${entry.name} (${caliberNumeral(entry.caliber)})` })),
		ok: t("spycraft.pickItem.confirm")
	});
	if (!uuid) return null;
	// A second click while the choice was open finds it done.
	if (flagState(game.messages.get(message.id), PICK_ITEM_FLAG)?.item) return null;
	const document = await fromUuid(uuid);
	if (!document) return null;
	const data = document.toObject();
	delete data._id;
	data.system.pick = { ...(data.system.pick ?? {}), source: state.source, category: state.category && state.category !== document.system.pickCategory ? state.category : "", mode: "" };
	data._stats = { compendiumSource: document.pack ? document.uuid : null };
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	if (!item) return null;
	await message.setFlag(SYSTEM_ID, PICK_ITEM_FLAG, { ...state, item: item.id });
	await postNote(actor, t("spycraft.pickItem.added", { name: actor.name, item: item.name }));
	return item;
}

/**
 * The item a denied pick brought, which goes with the refund (p223).
 * @param {ChatMessage} message
 * @returns {Promise<void>}
 */
export async function removePickItem(message) {
	const state = flagState(message, PICK_ITEM_FLAG);
	const actor = state?.item ? fromUuidSync(state.actor) : null;
	const item = actor?.items.get(state.item);
	if (item) await actor.deleteEmbeddedDocuments("Item", [item.id]);
}

/**
 * The card's button, for the agent's owners until the item is added.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, PICK_ITEM_FLAG);
	if (!state || state.item || state.denied) return;
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return;
	appendControls(html, [{ action: "add", icon: "fa-solid fa-box-open", label: t("spycraft.pickItem.button") }], "pickItemAction", () => addPickItem(message));
}

/** Called during init. */
export function registerPickItems() {
	Hooks.on("renderChatMessageHTML", activateCard);
}
