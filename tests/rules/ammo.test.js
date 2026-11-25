/**
 * Ammunition in play (module/rules/ammo.js): codes p225 and p321, stockpiles
 * and special ammunition p322–323, Table 4.81 p318, the Reload action p361.
 */
import { describe, expect, it } from "vitest";
import {
	AMMO_KINDS,
	ammoAp,
	ammoColumns,
	ammoKind,
	ammoState,
	blankFraction,
	cartridgeOf,
	chosenAmmo,
	fireShots,
	loadDamage,
	matchGradeBonus,
	reload,
	rockSalt,
	scaledIncrement,
	shotDamage,
	sourceShots,
	stockpileReloads,
	unload
} from "../../module/rules/ammo.js";

const rifle = { code: "30M5", shots: 30, type: "magazine", reloads: 5 };

describe("chosenAmmo", () => {
	it("takes the chosen code, falling back to the first", () => {
		const options = [{ ...rifle, code: "20M8" }, rifle];
		expect(chosenAmmo(options, 1)).toBe(rifle);
		expect(chosenAmmo(options, 5)).toBe(options[0]);
		expect(chosenAmmo([], 0)).toBeNull();
	});
});

describe("ammoState", () => {
	it("reads nothing stored as a full weapon and stockpile", () => {
		expect(ammoState(rifle)).toEqual({ tracked: true, code: "30M5", feed: "magazine", capacity: 30, loaded: 30, reloads: 5, partials: [] });
	});

	it("keeps the stored counts, held to what the weapon holds", () => {
		expect(ammoState(rifle, { shots: 12, reloads: 2, partials: [7, 0, 40] })).toMatchObject({ loaded: 12, reloads: 2, partials: [7, 30] });
		expect(ammoState(rifle, { shots: 45, reloads: -1 })).toMatchObject({ loaded: 30, reloads: 0 });
	});

	it("doesn't track a weapon with no ammo code", () => {
		expect(ammoState(null)).toMatchObject({ tracked: false, capacity: 0 });
	});
});

describe("stockpiles", () => {
	it("gives each stockpile the code's reloads", () => {
		expect(stockpileReloads(rifle, 2)).toBe(10);
		expect(stockpileReloads(null, 2)).toBe(0);
	});

	it("counts the shots left in a stockpile", () => {
		expect(sourceShots({ feed: "magazine", capacity: 30 }, { reloads: 2, partials: [7] })).toBe(67);
		expect(sourceShots({ feed: "supply", capacity: 6 }, { reloads: 20, partials: [] })).toBe(20);
	});
});

describe("fireShots", () => {
	it("takes the shots out and says whether there were enough", () => {
		expect(fireShots(30, 3)).toEqual({ loaded: 27, enough: true });
		expect(fireShots(2, 3)).toEqual({ loaded: 0, enough: false });
	});
});

describe("unload", () => {
	it("keeps what comes out of a weapon", () => {
		expect(unload({ feed: "magazine", capacity: 30, loaded: 12 }, { reloads: 1, partials: [] })).toEqual({ reloads: 1, partials: [12] });
		expect(unload({ feed: "magazine", capacity: 30, loaded: 30 }, { reloads: 1, partials: [] })).toEqual({ reloads: 2, partials: [] });
		expect(unload({ feed: "supply", capacity: 6, loaded: 4 }, { reloads: 10, partials: [] })).toEqual({ reloads: 14, partials: [] });
		expect(unload({ feed: "magazine", capacity: 30, loaded: 0 }, { reloads: 1, partials: [] })).toEqual({ reloads: 1, partials: [] });
	});
});

