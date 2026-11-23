import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/files.js";
import { parseNumber } from "../../../module/rules/gear-codes.js";
import { upgradeEffects } from "../../../module/rules/gear-rules.js";
import {
	ENHANCE_DC, MAX_CLUES, MEDIA_SAFE_CAP, UNMASK_CLUES, examineResult, examineSetup, gradeRow, hasSound, lookingThrough, makeRecording,
	mayCountMedia, recordingCap, recordingDevice, recordingView, tapHearingDc
} from "../../../module/rules/surveillance.js";
import { boostedCap } from "../../../module/rules/check-card.js";

const GEAR = readPack("gear");
const GADGETS = readPack("gadgets");

/** A pack item's own "item" effects. */
const ownEffects = (pack, file) => upgradeEffects([], { own: pack.get(`${file}.json`).system.rules });

/** A pack item's notes left. */
const notesOf = (pack, file) => pack.get(`${file}.json`).system.rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);

/** The nine recording devices, with the grade, media and Cap column Table 4.15 prints (p236–237). */
const DEVICES = [
	["camera-still-consumer-grade-cal1", "consumer", "still", null],
	["camera-video-consumer-grade-cal1", "consumer", "video", null],
	["tape-recorder-consumer-grade-cal1", "consumer", "audio", null],
	["camera-still-commercial-grade-cal3", "commercial", "still", 5],
	["camera-video-commercial-grade-cal3", "commercial", "video", 5],
	["tape-recorder-commercial-grade-cal3", "commercial", "audio", 5],
	["camera-still-professional-grade-cal5", "professional", "still", 10],
	["camera-video-professional-grade-cal5", "professional", "video", 10],
	["tape-recorder-professional-grade-cal5", "professional", "audio", 10]
];

