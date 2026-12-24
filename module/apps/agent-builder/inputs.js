import { ageYears, contactMerges, mergedContact, sizeForAge } from "../../rules/creation.js";
import { withOriginPick } from "../../rules/origin-options.js";
import { picksFromForm } from "../../rules/ability-picks.js";
import { possessionPick } from "../../rules/own-gear.js";
import { internals } from "./internals.js";
import { setRanks } from "./shared.js";
import { featShown } from "./feat-sort.js";
import { dimFeatNodes, rememberTreeScroll } from "../feat-tree-view.js";

/**
 * The character builder's (module/apps/AgentBuilder.js) inputs: each saved to
 * the draft as it changes, and the feat list's filters. Each function takes
 * the builder window. The gear picker (module/apps/GearPicker.js) filters its own.
 */

/** An input's path to a skill's ranks bought at one Career Level. */
const RANKS_PATH = /^system\.skills\.(\w+)\.bought\.(\d+)$/;

/**
 * Save an input's value to the draft. An input's `name` is its path in
 * the draft; `items.<id>.<path>` reaches into one of the draft's items.
 * @param {Event} event
 */
export async function onInputChange(app, event) {
	const kit = internals(app);
	const input = event.target;
	if (input.dataset.toggleSet) return toggleSet(app, input);
	if (input.dataset.contactMerge) return mergeContact(app, input);
	if (input.dataset.originPick !== undefined) return originPick(app, input);
	if (input.dataset.abilityPick !== undefined) return abilityPick(app, input);
	const path = input.name;
	if (!path) return;
	let value = input.value;
	if (input.type === "checkbox") value = input.checked;
	else if (input.type === "number" || input.dataset.dtype === "Number") {
		value = Number(input.value) || 0;
		if (input.hasAttribute("min")) value = Math.max(Number(input.min), value);
		if (input.hasAttribute("max")) value = Math.min(Number(input.max), value);
	}
	const ranks = path.match(RANKS_PATH);
	await kit.change((draft) => {
		const [head, id, ...rest] = path.split(".");
		if (head === "items") {
			const item = draft.items.find((entry) => entry._id === id);
			// A Possession pick names one item, by id, with its name as the pick (F-153, p199).
			if (item?.type === "feat" && item.system?.pickKind === "possession" && rest.join(".") === "system.pick") {
				const possessions = draft.items.filter((entry) => entry.system?.pick?.source === "possession").map((entry) => ({ id: entry._id, name: entry.name }));
				Object.assign(item.system, possessionPick(value, possessions));
			} else if (item) foundry.utils.setProperty(item, rest.join("."), value);
		} else if (ranks && ranks[1] in draft.system.skills) setRanks(draft.system.skills[ranks[1]], Number(ranks[2]), value);
		else foundry.utils.setProperty(draft, path, value);
		if (path === "startingLevel") applyStartingLevel(draft);
		if (path === "system.details.age") draft.system.size = sizeForAge(ageYears(draft.system.details.age), draft.system.size);
	});
}

/**
 * A class ability's choice on the Class step (M209): every choice the class's block shows, named as the class sheet
 * names them, read together into the class's `picks` (module/rules/ability-picks.js), so the names never reach the draft
 * as paths.
 * @param {HTMLElement} input
 */
function abilityPick(app, input) {
	const kit = internals(app);
	const block = input.closest("[data-ability-picks]");
	const id = block?.dataset.itemId;
	if (!id) return undefined;
	const values = foundry.utils.expandObject(Object.fromEntries([...block.querySelectorAll("[data-ability-pick]")].map((field) => [field.name, field.value])));
	return kit.change((draft) => {
		const item = draft.items.find((entry) => entry._id === id);
		if (item) item.system.picks = picksFromForm(item.system.abilities ?? [], values);
	});
}

/**
 * A Level 0 agent has only an origin (p29), so its class and levels go,
 * with the ranks bought with the class's skill points.
 * @param {object} draft
 */
