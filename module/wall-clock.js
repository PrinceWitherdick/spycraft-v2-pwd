/**
 * The time of day on this browser's clock, in ms since 1970, for stamps players read as dates and the Intel Phase's
 * countdown (F-068). Core's `game.time.serverTime` counts from when the world was launched, so it reads as a date in
 * 1970 and starts again at 0 on a restart. Players' clocks differ by seconds at most, which neither a stamp nor a
 * countdown of minutes notices.
 * @returns {number}
 */
export const wallClock = () => Date.now();
