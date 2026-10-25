import { flagState, postNote } from "../chat/cards.js";
import { cardState, commitCheckChange, registerCardControls, registerCardNotes } from "../chat/check-card.js";
import { checkTitle, signed, t, warn } from "../i18n.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { CHECKS, findCheck } from "../rules/checks-table.js";
import { mediationBarPeriod } from "../rules/check-tags.js";
import { cardReading } from "../rules/dc-tables.js";
import { releaseEndedHolds } from "../rules/social.js";
import {
	COMMONALITIES,
	REGIONS,
	communicationResult,
	languageKey,
	languagesInForce,
	linguisticsRefusal,
	linguisticsResult,
	mediationDc,
	mediationMinutes,
	mediationResult,
	mediationSide,
	speakersShare,
	sportsInjury,
	sportsShift
} from "../rules/talk.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { askFields, chooseMany, previewCheck, registerCheckSituation, rollQuickCheck, rollSkillCheck } from "./check.js";
import { actorRef, harmTracks, missionEpoch, postResult, refuse, registerResult, sceneEpoch, tierOf } from "./check-results.js";
import { lingeringBarred } from "./check-tags.js";
import { sceneCards } from "./check-fields.js";
import { pickFromTable, readPicks, storedTable } from "./dc-tables.js";
import { formatDuration } from "./contacts.js";
import { changeDispositions } from "./disposition.js";
import { actorToken, actorsInPlay, sceneCharacters } from "./scene.js";
import { takesPersonalShifts } from "./campaign-play.js";
import { applyShiftsToEach } from "./social.js";

/**
 * Talking across lines in play (M48, module/rules/talk.js):
 * - Mediation (p147) asks for the two sides as it's rolled; the GC rolls each side's team Resist Manipulate from the
 *   card, and the higher result, as the mediator must beat both, becomes the DC. Its Apply reports the talks' time.
 * - Communication (p125–126): a Language-tagged check aimed at someone who shares none of the roller's Cultures focuses
 *   (an NPC's home region counting as one) offers a Communication check from its card, set up from Table 2.27 by the
 *   listener's region. A critical success finds a rhythm: no more checks with them this scene.
 * - Sports (p119): a threat or error moves the onlookers a grade toward the player or their team until the scene ends,
 *   or until a later Sports check fails or succeeds; a critical failure injures.
 * - Linguistics (p126), behind a world setting: languages tracked apart from cultures, Int bonus + 1 to start, and a
 *   check for each language met, once, to get by in it for the scene or mission, or to learn it.
 * Innuendo's shared message is a group check (module/chat/group-card.js).
 */

/** Actor flag: the languages a character has made Linguistics checks for, by languageKey (p126). */
const LANGUAGES_FLAG = "languages";

/** Message flag on a Mediation card: each side's opposing result, by index. */
const SIDES_FLAG = "mediationSides";

/** Whether the optional Linguistics rule is in play (p126). */
export const linguisticsInPlay = () => Boolean(safeSetting(SETTINGS.linguistics, false));

/**
 * The languages a character speaks now, and those their speech comes out garbled in (p126).
 * @param {Actor} actor
 * @returns {ReturnType<typeof languagesInForce>}
 */
export function languagesNow(actor) {
	return languagesInForce({
		known: [...(actor?.system?.languages ?? [])],
		tried: actor?.getFlag?.(SYSTEM_ID, LANGUAGES_FLAG) ?? {},
		scene: sceneEpoch(),
		mission: missionEpoch()
	});
}

/**
 * What a character speaks, for speakersShare: Cultures focuses, an NPC's home region, and the languages spoken now.
 * @param {Actor} actor
 * @returns {import("../rules/talk.js").Speaker}
 */
const speakerOf = (actor) => ({
	focuses: [...(actor?.system?.skills?.cultures?.focuses ?? [])],
	region: actor?.system?.region ?? "",
	languages: languagesNow(actor).speaks
});

