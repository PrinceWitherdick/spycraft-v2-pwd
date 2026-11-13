/**
 * M96: partners. The numbers behind an agent's animal partner (Animal Partner, p203) and personal lieutenant (Personal
 * Lieutenant, p206). No Foundry globals; the Foundry side is module/actions/partners.js.
 *
 * - An animal partner is a sample animal whose XP reward is at most 35 + 5 per Style and Terrain feat held. It's a
 *   special character with 2 more 'trained' qualities, its statistics read at a Threat Level of the holder's career
 *   level − 2, and its vitality grade a step higher (III becomes IV). Medium or larger, it gains Wolf Pack Mastery;
 *   Small or smaller, evasion I. It has no action dice of its own: its holder's are spent for it.
 * - A personal lieutenant is a special character built as an agent is, at half the holder's career level (rounded
 *   down) when the feat was taken, and a level more for each 2 the holder gains after. Its attributes are bought with
 *   32 points; it has no Wealth, mission gear, core abilities, contacts, Interests or Subplots, and only ever 1 action
 *   die. None of its options shifts the mission's Caliber, and it may never take Animal Partner or Personal Lieutenant.
 * - Either one's death costs the holder Reputation equal to their career level, or that × $50,000 of Net Worth. The
 *   lost one is replaced as the next mission starts, so not in the mission it died in.
 */

import { MAX_THREAT_LEVEL, MIN_THREAT_LEVEL } from "./action-dice.js";
import { markedIn } from "./epochs.js";
import { SIZE_ORDER } from "./gear-codes.js";
import { standingKey } from "./mission.js";
import { clamp } from "./modifiers.js";
import { MAX_GRADE, MIN_GRADE } from "./npc-tables.js";

/** The feats' numbers (p203, p206). */
export const PARTNERS = Object.freeze({
	// An animal partner's XP reward: at most 35, +5 per Style and Terrain feat held.
	xpBase: 35,
	xpPerFeat: 5,
	xpTrees: Object.freeze(["style", "terrain"]),
	// The 'trained' qualities it gains.
	trained: 2,
	// Its Threat Level is the holder's career level less this, and its vitality grade this many steps higher.
	threatOffset: 2,
	vitalitySteps: 1,
	// What a death costs: Reputation equal to the career level, or this many dollars of Net Worth per level.
	netWorthPerLevel: 50000,
	// A lieutenant's attribute points and action dice.
	lieutenantPoints: 32,
	lieutenantDice: 1
});

/** The feat effects that shift a mission's Caliber, which a lieutenant's options never do (p206). */
export const CALIBER_SHIFTS = Object.freeze(["caliberUpPicks", "caliberVRequests", "requestCaliberUp", "teamCaliberRise"]);

/** The feat's flag: the holder's career level when they took Personal Lieutenant (p206). */
export const TAKEN_AT_FLAG = "takenAt";

/**
 * Which partner feat a feat is, by the action rule that makes the partner (a rule's `partner`), whatever it's named.
 * @param {{type?: string, rules?: object[], system?: {rules?: object[]}}|null|undefined} feat An Item, or deriveAgent's
 *   feat input.
 * @returns {"animal"|"lieutenant"|null}
 */
export function partnerKind(feat) {
	if (!feat || (feat.type && feat.type !== "feat")) return null;
	const rules = feat.rules ?? feat.system?.rules;
	const kind = Array.isArray(rules) ? rules.find((rule) => rule?.partner)?.partner : null;
	return kind === "animal" || kind === "lieutenant" ? kind : null;
}

/**
 * The highest XP reward an animal partner may have (p203): 35 + 5 per Style and Terrain feat held.
 * @param {Record<string, number>} featCount Feats held by tree (module/rules/feat-rules.js featCountByTree).
 * @returns {number}
 */
export function partnerXpLimit(featCount) {
	const feats = PARTNERS.xpTrees.reduce((sum, tree) => sum + Math.max(0, Math.trunc(Number(featCount?.[tree]) || 0)), 0);
	return PARTNERS.xpBase + PARTNERS.xpPerFeat * feats;
}

/**
 * The Threat Level an animal partner's statistics are read at (p203): the holder's career level − 2, held to the
 * table's 1–20.
 * @param {number} careerLevel
 * @returns {number}
 */
export function partnerThreatLevel(careerLevel) {
	const level = Math.trunc(Number(careerLevel) || 0) - PARTNERS.threatOffset;
	return clamp(level, { min: MIN_THREAT_LEVEL, max: MAX_THREAT_LEVEL });
}

