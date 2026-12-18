/**
 * M93: the workbench. Field Test's picks under test in the Intel Phase and Smartgun with them (p77–78); Assembly's
 * build from a gear table, Edison's half time and stripping for parts (p77–78); Custom 'Ware's Intel Phase and its
 * security software (p37–38); Micro-Miniaturized's smaller Mechanisms (p199).
 */
import { rollAttack } from "../../module/actions/attack/roll.js";
import { inIntelPhase } from "../../module/actions/campaign.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { customWarePower } from "../../module/actions/gear-feats.js";
import { setIntelPhase } from "../../module/actions/mission.js";
import { TABLES_FLAG, stripForParts } from "../../module/actions/workbench.js";
import { cardState } from "../../module/chat/check-card.js";
import { SIZE_ORDER } from "../../module/rules/gear-codes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { RIFLE, SLOW, everyDie, fillNext, giveFeats, linked, newMessage, releaseTargets, tokensDrawn, viewScene, withDice } from "./helpers.js";

const BERETTA = "Beretta 92, 9mm P";

/** An agent of so many levels in a class, its prerequisites cleared. */
async function classAgent(name, levels) {
	const actor = await makeActor("agent", { prototypeToken: { actorLink: true } });
	const [cls] = await giveItems(actor, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await actor.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return actor;
}

/** The agent's action rule with this field, once their rules hold it. */
const actionWith = (agent, field) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule[field]), { message: `the ${field} action` });

/** Run a test with the Intel Phase set, putting it back after. */
async function withIntel(intel, run) {
	const was = inIntelPhase();
	await setIntelPhase(intel);
	try {
		return await run();
	} finally {
		await setIntelPhase(was);
	}
}

/** An attack with the weapon, and its card's state. */
async function attackWith(agent, weapon) {
	const count = game.messages.size;
	fillNext({});
	await withDice(everyDie(10), () => rollAttack(agent, { weapon: weapon.id }));
	return cardState(await newMessage(count, (message) => cardState(message)?.attack, "the attack card"));
}

/** A skill check made with an item (the dialog's Made with) or none, and its card's state. */
async function checkWith(agent, item) {
	const count = game.messages.size;
	answerDialog((_dialog, element) => {
		const select = element.querySelector("select[name='madeWith']");
		expect(Boolean(select), "the check dialog's Made with").toBe(true);
		select.value = item?.id ?? "";
	});
	await withDice(everyDie(10), () => rollSkillCheck(agent, "intimidate"));
	return cardState(await newMessage(count, (message) => cardState(message)?.skill === "intimidate", "the check"));
}

