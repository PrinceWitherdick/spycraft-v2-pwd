/**
 * M143: conflicts and organizations. A Raid's escape (p380), a seduction favor's time (p390), a Profile's two checks
 * (p387), what the public knows of an organization (p394), what each Site serves (p395–396), the time each side gives
 * a round (p370–389), the Agency's growth (p397) and an interrogation act's exposure (p383, p438).
 */
import { describe, expect, it } from "vitest";
import { STRATEGIES } from "../../module/rules/conflict-strategies.js";
import { raidEnding, raidPending } from "../../module/rules/conflict-scenes.js";
import { callToAction, involvementFacts, stageActions } from "../../module/rules/conflict-view.js";
import {
	INVOLVEMENT,
	PROMPT_CHECKS,
	actInfraction,
	applyAdvantages,
	demandFavor,
	favorSeconds,
	favorTimed,
	involvement,
	promptCheck,
	roundLength
} from "../../module/rules/conflicts.js";
import { PUBLIC_LEVELS, emptyKnown, factIsPublic, hiddenFacts, knowledgeOf, publicKinds, revealFacts } from "../../module/rules/intel.js";
import { EXPOSURE } from "../../module/rules/mission.js";
import { GROWTH_DAYS, IMAGE_LEVELS, SITES, growableRatings, growthDue } from "../../module/rules/organizations.js";
import { HOUSING_SITES, siteCategories, siteServes, weaponRequestKind } from "../../module/rules/site-requests.js";
import { WEAPON_CATEGORIES } from "../../module/rules/weapons.js";

/** A two-sided conflict, the Predator on side a. */
const conflict = (type, extra = {}) => ({
	type,
	status: "active",
	lead: 5,
	round: 1,
	predator: "a",
	paused: 0,
	haste: 0,
	sides: { a: { covers: [], stats: {} }, b: { covers: [], stats: {} } },
	setup: {},
	strategies: { a: "", b: "" },
	...extra
});

const DAY = 86400;
const HOUR = 3600;
const MINUTE = 60;

describe("a Raid's escape (p380)", () => {
	it("ends with nobody winning when the Predator gets out, and in the Prey's win when caught (Q11)", () => {
		expect(raidEnding(false)).toEqual({ winner: null, reason: "escaped" });
		expect(raidEnding(true)).toEqual({ winner: "prey", reason: "caught" });
	});

	it("holds an active infiltration until it's settled", () => {
		expect(raidPending(conflict("infiltration", { raid: { status: "pending", round: 1 } }))).toBe(true);
		expect(raidPending(conflict("infiltration", { raid: { status: "over", round: 1 } }))).toBe(false);
		expect(raidPending(conflict("infiltration", { status: "ended", raid: { status: "pending" } }))).toBe(false);
		expect(raidPending(conflict("infiltration"))).toBe(false);
	});

	it("gives the GC Escaped and Caught in place of the next round, and players a wait", () => {
		const facts = { stage: "next", isGM: true, sides: {}, raid: true };
		expect(callToAction(facts).key).toBe("spycraft.conflict.cta.settleRaid");
		expect(callToAction({ ...facts, isGM: false }).key).toBe("spycraft.conflict.cta.waitingRaid");
		const actions = stageActions(facts).map((button) => button.action);
		expect(actions).toEqual(expect.arrayContaining(["raidEscaped", "raidCaught"]));
		expect(actions).not.toContain("nextRound");
		expect(stageActions({ ...facts, raid: false }).map((button) => button.action)).toContain("nextRound");
	});
});

