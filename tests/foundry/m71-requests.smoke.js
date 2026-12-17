/**
 * M71: requested gear and Possessions. What the feats add as requested gear arrives (Style Over Caliber's reloads,
 * Grenade Basics' grenade, Bug Basics' bugs, Poison Basics' dose, Superior Documentation's Power Rating, p183–185,
 * p210–211), the feats' Possessions of one kind, Bug Basics' range, Personal Stash's Gear check at home (p199), Procure's
 * delivery (p40) and the improvised weapon feats' search (p181).
 */
import { gearCheck, requestCheck } from "../../module/actions/gear.js";
import { findImprovised } from "../../module/actions/readiness.js";
import { POISON_FLAG } from "../../module/rules/covert-gear.js";
import { REQUESTED_FLAG } from "../../module/rules/requested-gear.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, createInOrder, describe, expect, fromPack, giveItems, it, makeActor, waitFor } from "./harness.js";
import { PISTOL, SLOW, everyDie, fillNext, giveFeats, linked, loc, newMessage, pause, setSetting, warningKeys, withDice } from "./helpers.js";

/** An agent holding the feats, once a rule they give has come through. */
async function agentWith(feats, key, data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, system: { actionDice: { value: 6 } } }, data));
	await giveFeats(agent, feats);
	await waitFor(() => agent.system.rules.some((rule) => rule.key === key), { message: `the rules of ${feats.join(", ")}` });
	return agent;
}

/** A pack item's data, as gear from a pick source. */
async function packData(pack, name, source) {
	const data = (await fromPack(pack, name)).toObject();
	data.system.pick = { ...(data.system.pick ?? {}), source, category: data.system.pick?.category ?? "", mode: "" };
	return data;
}

const noteSaying = (count, text) => newMessage(count, (message) => message.content.includes(text), `a note saying "${text}"`);

