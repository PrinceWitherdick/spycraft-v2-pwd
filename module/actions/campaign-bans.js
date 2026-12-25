import { FEAT_TREES } from "../config.js";
import { t } from "../i18n.js";
import { BANS_DEFAULT, cleanBans, mayAdd, parseBanNames, withBan } from "../rules/campaign-bans.js";
import { CAMPAIGN_HOOK, SETTINGS, getSetting, patchSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { hasClassAbility } from "./class-abilities.js";
import { actorsInPlay, rederiveActors } from "./scene.js";

/**
 * The classes and feats the GC leaves out of the campaign (p43, p67, p210), as the rest of the system reads them. The
 * GC sets them on Game Control's Campaign page (module/sheets/toolkit-campaign.js); the rules are
 * module/rules/campaign-bans.js.
 */

/** @type {{classes: string[], trees: string[], feats: string[]}|null} The bans, read once and again when they change. */
let cached = null;

/**
 * What the world leaves out, as stored. Every agent reads it each time they're worked out, so it's kept until the
 * setting changes. Shared by everything that asks: to be read, never changed.
 * @returns {{classes: string[], trees: string[], feats: string[]}}
 */
export function campaignBans() {
	if (cached) return cached;
	try {
		cached = cleanBans(getSetting(SETTINGS.campaignBans) ?? BANS_DEFAULT, FEAT_TREES);
	} catch {
		// Settings can't be read yet: nothing is left out, and nothing is kept.
		return BANS_DEFAULT;
	}
	return cached;
}

/**
 * Called during init: the setting. A change works out again the actors whose data reads it, the agents and the NPCs with
 * a class ability, for their warnings, draws an agent's open class items again, whose cross-class picks leave out what's
 * off the list (p43), and tells the windows that follow the campaign as a campaign quality's does.
 */
export function registerCampaignBansSetting() {
	game.settings.register(SYSTEM_ID, SETTINGS.campaignBans, {
		scope: "world",
		config: false,
		type: Object,
		default: { classes: [], trees: [], feats: [] },
		onChange: () => {
			cached = null;
			const readers = actorsInPlay({ allScenes: true }).filter((actor) => actor.type === "agent" || hasClassAbility(actor));
			rederiveActors(readers);
			// Only sheets already open are drawn, as rederiveActors' are.
			for (const item of readers.flatMap((actor) => actor.items.filter((entry) => entry.type === "class"))) item.render();
			Hooks.callAll(CAMPAIGN_HOOK);
		}
	});
	registerBanGate();
}

/**
 * Tell this user about a class or feat the campaign leaves out, as it's added to an agent: refused, or added on the
 * GC's own say.
 * @param {{allowed: boolean, kind: "feat"|"class"|null}} verdict From mayAdd.
 * @param {string} name The item's name.
 * @param {string} actor The agent's name.
 */
function tellBanned(verdict, name, actor) {
	const text = t(`spycraft.bans.${verdict.allowed ? "added" : "refused"}.${verdict.kind}`, { name, actor });
	if (verdict.allowed) ui.notifications.info(text);
	else ui.notifications.warn(text);
}

/**
 * Whether this user may add an item to an actor, by what the campaign leaves out (mayAdd), telling them when it's left
 * out. For a window to ask before it offers a button; the gate below asks for every item made.
 * @param {Actor|null} actor
 * @param {{type?: string, name?: string, system?: {tree?: string}}} item
 * @param {object} [options]
 * @param {boolean} [options.quiet=false] Say nothing.
 * @returns {boolean}
 */
export function mayAddToActor(actor, item, { quiet = false } = {}) {
	const verdict = mayAdd(campaignBans(), { type: item?.type, name: item?.name, tree: item?.system?.tree ?? "" }, { gm: Boolean(game.user?.isGM), actorType: actor?.type ?? "" });
	if (verdict.tell && !quiet) tellBanned(verdict, item?.name ?? "", actor?.name ?? "");
	return verdict.allowed;
}

/**
 * The one gate every class and feat added to an agent passes (p67, p210): the sheets' drops, the feat tree window's
 * Add button (which goes through the sheet's drop), a build's and a level's new items (finish.js writeBuild), a
 * delivery card's feat and a feat lent or trained. Core calls `preCreateItem` on the client that makes the item, so
 * the user asked about is the one adding it: a player's is refused and they're told, the GC's is made and the GC told.
 * An agent made whole, items and all (a new build, a premade agent, an import), makes no item by itself: the builder
 * holds a build with one left out back before then (module/rules/creation.js WARNING_STEPS).
 */
function registerBanGate() {
	Hooks.on("preCreateItem", (item) => {
		if (!item.parent || !["feat", "class"].includes(item.type)) return;
		if (!mayAddToActor(item.parent, item)) return false;
	});
}

/** Change the bans, writing nothing when they come out the same. Each write waits for the one before (patchSetting). */
const changeBans = (change) => patchSetting(SETTINGS.campaignBans, (stored) => {
	const bans = cleanBans(stored ?? BANS_DEFAULT, FEAT_TREES);
	const next = cleanBans(change(bans), FEAT_TREES);
	return JSON.stringify(next) === JSON.stringify(bans) ? null : next;
});

/**
 * Leave a class or a feat tree out, or let it back in, as the Campaign page's ticks do.
 * @param {"classes"|"trees"} kind
 * @param {string} key The class's name or the tree's key.
 * @param {boolean} on
 * @returns {Promise<void>}
 */
export async function setCampaignBan(kind, key, on) {
	await changeBans((bans) => withBan(bans, kind, key, on));
}

/**
 * Set the feats left out by name, from the Campaign page's field: names apart by commas.
 * @param {string} text
 * @returns {Promise<void>}
 */
export async function setBannedFeats(text) {
	await changeBans((bans) => ({ ...bans, feats: parseBanNames(text) }));
}
