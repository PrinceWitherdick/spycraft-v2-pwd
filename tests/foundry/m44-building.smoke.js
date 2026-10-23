/**
 * M44, building: a Contacts feat's button adds its favored associate to the Dossier once (p203–207); feats lent to
 * the team for a session and gone when it ends (Professor, p43); Fire Team's feats for the holder's side as a fight
 * starts, gone with the fight (p73); and a feat a class ability names for an option taking it as it's added (CSI, p72).
 */
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import { fight, giveFeats, releaseTargets, setSetting, setting, tokenOf, tokensDrawn, viewScene, warningKeys } from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** An actor's feats lent to it, by name. */
const lentFeats = (actor) => actor.items.filter((item) => item.type === "feat" && item.flags?.[SYSTEM_ID]?.lent).map((item) => item.name);

describe("m44-building", () => {
	it("adds a Contacts feat's associate, favored by it, once (Academic Contacts)", async () => {
		const agent = await makeActor("agent", { system: { advancement: [] } });
		await giveFeats(agent, ["Academic Contacts"]);
		const action = () => agent.system.rules.find((rule) => rule.kind === "action" && rule.contact);
		await waitFor(action, { message: "the feat's action" });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.featContactMissing"), { message: "the missing contact's warning" });
		expect(await useFeatAction(agent, action().ref)).toBe(true);
		const contact = await waitFor(() => agent.items.find((item) => item.type === "contact"), { message: "the contact" });
		contact.sheet?.close();
		expect(contact.system.base).toBe("associate");
		expect(contact.system.favored).toBe(true);
		expect(contact.system.gainedFrom).toBe("feat");
		expect(contact.flags[SYSTEM_ID].grantedBy).toBe(action().ref);
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.featContactMissing"), { message: "the warning gone" });
		stage("a second press");
		expect(await useFeatAction(agent, action().ref), "only one contact").toBe(false);
		expect(agent.items.filter((item) => item.type === "contact")).toHaveLength(1);
	});

	it("lends a Basic Skill feat to the team until the session ends (Professor)", async () => {
		releaseTargets();
		const scientist = await makeActor("agent");
		const lend = { id: "lend", kind: "action", key: "professor", label: "Lend feats", text: "Lend Basic Skill feats", uses: { per: "session", max: 1 }, max: 2, lend: { tree: "basicSkill" } };
		await scientist.createEmbeddedDocuments("Item", [{ name: "Smoke Professor", type: "feat", system: { rules: [lend] } }]);
		await giveFeats(scientist, ["Examiner"]);
		const friend = await makeActor("agent");
		await viewScene([{ actor: scientist, x: 2, y: 2, disposition: FRIENDLY }, { actor: friend, x: 4, y: 2, disposition: FRIENDLY }]);
		const rule = () => scientist.system.rules.find((entry) => entry.lend);
		await waitFor(rule, { message: "the lending action" });
		answerDialog(() => undefined);
		stage("lending");
		expect(await useFeatAction(scientist, rule().ref)).toBe(true);
		await waitFor(() => lentFeats(friend).includes("Examiner"), { message: "Examiner lent" });
		const copy = friend.items.find((item) => item.name === "Examiner");
		expect(copy.system.held).toBe("temporary");
		expect(copy.flags[SYSTEM_ID].lent.per).toBe("session");
		// The copy's rules count on the borrower.
		await waitFor(() => friend.system.rules.some((entry) => entry.name === "Examiner"), { message: "Examiner's rules on the friend" });
		expect(lentFeats(scientist)).toEqual([]);
		stage("the session ends");
		await setSetting(SETTINGS.session, setting(SETTINGS.session) + 1);
		await waitFor(() => !lentFeats(friend).length, { message: "the lent copy gone" });
	});

	it("gives the holder's side Fire Team's feats as the fight starts, and takes them with it (Fire Team)", async () => {
		releaseTargets();
		const grunt = await makeActor("agent");
		await grunt.createEmbeddedDocuments("Item", [{
			name: "Smoke Fire Team", type: "feat", system: { rules: [{ id: "basics", kind: "effect", key: "combatFeats", value: ["Autofire Basics"] }] }
		}]);
		await waitFor(() => grunt.system.featEffects?.combatFeats?.length, { message: "the effect" });
		const friend = await makeActor("agent");
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([
			{ actor: grunt, x: 2, y: 2, disposition: FRIENDLY },
			{ actor: friend, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: foe, x: 6, y: 2, disposition: HOSTILE }
		]);
		await tokensDrawn(grunt, friend, foe);
		const combat = await fight([grunt, friend, foe].map(tokenOf), [20, 15, 10]);
		stage("the fight starts");
		await combat.startCombat();
		await waitFor(() => lentFeats(grunt).includes("Autofire Basics") && lentFeats(friend).includes("Autofire Basics"), { message: "Autofire Basics lent" });
		expect(lentFeats(foe)).toEqual([]);
		await waitFor(() => friend.system.rules.some((rule) => rule.name === "Autofire Basics"), { message: "its rules in force" });
		stage("the fight ends");
		await combat.delete();
		await waitFor(() => !lentFeats(grunt).length && !lentFeats(friend).length, { message: "the lent copies gone" });
	});

	it("gives a feat a class ability names its option as it's added (CSI's Examiner)", async () => {
		// The Field Analyst's prerequisites would need a built agent, so a feat names it as CSI does.
		const agent = await makeActor("agent");
		await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke CSI", type: "feat", system: { grants: [{ type: "feat", text: "Advanced Skill Mastery", featOption: "examiner" }] }
		}]);
		await waitFor(() => agent.system.allowances.feats.options?.some((entry) => entry.name === "Advanced Skill Mastery"), { message: "CSI's named feat" });
		expect(warningKeys(agent)).toContain("spycraft.warnings.featOptionNamed");
		const [mastery] = await giveItems(agent, "feats", ["Advanced Skill Mastery"]);
		expect(agent.items.get(mastery.id).system.choice).toBe("examiner");
		expect(agent.items.get(mastery.id).system.waived).toBe(true);
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.featOptionNamed"), { message: "the warning gone" });
	});
});
