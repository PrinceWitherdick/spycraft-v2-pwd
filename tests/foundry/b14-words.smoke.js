/**
 * B14 of the live test's fixes: words on cards, dialogs and sheets (docs/plans/live-test-findings.md). Each test names
 * the finding it would have caught.
 */
import { addStatus } from "../../module/actions/conditions.js";
import { bonusAndRanks, previewCheck, rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { addFluid, fluidList } from "../../module/actions/initiative.js";
import { startExposure } from "../../module/actions/environment.js";
import { forceHitSaves, useFeatAction } from "../../module/actions/feat-rules.js";
import { drawWeapon, dropWeapon } from "../../module/actions/readiness.js";
import { rollSave } from "../../module/actions/save.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { postGroupCard } from "../../module/chat/group-card.js";
import { exposureInterval } from "../../module/rules/attribute-damage.js";
import { crashOccupantDamage } from "../../module/rules/vehicles.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, agentWithGear, rollGcCheck, attackFromSheet, cardElement, clickCard, fight, fill, freshAgent, giveFeats, linked, loc, newMessage, refusedWith, rendered,
	setSetting, tokensDrawn, viewScene, withDice, withSetting
} from "./helpers.js";

/** A feat of hand-written rules, once the actor's rules show it. */
async function ruleFeat(actor, rules, ready) {
	await actor.createEmbeddedDocuments("Item", [{ name: "Smoke Knack", type: "feat", system: { rules } }]);
	await waitFor(() => ready(actor), { message: "the feat's rules" });
}

/** An actor's rule with this key, once their rules hold it. */
const ruleOf = (actor, key, kind = null) => waitFor(() => actor.system.rules?.find((rule) => rule.key === key && (!kind || rule.kind === kind)),
	{ timeout: 20_000, message: `the ${key} rule` });

/** A save with a consequence, failed on a natural 2, its card drawn. */
async function failedSave(actor, key, consequence, reason = "Smoke") {
	const count = game.messages.size;
	await withDice([[2, 20]], () => rollSave(actor, key, { dc: 40, reason, consequence }));
	const card = await newMessage(count, (message) => cardState(message)?.save, "the save card");
	await rendered(card);
	return card;
}

describe("B14 save cards", () => {
	it("F-089: a crash's save names what failing costs, on the line and the Apply button", async () => {
		const agent = await makeActor("agent");
		const card = await failedSave(agent, "reflex", { type: "crash", kind: "crash", damage: 20, dice: 4, ap: 0, protection: 0, name: "Smoke car" });
		const text = cardElement(card).textContent;
		expect(text).not.toContain("spycraft.save.consequences");
		expect(text).toContain(loc("spycraft.save.consequences.crash"));
	});

	it("F-149: a feat's condition is named on the save card and its Apply button", async () => {
		const agent = await makeActor("agent");
		const card = await failedSave(agent, "fortitude", { type: "featCondition", condition: "drunk", rounds: "1d4", name: "Smoke Wallop" });
		const text = cardElement(card).textContent;
		const named = loc("spycraft.save.consequences.conditionRolled", { condition: loc("spycraft.conditions.drunk"), rounds: "1d4" });
		expect(text).toContain(loc("spycraft.save.onFailure", { consequence: named }));
		expect(text).toContain(loc("spycraft.save.apply", { consequence: named }));
		expect(text).not.toContain(loc("spycraft.save.consequences.featCondition"));
	});

	it("F-240: the crash save's Apply names what Fall Guy leaves, as the damage report does (p83)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [{ id: "fall", kind: "effect", key: "collisionCut", value: 2 }], (actor) => actor.system.featEffects?.collisionCut === 2);
		const consequence = { type: "crash", kind: "crash", damage: 40, dice: 4, ap: 0, protection: 0, name: "Smoke car" };
		const card = await failedSave(agent, "reflex", consequence);
		const count = game.messages.size;
		await clickCard(card, "[data-check-action=resolve]");
		const full = crashOccupantDamage({ damage: 40, saved: false, dice: 4 });
		// 20 on 4 dice, 2 off each: 12.
		await newMessage(count, (message) => message.content.includes(loc("spycraft.crash.hurt", { name: agent.name, amount: 12 })), "the line with the cut");
		expect(full).toBe(20);
		expect(game.messages.contents.slice(count).some((message) => message.content.includes(loc("spycraft.crash.hurt", { name: agent.name, amount: full }))), "no line with the uncut 20").toBe(false);
	});

	it("F-213: Uncanny Dodge IV's halving shows on a failed save's count line, as the fight takes it (p86)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [{ id: "ud4", kind: "effect", key: "halfFluidLoss", value: true }], (actor) => actor.system.featEffects?.halfFluidLoss);
		const other = await makeActor("agent");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: other, x: 7, y: 5 }]);
		const tokens = await tokensDrawn(agent, other);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		const card = await failedSave(agent, "reflex", null, "Smoke trap");
		const text = cardElement(card).textContent;
		expect(text).toContain(loc("spycraft.combat.cardLine", { list: fluidList([{ event: "failedSave", value: -1 }]) }));
		expect(text).not.toContain(loc("spycraft.combat.cardLine", { list: fluidList([{ event: "failedSave", value: -2 }]) }));
		await combat.delete();
	}, SLOW);
});

