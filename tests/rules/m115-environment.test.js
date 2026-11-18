/**
 * M115: environments on the clock and the body's chemistry. Cold and heat intervals (p336, p340), vacuum (p342),
 * fire's AP (Table 5.7, p339), treading water and long swims (p120), depth (p351–352), underwater senses (Table 5.14,
 * p353), the medical shots (p285), protective gear's contagion reasons (p285–287) and constructs (p449).
 */
import { describe, expect, it } from "vitest";
import { CONSTRUCT_IMMUNE_ATTRIBUTES, exposureInterval, nextExposure } from "../../module/rules/attribute-damage.js";
import { FIRE_AP_DEFAULT, VACUUM, fireAp, fireApOf, vacuumDice, vacuumInjuries } from "../../module/rules/areas.js";
import { swimFatigueDue, treadSaveDc, treadSavesDue } from "../../module/rules/athletics.js";
import { CONDITIONS, conditionModifiers, sightless, statusBlocked } from "../../module/rules/conditions.js";
import { contagionReasons } from "../../module/rules/contagions.js";
import { ascentSeconds, bendsFrom, diveAt, euphoriaDue, euphoriaSeconds, pressureDamage, pressureSavesDue } from "../../module/rules/diving.js";
import { fieldGearKind, medicalKind, shotSaveBonus, stimulantCrashDue, stimulantShot } from "../../module/rules/field-gear.js";
import { depthBand, senseConditions, senseIncrements } from "../../module/rules/map-reading.js";

const HOUR = 3600;
const MINUTE = 60;
const DAY = 86400;

describe("cold and heat on the clock (p336, p340)", () => {
	it("deals cold in air hourly from 30°F down, every 10 minutes from 0°F, every 5 at −50°F", () => {
		expect(exposureInterval("cold", "air", 31)).toBeNull();
		expect(exposureInterval("cold", "air", 30)).toBe(HOUR);
		expect(exposureInterval("cold", "air", 1)).toBe(HOUR);
		expect(exposureInterval("cold", "air", 0)).toBe(10 * MINUTE);
		expect(exposureInterval("cold", "air", -49)).toBe(10 * MINUTE);
		expect(exposureInterval("cold", "air", -50)).toBe(5 * MINUTE);
	});

	it("deals freezing liquid each minute from 60°F, each round at 39°F or colder", () => {
		expect(exposureInterval("cold", "liquid", 61)).toBeNull();
		expect(exposureInterval("cold", "liquid", 60)).toBe(MINUTE);
		expect(exposureInterval("cold", "liquid", 40)).toBe(MINUTE);
		expect(exposureInterval("cold", "liquid", 39)).toBe(6);
	});

	it("deals sweltering air hourly from 90°F, every 10 minutes from 110°F, every 5 from 140°F", () => {
		expect(exposureInterval("heat", "air", 89)).toBeNull();
		expect(exposureInterval("heat", "air", 90)).toBe(HOUR);
		expect(exposureInterval("heat", "air", 109)).toBe(HOUR);
		expect(exposureInterval("heat", "air", 110)).toBe(10 * MINUTE);
		expect(exposureInterval("heat", "air", 139)).toBe(10 * MINUTE);
		expect(exposureInterval("heat", "air", 140)).toBe(5 * MINUTE);
	});

	it("deals hot liquid each minute from 110°F to 200°F, each round above", () => {
		expect(exposureInterval("heat", "liquid", 109)).toBeNull();
		expect(exposureInterval("heat", "liquid", 110)).toBe(MINUTE);
		expect(exposureInterval("heat", "liquid", 200)).toBe(MINUTE);
		expect(exposureInterval("heat", "liquid", 201)).toBe(6);
		expect(exposureInterval("heat", "plasma", 500)).toBeNull();
	});

	it("doubles the wait after a Survival success, and again for saves half as often (Firefighter Training, p208)", () => {
		expect(nextExposure(1000, HOUR)).toBe(1000 + HOUR);
		expect(nextExposure(1000, HOUR, { survived: true })).toBe(1000 + 2 * HOUR);
		expect(nextExposure(1000, HOUR, { slower: true })).toBe(1000 + 2 * HOUR);
		expect(nextExposure(1000, HOUR, { survived: true, slower: true })).toBe(1000 + 4 * HOUR);
	});
});

describe("vacuum (p342)", () => {
	it("deals 5d6, or the GC's 1d6–4d6 of very low pressure", () => {
		expect(vacuumDice("5d6")).toBe("5d6");
		expect(vacuumDice("2d6")).toBe("2d6");
		expect(vacuumDice("9d6")).toBe("5d6");
		expect(VACUUM.dc).toBe(15);
	});

	it("calls for a save against a point of Wisdom each time 25 uninterrupted points build up", () => {
		expect(VACUUM.injury).toMatchObject({ threshold: 25, dc: 15, attribute: "wis", loss: 1 });
		expect(vacuumInjuries(0, 24)).toBe(0);
		expect(vacuumInjuries(20, 25)).toBe(1);
		expect(vacuumInjuries(25, 49)).toBe(0);
		expect(vacuumInjuries(10, 60)).toBe(2);
	});
});

