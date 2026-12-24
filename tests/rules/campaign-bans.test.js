import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { FEAT_TREES } from "../../module/config.js";
import { abilityPickParts, classPickInput } from "../../module/rules/ability-picks.js";
import { deriveAgent } from "../../module/rules/agent.js";
import { WARNING_STEPS } from "../../module/rules/creation.js";
import { bannedClassAbilities, npcWarnings } from "../../module/rules/npc.js";
import {
	BANS_DEFAULT, BOOK_CLASSES, banKey, classBanned, cleanBans, crossClassBarred, crossClassOnOffer, featBanned, heldBanned, mayAdd, parseBanNames, withBan
} from "../../module/rules/campaign-bans.js";
import { CROSS_CLASS_LIST, crossClassKey } from "../../module/rules/cross-class.js";
import { ROOT } from "../../scripts/files.js";

const en = JSON.parse(readFileSync(join(ROOT, "languages", "en.json"), "utf8"));

describe("what the GC leaves out of the campaign", () => {
	it("lists the book's classes by tier, as the pack holds them (p32–54, p67–86)", () => {
		const dir = join(ROOT, "packs", "src", "classes");
		const packed = readdirSync(dir).map((file) => JSON.parse(readFileSync(join(dir, file), "utf8"))).filter((doc) => doc.type === "class");
		for (const tier of ["base", "expert"]) {
			expect([...BOOK_CLASSES[tier]].sort()).toEqual(packed.filter((doc) => doc.system.tier === tier).map((doc) => doc.name).sort());
		}
	});

	it("stores names as keys, each once, and only trees there are", () => {
		expect(cleanBans({ classes: [" Con  Artist", "con artist", ""], trees: ["tradecraft", "nope", "tradecraft"], feats: ["Mole"] }, FEAT_TREES))
			.toEqual({ classes: ["Con Artist"], trees: ["tradecraft"], feats: ["Mole"] });
		expect(cleanBans()).toEqual({ classes: [], trees: [], feats: [] });
		expect(cleanBans(BANS_DEFAULT)).toEqual({ classes: [], trees: [], feats: [] });
	});

	it("ticks and unticks one entry", () => {
		const one = withBan(BANS_DEFAULT, "classes", "Brawler", true);
		expect(one.classes).toEqual(["Brawler"]);
		expect(withBan(one, "classes", "brawler", true).classes).toEqual(["brawler"]);
		expect(withBan(one, "classes", "BRAWLER", false).classes).toEqual([]);
		expect(withBan(one, "trees", "tradecraft", true)).toEqual({ classes: ["Brawler"], trees: ["tradecraft"], feats: [] });
		expect(withBan(one, "nothing", "x", true)).toEqual(one);
	});

	it("reads feat names typed in one field", () => {
		expect(parseBanNames("Mole, Living Cipher;  total  control\nMole")).toEqual(["Mole", "Living Cipher", "total control"]);
		expect(parseBanNames("")).toEqual([]);
	});

	it("leaves out an expert class, or any class, by name (p67)", () => {
		const bans = cleanBans({ classes: ["Illuminatus", "Hacker"] });
		expect(classBanned(bans, "Illuminatus")).toBe(true);
		expect(classBanned(bans, "hacker")).toBe(true);
		expect(classBanned(bans, "Soldier")).toBe(false);
		expect(classBanned(null, "Soldier")).toBe(false);
		expect(classBanned(BANS_DEFAULT, "Soldier")).toBe(false);
	});

	it("leaves out a feat by its tree or its name (p210)", () => {
		const bans = cleanBans({ trees: ["tradecraft"], feats: ["Brawl"] });
		expect(featBanned(bans, { name: "Mole", tree: "tradecraft" })).toBe(true);
		expect(featBanned(bans, { name: "brawl", tree: "unarmedCombat" })).toBe(true);
		expect(featBanned(bans, { name: "Dash", tree: "chase" })).toBe(false);
		expect(featBanned(undefined, { name: "Mole", tree: "tradecraft" })).toBe(false);
	});

	it("takes a base class's entries off the Cross-Class Ability list, but for one picked already (p43)", () => {
		const entries = CROSS_CLASS_LIST.map((entry) => ({ ...entry, key: crossClassKey(entry.className, entry.name) }));
		const bans = cleanBans({ classes: ["Hacker"] });
		const left = crossClassOnOffer(bans, entries);
		expect(left.some((entry) => entry.className === "Hacker")).toBe(false);
		expect(left).toHaveLength(entries.length - 4);
		expect(crossClassOnOffer(bans, entries, ["hacker: trap door"]).filter((entry) => entry.className === "Hacker").map((entry) => entry.name)).toEqual(["Trap Door"]);
		expect(crossClassOnOffer(BANS_DEFAULT, entries)).toBe(entries);
		expect([...crossClassBarred(bans, entries)].sort()).toEqual(["hacker: 'l337", "hacker: bonus feat", "hacker: master key", "hacker: trap door"]);
		expect(crossClassBarred(BANS_DEFAULT, entries).size).toBe(0);
	});

	it("names what a character holds that's left out, and takes nothing away", () => {
		const bans = cleanBans({ classes: ["Hacker", "Sniper"], trees: ["tradecraft"] });
		expect(heldBanned(bans, {
			classes: ["Soldier", "Sniper"],
			feats: [{ name: "Mole", tree: "tradecraft" }, { name: "Mole", tree: "tradecraft" }, { name: "Dash", tree: "chase" }],
			crossClass: [{ label: "Hacker: Trap Door", className: "Hacker" }, { label: "Scout: Stalker", className: "Scout" }]
		})).toEqual({ classes: ["Sniper"], feats: ["Mole"], crossClass: ["Hacker: Trap Door"] });
		expect(heldBanned(null, { classes: ["Sniper"] })).toEqual({ classes: [], feats: [], crossClass: [] });
	});

	it("matches a name in lower case on one line", () => {
		expect(banKey("  Counter-Terrorist \n")).toBe("counter-terrorist");
	});
});

