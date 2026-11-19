/**
 * Resource picks (p283–284, p288, p290): Skill and Feat Training, Table 4.67's
 * Bag Full of Guns, Table 4.68's Guided/Indirect Strikes and Table 4.69's
 * Pardons. Pure functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 */

/** Skill training (p284): its ranks go into up to 3 skills, none past 4 ranks; one at a time. */
export const SKILL_TRAINING = Object.freeze({ skills: 3, cap: 4 });

/** The resource picks the system does something with (p283–284, p288, p290). */
export const RESOURCE_KINDS = Object.freeze(["skillTraining", "featTraining", "bagOfGuns", "strike", "pardon", "immunity"]);

/**
 * The resource picks by name, as the packs print it: the fallback for an item
 * whose kind isn't entered (module/rules/gear-kinds.js).
 * @param {string} name
 * @returns {"skillTraining"|"featTraining"|"bagOfGuns"|"strike"|"pardon"|"immunity"|null}
 */
export function resourceKind(name) {
	const value = String(name ?? "").trim().toLowerCase();
	if (value.startsWith("skill training")) return "skillTraining";
	if (value.startsWith("feat training")) return "featTraining";
	if (value.startsWith("bag full of guns")) return "bagOfGuns";
	if (value.startsWith("guided/indirect strike")) return "strike";
	if (value.startsWith("legal help, pardon")) return "pardon";
	if (value.startsWith("legal help, immunity")) return "immunity";
	return null;
}

/** The resource picks that may only be gained during the Intel Phase: Feat Training (p283) and Skill Training (p284). */
export const INTEL_ONLY_RESOURCES = Object.freeze(["skillTraining", "featTraining"]);

/**
 * Whether a resource pick of this kind may be gained now: skill and feat training only in the Intel Phase (p283–284),
 * unless the pick says it may come at any time (Sources II, p47; module/rules/back-channels.js).
 * @param {string|null} kind A resource kind (resourceKind's), or null for none.
 * @param {{intelPhase: boolean, anyTime?: boolean}} when
 * @returns {boolean}
 */
export function pickAllowedNow(kind, { intelPhase, anyTime = false }) {
	return !INTEL_ONLY_RESOURCES.includes(kind) || Boolean(intelPhase) || Boolean(anyTime);
}

/**
 * The ranks Skill training adds (p284): its Power Rating's worth, split among
 * up to 3 skills as the owner chooses, each only as far as 4 ranks.
 * @param {object} input
 * @param {Record<string, number>} input.allocation Ranks the owner put in each skill.
 * @param {number} input.power The resource's Power Rating.
 * @param {Record<string, number>} input.held The character's own ranks by skill.
 * @returns {{ranks: Record<string, number>, spent: number, warnings: string[]}} `warnings` are keys under spycraft.training.
 */
export function trainingRanks({ allocation, power, held }) {
	const ranks = {};
	const warnings = [];
	let spent = 0;
	const chosen = Object.entries(allocation ?? {}).filter(([, value]) => value > 0);
	if (chosen.length > SKILL_TRAINING.skills) warnings.push("tooManySkills");
	for (const [skill, wanted] of chosen.slice(0, SKILL_TRAINING.skills)) {
		const room = Math.max(0, SKILL_TRAINING.cap - (held?.[skill] ?? 0));
		const added = Math.min(wanted, room, Math.max(0, power - spent));
		if (added < wanted) warnings.push(room < wanted ? "pastCap" : "overPower");
		if (added) ranks[skill] = added;
		spent += added;
	}
	return { ranks, spent, warnings: [...new Set(warnings)] };
}

