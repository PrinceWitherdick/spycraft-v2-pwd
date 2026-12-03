import { conflictList } from "../actions/conflict.js";
import { t } from "../i18n.js";
import { sideOf } from "../rules/conflicts.js";

/**
 * A running conflict as the panel lists it: its name, its type, who is the Predator and who the Prey (side `a` isn't
 * always the Predator: a swap trades the roles, p365), the Lead and the round. An unnamed conflict goes by its type, so
 * its second line doesn't repeat it.
 * @param {object} conflict
 * @returns {{id: string, name: string, meta: string, lead: string, round: string}}
 */
function conflictRow(conflict) {
	const label = (role) => conflict.sides?.[sideOf(conflict, role)]?.label || t("spycraft.conflict.nobody");
	const type = t(`spycraft.conflict.types.${conflict.type}`);
	const sides = t("spycraft.gmToolkit.conflicts.sides", { predator: label("predator"), prey: label("prey") });
	return {
		id: conflict.id,
		name: conflict.name || type,
		meta: conflict.name ? `${type} · ${sides}` : sides,
		lead: t("spycraft.gmToolkit.conflicts.lead", { lead: conflict.lead }),
		round: t("spycraft.conflict.roundOf", { round: conflict.round })
	};
}

/**
 * Game Control's Dramatic Conflicts panel (module/sheets/GmToolkitSheet.js, M166): Create Dramatic Conflict, which asks
 * the type (module/apps/conflict-picker.js) and opens the New Conflict dialog on it (module/apps/conflict-start.js), and
 * the running conflicts, a group's pairs one row each in the order conflictList gives them. It stores nothing: the
 * conflicts are the world's `conflicts` setting.
 * @returns {{rows: object[]}}
 */
export function toolkitConflictsContext() {
	return { rows: conflictList({ active: true }).map(conflictRow) };
}
