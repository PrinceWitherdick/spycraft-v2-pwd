import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ARCHETYPES, archetypeByKey } from "../../module/archetypes/index.js";
import {
	ARCHETYPE_LEVELS,
	abilityPicks,
	archetypeClassAt,
	archetypeProblems,
	archetypeRaiseAt,
	bestGear,
	gearMatches,
	nextWanted,
	pickFeat,
	planMissionKit,
	planPossessions,
	planRanks,
	splitWealth
} from "../../module/rules/archetypes.js";
import { CLASS_TIER_RULES } from "../../module/rules/classes.js";
import { checkPointBuy } from "../../module/rules/creation.js";
import { isPickable } from "../../module/rules/gear.js";
import { parsePrerequisites } from "../../module/rules/prerequisites.js";
import { SUBPLOT_KINDS } from "../../module/rules/subplots.js";
import { readPack } from "../../scripts/files.js";

const lang = JSON.parse(readFileSync(join(import.meta.dirname, "../../languages/en.json"), "utf8"));

/** A pack's documents, without its folders. */
const documents = (pack) => [...readPack(pack).values()].filter((doc) => doc.type && !doc._key?.startsWith("!folders"));

describe("planRanks (p30, p66)", () => {
	const skill = (held, max, classSkill = true) => ({ held, max, classSkill });

	it("raises the most wanted skills to their maximum first", () => {
		const skills = { bluff: skill(0, 4), notice: skill(0, 4), drive: skill(0, 4) };
		expect(planRanks({ priorities: ["bluff", "notice", "drive"], budget: 10, skills })).toEqual({ bluff: 4, notice: 4, drive: 2 });
	});

	it("counts ranks already held against the maximum", () => {
		expect(planRanks({ priorities: ["bluff"], budget: 6, skills: { bluff: skill(3, 5) } })).toEqual({ bluff: 2 });
	});

	it("charges 2 a rank for a cross-class skill, and leaves a point it can't spend", () => {
		const skills = { sneak: skill(0, 4, false), notice: skill(4, 4) };
		expect(planRanks({ priorities: ["notice", "sneak"], budget: 5, skills })).toEqual({ sneak: 2 });
	});

	it("skips skills it doesn't know", () => {
		expect(planRanks({ priorities: ["nothing"], budget: 4, skills: {} })).toEqual({});
	});
});

describe("splitWealth (p217)", () => {
	it("spreads new points by the archetype's weights", () => {
		expect(splitWealth({ current: { lifestyle: 1, possessions: 1, spendingCash: 1 }, unspent: 4, weights: { lifestyle: 3, possessions: 1, spendingCash: 0 } }))
			.toEqual({ lifestyle: 4, possessions: 2, spendingCash: 1 });
	});

	it("spreads evenly without weights, and never past 10", () => {
		expect(splitWealth({ current: { lifestyle: 1, possessions: 1, spendingCash: 1 }, unspent: 3 })).toEqual({ lifestyle: 2, possessions: 2, spendingCash: 2 });
		expect(splitWealth({ current: { lifestyle: 10, possessions: 9, spendingCash: 10 }, unspent: 5, weights: { lifestyle: 1, possessions: 1, spendingCash: 1 } }))
			.toEqual({ lifestyle: 10, possessions: 10, spendingCash: 10 });
	});
});

describe("pickFeat (p172)", () => {
	const feat = (name, tree, prerequisites = "") => ({ name, system: { tree }, requirements: parsePrerequisites(prerequisites) });
	const catalog = [feat("Quick Draw", "basicCombat"), feat("Snap Shot", "rangedCombat", "BAB +3"), feat("Bullseye", "rangedCombat", "Dex 13"),
		feat("Ghost Basics", "covert", "Sneak 3"), feat("Concealed Carry", "covert")];
	const facts = { bab: 1, defense: 0, attributes: { dex: 14 }, skills: { sneak: { ranks: 0 } }, proficiencies: [], lifestyle: 1, feats: [], careerLevel: 1 };

	it("takes the first wanted feat whose prerequisites are met", () => {
		expect(pickFeat({ wishlist: ["Snap Shot", "Bullseye"], catalog, facts, owned: [] })).toEqual({ feat: catalog[2], fallback: false });
	});

	it("skips a feat already held", () => {
		expect(pickFeat({ wishlist: ["Bullseye", "Quick Draw"], catalog, facts, owned: ["Bullseye"] }).feat.name).toBe("Quick Draw");
	});

	it("keeps to a Specialty's tree, falling back on that tree's feats", () => {
		const result = pickFeat({ wishlist: ["Ghost Basics", "Quick Draw"], catalog, facts, owned: [], tree: "covert" });
		expect(result).toEqual({ feat: catalog[4], fallback: true });
	});

	it("falls back on the wishlist's trees when nothing on it can be taken", () => {
		expect(pickFeat({ wishlist: ["Snap Shot"], catalog, facts, owned: [] })).toEqual({ feat: catalog[2], fallback: true });
	});
});

