/**
 * M101: sizing people up. What the options that read another character tell, worked out from numbers the Foundry
 * side gathers (module/actions/sizing-up.js). Pure functions, no Foundry globals.
 * - Mark (p205): 3 skills named, and the character's total bonus with each.
 * - Gunslinger's Eye (p184): a character's ranged attack bonus, Initiative bonus and Ranged Combat feats, which they may
 *   keep hidden at 1 action die each. It works on each character once a mission.
 * - Digital Fingerprints (Hacker's Mad Skillz, p39): a Knowledge check at DC 10 + the other user's total Computers bonus.
 * - Current Dossier (Snoop's Spookshow, p49): a dossier on a special character lists their current mission gear.
 */

/** How many skills Mark names (p205). */
export const MARK_SKILLS = 3;

/** What Gunslinger's Eye tells, in the order the card lists it (p184). */
export const SHOOTER_DETAILS = Object.freeze(["ranged", "initiative", "rangedFeats"]);

/** The action dice a target spends to keep one of Gunslinger's Eye's details hidden (p184). */
export const HIDE_DIE_COST = 1;

/** Digital Fingerprints' DC before the user's Computers bonus (p39). */
export const FINGERPRINTS_DC = 10;

/**
 * Mark's skills: as many different skills as it names, and only skills that exist.
 * @param {string[]} picked The skill keys picked, blanks left out.
 * @param {string[]} known  Every skill key.
 * @returns {{skills: string[], problem: ""|"count"|"same"|"unknown"}}
 */
export function markSkills(picked, known) {
	const skills = (picked ?? []).map((key) => String(key ?? "").trim()).filter(Boolean);
	if (skills.some((key) => !known.includes(key))) return { skills, problem: "unknown" };
	if (new Set(skills).size !== skills.length) return { skills, problem: "same" };
	if (skills.length !== MARK_SKILLS) return { skills, problem: "count" };
	return { skills, problem: "" };
}

/**
 * A skill's total bonus as Mark tells it: one number, or one for each attribute when they differ (Acrobatics with Str
 * or Dex).
 * @param {{attribute: string, bonus: number}[]} byAttribute The bonus with each of the skill's attributes.
 * @returns {{bonus: number, attribute?: string}[]} One entry when every attribute gives the same; else each, best first.
 */
export function skillReading(byAttribute) {
	const entries = (byAttribute ?? []).filter((entry) => Number.isFinite(entry?.bonus));
	if (!entries.length) return [];
	if (entries.every((entry) => entry.bonus === entries[0].bonus)) return [{ bonus: entries[0].bonus }];
	return [...entries].sort((a, b) => b.bonus - a.bonus).map(({ attribute, bonus }) => ({ attribute, bonus }));
}

/**
 * The characters a Gunslinger's Eye has sized up this mission, from what the holder keeps: entries of earlier missions
 * are dropped (p184).
 * @param {{uuid: string, mission: string}[]|undefined} kept
 * @param {string} mission The mission now.
 * @returns {{uuid: string, mission: string}[]}
 */
export const sizedUpThisMission = (kept, mission) => (Array.isArray(kept) ? kept : []).filter((entry) => entry?.uuid && String(entry.mission) === String(mission));

/**
 * Whether Gunslinger's Eye may size up a character this mission (p184): not twice the same one.
 * @param {{uuid: string, mission: string}[]|undefined} kept
 * @param {string} mission
 * @param {string} uuid The character's.
 * @returns {boolean}
 */
export const maySizeUp = (kept, mission, uuid) => !sizedUpThisMission(kept, mission).some((entry) => entry.uuid === uuid);

/**
 * What the holder keeps once they've sized someone up: this mission's entries, and the new one.
 * @param {{uuid: string, mission: string}[]|undefined} kept
 * @param {string} mission
 * @param {string} uuid
 * @returns {{uuid: string, mission: string}[]}
 */
export const withSizedUp = (kept, mission, uuid) => [...sizedUpThisMission(kept, mission).filter((entry) => entry.uuid !== uuid), { uuid, mission: String(mission) }];

/**
 * Which of Gunslinger's Eye's details a target may keep hidden with the dice they have: 1 die each, in the order they
 * were picked (p184).
 * @param {string[]} wanted The details the target picked.
 * @param {number} dice The action dice they may spend.
 * @returns {string[]}
 */
export function hideable(wanted, dice) {
	const picked = SHOOTER_DETAILS.filter((key) => (wanted ?? []).includes(key));
	return picked.slice(0, Math.max(0, Math.floor((Number(dice) || 0) / HIDE_DIE_COST)));
}

/**
 * What Gunslinger's Eye tells of a character, less what they kept hidden (p184).
 * @param {{ranged: number, initiative: number, rangedFeats: number}} numbers
 * @param {string[]} [hidden]
 * @returns {{key: string, value: number|null}[]} Each detail in order; a hidden one's value is null.
 */
export function shooterReading(numbers, hidden = []) {
	return SHOOTER_DETAILS.map((key) => ({ key, value: hidden.includes(key) ? null : Math.trunc(Number(numbers?.[key]) || 0) }));
}

