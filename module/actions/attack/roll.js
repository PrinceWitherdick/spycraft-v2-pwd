import { postNote } from "../../chat/cards.js";
import { cardState, postCheckCard } from "../../chat/check-card.js";
import { t, warn } from "../../i18n.js";
import { fireShots } from "../../rules/ammo.js";
import { hitUuids } from "../../rules/animation-preset.js";
import { SQUARE_FEET } from "../../rules/areas.js";
import { errorCostBy } from "../../rules/check-feats.js";
import { cardOutcome } from "../../rules/check-card.js";
import { thrownIncrement } from "../../rules/gear.js";
import {
	ACTIONS,
	ATTACK_ACTIONS,
	COUP_DE_GRACE,
	ATTACK_TRICKS,
	burstsOnContact,
	RANGE_STEP,
	AUTOFIRE,
	FINAL_ATTACK,
	SQUARE_DEFENSE,
	STRAFE,
	assembleAttack,
	attackKind,
	attackKindOf,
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
	outOfRange,
	// An attack from hiding on a target unaware of any enemy (p344; M142).
	unawareChoice,
	// Cruise missiles in flight, and laser guidance's painter (p300, p302; M146).
	CRUISE_MISSILE,
	cruiseRounds,
	isCruiseMissile,
	isLaserGuided,
	// A target attacked in each strafed square it stands in (p363; M150).
	strafeSquares,
	// Finesse's Dexterity or Strength to damage (p303).
	attributeDamage,
	// A submersible weapon underwater (SUB; F-063).
	SUBMERSIBLE
} from "../../rules/combat.js";
import { doublesDice } from "../../rules/classes.js";
import { parseDamage } from "../../rules/damage.js";
import { hasQuality, parseQualities, qualityValue } from "../../rules/gear-codes.js";
import { anticipatedThreat, attackFluid, massiveFluid } from "../../rules/initiative.js";
import { NATURAL_KIND_FLAG, naturalAttack, naturalAttackAllows, naturalAttackSize, villainCheck } from "../../rules/npc-qualities.js";
import { BASE_THREAT } from "../../rules/skills.js";
import { spendRollerDice } from "../action-dice.js";
import { animateAttack, animateSweep, animateThrow } from "../animations.js";
import { ammoProfile, firedRecord, loadedQualities, tracksAmmo } from "../ammo.js";
import { aimArea } from "../area.js";
import { activeCampaign, cqbRangeOf } from "../campaign.js";
import { catchPhraseOffer, isPlayerOrSpecial } from "../campaign-play.js";
import { rangeBand } from "../../rules/campaign-qualities.js";
import { cardRangeNotes, coverOptions, formDialog, naturalD20, num, steadyAttributeMod, underwaterOf } from "../check.js";
import { guideRows } from "../check-dialog.js";
import { CHEAP_SHOT_WEAKNESSES, UNDERWATER, attackBlock, conditionCosts } from "../../rules/conditions.js";
import { hasCondition, hiddenFrom, removeStatuses } from "../conditions.js";
import { answerTaunt, finalAttackBlock, rageBlock, tauntAllows } from "../condition-play.js";
import { convertsToSubdual } from "../../rules/condition-play.js";
import { sneakCounts } from "../../rules/close-combat.js";
import { targetKind } from "../damage.js";
import { actorSize, isGrappling, refusedInGrapple, startClobber, startGrapple } from "../grapple.js";
import { sizeSteps } from "../../rules/grapple.js";
import { delayAttack, missileInFlight } from "../hang-time.js";
import { attackBarred } from "../attack-bars.js";
import { attackStepFields, runAttackSteps } from "../attack-steps.js";
import { clubStandIn, fireOrClub } from "../holds.js";
import { shieldStandIn } from "../shield-bash.js";
import { isShield } from "../../rules/shields.js";
import { coverHitIgnored } from "../../rules/guarding.js";
import { raisedCover } from "../../rules/cover-feats.js";
import { coverRulesOf } from "../cover-feats.js";
import { combatantOf, firstUntrainedUse, fluidCostLine, inCombat } from "../initiative.js";
import { ATTACK_CHARGE_FLAG, animalMay, anticipatedBy, braceCovers, mayTakeAction, recordAttack, takeAction } from "../combat-actions.js";
import { nextAttackModifiers, nextAttacksSpent } from "../maneuvers.js";
import { actorRules, epochs, rollRules, rollerContext, ruleToggles, spendRuleUses, targetContext, tickedRules, firstRound, withoutName } from "../feat-rules.js";
import { heatAfter, overheatError, scopedPenalty, withImprecise } from "../../rules/gear-rules.js";
import { COUNTERMEASURES_ERROR, NO_THREAT, POINT_DEFENSE, capitalScaleBlocks, confusedByCountermeasures } from "../../rules/vehicle-qualities.js";
import { roundKey } from "../vehicle-qualities.js";
import { availableTricks, lentQualities, ruleNotes, trickActionsOf, trickDeclines, weaponDescriptor } from "../../rules/feat-rules.js";
import { matchWhen } from "../../rules/feat-conditions.js";
import { actorToken, currentTargets, distanceBetween, shownName } from "../scene.js";
import { isCornered, readsMap, sightsOf } from "../map-reading.js";
import { emptyBesideOf } from "../stance-moves.js";
import { finalRuleOf } from "../../rules/known-boxes.js";
import { alwaysReadied, drawnWeapons, isImprovised, readyForAttack, readyToUse } from "../readiness.js";
import { handsFor, heldOneHanded } from "../../rules/readiness.js";
import { manualCost, suppressorFitted } from "../weapon-quirks.js";
import { startDisarm } from "../disarm.js";
import { wireAttackDialog } from "../attack-dialog.js";
import { disarmInRange } from "../../rules/disarm.js";
import { COMPASS, SETTING } from "../../rules/explosives.js";
import { coupDeGraceAllowed, coupOnPinned, coupOnSprawled } from "./coup.js";
import { inReach, measuredFeet, targetSituation, weaponSituation } from "./situation.js";
import { reachGap } from "../../rules/strikes.js";
import { trickWithoutMove } from "../../rules/style-moves.js";
import { defenseFor, defenseRulesFor } from "./defense.js";
import { adjustmentsOn, findLock, guidedBlind, guidedSignature, tooSmallToGuide } from "./guidance.js";
import { carrierMph, combatOf, fireBasics, installedModifiers, weaponRange, weaponRanges } from "./weapons.js";
import {
	attackOptions, attackTime, attackerStanding, barredUnderwater, bounceLimit, bounceSurfaces, fireMode, pilotMultitask, sightedRange, sureAttackTime, tradeoffAmount, tradeoffPenalty, windBars,
	targetAttackModifiers, withMultitask
} from "./options.js";
import { layDownFire, suppress } from "./lay-down-fire.js";
import { convertedToSubdual, damageFor, damageTypes, standardDamage } from "./damage.js";
import { carriedDefense, carriedItems } from "../item-defense.js";
import { markPilotMultitask } from "../vehicles.js";
import { noteNoGm } from "../../queries.js";
import { SYSTEM_ID } from "../../system-id.js";

/** The attack dialog, and the attack check rolled and posted from it. */

/** The weapon key for unarmed attacks, for the untrained-once-a-round rule. */
const UNARMED = "unarmed";

/**
 * The onHit rule fields an attack card keeps, when set, beside the rule's name and text: saves and statuses, Knock
 * Out, Brush, a push away from the attacker, and an Atemi's attribute point (module/actions/feat-rules.js `forceHitSaves`).
 */
const ON_HIT_KEYS = ["save", "status", "rounds", "on", "hurt", "knockOut", "initiativeLoss", "push", "pushOnce", "attributeHit"];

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
 * Whether sneak attack dice apply against a target whatever the flanking:
 * it's flat-footed, helpless or vulnerable (p341).
 * @param {Actor} actor
 * @returns {boolean}
 */
const targetOpen = (actor) => ["flatFooted", "helpless", "vulnerable"].some((status) => hasCondition(actor, status));

/**
 * The action and trick pairs a field goes with, as `data-show-attack` lists them, of those the dialog may choose: ""
 * when it goes with every one, so it's always shown.
 * @param {{action: string, trick: string}[]} choices
 * @param {(choice: {action: string, trick: string}) => boolean} fits
 * @returns {string}
 */
function shownWith(choices, fits) {
	const pairs = choices.filter(fits);
	return pairs.length === choices.length ? "" : pairs.map(({ action, trick }) => `${action}:${trick}`).join(" ") || "none:none";
}

/**
 * Show only the attack dialog's fields the chosen action and trick use, and
 * hide a section left with none. Hidden fields are disabled too, so they're
 * neither submitted nor validated. A trick only goes with a Standard Attack.
 * `data-show-attack` lists "action:trick" pairs, "*" for any trick.
 * @param {HTMLElement} root
 */
