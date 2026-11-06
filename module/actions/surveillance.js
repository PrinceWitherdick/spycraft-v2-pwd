import { privateCard, registerCardControls, registerCardNotes } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome, resultTier } from "../rules/check-card.js";
import { parseNumber } from "../rules/gear-codes.js";
import { upgradeEffects } from "../rules/gear-rules.js";
import {
	MEDIA_SAFE_CAP, UNMASK_CLUES, ENHANCE_DC, examineResult, examineSetup, hasSound, makeRecording, mayCountMedia, recordingDevice,
	recordingView, tapHearingDc
} from "../rules/surveillance.js";
import { button, registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { batteryOf } from "./battery.js";
import { chooseMany, chooseOption, registerCheckSituation, rollQuickCheck, rollSkillCheck } from "./check.js";
import { postResult } from "./check-results.js";

/**
 * M82: recordings, taps and listening gear, the Foundry side (module/rules/surveillance.js).
 * - A recording device's sheet makes its Search/Perception check (p288), with the device's Cap column. A check aimed
 *   at someone with a working Media-safe Mechanism of the user model takes −10 to its cap (p282), and one with sound
 *   aimed at someone using a voice modulator keeps that voice masked (p280). The card's button keeps the recording on
 *   the device.
 * - The device's sheet examines a recording: an Analysis/Examine Media check at its grade's DC and error range, capped
 *   at the recording's result, or the enhancement a failure calls for first (p113–114). The card's button counts the
 *   clues, and unmasks a masked voice at 3.
 * - A tap's sheet has the GC's button for each minute of a call: each caller picked rolls Notice/Awareness to hear it
 *   click, 5 easier with a tap detector (p280). The cellular interceptor's tap can't be heard (p279).
 * The fiberscope's visual increment is read by module/actions/map-reading.js senseModifier.
 *
 * Flags: a device's `recordings` (Recording[]); a recording card's `recordingKept` and an examining card's
 * `mediaCounted`.
 */

const RECORDINGS_FLAG = "recordings";
const KEPT_FLAG = "recordingKept";
const COUNTED_FLAG = "mediaCounted";
const RECORD_CHECK = "search.perception";
const EXAMINE_CHECK = "analysis.examineMedia";

/**
 * An item's own "item" effects.
 * @param {Item|null} item
 * @returns {object}
 */
const ownEffects = (item) => (item?.system?.rules?.length ? upgradeEffects([], { own: item.system.rules }) : {});

/**
 * Whether an item works now: intact, carried, not idle, and switched on if its battery is timed (p225).
 * @param {Item} item
 * @returns {boolean}
 */
function working(item) {
	const system = item?.system;
	if (!system || (system.condition && system.condition !== "intact") || system.carried === false || system.idle) return false;
	return batteryOf(item)?.kind === "time" ? Boolean(system.power?.on) : true;
}

/**
 * A recording device's grade and media, or null for any other item.
 * @param {Item|null} item
 * @returns {{grade: string, media: string}|null}
 */
export const deviceOf = (item) => (item?.type === "gear" ? recordingDevice(ownEffects(item)) : null);

/**
 * The recordings a device keeps.
 * @param {Item|null} item
 * @returns {import("../rules/surveillance.js").Recording[]}
 */
export const recordingsOf = (item) => item?.getFlag(SYSTEM_ID, RECORDINGS_FLAG) ?? [];

/**
 * Whether a character speaks through a working voice modulator (p280).
 * @param {Actor} actor
 * @returns {boolean}
 */
const masksVoice = (actor) => (actor?.items ?? []).some((item) => item.type === "gear" && ownEffects(item).voiceMask && working(item));

/**
 * Whether a character carries a working Media-safe Mechanism that hides its user (p282).
 * @param {Actor} actor
 * @returns {boolean}
 */
const mediaSafe = (actor) => (actor?.items ?? []).some((item) => item.type === "mechanism" && ownEffects(item).mediaSafe?.user
	&& (!item.system.condition || item.system.condition === "intact") && !item.system.idle && item.system.carried !== false);

/**
 * A tap's DC to hear it click, or null for one that can't be heard; undefined for an item that isn't a tap.
 * @param {Item} item
 * @returns {number|null|undefined}
 */
const tapDcOf = (item) => {
	const tap = item?.type === "gear" ? ownEffects(item).tapLine : null;
	if (!tap) return undefined;
	return Number.isFinite(tap.dc) ? tap.dc : null;
};

/**
 * What a working tap detector on a caller's phone takes off the DC (p280).
 * @param {Actor} actor
 * @returns {number}
 */
const detectorCut = (actor) => Math.max(0, ...(actor?.items ?? []).filter((item) => item.type === "gear" && working(item))
	.map((item) => Number(ownEffects(item).tapDetector) || 0));

/**
 * A recording's line for the sheet.
 * @param {import("../rules/surveillance.js").Recording} recording
 * @param {number} index
 * @returns {string}
 */
function recordingLine(recording, index) {
	// Examine Media is secret (p113): a player's sheet leaves out the clues counted and an enhancement owed.
	const view = recordingView(recording, { gc: game.user.isGM });
	const parts = [t(view.clues === null ? "spycraft.surveillance.recordingLinePlayer" : "spycraft.surveillance.recordingLine", {
		number: index + 1, media: t(`spycraft.surveillance.media.${recording.media}`), by: recording.by, result: recording.result, clues: view.clues
	})];
	if (recording.masked) {
		parts.push(t(recording.unmasked ? "spycraft.surveillance.voiceUnmaskedLine" : "spycraft.surveillance.voiceMaskedLine",
			{ name: recording.masked.name, clues: UNMASK_CLUES }));
	}
	if (view.spent) parts.push(t("spycraft.surveillance.spentLine"));
	else if (view.enhanceDc !== null) parts.push(t("spycraft.surveillance.enhanceLine", { dc: view.enhanceDc }));
	return parts.join(" ");
}

/**
 * The "In play" part of a recording device's or a tap's sheet.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 * @returns {{lines: string[], buttons: object[]}|null}
 */
function surveillancePlay(item, { editable }) {
	const device = deviceOf(item);
	if (device) {
		const recordings = recordingsOf(item);
		const lines = recordings.length ? recordings.map(recordingLine) : [t("spycraft.surveillance.noRecordings")];
		const buttons = [];
		if (editable) buttons.push(button("record", "spycraft.surveillance.record", "fa-solid fa-circle-dot"));
		if (editable && recordings.some((recording) => !recording.spent)) {
			buttons.push(button("examineRecording", "spycraft.surveillance.examine", "fa-solid fa-film"));
		}
		return { lines, buttons };
	}
	const dc = tapDcOf(item);
	if (dc === undefined) return null;
	if (dc === null) return { lines: [t("spycraft.surveillance.tapSilent")], buttons: [] };
	return {
		lines: [t("spycraft.surveillance.tapLine", { dc, cut: 5 })],
		buttons: game.user.isGM ? [button("tapCall", "spycraft.surveillance.tapCall", "fa-solid fa-phone")] : []
	};
}

/**
 * Record with a device (p288): a Search/Perception check whose result the recording keeps.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
async function record(item) {
	const device = deviceOf(item);
	if (!device || !item.parent) return null;
	if (!working(item)) return warn("spycraft.surveillance.notWorking", { item: item.name });
	return rollSkillCheck(item.parent, "search", {
		check: "perception",
		cardExtra: { recording: { item: item.uuid, name: item.name, grade: device.grade, media: device.media } }
	});
}

/**
 * A Search/Perception check made with a recording device (p288): the device's Cap column, Media-safe's −10 when it's
 * aimed at the Mechanism's user (p282), and the voice a modulator masks on a recording with sound (p280).
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 * @returns {Promise<import("./check.js").CheckSituation|null>}
 */
async function recordingSituation(actor, { cardExtra, aimedAt }) {
	const recording = cardExtra?.recording;
	if (!recording) return null;
	const item = fromUuidSync(recording.item);
	const other = aimedAt && aimedAt !== actor ? aimedAt : null;
	const safe = Boolean(other && mediaSafe(other));
	const masked = other && hasSound(recording.media) && masksVoice(other) ? { name: other.name, uuid: other.uuid } : null;
	return {
		cap: (parseNumber(item?.system?.cap) ?? 0) + (safe ? MEDIA_SAFE_CAP : 0),
		state: { recordingMade: { ...recording, ...(masked ? { masked } : {}), ...(safe ? { mediaSafe: other.name } : {}) } }
	};
}

/**
 * Keep a recording card's result on its device (p288).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function keepRecording(message, state) {
	const made = state.recordingMade;
	const item = await fromUuid(made.item);
	const result = cardOutcome(state).result;
	if (!item || result == null) return;
	if (!item.isOwner) return warn("spycraft.surveillance.notYours", { item: made.name });
	await message.setFlag(SYSTEM_ID, KEPT_FLAG, true);
	const actor = fromUuidSync(state.actor);
	const recording = makeRecording({
		id: foundry.utils.randomID(), result, grade: made.grade, media: made.media, by: actor?.name ?? "", made: game.time.worldTime,
		masked: made.masked ?? null
	});
	await item.setFlag(SYSTEM_ID, RECORDINGS_FLAG, [...recordingsOf(item), recording]);
	const lines = [t("spycraft.surveillance.kept", { item: item.name, result })];
	if (recording.masked) lines.push(t("spycraft.surveillance.keptMasked", { name: recording.masked.name, clues: UNMASK_CLUES }));
	await postResult(actor ?? item.parent, item.name, lines);
}

/**
 * Examine one of a device's recordings (p113): an Analysis/Examine Media check.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
async function examineRecording(item) {
	const open = recordingsOf(item).map((recording, index) => ({ recording, index })).filter((entry) => !entry.recording.spent);
	if (!open.length || !item.parent) return warn("spycraft.surveillance.nothingToExamine", { item: item.name });
	let chosen = open[0].recording;
	if (open.length > 1) {
		const id = await chooseOption({
			title: item.name, label: t("spycraft.surveillance.whichRecording"),
			options: open.map((entry) => ({ value: entry.recording.id, label: recordingLine(entry.recording, entry.index) }))
		});
		if (!id) return null;
		chosen = open.find((entry) => entry.recording.id === id)?.recording ?? null;
		if (!chosen) return null;
	}
	return rollSkillCheck(item.parent, "analysis", {
		check: "examineMedia", cardExtra: { media: { item: item.uuid, name: item.name, id: chosen.id } }
	});
}

/**
 * Whether a check's Table 2.17 picks name the media's grade (module/actions/dc-tables.js), so its error range is the
 * table's to give.
 * @param {string|undefined} stored The dialog's dcTable field.
 * @returns {boolean}
 */
function gradePicked(stored) {
	try {
		const saved = stored ? JSON.parse(stored) : null;
		return saved?.name === "examineMedia" && (saved.picks ?? []).some((pick) => pick.group === "quality");
	} catch {
		return false;
	}
}

/**
 * An Examine Media check on a recording (p113–114, p288): its grade's DC and error range, the result capped at the
 * recording's Perception result, or the enhancement at the failed check's DC + 10. A spent recording can't be examined.
 * @param {Actor} _actor
 * @param {import("./check.js").SituationContext} context
 * @returns {Promise<import("./check.js").CheckSituation|null|false>}
 */
async function examineSituation(_actor, { cardExtra, form }) {
	const media = cardExtra?.media;
	if (!media) return null;
	const item = fromUuidSync(media.item);
	const recording = recordingsOf(item).find((entry) => entry.id === media.id);
	if (!recording) {
		warn("spycraft.surveillance.recordingGone", { item: media.name });
		return false;
	}
	const setup = examineSetup(recording);
	if (!setup) {
		warn("spycraft.surveillance.spent", { item: media.name });
		return false;
	}
	return {
		...(setup.enhancement ? { adjustDc: () => setup.dc } : { dc: setup.dc }),
		error: gradePicked(form?.dcTable) ? 0 : setup.error,
		capMax: recording.result,
		retryHandled: true,
		state: { mediaExamined: { ...media, enhancement: setup.enhancement, result: recording.result } }
	};
}

/**
 * Count what an Examine Media check on a recording gleaned (p113–114), and unmask a masked voice at 3 clues (p280).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function countMedia(message, state) {
	const examined = state.mediaExamined;
	const item = await fromUuid(examined.item);
	const recordings = recordingsOf(item);
	const recording = recordings.find((entry) => entry.id === examined.id);
	const tier = resultTier(cardOutcome(state));
	if (!item || !recording) return warn("spycraft.surveillance.recordingGone", { item: examined.name });
	if (!tier) return warn("spycraft.surveillance.needsDc");
	await message.setFlag(SYSTEM_ID, COUNTED_FLAG, true);
	const { recording: next, gained, outcome, unmasked } = examineResult(recording, { tier, dc: state.dc, threatDice: state.threatDice ?? 0 });
	await item.setFlag(SYSTEM_ID, RECORDINGS_FLAG, recordings.map((entry) => (entry.id === next.id ? next : entry)));
	const actor = fromUuidSync(state.actor);
	const name = actor?.name ?? "";
	const lines = [t(`spycraft.surveillance.outcome.${outcome}`, { name, gained, clues: next.clues, dc: (next.enhance ?? 0) + ENHANCE_DC })];
	if (unmasked) lines.push(t("spycraft.surveillance.unmasked", { name: recording.masked.name }));
	await postResult(actor ?? item.parent, item.name, lines, [], privateCard(message) ? { mode: "gm" } : {});
}

/**
 * The GC's button for a minute of a call on a tapped line (p280): each caller picked rolls Notice/Awareness to hear it
 * click, at the tap's DC, 5 lower for one with a working tap detector.
 * @param {Item} item
 */
async function tapCall(item) {
	if (!game.user.isGM) return null;
	const dc = tapDcOf(item);
	if (!Number.isFinite(dc)) return null;
	const tokens = (canvas?.ready ? canvas.tokens.placeables : []).filter((token) => token.actor && ["agent", "npc"].includes(token.actor.type));
	if (!tokens.length) return warn("spycraft.surveillance.noCallers");
	const picked = await chooseMany({
		title: item.name, icon: "fa-solid fa-phone", hint: foundry.utils.escapeHTML(t("spycraft.surveillance.callersHint", { dc })),
		entries: tokens.map((token) => ({ id: token.id, label: token.name })), ok: t("spycraft.surveillance.callersOk")
	});
	if (!picked?.size) return null;
	for (const token of tokens.filter((entry) => picked.has(entry.id))) {
		const caller = token.actor;
		const heardAt = tapHearingDc(dc, detectorCut(caller));
		await rollQuickCheck(caller, {
			skill: "notice", check: "awareness", attribute: "wis", dc: heardAt,
			reason: t("spycraft.surveillance.tapReason", { item: item.name, dc: heardAt }),
			extra: { tapCall: { caller: caller.name } }
		});
	}
	return true;
}

/**
 * The card's buttons: keep a recording, and count what an examination gleaned. The roller's owner presses them when
 * they see the card; a player counts only once the GC can no longer activate an error (p64).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function surveillanceControls(message, state) {
	// A blind card's "???" hides its result, so only those who see it press its buttons (the GC, for a Secret check).
	if (!state || !message.isContentVisible || !fromUuidSync(state.actor)?.isOwner) return [];
	const key = `${state.skill}.${state.check}`;
	const outcome = cardOutcome(state);
	const controls = [];
	if (state.recordingMade && key === RECORD_CHECK && outcome.result != null && !message.getFlag(SYSTEM_ID, KEPT_FLAG)) {
		controls.push({
			action: "keepRecording", icon: "fa-solid fa-floppy-disk", label: t("spycraft.surveillance.keep"), run: () => keepRecording(message, state)
		});
	}
	const countable = mayCountMedia({ isGM: game.user.isGM, seesCard: message.isContentVisible, canActivateError: Boolean(outcome.canActivateError) });
	if (state.mediaExamined && key === EXAMINE_CHECK && resultTier(outcome) && countable && !message.getFlag(SYSTEM_ID, COUNTED_FLAG)) {
		controls.push({
			action: "countMedia", icon: "fa-solid fa-magnifying-glass", label: t("spycraft.surveillance.count"), run: () => countMedia(message, state)
		});
	}
	return controls;
}

/**
 * The card's lines: what a recording check keeps, what caps an examination, and whether a caller heard a tap.
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function surveillanceNotes(state, outcome) {
	const lines = [];
	const made = state?.recordingMade;
	if (made) {
		lines.push(t("spycraft.surveillance.recordingNote", { item: made.name }));
		if (made.mediaSafe) lines.push(t("spycraft.surveillance.mediaSafeNote", { name: made.mediaSafe, cap: MEDIA_SAFE_CAP }));
		if (made.masked) lines.push(t("spycraft.surveillance.maskedNote", { name: made.masked.name }));
	}
	const examined = state?.mediaExamined;
	if (examined) {
		lines.push(t("spycraft.surveillance.examineNote", { item: examined.name, result: examined.result }));
		if (examined.enhancement) lines.push(t("spycraft.surveillance.enhanceNote"));
	}
	const call = state?.tapCall;
	if (call && outcome?.success != null) lines.push(t(outcome.success ? "spycraft.surveillance.tapHeard" : "spycraft.surveillance.tapMissed", { name: call.caller }));
	return lines;
}

/** Hook up the sheets' buttons, the checks' situations and the cards. Called during init. */
export function registerSurveillance() {
	registerGearPlay("surveillance", { order: 66, context: surveillancePlay, actions: { record, examineRecording, tapCall } });
	registerCheckSituation(RECORD_CHECK, recordingSituation);
	// After the Chapter 2 table, so an enhancement's DC stands whatever the table's picks give.
	registerCheckSituation(EXAMINE_CHECK, examineSituation, { order: 10 });
	registerCardControls(surveillanceControls);
	registerCardNotes(surveillanceNotes);
}
