import { describe, expect, it } from "vitest";
import {
	EVENT_KEYS,
	FURY_KINDS,
	HAZARDS,
	NATURES_FURY,
	assassinTier,
	attentionLimits,
	bystanders,
	errorMatches,
	eventCost,
	eventTask,
	exposureReaches,
	exposureTotal,
	furyIntensity,
	furyOutcome,
	furyWorsenChoices,
	furyWorsens,
	hazardContagions,
	hazardMax,
	responsibility,
	reviewAccomplishment,
	reviewCaliber,
	reviewProgress,
	rivalApproach,
	shoddyError,
	shoddyItem,
	springPrice,
	surprise,
	thief,
	undesiredExposure,
	wantedIncident,
	wantedWave,
	ERROR_TRIGGERS,
	EXPOSURE_TRIGGERS
} from "../../module/rules/events.js";

describe("event costs (p401)", () => {
	it("lists the book's events", () => {
		expect(EVENT_KEYS).toHaveLength(14);
		expect(EVENT_KEYS).toContain("shoddyItem");
	});

	it("takes 1 off for a trigger, never below 0, and nothing when another rule prompts it", () => {
		expect(eventCost(3)).toBe(3);
		expect(eventCost(3, { triggered: true })).toBe(2);
		expect(eventCost(1, { triggered: true })).toBe(0);
		expect(eventCost(0, { triggered: true })).toBe(0);
		expect(eventCost(4, { prompted: true })).toBe(0);
	});
});

describe("Table 7.2: Hazards (p402)", () => {
	it("moves Ground Zero closer and hits harder with each die", () => {
		expect(HAZARDS.explosion[1]).toEqual({ distance: "3d4", damage: "2d10", increment: 1 });
		expect(HAZARDS.explosion[4]).toEqual({ distance: "", damage: "8d10", increment: 2 });
		expect(HAZARDS.randomFire[3]).toEqual({ grade: 6, caliber: 3 });
		expect(HAZARDS.runawayVehicle[2]).toMatchObject({ grade: 4, caliber: 2, targets: "1d4" });
		expect(HAZARDS.security[4]).toEqual({ pr: 8 });
	});

	it("lets only contagion go past 4 dice", () => {
		expect(hazardMax("contagion")).toBe(8);
		expect(hazardMax("explosion")).toBe(4);
	});

	it("picks the contagions each level may be", () => {
		const one = hazardContagions(1);
		expect(one).toContain("basic.lethalPoison");
		expect(one).toContain("disease.cold");
		expect(one).not.toContain("improved.lethalPoison");
		expect(one).not.toContain("disease.hantavirus");
		expect(hazardContagions(2)).toEqual(expect.arrayContaining(["improved.alcohol", "disease.hantavirus", "disease.malaria"]));
		const three = hazardContagions(3);
		expect(three).toEqual(expect.arrayContaining(["advanced.truthSerum", "disease.tetanus", "disease.sars"]));
		expect(three).not.toContain("advanced.lethalPoison");
		expect(hazardContagions(4)).toEqual(expect.arrayContaining(["advanced.lethalPoison", "disease.anthrax", "disease.smallpox"]));
		expect(hazardContagions(5)).toEqual(["disease.encephalitis"]);
		expect(hazardContagions(6)).toEqual(["disease.tuberculosis"]);
		expect(hazardContagions(7)).toEqual(["disease.bubonicPlague"]);
		expect(hazardContagions(8)).toEqual(["disease.ebola"]);
	});
});

