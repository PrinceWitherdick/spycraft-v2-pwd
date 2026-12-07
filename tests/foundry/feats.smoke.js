/**
 * Feats and class abilities as data (module/rules/feat-rules.js): a compendium feat's grants and rules on an
 * agent, its modifier named on the card, a rule the dialog asks about with a use spent and given back, owned
 * copies brought up to the compendium, and the feat's sheet with its rules and choice.
 */
import { rollKnowledgeCheck, rollSkillCheck } from "../../module/actions/check.js";
import { enterStance, forceHitSaves, rollRules, rollerContext, syncRules, useFeatAction } from "../../module/actions/feat-rules.js";
import { rollAttack } from "../../module/actions/attack.js";
import { saveParts } from "../../module/actions/save.js";
import { addStatus } from "../../module/actions/conditions.js";
import { boost, cardState } from "../../module/chat/check-card.js";
import { suggestedLead } from "../../module/actions/conflict.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, fromPack, giveItems, importFromPack, it, makeActor, messagesSince, renderSheet, waitFor } from "./harness.js";
import { agentWithGear, everyDie, fill, fillNext, giveFeats, newMessage, rendered, setSetting, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** An agent with ranks in Bluff, so its checks are trained. */
const makeAgent = () => makeActor("agent", { system: { skills: { bluff: { bought: [4] } } } });

describe("feats", () => {
	it("a compendium feat brings its grants and rules to the agent (Actor, p200)", async () => {
		const agent = await makeAgent();
		const plain = agent.system.skills.bluff.insight;
		await giveFeats(agent, ["Actor"]);
		await waitFor(() => agent.system.skills.bluff.insight === plain + 2, { message: "Actor's insight" });
		expect(agent.system.skills.bluff.threatIncrease).toBe(1);
		expect(agent.system.rules.some((rule) => rule.ref.endsWith("/knowledge"))).toBe(true);
		// A Knowledge check about Bluff takes Actor's +2, named on the card: the dialog asks, since Bluff gives no synergy yet.
		answerDialog((_dialog, element) => {
			const box = element.querySelector("[name='featRules.0']");
			expect(box, "Actor's box").toBeTruthy();
			box.checked = true;
			fill(element, { dc: "10" });
		});
		const message = await withDice([[10, 20]], () => rollKnowledgeCheck(agent));
		const feat = cardState(message).modifiers.find((modifier) => modifier.name === "Actor");
		expect(feat?.value, "Actor's modifier on the card").toBe(2);
	});

	it("asks about a rule it can't decide, spends its use, and gives it back with the card", async () => {
		const agent = await makeAgent();
		const [feat] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Nerve", type: "feat",
			system: { rules: [{ id: "nerve", kind: "modifier", roll: "skill", value: 3, text: "Once a session, steady yourself", uses: { per: "session", max: 1 } }] }
		}]);
		await waitFor(() => agent.system.rules.some((rule) => rule.ref === `feat:${feat.id}/nerve`), { message: "the rule" });
		answerDialog((_dialog, element) => {
			const box = element.querySelector("[name='featRules.0']");
			expect(box, "the feat's box").toBeTruthy();
			box.checked = true;
			fill(element, { dc: "10" });
		});
		const message = await withDice([[10, 20]], () => rollSkillCheck(agent, "bluff"));
		const state = cardState(message);
		expect(state.modifiers.find((modifier) => modifier.name === "Smoke Nerve")?.value).toBe(3);
		expect(state.ruleUses).toHaveLength(1);
		await waitFor(() => agent.system.featUses.some((record) => record.used === 1), { message: "the use spent" });
		// None left this session: the next check doesn't offer it.
		fillNext({ dc: "10" });
		const second = await withDice([[10, 20]], () => rollSkillCheck(agent, "bluff"));
		expect(cardState(second).modifiers.some((modifier) => modifier.name === "Smoke Nerve")).toBe(false);
		await message.delete();
		await waitFor(() => !agent.system.featUses.length, { message: "the use given back" });
		// A new session brings it back anyway.
		await setSetting("session", (game.settings.get(SYSTEM_ID, "session") ?? 1) + 1);
	});

	it("brings an owned copy up to the compendium's rules", async () => {
		const agent = await makeAgent();
		const source = await fromPack("feats", "Great Fortitude");
		// A copy as a drop makes it, from before the feat had rules.
		const data = game.items.fromCompendium(source);
		Object.assign(data.system, { grants: [], rules: [], rulesVersion: 0 });
		const [copy] = await agent.createEmbeddedDocuments("Item", [data]);
		expect(copy._stats.compendiumSource).toBe(source.uuid);
		const wounds = agent.system.wounds.max;
		await syncRules();
		await waitFor(() => copy.system.rulesVersion === source.system.rulesVersion, { message: "the copy brought up" });
		expect(agent.system.wounds.max).toBe(wounds + 3);
	});

	it("shows a feat's rules and its option on its sheet (Armor Basics, p174)", async () => {
		const agent = await makeAgent();
		const [feat] = await giveFeats(agent, ["Armor Basics"]);
		await waitFor(() => agent.system.warnings.some((warning) => warning.key === "spycraft.warnings.featChoice"), { message: "the choice warning" });
		const sheet = await renderSheet(feat);
		expect(sheet.element.querySelectorAll(".spycraft-feat-rules li").length).toBeGreaterThan(0);
		const select = sheet.element.querySelector("[name='system.choice']");
		expect(select, "the option select").toBeTruthy();
		await feat.update({ "system.choice": "moderate" });
		await waitFor(() => !agent.system.warnings.some((warning) => warning.key === "spycraft.warnings.featChoice"), { message: "the warning to go" });
		expectClean(sheet.element, "the feat's sheet");
	});

	it("puts Great Fortitude's +3 in the base save, with no Origin line on the card (p176; M209)", async () => {
		const agent = await makeAgent();
		const before = agent.system.saves.fortitude;
		await giveFeats(agent, ["Great Fortitude"]);
		await waitFor(() => agent.system.saves.fortitude.total === before.total + 3, { message: "Great Fortitude's +3" });
		expect(agent.system.saves.fortitude).toMatchObject({ base: before.base + 3, insight: before.insight });
		const parts = saveParts(agent, "fortitude");
		expect(parts.find((part) => part.label === "insight").value, "no Origin line").toBe(0);
	});

	it("offers Weapon Focus only the agent's proficiencies, never Unarmed (p178; M209)", async () => {
		const agent = await makeActor("agent", { system: { proficiencies: ["handgun", "unarmed"] } });
		const [feat] = await giveFeats(agent, ["Weapon Focus"]);
		const sheet = await renderSheet(feat);
		const select = await waitFor(() => sheet.element.querySelector("select[name='system.pick']"), { message: "the pick select" });
		const values = [...select.options].map((option) => option.value).filter(Boolean);
		expect(values).toContain("handgun");
		expect(values).not.toContain("unarmed");
		expect(values).not.toContain("rifle");
		// The compendium's copy carries the exclusion, so a sheet off an agent leaves Unarmed out too.
		const loose = (await fromPack("feats", "Weapon Focus")).system;
		expect(loose.pickExclude).toEqual(["unarmed"]);
		expectClean(sheet.element, "the feat's sheet");
	});

	it("gives Weapon Focus's proficiency its forte, held as the origin's are (p178; M209)", async () => {
		const agent = await makeActor("agent", { system: { proficiencies: ["handgun"] } });
		const [feat] = await giveFeats(agent, ["Weapon Focus"]);
		await feat.update({ "system.pick": "handgun" });
		await waitFor(() => agent.system.proficiencyFortes.has("handgun"), { message: "the forte" });
		expect(agent.system.proficiencyGrants.fortes).toContain("handgun");
		expect(agent._source.system.proficiencyFortes, "nothing written to the agent").toEqual([]);
	});
});

