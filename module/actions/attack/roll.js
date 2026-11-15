import { postNote } from "../../chat/cards.js";
import { cardState, postCheckCard } from "../../chat/check-card.js";
import { t, warn } from "../../i18n.js";
import { fireShots } from "../../rules/ammo.js";
import { cardOutcome } from "../../rules/check-card.js";
import { thrownIncrement } from "../../rules/gear.js";
import {
	ACTIONS,
	ATTACK_ACTIONS,
	COUP_DE_GRACE,
	ATTACK_TRICKS,
	AUTOFIRE,
	COVER,
	FINAL_ATTACK,
	SQUARE_DEFENSE,
	STRAFE,
	assembleAttack,
	attackKind,
	firesOnlyIndirect,
	forwardObserver,
	hangTime,
	hasHangTime,
	isTactical,
	isTerminalGuided,
	maxSquares,
	maxVolleys,
	proficiencyAction,
	rangePenalty,
	shotsUsed,
	strafeHits,
	threatCost,
	// Self-guided weapons and adjusted fire (p302).
	SELF_GUIDANCE,
	adjustFireBonus,
	selfGuidance,
	// Shared with the targeting readout's estimate (module/actions/attack-estimate.js).
	coverDefense,
	outOfRange
} from "../../rules/combat.js";
import { doublesDice } from "../../rules/classes.js";
import { parseDamage } from "../../rules/damage.js";
import { hasQuality, parseErrorThreat, parseQualities, qualityValue } from "../../rules/gear-codes.js";
import { anticipatedThreat, attackFluid, massiveFluid } from "../../rules/initiative.js";
import { ALL_THUMBS_ERROR, villainCheck } from "../../rules/npc-qualities.js";
import { BASE_THREAT } from "../../rules/skills.js";
import { spendRollerDice } from "../action-dice.js";
import { animateAttack } from "../animations.js";
import { ammoProfile, firedRecord, tracksAmmo } from "../ammo.js";
import { aimArea } from "../area.js";
import { activeCampaign, cqbRangeOf } from "../campaign.js";
import { catchPhraseOffer, isPlayerOrSpecial } from "../campaign-play.js";
import { rangeBand } from "../../rules/campaign-qualities.js";
import { coverOptions, formDialog, modifierFields, num, steadyAttributeMod } from "../check.js";
import { CHEAP_SHOT_WEAKNESSES, UNDERWATER, attackBlock, conditionCosts } from "../../rules/conditions.js";
import { addStatus, hasCondition, hiddenFrom, removeStatuses } from "../conditions.js";
import { finalAttackBlock, rageBlock } from "../condition-play.js";
import { convertsToSubdual } from "../../rules/condition-play.js";
import { sneakCounts } from "../../rules/close-combat.js";
import { targetKind } from "../damage.js";
import { actorSize, isGrappling, pinning, startClobber, startGrapple } from "../grapple.js";
import { delayAttack } from "../hang-time.js";
import { interruptsStandOff, offerStandOff } from "../stand-off.js";
import { attackBarred } from "../attack-bars.js";
import { clubStandIn, fireOrClub } from "../holds.js";
import { guardStandOff } from "../guarding.js";
import { coupAllowed, coverHitIgnored } from "../../rules/guarding.js";
import { raisedCover } from "../../rules/cover-feats.js";
import { coverRulesOf } from "../cover-feats.js";
import { combatantOf, firstUntrainedUse, fluidCostLine, inCombat } from "../initiative.js";
import { animalMay, anticipatedBy, braceCovers, canAct, recordAttack, takeAction } from "../combat-actions.js";
import { nextAttackModifiers, nextAttacksSpent } from "../maneuvers.js";
import { takeVengeance, teamMarkModifiers } from "../hit-triggers.js";
import { actorRules, epochs, rollRules, rollerContext, ruleToggles, spendRuleUses, targetContext, tickedRules, firstRound } from "../feat-rules.js";
import { IMPRECISE_EFFECTS, heatAfter, overheatError, scopedPenalty } from "../../rules/gear-rules.js";
import { COUNTERMEASURES_ERROR, NO_THREAT, POINT_DEFENSE, capitalScaleBlocks, confusedByCountermeasures } from "../../rules/vehicle-qualities.js";
import { roundKey } from "../vehicle-qualities.js";
import { markFirmpointGunner } from "../vehicles.js";
import { availableTricks, lentQualities, ruleNotes, trickActionsOf, weaponDescriptor } from "../../rules/feat-rules.js";
import { matchWhen } from "../../rules/feat-conditions.js";
import { actorToken, currentTargets, distanceBetween, shownName } from "../scene.js";
import { isCornered, sightsOf } from "../map-reading.js";
import { keptNatural } from "../../rules/check-feats.js";
import { drawnWeapons, isImprovised, readyForAttack, readyToUse } from "../readiness.js";
import { handsFor, heldOneHanded } from "../../rules/readiness.js";
import { readiedSingly, weaponAttackTime } from "../../rules/weapon-handling.js";
import { afterThrown } from "../weapon-handling.js";
import { afterQuirkAttack, clockworkRoll, duckbillMisfire, manualCost, quirkBlock } from "../weapon-quirks.js";
import { wrongAmmo } from "../../rules/weapon-quirks.js";
import { startDisarm } from "../disarm.js";
import { disarmInRange } from "../../rules/disarm.js";
import { COMPASS, SETTING } from "../../rules/explosives.js";
import { inReach, targetSituation, weaponSituation } from "./situation.js";
import { reachGap } from "../../rules/strikes.js";
import { defenseFor, defenseRulesFor } from "./defense.js";
import { adjustmentsOn, findLock, guidedBlind, guidedSignature, tooSmallToGuide } from "./guidance.js";
import { carrierMph, combatOf, fireBasics, installedModifiers, weaponRange } from "./weapons.js";
import { attackOptions, attackerStanding, barredUnderwater, sightedRange } from "./options.js";
import { layDownFire, suppress } from "./lay-down-fire.js";
import { convertedToSubdual, damageFor, damageTypes, standardDamage } from "./damage.js";
import { dauntedTypes } from "../../rules/class-abilities.js";
import { carriedDefense, carriedItems } from "../item-defense.js";

/** The attack dialog, and the attack check rolled and posted from it. */

/** The weapon key for unarmed attacks, for the untrained-once-a-round rule. */
const UNARMED = "unarmed";

/**
 * The onHit rule fields an attack card keeps, when set, beside the rule's name and text: saves and statuses, Knock
 * Out, Brush, a push away from the attacker, and an Atemi's attribute point (module/actions/feat-rules.js `forceHitSaves`).
 */
const ON_HIT_KEYS = ["save", "status", "rounds", "on", "hurt", "knockOut", "initiativeLoss", "push", "pushOnce", "attributeHit"];

/**
 * Whether a Coup de Grace may be made on a target: only a helpless one (p358), and with Uncanny Dodge V only one also
 * held, paralyzed or unconscious (p86).
 * @param {Actor} target
 * @returns {boolean}
 */
function coupDeGraceAllowed(target) {
	if (!hasCondition(target, "helpless")) return false;
	return !target.system.featEffects?.neverFlatFooted || ["held", "paralyzed", "unconscious"].some((id) => hasCondition(target, id));
}

/**
 * Whether a trick lets a Coup de Grace be made on a target who's only sprawled (Curb Stomp, p187), unless the target's
 * Armor Mastery bars any Coup de Grace short of helpless (p174; module/rules/guarding.js coupAllowed, M80).
 * @param {object|null} trick A feat's trick rule.
 * @param {Actor} target
 * @returns {boolean}
 */
const coupOnSprawled = (trick, target) => coupAllowed({
	helpless: false, trick: Boolean(trick?.coupSprawled) && hasCondition(target, "sprawled"), guarded: Boolean(target?.system?.featEffects?.coupNeedsHelpless)
});

/**
 * Whether a grapple trick opened this Coup de Grace on an opponent the attacker pins (Death Grip, Back Breaker,
 * p190–191; M110; module/actions/grapple.js), unless the target's Armor Mastery bars any Coup de Grace short of helpless
 * (p174). Only the trick's own dialog allows it.
 * @param {Actor} actor
 * @param {object|null} preset The dialog's preset, whose `coupPinned` names the trick rule's ref.
 * @param {Actor|null} target
 * @returns {boolean}
 */
const coupOnPinned = (actor, preset, target) => coupAllowed({
	helpless: false,
	trick: Boolean(preset?.coupPinned) && actorRules(actor).some((rule) => rule.ref === preset.coupPinned && rule.coupPinned) && pinning(actor, target),
	guarded: Boolean(target?.system?.featEffects?.coupNeedsHelpless)
});

/**
 * Whether a feat's trick may be made against the target: one with `against` needs a target with one of those
 * statuses (One Finger's flat-footed opponent, p190). With no target, the player may still pick it.
 * @param {object} trick
 * @param {Actor|null} target
 * @returns {boolean}
 */
const trickFitsTarget = (trick, target) => !trick.against?.length || !target || trick.against.some((status) => hasCondition(target, status));

/**
 * The count an adjacent target's Dueling Mastery takes from an attacker who misses them (p180), for the card.
 * @param {Actor|null|undefined} target
 * @param {boolean} adjacent
 * @returns {{missedInitiative?: {value: number, label: string}}}
 */
function missedInitiativeOf(target, adjacent) {
	const value = target?.system?.featEffects?.missedInitiative;
	if (!adjacent || !(value < 0)) return {};
	const label = actorRules(target).find((rule) => rule.kind === "effect" && rule.key === "missedInitiative")?.name ?? "";
	return { missedInitiative: { value, label } };
}

/**
 * Roll an attack check's d20: a natural 20 One in a Million makes it (p51), or rolled twice keeping the better
 * (Million Dollar Skill, p82), whose card names both rolls as a check's does (`rolledTwice`, module/actions/check-feats.js).
 * @param {{attackNatural20?: boolean, attackTwice?: boolean}} effects The attack's rule effects.
 * @returns {Promise<{natural: number, roll: Roll, rolledTwice?: {kept: number, other: number}}>}
 */
async function rollAttackD20(effects) {
	if (effects.attackNatural20) return { natural: 20, roll: await new Roll("20").evaluate() };
	const roll = await new Roll("1d20").evaluate();
	if (!effects.attackTwice) return { natural: roll.total, roll };
	const second = await new Roll("1d20").evaluate();
	const kept = keptNatural(roll.total, second.total);
	return { natural: kept.natural, roll: kept.keptSecond ? second : roll, rolledTwice: { kept: kept.natural, other: kept.other } };
}

/**
 * Whether sneak attack dice apply against a target whatever the flanking:
 * it's flat-footed, helpless or vulnerable (p341).
 * @param {Actor} actor
 * @returns {boolean}
 */
const targetOpen = (actor) => ["flatFooted", "helpless", "vulnerable"].some((status) => hasCondition(actor, status));

/**
 * Show only the attack dialog's fields the chosen action and trick use, and
 * hide a section left with none. Hidden fields are disabled too, so they're
 * neither submitted nor validated. A trick only goes with a Standard Attack.
 * @param {HTMLElement} root
 */
