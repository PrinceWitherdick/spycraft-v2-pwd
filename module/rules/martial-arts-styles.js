/**
 * The Martial Arts Styles sidebar (p188–189): ten real-world styles, each as four feats in the order they'd be
 * learned. All but three are Unarmed Combat feats: Savate takes two from the Melee Combat tree (Fencing Basics,
 * Dueling Basics), and Aikido one from the Covert tree (Equilibrium Basics, p196). They're suggestions for a build, not rules: nothing here is
 * checked against an agent. Pure data and functions with no Foundry dependency. Page numbers are PDF pages.
 *
 * The sidebar names three feats that the feat lists don't have; each is read as the feat it can only mean:
 * - "Kick Basics" (Capoeira) is Kicking Basics (p187);
 * - "Vital Point Basics" (Kung-Fu) is Vital Points Basics (p191), which the book spells both ways
 *   (scripts/parse/prerequisites.js FEAT_ALIASES);
 * - "Fencing Style" (Savate) is Fencing Basics (p181), the Melee Combat tree's only fencing feat.
 *
 * A style's Martial Arts feat names the attribute it's taken with (p188), kept as the step's `option`.
 */

import { nodeState } from "./feat-tree.js";

/** The trees the styles draw on, the tree views a style could be marked in. */
export const STYLE_TREES = Object.freeze(["unarmedCombat", "meleeCombat", "covert"]);

/** How many feats a style suggests. */
export const STYLE_FEATS = 4;

/** The sidebar's page. */
export const STYLES_PAGE = 189;

/** The names the sidebar prints for feats the lists spell otherwise. */
export const STYLE_FEAT_ALIASES = Object.freeze({
	"Kick Basics": "Kicking Basics",
	"Vital Point Basics": "Vital Points Basics",
	"Fencing Style": "Fencing Basics"
});

/** A step: a feat by its name in the feat lists, and Martial Arts's attribute where the style names one. */
const step = (name, option = "") => Object.freeze({ name: STYLE_FEAT_ALIASES[name] ?? name, ...(option ? { option } : {}), ...(STYLE_FEAT_ALIASES[name] ? { printed: name } : {}) });

/**
 * The ten styles, in the sidebar's order, each feat in the order suggested. The names are the arts' own, real-world
 * names, so they're data; a label for each is under `spycraft.martialArts.styles` in languages/en.json.
 * @type {readonly {key: string, feats: readonly {name: string, option?: string, printed?: string}[]}[]}
 */
export const MARTIAL_ARTS_STYLES = Object.freeze([
	{ key: "aikido", feats: [step("Wrestling Basics"), step("Equilibrium Basics"), step("Submission Moves"), step("Martial Arts", "wis")] },
	{ key: "capoeira", feats: [step("Rolling Basics"), step("Kick Basics"), step("Rolling Moves"), step("Martial Arts", "dex")] },
	{ key: "karate", feats: [step("Spirit Basics"), step("Boxing Moves"), step("Kicking Moves"), step("Martial Arts", "str")] },
	{ key: "kungFu", feats: [step("Boxing Basics"), step("Spirit Basics"), step("Vital Point Basics"), step("Two-Hit Combo")] },
	{ key: "judo", feats: [step("Submission Basics"), step("Submission Moves"), step("Wrestling Moves"), step("Two-Hit Combo")] },
	{ key: "muayThai", feats: [step("Dirty Fighting Basics"), step("Kicking Moves"), step("Boxing Basics"), step("Spirit Basics")] },
	{ key: "proBoxing", feats: [step("Boxing Basics"), step("Boxing Moves"), step("Two-Hit Combo"), step("Martial Arts", "con")] },
	{ key: "proWrestling", feats: [step("Wrestling Basics"), step("Wrestling Moves"), step("Brawling Moves"), step("Spirit Moves")] },
	{ key: "savate", feats: [step("Kicking Basics"), step("Rolling Moves"), step("Fencing Style"), step("Dueling Basics")] },
	{ key: "taeKwonDo", feats: [step("Kicking Basics"), step("Kicking Moves"), step("Rolling Basics"), step("Two-Hit Combo")] }
].map((style) => Object.freeze({ ...style, feats: Object.freeze(style.feats) })));

