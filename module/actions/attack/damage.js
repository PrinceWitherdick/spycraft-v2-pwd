import { ammoAp, blankFraction, rockSalt, shotDamage } from "../../rules/ammo.js";
import {
	laserDamage,
	sizeReach,
	attackKindOf,
	attributeDamage,
	combineMultipliers,
	drAgainst,
	insideMinimumRange,
	strengthToDamage,
	UNDERWATER_DAMAGE,
	underwaterHalves,
	unarmedDamage
} from "../../rules/combat.js";
import { DAMAGE_KINDS, maximizeDice, parseDamage, perDieDamage } from "../../rules/damage.js";
import { stackModifiers } from "../../rules/modifiers.js";
import { qualityParam, qualityValue } from "../../rules/gear-codes.js";
import { ammoProfile, loadedQualities } from "../ammo.js";
import { attackArea } from "../area.js";
import { cqbRangeOf } from "../campaign.js";
import { rangeBand } from "../../rules/campaign-qualities.js";
import { num, underwaterOf } from "../check.js";
import { actorSize } from "../grapple.js";
import { warheadHit } from "../../rules/vehicle-qualities.js";
import { sneakCounts } from "../../rules/close-combat.js";
import { NPC_QUALITIES } from "../../rules/npc-qualities.js";
import { SQUARE_FEET } from "../../rules/areas.js";
import { basicsFor, heldProficiencies } from "./weapons.js";
import { rollRules, rollerContext } from "../feat-rules.js";
import { weaponDescriptor } from "../../rules/feat-rules.js";
import { SYSTEM_ID } from "../../system-id.js";
import { LOADED_CONTAGION_FLAG } from "../../rules/contagions.js";

/** The damage a hit will deal, worked out when the attack is made (p331, p341, p349, p357, p360, p322–323). */

/**
 * The damage a hit will deal, worked out when the attack is made (p331,
 * p341, p349, p357, p360): the weapon's or unarmed dice, the attribute
 * bonus, improvised and condition penalties, Pummel's doubling and sneak
 * attack dice. Special ammunition then changes it (p322–323): its own dice,
 * hollow points' +1d4, non-lethal and low-explosive damage types, a blank's
 * and shot's loss with distance, rock salt, armor-piercing and DR.
 * @param {Actor} actor
 * @param {object} input
 * @param {import("../ammo.js").AmmoProfile} input.profile
 * @param {object[]} input.qualities The weapon's qualities and the round's.
 * @param {number} input.feet        Distance to the target, 0 if unknown.
 * @param {number} input.increments  The range increment the target is in.
 * @returns {object} What the damage card needs; see rollDamage.
 */
