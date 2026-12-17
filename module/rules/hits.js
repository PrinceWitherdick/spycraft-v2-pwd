/**
 * Taking a hit (p331–342), worked out without touching the actor: what DR
 * and resistance stop, where the rest goes, the saves it calls for and the
 * conditions it brings. The caller gathers a HitTarget from the actor,
 * passes in a roller for the dice (blast stress, a standard NPC's saves,
 * the Table of Ouch), and applies the plan in one update
 * (module/actions/damage.js). Special characters and standard NPCs share the
 * per-type rules here, so a fix to one reaches both. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { EXPOSURE_TYPES, exposureInjuries, heatSavePenalty } from "./attribute-damage.js";
import { campaignStress } from "./campaign-qualities.js";
import { typeStress } from "./senses.js";
import { criticalEffect } from "./combat.js";
import {
	BLAST_STRESS,
	DAMAGE_KINDS,
	MASSIVE_DAMAGE,
	SNEAK_ATTACK_STRESS,
	STRESS_THRESHOLDS,
	SUBDUAL_THRESHOLDS,
	TABLE_OF_OUCH,
	applyToHealth,
	armorDrAgainst,
	criticalInjury,
	damageSaveDc,
	electricInjurySaves,
	failedSaves,
	healthConditions,
	injuredAttribute,
	itemCondition,
	itemFailedSaves,
	itemSaveBonus,
	LIMBS,
	massiveDamageSave,
	reduceDamage,
	standardDamageOutcome,
	stressFromDamage,
	thresholdSave,
	woundConditions
} from "./damage.js";
import { ouchFormula } from "./endurance.js";
import { LIFELINE_STATUS, lifelineNeeds, lifelineResult } from "./close-combat.js";
import { cutRolled, cutTotal } from "./falling.js";
import { bruiseSpared } from "./field-gear.js";
import { DAMAGE_TYPES } from "./gear-codes.js";
import { FLUID_EVENTS, failedSaveFluid, woundFluid } from "./initiative.js";
import { CONSTRUCT_DAMAGE_IMMUNITIES, CONSTRUCT_INTERNAL_DAMAGE, animalStress, internalDamageAttribute } from "./npc-qualities.js";
import { rideOnConditions } from "./vehicle-feats.js";
import { absorbTemporary } from "./teamwork.js";
import { hitHazards, joinAgainst } from "./known-boxes.js";

/**
 * @typedef {object} Hit
 * @property {number[]} amounts            One total per shot that hit.
 * @property {string[]} [types=["lethal"]]
 * @property {number|"all"|null} [ap]
 * @property {"melee"|"ranged"} [against="ranged"] Which armor DR it meets.
 * @property {number} [criticalDice=0]     Dice on a critical hit, a Triumph's free die included; the first shot only.
 * @property {number} [injuryCost=0]       Bulletproof's or gritty's change to a critical injury's price (p408–409).
 * @property {"wounds"|"injury"} [critical="wounds"] What a critical does to a special character when it may do either (p331).
 * @property {boolean} [calledShot=false]  A Called Shot ignores DR from armor and gear (p357).
 * @property {boolean} [ignoreArmorDr=false] The worn armor's own DR doesn't count, as acid on clothes or on armor
 *                                        that failed its save (p335).
 * @property {boolean} [blast=false]
 * @property {number} [blastFeet]          Its blast increment in feet, when it's known (an area card's): a vehicle's
 *                                        occupant result reaches 1 more occupant per 5 ft. of it (p292; M121).
 * @property {string[]} [qualities=[]]    Weapon quality codes; TKD and BLD matter here (p303–304).
 * @property {number} [keen=0]
 * @property {number} [subdualDcBonus=0]   Pummel raises the knockout save's DC by the attacker's Str modifier (p360).
 * @property {number} [saveDcBonus=0]      A feat raises the DC of every Damage and Fortitude save the hit calls for
 *                                        (This… is my Boom Stick!, p185).
 * @property {number} [takedownDcBonus=0]  A trick raises the takedown quality's save DC alone (Clothesline's 4, p191).
 * @property {boolean} [asSubdual=false]   Damage that would take vitality and wounds is subdual instead: a fall into
 *                                        water's (p338).
 * @property {boolean} [sneak=false]       Sneak attack dice were added: 1 stress (p341).
 * @property {boolean} [toWounds=false]
 * @property {boolean} [ignoreDr=false]    Harm no DR stops, such as dying or bleeding.
 * @property {string} [spare]              The uuid of a carried item this hit is the owner's half of the damage to,
 *                                        taken with Mother Hen, so it doesn't reach that item too (p199).
 * @property {number} [drMultiplier=1]     The target's DR is multiplied, as by hollow-point rounds (p323).
 * @property {number} [closeDr=0]          DR a feat gives against this attacker close by (Closed Stance, Sticky Fingers, p186, p189).
 * @property {boolean} [half=false]        Halved, as by a successful Reflex save against explosive damage (p338).
 * @property {number} [dice]               How many dice each shot rolled, for damage cut a die (DamageCuts); left out
 *                                        when the dice are cut already, as a fall's are (module/actions/falling.js).
 * @property {(number[]|null)[]} [rolled]  Each shot's dice as they fell, where they're known (the GC's Deal damage): cut
 *                                        die by die, not off the total (Fall Guy, p83; F-239).
 */

