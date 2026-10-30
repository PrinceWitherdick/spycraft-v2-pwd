/**
 * M61, the Intel Phase and the people you know: class abilities' temporary feats for the mission (p31, p173), Armor
 * Use's free armor (p51), helpers called in (p48), NPCs who start friendlier (p33, p39, p44, p87), new contacts
 * (p44) and the Strategy change in a manhunt (p48).
 */
import { conflictAction, getConflict, sideStrategies } from "../../module/actions/conflict.js";
import { setDisposition } from "../../module/actions/disposition.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { pause, setSetting, setting, SLOW } from "./helpers.js";

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names and option keys.
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent");
	const [cls] = await giveItems(agent, "classes", name);
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/** The agent's action rule with this field, once their rules hold it. */
const actionWith = (agent, field) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule[field]), { message: `the ${field} action` });

/** Move a period counter on, as a new scene or mission does. */
const nextCount = (key) => setSetting(key, (Number(setting(key)) || 1) + 1);

/** The companions an actor called in. */
const calledBy = (agent) => game.actors.filter((actor) => actor.getFlag(SYSTEM_ID, "companion")?.owner === agent.uuid);

describe("m61-intel", () => {
	it("a Faceman's Smooth Operator takes a temporary Style feat for the mission (p31, p173)", async () => {
		const agent = await classAgent("Faceman", 6);
		const action = await actionWith(agent, "temporaryFeat");
		expect(action.temporaryFeat.tree).toBe("style");
		expect(action.uses).toEqual({ per: "mission", max: 1 });
		// The prompt's default answer takes the first feat offered.
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const feat = await waitFor(() => agent.items.find((item) => item.type === "feat" && item.flags?.[SYSTEM_ID]?.lent), { message: "the feat" });
		expect(feat.system.tree).toBe("style");
		expect(feat.system.held).toBe("temporary");
		expect(feat.system.waived, "its prerequisites still count").toBe(false);
		const { per, until, source } = feat.flags[SYSTEM_ID].lent;
		expect([per, until, source]).toEqual(["mission", String(setting("missionCount")), "Smooth Operator"]);
		expect(await useFeatAction(agent, action.ref), "once a mission").toBe(false);
		await nextCount("missionCount");
		await waitFor(() => !agent.items.has(feat.id), { message: "the feat cleared as the mission ends" });
	}, SLOW);

	it("a Soldier's Armor Use hands out Caliber I armor as mission gear (p51)", async () => {
		const agent = await classAgent("Soldier", 4);
		const action = await actionWith(agent, "freePick");
		expect([action.freePick.pack, action.freePick.kind, action.freePick.maxCaliber]).toEqual(["armor", "armor", 1]);
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const armor = await waitFor(() => agent.items.find((item) => item.type === "armor"), { message: "the armor" });
		expect(armor.system.caliber).toBe(1);
		expect(armor.system.pick.source, "mission gear that goes back").toBe("origin");
		expect(await useFeatAction(agent, action.ref), "once a mission").toBe(false);
	}, SLOW);

	it("Friends on the Force calls in police officers who stay until the next scene ends (p48)", async () => {
		const agent = await classAgent("Sleuth", 5, [["It's Elementary", "friendsOnTheForce"]]);
		const action = await actionWith(agent, "callIn");
		expect(action.max, "the starting action dice").toBeGreaterThan(0);
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const [officers] = await waitFor(() => (calledBy(agent).length ? calledBy(agent) : null), { message: "the officers" });
		expect(officers.system.tier).toBe(2);
		expect(officers.system.crowd).toBe(action.max);
		const flag = officers.getFlag(SYSTEM_ID, "companion");
		expect([flag.kind, flag.lasts, flag.leavesHurt]).toEqual(["ability", "nextScene", true]);
		expect(officers.name).toBe("Police Officer");
		await nextCount("sceneCount");
		expect(game.actors.has(officers.id), "staying into the next scene").toBe(true);
		await nextCount("sceneCount");
		await waitFor(() => !game.actors.has(officers.id), { message: "gone as the next scene ends" });
	}, SLOW);

	it("an NPC in the agent's field starts a grade friendlier (Hacker Culture, p39)", async () => {
		const agent = await makeActor("agent");
		await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Culture", type: "feat",
			system: { waived: true, rules: [{ id: "f", kind: "effect", key: "friendlyStart", value: [{ skill: "computers", ranks: 8, focus: { skill: "science", focus: "Mathematics" } }] }] }
		}]);
		const coder = await makeActor("npc", { system: { threatLevel: 5, skilled: [{ skill: "computers", grade: 10, focus: "" }, { skill: "science", grade: 4, focus: "Mathematics" }] } });
		const clerk = await makeActor("npc");
		await waitFor(() => coder.system.skills.computers.ranks >= 8, { message: `computers ranks ${coder.system.skills.computers.ranks}` });
		await waitFor(() => coder.system.dispositionToward(agent.id) === "intrigued", { message: coder.system.dispositionToward(agent.id) });
		expect(clerk.system.dispositionToward(agent.id)).toBe("neutral");
		// A shift counts from there: one grade up is Friendly.
		await setDisposition(coder, agent.id, "friendly");
		await waitFor(() => coder.system.dispositions.find((entry) => entry.actor === agent.id)?.grade === "friendly", { message: "the shift" });
	});

	it("Schmooze adds an associate-grade contact to the Dossier, once (p44)", async () => {
		const agent = await classAgent("Scientist", 5, [["Research Project", "schmooze"]]);
		const action = await actionWith(agent, "contact");
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const contact = await waitFor(() => agent.items.find((item) => item.type === "contact"), { message: "the contact" });
		expect(contact.system.base).toBe("associate");
		expect(contact.flags[SYSTEM_ID].grantedBy).toBe(action.ref);
		contact.sheet?.close();
		await pause(100);
		expect(await useFeatAction(agent, action.ref), "only one").toBe(false);
	});

	it("The Game is Afoot makes both sides of a manhunt change Strategy (p48)", async () => {
		const sleuth = await classAgent("Sleuth", 5, [["It's Elementary", "theGameIsAfoot"]]);
		const quarry = await makeActor("agent");
		const action = await actionWith(sleuth, "conflictMove");
		expect(action.conflict).toBe("manhunt");
		const answer = await game.system.api.startConflict({ type: "manhunt", name: "Smoke manhunt", sides: { a: { actors: [sleuth.uuid] }, b: { actors: [quarry.uuid] } } });
		const manhunt = getConflict(answer.id);
		const first = (key) => sideStrategies(manhunt, key).find((option) => option.met !== false)?.strategy.key;
		const all = foundry.utils.deepClone(setting("conflicts"));
		all[manhunt.id] = { ...all[manhunt.id], previous: { a: first("a"), b: first("b") }, step: "choose", picked: {} };
		await setSetting("conflicts", all);
		expect(await useFeatAction(sleuth, action.ref)).toBe(true);
		await waitFor(() => getConflict(manhunt.id)?.locks?.a === "different" && getConflict(manhunt.id)?.locks?.b === "different", { message: "both sides locked" });
		await conflictAction("end", { id: manhunt.id, winner: "a" });
	}, SLOW);
});