describe("fire's AP by temperature (Table 5.7, p339)", () => {
	it("reads each band", () => {
		expect([250, 500, 501, 750, 900, 1000, 1100, 1500, 2000, 3000, 3600, 6000, 6001, 50000].map(fireAp))
			.toEqual([4, 4, 8, 8, 12, 12, 16, 16, 20, 20, 24, 24, 28, 28]);
	});

	it("burns at gasoline's 12 without a temperature", () => {
		expect(FIRE_AP_DEFAULT).toBe(12);
		expect(fireAp(undefined)).toBe(12);
	});

	it("keeps a picked or stored AP only when it's one of the table's", () => {
		expect([4, "16", 28].map(fireApOf)).toEqual([4, 16, 28]);
		expect([5, undefined, null, "hot"].map(fireApOf)).toEqual([12, 12, 12, 12]);
	});
});

describe("treading water and long swims (p120)", () => {
	it("saves to keep treading at DC 10 + 5 per earlier save", () => {
		expect([0, 1, 2, 3].map(treadSaveDc)).toEqual([10, 15, 20, 25]);
	});

	it("treads safely for Con hours, then saves at the start of each hour after", () => {
		const state = { since: 0, saves: 0 };
		expect(treadSavesDue(state, 12, 12 * HOUR - 1)).toEqual([]);
		expect(treadSavesDue(state, 12, 12 * HOUR)).toEqual([{ dc: 10, at: 12 * HOUR }]);
		expect(treadSavesDue(state, 12, 14 * HOUR + 5)).toEqual([{ dc: 10, at: 12 * HOUR }, { dc: 15, at: 13 * HOUR }, { dc: 20, at: 14 * HOUR }]);
		expect(treadSavesDue({ since: 0, saves: 2 }, 12, 14 * HOUR + 5)).toEqual([{ dc: 20, at: 14 * HOUR }]);
		expect(treadSavesDue({ since: null }, 12, 99 * HOUR)).toEqual([]);
	});

	it("calls for a Swim check every 30 minutes swimming, every hour treading", () => {
		expect(swimFatigueDue({ since: 0, checks: 0 }, "swim", 29 * MINUTE)).toBe(0);
		expect(swimFatigueDue({ since: 0, checks: 0 }, "swim", 61 * MINUTE)).toBe(2);
		expect(swimFatigueDue({ since: 0, checks: 1 }, "swim", 61 * MINUTE)).toBe(1);
		expect(swimFatigueDue({ since: 0, checks: 0 }, "tread", 61 * MINUTE)).toBe(1);
	});
});

describe("depth (p351–352)", () => {
	it("saves against pressure each minute at 100 ft. or deeper, DC 15 + 1 per save until above 60 ft.", () => {
		let dive = diveAt(null, 120, 0);
		expect(dive).toMatchObject({ depth: 120, since: 0, deepest: 120, pressure: { since: 0, saves: 0, counted: 0 } });
		expect(pressureSavesDue(dive, 59)).toEqual([]);
		const due = pressureSavesDue(dive, 2 * MINUTE + 5);
		expect(due.map((save) => save.dc)).toEqual([15, 16]);
		expect(due[0].damage).toBe("3d6");
		dive = { ...dive, pressure: { ...dive.pressure, saves: 2, counted: 2 } };
		expect(pressureSavesDue(dive, 3 * MINUTE).map((save) => save.dc)).toEqual([17]);
		// Up to 80 ft.: no saves, but the count stays; back down to 100 ft., the minutes start again at DC 17.
		dive = diveAt(dive, 80, 4 * MINUTE);
		expect(pressureSavesDue(dive, 9 * MINUTE)).toEqual([]);
		dive = diveAt(dive, 100, 10 * MINUTE);
		expect(pressureSavesDue(dive, 11 * MINUTE).map((save) => save.dc)).toEqual([17]);
		// Past 60 ft., the count starts over.
		dive = diveAt(dive, 50, 12 * MINUTE);
		expect(dive.pressure).toBeNull();
		expect(diveAt(dive, 100, 13 * MINUTE).pressure).toMatchObject({ saves: 0 });
	});

	it("deals 1d6 subdual + 1d6 per 50 ft. submerged", () => {
		expect([100, 149, 150, 200].map(pressureDamage)).toEqual(["3d6", "3d6", "4d6", "5d6"]);
	});

	it("brings euphoria after more than an hour, below 50 ft., for 30 minutes per 50 ft.", () => {
		const dive = diveAt(null, 110, 0);
		expect(euphoriaDue(dive, HOUR)).toBe(false);
		expect(euphoriaDue(dive, HOUR + 1)).toBe(true);
		expect(euphoriaDue({ ...dive, euphoric: true }, 2 * HOUR)).toBe(false);
		expect(euphoriaDue(diveAt(null, 50, 0), 2 * HOUR)).toBe(false);
		expect(euphoriaSeconds(110)).toBe(60 * MINUTE);
	});

	it("needs 30 minutes per 50 ft. to surface after more than an hour below 100 ft., or the bends", () => {
		const dive = diveAt(null, 150, 0);
		expect(ascentSeconds(dive, HOUR)).toBe(0);
		expect(ascentSeconds(dive, HOUR + 1)).toBe(90 * MINUTE);
		expect(ascentSeconds(diveAt(null, 100, 0), 2 * HOUR)).toBe(0);
		expect(bendsFrom(dive, 2 * HOUR, 89 * MINUTE)).toBe(true);
		expect(bendsFrom(dive, 2 * HOUR, 90 * MINUTE)).toBe(false);
	});
});

