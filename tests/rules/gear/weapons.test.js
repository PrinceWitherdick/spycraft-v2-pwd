import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/files.js";
import { attackKind } from "../../../module/rules/combat.js";
import { parseAmmo } from "../../../module/rules/gear-codes.js";
import { gearEntryOf, heldGear, upgradeEffects, upgradedWeapon } from "../../../module/rules/gear-rules.js";
import { boxRef, rollModifiers, ruleEffects, ruleNotes, sourceRules } from "../../../module/rules/feat-rules.js";

const WEAPONS = readPack("weapons");

/**
 * A character's rules from weapons they own, as module/rules/agent.js gathers them. Each weapon's id is its file name.
 * @param {string[]} files File names in packs/src/weapons, without .json.
 * @param {object} [changes] Changes to every weapon's system data (carried, condition…).
 * @returns {object[]}
 */
function rulesOf(files, changes = {}) {
	return sourceRules(heldGear(files.map((file) => {
		const doc = WEAPONS.get(`${file}.json`);
		return gearEntryOf({ id: file, type: doc.type, name: doc.name, system: { ...doc.system, ...changes } });
	})));
}

/** The total a roll's certain (or ticked) modifiers add to a field, and the texts of those it asks about. */
const roll = (rules, kind, context, { ticked, field } = {}) => {
	const result = rollModifiers(rules, kind, context, { ticked, field });
	return { total: result.modifiers.reduce((sum, modifier) => sum + Number(modifier.value), 0), asked: result.offered.map((entry) => entry.text) };
};

/** The attack effects that apply with the boxes ticked. */
const effects = (rules, context, ticked) => ruleEffects(rules, "attack", context, { ticked }).effects;

/** Every box ticked: the refs of all rules. */
const all = (rules) => new Set(rules.map((rule) => rule.ref));

/** An attack with a weapon, as attack.js's context names it. */
const withWeapon = (id, extra = {}) => ({ weapon: { id, ranged: true }, action: "standardAttack", ...extra });

