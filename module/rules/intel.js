import { advantageNumbers } from "./conflicts.js";
import { RATINGS, imageLevelOrDefault } from "./organizations.js";

/**
 * What a side learns in a Dramatic Conflict, and what outlasts one.
 *
 * An organization keeps, on each thing it hides, who has found it out: its
 * goals, full history, Ratings and Sites (where they are as well as what they
 * are), its headquarters, and its characters' profiles, stat blocks and code
 * names (p372, p379–381). "Who" is a list of knowers: the UUIDs of the
 * characters on the side that learned it, and its organization's.
 *
 * What an organization's Image leaves On Record, Prominent or Renowned is known to anyone with an interest in it
 * (p394; M143): its goals, its Sites and where they are, and its leaders' and members' code names. Those are never
 * hidden facts, and the Intel window lists them as public record.
 *
 * Some Advantages leave something behind the conflict: a back door in a
 * computer and a hacker's silhouette (p375), and an infiltrator's Access
 * Point, Free Time and Conspiracy (p379). Those are effects, kept until the
 * GC clears them or, for those that last a mission, the next mission starts.
 */

/** The kinds of fact an organization hides. */
export const FACT_KINDS = Object.freeze(["goal", "history", "rating", "site", "location", "hq", "profile", "stats", "codeName"]);

/**
 * The Advantages that reveal an organization's secrets, by conflict: the
 * facts each may reveal, and whose organization they're about. The knowers
 * are always the other side.
 */
export const INTEL_ADVANTAGES = Object.freeze({
	// The Predator learns a goal, the full history, or a player or special character's profile (p379).
	intelligence: { about: "loser", kinds: { infiltration: ["goal", "history", "profile"] } },
	// The Predator learns an unknown Site, an unknown Rating, or a standard character's stat block (p380).
	reconnaissance: { about: "loser", kinds: { infiltration: ["site", "rating", "stats"] } },
	// The Predator finds where a known Site is, or the HQ once every Site is found (p381).
	transfer: { about: "loser", kinds: { infiltration: ["location"] } },
	// The winner gives away its own organization's secrets for bonus dice (p372, p380).
	revelation: {
		about: "winner",
		kinds: {
			brainwashing: ["history", "goal", "rating", "site"],
			infiltration: ["history", "goal", "rating", "site", "profile", "stats"]
		}
	}
});

/**
 * The Advantages whose information the GC writes down, and the number in
 * advantageNumbers that counts it: Slip's clues and secrets (p372, p384, p388)
 * and the files Extract File copies (p375).
 */
export const INTEL_NOTES = Object.freeze({ slip: "secrets", extractFile: "files" });

/** What an infiltrator who wins learns (p381): every Rating and goal, the standard characters' statistics and the special ones' code names. */
export const INFILTRATION_WIN = Object.freeze(["rating", "goal", "stats", "codeName"]);

/**
 * How many facts an information Advantage chosen `count` times reveals.
 * @param {string} type
 * @param {string} key
 * @param {number} count
 * @returns {number}
 */
export function intelPieces(type, key, count) {
	if (key === "revelation") return count;
	const numbers = advantageNumbers(type, key, count);
	return numbers.pieces ?? numbers.sites ?? numbers[INTEL_NOTES[key]] ?? 0;
}

/**
 * The facts an information Advantage may reveal in a conflict.
 * @param {string} type
 * @param {string} key
 * @returns {string[]}
 */
export const intelKinds = (type, key) => INTEL_ADVANTAGES[key]?.kinds[type] ?? [];

/**
 * @param {string[]|undefined} a
 * @param {string[]|undefined} b
 * @returns {boolean} Whether the two lists of UUIDs share one: whether any of a fact's knowers is among some.
 */
export const overlaps = (a, b) => (a ?? []).some((id) => (b ?? []).includes(id));

/** @returns {object} A blank `known` record. */
export function emptyKnown() {
	return { history: [], hq: [], ratings: Object.fromEntries(RATINGS.map((key) => [key, []])), characters: [] };
}

/**
 * A character's entry in the `known` record.
 * @param {object} known
 * @param {string} actor
 * @returns {object|undefined}
 */
const characterEntry = (known, actor) => (known?.characters ?? []).find((entry) => entry.actor === actor);

/**
 * The goals, turning points and Sites that count: only as many as the Ratings allow (p391–396).
 * @param {object} org
 */
function activeParts(org) {
	return {
		goals: (org.goals ?? []).slice(0, org.ratings?.goals ?? 0),
		turningPoints: (org.turningPoints ?? []).slice(0, org.ratings?.history ?? 0),
		sites: (org.sites ?? []).slice(0, org.ratings?.sites ?? 0)
	};
}

/** The awareness levels at which the public knows a facet of an organization: On Record and above (Table 6.20, p394). */
export const PUBLIC_LEVELS = Object.freeze(["recorded", "prominent", "renowned"]);