/**
 * Whether a Communication check's critical success this scene lets the roller talk to the listener freely (p126).
 * @param {Actor} actor
 * @param {Actor} listener
 * @returns {boolean}
 */
const inRhythm = (actor, listener) => sceneCards(actor, (state) => state.skill === "cultures" && state.check === "communication"
	&& state.target?.uuid === listener.uuid).some((state) => tierOf(state) === "criticalSuccess");

/**
 * Whether two characters share no Cultures focus (or, under the Linguistics rule, no language) (p125).
 * @param {Actor} actor
 * @param {Actor} listener
 * @returns {boolean}
 */
const noTongueShared = (actor, listener) => speakersShare(speakerOf(actor), speakerOf(listener), { linguistics: linguisticsInPlay() }) === false;

/** @param {Actor|null} listener @returns {boolean} Whether someone may be talked to: a character. */
const talker = (listener) => ["agent", "npc"].includes(listener?.type);

/**
 * Whether a character must make a Communication check to talk to another (p125): they share no Cultures focus (or,
 * under the Linguistics rule, no language), and no rhythm found this scene lets them off.
 * @param {Actor} actor
 * @param {Actor|null} listener
 * @param {boolean} [noTongue] noTongueShared(actor, listener), when the card already worked it out as it was rolled.
 * @returns {boolean}
 */
export function needsCommunication(actor, listener, noTongue) {
	if (!actor || !listener || listener === actor || !talker(listener)) return false;
	if (!(noTongue ?? noTongueShared(actor, listener))) return false;
	return !inRhythm(actor, listener);
}

/**
 * A length of time in minutes, as words: a half action for none.
 * @param {number} minutes
 * @returns {string}
 */
const minutesText = (minutes) => (minutes <= 0 ? t("spycraft.talk.time.half") : formatDuration(minutes * 60));

/** Options for a list of keys, labelled under a localization prefix. */
const keyOptions = (keys, prefix) => keys.map((key) => ({ value: key, label: t(`${prefix}.${key}`) }));

/* -------------------------------------------- */
/*  Communication (p125–126)                      */
/* -------------------------------------------- */

/**
 * A Communication check's situation: a rhythm found this scene makes it unneeded; otherwise, unless the dialog's table
 * was used, it asks the message and the listener's home region (the targeted NPC's to start with) and reads Table 2.27.
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 */
async function communicationSituation(actor, { aimedAt, form }) {
	const listener = aimedAt && aimedAt !== actor && ["agent", "npc"].includes(aimedAt.type) ? aimedAt : null;
	if (listener && inRhythm(actor, listener)) return refuse("spycraft.talk.communication.rhythmHolds", { name: actor.name, target: listener.name });
	const saved = storedTable(form?.dcTable);
	const apply = (grade) => ({ apply: { kind: "communication", by: "owner", grade, patient: actorRef(actor) } });
	if (saved?.name === "communication") return { state: apply(saved.picks.find((pick) => pick.group === "message")?.row ?? "simple") };
	const reading = await pickFromTable("communication", {
		picked: [{ group: "message", row: "simple" }, { group: "region", row: REGIONS.includes(listener?.system?.region) ? listener.system.region : REGIONS[0] }],
		hint: t("spycraft.talk.communication.hint"),
		ok: t("spycraft.check.roll")
	});
	if (!reading) return false;
	if (reading.missing.length) return refuse("spycraft.tables.missingWarn");
	const grade = reading.picks.find((pick) => pick.group === "message")?.row ?? "simple";
	return { dc: reading.dc, error: reading.error, state: { dcTable: { name: "communication", picks: reading.picks }, ...apply(grade) } };
}