/**
 * @typedef {object} HitTarget  What a hit needs to know about the character it lands on.
 * @property {string[]} statuses           Conditions held now.
 * @property {import("./character.js").CombatProfile} combat
 * @property {Record<string, number>} scores Attribute scores.
 * @property {Record<string, number>} [saves] Save totals by key; a standard NPC rolls its saves on the spot.
 * @property {boolean} [construct=false]
 * @property {string[]} [bruiseSpared=[]] What armor spares the bruise DR leaves: "melee" attacks or damage types (p286–287).
 * @property {string[]} [susceptible=[]]   Damage types it takes double from (achilles heel, p448).
 * @property {boolean} [animal=false]
 * @property {number} [vitality]           A special character's.
 * @property {number} [tempVitality=0]     Their temporary vitality, which takes vitality damage first (p84; M94).
 * @property {number} [wounds]
 * @property {number} [woundsMax]
 * @property {string} [size="M"]
 * @property {number} [stress=0]
 * @property {number} [subdual=0]
 * @property {{stress?: number, subdual?: number}} [thresholds] The stress and subdual thresholds the sheet shows, where an
 *   ability raises them past Wisdom and Constitution (p341; F-236).
 * @property {{key: string, missions: number, attribute: string, limb?: string}[]} [injuries=[]]
 * @property {number} [sceneDamage=0]      A standard NPC's.
 * @property {number} [toughUsed=0]
 * @property {number} [tough=0]
 * @property {number} [damageSave=0]       The Damage save's total.
 * @property {number} [failedSaves=0]      A standard construct's failed Damage saves so far, as an item's (p449, p226).
 * @property {number} [stressScale=1]      Mellow halves stress damage and tense doubles it (p409–410).
 * @property {{injury: number, severe: number}} [massiveDamage] Where bulletproof or gritty put the massive damage
 *   save (p408–409); the book's 25 and 50 otherwise.
 * @property {Record<string, number>} [exposure] Uninterrupted cold and heat so far (p336, p339).
 * @property {boolean} [lethalToSubdual=false] Half of each shot's damage past DR becomes subdual (Juggernaut, p68).
 * @property {(most: number) => Promise<number|null>} [juggernaut] Asks how much of it to turn, up to `most` (F-253);
 *   without it, all of it is turned.
 * @property {boolean} [consciousAtZero=false] 0 wounds doesn't knock the character out (Must Complete the Mission, p69).
 * @property {number|null} [rideOn=null] On Death Ride, the Constitution score whose negative kills (p194).
 * @property {number} [ouchDie=20]       The Table of Ouch's die: 1d10 with Guts (p176).
 * @property {((key: string) => Promise<string|null>)|null} [chooseLimb] Asks which limb a broken or maimed limb is,
 *   `arm` or `leg` (Table 5.5, p334); without it the limb is left unknown.
 * @property {string[]} [halfStressFrom=[]] Damage types whose stress the character takes at half (Firefighter Training's
 *   fire, p208).
 * @property {(need: "vitality"|"wounds") => Promise<{by: string}|null>} [lifeline] Asks for a Lifeline that stops the
 *   hit at 0 vitality or wounds, and says whose it was (p35; module/actions/close-combat.js lifelineAsker).
 */

/**
 * Stress after mellow (half, rounded down, at least 1) or tense (double) (p409–410).
 * @param {HitTarget} target
 * @param {number} amount
 * @returns {number}
 */
function scaleStress(target, amount) {
	return campaignStress(amount, { stress: target.stressScale ?? 1 });
}

/**
 * @typedef {object} Dice
 * @property {(formula: string) => number|Promise<number>} roll
 * @property {() => number} [random=Math.random] For ties the rules leave to chance.
 */

/** @typedef {{key: string, data?: object}} Message  A localization key; data values may be Messages too. */

/**
 * @typedef {object} SaveRequest  A save the character rolls, and the GM settles from its card.
 * @property {"fortitude"|"reflex"|"will"} key
 * @property {number} dc
 * @property {Message} reason
 * @property {string|string[]} [against] What it's against: "stress", and cold, fire or heat from the damage (M151).
 * @property {object} consequence What failing does (module/actions/damage.js).
 * @property {{unnamed?: number}} [modifiers] Modifiers to the save, such as armor's against heat (p339).
 */

/**
 * @typedef {object} HitPlan
 * @property {object} update  What changes: vitality, wounds, stress, subdual, injuries, sceneDamage, toughUsed.
 * @property {Message[]} lines For the report.
 * @property {SaveRequest[]} saves
 * @property {{id: string, rounds?: number}[]} add Statuses to add; those with rounds wear off.
 * @property {string[]} gain  Conditions gained as the rules have them (a second fatigue exhausts, p343).
 * @property {string[]} remove
 * @property {{event: string, value: number}[]} fluid Fluid Initiative the hit costs (Table 5.2).
 */

/** More than this much bang or explosive damage knocks a character down (p336, p338). */
export const BLAST_TAKEDOWN = 20;

/** Bang doesn't affect the deafened, nor flash the blinded (p336, p340). */
export const SAVE_IMMUNITY = Object.freeze({ bang: "deafened", flash: "blinded" });

/** A takedown or bleed save's DC is 10 higher when the hit cost wounds (p303–304). */
const WOUND_SAVE_BONUS = 10;

/**
 * @param {string} key
 * @param {object} [data]
 * @returns {Message}
 */
const message = (key, data) => (data ? { key, data } : { key });

/** @returns {HitPlan} */
const emptyPlan = () => ({ update: {}, lines: [], saves: [], add: [], gain: [], remove: [], fluid: [] });

/**
 * @param {Hit} hit
 * @returns {string[]}
 */
const hitTypes = (hit) => (hit.types?.length ? hit.types : ["lethal"]);

/**
 * What a type of damage does in a hit: its own kind, or subdual's for damage that would take vitality and wounds
 * when the hit says so, such as a fall into water (p338).
 * @param {Hit} hit
 * @param {string} type
 * @returns {object} A DAMAGE_KINDS entry.
 */
const hitKind = (hit, type) => {
	const kind = DAMAGE_KINDS[type] ?? DAMAGE_KINDS.lethal;
	return hit.asSubdual && kind.track === "health" ? DAMAGE_KINDS.subdual : kind;
};

/**
 * What a shot's amount is before DR: halved for a successful Reflex save, never below 1 (p338).
 * @param {number} amount
 * @param {boolean} [half=false]
 * @returns {number}
 */
export function shotAmount(amount, half = false) {
	// Half of nothing is nothing (M149); half of anything else is at least 1.
	if (half) return amount > 0 ? Math.max(1, Math.floor(amount / 2)) : 0;
	return Math.max(0, Math.trunc(amount));
}

/**
 * @typedef {Record<string, {perDie?: number, half?: boolean}>} DamageCuts  What feats do to damage of a type before it
 *   lands, by type: points off each die, never below 1 a die, and halving (rounded down).
 */

/**
 * The cuts a character's own feats make (p83, p198): Fall Guy's and Spider Mastery's points off each die of falling
 * damage, and Fall Guy's off each die of collision damage. A vehicle's come from its crew (crewEffects,
 * module/rules/vehicle-feats.js).
 * @param {Record<string, unknown>|null|undefined} effects The character's featEffects.
 * @returns {DamageCuts}
 */
