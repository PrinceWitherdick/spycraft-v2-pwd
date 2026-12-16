/**
 * A roll dialog's rule boxes (templates/dialogs/feat-toggles.hbs) kept to the choices as they stand (F-087, F-214).
 * The boxes are drawn once, from the rules the dialog can't decide before anything is picked: a rule bound to one
 * check, skill, synergy or trick is asked then on every choice. Each time the dialog's choices change, the rules of the
 * roll as it now stands (module/actions/check.js chosenRules, knowledgeCheck) say which are still asked: a box whose
 * rule can't apply to the choice, or applies by itself, is hidden and unticked, and comes back as it was left when the
 * choice brings it back. The roll counts a rule only where it's asked or applies, so a hidden box never counted; hiding
 * it is what tells the player so.
 */

/** The data attribute a hidden box keeps its tick in, to give it back. */
const KEPT = "keptTick";

/**
 * Show only the boxes whose rules are asked as the dialog stands.
 * @param {HTMLElement} root The dialog's form, or the element holding its boxes.
 * @param {{index: number, ref: string}[]} toggles The boxes, as ruleToggles gave them.
 * @param {{ref: string}[]} offered The rules asked of the roll as it stands (rollRules' `offered`).
 * @param {object} [options]
 * @param {string} [options.field="featRules"] The boxes' field (feat-toggles.hbs' toggleField).
 */
export function showOfferedBoxes(root, toggles, offered, { field = "featRules" } = {}) {
	if (!root || !toggles?.length) return;
	const asked = new Set((offered ?? []).map((entry) => entry.ref));
	const sets = new Set();
	for (const toggle of toggles) {
		const input = root.querySelector(`[name="${field}.${toggle.index}"]`);
		const entry = input?.closest(".spycraft-feat-toggles__entry");
		if (!entry) continue;
		const set = entry.closest(".spycraft-feat-toggles");
		if (set) sets.add(set);
		const show = asked.has(toggle.ref);
		if (entry.hidden === !show) continue;
		entry.hidden = !show;
		if (!show) {
			input.dataset[KEPT] = input.checked ? "1" : "";
			input.checked = false;
		} else if (input.dataset[KEPT] !== undefined) {
			input.checked = input.dataset[KEPT] === "1";
			delete input.dataset[KEPT];
		}
	}
	// A set with no box left shows no legend on its own.
	for (const set of sets) set.hidden = ![...set.querySelectorAll(".spycraft-feat-toggles__entry")].some((entry) => !entry.hidden);
}
