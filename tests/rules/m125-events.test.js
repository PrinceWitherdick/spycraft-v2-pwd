import { describe, expect, it } from "vitest";
import { CAST_SAMPLES, eventCast, rivalApproach } from "../../module/rules/events.js";
import { crucialCheck, emptyMission, normalizeMission, reserveEntry, rewardWithheld, scriptedDramatic, standing, standingReward } from "../../module/rules/mission.js";
import { campaignEffects, netWorthMoney } from "../../module/rules/campaign-qualities.js";
import { blastTrigger, exposureReaches, loggedRecently, prizeGained, thiefPrize, thiefTrigger } from "../../module/rules/events.js";
import { startingNetWorth } from "../../module/rules/wealth.js";
import { shiftedEquipment } from "../../module/rules/npc.js";
import { ammoState, npcStockpiles } from "../../module/rules/ammo.js";

describe("the NPCs an event brings (p401–406)", () => {
	it("brings a Surprise Combat's soldiers-for-hire, each with 1d4 hired guns, a Tier higher a raising die", () => {
		expect(eventCast("surpriseCombat", { dice: 2 })).toEqual([
			{ role: "leader", npc: null, special: true, tier: 2, count: 2, note: "armedLike" },
			{ role: "squad", npc: CAST_SAMPLES.hiredGun, tier: 1, count: "1d4", each: true }
		]);
		const raised = eventCast("surpriseCombat", { dice: 1, raise: 2 });
		expect(raised.map((group) => group.tier)).toEqual([4, 3]);
	});

	it("sets unarmed agents against a martial arts master and mooks, or a street brawler and street fighters", () => {
		expect(eventCast("surpriseCombat", { dice: 1 }, { armed: false }).map((group) => group.npc)).toEqual([CAST_SAMPLES.martialArtsMaster, CAST_SAMPLES.martialArtsMook]);
		expect(eventCast("surpriseCombat", { dice: 1 }, { armed: false, style: "brawler" }).map((group) => group.npc)).toEqual([CAST_SAMPLES.streetBrawler, CAST_SAMPLES.streetFighter]);
	});

	it("brings a Surprise Chase's hunters, with passengers held to the seats when the team drives", () => {
		expect(eventCast("surpriseChase", { dice: 3 })).toEqual([{ role: "hunter", npc: CAST_SAMPLES.hunter, tier: 2, count: 3, note: "" }]);
		const driving = eventCast("surpriseChase", { dice: 1 }, { driving: true, seats: 2 });
		expect(driving[1]).toEqual({ role: "passengers", npc: CAST_SAMPLES.hiredGun, tier: 1, count: "1d4", each: true, cap: 2, note: "caliberBelow" });
	});

	it("brings the rest at the Tiers the events give", () => {
		expect(eventCast("markedForDeath", { dice: 3 })).toEqual([{ role: "assassin", npc: CAST_SAMPLES.assassin, tier: 3, count: 1 }]);
		expect(eventCast("thief", { tier: 4 })[0].tier, "Tier V at most").toBe(5);
		expect(eventCast("responsibility", { hunters: 2 }).map((group) => [group.tier, group.count])).toEqual([[2, 1], [3, 2]]);
		expect(eventCast("endangeredBystanders", { dice: 1, lower: 2, count: 7 })).toEqual([{ role: "bystander", npc: CAST_SAMPLES.bystander, tier: 2, count: 7 }]);
		expect(eventCast("rivalApproach", { dice: 2 })[0]).toMatchObject({ npc: null, special: true, tier: 2 });
		expect(eventCast("underReview", {})).toEqual([{ role: "observer", npc: CAST_SAMPLES.observer, tier: 3, count: 1 }]);
		expect(eventCast("hazard", { dice: 2 })).toEqual([]);
	});
});

describe("Rival Approach's offer (p404–405)", () => {
	it("offers a contact of the dice's grade, or 1 Reputation or $50,000 a die", () => {
		expect(rivalApproach(1)).toEqual({ tier: 1, contact: "acquaintance", reputation: 1, netWorth: 50000 });
		expect(rivalApproach(4)).toEqual({ tier: 4, contact: "partner", reputation: 4, netWorth: 200000 });
	});
});

