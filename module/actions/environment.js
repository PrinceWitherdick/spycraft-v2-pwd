import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { settleCheckOnce } from "../chat/check-card.js";
import { t, unitText, warn } from "../i18n.js";
import { EXPOSURE_MEDIUMS, EXPOSURE_SURVIVAL, exposureInterval, nextExposure } from "../rules/attribute-damage.js";
import { VACUUM } from "../rules/areas.js";
import { LONG_SWIM, swimFatigueDue, treadSavesDue } from "../rules/athletics.js";
import { cardOutcome } from "../rules/check-card.js";
import { DEPTH, ascentSeconds, bendsFrom, depthShielded, diveAt, euphoriaDue, euphoriaSeconds, pressureSavesDue } from "../rules/diving.js";
import { SHOTS, stimulantCrashDue, stimulantShot } from "../rules/field-gear.js";
import { restfulSleep } from "../rules/needs.js";
import { TIME_UNITS } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { escapeExposure } from "./attribute-damage.js";
import { formDialog, num } from "./check.js";
import { registerResult } from "./check-results.js";
import { addStatus, gainConditionOn, removeStatuses } from "./conditions.js";
import { applyDamage, isCharacter, registerSaveConsequence } from "./damage.js";
import { chosenActors } from "./events.js";
import { giveBends, hazardSave, startDrowning, startVacuum } from "./hazards.js";
import { registerRestPart } from "./rest.js";
import { onClockTick } from "./scene.js";
import { HAZARD_AGAINST } from "../rules/known-boxes.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * The environment on the clock (M115), as the needs tracker keeps sleep, food and water: the active GC's client acts
 * as the game clock moves, from flags on each character.
 * - `environment`: cold or heat the character is exposed to (p336, p340): its kind, what carries it, the temperature
 *   and the GC's damage dice. Each dose comes at the interval the temperature sets, through applyDamage, whose subdual
 *   save, fatigue and attribute point already follow cold and heat; a card offers the increment's Survival check.
 * - `swim`: a long swim or treading water (p120), from when the swimming or treading status began: the Swim checks
 *   against tiring, and treading water's Fortitude saves past Con hours.
 * - `dive`: a diver's depth (p351–352): pressure saves each minute at 100 ft. or deeper, euphoria after an hour below
 *   50 ft., and the bends for coming up faster than a long, deep dive allows (the card's Ascend).
 * - `shots`: antibiotic, antivenin and stimulant shots (p285): when each wears off, and the stimulant's crash after.
 * Vacuum (p342) is a round's harm and lives with acid and burning (module/actions/hazards.js); the Hazards tool starts
 * it, and the rest here, on the tokens the GC has selected.
 */

/** Actor flags. */
const EXPOSURE_FLAG = "environment";
const SWIM_FLAG = "swim";
const DIVE_FLAG = "dive";
const SHOTS_FLAG = "shots";
/** Actor flag: when a diver's euphoria wears off, on the game clock. */
const EUPHORIC_FLAG = "euphoricUntil";

/** Chat flag on an environment card: whose it is and what it offers. */
const CARD_FLAG = "environmentCard";

/** Chat flag: the card's own check has been settled (the Survival check's doubling). */
const SETTLED_FLAG = "environmentSettled";

/** The most doses one clock tick deals any character, so a long jump of the clock can't run away. */
const MOST_DOSES = 100;

/** @param {Actor} actor @param {string} flag @returns {object|null} */
const flagOf = (actor, flag) => actor?.getFlag(SYSTEM_ID, flag) ?? null;

/**
 * Whether a character is still in the cold or heat (p336, p340), which keeps the fatigue it gave them through any rest
 * (module/actions/recovery.js; M142).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const inExposure = (actor) => ["cold", "heat"].includes(flagOf(actor, EXPOSURE_FLAG)?.kind);

/**
 * The heat a character is exposed to, in °F, or null when they're in none (p340). A day's fluids double over 90°F
 * (p351; module/actions/needs.js).
 * @param {Actor} actor
 * @returns {number|null}
 */
export function heatOf(actor) {
	const exposure = flagOf(actor, EXPOSURE_FLAG);
	return exposure?.kind === "heat" && Number.isFinite(Number(exposure.degrees)) ? Number(exposure.degrees) : null;
}

/**
 * Fortitude saves come due against a hazard (module/actions/hazards.js hazardSave): a special character's on cards,
 * whose Apply the GC settles through the save consequence; a standard NPC's rolled at once, a failure carried out by
 * the same consequence's registered handler.
 * @param {Actor} actor
 * @param {{dc: number}[]} saves
 * @param {object} options
 * @param {string} options.reason
 * @param {(save: object) => object} options.consequence The consequence a save carries.
 * @param {boolean} [options.stopOnFail=false] A rolled failure ends the run (no more saves are owed).
 * @param {string|string[]} [options.against] What the saves are against, for the rules that read it (Rough Living's
 *   underwater dangers, p45; M151).
 * @returns {Promise<{lines: string[], rolls: Roll[]}>} The rolled saves' failures' lines, and the rolls, saves included.
 */
async function hazardSaves(actor, saves, { reason, consequence, stopOnFail = false, against = "" }) {
	const lines = [];
	const rolls = [];
	for (const save of saves) {
		const result = await hazardSave(actor, "fortitude", { dc: save.dc, reason, against, consequence: consequence(save) });
		if (result.onCard) continue;
		rolls.push(result.roll, ...result.rolls);
		lines.push(...result.lines);
		if (!result.success && stopOnFail) break;
	}
	return { lines, rolls };
}

/**
 * Post an environment card for a character, with the buttons it offers (activateCard).
 * @param {Actor} actor
 * @param {string} title
 * @param {string[]} lines
 * @param {object} [offer] What the card offers: `kind` ("exposure", "swim", "dive"), and what that needs.
 * @param {Roll[]} [rolls]
 */
async function postEnvironmentCard(actor, title, lines, offer = null, rolls = []) {
	if (!lines.length) return;
	const content = await renderCard("round-summary", { title, lines });
	await postCard(actor, content, { rolls, flags: offer ? { [CARD_FLAG]: { actor: actor.uuid, ...offer } } : {} });
}

/* -------------------------------------------- */
/*  Cold and heat (p336, p340)                   */
/* -------------------------------------------- */

/**
 * A character's exposure to cold or heat as stored.
 * @typedef {object} Exposure
 * @property {"cold"|"heat"} kind
 * @property {"air"|"liquid"} medium
 * @property {number} degrees °F.
 * @property {string} dice The damage each dose, the GC's.
 * @property {number} last  When the last dose came (or the exposure began).
 * @property {number} next  When the next comes.
 * @property {number} doses Doses so far; the Survival check is one per increment, read against it.
 * @property {number} [checked] The dose count the last Survival check was made at.
 */

/**
 * Whether a character's saves against an exposure come half as often (Firefighter Training against heat, p208).
 * @param {Actor} actor
 * @param {string} kind
 * @returns {boolean}
 */
const slowerFor = (actor, kind) => (actor.system.featEffects?.exposureHalfOften ?? []).includes(kind);

/**
 * Expose characters to cold or heat (p336, p340): the first dose comes one interval from now.
 * @param {Actor[]} actors
 * @param {{kind: "cold"|"heat", medium: "air"|"liquid", degrees: number, dice: string}} exposure
 */
export async function startExposure(actors, { kind, medium, degrees, dice }) {
	const now = game.time.worldTime;
	for (const actor of actors) {
		const every = exposureInterval(kind, medium, degrees);
		if (!every) {
			warn("spycraft.environment.exposure.tooMild", { name: actor.name, degrees });
			continue;
		}
		const exposure = { kind, medium, degrees, dice, last: now, next: nextExposure(now, every, { slower: slowerFor(actor, kind) }), doses: 0 };
		await actor.setFlag(SYSTEM_ID, EXPOSURE_FLAG, exposure);
		await postEnvironmentCard(actor, t(`spycraft.environment.exposure.title.${kind}`), [t("spycraft.environment.exposure.started", {
			// Firefighter Training's doses come half as often, and the card says so (p208; F-102).
			name: actor.name, degrees, medium: t(`spycraft.environment.exposure.mediums.${medium}`), every: intervalLabel(nextExposure(0, every, { slower: slowerFor(actor, kind) })), dice
		})], { kind: "exposure" });
	}
}

/**
 * An interval in words: "every hour", "every 10 minutes", "every round".
 * @param {number} seconds
 * @returns {string}
 */
function intervalLabel(seconds) {
	const unit = ["hour", "minute", "round"].find((key) => seconds % TIME_UNITS[key] === 0) ?? "round";
	const count = seconds / TIME_UNITS[unit];
	return t("spycraft.environment.every", { time: count === 1 ? t(`spycraft.building.unitOne.${unit}`) : unitText(count, unit) });
}

/**
 * The character escapes the cold or heat (p336, p340): the doses stop, and its fatigue and attribute damage may heal.
 * @param {Actor} actor
 */
export async function endExposure(actor) {
	if (!flagOf(actor, EXPOSURE_FLAG)) return;
	await actor.unsetFlag(SYSTEM_ID, EXPOSURE_FLAG);
	await escapeExposure(actor);
	await postNote(actor, t("spycraft.environment.exposure.escaped", { name: actor.name }));
}

/**
 * As the clock moves, each dose of cold or heat that has come due (p336, p340), then one card for them all, offering
 * the new increment's Survival check. The doses are dealt without a damage report each: the card gives their total and
 * the conditions they brought, and the saves they call for (the subdual save, an attribute point) still come as their
 * own cards.
 * @param {Actor} actor
 * @param {number} now
 */
async function tickExposure(actor, now) {
	const exposure = flagOf(actor, EXPOSURE_FLAG);
	if (!exposure) return;
	const every = exposureInterval(exposure.kind, exposure.medium, exposure.degrees);
	if (!every || exposure.next > now) return;
	const slower = slowerFor(actor, exposure.kind);
	// The doses go on the one card: each dose's report kept there, once per distinct line.
	const report = { lines: [], rolls: [] };
	const rolls = [];
	let total = 0;
	let doses = 0;
	while (exposure.next <= now && doses < MOST_DOSES) {
		const roll = await new Roll(exposure.dice || "1d6").evaluate();
		rolls.push(roll);
		await applyDamage(actor, { amounts: [roll.total], types: [exposure.kind], reason: t(`spycraft.environment.exposure.title.${exposure.kind}`), silent: true, report });
		total += roll.total;
		doses += 1;
		exposure.last = exposure.next;
		exposure.next = nextExposure(exposure.last, every, { slower });
	}
	exposure.doses += doses;
	const lines = [
		t("spycraft.environment.exposure.dose", { name: actor.name, damage: total, doses, type: t(`spycraft.damageTypes.${exposure.kind}`) }),
		...new Set(report.lines)
	];
	// The doses dealt may have ended them, or the GC may have taken the flag off meanwhile: the card offers nothing then.
	const still = Boolean(flagOf(actor, EXPOSURE_FLAG));
	if (still) await actor.setFlag(SYSTEM_ID, EXPOSURE_FLAG, exposure);
	await postEnvironmentCard(actor, t(`spycraft.environment.exposure.title.${exposure.kind}`), lines, still ? { kind: "exposure" } : null, [...rolls, ...report.rolls]);
}

/**
 * Whether a character may make this increment's Survival check (p336, p340): not fatigued, and not made already.
 * @param {Actor} actor
 * @returns {boolean}
 */
function survivalOpen(actor) {
	const exposure = flagOf(actor, EXPOSURE_FLAG);
	return Boolean(exposure) && exposure.checked !== exposure.doses && !actor.statuses.has("fatigued") && !actor.statuses.has("exhausted");
}

/**
 * Make this increment's Survival check (p336, p340): DC 20, never retried; a success doubles the time to the next dose.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
async function rollSurvival(actor) {
	if (!survivalOpen(actor)) return warn("spycraft.environment.exposure.noCheck", { name: actor.name });
	const exposure = flagOf(actor, EXPOSURE_FLAG);
	await actor.setFlag(SYSTEM_ID, EXPOSURE_FLAG, { ...exposure, checked: exposure.doses });
	const { rollSkillCheck } = await import("./check.js");
	return rollSkillCheck(actor, "survival", {
		check: "", attribute: "wis", dc: EXPOSURE_SURVIVAL.dc, fresh: true,
		cardExtra: { reason: t("spycraft.environment.exposure.survivalReason"), exposureSurvival: { actor: actor.uuid, doses: exposure.doses } }
	});
}

/**
 * A Survival check against the cold or heat that succeeds (a boost may make it one later): the next dose waits twice
 * as long. The active GC, through settleCheckOnce.
 * @param {ChatMessage} _message
 * @param {object} state
 */
async function settleSurvival(_message, state) {
	const actor = fromUuidSync(state.exposureSurvival.actor);
	const exposure = flagOf(actor, EXPOSURE_FLAG);
	if (!exposure || exposure.doses !== state.exposureSurvival.doses) return;
	const every = exposureInterval(exposure.kind, exposure.medium, exposure.degrees);
	if (!every) return;
	exposure.next = nextExposure(exposure.last, every, { survived: true, slower: slowerFor(actor, exposure.kind) });
	await actor.setFlag(SYSTEM_ID, EXPOSURE_FLAG, exposure);
	await postNote(actor, t("spycraft.environment.exposure.survived", { name: actor.name }));
}

/* -------------------------------------------- */
/*  Treading water and long swims (p120)         */
/* -------------------------------------------- */

/** The statuses of a character in the water, and the mode each is, treading water first. */
const SWIM_MODES = Object.freeze({ treading: "tread", swimming: "swim" });

/**
 * The swim a character's statuses say they're on: treading water over swimming.
 * @param {Actor} actor
 * @returns {"swim"|"tread"|null}
 */
const swimMode = (actor) => Object.entries(SWIM_MODES).find(([status]) => actor.statuses.has(status))?.[1] ?? null;

/**
 * The swimming or treading status came or went: the swim's record starts over as the mode changes, and goes once out
 * of the water. The active GC.
 * @param {ActiveEffect} effect
 */
async function followSwim(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || ![...(effect.statuses ?? [])].some((id) => id in SWIM_MODES)) return;
	const mode = swimMode(actor);
	const record = flagOf(actor, SWIM_FLAG);
	if (!mode) {
		if (record) await actor.unsetFlag(SYSTEM_ID, SWIM_FLAG);
		return;
	}
	if (record?.mode === mode) return;
	const now = game.time.worldTime;
	await actor.setFlag(SYSTEM_ID, SWIM_FLAG, { mode, since: now, checks: 0, saves: 0 });
}