/** Feat training (p283–284): the temporary feats each Caliber's resource offers. "basicSkill" is any Basic Skill feat. */
export const FEAT_TRAINING = Object.freeze({
	1: ["Baby It", "Bandage", "Clean and Polished", "Defensive Driving", "Depth of Study", "Escape and Evasion Training", "Hold Out"],
	2: ["Armor Basics", "Bullseye", "Concealed Carry", "Dash", "Firefighter Training", "Mingling Basics", "Superior Cover", "Tracking Basics", "Weapon Focus"],
	3: ["Boxing Basics", "Fire-Team Basics", "Horde Basics", "Rolling Basics", "Traceless"],
	4: ["basicSkill", "Always Get Your Man", "Battle Hardened", "Dirty Fighting Basics", "Dueling Basics", "Submission Basics"],
	5: ["Autofire Basics", "Berserker Basics", "Explosive Basics", "Improvised Weapon Basics", "Night Training", "Zeroed"]
});

/**
 * Whether a feat may come from Feat training of a Caliber (p283–284).
 * @param {{name: string, tree?: string}} feat
 * @param {number} caliber
 * @returns {boolean}
 */
export function trainableFeat({ name, tree }, caliber) {
	const list = FEAT_TRAINING[caliber] ?? [];
	const key = String(name ?? "").toLowerCase();
	return list.some((entry) => (entry === "basicSkill" ? tree === "basicSkill" : entry.toLowerCase() === key));
}

/** Table 4.67 (p283): the roll by the resource's Caliber. */
export const BAG_ROLLS = Object.freeze({ 1: "2d4+8", 2: "2d6+6", 3: "2d8+4", 4: "2d10+2", 5: "2d12" });

/**
 * Table 4.67 (p283): the weapon each roll gives, by the name its pick entry
 * has. `anyCaliber` marks the GC's choice of caliber (*).
 */
export const BAG_OF_GUNS = Object.freeze({
	2: { name: "Barrett M82A1" },
	3: { name: "Ruger Super Redhawk", note: ".44 Magnum" },
	4: { name: "Taurus Model 608" },
	5: { name: "H&K Mk. 23" },
	6: { name: "Benelli M1 Tactical", anyCaliber: true },
	7: { name: "H&K P7", note: "9mm P" },
	8: { name: "Colt Detective Special", anyCaliber: true },
	9: { name: "Walther PPK", note: ".380 ACP" },
	10: { name: "Saiga 12K", note: "20 gauge" },
	11: { name: "MAC M11", anyCaliber: true },
	12: { name: "Beretta 92", note: "9mm P" },
	13: { name: "Glock 17", note: "9mm P" },
	14: { name: "Walther PP", note: ".380 ACP" },
	15: { name: "Colt M1911A1", anyCaliber: true },
	16: { name: "MAC M10", note: "9mm P" },
	17: { name: "H&K MP5K", anyCaliber: true },
	18: { name: "Colt M16A3", anyCaliber: true },
	19: { name: "IMI Uzi", anyCaliber: true },
	20: { name: "SiG-Sauer P239", note: ".40 S&W" },
	21: { name: "Smith & Wesson Model 500" },
	22: { name: "Enfield L85A2" },
	23: { name: "Steyr AUG Para" },
	24: { name: "Thompson M1928", anyCaliber: true }
});

/** Each weapon from the bag is worn or unstable: +1 error range (p283). */
export const BAG_ERROR = 1;

/**
 * The bag's weapon for a roll (Table 4.67, p283).
 * @param {number} roll
 * @returns {{name: string, note?: string, anyCaliber?: boolean}|null}
 */
export const bagWeapon = (roll) => BAG_OF_GUNS[Math.max(2, Math.min(24, Math.trunc(roll)))] ?? null;