/**
 * A Communication check's Apply (p125–126): whether the message got through and how long it took, a rhythm found, or
 * how it came out garbled. To the GC, as the check is secret.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyCommunication(message, state, tier) {
	const roller = fromUuidSync(state.actor);
	const listener = state.target?.name ?? "";
	const result = communicationResult(tier, state.apply.grade ?? "simple");
	const lines = [t(`spycraft.talk.communication.${result.conveyed ? "conveyed" : "lost"}`, {
		name: roller?.name ?? "", target: listener, time: result.time ? t(`spycraft.talk.time.${result.time}`) : ""
	})];
	if (result.rhythm) lines.push(t("spycraft.talk.communication.rhythm", { name: roller?.name ?? "", target: listener }));
	if (result.garble) lines.push(t(`spycraft.talk.garble.${result.garble}`));
	await postResult(roller, checkTitle("cultures", "communication"), lines, [], { mode: "gm" });
}

/**
 * Offer a Communication check from a Language-tagged check's card aimed at someone the roller shares no tongue with
 * (p125): it targets the listener and opens the roll.
 * @param {Actor} roller
 * @param {Actor} listener
 */
async function communicate(roller, listener) {
	const token = actorToken(listener)?.object;
	if (token) token.setTarget(true, { releaseOthers: true, groupSelection: false });
	await rollSkillCheck(roller, "cultures", { check: "communication" });
}

/* -------------------------------------------- */
/*  Linguistics (optional, p126)                  */
/* -------------------------------------------- */

/**
 * A Linguistics check's situation under the optional rule: it asks the language and how common it is (unless the
 * dialog's table was used), and refuses one already known or tried before, as the check is made once a language.
 * The try is kept as the roll is made, so the check can't be made again.
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 */
async function linguisticsSituation(actor, { form }) {
	if (!linguisticsInPlay()) return refuse("spycraft.talk.linguistics.off");
	const saved = storedTable(form?.dcTable);
	const fromTable = saved?.name === "linguistics";
	const tried = actor.getFlag(SYSTEM_ID, LANGUAGES_FLAG) ?? {};
	const known = [...(actor.system.languages ?? [])];
	const answers = await askFields({
		title: checkTitle("cultures", "linguistics"),
		icon: "fa-solid fa-language",
		hint: t("spycraft.talk.linguistics.hint"),
		fields: [
			{ name: "language", label: t("spycraft.talk.linguistics.language"), text: true, value: "" },
			...(fromTable ? [] : [{ name: "commonality", label: t("spycraft.dcTables.linguistics.groups.commonality.label"), value: "common",
				options: keyOptions(COMMONALITIES, "spycraft.dcTables.linguistics.groups.commonality.rows") }])
		],
		ok: t("spycraft.check.roll")
	});
	if (!answers) return false;
	const name = answers.language.trim().replace(/\s+/g, " ");
	const refusal = linguisticsRefusal(name, { known, tried });
	if (refusal) return refuse(`spycraft.talk.linguistics.refused.${refusal}`, { name: actor.name, language: name });
	const key = languageKey(name);
	const reading = fromTable ? null : readPicks("linguistics", [{ group: "commonality", row: answers.commonality }]);
	return {
		...(reading ? { dc: reading.dc, error: reading.error } : {}),
		reason: t("spycraft.talk.linguistics.line", { language: name }),
		state: {
			...(reading ? { dcTable: { name: "linguistics", picks: reading.picks } } : {}),
			apply: { kind: "linguistics", by: "owner", language: name, patient: actorRef(actor) }
		},
		// Met now: the check isn't made for it again (p126).
		commit: async () => {
			await actor.update({ [`flags.${SYSTEM_ID}.${LANGUAGES_FLAG}.${key}`]: { name, lasts: null, garbled: false, scene: sceneEpoch(), mission: missionEpoch() } });
			return true;
		}
	};
}

