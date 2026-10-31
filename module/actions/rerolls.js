import { showDice } from "../chat/cards.js";
import { recordCheckChange, registerCardAction, registerCardNotes } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { rerollsLeft } from "../rules/check-card.js";
import { refundRollerDice, spendRollerDice } from "./action-dice.js";
import { chooseOption } from "./check.js";
import { actorRules, refundRuleUses, spendRuleUses, usesLeftFor } from "./feat-rules.js";

/**
 * Re-rolls a check's card offers (M68): Perfect Skill Mastery's 3 failures a session with its skills (p202), and
 * Meticulous' key skill check once a scene for 1 action die, even an error (p87). The roll puts the offers on the
 * card (module/actions/check.js rerollField); taking one spends its use and dice then, and the card takes a new d20
 * in place of the old (module/rules/check-card.js, the "reroll" change).
 */

/**
 * Re-roll a card's check, asking which re-roll when there's more than one.
 * @param {ChatMessage} message
 * @param {object} state The card's state.
 * @returns {Promise<boolean>}
 */
async function reroll(message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return false;
	const offers = rerollsLeft(state);
	if (!offers.length) {
		warn("spycraft.reroll.none");
		return false;
	}
	let entry = offers[0];
	if (offers.length > 1) {
		const picked = await chooseOption({
			title: t("spycraft.reroll.title"),
			label: t("spycraft.reroll.which"),
			options: offers.map((offer) => ({ value: offer.ref, label: offerLabel(offer) }))
		});
		entry = offers.find((offer) => offer.ref === picked);
		if (!entry) return false;
	}
	const rule = actorRules(actor).find((candidate) => candidate.ref === entry.ref);
	if (!rule || usesLeftFor(actor)(rule) <= 0) {
		warn("spycraft.featRules.noUses", { name: entry.name });
		return false;
	}
	// The die first, which may be refused; then the use. Either comes back if the card won't take the re-roll.
	if (entry.dice && (await spendRollerDice(actor, entry.dice)) === false) return false;
	const spent = await spendRuleUses(actor, [rule]);
	const roll = await new Roll("1d20").evaluate();
	await showDice(roll, message);
	if (await recordCheckChange(message, { type: "reroll", ref: entry.ref, natural: roll.total })) return true;
	await refundRuleUses(actor, spent);
	if (entry.dice) await refundRollerDice(actor, entry.dice);
	warn("spycraft.check.changeRefused");
	return false;
}

/**
 * @param {{name: string, dice: number}} offer
 * @returns {string}
 */
const offerLabel = (offer) => (offer.dice ? t("spycraft.reroll.withDice", { name: offer.name, dice: offer.dice }) : offer.name);

/** Called during init. */
export function registerRerolls() {
	registerCardAction("reroll", {
		icon: "fa-solid fa-rotate",
		label: (state) => {
			const offers = rerollsLeft(state);
			return offers.length === 1 ? t("spycraft.reroll.button", { name: offerLabel(offers[0]) }) : t("spycraft.reroll.buttonAny");
		},
		run: reroll
	});
	// The roll a re-roll replaced, under the result.
	registerCardNotes((state) => (state.rerolled
		? [t("spycraft.reroll.done", { name: state.rerolled.name, natural: state.rerolled.natural })] : []));
}