describe("weapons as data (p305–317)", () => {
	it("a garrote helps skill checks in a Grapple, an escape knife Escape, a ninja-to Climb (p305–306)", () => {
		const garrote = rulesOf(["garrote-cal2"]);
		expect(roll(garrote, "skill", { skill: "athletics", action: "grapple" }).asked).toEqual(["Using the garrote in the Grapple"]);
		expect(roll(garrote, "skill", { skill: "athletics", action: "grapple" }, { ticked: all(garrote) }).total).toBe(2);
		expect(roll(garrote, "skill", { skill: "athletics", action: "trip" }).asked).toEqual([]);

		const knife = rulesOf(["knife-escape-cal1"]);
		expect(roll(knife, "skill", { skill: "athletics", check: "escape" }, { ticked: all(knife) }).total).toBe(2);
		expect(roll(knife, "skill", { skill: "athletics", check: "climb" }, { ticked: all(knife) }).total).toBe(0);

		const ninjaTo = rulesOf(["ninja-to-cal2"]);
		expect(roll(ninjaTo, "skill", { skill: "athletics", check: "climb" }, { ticked: all(ninjaTo) }).total).toBe(1);
		// Gear bonuses don't stack: the type is "gear".
		expect(rollModifiers(ninjaTo, "skill", { skill: "athletics", check: "climb" }, { ticked: all(ninjaTo) }).modifiers[0].type).toBe("gear");
	});

	it("only gear in use brings its rules: not left behind, not broken (p226)", () => {
		const context = { skill: "athletics", action: "grapple" };
		expect(roll(rulesOf(["garrote-cal2"], { carried: false }), "skill", context).asked).toEqual([]);
		expect(roll(rulesOf(["garrote-cal2"], { condition: "broken" }), "skill", context).asked).toEqual([]);
	});

	it("a sap's damage stands in for unarmed damage on a Pummel (p305)", () => {
		const sap = rulesOf(["sap-cal1"]);
		const unarmed = { weapon: { id: null, kind: "unarmed" } };
		expect(effects(sap, { ...unarmed, action: "pummel" }, all(sap)).baseDamage).toBe("1d6");
		expect(effects(sap, { ...unarmed, action: "standardAttack" }, all(sap)).baseDamage).toBeUndefined();
	});

	it("a general purpose machine gun takes −2 unbraced, and only with that gun (p313)", () => {
		const rules = rulesOf(["fn-mag-7-62x51mm-nato-cal4"]);
		expect(roll(rules, "attack", withWeapon("fn-mag-7-62x51mm-nato-cal4", { braced: false })).total).toBe(-2);
		expect(roll(rules, "attack", withWeapon("fn-mag-7-62x51mm-nato-cal4", { braced: true })).total).toBe(0);
		expect(roll(rules, "attack", withWeapon("another-gun", { braced: false })).total).toBe(0);
	});

	it("a pump-action shotgun helps the first Intimidate check of a combat, once (p312)", () => {
		const rules = rulesOf(["remington-model-870-12-gauge-shot-cal3"]);
		const intimidate = { skill: "intimidate", combat: true };
		const offered = rollModifiers(rules, "skill", intimidate).offered;
		expect(offered.map((entry) => entry.rule.uses)).toEqual([{ per: "combat", max: 1 }]);
		expect(roll(rules, "skill", intimidate, { ticked: all(rules) }).total).toBe(1);
		expect(rollModifiers(rules, "skill", intimidate, { usesLeft: () => 0 }).offered).toEqual([]);
	});

	it("both barrels of a break-action shotgun: one box for −4 to hit, double damage and 2 shots (p311; M137)", () => {
		const id = "winchester-model-21-12-gauge-shot-cal3";
		const rules = rulesOf([id]);
		const boxes = new Set(rules.map(boxRef));
		expect(new Set(rules.filter((rule) => rule.box).map(boxRef)).size).toBe(1);
		expect(roll(rules, "attack", withWeapon(id), { ticked: boxes }).total).toBe(-4);
		expect(effects(rules, withWeapon(id), boxes)).toMatchObject({ damageScale: 2, extraShots: 1 });
		expect(effects(rules, withWeapon(id), new Set()).damageScale).toBeUndefined();
		expect(effects(rules, withWeapon(id), new Set()).extraShots).toBeUndefined();
	});

	it("the Savage Model 24 fires one barrel an attack, and every other both-barrels shotgun spends 2 shots (p311; M137)", () => {
		const docs = [...WEAPONS.values()].filter((doc) => doc.system);
		const savage = docs.filter((doc) => doc.name.startsWith("Savage Arms Model 24"));
		expect(savage).toHaveLength(10);
		for (const doc of savage) expect((doc.system.rules ?? []).map((rule) => rule.id), doc.name).not.toContain("bothBarrels");
		for (const doc of docs.filter((entry) => (entry.system.rules ?? []).some((rule) => rule.id === "bothBarrels"))) {
			expect(doc.system.category, doc.name).toBe("breakActionShotgun");
			expect(doc.system.rules.find((rule) => rule.id === "bothBarrelsShot")?.key, doc.name).toBe("extraShots");
		}
	});

	it("the Carl Gustav's airburst makes the Reflex save harder, with an HE rocket (p317)", () => {
		const id = "bofors-carl-gustav-cal4";
		const rules = rulesOf([id]);
		expect(effects(rules, withWeapon(id, { ammo: "highExplosive" }), all(rules)).reduceDcBonus).toBe(5);
		// Only its factory 2× sight is asked about (aimed or not, M119); the airburst isn't, with a HEAT rocket.
		expect(ruleEffects(rules, "attack", withWeapon(id, { ammo: "heat" })).offered.filter((entry) => !String(entry.rule.id).startsWith("upg-"))).toEqual([]);
	});

	it("error ranges: a Minimi with M16 magazines +1 (p313)", () => {
		const minimi = rulesOf(["fn-minimi-5-56x45mm-nato-cal4"]);
		expect(roll(minimi, "attack", withWeapon("fn-minimi-5-56x45mm-nato-cal4"), { ticked: all(minimi), field: "error" }).total).toBe(1);
		// A SPAS-12's pump action is the weapon's own switch now, no box on the attack (tests/rules/gear/m81-weapon-quirks.test.js).
		const spas = rulesOf(["franchi-spas-12-12-gauge-shot-cal3"]);
		expect(roll(spas, "attack", withWeapon("franchi-spas-12-12-gauge-shot-cal3"), { ticked: all(spas), field: "error" }).total).toBe(0);
	});

	it("an MP5K fired from its briefcase takes a −2 gear penalty (p312)", () => {
		const rules = rulesOf(["h-k-mp5k-briefcase-9mm-p-cal2", "h-k-mp5k-9mm-p-cal2"]);
		expect(roll(rules, "attack", withWeapon("h-k-mp5k-briefcase-9mm-p-cal2")).total).toBe(-2);
		expect(roll(rules, "attack", withWeapon("h-k-mp5k-9mm-p-cal2")).total).toBe(0);
	});

	it("flamethrower fuel other than napalm: error +1 and half the increment, but not for the Hydroar (p315–316)", () => {
		// M119: the fuel is a choice on the weapon (`fuel`), whose own rules give field fuel's error and increment.
		const fuelled = (file, fuel) => {
			const doc = WEAPONS.get(`${file}.json`);
			return upgradedWeapon({ category: "flamethrower", qualityList: [], recoil: null, errorRange: 2, increment: 45, sizeCategory: "M", fuel },
				upgradeEffects([], { own: doc.system.rules }));
		};
		expect(fuelled("u-s-arsenal-m2a1-cal3", "field")).toMatchObject({ errorRange: 3, increment: 20 });
		expect(fuelled("u-s-arsenal-m2a1-cal3", "")).toMatchObject({ errorRange: 2, increment: 45 });
		expect(fuelled("hydroar-lc-t1-m1-cal3", "field"), "the Hydroar's error range stays").toMatchObject({ errorRange: 2, increment: 20 });
	});

	it("leave setting, disarming and building explosives to module/actions/explosives.js (p314–315)", () => {
		for (const id of ["charge-breaching-cal2", "plastic-explosive-1-4-lb-x2-cal2", "anfo-50-lbs-x2-cal2"]) {
			const rules = rulesOf([id]);
			expect(roll(rules, "attack", withWeapon(id), { ticked: all(rules) }).total, id).toBe(0);
			expect(ruleNotes(rules, "attack", withWeapon(id)), id).toEqual([]);
		}
		// Thermite keeps its burn, as its lasting fire (tests/rules/gear/m81-weapon-quirks.test.js).
		expect(WEAPONS.get("thermite-1-lb-x4-cal2.json").system.rules.map((rule) => rule.key)).toContain("lastingFire");
	});

	it("reminders show on the weapon's own attack cards (p306, p307, p317)", () => {
		const notes = (files, id) => ruleNotes(rulesOf(files), "attack", withWeapon(id)).map((note) => note.text);
		const launchers = ["rsa-rpg-7-cal4", "blacker-piat-cal3"];
		// The full action and −3 an increment are applied (module/rules/weapon-handling.js); backblast stays a reminder.
		expect(notes(launchers, "rsa-rpg-7-cal4")).toEqual([expect.stringMatching(/^Backblast/)]);
		// The PIAT has no backblast.
		expect(notes(launchers, "blacker-piat-cal3")).toEqual([]);
		expect(notes(launchers, "some-pistol")).toEqual([]);
		expect(notes(["grenade-fragmentation-x3-cal3"], "grenade-fragmentation-x3-cal3")).toEqual([]);
		expect(notes(["royal-ordnance-l-16a2-81mm-cal5"], "royal-ordnance-l-16a2-81mm-cal5")).toEqual([
			"Mortar: fires only under open sky or in a very large indoor space.", expect.stringMatching(/^Assembling/)
		]);
	});

	it("darts, shuriken, nets, bolas and caltrops carry their handling as effects (p306–307)", () => {
		const of = (id) => effects(rulesOf([id]), withWeapon(id), new Set());
		expect(of("dart-cal1")).toMatchObject({ flurry: 2, noStrengthDamage: true, sneakFlat: true });
		expect(of("shuriken-cal1")).toMatchObject({ flurry: 3, noStrengthDamage: true, sneakFlat: true });
		expect(of("net-x2-cal1").hitStatus).toEqual(["held"]);
		expect(of("bola-x3-cal1").hitTrip).toBe(true);
		expect(of("caltrops-1-set-x3-cal1").squareOnly).toBe(true);
		// Bound to the weapon: another weapon's attack doesn't get them.
		expect(effects(rulesOf(["dart-cal1"]), withWeapon("some-pistol"), new Set()).flurry).toBeUndefined();
	});

	it("give rules to the weapons whose text has them, and none to plain ones", () => {
		const has = (file) => Boolean(WEAPONS.get(`${file}.json`).system.rules?.length);
		for (const file of ["garrote-cal2", "talley-m72-law-x2-cal3", "royal-ordnance-l-16a2-81mm-cal5", "browning-m2hb-50-bmg-cal4", "net-x2-cal1"]) {
			expect(has(file), file).toBe(true);
		}
		for (const file of ["glock-17-9mm-p-cal2", "rsa-ak-47-7-62x39mm-russian-cal3", "sword-bastard-cal1"]) expect(has(file), file).toBe(false);
		for (const [file, doc] of WEAPONS) if (doc.system?.rules?.length) expect(doc.system.rulesVersion, file).toBeGreaterThanOrEqual(1);
	});
});

describe("every firearm's ammunition (M137, p260)", () => {
	it("parses to at least one capacity unless the table prints none", () => {
		const empty = [...WEAPONS.values()].filter((doc) => doc.system && attackKind(doc.system.category) === "firearm")
			.filter((doc) => !["", "—"].includes(String(doc.system.ammo ?? "").trim()) && !parseAmmo(doc.system.ammo).length)
			.map((doc) => `${doc.name}: ${doc.system.ammo}`);
		expect(empty).toEqual([]);
	});

	it("gives the Thompson M1928 the four capacities its note lists", () => {
		const thompson = [...WEAPONS.values()].find((doc) => doc.name === "Thompson M1928, .45 ACP");
		expect(parseAmmo(thompson.system.ammo)).toHaveLength(4);
	});
});