describe("the Mission Design worksheet's fields (p428–432)", () => {
	it("starts a new ledger empty, and fills them into one saved before them", () => {
		const fresh = emptyMission();
		expect([fresh.plot, fresh.motivation, fresh.sceneList, fresh.reserveEvents]).toEqual(["", "", [], []]);
		const old = normalizeMission({ name: "Old", objectives: [] });
		expect(old.sceneList).toEqual([]);
		expect(old.plot).toBe("");
	});

	it("keeps each scene and reserve event's fields, with a reserve event's timing held to the book's three", () => {
		const ledger = normalizeMission({ sceneList: [{ id: "a", name: "Dock", dramatic: true }], reserveEvents: [{ id: "b", event: "wanted", when: "soon" }] });
		expect(ledger.sceneList).toEqual([{ id: "a", name: "Dock", dramatic: true, notes: "" }]);
		expect(ledger.reserveEvents[0].when).toBe("needed");
		expect(reserveEntry({ when: "trigger" }).when).toBe("trigger");
	});

	it("starts a scene scripted dramatic in the scene list, by the mission's scene number", () => {
		const ledger = { sceneList: [{ dramatic: false }, { dramatic: true }] };
		expect(scriptedDramatic(ledger, 2)).toBe(true);
		expect(scriptedDramatic(ledger, 1)).toBe(false);
		expect(scriptedDramatic(ledger, 3)).toBe(false);
		expect(scriptedDramatic(ledger, null)).toBe(false);
	});
});

describe("Table 7.6's crucial skill check (p433)", () => {
	it("gives each grade's check and Complex Task DCs plus the Threat Level", () => {
		expect(crucialCheck(1, 3)).toEqual({ grade: 1, check: 13, task: null, opposed: "half", conflict: null });
		expect(crucialCheck(3, 2)).toEqual({ grade: 3, check: 22, task: { min: 2, max: 4, dc: 12 }, opposed: "over", conflict: null });
		expect(crucialCheck(4, 0).conflict).toEqual({ min: 2, max: 6, opposed: "upTo" });
		expect(crucialCheck(5, 4)).toEqual({ grade: 5, check: null, task: { min: 8, max: 10, dc: 24 }, opposed: null, conflict: { min: 7, max: 10, opposed: "over" } });
	});
});
describe("the Net Worth scale (p442)", () => {
	it("divides every Net Worth amount by the scale, on top of Historical money", () => {
		expect(netWorthMoney(1, 100)).toBe(0.01);
		expect(netWorthMoney(2, 1000)).toBe(0.002);
		expect(netWorthMoney(1, 7)).toBe(1);
		expect(campaignEffects([], { netWorthScale: 100 }).money).toBe(0.01);
		expect(campaignEffects([]).money).toBe(1);
	});

	it("scales the rewards, the liquidation line, the triggers and the starting $100,000 alike", () => {
		const money = netWorthMoney(1, 100);
		expect(standingReward({ allegiance: "freelance", caliber: 1, money }).base).toBe(standingReward({ allegiance: "freelance", caliber: 1 }).base / 100);
		expect(standing(-5000, "netWorth", money)).toBe("burned");
		expect(standing(-10001, "netWorth", money)).toBe("targeted");
		expect(exposureReaches({ reputation: 0, netWorth: 1000 }, { reputation: 2, netWorth: 100000 }, money)).toBe(true);
		expect(exposureReaches({ reputation: 0, netWorth: 999 }, { reputation: 2, netWorth: 100000 }, money)).toBe(false);
		expect([startingNetWorth(), startingNetWorth(100), startingNetWorth(1000)]).toEqual([100000, 1000, 100]);
	});
});

describe("big budget and shoe string on NPC gear (p408, p410)", () => {
	it("moves each item a Caliber up, with one past V bringing another Caliber I item", () => {
		expect(shiftedEquipment([1, 0, 0, 0, 2], 1)).toEqual([2, 1, 0, 0, 2]);
	});

	it("moves each a Caliber down, losing one pushed below I", () => {
		expect(shiftedEquipment([1, 2, 0, 0, 1], -1)).toEqual([2, 0, 0, 1, 0]);
		expect(shiftedEquipment([3, 1, 0, 0, 0], 0)).toEqual([3, 1, 0, 0, 0]);
	});
});

describe("NPC ammunition (p447)", () => {
	it("carries 1 stockpile per weapon for a standard NPC and 3 for a special one, plus those bought", () => {
		expect(npcStockpiles({})).toBe(1);
		expect(npcStockpiles({ special: true })).toBe(3);
		expect(npcStockpiles({ special: false, extra: 2 })).toBe(3);
	});

	it("fills a weapon with that many stockpiles' reloads", () => {
		const option = { code: "30M", type: "magazine", shots: 30, reloads: 2 };
		expect(ammoState(option, { stockpiles: 3 }).reloads).toBe(6);
		expect(ammoState(option).reloads).toBe(2);
		expect(ammoState(option, { reloads: 1, stockpiles: 3 }).reloads).toBe(1);
	});
});