/**
 * As the clock moves, a long swim's Swim checks and treading water's Fortitude saves (p120).
 * @param {Actor} actor
 * @param {number} now
 */
async function tickSwim(actor, now) {
	const record = flagOf(actor, SWIM_FLAG);
	if (!record || !swimMode(actor)) return;
	const checks = swimFatigueDue(record, record.mode, now);
	const saves = record.mode === "tread" ? treadSavesDue(record, actor.system.attributes?.con?.value ?? 10, now) : [];
	if (!checks && !saves.length) return;
	await actor.setFlag(SYSTEM_ID, SWIM_FLAG, { ...record, checks: (record.checks ?? 0) + checks, saves: (record.saves ?? 0) + saves.length });
	if (checks) {
		await postEnvironmentCard(actor, t("spycraft.environment.swim.title"), [t(`spycraft.environment.swim.tiring.${record.mode}`, {
			name: actor.name, count: checks, dc: LONG_SWIM.checkDc, damage: LONG_SWIM.subdual
		})], { kind: "swim", checks });
	}
	const { lines } = await hazardSaves(actor, saves, {
		reason: t("spycraft.environment.swim.treadReason"), consequence: () => ({ type: "tread" }), stopOnFail: true
	});
	await postEnvironmentCard(actor, t("spycraft.environment.swim.title"), lines);
}