export function ownDamageCuts(effects) {
	return {
		collision: { perDie: Math.max(0, Number(effects?.collisionCut) || 0) },
		falling: { perDie: Math.max(0, Number(effects?.fallingCut) || 0) }
	};
}

/**
 * A hit with the cuts its damage types meet: points off each die where the hit knows its dice (cutTotal), then halved.
 * @template {Hit} T
 * @param {T} hit
 * @param {DamageCuts} cuts
 * @returns {T} The same hit when nothing is cut.
 */
export function cutHit(hit, cuts) {
	let amounts = hit.amounts;
	for (const type of hit.types ?? []) {
		const { perDie = 0, half = false } = cuts?.[type] ?? {};
		// Each die as it fell where the card knows them (F-239), otherwise off the total.
		if (perDie > 0 && (hit.dice > 0 || hit.rolled?.some((dice) => dice?.length))) {
			amounts = amounts.map((amount, index) => (hit.rolled?.[index]?.length ? cutRolled(amount, hit.rolled[index], perDie)
				: hit.dice > 0 ? cutTotal(amount, hit.dice, perDie) : amount));
		}
		if (half) amounts = amounts.map((amount) => Math.floor(amount / 2));
	}
	return amounts === hit.amounts ? hit : { ...hit, amounts };
}

/**
 * A character's resistance to a damage type, from any table code that names it.
 * @param {Record<string, number|"all">} resistances By code, e.g. "CD", or by
 *   damage type, as an NPC's damage resistance quality keeps them.
 * @param {string} type
 * @returns {number|"all"}
 */
export function resistanceTo(resistances, type) {
	let best = 0;
	for (const [code, value] of Object.entries(resistances ?? {})) {
		if ((DAMAGE_TYPES[code] ?? code) !== type) continue;
		if (value === "all") return "all";
		best = Math.max(best, value);
	}
	return best;
}

/**
 * The DR a hit meets: armor and gear DR by what the attack is (on a Called Shot, p357, only gear made for the eyes or
 * head), plus the character's own (p449). Harm that ignores DR
 * meets none.
 * @param {import("./character.js").CombatProfile} combat
 * @param {Hit} hit
 * @returns {number}
 */
export function drAgainstHit(combat, hit) {
	if (hit.ignoreDr) return 0;
	const against = hit.against ?? "ranged";
	const worn = hit.ignoreArmorDr && combat.armorDr ? armorDrAgainst(combat.armorDr, against) : 0;
	// A Called Shot gets past armor and gear, but not gear made only for the eyes or head (tactical glasses, p235; M137):
	// every Called Shot counts as one at the head, since the dialog names no body part.
	const armor = hit.calledShot ? armorDrAgainst(combat.calledShotDr ?? { melee: 0, ranged: 0 }, against) : Math.max(0, armorDrAgainst(combat.dr, against) - worn);
	// DR a feat gives against an attacker close by (Closed Stance, Sticky Fingers, p186, p189), added as the character's
	// own is. Hollow-point and frangible rounds double the DR of whatever they hit (p322–323).
	return (armor + Math.max(0, combat.naturalDr ?? 0) + Math.max(0, hit.closeDr ?? 0)) * Math.max(1, hit.drMultiplier ?? 1);
}

/**
 * DR and resistance, then what an NPC's qualities do to what gets through
 * (p448–449): achilles heel doubles damage of its type, and a construct
 * ignores stress, subdual, contagion and sneak attacks.
 * @param {HitTarget} target
 * @param {object} input reduceDamage's input.
 * @returns {import("./damage.js").Reduction}
 */
export function reduceFor(target, input) {
	const reduction = reduceDamage(input);
	if (target.construct && CONSTRUCT_DAMAGE_IMMUNITIES.includes(input.type)) return { ...reduction, amount: 0, bruise: 0, negated: true };
	if (target.susceptible?.includes(input.type)) return { ...reduction, amount: reduction.amount * 2 };
	return reduction;
}

/**
 * The stress a shot brings (p335–341): the share some types cost, half
 * from fire with Firefighter Training (p208), double from fire for an animal
 * (p447), explosions' 1d4, and a sneak attack's 1. A construct suffers none
 * (p449).
 * @param {HitTarget} target
 * @param {object} input
 * @param {string} input.type
 * @param {number} input.lost   Vitality and wounds lost, or for a standard NPC the damage behind its save.
 * @param {boolean} input.sneak
 * @param {Dice["roll"]} roll
 * @returns {Promise<number>}
 */
async function shotStress(target, { type, lost, sneak }, roll) {
	if (target.construct) return 0;
	let stress = animalStress(Boolean(target.animal), type, typeStress(stressFromDamage(type, lost), type, target.halfStressFrom));
	if (type === "explosive") stress += await roll(BLAST_STRESS);
	if (sneak) stress += SNEAK_ATTACK_STRESS;
	return scaleStress(target, stress);
}

/**
 * The takedown save: Fortitude against the damage before DR; failing sprawls (p304).
 * @param {number} dc
 * @returns {SaveRequest}
 */
function takedownSave(dc) {
	return { key: "fortitude", dc, reason: message("spycraft.weaponQualities.TKD.name"), consequence: { type: "takedown" } };
}

/**
 * The bang or flash save against what gets through (p336, p340).
 * @param {string} type "bang" or "flash".
 * @param {number} dc
 * @returns {SaveRequest}
 */
function dazzleSave(type, dc) {
	return { key: "fortitude", dc, reason: message(`spycraft.damageTypes.${type}`), consequence: { type: type === "bang" ? "stun" : "blind" } };
}

/**
 * The saves a shot's weapon qualities call for (p303–304): takedown to stay
 * standing, and bleed, a Reflex save, to stop bleeding. Both go 10 higher
 * when the shot cost wounds.
 * @param {string[]} qualities
 * @param {number} amount   Damage before DR.
 * @param {boolean} wounded
 * @param {number} [takedownBonus=0] Added to the takedown save's DC (Clothesline, p191).
 * @returns {SaveRequest[]}
 */