describe("feat stances, tricks, hits, reactions and actions", () => {
	it("enters a feat's stance, and sprawled drops it (Boxing Basics, p178, p185–186)", async () => {
		const agent = await makeAgent();
		await giveFeats(agent, ["Boxing Basics"]);
		const stance = await waitFor(() => agent.system.rules.find((rule) => rule.kind === "stance"), { message: "the stance rule" });
		await enterStance(agent, stance.ref);
		await waitFor(() => agent.system.stance === stance.ref, { message: "the stance taken" });
		expect(rollerContext(agent).stance).toBe("closedStance");
		await addStatus(agent, "sprawled");
		await waitFor(() => agent.system.stance === "", { message: "the stance dropped" });
	});

	it("a trick of two attacks posts two cards with its penalty (Double Jab, p186)", async () => {
		const agent = await makeAgent();
		await giveFeats(agent, ["Boxing Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.kind === "trick"), { message: "the trick" });
		const count = game.messages.size;
		fillNext({ action: "standardAttack", trick: "doubleJab" });
		await withDice(everyDie(10), () => rollAttack(agent));
		const cards = await waitFor(() => {
			const posted = messagesSince(count).filter((message) => cardState(message)?.attack?.trick === "doubleJab");
			return posted.length === 2 ? posted : null;
		}, { message: "two attack cards" });
		for (const card of cards) {
			expect(cardState(card).modifiers.find((modifier) => modifier.name === "Boxing Basics")?.value).toBe(-2);
			expect(cardState(card).attack.trickName).toBe("Double Jab");
		}
	});

	it("a hit's save goes to the target at 10 + the damage (Haymaker, p187)", async () => {
		const npc = await makeActor("npc", { system: { category: "special" } });
		const count = game.messages.size;
		await forceHitSaves(npc, [{ name: "Brawling Moves", text: "Haymaker", save: { key: "fortitude", dc: "10 + @damage", condition: "nauseated", rounds: "1" } }], 6);
		const card = await newMessage(count, (message) => cardState(message)?.save?.key === "fortitude", "the save card");
		expect(cardState(card).dc).toBe(16);
		expect(cardState(card).save.consequence.type).toBe("featCondition");
		expect(cardState(card).save.consequence.condition).toBe("nauseated");
	});

	/** A Thug's attack on an agent with Combat Instincts, missing by 5 or more, from `gap` squares off; its card. */
	const instinctsCard = async (gap) => {
		const agent = await makeAgent();
		await giveFeats(agent, ["Combat Instincts"]);
		const npc = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, x: 5 + gap, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		const agentToken = tokenOf(agent);
		// Let the tokens finish drawing before targeting, or Foundry's target arrows have nothing to draw on.
		await tokensDrawn(agent, npc);
		agentToken.setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(2), () => rollAttack(tokenOf(npc).actor));
		return newMessage(count, (message) => cardState(message)?.attack, "the attack card");
	};

	it("offers the target's reaction on an adjacent attack that misses it by 5 (Combat Instincts, p174)", async () => {
		const element = await rendered(await instinctsCard(1), (html) => html.querySelector("[data-card-extra]"));
		expect(element.querySelector("[data-card-extra]").textContent).toContain("Combat Instincts");
	});

	it("offers no Combat Instincts against an attacker 20 ft. off (p174; M209)", async () => {
		const element = await rendered(await instinctsCard(4));
		expect(element.querySelector("[data-card-extra]")?.textContent ?? "").not.toContain("Combat Instincts");
	});

	it("takes an action for its use and sets its status and mark (Berserker Basics, p185)", async () => {
		const agent = await makeAgent();
		await giveFeats(agent, ["Berserker Basics"]);
		const action = await waitFor(() => agent.system.rules.find((rule) => rule.kind === "action" && rule.key === "rage"), { message: "the action" });
		const str = agent.system.attributes.str.value;
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("enraged") && agent.system.attributes.str.value === str + 3, { message: "the rage" });
		// Every Berserker feat's rages come from one count (module/rules/feat-uses.js).
		expect(agent.system.featUses.some((record) => record.ref === "pool:berserkerRage" && record.used === 1)).toBe(true);
	});
});

