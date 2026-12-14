/**
 * Talking across lines (M48): Mediation between two sides (p147), Innuendo's
 * shared secret message (p160–161), Communication between regions
 * (p125–126), what a Sports showing does to the onlookers (p119), and the
 * optional Linguistics check (p126). Pure functions with no Foundry globals;
 * module/actions/talk.js and module/chat/group-card.js play them. Page
 * numbers are PDF pages (printed page + 2).
 */

import { succeeded } from "./check-card.js";
import { DC_TABLES } from "./dc-tables.js";
import { crowdRow } from "./social.js";

/**
 * A DC table group's rows (module/rules/dc-tables.js), which hold the Talk tables' numbers.
 * @param {string} table
 * @param {string} group
 * @returns {object[]}
 */
const tableRows = (table, group) => DC_TABLES[table].groups.find((entry) => entry.key === group).rows;

/* -------------------------------------------- */
/*  Regions and languages (p125–126)              */
/* -------------------------------------------- */

/** The Cultures regions, as Table 2.27 keys its rows (p125). */
export const REGIONS = Object.freeze(tableRows("communication", "region").map((row) => row.key));

/**
 * The region a Cultures focus names: "Northern America" is northernAmerica.
 * @param {string} focus
 * @returns {string} "" when it names no region.
 */
export function regionKey(focus) {
	const typed = String(focus ?? "").trim();
	if (REGIONS.includes(typed)) return typed;
	const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return "";
	const key = words[0] + words.slice(1).map((word) => word[0].toUpperCase() + word.slice(1)).join("");
	return REGIONS.includes(key) ? key : "";
}

/**
 * An agent's home region (p100, p125; M126): the one chosen, or else the region of their first Cultures focus, the
 * Level 1 focus that must be their homeland. "" when neither names a region.
 * @param {string} homeRegion
 * @param {Iterable<string>} [focuses] Their Cultures focuses.
 * @returns {string}
 */
export function homeRegionOf(homeRegion, focuses = []) {
	if (REGIONS.includes(homeRegion)) return homeRegion;
	return [...(focuses ?? [])].map(regionKey).find(Boolean) ?? "";
}

/**
 * The homeland warning (p100; M126): a home region chosen that the agent holds no Cultures focus for. The homeland
 * focus is one of the focuses Career Level 1 gives, so a Level 0 agent (p29) owes none yet (F-010).
 * @param {string} homeRegion
 * @param {Iterable<string>} [focuses]
 * @param {number} [careerLevel] The agent's Career Level; below 1 nothing is owed.
 * @returns {{key: string, data: object}|null}
 */
export function homelandWarning(homeRegion, focuses = [], careerLevel = 1) {
	if (!REGIONS.includes(homeRegion) || !(Number(careerLevel) >= 1)) return null;
	const held = new Set([...(focuses ?? [])].map(regionKey).filter(Boolean));
	return held.has(homeRegion) ? null : { key: "spycraft.warnings.homeland", data: { region: homeRegion } };
}

/**
 * A focus or language as compared: its region's key, or the words lowercased.
 * @param {string} entry
 * @returns {string}
 */