function qualitySaves(qualities, amount, wounded, takedownBonus = 0) {
	const dc = amount + (wounded ? WOUND_SAVE_BONUS : 0);
	const saves = [];
	if (qualities.includes("TKD")) saves.push(takedownSave(dc + takedownBonus));
	if (qualities.includes("BLD")) {
		saves.push({ key: "reflex", dc, reason: message("spycraft.weaponQualities.BLD.name"), consequence: { type: "bleed" } });
	}
	return saves;
}

/**
 * What failing the save against bang or flash does (p336, p340): bang stuns
 * for half the margin, rounded up, and deafens for twice that; flash blinds
 * for a quarter of it. Either costs 1d4 stress.
 * @param {"stun"|"blind"} consequence
 * @param {number} margin How far the save fell short.
 * @returns {{add: {id: string, rounds: number}[], line: Message, stress: string}}
 */
export function dazzleEffect(consequence, margin) {
	if (consequence === "stun") {
		const rounds = Math.ceil(margin / 2);
		return {
			add: [{ id: "stunned", rounds }, { id: "deafened", rounds: rounds * 2 }],
			line: message("spycraft.damage.stunned", { count: rounds }),
			stress: BLAST_STRESS
		};
	}
	const rounds = Math.ceil(margin / 4);
	return { add: [{ id: "blinded", rounds }], line: message("spycraft.damage.blinded", { count: rounds }), stress: BLAST_STRESS };
}

/**
 * A special character's stress or subdual threshold (p341): their Wisdom or Constitution, as an ability that raises it
 * leaves it (No Fear, Iron Will, Shrug It Off, Absolute Certainty; p83, p68, p88; F-236).
 * @param {HitTarget} target
 * @param {"stress"|"subdual"} track
 * @returns {number}
 */
export function thresholdOf(target, track) {
	const raised = Number(target.thresholds?.[track]);
	return Number.isFinite(raised) ? raised : (track === "stress" ? target.scores.wis : target.scores.con);
}

/**
 * The Will save stress calls for, if any (p341).
 * @param {number} total
 * @param {number} wisdom
 * @param {number} added
 * @param {boolean} critical
 * @returns {SaveRequest[]}
 */
function stressSaves(total, wisdom, added, critical) {
	if (added <= 0 && !critical) return [];
	const threshold = thresholdSave({ total, score: wisdom, track: "stress", critical });
	if (!threshold) return [];
	return [{
		key: "will", dc: threshold.dc, against: "stress", reason: message("spycraft.damage.stressThreshold", { total }),
		consequence: { type: "shaken", condition: (threshold.row ?? STRESS_THRESHOLDS[0]).condition }
	}];
}

/* -------------------------------------------- */
/*  Special characters                           */
/* -------------------------------------------- */

/**
 * The massive damage save a single hit of 50 or more calls for "of any
 * type" (p333), so subdual and stress too. Hits of 25–49 that aren't lethal
 * call for none: the book names a type only for the bigger band.
 * @param {HitTarget} target
 * @param {number} amount What got through.
 * @param {number} keen
 * @returns {SaveRequest[]}
 */
function severeSave(target, amount, keen) {
	const massive = massiveDamageSave(amount, keen, target.massiveDamage);
	if (!massive?.severe) return [];
	return [{
		key: "fortitude", dc: massive.dc, reason: message("spycraft.damage.massive", { amount }),
		consequence: { type: "ouch", injury: massive.injury, severe: true }
	}];
}

/**
 * @param {HitTarget} target
 * @returns {{vitality: number, temporary: number, wounds: number, stress: number, subdual: number, injuries: object[]}}
 */
function specialState(target) {
	return {
		vitality: target.vitality ?? 0,
		temporary: Math.max(0, target.tempVitality ?? 0),
		wounds: target.wounds ?? 0,
		stress: target.stress ?? 0,
		subdual: target.subdual ?? 0,
		injuries: [...(target.injuries ?? [])]
	};
}

/**
 * A critical injury (Table 5.5, p334): roll 1d20 + the damage, record the
 * injury with its healing time and any attribute it lowers, and bring its
 * condition and fluid Initiative cost. A severe one also drops wounds to −9
 * (p333).
 * @param {object} state  specialState's, changed in place.
 * @param {HitPlan} plan  Changed in place.
 * @param {{injury: number, severe?: boolean}} request
 * @param {HitTarget} target Its scores, and whether it's a construct.
 * @param {Dice} dice
 * @returns {Promise<number>} The stress the injury brings.
 */
async function injure(state, plan, { injury, severe = false, key = null }, { scores, construct = false, ouchDie = 20, chooseLimb = null }, { roll, random = Math.random }) {
	// An injury named rather than rolled (Snap!'s broken limb, p190) takes its row with no Table of Ouch roll. Guts rolls
	// 1d10 rather than 1d20 (p176).
	const named = key ? TABLE_OF_OUCH.find((entry) => entry.key === key) : null;
	const result = named ? null : await roll(ouchFormula(injury, ouchDie));
	const row = named ?? criticalInjury(result);
	// A construct's result of 51 or more also costs it 4 points of Str, Dex or Con for good (p449).
	if (construct && result >= CONSTRUCT_INTERNAL_DAMAGE.result) {
		const attribute = internalDamageAttribute(random);
		// Each result of 51 or more costs its own 4 points, even two in one hit.
		plan.update.internalDamage = [...(plan.update.internalDamage ?? []), attribute];
		plan.lines.push(message("spycraft.damage.internalDamage", { attribute: message(`spycraft.attributes.${attribute}`), value: CONSTRUCT_INTERNAL_DAMAGE.value }));
	}
	const missions = row.heal === "scene" ? 0 : await roll(row.heal);
	const attribute = row.attribute ? injuredAttribute(row.attribute, scores, random) : "";
	// A broken or maimed limb is an arm or a leg, which the GC picks (Table 5.5, p334); "" while no one has said.
	const picked = row.limb && chooseLimb ? await chooseLimb(row.key) : "";
	const limb = LIMBS.includes(picked) ? picked : "";
	state.injuries.push({ key: row.key, missions, attribute, ...(row.limb ? { limb } : {}) });
	if (severe) state.wounds = Math.min(state.wounds, MASSIVE_DAMAGE.severeWounds);
	if (row.condition) plan.gain.push(row.condition);
	plan.fluid.push({ event: "criticalInjury", value: FLUID_EVENTS.criticalInjury.value });
	plan.lines.push(
		named ? message("spycraft.damage.injuryNamed", { injury: message(`spycraft.injuries.${row.key}`), surgery: row.surgery })
			: message("spycraft.damage.injuryLine", { result, injury: message(`spycraft.injuries.${row.key}`), surgery: row.surgery }),
		missions ? message("spycraft.damage.injuryMissions", { count: missions }) : message("spycraft.damage.injuryScene"),
		...(attribute ? [message("spycraft.damage.injuryAttribute", { attribute: message(`spycraft.attributes.${attribute}`) })] : []),
		...(limb ? [message(`spycraft.damage.injuryLimb.${limb}`)] : []),
		...(severe ? [message("spycraft.damage.severe")] : [])
	);
	return row.stress ? roll(row.stress) : 0;
}