/** @param {string} name @returns {string} A feat's name for comparing: lower case, plain quotes. */
export const styleFeatKey = (name) => String(name ?? "").toLowerCase().replace(/[‘’]/g, "'").trim();

/**
 * A style by its key.
 * @param {string} key
 * @returns {typeof MARTIAL_ARTS_STYLES[number]|null}
 */
export const martialArtsStyle = (key) => MARTIAL_ARTS_STYLES.find((style) => style.key === key) ?? null;

/**
 * Where each of a style's feats stands in its order, by feat name, for a tree view to mark: 1 for the first to learn.
 * @param {string} key A style's key.
 * @returns {Map<string, number>} Keyed by the feat's name in lower case; empty for no such style.
 */
export function styleSteps(key) {
	return new Map((martialArtsStyle(key)?.feats ?? []).map((feat, index) => [styleFeatKey(feat.name), index + 1]));
}

/**
 * The styles that suggest a feat, and where in each.
 * @param {string} name A feat's name.
 * @returns {{key: string, step: number}[]}
 */
export function stylesWithFeat(name) {
	const wanted = styleFeatKey(name);
	return MARTIAL_ARTS_STYLES.flatMap((style) => {
		const index = style.feats.findIndex((feat) => styleFeatKey(feat.name) === wanted);
		return index < 0 ? [] : [{ key: style.key, step: index + 1 }];
	});
}

/**
 * How far along a style an agent is: its feats in order, each marked held or not, and the next to learn.
 * @param {string} key A style's key.
 * @param {Iterable<string>} held The names of the feats the agent holds.
 * @returns {{feats: {name: string, option?: string, step: number, held: boolean}[], next: string|null, complete: boolean}|null}
 *   Null for no such style.
 */
export function styleProgress(key, held = []) {
	const style = martialArtsStyle(key);
	if (!style) return null;
	const have = new Set([...held].map(styleFeatKey));
	const feats = style.feats.map(({ name, option }, index) => ({ name, ...(option ? { option } : {}), step: index + 1, held: have.has(styleFeatKey(name)) }));
	const next = feats.find((feat) => !feat.held)?.name ?? null;
	return { feats, next, complete: next === null };
}

/**
 * A style read against a feat tree's rows, for the tree views to mark (module/apps/feat-tree-view.js): each step with
 * the state its feat's node shows, the next to learn, and whether that one's prerequisites are met. With no agent to
 * read the feats against (`plain`), every step is plain and none is next. It only reads: a style is a suggestion
 * (p189), so nothing here says what may be taken.
 * @param {string} key A style's key.
 * @param {Iterable<{name: string, met?: boolean, unknown?: boolean, taken?: boolean}>} rows The feats on offer, as
 *   the feat table reads them (feat-catalog.js featRow).
 * @param {object} [options]
 * @param {boolean} [options.plain=false] No agent: no states.
 * @returns {{key: string, steps: {step: number, name: string, option?: string, state: "taken"|"available"|"unknown"|"locked"|"missing"|"plain", next: boolean}[],
 *   held: number, total: number, next: string|null, nextState: string|null, complete: boolean}|null} Null for no such
 *   style. A step is "missing" when no feat on offer has its name.
 */
export function styleReadout(key, rows = [], { plain = false } = {}) {
	const byName = new Map([...rows].map((row) => [styleFeatKey(row.name), row]));
	const progress = styleProgress(key, plain ? [] : [...byName.values()].filter((row) => row.taken).map((row) => row.name));
	if (!progress) return null;
	const next = plain ? null : progress.next;
	const steps = progress.feats.map((feat) => {
		const row = byName.get(styleFeatKey(feat.name));
		const state = !row ? "missing" : plain ? "plain" : nodeState(row);
		return { step: feat.step, name: feat.name, ...(feat.option ? { option: feat.option } : {}), state, next: feat.name === next };
	});
	return {
		key,
		steps,
		held: steps.filter((entry) => entry.state === "taken").length,
		total: steps.length,
		next,
		nextState: steps.find((entry) => entry.next)?.state ?? null,
		complete: !plain && progress.complete
	};
}
