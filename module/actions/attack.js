import { postNote } from "../chat/cards.js";
import { cardState, postCheckCard, recordCheckChange, registerCardAction } from "../chat/check-card.js";
import { postDamageCard } from "../chat/damage-card.js";
import { signed, t, warn } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { ammoAp, blankFraction, fireShots, matchGradeBonus, rockSalt, scaledIncrement, shotDamage } from "../rules/ammo.js";
import { combatProfile } from "../rules/character.js";
import { cardOutcome } from "../rules/check-card.js";
import {
	ATTACK_ACTIONS,
	ATTACK_TRICKS,
	AUTOFIRE,
	COVER,
	FINAL_ATTACK,
	SQUARE_DEFENSE,
	STRAFE,
	assembleAttack,
	attackDefense,
	attackKind,
	attributeDamage,
	canFireIndirect,
	firesOnlyIndirect,
	coverFireDc,
	drAgainst,
	forwardObserver,
	guidanceModifier,
	hangTime,
	hasHangTime,
	hitsFor,
	isTactical,
	isTerminalGuided,
	maxIncrements,
	maxSquares,
	maxVolleys,
	parseRange,
	rangePenalty,
	recoilPenalty,
	shotsUsed,
	strafeHits,
	strengthToDamage,
	threatCost,
	unarmedDamage,
	vehicleDefense
} from "../rules/combat.js";
import { doublesDice } from "../rules/classes.js";
import { DAMAGE_KINDS, parseDamage } from "../rules/damage.js";
import { parseErrorThreat, parseQualities, qualityValue } from "../rules/gear-codes.js";
import { FLUID_EVENTS, massiveFluid } from "../rules/initiative.js";
import { ALL_THUMBS_ERROR, COMMAND_ERROR, visionRangePenalty } from "../rules/npc-qualities.js";
import { BASE_THREAT } from "../rules/skills.js";
import { attackBasics } from "../rules/weapons.js";
import { SYSTEM_ID } from "../system-id.js";
import { spendRollerDice } from "./action-dice.js";
import { animateAttack, animateHits } from "./animations.js";
import { AMMO_FLAG, ammoProfile, firedRecord, tracksAmmo } from "./ammo.js";
import { attackArea } from "./area.js";
import { activeCampaign } from "./campaign.js";
import { campaignDefense, catchPhraseOffer, isPlayerOrSpecial, natureModifier } from "./campaign-play.js";
import { cqbRange, rangeBand } from "../rules/campaign-qualities.js";
import { chooseOption, coverOptions, formDialog, modifierFields, num } from "./check.js";
import { addStatus, hasCondition } from "./conditions.js";
import { targetKind } from "./damage.js";
import { markAttacked } from "./exertion.js";
import { isGrappling, registerGrapples, startGrapple } from "./grapple.js";
import { delayAttack, registerHangTime } from "./hang-time.js";
import { registerContests } from "./contest.js";
import { offerStandOff, registerStandOffs } from "./stand-off.js";
import { ZONE_FLAG, feetTo, newZone, pickSquare, registerSuppression, squareOccupied } from "./suppression.js";
import { firstUntrainedUse, markUntrained } from "./initiative.js";
import { attackQualityEffects } from "./npc-situation.js";
import { rollSave } from "./save.js";
import { actorToken } from "./scene.js";

/**
 * Attacks (p329–363): a dialog for the target and the options Table 5.15
 * gives, the attack check as a check card with the target's Defense for its
 * DC, and damage rolled from the card once it hits.
 */

/** The weapon key for unarmed attacks, for the untrained-once-a-round rule. */
const UNARMED = "unarmed";

/** GM query that suppresses a final attack's target the attacker doesn't own. */
const SUPPRESS_QUERY = `${SYSTEM_ID}.suppress`;

/** Message flag marking a final attack's card whose target has been suppressed. */
const SUPPRESSED_FLAG = "suppressed";

/** A 5-ft. square; a Medium character's Reach (p329). */
const SQUARE = 5;

/**
 * The tokens this user targets, with their actors; the first is the target
 * of any attack but a Strafe, which takes them all.
 * @returns {{token: Token, actor: Actor}[]}
 */
function currentTargets() {
	return [...game.user.targets].filter((token) => token.actor).map((token) => ({ token, actor: token.actor }));
}

/**
 * The distance between two tokens in feet, by the grid.
 * @param {Token|undefined} from
 * @param {Token|undefined} to
 * @returns {number|null}
 */
export function distanceBetween(from, to) {
	if (!from || !to || !canvas.ready) return null;
	try {
		return Math.round(canvas.grid.measurePath([from.center, to.center]).distance);
	} catch {
		return null;
	}
}

/**
 * A target's Defense against this attacker (p331, p289). Laser damage and
 * gatling Autofire ignore dodge bonuses (p340, p303).
 * @param {Actor} target
 * @param {object} options
 * @param {Actor} options.attacker
 * @param {boolean} [options.ignoreDodge=false]
 * @param {boolean} [options.halveDodgeSize=false] Flechette halves dodge and Size bonuses, rounded down (p322).
 * @returns {number}
 */
export function defenseAgainst(target, { attacker, ignoreDodge = false, halveDodgeSize = false }) {
	if (target.type === "vehicle") {
		const system = target.system;
		const driver = system.driver ? fromUuidSync(system.driver) : null;
		const attributes = attacker.system.attributes ?? {};
		return vehicleDefense({
			base: system.defense ?? 10,
			moving: system.moving,
			driverDex: driver?.system.attributes?.dex?.mod ?? 0,
			vehicle: { acceleration: system.acceleration, turning: system.turning },
			// An attacker on foot rates their Str and Dex modifiers (p366).
			attacker: { acceleration: Math.max(0, attributes.str?.mod ?? 0), turning: Math.max(0, attributes.dex?.mod ?? 0) }
		});
	}
	const defense = target.system.defense;
	return defense ? attackDefense(defense, { ignoreDodge, halveDodgeSize }) : 10;
}

/**
 * An agent's or NPC's weapons, and unarmed, as the dialog lists them.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function weaponsOf(actor) {
	return actor.items.filter((item) => item.type === "weapon").sort((a, b) => a.sort - b.sort);
}

/**
 * How the attacker uses a weapon (Table 4.77, p301): the attribute, and for
 * an agent whether they're trained. An NPC is proficient with everything it
 * carries (p454).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {boolean} [indirect=false] Fired at a square out of sight (p302).
 */
