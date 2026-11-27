/**
 * Sealed armor (p286): a sealed suit cuts its wearer off from the world
 * outside. While it holds, the damage types its resistances mark "all" can't
 * touch them, contagions included. A physical attack that costs vitality or
 * wounds breaches it: it bleeds air each round, and its protection weakens
 * until a Resolve check seals it again. Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { resistanceTo } from "./hits.js";

/** The die of air a breached suit loses at the start of each round, in minutes (p286). */
export const AIR_LOSS = "1d8";

/**
 * The damage types a physical attack deals: a weapon's, a fist's, a blast's or
 * a collision's, rather than the air, heat, cold or a contagion working on
 * the wearer (p286).
 */
export const PHYSICAL_TYPES = Object.freeze(["lethal", "subdual", "sneakAttack", "explosive", "collision", "falling", "acid", "laser"]);

/**
 * Contagion deliveries a sealed suit can't keep out: one swallowed, and one
 * on a weapon that broke the skin, which has breached the suit anyway (p337).
 */
export const UNSEALED_DELIVERIES = Object.freeze(["ingestion", "injury"]);

/**
 * The minutes of air an item carries: its `airSupply` effect (sealed suits,
 * SCUBA tanks).
 * @param {object[]} rules The item's rules.
 * @returns {number|null}
 */
export function airSupplyOf(rules) {
	const values = (rules ?? []).filter((rule) => rule.kind === "effect" && rule.key === "airSupply").map((rule) => Number(rule.value) || 0);
	return values.length ? Math.max(...values) : null;
}

/**
 * Whether an item's air is an emergency supply, drawn only when the wearer turns to it (a military flight suit's
 * 15-minute oxygen bottle, p287; M148): its `airSupply` effect says `onDemand`. A sealed suit's or SCUBA tank's air is
 * breathed while it's worn.
 * @param {object[]} rules The item's rules.
 * @returns {boolean}
 */
export const airOnDemand = (rules) => (rules ?? []).some((rule) => rule.kind === "effect" && rule.key === "airSupply" && rule.onDemand === true);

/**
 * A suit as its sealing leaves it (p286). Breached, its DR is halved (rounded
 * down) and its "all" resistances are gone. The book also negates its DR
 * against bang, contagion, electric and vacuum damage; none of those meet a
 * character's armor DR anyway (module/rules/damage.js DAMAGE_KINDS).
 * @param {object} suit
 * @param {object[]} suit.rules
 * @param {number} [suit.breach=0] The damage that breached it; 0 while sealed.
 * @param {number} [suit.airUsed=0] Minutes of air used or lost.
 * @param {{melee: number, ranged: number}} [suit.dr]
 * @param {{type: string, value: number|"all"}[]} [suit.resistanceList]
 * @returns {{sealed: boolean, breached: boolean, air: number|null, airLeft: number|null, dr: {melee: number, ranged: number}, resistanceList: object[]}}
 */
export function sealedSuit({ rules, breach = 0, airUsed = 0, dr = { melee: 0, ranged: 0 }, resistanceList = [] }) {
	const sealed = (rules ?? []).some((rule) => rule.id === "sealed");
	const air = airSupplyOf(rules);
	const onDemand = airOnDemand(rules);
	const airLeft = air == null ? null : Math.max(0, air - Math.max(0, airUsed));
	const breached = sealed && breach > 0;
	if (!breached) return { sealed, breached, air, airLeft, onDemand, dr, resistanceList };
	return {
		sealed, breached, air, airLeft, onDemand,
		dr: { melee: Math.floor((dr.melee ?? 0) / 2), ranged: Math.floor((dr.ranged ?? 0) / 2) },
		resistanceList: resistanceList.filter((entry) => entry.value !== "all")
	};
}

/**
 * Whether a hit breaches a sealed suit (p286): it cost the wearer vitality or
 * wounds, and came from a physical attack. The damage it did is the DC to
 * re-seal the suit.
 * @param {object} hit
 * @param {number} hit.lost Vitality and wound points lost.
 * @param {string[]} hit.types The hit's damage types.
 * @param {boolean} [hit.attack=true] It came from an attack rather than the wearer's surroundings.
 * @returns {number} The breach's damage, or 0.
 */
export function breachDamage({ lost, types, attack = true }) {
	if (!attack || !(lost > 0)) return 0;
	return (types ?? []).some((type) => PHYSICAL_TYPES.includes(type)) ? lost : 0;
}

/**
 * A breach after another: the suit must be sealed against the worst of them.
 * @param {number} current
 * @param {number} damage
 * @returns {number}
 */
export const worseBreach = (current, damage) => Math.max(current ?? 0, damage ?? 0);

/**
 * Whether a sealed suit keeps a contagion out (p286, p337): it holds, it marks
 * contagion "all", and the contagion isn't swallowed or carried in by a wound.
 * @param {Record<string, number|"all">} resistances The wearer's resistances by code or type, sealed suits' "all" only while they hold.
 * @param {string} [delivery] How the contagion arrives: "inhalation", "contact", "ingestion", "injury" or "".
 * @returns {boolean}
 */
export const keepsOut = (resistances, delivery = "") => resistanceTo(resistances, "contagion") === "all" && !UNSEALED_DELIVERIES.includes(delivery);
