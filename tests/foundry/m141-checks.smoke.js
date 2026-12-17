/**
 * M141: skill-check side rules played through the system's own documents. Authenticate's verdict and its reversal on
 * an error (p112), an optimized item's save after it's used (p122, p129, p142), a Sabotage error's tell and a Disable
 * critical failure's false result (p128–130, p141–143), running jumps in heavy armor (p109), Swim's and Climb's
 * distances, towing and lifting (p116, p119–120), spotting a skydiver (p111), a retry waiting out the failed try
 * (p104), a Stealth threat lost past 30 ft. (p122), the Sizes a stash and a Conceal Action take (p161–162), Profession
 * only in a disguise (p148), a disguise's next look on the clock (p132), and an Ambush critical success's two actions
 * (p170).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { sceneEpoch } from "../../module/actions/check-results.js";
import { combatantBudget } from "../../module/actions/combat-actions.js";
import { getConflict, rollForSide } from "../../module/actions/conflict.js";
import { applyDamage } from "../../module/actions/damage.js";
import { concentrationDc } from "../../module/rules/concentration.js";
import { keyOf } from "../../module/actions/hazards.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { liftOnClimb, swimFeet } from "../../module/rules/athletics.js";
import { spendAction } from "../../module/rules/initiative.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, sceneWithTokens, stage, waitFor } from "./harness.js";
import {
	FUNDED, SLOW, advanceClock, agentWithGear, everyDie, flagOf, applyResult, clickCard, fight, fillNext, linked, loc, newMessage, pause, releaseTargets, rendered, rollGcCheck,
	setSetting, tokenOf, tokensDrawn, viewScene, warnedBy, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** An Electronic gear pick. */
const electronic = (name, system = {}) => ({ name, type: "gear", system: { category: "E", caliber: 1, ...system } });

