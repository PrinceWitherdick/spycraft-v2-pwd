import { advantageEntry, durationLabel, sideModifiers, sideStrategies } from "../actions/conflict.js";
import { signed, skillLabel, t } from "../i18n.js";
import { bookText } from "../importer/book-text.js";
import { STRATEGIES } from "../rules/conflict-strategies.js";
import { cantTellHint, describeTerm, strategyCardData } from "../rules/conflict-view.js";
import { cardParagraphs, cardWords } from "../rules/strategy-cards.js";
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
 * @param {{term: object, met: boolean|null, missing?: object[]}[]} [options.terms] The side's verdict on each requirement (checkStrategy).
 * @param {boolean|null} [options.met] The side's verdict on the card.
 * @param {boolean} [options.picked] This side's pick this round.
 * @param {string} [options.pickSide] Make the card a pick button for this side.
 * @param {string} [options.uuid] The compendium entry to open from the card.
 * @param {Map<string, object>} [options.texts] The cards' words from the GC's import (strategyTexts). Without a card's, it has ours.
 * @returns {object}
 */
export function strategyCardContext(row, { terms, met, picked, pickSide = "", uuid = "", texts } = {}) {
	const card = strategyCardData(row, { terms, met, picked });
	const words = texts?.get(`${row.conflict}.${row.key}`);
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
		requires: card.requires.map(({ term, status, missing }) => ({
			text: describeTerm(term, t),
			status,
			icon: STATUS_ICONS[status],
			hint: cantTellHint(missing, card.unknown, t)
		})),
		reason: card.reason ? t("spycraft.strategy.needs", { requires: describeTerm(card.reason, t) }) : "",
		special: words?.special ?? "",
		flavor: words?.flavor ?? "",
		// The book's words from the import, else ours. The first paragraph follows the Advantage's name on its line.
		advantages: card.advantages === "any" ? [] : card.advantages.map((key) => {
			const entry = advantageEntry(card.conflict, key, 1);
			const [first, ...more] = cardParagraphs(words?.advantages[key] ?? "");
			return first ? { name: entry.name, lead: "", rest: first.text, more } : { ...entry, more: [] };
		}),
		anyText: card.advantages === "any" ? words?.ability || t("spycraft.conflict.anyAdvantage") : "",
		// What the card prints under an Advantage the Strategy doesn't offer (Fluster's), after its own.
		others: cardParagraphs(words?.others ?? ""),
		blocked: card.blocked,
		unknown: card.unknown,
		picked: card.picked,
		page: t("spycraft.strategy.page", { page: card.page }),
		pickSide,
		uuid
	};
}

/**
 * The Strategies a side may pick this round as cards, each with its whole modifier for this round (M160 item 6): the
 * Strategy's and the side's situation, as `sideModifiers` would read them with that card picked.
 * @param {object} conflict
 * @param {string} key
 * @returns {{strategy: object, met: boolean|null, terms: object[], total: number, rows: object[], blocked: boolean}[]}
 */
export function handOptions(conflict, key) {
	return sideStrategies(conflict, key).map(({ strategy, met, terms }) => {
		const picked = { ...conflict, strategies: { ...conflict.strategies, [key]: strategy.key } };
		const { modifier, rows } = sideModifiers(picked, key);
		return { strategy, met, terms, total: modifier, rows, blocked: met === false };
	});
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

/** The words read from each loaded import, so a render doesn't read the cards again. */
const readTexts = new WeakMap();

/**
 * Every Strategy card's own words, from the GC's import of the rulebook (module/importer/). Nothing of them is part of
 * the system (docs/LEGAL.md). Empty without an import.
 * @returns {Promise<Map<string, import("../rules/strategy-cards.js").CardWords>>} By "conflict.key".
 */
export async function strategyTexts() {
	const entries = await bookText();
	if (!entries.size) return new Map();
	if (!readTexts.has(entries)) {
		const uuids = await strategyUuids();
		readTexts.set(entries, cardWords(STRATEGIES.flatMap(({ conflict, key, advantages }) => {
			const text = entries.get(`strategies.${uuids.get(`${conflict}.${key}`)?.split(".").at(-1)}`)?.text;
			return text ? [{ conflict, key, advantages, text }] : [];
		})));
	}
	return readTexts.get(entries);
}