describe("gear from wishlists (p217–221)", () => {
	const entry = (name, caliber, category = "") => ({ name, caliber, category });
	const catalog = [entry("Disguise Kit I", 1), entry("Disguise Kit II", 2), entry("Disguise Kit III", 3), entry("Walther PPK, .32 ACP", 1, "W"),
		entry("Computer, laptop", 1, "E"), entry("Computer, laptop", 3, "E"), entry("Glock 17, 9mm P", 2, "W")];

	it("matches a name, or a kit's name without its grade", () => {
		expect(gearMatches("Disguise Kit", "Disguise Kit II")).toBe(true);
		expect(gearMatches("Walther PPK, .32 ACP", "Walther PPK, .32 ACP")).toBe(true);
		expect(gearMatches("Disguise", "Disguise Kit II")).toBe(false);
	});

	it("takes the best Caliber that fits", () => {
		expect(bestGear("Disguise Kit", catalog, 2)).toBe(catalog[1]);
		expect(bestGear("Computer, laptop", catalog, 5)).toBe(catalog[5]);
		expect(bestGear("Computer, laptop", catalog, 0)).toBeNull();
	});

	it("fills the Possession slots in the wishlist's order (Table 4.2)", () => {
		const slots = [{ caliber: 2, count: 1 }, { caliber: 1, count: 2 }];
		const chosen = planPossessions({ slots, held: [], wishlist: ["Disguise Kit", "Walther PPK, .32 ACP", "Computer, laptop", "Glock 17, 9mm P"], catalog });
		expect(chosen.map(({ name }) => name)).toEqual(["Disguise Kit II", "Walther PPK, .32 ACP", "Computer, laptop"]);
	});

	it("puts only a bug in Bug Basics' bug Possession, read from the name (p210, M71)", () => {
		const gear = [
			{ name: "Bug, audio (×4)", caliber: 1 }, { name: "Disguise Kit I", caliber: 1 }, { name: "Lockpicking Kit I", caliber: 1 },
			{ name: "Forgery Kit I", caliber: 1 }
		];
		const slots = [{ caliber: 1, count: 2 }, { caliber: 1, count: 1, kind: "bug" }];
		// Three wishes for two plain slots: the third waits, and the bug, wished last, still takes its own slot.
		const chosen = planPossessions({ slots, held: [], wishlist: ["Disguise Kit", "Lockpicking Kit", "Forgery Kit", "Bug, audio (×4)"], catalog: gear });
		expect(chosen.map(({ name }) => name)).toEqual(["Disguise Kit I", "Lockpicking Kit I", "Bug, audio (×4)"]);
		// A bug already held fills it.
		const held = planPossessions({ slots, held: [{ caliber: 1, gearKind: "bug" }], wishlist: ["Disguise Kit", "Lockpicking Kit", "Forgery Kit"], catalog: gear });
		expect(held.map(({ name }) => name)).toEqual(["Disguise Kit I", "Lockpicking Kit I"]);
	});

	it("doesn't take again what the agent holds", () => {
		const chosen = planPossessions({ slots: [{ caliber: 1, count: 2 }], held: [1], wishlist: ["Walther PPK, .32 ACP", "Disguise Kit"],
			owned: ["Walther PPK, .32 ACP"], catalog });
		expect(chosen.map(({ name }) => name)).toEqual(["Disguise Kit I"]);
	});

	it("spends mission picks by category, then Charisma's, and lets a kit come from any category (p220–221)", () => {
		const plan = planMissionKit({
			open: { W: 1, E: 0, T: 1 },
			charisma: { count: 1, categories: ["E"] },
			limit: () => 2,
			wishlist: ["Glock 17, 9mm P", "Walther PPK, .32 ACP", "Computer, laptop", "Disguise Kit"],
			catalog
		});
		expect(plan.map(({ entry, category }) => [entry.name, category])).toEqual([
			["Glock 17, 9mm P", "W"], ["Computer, laptop", "E"], ["Disguise Kit II", "T"]
		]);
	});
});