describe("underwater senses (Table 5.14, p353)", () => {
	it("reads each depth band, 1–30 ft. already −20 ft., −2 and +2", () => {
		expect(depthBand(10)).toMatchObject({ key: "to30", visual: -20, vision: -2, defense: 2 });
		expect(depthBand(45).key).toBe("to60");
		expect(depthBand(120).key).toBe("to120");
		expect(depthBand(121)).toMatchObject({ key: "past120", visual: -100, vision: -10, defense: 10 });
		expect(depthBand("to90").visual).toBe(-60);
	});

	it("adds the clarity's row to the depth's, the hearing range −20 ft. on every clarity", () => {
		expect(senseConditions({ water: { clarity: "murky", depth: 40 } })).toEqual({ visual: -60, hearing: -20, vision: -6, hear: 0, defense: 6 });
		expect(senseConditions({ water: { clarity: "disturbed", depth: 10 } })).toEqual({ visual: -60, hearing: -60, vision: -6, hear: 0, defense: 6 });
		expect(senseConditions({ water: { clarity: "crystal", depth: 10 } })).toMatchObject({ visual: 0, hearing: -20 });
	});

	it("counts the weather above at half within 30 ft. of the surface, not at all deeper", () => {
		const fog = { weather: { fog: "dense" } };
		expect(senseConditions({ ...fog, water: { clarity: "common", depth: 20 } })).toEqual({ visual: -40, hearing: -20, vision: -4, hear: 0, defense: 4 });
		expect(senseConditions({ ...fog, water: { clarity: "common", depth: 50 } })).toEqual({ visual: -40, hearing: -20, vision: -4, hear: 0, defense: 4 });
		expect(senseConditions({ weather: { storm: "hurricane" }, water: { clarity: "common", depth: 50 } }).visual).toBe(-40);
		expect(senseConditions({ weather: { storm: "hurricane" }, water: { clarity: "common", depth: 20 } }).visual).toBe(-60);
	});

	it("drops the Hearing-tagged result cap by 20 under the water", () => {
		expect(conditionModifiers(["underwater"]).caps).toMatchObject({ HER: -20 });
	});
});

describe("a sight range below 0 ft. blinds (Table 5.14 *, p353)", () => {
	it("blinds once the visual increment comes to below 0 ft.", () => {
		// Murky water 130 ft. down: −20 ft. and −100 ft. take 120 ft. off a 100 ft. increment.
		const deep = senseConditions({ water: { clarity: "murky", depth: 130 } });
		expect(senseIncrements({ wis: 10, conditions: deep })).toMatchObject({ visual: 0, blinded: true });
		// At 100 ft. it comes to exactly 0: nothing seen, but not blinded.
		expect(senseIncrements({ wis: 10, conditions: senseConditions({ water: { clarity: "murky", depth: 100 } }) }).blinded).toBe(false);
		expect(senseIncrements({ wis: 10, conditions: senseConditions({ water: { clarity: "common", depth: 10 } }) }).blinded).toBe(false);
	});

	it("borrows blinded's sense numbers onto the character's own", () => {
		const own = conditionModifiers(["sickened"]);
		const blind = sightless(own, true);
		expect(blind.tags.VIS).toBe((own.tags.VIS ?? 0) - 8);
		expect(blind.caps.VIS).toBe(-20);
		expect(blind.vulnerable).toBe(true);
		expect(sightless(own, false)).toBe(own);
		const already = conditionModifiers(["blinded"]);
		expect(sightless(already, true)).toBe(already);
	});
});

