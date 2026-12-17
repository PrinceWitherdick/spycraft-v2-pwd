/**
 * M77: dispositions, threats and favors. The Marks' worse starting dispositions (p192), Threaten's hurt opponent within
 * CQB Range and Glint of Madness (p363, p205), Hostile Negotiator's Intimidate (p72), Favor for a Favor's bribe
 * (p33, p36), Silver Tongue's toll (p207), Security Detail's bodyguards (p79), and the bonuses teammates bring a check
 * (Follow My Lead, p36; Cleaning Crew, p69).
 *
 * Most rules come on homemade feats carrying the packs' rules; the Marks and Silver Tongue come from the compendium,
 * and Security Detail from the Politico class.
 */
import { getConflict } from "../../module/actions/conflict.js";
import { applyChange, endingChanges } from "../../module/actions/conflict/changes.js";
import { setDisposition } from "../../module/actions/disposition.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, waitFor } from "./harness.js";
import {
	BUY, PISTOL, SLOW, agentWithGear, boughtAttributes, clickCard, fight, giveFeats, loc, makePlayer, newMessage, releaseTargets, rollGcCheck, tokenOf,
	tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const NEUTRAL_OR_WORSE = ["neutral", "aloof", "unfriendly", "hostile", "adversarial"];

const damageFlag = (message) => message?.flags?.[SYSTEM_ID]?.damage ?? null;
const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/** Give an actor a homemade feat carrying some rules, and wait for them to reach it. */
async function knack(actor, rules, { name = "Smoke Standing Knack", tree = "style" } = {}) {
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
	// An expert class's entry requirements don't matter here.
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/** What a check card adds to its die. */
const cardTotal = (card) => cardState(card)?.bonus;

describe("m77 dispositions, threats and favors", () => {
	it("an NPC with 2 or more Ranged Combat feats starts 2 grades worse toward a Mark of Conflict holder (p192)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Mark of Conflict"]);
		await waitFor(() => agent.system.featEffects?.hostileStart?.length, { message: "the Mark's effect" });
		const shooter = await makeActor("npc");
		await shooter.createEmbeddedDocuments("Item", [1, 2].map((n) => ({ name: `Smoke Ranged ${n}`, type: "feat", system: { tree: "rangedCombat", waived: true } })));
		const brawler = await makeActor("npc");
		await brawler.createEmbeddedDocuments("Item", [{ name: "Smoke Ranged 1", type: "feat", system: { tree: "rangedCombat", waived: true } }, {
			name: "Smoke Melee", type: "feat", system: { tree: "meleeCombat", waived: true }
		}]);
		expect(shooter.system.dispositionToward(agent.id)).toBe("unfriendly");
		expect(brawler.system.dispositionToward(agent.id), "only 1 Ranged Combat feat").toBe("neutral");
		const plain = await makeActor("agent");
		expect(shooter.system.dispositionToward(plain.id), "no Mark").toBe("neutral");
		// A shift counts from there.
		await setDisposition(shooter, agent.id, "aloof");
		await waitFor(() => shooter.system.dispositionToward(agent.id) === "aloof", { message: "the shift" });
	});

	it("a Threaten needs an opponent the threatener's attacks have hurt, within CQB Range; Glint of Madness needs no hurt (p363, p205)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const madman = await makeActor("agent");
		await knack(madman, [{ id: "unhurt", kind: "effect", key: "threatenUnhurt", value: true }]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: madman, x: 5, y: 6, disposition: FRIENDLY },
			{ actor: npc, x: 6, y: 5, disposition: HOSTILE }
		]);
		await tokensDrawn(agent, madman, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const combat = await fight([tokenOf(agent), tokenOf(madman), tokenOf(npc)], [30, 20, 10]);
		await combat.startCombat();
		const foe = tokenOf(npc).actor;
		const contests = (count) => messagesSince(count).filter((message) => contestOf(message)?.maneuver === "threaten");

		let count = game.messages.size;
		const unhurt = await warningsDuring(() => startManeuver(agent, "threaten"));
		expect(unhurt.some((text) => text.includes(loc("spycraft.dealings.threaten.unhurt", { name: tokenOf(npc).name }))), unhurt.join(" | ")).toBe(true);
		expect(contests(count).length, "no contest").toBe(0);

		// A 6-point hit costs the special NPC 6 vitality: now the agent may threaten it.
		const before = foe.system.vitality.value;
		count = game.messages.size;
		await postDamageCard(agent, {
			attacker: agent.uuid, attackerName: agent.name, target: foe.uuid, targetName: foe.name, weapon: "Smoke blow",
			formula: "6", hits: [{ total: 6, boosted: false }], types: ["lethal"], against: "melee"
		});
		const card = await newMessage(count, (message) => damageFlag(message)?.target === foe.uuid, "the damage card");
		await clickCard(card, "[data-damage-action=apply]");
		await waitFor(() => foe.system.vitality.value <= before - 5, { message: "the vitality lost" });
		await waitFor(() => foe.getFlag(SYSTEM_ID, "hurtBy")?.by?.includes(agent.uuid), { message: "the hurt noted" });
		count = game.messages.size;
		await startManeuver(agent, "threaten");
		await newMessage(count, (message) => contestOf(message)?.maneuver === "threaten", "the agent's Threaten");

		// Glint of Madness threatens an opponent it never hurt, on the madman's own turn...
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.actorId === madman.id, { message: "the madman's turn" });
		count = game.messages.size;
		await startManeuver(madman, "threaten");
		await newMessage(count, (message) => contestOf(message)?.maneuver === "threaten", "the madman's Threaten");
		// ...but not one past CQB Range (30 ft.): 8 squares off is 40 ft.
		await tokenOf(madman).document.update({ x: 14 * canvas.scene.grid.size }, { animate: false });
		await waitFor(() => tokenOf(madman).document.x === 14 * canvas.scene.grid.size, { message: "the move" });
		count = game.messages.size;
		const far = await warningsDuring(() => startManeuver(madman, "threaten"));
		expect(far.some((text) => text.includes(loc("spycraft.dealings.threaten.range", { name: tokenOf(npc).name }))), far.join(" | ")).toBe(true);
		expect(contests(count).length, "no contest from afar").toBe(0);
	}, SLOW);

	it("Stare Down's free Threaten and CQB Mastery with a readied pistol reach an opponent never hurt (p68, p182)", async () => {
		releaseTargets();
		const brawler = await makeActor("agent");
		await knack(brawler, [{
			id: "stareDown", kind: "effect", key: "actionTime", value: { actions: ["threaten"], time: "free", unhurt: true }, when: { ask: true },
			text: "Smoke Stare Down: you just knocked out or killed an opponent"
		}]);
		const gunner = await agentWithGear([PISTOL]);
		await giveFeats(gunner, ["CQB Mastery"]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([
			{ actor: brawler, x: 5, y: 5, disposition: FRIENDLY }, { actor: gunner, x: 5, y: 6, disposition: FRIENDLY },
			{ actor: npc, x: 6, y: 5, disposition: HOSTILE }
		]);
		await tokensDrawn(brawler, gunner, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const combat = await fight([tokenOf(brawler), tokenOf(gunner), tokenOf(npc)], [30, 20, 10]);
		await combat.startCombat();
		const contests = (count) => messagesSince(count).filter((message) => contestOf(message)?.maneuver === "threaten");
		const unhurtText = loc("spycraft.dealings.threaten.unhurt", { name: tokenOf(npc).name });

		// Stare Down declined: the Threaten is a plain one, and the opponent hasn't been hurt.
		let count = game.messages.size;
		answerDialog(() => "no");
		const declined = await warningsDuring(() => startManeuver(brawler, "threaten"));
		expect(declined.some((text) => text.includes(unhurtText)), declined.join(" | ")).toBe(true);
		expect(contests(count).length, "no contest without Stare Down").toBe(0);
		const mine = combat.combatants.find((entry) => entry.actorId === brawler.id);
		expect(mine.system.spent ?? 0, "no action counted").toBe(0);
		// Taken: a free Threaten on the unhurt opponent.
		count = game.messages.size;
		answerDialog(() => "yes");
		await startManeuver(brawler, "threaten");
		await newMessage(count, (message) => contestOf(message)?.maneuver === "threaten", "the Stare Down Threaten");

		// CQB Mastery, on the gunner's own turn: only with a ranged weapon readied.
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.actorId === gunner.id, { message: "the gunner's turn" });
		count = game.messages.size;
		const holstered = await warningsDuring(() => startManeuver(gunner, "threaten"));
		expect(holstered.some((text) => text.includes(unhurtText)), holstered.join(" | ")).toBe(true);
		expect(contests(count).length, "no contest with the pistol put away").toBe(0);
		await gunner.items.find((item) => item.name === PISTOL).update({ "system.ready": "drawn" });
		await waitFor(() => gunner.system.featEffects?.threatenUnhurt === true, { message: "CQB Mastery with the pistol drawn" });
		count = game.messages.size;
		await startManeuver(gunner, "threaten");
		await newMessage(count, (message) => contestOf(message)?.maneuver === "threaten", "the CQB Mastery Threaten");
	}, SLOW);

	it("Hostile Negotiator's box puts Intimidate's bonus on Networking against a Neutral NPC, and isn't offered against a Friendly one (p72)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { system: { attributes: boughtAttributes({ ...BUY, wis: 18, cha: 8 }) } });
		await knack(agent, [{
			id: "intimidate", kind: "effect", key: "skillBonusFrom", value: ["intimidate"],
			when: { skill: ["manipulate", "networking"], disposition: NEUTRAL_OR_WORSE, ask: true }, text: "Smoke: Intimidate in place"
		}]);
		const npc = await makeActor("npc");
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		// The best Intimidate bonus in place of Networking's with Cha, the contact check's attribute.
		const bonuses = () => JSON.stringify({ intimidate: agent.system.skills.intimidate.bonuses, networking: agent.system.skills.networking.bonuses });
		const best = Math.max(...agent.system.skills.intimidate.bonuses.map((entry) => entry.total));
		const own = agent.system.skills.networking.bonuses.find((entry) => entry.attribute === "cha").total;
		const gain = best - own;
		expect(gain, `Intimidate is the better bonus here: ${bonuses()}`).toBeGreaterThan(0);
		const plain = cardTotal(await rollGcCheck(agent, "networking", "contact"));
		const ticked = cardTotal(await rollGcCheck(agent, "networking", "contact", { values: { "featRules.0": true } }));
		expect(ticked, `Intimidate's bonus: ${plain} plain, ${bonuses()}`).toBe(plain + gain);
		// Friendly toward the agent: no box, so nothing to tick.
		const target = tokenOf(npc).actor;
		await setDisposition(target, agent.id, "friendly", { force: true });
		await waitFor(() => target.system.dispositionToward(agent.id) === "friendly", { message: "Friendly" });
		let boxes = null;
		answerDialog((_dialog, element) => {
			boxes = element.querySelectorAll("[name^='featRules']").length;
		});
		const friendly = cardTotal(await withDice([[15, 20]], () => rollSkillCheck(agent, "networking", { check: "contact" })));
		expect(boxes, "no box against a Friendly NPC").toBe(0);
		expect(friendly, "no Intimidate against a Friendly NPC").toBe(cardTotal(await rollGcCheck(agent, "networking", "contact")));
	}, SLOW);

	it("Favor for a Favor bribes an honorable NPC without the DC +15 and +2 error range, spending a use (p33, p36, p165)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const [favor] = await knack(agent, [{
			id: "favor", kind: "effect", key: "favorBribe", value: true, uses: { per: "mission", max: 2 },
			when: { check: ["bureaucracy.bribe", "streetwise.bribe"], ask: true }, text: "Smoke: Favor for a Favor"
		}]);
		const npc = await makeActor("npc", { system: { honorable: true } });
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const honorable = cardState(await rollGcCheck(agent, "streetwise", "bribe", { values: { dc: 20 } }));
		expect(honorable.dc, "honorable: DC +15").toBe(35);
		expect(honorable.honorable).toEqual({ dice: 0, applied: true });
		const waived = cardState(await rollGcCheck(agent, "streetwise", "bribe", { values: { dc: 20, "featRules.0": true } }));
		expect(waived.dc, "no penalty").toBe(20);
		expect(waived.error, "no +2 error range").toBe(honorable.error - 2);
		expect(waived.honorable.waived).toBe(true);
		const card = game.messages.contents.at(-1);
		expect(card.content).toContain(loc("spycraft.dealings.favorWaived"));
		await waitFor(() => usesLeftFor(agent)(favor) === 1, { message: `the use spent: ${JSON.stringify(agent.system.featUses)}` });
	}, SLOW);

	it("Silver Tongue's won seduction costs the loser 1 temporary Wisdom, never below 6 (p207)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Silver Tongue"]);
		await waitFor(() => agent.system.featEffects?.seductionToll === 1, { message: "the feat's effect" });
		const mark = await makeActor("npc", { system: { category: "special" } });
		const answer = await game.system.api.startConflict({ type: "seduction", name: "Smoke seduction", sides: { a: { actors: [agent.uuid] }, b: { actors: [mark.uuid] } } });
		const conflict = getConflict(answer.id);
		const wis = mark.system.attributes.wis.value;
		const tolls = endingChanges(conflict, "a").filter((entry) => entry.kind === "attributeDamage");
		expect(tolls.length).toBe(1);
		expect(tolls[0].text).toBe(loc("spycraft.dealings.silverTongue", { name: mark.name, by: agent.name }));
		expect(await applyChange(tolls[0])).toBe(true);
		await waitFor(() => mark.system.attributes.wis.value === wis - 1, { message: `Wisdom ${mark.system.attributes.wis.value}` });
		expect(endingChanges(conflict, "b").some((entry) => entry.kind === "attributeDamage"), "losing costs the mark nothing").toBe(false);
		// At 6 already, nothing more.
		const steady = await makeActor("npc", { system: { category: "special" } });
		await steady.update({ "system.attributeDamage.wis.temporary": steady.system.attributes.wis.value - 6 });
		await waitFor(() => steady.system.attributes.wis.value === 6, { message: `Wisdom 6: ${steady.system.attributes.wis.value}` });
		expect(await applyChange({ ...tolls[0], actor: steady.uuid })).toBe(true);
		expect(steady.system.attributes.wis.value).toBe(6);
	}, SLOW);

	it("Security Detail's bodyguards are Supportive toward the Politico and Friendly toward a teammate (p79)", async () => {
		const player = await makePlayer();
		const mate = await makeActor("agent", { ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const agent = await classAgent("Politico", 6);
		const action = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.callIn), { message: "the callIn action" });
		expect(action.callIn.dispositions).toEqual({ owner: "supportive", team: "friendly" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const guards = await waitFor(() => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, "companion")?.owner === agent.uuid), { message: "the bodyguards" });
		expect(guards.system.dispositionToward(agent.id)).toBe("supportive");
		expect(guards.system.dispositionToward(mate.id)).toBe("friendly");
		await player.delete();
	}, SLOW);

	it("a teammate's check takes Cleaning Crew's synergy within 30 ft. and Follow My Lead's insight while the Faceman is present (p69, p36)", async () => {
		releaseTargets();
		const cleaner = await makeActor("agent");
		await knack(cleaner, [{ id: "crew", kind: "effect", key: "teamCheck", value: 3, team: { skill: "blend", type: "synergy", within: 30 } }], { name: "Smoke Cleaning Crew" });
		const face = await makeActor("agent");
		await knack(face, [{ id: "lead", kind: "effect", key: "teamCheck", value: 2, team: { check: "falsify.disguise", type: "insight", senses: true } }], { name: "Smoke Follow My Lead" });
		const mate = await makeActor("agent");
		await viewScene([
			{ actor: mate, x: 5, y: 5, disposition: FRIENDLY }, { actor: cleaner, x: 7, y: 5, disposition: FRIENDLY }, { actor: face, x: 5, y: 7, disposition: FRIENDLY }
		]);
		await tokensDrawn(mate, cleaner, face);
		const modifiers = (card) => cardState(card).modifiers ?? cardState(card).featModifiers ?? [];
		// A synergy bonus is never granted to a passive check (p94; F-100), and Stealth is always passive: an active Other use
		// of Blend takes Cleaning Crew's.
		const blendOf = (actor) => rollGcCheck(actor, "blend", undefined, { values: { check: "|dex" } });
		const blend = await blendOf(mate);
		const disguise = await rollGcCheck(mate, "falsify", "disguise");
		const describeCard = (card) => JSON.stringify(cardState(card)).slice(0, 600);
		expect(JSON.stringify(cardState(blend)).includes("Smoke Cleaning Crew"), describeCard(blend)).toBe(true);
		expect(JSON.stringify(cardState(disguise)).includes("Smoke Follow My Lead"), describeCard(disguise)).toBe(true);
		expect(JSON.stringify(cardState(blend)).includes("Smoke Follow My Lead"), "Follow My Lead is Disguise only").toBe(false);
		// The Cleaner's own Blend check takes nothing from their own Cleaning Crew rule.
		expect(JSON.stringify(cardState(await blendOf(cleaner))).includes("Smoke Cleaning Crew")).toBe(false);
		// 40 ft. away, Cleaning Crew doesn't reach.
		await tokenOf(cleaner).document.update({ x: 13 * canvas.scene.grid.size }, { animate: false });
		await waitFor(() => tokenOf(cleaner).document.x === 13 * canvas.scene.grid.size, { message: "the move" });
		const far = await blendOf(mate);
		expect(JSON.stringify(cardState(far)).includes("Smoke Cleaning Crew"), "out of reach").toBe(false);
		expect(cardTotal(blend) - cardTotal(far), `the synergy: ${modifiers(blend).length}`).toBe(3);
	}, SLOW);
});