function basicsFor(actor, weapon, indirect = false) {
	const category = weapon?.system.category ?? "unarmed";
	const qualities = weapon?.system.qualityList ?? [];
	const subCategory = weapon?.system.subCategory ?? "";
	if (actor.type !== "agent") {
		const basics = attackBasics(category, { proficiencies: [], qualities, subCategory, indirect });
		// A non-combatant has no weapon proficiencies (p450); its fists and natural attacks still count.
		if (weapon && category !== "unarmed" && actor.system.traits?.includes("nonCombatant")) return basics;
		return { ...basics, trained: true, penalty: 0, allowed: true };
	}
	return attackBasics(category, { proficiencies: [...actor.system.proficiencies], qualities, subCategory, indirect });
}

/**
 * How the attacker fires a weapon at a target in sight and, for one capable
 * of indirect fire, at a square out of sight, which uses Indirect with Int
 * (p302, p316). A weapon only its Indirect proficiency allows can still fire.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {{code: string}[]} [qualities] The weapon's qualities, with its round's.
 * @returns {{sighted: object, outOfSight: object|null, allowed: boolean}}
 */
function fireBasics(actor, weapon, qualities = weapon?.system.qualityList ?? []) {
	const sighted = basicsFor(actor, weapon);
	const outOfSight = canFireIndirect(weapon?.system.category ?? "unarmed", qualities) ? basicsFor(actor, weapon, true) : null;
	return { sighted, outOfSight, allowed: sighted.allowed || Boolean(outOfSight?.allowed) };
}

/**
 * An actor's combat profile (module/rules/character.js): its base attack,
 * Size modifier, and the armor and helmet a Called Shot has to get past.
 * @param {Actor|null|undefined} actor
 * @returns {import("../rules/character.js").CombatProfile}
 */
const combatOf = (actor) => actor?.system.combat ?? combatProfile();

/**
 * A weapon's range increment and how many increments it reaches (p303,
 * p349): the weapon's increment, or 5 ft. × (Str modifier + 1, at least 2)
 * for a thrown melee weapon; special ammunition's scaling and frangible's 2
 * increments less (p322); gunmen's doubled increments (p409).
 * @param {object|undefined} system The weapon's system data.
 * @param {string} category
 * @param {object} input
 * @param {number} input.thrown    Hands a thrown melee weapon takes; 0 if not thrown.
 * @param {number} input.strMod
 * @param {object} input.effects   The loaded round's effects (ammoProfile).
 * @returns {{increment: number|null, limit: number}}
 */
function weaponRange(system, category, { thrown, strMod, effects }) {
	const range = parseRange(system?.range);
	const base = thrown ? SQUARE * Math.max(2, strMod + 1) : scaledIncrement(range.increment, effects.rangeScale ?? 1);
	const increment = base ? base * activeCampaign().rangeIncrements : base;
	const limit = maxIncrements(category, thrown ? null : range.thrown, strMod) + (thrown ? 0 : effects.rangeIncrements ?? 0);
	return { increment, limit };
}

/**
 * Show only the attack dialog's fields the chosen action and trick use, and
 * hide a section left with none. Hidden fields are disabled too, so they're
 * neither submitted nor validated. A trick only goes with a Standard Attack.
 * @param {HTMLElement} root
 */
function toggleAttackFields(root) {
	const action = root.querySelector("[name=action]")?.value;
	const trick = action === "standardAttack" ? root.querySelector("[name=trick]")?.value : "none";
	for (const element of root.querySelectorAll("[data-show-action], [data-show-trick]")) {
		const { showAction, showTrick } = element.dataset;
		const shown = (!showAction || showAction.split(" ").includes(action)) && (!showTrick || showTrick.split(" ").includes(trick));
		element.hidden = !shown;
		for (const field of element.querySelectorAll("input, select")) field.disabled = !shown;
	}
	for (const fieldset of root.querySelectorAll("fieldset[data-toggled]")) {
		fieldset.hidden = ![...fieldset.children].some((child) => child.tagName !== "LEGEND" && !child.hidden);
	}
}

