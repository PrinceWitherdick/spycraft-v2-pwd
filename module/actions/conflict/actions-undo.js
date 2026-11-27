import { t } from "../../i18n.js";
import { spycraftDialog } from "../../dialogs.js";
import { SETTINGS, getSetting, setSetting } from "../../settings.js";
import { postConflictCard, save } from "./run.js";
import { HANDLERS } from "./handlers.js";
import { holdAuto } from "./actions-table.js";
import { forget, undoFor } from "./undo.js";

// ---------- Undo the last step (M162 item 2) ----------

/**
 * Ask the GC to take the step back, with what it can't take back for them to see to.
 * @param {string[]} left
 * @param {string} action
 * @returns {Promise<boolean>}
 */
async function confirmUndo(left, action) {
	const escape = foundry.utils.escapeHTML;
	const items = left.map((key) => `<li>${escape(t(`spycraft.conflict.undo.left.${key}`))}</li>`).join("");
	return Boolean(await spycraftDialog.confirm({
		window: { title: t("spycraft.conflict.undo.title") },
		content: `<p>${escape(t("spycraft.conflict.undo.confirm", { step: t(`spycraft.conflict.undo.steps.${action}`) }))}</p>`
			+ `<p>${escape(t("spycraft.conflict.undo.leftHint"))}</p><ul class="spycraft-conflict__undo-left">${items}</ul>`,
		rejectClose: false
	}));
}

Object.assign(HANDLERS, {
	/**
	 * Take back the last of reveal, resolve, the Advantages and next round, as the GC's client kept the conflict before
	 * it. One step only, never across an ending.
	 */
	undo: {
		gm: true,
		async ask(conflict) {
			const { entry, refusal } = undoFor(conflict.id);
			if (refusal) return { warning: `spycraft.conflict.undo.refused.${refusal}` };
			return (await confirmUndo(entry.left, entry.action)) ? { confirmed: true } : null;
		},
		async run(conflict, { asked }) {
			if (!asked?.confirmed) return null;
			const { entry, refusal } = undoFor(conflict.id);
			if (refusal) return { warning: `spycraft.conflict.undo.refused.${refusal}` };
			const restored = entry.before.map((before) => foundry.utils.deepClone(before));
			// The step waits for its button once it's back: it doesn't run again by itself.
			for (const each of restored) holdAuto(each);
			forget(conflict.id);
			await save(...restored);
			// A reveal spent the secret picks; they come back with it.
			if (Object.keys(entry.picks).length) {
				await setSetting(SETTINGS.conflictPicks, { ...foundry.utils.deepClone(getSetting(SETTINGS.conflictPicks) ?? {}), ...entry.picks });
			}
			for (const each of restored) holdAuto(each);
			const shown = restored.find((each) => each.id === conflict.id) ?? restored[0];
			await postConflictCard(shown, {
				title: t("spycraft.conflict.undo.title"),
				lines: [{ text: t("spycraft.conflict.undo.done", { step: t(`spycraft.conflict.undo.steps.${entry.action}`), round: entry.round }) }]
			});
			return null;
		}
	}
});
