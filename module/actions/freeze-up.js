import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState, recordCheckChange, registerCardControls } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { FREEZE_UP, freezeUpOn, steadiedCount } from "../rules/athletics.js";
import { cardOutcome } from "../rules/check-card.js";
import { opposedSides } from "../rules/combat.js";
import { askOrRun } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { tokensAdjacent } from "./grapple.js";
import { combatantOf } from "./initiative.js";
import { actorToken, shownName } from "./scene.js";

/**
 * Freezing up (p108, p116, p120; M114). On a critical failure of Balance, Climb or Swim, the GC may spend 2 action
 * dice to freeze the character in place of what the failure does: the card's Apply is used up, and the character takes
 * the frozen status (module/rules/conditions.js), so they neither move nor attack. A card says how it ends:
 * - Steady them: someone beside them, not their enemy, comes to help. Both make for safety, up to the helper's Speed
 *   (moved by hand), and both Initiative Counts drop to the lower of the two.
 * - Concentration: the frozen character's own Resolve/Concentration check (DC 10 to start, the GC's to raise for damage
 *   taken, p149); its success thaws them.
 *
 * Flags: a check card's `frozenUp` once the GC has frozen its roller; the freeze card's `frozen` ({actor, safety});
 * a Concentration card's state `unfreeze` ({actor}), and `unfrozen` on it once settled.
 */

const FROZEN_UP_FLAG = "frozenUp";
const CARD_FLAG = "frozen";
const SETTLED_FLAG = "unfrozen";

/** GM query: steady a frozen character for a player whose character is beside them. */
const QUERY = `${SYSTEM_ID}.steadyFrozen`;

/**
 * The GC's button on a Balance, Climb or Swim card's critical failure.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function freezeControls(message, state) {
	if (!game.user.isGM || !state?.skill || message.getFlag(SYSTEM_ID, FROZEN_UP_FLAG)) return [];
	const safety = freezeUpOn(state.skill, state.check, cardOutcome(state));
	if (!safety || state.apply?.applied) return [];
	const actor = fromUuidSync(state.actor);
	if (!actor || actor.statuses?.has("frozen")) return [];
	return [{
		action: "freezeUp", icon: "fa-solid fa-snowflake", label: t("spycraft.freezeUp.button", { dice: FREEZE_UP.dice }),
		run: () => freezeUp(message, state, actor, safety)
	}];
}

/**
 * Freeze the character for the GC's 2 action dice, in place of the failure's own result.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {Actor} actor
 * @param {"ledge"|"shore"} safety
 */
async function freezeUp(message, state, actor, safety) {
	const { spendGcDice } = await import("./action-dice.js");
	if (!(await spendGcDice(FREEZE_UP.dice))) return;
	await message.setFlag(SYSTEM_ID, FROZEN_UP_FLAG, true);
	// The fall, sinking or drowning the card would have applied doesn't happen.
	if (state.apply && !state.apply.applied) await recordCheckChange(message, { type: "applyResult" });
	await addStatus(actor, "frozen");
	await postNote(actor, t(`spycraft.freezeUp.frozen.${safety}`, { name: shownName(actor), dice: FREEZE_UP.dice }), {
		flags: { [CARD_FLAG]: { actor: actor.uuid, safety } }
	});
}

/**
 * The tokens beside a frozen character's that may steady them for this user: their own (all, for the GC), not the
 * frozen character's enemies.
 * @param {Actor} frozen
 * @returns {TokenDocument[]}
 */
function helpersFor(frozen) {
	const own = actorToken(frozen);
	if (!own) return [];
	return own.parent.tokens.filter((token) => token !== own && token.actor && token.actor !== frozen && !token.hidden
		&& (game.user.isGM || token.actor.isOwner) && !opposedSides(token.disposition, own.disposition) && tokensAdjacent(own, token));
}

/**
 * Steady a frozen character (p108): the status goes, and both counts drop to the lower of the two. The GM's client.
 * @param {{frozen: string, helper: string, safety: string}} data UUIDs.
 * @returns {Promise<boolean>}
 */
