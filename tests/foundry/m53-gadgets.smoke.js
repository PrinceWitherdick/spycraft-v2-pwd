/**
 * M53: the gadget Mechanisms M42 left as notes (p280–282). Burrow gives its user the burrow quality, a hidden
 * compartment holds an item a Notice check may find, the Incinerator burns what's inside and makes a character
 * caught in it save, Incorporeal lets physical damage pass through and walks through walls, and a Housing that isn't
 * carried is worked only by Remote control.
 */
import { rollQuickCheck } from "../../module/actions/check.js";
import { applyDamage } from "../../module/actions/damage.js";
import { gadgetOf } from "../../module/actions/gadgets.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { housingBurrow } from "../../module/rules/gadgets.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, fromPack, it, makeActor, stage, waitFor } from "./harness.js";
import { SLOW, clickCard, everyDie, fillNext, flagOf, linked, loc, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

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

/** A gear item of some Size and Damage save. */
const thing = (actor, name, sizeHands = "D/1h", damageSave = "") => own(actor, { name, type: "gear", system: { category: "T", caliber: 1, sizeHands, damageSave } });

/** The sheet's "In play" lines and button keys. */
function play(item) {
	const context = gearPlayContext(item) ?? { lines: [], buttons: [] };
	return { lines: context.lines, buttons: context.buttons.map((entry) => entry.play) };
}

/** Whether a card's text says something, as the reader sees it. */
function says(message, text) {
	const div = document.createElement("div");
	div.innerHTML = message.content;
	return div.textContent.includes(text);
}

const signed = (value) => (value < 0 ? `${value}` : `+${value}`);

describe("m53-gadgets", () => {
	it("Burrow gives its user the burrow quality while it's on, or shows what the Housing tunnels through (p280, p448)", async () => {
		const agent = await makeActor("agent");
		const watch = await thing(agent, "Wristwatch");
		const burrow = await mechanism(agent, "Burrow", { housing: watch.id });
		expect(agent.system.burrow, "off").toBe(null);
		await runGearPlay(burrow, "switchGadget");
		const str = agent.system.attributes.str.value;
		await waitFor(() => agent.system.burrow, { message: "the burrow quality" });
		expect(agent.system.burrow).toEqual({ through: Math.ceil(str / 2), sealedUpTo: 6 });
		expect(play(burrow).lines).toContain(loc("spycraft.gadgets.burrowYou", { through: `+${Math.ceil(str / 2)}`, sealed: "+6" }));
		stage("the Housing burrows instead");
		await burrow.update({ "system.choice": "housing" });
		await waitFor(() => agent.system.burrow === null, { message: "not the user's" });
		const save = gadgetOf(burrow).save;
		const housing = housingBurrow(save);
		expect(play(burrow).lines).toContain(loc("spycraft.gadgets.burrowHousing", { through: signed(housing.through), sealed: signed(housing.sealedUpTo), save: signed(save) }));
	}, SLOW);

	it("a hidden compartment holds a smaller item, and a Notice check aimed at its bearer gives the GC DC 25 to compare (p281)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const case_ = await thing(agent, "Cigarette case", "T/1h");
		const pick = await thing(agent, "Lock pick", "F/1h");
		const book = await thing(agent, "Paperback", "T/1h");
		const compartment = await mechanism(agent, "Hidden compartment", { housing: case_.id, choice: pick.id });
		expect(play(compartment).lines).toContain(loc("spycraft.gadgets.compartmentFind", { dc: 25 }));
		const tooBig = loc("spycraft.gadgets.compartmentTooBig", { item: book.name, size: loc("spycraft.sizes.T") });
		expect(play(compartment).lines).not.toContain(tooBig);
		await compartment.update({ "system.choice": book.id });
		expect(play(compartment).lines, "a Tiny book in a Tiny case").toContain(tooBig);
		await compartment.update({ "system.choice": pick.id });
		stage("the guard's Notice check");
		const guard = await makeActor("npc", { system: { category: "special" } });
		const count = game.messages.size;
		const card = await withDice(everyDie(20), () => rollQuickCheck(guard, { skill: "notice", check: "awareness", attribute: "wis", aimedAt: agent }));
		expect(cardState(card).compartmentSpot?.compartments).toEqual([{ housing: case_.name, item: pick.name }]);
		await clickCard(card, "[data-card-extra=compartmentSpot]");
		const result = cardOutcome(cardState(card)).result;
		const key = result >= 25 ? "compartmentFound" : "compartmentMissed";
		const line = loc(`spycraft.gadgets.${key}`, { name: guard.name, target: agent.name, housing: case_.name, item: pick.name, dc: 25, result });
		const report = await newMessage(count, (message) => says(message, line), "the GC's report");
		expect(report.whisper.length, "for the GC alone").toBeGreaterThan(0);
		await waitFor(() => flagOf(card, "compartmentSpot"), { message: "compared once" });
	}, SLOW);

	it("the Incinerator destroys or breaks what's inside, and a character caught in it saves or dies, which is murder (p281)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const victim = await makeActor("agent", linked);
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: victim, x: 6, y: 5 }]);
		await tokensDrawn(agent, victim);
		const briefcase = await thing(agent, "Briefcase", "S/1h", "+4");
		const papers = await thing(agent, "Papers", "F/1h", "+1");
		const strongbox = await thing(agent, "Strongbox", "T/1h", "+8");
		const ingot = await thing(agent, "Ingot", "D/1h", "+12");
		await mechanism(agent, "Hidden compartment", { housing: briefcase.id, choice: papers.id });
		const burner = await mechanism(agent, "Incinerator, low-grade", { housing: briefcase.id });
		expect(play(burner).buttons).toContain("incinerate");
		tokenOf(victim).setTarget(true, { releaseOthers: true });
		const reputation = agent.system.reputation;
		const charge = JSON.stringify(burner.system.power);
		const count = game.messages.size;
		// Papers start ticked (in the compartment); tick the strongbox, the ingot and the victim too.
		fillNext({ [strongbox.id]: true, [ingot.id]: true, victim: true });
		const save = await withDice(everyDie(1), () => runGearPlay(burner, "incinerate"));
		await waitFor(() => papers.system.condition === "destroyed", { message: "the papers burned" });
		expect(papers.getFlag(SYSTEM_ID, "traceless"), "no forensic evidence").toBe(true);
		expect(strongbox.system.condition).toBe("broken");
		expect(ingot.system.condition).toBe("intact");
		expect(briefcase.system.condition, "the Housing is fireproofed").toBe("intact");
		expect(JSON.stringify(burner.system.power), "a use spent").not.toBe(charge);
		stage("the victim's save");
		expect(cardState(save)?.save?.consequence?.type).toBe("incinerated");
		expect(cardState(save).dc).toBe(18);
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => victim.statuses.has("dead"), { message: "the body destroyed" });
		await waitFor(() => agent.system.reputation === reputation - 10, { message: "murder costs 10 Reputation" });
		await newMessage(count, (message) => says(message, loc("spycraft.gadgets.bodyDestroyed", { name: victim.name })), "the report");
		releaseTargets();
	}, SLOW);

	it("Incorporeal lets physical damage pass through, sinks a fall, opens Phase, and the GC settles what's left inside when it ends (p281–282)", async () => {
		const agent = await makeActor("agent");
		const ghost = await mechanism(agent, "Incorporeal", { housing: "Belt" });
		await runGearPlay(ghost, "power");
		await waitFor(() => agent.system.featEffects?.incorporeal, { message: "incorporeal" });
		const vitality = agent.system.vitality.value;
		let count = game.messages.size;
		await applyDamage(agent, { amounts: [8], types: ["lethal"], reason: "a punch" });
		expect(agent.system.vitality.value, "the punch passes through").toBe(vitality);
		await newMessage(count, (message) => says(message, loc("spycraft.gadgets.passesThrough", { name: agent.name, types: "lethal" })), "the report");
		count = game.messages.size;
		await applyDamage(agent, { amounts: [12], types: ["falling"], reason: "a fall" });
		expect(agent.system.vitality.value).toBe(vitality);
		await newMessage(count, (message) => says(message, loc("spycraft.gadgets.sinksIn", { name: agent.name, feet: 12 })), "sinks 12 ft.");
		await applyDamage(agent, { amounts: [3], types: ["fire"], reason: "a flame" });
		await waitFor(() => agent.system.vitality.value < vitality, { message: "fire still burns" });
		stage("the Phase movement action");
		const phase = CONFIG.Token.movement.actions.phase;
		expect(Boolean(phase), "registered").toBe(true);
		expect(phase.walls, "walls don't stop it").toBe(null);
		expect(phase.canSelect(agent.prototypeToken)).toBe(true);
		stage("solid again");
		count = game.messages.size;
		await runGearPlay(ghost, "power");
		await waitFor(() => !agent.system.featEffects?.incorporeal, { message: "solid" });
		const note = await newMessage(count, (message) => flagOf(message, "solidAgain"), "the solid-again note");
		expect(phase.canSelect(agent.prototypeToken), "no Phase once solid").toBe(false);
		await clickCard(note, "[data-solid-again=torso]");
		await waitFor(() => agent.system.wounds.value === -20 && agent.statuses.has("dead"), { message: "−20 wounds" });
	}, SLOW);

	it("a Housing that isn't carried is worked only by Remote control, whose remote picks up a signal (p282)", async () => {
		const agent = await makeActor("agent");
		const car = await thing(agent, "Toy car", "S/1h");
		const burner = await mechanism(agent, "Incinerator, high-grade", { housing: car.id });
		await car.update({ "system.carried": false });
		expect(play(burner).buttons, "out of reach").not.toContain("incinerate");
		expect(play(burner).lines).toContain(loc("spycraft.gadgets.outOfReach"));
		const remote = await mechanism(agent, "Remote control (with movement)", { housing: car.id });
		expect(play(burner).buttons, "by remote").toContain("incinerate");
		expect(play(burner).lines).toContain(loc("spycraft.gadgets.byRemote"));
		expect(play(remote).buttons, "the Listen button").toContain("signal");
		expect(play(remote).lines).toContain(loc("spycraft.gadgets.remoteWalks", { speed: 20 }));
	}, SLOW);
});
