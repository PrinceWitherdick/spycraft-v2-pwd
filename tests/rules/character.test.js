import { describe, expect, it } from "vitest";
import { ATTRIBUTES, SAVES } from "../../module/config.js";
import {
	BASE_DEFENSE,
	combatProfile,
	defenseParts,
	initiativeParts,
	saveParts,
	skillBonuses,
	temporaryAttributes
} from "../../module/rules/character.js";
import { attackDefense } from "../../module/rules/combat.js";
import { conditionModifiers } from "../../module/rules/conditions.js";

/** No conditions at all, with some fields changed. */
const mods = (extra = {}) => ({ ...conditionModifiers([]), ...extra });

describe("temporary attribute changes (p19, p334, p342–344)", () => {
	it("is 0 for every attribute with nothing wrong", () => {
		expect(temporaryAttributes(mods())).toEqual(Object.fromEntries(ATTRIBUTES.map((key) => [key, 0])));
		expect(temporaryAttributes(null)).toEqual(Object.fromEntries(ATTRIBUTES.map((key) => [key, 0])));
	});

	it("adds condition changes and takes off temporary damage, but not permanent damage", () => {
		const changes = temporaryAttributes(mods({ attributes: { str: -2, dex: 1 } }), [], { str: { temporary: 3, permanent: 4 }, wis: { temporary: 1 } });
		expect(changes).toMatchObject({ str: -5, dex: 1, con: 0, wis: -1 });
	});

	it("ignores negative or fractional damage", () => {
		expect(temporaryAttributes(mods(), [], { con: { temporary: -3 }, int: { temporary: 2.7 } })).toMatchObject({ con: 0, int: -2 });
	});

	it("takes 2 off the attribute a healing critical injury names, from those Table 5.5 allows", () => {
		const changes = temporaryAttributes(mods(), [
			{ key: "internalRupture", attribute: "con" },
			{ key: "brainDamage", attribute: "wis" }
		]);
		expect(changes).toMatchObject({ con: -2, wis: -2, str: 0, int: 0 });
	});

	it("stacks two injuries on the same attribute", () => {
		const changes = temporaryAttributes(mods(), [{ key: "internalRupture", attribute: "str" }, { key: "internalRupture", attribute: "str" }]);
		expect(changes.str).toBe(-4);
	});

	it("ignores an injury on an attribute it can't reach, or one with no attribute effect", () => {
		const changes = temporaryAttributes(mods(), [
			{ key: "internalRupture", attribute: "cha" },
			{ key: "brainDamage", attribute: "str" },
			{ key: "brokenLimb", attribute: "dex" },
			{ key: "nothing", attribute: "dex" }
		]);
		expect(Object.values(changes).every((value) => value === 0)).toBe(true);
	});
});

describe("Defense (p62, p331, p344)", () => {
	it("starts at 10", () => {
		expect(BASE_DEFENSE).toBe(10);
		expect(defenseParts({ classBonus: 0, dexMod: 0, conditions: mods() }).total).toBe(10);
	});

	it("adds class, Dex, origin, armor, Size and a dodge bonus, keeping each part", () => {
		const parts = defenseParts({ classBonus: 3, dexMod: 2, origin: 1, armor: 4, size: -1, conditions: mods({ dodge: 2 }) });
		expect(parts).toEqual({ base: 10, class: 3, mod: 2, origin: 1, armor: 4, size: -1, dodge: 2, conditions: 2, total: 21 });
	});

	it("takes a custom base", () => {
		expect(defenseParts({ classBonus: 1, dexMod: 0, base: 12, conditions: mods() })).toMatchObject({ base: 12, total: 13 });
	});

	it("loses a positive Dex bonus and every dodge bonus while vulnerable", () => {
		const parts = defenseParts({ classBonus: 3, dexMod: 2, conditions: mods({ vulnerable: true, dodge: 4 }) });
		expect(parts).toMatchObject({ mod: 2, dodge: 0, conditions: -2, total: 13 });
	});

	it("keeps a Dex penalty while vulnerable", () => {
		const parts = defenseParts({ classBonus: 3, dexMod: -1, conditions: mods({ vulnerable: true }) });
		expect(parts).toMatchObject({ conditions: 0, total: 12 });
	});

	it("keeps the Dex bonus for Uncanny Dodge (p86), still losing dodge bonuses", () => {
		const parts = defenseParts({ classBonus: 3, dexMod: 2, keepDex: true, conditions: mods({ vulnerable: true, dodge: 2 }) });
		expect(parts).toMatchObject({ dodge: 0, conditions: 0, total: 15 });
	});

	it("keeps an action die's Defense boost while vulnerable (p64)", () => {
		expect(defenseParts({ classBonus: 0, dexMod: 0, conditions: mods({ vulnerable: true, defense: 2 }) })).toMatchObject({ conditions: 2, total: 12 });
	});

	it("reads missing conditions as none", () => {
		expect(defenseParts({ classBonus: 2, dexMod: 1 }).total).toBe(13);
	});

	describe("a feat's dodge bonus (M137: p174, p180, p196)", () => {
		it("joins the stances' dodge", () => {
			const parts = defenseParts({ classBonus: 2, dexMod: 1, dodge: 2, conditions: mods({ dodge: 1 }) });
			expect(parts).toMatchObject({ dodge: 3, origin: 0, total: 16 });
		});

		it("is lost while vulnerable", () => {
			const parts = defenseParts({ classBonus: 2, dexMod: 0, dodge: 2, conditions: mods({ vulnerable: true }) });
			expect(parts).toMatchObject({ dodge: 0, total: 12 });
		});

		it("is ignored by lasers and halved by flechette, as the stances' is", () => {
			const parts = defenseParts({ classBonus: 2, dexMod: 0, dodge: 3, conditions: mods() });
			expect(attackDefense(parts, { ignoreDodge: true })).toBe(12);
			expect(attackDefense(parts, { halveDodgeSize: true })).toBe(13);
			expect(attackDefense(parts, { doubleDodge: true })).toBe(18);
		});
	});
});