describe("a seduction favor's time (p390, Table 6.17 **)", () => {
	const TIMED = ["showOfGoodFaith", "hardSell", "weHadSomeGoodTimes", "itsNotYouItsMe", "tellMeMore"];

	it("is marked on the five Strategies the table marks", () => {
		expect(STRATEGIES.filter((row) => row.favorTime).map((row) => row.key).sort()).toEqual([...TIMED].sort());
	});

	it("goes with a favor won by a side whose Strategy is marked", () => {
		const won = conflict("seduction", { strategies: { a: "hardSell", b: "tellMeMore" } });
		expect(favorTimed(won, "a")).toBe(true);
		expect(favorTimed({ ...won, strategies: { a: "wineAndDine", b: "" } }, "a")).toBe(false);
		// Only a seduction's favors take time.
		expect(favorTimed({ ...won, type: "interrogation" }, "a")).toBe(false);
		const next = applyAdvantages(won, { winner: "predator", choices: { favor: 1 } }).conflict;
		expect(next.sides.a.favors).toEqual([expect.objectContaining({ timed: true, round: 1 })]);
		const plain = applyAdvantages({ ...won, strategies: { a: "wineAndDine", b: "" } }, { winner: "predator", choices: { favor: 1 } }).conflict;
		expect(plain.sides.a.favors[0].timed).toBeUndefined();
	});

	it("adds the minutes the favor takes to the round it's called in, and keeps them if the length is worked out again", () => {
		expect(favorSeconds({ timed: true }, 30)).toBe(30 * MINUTE);
		expect(favorSeconds({}, 30)).toBe(0);
		expect(favorSeconds({ timed: true }, -5)).toBe(0);
		const owed = conflict("seduction", { duration: 2 * HOUR, sides: { a: { favors: [{ penalty: 4, round: 1, timed: true }] }, b: {} } });
		const result = demandFavor(owed, "a", { minutes: 45 });
		expect(result.seconds).toBe(45 * MINUTE);
		expect(result.conflict.duration).toBe(2 * HOUR + 45 * MINUTE);
		expect(result.conflict.favorTime).toEqual({ round: 1, seconds: 45 * MINUTE });
		// The round's length read again after the reveal keeps the favor's time, and the next round's doesn't.
		expect(roundLength(result.conflict, { predatorStrategy: "wineAndDine" })).toBe(2 * HOUR + 45 * MINUTE);
		expect(roundLength({ ...result.conflict, round: 2 }, { predatorStrategy: "wineAndDine" })).toBe(2 * HOUR);
		// A favor that isn't marked adds nothing.
		const untimed = demandFavor({ ...owed, sides: { a: { favors: [{ penalty: 4, round: 1 }] }, b: {} } }, "a", { minutes: 45 });
		expect(untimed.seconds).toBe(0);
		expect(untimed.conflict.duration).toBe(2 * HOUR);
	});
});

describe("a Profile's check (p387)", () => {
	it("is Investigation/Canvass Area or Search/Perception, the roller's pick", () => {
		expect(PROMPT_CHECKS.profile.map((entry) => `${entry.skill}/${entry.check}`)).toEqual(["investigation/canvassArea", "search/perception"]);
		expect(promptCheck("profile", 1)).toEqual({ skill: "search", check: "perception", attribute: null });
		expect(promptCheck("profile", "0").check).toBe("canvassArea");
		expect(promptCheck("profile", 7).check).toBe("canvassArea");
		expect(promptCheck("trace")).toEqual({ skill: "computers", check: null, attribute: "int" });
		expect(promptCheck("conspiracy").skill).toBe("impress");
		expect(promptCheck("crisis")).toBeNull();
	});
});