describe("a failed critical objective (p441)", () => {
	it("withholds the Caliber's base reward only", () => {
		const paid = standingReward({ allegiance: "faction", caliber: 3, threatShift: 1, accomplishment: "none" });
		const held = standingReward({ allegiance: "faction", caliber: 3, threatShift: 1, accomplishment: "none", withheld: true });
		expect(held.base).toBe(0);
		expect(held.shift).toBe(paid.shift);
		expect(held.total).toBe(paid.total - paid.base);
		expect(held.withheld).toBe(true);
	});

	it("is withheld only when an objective marked critical failed", () => {
		expect(rewardWithheld([{ critical: true, failed: true }])).toBe(true);
		expect(rewardWithheld([{ critical: false, failed: true }, { critical: true, failed: false }])).toBe(false);
		expect(rewardWithheld()).toBe(false);
	});
});
describe("events logged recently (p405–406)", () => {
	it("compares stored scene epochs as numbers, across a digit boundary", () => {
		expect(loggedRecently([{ scene: "9", mission: "3" }], { scene: "10", mission: "3" })).toBe(true);
		expect(loggedRecently([{ scene: "99", mission: "3" }], { scene: "100", mission: "3" })).toBe(true);
		expect(loggedRecently([{ scene: "2", mission: "3" }], { scene: "10", mission: "3" })).toBe(false);
	});

	it("counts nothing from a later scene or another mission", () => {
		expect(loggedRecently([{ scene: "11", mission: "3" }], { scene: "10", mission: "3" })).toBe(false);
		expect(loggedRecently([{ scene: "10", mission: "2" }], { scene: "10", mission: "3" })).toBe(false);
		expect(loggedRecently([{ scene: "9", mission: "3" }], { scene: "10", mission: "3" }, 0)).toBe(false);
	});
});

describe("Undesired Attention's blast (M137, p406)", () => {
	const now = { scene: "10", mission: "3" };

	it("counts a blast of 20 or more from any earlier scene of this mission", () => {
		expect(blastTrigger([{ scene: "8", mission: "3", damage: 22 }], now)).toBe(true);
		expect(blastTrigger([{ scene: "10", mission: "3", damage: 20 }], now)).toBe(true);
	});

	it("doesn't count last mission's blast, or a smaller one", () => {
		expect(blastTrigger([{ scene: "10", mission: "2", damage: 40 }], now)).toBe(false);
		expect(blastTrigger([{ scene: "10", mission: "3", damage: 19 }], now)).toBe(false);
		expect(blastTrigger(undefined, now)).toBe(false);
	});
});

describe("the Thief's trigger (M137, p405)", () => {
	const now = { scene: "10", mission: "3" };

	it("reads a prize as Caliber III or higher, or over $50,000", () => {
		expect(thiefPrize({ caliber: 3, price: 0 })).toBe(true);
		expect(thiefPrize({ caliber: 1, price: 50001 })).toBe(true);
		expect(thiefPrize({ caliber: 2, price: 50000 })).toBe(false);
	});

	it("logs a prize gained outside the Intel Phase, but never the mission bundle's gear", () => {
		expect(prizeGained({ caliber: 3, price: 0, source: "request" }, false)).toBe(true);
		expect(prizeGained({ caliber: 3, price: 0, source: "request" }, true)).toBe(false);
		expect(prizeGained({ caliber: 3, price: 0, source: "bundle" }, false)).toBe(false);
		expect(prizeGained({ caliber: 1, price: 0, source: "" }, false)).toBe(false);
	});

	it("counts a prize gained this mission or last", () => {
		expect(thiefTrigger([{ name: "Rifle", caliber: 3, price: 0, mission: "2" }], now)?.name).toBe("Rifle");
		expect(thiefTrigger([{ name: "Car", caliber: 1, price: 60000, mission: "3" }], now)?.name).toBe("Car");
	});

	it("doesn't count one from two missions back, or nothing logged", () => {
		expect(thiefTrigger([{ name: "Rifle", caliber: 4, price: 0, mission: "1" }], now)).toBeNull();
		expect(thiefTrigger(undefined, now)).toBeNull();
	});
});