/**
 * A Linguistics check's Apply (p126): getting by for the scene or mission, learning the language for good, or speech
 * garbled for the scene or mission.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyLinguistics(message, state, tier) {
	const actor = fromUuidSync(state.apply.patient?.uuid ?? "");
	if (!actor) return warn("spycraft.check.gone");
	const name = state.apply.language;
	const result = linguisticsResult(tier);
	const entry = { name, lasts: result.lasts === "forever" ? null : result.lasts, garbled: result.garbled, scene: state.sceneCount ?? sceneEpoch(), mission: state.missionCount ?? missionEpoch() };
	const update = { [`flags.${SYSTEM_ID}.${LANGUAGES_FLAG}.${languageKey(name)}`]: entry };
	if (result.lasts === "forever") update["system.languages"] = [...new Set([...(actor.system.languages ?? []), name])];
	await actor.update(update);
	const outcome = result.garbled ? `garbled.${result.lasts}` : result.lasts ? `speaks.${result.lasts}` : "unfamiliar";
	await postResult(actor, checkTitle("cultures", "linguistics"), [t(`spycraft.talk.linguistics.${outcome}`, { name: actor.name, language: name })]);
}

/* -------------------------------------------- */
/*  Sports (p119)                                 */
/* -------------------------------------------- */

/**
 * The characters a Sports showing counts for: the roller, and the team they made a team or cooperative check for.
 * @param {Actor} roller
 * @param {object} state
 * @returns {Actor[]}
 */
function sportsTeam(roller, state) {
	const group = state.group ? flagState(game.messages.get(state.group.message), "group") : null;
	const members = (group?.participants ?? []).map((entry) => fromUuidSync(entry.actor)).filter((actor) => actor?.type === "agent");
	return [...new Set([roller, ...members])];
}

/**
 * End the holds on an NPC's disposition toward a team that a Sports check of this outcome ends (p119), in one update.
 * @param {Actor} npc
 * @param {Actor[]} team
 * @param {boolean} won
 * @returns {Promise<Actor[]>} The members toward whom any ended.
 */
async function endSportsHolds(npc, team, won) {
	const toward = (id) => npc.system.dispositions?.find((row) => row.actor === id);
	const ending = team.filter((member) => toward(member.id) && releaseEndedHolds(toward(member.id), "sports", won).ended);
	if (!ending.length) return [];
	await changeDispositions(npc, ending.map((member) => member.id), (current) => releaseEndedHolds(current, "sports", won).entry);
	return ending;
}

/**
 * A Sports check's Apply (p119). GM only. A later check ends the earlier showings' holds it turns; a threat or error
 * then moves each onlooker the GC ticks a grade toward the player and their team; a critical failure injures the
 * player for 1d8 a die spent on it.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 * @param {{onlookers: Actor[]}} answers
 */
async function applySports(message, state, tier, { onlookers }) {
	const roller = fromUuidSync(state.actor);
	if (!roller) return warn("spycraft.check.gone");
	const won = succeeded(tier);
	const team = sportsTeam(roller, state);
	const lines = [];
	// The world's NPCs, and those on the scene whose tokens aren't linked to one.
	const holding = actorsInPlay({ type: "npc" }).filter((actor) => actor.system.dispositions?.some((row) => row.holds?.some((hold) => hold.check === "sports")));
	const shift = sportsShift(tier);
	const watching = new Map((shift ? onlookers : []).map((npc) => [npc.uuid, npc]));
	const held = new Set(holding.map((npc) => npc.uuid));
	// One update an NPC, side by side: an onlooker's shifts end its holds as they move it; an NPC who takes personal
	// shifts, or only holds, has its holds ended apart, first.
	const ended = new Map();
	const shifted = new Map();
	const ids = team.map((member) => member.id);
	const everyone = new Map([...holding.map((npc) => [npc.uuid, npc]), ...watching]);
	await Promise.all([...everyone].map(async ([uuid, npc]) => {
		if (watching.has(uuid) && !takesPersonalShifts(npc)) {
			const result = await applyShiftsToEach(npc, ids, "sports", [shift], { won });
			ended.set(uuid, team.filter((member) => result.ended.includes(member.id)));
			shifted.set(uuid, result.lines);
			return;
		}
		if (held.has(uuid)) ended.set(uuid, await endSportsHolds(npc, team, won));
		if (watching.has(uuid)) shifted.set(uuid, (await applyShiftsToEach(npc, ids, "sports", [shift], { won })).lines);
	}));
	for (const npc of holding) {
		for (const member of ended.get(npc.uuid) ?? []) lines.push(t("spycraft.talk.sports.ended", { name: npc.name, toward: member.name }));
	}
	if (shift) lines.push(...onlookers.flatMap((npc) => shifted.get(npc.uuid) ?? []), t(`spycraft.talk.sports.lasts.${tier}`));
	const injury = sportsInjury(tier, state.errorDice ?? 0);
	const rolls = [];
	if (injury) {
		await harmTracks(roller, { lethal: injury }, t("spycraft.talk.sports.injuryReason"), rolls);
		lines.push(t("spycraft.talk.sports.injured", { name: roller.name, formula: injury }));
	}
	await postResult(roller, checkTitle("athletics", "sports"), lines, rolls, { mode: "gm" });
}