function applyStartingLevel(draft) {
	if (draft.startingLevel >= 1) return;
	draft.items = draft.items.filter((item) => item.type !== "class");
	draft.system.advancement = [];
	for (const skill of Object.values(draft.system.skills)) skill.bought = [];
}

/**
 * The feat list's filters: rows are shown or hidden in place, so typing
 * keeps its focus. A feat taken whose row goes out of sight gets its trash
 * can back in the chosen list, since that row was the way to put it back.
 * @param {Event} event
 */
export function onFilterInput(app, event) {
	const kit = internals(app);
	const input = event.target;
	const value = input.type === "checkbox" ? input.checked : input.value;
	const { featFilter } = input.dataset ?? {};
	if (!featFilter) return;
	kit.featFilter[featFilter] = value;
	// A martial arts style (p189) marks the tree's nodes and fills the panel, so the step is drawn again; the select
	// keeps the focus.
	if (featFilter === "style") return void markStyle(app);
	for (const row of app.element.querySelectorAll("[data-feat-row]")) {
		const { name, tree, met, taken, heldId } = row.dataset;
		row.hidden = !featShown({ name, tree, met: met === "true", taken: taken === "true" }, kit.featFilter);
		if (heldId) app.element.querySelector(`[data-feat-remove="${heldId}"]`)?.toggleAttribute("hidden", !row.hidden);
	}
	// The tree view dims what doesn't match rather than hiding it, which would break its chains (M164).
	dimFeatNodes(app.element, kit.featFilter);
}

/** Draw the Feats step again with the chosen martial arts style marked, the tree's scroll and the select's focus kept. */
async function markStyle(app) {
	const restore = rememberTreeScroll(app.element);
	await app.render({ parts: ["step"] });
	restore();
	app.element.querySelector("select[data-feat-filter=style]")?.focus({ preventScroll: true });
}

/**
 * Add or remove one entry of a list, such as a focus or a proficiency.
 * @param {HTMLInputElement} input
 */
async function toggleSet(app, input) {
	const kit = internals(app);
	const path = input.dataset.toggleSet;
	await kit.change((draft) => {
		const entries = new Set(foundry.utils.getProperty(draft, path) ?? []);
		if (input.checked) entries.add(input.value);
		else entries.delete(input.value);
		foundry.utils.setProperty(draft, path, [...entries]);
		// A proficiency's forte is +1 with it held, so it goes with the proficiency.
		if (path === "system.proficiencies" && !input.checked) {
			draft.system.proficiencyFortes = draft.system.proficiencyFortes.filter((key) => key !== input.value);
		}
	});
}

/**
 * Pick one of an origin's options, or that option's own pick (Test Subject's NPC qualities, p27; M112): every slot up
 * to this one is kept, so the list has no gaps, and a new option clears its slot's own pick.
 * @param {HTMLSelectElement} input
 */
async function originPick(app, input) {
	const kit = internals(app);
	const id = input.closest("[data-item-id]")?.dataset.itemId;
	const slot = Number(input.dataset.originPick);
	await kit.change((draft) => {
		const item = draft.items.find((entry) => entry._id === id);
		if (!item || !Number.isInteger(slot) || slot < 0) return;
		item.system.picks = withOriginPick(item.system, slot, input.dataset.part, input.value);
	});
}

/**
 * Change how many origin or Networking contacts one contact merges (p20).
 * @param {HTMLInputElement} input
 */
async function mergeContact(app, input) {
	const kit = internals(app);
	const id = input.closest("[data-item-id]")?.dataset.itemId;
	await kit.change((draft) => {
		const item = draft.items.find((entry) => entry._id === id);
		if (!item) return;
		const parts = { ...contactMerges(item.system), [input.dataset.contactMerge]: Math.max(0, Number(input.value) || 0) };
		const merged = mergedContact(parts);
		if (merged) Object.assign(item.system, merged);
	});
}