function toggleAttackFields(root) {
	const action = root.querySelector("[name=action]")?.value;
	// A feat's trick may go with an action besides a Standard Attack, such as a Kick (module/rules/feat-rules.js).
	const trickSelect = root.querySelector("[name=trick]");
	// Only the tricks that go with the action (F-148): one picked that doesn't falls back to none, as the roll would.
	for (const option of trickSelect?.options ?? []) {
		const fits = !option.dataset.actions || option.dataset.actions.split(" ").includes(action);
		option.hidden = !fits;
		option.disabled = !fits;
		if (!fits && option.selected) trickSelect.value = "none";
	}
	const trickActions = trickSelect?.closest("[data-show-action]")?.dataset.showAction.split(" ") ?? ["standardAttack"];
	const trick = trickActions.includes(action) ? trickSelect?.value : "none";
	// Firing into or out of melee only matters to a melee weapon once it's thrown (p303, p330).
	const thrown = Boolean(root.querySelector("[name=thrown]")?.checked);
	for (const element of root.querySelectorAll("[data-show-action], [data-show-trick], [data-show-thrown], [data-show-attack]")) {
		const { showAction, showTrick, showThrown, showAttack } = element.dataset;
		const shown = (!showAction || showAction.split(" ").includes(action)) && (!showTrick || showTrick.split(" ").includes(trick))
			&& (showThrown === undefined || thrown)
			&& (!showAttack || showAttack.split(" ").some((pair) => pair === `${action}:${trick}` || pair === `${action}:*`));
		element.hidden = !shown;
		for (const field of element.querySelectorAll("input, select")) field.disabled = !shown;
	}
	// A trick that needs the weapon without the finesse a rule lends it declines the finesse (Impale, p182; F-117): the box
	// is cleared and held while it's picked, and given back as it was once another is. Held off, off is its standard, so
	// the Advanced fold doesn't count the trick's doing as the player's change (module/actions/check-dialog.js).
	const finesse = root.querySelector("[name=finesse]");
	if (finesse) {
		const picked = [...(trickSelect?.selectedOptions ?? [])].find((option) => option.value === trick);
		const declines = (picked?.dataset.declines ?? "").split(" ").includes("FIN");
		if (declines && finesse.dataset.declinedBy === undefined) {
			finesse.dataset.declinedBy = trick;
			finesse.dataset.wasChecked = finesse.checked ? "on" : "";
			finesse.dataset.wasStandard = finesse.dataset.standard ?? "";
			finesse.dataset.standard = "";
			finesse.checked = false;
		} else if (!declines && finesse.dataset.declinedBy !== undefined) {
			finesse.checked = finesse.dataset.wasChecked === "on";
			if (finesse.dataset.wasStandard) finesse.dataset.standard = finesse.dataset.wasStandard;
			else delete finesse.dataset.standard;
			delete finesse.dataset.declinedBy;
			delete finesse.dataset.wasChecked;
			delete finesse.dataset.wasStandard;
		}
		finesse.disabled = declines;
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

/** rollAttack's first step: the gates every attack passes, the weapon as it's fired, its target and where it's aimed. */
async function attackWeapon(state) {
	const { actor, weaponId, attackingToken, preset, opposed, charge, command, quick, gadget, aimedAt } = state;
	if (!actor.isOwner) return { result: warn("spycraft.dice.notOwner", { name: actor.name }) };
	noteNoGm();
	// The gate every action passes (M150): dazed, stunned and unconscious characters take no actions (p342–344), a
	// paralyzed one, or a terrified one with nowhere to run on the map, makes no attack at all (p344,
	// module/actions/map-reading.js), and one in a stand off takes only free actions (p361). An attack may come off the
	// character's turn (a readied action, a final attack), so the turn isn't asked.
	const cornered = isCornered(actor);
	if (!mayTakeAction(actor, null, { turn: false, cornered })) return { result: null };
	const owned = weaponId ? actor.items.get(weaponId) : null;
	// A favored weapon set aside for the mission is out of reach (Favored Gear, p199; M92; the gear data model's setAside).
	if (owned?.system.setAside) {
		warn("spycraft.ownGear.asideRefused", { name: owned.name });
		return { result: null };
	}
	const from = attackingToken ?? actorToken(actor)?.object;
	// What the map and the round say of a target, worked out once for it, for the club question and the dialog both.
	const situations = new Map();
	const situationOf = (target) => {
		const key = target?.token.id ?? "";
		if (!situations.has(key)) situations.set(key, targetSituation(actor, target, from));
		return situations.get(key);
	};
	// A worn shield strikes as a melee weapon of its own (p287; M146).
	const bash = isShield(owned);
	if (bash && !owned.system.worn) return { result: warn("spycraft.shieldBash.notWorn", { shield: owned.name }) };
	// This… is my Boom Stick!: a readied shotgun may club an opponent in reach, as a heavy club (p185; M90).
	// A reaction's attack after a clubbing clubs again, as the same melee attack (Cleave, p179; module/rules/strikes.js
	// reactionAttack).
	const way = owned && !bash && preset?.club && owned.system.ready === "drawn" ? "club"
		: owned && !bash && !preset && !opposed && !charge && !command && !quick
			? await fireOrClub(actor, owned, () => clubReach(actor, currentTargets()[0] ?? null, situationOf)) : "fire";
	if (!way) return { result: null };
	const weapon = bash ? shieldStandIn(actor, owned) : way === "club" ? clubStandIn(actor, owned) : owned;
	const system = weapon?.system;
	const category = system?.category ?? "unarmed";
	// A weapon its own rules fire, though its category is a melee one (the ranged stun gun, p252; M137).
	const kind = way === "club" ? attackKind(category) : attackKindOf(system);
	// An explosive is set rather than attacked with (p314).
	if (category === "explosive" && !charge) {
		const { setCharge } = await import("../explosives.js");
		return { result: setCharge(actor, weapon, rollAttack) };
	}
	// A gadget's Attack Mechanism spends its use first, and a blast destroys the gadget after (p281).
	if (category === "gadget" && !gadget) {
		const { fireGadgetWeapon } = await import("../gadgets.js");
		return { result: fireGadgetWeapon(actor, weapon, rollAttack) };
	}
	const modes = system?.fireModes ?? [];
	// The round loaded may print its own error/threat and qualities, and has rules of its own (p322–323).
	const profile = ammoProfile(actor, weapon);
	// The round's effects. attackRuled joins the feats' and abilities' to them after the dialog (module/actions/feat-rules.js)
	// and hands the joined effects on in state; this binding keeps the round's alone.
	const effects = profile.effects;
	const qualityList = loadedQualities(weapon, profile);
	const has = (code) => qualityList.some((quality) => quality.code === code);
	const { sighted, outOfSight, allowed } = fireBasics(actor, weapon, qualityList);
	const indirectCapable = Boolean(outOfSight);
	// A mortar has no direct fire to choose (p302, p316).
	const indirectOnly = indirectCapable && (!sighted.allowed || firesOnlyIndirect(category));
	if (!allowed) return { result: warn("spycraft.attack.trainedOnly", { weapon: weapon.name }) };
	// An underbarrel launcher fires only mounted on its rifle, or alone with its detachable stock fitted (p272, p312; M119).
	if (system?.mayFire === false) return { result: warn("spycraft.attack.underbarrelOnly", { weapon: weapon.name }) };
	// The round loaded may print its own error and threat ranges (p322–323); the error range's sources the weapon always
	// brings come with them.
	const ranges = weaponRanges(actor, weapon, profile);
	// An agent's shots are counted (p225, p356); an empty weapon can't Autofire, Strafe or burst.
	const ammo = tracksAmmo(actor, weapon) ? system.ammoState : null;
	const loaded = ammo ? ammo.loaded : Infinity;
	// What the weapon is, for feats and abilities that change the dialog's choices before it opens.
	const weaponContext = {
		...weaponDescriptor(system, { name: weapon?.name ?? "", id: weapon?.id ?? null, category, qualityList }),
		// A weapon not drawn yet is drawn before the attack (p358), so it's readied by the time it's made.
		readied: true, improvised: undefined,
		// Trained in its proficiency, for rules only the trained may use (a flamethrower's unlit spray, p315; M146).
		trained: Boolean(sighted?.trained)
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
	// A cruise missile in flight shot at from its note: Defense 20, and no one on the map is the target (p300; M146).
	const missile = preset?.missile ? missileInFlight(preset.missile) : null;
	if (preset?.missile && !missile) return { result: warn("spycraft.attack.missileGone") };
	const targets = untargeted || missile ? [] : aimedAt ?? currentTargets();
	const target = targets[0] ?? null;
	// Caltrops attack a square, never a character (p307): with someone targeted, the user clears the target first.
	if (target && earlyEffects("standardAttack").squareOnly) return { result: warn("spycraft.weaponHandling.squareOnly", { weapon: weapon.name }) };
	// The features' steps before the dialog (module/actions/attack-steps.js): a duckbill's misfire, Gladiators' Stand Off.
	// The same context goes to each later point, with more in it by then.
	const stepContext = { actor, weapon, target, profile, untargeted };
	const opened = await runAttackSteps("open", stepContext);
	if (opened) return { result: opened.result };
	// A target this attacker may not attack for a while: Terminally Harmless fooled them (p76; M86), or they Clobbered it
	// this round (p178; M90). The GC may still allow it.
	if (attackBarred(actor, target)) return { result: null };
	// A self-guided weapon must lock on first and can't take on anything smaller than Large (p302).
	const guidance = weapon ? selfGuidance(qualityList) : null;
	if (tooSmallToGuide(guidance, target?.actor)) {
		warn("spycraft.attack.selfGuidedTooSmall", { name: target.token.name });
		if (!game.user.isGM) return { result: null };
	}
	// Radar can't pick a ground vehicle out of the clutter, and only sonar finds anything by sonar (p293).
	if (guidedBlind(guidance, target?.actor)) {
		warn("spycraft.attack.guidanceBlind", { name: target.token.name });
		if (!game.user.isGM) return { result: null };
	}
	const lock = guidance && target ? findLock(actor, weapon, target.actor) : null;
	// An area attack with no one targeted is thrown or fired at a spot on the map, aimed before the check;
	// that gives its distance, and where a hit goes off or a miss deviates from (p331, p345, p348).
	const areaDamage = !target && !untargeted && !missile && weapon ? standardDamage(actor, weapon) : null;
	const aimSpot = areaDamage?.area?.kind ? await aimArea(weapon.name, areaDamage.area, areaDamage.formula) : null;
	return { cornered, owned, from, situationOf, bash, way, weapon, system, category, kind, modes, profile, effects,
		qualityList, has, sighted, outOfSight, indirectCapable, indirectOnly, ranges, ammo, loaded, weaponContext, roller,
		dialogRules, lentEarly, earlyEffects, volleyLimit, squareLimit, untargeted, missile, targets, target, stepContext,
		guidance, lock, aimSpot };
}

/** rollAttack's second step: what the dialog may offer of the weapon and target, the actions, tricks, boxes and tradeoffs. */
async function attackOffers(state) {
	const { situationOf, target, aimSpot, from, qualityList, sighted, kind, actor, opposed, command, charge, dialogRules,
		earlyEffects, weapon, system, modes, volleyLimit, squareLimit, loaded, preset, targets, roller, weaponContext,
		indirectCapable, category, outOfSight, has, indirectOnly, effects, lentEarly } = state;
	// What the map and the round already say, for the dialog to start from; the player may change any of it.
	const situation = situationOf(target);
	const aimFeet = aimSpot ? distanceBetween(from, aimSpot) : null;
	const distance = situation.distance ?? aimFeet;
	const { aimed, chase } = situation;
	// Reach quality adds its feet (p304); flanking needs a teammate opposite, or hiding (p343–344).
	const { reach, melee, flanks } = weaponSituation(situation, { qualityList, trained: sighted.trained, kind, size: actorSize(actor) }, target);
	// Hidden from a target within Reach, the attacker may count them unaware of any enemy, and so vulnerable (p344).
	const unaware = unawareChoice({
		hidden: Boolean(target) && situation.hidden, withinReach: Boolean(target) && (situation.edge != null ? situation.edge <= reach : melee),
		fighting: Boolean(target && combatantOf(target.actor)?.combat?.started)
	});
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
	// Each with the weapon it needs and the target it suits as the trick's own circumstances say (Chop!'s axe, Fatal
	// Attack's vulnerable target, p178, p66; F-107, F-117).
	const trickContext = { weapon: weaponContext, target: target ? targetContext(target.actor, actor, dialogRules) : undefined };
	// With or without the qualities the rules lend the weapon, which the player may decline (Finesse Basics, p180; F-117).
	const lentCodes = lentEarly.map((quality) => quality.code);
	const featTricks = fixedAction ? [] : availableTricks(dialogRules, { kind, action: null, context: trickContext, lent: lentCodes })
		.filter((rule) => trickFitsTarget(rule, target?.actor ?? null));
	// The lent qualities each trick takes away when picked: Impale's sword goes without the finesse lent it (p182; F-117).
	const trickDeclined = new Map(featTricks.map((rule) => [rule.key, trickDeclines(rule, trickContext, lentCodes)]));
	// A weapon made for grapples, whatever its hands (a garrote, p305; M90).
	// A natural attack is an unarmed Standard Attack or a Kick action, as Table 7.12 has each, and a squeeze or swallow
	// is made only in a grapple (p450–451): the weapon made for one names which it is.
	const naturalKind = weapon?.getFlag(SYSTEM_ID, NATURAL_KIND_FLAG) ?? "";
	const naturalAllows = (action) => !naturalKind || naturalAttackAllows(naturalKind, action);
	const grappleWith = Boolean(earlyEffects("grapple").grappleWith) || Boolean(naturalAttack(naturalKind, 1)?.grapple);
	// A weapon that grapples only by a trick made with the Grapple action, any melee weapon's Clobber (p178; M90), starts
	// that action with the trick picked.
	const trickToGrapple = weapon && system.hands !== 1 && !grappleWith ? featTricks.find((rule) => trickActionsOf(rule).includes("grapple")) ?? null : null;
	// A submersible weapon underwater can't Autofire, Strafe or Burst (SUB; F-063).
	const submerged = Boolean(underwaterOf(actor)) && has("SUB");
	const actions = fixedAction ? [fixedAction] : ATTACK_ACTIONS.filter((action) => {
		// An animal's Kick is its natural attack's own action, which the quality gives it (p450).
		if (!asAnimal(action) && !(naturalKind && action === "kick")) return false;
		if (!naturalAllows(action)) return false;
		if (submerged && SUBMERSIBLE.barredActions.includes(action)) return false;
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
			// Only on an adjacent opponent (p358; M197), as the map stands.
			if (target && situation.distance !== null && measuredFeet(situation.distance, situation) > SQUARE_FEET) return false;
			return !target || coupDeGraceAllowed(target.actor) || coupTricks.some((trick) => coupOnSprawled(trick, target.actor)) || coupOnPinned(actor, preset, target.actor);
		}
		// Unarmed, or holding a 1-handed weapon (p359); a garrote, or any melee weapon to Clobber with (p305, p178).
		if (action === "grapple") return !weapon || system.hands === 1 || grappleWith || Boolean(trickToGrapple);
		return true;
	});
	const standardEffects = earlyEffects("standardAttack");
	const tricks = fixedAction ? [] : ATTACK_TRICKS.filter((trick) => {
		if (trick !== "none" && !asAnimal(trick)) return false;
		if (submerged && SUBMERSIBLE.barredTricks.includes(trick)) return false;
		// Revolver Basics and Steel Rain let weapons without it fire a Burst (p184).
		if (trick === "burst") return (modes.includes("B") || Boolean(standardEffects.burstMode)) && loaded >= shotsUsed({ trick, twoRound: hasQuality(system?.qualityList ?? [], "2RB") });
		// Not a hurled weapon that bursts or explodes on contact (p356; M150, F-274): a molotov cocktail, not a grenade.
		if (trick === "bounce") {
			return (kind === "hurled" && !burstsOnContact({ name: weapon?.name, qualityCodes: (system?.qualityList ?? []).map((quality) => quality.code) }))
				|| Boolean(standardEffects.bounceMode);
		}
		return true;
	});
	const trickActions =[...new Set(["standardAttack", ...featTricks.flatMap(trickActionsOf)])].join(" ");
	const strength = actor.system.attributes.str.value;
	// Strafe's chain of squares, nearest target first; empty squares between count too (p362–363).
	// A target's squares along the chain start from its token's width (p363; M150).
	const chain = targets.map((entry) => ({ ...entry, distance: distanceBetween(from, entry.token) ?? 0, spans: Math.max(1, Math.round(entry.token?.document?.width ?? entry.token?.width ?? 1)) }))
		.sort((a, b) => a.distance - b.distance)
		.map((entry, index) => ({ ...entry, square: index + 1 }));
	if (target && hiddenFrom(target.actor, actor)) warn("spycraft.attack.targetHidden", { name: target.token.name });
	// Feats' and class abilities' rules (module/actions/feat-rules.js): those the dialog can't decide are boxes.
	// How far past the attacker's Reach a melee target stands, edge to edge on the map (Dueling Basics, p180; M74).
	const gapAt = (feet) => (melee && target && feet > 0 ? reachGap(measuredFeet(feet, situation), reach) : undefined);
	// M151: what the system can tell of the boxes it used to ask. A square beside the attacker free to step into (Circling
	// Stance, p181), read only for a character whose rules ask it; the action rule a feat's final attack comes from
	// (Opportunist, p177), unknown in the dialog unless its button opened it; Snake Strike's die with this weapon (p177);
	// and whether the map's light is read, which a sight's note gives way to (p319, p321).
	const besideFree = dialogRules.some((rule) => rule.when?.emptyBeside !== undefined) ? emptyBesideOf(actor, from) : undefined;
	const presetRule = preset?.finalRule ?? (preset?.finalFrom && preset.finalFrom !== "feat" ? "" : undefined);
	const attackContext = {
		...roller, weapon: weaponContext, aimed, braced: actor.statuses.has("braced"),
		emptyBeside: besideFree, finalRule: presetRule, mapLight: readsMap("light"), finalFrom: preset?.finalFrom ?? "",
		// Melee, CQB or beyond as the map stands (p329), as the roll reads the distance the dialog starts from (M209).
		band: target && distance != null ? rangeBand(distance, { reach, cqb: cqbRangeOf(actor) }) : undefined,
		target: target ? { ...targetContext(target.actor, actor, dialogRules, { weapon: weapon?.id ?? "" }), flanked: flanks, reachGap: gapAt(distance) } : undefined
	};
	// A rule the action and trick chosen settle either way is settled at the roll, which reads them, so it gets no box
	// (M209): CQB Basics' +1 within CQB Range, or Soldier of Fortune's with Autofire on a weapon that can't Autofire.
	const later = actions.flatMap((action) => [...new Set(["none", ...tricks, ...featTricks.map((rule) => rule.key)])].map((trick) => ({ action, trick })));
	const offeredRules = new Map([
		...rollRules(actor, "attack", attackContext, { scope: "attack", rules: dialogRules, later }).offered,
		...rollRules(actor, "damage", attackContext, { rules: dialogRules, later }).offered
	].map((entry) => [entry.ref, entry]));
	const featToggles = ruleToggles(actor, [...offeredRules.values()]);
	// The target's rules that may make their cover ¼ better and can't be told, asked too: ticked to start with when likely
	// (Aquatic Training, Home Turf, p208–209; M89).
	// Each further target's too, while the choices so far attack it (attacksOthers): a Strafe, a dart's or shuriken's
	// attacks (p306–307), Hurricane Kick's (p188).
	const attacksOthers = [
		...(actions.includes("strafe") ? ["strafe:*"] : []),
		...(standardEffects.flurry > 1 ? tricks.map((trick) => `standardAttack:${trick}`) : []),
		...featTricks.filter((rule) => rule.split).flatMap((rule) => trickActionsOf(rule).map((action) => `${action}:${rule.key}`))
	].join(" ");
	const coverTargets = targets.slice(0, attacksOthers ? undefined : 1)
		.filter((entry, index, list) => list.findIndex((other) => other.actor === entry.actor) === index)
		.map(({ actor: other, token }, index) => ({
			actor: other, name: token.name, field: index ? `coverRules-${token.id}` : "coverRules", show: index ? attacksOthers : "",
			toggles: ruleToggles(other, (index ? coverRulesOf(other) : situation.coverRules).offered)
		}));
	// Tradeoffs the player may take on this attack: a penalty for damage (All-Out Attack, Bullseye).
	// No Quarter gives up sneak attack dice, as many as the character has (p197).
	// Only dice the attack would deal: the feats' on a flanked or defenceless target, as the dialog's sneak field counts
	// them (p341), and an ambush's on anyone (F-115).
	const sneakHeld = (target && (flanks || targetOpen(target.actor)) ? actor.system.sneakAttack ?? 0 : 0) + (standardEffects.sneakDice ?? 0);
	const tradeoffs = dialogRules.filter((rule) => rule.kind === "tradeoff" && matchWhen(rule.when, attackContext) !== false && (rule.trade !== "sneak" || sneakHeld > 0))
		.map((rule, index) => ({
			// Its words without its name before them, which the dialog shows already (F-108).
			index, ref: rule.ref, name: rule.name, text: rule.text === rule.name ? "" : withoutName(rule.text, rule.name), max: rule.trade === "sneak" ? Math.min(rule.max, sneakHeld) : rule.max, rule,
			// Shown only with the actions and tricks it may go with (Bullseye's 1-shot Standard Attack, p182; F-115).
			show: shownWith(later, (choice) => matchWhen(rule.when, { ...attackContext, ...choice }) !== false)
		}));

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
	return { situation, aimFeet, distance, aimed, chase, reach, melee, flanks, unaware, armor, firearm, fixedAction,
		coupTricks, featTricks, trickDeclined, grappleWith, trickToGrapple, actions, tricks, trickActions, strength, chain, gapAt,
		attackContext, featToggles, coverTargets, tradeoffs, adjustedMorale, fluidFor, showCost };
}

/** rollAttack's third step: the attack dialog, with what the map and the round already say. */
async function askAttack(state) {
	const { target, flanks, actor, weapon, missile, aimSpot, aimFeet, distance, chase, kind, system, has, sighted,
		actions, tricks, featTricks, trickDeclined, trickActions, armor, indirectCapable, guidance, lock, adjustedMorale, indirectOnly,
		outOfSight, ammo, profile, volleyLimit, firearm, squareLimit, chain, opposed, charge, preset, fixedAction, effects,
		aimed, situation, unaware, coverTargets, featToggles, tradeoffs, untargeted, quick, trickToGrapple, showCost,
		bash, from, roller, dialogRules } = state;
	const form = await formDialog("attack", {
		// Sneak attack dice the feats give, for a target that's flanked or can't defend itself (p341). An ambush's in the
		// surprise round it opened, against anyone, are a rule's (sneakDice, module/actions/ambush.js, p170).
		sneak: target && (flanks || targetOpen(target.actor)) ? actor.system.sneakAttack ?? 0 : 0,
		weapon: weapon?.name ?? t("spycraft.attack.unarmed"),
		target: target?.actor.name ?? "",
		aimedAt: missile ? t("spycraft.attack.missileAimedAt", { weapon: missile.weapon, defense: CRUISE_MISSILE.defense })
			: aimSpot ? t("spycraft.attack.aimedAt", { feet: aimFeet ?? "?" }) : "",
		// A cruise missile flies for the rounds the GC says (p300; M146).
		cruise: Boolean(weapon) && isCruiseMissile(weapon.name) && !missile,
		cruiseRounds: CRUISE_MISSILE.rounds,
		distance: distance ?? "",
		chaseRange: chase ? t("spycraft.attack.chaseRange", chase) : "",
		ranged: kind !== "melee" && kind !== "unarmed",
		melee: kind === "melee",
		oneHanded: system?.hands === 1,
		twoHanded: system?.hands === 2,
		finesse: has("FIN") && sighted.trained,
		// Finesse is the attacker's choice (p303): it starts ticked only when Dexterity gives more damage than Strength (F-064).
		finesseBetter: attributeDamage({ strength: actor.system.attributes.str.value, dexMod: actor.system.attributes.dex.mod, finesse: true })
			> attributeDamage({ strength: actor.system.attributes.str.value, dexMod: actor.system.attributes.dex.mod }),
		convertible: kind === "unarmed" || kind === "melee" || kind === "hurled",
		actionOptions: actions.map((action) => ({ value: action, label: t(`spycraft.attack.actions.${action}`) })),
		// Each with the actions it goes with, so the dialog lists only those of the action chosen (toggleAttackFields;
		// F-148): the book's with a Standard Attack (p356), a feat's with its own. A trick that must move toward its target
		// first is made from its own button, which checks the move (Driving Punch, Spear Charge, p181, p187; F-178), unless
		// that opened the dialog; one whose move is optional (Roll, Leap, Shadow Walk, p189–190) may be picked here too.
		trickOptions: [
			...tricks.map((trick) => ({ value: trick, label: t(`spycraft.attack.tricks.${trick}`), actions: trick === "none" ? "" : "standardAttack" })),
			...featTricks.filter((rule) => trickActionsOf(rule).some((action) => actions.includes(action)) && (trickWithoutMove(rule) || preset?.trick === rule.key))
				.map((rule) => ({ value: rule.key, label: `${rule.text} (${rule.name})`, actions: trickActionsOf(rule).join(" "), declines: (trickDeclined.get(rule.key) ?? []).join(" ") }))
		],
		trickActions,
		bounce: tricks.includes("bounce"),
		// At most the Dex bonus in surfaces (p356; M150).
		bounceMost: bounceLimit(actor),
		armorOptions: ["", "P", "M", "F"].map((type) => ({ value: type, label: type ? t(`spycraft.armorTypes.${type}`) : t("spycraft.attack.noArmor") })),
		// A Cheap Shot's weakness, chosen before the attack (p357).
		weaknessOptions: CHEAP_SHOT_WEAKNESSES.map((key) => ({ value: key, label: t(key === "speed" ? "spycraft.agent.speed" : `spycraft.attributes.${key}`) })),
		// A vehicle Called Shot takes −6 (p292), moderate armor's penalty.
		armor: target?.actor.type === "vehicle" ? "M" : armor.armorType,
		helmet: armor.helmet,
		coverOptions: coverOptions(),
		// One unnamed modifier stands above the Advanced fold (M185); the guide says what the game counts itself (M187).
		guideRows: guideRows("attack"),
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
		// Hot-loaded rounds widen the error range (p319; M146).
		ammoError: profile.error ? t("spycraft.ammo.loadError", { error: profile.error }) : "",
		maxVolleys: Math.max(1, volleyLimit),
		firearm,
		strafe: actions.includes("strafe"),
		maxSquares: Math.max(1, squareLimit),
		squares: Math.max(1, Math.min(squareLimit, chain.length || 1)),
		// Each Strafe target keeps its own distance and cover (p347, p349).
		chain: chain.map((entry) => ({ id: entry.token.id, name: entry.token.name, square: entry.square, spans: entry.spans, distance: entry.distance || "" })),
		finalOptions: Object.keys(FINAL_ATTACK).map((key) => ({ value: key, label: t(`spycraft.attack.finalFrom.${key}`) })),
		// An item the target carries, which a Standard Attack may aim at instead (p331; M117).
		aimItems: target && !opposed && !charge ? carriedItems(target.actor).map((item) => ({ value: item.id, label: item.name })) : [],
		actionSelected: actions.includes(preset?.action) ? preset.action : fixedAction ?? (actions.includes("standardAttack") ? "standardAttack" : actions[0] ?? "standardAttack"),
		finalSelected: preset?.finalFrom ?? "",
		// A trick chosen already, such as one whose move was made first (module/actions/style-moves.js, M69).
		// A group attack's Burst (M154) is one of the basic tricks.
		trickSelected: preset?.trick && (featTricks.some((rule) => rule.key === preset.trick) || tricks.includes(preset.trick)) ? preset.trick : "none",
		grappling: isGrappling(actor),
		matchGrade: Boolean(effects.matchGrade),
		aimed,
		braced: actor.statuses.has("braced"),
		flanks,
		// A target that can't be flanked (p84, p86) leaves the box off, and it can't be ticked.
		unflankable: situation.unflankable,
		unawareShown: unaware.shown,
		unawareTicked: unaware.ticked,
		// Firing into melee, or while in it (p330), as the tokens stand.
		intoMelee: situation.intoMelee,
		outOfMelee: situation.outOfMelee,
		// A hostage gives ½ cover (p344); walls between the two give what the map shows (p347).
		coverSelected: situation.coverStep,
		coverTargets,
		featToggles,
		tradeoffs,
		// A Disarm's opposed check and a charge's setting check ask nothing of a target, its range or its cover.
		limited: untargeted,
		// A weapon found with Table 5.12 is improvised (p349).
		improvisedSelected: isImprovised(weapon),
		// A weapon not in hand is drawn first, which takes its own action (p358).
		// Not one a feat counts as readied wherever it's carried (Knife Basics' knives, p181; F-124).
		drawFirst: !untargeted && !readyToUse(weapon) && !alwaysReadied(actor, weapon),
		// One on the ground is picked up first, by the same step as the sheet's button (p358; F-022).
		pickUpFirst: weapon?.system?.ready === "dropped",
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
		// A quick attack takes the dialog's defaults without showing it (M153); an explosive's setting is always asked.
		quick: quick && !charge,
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
			// The read-out and the Advanced fold (M185), wired last so the fields above react first.
			// A shotgun clubbing is estimated as its heavy club (p185; F-109); a shield bash has no estimate.
			wireAttackDialog(root, dialog, {
				actor, weapon: !bash ? weapon : undefined, target, from, tradeoffs, featToggles,
				known: { situation, roller, rules: dialogRules }
			});
		}
	});
	if (!form) return { result: null };
	return { form };
}

/** rollAttack's fourth step: the dialog's choices read and held to the rules, and the actions that make no attack check of their own. */
async function attackChosen(state) {
	const { indirectOnly, indirectCapable, form, outOfSight, sighted, weapon, guidance, target, actions, actor, cornered,
		untargeted, command, profile, system, tradeoffs, featTricks, tricks, stepContext, targets, from, situationOf, reach,
		melee, earlyEffects, distance, situation, category, effects, ammo, grappleWith, kind, preset, coupTricks, chain,
		squareLimit, volleyLimit, qualityList } = state;
	let { opposed } = state;
	// An indirect fire attack targets a square; relayed by a forward observer, it's capped at their Tactics result (p302).
	const indirect = indirectOnly || (indirectCapable && Boolean(form.indirect));
	const basics = indirect ? outOfSight : sighted;
	if (!basics.allowed) return { result: warn("spycraft.attack.trainedOnly", { weapon: weapon.name }) };
	const observer = forwardObserver(indirect ? num(form.observer) : 0);
	// A lock-on check fires nothing; a shot without a lock takes −20 (p302).
	const lockCheck = Boolean(guidance && form.lockOn && target);
	const guide = guidance ? SELF_GUIDANCE[guidance] : null;
	if (!observer.allowed) return { result: warn("spycraft.attack.observerFailed") };
	// A weapon with no Standard Attack (a natural attack that's a Kick action, p451) falls back on its first action.
	const action = actions.includes(form.action) ? form.action : actions.includes("standardAttack") ? "standardAttack" : actions[0] ?? "standardAttack";
	// A trample's target is at least 1 Size smaller, and a swallow's at least 2 (Table 7.12's notes, p451).
	const naturalKind = weapon?.getFlag(SYSTEM_ID, NATURAL_KIND_FLAG) ?? "";
	if (naturalKind && target && !untargeted) {
		const fits = naturalAttackSize(naturalKind, sizeSteps(actorSize(actor), actorSize(target.actor)));
		if (!fits.allowed) return { result: warn("spycraft.npc.natural.tooBig", { weapon: weapon.name, name: target.token.name, sizes: fits.smaller }) };
	}
	// A held character may only try to break free; a bound one can still kick (p342, p344, p360).
	const limited = attackBlock(actor.system.conditionEffects, action, { cornered });
	if (limited) return { result: warn(`spycraft.combat.${limited}`, { name: actor.name }) };
	// A nauseated character makes 1 final attack a round (p344).
	const finalSpent = finalAttackBlock(actor, action);
	if (finalSpent) return { result: warn(finalSpent.key, finalSpent.data) };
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
		if (!game.user.isGM) return { result: null };
	}
	// A taunted character must attack the taunter (p363; M142).
	if (!tauntAllows(actor, { attack: true, target: untargeted ? null : target?.actor ?? null })) return { result: null };
	// In a grapple, holder or held, the only action besides free ones is the grapple's opposed check (p359; F-031), so the
	// attack is refused before any weapon is drawn. A Coup de Grace a feat grants on the pinned opponent is the hold's own.
	if (action !== "grapple" && !preset?.coupPinned && refusedInGrapple(actor)) return { result: null };
	const featTrick = featTricks.find((rule) => rule.key === form.trick && trickActionsOf(rule).includes(action)) ?? null;
	const trick = (action === "standardAttack" && tricks.includes(form.trick)) || featTrick ? form.trick : "none";
	const mode = fireMode(action, trick);
	// The features' steps once the choices are made, before anything is drawn or spent: Vitalize's teammate, a weapon
	// quirk's refusal.
	Object.assign(stepContext, { action, trick, featTrick, mode });
	const chosen = await runAttackSteps("chosen", stepContext);
	if (chosen) return { result: chosen.result };
	// Hurricane Kick: its kicks may go to other opponents the user targets within reach (p188; M74).
	let kickTargets = null;
	if (featTrick?.split && target) {
		const others = targets.slice(1).filter((entry) => inReach(distanceBetween(from, entry.token) ?? 0, situationOf(entry), { reach, melee }));
		const { splitKicks } = await import("../strikes.js");
		kickTargets = await splitKicks(featTrick, target, others);
		if (kickTargets === false) return { result: null };
	}
	// Darts and shuriken: each of the half action's 2 or 3 Standard Attacks may go at another opponent the user targets,
	// asked as Hurricane Kick's kicks are (p306–307; M151). Without others targeted, they all go at the first.
	const flurryAttacks = !untargeted && action === "standardAttack" && !featTrick ? earlyEffects("standardAttack").flurry || 1 : 1;
	if (flurryAttacks > 1 && target && targets.length > 1) {
		const { splitKicks } = await import("../strikes.js");
		kickTargets = await splitKicks({ attacks: flurryAttacks, text: weapon?.name ?? "" }, target, targets.slice(1), { hint: "spycraft.knownBoxes.flurrySplitHint", tooMany: "spycraft.knownBoxes.flurryTooMany" });
		if (kickTargets === false) return { result: null };
	}
	const feet = num(form.distance);
	// As the player typed it, else the map's, which Melee Range measures edge to edge (p329).
	const measured = feet > 0 ? feet : distance;
	const meleeFeet = measuredFeet(measured, situation);
	// A Disarm needs an opponent holding a weapon (p358), known before any weapon is drawn for it.
	if (action === "disarm" && !opposed) {
		if (!target) return { result: warn("spycraft.disarm.noTarget") };
		if (!drawnWeapons(target.actor).length) return { result: warn("spycraft.disarm.unarmed", { name: target.token.name }) };
	}
	// Cover Fire's opponent may not be engaged in melee (p358), as the dialog's box has it. The GC may go on.
	if (action === "coverFire" && target && form.intoMelee) {
		warn("spycraft.attack.coverFireMelee", { name: target.token.name });
		if (!game.user.isGM) return { result: null };
	}
	// A weapon not in hand is drawn first, with its own action (p358); hands already full stop the attack.
	if (!untargeted && !(await readyForAttack(actor, weapon))) return { result: null };
	// Cover Fire and Suppressive Fire make no attack check of their own (p358, p363).
	if (action === "coverFire" || action === "suppressiveFire") {
		return { result: layDownFire(actor, weapon, action, { target, feet, category, strMod: actor.system.attributes.str.mod, effects, ammo, from, load: profile.load, ammoKind: profile.kind }) };
	}
	// A grapple is an opposed Athletics contest (p359), and so is a Clobber, its trick (p178; M90).
	if (action === "grapple") {
		const grappling = { target, weapon, distance: meleeFeet, reach };
		const posted = featTrick?.clobber ? await startClobber(actor, grappling)
			: await startGrapple(actor, { ...grappling, convert: Boolean(form.convert), anyHands: grappleWith, untrained: !sighted.trained });
		// Grapple has the Proficiency tag: untrained, it takes the round, which nothing shortens (Table 5.15, p354).
		if (posted) await takeAction(actor, ACTIONS.grapple.time, { untrained: !sighted.trained, attack: true });
		if (posted) await answerTaunt(actor, target?.actor ?? null);
		return { result: posted };
	}
	// Underwater, only unarmed, melee and explosive attacks can be made without special gear (p351).
	const standing = attackerStanding(actor);
	const { underwater } = standing;
	if (barredUnderwater(underwater, kind, qualityList) && !game.user.isGM) return { result: warn("spycraft.attack.underwaterKind") };
	// A Coup de Grace needs a helpless target within reach (p358).
	// Curb Stomp may make it on a target who's only sprawled (p187).
	if (action === "coupDeGrace" && (!target || !(coupDeGraceAllowed(target.actor) || coupOnSprawled(featTrick, target.actor) || coupOnPinned(actor, preset, target.actor)))) {
		return { result: warn(coupTricks.length ? "spycraft.styleMoves.coupNeedsSprawled" : "spycraft.attack.coupNeedsHelpless") };
	}
	// Strafe: each target's square along the chain, as the player set them, and squares enough to reach the last.
	// A target across several of the chain's squares is attacked once in each (p363; M150).
	const strafed = action === "strafe" ? strafeSquares(chain.map((entry) => ({
		...entry,
		square: Math.max(1, Math.trunc(num(form[`square-${entry.token.id}`])) || entry.square),
		spans: Math.max(1, Math.trunc(num(form[`spans-${entry.token.id}`])) || entry.spans),
		distance: num(form[`distance-${entry.token.id}`]) || entry.distance,
		// In quarters; what it adds to Defense is worked out once the attack's rules are read (coverAgainst).
		cover: num(form[`cover-${entry.token.id}`])
	}))) : [];
	if (action === "strafe" && !strafed.length) return { result: warn("spycraft.attack.strafeNoTargets") };
	const lastSquare = Math.max(0, ...strafed.map((entry) => entry.square));
	if (lastSquare > squareLimit) return { result: warn("spycraft.attack.strafeTooFar", { squares: squareLimit }) };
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
		if (!game.user.isGM) return { result: null };
	}
	// A tornado makes hurled attacks impossible (Table 7.3, p404; M144). The GC may go on.
	if (windBars(actor, { ranged, kind, category })) {
		warn("spycraft.events.weather.noHurled");
		if (!game.user.isGM) return { result: null };
	}
	// An overloaded character can't throw anything (Table 4.4, p220); a lighter load shortens the throw's increment.
	const load = actor.system.loadout?.carrying?.load ?? "light";
	if ((thrown > 0 || kind === "hurled") && thrownIncrement(1, load) === null) {
		warn("spycraft.attack.overloadedThrow", { name: actor.name });
		if (!game.user.isGM) return { result: null };
	}
	// A Disarm (p358): an opponent in Reach, or CQB Range with a ranged weapon, who holds a weapon. Its contest card
	// goes first; this attack card is the acting side's check.
	let disarmContest = null;
	if (action === "disarm" && !opposed) {
		if (disarmInRange({ feet: ranged ? measured : meleeFeet, ranged, reach, cqb: cqbRangeOf(actor) }) === false) {
			warn("spycraft.disarm.outOfRange", { name: target.token.name });
			if (!game.user.isGM) return { result: null };
		}
		const started = await startDisarm(actor, {
			weapon, target: target.actor, targetName: target.token.name, ranged,
			twoHands: Boolean(form.twoHands && system?.hands === 1) || (system?.hands === 2 && !form.oneHand)
		});
		if (!started) return { result: null };
		disarmContest = started.message;
		opposed = { contest: { message: started.message.id, side: "a", round: 1 }, action: "disarm", modifiers: started.modifiers };
	}
	return { indirect, basics, observer, lockCheck, guide, action, featTrick, trick, mode, kickTargets, feet, standing,
		underwater, strafed, volleys, finalFrom, adjacent, nextTo, band, thrown, ranged, load, disarmContest, opposed };
}