describe("saves (p349, p225)", () => {
	const mod = (attribute) => ({ con: 2, dex: -1, wis: 0 })[attribute] ?? 0;
	const insight = (target) => (target === "will" ? 1 : 0);

	it("works out all three from their key attributes", () => {
		const saves = saveParts({ base: { fortitude: 2, reflex: 1, will: 0 }, mod, insight, conditions: mods() });
		expect(Object.keys(saves)).toEqual(Object.keys(SAVES));
		expect(saves.fortitude).toEqual({ base: 2, mod: 2, insight: 0, armor: 0, conditions: 0, total: 4 });
		expect(saves.reflex).toEqual({ base: 1, mod: -1, insight: 0, armor: 0, conditions: 0, total: 0 });
		expect(saves.will).toEqual({ base: 0, mod: 0, insight: 1, armor: 0, conditions: 0, total: 1 });
	});

	it("adds armor and both the all-saves and one-save condition changes", () => {
		const saves = saveParts({
			base: { reflex: 3 }, mod: () => 0, insight: () => 0, armor: { reflex: -2 },
			conditions: mods({ save: -1, saves: { reflex: -2 } })
		});
		expect(saves.reflex).toMatchObject({ base: 3, armor: -2, conditions: -3, total: -2 });
		expect(saves.fortitude).toMatchObject({ base: 0, conditions: -1, total: -1 });
	});
});

describe("Initiative (p325)", () => {
	it("adds base, Dex, insight and conditions", () => {
		expect(initiativeParts({ base: 3, dexMod: 2, insight: 1, conditions: mods({ initiative: -4 }) }))
			.toEqual({ base: 3, mod: 2, insight: 1, conditions: -4, total: 2 });
		expect(initiativeParts({ base: 0, dexMod: 0, insight: 0, conditions: mods() }).total).toBe(0);
	});
});

describe("skill bonuses (p94)", () => {
	const mod = (attribute) => ({ int: 3, wis: 1 })[attribute] ?? 0;

	it("gives a total for each key attribute", () => {
		expect(skillBonuses({ attributes: ["int", "wis"], flat: 5, mod, conditions: mods() }))
			.toEqual([{ attribute: "int", total: 8 }, { attribute: "wis", total: 6 }]);
	});

	it("adds the all-skills change and the one for that attribute's checks", () => {
		const bonuses = skillBonuses({ attributes: ["int", "wis"], flat: 5, mod, conditions: mods({ skill: -2, skillAttributes: { wis: -1 } }) });
		expect(bonuses).toEqual([{ attribute: "int", total: 6 }, { attribute: "wis", total: 3 }]);
	});

	it("gives nothing for a skill without key attributes", () => {
		expect(skillBonuses({ attributes: [], flat: 5, mod, conditions: mods() })).toEqual([]);
	});
});

describe("combat profiles", () => {
	it("defaults everything to none", () => {
		expect(combatProfile()).toEqual({
			baseAttack: 0, sizeModifier: 0, dr: { melee: 0, ranged: 0 }, naturalDr: 0, resistances: {}, armorType: "", helmet: false,
			calledShotDr: { melee: 0, ranged: 0 }
		});
	});

	it("keeps what's given", () => {
		const profile = combatProfile({ baseAttack: 5, sizeModifier: -1, armorType: "M", helmet: true, resistances: { fire: "all" } });
		expect(profile).toMatchObject({ baseAttack: 5, sizeModifier: -1, armorType: "M", helmet: true, resistances: { fire: "all" }, naturalDr: 0 });
		expect(profile.dr).toEqual({ melee: 0, ranged: 0 });
	});
});

describe("Defense without the Dex bonus for want of ranks (p108, p115, p120)", () => {
	it("loses a positive Dex bonus but keeps dodge bonuses", () => {
		const conditions = { vulnerable: false, dodge: 2, defense: 0 };
		const steady = defenseParts({ classBonus: 2, dexMod: 3, conditions });
		const climbing = defenseParts({ classBonus: 2, dexMod: 3, conditions, loseDex: true });
		expect(steady.total - climbing.total).toBe(3);
		expect(defenseParts({ classBonus: 2, dexMod: -1, conditions, loseDex: true }).total).toBe(defenseParts({ classBonus: 2, dexMod: -1, conditions }).total);
	});
});
