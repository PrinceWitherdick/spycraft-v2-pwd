/**
 * Electronics and the environment (milestone M33): batteries running down and recharging, software on a computer
 * and networks, picking up a signal, sealed suits breached and re-sealed, sleep, food and water, Repair and Sabotage,
 * and the resource picks (p143, p225–226, p278–290, p351).
 */
import { useCharge, togglePower } from "../../module/actions/battery.js";
import { applyDamage } from "../../module/actions/damage.js";
import { contagionName, exposeTo } from "../../module/actions/hazards.js";
import { networkComputers, pickUpSignal, runSoftware } from "../../module/actions/electronics.js";
import { resealSuit, suitsRound } from "../../module/actions/sealed.js";
import { needsOf } from "../../module/actions/needs.js";
import { passTimeFor } from "../../module/actions/rest.js";
import { openBag, trainFeat, usePardon } from "../../module/actions/resources.js";
import { postCard } from "../../module/chat/cards.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { expectClean } from "./sheet-checks.js";
import {
	itemForm, FUNDED, advanceClock, applyResult, clickCard, fillNext, flagOf, loc, newMessage, rollGcCheck, setSetting, setting, withDice, SLOW
} from "./helpers.js";

/** A task card's state. */
const taskState = (message) => flagOf(message, "complexTask");

/** Give an actor an item made from data, as a compendium entry would be. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** An Electronic gear pick. */
const electronic = (name, system = {}) => ({ name, type: "gear", system: { category: "E", caliber: 1, ...system } });

/** A sealed biohazard suit, as Table 4.13 prints it, worn. */
const BIOHAZARD = {
	name: "Biohazard suit (sealed)", type: "armor",
	system: {
		caliber: 2, slot: "armor", armorType: "F", damageReduction: "4/4", resistances: "AC15, CN (all), VC4", complexity: "30/+2", worn: true,
		rules: [{ id: "airSupply", kind: "effect", key: "airSupply", value: 30 }, { id: "sealed", kind: "note", text: "Sealed." }]
	}
};

