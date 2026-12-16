/**
 * M107: bonus dice, free gear and team marks. Master Plan's d4s (p81) and Fortunate's d4 with the GC's (p191); Seize the
 * Moment's dice for the team and its flipped round (p84); Plan of Action's pricier errors for a teammate (p73); Eagle
 * Eye's range (p82); All According to Plan's Intelligence in the check dialog (p81); The Notebook's cut on a task card
 * (p35); Trap Door's dossier (p38); the Guide's Forage (p75); Well-Funded's cash (p200); and Lead's shared proficiency
 * (p42).
 *
 * The abilities come from their compendium classes.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { dramaticScene } from "../../module/actions/dramatic.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { cashOf } from "../../module/actions/cash.js";
import { leaveVehicle } from "../../module/actions/vehicles.js";
import { cardState } from "../../module/chat/check-card.js";
import { postTaskCard, taskState } from "../../module/chat/task-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, cardWith, clickCard, everyDie, fight, fill, fillNext, giveFeats, linked, loc, makePlayer, releaseTargets, setSetting, setting, tokenOf, viewScene,
	withDice
} from "./helpers.js";

const { FRIENDLY } = CONST.TOKEN_DISPOSITIONS;
const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names and option keys.
 * @param {object} [data]
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = [], data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's rule with this key, once their rules hold it. */
const ruleOf = (actor, key, kind = null) => waitFor(() => actor.system.rules?.find((rule) => rule.key === key && (!kind || rule.kind === kind)),
	{ timeout: 20_000, message: `the ${key} rule` });

/**
 * The bonus dice of a size an agent gained from a source: held apart, or in the pool's span list when they're the
 * pool's size (module/actions/bonus-dice.js).
 * @param {Actor} actor
 * @param {string} source
 * @returns {number}
 */
function gainedFrom(actor, source) {
	const dice = actor.system.actionDice;
	const apart = (dice.extra ?? []).filter((entry) => entry.source?.startsWith(source)).reduce((sum, entry) => sum + entry.count, 0);
	const pooled = (dice.fleeting ?? []).filter((entry) => entry.source?.startsWith(source)).reduce((sum, entry) => sum + entry.count, 0);
	return apart + pooled;
}

