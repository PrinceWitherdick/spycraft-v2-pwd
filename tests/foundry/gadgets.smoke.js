/**
 * Gadget Mechanisms in play (milestone M42, p280–283): a gadget's Knowledge DC and Damage save, the choice made when a
 * Mechanism is requested, † Mechanisms that do nothing while off, failed Damage saves that lose Mechanisms, the
 * Attack Mechanism's gadget weapon, Healing, EMP, Skill check, Self-destruct, Invisibility and a miniature gear pick.
 */
import { previewCheck } from "../../module/actions/check.js";
import { gadgetOf } from "../../module/actions/gadgets.js";
import { cardState } from "../../module/chat/check-card.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, fromPack, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { expectClean } from "./sheet-checks.js";
import { fillNext, linked, loc, newMessage, releaseTargets, tokenOf, viewScene, withDice, SLOW } from "./helpers.js";

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** A Mechanism from the gadgets pack, with owned changes. */
async function mechanism(actor, name, system = {}) {
	const data = (await fromPack("gadgets", name)).toObject();
	return own(actor, { ...data, system: { ...data.system, ...system } });
}

/** A gear pick to house a gadget in. */
const housing = (actor, name = "Wristwatch", system = {}) => own(actor, { name, type: "gear", system: { category: "T", caliber: 1, sizeHands: "D/1h", ...system } });

