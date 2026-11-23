/**
 * M145: gear in the packs. Team radios (Table 4.9 †, p229), First Aid Kit III's surgical tools (p216), field glasses
 * (Table 4.15, p236, p288), the flashlight (p214), the interceptors and the laser microphone (p279–280), and gliding
 * (p297, p195). The dart guns' poison and the kit are tested in covert-gear.test.js and gear.test.js.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { CONDITIONS } from "../../module/rules/conditions.js";
import { FLASHLIGHT, fieldGearKind, flashlightHits } from "../../module/rules/field-gear.js";
import { senseCheck, senseConditions } from "../../module/rules/map-reading.js";
import { perceives } from "../../module/rules/senses.js";
import {
	LASER_MIC, TEMPEST, laserMicFits, listeningHolds, tapSetUpSeconds, tempestRefusal
} from "../../module/rules/surveillance.js";
import { GLIDE_MULTIPLIERS, glideDistance, glideMultiplier } from "../../module/rules/vehicle-qualities.js";

const pack = (dir, file) => JSON.parse(fs.readFileSync(`packs/src/${dir}/${file}.json`, "utf8"));
const rulesOf = (dir, file) => pack(dir, file).system.rules ?? [];

describe("electronic picks one to each team member (Table 4.9 †, p229)", () => {
	it("marks the radios, the receiver and the transceivers, not the laptops (Q16)", () => {
		const marked = fs.readdirSync("packs/src/gear").filter((file) => file.endsWith(".json"))
			.map((file) => JSON.parse(fs.readFileSync(`packs/src/gear/${file}`, "utf8")))
			.filter((doc) => doc.system?.perTeam).map((doc) => doc.name);
		expect([...new Set(marked)].sort()).toEqual([
			"Radio, tactical or headset", "Radio, tactical or headset (encrypted)", "Receiver, audio/video", "Transceiver, audio/video"
		]);
		expect(marked).toHaveLength(6);
		expect(pack("gear", "computer-laptop-cal1").system.perTeam).toBe(false);
	});
});

describe("First Aid Kit III (p216)", () => {
	it("serves as a Surgery Kit I, the note gone", () => {
		expect(rulesOf("gear", "first-aid-kit-iii-cal3")).toEqual([
			{ id: "surgery", kind: "effect", key: "alsoKit", value: { kit: "Surgery Kit", grade: 1 } }
		]);
		expect(pack("gear", "surgery-kit-i-cal1").system.kit).toBe("Surgery Kit");
	});
});

describe("field glasses (Table 4.15, p236, p288)", () => {
	it("set Wis × 100 ft. as the visual base while set up, the note gone", () => {
		expect(rulesOf("gear", "field-glasses-cal1")).toEqual([
			expect.objectContaining({ id: "vision", kind: "effect", key: "senseVisionPerWis", value: 100, drawn: true })
		]);
	});
});

describe("the flashlight (p214)", () => {
	it("is field gear by its name, and its attack a half action", () => {
		expect(fieldGearKind("Flashlight")).toBe("flashlight");
		expect(fieldGearKind("Torch")).toBeNull();
		expect(FLASHLIGHT).toEqual({ time: "half", vision: -1, rounds: 1 });
	});

	it("hits on a total that meets Defense, never on a natural 1", () => {
		expect(flashlightHits({ natural: 12, total: 15, defense: 15 })).toBe(true);
		expect(flashlightHits({ natural: 12, total: 14, defense: 15 })).toBe(false);
		expect(flashlightHits({ natural: 1, total: 30, defense: 15 })).toBe(false);
	});

	it("leaves its target dazzled: −1 with Vision-tagged checks, not a condition", () => {
		expect(CONDITIONS.dazzled).toMatchObject({ notCondition: true, effects: { tags: { VIS: -1 } } });
		expect(rulesOf("gear", "flashlight").map((rule) => rule.id)).toEqual(["light"]);
	});
});

describe("the interceptors (p279–280)", () => {
	it("tune a TEMPEST interceptor in with a 1-minute Electronics (Int) check at DC 30, Concentration and Gear tags", () => {
		expect(TEMPEST).toEqual({ skill: "electronics", attribute: "int", dc: 30, seconds: 60, tags: ["CNC", "GER"] });
		expect(rulesOf("gear", "tempest-interceptor-cal5")).toEqual([{ id: "tempest", kind: "effect", key: "tempestTap", value: true }]);
	});

	it("refuse an EMP-hardened computer, and one beyond the 500 ft. range", () => {
		expect(tempestRefusal({ hardened: true })).toBe("hardened");
		expect(tempestRefusal({ feet: 600, range: 500 })).toBe("far");
		expect(tempestRefusal({ feet: 500, range: 500 })).toBeNull();
		expect(tempestRefusal({ feet: null, range: 500 })).toBeNull();
	});

	it("set the cellular interceptor up in 10 minutes, and the wireless tap at once", () => {
		const cellular = rulesOf("gear", "cellular-interceptor-cal4").find((rule) => rule.key === "tapLine");
		expect(cellular.value).toEqual({ dc: null, setUpMinutes: 10 });
		expect(tapSetUpSeconds(cellular.value)).toBe(600);
		expect(tapSetUpSeconds({ dc: 20 })).toBe(0);
		expect(tapSetUpSeconds(null)).toBe(0);
	});
});

describe("the laser microphone (p279)", () => {
	it("takes a surface up to 1 in. thick with a Damage save of +6 or less", () => {
		expect(LASER_MIC).toEqual({ inches: 1, save: 6 });
		expect(laserMicFits({ inches: 0.25, save: 2 })).toBe(true);
		expect(laserMicFits({ inches: 1, save: 6 })).toBe(true);
		expect(laserMicFits({ inches: 2, save: 2 })).toBe(false);
		expect(laserMicFits({ inches: 0.5, save: 8 })).toBe(false);
	});

	it("holds while its user keeps still, and in a fight concentrates", () => {
		const point = { scene: "s", point: { x: 500, y: 500 }, at: { x: 100, y: 100 }, item: "mic" };
		expect(listeningHolds(point, { scene: "s", x: 100, y: 100 })).toBe(true);
		expect(listeningHolds(point, { scene: "s", x: 200, y: 100 }), "moved").toBe(false);
		expect(listeningHolds(point, { scene: "t", x: 100, y: 100 }), "another scene").toBe(false);
		expect(listeningHolds(point, { scene: "s", x: 100, y: 100 }, { fighting: true, concentrating: false })).toBe(false);
		expect(listeningHolds(point, { scene: "s", x: 100, y: 100 }, { fighting: true, concentrating: true })).toBe(true);
	});

	it("measures hearing from its point, sight from where its user stands", () => {
		const conditions = senseConditions();
		const increments = { visual: 100, hearing: 50 };
		// 400 ft. off: 8 hearing increments (−14), but 10 ft. from the listening point (no penalty).
		expect(senseCheck({ tags: ["HER"], conditions, increments, feet: 400 }).modifier).toBe(-14);
		expect(senseCheck({ tags: ["HER"], conditions, increments, feet: 400, hearingFeet: 10 }).modifier).toBe(0);
		expect(senseCheck({ tags: ["VIS"], conditions, increments, feet: 400, hearingFeet: 10 }).modifier).toBe(-6);
		// Perceiving: out of hearing range from the user, in range at the point, unless a wall stops sound there.
		const far = { feet: 1000, visual: 0, hearing: 50 };
		expect(perceives(far)).toBe(false);
		expect(perceives({ ...far, heardFrom: { feet: 10, walled: false } })).toBe(true);
		expect(perceives({ ...far, soundWalled: true, heardFrom: { feet: 10, walled: false } }), "the user's own walls don't count").toBe(true);
		expect(perceives({ ...far, heardFrom: { feet: 10, walled: true } })).toBe(false);
	});

	it("keeps its −5 cap modifier and plays its aim, the note gone", () => {
		const rules = rulesOf("gear", "microphone-laser-cal2");
		expect(rules.map((rule) => rule.kind)).toEqual(["modifier", "effect"]);
		expect(rules[1]).toMatchObject({ id: "listen", key: "laserListen", value: true });
	});
});

describe("gliding (p297, p195)", () => {
	const UNP = [{ code: "UNP" }];

	it("carries an unpowered air vehicle 8×, a service aircraft 6× and a performance aircraft 4× the height lost", () => {
		expect(GLIDE_MULTIPLIERS).toEqual({ serviceAir: 6, performanceAir: 4, air: 8 });
		expect(glideMultiplier({ qualities: UNP, vehicleType: "personalAir" })).toBe(8);
		expect(glideMultiplier({ qualities: UNP, vehicleType: "serviceAir" })).toBe(6);
		expect(glideMultiplier({ qualities: UNP, vehicleType: "performanceAir" })).toBe(4);
		expect(glideDistance(100, 8)).toBe(800);
	});

	it("leaves vehicles with an engine, and unpowered ones that don't fly, without a glide", () => {
		expect(glideMultiplier({ qualities: [], vehicleType: "personalAir" })).toBeNull();
		expect(glideMultiplier({ qualities: UNP, vehicleType: "standardWater" })).toBeNull();
		expect(glideDistance(100, null)).toBe(0);
	});

	it("adds Wind Rider's 2 to the multiplier", () => {
		expect(glideMultiplier({ qualities: UNP, vehicleType: "serviceAir", bonus: 2 })).toBe(8);
		const rule = rulesOf("feats", "wind-rider").find((entry) => entry.id === "note");
		expect(rule).toMatchObject({ kind: "effect", key: "glideMultiplier", value: 2 });
	});
});