/**
 * Ask for, roll and post an attack.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.weapon] An owned weapon's id; null for unarmed.
 * @param {"attack"|"subdue"|"disarm"|null} [options.command] A trained animal's command (p448–453): subdue turns its
 *   damage to subdual, and disarm makes a Disarm action, an opposed check with no DC and 2 more error range (p358).
 * @param {{action?: string, finalFrom?: string, suppressed?: boolean}|null} [options.preset] Choices to open the
 *   dialog with, such as the final attack a move through suppressive fire draws; `suppressed` when the target has
 *   been suppressed already (module/actions/suppression.js).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollAttack(actor, { weapon: weaponId = null, command = null, preset = null } = {}) {
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	const weapon = weaponId ? actor.items.get(weaponId) : null;
	const system = weapon?.system;
	const category = system?.category ?? "unarmed";
	const kind = attackKind(category);
	const modes = system?.fireModes ?? [];
	// The round loaded may print its own error/threat and qualities, and has rules of its own (p322–323).
	const profile = ammoProfile(actor, weapon);
	const effects = profile.effects;
	const qualityList = [...(system?.qualityList ?? []), ...parseQualities(profile.qualities ?? "")];
	const has = (code) => qualityList.some((quality) => quality.code === code);
	const { sighted, outOfSight, allowed } = fireBasics(actor, weapon, qualityList);
	const indirectCapable = Boolean(outOfSight);
	// A mortar has no direct fire to choose (p302, p316).
	const indirectOnly = indirectCapable && (!sighted.allowed || firesOnlyIndirect(category));
	if (!allowed) return warn("spycraft.attack.trainedOnly", { weapon: weapon.name });
	const ammoRanges = profile.errorThreat ? parseErrorThreat(profile.errorThreat) : { error: null, threat: null };
	// An agent's shots are counted (p225, p356); an empty weapon can't Autofire, Strafe or burst.
	const ammo = tracksAmmo(actor, weapon) ? system.ammoState : null;
	const loaded = ammo ? ammo.loaded : Infinity;
	const volleyLimit = ammo ? maxVolleys(ammo.loaded, has("GAT")) : AUTOFIRE.maxVolleys;
	const squareLimit = ammo ? maxSquares(ammo.loaded) : STRAFE.maxSquares;
	const targets = currentTargets();
	const target = targets[0] ?? null;
	const from = actorToken(actor)?.object;
	const distance = distanceBetween(from, target?.token);
	// Reach quality adds its feet (p304).
	const reach = SQUARE + (has("RCH") && sighted.trained ? qualityValue(qualityList, "RCH") ?? 0 : 0);
	const armor = combatOf(target?.actor);
	const firearm = kind === "firearm";
	const actions = ATTACK_ACTIONS.filter((action) => {
		if (action === "autofire") return modes.includes("F") && volleyLimit > 0;
		if (action === "strafe") return firearm && modes.includes("F") && squareLimit > 0;
		if (action === "suppressiveFire" || action === "coverFire") return firearm && loaded >= shotsUsed({ action });
		if (action === "finalAttack") return firearm && loaded >= 1;
		if (action === "kick" || action === "pummel") return kind === "unarmed";
		// Unarmed, or holding a 1-handed weapon (p359).
		if (action === "grapple") return !weapon || system.hands === 1;
		return true;
	});
	const tricks = ATTACK_TRICKS.filter((trick) => {
		if (trick === "burst") return modes.includes("B") && loaded >= shotsUsed({ trick });
		if (trick === "bounce") return kind === "hurled";
		return true;
	});
	const strength = actor.system.attributes.str.value;
	// Strafe's chain of squares, nearest target first; empty squares between count too (p362–363).
	const chain = targets.map((entry) => ({ ...entry, distance: distanceBetween(from, entry.token) ?? 0 }))
		.sort((a, b) => a.distance - b.distance)
		.map((entry, index) => ({ ...entry, square: index + 1 }));

	const form = await formDialog("attack", {
		weapon: weapon?.name ?? t("spycraft.attack.unarmed"),
		target: target?.actor.name ?? "",
		distance: distance ?? "",
		ranged: kind !== "melee" && kind !== "unarmed",
		melee: kind === "melee",
		oneHanded: system?.hands === 1,
		twoHanded: system?.hands === 2,
		finesse: has("FIN") && sighted.trained,
		convertible: kind === "unarmed" || kind === "melee" || kind === "hurled",
		actionOptions: actions.map((action) => ({ value: action, label: t(`spycraft.attack.actions.${action}`) })),
		trickOptions: tricks.map((trick) => ({ value: trick, label: t(`spycraft.attack.tricks.${trick}`) })),
		bounce: tricks.includes("bounce"),
		armorOptions: ["", "P", "M", "F"].map((type) => ({ value: type, label: type ? t(`spycraft.armorTypes.${type}`) : t("spycraft.attack.noArmor") })),
		// A vehicle Called Shot takes −6 (p292), moderate armor's penalty.
		armor: target?.actor.type === "vehicle" ? "M" : armor.armorType,
		helmet: armor.helmet,
		coverOptions: coverOptions(),
		modifierFields: modifierFields(["discretionary", "gear", "morale", "unnamed"]),
		untrained: !sighted.trained,
		// Out of sight, the attack is made with Indirect (p302); the hint says whether that's trained.
		indirect: indirectCapable,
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
		actionSelected: actions.includes(preset?.action) ? preset.action : "standardAttack",
		finalSelected: preset?.finalFrom ?? "",
		// Accurate doubles an attack's boosting dice (p51, p65); the box covers other sources.
		accurate: doublesDice(actor.system.doubledDice, { attack: true }),
		grappling: isGrappling(actor),
		matchGrade: Boolean(effects.matchGrade)
	}, t("spycraft.attack.title", { weapon: weapon?.name ?? t("spycraft.attack.unarmed") }), {
		icon: "fa-solid fa-crosshairs",
		render: (event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-attack-dialog");
			if (!root) return;
			toggleAttackFields(root);
			root.addEventListener("change", (change) => {
				if (!["action", "trick"].includes(change.target.name)) return;
				toggleAttackFields(root);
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
	if (!observer.allowed) return warn("spycraft.attack.observerFailed");
	const action = actions.includes(form.action) ? form.action : "standardAttack";
	const trick = action === "standardAttack" && tricks.includes(form.trick) ? form.trick : "none";
	const mode = action === "autofire" || action === "strafe" ? "F" : trick === "burst" ? "B" : "S";
	const feet = num(form.distance);
	// Cover Fire and Suppressive Fire make no attack check of their own (p358, p363).
	if (action === "coverFire" || action === "suppressiveFire") {
		return layDownFire(actor, weapon, action, { target, feet, category, strMod: actor.system.attributes.str.mod, effects, ammo, from });
	}
	// A grapple is an opposed Athletics contest (p359).
	if (action === "grapple") {
		return startGrapple(actor, { target, weapon, convert: Boolean(form.convert), distance: feet > 0 ? feet : distance, reach });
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
	const finalFrom = action === "finalAttack" && Object.hasOwn(FINAL_ATTACK, form.finalFrom) ? form.finalFrom : null;
	const adjacent = feet > 0 ? feet <= reach : kind === "melee" || kind === "unarmed";
	// Melee, CQB or beyond (p329); gladiators bring CQB's edge in to 20 ft., gunmen out to 60 ft. (p409).
	const band = rangeBand(feet, { reach, cqb: cqbRange(activeCampaign()) });
	const thrown = kind === "melee" && form.thrown ? system?.hands ?? 1 : 0;
	const conditions = actor.system.conditionEffects ?? {};
	const targetEffects = target?.actor.system.conditionEffects;
	const ranged = kind !== "melee" && kind !== "unarmed" || thrown > 0;

	// What the target's conditions give attackers (p342–344).
	const targetBonus = targetEffects ? (targetEffects.attackers.all
		+ (ranged ? targetEffects.attackers.ranged + (adjacent ? 0 : targetEffects.attackers.rangedFar)
			: targetEffects.attackers.melee + (adjacent ? targetEffects.attackers.adjacentMelee : 0))) : 0;

	const strMod = actor.system.attributes.str.mod;
	const campaign = activeCampaign();
	const { increment, limit: reachLimit } = weaponRange(system, category, { thrown, strMod, effects });
	const incrementsTo = (distance) => (ranged && distance > 0 ? rangePenalty(distance, increment) : { penalty: 0, increments: 1 });
	const reachRange = incrementsTo(feet);
	if (ranged && increment && reachRange.increments > reachLimit) warn("spycraft.attack.outOfRange");

	// Special ammunition's own bonuses (p323).
	const aim = Boolean(form.aim) && action !== "finalAttack";
	const ammoModifiers = [
		{ value: effects.attack ?? 0 },
		{ type: "gear", value: action === "autofire" ? effects.autofireGear ?? 0 : 0 },
		{ value: matchGradeBonus({ calculated: Boolean(form.calculated), aim, brace: Boolean(form.brace), action, wisMod: actor.system.attributes.wis.mod }) }
	].filter((modifier) => modifier.value);

	const twoHands = Boolean(form.twoHands) && system?.hands === 1;
	const npcEffects = attackQualityEffects(actor);
	/** @param {number} penalty @returns {number} A range penalty as the attacker's eyes leave it. */
	const visionRange = (penalty) => visionRangePenalty(penalty, {
		improvedVision: Boolean(actor.system.traits?.includes("improvedVision")), blinded: hasCondition(actor, "blinded")
	});
	// A weapon with hang time fired 2 or more increments out makes its check rounds later (Table 4.79, p302).
	const delay = ranged && hasHangTime({ category, subCategory: system?.subCategory ?? "", indirect, name: weapon?.name ?? "" })
		? hangTime(reachRange.increments) : 0;
	// A terminal-guided attack must be aimed, and aimed again each round of its hang time (p302); the note counts those.
	const guided = isTerminalGuided(qualityList) ? { aimed: aim && action === "standardAttack", range: visionRange(reachRange.penalty), rounds: delay } : null;
	const assembled = assembleAttack({
		base: combatOf(actor).baseAttack,
		attributeMod: actor.system.attributes[basics.attribute]?.mod ?? 0,
		basics,
		kind,
		qualities: qualityList,
		errorRange: ammoRanges.error ?? system?.errorRange ?? null,
		threatRange: ammoRanges.threat ?? system?.threatRange ?? null,
		action,
		trick,
		volleys,
		options: {
			npc: actor.type !== "agent",
			// Improved vision takes 2 off the range penalty unless blinded (p450). A Strafe's targets each carry their own.
			range: action === "strafe" ? 0 : visionRange(reachRange.penalty),
			recoil: kind === "firearm"
				? recoilPenalty({ recoil: system?.recoilValue, strength, mode, braced: Boolean(form.brace), twoHands, strafe: action === "strafe" })
				: 0,
			intoMelee: Boolean(form.intoMelee),
			outOfMelee: Boolean(form.outOfMelee),
			oneHand: Boolean(form.oneHand) && system?.hands === 2,
			thrown,
			improvised: Boolean(form.improvised),
			convert: Boolean(form.convert),
			reachAdjacent: adjacent,
			strength,
			// A final attack gets nothing from Aim (p358, p363).
			aim,
			brace: Boolean(form.brace),
			flanking: Boolean(form.flanking),
			target: targetBonus,
			conditions: (conditions.attack ?? 0) + (ranged ? 0 : conditions.meleeAttack ?? 0),
			calledShot: { armor: form.armor ?? "", helmet: Boolean(form.helmet) },
			surfaces: num(form.surfaces),
			size: combatOf(actor).sizeModifier,
			discretionary: num(form.discretionary),
			gear: num(form.gear),
			morale: num(form.morale),
			unnamed: num(form.unnamed),
			// Subtle costs every attack 1; violent widens every threat range by 2 (p410). Black and white adds 2 against the other nature (p408).
			campaign: campaign.attack + (action === "strafe" ? 0 : natureModifier(actor, target?.actor)),
			threatIncrease: num(form.threatIncrease) + campaign.attackThreat,
			// All thumbs widens the error range of every attack made with a weapon (p448); clumsy after moving, and a
			// commanded Disarm, widen it too (p448, p358). Diurnal and nocturnal cost 4 in the wrong light (p449–450).
			errorIncrease: num(form.errorIncrease) + (weapon && actor.system.allThumbs ? ALL_THUMBS_ERROR : 0)
				+ npcEffects.errorIncrease + (command === "disarm" ? COMMAND_ERROR.disarm : 0),
			quality: npcEffects.bonus,
			ammo: ammoModifiers,
			finalPenalty: finalFrom ? FINAL_ATTACK[finalFrom].penalty : 0,
			guidance: guided && !delay ? guidanceModifier(guided) : 0
		}
	});

	const fired = ammo ? fireShots(ammo.loaded, assembled.shots) : null;
	if (fired && !fired.enough) return warn("spycraft.ammo.notEnough", { weapon: weapon.name, loaded: ammo.loaded, needed: assembled.shots });

	const damageAt = (distance) => damageFor(actor, {
		weapon, kind, basics, action, trick, form, twoHands, strength, profile, qualities: qualityList, feet: distance, increments: incrementsTo(distance).increments,
		command
	});
	const damage = damageAt(feet);
	// An indirect fire attack meets its square's Defense, whatever cover stands in it (p302, p331).
	const cover = indirect ? 0 : COVER[num(form.cover)]?.defense ?? 0;
	const ignoreDodge = damage.types.includes("laser") || (action === "autofire" && has("GAT"));
	const defenseOf = (actorTarget) => defenseAgainst(actorTarget, { attacker: actor, ignoreDodge, halveDodgeSize: Boolean(effects.halveDodgeSize) })
		+ (conditions.targetDefense ?? 0)
		// Gladiators' Defense against ranged attacks, and a catch phrase's morale bonus (p408–409).
		+ campaignDefense(actorTarget, { ranged });
	/**
	 * What a critical against one target takes: threats against a henchman or mastermind need a higher roll and
	 * cost more (p449–450), a vehicle's Size and heavy armor raise the price (p226, p296), and bulletproof and
	 * gritty change it against a player or special character (p408–409).
	 * @param {Actor|undefined} actorTarget
	 * @param {string[]} types The damage types that reach it.
	 */
	const criticalAgainst = (actorTarget, types) => {
		const villain = actorTarget?.system.criticalDefense ?? { threat: 0, criticalCost: 0 };
		const vehicle = actorTarget?.type === "vehicle";
		const heavyArmor = vehicle ? qualityValue(actorTarget.system.qualityList ?? [], "HAR") ?? 0 : 0;
		const injuryCost = targetKind(actorTarget) === "special" ? campaign.criticalInjuryCost : 0;
		return {
			threat: Math.min(BASE_THREAT, assembled.threat + villain.threat),
			threatCost: Math.max(0, threatCost({ types, itemSize: vehicle ? actorTarget.system.sizeCategory || "M" : null })
				+ heavyArmor + villain.criticalCost + injuryCost)
		};
	};
	// Distance-bound rounds (blank, shot, rock salt) deal each Strafe target damage at its own distance (p322–323).
	const perTargetDamage = Boolean(effects.blank || effects.shot || effects.rockSalt);
	// Strafe checks one result against each target, each with 2 more Defense per square along the chain (p363), and
	// its own cover and range penalty (p347, p349).
	const strafeTargets = strafed.map((entry) => {
		const own = perTargetDamage && entry.distance > 0 ? damageAt(entry.distance) : null;
		const range = incrementsTo(entry.distance);
		if (increment && range.increments > reachLimit) warn("spycraft.attack.strafeOutOfRange", { name: entry.token.name });
		return {
			uuid: entry.actor.uuid, name: entry.token.name, square: entry.square, defense: defenseOf(entry.actor), cover: entry.cover,
			range: visionRange(range.penalty),
			...criticalAgainst(entry.actor, (own ?? damage).types),
			...(own ? { damage: own } : {})
		};
	});
	// A Strafe's card shows each target's own DC; its overall DC is the easiest of them.
	const defense = action === "strafe"
		? Math.min(...strafeHits(-Infinity, strafeTargets).map((entry) => entry.dc)) - cover
		// An indirect attack, or an area attack thrown or fired at an empty square, meets the square's Defense of 15 (p302, p331).
		: indirect ? SQUARE_DEFENSE : target ? defenseOf(target.actor) : damage.area?.kind ? SQUARE_DEFENSE : null;
	// A Strafe's card offers the critical at the easiest target's range and price; the damage roll then lands it
	// only on a target whose own range and price it meets.
	const critical = action === "strafe"
		? { threat: Math.min(...strafeTargets.map((entry) => entry.threat)), threatCost: Math.min(...strafeTargets.map((entry) => entry.threatCost)) }
		: criticalAgainst(target?.actor, damage.types);

	// Fluid Initiative this attack costs (Table 5.2, p304, p349, p357, p360).
	const weaponKey = weapon?.id ?? UNARMED;
	const cost = (event) => ({ event, value: FLUID_EVENTS[event].value });
	const fluid = [];
	if (action === "kick") fluid.push(cost("kick"));
	if (trick === "calledShot") fluid.push(cost("calledShot"));
	if (twoHands) fluid.push(cost("twoHands"));
	if (isTactical(category, indirect)) fluid.push(cost("tactical"));
	if (!basics.trained && firstUntrainedUse(actor, weaponKey)) fluid.push(cost("untrained"));
	if (has("SLA")) fluid.push(cost("slowAttack"));
	if (has("MAS") && massiveFluid(strMod)) fluid.push({ event: "massive", value: massiveFluid(strMod) });
	const manual = qualityValue(system?.qualityList ?? [], "MAC");
	if (manual) fluid.push({ event: "manualAction", value: -Math.abs(manual) });

	// A special character attacked from melee or CQB Range may answer with a stand off before the check (p361).
	if (action !== "strafe" && (await offerStandOff(actor, target, { weapon: weapon?.name ?? t("spycraft.attack.unarmed"), distance: feet > 0 ? feet : distance }))) {
		return null;
	}
	// Cover Fire's final attack costs 1 action die (p358).
	if (finalFrom && FINAL_ATTACK[finalFrom].dice && (await spendRollerDice(actor, FINAL_ATTACK[finalFrom].dice)) === false) return null;
	// The shots are gone once the attack is made, before its card posts.
	if (fired && assembled.shots) await weapon.update({ "system.shots": fired.loaded });
	const catchPhrase = catchPhraseOffer(actor);
	const card = {
		actor: actor.uuid,
		attribute: basics.attribute,
		bonus: assembled.bonus,
		modifiers: assembled.modifiers,
		cap: observer.cap,
		threat: critical.threat,
		error: assembled.error,
		errorCost: assembled.errorCost,
		take: 0,
		// A Disarm is an opposed attack check, so it has no DC (p358).
		dc: defense == null || command === "disarm" ? null : defense + cover,
		mode: "active",
		boostable: true,
		threatCost: critical.threatCost,
		// A standard NPC's threats stay threats unless it's treacherous (p331).
		noCritical: actor.type === "npc" && !actor.system.special && !actor.system.treacherous,
		// Accurate rolls 2 dice a boost (p51, p65); the box stands for any other ability that does.
		perDie: form.doubled || doublesDice(actor.system.doubledDice, { attack: true }) ? 2 : 1,
		// Bloodbath makes a player or special character's threat on a hit a critical unless they pay (p408).
		autoCritical: activeCampaign().autoCriticals && isPlayerOrSpecial(actor),
		...(catchPhrase ? { catchPhrase } : {}),
		untrained: !basics.trained,
		attack: {
			weapon: { id: weapon?.id ?? null, name: weapon?.name ?? t("spycraft.attack.unarmed"), category },
			action,
			trick,
			mode,
			volleys,
			kind,
			gatling: has("GAT"),
			shots: assembled.shots,
			ammo: fired ? { left: fired.loaded, capacity: ammo.capacity } : null,
			// Deleting the card gives these shots back (module/actions/ammo.js).
			fired: fired && assembled.shots ? firedRecord(actor, weapon, assembled.shots) : null,
			ammoName: profile.item?.name ?? "",
			target: action === "strafe" ? null : target ? { uuid: target.actor.uuid, name: target.token.name, cover } : null,
			targets: action === "strafe" ? strafeTargets : null,
			finalFrom,
			band,
			damage,
			reminders: profile.reminders,
			fluid,
			damageMessage: null
		}
	};
	let message;
	if (delay > 0) message = await delayAttack(actor, card, { rounds: delay, weapon: weapon.name, guided });
	else {
		const roll = await new Roll("1d20").evaluate();
		message = await postCheckCard(actor, { ...card, natural: roll.total }, roll);
	}
	// A held check's weapon is fired now; its note has no dice to wait for.
	// A burst or Autofire fires round after round at its target; a Strafe, one at each.
	animateAttack(actor, weapon, action === "strafe" ? strafed.map((entry) => entry.token) : [target?.token], {
		message, rounds: action === "strafe" ? 1 : assembled.shots, reach
	});
	if (fluid.some((entry) => entry.event === "untrained")) await markUntrained(actor, weaponKey);
	// Bleeding hurts more at the end of a round the character attacked in (p342).
	await markAttacked(actor);
	// Whoever moves through suppressive fire takes −4 with attacks and skills for a round (p363).
	// A move through the square has already done so (module/actions/suppression.js).
	if (finalFrom === "suppressiveFire" && target && !preset?.suppressed && delay === 0) await suppress(target.actor, message);
	return message;
}

