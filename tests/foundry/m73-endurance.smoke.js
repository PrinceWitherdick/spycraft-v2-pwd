/**
 * M73: rage, fatigue and pushing through. A berserker rage's end and the exhaustion after it (p185–186), Mental Leap
 * (p80–81), Guts (p176), Must Complete the Mission (p69), Hard-Wired (p39) and Death Ride's toll (p194).
 */
import { defaultCheck } from "../../module/actions/check.js";
import { endDramaticScene, startDramaticScene } from "../../module/actions/dramatic.js";
import { GUTS_RETURN_FLAG } from "../../module/actions/endurance.js";
import { hasCondition, statusEffectsOf } from "../../module/actions/conditions.js";
import { ruleButtons, useFeatAction } from "../../module/actions/feat-rules.js";
import { saveSeason } from "../../module/actions/campaign.js";
import { abilityKey } from "../../module/rules/classes.js";
import { optionPickKey } from "../../module/rules/feat-rules.js";
import { SKILLS } from "../../module/config.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { SLOW, advanceClock, fillNext, giveFeats, loc, makePlayer, newMessage, setting } from "./helpers.js";
import { effectLength } from "../../module/foundry-compat.js";

/**
 * An agent with levels in one compendium class, options picked for its abilities, and feats.
 * @param {object} [input]
 * @returns {Promise<Actor>}
 */
async function classAgent({ name = "Soldier", levels = 1, picks = [], feats = [], data = {} } = {}) {
	const agent = await makeActor("agent", data);
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability, option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	if (feats.length) await giveFeats(agent, feats);
	await waitFor(() => agent.system.careerLevel === levels, { message: `Career Level ${levels}` });
	return agent;
}

/** The agent's action rule with this key, once their rules hold it. */
const actionKeyed = (agent, key) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.key === key), { message: `the ${key} action` });

/** The rounds an actor's status was given, as its effect holds them (v14 shows them in seconds outside a fight). */
const roundsOf = (actor, id) => effectLength(statusEffectsOf(actor, id)[0])?.value ?? null;

