import { screenWidth, spycraftDialog } from "../dialogs.js";
import { t } from "../i18n.js";
import { conflictArt, pictureSize } from "../importer/book-art.js";
import { conflictCrop } from "../rules/book-art.js";
import { CONFLICT_KEYS } from "../rules/conflicts.js";
import { templatePath } from "../system-id.js";

/** Each conflict type's icon, standing in for the book's picture when the GC hasn't imported it. */
const CONFLICT_ICONS = Object.freeze({
	brainwashing: "fa-brain",
	chase: "fa-motorcycle",
	hacking: "fa-laptop-code",
	infiltration: "fa-user-secret",
	interrogation: "fa-comments",
	manhunt: "fa-binoculars",
	seduction: "fa-champagne-glasses"
});

/**
 * A card per conflict type: its name, and the book's picture from the GC's import cropped to the card
 * (CONFLICT_CROPS), filling it when the crop doesn't fit the picture, or the type's icon.
 * @returns {Promise<{key: string, label: string, art: string|null, crop: string, icon: string}[]>} `crop` is the
 *   picture's style in its frame, empty when it fills it.
 */
async function conflictCards() {
	return Promise.all(CONFLICT_KEYS.map(async (key) => {
		const { art } = await conflictArt(key);
		const placed = art ? conflictCrop(key, await pictureSize(art)) : null;
		return {
			key,
			label: t(`spycraft.conflict.types.${key}`),
			art,
			crop: placed ? `width: ${placed.width}%; left: ${placed.left}%; top: ${placed.top}%` : "",
			icon: CONFLICT_ICONS[key] ?? "fa-chess-knight"
		};
	}));
}

/**
 * Ask the GC which Dramatic Conflict to create (Game Control's Conflicts page): a modal window of the types as cards,
 * each the book's picture and its name. Picking one closes it; there's no Cancel, as the window's close button and
 * Escape close it.
 * @param {ApplicationV2} [app] The window it's opened from.
 * @returns {Promise<string|null>} The type picked, or null when it's closed.
 */
export async function pickConflictType(app) {
	const html = await foundry.applications.handlebars.renderTemplate(templatePath("dialogs/conflict-types.hbs"), { types: await conflictCards() });
	// An element, not a string: a string is cleaned, which would strip each picture's crop.
	const content = document.createElement("div");
	content.innerHTML = html;
	let picked = null;
	await spycraftDialog.pick({
		window: { title: t("spycraft.conflict.pickTitle"), icon: "fa-solid fa-chess-knight" },
		classes: ["spycraft-conflict-picker"],
		position: { width: Math.min(700, screenWidth()) },
		modal: true,
		content,
		render: (_event, dialog) => {
			for (const card of dialog.element.querySelectorAll("[data-conflict-type]")) {
				card.addEventListener("click", () => {
					picked = card.dataset.conflictType;
					dialog.close();
				});
			}
		}
	}, app);
	return picked;
}