/**
 * Give a target the suppressed status for a round, asking the GM when this
 * user doesn't own it.
 * @param {Actor} target
 * @param {ChatMessage} message The final attack's card.
 */
async function suppress(target, message) {
	if (target.isOwner) {
		await addStatus(target, "suppressed", { rounds: 1 });
		await message.setFlag(SYSTEM_ID, SUPPRESSED_FLAG, true);
		return;
	}
	await askActiveGm(SUPPRESS_QUERY, { messageId: message.id });
}

/**
 * The GM's side of `suppress`: the card must be a final attack from
 * suppressive fire by one of the asking user's characters, and each card
 * suppresses once.
 * @param {{messageId: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onSuppressQuery({ messageId }, { user }) {
	const message = game.messages.get(messageId);
	const state = cardState(message);
	const attack = state?.attack;
	const attacker = state && fromUuidSync(state.actor);
	if (attack?.finalFrom !== "suppressiveFire" || !attack.target || !attacker?.testUserPermission(user, "OWNER")) return false;
	if (message.getFlag(SYSTEM_ID, SUPPRESSED_FLAG)) return false;
	const target = fromUuidSync(attack.target.uuid);
	if (!target) return false;
	// Marked first, so a second query arriving meanwhile finds it done.
	await message.setFlag(SYSTEM_ID, SUPPRESSED_FLAG, true);
	await addStatus(target, "suppressed", { rounds: 1 });
	return true;
}

/**
 * Cover Fire or Suppressive Fire (p358, p363): 5 shots with no attack check.
 * Cover Fire makes its target save against Will or be suppressed, and a
 * failure by 5 or more opens a final attack; Suppressive Fire lets the
 * shooter make a final attack at −4 on anyone moving through the square,
 * which the shooter picks on the canvas (module/actions/suppression.js).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {"coverFire"|"suppressiveFire"} action
 * @param {object} input
 * @returns {Promise<ChatMessage|null>}
 */