async function steady({ frozen, helper, safety }) {
	const actor = fromUuidSync(frozen);
	const ally = fromUuidSync(helper);
	if (!actor?.statuses?.has("frozen") || !ally) return false;
	await removeStatuses(actor, ["frozen"]);
	const lines = [t(`spycraft.freezeUp.steadied.${safety === "shore" ? "shore" : "ledge"}`, {
		name: shownName(actor), helper: shownName(ally), feet: ally.system.speed ?? 30
	})];
	const theirs = combatantOf(actor);
	const mine = combatantOf(ally);
	const count = theirs && mine && theirs.combat === mine.combat ? steadiedCount(theirs.initiative, mine.initiative) : null;
	if (count !== null) {
		const combat = theirs.combat;
		const updates = [theirs, mine].filter((entry) => entry.initiative !== count).map((entry) => ({ _id: entry.id, initiative: count }));
		const save = () => combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false });
		if (updates.length) await (combat.keepTurn ? combat.keepTurn(save) : save());
		lines.push(t("spycraft.freezeUp.counts", { count }));
	}
	await postNote(actor, lines.join(" "));
	return true;
}

/**
 * The freeze card's buttons: Steady them for a character beside the frozen one, and Concentration for the frozen
 * character's owners.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, CARD_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor?.statuses?.has("frozen")) return;
	const controls = [];
	if (game.user.isGM || helpersFor(actor).length) controls.push({ action: "steady", icon: "fa-solid fa-hands-holding", label: t("spycraft.freezeUp.steady") });
	if (actor.isOwner) controls.push({ action: "concentrate", icon: "fa-solid fa-brain", label: t("spycraft.freezeUp.concentrate") });
	if (!controls.length) return;
	appendControls(html, controls, "freezeAction", async (button) => {
		if (button.dataset.freezeAction === "concentrate") {
			const { rollSkillCheck } = await import("./check.js");
			return rollSkillCheck(actor, "resolve", { check: "concentration", dc: FREEZE_UP.concentrationDc, fresh: true, cardExtra: { unfreeze: { actor: actor.uuid } } });
		}
		const helpers = helpersFor(actor);
		if (!helpers.length) return warn("spycraft.freezeUp.noHelper", { name: shownName(actor) });
		let helper = helpers[0];
		if (helpers.length > 1) {
			const { chooseOption } = await import("./check.js");
			const id = await chooseOption({
				title: t("spycraft.freezeUp.steady"), label: t("spycraft.freezeUp.helper"),
				options: helpers.map((token) => ({ value: token.id, label: token.name }))
			});
			helper = helpers.find((token) => token.id === id);
			if (!helper) return;
		}
		const done = await askOrRun(QUERY, steady, { frozen: actor.uuid, helper: helper.actor.uuid, safety: state.safety });
		if (!done) warn("spycraft.check.changeRefused");
	});
}

/**
 * A Concentration check made to thaw: its success ends the freeze. The active GC, once the outcome is a success (a
 * boost may make it one later).
 * @param {ChatMessage} message
 */
async function settleConcentration(message) {
	if (!game.user.isActiveGM || message.getFlag(SYSTEM_ID, SETTLED_FLAG)) return;
	const state = cardState(message);
	if (!state?.unfreeze || cardOutcome(state).success !== true) return;
	await message.setFlag(SYSTEM_ID, SETTLED_FLAG, true);
	const actor = fromUuidSync(state.unfreeze.actor);
	if (!actor?.statuses?.has("frozen")) return;
	await removeStatuses(actor, ["frozen"]);
	await postNote(actor, t("spycraft.freezeUp.thawed", { name: shownName(actor) }));
}

/** Called during init. */
export function registerFreezeUp() {
	CONFIG.queries[QUERY] = steady;
	registerCardControls(freezeControls);
	Hooks.on("renderChatMessageHTML", activateCard);
	Hooks.on("createChatMessage", (message) => settleConcentration(message).catch((error) => console.error(error)));
	Hooks.on("updateChatMessage", (message) => settleConcentration(message).catch((error) => console.error(error)));
}
