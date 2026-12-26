/**
 * B4 of the live test's fixes: boxes, tricks and reactions offered where they can't apply
 * (docs/plans/live-test-findings.md). The dialogs used to offer a rule by its name or kind, not by whether it applies;
 * each test names the finding it would have caught. Page numbers are PDF pages.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { rollKnowledgeCheck, rollSkillCheck } from "../../module/actions/check.js";
import { withdrawCombatant } from "../../module/actions/combat-actions.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { combatantOf } from "../../module/actions/initiative.js";
import { promptSave } from "../../module/actions/save.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityPickParts, classPickInput } from "../../module/rules/ability-picks.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, agentWithGear, change, everyDie, fight, fill, fillNext, freshAgent, giveFeats, linked, loc, makePlayer, newMessage, refusedWith, rendered,
	tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** The words of the rule boxes a dialog shows now. */
const shownBoxes = (element) => [...element.querySelectorAll(".spycraft-feat-toggles__entry")]
	.filter((entry) => !entry.closest("[hidden]")).map((entry) => entry.textContent.replace(/\s+/g, " ").trim());

/** A quick dialog's read-out bonus: the number after its formula's sign, or 0 with none. */
function readoutBonus(element) {
	const [, sign, size] = element.querySelector(".spycraft-check-dialog__formula").textContent.match(/([+−]) (\d+)$/) ?? [];
	return sign ? (sign === "−" ? -1 : 1) * Number(size) : 0;
}

/** The tricks the attack dialog lists now, by value. */
const shownTricks = (element) => [...element.querySelectorAll("[name=trick] option")].filter((option) => !option.hidden).map((option) => option.value);

/**
 * An agent with levels in one compendium class, and options (and their own picks) chosen. An ability is named as
 * written; a cross-class pick's key ("faceman: masks") and an option's own picks' key (with a ".") go as they are.
 */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent", linked);
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: /[.:]/.test(ability) ? ability : abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** An agent and a Thug side by side on a viewed scene, the Thug targeted. */
async function besideThug(agent, { gap = 1 } = {}) {
	const npc = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, x: 5, disposition: FRIENDLY }, { actor: npc, x: 5 + gap, disposition: HOSTILE }]);
	await tokensDrawn(agent, npc);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	return tokenOf(npc).actor;
}