describe("gadgets", () => {
	it("a gadget's Knowledge DC and Damage save follow its Housing's Size and Mechanisms (p280–281)", async () => {
		const agent = await makeActor("agent");
		const watch = await housing(agent);
		const disguised = await mechanism(agent, "Disguised gadget", { housing: watch.id, caliber: 1, powerRating: "2" });
		const durable = await mechanism(agent, "Durable gadget", { housing: watch.id, caliber: 1, powerRating: "2" });
		const gadget = gadgetOf(disguised);
		// Diminutive: DC 38, less 2 for the second Mechanism, plus the Caliber I Disguised gadget's 2.
		expect(gadget.knowledgeDc).toBe(38 - 2 + 2);
		// A gear item without a listed save uses the Size row's +4, plus Durable gadget's 2.
		expect(gadget.save).toBe(4 + 2);
		expect(gadgetOf(watch).count).toBe(2);
		const sheet = await renderSheet(durable);
		expect(sheet.element.textContent.includes(watch.name)).toBe(true);
		expectClean(sheet.element, "a Mechanism's sheet");
		await sheet.close();
	}, SLOW);

	it("a † Mechanism does nothing while off; switching it on takes its battery and boosts the skill chosen (p280, p283)", async () => {
		const agent = await makeActor("agent");
		const boost = await mechanism(agent, "Skill boost", { housing: "Pen", choice: "athletics" });
		const before = previewCheck(agent, "athletics", null, "str").bonus;
		expect(boost.system.idle, "off to start with").toBe(true);
		await runGearPlay(boost, "power");
		await waitFor(() => boost.system.power.on, { message: "the boost switched on" });
		const after = previewCheck(agent, "athletics", null, "str").bonus;
		expect(after - before).toBe(boost.system.powerValue);
		const sheet = await renderSheet(boost);
		expect(sheet.element.querySelector("select[name='system.choice']")?.value).toBe("athletics");
		await sheet.close();
	}, SLOW);

	it("Defense boost raises Defense only while it's on (p281)", async () => {
		const agent = await makeActor("agent");
		const boost = await mechanism(agent, "Defense boost", { housing: "Belt" });
		const before = agent.system.defense.total;
		await runGearPlay(boost, "power");
		await waitFor(() => boost.system.power.on, { message: "the boost switched on" });
		const after = agent.system.defense.total;
		expect(after - before).toBe(boost.system.powerValue);
	}, SLOW);

	it("a failed Damage save loses a random Mechanism, and the last takes the Housing with it (p281)", async () => {
		const agent = await makeActor("agent");
		const watch = await housing(agent);
		const first = await mechanism(agent, "Hidden compartment", { housing: watch.id });
		const second = await mechanism(agent, "Disguised gadget", { housing: watch.id });
		const count = game.messages.size;
		await watch.update({ "system.failedSaves": 1 });
		await waitFor(() => [first, second].filter((item) => item.system.lost).length === 1, { message: "a Mechanism lost" });
		expect(watch.system.failedSaves, "the Housing itself holds").toBe(0);
		await newMessage(count, (message) => message.content.includes(watch.name), "the lost Mechanism's note");
		await watch.update({ "system.failedSaves": 1 });
		await waitFor(() => first.system.lost && second.system.lost, { message: "both Mechanisms lost" });
		await waitFor(() => watch.system.condition === "destroyed", { message: "the Housing destroyed with the last" });
	}, SLOW);

	it("the Attack Mechanism fires as a gadget weapon of the type chosen, spending its use (p281)", async () => {
		const agent = await makeActor("agent");
		const attack = await mechanism(agent, "Attack", { housing: "Pen", choice: "fire", caliber: 3, powerRating: "4", range: "20 ft./10 ft." });
		const count = game.messages.size;
		await runGearPlay(attack, "fireGadget", "direct");
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		const weapon = agent.items.find((item) => item.getFlag(SYSTEM_ID, "gadget")?.mechanism === attack.id);
		expect(weapon.system.category).toBe("gadget");
		expect(weapon.system.damage).toBe("4d6 fire");
		expect(weapon.system.rangeIncrement).toBe(20);
		expect(Boolean(card)).toBe(true);
		expect(attack.system.power.used, "its 1 use spent").toBe(1);
	}, SLOW);

	it("Healing heals the user's wounds and vitality; Self-destruct wrecks the gadget (p282–283)", async () => {
		const agent = await makeActor("agent");
		await agent.update(agent.system.healthUpdate("vitality", 1));
		const healing = await mechanism(agent, "Healing", { housing: "Pen", powerRating: "2" });
		await withDice([[5, 8], [5, 8]], () => runGearPlay(healing, "healGadget"));
		await waitFor(() => agent.system.vitality.value > 1, { message: "vitality healed" });
		expect(agent.system.vitality.value).toBe(Math.min(agent.system.vitality.max, 1 + 10));

		const watch = await housing(agent);
		const destruct = await mechanism(agent, "Self-destruct, remnants", { housing: watch.id });
		fillNext({}, "yes");
		await runGearPlay(destruct, "selfDestruct");
		await waitFor(() => destruct.system.lost && watch.system.condition === "destroyed", { message: "the gadget destroyed" });
	}, SLOW);

	it("Healing asks whom it treats rather than taking a leftover target; a lost Mechanism offers nothing to press (F-066)", async () => {
		const agent = await makeActor("agent", linked);
		const guard = await makeActor("npc", linked);
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: guard, x: 6, y: 5 }]);
		await agent.update(agent.system.healthUpdate("vitality", 1));
		// The guard is still targeted from an earlier attack.
		await tokenOf(guard).setTarget(true, { releaseOthers: true });
		const watch = await housing(agent);
		const healing = await mechanism(agent, "Healing", { housing: watch.id, powerRating: "2" });
		let offered = [];
		answerDialog((_dialog, element) => {
			offered = [...element.querySelectorAll("select[name=choice] option")].map((option) => option.value);
			// The user is the first choice, and the default.
			return undefined;
		});
		await withDice([[5, 8], [5, 8]], () => runGearPlay(healing, "healGadget"));
		releaseTargets();
		expect(offered, "the user, then the guard targeted").toEqual([agent.uuid, guard.uuid]);
		await waitFor(() => agent.system.vitality.value > 1, { message: "the user healed" });

		// Lost with its gadget, the Mechanism's Use and Recharge are gone, and pressing them anyway says why.
		await healing.update({ "system.lost": true });
		const plays = gearPlayContext(healing)?.buttons.map((entry) => entry.play) ?? [];
		expect(plays).not.toContain("use");
		expect(plays).not.toContain("recharge");
		expect(gearPlayContext(healing).lines.join(" ")).toContain(loc("spycraft.battery.brokenLine"));
		const used = healing.system.power.used;
		expect(await runGearPlay(healing, "use")).toBe(false);
		expect(healing.system.power.used, "no use spent").toBe(used);
	}, SLOW);

	it("an EMP shorts out a device with no Power Rating, and one whose Power Rating the d10 meets (p281)", async () => {
		const agent = await makeActor("agent", linked);
		const victim = await makeActor("agent", linked);
		const phone = await own(victim, { name: "Cell phone", type: "gear", system: { category: "E", caliber: 1 } });
		const laptop = await own(victim, { name: "Laptop", type: "gear", system: { category: "E", caliber: 2, powerRating: "6" } });
		const strong = await own(victim, { name: "Mainframe", type: "gear", system: { category: "E", caliber: 4, powerRating: "9" } });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: victim, x: 6, y: 5 }]);
		const emp = await mechanism(agent, "EMP", { housing: "Pen", caliber: 2, range: "5 ft." });
		// Cell phone: no roll. Laptop: d10 of 6 meets PR 6. Mainframe: 6 against PR 9.
		await withDice([[6, 10], [6, 10]], () => runGearPlay(emp, "pulseGadget"));
		await waitFor(() => phone.system.condition === "broken" && laptop.system.condition === "broken", { message: "the devices shorted" });
		expect(strong.system.condition).toBe("intact");
	}, SLOW);

	it("the Skill check Mechanism rolls its check at 4 a Power Rating, with no result cap (p283)", async () => {
		const agent = await makeActor("agent");
		const lockpick = await mechanism(agent, "Skill check", { housing: "Pen", choice: "security.disable", caliber: 2, powerRating: "2" });
		const count = game.messages.size;
		await runGearPlay(lockpick, "gadgetCheck");
		const card = await newMessage(count, (message) => cardState(message)?.skill === "security", "the check card");
		expect(cardState(card).bonus).toBe(8);
		expect(cardState(card).cap).toBe(null);
	}, SLOW);

	it("Invisibility makes its wearer invisible while it's on (p283)", async () => {
		const agent = await makeActor("agent");
		const cloak = await mechanism(agent, "Invisibility", { housing: "Coat" });
		await runGearPlay(cloak, "power");
		await waitFor(() => agent.statuses.has("invisible"), { message: "invisible" });
		await runGearPlay(cloak, "power");
		await waitFor(() => !agent.statuses.has("invisible"), { message: "visible again" });
	}, SLOW);

	it("a miniature gear pick has +15/+2 Complexity, half its weight, and the Power Rating boost beside it (p281–282)", async () => {
		const agent = await makeActor("agent");
		const pen = await housing(agent, "Fountain pen", { sizeHands: "F/1h" });
		const scanner = await own(agent, { name: "Bug scanner", type: "gear", system: { category: "E", caliber: 2, weight: 4, complexity: "20/+1", powerRating: "3", sizeHands: "D/1h" } });
		await mechanism(agent, "Gear pick, miniature", { housing: pen.id, choice: scanner.id, caliber: 2 });
		await mechanism(agent, "Power Rating boost", { housing: pen.id, caliber: 2, powerRating: "+1" });
		await waitFor(() => scanner.system.miniature, { message: "the scanner miniaturized" });
		expect(scanner.system.complexityParts).toEqual({ dc: 35, error: 3 });
		expect(scanner.system.carriedWeight).toBe(2);
		expect(scanner.system.powerValue).toBe(4);
	}, SLOW);
});
