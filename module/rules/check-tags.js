import { succeeded } from "./check-card.js";
import { cardReading } from "./dc-tables.js";

/**
 * What the Hands-On, Language and Remote skill tags do in play (p103), and the
 * threats and errors that carry on to a character's later checks of the same
 * kind (p108–170), Stealth's and Hide's among them. The Flat-Footed tag is the card's (flatFootedDue in
 * module/rules/check-card.js). Pure: module/actions/check-tags.js reads the
 * cards and applies these.
 */

/** Hands-On: making the check with only one hand (p103). */
export const HANDS_ON_PENALTY = -4;

/** Language: no language shared with the target or spoken in the area (p103). */
export const LANGUAGE_CAP = -20;

/** Remote: a check made on its targets without talking to them directly, through media or go-betweens (p103). */
export const REMOTE_PENALTY = -6;

/**
 * What a Remote check made from afar costs the character: −6, or a rule's smaller penalty in its place (Media
 * Personality's −4, p33; M103). A rule never makes it worse, nor a bonus.
 * @param {number|undefined} softer The `remotePenalty` effect, if any.
 * @returns {number}
 */
export function remotePenalty(softer) {
	const value = Number(softer);
	return softer == null || !Number.isFinite(value) ? REMOTE_PENALTY : Math.max(REMOTE_PENALTY, Math.min(0, value));
}

/**
 * @typedef {object} LingeringEffect What one tier of a check leaves on the next ones.
 * @property {number} [error]    Error range change.
 * @property {number} [dc]       DC change.
 * @property {number} [cap]      Result cap change.
 * @property {number} [modifier] Check modifier.
 * @property {"failure"|"success"|"next"|"period"} [ends] What ends it before the period does: a failed check, a
 *   successful one, the next check made (used or not), or nothing.
 * @property {boolean} [barred]  No more of these checks until the period ends.
 * @property {number} [reach]    It also ends once the character is more than this many feet from where the check
 *   was made (a Stealth or Hide threat's 30 ft., p122, p163; M141).
 */

/**
 * @typedef {object} LingeringGroup Checks whose threats and errors carry on to each other.
 * @property {string[]} checks  "skill.check" keys.
 * @property {"all"|"target"|"surface"|"water"|"vehicle"|"animal"|"code"|"area"|"spot"|"task"} scope Which earlier checks
 *   count: all of them, those against the same character, those on the same surface, body of water, vehicle, animal,
 *   code or area, those in the same 30-ft. × 30-ft. spot, or those of the same Complex Task.
 * @property {"scene"|"mission"} period When every effect ends.
 * @property {number[]} pages
 * @property {Partial<Record<"threat"|"criticalSuccess"|"error"|"criticalFailure", LingeringEffect>>} tiers
 */

/** A threat's −1 error range until a failure, the commonest kind. */
export const FOCUSED = Object.freeze({ error: -1, ends: "failure" });
/** An error's +2 error range until a success. */
export const RATTLED = Object.freeze({ error: 2, ends: "success" });
/** A critical failure's "falsely secure": +3 error range with every such check until a success. */
const FALSELY_SECURE = { error: 3, ends: "success" };
/** A Maneuver threat's −1 on the next check only, and its critical success's −1 until a failure. */
const MANEUVER = { threat: { error: -1, ends: "next" }, criticalSuccess: { error: -1, ends: "failure" } };