describe("what the public knows of an organization (p394)", () => {
	const SECRET = { goals: "secretive", methods: "secretive", leaders: "secretive", members: "secretive", sites: "secretive" };
	const MEMBERS = [{ id: "boss", kind: "special", leader: true }, { id: "fixer", kind: "special", leader: false }, { id: "goon", kind: "standard" }];
	const ME = ["Actor.me"];
	const org = (image) => ({
		ratings: { goals: 2, history: 1, image: 2, sites: 2, tools: 3 },
		goals: [{ key: "anarchy", means: "" }, { key: "conquest", means: "" }],
		turningPoints: [{ key: "allies", check: "", details: "" }],
		sites: [{ key: "armory", name: "" }, { key: "harbor", name: "" }],
		image,
		known: emptyKnown()
	});
	const ids = (facts) => facts.map((fact) => fact.id);

	it("is every facet On Record, Prominent or Renowned, as each starts On Record", () => {
		expect(PUBLIC_LEVELS).toEqual(["recorded", "prominent", "renowned"]);
		for (const level of Object.keys(IMAGE_LEVELS)) expect(Object.keys(IMAGE_LEVELS)).toContain(level);
		expect(publicKinds(undefined)).toEqual(["goal", "site", "leaders", "members"]);
		expect(publicKinds(SECRET)).toEqual([]);
		expect(publicKinds({ ...SECRET, goals: "renowned", members: "prominent" })).toEqual(["goal", "members"]);
		expect(publicKinds({ ...SECRET, sites: "mysterious", leaders: "recorded" })).toEqual(["leaders"]);
	});

	it("makes who public leaders and members are known, not just their code names (p394–395; Q12)", () => {
		const kinds = publicKinds({ ...SECRET, leaders: "recorded" });
		expect(factIsPublic(kinds, { kind: "codeName", actor: "boss" }, MEMBERS)).toBe(true);
		expect(factIsPublic(kinds, { kind: "profile", actor: "boss" }, MEMBERS)).toBe(true);
		expect(factIsPublic(kinds, { kind: "codeName", actor: "fixer" }, MEMBERS)).toBe(false);
		expect(factIsPublic(kinds, { kind: "stats", actor: "goon" }, MEMBERS)).toBe(false);
		const members = publicKinds({ ...SECRET, members: "prominent" });
		expect(factIsPublic(members, { kind: "profile", actor: "fixer" }, MEMBERS)).toBe(true);
		expect(factIsPublic(members, { kind: "stats", actor: "goon" }, MEMBERS)).toBe(true);
		expect(factIsPublic(members, { kind: "profile", actor: "boss" }, MEMBERS)).toBe(false);
		expect(factIsPublic(publicKinds({}), { kind: "rating", rating: "tools" }, MEMBERS)).toBe(false);
	});

	it("is never a hidden fact, but the Ratings and history stay hidden", () => {
		const all = ["goal", "history", "rating", "site", "location", "codeName", "profile", "stats"];
		const open = ids(hiddenFacts(org({}), MEMBERS, ME, all));
		expect(open.filter((id) => /^(goal|site|location|codeName|profile|stats)-/.test(id))).toEqual([]);
		expect(open).toEqual(expect.arrayContaining(["history", "rating-goals", "rating-tools"]));
		// Every Site found, the next location to find is the HQ (p381).
		expect(open).toContain("hq");
		const hidden = ids(hiddenFacts(org(SECRET), MEMBERS, ME, all));
		expect(hidden).toEqual(expect.arrayContaining(["goal-0", "goal-1", "site-0", "codeName-boss", "codeName-fixer"]));
		expect(hidden).not.toContain("hq");
		// Only the leaders' facet On Record: the boss is known, the fixer and the goon aren't.
		const leaders = ids(hiddenFacts(org({ ...SECRET, leaders: "recorded" }), MEMBERS, ME, ["codeName", "profile", "stats"]));
		expect(leaders).toEqual(["profile-fixer", "stats-goon", "codeName-fixer"]);
	});

	it("is known to everyone, marked public, while what's learned is still each knower's", () => {
		const data = { ...org({ ...SECRET, goals: "recorded", leaders: "prominent" }) };
		Object.assign(data, revealFacts(data, ["Actor.other"], ["site-1", "rating-tools"]));
		const mine = knowledgeOf(data, MEMBERS, ME);
		expect(mine.goals.map((entry) => entry.public)).toEqual([true, true]);
		expect(mine.characters).toEqual([{ actor: "boss", profile: "public", stats: null, codeName: "public" }]);
		const prominent = knowledgeOf(org({ ...SECRET, members: "prominent" }), MEMBERS, ME);
		expect(prominent.characters).toEqual([
			{ actor: "fixer", profile: "public", stats: null, codeName: "public" },
			{ actor: "goon", profile: null, stats: "public", codeName: null }
		]);
		expect(prominent.learned).toBe(false);
		expect(mine.sites).toEqual([]);
		expect(mine.ratings).toEqual([]);
		expect(mine.empty).toBe(false);
		expect(mine.learned).toBe(false);
		const theirs = knowledgeOf(data, MEMBERS, ["Actor.other"]);
		expect(theirs.learned).toBe(true);
		expect(theirs.sites.map((entry) => entry.id)).toEqual(["site-1"]);
		// Nothing public and nothing learned: nothing to show.
		expect(knowledgeOf(org(SECRET), MEMBERS, ME).empty).toBe(true);
	});

	it("lists public Sites as found where they are", () => {
		const view = knowledgeOf(org({ ...SECRET, sites: "renowned" }), MEMBERS, ME);
		expect(view.sites.map((entry) => [entry.id, entry.public])).toEqual([["site-0", true], ["site-1", true]]);
	});
});

