import { describe, expect, it } from "vitest";
import { groupActions, sameActionKey } from "../../module/rules/action-groups.js";

/** The charm a Talent and a Specialty both give (p23, p26), as each source's rule. */
const charm = (ref, name) => ({
	id: "charm", kind: "action", key: "charm", text: "Improve a non-villain NPC's disposition 1 grade, no check",
	label: "Improve disposition", time: "free", uses: { per: "session", max: 1 }, shift: 1, ref, name, source: "origin"
});

/** A button as ruleButtons draws an action, its uses left as given. */
const button = (ref, { same = "charm", left = 1, max = 1 } = {}) => ({
	action: "featAction", ref, label: "Improve disposition", icon: "fa-solid fa-bolt", same,
	left, max, uses: `${left}/${max}`, disabled: left <= 0
});

describe("sameActionKey", () => {
	it("is one for the same action from two sources", () => {
		expect(sameActionKey(charm("origin:a/charm", "Witty"))).toBe(sameActionKey(charm("origin:b/charm", "Playboy")));
	});

	it("doesn't hang on what was chosen for the source, which only names it (F-155)", () => {
		expect(sameActionKey({ ...charm("origin:a/charm", "Witty (Lab)"), baseName: "Witty" })).toBe(sameActionKey(charm("origin:b/charm", "Playboy")));
	});

	it("doesn't hang on the order of the keys", () => {
		const { uses: _uses, ...rest } = charm("origin:a/charm", "Witty");
		expect(sameActionKey({ uses: { max: 1, per: "session" }, ...rest })).toBe(sameActionKey(charm("origin:b/charm", "Playboy")));
	});

	it("differs when what the action does differs", () => {
		const witty = charm("origin:a/charm", "Witty");
		expect(sameActionKey(witty)).not.toBe(sameActionKey({ ...witty, uses: { per: "mission", max: 1 } }));
		expect(sameActionKey(witty)).not.toBe(sameActionKey({ ...witty, shift: 2 }));
	});
});

describe("groupActions", () => {
	it("gives each source its own group, in order", () => {
		const groups = groupActions([
			{ source: "Basic Combat", buttons: [button("feat:x/aim", { same: "aim" })] },
			{ source: "Witty", buttons: [button("origin:a/charm")] }
		]);
		expect(groups.map((group) => group.sources)).toEqual([["Basic Combat"], ["Witty"]]);
		expect(groups[1].buttons[0]).toMatchObject({ ref: "origin:a/charm", uses: "1/1", refs: ["origin:a/charm"], sources: ["Witty"] });
	});

	it("merges an action two sources give into one button holding both uses, in a group named for both", () => {
		const groups = groupActions([
			{ source: "Witty", buttons: [button("origin:a/charm")] },
			{ source: "Playboy", buttons: [button("origin:b/charm"), button("origin:b/pick", { same: "pick" })] }
		]);
		expect(groups.map((group) => group.sources)).toEqual([["Witty", "Playboy"], ["Playboy"]]);
		const [merged] = groups[0].buttons;
		expect(merged).toMatchObject({ ref: "origin:a/charm", refs: ["origin:a/charm", "origin:b/charm"], left: 2, max: 2, uses: "2/2", disabled: false });
		expect(groups[1].buttons.map((entry) => entry.ref)).toEqual(["origin:b/pick"]);
	});

	it("presses a copy with a use left, and is spent only when both are", () => {
		const half = groupActions([
			{ source: "Witty", buttons: [button("origin:a/charm", { left: 0 })] },
			{ source: "Playboy", buttons: [button("origin:b/charm")] }
		])[0].buttons[0];
		expect(half).toMatchObject({ ref: "origin:b/charm", uses: "1/2", disabled: false });
		const spent = groupActions([
			{ source: "Witty", buttons: [button("origin:a/charm", { left: 0 })] },
			{ source: "Playboy", buttons: [button("origin:b/charm", { left: 0 })] }
		])[0].buttons[0];
		expect(spent).toMatchObject({ ref: "origin:a/charm", uses: "0/2", disabled: true });
	});

	it("leaves a stance, or anything with no key, unmerged", () => {
		const stance = { action: "featStance", ref: "feat:x/stance", label: "Power Stance" };
		const groups = groupActions([
			{ source: "Power Basics", buttons: [stance] },
			{ source: "Power Mastery", buttons: [{ ...stance, ref: "feat:y/stance" }] }
		]);
		expect(groups.map((group) => group.buttons.length)).toEqual([1, 1]);
	});

	it("skips a source with no buttons", () => {
		expect(groupActions([{ source: "Iron Will", buttons: [] }, { source: "Witty", buttons: [button("origin:a/charm")] }]).map((group) => group.sources))
			.toEqual([["Witty"]]);
	});
});
