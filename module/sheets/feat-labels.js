import { t } from "../i18n.js";

/**
 * @param {string} tree A FEAT_TREES key, or blank.
 * @returns {string} The tree's name, or blank.
 */
export const featTreeLabel = (tree) => (tree ? t(`spycraft.featTrees.${tree}`) : "");

/**
 * How an owned feat is held, when it isn't for good (p173).
 * @param {string} held A FEAT_HOLDS key.
 * @returns {string}
 */
export const featHoldLabel = (held) => (held && held !== "permanent" ? t(`spycraft.feat.holds.${held}`) : "");

/**
 * How an owned feat's prerequisites stand (p173), for the sheet and the builder.
 * @param {{met: boolean, unmet: string[], waived: boolean, lapsed: boolean, duplicate?: boolean, restrictedBy?: string[]}|undefined} check
 *   The agent's `featChecks` entry, whose `lapsed` is set whenever an unwaived feat's prerequisites aren't met.
 * @returns {{status: string, unmet: boolean, icon: string}} A short line, whether the feat does nothing (its
 *   prerequisites unmet and not waived, or a temporary feat already held), and the icon for the line.
 */
export function featStatus(check) {
	if (!check) return { status: "", unmet: false, icon: "" };
	if (check.duplicate) return { status: t("spycraft.feat.duplicate"), unmet: true, icon: "fa-clone" };
	// A copy past what the feat may be held, or one that repeats another's option (p173; M138).
	if (check.repeat) return { status: t(`spycraft.feat.repeat.${check.repeat}`), unmet: true, icon: "fa-clone" };
	if (check.waived) return { status: t("spycraft.feat.waivedShort"), unmet: false, icon: "fa-unlock" };
	if (check.lapsed) {
		return { status: t("spycraft.feat.lapsed", { list: check.unmet.join(", ") }), unmet: true, icon: "fa-triangle-exclamation" };
	}
	if (check.restrictedBy?.length) return { status: t("spycraft.feat.restrictedBy", { feats: check.restrictedBy.join(", ") }), unmet: false, icon: "fa-link" };
	return { status: "", unmet: false, icon: "" };
}
