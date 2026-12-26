import { cardState } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { isDisease } from "../rules/contagions.js";
import { TIME_UNITS } from "../rules/time.js";
import { TABLE_OF_OUCH, lastingInjuryDamage } from "../rules/damage.js";
import {
	CONDITIONING,
	CONDITIONING_FLAG,
	MENTAL_RECOVERY,
	POISON_DC_BONUS,
	R_AND_R_INTEREST,
	STABILIZE_DC,
	STAVE_LIMIT,
	THERAPY_RETRY_ERROR,
	TREATMENT_DC,
	clearedEpisodes,
	contagionEffect,
	firstAidDc,
	firstAidEffect,
	gameDay,
	improvedStressRow,
	rAndREffect,
	stabilizeEffect,
	stressRow,
	stressRowStatuses,
	surgeryAttributeDc,
	surgeryEffect,
	surgeryRecoveryHours,
	therapyEffect,
	treatmentEffect
} from "../rules/medicine.js";
import { ATTRIBUTES } from "../config.js";
import { canShareConcentration } from "../rules/concentration.js";
import { stressAfter } from "../rules/healing.js";
import { firstAidCareerLevel, hasFirstAidKit, medicineCombatError } from "../rules/sick-bay.js";
import { takesPart } from "../rules/conflicts.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { damageAttribute } from "./attribute-damage.js";
import { chooseOption, registerCheckDialogPart, registerCheckInstead, registerCheckSituation } from "./check.js";
import {
	actorRef, harmTracks, healTracks, missionEpoch, patientOf, postResult, refuse, registerResult, rollAmount, sceneEpoch
} from "./check-results.js";
import { concentratingOn } from "./concentration.js";
import { addStatus, addStatuses, removeStatuses, stabilize } from "./conditions.js";
import { applyDamage, isCharacter, targetKind } from "./damage.js";
import { doomHeldDamage, keyOf, runningContagions, treatContagion } from "./hazards.js";
import { inCombat } from "./initiative.js";
import { heldStress } from "./social.js";
import { animateHealing } from "./table-effects.js";

/**
 * What Medicine checks and R&R do (p143–145, p151). Each check reads its
 * patient (the targeted character, or the healer) for its DC and error range
 * as it's rolled, refusing what the book rules out: First Aid on someone not
 * yet stable or already treated this scene, Surgery on an attribute or injury
 * already operated on this mission, Therapy, R&R and Treatment in combat. The
 * card's Apply button then carries out the result. A patient's record of
 * treatment is the actor's `medicine` flag, written by the active GC as the
 * cards post.
 */

/** Actor flag holding a patient's record of treatment. */
const FLAG = "medicine";

/**
 * A patient's record: the scene First Aid was last given in, the mission and subjects Surgery has worked on, Therapy's
 * tries this scene by healer, Treatment's last try per subject, and the day's Treatment rate.
 * @param {Actor} actor
 * @returns {{firstAid?: string, surgery?: {mission: string, done: string[]}, therapy?: {scene: string, tries: object},
 *   treatmentTries?: Record<string, number>, treated?: {day: number, rate: number}}}
 */
export const medicineOf = (actor) => actor?.getFlag(SYSTEM_ID, FLAG) ?? {};

/**
 * @param {Actor} actor
 * @param {object} record
 */
const saveMedicine = (actor, record) => actor.update({ [`flags.${SYSTEM_ID}.${FLAG}`]: record });

/**
 * The day's Treatment rate for a patient (p145), or null when none was given today.
 * @param {Actor} actor
 * @returns {number|null}
 */
export function treatmentRate(actor) {
	const treated = medicineOf(actor).treated;
	return treated && treated.day === gameDay(game.time.worldTime) ? treated.rate : null;
}

/**
 * Whether a character has health a healer can treat.
 * @param {Actor} actor
 * @returns {boolean}
 */
const treatable = (actor) => isCharacter(actor);

/**
 * What a Medicine check's error range rises by in combat (p143–145), half as much with Bandage (p174).
 * @param {Actor} actor The healer.
 * @param {"firstAid"|"stabilize"|"surgery"} kind
 * @returns {number}
 */
const combatErrorFor = (actor, kind) => medicineCombatError(kind, { inCombat: inCombat(actor), halved: Boolean(actor.system?.featEffects?.medicineCombatHalf) });

/**
 * Whether the healer has a first aid kit for Bandage's healing (p174).
 * @param {Actor} actor
 * @returns {boolean}
 */
const healerKit = (actor) => hasFirstAidKit(actor.system?.loadout?.kits, { npc: actor.type === "npc" });