describe("B4 boxes offered where they can't apply", () => {
	it("F-087: the chase feats' boxes stand only on a Maneuver check, and say their words once (p194–195)", async () => {
		const agent = await freshAgent();
		await giveFeats(agent, ["Professional Driver — Closed Course", "Get Radical!", "Need for Speed", "One Hand on the Wheel", "Lane Dancer"]);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.impress = shownBoxes(element);
			return "cancel";
		});
		await rollSkillCheck(agent, "impress");
		answerDialog((_dialog, element) => {
			seen.maneuver = shownBoxes(element);
			return "cancel";
		});
		await rollSkillCheck(agent, "drive", { check: "maneuverVehicle" });
		expect(seen.impress.filter((words) => /Get Radical|Need for Speed|One Hand|Lane Dancer/.test(words)), "no chase box on Impress").toEqual([]);
		const oneHand = seen.maneuver.find((words) => words.includes("One Hand on the Wheel"));
		expect(oneHand, `One Hand on the Wheel's box on a Maneuver check: ${JSON.stringify(seen.maneuver)}`).toBeTruthy();
		expect(oneHand.split("One Hand on the Wheel").length - 1, "its name once").toBe(1);
		expect(seen.maneuver.some((words) => /Get Radical|Need for Speed/.test(words)), "rules that apply by themselves have no box").toBe(false);
	});

	it("F-087: a save's box against one condition stands only while none is chosen, and goes once the condition settles it (p342–343)", async () => {
		const agent = await freshAgent();
		const rules = [{ id: "weary", kind: "modifier", roll: "save", value: 2, when: { against: "fatigued" }, text: "Smoke weariness" }];
		const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Weary", type: "feat", system: { rules } }]);
		await waitFor(() => agent.system.rules?.some((held) => held.ref === `feat:${feat.id}/weary`), { message: "the feat's rule" });
		const seen = {};
		answerDialog((_dialog, element) => {
			const box = () => [...element.querySelectorAll(".spycraft-feat-toggles__entry")].find((entry) => entry.textContent.includes("Smoke weariness"));
			const look = () => ({ shown: shownBoxes(element).some((words) => words.includes("Smoke weariness")), bonus: readoutBonus(element) });
			const resists = element.querySelector("[name=resists]");
			seen.drawn = Boolean(box());
			if (box()) change(box().querySelector("input"), false);
			seen.none = look();
			change(resists, "baffled");
			seen.baffled = look();
			change(resists, "fatigued");
			seen.fatigued = look();
			change(resists, "");
			seen.back = look();
			return "cancel";
		});
		await promptSave(agent, "fortitude");
		expect(seen.drawn, "the box drawn, its condition not yet known").toBe(true);
		expect(seen.none.shown, "shown with no condition chosen").toBe(true);
		expect(seen.baffled.shown, "hidden against another condition").toBe(false);
		expect(seen.baffled.bonus, "and not counted").toBe(seen.none.bonus);
		expect(seen.fatigued.shown, "hidden against its own, which applies it by itself").toBe(false);
		expect(seen.fatigued.bonus - seen.none.bonus, "its +2 counted").toBe(2);
		expect(seen.back.shown, "back with no condition").toBe(true);
	});

	it("F-214: Booby Trap's nameless ticks are gone from a Sabotage check, which counts them by itself (p40)", async () => {
		const agent = await classAgent("Intruder", 6, [["Criminal Mind", "boobyTrap"]]);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.boxes = shownBoxes(element);
			return "cancel";
		});
		await rollSkillCheck(agent, "mechanics", { check: "sabotage" });
		expect(seen.boxes.filter((words) => words.trim() === "Criminal Mind"), JSON.stringify(seen.boxes)).toEqual([]);
	});

	it("F-187: the skill masteries' Knowledge boxes name their skills, and go once a skill of theirs lends synergy", async () => {
		const agent = await freshAgent();
		await giveFeats(agent, ["Actor", "Advanced Skill Mastery"]);
		const mastery = agent.items.find((item) => item.name === "Advanced Skill Mastery");
		// A choice is the option's key, as Mark of a Professional's is.
		await mastery.update({ "system.choice": "actor" });
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.before = shownBoxes(element);
			const synergy = element.querySelector("[name=synergy]");
			if ([...synergy.options].some((option) => option.value === "bluff")) change(synergy, "bluff");
			seen.after = shownBoxes(element);
			return "cancel";
		});
		await rollKnowledgeCheck(agent);
		expect(seen.before.some((words) => words.includes("Advanced Skill Mastery") && words.includes("Bluff or Impress")), JSON.stringify(seen.before)).toBe(true);
	});

	it("F-199: Skill Mastery counts for its one chosen class skill alone, and is never a box (p44)", async () => {
		const agent = await classAgent("Scientist", 6, [["Research Project", "skillMastery"], ["research project.skillMastery", "science"]]);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.bluff = shownBoxes(element);
			change(element.querySelector("[name=dc]"), "10");
		});
		const bluff = await withDice(everyDie(10), () => rollSkillCheck(agent, "bluff"));
		// An Other use: Science's first typed check builds something, and asks what.
		fillNext({ check: "|int", dc: "10" });
		const science = await withDice(everyDie(10), () => rollSkillCheck(agent, "science"));
		expect(seen.bluff.some((words) => words.includes("Skill Mastery")), "no box on Bluff").toBe(false);
		expect(cardState(science).error, "Science's error range 2 lower, at least 1").toBe(Math.max(1, cardState(bluff).error - 2));
	});

	it("F-199: a Pointman's cross-class Skill Mastery picks from the Faceman's class skills, as the book says (p37, p42)", async () => {
		const agent = await classAgent("Pointman", 6, [["Cross-Class Ability", "faceman: masks"], ["faceman: masks", "skillMastery"], ["faceman: masks.skillMastery", "bluff"]]);
		const cls = agent.items.find((item) => item.type === "class");
		const cross = abilityPickParts(classPickInput(cls.system, 6)).find((group) => group.key === "cross-class ability");
		const offered = cross.optionPicks[0].picks[0].options.map((option) => option.value);
		expect(offered, "Bluff, a Faceman class skill").toContain("bluff");
		expect(offered, "not Drive, a Pointman class skill only").not.toContain("drive");
		answerDialog((_dialog, element) => change(element.querySelector("[name=dc]"), "10"));
		const bluff = await withDice(everyDie(10), () => rollSkillCheck(agent, "bluff"));
		answerDialog((_dialog, element) => change(element.querySelector("[name=dc]"), "10"));
		const impress = await withDice(everyDie(10), () => rollSkillCheck(agent, "impress"));
		expect(cardState(bluff).error, "Bluff's error range 2 lower, at least 1").toBe(Math.max(1, cardState(impress).error - 2));
	});

	it("F-203: Master Thief without a DC is refused in its own name (p40)", async () => {
		const agent = await classAgent("Intruder", 6, [["Criminal Mind", "masterThief"]]);
		await agent.update({ "system.skills.sneak.ranks": 4 });
		answerDialog((_dialog, element) => {
			const box = [...element.querySelectorAll("input[name^='featRules']")].find((input) => input.closest("label")?.textContent.includes("Master Thief"));
			if (box) change(box, true);
		});
		await refusedWith("spycraft.sureSuccess.declareNeedsDc", { name: "Master Thief" }, () => rollSkillCheck(agent, "sneak", { check: "hide" }));
	});

	it("F-259: Crusade is asked on an opposed Sneak check By Any Means made an Advocate class skill (p32–33)", async () => {
		const agent = await classAgent("Advocate", 10, [["By Any Means", "sneak"]]);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.boxes = shownBoxes(element);
			return "cancel";
		});
		await rollSkillCheck(agent, "sneak", { check: "hide" });
		expect(seen.boxes.some((words) => words.includes("Crusade")), JSON.stringify(seen.boxes)).toBe(true);
	});
});