export function damageFor(actor, {
	weapon, kind, basics, action, trick, form, twoHands, strength, profile, qualities, feet, increments, command = null, thrown = 0, featDamage = [], sneakGiven = 0
}) {
	const system = weapon?.system;
	const effects = profile.effects;
	const has = (code) => qualities.some((quality) => quality.code === code);
	const proficientUnarmed = actor.type !== "agent" || heldProficiencies(actor).includes("unarmed");
	let spec = weapon ? parseDamage(profile.damage ?? system.damageText ?? system.damage) : { formula: "", types: [], ap: null, min: null };
	// Shot loses a die per range increment after the second (p323).
	// A feat may deal its own damage in place of the weapon's standard damage, such as Style Over Caliber's (p185).
	if (weapon && effects.baseDamage) spec = { ...spec, formula: effects.baseDamage };
	let formula = effects.shot ? shotDamage(spec.formula, increments) : spec.formula;
	// Unarmed attacks, and knuckles that add their damage to them (p331, p303).
	if (!weapon || has("NKL")) {
		// Martial Arts and Master's Art deal more with bare hands (p188–189), and a trick may deal its own instead (Atemi, p190).
		const trained = effects.unarmedDamage && proficientUnarmed ? { formula: effects.unarmedDamage, type: "lethal" } : unarmedDamage(proficientUnarmed);
		const unarmed = !weapon && effects.baseDamage ? { ...trained, formula: effects.baseDamage } : trained;
		formula = weapon && spec.formula ? `${unarmed.formula} + ${spec.formula.replace(/^\+\s*/, "")}` : unarmed.formula;
	}
	// A trick that changes each die, such as Double Jab's 2 less (p186), whether the dice are the weapon's or the fist's.
	if (effects.damagePerDie) formula = perDieDamage(formula, effects.damagePerDie);
	const salt = effects.rockSalt ? rockSalt(feet > 0 ? feet : null) : null;
	const types = damageTypes(actor, { weapon, action, form, profile, qualities, feet, command });
	// Laser damage, and so its armor-piercing, loses a die per range increment past the first (p340).
	if (types.includes("laser")) formula = laserDamage(formula, increments);

	const improvised = Boolean(form.improvised);
	const finesse = Boolean(form.finesse) && has("FIN") && basics.trained;
	// Darts and shuriken add no Strength to their damage (p306–307).
	const strengthApplied = strengthToDamage(kind, types, improvised) && !effects.noStrengthDamage;
	let flat = strengthApplied
		? attributeDamage({ strength, dexMod: actor.system.attributes.dex.mod, twoHands, finesse, kick: action === "kick" })
		: 0;
	if (improvised && !effects.noImprovisedPenalty) flat -= 2;
	flat += actor.system.conditionEffects?.damage ?? 0;
	// Feats' and abilities' damage: flat bonuses before multipliers, dice after (p331).
	// Typed ones stack as any modifiers do, the best of a type counting (p98): Signature and Trademark Gear's morale
	// bonuses make +2 in all, not +3 (p199).
	const featFlat = stackModifiers(featDamage.filter((modifier) => typeof modifier.value === "number"));
	flat += featFlat.total;
	const featDice = featDamage.filter((modifier) => typeof modifier.value === "string" && modifier.value).map((modifier) => modifier.value);
	// Underwater, the damage of a melee weapon that takes the wielder's Strength is halved, rounded up (p351): the whole
	// damage, not the Strength bonus alone (`scaled`, below).
	const submerged = underwaterHalves({ kind, strengthApplied, underwater: underwaterOf(actor) });
	// Pummel doubles; an illumination round's hit deals twice its burn (p360, p323). Two multipliers add, less 1 (p331).
	const multiplier = combineMultipliers([action === "pummel" ? 2 : 1, effects.damageScale ?? 1]);
	// Sneak attack dice join a Standard Attack's damage against a flanked or vulnerable target (p341), but not one
	// converted between lethal and subdual, unless Bludgeon turns lethal to subdual (p195). A ranged or thrown attack adds
	// them only within CQB Range, which gladiators and gunmen move (p341, p409), or as many range increments as Ranged
	// Sneak Attack reaches (p82).
	const farShot = (thrown > 0 || (kind !== "melee" && kind !== "unarmed")) && rangeBand(feet, { reach: sizeReach(actorSize(actor), SQUARE_FEET), cqb: cqbRangeOf(actor) }) === "long";
	const sneakJoins = sneakCounts({
		action, convert: Boolean(form.convert), toSubdual: convertedToSubdual(form, types),
		convertSneak: Boolean(effects.convertSneak), far: farShot, increments, reach: effects.sneakIncrements ?? 0
	});
	// Feats' sneak attack dice (Wolf Pack Mastery's against the flanked, p178) join the player's own.
	// No Quarter's dice given up for threat range don't roll (p197).
	const sneak = sneakJoins
		? Math.max(0, Math.max(0, Math.trunc(num(form.sneak))) + (effects.sneakDice ?? 0) - sneakGiven) : 0;
	// Whack adds to each die of subdual sneak attack damage (p198).
	const sneakPerDie = (effects.sneakPerDie ?? 0) + (types.includes("subdual") ? effects.subdualSneakPerDie ?? 0 : 0);
	const apQuality = qualities.find((quality) => quality.code === "AP");
	const keen = has("KEN") && basics.trained ? qualityValue(qualities, "KEN") ?? 0 : 0;
	const strMod = actor.system.attributes.str.mod;

	// Flat bonuses go on before multipliers, rolled ones after (p331): hollow points' die and sneak attack dice.
	let text = formula;
	if (text && flat) text = `${text} ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}`;
	const core = text;
	if (text && multiplier > 1) text = `(${text}) * ${multiplier}`;
	const head = text;
	if (text && effects.extraDice) text = `${text} + ${effects.extraDice}`;
	for (const dice of featDice) if (text) text = `${text} + ${dice}`;
	// Deadly Precision adds to each sneak attack die (p196).
	// Darts and shuriken deal 1 point a die of it (p306–307).
	// The sneak dice carry a flavor, so each hit's sneak share can be read off its roll for the target's resistance
	// to it (p174, p187, p190; damage-roll.js sneakShare).
	const sneakBonus = sneak ? sneak * (effects.sneakFlat ? 1 + sneakPerDie : sneakPerDie) : 0;
	let plain = text;
	if (text && sneak) {
		text = effects.sneakFlat ? `${text} + ${sneakBonus}`
			: `${text} + ${sneak}d6[sneak]${sneakPerDie ? ` + ${sneakBonus}` : ""}`;
	}
	const unarmedRound = insideMinimumRange(feet, qualityParam(qualities, "MIN"));
	const scaled = (part) => {
		if (!part) return part;
		// A scale below 1 takes the whole damage down, rounded up; a hit still deals at least 1 (p331).
		if (multiplier > 0 && multiplier < 1) part = `ceil((${part}) * ${multiplier})`;
		// Underwater, a melee weapon's damage is half, rounded up (p351).
		if (submerged) part = `ceil((${part}) * ${UNDERWATER_DAMAGE})`;
		// A minimum range weapon's rounds haven't armed inside its range: half damage, rounded down, at least 1 (MIN; F-063).
		if (unarmedRound) part = `max(1, floor((${part}) / 2))`;
		// A blank hurts only up close: all in the same square, then half, a quarter, nothing (p322).
		if (effects.blank) {
			const fraction = blankFraction(feet > 0 ? feet : null);
			part = fraction === 1 ? part : fraction ? `floor((${part}) * ${fraction})` : "0";
		}
		return part;
	};
	// What One-Two's ×2 and Impale's bonus join (combat.js marginDamage): the core before its multiplier, and the rolled
	// bonuses after it. Only while nothing scales the whole damage.
	const parts = text && core && multiplier >= 1 && !effects.blank && !unarmedRound && !submerged ? { core, scale: Math.max(1, multiplier), after: text.slice(head.length) } : null;
	text = scaled(text);
	plain = scaled(plain);
	const ap = spec.ap ?? (apQuality ? Number(apQuality.param) || null : null);
	const unnerving = unnervingStress(actor, kind);
	return {
		formula: text,
		// The feats' and abilities' damage in it, by name, for the card (F-135).
		sources: [...featFlat.modifiers.filter((modifier) => modifier.applied), ...featDamage.filter((modifier) => typeof modifier.value === "string" && modifier.value)]
			.filter((modifier) => modifier.name).map((modifier) => ({ name: modifier.name, value: modifier.value })),
		// The weapon's own dice at their highest, bonus dice still rolled, for an unactivated threat (Cheap Shot, p68).
		...(effects.threatMaxDamage && formula && text && !effects.blank ? { maxFormula: text.replace(formula, () => maximizeDice(formula)) } : {}),
		types,
		ap: ammoAp(ap, effects),
		against: drAgainst(kind, types),
		// A low-explosive round fails a target's Damage save once at most, however badly (p323).
		blast: has("BLS") && !effects.singleFailure,
		// A tactical weapon's HE or HEAT warhead, which reactive armor answers (p296).
		warhead: warheadHit(weapon?.system.category ?? "unarmed", profile.kind ?? "standard", types),
		// The area it fills on the map, if any (module/actions/area.js).
		area: attackArea({ weapon, qualities, profile, types, formula: spec.formula, effects }),
		qualities: qualities.map((quality) => quality.code).filter((code) => ["TKD", "BLD", "INJ"].includes(code)),
		// A contagion loaded on or smeared on the weapon (p303, p337; M117): module/actions/weapon-contagions.js.
		// A contact dose goes in only with a melee or unarmed hit (p337; M150).
		...(weapon?.getFlag?.(SYSTEM_ID, LOADED_CONTAGION_FLAG)
			? { contagion: { ...weapon.getFlag(SYSTEM_ID, LOADED_CONTAGION_FLAG), touch: kind === "melee" || kind === "unarmed" } } : {}),
		keen,
		subdualDcBonus: action === "pummel" ? Math.max(1, strMod) : 0,
		// Feats that make the hit's Damage and Fortitude saves harder, or its blast's Reflex save (This… is my Boom Stick!,
		// Bombard, p182, p185), and a miss that rolls deviation twice (p182–183).
		saveDcBonus: effects.saveDcBonus ?? 0,
		takedownDcBonus: effects.takedownDcBonus ?? 0,
		// What beating the target's Defense adds (Impale, One-Two; p182, p187): module/rules/combat.js marginDamage.
		...(effects.damagePerMargin > 0 ? { perMargin: effects.damagePerMargin } : {}),
		...(effects.doubleDamageAt > 0 ? { doubleAt: effects.doubleDamageAt } : {}),
		...((effects.damagePerMargin > 0 || effects.doubleDamageAt > 0) && parts ? { parts } : {}),
		reduceDcBonus: effects.reduceDcBonus ?? 0,
		deviationTwice: Boolean(effects.deviationTwice),
		// Each die boosting it rolls twice (Trademark Gear's item, p199; M92).
		...(effects.damageDoubleBoost ? { doubleBoost: true } : {}),
		sneak: sneak > 0,
		// A splash weapon's hit catches those next to the target (SPL; F-063): module/chat/damage-card.js.
		...(has("SPL") ? { splash: true } : {}),
		// A flamethrower's hit burns everyone in the target's square (p315).
		...(weapon?.system.category === "flamethrower" ? { square: true } : {}),
		// Its fuel sprayed unlit: stress damage, and the square doused for lighting later (p315; M146).
		...(weapon && effects.unlitSpray ? { unlit: true, fireFormula: spec.formula } : {}),
		// The flat part of the sneak damage, beside its flavored dice, and the damage without any of it (Hand of God, p190).
		...(sneak > 0 ? { sneakBonus, plainFormula: plain } : {}),
		min: effects.blank ? 0 : spec.min,
		strength,
		muscle: strengthToDamage(kind, types) || kind === "unarmed",
		drMultiplier: effects.drMultiplier ?? 1,
		takedownOver: effects.takedownOver ?? null,
		// Rock salt's stress comes as a second card, one roll per hit (p323), and so does an unnerving NPC's 1d4 a
		// grade with every unarmed or melee hit (p453).
		followUp: salt ? { formula: salt.stress, types: ["stress"] }
			: unnerving ? { formula: unnerving, types: ["stress"] }
				// A feat's damage of its own with each hit (Menacing Stance's stress, Punishing Stance's subdual, p178, p180).
				: effects.followUpDamage ?? null,
		trick
	};
}