/**
 * A failed save to keep treading water (p120): the character begins to drown.
 * @param {Actor} actor
 * @param {object} _consequence
 * @param {{lines: string[]}} context
 */
async function resolveTread(actor, _consequence, { lines }) {
	lines.push(t("spycraft.environment.swim.sinks", { name: actor.name }), ...(await startDrowning(actor)));
}

/**
 * A long swim's Swim check (p120), DC 20; its card's Apply deals a failure's 1d4 subdual (tireSwimmer).
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
async function rollTiring(actor) {
	const { rollSkillCheck } = await import("./check.js");
	return rollSkillCheck(actor, "athletics", {
		check: "swim", dc: LONG_SWIM.checkDc, fresh: true,
		cardExtra: { reason: t("spycraft.environment.swim.tiringReason"), apply: { kind: "swimTiring", by: "gm" } }
	});
}

/**
 * A failed long-swim Swim check (p120): 1d4 subdual that damage reduction doesn't lessen. It heals only out of the
 * water, which is the GC's to keep.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function tireSwimmer(message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor || cardOutcome(state).success !== false) return;
	const roll = await new Roll(LONG_SWIM.subdual).evaluate();
	await applyDamage(actor, { amounts: [roll.total], types: ["subdual"], ignoreDr: true, reason: t("spycraft.environment.swim.tiringReason") });
}

/* -------------------------------------------- */
/*  Depth (p351–352)                             */
/* -------------------------------------------- */

