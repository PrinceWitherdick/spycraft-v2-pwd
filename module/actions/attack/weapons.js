import { signed } from "../../i18n.js";
import { scaledIncrement } from "../../rules/ammo.js";
import { combatProfile } from "../../rules/character.js";
import { SUBMERSIBLE, assembleAttack, attackKind, attackKindOf, bombIncrement, canFireIndirect, maxIncrements, parseRange } from "../../rules/combat.js";
import { WEAPON_CATEGORIES, attackBasics } from "../../rules/weapons.js";
import { activeCampaign } from "../campaign.js";
import { gearEntryOf } from "../../rules/gear-rules.js";
import { thrownIncrement } from "../../rules/gear.js";
import { hostModifiers } from "../../rules/vehicle-qualities.js";
import { ALL_THUMBS_ERROR } from "../../rules/npc-qualities.js";
import { rangeStep } from "../../rules/weapon-handling.js";
import { SQUARE_FEET } from "../../rules/areas.js";
import { vehicleAboard } from "../vehicle-qualities.js";
import { chaseMotion } from "../conflict.js";
import { fittedWeapon } from "../readiness.js";
import { ammoProfile, loadedQualities } from "../ammo.js";
import { actorRules } from "../feat-rules.js";
import { formatRanges } from "../../rules/checks.js";
import { weaponDescriptor, weaponRuleParts } from "../../rules/feat-rules.js";
import { parseErrorThreat } from "../../rules/gear-codes.js";
import { BASE_ERROR, BASE_THREAT } from "../../rules/skills.js";

/** An attacker's weapons and how they use them (Table 4.77, p301, p303, p349), and the bonus a sheet shows. */

/**
 * An agent's or NPC's weapons, and unarmed, as the dialog lists them.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function weaponsOf(actor) {
	return actor.items.filter((item) => item.type === "weapon").sort((a, b) => a.sort - b.sort);
}

/**
 * A weapon that belongs on a vehicle: a vehicle weapon, or one installed in a vehicle (p248, p299).
 * @param {Item} item
 * @returns {boolean}
 */
export const isVehicleWeapon = (item) => (item.system.category === "vehicle") || Boolean(item.system.installedIn);

/**
 * The weapons in an agent's Primary and Secondary Weapon boxes (p501): the ones
 * chosen for them, or else the first in sheet order. Vehicle weapons go with
 * their vehicle. Only an agent has the boxes (system.gear); an NPC or vehicle takes its first two weapons.
 * @param {Actor} actor
 * @returns {{weapons: Item[], primary: Item|undefined, secondary: Item|undefined}}
 */
export function weaponSlots(actor) {
	const gear = actor.system.gear ?? {};
	const weapons = weaponsOf(actor).filter((item) => !isVehicleWeapon(item));
	const chosen = (id, taken) => (id ? weapons.find((item) => (item.id === id) && (item !== taken)) : undefined);
	let primary = chosen(gear.primaryWeapon);
	let secondary = chosen(gear.secondaryWeapon, primary);
	const others = weapons.filter((item) => (item !== primary) && (item !== secondary));
	primary ??= others.shift();
	secondary ??= others.shift();
	return { weapons, primary, secondary };
}

/**
 * The weapon proficiencies a character attacks with: their own, and those a Pointman's Lead shares for the session
 * (p42; M107).
 * @param {Actor} actor
 * @returns {string[]}
 */
export function heldProficiencies(actor) {
	return [...new Set([...(actor.system.proficiencies ?? []), ...(actor.system.lentProficiencies ?? [])])];
}

/**
 * How the attacker uses a weapon (Table 4.77, p301): the attribute, and whether they're trained. An NPC's
 * proficiencies are derived (module/rules/npc.js): every one for an NPC that fights (p454).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {boolean} [indirect=false] Fired at a square out of sight (p302).
 */
