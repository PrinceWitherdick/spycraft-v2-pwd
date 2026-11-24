/**
 * M147: the Switcheroo (Transporter, p85), Crowd Control (Counter-Terrorist, p71) and Doppelganger (Faceman, p37), which
 * M126 had left to the GC as counters.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	CROWD_PER_CHARISMA, DOPPELGANGER_FLAG, SWITCHEROO, crowdFollowed, crowdLimit, crowdOrdersNow, crowdRivals, crowdTargets, doppelgangerBar,
	doppelgangerCapped, doppelgangerData, doppelgangerDropped, switcherooWait, withCrowdOrders
} from "../../module/rules/class-extras.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const CLASSES = fileURLToPath(new URL("../../packs/src/classes/", import.meta.url));
const ability = (file, name) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8")).system.abilities.find((entry) => entry.name === name);

describe("M147 the packs", () => {
	it("gives each ability's action its part, and each rule passes ruleProblems", () => {
		const cases = [["transporter", "The Switcheroo", "switcheroo"], ["counter-terrorist", "Crowd Control", "crowd"], ["faceman", "Doppelganger", "doppelganger"]];
		for (const [file, name, field] of cases) {
			const [rule] = ability(file, name).rules;
			expect(rule[field], name).toBeTruthy();
			expect(ruleProblems(rule, { options: [] }), name).toEqual([]);
		}
	});

	it("keeps the uses the pages give: the Switcheroo once a session, Crowd Control the starting dice, Doppelganger once a mission", () => {
		expect(ability("transporter", "The Switcheroo").rules[0].uses).toEqual({ per: "session", max: 1 });
		expect(ability("counter-terrorist", "Crowd Control").rules[0]).toMatchObject({ time: "full", uses: { per: "session", max: "@startingDice" } });
		expect(ability("faceman", "Doppelganger").rules[0].uses.per).toBe("mission");
	});
});

describe("The Switcheroo (p85)", () => {
	it("spots the decoy with Analysis (Wis) DC 15, and fetches the cargo in an hour", () => {
		expect(SWITCHEROO).toMatchObject({ skill: "analysis", attribute: "wis", dc: 15, fetch: 3600 });
	});

	it("refuses the spotting check for the first minute", () => {
		expect(switcherooWait(1000, 1000)).toBe(60);
		expect(switcherooWait(1000, 1030)).toBe(30);
		expect(switcherooWait(1000, 1059.5)).toBe(1);
		expect(switcherooWait(1000, 1060)).toBe(0);
		expect(switcherooWait(1000, 5000)).toBe(0);
	});
});

describe("Crowd Control (p71)", () => {
	const npc = (crowd = 1, more = {}) => ({ npc: true, special: false, fighting: false, crowd, ...more });

	it("commands 10 × the Charisma score", () => {
		expect(CROWD_PER_CHARISMA).toBe(10);
		expect(crowdLimit(14)).toBe(140);
		expect(crowdLimit(-3)).toBe(0);
	});

	it("takes standard NPCs who aren't fighting, a crowd counting its people", () => {
		expect(crowdTargets([npc(100), npc(40)], 14)).toEqual({ count: 140, limit: 140, problem: "" });
		expect(crowdTargets([npc(100), npc(41)], 14).problem).toBe("many");
		expect(crowdTargets([], 14).problem).toBe("none");
		expect(crowdTargets([npc(), { ...npc(), npc: false }], 14).problem).toBe("npcsOnly");
		expect(crowdTargets([npc(), npc(1, { special: true })], 14).problem).toBe("special");
		expect(crowdTargets([npc(), npc(1, { fighting: true })], 14).problem).toBe("fighting");
	});

	it("is followed the next round of a fight, or outside one in the scene", () => {
		expect(crowdFollowed({ combat: "c1", round: 3, scene: 4 })).toEqual({ combat: "c1", round: 4, scene: "4" });
		expect(crowdFollowed({ scene: 4 })).toEqual({ combat: null, round: null, scene: "4" });
	});

	it("keeps orders until their round is past, or their scene", () => {
		const kept = [
			{ by: "a", combat: "c1", round: 4, scene: "4" },
			{ by: "b", combat: "c1", round: 2, scene: "4" },
			{ by: "c", combat: null, round: null, scene: "4" },
			{ by: "d", combat: "c1", round: 4, scene: "4", cancelled: true }
		];
		expect(crowdOrdersNow(kept, { combat: "c1", round: 3, scene: "4" }).map((entry) => entry.by)).toEqual(["a"]);
		expect(crowdOrdersNow(kept, { combat: "c1", round: 5, scene: "4" })).toEqual([]);
		expect(crowdOrdersNow(kept, { scene: "4" }).map((entry) => entry.by)).toEqual(["c"]);
		expect(crowdOrdersNow(kept, { scene: "5" })).toEqual([]);
		expect(crowdRivals(kept, "a", { combat: "c1", round: 4, scene: "4" })).toEqual([]);
		expect(crowdRivals(kept, "x", { combat: "c1", round: 4, scene: "4" }).map((entry) => entry.by)).toEqual(["a"]);
	});

	it("cancels every set when orders conflict, and keeps both when they don't", () => {
		const first = { by: "a", combat: "c1", round: 4, scene: "4", order: "Go left" };
		const second = { by: "b", combat: "c1", round: 4, scene: "4", order: "Go right" };
		const clash = withCrowdOrders([first], second, { conflicts: ["a"] });
		expect(clash.map((entry) => Boolean(entry.cancelled))).toEqual([true, true]);
		const agree = withCrowdOrders([first], { ...second, order: "Go left too" });
		expect(agree.map((entry) => Boolean(entry.cancelled))).toEqual([false, false]);
		// Another round's orders from the same giver stand.
		const older = { ...first, round: 2 };
		expect(withCrowdOrders([older], second, { conflicts: ["a"] })[0].cancelled).toBeUndefined();
	});
});

describe("Doppelganger (p37)", () => {
	const items = [
		{ _id: "pistol", type: "weapon", system: {} },
		{ _id: "case", type: "gear", system: {} },
		{ _id: "mech1", type: "mechanism", system: { housing: "case" } },
		{ _id: "mini", type: "mechanism", system: { housing: "case", choice: "radio" } },
		{ _id: "radio", type: "gear", system: {} },
		{ _id: "scope", type: "upgrade", system: { installedIn: "case" } },
		{ _id: "loose", type: "mechanism", system: { housing: "", choice: "stealth" } },
		{ _id: "feat", type: "feat", system: {} },
		{ _id: "claws", type: "weapon", system: {}, flags: { [SYSTEM_ID]: { fitted: true, naturalAttack: "r" } } },
		{ _id: "knife", type: "weapon", system: {}, flags: { [SYSTEM_ID]: { fitted: true } } },
		{ _id: "sheath", type: "upgrade", system: { installedIn: "knife" } }
	];

	it("leaves off gadgets (Mechanisms, their Housings, what's built into them) and what's built into the character", () => {
		expect([...doppelgangerDropped(items, SYSTEM_ID)].sort()).toEqual(["case", "claws", "knife", "loose", "mech1", "mini", "radio", "scope", "sheath"]);
		expect(doppelgangerDropped([{ _id: "a", type: "gear", system: {} }], SYSTEM_ID).size).toBe(0);
	});

	it("copies no animal and no other copy", () => {
		expect(doppelgangerBar({ category: "special" })).toBe("");
		expect(doppelgangerBar({ category: "animal" })).toBe("species");
		expect(doppelgangerBar({ copy: true })).toBe("copy");
	});

	it("holds a higher-level persona to the Faceman's class level", () => {
		expect(doppelgangerCapped(15, 14)).toBe(true);
		expect(doppelgangerCapped(14, 14)).toBe(false);
	});

	it("makes the copy from the target's sheet, without gadgets, conditions or the system's flags", () => {
		const data = {
			_id: "x", name: "Target", folder: "f", sort: 3, _stats: {}, type: "npc", system: { category: "special" }, items,
			effects: [{ name: "Stunned" }], prototypeToken: { name: "Target", actorLink: false },
			flags: { [SYSTEM_ID]: { cargo: { uuid: "y" } }, other: { kept: 1 } }
		};
		const flag = { faceman: "Actor.f", source: "Actor.x", persona: "p", mission: "3" };
		const copy = doppelgangerData(data, { systemId: SYSTEM_ID, flag, name: "Target (Doppelganger)", ownership: { default: 0 } });
		expect(copy._id).toBeUndefined();
		expect(copy.folder).toBeUndefined();
		expect(copy.name).toBe("Target (Doppelganger)");
		expect(copy.system).toEqual({ category: "special" });
		expect(copy.items.map((item) => item._id)).toEqual(["pistol", "feat"]);
		expect(copy.effects).toEqual([]);
		expect(copy.prototypeToken, "the token looks like the target").toEqual({ name: "Target", actorLink: true });
		expect(copy.flags).toEqual({ other: { kept: 1 }, [SYSTEM_ID]: { [DOPPELGANGER_FLAG]: flag } });
		expect(data.items.length).toBe(11);
	});
});
