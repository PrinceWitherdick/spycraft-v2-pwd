/**
 * The book's sample Common Items (p215; module/rules/common-items.js) offered as suggestions in the fields where
 * Common Items are typed: Foundry's `<string-tags>` holds a text input, which is given a `<datalist>` of the samples the
 * field doesn't hold yet. Anything else may still be typed.
 */
import { commonItemSuggestions } from "../rules/common-items.js";

const t = (key) => game.i18n.localize(key);

/** The `<string-tags>` fields that list Common Items: an agent's own and the mission's, on its sheets and the Intel Phase board. */
const FIELDS = ["system.gear.commonItems", "system.gear.missionItems"]
	.flatMap((path) => [`string-tags[name="${path}"]`, `string-tags[data-gear-field="${path}"]`]).join(", ");

/**
 * Give each Common Items field under a window's root its suggestions. Called after every render, as the fields are
 * drawn afresh.
 * @param {HTMLElement} root
 */
export function suggestCommonItems(root) {
	for (const [index, field] of [...(root?.querySelectorAll(FIELDS) ?? [])].entries()) {
		const input = field.querySelector("input[type=text], input:not([type])");
		if (!input) continue;
		const list = document.createElement("datalist");
		list.id = `${root.id || "spycraft"}-common-samples-${index}`;
		const held = String(field.getAttribute("value") ?? "").split(",");
		for (const name of commonItemSuggestions((key) => t(`spycraft.loadout.commonSamples.${key}`), held)) {
			const option = document.createElement("option");
			option.value = name;
			list.append(option);
		}
		field.querySelector("datalist")?.remove();
		field.append(list);
		input.setAttribute("list", list.id);
	}
}
