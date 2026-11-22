/**
 * M104: class ability options that were notes. Bait and Switch's −2 (Con Artist, p70), Status Quo (Cleaner, p69),
 * Friends on the Force's officers leaving when hurt (Sleuth, p48), Nimble's free Acrobatics check (Raptor, p80) and
 * Orders (Pointman, p42–43). Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { abilitySource, rollModifiers, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { useKey } from "../../../module/rules/feat-uses.js";
import {
	BAIT_PENALTY, STATUS_QUO_TAGS, baitedThisScene, cardBaited, isBaited, orderAllies, ordersOf, ordersReaching, statusQuoDc,
	statusQuoReading, statusQuoTargets, withBaited, withOrder, withoutOrder, woundedOut
} from "../../../module/rules/class-options.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const classDoc = (file) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8"));

/** A class ability's rules, as a character holding it at a class level with the options given would have them. */
function abilityRules(file, name, { options = [], classLevel = 10, numeral = 1, context = {} } = {}) {
	const definition = classDoc(file).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

/** Every rule of an ability, unresolved, with its ability's option keys. */
function writtenRules(file, name) {
	const definition = classDoc(file).system.abilities.find((ability) => ability.name === name);
	return { rules: definition.rules ?? [], options: (definition.options ?? []).map((option) => option.key) };
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note");

describe("M104 the packs: these options are rules, not notes", () => {
	it("leaves no note on the options turned into rules, and every rule passes ruleProblems", () => {
		for (const [file, name] of [["con-artist", "Bait and Switch"], ["cleaner", "Status Quo"], ["raptor", "Nimble"], ["pointman", "Orders"]]) {
			const { rules, options } = writtenRules(file, name);
			expect(notes(rules), name).toEqual([]);
			for (const rule of rules) expect(ruleProblems(rule, { options }), `${name} ${rule.id}`).toEqual([]);
		}
		const { rules, options } = writtenRules("sleuth", "It's Elementary");
		expect(rules.filter((rule) => rule.option === "friendsOnTheForce" && rule.kind === "note")).toEqual([]);
		for (const rule of rules) expect(ruleProblems(rule, { options }), rule.id).toEqual([]);
	});

	it("keeps the notes the system can't read", () => {
		const left = (file, name) => notes(writtenRules(file, name).rules).length;
		// M137 dropped Secret Weapon's note: its kind check is a warning (secretWeaponWarnings).
		expect(left("raptor", "Secret Weapon")).toBe(0);
		expect(left("raptor", "Cutting Edge")).toBe(1);
		// M111 made Long Con's cut against the seduced a rule.
		expect(left("con-artist", "Long Con")).toBe(0);
		expect(left("con-artist", "100 Moves Ahead")).toBe(1);
		// M126 built Red Herrings' +15 and its activations, so M137 dropped the note.
		expect(left("cleaner", "Red Herrings")).toBe(0);
		expect(left("advocate", "True Believer")).toBe(1);
		expect(left("pointman", "Assistance")).toBe(1);
		expect(left("politico", "Security Detail")).toBe(1);
		expect(left("tactician", "Ten Against Ten Thousand")).toBe(1);
		// Trade-In plays itself from M126 (module/actions/wheels.js).
		expect(writtenRules("wheelman", "Drivers Only").rules.find((rule) => rule.id === "tradeIn").kind).toBe("action");
	});

	it("bumps the changed classes' rules versions", () => {
		for (const [file, least] of [["con-artist", 9], ["cleaner", 12], ["raptor", 8], ["pointman", 18], ["sleuth", 13]]) {
			expect(classDoc(file).system.rulesVersion, file).toBeGreaterThanOrEqual(least);
		}
	});
});

describe("M104 Bait and Switch (p70)", () => {
	it("gives a baited opponent −2 on checks and attacks against the Con Artist, from Level 9", () => {
		expect(BAIT_PENALTY).toBe(2);
		const at9 = abilityRules("con-artist", "Bait and Switch", { classLevel: 9 });
		expect(at9.find((rule) => rule.key === "baitPenalty")).toBeTruthy();
		const against = (baited) => rollModifiers(at9, "against", { baited }).modifiers.reduce((sum, entry) => sum + entry.value, 0);
		expect(against(true)).toBe(-2);
		expect(against(false)).toBe(0);
		const defense = (baited) => rollModifiers(at9, "defense", { attacker: { baited } }).modifiers.reduce((sum, entry) => sum + entry.value, 0);
		expect(defense(true)).toBe(2);
		expect(defense(false)).toBe(0);
		const at8 = abilityRules("con-artist", "Bait and Switch", { classLevel: 8 });
		expect(at8.some((rule) => rule.key === "baitPenalty" || rule.id === "checks" || rule.id === "attacks")).toBe(false);
		expect(at8.some((rule) => rule.key === "baitAndSwitch")).toBe(true);
	});

	it("reads whether the roller or attacker was baited", () => {
		expect(matchWhen({ baited: true }, { baited: true })).toBe(true);
		expect(matchWhen({ baited: true }, { baited: false })).toBe(false);
		expect(matchWhen({ attackerBaited: true }, { attacker: { baited: true } })).toBe(true);
		expect(matchWhen({ attackerBaited: true }, {})).toBe(undefined);
	});

	it("keeps whom it baited for the scene, once a card", () => {
		const kept = withBaited([], "3", "Actor.a", "card1");
		expect(isBaited(kept, "3", "Actor.a")).toBe(true);
		expect(isBaited(kept, "3", "Actor.b")).toBe(false);
		expect(isBaited(kept, "4", "Actor.a")).toBe(false);
		expect(isBaited(kept, "3", "")).toBe(false);
		expect(cardBaited(kept, "card1")).toBe(true);
		expect(cardBaited(kept, "card2")).toBe(false);
		// A new scene drops the old entries.
		expect(withBaited(kept, "4", "Actor.b", "card2")).toEqual([{ uuid: "Actor.b", scene: "4", card: "card2" }]);
		expect(baitedThisScene(undefined, "1")).toEqual([]);
	});
});

describe("M104 Status Quo (p69)", () => {
	it("is an action with uses, its standard NPCs the career level", () => {
		const rules = abilityRules("cleaner", "Status Quo", { context: { careerLevel: 7, cell: { uses: 2 } } });
		const action = rules.find((rule) => rule.kind === "action");
		expect(action.statusQuo).toEqual({ standard: 7 });
		expect(action.uses.per).toBe("mission");
	});

	it("targets 1 special NPC, or standard NPCs up to the career level, a crowd counting its people", () => {
		expect(statusQuoTargets([{ special: true }], 5)).toEqual({ count: 1, problem: "" });
		expect(statusQuoTargets([{ special: true }, { special: false }], 5).problem).toBe("special");
		expect(statusQuoTargets([], 5).problem).toBe("none");
		expect(statusQuoTargets([{ special: false }, { special: false, crowd: 3 }], 4)).toEqual({ count: 4, problem: "" });
		expect(statusQuoTargets([{ special: false }, { special: false, crowd: 4 }], 4).problem).toBe("many");
	});

	it("is a tagged check against the highest Wisdom score", () => {
		expect(STATUS_QUO_TAGS).toEqual(["BRB", "CWD", "DSP", "LNG"]);
		expect(statusQuoDc([10, 14, 12])).toBe(14);
		expect(statusQuoDc([])).toBe(0);
	});

	it("keeps them quiet for days equal to the margin, or for good on a critical success", () => {
		expect(statusQuoReading({ success: true, result: 19 }, 14)).toEqual({ days: 5 });
		expect(statusQuoReading({ success: true, result: 14 }, 14)).toEqual({ days: 0 });
		expect(statusQuoReading({ success: true, critical: true, result: 30 }, 14)).toEqual({ overlooked: true });
		expect(statusQuoReading({ success: false, result: 10 }, 14)).toBe(null);
		expect(statusQuoReading({ success: true, result: 20 }, null)).toBe(null);
	});
});

describe("M104 Friends on the Force (p48)", () => {
	it("calls in officers who leave when wounded", () => {
		const rules = abilityRules("sleuth", "It's Elementary", { options: ["friendsOnTheForce"] });
		const action = rules.find((rule) => rule.key === "friendsOnTheForce");
		expect(action.callIn).toMatchObject({ npc: "Police Officer", leavesHurt: true, leavesWounded: true });
		// The Wheelman's Pit Crew doesn't (p53).
		const crew = abilityRules("wheelman", "Drivers Only", { options: ["pitCrew"] }).find((rule) => rule.key === "pitCrew");
		expect(crew.callIn.leavesWounded).toBeUndefined();
	});

	it("leaves on a lost wound or more than half the vitality, rounded down", () => {
		expect(woundedOut({ woundsBefore: 0, wounds: 1, vitality: 0, vitalityMax: 20 })).toBe(true);
		expect(woundedOut({ woundsBefore: 1, wounds: 1, vitality: 10, vitalityMax: 20 })).toBe(false);
		expect(woundedOut({ woundsBefore: 0, wounds: 0, vitality: 11, vitalityMax: 20 })).toBe(true);
		// Half of 21 rounded down is 10: losing 11 is more than half.
		expect(woundedOut({ woundsBefore: 0, wounds: 0, vitality: 10, vitalityMax: 21 })).toBe(false);
		expect(woundedOut({ woundsBefore: 0, wounds: 0, vitality: 11, vitalityMax: 21 })).toBe(true);
		// A standard NPC has no vitality.
		expect(woundedOut({ woundsBefore: 0, wounds: 0, vitality: 0, vitalityMax: 0 })).toBe(false);
	});
});

describe("M104 Nimble (p80)", () => {
	it("makes a Feint or a half-action Acrobatics check free for 1 die, once a round between them", () => {
		const rules = abilityRules("raptor", "Nimble");
		const feint = rules.find((rule) => rule.key === "actionTime");
		const acrobatics = rules.find((rule) => rule.key === "nimbleAcrobatics");
		expect(acrobatics).toMatchObject({ kind: "action", time: "free", dice: 1 });
		expect(useKey(feint)).toBe(useKey(acrobatics));
		expect(acrobatics.uses).toMatchObject({ per: "round", max: 1 });
	});
});

describe("M104 Orders (p42–43)", () => {
	it("reaches the Charisma modifier + 1 allies, its synergy the stage", () => {
		const rules = abilityRules("pointman", "Orders", { numeral: 3, context: { mod: { cha: 2 } } });
		const action = rules.find((rule) => rule.kind === "action");
		expect(action.max).toBe(3);
		expect(action.orders).toEqual({ bonus: 3 });
		expect(abilityRules("pointman", "Orders", { context: { mod: { cha: -1 } } }).find((rule) => rule.kind === "action").max).toBe(1);
		expect(orderAllies(2)).toBe(3);
		expect(orderAllies(-2)).toBe(1);
	});

	it("gives the Tactician's Orders the same reach and synergy (p84; M105)", () => {
		const rules = abilityRules("tactician", "Orders", { numeral: 2, context: { mod: { cha: 3 } } });
		const action = rules.find((rule) => rule.kind === "action");
		expect(action.max).toBe(4);
		expect(action.orders).toEqual({ bonus: 2 });
		expect(abilityRules("tactician", "Orders", { context: { mod: { cha: -1 } } }).find((rule) => rule.kind === "action").max).toBe(1);
	});

	it("keeps orders until they're carried out", () => {
		const first = { id: "a", text: "Cover the door", allies: ["Actor.x"], bonus: 2 };
		const second = { id: "b", text: "Crack the safe", allies: [], bonus: 2 };
		const kept = withOrder(withOrder([], first), second);
		expect(kept.map((order) => order.id)).toEqual(["a", "b"]);
		expect(withoutOrder(kept, "a").map((order) => order.id)).toEqual(["b"]);
		expect(ordersOf([null, { id: "c", bonus: 0 }, first])).toEqual([first]);
	});

	it("helps the Pointman with every order, and those who see or hear them with orders given to allies", () => {
		const kept = [{ id: "a", text: "x", allies: ["Actor.x"], bonus: 1 }, { id: "b", text: "y", allies: [], bonus: 1 }];
		expect(ordersReaching(kept, { own: true, perceives: true }).map((order) => order.id)).toEqual(["a", "b"]);
		expect(ordersReaching(kept, { own: false, perceives: true }).map((order) => order.id)).toEqual(["a"]);
		expect(ordersReaching(kept, { own: false, perceives: false })).toEqual([]);
	});

	it("lets an order not carried out lapse with the session it was given in", () => {
		const old = { id: "a", text: "x", allies: [], bonus: 1, session: "2" };
		const now = { id: "b", text: "y", allies: [], bonus: 1, session: "3" };
		const unstamped = { id: "c", text: "z", allies: [], bonus: 1 };
		expect(ordersOf([old, now, unstamped], "3").map((order) => order.id)).toEqual(["b", "c"]);
		expect(ordersOf([old, now], 3).map((order) => order.id)).toEqual(["b"]);
		expect(ordersReaching([old, now], { own: true, perceives: true, session: "3" }).map((order) => order.id)).toEqual(["b"]);
		expect(withOrder([old], now).map((order) => order.id)).toEqual(["b"]);
	});
});