/**
 * Add stress to the state and the report.
 * @param {object} state
 * @param {HitPlan} plan
 * @param {number} amount
 */
function sufferStress(state, plan, amount) {
	if (amount <= 0) return;
	state.stress += amount;
	plan.lines.push(message("spycraft.damage.stressLine", { amount }));
}

/**
 * Round off a special character's plan: the stress save, the new values,
 * and the conditions vitality and wounds now put them in (p333) — fatigue
 * only if not already fatigued or exhausted, and no longer dying once dead.
 * @param {HitTarget} target
 * @param {object} state
 * @param {HitPlan} plan
 * @param {{stress: number, critical?: boolean}} added Stress suffered, and whether a critical hit brought it.
 * @returns {HitPlan}
 */
function finishSpecial(target, state, plan, { stress, critical = false }) {
	plan.saves.push(...stressSaves(state.stress, thresholdOf(target, "stress"), stress, critical));
	for (const key of ["vitality", "wounds", "stress", "subdual"]) {
		if (state[key] !== (target[key] ?? 0)) plan.update[key] = state[key];
	}
	if (state.injuries.length !== (target.injuries ?? []).length) plan.update.injuries = state.injuries;
	if (state.temporary !== Math.max(0, target.tempVitality ?? 0)) plan.update.tempVitality = state.temporary;
	if (state.stress !== (target.stress ?? 0) || state.subdual !== (target.subdual ?? 0)) {
		plan.lines.push(message("spycraft.damage.totals", { stress: state.stress, subdual: state.subdual }));
	}
	const health = healthConditions({ vitality: state.vitality, wounds: state.wounds, woundsMax: target.woundsMax, size: target.size ?? "M" });
	// Death Ride keeps a driver going below 0 wounds until −Con (p194).
	const conditions = woundConditions(Number.isFinite(target.rideOn) ? rideOnConditions(health, state.wounds, target.rideOn) : health,
		{ held: target.statuses ?? [], consciousAtZero: target.consciousAtZero });
	if (conditions.includes("dead") || conditions.includes("destroyed")) plan.remove.push("dying");
	plan.add.push(...conditions.map((id) => ({ id })));
	return plan;
}

/**
 * The saves a flash or bang shot calls for, which deals no damage of its own: none from a status that shuts it out.
 * @param {HitTarget} target
 * @param {Hit} hit
 * @param {{type: string, amount: number, resistance: object, statuses: Set<string>}} shot
 * @returns {SaveRequest[]}
 */
function shotSaves(target, hit, { type, amount, resistance, statuses }) {
	if (statuses.has(SAVE_IMMUNITY[type])) return [];
	const reduction = reduceFor(target, { amount, type, ap: hit.ap, resistance });
	return [
		...(reduction.amount > 0 ? [dazzleSave(type, reduction.amount)] : []),
		...(type === "bang" && amount > BLAST_TAKEDOWN ? [takedownSave(amount)] : [])
	];
}

/**
 * A special character (an agent or special NPC) takes a hit (p331–342):
 * vitality or wounds, stress and subdual, the saves big hits call for, and
 * any critical injury, all at once.
 * @param {HitTarget} target
 * @param {Hit} hit
 * @param {Dice} dice
 * @returns {Promise<HitPlan>}
 */
