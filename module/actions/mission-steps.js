/**
 * What End Mission, New Mission and End Scene do (p224, p429; module/actions/gear.js endMission, newMission;
 * module/actions/scene.js endScene). Each feature registers its own step during init, so none of them names the
 * features that reset with a mission or a scene. Steps run lowest order first, one after another; steps sharing an
 * order run together.
 *
 * End Mission's steps get `{agents}`, every agent in the world. New Mission's get `{caliber, carried}`: the Caliber
 * set, and the cash each Freelance agent carries over under Long-Term Gear (p224). End Scene's get `{actors, ended}`:
 * every actor in play on any scene, and the number of the scene that ended.
 */

/** @typedef {"end"|"start"|"scene"} StepKind */

/** @type {Record<StepKind, {order: number, step: (context: object) => unknown}[]>} */
const STEPS = { end: [], start: [], scene: [] };

/**
 * @param {StepKind} kind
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
 * A step End Scene takes, once the actors' scene-long damage, shifts and injuries are reset.
 * @param {(context: {actors: Actor[], ended: string}) => unknown} step
 * @param {{order: number}} options
 */
export const registerSceneEnd = (step, { order }) => addStep("scene", step, order);

/**
 * Run End Mission's, New Mission's or End Scene's steps in order: those from `from` up to, not including, `to`.
 * @param {StepKind} kind
 * @param {object} context
 * @param {{from?: number, to?: number}} [range]
 */
export async function runMissionSteps(kind, context, { from = -Infinity, to = Infinity } = {}) {
	const steps = STEPS[kind].filter(({ order }) => order >= from && order < to);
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
	concentration: 5, // module/actions/concentration.js: nobody is still at a Concentration check (p103)
	gearHome: 10, // module/actions/events.js: what the team brings home against its gear picks (p406)
	returnGear: 20, // module/actions/gear.js: mission gear goes back, weapons kept start loaded
	refillNpcs: 30, // module/actions/gear.js: NPCs' weapons refilled (p447)
	tradeIns: 40, // module/actions/wheels.js: a vehicle traded in comes back (p54)
	safeHouses: 41, // module/actions/scenery-stash.js: every safe house is gone (p211)
	keepGear: 50, // module/actions/gear.js: Long-Term Gear keeps the rest (p224)
	doom: 55, // module/actions/impending-doom.js: an Impending Doom's contagion save, before attribute damage heals (p57)
	reset: 60, // module/actions/gear.js: leftovers reset, sales charged, attribute damage healed (p19, p224)
	lentFeats: 70, // module/actions/lent-feats.js: the mission's temporary feats go (SWAT, Smooth Operator, p31, p37)
	doppelganger: 85, // module/actions/doppelganger.js: Doppelganger's copies go, after every step on the agents and before the drain's cards (p37)
	drain: 90 // module/actions/drain.js: a drained character may roll to recover (p343)
});

export const MISSION_START_ORDER = Object.freeze({
	threat: 10, // module/actions/threat-adjust.js: the GC's Threat Level step ends (p425)
	carriedCash: 20, // module/actions/gear.js: carried cash comes on top of Spending Cash (p224)
	resets: 30, // disposition.js, gear.js, contacts.js, npc-play.js, intel.js: dispositions, liquidations, contacts, NPCs, intel (p375–461)
	injuries: 35, // module/actions/mission.js: critical injuries heal an increment before the mission (p334; M142)
	wanted: 40, // module/actions/events.js: a Wanted hunt ends (p406)
	revive: 50, // module/actions/campaign-play.js: revolving door, cakewalk picks (p408, p410)
	intelPhase: 60, // module/actions/mission.js: the Intel Phase opens (p219)
	bundle: 70, // module/actions/intel-phase.js: the mission bundle is offered afresh (p219)
	subplots: 80 // module/actions/subplot-play.js: Subplots start afresh
});

export const SCENE_END_ORDER = Object.freeze({
	bonusDice: 10, // module/actions/bonus-dice.js: bonus dice that last the scene are gone (p70, p83)
	contacts: 20, // module/actions/contacts.js: contacts out of reach come back, the undirected withdraw (p146, p461)
	subplots: 30, // module/actions/subplot-play.js: a Debt's collectors harass the agent (p57)
	responsibilities: 35, // module/actions/events.js: a Responsibility whose scenes are over leaves the story (p402; M144)
	converted: 40, // module/actions/conflict-scenes.js: a Convert's infiltrator may try to break free (p379)
	intelPhase: 50, // module/actions/mission.js: the Intel Phase is over, and the next scene may start scripted (p219, p426)
	conditions: 60, // module/actions/condition-play.js: rage, fixation, fear and the scene's statuses end (p343–344, p357)
	report: 80, // module/actions/scene.js: the GC's note of what the scene's end reset, between the steps before and after
	gearSwap: 90 // module/actions/field-picks.js: a scene the Caliber rose in ends with a gear swap (p224)
});