/** rollAttack's fifth step: the feats' and abilities' rules for the choices made, the attack bonus assembled and the shots it fires. */
async function attackRuled(state) {
	const { opposed, charge, form, featToggles, actor, weapon, system, category, thrown, profile, load, situation,
		lentEarly, trickDeclined, qualityList, weaponContext, attackContext, action, trick, band, indirect, preset, finalFrom, feet,
		ranged, target, adjacent, gapAt, distance, featTrick, command, tradeoffs, has, stepContext, kind, missile, ranges,
		guidance, standing, basics, volleys, nextTo, guide, lockCheck, lock, chase, mode, underwater, adjustedMorale, ammo,
		disarmContest, strafed } = state;
	let { effects } = state;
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
	// A trick that needs the weapon without a lent quality declines it, whatever the box says (Impale, p182; F-117).
	const declined = new Set([
		...(lentEarly.some((quality) => quality.code === "FIN") && !form.finesse ? ["FIN"] : []),
		...(featTrick ? trickDeclined?.get(featTrick.key) ?? [] : [])
	]);
	if (declined.size) {
		qualityList.splice(0, qualityList.length, ...qualityList.filter((quality) => !declined.has(quality.code)));
		weaponContext.qualities = qualityList.map((quality) => quality.code);
	}
	const finalContext = {
		// The opponent's side of a Disarm is a Standard Attack made to resist it, as sure grip names it (p304).
		...attackContext, action: opposed?.action ?? action, trick, band, indirect, aimed: Boolean(form.aim) && action !== "finalAttack", braced: Boolean(form.brace),
		// The Cheap Shot's weakness, as its hit will land it (Caustic's at Charisma, p20; F-305).
		...(trick === "cheapShot" ? { weakness: CHEAP_SHOT_WEAKNESSES.includes(form.weakness) ? form.weakness : CHEAP_SHOT_WEAKNESSES[0] } : {}),
		finalRule: finalRuleOf({ preset: preset?.finalRule, action, finalFrom }),
		// What a final attack answers (FINAL_ATTACK), "" for any other attack: Serviceman's Suppressive Fire bonus (p27; F-325).
		finalFrom: finalFrom ?? "",
		feet, increments: ranged && feet > 0 ? rangePenalty(feet, early.increment, early.step).increments : 1, ammo: profile.kind,
		weapon: { ...weaponContext, ranged, improvised: Boolean(form.improvised) },
		target: target ? { ...attackContext.target, flanked, adjacent, reachGap: ranged ? undefined : gapAt(feet > 0 ? feet : distance) } : undefined
	};
	const rules = actorRules(actor);
	const attackRules = rollRules(actor, "attack", finalContext, { ticked, scope: "attack", base: profile.effects, rules });
	const damageRules = rollRules(actor, "damage", finalContext, { ticked, rules });
	// In a chase, whoever drives or pilots has 1 half action a round, and fires a vehicle weapon whose attack takes a full
	// action by multi-tasking (p299, p367, p100; M121): a synergy penalty, 3 more error range, and 1 more die a threat.
	// An ability that makes the attack a half action needs none (Gunnery, p53).
	const attackAt = { category, subCategory: system?.subCategory ?? "", action };
	// What the attack's action costs, unless a preset or trick sets it: the weapon's or the action's own (attackTime).
	const setTime = preset?.time ?? featTrick?.time;
	const multitask = purpose === "attack" ? pilotMultitask(actor, {
		category, time: setTime ?? sureAttackTime(actor, { ...attackAt, rules, context: finalContext })
	}) : null;
	// Counted as the attack's rules are; the card's note says what it cost.
	withMultitask(attackRules, multitask);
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
		const amount = tradeoffAmount(tradeoff, form[`tradeoff-${tradeoff.index}`]);
		if (!amount) continue;
		if (tradeoff.rule.trade === "sneak") {
			const given = Math.min(amount, sneakDealt - sneakGiven);
			sneakGiven += given;
			attackRules.threat += given;
			continue;
		}
		attackRules.modifiers.push(tradeoffPenalty(tradeoff, amount));
		damageRules.modifiers.push({ label: "feat", name: tradeoff.name, value: amount * (tradeoff.rule.damage ?? 1), ref: tradeoff.ref });
		if (tradeoff.rule.missFlatFooted) attackRules.effects.missFlatFooted = true;
	}
	// Flamethrower Basics' flamethrowers ignore the imprecise quality (p183).
	withImprecise(attackRules.effects, has("IMP"));
	// A Cheap Shot that misses leaves the attacker flat-footed (p357).
	if (trick === "cheapShot" && !attackRules.effects.cheapShotSafe) attackRules.effects.missFlatFooted = true;
	// A melee attack past Reach: Dueling Basics' 5 ft. beyond it, once a round, leaves the attacker flat-footed on a miss
	// (p180); further out, or without it, the target is out of reach (p329). The GC may go on.
	const pastReach = purpose === "attack" ? finalContext.target?.reachGap ?? 0 : 0;
	if (pastReach > 0 && attackRules.effects.reachStretch >= pastReach) attackRules.effects.missFlatFooted = true;
	else if (pastReach > 0) warn("spycraft.strikes.outOfReach", { name: target.token.name, feet: pastReach });
	effects = attackRules.effects;
	// The features' steps once the rules are read, before the damage is worked out from them: Battle Cry's save.
	Object.assign(stepContext, {
		purpose, kind, effects,
		damageTypes: () => damageTypes(actor, { weapon, action, form, profile: { ...profile, effects }, qualities: qualityList, feet, command })
	});
	const ruled = await runAttackSteps("ruled", stepContext);
	if (ruled) return { result: ruled.result };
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
	// Underwater, a submersible weapon reaches 5 range increments (SUB; F-063).
	const submerged = Boolean(underwater) && has("SUB");
	const { increment, unloaded, limit: reachLimit, step } = weaponRange(system, category, { thrown, strMod, effects, load, mph, submerged });
	const incrementsTo = (distance) => (ranged && distance > 0 ? rangePenalty(distance, increment, step) : { penalty: 0, increments: 1 });
	const reachRange = incrementsTo(feet);
	// Past its maximum range a weapon can't be used effectively (p349): a player's attack is refused, and the GC, warned,
	// may go ahead, as the map may be wrong (F-039), as with a maneuver out of reach. So is a Strafe with a target past it.
	if (ranged && outOfRange(reachRange.increments, increment, reachLimit)) {
		warn("spycraft.attack.outOfRange");
		if (!game.user.isGM) return { result: null };
	}
	for (const entry of strafed) {
		if (!outOfRange(incrementsTo(entry.distance).increments, increment, reachLimit)) continue;
		warn("spycraft.attack.strafeOutOfRange", { name: entry.token.name });
		if (!game.user.isGM) return { result: null };
	}
	// A telescopic sight's increments an aimed shot ignores (p321); its rule holds only when the shot is aimed.
	const scoped = (range) => ({ ...range, penalty: scopedPenalty(range, effects.ignoredIncrements) });

	// A final attack gets nothing from Aim (p358, p363).
	const aim = Boolean(form.aim) && action !== "finalAttack";
	const twoHands = Boolean(form.twoHands) && system?.hands === 1;
	// A weapon with hang time fired 2 or more increments out makes its check rounds later (Table 4.79, p302).
	// A cruise missile has none, but flies as many rounds as the GC says, held on a note it may be shot down from (p300; M146).
	const cruise = Boolean(weapon) && isCruiseMissile(weapon.name) && !missile;
	const delay = missile ? 0 : cruise ? cruiseRounds(form.cruiseRounds)
		: ranged && hasHangTime({ category, subCategory: system?.subCategory ?? "", indirect, name: weapon?.name ?? "" }) ? hangTime(reachRange.increments) : 0;
	// A terminal-guided attack must be aimed, and aimed again each round of its hang time (p302); the note counts those.
	// A laser-guided one's Aims may be taken by whoever paints the target with a designator (p302; M146).
	const guided = isTerminalGuided(qualityList) ? {
		aimed: aim && action === "standardAttack", range: sightedRange(actor, reachRange.penalty), rounds: delay,
		...(isLaserGuided(qualityList) ? { laser: true } : {})
	} : null;
	// Overheat: Full Auto fire in rounds running widens the error range until the weapon cools (p304).
	const overheats = has("OVH") && Boolean(weapon);
	const heatNow = { combat: game.combat?.started ? game.combat.id : "", round: game.combat?.started ? game.combat.round : 0, scene: epochs().scene };
	const heatError = overheats ? overheatError(system.heat, heatNow, ranges.errorRange) : 0;
	// Chaff and flares the target launched this round confuse thermal- and radar-guided missiles (p294).
	const confused = target?.actor.type === "vehicle" && confusedByCountermeasures(guidance, target.actor.system.countermeasures, roundKey())
		? COUNTERMEASURES_ERROR : 0;
	attackRules.modifiers.push(...installedModifiers(actor, weapon));
	// What a final attack takes, such as a critical Trip's −4 (p363).
	if (action === "finalAttack" && Number(preset?.penalty)) attackRules.modifiers.push({ label: "feat", name: preset.penaltyName ?? "", value: Math.trunc(Number(preset.penalty)) });
	// A bonus with the next attack on this target, and a teammate's Autofire Mastery hit on it this round (p182, p359,
	// p363), as the estimate counts them (targetAttackModifiers). The next attack's bonus is spent once it's made.
	const nextBonus = target && purpose === "attack" ? nextAttackModifiers(actor, target.actor) : [];
	if (target && purpose === "attack") attackRules.modifiers.push(...targetAttackModifiers(actor, target.actor, { ranged }));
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
		errorRange: ranges.errorRange,
		threatRange: ranges.threatRange,
		action,
		trick,
		volleys,
		options: {
			// What the targeting readout's estimate adds up too (module/actions/attack-estimate.js).
			...attackOptions(actor, {
				system, category, kind, attribute: basics.attribute, ranged, adjacent, nextTo, target: target?.actor, distancePenalty: scoped(reachRange).penalty,
				guide, unlocked: Boolean(guidance && !lockCheck && !lock), guided, delay, rules: attackRules, chaseEdge: chase?.edge, qualities: qualityList,
				choices: {
					action, aim, brace: Boolean(form.brace), braceArc: braceCovers(actor, target?.token),
					intoMelee: Boolean(form.intoMelee), outOfMelee: Boolean(form.outOfMelee),
					flanking: flanked, mode, twoHands, calculated: Boolean(form.calculated)
				}
			}, standing),
			oneHand: Boolean(form.oneHand) && system?.hands === 2,
			// An automatic grenade launcher's volleys are 1 shot each (Table 4.57 Ω, p272).
			volleyShots: system?.quirks?.volleyShots ?? 0,
			thrown,
			// A medium or heavier load shortens a throw's increment (Table 4.4, p220), so the range penalty says so (F-042).
			...(ranged && increment < unloaded && reachRange.penalty < 0
				? { rangeName: t("spycraft.attack.rangeLoad", { load: t(`spycraft.loads.${load}`), increment }) } : {}),
			improvised: Boolean(form.improvised),
			convert: Boolean(form.convert),
			calledShot: { armor: form.armor ?? "", helmet: Boolean(form.helmet) },
			surfaces: bounceSurfaces(actor, form.surfaces),
			// The dialog asks for one unnamed modifier (M187); the game counts the named ones and the ranges' sources.
			unnamed: num(form.unnamed),
			// Violent widens every threat range by 2 (p410).
			// A chase's Attack Advantage chosen more than once widens it too (p369).
			threatIncrease: campaign.attackThreat + attackRules.threat + (chase?.edge?.threat ?? 0),
			// All thumbs, a fault and a hot load come with the weapon (weaponRanges). Clumsy after moving widens it too (p448),
			// and a Disarm's own +2 comes with its action (p358). Diurnal and nocturnal cost 4 in the wrong light (p449–450).
			errorIncrease: ranges.errorIncrease
				+ standing.npc.errorIncrease + attackRules.error + heatError + confused
				+ (underwater && kind === "melee" ? UNDERWATER.meleeError : 0) + (underwater && kind === "explosive" ? UNDERWATER.explosiveError : 0)
				// A chase target's Defense Advantage chosen more than once widens the error range against it (p369).
				+ (chase?.edge?.error ?? 0)
				// A Black Cat's curse (p191).
				+ conditionCosts(actor.system.conditionEffects).error,
			// Bombard's and the explosive, grenade and guided Basics' cuts stop at 1 (p176–183; F-184).
			errorToOne: attackRules.errorToOne ?? 0,
			// What the final attack comes from, whose error range it takes (Suppressive Fire's +1, p363; M150).
			finalFrom,
			// Both Guns Blazing takes a handgun's final attack penalty away (p86).
			finalPenalty: finalFrom && !effects.noFinalPenalty ? FINAL_ATTACK[finalFrom].penalty : 0,
			// Adjusted fire's morale with an indirect attack at the same target (p302).
			morale: indirect ? adjustedMorale : 0
		}
	});

	// Flamethrower Basics and Rock and Roll! use fewer shots, rounded up (p183–184).
	// A weapon whose volleys are 1 shot already (an automatic grenade launcher, p272) has nothing for them to cut.
	const ownVolleys = (action === "autofire" || action === "strafe") && (system?.quirks?.volleyShots ?? 0) > 0;
	if (effects.shotScale && effects.shotScale !== 1 && !ownVolleys) assembled.shots = Math.ceil(assembled.shots * effects.shotScale - 1e-9);
	// Trick Shot's Strafe with a hurled weapon uses 1 shot however many squares it crosses (p185).
	if (action === "strafe" && effects.strafeShots) assembled.shots = effects.strafeShots;
	// Both barrels of a break-action shotgun fire at once, a shot each (p311; M137): with fewer loaded it can't be done.
	if (effects.extraShots > 0 && assembled.shots > 0) assembled.shots += effects.extraShots;
	// A lock-on check uses no shots (p302), nor does resisting a Disarm, nor a shotgun clubbing (p185; F-109).
	if (lockCheck || opposed?.action === "disarmResist" || weapon?.clubbing) assembled.shots = 0;
	// Darts and shuriken make 2 or 3 Standard Attacks in one half action, a shot each (p306–307).
	const flurry = action === "standardAttack" && purpose === "attack" ? effects.flurry || 1 : 1;
	assembled.shots *= flurry;
	const fired = ammo ? fireShots(ammo.loaded, assembled.shots) : null;
	if (fired && !fired.enough) {
		// A Disarm that can't be made takes back the contest it opened.
		if (disarmContest?.isOwner) await disarmContest.delete();
		return { result: warn("spycraft.ammo.notEnough", { weapon: weapon.name, loaded: ammo.loaded, needed: assembled.shots }) };
	}
	return { purpose, finalContext, rules, attackRules, damageRules, attackAt, setTime, multitask, sneakGiven, onHit,
		coup, campaign, increment, reachLimit, step, incrementsTo, scoped, twoHands, cruise, delay, guided, overheats,
		heatNow, nextBonus, assembled, flurry, fired, effects };
}

