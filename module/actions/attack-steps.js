/**
 * Steps that features add to an attack check (module/actions/attack/roll.js rollAttack), each at the points of the
 * attack it needs, registered from the feature's own register function during init. rollAttack calls the points by
 * name and knows nothing of the features behind them.
 *
 * The points, in the order an attack reaches them:
 * - `open`: before the dialog opens, once the weapon, its round and the user's target are known. The duckbill's misfire
 *   (module/actions/weapon-quirks.js) and Gladiators' uninterrupted Stand Off (module/actions/stand-off.js).
 * - `chosen`: once the dialog's action, trick and fire mode are known, before any weapon is drawn or anything spent.
 *   Vitalize's teammate (module/actions/strikes.js) and a weapon quirk's refusal (module/actions/weapon-quirks.js).
 * - `ruled`: once the feats' and abilities' rules are read for the attack (`effects`, which a step may change), before
 *   its qualities, range and damage are worked out from them. Battle Cry's save (module/actions/class-play.js).
 * - `ready`: once the attack is worked out and could be made, before any action dice, uses or shots are spent. The
 *   target's Stand Off (module/actions/stand-off.js), then You Better Think Again's (module/actions/guarding.js).
 * - `card`: once the costs are paid, as the card is put together. A step returns fields for the card's `attack`; a step
 *   with `targetBound` names fields that go with the first target alone, which a split trick's cards at other opponents
 *   leave off. Gun-Fu's vengeance and Snake Strike's die (module/actions/hit-triggers.js).
 * - `rolled`: once the d20 is rolled, before the first card posts. A step returns fields for that card. Clockwork
 *   Action's die (module/actions/weapon-quirks.js).
 * - `after`: once the card (or a hang time's note) has posted and the action's time is counted. Feints used up
 *   (module/actions/maneuvers.js), stances left (module/actions/stance-moves.js), a weapon quirk's record, tracers,
 *   thrown grenades and firmpoint gunners.
 *
 * At `open`, `chosen`, `ruled` and `ready` a step may end the attack by returning `{stop: true, result}`: rollAttack
 * returns `result` (null when left out). A step that only warns, as the GC may go on, stops for players alone. A step
 * that returns nothing lets the attack go on.
 *
 * Steps at one point run one at a time, lowest `order` first, and those with the same `order` in the order they were
 * registered. The register functions run in spycraft.js's order, which says nothing of the attack's, so a step whose
 * place matters to another sets its `order`.
 */

/** @typedef {{stop: true, result?: any}|void|undefined} AttackStepOutcome */

/**
 * What a step at a point is told. Each point passes what rollAttack knows by then; later points pass more.
 * @typedef {object} AttackStepContext
 * @property {Actor} actor The attacker.
 * @property {Item|null} weapon The weapon attacked with, or a club's stand-in (module/actions/holds.js); null unarmed.
 * @property {{actor: Actor, token: Token}|null} target The first target, if any.
 * @property {object} profile The round loaded (module/actions/ammo.js ammoProfile).
 * @property {boolean} untargeted A Disarm's opposed check or a charge's setting check, made against no one.
 * @property {string} [action] From `chosen` on: the attack action.
 * @property {string} [trick] From `chosen` on: the trick, or "none".
 * @property {object|null} [featTrick] From `chosen` on: a feat's or ability's trick rule, if one is used.
 * @property {"S"|"B"|"F"} [mode] From `chosen` on: the fire mode.
 * @property {"attack"|"disarm"|"charge"} [purpose] From `ruled` on: an attack, a Disarm's opposed check or a charge's
 *   setting check.
 * @property {string} [kind] From `ruled` on: the attack's kind (module/rules/combat.js attackKind).
 * @property {object} [effects] From `ruled` on: the attack's rule effects, which a `ruled` step may change.
 * @property {() => string[]} [damageTypes] At `ruled`: the damage types the attack would deal as its effects stand.
 * @property {string} [weaponName] From `ready` on: the weapon's name, or the unarmed attack's.
 * @property {number|null} [distance] From `ready` on: the feet to the target.
 * @property {object} [featWeapon] From `card` on: the weapon as feats read it.
 * @property {object} [featTarget] From `card` on: the first target as feats read it (module/actions/feat-rules.js
 *   targetContext), if any.
 * @property {object[]} [applied] From `card` on: the feats' and abilities' rules the attack and its damage apply.
 * @property {object} [card] At `rolled`: the card about to post, whose `attack.notes` a step may add to.
 * @property {number} [natural] At `rolled`: the d20's natural roll.
 * @property {ChatMessage} [message] At `after`: the card posted, or the hang time's note.
 * @property {object|null} [opposed] At `after`: the opposed Disarm the check is one side of.
 */

/**
 * @typedef {object} AttackStep
 * @property {number} [order=0] Where the step runs among the others at its points, lowest first.
 * @property {(context: AttackStepContext) => AttackStepOutcome|Promise<AttackStepOutcome>} [open]
 * @property {(context: AttackStepContext) => AttackStepOutcome|Promise<AttackStepOutcome>} [chosen]
 * @property {(context: AttackStepContext) => AttackStepOutcome|Promise<AttackStepOutcome>} [ruled]
 * @property {(context: AttackStepContext) => AttackStepOutcome|Promise<AttackStepOutcome>} [ready]
 * @property {(context: AttackStepContext) => object|void|Promise<object|void>} [card] Fields for the card's `attack`.
 * @property {boolean} [targetBound] The `card` fields go with the first target alone.
 * @property {(context: AttackStepContext) => object|void|Promise<object|void>} [rolled] Fields for the first card.
 * @property {(context: AttackStepContext) => void|Promise<void>} [after]
 */

/** The points a step may end the attack at. */
const STOPPING = new Set(["open", "chosen", "ruled", "ready"]);

/** @type {Map<string, AttackStep & {key: string, index: number}>} */
const STEPS = new Map();

/**
 * Add a step to every attack, or replace the one registered under the same key.
 * @param {string} key
 * @param {AttackStep} step
 */
export function registerAttackStep(key, step) {
	const index = STEPS.get(key)?.index ?? STEPS.size;
	STEPS.set(key, { ...step, key, index });
}

/**
 * The steps at a point, in the order they run.
 * @param {string} point
 * @returns {AttackStep[]}
 */
function stepsAt(point) {
	return [...STEPS.values()].filter((step) => typeof step[point] === "function")
		.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.index - b.index);
}

/**
 * Run the steps at a point, one at a time. At a point that may stop the attack, the first step to stop it ends the run.
 * @param {"open"|"chosen"|"ruled"|"ready"|"after"} point
 * @param {AttackStepContext} context
 * @returns {Promise<{stop: true, result: any}|null>} The stop, if a step made one.
 */
export async function runAttackSteps(point, context) {
	for (const step of stepsAt(point)) {
		const outcome = await step[point](context);
		if (STOPPING.has(point) && outcome?.stop) return { stop: true, result: outcome.result ?? null };
	}
	return null;
}

/**
 * Gather the fields the steps at a point give a card, one step at a time; a later step's field replaces an earlier's.
 * @param {"card"|"rolled"} point
 * @param {AttackStepContext} context
 * @returns {Promise<{fields: object, targetBound: string[]}>} The fields, and those that go with the first target alone.
 */
export async function attackStepFields(point, context) {
	const fields = {};
	const targetBound = [];
	for (const step of stepsAt(point)) {
		const more = await step[point](context);
		if (!more) continue;
		Object.assign(fields, more);
		if (step.targetBound) targetBound.push(...Object.keys(more));
	}
	return { fields, targetBound };
}