describe("what each Site serves (Table 6.21, p395–396)", () => {
	const gear = (name, category) => ({ type: "gear", name, category, gearKind: "", system: {} });
	const weapon = (category) => ({ type: "weapon", name: "", category: "W", system: { category } });
	const vehicle = (vehicleType) => ({ type: "vehicle", name: "", category: "V", system: { vehicleType } });

	it("covers all 20 Sites", () => {
		for (const key of Object.keys(SITES)) expect(siteCategories(key).length, key).toBeGreaterThan(0);
		expect(Object.keys(HOUSING_SITES)).toEqual(["advancedGarage", "advancedLab"]);
	});

	it("serves only its own kind of Resources and Tradecraft request", () => {
		expect(siteServes("classroom", gear("Skill training", "R"))).toBe(true);
		expect(siteServes("classroom", gear("Feat training", "R"))).toBe(false);
		expect(siteServes("trainingGround", gear("Feat training", "R"))).toBe(true);
		expect(siteServes("hospital", gear("Medical assistance", "R"))).toBe(true);
		expect(siteServes("hospital", gear("Bag full of guns", "R"))).toBe(false);
		expect(siteServes("cloningLab", gear("Body, clone", "R"))).toBe(true);
		expect(siteServes("cloningLab", gear("Body double", "R"))).toBe(false);
		expect(siteServes("satelliteNetwork", gear("Reconnaissance, keyhole", "R"))).toBe(true);
		expect(siteServes("comsecCenter", gear("Code", "T"))).toBe(true);
		expect(siteServes("comsecCenter", gear("Cover identity", "T"))).toBe(false);
		expect(siteServes("hotLab", gear("Improved poison, knockout", "T"))).toBe(true);
		expect(siteServes("lawOffices", gear("Legal help, warrant", "T"))).toBe(true);
		expect(siteServes("lawOffices", gear("Legal help, pardon", "T"))).toBe(true);
		expect(siteServes("prison", gear("Detention", "T"))).toBe(true);
		expect(siteServes("recordsOffice", gear("Dossier", "T"))).toBe(true);
		expect(siteServes("recordsOffice", gear("Detention", "T"))).toBe(false);
	});

	it("goes by a gear kind entered on the pick before its name", () => {
		const kinded = (name, category, gearKind) => ({ type: "gear", name, category, gearKind, system: {} });
		expect(siteServes("lawOffices", kinded("Pardon from the Minister", "T", "pardon")), "a renamed pardon").toBe(true);
		expect(siteServes("lawOffices", kinded("Legal help, pardon", "T", "none")), "a pardon said to be none").toBe(false);
		expect(siteServes("recordsOffice", kinded("Dossier", "T", "none"))).toBe(false);
		expect(siteServes("comsecCenter", kinded("Code book", "T", "coverIdentity"))).toBe(false);
		expect(siteServes("mediaStudio", kinded("Invitation, local gathering", "S", "none"))).toBe(false);
	});

	it("follows invitations to the Security picks for the Media Studio (Table 4.12, p233)", () => {
		expect(siteCategories("mediaStudio")).toEqual(["S"]);
		expect(siteServes("mediaStudio", gear("Invitation, regional gathering", "S"))).toBe(true);
		expect(siteServes("mediaStudio", gear("Lodging", "S"))).toBe(false);
	});

	it("splits weapons into close-range, firearms and heavy weapons", () => {
		const kinds = Object.fromEntries(Object.keys(WEAPON_CATEGORIES).map((key) => [key, weaponRequestKind(key)]));
		for (const key of ["blunt", "exoticBlunt", "edged", "exoticEdged", "hurled", "exoticHurled"]) expect(kinds[key], key).toBe("closeRange");
		for (const key of ["servicePistol", "holdoutPistol", "huntingRevolver", "lightSmg", "assaultRifle", "boltActionRifle", "pumpActionShotgun", "saw"]) {
			expect(kinds[key], key).toBe("firearm");
		}
		for (const key of ["gpmg", "hmg", "flamethrower", "explosive", "mortar", "grenadeLauncher", "missileLauncher", "rocketLauncher"]) {
			expect(kinds[key], key).toBe("heavy");
		}
		expect(kinds.gadget).toBeNull();
		expect(siteServes("dojo", weapon("edged"))).toBe(true);
		expect(siteServes("dojo", weapon("servicePistol"))).toBe(false);
		expect(siteServes("firingRange", weapon("servicePistol"))).toBe(true);
		expect(siteServes("militaryDepot", weapon("rocketLauncher"))).toBe(true);
		expect(siteServes("militaryDepot", weapon("assaultRifle"))).toBe(false);
	});

	it("splits vehicles by how they move, and armor from the rest of Security", () => {
		expect(siteServes("airstrip", vehicle("rotaryWing"))).toBe(true);
		expect(siteServes("harbor", vehicle("submarine"))).toBe(true);
		expect(siteServes("motorPool", vehicle("standardGround"))).toBe(true);
		expect(siteServes("motorPool", vehicle("serviceAir"))).toBe(false);
		expect(siteServes("armory", { type: "armor", name: "", category: "S", system: {} })).toBe(true);
		expect(siteServes("armory", gear("Invitation, local gathering", "S"))).toBe(false);
		expect(siteServes("advancedLab", { type: "mechanism", name: "", category: "G", system: {} })).toBe(true);
	});

	it("serves nothing outside its category", () => {
		expect(siteServes("prison", gear("Detention", "R"))).toBe(false);
		expect(siteServes("nowhere", gear("Detention", "T"))).toBe(false);
		expect(siteServes("prison", null)).toBe(false);
	});
});

