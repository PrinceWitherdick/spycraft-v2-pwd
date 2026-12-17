import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cardOutcome, changeCard, errorDiscount } from "../../module/rules/check-card.js";
import { COVER_UP_SKILLS, backsIntoDue } from "../../module/rules/class-abilities.js";
import { EXAMINE_CHECKS, RED_HERRING_DC, nearestSpoil } from "../../module/rules/red-herrings.js";
import { STASH_FINDERS, safeHousesHeld, stashesReached } from "../../module/rules/scenery-stash.js";
import { homeRegionOf, homelandWarning } from "../../module/rules/talk.js";
import { longCheckDays } from "../../module/rules/check-time.js";
import { challengeRefusal } from "../../module/rules/subplots.js";
import { familiarHoursNeeded } from "../../module/rules/drivers.js";
import { secretWeaponWarnings } from "../../module/rules/gear-feats.js";
import { TRADE_IN_HOURS, TRADE_IN_KEPT, tradeInChoices } from "../../module/rules/wheels.js";

describe("Red Herrings (p69)", () => {
	it("makes a spoiled square 15 harder to examine, by Forensics, Detect Search or Search", () => {
		expect(RED_HERRING_DC).toBe(15);
		expect(EXAMINE_CHECKS).toEqual(["analysis.forensics", "investigation.detectSearch", "search.perception"]);
	});

	it("takes the nearest spoiled square within 30 ft.", () => {
		expect(nearestSpoil([{ by: "a", distance: 25 }, { by: "b", distance: 10 }])).toEqual({ by: "b", distance: 10 });
		expect(nearestSpoil([{ by: "a", distance: 35 }])).toBeNull();
		expect(nearestSpoil([])).toBeNull();
	});
});

describe("Jinx (p192)", () => {
	const errored = {
		natural: 1, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
		boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0
	};

	it("activates an opponent's error for 1 die less, to no less than 0", () => {
		expect(changeCard(errored, { type: "error", dice: 0 })).toBeNull();
		expect(changeCard(errored, { type: "error", dice: 0, discount: 1 })).toMatchObject({ errorActivated: true, errorDice: 0 });
		expect(changeCard({ ...errored, errorCost: 2 }, { type: "error", dice: 1, discount: 1 })).toMatchObject({ errorActivated: true });
		expect(changeCard({ ...errored, errorCost: 2 }, { type: "error", dice: 0, discount: 1 })).toBeNull();
	});

	it("takes off no more than 1 die, whatever the change claims", () => {
		// The GC's side keeps no more than the activator's rules give (Jinx's errorDiscount of 1).
		expect(errorDiscount(2, [1])).toBe(1);
		expect(errorDiscount(1, [])).toBe(0);
		expect(errorDiscount("x", [1])).toBe(0);
		expect(changeCard({ ...errored, errorCost: 3 }, { type: "error", dice: 1, discount: errorDiscount(2, [1]) })).toBeNull();
		expect(changeCard({ ...errored, errorCost: 3 }, { type: "error", dice: 2, discount: errorDiscount(2, [1]) })).toMatchObject({ errorActivated: true });
	});
});
describe("Trade-In (p54)", () => {
	it("offers vehicles of no higher Caliber, ready in 1 hour, and gives an agent's own vehicle back at the mission's end", () => {
		const entries = [{ name: "Bike", caliber: 1 }, { name: "Sedan", caliber: 2 }, { name: "Jet", caliber: 4 }];
		expect(tradeInChoices(entries, 2).map((entry) => entry.name)).toEqual(["Bike", "Sedan"]);
		expect(TRADE_IN_HOURS).toBe(1);
		expect(TRADE_IN_KEPT).toEqual(["possession", "lifestyle"]);
	});
});
describe("Put Your Backs Into It! (p74)", () => {
	const lift = { natural: 8, bonus: 4, cap: 30, threat: 20, error: 1, dc: 15, take: 0, mode: "active", boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, skill: "athletics", check: "powerLifting" };

	it("lets a higher result stand in a teammate's place on Power Lifting and Forced March", () => {
		expect(backsIntoDue(lift)).toBe(true);
		expect(backsIntoDue({ ...lift, check: "climb" })).toBe(false);
		const backed = changeCard(lift, { type: "backsInto", result: 18, by: "Grunt" });
		expect(cardOutcome(backed).result).toBe(18);
		expect(cardOutcome(backed).success).toBe(true);
		expect(backsIntoDue(backed), "once").toBe(false);
	});

	it("refuses a result no higher than the teammate's", () => {
		expect(changeCard(lift, { type: "backsInto", result: 12 })).toBeNull();
	});
});
describe("scenery stashes (p163)", () => {
	it("are reached by a search within 30 ft., or a glance in line of sight", () => {
		const stashes = [{ name: "near", distance: 20, seen: false }, { name: "far", distance: 50, seen: true }];
		expect(stashesReached(STASH_FINDERS["search.perception"], stashes).map((entry) => entry.name)).toEqual(["near"]);
		expect(stashesReached(STASH_FINDERS["notice.awareness"], stashes).map((entry) => entry.name)).toEqual(["far"]);
	});
});