describe("Table 7.3: Nature's Fury (p403–404)", () => {
	it("has each kind and its intensities by cost", () => {
		expect(FURY_KINDS).toEqual(["earthquake", "fog", "landslide", "lightning", "rainSnow", "volcano", "wind"]);
		expect(furyIntensity("earthquake", "moderate")).toMatchObject({ dice: 3, penalty: -6, save: { key: "reflex", dc: 20 }, each: true });
		expect(NATURES_FURY.fog.some((entry) => entry.dice === 4)).toBe(false);
		expect(furyIntensity("rainSnow", "flashFlood").dice).toBeNull();
		expect(NATURES_FURY.landslide.map((entry) => entry.dice)).toEqual([1, 2, 3, 4]);
	});

	it("rolls whether a condition worsens halfway through", () => {
		const storm = furyIntensity("rainSnow", "storm");
		expect(furyWorsens(storm, 1)).toBe("hurricane");
		expect(furyWorsens(storm, 2)).toBe("flashFlood");
		expect(furyWorsens(storm, 2, { snow: true })).toBe("flashFreeze");
		expect(furyWorsens(storm, 1, { snow: true })).toBe("blizzard");
		expect(furyWorsens(storm, 3)).toBeNull();
		expect(furyWorsens(furyIntensity("rainSnow", "hurricane"), 4)).toBe("flashFlood");
		expect(furyWorsens(furyIntensity("fog", "dense"), 1)).toBeNull();
	});

	it("offers a severe wind's dust storm or tornado, and a storm's rain or snow (M137, p404)", () => {
		const severe = furyIntensity("wind", "severe");
		expect(furyWorsenChoices(severe, 1)).toEqual(["dustStorm", "tornado"]);
		expect(furyWorsenChoices(severe, 2)).toEqual([]);
		expect(furyIntensity("wind", "tornado")).toBeTruthy();
		const storm = furyIntensity("rainSnow", "storm");
		expect(furyWorsenChoices(storm, 1)).toEqual(["hurricane", "blizzard"]);
		expect(furyWorsenChoices(storm, 1, { snow: false })).toEqual(["hurricane"]);
		expect(furyWorsenChoices(storm, 2, { snow: true })).toEqual(["flashFreeze"]);
		// Every key a worsening may bring is an intensity of its own.
		for (const [kind, rows] of Object.entries(NATURES_FURY)) {
			for (const entry of rows.flatMap((row) => row.worsen ?? [])) {
				for (const key of [entry.to, ...(entry.or ?? [])]) expect(furyIntensity(kind, key), `${kind}.${key}`).toBeTruthy();
			}
		}
	});

	it("says what a save does against each intensity", () => {
		const tremor = furyIntensity("earthquake", "tremor");
		expect(furyOutcome(tremor, false)).toEqual({ damage: true, half: false, condition: true });
		expect(furyOutcome(tremor, true)).toEqual({ damage: false, half: false, condition: false });
		const bury = furyIntensity("landslide", "directBury");
		expect(furyOutcome(bury, true)).toEqual({ damage: true, half: true, condition: true });
		const strike = furyIntensity("lightning", "near");
		expect(furyOutcome(strike, true)).toEqual({ damage: true, half: false, condition: false });
		expect(furyOutcome(furyIntensity("lightning", "local"), null)).toEqual({ damage: true, half: false, condition: false });
		expect(furyOutcome(furyIntensity("wind", "strong"), false)).toEqual({ damage: false, half: false, condition: true });
	});
});