describe("class ability picks", () => {
	const fightOn = { name: "Fight On", options: [{ key: "feat" }, { key: "proficiencies" }] };
	const versatility = { name: "Versatility", slots: "cell", options: [{ key: "a" }, { key: "b" }, { key: "c" }, { key: "d" }, { key: "e" }] };
	const rows = [{ abilities: "Accurate, fight on, versatility (4 skills)" }, { abilities: "Fortunes of war I" }, { abilities: "Fight on" }];

	it("picks once each time an ability is gained, as the archetype wants", () => {
		const one = abilityPicks({ abilities: [fightOn], rows, classLevel: 1, picks: [], wanted: { "Fight On": ["proficiencies", "feat"] } });
		expect(one).toEqual([{ ability: "fight on", option: "proficiencies" }]);
		const three = abilityPicks({ abilities: [fightOn], rows, classLevel: 3, picks: one, wanted: { "Fight On": ["proficiencies", "feat"] } });
		expect(three).toEqual([{ ability: "fight on", option: "proficiencies" }, { ability: "fight on", option: "feat" }]);
	});

	it("takes the first option without a wish, and different options for a cell's slots", () => {
		expect(abilityPicks({ abilities: [fightOn], rows, classLevel: 1, picks: [] })).toEqual([{ ability: "fight on", option: "feat" }]);
		const picks = abilityPicks({ abilities: [versatility], rows, classLevel: 1, picks: [] });
		expect(picks.map((pick) => pick.option)).toEqual(["a", "b", "c", "d"]);
	});
});