describe("Safe House (p211; F-169)", () => {
	it("counts the safe houses declared this mission, which last until it ends", () => {
		const entries = [{ mission: 2, scene: 1 }, { mission: 3, scene: 4 }, { mission: 3, scene: 6 }];
		expect(safeHousesHeld(entries, 3)).toBe(2);
		expect(safeHousesHeld(entries, 4)).toBe(0);
		expect(safeHousesHeld(undefined, 3)).toBe(0);
	});
});
describe("an agent's home region (p100, p125)", () => {
	it("is the region chosen, or else the first Cultures focus's", () => {
		expect(homeRegionOf("easternEurope", ["Western Europe"])).toBe("easternEurope");
		expect(homeRegionOf("", ["Western Europe"])).toBe("westernEurope");
		expect(homeRegionOf("", [])).toBe("");
	});

	it("warns when no Cultures focus is the homeland", () => {
		expect(homelandWarning("easternEurope", ["Western Europe"])?.key).toBe("spycraft.warnings.homeland");
		expect(homelandWarning("westernEurope", ["Western Europe"])).toBeNull();
		expect(homelandWarning("", ["Western Europe"])).toBeNull();
	});

	it("waits for Career Level 1, whose focuses hold the homeland's (p29, p100; F-010)", () => {
		expect(homelandWarning("oceania", [], 0)).toBeNull();
		expect(homelandWarning("oceania", [], 1)?.key).toBe("spycraft.warnings.homeland");
	});
});
describe("checks longer than 8 hours (p104)", () => {
	it("are done in 8-hour days", () => {
		expect(longCheckDays({ count: 8, unit: "hour" })).toBeNull();
		expect(longCheckDays({ count: 20, unit: "hour" })).toEqual({ days: 3 });
		expect(longCheckDays({ count: 2, unit: "day" })).toEqual({ days: 6 });
		expect(longCheckDays({ count: null, unit: "hour" })).toBeNull();
	});
});
describe("Secret Weapon (p80)", () => {
	it("warns when its gear feats pick different gear, or a weapon that isn't melee or hurled", () => {
		const feats = [{ name: "Signature Gear", pick: "Survival Knife" }, { name: "Trademark Gear", pick: "Survival Knife" }];
		expect(secretWeaponWarnings(feats, [{ name: "Survival Knife", kind: "melee" }])).toEqual([]);
		expect(secretWeaponWarnings([...feats, { name: "Trademark Gear", pick: "Pistol" }], [])[0].key).toBe("spycraft.warnings.secretWeaponSplit");
		expect(secretWeaponWarnings(feats, [{ name: "survival knife", kind: "firearm" }])[0].key).toBe("spycraft.warnings.secretWeaponKind");
	});
});

describe("Vehicle Familiarity's hours (p53)", () => {
	it("are twice the highest Caliber, halved from stage II, 1 from stage IV", () => {
		expect(familiarHoursNeeded({ caliber: 3, stage: 1 })).toBe(6);
		expect(familiarHoursNeeded({ caliber: 3, stage: 2 })).toBe(3);
		expect(familiarHoursNeeded({ caliber: 5, stage: 4 })).toBe(1);
	});
});

describe("Subplot pacing (p56, p59)", () => {
	const now = { mission: "2", scene: "5" };

	it("gives Amnesia and Liaison one Challenge a mission", () => {
		expect(challengeRefusal("amnesia", [], now)).toBeNull();
		expect(challengeRefusal("amnesia", [{ mission: "2", scene: "3", success: false }], now)).toBe("oncePerMission");
		expect(challengeRefusal("liaison", [{ mission: "1", scene: "1", success: true }], now)).toBeNull();
	});

	it("holds Mistaken Identity to the next scene after a failure, and the next mission after a success", () => {
		expect(challengeRefusal("mistakenIdentity", [{ mission: "2", scene: "5", success: false }], now)).toBe("nextScene");
		expect(challengeRefusal("mistakenIdentity", [{ mission: "2", scene: "4", success: false }], now)).toBeNull();
		expect(challengeRefusal("mistakenIdentity", [{ mission: "2", scene: "4", success: true }], now)).toBe("convinced");
		expect(challengeRefusal("debt", [{ mission: "2", scene: "5", success: false }], now)).toBeNull();
	});
});

describe("Safe House (p211)", () => {
	it("is declared at the start of a scene (F-169, rules as written)", () => {
		const feat = JSON.parse(readFileSync(new URL("../../packs/src/feats/safe-house.json", import.meta.url), "utf8"));
		const [rule] = feat.system.rules;
		expect(rule).toMatchObject({ safeHouse: true, sceneStart: true, uses: { per: "mission", max: "@featCount.tradecraft" } });
	});
});

describe("Cover-Up (p32)", () => {
	it("makes the Analysis, Investigation and Search checks about the event harder, and no others (F-260, rules as written)", () => {
		expect([...COVER_UP_SKILLS].sort()).toEqual(["analysis", "investigation", "search"]);
	});
});
