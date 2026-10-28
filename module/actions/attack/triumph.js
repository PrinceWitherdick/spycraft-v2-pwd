import { commitCheckChange } from "../../chat/check-card.js";
import { t, warn } from "../../i18n.js";
import { SYSTEM_ID } from "../../system-id.js";
import { chooseMany } from "../check.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { hasCondition } from "../conditions.js";
import { applyDamage, targetKind } from "../damage.js";
import { rollMorale } from "../morale.js";
import { actorToken } from "../scene.js";
import { opposing } from "./situation.js";

/** A Triumph's witnesses (p333). */

/** A Triumph's stress: 2d10 to each standard witness, 1d10 to each special one once a session (p333). */
const TRIUMPH_STRESS = Object.freeze({ standard: "2d10", special: "1d10" });

/** Actor flag: the session a special character last took a Triumph's stress in. */
const TRIUMPH_FLAG = "triumphSession";

/** Conditions that keep a character from seeing a Triumph. */
const UNSEEING = Object.freeze(["dead", "unconscious", "blinded"]);

/**
 * A Triumph shakes the opponents who see it (p333): each standard one suffers
 * 2d10 stress, each special one 1d10 once a session, and each makes a
 * Resolve/Morale check. The GM picks who saw it, from the attacker's
 * opponents on the scene who could: not the dead, unconscious (sleeping and
 * dying among them) or blinded. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 */
export async function triumphWitnesses(message, state) {
	if (!game.user.isGM) return;
	const attacker = fromUuidSync(state.actor);
	const from = actorToken(attacker)?.object;
	const candidates = canvas.ready && from
		? canvas.tokens.placeables.filter((token) => token.actor && opposing(from, token) && targetKind(token.actor)
			&& !UNSEEING.some((id) => hasCondition(token.actor, id)))
		: [];
	if (!candidates.length) return warn("spycraft.attack.noWitnesses");
	const picked = await chooseMany({
		title: t("spycraft.attack.triumphTitle"),
		icon: "fa-solid fa-trophy",
		hint: t("spycraft.attack.triumphHint"),
		entries: candidates.map((token) => ({ id: token.id, label: token.name, checked: true })),
		ok: t("spycraft.attack.triumphApply")
	});
	if (!picked) return;
	const session = getSetting(SETTINGS.session) ?? 1;
	for (const token of candidates.filter((entry) => picked.has(entry.id))) {
		const witness = token.actor;
		const special = targetKind(witness) === "special";
		if (!special || witness.getFlag(SYSTEM_ID, TRIUMPH_FLAG) !== session) {
			const roll = await new Roll(special ? TRIUMPH_STRESS.special : TRIUMPH_STRESS.standard).evaluate();
			if (special) await witness.setFlag(SYSTEM_ID, TRIUMPH_FLAG, session);
			await applyDamage(witness, { amounts: [roll.total], types: ["stress"], reason: t("spycraft.attack.triumphStress"), source: `${message.id}-triumph` });
		}
		// A Triumph is one of Table 2.38's trigger events (p150); a construct never makes Resolve/Morale checks (p449).
		await rollMorale(witness, { trigger: "triumph", reason: t("spycraft.attack.triumphMorale", { name: attacker?.name ?? "" }) });
	}
	await commitCheckChange(message, { type: "triumphWitnesses" });
}