describe("environment", () => {
	it("a timed battery runs down with the clock, and a spent one may run dry (p225–226)", async () => {
		const agent = await makeActor("agent");
		const radio = await own(agent, electronic("Radio, tactical", { battery: "10 min.", powerRating: "2", range: "1 mile", streetValue: "$150" }));
		expect(await togglePower(radio), "switched on").toBe(true);
		// Past its charge: the d20 rolls 15, above 2 × 1, so it keeps going. The clock's hook rolls it, so wait inside.
		await withDice([[15, 20]], async () => {
			await advanceClock(601);
			await waitFor(() => radio.system.power.rolls === 1, { message: "the d20 for the spent charge" });
		});
		expect(radio.system.power.depleted, "depleted").toBe(true);
		expect(radio.system.power.dry, "still going").toBe(false);
		// Another battery life on: the d20 rolls 1, at or below 2 × 2, so it runs dry.
		await withDice([[1, 20]], async () => {
			await advanceClock(601);
			await waitFor(() => radio.system.power.dry, { message: "the power to run dry" });
		});
		expect(radio.system.power.on, "off").toBe(false);
		expect(radio.system.idle, "a dry item does nothing").toBe(true);
		expect(await togglePower(radio), "a dry item won't switch on").toBe(false);
		const count = game.messages.size;
		fillNext();
		await clickPlay(radio, "recharge");
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.battery.recharged", { item: radio.name })), "the recharge card");
		expect(card.content, "1/100 of $150").toContain("$2");
		expect(radio.system.power.dry).toBe(false);
	}, SLOW);

	it("an item measured in uses spends one a use, then rolls (p226)", async () => {
		const agent = await makeActor("agent");
		const boost = await own(agent, { name: "Skill check", type: "mechanism", system: { battery: "1 use", powerRating: "1", caliber: 1 } });
		expect(await useCharge(boost)).toBe(true);
		expect(boost.system.power.depleted).toBe(true);
		expect(await withDice([[2, 20]], () => useCharge(boost)), "a 2 runs dry at the first spent use").toBe(false);
		expect(boost.system.power.dry).toBe(true);
	}, SLOW);

	it("software runs on one computer up to twice its Power Rating, and networks are a Complex Task (p278)", async () => {
		const agent = await makeActor("agent");
		const desktop = await own(agent, electronic("Computer, desktop", { powerRating: "2", complexity: "20/+1" }));
		const first = await own(agent, electronic("Computer software", { powerRating: "3–4", caliber: 2 }));
		const second = await own(agent, electronic("Computer software", { powerRating: "1–2" }));
		expect(first.system.software, "software by name").toBe(true);
		expect(first.system.idle, "not running").toBe(true);
		expect(await runSoftware(first, desktop.id)).toBe(true);
		expect(first.system.idle, "running").toBe(false);
		expect(await runSoftware(second, desktop.id), "3 + 1 is within 4").toBe(true);
		await second.update({ "system.powerRating": "2" });
		expect(await runSoftware(second, ""), "stopped").toBe(true);
		expect(await runSoftware(second, desktop.id), "3 + 2 is past 4").toBe(false);
		const count = game.messages.size;
		fillNext({ machines: 3, power: 4 });
		await networkComputers(agent);
		const task = await newMessage(count, (message) => taskState(message)?.kind === "network", "the network task");
		// Table 4.63: 3–10 machines (2 Challenges, DC 20), highest Power Rating 3–4 (+1, +5).
		expect(taskState(task).dc).toBe(25);
		expect(taskState(task).need).toBe(3);
	}, SLOW);

	it("a degraded signal calls for an Electronics check at Table 4.64's DC (p278)", async () => {
		const agent = await makeActor("agent");
		const bug = await own(agent, electronic("Bug, audio", { powerRating: "5", range: "100 ft." }));
		const count = game.messages.size;
		fillNext({ power: 5, increment: 100, feet: 700, interference: "" });
		fillNext();
		await withDice([[10, 20]], () => pickUpSignal(bug));
		const check = await newMessage(count, (message) => cardState(message)?.skill === "electronics", "the Electronics check");
		expect(cardState(check).dc, "35 − 2 × 5 at 7 increments").toBe(25);
	}, SLOW);

	it("a sealed suit keeps contagions out until a physical attack breaches it, and a Resolve check re-seals it (p286)", async () => {
		const agent = await makeActor("agent");
		const suit = await own(agent, BIOHAZARD);
		expect(suit.system.sealed).toBe(true);
		expect(agent.system.combat.resistances.CN, "contagion all while sealed").toBe("all");
		const kept = await exposeTo(agent, "basic.blisterAgent", "a gas", "inhalation");
		expect(kept, "kept out").toBe(loc("spycraft.sealed.keptOut", { name: agent.name, contagion: contagionName("basic.blisterAgent") }));
		await applyDamage(agent, { amounts: [8], types: ["lethal"], source: "smoke-attack", reason: "a knife" });
		await waitFor(() => suit.system.breach > 0, { message: "the suit to breach" });
		expect(suit.system.dr.melee, "DR halved").toBe(2);
		expect(agent.system.combat.resistances.CN, "no longer immune").not.toBe("all");
		const combat = await CONFIG.Combat.documentClass.create({ scene: null });
		await combat.createEmbeddedDocuments("Combatant", [{ actorId: agent.id }]);
		await withDice([[5, 8]], () => suitsRound(combat));
		expect(suit.system.airUsed, "1d8 minutes of air lost").toBe(5);
		await combat.delete();
		const count = game.messages.size;
		fillNext();
		await withDice([[20, 20]], () => resealSuit(suit));
		const check = await newMessage(count, (message) => cardState(message)?.apply?.kind === "reseal", "the re-seal check");
		expect(cardState(check).dc, "the damage dealt").toBe(suit.system.breach);
		await rollToDc(check, 1);
		await applyResult(check);
		await waitFor(() => suit.system.breach === 0, { message: "the suit re-sealed" });
	}, SLOW);

	it("going without sleep, food and water calls for Fortitude saves as the clock moves (p351)", async () => {
		await setSetting("needsClock", true);
		const user = await CONFIG.User.documentClass.create({ name: "Smoke needs player", role: CONST.USER_ROLES.PLAYER });
		const agent = await makeActor("agent", { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		await advanceClock(60);
		await waitFor(() => needsOf(agent).sleep.since != null, { message: "the clock to start counting" });
		const count = game.messages.size;
		await advanceClock(86400);
		const sleep = await newMessage(count, (message) => cardState(message)?.save?.consequence?.need === "sleep", "the sleep save");
		const water = await newMessage(count, (message) => cardState(message)?.save?.consequence?.need === "water", "the thirst save");
		expect(cardState(sleep).dc).toBe(15);
		expect(cardState(water).dc).toBe(10);
		await waitFor(() => agent.statuses.has("fatigued"), { message: "fatigued after 24 hours awake" });
		await passTimeFor(agent, { seconds: 5 * 3600, resting: true, slept: true, choices: { sleptFull: true, ate: true, drank: true }, endsAt: game.time.worldTime });
		const needs = needsOf(agent);
		expect(needs.sleep.saves, "the count starts over").toBe(0);
		expect(needs.water.since).toBe(game.time.worldTime);
		await user.delete();
	}, SLOW);

	it("Repair fixes a broken item at its Complexity, and Sabotage takes when the item fails its save by 5 (p129–130, p143)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const laptop = await own(agent, electronic("Computer, laptop", { powerRating: "2", complexity: "27/+1", failedSaves: 1, sizeHands: "T/2h", damageSave: "+3" }));
		expect(laptop.system.condition).toBe("broken");
		const repair = await rollGcCheck(agent, "electronics", "repair", { values: { gearGrade: "1" } });
		expect(cardState(repair).dc, "its Complexity DC").toBe(27);
		expect(cardState(repair).apply.kind).toBe("repair");
		await rollToDc(repair, 1);
		await applyResult(repair);
		await waitFor(() => laptop.system.condition === "intact", { message: "the laptop repaired" });

		const sabotage = await rollGcCheck(agent, "electronics", "sabotage", { values: { gearGrade: "1" }, natural: 18 });
		const state = cardState(sabotage);
		expect(state.apply.kind).toBe("sabotage");
		// The laptop saves at d20 + 3 against 10 + half the result: a 1 fails it by plenty.
		await withDice([[1, 20]], async () => {
			await applyResult(sabotage);
			await waitFor(() => laptop.system.sabotage, { message: "the sabotage to take" });
		});
		expect(laptop.system.sabotage.error, "error range from the margin").toBeGreaterThan(0);
		expect(laptop.system.addedError, "checks with it are worse").toBe(laptop.system.sabotage.error);
		// A Search/Perception check at the result spots it.
		await rollGcCheck(agent, "search", "perception", { natural: 20 });
		await waitFor(() => laptop.system.sabotage?.spotted, { message: "the sabotage spotted" });
	}, SLOW);

	it("Skill training lends ranks to 4; Feat training a temporary feat that goes with it (p283–284)", async () => {
		const agent = await makeActor("agent");
		const skills = await own(agent, { name: "Skill training", type: "gear", system: { category: "R", caliber: 2, powerRating: "2" } });
		await skills.update({ "system.trainingRanks": [{ skill: "athletics", ranks: 2 }] });
		expect(agent.system.skills.athletics.trained).toBe(2);
		expect(agent.system.skills.athletics.ranks).toBe(2);
		await skills.update({ "system.trainingRanks": [{ skill: "athletics", ranks: 1 }, { skill: "drive", ranks: 2 }] });
		expect(agent.system.warnings.map((warning) => warning.key), "past its Power Rating").toContain("spycraft.training.overPower");
		const feats = await own(agent, { name: "Feat training", type: "gear", system: { category: "R", caliber: 1 } });
		const featPack = game.packs.get("spycraft-v2-pwd.feats");
		fillNext({ choice: featPack.getUuid((await featPack.getIndex()).find((entry) => entry.name === "Bandage")._id) });
		const feat = await trainFeat(feats);
		expect(feat?.name).toBe("Bandage");
		expect(feat.system.held).toBe("temporary");
		// Chosen again, the new feat takes the old one's place; one that isn't made leaves it (p210's gate refuses a player's).
		const pick = async (name) => fillNext({ choice: featPack.getUuid((await featPack.getIndex()).find((entry) => entry.name === name)._id) });
		await pick("Bandage");
		const again = await trainFeat(feats);
		expect(agent.items.get(feat.id), "the feat trained before gone").toBeFalsy();
		expect(feats.system.trainingFeat).toBe(again.id);
		const refuse = Hooks.on("preCreateItem", (item) => (item.parent === agent ? false : undefined));
		try {
			await pick("Bandage");
			expect(await trainFeat(feats), "nothing taken").toBe(null);
		} finally {
			Hooks.off("preCreateItem", refuse);
		}
		expect(agent.items.get(again.id), "the feat trained before kept").toBeTruthy();
		expect(feats.system.trainingFeat, "and still the one trained").toBe(again.id);
		await feats.delete();
		await waitFor(() => !agent.items.get(again.id), { message: "the lent feat gone with the resource" });
	}, SLOW);

	it("an item's kind may be entered, so a renamed pick keeps working, and \"none\" overrules the name (p278, p284)", async () => {
		const agent = await makeActor("agent");
		const laptop = await own(agent, electronic("Laptop", { powerRating: "2", gearKind: "computer" }));
		const suite = await own(agent, electronic("Office suite", { powerRating: "1", gearKind: "software" }));
		expect(laptop.system.computer, "a computer though its name doesn't say").toBe(true);
		expect(await runSoftware(suite, laptop.id)).toBe(true);
		const coaching = await own(agent, { name: "Coaching", type: "gear", system: { category: "R", caliber: 2, powerRating: "2", gearKind: "skillTraining" } });
		await coaching.update({ "system.trainingRanks": [{ skill: "athletics", ranks: 2 }] });
		expect(agent.system.skills.athletics.trained, "Skill training by its kind").toBe(2);
		const prop = await own(agent, electronic("Computer, laptop", { powerRating: "2", gearKind: "none" }));
		expect(prop.system.computer, "none of them, whatever the name").toBe(false);
		await laptop.update({ "system.gearKind": "" });
		expect(laptop.system.computer, "blank reads the name again").toBe(false);
		const sheet = await itemForm(prop);
		await waitFor(() => sheet.element?.querySelector("select[name='system.gearKind']"), { message: "the kind select" });
		expect(sheet.element.querySelector("select[name='system.gearKind']").value).toBe("none");
		await sheet.close();
	}, SLOW);

	it("a Bag Full of Guns gives a worse weapon from Table 4.67, and a pardon frees those in custody (p283, p288–290)", async () => {
		const agent = await makeActor("agent");
		const bag = await own(agent, { name: "Bag full of guns", type: "gear", system: { category: "R", caliber: 5 } });
		// 2d12 rolling 6 and 6: 12, a Beretta 92.
		const [weapon] = await withDice([[6, 12], [6, 12]], () => openBag(bag));
		expect(weapon?.name).toBe("Beretta 92, 9mm P");
		const plain = await game.packs.get("spycraft-v2-pwd.weapons").getDocument((await game.packs.get("spycraft-v2-pwd.weapons").getIndex()).find((entry) => entry.name === weapon.name)._id);
		expect(weapon.system.errorRange, "1 error range worse").toBe(plain.system.errorRange + 1);
		expect(await openBag(bag), "once a bag").toEqual([]);
		const pardon = await own(agent, { name: "Legal help, pardon", type: "gear", system: { category: "T", caliber: 3, powerRating: "3" } });
		const count = game.messages.size;
		fillNext({ choice: "misdemeanor" });
		await withDice([[4, 8]], () => usePardon(pardon));
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.pardon.release", { hours: 5 })), "the pardon card");
		expect(card.content).toContain(loc("spycraft.pardon.crimes.misdemeanor"));
	}, SLOW);
});

describe("checks aimed at items", () => {
	it("Disable stops an item that fails its save against the result, without breaking it (p128, p141)", async () => {
		const agent = await makeActor("agent");
		const radio = await own(agent, electronic("Radio, base", { powerRating: "5", complexity: "20/+1", damageSave: "+2" }));
		const card = await rollGcCheck(agent, "electronics", "disable", { values: { gearGrade: "1" }, natural: 18 });
		expect(cardState(card).apply.kind).toBe("disable");
		await withDice([[1, 20]], async () => {
			await applyResult(card);
			await waitFor(() => radio.system.disabled, { message: "the radio disabled" });
		});
		expect(radio.system.idle, "it does nothing").toBe(true);
		expect(radio.system.condition, "but isn't broken").toBe("intact");
		await clickPlay(radio, "enable");
		await waitFor(() => !radio.system.disabled, { message: "the radio working again" });
	}, SLOW);

	it("Modify installs an upgrade at the higher Complexity (p129, p142)", async () => {
		const agent = await makeActor("agent");
		const pistol = await own(agent, { name: "Pistol", type: "weapon", system: { category: "servicePistol", complexity: "15/+0" } });
		const sight = await own(agent, { name: "Laser sight", type: "upgrade", system: { target: "weapon", complexity: "25/+1" } });
		const card = await rollGcCheck(agent, "mechanics", "modify", { values: { gearGrade: "1" } });
		expect(cardState(card).dc, "the upgrade's higher DC").toBe(25);
		await rollToDc(card, 1);
		await applyResult(card);
		await waitFor(() => sight.system.installedIn === pistol.id, { message: "the sight installed" });
	}, SLOW);

	it("Optimize boosts a Power Rating for the scene, and the item saves after each use (p129)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const boost = await own(agent, { name: "Skill boost", type: "mechanism", system: { powerRating: "2", caliber: 1, complexity: "30/+2" } });
		const card = await rollGcCheck(agent, "electronics", "optimize", { values: { gearGrade: "1" } });
		expect(cardState(card).dc, "15 + 2 × 5").toBe(25);
		await rollToDc(card, 1);
		// Beating the DC by 10 or more gives one benefit: another +1.
		fillNext({ choice: "extra" });
		await applyResult(card);
		await waitFor(() => boost.system.powerValue === 4, { message: "the Power Rating boosted twice" });
		await withDice([[1, 20]], async () => {
			await clickPlay(boost, "optimizedSave");
			await waitFor(() => boost.system.failedSaves === 1, { message: "the save after use failed" });
		});
		await boost.update({ "system.failedSaves": 0 });
		await clickPlay(boost, "restore");
		await waitFor(() => boost.system.powerValue === 2, { message: "set back" });
	}, SLOW);

	it("a Virus takes its Power Rating less the Anti-Virus's, and a Computers check removes it (p279)", async () => {
		const agent = await makeActor("agent");
		const desktop = await own(agent, electronic("Computer, desktop", { powerRating: "6", complexity: "27/+1" }));
		const guard = await own(agent, electronic("Software, Anti-Virus", { powerRating: "2" }));
		expect(await runSoftware(guard, desktop.id)).toBe(true);
		const virus = await own(agent, electronic("Software, Virus", { powerRating: "5" }));
		await clickPlay(virus, "infect");
		await waitFor(() => desktop.system.viruses.length === 1, { message: "the computer infected" });
		expect(desktop.system.powerValue, "6 − (5 − 2)").toBe(3);
		const count = game.messages.size;
		fillNext();
		// The removal check's die fixed at 15, so it makes the DC set below whatever it would have rolled.
		const card = await withDice([[15, 20]], async () => {
			await clickPlay(desktop, "removeVirus");
			return newMessage(count, (message) => cardState(message)?.apply?.kind === "removeVirus", "the removal check");
		});
		expect(cardState(card).dc, "5 × the Virus's Power Rating").toBe(25);
		await rollToDc(card, 1);
		await applyResult(card);
		await waitFor(() => !desktop.system.viruses.length, { message: "the virus removed" });
		expect(desktop.system.powerValue).toBe(6);
	}, SLOW);
});