/**
 * Digital Fingerprints' DC: 10 + the other user's total Computers bonus (p39).
 * @param {number} computers Their total Computers bonus.
 * @returns {number}
 */
export const fingerprintsDc = (computers) => FINGERPRINTS_DC + Math.trunc(Number(computers) || 0);

/**
 * Whether a character is special as Current Dossier reads it (p49, p443): an agent, or a special NPC, one the GC
 * promoted for the mission included, and an agent's animal partner (p203). A standard NPC or an animal isn't, unless
 * promoted.
 * @param {{type: string, category?: string, promoted?: boolean, partner?: boolean}} character
 * @returns {boolean}
 */
export function specialCharacter({ type, category = "", promoted = false, partner = false }) {
	if (type === "agent") return true;
	if (type !== "npc") return false;
	return category === "special" || Boolean(promoted) || (category === "animal" && Boolean(partner));
}

/**
 * Whether an actor is special as Current Dossier reads it (p49, p443): specialCharacter, read off its system data.
 * @param {{type: string, system?: object}} actor
 * @returns {boolean}
 */
export const isSpecialCharacter = ({ type, system }) => specialCharacter({
	type, category: system?.category, promoted: system?.promoted, partner: system?.isPartner
});

/**
 * The gear a dossier lists for Current Dossier (p49): an agent's mission gear by its pick source (their Possessions
 * aren't mission gear), and everything an NPC carries, since an NPC's gear is all for the mission (p443). Each name
 * once, with how many.
 * @param {{name: string, source?: string, quantity?: number}[]} items The character's gear items.
 * @param {object} options
 * @param {boolean} options.agent Whether the character is an agent.
 * @param {string[]} options.missionSources The pick sources that are mission gear (module/rules/gear.js).
 * @returns {{name: string, count: number}[]} By name.
 */
export function dossierGear(items, { agent, missionSources }) {
	const counts = new Map();
	for (const item of items ?? []) {
		if (!item?.name) continue;
		if (agent && !missionSources.includes(item.source ?? "")) continue;
		counts.set(item.name, (counts.get(item.name) ?? 0) + Math.max(1, Math.trunc(Number(item.quantity) || 1)));
	}
	return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}

/* -------------------------------------------- */
/*  M109: Final Deduction and Global Search (p48) */
/* -------------------------------------------- */

/** The flag on a Sleuth keeping Final Deduction's study this session: {session, target, round} (p48). */
export const DEDUCTION_FLAG = "deduction";

/** Global Search's hours per level of the target, and from Level 20 (p48). */
export const SEARCH_HOURS = Object.freeze({ base: 8, master: 4, masterLevel: 20 });

/**
 * What a round of Final Deduction's study reveals (p48): round 1 the attribute scores, 2 the Specialty, 3 the Talent
 * and 1 Subplot, 4 the highest class; each round after that the next class until all are known, then 1 skill by ranks
 * from most to fewest until all are known, then the rest (the remaining Subplots and proficiencies), in the GC's order.
 * @param {number} round The round of study just finished, from 1.
 * @param {{classes: number, skills: number}} known How many classes and skills (with ranks) the target has.
 * @returns {{kind: "attributes"|"specialty"|"talent"|"class"|"skill"|"rest", index?: number}}
 */
export function deductionTier(round, { classes = 0, skills = 0 } = {}) {
	const at = Math.max(1, Math.trunc(Number(round)) || 1);
	if (at === 1) return { kind: "attributes" };
	if (at === 2) return { kind: "specialty" };
	if (at === 3) return { kind: "talent" };
	const classCount = Math.max(0, Math.trunc(classes) || 0);
	const skillCount = Math.max(0, Math.trunc(skills) || 0);
	const after = at - 4;
	// A target with no classes (an NPC) has nothing to tell in round 4 but that, then goes on to its skills.
	const classRounds = Math.max(1, classCount);
	if (after < classRounds) return { kind: "class", index: after };
	if (after - classRounds < skillCount) return { kind: "skill", index: after - classRounds };
	return { kind: "rest" };
}

/**
 * Final Deduction's study this session, from what the Sleuth keeps: a study of another session starts over (p48).
 * @param {{session: string, target: string, round: number}|null|undefined} kept
 * @param {string} session
 * @returns {{session: string, target: string, round: number}|null}
 */
export const deductionThisSession = (kept, session) => (kept?.target && String(kept.session) === String(session) ? kept : null);

/**
 * How long Global Search takes, in hours (p48): the target's level × 8, or × 4 from Level 20.
 * @param {number} targetLevel The target's career level or Threat Level.
 * @param {number} classLevel The Sleuth's.
 * @returns {number}
 */
export function globalSearchHours(targetLevel, classLevel) {
	const per = (Number(classLevel) || 0) >= SEARCH_HOURS.masterLevel ? SEARCH_HOURS.master : SEARCH_HOURS.base;
	return Math.max(1, Math.trunc(Number(targetLevel)) || 1) * per;
}