async function layDownFire(actor, weapon, action, { target, feet, category, strMod, effects, ammo, from }) {
	const shots = shotsUsed({ action });
	const fired = ammo ? fireShots(ammo.loaded, shots) : null;
	if (fired && !fired.enough) return warn("spycraft.ammo.notEnough", { weapon: weapon.name, loaded: ammo.loaded, needed: shots });
	let zone = null;
	if (action === "suppressiveFire" && from) {
		// An empty square within the weapon's maximum range (p363).
		const square = await pickSquare(t("spycraft.attack.pickSquare"));
		if (!square) return null;
		if (squareOccupied(square)) return warn("spycraft.attack.squareOccupied");
		const { increment, limit } = weaponRange(weapon.system, category, { thrown: 0, strMod, effects });
		if (increment && feetTo(from, square) > increment * limit) return warn("spycraft.attack.outOfRange");
		zone = newZone({ actor, weapon, token: from, square });
	}
	if (action === "coverFire") {
		if (!target) return warn("spycraft.attack.coverFireNoTarget");
		// Only within half the weapon's maximum range (p358), as the round and the campaign stretch or shorten it.
		const { increment, limit } = weaponRange(weapon.system, category, { thrown: 0, strMod, effects });
		const reach = increment ? increment * limit : null;
		if (reach && feet > reach / 2) return warn("spycraft.attack.coverFireRange", { feet: Math.floor(reach / 2) });
	}
	if (fired) await weapon.update({ "system.shots": fired.loaded });
	const note = await postNote(actor, t(`spycraft.attack.${action}Note`, { name: actor.name, weapon: weapon.name, target: target?.token.name ?? "" }), {
		flags: ammo || zone ? {
			...(ammo ? { [AMMO_FLAG]: firedRecord(actor, weapon, shots) } : {}),
			...(zone ? { [ZONE_FLAG]: zone } : {})
		} : undefined
	});
	// Suppressive fire goes into a square, which A-A can't aim at; there's no damage roll to wait for either way.
	animateAttack(actor, weapon, action === "coverFire" ? [target.token] : [], { damage: false, rounds: shots });
	await markAttacked(actor);
	if (action !== "coverFire") return note;
	return rollSave(target.actor, "will", {
		dc: coverFireDc(attackBonus(actor, weapon)),
		reason: t("spycraft.attack.coverFireReason", { name: actor.name, weapon: weapon.name }),
		consequence: { type: "coverFire", attacker: actor.uuid, name: actor.name }
	});
}

