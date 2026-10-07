import { advantageEntry, durationLabel } from "../actions/conflict.js";
import { signed, skillLabel, t } from "../i18n.js";
import { describeTerm, strategyCardData } from "../rules/conflict-view.js";
import { SYSTEM_ID } from "../system-id.js";
import { packEntries } from "./pack-entries.js";

/** How each requirement's verdict is drawn. */
const STATUS_ICONS = Object.freeze({
	met: "fa-solid fa-check",
	unmet: "fa-solid fa-xmark",
	unknown: "fa-solid fa-circle-question",
	neutral: ""
});

/**
 * A Strategy card in words, for templates/apps/conflict/strategy-card.hbs:
 * the Dramatic Conflicts window's hands and face-off, and the Strategy
 * item's sheet.
 * @param {object} row A STRATEGIES row.
 * @param {object} [options]
 * @param {{term: object, met: boolean|null}[]} [options.terms] The side's verdict on each requirement (checkStrategy).
 * @param {boolean|null} [options.met] The side's verdict on the card.
 * @param {boolean} [options.picked] This side's pick this round.
 * @param {string} [options.pickSide] Make the card a pick button for this side.
 * @param {boolean} [options.compact] Advantages by name, their text as tooltips.
 * @param {string} [options.uuid] The compendium entry to open from the card.
 * @returns {object}
 */
export function strategyCardContext(row, { terms, met, picked, pickSide = "", compact = false, uuid = "" } = {}) {
	const card = strategyCardData(row, { terms, met, picked });
	return {
		key: card.key,
		name: t(`spycraft.conflict.strategies.${card.key}`),
		side: card.side,
		sideLabel: t(`spycraft.strategy.sides.${card.side}`),
		conflictLabel: t(`spycraft.conflict.types.${card.conflict}`),
		modifier: signed(card.modifier),
		check: card.skill ? t("spycraft.strategy.check", { check: skillLabel(...card.skill) }) : "",
		time: card.time ? t("spycraft.strategy.roundLength", { time: durationLabel(card.time) }) : "",
		publicity: card.publicity ? t("spycraft.strategy.publicity", { change: signed(card.publicity) }) : "",
		requires: card.requires.map(({ term, status }) => ({ text: describeTerm(term, t), status, icon: STATUS_ICONS[status] })),
		reason: card.reason ? t("spycraft.strategy.needs", { requires: describeTerm(card.reason, t) }) : "",
		advantages: card.advantages === "any" ? [] : card.advantages.map((key) => advantageEntry(card.conflict, key, 1)),
		anyText: card.advantages === "any" ? t("spycraft.conflict.anyAdvantage") : "",
		blocked: card.blocked,
		unknown: card.unknown,
		picked: card.picked,
		page: t("spycraft.strategy.page", { page: card.page }),
		pickSide,
		compact,
		uuid
	};
}

/**
 * The compendium entry for each Strategy, so a card can open its sheet and
 * the book's text. Empty when the pack is missing.
 * @returns {Promise<Map<string, string>>} "conflict.key" to UUID.
 */
export async function strategyUuids() {
	try {
		const entries = await packEntries("strategies", ["system.conflict", "system.key"], ["strategy"]);
		return new Map(entries.map((entry) => [`${entry.system.conflict}.${entry.system.key}`, entry.uuid]));
	} catch (error) {
		console.warn(`${SYSTEM_ID} | Couldn't index the Strategy cards.`, error);
		return new Map();
	}
}
