/**
 * B7 of the live test's fixes: attack, defense and damage bonuses on the wrong weapon, at the wrong amount, or never
 * arriving (docs/plans/live-test-findings.md). Page numbers are PDF pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { abilitySource, derivedContextOf, heldAbilities, legacyOnce, sourceRules, weaponDescriptor } from "../../../module/rules/feat-rules.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { maneuverTricks } from "../../../module/rules/maneuvers.js";
import { headButtFlash } from "../../../module/rules/grapple.js";
import { cutHit } from "../../../module/rules/hits.js";
import { cutRolled } from "../../../module/rules/falling.js";
import { secretWeaponNames, secretWeaponWarnings } from "../../../module/rules/gear-feats.js";
import { allowedActions, cardOutcome } from "../../../module/rules/check-card.js";
import { dodgeApart } from "../../../module/rules/modifiers.js";
import { attackDefense, attributeDamage, burstsOnContact, coverDefense, criticalMissOptions } from "../../../module/rules/combat.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { wornProtection } from "../../../module/rules/gear.js";
import { reactionAttack } from "../../../module/rules/strikes.js";
import { derivedModifiers, effectsOf, rulesOf, total } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));

/** A class ability's rules, as a character holding it at a class level with the options given would have them. */
function abilityRules(file, name, { options = [], classLevel = 10, context = {} } = {}) {
	const definition = JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8")).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral: 1, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

const reaction = (file, id) => rulesOf([file]).find((rule) => rule.kind === "reaction" && (!id || rule.id === id || rule.key === id));

describe("a reaction's final attack is made with the card's weapon (p174–187; F-112)", () => {
	it("Snap Shot and Cleave strike again with the weapon that dropped the opponent, at whoever is targeted", () => {
		expect(reactionAttack(reaction("snap-shot"), "glock", ["glock", "knife"])).toEqual({ weapon: "glock", aim: null, club: false });
		expect(reactionAttack(reaction("cleave-basics"), "sword", ["sword"])).toEqual({ weapon: "sword", aim: null, club: false });
	});

	it("Remiss and Double Twirl strike the same opponent with the same weapon (p180)", () => {
		expect(reactionAttack(reaction("fencing-basics"), "rapier", ["rapier"])).toEqual({ weapon: "rapier", aim: "target", club: false });
		expect(reactionAttack(reaction("flail-basics"), "flail", ["flail"])).toEqual({ weapon: "flail", aim: "target", club: false });
	});

	it("an unarmed card's reaction stays unarmed, and a weapon no longer ready refuses", () => {
		expect(reactionAttack(reaction("brawling-supremacy"), null, ["knife"])).toEqual({ weapon: null, aim: null, club: false });
		expect(reactionAttack(reaction("snap-shot"), "glock", ["knife"]).weapon).toBe(false);
	});

	it("Combat Instincts strikes the attacker with a weapon the target chooses (p174; F-138)", () => {
		expect(reactionAttack(reaction("combat-instincts"), "glock", ["knife"])).toEqual({ weapon: undefined, aim: "attacker", club: false });
	});

	it("clubs again after a shotgun's clubbing: Cleave's is a melee attack with the same weapon (p179, p185)", () => {
		expect(reactionAttack(reaction("cleave-basics"), "shotgun", ["shotgun"], { clubbing: true })).toEqual({ weapon: "shotgun", aim: null, club: true });
		expect(reactionAttack(reaction("cleave-basics"), "shotgun", [], { clubbing: true }).club, "not once the shotgun's gone").toBe(false);
	});
});

describe("Bloodstain Resistant's Defense counts while dressed to the Lifestyle, unless obvious armor is worn (p203; F-091)", () => {
	const rules = rulesOf(["bloodstain-resistant"], { context: { appearance: 1 } });
	it("adds the positive appearance modifier to the derived Defense while dressed according to the Lifestyle", () => {
		expect(derivedModifiers(rules, { obviousArmor: false, dressed: true }).defense).toBe(1);
	});

	it("gives none dressed down, in obvious armor, or with no positive modifier", () => {
		expect(derivedModifiers(rules, { obviousArmor: false, dressed: false }).defense ?? 0, "dressed down").toBe(0);
		expect(derivedModifiers(rules, { obviousArmor: true, dressed: true }).defense ?? 0).toBe(0);
		expect(derivedModifiers(rulesOf(["bloodstain-resistant"], { context: { appearance: -1 } }), { obviousArmor: false, dressed: true }).defense ?? 0).toBe(0);
	});

	it("reads how the agent is dressed from their Wealth, and knows nothing of it for a character with none", () => {
		const feats = [];
		expect(derivedContextOf({ wealth: { dressed: true } }, [], { feats }).dressed).toBe(true);
		expect(derivedContextOf({ wealth: { dressed: false } }, [], { feats }).dressed).toBe(false);
		expect(derivedContextOf({}, [], { feats }).dressed).toBeUndefined();
	});

	it("reads obvious armor from any piece worn (p227)", () => {
		const vest = { type: "P", dr: { melee: 2, ranged: 2 }, defense: -1, acp: -1, speed: 0 };
		expect(wornProtection([vest]).obvious).toBe(false);
		expect(wornProtection([{ ...vest, obvious: true }]).obvious).toBe(true);
	});
});

describe("bonuses for resisting a maneuver count on the contest card's check (F-127)", () => {
	const resisting = (rule, action, extra = {}) => matchWhen(rule.when, { action, ...extra });
	it("Equilibrium Mastery's dodge bonus, on the check resisting a Trip and not the Trip's own (p196)", () => {
		const rule = rulesOf(["equilibrium-mastery"], { context: { featCount: { covert: 13 } } }).find((entry) => entry.id === "trip");
		expect(rule.value).toBe(13);
		expect(resisting(rule, "tripResist")).toBe(true);
		expect(resisting(rule, "trip")).toBe(false);
		expect(resisting(rule, "")).toBe(false);
	});

	it("Great Sword Basics' +2 with a readied 2-handed sword (p180)", () => {
		const rule = rulesOf(["great-sword-basics"]).find((entry) => entry.id === "trip");
		const sword = { kind: "melee", sub: "SW", hands: 2 };
		expect(resisting(rule, "tripResist", { armed: [sword] })).toBe(true);
		expect(resisting(rule, "tripResist", { armed: [] })).toBe(false);
	});

	it("the Brawler's Still Standing against a Bull Rush or Trip (p68)", () => {
		const rule = abilityRules("brawler", "Ploy", { options: ["stillStanding"] }).find((entry) => entry.id === "stillStanding2");
		expect(rule.value).toBe(4);
		expect(resisting(rule, "bullRushResist")).toBe(true);
		expect(resisting(rule, "tripResist")).toBe(true);
		expect(resisting(rule, "trip")).toBe(false);
	});

	it("the Transporter's You Better Think Again on a Stand Off's Resolve check with the cargo near (p85)", () => {
		const rule = abilityRules("transporter", "You Better Think Again", { classLevel: 10 }).find((entry) => entry.id === "standOff");
		expect(rule.value).toBe(5);
		expect(matchWhen(rule.when, { skill: "resolve", action: "standOff", cargoNear: true })).toBe(true);
		expect(matchWhen(rule.when, { skill: "resolve", action: "standOff", cargoNear: false })).toBe(false);
		expect(matchWhen(rule.when, { skill: "resolve", action: "", cargoNear: true })).toBe(false);
	});
});

describe("Mud in Your Eye is the Feint's trick, picked as it starts (p187; F-159)", () => {
	it("adds +4 to the Feint's check, once per opponent a combat", () => {
		const [trick] = maneuverTricks(rulesOf(["dirty-fighting-moves"]), "feint");
		expect(trick).toMatchObject({ key: "mudInYourEye", modifier: 4, oncePerOpponent: "combat" });
		expect(maneuverTricks(rulesOf(["dirty-fighting-moves"]), "trip")).toEqual([]);
	});
});

describe("dodge bonuses from rules go with the dodge bonus (p86, p51, p344; F-220)", () => {
	it("Eye of the Storm's and Foibles' bonuses are dodge bonuses, and pass the pack checks", () => {
		const eye = abilityRules("triggerman", "Eye of the Storm", { classLevel: 8 }).filter((entry) => entry.roll === "defense");
		expect(eye.map((entry) => entry.type)).toEqual(["dodge", "dodge", "dodge"]);
		const foibles = abilityRules("soldier", "Weapon Specialist", { options: ["foibles"] }).find((entry) => entry.id === "foibles");
		expect(foibles.type).toBe("dodge");
		for (const rule of eye) expect(ruleProblems(rule)).toEqual([]);
		expect(ruleProblems({ id: "x", kind: "modifier", roll: "skill", type: "dodge", value: 1 })).toContain("unknown modifier type dodge");
	});

	it("splits a target's modifiers: dodge bonuses add up apart, the rest stack by type", () => {
		const modifiers = [{ type: "dodge", value: 3 }, { type: "dodge", value: 3 }, { type: "gear", value: 2 }, { type: "gear", value: 1 }, { value: 1 }];
		expect(dodgeApart(modifiers)).toEqual({ dodge: 6, plain: 3 });
		expect(dodgeApart([])).toEqual({ dodge: 0, plain: 0 });
	});

	it("so that laser damage ignores them, as it does the character's own (p340)", () => {
		const defense = { total: 24, dodge: 0, size: 0 };
		expect(attackDefense(defense, { extraDodge: 6 })).toBe(30);
		expect(attackDefense(defense, { extraDodge: 6, ignoreDodge: true })).toBe(24);
	});
});

describe("a legacy ability from two classes comes once, at its added-up stage (p31; F-310)", () => {
	const doc = (file) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8"));
	const classAt = (id, file, level) => {
		const entry = doc(file);
		return { id, name: entry.name, level, table: entry.system.table, abilities: abilityLevels(entry.system.table.slice(0, level)), definitions: entry.system.abilities };
	};
	const classes = [classAt("s", "soldier", 10), classAt("c", "counter-terrorist", 10)];
	const legacy = legacyAbilities(classes);
	const perClass = classes.flatMap((cls) => heldAbilities({ classes: [cls], sources: { [cls.id]: cls.definitions }, legacy, picks: { [cls.id]: [] } }));
	const armorUse = (sources) => sources.filter((source) => /armor use/i.test(source.ref));

	it("each class's source has the added-up stage", () => {
		expect(legacy["armor use"]?.classes).toHaveLength(2);
		expect(armorUse(perClass)).toHaveLength(2);
	});

	it("only the first class's counts: Armor Use IV's +4 Defense, 1 off the penalty and one free piece", () => {
		const once = legacyOnce(perClass, legacy);
		expect(armorUse(once)).toHaveLength(1);
		const rules = sourceRules(once, { startingDice: 3 });
		expect(derivedModifiers(rules, { armor: "P" })).toMatchObject({ armorAcp: 1 });
		expect(derivedModifiers(rules, { armor: "P" }).defense).toBe(legacy["armor use"].stage);
		expect(rules.filter((rule) => rule.key === "armorUse")).toHaveLength(1);
	});

	it("leaves an ability held from one class alone", () => {
		const soldier = heldAbilities({ classes: [classes[0]], sources: { s: classes[0].definitions }, legacy: legacyAbilities([classes[0]]), picks: { s: [] } });
		expect(legacyOnce(soldier, legacyAbilities([classes[0]]))).toEqual(soldier);
	});
});

describe("Serviceman's bonus counts on the final attacks of a Suppressive Fire (p27, p363; F-325)", () => {
	const SPECIALTIES = fileURLToPath(new URL("../../../packs/src/specialties/", import.meta.url));
	const rule = JSON.parse(readFileSync(`${SPECIALTIES}serviceman.json`, "utf8")).system.rules.find((entry) => entry.id === "suppressiveFire");
	it("on a final attack from Suppressive Fire, and no other attack", () => {
		expect(matchWhen(rule.when, { action: "finalAttack", finalFrom: "suppressiveFire" })).toBe(true);
		expect(matchWhen(rule.when, { action: "finalAttack", finalFrom: "coverFire" })).toBe(false);
		expect(matchWhen(rule.when, { action: "standardAttack", finalFrom: "" })).toBe(false);
	});

	it("+1, and 1 more at Career Levels 5, 10, 15 and 20", () => {
		const value = (careerLevel) => sourceRules([{ ref: "origin:s", name: "Serviceman", source: "origin", grants: [], rules: [rule], options: [], pick: "", context: {} }],
			{ careerLevel })[0].value;
		expect([1, 4, 5, 20].map(value)).toEqual([1, 1, 2, 5]);
	});
});

describe("Head Butt is flash on top of unarmed damage to an opponent held (p187; F-160)", () => {
	const card = { touch: true, target: "held", hits: [{ total: 7 }] };
	it("is an effect of Brawling Basics, twice the damage, and no longer a benefit of its own", () => {
		const rules = rulesOf(["brawling-basics"]);
		expect(effectsOf(rules, "actor", {}).headButt).toBe(2);
		expect(rules.filter((rule) => rule.kind === "trick" && rule.group === "grapple").map((rule) => rule.key)).toEqual(["headButtPinned"]);
	});

	it("deals twice the damage rolled, on an unarmed hit or a grapple's Injure, to someone held", () => {
		expect(headButtFlash(card, { times: 2, holding: ["held"] })).toBe(14);
		expect(headButtFlash({ ...card, touch: false, unarmed: true }, { times: 2, holding: ["held"] })).toBe(14);
	});

	it("is not open without the feat, on a weapon's damage, or against someone not held", () => {
		expect(headButtFlash(card, { times: 0, holding: ["held"] })).toBe(0);
		expect(headButtFlash({ ...card, touch: false }, { times: 2, holding: ["held"] })).toBe(0);
		expect(headButtFlash(card, { times: 2, holding: [] })).toBe(0);
	});
});

describe("Hand of God turns back only an adjacent attacker's attack (p189; F-177)", () => {
	it("isn't offered for a shot from farther away", () => {
		const rule = rulesOf(["spirit-supremacy"]).find((entry) => entry.id === "handOfGodTurn");
		expect(matchWhen(rule.when, { statuses: ["totalDefense"], target: { adjacent: true } })).toBe(true);
		expect(matchWhen(rule.when, { statuses: ["totalDefense"], target: { adjacent: false } })).toBe(false);
	});
});

describe("Drivers Only's options go with any vehicle-mounted weapon, a firmpoint's included (p53–54, p295; F-217)", () => {
	const options = ["gunnery", "mostLethal", "vehicularInstinct"];
	const rules = abilityRules("wheelman", "Drivers Only", { options, classLevel: 20 }).filter((entry) => options.includes(entry.id));
	const m60 = (installedIn) => weaponDescriptor({ category: "gpmg", installedIn });
	it("a vehicle weapon, and a machine gun installed on a vehicle", () => {
		expect(rules).toHaveLength(3);
		for (const rule of rules) {
			expect(matchWhen(rule.when, { weapon: weaponDescriptor({ category: "vehicle" }), increments: 1 }), rule.id).toBe(true);
			expect(matchWhen(rule.when, { weapon: m60("truck"), increments: 1 }), rule.id).toBe(true);
		}
	});

	it("not one carried", () => {
		for (const rule of rules) expect(matchWhen(rule.when, { weapon: m60(""), increments: 1 }), rule.id).toBe(false);
	});
});

describe("an attack's threat can't be activated once its damage is rolled (p68, p331; F-250)", () => {
	const card = (attack) => ({
		natural: 20, bonus: 5, cap: null, threat: 20, error: 1, dc: 15, take: 0, mode: "active", boostable: true, threatCost: 1, boosts: [],
		threatDice: 0, errorDice: 0, attack: { action: "standardAttack", ...attack }
	});
	const user = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };
	it("offers it before the damage, and not after", () => {
		const before = card({});
		expect(allowedActions(cardOutcome(before), user, before)).toContain("threat");
		const after = card({ damageMessage: "abc" });
		expect(allowedActions(cardOutcome(after), user, after)).not.toContain("threat");
	});
});