/**
 * The damage a hit will deal, worked out when the attack is made (p331,
 * p341, p349, p357, p360): the weapon's or unarmed dice, the attribute
 * bonus, improvised and condition penalties, Pummel's doubling and sneak
 * attack dice. Special ammunition then changes it (p322–323): its own dice,
 * hollow points' +1d4, non-lethal and low-explosive damage types, a blank's
 * and shot's loss with distance, rock salt, armor-piercing and DR.
 * @param {Actor} actor
 * @param {object} input
 * @param {import("./ammo.js").AmmoProfile} input.profile
 * @param {object[]} input.qualities The weapon's qualities and the round's.
 * @param {number} input.feet        Distance to the target, 0 if unknown.
 * @param {number} input.increments  The range increment the target is in.
 * @returns {object} What the damage card needs; see rollDamage.
 */
function damageFor(actor, { weapon, kind, basics, action, trick, form, twoHands, strength, profile, qualities, feet, increments, command = null }) {
	const system = weapon?.system;
	const effects = profile.effects;
	const has = (code) => qualities.some((quality) => quality.code === code);
	const proficientUnarmed = actor.type !== "agent" || actor.system.proficiencies.has("unarmed");
	let spec = weapon ? parseDamage(profile.damage ?? system.damage) : { formula: "", types: [], ap: null, min: null };
	// Shot loses a die per range increment after the second (p323).
	let formula = effects.shot ? shotDamage(spec.formula, increments) : spec.formula;
	let types = spec.types;
	// Unarmed attacks, and knuckles that add their damage to them (p331, p303).
	if (!weapon || has("NKL")) {
		const unarmed = unarmedDamage(proficientUnarmed);
		formula = weapon && spec.formula ? `${unarmed.formula} + ${spec.formula.replace(/^\+\s*/, "")}` : unarmed.formula;
		types = weapon && spec.types.some((type) => type !== "lethal") ? spec.types : [unarmed.type];
		if (!weapon) spec = { ...spec, types };
	}
	// Non-lethal rounds deal subdual, low-explosive ones explosive, rock salt by distance (p323).
	const salt = effects.rockSalt ? rockSalt(feet > 0 ? feet : null) : null;
	if (effects.types) types = [...effects.types];
	if (salt) types = salt.types;
	// Switching lethal and subdual (p347); Pummel is always subdual (p360).
	if (form.convert && types.length === 1 && DAMAGE_KINDS[types[0]]?.convert) types = [types[0] === "subdual" ? "lethal" : "subdual"];
	if (action === "pummel") types = ["subdual"];
	// An animal told to subdue turns all its damage to subdual (p453).
	if (command === "subdue") types = ["subdual"];

	const improvised = Boolean(form.improvised);
	const finesse = Boolean(form.finesse) && has("FIN") && basics.trained;
	let flat = strengthToDamage(kind, types, improvised)
		? attributeDamage({ strength, dexMod: actor.system.attributes.dex.mod, twoHands, finesse, kick: action === "kick" })
		: 0;
	if (improvised) flat -= 2;
	flat += actor.system.conditionEffects?.damage ?? 0;
	// Pummel doubles; an illumination round's hit deals twice its burn (p360, p323).
	const multiplier = (action === "pummel" ? 2 : 1) * (effects.damageScale ?? 1);
	// Sneak attack dice join a Standard Attack's damage against a flanked or vulnerable target (p341).
	// A ranged attack adds them only within CQB Range, which gladiators and gunmen move (p341, p409).
	const farShot = kind !== "melee" && kind !== "unarmed" && rangeBand(feet, { reach: SQUARE, cqb: cqbRange(activeCampaign()) }) === "long";
	const sneak = action === "standardAttack" && !farShot ? Math.max(0, Math.trunc(num(form.sneak))) : 0;
	const apQuality = qualities.find((quality) => quality.code === "AP");
	const keen = has("KEN") && basics.trained ? qualityValue(qualities, "KEN") ?? 0 : 0;
	const strMod = actor.system.attributes.str.mod;

	let text = formula;
	if (text && effects.extraDice) text = `${text} + ${effects.extraDice}`;
	if (text && flat) text = `${text} ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}`;
	if (text && multiplier > 1) text = `(${text}) * ${multiplier}`;
	if (text && sneak) text = `${text} + ${sneak}d6`;
	// A blank hurts only up close: all in the same square, then half, a quarter, nothing (p322).
	if (text && effects.blank) {
		const fraction = blankFraction(feet > 0 ? feet : null);
		text = fraction === 1 ? text : fraction ? `floor((${text}) * ${fraction})` : "0";
	}
	const ap = spec.ap ?? (apQuality ? Number(apQuality.param) || null : null);
	const unnerving = unnervingStress(actor, kind);
	return {
		formula: text,
		types,
		ap: ammoAp(ap, effects),
		against: drAgainst(kind, types),
		blast: has("BLS"),
		// The area it fills on the map, if any (module/actions/area.js).
		area: attackArea({ weapon, qualities, profile, types, formula: spec.formula }),
		qualities: qualities.map((quality) => quality.code).filter((code) => ["TKD", "BLD", "INJ"].includes(code)),
		keen,
		subdualDcBonus: action === "pummel" ? Math.max(1, strMod) : 0,
		sneak: sneak > 0,
		min: effects.blank ? 0 : spec.min,
		strength,
		muscle: strengthToDamage(kind, types) || kind === "unarmed",
		drMultiplier: effects.drMultiplier ?? 1,
		takedownOver: effects.takedownOver ?? null,
		// Rock salt's stress comes as a second card, one roll per hit (p323), and so does an unnerving NPC's 1d4 a
		// grade with every unarmed or melee hit (p453).
		followUp: salt ? { formula: salt.stress, types: ["stress"] }
			: unnerving ? { formula: unnerving, types: ["stress"] } : null,
		trick
	};
}