describe("m93-workbench", () => {
	it("Field Test puts a requested pick under test in the Intel Phase, and Smartgun counts the career level with it (p77–78)", async () => {
		const agent = await classAgent("Inventor", 8);
		const [pistol] = await giveItems(agent, "weapons", BERETTA);
		await pistol.update({ "system.pick.source": "mission" });
		const action = await actionWith(agent, "fieldTest");
		const before = await attackWith(agent, agent.items.get(pistol.id));

		expect(await withIntel(false, () => useFeatAction(agent, action.ref)), "outside the Intel Phase").toBe(false);
		await withIntel(true, async () => {
			fillNext({ way: "deep", first: pistol.id });
			expect(await useFeatAction(agent, action.ref)).toBe(true);
		});
		await waitFor(() => agent.items.get(pistol.id).system.underTest === 2, { message: "the pistol under test at −2" });
		expect(agent.items.get(pistol.id).getFlag(SYSTEM_ID, "fieldTest").cut).toBe(2);

		const after = await attackWith(agent, agent.items.get(pistol.id));
		expect(before.error - after.error, "2 less error range").toBe(Math.min(2, before.error));
		// Smartgun: the base attack bonus counts as the career level, which an Inventor-only agent's already is, so the
		// rule is offered without adding anything here; its condition is what's checked.
		const smartgun = agent.system.rules.find((rule) => rule.kind === "modifier" && rule.roll === "attack" && rule.when?.weapon?.maxSize);
		expect(smartgun, "Smartgun's rule").toBeTruthy();
		expect(smartgun.when.ask, "no box: the weapon says so").toBe(undefined);
	}, SLOW);

	it("Assembly builds a pick from a table for Reserve Common Items, in half the time with Edison, and strips it for parts (p77–78)", async () => {
		const agent = await classAgent("Inventor", 10);
		await agent.update({ "system.gear.reserve.items": 3 });
		const action = await actionWith(agent, "assemble");
		await waitFor(() => agent.system.featEffects?.assemblyHalfTime === true, { message: "Edison" });
		const count = game.messages.size;
		fillNext({ choice: "Service Pistols" });
		answerPick(BERETTA);
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const built = await waitFor(() => agent.items.find((item) => item.name === BERETTA && item.system.pick?.source === "assembly"), { message: "the assembled pistol" });
		expect(agent.system.gear.reserve.items, "1 Common Item for Caliber I").toBe(2);
		expect(agent.getFlag(SYSTEM_ID, TABLES_FLAG)).toEqual(["Service Pistols"]);
		expect(built.system.addedError, "+2 error range").toBe(2);
		const note = await newMessage(count, (message) => message.content.includes(BERETTA), "the assembly note");
		expect(note.content, "Edison halves Caliber I's 10 minutes").toContain("5 minutes");
		// A skill check made with it takes the +2 too, when the check dialog's Made with picks it.
		const plain = await checkWith(agent, null);
		expect((await checkWith(agent, built)).error - plain.error, "+2 on a check made with it").toBe(2);

		answerDialog(() => "yes");
		await stripForParts(built);
		await waitFor(() => !agent.items.get(built.id), { message: "the pistol taken apart" });
		expect(agent.system.gear.reserve.items, "1 Common Item back").toBe(3);
	}, SLOW);

	it("Assembly's tables are Table 4.7's, and it offers nothing bigger than Medium, nor services and places (F-319, F-320, p77, p225)", async () => {
		const { assemblyCatalog } = await import("../../module/apps/pack-entries.js");
		const { assemblyRefusal } = await import("../../module/rules/workbench.js");
		const catalog = await assemblyCatalog();
		const tables = new Set(catalog.map((entry) => entry.table));
		expect(tables.has("Armor and Protective Gear"), "the armor is one table").toBe(true);
		for (const name of ["Caliber I", "Caliber III", "Included Items", "Dragon's Fury", "Red Heat", "This Is My Gun", "This Is My Rifle"]) {
			expect(tables.has(name), `no table named ${name}`).toBe(false);
		}
		const builder = { classLevel: 20, items: 10 };
		const tank = catalog.find((entry) => /^Tank, light/i.test(entry.name));
		expect(tank?.size, "a light tank's Size").toBe("L");
		expect(assemblyRefusal(tank, builder)).toBe("size");
		const hotel = catalog.find((entry) => /^Lodging, 5-star/i.test(entry.name));
		expect(hotel ? assemblyRefusal(hotel, builder) : "size", "a 5-star hotel").toBe("size");
		expect(catalog.filter((entry) => entry.category === "R").every((entry) => assemblyRefusal(entry, builder) === "size"), "no Resource").toBe(true);
		const vest = catalog.find((entry) => entry.table === "Armor and Protective Gear" && entry.caliber <= 2);
		expect(vest ? assemblyRefusal(vest, builder) : "none", "armor, with no Size printed").toBe(null);
	}, SLOW);

	it("Armor Use's free armor comes only in the Intel Phase, for the Soldier and the Counter-Terrorist (F-312, p51, p71)", async () => {
		for (const name of ["Soldier", "Counter-Terrorist"]) {
			const agent = await classAgent(name, 4);
			const action = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.key === "armorUse"), { message: `${name}'s Free armor` });
			expect(action.intelPhase, name).toBe(true);
			await withIntel(false, async () => {
				expect(await useFeatAction(agent, action.ref), `${name} in the field`).toBe(false);
			});
		}
	}, SLOW);

	it("Complex Substitution's +5 shows on a code the Hacker requested, as their own (F-280, p38)", async () => {
		const { ownerNumberFacts } = await import("../../module/sheets/item-facts.js");
		const agent = await makeActor("agent");
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Substitution", type: "feat", system: { rules: [{ id: "sub", kind: "effect", key: "codeDcBonus", value: 5 }] } }]);
		const [code] = await giveItems(agent, "gear", "Code");
		await code.update({ "system.pick.source": "request" });
		await waitFor(() => agent.system.featEffects?.codeDcBonus === 5, { message: "Complex Substitution" });
		const decipher = ownerNumberFacts(code).find((entry) => entry.label === game.i18n.localize("spycraft.gear.ownedFacts.decipher"));
		expect(decipher?.value ?? "", "the raised Decipher DC").toContain("+5");
	}, SLOW);

	it("A requested code is one a Decipher check may crack, at its Complexity with Complex Substitution's +5 (F-280, p38, p113, p288)", async () => {
		releaseTargets();
		const hacker = await makeActor("agent", { name: "Smoke Coder", ...linked });
		await hacker.createEmbeddedDocuments("Item", [{ name: "Smoke Substitution", type: "feat", system: { rules: [{ id: "sub", kind: "effect", key: "codeDcBonus", value: 5 }] } }]);
		const [code] = await hacker.createEmbeddedDocuments("Item", [{
			name: "Code", type: "gear", system: { category: "T", caliber: 2, complexity: "20/+1", powerRating: "3", pick: { source: "request", category: "T" } }
		}]);
		await waitFor(() => hacker.system.featEffects?.codeDcBonus === 5, { message: "Complex Substitution" });
		const cracker = await makeActor("agent", { name: "Smoke Cracker", ...linked });
		await viewScene([cracker, hacker]);
		const [, target] = await tokensDrawn(cracker, hacker);
		target.setTarget(true, { releaseOthers: true });
		try {
			const count = game.messages.size;
			fillNext({});
			fillNext({ choice: "crack" });
			fillNext({ code: `item:${code.id}`, challenges: "3", computer: "" });
			expect(await rollSkillCheck(cracker, "analysis", { check: "decipher" })).toBeFalsy();
			const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask, "the Decipher task");
			const state = task.flags[SYSTEM_ID].complexTask;
			expect(state.dc, "its Complexity's 20 and the +5").toBe(25);
			expect(state.need, "the cracker's count").toBe(3);
			expect(state.decipher.error, "the base 1 and its +1").toBe(2);
			expect(state.decipher.maker, "its holder may activate an error").toBe(hacker.uuid);
		} finally {
			releaseTargets();
		}
	}, SLOW);

	it("Custom 'Ware loads only in the Intel Phase, and its computer runs security software of its Power Rating (p37–38)", async () => {
		const agent = await classAgent("Hacker", 1);
		await agent.update({ "system.actionDice.value": 3 });
		const [computer] = await agent.createEmbeddedDocuments("Item", [{ name: "Computer, desktop", type: "gear", system: { category: "E", caliber: 1, powerRating: "4" } }]);
		const action = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.key === "customWare"), { message: "Custom 'Ware" });
		expect(customWarePower(computer)).toBe(null);
		expect(await withIntel(false, () => useFeatAction(agent, action.ref)), "outside the Intel Phase").toBe(false);
		expect(await withIntel(true, () => useFeatAction(agent, action.ref))).toBe(true);
		await waitFor(() => agent.items.get(computer.id).system.powerValue > 4, { message: "the computer boosted" });
		const loaded = agent.items.get(computer.id);
		expect(customWarePower(loaded)).toBe(loaded.system.powerValue);
	}, SLOW);

	it("Micro-Miniaturized counts a miniature gear pick 1 Size smaller, taking its Recoil +5 away (p199, p281)", async () => {
		const agent = await makeActor("agent");
		const [rifle] = await giveItems(agent, "weapons", RIFLE);
		const plain = rifle.system.recoilValue;
		const housingSize = SIZE_ORDER[SIZE_ORDER.indexOf(rifle.system.sizeCategory) - 1];
		const [housing] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke case", type: "gear", system: { category: "S", caliber: 1, sizeHands: `${housingSize}/1h` } }]);
		await agent.createEmbeddedDocuments("Item", [{ name: "Gear pick, miniature", type: "mechanism", system: { housing: housing.id, housingSize, choice: rifle.id } }]);
		await waitFor(() => agent.items.get(rifle.id).system.recoilValue === plain + 5, { message: "Recoil +5 in a smaller Housing" });
		await giveFeats(agent, ["Micro-Miniaturized"]);
		await waitFor(() => agent.items.get(rifle.id).system.owned.recoil === plain, { message: "the Recoil taken away" });
		expect(agent.items.get(rifle.id).system.recoilValue, "the rifle's own Recoil keeps the +5").toBe(plain + 5);
	}, SLOW);

	it("F-146: a miniature's read sheet gives its Recoil as a Micro-Miniaturized owner fires it, beside the item's own (p199, p281)", async () => {
		const agent = await makeActor("agent");
		const [rifle] = await giveItems(agent, "weapons", RIFLE);
		const plain = rifle.system.recoilValue;
		const housingSize = SIZE_ORDER[SIZE_ORDER.indexOf(rifle.system.sizeCategory) - 1];
		const [housing] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke case", type: "gear", system: { category: "S", caliber: 1, sizeHands: `${housingSize}/1h` } }]);
		await agent.createEmbeddedDocuments("Item", [{ name: "Gear pick, miniature", type: "mechanism", system: { housing: housing.id, housingSize, choice: rifle.id } }]);
		await waitFor(() => agent.items.get(rifle.id).system.recoilValue === plain + 5, { message: "Recoil +5 in a smaller Housing" });
		await giveFeats(agent, ["Micro-Miniaturized"]);
		await waitFor(() => agent.items.get(rifle.id).system.owned.recoil === plain, { message: "the Recoil taken away" });
		const sheet = await renderSheet(agent.items.get(rifle.id));
		try {
			const facts = Object.fromEntries([...sheet.element.querySelectorAll(".spycraft-item-facts > div")]
				.map((row) => [row.querySelector("dt").textContent.trim(), row.querySelector("dd").textContent.trim()]));
			expect(facts[game.i18n.localize("spycraft.gear.ownedFacts.recoil")], JSON.stringify(facts))
				.toBe(game.i18n.format("spycraft.gear.ownedFacts.recoilValue", { recoil: plain, printed: plain + 5 }));
		} finally {
			await sheet.close({ animate: false });
		}
	}, SLOW);
});

/** Answer the next drop-down by the label that starts with this name. */
function answerPick(name) {
	fillNextBy((element) => {
		const select = element.querySelector("select[name='choice']");
		const option = [...select.options].find((entry) => entry.textContent.startsWith(`${name} (`));
		return option?.value;
	});
}

/** Answer the next dialog's `choice` with the value a function picks from it. */
function fillNextBy(pick) {
	answerDialog((_dialog, element) => {
		const value = pick(element);
		const select = element.querySelector("select[name='choice']");
		if (value) {
			select.value = value;
			select.dispatchEvent(new Event("change", { bubbles: true }));
		}
	});
}
