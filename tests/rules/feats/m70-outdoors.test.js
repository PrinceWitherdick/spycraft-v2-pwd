/**
 * M70: climbing, footing and the outdoors. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { readTable, DC_TABLES } from "../../../module/rules/dc-tables.js";
import { boxRef, heldAbilities, raiseTreeInsight, rollModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** A character with levels in one class and the options picked, as module/rules/agent.js reads them. */
function abilityRules(name, level, { picks = [], context = {} } = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }), context);
}

const pick = (name, abilityName, option) => [{ ability: abilityKey(abilityName), option }];
const rule = (rules, id) => rules.find((entry) => entry.id === id);
const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const TERRAIN_FEATS = ["aquatic-training", "arctic-training", "desert-training", "forest-training", "jungle-training", "mountain-training",
	"swamp-training", "urban-training"];

describe("climbing (p198)", () => {
	it("Spider Basics denies attackers their bonus and adds the Covert feats to Initiative while climbing", () => {
		const rules = rulesOf(["spider-basics"], { context: { featCount: { covert: 3 } } });
		expect(effectsOf(rules, "actor", {}).climbUnhindered).toBe(true);
		const initiative = (statuses) => rollModifiers(rules, "initiative", { statuses }).modifiers.map((entry) => entry.value);
		expect(initiative(["climbing"])).toEqual([3]);
		expect(initiative([])).toEqual([]);
		expect(notes(rules)).toEqual([]);
	});

	it("Spider Mastery climbs up at ½ Speed and down at the full Speed, and catches falls up to DC 40", () => {
		const effects = effectsOf(rulesOf(["spider-mastery"]), "actor", {});
		expect(effects).toMatchObject({ climbUp: 0.5, climbDown: 1, catchFallUpTo: 40, fallingCut: 1 });
		expect(notes(rulesOf(["spider-mastery"]))).toEqual([]);
	});

	it("Spider Supremacy climbs faster, steadily, and a kit takes 5 off the DC and 1 off the error range in one box", () => {
		const rules = rulesOf(["spider-supremacy"]);
		expect(effectsOf(rules, "actor", {})).toMatchObject({ climbUp: 1, climbDown: 2, climbSteady: true });
		const context = { skill: "athletics", check: "climb" };
		const offered = ruleEffects(rules, "check", context).offered;
		expect(offered.map((entry) => entry.text)).toEqual(["You carry a climbing kit"]);
		expect(boxRef(rule(rules, "kitDc"))).toBe(boxRef(rule(rules, "kitError")));
		const ticked = new Set([boxRef(rule(rules, "kitDc")), boxRef(rule(rules, "kitError"))]);
		expect(ruleEffects(rules, "check", context, { ticked }).effects.checkDc).toBe(-5);
		expect(rollModifiers(rules, "skill", context, { field: "error", ticked }).modifiers.map((entry) => entry.value)).toEqual([-1]);
		// What's left: the opponents' surprise penalty, which the system can't give them.
		expect(notes(rules), "the surprise penalty plays itself from M126").toHaveLength(0);
	});
});

describe("footing (p196)", () => {
	it("Equilibrium Basics counts falls 20 ft. shorter", () => {
		expect(effectsOf(rulesOf(["equilibrium-basics"]), "actor", {}).fallShorter).toBe(20);
	});

	it("Equilibrium Mastery's narrow surface box drops the Vision tag, the DC by 5 and the error range by 1; it tumbles at full Speed", () => {
		const rules = rulesOf(["equilibrium-mastery"]);
		const context = { skill: "acrobatics", check: "balance" };
		const refs = new Set(["narrowTags", "narrowDc", "narrowError"].map((id) => boxRef(rule(rules, id))));
		expect(refs.size).toBe(1);
		const effects = ruleEffects(rules, "check", context, { ticked: refs }).effects;
		expect(effects).toMatchObject({ dropTags: ["VIS"], checkDc: -5 });
		expect(rollModifiers(rules, "skill", context, { field: "error", ticked: refs }).modifiers.map((entry) => entry.value)).toEqual([-1]);
		expect(ruleEffects(rules, "check", { skill: "acrobatics", check: "tumble" }).offered).toEqual([]);
		expect(effectsOf(rules, "actor", {}).tumbleFull).toBe(true);
		expect(notes(rules)).toEqual([]);
	});

	it("Equilibrium Supremacy passes opponents", () => {
		const rules = rulesOf(["equilibrium-supremacy"]);
		expect(effectsOf(rules, "actor", {}).passOpponents).toBe(true);
		expect(notes(rules)).toEqual([]);
	});
});