/**
 * The stress an unnerving NPC's unarmed or melee hit adds (p453).
 * @param {Actor} actor
 * @param {string} kind
 * @returns {string} A formula, or "" for none.
 */
function unnervingStress(actor, kind) {
	const dice = actor.type === "npc" && (kind === "unarmed" || kind === "melee") ? actor.system.unnerving ?? 0 : 0;
	return dice > 0 ? `${dice}d4` : "";
}

/**
 * A weapon's damage for an ordinary Standard Attack, as a swarm deals it
 * (p453), with nothing chosen in a dialog.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {object} As damageFor.
 */
export function standardDamage(actor, weapon) {
	const category = weapon?.system.category ?? "unarmed";
	const profile = ammoProfile(actor, weapon);
	const qualities = [...(weapon?.system.qualityList ?? []), ...parseQualities(profile.qualities ?? "")];
	return damageFor(actor, {
		weapon, kind: attackKind(category), basics: basicsFor(actor, weapon), action: "standardAttack", trick: "none", form: {},
		twoHands: false, strength: actor.system.attributes.str.value, profile, qualities, feet: 0, increments: 1
	});
}

/**
 * Ask which of several targets a Strafe's critical hit lands on (p363).
 * @param {{uuid: string, name: string}[]} targets
 * @returns {Promise<string|null>} The chosen target's uuid, or null if cancelled.
 */
function askCriticalTarget(targets) {
	return chooseOption({ title: t("spycraft.attack.criticalTarget"), options: targets.map((entry) => ({ value: entry.uuid, label: entry.name })) });
}

/**
 * Post a damage card for some rolled hits on one target.
 * @param {object} state        The attack card's state.
 * @param {object} input
 * @param {string} input.formula
 * @param {Roll[]} input.rolls
 * @param {{uuid: string, name: string}|null} input.target
 * @param {number} input.criticalDice
 * @param {string} input.source The attack card's id.
 * @param {{formula: string, types: string[]}} [input.as] A follow-up's own formula and types, such as rock salt's stress.
 * @returns {Promise<ChatMessage|null>}
 */
