import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it } from "./harness.js";

const API = [
	"rules", "rollSkillCheck", "rollKnowledgeCheck", "rollAttack", "rollSave", "applyDamage", "importStatBlock",
	"openGcDice", "openGroupCheck", "openConflicts", "startConflict", "activeCampaign", "setDisposition",
	"chargeExposure", "awardMission", "importBookText", "openBookImport", "openLedger", "openCampaign",
	"grantGoalDice", "expandOrganization", "spinOffSubsidiary", "callContact"
];

const QUERIES = ["region", "suppress", "conflict", "contest", "hazard", "standOff", "changeCheck", "nextRound"];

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
		expect(Object.keys(CONFIG.Item.dataModels)).toHaveLength(14);
	});

	it("replaces the status effects with the conditions", () => {
		expect(CONFIG.statusEffects.length).toBeGreaterThan(40);
		expect(CONFIG.specialStatusEffects.DEFEATED).toBe("dead");
	});

	it("registers the queries", () => {
		for (const name of QUERIES) expect(typeof CONFIG.queries[`${SYSTEM_ID}.${name}`], name).toBe("function");
	});

	it("loads every compendium", () => {
		expect(game.packs.filter((pack) => pack.metadata.packageName === SYSTEM_ID)).toHaveLength(12);
	});
});