/**
 * Ask which of several things a check treats, or take the only one.
 * @param {string} title
 * @param {{value: string, label: string}[]} options
 * @returns {Promise<string|null>}
 */
async function pickSubject(title, options) {
	if (options.length === 1) return options[0].value;
	return chooseOption({ title, label: t("spycraft.medicine.subject"), options });
}

/* -------------------------------------------- */
/*  Rolling                                      */
/* -------------------------------------------- */

/**
 * First Aid (p143–144): the patient must be stable, and may be treated once a scene. A bleeding patient already
 * treated may still be helped to stop bleeding (p342), with no healing.
 */
async function firstAidSituation(actor, { patient, standIn }) {
	if (!treatable(patient)) return refuse("spycraft.medicine.cantTreat", { name: patient.name });
	if (patient.system.construct && !standIn) return repairInstead(actor, "medicine.firstAid");
	if (patient.statuses.has("dying")) return refuse("spycraft.medicine.notStable", { name: patient.name });
	const standard = targetKind(patient) === "standard";
	const system = patient.system;
	const dc = firstAidDc({
		standard, damage: system.sceneDamage ?? 0,
		vitalityLost: (system.vitality?.max ?? 0) - (system.vitality?.value ?? 0),
		woundsLost: (system.wounds?.max ?? 0) - (system.wounds?.value ?? 0)
	});
	const error = combatErrorFor(actor, "firstAid");
	if (medicineOf(patient).firstAid === sceneEpoch()) {
		if (!patient.statuses.has("bleeding")) return refuse("spycraft.medicine.firstAidUsed", { name: patient.name });
		return { dc: null, error, reason: t("spycraft.medicine.reasons.bleedingOnly", { name: patient.name }) };
	}
	return {
		dc, error, reason: t("spycraft.medicine.reasons.firstAid", { name: patient.name, dc }),
		// Bandage's healing needs a first aid kit as the check is made (p174).
		state: { apply: { kind: "firstAid", by: "gm", patient: actorRef(patient), kit: healerKit(actor) } }
	};
}

/**
 * A construct heals only through a Mechanics (Int) check by the First Aid or Surgery rules (p449; M115): the Medicine
 * check asked for is made as a Mechanics/Repair check in its place, which takes its situation and its Apply.
 * @param {Actor} actor The healer.
 * @param {"medicine.firstAid"|"medicine.surgery"} key
 * @returns {Promise<{rolledInstead: ChatMessage|null}>}
 */
async function repairInstead(actor, key) {
	return { rolledInstead: await repairCheck(actor, key) };
}

/**
 * The Mechanics/Repair check made in a Medicine check's place on a construct (p449).
 * @param {Actor} actor
 * @param {string} key
 * @returns {Promise<ChatMessage|null>}
 */
async function repairCheck(actor, key) {
	const { rollSkillCheck } = await import("./check.js");
	return rollSkillCheck(actor, "mechanics", { check: "repair", attribute: "int", standIn: { key } });
}

/** Stabilize (p144): a dying special character, or a poison running in anyone. */
async function stabilizeSituation(actor, { patient }) {
	const options = [];
	if (patient.statuses.has("dying") && targetKind(patient) === "special") {
		options.push({ value: "dying", label: t("spycraft.medicine.subjects.dying", { dc: STABILIZE_DC }) });
	}
	const poisons = runningContagions(patient).filter((entry) => !isDisease(entry.contagion) && !entry.barred && entry.staved < STAVE_LIMIT.poison);
	for (const entry of poisons) options.push({ value: entry.id, label: t("spycraft.medicine.subjects.contagion", { name: entry.name, dc: entry.dc + POISON_DC_BONUS }) });
	if (!options.length) return refuse("spycraft.medicine.nothingToStabilize", { name: patient.name });
	const choice = await pickSubject(t("spycraft.medicine.stabilizeTitle", { name: patient.name }), options);
	if (!choice) return false;
	const error = combatErrorFor(actor, "stabilize");
	const apply = { kind: "stabilize", by: "gm", patient: actorRef(patient) };
	if (choice === "dying") {
		return { dc: STABILIZE_DC, error, reason: t("spycraft.medicine.reasons.dying", { name: patient.name }), state: { apply: { ...apply, subject: { type: "dying" } } } };
	}
	const poison = poisons.find((entry) => entry.id === choice);
	return {
		dc: poison.dc + POISON_DC_BONUS, error, reason: t("spycraft.medicine.reasons.contagion", { name: patient.name, contagion: poison.name }),
		state: { apply: { ...apply, subject: { type: "poison", id: poison.id, unit: poison.unit } } }
	};
}