describe("combat feats as data", () => {
	it("Berserker Mastery's free rage takes Basics' place, at +5, from the same count (p185)", async () => {
		const agent = await makeAgent();
		await giveFeats(agent, ["Berserker Basics", "Berserker Mastery"]);
		const action = await waitFor(() => {
			const actions = agent.system.rules.filter((rule) => rule.kind === "action" && rule.key === "rage");
			return actions.length === 1 && actions[0].time === "free" ? actions[0] : null;
		}, { message: "Mastery's rage alone" });
		const str = agent.system.attributes.str.value;
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("enraged") && agent.system.attributes.str.value === str + 5, { message: "the +5 rage" });
		expect(agent.system.featUses.find((record) => record.ref === "pool:berserkerRage")?.used).toBe(1);
	});

	it("Two-Shot Burst fires 1 extra shot from a pistol, and Lightning Reflexes is on (p176, p182)", async () => {
		const agent = await agentWithGear(["Beretta 92, 9mm P"]);
		await giveFeats(agent, ["Autofire Basics", "Lightning Reflexes"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "twoShotBurst"), { message: "the trick" });
		expect(rollRules(agent, "initiative", rollerContext(agent), { scope: "actor" }).effects.initiativeTwice).toBe(true);
		const pistol = agent.items.getName("Beretta 92, 9mm P");
		const loaded = pistol.system.ammoState.loaded;
		const count = game.messages.size;
		fillNext({ action: "standardAttack", trick: "twoShotBurst" });
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: pistol.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(card).attack.shots).toBe(2);
		expect(cardState(card).attack.trickName).toBe("Two-Shot Burst");
		await waitFor(() => pistol.system.ammoState.loaded === loaded - 2, { message: "2 shots spent" });
	});

	it("Hammer Basics' Crush! adds +2 and the hammer's armor-piercing (p181)", async () => {
		const agent = await agentWithGear(["Hammer, tool"]);
		await giveFeats(agent, ["Hammer Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "crush"), { message: "the trick" });
		const hammer = agent.items.getName("Hammer, tool");
		const count = game.messages.size;
		fillNext({ action: "standardAttack", trick: "crush" });
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: hammer.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		const state = cardState(card);
		expect(state.modifiers.filter((modifier) => modifier.name === "Hammer Basics").reduce((sum, modifier) => sum + modifier.value, 0)).toBe(2);
		expect(state.attack.damage.ap).toBe(2);
		expect(state.attack.trickName).toBe("Crush!");
	});

	it("Martial Arts deals 1d6 bare-handed (p188)", async () => {
		const agent = await agentWithGear([]);
		// Martial Arts builds on the Unarmed proficiency's 1d4 (p331).
		await agent.update({ "system.proficiencies": ["unarmed"] });
		const [feat] = await giveFeats(agent, ["Martial Arts"]);
		await feat.update({ "system.choice": "dex" });
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "unarmedDamage"), { message: "the rule" });
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		await withDice(everyDie(10), () => rollAttack(agent));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(card).attack.damage.formula.startsWith("1d6"), cardState(card).attack.damage.formula).toBe(true);
	});
});