/**
 * Send divers to a depth (p351–352): under the water, the dive starting now if it's new.
 * @param {Actor[]} actors
 * @param {number} depth Feet.
 */
export async function diveTo(actors, depth) {
	const now = game.time.worldTime;
	for (const actor of actors) {
		const dive = diveAt(flagOf(actor, DIVE_FLAG), depth, now);
		await actor.setFlag(SYSTEM_ID, DIVE_FLAG, dive);
		if (!actor.statuses.has("underwater")) await addStatus(actor, "underwater");
		await postEnvironmentCard(actor, t("spycraft.environment.dive.title"), [t("spycraft.environment.dive.depth", { name: actor.name, depth: dive.depth })], { kind: "dive" });
	}
}

/**
 * As the clock moves, a diver's pressure saves and euphoria (p352), and euphoria wearing off.
 * @param {Actor} actor
 * @param {number} now
 */
async function tickDive(actor, now) {
	const until = actor.getFlag(SYSTEM_ID, EUPHORIC_FLAG);
	if (Number.isFinite(until) && until <= now) {
		await actor.unsetFlag(SYSTEM_ID, EUPHORIC_FLAG);
		if (actor.statuses.has("euphoric")) await removeStatuses(actor, ["euphoric"]);
	}
	const dive = flagOf(actor, DIVE_FLAG);
	if (!dive) return;
	const lines = [];
	const due = pressureSavesDue(dive, now);
	// A diving hardsuit's wearer ignores the depth (p286): the minutes pass with no save and no euphoria.
	if (depthShielded(dive, actor.system.featEffects?.depthImmune)) {
		if (due.length) await actor.setFlag(SYSTEM_ID, DIVE_FLAG, { ...dive, pressure: { ...dive.pressure, counted: (dive.pressure.counted ?? 0) + due.length } });
		return;
	}
	if (euphoriaDue(dive, now)) {
		dive.euphoric = true;
		const seconds = euphoriaSeconds(dive.deepest);
		await actor.setFlag(SYSTEM_ID, EUPHORIC_FLAG, now + seconds);
		await addStatus(actor, "euphoric");
		lines.push(t("spycraft.environment.dive.euphoric", { name: actor.name, minutes: seconds / TIME_UNITS.minute, penalty: DEPTH.euphoria.penalty }));
	}
	if (due.length) dive.pressure = { ...dive.pressure, saves: (dive.pressure.saves ?? 0) + due.length, counted: (dive.pressure.counted ?? 0) + due.length };
	if (due.length || lines.length) await actor.setFlag(SYSTEM_ID, DIVE_FLAG, dive);
	const pressed = await hazardSaves(actor, due, {
		reason: t("spycraft.environment.dive.pressureReason", { depth: dive.depth }),
		consequence: (save) => ({ type: "pressure", damage: save.damage }),
		// The depth's pressure is an underwater danger (p45, p351; M151).
		against: HAZARD_AGAINST.underwater
	});
	await postEnvironmentCard(actor, t("spycraft.environment.dive.title"), [...lines, ...pressed.lines], { kind: "dive" }, pressed.rolls);
}

