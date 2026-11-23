/**
 * Security and Tradecraft picks the system plays (p285–290): an agent's own security device, which catches NPCs; the
 * security drone; poisons given by the dose, with antidotes for that poison alone; and the Complex Task that unmasks a
 * cover identity. Pure functions with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { CONTAGIONS, contagion, isDisease } from "./contagions.js";
import { SECURITY_DEVICES } from "./security.js";
import { SAMPLE_PREFIX } from "./sick-bay.js";

/** The picks this file plays, and bugs, which Bug Basics changes (module/rules/requested-gear.js). */
export const COVERT_KINDS = Object.freeze(["securityDevice", "drone", "poison", "coverIdentity", "bug", "diseaseSample"]);

/**
 * A pick of this file by its name, as the packs print it (module/rules/gear-kinds.js).
 * @param {string} name
 * @returns {string|null} One of COVERT_KINDS.
 */
export function covertKind(name) {
	const value = String(name ?? "").trim().toLowerCase();
	if (value.startsWith("security device")) return "securityDevice";
	if (value.startsWith("drone, security") || value === "security drone") return "drone";
	if (/^(basic|improved|advanced) poison\b/.test(value)) return "poison";
	if (value.startsWith("cover identity")) return "coverIdentity";
	// "Bug, audio (×4)", not a bug sweeper: what Bug Basics doubles and lengthens (p210, M71).
	if (/^bugs?\s*,/.test(value)) return "bug";
	// "Disease sample, influenza": Disease Basics' Possession (p210, M95; module/actions/sick-bay.js).
	if (value.startsWith(SAMPLE_PREFIX.toLowerCase())) return "diseaseSample";
	return null;
}

/* -------------------------------------------- */
/*  Security Device                              */
/* -------------------------------------------- */

/**
 * The highest XP reward multiplier a Security Device pick's device may have (p285): half the team's Threat Level,
 * rounded up.
 * @param {number} threatLevel
 * @returns {number}
 */
export const agentDeviceLimit = (threatLevel) => Math.ceil(Math.max(1, Math.trunc(threatLevel) || 1) / 2);

/**
 * The devices a Security Device pick may be (p285): any on Table 7.9 within agentDeviceLimit. The pick's Power
 * Rating is the device's.
 * @param {number} threatLevel
 * @returns {{group: string, key: string, xp: number}[]}
 */
export function agentDevices(threatLevel) {
	const most = agentDeviceLimit(threatLevel);
	return Object.entries(SECURITY_DEVICES).flatMap(([group, devices]) => Object.entries(devices)
		.filter(([, device]) => device.xp <= most).map(([key, device]) => ({ group, key, xp: device.xp })));
}

/**
 * Whether a device placed by a side trips for a character (p285, p439): the GC's devices catch the agents, and an
 * agent's catch everyone else.
 * @param {"gc"|"agents"} owner Whose device it is.
 * @param {boolean} playerCharacter The character is one of the players'.
 * @returns {boolean}
 */
export const deviceCatches = (owner, playerCharacter) => (owner === "agents" ? !playerCharacter : playerCharacter);

/* -------------------------------------------- */
/*  Security drone                               */
/* -------------------------------------------- */

/** A Drone pick gives the use of 1 Tier III security drone, a standard NPC (p285). */
export const SECURITY_DRONE = Object.freeze({ npc: "Security Drone", tier: 3 });

/* -------------------------------------------- */
/*  Poison                                       */
/* -------------------------------------------- */

/** A Poison pick gives 3 doses and 3 antidote shots good for that poison alone (p290). */
export const POISON_PICK = Object.freeze({ doses: 3, antidotes: 3 });

/** The item flag holding what's left of a Poison pick ({doses, antidotes}). */
export const POISON_FLAG = "poisonStock";

/**
 * The Table 4.70 row a Poison pick's name gives (p289–290): "Basic poison, knockout" is basic knockout poison.
 * @param {string} name
 * @returns {string|null} A contagion id, never a disease.
 */
export function poisonOf(name) {
	const value = String(name ?? "").toLowerCase().replace(/[^a-z ]/g, " ");
	const group = /advanced/.test(value) ? "advanced" : /improved/.test(value) ? "improved" : "basic";
	// The row's words, less "poison" and "agent": "truth serum", "blister".
	const words = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase().split(" ").filter((word) => word && word !== "poison" && word !== "agent");
	return Object.keys(CONTAGIONS).find((id) => {
		const [rowGroup, key] = id.split(".");
		return rowGroup === group && words(key).every((word) => value.includes(word));
	}) ?? null;
}

