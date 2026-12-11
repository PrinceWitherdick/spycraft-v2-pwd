import { money, t } from "../i18n.js";
import {
	FORECAST,
	HOTWIRE,
	MAX_POWER_RATING,
	canvassStatements,
	detectSearchAnswer,
	detectSearchDc,
	hotwireOutcome,
	installationOutcome,
	researchClues,
	trainingTerms
} from "../rules/check-dcs.js";
import { cardOutcome } from "../rules/check-card.js";
import { missionCards } from "./check-fields.js";
import { projectInvestment } from "../rules/check-fields.js";
import { cardReading } from "../rules/dc-tables.js";
import { ENTRY_QUALITIES, NPC_QUALITIES, qualityRestriction } from "../rules/npc-qualities.js";
import { SYSTEM_ID } from "../system-id.js";
import { recordCash } from "./cash.js";
import { succeeded } from "../rules/check-card.js";
import { checksFor } from "../rules/checks-table.js";
import { askNumber, chooseItem, chooseOption, registerCheckSituation } from "./check.js";
import { actorRef, patientOf, postResult, refuse, registerResult } from "./check-results.js";
import { brokenUpdate, complexityParts } from "./repair.js";
import { actorsInPlay } from "./scene.js";
import { vehicleAboard } from "./vehicle-qualities.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * Checks whose DC comes from what they're aimed at (module/rules/check-dcs.js): Detect Search by the squares or
 * characters inspected (p139), Forecast Weather at 20 (p168), Hotwire against a vehicle's Complexity (p159),
 * Installation against a security device's (p159–160), and Animal Training against the animal's Training DC
 * (p167–168, p447), whose Apply teaches it a trained quality.
 *
 * Flags: a vehicle's `hotwire` (a damaged ignition, and who's barred from it); an animal's `untrainable`; a
 * forecaster's `forecastError` (the world time until which their Survival checks err more).
 */

const HOTWIRE_FLAG = "hotwire";
const UNTRAINABLE_FLAG = "untrainable";
const FORECAST_FLAG = "forecastError";

/* -------------------------------------------- */
/*  Detect Search and Forecast Weather           */
/* -------------------------------------------- */

/**
 * Detect Search (p139): how many squares or characters, for the DC. Aimed at a character, the GC's Apply reads the
 * earlier Search/Perception checks aimed at them this mission and whispers what the check tells (M116).
 */
async function detectSearchSituation(actor, { aimedAt = null } = {}) {
	const count = await askNumber({ title: t("spycraft.detectSearch.title"), label: t("spycraft.detectSearch.count"), value: 1, min: 1 });
	if (count === null) return false;
	const person = aimedAt && aimedAt !== actor ? aimedAt : null;
	return {
		dc: detectSearchDc(count), reason: t("spycraft.detectSearch.reason", { count }),
		...(person ? { state: { apply: { kind: "detectSearch", by: "gm", patient: actorRef(person), at: game.time.worldTime } } } : {})
	};
}

/**
 * What a Detect Search check aimed at a character tells (p139; M116): whether they were searched, the latest search
 * only, and on a critical success how long ago. An error gives the wrong answer. Whispered to the GC.
 */
async function applyDetectSearch(message, state, tier) {
	const person = patientOf(state);
	if (!person) return;
	const now = Number.isFinite(state.apply.at) ? state.apply.at : game.time.worldTime;
	// Searches of them: Perception checks aimed at them, a frisk among them, before this check (p158).
	const searches = missionCards(null, (card) => card.skill === "search" && card.check === "perception" && card.target?.uuid === person.uuid
		&& Number.isFinite(card.rolledAt));
	const answer = detectSearchAnswer(tier, { searches: searches.map((card) => card.rolledAt), now });
	const data = { name: fromUuidSync(state.actor)?.name ?? "", target: person.name };
	const lines = [];
	if (!answer) lines.push(t("spycraft.detectSearch.nothing", data));
	else {
		lines.push(t(answer.searched ? "spycraft.detectSearch.searched" : "spycraft.detectSearch.unsearched", data));
		if (answer.since) lines.push(t(`spycraft.detectSearch.since.${answer.since.unit}`, { ...data, count: answer.since.count }));
		if (tier === "error" || tier === "criticalFailure") lines.push(t("spycraft.detectSearch.wrong", data));
		const latest = searches.filter((card) => card.rolledAt === answer.latest).at(-1);
		if (latest) lines.push(t("spycraft.detectSearch.latest", { ...data, by: fromUuidSync(latest.actor)?.name ?? "" }));
	}
	await postResult(person, t("spycraft.detectSearch.cardTitle", data), lines, [], { mode: "gm" });
}

