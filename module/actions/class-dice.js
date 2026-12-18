import { postNote } from "../chat/cards.js";
import { money, t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import {
	LENT_TRAINING_FLAG, bonusDiceGains, bonusDiceRefusal, homeCash, shorterTrip, withLentTraining
} from "../rules/team-marks.js";
import { SKILLS } from "../config.js";
import { SYSTEM_ID } from "../system-id.js";
import { PERIOD_HOOK } from "../settings.js";
import { gainDice, gainGcHeldDice } from "./bonus-dice.js";
import { gainedLineKey } from "../rules/bonus-dice.js";
import { askFields, chooseOption } from "./check.js";
import { postResult, refuse } from "./check-results.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { FLIPPED_FLAG } from "./dramatic.js";
import { combatantOf } from "./initiative.js";
import { chooseFreePick, takeFreePick } from "./origin-rules.js";
import { actorToken, actorsInPlay, rederiveActors } from "./scene.js";
import { sideOf, teammatesInSight } from "./team-rules.js";
import { vehicleAboard } from "./vehicle-qualities.js";
import { teammatesOf } from "./lent-feats.js";
import { TIME_UNITS } from "../rules/time.js";

/**
 * M107: class abilities' and feats' actions that bring bonus dice, a team mark or free gear, the Foundry side
 * (module/rules/team-marks.js). Each is an action rule's part (module/actions/feat-rules.js registerActionPart):
 * - `bonusDice` ({die, count, lasts, gc?, crew?, team?, flip?}): dice held apart or added to the pool, as M85's are
 *   (module/actions/bonus-dice.js gainDice). Master Plan's Int-modifier d4s (p81), Fortunate's d4 and the GC's (p191),
 *   Crew Dog's d6 aboard a vehicle with a crew of 3 or more (p193–194), and Seize the Moment's 2 d6 for the Tactician and
 *   each teammate in the fight who can see or hear them, with the round's scene kind flipped (p84). The GC's client
 *   gives them, so a player's ability reaches teammates and the GC's pool.
 * - `markRoll` ({scale}): rolls the action die the action spent and keeps the result × scale on the action's mark, which
 *   formulas read as @markValue.<mark> (Eagle Eye's range, p82).
 * - `freeCheck` ({skill, check}): opens the check once the action's taken (Little Details' Athletics/Smash, p47).
 * - `forage` ({stage}): an hour on the clock, then a Gear check that finds a Common Item, or from the second stage 2
 *   Common Items or a Caliber I pick (the Guide's Forage, p75).
 * - `homeCash` ({per}): $per × Wealth to the ledger (Well-Funded, p200); an NPC's card says how much.
 * - `tripCut` ({scale}): one overland trip's time cut short, rounded down (Special Ops, p27).
 * - `lendTraining`: the Pointman's Lead (p42): choose who rolls a team check, or, as a half action, share a focus or
 *   weapon proficiency with a teammate for the session (the teammate's `lentTraining` flag, read by the agent model).
 * Page numbers are PDF pages (printed page + 2).
 */

/** The GC's side of an ability's bonus dice, its GC die and its flipped round. */
const DICE_QUERY = `${SYSTEM_ID}.classDice`;

/** The GC's side of moving the clock for an ability's time (Forage's hour). */
const CLOCK_QUERY = `${SYSTEM_ID}.classClock`;

/** The GC's side of a Lead's shared training. */
const LEAD_QUERY = `${SYSTEM_ID}.leadTraining`;


/* -------------------------------------------- */
/*  Bonus dice                                   */
/* -------------------------------------------- */

/**
 * Who gains an action's bonus dice, and why not when they can't (bonusDiceRefusal). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {object|false}
 */
function prepareBonusDice(actor, rule) {
	const spec = rule.bonusDice ?? {};
	const aboard = spec.crew ? vehicleAboard(actor) : null;
	const combatant = spec.team || spec.flip ? combatantOf(actor) : null;
	const combat = combatant?.combat?.started ? combatant.combat : null;
	// A round's flip comes at its beginning, before anyone has acted (Seize the Moment, p84; M138).
	const acted = Boolean(spec.flip && combat?.combatants.some((member) => member.system.spent > 0 || member.system.actions > 0));
	const refusal = bonusDiceRefusal(spec, { crew: aboard ? Number(aboard.vehicle.system.crew) || 0 : null, combat: Boolean(combat), acted });
	if (refusal) return refuse(`spycraft.classDice.refused.${refusal}`, { name: actor.name, crew: spec.crew ?? 0, source: rule.name });
	// Teammates in the fight on the holder's side who can see or hear them (p84; module/actions/senses.js).
	const teammates = spec.team && combat ? teammatesInSight(combatant).filter((member) => member.actor.type === "agent").map((member) => member.actor.uuid) : [];
	// bonusDiceRefusal has already refused a spec that gives no dice.
	return {
		gains: bonusDiceGains(spec, { holder: actor.uuid, teammates }), gc: Math.max(0, Math.trunc(Number(spec.gc)) || 0),
		flip: spec.flip && combat ? { combat: combat.id, round: combat.round } : null,
		// Crew Dog's die is tied to the vehicle, and lost on leaving it (p193; F-090).
		vehicle: aboard?.vehicle.uuid ?? ""
	};
}

/**
 * The dice's source as the agent's sheet names them: Crew Dog's die is only for the vehicle's rolls (p194), which the
 * player keeps to.
 * @param {object} rule
 * @returns {string}
 */
const diceSource = (rule) => (rule.bonusDice?.crew ? t("spycraft.classDice.vehicleOnly", { source: rule.name }) : rule.name);

/**
 * Give the dice: the GC's client does, or this user's when it owns everyone involved and nothing touches the GC's pool or
 * the combat.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{gains: object[], gc: number, flip: object|null}} state
 */
async function runBonusDice(actor, rule, { gains, gc, flip, vehicle = "" }) {
	const local = game.user.isGM || (!gc && !flip && gains.every((gain) => fromUuidSync(gain.id)?.isOwner));
	const done = await askOrRun(DICE_QUERY, answerDice, { holder: actor.uuid, gains, gc, flip, source: diceSource(rule), vehicle }, { local });
	if (!done) return;
	const { die, count, lasts } = gains[0];
	// Each recipient's dice as they came, a step larger with Fortune Favors the Bold (p191; F-132), grouped by size.
	const groups = new Map();
	for (const [index, name] of done.names.entries()) {
		const gained = done.gained?.[index] ?? { die, count };
		const key = `${gained.count}d${gained.die}`;
		if (!groups.has(key)) groups.set(key, { ...gained, names: [] });
		groups.get(key).names.push(name);
	}
	if (!groups.size) groups.set("", { die, count, names: [actor.name] });
	const lines = [...groups.values()].map((group) => t(gainedLineKey(group.names.length, group.count), {
		names: group.names.join(", "), count: group.count, die: group.die, lasts: t(`spycraft.bonusDice.lasts.${lasts}`)
	}));
	if (rule.bonusDice?.crew) lines.push(t("spycraft.classDice.crewDog"));
	if (gc) lines.push(t("spycraft.classDice.gcGains", { count: gc, die, lasts: t(`spycraft.bonusDice.lasts.${lasts}`) }));
	if (done.flipped != null) lines.push(t(done.flipped ? "spycraft.classDice.flippedDramatic" : "spycraft.classDice.flippedStandard"));
	await postResult(actor, rule.name, lines);
}

/**
 * The GC's side: each recipient gains the dice, the GC their own (Fortunate's, p191), and the round flips (p84). Only
 * for a holder the asking user owns.
 * @param {{holder: string, gains: {id: string, die: number, count: number, lasts: string}[], gc: number,
 *   flip: {combat: string, round: number}|null, source: string, vehicle?: string}} data `vehicle` ties the dice to it.
 * @param {{user: User}} context
 * @returns {Promise<{names: string[], gained: {die: number, count: number}[], flipped: boolean|null}|null>}
 */
async function answerDice({ holder, gains, gc, flip, source, vehicle = "" }, { user }) {
	const actor = await fromUuid(holder ?? "");
	if (!actor?.testUserPermission(user, "OWNER")) return null;
	const names = [];
	const given = [];
	for (const gain of gains ?? []) {
		const recipient = await fromUuid(gain.id);
		if (recipient?.type !== "agent") continue;
		const gained = await gainDice(recipient, { die: gain.die, count: gain.count, lasts: gain.lasts, source: String(source ?? ""), vehicle: String(vehicle ?? "") });
		if (!gained) continue;
		names.push(recipient.name);
		given.push({ die: gained.die, count: gained.count });
	}
	// The GC's (or an opponent's) die is of the gain's size, held apart, and lost with the gain's span (Fortunate's d4
	// for the scene, p191; F-131).
	if (gc > 0 && game.user.isGM) {
		const { die = 4, lasts = "scene" } = gains?.[0] ?? {};
		await gainGcHeldDice({ die, count: gc, lasts, source: String(source ?? "") });
	}
	let flipped = null;
	const combat = flip ? game.combats.get(flip.combat) : null;
	if (combat?.started && game.user.isGM) {
		await combat.setFlag(SYSTEM_ID, FLIPPED_FLAG, { round: flip.round });
		const { dramaticScene } = await import("./dramatic.js");
		flipped = dramaticScene();
	}
	return { names, gained: given, flipped };
}

/* -------------------------------------------- */
/*  Eagle Eye's roll (p82)                       */
/* -------------------------------------------- */

/**
 * Roll the action die the action spent, and keep the result × scale on its mark (Eagle Eye's feet, p82).
 * @param {Actor} actor
 * @param {object} rule
 */
async function runMarkRoll(actor, rule) {
	const { rollRollerDice } = await import("./action-dice.js");
	const roll = await rollRollerDice(actor, 1);
	const scale = Math.max(1, Math.trunc(Number(rule.markRoll?.scale)) || 1);
	const value = Math.max(0, roll.total) * scale;
	const marks = (actor.system.marks ?? []).map((mark) => (mark.key === rule.mark ? { ...mark, value } : mark));
	await actor.update({ "system.marks": marks });
	await postResult(actor, rule.name, [t("spycraft.classDice.markRoll", { name: actor.name, total: roll.total, value, text: rule.text })], [roll]);
}

/* -------------------------------------------- */
/*  A check as the action (p47)                  */
/* -------------------------------------------- */

/**
 * Open the check the action is taken for (Little Details' Athletics/Smash, p47).
 * @param {Actor} actor
 * @param {object} rule
 */
async function runFreeCheck(actor, rule) {
	const { skill, check = "" } = rule.freeCheck ?? {};
	if (!SKILLS[skill]) return;
	const { rollSkillCheck } = await import("./check.js");
	await rollSkillCheck(actor, skill, { check, fresh: true });
}

/* -------------------------------------------- */
/*  Forage (p75)                                 */
/* -------------------------------------------- */

/**
 * Move the game clock on, on the GC's client, for an ability the asking user's character takes.
 * @param {{actor: string, seconds: number}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function answerClock({ actor, seconds }, { user }) {
	const holder = await fromUuid(actor ?? "");
	const time = Math.max(0, Math.trunc(Number(seconds)) || 0);
	if (!holder?.testUserPermission(user, "OWNER") || !time || !game.user.isGM) return false;
	await game.time.advance(time);
	return true;
}

/**
 * Move the game clock on for an ability's time, through the GC's client, and say how that went: "moved", "fight" in a
 * started fight, whose clock is the combat's and is left alone, or "refused" when the GC's client didn't move it (no
 * GC, no time, or the asker doesn't own the actor).
 * @param {Actor} actor
 * @param {number} seconds
 * @returns {Promise<"moved"|"fight"|"refused">}
 */
export async function clockAdvance(actor, seconds) {
	if (combatantOf(actor)?.combat?.started || game.combat?.started) return "fight";
	return (await askOrRun(CLOCK_QUERY, answerClock, { actor: actor.uuid, seconds })) ? "moved" : "refused";
}

/**
 * Move the game clock on for an ability's time (Assembly's minutes, p77–78; M138), through the GC's client. In a
 * started fight the clock is the combat's, so it's left alone and the caller only says how long it took.
 * @param {Actor} actor
 * @param {number} seconds
 * @returns {Promise<boolean>} Whether the clock moved.
 */
export async function advanceClockFor(actor, seconds) {
	return (await clockAdvance(actor, seconds)) === "moved";
}

/**
 * Only an agent forages: the finds go into their Reserve.
 * @param {Actor} actor
 * @returns {boolean}
 */
const prepareForage = (actor) => (actor.type === "agent" ? true : refuse("spycraft.classDice.forage.agentOnly", { name: actor.name }));

/**
 * An hour scouring the area, then a Gear check (p75): a success finds 1 Common Item for the agent's Reserve; from the
 * second stage, 2 Common Items or 1 Caliber I gear pick. Whether the find fits the terrain is the GC's to judge.
 * @param {Actor} actor
 * @param {object} rule
 */
async function runForage(actor, rule) {
	await askOrRun(CLOCK_QUERY, answerClock, { actor: actor.uuid, seconds: TIME_UNITS.hour });
	const { rollGearCheck } = await import("./gear.js");
	const { roll, success, lines: bonus } = await rollGearCheck(actor, { title: rule.name });
	const { total } = roll;
	if (!success) return postResult(actor, rule.name, [t("spycraft.classDice.forage.nothing", { name: actor.name, total }), ...bonus], [roll]);
	// From the second stage: 2 Common Items, or a Caliber I pick in their place.
	const stage = Math.max(1, Math.trunc(Number(rule.forage?.stage)) || 1);
	const pick = stage >= 2 && await chooseOption({
		title: rule.name, label: t("spycraft.classDice.forage.choose"),
		options: [{ value: "items", label: t("spycraft.classDice.forage.items") }, { value: "pick", label: t("spycraft.classDice.forage.pick") }]
	}) === "pick";
	const entry = pick ? await chooseFreePick({ packs: ["gear", "weapons", "armor"], maxCaliber: 1 }, rule.name) : null;
	if (entry) {
		const item = await takeFreePick(actor, entry, rule);
		const picked = item ? [t("spycraft.classDice.forage.picked", { name: actor.name, item: item.name, total })] : [];
		return postResult(actor, rule.name, [...picked, ...bonus], [roll]);
	}
	// A pick passed up finds the 2 Common Items instead.
	const count = stage >= 2 ? 2 : 1;
	await actor.update({ "system.gear.reserve.bonusItems": (actor.system.gear.reserve.bonusItems ?? 0) + count });
	return postResult(actor, rule.name, [
		t("spycraft.classDice.forage.found", { name: actor.name, count, total }), ...bonus, t("spycraft.classDice.forage.terrain")
	], [roll]);
}

/* -------------------------------------------- */
/*  Well-Funded (p200)                           */
/* -------------------------------------------- */

/**
 * $200 × Wealth at home (p200): to an agent's ledger; an NPC's card says the amount.
 * @param {Actor} actor
 * @param {object} rule
 */
async function runHomeCash(actor, rule) {
	const wealth = actor.type === "agent" ? actor.system.wealth?.total : actor.system.wealth;
	const amount = homeCash(wealth, rule.homeCash?.per);
	if (actor.type === "agent" && amount) {
		const { recordCash } = await import("./cash.js");
		await recordCash(actor, amount, t("spycraft.classDice.homeCash.reason", { source: rule.name }));
	}
	await postNote(actor, t(actor.type === "agent" ? "spycraft.classDice.homeCash.gained" : "spycraft.classDice.homeCash.npc", {
		name: actor.name, amount: money(amount), wealth: Math.trunc(Number(wealth)) || 0
	}));
}

/* -------------------------------------------- */
/*  Special Ops (p27)                            */
/* -------------------------------------------- */

/**
 * Ask the trip's standard time, before the use is spent.
 * @param {Actor} _actor
 * @param {object} rule
 * @returns {Promise<{seconds: number}|false>}
 */
async function prepareTripCut(_actor, rule) {
	const form = await askFields({
		title: rule.name, icon: "fa-solid fa-route", hint: t("spycraft.classDice.trip.hint"),
		fields: [
			{ name: "hours", label: t("spycraft.vehicle.travel.hours"), value: 8, min: 0 },
			{ name: "minutes", label: t("spycraft.vehicle.travel.minutes"), value: 0, min: 0 }
		],
		ok: t("spycraft.classDice.trip.ok")
	});
	if (!form) return false;
	const seconds = Math.max(0, Math.trunc(Number(form.hours) || 0)) * TIME_UNITS.hour + Math.max(0, Math.trunc(Number(form.minutes) || 0)) * TIME_UNITS.minute;
	return seconds ? { seconds } : false;
}

/**
 * Post the trip's shorter time (¾, rounded down).
 * @param {Actor} actor
 * @param {object} rule
 * @param {{seconds: number}} state
 */
async function runTripCut(actor, rule, { seconds }) {
	const { durationLabel } = await import("./conflict.js");
	const cut = shorterTrip(seconds, rule.tripCut?.scale);
	await postNote(actor, t("spycraft.classDice.trip.cut", { name: actor.name, was: durationLabel(seconds), now: durationLabel(cut), source: rule.name }));
}

/* -------------------------------------------- */
/*  Lead (p42)                                   */
/* -------------------------------------------- */

/** The choice meaning "choose who rolls a team check" (p42), which the GC settles. */
const ROLLER = "roller";

/**
 * How a Lead's card and choice name a focus or proficiency.
 * @param {{kind: string, key: string, focus?: string}} entry
 * @returns {string}
 */
const trainingLabel = (entry) => (entry.kind === "focus"
	? t("spycraft.classDice.lead.focus", { skill: t(`spycraft.skills.${entry.key}`), focus: entry.focus })
	: t("spycraft.classDice.lead.proficiency", { name: t(`spycraft.proficiencies.${entry.key}`) }));

/**
 * What the Pointman leads with: who rolls a team check, or a focus or proficiency to share and with whom.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareLead(actor, rule) {
	const training = [
		...[...(actor.system.proficiencies ?? [])].map((key) => ({ kind: "proficiency", key })),
		...Object.entries(actor.system.skills ?? {}).flatMap(([skill, data]) => [...(data.focuses ?? [])].map((focus) => ({ kind: "focus", key: skill, focus })))
	];
	const picked = await chooseOption({
		title: rule.name, label: t("spycraft.classDice.lead.what"), hint: t("spycraft.classDice.lead.hint"),
		options: [{ value: ROLLER, label: t("spycraft.classDice.lead.roller") }, ...training.map((entry, index) => ({ value: String(index), label: trainingLabel(entry) }))]
	});
	if (!picked) return false;
	if (picked === ROLLER) {
		// The newest team check still waiting for its roll, among whose participants the Pointman picks (p42; M138).
		const { openTeamChecks } = await import("../chat/group-card.js");
		const [open] = openTeamChecks();
		if (!open) return refuse("spycraft.classDice.lead.noTeamCheck");
		const roller = open.participants.length === 1 ? open.participants[0].id : await chooseOption({
			title: rule.name, label: t("spycraft.classDice.lead.whoRolls"), options: open.participants.map((entry) => ({ value: entry.id, label: entry.name }))
		});
		if (!roller) return false;
		return { mode: ROLLER, messageId: open.message.id, roller };
	}
	const entry = training[Number(picked)];
	if (!entry) return false;
	// Teammates, and the allies on the holder's side of the scene (p42; M138).
	const allies = sideOf(actorToken(actor), { able: false }).map((token) => token.actor).filter((other) => other?.type === "npc" && other !== actor);
	const team = [...new Set([...teammatesOf(actor), ...allies])];
	if (!team.length) return refuse("spycraft.lentFeats.noTeam");
	const who = team.length === 1 ? team[0].uuid : await chooseOption({
		title: rule.name, label: t("spycraft.classDice.lead.who"), options: team.map((other) => ({ value: other.uuid, label: other.name }))
	});
	if (!who) return false;
	return { mode: "share", teammate: who, entry };
}

/**
 * Lead: a note for the team check's roller, or the shared training, as a half action.
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state prepareLead's.
 */
async function runLead(actor, rule, state) {
	if (state.mode === ROLLER) {
		const { chooseTeamRoller } = await import("../chat/group-card.js");
		if (!(await chooseTeamRoller(state.messageId, state.roller, actor.name))) return void warn("spycraft.classDice.lead.tooLate");
		const roller = fromUuidSync(state.roller);
		return postNote(actor, t("spycraft.classDice.lead.rollerNote", { name: actor.name, roller: roller?.name ?? "—", source: rule.name }));
	}
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, "half");
	const teammate = fromUuidSync(state.teammate);
	const local = game.user.isGM || Boolean(teammate?.isOwner);
	const done = await askOrRun(LEAD_QUERY, answerLead, { holder: actor.uuid, teammate: state.teammate, entry: state.entry }, { local });
	if (!done) return;
	await postNote(actor, t("spycraft.classDice.lead.shared", { name: actor.name, teammate: teammate?.name ?? "—", what: trainingLabel(state.entry), source: rule.name }));
}