/**
 * What anyone with an interest in an organization knows from its Image (p394; M143). Each facet is On Record unless
 * the organization spends Image to change it. The goals facet makes its goals known; the Sites facet its Sites and
 * where they are; the leaders' and members' facets who they are (Q12): each such leader or member is known as one
 * learned would be, by profile, stat block and code name as their kind has them. Only secret and mysterious leaders and
 * members hide behind code names (p395). The methods facet has no fact of its own here. Ratings and history are never
 * public.
 * @param {Record<string, string>|undefined} image Each facet's awareness level; one not set is On Record.
 * @returns {string[]} Some of "goal", "site", "leaders" and "members".
 */
export function publicKinds(image) {
	const open = (facet) => PUBLIC_LEVELS.includes(imageLevelOrDefault(image?.[facet]));
	return [
		...(open("goals") ? ["goal"] : []),
		...(open("sites") ? ["site"] : []),
		...(open("leaders") ? ["leaders"] : []),
		...(open("members") ? ["members"] : [])
	];
}

/** The facts about an organization's people (p379–381): a profile, a stat block, a code name. */
const CHARACTER_FACTS = Object.freeze(["profile", "stats", "codeName"]);

/**
 * Whether a fact is public record (p394; M143): one publicKinds names. A Site's location goes with its Site.
 * @param {string[]} kinds publicKinds'.
 * @param {{kind: string, actor?: string}} fact
 * @param {{id: string, kind: string, leader?: boolean}[]} members
 * @returns {boolean}
 */
export function factIsPublic(kinds, fact, members) {
	if (fact.kind === "goal") return kinds.includes("goal");
	if (fact.kind === "site" || fact.kind === "location") return kinds.includes("site");
	if (CHARACTER_FACTS.includes(fact.kind)) {
		const member = members.find((entry) => entry.id === fact.actor);
		return Boolean(member) && kinds.includes(member.leader ? "leaders" : "members");
	}
	return false;
}

/**
 * The characters a fact about the organization's people can be about.
 * Player and special characters have profiles and code names; standard ones
 * (and animals) have stat blocks (p379–381).
 * @param {{id: string, kind: string}[]} members kind "agent", "special", "standard" or "animal".
 * @param {string} kind "profile", "stats" or "codeName".
 * @returns {string[]} Actor ids.
 */
function membersFor(members, kind) {
	const fits = {
		profile: (member) => member.kind === "agent" || member.kind === "special",
		stats: (member) => member.kind === "standard" || member.kind === "animal",
		codeName: (member) => member.kind === "special"
	}[kind];
	return members.filter(fits).map((member) => member.id);
}

/**
 * The facts of the kinds asked for that none of the knowers has found out yet.
 * A Site's location can only be found once it's known; when every Site has
 * been found, the next location found is the HQ's (p381). What the Image makes
 * public record is never hidden (p394; M143).
 * @param {object} org The organization's data: ratings, goals, turningPoints, sites, image and known.
 * @param {{id: string, kind: string, leader?: boolean}[]} members
 * @param {string[]} knowers
 * @param {string[]} kinds
 * @returns {{id: string, kind: string, index?: number, rating?: string, actor?: string}[]}
 */
export function hiddenFacts(org, members, knowers, kinds) {
	const want = new Set(kinds);
	const known = org.known ?? emptyKnown();
	const { goals, turningPoints, sites } = activeParts(org);
	const open = publicKinds(org.image);
	const facts = [];
	if (want.has("goal") && !open.includes("goal")) {
		goals.forEach((goal, index) => {
			if (!overlaps(goal.known, knowers)) facts.push({ id: `goal-${index}`, kind: "goal", index });
		});
	}
	if (want.has("history") && turningPoints.length && !overlaps(known.history, knowers)) facts.push({ id: "history", kind: "history" });
	if (want.has("rating")) {
		for (const rating of RATINGS) if (!overlaps(known.ratings?.[rating], knowers)) facts.push({ id: `rating-${rating}`, kind: "rating", rating });
	}
	// Public Sites are known, and found where they are, by everyone.
	const sitesOpen = open.includes("site");
	if (want.has("site") && !sitesOpen) {
		sites.forEach((site, index) => {
			if (!overlaps(site.known, knowers)) facts.push({ id: `site-${index}`, kind: "site", index });
		});
	}
	if (want.has("location")) {
		const unlocated = sitesOpen ? [] : sites.map((site, index) => ({ site, index }))
			.filter(({ site }) => overlaps(site.known, knowers) && !overlaps(site.located, knowers));
		for (const { index } of unlocated) facts.push({ id: `location-${index}`, kind: "location", index });
		const allFound = sitesOpen || sites.every((site) => overlaps(site.located, knowers));
		if (!unlocated.length && allFound && !overlaps(known.hq, knowers)) facts.push({ id: "hq", kind: "hq" });
	}
	for (const kind of ["profile", "stats", "codeName"]) {
		if (!want.has(kind)) continue;
		for (const actor of membersFor(members, kind)) {
			if (factIsPublic(open, { kind, actor }, members)) continue;
			if (!overlaps(characterEntry(known, actor)?.[kind], knowers)) facts.push({ id: `${kind}-${actor}`, kind, actor });
		}
	}
	return facts;
}