/**
 * A failed pressure save's subdual (p352): rolled at once, or from the save card's Apply.
 * @param {Actor} actor
 * @param {{damage: string}} consequence
 * @param {{lines: string[], rolls: Roll[]}} context
 */
async function resolvePressure(actor, consequence, { lines, rolls }) {
	const roll = await new Roll(consequence.damage).evaluate();
	rolls.push(roll);
	await applyDamage(actor, { amounts: [roll.total], types: ["subdual"], reason: t("spycraft.environment.dive.pressure") });
	lines.push(t("spycraft.environment.dive.squeezed", { name: actor.name, damage: roll.total }));
}

/**
 * Surface (p351): ask how long the ascent takes, offering what the dive calls for. Coming up faster than a long, deep
 * dive allows brings the bends. Either way the dive ends at the surface.
 * @param {Actor} actor
 */
async function ascend(actor) {
	const dive = flagOf(actor, DIVE_FLAG);
	if (!dive) return;
	const now = game.time.worldTime;
	// A diving hardsuit's wearer ignores the depth, the bends included (p286).
	const needed = depthShielded(dive, actor.system.featEffects?.depthImmune) ? 0 : ascentSeconds(dive, now);
	const { askNumber } = await import("./check.js");
	const minutes = await askNumber({
		title: t("spycraft.environment.dive.ascendTitle", { name: actor.name }),
		label: t("spycraft.environment.dive.ascendMinutes"),
		hint: needed ? t("spycraft.environment.dive.ascendHint", { minutes: needed / TIME_UNITS.minute }) : t("spycraft.environment.dive.ascendFree"),
		value: needed / TIME_UNITS.minute, min: 0
	});
	if (minutes === null) return;
	const bent = needed > 0 && bendsFrom(dive, now, minutes * TIME_UNITS.minute);
	await actor.unsetFlag(SYSTEM_ID, DIVE_FLAG);
	if (actor.statuses.has("underwater")) await removeStatuses(actor, ["underwater"]);
	if (bent) await giveBends(actor);
	await postEnvironmentCard(actor, t("spycraft.environment.dive.title"), [
		t(bent ? "spycraft.environment.dive.bent" : "spycraft.environment.dive.surfaced", { name: actor.name, minutes, needed: needed / TIME_UNITS.minute })
	]);
}