/** @type {Readonly<Record<string, LingeringGroup>>} */
export const LINGERING_GROUPS = Object.freeze({
	balance: { checks: ["acrobatics.balance"], scope: "surface", period: "scene", pages: [108],
		tiers: { threat: FOCUSED, error: { dc: 5, ends: "success" } } },
	climb: { checks: ["athletics.climb"], scope: "surface", period: "scene", pages: [116],
		tiers: { threat: { error: -1, ends: "next" }, error: { dc: 5, ends: "period" } } },
	swim: { checks: ["athletics.swim"], scope: "water", period: "scene", pages: [120],
		tiers: { threat: FOCUSED, error: { dc: 5, ends: "success" } } },
	authenticate: { checks: ["analysis.authenticate"], scope: "all", period: "scene", pages: [112],
		tiers: { criticalFailure: FALSELY_SECURE } },
	decipher: { checks: ["analysis.decipher"], scope: "code", period: "scene", pages: [113],
		tiers: { threat: FOCUSED, error: { dc: 5, ends: "success" } } },
	examineMedia: { checks: ["analysis.examineMedia"], scope: "all", period: "scene", pages: [114],
		tiers: { criticalFailure: FALSELY_SECURE } },
	research: { checks: ["investigation.research"], scope: "all", period: "scene", pages: [140],
		tiers: { criticalFailure: FALSELY_SECURE } },
	canvassArea: { checks: ["investigation.canvassArea"], scope: "area", period: "mission", pages: [139],
		tiers: { threat: FOCUSED, error: RATTLED, criticalFailure: { barred: true } } },
	// A friend among an area's dealers, or their wariness, for the mission; a critical failure's bar is LINGERING_BARS' (p165).
	blackMarket: { checks: ["streetwise.blackMarket"], scope: "area", period: "mission", pages: [165],
		tiers: { threat: FOCUSED, error: RATTLED } },
	// Stealth and Hide share their threats and errors; a critical failure's bar is LINGERING_BARS' (p122, p163). A
	// threat's edge also ends once the character moves more than 30 ft. from where it was scored (M141).
	stealth: { checks: ["blend.stealth", "sneak.hide"], scope: "all", period: "scene", pages: [122, 163],
		tiers: { threat: { cap: 5, error: -1, ends: "failure", reach: 30 }, error: { modifier: -4, error: 1, ends: "success" } } },
	maneuverPersonalVehicle: { checks: ["acrobatics.maneuverPersonalVehicle"], scope: "vehicle", period: "scene", pages: [110], tiers: MANEUVER },
	maneuverFoot: { checks: ["athletics.maneuverFoot"], scope: "all", period: "scene", pages: [117], tiers: MANEUVER },
	maneuverVehicle: { checks: ["drive.maneuverVehicle"], scope: "vehicle", period: "scene", pages: [128], tiers: MANEUVER },
	maneuverAnimal: { checks: ["survival.maneuverAnimal"], scope: "animal", period: "scene", pages: [169], tiers: MANEUVER },
	maneuverCrewedVehicle: { checks: ["tactics.maneuverCrewedVehicle"], scope: "vehicle", period: "scene", pages: [170], tiers: MANEUVER },
	animalTraining: { checks: ["survival.animalTraining"], scope: "target", period: "mission", pages: [168],
		tiers: { threat: FOCUSED, error: RATTLED } },
	detectSearch: { checks: ["investigation.detectSearch"], scope: "all", period: "scene", pages: [139],
		tiers: { criticalFailure: { barred: true } } },
	// A threat in the same 30-ft. × 30-ft. spot; an error fails the action itself, and a critical failure's bar is
	// LINGERING_BARS' (p161; M116).
	concealAction: { checks: ["sleightOfHand.concealAction"], scope: "spot", period: "scene", pages: [161], tiers: { threat: FOCUSED } },
	// A threat on the same person, or in the same spot of scenery; an error stashes at a result of 0 (p162, p164; M116).
	stashPerson: { checks: ["sleightOfHand.stashItemPerson"], scope: "target", period: "scene", pages: [162], tiers: { threat: FOCUSED } },
	stashScenery: { checks: ["sneak.stashItemScenery"], scope: "spot", period: "scene", pages: [164], tiers: { threat: FOCUSED } },
	// Within one inquiry: a threat's −1 until a failure, an error's +5 DC until a success (p114; M116).
	forensics: { checks: ["analysis.forensics"], scope: "task", period: "scene", pages: [114],
		tiers: { threat: FOCUSED, error: { dc: 5, ends: "success" } } },
	tracking: { checks: ["survival.tracking"], scope: "target", period: "scene", pages: [170],
		tiers: { threat: FOCUSED, error: RATTLED } },
	endorsement: { checks: ["networking.endorsement"], scope: "target", period: "scene", pages: [147],
		tiers: { threat: FOCUSED, error: RATTLED } },
	mediation: { checks: ["networking.mediation"], scope: "target", period: "scene", pages: [147],
		tiers: { error: RATTLED } },
	detectLie: { checks: ["senseMotive.detectLie"], scope: "target", period: "scene", pages: [160],
		tiers: { threat: FOCUSED, error: RATTLED, criticalFailure: { barred: true } } },
	// Awareness and Perception share their threats and errors (p148, p158).
	alert: { checks: ["notice.awareness", "search.perception"], scope: "all", period: "scene", pages: [148, 158],
		tiers: {
			threat: { cap: 5, error: -1, ends: "failure" },
			error: { cap: -5, error: 1, ends: "success" },
			criticalFailure: { barred: true }
		} },
	// The "Resist" checks share theirs; a threat's −2 lasts until one succeeds, as printed (p151, p161).
	resist: { checks: ["resolve.resistImpress", "resolve.resistIntimidate", "senseMotive.resistManipulate"], scope: "all", period: "scene",
		pages: [151, 161], tiers: { threat: { error: -2, ends: "success" }, criticalFailure: { modifier: -4, error: 1, ends: "success" } } }
});

/** The worst Table 2.36 modifier whose Mediation critical failure bars the target for the scene only (p147). */
export const MEDIATION_SCENE_BAR = -4;

/**
 * How long a Mediation critical failure bars its target (p147).
 * @param {number} tableModifier Table 2.36's modifier on the failed check.
 * @returns {"scene"|"mission"}
 */
export const mediationBarPeriod = (tableModifier) => (tableModifier <= MEDIATION_SCENE_BAR ? "scene" : "mission");

