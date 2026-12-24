/**
 * The feats on offer and the rows both feat tree views draw from: the builder's Feats step (M164) and the feat tree
 * window (M165, module/apps/FeatTreeApp.js). One row builder serves both, so the table, the builder's tree and the
 * window can't drift apart on what's taken, what's available, or when another copy may be taken.
 */

import { t } from "../i18n.js";
import { featBanned } from "../rules/campaign-bans.js";
import { featGraph } from "../rules/feat-tree.js";
import { parsePrerequisites } from "../rules/prerequisites.js";
import { featTreeLabel } from "../sheets/feat-labels.js";
import { CATALOG_PACKS } from "./agent-builder/shared.js";
import { packEntries, worldEntries } from "./pack-entries.js";

/**
 * What a feat list looks feats up by: each by name, and the graph of their links, read once with the list.
 * @param {{uuid: string, name: string, system: object, requirements: object[]}[]} feats
 * @returns {{featsByName: Map<string, object>, featGraph: import("../rules/feat-tree.js").FeatGraph}}
 */
export function featLookups(feats) {
	return {
		featsByName: new Map(feats.map((entry) => [entry.name.toLowerCase(), entry])),
		featGraph: featGraph(feats.map((entry) => ({ id: entry.uuid, name: entry.name, tree: entry.system.tree ?? "", requirements: entry.requirements })))
	};
}

/**
 * The feats the compendium and the world offer, as the builder reads them: the book's first, then the world's own that
 * this user can see, each with its prerequisites read once.
 * @returns {Promise<{feat: object[], featsByName: Map<string, object>, featGraph: object}>}
 */
export async function loadFeatCatalog() {
	const { pack, fields } = CATALOG_PACKS.feat;
	const packed = await packEntries(pack, fields, ["feat"]);
	const feat = [...packed, ...worldEntries(["feat"])]
		.map((entry) => ({ ...entry, requirements: parsePrerequisites(entry.system.prerequisites ?? "") }));
	return { feat, ...featLookups(feat) };
}

/**
 * A feat's check with the campaign's say on top (p210): one the GC left out reads as barred, a term of its own unmet
 * beside its prerequisites, in the table and both trees. One held already is left as it stands; the agent's own
 * warning names it.
 * @param {{met: boolean, unmet: string[], unknown: string[], terms: object[]}} check
 * @param {{name: string, system: {tree?: string}}} entry A catalog feat.
 * @param {{trees?: string[], feats?: string[]}|null} bans What the campaign leaves out (campaignBans).
 * @param {boolean} [held=false]
 * @returns {{met: boolean, unmet: string[], unknown: string[], terms: object[]}}
 */
export function barredCheck(check, entry, bans, held = false) {
	if (held || !featBanned(bans, { name: entry.name, tree: entry.system?.tree ?? "" })) return check;
	const text = t("spycraft.bans.featLeftOut");
	return { ...check, met: false, unmet: [...check.unmet, text], terms: [...check.terms, { text, status: "unmet" }] };
}

/**
 * One feat's row, as the feat table and both tree views read it.
 * @param {{uuid: string, name: string, system: object}} entry A catalog feat.
 * @param {{met: boolean, unmet: string[], unknown: string[], terms: object[]}} check Its prerequisites against the agent.
 * @param {{id: string, name: string}[]} owned The feats the agent (or the draft) holds, in order.
 * @returns {object}
 */
export function featRow(entry, check, owned) {
	const key = entry.name.toLowerCase();
	const held = owned.filter((feat) => feat.name.toLowerCase() === key);
	const taken = held.length > 0;
	const tree = entry.system.tree ?? "";
	// A feat that may be taken more than once offers another copy while it's under its cap (p173; M138).
	const maxTimes = entry.system.maxTimes ?? null;
	const again = taken && entry.system.repeatable && (maxTimes == null || held.length < maxTimes);
	return {
		uuid: entry.uuid,
		name: entry.name,
		tree,
		treeLabel: featTreeLabel(tree),
		prerequisites: entry.system.prerequisites || "—",
		met: check.met,
		unmet: check.met ? "" : t("spycraft.agent.requirementsUnmet", { list: check.unmet.join(", ") }),
		// The tree view's marks: every term's status, and whether some can't be checked (sneak attack dice).
		terms: check.terms,
		unknown: check.unknown.length > 0,
		taken,
		// The first copy held, which the builder's Selected button puts back.
		heldId: held[0]?.id ?? "",
		againHint: again ? t("spycraft.builder.takeAgainHint", { held: held.length, max: maxTimes == null ? "" : t("spycraft.builder.takeAgainMax", { max: maxTimes }) }) : ""
	};
}

/**
 * A feat's terms with no agent to test them against: each one plain, neither met nor unmet.
 * @param {object[]} requirements From parsePrerequisites.
 * @returns {{met: true, unmet: [], unknown: [], terms: {text: string, status: "plain"}[]}}
 */
export function plainCheck(requirements) {
	return { met: true, unmet: [], unknown: [], terms: requirements.map(({ text }) => ({ text, status: "plain" })) };
}