/**
 * Parse a fact id from hiddenFacts or knowledgeOf.
 * @param {string} id
 * @returns {{kind: string, index?: number, rating?: string, actor?: string}|null}
 */
export function parseFact(id) {
	const [kind, ...rest] = String(id).split("-");
	const ref = rest.join("-");
	if (!FACT_KINDS.includes(kind)) return null;
	if (kind === "history" || kind === "hq") return { kind };
	if (kind === "goal" || kind === "site" || kind === "location") {
		const index = Number(ref);
		return Number.isInteger(index) && index >= 0 ? { kind, index } : null;
	}
	if (kind === "rating") return RATINGS.includes(ref) ? { kind, rating: ref } : null;
	return ref ? { kind, actor: ref } : null;
}

/**
 * Add knowers to a list, once each.
 * @param {string[]|undefined} list
 * @param {string[]} knowers
 * @returns {string[]}
 */
const withKnowers = (list, knowers) => [...new Set([...(list ?? []), ...knowers])];

/**
 * A copy of an organization's intel fields to change, with every part of `known` there.
 * @param {object} org
 * @returns {{goals: object[], sites: object[], known: object}}
 */
function cloneIntel(org) {
	const known = { ...emptyKnown(), ...structuredClone(org.known ?? {}) };
	known.ratings = { ...emptyKnown().ratings, ...known.ratings };
	return { goals: structuredClone(org.goals ?? []), sites: structuredClone(org.sites ?? []), known };
}

/**
 * What an organization stores once the knowers have learned some facts. A
 * Site found out is found where it is too ("location and nature", p380).
 * @param {object} org The organization's stored data: goals, sites and known.
 * @param {string[]} knowers
 * @param {string[]} ids Fact ids.
 * @returns {{goals: object[], sites: object[], known: object}} The three fields to write whole.
 */
export function revealFacts(org, knowers, ids) {
	const { goals, sites, known } = cloneIntel(org);
	for (const fact of ids.map(parseFact).filter(Boolean)) {
		switch (fact.kind) {
			case "goal":
				if (goals[fact.index]) goals[fact.index].known = withKnowers(goals[fact.index].known, knowers);
				break;
			case "site":
			case "location":
				if (sites[fact.index]) {
					sites[fact.index].known = withKnowers(sites[fact.index].known, knowers);
					sites[fact.index].located = withKnowers(sites[fact.index].located, knowers);
				}
				break;
			case "history":
			case "hq":
				known[fact.kind] = withKnowers(known[fact.kind], knowers);
				break;
			case "rating":
				known.ratings[fact.rating] = withKnowers(known.ratings[fact.rating], knowers);
				break;
			default: {
				let entry = characterEntry(known, fact.actor);
				if (!entry) {
					entry = { actor: fact.actor, profile: [], stats: [], codeName: [] };
					known.characters.push(entry);
				}
				entry[fact.kind] = withKnowers(entry[fact.kind], knowers);
			}
		}
	}
	return { goals, sites, known };
}

/**
 * What an organization stores once the GC has wiped a fact from everyone's
 * knowledge. Forgetting a Site forgets where it is too.
 * @param {object} org
 * @param {string} id
 * @returns {{goals: object[], sites: object[], known: object}}
 */
export function forgetFact(org, id) {
	const { goals, sites, known } = cloneIntel(org);
	const fact = parseFact(id);
	if (!fact) return { goals, sites, known };
	if (fact.kind === "goal" && goals[fact.index]) goals[fact.index].known = [];
	if (fact.kind === "site" && sites[fact.index]) Object.assign(sites[fact.index], { known: [], located: [] });
	if (fact.kind === "location" && sites[fact.index]) sites[fact.index].located = [];
	if (fact.kind === "history" || fact.kind === "hq") known[fact.kind] = [];
	if (fact.kind === "rating") known.ratings[fact.rating] = [];
	const entry = fact.actor ? characterEntry(known, fact.actor) : null;
	if (entry) entry[fact.kind] = [];
	return { goals, sites, known };
}

/**
 * The Sites a Relocate can move out of the knowers' sight (p380): those
 * they've found, else any of them.
 * @param {object} org
 * @param {string[]} knowers
 * @returns {number[]} Site indexes, found ones first.
 */
