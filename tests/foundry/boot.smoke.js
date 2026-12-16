import { SYSTEM_ID, SYSTEM_PATH } from "../../module/system-id.js";
import { describe, expect, it } from "./harness.js";

const API = [
	"rules", "rollSkillCheck", "rollKnowledgeCheck", "rollAttack", "rollSave", "applyDamage", "importStatBlock",
	"openGcDice", "openGroupCheck", "openRollRequest", "openConflicts", "startConflict", "activeCampaign", "setDisposition",
	"chargeExposure", "awardMission", "importBookText", "openBookImport", "openLedger", "openCampaign",
	"grantGoalDice", "expandOrganization", "spinOffSubsidiary", "callContact"
];

const QUERIES = ["region", "suppress", "conflict", "contest", "hazard", "standOff", "changeCheck", "nextRound", "rollRequest"];

describe("boot", () => {
	it("loads the system as the GM", () => {
		expect(game.system.id).toBe(SYSTEM_ID);
		expect(game.user.isGM).toBe(true);
		expect(game.ready).toBe(true);
	});

	it("exposes the API", () => {
		for (const key of API) expect(game.system.api[key], key).toBeTruthy();
	});

	it("registers the data models and sheets", () => {
		for (const type of ["agent", "npc", "vehicle", "organization"]) expect(CONFIG.Actor.dataModels[type], type).toBeTruthy();
		expect(Object.keys(CONFIG.Item.dataModels)).toHaveLength(15);
	});

	it("replaces the status effects with the conditions", () => {
		expect(CONFIG.statusEffects.length).toBeGreaterThan(40);
		expect(CONFIG.specialStatusEffects.DEFEATED).toBe("dead");
	});

	it("makes a round 6 seconds, so rounds effects outside a fight last their time (F-292, F-323)", () => {
		expect(CONFIG.time.roundTime).toBe(6);
	});

	it("registers the queries", () => {
		for (const name of QUERIES) expect(typeof CONFIG.queries[`${SYSTEM_ID}.${name}`], name).toBe("function");
	});

	it("the GC's macro checks log no deprecation of objectsEqual (F-006)", async () => {
		const { ensureToolkitHotbar } = await import("../../module/actions/toolkit-macro.js");
		const seen = [];
		const original = console.warn;
		console.warn = (...parts) => {
			seen.push(parts.map(String).join(" "));
			return original.apply(console, parts);
		};
		try {
			await ensureToolkitHotbar();
		} finally {
			console.warn = original;
		}
		expect(seen.filter((line) => line.includes("objectsEqual"))).toEqual([]);
	});

	it("loads every compendium", () => {
		expect(game.packs.filter((pack) => pack.metadata.packageName === SYSTEM_ID)).toHaveLength(16);
	});

	it("every condition's and compendium entry's image exists", async () => {
		const images = new Set(CONFIG.statusEffects.map((effect) => effect.img));
		for (const pack of game.packs.filter((entry) => entry.metadata.packageName === SYSTEM_ID)) {
			const index = await pack.getIndex({ fields: ["img"] });
			// The system's own pictures are checked on disk by tests/packs.test.js; core's can only be checked here.
			for (const entry of index) if (entry.img && !entry.img.startsWith(`${SYSTEM_PATH}/`)) images.add(entry.img);
		}
		const missing = [];
		await Promise.all([...images].map(async (img) => {
			const response = await fetch(foundry.utils.getRoute(img), { method: "HEAD" });
			if (!response.ok) missing.push(img);
		}));
		expect(missing, "missing images").toEqual([]);
	});
});
