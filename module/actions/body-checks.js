import { postNote } from "../chat/cards.js";
import { cardState, cardsLinkedTo, registerCardControls, registerCardNotes } from "../chat/check-card.js";
import { checkName, t } from "../i18n.js";
import {
	BINDINGS,
	ESCAPE_ERROR_GROWTH,
	EXERTION,
	EXERTION_DC,
	FORCED_MARCH_LOADS,
	JUMPS,
	JUMP_DC,
	RESTRAINTS,
	WATCHED_ESCAPES,
	RUN_UP_FEET,
	TOW_MOST,
	bindingFrom,
	canRunJump,
	climbFeet,
	escapeTime,
	exertionDue,
	exertionEffect,
	exertionPicks,
	jumpDistance,
	jumpMishap,
	liftOnClimb,
	overlandRates,
	overlandTravel,
	skydiveSpotting,
	swimFeet,
	towLimit,
	watchedEscapeSurprise
} from "../rules/athletics.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { heightFeet } from "../rules/creation.js";
import { cardReading } from "../rules/dc-tables.js";
import { SYSTEM_ID } from "../system-id.js";
import { askFields, askNumber, chooseMany, chooseOption, registerCheckSituation, rollQuickCheck, rollSkillCheck } from "./check.js";
import { storedTable } from "./dc-tables.js";
import { findCheck } from "../rules/checks-table.js";
import { grantSurprise } from "./ambush.js";
import { actorRef, harmTracks, patientOf, postResult, refuse, registerResult, sceneEpoch, tierOf } from "./check-results.js";
import { addStatuses, removeStatuses } from "./conditions.js";
import { applyDamage } from "./damage.js";
import { actorsInPlay, sceneCharacters } from "./scene.js";
import { deletionEntry, deletionUpdate } from "../foundry-compat.js";

/**
 * What Athletics and Acrobatics checks of the body do (p109–119): Bind ties
 * a character up and records the Escape DC its knots set; Escape frees them,
 * against the knots or Table 2.20's restraints; Speed Push, Power Lifting and
 * Forced March boost Speed, encumbrance Strength or overland Speed for a while
 * and cost subdual as each minute or hour ends, which only sleep heals; and
 * Jump's card says how far each kind of jump carries.
 *
 * Flags: a bound character's `binding` (the knots), an escaper's `escape`
 * (errors and critical failures this scene), and the boosts in force,
 * `exertion`, with `exertionSubdual`, the subdual they've cost that rest
 * won't heal without sleep.
 */

/** Actor flags. */
const BINDING_FLAG = "binding";
const ESCAPE_FLAG = "escape";
const EXERTION_FLAG = "exertion";
const UNSLEPT_FLAG = "exertionSubdual";

/**
 * @param {Actor} actor
 * @returns {Record<string, object>} The boosts in force, by kind (module/rules/athletics.js).
 */
export const exertionOf = (actor) => actor?.getFlag?.(SYSTEM_ID, EXERTION_FLAG) ?? {};

/**
 * @param {Actor} actor
 * @returns {number} Subdual from pushing the body that only an hour's sleep heals (p116–119).
 */
export const unsleptSubdual = (actor) => Number(actor?.getFlag?.(SYSTEM_ID, UNSLEPT_FLAG)) || 0;

/**
 * Save the boosts in force, deleting those gone.
 * @param {Actor} actor
 * @param {Record<string, object>} boosts
 * @param {object} [also] More of the actor to update with them.
 */
async function saveBoosts(actor, boosts, also = {}) {
	const update = Object.fromEntries(Object.keys(exertionOf(actor)).filter((kind) => !boosts[kind])
		.map((kind) => deletionEntry(`flags.${SYSTEM_ID}.${EXERTION_FLAG}.${kind}`)));
	for (const [kind, boost] of Object.entries(boosts)) update[`flags.${SYSTEM_ID}.${EXERTION_FLAG}.${kind}`] = boost;
	await actor.update({ ...update, ...also });
}

