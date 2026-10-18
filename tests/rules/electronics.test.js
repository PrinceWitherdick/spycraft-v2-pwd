import { describe, expect, it } from "vitest";
import {
	INTERFERENCE, PROGRAM_KINDS, computerPower, decipherDc, distanceToPath, isComputer, isJammer, isSoftware, jammingCut, networkTask, powerNumber,
	programKind, rangeFeet, signalIncrements, signalReception, softwareFits, softwareLoad, virusDamage, virusRemoval
} from "../../module/rules/electronics.js";

describe("computers and software (p278–279)", () => {
	it("knows computers, software and jammers by name", () => {
		expect(isComputer("Computer, laptop")).toBe(true);
		expect(isComputer("Computer software")).toBe(false);
		expect(isSoftware("Computer software")).toBe(true);
		expect(isSoftware("Software, Virus")).toBe(true);
		expect(isJammer("Jammer")).toBe(true);
		expect(isJammer("Radio, tactical")).toBe(false);
	});

	it("reads a Power Rating's first number", () => {
		expect(powerNumber("4")).toBe(4);
		expect(powerNumber("3–4")).toBe(3);
		expect(powerNumber("")).toBeNull();
	});

	it("runs software up to twice the computer's Power Rating", () => {
		expect(softwareLoad(3, [2, 4])).toEqual({ total: 6, limit: 6, over: false });
		expect(softwareFits(3, [2, 4], 1)).toBe(false);
		expect(softwareFits(4, [2, 4], 2)).toBe(true);
	});

	it("breaks a computer whose Power Rating drops to 0", () => {
		expect(computerPower(8, 6)).toEqual({ power: 2, broken: false });
		expect(computerPower(3, 3)).toEqual({ power: 0, broken: true });
	});
});

describe("networking computers (Table 4.63)", () => {
	it("adds the machines' row to the highest Power Rating's", () => {
		expect(networkTask({ machines: 2, highestPower: 2 })).toEqual({ challenges: 1, dc: 15 });
		expect(networkTask({ machines: 7, highestPower: 4 })).toEqual({ challenges: 3, dc: 25 });
		expect(networkTask({ machines: 60, highestPower: 9 })).toEqual({ challenges: 10, dc: 60 });
	});

	it("needs two machines", () => {
		expect(networkTask({ machines: 1, highestPower: 5 })).toBeNull();
	});
});

describe("signals (Tables 4.64–4.65)", () => {
	it("reads ranges in feet and miles", () => {
		expect(rangeFeet("500 ft.")).toBe(500);
		expect(rangeFeet("1,000 ft.")).toBe(1000);
		expect(rangeFeet("5 miles")).toBe(26400);
		expect(rangeFeet("1/4 mile")).toBe(1320);
		expect(rangeFeet("per vision")).toBeNull();
	});

	it("counts partial increments as whole ones", () => {
		expect(signalIncrements(501, 100)).toBe(6);
		expect(signalIncrements(500, 100)).toBe(5);
	});

	it("is picked up within 5 increments, degraded to 10, and lost beyond", () => {
		expect(signalReception({ power: 5, increment: 100, feet: 450 })).toMatchObject({ status: "clear", dc: null });
		expect(signalReception({ power: 5, increment: 100, feet: 700 })).toMatchObject({ status: "degraded", increments: 7, dc: 25 });
		expect(signalReception({ power: 5, increment: 100, feet: 1001 })).toMatchObject({ status: "lost" });
	});

	it("loses a jammer's Power Rating less its increments where they overlap (the book's example)", () => {
		expect(jammingCut({ power: 4, increment: 50, feet: 100 })).toBe(2);
		const kevin = signalReception({ power: 5, increment: 100, feet: 700, jammers: [{ power: 4, increment: 50, feet: 100 }] });
		expect(kevin).toMatchObject({ status: "degraded", power: 3, dc: 29 });
	});

	it("can't be received once jamming takes its Power Rating to 0", () => {
		expect(signalReception({ power: 2, increment: 100, feet: 50, jammers: [{ power: 2, increment: 10, feet: 5 }] }).status).toBe("jammed");
	});

	it("lists Table 4.65's interference", () => {
		expect(INTERFERENCE.urban).toMatchObject({ power: 2, increment: 1320, area: true });
		expect(INTERFERENCE.mountain.increment).toBeNull();
		expect(jammingCut({ ...INTERFERENCE.mountain, feet: 99999 })).toBe(5);
	});

	it("measures a jammer's reach to the nearest point of the signal's path", () => {
		expect(distanceToPath({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
		expect(distanceToPath({ x: -4, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
	});

	it("takes 5 × an encrypted radio's Power Rating to decipher", () => {
		expect(decipherDc(5)).toBe(25);
	});
});

describe("viruses (p279)", () => {
	it("knows a Virus from an Anti-Virus", () => {
		expect(programKind("Software, Virus")).toBe("virus");
		expect(programKind("Software, Anti-Virus")).toBe("antiVirus");
		expect(programKind("Computer software")).toBeNull();
		expect(PROGRAM_KINDS).toEqual([programKind("Software, Virus"), programKind("Software, Anti-Virus")]);
	});

	it("takes its Power Rating, less the Anti-Virus's, from the computer (the book's examples)", () => {
		expect(virusDamage(6)).toBe(6);
		expect(virusDamage(6, 3)).toBe(3);
		expect(virusDamage(2, 5)).toBe(0);
	});

	it("takes hours and a Computers check of 5 × its Power Rating to remove", () => {
		expect(virusRemoval(6)).toEqual({ hours: 6, dc: 30 });
	});
});