/**
 * An animal partner's vitality grade (p203): a step higher than its stat block's, X at most.
 * @param {number} grade
 * @returns {number}
 */
export const partnerVitalityGrade = (grade) => clamp(Math.trunc(Number(grade) || 1) + PARTNERS.vitalitySteps, { min: MIN_GRADE, max: MAX_GRADE });

/**
 * What an animal partner gains for its Size (p203): Wolf Pack Mastery if Medium or larger, evasion I if Small or
 * smaller.
 * @param {string} size A Size letter.
 * @returns {"wolfPackMastery"|"evasion"}
 */
export function partnerGift(size) {
	const index = SIZE_ORDER.indexOf(String(size ?? "M").toUpperCase());
	return index >= 0 && index <= SIZE_ORDER.indexOf("S") ? "evasion" : "wolfPackMastery";
}

/**
 * The 'trained' qualities an animal partner may gain (p203): those it lacks, from the qualities that can be taught to
 * an animal (module/rules/npc-qualities.js `trained`), animal-only or open to any NPC, but not skilled, whose grades
 * are its own entries.
 * @param {Record<string, {trained?: boolean, only?: string[]}>} qualities NPC_QUALITIES.
 * @param {string[]} held The quality keys it has.
 * @returns {string[]}
 */
export function trainedChoices(qualities, held) {
	const have = new Set(held ?? []);
	return Object.entries(qualities ?? {})
		.filter(([key, quality]) => quality?.trained && !quality.derived && !have.has(key) && (!quality.only || quality.only.includes("animal")))
		.map(([key]) => key);
}

/**
 * The 2 trained qualities picked for a partner (p203), or why they won't do.
 * @param {string[]} picked
 * @param {string[]} choices trainedChoices'.
 * @returns {{keys: string[]}|{refusal: "count"|"same"|"invalid"}}
 */
export function checkTrained(picked, choices) {
	const keys = (picked ?? []).map(String);
	if (keys.length !== PARTNERS.trained) return { refusal: "count" };
	if (new Set(keys).size !== keys.length) return { refusal: "same" };
	if (keys.some((key) => !choices.includes(key))) return { refusal: "invalid" };
	return { keys };
}

/**
 * A personal lieutenant's career level (p206): half the holder's when the feat was taken, rounded down, and 1 more
 * for each 2 levels the holder has gained since.
 * @param {number} careerLevel The holder's now.
 * @param {number} [takenAt] The holder's when they took the feat; their current level when it isn't known.
 * @returns {number}
 */
export function lieutenantLevel(careerLevel, takenAt = careerLevel) {
	const now = Math.max(0, Math.trunc(Number(careerLevel) || 0));
	const then = Math.min(now, Math.max(0, Math.trunc(Number.isFinite(Number(takenAt)) ? Number(takenAt) : now)));
	return Math.floor(then / 2) + Math.floor((now - then) / 2);
}

/**
 * What the holder loses when a partner or lieutenant dies (p203, p206): Reputation equal to their career level for a
 * Faction agent, or that × $50,000 of Net Worth for a Freelancer, scaled as the campaign's money is.
 * @param {number} careerLevel
 * @param {"faction"|"freelance"} allegiance
 * @param {number} [scale=1] The campaign's money multiplier (module/rules/campaign-qualities.js).
 * @returns {{field: "reputation"|"netWorth", amount: number}}
 */
export function partnerLoss(careerLevel, allegiance, scale = 1) {
	const level = Math.max(0, Math.trunc(Number(careerLevel) || 0));
	const field = standingKey(allegiance);
	return { field, amount: field === "netWorth" ? Math.round(level * PARTNERS.netWorthPerLevel * (Number(scale) || 1)) : level };
}

/**
 * @typedef {object} PartnerRecord
 * @property {"animal"|"lieutenant"} kind
 * @property {number} mission The mission count it died in.
 */

/**
 * Whether the holder may make another partner or lieutenant now (p203, p206): one for each copy of the feat held
 * (Animal Partner may be taken more than once), less those still alive and those lost this mission, who are replaced
 * only as the next mission starts.
 * @param {object} state
 * @param {number} state.held       Copies of the feat held.
 * @param {number} state.living     Partners (or lieutenants) of the feat still in the world and not dead.
 * @param {PartnerRecord[]} [state.lost] The holder's losses.
 * @param {"animal"|"lieutenant"} state.kind
 * @param {number|string} state.mission The current mission count.
 * @returns {null|"none"|"living"|"thisMission"} Null when one may be made; otherwise why not.
 */