/**
 * The damage types an attack deals, as damageFor deals them: the weapon's, or the fist's for an unarmed attack or
 * knuckles that add to it (p303, p331), changed by special ammunition (non-lethal, low-explosive, rock salt by
 * distance, p323), a feat's own types (Atemi's and Brush's subdual, p190–191), the switch between lethal and subdual
 * (p347), a Pummel (p360) and an animal told to subdue (p453). The attack dialog reads the same, so what it counts
 * for sneak attack dice matches what the damage rolls.
 * @param {Actor} actor
 * @param {object} input As for damageFor.
 * @returns {string[]}
 */
export function damageTypes(actor, { weapon, action, form, profile, qualities, feet, command = null }) {
	const effects = profile.effects ?? {};
	const system = weapon?.system;
	let types = weapon ? parseDamage(profile.damage ?? system.damageText ?? system.damage).types : [];
	if (!weapon || qualities.some((quality) => quality.code === "NKL")) {
		const proficientUnarmed = actor.type !== "agent" || heldProficiencies(actor).includes("unarmed");
		const unarmed = effects.unarmedDamage && proficientUnarmed ? "lethal" : unarmedDamage(proficientUnarmed).type;
		types = weapon && types.some((type) => type !== "lethal") ? types : [unarmed];
	}
	if (effects.types) types = [...effects.types];
	if (effects.damageTypes?.length) types = [...effects.damageTypes];
	const salt = effects.rockSalt ? rockSalt(feet > 0 ? feet : null) : null;
	if (salt) types = salt.types;
	if (form.convert && types.length === 1 && DAMAGE_KINDS[types[0]]?.convert) types = [types[0] === "subdual" ? "lethal" : "subdual"];
	if (action === "pummel" || command === "subdue") types = ["subdual"];
	return types;
}

