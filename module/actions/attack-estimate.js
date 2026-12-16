import { rangeBand } from "../rules/campaign-qualities.js";
import {
	ATTACK_TRICKS,
	SELF_GUIDANCE,
	assembleAttack,
	attackKindOf,
	coverDefense,
	firesOnlyIndirect,
	hangTime,
	hasHangTime,
	isTerminalGuided,
	outOfRange,
	rangePenalty,
	selfGuidance
} from "../rules/combat.js";
import { attackBlock } from "../rules/conditions.js";
import { parseDamage } from "../rules/damage.js";
import { matchWhen } from "../rules/feat-conditions.js";
import { availableTricks, weaponDescriptor } from "../rules/feat-rules.js";
import { scopedPenalty, withImprecise } from "../rules/gear-rules.js";
import { parseQualities } from "../rules/gear-codes.js";
import { ammoProfile, loadedQualities, tracksAmmo } from "./ammo.js";
import {
	attackOptions, attackerStanding, barredUnderwater, defenseFor, defenseRulesFor, findLock, fireBasics, guidedBlind, guidedSignature, inReach,
	installedModifiers, pilotMultitask, sightedRange, sureAttackTime, targetAttackModifiers, withMultitask,
	targetSituation, tooSmallToGuide, weaponRange, weaponSituation, weaponsOf
} from "./attack.js";
import { bounceSurfaces, fireMode, tradeoffPenalty } from "./attack/options.js";
import { cqbRangeOf } from "./campaign.js";
import { steadyAttributeMod } from "./check.js";
import { actionBlock, braceCovers } from "./combat-actions.js";
import { actorSize } from "./grapple.js";
import { actorRules, rollRules, rollerContext, targetContext } from "./feat-rules.js";
import { isCornered, sightsOf } from "./map-reading.js";
import { interruptsStandOff } from "./stand-off.js";
import { cachedHolders, flanksInCqb } from "./team-rules.js";
import { raisedCover } from "../rules/cover-feats.js";

/**
 * What a plain Standard Attack would come to with each of an attacker's
 * weapons against a target, for the targeting readout
 * (module/actions/targeting.js). It reads the map and the round the way the
 * attack dialog's defaults do (module/actions/attack.js rollAttack) and adds
 * up the same modifiers (attackOptions); a feat that would need a box ticked in the dialog,
 * a trick, a called shot or a GC's modifier is left out.
 */

/**
 * An actor's carried weapons, which this system reads as readied (module/rules/feat-rules.js armedWith).
 * @param {Actor} actor
 * @returns {Item[]}
 */
export const carriedWeapons = (actor) => weaponsOf(actor).filter((item) => item.system.carried !== false);

/**
 * Why the attacker can't make a Standard Attack right now, if they can't, as rollAttack checks it: no actions, the
 * surprise round they didn't win, a Press they must take first (p325–326, p342–344), or a condition that rules
 * the attack out, terrified counting only when cornered (p344).
 * @param {Actor} actor
 * @returns {{key: string, data?: object}|null}
 */
export function attackerBlock(actor) {
	const block = actionBlock(actor);
	if (block) return block;
	const reason = attackBlock(actor.system.conditionEffects, "standardAttack", { cornered: isCornered(actor) });
	return reason ? { key: `spycraft.combat.${reason}`, data: { name: actor.name } } : null;
}