export function relocateChoices(org, knowers) {
	const { sites } = activeParts(org);
	const indexes = sites.map((_, index) => index);
	const found = indexes.filter((index) => overlaps(sites[index].located, knowers));
	return [...found, ...indexes.filter((index) => !found.includes(index))];
}

/**
 * The Sites after a Relocate (p380): the knowers no longer know where the
 * moved ones are, though they still know they exist.
 * @param {object[]} sites
 * @param {string[]} knowers
 * @param {number[]} indexes
 * @returns {object[]}
 */
export function relocateSites(sites, knowers, indexes) {
	return structuredClone(sites ?? []).map((site, index) => (indexes.includes(index)
		? { ...site, located: (site.located ?? []).filter((id) => !knowers.includes(id)) }
		: site));
}

/**
 * What's known about an organization: each fact someone knows, with who
 * knows it. With `knowers`, only what they know, and only they are named.
 * What its Image makes public record is known to everyone (p394; M143): such an
 * entry is marked `public`, with no knowers, and a public leader's or member's facts are "public" in place of knowers
 * (`profile: "public"` and so on).
 * @param {object} org
 * @param {{id: string, kind: string, leader?: boolean}[]} members
 * @param {string[]|null} [knowers] Null for everyone.
 * @returns {{ratings: object[], goals: object[], history: string[]|null, sites: object[], hq: string[]|null, characters: object[],
 *   empty: boolean, learned: boolean}} `learned`: something beyond the public record is known.
 */
export function knowledgeOf(org, members, knowers = null) {
	const known = org.known ?? emptyKnown();
	const { goals, turningPoints, sites } = activeParts(org);
	const open = publicKinds(org.image);
	const who = (list) => {
		const ids = (list ?? []).filter((id) => !knowers || knowers.includes(id));
		return ids.length ? ids : null;
	};
	const ratings = RATINGS.map((key) => ({ key, id: `rating-${key}`, knowers: who(known.ratings?.[key]) })).filter((entry) => entry.knowers);
	const goalList = goals.map((goal, index) => (open.includes("goal")
		? { index, id: `goal-${index}`, knowers: null, public: true }
		: { index, id: `goal-${index}`, knowers: who(goal.known) })).filter((entry) => entry.public || entry.knowers);
	const siteList = sites.map((site, index) => (open.includes("site")
		? { index, id: `site-${index}`, knowers: null, located: null, public: true }
		: { index, id: `site-${index}`, knowers: who(site.known), located: who(site.located) }))
		.filter((entry) => entry.public || entry.knowers || entry.located);
	const memberIds = new Set(members.map((member) => member.id));
	const byActor = new Map((known.characters ?? []).filter((entry) => memberIds.has(entry.actor)).map((entry) => [entry.actor, {
		actor: entry.actor,
		profile: who(entry.profile),
		stats: who(entry.stats),
		codeName: who(entry.codeName)
	}]));
	// Public leaders and members, known as learned ones are (p394–395; Q12).
	for (const kind of CHARACTER_FACTS) {
		for (const actor of membersFor(members, kind)) {
			if (!factIsPublic(open, { kind, actor }, members)) continue;
			const entry = byActor.get(actor) ?? { actor, profile: null, stats: null, codeName: null };
			byActor.set(actor, { ...entry, [kind]: "public" });
		}
	}
	const characters = [...byActor.values()].filter((entry) => entry.profile || entry.stats || entry.codeName);
	const history = turningPoints.length ? who(known.history) : null;
	const hq = who(known.hq);
	const learned = ratings.length > 0 || goalList.some((entry) => !entry.public) || Boolean(history)
		|| siteList.some((entry) => !entry.public) || Boolean(hq)
		|| characters.some((entry) => CHARACTER_FACTS.some((kind) => entry[kind] && entry[kind] !== "public"));
	return {
		ratings,
		goals: goalList,
		history,
		sites: siteList,
		hq,
		characters,
		empty: !ratings.length && !goalList.length && !history && !siteList.length && !hq && !characters.length,
		learned
	};
}

// ---------- Effects that outlast a conflict ----------

/**
 * Effects that end with the mission (p375, p379): and a conflict's bar on trying again, which a Prey's win at a
 * brainwashing, hack or infiltration sets (p372, p376, p381).
 */
export const MISSION_EFFECTS = Object.freeze(["silhouette", "conspiracy", "accessPoint", "freeTime", "barred", "cracked", "converted", "spurned"]);

/**
 * A spurned seduction's lock (p390; M123): the Prey who won it is `by`, the Predator side's characters `against`.
 * @param {string} type
 * @param {"predator"|"prey"|null} winner
 * @param {{predator: string[], prey: string[]}} parties
 * @returns {object|null} The effect, without an id.
 */
export function spurnedEffect(type, winner, { predator, prey }) {
	if (type !== "seduction" || winner !== "prey" || !predator?.length || !prey?.length) return null;
	return { kind: "spurned", by: prey, against: predator };
}