/* -------------------------------------------- */
/*  What reads them                             */
/* -------------------------------------------- */

const table = (ability) => Array.from({ length: 20 }, (_, index) => ({
	bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 2, gear: "1W", abilities: index === 0 ? ability : ""
}));
const base = { tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4, classSkills: ["notice"] };
const CROSS = [
	{ key: "hacker: trap door", label: "Hacker: Trap Door", className: "Hacker", name: "Trap Door", cell: "Trap door 1/session", level: 2, grades: 1 },
	{ key: "scout: stalker", label: "Scout: Stalker", className: "Scout", name: "Stalker", cell: "Stalker", level: 1, grades: 1 }
];
const pointman = {
	...base, name: "Pointman", table: table("Cross-class ability"),
	abilities: [{ name: "Cross-Class Ability", options: CROSS.map(({ key, label }) => ({ key, label })), crossClass: CROSS }]
};
const build = (classes, input = {}) => deriveAgent({
	attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
	advancement: [{ class: "c", vitality: 0, attribute: "" }],
	classes, grants: [], skills: {}, wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 }, interestsTaken: 2, xp: 1000, feats: [], ...input
});
const feat = (name, tree) => ({ id: name, name, tree, requirements: [], waived: false, choiceTree: "", grants: [], rules: [] });

describe("deriveAgent: what an agent holds that the campaign leaves out", () => {
	const bans = cleanBans({ classes: ["Hacker", "Sniper"], trees: ["tradecraft"], feats: ["Brawl"] });

	it("warns of a class, a feat and a cross-class pick, and takes none away (p43, p67, p210)", () => {
		const sniper = build({ c: { ...base, name: "Sniper", table: table("") } }, { bans, feats: [feat("Mole", "tradecraft")] });
		expect(sniper.warnings).toContainEqual({ key: "spycraft.warnings.classBanned", data: { names: "Sniper" } });
		expect(sniper.warnings).toContainEqual({ key: "spycraft.warnings.featBanned", data: { names: "Mole" } });
		expect(sniper.classes[0].level).toBe(1);
		expect(sniper.featChecks.Mole.lapsed).toBe(false);
		const picked = build({ c: { ...pointman, picks: [{ ability: "cross-class ability", option: "hacker: trap door" }] } }, { bans });
		expect(picked.warnings).toContainEqual({ key: "spycraft.warnings.crossClassBanned", data: { names: "Hacker: Trap Door" } });
	});

	it("says nothing with nothing left out, or nothing of it held", () => {
		const keys = (result) => result.warnings.map((warning) => warning.key).filter((key) => /Banned$/.test(key));
		expect(keys(build({ c: { ...base, name: "Sniper", table: table("") } }, { feats: [feat("Mole", "tradecraft")] }))).toEqual([]);
		expect(keys(build({ c: { ...base, name: "Soldier", table: table("") } }, { bans, feats: [feat("Dash", "chase")] }))).toEqual([]);
		expect(keys(build({ c: { ...pointman, picks: [{ ability: "cross-class ability", option: "scout: stalker" }] } }, { bans }))).toEqual([]);
	});

	it("holds a new build at the step that chose it, as other warnings do", () => {
		expect(WARNING_STEPS).toMatchObject({ classBanned: "class", crossClassBanned: "class", featBanned: "feats" });
	});
});