describe("Martial Arts puts its attribute in both of a Kick's Strength modifiers (p188, p360; F-273)", () => {
	const unarmed = { kind: "unarmed", melee: true, ranged: false };
	const damage = (mods, action, strength) => attributeDamage({ strength, kick: action === "kick" })
		+ total(rulesOf(["martial-arts"], { context: { mod: mods }, choices: { "martial-arts": "dex" } }), "damage", { weapon: unarmed, action, feats: [] });
	it("a Kick adds the Dexterity modifier twice: +14 for Dex +7", () => {
		expect(damage({ str: 4, dex: 7 }, "kick", 18)).toBe(14);
		expect(damage({ str: 4, dex: 7 }, "standardAttack", 18)).toBe(7);
	});

	it("with no Strength bonus to double, still twice the chosen one", () => {
		expect(damage({ str: -1, dex: 3 }, "kick", 8)).toBe(6);
		expect(damage({ str: 2, dex: -1 }, "kick", 14)).toBe(-1);
	});
});

describe("Bounce bars only a hurled weapon that bursts or explodes on contact (p356, p345, p183; F-274)", () => {
	it("a grenade or thrown bomb may be bounced, a molotov cocktail not", () => {
		expect(burstsOnContact({ name: "Grenade, fragmentation (×3)", qualityCodes: ["BLS"] })).toBe(false);
		expect(burstsOnContact({ name: "Bomb, pipe (×4)", qualityCodes: ["BLS"] })).toBe(false);
		expect(burstsOnContact({ name: "Molotov cocktail (×2)", qualityCodes: ["AP", "BLS"] })).toBe(true);
		expect(burstsOnContact({ name: "Knife, throwing", qualityCodes: [] })).toBe(false);
	});
});