/**
 * Whether a spurned seduction holds a character's disposition toward another where it is (p390): for the rest of the
 * mission, the Prey's toward the Predator may not rise in any way.
 * @param {object[]} effects
 * @param {string} prey The character whose disposition it is, as a UUID.
 * @param {string} predator The one it's toward, as a UUID.
 * @returns {boolean}
 */
export const spurnedCap = (effects, prey, predator) => (effects ?? []).some((entry) => entry.kind === "spurned"
	&& (entry.by ?? []).includes(prey) && (entry.against ?? []).includes(predator));

/**
 * Every effect: a back door stays until the GC clears it or a system purge does (p376), and an invader keeps control
 * of a system they hacked until its owner hacks it back (p376).
 */
export const EFFECT_KINDS = Object.freeze(["backDoor", "control", "altered", ...MISSION_EFFECTS]);

/** Effects only the GC sees: a brainwashed character doesn't know their memories were altered (p370). */
export const SECRET_EFFECTS = Object.freeze(["altered"]);

/** The conflicts a Prey's win bars the Predator from trying again this mission (p372, p376, p381, p384, p390). */
export const BARRING_CONFLICTS = Object.freeze(["brainwashing", "hacking", "infiltration", "interrogation", "seduction"]);

/** The reason a manhunt ends when its publicity reaches the limit (p384), as module/actions/conflict/endings.js gives it. */
export const CALLED_OFF = "spycraft.conflict.calledOff";

/** The conflicts barred between the same characters: the Prey by the Predator's side (p372, p384, p390). */
const PERSONAL_BARS = Object.freeze(["brainwashing", "interrogation", "seduction"]);

/**
 * The bar a finished conflict sets on trying again this mission, if the Prey won one that sets one:
 * - a brainwashing: the Prey can't be brainwashed by the Predator or anyone of their group (p372);
 * - a hack: the invader is locked out of that system (p376);
 * - an infiltration: the infiltrator can't infiltrate that organization again (p381);
 * - an interrogation: the interrogator can't interrogate the Prey again (p384);
 * - a seduction: the Predator can't seduce the Prey again (p390).
 * @param {string} type
 * @param {"predator"|"prey"|null} winner The winning role.
 * @param {object} parties
 * @param {string[]} parties.predator The Predator side's characters.
 * @param {string[]} parties.prey The Prey side's characters.
 * @param {string} [parties.system] A hack's system.
 * @param {string} [parties.organization] An infiltrated organization's UUID.
 * @param {string} [reason] Why it ended: a manhunt called off for its publicity (CALLED_OFF) bars its Predator from
 *   starting any manhunt this mission (p384; M123).
 * @param {{scene?: number|null}} [options] scene: the scene now, which a manhunt's Prey escapes for (p388; M159).
 * @returns {object|null} The effect, without an id.
 */
export function conflictBar(type, winner, { predator, prey, system = "", organization = "" }, reason = "", { scene = null } = {}) {
	if (type === "manhunt") {
		if (winner !== "prey" || !predator?.length) return null;
		if (reason === CALLED_OFF) return { kind: "barred", conflict: type, by: [], against: predator, any: true };
		// A Prey who wins a manhunt otherwise can't be found for the rest of the scene, by anyone (p388; M159).
		return Number.isFinite(scene) && prey?.length ? { kind: "barred", conflict: type, by: prey, against: predator, scene } : null;
	}
	if (winner !== "prey" || !BARRING_CONFLICTS.includes(type) || !predator?.length) return null;
	if (PERSONAL_BARS.includes(type)) return prey?.length ? { kind: "barred", conflict: type, by: prey, against: predator } : null;
	if (type === "hacking") return system ? { kind: "barred", conflict: type, by: prey ?? [], against: predator, system } : null;
	return organization ? { kind: "barred", conflict: type, by: [organization], against: predator, organization } : null;
}

/**
 * Every bar a finished conflict sets (p372–390): conflictBar's, and for a manhunt called off for its publicity the
 * scene-long escape as well, since that's a Prey's win too (p384, p388).
 * @param {string} type
 * @param {"predator"|"prey"|null} winner
 * @param {object} parties As for conflictBar.
 * @param {string} [reason]
 * @param {{scene?: number|null}} [options]
 * @returns {object[]} The effects, without ids.
 */
export function conflictBars(type, winner, parties, reason = "", options = {}) {
	const bar = conflictBar(type, winner, parties, reason, options);
	const bars = bar ? [bar] : [];
	if (type === "manhunt" && reason === CALLED_OFF) {
		const escape = conflictBar(type, winner, parties, "", options);
		if (escape) bars.push(escape);
	}
	return bars;
}

