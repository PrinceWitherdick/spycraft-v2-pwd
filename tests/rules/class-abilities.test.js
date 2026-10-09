import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityKey, abilityLevels, doublesDice, legacyAbilities, splitAbilities } from "../../module/rules/classes.js";
import { classFeatCounts, derivedModifiers, doubledDiceOf, heldAbilities, sourceGrants, sourceRules } from "../../module/rules/feat-rules.js";
import { npcAbilities } from "../../module/rules/npc.js";

const DIR = fileURLToPath(new URL("../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");
const named = (name) => CLASSES.find((doc) => doc.name === name);

/**
 * A character with levels in one class, as module/rules/agent.js sees it: its abilities' rules and grants.
 * @param {object} doc A class document from packs/src/classes.
 * @param {number} level
 * @param {object} [options]
 * @param {{ability: string, option: string}[]} [options.picks]
 * @param {object} [options.context] The character's part of the formula context.
 */
function heldAt(doc, level, { picks = [], context = {} } = {}) {
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	const sources = heldAbilities({
		classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks }
	});
	return { rules: sourceRules(sources, context), grants: sourceGrants(sources, context) };
}

/** What the code tables used to count, read from the table's own entries (p31, p35, p37, p50). */
function tableCount(doc, level, keys) {
	return doc.system.table.slice(0, level).flatMap((row) => splitAbilities(row.abilities)).filter((entry) => keys.includes(abilityKey(entry))).length;
}

describe("class abilities as data: the same as the old code tables (M19)", () => {
	it("every class's Bonus Feat, Smooth Operator and Black Hat count as the tables name them", () => {
		for (const doc of CLASSES) {
			for (let level = 1; level <= doc.system.table.length; level++) {
				const counts = classFeatCounts(heldAt(doc, level).rules);
				// Intense Study (p43) is a bonus feat too, which the old table missed.
				expect(counts.bonus, `${doc.name} ${level}`).toBe(tableCount(doc, level, ["bonus feat", "intense study"]));
				// The expert classes' own temporary feats (SWAT, Art of War, Outrider…, p71–83) count too, which the old table missed.
				expect(counts.temporary, `${doc.name} ${level}`).toBe(tableCount(doc, level, [
					"smooth operator", "black hat", "swat", "art of war", "outrider", "any time any place", "renaissance man"
				]));
			}
		}
	});

	it("the core abilities double the dice they did (p65)", () => {
		const expected = {
			Soldier: { attack: true, attributes: [], checks: [] },
			Intruder: { attack: false, attributes: ["dex"], checks: [] },
			Sleuth: { attack: false, attributes: ["cha", "wis"], checks: [] },
			Snoop: { attack: false, attributes: ["int", "wis"], checks: [] },
			Wheelman: {
				attack: false, attributes: [],
				checks: ["maneuverFoot", "maneuverVehicle", "maneuverPersonalVehicle", "maneuverCrewedVehicle", "maneuverAnimal", "mechanics.repair"]
			}
		};
		for (const [name, value] of Object.entries(expected)) {
			expect(doubledDiceOf(heldAt(named(name), 1).rules), name).toMatchObject(value);
		}
		const driven = doubledDiceOf(heldAt(named("Wheelman"), 1).rules);
		expect(doublesDice(driven, { attribute: "dex", skill: "mechanics", check: "repair" })).toBe(true);
		expect(doublesDice(driven, { attribute: "dex", skill: "electronics", check: "repair" })).toBe(false);
		expect(doubledDiceOf(heldAt(named("Advocate"), 1).rules).abilities).toEqual([]);
	});
});

describe("base class abilities (p32–53)", () => {
	it("Fortunes of War's DR follows its stage (p51)", () => {
		expect(derivedModifiers(heldAt(named("Soldier"), 2).rules, {})).toMatchObject({ drMelee: 1, drRanged: 1 });
		expect(derivedModifiers(heldAt(named("Soldier"), 11).rules, {})).toMatchObject({ drMelee: 2, drRanged: 2 });
		expect(derivedModifiers(heldAt(named("Soldier"), 11).rules, { marks: ["fortunesOfWar"] })).toMatchObject({ drMelee: 4 });
	});

	it("Armor Use's Defense in armor only (p51)", () => {
		const rules = heldAt(named("Soldier"), 8).rules;
		expect(derivedModifiers(rules, { armor: "M" }).defense).toBe(2);
		expect(derivedModifiers(rules, { armor: "none" }).defense).toBeUndefined();
	});

	it("Uncanny Dodge's stages come one at a time (p33)", () => {
		const texts = (level) => heldAt(named("Explorer"), level).rules.filter((rule) => rule.name === "Uncanny Dodge").map((rule) => rule.id);
		expect(texts(4)).toEqual(["keep"]);
		expect(texts(12)).toEqual(["keep", "flank", "devicesSave", "devices"]);
	});

	it("Fight On's picks become feats or proficiencies (p51)", () => {
		const picks = [{ ability: "fight on", option: "feat" }, { ability: "fight on", option: "proficiencies" }, { ability: "fight on", option: "feat" }];
		const held = heldAt(named("Soldier"), 5, { picks });
		expect(classFeatCounts(held.rules).bonus).toBe(2);
		expect(held.grants.find((grant) => grant.type === "proficiency").value).toBe(2);
	});

	it("Scout's sneak attack dice and Rough Living's Defense (p45)", () => {
		expect(derivedModifiers(heldAt(named("Scout"), 12).rules, {})).toMatchObject({ sneakAttack: 3, defense: 4 });
	});

	it("Rugged, Brilliant and Perceptive raise the score by the table's number (p33, p43, p47)", () => {
		expect(heldAt(named("Explorer"), 9).grants.find((grant) => grant.type === "attribute")).toMatchObject({ key: "con", value: 2 });
		expect(heldAt(named("Scientist"), 18).grants.find((grant) => grant.type === "attribute")).toMatchObject({ key: "int", value: 5 });
	});

	it("Master Key raises Computers and Science to career level + 6, + 7, + 8 (p37)", () => {
		const max = (level) => heldAt(named("Hacker"), level).grants.filter((grant) => grant.type === "maxRank").map((grant) => grant.value);
		expect(max(2)).toEqual([3, 3]);
		expect(max(19)).toEqual([5, 5]);
	});

	it("an all-over-the-world ability succeeds up to class level + 20 with its skills (p33)", () => {
		const rules = heldAt(named("Explorer"), 7, { context: {} }).rules.filter((rule) => rule.key === "autoSucceed");
		expect(rules.map((rule) => [rule.value, rule.when.skill])).toEqual([[7, ["athletics", "cultures"]]]);
	});
});

describe("an NPC's class ability quality reads the written ability (p448)", () => {
	const definition = (className, abilityName) => {
		const ability = named(className).system.abilities.find((entry) => entry.name === abilityName);
		return { name: ability.name, grants: ability.grants, rules: ability.rules };
	};

	it("takes the stage its quality names, and its Threat Level as the class level", () => {
		const sources = npcAbilities([{ choice: "Fortunes of war II", definition: definition("Soldier", "Fortunes of War") }], 6);
		expect(derivedModifiers(sourceRules(sources), {})).toMatchObject({ drMelee: 2, drRanged: 2 });
		const allOver = npcAbilities([{ choice: "All over the world", definition: definition("Explorer", "All Over the World") }], 6);
		expect(sourceRules(allOver).find((rule) => rule.key === "autoSucceed").value).toBe(6);
	});

	it("does nothing until the ability's data is known", () => {
		expect(npcAbilities([{ choice: "Evasion I", definition: null }], 4)).toEqual([]);
	});
});