/**
 * The update that clears the subdual that waited for sleep, once the character has slept.
 * @param {Actor} actor
 * @returns {object}
 */
export const sleptUpdate = (actor) => (unsleptSubdual(actor) ? deletionUpdate(`flags.${SYSTEM_ID}.${UNSLEPT_FLAG}`) : {});

/**
 * @param {Actor} actor
 * @returns {{dc: number, error: number, loose: boolean, unwatched: boolean, statuses: string[], by: string}|null}
 */
const bindingOf = (actor) => actor?.getFlag(SYSTEM_ID, BINDING_FLAG) ?? null;

/**
 * An escaper's errors and barred restraints this scene (p116).
 * @param {Actor} actor
 * @returns {{errors: Record<string, number>, barred: string[]}}
 */
function escapeOf(actor) {
	const record = actor?.getFlag(SYSTEM_ID, ESCAPE_FLAG);
	return record?.scene === sceneEpoch() ? { errors: record.errors ?? {}, barred: record.barred ?? [] } : { errors: {}, barred: [] };
}

/* -------------------------------------------- */
/*  Bind and Escape (p115–116)                   */
/* -------------------------------------------- */

/**
 * Bind (p115): another character, and what's tied. It has no DC; the result + 10 is the Escape DC. With no one
 * targeted it's a plain roll, for the GC to judge.
 */
async function bindSituation(actor, { aimedAt }) {
	if (!aimedAt || aimedAt === actor) return null;
	const ties = await chooseMany({
		title: t("spycraft.bind.title", { name: aimedAt.name }), icon: "fa-solid fa-link", hint: t("spycraft.bind.hint"),
		entries: Object.keys(BINDINGS).map((id) => ({ id, label: t(`spycraft.bind.ties.${id}`) })),
		ok: t("spycraft.bind.ok")
	});
	if (!ties?.size) return false;
	return {
		dc: null, reason: t("spycraft.bind.reason", { name: aimedAt.name }),
		state: { apply: { kind: "bind", by: "gm", noDc: true, patient: actorRef(aimedAt), ties: [...ties] } }
	};
}

/**
 * Escape (p116): the knots tied, or a restraint from Table 2.20; not once a critical failure has barred it. A
 * character neither tied nor bound or entangled makes a plain roll.
 */
async function escapeSituation(actor) {
	const binding = bindingOf(actor);
	if (!binding && !actor.statuses.has("bound") && !actor.statuses.has("entangled")) return null;
	const record = escapeOf(actor);
	const options = [];
	if (binding) options.push({ value: "knots", label: t("spycraft.escape.knots", { dc: binding.dc }) });
	for (const [key, row] of Object.entries(RESTRAINTS)) {
		if (row.dc !== null) options.push({ value: key, label: t(`spycraft.escape.restraints.${key}`, { dc: row.dc }) });
	}
	const choice = binding && !record.barred.includes("knots") ? "knots" : await chooseOption({
		title: t("spycraft.escape.title", { name: actor.name }), label: t("spycraft.escape.restraint"), options
	});
	if (!choice) return false;
	if (record.barred.includes(choice)) return refuse("spycraft.escape.barred", { name: actor.name });
	const row = RESTRAINTS[choice];
	const dc = choice === "knots" ? binding?.dc ?? null : row.dc;
	const error = (choice === "knots" ? binding?.error ?? 0 : row.error) + (record.errors[choice] ?? 0);
	return {
		dc, error, reason: t("spycraft.escape.reason", { restraint: t(`spycraft.escape.names.${choice}`) }),
		state: { apply: { kind: "escape", by: "owner", patient: actorRef(actor), restraint: choice } }
	};
}

