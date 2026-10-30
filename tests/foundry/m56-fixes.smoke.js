/**
 * M56: fixes against the book. A Cheap Shot's weakness, its scene limit, save and end (p357); Threaten's lost
 * result (p363); a cruise missile's hardpoints (p300).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { cheapShotThisScene, landCheapShot, rollCheapShotSave } from "../../module/actions/cheap-shot.js";
import { forceHitSaves } from "../../module/actions/feat-rules.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { maneuverEffects } from "../../module/rules/maneuvers.js";
import { packId } from "../../module/system-id.js";
import { describe, expect, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import { clickCard, everyDie, fillNext, newMessage, pause, tokenOf, viewScene, withDice } from "./helpers.js";

describe("M56 fixes against the book", () => {
	it("a Cheap Shot's hit weakens the target until a save or the scene's end, once a scene (p357)", async () => {
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await pause(800);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		stage("the attack");
		const count = game.messages.size;
		fillNext({ trick: "cheapShot", weakness: "dex" });
		await withDice(everyDie(20), () => rollAttack(agent));
		const card = await newMessage(count, (message) => cardState(message)?.attack?.trick === "cheapShot", "the Cheap Shot card");
		const state = cardState(card);
		expect(state.missFlatFooted).toBe(true);
		const onHit = state.attack.damage.onHit;
		expect(onHit.find((entry) => entry.cheapShot)?.cheapShot).toBe("dex");

		stage("the hit lands");
		const speed = npc.system.speed;
		await forceHitSaves(npc, onHit, 5);
		await waitFor(() => npc.statuses.has("cheapShotDex"), { message: "the weakness" });
		expect(cheapShotThisScene(npc)).toBe(true);
		expect(npc.system.speed).toBe(speed);
		// A second Cheap Shot this scene does nothing more.
		await landCheapShot(npc, "speed", "Someone");
		await pause(200);
		expect(npc.statuses.has("cheapShotSpeed")).toBe(false);

		stage("the save");
		const before = game.messages.size;
		await withDice(everyDie(20), () => rollCheapShotSave(npc));
		const save = await newMessage(before, (message) => cardState(message)?.save?.consequence?.type === "cheapShot", "the Fortitude save");
		expect(cardState(save).dc).toBe(20);
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => !npc.statuses.has("cheapShotDex"), { message: "the Cheap Shot shaken off" });
		// It can't be tried again within the minute.
		const tries = game.messages.size;
		await landCheapShot(npc, "dex");
		await rollCheapShotSave(npc);
		expect(messagesSince(tries).some((message) => cardState(message)?.save)).toBe(false);
	});

	it("a Cheap Shot at Speed costs 10 ft., and the scene's end ends it (p357)", async () => {
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: npc, x: 4, y: 4 }]);
		const speed = npc.system.speed;
		await landCheapShot(npc, "speed", "Someone");
		await waitFor(() => npc.statuses.has("cheapShotSpeed"), { message: "the weakness" });
		expect(npc.system.speed).toBe(Math.max(0, speed - 10));
		await endScene();
		await waitFor(() => !npc.statuses.has("cheapShotSpeed"), { message: "the scene's end" });
		expect(cheapShotThisScene(npc)).toBe(false);
	});

	it("an opponent who beats a Threaten gains +1 with their next attack, +2 on a critical (p363)", () => {
		expect(maneuverEffects("threaten", { actorWon: false, critical: false }).map((effect) => effect.note)).toEqual(["tauntPlusOne"]);
		expect(maneuverEffects("threaten", { actorWon: false, critical: true }).map((effect) => effect.note)).toEqual(["tauntPlusTwo"]);
	});

	it("a cruise missile takes 2 hardpoints (p300)", async () => {
		const pack = game.packs.get(packId("upgrades"));
		const index = await pack.getIndex();
		const entry = index.find((item) => item.name.toLowerCase().includes("cruise missile"));
		expect(Boolean(entry)).toBe(true);
		const item = await pack.getDocument(entry._id);
		expect(item.system.hardpoints).toBe(2);
	});
});