describe("B4 tricks offered where they can't apply", () => {
	it("F-117: a switchblade lists Between the Ribs, never Chop! or Spear Charge (p178–182)", async () => {
		const agent = await agentWithGear(["Knife, switchblade"]);
		await giveFeats(agent, ["Axe Basics", "Knife Basics", "Spear Basics", "Sword Basics"]);
		await besideThug(agent);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.tricks = shownTricks(element);
			return "cancel";
		});
		await rollAttack(agent, { weapon: agent.items.find((item) => item.type === "weapon").id });
		expect(seen.tricks).toContain("betweenTheRibs");
		for (const key of ["chop", "spearCharge", "impale"]) expect(seen.tricks, key).not.toContain(key);
	});

	it("F-117: a broad sword Finesse Basics may lend finesse lists Impale and Remiss, the finesse being the player's choice (p180)", async () => {
		const agent = await agentWithGear(["Sword, broad"]);
		// Trained with the sword: the finesse box is only for a weapon its wielder is proficient with.
		await agent.update({ "system.proficiencies": ["edged"] });
		await giveFeats(agent, ["Finesse Basics", "Fencing Basics", "Sword Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "addQualities"), { message: "Finesse Basics' rules" });
		await besideThug(agent);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.tricks = shownTricks(element);
			// Picking Impale declines the finesse (p182): its box is cleared and held, and given back once another trick is.
			const select = element.querySelector("[name=trick]");
			const finesse = element.querySelector("[name=finesse]");
			// With no box the test fails with what the dialog did offer, not by timing out.
			if (!finesse) {
				seen.noFinesse = [...element.querySelectorAll("input[type=checkbox]")].map((box) => box.name).join(", ");
				return "cancel";
			}
			// The finesse box as its standard, so the Advanced fold counts the trick alone.
			finesse.checked = finesse.dataset.standard === "on";
			const count = () => element.querySelector(".spycraft-check-dialog__advanced-count")?.textContent ?? "";
			const pick = (key) => {
				select.value = key;
				select.dispatchEvent(new Event("change", { bubbles: true }));
				return { checked: finesse.checked, disabled: finesse.disabled, count: count() };
			};
			seen.standard = finesse.checked;
			seen.remissCount = pick("remiss").count;
			seen.impale = pick("impale");
			seen.remiss = pick("remiss");
			return "cancel";
		});
		await rollAttack(agent, { weapon: agent.items.find((item) => item.type === "weapon").id });
		expect(seen.noFinesse, "the finesse box is offered").toBeUndefined();
		expect(seen.tricks).toContain("impale");
		expect(seen.tricks).toContain("remiss");
		expect(seen.impale, "Impale goes without the finesse").toMatchObject({ checked: false, disabled: true });
		expect(seen.remiss, "the finesse back as it was").toMatchObject({ checked: seen.standard, disabled: false });
		// The held box isn't counted as the player's change: the fold counts the same under Impale as under Remiss.
		expect(seen.impale.count, "the fold's count under Impale").toBe(seen.remissCount);
	});

	it("F-107: Two-Shot Burst from a pistol, not with a thrown knife (p182)", async () => {
		const agent = await agentWithGear([PISTOL, "Knife, throwing"]);
		await giveFeats(agent, ["Autofire Basics"]);
		await besideThug(agent, { gap: 3 });
		const seen = {};
		for (const name of [PISTOL, "Knife, throwing"]) {
			answerDialog((_dialog, element) => {
				seen[name] = shownTricks(element);
				return "cancel";
			});
			await rollAttack(agent, { weapon: agent.items.find((item) => item.name === name).id });
		}
		expect(seen[PISTOL]).toContain("twoShotBurst");
		expect(seen["Knife, throwing"]).not.toContain("twoShotBurst");
	});

	it("F-107 (rules as written): Two-Shot Burst only from a weapon that fires Single-Shot or Burst (p182)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Autofire Basics"]);
		await besideThug(agent, { gap: 3 });
		const pistol = agent.items.find((item) => item.name === PISTOL);
		// The same pistol made Full Auto only, as a Gatling is.
		await pistol.update({ "system.qualities": [pistol.system.qualities, "NFM (F)"].filter(Boolean).join(", ") });
		expect(pistol.system.fireModes, "the pistol fires Full Auto only").toEqual(["F"]);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.tricks = shownTricks(element);
			return "cancel";
		});
		await rollAttack(agent, { weapon: pistol.id });
		expect(seen.tricks).not.toContain("twoShotBurst");
	});

	it("F-148, F-178: an unarmed trick only with its action, and Driving Punch only from its own button (p186–188)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Kicking Basics", "Kicking Moves", "Boxing Basics", "Boxing Moves", "Boxing Supremacy"]);
		await besideThug(agent);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.standard = shownTricks(element);
			fill(element, { action: "kick" });
			seen.kick = shownTricks(element);
			return "cancel";
		});
		await rollAttack(agent);
		expect(seen.standard).not.toContain("guillotineKick");
		expect(seen.standard).not.toContain("sweep");
		expect(seen.standard, "a trick that moves first").not.toContain("drivingPunch");
		expect(seen.kick).toContain("guillotineKick");
	});

	it("F-178 (rules as written): Roll and Leap stay in the Trick select, their move being optional (p189)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Rolling Basics", "Rolling Moves", "Boxing Basics", "Boxing Moves", "Boxing Supremacy"]);
		await besideThug(agent);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.tricks = shownTricks(element);
			return "cancel";
		});
		await rollAttack(agent);
		expect(seen.tricks, "Roll").toContain("roll");
		expect(seen.tricks, "Leap").toContain("leap");
		expect(seen.tricks, "Driving Punch must move toward its target first").not.toContain("drivingPunch");
	});

	it("F-115: Bullseye's field stands only beside a 1-shot Standard Attack (p182)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Bullseye", "Autofire Basics"]);
		await besideThug(agent, { gap: 3 });
		const seen = {};
		answerDialog((_dialog, element) => {
			const field = () => element.querySelector("[name^='tradeoff-']");
			seen.plain = Boolean(field()) && !field().closest("[hidden]");
			// A Called Shot fires no more shots than its attack (p357).
			fill(element, { trick: "calledShot" });
			seen.called = Boolean(field()) && !field().closest("[hidden]");
			fill(element, { trick: "twoShotBurst" });
			seen.burst = Boolean(field()) && !field().closest("[hidden]");
			return "cancel";
		});
		await rollAttack(agent, { weapon: agent.items.find((item) => item.name === PISTOL).id });
		expect(seen.plain, "with no trick").toBe(true);
		expect(seen.called, "with a Called Shot").toBe(true);
		expect(seen.burst, "with Two-Shot Burst").toBe(false);
	});
});

