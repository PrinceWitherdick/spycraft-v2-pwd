import { cardState, registerCardFields, registerCardNotes } from "../chat/check-card.js";
import { checkTitle, money, signed, t } from "../i18n.js";
import { INVESTMENT_SIZE_MULTIPLIERS, failedAttempts, projectInvestment, waitedSeconds } from "../rules/check-fields.js";
import { falseStartDue, falseStartPoint } from "../rules/workshop.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { findCheck } from "../rules/checks-table.js";
import { missionEpoch, sceneEpoch, tierOf } from "./check-results.js";

/**
 * A Project Investment's time as a card writes it, "1d4 days".
 * @param {{formula: string, unit: string}} time
 * @returns {string}
 */
export const investmentTimeText = (time) => `${time.formula} ${t(`spycraft.investment.units.${time.unit}`)}`;

/**
 * What the skill checks table's retry, Bribe, Cross-Check and Project
 * Investment fields do in play (module/rules/check-fields.js, p103–104).
 * Every check card records the number of the scene it was rolled in
 * (`sceneCount`, module/chat/check-card.js postCheckCard); the roll dialog
 * reads this scene's cards back to count the failed tries at a check.
 */

/**
 * A character's check cards this scene or mission, or anyone's, oldest first.
 * @param {Actor|null} actor Null for every character's.
 * @param {(state: object) => boolean} matches Which of their cards to keep.
 * @param {"sceneCount"|"missionCount"} field
 * @param {string} epoch
 * @returns {object[]} Their states.
 */
function cardsSince(actor, matches, field, epoch) {
	const messages = game.messages.contents;
	const cards = [];
	// Walking back from the newest card, the period began where a card from another one shows, or one older than
	// the count, so the walk never runs on through the whole log.
	for (let index = messages.length - 1; index >= 0; index--) {
		const state = cardState(messages[index]);
		if (!state) continue;
		if (state[field] !== epoch) break;
		if ((!actor || state.actor === actor.uuid) && state.check && matches(state)) cards.push(state);
	}
	return cards.reverse();
}

/**
 * A character's check cards this scene, or anyone's, oldest first.
 * @param {Actor|null} actor Null for every character's.
 * @param {(state: object) => boolean} matches Which of their cards to keep.
 * @returns {object[]} Their states.
 */
export const sceneCards = (actor, matches) => cardsSince(actor, matches, "sceneCount", sceneEpoch());

/**
 * A character's check cards this mission, oldest first, as sceneCards.
 * @param {Actor|null} actor
 * @param {(state: object) => boolean} matches
 * @returns {object[]}
 */
export const missionCards = (actor, matches) => cardsSince(actor, matches, "missionCount", missionEpoch());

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

/** Whether a card's check grows its error range for the whole mission, not the scene (M137: p134–147). */
const missionLong = (state) => findCheck(state.skill, state.check)?.retryPeriod === "mission";

/**
 * A character's settled cards for one skill this scene, and earlier this mission for a check whose retries reset only
 * at the start of each mission (Influence, Detect Search, Mediation and the rest, p134–147).
 */
const skillCards = (actor, skill) => {
	const scene = sceneEpoch();
	return missionCards(actor, (state) => state.skill === skill && (state.sceneCount === scene || missionLong(state)));
};

/**
 * The failed tries at a check against the same target since the last success, this scene (this mission for a check
 * whose error range resets each mission).
 * @param {Actor} actor
 * @param {string} skill
 * @param {string} check
 * @param {string} target The target's UUID, or "" for none.
 * @returns {{failures: number, criticalFailure: boolean}}
 */
export function attemptsAt(actor, skill, check, target) {
	// One made in place of another check (a bluff at a gambling table) is a try at that one instead.
	return failedAttempts(skillCards(actor, skill)
		.filter((state) => !state.standIn && state.check === check && (state.target?.uuid ?? "") === target)
		.map(tierOf));
}

