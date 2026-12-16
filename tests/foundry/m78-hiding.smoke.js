/**
 * M78: hiding things and finding them. Stash It's and Wired for Sound's objects that only a threat finds (p41, p50),
 * Big Brother's card and feed (p50), Nest's Tactics (p82), Master Key's Decipher DC (p38), Armor Basics' partial armor
 * (p174), Explosive Basics' saves (p176), and the trails Traceless, Tracking Basics and Zeroed change (p198, p209).
 *
 * The feats come from the compendium, Big Brother and Master Key from their classes; Stash It, Wired for Sound and
 * Nest ride on homemade feats carrying the packs' rules.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { addStatus } from "../../module/actions/conditions.js";
import { encryptionDc } from "../../module/actions/electronics.js";
import { chargeState, setCharge } from "../../module/actions/explosives.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { endScene } from "../../module/actions/scene.js";
import { stashedItems } from "../../module/actions/stash.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, createInOrder, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	agentWithGear, clickCard, everyDie, fillNext, giveFeats, loc, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const STASH = "sleightOfHand.stashItemPerson";

/** Give an actor a homemade feat carrying some rules, and wait for them to reach it. */
async function knack(actor, rules, { name = "Smoke Hiding Knack", tree = "style" } = {}) {
	await actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { tree, rules, waived: true } }]);
	return waitFor(() => {
		const held = (actor.system.rules ?? []).filter((rule) => rule.name === name);
		return held.length === rules.length ? held : null;
	}, { message: "the feat's rules" });
}

/** Warnings shown while the body runs, once one has been. */
async function warningsDuring(body) {
	const shown = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (message, options) => {
		shown.push(String(message));
		return original.call(ui.notifications, message, options);
	};
	try {
		await body();
		// The warning that marks the refusal, which a card button's handler shows after the click returns.
		await waitFor(() => shown.length, { message: "the refusal's warning" });
	} finally {
		ui.notifications.warn = original;
	}
	return shown;
}

/** An agent with levels in one compendium class. */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", data);
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/** Two light items and a heavy one, as gear. */
async function smallGear(actor) {
	return createInOrder(actor, "Item", [
		{ name: "Smoke lockpick", type: "gear", system: { weight: 0.5 } },
		{ name: "Smoke toolbox", type: "gear", system: { weight: 3 } }
	]);
}

/** The values of a choice dialog's options, and pick one. */
function pickOption(seen, value) {
	answerDialog((_dialog, element) => {
		const select = element.querySelector("[name=choice]");
		seen.push(...[...select.options].map((option) => option.value));
		select.value = value;
	});
}

