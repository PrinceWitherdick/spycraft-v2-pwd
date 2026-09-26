/**
 * Checks shared by the batches that render sheets and windows: every tab renders, and the text
 * shows no missing localization or broken numbers.
 */
import { expect, renderSheet, waitFor } from "./harness.js";

// A key still in the text means en.json lacks it; the rest mean a derived value went wrong.
const BROKEN = [
	[/\bspycraft\.[a-zA-Z]+\.[\w.]+/, "an unlocalized key"],
	[/\bNaN\b/, "NaN"],
	[/\bundefined\b/, "undefined"],
	[/\[object Object\]/, "[object Object]"]
];

/**
 * The visible text of an element, form values included, so a NaN in an input shows too.
 * @param {HTMLElement} element
 */
function textOf(element) {
	const values = [...element.querySelectorAll("input:not([type=hidden]), select, textarea")]
		.map((field) => field.type === "checkbox" ? "" : field.value);
	return `${element.innerText}\n${values.join("\n")}`;
}

/**
 * Fail if the element shows a broken value.
 * @param {HTMLElement} element
 * @param {string} where Named in the failure.
 */
export function expectClean(element, where) {
	const text = textOf(element);
	for (const [pattern, what] of BROKEN) {
		const match = text.match(pattern);
		if (!match) continue;
		const at = text.indexOf(match[0]);
		const context = text.slice(Math.max(0, at - 60), at + 60).replace(/\s+/g, " ");
		expect(null, `${where} shows ${what} near "${context}"`).toBeTruthy();
	}
}

/**
 * Render a document's sheet, visit every tab, and check each one.
 * @param {foundry.abstract.Document} document
 * @returns {Promise<object>} The sheet, still open.
 */
export async function checkSheet(document) {
	const sheet = await renderSheet(document);
	const label = `${document.documentName} ${document.type} "${document.name}"`;
	const tabs = sheet.constructor.TABS?.primary?.tabs ?? [];
	if (!tabs.length) expectClean(sheet.element, label);
	for (const { id } of tabs) {
		sheet.changeTab(id, "primary", { force: true });
		// The tab nav's links carry the same data-group and data-tab, so look only at panels.
		const panel = await waitFor(() => [...sheet.element.querySelectorAll(`.tab[data-tab="${id}"].active`)]
			.find((element) => !element.closest("nav") && element.tagName !== "A"), { message: `${label}'s ${id} tab` });
		expect(panel.childElementCount, `${label}'s ${id} tab is empty`).toBeGreaterThan(0);
		expectClean(panel, `${label}'s ${id} tab`);
	}
	// The header and anything outside the tabs.
	const header = sheet.element.querySelector(".window-content > header, .window-content > .sheet-header, [data-application-part=header]");
	if (header) expectClean(header, `${label}'s header`);
	return sheet;
}
