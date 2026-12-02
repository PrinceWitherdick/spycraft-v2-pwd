import { headerButton } from "../apps/header-button.js";
import { t } from "../i18n.js";
import { isSeedingGM } from "../macros.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../system-id.js";

/**
 * Game Control (once the GC Toolkit), the GC's own sheet, after the one in the Stonetop
 * system and mythic-bastionland-pwd/module/actions/gm-toolkit.js. It's an
 * Actor of its own type, so it has a sheet with a tab rail and reopens after a
 * reload as sheets do. Each world has exactly one: the active GM's browser
 * makes it, a second is refused, and the last is never deleted. Players can't
 * see it. Each GM is given it as their character, so core's character sheet
 * key (C) opens it.
 */

/** The toolkit's Actor type, as system.json declares it. */
export const GM_TOOLKIT_TYPE = "gmToolkit";

/** The toolkit's portrait: somebody reading behind an open book, as on Stonetop's. */
export const GM_TOOLKIT_IMAGE = `${SYSTEM_PATH}/assets/icons/actors/gm-toolkit.svg`;

/** @returns {Actor[]} The world's toolkits: one, once a GM has loaded the world. */
export const gmToolkits = () => game.actors?.filter((actor) => actor.type === GM_TOOLKIT_TYPE) ?? [];

/** @returns {Actor|null} The world's toolkit. */
export const theGmToolkit = () => gmToolkits()[0] ?? null;

/**
 * Whether the world knows the toolkit's type. A world left running while the
 * system updated only learns a new type once it's launched again.
 * @returns {boolean}
 */
const knowsTheType = () => Boolean(game.documentTypes?.Actor?.includes(GM_TOOLKIT_TYPE));

/**
 * The names toolkits were made with before the window was called Game Control ("GM Toolkit" before the system said
 * GC), which the active GM's browser renames. A GC's own name is kept.
 */
export const OLD_NAMES = Object.freeze(["GM Toolkit", "GC Toolkit"]);

/** The toolkit being made, so asking twice at once makes one. */
let making = null;

/**
 * Make the world's toolkit. Players get no say in it: its ownership leaves them out.
 * @returns {Promise<Actor|null>}
 */
function makeGmToolkit() {
	making ??= (async () => {
		try {
			return await foundry.utils.getDocumentClass("Actor").create({
				name: t("spycraft.gmToolkit.name"),
				type: GM_TOOLKIT_TYPE,
				img: GM_TOOLKIT_IMAGE,
				prototypeToken: { texture: { src: GM_TOOLKIT_IMAGE } },
				ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }
			});
		} finally {
			making = null;
		}
	})();
	return making;
}

/**
 * Give the world its toolkit. Only the active GM's browser makes it, so two
 * GMs never make two. Called on ready.
 * @returns {Promise<Actor|null>}
 */
export async function ensureGmToolkit() {
	if (!isSeedingGM()) return theGmToolkit();
	const toolkit = theGmToolkit();
	if (OLD_NAMES.includes(toolkit?.name)) await toolkit.update({ name: t("spycraft.gmToolkit.name") });
	if (toolkit || !knowsTheType()) return toolkit;
	try {
		return await makeGmToolkit();
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't make Game Control`, error);
		return null;
	}
}

/**
 * Open the toolkit, making it first if the world has none. GMs only, and only
 * the active GM's browser makes it, as on ready: GmToolkitModel's one-per-world
 * check sees only this browser's actors, so two GMs making one at once would
 * both get through it.
 * @param {string} [tab] The page to open at.
 * @returns {Promise<foundry.applications.api.ApplicationV2|null>} Its sheet.
 */
export async function openGmToolkit(tab) {
	if (!game.user.isGM) return null;
	let toolkit = theGmToolkit();
	if (!toolkit) {
		if (!knowsTheType()) {
			ui.notifications.warn(t("spycraft.gmToolkit.relaunch"));
			return null;
		}
		if (!isSeedingGM()) {
			ui.notifications.info(t("spycraft.gmToolkit.activeGcMakes", { name: game.users.activeGM?.name ?? "—" }));
			return null;
		}
		toolkit = await makeGmToolkit();
	}
	if (!toolkit) return null;
	const sheet = toolkit.sheet;
	// Open already, it only turns to the page (which catches up if it went stale out of sight) and comes forward, without
	// drawing every page again.
	if (sheet.rendered) {
		if (tab) sheet.changeTab(tab, "primary");
		if (sheet.minimized) await sheet.maximize();
		sheet.bringToFront();
	} else await sheet.render({ force: true, ...(tab ? { tab } : {}) });
	return sheet;
}