/* -------------------------------------------- */
/*  Medical shots (p285)                         */
/* -------------------------------------------- */

/**
 * A character's shots (module/rules/field-gear.js ShotRecord).
 * @param {Actor} actor
 * @returns {import("../rules/field-gear.js").ShotRecord}
 */
export const shotsOf = (actor) => flagOf(actor, SHOTS_FLAG) ?? {};

/**
 * Give a patient a shot that lasts (p285), as the medical gear's In play button does: an antibiotic's or antivenin's
 * +2 for 1d4 days, or a stimulant's 4 hours. The caller must be able to update the patient.
 * @param {Actor} patient
 * @param {"antibiotic"|"antivenin"|"stimulant"} kind
 * @returns {Promise<string[]>} Lines for the report.
 */
export async function giveShot(patient, kind) {
	const now = game.time.worldTime;
	const shots = shotsOf(patient);
	if (kind === "stimulant") {
		const { record, works } = stimulantShot(shots.stimulant, now);
		await patient.setFlag(SYSTEM_ID, SHOTS_FLAG, { ...shots, stimulant: record });
		if (!works) return [t("spycraft.environment.shots.noEffect", { name: patient.name })];
		await addStatus(patient, "stimulated");
		return [t("spycraft.environment.shots.stimulated", { name: patient.name, hours: SHOTS.stimulant.lasts / TIME_UNITS.hour })];
	}
	const shot = SHOTS[kind];
	const roll = await new Roll(shot.lasts).evaluate();
	await patient.setFlag(SYSTEM_ID, SHOTS_FLAG, { ...shots, [kind]: Math.max(shots[kind] ?? 0, now + roll.total * TIME_UNITS[shot.unit]) });
	return [t(`spycraft.environment.shots.${kind}`, { name: patient.name, days: roll.total, bonus: shot.bonus })];
}

/**
 * As the clock moves, the stimulant's run (p285): when it wears off the character is fatigued, then saves at the start
 * of each 4 hours without sleep or falls unconscious for 2d4+4 hours, which counts as the sleep that ends it. The shots
 * that have worn off go.
 * @param {Actor} actor
 * @param {number} now
 */