/** Surgery (p144–145): a special character's attribute damage or critical injury, each once a mission. */
async function surgerySituation(actor, { patient, standIn }) {
	if (targetKind(patient) !== "special") return refuse("spycraft.medicine.specialOnly", { name: patient.name });
	if (patient.system.construct && !standIn) return repairInstead(actor, "medicine.surgery");
	const record = medicineOf(patient).surgery;
	const done = record?.mission === missionEpoch() ? record.done : [];
	const options = [];
	// What an open Impending Doom's contagion did can't be treated (p57; M139, Q3).
	const held = doomHeldDamage(patient);
	for (const attribute of ATTRIBUTES) {
		const damage = patient.system.attributeDamage?.[attribute];
		if (!damage || done.includes(`attribute.${attribute}`)) continue;
		const dc = surgeryAttributeDc(damage);
		for (const part of ["temporary", "permanent"]) {
			if (!(damage[part] > (held[attribute]?.[part] ?? 0))) continue;
			options.push({
				value: `attribute.${attribute}.${part}`,
				label: t(`spycraft.medicine.subjects.${part}`, { attribute: t(`spycraft.attributesAbbr.${attribute}`), amount: damage[part], dc })
			});
		}
	}
	(patient.system.injuries ?? []).forEach((injury, index) => {
		const row = TABLE_OF_OUCH.find((entry) => entry.key === injury.key);
		if (!row || done.includes(`injury.${index}`)) return;
		options.push({ value: `injury.${index}`, label: t("spycraft.medicine.subjects.injury", { injury: t(`spycraft.injuries.${injury.key}`), dc: row.surgery }) });
	});
	if (!options.length) return refuse("spycraft.medicine.nothingToOperate", { name: patient.name });
	const choice = await pickSubject(t("spycraft.medicine.surgeryTitle", { name: patient.name }), options);
	if (!choice) return false;
	const [type, key, part] = choice.split(".");
	const subject = type === "attribute"
		? { type, attribute: key, part, key: `attribute.${key}` }
		: { type, index: Number(key), injury: patient.system.injuries[Number(key)].key, key: `injury.${key}` };
	const dc = type === "attribute"
		? surgeryAttributeDc(patient.system.attributeDamage[key])
		: TABLE_OF_OUCH.find((entry) => entry.key === subject.injury).surgery;
	return {
		dc, error: combatErrorFor(actor, "surgery"),
		reason: t("spycraft.medicine.reasons.surgery", { name: patient.name }),
		state: { apply: { kind: "surgery", by: "gm", patient: actorRef(patient), subject } }
	};
}

/**
 * A character's recorded conditioning episodes, from the Dramatic Conflicts that left them (M116).
 * @param {Actor} actor
 * @returns {import("../rules/medicine.js").ConditioningEpisode[]}
 */
const episodesOf = (actor) => (actor.getFlag(SYSTEM_ID, CONDITIONING_FLAG) ?? []).filter((episode) => CONDITIONING.includes(episode?.kind));

/**
 * Whether any of these characters takes part in a running Dramatic Conflict, which Therapy and R&R wait for (p145, p151).
 * @param {...Actor} actors
 * @returns {boolean}
 */
function inDramaticConflict(...actors) {
	// A read of who takes part, so the stored conflicts serve uncopied (takesPart keeps the active ones).
	const conflicts = Object.values(getSetting(SETTINGS.conflicts) ?? {});
	return actors.some((actor) => takesPart(conflicts, actor?.uuid));
}

/**
 * Therapy (p145): another character's stress or a conditioning episode, never in combat or a Dramatic Conflict, harder
 * with each retry.
 */