function toggleAttackFields(root) {
	const action = root.querySelector("[name=action]")?.value;
	// A feat's trick may go with an action besides a Standard Attack, such as a Kick (module/rules/feat-rules.js).
	const trickSelect = root.querySelector("[name=trick]");
	const trickActions = trickSelect?.closest("[data-show-action]")?.dataset.showAction.split(" ") ?? ["standardAttack"];
	const trick = trickActions.includes(action) ? trickSelect?.value : "none";
	// Firing into or out of melee only matters to a melee weapon once it's thrown (p303, p330).
	const thrown = Boolean(root.querySelector("[name=thrown]")?.checked);
	for (const element of root.querySelectorAll("[data-show-action], [data-show-trick], [data-show-thrown]")) {
		const { showAction, showTrick, showThrown } = element.dataset;
		const shown = (!showAction || showAction.split(" ").includes(action)) && (!showTrick || showTrick.split(" ").includes(trick))
			&& (showThrown === undefined || thrown);
		element.hidden = !shown;
		for (const field of element.querySelectorAll("input, select")) field.disabled = !shown;
	}
	for (const fieldset of root.querySelectorAll("fieldset[data-toggled]")) {
		fieldset.hidden = ![...fieldset.children].some((child) => child.tagName !== "LEGEND" && !child.hidden);
	}
}

/**
 * Where the user's target stands for a club attack (This… is my Boom Stick!, p185; M90): whether anyone is targeted,
 * and whether they're in the attacker's melee reach.
 * @param {Actor} actor
 * @param {{token: Token, actor: Actor}|null} target
 * @param {(target: {token: Token, actor: Actor}) => import("./situation.js").TargetSituation} situationOf The attack's.
 * @returns {{targeted: boolean, inReach: boolean}}
 */
function clubReach(actor, target, situationOf) {
	if (!target) return { targeted: false, inReach: false };
	const situation = situationOf(target);
	const { reach } = weaponSituation(situation, { qualityList: [], trained: true, kind: "melee", size: actorSize(actor) }, null);
	return { targeted: true, inReach: inReach(situation.distance ?? 0, situation, { reach, melee: true }) };
}