const spoken = (entry) => regionKey(entry) || String(entry ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Whether two lists share an entry, as spoken() reads them.
 * @param {string[]} ours
 * @param {string[]} theirs
 * @returns {boolean|null} Null when either list is empty, so there's no telling.
 */
function overlap(ours, theirs) {
	const a = (ours ?? []).map(spoken).filter(Boolean);
	const b = new Set((theirs ?? []).map(spoken).filter(Boolean));
	if (!a.length || !b.size) return null;
	return a.some((entry) => b.has(entry));
}

/**
 * @typedef {object} Speaker What a character speaks.
 * @property {string[]} [focuses]  Their Cultures focuses.
 * @property {string} [region]     An NPC's home region, which counts as a focus.
 * @property {string[]} [languages] Languages known, under the Linguistics rule.
 */

/**
 * Whether two characters can talk without a Communication check (p125): they share a Cultures focus, a character's
 * home region counting as one. Under the optional Linguistics rule, languages are tracked apart from cultures, so
 * when both sides record languages it's a language they must share (p126).
 * @param {Speaker} ours
 * @param {Speaker} theirs
 * @param {object} [options]
 * @param {boolean} [options.linguistics=false] The Linguistics rule is in play.
 * @returns {boolean|null} Null when there's no telling.
 */
export function speakersShare(ours, theirs, { linguistics = false } = {}) {
	if (linguistics) {
		const shared = overlap(ours?.languages, theirs?.languages);
		if (shared !== null) return shared;
	}
	const cultures = (speaker) => [...(speaker?.focuses ?? []), ...(speaker?.region ? [speaker.region] : [])];
	return overlap(cultures(ours), cultures(theirs));
}

/* -------------------------------------------- */
/*  Communication (Table 2.27, p125–126)          */
/* -------------------------------------------- */

/** Table 2.27's message grades, simplest first. */
const MESSAGE_GRADES = Object.freeze(tableRows("communication", "message").map((row) => row.key));

/** How long each message takes to convey (Table 2.27), with "free" a grade below the simplest. */
export const COMMUNICATION_TIMES = Object.freeze(["free", "half", "full", "twoFull"]);

/**
 * How long a conveyed message takes (p125–126): Table 2.27's time, or with a threat the time of a message one grade
 * simpler, so a simple message takes 1 free action. A monologue takes 1 full action per 6 seconds, halved by a
 * threat (at least 1).
 * @param {string} grade One of MESSAGE_GRADES.
 * @param {string} tier
 * @returns {string} One of COMMUNICATION_TIMES, "monologue" or "monologueHalved".
 */
export function communicationTime(grade, tier) {
	if (grade === "monologue") return tier === "threat" ? "monologueHalved" : "monologue";
	const index = Math.max(0, MESSAGE_GRADES.indexOf(grade)) + 1;
	return COMMUNICATION_TIMES[tier === "threat" ? index - 1 : index];
}

/**
 * The garbled message an error or critical failure leaves (p126, p161): a humorous or distracting statement, or an
 * insulting one, the GC's to word.
 * @param {string|null} tier
 * @returns {"humorous"|"insulting"|null}
 */
export const garbleOf = (tier) => (tier === "error" ? "humorous" : tier === "criticalFailure" ? "insulting" : null);

/**
 * What a Communication check did (p125–126).
 * @param {string} tier
 * @param {string} grade
 * @returns {{conveyed: boolean, time: string|null, rhythm: boolean, garble: "humorous"|"insulting"|null}} `rhythm`:
 *   no more Communication checks with the same people this scene.
 */
export function communicationResult(tier, grade) {
	const conveyed = succeeded(tier);
	return { conveyed, time: conveyed ? communicationTime(grade, tier) : null, rhythm: tier === "criticalSuccess", garble: garbleOf(tier) };
}

/* -------------------------------------------- */
/*  Innuendo (Table 2.42, p160–161)               */
/* -------------------------------------------- */

/** Table 2.42's message rows. A monologue can't be sent this way. */
const INNUENDO_ROWS = tableRows("innuendo", "message").filter((row) => !row.impossible);

/** Table 2.42's message grades. */
export const INNUENDO_GRADES = Object.freeze(INNUENDO_ROWS.map((row) => row.key));

/**
 * Table 2.42's DC and error range for a message (p161), the simplest for a grade it can't carry.
 * @param {string} grade
 * @returns {{grade: string, dc: number, error: number}}
 */
export function innuendoMessage(grade) {
	const row = INNUENDO_ROWS.find((entry) => entry.key === grade) ?? INNUENDO_ROWS[0];
	return { grade: row.key, dc: row.dc, error: row.error ?? 0 };
}

/** How long a threat lets a character keep their Innuendo result with the same people, in seconds (p161). */
export const INNUENDO_KEEP_SECONDS = 60;

/**
 * @typedef {object} InnuendoTaker
 * @property {string} id
 * @property {"sender"|"recipient"|"eavesdropper"} role
 * @property {string|null} tier Null until settled.
 */

/**
 * What each character made of an Innuendo message (p160–161): with the sender's success every recipient who
 * succeeded understands it; with the sender's failure they only know there was one; a recipient who fails misses it.
 * An NPC the GC paid to watch understands it on a success, whatever the sender rolled.
 * @param {InnuendoTaker[]} takers
 * @returns {{complete: boolean, sent: boolean|null, garble: "humorous"|"insulting"|null,
 *   readings: {id: string, reading: "understood"|"noticed"|"missed"|null}[]}}
 */
export function innuendoReadings(takers) {
	const sender = takers.find((taker) => taker.role === "sender") ?? null;
	const sent = sender?.tier ? succeeded(sender.tier) : null;
	const readings = takers.filter((taker) => taker.role !== "sender").map((taker) => {
		if (!taker.tier || (taker.role === "recipient" && sent === null)) return { id: taker.id, reading: null };
		if (!succeeded(taker.tier)) return { id: taker.id, reading: "missed" };
		return { id: taker.id, reading: taker.role === "eavesdropper" || sent ? "understood" : "noticed" };
	});
	return {
		complete: Boolean(sender?.tier) && takers.every((taker) => taker.tier),
		sent,
		garble: garbleOf(sender?.tier ?? null),
		readings
	};
}

/**
 * @typedef {object} EarlierInnuendo An earlier Innuendo exchange this scene.
 * @property {number} at The world time it began.
 * @property {string|number} scene
 * @property {{id: string, tier: string|null, result: number, bonus: number}[]} takers
 */

/**
 * The Innuendo result a character keeps without rolling (p161): a threat keeps it for the next minute with the same
 * characters, a critical success for the scene. The latest exchange that shares someone else with this one counts.
 * @param {string} id The character.
 * @param {EarlierInnuendo[]} earlier Oldest first.
 * @param {object} now
 * @param {number} now.at The world time.
 * @param {string|number} now.scene
 * @param {string[]} now.others Everyone else in this exchange.
 * @returns {{result: number, bonus: number, lasts: "minute"|"scene"}|null}
 */
export function keptInnuendo(id, earlier, { at, scene, others }) {
	const people = new Set(others.filter((other) => other !== id));
	for (const exchange of [...earlier].reverse()) {
		if (exchange.scene !== scene) continue;
		const own = exchange.takers.find((taker) => taker.id === id);
		if (!own || !exchange.takers.some((taker) => people.has(taker.id))) continue;
		if (own.tier === "criticalSuccess") return { result: own.result, bonus: own.bonus, lasts: "scene" };
		if (own.tier === "threat" && at - exchange.at <= INNUENDO_KEEP_SECONDS) return { result: own.result, bonus: own.bonus, lasts: "minute" };
	}
	return null;
}

/**
 * A kept result as a card outcome against this exchange's DC: no threat or error of its own.
 * @param {{result: number, bonus: number}} kept
 * @param {number|null} dc
 * @returns {object}
 */
export const keptOutcome = (kept, dc) => ({
	result: kept.result, bonus: kept.bonus, success: dc == null ? null : kept.result >= dc,
	threat: false, error: false, critical: false, criticalFailure: false, kept: true
});

/* -------------------------------------------- */
/*  Mediation (Table 2.36, p147)                  */
/* -------------------------------------------- */

/** Talks between fewer than 10 people on each side take 15 minutes (p147). */
export const MEDIATION_MINUTES = 15;

/**
 * One side of a mediation (p147): fewer than 10 people make one team check at the higher bonus among them; 10 or
 * more are a crowd, rolling at their Personnel Rating's bonus and error range (Table 2.7).
 * @param {{bonus: number, people?: number}[]} members Each member's Resist Manipulate bonus and how many people they
 *   stand for (a crowd NPC stands for its crowd).
 * @returns {{people: number, crowd: object|null, bonus: number, error: number, best: number}} `best` is the member
 *   who rolls for a side that isn't a crowd, by index; −1 for a crowd or no one.
 */
export function mediationSide(members) {
	const people = members.reduce((sum, member) => sum + Math.max(1, Math.trunc(member.people) || 1), 0);
	const crowd = crowdRow(people);
	if (crowd) return { people, crowd, bonus: crowd.bonus, error: crowd.error, best: -1 };
	let best = -1;
	members.forEach((member, index) => {
		if (best < 0 || member.bonus > members[best].bonus) best = index;
	});
	return { people, crowd: null, bonus: best < 0 ? 0 : members[best].bonus, error: 0, best };
}

/**
 * How long a mediation takes (p147): 15 minutes, or with a crowd on either side as many hours as the crowd's skill
 * bonus (the larger crowd's, when both are).
 * @param {{crowd: object|null}[]} sides
 * @returns {number} Minutes.
 */
export function mediationMinutes(sides) {
	const bonus = Math.max(0, ...sides.map((side) => side.crowd?.bonus ?? 0));
	return bonus ? bonus * 60 : MEDIATION_MINUTES;
}

/**
 * The talks' time after the check (p147): a threat halves it, a critical success quarters it, rounded down.
 * @param {number} minutes
 * @param {string} tier
 * @returns {number} Minutes; 0 means 1 half action, the least it can be.
 */
export function talksMinutes(minutes, tier) {
	if (tier === "criticalSuccess") return Math.floor(minutes / 4);
	if (tier === "threat") return Math.floor(minutes / 2);
	return minutes;
}

/**
 * The DC a mediator must reach to win against every side (p91, p147): each side's result, 1 more when that side's
 * bonus is higher than the mediator's (ties go to the higher bonus), and the highest of them.
 * @param {({result: number, bonus: number}|null)[]} sides Null for a side that hasn't rolled.
 * @param {number} mediatorBonus
 * @returns {{dc: number|null, complete: boolean}}
 */
export function mediationDc(sides, mediatorBonus) {
	const complete = sides.length > 0 && sides.every(Boolean);
	if (!complete) return { dc: null, complete };
	return { dc: Math.max(...sides.map((side) => side.result + (side.bonus > mediatorBonus ? 1 : 0))), complete };
}

/**
 * What a Mediation check did (p147).
 * @param {string} tier
 * @param {number} minutes The talks' standard time.
 * @returns {{agreed: boolean, minutes: number, notes: string[]}} `notes` are keys of what else the GC should know.
 */
export function mediationResult(tier, minutes) {
	const agreed = succeeded(tier);
	const notes = [];
	if (agreed) notes.push("jointAction");
	else notes.push("noCommonGround");
	if (tier === "error") notes.push("opportunist", "informsIfQuestioned");
	if (tier === "criticalFailure") notes.push("parasite", "informsAtOnce");
	return { agreed, minutes: agreed ? talksMinutes(minutes, tier) : minutes, notes };
}

/* -------------------------------------------- */
/*  Sports (p119)                                 */
/* -------------------------------------------- */

/** The most d8s a Sports critical failure's injury deals (p119). */
export const SPORTS_INJURY_MAX = 4;

/**
 * What a Sports showing does to each onlooker's disposition toward the player or their team (p119): a threat improves
 * it by 1 grade until the scene ends or they fail a Sports check, an error worsens it by 1 until the scene ends or
 * they succeed with one.
 * @param {string} tier
 * @returns {{steps: number, lasts: "scene", endsOn: "fail"|"succeed"}|null}
 */
export function sportsShift(tier) {
	if (tier === "threat") return { steps: 1, lasts: "scene", endsOn: "fail" };
	if (tier === "error") return { steps: -1, lasts: "scene", endsOn: "succeed" };
	return null;
}

/**
 * A Sports critical failure's injury (p119): 1d8 lethal damage per die spent to activate it, 4d8 at most.
 * @param {string} tier
 * @param {number} dice The dice spent on the critical failure.
 * @returns {string|null} The formula.
 */
export function sportsInjury(tier, dice) {
	if (tier !== "criticalFailure") return null;
	return `${Math.min(SPORTS_INJURY_MAX, Math.max(1, Math.trunc(dice) || 1))}d8`;
}

/* -------------------------------------------- */
/*  Linguistics (optional, p126)                  */
/* -------------------------------------------- */

/** The Linguistics Table's rows: how common a language is (p126). */
export const COMMONALITIES = Object.freeze(tableRows("linguistics", "commonality").map((row) => row.key));

/**
 * How many languages a character starts with under the Linguistics rule (p126): Int bonus + 1, and always at least
 * their own.
 * @param {number} intMod
 * @returns {number}
 */
export const startingLanguages = (intMod) => Math.max(1, (Math.trunc(intMod) || 0) + 1);

/**
 * A language's name as a key, so "Basque" and " basque" are the same tongue. Dots are dropped, as the key is stored
 * in a flag's path.
 * @param {string} name
 * @returns {string}
 */
export const languageKey = (name) => String(name ?? "").replace(/\./g, "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * What a Linguistics check did (p126): getting by in the language for the scene, the mission (threat) or for good
 * (critical success); with an error the character's speech in it comes out garbled for the scene, with a critical
 * failure for the mission. A failure leaves Communication checks to speak it.
 * @param {string} tier
 * @returns {{lasts: "scene"|"mission"|"forever"|null, garbled: boolean}}
 */
export function linguisticsResult(tier) {
	switch (tier) {
		case "success": return { lasts: "scene", garbled: false };
		case "threat": return { lasts: "mission", garbled: false };
		case "criticalSuccess": return { lasts: "forever", garbled: false };
		case "error": return { lasts: "scene", garbled: true };
		case "criticalFailure": return { lasts: "mission", garbled: true };
		default: return { lasts: null, garbled: false };
	}
}

/**
 * @typedef {object} TriedLanguage A language a character met and made a Linguistics check for.
 * @property {string} name
 * @property {"scene"|"mission"|"forever"|null} lasts
 * @property {boolean} garbled
 * @property {string|number} scene   The scene it was made in.
 * @property {string|number} mission The mission it was made in.
 */

/**
 * The languages a character speaks now, and those their speech comes out garbled in (p126).
 * @param {object} input
 * @param {string[]} input.known  Languages known for good.
 * @param {Record<string, TriedLanguage>} input.tried By languageKey.
 * @param {string|number} input.scene
 * @param {string|number} input.mission
 * @returns {{speaks: string[], garbled: {name: string, lasts: string}[], gettingBy: {name: string, lasts: string}[]}}
 */
export function languagesInForce({ known = [], tried = {}, scene, mission }) {
	const holds = (entry) => (entry.lasts === "scene" ? entry.scene === scene : entry.lasts === "mission" ? entry.mission === mission : false);
	const entries = Object.values(tried ?? {}).filter((entry) => entry?.name && holds(entry));
	const gettingBy = entries.filter((entry) => !entry.garbled).map((entry) => ({ name: entry.name, lasts: entry.lasts }));
	const garbled = entries.filter((entry) => entry.garbled).map((entry) => ({ name: entry.name, lasts: entry.lasts }));
	const speaks = [...new Map([...known, ...gettingBy.map((entry) => entry.name)].filter(Boolean).map((name) => [languageKey(name), name])).values()];
	return { speaks, garbled, gettingBy };
}

/**
 * Why a Linguistics check can't be made for a language (p126): it's known already, or it was tried before, since
 * the check is for a language not met before in any mission and has no retry.
 * @param {string} name
 * @param {object} input
 * @param {string[]} input.known
 * @param {Record<string, TriedLanguage>} input.tried
 * @returns {"known"|"tried"|"unnamed"|null}
 */
export function linguisticsRefusal(name, { known = [], tried = {} }) {
	const key = languageKey(name);
	if (!key) return "unnamed";
	if (known.some((entry) => languageKey(entry) === key)) return "known";
	if (tried?.[key]) return "tried";
	return null;
}