/**
 * Ask the GC which NPCs on the scene watched a Sports showing that moves them (p119): every NPC with a disposition,
 * but those taking part.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 * @returns {Promise<{onlookers: Actor[]}|null>}
 */
async function askOnlookers(message, state, tier) {
	if (!sportsShift(tier)) return { onlookers: [] };
	const roller = fromUuidSync(state.actor);
	const team = new Set(roller ? sportsTeam(roller, state) : []);
	const tokens = sceneCharacters((token) => token.actor?.type === "npc" && !token.actor.system.dispositionImmune && !team.has(token.actor));
	if (!tokens.length) return { onlookers: [] };
	const picked = await chooseMany({
		title: t("spycraft.talk.sports.onlookers"),
		icon: "fa-solid fa-people-group",
		hint: t(`spycraft.talk.sports.onlookersHint.${tier}`),
		entries: tokens.map((token) => ({ id: token.id, label: token.name, checked: true })),
		ok: t("spycraft.results.apply")
	});
	if (!picked) return null;
	return { onlookers: [...new Set(tokens.filter((token) => picked.has(token.id)).map((token) => token.actor))] };
}

/* -------------------------------------------- */
/*  Mediation (p147)                              */
/* -------------------------------------------- */

/**
 * Who a token stands for, as a member of a mediation's side: a crowd NPC stands for its crowd.
 * @param {TokenDocument} token
 * @returns {number}
 */
const peopleOf = (token) => (token.actor.system.crowdRow ? token.actor.system.crowd : 1);

/**
 * A Mediation check's situation (p147): the two sides, ticked from the NPCs on the scene, each a team rolling at its
 * best Resist Manipulate bonus or, 10 strong, a crowd at its Personnel Rating; and how long the talks take. With
 * fewer than two NPCs about, the GC settles it as before.
 * @param {Actor} actor
 */
async function mediationSituation(actor) {
	const tokens = sceneCharacters((token) => token.actor?.type === "npc" && token.actor !== actor);
	if (tokens.length < 2) return null;
	const targeted = new Set([...game.user.targets].map((token) => token.document?.id ?? token.id));
	const ask = (key, entries) => chooseMany({ title: t(`spycraft.talk.mediation.${key}`), icon: "fa-solid fa-handshake-angle", hint: t("spycraft.talk.mediation.hint"), entries, ok: t("spycraft.check.roll") });
	const first = await ask("sideOne", tokens.map((token) => ({ id: token.id, label: token.name, checked: targeted.has(token.id) })));
	if (!first) return false;
	const rest = tokens.filter((token) => !first.has(token.id));
	if (!first.size || !rest.length) return refuse("spycraft.talk.mediation.needsSides");
	const second = await ask("sideTwo", rest.map((token) => ({ id: token.id, label: token.name, checked: false })));
	if (!second) return false;
	if (!second.size) return refuse("spycraft.talk.mediation.needsSides");
	const sideOf = (picked) => {
		const members = tokens.filter((token) => picked.has(token.id));
		const bonuses = members.map((token) => ({ bonus: previewCheck(token.actor, "senseMotive", "resistManipulate", "wis").bonus, people: peopleOf(token) }));
		const side = mediationSide(bonuses);
		return {
			name: members.map((token) => token.name).join(", "),
			people: side.people,
			bonus: side.bonus,
			crowd: side.crowd ? { rating: side.crowd.rating, bonus: side.crowd.bonus, error: side.crowd.error } : null,
			roller: side.best >= 0 ? members[side.best].actor.uuid : null,
			rollerName: side.best >= 0 ? members[side.best].name : ""
		};
	};
	const sides = [sideOf(first), sideOf(second)];
	const minutes = mediationMinutes(sides);
	return {
		reason: t("spycraft.talk.mediation.reason", { one: sides[0].name, two: sides[1].name, time: minutesText(minutes) }),
		state: {
			mediation: { minutes, sides },
			apply: { kind: "mediation", by: "owner", patient: actorRef(actor) }
		}
	};
}