export function partnerRefusal({ held, living, lost = [], kind, mission }) {
	const copies = Math.max(0, Math.trunc(Number(held) || 0));
	if (!copies) return "none";
	const alive = Math.max(0, Math.trunc(Number(living) || 0));
	const lostNow = currentLosses(lost, mission).filter((entry) => entry?.kind === kind).length;
	if (alive + lostNow < copies) return null;
	return alive >= copies ? "living" : "thisMission";
}

/**
 * Losses from earlier missions are of no more use: the replacement waits only within the mission of the death.
 * @param {PartnerRecord[]} lost
 * @param {number|string} mission
 * @returns {PartnerRecord[]}
 */
export const currentLosses = (lost, mission) => (lost ?? []).filter((entry) => markedIn(entry, mission));

/**
 * @typedef {object} CharacterProfile
 * What sets a character's build apart from an agent's, which deriveAgent reads once (module/rules/agent.js). Null in a
 * number means the agent's usual one.
 * @property {boolean} lieutenant      A personal lieutenant (p206).
 * @property {number|null} level       The career level it may reach (lieutenantLevel's), NaN while unknown.
 * @property {number|null} pointBuy    The attribute points its scores are bought with.
 * @property {number|null} wealth      Its Wealth, whatever its classes and Charisma.
 * @property {number|null} interests   The Interests it may take.
 * @property {number|null} dice        Its action dice, always: its starting count and the most it ever holds.
 * @property {boolean} coreAbilities   Whether its first class gives a core ability.
 * @property {boolean} missionGear     Whether it gains mission gear.
 * @property {boolean} caliberShifts   Whether its options may shift the mission's Caliber.
 */

/** @type {CharacterProfile} An agent's own: nothing overridden. */
export const AGENT_PROFILE = Object.freeze({
	lieutenant: false, level: null, pointBuy: null, wealth: null, interests: null, dice: null,
	coreAbilities: true, missionGear: true, caliberShifts: true
});

/**
 * A character's profile (p206): a personal lieutenant's 32 points, no Wealth, Interests, core abilities, mission gear
 * or Caliber shift, and only ever 1 action die; anyone else's is an agent's.
 * @param {{level: number}|null|undefined} lieutenant deriveAgent's input.lieutenant.
 * @returns {CharacterProfile}
 */
export function characterProfile(lieutenant) {
	if (!lieutenant) return AGENT_PROFILE;
	return Object.freeze({
		lieutenant: true, level: lieutenant.level, pointBuy: PARTNERS.lieutenantPoints, wealth: 0, interests: 0, dice: PARTNERS.lieutenantDice,
		coreAbilities: false, missionGear: false, caliberShifts: false
	});
}

/** @param {string} name @returns {string} A lieutenant warning's key. */
const lieutenantKey = (name) => `spycraft.warnings.lieutenant.${name}`;

/**
 * The problems with a lieutenant's build (p206) that deriveAgent sees: a level past its holder's allowance, and the
 * feats it may never take: those that make a partner or lieutenant (partnerKind). Interests and Wealth have their own
 * warnings, with none allowed.
 * @param {object} state
 * @param {number} state.careerLevel Its own.
 * @param {number} state.allowed     lieutenantLevel's; NaN while unknown.
 * @param {{name: string, rules?: object[]}[]} [state.feats] Its feats, as deriveAgent's input has them.
 * @returns {{key: string, data: object}[]} Warning keys under spycraft.warnings.lieutenant and their data.
 */
export function lieutenantBuildWarnings({ careerLevel, allowed, feats = [] }) {
	const warnings = [];
	if (Number.isFinite(allowed) && careerLevel > allowed) warnings.push({ key: lieutenantKey("level"), data: { level: careerLevel, allowed } });
	const forbidden = [...new Set(feats.filter((feat) => partnerKind(feat)).map((feat) => feat.name))];
	if (forbidden.length) warnings.push({ key: lieutenantKey("feats"), data: { names: forbidden.join(", ") } });
	return warnings;
}

/**
 * The ties a lieutenant may not have (p206), which the agent's model sees: contacts and Subplots.
 * @param {object} state
 * @param {number} [state.contacts=0] Contacts it holds.
 * @param {number} [state.subplots=0] Subplots it has open.
 * @returns {{key: string, data: object}[]} As lieutenantBuildWarnings's.
 */
export function lieutenantTiesWarnings({ contacts = 0, subplots = 0 }) {
	const warnings = [];
	if (contacts > 0) warnings.push({ key: lieutenantKey("contacts"), data: { count: contacts } });
	if (subplots > 0) warnings.push({ key: lieutenantKey("subplots"), data: { count: subplots } });
	return warnings;
}