describe("B14 conditions", () => {
	it("F-173 (left by B8): one character calmed at the scene's end \"calms down\"", async () => {
		const agent = await makeActor("agent", { name: "Smoke Rager" });
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		await tokensDrawn(agent);
		await addStatus(agent, "enraged");
		await waitFor(() => agent.statuses.has("enraged"), { message: "enraged" });
		const count = game.messages.size;
		await endScene();
		await newMessage(count, (message) => message.content.includes(loc("spycraft.conditions.play.sceneEndsOne", { names: agent.name })), "the one name's note");
	}, SLOW);
});

describe("B14 chance feats", () => {
	it("F-132: Fortunate's note names the d6 Fortune Favors the Bold makes of its d4 (p191)", async () => {
		const agent = await freshAgent(linked);
		await giveFeats(agent, ["Fortunate", "Fortune Favors the Bold"]);
		await setSetting("gcActionDice", 5);
		const rule = await ruleOf(agent, "fortunate", "action");
		const count = game.messages.size;
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		const note = await newMessage(count, (message) => message.content.includes(agent.name) && message.content.includes("(d"), "Fortunate's note");
		expect(note.content).toContain(loc("spycraft.classDice.gainedOne", { names: agent.name, count: 1, die: 6, lasts: loc("spycraft.bonusDice.lasts.scene") }));
		expect(note.content, "one action die").toContain("1 action die");
	}, SLOW);
});

describe("B14 card modifiers", () => {
	it("F-123: of two gear bonuses the smaller says it doesn't count, and an insight bonus over +6 shows the +6 that does (p94, p98)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [
			{ id: "small", kind: "modifier", roll: "save", type: "gear", value: 1 },
			{ id: "large", kind: "modifier", roll: "save", type: "gear", value: 2 },
			{ id: "over", kind: "modifier", roll: "save", type: "insight", value: 8 }
		], (actor) => (actor.system.rules ?? []).filter((rule) => rule.kind === "modifier").length >= 3);
		const count = game.messages.size;
		await withDice([[10, 20]], () => rollSave(agent, "will", { dc: 15, reason: "Smoke" }));
		const card = await newMessage(count, (message) => cardState(message)?.save, "the save card");
		await rendered(card);
		const ignored = [...cardElement(card).querySelectorAll(".spycraft-card__modifier--ignored")];
		expect(ignored.length, "the +1 alone").toBe(1);
		expect(ignored[0].textContent).toContain(loc("spycraft.check.notCounted"));
		expect(cardElement(card).textContent).toContain(loc("spycraft.check.countedOf", { counted: "+6", value: "+8" }));
	});
});

