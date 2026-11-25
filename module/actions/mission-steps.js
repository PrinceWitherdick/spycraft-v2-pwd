/**
 * What End Mission and New Mission do (p224, p429; module/actions/gear.js endMission, newMission). Each feature
 * registers its own step during init, so neither function names the features that reset with a mission. Steps run
 * lowest order first, one after another; steps sharing an order run together.
 *
 * End Mission's steps get `{agents}`, every agent in the world. New Mission's get `{caliber, carried}`: the Caliber
 * set, and the cash each Freelance agent carries over under Long-Term Gear (p224).
 */

/** @type {Record<"end"|"start", {order: number, step: (context: object) => unknown}[]>} */
const STEPS = { end: [], start: [] };

/**
 * @param {"end"|"start"} kind
 * @param {(context: object) => unknown} step
 * @param {number} order
 */
function addStep(kind, step, order) {
	STEPS[kind].push({ order, step });
	STEPS[kind].sort((a, b) => a.order - b.order);
}

/**
 * A step End Mission takes, after the GC confirms.
 * @param {(context: {agents: Actor[]}) => unknown} step
 * @param {{order: number}} options
 */
export const registerMissionEnd = (step, { order }) => addStep("end", step, order);

/**
 * A step New Mission takes, once the Caliber and mission count are set.
 * @param {(context: {caliber: number, carried: {actor: Actor, amount: number}[]}) => unknown} step
 * @param {{order: number}} options
 */
export const registerMissionStart = (step, { order }) => addStep("start", step, order);

/**
 * Run End Mission's or New Mission's steps in order.
 * @param {"end"|"start"} kind
 * @param {object} context
 */
export async function runMissionSteps(kind, context) {
	const steps = STEPS[kind];
	for (let i = 0; i < steps.length;) {
		const { order } = steps[i];
		const together = [];
		while (i < steps.length && steps[i].order === order) together.push(steps[i++].step(context));
		await Promise.all(together);
	}
}

/**
 * The orders the steps take, in one place so they can be read in sequence.
 */
export const MISSION_END_ORDER = Object.freeze({
	gearHome: 10, // module/actions/events.js: what the team brings home against its gear picks (p406)
	returnGear: 20, // module/actions/gear.js: mission gear goes back, weapons kept start loaded
	refillNpcs: 30, // module/actions/gear.js: NPCs' weapons refilled (p447)
	tradeIns: 40, // module/actions/wheels.js: a vehicle traded in comes back (p54)
	safeHouses: 41, // module/actions/scenery-stash.js: every safe house is gone (p211)
	keepGear: 50, // module/actions/gear.js: Long-Term Gear keeps the rest (p224)
	doom: 55, // module/actions/impending-doom.js: an Impending Doom's contagion save, before attribute damage heals (p57)
	reset: 60, // module/actions/gear.js: leftovers reset, sales charged, attribute damage healed (p19, p224)
	doppelganger: 85, // module/actions/doppelganger.js: Doppelganger's copies go, after every step on the agents and before the drain's cards (p37)
	drain: 90 // module/actions/drain.js: a drained character may roll to recover (p343)
});

export const MISSION_START_ORDER = Object.freeze({
	threat: 10, // module/actions/gear.js: the GC's Threat Level step ends (p425)
	carriedCash: 20, // module/actions/gear.js: carried cash comes on top of Spending Cash (p224)
	resets: 30, // module/actions/gear.js: dispositions, liquidations, contacts, NPCs, intel (p375–461)
	injuries: 35, // module/actions/mission.js: critical injuries heal an increment before the mission (p334; M142)
	wanted: 40, // module/actions/events.js: a Wanted hunt ends (p406)
	revive: 50, // module/actions/gear.js: revolving door, cakewalk picks (p408, p410)
	intelPhase: 60, // module/actions/mission.js: the Intel Phase opens (p219)
	bundle: 70, // module/actions/intel-phase.js: the mission bundle is offered afresh (p219)
	subplots: 80 // module/actions/subplot-play.js: Subplots start afresh
});