describe("the time each side gives a round (p370, p373, p377, p382, p385, p389)", () => {
	it("is set for every conflict but a chase", () => {
		expect(Object.keys(INVOLVEMENT).sort()).toEqual(["brainwashing", "hacking", "infiltration", "interrogation", "manhunt", "seduction"]);
		expect(involvement(conflict("chase"), "predator", 6)).toBeNull();
	});

	it("brainwashing: the Predator half, the Prey all of it (p370)", () => {
		expect(involvement(conflict("brainwashing"), "predator", 4 * HOUR)).toEqual({ seconds: 2 * HOUR, whole: false });
		expect(involvement(conflict("brainwashing"), "prey", 2 * DAY)).toEqual({ seconds: 2 * DAY, whole: true });
	});

	it("hacking: half for both, rounded down to combat rounds, at least 1 (p373)", () => {
		expect(involvement(conflict("hacking"), "predator", 5 * MINUTE)).toEqual({ seconds: 150, whole: false });
		expect(involvement(conflict("hacking"), "prey", 30)).toEqual({ seconds: 12, whole: false });
		expect(involvement(conflict("hacking"), "prey", 6)).toEqual({ seconds: 6, whole: true });
	});

	it("infiltration: the Predator all of it, the Prey half (p377)", () => {
		expect(involvement(conflict("infiltration"), "predator", 4 * HOUR)).toEqual({ seconds: 4 * HOUR, whole: true });
		expect(involvement(conflict("infiltration"), "prey", 2 * DAY)).toEqual({ seconds: DAY, whole: false });
	});

	it("interrogation and seduction: half for both, rounded up (p382, p389)", () => {
		expect(involvement(conflict("interrogation"), "predator", 5 * MINUTE)).toEqual({ seconds: 3 * MINUTE, whole: false });
		expect(involvement(conflict("seduction"), "prey", 10 * MINUTE)).toEqual({ seconds: 5 * MINUTE, whole: false });
		expect(involvement(conflict("seduction"), "prey", MINUTE)).toEqual({ seconds: MINUTE, whole: true });
	});

	it("manhunt: 4 hours of each day for both (p385)", () => {
		expect(involvement(conflict("manhunt"), "predator", DAY)).toEqual({ seconds: 4 * HOUR, whole: false });
		expect(involvement(conflict("manhunt"), "prey", 2 * HOUR)).toEqual({ seconds: 2 * HOUR, whole: true });
	});

	it("waits for a round whose length isn't known", () => {
		expect(involvement(conflict("seduction"), "predator", null)).toBeNull();
	});

	it("shows as a fact for each side, Predator first", () => {
		const facts = involvementFacts(conflict("infiltration", { duration: 4 * HOUR }), { predator: "Mole", prey: "Outfit" });
		expect(facts).toEqual([
			{ key: "spycraft.conflict.info.involvement.whole", data: { name: "Mole" }, time: null },
			{ key: "spycraft.conflict.info.involvement.part", data: { name: "Outfit" }, time: { key: "spycraft.conflict.durations.hours", data: { count: 2 } } }
		]);
		expect(involvementFacts(conflict("infiltration", { duration: 4 * HOUR, status: "ended" }), {})).toEqual([]);
		expect(involvementFacts(conflict("chase", { duration: 6 }), {})).toEqual([]);
	});
});