/* -------------------------------------------- */
/*  Each GM's character                         */
/* -------------------------------------------- */

/**
 * The User flag set once this GM has been given the toolkit as their
 * character, or found to have a character of their own. It's on the GM's own
 * User document, so each world and each GM has their own.
 */
export const ASSIGNED_FLAG = "gmToolkitAssigned";

/** The assignment being made, so the ready step and the createActor hook write it once. */
let assigning = null;

/**
 * Make the toolkit this GM's character, once, as Stonetop does. Core's
 * character sheet key (C) opens the user's character when no Token is
 * selected. A GM who already has a character of their own keeps it and is
 * never asked again; a GM who later takes the toolkit off is left without it.
 * @returns {Promise<Actor|null>} The toolkit, when it's this GM's character.
 */
export function assignGmToolkit() {
	if (!game.user.isGM) return Promise.resolve(null);
	assigning ??= (async () => {
		try {
			const user = game.user;
			if (user.getFlag(SYSTEM_ID, ASSIGNED_FLAG)) return null;
			const toolkit = theGmToolkit();
			const current = user.character;
			if (current && current.id !== toolkit?.id) {
				// Their own choice, made before the toolkit came: left alone for good.
				await user.setFlag(SYSTEM_ID, ASSIGNED_FLAG, true);
				return null;
			}
			if (!toolkit) return null;
			// The character and the mark that it was given go in one write, so neither lands without the other.
			await user.update({ character: toolkit.id, [`flags.${SYSTEM_ID}.${ASSIGNED_FLAG}`]: true });
			return toolkit;
		} catch (error) {
			console.warn(`${SYSTEM_ID} | Couldn't make Game Control this GM's character`, error);
			return null;
		} finally {
			assigning = null;
		}
	})();
	return assigning;
}

/**
 * With no Token selected, core speaks a user's chat as their character, which
 * for a GM is now the toolkit. Nothing speaks as the toolkit on purpose, so
 * such a message is signed with the GM's own name instead.
 * @param {ChatMessage} message
 * @param {object} _data
 * @param {object} _options
 * @param {string} userId Who is sending it.
 */
function speakAsTheGm(message, _data, _options, userId) {
	const speaker = message?.speaker;
	const toolkit = speaker?.actor ? game.actors?.get(speaker.actor) : null;
	if (toolkit?.type !== GM_TOOLKIT_TYPE) return;
	const author = game.users?.get(userId) ?? game.user;
	// An alias the sender chose on purpose stays; the toolkit's own name doesn't.
	const alias = speaker.alias && speaker.alias !== toolkit.name ? speaker.alias : author.name;
	message.updateSource({ speaker: { actor: null, token: null, alias } });
}

/* -------------------------------------------- */
/*  One per world                               */
/* -------------------------------------------- */

/**
 * Whether Create Actor offers the toolkit: only to a GM, and only while the
 * world has none, since it's made for the world, not chosen
 * (SpycraftActor.createDialog). GmToolkitModel refuses the rest.
 * @returns {boolean}
 */
export const offersGmToolkit = () => game.user.isGM && !gmToolkits().length;

/**
 * A GM Toolkit button in the Actors directory's header, for GMs.
 * @param {foundry.applications.api.ApplicationV2} _directory
 * @param {HTMLElement} element
 */
function addToolkitButton(_directory, element) {
	if (!game.user.isGM) return;
	const actions = element?.querySelector?.(".header-actions");
	if (!actions || actions.querySelector(".spycraft-gm-toolkit-button")) return;
	actions.append(headerButton({
		icon: "fa-book-open-reader",
		label: t("spycraft.gmToolkit.name"),
		className: "spycraft-gm-toolkit-button",
		onClick: () => openGmToolkit()
	}));
}

/** Keep the toolkit each GM's character, and their chat their own. Called during init. */
export function registerGmToolkitHooks() {
	Hooks.on("renderActorDirectory", addToolkitButton);
	// A toolkit made while a GM is here, on this browser or another GM's, becomes their character as it arrives.
	Hooks.on("createActor", (actor) => {
		if (game.user.isGM && actor?.type === GM_TOOLKIT_TYPE && !actor.pack) assignGmToolkit();
	});
	Hooks.on("preCreateChatMessage", speakAsTheGm);
	Hooks.once("ready", () => ensureGmToolkit().then(assignGmToolkit));
}