/** Tie the target up (p115). Bind is secret, so the report goes to the GC. */
async function applyBind(message, state, tier) {
	const target = patientOf(state);
	if (!target) return;
	const outcome = cardOutcome(state);
	const binding = bindingFrom(tier, outcome.result);
	const statuses = state.apply.ties.map((tie) => BINDINGS[tie]).filter(Boolean);
	// Even loose knots look tied (p115).
	await addStatuses(target, statuses);
	await target.setFlag(SYSTEM_ID, BINDING_FLAG, { ...binding, statuses, by: fromUuidSync(state.actor)?.name ?? "" });
	const lines = [t("spycraft.bind.tied", { name: target.name, dc: binding.dc })];
	if (binding.error) lines.push(t("spycraft.bind.expert"));
	if (binding.loose) lines.push(t("spycraft.bind.loose", { name: target.name }));
	if (binding.unwatched) lines.push(t("spycraft.bind.unwatched"));
	await postNote(target, lines.join(" "), { mode: "gm" });
}

/** Free the escaper, or make the restraint harder or barred (p116). */
async function applyEscape(message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	const restraint = state.apply.restraint;
	const binding = bindingOf(actor);
	const record = escapeOf(actor);
	// Loose knots were never tied (p115).
	const free = succeeded(tier) || (restraint === "knots" && binding?.loose);
	const lines = [];
	if (free) {
		const statuses = restraint === "knots" ? binding?.statuses ?? [] : ["bound", "entangled"];
		await removeStatuses(actor, statuses);
		if (restraint === "knots") await actor.unsetFlag(SYSTEM_ID, BINDING_FLAG);
		delete record.errors[restraint];
		const time = escapeTime(restraint, succeeded(tier) ? tier : "success", Math.max(0, cardOutcome(state).result - (state.dc ?? 0)));
		lines.push(t("spycraft.escape.freed", { name: actor.name, time: time ? timeLabel(time) : "" }));
	} else if (tier === "error") {
		record.errors[restraint] = (record.errors[restraint] ?? 0) + ESCAPE_ERROR_GROWTH;
		lines.push(t("spycraft.escape.tighter", { name: actor.name }));
	} else if (tier === "criticalFailure") {
		record.barred = [...new Set([...record.barred, restraint])];
		lines.push(t("spycraft.escape.trapped", { name: actor.name }));
	} else {
		lines.push(t("spycraft.escape.stillHeld", { name: actor.name }));
	}
	await actor.setFlag(SYSTEM_ID, ESCAPE_FLAG, { scene: sceneEpoch(), ...record });
	await postNote(actor, lines.join(" "));
}

/**
 * A time as words: "6 rounds", "a full action".
 * @param {{count: number, unit: string}} time
 * @returns {string}
 */
const timeLabel = (time) => t(`spycraft.escape.times.${time.unit}`, { count: time.count });

/* -------------------------------------------- */
/*  Speed Push, Power Lifting, Forced March      */
/* -------------------------------------------- */

/**
 * Each boost's check is DC 20; a Forced March's load adds to it and to the error range, and an extreme load or more
 * rules it out (Table 2.21, p116–119).
 */
function exertionSituation(kind) {
	return async (actor) => {
		let dc = EXERTION_DC;
		let error = 0;
		if (kind === "forcedMarch") {
			const load = actor.system.loadout?.carrying?.load ?? "light";
			const row = FORCED_MARCH_LOADS[load];
			if (row === null) return refuse("spycraft.exertion.tooLoaded", { name: actor.name });
			dc += row?.dc ?? 0;
			error += row?.error ?? 0;
		}
		return { dc, error, state: { apply: { kind: "exertion", by: "owner", patient: actorRef(actor), boost: kind } } };
	};
}

/**
 * Settle a boost's periods that have ended (p116–119): its dice of subdual for each, which rest won't heal without
 * sleep. Leaves the boosts left in `boosts`, and returns lines for a report and the update that records the subdual
 * as waiting for sleep, for saveBoosts.
 * @param {Actor} actor
 * @param {Record<string, object>} boosts Changed in place.
 * @param {number} now
 * @returns {Promise<{lines: string[], update: object}>}
 */