/**
 * What the attack dialog may change of a Standard Attack the map suggests (M209), as rollAttack reads its form. Any
 * left out is the map's and the round's.
 * @typedef {object} AttackChoices
 * @property {string} [action]     A Standard Attack or Autofire (ESTIMATED_ACTIONS); the targeting readout's is a Standard
 *   Attack.
 * @property {string} [trick]      The trick taken, "none" for none.
 * @property {number} [volleys]    Autofire's volleys (p356).
 * @property {number} [surfaces]   A bounce's surfaces (p358).
 * @property {{armor: string, helmet: boolean}} [calledShot] What a Called Shot aims past (p358).
 * @property {number} [distance]   Feet to the target; 0 or less for the map's.
 * @property {boolean} [aim]
 * @property {boolean} [brace]
 * @property {boolean} [intoMelee]
 * @property {boolean} [outOfMelee]
 * @property {boolean} [flanking]  Never for a target that can't be flanked (p84, p86).
 * @property {boolean} [twoHands]  A 1-handed weapon held in both, for recoil (p303).
 * @property {boolean} [oneHand]   A 2-handed weapon held in one, at −4 (p349).
 * @property {boolean} [improvised]
 * @property {string[]} [ticked]  The refs of the dialog's rule boxes ticked (tickedRules).
 * @property {{tradeoff: object, amount: number}[]} [tradeoffs] Penalties taken for damage (All-Out Attack, Bullseye), each
 *   a trade-off as rollAttack lists it; a trade of sneak attack dice changes the threat range, not the bonus.
 */

/**
 * The actions an estimate adds up (M209): those that roll once against the target's Defense as a Standard Attack does.
 * Any other is counted only at the roll (Cover Fire's DC, a grapple's opposed check, Strafe's squares).
 */
export const ESTIMATED_ACTIONS = Object.freeze(["standardAttack", "autofire"]);

/**
 * The trick an estimate counts, as rollAttack takes the dialog's: one of the book's only with a Standard Attack (p356),
 * a feat's only with an action it goes with (trickActionsOf). The dialog may leave a trick chosen that the action drops.
 * @param {string} [trick]
 * @param {string} action
 * @param {object} input
 * @param {object[]} input.rules actorRules(actor).
 * @param {string} input.kind The attack's kind.
 * @returns {string} "none" for none.
 */
function estimatedTrick(trick, action, { rules, kind }) {
	if (!trick || trick === "none") return "none";
	if (ATTACK_TRICKS.includes(trick)) return action === "standardAttack" ? trick : "none";
	return availableTricks(rules, { kind, action }).some((rule) => rule.key === trick) ? trick : "none";
}

/**
 * A Standard Attack (or another of ESTIMATED_ACTIONS, with a trick) with one weapon, or unarmed, against a target.
 * @param {Actor} actor
 * @param {Item|null} weapon Null for unarmed.
 * @param {{token: Token, actor: Actor}} target
 * @param {object} input
 * @param {import("./attack.js").TargetSituation} input.situation targetSituation().
 * @param {object} input.roller rollerContext(actor).
 * @param {import("./attack.js").AttackerStanding} input.standing attackerStanding(actor).
 * @param {string[]} input.sights sightsOf(actor, weapon).
 * @param {object[]} input.rules actorRules(actor).
 * @param {AttackChoices} [input.choices] The attack dialog's choices, where they differ from the map's (M209).
 * @returns {import("../rules/targeting.js").AttackEstimate}
 */
