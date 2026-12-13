/**
 * M200: what each side of a new conflict uses, asked only when it isn't clear. A chase's vehicles and drivers (p366), a
 * hack's computers (p373), an infiltration's cover identity and organization (p377), and a chase's fuel line (p367).
 */
import { describe, expect, it } from "vitest";
import { ON_FOOT, UNLISTED, coverRating, firstDriver, firstVehicle, fuelLine, usingQuestions, withUsing } from "../../module/rules/conflict-using.js";

const group = (key, role, extra = {}) => ({ key, role, characters: [{ uuid: `${key}1` }], vehicles: [], computers: [], covers: [], organization: "", ...extra });
const asks = (type, groups, options) => usingQuestions(type, groups, options).map(({ key, asks: list }) => [key, ...list]);

describe("what's asked", () => {
	it("a chase asks a side with no vehicle, and who drives one with no driver", () => {
		const driven = group("b", "prey", { vehicles: [{ uuid: "car", driver: "b1" }] });
		expect(asks("chase", [group("a", "predator"), driven])).toEqual([["a", "vehicle"]]);
		const parked = group("b", "prey", { vehicles: [{ uuid: "car", driver: "" }] });
		expect(asks("chase", [parked])).toEqual([["b", "driver"]]);
		expect(asks("chase", [{ ...parked, characters: [] }]), "no one to drive it").toEqual([]);
		// One driven by someone off the side is asked about too, so they don't join it unasked (F-044).
		const outsider = group("b", "prey", { vehicles: [{ uuid: "car", driver: "z" }] });
		expect(asks("chase", [outsider])).toEqual([["b", "driver"]]);
	});

	it("a hack asks unless the roller holds the side's one computer", () => {
		const own = { uuid: "pc", roller: true };
		expect(asks("hacking", [group("a", "predator", { computers: [own] })])).toEqual([]);
		expect(asks("hacking", [group("a", "predator", { computers: [own, { uuid: "two" }] })])).toEqual([["a", "computer"]]);
		expect(asks("hacking", [group("a", "predator", { computers: [{ uuid: "two" }] })])).toEqual([["a", "computer"]]);
		expect(asks("hacking", [group("a", "predator"), group("b", "prey")], { access: "internal" }), "at a terminal (p374)").toEqual([["b", "computer"]]);
	});

	it("an infiltration asks for the cover among several, and for a missing organization", () => {
		const two = group("a", "predator", { covers: [{ id: "x" }, { id: "y" }] });
		expect(asks("infiltration", [two, group("b", "prey")], { organizations: [{}] })).toEqual([["a", "cover"], ["b", "organization"]]);
		expect(asks("infiltration", [group("a", "predator", { covers: [{ id: "x" }] }), group("b", "prey", { organization: "org" })], { organizations: [{}] })).toEqual([]);
		expect(asks("seduction", [two])).toEqual([]);
	});
});

describe("the answers", () => {
	it("start on what the side drives, then rides in, then on foot", () => {
		const vehicles = [{ uuid: "bus", driver: "z", occupants: ["a1"] }, { uuid: "car", driver: "a1", occupants: [] }];
		expect(firstVehicle(vehicles, [{ uuid: "a1" }])).toBe("car");
		expect(firstVehicle(vehicles, [{ uuid: "a1" }], ["car"])).toBe("bus");
		expect(firstVehicle(vehicles, [{ uuid: "b1" }])).toBe(ON_FOOT);
		// A drone its pilot flies isn't the vehicle they're in (F-046).
		expect(firstVehicle([{ uuid: "drone", driver: "a1", occupants: [], drone: true }], [{ uuid: "a1" }])).toBe(ON_FOOT);
		expect(firstVehicle([{ uuid: "drone", driver: "a1", drone: true }, { uuid: "van", driver: "z", occupants: ["a1"] }], [{ uuid: "a1" }])).toBe("van");
		expect(firstDriver({ driver: "" }, [{ uuid: "a1" }, { uuid: "a2" }], ["a1"])).toBe("a2");
		// A driver off the side is offered, but the side's own character comes first (F-044).
		expect(firstDriver({ driver: "z" }, [{ uuid: "a1" }])).toBe("a1");
		expect(firstDriver({ driver: "a1" }, [{ uuid: "a2" }, { uuid: "a1" }])).toBe("a1");
		expect(firstDriver({ driver: "z" }, [{ uuid: "a1" }], ["a1"]), "no one of the side free").toBe("z");
	});

	it("go on the side", () => {
		expect(withUsing({ actors: ["a1"], roller: "a1" }, { vehicle: "car" })).toEqual({ actors: ["a1", "car"], roller: "" });
		expect(withUsing({ actors: ["a1"] }, { vehicle: ON_FOOT })).toEqual({ actors: ["a1"] });
		expect(withUsing({ actors: ["a1"] }, { vehicle: UNLISTED, chaseClass: "ship", acceleration: "2", turning: "" }).unlisted)
			.toEqual({ chaseClass: "ship", acceleration: 2, turning: null, top: null });
		expect(withUsing({ actors: [] }, { computer: "other", power: 4 }).computerPower).toBe(4);
		// Another computer with its Power Rating left blank reads the side's own, as if none was named.
		expect(withUsing({ actors: [] }, { computer: "other", power: "" })).toEqual({ actors: [] });
		expect(withUsing({ actors: [] }, { computer: "pc", power: null }).computer).toBe("pc");
		expect(withUsing({ actors: ["a1"] }, { organization: "org", cover: "x" })).toEqual({ actors: ["a1", "org"], cover: "x" });
		expect(withUsing({ actors: [] })).toEqual({ actors: [] });
	});

	it("read the chosen cover while one of its Rating stands", () => {
		expect(coverRating([2, 5], 2)).toBe(2);
		expect(coverRating([1, 5], 2)).toBe(5);
		expect(coverRating([2, 5], null)).toBe(5);
		expect(coverRating([], 2)).toBe(0);
	});
});

describe("fuel (p367)", () => {
	it("is a minute a round over, said only when a vehicle burns it", () => {
		expect(fuelLine({ round: 3 }, true)).toEqual({ key: "fuel", minutes: 2 });
		expect(fuelLine({ round: 3, combat: "c" }, true)?.key).toBe("fuelCombat");
		expect(fuelLine({ round: 3 }, false)).toBe(null);
	});
});