describe("B14 range notes", () => {
	it("F-135: a card names the rule that moved its error range, a Black Cat's curse and The Dice are Hot's lifted cap (p191)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [{ id: "wide", kind: "modifier", roll: "skill", field: "error", value: 2 }],
			(actor) => actor.system.rules?.some((rule) => rule.field === "error"));
		await addStatus(agent, "blackCat");
		await waitFor(() => agent.system.conditionEffects?.error === 2, { message: "the curse" });
		await giveFeats(agent, ["The Dice are Hot"]);
		const count = game.messages.size;
		await withDice([[10, 20]], () => rollQuickCheck(agent, { skill: "streetwise", check: "gambling", attribute: "cha" }));
		const card = await newMessage(count, (message) => cardState(message)?.skill === "streetwise", "the Gambling card");
		await rendered(card);
		const text = cardElement(card).textContent;
		expect(text).toContain(loc("spycraft.check.rangeNotes.error", { name: "Smoke Knack", value: "+2" }));
		expect(text).toContain(loc("spycraft.check.rangeNotes.error", { name: loc("spycraft.conditions.blackCat"), value: "+2" }));
		expect(text).toContain(loc("spycraft.check.rangeNotes.noCap", { name: "The Dice are Hot" }));
		expect(cardState(card).cap, "no cap at all").toBeNull();
	});

	it("F-144: Lightning Reflexes' Initiative card shows both rolls and names the feat (p176)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Lightning Reflexes"]);
		await waitFor(() => agent.system.featEffects?.initiativeTwice, { message: "the feat's rule" });
		const other = await makeActor("agent");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: other, x: 9, y: 5 }]);
		const tokens = await tokensDrawn(agent, other);
		const combat = await fight(tokens);
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const count = game.messages.size;
		// The first d20, the tie-breaker, then the second.
		await withDice([[4, 20], [11, 20], [17, 20]], () => combat.rollInitiative([combatant.id]));
		await newMessage(count, (message) => message.content.includes(loc("spycraft.check.rolledTwiceBy", { kept: 17, other: 4, name: "Lightning Reflexes" })), "both rolls named");
		await combat.delete();
	}, SLOW);
});

describe("B14 attack cards", () => {
	it("F-147, F-133: Set Defense asks for a Defense; a hit made a miss by its activated error says so to the player", async () => {
		await withSetting("targetReadoutDefense", false, async () => {
			const agent = await agentWithGear([PISTOL]);
			const pistol = agent.items.find((item) => item.name === PISTOL);
			const card = await withDice([[1, 20]], () => attackFromSheet(agent, pistol));
			let title = "";
			answerDialog((dialog, element) => {
				title = dialog.title;
				fill(element, { dc: 2 });
			});
			await clickCard(card, "[data-check-action=dc]");
			await waitFor(() => cardState(game.messages.get(card.id))?.dc === 2, { message: "the Defense set" });
			expect(title).toBe(loc("spycraft.attack.setDefense"));
			expect(await commitCheckChange(game.messages.get(card.id), { type: "error", dice: 1 })).toBe(true);
			await waitFor(() => game.messages.get(card.id).content.includes(loc("spycraft.bookends.veiled.critical")), { message: "the critical failure's miss" });
			expect(game.messages.get(card.id).content).not.toContain(loc("spycraft.bookends.veiled.short"));
		});
	}, SLOW);
});

describe("B14 drawing and dropping", () => {
	it("F-144, F-226: a draw Quick Draw makes free, and a drop, say \"free action\", not \"beside a move\" (p85, p354, p358)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Quick Draw"]);
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "stowed" });
		const other = await makeActor("agent");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: other, x: 9, y: 5 }]);
		const tokens = await tokensDrawn(agent, other);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		let count = game.messages.size;
		expect(await drawWeapon(agent, pistol)).toBe(true);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.readiness.drew", { name: agent.name, weapon: pistol.name, time: loc("spycraft.readiness.times.freeAction") })), "the free draw's note");
		count = game.messages.size;
		await dropWeapon(agent, pistol);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.readiness.dropped", { name: agent.name, weapon: pistol.name, time: loc("spycraft.readiness.times.freeAction") })), "the drop's note");
		await combat.delete();
	}, SLOW);

	it("F-144: a draw Quick Draw makes free before the move owes no half action, so the move gives none back (p177, p354)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Quick Draw"]);
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "stowed" });
		const other = await makeActor("agent");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: other, x: 9, y: 5 }]);
		const tokens = await tokensDrawn(agent, other);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const count = game.messages.size;
		expect(await drawWeapon(agent, pistol)).toBe(true);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.readiness.drew", { name: agent.name, weapon: pistol.name, time: loc("spycraft.readiness.times.freeAction") })), "the free draw's note");
		expect(combatant.system.spent, "the draw is free").toBe(0);
		expect(combatant.system.incidentalOwed, "no Incidental half action owed").toBe(false);
		// A Standard Move, 10 ft. back: its half action stands, with nothing given back.
		await tokens[0].document.update({ x: 300 });
		await waitFor(() => combatant.system.movedHalves === 1, { message: "the Standard Move" });
		expect(combatant.system.spent, "the move's half action alone").toBe(1);
		expect(combatant.system.incidental, "the round's Incidental action still open").toBe(false);
		await combat.delete();
	}, SLOW);
});