/** Table 4.68 (p284): the vehicle weapons a strike may use at each Power Rating, by their pick entries' names. */
export const GUIDED_STRIKES = Object.freeze({
	1: ["Euromissile Milan missile", "Light HE torpedo", "Light HE IR-guided anti-air missile", "Light HE laser-guided anti-surface missile", "RSA SA-7 or Raytheon FIM-92 missile"],
	2: ["122mm illumination or smoke rocket", "GPS-guided 250-lb. vehicle bomb", "Medium HE IR-guided anti-air missile", "Medium HEAT wire-guided anti-surface missile", "Raytheon Javelin missile"],
	3: [
		"122mm chemical, HE, or WP rocket", "220mm cluster or smoke rocket", "Medium HE torpedo", "GPS- or laser-guided 500-lb. vehicle bomb",
		"Light HE radar-guided anti-surface missile", "Light HEAT laser-guided anti-surface missile", "Medium HE radar-guided anti-air missile",
		"Medium HEAT IR-guided anti-surface missile", "Medium HEAT television-guided anti-surface missile", "Heavy HE television-guided anti-surface missile"
	],
	4: [
		"200mm chemical, HE, or WP rocket", "300mm cluster or smoke rocket", "GPS- or laser-guided 1,000-lb. vehicle bomb",
		"Medium HE radar-guided anti-surface missile", "Medium HEAT laser-guided anti-surface missile", "Heavy HE GPS-guided anti-surface missile",
		"Heavy HE radar-guided anti-surface missile"
	],
	5: [
		"2,000-lb. vehicle bomb", "300mm chemical, HE, or WP rocket", "GPS-, laser-, or television-guided heavy HE radar-guided anti-air missile",
		"Heavy HE torpedo", "Super-heavy HE radar-guided anti-surface missile", "HE cruise missile"
	]
});

/**
 * The strike's Power Rating. Table 4.7's row prints none, and the pick runs
 * from Caliber II to V, so its Caliber is read as its Power Rating.
 * @param {number} caliber
 * @returns {number}
 */
export const strikePower = (caliber) => Math.max(1, Math.min(5, caliber || 1));

/**
 * The weapons a strike may use (Table 4.68, p284): those at its Power Rating
 * and below. An immediate strike is limited to weapons a Caliber lower.
 * @param {number} power
 * @param {object} [options]
 * @param {boolean} [options.immediate=false]
 * @returns {{power: number, name: string}[]}
 */
export function strikeWeapons(power, { immediate = false } = {}) {
	const most = Math.max(0, power - (immediate ? 1 : 0));
	return Object.entries(GUIDED_STRIKES).filter(([rating]) => Number(rating) <= most)
		.flatMap(([rating, names]) => names.map((name) => ({ power: Number(rating), name })));
}

/** A planned strike lands 1–24 hours later and hits (p284). */
export const STRIKE_HOURS = Object.freeze({ least: 1, most: 24 });

/**
 * An immediate strike (p284): it lands 3d10 minutes later and may miss, attacking
 * at 3 × the resource's Caliber with −8 for range.
 * @param {number} caliber
 * @returns {{minutes: string, attack: number}}
 */
export const immediateStrike = (caliber) => ({ minutes: "3d10", attack: 3 * Math.max(0, caliber) - 8 });

/** Table 4.69 (p288): the worst crime a pardon of each Power Rating covers. */
export const PARDONS = Object.freeze({
	1: "minorInfraction", 2: "infraction", 3: "misdemeanor", 4: "misdemeanors", 5: "minorFelony",
	6: "felony", 7: "felonies", 8: "murder", 9: "murders", 10: "treason"
});

/**
 * The crimes a pardon or immunity of a Power Rating covers (Table 4.69, p288, p290).
 * @param {number} power
 * @returns {string[]} PARDONS keys, least first.
 */
export const pardonCovers = (power) => Object.entries(PARDONS).filter(([rating]) => Number(rating) <= power).map(([, crime]) => crime);

/**
 * How long a pardon takes to free the team members in custody (p290): 1d8 hours
 * plus the pick's Caliber, or its Reputation cost, divided by 5 (rounded down, at
 * least 1).
 * @param {number} cost The pick's Caliber, or Reputation cost when it was bought with Reputation.
 * @returns {string} A roll formula, in hours.
 */
export const pardonRelease = (cost) => `1d8 + ${Math.max(1, Math.floor(Math.max(0, cost) / 5))}`;
