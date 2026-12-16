/**
 * Actions a feat or class ability makes cheaper (p174–177, p73–85): "once per
 * round, you may take a Diversion action as a free action". Each is an
 * `actionTime` effect (module/rules/feat-rules.js) whose value names the
 * actions (keys of ACTIONS in module/rules/combat.js), the time they cost
 * instead, and any action dice that costs (Wily's 1, p83). Its `uses` and
 * `when` are the rule's own. Pure: module/actions/combat-actions.js reads it
 * as an action's time is charged. Page numbers are PDF page indexes.
 */

/** Action times from cheapest to dearest (Table 5.15). */
export const TIME_ORDER = Object.freeze(["free", "half", "full", "round"]);

/**
 * Whether one action time costs less than another.
 * @param {string} time
 * @param {string} than
 * @returns {boolean}
 */
export function cheaper(time, than) {
	const a = TIME_ORDER.indexOf(time);
	const b = TIME_ORDER.indexOf(than);
	return a >= 0 && b >= 0 && a < b;
}

/**
 * An action with the Proficiency tag taken without the proficiency (Table 5.15, p354): its time is doubled, and
 * nothing may shorten it. A half action becomes a full action, and a full action takes the round. A free action has no
 * time to double (Bounce, a trick), and a round can't grow past the round.
 * @param {"free"|"half"|"full"|"round"} time
 * @returns {"free"|"half"|"full"|"round"}
 */
export function doubledTime(time) {
	if (time === "half") return "full";
	if (time === "full") return "round";
	return time;
}

/**
 * The `actionTime` rules that would make an action cost less than it does, cheapest first, and among equals those
 * that cost no action dice first. Their uses and circumstances are the caller's to check.
 * @param {object[]} rules A character's rules (sourceRules).
 * @param {string} action A key of ACTIONS.
 * @param {string} time What the action costs now.
 * @returns {object[]}
 */
export function timeOverrides(rules, action, time) {
	if (!action) return [];
	const dice = (rule) => Number(rule.value?.dice) || 0;
	return (rules ?? [])
		.filter((rule) => rule.kind === "effect" && rule.key === "actionTime" && (rule.value?.actions ?? []).includes(action)
			&& cheaper(rule.value?.time, time))
		.sort((a, b) => TIME_ORDER.indexOf(a.value.time) - TIME_ORDER.indexOf(b.value.time) || dice(a) - dice(b));
}

/**
 * What an action is sure to cost before it's taken (M121): the cheapest `actionTime` rule that certainly applies, has a
 * use left and costs no action dice, which is taken without asking as the action is charged. One that must be asked
 * about, or paid for, isn't counted.
 * @param {object[]} rules A character's rules (sourceRules).
 * @param {string} action A key of ACTIONS.
 * @param {string} time What the action costs otherwise.
 * @param {object} [options]
 * @param {(rule: object) => boolean|null} [options.matches] Whether a rule's circumstances hold: true only when certain.
 * @param {(rule: object) => number} [options.left] The uses a rule has left.
 * @returns {string}
 */
export function certainTime(rules, action, time, { matches = () => true, left = () => Infinity } = {}) {
	const rule = timeOverrides(rules, action, time)
		.find((entry) => !(Number(entry.value?.dice) > 0) && (!entry.uses || left(entry) > 0) && matches(entry) === true);
	return rule ? rule.value.time : time;
}

/**
 * Whether a character can pay the action dice an `actionTime` rule costs (Wily's 1, p83): a rule that costs none always
 * can; one that does needs that many dice in the roller's pool, more while shaken (p344), and none at all while no die
 * may be spent. For the budget's gate, which lets an action through only by a cheaper time it can really take (F-242).
 * @param {object} rule An `actionTime` effect.
 * @param {object} input
 * @param {number} input.have Dice in the roller's pool.
 * @param {number} [input.surcharge=0] Extra dice each benefit costs (shaken II and III); Infinity for none allowed.
 * @param {boolean} [input.noDice=false] No dice may be spent at all (Undermine, p207).
 * @returns {boolean}
 */
export function affordable(rule, { have, surcharge = 0, noDice = false }) {
	const dice = Math.max(0, Number(rule?.value?.dice) || 0);
	if (!dice) return true;
	if (noDice || !Number.isFinite(Number(surcharge))) return false;
	return (Number(have) || 0) >= dice + (Number(surcharge) || 0);
}