/**
 * The bar, if any, on a new conflict between these sides this mission (p372, p376, p381), or this scene (p388).
 * @param {object[]} effects
 * @param {string} type
 * @param {object} parties As for conflictBar.
 * @param {{scene?: number|null}} [options] The scene now.
 * @returns {object|null}
 */
export function barredBy(effects, type, { predator, prey, system = "", organization = "" }, { scene = null } = {}) {
	return (effects ?? []).find((entry) => {
		if (entry.kind !== "barred" || entry.conflict !== type) return false;
		// A manhunt's Prey who escaped can't be found by anyone for the rest of that scene (p388; M159).
		if (entry.scene != null) return entry.scene === scene && overlaps(entry.by, prey);
		if (!overlaps(entry.against, predator)) return false;
		// A manhunt called off bars its Predator from hunting anyone (p384).
		if (entry.any) return true;
		if (PERSONAL_BARS.includes(type)) return overlaps(entry.by, prey);
		if (type === "hacking") return Boolean(system) && entry.system === system;
		return Boolean(organization) && entry.organization === organization;
	}) ?? null;
}

/**
 * What an interrogation the Predator won leaves for the rest of the mission (p384): a later interrogation of the same
 * Prey by the same Predator starts 2 lower.
 * @param {string} type
 * @param {"predator"|"prey"|null} winner
 * @param {{predator: string[], prey: string[]}} parties
 * @returns {object|null} The effect, without an id.
 */
export function crackedEffect(type, winner, { predator, prey }) {
	if (type !== "interrogation" || winner !== "predator" || !predator?.length || !prey?.length) return null;
	return { kind: "cracked", by: predator, against: prey };
}

/**
 * Whether the Predator cracked this Prey in an earlier interrogation this mission (p384).
 * @param {object[]} effects
 * @param {{predator: string[], prey: string[]}} parties
 * @returns {boolean}
 */
export const crackedBefore = (effects, { predator, prey }) => (effects ?? [])
	.some((entry) => entry.kind === "cracked" && overlaps(entry.by, predator) && overlaps(entry.against, prey));

/**
 * The control an invader wins over a system by winning a hack against it (p376): its core commands at will, until
 * its owner hacks it back with the roles reversed.
 * @param {"predator"|"prey"|null} winner
 * @param {object} parties
 * @param {string[]} parties.predator The invader's characters.
 * @param {string} parties.system The system's key.
 * @param {string} [parties.computer] The computer item's UUID, when the system is one.
 * @returns {object|null} The effect, without an id.
 */
export function hackControl(winner, { predator, system, computer = "" }) {
	if (winner !== "predator" || !predator?.length || !system) return null;
	return { kind: "control", by: predator, system, computer };
}

/**
 * The effects left once a hack's winner holds the system (p376): a Predator's win takes the control others had of it,
 * and a Prey who wins back a system someone controlled takes it from them.
 * @param {object[]} effects
 * @param {"predator"|"prey"|null} winner
 * @param {object} parties
 * @param {string[]} parties.predator
 * @param {string[]} parties.prey
 * @param {string} parties.system
 * @returns {object[]}
 */
export function controlSettled(effects, winner, { predator, prey, system }) {
	return (effects ?? []).filter((entry) => {
		if (entry.kind !== "control" || entry.system !== system) return true;
		if (winner === "predator") return false;
		// The defender held the system off: the invader's own control, if they had it from before, goes.
		if (winner === "prey") return !overlaps(entry.by, predator) || overlaps(entry.by, prey);
		return true;
	});
}

/**
 * The effects left once a system purge cleans a computer (p376): the back doors in it are gone.
 * @param {object[]} effects
 * @param {string[]} systems The keys the computer goes by.
 * @returns {object[]}
 */
export const purgedEffects = (effects, systems) => (effects ?? []).filter((entry) => !(entry.kind === "backDoor" && (systems ?? []).includes(entry.system)));

/**
 * The effects left once a scene ends (p388; M159): the bars that lasted only that scene are gone.
 * @param {object[]} effects
 * @returns {object[]}
 */
export const sceneBarsEnded = (effects) => (effects ?? []).filter((entry) => !(entry.kind === "barred" && entry.scene != null));

/**
 * Who holds a computer from its owner (p376; M159): an invader who won a hack against it, until its owner hacks it back
 * (controlSettled). Null when nobody does, or when the owner's own side holds it.
 * @param {object[]} effects
 * @param {string} computer The computer item's UUID.
 * @param {string[]} owners The owner's character and organization, by UUID.
 * @returns {object|null} The control effect.
 */
export const heldFromOwner = (effects, computer, owners) => (effects ?? []).find((entry) => entry.kind === "control"
	&& Boolean(computer) && entry.computer === computer && !overlaps(entry.by, owners)) ?? null;

/**
 * The systems a user's characters control (p376).
 * @param {object[]} effects
 * @param {string[]|null} knowers Null for everyone.
 * @returns {object[]}
 */