export async function planSpecialHit(target, hit, dice) {
	const plan = emptyPlan();
	const qualities = hit.qualities ?? [];
	const statuses = new Set(target.statuses);
	const state = specialState(target);
	const added = { stress: 0, subdual: 0 };
	let stressCritical = false;
	let subdualCritical = false;
	// What an electric, cold or heat hit adds to failing the subdual save (p336–340).
	const subdualExtra = { electric: 0, fatigue: false, exposure: "" };
	// The electrical damage the attack's shots deal in all, for its critical injuries (p338).
	let electricSuffered = 0;
	// Cold and heat add to the exposure that may cost a permanent point of Con or Str (p336, p339).
	const exposed = {};
	const injuries = [];

	for (const [index, raw] of hit.amounts.entries()) {
		const amount = shotAmount(raw, hit.half);
		const critical = index === 0 && (hit.criticalDice ?? 0) > 0;
		for (const type of hitTypes(hit)) {
			const kind = hitKind(hit, type);
			if (kind.track === "exposure") {
				plan.lines.push(message("spycraft.damage.exposed"));
				continue;
			}
			const resistance = resistanceTo(target.combat.resistances, type);
			if (kind.track === "save") {
				plan.saves.push(...shotSaves(target, hit, { type, amount, resistance, statuses }));
				continue;
			}
			const reduction = reduceFor(target, { amount, type, ap: hit.ap, dr: drAgainstHit(target.combat, hit), resistance });
			// A red man suit or crash rescue suit spares the bruise (p286–287).
			if (reduction.bruise && !bruiseSpared(target.bruiseSpared, hit, type)) {
				state.subdual += reduction.bruise;
				added.subdual += reduction.bruise;
			}
			if (kind.track === "subdual") {
				state.subdual += reduction.amount;
				added.subdual += reduction.amount;
				subdualCritical ||= critical;
				plan.lines.push(message("spycraft.damage.subdualLine", { amount: reduction.amount, raw: amount, stopped: amount - reduction.amount }));
				if (type === "electric" && reduction.amount > 0) {
					subdualExtra.electric = reduction.amount;
					electricSuffered += reduction.amount;
				}
				if (EXPOSURE_TYPES.includes(type) && reduction.amount > 0) {
					Object.assign(subdualExtra, { fatigue: true, exposure: type });
					exposed[type] = (exposed[type] ?? 0) + reduction.amount;
				}
				plan.saves.push(...severeSave(target, reduction.amount, hit.keen ?? 0));
				// Takedown and bleed follow any damage suffered from the weapon, subdual too (p303–304; F-251).
				if (!reduction.negated) plan.saves.push(...qualitySaves(qualities, amount, false, hit.takedownDcBonus ?? 0));
				continue;
			}
			if (kind.track === "stress") {
				const stress = scaleStress(target, reduction.amount);
				state.stress += stress;
				added.stress += stress;
				stressCritical ||= critical;
				plan.lines.push(message("spycraft.damage.stressLine", { amount: stress }));
				plan.saves.push(...severeSave(target, stress, 0));
				continue;
			}

			// Vitality and wounds, and what a critical does with them (p331, p333).
			const effect = critical ? criticalEffect({
				dice: hit.criticalDice, target: "special", damage: reduction.amount, con: target.scores.con, vitality: state.vitality,
				injuryCost: hit.injuryCost ?? 0
			}) : { toWounds: false, injury: null };
			const wantsInjury = effect.injury === "extra" || (effect.injury === "choice" && hit.critical === "injury");
			const toWounds = hit.toWounds || (effect.toWounds && !(effect.injury === "choice" && hit.critical === "injury"));
			// Juggernaut turns up to half the damage past DR, rounded down, into subdual (p68): as much as the player
			// chooses, asked where there's someone to ask (F-253), and all of it where there isn't.
			const most = target.lethalToSubdual ? Math.floor(reduction.amount / 2) : 0;
			const moved = most > 0 && target.juggernaut ? juggernautShare(await target.juggernaut(most), most) : most;
			if (moved) {
				state.subdual += moved;
				added.subdual += moved;
				plan.lines.push(message("spycraft.damage.toSubdual", { amount: moved }));
			}
			// Temporary vitality takes the vitality damage first, never a critical's wounds (Blood of Heroes, p84; M94).
			const soaked = absorbTemporary(state.temporary, reduction.amount - moved, { toWounds });
			if (soaked.absorbed) {
				state.temporary = soaked.temporary;
				plan.lines.push(message("spycraft.teamwork.temporaryLine", { amount: soaked.absorbed, left: soaked.temporary }));
			}
			const dealt = { vitality: state.vitality, wounds: state.wounds, amount: soaked.amount, toWounds };
			let result = applyToHealth(dealt);
			// Lifeline: the hit stops at 0 vitality, flat-footed, or at 0 wounds, sprawled, and the rest is lost (p35).
			let held = null;
			if (target.lifeline) {
				for (const need of lifelineNeeds(dealt)) {
					const by = await target.lifeline(need);
					if (!by) continue;
					held = need;
					result = lifelineResult(need, dealt);
					plan.add.push({ id: LIFELINE_STATUS[need] });
					plan.lines.push(message(`spycraft.closeCombat.lifelineHeld.${need}`, { by: by.by }));
					break;
				}
			}
			Object.assign(state, { vitality: result.vitality, wounds: result.wounds });
			plan.lines.push(message("spycraft.damage.healthLine", {
				amount: reduction.amount, raw: amount, stopped: amount - reduction.amount,
				vitality: result.lostVitality, wounds: result.lostWounds
			}));
			const wound = woundFluid(result.lostWounds, critical);
			if (wound) plan.fluid.push(wound);
			if (wantsInjury) injuries.push({ injury: reduction.amount + (hit.keen ?? 0), severe: false });

			const stress = await shotStress(target, { type, lost: result.lostVitality + result.lostWounds, sneak: hit.sneak && index === 0 }, dice.roll);
			sufferStress(state, plan, stress);
			added.stress += stress;

			if (!reduction.negated) {
				// After a Lifeline only what the character suffered counts (p35).
				const suffered = held ? result.lostVitality + result.lostWounds : reduction.amount;
				const massive = massiveDamageSave(suffered, hit.keen ?? 0, target.massiveDamage);
				if (massive) {
					plan.saves.push({
						key: "fortitude", dc: massive.dc, reason: message("spycraft.damage.massive", { amount: suffered }),
						consequence: { type: "ouch", injury: massive.injury, severe: massive.severe }
					});
				}
				plan.saves.push(...qualitySaves(qualities, amount, result.lostWounds > 0, hit.takedownDcBonus ?? 0));
			}
			// More than 20 explosive damage knocks a character down whether or not it gets through (p338).
			if (type === "explosive" && amount > BLAST_TAKEDOWN) plan.saves.push(takedownSave(amount));
		}
	}

	// Critical injuries the hit brings go in with it (Table 5.5, p334).
	for (const request of injuries) {
		const stress = scaleStress(target, await injure(state, plan, request, target, dice));
		sufferStress(state, plan, stress);
		added.stress += stress;
	}

	// Subdual and stress thresholds, once for the hit (p341–342). Worn armor hampers the save against heat (p339).
	if (added.subdual > 0 || subdualCritical) {
		const threshold = thresholdSave({
			total: state.subdual, score: thresholdOf(target, "subdual"), track: "subdual", critical: subdualCritical, dcBonus: hit.subdualDcBonus ?? 0
		});
		const heatPenalty = subdualExtra.exposure === "heat" ? heatSavePenalty(target.combat.armorType) : 0;
		if (threshold) {
			plan.saves.push({
				key: "fortitude", dc: threshold.dc, reason: message("spycraft.damage.subdualThreshold", { total: state.subdual }),
				consequence: {
					type: "knockout", knockout: (threshold.row ?? SUBDUAL_THRESHOLDS[0]).knockout,
					electric: subdualExtra.electric, fatigue: subdualExtra.fatigue, exposure: subdualExtra.exposure
				},
				// Failing against cold or heat also fatigues, so the save resists fatigue too (p336, p339, p343).
				...(subdualExtra.fatigue ? { resists: ["fatigued"] } : {}),
				...(heatPenalty ? { modifiers: { unnamed: heatPenalty } } : {})
			});
		}
	}
	const exposure = exposureInjuries(target.exposure, exposed);
	if (exposure.changed) plan.update.exposure = exposure.exposure;
	plan.saves.push(...exposure.saves);
	// Electrical damage's critical injuries (p338): 25 or more from the attack risks a point of Dex for good, 50 or more
	// paralysis for 2d6 rounds as well.
	plan.saves.push(...electricInjurySaves(electricSuffered).map(({ injury, ...save }) => ({
		...save, reason: message(`spycraft.damage.electricInjury.${injury}`, { amount: electricSuffered })
	})));
	if (hit.saveDcBonus) plan.saves = plan.saves.map((save) => (save.key === "fortitude" ? { ...save, dc: save.dc + hit.saveDcBonus } : save));
	// The saves cold, fire or heat damage calls for are against it, which Rough Living reads (p45; M151).
	const hazards = hitHazards(hit.types);
	if (hazards.length) plan.saves = plan.saves.map((save) => ({ ...save, against: joinAgainst(save.against, hazards) }));
	return finishSpecial(target, state, plan, { stress: added.stress, critical: stressCritical });
}