describe("the archetypes' plans", () => {
	const classes = new Map(documents("classes").map((doc) => [doc.name, doc]));
	const talents = new Set(documents("talents").map((doc) => doc.name));
	const specialties = new Set(documents("specialties").map((doc) => doc.name));
	const feats = new Set(documents("feats").map((doc) => doc.name));
	const gear = ["gear", "armor", "weapons", "vehicles"].flatMap(documents).filter(isPickable);
	const findGear = (name) => gear.filter((doc) => gearMatches(name, doc.name));

	it("has at least one archetype for each base class, and unique keys", () => {
		const bases = [...classes.values()].filter((doc) => doc.system.tier === "base").map((doc) => doc.name);
		const firsts = new Set(ARCHETYPES.map((archetype) => archetypeClassAt(archetype, 1)));
		expect(bases.filter((name) => !firsts.has(name))).toEqual([]);
		expect(new Set(ARCHETYPES.map((archetype) => archetype.key)).size).toBe(ARCHETYPES.length);
		expect(archetypeByKey("gentlemanSpy")?.talent).toBe("Witty");
	});

	describe.each(ARCHETYPES.map((archetype) => [archetype.key, archetype]))("%s", (key, archetype) => {
		it("has a valid point buy and keys the system knows", () => {
			expect(archetypeProblems(archetype, { pointBuy: checkPointBuy })).toEqual([]);
			expect(checkPointBuy(archetype.attributes).remaining).toBe(0);
		});

		it("names its title, inspiration and summary in en.json", () => {
			for (const field of ["name", "inspiredBy", "summary"]) expect(lang.spycraft.archetypes[key]?.[field], field).toBeTruthy();
		});

		it("names its Interests, subplots and contacts by en.json keys, with no text of their own", () => {
			const entry = lang.spycraft.archetypes[key];
			for (const interest of archetype.interests) expect(typeof entry.interests?.[interest], interest).toBe("string");
			for (const contact of archetype.contacts) expect(typeof entry.contacts?.[contact], contact).toBe("string");
			for (const subplot of archetype.subplots) {
				expect(Object.keys(subplot).sort()).toEqual(["key", "kind"]);
				expect(typeof entry.subplots?.[subplot.key]?.name, subplot.key).toBe("string");
				expect(typeof entry.subplots[subplot.key].details, subplot.key).toBe("string");
			}
			// Keys alone: lowerCamelCase, never words.
			for (const name of [...archetype.interests, ...archetype.contacts]) expect(name).toMatch(/^[a-z][A-Za-z0-9]*$/);
		});

		it("names an origin, classes and feats the compendiums have", () => {
			expect(talents.has(archetype.talent), archetype.talent).toBe(true);
			expect(specialties.has(archetype.specialty), archetype.specialty).toBe(true);
			expect(archetype.feats.filter((name) => !feats.has(name))).toEqual([]);
			expect(archetype.classes.filter((name) => !classes.has(name))).toEqual([]);
		});

		it("plans its classes as the tiers allow: a base class first, an expert class from its tier's Career Level (p29, p67)", () => {
			const counts = new Map();
			archetype.classes.forEach((name, index) => {
				const rules = CLASS_TIER_RULES[classes.get(name).system.tier];
				if (index === 0) expect(rules.canBeFirst).toBe(true);
				if (!counts.has(name)) expect(index + 1).toBeGreaterThanOrEqual(rules.minCareerLevel);
				counts.set(name, (counts.get(name) ?? 0) + 1);
				expect(counts.get(name)).toBeLessThanOrEqual(rules.maxLevel);
			});
			expect(archetype.classes).toHaveLength(ARCHETYPE_LEVELS);
		});

		it("picks only options its classes' abilities offer", () => {
			for (const [ability, options] of Object.entries(archetype.abilityPicks ?? {})) {
				const offered = [...classes.values()].flatMap((doc) => doc.system.abilities).find((entry) => entry.name === ability);
				expect(offered, ability).toBeTruthy();
				for (const option of options) expect(offered.options.map((entry) => entry.key)).toContain(option);
			}
		});

		it("wants gear the compendiums have: Possessions that aren't vehicles, vehicles for the Lifestyle", () => {
			for (const name of archetype.possessions) {
				const found = findGear(name);
				expect(found.length, name).toBeGreaterThan(0);
				expect(found.every((doc) => doc.type !== "vehicle" && doc.type !== "mechanism"), name).toBe(true);
			}
			for (const name of archetype.vehicles) expect(findGear(name).some((doc) => doc.type === "vehicle"), name).toBe(true);
			for (const name of archetype.missionKit) expect(findGear(name).length, name).toBeGreaterThan(0);
		});

		it("has Subplots of kinds the system knows, and enough to fill its lists", () => {
			for (const subplot of archetype.subplots) expect(Object.keys(SUBPLOT_KINDS)).toContain(subplot.kind);
			expect(archetype.interests.length).toBeGreaterThanOrEqual(2);
			expect(archetype.commonItems.length).toBeGreaterThanOrEqual(10);
			expect(archetype.skills.length).toBeGreaterThanOrEqual(8);
		});

		it("names enough Profession focuses for the ranks it buys: 1, and 1 more each 4 ranks (p100), Intelligence's on top", () => {
			// Profession has no list of its own to fall back on, unlike the other focus skills.
			const needed = archetype.skills.includes("profession") ? 1 + Math.floor((ARCHETYPE_LEVELS + 3) / 4) + 1 : 1;
			expect(archetype.focuses.profession.length).toBeGreaterThanOrEqual(needed);
		});
	});
});

describe("archetype helpers", () => {
	it("reads the class and attribute raise of a Career Level", () => {
		const archetype = { classes: ["Soldier", "Brawler"], raises: ["dex", "str"] };
		expect(archetypeClassAt(archetype, 2)).toBe("Brawler");
		expect(archetypeClassAt(archetype, 3)).toBeNull();
		expect(archetypeRaiseAt(archetype, 4, [4, 8, 12])).toBe("dex");
		expect(archetypeRaiseAt(archetype, 8, [4, 8, 12])).toBe("str");
		expect(archetypeRaiseAt(archetype, 12, [4, 8, 12])).toBe("str");
		expect(archetypeRaiseAt(archetype, 5, [4, 8, 12])).toBe("");
	});

	it("lists the wanted entries not held", () => {
		expect(nextWanted(["a", "b", "c"], ["b"], 2)).toEqual(["a", "c"]);
		expect(nextWanted(["a"], [], -1)).toEqual([]);
	});
});
