/**
 * A value as JSON text with every object's keys sorted and undefined values left out, so two values written in
 * different key orders compare alike: animation presets (module/rules/animation-preset.js) and actions two sources
 * grant (module/rules/action-groups.js). Pure: no Foundry globals.
 * @param {*} value
 * @returns {string}
 */
export function canonical(value) {
	if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? "null" : canonical(item))).join(",")}]`;
	if (value && typeof value === "object") {
		const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
		return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
	}
	return JSON.stringify(value) ?? "null";
}