describe("the Cross-Class Ability's pick list (p43)", () => {
	const options = (bans, picks = []) => abilityPickParts(classPickInput({ ...pointman, picks }, 1, null, null, bans))[0].picks[0].options.map((option) => option.value ?? option.key);

	it("leaves out a ruled-out base class's entries, but keeps one picked in its slot", () => {
		expect(options(null)).toEqual(["hacker: trap door", "scout: stalker"]);
		expect(options(cleanBans({ classes: ["Hacker"] }))).toEqual(["scout: stalker"]);
		expect(options(cleanBans({ classes: ["Hacker"] }), [{ ability: "cross-class ability", option: "hacker: trap door" }])).toEqual(["hacker: trap door", "scout: stalker"]);
	});
});

describe("an NPC's class ability qualities (p67)", () => {
	const abilities = [
		{ choice: "Evasion I", definition: { classes: ["Intruder", "Scout"] } },
		{ choice: "Trap door 1/session", definition: { classes: ["Hacker"] } },
		{ choice: "Something homemade", definition: null }
	];

	it("names one only when every class that has it is left out", () => {
		expect(bannedClassAbilities(cleanBans({ classes: ["Hacker", "Scout"] }), abilities)).toEqual(["Trap door 1/session"]);
		expect(bannedClassAbilities(cleanBans({ classes: ["Intruder", "Scout"] }), abilities)).toEqual(["Evasion I"]);
		expect(bannedClassAbilities(null, abilities)).toEqual([]);
		expect(npcWarnings({ category: "standard", scores: {}, keys: new Set(), bans: cleanBans({ classes: ["Hacker"] }), classAbilities: abilities }))
			.toContainEqual({ key: "classAbilityBanned", data: { names: "Trap door 1/session" } });
	});
});

describe("adding a class or a feat the campaign leaves out (p67, p210)", () => {
	const bans = cleanBans({ classes: ["Sniper"], trees: ["tradecraft"], feats: ["Brawl"] });
	const mole = { type: "feat", name: "Mole", tree: "tradecraft" };
	const brawl = { type: "feat", name: "brawl", tree: "unarmedCombat" };
	const sniper = { type: "class", name: "Sniper" };

	it("refuses a player a feat left out, by its tree or its name, and tells them", () => {
		expect(mayAdd(bans, mole, { gm: false })).toEqual({ allowed: false, banned: true, kind: "feat", tell: true });
		expect(mayAdd(bans, brawl)).toEqual({ allowed: false, banned: true, kind: "feat", tell: true });
	});

	it("refuses a player a class left out, which is every level of it", () => {
		expect(mayAdd(bans, sniper, { gm: false, actorType: "agent" })).toEqual({ allowed: false, banned: true, kind: "class", tell: true });
	});

	it("lets the GC add either, and tells them it's left out (p67)", () => {
		expect(mayAdd(bans, mole, { gm: true })).toEqual({ allowed: true, banned: true, kind: "feat", tell: true });
		expect(mayAdd(bans, sniper, { gm: true })).toEqual({ allowed: true, banned: true, kind: "class", tell: true });
	});

	it("adds what isn't left out with no word, for anyone", () => {
		const free = { allowed: true, banned: false, kind: null, tell: false };
		expect(mayAdd(bans, { type: "feat", name: "Dash", tree: "chase" }, { gm: false })).toEqual(free);
		expect(mayAdd(bans, { type: "class", name: "Soldier" }, { gm: false })).toEqual(free);
		expect(mayAdd(null, mole, { gm: false })).toEqual(free);
		expect(mayAdd(BANS_DEFAULT, sniper, { gm: false })).toEqual(free);
	});

	it("gates only classes and feats: gear named as a feat left out is still added", () => {
		expect(mayAdd(bans, { type: "weapon", name: "Brawl" }, { gm: false }).allowed).toBe(true);
		expect(mayAdd(bans, { type: "origin", name: "Sniper" }, { gm: false }).allowed).toBe(true);
		expect(mayAdd(bans, undefined, { gm: false }).allowed).toBe(true);
	});

	it("refuses nothing on an NPC, the GC's own, whose sheet keeps its warning", () => {
		expect(mayAdd(bans, sniper, { gm: true, actorType: "npc" })).toEqual({ allowed: true, banned: true, kind: "class", tell: false });
		expect(mayAdd(bans, mole, { gm: false, actorType: "npc" })).toEqual({ allowed: true, banned: true, kind: "feat", tell: false });
	});

	it("has the words for each answer", () => {
		for (const answer of ["refused", "added"]) for (const kind of ["feat", "class"]) expect(typeof en.spycraft.bans[answer][kind], `${answer}.${kind}`).toBe("string");
	});
});