function postHits(state, { formula, rolls, target, criticalDice, source, as = null }) {
	const attack = state.attack;
	// A Strafe target may carry damage of its own, worked out at its distance.
	const damage = target?.damage ?? attack.damage;
	const floor = as ? 0 : damage.min ?? 1;
	const hits = rolls.map((roll) => ({ total: Math.max(floor, roll.total), boosted: false }));
	// Non-lethal rounds gain takedown on a hit of more than 10 (p323).
	const takedown = damage.takedownOver != null && hits.some((hit) => hit.total > damage.takedownOver);
	const attacker = fromUuidSync(state.actor);
	const card = {
		attacker: state.actor,
		attackerName: attacker?.name ?? "",
		target: target?.uuid ?? null,
		targetName: target?.name ?? "",
		weapon: attack.ammoName ? `${attack.weapon.name} (${attack.ammoName})` : attack.weapon.name,
		formula,
		hits,
		types: damage.types,
		ap: damage.ap,
		against: damage.against,
		criticalDice,
		calledShot: damage.trick === "calledShot",
		blast: damage.blast,
		area: damage.area ?? null,
		qualities: [...damage.qualities, ...(takedown ? ["TKD"] : [])],
		keen: damage.keen,
		subdualDcBonus: damage.subdualDcBonus,
		sneak: damage.sneak,
		strength: damage.strength,
		muscle: damage.muscle,
		drMultiplier: damage.drMultiplier ?? 1,
		perDie: state.perDie ?? 1,
		source,
		applied: []
	};
	// A follow-up is plain damage of its own, with none of the weapon's extras.
	if (as) {
		Object.assign(card, {
			formula: as.formula, types: as.types, ap: null, criticalDice: 0, blast: false, area: null, qualities: [], keen: 0, sneak: false, muscle: false, drMultiplier: 1
		});
	}
	return postDamageCard(attacker, card, rolls);
}

/**
 * Roll a hit's damage from its attack card: once per hit, each at least 1
 * (p331), and post the damage card. A Strafe rolls once for each target it
 * hit, with a critical landing on one of them (p363). Rock salt's stress
 * follows on a card of its own (p323).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function rollDamage(message, state) {
	const outcome = cardOutcome(state);
	if (outcome.success !== true) return;
	const attack = state.attack;
	let formula = attack.damage.formula;
	if (!formula) {
		const form = await foundry.applications.api.DialogV2.input({
			window: { title: t("spycraft.attack.damageFormula") },
			content: `<div class="form-group"><label>${t("spycraft.attack.damageFormula")}</label>`
				+ `<div class="form-fields"><input type="text" name="formula" autofocus></div></div>`,
			rejectClose: false
		});
		formula = form?.formula?.trim();
		if (!formula || !Roll.validate(formula)) return;
	}
	// A laser's free activation still counts as a 1-die critical; dice spent on it count on top (p340).
	const discount = state.threatCost < 1 && outcome.critical ? 1 : 0;
	const criticalDice = outcome.critical ? outcome.criticalDice + discount : 0;
	const roll = (text, count) => Promise.all(Array.from({ length: count }, () => new Roll(text).evaluate()));

	// Who takes how many hits: each Strafe target hit once, or the one target.
	let volleys;
	if (attack.targets?.length) {
		const struck = strafeHits(outcome.result, attack.targets, { gatling: attack.gatling }).map((entry, index) => ({ ...attack.targets[index], ...entry }))
			.filter((entry) => entry.hit);
		if (!struck.length) return;
		// The card offered the critical at the easiest target's range and price; it lands only where both are met
		// (p449–450). A Triumph's free critical lands anywhere (p333).
		const eligible = criticalDice
			? struck.filter((entry) => outcome.triumph || (state.natural >= (entry.threat ?? state.threat) && state.threatDice >= (entry.threatCost ?? state.threatCost)))
			: [];
		if (criticalDice && !eligible.length) warn("spycraft.attack.criticalNoTarget");
		const critical = eligible.length > 1 ? await askCriticalTarget(eligible) : eligible[0]?.uuid ?? null;
		if (eligible.length > 1 && !critical) return;
		// A gatling lands more than one on a target it beats by 5 or more (p303).
		volleys = struck.map((entry) => ({ target: entry, count: Math.max(1, entry.hits ?? 1), criticalDice: entry.uuid === critical ? criticalDice : 0 }));
	} else {
		volleys = [{ target: attack.target, count: Math.max(1, hitsFor({ margin: outcome.result - state.dc, ...attack })), criticalDice }];
	}

	const posted = [];
	for (const volley of volleys) {
		const damage = volley.target?.damage ?? attack.damage;
		const own = damage.formula || formula;
		const rolls = await roll(own, volley.count);
		posted.push(await postHits(state, { formula: own, rolls, target: volley.target, criticalDice: volley.criticalDice, source: message.id }));
		const followUp = damage.followUp;
		if (followUp) {
			const stress = await roll(followUp.formula, volley.count);
			posted.push(await postHits(state, { formula: own, rolls: stress, target: volley.target, criticalDice: 0, source: message.id, as: followUp }));
		}
	}
	const cards = posted.filter(Boolean);
	if (!cards.length) return;
	// The attack card may be the GM's, rolled for this player's agent; then the GM records it. If not, every card
	// this roll posted goes, so none is left to apply twice.
	if (!(await recordCheckChange(message, { type: "damage", message: cards[0].id }))) {
		await Promise.all(cards.map((card) => card.delete()));
		warn("spycraft.check.changeRefused");
		return;
	}
	const attacker = fromUuidSync(state.actor);
	const weapon = attack.weapon.id ? attacker?.items.get(attack.weapon.id) : null;
	// A weapon deleted since the attack has nothing left to animate.
	if (weapon !== undefined) animateHits(attacker, weapon, volleys.map((volley) => volley.target?.uuid).filter(Boolean), cards[0]);
}

/**
 * The attack bonus a sheet shows for a weapon: the base, the key attribute
 * and any untrained penalty (Table 4.77, p301).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {{label: string, allowed: boolean, trained: boolean}}
 */
export function attackLabel(actor, weapon) {
	const { sighted, allowed } = fireBasics(actor, weapon);
	return { label: signed(attackBonus(actor, weapon)), allowed, trained: sighted.trained };
}

/**
 * An actor's standing attack bonus with a weapon: the base, the key
 * attribute, any untrained penalty and Size (Table 4.77, p301).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {number}
 */
export function attackBonus(actor, weapon) {
	const basics = basicsFor(actor, weapon);
	const { baseAttack, sizeModifier } = combatOf(actor);
	return baseAttack + (actor.system.attributes[basics.attribute]?.mod ?? 0) + basics.penalty + sizeModifier;
}

/** Called during init. */
export function registerAttacks() {
	CONFIG.queries[SUPPRESS_QUERY] = onSuppressQuery;
	registerCardAction("damage", {
		icon: "fa-solid fa-burst",
		label: () => t("spycraft.attack.rollDamage"),
		run: rollDamage
	});
	// Grapples, stand offs, suppressed squares and hang time (p302, p359–363).
	registerContests();
	registerGrapples();
	registerStandOffs();
	registerSuppression({ finalAttack: rollAttack });
	registerHangTime();
}