describe("the Agency's growth (p397)", () => {
	it("is due three months of game time after it last grew", () => {
		expect(GROWTH_DAYS).toBe(90);
		expect(growthDue(0, 89 * DAY)).toBe(false);
		expect(growthDue(0, 90 * DAY)).toBe(true);
		expect(growthDue(10 * DAY, 120 * DAY)).toBe(true);
		expect(growthDue(null, 1000 * DAY)).toBe(false);
		// A clock turned back isn't time passed.
		expect(growthDue(200 * DAY, 100 * DAY)).toBe(false);
	});

	it("raises a Rating still below 10", () => {
		expect(growableRatings({ goals: 10, history: 3, image: 10, sites: 9, tools: 10 })).toEqual(["history", "sites"]);
		expect(growableRatings({ goals: 10, history: 10, image: 10, sites: 10, tools: 10 })).toEqual([]);
	});
});

describe("an interrogation act's exposure (p383, Table 7.7 p438)", () => {
	it("is brutal force for torture, and harm for violence on a bystander", () => {
		expect(actInfraction("torture")).toEqual({ group: "honorCode", key: "brutality" });
		expect(actInfraction("torture", { bystander: true })).toEqual({ group: "honorCode", key: "brutality" });
		expect(actInfraction("violence", { bystander: true })).toEqual({ group: "honorCode", key: "harm" });
		expect(actInfraction("violence")).toBeNull();
		expect(EXPOSURE.honorCode.infractions.brutality).toEqual([10, 500000]);
		expect(EXPOSURE.honorCode.infractions.harm).toEqual([6, 300000]);
	});
});

describe("a hacking side's computer feeds its round check (p129, p373; M141)", () => {
	it("names the side's computer in a hacking conflict, and nothing elsewhere", async () => {
		const { sidePowerItems } = await import("../../module/rules/conflicts.js");
		const hack = { type: "hacking", sides: { a: { computer: "Actor.x.Item.pc" }, b: { computer: "" } } };
		expect(sidePowerItems(hack, "a")).toEqual(["Actor.x.Item.pc"]);
		expect(sidePowerItems(hack, "b")).toEqual([]);
		expect(sidePowerItems({ ...hack, type: "chase" }, "a")).toEqual([]);
		expect(sidePowerItems(null, "a")).toEqual([]);
	});
});