function estimateAttack(actor, weapon, target, { situation, roller, standing, sights, rules, choices = {} }) {
	const system = weapon?.system;
	const category = system?.category ?? "unarmed";
	const kind = attackKindOf(weapon?.system ?? { category });
	const name = weapon?.name ?? "";
	const base = { id: weapon?.id ?? "", name, kind, bonus: 0, defense: null, cover: 0, modifiers: [], range: null, maxFeet: null };
	const profile = ammoProfile(actor, weapon);
	const qualityList = loadedQualities(weapon, profile);
	const has = (code) => qualityList.some((quality) => quality.code === code);
	const { sighted, outOfSight } = fireBasics(actor, weapon, qualityList);
	if (outOfSight && (!sighted.allowed || firesOnlyIndirect(category))) return { ...base, flags: ["indirectOnly"] };
	if (!sighted.allowed) return { ...base, flags: ["trainedOnly"] };
	const flags = [];
	// Attacks rollAttack refuses: underwater, all but unarmed, melee and explosive ones (p351); a self-guided weapon
	// against anything smaller than Large (p302).
	if (barredUnderwater(standing.underwater, kind, qualityList)) flags.push("underwater");
	// Read before a feat adds qualities, as rollAttack reads it.
	const guidance = weapon ? selfGuidance(qualityList) : null;
	if (tooSmallToGuide(guidance, target.actor)) flags.push("tooSmall");
	if (guidedBlind(guidance, target.actor)) flags.push("guidanceBlind");
	const { reach, melee, flanks } = weaponSituation(situation, { qualityList, trained: sighted.trained, kind, size: actorSize(actor) }, target);
	const feet = choices.distance > 0 ? choices.distance : situation.distance ?? 0;
	// A melee or unarmed attack must reach the target; Large and bigger tokens are measured edge to edge (p329).
	const adjacent = inReach(feet, situation, { reach, melee });
	// In a square next to the target, whatever the Reach (pinned, prone and crouched, p344–345).
	const nextTo = inReach(feet, situation, { reach: 5, melee });
	if (melee && !adjacent) flags.push("outOfReach");
	const ranged = !melee;
	const band = rangeBand(feet, { reach, cqb: cqbRangeOf(actor) });
	const aimed = choices.aim ?? situation.aimed;
	const braced = choices.brace ?? actor.statuses.has("braced");
	const flanking = (choices.flanking ?? flanks) && !situation.unflankable;
	const improvised = Boolean(choices.improvised);
	const action = ESTIMATED_ACTIONS.includes(choices.action) ? choices.action : "standardAttack";
	const trick = estimatedTrick(choices.trick, action, { rules, kind });
	const weaponContext = {
		...weaponDescriptor(system, { name, id: weapon?.id ?? null, category, qualityList }),
		readied: true, ranged, improvised
	};
	const strMod = actor.system.attributes.str.mod;
	// The range as the round alone leaves it, for gear that works within so many feet or increments, as rollAttack reads it.
	const load = actor.system.loadout?.carrying?.load ?? "light";
	const early = weaponRange(system, category, { thrown: 0, strMod, effects: profile.effects, load });
	const context = {
		...roller, weapon: weaponContext, aimed, braced, action, trick, band, indirect: false,
		feet, increments: ranged && feet > 0 ? rangePenalty(feet, early.increment, early.step).increments : 1, ammo: profile.kind,
		target: { ...targetContext(target.actor, actor), flanked: flanking, adjacent }
	};
	// The dialog's boxes ticked count as the roll counts them (Nest, One in a Million; F-086, F-099).
	const attackRules = rollRules(actor, "attack", context, { ticked: new Set(choices.ticked ?? []), scope: "attack", base: profile.effects, rules });
	// Unless a feat has the weapon ignore it, as the roll reads it (Flamethrower Basics, p183; F-110).
	withImprecise(attackRules.effects, has("IMP"));
	attackRules.modifiers.push(...installedModifiers(actor, weapon));
	// A critical Feint's or beaten Taunt's bonus, and a teammate's Autofire Mastery hit, as the roll adds them (p182; F-106).
	attackRules.modifiers.push(...targetAttackModifiers(actor, target.actor, { ranged }));
	// The trade-offs the dialog takes, as the roll counts them: a penalty on the attack for damage (p170–197).
	for (const { tradeoff, amount } of choices.tradeoffs ?? []) {
		if (amount > 0 && tradeoff.rule.trade !== "sneak" && matchWhen(tradeoff.rule.when, context) !== false) attackRules.modifiers.push(tradeoffPenalty(tradeoff, amount));
	}
	// A pilot's full-action vehicle weapon in a chase is fired by multi-tasking (p299, p100; M121), as rollAttack counts it.
	if (category === "vehicle") {
		withMultitask(attackRules, pilotMultitask(actor, {
			category, time: sureAttackTime(actor, { category, subCategory: system?.subCategory ?? "", action, rules, context })
		}));
	}
	const effects = attackRules.effects;
	// Qualities a feat gives the weapon, such as Axe Basics' armor-piercing (p178).
	if (effects.addQualities?.length) qualityList.push(...parseQualities(effects.addQualities.join(", ")).filter((quality) => !has(quality.code)));

	// Underwater, a submersible weapon reaches 5 range increments, as rollAttack reads it (SUB; F-063).
	const submerged = Boolean(standing.underwater) && has("SUB");
	const { increment, limit, step } = weaponRange(system, category, { thrown: 0, strMod, effects, load, submerged });
	const reached = ranged && feet > 0 ? rangePenalty(feet, increment, step) : { penalty: 0, increments: 1 };
	// A telescopic sight's increments an aimed shot ignores (p321).
	const range = { ...reached, penalty: scopedPenalty(reached, effects.ignoredIncrements) };
	if (ranged && outOfRange(range.increments, increment, limit)) flags.push("outOfRange");
	// A self-guided shot with no lock takes −20 (p302); a terminal-guided one adds its Aims if it lands this round.
	const lock = guidance ? findLock(actor, weapon, target.actor) : null;
	if (guidance && !lock) flags.push("lockOn");
	const delay = ranged && hasHangTime({ category, subCategory: system?.subCategory ?? "", indirect: false, name }) ? hangTime(range.increments) : 0;
	const guided = isTerminalGuided(qualityList) ? { aimed, range: sightedRange(actor, range.penalty), rounds: delay } : null;
	const assembled = assembleAttack({
		base: standing.combat.baseAttack,
		attributeMod: steadyAttributeMod(actor, sighted.attribute, attackRules?.effects?.steadyAttack),
		basics: sighted,
		kind,
		qualities: qualityList,
		action,
		trick,
		volleys: action === "autofire" ? Math.max(1, Math.trunc(choices.volleys ?? 1) || 1) : 1,
		options: {
			...attackOptions(actor, {
				system, category, kind, attribute: sighted.attribute, ranged, adjacent, nextTo, target: target.actor, distancePenalty: range.penalty,
				guide: guidance ? SELF_GUIDANCE[guidance] : null, unlocked: Boolean(guidance && !lock), guided, delay, rules: attackRules, chaseEdge: situation.chase?.edge, qualities: qualityList,
				choices: {
					action, mode: fireMode(action, trick), aim: aimed, brace: braced, braceArc: braceCovers(actor, target.token),
					intoMelee: choices.intoMelee ?? situation.intoMelee, outOfMelee: choices.outOfMelee ?? situation.outOfMelee,
					flanking, twoHands: Boolean(choices.twoHands) && system?.hands === 1
				}
			}, standing),
			// As rollAttack adds them from its form (p349).
			oneHand: Boolean(choices.oneHand) && system?.hands === 2,
			improvised,
			calledShot: choices.calledShot,
			surfaces: bounceSurfaces(actor, choices.surfaces)
		}
	});
	// An agent's shots are counted (p225).
	if (tracksAmmo(actor, weapon) && system.ammoState.loaded < assembled.shots) flags.push("empty");
	// Laser damage ignores dodge bonuses (p340).
	const types = effects.damageTypes?.length ? effects.damageTypes : effects.types ?? (weapon ? parseDamage(profile.damage ?? system.damageText ?? system.damage).types : []);
	const defense = defenseRulesFor(target.actor, { weapon: weaponContext, band, action, trick });
	return {
		...base,
		bonus: assembled.bonus,
		modifiers: assembled.modifiers,
		// A self-guided weapon meets a vehicle's signature Defense (Table 4.75, p302).
		defense: (guidance ? guidedSignature(guidance, target.actor, situation.chase?.room) : null)
			?? defenseFor(target.actor, actor, { ignoreDodge: types.includes("laser") || Boolean(effects.noDodge), effects, ranged, rules: defense, weapon, chaseEdge: situation.chase?.edge ?? null, sights }),
		// With the rises the target's feats likely give (Aquatic Training, Home Turf, p208–209; M89).
		cover: coverDefense(raisedCover(situation.coverStep, situation.coverRules.rises), { coverStep: effects.coverStep ?? 0 }),
		// What moves any other cover chosen, as the attack's roll counts it: the rises and the attacker's steps through it.
		coverRules: { rises: situation.coverRules.rises ?? 0, coverStep: effects.coverStep ?? 0 },
		range: ranged && increment ? range : null,
		maxFeet: ranged && increment ? increment * limit : null,
		flags
	};
}