/**
 * A critical injury on its own, as a failed save against massive damage
 * brings (p333–334), with the conditions its wounds and stress lead to.
 * @param {HitTarget} target A special character.
 * @param {{injury: number, severe?: boolean}} request
 * @param {Dice} dice
 * @returns {Promise<HitPlan>}
 */
export async function planInjury(target, request, dice) {
	const plan = emptyPlan();
	const state = specialState(target);
	const stress = scaleStress(target, await injure(state, plan, request, target, dice));
	sufferStress(state, plan, stress);
	return finishSpecial(target, state, plan, { stress });
}

/**
 * A critical injury named rather than rolled, such as Snap!'s broken limb on a failed save (p190; F-174): the Table of
 * Ouch's row for it (p334), with its healing time, limb and condition. A special character's wounds and stress follow
 * as planInjury's; a standard character's is only recorded, with its condition.
 * @param {HitTarget} target
 * @param {string} key A TABLE_OF_OUCH key.
 * @param {Dice} dice
 * @param {{standard?: boolean}} [options]
 * @returns {Promise<HitPlan>}
 */
export async function planNamedInjury(target, key, dice, { standard = false } = {}) {
	if (!TABLE_OF_OUCH.some((row) => row.key === key)) return emptyPlan();
	if (!standard) return planInjury(target, { key }, dice);
	const plan = emptyPlan();
	const state = { wounds: 0, injuries: [...(target.injuries ?? [])] };
	await injure(state, plan, { key }, target, dice);
	plan.update.injuries = state.injuries;
	return plan;
}

/**
 * A failed save against a fatal attack (Fatal Attack, p69): wounds drop to −9, with the conditions that brings.
 * @param {HitTarget} target A special character.
 * @returns {HitPlan}
 */
export function planFatal(target) {
	const plan = emptyPlan();
	const state = specialState(target);
	state.wounds = Math.min(state.wounds, MASSIVE_DAMAGE.severeWounds);
	plan.lines.push(message("spycraft.damage.fatal", { wounds: state.wounds }));
	return finishSpecial(target, state, plan, { stress: 0 });
}

/**
 * A special character fails the save against bang or flash (p336, p340):
 * the conditions, and the 1d4 stress with the Will save it may call for.
 * @param {HitTarget} target
 * @param {"stun"|"blind"} consequence
 * @param {number} margin How far the save fell short.
 * @param {Dice} dice
 * @returns {Promise<HitPlan>}
 */
export async function planDazzle(target, consequence, margin, dice) {
	const plan = emptyPlan();
	const effect = dazzleEffect(consequence, margin);
	plan.add.push(...effect.add);
	plan.lines.push(effect.line);
	const state = specialState(target);
	// An animal takes double stress from bang and flash (p447).
	const stress = target.construct ? 0 : scaleStress(target, animalStress(Boolean(target.animal), consequence === "stun" ? "bang" : "flash", await dice.roll(effect.stress)));
	sufferStress(state, plan, stress);
	return finishSpecial(target, state, plan, { stress });
}

/* -------------------------------------------- */
/*  Standard NPCs                                */
/* -------------------------------------------- */

/**
 * A standard NPC takes a hit (p333–334): each shot is a Damage save against
 * the scene's damage so far, and stress and subdual build the same total,
 * knocking it out rather than killing it. It makes every other save the hit
 * calls for on the spot, as a special character would from a card: bang,
 * flash, takedown and bleed.
 * @param {HitTarget} target
 * @param {Hit} hit
 * @param {Dice} dice
 * @returns {Promise<HitPlan>}
 */