export const controlsOf = (effects, knowers) => (effects ?? [])
	.filter((entry) => entry.kind === "control" && (!knowers || overlaps(entry.by, knowers)));

/**
 * The Access Point a hacker holds into an organization's system this mission (p379), if any hours are left on it.
 * @param {object[]} effects
 * @param {string[]} predator The hacker's knowers.
 * @param {string} organization The organization's UUID.
 * @returns {object|null}
 */
export function accessPointFor(effects, predator, organization) {
	if (!organization) return null;
	return (effects ?? []).find((entry) => entry.kind === "accessPoint" && entry.organization === organization
		&& overlaps(entry.by, predator) && (entry.hours ?? 0) > 0) ?? null;
}

/**
 * The hours left on an Access Point once a hack has used some of them (p379).
 * @param {number} hours
 * @param {number} seconds The hacking time spent.
 * @returns {number} Hours, to the minute.
 */
export const accessPointLeft = (hours, seconds) => Math.max(0, Math.round((Number(hours) || 0) * 60 - (Number(seconds) || 0) / 60) / 60);

/**
 * The Conspiracy that turned a character this mission (p379), if one did: they stay neutral, and out of any combat or
 * chase on the organization's behalf.
 * @param {object[]} effects
 * @param {string} uuid
 * @returns {object|null}
 */
export const turnedBy = (effects, uuid) => (wonOverBy(effects, uuid) ? null
	: (effects ?? []).find((entry) => entry.kind === "conspiracy" && (entry.turned ?? []).includes(uuid)) ?? null);

/**
 * The Conspiracy that won a character over this mission (p379; M123), if one did: one already neutral to both sides,
 * now Friendly toward the Predator and Unfriendly toward the organization, who joins the Predator in combats and chases.
 * @param {object[]} effects
 * @param {string} uuid
 * @returns {object|null}
 */
export const wonOverBy = (effects, uuid) => (effects ?? []).find((entry) => entry.kind === "conspiracy" && (entry.won ?? []).includes(uuid)) ?? null;

/**
 * The characters Conspiracies won over for any of these agents (p379; M123), to join their side in a chase.
 * @param {object[]} effects
 * @param {string[]} agents The side's characters, as UUIDs.
 * @returns {string[]}
 */
export const wonOverFor = (effects, agents) => [...new Set((effects ?? [])
	.filter((entry) => entry.kind === "conspiracy" && overlaps(entry.by, agents)).flatMap((entry) => entry.won ?? []))];

/**
 * Free Time's Bluff check for coming back late (p379): DC 20 + 4 × the organization's Goals Rating.
 * @param {number} goals
 * @returns {number}
 */
export const freeTimeDc = (goals) => 20 + 4 * Math.max(0, Math.trunc(Number(goals) || 0));

/**
 * Who may open each character's sheet once its stat block is known
 * (p379–381): every player one of whose knowers learned it.
 * @param {object[]} characters The organization's known characters ({actor, stats}).
 * @param {Record<string, string[]>} knowersByUser Each player's knowers, by user id.
 * @returns {Record<string, string[]>} User ids by actor id, for every character listed.
 */
export function statBlockReaders(characters, knowersByUser) {
	return Object.fromEntries((characters ?? []).map((entry) => [
		entry.actor,
		Object.entries(knowersByUser ?? {}).filter(([, knowers]) => overlaps(entry.stats, knowers)).map(([user]) => user)
	]));
}

/**
 * The ownership changes that let the readers open a sheet, and take it back
 * from those who no longer know it. Readers who could already see it are
 * left alone; those it was opened for remember their level before.
 * @param {Record<string, number>} ownership The actor's ownership.
 * @param {{user: string, prior: number|null}[]} shared Who it was opened for.
 * @param {string[]} readers
 * @param {number} level The level that lets a player open it.
 * @returns {{ownership: Record<string, number|null>, shared: {user: string, prior: number|null}[]}|null} Null if nothing changes;
 *   a null level removes the user's entry.
 */
export function statBlockAccess(ownership, shared, readers, level) {
	const changes = {};
	const kept = [];
	for (const entry of shared ?? []) {
		if (readers.includes(entry.user)) kept.push(entry);
		else changes[entry.user] = entry.prior;
	}
	const current = (user) => ownership?.[user] ?? ownership?.default ?? 0;
	for (const user of readers) {
		if (kept.some((entry) => entry.user === user) || current(user) >= level) continue;
		kept.push({ user, prior: ownership?.[user] ?? null });
		changes[user] = level;
	}
	return Object.keys(changes).length ? { ownership: changes, shared: kept } : null;
}