describe("CQB Supremacy and Sharpshooter Basics each take 1/4 off cover (p183, p184; F-275)", () => {
	it("leave 1/4 of 3/4 cover between them within CQB Range", () => {
		const rules = rulesOf(["cqb-supremacy", "sharpshooter-basics"]);
		const context = { band: "cqb", weapon: { ranged: true, kind: "handgun" }, feats: ["CQB Supremacy", "Sharpshooter Basics"] };
		const step = effectsOf(rules, "attack", context).coverStep;
		expect(step).toBe(2);
		expect(coverDefense(3, { coverStep: step })).toBe(coverDefense(1));
		expect(effectsOf(rules, "attack", { ...context, band: "long" }).coverStep, "beyond CQB Range, Sharpshooter's alone").toBe(1);
	});
});

describe("Mow Down's final attack is at a standard character only (p52; F-287)", () => {
	it("is refused against a special character, as Contempt's is (p176)", () => {
		const rule = abilityRules("soldier", "Weapon Specialist", { options: ["mowDown"] }).find((entry) => entry.key === "mowDown");
		const armed = [{ kind: "firearm", proficiency: "rifle" }];
		expect(rule.when.targetSpecial).toBe(false);
		expect(matchWhen({ targetSpecial: rule.when.targetSpecial }, { armed, target: { special: true } })).toBe(false);
		expect(matchWhen({ targetSpecial: rule.when.targetSpecial }, { armed, target: { special: false } })).toBe(true);
	});
});