describe("moving (p174, p194)", () => {
	it("Combat Mobility's Standard Move under Total Defense reaches twice the Speed", () => {
		expect(effectsOf(rulesOf(["combat-mobility"]), "actor", {}).totalDefenseMove).toBe(2);
	});

	it("Dash's running jumps go 25% farther", () => {
		expect(effectsOf(rulesOf(["dash"]), "actor", {}).runningJumpBonus).toBe(25);
		expect(notes(rulesOf(["dash"]))).toEqual([]);
	});
});

describe("Terrain Training (p208–209)", () => {
	it("each covers its terrains, and all but Aquatic and Urban count overland Speed 10 ft. higher there", () => {
		const covers = (file) => effectsOf(rulesOf([file]), "actor", {});
		expect(covers("aquatic-training")).toMatchObject({ terrainCovers: ["aquatic"] });
		expect(covers("aquatic-training").overlandTerrains).toBeUndefined();
		expect(covers("urban-training").overlandTerrains).toBeUndefined();
		expect(covers("desert-training")).toMatchObject({ terrainCovers: ["desert", "plains"], overlandTerrains: ["desert", "plains"] });
		for (const terrain of ["arctic", "forest", "jungle", "mountain", "swamp"]) {
			expect(covers(`${terrain}-training`)).toMatchObject({ terrainCovers: [terrain], overlandTerrains: [terrain] });
		}
	});

	it("each gives +2 insight to navigate in its terrain", () => {
		for (const file of TERRAIN_FEATS) {
			const navigate = rule(rulesOf([file]), "navigate");
			expect(navigate, file).toMatchObject({ roll: "knowledge", type: "insight", value: 2 });
		}
		const arctic = rulesOf(["arctic-training"]);
		expect(rollModifiers(arctic, "knowledge", { terrain: "forest" }).offered).toEqual([]);
		expect(rollModifiers(arctic, "knowledge", { terrain: "arctic" }).offered).toHaveLength(1);
	});

	it("Survival's synergy, 1 a 5 ranks: footing, climbing, traps in a forest, hiding outside a city, hearing", () => {
		const context = { ranks: { survival: 12 } };
		expect(rule(rulesOf(["arctic-training"], { context }), "footing")).toMatchObject({ type: "synergy", value: 2 });
		expect(rule(rulesOf(["mountain-training"], { context }), "climb")).toMatchObject({ value: 2, when: { check: "athletics.climb" } });
		expect(rule(rulesOf(["forest-training"], { context }), "traps").when).toMatchObject({ check: "security.installation", terrain: "forest" });
		expect(rule(rulesOf(["swamp-training"], { context }), "hearing").when.skill).toBe("notice");
		const jungle = rulesOf(["jungle-training"], { context });
		const hide = (terrain) => rollModifiers(jungle, "skill", { skill: "sneak", check: "hide", ...(terrain ? { terrain } : {}) });
		expect(hide("jungle").modifiers.map((entry) => entry.value)).toEqual([2]);
		expect(hide("urban").modifiers).toEqual([]);
		expect(hide(null).offered.map((entry) => entry.text)).toContain("Hiding in any terrain but urban");
	});

	it("Urban Training's and Card Shark's synergy are Streetwise's", () => {
		const context = { ranks: { streetwise: 10 } };
		expect(rule(rulesOf(["urban-training"], { context }), "tracking")).toMatchObject({ value: 2, when: { check: "survival.tracking" } });
		const shark = rulesOf(["card-shark"], { context });
		expect(rollModifiers(shark, "skill", { skill: "profession" }).modifiers.map((entry) => entry.value)).toEqual([2]);
	});

	it("Aquatic Training's insight, surprise, navigation and ambush count underwater wherever the water is (p208; F-101)", () => {
		const aquatic = rulesOf(["aquatic-training"]);
		const survival = (context) => rollModifiers(aquatic, "skill", { skill: "survival", ...context }).modifiers.map((entry) => entry.value);
		expect(survival({ terrain: "urban", statuses: ["underwater"] }), "underwater in a city").toEqual([2]);
		expect(survival({ terrain: "aquatic", statuses: [] })).toEqual([2]);
		expect(survival({ terrain: "urban", statuses: [] }), "dry in a city").toEqual([]);
		expect(rollModifiers(aquatic, "knowledge", { terrain: "urban", statuses: ["underwater"] }).offered).toHaveLength(1);
		expect(effectsOf(aquatic, "check", { skill: "tactics", check: "ambush", terrain: "urban", statuses: ["underwater"] }).terrainAmbush).toBe(true);
		expect(effectsOf(aquatic, "check", { skill: "tactics", check: "ambush", terrain: "urban", statuses: [] }).terrainAmbush).toBeUndefined();
	});

	it("Aquatic Training holds the breath longer by the Athletics ranks", () => {
		expect(effectsOf(rulesOf(["aquatic-training"], { context: { ranks: { athletics: 7 } } }), "actor", {}).breathRounds).toBe(7);
	});

	it("the notes keep only what the system can't tell", () => {
		for (const file of ["aquatic-training", "arctic-training", "jungle-training", "mountain-training", "swamp-training", "urban-training"]) {
			expect(notes(rulesOf([file])), file).toEqual([]);
		}
		// M89 made Aquatic Training's better cover a rise (module/rules/cover-feats.js).
		for (const file of ["desert-training", "forest-training"]) expect(notes(rulesOf([file])), file).toHaveLength(1);
	});
});