/**
 * Ask for, roll and post an attack.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.weapon] An owned weapon's id; null for unarmed.
 * @param {"attack"|"subdue"|"disarm"|null} [options.command] A trained animal's command (p448–453): subdue turns its
 *   damage to subdual, and disarm makes a Disarm action, an opposed check with no DC and 2 more error range (p358).
 * @param {{action?: string, trick?: string, finalFrom?: string, suppressed?: boolean, penalty?: number, penaltyName?: string}|null} [options.preset]
 *   Choices to open the dialog with, such as the final attack a move through suppressive fire draws; `suppressed` when
 *   the target has been suppressed already (module/actions/suppression.js); `penalty` what the final attack takes
 *   (a critical Trip's −4, p363; module/actions/maneuvers.js); `trick` a feat's trick whose move came first
 *   (module/actions/style-moves.js); `coupPinned` the grapple trick's ref that allows a Coup de Grace on an opponent pinned,
 *   with `time` its action's (Death Grip, Back Breaker, p190–191; M110).
 * @param {{contest: object, action: "disarm"|"disarmResist", modifiers: object[], free?: boolean}|null} [options.opposed]
 *   One side's check of an opposed Disarm, linked to its contest card (module/actions/disarm.js, p358): no target or DC,
 *   each side's bonuses for two hands and Size, and no action charged when `free`.
 * @param {{triggers: string[], directional: boolean, kit: boolean}|null} [options.charge] Setting an explosive
 *   (module/actions/explosives.js, p314): a 1-minute check against no target, −4 without a demolitions kit.
 * @param {boolean} [options.gadget=false] A gadget weapon's attack whose Mechanism's use is already spent
 *   (module/actions/gadgets.js).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollAttack(actor, { weapon: weaponId = null, command = null, preset = null, opposed = null, charge = null, gadget = false } = {}) {
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	// Dazed, stunned and unconscious characters take no actions (p342–344).
	if (!canAct(actor)) return null;
	// A paralyzed character, or a terrified one with nowhere to run, makes no attack at all (p344).
	// Terrified with nowhere to flee on the map (p344, module/actions/map-reading.js).
	const cornered = isCornered(actor);
	const ruledOut = attackBlock(actor.system.conditionEffects, null, { cornered });
	if (ruledOut) return warn(`spycraft.combat.${ruledOut}`, { name: actor.name });
	const owned = weaponId ? actor.items.get(weaponId) : null;
	// A favored weapon set aside for the mission is out of reach (Favored Gear, p199; M92; the gear data model's setAside).
	if (owned?.system.setAside) {
		warn("spycraft.ownGear.asideRefused", { name: owned.name });
		return null;
	}
	const from = actorToken(actor)?.object;
	// What the map and the round say of a target, worked out once for it, for the club question and the dialog both.
	const situations = new Map();
	const situationOf = (target) => {
		const key = target?.token.id ?? "";
		if (!situations.has(key)) situations.set(key, targetSituation(actor, target, from));
		return situations.get(key);
	};
	// This… is my Boom Stick!: a readied shotgun may club an opponent in reach, as a heavy club (p185; M90).
	const way = owned && !preset && !opposed && !charge && !command
		? await fireOrClub(actor, owned, () => clubReach(actor, currentTargets()[0] ?? null, situationOf)) : "fire";
	if (!way) return null;
	const weapon = way === "club" ? clubStandIn(actor, owned) : owned;
	const system = weapon?.system;
	const category = system?.category ?? "unarmed";
	const kind = attackKind(category);
	// An explosive is set rather than attacked with (p314).
	if (category === "explosive" && !charge) {
		const { setCharge } = await import("../explosives.js");
		return setCharge(actor, weapon, rollAttack);
	}
	// A gadget's Attack Mechanism spends its use first, and a blast destroys the gadget after (p281).
	if (category === "gadget" && !gadget) {
		const { fireGadgetWeapon } = await import("../gadgets.js");
		return fireGadgetWeapon(actor, weapon, rollAttack);
	}
	const modes = system?.fireModes ?? [];
	// The round loaded may print its own error/threat and qualities, and has rules of its own (p322–323).
	const profile = ammoProfile(actor, weapon);
	// The round's effects, joined after the dialog by the feats' and abilities' (module/actions/feat-rules.js).
	let effects = profile.effects;
	const qualityList = [...(system?.qualityList ?? []), ...parseQualities(profile.qualities ?? "")];
	const has = (code) => qualityList.some((quality) => quality.code === code);
	const { sighted, outOfSight, allowed } = fireBasics(actor, weapon, qualityList);
	const indirectCapable = Boolean(outOfSight);
	// A mortar has no direct fire to choose (p302, p316).
	const indirectOnly = indirectCapable && (!sighted.allowed || firesOnlyIndirect(category));
	if (!allowed) return warn("spycraft.attack.trainedOnly", { weapon: weapon.name });
	// An underbarrel launcher fires only mounted on its rifle, or alone with its detachable stock fitted (p272, p312; M119).
	if (system?.mayFire === false) return warn("spycraft.attack.underbarrelOnly", { weapon: weapon.name });
	// A duckbill fed anything but shot, flechette or rock salt: the attack fails, it's destroyed and the gun saves (p318; M119).
	if (wrongAmmo(system?.quirks?.ammoOnly, profile.kind, weapon?.name)) return duckbillMisfire(actor, weapon, profile);
	const ammoRanges = profile.errorThreat ? parseErrorThreat(profile.errorThreat) : { error: null, threat: null };
	// An agent's shots are counted (p225, p356); an empty weapon can't Autofire, Strafe or burst.
	const ammo = tracksAmmo(actor, weapon) ? system.ammoState : null;
	const loaded = ammo ? ammo.loaded : Infinity;
	// What the weapon is, for feats and abilities that change the dialog's choices before it opens.
	const weaponContext = {
		...weaponDescriptor(system, weapon?.name ?? "", weapon?.id ?? null, { category, qualityList }),
		// A weapon not drawn yet is drawn before the attack (p358), so it's readied by the time it's made.
		readied: true, improvised: undefined
	};
	const roller = rollerContext(actor);
	// The attacker's rules, the vehicle they're aboard's among them (aboardVehicleRules), read once until the dialog
	// closes and once again after.
	const dialogRules = actorRules(actor);
	// Qualities the attacker's rules lend the weapon whatever the attack count from the dialog on, such as Finesse
	// Basics' finesse on a 1-handed melee weapon (p180), so its box shows and feats that need it see it.
	const lentEarly = weapon ? parseQualities(lentQualities(dialogRules, weaponContext).join(", ")) : [];
	if (lentEarly.length) {
		qualityList.push(...lentEarly);
		weaponContext.qualities = qualityList.map((quality) => quality.code);
	}
	// By action, worked out once each: the dialog asks again whenever a choice changes.
	const effectsByAction = new Map();
	const earlyEffects = (action) => {
		if (!effectsByAction.has(action)) {
			effectsByAction.set(action, rollRules(actor, "attack", { ...roller, weapon: weaponContext, action }, { scope: "attack", rules: dialogRules }).effects);
		}
		return effectsByAction.get(action);
	};
	// Rock and Roll! makes each volley 2 shots, so the shots left reach further (p184).
	const autofireScale = earlyEffects("autofire").shotScale ?? 1;
	const strafeScale = earlyEffects("strafe").shotScale ?? 1;
	const volleyLimit = ammo ? maxVolleys(Math.floor(ammo.loaded / autofireScale + 1e-9), has("GAT")) : AUTOFIRE.maxVolleys;
	// Trick Shot's hurled Strafe uses its shots in all, so any square in reach may be strafed (p185).
	const strafeShots = earlyEffects("strafe").strafeShots;
	const squareLimit = strafeShots ? (loaded >= strafeShots ? STRAFE.maxSquares : 0)
		: ammo ? maxSquares(Math.floor(ammo.loaded / strafeScale + 1e-9)) : STRAFE.maxSquares;
	// A Disarm's opposed check and a charge's setting check are made against no target, range or cover, and draw
	// nothing first (p314, p358). A Disarm chosen in the dialog is still aimed at its target until its contest starts.
	const untargeted = Boolean(opposed || charge);
	const targets = untargeted ? [] : currentTargets();
	const target = targets[0] ?? null;
	// Caltrops attack a square, never a character (p307): with someone targeted, the user clears the target first.
	if (target && earlyEffects("standardAttack").squareOnly) return warn("spycraft.weaponHandling.squareOnly", { weapon: weapon.name });
	// Gladiators: no one interrupts a Stand Off (p409). The GC may still allow it.
	if (interruptsStandOff(actor, target?.actor)) {
		warn("spycraft.standOff.noInterrupt", { name: target.token.name });
		if (!game.user.isGM) return null;
	}
	// A target this attacker may not attack for a while: Terminally Harmless fooled them (p76; M86), or they Clobbered it
	// this round (p178; M90). The GC may still allow it.
	if (attackBarred(actor, target)) return null;
	// A self-guided weapon must lock on first and can't take on anything smaller than Large (p302).
	const guidance = weapon ? selfGuidance(qualityList) : null;
	if (tooSmallToGuide(guidance, target?.actor)) {
		warn("spycraft.attack.selfGuidedTooSmall", { name: target.token.name });
		if (!game.user.isGM) return null;
	}
	// Radar can't pick a ground vehicle out of the clutter, and only sonar finds anything by sonar (p293).
	if (guidedBlind(guidance, target?.actor)) {
		warn("spycraft.attack.guidanceBlind", { name: target.token.name });
		if (!game.user.isGM) return null;
	}
	const lock = guidance && target ? findLock(actor, weapon, target.actor) : null;
	// An area attack with no one targeted is thrown or fired at a spot on the map, aimed before the check;
	// that gives its distance, and where a hit goes off or a miss deviates from (p331, p345, p348).
	const areaDamage = !target && !untargeted && weapon ? standardDamage(actor, weapon) : null;
	const aimSpot = areaDamage?.area?.kind ? await aimArea(weapon.name, areaDamage.area, areaDamage.formula) : null;
	// What the map and the round already say, for the dialog to start from; the player may change any of it.
	const situation = situationOf(target);
	const aimFeet = aimSpot ? distanceBetween(from, aimSpot) : null;
	const distance = situation.distance ?? aimFeet;
	const { aimed, chase } = situation;
	// Reach quality adds its feet (p304); flanking needs a teammate opposite, or hiding (p343–344).
	const { reach, melee, flanks } = weaponSituation(situation, { qualityList, trained: sighted.trained, kind, size: actorSize(actor) }, target);
	const armor = combatOf(target?.actor);
	const firearm = kind === "firearm";
	// A Disarm's opposed check, a commanded Disarm (p448, p358) and a charge's setting check have one action each.
	const fixedAction = opposed ? (opposed.action === "disarm" ? "disarm" : "standardAttack") : command === "disarm" ? "disarm" : charge ? "setCharge" : null;
	// An animal takes only some actions and tricks (p447).
	const asAnimal = (action) => animalMay(actor, action, { firearm });
	// Tricks that let a Coup de Grace be made on a sprawled target (Curb Stomp, p187).
	const coupTricks = fixedAction ? [] : availableTricks(dialogRules, { kind, action: "coupDeGrace" }).filter((rule) => rule.coupSprawled);
	// Feats' and class abilities' tricks for this weapon's group, with the actions each goes with (p178), and only those
	// the target suits (One Finger's flat-footed opponent, p190).
	const featTricks = fixedAction ? [] : availableTricks(dialogRules, { kind, action: null }).filter((rule) => trickFitsTarget(rule, target?.actor ?? null));
	// A weapon made for grapples, whatever its hands (a garrote, p305; M90).
	const grappleWith = Boolean(earlyEffects("grapple").grappleWith);
	// A weapon that grapples only by a trick made with the Grapple action, any melee weapon's Clobber (p178; M90), starts
	// that action with the trick picked.
	const trickToGrapple = weapon && system.hands !== 1 && !grappleWith ? featTricks.find((rule) => trickActionsOf(rule).includes("grapple")) ?? null : null;
	const actions = fixedAction ? [fixedAction] : ATTACK_ACTIONS.filter((action) => {
		if (!asAnimal(action)) return false;
		if (action === "autofire") return modes.includes("F") && volleyLimit > 0;
		// Trick Shot strafes with a hurled weapon (p185), and Steel Rain lays down fire with one (p184).
		if (action === "strafe") return ((firearm && modes.includes("F")) || Boolean(earlyEffects("strafe").strafeMode)) && squareLimit > 0;
		if (action === "suppressiveFire" || action === "coverFire") {
			return (firearm || Boolean(earlyEffects(action).layDownFire)) && loaded >= shotsUsed({ action });
		}
		// A feat's or ability's final attack may be made with any weapon (Combat Instincts, Mobile Offense, p174, p177);
		// Cover Fire's and Suppressive Fire's come from a firearm, or a hurled weapon with Steel Rain (p184).
		if (action === "finalAttack") return (firearm || preset?.finalFrom === "feat" || Boolean(earlyEffects(action).layDownFire)) && loaded >= 1;
		if (action === "kick" || action === "pummel") return kind === "unarmed";
		// Curb Stomp makes one unarmed on a target who's only sprawled (p187).
		if (action === "coupDeGrace") {
			return !target || coupDeGraceAllowed(target.actor) || coupTricks.some((trick) => coupOnSprawled(trick, target.actor)) || coupOnPinned(actor, preset, target.actor);
		}
		// Unarmed, or holding a 1-handed weapon (p359); a garrote, or any melee weapon to Clobber with (p305, p178).
		if (action === "grapple") return !weapon || system.hands === 1 || grappleWith || Boolean(trickToGrapple);
		return true;
	});
	const standardEffects = earlyEffects("standardAttack");
	const tricks = fixedAction ? [] : ATTACK_TRICKS.filter((trick) => {
		if (trick !== "none" && !asAnimal(trick)) return false;
		// Revolver Basics and Steel Rain let weapons without it fire a Burst (p184).
		if (trick === "burst") return (modes.includes("B") || Boolean(standardEffects.burstMode)) && loaded >= shotsUsed({ trick });
		if (trick === "bounce") return kind === "hurled" || Boolean(standardEffects.bounceMode);
		return true;
	});
	const trickActions =[...new Set(["standardAttack", ...featTricks.flatMap(trickActionsOf)])].join(" ");
	const strength = actor.system.attributes.str.value;
	// Strafe's chain of squares, nearest target first; empty squares between count too (p362–363).
	const chain = targets.map((entry) => ({ ...entry, distance: distanceBetween(from, entry.token) ?? 0 }))
		.sort((a, b) => a.distance - b.distance)
		.map((entry, index) => ({ ...entry, square: index + 1 }));
	if (target && hiddenFrom(target.actor, actor)) warn("spycraft.attack.targetHidden", { name: target.token.name });
	// Feats' and class abilities' rules (module/actions/feat-rules.js): those the dialog can't decide are boxes.
	// How far past the attacker's Reach a melee target stands, edge to edge on the map (Dueling Basics, p180; M74).
	const gapAt = (feet) => (melee && target && feet > 0 ? reachGap(feet === situation.distance && situation.edge != null ? situation.edge : feet, reach) : undefined);
	const attackContext = {
		...roller, weapon: weaponContext, aimed, braced: actor.statuses.has("braced"),
		target: target ? { ...targetContext(target.actor, actor, dialogRules), flanked: flanks, reachGap: gapAt(distance) } : undefined
	};
	const offeredRules = new Map([
		...rollRules(actor, "attack", attackContext, { scope: "attack", rules: dialogRules }).offered,
		...rollRules(actor, "damage", attackContext, { rules: dialogRules }).offered
	].map((entry) => [entry.ref, entry]));
	const featToggles = ruleToggles(actor, [...offeredRules.values()]);
	// The target's rules that may make their cover ¼ better and can't be told, asked too: ticked to start with when likely
	// (Aquatic Training, Home Turf, p208–209; M89).
	const coverToggles = target ? ruleToggles(target.actor, situation.coverRules.offered) : [];
	// Tradeoffs the player may take on this attack: a penalty for damage (All-Out Attack, Bullseye).
	// No Quarter gives up sneak attack dice, as many as the character has (p197).
	const sneakHeld = (actor.system.sneakAttack ?? 0) + (standardEffects.sneakDice ?? 0);
	const tradeoffs = dialogRules.filter((rule) => rule.kind === "tradeoff" && matchWhen(rule.when, attackContext) !== false && (rule.trade !== "sneak" || sneakHeld > 0))
		.map((rule, index) => ({ index, ref: rule.ref, name: rule.name, text: rule.text, max: rule.trade === "sneak" ? Math.min(rule.max, sneakHeld) : rule.max, rule }));

	// Adjusted fire's morale on this target so far (p302).
	const adjustedMorale = indirectCapable ? adjustFireBonus(adjustmentsOn(actor, target?.actor), actor.system.attributes?.wis?.mod ?? 0) : 0;
	// Fluid Initiative an attack costs (Table 5.2, p304, p349, p357, p360): the dialog's preview and the attack made
	// both ask here, with the rules' effects known at the time.
	const fluidFor = ({ action, trick, twoHands, indirect }, ruleEffects) => attackFluid({
		action, trick, twoHands, effects: ruleEffects,
		tactical: isTactical(category, indirect),
		untrained: !(indirect ? outOfSight : sighted)?.trained && firstUntrainedUse(actor, weapon?.id ?? UNARMED),
		slowAttack: has("SLA"),
		massive: has("MAS") ? massiveFluid(actor.system.attributes.str.mod) : 0,
		// Manual action costs nothing on the first attack since a reload (p304; M81).
		manual: manualCost(weapon)
	});
	// What the choices so far would cost the count, shown as the player picks; only in a fight does it cost anything.
	// Feats that waive a cost are read for the action chosen; boxes ticked in the dialog are counted once it closes.
	const costLine = (root) => {
		const value = (name) => root.querySelector(`[name=${name}]`);
		const action = value("action")?.value ?? "standardAttack";
		const trickSelect = value("trick");
		return fluidCostLine(actor, fluidFor({
			action,
			trick: trickSelect && !trickSelect.disabled ? trickSelect.value : "none",
			twoHands: Boolean(value("twoHands")?.checked) && system?.hands === 1,
			indirect: indirectOnly || (indirectCapable && Boolean(value("indirect")?.checked))
		}, { ...effects, ...earlyEffects(action) }));
	};
	const fighting = inCombat(actor);
	const showCost = (root) => {
		const hint = root.querySelector("[data-initiative-cost]");
		if (!hint || !fighting) return;
		const line = costLine(root);
		hint.textContent = line;
		hint.hidden = !line;
	};
	const form = await formDialog("attack", {
		// Sneak attack dice the feats give, for a target that's flanked or can't defend itself (p341). An ambush's in the
		// surprise round it opened, against anyone, are a rule's (sneakDice, module/actions/ambush.js, p170).
		sneak: target && (flanks || targetOpen(target.actor)) ? actor.system.sneakAttack ?? 0 : 0,
		weapon: weapon?.name ?? t("spycraft.attack.unarmed"),
		target: target?.actor.name ?? "",
		aimedAt: aimSpot ? t("spycraft.attack.aimedAt", { feet: aimFeet ?? "?" }) : "",
		distance: distance ?? "",
		chaseRange: chase ? t("spycraft.attack.chaseRange", chase) : "",
		ranged: kind !== "melee" && kind !== "unarmed",
		melee: kind === "melee",
		oneHanded: system?.hands === 1,
		twoHanded: system?.hands === 2,
		finesse: has("FIN") && sighted.trained,
		convertible: kind === "unarmed" || kind === "melee" || kind === "hurled",
		actionOptions: actions.map((action) => ({ value: action, label: t(`spycraft.attack.actions.${action}`) })),
		trickOptions: [
			...tricks.map((trick) => ({ value: trick, label: t(`spycraft.attack.tricks.${trick}`) })),
			...featTricks.map((rule) => ({ value: rule.key, label: `${rule.text} (${rule.name})` }))
		],
		trickActions,
		bounce: tricks.includes("bounce"),
		armorOptions: ["", "P", "M", "F"].map((type) => ({ value: type, label: type ? t(`spycraft.armorTypes.${type}`) : t("spycraft.attack.noArmor") })),
		// A Cheap Shot's weakness, chosen before the attack (p357).
		weaknessOptions: CHEAP_SHOT_WEAKNESSES.map((key) => ({ value: key, label: t(key === "speed" ? "spycraft.agent.speed" : `spycraft.attributes.${key}`) })),
		// A vehicle Called Shot takes −6 (p292), moderate armor's penalty.
		armor: target?.actor.type === "vehicle" ? "M" : armor.armorType,
		helmet: armor.helmet,
		coverOptions: coverOptions(),
		modifierFields: modifierFields(["discretionary", "gear", "morale", "unnamed"]),
		untrained: !sighted.trained,
		// Out of sight, the attack is made with Indirect (p302); the hint says whether that's trained.
		indirect: indirectCapable,
		// A self-guided weapon's lock-on check, and whether it's locked on already (p302).
		selfGuided: Boolean(guidance),
		lockedOn: Boolean(lock),
		// Adjusted fire's morale on this target so far (p302).
		adjusted: adjustedMorale,
		indirectOnly,
		indirectUntrained: Boolean(outOfSight && !outOfSight.trained),
		ammoLine: ammo ? t("spycraft.attack.ammoLoaded", { loaded: ammo.loaded, capacity: ammo.capacity, code: ammo.code }) : "",
		ammoName: profile.item?.name ?? "",
		maxVolleys: Math.max(1, volleyLimit),
		firearm,
		strafe: actions.includes("strafe"),
		maxSquares: Math.max(1, squareLimit),
		squares: Math.max(1, Math.min(squareLimit, chain.length || 1)),
		// Each Strafe target keeps its own distance and cover (p347, p349).
		chain: chain.map((entry) => ({ id: entry.token.id, name: entry.token.name, square: entry.square, distance: entry.distance || "" })),
		finalOptions: Object.keys(FINAL_ATTACK).map((key) => ({ value: key, label: t(`spycraft.attack.finalFrom.${key}`) })),
		// An item the target carries, which a Standard Attack may aim at instead (p331; M117).
		aimItems: target && !opposed && !charge ? carriedItems(target.actor).map((item) => ({ value: item.id, label: item.name })) : [],
		actionSelected: actions.includes(preset?.action) ? preset.action : fixedAction ?? "standardAttack",
		finalSelected: preset?.finalFrom ?? "",
		// A trick chosen already, such as one whose move was made first (module/actions/style-moves.js, M69).
		trickSelected: preset?.trick && featTricks.some((rule) => rule.key === preset.trick) ? preset.trick : "none",
		// Accurate doubles an attack's boosting dice (p51, p65); the box covers other sources.
		accurate: doublesDice(actor.system.doubledDice, { attack: true }),
		grappling: isGrappling(actor),
		matchGrade: Boolean(effects.matchGrade),
		aimed,
		braced: actor.statuses.has("braced"),
		flanks,
		// A target that can't be flanked (p84, p86) leaves the box off, and it can't be ticked.
		unflankable: situation.unflankable,
		// Firing into melee, or while in it (p330), as the tokens stand.
		intoMelee: situation.intoMelee,
		outOfMelee: situation.outOfMelee,
		// A hostage gives ½ cover (p344); walls between the two give what the map shows (p347).
		coverSelected: situation.coverStep,
		coverToggles,
		featToggles,
		tradeoffs,
		// A Disarm's opposed check and a charge's setting check ask nothing of a target, its range or its cover.
		limited: untargeted,
		// A weapon found with Table 5.12 is improvised (p349).
		improvisedSelected: isImprovised(weapon),
		// A weapon not in hand is drawn first, which takes its own action (p358).
		drawFirst: !untargeted && !readyToUse(weapon),
		// A 2-handed weapon held beside another, or in the one hand a broken or maimed arm leaves (Table 5.5, p334), is used
		// one-handed, at −4 (p349).
		oneHandSelected: system?.hands === 2 && heldOneHanded({ id: weapon.id, hands: 2 }, drawnWeapons(actor).map((item) => ({ id: item.id, hands: item.system.hands })),
			handsFor(actor.system.injuries)),
		charge: charge ? {
			triggers: charge.triggers.map((trigger) => ({ value: trigger, label: t(`spycraft.explosives.triggerNames.${trigger}`) })),
			timer: charge.triggers.includes("timer"),
			rounds: SETTING.rounds,
			directional: charge.directional,
			directions: COMPASS.map((angle, index) => ({ value: angle, label: t(`spycraft.explosives.directions.${index}`) })),
			noKit: !charge.kit
		} : null
	}, t(charge ? "spycraft.explosives.setTitle" : "spycraft.attack.title", { weapon: weapon?.name ?? t("spycraft.attack.unarmed") }), {
		icon: "fa-solid fa-crosshairs",
		render: (event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-attack-dialog");
			if (!root) return;
			// The Grapple action starts with the trick a weapon grapples by picked (Clobber, p178; M90).
			const pickTrickToGrapple = () => {
				const select = root.querySelector("[name=trick]");
				if (trickToGrapple && select && root.querySelector("[name=action]")?.value === "grapple") select.value = trickToGrapple.key;
			};
			pickTrickToGrapple();
			toggleAttackFields(root);
			showCost(root);
			root.addEventListener("change", (change) => {
				if (["twoHands", "indirect"].includes(change.target.name)) showCost(root);
				if (!["action", "trick", "thrown"].includes(change.target.name)) return;
				if (change.target.name === "action") pickTrickToGrapple();
				toggleAttackFields(root);
				showCost(root);
				dialog.setPosition({ height: "auto" });
			});
		}
	});
	if (!form) return null;

	// An indirect fire attack targets a square; relayed by a forward observer, it's capped at their Tactics result (p302).
	const indirect = indirectOnly || (indirectCapable && Boolean(form.indirect));
	const basics = indirect ? outOfSight : sighted;
	if (!basics.allowed) return warn("spycraft.attack.trainedOnly", { weapon: weapon.name });
	const observer = forwardObserver(indirect ? num(form.observer) : 0);
	// A lock-on check fires nothing; a shot without a lock takes −20 (p302).
	const lockCheck = Boolean(guidance && form.lockOn && target);
	const guide = guidance ? SELF_GUIDANCE[guidance] : null;
	if (!observer.allowed) return warn("spycraft.attack.observerFailed");
	const action = actions.includes(form.action) ? form.action : "standardAttack";
	// A held character may only try to break free; a bound one can still kick (p342, p344, p360).
	const limited = attackBlock(actor.system.conditionEffects, action, { cornered });
	if (limited) return warn(`spycraft.combat.${limited}`, { name: actor.name });
	// A nauseated character makes 1 final attack a round (p344).
	const finalSpent = finalAttackBlock(actor, action);
	if (finalSpent) return warn(finalSpent.key, finalSpent.data);
	// An enraged character attacks the nearest opponent with lethal damage, taking no option that costs the attack
	// (p343). A player is stopped; the GC is told, and may go on.
	const rage = rageBlock(actor, {
		target: untargeted ? null : target,
		subdual: convertsToSubdual({ action, command, convert: Boolean(form.convert), types: weapon ? parseDamage(profile.damage ?? system.damageText ?? system.damage).types : ["lethal"] }),
		trick: action === "standardAttack" ? form.trick ?? "none" : "none",
		penalty: tradeoffs.some((tradeoff) => tradeoff.rule.trade !== "sneak" && num(form[`tradeoff-${tradeoff.index}`]) > 0)
	});
	if (rage) {
		warn(rage.key, rage.data);
		if (!game.user.isGM) return null;
	}
	const featTrick = featTricks.find((rule) => rule.key === form.trick && trickActionsOf(rule).includes(action)) ?? null;
	const trick = (action === "standardAttack" && tricks.includes(form.trick)) || featTrick ? form.trick : "none";
	// A trick made on a teammate rather than an opponent (Vitalize, p189; M74). The GC may go on.
	if (featTrick?.allies && target) {
		const { isTeammate } = await import("../strikes.js");
		if (!isTeammate(actor, target.token)) {
			warn("spycraft.strikes.teammateOnly", { trick: featTrick.text, name: target.token.name });
			if (!game.user.isGM) return null;
		}
	}
	// Hurricane Kick: its kicks may go to other opponents the user targets within reach (p188; M74).
	let kickTargets = null;
	if (featTrick?.split && target) {
		const others = targets.slice(1).filter((entry) => inReach(distanceBetween(from, entry.token) ?? 0, situationOf(entry), { reach, melee }));
		const { splitKicks } = await import("../strikes.js");
		kickTargets = await splitKicks(featTrick, target, others);
		if (kickTargets === false) return null;
	}
	const mode = action === "autofire" || action === "strafe" ? "F" : trick === "burst" ? "B" : "S";
	// A Striker's spring wound since its reload, and an M2hB's Single-Shot fire every other round (p312–313; M81).
	const quirk = untargeted ? null : quirkBlock(actor, weapon, { mode, action });
	if (quirk) return warn(quirk.key, quirk.data);
	const feet = num(form.distance);
	// A Disarm needs an opponent holding a weapon (p358), known before any weapon is drawn for it.
	if (action === "disarm" && !opposed) {
		if (!target) return warn("spycraft.disarm.noTarget");
		if (!drawnWeapons(target.actor).length) return warn("spycraft.disarm.unarmed", { name: target.token.name });
	}
	// Cover Fire's opponent may not be engaged in melee (p358), as the dialog's box has it. The GC may go on.
	if (action === "coverFire" && target && form.intoMelee) {
		warn("spycraft.attack.coverFireMelee", { name: target.token.name });
		if (!game.user.isGM) return null;
	}
	// A weapon not in hand is drawn first, with its own action (p358); hands already full stop the attack.
	if (!untargeted && !(await readyForAttack(actor, weapon))) return null;
	// Cover Fire and Suppressive Fire make no attack check of their own (p358, p363).
	if (action === "coverFire" || action === "suppressiveFire") {
		return layDownFire(actor, weapon, action, { target, feet, category, strMod: actor.system.attributes.str.mod, effects, ammo, from, load: profile.load });
	}
	// A grapple is an opposed Athletics contest (p359), and so is a Clobber, its trick (p178; M90).
	if (action === "grapple") {
		const grappling = { target, weapon, distance: feet > 0 ? feet : distance, reach };
		const posted = featTrick?.clobber ? await startClobber(actor, grappling)
			: await startGrapple(actor, { ...grappling, convert: Boolean(form.convert), anyHands: grappleWith });
		// Grapple has the Proficiency tag: untrained, it takes the round, which nothing shortens (Table 5.15, p354).
		if (posted) await takeAction(actor, ACTIONS.grapple.time, { untrained: !sighted.trained });
		return posted;
	}
	// Underwater, only unarmed, melee and explosive attacks can be made without special gear (p351).
	const standing = attackerStanding(actor);
	const { underwater } = standing;
	if (barredUnderwater(underwater, kind) && !game.user.isGM) return warn("spycraft.attack.underwaterKind");
	// A Coup de Grace needs a helpless target within reach (p358).
	// Curb Stomp may make it on a target who's only sprawled (p187).
	if (action === "coupDeGrace" && (!target || !(coupDeGraceAllowed(target.actor) || coupOnSprawled(featTrick, target.actor) || coupOnPinned(actor, preset, target.actor)))) {
		return warn(coupTricks.length ? "spycraft.styleMoves.coupNeedsSprawled" : "spycraft.attack.coupNeedsHelpless");
	}
	// In a grapple, the only action besides free ones is the grapple check (p359).
	if (isGrappling(actor)) ui.notifications.info(t("spycraft.grapple.onlyChecks", { name: actor.name }));
	// Strafe: each target's square along the chain, as the player set them, and squares enough to reach the last.
	const strafed = action === "strafe" ? chain.map((entry) => ({
		...entry,
		square: Math.max(1, Math.trunc(num(form[`square-${entry.token.id}`])) || entry.square),
		distance: num(form[`distance-${entry.token.id}`]) || entry.distance,
		cover: COVER[num(form[`cover-${entry.token.id}`])]?.defense ?? 0
	})).sort((a, b) => a.square - b.square) : [];
	if (action === "strafe" && !strafed.length) return warn("spycraft.attack.strafeNoTargets");
	const lastSquare = Math.max(0, ...strafed.map((entry) => entry.square));
	if (lastSquare > squareLimit) return warn("spycraft.attack.strafeTooFar", { squares: squareLimit });
	const volleys = action === "autofire" ? Math.max(1, Math.min(volleyLimit, Math.trunc(num(form.volleys)) || 1))
		: action === "strafe" ? Math.max(lastSquare, Math.min(squareLimit, Math.trunc(num(form.squares)) || 1))
			: 1;
	// A weapon other than a firearm has no choice of where its final attack comes from: a feat's (p174–177).
	const chosenFinal = form.finalFrom ?? preset?.finalFrom;
	const finalFrom = action === "finalAttack" && Object.hasOwn(FINAL_ATTACK, chosenFinal) ? chosenFinal : null;
	const adjacent = inReach(feet, situation, { reach, melee });
	// In a square next to the target, whatever the Reach (pinned, prone and crouched, p344–345).
	const nextTo = inReach(feet, situation, { reach: 5, melee });
	// Melee, CQB or beyond (p329); gladiators bring CQB's edge in to 20 ft., gunmen out to 60 ft. (p409).
	const band = rangeBand(feet, { reach, cqb: cqbRangeOf(actor) });
	const thrown = kind === "melee" && form.thrown ? system?.hands ?? 1 : 0;
	const ranged = kind !== "melee" && kind !== "unarmed" || thrown > 0;
	// A Called Shot takes an Aim with a ranged weapon, or an adjacent target when unarmed or holding a readied melee weapon
	// (p357). The GC may go on.
	if (trick === "calledShot" && !(ranged ? Boolean(form.aim) : nextTo)) {
		warn(ranged ? "spycraft.attack.calledShotAim" : "spycraft.attack.calledShotAdjacent", { name: target?.token.name ?? "" });
		if (!game.user.isGM) return null;
	}
	// An overloaded character can't throw anything (Table 4.4, p220); a lighter load shortens the throw's increment.
	const load = actor.system.loadout?.carrying?.load ?? "light";
	if ((thrown > 0 || kind === "hurled") && thrownIncrement(1, load) === null) {
		warn("spycraft.attack.overloadedThrow", { name: actor.name });
		if (!game.user.isGM) return null;
	}
	// A Disarm (p358): an opponent in Reach, or CQB Range with a ranged weapon, who holds a weapon. Its contest card
	// goes first; this attack card is the acting side's check.
	let disarmContest = null;
	if (action === "disarm" && !opposed) {
		if (disarmInRange({ feet: feet > 0 ? feet : distance, ranged, reach, cqb: cqbRangeOf(actor) }) === false) {
			warn("spycraft.disarm.outOfRange", { name: target.token.name });
			if (!game.user.isGM) return null;
		}
		const started = await startDisarm(actor, {
			weapon, target: target.actor, targetName: target.token.name, ranged,
			twoHands: Boolean(form.twoHands && system?.hands === 1) || (system?.hands === 2 && !form.oneHand)
		});
		if (!started) return null;
		disarmContest = started.message;
		opposed = { contest: { message: started.message.id, side: "a", round: 1 }, action: "disarm", modifiers: started.modifiers };
	}
	// What the check is for, now any Disarm's contest has started: a Disarm's and a charge's meet no Defense, offer no
	// stand off, and their cards say so (module/actions/exposure-flags.js).
	const purpose = opposed ? "disarm" : charge ? "charge" : "attack";
	// The feats' and abilities' rules now the action, trick and range are known; their effects join the round's.
	const ticked = tickedRules(form, featToggles);
	// The range as the round alone leaves it, for gear that works within so many feet or increments (a laser or red dot
	// sight, p319–320), and the round's kind (a duckbill's shot, p318).
	// A bomb's increment is the carrying aircraft's MPH (p299; M119).
	const mph = carrierMph(actor, weapon);
	const early = weaponRange(system, category, { thrown, strMod: actor.system.attributes.str.mod, effects: profile.effects, load, mph });
	if (early.perMph && !early.increment) warn("spycraft.attack.bombNoSpeed", { weapon: weapon?.name ?? "" });
	// The flanking box, which a target that can't be flanked never lets count (p84, p86).
	const flanked = Boolean(form.flanking) && !situation.unflankable;
	// A weapon only "may gain" Finesse Basics' finesse (p180): with its box unticked, it goes without, and so keeps
	// what finesse would cost it (Sword Basics, p182).
	const declined = new Set(lentEarly.some((quality) => quality.code === "FIN") && !form.finesse ? ["FIN"] : []);
	if (declined.size) {
		qualityList.splice(0, qualityList.length, ...qualityList.filter((quality) => !declined.has(quality.code)));
		weaponContext.qualities = qualityList.map((quality) => quality.code);
	}
	const finalContext = {
		// The opponent's side of a Disarm is a Standard Attack made to resist it, as sure grip names it (p304).
		...attackContext, action: opposed?.action ?? action, trick, band, indirect, aimed: Boolean(form.aim) && action !== "finalAttack", braced: Boolean(form.brace),
		feet, increments: ranged && feet > 0 ? rangePenalty(feet, early.increment, early.step).increments : 1, ammo: profile.kind,
		weapon: { ...weaponContext, ranged, improvised: Boolean(form.improvised) },
		target: target ? { ...attackContext.target, flanked, adjacent, reachGap: ranged ? undefined : gapAt(feet > 0 ? feet : distance) } : undefined
	};
	const rules = actorRules(actor);
	const attackRules = rollRules(actor, "attack", finalContext, { ticked, scope: "attack", base: profile.effects, rules });
	const damageRules = rollRules(actor, "damage", finalContext, { ticked, rules });
	// Sneak attack dice given up for threat range (No Quarter, p197): only those the attack would deal (p341).
	let sneakGiven = 0;
	// As the damage reads them (module/actions/attack/damage.js): Bludgeon's converted lethal damage and Ranged Sneak
	// Attack's range increments keep them (p82, p195).
	const sneakJoins = sneakCounts({
		action, convert: Boolean(form.convert),
		toSubdual: convertedToSubdual(form, damageTypes(actor, { weapon, action, form, profile: { ...profile, effects: attackRules.effects }, qualities: qualityList, feet, command })),
		convertSneak: Boolean(attackRules.effects.convertSneak), far: ranged && band === "long", increments: finalContext.increments,
		reach: attackRules.effects.sneakIncrements ?? 0
	});
	const sneakDealt = sneakJoins ? Math.max(0, Math.trunc(num(form.sneak))) + (attackRules.effects.sneakDice ?? 0) : 0;
	// The tradeoffs taken: the penalty on the attack, the damage for it, and a miss that leaves the attacker flat-footed.
	for (const tradeoff of tradeoffs) {
		if (matchWhen(tradeoff.rule.when, finalContext) === false) continue;
		const amount = Math.max(0, Math.min(tradeoff.max, Math.trunc(num(form[`tradeoff-${tradeoff.index}`]))));
		if (!amount) continue;
		if (tradeoff.rule.trade === "sneak") {
			const given = Math.min(amount, sneakDealt - sneakGiven);
			sneakGiven += given;
			attackRules.threat += given;
			continue;
		}
		attackRules.modifiers.push({ label: "feat", name: tradeoff.name, value: -amount, ref: tradeoff.ref });
		damageRules.modifiers.push({ label: "feat", name: tradeoff.name, value: amount * (tradeoff.rule.damage ?? 1), ref: tradeoff.ref });
		if (tradeoff.rule.missFlatFooted) attackRules.effects.missFlatFooted = true;
	}
	// Flamethrower Basics' flamethrowers ignore the imprecise quality (p183).
	if (has("IMP") && !attackRules.effects.ignoreImprecise) Object.assign(attackRules.effects, IMPRECISE_EFFECTS);
	// A Cheap Shot that misses leaves the attacker flat-footed (p357).
	if (trick === "cheapShot" && !attackRules.effects.cheapShotSafe) attackRules.effects.missFlatFooted = true;
	// A melee attack past Reach: Dueling Basics' 5 ft. beyond it, once a round, leaves the attacker flat-footed on a miss
	// (p180); further out, or without it, the target is out of reach (p329). The GC may go on.
	const pastReach = purpose === "attack" ? finalContext.target?.reachGap ?? 0 : 0;
	if (pastReach > 0 && attackRules.effects.reachStretch >= pastReach) attackRules.effects.missFlatFooted = true;
	else if (pastReach > 0) warn("spycraft.strikes.outOfReach", { name: target.token.name, feet: pastReach });
	effects = attackRules.effects;
	// Battle Cry: an attack on a Grunt who let one loose this combat waits on the attacker's Will save first, and a
	// failure turns its lethal damage to subdual (p74; M109). Closing the save's dialog makes no attack.
	if (target && purpose === "attack") {
		const { battleCryAgainst } = await import("../class-play.js");
		const cried = await battleCryAgainst(actor, target.actor);
		if (cried === "closed") return null;
		if (cried === "daunted") {
			effects.damageTypes = dauntedTypes(damageTypes(actor, { weapon, action, form, profile: { ...profile, effects }, qualities: qualityList, feet, command }));
		}
	}
	// Qualities a feat gives the weapon, such as Axe Basics' armor-piercing (p178).
	if (effects.addQualities?.length) qualityList.push(...parseQualities(effects.addQualities.join(", ")).filter((quality) => !has(quality.code) && !declined.has(quality.code)));
	// A trick's or feat's saves on a hit (Haymaker's nausea, Eye Gouge's blindness…), and its reminders.
	const onHit = rules.filter((rule) => rule.kind === "onHit" && matchWhen(rule.when, finalContext) !== false)
		.map((rule) => ({ name: rule.name, text: rule.text, ...Object.fromEntries(ON_HIT_KEYS.filter((key) => rule[key]).map((key) => [key, rule[key]])) }));
	// A Cheap Shot's hit leaves the weakness picked before it (p357; module/actions/cheap-shot.js).
	if (trick === "cheapShot") {
		const weakness = CHEAP_SHOT_WEAKNESSES.includes(form.weakness) ? form.weakness : CHEAP_SHOT_WEAKNESSES[0];
		// Doubled with an unarmed attack (Submission Basics), worse against a vulnerable target (Crippling Strike), and again on
		// someone who has suffered one this scene (Submission Supremacy; p190, p196).
		onHit.push({
			name: t("spycraft.attack.tricks.cheapShot"), text: t("spycraft.cheapShot.onHit"), cheapShot: weakness, attacker: shownName(actor),
			...(effects.cheapShotDouble ? { doubled: true } : {}), ...(effects.cheapShotCrippling ? { crippling: true } : {}), ...(effects.cheapShotRepeat ? { repeat: true } : {})
		});
	}
	// A Coup de Grace knocks the target out, or lands a free critical that the target must survive (p358).
	const coup = action === "coupDeGrace" ? (COUP_DE_GRACE.modes.includes(form.coupMode) ? form.coupMode : "critical") : null;
	if (coup === "knockout") onHit.push({ name: t("spycraft.attack.actions.coupDeGrace"), text: t("spycraft.attack.coupKnockout"), status: "unconscious" });
	if (coup === "critical") {
		onHit.push({
			name: t("spycraft.attack.actions.coupDeGrace"), text: t("spycraft.attack.coupSave"),
			save: { key: COUP_DE_GRACE.save, dc: COUP_DE_GRACE.dc, consequence: "coupDeGrace" }
		});
	}

	const strMod = actor.system.attributes.str.mod;
	const campaign = activeCampaign();
	const { increment, limit: reachLimit, step } = weaponRange(system, category, { thrown, strMod, effects, load, mph });
	const incrementsTo = (distance) => (ranged && distance > 0 ? rangePenalty(distance, increment, step) : { penalty: 0, increments: 1 });
	const reachRange = incrementsTo(feet);
	if (ranged && outOfRange(reachRange.increments, increment, reachLimit)) warn("spycraft.attack.outOfRange");
	// A telescopic sight's increments an aimed shot ignores (p321); its rule holds only when the shot is aimed.
	const scoped = (range) => ({ ...range, penalty: scopedPenalty(range, effects.ignoredIncrements) });

	// A final attack gets nothing from Aim (p358, p363).
	const aim = Boolean(form.aim) && action !== "finalAttack";
	const twoHands = Boolean(form.twoHands) && system?.hands === 1;
	// A weapon with hang time fired 2 or more increments out makes its check rounds later (Table 4.79, p302).
	const delay = ranged && hasHangTime({ category, subCategory: system?.subCategory ?? "", indirect, name: weapon?.name ?? "" })
		? hangTime(reachRange.increments) : 0;
	// A terminal-guided attack must be aimed, and aimed again each round of its hang time (p302); the note counts those.
	const guided = isTerminalGuided(qualityList) ? { aimed: aim && action === "standardAttack", range: sightedRange(actor, reachRange.penalty), rounds: delay } : null;
	// Overheat: Full Auto fire in rounds running widens the error range until the weapon cools (p304).
	const overheats = has("OVH") && Boolean(weapon);
	const heatNow = { combat: game.combat?.started ? game.combat.id : "", round: game.combat?.started ? game.combat.round : 0, scene: epochs().scene };
	const heatError = overheats ? overheatError(system.heat, heatNow, ammoRanges.error ?? system?.errorRange ?? null) : 0;
	// Chaff and flares the target launched this round confuse thermal- and radar-guided missiles (p294).
	const confused = target?.actor.type === "vehicle" && confusedByCountermeasures(guidance, target.actor.system.countermeasures, roundKey())
		? COUNTERMEASURES_ERROR : 0;
	attackRules.modifiers.push(...installedModifiers(actor, weapon));
	// What a final attack takes, such as a critical Trip's −4 (p363).
	if (action === "finalAttack" && Number(preset?.penalty)) attackRules.modifiers.push({ label: "feat", name: preset.penaltyName ?? "", value: Math.trunc(Number(preset.penalty)) });
	// A bonus with the next attack on this target: a critical Feint's, or a beaten Taunt's or Threaten's (p359, p363).
	const nextBonus = target && purpose === "attack" ? nextAttackModifiers(actor, target.actor) : [];
	attackRules.modifiers.push(...nextBonus);
	// A teammate's Autofire Mastery hit on this target this round (p182).
	if (target && purpose === "attack" && ranged) attackRules.modifiers.push(...teamMarkModifiers(actor, target.actor));
	// A Disarm's bonuses for two hands and a bigger weapon (p358).
	for (const modifier of opposed?.modifiers ?? []) attackRules.modifiers.push({ label: "feat", name: modifier.name, value: modifier.value });
	// Setting a charge without a demolitions kit (p314).
	if (charge && !charge.kit) attackRules.modifiers.push({ label: "feat", name: t("spycraft.explosives.noKit"), type: "gear", value: SETTING.noKit });
	const assembled = assembleAttack({
		base: standing.combat.baseAttack,
		attributeMod: steadyAttributeMod(actor, basics.attribute, attackRules?.effects?.steadyAttack),
		basics,
		kind,
		qualities: qualityList,
		errorRange: ammoRanges.error ?? system?.errorRange ?? null,
		threatRange: ammoRanges.threat ?? system?.threatRange ?? null,
		action,
		trick,
		volleys,
		options: {
			// What the targeting readout's estimate adds up too (module/actions/attack-estimate.js).
			...attackOptions(actor, {
				system, category, kind, attribute: basics.attribute, ranged, adjacent, nextTo, target: target?.actor, distancePenalty: scoped(reachRange).penalty,
				guide, unlocked: Boolean(guidance && !lockCheck && !lock), guided, delay, rules: attackRules, chaseEdge: chase?.edge,
				choices: {
					action, aim, brace: Boolean(form.brace), braceArc: braceCovers(actor, target?.token),
					intoMelee: Boolean(form.intoMelee), outOfMelee: Boolean(form.outOfMelee),
					flanking: flanked, mode, twoHands, calculated: Boolean(form.calculated)
				}
			}, standing),
			oneHand: Boolean(form.oneHand) && system?.hands === 2,
			thrown,
			improvised: Boolean(form.improvised),
			convert: Boolean(form.convert),
			calledShot: { armor: form.armor ?? "", helmet: Boolean(form.helmet) },
			surfaces: num(form.surfaces),
			discretionary: num(form.discretionary),
			gear: num(form.gear),
			unnamed: num(form.unnamed),
			// Violent widens every threat range by 2 (p410).
			// A chase's Attack Advantage chosen more than once widens it too (p369).
			threatIncrease: num(form.threatIncrease) + campaign.attackThreat + attackRules.threat + (chase?.edge?.threat ?? 0),
			// All thumbs widens the error range of every attack made with a weapon (p448); clumsy after moving widens it
			// too (p448), and a Disarm's own +2 comes with its action (p358). Diurnal and nocturnal cost 4 in the wrong light (p449–450).
			errorIncrease: num(form.errorIncrease) + (weapon && actor.system.allThumbs ? ALL_THUMBS_ERROR : 0)
				+ standing.npc.errorIncrease + attackRules.error + heatError + confused
				+ (underwater && kind === "melee" ? UNDERWATER.meleeError : 0) + (underwater && kind === "explosive" ? UNDERWATER.explosiveError : 0)
				// A Shoddy Item event's, sabotage's and a fault's error range (p130, p405).
				+ (weapon?.system.addedError ?? 0)
				// A chase target's Defense Advantage chosen more than once widens the error range against it (p369).
				+ (chase?.edge?.error ?? 0)
				// A Black Cat's curse (p191).
				+ conditionCosts(actor.system.conditionEffects).error,
			// Both Guns Blazing takes a handgun's final attack penalty away (p86).
			finalPenalty: finalFrom && !effects.noFinalPenalty ? FINAL_ATTACK[finalFrom].penalty : 0,
			// Adjusted fire's morale with an indirect attack at the same target (p302).
			morale: num(form.morale) + (indirect ? adjustedMorale : 0)
		}
	});

	// Flamethrower Basics and Rock and Roll! use fewer shots, rounded up (p183–184).
	if (effects.shotScale && effects.shotScale !== 1) assembled.shots = Math.ceil(assembled.shots * effects.shotScale - 1e-9);
	// Trick Shot's Strafe with a hurled weapon uses 1 shot however many squares it crosses (p185).
	if (action === "strafe" && effects.strafeShots) assembled.shots = effects.strafeShots;
	// A lock-on check uses no shots (p302), nor does resisting a Disarm.
	if (lockCheck || opposed?.action === "disarmResist") assembled.shots = 0;
	// Darts and shuriken make 2 or 3 Standard Attacks in one half action, a shot each (p306–307).
	const flurry = action === "standardAttack" && purpose === "attack" ? effects.flurry || 1 : 1;
	assembled.shots *= flurry;
	const fired = ammo ? fireShots(ammo.loaded, assembled.shots) : null;
	if (fired && !fired.enough) {
		// A Disarm that can't be made takes back the contest it opened.
		if (disarmContest?.isOwner) await disarmContest.delete();
		return warn("spycraft.ammo.notEnough", { weapon: weapon.name, loaded: ammo.loaded, needed: assembled.shots });
	}

	const damageAt = (distance) => damageFor(actor, {
		weapon, kind, basics, action, trick, form, twoHands, strength, profile: { ...profile, effects }, qualities: qualityList, feet: distance,
		increments: incrementsTo(distance).increments, command, thrown, featDamage: damageRules.modifiers, sneakGiven
	});
	const damage = damageAt(feet);
	// An indirect fire attack meets its square's Defense, whatever cover stands in it (p302, p331).
	// A feat may make up to ¾ cover count a step less (Sharpshooter Basics, CQB Supremacy, p182, p184).
	// The target's cover of ¼ to ¾ may first be ¼ better (Aquatic Training, Home Turf, p208–209; M89).
	const coverRises = target ? coverRulesOf(target.actor, { ticked: tickedRules(form, coverToggles, "coverRules") }).rises : 0;
	const coverSteps = raisedCover(num(form.cover), coverRises);
	const cover = coverDefense(coverSteps, { coverStep: effects.coverStep ?? 0, indirect });
	const ignoreDodge = damage.types.includes("laser") || (action === "autofire" && has("GAT")) || Boolean(effects.noDodge);
	// Each target's feats and abilities that certainly apply against this attack, for its Defense and the threat it cuts.
	const targetRules = new Map();
	const defenseRules = (actorTarget) => targetRules.get(actorTarget) ?? targetRules.set(actorTarget,
		defenseRulesFor(actorTarget, { weapon: { ...weaponContext, ranged }, band, action, trick, attacker: actor })).get(actorTarget);
	/** @param {Actor} actorTarget @returns {number} The target's Defense against this attack. */
	// What the attacker sees the dark with, the same against every target.
	const sights = sightsOf(actor, weapon);
	const defenseOf = (actorTarget) => defenseFor(actorTarget, actor, { ignoreDodge, effects, ranged, rules: defenseRules(actorTarget), weapon, sights });
	/**
	 * What a critical against one target takes: threats against a henchman or mastermind need a higher roll and
	 * cost more to activate (p449–450), as a vehicle's Size and heavy armor do (p226, p296); none of that adds to
	 * the critical's effect. A target's critical Anticipate shrinks the threat range (p356). Bulletproof and gritty
	 * change only a critical injury's price, against a player or special character (p408–409).
	 * @param {Actor|undefined} actorTarget
	 * @param {string[]} types The damage types that reach it.
	 */
	const criticalAgainst = (actorTarget, types) => {
		const villain = villainCheck({ threat: assembled.threat, threatCost: 0 }, actorTarget?.system.criticalDefense);
		const vehicle = actorTarget?.type === "vehicle";
		const heavyArmor = vehicle ? qualityValue(actorTarget.system.qualityList ?? [], "HAR") ?? 0 : 0;
		const cut = actorTarget ? anticipatedBy(actorTarget, actor).threatCut + defenseRules(actorTarget).threat : 0;
		return {
			// Capital scale: unarmed attacks, melee weapons and firearms never score a critical hit against it (p294).
			threat: vehicle && capitalScaleBlocks(actorTarget.system.qualityList, kind) ? NO_THREAT
				: anticipatedThreat(Math.min(BASE_THREAT, villain.threat), cut),
			threatCost: Math.max(0, threatCost({ types, itemSize: vehicle ? actorTarget.system.sizeCategory || "M" : null }) + heavyArmor + villain.extraCost),
			injuryCost: targetKind(actorTarget) === "special" ? campaign.criticalInjuryCost : 0
		};
	};
	// Distance-bound rounds (blank, shot, rock salt) deal each Strafe target damage at its own distance (p322–323).
	const perTargetDamage = Boolean(effects.blank || effects.shot || effects.rockSalt);
	// Strafe checks one result against each target, each with 2 more Defense per square along the chain (p363), and
	// its own cover and range penalty (p347, p349).
	const strafeTargets = strafed.map((entry) => {
		const own = perTargetDamage && entry.distance > 0 ? damageAt(entry.distance) : null;
		const range = scoped(incrementsTo(entry.distance));
		if (outOfRange(range.increments, increment, reachLimit)) warn("spycraft.attack.strafeOutOfRange", { name: entry.token.name });
		return {
			uuid: entry.actor.uuid, name: entry.token.name, square: entry.square, defense: defenseOf(entry.actor), cover: entry.cover,
			range: sightedRange(actor, range.penalty),
			...criticalAgainst(entry.actor, (own ?? damage).types),
			...(own ? { damage: own } : {})
		};
	});
	// A Standard Attack aimed at an item the target carries meets the item's Defense: the holder's + its Size (p331; M117).
	const aimItem = purpose === "attack" && action === "standardAttack" && target && form.aimItem ? target.actor.items.get(form.aimItem) ?? null : null;
	// A Strafe's card shows each target's own DC; its overall DC is the easiest of them.
	// A Disarm's opposed checks and a charge's setting check meet no Defense (p314, p358).
	const defense = purpose !== "attack" ? null : aimItem ? carriedDefense(aimItem, actor, defenseOf(target.actor)) : action === "strafe"
		? Math.min(...strafeHits(-Infinity, strafeTargets, { step: effects.strafeStep ?? undefined }).map((entry) => entry.dc)) - cover
		// An indirect attack, or an area attack thrown or fired at an empty square, meets the square's Defense of 15 (p302, p331).
		: indirect ? SQUARE_DEFENSE : lockCheck && guide?.defense ? guide.defense
			// A self-guided weapon meets a vehicle's signature Defense (Table 4.75, p302).
			: target ? (guidedSignature(guidance, target.actor, chase?.room) ?? defenseOf(target.actor)) : damage.area?.kind ? SQUARE_DEFENSE : null;
	// A Strafe's card offers the critical at the easiest target's range and price; the damage roll then lands it
	// only on a target whose own range and price it meets.
	const critical = action === "strafe"
		? {
			threat: Math.min(...strafeTargets.map((entry) => entry.threat)),
			threatCost: Math.min(...strafeTargets.map((entry) => entry.threatCost)),
			injuryCost: 0
		}
		: criticalAgainst(target?.actor, damage.types);

	const weaponKey = weapon?.id ?? UNARMED;
	const fluid = fluidFor({ action, trick, twoHands, indirect }, effects);

	// A special character attacked from melee or CQB Range may answer with a stand off before the check (p361).
	if (action !== "strafe" && purpose === "attack" && (await offerStandOff(actor, target, { weapon: weapon?.name ?? t("spycraft.attack.unarmed"), distance: feet > 0 ? feet : distance }))) {
		return null;
	}
	// So may a Transporter whose cargo it is, with no action die (You Better Think Again, p85; M80).
	if (action !== "strafe" && purpose === "attack" && target && (await guardStandOff(actor, target.actor, { weapon: weapon?.name ?? t("spycraft.attack.unarmed") }))) {
		return null;
	}
	// Cover Fire's final attack costs 1 action die (p358).
	if (finalFrom && FINAL_ATTACK[finalFrom].dice && (await spendRollerDice(actor, FINAL_ATTACK[finalFrom].dice)) === false) return null;
	// A feat's or ability's own price in action dice (Fatal Attack's 1, p69).
	if (effects.diceCost > 0 && (await spendRollerDice(actor, effects.diceCost)) === false) return null;
	// A feat's or ability's use is spent as the card posts, and given back if it's deleted.
	const ruleUses = await spendRuleUses(actor, [...attackRules.applied, ...damageRules.applied]);
	// The shots are gone once the attack is made, before its card posts.
	const spent = {
		...(fired && assembled.shots ? { "system.shots": fired.loaded } : {}),
		...(overheats && weapon.isOwner ? { "system.heat": heatAfter(system.heat, heatNow, mode === "F") } : {})
	};
	if (Object.keys(spent).length) await weapon.update(spent);
	const catchPhrase = catchPhraseOffer(actor);
	// Gun-Fu: the target's last hit on the attacker, which this attack may deal back with an unarmed strike or a handgun (p86).
	const vengeance = target && purpose === "attack" && action !== "strafe" ? await takeVengeance(actor, target.actor, finalContext.weapon) : 0;
	const card = {
		actor: actor.uuid,
		attribute: basics.attribute,
		bonus: assembled.bonus,
		modifiers: assembled.modifiers,
		cap: observer.cap,
		threat: critical.threat,
		error: assembled.error,
		// Clean and Polished makes an error with a Possession cost 1 more die (p199).
		errorCost: Math.max(0, assembled.errorCost + (effects.missCost ?? 0)),
		// Safe Attack makes the critical misses that hit someone else cost 2 more (p71).
		...(effects.strayCost > 0 ? { strayCost: effects.strayCost } : {}),
		// The weapon it's made with, whose dice held apart may activate its threats (Favored Gear, p199; M92).
		...(owned ? { madeWith: owned.name } : {}),
		// All or Nothing's error may turn even a hit into a critical miss (p191).
		...(effects.anyAttackError ? { anyError: true } : {}),
		take: 0,
		// A Disarm is an opposed attack check, so it has no DC (p358).
		dc: defense == null ? null : defense + cover,
		...(opposed ? { contest: opposed.contest } : {}),
		mode: "active",
		boostable: true,
		// Tough Luck makes a Black Cat's target pay 1 more die a threat (p193).
		threatCost: Math.max(0, critical.threatCost + (effects.critCost ?? 0) + conditionCosts(actor.system.conditionEffects).threatCost),
		// A miss leaves the attacker flat-footed (All-Out Attack, Bullseye, a Driving Punch…).
		...(effects.missFlatFooted ? { missFlatFooted: true } : {}),
		// A hit's Initiative Count gain (Gunplay, p85; module/rules/check-card.js cardFluid).
		...(effects.hitInitiative > 0 ? { hitFluid: { value: effects.hitInitiative, label: attackRules.applied.find((rule) => rule.key === "hitInitiative")?.name ?? "" } } : {}),
		// A standard NPC's threats stay threats unless it's treacherous (p331).
		noCritical: actor.type === "npc" && !actor.system.special && !actor.system.treacherous,
		// Accurate rolls 2 dice a boost (p51, p65); the box stands for any other ability that does.
		perDie: form.doubled || doublesDice(actor.system.doubledDice, { attack: true, firstRound: firstRound() }) ? 2 : 1,
		// Bloodbath makes a player or special character's threat on a hit a critical unless they pay (p408).
		autoCritical: activeCampaign().autoCriticals && isPlayerOrSpecial(actor),
		...(catchPhrase ? { catchPhrase } : {}),
		untrained: !basics.trained,
		...(ruleUses.length ? { ruleUses } : {}),
		attack: {
			// What the GC's handlers need of the weapon, kept here for a last grenade gone once it's thrown (afterThrown).
			weapon: {
				id: weapon?.id ?? null, name: weapon?.name ?? t("spycraft.attack.unarmed"), category,
				...(weapon ? { proficiency: system?.proficiency ?? "", hands: system?.hands ?? 1 } : {}),
				// A shotgun clubbing keeps the shotgun's id; its damage is the club's (p185; M90).
				...(weapon?.clubbing ? { clubbing: true } : {})
			},
			// An attack, a Disarm's opposed check or a charge's setting check.
			purpose,
			action,
			trick,
			mode,
			volleys,
			kind,
			// An improvised weapon's damage boosts may double (Ferocious, p67).
			improvised: Boolean(form.improvised),
			gatling: has("GAT"),
			shots: assembled.shots,
			ammo: fired ? { left: fired.loaded, capacity: ammo.capacity } : null,
			// Deleting the card gives these shots back (module/actions/ammo.js).
			fired: fired && assembled.shots ? firedRecord(actor, weapon, assembled.shots) : null,
			ammoName: profile.item?.name ?? "",
			// Adjacent: within 5 ft., which an opponent's Dueling Mastery reads on a miss (p180).
			// Its cover may be Horde Basics' personal cover, which ignores the attacks that hit it (p176; M80).
			target: action === "strafe" ? null : target ? {
				uuid: target.actor.uuid, name: target.token.name, cover, adjacent: Boolean(adjacent) && feet <= 5,
				...(coverHitIgnored(num(form.cover), situation.ignoredCover) ? { coverIgnored: true } : {})
			} : null,
			targets: action === "strafe" ? strafeTargets : null,
			// The spot on the map it was aimed at, with no one targeted (module/actions/area.js).
			...(aimSpot ? { aim: aimSpot } : {}),
			// The carried item it's aimed at, whose Damage save the hit calls for instead (p331; M117).
			...(aimItem ? { aimItem: { uuid: aimItem.uuid, name: aimItem.name } } : {}),
			finalFrom,
			band,
			// The weapon as feats read it, for reactions offered on the card (module/actions/feat-rules.js).
			featWeapon: finalContext.weapon,
			// The dodge bonus a hit gives the attacker for 1 full round (Back Flip, Sway; module/actions/stance-moves.js).
			// M65: Autofire Mastery's mark for teammates, a Backhand's Intimidate bonus, and Gun-Fu's vengeance (p68, p86, p182).
			...(ranged && effects.teamMark > 0 ? { teamMark: Math.trunc(effects.teamMark) } : {}),
			...(effects.backhand ? { backhand: true } : {}),
			// A non-final unarmed attack by a character whose reaction answers a second unarmed hit (Brawling Supremacy, p187).
			...(kind === "unarmed" && action !== "finalAttack" && rules.some((rule) => rule.kind === "reaction" && rule.trigger === "secondHit") ? { countHits: true } : {}),
			...(vengeance > 0 ? { vengeance } : {}),
			...(effects.hitDodge?.value > 0 ? { hitDodge: { value: Math.trunc(effects.hitDodge.value), against: effects.hitDodge.against === "target" ? "target" : "all" } } : {}),
			// What missing an adjacent target with Dueling Mastery costs the attacker's count (p180;
			// module/actions/stance-moves.js).
			...missedInitiativeOf(target?.actor, Boolean(adjacent) && feet <= 5),
			// A lock-on check, or the lock a shot used; an indirect attack, which an observer may adjust (p302).
			...(lockCheck ? { lockOn: { weapon: weapon.id, target: target.actor.uuid } } : {}),
			...(lock && !lockCheck ? { lockFrom: lock } : {}),
			...(guide?.deviation ? { deviationScale: guide.deviation } : {}),
			...(indirect ? { indirect: true } : {}),
			damage: { ...damage, injuryCost: critical.injuryCost ?? 0, onHit },
			...(featTrick ? { trickName: featTrick.text } : {}),
			...(coup === "critical" ? { freeCritical: true } : {}),
			// Autofire Supremacy's hits and Strafe step (p182).
			...(effects.autofireStep ? { autofireStep: effects.autofireStep } : {}),
			...(effects.strafeStep ? { strafeStep: effects.strafeStep } : {}),
			reminders: profile.reminders,
			// A net's hold, a bola's trip and an erring non-lethal round's lethal turn (module/actions/weapon-handling.js).
			...(effects.hitStatus?.length ? { hitStatus: [...effects.hitStatus] } : {}),
			// Trick Shot's hold takes the place of the damage (p185; M90).
			...(effects.shotHold ? { shotHold: true } : {}),
			...(effects.hitTrip ? { hitTrip: true } : {}),
			...(effects.lethalOnError ? { lethalOnError: effects.lethalOnError } : {}),
			// A subdual hit that leaves a flat-footed target so (Whack, p198; module/actions/combat-actions.js syncAttack).
			// And First Strike's round, whose hits end no one's flat-footed state (p72; M109).
			...((effects.keepFlatFooted && damage.types.includes("subdual")) || effects.flatFootedKept ? { keepFlatFooted: true } : {}),
			// No damage to roll: a net's or caltrops' hit does what its rules say (p307).
			// A trick whose hit heals rather than hurts deals none either (Vitalize, p189; M74).
			...((!damage.formula && (effects.hitStatus?.length || effects.squareOnly)) || featTrick?.noDamage ? { noDamage: true } : {}),
			// The range increment, for a deviating miss once the weapon may be gone (a thrown grenade, p306).
			rangeIncrement: increment ?? null,
			// What the gear and feats leave to the players for this attack: a holster's ready time, a suppressor's noise (module/rules/gear-rules.js).
			notes: [
				...new Set(ruleNotes(rules.filter((rule) => rule.scope === "attack"), "attack", finalContext).map((note) => note.text)),
				// A guided missile at a vehicle with point defense clusters, which roll to destroy it (p296).
				...(has("GUI") && target?.actor.type === "vehicle" && hasQuality(target.actor.system.qualityList, "PDC")
					? [t("spycraft.vehicle.pointDefense", { name: target.actor.name, clusters: qualityValue(target.actor.system.qualityList, "PDC") ?? 1, ...POINT_DEFENSE })] : [])
			],
			fluid,
			damageMessage: null,
			// What sets the charge off, and when or which way, for its charge card (module/actions/explosives.js).
			...(charge ? {
				charge: {
					trigger: charge.triggers.includes(form.trigger) ? form.trigger : charge.triggers[0],
					rounds: Math.max(0, Math.trunc(num(form.timerRounds))),
					direction: charge.directional && COMPASS.includes(Number(form.direction)) ? Number(form.direction) : null
				}
			} : {})
		}
	};
	/**
	 * One of a split trick's attacks at another opponent (Hurricane Kick, p188): their Defense with no cover, their
	 * critical range and price, and nothing the first target alone brings (Gun-Fu's vengeance, Dueling Mastery's count).
	 * The attack bonus stays the first attack's.
	 * @param {{token: Token, actor: Actor}} entry
	 * @returns {object} What the card takes in place of the first target's.
	 */
	const kickAt = (entry) => {
		const own = criticalAgainst(entry.actor, damage.types);
		const { missedInitiative: _missed, vengeance: _vengeance, ...rest } = card.attack;
		return {
			dc: defenseOf(entry.actor),
			threat: own.threat,
			threatCost: Math.max(0, own.threatCost + (effects.critCost ?? 0) + conditionCosts(actor.system.conditionEffects).threatCost),
			attack: {
				...rest, fired: null, target: { uuid: entry.actor.uuid, name: entry.token.name, cover: 0, adjacent: true },
				damage: { ...card.attack.damage, injuryCost: own.injuryCost ?? 0 }, ...missedInitiativeOf(entry.actor, true)
			}
		};
	};
	let message;
	if (delay > 0) message = await delayAttack(actor, card, { rounds: delay, weapon: weapon.name, guided });
	else {
		const { natural, roll, rolledTwice } = await rollAttackD20(attackRules.effects);
		// Clockwork Action: an error rolls 1d6, and an even result keeps it from becoming a critical failure (p318; M119).
		const guard = system?.quirks?.errorGuard && natural <= card.error ? await clockworkRoll() : null;
		if (guard) card.attack.notes.push(t(guard.held ? "spycraft.quirks.clockworkHeld" : "spycraft.quirks.clockworkOpen", { roll: guard.roll }));
		message = await postCheckCard(actor, { ...card, natural, ...(rolledTwice ? { rolledTwice } : {}), ...(guard ? { errorGuard: guard } : {}) }, roll);
		for (let extra = 1; extra < Math.max(1, featTrick?.attacks ?? 1, flurry); extra++) {
			const again = await new Roll("1d20").evaluate();
			// A Hurricane Kick at another opponent meets their own Defense and critical range (p188; M74).
			const aimedAt = kickTargets?.[extra - 1];
			const elsewhere = aimedAt && aimedAt.actor !== target?.actor ? kickAt(aimedAt) : { attack: { ...card.attack, fired: null } };
			await postCheckCard(actor, { ...card, ruleUses: undefined, ...elsewhere, natural: again.total }, again);
		}
	}
	// Any error with an improvised weapon destroys it (p349).
	if (message && isImprovised(weapon) && cardOutcome(cardState(message)).error && weapon.isOwner) {
		await weapon.delete();
		await postNote(actor, t("spycraft.improvised.broken", { weapon: weapon.name }));
	}
	// A held check's weapon is fired now; its note has no dice to wait for.
	// A burst or Autofire fires round after round at its target; a Strafe, one at each.
	if (!charge && !opposed?.free) {
		animateAttack(actor, weapon, action === "strafe" ? strafed.map((entry) => entry.token) : [target?.token], {
			message, rounds: action === "strafe" ? 1 : assembled.shots, reach
		});
	}
	// The action's time against the round (Table 5.15; a final attack is free, p331), that the character attacked,
	// which makes bleeding hurt more (p342), and an untrained weapon's once-a-round cost.
	// Resisting a Disarm takes no action; setting a charge takes a minute, a round at a time in a fight (p314).
	// The attack used the next-attack bonuses it took (p359, p363), which the same update of the combatant records.
	const nextSpent = message && nextBonus.length ? nextAttacksSpent(actor, target.actor) : null;
	if (!opposed?.free) {
		// A launcher's or heavy vehicle weapon's Standard Attack takes a full action (p299–300, p316–317).
		const time = preset?.time ?? featTrick?.time ?? weaponAttackTime({ category, subCategory: system?.subCategory ?? "", action }) ?? ACTIONS[action]?.time ?? "half";
		await recordAttack(actor, charge ? "round" : time, {
			untrained: fluid.some((entry) => entry.event === "untrained") ? weaponKey : null,
			// Feats that make the action cheaper (Alpha Strike's Autofire, Executioner's Coup de Grace, p73, p196), some
			// only with a weapon (Gunnery's vehicle weapons, p53).
			action: charge ? null : action,
			weapon: weaponContext,
			also: nextSpent,
			// A Disarm without the weapon's proficiency takes twice as long, and nothing shortens it (Table 5.15, p354).
			doubled: !charge && proficiencyAction(action, trick) && !basics.trained
		});
	} else if (nextSpent) await combatantOf(actor).update(nextSpent, { turnEvents: false });
	// An attack on someone the attacker Feinted uses the Feint up, as Side Stance's next attack (p180; M111).
	if (message && target && !opposed) {
		const { feintAttackMade } = await import("../opponent-facts.js");
		await feintAttackMade(actor, target.actor);
	}
	// An attack of the wrong kind ends a stance (p178, p185).
	if (message && purpose !== "charge") {
		const { stanceAfterAttack } = await import("../stance-moves.js");
		await stanceAfterAttack(actor, kind);
	}
	// The magazine fired from, for manual action, an M2hB's Single-Shot round, and a Hecate II's suppressor (p304, p310,
	// p313; M81).
	if (purpose === "attack" && message && weapon) await afterQuirkAttack(actor, weapon, { mode, action, load: profile.load, kind: profile.kind });
	// Tracers give the shooter away: every Notice or Search check to locate them this round succeeds (p323; M119).
	if (purpose === "attack" && message && profile.kind === "tracer" && inCombat(actor)) await addStatus(actor, "revealedShooter");
	// A grenade, molotov cocktail or thrown bomb is used up, and the next isn't in hand (p306).
	if (purpose === "attack" && message && readiedSingly(system)) await afterThrown(actor, weapon);
	// An attacker is no longer hidden from their target once the attack is made (p344).
	if (actor.statuses.has("hidden")) await removeStatuses(actor, ["hidden"]);
	// Firing a firmpoint's weapon exposes the gunner at ½ cover until their next count (p295).
	if (message && purpose === "attack") await markFirmpointGunner(actor, weapon);
	// Whoever moves through suppressive fire takes −4 with attacks and skills for a round (p363).
	// A move through the square has already done so (module/actions/suppression.js).
	if (finalFrom === "suppressiveFire" && target && !preset?.suppressed && delay === 0) await suppress(target.actor, message);
	return message;
}
