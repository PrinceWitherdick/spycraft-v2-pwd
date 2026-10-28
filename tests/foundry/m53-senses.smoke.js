/**
 * M53: Table 5.14's weather and noise, and the sight and hearing range increments (p352–353), read from the scene's
 * flags: Vision- and Hearing-tagged checks, distance in each sense's increments, and the Defense weather gives.
 */
import { rollQuickCheck } from "../../module/actions/check.js";
import { addStatus } from "../../module/actions/conditions.js";
import { senseModifier, weatherDefense } from "../../module/actions/map-reading.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, renderSheet, sceneWithTokens, stage, waitFor } from "./harness.js";
import { BUY, boughtAttributes, linked, setSetting, withDice } from "./helpers.js";

/** A linked agent with Wis 12, whose token the map readings find. */
const watcher = () => makeActor("agent", { ...linked, system: { attributes: boughtAttributes(BUY) } });

describe("m53-senses", () => {
	it("weather, noise and distance change Vision and Hearing checks, and a check with both uses the better sense (p352–353)", async () => {
		const [agent, other] = [await watcher(), await watcher()];
		// 20 squares apart: 100 ft.
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: other, x: 22, y: 2 }]);
		expect(agent.system.attributes.wis.value, "Wis 12").toBe(12);
		stage("clear and quiet");
		// 100 ft. is the first visual increment (120 ft.) but the second hearing one (60 ft.).
		expect(senseModifier(agent, { tags: ["VIS"], aimedAt: other }).modifier).toBe(0);
		expect(senseModifier(agent, { tags: ["HER"], aimedAt: other }).modifier).toBe(-2);
		const both = senseModifier(agent, { tags: ["VIS", "HER"], aimedAt: other });
		expect([both.modifier, both.sense, both.feet]).toEqual([0, "vision", 100]);
		stage("dense fog and heavy noise");
		await canvas.scene.update({ [`flags.${SYSTEM_ID}`]: { weather: { fog: "dense" }, noise: "heavy" } });
		// Sight: 120 − 40 = 80 ft. increments, 2 of them, −2, and the fog's −4. Hearing: 60 − 10 = 50 ft., −2, and −2.
		expect(senseModifier(agent, { tags: ["VIS"], aimedAt: other }).modifier).toBe(-6);
		expect(senseModifier(agent, { tags: ["HER"], aimedAt: other }).modifier).toBe(-4);
		const foggy = senseModifier(agent, { tags: ["VIS", "HER"], aimedAt: other });
		expect([foggy.modifier, foggy.sense]).toEqual([-4, "hearing"]);
		stage("not aimed at anyone");
		expect(senseModifier(agent, { tags: ["VIS"] }).modifier, "the fog alone").toBe(-4);
		stage("the setting off");
		await setSetting("mapReadingSenses", false);
		try {
			expect(senseModifier(agent, { tags: ["VIS", "HER"], aimedAt: other }).modifier).toBe(0);
		} finally {
			await setSetting("mapReadingSenses", true);
		}
	});

	it("an observer's quick check aimed at someone counts the weather and the distance (p352–353)", async () => {
		const [agent, other] = [await watcher(), await watcher()];
		// 26 squares apart: 130 ft., the second visual increment (−2) and the third hearing one (−4).
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: other, x: 28, y: 2 }]);
		const quick = (aimedAt) => withDice([[10, 20]], () => rollQuickCheck(agent, { skill: "notice", check: "awareness", attribute: "wis", aimedAt }));
		const looking = await quick(null);
		const atOther = await quick(other);
		expect(cardState(atOther).bonus - cardState(looking).bonus, "the better sense, sight, at −2").toBe(-2);
		stage("in dense fog");
		await canvas.scene.setFlag(SYSTEM_ID, "weather.fog", "dense");
		// Sight: 80 ft. increments, the second (−2), and the fog's −4. Hearing, still −4, now serves better.
		const foggy = await quick(other);
		expect(cardState(foggy).bonus - cardState(looking).bonus).toBe(-4);
	});

	it("rain drowns out sound but snow doesn't, and a Region's noise counts where the roller stands (p353)", async () => {
		const [agent, other] = [await watcher(), await watcher()];
		// 12 squares apart: 60 ft., one hearing increment of 60 ft.
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: other, x: 14, y: 2 }]);
		await canvas.scene.update({ [`flags.${SYSTEM_ID}`]: { weather: { precipitation: "heavy" } } });
		// Heavy rain: 60 − 20 = 40 ft. increments, 2 of them, −2, and the rain's −4.
		expect(senseModifier(agent, { tags: ["HER"], aimedAt: other }).modifier).toBe(-6);
		await canvas.scene.setFlag(SYSTEM_ID, "weather.fall", "snow");
		// Snow keeps the check's −4 but not the hearing increment's −20 ft.
		expect(senseModifier(agent, { tags: ["HER"], aimedAt: other }).modifier).toBe(-4);
		stage("a noisy Region");
		await canvas.scene.createEmbeddedDocuments("Region", [{
			name: "Engine room", shapes: [{ type: "rectangle", x: 100, y: 100, width: 300, height: 300 }],
			flags: { [SYSTEM_ID]: { noise: "extreme" } }
		}]);
		// Extreme noise: 60 − 20 = 40 ft. increments, −2, the snow's −4 and the noise's −4.
		await waitFor(() => senseModifier(agent, { tags: ["HER"], aimedAt: other }).modifier === -10, { message: "the Region's extreme noise" });
		expect(senseModifier(other, { tags: ["HER"], aimedAt: agent }).modifier, "outside the Region").toBe(-4);
	});

	it("weather adds to a target's Defense, and smoke already stood in counts against fog once (p353)", async () => {
		const [agent, other] = [await watcher(), await watcher()];
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: other, x: 6, y: 2 }]);
		await canvas.scene.update({ [`flags.${SYSTEM_ID}`]: { weather: { storm: "blizzard" } } });
		expect(weatherDefense(agent, other)).toBe(6);
		stage("fog and smoke");
		await canvas.scene.update({ [`flags.${SYSTEM_ID}.weather`]: { storm: "", fog: "moderate" } });
		expect(weatherDefense(agent, other)).toBe(2);
		await addStatus(other, "smokeDense");
		await waitFor(() => weatherDefense(agent, other) === 0, { message: "dense smoke outweighs moderate fog" });
	});

	it("the scene's sheet sets the noise and whether it rains or snows", async () => {
		const agent = await watcher();
		await sceneWithTokens([agent]);
		const sheet = await renderSheet(canvas.scene);
		await waitFor(() => sheet.element.querySelector(".spycraft-noise-field"), { message: "the noise select" });
		expect(Boolean(sheet.element.querySelector(`select[name='flags.${SYSTEM_ID}.noise']`))).toBe(true);
		expect(Boolean(sheet.element.querySelector(`select[name='flags.${SYSTEM_ID}.weather.fall']`))).toBe(true);
		await sheet.close();
	});
});
