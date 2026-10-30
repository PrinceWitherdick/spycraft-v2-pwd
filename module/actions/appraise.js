import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { appraiseDice, appraiseEstimate } from "../rules/appraise.js";
import { askNumber, registerCheckSituation } from "./check.js";
import { registerResult } from "./check-results.js";
import { shownName } from "./scene.js";

/**
 * Appraise's estimate (Analysis/Appraise, p112). The check is secret, so its Apply is the GC's: they give the actual
 * value, and the card tells the appraiser what they believe it's worth, by Table 2.14's obscurity picked for the DC.
 */

/** Every Appraise card gets the GC's Apply. */
const appraiseSituation = async () => ({ state: { apply: { kind: "appraise", by: "gm" } } });

/**
 * The GC's prompt: the actual value.
 * @returns {Promise<{value: number}|null>}
 */
async function askAppraise() {
	const value = await askNumber({ title: t("spycraft.appraise.title"), label: t("spycraft.appraise.value"), hint: t("spycraft.appraise.hint"), min: 0 });
	return value == null ? null : { value };
}

/**
 * Roll the estimate and tell the appraiser (p112).
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 * @param {{value: number}} answers
 */
async function applyAppraise(_message, state, tier, { value }) {
	const actor = fromUuidSync(state.actor);
	const obscurity = (state.dcTable?.picks ?? []).find((pick) => pick.group === "obscurity")?.row ?? "common";
	const dice = appraiseDice(tier, obscurity);
	const roll = async (formula) => (formula ? (await new Roll(formula).evaluate()).total : undefined);
	const rolled = { off: await roll(dice.off), percent: await roll(dice.percent), times: await roll(dice.times), up: Math.random() < 0.5 };
	const estimate = appraiseEstimate({ tier, value, rolled });
	await postNote(actor, t("spycraft.appraise.estimate", { name: actor ? shownName(actor) : "", estimate: estimate.toLocaleString(game.i18n.lang) }));
}

/** Hook up the situation and the Apply. */
export function registerAppraise() {
	registerCheckSituation("analysis.appraise", appraiseSituation, { everyRoll: true });
	registerResult("appraise", { label: "spycraft.appraise.apply", ask: askAppraise, run: applyAppraise });
}