describe("M71 requested gear and Possessions", () => {
	it("a pistol marked as mission gear comes with twice its reloads, once; a Possession doesn't (Style Over Caliber, p185)", async () => {
		const agent = await agentWith(["Style Over Caliber"], "requestShotScale");
		const [pistol, own] = await giveItems(agent, "weapons", [PISTOL, PISTOL]);
		const printed = pistol.system.ammoState.reloads;
		expect(printed > 0, "the pistol comes with reloads").toBe(true);
		const count = game.messages.size;
		await own.update({ "system.pick.source": "possession" });
		await pistol.update({ "system.pick.source": "mission" });
		await waitFor(() => agent.items.get(pistol.id).system.ammoState.reloads === printed * 2, { message: "the doubled reloads" });
		await noteSaying(count, loc("spycraft.requested.reloads", { item: pistol.name, count: printed * 2, names: "Style Over Caliber" }));
		expect(agent.items.get(own.id).system.ammoState.reloads, "the Possession").toBe(printed);
		// Marked once: moving it to another requested source gives nothing more.
		await agent.items.get(pistol.id).update({ "system.pick.source": "team" });
		await pause(500);
		expect(agent.items.get(pistol.id).system.ammoState.reloads).toBe(printed * 2);
		expect(agent.items.get(pistol.id).getFlag(SYSTEM_ID, REQUESTED_FLAG)?.given).toBe(true);
	}, SLOW);

	it("a hand grenade pick made as mission gear comes with 1 more grenade (Grenade Basics, p183)", async () => {
		const agent = await agentWith(["Grenade Basics"], "requestExtra");
		const [grenades] = await agent.createEmbeddedDocuments("Item", [await packData("weapons", "Grenade, fragmentation (×3)", "mission")]);
		await waitFor(() => agent.items.get(grenades.id).system.quantity === 4, { message: "4 grenades" });
	}, SLOW);

	it("Bug Basics: a bug Possession of its own, requested bugs doubled, and twice the range (p210)", async () => {
		const agent = await agentWith(["Bug Basics"], "kindPossession");
		await waitFor(() => agent.system.loadout.possessions.slots.some((slot) => slot.kind === "bug"), { message: "the bug Possession" });
		// The Caliber I bug prints no range, so this one is given the Caliber II bug's 200 ft. The feat's Possession is
		// 1 bug, not the table's pack of 4 (F-276), as the builder takes it.
		const possession = await packData("gear", "Bug, audio (×4)", "possession");
		possession.system.range = "200 ft.";
		possession.system.quantity = 1;
		// The same bug twice, told apart by where it came from.
		const [requested, own] = await createInOrder(agent, "Item", [await packData("gear", "Bug, audio (×4)", "request"), possession]);
		await waitFor(() => agent.items.get(requested.id).system.quantity === 8, { message: "8 bugs" });
		expect(agent.items.get(own.id).system.quantity, "a Possession isn't requested").toBe(1);
		expect(agent.items.get(own.id).system.owned.signal.increment, "the range doubled").toBe(400);
		const slot = agent.system.loadout.possessions.slots.find((entry) => entry.kind === "bug");
		expect(slot.used, "the bug sits in the bug Possession").toBe(1);
	}, SLOW);

	it("a requested cover identity has 1 more Power Rating, and a requested poison 1 more dose (p211)", async () => {
		const agent = await agentWith(["Superior Documentation", "Poison Basics"], "requestDoses");
		const cover = await packData("gear", "Cover identity", "mission");
		const printed = Number(cover.system.powerRating);
		const [identity, poison] = await createInOrder(agent, "Item", [cover, await packData("gear", "Basic poison, knockout", "request")]);
		await waitFor(() => agent.items.get(identity.id).system.powerValue === printed + 1, { message: "the cover's Power Rating" });
		await waitFor(() => agent.items.get(poison.id).getFlag(SYSTEM_ID, POISON_FLAG)?.doses === 4, { message: "4 doses" });
		expect(agent.system.loadout.possessions.slots.filter((slot) => slot.kind).map((slot) => slot.kind).sort()).toEqual(["coverIdentity", "injector"]);
	}, SLOW);

	it("Personal Stash adds the Gear feats at home, and once a session spends no Common Item (p199)", async () => {
		const agent = await agentWith(["Pack Rat", "Personal Stash"], "gearCheckFree", { system: { gear: { reserve: { items: 1 } } } });
		const base = agent.system.gearCheck;
		let count = game.messages.size;
		fillNext({ "featRules.0": true, "featRules.1": true });
		await withDice(everyDie(10), () => gearCheck(agent));
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.gearCheck.free", { names: "Personal Stash" })), "the free Gear check");
		expect(card.content).toContain(`${10 + base + 2}`);
		expect(agent.system.gear.reserve.items, "no Common Item spent").toBe(1);
		// The free check is spent for the session: the next one spends the Common Item.
		count = game.messages.size;
		fillNext({ "featRules.0": true });
		await withDice(everyDie(10), () => gearCheck(agent));
		await newMessage(count, (message) => message.content.includes(agent.name), "the second Gear check");
		await waitFor(() => agent.system.gear.reserve.items === 0, { message: "the Common Item spent" });
	}, SLOW);

	it("Procure's Request arrives in half the time (p40)", async () => {
		await setSetting("missionCaliber", 1);
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 6 }, gear: { reserve: { picks: { W: 1 } } } } });
		const [feat] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Procure", type: "feat", system: { rules: [{ id: "half", kind: "effect", key: "requestDeliveryHalf", value: true }] }
		}]);
		await waitFor(() => agent.system.rules.some((rule) => rule.ref === `feat:${feat.id}/half`), { message: "the rule" });
		const count = game.messages.size;
		fillNext({ category: "W", caliber: 1, diceSpent: 1, location: "city" });
		// A natural 20 succeeds, and the city's 3d20 minutes come to 30, halved to 15.
		await withDice([[20, 20], [10, 20], [10, 20], [10, 20]], () => requestCheck(agent));
		const card = await newMessage(count, (message) => message.content.includes(agent.name), "the Request card");
		expect(card.content).toContain(loc("spycraft.request.minutes", { count: 15 }));
		expect(card.content).toContain(loc("spycraft.request.halfDelivery", { names: "Smoke Procure" }));
	}, SLOW);

	it("the improvised weapon feats add 3 to the search, and let the player pick any type, next to them (p181)", async () => {
		const agent = await agentWith(["Improvised Weapon Basics", "Improvised Weapon Mastery"], "improvisedAnyType");
		const count = game.messages.size;
		answerDialog(() => "yes");
		// A roll of 1 finds only a light club or a switchblade; Mastery offers the chainsaw anyway.
		fillNext({ choice: "Chainsaw, light" });
		const found = await withDice(everyDie(1), () => findImprovised(agent));
		expect(found?.name).toBe(loc("spycraft.improvised.named", { weapon: "Chainsaw, light" }));
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.improvised.bonus", { names: "Improvised Weapon Basics", bonus: "+3" })), "the search card");
		expect(card.content).toContain(loc("spycraft.improvised.adjacent", { names: "Improvised Weapon Mastery" }));
		expect(agent.system.actionDice.value, "outside combat the die is spent").toBe(5);
		expect(warningKeys(agent)).not.toContain("spycraft.warnings.possessionsOver");
	}, SLOW);
});
