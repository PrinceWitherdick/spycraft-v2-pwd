/**
 * M82: recordings, taps and listening gear. A recording device's Record button and the recording its card keeps
 * (p288), with Media-safe's −10 and a voice modulator's masked voice (p280, p282); Examine Media checks on it, capped at
 * its result, the enhancement a failure calls for and the clues that unmask a voice (p113–114); the GC's tap button,
 * a tap detector's −5 and the cellular interceptor that can't be heard (p279–280); and the fiberscope's 5-ft. visual
 * increment (p288). The gear comes from the compendium.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { senseModifier } from "../../module/actions/map-reading.js";
import { recordingsOf } from "../../module/actions/surveillance.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardModifiers, cardOutcome, resultTier } from "../../module/rules/check-card.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import { everyDie, fillNext, loc, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

const linked = { prototypeToken: { actorLink: true } };

/** Switch a timed item on from its sheet's battery button. */
async function switchOn(item) {
	await runGearPlay(item, "power");
	await waitFor(() => item.system.power?.on, { message: `${item.name} switched on` });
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

/** Click a card's button, found on its rendered card. */
async function press(message, action) {
	const button = await waitFor(() => document.querySelector(`#chat [data-message-id="${message.id}"] [data-card-extra=${action}]`),
		{ message: `the ${action} button` });
	button.click();
}

/** Roll an Examine Media check on a device's only open recording, with the dialog's values. */
async function examine(camera, die, values = {}) {
	fillNext(values);
	return withDice(everyDie(die), () => runGearPlay(camera, "examineRecording"));
}

/** Count what an examining card gleaned, and wait for the device's recording to change. */
async function count(card, camera, id) {
	const before = JSON.stringify(recordingsOf(camera).find((entry) => entry.id === id));
	await press(card, "countMedia");
	return waitFor(() => {
		const now = recordingsOf(camera).find((entry) => entry.id === id);
		return JSON.stringify(now) !== before ? now : null;
	}, { message: "the recording counted" });
}

describe("m82 recordings, taps and listening gear", () => {
	it("a recording keeps its Perception result, Media-safe's −10 and a masked voice (p280, p282, p288)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const subject = await makeActor("npc", { system: { category: "special" } });
		const [camera] = await giveItems(agent, "gear", "Camera, video (commercial-grade)");
		const [modulator] = await giveItems(subject, "gear", "Voice modulator");
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: subject, x: 4, y: 2 }]);
		await tokensDrawn(agent, subject);
		const refused = await warningsDuring(() => runGearPlay(camera, "record"));
		expect(refused.some((line) => line.includes(camera.name)), "switched off, it doesn't record").toBe(true);
		await switchOn(camera);
		await switchOn(modulator);
		stage("a plain Perception check, for its cap");
		tokenOf(subject).setTarget(true, { releaseOthers: true });
		fillNext({});
		const plain = await withDice(everyDie(10), () => rollSkillCheck(agent, "search", { check: "perception" }));
		const plainCap = cardState(plain).cap;

		stage("recording the subject");
		fillNext({});
		const recorded = await withDice(everyDie(18), () => runGearPlay(camera, "record"));
		const state = cardState(recorded);
		expect(state.recordingMade?.masked?.name).toBe(subject.name);
		expect(state.cap, "the camera's +5").toBe(plainCap + 5);
		await press(recorded, "keepRecording");
		const [kept] = await waitFor(() => recordingsOf(camera).length ? recordingsOf(camera) : null, { message: "the recording kept" });
		expect(kept.result).toBe(cardOutcome(state).result);
		expect(kept.grade).toBe("commercial");
		expect(kept.media).toBe("video");
		expect(kept.masked?.name).toBe(subject.name);

		stage("Media-safe");
		await giveItems(subject, "gadgets", "Media-safe (gadget user)");
		fillNext({});
		const hidden = await withDice(everyDie(18), () => runGearPlay(camera, "record"));
		expect(cardState(hidden).recordingMade?.mediaSafe).toBe(subject.name);
		expect(cardState(hidden).cap, "+5 and −10").toBe(plainCap - 5);
		releaseTargets();
	});

	it("Examine Media on a recording: its grade's DC, capped at its result, enhanced after a failure, and 3 clues unmask a voice (p113–114, p280)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const subject = await makeActor("npc", { system: { category: "special" } });
		const [camera] = await giveItems(agent, "gear", "Camera, video (commercial-grade)");
		const [modulator] = await giveItems(subject, "gear", "Voice modulator");
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: subject, x: 4, y: 2 }]);
		await tokensDrawn(agent, subject);
		await switchOn(camera);
		await switchOn(modulator);
		tokenOf(subject).setTarget(true, { releaseOthers: true });
		fillNext({});
		const recorded = await withDice(everyDie(18), () => runGearPlay(camera, "record"));
		await press(recorded, "keepRecording");
		const [recording] = await waitFor(() => recordingsOf(camera).length ? recordingsOf(camera) : null, { message: "the recording kept" });
		releaseTargets();

		stage("a failed examination at the commercial grade's DC 20");
		const failed = await examine(camera, 1);
		const failedState = cardState(failed);
		expect(failedState.dc).toBe(20);
		expect(failedState.mediaExamined?.id).toBe(recording.id);
		expect(failedState.cap <= recording.result, `capped at ${recording.result} (${failedState.cap})`).toBe(true);
		expect(resultTier(cardOutcome(failedState)) === "success").toBe(false);
		const needsEnhancing = await count(failed, camera, recording.id);
		expect(needsEnhancing.enhance).toBe(20);
		expect(needsEnhancing.clues).toBe(0);

		stage("the enhancement, at DC 30 whatever's typed");
		const enhancing = await examine(camera, 20, { dc: "5" });
		expect(cardState(enhancing).dc).toBe(30);
		expect(cardState(enhancing).mediaExamined?.enhancement).toBe(true);
		const enhancedTier = resultTier(cardOutcome(cardState(enhancing)));
		const afterEnhancing = await count(enhancing, camera, recording.id);
		if (["success", "threat", "criticalSuccess"].includes(enhancedTier)) {
			expect(afterEnhancing.enhance).toBeNull();
			expect(afterEnhancing.clues, "an enhancement gleans no clue").toBe(0);
		} else {
			expect(afterEnhancing.spent, `the enhancement came out ${enhancedTier}`).toBe(true);
		}

		stage("a second recording, examined three times");
		tokenOf(subject).setTarget(true, { releaseOthers: true });
		fillNext({});
		const again = await withDice(everyDie(18), () => runGearPlay(camera, "record"));
		await press(again, "keepRecording");
		const second = await waitFor(() => recordingsOf(camera)[1], { message: "the second recording" });
		releaseTargets();
		// With the first one spent there's only the second to examine; otherwise the dialog asks which.
		const pickSecond = () => {
			if (!recordingsOf(camera)[0].spent) answerDialog((_dialog, element) => { element.querySelector("[name=choice]").value = second.id; });
		};
		let latest = second;
		for (let index = 0; index < 3; index++) {
			pickSecond();
			const card = await examine(camera, 15, { dc: "5" });
			expect(cardState(card).mediaExamined?.id).toBe(second.id);
			const before = messagesSince(0).length;
			latest = await count(card, camera, second.id);
			expect(latest.clues).toBe(index + 1);
			if (index === 2) {
				await waitFor(() => messagesSince(before).some((message) => message.content.includes(loc("spycraft.surveillance.unmasked", { name: subject.name }))),
					{ message: "the voice unmasked" });
			}
		}
		expect(latest.unmasked).toBe(true);
	});

	it("the GC's tap button rolls each caller's Notice/Awareness at the tap's DC, 5 lower with a detector (p279–280)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const caller = await makeActor("npc", { system: { category: "special" } });
		const careful = await makeActor("agent", linked);
		const [tap, interceptor] = await giveItems(agent, "gear", ["Tap, physical", "Cellular interceptor"]);
		const [detector] = await giveItems(careful, "gear", "Tap detector, physical");
		await switchOn(detector);
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: caller, x: 4, y: 2 }, { actor: careful, x: 6, y: 2 }]);
		await tokensDrawn(agent, caller, careful);
		// It takes its 10 minutes to set up first (p279; M145).
		expect(gearPlayContext(interceptor).lines.includes(loc("spycraft.surveillance.setUpLine", { minutes: 10 })), "not set up yet").toBe(true);
		await runGearPlay(interceptor, "setUpTap");
		await waitFor(() => !gearPlayContext(interceptor).buttons.some((entry) => entry.play === "setUpTap"), { message: "set up" });
		expect(gearPlayContext(interceptor).lines.includes(loc("spycraft.surveillance.tapSilent")), "can't be heard").toBe(true);
		expect(gearPlayContext(interceptor).buttons.some((entry) => entry.play === "tapCall")).toBe(false);
		expect(gearPlayContext(tap).buttons.some((entry) => entry.play === "tapCall")).toBe(true);
		const before = game.messages.size;
		answerDialog((_dialog, element) => {
			for (const actor of [caller, careful]) {
				const box = element.querySelector(`[name="${tokenOf(actor).id}"]`);
				box.checked = true;
			}
		});
		await withDice(everyDie(10), () => runGearPlay(tap, "tapCall"));
		const cards = await waitFor(() => {
			const found = messagesSince(before).filter((message) => cardState(message)?.tapCall);
			return found.length === 2 ? found : null;
		}, { message: "the two callers' checks" });
		const dcOf = (actor) => cardState(cards.find((message) => cardState(message).tapCall.caller === actor.name)).dc;
		expect(dcOf(caller)).toBe(20);
		expect(dcOf(careful), "the detector's −5").toBe(15);
	});

	it("looking through a fiberscope makes the visual range increment 5 ft., beside its −5 cap (p288)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const far = await makeActor("npc", { system: { category: "special" } });
		const [scope] = await giveItems(agent, "gear", "Fiberscope");
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: far, x: 8, y: 2 }]);
		await tokensDrawn(agent, far);
		const aimed = tokenOf(far).actor;
		const without = senseModifier(agent, { tags: ["HER", "VIS"], aimedAt: aimed, skill: "notice" }).modifier;
		// Looking through it, the check is made by sight alone, so hearing doesn't stand in.
		const through = senseModifier(agent, { tags: ["HER", "VIS"], aimedAt: aimed, skill: "notice", visualIncrement: 5 }).modifier;
		expect(through < without, `a 5-ft. increment (${through} against ${without})`).toBe(true);
		tokenOf(far).setTarget(true, { releaseOthers: true });
		fillNext({});
		const plain = await withDice(everyDie(10), () => rollSkillCheck(agent, "notice", { check: "awareness" }));
		answerDialog((_dialog, element) => {
			const box = [...element.querySelectorAll("input[name^='featRules.']")]
				.find((input) => input.closest("label, .form-group")?.textContent.includes(scope.name.toLowerCase()) || input.closest("label, .form-group")?.textContent.toLowerCase().includes("fiberscope"));
			expect(box, "the fiberscope's box").toBeTruthy();
			box.checked = true;
		});
		const looked = await withDice(everyDie(10), () => rollSkillCheck(agent, "notice", { check: "awareness" }));
		expect(cardState(looked).cap).toBe(cardState(plain).cap - 5);
		expect(cardModifiers(cardState(looked)).bonus - cardModifiers(cardState(plain)).bonus).toBe(through - without);
		releaseTargets();
	});
});
