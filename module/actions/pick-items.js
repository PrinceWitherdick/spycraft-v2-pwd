import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { pickCatalog } from "../apps/pack-entries.js";
import { sourcesKindOf } from "../rules/back-channels.js";
import { gearKindOf } from "../rules/gear-kinds.js";
import { pickAllowedNow } from "../rules/resources.js";
import { siteServes } from "../rules/site-requests.js";
import { grantChoices } from "../rules/sure-success.js";
import { caliberNumeral } from "../rules/wealth.js";
import { inIntelPhase } from "./campaign.js";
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
 * @param {{category: string, caliber: number, source: string, kinds?: string[], anyTime?: boolean, uuid?: string, site?: string}} pick
 *   The category letter ("" for any), the Caliber, and the pick source the item comes from; the kinds it may be (Sources'
 *   dossier, skill training or legal immunity, p47; none for any), and whether skill training may come outside the Intel
 *   Phase. `uuid` names the very item, when the pick was for one: what only Reputation or Net Worth buys (p227; M120).
 *   `site` is the organization Site whose help the Request took: the item must be one it serves (Table 6.21, p396; M143).
 *   `grant` is the item a free Request names (the Political feats, p206; F-183): the entries its `names` start, at any
 *   Caliber and in any category (grantChoices), or one it makes (`make`, an extradition the tables don't list).
 * @returns {object} For postCard's `flags`.
 */
export function pickItemFlag(actor, { category, caliber, source, kinds = [], anyTime = false, uuid = "", site = "", grant = null }) {
	return {
		[PICK_ITEM_FLAG]: {
			actor: actor.uuid, category: category ?? "", caliber, source, item: "", kinds, anyTime, ...(uuid ? { uuid } : {}), ...(site ? { site } : {}),
			...(grant ? { grant } : {})
		}
	};
}

/**
 * What a pick may bring: gear of its category (a kit from any) at its Caliber or lower, the highest Calibers first. A
 * pick that names kinds brings only those (Sources, p47; module/rules/back-channels.js). Skill training may be gained only
 * in the Intel Phase (p284; module/rules/resources.js), save where the pick says otherwise (Sources II). A Request a
 * Site helped brings only what that Site serves (Table 6.21, p396; M143).
 * @param {{category: string, caliber: number, kinds?: string[], anyTime?: boolean, site?: string}} pick
 * @returns {Promise<{uuid: string, name: string, caliber: number}[]>}
 */
async function choicesFor({ category, caliber, kinds = [], anyTime = false, site = "", grant = null }) {
	// The item a free Request names, whatever the mission's Caliber (the Political feats, p206; F-183).
	if (grant) return grantChoices(await pickCatalog({ world: true, fields: ["system.powerRating"] }), grant).sort((a, b) => b.caliber - a.caliber);
	const catalog = (await pickCatalog({ world: true, fields: ["system.vehicleType"] })).filter((entry) => !site || siteServes(site, entry));
	const intelPhase = inIntelPhase();
	// Without kinds, in the Intel Phase or any time, no entry's kind can keep it out.
	const kindMatters = Boolean(kinds?.length) || !(intelPhase || anyTime);
	return catalog.filter((entry) => entry.caliber <= caliber && (!category || entry.category === category || (entry.type === "kit" && !kinds?.length)))
		.filter((entry) => {
			if (!kindMatters) return true;
			if (kinds?.length && !kinds.includes(sourcesKindOf(entry))) return false;
			return pickAllowedNow(entry.gearKind === "none" ? null : gearKindOf(entry.gearKind ?? "", entry.name).resourceKind, { intelPhase, anyTime });
		})
		.sort((a, b) => b.caliber - a.caliber || a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * A compendium or world item's data as an agent's own copy from a pick source, linked to where it came from.
 * @param {Item} document
 * @param {{source: string, category?: string}} pick The category it counts against, "" for its own.
 * @returns {object} For createEmbeddedDocuments.
 */
export function ownedCopy(document, { source, category = "" }) {
	const data = document.toObject();
	delete data._id;
	data.system.pick = { ...(data.system.pick ?? {}), source, category, mode: "" };
	// Its own stats kept (F-008): with no _stats.exportSource, Foundry 14 migrates the old flag and warns.
	data._stats = { ...data._stats, compendiumSource: document.pack ? document.uuid : null };
	return data;
}

/**
 * Add a delivery card's item to its agent's sheet (p221–224).
 * @param {ChatMessage} message
 * @returns {Promise<Item|null>}
 */
export async function addPickItem(message) {
	const state = flagState(message, PICK_ITEM_FLAG);
	// Nothing more comes of a card whose item is on the sheet, or whose pick the GC denied and refunded (p223).
	if (!state || state.item || state.denied) return null;
	const actor = fromUuidSync(state.actor);
	if (!actor) return refuse("spycraft.check.gone") || null;
	if (!actor.isOwner) return null;
	// A card for one item brings that item (p227; M120).
	if (state.uuid) return deliverPickItem(message, state, actor, state.uuid);
	// An item the tables don't list, made as the free Request names it (Political Favors' extradition, p206, p290).
	if (state.grant?.make) return deliverPickItem(message, state, actor, null);
	const choices = await choicesFor(state);
	if (!choices.length) {
		warn("spycraft.pickItem.none");
		return null;
	}
	const uuid = await chooseOption({
		title: t("spycraft.pickItem.title", { name: actor.name }),
		label: state.grant ? t("spycraft.pickItem.grantLabel", { name: state.grant.label ?? "" }) : t("spycraft.pickItem.label", {
			category: state.category ? categoryLabel(state.category) : t("spycraft.swap.anyCategory"), caliber: caliberNumeral(state.caliber)
		}),
		options: choices.map((entry) => ({ value: entry.uuid, label: `${entry.name} (${caliberNumeral(entry.caliber)})` })),
		ok: t("spycraft.pickItem.confirm")
	});
	if (!uuid) return null;
	return deliverPickItem(message, state, actor, uuid);
}

/** The cards whose item is being added on this client right now, by message id. */
const delivering = new Set();

/**
 * The item a free Request makes, where no table lists it: Political Favors' extradition of one NPC from a country with
 * an extradition treaty, at its Power Rating (p206, p290). A Legal Help pick, as the gear tables file the others (p236).
 * @param {{make?: string, power?: number}|null} grant
 * @param {string} source The pick source it comes from.
 * @returns {object|null} For createEmbeddedDocuments; null for a grant that makes nothing.
 */
function grantedItem(grant, source) {
	if (grant?.make !== "extradition") return null;
	const power = Math.trunc(Number(grant.power)) || 0;
	return {
		name: t("spycraft.request.extradition.name"),
		type: "gear",
		img: "icons/svg/item-bag.svg",
		system: {
			description: `<p>${t("spycraft.request.extradition.description", { power, level: 3 * power })}</p>`,
			source: "Spycraft 2.0 Rulebook p290", caliber: Math.clamp(power - 2, 1, 5), category: "T", powerRating: String(power), battery: "1 use",
			pick: { source, category: "", mode: "" }
		}
	};
}

/**
 * Put a delivery card's chosen item on its agent's sheet, and mark the card done.
 * @param {ChatMessage} message
 * @param {object} state The card's pick flag.
 * @param {Actor} actor
 * @param {string|null} uuid The compendium or world item; null for one the card's grant makes (grantedItem).
 * @returns {Promise<Item|null>}
 */
async function deliverPickItem(message, state, actor, uuid) {
	// A second click while the choice was open finds it done. A card for one item asks nothing, so a second click
	// lands while the first is still adding it: only one goes on at a time.
	if (delivering.has(message.id) || flagState(game.messages.get(message.id), PICK_ITEM_FLAG)?.item) return null;
	delivering.add(message.id);
	try {
		const made = uuid ? null : grantedItem(state.grant, state.source);
		const document = made ? null : await fromUuid(uuid);
		if (!made && !document) return refuse("spycraft.check.gone") || null;
		const category = !made && state.category && state.category !== document.system.pickCategory ? state.category : "";
		const [item] = await actor.createEmbeddedDocuments("Item", [made ?? ownedCopy(document, { source: state.source, category })]);
		if (!item) return null;
		await message.setFlag(SYSTEM_ID, PICK_ITEM_FLAG, { ...state, item: item.id });
		await postNote(actor, t("spycraft.pickItem.added", { name: actor.name, item: item.name }));
		return item;
	} finally {
		delivering.delete(message.id);
	}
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