describe("Style, Chance, Covert and Gear feats as data", () => {
	it("Lady Luck's Smile widens the explosion and Fortune Favors the Bold steps the die up (p191–192)", async () => {
		const agent = await agentWithGear([]);
		const die = agent.system.actionDice.die;
		await giveFeats(agent, ["Lady Luck's Smile", "Fortune Favors the Bold"]);
		await waitFor(() => agent.system.actionDice.explode === "wide", { message: "the wide explosion" });
		expect(agent.system.actionDice.die).toBe(Math.min(12, die + 2));
	});

	it("Better Luck Next Time gives back a lone boosting die that shows a 1 (p191)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Better Luck Next Time"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "refundOnOne"), { message: "the rule" });
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(10), () => rollSkillCheck(agent, "athletics", { check: "", dc: 10 }));
		const card = await newMessage(count, (message) => cardState(message)?.actor === agent.uuid, "the check card");
		const dice = agent.system.actionDice.value;
		await withDice(everyDie(1), () => boost(card, agent));
		await waitFor(() => cardState(game.messages.get(card.id)).boosts.length === 1, { message: "the boost" });
		await waitFor(() => agent.system.actionDice.value === dice, { message: "the die given back" });
	});

	it("Ambush Basics and Supremacy give the agent 2 sneak attack dice (p195)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Ambush Basics", "Ambush Supremacy"]);
		await waitFor(() => agent.system.sneakAttack === 2, { message: "2 sneak attack dice" });
	});
});

