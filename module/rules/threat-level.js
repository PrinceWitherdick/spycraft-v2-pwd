import { threatLevelDice } from "./action-dice.js";
import { quickHack } from "./conflict-endings.js";
import { agentDeviceLimit } from "./covert-gear.js";
import { accomplishmentDc, standingKey, threatShiftReward, xpMultiplier } from "./mission.js";

/**
 * What moving a mission's Threat Level changes (p425, Table 7.5), for the GC to read before it's applied and the
 * table after. Every number comes from the rule that uses the Threat Level, so this only lines them up old beside new.
 */

/**
 * @typedef {{from: number, to: number}} Change
 */

/**
 * The effects of moving a mission's Threat Level from one value to another.
 * @param {object} input
 * @param {number} input.defaultLevel The team's default Threat Level (p425).
 * @param {number} input.from The Threat Level now.
 * @param {number} input.to The Threat Level after.
 * @param {{id: string, name: string, careerLevel: number, allegiance: string}[]} [input.agents] The team, as the
 *   mission's rewards pay them.
 * @param {number[]} [input.teamLevels] The Career Levels the session's extra dice average (p63).
 * @param {number} [input.money=1] Historical money's multiplier on Net Worth (Table 7.4, p409).
 * @returns {{
 *   defaultLevel: number, level: Change, adjustment: Change,
 *   rewards: {reputation: Change, netWorth: Change},
 *   agents: {id: string, name: string, careerLevel: number, key: "reputation"|"netWorth", xp: Change, dice: Change, reward: Change}[],
 *   difficulty: {accomplishment: Change, quickHack: Change, deviceLimit: Change}
 * }}
 */
export function threatChange({ defaultLevel, from, to, agents = [], teamLevels = [], money = 1 }) {
	const both = (read) => ({ from: read(from), to: read(to) });
	const shift = (key, level) => threatShiftReward(key, level - defaultLevel, money);
	const average = teamLevels.length ? teamLevels.reduce((sum, level) => sum + level, 0) / teamLevels.length : null;
	return {
		defaultLevel,
		level: { from, to },
		adjustment: both((level) => level - defaultLevel),
		rewards: {
			reputation: both((level) => shift("reputation", level)),
			netWorth: both((level) => shift("netWorth", level))
		},
		agents: agents.map(({ id, name, careerLevel, allegiance }) => {
			const key = standingKey(allegiance);
			return {
				id,
				name,
				careerLevel,
				key,
				xp: both((level) => xpMultiplier(careerLevel, level)),
				dice: both((level) => (average === null ? 0 : threatLevelDice(level, average))),
				reward: both((level) => shift(key, level))
			};
		}),
		difficulty: {
			accomplishment: both(accomplishmentDc),
			quickHack: both((level) => quickHack({ rating: 1, threatLevel: level }).dc),
			deviceLimit: both(agentDeviceLimit)
		}
	};
}