describe("reload (p361)", () => {
	const magazine = { feed: "magazine", capacity: 30 };

	it("swaps in a full magazine and keeps the one taken out", () => {
		expect(reload({ ...magazine, loaded: 4, from: { reloads: 5, partials: [] } }))
			.toEqual({ loaded: 30, from: { reloads: 4, partials: [4] }, current: null });
	});

	it("loads the fullest part-used magazine once the full ones are gone", () => {
		expect(reload({ ...magazine, loaded: 0, from: { reloads: 0, partials: [4, 12] } }))
			.toEqual({ loaded: 12, from: { reloads: 0, partials: [4] }, current: null });
		expect(reload({ ...magazine, loaded: 12, from: { reloads: 0, partials: [4] } })).toBeNull();
	});

	it("loads up to 3 loose shots into a single-fed weapon", () => {
		const supply = { feed: "supply", capacity: 6 };
		expect(reload({ ...supply, loaded: 0, from: { reloads: 36, partials: [] } })).toMatchObject({ loaded: 3, from: { reloads: 33 } });
		expect(reload({ ...supply, loaded: 5, from: { reloads: 36, partials: [] } })).toMatchObject({ loaded: 6, from: { reloads: 35 } });
		expect(reload({ ...supply, loaded: 0, from: { reloads: 2, partials: [] } })).toMatchObject({ loaded: 2, from: { reloads: 0 } });
	});

	it("takes out a different ammunition first, keeping it", () => {
		expect(reload({ ...magazine, loaded: 9, from: { reloads: 1, partials: [] }, current: { reloads: 2, partials: [] } }))
			.toEqual({ loaded: 30, from: { reloads: 0, partials: [] }, current: { reloads: 2, partials: [9] } });
		expect(reload({ feed: "supply", capacity: 6, loaded: 4, from: { reloads: 10, partials: [] }, current: { reloads: 0, partials: [] } }))
			.toMatchObject({ loaded: 3, from: { reloads: 7 }, current: { reloads: 4 } });
	});

	it("does nothing when the weapon is full or nothing's left", () => {
		expect(reload({ ...magazine, loaded: 30, from: { reloads: 5, partials: [] } })).toBeNull();
		expect(reload({ ...magazine, loaded: 0, from: { reloads: 0, partials: [] } })).toBeNull();
		expect(reload({ feed: "supply", capacity: 6, loaded: 1, from: { reloads: 0, partials: [] } })).toBeNull();
	});
});

describe("ammoKind", () => {
	it("reads the kind and load from the ammunition's name", () => {
		expect(ammoKind("Armor-piercing")).toEqual({ kind: "armorPiercing", load: "" });
		expect(ammoKind("Armor-piercing incendiary")).toEqual({ kind: "api", load: "" });
		expect(ammoKind("APDS ammo (Cannon, 105mm)").kind).toBe("apds");
		expect(ammoKind("Sabot", "any shotgun").kind).toBe("sabotShell");
		expect(ammoKind("Sabot (Machine gun, heavy)", "Machine gun, heavy").kind).toBe("sabotBullet");
		expect(ammoKind("Shot, non-lethal").kind).toBe("nonLethal");
		expect(ammoKind("Shot").kind).toBe("shot");
		expect(ammoKind("JHP, hot-loaded (Machine gun, heavy)")).toEqual({ kind: "jhp", load: "hot" });
		expect(ammoKind("Frangible, subsonic")).toEqual({ kind: "frangible", load: "subsonic" });
		expect(ammoKind("40mm HEAT").kind).toBe("heat");
		expect(ammoKind("Tear gas ammo (Grenade launcher, 40mm)").kind).toBe("gas");
		expect(ammoKind("Full metal jacket (FMJ)").kind).toBe("standard");
	});

	it("knows every kind it reads", () => {
		for (const name of ["Blank", "Flechette", "Tracer", "Rock salt", "Match grade", "40mm smoke", "Low-explosive (×4)", "40mm beehive"]) {
			expect(AMMO_KINDS[ammoKind(name).kind], name).toBeDefined();
		}
	});
});