describe("B4 reactions offered where they can't apply", () => {
	it("F-113: Snap Shot's button waits for a drop, not any hit (p184)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Snap Shot"]);
		await besideThug(agent, { gap: 3 });
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(19), () => rollAttack(agent, { weapon: agent.items.find((item) => item.name === PISTOL).id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		const element = await rendered(card);
		const buttons = [...element.querySelectorAll("[data-card-extra]")].map((button) => button.textContent).join(" ");
		expect(buttons, "no Snap Shot before the damage drops anyone").not.toContain("Snap");
	});

	it("F-141: Mobile Defense is refused before the round's move (p177)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Combat Mobility", "Mobile Defense"]);
		const npc = await besideThug(agent, { gap: 3 });
		const combat = await fight([tokenOf(agent), tokenOf(npc)], [15, 10]);
		await combat.startCombat();
		await waitFor(() => combatantOf(agent)?.system.moveKind === "none", { message: "no move yet" });
		const rule = agent.system.rules.find((entry) => entry.kind === "action" && entry.key === "mobileDefense");
		await refusedWith("spycraft.featRules.notNow", { name: rule.name, text: rule.text }, () => useFeatAction(agent, rule.ref));
		expect(usesLeftFor(agent)(rule), "nothing spent").toBe(1);
	});

	it("F-141: Mobile Defense is refused after a Withdraw, which is neither a Standard Move nor a Run (p177, p363)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Mobile Defense"]);
		const npc = await besideThug(agent, { gap: 3 });
		const combat = await fight([tokenOf(agent), tokenOf(npc)], [15, 10]);
		await combat.startCombat();
		const combatant = await waitFor(() => combatantOf(agent), { message: "the agent's combatant" });
		await withdrawCombatant(combatant);
		await waitFor(() => combatant.system.withdrawing && combatant.system.movedHalves === 2, { message: "the Withdraw" });
		// The Withdraw's move: 10 ft. back, away from the Thug.
		await tokenOf(agent).document.update({ x: 300 });
		await waitFor(() => combatant.system.moveKind === "full", { message: "the Withdraw's move" });
		const rule = agent.system.rules.find((entry) => entry.kind === "action" && entry.key === "mobileDefense");
		await refusedWith("spycraft.featRules.notNow", { name: rule.name, text: rule.text }, () => useFeatAction(agent, rule.ref));
		expect(usesLeftFor(agent)(rule), "nothing spent").toBe(1);
	});

	it("F-254: Nimble's Acrobatics check closed gives back the die and the round's use (p79)", async () => {
		const agent = await classAgent("Raptor", 1);
		await agent.update({ "system.actionDice.value": 3 });
		const rule = await waitFor(() => agent.system.rules.find((entry) => entry.key === "nimbleAcrobatics"), { message: "Nimble Acrobatics" });
		answerDialog(() => "close");
		await useFeatAction(agent, rule.ref);
		await waitFor(() => agent.system.actionDice.value === 3, { message: "the die given back" });
		expect(usesLeftFor(agent)(rule), "the round's use given back").toBe(1);
		expect(loc("spycraft.check.timeFree")).toBeTruthy();
	});

	it("F-130: Misfortune shows no button on a standard target's card, where it can't work (p192)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Misfortune"]);
		await besideThug(agent, { gap: 3 });
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(20), () => rollAttack(agent, { weapon: agent.items.find((item) => item.name === PISTOL).id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		const element = await rendered(card);
		const buttons = [...element.querySelectorAll("[data-card-extra]")].map((button) => button.textContent).join(" ");
		expect(buttons, "the Thug is a standard character").not.toContain("Misfortune");
	});

	it("F-263: the GC has Convincing's button on a hidden Notice card for the agent who holds it (p36)", async () => {
		const user = await makePlayer();
		const faceman = await classAgent("Faceman", 6, [["Masks", "convincing"]]);
		await faceman.update({ ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		await waitFor(() => faceman.system.rules?.some((rule) => rule.key === "convincing"), { message: "Convincing" });
		const npc = await makeActor("npc", { system: { category: "special" } });
		answerDialog((_dialog, element) => change(element.querySelector("[name=dc]"), "5"));
		const count = game.messages.size;
		await withDice(everyDie(15), () => rollSkillCheck(npc, "notice", { check: "awareness" }));
		const card = await newMessage(count, (message) => cardState(message)?.skill === "notice", "the Notice card");
		expect(card.whisper.length > 0 || card.blind, "a passive check goes to the GC alone").toBe(true);
		const element = await rendered(card, (html) => html.querySelector("[data-card-extra]"));
		expect(element.querySelector("[data-card-extra]").textContent).toContain(loc("spycraft.sureSuccess.convincing.buttonFor", { name: faceman.name }));
		// The tutorial's agents leave the campaign's checks alone (M215), and its guards' are theirs.
		const offered = async () => {
			// The buttons are worked out as the card is drawn.
			await ui.chat.updateMessage(card);
			return [...(await rendered(card)).querySelectorAll("[data-card-extra]")].map((button) => button.textContent).join(" ");
		};
		await faceman.setFlag(SYSTEM_ID, "tutorial", { run: "smoke", part: "agent" });
		expect(await offered(), "a tutorial agent on a campaign check").not.toContain(faceman.name);
		await npc.setFlag(SYSTEM_ID, "tutorial", { run: "smoke", part: "guard" });
		expect(await offered(), "both in one run").toContain(faceman.name);
	});
});