async function payBoosts(actor, boosts, now) {
	const lines = [];
	let owed = 0;
	for (const [kind, boost] of Object.entries(boosts)) {
		const { due, ended } = exertionDue(boost, now);
		if (due && boost.dice > 0) {
			const roll = await new Roll(`${boost.dice * due}${boost.die}`).evaluate();
			owed += roll.total;
			lines.push(t("spycraft.exertion.costs", { name: actor.name, boost: t(`spycraft.exertion.kinds.${kind}`), amount: roll.total }));
		}
		boost.paid = (boost.paid ?? 0) + due;
		if (ended) {
			delete boosts[kind];
			lines.push(t("spycraft.exertion.ends", { name: actor.name, boost: t(`spycraft.exertion.kinds.${kind}`) }));
		}
	}
	if (!owed) return { lines, update: {} };
	await applyDamage(actor, { amounts: [owed], types: ["subdual"], ignoreDr: true, reason: t("spycraft.exertion.reason") });
	return { lines, update: { [`flags.${SYSTEM_ID}.${UNSLEPT_FLAG}`]: unsleptSubdual(actor) + owed } };
}

/** The roller places the picks past the DC (p116–119). */
async function askExertion(message, state, tier) {
	const kind = state.apply.boost;
	const picks = succeeded(tier) ? exertionPicks(cardOutcome(state).result, state.dc ?? EXERTION_DC) : 0;
	if (!picks) return { steps: 0 };
	const steps = await askNumber({
		title: t(`spycraft.exertion.kinds.${kind}`), label: t(`spycraft.exertion.steps.${kind}`),
		hint: t("spycraft.exertion.picksHint", { picks, step: EXERTION[kind].step, unit: t(`spycraft.exertion.units.${EXERTION[kind].unit}`) }),
		value: picks, min: 0, max: picks
	});
	return steps === null ? null : { steps };
}

/** Start a boost, or take a failure's damage (p116–119). */
async function applyExertion(message, state, tier, { steps }) {
	const actor = patientOf(state);
	if (!actor) return;
	const kind = state.apply.boost;
	const result = cardOutcome(state).result;
	const dc = state.dc ?? EXERTION_DC;
	const effect = exertionEffect(kind, tier, { result, dc, steps });
	const rolls = [];
	const lines = [];
	if (effect.boost) {
		const now = game.time.worldTime;
		const boosts = foundry.utils.deepClone(exertionOf(actor));
		// A new check replaces the boost in force, even when it's worse (p116–119); what it owes so far is paid first.
		let paid = {};
		if (boosts[kind]) {
			const settled = await payBoosts(actor, { [kind]: boosts[kind] }, now);
			lines.push(...settled.lines);
			paid = settled.update;
			delete boosts[kind];
		}
		boosts[kind] = { ...effect.boost, start: now, paid: 0 };
		await saveBoosts(actor, boosts, paid);
		const boost = effect.boost;
		lines.push(t(`spycraft.exertion.started.${kind}`, {
			name: actor.name, amount: boost.amount, periods: boost.periods,
			cost: boost.dice ? `${boost.dice}${boost.die}` : t("spycraft.exertion.free")
		}));
		if (kind === "forcedMarch") {
			const speed = (actor.system.speed ?? 30) + boost.amount;
			const rates = overlandRates(speed);
			lines.push(t("spycraft.exertion.overland", { mph: rates.base.mph, perDay: rates.base.perDay }));
			lines.push(...overlandLines(actor, speed));
		}
	}
	if (effect.harm) {
		const before = actor.system.subdual ?? 0;
		await harmTracks(actor, effect.harm, t(`spycraft.exertion.kinds.${kind}`), rolls);
		await actor.setFlag(SYSTEM_ID, UNSLEPT_FLAG, unsleptSubdual(actor) + Math.max(0, (actor.system.subdual ?? 0) - before));
		lines.push(t("spycraft.exertion.strained", { name: actor.name }));
	}
	await postResult(actor, t(`spycraft.exertion.kinds.${kind}`), lines, rolls);
}

/**
 * Overland travel in the terrains the character's feats name (p75, p117, p208–209): the Terrain feats count the Speed
 * 10 ft. higher in theirs, and Overland Shortcut reads each terrain a grade less rugged for the team.
 * @param {Actor} actor
 * @param {number} speed Feet, the boost included.
 * @returns {string[]}
 */
