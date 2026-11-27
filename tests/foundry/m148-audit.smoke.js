/**
 * M148: the seventh gap audit. A diving hardsuit ignores depth (p286), Stealth's key attribute follows the crowd
 * (p120), and a Pointman's Generous die boosts a teammate's damage, once (p41).
 *
 * The armor and classes come from the compendium.
 */
import { diveTo } from "../../module/actions/environment.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW, cardElement, clickCard, fillNext, linked, rendered, viewScene, warnedBy } from "./helpers.js";

describe("m148-audit", () => {
	it("a worn diving hardsuit takes no pressure saves at 300 ft. (p286)", async () => {
		const diver = await makeActor("agent", { name: "Smoke Hardsuit Diver", ...linked });
		const [suit] = await giveItems(diver, "armor", "Diving hardsuit (sealed)");
		await suit.update({ "system.worn": true });
		await waitFor(() => diver.system.featEffects?.depthImmune === 2000, { message: "the depth limit" });
		await diveTo([diver], 300);
		const count = game.messages.size;
		await game.time.advance(5 * 60);
		await new Promise((resolve) => setTimeout(resolve, 1500));
		const saves = game.messages.contents.slice(count).filter((message) => message.content.includes(diver.name) && /pressure/i.test(message.content));
		expect(saves, "no pressure save cards").toHaveLength(0);
	}, SLOW);

	it("Stealth among fewer than 10 people refuses Charisma (p120)", async () => {
		const sneak = await makeActor("agent", { name: "Smoke Stealth", ...linked });
		await viewScene([{ actor: sneak, x: 5, y: 5 }]);
		fillNext({ check: "stealth|cha" });
		await warnedBy(() => rollSkillCheck(sneak, "blend", { check: "stealth", attribute: "cha" }), "the key attribute warning");
	}, SLOW);

	it("a Pointman's Generous die boosts a teammate's damage once (p41)", async () => {
		const pointman = await makeActor("agent", { name: "Smoke Generous", ...linked });
		const [cls] = await giveItems(pointman, "classes", "Pointman");
		await pointman.update({ "system.advancement": [{ class: cls.id, vitality: 0, attribute: "" }], "system.actionDice.value": 4 });
		await waitFor(() => pointman.system.featEffects?.boostOthers, { message: "Generous" });
		const shooter = await makeActor("agent", { name: "Smoke Shooter", ...linked });
		const before = game.user.character;
		await game.user.update({ character: pointman.id });
		try {
			const card = await postDamageCard(shooter, { attacker: shooter.uuid, attackerName: shooter.name, weapon: "Smoke pistol", formula: "1d6", hits: [{ total: 3, boosted: false }], types: ["lethal"] });
			await rendered(card, (element) => element.querySelector("[data-damage-action=generous]"));
			await clickCard(card, "[data-damage-action=generous]");
			await waitFor(() => card.flags[SYSTEM_ID].damage.hits[0].boosted, { message: "the boosted hit" });
			expect(card.flags[SYSTEM_ID].damage.hits[0].generous).toBe(pointman.uuid);
			expect(cardElement(card).querySelector("[data-damage-action=generous]"), "no second Generous").toBeFalsy();
		} finally {
			await game.user.update({ character: before?.id ?? null });
		}
	}, SLOW);
});