async function therapySituation(actor, { patient }) {
	if (patient === actor) return refuse("spycraft.medicine.therapySelf");
	if (!treatable(patient)) return refuse("spycraft.medicine.cantTreat", { name: patient.name });
	if (inCombat(actor) || inCombat(patient)) return refuse("spycraft.medicine.notInCombat");
	if (inDramaticConflict(actor, patient)) return refuse("spycraft.medicine.notInConflict");
	// The patient must concentrate too (p145), so they're under the Concentration rules for the session (p103): one who
	// can't act, or is concentrating on another check, can't sit it.
	const ongoing = concentratingOn(patient);
	const sits = canShareConcentration({ noActions: Boolean(patient.system.conditionEffects?.noActions), concentrating: ongoing !== null });
	if (!sits.allowed) return refuse(`spycraft.medicine.therapyPatient.${sits.reason}`, { name: patient.name, ongoing: ongoing ?? "" });
	const row = stressRow(patient.statuses);
	// The patient's recorded episodes come first, each by what caused it, then any other the GC knows of (M116).
	const episodes = episodesOf(patient);
	const options = [
		...episodes.map((episode) => ({
			value: `episode:${episode.id}`,
			label: t("spycraft.medicine.subjects.episode", { kind: t(`spycraft.medicine.conditioning.${episode.kind}`), source: episode.source || "—", dc: MENTAL_RECOVERY[episode.kind].dc })
		})),
		{ value: "stress", label: t("spycraft.medicine.subjects.stress", { dc: MENTAL_RECOVERY[row].dc }) },
		...CONDITIONING.map((key) => ({ value: key, label: t("spycraft.medicine.subjects.conditioning", { kind: t(`spycraft.medicine.conditioning.${key}`), dc: MENTAL_RECOVERY[key].dc }) }))
	];
	const picked = await pickSubject(t("spycraft.medicine.therapyTitle", { name: patient.name }), options);
	if (!picked) return false;
	const episode = picked.startsWith("episode:") ? episodes.find((entry) => `episode:${entry.id}` === picked) : null;
	const choice = episode?.kind ?? picked;
	const table = MENTAL_RECOVERY[choice === "stress" ? row : choice];
	const therapy = medicineOf(patient).therapy;
	const tries = therapy?.scene === sceneEpoch() ? therapy.tries?.[keyOf(actor.uuid)] ?? 0 : 0;
	return {
		dc: table.dc, error: table.error,
		// The patient's record counts this healer's tries, so the roll adds no retry error of its own.
		retryHandled: true,
		retryError: THERAPY_RETRY_ERROR * tries,
		reason: [t("spycraft.medicine.reasons.therapy", { name: patient.name }), t("spycraft.medicine.reasons.therapyConcentrates", { name: patient.name })].join(" · "),
		state: { apply: { kind: "therapy", by: "gm", patient: actorRef(patient), subject: { type: choice, row, ...(episode ? { episode: episode.id } : {}) } } }
	};
}

/** R&R (p151): the roller's own stress, never in combat or a Dramatic Conflict. */
async function rAndRSituation(actor, { form } = {}) {
	if (inCombat(actor)) return refuse("spycraft.medicine.notInCombat");
	if (inDramaticConflict(actor)) return refuse("spycraft.medicine.notInConflict");
	const row = stressRow(actor.statuses);
	// An Interest the GC allows adds 1 (p151), ticked in the roll dialog.
	const interest = Boolean(form?.rAndRInterest) && hasInterests(actor);
	return {
		...(interest ? { modifier: R_AND_R_INTEREST } : {}),
		dc: MENTAL_RECOVERY[row].dc, error: MENTAL_RECOVERY[row].error,
		reason: [t("spycraft.medicine.reasons.rAndR"), ...(interest ? [t("spycraft.medicine.rAndRInterestLine", { bonus: R_AND_R_INTEREST })] : [])].join(" "),
		state: { apply: { kind: "rAndR", by: "owner", patient: actorRef(actor), subject: { row } } }
	};
}

/** @param {Actor} actor @returns {boolean} Whether the character has an Interest in play (p55). */
const hasInterests = (actor) => actor.type === "agent" && (actor.system.interestsInPlay?.length ?? 0) > 0;

/**
 * The roll dialog's box for R&R's Interest (p151): the GC may allow +1 from an Interest with each R&R check. Shown for
 * a character with an Interest while R&R is the check chosen; the player ticks it once the GC says yes.
 * @type {import("./check.js").CheckDialogPart}
 */
const R_AND_R_BOX = {
	applies: ({ actor, skill, checks }) => skill === "resolve" && checks.some((row) => row.key === "rAndR") && hasInterests(actor),
	template: "dialogs/r-and-r-interest.hbs",
	slot: "options",
	render(root, { field, chosen }) {
		const box = field("rAndRInterest");
		const label = box?.closest("label");
		return {
			refresh: () => {
				if (label) label.hidden = chosen().check !== "rAndR";
			},
			label: "interest",
			modifier: () => (box?.checked && chosen().check === "rAndR" ? R_AND_R_INTEREST : 0)
		};
	}
};