describe("B14 dialogs' words", () => {
	it("F-108: a trade-off names its feat once, its words beside the name (p182)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Bullseye"]);
		const pistol = agent.items.find((item) => item.name === PISTOL);
		let words = "";
		answerDialog((_dialog, element) => {
			const entry = [...element.querySelectorAll(".spycraft-feat-toggles__entry")].find((label) => label.querySelector("[name^='tradeoff-']"));
			words = entry?.querySelector(".spycraft-feat-toggles__words")?.textContent ?? "";
			return "cancel";
		});
		const { rollAttack } = await import("../../module/actions/attack.js");
		await rollAttack(agent, { weapon: pistol.id });
		await waitFor(() => words, { message: "the trade-off's words" });
		expect(words.split("Bullseye").length - 1, words).toBe(1);
		expect(words).toContain("penalty for damage");
	}, SLOW);

	it("F-207: a stash made with Stash It takes a full action, not a half (p41)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [{ id: "stash", kind: "effect", key: "stashUnfound", value: true, when: { check: "sleightOfHand.stashItemPerson" } }],
			(actor) => actor.system.rules?.some((rule) => rule.key === "stashUnfound"));
		const count = game.messages.size;
		answerDialog(() => undefined);
		await withDice([[15, 20]], () => rollSkillCheck(agent, "sleightOfHand", { check: "stashItemPerson" }));
		const card = await newMessage(count, (message) => cardState(message)?.check === "stashItemPerson", "the stash's card");
		expect(cardState(card).time).toMatchObject({ count: 1, unit: "full" });
	});
});

describe("B14 environment cards", () => {
	it("F-102: the heat card says Firefighter Training's doses come half as often (p208)", async () => {
		const firefighter = await makeActor("agent", { name: "Smoke Firefighter" });
		await giveFeats(firefighter, ["Firefighter Training"]);
		await waitFor(() => (firefighter.system.featEffects?.exposureHalfOften ?? []).includes("heat"), { message: "the slower doses" });
		const bare = await makeActor("agent", { name: "Smoke Bare" });
		const count = game.messages.size;
		await startExposure([firefighter, bare], { kind: "heat", medium: "air", degrees: 110, dice: "1d6" });
		const minutes = exposureInterval("heat", "air", 110) / 60;
		const said = (actor) => newMessage(count, (message) => message.content.includes(actor.name), `${actor.name}'s card`);
		expect((await said(firefighter)).content).toContain(`${minutes * 2} minutes`);
		expect((await said(bare)).content).toContain(`${minutes} minutes`);
	});
});

describe("B14 Complex Task cards", () => {
	it("F-103: a feat's change to a Complex Task's Challenges is credited to the feat, not the campaign (p209)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Tracking Mastery"]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "taskChallenges"), { message: "the feat's rule" });
		const card = await rollGcCheck(agent, "analysis", "forensics", { natural: 10 });
		await rendered(card);
		const text = cardElement(card).textContent;
		expect(text).toContain(loc("spycraft.campaign.complexRuleShift", { names: "Tracking Mastery", change: "−1" }));
		expect(text).not.toContain(loc("spycraft.campaign.complexShift", { change: "−1" }));
	});
});