/**
 * The character's last failed check with a skill this scene (or mission, as attemptsAt), for the roll dialog's retry
 * box. A check made for something new each time (Table 2.9's `newEachTime`, such as a round of Gambling, or a bluff
 * made in place of one) is never retried. With it, the world time it was rolled at and the seconds it took, which a
 * retry waits out (p104; M141).
 * @param {Actor} actor
 * @param {string} skill
 * @returns {{check: string, target: string, tier: string, at: number|null, seconds: number, task: boolean}|null}
 */
export function lastFailure(actor, skill) {
	const last = skillCards(actor, skill).map((state) => ({ state, tier: tierOf(state) })).filter(({ tier }) => tier).at(-1);
	if (!last || succeeded(last.tier)) return null;
	const [rowSkill, rowCheck] = (last.state.standIn ?? `${skill}.${last.state.check}`).split(".");
	if (findCheck(rowSkill, rowCheck)?.retryRules?.includes("newEachTime")) return null;
	return {
		check: last.state.check, target: last.state.target?.uuid ?? "", tier: last.tier,
		at: Number.isFinite(last.state.rolledAt) ? last.state.rolledAt : null,
		// Stopped mid-way under False Start, only the work to the restart point (p202).
		seconds: waitedSeconds(last.state.time, falseStartDue(last.state, cardOutcome(last.state)) ? falseStartPoint(last.state.time) : null),
		task: Boolean(last.state.complexTask)
	};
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
		// Persistent's retry, free of the Retry entry's penalties (p22).
		if (state.retry.free) parts.push(t("spycraft.check.retry.free"));
		if (state.retry.special) parts.push(t("spycraft.check.retry.special", { page: state.retry.page }));
		lines.push(parts.join(" · "));
	}
	if (state.crossCheck) lines.push(t("spycraft.check.crossCheckLine"));
	// A check aimed at a henchman or mastermind (p449–450): its threat range and activation price as rolled.
	if (state.villain) {
		lines.push(t("spycraft.check.villainLine", {
			rank: t(`spycraft.npc.villains.${state.villain.rank}`), cut: state.villain.cut, cost: state.villain.extraCost
		}));
	}
	const project = state.investment;
	if (project) {
		const multiplier = INVESTMENT_SIZE_MULTIPLIERS[project.size] ?? 1;
		const base = project.base ?? (state.dc == null ? null : Math.floor(state.dc / multiplier));
		// A build's task sets its own time and money (module/actions/building.js); otherwise Table 2.8 does.
		const priced = project.time ? { time: project.time, cost: project.cost ?? 0 } : projectInvestment({ dc: base, level: project.level, size: project.size });
		// A time read at a Complexity of its own: a Disable or Sabotage check's item, which sets no DC, and Breakdown's
		// 10 lower (p78, p128–130, p141–143; M84). The money stays the DC's.
		const timed = project.time || project.timeBase == null ? priced : projectInvestment({ dc: project.timeBase, level: project.level, size: project.size });
		const cost = timed ? { time: timed.time, cost: priced?.cost ?? 0 } : null;
		if (cost) {
			const time = investmentTimeText(cost.time);
			const free = project.free || !cost.cost;
			lines.push(t(`spycraft.investment.${free ? "free" : "line"}${project.complex ? "PerChallenge" : ""}`, { time, cost: money(cost.cost) }));
		} else if (project.level === "special") lines.push(t("spycraft.investment.special"));
		else lines.push(t("spycraft.investment.noDc"));
		// What the roller paid from cash on hand as the check was made (p103–104; M140).
		if (project.paid) lines.push(t("spycraft.investment.paid", { cost: money(project.paid) }));
	}
	return lines;
}

/** Called during init. */
export function registerCheckFields() {
	registerCardNotes(fieldNotes);
	// Every skill check card keeps the world time it was rolled at, for a retry's wait (p104; M141).
	registerCardFields((actor, state) => (state.skill && !state.attack && !state.save ? { rolledAt: game.time.worldTime } : {}));
}
