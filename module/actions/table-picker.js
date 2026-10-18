import { t } from "../i18n.js";
import { formDialog, liveSummary } from "./check.js";

/**
 * A window for picking rows from one of the book's tables: the Chapter 2 DC
 * tables (module/actions/dc-tables.js) and the detection tables
 * (module/actions/detection.js). Each group of rows is a drop-down when one
 * row counts, boxes when they add up, and a count for a row that counts once
 * a unit. A line under them sums up the picks as they change.
 */

/**
 * @typedef {object} PickerGroup
 * @property {string} key
 * @property {"one"|"many"|"count"} pick
 * @property {boolean} [required]
 * @property {string} label
 * @property {{key: string, label: string, per?: boolean}[]} rows
 */

/**
 * @typedef {{group: string, row: string, count?: number}} Pick
 */

const field = (...parts) => parts.join("__");

/**
 * A table's groups for the picker, labelled: the Chapter 2 DC tables' (module/rules/dc-tables.js) and the detection
 * tables' (module/rules/detection.js), which share their shape.
 * @param {{key: string, pick: "one"|"many"|"count", required?: boolean, rows: {key: string, per?: boolean}[]}[]} groups
 * @param {(group: string, row?: string) => string} label A group's label, or with a row key, that row's.
 * @returns {PickerGroup[]}
 */
export function pickerGroups(groups, label) {
	return groups.map((group) => ({
		key: group.key,
		pick: group.pick,
		required: Boolean(group.required),
		label: label(group.key),
		rows: group.rows.map((row) => ({ key: row.key, per: Boolean(row.per), label: label(group.key, row.key) }))
	}));
}

/**
 * The picks a form holds.
 * @param {PickerGroup[]} groups
 * @param {(name: string) => unknown} value The form's value for a field name.
 * @returns {Pick[]}
 */
function picksOf(groups, value) {
	const picks = [];
	for (const group of groups) {
		if (group.pick === "one") {
			const row = String(value(field("g", group.key)) ?? "");
			if (group.rows.some((entry) => entry.key === row)) picks.push({ group: group.key, row });
			continue;
		}
		for (const row of group.rows) {
			if (row.per || group.pick === "count") {
				const count = Math.max(0, Math.trunc(Number(value(field("n", group.key, row.key)))) || 0);
				if (count) picks.push({ group: group.key, row: row.key, count });
			} else if (value(field("g", group.key, row.key))) picks.push({ group: group.key, row: row.key });
		}
	}
	return picks;
}

/**
 * Ask which rows of a table apply.
 * @param {object} input
 * @param {string} input.title
 * @param {PickerGroup[]} input.groups
 * @param {Pick[]} [input.picked]  Rows picked before, to start from.
 * @param {string} [input.hint]
 * @param {string} [input.extra]   More HTML for the form, such as whom it's aimed at.
 * @param {(picks: Pick[], root: HTMLElement) => string} [input.summary] The line under the picks, given the picks and the
 *   picker's element.
 * @param {string} [input.ok]      The OK button's label.
 * @returns {Promise<{picks: Pick[], form: object}|null>} The picks, with the form's values; null if closed.
 */
export async function pickTableRows({ title, groups, picked = [], hint = "", extra = "", summary, ok }) {
	const pickedRow = (group, row) => picked.find((entry) => entry.group === group && entry.row === row);
	const context = {
		hint,
		extra,
		noneLabel: t("spycraft.tables.none"),
		groups: groups.map((group) => ({
			key: group.key,
			label: group.label,
			required: Boolean(group.required),
			one: group.pick === "one",
			name: field("g", group.key),
			rows: group.rows.map((row) => ({
				key: row.key,
				label: row.label,
				per: Boolean(row.per || group.pick === "count"),
				name: row.per || group.pick === "count" ? field("n", group.key, row.key) : field("g", group.key, row.key),
				picked: Boolean(pickedRow(group.key, row.key)),
				count: pickedRow(group.key, row.key)?.count ?? 0
			}))
		}))
	};
	const summed = (root) => {
		const value = (name) => {
			const element = root.querySelector(`[name="${name}"]`);
			if (!element) return null;
			return element.type === "checkbox" ? element.checked : element.value;
		};
		return summary(picksOf(groups, value), root);
	};
	const result = await formDialog("table-picker", context, title, {
		label: ok ?? t("spycraft.tables.use"), icon: "fa-solid fa-table-list", okIcon: "fa-solid fa-check", width: 520,
		render: (event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-table-picker");
			if (root && summary) liveSummary(root, ".spycraft-table-picker__summary", summed);
		}
	});
	if (!result) return null;
	return { picks: picksOf(groups, (name) => result[name]), form: result };
}