/** Treatment (p145): an injured special character's healing, or a disease, never in combat, once an hour each. */
async function treatmentSituation(actor, { patient }) {
	if (!treatable(patient)) return refuse("spycraft.medicine.cantTreat", { name: patient.name });
	if (inCombat(actor) || inCombat(patient)) return refuse("spycraft.medicine.notInCombat");
	const tries = medicineOf(patient).treatmentTries ?? {};
	const recent = (key) => game.time.worldTime - (tries[key] ?? -Infinity) < TIME_UNITS.hour;
	const options = [];
	if (targetKind(patient) === "special" && !recent("injured")) options.push({ value: "injured", label: t("spycraft.medicine.subjects.injured", { dc: TREATMENT_DC }) });
	const diseases = runningContagions(patient).filter((entry) => isDisease(entry.contagion) && !entry.barred && entry.staved < STAVE_LIMIT.disease && !recent(entry.id));
	for (const entry of diseases) options.push({ value: entry.id, label: t("spycraft.medicine.subjects.contagion", { name: entry.name, dc: entry.dc }) });
	if (!options.length) return refuse("spycraft.medicine.nothingToTreat", { name: patient.name });
	const choice = await pickSubject(t("spycraft.medicine.treatmentTitle", { name: patient.name }), options);
	if (!choice) return false;
	const apply = { kind: "treatment", by: "gm", patient: actorRef(patient) };
	if (choice === "injured") {
		return { dc: TREATMENT_DC, reason: t("spycraft.medicine.reasons.injured", { name: patient.name }), state: { apply: { ...apply, subject: { type: "injured", key: "injured" } } } };
	}
	const disease = diseases.find((entry) => entry.id === choice);
	return {
		dc: disease.dc, reason: t("spycraft.medicine.reasons.contagion", { name: patient.name, contagion: disease.name }),
		state: { apply: { ...apply, subject: { type: "disease", id: disease.id, unit: disease.unit, key: disease.id } } }
	};
}

/**
 * Record on the patient what a Medicine card just posted counts against: First Aid's scene, Surgery's subject this
 * mission, a Therapy retry, a Treatment try. The active GC's client.
 * @param {ChatMessage} message
 */
async function recordAttempt(message) {
	if (!game.user.isActiveGM) return;
	const apply = cardState(message)?.apply;
	if (!["firstAid", "surgery", "therapy", "treatment"].includes(apply?.kind)) return;
	const patient = fromUuidSync(apply.patient?.uuid ?? "");
	if (!patient) return;
	const record = foundry.utils.deepClone(medicineOf(patient));
	if (apply.kind === "firstAid") record.firstAid = sceneEpoch();
	if (apply.kind === "surgery") {
		const done = record.surgery?.mission === missionEpoch() ? record.surgery.done : [];
		record.surgery = { mission: missionEpoch(), done: [...done, apply.subject.key] };
	}
	if (apply.kind === "therapy") {
		const healer = keyOf(cardState(message).actor);
		const tries = record.therapy?.scene === sceneEpoch() ? record.therapy.tries ?? {} : {};
		record.therapy = { scene: sceneEpoch(), tries: { ...tries, [healer]: (tries[healer] ?? 0) + 1 } };
	}
	if (apply.kind === "treatment") record.treatmentTries = { ...(record.treatmentTries ?? {}), [apply.subject.key]: game.time.worldTime };
	await saveMedicine(patient, record);
}

/* -------------------------------------------- */
/*  Applying                                     */
/* -------------------------------------------- */

/** The title of a check's report. */
const reportTitle = (kind, patient) => t(`spycraft.medicine.titles.${kind}`, { name: patient.name });

/**
 * Deal a check's harm to its patient (an error's or critical failure's).
 * @param {Actor} patient
 * @param {string} kind The check.
 * @param {Record<string, string|number>} harm By damage type.
 * @param {Roll[]} rolls
 * @returns {Promise<string>} The report's line.
 */
async function harmPatient(patient, kind, harm, rolls) {
	await harmTracks(patient, harm, reportTitle(kind, patient), rolls);
	return t("spycraft.medicine.harmed");
}

/**
 * Stabilize on a poison, or Treatment on a disease (p144–145), and report it.
 * @param {object} state
 * @param {Actor} patient
 * @param {string} tier
 * @param {"stabilize"|"treatment"} kind The check.
 */
async function applyContagion(state, patient, tier, kind) {
	const subject = state.apply.subject;
	const effect = contagionEffect(tier, { result: cardOutcome(state).result, dc: state.dc, kind: subject.type, unit: subject.unit });
	const lines = await treatContagion(patient, subject.id, effect, fromUuidSync(state.actor));
	return postResult(patient, reportTitle(kind, patient), lines);
}