/**
 * The poison a pick holds (p290, p156): the contagion its item names, an invented poison's, before the one its name gives.
 * @param {string} name
 * @param {string|null|undefined} flagged The item's `contagion` flag.
 * @returns {string|null} A contagion id, never a disease.
 */
export function pickPoison(name, flagged) {
	if (flagged && contagion(flagged) && !isDisease(flagged)) return flagged;
	return poisonOf(name);
}

/**
 * What's left of a Poison pick (p290).
 * @param {{doses?: number, antidotes?: number}|null} stored
 * @returns {{doses: number, antidotes: number}}
 */
export function poisonStock(stored) {
	const count = (value, initial) => (Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : initial);
	return { doses: count(stored?.doses, POISON_PICK.doses), antidotes: count(stored?.antidotes, POISON_PICK.antidotes) };
}

/**
 * A dart gun's poison (the Distinject and the Dan-Inject, p257, p265; M145): it comes with 12 doses of any Caliber I
 * poison, and its 1 upgrade may make that a Caliber II one. The doses come with no antidotes.
 */
export const DART_POISON = Object.freeze({ doses: 12, antidotes: 0, caliber: 1, upgradedCaliber: 2, upgradeCost: 1 });

/** The weapon flag a dart gun's chosen poison leaves: {caliber}, the Caliber its doses were chosen at. */
export const DART_POISON_FLAG = "dartPoison";

/** The `includes` line that names a dart gun's poison (scripts/parse/gear.js writes it from the footnote). */
export const DART_POISON_TEXT = /^12 doses of any Caliber I poison$/i;

/**
 * The Poison picks a dart gun's doses may be (p257, p265; M145): those of Caliber I, and, for its upgrade, Caliber II.
 * @param {{uuid: string, name: string, caliber: number}[]} entries Gear entries.
 * @returns {{uuid: string, name: string, caliber: number, upgrade: boolean}[]} Caliber I first, then by name.
 */
export function dartPoisonOptions(entries) {
	return (entries ?? [])
		.filter((entry) => poisonOf(entry.name) && [DART_POISON.caliber, DART_POISON.upgradedCaliber].includes(Number(entry.caliber)))
		.map((entry) => ({ uuid: entry.uuid, name: entry.name, caliber: Number(entry.caliber), upgrade: Number(entry.caliber) > DART_POISON.caliber }))
		.sort((a, b) => a.caliber - b.caliber || a.name.localeCompare(b.name));
}

/**
 * What a dart gun's chosen poison costs of the gun's upgrades (p257, p265; M145): its 1 upgrade for a Caliber II poison.
 * @param {number} caliber The chosen poison's Caliber, 0 when none is chosen.
 * @returns {number}
 */
export const dartPoisonUpgrades = (caliber) => (Number(caliber) > DART_POISON.caliber ? DART_POISON.upgradeCost : 0);

/**
 * Whether an antidote from a pick works on a running contagion (p290): only on the pick's own poison.
 * @param {string} pickPoison The pick's contagion id.
 * @param {string} running The running contagion's id.
 * @returns {boolean}
 */
export const antidoteWorks = (pickPoison, running) => Boolean(pickPoison) && pickPoison === running;

/* -------------------------------------------- */
/*  Cover identity                               */
/* -------------------------------------------- */

/**
 * The Complex Investigation/Research Task that shows a cover identity to be a fraud (p288): as many Challenges as its
 * Power Rating, at DC 10 + 5 × its Power Rating. A dossier on its owner held by the one looking lowers the identity's
 * Power Rating by the dossier's for everything to do with it (p288). The book's paragraph on blown identities gives
 * the DC as 5 × the Power Rating; the identity's own description, with its "10 +", is followed here.
 * @param {number} power The identity's Power Rating.
 * @param {number} [dossier=0] The dossier's Power Rating.
 * @returns {{power: number, challenges: number, dc: number}}
 */
export function unmaskTask(power, dossier = 0) {
	const rating = Math.max(0, (Math.trunc(power) || 0) - Math.max(0, Math.trunc(dossier) || 0));
	return { power: rating, challenges: Math.max(1, rating), dc: 10 + 5 * rating };
}