function overlandLines(actor, speed) {
	const effects = actor.system.featEffects ?? {};
	const travel = overlandTravel(speed, { terrains: effects.overlandTerrains ?? [], ease: Boolean(effects.overlandEase) });
	if (!travel.length) return [];
	const rates = travel.map((entry) => t("spycraft.exertion.overlandTerrain", {
		terrain: t(`spycraft.npc.terrains.${entry.terrain}`), mph: entry.mph, perDay: entry.perDay
	})).join(" · ");
	return [t(effects.overlandEase ? "spycraft.exertion.overlandEased" : "spycraft.exertion.overlandFeats", { rates })];
}

/**
 * As the game clock moves, settle every boost's ended periods (p116–119). The active GC's client.
 */
async function tickExertion() {
	if (!game.user.isActiveGM) return;
	const now = game.time.worldTime;
	for (const actor of actorsInPlay({ allScenes: true })) {
		const boosts = foundry.utils.deepClone(exertionOf(actor));
		if (!Object.keys(boosts).length) continue;
		if (!Object.values(boosts).some((boost) => {
			const { due, ended } = exertionDue(boost, now);
			return due || ended;
		})) continue;
		const { lines, update } = await payBoosts(actor, boosts, now);
		await saveBoosts(actor, boosts, update);
		if (lines.length) await postNote(actor, lines.join(" "));
	}
}

/* -------------------------------------------- */
/*  Jump (p109)                                  */
/* -------------------------------------------- */

/**
 * Jump (p109): DC 10, the jumper's Speed for the distances, and a failure's skid to apply (p110). A running jump or
 * running high jump picked from Table 2.11 is refused under a heavy load or in heavy armor (M141).
 */
async function jumpSituation(actor, { form } = {}) {
	const kind = storedTable(form?.dcTable)?.picks.find((pick) => pick.group === "kind")?.row;
	if (kind && JUMPS[kind]?.runUp) {
		const run = canRunJump({ load: actor.system.loadout?.carrying?.load ?? "light", armor: actor.system.combat?.armorType ?? "" });
		if (!run.allowed) return refuse(`spycraft.jump.noRun.${run.reason}`, { name: actor.name, jump: t(`spycraft.jump.kinds.${kind}`) });
	}
	return {
		dc: JUMP_DC,
		state: {
			// Wuxia's farther jumps, unlimited by height (p80), and Dash's farther running jumps (p194).
			jump: {
				speed: actor.system.speed ?? 30, bonus: actor.system.featEffects?.jumpBonus ?? 0, running: actor.system.featEffects?.runningJumpBonus ?? 0,
				unbounded: Boolean(actor.system.featEffects?.jumpUnbounded),
				// Table 2.11 limits each jump to a multiple of the height typed on the sheet, when it reads (p109; Q7).
				height: heightFeet(actor.system.details?.height)
			},
			apply: { kind: "jump", by: "owner", onFailure: true, patient: actorRef(actor) }
		},
		...(kind && JUMPS[kind]?.runUp ? { reason: t("spycraft.jump.runUp", { feet: RUN_UP_FEET }) } : {})
	};
}

/** A character's maximum heavy load, in pounds, if it's known (Table 4.3). */
const heavyLoadOf = (actor) => actor.system.loadout?.carrying?.capacity?.heavy ?? null;

/**
 * Swim (p119–120): the swimmer's Speed and heaviest load, so the card says how far it carries and what they may tow.
 * A diving hardsuit's thrusters carry their wearer underwater with no Swim check (p286), which the card says.
 */
async function swimSituation(actor) {
	const thrusters = actor.system.thrusterSpeed ?? null;
	return {
		state: { swim: { speed: actor.system.speed ?? 30, heavy: heavyLoadOf(actor) } },
		...(thrusters ? { reason: t("spycraft.swim.thrusters", { name: actor.name, feet: thrusters }) } : {})
	};
}