describe("M73 rage, fatigue and pushing through", () => {
	it("calming a berserker rage leaves a minute of exhaustion for each round it lasted (Berserker Basics, p185)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Berserker Basics"]);
		const rage = await actionKeyed(agent, "rage");
		const calm = await actionKeyed(agent, "calm");
		// The calm button shows only while enraged.
		expect(ruleButtons(agent, agent.system.rules).some((button) => button.ref === calm.ref)).toBe(false);
		expect(await useFeatAction(agent, rage.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("enraged"), { message: "the rage" });
		expect(statusEffectsOf(agent, "enraged")[0].getFlag(SYSTEM_ID, "after")).toEqual({ status: "exhausted", per: 10 });
		await waitFor(() => ruleButtons(agent, agent.system.rules).some((button) => button.ref === calm.ref), { message: "the calm button" });
		// Three rounds of rage by the clock.
		await advanceClock(18);
		const count = game.messages.size;
		expect(await useFeatAction(agent, calm.ref)).toBe(true);
		await waitFor(() => !agent.statuses.has("enraged") && agent.statuses.has("exhausted"), { message: "the rage's end and exhaustion" });
		expect(roundsOf(agent, "exhausted")).toBe(30);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.conditions.exhausted")), "the aftermath note");
	}, SLOW);

	it("a Berserker Supremacy rage ends for free and leaves fatigue instead (p186)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Berserker Basics", "Berserker Mastery", "Berserker Supremacy"]);
		const rage = await actionKeyed(agent, "rage");
		expect(await useFeatAction(agent, rage.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("enraged"), { message: "the rage" });
		const calm = await actionKeyed(agent, "calm");
		expect(calm.time).toBe("free");
		expect(await useFeatAction(agent, calm.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("fatigued"), { message: "fatigue" });
		expect(agent.statuses.has("exhausted")).toBe(false);
		expect(roundsOf(agent, "fatigued")).toBe(10);
	}, SLOW);

	it("a rage that runs out with the scene still exhausts (p185, p343)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Berserker Basics"]);
		const rage = await actionKeyed(agent, "rage");
		expect(await useFeatAction(agent, rage.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("enraged"), { message: "the rage" });
		await agent.deleteEmbeddedDocuments("ActiveEffect", statusEffectsOf(agent, "enraged").map((effect) => effect.id));
		await waitFor(() => agent.statuses.has("exhausted"), { message: "exhaustion" });
	}, SLOW);

	it("Mental Leap raises the picked score by the starting dice, then exhausts for twice the rounds (p80–81)", async () => {
		const agent = await classAgent({ name: "Schemer" });
		const leap = await actionKeyed(agent, "mentalLeap");
		const int = agent.system.attributes.int.value;
		fillNext({ choice: "int" });
		expect(await useFeatAction(agent, leap.ref)).toBe(true);
		await waitFor(() => agent.system.attributes.int.value === int + leap.value, { message: "the raised Int" });
		expect(leap.value > 0, "a raise by the starting dice").toBe(true);
		expect(roundsOf(agent, "mentalLeap")).toBe(10);
		await advanceClock(24);
		const end = await actionKeyed(agent, "endLeap");
		expect(await useFeatAction(agent, end.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("exhausted") && agent.system.attributes.int.value === int, { message: "the end and exhaustion" });
		expect(roundsOf(agent, "exhausted")).toBe(8);
	}, SLOW);

	it("Guts shrugs off fatigued's toll on the scores (p176)", async () => {
		const plain = await makeActor("agent");
		const tough = await makeActor("agent");
		await giveFeats(tough, ["Guts"]);
		await waitFor(() => tough.system.featEffects?.shrugFatigue, { message: "Guts' effects" });
		expect(tough.system.featEffects.ouchDie).toBe(10);
		const str = plain.system.attributes.str.value;
		await plain.toggleStatusEffect("fatigued", { active: true });
		await tough.toggleStatusEffect("fatigued", { active: true });
		await waitFor(() => plain.system.attributes.str.value === str - 2, { message: "fatigue's −2" });
		await waitFor(() => tough.statuses.has("fatigued"), { message: "fatigued" });
		expect(tough.system.attributes.str.value).toBe(str);
		expect(tough.system.conditionEffects.noRun).toBe(true);
	}, SLOW);

	it("Guts brings a dead agent back 2d10 rounds into the next dramatic scene, under revolving door (p176, p410)", async () => {
		const season = setting("campaign");
		await saveSeason({ qualities: ["revolvingDoor"], year: null });
		try {
			const user = await makePlayer();
			const agent = await classAgent({ feats: ["Guts"], data: { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } } });
			await waitFor(() => agent.system.featEffects?.gutsReturn, { message: "Guts' return" });
			await agent.toggleStatusEffect("dead", { active: true });
			fillNext({ choice: "scripted" });
			expect(await startDramaticScene()).toBe(true);
			const plan = await waitFor(() => agent.getFlag(SYSTEM_ID, GUTS_RETURN_FLAG), { message: "the return set" });
			expect(plan.rounds >= 2 && plan.rounds <= 20).toBe(true);
			answerDialog(() => "yes");
			await advanceClock(plan.rounds * 6);
			await waitFor(() => !agent.statuses.has("dead"), { message: "the agent back" });
			expect(agent.getFlag(SYSTEM_ID, GUTS_RETURN_FLAG)).toBeFalsy();
		} finally {
			await endDramaticScene();
			await saveSeason(season ?? { qualities: [], year: null });
		}
	}, SLOW);

	it("the Cleaner stays conscious while dying (Must Complete the Mission, p69)", async () => {
		const cleaner = await classAgent({ name: "Cleaner", levels: 8 });
		await waitFor(() => cleaner.system.featEffects?.consciousAtZero, { message: "the ability" });
		await cleaner.toggleStatusEffect("dying", { active: true });
		await waitFor(() => cleaner.statuses.has("dying"), { message: "dying" });
		expect(hasCondition(cleaner, "unconscious")).toBe(false);
		expect(cleaner.system.conditionEffects.noActions).toBe(false);
		const other = await makeActor("agent");
		await other.toggleStatusEffect("dying", { active: true });
		await waitFor(() => hasCondition(other, "unconscious"), { message: "another agent knocked out" });
	}, SLOW);

	it("Hard-Wired's skills are picked on the class sheet, and their checks ignore fatigue and attribute damage (p39)", async () => {
		const madSkillz = abilityKey("Mad Skillz");
		const agent = await classAgent({ name: "Hacker", levels: 6, picks: [[madSkillz, "hardWired"]] });
		const cls = agent.items.find((item) => item.type === "class");
		const sheet = await renderSheet(cls);
		const select = await waitFor(() => sheet.element.querySelector(`select[name^="optionPicks."][name$=".hardWired.0"]`), { message: "Hard-Wired's skill picks" });
		expect([...select.options].map((option) => option.value).filter(Boolean)).toEqual([...cls.system.classSkills]);
		await sheet.close();
		await cls.update({ "system.picks": [{ ability: madSkillz, option: "hardWired" }, ...["computers", "security", "electronics"].map((skill) => ({ ability: optionPickKey(madSkillz, "hardWired"), option: skill }))] });
		await agent.update({ "system.attributeDamage.int.temporary": 4 });
		await agent.toggleStatusEffect("fatigued", { active: true });
		await waitFor(() => agent.system.attributes.int.mod < agent.system.attributes.int.steadyMod, { message: "the damaged Int" });
		const computers = defaultCheck(agent, "computers", null, SKILLS.computers.attributes[0]);
		const notice = defaultCheck(agent, "notice", null, SKILLS.notice.attributes[0]);
		const attributeLine = (check) => check.modifiers?.find((entry) => entry.label === "attribute")?.value ?? 0;
		expect(attributeLine(computers), "a Hard-Wired skill").toBe(agent.system.attributes.int.steadyMod);
		expect(attributeLine(notice), "another skill").toBe(agent.system.attributes[SKILLS.notice.attributes[0]].mod);
	}, SLOW);

	it("Death Ride's toll comes once the car stops (p194)", async () => {
		const driver = await makeActor("agent", { prototypeToken: { actorLink: true } });
		await giveFeats(driver, ["Death Ride"]);
		const car = await makeActor("vehicle", { name: "Smoke death ride", system: { size: "L", mph: "60/120", accelerationTurning: "10/20", defenseSave: "10/+2", moving: true, speed: 40, driver: driver.uuid } });
		await waitFor(() => driver.system.featEffects?.rideOn, { message: "the ride on" });
		await driver.update({ "system.vitality.damage": driver.system.vitality.max, "system.wounds.damage": driver.system.wounds.max + 3 });
		await waitFor(() => driver.system.wounds.value === -3, { message: "the wounds" });
		expect(driver.statuses.has("dying")).toBe(false);
		const count = game.messages.size;
		await car.update({ "system.moving": false });
		await waitFor(() => driver.statuses.has("dying"), { message: "the toll" });
		await newMessage(count, (message) => message.content.includes(car.name), "the toll's note");
	}, SLOW);
});