/**
 * Whether the dialog's switch turned the damage to subdual: what lets Bludgeon's sneak attack dice still join (p195).
 * @param {object} form
 * @param {string[]} types As damageTypes gives them.
 * @returns {boolean}
 */
export const convertedToSubdual = (form, types) => Boolean(form.convert) && types.length === 1 && types[0] === "subdual";

/**
 * The stress an unnerving character's unarmed or melee hit adds (p453): an NPC's from its quality, an agent's from a
 * rule (Test Subject's unnerving I, p27; M112), at most 3d4 either way.
 * @param {Actor} actor
 * @param {string} kind
 * @returns {string} A formula, or "" for none.
 */
function unnervingStress(actor, kind) {
	if (kind !== "unarmed" && kind !== "melee") return "";
	const dice = actor.type === "npc" ? actor.system.unnerving ?? 0 : Math.min(NPC_QUALITIES.unnerving.max, actor.system.featEffects?.unnerving ?? 0);
	return dice > 0 ? `${dice}d4` : "";
}

/**
 * A weapon's damage for an ordinary Standard Attack, as a swarm deals it
 * (p453), with nothing chosen in a dialog.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {object} [options]
 * @param {boolean} [options.feats=false] With the damage the character's feats and abilities certainly add with the
 *   weapon, as an attack's own damage has it: Signature and Trademark Gear's in a cyclone's (p80, p199; F-256). The
 *   book's "standard damage" is one thing wherever it's dealt (a cyclone, a grapple's Injure, a swarm, p80, p359, p453),
 *   so each asks for it.
 * @param {string} [options.action="standardAttack"] The action it's dealt in, which the feats' rules read: a grapple's
 *   benefit isn't a Standard Attack, so a rule bound to one doesn't count there.
 * @returns {object} As damageFor.
 */
