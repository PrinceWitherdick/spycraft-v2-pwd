import { t } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Inventions as team gear (p154, p156): a disease, poison or code an agent creates joins the Tradecraft gear table of
 * its maker and each member of the team, at its Caliber. Its maker gets a copy at once, and the world keeps one as an
 * item of its own in the "Inventions" folder, seen by every player, which the gear picks (module/apps/pack-entries.js
 * pickCatalog, with the world's items) and the catalog browser list beside the compendiums' gear.
 */

/** The flag marking a world item as an invention's team gear. */
export const TEAM_GEAR_FLAG = "teamGear";

/**
 * The world's folder for inventions, made the first time one is needed. GC only.
 * @returns {Promise<Folder|null>}
 */
async function inventionsFolder() {
	const name = t("spycraft.invention.folder");
	const found = game.folders.find((folder) => folder.type === "Item" && folder.getFlag(SYSTEM_ID, TEAM_GEAR_FLAG));
	if (found) return found;
	return foundry.documents.Folder.implementation.create({ name, type: "Item", flags: { [SYSTEM_ID]: { [TEAM_GEAR_FLAG]: true } } });
}

/**
 * Give an invention to its maker and to the team: the maker's own copy, and the world's for the team's gear picks.
 * The world's copy is the GC's to make, so on any other client only the maker's is.
 * @param {Actor|null} maker
 * @param {object} data An item's data: a Tradecraft gear pick at the invention's Caliber.
 * @returns {Promise<{own: Item|null, team: Item|null}>}
 */
export async function giveTeamGear(maker, data) {
	const [own] = maker ? await maker.createEmbeddedDocuments("Item", [foundry.utils.deepClone(data)]) : [null];
	let team = null;
	if (game.user.isGM) {
		const folder = await inventionsFolder();
		team = await Item.create(foundry.utils.mergeObject(foundry.utils.deepClone(data), {
			folder: folder?.id ?? null,
			ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
			flags: { [SYSTEM_ID]: { [TEAM_GEAR_FLAG]: true } }
		}));
	}
	return { own: own ?? null, team };
}