describe("environment sheets", () => {
	it("an owned item's sheet shows what it holds and what can be done with it", async () => {
		const agent = await makeActor("agent");
		const items = [
			await own(agent, electronic("Radio, tactical", { battery: "8 hrs.", powerRating: "2", range: "1 mile" })),
			await own(agent, electronic("Computer, laptop", { battery: "2 hrs.", powerRating: "2", powerLost: 1 })),
			await own(agent, electronic("Computer software", { powerRating: "1–2" })),
			await own(agent, { ...BIOHAZARD, system: { ...BIOHAZARD.system, breach: 6, airUsed: 4 } }),
			await own(agent, { name: "Skill training", type: "gear", system: { category: "R", caliber: 1, powerRating: "1" } }),
			await own(agent, { name: "Feat training", type: "gear", system: { category: "R", caliber: 1 } }),
			await own(agent, { name: "Legal help, immunity", type: "gear", system: { category: "T", caliber: 2, powerRating: "4" } }),
			await own(agent, { name: "Guided/indirect strike", type: "gear", system: { category: "R", caliber: 3 } }),
			await own(agent, electronic("Computer, desktop", {
				powerRating: "6", disabled: true, fault: { error: 1, power: 1 }, viruses: [{ name: "Software, Virus", power: 5, lost: 3 }],
				optimized: { boost: 1, scene: String(setting("sceneCount")), noSaves: false, saved: false }
			})),
			await own(agent, electronic("Software, Virus", { powerRating: "5" }))
		];
		for (const item of items) {
			const sheet = await renderSheet(item);
			await waitFor(() => sheet.element?.querySelector(".spycraft-gear-play"), { message: `${item.name}'s play section` });
			expectClean(sheet.element, item.name);
			if (item.name === "Computer, desktop") {
				// Each feature's section in turn: the computer, its core commands, its viruses, then Disable and Optimize.
				const plays = [...sheet.element.querySelectorAll(".spycraft-gear-play [data-play]")].map((button) => button.dataset.play);
				expect(plays).toEqual(["network", "commands", "removeVirus", "enable", "optimizedSave", "restore"]);
			}
			await sheet.close();
		}
	}, SLOW);

	it("a planned strike lands when the clock reaches it (p284)", async () => {
		const agent = await makeActor("agent");
		const state = {
			name: "Guided/indirect strike", caller: agent.uuid, weapon: "Raytheon Javelin missile", immediate: false, attack: 0, formula: "", increment: 0,
			scene: "", point: { x: 0, y: 0 }, due: game.time.worldTime + 3600, hours: 1, status: "called", attackRoll: null
		};
		const card = await postCard(agent, "<p>strike</p>", { flags: { strike: state } });
		const count = game.messages.size;
		await advanceClock(3601);
		await waitFor(() => flagOf(game.messages.get(card.id), "strike")?.status === "landed", { message: "the strike to land" });
		await newMessage(count, (message) => message.content.includes(loc("spycraft.strike.landedByHand", { weapon: state.weapon })), "the GC's note");
	}, SLOW);
});

/** Press a play button on an item's sheet. */
async function clickPlay(item, play) {
	const sheet = item.sheet;
	await sheet.render({ force: true });
	await waitFor(() => sheet.element?.querySelector(`[data-play="${play}"]`), { message: `the ${play} button` });
	sheet.element.querySelector(`[data-play="${play}"]`).click();
}

/** As the GM, set a check card's DC so it succeeds. */
async function rollToDc(message, dc) {
	fillNext({ dc });
	await clickCard(message, "[data-check-action=dc]");
	await waitFor(() => cardState(game.messages.get(message.id))?.dc === dc, { message: "the DC to change" });
}