async function tickShots(actor, now) {
	const shots = flagOf(actor, SHOTS_FLAG);
	if (!shots) return;
	// An antibiotic or antivenin that has worn off simply stops counting (shotSaveBonus reads its time).
	const stimulant = shots.stimulant ? { ...shots.stimulant } : null;
	const lines = [];
	const saves = [];
	if (stimulant) {
		if (Number.isFinite(stimulant.waking) && stimulant.waking <= now) {
			// The crash's knockout is the sleep that ends the run.
			await actor.update(deletionUpdate(`flags.${SYSTEM_ID}.${SHOTS_FLAG}.stimulant`));
			if (actor.statuses.has("unconscious")) await removeStatuses(actor, ["unconscious"]);
			lines.push(t("spycraft.environment.shots.woke", { name: actor.name }));
		} else if (!Number.isFinite(stimulant.waking)) {
			if (stimulant.until && stimulant.until <= now && !stimulant.crash) {
				stimulant.crash = { since: stimulant.until, saves: 0 };
				if (actor.statuses.has("stimulated")) await removeStatuses(actor, ["stimulated"]);
				await gainConditionOn(actor, "fatigued");
				lines.push(t("spycraft.environment.shots.wornOff", { name: actor.name }));
			}
			const due = stimulantCrashDue(stimulant.crash, now);
			if (due.length) {
				stimulant.crash = { ...stimulant.crash, saves: (stimulant.crash.saves ?? 0) + due.length };
				saves.push(...due);
			}
			if (lines.length || due.length) await actor.setFlag(SYSTEM_ID, SHOTS_FLAG, { ...shots, stimulant });
		}
	}
	if (lines.length) await postNote(actor, lines.join(" "));
	const crashed = await hazardSaves(actor, saves, {
		reason: t("spycraft.environment.shots.crashReason"), consequence: () => ({ type: "stimulantCrash" }), stopOnFail: true
	});
	if (crashed.lines.length) await postNote(actor, crashed.lines.join(" "));
}

/**
 * A failed save against the stimulant's crash (p285): unconscious for 2d4+4 hours. Rolled at once, or from the save
 * card's Apply.
 * @param {Actor} actor
 * @param {object} _consequence
 * @param {{lines: string[], rolls: Roll[]}} context
 */
async function resolveCrash(actor, _consequence, { lines, rolls }) {
	const roll = await new Roll(SHOTS.stimulant.out).evaluate();
	rolls.push(roll);
	const shots = shotsOf(actor);
	await actor.setFlag(SYSTEM_ID, SHOTS_FLAG, { ...shots, stimulant: { ...(shots.stimulant ?? {}), waking: game.time.worldTime + roll.total * TIME_UNITS.hour } });
	await addStatus(actor, "unconscious");
	lines.push(t("spycraft.environment.shots.crashed", { name: actor.name, hours: roll.total }));
}

/* -------------------------------------------- */
/*  The clock and the cards                      */
/* -------------------------------------------- */

/**
 * As the game clock moves: every character's exposure, swim, dive and shots. The active GC's client.
 * @param {{inPlay: () => Actor[]}} tick
 */
async function tickEnvironment({ inPlay }) {
	const now = game.time.worldTime;
	for (const actor of inPlay()) {
		const flags = actor.flags?.[SYSTEM_ID] ?? {};
		if (!flags[EXPOSURE_FLAG] && !flags[SWIM_FLAG] && !flags[DIVE_FLAG] && !flags[SHOTS_FLAG] && !Number.isFinite(flags[EUPHORIC_FLAG])) continue;
		if (!isCharacter(actor) || actor.statuses.has("dead")) continue;
		await tickExposure(actor, now);
		await tickSwim(actor, now);
		await tickDive(actor, now);
		await tickShots(actor, now);
	}
}

