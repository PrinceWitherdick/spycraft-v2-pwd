import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { timeOverrides } from "../../module/rules/action-time.js";
import { THEMED_GRADE, contactGrade, laterThemes } from "../../module/rules/contacts.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { alwaysReadyFor, armedWith, ruleEffects, sourceRules, weaponDescriptor } from "../../module/rules/feat-rules.js";

/** M67: weapons in hand, and the Contacts feats' later contacts. */

const pack = (dir, file) => JSON.parse(fs.readFileSync(`packs/src/${dir}/${file}.json`, "utf8"));

/** A feat's rules as an agent holding it has them (sourceRules). */
const featRules = (file, context = {}) => {
	const doc = pack("feats", file);
	return sourceRules([{ ref: `feat:${file}`, name: doc.name, source: "feat", grants: [], rules: doc.system.rules, options: [], context: {} }], context);
};

/** A class ability's rules, its options chosen. */
const abilityRules = (file, name, options = []) => {
	const ability = pack("classes", file).system.abilities.find((entry) => entry.name === name);
	return sourceRules([{ ref: `ability:${file}:${name}`, name, source: "ability", grants: [], rules: ability.rules, options, context: { classLevel: 9 } }]);
};

const weapon = (system, name = "Smoke weapon", id = "w1") => ({ id, name, system: { ready: "stowed", carried: true, hands: 1, ...system } });
const knife = weapon({ category: "edged", subCategory: "KN" }, "Knife, survival (dagger)");
const shuriken = weapon({ category: "hurled", subCategory: "TW" }, "Shuriken", "w2");
const grenade = weapon({ category: "hurled", subCategory: "HG" }, "Frag grenade", "w3");
const descriptorOf = (item) => weaponDescriptor(item.system, { name: item.name, id: item.id });

describe("always readied weapons (Knife Basics, Steel Rain, p181, p184)", () => {
	it("counts a carried knife as readied with Knife Basics, but not one dropped or left behind", () => {
		const rules = featRules("knife-basics");
		expect(alwaysReadyFor(rules, descriptorOf(knife), knife.system)).toBe(true);
		expect(alwaysReadyFor(rules, descriptorOf(knife), { ready: "dropped" })).toBe(false);
		expect(alwaysReadyFor(rules, descriptorOf(knife), { carried: false })).toBe(false);
		expect(alwaysReadyFor(rules, descriptorOf(shuriken), shuriken.system)).toBe(false);
		expect(alwaysReadyFor([], descriptorOf(knife), knife.system)).toBe(false);
	});

	it("counts Steel Rain's hurled weapons, never one with a blast increment", () => {
		const rules = featRules("steel-rain");
		expect(alwaysReadyFor(rules, descriptorOf(shuriken), shuriken.system)).toBe(true);
		expect(alwaysReadyFor(rules, descriptorOf(grenade), grenade.system)).toBe(false);
	});

	it("puts them among the weapons held ready for the armed condition", () => {
		const stowedRifle = weapon({ category: "assaultRifle" }, "Rifle", "w4");
		const names = (rules) => armedWith([knife, shuriken, grenade, stowedRifle], { rules }).map((entry) => entry.name);
		expect(names([])).toEqual([]);
		expect(names(featRules("knife-basics"))).toEqual(["Knife, survival (dagger)"]);
		expect(names([...featRules("knife-basics"), ...featRules("steel-rain")])).toEqual(["Knife, survival (dagger)", "Shuriken"]);
	});

	it("draws them as a free action, by the weapon in hand", () => {
		const rules = [...featRules("knife-basics"), ...featRules("steel-rain")];
		const fits = (item) => timeOverrides(rules, "draw", "half").filter((rule) => matchWhen(rule.when, { weapon: descriptorOf(item) }) !== false);
		expect(fits(knife).map((rule) => rule.name)).toEqual(["Knife Basics"]);
		expect(fits(shuriken).map((rule) => rule.name)).toEqual(["Steel Rain"]);
		expect(fits(grenade)).toEqual([]);
	});
});

describe("Whatever's Handy (p67)", () => {
	it("marks improvised weapons held ready, which its Defense bonus asks for", () => {
		const club = weapon({ category: "blunt", ready: "drawn" }, "Improvised: Club, heavy", "w5");
		const armed = armedWith([club, { ...knife, system: { ...knife.system, ready: "drawn" } }], { improvised: (item) => item.id === "w5" });
		expect(armed.map((entry) => [entry.name, entry.improvised])).toEqual([["Improvised: Club, heavy", true], ["Knife, survival (dagger)", false]]);
		const defense = abilityRules("brawler", "Whatever's Handy").find((rule) => rule.roll === "derived");
		expect(matchWhen(defense.when, { armed })).toBe(true);
		expect(matchWhen(defense.when, { armed: armed.slice(1) })).toBe(false);
	});
});