describe("Advanced Skill, Tradecraft, Chase and Terrain feats as data", () => {
	it("Jackrabbit Start moves a manhunt's starting Lead 2 toward its Prey (p194)", async () => {
		const predator = await makeAgent();
		const prey = await makeAgent();
		await giveFeats(prey, ["Jackrabbit Start"]);
		await waitFor(() => prey.system.rules.some((rule) => rule.key === "leadShift"), { message: "the rule" });
		const conflict = {
			type: "manhunt", predator: "a", lead: 5, setup: { radius: "city" },
			sides: { a: { roller: predator.uuid, actors: [predator.uuid] }, b: { roller: prey.uuid, actors: [prey.uuid] } }
		};
		expect(suggestedLead(conflict).lead).toBe(7);
	});

	it("Practice Makes Perfect counts a low roll as 10 with its feat's skills (p202)", async () => {
		const agent = await makeAgent();
		const [feat] = await giveFeats(agent, ["Practice Makes Perfect"]);
		await feat.update({ "system.choice": "observer" });
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "naturalFloor"), { message: "the rule" });
		const count = game.messages.size;
		fillNext({});
		// A 6 is outside even an untrained check's error range (an error is never raised).
		await withDice(everyDie(6), () => rollSkillCheck(agent, "notice", { check: "", dc: 10 }));
		const card = await newMessage(count, (message) => cardState(message)?.actor === agent.uuid, "the check card");
		const state = cardState(card);
		expect(state.naturalFloor).toBe(10);
		expect(cardOutcome(state).result).toBe(10 + state.bonus);
	});
});

/** An agent with levels in one compendium class. */
async function classAgent(name, levels) {
	const agent = await makeAgent();
	const [cls] = await giveItems(agent, "classes", name);
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

describe("class abilities as data", () => {
	it("Fortunes of War gives a Level 2 Soldier DR 1/—, and accurate doubles attack boosts (p51)", async () => {
		const agent = await classAgent("Soldier", 2);
		await waitFor(() => agent.system.combat.dr.melee === 1 && agent.system.combat.dr.ranged === 1, { message: "DR 1/—" });
		expect(agent.system.doubledDice.attack).toBe(true);
		expect(agent.system.rules.some((rule) => rule.key === "fortunesOfWar")).toBe(true);
	});

	it("an Explorer's Bonus Feat adds to the allowance (p33)", async () => {
		const agent = await classAgent("Explorer", 3);
		await waitFor(() => agent.system.allowances.feats.classes === 1, { message: "1 bonus feat" });
	});

	it("All Over the World turns a failed Athletics check into a success up to DC class level + 20 (p33)", async () => {
		const agent = await classAgent("Explorer", 1);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "autoSucceed"), { message: "the rule" });
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(5), () => rollSkillCheck(agent, "athletics", { check: "", dc: 15 }));
		const card = await newMessage(count, (message) => cardState(message)?.actor === agent.uuid, "the check card");
		const state = cardState(card);
		expect(state.autoSucceed).toBe(21);
		expect(cardOutcome(state).success).toBe(true);
	});
});

describe("expert class abilities and NPCs' class ability quality", () => {
	it("an NPC's class ability quality reads the written ability: Fortunes of War II gives DR 2/— (p448, p51)", async () => {
		const npc = await makeActor("npc", { system: { category: "special", qualities: [{ key: "classAbility", choice: "Fortunes of war II", rank: 2 }] } });
		await waitFor(() => npc.system.combat.dr.melee === 2 && npc.system.combat.dr.ranged === 2, { message: "DR 2/—" });
	});

	it("a Counter-Terrorist's Shoot First doubles attack boosts in a combat's first round only (p71)", async () => {
		// Its requirements: BAB +3 from other classes, Ambush Basics and CQB Basics, or its abilities lapse (p67, p71).
		// Explorer 4 gives the BAB without a core ability that doubles boosts.
		const agent = await makeAgent();
		const [explorer, counter] = await giveItems(agent, "classes", ["Explorer", "Counter-Terrorist"]);
		await giveFeats(agent, ["Ambush Basics", "CQB Basics"]);
		const level = (cls, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" });
		await agent.update({ "system.advancement": [...[0, 1, 2, 3].map((index) => level(explorer, index)), level(counter, 4)] });
		expect(agent.system.lapsed.classes).toEqual([]);
		await waitFor(() => agent.system.doubledDice.firstRound === true, { message: "Shoot First" });
		expect(agent.system.doubledDice.attack).toBe(false);
	});
});