describe("Fall Guy cuts each die of dealt damage it knows the dice of (p83; F-239)", () => {
	it("1, 6, 2, 5, 3 less 2 a die, never under 1, is 10", () => {
		expect(cutRolled(17, [1, 6, 2, 5, 3], 2)).toBe(10);
		expect(cutRolled(20, [1, 6, 2, 5, 3], 2), "what else was added stays").toBe(13);
	});

	it("a hit with its dice is cut die by die, one without by the total", () => {
		const cuts = { collision: { perDie: 2 }, falling: { perDie: 2 } };
		expect(cutHit({ amounts: [17], types: ["collision"], dice: 5, rolled: [[1, 6, 2, 5, 3]] }, cuts).amounts).toEqual([10]);
		expect(cutHit({ amounts: [17], types: ["falling"], dice: 5, rolled: [[1, 6, 2, 5, 3]] }, cuts).amounts).toEqual([10]);
		expect(cutHit({ amounts: [17], types: ["collision"], dice: 5 }, cuts).amounts).toEqual([7]);
		expect(cutHit({ amounts: [17], types: ["lethal"], dice: 5, rolled: [[1, 6, 2, 5, 3]] }, cuts).amounts).toEqual([17]);
	});
});

describe("Secret Weapon names its weapon from Level 1, with Favored Gear (p80; F-257)", () => {
	const favored = (pick) => ({ name: "Favored Gear", pick });
	it("a cyclone goes with the weapon Favored Gear picks before Signature Gear comes", () => {
		expect(secretWeaponNames([favored("Survival knife")])).toEqual(["survival knife"]);
		expect(secretWeaponNames([favored("Survival knife"), { name: "Signature Gear", pick: "Survival knife" }])).toEqual(["survival knife"]);
		expect(secretWeaponNames([favored("@pick")])).toEqual([]);
	});

	it("with several Favored Gear and no Signature Gear, any of their picks", () => {
		expect(secretWeaponNames([favored("Survival knife"), favored("Sedan")])).toEqual(["survival knife", "sedan"]);
	});

	it("warns of a Level 1 pick that isn't a melee or hurled weapon", () => {
		const weapons = [{ name: "M16A2", kind: "firearm" }, { name: "Survival knife", kind: "melee" }];
		expect(secretWeaponWarnings([favored("M16A2")], weapons).map((entry) => entry.key)).toEqual(["spycraft.warnings.secretWeaponKind"]);
		expect(secretWeaponWarnings([favored("Survival knife")], weapons)).toEqual([]);
		expect(secretWeaponWarnings([favored("M16A2"), favored("Survival knife")], weapons), "which is the secret weapon can't be told").toEqual([]);
	});
});