export function basicsFor(actor, weapon, indirect = false) {
	const proficiencies = heldProficiencies(actor);
	// A shotgun clubbing as a heavy club is trained with Shotgun proficiency (This… is my Boom Stick!, p185; M90).
	if (weapon?.clubbing && proficiencies.includes("shotgun")) proficiencies.push("blunt");
	// An augmented character is always proficient with what they have built in (p448; M138).
	if (weapon?.system?.proficiency && fittedWeapon(actor, weapon)) proficiencies.push(weapon.system.proficiency);
	return attackBasics(weapon?.system.category ?? "unarmed", {
		proficiencies, qualities: weapon?.system.qualityList ?? [],
		subCategory: weapon?.system.subCategory ?? "", indirect, as: weapon?.system.attackAs ?? null
	});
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
export function fireBasics(actor, weapon, qualities = weapon?.system.qualityList ?? []) {
	const sighted = basicsFor(actor, weapon);
	const outOfSight = canFireIndirect(weapon?.system.category ?? "unarmed", qualities) ? basicsFor(actor, weapon, true) : null;
	return { sighted, outOfSight, allowed: sighted.allowed || Boolean(outOfSight?.allowed) };
}

/**
 * An actor's combat profile (module/rules/character.js): its base attack,
 * Size modifier, and the armor and helmet a Called Shot has to get past.
 * @param {Actor|null|undefined} actor
 * @returns {import("../../rules/character.js").CombatProfile}
 */
export const combatOf = (actor) => actor?.system.combat ?? combatProfile();

/**
 * The attack modifiers a weapon takes from the vehicle it's installed in, such as a drone's −4 (p294).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {object[]} For an attack's rule modifiers.
 */
export function installedModifiers(actor, weapon) {
	const host = weapon?.system.installedIn ? actor.items.get(weapon.system.installedIn) : null;
	// Simulator Jockey ignores a drone's penalty (p195).
	return host && !actor.system?.featEffects?.droneControl ? hostModifiers(gearEntryOf(host)) : [];
}

/**
 * A weapon's range increment and how many increments it reaches (p303,
 * p349): the weapon's increment, or 5 ft. × (Str modifier + 1, at least 2)
 * for a thrown melee weapon; special ammunition's scaling and frangible's 2
 * increments less (p322); gunmen's doubled increments (p409). Also the penalty
 * per increment past the first: −3 for mortars and rocket launchers (p300, p317).
 * @param {object|undefined} system The weapon's system data.
 * @param {string} category
 * @param {object} input
 * @param {number} input.thrown    Hands a thrown melee weapon takes; 0 if not thrown.
 * @param {number} input.strMod
 * @param {object} input.effects   The loaded round's effects (ammoProfile).
 * @param {string} [input.load="light"] The thrower's load: a medium or heavier one shortens a thrown weapon's or
 *   hurled weapon's increment, to no less than 5 ft. (Table 4.4, p220; thrownIncrement).
 * @param {number|null} [input.mph] The current MPH of the aircraft a bomb drops from, its increment in feet (p299; M119).
 * @param {boolean} [input.submerged=false] Fired underwater by a submersible weapon, which reaches 5 increments at most
 *   (SUB; F-063).
 * @returns {{increment: number|null, unloaded: number|null, limit: number, step: number, perMph: boolean}} `unloaded` is the
 *   increment before the load shortens it.
 */
export function weaponRange(system, category, { thrown, strMod, effects, load = "light", mph = null, submerged = false }) {
	const range = parseRange(system?.range);
	// The increment as the weapon's upgrades leave it (a heavy or extended barrel, a sawed-off shotgun, p317–320); a
	// bomb's is the aircraft's speed.
	const printed = range.perMph ? bombIncrement(mph) : system?.rangeIncrement ?? range.increment;
	const base = thrown ? SQUARE_FEET * Math.max(2, strMod + 1) : scaledIncrement(printed, effects.rangeScale ?? 1) + (printed ? effects.rangeAdd ?? 0 : 0);
	const scaled = base ? base * activeCampaign().rangeIncrements : base;
	// An overloaded thrower can't throw at all, which the attack refuses before it gets here (throwBlocked).
	const increment = thrown || attackKind(category) === "hurled" ? thrownIncrement(scaled, load) ?? scaled : scaled;
	// A weapon whose own rules cap its reach (the ranged stun gun's 4 increments, p252; M137).
	const most = thrown ? null : system?.attackAs?.maxIncrements ?? null;
	const reach = (most ?? maxIncrements(category, thrown ? null : range.thrown, strMod)) + (thrown ? 0 : effects.rangeIncrements ?? 0);
	const limit = submerged ? Math.min(reach, SUBMERSIBLE.increments) : reach;
	return { increment, unloaded: scaled, limit, step: rangeStep({ category, subCategory: system?.subCategory ?? "" }), perMph: range.perMph };
}

/**
 * The current MPH of the aircraft a weapon drops from (p299; M119): the vehicle the weapon belongs to, or the one its
 * attacker is aboard. Null when there's none.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {number|null}
 */
export function carrierMph(actor, weapon) {
	const carrier = weapon?.parent?.type === "vehicle" ? weapon.parent : vehicleAboard(actor)?.vehicle;
	// In a chase it goes at the chase's speed (Table 6.1; M158).
	const chase = chaseMotion(carrier);
	if (chase) return chase.mph;
	return carrier?.system?.moving === false ? 0 : carrier?.system?.currentMph ?? null;
}

/**
 * The attack bonus a sheet shows for a weapon, and its error and threat ranges: what every attack with it starts from
 * (standingAttack).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {object[]} [rules] The actor's rules, when the sheet has read them already (actorRules).
 * @returns {{label: string, allowed: boolean, trained: boolean, errorThreat: string}}
 */
export function attackLabel(actor, weapon, rules = undefined) {
	const { bonus, allowed, trained, errorThreat } = standingAttack(actor, weapon, rules);
	return { label: signed(bonus), allowed, trained, errorThreat };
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

/**
 * A forte with a weapon category's proficiency: +1 with every attack using it (p30).
 * @param {Actor} actor
 * @param {string} category
 * @returns {number}
 */
export const forteFor = (actor, category) => (actor.system.proficiencyFortes?.has?.(WEAPON_CATEGORIES[category]?.proficiency ?? "") ? 1 : 0);

/**
 * A weapon's error and threat ranges, its loaded round's where the round prints its own (p322–323), and what always
 * widens its error range: all thumbs (p448), a Shoddy Item event, sabotage or a fault (p130, p405), a hot load (p319;
 * M146). Null ranges are the usual 1 and 20. Unarmed has none of them.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {object} profile ammoProfile(actor, weapon).
 * @returns {{errorRange: number|null, threatRange: number|null, errorIncrease: number}}
 */
export function weaponRanges(actor, weapon, profile) {
	const ammo = profile.errorThreat ? parseErrorThreat(profile.errorThreat) : { error: null, threat: null };
	const system = weapon?.system;
	return {
		errorRange: ammo.error ?? system?.errorRange ?? null,
		threatRange: ammo.threat ?? system?.threatRange ?? null,
		errorIncrease: weapon ? (actor.system.allThumbs ? ALL_THUMBS_ERROR : 0) + (system.addedError ?? 0) + (profile.error ?? 0) : 0
	};
}

/**
 * What every attack with a weapon starts from (M209), put together by the roll's own assembleAttack from what holds
 * whatever the target, the map or the dialog's choices: the base, the key attribute, untrained use and Size (Table
 * 4.77, p301), the forte (p30), the loaded round (p322–323), the campaign's every-attack modifiers (p410), and the rules
 * asked about nothing but the weapon (Magic Touch, One Shot, p82; Weapon Focus, p178). The sheets' weapon rows show it.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {object[]} [rules] The actor's rules, when already read (actorRules).
 * @returns {{bonus: number, error: number, threat: number, errorThreat: string, allowed: boolean, trained: boolean}}
 *   `errorThreat` is the weapon's own text when nothing changes its ranges.
 */
export function standingAttack(actor, weapon, rules = actorRules(actor)) {
	const system = weapon?.system;
	const category = system?.category ?? "unarmed";
	const profile = ammoProfile(actor, weapon);
	const qualityList = loadedQualities(weapon, profile);
	const { sighted, allowed } = fireBasics(actor, weapon, qualityList);
	const ranges = weaponRanges(actor, weapon, profile);
	const weaponRules = weaponRuleParts(rules, {
		...weaponDescriptor(system, { name: weapon?.name ?? "", id: weapon?.id ?? null, category, qualityList }),
		readied: true, trained: Boolean(sighted.trained)
	});
	const { baseAttack, sizeModifier } = combatOf(actor);
	const campaign = activeCampaign();
	const assembled = assembleAttack({
		base: baseAttack,
		attributeMod: actor.system.attributes[sighted.attribute]?.mod ?? 0,
		basics: sighted,
		kind: attackKindOf(system ?? { category }),
		qualities: qualityList,
		errorRange: ranges.errorRange,
		threatRange: ranges.threatRange,
		options: {
			npc: actor.type !== "agent",
			size: sizeModifier,
			campaign: campaign.attack,
			forte: forteFor(actor, category),
			ammo: profile.effects.attack ? [{ value: profile.effects.attack }] : [],
			feats: weaponRules.modifiers,
			threatIncrease: campaign.attackThreat + weaponRules.threat,
			errorIncrease: ranges.errorIncrease + weaponRules.error,
			errorToOne: weaponRules.errorToOne
		}
	});
	const unchanged = assembled.error === (ranges.errorRange ?? BASE_ERROR) && assembled.threat === (ranges.threatRange ?? BASE_THREAT);
	const written = formatRanges(assembled);
	return {
		bonus: assembled.bonus,
		error: assembled.error,
		threat: assembled.threat,
		errorThreat: unchanged ? profile.errorThreat || system?.errorThreat || "" : `${written.error}/${written.threat}`,
		allowed,
		trained: Boolean(sighted.trained)
	};
}