/**
 * Roll one side's opposing check from a Mediation card (p147), and once both sides have, set the card's DC: the
 * mediator must beat both. A team rolls its best member's Resist Manipulate; a crowd a d20 with its bonus. GM only.
 * @param {ChatMessage} message
 * @param {number} index
 */
async function rollSide(message, index) {
	const state = cardState(message);
	const side = state?.mediation?.sides?.[index];
	const mediator = fromUuidSync(state?.actor ?? "");
	if (!side || !mediator) return warn("spycraft.check.gone");
	if (message.getFlag(SYSTEM_ID, SIDES_FLAG)?.[index]) return;
	let entry;
	if (side.crowd) {
		const roll = await new Roll(`1d20 + ${side.bonus}`).evaluate();
		await postNote(null, t("spycraft.talk.mediation.crowdRolled", { name: side.name, total: roll.total, rating: side.crowd.rating }), { rolls: [roll], mode: "gm" });
		entry = { result: roll.total, bonus: side.bonus };
	} else {
		const roller = fromUuidSync(side.roller ?? "");
		if (!roller) return warn("spycraft.check.gone");
		// After a critical failure against the mediator, the side can't resist this scene: its result counts for nothing.
		if (lingeringBarred(roller, "senseMotive.resistManipulate", { target: mediator })) {
			ui.notifications.info(t("spycraft.talk.mediation.unopposed", { name: side.name }));
			entry = { result: 0, bonus: side.bonus };
		} else {
			const card = await rollQuickCheck(roller, {
				skill: "senseMotive", check: "resistManipulate", attribute: "wis", aimedAt: mediator,
				reason: t("spycraft.talk.mediation.opposing", { name: mediator.name, side: side.name }),
				extra: { against: mediator.uuid }
			});
			if (!card) return;
			const outcome = cardOutcome(cardState(card));
			entry = { result: outcome.result, bonus: outcome.bonus };
		}
	}
	// Each side's result goes in its own key, so two rolls made close together don't overwrite each other.
	await message.update({ [`flags.${SYSTEM_ID}.${SIDES_FLAG}.${index}`]: entry });
	const results = game.messages.get(message.id)?.getFlag(SYSTEM_ID, SIDES_FLAG) ?? {};
	const { dc, complete } = mediationDc(state.mediation.sides.map((_, at) => results[at] ?? null), cardOutcome(state).bonus);
	if (complete && !(await commitCheckChange(message, { type: "dc", dc }))) warn("spycraft.check.changeRefused");
}

/**
 * A Mediation check's Apply (p147): common ground or none, how long the talks took, and what an error or critical
 * failure leaves.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyMediation(message, state, tier) {
	const roller = fromUuidSync(state.actor);
	const mediation = state.mediation;
	const result = mediationResult(tier, mediation?.minutes ?? 15);
	const sides = (mediation?.sides ?? []).map((side) => side.name);
	const lines = [
		t(`spycraft.social.tiers.${tier}`),
		...result.notes.map((note) => t(`spycraft.talk.mediation.notes.${note}`, { one: sides[0] ?? "", two: sides[1] ?? "" })),
		t("spycraft.talk.mediation.took", { time: minutesText(result.minutes) })
	];
	if (tier === "criticalFailure") {
		const period = mediationBarPeriod(cardReading(state, "mediation")?.modifier ?? 0);
		lines.push(t(`spycraft.talk.mediation.barred.${period}`));
	}
	await postResult(roller, checkTitle("networking", "mediation"), lines, [], { mode: "gm" });
}

/**
 * A Mediation card's lines: the sides and how each rolls.
 * @param {object} state
 * @returns {string[]}
 */