describe("fire actions (p174, p182–185)", () => {
	it("Autofire Basics makes Cover Fire a half action once a round", () => {
		const [rule] = timeOverrides(featRules("autofire-basics"), "coverFire", "full");
		expect([rule.value.time, rule.uses]).toEqual(["half", { per: "round", max: 1 }]);
	});

	it("Battle Hardened takes 3 off a suppressed character's −4 with attacks and skills", () => {
		const rules = featRules("battle-hardened").filter((rule) => rule.kind === "modifier" && rule.when?.status === "suppressed");
		expect(rules.map((rule) => [rule.roll, rule.value])).toEqual([["attack", 3], ["skill", 3]]);
	});

	it("Trick Shot strafes with a hurled weapon at 1 shot and half damage, never a grenade", () => {
		const rules = featRules("trick-shot");
		const strafe = (item) => ruleEffects(rules, "attack", { action: "strafe", weapon: descriptorOf(item) }).effects;
		expect(strafe(shuriken)).toMatchObject({ strafeMode: true, strafeShots: 1, damageScale: 0.5 });
		expect(strafe(grenade).strafeMode).toBeUndefined();
		// A Standard Attack with the shuriken keeps its full damage.
		expect(ruleEffects(rules, "attack", { action: "standardAttack", weapon: descriptorOf(shuriken) }).effects.damageScale).toBeUndefined();
	});

	it("Steel Rain lays down fire with a hurled weapon; Flamethrower Basics ignores imprecise", () => {
		expect(ruleEffects(featRules("steel-rain"), "attack", { action: "coverFire", weapon: descriptorOf(shuriken) }).effects.layDownFire).toBe(true);
		const flamer = descriptorOf(weapon({ category: "flamethrower" }, "Flamethrower"));
		expect(ruleEffects(featRules("flamethrower-basics"), "attack", { weapon: flamer }).effects.ignoreImprecise).toBe(true);
	});

	it("Marksmanship Basics braces with each Aim", () => {
		expect(ruleEffects(featRules("marksmanship-basics"), "actor", {}).effects.aimBraces).toBe(true);
	});
});

describe("handling actions made cheaper (p53, p85, p177)", () => {
	it("Gun-Fu picks up a firearm as a free action, and nothing else", () => {
		const rules = abilityRules("triggerman", "Gun-Fu");
		const [rule] = timeOverrides(rules, "pickUp", "half");
		expect(matchWhen(rule.when, { weapon: descriptorOf(weapon({ category: "servicePistol" }, "Pistol")) })).toBe(true);
		expect(matchWhen(rule.when, { weapon: descriptorOf(knife) })).toBe(false);
		expect(timeOverrides(rules, "draw", "half")).toEqual([]);
	});

	it("Quick Draw still covers picking a weapon up", () => {
		expect(timeOverrides(featRules("quick-draw"), "pickUp", "half")).toHaveLength(1);
	});

	it("Gunnery fires a vehicle weapon's full-action attack in a half action, only when chosen", () => {
		const chosen = abilityRules("wheelman", "Drivers Only", ["gunnery"]);
		const [rule] = timeOverrides(chosen, "standardAttack", "full");
		expect(matchWhen(rule.when, { weapon: descriptorOf(weapon({ category: "vehicle", subCategory: "cannon" }, "Cannon")) })).toBe(true);
		expect(matchWhen(rule.when, { weapon: descriptorOf(weapon({ category: "rocketLauncher" }, "Launcher")) })).toBe(false);
		expect(timeOverrides(abilityRules("wheelman", "Drivers Only", ["mostLethal"]), "standardAttack", "full")).toEqual([]);
	});
});

describe("the Contacts feats' later contacts (p203–207)", () => {
	it("start a themed Networking contact at associate grade", () => {
		expect(THEMED_GRADE).toBe("associate");
		expect(contactGrade({ base: "acquaintance", source: "networking", themed: true })).toBe("associate");
		expect(contactGrade({ base: "acquaintance", improvements: 1, source: "networking", themed: true })).toBe("confederate");
		// A base already higher stays; a contact from elsewhere isn't Networking's.
		expect(contactGrade({ base: "confederate", source: "networking", themed: true })).toBe("confederate");
		expect(contactGrade({ base: "acquaintance", source: "feat", themed: true })).toBe("acquaintance");
		expect(contactGrade({ base: "acquaintance", source: "networking" })).toBe("acquaintance");
	});

	it("list each Contacts feat's theme once", () => {
		const rules = [...featRules("academic-contacts"), ...featRules("street-contacts"), ...featRules("academic-contacts")];
		expect(laterThemes(rules)).toEqual([
			{ feat: "Academic Contacts", theme: "academic or scholastic" },
			{ feat: "Street Contacts", theme: "street" }
		]);
	});

	it("give every Contacts feat a theme, and no note left about it", () => {
		const files = fs.readdirSync("packs/src/feats").filter((file) => file.endsWith("-contacts.json")).map((file) => file.replace(/\.json$/, ""));
		expect(files).toHaveLength(15);
		for (const file of files) {
			const rules = featRules(file);
			expect(laterThemes(rules), file).toHaveLength(1);
			expect(rules.some((rule) => rule.kind === "note" && /associate/.test(rule.text)), file).toBe(false);
		}
	});
});
