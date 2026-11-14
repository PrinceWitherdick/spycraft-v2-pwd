import { ageYears, contactMerges, mergedContact, sizeForAge } from "../../rules/creation.js";
import { withOriginPick } from "../../rules/origin-options.js";
import { internals } from "./internals.js";
import { setRanks } from "./shared.js";
import { featShown, gearShown } from "./steps-skills-to-gear.js";

/**
 * The character builder's (module/apps/AgentBuilder.js) inputs: each saved to
 * the draft as it changes, and the feat and gear lists' filters. Each
 * function takes the builder window.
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
			if (item) foundry.utils.setProperty(item, rest.join("."), value);
		} else if (ranks && ranks[1] in draft.system.skills) setRanks(draft.system.skills[ranks[1]], Number(ranks[2]), value);
		else foundry.utils.setProperty(draft, path, value);
		if (path === "startingLevel") applyStartingLevel(draft);
		if (path === "system.details.age") draft.system.size = sizeForAge(ageYears(draft.system.details.age), draft.system.size);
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
 * The feat and gear lists' filters: rows are shown or hidden in place, so
 * typing keeps its focus.
 * @param {Event} event
 */
export function onFilterInput(app, event) {
	const kit = internals(app);
	const input = event.target;
	const value = input.type === "checkbox" ? input.checked : input.value;
	const { featFilter, gearFilter } = input.dataset ?? {};
	if (featFilter) {
		kit.featFilter[featFilter] = value;
		for (const row of app.element.querySelectorAll("[data-feat-row]")) {
			const { name, tree, met, taken } = row.dataset;
			row.hidden = !featShown({ name, tree, met: met === "true", taken: taken === "true" }, kit.featFilter);
		}
	} else if (gearFilter) {
		kit.gearFilter[gearFilter] = value;
		for (const row of app.element.querySelectorAll("[data-gear-row]")) {
			const { name, category, fits } = row.dataset;
			row.hidden = !gearShown({ name, category, fits: fits === "true" }, kit.gearFilter);
		}
	}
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