/**
 * @typedef {object} LingeringBar A critical failure's bar that ends differently from its group's other effects.
 * @property {LingeringGroup["scope"]} scope
 * @property {"scene"|"mission"} period
 * @property {string} [confirm] Asks whether the character has since moved on far enough.
 * @property {(state: object) => "scene"|"mission"} [lasts] A card's own bar, when it may be shorter than the period.
 */

/**
 * Bars that end differently from their group's other effects: a Tracking critical failure bars every Tracking check
 * within 10 miles for the scene, whoever the target (p170); a Mediation or Endorsement critical failure bars the
 * target for the mission, or Mediation's only for the scene when Table 2.36's modifier was −4 or less (p147); a
 * Stealth or Hide critical failure bars both until the character is out of everyone's sight and hearing (p122, p163);
 * a Conceal Action or scenery Stash Item critical failure bars it until the character moves 30 ft., and a Stash Item
 * (Person) one bars stashing in that 30-ft. × 30-ft. area, for the scene (p161–164);
 * a Black Market critical failure bars searching within 100 miles for the mission (p165).
 * @type {Readonly<Record<string, LingeringBar>>}
 */
export const LINGERING_BARS = Object.freeze({
	tracking: { scope: "all", period: "scene", confirm: "tenMiles" },
	endorsement: { scope: "target", period: "mission" },
	mediation: { scope: "target", period: "mission", lasts: (state) => mediationBarPeriod(cardReading(state, "mediation")?.modifier ?? 0) },
	stealth: { scope: "all", period: "scene", confirm: "outOfSight" },
	// No more Conceal Action, or stashing in the scenery, until the character moves 30 ft. or the scene ends; no more
	// stashing on anyone in the same 30-ft. × 30-ft. area this scene (p161–164; M116).
	concealAction: { scope: "all", period: "scene", confirm: "movedThirty" },
	stashScenery: { scope: "all", period: "scene", confirm: "movedThirty" },
	stashPerson: { scope: "all", period: "scene", confirm: "otherArea" },
	blackMarket: { scope: "all", period: "mission", confirm: "hundredMiles" }
});

/**
 * A place's name as typed, its spaces tidied.
 * @param {string} name
 * @returns {string}
 */
export const placeName = (name) => String(name ?? "").trim().replace(/\s+/g, " ");

/**
 * A place's name as a key, so "Marseille" and " marseille" are the same area.
 * @param {string} name
 * @returns {string}
 */
export const placeKey = (name) => placeName(name).toLowerCase();

/**
 * The group a check's threats and errors carry over in.
 * @param {string} key "skill.check".
 * @returns {string|null}
 */
export function lingeringGroupOf(key) {
	return Object.entries(LINGERING_GROUPS).find(([, group]) => group.checks.includes(key))?.[0] ?? null;
}

/**
 * Whether a tier ends an effect.
 * @param {LingeringEffect} effect
 * @param {string} tier
 */
const endsOn = (effect, tier) => effect.ends === "next"
	|| (effect.ends === "failure" && !succeeded(tier))
	|| (effect.ends === "success" && succeeded(tier));

/**
 * Whether an effect with a reach has ended because the character moved on (p122, p163; M141): more than its reach
 * from where the check was made.
 * @param {LingeringEffect|undefined} effect
 * @param {number|null|undefined} feet How far the character is now from where the check was made; null when unknown.
 * @returns {boolean}
 */
export const movedPast = (effect, feet) => Boolean(effect?.reach) && Number.isFinite(feet) && feet > effect.reach;

/**
 * What a run of earlier checks still leaves on the next one: each tier's effect, until the next check it lasts to,
 * a failure or a success ends it. A new effect of the same tier replaces the old one, so they never stack. An entry
 * may say the character has since moved on from where its check was made (`moved`), which ends an effect with a reach.
 * @param {LingeringGroup} group
 * @param {(string|null|{tier: string|null, moved?: boolean})[]} tiers The earlier checks' tiers in scope this period,
 *   oldest first; null for unsettled.
 * @returns {{from: string[], error: number, dc: number, cap: number, modifier: number, barred: boolean}}
 */
export function lingeringEffects(group, tiers) {
	const active = new Map();
	let barred = false;
	for (const entry of tiers) {
		const tier = entry && typeof entry === "object" ? entry.tier : entry;
		if (!tier) continue;
		for (const [from, effect] of active) if (endsOn(effect, tier)) active.delete(from);
		const effect = group.tiers[tier];
		if (effect?.barred) barred = true;
		// Moved on past its reach, it's gone, and with it the older one of its tier it replaced.
		else if (effect?.reach && entry?.moved) active.delete(tier);
		else if (effect) active.set(tier, effect);
	}
	const effects = [...active.values()];
	const sum = (name) => effects.reduce((total, effect) => total + (effect[name] ?? 0), 0);
	return { from: [...active.keys()], error: sum("error"), dc: sum("dc"), cap: sum("cap"), modifier: sum("modifier"), barred };
}
