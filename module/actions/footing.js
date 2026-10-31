import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { onDamaged } from "./damage.js";
import { shownName } from "./scene.js";

/**
 * Footing (p108, p115, p120): the balancing, climbing and swimming statuses (rules/conditions.js) give attackers +2
 * and take the Dex bonus to Defense under 5 ranks. Damage taken while one holds calls for its check again at DC +5,
 * which this card offers its owner.
 *
 * Flags: a note's `footing` ({actor, skill, check, dc}): `dc` is the last such check's DC this scene plus 5, or null
 * when there's none to go by.
 */

const FLAG = "footing";

/**
 * Damage after DR while off-balance, climbing or swimming: a card for the check again (p108, p115, p120).
 * @param {Actor} actor
 * @param {{vitality: number, wounds: number}} lost
 */
async function onHurt(actor, lost) {
	if (!(lost.vitality + lost.wounds > 0)) return;
	const { sceneCards } = await import("./check-fields.js");
	for (const entry of actor.system.conditionEffects?.loseDexUnder ?? []) {
		// Spider Supremacy climbs on through damage (p198).
		if (entry.check === "climb" && actor.system.featEffects?.climbSteady) continue;
		const check = t(`spycraft.checks.${entry.check}`);
		// The check again is 5 harder than the character's last one this scene; with none on record, the GC sets it.
		const last = sceneCards(actor, (state) => state.skill === entry.skill && state.check === entry.check).at(-1);
		const dc = Number.isFinite(last?.dc) ? last.dc + 5 : null;
		await postNote(actor, t("spycraft.footing.hurt", { name: shownName(actor), check }), {
			flags: { [FLAG]: { actor: actor.uuid, skill: entry.skill, check: entry.check, dc } }
		});
	}
}

/**
 * The card's button, for the character's owners.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor?.isOwner) return;
	appendControls(html, [{ action: "roll", icon: "fa-solid fa-person-falling", label: t(`spycraft.checks.${state.check}`) }],
		"footingAction", async () => {
			const { rollSkillCheck } = await import("./check.js");
			return rollSkillCheck(actor, state.skill, { check: state.check, ...(Number.isFinite(state.dc) ? { dc: state.dc } : {}), fresh: true });
		});
}

/** Hear about damage, and add the card's button. */
export function registerFooting() {
	onDamaged(onHurt);
	Hooks.on("renderChatMessageHTML", activateCard);
}