/**
 * Climb (p115–116): the climber's Speed and their feats' climbing speeds, so the card says how far the check carries
 * (Spider Mastery and Supremacy, p198). A check made to catch a fall carries no one anywhere.
 */
async function climbSituation(actor, { cardExtra }) {
	if (cardExtra?.catchFall) return null;
	const effects = actor.system.featEffects ?? {};
	return { state: { climb: { speed: actor.system.speed ?? 30, up: effects.climbUp ?? 0, down: effects.climbDown ?? 0, heavy: heavyLoadOf(actor) } } };
}

/** After a critical failure, whether the jump was across a gap or over solid ground (p110). */
async function askJump(message, state, tier) {
	if (tier !== "criticalFailure") return { gap: false };
	const where = await chooseOption({
		title: t("spycraft.jump.mishapTitle", { name: state.apply.patient?.name ?? "" }), label: t("spycraft.jump.where"),
		options: [{ value: "gap", label: t("spycraft.jump.gap") }, { value: "ground", label: t("spycraft.jump.ground") }]
	});
	return where ? { gap: where === "gap" } : null;
}

/**
 * A failed Jump (p110): a skid's subdual, and after a critical failure a fall into the gap or a bad landing on solid
 * ground. The fall is the GC's to set up, from the card's Fall button. Being flat-footed is the Flat-Footed tag's
 * button, in a fight (p103).
 */
async function applyJump(message, state, tier, { gap }) {
	const actor = patientOf(state);
	if (!actor) return;
	const mishap = jumpMishap(tier, { gap });
	if (!mishap) return;
	if (mishap.falls) {
		await postResult(actor, t("spycraft.jump.mishapTitle", { name: actor.name }), [t("spycraft.jump.falls", { name: actor.name })]);
		if (game.user.isGM) {
			const { openFall } = await import("./falling.js");
			await openFall([actor]);
		}
		return;
	}
	const rolls = [];
	const lines = [t("spycraft.jump.skid", { name: actor.name })];
	if (mishap.subdual) await harmTracks(actor, { subdual: mishap.subdual }, t("spycraft.jump.reason"), rolls);
	await postResult(actor, t("spycraft.jump.mishapTitle", { name: actor.name }), lines, rolls);
}

/**
 * The card's lines: how far each kind of jump carries, how long an escape takes, and a Forced March's travel.
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function bodyNotes(state, outcome) {
	if (state.jump && outcome.success) {
		// A threat or critical success leaps farther (p110).
		const tier = tierOf(state);
		// The kind picked from Table 2.11's rows, when there is one; otherwise every kind's distance (p109).
		const kind = cardReading(state, "jump")?.picks.find((pick) => pick.group === "kind")?.row;
		const distances = (kind && JUMPS[kind] ? [kind] : Object.keys(JUMPS)).map((jump) => {
			const { speed, bonus = 0, running = 0, unbounded = false, height = null } = state.jump;
			const distance = jumpDistance(jump, { result: outcome.result, dc: state.dc ?? JUMP_DC, speed, height, tier, bonus, running, unbounded });
			const key = unbounded ? "distanceUnbounded" : distance?.max != null ? "distanceCapped" : "distance";
			return distance ? t(`spycraft.jump.${key}`, {
				jump: t(`spycraft.jump.kinds.${jump}`), feet: distance.feet, height: JUMPS[jump].maxHeight, max: distance.max
			}) : null;
		}).filter(Boolean);
		// The line's own full stop ends it, so a last distance ending "ft." doesn't take a second (F-254).
		return [t("spycraft.jump.line", { distances: distances.join(" · ").replace(/\.$/, "") })];
	}
	if (state.climb && outcome.success) {
		// A rappel only goes down, at up to the full Speed (Table 2.19's rappel row, p115).
		const rappel = Boolean(cardReading(state, "climb")?.picks.some((pick) => pick.row === "rappel"));
		const feet = climbFeet(tierOf(state), state.climb.speed, { ...state.climb, rappel });
		if (feet && rappel) return [t("spycraft.climb.lineRappel", feet)];
		// Lifting others from the surface, a full action of its own (p116; M141).
		if (feet) return [t(feet.up === feet.down && feet.down === feet.across ? "spycraft.climb.line" : "spycraft.climb.lineSpider", feet), liftLine(state.climb)];
	}
	if (state.swim && outcome.success) {
		// ¼ the Speed, ½ on a critical success; towing up to 2 people, ⅛ (p119–120; M141).
		const tier = tierOf(state);
		const tow = towLimit(state.swim.heavy);
		return [
			t("spycraft.swim.line", { feet: swimFeet(tier, state.swim.speed) }),
			t(tow ? "spycraft.swim.towLine" : "spycraft.swim.towLineUnweighed", { feet: swimFeet(tier, state.swim.speed, { towing: true }), most: TOW_MOST, pounds: tow ?? 0 })
		];
	}
	if (state.apply?.kind === "escape" && state.dc != null) {
		const time = escapeTime(state.apply.restraint, tierOf(state) ?? "failure", outcome.result - state.dc);
		return time ? [t("spycraft.escape.takes", { time: timeLabel(time) })] : [];
	}
	return [];
}

/**
 * A Climb card's line for lifting others: up to twice the heaviest load, ¼ the Speed a round, ½ when they help (p116).
 * @param {{speed: number, heavy: number|null}} climb
 * @returns {string}
 */
