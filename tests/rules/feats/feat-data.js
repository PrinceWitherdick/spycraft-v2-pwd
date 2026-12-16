import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { derivedModifiers, heldFeats, rollModifiers, ruleEffects, sourceGrants, sourceRules } from "../../../module/rules/feat-rules.js";

const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));

/**
 * The rules of written feats, as a character holding them would have them.
 * @param {string[]} files The feats' file names in packs/src/feats, without .json.
 * @param {object} [options]
 * @param {object} [options.context] The formula context (mod, base, featCount…).
 * @param {Record<string, string>} [options.choices] A feat's option chosen, by file name.
 * @param {Record<string, string>} [options.picks] A feat's pick, by file name.
 * @returns {object[]}
 */
export function rulesOf(files, { context = {}, choices = {}, picks = {}, pickItems = {} } = {}) {
	const feats = files.map((file) => {
		const doc = JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));
		return { id: file, name: doc.name, grants: doc.system.grants, rules: doc.system.rules, choice: choices[file] ?? "", pick: picks[file] ?? "", pickItem: pickItems[file] ?? "" };
	});
	return sourceRules(heldFeats(feats), context);
}

/** The total a roll's certain modifiers add, for one field. */
export const total = (rules, roll, context, field = "bonus") => rollModifiers(rules, roll, context, { field }).modifiers
	.reduce((sum, modifier) => sum + (Number(modifier.value) || 0), 0);

/** The effects that certainly apply. */
export const effectsOf = (rules, scope, context) => ruleEffects(rules, scope, context).effects;

/** The refs a roll would ask about. */
export const asked = (rules, roll, context, scope = null) => [
	...rollModifiers(rules, roll, context).offered,
	...(scope ? ruleEffects(rules, scope, context).offered : [])
].map((entry) => entry.text);

export { derivedModifiers };

/**
 * The grants of written feats.
 * @param {string[]} files
 * @param {object} [options]
 * @param {Record<string, string>} [options.choices] A feat's option chosen, by file name.
 * @returns {object[]}
 */
export function grantsOf(files, { choices = {} } = {}) {
	const feats = files.map((file) => {
		const doc = JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));
		return { id: file, name: doc.name, grants: doc.system.grants, rules: doc.system.rules, choice: choices[file] ?? "", pick: "" };
	});
	return sourceGrants(heldFeats(feats));
}
