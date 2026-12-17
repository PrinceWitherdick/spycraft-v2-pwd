/**
 * M126: the long tail. Red Herrings' spoiled square (p69), Trade-In (p54), "Put Your Backs Into It!" (p74), scenery
 * stashes and Safe House (p163, p211), an agent's home region (p100), Subplot pacing (p56, p59), Vehicle Familiarity's
 * hours (p53), and the abilities whose answers are the GC's: Cold Read, Intercept Communication and True Believer (p33,
 * p36, p49).
 *
 * The classes and feats come from the compendium. Dice are set where an outcome is tested.
 */
import { familiarTo } from "../../module/actions/drivers.js";
import { rollSubplot } from "../../module/actions/dossier.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { rollMorale } from "../../module/actions/morale.js";
import { cardState, errorActivatorsOf } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { FAMILIAR_PICKS_FLAG, OPERATED_FLAG, operatorKey } from "../../module/rules/drivers.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW, clickCard, fillNext, pause, warnedBy, flagOf, giveFeats, linked, newMessage, releaseTargets, setting, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks]
 * @param {object} [data]
 */
async function classAgent(name, levels, picks = [], data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, name: `Smoke ${name}` }, data));
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })), "system.actionDice.value": 6 });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's rule with this id or key, once their rules hold it. */
const ruleOf = (actor, id) => waitFor(() => actor.system.rules?.find((rule) => rule.id === id || rule.key === id), { timeout: 20_000, message: `the ${id} rule` });

/** Answer the next map pick at a point, and put placeRegion back afterwards. */
function pickAt(point) {
	const layer = canvas.regions;
	const place = layer.placeRegion;
	layer.placeRegion = async () => {
		layer.placeRegion = place;
		return { shapes: [{ ...point }] };
	};
}

/** Target these actors' tokens alone. */
async function targetOnly(...actors) {
	releaseTargets();
	await tokensDrawn();
	await pause(500);
	for (const actor of actors) tokenOf(actor).setTarget(true, { releaseOthers: false });
}

