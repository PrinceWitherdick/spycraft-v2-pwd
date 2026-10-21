/**
 * M38: checks whose DC comes from what they're aimed at (p139, p159–160, p167–168): Hotwire against the vehicle's
 * Complexity, a damaged ignition 10 harder; Animal Training against the targeted animal's Training DC, teaching it a
 * trained quality; Detect Search by the squares inspected; and Forecast Weather at 20.
 */
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { applyResult, fillNext, freshAgent, linked, releaseTargets, rollGcCheck, setDc, tokensDrawn, viewScene } from "./helpers.js";

describe("check-dcs", () => {
	it("Hotwire takes the vehicle's Complexity, and an error damages the ignition for 10 more (p159)", async () => {
		const agent = await freshAgent();
		const car = await makeActor("vehicle", { name: "Smoke Coupe", system: { driver: agent.uuid, complexity: "17/+2" } });
		const first = await rollGcCheck(agent, "security", "hotwire", { natural: 1 });
		expect(cardState(first).dc).toBe(17);
		expect(cardState(first).apply.vehicle).toBe(car.uuid);
		await applyResult(first);
		await waitFor(() => car.getFlag(SYSTEM_ID, "hotwire")?.damaged, { message: "the ignition damaged" });
		const second = await rollGcCheck(agent, "security", "hotwire", { values: { retry: false }, natural: 15 });
		expect(cardState(second).dc).toBe(27);
		expect(cardState(second).addedDc).toBe(10);
	});

	it("Animal Training aims at the animal's Training DC and teaches it a trained quality (p167–168, p447)", async () => {
		const agent = await freshAgent(linked);
		const dog = await makeActor("npc", { name: "Smoke Hound", system: { category: "animal" }, ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: dog, x: 3, y: 2 }]);
		// Targeting before the token has drawn its target arrows trips core's arrow animation on a fresh canvas.
		const [token] = await tokensDrawn(dog);
		token.setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(agent, "survival", "animalTraining", { values: { dc: "" }, natural: 20 });
		// Wild: no trained quality yet, so DC 30 and +2 error range.
		expect(cardState(card).dc).toBe(30);
		expect(cardState(card).apply.kind).toBe("animalTraining");
		// The GC sets a DC it beats, then picks what it learns.
		await setDc(card, 5);
		releaseTargets();
		fillNext({ choice: "mount" });
		await applyResult(card);
		await waitFor(() => dog.system.qualities.some((entry) => entry.key === "mount"), { message: "the hound trained to carry a rider" });
	}, { timeout: 120_000 });

	it("Detect Search's DC counts the squares, and Forecast Weather's is 20 (p139, p168)", async () => {
		const agent = await freshAgent();
		const search = await rollGcCheck(agent, "investigation", "detectSearch", { more: [{ value: 3 }] });
		expect(cardState(search).dc).toBe(25);
		const forecast = await rollGcCheck(agent, "survival", "forecastWeather", {});
		expect(cardState(forecast).dc).toBe(20);
	});
});