/** Canvass Area and Research leave their findings for the GC's Apply (p138–140; M116). */
const findingsSituation = (check) => async () => ({ state: { apply: { kind: "findings", by: "gm", check } } });

/**
 * How much a Canvass Area or Research check learns (p138–140; M116): the statements or clues the GC gives, whispered.
 */
async function applyFindings(message, state, tier) {
	const roller = fromUuidSync(state.actor);
	const name = roller?.name ?? "";
	const outcome = cardOutcome(state);
	let line;
	const lines = [];
	if (state.apply.check === "canvassArea") {
		// The money dedicated to the canvass is spent whatever it turns up (Table 2.32, p138; M140), as a Black Market
		// search's is (p165). Only agents' money is tracked.
		const cost = cardReading(state, "canvassArea")?.cost ?? 0;
		if (cost && roller?.type === "agent") {
			const paid = await recordCash(roller, -cost, t("spycraft.findings.ledger"));
			lines.push(t(paid ? "spycraft.findings.paid" : "spycraft.findings.unpaid", { name, cost: money(cost) }));
		}
		const found = canvassStatements(tier, { result: outcome.result, dc: state.dc });
		line = found.all ? t("spycraft.findings.canvassAll", { name }) : t("spycraft.findings.canvass", { name, count: found.count });
	} else {
		const found = researchClues(tier, { dice: state.threatDice ?? 0 });
		line = found.inaccurate ? t("spycraft.findings.researchWrong", { name, count: found.inaccurate }) : t("spycraft.findings.research", { name, count: found.count });
	}
	await postResult(roller, t(`spycraft.findings.title.${state.apply.check}`, { name }), [...lines, line], [], { mode: "gm" });
}

/** Forecast Weather (p168): DC 20. Its critical failure is applied from the card. */
async function forecastSituation(actor) {
	return { dc: FORECAST.dc, state: { apply: { kind: "forecast", by: "owner", onFailure: true, patient: actorRef(actor) } } };
}

/** A critical failure plans poorly: 2 more error range on every Survival check for 24 hours (p168). */
async function applyForecast(message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	// A failure tells nothing; an error or critical failure predicts wrongly, which the GC plays out.
	const lines = [t(tier === "failure" ? "spycraft.forecast.none" : "spycraft.forecast.wrong", { name: actor.name })];
	if (tier === "criticalFailure") {
		await actor.setFlag(SYSTEM_ID, FORECAST_FLAG, game.time.worldTime + FORECAST.criticalHours * 3600);
		lines.push(t("spycraft.forecast.poorPlans", { name: actor.name, error: FORECAST.criticalError, hours: FORECAST.criticalHours }));
	}
	await postResult(actor, t("spycraft.forecast.title", { name: actor.name }), lines);
}

/** Every Survival check while a bad forecast's plans hold (p168). */
async function forecastErrorSituation(actor) {
	const until = Number(actor.getFlag(SYSTEM_ID, FORECAST_FLAG)) || 0;
	if (game.time.worldTime >= until) return null;
	return { error: FORECAST.criticalError, reason: t("spycraft.forecast.line", { error: FORECAST.criticalError }) };
}

/* -------------------------------------------- */
/*  Hotwire (p159)                               */
/* -------------------------------------------- */

/**
 * @param {Actor} vehicle
 * @returns {{damaged: boolean, barred: string[]}}
 */
const hotwireOf = (vehicle) => ({ damaged: false, barred: [], ...(vehicle.getFlag(SYSTEM_ID, HOTWIRE_FLAG) ?? {}) });

/**
 * The vehicle a Hotwire check is on: the one targeted, the one the character is in, or one picked from the scene's.
 * @param {Actor} actor
 * @param {Actor|null} aimedAt
 * @returns {Promise<Actor|null|false>} False when the picker was closed.
 */
async function hotwireTarget(actor, aimedAt) {
	if (aimedAt?.type === "vehicle") return aimedAt;
	const aboard = vehicleAboard(actor)?.vehicle;
	if (aboard) return aboard;
	const vehicles = actorsInPlay({ type: "vehicle" });
	if (!vehicles.length) return null;
	if (vehicles.length === 1) return vehicles[0];
	const choice = await chooseOption({
		title: t("spycraft.hotwire.title"), label: t("spycraft.hotwire.vehicle"),
		options: vehicles.map((vehicle) => ({ value: vehicle.uuid, label: vehicle.name }))
	});
	return choice ? fromUuidSync(choice) : false;
}