/** First Aid's healing or harm (p144). */
async function applyFirstAid(message, state, tier) {
	const patient = patientOf(state);
	if (!patient) return;
	const standard = targetKind(patient) === "standard";
	// Bandage adds the healer's Career Level to the patient's for the vitality regained, with a first aid kit (p174).
	const healer = fromUuidSync(state.actor ?? "");
	const careerLevel = firstAidCareerLevel({
		patient: patient.system.careerLevel ?? 1, healer: healer?.system?.careerLevel ?? 0,
		bandage: Boolean(healer?.system?.featEffects?.firstAidLevel), kit: state.apply.kit !== false
	});
	const effect = firstAidEffect(tier, { standard, careerLevel });
	const rolls = [];
	const lines = [];
	if (effect.sceneDamage) {
		const current = patient.system.sceneDamage ?? 0;
		const lost = effect.sceneDamage === "all" ? current : Math.floor(current / 2);
		await patient.update({ "system.sceneDamage": current - lost });
		lines.push(t("spycraft.medicine.sceneHealed", { amount: lost }));
		if (lost > 0) animateHealing(patient);
	}
	if (effect.sceneHarm) {
		const amount = await rollAmount(effect.sceneHarm, rolls);
		await patient.update({ "system.sceneDamage": (patient.system.sceneDamage ?? 0) + amount });
		lines.push(t("spycraft.medicine.sceneHarmed", { amount }));
	}
	if (effect.heal) lines.push(...(await healTracks(patient, effect.heal, rolls)));
	if (effect.harm) lines.push(await harmPatient(patient, "firstAid", effect.harm, rolls));
	await postResult(patient, reportTitle("firstAid", patient), lines, rolls);
}

/** Stabilize on the dying or on a poison (p144). */
async function applyStabilize(message, state, tier) {
	const patient = patientOf(state);
	if (!patient) return;
	const subject = state.apply.subject;
	const rolls = [];
	const lines = [];
	if (subject.type === "poison") return applyContagion(state, patient, tier, "stabilize");
	if (!patient.statuses.has("dying")) {
		lines.push(t("spycraft.medicine.noLongerDying", { name: patient.name }));
		return postResult(patient, reportTitle("stabilize", patient), lines, rolls);
	}
	const effect = stabilizeEffect(tier);
	if (effect.wounds !== undefined) {
		const wounds = await rollAmount(effect.wounds, rolls);
		const awake = await stabilize(patient, wounds, { conscious: effect.conscious });
		lines.push(t(awake ? "spycraft.medicine.stabilizedAwake" : "spycraft.medicine.stabilized", { name: patient.name, wounds }));
	}
	if (effect.lose) {
		await applyDamage(patient, { amounts: [effect.lose], types: ["lethal"], toWounds: true, ignoreDr: true, silent: true, reason: t("spycraft.conditions.dying") });
		lines.push(t("spycraft.medicine.worse", { name: patient.name }));
	}
	if (effect.dies) {
		await removeStatuses(patient, ["dying"]);
		await addStatus(patient, "dead");
		lines.push(t("spycraft.medicine.shock", { name: patient.name }));
	}
	await postResult(patient, reportTitle("stabilize", patient), lines, rolls);
}

/**
 * Cure one of a character's critical injuries. The condition it brought goes too, unless another injury still brings it.
 * @param {Actor} patient
 * @param {number} index Into system.injuries.
 */
export async function cureInjury(patient, index) {
	await cureInjuries(patient, [index]);
}

/**
 * Cure several of a character's critical injuries at once, as their healing time runs out (Table 5.5, p334; M142). The
 * conditions they brought go, unless an injury left still brings one; a limb they cost comes back with them, as the
 * data model reads those from the injuries held. An internal rupture's or brain damage's −2 is permanent, so it stays
 * on as permanent attribute damage, for Surgery to heal (p19, p144; Q9, M147).
 * @param {Actor} patient
 * @param {number[]} indexes Into system.injuries.
 * @param {object[]} [injuries] The injuries to cure them from, when the caller has changed them (healInjuries').
 */
export async function cureInjuries(patient, indexes, injuries = patient.system.injuries ?? []) {
	const all = foundry.utils.deepClone(injuries);
	const cured = new Set(indexes);
	const left = all.filter((_, index) => !cured.has(index));
	const lasting = lastingInjuryDamage(all.filter((_, index) => cured.has(index)));
	const damage = Object.fromEntries(Object.entries(lasting).map(([attribute, amount]) => [
		`system.attributeDamage.${attribute}.permanent`, (Number(patient.system.attributeDamage?.[attribute]?.permanent) || 0) + amount
	]));
	await patient.update({ "system.injuries": left, ...damage });
	const conditionOf = (injury) => TABLE_OF_OUCH.find((row) => row.key === injury)?.condition;
	const gone = [...new Set(all.filter((_, index) => cured.has(index)).map((injury) => conditionOf(injury.key)).filter(Boolean))];
	const drop = gone.filter((condition) => !left.some((other) => conditionOf(other.key) === condition));
	if (drop.length) await removeStatuses(patient, drop);
}