/**
 * An environment card's buttons, for the character's owners and the GC: the Survival check and Escape for cold or heat,
 * the Swim check for a long swim, and Ascend for a diver.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, CARD_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor?.isOwner) return;
	const controls = [];
	if (state.kind === "exposure" && flagOf(actor, EXPOSURE_FLAG)) {
		if (survivalOpen(actor)) controls.push({ action: "survival", icon: "fa-solid fa-mountain-sun", label: t("spycraft.environment.exposure.survival", { dc: EXPOSURE_SURVIVAL.dc }) });
		if (game.user.isGM) controls.push({ action: "escape", icon: "fa-solid fa-person-walking-arrow-right", label: t("spycraft.environment.exposure.escape") });
	}
	if (state.kind === "swim" && swimMode(actor)) controls.push({ action: "swim", icon: "fa-solid fa-person-swimming", label: t("spycraft.environment.swim.check", { dc: LONG_SWIM.checkDc }) });
	if (state.kind === "dive" && flagOf(actor, DIVE_FLAG)) controls.push({ action: "ascend", icon: "fa-solid fa-arrow-up", label: t("spycraft.environment.dive.ascend") });
	if (!controls.length) return;
	appendControls(html, controls, "environmentAction", async (button) => {
		switch (button.dataset.environmentAction) {
			case "survival": return rollSurvival(actor);
			case "escape": return endExposure(actor);
			case "swim": return rollTiring(actor);
			case "ascend": return ascend(actor);
		}
	});
}

/**
 * Start an environment from the Hazards tool on the tokens the GC has selected (or targeted): vacuum, cold or heat, or a
 * depth underwater.
 * @param {"vacuum"|"cold"|"heat"|"underwater"} kind
 */
export async function openEnvironment(kind) {
	const actors = chosenActors().filter(isCharacter);
	if (!actors.length) return warn("spycraft.environment.noTokens");
	const form = await formDialog("hazard-environment", {
		kind, vacuum: kind === "vacuum", exposure: kind === "cold" || kind === "heat", underwater: kind === "underwater",
		names: actors.map((actor) => actor.name).join(", "),
		diceOptions: [VACUUM.dice, ...[...VACUUM.lowPressure].reverse()].map((value) => ({ value, label: value })),
		mediumOptions: EXPOSURE_MEDIUMS.map((value) => ({ value, label: t(`spycraft.environment.exposure.mediums.${value}`) })),
		degrees: kind === "cold" ? 20 : 100
	}, t(`spycraft.environment.start.${kind}`), { label: t("spycraft.environment.start.ok"), icon: "fa-solid fa-temperature-half", okIcon: "fa-solid fa-check", width: 400 });
	if (!form) return;
	if (kind === "vacuum") return startVacuum(actors, String(form.dice ?? VACUUM.dice));
	if (kind === "underwater") return diveTo(actors, Math.max(1, Math.trunc(num(form.depth)) || 1));
	const dice = String(form.dice ?? "").trim();
	return startExposure(actors, {
		kind, medium: EXPOSURE_MEDIUMS.includes(form.medium) ? form.medium : "air", degrees: num(form.degrees),
		dice: dice && Roll.validate(dice) ? dice : "1d6"
	});
}

/** Called during init. */
export function registerEnvironment() {
	registerSaveConsequence("tread", resolveTread);
	registerSaveConsequence("pressure", resolvePressure);
	registerSaveConsequence("stimulantCrash", resolveCrash);
	registerResult("swimTiring", { label: "spycraft.environment.swim.apply", run: tireSwimmer });
	// Proper sleep ends a stimulant's run, and its count of shots (p285).
	registerRestPart({
		dialog: () => null,
		rested: (actor, { seconds, slept, choices }) => {
			if (!shotsOf(actor).stimulant || !(choices.sleptFull || (slept && restfulSleep(seconds)))) return null;
			return {
				update: deletionUpdate(`flags.${SYSTEM_ID}.${SHOTS_FLAG}.stimulant`),
				after: async () => {
					if (actor.statuses.has("stimulated")) await removeStatuses(actor, ["stimulated"]);
					return [t("spycraft.environment.shots.slept", { name: actor.name })];
				}
			};
		}
	});
	onClockTick(tickEnvironment);
	Hooks.on("renderChatMessageHTML", activateCard);
	Hooks.on("createActiveEffect", (effect) => followSwim(effect).catch((error) => console.error(error)));
	Hooks.on("deleteActiveEffect", (effect) => followSwim(effect).catch((error) => console.error(error)));
	settleCheckOnce("exposureSurvival", SETTLED_FLAG, settleSurvival, { successOnly: true });
}