describe("Safe Attack's dearer stray rows can be bought (p71, p332; F-313)", () => {
	const keys = (dice) => criticalMissOptions("firearm", dice, 4, 1, 2).map((row) => row.key);
	it("an error range of 1–4: the hit beside the target for 4 dice, the hit within 30 ft. for 6", () => {
		expect(keys(1)).toEqual(["dud"]);
		expect(keys(2)).toEqual(["jam"]);
		expect(keys(3)).toEqual(["broken"]);
		expect(keys(4)).toEqual(["hitsAdjacent", "chamberExplosion"]);
		expect(keys(6)).toEqual(["hitsNearby", "chamberExplosion"]);
	});

	it("without it, the table's own prices", () => {
		expect(criticalMissOptions("firearm", 2, 4).map((row) => row.key)).toEqual(["jam", "hitsAdjacent"]);
		expect(criticalMissOptions("firearm", 4, 4).map((row) => row.key)).toEqual(["hitsNearby", "chamberExplosion"]);
	});
});

describe("standard damage is one thing wherever it's dealt (p80, p359, p453; F-256)", () => {
	const rules = rulesOf(["signature-gear", "trademark-gear"], { picks: { "signature-gear": "Survival knife", "trademark-gear": "Survival knife" } });
	const knife = { ...weaponDescriptor({ subCategory: "KN", hands: 1, pick: { source: "possession" } }, { name: "Survival knife", category: "edged" }), readied: true };
	it("Signature and Trademark Gear's damage counts in a grapple's Injure as in a cyclone, neither being bound to a Standard Attack", () => {
		const cyclone = total(rules, "damage", { action: "standardAttack", trick: "none", weapon: knife });
		expect(cyclone).toBeGreaterThan(0);
		expect(total(rules, "damage", { action: "grapple", trick: "none", weapon: knife })).toBe(cyclone);
	});
});