describe("Table 4.81 (p318)", () => {
	it("finds a weapon's cartridge however the name spells it", () => {
		expect(cartridgeOf("Glock 17, 9mm P")).toBe("9mmP");
		expect(cartridgeOf("Glock 31, .357 SiG")).toBe(".357 SIG");
		expect(cartridgeOf("H&K P7, 40 S&W")).toBe(".40 S&W");
		expect(cartridgeOf("Ruger Super Redhawk, .454 Casull")).toBe(".454 Casull");
		expect(cartridgeOf("Colt M1911A1, .45 ACP")).toBe(".45 ACP");
		expect(cartridgeOf("Distinject Model 35, 13mm dart")).toBeNull();
	});

	it("gives hot-loaded and subsonic damage, or keeps the weapon's", () => {
		expect(loadDamage("hot", "9mmP")).toEqual({ damage: "1d12 (AP 1)", allowed: true });
		expect(loadDamage("subsonic", "9mmP")).toEqual({ damage: "1d10", allowed: true });
		expect(loadDamage("subsonic", ".45 ACP")).toEqual({ damage: null, allowed: true });
		expect(loadDamage("subsonic", ".25 ACP")).toEqual({ damage: null, allowed: false });
		expect(loadDamage("hot", null)).toEqual({ damage: null, allowed: false });
		expect(loadDamage("", null)).toEqual({ damage: null, allowed: true });
	});
});

describe("special ammunition (p322–323)", () => {
	it("gives, adds to or takes away armor-piercing", () => {
		expect(ammoAp(null, AMMO_KINDS.armorPiercing)).toBe(3);
		expect(ammoAp(4, AMMO_KINDS.armorPiercing)).toBe(6);
		expect(ammoAp(4, AMMO_KINDS.sabotBullet)).toBe(9);
		expect(ammoAp(4, AMMO_KINDS.jhp)).toBeNull();
		expect(ammoAp(2, AMMO_KINDS.standard)).toBe(2);
	});

	it("gives armor-piercing incendiary no armor-piercing of its own (p322; Q17)", () => {
		expect(ammoAp(null, AMMO_KINDS.api)).toBeNull();
		expect(ammoAp(4, AMMO_KINDS.api)).toBe(4);
	});

	it("scales a blank's damage with distance", () => {
		expect([0, 5, 10, 15].map(blankFraction)).toEqual([1, 0.5, 0.25, 0]);
	});

	it("drops shot's dice after the second increment", () => {
		expect([1, 2, 3, 4, 5].map((increments) => shotDamage("5d4", increments))).toEqual(["5d4", "5d4", "4d4", "3d4", "2d4"]);
		expect(shotDamage("2d4+1", 6)).toBe("1d4+1");
	});

	it("makes rock salt lethal up close", () => {
		expect(rockSalt(10)).toEqual({ types: ["lethal"], stress: "1d10" });
		expect(rockSalt(15)).toEqual({ types: ["subdual"], stress: "1d6" });
	});

	it("changes the range increment", () => {
		expect(scaledIncrement(25, 1.5)).toBe(40);
		expect(scaledIncrement(45, 0.5)).toBe(22);
		expect(scaledIncrement(null, 1.5)).toBeNull();
	});

	it("takes a launcher round's own columns", () => {
		expect(ammoColumns({ damage: "3d10 (AP 30)", errorThreat: "—/19–20", qualities: "BLS (10 ft.)" }))
			.toEqual({ damage: "3d10 (AP 30)", errorThreat: "—/19–20", qualities: "BLS (10 ft.)" });
		expect(ammoColumns({ damage: "", errorThreat: "—/—", qualities: "" })).toEqual({ damage: null, errorThreat: null, qualities: null });
		expect(ammoColumns({ damage: "per contagion" }).damage).toBeNull();
	});

	it("gives match grade's calculated shot the Wisdom modifier", () => {
		const shot = { calculated: true, aim: true, brace: true, action: "standardAttack", wisMod: 3 };
		expect(matchGradeBonus(shot)).toBe(3);
		expect(matchGradeBonus({ ...shot, brace: false })).toBe(0);
		expect(matchGradeBonus({ ...shot, wisMod: -1 })).toBe(0);
	});
});
