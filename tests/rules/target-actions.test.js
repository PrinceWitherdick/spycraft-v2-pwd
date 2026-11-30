import { describe, expect, it } from "vitest";
import { TARGET_ACTIONS, byReadiness, targetActions } from "../../module/rules/target-actions.js";

const unarmed = { id: "", kind: "unarmed", usable: true, ready: false, starred: false, plain: true, loaded: Infinity, maxFeet: null };
const weapon = (id, kind, more = {}) => ({ ...unarmed, id, kind, ...more });
const rifle = (more = {}) => weapon("rifle", "firearm", { ready: true, loaded: 30, maxFeet: 500, ...more });
const knife = (more = {}) => weapon("knife", "melee", { ready: true, ...more });

/** A target in the next square, armed and on their feet, against an unarmed attacker. */
const facts = (more = {}) => ({
	feet: 5, edge: 5, weapons: [unarmed], sizeOk: true, holds: "held", cqb: 30, intoMelee: false, coup: "closed", coupTrick: null, ...more
});
/** One action of what's shown, or undefined. */
const shown = (action, more) => targetActions(facts(more)).find((entry) => entry.action === action);
/** 10 ft. off, where unarmed and melee weapons don't reach. */
const far = { feet: 10, edge: 10 };
const reachless = { ...unarmed, usable: false };

describe("the weapon a special attack picks", () => {
	it("is one in hand, then bare hands, then one to draw, the starred first", () => {
		const list = [
			weapon("stowed", "firearm"), weapon("stowedStar", "firearm", { starred: true }), weapon("ready", "melee", { ready: true }), unarmed,
			weapon("readyStar", "melee", { ready: true, starred: true })
		];
		const before = [...list];
		expect(byReadiness(list).map(({ id }) => id)).toEqual(["readyStar", "ready", "", "stowedStar", "stowed"]);
		expect(list).toEqual(before);
	});

	it("keeps the listed order among equals", () => {
		const list = ["a", "b", "c"].map((id) => weapon(id, "melee", { ready: true }));
		expect(byReadiness(list).map(({ id }) => id)).toEqual(["a", "b", "c"]);
	});
});

describe("Grapple (p359)", () => {
	it("shows in unarmed reach, unarmed, whatever's in hand", () => {
		expect(shown("grapple", { weapons: [rifle(), unarmed] })).toEqual({ action: "grapple", weapon: "", trick: null, reason: null });
	});

	it("doesn't show out of reach or on one too big", () => {
		expect(shown("grapple", { weapons: [reachless] })).toBeUndefined();
		expect(shown("grapple", { sizeOk: false })).toBeUndefined();
	});
});

describe("Disarm (p358)", () => {
	it("shows in Reach unarmed or with a melee weapon", () => {
		expect(shown("disarm")).toEqual({ action: "disarm", weapon: "", trick: null, reason: null });
		expect(shown("disarm", { weapons: [knife(), unarmed] }).weapon).toBe("knife");
	});

	it("shows with a firearm in CQB Range and no farther", () => {
		const weapons = [rifle(), reachless];
		expect(shown("disarm", { weapons, feet: 30, edge: 30 }).weapon).toBe("rifle");
		expect(shown("disarm", { weapons, feet: 35, edge: 35 })).toBeUndefined();
		expect(shown("disarm", { weapons, feet: null, edge: null })).toBeUndefined();
	});

	it("draws a weapon only when nothing else reaches", () => {
		expect(shown("disarm", { weapons: [rifle({ ready: false }), unarmed] }).weapon).toBe("");
		expect(shown("disarm", { weapons: [rifle({ ready: false }), reachless], ...far }).weapon).toBe("rifle");
	});

	it("is never a hurled weapon's, nor a gadget's", () => {
		expect(shown("disarm", { weapons: [weapon("grenade", "hurled", { ready: true }), reachless], ...far })).toBeUndefined();
		expect(shown("disarm", { weapons: [rifle({ plain: false }), reachless], ...far })).toBeUndefined();
	});

	it("shows with its reason on one with nothing to disarm", () => {
		expect(shown("disarm", { holds: "unarmed" })).toMatchObject({ weapon: "", reason: "unarmed" });
		expect(shown("disarm", { holds: "fitted" }).reason).toBe("fitted");
	});
});