export function standardDamage(actor, weapon, { feats = false, action = "standardAttack" } = {}) {
	const category = weapon?.system.category ?? "unarmed";
	const profile = ammoProfile(actor, weapon);
	const qualities = loadedQualities(weapon, profile);
	const kind = attackKindOf(weapon?.system ?? { category });
	return damageFor(actor, {
		weapon, kind, basics: basicsFor(actor, weapon), action: "standardAttack", trick: "none", form: {},
		twoHands: false, strength: actor.system.attributes.str.value, profile, qualities, feet: 0, increments: 1,
		featDamage: feats ? standardFeatDamage(actor, weapon, { category, kind, qualities, action }) : []
	});
}

/**
 * The damage modifiers a character's rules certainly add to a Standard Attack with a weapon, nothing asked (F-256).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {{category: string, kind: string, qualities: object[], action?: string}} input
 * @returns {object[]}
 */
function standardFeatDamage(actor, weapon, { category, kind, qualities, action = "standardAttack" }) {
	const ranged = kind !== "melee" && kind !== "unarmed";
	const context = {
		...rollerContext(actor), action, trick: "none",
		weapon: { ...weaponDescriptor(weapon?.system, { name: weapon?.name ?? "", id: weapon?.id ?? null, category, qualityList: qualities }), readied: true, ranged }
	};
	return rollRules(actor, "damage", context).modifiers;
}