/**
 * The GC's side of a Lead: the teammate holds the training until the session ends.
 * @param {{holder: string, teammate: string, entry: object}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function answerLead({ holder, teammate, entry }, { user }) {
	const lender = await fromUuid(holder ?? "");
	const borrower = await fromUuid(teammate ?? "");
	// A teammate's agent, or an NPC ally (p42; M138).
	if (!lender?.testUserPermission(user, "OWNER") || !["agent", "npc"].includes(borrower?.type) || !entry?.key) return false;
	const flag = borrower.getFlag(SYSTEM_ID, LENT_TRAINING_FLAG) ?? [];
	await borrower.setFlag(SYSTEM_ID, LENT_TRAINING_FLAG, withLentTraining(flag, {
		kind: entry.kind === "focus" ? "focus" : "proficiency", key: String(entry.key), ...(entry.focus ? { focus: String(entry.focus) } : {}),
		from: lender.name, until: epochs().session
	}));
	return true;
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Hook up the parts and their queries. Called during init. */
export function registerClassDice() {
	CONFIG.queries[DICE_QUERY] = answerDice;
	CONFIG.queries[CLOCK_QUERY] = answerClock;
	CONFIG.queries[LEAD_QUERY] = answerLead;
	registerActionPart({ field: "bonusDice", posts: true, prepare: prepareBonusDice, run: runBonusDice });
	registerActionPart({ field: "markRoll", posts: true, run: runMarkRoll });
	registerActionPart({ field: "freeCheck", run: runFreeCheck });
	registerActionPart({ field: "forage", posts: true, prepare: prepareForage, run: runForage });
	registerActionPart({ field: "homeCash", posts: true, run: runHomeCash });
	registerActionPart({ field: "tripCut", posts: true, prepare: prepareTripCut, run: runTripCut });
	registerActionPart({ field: "lendTraining", posts: true, prepare: prepareLead, run: runLead });
	// A new session ends what a Lead shared (p42): those holding some are worked out again.
	Hooks.on(PERIOD_HOOK, () => rederiveActors([...actorsInPlay({ allScenes: true, type: "agent" }), ...actorsInPlay({ allScenes: true, type: "npc" })].filter((actor) => actor.flags?.[SYSTEM_ID]?.[LENT_TRAINING_FLAG]?.length)));
}