describe("m126-long-tail", () => {
	it("Red Herrings spoils a square: a search there is 15 harder, and the Cleaner may activate its error (p69)", async () => {
		const cleaner = await classAgent("Cleaner", 4);
		const searcher = await makeActor("agent", linked);
		await viewScene([{ actor: cleaner, x: 5, y: 5 }, { actor: searcher, x: 7, y: 5 }]);
		const rule = await ruleOf(cleaner, "spoil");
		pickAt({ x: 650, y: 550 });
		expect(await useFeatAction(cleaner, rule.ref)).toBe(true);
		await waitFor(() => canvas.scene.regions.find((region) => region.getFlag(SYSTEM_ID, "redHerring")?.by === cleaner.uuid), { message: "the spoiled square" });
		const count = game.messages.size;
		fillNext({});
		await withDice([[1, 20]], () => rollSkillCheck(searcher, "search", { check: "perception", dc: 10 }));
		const card = await newMessage(count, (message) => cardState(message)?.check === "perception", "the search card");
		const state = cardState(card);
		expect(state.redHerring?.by).toBe(cleaner.uuid);
		expect(state.dc, "10 + 15").toBe(25);
		expect(errorActivatorsOf(state, searcher).map((entry) => entry.actor)).toContain(cleaner);
	}, SLOW);

	it("Trade-In hands back a familiar mission vehicle for one of no higher Caliber, familiar too (p54)", async () => {
		const wheelman = await classAgent("Wheelman", 6, [["Drivers Only", "tradeIn"]]);
		const car = await makeActor("vehicle", { name: "Smoke Trade Car" });
		await viewScene([{ actor: wheelman, x: 5, y: 5 }, { actor: car, x: 7, y: 5 }]);
		const [pick] = await wheelman.createEmbeddedDocuments("Item", [{ name: "Smoke Trade Car", type: "vehicle", system: { caliber: 2, pick: { source: "mission" } } }]);
		const { epochs } = await import("../../module/actions/feat-rules.js");
		await wheelman.setFlag(SYSTEM_ID, FAMILIAR_PICKS_FLAG, { mission: epochs().mission, vehicles: [car.uuid] });
		const rule = await ruleOf(wheelman, "tradeIn");
		answerDialog(() => undefined);
		expect(await useFeatAction(wheelman, rule.ref)).toBe(true);
		await waitFor(() => !wheelman.items.has(pick.id), { message: "the mission pick handed back" });
		const traded = await waitFor(() => wheelman.getFlag(SYSTEM_ID, "tradeInFamiliar"), { message: "the replacement named" });
		const replacement = wheelman.items.find((item) => item.type === "vehicle" && item.name === traded.name);
		expect(replacement?.system.pick.source).toBe("mission");
		expect(replacement.system.caliber).toBeLessThan(3);
		const stand = await makeActor("vehicle", { name: traded.name });
		expect(familiarTo(wheelman, stand), "familiar with the replacement").toBe(true);
	}, SLOW);

	it("a Grunt rolls beside an adjacent teammate's Power Lifting, and a higher result stands (p74)", async () => {
		const grunt = await classAgent("Grunt", 6, [], { system: { attributes: { str: { base: 18 } } } });
		const mate = await makeActor("agent", linked);
		await viewScene([{ actor: grunt, x: 5, y: 5 }, { actor: mate, x: 6, y: 5 }]);
		await waitFor(() => grunt.system.featEffects?.backsInto, { message: "the Grunt's rule" });
		const count = game.messages.size;
		fillNext({});
		await withDice([[3, 20]], () => rollSkillCheck(mate, "athletics", { check: "powerLifting", dc: 30 }));
		const card = await newMessage(count, (message) => cardState(message)?.check === "powerLifting", "the teammate's card");
		const theirs = cardOutcome(cardState(card)).result;
		fillNext({});
		await withDice([[19, 20]], () => clickCard(card, `[data-card-extra="backsInto.${grunt.id}"]`));
		await waitFor(() => cardState(game.messages.get(card.id))?.backedBy === grunt.name, { message: "the Grunt's result standing" });
		expect(cardOutcome(cardState(game.messages.get(card.id))).result).toBeGreaterThan(theirs);
	}, SLOW);

	it("an item hidden in the scenery is found by a search within 30 ft. that beats its result (p163)", async () => {
		const hider = await makeActor("agent", linked);
		const seeker = await makeActor("agent", linked);
		await viewScene([{ actor: hider, x: 5, y: 5 }, { actor: seeker, x: 8, y: 5 }]);
		const [gem] = await hider.createEmbeddedDocuments("Item", [{ name: "Smoke Microfilm", type: "gear", system: { category: "T", caliber: 1 } }]);
		let count = game.messages.size;
		fillNext({});
		await withDice([[2, 20]], () => rollSkillCheck(hider, "sneak", { check: "stashItemScenery" }));
		const stash = await newMessage(count, (message) => cardState(message)?.check === "stashItemScenery", "the Stash Item card");
		pickAt({ x: 650, y: 550 });
		await clickCard(stash, "[data-card-extra=sceneryStash]");
		await waitFor(() => gem.system.carried === false && gem.getFlag(SYSTEM_ID, "inStash"), { message: "the item hidden" });
		count = game.messages.size;
		fillNext({});
		await withDice([[20, 20]], () => rollSkillCheck(seeker, "search", { check: "perception" }));
		const search = await newMessage(count, (message) => cardState(message)?.check === "perception", "the search card");
		expect(cardState(search).sceneryStashes?.length, "within reach").toBe(1);
		count = game.messages.size;
		await clickCard(search, "[data-card-extra=sceneryCheck]");
		await newMessage(count, (message) => message.content.includes("Smoke Microfilm"), "the find");
		await waitFor(() => fromUuidSync(gem.getFlag(SYSTEM_ID, "inStash"))?.visibility === CONST.REGION_VISIBILITY.ALWAYS, { message: "the stash shown" });
	}, SLOW);

	it("Safe House keeps a home at Lifestyle − 2 for the mission (p211)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { wealth: { lifestyle: 5 } } });
		await giveFeats(agent, ["Safe House"]);
		const rule = await ruleOf(agent, "house");
		// As the scene begins, then where the agent is (F-169).
		answerDialog(() => "yes");
		fillNext({ choice: "city" });
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		const houses = await waitFor(() => agent.getFlag(SYSTEM_ID, "safeHouses")?.length && agent.getFlag(SYSTEM_ID, "safeHouses"), { message: "the safe house" });
		expect(houses[0].lifestyle).toBe(3);
	}, SLOW);

	it("an agent's home region needs a Cultures focus, and is the region Communication reads (p100, p125)", async () => {
		// A Level 0 agent owes no homeland focus yet (F-010): the warning waits for Career Level 1.
		const agent = await classAgent("Soldier", 1, [], { system: { homeRegion: "easternEurope", skills: { cultures: { focuses: ["Western Europe"] } } } });
		await waitFor(() => agent.system.warnings?.some((entry) => entry.key === "spycraft.warnings.homeland"), { message: "the homeland warning" });
		expect(agent.system.region).toBe("easternEurope");
		await agent.update({ "system.skills.cultures.focuses": ["Eastern Europe"] });
		await waitFor(() => !agent.system.warnings?.some((entry) => entry.key === "spycraft.warnings.homeland"), { message: "the warning gone" });
	}, SLOW);

	it("Amnesia's Challenge comes once a mission (p56)", async () => {
		const agent = await makeActor("agent", linked);
		const [item] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Amnesia", type: "subplot", system: { kind: "amnesia", active: true, challenges: 3 } }]);
		const count = game.messages.size;
		fillNext({});
		await withDice([[10, 20]], () => rollSubplot(item));
		await newMessage(count, (message) => cardState(message)?.complexTask?.subplot === item.uuid, "the first Challenge");
		await waitFor(() => item.getFlag(SYSTEM_ID, "challengeAttempts")?.length === 1, { message: "the try kept" });
		const again = await rollSubplot(item);
		expect(again?.message ?? "", "refused").toContain(item.name);
	}, SLOW);

	it("Vehicle Familiarity needs hours at a mission vehicle's controls first (p53)", async () => {
		const wheelman = await classAgent("Wheelman", 4);
		const car = await makeActor("vehicle", { name: "Smoke Familiar Car" });
		await viewScene([{ actor: wheelman, x: 5, y: 5 }, { actor: car, x: 7, y: 5 }]);
		const rule = await waitFor(() => wheelman.system.rules?.find((entry) => entry.familiarPick), { timeout: 20_000, message: "the familiarity rule" });
		fillNext({ choice: car.uuid });
		answerDialog(() => "no");
		expect(await useFeatAction(wheelman, rule.ref), "not yet").toBe(false);
		await car.setFlag(SYSTEM_ID, OPERATED_FLAG, { [operatorKey(wheelman.uuid)]: 20 * 3600 });
		fillNext({ choice: car.uuid });
		let picked = null;
		const shown = await warnedBy(async () => { picked = await useFeatAction(wheelman, rule.ref); if (picked) ui.notifications.warn("ok"); }, "the pick");
		expect(picked, shown.join(" | ")).toBe(true);
		await waitFor(() => familiarTo(wheelman, car), { message: "familiar" });
	}, SLOW);

	it("Cold Read posts the questions, and the GC refuses one for an action die (p36)", async () => {
		const face = await classAgent("Faceman", 2);
		const mark = await makeActor("npc", { ...linked, name: "Smoke Mark" });
		await viewScene([{ actor: face, x: 5, y: 5 }, { actor: mark, x: 7, y: 5 }]);
		await targetOnly(mark);
		const { setSetting } = await import("./helpers.js");
		await setSetting("gcActionDice", 3);
		const rule = await ruleOf(face, "coldRead");
		const count = game.messages.size;
		expect(await useFeatAction(face, rule.ref)).toBe(true);
		const card = await newMessage(count, (message) => flagOf(message, "askedAbility")?.kind === "coldRead", "the Cold Read card");
		expect(flagOf(card, "askedAbility").questions).toBeGreaterThan(0);
		await clickCard(card, "[data-asked-action=refuse]");
		await waitFor(() => flagOf(game.messages.get(card.id), "askedAbility").refused === 1, { message: "one refused" });
		expect(setting("gcActionDice")).toBe(2);
		releaseTargets();
	}, SLOW);

	it("Intercept Communication's card delivers the message to the agent (p49)", async () => {
		const snoop = await classAgent("Snoop", 3);
		const rule = await ruleOf(snoop, "interceptCommunication");
		let count = game.messages.size;
		fillNext({ place: "The embassy" });
		expect(await useFeatAction(snoop, rule.ref)).toBe(true);
		const card = await newMessage(count, (message) => flagOf(message, "askedAbility")?.kind === "intercept", "the intercept card");
		count = game.messages.size;
		fillNext({ text: "Meet at dawn", from: "555-0199" });
		await clickCard(card, "[data-asked-action=deliver]");
		await newMessage(count, (message) => message.content.includes("Meet at dawn") && message.content.includes("555-0199"), "the message delivered");
	}, SLOW);

	it("True Believer sways targeted standard characters 2 grades and makes the team immune to Morale checks (p33)", async () => {
		const advocate = await classAgent("Advocate", 14);
		const crowd = await makeActor("npc", { ...linked, name: "Smoke Listener" });
		await viewScene([{ actor: advocate, x: 5, y: 5 }, { actor: crowd, x: 7, y: 5 }]);
		await targetOnly(crowd);
		const rule = await ruleOf(advocate, "trueBeliever");
		expect(await useFeatAction(advocate, rule.ref)).toBe(true);
		await waitFor(() => advocate.getFlag(SYSTEM_ID, "trueBeliever")?.swayed?.includes(crowd.uuid), { message: "the listener swayed" });
		await waitFor(() => ["friendly", "supportive", "helpful", "intrigued"].includes(crowd.system.dispositions?.find((entry) => entry.actor === advocate.id)?.grade), { message: "friendlier" });
		const refused = await rollSkillCheck(crowd, "resolve", { check: "morale" });
		expect(refused ?? null, "immune to Morale").toBeNull();
		// A Morale check rolled with no dialog, as the GC's button and the round's card do, is refused too.
		const before = game.messages.size;
		await warnedBy(() => rollMorale(crowd, { trigger: "outnumbered" }), "the quick Morale check refused");
		expect(game.messages.size, "no Morale card").toBe(before);
		releaseTargets();
	}, SLOW);
});
