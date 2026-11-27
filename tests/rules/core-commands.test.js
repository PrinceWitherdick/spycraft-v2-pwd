import { describe, expect, it } from "vitest";
import {
	CORE_COMMANDS,
	POWER_UP,
	SEIZE_DEVICE,
	STOP_PROGRAM,
	commandsFor,
	foreignProgram,
	offeredCommands,
	programDc,
	purgeMinutes,
	purgeOutcome,
	terminalPower,
	transferRounds
} from "../../module/rules/core-commands.js";

describe("core commands (p376)", () => {
	it("list the twelve the book gives, with their times", () => {
		expect(Object.keys(CORE_COMMANDS)).toHaveLength(12);
		expect(CORE_COMMANDS.powerDown.time).toBe("full");
		expect(CORE_COMMANDS.viewFile.time).toBe("half");
		expect(CORE_COMMANDS.uploadProgram.time).toBe("transfer");
		expect(CORE_COMMANDS.purge.time).toBe("purge");
	});

	it("give a hacker in control every command the system plays, and the Core Command Advantage no purge or power down (p375)", () => {
		expect(commandsFor("control")).toEqual(["alterRecords", "authorizeUser", "deleteProgram", "executeProgram", "extractFile", "purge", "powerDown", "searchSystem", "uploadProgram", "usePeripheral", "viewFile"]);
		// Authorize/Restrict User stays, to authorize only (lockModesFor; M159).
		expect(commandsFor("advantage")).toEqual(["alterRecords", "authorizeUser", "deleteProgram", "executeProgram", "extractFile", "searchSystem", "uploadProgram", "usePeripheral", "viewFile"]);
		expect(commandsFor("advantage")).not.toContain("purge");
		expect(commandsFor("seize")).toEqual(["executeProgram", STOP_PROGRAM, SEIZE_DEVICE]);
		// A failed Probe's command has no such limit.
		expect(commandsFor("probe")).toEqual(commandsFor("control"));
		expect(commandsFor("owner")).toEqual(["deleteProgram", "purge", "powerDown", "viewFile", "searchSystem", "usePeripheral", "alterRecords", "authorizeUser"]);
		expect(commandsFor("nobody")).toEqual([]);
	});

	it("offer only what the computer as it stands lets run, and nothing but powering up on one that's off (p376)", () => {
		const empty = { poweredDown: false, foreign: [], programs: [] };
		expect(offeredCommands("owner", empty)).toEqual(["purge", "powerDown", "viewFile", "searchSystem", "usePeripheral", "alterRecords", "authorizeUser"]);
		expect(offeredCommands("control", empty)).toEqual(["alterRecords", "authorizeUser", "extractFile", "purge", "powerDown", "searchSystem", "uploadProgram", "usePeripheral", "viewFile"]);
		// A device may always be seized (p375; M159).
		expect(offeredCommands("seize", empty)).toEqual([SEIZE_DEVICE]);
		const idle = { poweredDown: false, foreign: [{ running: false }], programs: [{ id: "a" }] };
		expect(offeredCommands("seize", idle)).toEqual(["executeProgram", STOP_PROGRAM, SEIZE_DEVICE]);
		expect(offeredCommands("owner", idle)).toEqual(["deleteProgram", "purge", "powerDown", "viewFile", "searchSystem", "usePeripheral", "alterRecords", "authorizeUser"]);
		const running = { poweredDown: false, foreign: [{ running: true }], programs: [] };
		expect(offeredCommands("seize", running)).toEqual([STOP_PROGRAM, SEIZE_DEVICE]);
		const off = { ...idle, poweredDown: true };
		expect(offeredCommands("owner", off)).toEqual([POWER_UP]);
		expect(offeredCommands("control", off)).toEqual([]);
	});
});

describe("transfers (p376)", () => {
	it("take the Complexity DC over the lower Power Rating in full rounds, rounded down, at least 1", () => {
		expect(transferRounds(30, [6, 4])).toBe(7);
		expect(transferRounds(30, [5, 9])).toBe(6);
		expect(transferRounds(10, [9, 9])).toBe(1);
		expect(transferRounds(5, [9, 9])).toBe(1);
		// A computer of Power Rating 0 counts as 1.
		expect(transferRounds(20, [0, 4])).toBe(20);
		expect(transferRounds(20, [])).toBe(20);
	});

	it("read a program's DC as the highest its Complexity column prints, held to 10–60", () => {
		expect(programDc("10 or 15/+0")).toBe(15);
		expect(programDc("25/+1")).toBe(25);
		expect(programDc("5/+0")).toBe(10);
		expect(programDc("80/+0")).toBe(60);
		expect(programDc("")).toBeNull();
		expect(programDc("—")).toBeNull();
		// A DC that reads the Threat Level, as an item's Complexity does (p226).
		expect(programDc("13+(2×TL)/+0", 4)).toBe(21);
		expect(programDc("10 or 13+(2×TL)/+1", 1)).toBe(15);
	});
});

describe("a system purge (p376)", () => {
	it("takes 1 minute, and 1 more per foreign program of a higher Power Rating than the system's", () => {
		expect(purgeMinutes(5, [])).toBe(1);
		expect(purgeMinutes(5, [3, 5, 6, 8])).toBe(3);
	});

	it("takes off the foreign programs and viruses, and gives back what the viruses took", () => {
		const outcome = purgeOutcome({
			power: 4,
			foreign: [{ name: "Probe", power: 5 }],
			viruses: [{ name: "Worm", power: 6, lost: 3 }, { name: "Bug", power: 2, lost: 1 }]
		});
		expect(outcome).toEqual({ minutes: 3, foreign: 1, viruses: 2, restored: 4 });
	});

	it("counts an uploaded Virus that was run once, though it's foreign and a virus both", () => {
		const outcome = purgeOutcome({
			power: 1,
			foreign: [{ name: "Software, Virus", power: 5, kind: "virus", running: true }],
			viruses: [{ name: "Software, Virus", power: 5, lost: 5 }, { name: "Worm", power: 6, lost: 1 }]
		});
		expect(outcome).toEqual({ minutes: 3, foreign: 1, viruses: 1, restored: 6 });
	});

	it("still counts it once after it's stopped or the computer powered down, since its infection stays (p279)", () => {
		const outcome = purgeOutcome({
			power: 1,
			foreign: [{ name: "Software, Virus", power: 5, kind: "virus", running: false, ran: true }],
			viruses: [{ name: "Software, Virus", power: 5, lost: 5 }]
		});
		expect(outcome).toEqual({ minutes: 2, foreign: 1, viruses: 0, restored: 5 });
		// One never run set nothing off, so an infection of the same name is another's.
		expect(purgeOutcome({ power: 1, foreign: [{ name: "Software, Virus", power: 5, kind: "virus" }], viruses: [{ name: "Software, Virus", power: 5, lost: 5 }] }).viruses).toBe(1);
	});
});

describe("hacking from a terminal (p374)", () => {
	it("is at the system's Power Rating less 2, at least 1", () => {
		expect(terminalPower(8)).toBe(6);
		expect(terminalPower(2)).toBe(1);
		expect(terminalPower(0)).toBe(1);
	});
});

describe("foreign programs", () => {
	it("sit on the computer idle, with their uploader", () => {
		expect(foreignProgram({ name: "Worm", power: 6.4, kind: "virus" }, "Actor.x")).toEqual({ name: "Worm", power: 6, kind: "virus", by: "Actor.x", running: false, ran: false });
		expect(foreignProgram({ name: "Probe", power: null }, "")).toEqual({ name: "Probe", power: 0, kind: "", by: "", running: false, ran: false });
	});
});
