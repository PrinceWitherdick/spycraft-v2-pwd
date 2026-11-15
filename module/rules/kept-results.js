/**
 * Kept results (M116): a critical success with some checks lets the character keep its result for later checks of the
 * same kind, without rolling (p148, p151, p158, p160–161, p163, p170). Innuendo's own kept results are
 * module/rules/talk.js's (keptInnuendo). Pure: module/actions/kept-results.js reads the cards and posts the kept ones.
 * Page numbers are PDF pages (printed page + 2).
 */

/** A minute, in seconds of world time. */
const MINUTE = 60;

/** An hour, in seconds of world time. */
const HOUR = 3600;

/**
 * @typedef {object} KeptRule How long one check's critical success keeps its result.
 * @property {string[]} from     The "skill.check" keys whose critical success is kept.
 * @property {string[]} checks   The "skill.check" keys that take it in place of a roll.
 * @property {"all"|"target"} scope Which later checks take it: any, or only those against the same character.
 * @property {"scene"|"mission"} period How far back the cards are read.
 * @property {number} [seconds]  How long it's kept.
 * @property {{moving: number, still: number, most: number}} [perDie] Seconds kept a die spent on the critical success,
 *   moving or standing still, and the most dice that count.
 * @property {number} [miles]    The distance it's kept for, which the player confirms.
 * @property {number[]} pages
 */

/** The Resist checks, which share a kept result (p151, p161). */
export const RESIST_CHECKS = Object.freeze(["resolve.resistImpress", "resolve.resistIntimidate", "senseMotive.resistManipulate"]);

/** @type {Readonly<Record<string, KeptRule>>} */
export const KEPT_RESULTS = Object.freeze({
	// "You're a hawk": the Awareness result for the next minute; Perception's its own (p148, p158).
	awareness: { from: ["notice.awareness"], checks: ["notice.awareness"], scope: "all", period: "scene", seconds: MINUTE, pages: [148] },
	perception: { from: ["search.perception"], checks: ["search.perception"], scope: "all", period: "scene", seconds: MINUTE, pages: [158] },
	// The book doesn't hold a kept Detect Lie result to the same target (p160).
	detectLie: { from: ["senseMotive.detectLie"], checks: ["senseMotive.detectLie"], scope: "all", period: "scene", seconds: MINUTE, pages: [160] },
	// A kept Resist result counts for every Resist check that minute (p151, p161).
	resist: { from: RESIST_CHECKS, checks: RESIST_CHECKS, scope: "all", period: "scene", seconds: MINUTE, pages: [151, 161] },
	concealAction: { from: ["sleightOfHand.concealAction"], checks: ["sleightOfHand.concealAction"], scope: "all", period: "scene", seconds: MINUTE, pages: [161] },
	// A minute a die moving, an hour a die standing still, 4 dice at most (p163).
	hide: {
		from: ["sneak.hide"], checks: ["sneak.hide"], scope: "all", period: "scene",
		perDie: { moving: MINUTE, still: HOUR, most: 4 }, pages: [163]
	},
	// The next 10 miles of the trail, against the same quarry (p170).
	tracking: { from: ["survival.tracking"], checks: ["survival.tracking"], scope: "target", period: "mission", miles: 10, pages: [170] }
});

/**
 * The kept-result rule a check takes.
 * @param {string} key "skill.check".
 * @returns {string|null}
 */
export function keptRuleOf(key) {
	return Object.entries(KEPT_RESULTS).find(([, rule]) => rule.checks.includes(key))?.[0] ?? null;
}

/** Every "skill.check" a kept result comes from, whose cards note the world time they were rolled at. */
export const KEPT_SOURCES = Object.freeze([...new Set(Object.values(KEPT_RESULTS).flatMap((rule) => rule.from))]);

/**
 * @typedef {object} KeptCard An earlier check, as keptResult reads it.
 * @property {string} key       "skill.check".
 * @property {string|null} tier Its tier now; null while unsettled.
 * @property {number} result
 * @property {number} bonus
 * @property {number|null} at   The world time it was rolled at.
 * @property {string} [target]  The UUID of whom it was against, or "".
 * @property {number} [dice]    Action dice spent activating its threat.
 * @property {boolean} [moving] A Hide made moving (p163).
 * @property {boolean} [kept]   It was itself a kept result, never a source.
 * @property {string} [id]      Its message's id.
 */

/**
 * How long a critical success keeps its result, in seconds of world time; Infinity for one kept by distance.
 * @param {KeptRule} rule
 * @param {{dice?: number, moving?: boolean}} card
 * @returns {number}
 */
export function keptSeconds(rule, { dice = 0, moving = false } = {}) {
	if (rule.perDie) return Math.min(rule.perDie.most, Math.max(0, Math.trunc(Number(dice) || 0))) * (moving ? rule.perDie.moving : rule.perDie.still);
	if (rule.miles) return Infinity;
	return rule.seconds ?? 0;
}

/**
 * The result a character keeps for a check, without rolling (p148–170): the latest critical success among the rule's
 * source checks this period, in scope, while it lasts. A kept card never keeps again, and a later check rolled in its
 * place ends nothing: the period does.
 * @param {string} name A KEPT_RESULTS key.
 * @param {KeptCard[]} cards The character's earlier cards this period, oldest first.
 * @param {object} now
 * @param {number} now.at The world time.
 * @param {string} [now.target=""] The UUID of whom this check is against, or "".
 * @returns {{result: number, bonus: number, from: string, at: number, until: number, miles?: number}|null} `until` is
 *   Infinity for a result kept by distance, which the caller confirms.
 */
export function keptResult(name, cards, { at, target = "" }) {
	const rule = KEPT_RESULTS[name];
	if (!rule) return null;
	for (const card of [...cards].reverse()) {
		if (card.kept || !rule.from.includes(card.key) || card.tier !== "criticalSuccess" || !Number.isFinite(card.at)) continue;
		if (rule.scope === "target" && (card.target ?? "") !== target) continue;
		const until = card.at + keptSeconds(rule, card);
		// The latest critical success decides: one that has run out isn't revived by an older one.
		if (at < card.at || at > until) return null;
		return { result: card.result, bonus: card.bonus, from: card.id ?? "", at: card.at, until, ...(rule.miles ? { miles: rule.miles } : {}) };
	}
	return null;
}

/**
 * A kept result's outcome against a DC: the result stands as it was, with no threat, error or Triumph of its own, and
 * nothing to boost (p148–170).
 * @param {number} result
 * @param {number|null} dc
 * @returns {{raw: number, capped: false, result: number, success: boolean|null, threat: false, error: false, triumph: false}}
 */
export function keptOutcome(result, dc) {
	const value = Number(result) || 0;
	return { raw: value, capped: false, result: value, success: dc == null ? null : value >= Number(dc), threat: false, error: false, triumph: false };
}