/** rollAttack's sixth step: the damage, each target's Defense and critical, the costs paid, and the card's state. */
async function attackCard(state) {
	const { actor, weapon, kind, basics, action, trick, form, twoHands, strength, profile, effects, qualityList,
		incrementsTo, command, thrown, damageRules, sneakGiven, feet, coverTargets, target, indirect, has, weaponContext,
		ranged, band, unaware, assembled, campaign, strafed, scoped, increment, purpose, missile, lockCheck,
		guide, guidance, chase, fluidFor, stepContext, distance, finalFrom, attackRules, fired, overheats, system, heatNow,
		mode, finalContext, observer, owned, opposed, category, volleys, ammo, adjacent, situation, aimSpot, rules, lock,
		onHit, featTrick, coup, step, multitask, charge } = state;
	const damageAt = (distance) => damageFor(actor, {
		weapon, kind, basics, action, trick, form, twoHands, strength, profile: { ...profile, effects }, qualities: qualityList, feet: distance,
		increments: incrementsTo(distance).increments, command, thrown, featDamage: damageRules.modifiers, sneakGiven
	});
	const damage = damageAt(feet);
	// An indirect fire attack meets its square's Defense, whatever cover stands in it (p302, p331).
	// A feat may make up to ¾ cover count a step less (Sharpshooter Basics, CQB Supremacy, p182, p184).
	// The target's cover of ¼ to ¾ may first be ¼ better (Aquatic Training, Home Turf, p208–209; M89).
	const raisedFor = (entry, steps) => {
		const boxes = coverTargets.find((other) => other.actor === entry?.actor);
		return raisedCover(steps, coverRulesOf(entry?.actor, { ticked: boxes ? tickedRules(form, boxes.toggles, boxes.field) : null }).rises);
	};
	const coverSteps = raisedFor(target, num(form.cover));
	const cover = coverDefense(coverSteps, { coverStep: effects.coverStep ?? 0, indirect });
	// A further target's cover, better and worse by the same rules.
	const coverAgainst = (entry, steps) => coverDefense(raisedFor(entry, steps), { coverStep: effects.coverStep ?? 0 });
	const ignoreDodge = damage.types.includes("laser") || (action === "autofire" && has("GAT")) || Boolean(effects.noDodge);
	// Each target's feats and abilities that certainly apply against this attack, for its Defense and the threat it cuts.
	const targetRules = new Map();
	const defenseRules = (actorTarget) => targetRules.get(actorTarget) ?? targetRules.set(actorTarget,
		defenseRulesFor(actorTarget, { weapon: { ...weaponContext, ranged }, band, action, trick, attacker: actor })).get(actorTarget);
	/** @param {Actor} actorTarget @returns {number} The target's Defense against this attack. */
	// What the attacker sees the dark with, the same against every target.
	const sights = sightsOf(actor, weapon);
	// The target the attacker counts unaware of any enemy is vulnerable to it (p344; M142).
	const unawareOf = (actorTarget) => unaware.shown && Boolean(form.unaware) && actorTarget === target?.actor;
	const defenseOf = (actorTarget) => defenseFor(actorTarget, actor, {
		ignoreDodge, effects, ranged, rules: defenseRules(actorTarget), weapon, sights, unaware: unawareOf(actorTarget)
	});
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
		return {
			uuid: entry.actor.uuid, name: entry.token.name, square: entry.square, defense: defenseOf(entry.actor), cover: coverAgainst(entry, entry.cover),
			range: sightedRange(actor, range.penalty),
			...criticalAgainst(entry.actor, (own ?? damage).types),
			...(own ? { damage: own } : {})
		};
	});
	// A Standard Attack aimed at an item the target carries meets the item's Defense: the holder's + its Size (p331; M117).
	const aimItem = purpose === "attack" && action === "standardAttack" && target && form.aimItem ? target.actor.items.get(form.aimItem) ?? null : null;
	// A Strafe's card shows each target's own DC; its overall DC is the easiest of them.
	// A Disarm's opposed checks and a charge's setting check meet no Defense (p314, p358).
	// A cruise missile in flight has Defense 20 (p300; M146).
	const defense = purpose !== "attack" ? null : missile ? CRUISE_MISSILE.defense : aimItem ? carriedDefense(aimItem, actor, defenseOf(target.actor)) : action === "strafe"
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
	// What each attack adds to the count, named for the stance it comes with (Furious Stance, p179; F-125).
	const raising = attackRules.applied.find((rule) => rule.key === "attackInitiative");
	const stance = raising?.when?.stance ? actor.system.rules?.find((rule) => rule.kind === "stance" && rule.key === raising.when.stance) : null;
	const fluid = fluidFor({ action, trick, twoHands, indirect }, { ...effects, attackInitiativeLabel: stance?.text || raising?.name || "" });

	// The features' steps once the attack could be made, before anything is spent: the target's Stand Off, then a
	// Transporter's for their cargo.
	Object.assign(stepContext, { weaponName: weapon?.name ?? t("spycraft.attack.unarmed"), distance: feet > 0 ? feet : distance });
	const ready = await runAttackSteps("ready", stepContext);
	if (ready) return { result: ready.result };
	// Cover Fire's final attack costs 1 action die (p358).
	if (finalFrom && FINAL_ATTACK[finalFrom].dice && (await spendRollerDice(actor, FINAL_ATTACK[finalFrom].dice)) === false) return { result: null };
	// A feat's or ability's own price in action dice (Fatal Attack's 1, p69).
	if (effects.diceCost > 0 && (await spendRollerDice(actor, effects.diceCost)) === false) return { result: null };
	// A feat's or ability's use is spent as the card posts, and given back if it's deleted.
	const ruleUses = await spendRuleUses(actor, [...attackRules.applied, ...damageRules.applied]);
	// The shots are gone once the attack is made, before its card posts.
	const spent = {
		...(fired && assembled.shots ? { "system.shots": fired.loaded } : {}),
		...(overheats && weapon.isOwner ? { "system.heat": heatAfter(system.heat, heatNow, mode === "F") } : {})
	};
	if (Object.keys(spent).length) await weapon.update(spent);
	const catchPhrase = catchPhraseOffer(actor);
	// The features' fields on the card, once its costs are paid: Gun-Fu's vengeance, Snake Strike's die.
	Object.assign(stepContext, { featWeapon: finalContext.weapon, featTarget: finalContext.target, applied: [...attackRules.applied, ...damageRules.applied] });
	const stepFields = await attackStepFields("card", stepContext);
	// How the attack looks: a shotgun firing shot sprays it, a slug is one round (module/rules/ammo.js); a suppressor hides
	// the muzzle flash (M158); the round loaded may change it, a tracer's track, an incendiary's fire, a blank's nothing
	// (M159). Kept on the card, so a hit animated as its damage is rolled looks the same, after the suppressor may be gone.
	const look = { shot: Boolean(effects.shot), ammo: profile.kind, suppressed: suppressorFitted(actor, weapon) };
	const card = {
		actor: actor.uuid,
		attribute: basics.attribute,
		bonus: assembled.bonus,
		modifiers: assembled.modifiers,
		cap: observer.cap,
		threat: critical.threat,
		error: assembled.error,
		// What moved the ranges, named on the card (All or Nothing, a Black Cat's curse; F-135).
		rangeNotes: cardRangeNotes(actor, attackRules),
		// Clean and Polished makes an error with a Possession cost 1 more die (p199), named in the dialog that asks the
		// dice (F-145).
		errorCost: Math.max(0, assembled.errorCost + (effects.missCost ?? 0)),
		...errorCostBy(assembled.errorCost + (effects.missCost ?? 0), attackRules.applied, ["missCost"]),
		// Safe Attack makes the critical misses that hit someone else cost 2 more (p71).
		...(effects.strayCost > 0 ? { strayCost: effects.strayCost } : {}),
		// The weapon it's made with, whose dice held apart may activate its threats (Favored Gear, p199; M92).
		// Its pick source too: only a Possession is the favored item, not mission gear of its name (F-153).
		...(owned ? { madeWith: owned.name, madeWithId: owned.id, madeWithSource: owned.system.pick?.source ?? "" } : {}),
		// All or Nothing's error may turn even a hit into a critical miss (p191).
		...(effects.anyAttackError ? { anyError: true } : {}),
		take: 0,
		// A Disarm is an opposed attack check, so it has no DC (p358).
		dc: defense == null ? null : defense + cover,
		...(opposed ? { contest: opposed.contest } : {}),
		mode: "active",
		boostable: true,
		// Tough Luck makes a Black Cat's target pay 1 more die a threat (p193), and a pilot multi-tasking in a chase 1 more (p100).
		threatCost: Math.max(0, critical.threatCost + (effects.critCost ?? 0) + conditionCosts(actor.system.conditionEffects).threatCost),
		// A miss leaves the attacker flat-footed (All-Out Attack, Bullseye, a Driving Punch…).
		...(effects.missFlatFooted ? { missFlatFooted: true } : {}),
		// A hit's Initiative Count gain (Gunplay, p85; module/rules/check-card.js cardFluid).
		...(effects.hitInitiative > 0 ? { hitFluid: { value: effects.hitInitiative, label: attackRules.applied.find((rule) => rule.key === "hitInitiative")?.name ?? "" } } : {}),
		// A standard NPC's threats stay threats unless it's treacherous (p331).
		noCritical: actor.type === "npc" && !actor.system.special && !actor.system.treacherous,
		// Accurate, and every other ability that does, rolls 2 dice a boost (p51, p65).
		perDie: doublesDice(actor.system.doubledDice, { attack: true, firstRound: firstRound() }) ? 2 : 1,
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
				...(weapon?.clubbing ? { clubbing: true } : {}),
				// So does a shield striking, as its bash (p287; M146).
				...(weapon?.shieldBash ? { shieldBash: true } : {})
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
			// A two-round burst lands 2 hits at most (2RB; F-063).
			...(has("2RB") ? { twoRound: true } : {}),
			// Safe action: a critical failure can't make it explode, so the chamber explosion row isn't offered (p304; M151).
			...(has("SAF") ? { safeAction: true } : {}),
			shots: assembled.shots,
			look,
			ammo: fired ? { left: fired.loaded, capacity: ammo.capacity } : null,
			// Deleting the card gives these shots back (module/actions/ammo.js).
			fired: fired && assembled.shots ? firedRecord(actor, weapon, assembled.shots) : null,
			ammoName: profile.item?.name ?? "",
			// Adjacent: within 5 ft., which an opponent's Dueling Mastery reads on a miss (p180).
			// Its cover may be Horde Basics' personal cover, which ignores the attacks that hit it (p176; M80).
			target: action === "strafe" ? null : target ? {
				uuid: target.actor.uuid, name: target.token.name, cover, adjacent: Boolean(adjacent) && feet <= 5,
				...(coverHitIgnored(num(form.cover), situation.ignoredCover) ? { coverIgnored: true } : {}),
				// Personal and scenery cover both there, as the map read them: a hit on the cover rolls which (p347; M142).
				...(num(form.cover) === situation.coverStep && situation.coverParts?.personal > 0 && situation.coverParts?.scenery > 0
					? { coverParts: situation.coverParts } : {})
			} : null,
			targets: action === "strafe" ? strafeTargets : null,
			// The spot on the map it was aimed at, with no one targeted (module/actions/area.js).
			...(aimSpot ? { aim: aimSpot } : {}),
			// The carried item it's aimed at, whose Damage save the hit calls for instead (p331; M117).
			...(aimItem ? { aimItem: { uuid: aimItem.uuid, name: aimItem.name } } : {}),
			// The cruise missile in flight it's fired at, whose Damage save the hit calls for (p300; M146).
			...(missile ? { missile: { note: missile.note, weapon: missile.weapon } } : {}),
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
			...stepFields.fields,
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
			// What a GC's Change target reads again against another target (M152): the range step, whether it's ranged and
			// ignores dodge, and the cover steps the attacker's feats take off.
			retarget: { ranged, step: step ?? RANGE_STEP, ignoreDodge, coverStep: effects.coverStep ?? 0 },
			// What the gear and feats leave to the players for this attack: a holster's ready time, a suppressor's noise (module/rules/gear-rules.js).
			notes: [
				...new Set(ruleNotes(rules.filter((rule) => rule.scope === "attack"), "attack", finalContext).map((note) => note.text)),
				// A pilot's multi-tasked shot in a chase, whose error range and threat price the card already counts (M121).
				...(multitask ? [t("spycraft.attack.chaseMultitaskNote", { name: actor.name, ...multitask })] : []),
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
	return { damage, coverAgainst, defenseOf, criticalAgainst, weaponKey, fluid, stepFields, look, card };
}

/** rollAttack's last step: the card posted or held, its extra attacks, the animation, and the action's time against the round. */
async function postAttack(state) {
	const { criticalAgainst, damage, card, stepFields, flurry, from, coverAgainst, situationOf, defenseOf, effects,
		actor, delay, weapon, guided, cruise, attackRules, stepContext, group, featTrick, kickTargets, target, charge,
		opposed, action, strafed, assembled, reach, look, aimSpot, nextBonus, setTime, attackAt, multitask, fluid,
		weaponKey, weaponContext, trick, basics, finalFrom, preset } = state;
	/**
	 * One of a split trick's attacks at another opponent (Hurricane Kick, p188): their Defense and cover, their
	 * critical range and price, and nothing the first target alone brings (Dueling Mastery's count, and the steps'
	 * fields bound to the target, such as Gun-Fu's vengeance and Snake Strike's die). Each target's cover is
	 * read from the map, as the first's was (p347). The attack bonus stays the first attack's.
	 * @param {{token: Token, actor: Actor}} entry
	 * @returns {object} What the card takes in place of the first target's.
	 */
	const kickAt = (entry) => {
		const own = criticalAgainst(entry.actor, damage.types);
		const { missedInitiative: _missed, ...rest } = card.attack;
		for (const key of stepFields.targetBound) delete rest[key];
		// A dart's or shuriken's other attacks (p306–307; M151) are thrown, so only one within 5 ft. is adjacent.
		const thrownAt = flurry > 1;
		const near = thrownAt ? (distanceBetween(from, entry.token) ?? Infinity) <= 5 : true;
		const coverAt = coverAgainst(entry, situationOf(entry).coverStep ?? 0);
		return {
			dc: defenseOf(entry.actor) + coverAt,
			threat: own.threat,
			threatCost: Math.max(0, own.threatCost + (effects.critCost ?? 0) + conditionCosts(actor.system.conditionEffects).threatCost),
			attack: {
				...rest, fired: null, target: { uuid: entry.actor.uuid, name: entry.token.name, cover: coverAt, adjacent: near },
				damage: { ...card.attack.damage, injuryCost: own.injuryCost ?? 0 }, ...missedInitiativeOf(entry.actor, near)
			}
		};
	};
	let message;
	// The extra attacks one action makes (a flurry, a kick at another opponent), each with its card and its target's token.
	const extraCards = [];
	if (delay > 0) message = await delayAttack(actor, card, { rounds: delay, weapon: weapon.name, guided, cruise });
	else {
		// One in a Million makes it a natural 20 (p51), or it's rolled twice keeping the better (Million Dollar Skill, p82),
		// whose card names both rolls as a check's does (`rolledTwice`, module/actions/check-feats.js).
		const { natural, roll, rolledTwice } = await naturalD20({
			natural20: Boolean(attackRules.effects.attackNatural20), twice: Boolean(attackRules.effects.attackTwice), shown: true
		});
		// The features' fields on the first card once its d20 is rolled: Clockwork Action's die.
		const rolled = await attackStepFields("rolled", { ...stepContext, card, natural });
		message = await postCheckCard(actor, { ...card, natural, ...(rolledTwice ? { rolledTwice } : {}), ...rolled.fields, ...(group ? { crowd: group } : {}) }, roll);
		for (let extra = 1; extra < Math.max(1, featTrick?.attacks ?? 1, flurry); extra++) {
			const again = await new Roll("1d20").evaluate();
			// A Hurricane Kick at another opponent meets their own Defense, cover and critical range (p188; M74).
			const aimedAt = kickTargets?.[extra - 1];
			const another = Boolean(aimedAt) && aimedAt.actor !== target?.actor;
			const elsewhere = another ? kickAt(aimedAt) : { attack: { ...card.attack, fired: null } };
			const extraCard = await postCheckCard(actor, { ...card, ruleUses: undefined, ...elsewhere, natural: again.total }, again);
			extraCards.push({ message: extraCard, token: another ? aimedAt.token : target?.token });
		}
	}
	// Any error with an improvised weapon destroys it (p349).
	if (message && isImprovised(weapon) && cardOutcome(cardState(message)).error && weapon.isOwner) {
		await weapon.delete();
		await postNote(actor, t("spycraft.improvised.broken", { weapon: weapon.name }));
	}
	// A held check's weapon is fired now; its note has no dice to wait for.
	// A burst or Autofire fires round after round at its target; a Strafe, one at each.
	// Each card animates against its own outcome, a miss going past the target; a held check's counts as a hit.
	if (!charge && !opposed?.free) {
		const hitsOn = (posted) => {
			const state = posted ? cardState(posted) : null;
			return state ? hitUuids(state, cardOutcome(state)) : null;
		};
		animateAttack(actor, weapon, action === "strafe" ? strafed.map((entry) => entry.token) : [target?.token], {
			message, rounds: action === "strafe" ? 1 : assembled.shots, reach, hits: hitsOn(message), ...look
		});
		for (const extra of extraCards) {
			animateAttack(actor, weapon, [extra.token], { message: extra.message, rounds: assembled.shots, reach, hits: hitsOn(extra.message), ...look });
		}
		// What A-A can't aim at: a charge thrown at a square, and the squares a Strafe sweeps between its targets (M157).
		if (aimSpot && !target?.token) animateThrow(actor, weapon, aimSpot, message);
		if (action === "strafe") animateSweep(actor, weapon, strafed, message);
	}
	// The action's time against the round (Table 5.15; a final attack is free, p331), that the character attacked,
	// which makes bleeding hurt more (p342), and an untrained weapon's once-a-round cost.
	// Resisting a Disarm takes no action; setting a charge takes a minute, a round at a time in a fight (p314).
	// The attack used the next-attack bonuses it took (p359, p363), which the same update of the combatant records.
	const nextSpent = message && nextBonus.length ? nextAttacksSpent(actor, target.actor) : null;
	if (!opposed?.free) {
		// A launcher's or heavy vehicle weapon's Standard Attack takes a full action (p299–300, p316–317).
		const time = setTime ?? attackTime(attackAt);
		// A pilot's multi-tasked shot goes in the chase's one half action, with nothing left to make cheaper (p367; M121).
		const charged = await recordAttack(actor, charge ? "round" : multitask ? "half" : time, {
			untrained: fluid.some((entry) => entry.event === "untrained") ? weaponKey : null,
			// Feats that make the action cheaper (Alpha Strike's Autofire, Executioner's Coup de Grace, p73, p196), some
			// only with a weapon (Gunnery's vehicle weapons, p53).
			action: charge || multitask ? null : action,
			multitasked: Boolean(multitask),
			weapon: weaponContext,
			also: nextSpent,
			// A Disarm without the weapon's proficiency takes twice as long, and nothing shortens it (Table 5.15, p354).
			doubled: !charge && proficiencyAction(action, trick) && !basics.trained
		});
		// Kept on the card, so deleting it gives the round back (M149).
		if (message && charged && message.isOwner) await message.setFlag(SYSTEM_ID, ATTACK_CHARGE_FLAG, charged);
		// With no combat, the chase's own round marks the pilot's multi-tasking for the Maneuver checks (p100).
		if (multitask) await markPilotMultitask(actor);
	} else if (nextSpent) await combatantOf(actor).update(nextSpent, { turnEvents: false });
	// The features' steps once the attack is made: a Feint used up, a stance left, a weapon quirk's record, tracers, a
	// thrown grenade gone and a firmpoint's gunner exposed.
	if (message) await runAttackSteps("after", { ...stepContext, message, opposed });
	// The first attack at the taunter answers a Taunt (p363; M142).
	if (message) await answerTaunt(actor, target?.actor ?? null);
	// An attacker is no longer hidden from their target once the attack is made (p344).
	if (actor.statuses.has("hidden")) await removeStatuses(actor, ["hidden"]);
	// Whoever moves through suppressive fire takes −4 with attacks and skills for a round (p363).
	// A move through the square has already done so (module/actions/suppression.js).
	if (finalFrom === "suppressiveFire" && target && !preset?.suppressed && delay === 0) await suppress(target.actor, message);
	return { result: message };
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
 * @param {boolean} [options.quick=false] Roll the dialog's defaults without showing it: a Shift-click, a readout row, a
 *   hotbar macro or a keybinding (M153).
 * @param {{token: Token, actor: Actor}[]|null} [options.targets] Who the attack is aimed at, in place of this user's
 *   targets: a group attack's member's own (M154).
 * @param {Token|null} [options.from] The token attacking, in place of the actor's first: a group attack's member.
 * @param {{id: string}|null} [options.group] The group attack the card belongs to (module/actions/crowd.js), kept on the
 *   card as `crowd`: a group check's cards use `group` for their own link.
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollAttack(actor, {
	weapon: weaponId = null, command = null, preset = null, opposed = null, charge = null, gadget = false, quick = false, targets: aimedAt = null,
	from: attackingToken = null, group = null
} = {}) {
	const state = { actor, weaponId, command, preset, opposed, charge, gadget, quick, aimedAt, attackingToken, group };
	// Each step reads what the steps before it worked out, and may end the attack with its result.
	for (const step of [attackWeapon, attackOffers, askAttack, attackChosen, attackRuled, attackCard, postAttack]) {
		const found = await step(state);
		if ("result" in found) return found.result;
		Object.assign(state, found);
	}
	return null;
}
