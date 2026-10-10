/**
 * NPC qualities the map now follows (M24): a squad's commander leading its group checks, flight's turns and the
 * subdual that maneuvering costs, and doors an untrained animal can't open (p449–450).
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import { fight, loc, newMessage, setSetting, tokenOf } from "./helpers.js";

/** A flying NPC (flight 1: 20 ft.) on square 2,2, in a started fight, and its token and combat. */
async function flierInFight() {
	const flier = await makeActor("npc", { name: "Smoke Flier", system: { category: "special", qualities: [{ key: "flight", rank: 1 }] } });
	const foe = await makeActor("agent", { prototypeToken: { actorLink: true } });
	await sceneWithTokens([{ actor: flier, x: 2, y: 2 }, { actor: foe, x: 20, y: 15 }]);
	const token = tokenOf(flier);
	expect(token.actor.system.flightSpeed, "a flying Speed").toBe(20);
	const combat = await fight([token, tokenOf(foe)], [20, 10]);
	await combat.startCombat();
	return { token: token.document, combat, combatant: combat.combatants.find((entry) => entry.tokenId === token.id) };
}

describe("NPC qualities on the map", () => {
	it("a squad brings its commander into a cooperative check, as its leader (p449)", async () => {
		const squad = await makeActor("npc", { name: "Smoke Squad", system: { category: "standard", group: true } });
		const sergeant = await makeActor("npc", { name: "Smoke Sergeant", system: { category: "standard", group: true, commander: true, squad: squad.id } });
		await sceneWithTokens([{ actor: squad, x: 2, y: 2 }, { actor: squad, x: 4, y: 2 }, { actor: sergeant, x: 6, y: 2 }]);
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		const squadRow = canvas.scene.tokens.find((token) => token.actorId === squad.id).id;
		const row = app.element.querySelector(`input[name="npcs.${squadRow}.include"]`).closest("li, tr, .spycraft-row, div");
		expect(row.textContent).toContain(loc("spycraft.group.npc.ledBy", { name: "Smoke Sergeant" }));
		for (const box of app.element.querySelectorAll("input[name$='.include']")) box.checked = false;
		app.element.querySelector(`input[name="npcs.${squadRow}.include"]`).checked = true;
		app.element.querySelector("[name=check]").value = "athletics||str";
		const mode = app.element.querySelector("[name=mode]");
		mode.value = "cooperative";
		mode.dispatchEvent(new Event("change"));
		app.element.querySelector(`input[name=lead][value="${squadRow}"]`).checked = true;
		const count = game.messages.size;
		app.element.querySelector("button[type=submit]").click();
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.group, "the group card");
		const { participants } = card.flags[SYSTEM_ID].group;
		const leader = participants.find((entry) => entry.role === "leader");
		expect(leader?.name, "the commander leads").toBe("Smoke Sergeant");
		expect(participants.find((entry) => entry.name === "Smoke Squad")?.role, "the squad helps").toBe("helper");
	});

	it("a flier that climbs takes 1 subdual as the round ends (p449)", async () => {
		const { token, combat, combatant } = await flierInFight();
		await token.move([{ x: 300, y: 200, elevation: 10, action: "fly" }]);
		await waitFor(() => combatant.system.flightManeuver, { message: "the climb noted" });
		const count = game.messages.size;
		await combat.nextRound();
		await newMessage(count, (message) => message.content.includes(loc("spycraft.npc.flightSubdual", { name: "Smoke Flier", amount: 1 })), "the subdual line");
	});

	it("a turn sharper than flight allows is warned of (p449)", async () => {
		const { token } = await flierInFight();
		const warnings = [];
		const original = ui.notifications.warn;
		ui.notifications.warn = (text, ...rest) => {
			warnings.push(String(text));
			return original.call(ui.notifications, text, ...rest);
		};
		try {
			// 5 ft. east, then a 45° turn: 15 ft. of straight flight is needed first.
			await token.move([{ x: 300, y: 200, elevation: 10, action: "fly" }, { x: 400, y: 300, elevation: 10, action: "fly" }]);
			await waitFor(() => warnings.some((text) => text.includes(loc("spycraft.npc.flightTurn", { name: token.name }))), { message: "the turn warning" });
		} finally {
			ui.notifications.warn = original;
		}
	});

	it("an animal without open doors can't open a door; with the quality, or the setting off, it can (p450)", async () => {
		const dog = await makeActor("npc", { name: "Smoke Dog", system: { category: "animal" } });
		await sceneWithTokens([{ actor: dog, x: 2, y: 2 }]);
		const { CLOSED, OPEN } = CONST.WALL_DOOR_STATES;
		const [door] = await canvas.scene.createEmbeddedDocuments("Wall", [{
			c: [400, 100, 400, 400], move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL,
			door: CONST.WALL_DOOR_TYPES.DOOR, ds: CLOSED
		}]);
		tokenOf(dog).control({ releaseOthers: true });
		await door.update({ ds: OPEN });
		expect(door.ds, "the dog can't open it").toBe(CLOSED);
		await setSetting("mapReadingDoors", false);
		try {
			await door.update({ ds: OPEN });
			expect(door.ds, "with the setting off").toBe(OPEN);
		} finally {
			await setSetting("mapReadingDoors", true);
		}
		await door.update({ ds: CLOSED });
		expect(door.ds, "closing is always allowed").toBe(CLOSED);
		await tokenOf(dog).actor.update({ "system.qualities": [{ key: "openDoors", rank: 1 }] });
		await waitFor(() => tokenOf(dog).actor.system.traits.includes("openDoors"), { message: "the quality" });
		await door.update({ ds: OPEN });
		expect(door.ds, "a trained dog opens it").toBe(OPEN);
	});
});