function mediationNotes(state) {
	return (state?.mediation?.sides ?? []).map((side) => (side.crowd
		? t("spycraft.talk.mediation.crowdSide", { name: side.name, people: side.people, rating: side.crowd.rating, bonus: signed(side.bonus), error: signed(side.crowd.error) })
		: t("spycraft.talk.mediation.teamSide", { name: side.name, roller: side.rollerName, bonus: signed(side.bonus) })));
}

/* -------------------------------------------- */
/*  Registration                                  */
/* -------------------------------------------- */

/** Called during init. */
export function registerTalk() {
	registerCheckSituation("cultures.communication", communicationSituation);
	registerCheckSituation("cultures.linguistics", linguisticsSituation);
	registerCheckSituation("networking.mediation", mediationSituation);
	// Every Sports showing settles the earlier ones' holds it turns, so each card has an Apply (p119). Won or lost, the
	// showing counts, so an opposed check with no DC reads as a success unless it erred.
	registerCheckSituation("athletics.sports", async (actor) => ({
		state: { apply: { kind: "sports", by: "gm", noDc: true, patient: actorRef(actor) } }
	}), { everyRoll: true });
	registerResult("communication", { label: "spycraft.results.apply", run: applyCommunication });
	registerResult("linguistics", { label: "spycraft.results.apply", run: applyLinguistics });
	registerResult("sports", { label: "spycraft.results.apply", ask: askOnlookers, run: applySports });
	registerResult("mediation", { label: "spycraft.results.apply", run: applyMediation });
	// A Language-tagged check aimed at a character keeps whether the two shared a tongue as it was rolled, so its card
	// needn't work it out each time it's drawn.
	for (const row of CHECKS.filter((entry) => entry.tags.includes("LNG"))) {
		registerCheckSituation(`${row.skill}.${row.key}`, async (actor, { aimedAt }) => (aimedAt && aimedAt !== actor && talker(aimedAt)
			? { state: { noTongue: noTongueShared(actor, aimedAt) } } : null), { everyRoll: true, quick: true });
	}
	registerCardNotes(mediationNotes);
	registerCardControls((message, state) => {
		const controls = [];
		// The GC rolls each side of a mediation (p147).
		if (game.user.isGM && state?.mediation && state.dc == null && !state.apply?.applied) {
			const results = message.getFlag(SYSTEM_ID, SIDES_FLAG) ?? {};
			state.mediation.sides.forEach((side, index) => {
				if (results[index]) return;
				controls.push({
					action: `mediationSide${index}`, icon: "fa-solid fa-scale-balanced",
					label: t("spycraft.talk.mediation.rollSide", { name: side.name }),
					run: () => rollSide(message, index)
				});
			});
		}
		// A Language-tagged check aimed at someone who shares no tongue with the roller (p125). The card says whether they
		// shared one as it was rolled; a card from before it did works it out now.
		if (state?.target && !state.attack && !state.save && state.noTongue !== false && findCheck(state.skill, state.check)?.tags.includes("LNG")) {
			const roller = fromUuidSync(state.actor);
			const listener = fromUuidSync(state.target.uuid);
			if (roller?.isOwner && needsCommunication(roller, listener, state.noTongue)) {
				controls.push({
					action: "communicate", icon: "fa-solid fa-language",
					label: t("spycraft.talk.communication.offer", { name: listener.name }),
					run: () => communicate(roller, listener)
				});
			}
		}
		return controls;
	});
}