export async function planStandardHit(target, hit, { roll }) {
	const plan = emptyPlan();
	const qualities = hit.qualities ?? [];
	const statuses = new Set(target.statuses);
	let sceneDamage = target.sceneDamage ?? 0;
	let toughUsed = target.toughUsed ?? 0;
	let constructFailures = target.failedSaves ?? 0;
	let outcome = null;
	const finished = () => outcome === "dead" || outcome === "destroyed";

	/**
	 * A Damage save against the scene's damage, this much more of it.
	 * @param {number} added
	 * @param {string} type
	 * @param {object} [options]
	 * @param {number} [options.criticalDice=0]
	 * @param {boolean} [options.blast=false]
	 */
	const damageSave = async (added, type, { criticalDice = 0, blast = false } = {}) => {
		// A construct saves as an item (p449, p226): the damage doesn't linger, its bonus doubles against weak muscle
		// and drops by AP (hit.muscle and hit.strength come from the attack), a critical doubles the failures, and
		// the failures break it and then destroy it by Size. Tough still shrugs some off (p453).
		if (target.construct) {
			const dc = damageSaveDc(added) + (hit.saveDcBonus ?? 0);
			const bonus = itemSaveBonus({ bonus: target.damageSave ?? 0, ap: hit.ap, muscle: hit.muscle, strength: hit.strength });
			const result = await roll(`1d20 + ${bonus}`);
			const failures = itemFailedSaves({ dc, result, blast, critical: criticalDice > 0 });
			const absorbed = Math.min(failures, Math.max(0, (target.tough ?? 0) - toughUsed));
			toughUsed += absorbed;
			constructFailures += failures - absorbed;
			plan.lines.push(message("spycraft.damage.constructSaveLine", { amount: added, result, dc, failures, absorbed }));
			const state = itemCondition(constructFailures, target.size ?? "M");
			if (state === "destroyed") outcome = "destroyed";
			else if (state === "broken" && !finished()) outcome = "broken";
			return;
		}
		sceneDamage += added;
		const dc = damageSaveDc(sceneDamage) + (hit.saveDcBonus ?? 0);
		const result = await roll(`1d20 + ${target.damageSave ?? 0}`);
		const saved = standardDamageOutcome({ failures: failedSaves({ dc, result, blast }), criticalDice, tough: target.tough ?? 0, toughUsed, type });
		toughUsed = saved.toughUsed;
		// A critical's dice fail saves whatever the roll (p334), so the line says how many it took (F-042).
		const critical = Math.max(0, criticalDice);
		plan.lines.push(message(critical ? "spycraft.damage.damageSaveCriticalLine" : "spycraft.damage.damageSaveLine", {
			amount: added, total: sceneDamage, result, dc, failures: saved.failures, absorbed: saved.absorbed, critical
		}));
		// How well a lethal save was made, for a contaminated weapon's exposure (p337; M117): the closest margin.
		if (!saved.failures && type === "lethal") plan.savedBy = Math.min(plan.savedBy ?? Infinity, result - dc);
		// The scene's damage clears once a save fails (p334).
		if (saved.failures > 0) sceneDamage = 0;
		if (saved.outcome) outcome = saved.outcome === "dead" || outcome === "dead" ? "dead" : "unconscious";
	};

	/**
	 * Roll a save now, and do what failing it does.
	 * @param {SaveRequest} request
	 */
	const settle = async (raw) => {
		if (outcome) return;
		const request = raw.key === "fortitude" && hit.saveDcBonus ? { ...raw, dc: raw.dc + hit.saveDcBonus } : raw;
		const result = await roll(`1d20 + ${target.saves?.[request.key] ?? 0}`);
		const failed = result < request.dc;
		// A failed save costs the count as a save card's does (Table 5.2, p326; M150).
		if (failed) plan.fluid.push(failedSaveFluid(request.against, request.consequence));
		plan.lines.push(message(failed ? "spycraft.damage.saveFailed" : "spycraft.damage.saveSaved", {
			save: message(`spycraft.saves.${request.key}`), reason: request.reason, result, dc: request.dc
		}));
		if (!failed) return;
		const { type } = request.consequence;
		if (type === "takedown") plan.add.push({ id: "sprawled" });
		else if (type === "bleed") plan.gain.push("bleeding");
		else if (type === "stun" || type === "blind") {
			const effect = dazzleEffect(type, request.dc - result);
			plan.add.push(...effect.add);
			for (const { id } of effect.add) statuses.add(id);
			plan.lines.push(effect.line);
			if (!target.construct) {
				const stress = animalStress(Boolean(target.animal), type === "stun" ? "bang" : "flash", await roll(effect.stress));
				await damageSave(scaleStress(target, stress), "stress");
			}
		}
	};

	for (const [index, raw] of hit.amounts.entries()) {
		const amount = shotAmount(raw, hit.half);
		for (const type of hitTypes(hit)) {
			if (finished()) break;
			const kind = hitKind(hit, type);
			if (kind.track === "exposure") {
				plan.lines.push(message("spycraft.damage.exposed"));
				continue;
			}
			const resistance = resistanceTo(target.combat.resistances, type);
			if (kind.track === "save") {
				for (const request of shotSaves(target, hit, { type, amount, resistance, statuses })) await settle(request);
				continue;
			}
			const reduction = reduceFor(target, { amount, type, ap: hit.ap, dr: drAgainstHit(target.combat, hit), resistance });
			const stress = await shotStress(target, { type, lost: reduction.amount, sneak: hit.sneak && index === 0 }, roll);
			const damage = kind.track === "stress" ? scaleStress(target, reduction.amount) : reduction.amount;
			// A construct ignores subdual, so bruising too (p449).
			const bruise = target.construct || bruiseSpared(target.bruiseSpared, hit, type) ? 0 : reduction.bruise;
			const added = damage + bruise;
			const criticalDice = index === 0 ? hit.criticalDice ?? 0 : 0;
			// When DR stops it all, the injury is bruising's subdual, which knocks out rather than kills (p334).
			const injuryType = !damage && bruise ? "subdual" : type;
			// A Damage save follows only damage that gets through: one resisted to 0 drops the critical that came with it
			// (p333, p335; M149).
			if (added > 0) await damageSave(added, injuryType, { criticalDice, blast: hit.blast });
			else if (!stress) plan.lines.push(message("spycraft.damage.noEffect", { raw: amount }));
			// The stress that comes with it is a damage total of its own, saved against after the hit's own save (p335:
			// damage of two types at once is applied type by type, each with its effects; p336–340, a standard character
			// takes a type's stress with each save against that type; p341, a sneak attack's): it lingers with the rest,
			// and failing knocks out (p334). Folded into the hit's save, it raised that DC and killed (F-033).
			if (stress > 0 && !finished()) await damageSave(stress, "stress");
			if (!reduction.negated) for (const request of qualitySaves(qualities, amount, false, hit.takedownDcBonus ?? 0)) await settle(request);
			if (type === "explosive" && amount > BLAST_TAKEDOWN) await settle(takedownSave(amount));
		}
		if (finished()) break;
	}

	plan.update = { sceneDamage, toughUsed, ...(target.construct ? { failedSaves: constructFailures } : {}) };
	if (outcome) plan.add.push({ id: outcome });
	return plan;
}

/**
 * How much of a hit Juggernaut turns into subdual damage (p68; F-253): the player's choice, a whole number from 0 to
 * half the damage past DR, rounded down; none when they didn't answer.
 * @param {unknown} chosen The number they gave, or null.
 * @param {number} most Half the damage past DR, rounded down.
 * @returns {number}
 */
export function juggernautShare(chosen, most) {
	const value = Math.trunc(Number(chosen));
	if (chosen === null || chosen === undefined || !Number.isFinite(value)) return 0;
	return Math.max(0, Math.min(most, value));
}