/** Hotwire (p159): the vehicle's Complexity, 10 more for a damaged ignition; not once a critical failure bars it. */
async function hotwireSituation(actor, { aimedAt }) {
	const vehicle = await hotwireTarget(actor, aimedAt);
	if (vehicle === false) return false;
	if (!vehicle) return null;
	const record = hotwireOf(vehicle);
	if (record.barred.includes(actor.uuid)) return refuse("spycraft.hotwire.barred", { name: actor.name, vehicle: vehicle.name });
	const lines = [t("spycraft.hotwire.reason", { vehicle: vehicle.name, complexity: vehicle.system.complexity || "—" })];
	if (record.damaged) lines.push(t("spycraft.hotwire.damagedLine", { dc: HOTWIRE.damagedDc, minutes: HOTWIRE.damagedMinutes }));
	return {
		...complexityParts(vehicle.system.complexity),
		...(record.damaged ? { addedDc: HOTWIRE.damagedDc } : {}),
		reason: lines.join(" · "),
		state: { apply: { kind: "hotwire", by: vehicle.isOwner ? "owner" : "gm", vehicle: vehicle.uuid, patient: actorRef(actor) } }
	};
}

/** Start the vehicle, damage its ignition, or bar the hotwirer from it (p159). */
async function applyHotwire(message, state, tier) {
	const actor = patientOf(state);
	const vehicle = fromUuidSync(state.apply.vehicle ?? "");
	if (!actor || !vehicle) return;
	const record = hotwireOf(vehicle);
	const outcome = hotwireOutcome(tier);
	const next = {
		...record,
		...(outcome.damaged !== null ? { damaged: outcome.damaged } : {}),
		...(outcome.barred ? { barred: [...new Set([...record.barred, actor.uuid])] } : {})
	};
	if (!deepEquals(next, record)) await vehicle.setFlag(SYSTEM_ID, HOTWIRE_FLAG, next);
	const lines = [];
	if (outcome.started) {
		lines.push(t("spycraft.hotwire.started", { name: actor.name, vehicle: vehicle.name }));
		if (tier !== "success") lines.push(t(`spycraft.hotwire.faster.${tier}`));
	} else if (outcome.barred) lines.push(t("spycraft.hotwire.barredNow", { name: actor.name, vehicle: vehicle.name }));
	else if (outcome.damaged) lines.push(t("spycraft.hotwire.damaged", { vehicle: vehicle.name, dc: HOTWIRE.damagedDc }));
	else lines.push(t("spycraft.hotwire.notStarted", { vehicle: vehicle.name }));
	if (outcome.alarm) lines.push(t("spycraft.hotwire.alarm"));
	await postResult(actor, t("spycraft.hotwire.cardTitle", { vehicle: vehicle.name }), lines);
}

/* -------------------------------------------- */
/*  Installation (p159–160)                      */
/* -------------------------------------------- */

/** Installation: one of the character's own security devices, at its Complexity. */
async function installationSituation(actor) {
	const items = actor.items.filter((item) => item.type === "gear" && item.system.category === "S");
	if (!items.length) return null;
	const item = await chooseItem({ title: t("spycraft.installation.title"), label: t("spycraft.installation.device"), items, actor });
	if (!item) return false;
	return {
		...complexityParts(item.system.complexity),
		reason: t("spycraft.installation.reason", { item: item.name, complexity: item.system.complexity || "—" }),
		state: { apply: { kind: "installation", by: "owner", item: item.uuid, patient: actorRef(actor) } }
	};
}

/** Installed, upgraded, more money, or faulty and broken (p159–160). */
async function applyInstallation(message, state, tier) {
	const actor = patientOf(state);
	const item = state.apply.item ? await fromUuid(state.apply.item) : null;
	if (!actor || !item) return;
	const project = state.investment;
	const invested = project ? projectInvestment({ dc: project.base ?? state.dcTyped ?? state.dc, level: project.level, size: project.size })?.cost ?? 0 : 0;
	const outcome = installationOutcome(tier, { invested, errorDice: state.errorDice ?? 0 });
	const lines = [t(outcome.installed ? "spycraft.installation.installed" : "spycraft.installation.notInstalled", { name: actor.name, item: item.name })];
	if (outcome.power) {
		const power = Math.min(MAX_POWER_RATING, (Number(item.system.powerRating) || 0) + outcome.power);
		await item.update({ "system.powerRating": String(power) });
		lines.push(t("spycraft.installation.power", { item: item.name, power }));
	}
	if (outcome.extraCost) {
		const paid = await recordCash(actor, -outcome.extraCost, t("spycraft.installation.ledger", { item: item.name }));
		lines.push(t(paid ? "spycraft.installation.extraPaid" : "spycraft.installation.extraOwed", { cost: money(outcome.extraCost) }));
	}
	if (tier === "criticalFailure") {
		await item.update({
			...brokenUpdate(item),
			...(outcome.fault ? { "system.fault": { ...(item.system.fault ?? {}), error: Math.max(item.system.fault?.error ?? 0, outcome.fault) } } : {})
		});
		lines.push(t("spycraft.installation.broken", { item: item.name, error: outcome.fault }));
	}
	await postResult(actor, t("spycraft.installation.cardTitle", { item: item.name }), lines);
}