function liftLine({ speed, heavy }) {
	const lift = liftOnClimb(speed, heavy);
	return t(lift.pounds ? "spycraft.climb.liftLine" : "spycraft.climb.liftLineUnweighed", lift);
}

/* -------------------------------------------- */
/*  Skydiving's spotters (p111)                  */
/* -------------------------------------------- */

/**
 * The Skydiving card's GC button (Table 2.12, p111; M141): roll how long the parachute was open, then one Notice or
 * Search check for each observer the GC picks on the ground, at the dive's DC.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function spotSkydiver(message, state) {
	const diver = fromUuidSync(state.actor ?? "");
	const dive = cardReading(state, "skydiving")?.picks.find((pick) => pick.group === "dive")?.row ?? "standard";
	const spotting = skydiveSpotting(dive);
	const tokens = sceneCharacters((token) => token.actor !== diver);
	const form = await askFields({
		title: t("spycraft.skydive.spotTitle", { name: diver?.name ?? "" }), icon: "fa-solid fa-binoculars",
		hint: t("spycraft.skydive.spotHint", { dc: spotting.dc }),
		fields: [{
			name: "check", label: t("spycraft.facade.check"),
			options: ["notice.awareness", "search.perception"].map((key) => ({ value: key, label: checkName(key) }))
		}],
		ok: t("spycraft.skydive.spotRoll")
	});
	if (!form) return;
	const picked = tokens.length ? await chooseMany({
		title: t("spycraft.skydive.spotTitle", { name: diver?.name ?? "" }), icon: "fa-solid fa-binoculars",
		entries: tokens.map((token) => ({ id: token.id, label: token.name, checked: false })),
		ok: t("spycraft.skydive.spotRoll")
	}) : new Set();
	if (!picked) return;
	// The open time, rolled where everyone sees it.
	const rolls = [];
	let open = t("spycraft.skydive.openRound");
	if (spotting.open) {
		const roll = await new Roll(spotting.open.dice).evaluate();
		rolls.push(roll);
		open = t(`spycraft.skydive.open.${spotting.open.unit}`, { count: roll.total });
	}
	await postResult(diver, t("spycraft.skydive.spotTitle", { name: diver?.name ?? "" }), [open, t("spycraft.skydive.spotDc", { dc: spotting.dc })], rolls, { mode: "gm" });
	const [skill, check] = form.check.split(".");
	const attribute = findCheck(skill, check)?.attributes[0] ?? "wis";
	for (const token of tokens.filter((each) => picked.has(each.id))) {
		await rollQuickCheck(token.actor, { skill, check, attribute, dc: spotting.dc, reason: t("spycraft.skydive.spotReason", { name: diver?.name ?? "" }) });
	}
}

/** The Skydiving card's spotting button, for the GC. */
function skydiveControls(message, state) {
	if (!game.user.isGM || state?.skill !== "acrobatics" || state.check !== "skydiving") return [];
	return [{ action: "spotSkydiver", icon: "fa-solid fa-binoculars", label: t("spycraft.skydive.spot"), run: () => spotSkydiver(message, state) }];
}