/**
 * Each target's distance, a Standard Attack against it with each carried
 * weapon and then unarmed, and why the attacker can't attack it at all, as
 * rollAttack refuses: no one interrupts a Stand Off under Gladiators (p409).
 * @param {Actor} actor
 * @param {Token} from The attacker's token.
 * @param {{token: Token, actor: Actor}[]} targets
 * @param {object} [options]
 * @returns {{token: Token, distance: number|null, situation: import("./attack.js").TargetSituation, estimates: import("../rules/targeting.js").AttackEstimate[],
 *   block: {key: string, data?: object}|null}[]}
 */
export function estimateTargets(actor, from, targets) {
	const weapons = [...carriedWeapons(actor), null];
	const roller = rollerContext(actor);
	const standing = attackerStanding(actor);
	// Read once for every target and weapon.
	const rules = actorRules(actor);
	// Whether the attacker flanks everyone in CQB Range is theirs alone (Tac-Squad Supremacy, p177): read once.
	const inCqb = flanksInCqb(actor);
	// Each side's holders of side-wide rules, read once for all its members targeted.
	const holders = cachedHolders();
	// What the attacker sees the dark with through each weapon, the same against every target.
	const sights = new Map(weapons.map((weapon) => [weapon, sightsOf(actor, weapon)]));
	return targets.map((target) => {
		// The distance is the chase's in one (p367), as the attack dialog starts from.
		const situation = targetSituation(actor, target, from, { inCqb, holders });
		const estimates = weapons.map((weapon) => estimateAttack(actor, weapon, target, { situation, roller, standing, sights: sights.get(weapon), rules }));
		const block = interruptsStandOff(actor, target.actor) ? { key: "spycraft.standOff.noInterrupt", data: { name: target.token.name } } : null;
		return { token: target.token, distance: situation.distance, situation, estimates, block };
	});
}

/**
 * A Standard Attack's estimate with one weapon against one target, worked out again for the attack dialog's choices
 * (M209): the map is read once, and each call adds up the attack as the roll would with the choices given.
 * @param {Actor} actor
 * @param {Item|null} weapon Null for unarmed.
 * @param {{token: Token, actor: Actor}} target
 * @param {Token} from The attacker's token.
 * @param {object} [known] What the attack's roll has already read, so it isn't read again.
 * @param {import("./attack/situation.js").TargetSituation} [known.situation] The target's, from the attacker's token.
 * @param {object} [known.roller] rollerContext(actor).
 * @param {object[]} [known.rules] actorRules(actor).
 * @returns {(choices?: AttackChoices) => import("../rules/targeting.js").AttackEstimate}
 */
export function attackEstimator(actor, weapon, target, from, { situation, roller, rules } = {}) {
	const shared = {
		situation: situation ?? targetSituation(actor, target, from, { inCqb: flanksInCqb(actor), holders: cachedHolders() }),
		roller: roller ?? rollerContext(actor), standing: attackerStanding(actor), sights: sightsOf(actor, weapon), rules: rules ?? actorRules(actor)
	};
	return (choices = {}) => estimateAttack(actor, weapon, target, { ...shared, choices });
}
