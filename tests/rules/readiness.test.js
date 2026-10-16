import { describe, expect, it } from "vitest";
import { canDraw, handlingActions, handlingTime, handsFree, heldOneHanded } from "../../module/rules/readiness.js";
import { disarmInRange, disarmModifiers, disarmOutcome, disarmSize } from "../../module/rules/disarm.js";

const pistol = { id: "a", hands: 1 };
const knife = { id: "b", hands: 1 };
const rifle = { id: "c", hands: 2 };

describe("weapons in hand (p349, p358)", () => {
	it("hold two weapons, a 2-handed one in one hand only from Medium up", () => {
		expect(handsFree([pistol])).toBe(1);
		expect(canDraw(knife, [pistol])).toBe(true);
		expect(canDraw(knife, [pistol, knife])).toBe(false);
		expect(canDraw(pistol, [rifle])).toBe(true);
		expect(canDraw(pistol, [rifle], "S")).toBe(false);
		expect(heldOneHanded(rifle, [rifle, pistol])).toBe(true);
		expect(heldOneHanded(rifle, [rifle])).toBe(false);
	});

	it("handle one 2-handed weapon or two 1-handed ones an action", () => {
		expect(handlingActions([pistol, knife])).toBe(1);
		expect(handlingActions([rifle])).toBe(1);
		expect(handlingActions([rifle, pistol])).toBe(2);
		expect(handlingActions([])).toBe(0);
	});

	it("go free once a round alongside a movement action (Incidental, p354)", () => {
		expect(handlingTime({ moving: true, incidentalUsed: false })).toBe("free");
		expect(handlingTime({ moving: true, incidentalUsed: true })).toBe("half");
		expect(handlingTime({ moving: false, incidentalUsed: false })).toBe("half");
	});
});

describe("Disarm (p358)", () => {
	it("count an unarmed character's weapon 2 Sizes smaller", () => {
		expect(disarmSize(null, "M")).toBe("T");
		expect(disarmSize({ sizeCategory: "L" }, "M")).toBe("L");
	});

	it("give +4 for two hands and +4 per Size the weapon is bigger, except with a ranged weapon", () => {
		const sword = { sizeCategory: "M" };
		const dagger = { sizeCategory: "T" };
		expect(disarmModifiers({
			actor: { weapon: sword, size: "M", twoHands: true, ranged: false },
			opponent: { weapon: dagger, size: "M", twoHands: false }
		})).toEqual({ actor: [{ label: "twoHands", value: 4 }, { label: "size", value: 8 }], opponent: [] });
		expect(disarmModifiers({
			actor: { weapon: null, size: "M", twoHands: false, ranged: false },
			opponent: { weapon: sword, size: "M", twoHands: false }
		})).toEqual({ actor: [], opponent: [{ label: "size", value: 8 }] });
		expect(disarmModifiers({
			actor: { weapon: dagger, size: "M", twoHands: false, ranged: true },
			opponent: { weapon: sword, size: "M", twoHands: true }
		})).toEqual({ actor: [], opponent: [{ label: "twoHands", value: 4 }] });
	});

	it("reach a melee opponent in Reach, a ranged one in CQB Range", () => {
		expect(disarmInRange({ feet: 5, ranged: false, reach: 5, cqb: 30 })).toBe(true);
		expect(disarmInRange({ feet: 10, ranged: false, reach: 5, cqb: 30 })).toBe(false);
		expect(disarmInRange({ feet: 25, ranged: true, reach: 5, cqb: 30 })).toBe(true);
		expect(disarmInRange({ feet: null, ranged: true, reach: 5, cqb: 30 })).toBeNull();
	});

	it("drop the weapon on a win, send it further on a threat, hand it over on a critical", () => {
		expect(disarmOutcome({ actorWon: true })).toMatchObject({ drop: true, landing: "adjacent", take: false, flatFooted: false });
		expect(disarmOutcome({ actorWon: true, winner: { threat: true } }).landing).toBe("choose");
		expect(disarmOutcome({ actorWon: true, loser: { error: true } }).landing).toBe("choose");
		expect(disarmOutcome({ actorWon: true, loser: { criticalFailure: true } })).toMatchObject({ take: true, landing: "choose" });
	});

	it("leave a loser flat-footed, open to a free Disarm on a threat and a final attack on a critical", () => {
		expect(disarmOutcome({ actorWon: false })).toMatchObject({ drop: false, flatFooted: true, counter: false, finalAttack: false });
		expect(disarmOutcome({ actorWon: false, winner: { threat: true } })).toMatchObject({ counter: true, finalAttack: false });
		expect(disarmOutcome({ actorWon: false, winner: { critical: true } })).toMatchObject({ counter: true, finalAttack: true });
	});
});

describe("improvised weapons (Table 5.12, p349)", () => {
	it("offer the result's line and every line below it", async () => {
		const { improvisedChoices, IMPROVISED_WEAPONS } = await import("../../module/rules/combat.js");
		expect(improvisedChoices(0)).toEqual([]);
		expect(improvisedChoices(4)).toEqual(["Club, light", "Knife, switchblade"]);
		expect(improvisedChoices(12)).toEqual(["Club, heavy", "Knife, survival (dagger)", "Hammer, tool", "Hook", "Club, light", "Knife, switchblade"]);
		expect(improvisedChoices(30)).toHaveLength(10);
		expect(IMPROVISED_WEAPONS.map((line) => line.min)).toEqual([1, 5, 9, 13, 17]);
	});
});

describe("improvised weapons in the pack", () => {
	it("name real weapons", async () => {
		const fs = await import("node:fs");
		const { IMPROVISED_WEAPONS } = await import("../../module/rules/combat.js");
		const names = new Set(fs.readdirSync("packs/src/weapons").filter((file) => file.endsWith(".json"))
			.map((file) => JSON.parse(fs.readFileSync(`packs/src/weapons/${file}`, "utf8")).name));
		for (const name of IMPROVISED_WEAPONS.flatMap((line) => line.weapons)) expect(names.has(name), name).toBe(true);
	});
});