/**
 * When a bound character's bonds come off by hand, the knots go with them.
 * @param {ActiveEffect} effect
 */
async function onStatusLost(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor)) return;
	const binding = bindingOf(actor);
	if (!binding || binding.statuses.some((id) => actor.statuses.has(id))) return;
	await actor.unsetFlag(SYSTEM_ID, BINDING_FLAG);
}

/** The flag on an Escape card once its surprise round is given (p116; M116). */
const ESCAPE_SURPRISE_FLAG = "escapeSurprise";

/**
 * The Conceal Action check hiding an escape from its watchers, if one was made (p116; M116).
 * @param {ChatMessage} message The Escape card.
 * @returns {ChatMessage|null}
 */
const hidingCard = (message) => cardsLinkedTo(message.id, "escapeWatch")[0] ?? null;

/**
 * The Escape card's buttons (p116; M116): the escaper's owner may hide the attempt from watchers with a Sleight of
 * Hand/Conceal Action check, whose detection window takes the observers; a critical success while hiding it gives the
 * GC's button for the escaper's 1-half-action surprise round before them.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function escapeControls(message, state) {
	if (state?.apply?.kind !== "escape" || !WATCHED_ESCAPES.includes(state.apply.restraint)) return [];
	const actor = fromUuidSync(state.actor);
	if (!actor) return [];
	const hidden = hidingCard(message);
	const controls = [];
	if (!hidden && !state.apply.applied && actor.isOwner) {
		controls.push({
			action: "hideEscape", icon: "fa-solid fa-hand-sparkles", label: t("spycraft.escape.hide"),
			run: () => rollSkillCheck(actor, "sleightOfHand", { check: "concealAction", cardExtra: { escapeWatch: { message: message.id } } })
		});
	}
	if (game.user.isGM && !message.getFlag(SYSTEM_ID, ESCAPE_SURPRISE_FLAG) && watchedEscapeSurprise(tierOf(state), Boolean(hidden && cardState(hidden)))) {
		controls.push({
			action: "escapeSurprise", icon: "fa-solid fa-bolt", label: t("spycraft.escape.surprise"),
			run: async () => {
				await grantSurprise([actor]);
				await message.setFlag(SYSTEM_ID, ESCAPE_SURPRISE_FLAG, true);
				await postResult(actor, t("spycraft.escape.surpriseTitle", { name: actor.name }), [t("spycraft.escape.surpriseDone", { name: actor.name })], [], { mode: "gm" });
			}
		});
	}
	return controls;
}

/** Called during init. */
export function registerBodyChecks() {
	registerCardControls(escapeControls);
	registerCardControls(skydiveControls);
	registerCheckSituation("athletics.swim", swimSituation);
	registerCheckSituation("athletics.bind", bindSituation);
	registerCheckSituation("athletics.escape", escapeSituation);
	for (const kind of Object.keys(EXERTION)) registerCheckSituation(`athletics.${kind}`, exertionSituation(kind));
	registerCheckSituation("acrobatics.jump", jumpSituation);
	registerCheckSituation("athletics.climb", climbSituation);
	registerResult("bind", { label: "spycraft.bind.apply", run: applyBind });
	registerResult("escape", { label: "spycraft.escape.apply", run: applyEscape });
	registerResult("exertion", { label: "spycraft.exertion.apply", ask: askExertion, run: applyExertion });
	registerResult("jump", { label: "spycraft.jump.apply", ask: askJump, run: applyJump });
	registerCardNotes(bodyNotes);
	Hooks.on("updateWorldTime", () => tickExertion().catch((error) => console.error(error)));
	Hooks.on("deleteActiveEffect", (effect) => onStatusLost(effect).catch((error) => console.error(error)));
}
