/**
 * M101: sizing people up. Mark (p205) and Gunslinger's Eye (p184) whisper what they read of the character targeted,
 * Gunslinger's Eye once a mission per character, with 1 action die hiding a detail. Digital Fingerprints (p39) rolls a
 * Knowledge check at DC 10 + the target's Computers bonus, and Current Dossier (p49) lists a special character's
 * mission gear.
 */
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { bestSkillBonus, shooterNumbers, skillBonusOf } from "../../module/actions/sizing-up.js";
import { cardState } from "../../module/chat/check-card.js";
import { signed } from "../../module/i18n.js";
import { describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { fillNext, giveFeats, linked, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

/** An action rule of the actor's, once its rules are worked out. */
const actionOf = (actor, key) => waitFor(() => actor.system.rules.find((rule) => rule.kind === "action" && rule.key === key), { message: `the ${key} action` });

/** Put both on a scene and target the second. */
async function aimAt(actor, target) {
	releaseTargets();
	await viewScene([{ actor, x: 2, y: 2 }, { actor: target, x: 4, y: 2 }]);
	await tokensDrawn(actor, target);
	tokenOf(target).setTarget(true, { releaseOthers: true });
	await waitFor(() => game.user.targets.first()?.actor === target, { message: "the target" });
}

/** An item holding one rule, as a feat or class ability would give it. */
const ruleItem = (actor, name, rule) => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules: [rule] } }]);

describe("m101 sizing people up", () => {
	it("Mark whispers a character's total bonus with 3 named skills (p205)", async () => {
		const [marker, mark] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		await giveFeats(marker, ["Mark"]);
		const action = await actionOf(marker, "markRead");
		await aimAt(marker, mark);
		const count = game.messages.size;
		fillNext({ skill0: "bluff", skill1: "notice", skill2: "computers" });
		expect(await useFeatAction(marker, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => message.content.includes(game.i18n.localize("spycraft.skills.notice")), "Mark's card");
		const bluff = skillBonusOf(mark, "bluff")[0].bonus;
		expect(card.content).toContain(`${game.i18n.localize("spycraft.skills.bluff")} ${signed(bluff)}`);
		expect(card.whisper).toContain(game.user.id);
	});

	it("Gunslinger's Eye hides a detail for 1 action die, and won't size up the same character twice a mission (p184)", async () => {
		const [shooter, mark] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		await giveFeats(shooter, ["Gunslinger's Eye"]);
		await mark.update({ "system.actionDice.value": 3 });
		const action = await actionOf(shooter, "gunslingersEye");
		await aimAt(shooter, mark);
		const count = game.messages.size;
		// The target's side: keep the Initiative bonus hidden.
		fillNext({ initiative: true });
		expect(await useFeatAction(shooter, action.ref)).toBe(true);
		const hidden = game.i18n.localize("spycraft.sizingUp.shooter.hidden");
		const card = await newMessage(count, (message) => message.content.includes(hidden), "the size-up card");
		expect(card.content).toContain(signed(shooterNumbers(mark).ranged));
		await waitFor(() => mark.system.actionDice.value === 2, { message: "1 die spent hiding" });
		// Not twice this mission: nothing is spent.
		const after = game.messages.size;
		expect(await useFeatAction(shooter, action.ref)).toBe(false);
		expect(messagesSince(after).length).toBe(0);
	});

	it("Digital Fingerprints rolls a Knowledge check at DC 10 + the target's Computers bonus, and tells it on a success (p39)", async () => {
		const [hacker, coder] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		await coder.update({ "system.skills.computers.ranks": 4 });
		await ruleItem(hacker, "Digital Fingerprints", {
			id: "digitalFingerprints", kind: "action", key: "digitalFingerprints", sizeUp: "fingerprints", time: "free",
			label: "Read fingerprints", text: "Read fingerprints"
		});
		const action = await actionOf(hacker, "digitalFingerprints");
		await aimAt(hacker, coder);
		const bonus = bestSkillBonus(coder, "computers");
		const count = game.messages.size;
		const card = await withDice([[20, 20]], async () => {
			fillNext({});
			expect(await useFeatAction(hacker, action.ref)).toBe(true);
			return newMessage(count, (message) => cardState(message)?.knowledge, "the Knowledge check");
		});
		expect(cardState(card).dc).toBe(10 + bonus);
		await waitFor(() => game.messages.get(card.id).content.includes(signed(bonus)) && game.messages.get(card.id).content.includes("Digital Fingerprints"),
			{ message: "the card's line" });
	});

	it("Current Dossier lists a special character's mission gear, not a standard NPC's (p49)", async () => {
		const [snoop, subject] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		const grunt = await makeActor("npc", { ...linked, system: { category: "standard" } });
		await subject.createEmbeddedDocuments("Item", [
			{ name: "Smoke pistol", type: "weapon", system: { pick: { source: "mission" } } },
			{ name: "Pocket watch", type: "gear", system: { pick: { source: "possession" } } }
		]);
		await ruleItem(snoop, "Current Dossier", {
			id: "currentDossier", kind: "action", key: "currentDossier", sizeUp: "gear", time: "free", label: "Their gear", text: "Their gear"
		});
		const action = await actionOf(snoop, "currentDossier");
		await aimAt(snoop, subject);
		const count = game.messages.size;
		expect(await useFeatAction(snoop, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => message.content.includes("Smoke pistol"), "the dossier card");
		expect(card.content).not.toContain("Pocket watch");
		await aimAt(snoop, grunt);
		expect(await useFeatAction(snoop, action.ref)).toBe(false);
	});

	it("with no one targeted, Mark and Current Dossier name the character and whisper what the GC tells (p49, p205)", async () => {
		const marker = await makeActor("agent", { ...linked, name: "Smoke Marker" });
		await giveFeats(marker, ["Mark"]);
		await ruleItem(marker, "Current Dossier", {
			id: "currentDossier", kind: "action", key: "currentDossier", sizeUp: "gear", time: "free", label: "Their gear", text: "Their gear"
		});
		const [mark, dossier] = await Promise.all([actionOf(marker, "markRead"), actionOf(marker, "currentDossier")]);
		releaseTargets();
		// A skill named twice is refused before anything is spent.
		const uses = usesOf(marker, mark);
		fillNext({ whom: "", skill0: "bluff", skill1: "bluff", skill2: "notice" });
		expect(await useFeatAction(marker, mark.ref)).toBe(false);
		expect(usesOf(marker, mark)).toBe(uses);
		const count = game.messages.size;
		fillNext({ whom: "the croupier", skill0: "bluff", skill1: "notice", skill2: "computers" });
		expect(await useFeatAction(marker, mark.ref)).toBe(true);
		const skills = ["bluff", "notice", "computers"].map((key) => game.i18n.localize(`spycraft.skills.${key}`)).join(", ");
		const card = await newMessage(count, (message) => message.content.includes("the croupier"), "Mark's note");
		expect(card.content).toContain(skills);
		expect(card.whisper).toContain(game.user.id);
		const before = game.messages.size;
		fillNext({ whom: "" });
		expect(await useFeatAction(marker, dossier.ref)).toBe(true);
		await newMessage(before, (message) => message.content.includes(game.i18n.format("spycraft.sizingUp.untargeted.gear", {
			name: marker.name, target: game.i18n.localize("spycraft.untargeted.someone"), action: "Current Dossier"
		})), "the dossier note");
	});
});

/** How many of an action's uses are left. */
const usesOf = (actor, rule) => usesLeftFor(actor)(rule);