describe("m78 hiding things and finding them", () => {
	it("Stash It hides only an object of 1 lb. or less, which a search finds only when it threatens (p41, p162)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		await knack(agent, [{
			id: "stashIt", kind: "effect", key: "stashUnfound", value: true, when: { check: STASH, ask: true }, text: "Smoke Stash It"
		}]);
		const [light, heavy] = await smallGear(agent);
		const guard = await makeActor("npc", { system: { category: "special" } });
		const sharp = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 4, y: 4 }, { actor: guard, x: 6, y: 4 }, { actor: sharp, x: 6, y: 5 }]);
		await tokensDrawn(agent, guard, sharp);
		stage("stashing");
		fillNext({ dc: "5", "featRules.0": true });
		answerDialog(() => undefined);
		const stash = await withDice(everyDie(12), () => rollSkillCheck(agent, "sleightOfHand", { check: "stashItemPerson" }));
		expect(cardState(stash).stashHide).toEqual({ threatOnly: true });
		const seen = [];
		pickOption(seen, light.id);
		await clickCard(stash, "[data-card-extra=stashMark]");
		const [entry] = await waitFor(() => stashedItems(agent).length ? stashedItems(agent) : null, { message: "the stashed lockpick" });
		expect(entry.id).toBe(light.id);
		expect(entry.threatOnly).toBe(true);
		expect(seen.includes(heavy.id), "the 3-lb. toolbox isn't offered").toBe(false);

		stage("a search that doesn't threaten");
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		fillNext({ dc: "5" });
		const search = await withDice(everyDie(18), () => rollSkillCheck(guard, "search", { check: "perception" }));
		expect(cardState(search).stashSpot?.items?.[0]?.threatOnly).toBe(true);
		let count = game.messages.size;
		await clickCard(search, "[data-card-extra=stashSpot]");
		const missed = await newMessage(count, (message) => message.id !== search.id && message.content.includes(agent.name), "the GC's finding");
		expect(missed.content.includes(light.name), missed.content).toBe(false);

		stage("a search that threatens");
		fillNext({ dc: "5" });
		const threat = await withDice(everyDie(20), () => rollSkillCheck(sharp, "search", { check: "perception" }));
		count = game.messages.size;
		await clickCard(threat, "[data-card-extra=stashSpot]");
		await newMessage(count, (message) => message.content.includes(light.name), "the lockpick found");
		releaseTargets();
	});

	it("Wired for Sound hides the object on the character aimed at, and needs someone to aim at (p50)", async () => {
		releaseTargets();
		const snoop = await makeActor("agent");
		await knack(snoop, [{
			id: "wired", kind: "effect", key: "stashOnOther", value: true, when: { check: STASH, ask: true }, text: "Smoke Wired for Sound"
		}]);
		const [light] = await smallGear(snoop);
		const mark = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: snoop, x: 4, y: 4 }, { actor: mark, x: 5, y: 4 }]);
		await tokensDrawn(snoop, mark);

		stage("no one to aim at");
		fillNext({ dc: "5", "featRules.0": true });
		let refused;
		const shown = await warningsDuring(async () => {
			refused = await withDice(everyDie(12), () => rollSkillCheck(snoop, "sleightOfHand", { check: "stashItemPerson" }));
		});
		expect(refused ?? null).toBe(null);
		expect(shown.some((text) => text.includes(loc("spycraft.stash.needsOther"))), shown.join(" | ")).toBe(true);

		stage("planting the lockpick");
		await tokensDrawn(snoop, mark);
		tokenOf(mark).setTarget(true, { releaseOthers: true });
		fillNext({ dc: "5", "featRules.0": true });
		answerDialog(() => undefined);
		const stash = await withDice(everyDie(12), () => rollSkillCheck(snoop, "sleightOfHand", { check: "stashItemPerson" }));
		const foe = tokenOf(mark).actor;
		expect(cardState(stash).stashHide?.onto).toBe(foe.uuid);
		pickOption([], light.id);
		await clickCard(stash, "[data-card-extra=stashMark]");
		const [planted] = await waitFor(() => stashedItems(foe).length ? stashedItems(foe) : null, { message: "the lockpick on the mark" });
		expect(planted.name).toBe(light.name);
		expect(planted.threatOnly).toBe(true);
		await waitFor(() => !snoop.items.get(light.id), { message: "the lockpick gone from the Snoop" });
		releaseTargets();
	});

	it("Big Brother's card gives the area's size and the bugs' DC, and the feed adds +2 gear (p50)", async () => {
		const snoop = await classAgent("Snoop", 10);
		const action = await waitFor(() => (snoop.system.rules ?? []).find((rule) => rule.kind === "action" && rule.key === "bigBrother"), { message: "Big Brother" });
		const count = game.messages.size;
		await useFeatAction(snoop, action.ref);
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.hiding.bugDc", { dc: 40 })), "Big Brother's card");
		expect(card.content.includes("40,000"), card.content).toBe(true);

		const roll = (feed) => {
			answerDialog((_dialog, element) => {
				const dc = element.querySelector("[name=dc]");
				if (dc) dc.value = "10";
				const box = [...element.querySelectorAll("input[type=checkbox][name^=featRules]")]
					.find((input) => input.closest(".form-group, label")?.textContent?.includes("Big Brother feed"));
				if (feed && box) box.checked = true;
				return undefined;
			});
			return withDice([[10, 20]], () => rollSkillCheck(snoop, "investigation", { check: "research" }));
		};
		const plain = cardState(await roll(false));
		// Research isn't retried in a scene (p139).
		await endScene();
		const fed = cardState(await roll(true));
		expect(fed.bonus - plain.bonus, JSON.stringify(fed.modifiers)).toBe(2);
	});

	it("Nest puts the Tactics bonus in place of Sneak's on a Hide check, when ticked (p82)", async () => {
		const sniper = await agentWithGear([]);
		await sniper.update({ "system.skills.tactics.bought": [2, 2, 2] });
		await knack(sniper, [{
			id: "nest", kind: "effect", key: "skillBonusFrom", value: ["tactics"], when: { check: "sneak.hide", ask: true }, text: "Smoke Nest"
		}]);
		const hide = async (ticked) => {
			fillNext({ dc: "10", "featRules.0": ticked });
			answerDialog(() => undefined);
			return cardState(await withDice([[10, 20]], () => rollSkillCheck(sniper, "sneak", { check: "hide" })));
		};
		const plain = await hide(false);
		// Hide isn't retried in a scene (p163).
		await endScene();
		const nested = await hide(true);
		expect(nested.bonus, JSON.stringify(nested.modifiers)).toBeGreaterThan(plain.bonus);
	});

	it("Master Key counts an encrypted signal's Power Rating lower by its stage for the Decipher DC (p38, p279)", async () => {
		const hacker = await classAgent("Hacker", 11);
		await waitFor(() => hacker.system.featEffects?.codeDcCut === 2, { message: "Master Key II" });
		const plain = await makeActor("agent");
		expect(encryptionDc(4, plain)).toBe(20);
		expect(encryptionDc(4, hacker)).toBe(10);
		expect(encryptionDc(1, hacker), "never below 0").toBe(0);
	});

	it("Armor Basics makes worn partial armor 4 harder to spot (p174, p227)", async () => {
		releaseTargets();
		const agent = await agentWithGear([]);
		const [feat] = await giveFeats(agent, ["Armor Basics"]);
		await feat.update({ "system.choice": "partial" });
		await waitFor(() => (agent.system.featEffects?.armorSpotDc ?? []).includes("P"), { message: "Armor Basics' partial armor" });
		const [vest] = await giveItems(agent, "armor", ["Duty vest, Class IIA"]);
		await vest.update({ "system.worn": true, "system.under": "clothing" });
		expect(vest.system.armorType).toBe("P");
		const guard = await makeActor("npc", { system: { category: "special" } });
		const card = await withDice(everyDie(19), () => rollQuickCheck(guard, { skill: "notice", check: "awareness", attribute: "wis", aimedAt: agent }));
		expect(cardState(card).armorSpot?.armor).toEqual([{ name: vest.name, dc: 20, disguised: false }]);
	});

	it("Explosive Basics makes the Reflex saves against a charge its holder placed 2 harder (p176)", async () => {
		const agent = await agentWithGear(["Charge, breaching"]);
		await giveFeats(agent, ["Explosive Basics"]);
		await waitFor(() => agent.system.featEffects?.placedSaveDc === 2, { message: "Explosive Basics" });
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await tokensDrawn(agent);
		const charge = agent.items.find((item) => item.name === "Charge, breaching");
		const point = { x: canvas.grid.size * 8.5, y: canvas.grid.size * 8.5 };
		const count = game.messages.size;
		const card = await withDice(everyDie(12), () => setCharge(agent, charge, rollAttack, { point }));
		await waitFor(() => fromUuidSync(chargeState(game.messages.get(card.id)).region ?? ""), { message: "its Region" });
		const areas = game.messages.size;
		await clickCard(card, "[data-charge-action=detonate]");
		const area = await newMessage(areas, (message) => message.flags?.[SYSTEM_ID]?.area, "the blast's area card");
		expect(area.flags[SYSTEM_ID].area.dcBonus).toBe(2);
		expect(messagesSince(count).length).toBeGreaterThan(1);
	});

	it("Traceless lets only a Tracking Basics holder follow once its feats take the DC to 20; Tracking Basics reads the trail (p198, p209)", async () => {
		releaseTargets();
		const quarry = await makeActor("agent");
		await knack(quarry, [{ id: "trail", kind: "effect", key: "tracelessTrail", value: true }], { name: "Smoke Traceless", tree: "covert" });
		await quarry.createEmbeddedDocuments("Item", [1, 2, 3, 4].map((n) => ({ name: `Smoke Covert ${n}`, type: "feat", system: { tree: "covert", waived: true } })));
		const plain = await makeActor("agent");
		const tracker = await makeActor("agent");
		await giveFeats(tracker, ["Tracking Basics"]);
		await waitFor(() => tracker.system.featEffects?.readsTrail, { message: "Tracking Basics" });
		await viewScene([{ actor: quarry, x: 8, y: 4 }, { actor: plain, x: 4, y: 4 }, { actor: tracker, x: 4, y: 5 }]);
		await tokensDrawn(quarry, plain, tracker);
		tokenOf(quarry).setTarget(true, { releaseOthers: true });
		const foe = tokenOf(quarry).actor;
		await foe.update({ "system.wounds.damage": 2 });
		await waitFor(() => foe.system.wounds.value < foe.system.wounds.max, { message: `the quarry hurt: ${JSON.stringify(foe.system.wounds)}` });
		await addStatus(foe, "fatigued");

		stage("a plain tracker at DC 15 + 5 Covert feats, the quarry still there (F-270)");
		fillNext({ dc: "15" });
		const present = await withDice(everyDie(15), () => rollSkillCheck(plain, "survival", { check: "tracking" }));
		expect(Boolean(present), "rolled at the raised DC while the quarry is present").toBe(true);

		stage("a plain tracker at DC 15 + 5 Covert feats, the quarry gone");
		await tokenOf(quarry).document.update({ hidden: true });
		fillNext({ dc: "15" });
		let refused;
		const shown = await warningsDuring(async () => {
			refused = await withDice(everyDie(15), () => rollSkillCheck(plain, "survival", { check: "tracking" }));
		});
		expect(refused ?? null).toBe(null);
		expect(shown.some((text) => text.includes(loc("spycraft.hiding.traceless", { name: foe.name, dc: 20 }))), shown.join(" | ")).toBe(true);

		stage("a Tracking Basics tracker");
		fillNext({ dc: "15" });
		const card = await withDice(everyDie(19), () => rollSkillCheck(tracker, "survival", { check: "tracking" }));
		expect(cardState(card).trailRead?.hurt, JSON.stringify(cardState(card).trailRead)).toBe(true);
		const condition = game.i18n.localize(CONFIG.statusEffects.find((effect) => effect.id === "fatigued")?.name ?? "fatigued");
		expect(cardState(card).trailRead?.conditions?.includes(condition), JSON.stringify(cardState(card).trailRead)).toBe(true);
		await waitFor(() => game.messages.get(card.id).content.includes(loc("spycraft.hiding.trailHurt", { name: foe.name })), { message: "the trail's line" });
		await tokenOf(quarry)?.document.update({ hidden: false });
		releaseTargets();
	});

	it("Zeroed: proof the character is alive turns up only on a threat or critical success (p198)", async () => {
		releaseTargets();
		const ghost = await makeActor("agent");
		await giveFeats(ghost, ["Zeroed"]);
		await waitFor(() => ghost.system.featEffects?.zeroed, { message: "Zeroed" });
		const first = await makeActor("agent");
		const second = await makeActor("agent");
		await viewScene([{ actor: ghost, x: 8, y: 4 }, { actor: first, x: 4, y: 4 }, { actor: second, x: 4, y: 5 }]);
		await tokensDrawn(ghost, first, second);
		tokenOf(ghost).setTarget(true, { releaseOthers: true });
		const name = tokenOf(ghost).actor.name;
		fillNext({ dc: "5" });
		const plain = await withDice(everyDie(15), () => rollSkillCheck(first, "investigation", { check: "research" }));
		expect(cardState(plain).zeroedProof?.name).toBe(name);
		await waitFor(() => game.messages.get(plain.id).content.includes(loc("spycraft.hiding.zeroedHidden", { name })), { message: "no proof" });
		fillNext({ dc: "5" });
		const threat = await withDice(everyDie(20), () => rollSkillCheck(second, "investigation", { check: "research" }));
		await waitFor(() => game.messages.get(threat.id).content.includes(loc("spycraft.hiding.zeroedFound", { name })), { message: "the proof" });
		releaseTargets();
	});
});