describe("m107 dice gear", () => {
	it("Master Plan gives the Int modifier's bonus d4s, and Fortunate a d4 and the GC one (p81, p191)", async () => {
		const schemer = await classAgent("Schemer", 8, [], { system: { attributes: { int: { base: 14 } } } });
		const plan = await ruleOf(schemer, "masterPlan", "action");
		expect(plan.bonusDice.count).toBe(2);
		expect(await useFeatAction(schemer, plan.ref)).toBe(true);
		await waitFor(() => gainedFrom(schemer, plan.name) === 2, { message: "2 bonus dice" });
		expect(usesLeftFor(schemer)(plan)).toBe(0);
		await setSetting("gcActionDice", 3);
		await giveFeats(schemer, ["Fortunate"]);
		const fortunate = await ruleOf(schemer, "fortunate", "action");
		expect(await useFeatAction(schemer, fortunate.ref)).toBe(true);
		await waitFor(() => gainedFrom(schemer, fortunate.name) === 1, { message: "Fortunate's die" });
		// The GC's is a d4 held apart for the scene, not a pool die (F-131).
		await waitFor(() => setting("gcHeldDice")?.entries?.some((entry) => entry.die === 4 && entry.count === 1 && entry.lasts === "scene"), { message: "the GC's d4" });
		expect(setting("gcActionDice"), "the GC's pool unchanged").toBe(3);
	}, SLOW);

	it("F-090: Crew Dog's die is lost on leaving the vehicle, not only at the scene's end (p193)", async () => {
		const agent = await makeActor("agent", { ...linked, name: "Smoke crew dog" });
		await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Crew Dog", type: "feat",
			system: { rules: [{ id: "die", kind: "action", key: "smokeCrewDog", text: "An extra die", label: "Extra die", time: "free", bonusDice: { die: 6, count: 1, lasts: "scene", crew: 3 } }] }
		}]);
		const rule = await ruleOf(agent, "smokeCrewDog", "action");
		const plane = await makeActor("vehicle", {
			name: "Smoke airliner",
			system: { vehicleType: "serviceAir", size: "G", occupancy: "3+100", mph: "300/500", accelerationTurning: "2/1", defenseSave: "6/+10", rangeFuel: "50/J", driver: agent.uuid }
		});
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await waitFor(() => gainedFrom(agent, rule.name) === 1, { message: "Crew Dog's die" });
		const tied = [...agent.system.actionDice.extra, ...agent.system.actionDice.fleeting].find((entry) => entry.source?.startsWith(rule.name));
		expect(tied?.vehicle, "the die tied to the airliner").toBe(plane.uuid);
		const count = game.messages.size;
		await leaveVehicle(plane, agent);
		await waitFor(() => gainedFrom(agent, rule.name) === 0, { message: "the die gone on leaving" });
		await cardWith(loc("spycraft.bonusDice.lostOne", { name: agent.name, count: 1 }), count);
	}, SLOW);

	it("Seize the Moment gives the Tactician and a teammate 2 d6 and flips the round's scene kind (p84)", async () => {
		releaseTargets();
		await setSetting("dramaticScene", false);
		const tactician = await classAgent("Tactician", 10);
		const friend = await makeActor("agent", { ...linked, name: "Smoke Seize Friend" });
		await viewScene([{ actor: tactician, x: 2, y: 2, disposition: FRIENDLY }, { actor: friend, x: 4, y: 2, disposition: FRIENDLY }]);
		const rule = await ruleOf(tactician, "seizeTheMoment", "action");
		// Outside a fight it's refused.
		expect(await useFeatAction(tactician, rule.ref)).toBe(false);
		const combat = await fight([tokenOf(tactician), tokenOf(friend)], [20, 10]);
		await combat.startCombat();
		expect(dramaticScene()).toBe(false);
		expect(await useFeatAction(tactician, rule.ref)).toBe(true);
		await waitFor(() => gainedFrom(tactician, rule.name) === 2 && gainedFrom(friend, rule.name) === 2, { message: "2 d6 each" });
		await waitFor(() => dramaticScene() === true, { message: "the round counts as dramatic" });
		expect(combat.getFlag(SYSTEM_ID, "flippedRound")?.round).toBe(combat.round);
	}, SLOW);

	it("Plan of Action makes a teammate's error cost 1 more die for the scene (p73)", async () => {
		const player = await makePlayer();
		const analyst = await classAgent("Field Analyst", 4, [], { ownership: { [player.id]: OWNER } });
		const mate = await makeActor("agent", { name: "Smoke Plan Mate", ownership: { [player.id]: OWNER } });
		const rule = await ruleOf(analyst, "planOfAction", "action");
		expect(await useFeatAction(analyst, rule.ref)).toBe(true);
		await waitFor(() => analyst.system.marks?.some((mark) => mark.key === "planOfAction"), { message: "the plan's mark" });
		fillNext({ dc: "10" });
		const card = await withDice([[12, 20]], () => rollSkillCheck(mate, "athletics"));
		expect(cardState(card).errorCost, "the teammate's error costs 2").toBe(2);
		fillNext({ dc: "10" });
		const own = await withDice([[12, 20]], () => rollSkillCheck(analyst, "athletics"));
		expect(cardState(own).errorCost, "the analyst's own too").toBe(2);
	}, SLOW);

	it("Eagle Eye spends and rolls an action die for 10 ft. a point on a 2-handed firearm's range (p82)", async () => {
		const sniper = await classAgent("Sniper", 1);
		await sniper.update({ "system.actionDice.value": 3 });
		const rule = await ruleOf(sniper, "eagleEye", "action");
		expect(await withDice([[3, sniper.system.actionDice.die]], () => useFeatAction(sniper, rule.ref))).toBe(true);
		const mark = await waitFor(() => sniper.system.marks?.find((entry) => entry.key === "eagleEye"), { message: "the mark" });
		expect(mark.value, "the roll × 10 ft.").toBe(30);
		expect(sniper.system.actionDice.value).toBe(2);
		const range = await waitFor(() => sniper.system.rules.find((entry) => entry.key === "rangeAdd" && entry.value === 30), { message: "the range rule" });
		expect(range.when.mark).toBe("eagleEye");
	}, SLOW);

	it("All According to Plan offers Int for a Str check, and spends a use when it's picked (p81)", async () => {
		const schemer = await classAgent("Schemer", 4, [], { system: { attributes: { int: { base: 16 } } } });
		const rule = await ruleOf(schemer, "keyAttribute");
		const before = usesLeftFor(schemer)(rule);
		expect(before).toBeGreaterThan(0);
		answerDialog((_dialog, element) => {
			const options = [...element.querySelectorAll("select[name=check] option")].map((option) => option.value);
			expect(options).toContain("smash|int");
			fill(element, { check: "smash|int", dc: "10" });
			return undefined;
		});
		const card = await withDice([[12, 20]], () => rollSkillCheck(schemer, "athletics", { check: "smash" }));
		expect(cardState(card).attribute).toBe("int");
		await waitFor(() => usesLeftFor(schemer)(rule) === before - 1, { message: "a use spent" });
		// The check's own attribute spends none.
		fillNext({ check: "smash|str", dc: "10" });
		await withDice([[12, 20]], () => rollSkillCheck(schemer, "athletics", { check: "smash" }));
		expect(usesLeftFor(schemer)(rule)).toBe(before - 1);
	}, SLOW);

	it("The Notebook cuts a task's Challenges by the starting action dice, once a task (p35)", async () => {
		const explorer = await classAgent("Explorer", 10);
		const rule = await ruleOf(explorer, "notebookCut");
		const dice = rule.value;
		expect(dice).toBeGreaterThan(0);
		const task = await postTaskCard({ actor: explorer.uuid, skill: "search", attribute: "wis", dc: 15, challenges: dice + 2, name: "Smoke notebook" });
		await clickCard(task, "[data-task-action=notebook]");
		await waitFor(() => taskState(game.messages.get(task.id))?.cuts?.length === 1, { message: "the cut recorded" });
		const progress = taskState(game.messages.get(task.id)).progress;
		expect(progress.cut).toBe(dice);
		expect(progress.complete).toBe(false);
		expect(usesLeftFor(explorer)(rule)).toBe(0);
	}, SLOW);

	it("Trap Door gives a dossier or cover identity of Power Rating up to half the class level (p38)", async () => {
		const hacker = await classAgent("Hacker", 3);
		const rule = await ruleOf(hacker, "trapDoor", "action");
		expect(rule.freePick.maxPower).toBe(2);
		answerDialog((_dialog, element) => {
			const labels = [...element.querySelectorAll("select[name=choice] option")].map((option) => option.textContent);
			expect(labels.some((label) => label.startsWith("Dossier"))).toBe(true);
			const dossier = [...element.querySelectorAll("select[name=choice] option")].find((option) => option.textContent.startsWith("Dossier"));
			fill(element, { choice: dossier.value });
			return undefined;
		});
		expect(await useFeatAction(hacker, rule.ref)).toBe(true);
		const item = await waitFor(() => hacker.items.find((entry) => entry.name === "Dossier"), { message: "the dossier" });
		expect(item.system.pick.source).toBe("origin");
		expect(Number.parseInt(item.system.powerRating, 10)).toBeLessThan(3);
	}, SLOW);

	it("Forage finds a Common Item with a Gear check after an hour; Well-Funded produces $200 × Wealth (p75, p200)", async () => {
		const guide = await classAgent("Guide", 3);
		const rule = await ruleOf(guide, "forage", "action");
		const items = guide.system.gear.reserve.bonusItems ?? 0;
		const clock = game.time.worldTime;
		await withDice(everyDie(20), () => useFeatAction(guide, rule.ref));
		await waitFor(() => (guide.system.gear.reserve.bonusItems ?? 0) === items + 1, { message: "a Common Item found" });
		expect(game.time.worldTime).toBeGreaterThan(clock + 3599);
		await giveFeats(guide, ["Well-Funded"]);
		const cash = await ruleOf(guide, "wellFunded", "action");
		const start = cashOf(guide).onHand;
		const expected = 200 * guide.system.wealth.total;
		expect(await useFeatAction(guide, cash.ref)).toBe(true);
		await waitFor(() => cashOf(guide).onHand === start + expected, { message: "the cash on the ledger" });
	}, SLOW);

	it("Lead shares a weapon proficiency with a teammate for the session (p42)", async () => {
		const player = await makePlayer();
		const pointman = await classAgent("Pointman", 3, [], { ownership: { [player.id]: OWNER } });
		await pointman.update({ "system.proficiencies": ["rifle"] });
		const mate = await makeActor("agent", { name: "Smoke Lead Mate", ownership: { [player.id]: OWNER } });
		expect(mate.system.proficiencies.has("rifle")).toBe(false);
		const rule = await ruleOf(pointman, "lead", "action");
		// The choices are the roller, then each proficiency, then each focus, by index.
		fillNext({ choice: String([...pointman.system.proficiencies].indexOf("rifle")) });
		fillNext({ choice: mate.uuid });
		expect(await useFeatAction(pointman, rule.ref)).toBe(true);
		await waitFor(() => mate.system.lentProficiencies?.includes("rifle"), { message: "the rifle lent" });
		// A new session ends it.
		await setSetting("session", setting("session") + 1);
		await waitFor(() => !mate.system.lentProficiencies?.includes("rifle"), { message: "gone with the session" });
	}, SLOW);
});