/** Surgery on an attribute or a critical injury, and the days sickened after (p144–145). */
async function applySurgery(message, state, tier) {
	const patient = patientOf(state);
	if (!patient) return;
	const subject = state.apply.subject;
	const effect = surgeryEffect(tier, subject, state.errorDice ?? 0);
	const rolls = [];
	const lines = [];
	if (subject.type === "attribute") {
		const label = t(`spycraft.attributesAbbr.${subject.attribute}`);
		const damage = patient.system.attributeDamage?.[subject.attribute] ?? { temporary: 0, permanent: 0 };
		const cured = {};
		const held = doomHeldDamage(patient)[subject.attribute] ?? {};
		for (const part of ["temporary", "permanent"]) {
			if (effect[part] === undefined) continue;
			const amount = effect[part] === "all" ? damage[part] : await rollAmount(effect[part], rolls);
			// An open Impending Doom's contagion keeps what it did (p57; M139).
			const value = Math.min(damage[part], Math.max(held[part] ?? 0, damage[part] - amount));
			cured[`system.attributeDamage.${subject.attribute}.${part}`] = value;
			lines.push(t(`spycraft.medicine.attributeHealed.${part}`, { attribute: label, amount: damage[part] - value }));
		}
		if (Object.keys(cured).length) await patient.update(cured);
		if (effect.worsen) lines.push(...(await damageAttribute(patient, { attribute: subject.attribute, amount: effect.worsen, permanent: true })));
	} else {
		const injuries = foundry.utils.deepClone(patient.system.injuries ?? []);
		const injury = injuries[subject.index];
		if (injury?.key === subject.injury) {
			const name = t(`spycraft.injuries.${injury.key}`);
			if (effect.shorten !== undefined) injury.missions = effect.shorten === "all" ? 0 : Math.max(0, injury.missions - effect.shorten);
			if (effect.lengthen) injury.missions += effect.lengthen;
			const healed = effect.shorten !== undefined && injury.missions <= 0;
			if (healed) await cureInjury(patient, subject.index);
			else await patient.update({ "system.injuries": injuries });
			if (healed) {
				lines.push(t("spycraft.medicine.injuryHealed", { injury: name }));
			} else if (effect.shorten !== undefined || effect.lengthen) {
				lines.push(t("spycraft.medicine.injuryTime", { injury: name, missions: injury.missions }));
			}
		}
	}
	// Every Surgery check leaves the patient sickened for days (p145).
	const days = await rollAmount("1d4 + 1", rolls);
	const hours = surgeryRecoveryHours(tier, days, cardOutcome(state).result - (state.dc ?? 0));
	await addStatus(patient, "sickened", { rounds: hours * 600 });
	lines.push(t("spycraft.medicine.recovering", { hours }));
	await postResult(patient, reportTitle("surgery", patient), lines, rolls);
}

/**
 * Take stress away, and improve the stress condition a grade when it falls below the condition's threshold (p145).
 * @param {Actor} actor
 * @param {{formula: string, min: number}} recover
 * @param {Roll[]} rolls
 * @param {boolean} improve Therapy improves the condition; R&R doesn't say so.
 * @returns {Promise<string[]>}
 */
async function recoverStress(actor, recover, rolls, improve) {
	const amount = Math.max(recover.min, await rollAmount(recover.formula, rolls));
	const before = actor.system.stress ?? 0;
	// Harassment's stress stays until 3 days pass without another Harassment check (p140).
	const stress = stressAfter(before, amount, heldStress(actor));
	await actor.update({ "system.stress": stress });
	const lines = [t("spycraft.rest.healed.stress", { amount: before - stress })];
	if (!improve) return lines;
	const now = stressRow(actor.statuses);
	const better = improvedStressRow(now, stress, actor.system.stressThreshold ?? actor.system.attributes?.wis?.value ?? 10);
	if (better !== now) {
		await removeStatuses(actor, stressRowStatuses(now));
		await addStatuses(actor, stressRowStatuses(better));
		lines.push(t("spycraft.medicine.calmer", { condition: better === "none" ? t("spycraft.medicine.noCondition") : t(`spycraft.conditions.${better}`) }));
	}
	return lines;
}