describe("class abilities (p46, p49, p75)", () => {
	it("Silent Rush adds 10 ft. of Speed and Woodcraft 1 insight; Trail Signs waives the tracking pace", () => {
		const scout = (option) => effectsOf(abilityRules("Scout", 20, { picks: pick("Scout", "Huntsman", option) }), "actor", {});
		expect(scout("silentRush").terrainSpeed).toBe(10);
		expect(scout("woodcraft").terrainInsight).toBe(1);
		for (const name of ["Scout", "Sleuth"]) {
			const ability = name === "Scout" ? "Huntsman" : "It's Elementary";
			const rules = abilityRules(name, 20, { picks: pick(name, ability, "trailSigns") });
			const changes = effectsOf(rules, "check", { skill: "survival", check: "tracking" }).tableRows;
			const read = (row) => readTable(DC_TABLES.tracking, [{ group: "surface", row: "soft" }, { group: "pace", row }], { changes });
			expect(read("full").error, name).toBe(1);
			expect(read("faster").error, name).toBe(3);
			expect(readTable(DC_TABLES.tracking, [{ group: "surface", row: "soft" }, { group: "pace", row: "full" }]).error).toBe(3);
		}
	});

	it("Woodcraft raises each Terrain feat's insight bonus, not other feats'", () => {
		const rules = rulesOf(["arctic-training", "advisor"]);
		const raised = raiseTreeInsight(rules, ["Arctic Training"], 1);
		expect(rule(raised, "insight").value).toBe(3);
		expect(rule(raised, "navigate").value).toBe(3);
		expect(raiseTreeInsight(rules, ["Arctic Training"], 0)).toBe(rules);
		expect(raised.filter((entry) => entry.name !== "Arctic Training")).toEqual(rules.filter((entry) => entry.name !== "Arctic Training"));
	});

	it("Overland Shortcut eases the team's travel", () => {
		const rules = abilityRules("Guide", 20);
		expect(effectsOf(rules, "actor", {}).overlandEase).toBe(true);
		expect(notes(rules).some((text) => /overland/i.test(text))).toBe(false);
	});
});
