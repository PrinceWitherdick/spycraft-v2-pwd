import { cardState, registerCardNotes } from "../chat/check-card.js";
import { checkTitle, money, signed, t } from "../i18n.js";
import { INVESTMENT_SIZE_MULTIPLIERS, failedAttempts, projectInvestment } from "../rules/check-fields.js";
import { succeeded } from "../rules/check-card.js";
import { sceneEpoch, tierOf } from "./check-results.js";

/**
 * What the skill checks table's retry, Bribe, Cross-Check and Project
 * Investment fields do in play (module/rules/check-fields.js, p103–104).
 * Every check card records the number of the scene it was rolled in
 * (`sceneCount`, module/chat/check-card.js postCheckCard); the roll dialog
 * reads this scene's cards back to count the failed tries at a check.
 */

/**
 * A character's settled check cards this scene, oldest first.
 * @param {Actor} actor
 * @param {(state: object) => boolean} matches Which of their cards to keep.
 * @returns {object[]} Their states.
 */
function sceneCards(actor, matches) {
	const scene = sceneEpoch();
	const messages = game.messages.contents;
	const cards = [];
	// Walking back from the newest card, the scene began where a card from another scene shows, or one older than
	// the scene count, so the walk never runs on through the whole log.
	for (let index = messages.length - 1; index >= 0; index--) {
		const state = cardState(messages[index]);
		if (!state) continue;
		if (state.sceneCount !== scene) break;
		if (state.actor === actor.uuid && state.check && matches(state)) cards.push(state);
	}
	return cards.reverse();
}

/**
 * The tiers of a character's settled checks of some kinds this scene, oldest first, such as their Stealth and Hide
 * checks together (p122, p163).
 * @param {Actor} actor
 * @param {string[]} checks "skill.check" keys.
 * @returns {string[]}
 */
export function sceneTiers(actor, checks) {
	return sceneCards(actor, (state) => checks.includes(`${state.skill}.${state.check}`)).map(tierOf).filter(Boolean);
}

/** A character's settled cards for one skill this scene. */
const skillCards = (actor, skill) => sceneCards(actor, (state) => state.skill === skill);

/**
 * The failed tries at a check against the same target since the last success, this scene.
 * @param {Actor} actor
 * @param {string} skill
 * @param {string} check
 * @param {string} target The target's UUID, or "" for none.
 * @returns {{failures: number, criticalFailure: boolean}}
 */
export function attemptsAt(actor, skill, check, target) {
	return failedAttempts(skillCards(actor, skill)
		.filter((state) => state.check === check && (state.target?.uuid ?? "") === target)
		.map(tierOf));
}

/**
 * The character's last failed check with a skill this scene, for the roll dialog's retry box.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {{check: string, target: string, tier: string}|null}
 */
export function lastFailure(actor, skill) {
	const last = skillCards(actor, skill).map((state) => ({ state, tier: tierOf(state) })).filter(({ tier }) => tier).at(-1);
	if (!last || succeeded(last.tier)) return null;
	return { check: last.state.check, target: last.state.target?.uuid ?? "", tier: last.tier };
}

/**
 * The card's lines for a retry, a Cross-Check made actively, a Bribe made in place of another check, and a
 * Project Investment's time and money.
 * @param {object} state
 * @returns {string[]}
 */
function fieldNotes(state) {
	const lines = [];
	if (state.insteadOf) lines.push(t("spycraft.check.bribeInsteadLine", { check: checkTitle(state.insteadOf.skill, state.insteadOf.check) }));
	if (state.retry) {
		const parts = [t("spycraft.check.retry.line", { count: state.retry.count })];
		if (state.retry.error) parts.push(t("spycraft.check.retry.error", { error: signed(state.retry.error) }));
		if (state.retry.approval) parts.push(t("spycraft.check.retry.approval"));
		if (state.retry.payAgain) parts.push(t("spycraft.check.retry.payAgain"));
		if (state.retry.special) parts.push(t("spycraft.check.retry.special", { page: state.retry.page }));
		lines.push(parts.join(" · "));
	}
	if (state.crossCheck) lines.push(t("spycraft.check.crossCheckLine"));
	const project = state.investment;
	if (project) {
		const multiplier = INVESTMENT_SIZE_MULTIPLIERS[project.size] ?? 1;
		const base = project.base ?? (state.dc == null ? null : Math.floor(state.dc / multiplier));
		const cost = projectInvestment({ dc: base, level: project.level, size: project.size });
		if (cost) {
			lines.push(t(project.complex ? "spycraft.investment.linePerChallenge" : "spycraft.investment.line", {
				time: `${cost.time.formula} ${t(`spycraft.investment.units.${cost.time.unit}`)}`,
				cost: money(cost.cost)
			}));
		} else if (project.level === "special") lines.push(t("spycraft.investment.special"));
		else lines.push(t("spycraft.investment.noDc"));
	}
	return lines;
}

/** Called during init. */
export function registerCheckFields() {
	registerCardNotes(fieldNotes);
}