describe("the other events (p401–406)", () => {
	it("endangers bystanders and lowers their Tier", () => {
		expect(bystanders({ dice: 2, lower: 1 })).toEqual({ tier: 3, perDie: 5, total: 3 });
		expect(bystanders({ dice: 0, lower: 5 }).tier).toBe(1);
	});

	it("sends an assassin of the dice's Tier", () => {
		expect(assassinTier(2)).toBe(2);
		expect(assassinTier(9)).toBe(5);
	});

	it("builds Mistaken Identity's and Undesired Attention's Complex Task", () => {
		expect(eventTask({ dice: 2, threatLevel: 2 })).toEqual({ challenges: 3, dc: 12, step: 2, dcs: [12, 14, 16] });
		expect(eventTask({ dice: 7, threatLevel: 5 }).challenges).toBe(5);
		expect(eventTask({ dice: 1, threatLevel: 2, retries: 1 }).dcs).toEqual([17, 19]);
		expect(undesiredExposure(2)).toEqual({ reputation: 6, netWorth: 300000 });
	});

	it("bars the last check and one used for half the Challenges", () => {
		expect(attentionLimits([], 4)).toEqual({ last: null, spent: [] });
		expect(attentionLimits(["bluff.deception", "impress.persuasion", "bluff.deception"], 4)).toEqual({ last: "bluff.deception", spent: ["bluff.deception"] });
		expect(attentionLimits(["bluff.deception"], 3).spent).toEqual([]);
	});

	it("prices responsibilities, rivals, shoddy items, chases, combats and thieves", () => {
		expect(responsibility({ scenes: 0, hunters: 3 })).toMatchObject({ scenes: 1, hunters: 3, tier: 2, hunterTier: 3 });
		expect(rivalApproach(3)).toEqual({ tier: 3, contact: "confederate", reputation: 3, netWorth: 150000 });
		expect(shoddyItem(2)).toEqual({ error: 4, worthless: false });
		expect(shoddyItem(4)).toEqual({ error: 0, worthless: true });
		expect(shoddyError(0)).toBe(0);
		expect(surprise({ count: 2, raise: 1 })).toEqual({ leaders: 2, leaderTier: 3, followers: "1d4", followerTier: 2, total: 3 });
		expect(surprise({ count: 0 }).leaders).toBe(1);
		expect(thief({ tier: 1, items: 2, caliber: 1 })).toEqual({ tier: 4, items: 5, caliber: 3, total: 4 });
		expect(thief({ tier: 4 }).tier).toBe(5);
	});

	it("holds a team under review to a lower Caliber and harder Accomplishment checks", () => {
		expect(reviewCaliber(5, 2)).toBe(3);
		expect(reviewCaliber(4, 4)).toBe(2);
		expect(reviewCaliber(1, 3)).toBe(1);
		expect(reviewCaliber(4, 0)).toBe(4);
		expect(reviewAccomplishment(3)).toEqual({ modifier: -6, error: 3 });
		expect(reviewProgress({ dice: 2, streak: 1 }, "met")).toEqual({ dice: 2, streak: 2, ended: true });
		expect(reviewProgress({ dice: 2, streak: 1 }, "failed")).toEqual({ dice: 2, streak: 0, ended: false });
	});

	it("raises each manhunt after a violent escape", () => {
		expect(wantedWave(0)).toEqual({ tier: 2, wave: 1, shoots: false });
		expect(wantedWave(1)).toEqual({ tier: 3, wave: 2, shoots: true });
		expect(wantedWave(5).tier).toBe(5);
		expect(springPrice(false)).toEqual({ reputation: 10, netWorth: 1000000 });
		expect(springPrice(true)).toEqual({ reputation: 20, netWorth: 2000000 });
		expect(wantedIncident(2)).toBe("citywide");
		expect(wantedIncident(0)).toBeNull();
	});
});

describe("event triggers (p401–406)", () => {
	it("matches the errors that trigger an event", () => {
		expect(errorMatches({ skill: "streetwise", check: "bribe" }, ERROR_TRIGGERS.markedForDeath)).toBe(true);
		expect(errorMatches({ skill: "streetwise", check: "haggle" }, ERROR_TRIGGERS.markedForDeath)).toBe(false);
		expect(errorMatches({ skill: "impress", check: "seduction" }, ERROR_TRIGGERS.mistakenIdentity)).toBe(true);
	});

	it("adds up exposure, by the objectives it broke", () => {
		const charges = [{ group: "noise", reputation: 2 }, { group: "honorCode", reputation: 6 }, { group: "anonymity", netWorth: 200000 }];
		expect(exposureTotal(charges)).toEqual({ reputation: 8, netWorth: 200000 });
		expect(exposureTotal(charges, EXPOSURE_TRIGGERS.undesiredAttention.groups)).toEqual({ reputation: 2, netWorth: 200000 });
		expect(exposureReaches({ reputation: 2, netWorth: 200000 }, EXPOSURE_TRIGGERS.undesiredAttention)).toBe(true);
		expect(exposureReaches({ reputation: 3, netWorth: 0 }, EXPOSURE_TRIGGERS.undesiredAttention)).toBe(false);
	});
});