describe("the medical shots (p285)", () => {
	it("knows the shots that last", () => {
		expect(["antibiotic", "antivenin", "stimulant"].map((name) => medicalKind(fieldGearKind(`Medical gear, ${name} shot (×3)`)))).toEqual(["antibiotic", "antivenin", "stimulant"]);
	});

	it("gives +2 gear with Fortitude saves against disease, or poison, while it lasts", () => {
		const shots = { antibiotic: 2 * DAY, antivenin: 0 };
		expect(shotSaveBonus(shots, { key: "fortitude", against: ["disease", "primary"], now: DAY })).toBe(2);
		expect(shotSaveBonus(shots, { key: "fortitude", against: ["poison"], now: DAY })).toBe(0);
		expect(shotSaveBonus(shots, { key: "will", against: ["disease"], now: DAY })).toBe(0);
		expect(shotSaveBonus(shots, { key: "fortitude", against: ["disease"], now: 3 * DAY })).toBe(0);
	});

	it("gives a stimulant's +2 against sleep deprivation for 4 hours, and blocks fatigued and exhausted", () => {
		const { record, works } = stimulantShot(null, 0);
		expect(works).toBe(true);
		expect(record).toMatchObject({ shots: 1, until: 4 * HOUR, crash: null });
		expect(shotSaveBonus({ stimulant: record }, { key: "fortitude", sleep: true, now: HOUR })).toBe(2);
		expect(shotSaveBonus({ stimulant: record }, { key: "fortitude", sleep: false, now: HOUR })).toBe(0);
		expect(shotSaveBonus({ stimulant: record }, { key: "fortitude", sleep: true, now: 5 * HOUR })).toBe(0);
		expect(statusBlocked(["stimulated"], "fatigued")).toBe(true);
		expect(statusBlocked(["stimulated"], "exhausted")).toBe(true);
		expect(statusBlocked(["stimulated"], "stunned")).toBe(false);
		expect(statusBlocked([], "fatigued")).toBe(false);
		expect(CONDITIONS.stimulated.notCondition).toBe(true);
	});

	it("helps twice in a row; a third shot before sleep does nothing", () => {
		const second = stimulantShot(stimulantShot(null, 0).record, 3 * HOUR);
		expect(second).toMatchObject({ works: true, record: { shots: 2, until: 7 * HOUR } });
		const third = stimulantShot(second.record, 6 * HOUR);
		expect(third.works).toBe(false);
		expect(third.record).toMatchObject({ shots: 3, until: 7 * HOUR });
	});

	it("crashes into a save each 4 hours without sleep, from when it wears off, DC 15 + 1 per save", () => {
		const crash = { since: 4 * HOUR, saves: 0 };
		expect(stimulantCrashDue(crash, 4 * HOUR - 1)).toEqual([]);
		expect(stimulantCrashDue(crash, 4 * HOUR)).toEqual([{ dc: 15, at: 4 * HOUR }]);
		expect(stimulantCrashDue(crash, 12 * HOUR)).toEqual([{ dc: 15, at: 4 * HOUR }, { dc: 16, at: 8 * HOUR }, { dc: 17, at: 12 * HOUR }]);
		expect(stimulantCrashDue({ ...crash, saves: 1 }, 9 * HOUR)).toEqual([{ dc: 16, at: 8 * HOUR }]);
	});

	it("gives euphoria's −4 with Int- and Wis-based skill checks (p352)", () => {
		expect(conditionModifiers(["euphoric"]).skillAttributes).toMatchObject({ int: -4, wis: -4 });
	});
});

describe("what a contagion's save is against (p285–287)", () => {
	it("names the kind, the delivery and the phase", () => {
		expect(contagionReasons({ contagion: "disease.influenza", stage: "primary", delivery: "inhalation" })).toEqual(["disease", "inhalation", "primary"]);
		expect(contagionReasons({ contagion: "basic.lethalPoison", stage: "secondary" })).toEqual(["poison", "secondary"]);
		expect(contagionReasons({ contagion: "nothing.here" })).toEqual([]);
	});

	it("marks radiation's primary phase for the radiation suit and space suit", () => {
		expect(contagionReasons({ contagion: "improved.radiationPoison", stage: "primary" })).toEqual(["poison", "primary", "radiation", "radiationPrimary"]);
		expect(contagionReasons({ contagion: "improved.radiationPoison", stage: "secondary" })).toEqual(["poison", "secondary", "radiation"]);
	});
});

describe("constructs (p449)", () => {
	it("take no Int, Wis or Cha damage", () => {
		expect(CONSTRUCT_IMMUNE_ATTRIBUTES).toEqual(["int", "wis", "cha"]);
	});
});