describe("recordings, taps and listening gear (M82)", () => {
	it("each recording device records at its grade and media, with its own Cap column (p236–237, p288)", () => {
		for (const [file, grade, media, cap] of DEVICES) {
			expect(recordingDevice(ownEffects(GEAR, file)), file).toEqual({ grade, media });
			expect(parseNumber(GEAR.get(`${file}.json`).system.cap), file).toBe(cap);
			expect(notesOf(GEAR, file), file).toEqual([]);
			// The cap is the Record button's to add, so no box asks for it twice.
			expect(GEAR.get(`${file}.json`).system.rules.some((rule) => rule.kind === "modifier"), file).toBe(false);
		}
		expect(recordingDevice({})).toBeNull();
		expect(recordingDevice({ records: { grade: "amateur", media: "still" } })).toBeNull();
		expect(hasSound("still")).toBe(false);
		expect(hasSound("video")).toBe(true);
		expect(hasSound("audio")).toBe(true);
	});

	it("an Examine Media check on a recording is capped at the lower of its cap and the Perception result (p288)", () => {
		expect(recordingCap(25, 18)).toBe(18);
		expect(recordingCap(15, 18)).toBe(15);
		expect(recordingCap(null, 18)).toBe(18);
	});

	it("a recording keeps a masked voice only when it has sound (p280)", () => {
		const masked = { name: "Smoke", uuid: "Actor.x" };
		expect(makeRecording({ id: "a", result: 21, grade: "consumer", media: "video", by: "Ann", made: 60, masked })).toEqual({
			id: "a", result: 21, grade: "consumer", media: "video", by: "Ann", made: 60, masked, clues: 0, enhance: null, spent: false, unmasked: false
		});
		expect(makeRecording({ id: "b", result: 21, grade: "consumer", media: "still", masked }).masked).toBeNull();
	});

	it("Table 2.17's grade sets the DC and error range, and a failed try needs enhancing at its DC + 10 (p113)", () => {
		expect(gradeRow("professional")).toEqual({ dc: 15, error: 0 });
		expect(gradeRow("commercial")).toEqual({ dc: 20, error: 0 });
		expect(gradeRow("consumer")).toEqual({ dc: 30, error: 1 });
		const recording = makeRecording({ id: "a", result: 22, grade: "commercial", media: "video" });
		expect(examineSetup(recording)).toEqual({ dc: 20, error: 0, enhancement: false });
		expect(ENHANCE_DC).toBe(10);
		expect(examineSetup({ ...recording, enhance: 25 })).toEqual({ dc: 35, error: 0, enhancement: true });
		expect(examineSetup({ ...recording, spent: true })).toBeNull();
		expect(examineSetup(null)).toBeNull();
	});

	it("a success gleans 1 clue, a critical 1 more a die to 5, and a failure calls for an enhancement first (p113–114)", () => {
		const recording = makeRecording({ id: "a", result: 22, grade: "commercial", media: "video" });
		const one = examineResult(recording, { tier: "success", dc: 20 });
		expect(one.gained).toBe(1);
		expect(one.outcome).toBe("clues");
		expect(one.recording.clues).toBe(1);
		expect(examineResult(recording, { tier: "threat", dc: 20 }).gained).toBe(1);
		expect(examineResult(recording, { tier: "criticalSuccess", dc: 20, threatDice: 2 }).gained).toBe(3);
		expect(MAX_CLUES).toBe(5);
		expect(examineResult(recording, { tier: "criticalSuccess", dc: 20, threatDice: 9 }).gained).toBe(5);
		const failed = examineResult(recording, { tier: "failure", dc: 25 });
		expect(failed.outcome).toBe("none");
		expect(failed.recording.enhance).toBe(25);
		expect(failed.recording.clues).toBe(0);
		expect(examineResult(recording, { tier: "error", dc: 20 }).outcome).toBe("inaccurate");
		expect(examineResult(recording, { tier: "criticalFailure", dc: 20 }).outcome).toBe("inaccurate");
		const enhanced = examineResult(failed.recording, { tier: "success", dc: 35 });
		expect(enhanced.outcome).toBe("enhanced");
		expect(enhanced.gained).toBe(0);
		expect(enhanced.recording.enhance).toBeNull();
		const spent = examineResult(failed.recording, { tier: "failure", dc: 35 });
		expect(spent.outcome).toBe("spent");
		expect(spent.recording.spent).toBe(true);
		expect(examineSetup(spent.recording)).toBeNull();
	});

	it("a voice modulator's voice is unmasked by 3 clues (p280)", () => {
		expect(UNMASK_CLUES).toBe(3);
		expect(ownEffects(GEAR, "voice-modulator-cal1").voiceMask).toBe(true);
		expect(notesOf(GEAR, "voice-modulator-cal1")).toEqual([]);
		const recording = makeRecording({ id: "a", result: 30, grade: "professional", media: "audio", masked: { name: "Smoke", uuid: "Actor.x" } });
		const two = examineResult(recording, { tier: "criticalSuccess", dc: 15, threatDice: 1 });
		expect(two.unmasked).toBe(false);
		const three = examineResult(two.recording, { tier: "success", dc: 15 });
		expect(three.unmasked).toBe(true);
		expect(three.recording.unmasked).toBe(true);
		expect(examineResult(three.recording, { tier: "success", dc: 15 }).unmasked).toBe(false);
		expect(examineResult(makeRecording({ id: "b", result: 30, grade: "professional", media: "audio" }), { tier: "criticalSuccess", dc: 15, threatDice: 4 }).unmasked)
			.toBe(false);
	});

	it("a tap clicks at DC 20 or 30, 5 lower with a detector, and the cellular interceptor's can't be heard (p279–280)", () => {
		expect(ownEffects(GEAR, "tap-physical-cal2").tapLine).toEqual({ dc: 20 });
		expect(ownEffects(GEAR, "tap-wireless-cal4").tapLine).toEqual({ dc: 30 });
		expect(ownEffects(GEAR, "cellular-interceptor-cal4").tapLine).toEqual({ dc: null, setUpMinutes: 10 });
		for (const file of ["tap-physical-cal2", "tap-wireless-cal4", "tap-detector-physical-cal2", "tap-detector-wireless-cal4"]) {
			expect(notesOf(GEAR, file), file).toEqual([]);
		}
		expect(ownEffects(GEAR, "tap-detector-physical-cal2").tapDetector).toBe(5);
		expect(ownEffects(GEAR, "tap-detector-wireless-cal4").tapDetector).toBe(5);
		expect(tapHearingDc(20)).toBe(20);
		expect(tapHearingDc(30, 5)).toBe(25);
		expect(tapHearingDc(null, 5)).toBeNull();
	});

	it("the Media-safe user model takes 10 off a recording check's cap (Table 4.10, p231, p282)", () => {
		expect(MEDIA_SAFE_CAP).toBe(-10);
		expect(ownEffects(GADGETS, "media-safe-gadget-user-cal4").mediaSafe).toEqual({ user: true });
		expect(notesOf(GADGETS, "media-safe-gadget-user-cal4")).toEqual([]);
		// The gadget model hides only the gadget, which a recording of its carrier still shows: the GC's.
		expect(ownEffects(GADGETS, "media-safe-gadget-cal2").mediaSafe).toBeUndefined();
	});

	it("looking through a fiberscope makes the visual range increment 5 ft. (p236, p288)", () => {
		const rules = GEAR.get("fiberscope-cal1.json").system.rules;
		expect(rules.map((rule) => rule.box)).toEqual(["scope", "scope"]);
		expect(rules.find((rule) => rule.key === "visualIncrement").value).toBe(5);
		expect(notesOf(GEAR, "fiberscope-cal1")).toEqual([]);
		expect(lookingThrough({ visual: 120, hearing: 60 }, 5)).toEqual({ visual: 5, hearing: 60 });
		expect(lookingThrough({ visual: null, hearing: 60 }, 5)).toEqual({ visual: null, hearing: 60 });
		expect(lookingThrough({ visual: 120, hearing: 60 }, null)).toEqual({ visual: 120, hearing: 60 });
	});

	it("Well-Rounded's boosts don't lift an Examine Media check's cap past the recording's result (p203, p288)", () => {
		const state = { cap: 22, boostCap: 10, boosts: [4], capMax: 22 };
		expect(boostedCap(state)).toBe(22);
		expect(boostedCap({ ...state, cap: 15, capMax: 22 })).toBe(22);
		expect(boostedCap({ ...state, cap: 15, capMax: undefined })).toBe(25);
	});

	it("Examine Media is secret: a player's sheet leaves out the clues and an enhancement owed (p113)", () => {
		const failed = { ...makeRecording({ id: "r", result: 24, grade: "commercial", media: "video" }), clues: 1, enhance: 20 };
		expect(recordingView(failed, { gc: true })).toEqual({ clues: 1, enhanceDc: 30, spent: false });
		expect(recordingView(failed, { gc: false })).toEqual({ clues: null, enhanceDc: null, spent: false });
		expect(recordingView({ ...failed, spent: true }, { gc: true })).toEqual({ clues: 1, enhanceDc: null, spent: true });
	});

	it("only someone who sees the card counts it, a player once no error can be activated (p64, p113)", () => {
		expect(mayCountMedia({ isGM: true, seesCard: true, canActivateError: true })).toBe(true);
		expect(mayCountMedia({ isGM: false, seesCard: false, canActivateError: false }), "a blind card's ???").toBe(false);
		expect(mayCountMedia({ isGM: false, seesCard: true, canActivateError: true })).toBe(false);
		expect(mayCountMedia({ isGM: false, seesCard: true, canActivateError: false })).toBe(true);
	});

	it("the encrypted radio's Decipher DC is the electronics rules' already (p279)", () => {
		expect(notesOf(GEAR, "radio-tactical-or-headset-encrypted-cal3")).toEqual([]);
		expect(GEAR.get("radio-tactical-or-headset-encrypted-cal3.json").system.powerRating).toBe("5");
	});
});