describe("Cover Fire (p358)", () => {
	const weapons = [rifle(), reachless];
	it("shows with a firearm and its shots", () => {
		expect(shown("coverFire", { weapons, ...far })).toEqual({ action: "coverFire", weapon: "rifle", trick: null, reason: null });
		expect(shown("coverFire", { weapons: [rifle({ loaded: 5 })], ...far })).toBeDefined();
		expect(shown("coverFire", { weapons: [rifle({ loaded: 4 })], ...far })).toBeUndefined();
		expect(shown("coverFire", { weapons: [knife(), unarmed] })).toBeUndefined();
	});

	it("reaches half the maximum range", () => {
		expect(shown("coverFire", { weapons, feet: 250, edge: 250 })).toBeDefined();
		expect(shown("coverFire", { weapons, feet: 255, edge: 255 })).toBeUndefined();
		expect(shown("coverFire", { weapons, feet: null, edge: null })).toBeUndefined();
		expect(shown("coverFire", { weapons: [rifle({ maxFeet: null })], feet: null, edge: null })).toBeDefined();
	});

	it("doesn't show on one engaged in melee", () => {
		expect(shown("coverFire", { weapons, intoMelee: true })).toBeUndefined();
	});

	it("passes over a firearm it can't be made with", () => {
		expect(shown("coverFire", { weapons: [rifle({ id: "pistol", loaded: 2 }), rifle({ ready: false })], ...far }).weapon).toBe("rifle");
		expect(shown("coverFire", { weapons: [rifle({ usable: false })], ...far })).toBeUndefined();
	});
});

describe("Coup de Grace (p358)", () => {
	it("shows on an adjacent target, with why it can't be made", () => {
		expect(shown("coupDeGrace")).toEqual({ action: "coupDeGrace", weapon: "", trick: null, reason: "notHelpless" });
		expect(shown("coupDeGrace", { coup: "helpless" }).reason).toBe("stillGuarded");
		expect(shown("coupDeGrace", { coup: "open" }).reason).toBeNull();
	});

	it("is made with what's in hand", () => {
		expect(shown("coupDeGrace", { coup: "open", weapons: [rifle({ ready: false }), knife(), unarmed] }).weapon).toBe("knife");
		expect(shown("coupDeGrace", { coup: "open", weapons: [reachless] }).weapon).toBe("");
	});

	it("is Curb Stomp's, unarmed, on one who's only sprawled (p187)", () => {
		expect(shown("coupDeGrace", { coup: "sprawled", coupTrick: "curbStomp", weapons: [knife(), unarmed] }))
			.toEqual({ action: "coupDeGrace", weapon: "", trick: "curbStomp", reason: null });
		expect(shown("coupDeGrace", { coup: "open", coupTrick: "curbStomp" }).trick).toBeNull();
	});

	it("doesn't show on one who isn't adjacent, edge to edge where the map says", () => {
		for (const edge of [0, 5]) expect(shown("coupDeGrace", { edge, feet: 10 }), `${edge} ft.`).toBeDefined();
		expect(shown("coupDeGrace", { edge: 10, feet: 10, coup: "open" })).toBeUndefined();
		expect(shown("coupDeGrace", { edge: null, feet: 5 })).toBeDefined();
		expect(shown("coupDeGrace", { edge: null, feet: 10 })).toBeUndefined();
		expect(shown("coupDeGrace", { edge: null, feet: null })).toBeUndefined();
	});
});

it("shows the special attacks in their order", () => {
	// Not engaged in melee though adjacent, as an ally is.
	expect(targetActions(facts({ weapons: [rifle(), unarmed] })).map(({ action }) => action)).toEqual([...TARGET_ACTIONS]);
});