describe("B14 insight names", () => {
	it("F-167: a save's insight bonus is credited to Career Agent, and a skill's to its Basic Skill feat, not \"Origin\" (p210)", async () => {
		const agent = await freshAgent(linked);
		await giveFeats(agent, ["Career Agent"]);
		await waitFor(() => agent.system.saves.will.insightName?.includes("Career Agent"), { message: "the save's insight named" });
		let count = game.messages.size;
		await withDice([[10, 20]], () => rollSave(agent, "will", { dc: 15, reason: "Smoke" }));
		const save = await newMessage(count, (message) => cardState(message)?.save, "the save card");
		await rendered(save);
		const text = cardElement(save).textContent;
		expect(text).toContain("Career Agent");
		expect(text).not.toContain(loc("spycraft.check.modifiers.insight"));
		const named = Object.entries(agent.system.skills).find(([, skill]) => skill.insightName);
		if (named) {
			count = game.messages.size;
			await withDice([[10, 20]], () => rollQuickCheck(agent, { skill: named[0], attribute: "int" }));
			const card = await newMessage(count, (message) => cardState(message)?.skill === named[0], "the skill card");
			await rendered(card);
			expect(cardElement(card).textContent).toContain(named[1].insightName);
		}
	});
});

describe("B14 more words", () => {
	it("F-124: with Knife Basics a stowed knife isn't said to need drawing first (p181)", async () => {
		const agent = await agentWithGear(["Knife, switchblade"]);
		await giveFeats(agent, ["Knife Basics"]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "alwaysReady"), { message: "the feat's rules" });
		const knife = agent.items.find((item) => item.name === "Knife, switchblade");
		await knife.update({ "system.ready": "stowed" });
		let hint = null;
		answerDialog((_dialog, element) => {
			hint = element.textContent;
			return "cancel";
		});
		const { rollAttack } = await import("../../module/actions/attack.js");
		await rollAttack(agent, { weapon: knife.id });
		await waitFor(() => hint !== null, { message: "the attack dialog" });
		expect(hint).not.toContain(loc("spycraft.readiness.drawFirst"));
	}, SLOW);

	it("F-125: what each attack adds to the count is named for its source", async () => {
		const agent = await agentWithGear([PISTOL]);
		await ruleFeat(agent, [{ id: "furious", kind: "effect", key: "attackInitiative", value: 1 }], (actor) => actor.system.rules?.some((rule) => rule.key === "attackInitiative"));
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "drawn" });
		const card = await withDice([[12, 20]], () => attackFromSheet(agent, pistol));
		const named = (cardState(card).attack.fluid ?? []).find((entry) => entry.event === "other" && entry.label === "Smoke Knack");
		expect(named?.value, "the count's +1 named for the feat").toBe(1);
	}, SLOW);

	it("F-125: the round-end line names each source of the count's change, summed", async () => {
		const agent = await makeActor("agent", { name: "Smoke Hitman" });
		const other = await makeActor("agent");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: other, x: 7, y: 5 }]);
		const tokens = await tokensDrawn(agent, other);
		const combat = await fight(tokens, [40, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		// Three attacks in Furious Stance and a Kick, as the round's entries carry them: +1 in all, as a count that
		// doesn't move gets no line.
		for (let attack = 0; attack < 3; attack++) await addFluid(agent, "other", 1, "Furious Stance", { combatant });
		await addFluid(agent, "kick", -2, "", { combatant });
		const count = game.messages.size;
		await combat.nextRound();
		const list = fluidList([{ label: "Furious Stance", value: 3 }, { event: "kick", value: -2 }]);
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.combat.roundEnds", { round: 1 })), "the round's summary");
		expect(card.content).toContain(loc("spycraft.combat.roundSources", { list }));
		await combat.delete();
	}, SLOW);

	it("F-165: Atemi's question names whose trick it is (p190)", async () => {
		const attacker = await makeActor("agent", { name: "Smoke Atemi" });
		const target = await makeActor("npc", { name: "Smoke Bodyguard", system: { category: "special" } });
		let title = "";
		answerDialog((dialog) => {
			title = dialog.title;
			return "cancel";
		});
		await forceHitSaves(target, [{ name: "Vital Points Basics", attributeHit: { choose: ["str", "dex", "wis"] } }], 5, attacker.uuid);
		await waitFor(() => title, { message: "the attribute's question" });
		expect(title).toContain("Smoke Atemi");
		expect(title).not.toContain(loc("spycraft.cheapShot.someone"));
	});

	it("F-186: Attention to Detail's refusal to take 20 names the range it allows past (p202)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [{ id: "atd", kind: "effect", key: "take20Error", value: 2 }], (actor) => actor.system.rules?.some((rule) => rule.key === "take20Error"));
		// Untrained: 1–3, wider than the feat's 1–2.
		await refusedWith("spycraft.check.cantTake.error", { take: 20, widest: 3 }, () => rollGcCheck(agent, "analysis", "appraise", { values: { take: 20 } }));
	});

	it("F-194: with Photographic Memory the Knowledge dialog says the check is active (p202)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Photographic Memory"]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "knowledgeActive"), { message: "the feat's rules" });
		let text = null;
		answerDialog((_dialog, element) => {
			text = element.textContent;
			return "cancel";
		});
		const { rollKnowledgeCheck } = await import("../../module/actions/check.js");
		await rollKnowledgeCheck(agent);
		await waitFor(() => text !== null, { message: "the Knowledge dialog" });
		expect(text).toContain(loc("spycraft.check.knowledgeHintActive"));
		expect(text).not.toContain(loc("spycraft.check.knowledgeHint"));
	});

	it("F-235: the team card names the one whose bonus stands in as the roller from the start (p75, p93)", async () => {
		// The guide's Wis makes their Survival bonus the team's best, so standing in matters when everyone must succeed.
		const guide = await makeActor("agent", { ...linked, name: "Smoke Guide", system: { attributes: { wis: { base: 18 } } } });
		await ruleFeat(guide, [{ id: "stand", kind: "effect", key: "teamStandIn", value: ["survival"] }], (actor) => (actor.system.featEffects?.teamStandIn ?? []).includes("survival"));
		const others = [await makeActor("agent", { ...linked, name: "Smoke Stu" }), await makeActor("agent", { ...linked, name: "Smoke Tac" })];
		// Each participant as the Group Check window posts them: a role and the bonus the check would have.
		const participants = [guide, ...others].map((actor) => ({
			actor: actor.uuid, name: actor.name, role: "member", skill: "survival", check: null, attribute: "wis",
			...bonusAndRanks(previewCheck(actor, "survival", null, "wis"))
		}));
		expect(participants[0].bonus, "the guide's bonus the best").toBeGreaterThan(participants[1].bonus);
		const message = await postGroupCard({ mode: "team", need: "worst", skill: "survival", check: null, dc: 15, participants });
		expect(message.content).toContain(loc("spycraft.group.teamRoller.worst", { names: guide.name }));
	});

	it("F-266: a lie the NPC may see through says so until the save is made (p37)", async () => {
		const { lieSaveDc } = await import("../../module/rules/class-abilities.js");
		expect(loc("spycraft.classAbilities.lie.toldUnlessSavedNoClock", { name: "A", target: "B", minutes: 10, dc: lieSaveDc(10) })).toContain(String(lieSaveDc(10)));
	});

	it("F-284: an order left empty is warned of, not given in silence", async () => {
		const { askText } = await import("../../module/actions/check.js");
		answerDialog((_dialog, element) => fill(element, { text: "" }));
		// Asked again: closed with its ✕, as the input dialog has no Cancel (its OK alone would ask once more, and on).
		answerDialog(async (dialog, element) => {
			for (const button of element.querySelectorAll("footer button")) button.remove();
			await dialog.close();
		});
		let given;
		await refusedWith("spycraft.classOptions.orders.empty", undefined, async () => {
			given = await askText({ title: "Smoke order", required: "spycraft.classOptions.orders.empty" });
		});
		expect(given, "nothing given once closed").toBe("");
	});
});