/**
 * What a finished hack leaves behind (p375): the invader's back door in the
 * defender's computer, which a later hack starts 1 above; and the defender's
 * silhouettes of the invader, +1 each with hacking checks against them for
 * the rest of the mission.
 * @param {object} setup The hack's setup: backDoor and silhouettes.
 * @param {object} sides
 * @param {string[]} sides.predator The invader's characters.
 * @param {string[]} sides.prey The defender's characters.
 * @param {string} sides.system The defender's computer (systemKey).
 * @returns {object[]} Effects, without ids.
 */
export function hackCarryOvers(setup, { predator, prey, system }) {
	const effects = [];
	if (Number.isFinite(setup?.backDoor) && predator.length && system) {
		effects.push({ kind: "backDoor", by: predator, system, lead: setup.backDoor });
	}
	const silhouettes = Math.max(0, Math.trunc(setup?.silhouettes ?? 0));
	if (silhouettes && prey.length && predator.length) effects.push({ kind: "silhouette", by: prey, against: predator, count: silhouettes });
	return effects;
}

/**
 * The effects left once a hack ends, before what it leaves is added (p375):
 * the defender's silhouettes of the invader give way to the hack's own count,
 * which started from them and may have been wiped out, and an earlier back
 * door the defender wiped out is gone.
 * @param {object[]} effects
 * The back door wiped out is the one the hack started from: the invader's in the defender's computer, or, with none
 * there, theirs under the key the computer went by before (`legacy`; module/actions/conflict/setup.js carryIntoHack).
 * @param {object} setup The hack's setup.
 * @param {object} sides As for hackCarryOvers.
 * @param {string} [sides.legacy] The key the defender's computer went by before (legacySystemKey).
 * @returns {object[]}
 */
export function hackSettled(effects, setup, { predator, prey, system, legacy = "" }) {
	const list = effects ?? [];
	const doorIn = (key) => (entry) => entry.kind === "backDoor" && entry.system === key && overlaps(entry.by, predator);
	const wiped = !setup?.priorBackDoorWiped ? null : !legacy || list.some(doorIn(system)) ? system : legacy;
	return list.filter((entry) => {
		if (entry.kind === "silhouette") return !(overlaps(entry.by, prey) && overlaps(entry.against, predator));
		if (wiped && doorIn(wiped)(entry)) return false;
		return true;
	});
}

/**
 * The effects once one more is added. A side keeps one back door in a
 * computer, the lowest; a silhouette replaces the count the same defender
 * had of the same invader.
 * @param {object[]} effects
 * @param {object} effect
 * @returns {object[]}
 */
export function addEffect(effects, effect) {
	const list = [...(effects ?? [])];
	if (effect.kind === "backDoor") {
		const same = list.findIndex((entry) => entry.kind === "backDoor" && entry.system === effect.system && overlaps(entry.by, effect.by));
		if (same >= 0) {
			if (list[same].lead <= effect.lead) return list;
			list.splice(same, 1);
		}
	}
	// One record of altered memories a brainwasher and Prey: the latest, at the higher DC (p370).
	if (effect.kind === "altered") {
		const same = list.findIndex((entry) => entry.kind === "altered" && overlaps(entry.by, effect.by) && overlaps(entry.against, effect.against));
		if (same >= 0) {
			const [old] = list.splice(same, 1);
			return [...list, { ...effect, dc: Math.max(old.dc ?? 0, effect.dc ?? 0) }];
		}
	}
	if (effect.kind === "silhouette") {
		const same = list.findIndex((entry) => entry.kind === "silhouette" && overlaps(entry.by, effect.by) && overlaps(entry.against, effect.against));
		if (same >= 0) list.splice(same, 1);
	}
	return [...list, effect];
}

/**
 * The back door an invader has in a computer, from an earlier hack (p371, p375).
 * @param {object[]} effects
 * @param {string[]} predator The invader's characters.
 * @param {string} system
 * @returns {number|null} The lowest Lead one was left at, or null.
 */
export function priorBackDoor(effects, predator, system) {
	const leads = (effects ?? []).filter((entry) => entry.kind === "backDoor" && entry.system === system && overlaps(entry.by, predator))
		.map((entry) => entry.lead);
	return leads.length ? Math.min(...leads) : null;
}

/**
 * The silhouettes a defender has made of an invader this mission (p375).
 * @param {object[]} effects
 * @param {string[]} prey The defender's characters.
 * @param {string[]} predator The invader's characters.
 * @returns {number}
 */
export function carriedSilhouettes(effects, prey, predator) {
	return (effects ?? []).filter((entry) => entry.kind === "silhouette" && overlaps(entry.by, prey) && overlaps(entry.against, predator))
		.reduce((sum, entry) => sum + (entry.count ?? 0), 0);
}

/**
 * The effects left when a new mission starts: those that last a mission end (p375, p379).
 * @param {object[]} effects
 * @returns {object[]}
 */
export const missionOver = (effects) => (effects ?? []).filter((entry) => !MISSION_EFFECTS.includes(entry.kind));