/** Therapy's stress or conditioning (p145). */
async function applyTherapy(message, state, tier) {
	const patient = patientOf(state);
	if (!patient) return;
	const healer = fromUuidSync(state.actor);
	const subject = state.apply.subject;
	const conditioning = subject.type !== "stress";
	const effect = therapyEffect(tier, { wisMod: healer?.system.attributes?.wis?.mod ?? 0, conditioning });
	const rolls = [];
	const lines = [];
	if (effect.recover) lines.push(...(await recoverStress(patient, effect.recover, rolls, true)));
	if (effect.episodes) lines.push(t("spycraft.medicine.episodes", { count: effect.episodes, kind: t(`spycraft.medicine.conditioning.${subject.type}`) }));
	// A recorded episode comes off the patient's record, and a second on a critical success (p145; M116).
	if (effect.episodes && subject.episode) {
		const { left, cleared } = clearedEpisodes(episodesOf(patient), subject.episode, effect.episodes);
		if (cleared.length) {
			await patient.setFlag(SYSTEM_ID, CONDITIONING_FLAG, left);
			lines.push(...cleared.map((entry) => t("spycraft.medicine.episodeCleared", {
				name: patient.name, kind: t(`spycraft.medicine.conditioning.${entry.kind}`), source: entry.source || "—"
			})));
		}
	}
	if (effect.harm) lines.push(await harmPatient(patient, "therapy", { stress: effect.harm }, rolls));
	await postResult(patient, reportTitle("therapy", patient), lines, rolls);
}

/** R&R's stress (p151). */
async function applyRAndR(message, state, tier) {
	const patient = patientOf(state);
	if (!patient) return;
	const effect = rAndREffect(tier);
	const rolls = [];
	const lines = [];
	if (effect.recover) lines.push(...(await recoverStress(patient, effect.recover, rolls, false)));
	if (effect.harm) lines.push(await harmPatient(patient, "rAndR", { stress: effect.harm }, rolls));
	await postResult(patient, reportTitle("rAndR", patient), lines, rolls);
}

/** Treatment's healing rate, or its fight with a disease (p145). */
async function applyTreatment(message, state, tier) {
	const patient = patientOf(state);
	if (!patient) return;
	const subject = state.apply.subject;
	const rolls = [];
	const lines = [];
	if (subject.type === "disease") return applyContagion(state, patient, tier, "treatment");
	const effect = treatmentEffect(tier);
	if (effect.rate !== undefined) {
		await saveMedicine(patient, { ...medicineOf(patient), treated: { day: gameDay(game.time.worldTime), rate: effect.rate } });
		lines.push(t(effect.rate ? "spycraft.medicine.rateToday" : "spycraft.medicine.noHealingToday", { rate: effect.rate }));
	}
	if (effect.harm) lines.push(await harmPatient(patient, "treatment", { lethal: effect.harm }, rolls));
	await postResult(patient, reportTitle("treatment", patient), lines, rolls);
}

/** Called during init. */
export function registerMedicine() {
	// On a construct, First Aid and Surgery asked for by name are Mechanics checks from the start, needing no medical kit.
	for (const key of ["medicine.firstAid", "medicine.surgery"]) {
		registerCheckInstead(key, async (actor, { patient }) => (patient?.system?.construct ? repairCheck(actor, key) : undefined));
	}
	registerCheckSituation("medicine.firstAid", firstAidSituation);
	registerCheckSituation("medicine.stabilize", stabilizeSituation);
	registerCheckSituation("medicine.surgery", surgerySituation);
	registerCheckSituation("medicine.therapy", therapySituation);
	registerCheckSituation("medicine.treatment", treatmentSituation);
	registerCheckSituation("resolve.rAndR", rAndRSituation);
	registerCheckDialogPart(R_AND_R_BOX);
	registerResult("firstAid", { label: "spycraft.medicine.apply.firstAid", run: applyFirstAid });
	registerResult("stabilize", { label: "spycraft.medicine.apply.stabilize", run: applyStabilize });
	registerResult("surgery", { label: "spycraft.medicine.apply.surgery", run: applySurgery });
	registerResult("therapy", { label: "spycraft.medicine.apply.therapy", run: applyTherapy });
	registerResult("rAndR", { label: "spycraft.medicine.apply.rAndR", run: applyRAndR });
	registerResult("treatment", { label: "spycraft.medicine.apply.treatment", run: applyTreatment });
	Hooks.on("createChatMessage", (message) => recordAttempt(message).catch((error) => console.error(error)));
}
