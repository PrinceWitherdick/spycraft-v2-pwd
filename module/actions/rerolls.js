import { showDice } from "../chat/cards.js";
import { recordCheckChange, registerCardAction, registerCardFields, registerCardNotes, rolledFromDialog } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { rerollsLeft } from "../rules/check-card.js";
import { rerollOffers } from "../rules/feat-rules.js";
import { refundRollerDice, spendRollerDice } from "./action-dice.js";
import { chooseOption } from "./check.js";
import { actorRules, spendFor, usesLeftFor } from "./feat-rules.js";

/**
 * Re-rolls a check's card offers (M68): Perfect Skill Mastery's 3 failures a session with its skills (p202), and
 * Meticulous' key skill check once a scene for 1 action die, even an error (p87). A new card takes the offers as a
 * field (registerCardFields, rerollField); taking one spends its use and dice then, and the card takes a new d20
 * in place of the old (module/rules/check-card.js, the "reroll" change).
 */

/**
 * The card's re-rolls (module/rules/feat-rules.js rerollOffers), if any. Only a check rolled from its dialog offers them:
 * the quick checks a contest rolls for its sides (rollQuickCheck) are settled by the contest's card.
 * @param {Actor} _actor
 * @param {object} _state
 * @param {import("../chat/check-card.js").CardFieldContext} context The roll's: its rules, rule context, boxes ticked
 *   and uses left, a Complex Task's among them (Long Con, p70).
 * @returns {{rerolls?: object[]}}
 */
function rerollField(_actor, _state, context) {
	if (!rolledFromDialog(context)) return {};
	const rerolls = rerollOffers(context.rules ?? [], { ...context.ruleContext, roll: "skill" }, { ticked: context.ticked, usesLeft: context.usesLeft });
	return rerolls.length ? { rerolls } : {};
}

/**
 * Re-roll a card's check, asking which re-roll when there's more than one.
 * @param {ChatMessage} message
 * @param {object} state The card's state.
 * @returns {Promise<boolean>}
 */
async function reroll(message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return false;
	const offers = usableRerolls(state, actor);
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
	const roll = await new Roll("1d20").evaluate();
	if (await spendFor(actor, rule, async () => {
		await showDice(roll, message);
		return recordCheckChange(message, { type: "reroll", ref: entry.ref, natural: roll.total });
	})) return true;
	if (entry.dice) await refundRollerDice(actor, entry.dice);
	return false;
}

/**
 * The card's re-rolls whose rule still has a use left: an older card keeps offering one spent since (F-185).
 * @param {object} state
 * @param {Actor|null} actor
 * @returns {object[]}
 */
function usableRerolls(state, actor) {
	const offers = rerollsLeft(state);
	if (!actor || !offers.length) return offers;
	const rules = actorRules(actor);
	const left = usesLeftFor(actor);
	return offers.filter((offer) => {
		const rule = rules.find((candidate) => candidate.ref === offer.ref);
		return rule && left(rule) > 0;
	});
}

/**
 * @param {{name: string, dice: number}} offer
 * @returns {string}
 */
const offerLabel = (offer) => (offer.dice ? t("spycraft.reroll.withDice", { name: offer.name, dice: offer.dice }) : offer.name);

/** Called during init. */
export function registerRerolls() {
	// The re-rolls the roller's rules allow a check, taken from its card (Perfect Skill Mastery, Meticulous, p87, p202).
	registerCardFields(rerollField);
	registerCardAction("reroll", {
		icon: "fa-solid fa-rotate",
		label: (state, actor) => {
			const offers = actor ? usableRerolls(state, actor) : rerollsLeft(state);
			return offers.length === 1 ? t("spycraft.reroll.button", { name: offerLabel(offers[0]) }) : t("spycraft.reroll.buttonAny");
		},
		// Only while one has a use left (F-185).
		shown: (state, actor) => usableRerolls(state, actor).length > 0,
		run: reroll
	});
	// The roll a re-roll replaced, under the result.
	registerCardNotes((state) => (state.rerolled
		? [t("spycraft.reroll.done", { name: state.rerolled.name, natural: state.rerolled.natural })] : []));
}