/* -------------------------------------------- */
/*  Animal Training (p167–168, p447)             */
/* -------------------------------------------- */

/** The trained qualities an animal may still learn (p448–453). */
function learnable(animal) {
	const keys = new Set(animal.system.qualities.map((entry) => entry.key));
	return ENTRY_QUALITIES.filter((key) => NPC_QUALITIES[key].trained && !keys.has(key) && !qualityRestriction(key, { category: "animal", keys }));
}

/** Animal Training: the targeted animal's Training DC, 2 more error range for a wild one; not an untrainable one. */
async function animalTrainingSituation(actor, { aimedAt }) {
	if (!aimedAt?.system?.animal) return null;
	if (aimedAt.getFlag(SYSTEM_ID, UNTRAINABLE_FLAG)) return refuse("spycraft.animalTraining.untrainable", { name: aimedAt.name });
	// Wild: no trained quality yet (p167).
	const wild = !aimedAt.system.trained;
	const terms = trainingTerms({ wild });
	return {
		dc: aimedAt.system.trainingDc,
		error: terms.error,
		reason: t(wild ? "spycraft.animalTraining.wild" : "spycraft.animalTraining.domesticated", { name: aimedAt.name, weeks: terms.weeks }),
		state: { apply: { kind: "animalTraining", by: "gm", patient: actorRef(aimedAt), trainer: actorRef(actor) } }
	};
}

/** After a success, the trained quality the animal learns, of those it has yet to (p168). */
async function askAnimalTraining(message, state, tier) {
	const animal = fromUuidSync(state.apply.patient?.uuid ?? "");
	if (!animal || !succeeded(tier)) return { key: null };
	const options = learnable(animal).map((key) => ({ value: key, label: t(`spycraft.npc.qualityNames.${key}`) }));
	if (!options.length) return { key: null };
	const key = await chooseOption({ title: t("spycraft.animalTraining.title", { name: animal.name }), label: t("spycraft.animalTraining.quality"), options });
	return key ? { key } : null;
}

/** Teach the animal a trained quality, or leave it untrainable after a critical failure (p168). */
async function applyAnimalTraining(message, state, tier, { key }) {
	const animal = patientOf(state);
	if (!animal) return;
	const lines = [];
	if (succeeded(tier)) {
		if (!key) return postResult(animal, t("spycraft.animalTraining.cardTitle", { name: animal.name }), [t("spycraft.animalTraining.nothingLeft", { name: animal.name })]);
		await animal.update({ "system.qualities": [...animal.system.qualities, { key, rank: 1, choice: "" }] });
		const weeks = trainingTerms({ wild: false, tier }).weeks;
		lines.push(t("spycraft.animalTraining.learned", { name: animal.name, quality: t(`spycraft.npc.qualityNames.${key}`), weeks }));
	} else if (tier === "criticalFailure") {
		await animal.setFlag(SYSTEM_ID, UNTRAINABLE_FLAG, true);
		lines.push(t("spycraft.animalTraining.never", { name: animal.name }));
	} else lines.push(t("spycraft.animalTraining.notLearned", { name: animal.name }));
	await postResult(animal, t("spycraft.animalTraining.cardTitle", { name: animal.name }), lines);
}

/** Called during init. */
export function registerCheckDcs() {
	registerCheckSituation("investigation.detectSearch", detectSearchSituation);
	registerCheckSituation("survival.forecastWeather", forecastSituation);
	registerCheckSituation("security.hotwire", hotwireSituation);
	registerCheckSituation("security.installation", installationSituation);
	registerCheckSituation("survival.animalTraining", animalTrainingSituation);
	registerResult("forecast", { label: "spycraft.forecast.apply", run: applyForecast });
	registerResult("detectSearch", { label: "spycraft.detectSearch.apply", run: applyDetectSearch });
	registerResult("findings", { label: "spycraft.findings.apply", run: applyFindings });
	for (const check of ["canvassArea", "research"]) registerCheckSituation(`investigation.${check}`, findingsSituation(check));
	registerResult("hotwire", { label: "spycraft.hotwire.apply", run: applyHotwire });
	registerResult("installation", { label: "spycraft.installation.apply", run: applyInstallation });
	registerResult("animalTraining", { label: "spycraft.animalTraining.apply", ask: askAnimalTraining, run: applyAnimalTraining });
	// A bad forecast's plans weigh on every Survival check (p168).
	for (const row of checksFor("survival")) registerCheckSituation(`survival.${row.key}`, forecastErrorSituation, { everyRoll: true, quick: true });
}