/** A message's text as it reads, the HTML escapes undone. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Wait for a message posted since `count` that reads a localized line. */
const lineSince = (count, key, data) => {
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a message saying "${text}"`);
};

/** A card's text as it renders. */
const cardText = async (message) => (await rendered(message)).textContent;

/** As the GC, spend action dice from the pool to turn a card's error into a critical failure. */
async function activateError(card, dice = 1) {
	stage(`activating the error with ${dice}`);
	await setSetting("gcActionDice", 6);
	fillNext({ value: dice });
	await clickCard(card, "[data-check-action=error]");
	await waitFor(() => cardState(game.messages.get(card.id))?.errorDice === dice, { message: `${dice} error dice on the card` });
}

/** As the roller, spend 1 action die to turn a card's threat into a critical success. */
async function activateThreat(card) {
	stage("activating the threat");
	fillNext({ value: 1 });
	await clickCard(card, "[data-check-action=threat]");
	await waitFor(() => cardState(game.messages.get(card.id))?.threatDice === 1, { message: "the threat activated" });
}

/** Answer the next roll dialog, unticking its retry box: a check of its own, not a retry of the last. */
const freshTry = () => answerDialog((_dialog, element) => {
	const retry = element.querySelector("[name=retry]");
	if (retry) retry.checked = false;
	return undefined;
});

/**
 * A Level 1 Soldier with 4 ranks of Medicine and Wis 14, whose First Aid may succeed: only one that does leaves work to
 * keep at (F-038), and an untrained check's result cap of 15 can't make a wounded patient's DC.
 * @returns {Promise<Actor>}
 */
async function medic() {
	const healer = await makeActor("agent", { ...linked, system: { attributes: { wis: { base: 14 } }, skills: { medicine: { bought: [4] } } } });
	const [soldier] = await giveItems(healer, "classes", "Soldier");
	await healer.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
	await waitFor(() => healer.system.skills.medicine.ranks === 4, { message: "the medic's ranks" });
	return healer;
}

/** The lingering line's opening words, which a card's reason holds while an earlier effect lingers. */
const lingeringWords = () => loc("spycraft.lingering.line", { effects: "" }).trim();

describe("m141-checks", () => {
	it("Authenticate's error finds a genuine item a fake, which only the GC knows (p112)", async () => {
		releaseTargets();
		await endScene();
		const clerk = await makeActor("agent", { name: "Smoke Clerk" });
		const card = await rollGcCheck(clerk, "analysis", "authenticate", { values: { dc: 40 }, natural: 1 });
		expect(cardState(card).apply.kind).toBe("authenticate");
		const count = game.messages.size;
		await applyResult(card);
		await lineSince(count, "spycraft.authenticate.believes.fake", { name: clerk.name });
		const report = await lineSince(count, "spycraft.authenticate.wrong");
		expect(report.whisper.length, "the truth whispered to the GC").toBeGreaterThan(0);
	});

	it("an optimized item saves after a check made with it, until its no-more-saves benefit has a pass (p122, p129, p142)", async () => {
		const agent = await makeActor("agent", FUNDED);
		// A save bonus no die can fail at DC 15 + 3 × 3.
		const scanner = await own(agent, electronic("Smoke scanner", { powerRating: "3", damageSave: "+30" }));
		await scanner.update({ "system.optimized": { boost: 1, noSaves: true, saved: false, scene: sceneEpoch() } });
		stage("a check made with it");
		let count = game.messages.size;
		await rollGcCheck(agent, "notice", "awareness", { values: { dc: 10, madeWith: scanner.id } });
		const title = loc("spycraft.repair.optimizeCard", { item: scanner.name });
		await newMessage(count, (message) => textOf(message).includes(title), "the scanner's save");
		await waitFor(() => scanner.system.optimized?.saved, { message: "the save passed with the benefit" });
		stage("no more saves this scene");
		count = game.messages.size;
		await rollGcCheck(agent, "notice", "awareness", { values: { dc: 10, madeWith: scanner.id } });
		await new Promise((resolve) => setTimeout(resolve, 800));
		expect(game.messages.contents.slice(count).some((message) => textOf(message).includes(title)), "no second save").toBe(false);
	});

	it("a Sabotage error shows the next opponent who uses the item; a Disable critical failure seems to work (p128–130, p141–143)", async () => {
		releaseTargets();
		const saboteur = await makeActor("agent", { name: "Smoke Saboteur", ...linked, ...FUNDED });
		const victim = await makeActor("agent", { name: "Smoke Victim", ...linked });
		const radio = await own(victim, electronic("Smoke radio", { complexity: "20/+1", powerRating: "2" }));
		await sceneWithTokens([{ actor: saboteur, x: 2, y: 2 }, { actor: victim, x: 3, y: 2 }]);
		await tokensDrawn(saboteur, victim);
		tokenOf(victim).setTarget(true, { releaseOthers: true });
		// Grasp's touch attack on the victim's radio hits first (p103), then the check errs.
		fillNext({ gearGrade: "1" });
		const error = await withDice([[20, 20], [1, 20]], () => rollSkillCheck(saboteur, "electronics", { check: "sabotage" }));
		await applyResult(error);
		await waitFor(() => radio.getFlag(SYSTEM_ID, "tamperTell"), { message: "the tell left on the radio" });
		releaseTargets();
		stage("the victim uses it");
		// Optimized this scene, past its saves, so the Made with drop-down offers it.
		await radio.update({ "system.optimized": { boost: 1, noSaves: true, saved: true, scene: sceneEpoch() } });
		const count = game.messages.size;
		await rollGcCheck(victim, "notice", "awareness", { values: { dc: 10, madeWith: radio.id } });
		await lineSince(count, "spycraft.repair.tampered", { name: victim.name, item: radio.name });
		await waitFor(() => !radio.getFlag(SYSTEM_ID, "tamperTell"), { message: "the tell spent" });
		stage("a Disable critical failure");
		await endScene();
		const gadget = await own(saboteur, electronic("Smoke gadget", { complexity: "20/+1" }));
		const critical = await rollGcCheck(saboteur, "electronics", "disable", { values: { gearGrade: "1" }, natural: 1 });
		expect(cardState(critical).apply.item).toBe(gadget.uuid);
		await activateError(critical, 1);
		const before = game.messages.size;
		await applyResult(critical);
		await lineSince(before, "spycraft.repair.looksDone.disable", { name: saboteur.name, item: gadget.name });
		expect(gadget.system.disabled, "not really disabled").toBe(false);
	}, SLOW);

	it("a running jump is refused in full armor, a standing one isn't (Table 2.11, p109)", async () => {
		const agent = await makeActor("agent");
		await own(agent, { name: "Smoke hardsuit", type: "armor", system: { caliber: 2, slot: "armor", armorType: "F", damageReduction: "4/4", worn: true } });
		await waitFor(() => agent.system.combat?.armorType === "F", { message: "the full armor worn" });
		const pick = (row) => ({ values: { dcTable: JSON.stringify({ name: "jump", picks: [{ group: "kind", row }] }) } });
		const warnings = await warnedBy(() => rollGcCheck(agent, "acrobatics", "jump", pick("running")));
		expect(warnings).toContain(loc("spycraft.jump.noRun.armor", { name: agent.name, jump: loc("spycraft.jump.kinds.running") }));
		const standing = await rollGcCheck(agent, "acrobatics", "jump", pick("standing"));
		expect(cardState(standing).apply.kind).toBe("jump");
	});

	it("a Swim card gives the distance and the tow, and a Climb card the lift (p116, p119–120)", async () => {
		const agent = await makeActor("agent");
		const heavy = agent.system.loadout.carrying.capacity.heavy;
		const swim = await rollGcCheck(agent, "athletics", "swim", { values: { dc: 10 }, natural: 19 });
		const swimText = await cardText(swim);
		expect(swimText).toContain(loc("spycraft.swim.line", { feet: swimFeet("success", 30) }));
		expect(swimText).toContain(loc("spycraft.swim.towLine", { feet: 3, most: 2, pounds: heavy * 2 }));
		await endScene();
		const climb = await rollGcCheck(agent, "athletics", "climb", { values: { dc: 10 }, natural: 19 });
		expect(await cardText(climb)).toContain(loc("spycraft.climb.liftLine", liftOnClimb(30, heavy)));
	});

	it("the GC rolls the open parachute's time and the spotters' checks from a Skydiving card (Table 2.12, p111)", async () => {
		releaseTargets();
		const diver = await makeActor("agent", { name: "Smoke Diver", ...linked });
		const watcher = await makeActor("npc", { name: "Smoke Watcher", ...linked });
		await sceneWithTokens([{ actor: diver, x: 2, y: 2 }, { actor: watcher, x: 8, y: 2 }]);
		const picks = [{ group: "dive", row: "tier1" }];
		const card = await rollGcCheck(diver, "acrobatics", "skydiving", { values: { dc: 20, dcTable: JSON.stringify({ name: "skydiving", picks }) }, natural: 15 });
		const count = game.messages.size;
		fillNext({ check: "search.perception" });
		fillNext({ [tokenOf(watcher).id]: true });
		fillNext({});
		// Every die on its third face: 3d4 rounds open.
		await withDice(everyDie(3, 4), async () => {
			await clickCard(card, "[data-card-extra=spotSkydiver]");
			await lineSince(count, "spycraft.skydive.open.round", { count: 9 });
		});
		const spot = await newMessage(count, (message) => cardState(message)?.check === "perception" && cardState(message)?.actor === watcher.uuid, "the watcher's check");
		expect(cardState(spot).dc, "the HA/LO opening at 1,000 ft.").toBe(30);
	});

	it("a failed 1-minute check can't be retried until a minute has passed (p104)", async () => {
		await endScene();
		const agent = await makeActor("agent");
		const failed = await rollGcCheck(agent, "falsify", "coverUp", { values: { dc: 40 }, more: [{}], natural: 2 });
		expect(cardState(failed).time?.unit).toBe("minute");
		expect(Number.isFinite(cardState(failed).rolledAt), "stamped with the world time").toBe(true);
		stage("at once");
		// The GC's overrule is asked, and left at no.
		const before = game.messages.size;
		const warnings = await warnedBy(() => rollGcCheck(agent, "falsify", "coverUp", { values: { dc: 40, retry: true } }));
		expect(warnings.join(" ")).toContain(loc("spycraft.check.retry.tooSoon", { check: loc("spycraft.skills.falsify") + " / " + loc("spycraft.checks.coverUp"), time: "1 " + loc("spycraft.building.unitOne.minute") }));
		expect(game.messages.contents.slice(before).some((message) => cardState(message)?.check === "coverUp"), "refused").toBe(false);
		stage("after the minute");
		await advanceClock(60);
		const retried = await rollGcCheck(agent, "falsify", "coverUp", { values: { dc: 40, retry: true }, more: [{}] });
		expect(cardState(retried).retry?.count).toBe(1);
	});

	it("a Stealth threat's edge holds nearby and is lost past 30 ft. (p122, p163)", async () => {
		releaseTargets();
		await endScene();
		const agent = await makeActor("agent", linked);
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await tokensDrawn(agent);
		const threat = await rollGcCheck(agent, "blend", "stealth", { natural: 20, more: [{}] });
		expect(cardState(threat).scoredAt?.x).toBe(200);
		const near = await rollGcCheck(agent, "blend", "stealth", { natural: 12, more: [{}] });
		expect(cardState(near).reason ?? "", "the threat lingers").toContain(lingeringWords());
		stage("moving 50 ft.");
		await tokenOf(agent).document.update({ x: 1200 });
		await waitFor(() => tokenOf(agent)?.document.x === 1200, { message: "the token moved" });
		const far = await rollGcCheck(agent, "blend", "stealth", { natural: 12, more: [{}] });
		expect(cardState(far).reason ?? "", "the threat gone").not.toContain(lingeringWords());
	});

	it("a stash on a person and a Conceal Action offer only the Sizes that fit, and refuse a bigger one (p161–162)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await tokensDrawn(agent);
		const sizesIn = [];
		const offered = (into) => answerDialog((_dialog, element) => {
			into.push(...[...element.querySelectorAll("[name=itemSize] option")].map((option) => option.value));
			return undefined;
		});
		stage("a stash on a Medium person");
		fillNext({ dc: "5" });
		offered(sizesIn);
		await withDice([[12, 20]], () => rollSkillCheck(agent, "sleightOfHand", { check: "stashItemPerson" }));
		expect(sizesIn).toEqual(["N", "F", "D", "T", "S"]);
		await endScene();
		stage("a Conceal Action");
		const actionSizes = [];
		fillNext({ dc: "5" });
		offered(actionSizes);
		await withDice([[12, 20]], () => rollSkillCheck(agent, "sleightOfHand", { check: "concealAction" }));
		expect(actionSizes).toEqual(["", "N", "F", "D", "T"]);
		await endScene();
		stage("a Medium item forced in");
		fillNext({ dc: "5" });
		answerDialog((_dialog, element) => {
			const select = element.querySelector("[name=itemSize]");
			select.insertAdjacentHTML("beforeend", "<option value=\"M\">M</option>");
			select.value = "M";
			return undefined;
		});
		const warnings = await warnedBy(() => withDice([[12, 20]], () => rollSkillCheck(agent, "sleightOfHand", { check: "stashItemPerson" })));
		expect(warnings).toContain(loc("spycraft.detection.tooBig", { size: loc("spycraft.sizes.M"), name: agent.name, steps: 1 }));
	});

	it("Profession stands in for Deception only in a disguise (p148)", async () => {
		await endScene();
		// Ranks need Career Levels, and a misc bonus makes Profession's differ from Bluff's (as m58-skills does).
		const agent = await agentWithGear([]);
		await agent.update({ "system.skills.profession.bought": [4], "system.skills.profession.misc": 3 });
		await waitFor(() => agent.system.skills.profession.ranks >= 1, { message: "the Profession ranks" });
		const plain = await withDice([[10, 20]], async () => {
			fillNext({ dc: "10", professionPose: true });
			return rollSkillCheck(agent, "bluff", { check: "deception" });
		});
		expect((cardState(plain).modifiers ?? []).some((modifier) => modifier.label === "profession"), "no disguise, no stand-in").toBe(false);
		stage("in a disguise");
		const disguise = await rollGcCheck(agent, "falsify", "disguise", { natural: 15 });
		await applyResult(disguise);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "disguise"), { message: "the disguise worn" });
		await endScene();
		const posed = await withDice([[10, 20]], async () => {
			fillNext({ dc: "10", professionPose: true });
			return rollSkillCheck(agent, "bluff", { check: "deception" });
		});
		expect(cardState(posed).reason ?? "").toContain(loc("spycraft.check.professionPoseLine"));
	});

	it("an observer who bought a disguise is due to look again after an hour on the clock (p132)", async () => {
		releaseTargets();
		await endScene();
		const agent = await makeActor("agent");
		const guard = await makeActor("npc", { name: "Smoke Guard" });
		const disguise = await rollGcCheck(agent, "falsify", "disguise", { natural: 18 });
		await applyResult(disguise);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "disguise"), { message: "the disguise kept" });
		const ref = { kind: "disguise", holder: agent.uuid, id: disguise.id };
		fillNext({});
		fillNext({ familiarity: "stranger", attitude: "" });
		const look = await withDice([[2, 20]], () => rollSkillCheck(guard, "notice", { check: "awareness", cardExtra: { facade: ref } }));
		const start = game.time.worldTime;
		await applyResult(look);
		const watch = await waitFor(() => agent.getFlag(SYSTEM_ID, "disguise")?.watches?.[keyOf(guard.uuid)], { message: "the guard's record" });
		expect(watch.seen, "bought it").toBe(false);
		expect(watch.dueAt).toBe(start + 3600);
		stage("an hour on");
		const count = game.messages.size;
		await advanceClock(3600);
		const prompt = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.facadeRecheck, "the GC's prompt");
		expect(prompt.flags[SYSTEM_ID].facadeRecheck.observer).toBe(guard.uuid);
		await rendered(prompt, (element) => element.querySelector("[data-note-action=seeThrough]"));
		await waitFor(() => agent.getFlag(SYSTEM_ID, "disguise")?.watches?.[keyOf(guard.uuid)]?.prompted, { message: "prompted once" });
	}, SLOW);

	it("an Ambush critical success gives its ambushers 2 actions in the surprise round (p170)", async () => {
		releaseTargets();
		await endScene();
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 6 } } });
		const mark = await makeActor("npc", { name: "Smoke Mark", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: mark, x: 6, y: 2, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, mark);
		const card = await rollGcCheck(agent, "tactics", "ambush", { values: { dc: 5 }, more: [{ choice: "quick" }], natural: 20 });
		await activateThreat(card);
		await applyResult(card);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "ambush")?.actions === 2, { message: "the 2-action edge" });
		stage("the fight");
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		await waitFor(() => combat.isSurpriseRound, { message: "the surprise round" });
		const ours = combat.combatants.find((combatant) => combatant.actor === agent);
		const budget = combatantBudget(ours);
		expect(budget.surpriseActions).toBe(2);
		expect(spendAction({ spent: 1, actions: 1, time: "half", budget }).over, "a second half action").toBe(false);
	}, SLOW);

	it("Concentration adds Table 2.37's rows: the scene's heavy rain, then the GC's distractions (p149)", async () => {
		releaseTargets();
		await endScene();
		const healer = await medic();
		const patient = await makeActor("npc", { system: { category: "special" }, ...linked });
		const scene = await sceneWithTokens([{ actor: healer, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }]);
		await scene.setFlag(SYSTEM_ID, "weather.precipitation", "heavy");
		const combat = await fight([tokenOf(healer), tokenOf(patient)], [20, 10]);
		await combat.startCombat();
		await patient.update(patient.system.healthUpdate("vitality", patient.system.vitality.max - 4));
		await tokensDrawn(healer, patient);
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		// Heavy rain takes 4 from a Vision-tagged check such as First Aid (Table 5.14, p353): 18 + 6 − 4 makes DC 17.
		await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" }, natural: 18 });
		await waitFor(() => healer.statuses.has("concentrating"), { message: "concentrating on First Aid" });
		releaseTargets();
		const count = game.messages.size;
		await applyDamage(healer, { amounts: [5], types: ["lethal"], ignoreDr: true, reason: "smoke" });
		const prompt = await newMessage(count, (message) => flagOf(message, "concentrationPrompt"), "the Concentration prompt");
		stage("the rain alone");
		const rain = await rollGcCheck(healer, "resolve", "concentration", { natural: 15 });
		expect(cardState(rain).dc, "heavy rain is moderately distracting").toBe(concentrationDc({ damage: 5, statuses: healer.statuses, situations: ["moderate"] }).dc);
		stage("the GC's distractions");
		fillNext({ motion: "violent", shouting: "crowdShouting", blast: "minorBlast" });
		await clickCard(prompt, "[data-concentration-action=situations]");
		await waitFor(() => healer.effects.find((effect) => effect.statuses.has("concentrating"))?.getFlag(SYSTEM_ID, "concentration")?.situations?.blast === "minorBlast", { message: "the picks kept" });
		freshTry();
		const loud = await withDice([[15, 20]], () => rollSkillCheck(healer, "resolve", { check: "concentration" }));
		const expected = concentrationDc({ damage: 5, statuses: healer.statuses, situations: ["violent", "crowdShouting", "minorBlast"] });
		expect(cardState(loud).dc, "each kind adds its row").toBe(expected.dc);
		expect(expected.dc - concentrationDc({ damage: 5, statuses: healer.statuses }).dc).toBe(35);
	}, SLOW);

	it("a failed First Aid leaves nothing to concentrate on, and a knocked-out medic's work just ends (p103, p340; F-038)", async () => {
		releaseTargets();
		await endScene();
		const healer = await medic();
		const patient = await makeActor("npc", { system: { category: "special" }, ...linked });
		// First Aid can't be retried on a patient once failed (p104): the success is on a second one.
		const second = await makeActor("npc", { system: { category: "special" }, ...linked });
		await sceneWithTokens([{ actor: healer, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }, { actor: second, x: 2, y: 3 }]);
		const combat = await fight([tokenOf(healer), tokenOf(patient)], [20, 10]);
		await combat.startCombat();
		await patient.update(patient.system.healthUpdate("vitality", patient.system.vitality.max - 4));
		await tokensDrawn(healer, patient);
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		stage("a failure");
		const failed = await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" }, natural: 2 });
		expect(cardOutcome(cardState(failed)).success, "the check failed").toBe(false);
		await pause(300);
		expect(healer.statuses.has("concentrating"), "not concentrating after a failure").toBe(false);
		stage("a success, then knocked out");
		await second.update(second.system.healthUpdate("vitality", second.system.vitality.max - 4));
		await tokensDrawn(second);
		tokenOf(second).setTarget(true, { releaseOthers: true });
		await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" }, natural: 18 });
		await waitFor(() => healer.statuses.has("concentrating"), { message: "concentrating on First Aid" });
		releaseTargets();
		await healer.toggleStatusEffect("unconscious", { active: true });
		const count = game.messages.size;
		await applyDamage(healer, { amounts: [5], types: ["lethal"], ignoreDr: true, reason: "smoke" });
		await waitFor(() => !healer.statuses.has("concentrating"), { message: "the work ended" });
		expect(messagesSince(count).some((message) => flagOf(message, "concentrationPrompt")), "no Concentration check offered").toBe(false);
		stage("stunned, with no damage");
		await healer.toggleStatusEffect("unconscious", { active: false });
		await healer.toggleStatusEffect("concentrating", { active: true });
		await healer.toggleStatusEffect("stunned", { active: true });
		await waitFor(() => !healer.statuses.has("concentrating"), { message: "the work ended when stunned" });
		await combat.delete();
	}, SLOW);

	it("a hacking side's optimized computer saves after each round check made with it (p129, p373)", async () => {
		await setSetting("conflictAdvancesTime", false);
		const hacker = await makeActor("agent");
		const sysop = await makeActor("agent");
		const [rig] = await hacker.createEmbeddedDocuments("Item", [{ name: "Smoke rig", type: "gear", system: { category: "E", caliber: 2, powerRating: "4", gearKind: "computer", damageSave: "+30" } }]);
		await rig.update({ "system.optimized": { boost: 1, noSaves: false, saved: false, scene: sceneEpoch() } });
		const answer = await game.system.api.startConflict({ type: "hacking", name: "Smoke hack", sides: { a: { actors: [hacker.uuid] }, b: { actors: [sysop.uuid] } } });
		const hack = getConflict(answer.id);
		expect(hack.sides.a.computer, "the hacker's computer").toBe(rig.uuid);
		const title = loc("spycraft.repair.optimizeCard", { item: rig.name });
		for (const round of [1, 2]) {
			stage(`check ${round}`);
			const count = game.messages.size;
			freshTry();
			const card = await withDice([[12, 20]], () => rollForSide(getConflict(hack.id), "a"));
			expect(cardState(card).powerItems).toEqual([rig.uuid]);
			await newMessage(count, (message) => textOf(message).includes(title), `the rig's save after check ${round}`);
		}
		await setSetting("conflictAdvancesTime", true);
	}, SLOW);
});
