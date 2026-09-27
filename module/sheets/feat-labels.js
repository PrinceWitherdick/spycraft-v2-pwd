import { t } from "../i18n.js";

/**
 * @param {string} tree A FEAT_TREES key, or blank.
 * @returns {string} The tree's name, or blank.
 */
export const featTreeLabel = (tree) => (tree ? t(`spycraft.featTrees.${tree}`) : "");

/**
 * How an owned feat's prerequisites stand (p173), for the sheet and the builder.
 * @param {{met: boolean, unmet: string[], waived: boolean}|undefined} check The agent's `featChecks` entry.
 * @returns {{status: string, unmet: boolean}} A short line, and whether the feat's prerequisites are unmet and not waived.
 */
export function featStatus(check) {
	if (!check) return { status: "", unmet: false };
	if (check.waived) return { status: t("spycraft.feat.waivedShort"), unmet: false };
	if (!check.met) return { status: t("spycraft.agent.requirementsUnmet", { list: check.unmet.join(", ") }), unmet: true };
	return { status: "", unmet: false };
}
