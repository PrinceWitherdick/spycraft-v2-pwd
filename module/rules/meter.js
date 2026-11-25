/**
 * How full a meter is drawn (the agent file's vitality, wounds, subdual, stress and load): subdual and stress fill
 * toward their next threshold (p341–342), the load toward the most that's still a Light load (p220). Pure: no Foundry
 * globals.
 */
import { clamp } from "./modifiers.js";

/**
 * A meter's share of its maximum, 0 to 1 to three places, for its `--meter`. Nothing to fill toward draws it empty.
 * @param {number} value
 * @param {number} max
 * @returns {number}
 */
export const meterShare = (value, max) => (max > 0 ? Math.round(clamp(value / max, { min: 0, max: 1 }) * 1000) / 1000 : 0);
